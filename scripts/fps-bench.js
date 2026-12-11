// Deepr – měření plynulosti vykreslování oceánu v Playwrightu: iPhone 13 (pointer:coarse) se zpomaleným CPU (CDP CPU throttling).
// Spuštění: node scripts/fps-bench.js [zpomalení CPU, výchozí 4]   (BENCH_SECS=s = délka jedné scény,
// BENCH_CAS=HH:MM = denní doba scény přes ?cas=, např. BENCH_CAS=23:00 pro noc)
// Pro každou scénu vypíše průměrné FPS, 95. percentil délky snímku, průměrný čas funkce draw a úroveň kvality Q na konci.
import { createRequire } from "node:module";
import { devServer } from "./dev-server.js";
const require = createRequire(import.meta.url);
const { chromium, devices } = require("playwright");
const RATE = +process.argv[2] || 4, SECS = +process.env.BENCH_SECS || 5;
const srv = devServer(); await new Promise((r) => srv.listen(0, r));
const URL0 = `http://localhost:${srv.address().port}/` + (process.env.BENCH_CAS ? "?cas=" + process.env.BENCH_CAS : "");
const browser = await chromium.launch();
const ctx = await browser.newContext({ ...devices["iPhone 13"], locale: "cs-CZ" });
const p = await ctx.newPage();
const errs = []; p.on("pageerror", (e) => errs.push(e.message));
// časování: každé volání draw z requestAnimationFrame se změří (délka kreslení i odstup snímků)
await p.addInitScript(() => {
  const raf = window.requestAnimationFrame.bind(window); window.__B = { js: [], dt: [], last: 0 };
  window.requestAnimationFrame = (cb) => raf((t) => { if (cb.name !== "draw") return cb(t); const B = window.__B, s = performance.now(); if (B.last) B.dt.push(t - B.last); B.last = t; cb(t); B.js.push(performance.now() - s); });
});
await p.goto(URL0);
await p.waitForSelector(".stage:not(.intro) #chn", { timeout: 15000 });
const cdp = await ctx.newCDPSession(p);
await cdp.send("Emulation.setCPUThrottlingRate", { rate: RATE });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function measure(name) {
  await p.evaluate(() => { window.__B.js = []; window.__B.dt = []; });
  await sleep(SECS * 1000);
  const r = await p.evaluate(() => { const B = window.__B, s = [...B.dt].sort((a, b) => a - b), avg = (a) => a.reduce((x, y) => x + y, 0) / Math.max(1, a.length);
    return { fps: 1000 / avg(B.dt), p95: s[Math.floor(s.length * 0.95)] || 0, js: avg(B.js), q: Q }; });
  console.log(`${name.padEnd(28)} ${r.fps.toFixed(1).padStart(5)} fps   p95 ${r.p95.toFixed(1).padStart(5)} ms   draw ${r.js.toFixed(2).padStart(5)} ms   Q${r.q}`);
  return r;
}
console.log(`CPU zpomalení ${RATE}×, ${SECS} s na scénu, viewport iPhone 13`);
const res = [];
res.push(await measure("úvod (loď na hladině)"));
await p.click('.mode[data-m="hl"]');
await p.waitForSelector("#hgo", { timeout: 8000 }); await p.click("#hgo");
await sleep(3500); // seskok z lodi
await p.evaluate(() => { ease = 1e9; }); // hloubku řídí měření, ne hra
for (const [n, d] of [["mělčina 40 m", 40], ["útes a šelf 300 m", 300], ["soumrak 800 m", 800], ["půlnoc 2 500 m", 2500], ["vrak 3 800 m", 3800], ["příkop 8 000 m", 8000]]) {
  await p.evaluate((d) => { depth = target = d; }, d); await sleep(400);
  res.push(await measure(n));
}
await p.evaluate(() => { depth = target = 0; ease = 1000; target = 1500; });
res.push(await measure("klesání 0 → 1 500 m"));
const avg = (k) => res.reduce((a, r) => a + r[k], 0) / res.length;
console.log(`${"průměr".padEnd(28)} ${avg("fps").toFixed(1).padStart(5)} fps   p95 ${avg("p95").toFixed(1).padStart(5)} ms   draw ${avg("js").toFixed(2).padStart(5)} ms`);
if (errs.length) console.log("Chyby stránky:\n" + errs.join("\n"));
await browser.close(); srv.close();
