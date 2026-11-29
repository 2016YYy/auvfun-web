'use strict';
// AuvFun / Lanerc 网页版 —— 可移植请求处理器（本地服务器与 Vercel 共用）
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { URL } = require('node:url');

const { loadConfig, sourceList, extras, defaultSourceKey } = require('./config');
const { getSourceCode, storeFor } = require('./store');
const { RuntimePool } = require('./runtime/host');
const { parseSuffixedUrl, proxyBinary, rewritePlaylist, fetchBuffer, isPrivateHost } = require('./media');
const N = require('./normalize');

const PORT = Number(process.env.PORT || 8810);
const HOST = process.env.HOST || '127.0.0.1';
const WEB_DIR = path.join(__dirname, '..', 'public');

const pool = new RuntimePool({
  onLog: (key, line) => {
    if (process.env.DEBUG_SOURCES) console.log(`[${key}] ${line}`);
  },
});

// ── 小工具 ────────────────────────────────────────────
function json(res, code, obj) {
  const body = Buffer.from(JSON.stringify(obj), 'utf8');
  res.writeHead(code, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': body.length,
    'access-control-allow-origin': '*',
    'cache-control': 'no-store',
  });
  res.end(body);
}

function fail(res, code, message) {
  json(res, code, { ok: false, error: String(message || 'error') });
}

async function readJsonBody(req) {
  const chunks = [];
  let total = 0;
  for await (const c of req) {
    total += c.length;
    if (total > 8 * 1024 * 1024) throw new Error('body too large');
    chunks.push(c);
  }
  if (!chunks.length) return {};
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    return {};
  }
}

// ── 源调用 ────────────────────────────────────────────
async function resolveSource(key, { force = false } = {}) {
  const cfg = await loadConfig({ force });
  const list = sourceList(cfg);
  const meta = list.find((s) => s.key === key);
  if (!meta) throw new Error(`未找到源: ${key}`);
  const code = await getSourceCode(meta, { force });
  return { meta, code, cfg };
}

async function callSource(key, method, args = [], { timeout = 60000 } = {}) {
  const { meta, code } = await resolveSource(key);
  const rt = pool.get(key, code, {}, storeFor(key));
  const raw = await rt.call(method, args, timeout);
  return raw;
}

/** 跨境链路容易抖：只读的源调用失败一次就重试一次 */
const RETRYABLE = /aborted|fetch failed|timeout|timed out|ECONN|ETIMEDOUT|EAI_AGAIN|socket|network/i;
async function callReadOnly(key, method, args = [], opts = {}) {
  try {
    return await callSource(key, method, args, opts);
  } catch (e) {
    if (!RETRYABLE.test(String((e && e.message) || e))) throw e;
    await new Promise((r) => setTimeout(r, 600));
    return callSource(key, method, args, opts);
  }
}

function parseMaybeJson(raw) {
  if (raw == null) return null;
  if (typeof raw === 'object') return raw;
  try {
    return JSON.parse(raw);
  } catch {
    return raw;
  }
}

// 轻量缓存（首页/分类这类）
const cache = new Map();
function cached(key, ttl, fn) {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < ttl) return hit.value;
  const p = Promise.resolve()
    .then(fn)
    .then((v) => {
      cache.set(key, { at: Date.now(), value: v });
      return v;
    })
    .catch((e) => {
      cache.delete(key);
      throw e;
    });
  cache.set(key, { at: Date.now(), value: p });
  return p;
}

// ── 媒体代理 ──────────────────────────────────────────
function mediaParams(url) {
  const u = url.searchParams.get('u') || '';
  const parsed = parseSuffixedUrl(u);
  const ref = url.searchParams.get('ref') || parsed.referer || '';
  const ua = url.searchParams.get('ua') || parsed.ua || '';
  let headers = {};
  const h = url.searchParams.get('h');
  if (h) {
    try {
      headers = JSON.parse(Buffer.from(h, 'base64url').toString('utf8'));
    } catch {}
  }
  return { target: parsed.url, referer: ref, ua, headers };
}

