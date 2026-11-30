const BASE = 'http://127.0.0.1:8811';
const bust = Date.now();
const task = await taskSpace(85);
const page = task.page('p1');
const log = (k, v) => console.log(k + ': ' + JSON.stringify(v));

await page.goto(BASE + '/?debug=1&t=' + bust, { timeout: 60000 });
await page.evaluate(() => localStorage.clear());
// 直接进一部有剧集的番（海贼王在多个源都有）
await page.goto(BASE + '/?debug=1&t=' + (bust + 1) + '#/home', { timeout: 60000 });
await page.waitForSelector('.notebar', { timeout: 180000 });
log('home', await page.evaluate(() => ({ pill: document.getElementById('sourcename').textContent, note: document.querySelector('.notebar').textContent })));

// 搜索页（跨源合并）
await page.goto(BASE + '/?debug=1&t=' + (bust + 2) + '#/search/%E6%B5%B7%E8%B4%BC%E7%8E%8B', { timeout: 60000 });
await page.waitForSelector('.grid .card', { timeout: 180000 });
await page.waitForTimeout(800);
log('search', await page.evaluate(() => ({
  cards: document.querySelectorAll('.grid .card').length,
  tags: [...document.querySelectorAll('.card .srctag')].slice(0, 6).map((x) => x.textContent),
  err: (document.getElementById('__errbar') || {}).textContent || '',
})));
console.log(await page.screenshot({ path: 'C:/develop/anime-web/test/ux-search.png' }));
