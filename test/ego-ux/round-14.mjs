const BASE = 'http://127.0.0.1:8811';
const task = await taskSpace(85);
const page = task.page('p1');
await page.cdp('Emulation.clearDeviceMetricsOverride', {});
await page.goto(BASE + '/#/search/' + encodeURIComponent('芙莉莲'), { timeout: 60000 });
await page.waitForSelector('.grid .card', { timeout: 180000 });
await page.waitForTimeout(2500);
await page.evaluate(() => document.querySelectorAll('.grid .card')[0].click());
await page.waitForSelector('.eps .ep', { timeout: 180000 });
await page.waitForTimeout(6000);
console.log(JSON.stringify(await page.evaluate(() => ({
  name: document.querySelector('.detail h1').textContent,
  count: (document.querySelector('.eps-head .count') || {}).textContent,
  eps: document.querySelectorAll('.eps .ep').length,
}))));
console.log(await page.screenshot({ path: 'C:/develop/anime-web/docs/screenshots/detail.png' }));
