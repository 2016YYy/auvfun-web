'use strict';
// 本地 / 容器入口：把可移植的 handler 挂到 http server 上
const http = require('node:http');
const { handle } = require('./app');

const PORT = Number(process.env.PORT || 8810);
const HOST = process.env.HOST || '127.0.0.1';

const server = http.createServer((req, res) => {
  handle(req, res).catch((e) => {
    console.error('[fatal]', e);
    if (!res.headersSent) {
      res.writeHead(500, { 'content-type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ ok: false, error: 'internal error' }));
    } else res.end();
  });
});

server.listen(PORT, HOST, () => {
  console.log(`\n  AuvFun 网页版已启动:  http://${HOST}:${PORT}\n`);
});
