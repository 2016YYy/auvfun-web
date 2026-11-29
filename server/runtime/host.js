'use strict';
// 源运行时宿主：worker 生命周期 + 同步 IO 桥（网络 / cookie / sniff / input）
const path = require('node:path');
const { Worker } = require('node:worker_threads');

const SAB_SIZE = 24 * 1024 * 1024;

const UA_PRESETS = {
  chrome:
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
  android:
    'Mozilla/5.0 (Linux; Android 14; 23127PN0CC Build/UKQ1.230804.001; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/124.0.6367.82 Mobile Safari/537.36',
};
const DEFAULT_UA = UA_PRESETS.chrome;

class CookieJar {
  constructor() {
    this.map = new Map(); // host -> Map(name -> value)
  }
  get(host) {
    const m = this.map.get(String(host || '').toLowerCase());
    if (!m) return '';
    return [...m.entries()].map(([k, v]) => `${k}=${v}`).join('; ');
  }
  setRaw(host, setCookieLines) {
    const h = String(host || '').toLowerCase();
    if (!this.map.has(h)) this.map.set(h, new Map());
    const jar = this.map.get(h);
    for (const line of setCookieLines || []) {
      const first = String(line).split(';')[0];
      const eq = first.indexOf('=');
      if (eq <= 0) continue;
      const k = first.slice(0, eq).trim();
      const v = first.slice(eq + 1).trim();
      if (!k) continue;
      if (/expires=Thu, 01 Jan 1970|max-age=0(;|$)/i.test(line)) jar.delete(k);
      else jar.set(k, v);
    }
  }
  setObj(host, obj) {
    const h = String(host || '').toLowerCase();
    if (!this.map.has(h)) this.map.set(h, new Map());
    const jar = this.map.get(h);
    for (const [k, v] of Object.entries(obj || {})) jar.set(k, String(v));
  }
  clear(host) {
    if (!host) this.map.clear();
    else this.map.delete(String(host).toLowerCase());
  }
  obj(host) {
    const m = this.map.get(String(host || '').toLowerCase());
    return m ? Object.fromEntries(m) : {};
  }
}

function normalizeHeaders(h) {
  const out = {};
  for (const [k, v] of Object.entries(h || {})) {
    if (v == null) continue;
    out[String(k)] = String(v);
  }
  return out;
}

function pickCharset(headers, fallback) {
  const ct = headers['content-type'] || '';
  const m = /charset=([\w-]+)/i.exec(ct);
  if (m) return m[1];
  return fallback || 'utf-8';
}

class SourceRuntime {
  constructor(key, code, ext, store, options = {}) {
    this.key = key;
    this.code = code;
    this.ext = ext || {};
    this.store = store;
    this.options = options;
    this.jar = new CookieJar();
    this.worker = null;
    this.sab = null;
    this.ctl = null;
    this.buf = null;
    this.seq = 0;
    this.pending = new Map();
    this.queue = Promise.resolve();
    this.lastUsed = Date.now();
    this.logs = [];
    this.readyResolve = null;
    this.readyReject = null;
    this.ready = new Promise((res, rej) => {
      this.readyResolve = res;
      this.readyReject = rej;
    });
    this.ready.catch(() => {});
    this.spawn();
  }

  spawn() {
    const sab = new SharedArrayBuffer(SAB_SIZE);
    this.sab = sab;
    this.ctl = new Int32Array(sab, 0, 8);
    this.buf = new Uint8Array(sab, 32);
    const worker = new Worker(path.join(__dirname, 'worker.js'), {
      workerData: { sab, code: this.code, ext: this.ext, kv: this.store.kv(), name: this.key },
      resourceLimits: { maxOldGenerationSizeMb: 512 },
    });
    this.worker = worker;
    this.ready = new Promise((res, rej) => {
      this.readyResolve = res;
      this.readyReject = rej;
    });
    this.ready.catch(() => {});
    const bootTimer = setTimeout(() => {
      this.readyReject && this.readyReject(new Error('worker 启动超时'));
    }, 30000);
    bootTimer.unref();
    worker.on('message', (msg) => this.onMessage(msg));
    worker.on('error', (e) => {
      if (this.readyReject) this.readyReject(e);
      this.readyReject = null;
      for (const [, p] of this.pending) p.reject(e);
      this.pending.clear();
    });
    worker.on('exit', () => {
      this.worker = null;
    });
  }

  write(payload, status = 1) {
    const buf = Buffer.isBuffer(payload) ? payload : Buffer.from(String(payload), 'utf8');
    const n = Math.min(buf.length, this.buf.length);
    this.buf.set(buf.subarray(0, n));
    Atomics.store(this.ctl, 1, n);
    Atomics.store(this.ctl, 0, status);
    Atomics.notify(this.ctl, 0);
  }

