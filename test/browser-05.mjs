const task = await taskSpace("anime-web ui 20261129");
const page = task.page("p1");
await page.goto("http://127.0.0.1:8810/#/detail/guazi/128522", { timeout: 45000 });
await page.waitForSelector(".detail", { timeout: 60000 });
await page.waitForTimeout(3000);
const info = await page.evaluate(() => {
  const img = document.querySelector(".detail .cover img");
  return {
    hasImg: !!img,
    src: img ? img.currentSrc || img.src : null,
    w: img ? img.naturalWidth : 0,
    h: img ? img.naturalHeight : 0,
    complete: img ? img.complete : null,
  };
});
console.log(JSON.stringify(info, null, 1));
console.log(await page.screenshot({ path: "C:/develop/anime-web/test/detail2.png" }));
