#!/usr/bin/env bash
# 在 VPS 上签一张 Let's Encrypt 证书（sslip.io 通配域名指向本机 IP），webroot 模式不影响服务
set -euo pipefail

DOMAIN="${1:-51-79-207-234.sslip.io}"
WEBROOT=/opt/auvfun-web/data/acme
ACME_HOME=/opt/auvfun-web/.acme

echo "== pull latest =="
git -C /opt/auvfun-web fetch --depth 1 origin master
git -C /opt/auvfun-web reset --hard origin/master

echo "== acme.sh =="
if [ ! -x "$ACME_HOME/acme.sh" ]; then
  mkdir -p "$ACME_HOME"
  curl -fsSL https://get.acme.sh | sh -s -- --install-online --home "$ACME_HOME" --no-cron
fi
mkdir -p "$WEBROOT/.well-known/acme-challenge"

echo "== restart with acme webroot enabled (http only for now) =="
sudo install -d -o "$(id -un)" -g "$(id -gn)" "$WEBROOT"
sudo systemctl restart auvfun-web
sleep 2

echo "== issue cert for $DOMAIN =="
"$ACME_HOME/acme.sh" --home "$ACME_HOME" --issue -d "$DOMAIN" -w "$WEBROOT" --server letsencrypt --keylength ec-256 --force 2>&1 | tail -20

echo "== install cert =="
sudo install -d /etc/ssl/auvfun
"$ACME_HOME/acme.sh" --home "$ACME_HOME" --install-cert -d "$DOMAIN" --ecc \
  --key-file /tmp/auvfun.key \
  --fullchain-file /tmp/auvfun.crt \
  --reloadcmd "sudo install -m 640 -o root -g debian /tmp/auvfun.key /etc/ssl/auvfun/privkey.pem && sudo install -m 644 /tmp/auvfun.crt /etc/ssl/auvfun/fullchain.pem && sudo systemctl restart auvfun-web" 2>&1 | tail -10

sudo install -m 640 -o root -g debian /tmp/auvfun.key /etc/ssl/auvfun/privkey.pem
sudo install -m 644 /tmp/auvfun.crt /etc/ssl/auvfun/fullchain.pem
ls -l /etc/ssl/auvfun/
