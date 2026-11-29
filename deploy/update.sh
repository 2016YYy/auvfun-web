#!/usr/bin/env bash
# VPS 更新：拉最新代码并重启（证书/配置都不用动）
set -euo pipefail
cd /opt/auvfun-web
git fetch --depth 1 origin master
git reset --hard origin/master
sudo systemctl restart auvfun-web
sleep 2
systemctl is-active auvfun-web
curl -sk -m 10 https://127.0.0.1:8443/api/health && echo
