#!/usr/bin/env bash
set -u
echo "--- reachability ---"
for u in \
  https://www.anime4k.cc/config/config.json \
  https://3.6bk.cn/js/douban.js \
  https://frodo.douban.com/rexxar/api/v2/tv/recommend
do
  code=$(curl -s -o /dev/null -w '%{http_code}' --max-time 15 "$u" 2>/dev/null)
  echo "$u -> ${code:-fail}"
done
echo "--- geo of a source CDN ---"
curl -s --max-time 10 https://ipinfo.io/country 2>/dev/null | head -1
echo
echo "--- git ---"
git --version
echo "--- sudo ---"
sudo -n true && echo "sudo ok" || echo "sudo needs password"
echo "--- firewall ---"
(sudo -n iptables -S 2>/dev/null | head -8) || true
echo "--- listen 80/443 ---"
ss -tln | awk 'NR==1 || /:80 |:443 /'
