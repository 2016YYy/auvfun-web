const task = await taskSpace("auvfun vps 20261129");
const page = task.page("p1");
await page.goto("https://51-79-207-234.sslip.io:8443/#/home", { timeout: 60000 });
await page.waitForTimeout(15000);
const out = await page.evaluate(async () => {
  const t0 = Date.now();
  let api = null;
  try {
    const r = await fetch("/api/health");
    api = { status: r.status, body: (await r.text()).slice(0, 120), ms: Date.now() - t0 };
  } catch (e) {
    api = { error: String(e) };
  }
  return {
    url: location.href,
    err: (document.getElementById("__errbar") || {}).textContent || "",
    app: (document.getElementById("app") || {}).innerText?.slice(0, 200),
    source: (document.getElementById("sourcename") || {}).textContent,
    api,
  };
});
console.log(JSON.stringify(out, null, 1));
console.log(await page.screenshot({ path: "C:/develop/anime-web/test/vps-probe.png" }));