async function handleImage(req, res, url) {
  const { target, referer, ua, headers } = mediaParams(url);
  if (!/^https?:/i.test(target)) return fail(res, 400, 'bad url');
  let host = '';
  try {
    host = new URL(target).hostname;
  } catch {
    return fail(res, 400, 'bad url');
  }
  if (isPrivateHost(host)) return fail(res, 403, 'private host');
  // 图床防盗链兜底：海报站大多认自己的站点 Referer
  const autoRef = /doubanio\.com$/.test(host) ? 'https://movie.douban.com/' : new URL(target).origin + '/';
  try {
    const { body, headers: h } = await fetchBuffer(target, {
      referer: referer || autoRef,
      ua,
      headers,
      maxBytes: 12 * 1024 * 1024,
      timeout: 20000,
    });
    res.writeHead(200, {
      'content-type': h['content-type'] || 'image/jpeg',
      'content-length': body.length,
      'cache-control': 'public, max-age=86400',
      'access-control-allow-origin': '*',
    });
    res.end(body);
  } catch (e) {
    res.writeHead(404, { 'content-type': 'image/svg+xml', 'cache-control': 'max-age=60' });
    res.end(
      `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="280"><rect width="200" height="280" fill="#1b1d24"/><text x="100" y="145" fill="#555" font-size="14" text-anchor="middle">no image</text></svg>`
    );
  }
}

async function handleHls(req, res, url) {
  const { target, referer, ua, headers } = mediaParams(url);
  if (!/^https?:/i.test(target)) return fail(res, 400, 'bad url');
  try {
    const host = new URL(target).hostname;
    if (isPrivateHost(host)) return fail(res, 403, 'private host');
    const { body,headers: h } = await fetchBuffer(target, { referer, ua, headers, timeout: 25000 });
    const text = body.toString('utf8');
    if (!/^#EXTM3U/.test(text.trim())) {
      // 不是 m3u8（比如被重定向成 ts 或网页），原样转出去
      res.writeHead(200, {
        'content-type': h['content-type'] || 'application/octet-stream',
        'cache-control': 'no-store',
        'access-control-allow-origin': '*',
      });
      return res.end(body);
    }
    const makeUrl = (abs, kind) => {
      const q = new URLSearchParams({ u: abs });
      if (referer) q.set('ref', referer);
      if (ua) q.set('ua', ua);
      if (Object.keys(headers || {}).length) q.set('h', Buffer.from(JSON.stringify(headers)).toString('base64url'));
      return `/api/${kind}?${q.toString()}`;
    };
    const out = rewritePlaylist(text, target, makeUrl);
    const buf = Buffer.from(out, 'utf8');
    res.writeHead(200, {
      'content-type': 'application/vnd.apple.mpegurl',
      'content-length': buf.length,
      'cache-control': 'no-store',
      'access-control-allow-origin': '*',
    });
    res.end(buf);
  } catch (e) {
    fail(res, 502, 'hls fetch failed: ' + e.message);
  }
}

