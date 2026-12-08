// Střídání otázek „Vyšší, nebo nižší?“ a „Odhad“ přes mnoho her s reloadem. Spuštění: npm test
// Z src/data.js vyřízne blok „režimy: čísla, hodnocení a výběr“ (po značku „konec režimů“) a spouští ho nad
// skutečnými daty i nad upravenými/umělými daty. Paměť se po každé otázce uloží do falešného localStorage
// a každá hra (a občas i rozehraná hra) začíná jejím znovunačtením – jako po obnovení stránky.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const src = readFileSync(root + "src/data.js", "utf8");
const a0 = src.indexOf("/* ---------- režimy: čísla"), b0 = src.indexOf("/* ---------- konec režimů");
if (a0 < 0 || b0 < 0) throw new Error("V src/data.js chybí blok režimů");
const BLOCK = src.slice(a0, b0);
// slovníky a funkce jazyka (src/i18n.js) jdou před blok režimů jako ve hře; lang = jazyk hry (výchozí čeština)
const I18N_SRC = readFileSync(root + "src/i18n.js", "utf8");
const load = (win, lang = "cs") => new Function("window", "localStorage", "navigator", I18N_SRC + "\n" + BLOCK + `\nsetLang(${JSON.stringify(lang)});return{loadModes,saveModes,pickPair,pickEst,HLI,HLX,HLXK,ESTQ,HLD,setLang,L10N};`)(win);
const realData = () => { const w = {}; for (const f of ["data/higher-lower.js", "data/estimates.js"]) new Function("window", readFileSync(root + f, "utf8"))(w); return w; };

let fail = 0;
const check = (ok, msg) => { if (!ok) { fail++; console.log("✗ " + msg); } };
const fakeLS = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), m }; };
const mkRnd = (s) => () => ((s = (s * 16807) % 2147483647) / 2147483647);
const M = load(realData());

// otázka a dvojice podle obsahu (nezávisle na ID ze hry): text otázky + seřazené názvy
const qOf = (D, p) => p.q || D.L10N(D.HLD.V[p.v][0]);
const pairText = (D, p) => qOf(D, p) + " | " + p.side.map((x) => x.n).sort().join(" × ");
const itemText = (D, p, x) => qOf(D, p) + " | " + x.n;
const hlRun = () => ({ n: 0, items: new Set(), vc: {}, lastV: [] });
const estRun = () => ({ qs: new Set(), cats: [] });

// ---------- 1) stabilní ID: z obsahu, ne z pořadí – nová data ani přeskládání je nezmění ----------
{
  const ids = new Set(M.HLI.map((x) => x.id)); check(ids.size === M.HLI.length, "ID položek vyšší/nižší nejsou jedinečná");
  const keys = new Set(M.HLX.map((x) => x.key)); check(keys.size === M.HLX.length, "ID překvapení nejsou jedinečná");
  const eids = new Set(M.ESTQ.map((x) => x.id)); check(eids.size === M.ESTQ.length, "ID otázek odhadu nejsou jedinečná");
  check(M.HLI.every((x) => /^[0-9a-z]+$/.test(x.id)) && M.ESTQ.every((x) => /^[0-9a-z]+$/.test(x.id)), "ID mají být krátké hashe");
  // stejná otázka se stejnou položkou = stejné ID v běžných párech i v překvapeních
  const byText = new Map(M.HLI.map((x) => [M.L10N(M.HLD.V[x.v][0]) + "|" + x.n, x.id])); let shared = 0;
  for (const x of M.HLX) for (const y of [x.a, x.b]) { const id = byText.get(x.q + "|" + y.n); if (id) { shared++; check(id === y.id, `překvapení „${x.q}“ ${y.n}: jiné ID než stejná položka v běžných párech`); } }
  check(shared > 50, `překvapení sdílí ID s běžnými položkami jen ${shared}×`);
  // nová data na začátku polí + přeházené pořadí → ID původních položek, párů a otázek se nesmí změnit
  const w = realData(), H = w.KRILLION_HL;
  H.V.novy = ["Co je novější?", "let"];
  H.G = [{ f: 1, v: "obyv", c: "Nové", s: "test", i: [["Nové Město A", 12345], ["Nové Město B", 98765]] }, { f: 1, v: "novy", c: "Nové", s: "", i: [["A", 5], ["B", 50]] }, ...H.G.slice().reverse()];
  H.X = [["Co je novější?", "let", ["X", 1], ["Y", 9], "Zajímavost."], ...H.X.slice().reverse()];
  w.KRILLION_EST = [["Nové", "cs en de", "Úplně nová otázka?", 5, "kusů"], ...w.KRILLION_EST.slice().reverse()];
  const N = load(w), byOid = new Map(N.HLI.map((x) => [x.oid, x.id])), byQ = new Map(N.ESTQ.map((x) => [x.q, x.id])), xk = new Set(N.HLX.map((x) => x.key));
  check(M.HLI.every((x) => byOid.get(x.oid) === x.id), "ID položek se po přidání dat změnila");
  check(M.ESTQ.every((x) => byQ.get(x.q) === x.id), "ID otázek odhadu se po přidání dat změnila");
  check(M.HLX.every((x) => xk.has(x.key)), "ID překvapení se po přidání dat změnila");
}

