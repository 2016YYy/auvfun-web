'use strict';
// 每个 JS 源跑在独立 worker 里：插件代码是同步风格（request() 直接返回字符串），
// 用 SharedArrayBuffer + Atomics.wait 把网络 IO 桥回主线程执行，保持同步语义不变。
const { parentPort, workerData } = require('node:worker_threads');
const vm = require('node:vm');
const cr = require('./crypto');
const { PRELUDE } = require('./prelude');

const { sab, code, ext, kv, name } = workerData;
const ctl = new Int32Array(sab, 0, 8);
const dataView = new Uint8Array(sab, 32);

let ioSeq = 0;
let lastLogs = [];

function writeResult(status, bufOrText) {
  const buf = Buffer.isBuffer(bufOrText) ? bufOrText : Buffer.from(String(bufOrText), 'utf8');
  const n = Math.min(buf.length, dataView.length);
  dataView.set(buf.subarray(0, n));
  Atomics.store(ctl, 1, n);
  Atomics.store(ctl, 0, status);
  Atomics.notify(ctl, 0);
}

/** 同步调用主线程能力 */
function io(kind, payload, timeoutMs) {
  const id = ++ioSeq;
  Atomics.store(ctl, 0, 0);
  parentPort.postMessage({ type: 'io', id, kind, payload });
  const res = Atomics.wait(ctl, 0, 0, timeoutMs || 40000);
  if (res === 'timed-out') {
    throw new Error('宿主 IO 超时: ' + kind);
  }
  const status = Atomics.load(ctl, 0);
  const len = Atomics.load(ctl, 1);
  const bytes = Buffer.from(dataView.subarray(0, len));
  Atomics.store(ctl, 0, 0);
  if (status === 2) throw new Error(bytes.toString('utf8') || '宿主 IO 失败');
  return bytes;
}

function decode(bytes, charset) {
  const cs = String(charset || 'utf-8');
  try {
    return new TextDecoder(cs, { fatal: false }).decode(bytes);
  } catch {
    return new TextDecoder('utf-8', { fatal: false }).decode(bytes);
  }
}

function logLine(line) {
  const s = String(line);
  lastLogs.push(s);
  if (lastLogs.length > 200) lastLogs.shift();
  parentPort.postMessage({ type: 'log', line: s });
}

function parseOpts(opts) {
  if (opts == null) return {};
  if (typeof opts === 'object') return opts;
  try {
    return JSON.parse(String(opts)) || {};
  } catch {
    return {};
  }
}

function httpCall(method, url, body, optText, wantMeta) {
  const o = parseOpts(optText);
  const timeout = Number(o.timeout) > 0 ? Number(o.timeout) : 15000;
  const payload = {
    url: String(url || ''),
    method,
    body: body == null ? '' : String(body),
    headers: o.headers && typeof o.headers === 'object' ? o.headers : {},
    timeout,
    charset: o.charset || '',
    noRedirect: !!o.noRedirect,
    // 与原 App 的请求层一致：默认带移动端 UA（源脚本一般会自己覆盖）
    cookieHost: o.cookieHost || '',
  };
  const bytes = io('http', payload, timeout + 20000);
  const env = JSON.parse(bytes.toString('utf8'));
  const text = decode(Buffer.from(env.body || '', 'base64'), env.charset || payload.charset);
  if (wantMeta) {
    return {
      status: env.status,
      ok: env.status >= 200 && env.status < 400,
      headers: env.headers || {},
      body: text,
      url: env.url,
    };
  }
  return text;
}

const SANDBOX_EXTRA = `
function __dispatch(){
  var f = globalThis[__method];
  if (typeof f !== 'function') throw new Error('missing function: ' + __method);
  return f.apply(null, __args);
}
function __cfmt2(a){ var p = []; for (var i = 0; i < a.length; i++) p.push(String(a[i])); return p.join(' '); }
`;

