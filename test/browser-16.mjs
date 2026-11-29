const task = await taskSpace("anime-web ui 20261129");
const page = task.page("p1");
const bust = Date.now();
await page.goto(`http://127.0.0.1:8810/?t=${bust}e#/history`, { timeout: 45000 });
await page.waitForSelector(".hist-row", { timeout: 30000 });
console.log(
  JSON.stringify(
    await page.evaluate(() => ({
      rows: [...document.querySelectorAll(".hist-row")].map((x) => x.innerText.replace(/\n/g, " | ")),
      progressWidth: [...document.querySelectorAll(".mini-progress i")].map((x) => x.style.width),
    })),
    null,
    1
  )
);
console.log(await page.screenshot({ path: "C:/develop/anime-web/test/history.png" }));
