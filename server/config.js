'use strict';
// 远端配置：与 App 完全一致 —— 拉取 AUVENC 密文，用内置密钥 AES-256-GCM 解密。
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const CONFIG_URLS = [
  'https://www.anime4k.cc/config/config.json',
  'http://www.anime4k.top/config.json',
];
// 来自 C8074OoOoIlOOOOO.lOOOOOOOOOO（32 字节 ASCII）
const CONFIG_KEY = Buffer.from('lanerc.config.key.20260528.LANER', 'utf8');

const ROOT =
  process.env.DATA_DIR || (process.env.VERCEL ? '/tmp/auvfun' : path.join(__dirname, '..', 'data'));
const CACHE_DIR = path.join(ROOT, 'cache');
const CACHE_FILE = path.join(CACHE_DIR, 'remote-config.json');
const TTL_MS = 30 * 60 * 1000;

let memory = null; // { at, data }

function decryptAuvEnc(text) {
  const body = String(text || '').trim();
  if (!body.startsWith('AUVENC:')) throw new Error('unexpected config format');
  const raw = Buffer.from(body.slice(7), 'base64');
  if (raw.length < 12 + 16) throw new Error('config ciphertext too short');
  const iv = raw.subarray(0, 12);
  const tag = raw.subarray(raw.length - 16);
  const ct = raw.subarray(12, raw.length - 16);
  const d = crypto.createDecipheriv('aes-256-gcm', CONFIG_KEY, iv);
  d.setAuthTag(tag);
  return Buffer.concat([d.update(ct), d.final()]).toString('utf8');
}

async function fetchText(url, timeoutMs = 20000) {
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: ac.signal,
      headers: {
        'user-agent': 'okhttp/4.12.0',
        accept: '*/*',
      },
    });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    return await res.text();
  } finally {
    clearTimeout(timer);
  }
}

function readDiskCache() {
  try {
    const raw = JSON.parse(fs.readFileSync(CACHE_FILE, 'utf8'));
    if (raw && raw.data) return raw;
  } catch {}
  return null;
}

function writeDiskCache(data) {
  try {
    fs.mkdirSync(CACHE_DIR, { recursive: true });
    fs.writeFileSync(CACHE_FILE, JSON.stringify({ at: Date.now(), data }));
  } catch {}
}

async function loadConfig({ force = false } = {}) {
  if (!force && memory && Date.now() - memory.at < TTL_MS) return memory.data;
  const disk = readDiskCache();
  if (!force && disk && Date.now() - disk.at < TTL_MS) {
    memory = disk;
    return disk.data;
  }
  let lastErr = null;
  for (const url of CONFIG_URLS) {
    try {
      const text = await fetchText(url);
      const json = JSON.parse(decryptAuvEnc(text));
      memory = { at: Date.now(), data: json };
      writeDiskCache(json);
      return json;
    } catch (e) {
      lastErr = e;
    }
  }
  if (disk) {
    memory = disk;
    return disk.data;
  }
  if (memory) return memory.data;
  throw new Error('远端配置获取失败: ' + (lastErr && lastErr.message));
}

/** App 侧 ChannelInfo：app7 = AuvFun */
const APP_CHANNEL = 'app7';

function sourceList(config) {
  const sources = (config && config.sources) || {};
  const items = Array.isArray(sources.items) ? sources.items.slice() : [];
  const order = Array.isArray(sources.order) ? sources.order : [];
  const forceOff = new Set(sources.forceOff || []);
  const disabled = new Set(sources.disabled || []);
  const rank = (k) => {
    const i = order.indexOf(k);
    return i === -1 ? 999 : i;
  };
  items.sort((a, b) => rank(a.key) - rank(b.key));
  return items
    .filter((it) => it && it.key && it.codeUrl)
    .map((it) => ({
      key: it.key,
      title: it.title || it.key,
      desc: it.desc || '',
      kind: it.kind || 'video',
      danmuOnly: !!it.danmuOnly,
      codeUrl: it.codeUrl,
      codeVer: it.codeVer || '',
      enabled: it.enabled !== false && !disabled.has(it.key) && !forceOff.has(it.key),
    }));
}

function extras(config) {
  const c = config || {};
  return {
    defaultKey: (c.sources && c.sources.defaultKey) || '',
    // 排行榜 / 排期表 / 发现页 都是独立 JS 源
    ranking: c.ranking && c.ranking.enabled ? c.ranking.codeUrl : '',
    calendar: c.calendar && c.calendar.enabled ? c.calendar.codeUrl : '',
    discover: c.discover && c.discover.enabled ? c.discover.codeUrl : '',
    barrage: c.barrage || null,
    block: c.block || null,
    announceBarrage: c.announceBarrage || null,
    appContact: (c.apps && c.apps[APP_CHANNEL] && c.apps[APP_CHANNEL].contact) || null,
    updatedAt: c.updatedAt || '',
    version: c.version || 0,
  };
}

/** 默认源：允许用 DEFAULT_SOURCE 覆盖（不同地区能连通哪些源不一样） */
function defaultSourceKey(config, list) {
  const forced = (process.env.DEFAULT_SOURCE || '').trim();
  const items = list || sourceList(config);
  if (forced && items.some((s) => s.key === forced)) return forced;
  const cfgKey = (config && config.sources && config.sources.defaultKey) || '';
  if (cfgKey && items.some((s) => s.key === cfgKey)) return cfgKey;
  return items[0] ? items[0].key : '';
}

/**
 * 首页目录质量的偏好顺序（人工实测排的）。
 * 只影响「同样健康的源里选哪个当默认」，探活失败的源照样会被排除/降级。
 * 可用 PREFER_SOURCES=jcy,guazi,... 覆盖。
 */
const DEFAULT_CATALOG_PREFERENCE = 'guazi,jcy,yzx,jinpai,mimo';

function catalogPreference(list) {
  const items = list || [];
  const usable = items.filter((s) => s.enabled && s.kind !== 'comic' && !s.danmuOnly).map((s) => s.key);
  const wanted = (process.env.PREFER_SOURCES || DEFAULT_CATALOG_PREFERENCE)
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const picked = wanted.filter((k) => usable.includes(k));
  return picked.concat(usable.filter((k) => !picked.includes(k)));
}

module.exports = {
  loadConfig,
  sourceList,
  extras,
  defaultSourceKey,
  catalogPreference,
  decryptAuvEnc,
  CONFIG_KEY,
};

