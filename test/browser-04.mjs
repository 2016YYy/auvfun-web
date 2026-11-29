const task = await taskSpace("anime-web ui 20261129");
const page = task.page("p1");
await page.goto("http://127.0.0.1:8810/#/detail/guazi/128522", { timeout: 45000 });
await page.waitForSelector(".detail", { timeout: 60000 });
await page.waitForTimeout(1500);
console.log(await page.screenshot({ path: "C:/develop/anime-web/test/detail.png" }));
const info = await page.evaluate(() => ({
  title: (document.querySelector(".detail h1") || {}).textContent,
  eps: document.querySelectorAll(".ep").length,
  btns: [...document.querySelectorAll(".actions .btn")].map((b) => b.textContent),
}));
console.log(JSON.stringify(info));
// 点第一集
await page.click(".ep");
await page.waitForTimeout(15000);
const st = await page.evaluate(() => {
  const v = document.getElementById("video");
  return {
    overlayHidden: document.getElementById("poverlay").hidden,
    msg: document.getElementById("pmsg").innerText.slice(0, 200),
    readyState: v.readyState,
    duration: v.duration,
    paused: v.paused,
    src: (v.currentSrc || v.src || "").slice(0, 120),
    error: v.error ? v.error.code + " " + v.error.message : null,
  };
});
console.log(JSON.stringify(st, null, 1));
console.log(await page.screenshot({ path: "C:/develop/anime-web/test/player.png" }));
