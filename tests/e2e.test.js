// Ponor – end-to-end v prohlížeči (Playwright + lokální server s Redisem v paměti): npm run test:e2e
// Registrace, přihlášení na dvou „zařízeních“ (dva kontexty = dva různé localStorage), synchronizace rekordů,
// živá výzva dvou hráčů (lobby, Start, odpočet, hra, duch soupeře a panel), pozdější hráč proti duchům, opakovaný vstup,
// prošlý kód (posun času serveru o 8 dní). Volitelně SHOTS=adresář uloží snímky obrazovky.
import { createRequire } from "node:module";
import assert from "node:assert/strict";
import { devServer } from "../scripts/dev-server.js";

const require = createRequire(import.meta.url);
let pw;
try { pw = require("playwright"); } catch (e) { console.log("e2e: Playwright není nainstalovaný – přeskočeno"); process.exit(0); }
const { chromium, devices } = pw;

const realNow = Date.now; let skew = 0; Date.now = () => realNow() + skew; // čas serveru (Redis v paměti i API)
const srv = devServer(); await new Promise((r) => srv.listen(0, r));
const URL0 = `http://localhost:${srv.address().port}/`;
const SHOTS = process.env.SHOTS ? process.env.SHOTS.replace(/\/?$/, "/") : "";
const browser = await chromium.launch();
const errs = [];
async function device(name, opts) {
  const ctx = await browser.newContext(opts), p = await ctx.newPage();
  p.on("pageerror", (e) => errs.push(`${name}: ${e.message}`));
  p.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource/.test(m.text())) errs.push(`${name}: ${m.text()}`); });
  p.shot = async (n) => { if (SHOTS) await p.screenshot({ path: `${SHOTS}${n}-${name}.png` }); };
  return p;
}
const ev = (p, f, a) => p.evaluate(f, a);
const home = async (p, url = URL0) => { await p.goto(url); await p.waitForSelector(".stage:not(.intro) #chn, .stage:not(.intro) #cc", { timeout: 15000 }); };
const step = (s) => console.log("  · " + s);
const t0 = realNow();

