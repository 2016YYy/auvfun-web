const task = await taskSpace("anime-web ui 20261129");
const page = task.page("p1");
const bust = Date.now();
await page.goto(`http://127.0.0.1:8810/?t=${bust}h#/home`, { timeout: 60000 });
await page.waitForSelector(".hero-title", { timeout: 90000 });
// 源已保存在 localStorage（guazi），直接在分类页选「日漫」+ 2025
await page.evaluate(() => (location.hash = "#/cat"));
await page.waitForSelector(".cat-tabs .chip", { timeout: 60000 });
await page.waitForTimeout(2500);
const chips = await page.evaluate(() =>
  [...document.querySelectorAll(".cat-tabs .chip")].map((x, i) => ({ i, t: x.textContent }))
);
const animeChip = chips.find((c) => c.t.includes("动漫")) || chips[1];
await page.evaluate((i) => document.querySelectorAll(".cat-tabs .chip")[i].click(), animeChip.i);
await page.waitForTimeout(6000);
// 选日漫筛选
const picked = await page.evaluate(() => {
  const opts = [...document.querySelectorAll(".filter-row")];
  const row = opts.find((r) => r.innerText.includes("日漫"));
  const btn = row && [...row.querySelectorAll(".opt")].find((b) => b.textContent === "日漫");
  if (btn) {
    btn.click();
    return true;
  }
  return false;
});
await page.waitForTimeout(6000);
console.log(
  JSON.stringify(
    await page.evaluate(() => ({
      picked: true,
      cards: document.querySelectorAll(".grid .card").length,
      more: !!document.querySelector("main .btn.ghost"),
      err: (document.getElementById("__errbar") || {}).textContent || "",
    }))
  )
);
console.log(await page.screenshot({ path: "C:/develop/anime-web/test/final-cat.png" }));
