const task = await taskSpace("anime-web ui 20261129");
const page = task.page("p1");
const bust = Date.now();

// 1) 豆瓣（浏览源）详情：应能显示名字 + 提示换源
await page.goto(`http://127.0.0.1:8810/?t=${bust}a#/detail/douban/37457082?n=${encodeURIComponent("凡人修仙传 年番4")}`, {
  timeout: 45000,
});
await page.waitForSelector(".detail h1", { timeout: 60000 });
await page.waitForTimeout(1500);
console.log(
  JSON.stringify(
    await page.evaluate(() => ({
      name: document.querySelector(".detail h1").textContent,
      eps: document.querySelectorAll(".ep").length,
      notice: (document.querySelector(".eps-wrap .empty b") || {}).textContent || "",
      coverLoaded: (() => {
        const i = document.querySelector(".detail .cover img");
        return i ? i.naturalWidth : 0;
      })(),
    })),
    null,
    1
  )
);
console.log(await page.screenshot({ path: "C:/develop/anime-web/test/douban-detail.png" }));

// 2) 换源：点“去其他源找播放地址”，等候选列表
await page.evaluate(() => {
  const b = [...document.querySelectorAll(".eps-wrap .btn")][0];
  if (b) b.click();
});
await page.waitForSelector(".modal-mask .source-item", { timeout: 120000 });
const picks = await page.evaluate(() =>
  [...document.querySelectorAll(".modal-mask .source-item")].map((x) => x.innerText.replace(/\n/g, " | "))
);
console.log(JSON.stringify(picks, null, 1));
console.log(await page.screenshot({ path: "C:/develop/anime-web/test/switch-source.png" }));