  onMessage(msg) {
    if (msg.type === 'log') {
      this.lastUsed = Date.now();
      this.logs.push(msg.line);
      if (this.logs.length > 400) this.logs.shift();
      if (this.options.onLog) this.options.onLog(this.key, msg.line);
      return;
    }
    if (msg.type === 'ready') {
      if (this.readyResolve) this.readyResolve(true);
      this.readyResolve = null;
      return;
    }
    if (msg.type === 'fatal') {
      if (this.readyReject) this.readyReject(new Error(msg.error));
      this.readyReject = null;
      return;
    }
    if (msg.type === 'kv') {
      this.store.applyKv(msg);
      return;
    }
    if (msg.type === 'result') {
      const p = this.pending.get(msg.id);
      if (!p) return;
      this.pending.delete(msg.id);
      this.lastUsed = Date.now();
      if (msg.logs && msg.logs.length) this.logs.push(...msg.logs);
      if (msg.ok) p.resolve(msg.value);
      else {
        const err = new Error(msg.error);
        err.stack = msg.stack || err.stack;
        p.reject(err);
      }
      return;
    }
    if (msg.type === 'io') {
      this.lastUsed = Date.now();
      this.handleIo(msg).catch((e) => this.write(String((e && e.message) || e), 2));
    }
  }

  async handleIo(msg) {
    const { kind, payload } = msg;
    switch (kind) {
      case 'http':
        return this.write(await this.doHttp(payload));
      case 'fetch-dom':
        return this.write(await this.doFetchDom(payload));
      case 'sniff':
        return this.write(await this.doSniff(payload, false));
      case 'sniff-all':
        return this.write(await this.doSniff(payload, true));
      case 'resolve':
        return this.write(await this.doResolve(payload));
      case 'cookies-get':
        return this.write(JSON.stringify(this.jar.obj(payload.host)));
      case 'cookies-set':
        this.jar.setObj(payload.host, payload.cookies);
        return this.write('');
      case 'cookies-clear':
        this.jar.clear(payload.host);
        return this.write('');
      case 'input':
        return this.write('null');
      default:
        return this.write('unknown io: ' + kind, 2);
    }
  }

  async doHttp(p) {
    const url = p.url;
    let host = '';
    try {
      host = new URL(url).host;
    } catch {}
    const headers = normalizeHeaders(p.headers);
    if (!Object.keys(headers).some((k) => k.toLowerCase() === 'user-agent')) headers['user-agent'] = DEFAULT_UA;
    const cookie = this.jar.get(host);
    if (cookie && !Object.keys(headers).some((k) => k.toLowerCase() === 'cookie')) headers.cookie = cookie;

    const ac = new AbortController();
    // 跨国链路（新加坡→国内源站）抖动大，允许用 HTTP_TIMEOUT_MIN 抬高下限
    const minTimeout = Number(process.env.HTTP_TIMEOUT_MIN) || 0;
    const timeout = Math.max(3000, minTimeout, Number(p.timeout) || 15000);
    const timer = setTimeout(() => ac.abort(), timeout);
    let res;
    try {
      res = await fetch(url, {
        method: p.method || 'GET',
        headers,
        body: p.method && p.method !== 'GET' && p.method !== 'HEAD' ? p.body || '' : undefined,
        redirect: p.noRedirect ? 'manual' : 'follow',
        signal: ac.signal,
      });
    } catch (e) {
      const c = e && e.cause;
      const detail = c ? c.code || c.message || String(c) : '';
      const err = new Error(`fetch failed ${url} ${e.message}${detail ? ' / ' + detail : ''}`);
      err.cause = c;
      throw err;
    } finally {
      clearTimeout(timer);
    }
    let setCookies = [];
    try {
      setCookies = typeof res.headers.getSetCookie === 'function' ? res.headers.getSetCookie() : [];
    } catch {}
    if (setCookies.length) this.jar.setRaw(host, setCookies);
    const raw = Buffer.from(await res.arrayBuffer());
    const hdrs = {};
    for (const [k, v] of res.headers) hdrs[k] = v;
    const env = {
      status: res.status,
      url: res.url || url,
      headers: hdrs,
      charset: pickCharset(hdrs, p.charset),
      body: raw.toString('base64'),
    };
    return Buffer.from(JSON.stringify(env), 'utf8');
  }

  async doFetchDom(p) {
    const o = p.opts || {};
    try {
      const env = JSON.parse(
        (
          await this.doHttp({
            url: p.url,
            method: 'GET',
            headers: Object.assign({ accept: 'text/html,application/xhtml+xml,*/*' }, o.headers || {}),
            timeout: o.timeout || 20000,
            charset: o.charset || '',
          })
        ).toString('utf8')
      );
      const html = Buffer.from(env.body, 'base64').toString('utf8');
      return Buffer.from(
        JSON.stringify({ ok: true, status: env.status, url: env.url, html, text: html }),
        'utf8'
      );
    } catch (e) {
      return Buffer.from(JSON.stringify({ ok: false, html: '', error: String(e.message || e) }), 'utf8');
    }
  }

