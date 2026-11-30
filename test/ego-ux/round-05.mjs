const BASE = 'http://127.0.0.1:8811';
const bust = Date.now();
const task = await taskSpace(85);
const page = task.page('p1');
const log = (k, v) => console.log(k + ': ' + JSON.stringify(v));

// 手机视口
await page.cdp('Emulation.setDeviceMetricsOverride', {
  width: 390, height: 844, deviceScaleFactor: 2, mobile: true,
});
await page.goto(BASE + '/?debug=1&t=' + bust + '#/home', { timeout: 60000 });
await page.waitForSelector('.hero-title', { timeout: 180000 });
await page.waitForTimeout(1500);
log('m-home', await page.evaluate(() => ({
  tabbar: !!document.getElementById('tabbar') && getComputedStyle(document.getElementById('tabbar')).display,
  nav: getComputedStyle(document.querySelector('.nav')).display,
  searchbar: getComputedStyle(document.querySelector('.searchbar')).display,
  msearchBtn: getComputedStyle(document.getElementById('btnmsearch')).display,
  cards: document.querySelectorAll('.card').length,
  overflowX: document.documentElement.scrollWidth > window.innerWidth + 2,
  err: (document.getElementById('__errbar') || {}).textContent || '',
})));
console.log(await page.screenshot({ path: 'C:/develop/anime-web/test/ux-m-home.png' }));

// 移动搜索
await page.evaluate(() => document.getElementById('btnmsearch').click());
await page.waitForTimeout(400);
log('m-search-open', await page.evaluate(() => !document.getElementById('msearch').hidden));
await page.evaluate(() => {
  const i = document.getElementById('mq');
  i.value = '芙莉莲';
  document.getElementById('msearchform').dispatchEvent(new Event('submit', { cancelable: true, bubbles: true }));
});
await page.waitForSelector('.grid .card', { timeout: 180000 });
await page.waitForTimeout(2200);
log('m-search', await page.evaluate(() => ({
  hash: decodeURIComponent(location.hash),
  cards: document.querySelectorAll('.grid .card').length,
  first: (document.querySelector('.grid .card .name') || {}).textContent,
})));
console.log(await page.screenshot({ path: 'C:/develop/anime-web/test/ux-m-search.png' }));

// 详情 + 播放器抽屉
await page.evaluate(() => document.querySelectorAll('.grid .card')[0].click());
await page.waitForSelector('.detail h1', { timeout: 180000 });
await page.waitForTimeout(2000);
log('m-detail', await page.evaluate(() => ({
  h: document.querySelector('.detail h1').textContent,
  cols: getComputedStyle(document.querySelector('.detail')).gridTemplateColumns,
  eps: document.querySelectorAll('.eps .ep').length,
  overflowX: document.documentElement.scrollWidth > window.innerWidth + 2,
})));
console.log(await page.screenshot({ path: 'C:/develop/anime-web/test/ux-m-detail.png' }));

await page.evaluate(() => [...document.querySelectorAll('.actions .btn')].find((b) => /观看/.test(b.textContent)).click());
await page.waitForTimeout(22000);
log('m-player', await page.evaluate(() => {
  const v = document.getElementById('video');
  return {
    t: Math.round(v.currentTime), rs: v.readyState, w: v.videoWidth,
    stageH: document.getElementById('stage').offsetHeight,
    drawer: document.getElementById('pside').className,
    ov: document.getElementById('poverlay').hidden ? '' : document.getElementById('pmsg').textContent.slice(0, 60),
  };
}));
console.log(await page.screenshot({ path: 'C:/develop/anime-web/test/ux-m-player.png' }));
await page.evaluate(() => document.getElementById('btnpanelsrc').click());
await page.waitForTimeout(1500);
console.log(await page.screenshot({ path: 'C:/develop/anime-web/test/ux-m-drawer.png' }));
