#!/usr/bin/env bash
# 在新加坡 VPS 上装 Node 22 + 拉代码（幂等，可重复跑）
set -euo pipefail

NODE_VER=v22.21.1
NODE_DIR=/opt/node22
APP_DIR=/opt/auvfun-web

echo "== node =="
if [ ! -x "$NODE_DIR/bin/node" ]; then
  curl -fsSL "https://nodejs.org/dist/${NODE_VER}/node-${NODE_VER}-linux-x64.tar.xz" -o /tmp/node.tar.xz
  sudo mkdir -p "$NODE_DIR"
  sudo tar -xJf /tmp/node.tar.xz -C "$NODE_DIR" --strip-components=1
  rm -f /tmp/node.tar.xz
fi
"$NODE_DIR/bin/node" -v

echo "== repo =="
if [ ! -d "$APP_DIR/.git" ]; then
  sudo mkdir -p "$APP_DIR"
  sudo chown "$(id -un)":"$(id -gn)" "$APP_DIR"
  git clone --depth 1 https://github.com/flower0wine/auvfun-web.git "$APP_DIR"
else
  git -C "$APP_DIR" fetch --depth 1 origin master
  git -C "$APP_DIR" reset --hard origin/master
fi
ls -la "$APP_DIR" | head -12
