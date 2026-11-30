const BASE = 'http://127.0.0.1:8811';
const bust = Date.now();
const task = await taskSpace('auvfun web ux review 20261130');
const page = task.page('p1');
const log = (k, v) => console.log(k + ': ' + JSON.stringify(v));
console.log({ spaceId: task.spaceId, page: page.label });

await page.goto(BASE + '/?debug=1&t=' + bust, { timeout: 60000 });
await page.evaluate(() => localStorage.clear());
await page.goto(BASE + '/?debug=1&t=' + (bust + 1) + '#/home', { timeout: 60000 });

await page.waitForSelector('.hero-title', { timeout: 180000 });
await page.waitForTimeout(1500);

log('home', await page.evaluate(() => ({
  sourcePill: document.getElementById('sourcename').textContent,
  note: (document.querySelector('.notebar') || {}).textContent,
  hero: document.querySelector('.hero-title').textContent,
  rows: document.querySelectorAll('.row').length,
  cards: document.querySelectorAll('.card').length,
  hist: document.querySelectorAll('.hist-card').length,
  err: (document.getElementById('__errbar') || {}).textContent || '',
})));
console.log(await page.screenshot({ path: 'C:/develop/anime-web/test/ux-home.png' }));

// 进入详情（点第一张卡片）
await page.evaluate(() => document.querySelectorAll('.row .card')[0].click());
await page.waitForSelector('.detail h1', { timeout: 120000 });
await page.waitForTimeout(4000);
log('detail', await page.evaluate(() => ({
  name: document.querySelector('.detail h1').textContent,
  eps: document.querySelectorAll('.eps .ep').length,
  count: (document.querySelector('.eps-head .count') || {}).textContent,
  srcbar: [...document.querySelectorAll('.srcbar .srchip')].map((x) => x.textContent),
  primary: (document.querySelector('.actions .btn') || {}).textContent,
  err: (document.getElementById('__errbar') || {}).textContent || '',
})));
console.log(await page.screenshot({ path: 'C:/develop/anime-web/test/ux-detail.png', fullPage: false }));
