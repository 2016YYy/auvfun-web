const task = await taskSpace("anime-web ui 20261129");
const page = task.page("p1");
const bust = Date.now();
await page.goto(`http://127.0.0.1:8810/?t=${bust}#/cat`, { timeout: 45000 });
await page.waitForSelector(".cat-tabs .chip", { timeout: 90000 });
await page.waitForTimeout(2500);
console.log(
  JSON.stringify(
    await page.evaluate(() => ({
      dbg: window.__dbg || [],
      cards: document.querySelectorAll(".grid .card").length,
      err: (document.getElementById("__errbar") || {}).textContent || "",
    })),
    null,
    1
  )
);
console.log(await page.screenshot({ path: "C:/develop/anime-web/test/cat3.png" }));
