const BASE = 'http://127.0.0.1:8811';
const bust = Date.now();
const task = await taskSpace(85);
const page = task.page('p1');
const log = (k, v) => console.log(k + ': ' + JSON.stringify(v));

await page.goto(BASE + '/?debug=1&t=' + bust + '#/home', { timeout: 60000 });
await page.waitForSelector('.notebar', { timeout: 180000 });

// 手动切到 guazi（分类更全的源）
await page.evaluate(() => document.getElementById('sourcebtn').click());
await page.waitForTimeout(300);
log('menu', await page.evaluate(() => [...document.querySelectorAll('#sourcemenu .source-item')].slice(0, 6).map((x) => x.textContent)));
await page.evaluate(() => {
  const item = [...document.querySelectorAll('#sourcemenu .source-item')].find((x) => x.textContent.includes('Auv源3'));
  item.click();
});
await page.waitForTimeout(9000);
log('after-switch', await page.evaluate(() => ({
  pill: document.getElementById('sourcename').textContent,
  hash: location.hash,
  cards: document.querySelectorAll('.card').length,
})));

// 分类页（guazi 有分类与筛选）
await page.evaluate(() => (location.hash = '#/cat'));
await page.waitForTimeout(9000);
log('cat', await page.evaluate(() => ({
  chips: [...document.querySelectorAll('.cat-tabs .chip')].map((c) => c.textContent),
  filters: [...document.querySelectorAll('.filter-row')].map((r) => r.querySelector('.filter-label') && r.querySelector('.filter-label').textContent),
  cards: document.querySelectorAll('.grid .card').length,
})));
await page.waitForTimeout(6000);
log('cat-after-6s', await page.evaluate(() => ({ cards: document.querySelectorAll('.grid .card').length })));
console.log(await page.screenshot({ path: 'C:/develop/anime-web/test/ux-cat2.png' }));

// 点第二个分类
await page.evaluate(() => document.querySelectorAll('.cat-tabs .chip')[2] && document.querySelectorAll('.cat-tabs .chip')[2].click());
await page.waitForTimeout(7000);
log('cat-tab2', await page.evaluate(() => ({
  active: (document.querySelector('.cat-tabs .chip.active') || {}).textContent,
  cards: document.querySelectorAll('.grid .card').length,
  err: (document.getElementById('__errbar') || {}).textContent || '',
})));
