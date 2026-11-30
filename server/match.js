'use strict';
// 跨源同名匹配：同一个番剧在别的源里叫什么、能不能播，用来做「自动换源」。
const { loadConfig, sourceList } = require('./config');
const N = require('./normalize');
const health = require('./health');

const TTL = 10 * 60 * 1000;
const MAX_ENTRIES = 240;

/** 归一化标题：去空格/标点/大小写，用于相似度比较 */
function nameKey(s) {
  return String(s == null ? '' : s)
    .replace(/[\s\u3000]/g, '')
    .replace(/[·:：、,，。.!！?？'"“”‘’()（）\[\]【】《》<>~\-—–_/\\|+*&%$#@^]/g, '')
    .toLowerCase();
}

function bigrams(s) {
  const out = new Set();
  for (let i = 0; i < s.length - 1; i++) out.add(s.slice(i, i + 2));
  if (!out.size && s) out.add(s);
  return out;
}

/** 0~1 的相似度 */
function similarity(a, b) {
  const x = nameKey(a);
  const y = nameKey(b);
  if (!x || !y) return 0;
  if (x === y) return 1;
  if (x.includes(y) || y.includes(x)) {
    const ratio = Math.min(x.length, y.length) / Math.max(x.length, y.length);
    return 0.72 + 0.24 * ratio;
  }
  const A = bigrams(x);
  const B = bigrams(y);
  let hit = 0;
  for (const g of A) if (B.has(g)) hit++;
  return (2 * hit) / (A.size + B.size);
}

/** 从剧集名里抠出集数，用来跨源对齐同一集 */
function episodeNo(name) {
  const m = /(\d{1,5})/.exec(String(name || ''));
  return m ? Number(m[1]) : null;
}

/** 把「要看的这一集」映射到候选源的剧集列表上 */
function mapEpisode(episodes, want) {
  if (!episodes || !episodes.length) return null;
  const byIndex = (i) => episodes[Math.min(Math.max(0, i), episodes.length - 1)];
  if (want.name) {
    const exact = episodes.find((e) => e.name === want.name);
    if (exact) return exact;
    const n = episodeNo(want.name);
    if (n != null) {
      const same = episodes.find((e) => episodeNo(e.name) === n);
      if (same) return same;
    }
    let best = null;
    let bestScore = 0;
    for (const e of episodes) {
      const sc = similarity(e.name, want.name);
      if (sc > bestScore) {
        bestScore = sc;
        best = e;
      }
    }
    if (best && bestScore >= 0.6) return best;
  }
  return byIndex(Number(want.index) || 0);
}

const THRESHOLD = 0.55;

function createMatcher({
  callReadOnly,
  parseMaybeJson,
  searchTimeout = 45000,
  detailTimeout = 45000,
  maxSources = 8,
  searchCached = null,
}) {
  const cache = new Map(); // titleKey -> {at, data}

  async function searchOne(key, kw) {
    // 有共享缓存就用它：搜索页刚搜过的词，换源/片源面板能直接复用
    if (searchCached) return searchCached(key, kw, searchTimeout);
    const raw = await callReadOnly(key, 'search', [kw, 1], { timeout: searchTimeout });
    return N.normCards(parseMaybeJson(raw), key);
  }

  async function detailOne(key, id) {
    const raw = await callReadOnly(key, 'detail', [id], { timeout: detailTimeout });
    return N.normDetail(parseMaybeJson(raw), key);
  }

  function pickBest(items, title) {
    let bestItem = null;
    let bestScore = 0;
    for (const it of items || []) {
      const sc = similarity(it.name, title);
      if (sc > bestScore) {
        bestScore = sc;
        bestItem = it;
      }
    }
    return bestItem && bestScore >= THRESHOLD ? { item: bestItem, score: bestScore } : null;
  }

  /**
   * 找同一部番剧在其它源的播放地址
   * @param {{exclude?:string, limit?:number, withEpisodes?:boolean, want?:{name?:string,index?:number}}} opts
   * @returns {Promise<{title:string, candidates:Array, tried:Array}>}
   */
  async function find(title, { exclude = '', limit = 6, withEpisodes = true, want = {} } = {}) {
    const base = await resolve(title, { exclude, limit, withEpisodes });
    const candidates = base.candidates.map((c) => ({
      ...c,
      ep: c.detail ? mapEpisode(c.detail.episodes, want) : null,
      detail: undefined,
    }));
    for (const c of candidates) {
      delete c.detail;
      if (c.ep) c.ep = { index: c.ep.index, name: c.ep.name };
    }
    return { title, candidates: candidates.slice(0, limit), tried: base.tried };
  }

  /** 重的部分（跨源搜索 + 详情）单独缓存，同一部番剧换集不用重跑 */
  async function resolve(title, { exclude = '', limit = 6, withEpisodes = true }) {
    const nk = nameKey(title);
    if (!nk) return { candidates: [], tried: [] };
    const ck = [nk, exclude, limit, withEpisodes ? 1 : 0].join('|');
    const hit = cache.get(ck);
    if (hit && Date.now() - hit.at < TTL) return hit.data;

    const cfg = await loadConfig({});
    const list = sourceList(cfg).filter((s) => s.enabled && s.kind !== 'comic' && !s.danmuOnly);
    const keys = health
      .ranked(list.map((s) => s.key))
      .filter((x) => x.key !== exclude && x.state !== 'fail' && !(x.caps && x.caps.play === false))
      .slice(0, Math.max(limit, maxSources))
      .map((x) => x.key);

    const settled = await Promise.allSettled(keys.map((k) => searchOne(k, title)));
    const tried = [];
    const matched = [];
    settled.forEach((r, i) => {
      const key = keys[i];
      if (r.status !== 'fulfilled') {
        tried.push({ source: key, error: String((r.reason && r.reason.message) || r.reason).slice(0, 160) });
        return;
      }
      const pick = pickBest(r.value, title);
      if (!pick) {
        tried.push({ source: key, error: r.value.length ? '没有同名条目' : '无结果' });
        return;
      }
      matched.push({ source: key, item: pick.item, score: pick.score });
    });

    let candidates = matched;
    if (withEpisodes) {
      const details = await Promise.allSettled(
        matched.map(async (m) => ({ ...m, d: await detailOne(m.source, m.item.id) }))
      );
      candidates = [];
      details.forEach((r, i) => {
        const m = matched[i];
        if (r.status !== 'fulfilled') {
          tried.push({ source: m.source, error: String((r.reason && r.reason.message) || r.reason).slice(0, 160) });
          return;
        }
        const d = r.value.d;
        if (!d.episodes || !d.episodes.length) {
          tried.push({ source: m.source, error: '没有可播放剧集' });
          return;
        }
        candidates.push({
          source: m.source,
          score: Number(m.score.toFixed(3)),
          item: {
            id: d.id || m.item.id,
            name: d.name || m.item.name,
            pic: d.pic || m.item.pic,
            year: d.year || m.item.year,
            type: d.type || m.item.type,
            score: d.score || m.item.score,
            remarks: d.remarks || m.item.remarks,
            desc: d.desc || m.item.desc,
          },
          episodeCount: d.episodeCount || d.episodes.length,
          sample: d.episodes.slice(0, 3).map((e) => e.name),
          detail: d,
        });
      });
    }

    // 先按能不能播（有剧集）再看健康度，最后看标题相似度
    const order = new Map(health.ranked(candidates.map((c) => c.source)).map((x, i) => [x.key, i]));
    candidates.sort((a, b) => {
      const oa = order.has(a.source) ? order.get(a.source) : 99;
      const ob = order.has(b.source) ? order.get(b.source) : 99;
      if (oa !== ob) return oa - ob;
      return b.score - a.score;
    });

    const data = { candidates: candidates.slice(0, limit), tried };
    cache.set(ck, { at: Date.now(), data });
    if (cache.size > MAX_ENTRIES) {
      const oldest = cache.keys().next().value;
      cache.delete(oldest);
    }
    return data;
  }

  function clear() {
    cache.clear();
  }

  return { find, clear };
}

module.exports = { createMatcher, similarity, nameKey };
