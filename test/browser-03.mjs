const task = await taskSpace("anime-web ui 20261129");
const page = task.page("p1");
await page.goto("http://127.0.0.1:8810/#/home", { timeout: 45000 });
await page.waitForSelector(".card", { timeout: 60000 });
await page.waitForTimeout(2500);
console.log(await page.screenshot({ path: "C:/develop/anime-web/test/home2.png" }));
console.log(
  JSON.stringify(
    await page.evaluate(() => ({
      cards: document.querySelectorAll(".card").length,
      rows: document.querySelectorAll(".row-title").length,
      loadedImgs: document.querySelectorAll(".poster img.loaded").length,
      hero: (document.querySelector(".hero-title") || {}).textContent,
    })),
    null,
    1
  )
);
