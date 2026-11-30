const BASE = 'http://127.0.0.1:8811';
const task = await taskSpace(85);
const page = task.page('p1');
const log = (k, v) => console.log(k + ': ' + JSON.stringify(v));

await page.goto(BASE + '/#/search/' + encodeURIComponent('药屋少女'), { timeout: 60000 });
await page.waitForSelector('.grid .card', { timeout: 180000 });
await page.waitForTimeout(2000);
await page.evaluate(() => document.querySelectorAll('.grid .card')[0].click());
await page.waitForSelector('.eps .ep', { timeout: 180000 });
await page.evaluate(() => document.querySelector('.eps .ep').click());

for (let i = 1; i <= 9; i++) {
  await page.waitForTimeout(6000);
  const st = await page.evaluate(() => {
    const v = document.getElementById('video');
    return {
      t: Math.round(v.currentTime), rs: v.readyState, w: v.videoWidth,
      ov: document.getElementById('poverlay').hidden ? '' : (document.getElementById('pmsg').textContent || '').replace(/\s+/g, ' ').slice(0, 70),
      title: document.getElementById('stitle').textContent,
    };
  });
  log('t+' + i * 6, st);
  if (st.t > 1 && st.rs >= 2) break;
}

await page.evaluate(() => document.getElementById('btnback').click());
await page.waitForTimeout(1200);
await page.evaluate(() => (location.hash = '#/history'));
await page.waitForTimeout(1500);
log('history', await page.evaluate(() => ({
  rows: document.querySelectorAll('.hist-row').length,
  first: (document.querySelector('.hist-row .hist-info b') || {}).textContent,
  sub: (document.querySelector('.hist-row .hist-info span') || {}).textContent,
})));
console.log(await page.screenshot({ path: 'C:/develop/anime-web/test/ux-final-history.png' }));

if ((await page.evaluate(() => document.querySelectorAll('.hist-row').length)) > 0) {
  await page.evaluate(() => document.querySelectorAll('.hist-row')[0].click());
  await page.waitForTimeout(16000);
  log('resume', await page.evaluate(() => {
    const v = document.getElementById('video');
    return { playing: !v.paused, t: Math.round(v.currentTime), rs: v.readyState, toast: (document.getElementById('toast') || {}).textContent };
  }));
}
