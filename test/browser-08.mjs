const task = await taskSpace("anime-web ui 20261129");
const page = task.page("p1");
await page.goto("http://127.0.0.1:8810/#/cat", { timeout: 45000 });
await page.waitForSelector(".cat-tabs .chip", { timeout: 90000 });
await page.waitForTimeout(6000);
const info = await page.evaluate(() => ({
  err: (document.getElementById("__errbar") || {}).textContent || "",
  cards: document.querySelectorAll(".grid .card").length,
  skeleton: document.querySelectorAll(".skeleton").length,
  gridHtmlLen: (document.querySelector(".grid") || {}).innerHTML?.length || 0,
  more: (document.querySelector("main > div:last-child") || {}).innerText || "",
}));
console.log(JSON.stringify(info, null, 1));
console.log(await page.screenshot({ path: "C:/develop/anime-web/test/cat2.png" }));
