// Testy výzvy (src/vyzva.js, blok „výzva: otázky a přehrávání průběhu“): stejné otázky ve stejném pořadí pro všechny hráče
// podle seedu výzvy, nezávisle na historii hráče, bez zápisu do paměti, jen z obsahu jazyka výzvy; přehrávání duchů
// (stav soupeře v čase) a pořadí v tabulce. A sloučení dat účtu (src/slouceni.js) přes dvě zařízení. Spuštění: npm test
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const window = {};
for (const f of ["data/higher-lower.js", "data/estimates.js"]) new Function("window", readFileSync(root + f, "utf8"))(window);
const cut = (f, a, b) => { const s = readFileSync(root + f, "utf8"), i = s.indexOf(a), j = s.indexOf(b); if (i < 0 || j < 0) throw new Error(`V ${f} chybí značky bloku`); return s.slice(i, j); };
const SRC = readFileSync(root + "src/i18n.js", "utf8") + "\n" + cut("src/data.js", "/* ---------- režimy: čísla", "/* ---------- konec režimů")
  + "\n" + readFileSync(root + "src/slouceni.js", "utf8") + "\n" + cut("src/vyzva.js", "/* ---------- výzva: otázky", "/* ---------- konec logiky výzvy");
const M = new Function("window", "localStorage", "navigator", SRC + "\nreturn{loadModes,saveModes,pickPair,pickEst,chPickHL,chPickEst,chRun,chAt,chRank,setLang,SYNC,hlLvl};")(window);

let fail = 0;
const check = (ok, msg) => { if (!ok) { fail++; console.log("✗ " + msg); } };
const fakeLS = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) }; };
let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const hlRun = (ch) => ({ mode: "hl", n: 0, items: new Set(), vc: {}, lastV: [], ch });
const estRun = (ch) => ({ mode: "est", n: 0, qs: new Set(), cats: [], ch });
const key = (p) => p.side.map((x) => x.id).join("-");
// hra vyšší/nižší: n otázek (bez výzvy z paměti hráče, ve výzvě přes chPickHL); vrací seznam otázek (ID levé a pravé položky)
function playHL(ms, ch, n) { const run = hlRun(ch), log = []; for (let i = 0; i < n; i++) { run.n++; const p = ch ? M.chPickHL(run) : M.pickPair(ms, run, rnd); if (!p) break; log.push(key(p)); } return log; }
function playEst(ms, ch, n = 10) { const run = estRun(ch), log = []; for (let i = 0; i < n; i++) { run.n++; const q = ch ? M.chPickEst(run) : M.pickEst(ms, run, rnd); log.push(q.id); } return log; }

// 1) stejné otázky ve stejném pořadí pro všechny, nezávisle na historii, bez zápisu do paměti; všechny jazyky
for (const l of ["cs", "en", "de"]) {
  M.setLang(l);
  const c = { m: "hl", s: 123456789 }, ce = { m: "est", s: 987 };
  const msA = M.loadModes(fakeLS()), msB = M.loadModes(fakeLS());
  for (let g = 0; g < 10; g++) playHL(msB, null, 30); // hráč B má dlouhou historii
  for (let g = 0; g < 8; g++) playEst(msB, null);
  const snapB = JSON.stringify(msB);
  const a = playHL(msA, M.chRun(c, "hl"), 40), b = playHL(msB, M.chRun(c, "hl"), 40), b2 = playHL(msB, M.chRun(c, "hl"), 25);
  check(a.length === 40 && a.join() === b.join(), `${l}: všichni hráči mají stejné otázky ve stejném pořadí`);
  check(b2.join() === b.slice(0, 25).join(), `${l}: kdo vypadne dřív, měl stejný začátek`);
  check(new Set(a.flatMap((t) => t.split("-"))).size === 80, `${l}: ve výzvě se žádná položka neopakuje`);
  const other = playHL(msA, M.chRun({ m: "hl", s: 123456790 }, "hl"), 40);
  check(other.join() !== a.join(), `${l}: jiný seed = jiné otázky`);
  const eA = playEst(msA, M.chRun(ce, "est")), eB = playEst(msB, M.chRun(ce, "est"));
  check(eA.join() === eB.join() && new Set(eA).size === 10, `${l}: odhad – stejných 10 otázek ve stejném pořadí`);
  check(JSON.stringify(msB) === snapB, `${l}: výzva se nezapíše do paměti proti opakování`);
  check(M.chRun(c, "est") === null && M.chRun(null, "hl") === null && M.chRun({ m: "hl" }, "hl") === null, `${l}: výzva jiného režimu nebo bez seedu se nepoužije`);
  // překvapení i těžší otázky přijdou i ve výzvě (stejný výběr jako běžná hra, jen se seedem)
  const run = hlRun(M.chRun(c, "hl")); let x = 0, top = 0;
  for (let i = 0; i < 40; i++) { run.n++; const p = M.chPickHL(run); if (String(p.v).startsWith("x:")) x++; top = Math.max(top, p.lvl); }
  check(x >= 3 && top >= 3, `${l}: výzva má překvapení (${x}) a roste obtížnost (${top})`);
}
// otázky výzvy jen z obsahu jazyka výzvy
{
  M.setLang("en"); const run = hlRun(M.chRun({ m: "hl", s: 5 }, "hl")); let bad = 0, n = 0;
  for (let i = 0; i < 60; i++) { run.n++; const p = M.chPickHL(run); if (!p) break; n++; for (const x of [p.a, p.b]) if (x.L && !x.L.has("en")) bad++; }
  check(n === 60 && bad === 0, `en: výzva vybírá jen anglický obsah (${n} otázek, ${bad} položek mimo angličtinu)`);
  M.setLang("cs");
}