// ── 路由 ──────────────────────────────────────────────
async function routeApi(req, res, url) {
  const p = url.pathname;
  const q = url.searchParams;

  if (p === '/api/health') return json(res, 200, { ok: true, up: process.uptime() });

  if (p === '/api/bootstrap') {
    const cfg = await loadConfig({ force: q.get('force') === '1' });
    const list = sourceList(cfg);
    return json(res, 200, {
      ok: true,
      sources: list.map((s) => ({
        key: s.key,
        title: s.title,
        desc: s.desc,
        kind: s.kind,
        danmuOnly: s.danmuOnly,
        enabled: s.enabled,
      })),
      defaultKey: defaultSourceKey(cfg, list),
      extras: extras(cfg),
    });
  }

  if (p === '/api/home') {
    const key = q.get('source') || '';
    const data = await cached('home:' + key, 5 * 60 * 1000, async () => {
      const raw = await callReadOnly(key, 'homeSections', [], { timeout: 90000 });
      return N.normSections(parseMaybeJson(raw), key);
    });
    return json(res, 200, { ok: true, source: key, sections: data });
  }

  if (p === '/api/categories') {
    const key = q.get('source') || '';
    const data = await cached('cats:' + key, 30 * 60 * 1000, async () => {
      const raw = await callReadOnly(key, 'categories', []);
      const arr = parseMaybeJson(raw);
      return Array.isArray(arr) ? arr : [];
    });
    return json(res, 200, { ok: true, source: key, categories: data });
  }

  if (p === '/api/search') {
    const key = q.get('source') || '';
    const kw = q.get('q') || '';
    const page = Number(q.get('page') || 1);
    const raw = await callReadOnly(key, 'search', [kw, page], { timeout: 90000 });
    return json(res, 200, { ok: true, source: key, items: N.normCards(parseMaybeJson(raw), key) });
  }

  if (p === '/api/search-filtered') {
    const key = q.get('source') || '';
    const cat = q.get('cat') || '';
    const filters = q.get('filters') || '{}';
    const page = Number(q.get('page') || 1);
    const raw = await callReadOnly(key, 'searchFiltered', [cat, filters, page], { timeout: 90000 });
    return json(res, 200, { ok: true, source: key, items: N.normCards(parseMaybeJson(raw), key) });
  }

  if (p === '/api/detail') {
    const key = q.get('source') || '';
    const id = q.get('id') || '';
    const raw = await callReadOnly(key, 'detail', [id], { timeout: 90000 });
    return json(res, 200, { ok: true, detail: N.normDetail(parseMaybeJson(raw), key) });
  }

  if (p === '/api/related') {
    const key = q.get('source') || '';
    const id = q.get('id') || '';
    try {
      const raw = await callReadOnly(key, 'related', [id], { timeout: 60000 });
      return json(res, 200, { ok: true, items: N.normCards(parseMaybeJson(raw), key) });
    } catch (e) {
      if (/missing function/i.test(String(e.message))) return json(res, 200, { ok: true, items: [] });
      throw e;
    }
  }

  if (p === '/api/play') {
    const key = q.get('source') || '';
    const flag = q.get('flag') || '';
    const raw = await callReadOnly(key, 'play', [flag], { timeout: 120000 });
    return json(res, 200, { ok: true, play: N.normPlay(parseMaybeJson(raw), key) });
  }

  if (p === '/api/danmu') {
    const key = q.get('source') || '';
    const payload = q.get('payload') || '{}';
    let list = [];
    let from = key;
    try {
      const raw = await callReadOnly(key, 'danmu', [payload], { timeout: 45000 });
      const arr = parseMaybeJson(raw);
      if (Array.isArray(arr)) list = arr;
    } catch {}
    // 当前源没有弹幕接口/没有弹幕：退到「弹幕专用源」（App 里的 danmuOnly 源）
    if (!list.length) {
      const cfg = await loadConfig({});
      const dmSources = sourceList(cfg).filter((s) => s.enabled && s.danmuOnly).slice(0, 3);
      for (const s of dmSources) {
        try {
          const raw = await callReadOnly(s.key, 'danmu', [payload], { timeout: 45000 });
          const arr = parseMaybeJson(raw);
          if (Array.isArray(arr) && arr.length) {
            list = arr;
            from = s.key;
            break;
          }
        } catch {}
      }
    }
    return json(res, 200, { ok: list.length > 0, list, from });
  }

  if (p === '/api/call') {
    const body = req.method === 'POST' ? await readJsonBody(req) : {};
    const key = body.source || q.get('source') || '';
    const method = body.method || q.get('method') || '';
    const args = Array.isArray(body.args) ? body.args : [];
    if (!key || !method) return fail(res, 400, 'source/method required');
    if (!/^[A-Za-z_$][\w$]*$/.test(method)) return fail(res, 400, 'bad method');
    const raw = await callSource(key, method, args, { timeout: body.timeout || 90000 });
    const parsed = parseMaybeJson(raw);
    return json(res, 200, { ok: true, result: parsed });
  }

  // 跨源搜索（换源用）：给了 sources 就排前面，其余启用中的源也一起搜
  if (p === '/api/multi-search') {
    const kw = q.get('q') || '';
    const pref = (q.get('sources') || '').split(',').filter(Boolean);
    const cfg = await loadConfig({});
    const list = sourceList(cfg).filter((s) => s.enabled && s.kind !== 'comic' && !s.danmuOnly);
    const all = [...pref, ...list.map((s) => s.key).filter((k) => !pref.includes(k))];
    const targets = all.slice(0, Number(q.get('limit') || 8));
    const results = await Promise.allSettled(
      targets.map(async (k) => {
        const raw = await callReadOnly(k, 'search', [kw, 1], { timeout: 45000 });
        return { source: k, items: N.normCards(parseMaybeJson(raw), k) };
      })
    );
    return json(res, 200, {
      ok: true,
      results: results.map((r, i) =>
        r.status === 'fulfilled' ? r.value : { source: targets[i], items: [], error: String(r.reason && r.reason.message) }
      ),
    });
  }

  if (p === '/api/refresh') {
    cache.clear();
    for (const s of sourceList(await loadConfig({ force: true }))) pool.drop(s.key);
    return json(res, 200, { ok: true });
  }

  if (p === '/api/img') return handleImage(req, res, url);
  if (p === '/api/hls') return handleHls(req, res, url);
  if (p === '/api/seg') {
    const { target, referer, ua, headers } = mediaParams(url);
    if (!/^https?:/i.test(target)) return fail(res, 400, 'bad url');
    try {
      if (isPrivateHost(new URL(target).hostname)) return fail(res, 403, 'private host');
    } catch {
      return fail(res, 400, 'bad url');
    }
    return proxyBinary(req, res, target, { referer, ua, headers });
  }

  return fail(res, 404, 'not found');
}

