'use strict';
// 源健康度：后台探测每个源能不能用、多快，前端据此自动选源 / 自动换源。
const TTL_OK = 8 * 60 * 1000;
const TTL_BAD = 90 * 1000;

const recs = new Map(); // key -> {state, ms, at, err, caps}
let probeFn = null;
let running = null;

function setProbe(fn) {
  probeFn = fn;
}

function record(key, state, ms, extra = {}) {
  const prev = recs.get(key);
  const caps = { ...((prev && prev.caps) || {}), ...((extra && extra.caps) || {}) };
  recs.set(key, { ...extra, caps, state, ms: Math.round(ms), at: Date.now(), err: (extra && extra.err) || '' });
}

function statusOf(key) {
  const r = recs.get(key);
  if (!r) return { state: 'unknown', ms: 0, at: 0, err: '', caps: {} };
  const ttl = r.state === 'fail' ? TTL_BAD : TTL_OK;
  const stale = Date.now() - r.at > ttl;
  return { state: stale ? 'unknown' : r.state, ms: r.ms, at: r.at, err: r.err || '', caps: r.caps || {}, stale };
}

function all() {
  const out = {};
  for (const k of recs.keys()) out[k] = statusOf(k);
  return out;
}

/** ok 优先、按延迟升序；unknown 次之；fail 最后 */
function rankWeight(state) {
  if (state === 'ok') return 0;
  if (state === 'slow') return 1;
  if (state === 'weak') return 2;
  if (state === 'unknown') return 3;
  return 4;
}

/**
 * 内容偏好：健康度只说明「连得上、快不快」，不说明「首页是不是番剧」。
 * 有的源实测 6ms，但目录里全是少儿儿歌 —— 光看延迟会把首页交给它。
 * 所以再给一份人工排过的顺序，只在同样健康的源之间做首选。
 */
let preferList = [];

function setPreference(list) {
  preferList = Array.isArray(list) ? list.filter(Boolean) : [];
}

function ranked(keys) {
  const list = (keys || []).map((k) => ({ key: k, ...statusOf(k) }));
  list.sort((a, b) => {
    const wa = rankWeight(a.state);
    const wb = rankWeight(b.state);
    if (wa !== wb) return wa - wb;
    return (a.ms || 0) - (b.ms || 0);
  });
  return list;
}

/** 挑最好的源：优先能播的、ok/slow/weak，已知失败的一律靠后 */
function best(keys, { prefer = '', playFirst = false } = {}) {
  const list = ranked(keys);
  const selectable = (x) => rankWeight(x.state) <= 3;
  const pick = (arr) => arr.find((x) => x.key === prefer) || arr[0];
  if (playFirst) {
    const good = list.filter((x) => selectable(x) && !(x.caps && x.caps.play === false));
    if (good.length) {
      // 健康的源里，优先用目录质量好的那个（配置里的偏好顺序）
      const curated = preferList.find((k) =>
        good.some((x) => x.key === k && rankWeight(x.state) <= 1)
      );
      if (curated) return curated;
      return pick(good).key;
    }
  }
  if (prefer) {
    const p = list.find((x) => x.key === prefer);
    if (p && selectable(p)) return prefer;
  }
  const any = list.filter(selectable);
  if (any.length) return any[0].key;
  return prefer || (list[0] && list[0].key) || '';
}

/** 主源之外的候选，按健康度排序 */
function fallbacks(keys, exclude) {
  return ranked(keys)
    .filter((x) => x.key !== exclude && rankWeight(x.state) <= 3)
    .map((x) => x.key);
}

const PROBE_KEYWORD = '海贼王';

async function probeOne(key) {
  const started = Date.now();
  const elapsed = () => Date.now() - started;
  // 先问插件自己的 config()：browseOnly 的源（豆瓣这类）只做索引、不能播放
  let caps = {};
  try {
    const rawCfg = await probeFn(key, 'config', [], { timeout: 8000 });
    const cfg = JSON.parse(rawCfg);
    if (cfg && typeof cfg === 'object') {
      caps.browseOnly = !!cfg.browseOnly;
      if (cfg.browseOnly) caps.play = false;
    }
  } catch {}

  let raw;
  try {
    raw = await probeFn(key, 'homeSections', [], { timeout: 20000 });
  } catch (e) {
    const msg = String((e && e.message) || e);
    if (!/missing function/i.test(msg)) {
      record(key, 'fail', elapsed(), { err: msg.slice(0, 200), caps });
      return statusOf(key);
    }
    return probeSearch(key, elapsed, 'no-home', caps);
  }
  let sections = [];
  try {
    sections = JSON.parse(raw);
  } catch {}
  const items = Array.isArray(sections) ? sections.reduce((n, s) => n + ((s && s.items && s.items.length) || 0), 0) : 0;
  if (items > 0) {
    record(key, 'ok', elapsed(), { caps: { ...caps, home: true }, err: '' });
    return statusOf(key);
  }
  // 有 homeSections 但返回空：再确认能不能搜到东西
  return probeSearch(key, elapsed, 'empty-home', caps);
}

async function probeSearch(key, elapsed, reason, caps = {}) {
  try {
    const raw = await probeFn(key, 'search', [PROBE_KEYWORD, 1], { timeout: 25000 });
    let arr = [];
    try {
      arr = JSON.parse(raw);
    } catch {}
    const n = Array.isArray(arr) ? arr.length : 0;
    if (n > 0) record(key, 'ok', elapsed(), { caps: { ...caps, home: false, search: true }, err: '' });
    else
      record(key, 'weak', elapsed(), {
        caps: { ...caps, home: false, search: true },
        err: reason === 'empty-home' ? '首页为空' : '搜不到内容',
      });
  } catch (e) {
    const msg = String((e && e.message) || e);
    if (/missing function/i.test(msg)) record(key, 'weak', elapsed(), { caps, err: '不支持首页/搜索' });
    else record(key, 'fail', elapsed(), { caps, err: msg.slice(0, 200) });
  }
  return statusOf(key);
}

/** 并发探测一批源；同一时刻只跑一轮 */
async function probeAll(keys, { concurrency = 2 } = {}) {
  if (running) return running;
  if (!probeFn) return;
  const queue = keys.slice();
  running = (async () => {
    const workers = new Array(Math.min(concurrency, queue.length || 1)).fill(0).map(async () => {
      while (queue.length) {
        const k = queue.shift();
        try {
          await probeOne(k);
        } catch {}
      }
    });
    await Promise.all(workers);
  })().finally(() => {
    running = null;
  });
  return running;
}

function probing() {
  return !!running;
}

/** 只更新能力标记（比如 detail 里发现这个源能不能出剧集） */
function setCaps(key, caps) {
  const prev = recs.get(key);
  if (!prev) {
    recs.set(key, { state: 'unknown', ms: 0, at: Date.now(), err: '', caps: { ...caps } });
    return;
  }
  recs.set(key, { ...prev, caps: { ...(prev.caps || {}), ...caps } });
}

module.exports = { setProbe, setPreference, statusOf, all, ranked, best, fallbacks, probeOne, probeAll, probing, record, setCaps };
