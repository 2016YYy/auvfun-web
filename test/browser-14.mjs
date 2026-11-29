const task = await taskSpace("anime-web ui 20261129");
const page = task.page("p1");
const bust = Date.now();
await page.goto(`http://127.0.0.1:8810/?t=${bust}c#/detail/jinpai/59933`, { timeout: 45000 });
await page.waitForSelector(".detail .eps .ep", { timeout: 90000 });
await page.evaluate(() => document.querySelectorAll(".eps .ep")[2].click());
await page.waitForTimeout(15000);
// 拖到 60 秒，等自动保存
await page.evaluate(() => {
  const v = document.getElementById("video");
  v.currentTime = 60;
  v.play();
});
await page.waitForTimeout(8000);
const mid = await page.evaluate(() => {
  const v = document.getElementById("video");
  return { t: Math.round(v.currentTime), dur: Math.round(v.duration), playing: !v.paused };
});
console.log("playing:", JSON.stringify(mid));
const saved = await page.evaluate(() => localStorage.getItem("auv.history"));
console.log("history:", (saved || "").slice(0, 300));

// 关掉播放器 -> 记录页
await page.evaluate(() => document.getElementById("btnclose").click());
await page.waitForTimeout(500);
await page.evaluate(() => (location.hash = "#/history"));
await page.waitForSelector(".hist-row", { timeout: 20000 });
console.log(
  JSON.stringify(
    await page.evaluate(() => ({
      rows: [...document.querySelectorAll(".hist-row")].map((x) => x.innerText.replace(/\n/g, " | ")),
    })),
    null,
    1
  )
);
console.log(await page.screenshot({ path: "C:/develop/anime-web/test/history.png" }));

// 回到详情：应显示“继续观看”并从该集恢复
await page.evaluate(() => {
  document.querySelector(".hist-row").click();
});
await page.waitForSelector(".detail .eps .ep", { timeout: 90000 });
const cont = await page.evaluate(() => ({
  resumeBtn: [...document.querySelectorAll(".actions .btn")].map((b) => b.textContent)[0],
  activeEp: (document.querySelector(".ep.active") || {}).textContent,
}));
console.log(JSON.stringify(cont, null, 1));
console.log(await page.screenshot({ path: "C:/develop/anime-web/test/resume.png" }));
