const task = await taskSpace("anime-web ui 20261129");
const page = task.page("p1");
const bust = Date.now();
await page.goto(`http://127.0.0.1:8810/?t=${bust}b#/detail/douban/37457082?n=${encodeURIComponent("凡人修仙传 年番4")}`, {
  timeout: 45000,
});
await page.waitForSelector(".detail h1", { timeout: 60000 });
// 换源 -> 选第一个
await page.evaluate(() => document.querySelectorAll(".eps-wrap .btn")[0].click());
await page.waitForSelector(".source-menu.open .source-item", { timeout: 120000 });
await page.evaluate(() => document.querySelectorAll(".source-menu.open .source-item")[0].click());
await page.waitForSelector(".detail .eps .ep", { timeout: 120000 });
await page.waitForTimeout(1500);
const d = await page.evaluate(() => ({
  hash: location.hash,
  name: document.querySelector(".detail h1").textContent,
  eps: document.querySelectorAll(".ep").length,
  src: (document.querySelector(".meta-line .tag:last-child") || {}).textContent,
}));
console.log(JSON.stringify(d, null, 1));
console.log(await page.screenshot({ path: "C:/develop/anime-web/test/switched-detail.png" }));

// 播第一集
await page.evaluate(() => document.querySelectorAll(".eps .ep")[0].click());
await page.waitForTimeout(20000);
const st = await page.evaluate(() => {
  const v = document.getElementById("video");
  return {
    ready: v.readyState,
    dur: Math.round(v.duration || 0),
    paused: v.paused,
    w: v.videoWidth,
    msg: document.getElementById("pmsg").innerText.slice(0, 200),
    overlay: document.getElementById("poverlay").hidden,
    title: document.getElementById("psub").textContent,
  };
});
console.log(JSON.stringify(st, null, 1));
console.log(await page.screenshot({ path: "C:/develop/anime-web/test/player2.png" }));
