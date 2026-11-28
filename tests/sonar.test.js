// Testy režimu Sonar: rozpoznávání tipů, body, ping sonaru, nabídka otázek a výběr věcí bez opakování (desítky her s reloadem).
// Z src/rozpoznavani.js vyřízne blok rozpoznávání (od `const norm=` po „konec rozpoznávání“) a ze src/data.js bloky
// „režimy“ a „sonar“, takže testuje přesně ten kód, který běží ve hře. Spuštění: npm test
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const window = {};
for (const f of ["data/higher-lower.js", "data/estimates.js", "data/sonar.js"]) new Function("window", readFileSync(root + f, "utf8"))(window);
const src = ["src/rozpoznavani.js", "src/data.js"].map((f) => readFileSync(root + f, "utf8")).join("\n");
const cut = (a, b) => { const i = src.indexOf(a), j = src.indexOf(b); if (i < 0 || j < 0) throw new Error(`Ve zdrojích chybí značka ${i < 0 ? a : b}`); return src.slice(i, j); };
const code = cut("const norm=", "/* ---------- konec rozpoznávání") + cut("/* ---------- režimy: čísla", "/* ---------- konec režimů") + cut("/* ---------- sonar:", "/* ---------- konec sonaru");
const M = new Function("window", code + "\nreturn{norm,snMatch,SNI,SNQ,SNG,SNS,SN_N,SN_MAX,snPot,snLvlAt,snPool,snVisible,snExact,snHint,pickSonar,loadModes,saveModes};")(window);

let fail = 0;
const check = (ok, msg) => { if (!ok) { fail++; console.log("✗ " + msg); } };
const fakeLS = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) }; };
let seed = 5; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const byName = (n) => { const x = M.SNI.find((i) => i.n === n); if (!x) throw new Error("V datech chybí " + n); return x; };
const secs = Object.keys(M.SNS);

// 1) rozpoznávání tipů
{
  const all = M.snExact(M.SNI);
  const ok = (n, g, exp = true) => check(M.snMatch(byName(n), g, all) === exp, `${n} ← „${g}“ má být ${exp ? "uznáno" : "neuznáno"}`);
  for (const [n, g] of [["Pes", "pes"], ["Pes", "PES"], ["Pes", "je to pes"], ["Pes", "  Pejsek "], ["Kůň", "kun"], ["Žirafa", "zirafa"], ["Krokodýl", "krokodil"], ["Velryba", "velriba"],
    ["Tučňák", "tucnak"], ["Hamburger", "hamburgr"], ["Mikrovlnka", "mikrovlnná trouba"], ["Mikrovlnka", "mikrovlnou troubu"], ["Rychlovarná konvice", "konvice"], ["Zubní kartáček", "kartacek"],
    ["Zubní kartáček", "kartáček na zuby"], ["Moře", "more"], ["Sýr", "syr"], ["Mrakodrap", "mrakodrapy"], ["Basketbalový koš", "basketbalovy kos"], ["Tenisová raketa", "tenisova raketa"],
    ["Lékař", "doktor"], ["Policista", "policajt"], ["Zdravotní sestra", "sestřička"], ["Telefon", "mobil"], ["Řidič autobusu", "ridic autobusu"], ["Pitahaya", "dračí ovoce"], ["Granátové jablko", "granatove jablko"],
    ["Formule", "formule 1"], ["Elektrokoloběžka", "elektrokolobezka"], ["Hrnek", "hrníček"], ["Hasič", "myslím že hasič"]]) ok(n, g);
  // přesný název jiné věci je vždy špatně, i když se podobá
  for (const [n, g] of [["Kočár", "kočka"], ["Kočka", "kočár"], ["Hrnek", "hrnec"], ["Hrnec", "hrnek"], ["Lama", "lampa"], ["Lampa", "lama"], ["Auto", "autobus"], ["Autobus", "auto"], ["Kolo", "koloběžka"],
    ["Koloběžka", "kolo"], ["Vlak", "vlk"], ["Vlk", "vlak"], ["Lev", "les"], ["Les", "lev"], ["Hora", "hrad"], ["Pes", "kočka"], ["Pes", ""], ["Pes", "je to"], ["Bowlingová koule", "koule"], ["Míč", "ragbyový míč"],
    ["Sanitka", "auto"], ["Taxi", "auto"], ["Lékař", "zdravotní sestra"], ["Lyže", "lyžařské hůlky"], ["Elektrokoloběžka", "koloběžka"], ["Plavčík", "plavky"]]) ok(n, g, false);
  // každá varianta každé věci platí a žádná věc neuzná přesný název jiné věci (kromě společné varianty, např. „raketa“)
  let pairs = 0;
  for (const it of M.SNI) {
    for (const v of it.vars) check(M.snMatch(it, v, all) && M.snMatch(it, v.toUpperCase(), all), `${it.n}: varianta „${v}“ musí platit`);
    for (const o of M.SNI) for (const v of o.vars) {
      if (o === it || it.keys.includes(M.norm(v))) continue;
      pairs++; check(!M.snMatch(it, v, all), `${it.n} nesmí uznat „${v}“ (${o.n})`);
    }
  }
  console.log(`Rozpoznávání: ${M.SNI.length} věcí, ${M.SNI.reduce((a, x) => a + x.vars.length, 0)} variant názvů, ${pairs} kontrol „název jiné věci neplatí“`);
}

