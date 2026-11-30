'use strict';
// JS 源代码缓存 + 每个源的本地 KV（getItem/setItem 落地）
const fs = require('node:fs');
const path = require('node:path');
const { decodeScript, isEncrypted } = require('./runtime/enc2');

const ROOT =
  process.env.DATA_DIR || (process.env.VERCEL ? '/tmp/auvfun' : path.join(__dirname, '..', 'data'));
const JS_DIR = path.join(ROOT, 'cache', 'js');

/**
 * 源的 getItem/setItem 落地到哪儿。
 * 这些键是源脚本自己生成的**设备标识 / 游客 token**（`*.device.v3`、`*.did`、`*.sess` 之类），
 * 不是用户数据，但也没必要留在服务器磁盘上：默认只放内存，进程重启就重来（源脚本发现没有会重新注册）。
 * 想在重启后保持同一设备身份，设 KV_PERSIST=1，才会写 data/state/kv.json。
 */
const PERSIST_KV = process.env.KV_PERSIST === '1';
const KV_FILE = path.join(ROOT, 'state', 'kv.json');

function ensureDirs() {
  fs.mkdirSync(JS_DIR, { recursive: true });
  fs.mkdirSync(path.dirname(KV_FILE), { recursive: true });
}

const memoryCode = new Map(); // key -> {ver, code, at}

async function download(url) {
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), 25000);
  try {
    const res = await fetch(url, {
      signal: ac.signal,
      headers: {
        'user-agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
        accept: '*/*',
      },
    });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    return await res.text();
  } finally {
    clearTimeout(timer);
  }
}

/** 去掉 ENC1:/ENC2: 外壳；磁盘上的旧缓存也可能是密文，就地转成明文 */
function plainCode(text, file) {
  if (!isEncrypted(text)) return text;
  const { code } = decodeScript(text);
  if (file) {
    try {
      fs.writeFileSync(file, code);
      const metaFile = file + '.meta.json';
      let meta = {};
      try {
        meta = JSON.parse(fs.readFileSync(metaFile, 'utf8'));
      } catch {}
      fs.writeFileSync(metaFile, JSON.stringify({ ...meta, decoded: true }));
    } catch {}
  }
  return code;
}

/**
 * 取源脚本：内存 → 磁盘 → 网络；网络失败时回退旧缓存（App 同款行为）。
 */
async function getSourceCode(source, { force = false } = {}) {
  ensureDirs();
  const key = source.key;
  const ver = String(source.codeVer || '');
  const mem = memoryCode.get(key);
  if (!force && mem && mem.ver === ver && mem.code) return mem.code;

  const file = path.join(JS_DIR, `${key.replace(/[^\w.-]/g, '_')}.js`);
  if (!force) {
    try {
      const stat = fs.statSync(file);
      // 24h 内且版本号一致就用磁盘缓存
      if (Date.now() - stat.mtimeMs < 24 * 3600 * 1000 && mem == null) {
        const code = plainCode(fs.readFileSync(file, 'utf8'), file);
        const metaFile = file + '.meta.json';
        let meta = {};
        try {
          meta = JSON.parse(fs.readFileSync(metaFile, 'utf8'));
        } catch {}
        if (String(meta.codeVer || '') === ver && code.length > 50) {
          memoryCode.set(key, { ver, code });
          return code;
        }
      }
    } catch {}
  }

  try {
    const fetched = await download(source.codeUrl);
    if (!fetched || fetched.length < 20) throw new Error('空脚本');
    const code = plainCode(fetched, file);
    fs.writeFileSync(file, code);
    fs.writeFileSync(
      file + '.meta.json',
      JSON.stringify({ codeVer: ver, url: source.codeUrl, at: Date.now(), enc: isEncrypted(fetched) })
    );
    memoryCode.set(key, { ver, code });
    return code;
  } catch (e) {
    try {
      const code = plainCode(fs.readFileSync(file, 'utf8'), file);
      if (code.length > 20) {
        memoryCode.set(key, { ver, code });
        return code;
      }
    } catch {}
    throw e;
  }
}

// ── KV ────────────────────────────────────────────────
let kvAll = null;

function loadKv() {
  if (kvAll) return kvAll;
  kvAll = {};
  let disk = null;
  try {
    disk = JSON.parse(fs.readFileSync(KV_FILE, 'utf8'));
  } catch {}
  if (!disk) return kvAll;
  kvAll = disk;
  if (!PERSIST_KV) {
    // 升级前留下的磁盘副本：读进内存就够了，磁盘上不再保留
    try {
      fs.unlinkSync(KV_FILE);
      console.log('[kv] 设备标识已改为只存内存，磁盘副本已清除');
    } catch {}
  }
  return kvAll;
}

let flushTimer = null;
function scheduleFlush() {
  if (!PERSIST_KV || flushTimer) return;
  flushTimer = setTimeout(() => {
    flushTimer = null;
    try {
      ensureDirs();
      fs.writeFileSync(KV_FILE, JSON.stringify(kvAll || {}));
    } catch {}
  }, 800);
}

class SourceStore {
  constructor(sourceKey) {
    this.key = sourceKey;
    const all = loadKv();
    if (!all[sourceKey]) all[sourceKey] = {};
    this.data = all[sourceKey];
  }
  kv() {
    return Object.assign({}, this.data);
  }
  applyKv(msg) {
    if (msg.op === 'set') this.data[msg.key] = msg.value;
    else if (msg.op === 'del') delete this.data[msg.key];
    scheduleFlush();
  }
  get(k, d) {
    return this.data[k] != null ? this.data[k] : d;
  }
  set(k, v) {
    this.data[k] = v;
    scheduleFlush();
  }
}

const stores = new Map();
function storeFor(key) {
  if (!stores.has(key)) stores.set(key, new SourceStore(key));
  return stores.get(key);
}

module.exports = { getSourceCode, storeFor, JS_DIR };
