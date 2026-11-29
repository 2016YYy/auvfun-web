const task = await taskSpace("anime-web ui 20261129");
const page = task.page("p1");
await page.goto("http://127.0.0.1:8810/#/home", { timeout: 45000 });
await page.waitForTimeout(6000);
const shot = await page.screenshot({ path: "C:/develop/anime-web/test/home.png" });
const info = await page.evaluate(() => ({
  title: document.title,
  cards: document.querySelectorAll(".card").length,
  rows: document.querySelectorAll(".row").length,
  heroTitle: (document.querySelector(".hero-title") || {}).textContent || "",
  text: document.body.innerText.slice(0, 500),
}));
console.log(JSON.stringify(info, null, 1));
console.log(shot);
