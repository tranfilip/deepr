// Testy výzvy (src/vyzva.js): odkaz tam a zpět, poškozené odkazy, stejné otázky ve stejném pořadí
// nezávisle na historii hráče, nic se nezapíše do paměti, ve všech jazycích. Spuštění: npm test
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const window = {};
for (const f of ["data/higher-lower.js", "data/estimates.js"]) new Function("window", readFileSync(root + f, "utf8"))(window);
const cut = (f, a, b) => { const s = readFileSync(root + f, "utf8"), i = s.indexOf(a), j = s.indexOf(b); if (i < 0 || j < 0) throw new Error(`V ${f} chybí značky bloku`); return s.slice(i, j); };
const SRC = readFileSync(root + "src/i18n.js", "utf8") + "\n" + cut("src/data.js", "/* ---------- režimy: čísla", "/* ---------- konec režimů")
  + "\n" + cut("src/vyzva.js", "/* ---------- výzva: odkaz", "/* ---------- konec logiky výzvy");
const M = new Function("window", "localStorage", "navigator", SRC + "\nreturn{loadModes,pickPair,pickEst,chQuery,chParse,chPickHL,chPickEst,chTokHL,chTokEst,chRun,chNick,setLang,HLX};")(window);

let fail = 0;
const check = (ok, msg) => { if (!ok) { fail++; console.log("✗ " + msg); } };
const fakeLS = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) }; };
let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const hlRun = (ch) => ({ mode: "hl", n: 0, items: new Set(), vc: {}, lastV: [], ch, log: [] });
const estRun = (ch) => ({ mode: "est", n: 0, qs: new Set(), cats: [], ch, log: [] });
// hra vyšší/nižší: n otázek (vyzyvatel normálně z paměti, výzva přes chPickHL)
function playHL(ms, ch, n) { const run = hlRun(ch); for (let i = 0; i < n; i++) { run.n++; const p = ch ? M.chPickHL(run) : M.pickPair(ms, run, rnd); if (!p) break; run.log.push(M.chTokHL(p)); } return run.log; }
function playEst(ms, ch, n = 10) { const run = estRun(ch); for (let i = 0; i < n; i++) { run.n++; const q = ch ? M.chPickEst(run) : M.pickEst(ms, run, rnd); run.log.push(M.chTokEst(q)); } return run.log; }
const link = (o) => M.chParse("?" + M.chQuery(o));

// 1) odkaz tam a zpět, přezdívka, poškozené odkazy
{
  const o = { m: "hl", l: "cs", s: 4294967295, p: 4200, n: "  Filip​  Novák ", q: ["0AAAAABBBBB", "1CCCCCDDDDD"] };
  const c = link(o);
  check(c && !c.bad && c.m === "hl" && c.l === "cs" && c.s === 4294967295 && c.p === 4200 && c.n === "Filip Novák" && c.q.join() === o.q.join(), "odkaz tam a zpět: " + JSON.stringify(c));
  check(M.chParse("") === null && M.chParse("?fps") === null, "adresa bez výzvy = žádná výzva");
  check(M.chNick("a".repeat(50)).length === 20 && M.chNick("😀".repeat(30)) === "😀".repeat(20) && M.chNick("<b>\n</b>") === "<b> </b>", "přezdívka: délka, emoji a řídicí znaky");
  const q = M.chQuery(o), bad = [
    q.replace("p=4200", "p=9200"), q.replace("l=cs", "l=sk"), q.replace("m=hl", "m=sn"), q.replace(/&k=[^&]*/, ""), q.slice(0, -3),
    q.replace(/q=[^&]*/, "q=0AAAAABBBB"), q.replace(/q=[^&]*/, "q=2AAAAABBBBB"), q.replace("vz=1", "vz=2"), q.replace(/s=[^&]*/, "s=zzzzzzzz"),
    q.replace(/n=[^&]*/, "n=Pepa"), "vz=1", "vz=1&m=hl&l=cs&s=1&p=-5&q=&k=x", "vz=1&m=%E0%A4%A&l=cs",
  ];
  for (const b of bad) { const r = M.chParse("?" + b); check(r && r.bad === true, "poškozený odkaz musí být neplatný: " + b); }
  const est = link({ m: "est", l: "de", s: 1, p: 0, n: "", q: Array(10).fill("AbC-_") });
  check(est && !est.bad && est.q.length === 10 && est.n === "", "odhad bez přezdívky");
  check(link({ m: "est", l: "de", s: 1, p: 0, n: "", q: Array(11).fill("AbC-_") }).bad, "odhad s víc než 10 otázkami je neplatný");
}