// ---------- 2) vyšší/nižší: 50 her s reloadem ----------
// žádná dvojice (ani překvapení vs. běžný pár) se nezopakuje; překvapení až po vystřídání všech;
// položka se vrátí až po vystřídání většiny ostatních ze své skupiny (veličina + známost)
function playHL(D, ls, games, rnd, log) {
  for (let g = 1; g <= games; g++) {
    let ms = D.loadModes(ls); const run = hlRun(); const len = 6 + Math.floor(rnd() * 25);
    for (let i = 1; i <= len; i++) {
      run.n = i; const p = D.pickPair(ms, run, rnd); if (!p) { log.none++; break; }
      log.add(g, p); D.saveModes(ls, ms); // uloženo po každé otázce
      if (rnd() < 0.04) break; // zavřená karta uprostřed hry: rozehraná hra končí, další začne reloadem
    }
  }
}
function hlLog(D) {
  const group = new Map(); for (const x of D.HLI) group.set(D.L10N(D.HLD.V[x.v][0]) + " | " + x.n, x.v + "/" + x.f);
  const gsize = new Map(); for (const k of group.values()) gsize.set(k, (gsize.get(k) || 0) + 1);
  const L = { none: 0, q: 0, pairs: new Map(), pairRepeat: [], sx: new Map(), sxBad: [], uses: [], last: new Map(), restBad: [], itemCnt: new Map(), surprises: 0 };
  L.add = (g, p) => {
    L.q++; const k = pairText(D, p);
    if (L.pairs.has(k)) L.pairRepeat.push(`hra ${g}: ${k} (poprvé ve hře ${L.pairs.get(k)})`); else L.pairs.set(k, g);
    if (p.fact) {
      L.surprises++; const c = L.sx.get(k) || 0, min = L.sx.size < D.HLX.length ? 0 : Math.min(...L.sx.values());
      if (c > min) L.sxBad.push(`hra ${g}: překvapení ${k} podruhé dřív, než padla všechna`); L.sx.set(k, c + 1);
    }
    for (const x of p.side) {
      const it = itemText(D, p, x), gk = group.get(it); L.itemCnt.set(it, (L.itemCnt.get(it) || 0) + 1);
      if (gk && L.last.has(it)) { // kolik jiných položek skupiny padlo od minula
        const since = new Set(); for (let u = L.last.get(it) + 1; u < L.uses.length; u++) { const [o, og] = L.uses[u]; if (og === gk && o !== it) since.add(o); }
        const n = gsize.get(gk), need = Math.min(n - 1, Math.floor((n - 1) / 2) + 1);
        if (since.size < need) L.restBad.push(`hra ${g}: ${it} znovu po ${since.size} z ${n - 1} ostatních (potřeba ${need})`);
      }
      L.last.set(it, L.uses.length); L.uses.push([it, gk]);
    }
  };
  return L;
}
{
  const ls = fakeLS(), L = hlLog(M); playHL(M, ls, 50, mkRnd(11), L);
  check(!L.none, `vyšší/nižší: ${L.none}× se nenašel pár`);
  check(!L.pairRepeat.length, `vyšší/nižší: dvojice se zopakovala ${L.pairRepeat.length}×, např. ${L.pairRepeat.slice(0, 3).join(" · ")}`);
  check(!L.sxBad.length, "vyšší/nižší: " + L.sxBad[0]);
  check(!L.restBad.length, `vyšší/nižší: položka se vrátila dřív, než se vystřídala většina ostatních (${L.restBad.length}×): ${L.restBad.slice(0, 3).join(" · ")}`);
  const cnt = [...L.itemCnt.values()], max = Math.max(...cnt), slots = cnt.reduce((s, x) => s + x, 0);
  check(max <= 4, `vyšší/nižší: některá položka padla ${max}× za 50 her`);
  check(L.surprises > 40, `vyšší/nižší: málo překvapení (${L.surprises})`);
  const top = [...L.itemCnt].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k, c]) => `${k.split(" | ")[1]} ${c}×`).join(", ");
  console.log(`Vyšší/nižší: 50 her, ${L.q} otázek, ${L.pairs.size} různých dvojic, ${L.itemCnt.size} různých položek (${slots} použití), nejčastější: ${top}`);
  const raw = ls.getItem("krillion-rezimy1"); check(raw.length < 200000, `paměť je moc velká: ${raw.length} znaků`);
}

