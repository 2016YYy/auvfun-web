const BASE = 'http://127.0.0.1:8811';
const bust = Date.now();
const task = await taskSpace(85);
const page = task.page('p1');
const log = (k, v) => console.log(k + ': ' + JSON.stringify(v));

await page.cdp('Emulation.clearDeviceMetricsOverride', {});
await page.goto(BASE + '/?t=' + bust, { timeout: 60000 });
await page.evaluate(() => localStorage.clear());
await page.goto(BASE + '/?debug=1&t=' + (bust + 1) + '#/home', { timeout: 60000 });
await page.waitForSelector('.hero-title', { timeout: 180000 });
await page.waitForTimeout(2000);

// 重新检测按钮
await page.evaluate(() => document.getElementById('sourcebtn').click());
await page.waitForTimeout(300);
await page.evaluate(() => document.querySelector('#sourcemenu .refresh').click());
await page.waitForTimeout(20000);
log('probe', await page.evaluate(() => ({
  toast: (document.getElementById('toast') || {}).textContent,
  dots: [...document.querySelectorAll('#sourcemenu .source-item .dot')].map((d) => d.className.replace('dot', '').trim()).slice(0, 10),
})));
await page.evaluate(() => document.body.click());

// 详情 → 播放
await page.evaluate(() => (location.hash = '#/search/' + encodeURIComponent('药屋少女')));
await page.waitForSelector('.grid .card', { timeout: 180000 });
await page.waitForTimeout(2000);
await page.evaluate(() => document.querySelectorAll('.grid .card')[0].click());
await page.waitForSelector('.eps .ep', { timeout: 180000 });
await page.waitForTimeout(1500);
log('detail', await page.evaluate(() => ({
  name: document.querySelector('.detail h1').textContent,
  eps: document.querySelectorAll('.eps .ep').length,
  count: (document.querySelector('.eps-head .count') || {}).textContent,
})));
await page.evaluate(() => [...document.querySelectorAll('.actions .btn')].find((b) => /观看/.test(b.textContent)).click());
await page.waitForTimeout(15000);
log('player', await page.evaluate(() => {
  const v = document.getElementById('video');
  return { t: Math.round(v.currentTime), rs: v.readyState, w: v.videoWidth, ov: document.getElementById('poverlay').hidden };
}));
// 关掉再进「继续观看」
await page.evaluate(() => document.getElementById('btnback').click());
await page.waitForTimeout(1200);
log('history', await page.evaluate(() => ({
  rows: document.querySelectorAll('.hist-row').length,
  first: (document.querySelector('.hist-row .hist-info b') || {}).textContent,
  subtitle: (document.querySelector('.hist-row .hist-info span') || {}).textContent,
})));
console.log(await page.screenshot({ path: 'C:/develop/anime-web/test/ux-final-history.png' }));
