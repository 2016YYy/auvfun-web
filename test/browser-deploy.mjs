const task = await taskSpace("auvfun vercel 20261129");
const page = task.page("p1");
const BASE = "https://anime-web-zeta-jade.vercel.app";
const log = (m, v) => console.log(m + ": " + JSON.stringify(v));

await page.goto(BASE + "/#/home", { timeout: 60000 });
await page.waitForSelector(".hero-title", { timeout: 120000 });
log("home", await page.evaluate(() => ({
  source: document.getElementById("sourcename").textContent,
  hero: document.querySelector(".hero-title").textContent,
  cards: document.querySelectorAll(".card").length,
  err: (document.getElementById("__errbar") || {}).textContent || "",
})));
await page.screenshot({ path: "C:/develop/anime-web/test/deploy-home.png" });

// 直接去 guazi 的详情页（避开切换源的等待）
await page.evaluate(() => (location.hash = "#/detail/guazi/128522"));
await page.waitForSelector(".detail .eps .ep", { timeout: 120000 });
log("detail", await page.evaluate(() => ({
  name: document.querySelector(".detail h1").textContent,
  eps: document.querySelectorAll(".ep").length,
})));
await page.screenshot({ path: "C:/develop/anime-web/test/deploy-detail.png" });

await page.evaluate(() => document.querySelectorAll(".eps .ep")[0].click());
await page.waitForTimeout(25000);
log("player", await page.evaluate(() => {
  const v = document.getElementById("video");
  return {
    open: !document.getElementById("playerpage").hidden,
    ready: v.readyState,
    dur: Math.round(v.duration || 0),
    playing: !v.paused,
    w: v.videoWidth,
    msg: document.getElementById("pmsg").innerText.slice(0, 120),
    err: (document.getElementById("__errbar") || {}).textContent || "",
  };
}));
await page.screenshot({ path: "C:/develop/anime-web/test/deploy-player.png" });