function buildContext() {
  const sandbox = {
    console: { log() {}, info() {}, warn() {}, error() {}, debug() {} },
    setTimeout: (fn, ms) => {
      const t = setTimeout(() => {
        try {
          fn();
        } catch (e) {
          logLine('[timer] ' + e.message);
        }
      }, ms || 0);
      t.unref && t.unref();
      return t;
    },
    clearTimeout: (t) => clearTimeout(t),
    setInterval: (fn, ms) => {
      const t = setInterval(() => {
        try {
          fn();
        } catch (e) {
          logLine('[timer] ' + e.message);
        }
      }, Math.max(50, ms || 1000));
      t.unref && t.unref();
      return t;
    },
    clearInterval: (t) => clearInterval(t),
  };
  vm.createContext(sandbox, { name: 'source:' + name });

  const JB = {
    request: (u, o) => httpCall('GET', u, null, o, false),
    get: (u, o) => httpCall('GET', u, null, o, false),
    post: (u, b, o) => httpCall('POST', u, b, o, false),
    request2: (u, o) => JSON.stringify(httpCall('GET', u, null, o, true)),
    post2: (u, b, o) => JSON.stringify(httpCall('POST', u, b, o, true)),
    md5: (s) => cr.hash('md5', s, '{"input":"utf8","output":"hex"}'),
    sha1: (s) => cr.hash('sha1', s, '{"input":"utf8","output":"hex"}'),
    sha256: (s) => cr.hash('sha256', s, '{"input":"utf8","output":"hex"}'),
    sha512: (s) => cr.hash('sha512', s, '{"input":"utf8","output":"hex"}'),
    hash: (algo, input, o) => cr.hash(algo, input, o),
    hmac: (algo, key, msg, o) => cr.hmac(algo, key, msg, o),
    aesEncrypt: (p, k, o) => cr.doCrypt(true, 'aes', p, k, o),
    aesDecrypt: (c, k, o) => cr.doCrypt(false, 'aes', c, k, o),
    desEncrypt: (p, k, o) => cr.doCrypt(true, 'des', p, k, o),
    desDecrypt: (c, k, o) => cr.doCrypt(false, 'des', c, k, o),
    tripleDesEncrypt: (p, k, o) => cr.doCrypt(true, '3des', p, k, o),
    tripleDesDecrypt: (c, k, o) => cr.doCrypt(false, '3des', c, k, o),
    rsaEncrypt: (p, k, o) => cr.rsa(true, p, k, o),
    rsaDecrypt: (c, k, o) => cr.rsa(false, c, k, o),
    base64Encode: (s, o) => cr.b64encode(s, parseOpts(o).input),
    base64Decode: (s, o) => cr.b64decode(s, parseOpts(o).output || 'utf8'),
    hexEncode: (s, o) => cr.hexEncode(s, parseOpts(o).input),
    hexDecode: (s, o) => cr.hexDecode(s, parseOpts(o).output || 'utf8'),
    gzipDecode: (s, o) => cr.gunzip(s, o),
    inflate: (s, o) => cr.inflate(s, o),
    pbkdf2: (p, salt, it, bits, h, o) => cr.pbkdf2(p, salt, it, bits, h, o),
    randomBytes: (n, o) => cr.randomBytes(n, o),
    randomHex: (n) => cr.randomHex(n),
    uuid: () => cr.uuid(),
    encodeUri: (s) => encodeURIComponent(String(s == null ? '' : s)),
    decodeUri: (s) => {
      try {
        return decodeURIComponent(String(s == null ? '' : s));
      } catch {
        return String(s == null ? '' : s);
      }
    },
    match: (t, r, g) => {
      try {
        const m = new RegExp(String(r)).exec(String(t));
        if (!m) return '';
        const idx = g == null ? 0 : Number(g);
        return m[idx] == null ? '' : String(m[idx]);
      } catch {
        return '';
      }
    },
    matchAll: (t, r) => {
      try {
        const out = [];
        const re = new RegExp(String(r), 'g');
        let m;
        while ((m = re.exec(String(t)))) {
          out.push(m.length > 1 ? m[1] : m[0]);
          if (m.index === re.lastIndex) re.lastIndex++;
        }
        return out.join('\n');
      } catch {
        return '';
      }
    },
    timestamp: () => Date.now(),
    log: (s) => logLine(s),
    getItem: (k, d) => (kv[String(k)] != null ? String(kv[String(k)]) : String(d == null ? '' : d)),
    setItem: (k, v) => {
      kv[String(k)] = String(v == null ? '' : v);
      parentPort.postMessage({ type: 'kv', op: 'set', key: String(k), value: String(v == null ? '' : v) });
    },
    removeItem: (k) => {
      delete kv[String(k)];
      parentPort.postMessage({ type: 'kv', op: 'del', key: String(k) });
    },
    setCookies: (host, json) => {
      let obj = {};
      try {
        obj = JSON.parse(String(json || '{}'));
      } catch {}
      io('cookies-set', { host: String(host || ''), cookies: obj }, 5000);
    },
    getCookies: (host) => {
      const b = io('cookies-get', { host: String(host || '') }, 5000);
      return b.toString('utf8');
    },
    clearCookies: (host) => {
      io('cookies-clear', { host: String(host || '') }, 5000);
    },
    resolveRedirect: (u, o) => {
      const b = io('resolve', { url: String(u || ''), opts: parseOpts(o) }, 30000);
      return b.toString('utf8');
    },
    fetchDom: (u, o) => {
      const b = io('fetch-dom', { url: String(u || ''), opts: parseOpts(o) }, 40000);
      return b.toString('utf8');
    },
    sniffMedia: (u, o) => {
      const b = io('sniff', { url: String(u || ''), opts: parseOpts(o) }, 70000);
      return b.toString('utf8');
    },
    sniffAllMedia: (u, o) => {
      const b = io('sniff-all', { url: String(u || ''), opts: parseOpts(o) }, 70000);
      return b.toString('utf8');
    },
    getUaPreset: (k) => UA_PRESETS[String(k)] || UA_PRESETS.chrome,
    getWebViewUa: () => UA_PRESETS.android,
    requestInput: (cfg) => {
      const b = io('input', { cfg: parseOpts(cfg) }, 300000);
      return b.toString('utf8');
    },
  };

  sandbox.__JB_IMPL = JB;
  sandbox.ext = ext || {};
  vm.runInContext('var __JB = __JB_IMPL;', sandbox);
  vm.runInContext(PRELUDE + '\n' + SANDBOX_EXTRA, sandbox, { filename: 'prelude.js' });
  return sandbox;
}

