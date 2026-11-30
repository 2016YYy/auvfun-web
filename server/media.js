'use strict';
// 图片 / m3u8 / 视频切片代理：解决防盗链（Referer+UA）、CORS、Range 透传
const http = require('node:http');
const https = require('node:https');

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';

/** 解析 App 图床约定：url@Referer=xxx@User-Agent=yyy */
function parseSuffixedUrl(raw) {
  let u = String(raw || '');
  const out = { url: u, referer: '', ua: '' };
  const idx = u.indexOf('@Referer=');
  const idx2 = u.indexOf('@User-Agent=');
  const cut = Math.min(...[idx, idx2].filter((i) => i > 0));
  if (Number.isFinite(cut) && cut > 0) {
    const rest = u.slice(cut);
    out.url = u.slice(0, cut);
    for (const m of rest.matchAll(/@(Referer|User-Agent)=([^@]*)/g)) {
      if (m[1] === 'Referer') out.referer = m[2];
      else out.ua = m[2];
    }
  }
  return out;
}

function isPrivateHost(hostname) {
  const h = String(hostname || '').toLowerCase();
  if (h === 'localhost' || h.endsWith('.local')) return true;
  if (/^(127\.|10\.|192\.168\.|169\.254\.|0\.)/.test(h)) return true;
  if (/^172\.(1[6-9]|2\d|3[01])\./.test(h)) return true;
  if (h === '::1' || h === '[::1]') return true;
  return false;
}

function buildHeaders({ referer, ua, extra, range }) {
  const headers = {
    'user-agent': ua || UA,
    accept: '*/*',
    'accept-language': 'zh-CN,zh;q=0.9,en;q=0.8',
  };
  if (referer) headers.referer = referer;
  if (range) headers.range = range;
  Object.assign(headers, extra || {});
  return headers;
}

/** Node 原生请求（可拿到裸响应，支持 Range 透传与流式） */
function requestStream(target, opts, { method = 'GET', headers = {}, timeout = 30000 } = {}) {
  return new Promise((resolve, reject) => {
    let url;
    try {
      url = new URL(target);
    } catch (e) {
      return reject(e);
    }
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return reject(new Error('bad protocol'));
    const mod = url.protocol === 'https:' ? https : http;
    const req = mod.request(
      url,
      {
        method,
        headers,
        timeout,
      },
      (res) => resolve(res)
    );
    req.on('timeout', () => {
      req.destroy(new Error('timeout'));
    });
    req.on('error', reject);
    req.end();
  });
}

async function fetchBuffer(target, { referer, ua, headers, timeout = 30000, maxBytes = 40 * 1024 * 1024 } = {}) {
  const res = await requestStream(target, null, { headers: buildHeaders({ referer, ua, extra: headers }), timeout });
  if (res.statusCode >= 400) {
    res.resume();
    throw new Error('HTTP ' + res.statusCode);
  }
  const chunks = [];
  let total = 0;
  for await (const chunk of res) {
    total += chunk.length;
    if (total > maxBytes) {
      res.destroy();
      break;
    }
    chunks.push(chunk);
  }
  return { body: Buffer.concat(chunks), headers: res.headers, status: res.statusCode };
}

function guessType(u, fallback) {
  const s = String(u || '').toLowerCase();
  if (/\.png(\?|$)/.test(s)) return 'image/png';
  if (/\.webp(\?|$)/.test(s)) return 'image/webp';
  if (/\.gif(\?|$)/.test(s)) return 'image/gif';
  if (/\.jpe?g(\?|$)/.test(s)) return 'image/jpeg';
  if (/\.svg(\?|$)/.test(s)) return 'image/svg+xml';
  if (/\.m3u8(\?|$)/.test(s)) return 'application/vnd.apple.mpegurl';
  return fallback || 'application/octet-stream';
}

