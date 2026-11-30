#!/usr/bin/env bash
# VPS 更新：拉代码 → 装依赖 → 构建前端 → 重启（证书/配置都不用动）
set -euo pipefail
cd /opt/auvfun-web
export PATH=/opt/node22/bin:$PATH

# 先把能跑的旧版留一份，构建失败时回滚，不让站点白屏
rm -rf public.prev
if [ -d public ]; then cp -a public public.prev; fi

git fetch --depth 1 origin master
git reset --hard origin/master

if ! npm ci --no-audit --no-fund || ! npm run build; then
  echo "构建失败，回滚到上一版前端"
  rm -rf public
  [ -d public.prev ] && mv public.prev public
  exit 1
fi
rm -rf public.prev

sudo systemctl restart auvfun-web
sleep 2
systemctl is-active auvfun-web
curl -sk -m 10 https://127.0.0.1:8443/api/health && echo
curl -sk -m 10 -o /dev/null -w 'index.html %{http_code} %{size_download}B\n' https://127.0.0.1:8443/
