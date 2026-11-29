const task = await taskSpace("anime-web ui 20261129");
const page = task.page("p1");
await page.goto("http://127.0.0.1:8810/#/detail/guazi/128522", { timeout: 45000 });
await page.waitForSelector(".detail", { timeout: 60000 });
await page.evaluate(() => document.querySelectorAll(".eps .ep")[0].click());
await page.waitForTimeout(18000);
const st = await page.evaluate(() => {
  const v = document.getElementById("video");
  return {
    playerOpen: !document.getElementById("playerpage").hidden,
    overlayHidden: document.getElementById("poverlay").hidden,
    msg: document.getElementById("pmsg").innerText.slice(0, 300),
    readyState: v.readyState,
    duration: Math.round(v.duration || 0),
    currentTime: Math.round(v.currentTime || 0),
    paused: v.paused,
    buffered: v.buffered.length ? Math.round(v.buffered.end(v.buffered.length - 1)) : 0,
    videoWidth: v.videoWidth,
    src: (v.currentSrc || "").slice(0, 100),
    srcIsProxy: (v.currentSrc || "").includes("/api/"),
  };
});
console.log(JSON.stringify(st, null, 1));
console.log(await page.screenshot({ path: "C:/develop/anime-web/test/player.png" }));
