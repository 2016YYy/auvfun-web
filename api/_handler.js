'use strict';
// 所有 api/*.js 共用：把路径改回 /api/<name> 再交给同一条 handler
const { handle } = require('../server/app');

module.exports = function makeHandler(name) {
  return function vercelHandler(req, res) {
    const qs = req.url && req.url.includes('?') ? req.url.slice(req.url.indexOf('?')) : '';
    req.url = '/api/' + name + qs;
    return handle(req, res).catch((e) => {
      console.error('[fatal]', name, e);
      if (!res.headersSent) {
        res.writeHead(500, { 'content-type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ ok: false, error: 'internal error' }));
      } else {
        res.end();
      }
    });
  };
};
