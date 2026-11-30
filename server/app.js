'use strict';
// AuvFun / Lanerc 网页版 —— 可移植请求处理器（本地服务器与 Vercel 共用）
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { URL } = require('node:url');

const { loadConfig, sourceList, extras, defaultSourceKey, catalogPreference } = require('./config');
const { getSourceCode, storeFor } = require('./store');
const { RuntimePool } = require('./runtime/host');
const { parseSuffixedUrl, proxyBinary, rewritePlaylist, fetchBuffer, isPrivateHost, probeMediaUrl } = require('./media');
const health = require('./health');
const { createMatcher } = require('./match');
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

// Vercel 的函数有 60s 上限：跨源并发请求要压低超时，宁可少试几个源也别 504
const FAST = !!process.env.VERCEL;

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

// ── 源健康度 / 跨源匹配 ────────────────────────────────
health.setProbe((key, method, args, opts) => callSource(key, method, args, opts));
const matcher = createMatcher({
  callReadOnly,
  parseMaybeJson,
  searchTimeout: FAST ? 20000 : 45000,
  detailTimeout: FAST ? 20000 : 45000,
  maxSources: FAST ? 5 : 8,
  // 搜索页搜过的词已在缓存里，换源/片源面板直接复用，不再重打一遍所有源
  searchCached: (key, kw, timeout) => searchOne(key, kw, timeout).then((r) => r.items),
});

/** 能在网页端看的源（排除漫画、纯弹幕、被官方关掉的） */
function videoSources(list) {
  return (list || []).filter((s) => s.enabled && s.kind !== 'comic' && !s.danmuOnly);
}

async function sourceKeys() {
  const cfg = await loadConfig({});
  return videoSources(sourceList(cfg)).map((s) => s.key);
}