// 2) body: maximum podle obtížnosti, otázka −5 %, špatný tip −10 %, ping −15 %, aspoň 10 %
{
  check(M.snPot(1, 0, 0, 0) === 500 && M.snPot(2, 0, 0, 0) === 750 && M.snPot(3, 0, 0, 0) === 1000, "maximum 500 / 750 / 1 000 m");
  check(M.snPot(2, 4, 0, 0) === 600 && M.snPot(3, 2, 1, 1) === 650 && M.snPot(1, 10, 0, 0) === 250, `výpočet: ${M.snPot(2, 4, 0, 0)}, ${M.snPot(3, 2, 1, 1)}, ${M.snPot(1, 10, 0, 0)}`);
  for (const l of [1, 2, 3]) {
    check(M.snPot(l, 0, 0, 1) < M.snPot(l, 1, 0, 0), "ping musí stát víc než otázka");
    check(M.snPot(l, 0, 1, 0) < M.snPot(l, 1, 0, 0), "špatný tip musí stát víc než otázka");
    check(M.snPot(l, 60, 2, 1) === Math.round(M.SN_MAX[l] / 100) * 10, "uhodnutá věc dá aspoň 10 % maxima");
    let prev = Infinity; for (let q = 0; q <= 25; q++) { const v = M.snPot(l, q, 0, 0); check(v <= prev && v % 10 === 0, `body musí s otázkami klesat po 10 m (${q} otázek → ${v})`); prev = v; }
  }
  check(M.snLvlAt(1) === 1 && M.snLvlAt(3) === 1 && M.snLvlAt(4) === 2 && M.snLvlAt(7) === 2 && M.snLvlAt(8) === 3 && M.snLvlAt(10) === 3, "Mix obtížnosti: 1–3 lehké, 4–7 střední, 8–10 těžké");
}

// 3) ping sonaru: první písmeno a počet písmen
{
  const a = M.snHint("Pes"), b = M.snHint("Zubní kartáček"), c = M.snHint("Formule"), d = M.snHint("Čaj");
  check(a.pat === "P _ _" && a.txt === "3 písmena", `ping „Pes“: ${a.pat} · ${a.txt}`);
  check(b.pat === "Z _ _ _ _   _ _ _ _ _ _ _ _" && b.txt === "2 slova · 5 + 8 písmen", `ping „Zubní kartáček“: ${b.pat} · ${b.txt}`);
  check(c.txt === "7 písmen" && d.pat === "Č _ _", `ping: ${c.txt}, ${d.pat}`);
}

// 4) nabídka otázek: v sekci jen otázky, které něco rozlišují; každé dvě věci jde rozlišit
{
  const out = [];
  for (const sec of [...secs, "mix"]) for (const lvl of [0, 1, 2, 3]) {
    const pool = M.snPool(sec, lvl), vis = M.snVisible(pool);
    check(pool.length >= (sec === "mix" ? 100 : lvl ? 13 : 40), `${sec}/${lvl}: jen ${pool.length} věcí`);
    for (const i of vis) check(new Set(pool.map((x) => x.a[i])).size > 1, `${sec}/${lvl}: otázka ${M.SNQ[i].id} v nabídce nic nerozlišuje`);
    const keys = new Set(pool.map((x) => vis.map((i) => x.a[i]).join("")));
    check(keys.size === pool.length, `${sec}/${lvl}: některé věci nejde otázkami z nabídky rozlišit`);
    if (!lvl) out.push(`${sec === "mix" ? "Mix" : M.SNS[sec]} ${vis.length}`);
    if (sec !== "mix" && !lvl) check(vis.length >= 10 && vis.length <= 32, `${M.SNS[sec]}: v nabídce ${vis.length} otázek`);
  }
  console.log("Otázek v nabídce: " + out.join(", ") + ` (celkem ${M.SNQ.length} v ${M.SNG.length} skupinách)`);
}