// ── 静态文件 ──────────────────────────────────────────
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
};

function serveStatic(req, res, pathname) {
  let rel = pathname === '/' ? '/index.html' : pathname;
  rel = decodeURIComponent(rel);
  const file = path.join(WEB_DIR, rel);
  if (!file.startsWith(WEB_DIR)) return fail(res, 403, 'forbidden');
  fs.stat(file, (err, stat) => {
    if (err || !stat.isFile()) {
      // SPA 兜底
      const idx = path.join(WEB_DIR, 'index.html');
      return fs.readFile(idx, (e2, buf) => {
        if (e2) return fail(res, 404, 'not found');
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
        res.end(buf);
      });
    }
    const ext = path.extname(file).toLowerCase();
    res.writeHead(200, {
      'content-type': MIME[ext] || 'application/octet-stream',
      'content-length': stat.size,
      'cache-control': ext === '.woff2' || ext === '.png' ? 'public, max-age=86400' : 'no-cache',
    });
    fs.createReadStream(file).pipe(res);
  });
}

async function handle(req, res) {
  const started = Date.now();
  let url;
  try {
    url = new URL(req.url, `http://${req.headers.host || HOST + ':' + PORT}`);
  } catch {
    return fail(res, 400, 'bad url');
  }
  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'access-control-allow-origin': '*',
      'access-control-allow-headers': '*',
      'access-control-allow-methods': 'GET,POST,OPTIONS',
    });
    return res.end();
  }
  try {
    // ACME http-01 校验文件（给 Let's Encrypt 续期用，需 ACME_WEBROOT）
    const acmeRoot = process.env.ACME_WEBROOT;
    if (acmeRoot && url.pathname.startsWith('/.well-known/acme-challenge/')) {
      const file = path.join(acmeRoot, '.well-known', 'acme-challenge', path.basename(url.pathname));
      return fs.readFile(file, (err, buf) => {
        if (err) return fail(res, 404, 'not found');
        res.writeHead(200, { 'content-type': 'text/plain' });
        res.end(buf);
      });
    }
    if (url.pathname.startsWith('/api/')) {
      await routeApi(req, res, url);
    } else {
      serveStatic(req, res, url.pathname);
    }
  } catch (e) {
    console.error('[api]', url.pathname, qs(url), e && e.message);
    if (!res.headersSent) fail(res, 500, (e && e.message) || 'internal error');
    else res.end();
  } finally {
    if (process.env.DEBUG_HTTP) console.log(`${req.method} ${url.pathname} ${Date.now() - started}ms`);
  }
}

function qs(url) {
  const o = {};
  for (const [k, v] of url.searchParams) o[k] = v.length > 60 ? v.slice(0, 60) + '…' : v;
  return JSON.stringify(o);
}


/** 预热：拉配置 + 跑一次默认源的首页，让第一个访客不用等冷启动 */
async function warmup() {
  const cfg = await loadConfig({});
  const list = sourceList(cfg).filter((s) => s.enabled && s.kind !== 'comic' && !s.danmuOnly);
  if (!list.length) return;
  const pick = list.find((s) => s.key === defaultSourceKey(cfg, list)) || list[0];
  const raw = await callSource(pick.key, 'homeSections', [], { timeout: 90000 });
  console.log(`[warmup] ${pick.key} ok, ${String(raw).length} bytes`);
}

module.exports = { handle, routeApi, serveStatic, warmup };
