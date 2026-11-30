const BASE = 'https://51-79-207-234.sslip.io:8443';
const bust = Date.now();
const task = await taskSpace(85);
const page = task.page('p1');
const log = (k, v) => console.log(k + ': ' + JSON.stringify(v));

await page.cdp('Emulation.clearDeviceMetricsOverride', {});
await page.goto(BASE + '/?t=' + bust, { timeout: 90000 });
await page.evaluate(() => localStorage.clear());
await page.goto(BASE + '/?debug=1&t=' + (bust + 1) + '#/home', { timeout: 90000 });
await page.waitForSelector('.hero-title', { timeout: 180000 });
await page.waitForTimeout(3000);
log('home', await page.evaluate(() => ({
  pill: document.getElementById('sourcename').textContent,
  note: document.querySelector('.notebar').textContent,
  cards: document.querySelectorAll('.card').length,
  hero: document.querySelector('.hero-title').textContent,
  err: (document.getElementById('__errbar') || {}).textContent || '',
})));
console.log(await page.screenshot({ path: 'C:/develop/anime-web/test/vps-new-home.png' }));

// 搜索 → 详情 → 播放（VPS 上跑一遍完整链路）
await page.evaluate(() => (location.hash = '#/search/' + encodeURIComponent('芙莉莲')));
await page.waitForSelector('.grid .card', { timeout: 180000 });
await page.waitForTimeout(2500);
await page.evaluate(() => document.querySelectorAll('.grid .card')[0].click());
await page.waitForSelector('.eps .ep', { timeout: 180000 });
await page.waitForTimeout(3000);
log('detail', await page.evaluate(() => ({
  name: document.querySelector('.detail h1').textContent,
  hash: decodeURIComponent(location.hash).slice(0, 60),
  eps: document.querySelectorAll('.eps .ep').length,
})));

await page.evaluate(() => [...document.querySelectorAll('.actions .btn')].find((b) => /观看/.test(b.textContent)).click());
let ok = false;
for (let i = 1; i <= 6; i++) {
  await page.waitForTimeout(6000);
  const st = await page.evaluate(() => {
    const v = document.getElementById('video');
    return {
      t: Math.round(v.currentTime), rs: v.readyState, w: v.videoWidth,
      ov: document.getElementById('poverlay').hidden ? '' : (document.getElementById('pmsg').textContent || '').replace(/\s+/g, ' ').slice(0, 70),
      title: document.getElementById('stitle').textContent,
    };
  });
  log('t+' + i * 6, st);
  if (st.t > 1 && st.rs >= 2) { ok = true; break; }
}
log('playResult', ok);
console.log(await page.screenshot({ path: 'C:/develop/anime-web/test/vps-new-player.png' }));