// ---------- 3) odhad: 50 her s reloadem, pak až za vyčerpání všech otázek ----------
function estLog(D) {
  const N = D.ESTQ.length, cnt = new Map(D.ESTQ.map((q) => [q.q, 0])), last = new Map();
  const L = { t: 0, bad: [], inRun: [], gap: [], firstRepeat: 0, cnt };
  L.add = (g, p, qs) => {
    const c = cnt.get(p.q), min = Math.min(...cnt.values());
    if (c > min) L.bad.push(`hra ${g}: „${p.q}“ podruhé, ale jiná otázka padla jen ${min}×`);
    if (c > 0 && !L.firstRepeat) L.firstRepeat = L.t + 1;
    if (last.has(p.q) && L.t - last.get(p.q) < N / 2) L.gap.push(`hra ${g}: „${p.q}“ znovu už po ${L.t - last.get(p.q)} otázkách`);
    if (qs.has(p.q)) L.inRun.push(`hra ${g}: „${p.q}“ dvakrát v ponoru`);
    qs.add(p.q); cnt.set(p.q, c + 1); last.set(p.q, L.t); L.t++;
  };
  return L;
}
function playEst(D, ls, games, rnd, L, g0 = 0) {
  for (let g = 1; g <= games; g++) {
    const ms = D.loadModes(ls), run = estRun(), qs = new Set();
    for (let i = 0; i < 10; i++) { const p = D.pickEst(ms, run, rnd); L.add(g0 + g, p, qs); D.saveModes(ls, ms); if (rnd() < 0.03) break; }
  }
}
{
  const ls = fakeLS(), L = estLog(M), N = M.ESTQ.length; playEst(M, ls, 50, mkRnd(5), L);
  check(!L.firstRepeat, `odhad: během 50 her se otázka zopakovala (otázka č. ${L.firstRepeat})`);
  // dál až za dvě kola: opakuje se až po vystřídání všech a pak nejdéle nepoužité
  playEst(M, ls, Math.ceil((2.3 * N) / 10), mkRnd(6), L, 50);
  check(L.firstRepeat === N + 1, `odhad: první opakování má přijít až po všech ${N} otázkách, přišlo u ${L.firstRepeat}`);
  check(!L.bad.length, "odhad: " + L.bad[0]);
  check(!L.gap.length, `odhad: po vyčerpání se má brát nejdéle nepoužitá (${L.gap.length}×): ${L.gap[0]}`);
  check(!L.inRun.length, "odhad: " + L.inRun[0]);
  const v = [...L.cnt.values()]; console.log(`Odhad: ${L.t} otázek, každá ${Math.min(...v)}–${Math.max(...v)}×, první opakování u ${L.firstRepeat}. otázky`);
}

// ---------- 4) nová data uprostřed: paměť dál sedí (žádné opakování po „nasazení“ nové verze) ----------
{
  const ls = fakeLS(), L = hlLog(M), E = estLog(M), rnd = mkRnd(21);
  playHL(M, ls, 20, rnd, L); playEst(M, ls, 20, rnd, E);
  const w = realData(), H = w.KRILLION_HL;
  H.G = [{ f: 1, v: "obyv", c: "Nové", s: "test", i: [["Testov", 1234], ["Testovice", 765432]] }, ...H.G.slice().reverse()];
  w.KRILLION_EST = [["Nové", "cs en de", "Kolik je testů?", 7, "testů"], ["Nové", "cs en de", "Kolik je dalších testů?", 70, "testů"], ...w.KRILLION_EST.slice(0, 100).reverse(), ...w.KRILLION_EST.slice(100)];
  const N = load(w), L2 = hlLog(N), E2 = estLog(N);
  for (const [k, g] of L.pairs) L2.pairs.set(k, g); for (const [k, c] of E.cnt) if (E2.cnt.has(k)) E2.cnt.set(k, c);
  playHL(N, ls, 30, rnd, L2); playEst(N, ls, 30, rnd, E2, 20);
  check(!L2.pairRepeat.length, `po přidání dat se dvojice zopakovala: ${L2.pairRepeat[0]}`);
  check(!E2.firstRepeat, `po přidání dat se otázka odhadu zopakovala (otázka č. ${E2.firstRepeat})`);
}

