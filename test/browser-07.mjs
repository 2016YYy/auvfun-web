const task = await taskSpace("anime-web ui 20261129");
const page = task.page("p1");
await page.goto("http://127.0.0.1:8810/#/search/" + encodeURIComponent("火影"), { timeout: 45000 });
await page.waitForSelector(".src-group, .empty", { timeout: 90000 });
await page.waitForTimeout(2000);
console.log(
  JSON.stringify(
    await page.evaluate(() => ({
      groups: [...document.querySelectorAll(".src-group h3")].map((x) => x.innerText.replace(/\n/g, " ")),
      cards: document.querySelectorAll(".card").length,
    }))
  )
);
console.log(await page.screenshot({ path: "C:/develop/anime-web/test/search.png" }));

await page.goto("http://127.0.0.1:8810/#/cat", { timeout: 45000 });
await page.waitForSelector(".cat-tabs .chip, .empty", { timeout: 90000 });
await page.waitForTimeout(2500);
console.log(
  JSON.stringify(
    await page.evaluate(() => ({
      chips: [...document.querySelectorAll(".chip")].map((x) => x.textContent),
      filters: document.querySelectorAll(".filter-row").length,
      cards: document.querySelectorAll(".card").length,
    }))
  )
);
console.log(await page.screenshot({ path: "C:/develop/anime-web/test/cat.png" }));
