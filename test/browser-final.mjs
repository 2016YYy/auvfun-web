const task = await taskSpace("anime-web ui 20261129");
const page = task.page("p1");
const bust = Date.now();
const log = (m, v) => console.log(m + ": " + JSON.stringify(v));

await page.goto(`http://127.0.0.1:8810/?t=${bust}f#/home`, { timeout: 60000 });
await page.waitForSelector(".hero-title", { timeout: 90000 });

// 切到可播放的源（guazi = Auv源3）
await page.click("#sourcebtn");
await page.waitForSelector(".source-menu.open .source-item", { timeout: 10000 });
const items = await page.evaluate(() =>
  [...document.querySelectorAll(".source-menu.open .source-item")].map((x, i) => ({ i, t: x.innerText.replace(/\n/g, "|") }))
);
log("sources", items.slice(0, 6));
const guazi = items.find((x) => x.t.includes("Auv源3"));
await page.evaluate((i) => document.querySelectorAll(".source-menu.open .source-item")[i].click(), guazi.i);
await page.waitForSelector(".hero-title", { timeout: 90000 });
await page.waitForTimeout(3000);
log(
  "home",
  await page.evaluate(() => ({
    source: document.getElementById("sourcename").textContent,
    hero: document.querySelector(".hero-title").textContent,
    rows: [...document.querySelectorAll(".row-title")].map((x) => x.textContent).slice(0, 5),
    cards: document.querySelectorAll(".card").length,
    err: (document.getElementById("__errbar") || {}).textContent || "",
  }))
);
console.log(await page.screenshot({ path: "C:/develop/anime-web/test/final-home.png" }));

// 点第一张卡进详情
await page.evaluate(() => document.querySelectorAll(".row .card")[0].click());
await page.waitForSelector(".detail .eps .ep", { timeout: 90000 });
log(
  "detail",
  await page.evaluate(() => ({
    name: document.querySelector(".detail h1").textContent,
    eps: document.querySelectorAll(".ep").length,
    tag: (document.querySelector(".meta-line .tag:last-child") || {}).textContent,
  }))
);
console.log(await page.screenshot({ path: "C:/develop/anime-web/test/final-detail.png" }));

// 播第一集
await page.evaluate(() => document.querySelectorAll(".eps .ep")[0].click());
await page.waitForTimeout(18000);
log(
  "player",
  await page.evaluate(() => {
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
  })
);
console.log(await page.screenshot({ path: "C:/develop/anime-web/test/final-player.png" }));
