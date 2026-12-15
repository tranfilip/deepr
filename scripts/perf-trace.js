// Deepr – měření plynulosti celé hry v Playwrightu s tracingem Chrome DevTools: mobilní viewport, zpomalené CPU (CDP).
// Projde načtení, úvod, oba režimy (seskok, hraní, výstup, výsledky), přechody mezi obrazovkami a Denní ponor.
// Spuštění: node scripts/perf-trace.js [zpomalení CPU, výchozí 4]
//   PERF_DEVICE="Pixel 7" = jiné zařízení z Playwright devices (výchozí iPhone 13)
//   PERF_OUT=adresář      = uloží trace (otevře ho Chrome DevTools → Performance) a výsledky v JSON
//   PERF_GPU=1            = plátno přes GPU proces (SwiftShader), rasterizace mimo hlavní vlákno jako na telefonu
//   PERF_PROFILE=0        = bez vzorkování JS (méně režie, bez žebříčku funkcí)
// Pro každou fázi: průměrné FPS (snímky requestAnimationFrame / čas), dlouhé snímky (odstup > 16,7 ms × 1,25 = zmeškaný
// vsync), nejhorší snímek; z trace rozpad práce hlavního vlákna v dlouhých úlohách (skripty, GC, styly, layout, paint…)
// a funkce, které v dlouhých snímcích zabraly nejvíc času (vlastní čas ze vzorků JS profileru).
import { createRequire } from "node:module";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { devServer } from "./dev-server.js";
const require = createRequire(import.meta.url);
const { chromium, devices } = require("playwright");
const RATE = +process.argv[2] || 4, DEV = process.env.PERF_DEVICE || "iPhone 13", OUT = process.env.PERF_OUT || "", PROF = process.env.PERF_PROFILE !== "0";
const LONG = 16.7 * 1.25, HITCH = 50; // záškub = snímek delší než 50 ms (3 a víc vynechaných obnovení displeje)
const srv = devServer(); await new Promise((r) => srv.listen(0, r));
const URL0 = `http://localhost:${srv.address().port}/`;
// PERF_GPU=1: plátno přes GPU proces (SwiftShader) jako na telefonu – rasterizace mimo hlavní vlákno
const browser = await chromium.launch(process.env.PERF_GPU === "1" ? { args: ["--enable-gpu", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--enable-gpu-rasterization"] } : {});
const ctx = await browser.newContext({ ...devices[DEV], locale: "cs-CZ", timezoneId: "Europe/Prague" });
// bez externí sítě (fonty Google): stejné podmínky před i po změně
await ctx.route(/fonts\.(googleapis|gstatic)\.com|_vercel/, (r) => r.abort());
const p = await ctx.newPage();
const errs = []; p.on("pageerror", (e) => errs.push(e.message));
// v prohlížeči: každý snímek (vlastní smyčka rAF) a Long Animation Frames s atribucí skriptů, obojí s fází
await p.addInitScript(() => {
  const P = window.__P = { ph: "load", fr: [], loaf: [] };
  const raf = window.requestAnimationFrame.bind(window);
  const loop = (t) => { P.fr.push([t, P.ph]); raf(loop); }; raf(loop);
  // čas skriptů ve snímku (callbacky rAF hry včetně GC uvnitř) – bez rastrování, které v headless Chromiu běží softwarově
  P.js = new Map();
  window.requestAnimationFrame = (f) => raf((t) => { const a = performance.now(); try { f(t); } finally { P.js.set(t, (P.js.get(t) || 0) + performance.now() - a); } });
  try {
    new PerformanceObserver((l) => { for (const e of l.getEntries()) P.loaf.push({ ph: P.ph, d: e.duration, b: e.blockingDuration, r: e.renderStart ? e.startTime + e.duration - e.renderStart : 0, st: e.styleAndLayoutStart ? e.startTime + e.duration - e.styleAndLayoutStart : 0,
      s: e.scripts.map((s) => ({ i: s.invoker, f: s.sourceFunctionName, u: (s.sourceURL || "").replace(/^.*\//, ""), c: s.sourceCharPosition, d: s.duration, l: s.forcedStyleAndLayoutDuration })) }); })
      .observe({ type: "long-animation-frame", buffered: true });
  } catch (e) {}
});
const cdp = await ctx.newCDPSession(p);
await cdp.send("Emulation.setCPUThrottlingRate", { rate: RATE });
const cats = ["devtools.timeline", "disabled-by-default-devtools.timeline", "disabled-by-default-devtools.timeline.frame", "blink.user_timing", "v8.execute", "v8", "disabled-by-default-v8.gc"];
if (PROF) cats.push("disabled-by-default-v8.cpu_profiler");
const events = [];
cdp.on("Tracing.dataCollected", (d) => { for (const e of d.value) events.push(e); });
const traced = new Promise((r) => cdp.once("Tracing.tracingComplete", r));
await cdp.send("Tracing.start", { traceConfig: { includedCategories: cats, recordMode: "recordContinuously" }, transferMode: "ReportEvents" });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const phase = (n) => p.evaluate((n) => { if (!window.__P) return; window.__P.ph = n; performance.mark("ph:" + n); }, n);
const PH = [];
const step = async (n, f) => { PH.push(n); await phase(n); await f(); };
const vis = (s, t = 15000) => p.waitForSelector(s, { state: "visible", timeout: t });

await step("load", async () => { await p.goto(URL0); await vis(".stage:not(.intro) #chn", 30000); await sleep(1500); });
// úvod 12 s (PERF_HOME ms): adaptivní kvalita se mezitím ustálí (v pomalém headless klesne), další fáze se pak srovnávají při stejném Q
await step("úvod", () => sleep(+(process.env.PERF_HOME || 12000)));
// --- Vyšší, nebo nižší?
await step("úvod → seskok (HL)", async () => { await p.click('.mode[data-m="hl"]'); await vis("#hgo"); await sleep(300); await p.click("#hgo"); await sleep(3600); });
await step("hra HL", async () => {
  for (let i = 0; i < 8; i++) {
    await vis("#o0:not([disabled])");
    await sleep(700);
    // poslední otázka: konec hry (3. ztracená bublina)
    if (i === 7) { await p.evaluate(() => { run.o2 = 1; const [a, b] = run.p.side; pickHL(a.val > b.val ? 1 : 0); }); break; }
    await p.click(i % 2 ? "#o1" : "#o0");
    await sleep(1300);
    if (await p.evaluate(() => { if (advT) advHL(); return !run || !stage.classList.contains("play"); })) break;
  }
});
await step("výstup + výsledky (HL)", async () => { await vis(".end"); await sleep(6000); });
await step("výsledky → úvod", async () => { await p.click("#md"); await sleep(2500); });
// --- Odhad
await step("úvod → seskok (Odhad)", async () => { await p.click('.mode[data-m="est"]'); await vis("#hgo"); await sleep(300); await p.click("#hgo"); await sleep(3600); });
await step("hra Odhad", async () => {
  for (let i = 0; i < 10; i++) {
    await vis("#a"); await p.waitForFunction(() => run && !busy && !advT);
    await sleep(500);
    await p.type("#a", String(100 + i * 337), { delay: 60 });
    if (i === 3) await p.click('#mu button[data-k="1000"]');
    await p.keyboard.press("Enter");
    await sleep(1400);
    await p.keyboard.press("Enter");
  }
});
await step("výstup + výsledky (Odhad)", async () => { await vis(".end"); await sleep(6000); });
await step("výsledky → úvod (2)", async () => { await p.click("#md"); await sleep(2500); });
// --- Denní ponor
await step("úvod → seskok (Denní)", async () => { await vis("#dlgo"); await p.click("#dlgo"); await vis("#hgo"); await sleep(300); await p.click("#hgo"); await sleep(3600); });
await step("hra Denní", async () => {
  for (let i = 0; i < 6; i++) {
    await vis("#a"); await p.waitForFunction(() => run && !busy && !advT);
    await sleep(500);
    await p.type("#a", String(50 + i * 911), { delay: 60 });
    await p.keyboard.press("Enter");
    await sleep(1400);
    await p.keyboard.press("Enter");
  }
});
await step("výsledek Denního ponoru", async () => { await vis(".dlres, .end, #dlr", 15000).catch(() => {}); await sleep(6000); });
await step("konec", () => sleep(200));

const P = await p.evaluate(() => ({ ...window.__P, js: [...window.__P.js] }));
const JS = new Map(P.js), JSL = 16.7; // skripty snímku nad 16,7 ms = snímek nestihne 60 fps ani s rychlým rastrováním
await cdp.send("Tracing.end"); await traced;
await browser.close(); srv.close();

/* ---------- vyhodnocení: snímky z prohlížeče ---------- */
const res = {};
for (const n of PH) res[n] = { frames: 0, dur: 0, long: 0, hitch: 0, worst: 0, dts: [], js: 0, jsl: 0, jsw: 0 };
for (let i = 1; i < P.fr.length; i++) {
  const [t, ph] = P.fr[i], dt = t - P.fr[i - 1][0], r = res[ph]; if (!r) continue;
  r.frames++; r.dur += dt; r.dts.push(dt); if (dt > LONG) r.long++; if (dt > HITCH) r.hitch++;
  const j = JS.get(P.fr[i][0]) || 0; r.js += j; if (j > JSL) r.jsl++; if (j > r.jsw) r.jsw = j; if (dt > r.worst) r.worst = dt;
}
/* ---------- vyhodnocení: trace ---------- */
const main = (() => { // vlákno CrRendererMain stránky hry (nejvíc událostí)
  const cnt = new Map(); for (const e of events) if (e.name === "thread_name" && e.args.name === "CrRendererMain") cnt.set(e.pid + ":" + e.tid, 0);
  for (const e of events) { const k = e.pid + ":" + e.tid; if (cnt.has(k)) cnt.set(k, cnt.get(k) + 1); }
  return [...cnt].sort((a, b) => b[1] - a[1])[0][0];
})();
const onMain = events.filter((e) => e.pid + ":" + e.tid === main);
const marks = onMain.filter((e) => e.cat && e.cat.includes("blink.user_timing") && e.name.startsWith("ph:") && (e.ph === "R" || e.ph === "I" || e.ph === "n" || e.ph === "b" || e.ph === "e")).map((e) => [e.ts, e.name.slice(3)]).sort((a, b) => a[0] - b[0]);
const allMarks = events.filter((e) => e.cat && e.cat.includes("blink.user_timing") && e.name.startsWith("ph:")).map((e) => [e.ts, e.name.slice(3)]).sort((a, b) => a[0] - b[0]);
const M = marks.length ? marks : allMarks;
const phaseAt = (ts) => { let n = "load"; for (const [t, x] of M) { if (t <= ts) n = x; else break; } return n; };
const CAT = (n) => /^(MinorGC|MajorGC|V8\.GC|BlinkGC|GCEvent|V8\.GCScavenger|V8\.GCCompactor|V8\.GCFinalizeMC|V8\.GCIncrementalMarking)/.test(n) ? "GC"
  : /^(UpdateLayoutTree|RecalculateStyles|ScheduleStyleRecalculation)$/.test(n) ? "styly"
  : /^(Layout|UpdateLayerTree|IntersectionObserverController::computeIntersections|ResizeObserver)/.test(n) ? "layout"
  : /^(Paint|PaintImage|PrePaint|Layerize|UpdateLayer|CompositeLayers|Commit)$/.test(n) ? "paint"
  : /^(ParseHTML|ParseAuthorStyleSheet)$/.test(n) ? "parsování"
  : /^(EvaluateScript|v8\.compile|v8\.compileModule|V8\.CompileCode|v8\.parseOnBackground)/.test(n) ? "kompilace JS"
  : /^(Decode Image|ImageDecodeTask|Decode LazyPixelRef)/.test(n) ? "dekódování obrázků"
  : /^(FunctionCall|FireAnimationFrame|TimerFire|EventDispatch|v8\.callFunction|RunMicrotasks|v8\.run|XHRReadyStateChange|FireIdleCallback)$/.test(n) ? "skripty" : null;
// dlouhé úlohy hlavního vlákna (> 16,7 ms) a rozpad času jejich podúloh (vlastní čas = bez vnořených událostí)
const X = onMain.filter((e) => e.ph === "X" && e.dur > 0).sort((a, b) => a.ts - b.ts || b.dur - a.dur);
const tasks = X.filter((e) => e.name === "RunTask" || e.name === "ThreadControllerImpl::RunTask");
const longT = tasks.filter((e) => e.dur > 16700);
for (const n of PH) Object.assign(res[n], { tasks: 0, taskMs: 0, cats: {} });
for (const L of longT) { const r = res[phaseAt(L.ts)]; if (!r) continue; r.tasks++; r.taskMs += L.dur / 1000; }
{ // vlastní čas kategorií uvnitř dlouhých úloh
  let li = 0; const stack = [];
  for (const e of X) {
    while (li < longT.length && longT[li].ts + longT[li].dur <= e.ts) li++;
    const L = longT[li]; if (!L || e.ts < L.ts || e === L) continue;
    const c = CAT(e.name); if (!c) continue;
    while (stack.length && stack.at(-1).end <= e.ts) stack.pop();
    const parent = stack.at(-1); const own = { e, c, end: e.ts + e.dur, child: 0 }; if (parent) parent.child += e.dur; stack.push(own);
    own.ph = phaseAt(L.ts);
    (X.cs || (X.cs = [])).push(own);
  }
  for (const o of X.cs || []) { const r = res[o.ph]; if (!r) continue; r.cats[o.c] = (r.cats[o.c] || 0) + Math.max(0, o.e.dur - o.child) / 1000; }
}
// JS profiler: vlastní čas funkcí ve vzorcích, které padnou do dlouhých úloh
const top = {}; for (const n of PH) top[n] = new Map();
if (PROF) {
  const nodes = new Map(); let samples = [];
  const profs = events.filter((e) => e.name === "Profile" || e.name === "ProfileChunk");
  const start = new Map();
  for (const e of profs) {
    const id = e.id || (e.args.data && e.args.data.id);
    if (e.name === "Profile") { start.set(id, e.args.data.startTime); continue; }
    const d = e.args.data; if (!d) continue;
    const cp = d.cpuProfile || {};
    for (const n of cp.nodes || []) nodes.set(id + ":" + n.id, n);
    let t = start.get(id) || 0; const s = cp.samples || [], td = d.timeDeltas || [];
    for (let i = 0; i < s.length; i++) { t += td[i] || 0; samples.push([t, id + ":" + s[i], td[i + 1] || 0]); }
    start.set(id, t);
  }
  samples.sort((a, b) => a[0] - b[0]);
  let li = 0;
  for (let i = 0; i < samples.length; i++) {
    const [t, nid] = samples[i]; while (li < longT.length && longT[li].ts + longT[li].dur <= t) li++;
    const L = longT[li]; if (!L || t < L.ts) continue;
    const n = nodes.get(nid); if (!n) continue; const cf = n.callFrame;
    if (cf.functionName === "(idle)" || cf.functionName === "(program)" && !cf.url) { /* program = práce mimo JS */ }
    const dt = i + 1 < samples.length ? Math.min(2000, samples[i + 1][0] - t) : 0;
    const key = (cf.functionName || "(anonymní)") + (cf.url ? " " + cf.url.replace(/^.*\//, "") + ":" + (cf.lineNumber + 1) + ":" + (cf.columnNumber + 1) : "");
    const m = top[phaseAt(t)]; if (m) m.set(key, (m.get(key) || 0) + dt / 1000);
  }
}
/* ---------- výpis ---------- */
const pad = (s, n) => String(s).padEnd(n), lp = (s, n) => String(s).padStart(n);
console.log(`\nDeepr – ${DEV}, CPU zpomalení ${RATE}×, dlouhý snímek = odstup > ${LONG.toFixed(1)} ms, záškub > ${HITCH} ms`);
console.log(pad("fáze", 28) + lp("fps", 7) + lp("snímků", 8) + lp("dlouhých", 10) + lp("> 50 ms", 9) + lp("nejhorší", 11) + lp("p95", 8) + lp("dl. úloh", 10) + lp("JS/sn.", 8) + lp("JS>16,7", 9) + lp("JS max", 9));
const out = [];
let tf = 0, td = 0, tl = 0, th = 0, tw = 0, tj = 0, tjl = 0, tjw = 0;
for (const n of PH) {
  const r = res[n]; if (!r.frames) continue;
  const s = [...r.dts].sort((a, b) => a - b), p95 = s[Math.floor(s.length * 0.95)] || 0, fps = r.frames * 1000 / r.dur;
  tf += r.frames; td += r.dur; tj += r.js; tjl += r.jsl; tjw = Math.max(tjw, r.jsw); tl += r.long; th += r.hitch; tw = Math.max(tw, r.worst);
  console.log(pad(n, 28) + lp(fps.toFixed(1), 7) + lp(r.frames, 8) + lp(r.long, 10) + lp(r.hitch, 9) + lp(r.worst.toFixed(0) + " ms", 11) + lp(p95.toFixed(1), 8) + lp(r.tasks, 10) + lp((r.js / r.frames).toFixed(1), 8) + lp(r.jsl, 9) + lp(r.jsw.toFixed(0) + " ms", 9));
  out.push({ phase: n, fps: +fps.toFixed(1), frames: r.frames, long: r.long, hitch: r.hitch, js: +(r.js / r.frames).toFixed(2), jsLong: r.jsl, jsWorst: +r.jsw.toFixed(1), worst: +r.worst.toFixed(1), p95: +p95.toFixed(1), longTasks: r.tasks, longTaskMs: +r.taskMs.toFixed(0),
    cats: Object.fromEntries(Object.entries(r.cats).map(([k, v]) => [k, +v.toFixed(1)]).sort((a, b) => b[1] - a[1])),
    top: [...top[n]].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k, v]) => [k, +v.toFixed(1)]),
    loaf: P.loaf.filter((l) => l.ph === n).length });
}
console.log(pad("celkem", 28) + lp((tf * 1000 / td).toFixed(1), 7) + lp(tf, 8) + lp(tl, 10) + lp(th, 9) + lp(tw.toFixed(0) + " ms", 11) + lp("", 18) + lp((tj / tf).toFixed(1), 8) + lp(tjl, 9) + lp(tjw.toFixed(0) + " ms", 9));
console.log("\nPříčiny (vlastní čas hlavního vlákna v dlouhých úlohách, ms):");
for (const o of out) {
  const c = Object.entries(o.cats).filter(([, v]) => v >= 1).map(([k, v]) => `${k} ${v}`).join(" · ");
  if (c) console.log(`  ${pad(o.phase, 26)} ${c}`);
  for (const [k, v] of o.top.slice(0, 5)) if (v >= 2) console.log(`      ${lp(v.toFixed(0), 5)} ms  ${k}`);
}
// nejdelší Long Animation Frames se skripty
const lf = [...P.loaf].sort((a, b) => b.d - a.d).slice(0, 12);
if (lf.length) {
  console.log("\nNejdelší Long Animation Frames (fáze, délka, render, styl+layout, skripty):");
  for (const l of lf) console.log(`  ${pad(l.ph, 26)} ${lp(l.d.toFixed(0), 4)} ms  render ${l.r.toFixed(0)}  s+l ${l.st.toFixed(0)}  ` + l.s.slice(0, 3).map((s) => `${s.i}${s.f ? "→" + s.f : ""} ${s.u}:${s.c} ${s.d.toFixed(0)} ms${s.l ? " (vynucený layout " + s.l.toFixed(0) + ")" : ""}`).join(" | "));
}
if (errs.length) console.log("\nChyby stránky:\n" + errs.join("\n"));
if (OUT) {
  mkdirSync(OUT, { recursive: true });
  writeFileSync(join(OUT, "trace.json"), JSON.stringify({ traceEvents: events }));
  writeFileSync(join(OUT, "vysledky.json"), JSON.stringify({ device: DEV, rate: RATE, total: { fps: +(tf * 1000 / td).toFixed(1), frames: tf, long: tl, hitch: th, js: +(tj / tf).toFixed(2), jsLong: tjl, jsWorst: +tjw.toFixed(1), worst: +tw.toFixed(1) }, phases: out, loaf: lf }, null, 1));
  console.log(`\nTrace a výsledky: ${OUT}`);
}
