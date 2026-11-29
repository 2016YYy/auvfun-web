const task = await taskSpace("anime-web ui 20261129");
const page = task.page("p1");
await page.goto("http://127.0.0.1:8810/#/cat", { timeout: 45000 });
await page.waitForSelector(".cat-tabs .chip", { timeout: 90000 });
await page.waitForTimeout(2000);
const probe = await page.evaluate(async () => {
  const cats = await fetch("/api/categories?source=douban").then((r) => r.json());
  const home = await fetch("/api/home?source=douban").then((r) => r.json());
  return {
    chips: [...document.querySelectorAll(".chip")].map((x) => x.textContent),
    appChildren: [...document.getElementById("app").children].map((x) => x.tagName + "." + x.className),
    gridChildren: [...(document.querySelector(".grid") || { children: [] }).children].length,
    catsApi: cats.categories ? cats.categories.length : cats,
    homeSections: home.sections ? home.sections.length : home,
    firstSectionItems: home.sections ? home.sections[0].items.length : 0,
    activeChip: (document.querySelector(".chip.active") || {}).textContent,
  };
});
console.log(JSON.stringify(probe, null, 1));
