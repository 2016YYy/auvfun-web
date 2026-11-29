const task = await taskSpace("anime-web ui 20261129");
const page = task.page("p1");
const bust = Date.now();
await page.goto(`http://127.0.0.1:8810/?t=${bust}d#/detail/jinpai/59933`, { timeout: 60000 });
await page.waitForTimeout(12000);
console.log(
  JSON.stringify(
    await page.evaluate(() => ({
      err: (document.getElementById("__errbar") || {}).textContent || "",
      appText: document.getElementById("app").innerText.slice(0, 300),
      eps: document.querySelectorAll(".ep").length,
      hash: location.hash,
    })),
    null,
    1
  )
);
console.log(await page.screenshot({ path: "C:/develop/anime-web/test/probe.png" }));