// 2) přehrávání duchů: stav soupeře v čase od mého začátku, stavy hraje / venku / dohráno / odešel
{
  const L = [[1, 100, 3, 3000], [0, 100, 2, 8000], [1, 250, 2, 12000], [0, 250, 1, 15000], [0, 250, 0, 21000]];
  const p = { s: 1, e: 1, L, up: 0 }, now = 1e9;
  check(M.chAt(p, 0, "hl", now).d === 0 && M.chAt(p, 0, "hl", now).st === "play", "duch na začátku: 0 m, hraje");
  check(M.chAt(p, 3000, "hl", now).d === 100 && M.chAt(p, 11999, "hl", now).o === 2, "duch v čase: hloubka a životy podle průběhu");
  check(M.chAt(p, 14000, "hl", now).d === 250 && M.chAt(p, 14000, "hl", now).st === "play", "duch pořád hraje, dokud nedojde na konec průběhu");
  check(M.chAt(p, 21000, "hl", now).st === "out", "duch dohrál: došel kyslík");
  check(M.chAt({ s: 1, e: 1, L: [[1, 900, 0, 5000]], up: 0 }, 9e9, "est", now).st === "done", "odhad: dohráno");
  check(M.chAt({ s: 1, e: 0, L, up: now - 5000 }, 9e9, "hl", now).st === "play", "živý hráč bez nových odpovědí chvíli: hraje");
  check(M.chAt({ s: 1, e: 0, L, up: now - 200000 }, 9e9, "hl", now).st === "left", "hráč bez odpovědi přes 2 minuty: odešel");
  check(M.chAt({ s: 0, e: 0, L: [], up: now }, 1e5, "hl", now).st === "wait", "hráč v lobby: čeká");
  const R = M.chRank([{ id: "a", s: 1, d: 300, t: 9000, j: 1 }, { id: "b", s: 1, d: 300, t: 5000, j: 2 }, { id: "c", s: 0, d: 0, j: 0 }, { id: "d", s: 1, d: 800, t: 1, j: 3 }]);
  check(R.map((x) => x.id).join() === "d,b,a,c", "pořadí: hloubka, při shodě dřívější čas, nehrající na konci");
}

