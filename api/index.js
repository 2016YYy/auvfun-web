'use strict';
// Vercel 单函数入口（Hobby 计划最多 12 个函数，所以这里只用一个）。
// vercel.json 把 /api/:path* 重写成 /api/index/:path*，这里再还原成真实的 /api/<endpoint>。
const { handle } = require('../server/app');

function restorePath(rawUrl) {
  const url = rawUrl || '/';
  const qIndex = url.indexOf('?');
  const path = qIndex === -1 ? url : url.slice(0, qIndex);
  const query = qIndex === -1 ? '' : url.slice(qIndex);
  const m = /^\/api\/index\/?(.*)$/.exec(path);
  if (m) return '/api/' + m[1] + query;
  if (path === '/api/index') return '/api/health' + query;
  return url;
}

module.exports = function vercelHandler(req, res) {
  req.url = restorePath(req.url);
  return handle(req, res).catch((e) => {
    // 不带查询串：里面可能有关键词/番剧名
    console.error('[fatal]', String(req.url || '').split('?')[0], e);
    if (!res.headersSent) {
      res.writeHead(500, { 'content-type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ ok: false, error: 'internal error' }));
    } else {
      res.end();
    }
  });
};