/** 后台探测还没结论的源，不阻塞当前请求 */
function kickProbe(keys, { force = false } = {}) {
  const targets = (keys || []).filter((k) => force || health.statusOf(k).state === 'unknown');
  if (!targets.length || health.probing()) return;
  health.probeAll(targets, { concurrency: FAST ? 4 : 2 }).catch(() => {});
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

function homeOf(key) {
  return cached('home:' + key, 5 * 60 * 1000, async () => {
    const raw = await callReadOnly(key, 'homeSections', [], { timeout: 90000 });
    return N.normSections(parseMaybeJson(raw), key);
  });
}

function catsOf(key) {
  return cached('cats:' + key, 30 * 60 * 1000, async () => {
    const raw = await callReadOnly(key, 'categories', []);
    const arr = parseMaybeJson(raw);
    return Array.isArray(arr) ? arr : [];
  });
}

/** 详情（带 flag，服务端自己用）；对外只发集名 + 索引，flag 太大不外泄 */
function detailOf(key, id) {
  return cached(`detail:${key}:${id}`, 3 * 60 * 1000, async () => {
    const raw = await callReadOnly(key, 'detail', [id], { timeout: 90000 });
    const d = N.normDetail(parseMaybeJson(raw), key);
    // 顺便记住这个源能不能出剧集：自动选源时优先能播的
    health.setCaps(key, { play: d.episodes.length > 0 });
    return d;
  });
}

function publicDetail(d) {
  return {
    ...d,
    episodes: (d.episodes || []).map((e) => ({ index: e.index, name: e.name })),
  };
}

/**
 * 首页/分类这种「哪个源给都一样」的数据：主源挂了自动往下试，
 * 返回真正出数据的那个源，前端据此静默切换。
 */
async function withFailover(kind, requested, loader, { tries = 3, emptyIsFail = true } = {}) {
  const cfg = await loadConfig({});
  const list = sourceList(cfg);
  const keys = videoSources(list).map((s) => s.key);
  if (!keys.length) throw new Error('配置里没有可用的源');
  health.setPreference(catalogPreference(list));
  const prefer = requested && keys.includes(requested) ? requested : health.best(keys, { prefer: defaultSourceKey(cfg, list), playFirst: true });
  const order = [prefer, ...health.fallbacks(keys, prefer)].filter((k, i, a) => a.indexOf(k) === i).slice(0, tries);
  const failures = [];
  for (const key of order) {
    const t0 = Date.now();
    try {
      const data = await loader(key);
      if (emptyIsFail && (!data || !data.length)) {
        failures.push({ source: key, error: kind === 'home' ? '首页为空' : '没有分类' });
        health.record(key, 'weak', Date.now() - t0, { err: 'empty' });
        continue;
      }
      health.record(key, 'ok', Date.now() - t0, { caps: { [kind]: true } });
      return { source: key, requested: requested || '', switched: !!requested && key !== requested, failures };
    } catch (e) {
      const msg = String((e && e.message) || e).slice(0, 200);
      failures.push({ source: key, error: msg });
      health.record(key, 'fail', Date.now() - t0, { err: msg });
    }
  }
  const hint = failures.map((f) => `${f.source}: ${f.error}`).join('; ');
  throw new Error(`所有源都拿不到${kind === 'home' ? '首页' : '分类'}（${hint.slice(0, 300)}）`);
}

// ── 跨源搜索：结果缓存 + 同词合流 ─────────────────────
// 搜索是纯查询：同一个词 3 分钟内再搜（换页回来、按两次回车、换源面板重搜）
// 直接复用结果，不再打一遍所有源；同一时刻同一个 (源,词) 只发一次。
const SEARCH_TTL = 3 * 60 * 1000;
const searchHits = new Map(); // `${key}\0${kw}` -> { at, value }
const searchInflight = new Map(); // 同上 -> Promise

function searchId(key, kw) {
  return key + '\u0000' + String(kw).trim().toLowerCase();
}

function pruneSearch(set) {
  if (set.size <= 400) return;
  const drop = set.size - 300;
  let i = 0;
  for (const k of set.keys()) {
    set.delete(k);
    if (++i >= drop) break;
  }
}

function searchOne(key, kw, timeout) {
  const id = searchId(key, kw);
  const hit = searchHits.get(id);
  if (hit && Date.now() - hit.at < SEARCH_TTL) {
    return Promise.resolve({ ...hit.value, cached: true, ms: 0 });
  }
  const running = searchInflight.get(id);
  if (running) return running;
  const t0 = Date.now();
  const p = callSource(key, 'search', [kw, 1], { timeout })
    .then((raw) => {
      const items = N.normCards(parseMaybeJson(raw), key);
      const value = { source: key, items, ms: Date.now() - t0 };
      searchHits.set(id, { at: Date.now(), value });
      pruneSearch(searchHits);
      return value;
    })
    .finally(() => searchInflight.delete(id));
  searchInflight.set(id, p);
  return p;
}

/** 搜索目标：显式指定的排前面，其余按健康度，已判定失败的源不搜 */
async function searchTargets(pref, limit, only = false) {
  const cfg = await loadConfig({});
  const list = videoSources(sourceList(cfg));
  health.setPreference(catalogPreference(list));
  const keys = list.map((s) => s.key);
  // only=1：只搜点名的源（前端补搜慢源用）
  if (only) return pref.filter((k) => keys.includes(k)).slice(0, 12);
  const ranked = health.ranked(keys).filter((x) => x.state !== 'fail');
  const all = [...pref, ...ranked.map((x) => x.key).filter((k) => !pref.includes(k))];
  return all.slice(0, limit || (FAST ? 7 : 9));
}

/** NDJSON 输出：每行一个事件，前端边收边渲染 */
function ndjson(res) {
  let closed = false;
  res.writeHead(200, {
    'content-type': 'application/x-ndjson; charset=utf-8',
    'cache-control': 'no-store, no-transform',
    'x-accel-buffering': 'no',
    'access-control-allow-origin': '*',
  });
  res.on('close', () => {
    closed = true;
  });
  const send = (obj) => {
    if (closed) return;
    try {
      res.write(JSON.stringify(obj) + '\n');
    } catch {
      closed = true;
    }
  };
  return {
    send,
    get closed() {
      return closed;
    },
    end(obj) {
      if (obj) send(obj);
      if (!closed) {
        try {
          res.end();
        } catch {}
      }
      closed = true;
    },
  };
}

async function streamMultiSearch(req, res, kw, targets, perSource, softDeadline) {
  const out = ndjson(res);
  const t0 = Date.now();
  const reported = new Set();
  const report = (source, items, extra) => {
    if (out.closed || reported.has(source)) return;
    reported.add(source);
    out.send({
      type: 'source',
      source,
      items,
      ms: extra.ms,
      cached: !!extra.cached,
      error: extra.error,
      timeout: !!extra.timeout,
      health: health.statusOf(source).state,
    });
  };

  out.send({
    type: 'start',
    q: kw,
    total: targets.length,
    sources: targets.map((k) => ({ key: k, health: health.statusOf(k).state })),
  });

  const jobs = targets.map((k) =>
    searchOne(k, kw, perSource).then(
      (r) => {
        report(k, r.items, { ms: r.ms, cached: r.cached });
        if (!r.cached) health.record(k, r.ms > 5000 ? 'slow' : 'ok', r.ms);
        return r;
      },
      (e) => {
        const msg = String((e && e.message) || e).slice(0, 200);
        report(k, [], { error: msg });
        health.record(k, 'fail', Date.now() - t0, { err: msg });
        return null;
      }
    )
  );

  // 到点就收工：还没回来的源先标记成「太慢」，它们的结果照样会进缓存，
  // 页面自动补搜一次（或在别处再搜同一个词）就是秒出。
  const guard = new Promise((r) => {
    const t = setTimeout(r, softDeadline);
    t.unref?.();
  });
  await Promise.race([Promise.all(jobs), guard]);
  for (const k of targets) report(k, [], { error: '太慢，先不等了', timeout: true });
  out.end({ type: 'done', tookMs: Date.now() - t0, done: reported.size, total: targets.length });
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
    const keys = videoSources(list).map((s) => s.key);
    const dk = defaultSourceKey(cfg, list);
    health.setPreference(catalogPreference(list));
    kickProbe(keys);
    return json(res, 200, {
      ok: true,
      sources: list.map((s) => ({
        key: s.key,
        title: s.title,
        desc: s.desc,
        kind: s.kind,
        danmuOnly: s.danmuOnly,
        enabled: s.enabled,
        health: health.statusOf(s.key),
      })),
      defaultKey: dk,
      bestKey: health.best(keys, { prefer: dk, playFirst: true }),
      extras: extras(cfg),
    });
  }

  // 源列表 + 健康度（前端「选源」面板与自动选源都靠它）
  if (p === '/api/sources') {
    const cfg = await loadConfig({});
    const list = sourceList(cfg);
    const keys = videoSources(list).map((s) => s.key);
    const dk = defaultSourceKey(cfg, list);
    health.setPreference(catalogPreference(list));
    // 探测一律放后台跑，前端轮询拿进度（Vercel 上等完会 504）
    kickProbe(keys, { force: q.get('probe') === '1' || q.get('force') === '1' });
    return json(res, 200, {
      ok: true,
      sources: list.map((s) => ({
        key: s.key,
        title: s.title,
        desc: s.desc,
        kind: s.kind,
        danmuOnly: s.danmuOnly,
        enabled: s.enabled,
        health: health.statusOf(s.key),
      })),
      defaultKey: dk,
      bestKey: health.best(keys, { prefer: dk, playFirst: true }),
      probing: health.probing(),
    });
  }

  if (p === '/api/home') {
    const requested = q.get('source') === 'auto' ? '' : q.get('source') || '';
    const r = await withFailover('home', requested, homeOf);
    json(res, 200, { ok: true, ...r, sections: await homeOf(r.source) });
    kickProbe(await sourceKeys().catch(() => []));
    return;
  }

  if (p === '/api/categories') {
    const requested = q.get('source') === 'auto' ? '' : q.get('source') || '';
    const r = await withFailover('categories', requested, catsOf);
    json(res, 200, { ok: true, ...r, categories: await catsOf(r.source) });
    return;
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
    const d = await detailOf(key, id);
    return json(res, 200, { ok: true, detail: publicDetail(d) });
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
    let flag = q.get('flag') || '';
    // 新契约：只报 source + id + index，flag 由服务端从缓存的详情里取（详情包体因此小一个数量级）
    if (!flag && q.get('id') && q.get('index') != null) {
      const d = await detailOf(key, q.get('id'));
      const ep = d.episodes[Number(q.get('index'))];
      if (!ep || !ep.flag) return json(res, 200, { ok: true, play: { ok: false, error: '这一集没有播放地址' } });
      flag = ep.flag;
    }
    if (!flag) return fail(res, 400, 'flag or id+index required');
    const raw = await callReadOnly(key, 'play', [flag], { timeout: 120000 });
    const play = N.normPlay(parseMaybeJson(raw), key);
    // 顺手验一下地址活不活：死链直接判 false，前端立刻换源，不用等播放器超时
    if (play.ok && play.url && q.get('verify') !== '0') {
      const hdr = Object.assign({}, play.headers || {});
      delete hdr.Referer;
      delete hdr.referer;
      delete hdr['User-Agent'];
      delete hdr['user-agent'];
      const probe = await probeMediaUrl(play.url, {
        referer: play.referer,
        ua: play.headers && (play.headers['User-Agent'] || play.headers['user-agent']),
        headers: hdr,
        timeout: 9000,
      });
      play.reachable = probe.reachable;
      play.note = probe.note;
      if (probe.reachable === false) {
        play.ok = false;
        play.error = '播放地址已失效：' + probe.note;
      }
    }
    return json(res, 200, { ok: true, play });
  }

  // 跨源同名匹配：自动换源 / 「其它片源」面板
  if (p === '/api/match') {
    const title = q.get('title') || '';
    if (!title) return fail(res, 400, 'title required');
    const data = await matcher.find(title, {
      exclude: q.get('exclude') || '',
      limit: Math.max(1, Math.min(8, Number(q.get('limit') || 6))),
      withEpisodes: q.get('episodes') !== '0',
      want: { name: q.get('ep') || '', index: Number(q.get('epIndex') || 0) },
    });
    return json(res, 200, { ok: true, ...data });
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

  // 跨源搜索（搜索页 / 换源用）：给了 sources 就排前面，其余启用中的源也一起搜
  // stream=1 → NDJSON，谁先回来先发谁（前端边收边渲染，不用等最慢的源）
  if (p === '/api/multi-search') {
    const kw = (q.get('q') || '').trim();
    if (!kw) return fail(res, 400, 'q required');
    const pref = (q.get('sources') || '').split(',').filter(Boolean);
    const only = q.get('only') === '1';
    const targets = await searchTargets(pref, Number(q.get('limit') || (FAST ? 7 : 9)), only);
    // perSource 给的是「后台继续跑」的耐心；softDeadline 是「页面先收工」的时间。
    // 慢慢来的源不会拖住页面，结果照样进缓存，补搜一次就秒出。
    const perSource = Math.max(4000, Number(q.get('timeout') || 30000));
    const softDeadline = Math.max(1500, Number(q.get('deadline') || 6500));
    if (q.get('stream') === '1') return streamMultiSearch(req, res, kw, targets, perSource, softDeadline);
    const results = await Promise.allSettled(
      targets.map((k) => searchOne(k, kw, Math.min(perSource, softDeadline + 2000)))
    );
    return json(res, 200, {
      ok: true,
      results: results.map((r, i) =>
        r.status === 'fulfilled'
          ? { ...r.value, health: health.statusOf(targets[i]).state }
          : { source: targets[i], items: [], error: String(r.reason && r.reason.message), health: health.statusOf(targets[i]).state }
      ),
    });
  }

  if (p === '/api/refresh') {
    cache.clear();
    matcher.clear();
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
    // /assets/ 下都是带 hash 的产物，可以长缓存；HTML 必须每次回源，否则更新后用户还在跑旧版
    const hashed = /^\/assets\//.test(rel);
    res.writeHead(200, {
      'content-type': MIME[ext] || 'application/octet-stream',
      'content-length': stat.size,
      'cache-control': hashed
        ? 'public, max-age=31536000, immutable'
        : ext === '.woff2' || ext === '.png'
          ? 'public, max-age=86400'
          : 'no-cache',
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
    console.error('[api]', url.pathname, qs(url), scrubError(e && e.message, url));
    if (!res.headersSent) fail(res, 500, (e && e.message) || 'internal error');
    else res.end();
  } finally {
    if (process.env.DEBUG_HTTP) console.log(`${req.method} ${url.pathname} ${Date.now() - started}ms`);
  }
}

/**
 * 出错日志里的查询串：只留「够定位问题」的部分。
 * 关键词、番剧名、弹幕载荷、图片/切片地址都属于「用户在看什么」，不写进日志（journald 会留存）。
 */
const PRIVATE_PARAMS = new Set(['q', 'title', 'payload', 'ep', 'filters', 'u', 'ref', 'ua', 'h', 'n', 'p']);

function qs(url) {
  const o = {};
  for (const [k, v] of url.searchParams) {
    if (PRIVATE_PARAMS.has(k)) o[k] = v ? `<${v.length} 字>` : '';
    else o[k] = v.length > 60 ? v.slice(0, 60) + '…' : v;
  }
  return JSON.stringify(o);
}

/** 源站的报错里常把整条 URL（含关键词）带出来，写日志前把这些抹掉 */
function scrubError(message, url) {
  let out = String(message || '');
  out = out.replace(/(https?:\/\/[^\s?#]+)[^\s]*/g, '$1');
  for (const k of PRIVATE_PARAMS) {
    const v = url && url.searchParams.get(k);
    if (!v || v.length < 2) continue;
    out = out.split(v).join('<' + k + '>');
    try {
      const dec = decodeURIComponent(v);
      if (dec !== v) out = out.split(dec).join('<' + k + '>');
    } catch {}
  }
  return out;
}


/** 预热：拉配置 + 跑一次默认源的首页，并后台探一遍所有源的健康度 */
async function warmup() {
  const cfg = await loadConfig({});
  const list = videoSources(sourceList(cfg));
  if (!list.length) return;
  const keys = list.map((s) => s.key);
  health.setPreference(catalogPreference(list));
  const pick = health.best(keys, { prefer: defaultSourceKey(cfg, list), playFirst: true });
  if (!pick) return;
  try {
    const raw = await callSource(pick, 'homeSections', [], { timeout: 90000 });
    console.log(`[warmup] ${pick} ok, ${String(raw).length} bytes`);
  } catch (e) {
    console.log(`[warmup] ${pick} failed: ${e.message}`);
  }
  // 探完所有源，前端第一次打开就能按健康度自动选源
  health.probeAll(keys, { concurrency: 2 }).catch(() => {});
}

module.exports = { handle, routeApi, serveStatic, warmup, scrubError, qs };