const UA_PRESETS = {
  chrome:
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
  edge: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36 Edg/124.0.0.0',
  firefox: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:125.0) Gecko/20100101 Firefox/125.0',
  safari:
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15',
  iphone:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1',
  ipad: 'Mozilla/5.0 (iPad; CPU OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1',
  android:
    'Mozilla/5.0 (Linux; Android 14; 23127PN0CC Build/UKQ1.230804.001; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/124.0.6367.82 Mobile Safari/537.36',
  mobile:
    'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36',
  desktop:
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
};

let ctx = null;

try {
  ctx = buildContext();
  vm.runInContext(code, ctx, { filename: name + '.js', timeout: 60000 });
  parentPort.postMessage({ type: 'ready' });
} catch (e) {
  parentPort.postMessage({ type: 'fatal', error: String((e && e.stack) || e) });
}

parentPort.on('message', async (msg) => {
  if (msg.type !== 'call') return;
  const startedLogs = lastLogs.length;
  try {
    ctx.__method = msg.method;
    ctx.__args = msg.args || [];
    let value = vm.runInContext('__dispatch()', ctx, { filename: 'dispatch.js', timeout: msg.timeout || 60000 });
    if (value && typeof value.then === 'function') value = await value;
    const out = typeof value === 'string' ? value : JSON.stringify(value === undefined ? null : value);
    parentPort.postMessage({ type: 'result', id: msg.id, ok: true, value: out, logs: lastLogs.slice(startedLogs) });
  } catch (e) {
    parentPort.postMessage({
      type: 'result',
      id: msg.id,
      ok: false,
      error: String((e && e.message) || e),
      stack: String((e && e.stack) || ''),
      logs: lastLogs.slice(startedLogs),
    });
  }
});
