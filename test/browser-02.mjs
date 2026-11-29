const task = await taskSpace("anime-web ui 20261129");
const page = task.page("p1");
await page.goto("http://127.0.0.1:8810/#/home", { timeout: 45000 });
const probe = await page.evaluate(async () => {
  const out = {};
  const t0 = Date.now();
  try {
    const r = await fetch("/api/home?source=douban");
    const j = await r.json();
    out.home = { ms: Date.now() - t0, ok: j.ok, sections: (j.sections || []).length };
  } catch (e) {
    out.home = { ms: Date.now() - t0, error: String(e) };
  }
  out.appHtml = document.getElementById("app").innerHTML.length;
  out.hasSpinner = !!document.querySelector("#app .spinner");
  out.scripts = [...document.scripts].map((s) => s.src);
  out.hls = typeof window.Hls;
  return out;
});
console.log(JSON.stringify(probe, null, 1));
