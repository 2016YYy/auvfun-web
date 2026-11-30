const BASE = 'http://127.0.0.1:8811';
const bust = Date.now();
const task = await taskSpace(85);
const page = task.page('p1');
const log = (k, v) => console.log(k + ': ' + JSON.stringify(v));

await page.cdp('Emulation.clearDeviceMetricsOverride', {});
await page.goto(BASE + '/?debug=1&t=' + bust + '#/home', { timeout: 60000 });
await page.waitForSelector('.hero-title', { timeout: 180000 });
await page.waitForTimeout(1500);
log('home', await page.evaluate(() => ({
  heroText: document.querySelector('.hero-body').textContent,
  hasNull: /(^|\s)null(\s|$)/.test(document.querySelector('.hero-body').textContent),
  cards: document.querySelectorAll('.card').length,
})));

// 分类
await page.evaluate(() => (location.hash = '#/cat'));
await page.waitForTimeout(6000);
log('cat', await page.evaluate(() => ({
  chips: [...document.querySelectorAll('.cat-tabs .chip')].map((c) => c.textContent).slice(0, 8),
  filters: document.querySelectorAll('.filter-row').length,
  cards: document.querySelectorAll('.grid .card').length,
  err: (document.getElementById('__errbar') || {}).textContent || '',
})));
await page.waitForTimeout(3000);
log('cat-more', await page.evaluate(() => ({ cards: document.querySelectorAll('.grid .card').length })));
console.log(await page.screenshot({ path: 'C:/develop/anime-web/test/ux-cat.png' }));

// 追番页
await page.evaluate(() => (location.hash = '#/history'));
await page.waitForTimeout(1200);
log('history', await page.evaluate(() => ({
  rows: document.querySelectorAll('.hist-row').length,
  segs: [...document.querySelectorAll('.seg button')].map((b) => b.textContent),
  empty: (document.querySelector('.empty') || {}).textContent || '',
})));
console.log(await page.screenshot({ path: 'C:/develop/anime-web/test/ux-history.png' }));