// 5) výběr věcí: v ponoru žádná dvakrát, mezi hrami (s reloadem) se věc zopakuje až po vystřídání všech v nabídce
{
  const games = (sec, lvl, G) => {
    const ls = fakeLS(), pool = M.snPool(sec, lvl), cnt = new Map(pool.map((x) => [x.id, 0])); let bad = null, inRun = null, mixLvl = { 1: [], 2: [], 3: [] }, sameSec = 0;
    for (let g = 1; g <= G; g++) {
      const ms = M.loadModes(ls); const run = { sec, lvl, pool, used: new Set(), secs: [], n: 0 }; const seen = new Set();
      for (let i = 1; i <= M.SN_N; i++) {
        run.n = i; const p = M.pickSonar(ms, run, rnd); const c = cnt.get(p.id), min = Math.min(...cnt.values());
        if (c > min) bad = bad || `hra ${g}: „${p.n}“ podruhé, ale jiná věc padla jen ${min}×`;
        if (seen.has(p.id)) inRun = inRun || `hra ${g}: „${p.n}“ dvakrát v jednom ponoru`;
        if (!pool.includes(p)) bad = bad || `„${p.n}“ není ve zvolené sekci/obtížnosti`;
        if (!lvl && g <= 4) mixLvl[M.snLvlAt(i)].push(p.l);
        seen.add(p.id); cnt.set(p.id, c + 1);
      }
      if (sec === "mix") for (let i = 2; i < run.secs.length; i++) if (run.secs[i] === run.secs[i - 1] && run.secs[i] === run.secs[i - 2]) sameSec++;
      M.saveModes(ls, ms);
    }
    const tag = `${sec}/${lvl}`;
    check(!bad, `${tag}: ${bad}`); check(!inRun, `${tag}: ${inRun}`);
    if (!lvl) for (const l of [1, 2, 3]) check(mixLvl[l].every((x) => x === l), `${tag}: v Mixu obtížnosti mají věci ${l === 1 ? "1–3" : l === 2 ? "4–7" : "8–10"} být ${l} (padlo ${mixLvl[l].join(",")})`);
    if (sec === "mix") check(sameSec === 0, `${tag}: v Mixu sekcí padla stejná sekce třikrát po sobě (${sameSec}×)`);
    const v = [...cnt.values()]; return `${tag} ${Math.min(...v)}–${Math.max(...v)}×`;
  };
  const rep = [];
  for (const sec of secs) for (const lvl of [0, 1, 2, 3]) rep.push(games(sec, lvl, 12));
  rep.push(games("mix", 0, 40), games("mix", 2, 20));
  // prvních 30 her v Mixu (300 věcí z 322): žádné opakování
  {
    const ls = fakeLS(), pool = M.snPool("mix", 0), seen = new Set(); let rep2 = null;
    for (let g = 1; g <= 32; g++) { const ms = M.loadModes(ls); const run = { sec: "mix", lvl: 0, pool, used: new Set(), secs: [], n: 0 };
      for (let i = 1; i <= M.SN_N; i++) { run.n = i; const p = M.pickSonar(ms, run, rnd); if (seen.has(p.id)) rep2 = rep2 || `hra ${g}: „${p.n}“ se zopakovala`; seen.add(p.id); }
      M.saveModes(ls, ms); }
    check(!rep2, "Mix: v prvních 32 hrách se žádná věc nesmí zopakovat – " + rep2);
  }
  console.log("Výběr věcí (počet použití každé věci): " + rep.filter((x, i) => i % 4 === 0 || i >= rep.length - 2).join(", "));
}

// 6) paměť: volba sekce a obtížnosti, rekord, poškozené uložení
{
  const ls = fakeLS(); const ms = M.loadModes(ls);
  check(ms.sn.sec === "mix" && ms.sn.lvl === 0 && ms.sn.best === 0 && Array.isArray(ms.sn.scores), "výchozí stav sonaru");
  ms.sn.sec = "zv"; ms.sn.lvl = 3; ms.sn.best = 4200; M.saveModes(ls, ms);
  const m2 = M.loadModes(ls); check(m2.sn.sec === "zv" && m2.sn.lvl === 3 && m2.sn.best === 4200, "volba a rekord sonaru přežijí reload");
  ls.setItem("krillion-rezimy1", JSON.stringify({ sn: { cnt: [], last: "x", lvl: 9, sec: 5, best: "77", scores: [1, "a", 3] } }));
  const m3 = M.loadModes(ls); check(!Array.isArray(m3.sn.cnt) && typeof m3.sn.last === "object" && m3.sn.lvl === 0 && m3.sn.sec === "mix" && m3.sn.best === 77 && m3.sn.scores.join() === "1,3", "špatné typy v uložení sonaru se musí opravit");
}

console.log(fail ? `\n${fail} testů sonaru selhalo` : "Testy sonaru prošly");
process.exit(fail ? 1 : 0);
