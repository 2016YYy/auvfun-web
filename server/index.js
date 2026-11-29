'use strict';
// 本地 / 容器入口：把可移植的 handler 挂到 http(s) server 上
const http = require('node:http');
const https = require('node:https');
const fs = require('node:fs');
const { handle } = require('./app');

const PORT = Number(process.env.PORT || 8810);
const HOST = process.env.HOST || '127.0.0.1';
const TLS_CERT = process.env.TLS_CERT || '';
const TLS_KEY = process.env.TLS_KEY || '';

function wrap(fn) {
  return (req, res) => {
    fn(req, res).catch((e) => {
      console.error('[fatal]', e);
      if (!res.headersSent) {
        res.writeHead(500, { 'content-type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ ok: false, error: 'internal error' }));
      } else res.end();
    });
  };
}

const useTls = TLS_CERT && TLS_KEY;
const handler = wrap(handle);

const server = useTls
  ? https.createServer({ cert: fs.readFileSync(TLS_CERT), key: fs.readFileSync(TLS_KEY) }, handler)
  : http.createServer(handler);

server.listen(PORT, HOST, () => {
  console.log(`\n  AuvFun 网页版已启动:  ${useTls ? 'https' : 'http'}://${HOST}:${PORT}\n`);
  if (process.env.WARMUP === '1') {
    // 后台预热默认源，别阻塞启动
    const { warmup } = require('./app');
    setTimeout(() => {
      warmup().catch((e) => console.log('[warmup] skipped:', e.message));
    }, 500);
  }
});

// 可选：另开一个明文端口做 301 跳转（TLS 模式下用 80 → 8443）
const REDIRECT_PORT = Number(process.env.REDIRECT_PORT || 0);
if (useTls && REDIRECT_PORT) {
  const defaultPort = /^(443|80)$/.test(String(PORT)) ? '' : ':' + PORT;
  http
    .createServer((req, res) => {
      // 明文端口也要能应答 ACME 校验，否则续期时 80 被跳转服务占着就签不下来
      if (process.env.ACME_WEBROOT && String(req.url || '').startsWith('/.well-known/acme-challenge/')) {
        return handler(req, res);
      }
      const host = String(req.headers.host || HOST).replace(/:\d+$/, '');
      res.writeHead(301, { location: `https://${host}${defaultPort}${req.url || '/'}` });
      res.end();
    })
    .listen(REDIRECT_PORT, HOST, () => {
      console.log(`  HTTP ${REDIRECT_PORT} → HTTPS ${PORT} 跳转已开启\n`);
    });
}