// 2) stejné otázky ve stejném pořadí, nezávisle na historii, bez zápisu do paměti; všechny jazyky
for (const l of ["cs", "en", "de"]) {
  M.setLang(l);
  // vyzyvatel s nějakou historií (pár her předtím)
  const lsA = fakeLS(), msA = M.loadModes(lsA); for (let g = 0; g < 5; g++) playHL(msA, null, 25);
  for (let g = 0; g < 3; g++) playEst(msA, null);
  const logA = playHL(msA, null, 18), estA = playEst(msA, null);
  const c = link({ m: "hl", l, s: 123456789, p: 2500, n: "Filip", q: logA }), ce = link({ m: "est", l, s: 987, p: 4000, n: "", q: estA });
  check(c && !c.bad && ce && !ce.bad, `${l}: odkaz výzvy je platný`);
  // dva různí kamarádi: jeden nový, druhý s dlouhou historií; oba vydrží déle než vyzyvatel
  const msB = M.loadModes(fakeLS()), msC = M.loadModes(fakeLS()); for (let g = 0; g < 10; g++) playHL(msC, null, 30);
  for (let g = 0; g < 8; g++) playEst(msC, null);
  const snapC = JSON.stringify(msC);
  const logB = playHL(msB, M.chRun(c, "hl"), 40), logC = playHL(msC, M.chRun(c, "hl"), 40);
  check(logB.slice(0, logA.length).join() === logA.join(), `${l}: kamarád hraje stejné otázky ve stejném pořadí jako vyzyvatel`);
  check(logB.length === 40 && logB.join() === logC.join(), `${l}: pokračování výzvy je stejné bez ohledu na historii hráče`);
  check(new Set(logB.flatMap((t) => [t.slice(1, 6), t.slice(6)])).size === 80, `${l}: ve výzvě se žádná položka neopakuje`);
  const eB = playEst(msB, M.chRun(ce, "est")), eC = playEst(msC, M.chRun(ce, "est"));
  check(eB.join() === estA.join() && eC.join() === estA.join(), `${l}: odhad – stejné otázky ve stejném pořadí`);
  check(JSON.stringify(msC) === snapC, `${l}: výzva se nezapíše do paměti proti opakování`);
  // odveta: odkaz z kamarádovy hry (jeho otázky + stejný seed) → vyzyvatel dostane přesně jeho otázky
  const re = link({ m: "hl", l, s: c.s, p: 3100, n: "", q: logB });
  check(playHL(msA, M.chRun(re, "hl"), 45).slice(0, 40).join() === logB.join(), `${l}: odveta má stejné otázky`);
  // jen ze seedu (otázky v odkazu nejdou najít – např. po změně dat): pořád deterministické
  const s1 = link({ m: "hl", l, s: 42, p: 100, n: "", q: ["0zzzzzzzzzz"] });
  check(playHL(msB, M.chRun(s1, "hl"), 20).join() === playHL(msC, M.chRun(s1, "hl"), 20).join(), `${l}: neznámé otázky v odkazu → výběr ze seedu, stejný pro všechny`);
  check(M.chRun(c, "est") === null && M.chRun({ bad: true }, "hl") === null, `${l}: výzva jiného režimu se nepoužije`);
}
// otázky výzvy jen z obsahu jazyka výzvy: i když odkaz obsahuje české reálie (jen cs), v anglické hře se nahradí anglickými
{
  M.setLang("cs"); const logCs = playHL(M.loadModes(fakeLS()), null, 60);
  M.setLang("en"); const c = link({ m: "hl", l: "en", s: 5, p: 0, n: "", q: logCs }), run = hlRun(M.chRun(c, "hl")); let bad = 0, n = 0;
  for (let i = 0; i < 60; i++) { run.n++; const p = M.chPickHL(run); if (!p) break; n++; for (const x of [p.a, p.b]) if (x.L && !x.L.has("en")) bad++; }
  check(n === 60 && bad === 0, `en: výzva vybírá jen anglický obsah (${n} otázek, ${bad} položek mimo angličtinu)`);
}

console.log(fail ? `${fail} chyb výzvy` : "Testy výzvy prošly (odkaz, poškozené odkazy, stejné otázky ve všech jazycích, paměť beze změny)");
process.exit(fail ? 1 : 0);