// ---------- 5) starý formát paměti (páry „veličina:název“, počty, otázky odhadu podle textu) se převede ----------
{
  const ls = fakeLS(), oldPairs = [], used = new Set();
  for (const [v, list] of [...new Set(M.HLI.map((x) => x.v))].map((v) => [v, M.HLI.filter((x) => x.v === v)])) for (let i = 0; i + 1 < Math.min(list.length, 10); i += 2) oldPairs.push(list[i].oid + "|" + list[i + 1].oid), used.add([list[i].n, list[i + 1].n].sort().join("×") + v);
  const sx = Object.fromEntries(M.HLX.slice(0, 100).map((x) => [x.ok, 1]));
  const oldQ = M.ESTQ.slice(0, 300).map((q) => q.qb), // starý formát: klíč = původní výchozí text otázky
    cnt = Object.fromEntries(oldQ.map((q) => [q, 1])), last = Object.fromEntries(oldQ.map((q, i) => [q, i + 1]));
  ls.setItem("krillion-rezimy1", JSON.stringify({ hl: { best: 900, runs: 4, pairs: oldPairs, it: { x: 2 }, sx }, est: { best: 3000, runs: 30, cnt, last, seq: 300 } }));
  const ms = M.loadModes(ls);
  check(ms.hl.best === 900 && ms.est.best === 3000 && !("pairs" in ms.hl) && !("cnt" in ms.est), "převod: rekordy zůstanou, staré klíče zmizí");
  const expPl = new Set([...oldPairs.map((k) => k.split("|").map((o) => M.HLI.find((x) => x.oid === o).id).sort().join(".")), ...M.HLX.slice(0, 100).map((x) => x.key)]).size;
  check(Object.keys(ms.hl.pl).length === expPl && Object.keys(ms.est.ql).length === 300, `převod: páry ${Object.keys(ms.hl.pl).length}, otázky ${Object.keys(ms.est.ql).length}`);
  let rep = null, xrep = null; const run = hlRun(), rnd = mkRnd(3), oldX = new Set(M.HLX.slice(0, 100).map((x) => x.key));
  for (let g = 0; g < 15; g++) { const r = hlRun(); for (let i = 1; i <= 15; i++) { r.n = i; const p = M.pickPair(ms, r, rnd); if (p.fact) { if (oldX.has(p.v.slice(2))) xrep = xrep || p.q; } else if (used.has(p.side.map((x) => x.n).sort().join("×") + p.v)) rep = rep || pairText(M, p); } }
  check(!rep, "převod: starý použitý pár padl znovu: " + rep); check(!xrep, "převod: staré překvapení padlo znovu: " + xrep);
  const seen = new Set(oldQ); let erep = null; for (let g = 0; g < 50; g++) { const r = estRun(); for (let i = 0; i < 10; i++) { const p = M.pickEst(ms, r, rnd); if (seen.has(p.qb)) erep = erep || p.q; } }
  check(!erep, "převod: stará otázka odhadu padla znovu dřív než nové: " + erep); void run;
}

// ---------- 6) vyčerpání všech dvojic: pak přísně nejdéle nepoužitá, žádné mazání paměti ani náhoda ----------
{
  const w = { KRILLION_HL: { V: { t: ["Čeho je víc?", ""] }, G: [{ f: 1, v: "t", c: "Test", s: "", i: [["A", 1], ["B", 3], ["C", 9], ["D", 27], ["E", 81], ["F", 243]] }], X: [] }, KRILLION_EST: [] };
  const T = load(w), ls = fakeLS(), rnd = mkRnd(9), lastUse = new Map(); let t = 0, firstRepeat = 0, notLRU = null;
  for (let g = 1; g <= 40; g++) {
    const ms = T.loadModes(ls), run = hlRun();
    for (let i = 1; i <= (g <= 20 ? 1 : 3); i++) { // nejdřív ponory po jedné otázce (čisté vyčerpání), pak po třech
      // dovolené páry = bez položek, které už v ponoru padly; vybraný musí být ze všech nejdéle nepoužitý
      const free = T.HLI.filter((x) => !run.items.has(x.id)), allowed = [];
      for (let a = 0; a < free.length; a++) for (let b = a + 1; b < free.length; b++) allowed.push([free[a].n, free[b].n].sort().join("×"));
      run.n = i; const p = T.pickPair(ms, run, rnd), k = p.side.map((x) => x.n).sort().join("×");
      const age = (x) => (lastUse.has(x) ? lastUse.get(x) : -1), min = Math.min(...allowed.map(age));
      if (age(k) > min) notLRU = notLRU || `otázka ${t + 1}: ${k} (naposledy ${age(k)}), ale ${allowed.find((x) => age(x) === min)} naposledy ${min}`;
      if (lastUse.has(k) && !firstRepeat) firstRepeat = t + 1;
      lastUse.set(k, t++); T.saveModes(ls, ms);
    }
  }
  check(firstRepeat === 16, `malá data: dvojice se zopakovala dřív, než padlo všech 15 (u ${firstRepeat}. otázky)`);
  check(!notLRU, "malá data: po vyčerpání se nebere nejdéle nepoužitá dvojice: " + notLRU);
}

