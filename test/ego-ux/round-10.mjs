const BASE = 'http://127.0.0.1:8811';
const bust = Date.now();
const task = await taskSpace(85);
const page = task.page('p1');
const log = (k, v) => console.log(k + ': ' + JSON.stringify(v));

await page.cdp('Emulation.clearDeviceMetricsOverride', {});
await page.goto(BASE + '/?t=' + bust + '#/cat', { timeout: 60000 });
await page.waitForSelector('.grid .card', { timeout: 180000 });
await page.waitForTimeout(5000);
log('cat', await page.evaluate(() => ({
  chips: [...document.querySelectorAll('.cat-tabs .chip')].map((c) => c.textContent),
  cards: document.querySelectorAll('.grid .card').length,
})));
console.log(await page.screenshot({ path: 'C:/develop/anime-web/docs/screenshots/category.png' }));

// 检查同名源区分
await page.evaluate(() => document.getElementById('sourcebtn').click());
await page.waitForTimeout(400);
log('menu', await page.evaluate(() => [...document.querySelectorAll('#sourcemenu .source-item')].map((x) => x.textContent).slice(0, 8)));
