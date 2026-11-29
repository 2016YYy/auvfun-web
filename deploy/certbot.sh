#!/usr/bin/env bash
# 用 Debian 自带的 certbot 走 webroot 签证书，deploy-hook 拷贝到 /etc/ssl/auvfun 并重启服务
set -euo pipefail

DOMAIN="${1:-51-79-207-234.sslip.io}"
WEBROOT=/opt/auvfun-web/data/acme

echo "== certbot =="
sudo apt-get update -qq
sudo DEBIAN_FRONTEND=noninteractive apt-get install -y -qq certbot >/dev/null
certbot --version

mkdir -p "$WEBROOT/.well-known/acme-challenge"

echo "== issue =="
sudo certbot certonly --webroot -w "$WEBROOT" -d "$DOMAIN" \
  --non-interactive --agree-tos --register-unsafely-without-email \
  --key-type ecdsa --cert-name auvfun \
  --deploy-hook 'install -d /etc/ssl/auvfun && cp -L /etc/letsencrypt/live/auvfun/fullchain.pem /etc/ssl/auvfun/fullchain.pem && cp -L /etc/letsencrypt/live/auvfun/privkey.pem /etc/ssl/auvfun/privkey.pem && chgrp debian /etc/ssl/auvfun/privkey.pem && chmod 640 /etc/ssl/auvfun/privkey.pem && chmod 644 /etc/ssl/auvfun/fullchain.pem && systemctl restart auvfun-web' \
  2>&1 | tail -25

echo "== files =="
sudo ls -l /etc/ssl/auvfun/ 2>/dev/null || echo "(deploy hook may not have run yet)"
