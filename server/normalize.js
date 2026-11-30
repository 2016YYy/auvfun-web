'use strict';
// 数据归一化：把各源返回的卡片/详情/播放结果统一成网页端契约
function str(v) {
  return v == null ? '' : String(v);
}

function dedupeCards(list) {
  const out = [];
  const seen = new Set();
  for (const it of list || []) {
    if (!it || !it.id) continue;
    const k = String(it.id) + '|' + str(it.name);
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(it);
  }
  return out;
}

function normCard(c, sourceKey) {
  if (!c || typeof c !== 'object') return null;
  const id = str(c.id);
  if (!id) return null;
  const pic = str(c.pic);
  return {
    id,
    name: str(c.name) || '未知',
    pic: pic ? `/api/img?u=${encodeURIComponent(pic)}` : '',
    picRaw: pic,
    type: str(c.type),
    year: str(c.year),
    remarks: str(c.remarks),
    desc: str(c.desc),
    score: str(c.score),
    source: sourceKey || str(c.source),
  };
}

function normCards(list, sourceKey) {
  const arr = Array.isArray(list) ? list : [];
  return dedupeCards(arr.map((c) => normCard(c, sourceKey)).filter(Boolean));
}

function normSections(list, sourceKey) {
  const arr = Array.isArray(list) ? list : [];
  return arr
    .map((s) => ({
      title: str(s && s.title) || '推荐',
      key: str(s && s.key),
      items: normCards((s && s.items) || [], sourceKey),
    }))
    .filter((s) => s.items.length);
}

const MAX_EPISODES = 1200;
// 「1」「第01集」「第1话」「1(普通话版)」这类纯集数式命名，不同线路/配音会重复出现，按数字去重
const SIMPLE_EP = /^(?:第)?\s*0*(\d{1,4})\s*(?:集|话|話|回|期)?\s*(?:[（(][^)）]*[)）])?$/;

function normDetail(d, sourceKey) {
  const o = d && typeof d === 'object' ? d : {};
  const all = [];
  const seenNames = new Set();
  const seenNumbers = new Set();
  const raw = Array.isArray(o.episodes) ? o.episodes : [];
  raw.forEach((e, i) => {
    let ep;
    if (typeof e === 'string') ep = { index: i, name: e, flag: e, route: '' };
    else {
      const flag = str(e && (e.url != null ? e.url : e.flag != null ? e.flag : e.vid));
      ep = {
        index: i,
        name: str(e && e.name) || `第${i + 1}集`,
        flag,
        route: str(e && e.route),
      };
    }
    if (!ep.name) return;
    // 不少源会把多条线路的同一集全塞进列表（海贼王能到 1.3 万条），先按名字去重
    if (seenNames.has(ep.name)) return;
    const m = SIMPLE_EP.exec(ep.name.trim());
    if (m) {
      const n = Number(m[1]);
      if (seenNumbers.has(n)) return;
      seenNumbers.add(n);
    }
    seenNames.add(ep.name);
    all.push(ep);
  });
  const episodes = all.slice(0, MAX_EPISODES).map((e, i) => ({ ...e, index: i }));
  const pic = str(o.pic);
  return {
    id: str(o.id),
    name: str(o.name),
    pic: pic ? `/api/img?u=${encodeURIComponent(pic)}` : '',
    picRaw: pic,
    desc: str(o.desc),
    type: str(o.type),
    year: str(o.year),
    remarks: str(o.remarks),
    score: str(o.score),
    episodes,
    episodeCount: all.length,
    truncated: all.length > episodes.length,
    source: sourceKey,
  };
}

function mediaTypeOf(url, declared) {
  const t = String(declared || '').toLowerCase();
  if (t && t !== 'auto') return t;
  const s = String(url || '');
  if (/\.m3u8(?:$|[?#])/i.test(s)) return 'm3u8';
  if (/\.mp4(?:$|[?#])/i.test(s)) return 'mp4';
  if (/\.flv(?:$|[?#])/i.test(s)) return 'flv';
  if (/\.mpd(?:$|[?#])/i.test(s)) return 'mpd';
  return 'auto';
}

function normPlay(r, sourceKey) {
  let o = r;
  if (typeof o === 'string') {
    try {
      o = JSON.parse(o);
    } catch {
      o = { url: /^https?:/i.test(o) ? o : '' };
    }
  }
  o = o && typeof o === 'object' ? o : {};
  const url = str(o.url);
  const headers = Object.assign({}, o.header || o.headers || {});
  if (o.userAgent && !headers['User-Agent'] && !headers['user-agent']) headers['User-Agent'] = str(o.userAgent);
  if (o.referer && !headers.Referer && !headers.referer) headers.Referer = str(o.referer);
  const type = mediaTypeOf(url, o.type);
  const referer = str(o.referer || headers.Referer || headers.referer || '');
  const ua = str(o.userAgent || headers['User-Agent'] || headers['user-agent'] || '');
  const extra = {};
  for (const [k, v] of Object.entries(headers)) {
    const lower = k.toLowerCase();
    if (lower === 'referer' || lower === 'user-agent' || lower === 'host') continue;
    extra[k] = str(v);
  }
  let playUrl = '';
  if (url) {
    const q = new URLSearchParams({ u: url });
    if (referer) q.set('ref', referer);
    if (ua) q.set('ua', ua);
    if (Object.keys(extra).length) q.set('h', Buffer.from(JSON.stringify(extra)).toString('base64url'));
    playUrl = `/api/${type === 'm3u8' || type === 'mpd' ? 'hls' : 'seg'}?${q.toString()}`;
  }
  return {
    ok: !!url,
    url,
    playUrl,
    type,
    referer,
    headers,
    player: str(o.player),
    resolutions: Array.isArray(o.resolutions) ? o.resolutions : [],
    error: str(o.error || o._server_msg),
    needLogin: !!o.needLogin,
    loginMsg: str(o.loginMsg),
    needBind: !!o.needBind,
    bindMsg: str(o.bindMsg),
    source: sourceKey,
  };
}

module.exports = { str, normCard, normCards, normSections, normDetail, normPlay, mediaTypeOf, dedupeCards, MAX_EPISODES };