  async doSniff(p, all) {
    const o = p.opts || {};
    const timeout = o.timeout || 20000;
    const urls = new Set();
    try {
      const env = JSON.parse(
        (
          await this.doHttp({
            url: p.url,
            method: 'GET',
            headers: Object.assign(
              { accept: 'text/html,application/xhtml+xml,*/*', 'user-agent': UA_PRESETS.android },
              o.headers || {}
            ),
            timeout,
          })
        ).toString('utf8')
      );
      const html = Buffer.from(env.body, 'base64').toString('utf8');
      collectMediaUrls(html, env.url || p.url, urls);
    } catch {}
    if (!urls.size && this.options.browserSniff) {
      try {
        const list = await this.options.browserSniff(p.url, o);
        for (const u of list || []) urls.add(u);
      } catch {}
    }
    const list = [...urls];
    if (all) return Buffer.from(JSON.stringify({ ok: list.length > 0, list, urls: list }), 'utf8');
    const best = list.find((u) => /\.m3u8/i.test(u)) || list[0] || '';
    return Buffer.from(
      JSON.stringify({ ok: !!best, url: best, list, error: best ? '' : '未嗅探到视频地址' }),
      'utf8'
    );
  }

  async doResolve(p) {
    try {
      const env = JSON.parse(
        (
          await this.doHttp({
            url: p.url,
            method: 'GET',
            headers: Object.assign({}, (p.opts && p.opts.headers) || {}),
            timeout: (p.opts && p.opts.timeout) || 15000,
          })
        ).toString('utf8')
      );
      return Buffer.from(env.url || p.url, 'utf8');
    } catch {
      return Buffer.from(p.url, 'utf8');
    }
  }

  call(method, args = [], timeout = 60000) {
    this.lastUsed = Date.now();
    const run = () => this._call(method, args, timeout);
    const p = this.queue.then(run, run);
    this.queue = p.catch(() => {});
    return p;
  }

  async _call(method, args, timeout) {
    if (!this.worker) {
      this.spawn();
    }
    await this.ready;
    const id = ++this.seq;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        if (!this.pending.has(id)) return;
        this.pending.delete(id);
        reject(new Error(`调用 ${method} 超时`));
        this.kill();
      }, timeout + 8000);
      timer.unref();
      this.pending.set(id, {
        resolve: (v) => {
          clearTimeout(timer);
          resolve(v);
        },
        reject: (e) => {
          clearTimeout(timer);
          reject(e);
        },
      });
      this.worker.postMessage({ type: 'call', id, method, args, timeout });
    });
  }

  alive() {
    return !!this.worker;
  }

  kill() {
    if (this.worker) {
      try {
        this.worker.terminate();
      } catch {}
      this.worker = null;
    }
    for (const [, p] of this.pending) p.reject(new Error('worker terminated'));
    this.pending.clear();
  }
}

function collectMediaUrls(html, base, out) {
  const text = String(html || '');
  const escaped = /(https?:\\?\/\\?\/[^\s"'<>\\]+?\.(?:m3u8|mp4|flv|mkv|mpd)(?:\?[^\s"'<>\\]*)?)/gi;
  let m;
  while ((m = escaped.exec(text))) out.add(unescapeSlashes(m[1]));
  const abs = /["'(]((?:https?:)?\/\/[^"'()\s]+?\.(?:m3u8|mp4|flv|mkv|mpd)(?:\?[^"'()\s]*)?)["')]/gi;
  while ((m = abs.exec(text))) out.add(m[1]);
  const rel = /["']([^"']+?\.(?:m3u8|mp4|flv)(?:\?[^"']*)?)["']/gi;
  while ((m = rel.exec(text))) {
    const u = m[1];
    if (/^https?:\/\//i.test(u)) out.add(u);
    else if (/^\/\//.test(u)) out.add('https:' + u);
    else if (u.startsWith('/') || u.startsWith('./')) {
      try {
        out.add(new URL(u, base).toString());
      } catch {}
    }
  }
}

function unescapeSlashes(s) {
  return String(s).replace(/\\\//g, '/');
}

class RuntimePool {
  constructor(options = {}) {
    this.options = options;
    this.runtimes = new Map();
    this.idleMs = options.idleMs || 8 * 60 * 1000;
    setInterval(() => this.sweep(), 60 * 1000).unref();
  }

  get(key, code, ext, store) {
    const cur = this.runtimes.get(key);
    if (cur && cur.alive() && cur.code === code && cur.store === store) return cur;
    if (cur) cur.kill();
    const rt = new SourceRuntime(key, code, ext, store, this.options);
    this.runtimes.set(key, rt);
    return rt;
  }

  drop(key) {
    const cur = this.runtimes.get(key);
    if (cur) cur.kill();
    this.runtimes.delete(key);
  }

  sweep() {
    const now = Date.now();
    for (const [k, rt] of this.runtimes) {
      if (now - rt.lastUsed > this.idleMs) {
        rt.kill();
        this.runtimes.delete(k);
      }
    }
  }
}

module.exports = { RuntimePool, CookieJar, UA_PRESETS, collectMediaUrls, DEFAULT_UA };
