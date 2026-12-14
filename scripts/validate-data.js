// Deepr – validace herních dat (data/higher-lower.js, data/estimates.js). Spouští ji build (scripts/build.js):
// při jakékoli chybě build selže. Samostatně: node scripts/validate-data.js (je i v npm test).
//
// Kontroluje celá data (všechny jazyky podle příznaku l):
//  - chybějící překlady a prázdná pole (tvar „cs|en|de“, název/otázka/jednotka/zdroj/poznámka v každém jazyce),
//  - duplicity (stejný název v jedné veličině, stejná otázka odhadu, stejné překvapení, kolize stabilních ID),
//  - jednotky (bez mezer navíc, bez imperiálních jednotek, symboly bez překladu jen ze seznamu METRIC),
//  - poměr hodnot vyšší/nižší (min ≥ 1,05, překvapení s rozdílem ≥ 5 %),
//  - známost f 1–3.
// Nové dávky (skupina vyšší/nižší s b:"RRRR-MM", otázka odhadu se 7. prvkem {b, d, z}) navíc musí mít:
//  - zdroj z (ověřený zdroj hodnot, hráči se neukazuje) a u vyšší/nižší i zdroj s ve všech jazycích,
//  - obtížnost d 1–3 (1 Lehká, 2 Střední, 3 Těžká) v souladu se známostí f a nejmenším poměrem min
//    (d1: f = 1 a min ≥ 1,5 · d2: f ≤ 2 a min ≥ 1,2 · d3: min < 1,2 nebo f ≥ 2), v dávce vyváženě (každá aspoň 20 %),
//  - u vyšší/nižší ke každé položce aspoň jednu protějšek ve stejné veličině a jazyce s poměrem mezi min a 50×,
//  - žádný český text bez překladu v položkách pro EN/DE.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const LANGS = ["cs", "en", "de"];
const L10N = (s, l) => { s = String(s ?? ""); if (!s.includes("|")) return s; return s.split("|")[LANGS.indexOf(l)] ?? ""; };
const L10B = (s) => { s = String(s ?? ""); if (!s.includes("|")) return s; const p = s.split("|"); return p[0] || p[1] || p[2] || ""; };
const norm = (s) => String(s).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/ß/g, "ss").replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
// jednotky bez překladu (stejné ve všech jazycích): jen metrické značky a čas
const METRIC = new Set(["", "m", "km", "cm", "mm", "kg", "g", "mg", "t", "l", "ml", "°C", "km/h", "m/s", "m²", "km²", "cm³", "m³", "g/cm³", "kg/m³",
  "min", "h", "s", "kB", "MB", "GB", "kWh", "W", "kW", "V", "kJ", "mmHg", "dB", "kcal", "kcal/h", "%", "‰", "USD", "EUR", "€"]);
// imperiální jednotky a jejich ekvivalenty (hra je metrická); výjimky s důvodem v UNIT_ALLOW
const IMPERIAL = /\b(miles?|mph|feet|foot|ft|inch(es)?|yards?|pounds?|lbs?|ounces?|oz|gallons?|fahrenheit|meilen?|fuß|unzen?|gallonen?|mil[eí]|stop[ay]?|liber|unc[ei]?|galon[ůy]?)\b|°F/i;
const UNIT_ALLOW = new Map([
  ["palce|inches|Zoll", "úhlopříčka displeje se běžně udává v palcích"],
  ["palců|inches|Zoll", "úhlopříčka displeje se běžně udává v palcích"],
  ["|inches|", "britské reálie: otázka přímo na imperiální jednotky"],
  ["|feet|", "britské reálie: otázka přímo na imperiální jednotky"],
  ["|yards|Yards", "otázka přímo na imperiální jednotky (kolik yardů má míle)"],
  ["|ounces|Unzen", "otázka přímo na imperiální jednotky (kolik uncí má libra)"],
  ["|pounds|Pfund", "otázka přímo na imperiální jednotky (kolik liber má stone)"],
  ["|miles|", "britské reálie: vzdálenosti a značky ve Spojeném království jsou v mílích"],
  ["|mph|", "britské reálie: rychlostní limity ve Spojeném království jsou v mph"],
  ["mil|leagues|Meilen", "název románu Julese Verna (Dvacet tisíc mil pod mořem)"],
]);
const BATCH_RE = /^\d{4}-\d{2}$/;
const RATIO_MAX = 50; // protějšek dávky nesmí být jen „triviálně“ vzdálený
const CZ = /[ěščřžůťďň]/i; // znaky, které se v angličtině ani němčině nevyskytují

