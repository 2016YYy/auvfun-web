'use strict';
// 生成 api/*.js —— Vercel 的零配置 Node 函数（每个端点一个文件，避免 rewrites 带来的路径歧义）
const fs = require('node:fs');
const path = require('node:path');

const API_DIR = path.join(__dirname, '..', 'api');

const ENDPOINTS = [
  'bootstrap',
  'home',
  'categories',
  'search',
  'search-filtered',
  'detail',
  'related',
  'play',
  'danmu',
  'call',
  'multi-search',
  'refresh',
  'img',
  'hls',
  'seg',
  'health',
];

const SHARED = `'use strict';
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
`;

fs.mkdirSync(API_DIR, { recursive: true });
fs.writeFileSync(path.join(API_DIR, '_handler.js'), SHARED);

for (const name of ENDPOINTS) {
  const file = path.join(API_DIR, name + '.js');
  fs.writeFileSync(
    file,
    `'use strict';\nmodule.exports = require('./_handler')(${JSON.stringify(name)});\n`
  );
}
console.log(`generated ${ENDPOINTS.length} api endpoints`);
