const BASE = 'http://127.0.0.1:8811';
const bust = Date.now();
const task = await taskSpace(85);
const page = task.page('p1');
const log = (k, v) => console.log(k + ': ' + JSON.stringify(v));
const shot = async (name) => console.log(await page.screenshot({ path: 'C:/develop/anime-web/test/shots/' + name + '.png' }));

await page.cdp('Emulation.clearDeviceMetricsOverride', {});
await page.goto(BASE + '/?t=' + bust, { timeout: 60000 });
await page.evaluate(() => localStorage.clear());
await page.goto(BASE + '/?t=' + (bust + 1) + '#/home', { timeout: 60000 });
await page.waitForSelector('.hero-title', { timeout: 180000 });
await page.waitForTimeout(3500);
log('home', await page.evaluate(() => ({
  pill: document.getElementById('sourcename').textContent,
  note: document.querySelector('.notebar').textContent,
  cards: document.querySelectorAll('.card').length,
})));
await shot('home');

// 源面板
await page.evaluate(() => document.getElementById('sourcebtn').click());
await page.waitForTimeout(600);
await shot('sources');
await page.evaluate(() => document.getElementById('sourcebtn').click());

// 搜索页
await page.evaluate(() => (location.hash = '#/search/' + encodeURIComponent('芙莉莲')));
await page.waitForSelector('.grid .card', { timeout: 180000 });
await page.waitForTimeout(4000);
await shot('search');

// 详情
await page.evaluate(() => document.querySelectorAll('.grid .card')[0].click());
await page.waitForSelector('.eps .ep', { timeout: 180000 });
await page.waitForTimeout(6000);
log('detail', await page.evaluate(() => ({
  name: document.querySelector('.detail h1').textContent,
  count: (document.querySelector('.eps-head .count') || {}).textContent,
  srcbar: [...document.querySelectorAll('.srcbar .srchip')].map((x) => x.textContent),
})));
await shot('detail');

// 播放
await page.evaluate(() => [...document.querySelectorAll('.actions .btn')].find((b) => /观看/.test(b.textContent)).click());
await page.waitForTimeout(18000);
log('player', await page.evaluate(() => {
  const v = document.getElementById('video');
  return { t: Math.round(v.currentTime), rs: v.readyState, w: v.videoWidth, title: document.getElementById('stitle').textContent };
}));
await page.evaluate(() => {
  const s = document.getElementById('stage');
  s.classList.remove('idle');
  s.dispatchEvent(new MouseEvent('mousemove'));
});
await page.waitForTimeout(500);
await shot('player');
await page.evaluate(() => document.getElementById('btnpanelsrc').click());
await page.waitForTimeout(2500);
await shot('switch-source');

// 关掉播放器 → 详情
await page.evaluate(() => document.getElementById('btnback').click());
await page.waitForTimeout(800);

// 追番页
await page.evaluate(() => (location.hash = '#/history'));
await page.waitForTimeout(1500);
await shot('history');

// 移动端
await page.cdp('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
await page.evaluate(() => (location.hash = '#/home'));
await page.waitForSelector('.hero-title', { timeout: 120000 });
await page.waitForTimeout(4000);
await shot('m-home');
await page.evaluate(() => (location.hash = '#/detail/' + document.querySelector('.row .card') ? location.hash : location.hash));
await page.evaluate(() => document.querySelectorAll('.row .card')[0].click());
await page.waitForSelector('.detail h1', { timeout: 120000 });
await page.waitForTimeout(4000);
await shot('m-detail');
