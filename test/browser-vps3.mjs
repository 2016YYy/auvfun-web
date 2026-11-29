const task = await taskSpace("auvfun vps 20261129");
const page = task.page("p1");
const BASE = "https://51-79-207-234.sslip.io:8443";
const log = (m, v) => console.log(m + ": " + JSON.stringify(v));

// 模拟一个干净的新访客（清掉本地记住的源）
await page.goto(BASE + "/", { timeout: 60000 });
await page.evaluate(() => localStorage.clear());
await page.goto(BASE + "/#/home", { timeout: 60000 });
await page.waitForSelector(".hero-title", { timeout: 180000 });
log("home", await page.evaluate(() => ({
  source: document.getElementById("sourcename").textContent,
  hero: document.querySelector(".hero-title").textContent,
  cards: document.querySelectorAll(".card").length,
  err: (document.getElementById("__errbar") || {}).textContent || "",
})));
console.log(await page.screenshot({ path: "C:/develop/anime-web/test/vps-home.png" }));

// 详情 + 播放
await page.evaluate(() => (location.hash = "#/detail/guazi/128522"));
await page.waitForSelector(".detail .eps .ep", { timeout: 150000 });
log("detail", await page.evaluate(() => ({
  name: document.querySelector(".detail h1").textContent,
  eps: document.querySelectorAll(".ep").length,
})));

await page.evaluate(() => document.querySelectorAll(".eps .ep")[0].click());
await page.waitForTimeout(25000);
log("player", await page.evaluate(() => {
  const v = document.getElementById("video");
  return {
    ready: v.readyState,
    dur: Math.round(v.duration || 0),
    playing: !v.paused,
    w: v.videoWidth,
    msg: document.getElementById("pmsg").innerText.slice(0, 100),
    err: (document.getElementById("__errbar") || {}).textContent || "",
  };
}));
console.log(await page.screenshot({ path: "C:/develop/anime-web/test/vps-player.png" }));