/** 代理请求转发（图片/切片），保留 Range 语义 */
async function proxyBinary(req, res, target, opts) {
  const headers = buildHeaders({ referer: opts.referer, ua: opts.ua, extra: opts.headers, range: req.headers.range });
  let upstream;
  try {
    upstream = await requestStream(target, null, { method: req.method === 'HEAD' ? 'HEAD' : 'GET', headers });
  } catch (e) {
    res.writeHead(502, { 'content-type': 'text/plain; charset=utf-8' });
    return res.end('upstream error: ' + e.message);
  }
  const status = upstream.statusCode || 502;
  const passHeaders = {
    'content-type': upstream.headers['content-type'] || guessType(target, opts.fallbackType),
    'cache-control': opts.cacheControl || 'public, max-age=600',
    'access-control-allow-origin': '*',
  };
  for (const k of ['content-length', 'content-range', 'accept-ranges', 'last-modified', 'etag']) {
    if (upstream.headers[k]) passHeaders[k] = upstream.headers[k];
  }
  res.writeHead(status === 200 || status === 206 ? status : 502, passHeaders);
  if (req.method === 'HEAD') {
    upstream.resume();
    return res.end();
  }
  upstream.pipe(res);
  upstream.on('error', () => res.destroy());
}

/** m3u8 重写：把切片/key/子播放列表全部改走本机代理 */function rewritePlaylist(text, baseUrl, makeUrl) {
  const lines = String(text).split(/\r?\n/);
  const out = [];
  let nextIsPlaylist = false;
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) {
      out.push(rawLine);
      continue;
    }
    if (line.startsWith('#')) {
      let rewritten = line;
      // URI="..." 出现在 EXT-X-KEY / EXT-X-MAP / EXT-X-MEDIA / EXT-X-I-FRAME-STREAM-INF
      rewritten = rewritten.replace(/URI="([^"]+)"/g, (m, uri) => {
        try {
          const abs = new URL(uri, baseUrl).toString();
          return 'URI="' + makeUrl(abs, /\.m3u8(\?|$)/i.test(abs) ? 'hls' : 'seg') + '"';
        } catch {
          return m;
        }
      });
      out.push(rewritten);
      if (/^#EXT-X-STREAM-INF/i.test(line)) nextIsPlaylist = true;
      continue;
    }
    let abs = line;
    try {
      abs = new URL(line, baseUrl).toString();
    } catch {}
    const kind = nextIsPlaylist || /\.m3u8(\?|$)/i.test(abs) ? 'hls' : 'seg';
    nextIsPlaylist = false;
    out.push(makeUrl(abs, kind));
  }
  return out.join('\n');
}

/**
 * 判断播放地址是否真的活着（防止把死链丢给播放器，让前端干等到超时）。
 * 只读前 2KB，超时/连不上算「不确定」而不是「死」。
 * @returns {Promise<{reachable:true|false|null, note:string}>}
 */
async function probeMediaUrl(url, { referer, ua, headers, timeout = 8000 } = {}) {
  let res;
  try {
    res = await requestStream(url, null, {
      headers: buildHeaders({ referer, ua, extra: headers, range: 'bytes=0-2047' }),
      timeout,
    });
  } catch (e) {
    return { reachable: null, note: 'timeout:' + String(e.message || e) };
  }
  const status = res.statusCode || 0;
  if (status >= 400) {
    res.resume();
    return { reachable: false, note: 'HTTP ' + status };
  }
  const ct = String(res.headers['content-type'] || '').toLowerCase();
  let head = '';
  try {
    for await (const chunk of res) {
      head += chunk.toString('latin1');
      if (head.length >= 1024) break;
    }
  } catch {}
  try {
    res.destroy();
  } catch {}
  if (head.includes('#EXTM3U')) return { reachable: true, note: 'hls' };
  if (/^(video|audio)\//.test(ct) || /octet-stream/.test(ct)) return { reachable: true, note: ct };
  if (/text\/html|application\/json|text\/plain/.test(ct)) {
    // 有些直链不带 content-type，靠扩展名兜底
    if (/\.(mp4|m3u8|flv|mkv|mpd)(\?|$)/i.test(url)) return { reachable: true, note: ct };
    return { reachable: false, note: '返回了网页而不是视频（' + (ct || 'unknown') + '）' };
  }
  return { reachable: true, note: ct || 'unknown' };
}

module.exports = { parseSuffixedUrl, proxyBinary, rewritePlaylist, fetchBuffer, isPrivateHost, guessType, probeMediaUrl, UA };
