#!/usr/bin/env bash
# 阶段 1：先用纯 HTTP(80) + ACME webroot 跑起来，再签证书
set -euo pipefail
cd /opt/auvfun-web

echo "== sync code =="
git fetch --depth 1 origin master >/dev/null
git reset --hard origin/master >/dev/null

echo "== acme.sh =="
ACME_HOME=/opt/auvfun-web/.acme
if [ ! -x "$ACME_HOME/acme.sh" ]; then
  mkdir -p "$ACME_HOME"
  curl -fsSL https://get.acme.sh | sh -s -- --install-online --home "$ACME_HOME" --no-cron >/dev/null 2>&1 || true
fi
ls -l "$ACME_HOME/acme.sh" | head -1

mkdir -p /opt/auvfun-web/data/acme/.well-known/acme-challenge
echo "ok-challenge" > /opt/auvfun-web/data/acme/.well-known/acme-challenge/selftest

echo "== phase1 unit (http:80, acme webroot) =="
sudo tee /etc/systemd/system/auvfun-web.service >/dev/null <<'UNIT'
[Unit]
Description=AuvFun web (phase1 http)
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
User=debian
Group=debian
WorkingDirectory=/opt/auvfun-web
Environment=HOST=0.0.0.0
Environment=PORT=80
Environment=DATA_DIR=/opt/auvfun-web/data
Environment=ACME_WEBROOT=/opt/auvfun-web/data/acme
ExecStart=/opt/node22/bin/node server/index.js
Restart=always
RestartSec=3
AmbientCapabilities=CAP_NET_BIND_SERVICE
CapabilityBoundingSet=CAP_NET_BIND_SERVICE
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=full
ProtectHome=read-only

[Install]
WantedBy=multi-user.target
UNIT

sudo systemctl daemon-reload
sudo systemctl restart auvfun-web
sleep 2
systemctl is-active auvfun-web
curl -s -m 10 http://127.0.0.1/.well-known/acme-challenge/selftest || true
echo
