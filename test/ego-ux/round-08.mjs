const BASE = 'http://127.0.0.1:8811';
const task = await taskSpace(85);
const page = task.page('p1');
const log = (k, v) => console.log(k + ': ' + JSON.stringify(v));

// 直接进 yzx 的《八仙！》——之前这个源的 CDN 起不来，用它验证「自动换源」
await page.goto(BASE + '/?debug=1#/detail/yzx/39133?n=' + encodeURIComponent('八仙！'), { timeout: 60000 });
await page.waitForSelector('.eps .ep', { timeout: 180000 });
await page.waitForTimeout(2000);
log('detail', await page.evaluate(() => ({
  name: document.querySelector('.detail h1').textContent,
  eps: document.querySelectorAll('.eps .ep').length,
  hash: decodeURIComponent(location.hash).slice(0, 60),
})));

await page.evaluate(() => document.querySelector('.eps .ep').click());
const marks = [];
for (let i = 1; i <= 10; i++) {
  await page.waitForTimeout(6000);
  const st = await page.evaluate(() => {
    const v = document.getElementById('video');
    return {
      t: Math.round(v.currentTime), rs: v.readyState, w: v.videoWidth,
      ov: document.getElementById('poverlay').hidden ? '' : (document.getElementById('pmsg').textContent || '').replace(/\s+/g, ' ').slice(0, 80),
      title: document.getElementById('stitle').textContent,
      toast: (document.getElementById('toast') || {}).hidden === false ? document.getElementById('toast').textContent : '',
    };
  });
  marks.push(st);
  log('t+' + i * 6 + 's', st);
  if (st.t > 1 && st.rs >= 2) break;
}
console.log(await page.screenshot({ path: 'C:/develop/anime-web/test/ux-failover.png' }));