// 3) účet na dvou zařízeních (dva různé localStorage): sloučení bez ztrát (src/slouceni.js)
{
  const S = M.SYNC;
  const lsA = fakeLS(), lsB = fakeLS(), msA = M.loadModes(lsA), msB = M.loadModes(lsB);
  for (let g = 0; g < 4; g++) { playHL(msA, null, 20); msA.hl.runs++; msA.hl.scores.push(1000 + g); msA.hl.st = (msA.hl.st || []).concat(1000 + g); }
  for (let g = 0; g < 2; g++) { playHL(msB, null, 15); msB.hl.runs++; msB.hl.scores.push(500 + g); msB.hl.st = (msB.hl.st || []).concat(2000 + g); }
  // otázky odhadu odehrané na obou zařízeních (nezávislá zařízení si můžou náhodou vylosovat stejnou otázku)
  const estIds = new Set([...playEst(msA, null), ...playEst(msB, null), ...playEst(msB, null)]); msA.est.runs++; msB.est.runs += 2;
  msA.hl.best = 4200; msB.hl.best = 1300; msB.est.best = 6100;
  // zařízení A se přihlásí jako první (účet je prázdný), pak B (jeho historie navazuje za historii účtu)
  let server = S.merge({}, S.fromLocal(msA, "devAAAAAAAA", { lang: "cs", langT: 5 }));
  S.toLocal(msA, server);
  const remote = S.clean(server), localB = S.shift(S.fromLocal(msB, "devBBBBBBBB", { lang: "de", langT: 9 }), { hl: remote.hl.seq, est: remote.est.seq });
  const merged = S.merge(localB, remote); server = S.merge(server, merged); S.toLocal(msB, merged);
  // A si stáhne účet
  S.toLocal(msA, S.merge(S.fromLocal(msA, "devAAAAAAAA"), server));
  for (const [n, ms] of [["A", msA], ["B", msB]]) {
    check(ms.hl.best === 4200 && ms.est.best === 6100, `zařízení ${n}: rekordy = maximum`);
    check(ms.hl.runs === 6 && ms.est.runs === 3, `zařízení ${n}: počty her se sečtou (${ms.hl.runs}, ${ms.est.runs})`);
    check(ms.hl.scores.join() === "1000,1001,1002,1003,500,501", `zařízení ${n}: výsledky her sjednocené podle času (${ms.hl.scores})`);
    check(S.clean(server).lang === "de" && S.clean(server).langT === 9, "jazyk: naposledy změněný");
  }
  const idsA = Object.keys(M.loadModes(lsA).hl.il), all = new Set([...Object.keys(msA.hl.il)]);
  check(idsA.every((k) => all.has(k)) && Object.keys(msB.hl.il).every((k) => all.has(k)) && Object.keys(msA.hl.il).length === Object.keys(msB.hl.il).length, "historie otázek = sjednocení na obou zařízeních");
  for (const ms of [msA, msB]) { const ql = Object.keys(ms.est.ql); check(ql.length === estIds.size && ql.every((k) => estIds.has(k)), `historie odhadu ze tří her = sjednocení odehraných otázek (${ql.length} z ${estIds.size})`); }
  // po sloučení se otázky dál nestřídají naslepo: nová hra na B nevybere pár, který padl na A
  const usedA = new Set(Object.keys(msA.hl.pl)), newB = []; const run = hlRun(null);
  for (let i = 0; i < 20; i++) { run.n++; const p = M.pickPair(msB, run, rnd); newB.push([p.a.id, p.b.id].sort().join(".")); }
  check(newB.every((k) => !usedA.has(k)), "po sloučení se neopakují páry z druhého zařízení");
  // opakované sloučení stejných dat nic nezmění (idempotence) a delta obsahuje jen nové otázky
  const once = S.merge(server, server);
  check(JSON.stringify(once) === JSON.stringify(S.merge(once, server)), "sloučení je idempotentní");
  const d = S.delta(S.fromLocal(msB, "devBBBBBBBB"), { hl: msB.hl.seq - 5, est: msB.est.seq });
  check(Object.keys(d.est.ql).length === 0 && Object.keys(d.hl.il).length > 0 && Object.keys(d.hl.il).length <= 10, "delta: jen otázky od posledního odeslání");
  M.saveModes(lsB, msB); const re = M.loadModes(lsB);
  check(re.hl.runs === 6 && re.hl.rb.devBBBBBBBB === 2 && re.hl.st.length === 6, "sloučená data přežijí reload");
}

console.log(fail ? `${fail} chyb výzvy` : "Testy výzvy prošly (stejné otázky ve všech jazycích, paměť beze změny, duchové, sloučení dat účtu)");
process.exit(fail ? 1 : 0);
