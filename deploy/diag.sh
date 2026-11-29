#!/usr/bin/env bash
echo "--- curl m.douban ---"
curl -s -o /dev/null -w '%{http_code} connect=%{time_connect}s ip=%{remote_ip}\n' -m 15 \
  'https://m.douban.com/rexxar/api/v2/tv/recommend?count=1' \
  -H 'Referer: https://movie.douban.com/explore' -A 'Mozilla/5.0'

echo "--- node fetch (m.douban) ---"
/opt/node22/bin/node --input-type=module -e '
const url = "https://m.douban.com/rexxar/api/v2/tv/recommend?count=1";
try {
  const r = await fetch(url, { headers: { referer: "https://movie.douban.com/explore", "user-agent": "Mozilla/5.0" } });
  console.log("status", r.status, "len", (await r.text()).length);
} catch (e) {
  console.log("ERR", e.message, e.cause && (e.cause.code || e.cause.message));
}
'

echo "--- dns ---"
getent ahosts m.douban.com | head -5

echo "--- ipv6 ---"
ip -6 addr show scope global 2>/dev/null | head -6
