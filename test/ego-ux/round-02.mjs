const BASE = 'http://127.0.0.1:8811';
const bust = Date.now();
const task = await taskSpace(85);
const page = task.page('p1');
const log = (k, v) => console.log(k + ': ' + JSON.stringify(v));

// 全新访客
await page.goto(BASE + '/?debug=1&t=' + bust, { timeout: 60000 });
await page.evaluate(() => localStorage.clear());
await page.goto(BASE + '/?debug=1&t=' + (bust + 1) + '#/home', { timeout: 60000 });
await page.waitForSelector('.hero-title', { timeout: 180000 });
await page.waitForTimeout(1200);

log('home', await page.evaluate(() => ({
  pill: document.getElementById('sourcename').textContent,
  note: (document.querySelector('.notebar') || {}).textContent,
  cards: document.querySelectorAll('.card').length,
  err: (document.getElementById('__errbar') || {}).textContent || '',
})));

// 详情 → 播放
await page.evaluate(() => document.querySelectorAll('.row .card')[0].click());
await page.waitForSelector('.detail h1', { timeout: 120000 });
await page.waitForTimeout(3500);
const detailInfo = await page.evaluate(() => ({
  name: document.querySelector('.detail h1').textContent,
  hash: location.hash,
  eps: document.querySelectorAll('.eps .ep').length,
  count: (document.querySelector('.eps-head .count') || {}).textContent,
}));
log('detail', detailInfo);

await page.evaluate(() => [...document.querySelectorAll('.actions .btn')].find((b) => /观看/.test(b.textContent)).click());
await page.waitForTimeout(25000);
log('player', await page.evaluate(() => {
  const v = document.getElementById('video');
  return {
    visible: !document.getElementById('playerpage').hidden,
    ready: v.readyState,
    dur: Math.round(v.duration || 0),
    playing: !v.paused,
    w: v.videoWidth,
    src: (v.currentSrc || '').slice(0, 60),
    overlay: document.getElementById('poverlay').hidden ? '' : (document.getElementById('pmsg').textContent || '').slice(0, 120),
    sub: document.getElementById('psub').textContent,
    stitle: document.getElementById('stitle').textContent,
    err: (document.getElementById('__errbar') || {}).textContent || '',
  };
}));
console.log(await page.screenshot({ path: 'C:/develop/anime-web/test/ux-player.png' }));