export function validateData(root = fileURLToPath(new URL("..", import.meta.url)), now = new Date()) {
  const errors = [], err = (m) => errors.push(m);
  const window = {};
  new Function("window", readFileSync(root + "data/higher-lower.js", "utf8"))(window);
  new Function("window", readFileSync(root + "data/estimates.js", "utf8"))(window);
  const HL = window.KRILLION_HL, E = window.KRILLION_EST, YEAR = now.getFullYear();
  const stats = { hl: {}, est: {} };
  const addStat = (mode, b, d, langs, n = 1) => {
    const s = (stats[mode][b] ??= { total: 0, d: { 1: 0, 2: 0, 3: 0 }, lang: { cs: 0, en: 0, de: 0 } });
    s.total += n; s.d[d] = (s.d[d] || 0) + n; for (const l of langs) s.lang[l] += n;
  };

  const langsOf = (l, at) => {
    const a = typeof l === "string" ? l.trim().split(/\s+/) : [];
    if (!a.length || a.some((x) => !LANGS.includes(x)) || new Set(a).size !== a.length) { err(`${at}: příznak jazyků „${l}“ musí být z „cs en de“`); return []; }
    return a;
  };
  // text dat: buď bez |, nebo přesně 3 části; v každém jazyce skupiny neprázdný a bez mezer navíc
  const text = (s, L, at, what, { optional = false, allowEmpty = false } = {}) => {
    if (s === undefined || s === null) { if (!optional) err(`${at}: chybí ${what}`); return; }
    if (typeof s !== "string") { err(`${at}: ${what} musí být text`); return; }
    if (s.includes("|") && s.split("|").length !== 3) { err(`${at}: ${what} „${s}“ musí mít tvar česky|anglicky|německy`); return; }
    if (allowEmpty && s === "") return;
    for (const l of L) {
      const t = L10N(s, l);
      if (!t) err(`${at}: ${what} chybí v jazyce ${l} (chybějící překlad)`);
      else if (t !== t.trim() || /\s{2}/.test(t)) err(`${at}: ${what} v jazyce ${l} má mezery navíc („${t}“)`);
    }
  };
  // strict = položka z dávky: imperiální jednotky bez výjimek
  const unit = (u, L, at, strict = false) => {
    text(u, L, at, "jednotka", { allowEmpty: true });
    if (typeof u !== "string") return;
    if (!u.includes("|") && L.length > 1 && !METRIC.has(u)) err(`${at}: jednotka „${u}“ bez překladu není metrická značka (přidej tvar cs|en|de nebo ji doplň do METRIC)`);
    if (IMPERIAL.test(u) && (strict || !UNIT_ALLOW.has(u))) err(`${at}: jednotka „${u}“ není metrická`);
    if (u.includes("|")) {
      const p = u.split("|").filter((x, i) => L.includes(LANGS[i]));
      // značka v jednom jazyce = stejná značka ve všech (km vs. mi apod.)
      if (p.some((x) => METRIC.has(x) && x) && new Set(p).size > 1 && p.every((x) => METRIC.has(x))) err(`${at}: jednotka „${u}“ má v jazycích různé značky`);
    }
  };
  const untranslated = (s, L, at, what) => {
    if (typeof s === "string" && !s.includes("|") && L.some((l) => l !== "cs") && CZ.test(s)) err(`${at}: ${what} „${s}“ je česky bez překladu do ${L.filter((l) => l !== "cs").join("/")}`);
  };
  const diffRule = (d, f, min, at) => {
    if (![1, 2, 3].includes(d)) { err(`${at}: obtížnost d musí být 1, 2 nebo 3 (je ${d})`); return; }
    if (d === 1 && !(f === 1 && min >= 1.5)) err(`${at}: lehká skupina (d:1) musí mít f:1 a min ≥ 1,5`);
    if (d === 2 && !(f <= 2 && min >= 1.2)) err(`${at}: střední skupina (d:2) musí mít f ≤ 2 a min ≥ 1,2`);
    if (d === 3 && !(min < 1.2 || f >= 2)) err(`${at}: těžká skupina (d:3) musí mít min < 1,2 nebo f ≥ 2`);
  };
  const source = (z, at) => { if (typeof z !== "string" || z.trim().length < 5) err(`${at}: chybí ověřený zdroj z`); };

  // ---------- Vyšší, nebo nižší? ----------
  if (!HL || typeof HL.V !== "object" || !Array.isArray(HL.G)) err("KRILLION_HL chybí nebo má špatný formát");
  else {
    const usedIn = new Map(); // veličina → jazyky skupin, které ji používají
    for (const g of HL.G) for (const l of String(g.l || "").trim().split(/\s+/)) if (LANGS.includes(l)) (usedIn.get(g.v) || usedIn.set(g.v, new Set()).get(g.v)).add(l);
    for (const [k, d] of Object.entries(HL.V)) {
      if (!Array.isArray(d) || d.length !== 2) { err(`HL veličina ${k}: musí být [otázka, jednotka]`); continue; }
      const L = LANGS.filter((l) => usedIn.get(k)?.has(l));
      if (!L.length) { err(`HL veličina ${k}: žádná skupina ji nepoužívá`); continue; }
      text(d[0], L, `HL veličina ${k}`, "otázka");
      for (const l of L) if (!L10N(d[0], l).endsWith("?")) err(`HL veličina ${k}: otázka v jazyce ${l} nekončí otazníkem`);
      unit(d[1], L, `HL veličina ${k}`);
    }
    const names = new Set(), base = new Set(), byVL = new Map(), batchItems = [];
    HL.G.forEach((g, gi) => {
      const at = `HL skupina ${gi} (${g.v}, ${L10B(g.i?.[0]?.[0])}…)`, L = langsOf(g.l, at);
      if (!HL.V[g.v]) { err(`${at}: neznámá veličina`); return; }
      if (typeof g.c !== "string" || !g.c.trim()) err(`${at}: chybí kategorie`);
      if (![1, 2, 3].includes(g.f)) err(`${at}: známost f musí být 1–3`);
      if (g.min !== undefined && !(typeof g.min === "number" && g.min >= 1.05)) err(`${at}: min musí být číslo aspoň 1,05`);
      if (!Array.isArray(g.i) || !g.i.length) { err(`${at}: žádné položky`); return; }
      if (g.s !== "") text(g.s, L, at, "zdroj s", { optional: true }); // "" = bez zdroje (počty), pak musí mít poznámky
      const isBatch = g.b !== undefined;
      if (isBatch) {
        if (!BATCH_RE.test(String(g.b))) err(`${at}: dávka b musí mít tvar RRRR-MM`);
        if (!g.s) err(`${at}: skupina z dávky musí mít zdroj s ve všech jazycích`);
        source(g.z, at);
        diffRule(g.d, g.f, g.min ?? 1.05, at);
        unit(HL.V[g.v][1], L, `${at}: veličina`, true);
        untranslated(g.s, L, at, "zdroj");
        addStat("hl", g.b, g.d, L, g.i.length);
      } else if (g.d !== undefined || g.z !== undefined) err(`${at}: d a z patří jen ke skupině z dávky (b)`);
      for (const it of g.i) {
        const [n, v, note] = Array.isArray(it) ? it : [];
        const ia = `${at} „${L10B(n)}“`;
        if (typeof n !== "string" || !n) { err(`${at}: položka bez názvu`); continue; }
        text(n, L, ia, "název");
        text(note, L, ia, "poznámka", { optional: true });
        if (!g.s && note === undefined && g.v !== "pocet") err(`${ia}: chybí zdroj (s skupiny nebo poznámka)`);
        if (typeof v !== "number" || !Number.isFinite(v)) { err(`${ia}: hodnota není číslo`); continue; }
        if (g.y ? !(Number.isInteger(v) && v < YEAR) : !(v > 0)) err(`${ia}: neplatná hodnota ${v}`);
        const bk = g.v + ":" + L10B(n);
        if (base.has(bk)) err(`HL ${g.v}: výchozí název „${L10B(n)}“ je dvakrát (ID by splynulo)`); base.add(bk);
        const val = g.y ? YEAR - v : v;
        for (const l of L) {
          const key = l + ":" + g.v + ":" + norm(L10N(n, l));
          if (names.has(key)) err(`HL ${g.v} (${l}): „${L10N(n, l)}“ je dvakrát`); names.add(key);
          const k2 = l + ":" + g.v;
          if (!byVL.has(k2)) byVL.set(k2, []);
          byVL.get(k2).push({ val, min: Math.max(1.05, g.min || 1.05), y: !!g.y });
        }
        if (isBatch) {
          untranslated(n, L, ia, "název");
          batchItems.push({ ia, v: g.v, L, val, min: Math.max(1.05, g.min || 1.05), y: !!g.y });
        }
      }
    });
    // poměr hodnot: každá položka dávky má v každém jazyce aspoň jeden hratelný protějšek, který není triviální
    for (const b of batchItems) for (const l of b.L) {
      const all = byVL.get(l + ":" + b.v) || [];
      const ok = all.some((o) => o.y === b.y && o.val > 0 && b.val > 0 && (() => {
        const r = Math.max(o.val, b.val) / Math.min(o.val, b.val);
        return r >= Math.max(o.min, b.min) && r <= RATIO_MAX;
      })());
      if (!ok) err(`${b.ia}: v jazyce ${l} nemá protějšek s poměrem hodnot mezi min a ${RATIO_MAX}×`);
    }
    // překvapivá srovnání
    const seenX = new Set();
    (HL.X || []).forEach((row, n) => {
      const [q, u, A, B, fact, o = {}] = row, at = `překvapení ${n} (${L10B(q)})`, L = langsOf(o.l, at);
      if (!Array.isArray(A) || !Array.isArray(B)) { err(`${at}: chybí položky`); return; }
      text(q, L, at, "otázka"); unit(u, L, at); text(fact, L, at, "zajímavost");
      text(A[0], L, at, "název A"); text(B[0], L, at, "název B");
      for (const l of L) {
        const k = l + ":" + norm(L10N(q, l) + " " + L10N(A[0], l) + " " + L10N(B[0], l));
        if (seenX.has(k)) err(`${at}: je dvakrát (${l})`); seenX.add(k);
      }
      const va = o.y ? YEAR - A[1] : A[1], vb = o.y ? YEAR - B[1] : B[1];
      if (!(va > 0 && vb > 0)) err(`${at}: hodnoty musí být kladné`);
      else if (Math.max(va, vb) / Math.min(va, vb) < 1.05) err(`${at}: poměr hodnot je pod 1,05`);
    });
  }

  // ---------- Odhad ----------
  if (!Array.isArray(E)) err("KRILLION_EST chybí");
  else {
    const seenQ = new Set(), seenB = new Set();
    E.forEach((row, n) => {
      if (!Array.isArray(row) || row.length < 5 || row.length > 7) { err(`odhad ${n}: špatný formát`); return; }
      const [c, l, q, v, u, note, meta] = row, at = `odhad ${n} (${L10B(q)})`, L = langsOf(l, at);
      if (typeof c !== "string" || !c.trim()) err(`${at}: chybí kategorie`);
      text(q, L, at, "otázka"); unit(u, L, at);
      text(note, L, at, "poznámka", { optional: true });
      if (!(typeof v === "number" && Number.isFinite(v) && v > 0)) err(`${at}: hodnota musí být kladné číslo`);
      for (const x of L) {
        const t = L10N(q, x);
        if (!t.endsWith("?")) err(`${at}: otázka v jazyce ${x} nekončí otazníkem`);
        const k = x + ":" + norm(t);
        if (seenQ.has(k)) err(`${at}: otázka je v jazyce ${x} dvakrát`); seenQ.add(k);
      }
      if (seenB.has(L10B(q))) err(`${at}: výchozí text otázky je dvakrát (ID by splynulo)`); seenB.add(L10B(q));
      if (row.length === 7) {
        if (!meta || typeof meta !== "object" || Array.isArray(meta)) { err(`${at}: 7. prvek musí být {b, d, z}`); return; }
        if (!BATCH_RE.test(String(meta.b))) err(`${at}: dávka b musí mít tvar RRRR-MM`);
        if (![1, 2, 3].includes(meta.d)) err(`${at}: obtížnost d musí být 1, 2 nebo 3`);
        source(meta.z, at);
        if (typeof u === "string" && /procent|percent|prozent|%/i.test(u) && v >= 95) err(`${at}: procenta blízko 100 se k odhadu nehodí`);
        if (typeof u === "string" && /^(rok|year|jahr)/i.test(L10N(u, "en")) && v > 1000) err(`${at}: letopočet se k odhadu nehodí`);
        unit(u, L, at, true); untranslated(q, L, at, "otázka"); untranslated(u, L, at, "jednotka");
        addStat("est", meta.b, meta.d, L);
      } else if (note === null) err(`${at}: poznámka null je povolená jen u otázky z dávky`);
    });
  }

  // ---------- vyváženost obtížností v dávce ----------
  for (const mode of ["hl", "est"]) for (const [b, s] of Object.entries(stats[mode])) {
    for (const d of [1, 2, 3]) if (s.d[d] < s.total * 0.2) err(`Dávka ${b} (${mode}): obtížnost ${d} má jen ${s.d[d]} z ${s.total} (méně než 20 %)`);
  }
  return { errors, stats };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const { errors, stats } = validateData();
  if (errors.length) {
    for (const e of errors) console.error("✗ " + e);
    console.error(`\nValidace dat selhala: ${errors.length} chyb`);
    process.exit(1);
  }
  const fmt = (m) => Object.entries(stats[m]).map(([b, s]) => `${b}: ${s.total} (lehké ${s.d[1]}, střední ${s.d[2]}, těžké ${s.d[3]})`).join(", ") || "žádná dávka";
  console.log(`Validace dat v pořádku · dávky vyšší/nižší ${fmt("hl")} · odhad ${fmt("est")}`);
}
