const task = await taskSpace("auvfun vps 20261129");
const page = task.page("p1");
const BASE = "https://51-79-207-234.sslip.io:8443";
const log = (m, v) => console.log(m + ": " + JSON.stringify(v));
const bust = Date.now();

// 真·新访客：清 localStorage 后用带 ?t= 的地址整页加载
await page.goto(BASE + "/?t=" + bust, { timeout: 60000 });
await page.evaluate(() => localStorage.clear());
await page.goto(BASE + "/?t=" + (bust + 1) + "#/home", { timeout: 60000 });
await page.waitForSelector(".hero-title", { timeout: 180000 });
log("home", await page.evaluate(() => ({
  source: document.getElementById("sourcename").textContent,
  hero: document.querySelector(".hero-title").textContent,
  cards: document.querySelectorAll(".card").length,
  err: (document.getElementById("__errbar") || {}).textContent || "",
})));
console.log(await page.screenshot({ path: "C:/develop/anime-web/test/vps-home.png" }));

await page.evaluate(() => (location.hash = "#/detail/guazi/128522"));
await page.waitForSelector(".detail .eps .ep", { timeout: 150000 });
await page.evaluate(() => document.querySelectorAll(".eps .ep")[0].click());
await page.waitForTimeout(22000);
log("player", await page.evaluate(() => {
  const v = document.getElementById("video");
  return {
    ready: v.readyState, dur: Math.round(v.duration || 0), playing: !v.paused,
    w: v.videoWidth, err: (document.getElementById("__errbar") || {}).textContent || "",
  };
}));
console.log(await page.screenshot({ path: "C:/develop/anime-web/test/vps-player.png" }));
