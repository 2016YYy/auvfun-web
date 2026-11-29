const task = await taskSpace("anime-web ui 20261129");
const page = task.page("p1");
const bust = Date.now();
await page.goto(`http://127.0.0.1:8810/?t=${bust}g#/home`, { timeout: 60000 });
await page.waitForSelector(".card", { timeout: 90000 });
await page.waitForTimeout(12000);
console.log(
  JSON.stringify(
    await page.evaluate(() => ({
      cards: document.querySelectorAll(".card").length,
      loaded: document.querySelectorAll(".poster img.loaded").length,
      imgs: document.querySelectorAll(".poster img").length,
    }))
  )
);
console.log(await page.screenshot({ path: "C:/develop/anime-web/test/final-home2.png" }));