// ---------- 7) jazyky: stejná ID ve všech jazycích, paměť i rekordy přežijí přepnutí jazyka ----------
{
  const D = { cs: load(realData(), "cs"), en: load(realData(), "en"), de: load(realData(), "de") };
  for (const l of ["en", "de"]) {
    const byOid = new Map(D.cs.HLI.map((x) => [x.oid, x.id])); let shared = 0, diff = 0;
    for (const x of D[l].HLI) if (byOid.has(x.oid)) { shared++; if (byOid.get(x.oid) !== x.id) diff++; }
    check(shared > 2000 && !diff, `${l}: ${shared} společných položek, ${diff} má jiné ID než česky`);
    const cq = new Set(D.cs.ESTQ.map((x) => x.id)); const sq = D[l].ESTQ.filter((x) => cq.has(x.id)).length;
    check(sq > 1400, `${l}: jen ${sq} otázek odhadu má stejné ID jako česky`);
    const ck = new Set(D.cs.HLXK); check(D[l].HLX.filter((x) => ck.has(x.key)).length > 190, `${l}: překvapení nemají stejná ID jako česky`);
    check(D[l].HLI.every((x) => x.L.has(l)) && D[l].ESTQ.every((x) => x.L.has(l)), `${l}: obsah z jiného jazyka`);
  }
  // hraje se střídavě česky, anglicky a německy nad jedním uložením (jako po přepnutí jazyka v nastavení)
  const ls = fakeLS(), rnd = mkRnd(77); const pairs = new Map(), qs = new Map(); let rep = null, erep = null;
  const ms0 = D.cs.loadModes(ls); ms0.hl.best = 4321; ms0.est.best = 8765; D.cs.saveModes(ls, ms0);
  for (let g = 1; g <= 45; g++) {
    const L = ["cs", "en", "de"][g % 3], M2 = D[L]; const ms = M2.loadModes(ls);
    const run = hlRun();
    for (let i = 1; i <= 15; i++) {
      run.n = i; const p = M2.pickPair(ms, run, rnd); if (!p) break;
      const k = p.side.map((x) => x.id).sort().join("."); if (pairs.has(k)) rep = rep || `hra ${g} (${L}): dvojice z hry ${pairs.get(k)} znovu`; pairs.set(k, g);
      M2.saveModes(ls, ms);
    }
    const er = estRun();
    for (let i = 0; i < 10; i++) { const p = M2.pickEst(ms, er, rnd); if (qs.has(p.id)) erep = erep || `hra ${g} (${L}): otázka odhadu z hry ${qs.get(p.id)} znovu`; qs.set(p.id, g); M2.saveModes(ls, ms); }
  }
  check(!rep, "jazyky – vyšší/nižší: " + rep); check(!erep, "jazyky – odhad: " + erep);
  const ms1 = D.de.loadModes(ls); check(ms1.hl.best === 4321 && ms1.est.best === 8765, "rekordy se po přepnutí jazyka ztratily");
  // jeden běžící modul: setLang přepne obsah na místě (bez reloadu) a paměť zůstane
  const one = load(realData(), "cs"), n0 = one.ESTQ.length; one.setLang("de");
  check(one.ESTQ.length !== n0 && one.ESTQ.every((x) => x.L.has("de")), "setLang nepřepnul obsah bez reloadu");
  one.setLang("cs"); check(one.ESTQ.length === n0, "návrat do češtiny nevrátil obsah");
  console.log(`Jazyky: 45 her střídavě cs/en/de, ${pairs.size} dvojic a ${qs.size} otázek odhadu bez opakování`);
}

console.log(fail ? `\n${fail} testů střídání selhalo` : "Testy střídání otázek prošly");
process.exit(fail ? 1 : 0);
