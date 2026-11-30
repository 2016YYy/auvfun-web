const BASE = 'http://127.0.0.1:8811';
const bust = Date.now();
const task = await taskSpace(85);
const page = task.page('p1');
const log = (k, v) => console.log(k + ': ' + JSON.stringify(v));

await page.goto(BASE + '/?debug=1&t=' + bust + '#/search/' + encodeURIComponent('海贼王'), { timeout: 60000 });
await page.waitForSelector('.grid .card', { timeout: 180000 });
await page.waitForTimeout(1500);
log('searchFirst', await page.evaluate(() => ({
  total: document.querySelector('.searching').textContent,
  first: [...document.querySelectorAll('.grid .card')].slice(0, 4).map((c) => c.querySelector('.name').textContent + ' [' + (c.querySelector('.srctag') || {}).textContent + ']'),
})));

// 打开第一个 → 详情
await page.evaluate(() => document.querySelectorAll('.grid .card')[0].click());
await page.waitForSelector('.eps .ep', { timeout: 180000 });
await page.waitForTimeout(2500);
log('detail', await page.evaluate(() => ({
  hash: decodeURIComponent(location.hash).slice(0, 70),
  name: document.querySelector('.detail h1').textContent,
  count: (document.querySelector('.eps-head .count') || {}).textContent,
  srcbar: [...document.querySelectorAll('.srcbar .srchip')].map((x) => x.textContent).slice(0, 5),
})));

// 开播：观察是否自动跳到能播的源
await page.evaluate(() => [...document.querySelectorAll('.actions .btn')].find((b) => /观看/.test(b.textContent)).click());
for (let i = 1; i <= 8; i++) {
  await page.waitForTimeout(6000);
  const st = await page.evaluate(() => {
    const v = document.getElementById('video');
    return {
      t: Math.round(v.currentTime * 10) / 10, rs: v.readyState, paused: v.paused,
      w: v.videoWidth, src: (v.currentSrc || '').slice(0, 40),
      ov: document.getElementById('poverlay').hidden ? '' : (document.getElementById('pmsg').textContent || '').replace(/\s+/g, ' ').slice(0, 90),
      ep: document.getElementById('stitle').textContent,
    };
  });
  log('t+' + i * 6 + 's', st);
  if (st.t > 1 && st.rs >= 2) break;
}
console.log(await page.screenshot({ path: 'C:/develop/anime-web/test/ux-play2.png' }));