try {
  /* ---------- účty: registrace, přihlášení na druhém zařízení, sloučení dat ---------- */
  const A = await device("A", { viewport: { width: 1280, height: 800 }, locale: "cs-CZ" });
  const B = await device("B", { ...devices["iPhone 13"], locale: "cs-CZ" });
  await home(A);
  await A.click("#acc"); await A.waitForSelector("#al2"); await A.click("#al2"); await A.waitForSelector("#ap2");
  await A.fill("#an", "Anna_e2e"); await A.fill("#ap", "heslo123"); await A.fill("#ap2", "heslo123");
  await A.click("#af button[type=submit]");
  await A.waitForSelector("#rc");
  assert.match(await A.textContent("#rc"), /^[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$/);
  await A.shot("code"); await A.click("#rco");
  assert.equal(await A.getAttribute("#an", "autocomplete").catch(() => null), null); // formulář je pryč
  // rekord odehraný na zařízení A se odešle na účet (odloženě; při skrytí stránky hned)
  await ev(A, () => { ms.hl.best = 1234; ms.hl.runs = 3; ms.hl.scores = [400, 1234, 800]; saveM(); accDirty(); });
  await A.waitForFunction(() => !ACC.dirty, null, { timeout: 10000 });
  step("registrace + záchranný kód + push rekordu");

  // zařízení B: vlastní lokální rekord v Odhadu, pak přihlášení → obojí zůstane
  await home(B);
  await ev(B, () => { ms.est.best = 777; ms.est.runs = 2; ms.est.scores = [500, 777]; saveM(); saveM.flush(); });
  await B.click("#acc"); await B.waitForSelector("#an");
  await B.fill("#an", "anna_E2E"); await B.fill("#ap", "spatne1");
  await B.click("#af button[type=submit]");
  await B.waitForFunction(() => document.querySelector(".aerr").textContent.length > 0);
  const badMsg = await B.textContent(".aerr");
  await B.fill("#ap", "heslo123"); await B.click("#af button[type=submit]");
  await B.waitForSelector("#chn"); await B.waitForFunction(() => ACC.name === "Anna_e2e" && !ACC.dirty, null, { timeout: 10000 });
  const mB = await ev(B, () => ({ hl: ms.hl.best, est: ms.est.best, runs: ms.hl.runs + ms.est.runs, pill: document.getElementById("acc").textContent }));
  assert.deepEqual([mB.hl, mB.est, mB.runs], [1234, 777, 5], "sloučení na B");
  assert.match(mB.pill, /Anna_e2e/);
  assert.ok(badMsg.length > 0 && !/heslo123/.test(badMsg));
  // A se po návratu (reload = nové spuštění) dozví rekord z B
  await home(A); await A.waitForFunction(() => ms.est.best === 777, null, { timeout: 10000 });
  assert.equal(await ev(A, () => ms.hl.runs + ms.est.runs), 5);
  step("přihlášení na druhém zařízení, sloučení (max rekordů, součet her) a synchronizace zpět");

  /* ---------- živá výzva dvou hráčů ---------- */
  const C = await device("C", { ...devices["iPhone 13"], locale: "en-US" }); // host bez účtu, anglický prohlížeč
  await A.click("#chn"); await A.waitForSelector('.chm .mode[data-m="hl"]'); await A.shot("chnew");
  await A.click('.chm .mode[data-m="hl"]');
  await A.waitForSelector(".ccode");
  const code = (await A.textContent(".ccode")).trim();
  assert.match(code, /^[A-HJ-NP-Z2-9]{6}$/);
  assert.ok(A.url().includes("?kod=" + code));
  await home(C, `${URL0}?kod=${code.toLowerCase().slice(0, 3)} ${code.toLowerCase().slice(3)}`);
  assert.equal(await C.inputValue("#cc"), code);
  await C.fill("#cc", code.toLowerCase().slice(0, 3) + " " + code.toLowerCase().slice(3)); // ručně: malá písmena, mezera
  await C.fill("#nk", "Petr"); await C.click("#af button[type=submit]");
  await C.waitForSelector(".ccode");
  assert.equal(await ev(C, () => document.documentElement.lang), "cs", "výzva se hraje v jazyce výzvy");
  await A.waitForFunction(() => document.querySelectorAll("#pl .pr").length === 2, null, { timeout: 8000 });
  await C.waitForSelector("#pl .pr:nth-child(3)"); // nadpis + 2 hráči
  await A.shot("lobby"); await C.shot("lobby");
  step(`výzva ${code}: založení, vstup kódem (malá písmena a mezera), lobby s oběma hráči`);

  await A.click("#lgo");
  await Promise.all([A.waitForSelector("#cnt"), C.waitForSelector("#cnt", { timeout: 8000 })]);
  await C.waitForFunction(() => /^[123]$/.test(document.getElementById("cnt").textContent), null, { timeout: 5000 });
  await C.waitForTimeout(400); await C.shot("count");
  const inGame = (p) => p.waitForFunction(() => typeof run !== "undefined" && run && run.ch && run.mode === "hl", null, { timeout: 20000 });
  await Promise.all([inGame(A), inGame(C)]);
  step("Start → odpočet u obou → hra");

  // odpověď: správně/špatně podle zadání (správnou stranu zná hra), pak rovnou další otázka
  async function answer(p, ok) {
    await p.waitForFunction(() => run && !busy && document.getElementById("o0") && !document.getElementById("o0").disabled && !document.querySelector(".stage.intro"), null, { timeout: 25000 });
    const i = await ev(p, (ok) => { const [a, b] = run.p.side, w = a.val > b.val ? 0 : 1; return ok ? w : 1 - w; }, ok);
    await p.click("#o" + i);
    await p.waitForTimeout(650);
    await ev(p, () => { if (advT) advHL(); });
  }
  const play = async (p, plan) => { for (const ok of plan) await answer(p, ok); };
  // Petr jde rychle dolů a pak 3× chybuje; Anna začne pomaleji, Petra předjede a dohraje hlouběji
  await Promise.all([
    play(C, [1, 1, 1, 0, 0, 0]),
    (async () => { await A.waitForTimeout(2500); await play(A, [1, 1, 1, 1]); })(),
  ]);
  await A.waitForFunction(() => RIV.length === 1 && document.querySelectorAll("#rv .rvr").length === 2, null, { timeout: 8000 });
  await A.shot("ghost");
  const live = await ev(A, () => ({ riv: RIV.map((r) => r.n), rows: [...document.querySelectorAll("#rv .rvr")].map((r) => r.textContent) }));
  assert.deepEqual(live.riv, ["Petr"]);
  await play(A, [1, 1, 0, 0, 0]);
  await Promise.all([A.waitForSelector("#ctab"), C.waitForSelector("#ctab")]);
  await C.waitForFunction(() => document.querySelectorAll("#ctab .ctr").length === 2 && !/\bs-play\b/.test(document.getElementById("ctab").innerHTML), null, { timeout: 10000 });
  const tab = await ev(C, () => [...document.querySelectorAll("#ctab .ctr")].map((r) => ({ t: r.textContent, me: r.classList.contains("me") })));
  assert.match(tab[0].t, /Anna_e2e/); assert.match(tab[1].t, /Petr/); assert.ok(tab[1].me && !tab[0].me);
  await A.shot("end"); await C.shot("end");
  // výzva se nepočítá do rekordů ani paměti otázek
  assert.equal(await ev(A, () => ms.hl.best + "/" + ms.hl.runs), "1234/3");
  step(`živá hra: duch soupeře + panel (${live.rows.join(" | ")}), tabulka po dohrání`);

  /* ---------- opakovaný vstup a pozdější hráč proti duchům ---------- */
  await home(C, `${URL0}?kod=${code}`); await C.click("#af button[type=submit]");
  await C.waitForSelector("#ctab"); // už odehráno → rovnou tabulka
  const D = await device("D", { viewport: { width: 390, height: 760 }, locale: "de-DE" });
  await home(D, `${URL0}?kod=${code}`); await D.fill("#nk", "Eva"); await D.click("#af button[type=submit]");
  await D.waitForSelector("#lgo"); await D.click("#lgo");
  await inGame(D);
  await answer(D, 1);
  await D.waitForFunction(() => RIV.length === 2, null, { timeout: 8000 }).catch(async (e) => { console.log(await ev(D, () => JSON.stringify({ riv: RIV, ph: CHS && CHS.phase, start: CHS && CHS.start, P: CHS && CHS.st.P.map((p) => [p.n, p.s, p.e, p.L.length]), me: CHS && CHS.me }))); throw e; });
  await D.shot("ghosts");
  await play(D, [0, 0, 0]);
  await D.waitForFunction(() => document.querySelectorAll("#ctab .ctr").length === 3, null, { timeout: 10000 }).catch(async (e) => { console.log(await ev(D, () => JSON.stringify({ ph: CHS && CHS.phase, html: (document.getElementById("ctab")||{}).outerHTML, card: card.innerHTML.slice(0, 600), P: CHS && CHS.st.P.map((p) => [p.n, p.s, p.e, p.L.length]) }))); throw e; });
  await A.waitForFunction(() => document.querySelectorAll("#ctab .ctr").length === 3, null, { timeout: 25000 });
  step("opakovaný vstup → tabulka; pozdější hráč proti 2 duchům; tabulka se obnoví u ostatních");

  /* ---------- odveta ---------- */
  await A.click("#cr"); await A.waitForSelector(".ccode");
  const code2 = (await A.textContent(".ccode")).trim(); assert.notEqual(code2, code);
  await C.click("#cr"); await C.waitForSelector(".ccode");
  assert.equal((await C.textContent(".ccode")).trim(), code2, "odveta = stejná nová výzva");
  step(`odveta ${code2}`);

  /* ---------- prošlý kód ---------- */
  skew = 8 * 864e5;
  const E = await device("E", { viewport: { width: 320, height: 640 }, locale: "cs-CZ" });
  await home(E, `${URL0}?kod=${code}`); await E.fill("#nk", "Jirka"); await E.click("#af button[type=submit]");
  await E.waitForFunction(() => document.querySelector(".aerr").textContent.length > 0);
  const exp = await E.textContent(".aerr"); await E.shot("expired");
  assert.equal(exp, await ev(E, () => tt("err.code.none")));
  skew = 0;
  step(`prošlý kód: „${exp}“`);

  assert.deepEqual(errs, [], "chyby v konzoli");
  console.log(`e2e OK (${((realNow() - t0) / 1000).toFixed(1)} s)`);
} catch (e) {
  console.error(e); if (errs.length) console.error("konzole:", errs); process.exitCode = 1;
} finally {
  await browser.close(); srv.close();
}
