// Kontrola dat všech režimů: data/higher-lower.js, data/estimates.js (formát, kladné hodnoty, žádné duplicity, minimální počty)
// pro každý jazyk zvlášť (čeština, angličtina, němčina). Spuštění: npm test
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const window = {};
const norm = (s) => String(s).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/ß/g, "ss").replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
const LANGS = ["cs", "en", "de"];
// texty v datech: „česky|anglicky|německy“ (bez | = stejné ve všech jazycích, prázdná část = v tom jazyce není)
const L10N = (s, l) => { s = String(s ?? ""); if (!s.includes("|")) return s; return s.split("|")[LANGS.indexOf(l)] ?? ""; };
const L10B = (s) => { s = String(s ?? ""); if (!s.includes("|")) return s; const p = s.split("|"); return p[0] || p[1] || p[2] || ""; };
const errs = [];
const pipes = (s, at) => { if (typeof s === "string" && s.includes("|") && s.split("|").length !== 3) errs.push(`${at}: text „${s}“ musí mít tvar česky|anglicky|německy`); };
const langsOf = (l, at) => {
  const a = typeof l === "string" ? l.trim().split(/\s+/) : [];
  if (!a.length || a.some((x) => !LANGS.includes(x)) || new Set(a).size !== a.length) { errs.push(`${at}: příznak jazyků „${l}“ musí být z „cs en de“`); return []; }
  return a;
};
const count = { hl: { cs: 0, en: 0, de: 0 }, x: { cs: 0, en: 0, de: 0 }, est: { cs: 0, en: 0, de: 0 } };

// ---------- Vyšší, nebo nižší? (data/higher-lower.js) ----------
new Function("window", readFileSync(root + "data/higher-lower.js", "utf8"))(window);
const HL = window.KRILLION_HL;
if (!HL || typeof HL.V !== "object" || !Array.isArray(HL.G)) errs.push("KRILLION_HL chybí nebo má špatný formát");
else {
  for (const [k, d] of Object.entries(HL.V)) {
    if (!Array.isArray(d) || typeof d[0] !== "string" || typeof d[1] !== "string") errs.push(`HL veličina ${k}: špatná otázka nebo jednotka`);
    else { pipes(d[0], `HL veličina ${k}`); pipes(d[1], `HL veličina ${k}`); }
  }
  const names = new Map(), perV = new Map();
  HL.G.forEach((g, gi) => {
    const at = `HL skupina ${gi} (${g.v})`, L = langsOf(g.l, at);
    if (!HL.V[g.v]) { errs.push(`${at}: neznámá veličina`); return; }
    if (typeof g.c !== "string" || !g.c) errs.push(`${at}: chybí kategorie`);
    if (g.min !== undefined && !(g.min >= 1.05)) errs.push(`${at}: min musí být aspoň 1,05 (rozdíl 5 %)`);
    if (![1, 2, 3].includes(g.f)) errs.push(`${at}: známost f musí být 1–3`);
    if (!Array.isArray(g.i) || !g.i.length) { errs.push(`${at}: žádné položky`); return; }
    pipes(g.s, at);
    for (const l of L) {
      const q = L10N(HL.V[g.v][0], l);
      if (!q.endsWith("?")) errs.push(`${at}: otázka veličiny v jazyce ${l} chybí nebo nekončí otazníkem („${q}“)`);
      if (g.s && !L10N(g.s, l)) errs.push(`${at}: zdroj chybí v jazyce ${l}`);
    }
    for (const it of g.i) {
      const [n, v, note] = it;
      if (typeof n !== "string" || !n) { errs.push(`${at}: špatný název „${n}“`); continue; }
      pipes(n, at); pipes(note, at);
      if (typeof v !== "number" || !Number.isFinite(v) || (!g.y && !(v > 0))) errs.push(`${at}: ${n} má špatnou hodnotu ${v}`);
      if (g.y && !(Number.isInteger(v) && v < new Date().getFullYear())) errs.push(`${at}: ${n} – rok vzniku ${v} není v minulosti`);
      if (note !== undefined && (typeof note !== "string" || !note)) errs.push(`${at}: ${n} – poznámka musí být text`);
      if (!g.s && note === undefined && g.v !== "pocet") errs.push(`${at}: ${n} – chybí zdroj nebo poznámka`);
      for (const l of L) {
        const t = L10N(n, l);
        if (!t || t !== t.trim()) errs.push(`${at}: název „${n}“ v jazyce ${l} chybí nebo má mezery navíc`);
        if (note !== undefined && !L10N(note, l)) errs.push(`${at}: ${n} – poznámka chybí v jazyce ${l}`);
        const key = l + ":" + g.v + ":" + norm(t);
        if (names.has(key)) errs.push(`HL ${g.v} (${l}): „${t}“ je dvakrát`);
        names.set(key, 1); count.hl[l]++;
        perV.set(l + ":" + g.v, (perV.get(l + ":" + g.v) || 0) + 1);
      }
    }
    for (const n of [...(g.k || []), ...(g.h || [])]) if (!g.i.some((x) => L10B(x[0]) === n)) errs.push(`${at}: „${n}“ v k/h není mezi položkami`);
  });
  // stabilní ID z výchozího textu: ve skupinách stejné veličiny nesmí mít dvě položky stejný výchozí název
  const base = new Set();
  for (const g of HL.G) for (const [n] of g.i) { const k = g.v + ":" + L10B(n); if (base.has(k)) errs.push(`HL ${g.v}: výchozí název „${L10B(n)}“ je dvakrát (ID by splynulo)`); base.add(k); }
  // překvapivá srovnání
  const X = HL.X || [], seenX = new Set(), Y = new Date().getFullYear();
  X.forEach((row, n) => {
    const [q, u, A, B, fact, o = {}] = row, at = `překvapení ${n} (${L10B(q)})`, L = langsOf(o.l, at);
    if (typeof q !== "string" || typeof u !== "string" || typeof fact !== "string") { errs.push(`${at}: otázka, jednotka a zajímavost musí být text`); return; }
    for (const P of [A, B]) if (!Array.isArray(P) || typeof P[0] !== "string" || typeof P[1] !== "number" || !Number.isFinite(P[1])) { errs.push(`${at}: špatná položka ${JSON.stringify(P)}`); return; }
    [q, u, fact, A[0], B[0]].forEach((s) => pipes(s, at));
    for (const l of L) {
      const ql = L10N(q, l), fl = L10N(fact, l);
      if (!ql.endsWith("?")) errs.push(`${at}: otázka v jazyce ${l} musí končit otazníkem`);
      if (fl.length < 15 || !/[.!?]$/.test(fl)) errs.push(`${at}: chybí zajímavost v jazyce ${l} (jedna věta)`);
      if (!L10N(A[0], l) || !L10N(B[0], l)) errs.push(`${at}: chybí název položky v jazyce ${l}`);
      const key = l + ":" + norm(ql + L10N(A[0], l) + L10N(B[0], l)); if (seenX.has(key)) errs.push(`${at}: je dvakrát (${l})`); seenX.add(key);
      count.x[l]++;
    }
    const va = o.y ? Y - A[1] : A[1], vb = o.y ? Y - B[1] : B[1];
    if (!(va > 0 && vb > 0)) errs.push(`${at}: hodnoty musí být kladné`);
    else if (Math.max(va, vb) / Math.min(va, vb) < 1.05) errs.push(`${at}: rozdíl ${L10B(A[0])} × ${L10B(B[0])} je pod 5 %`);
  });
  for (const l of LANGS) {
    for (const k of Object.keys(HL.V)) { const c = perV.get(l + ":" + k) || 0; if (c > 0 && c < 3) errs.push(`HL veličina ${k} (${l}): méně než 3 položky`); }
    if (count.hl[l] < 2500) errs.push(`HL (${l}): jen ${count.hl[l]} položek, cíl je aspoň 2500`);
    if (count.x[l] < 200) errs.push(`HL (${l}): jen ${count.x[l]} překvapivých srovnání, cíl je aspoň 200`);
  }
}

// ---------- Odhad (data/estimates.js) ----------
new Function("window", readFileSync(root + "data/estimates.js", "utf8"))(window);
const E = window.KRILLION_EST;
if (!Array.isArray(E)) errs.push("KRILLION_EST chybí");
else {
  const seenQ = new Set(), seenB = new Set();
  E.forEach((row, n) => {
    const [c, l, q, v, u, note0, meta] = row;
    // 7. prvek = metadata dávky {b, d, z} (kontroluje scripts/validate-data.js); poznámka je pak null, když chybí
    if (row.length < 5 || row.length > 7 || (row.length === 7 && (!meta || typeof meta !== "object" || Array.isArray(meta)))) { errs.push(`odhad ${n}: špatný formát`); return; }
    const note = row.length === 7 && note0 === null ? undefined : note0;
    const at = `odhad ${n} (${L10B(q)})`, L = langsOf(l, at);
    if (typeof c !== "string" || !c) errs.push(`${at}: chybí kategorie`);
    if (typeof q !== "string") { errs.push(`${at}: otázka musí být text`); return; }
    [q, u, note].forEach((s) => pipes(s, at));
    if (!(typeof v === "number" && Number.isFinite(v) && v > 0)) errs.push(`${at}: hodnota musí být kladné číslo (je ${v})`);
    if (typeof u !== "string") errs.push(`${at}: jednotka musí být text`);
    if (note !== undefined && (typeof note !== "string" || !note)) errs.push(`${at}: poznámka musí být text`);
    if (seenB.has(L10B(q))) errs.push(`${at}: výchozí text otázky je dvakrát (ID by splynulo)`); seenB.add(L10B(q));
    for (const x of L) {
      const t = L10N(q, x);
      if (!t.endsWith("?") || t !== t.trim()) errs.push(`${at}: otázka v jazyce ${x} chybí nebo nekončí otazníkem`);
      if (u && u.includes("|") && !L10N(u, x)) errs.push(`${at}: jednotka chybí v jazyce ${x}`);
      if (seenQ.has(x + ":" + norm(t))) errs.push(`${at}: otázka je v jazyce ${x} dvakrát`);
      seenQ.add(x + ":" + norm(t)); count.est[x]++;
    }
  });
  for (const l of LANGS) if (count.est[l] < 1600) errs.push(`Odhad (${l}): jen ${count.est[l]} otázek, cíl je aspoň 1600`);
}
// mapy stabilních ID přeformulovaných textů (nový výchozí text → původní): klíč musí v datech existovat
// a u odhadu původní text nesmí patřit jiné současné otázce (ID by splynulo); u vyšší/nižší se ID skládá z otázky
// a názvu, takže původní text sdílet smí – jedinečnost ID položek hlídá tests/rotation.test.js
{
  const idMap = (m, cur, name, shared) => {
    if (m === undefined) return;
    if (!m || typeof m !== "object" || Array.isArray(m)) { errs.push(`${name}: musí být objekt`); return; }
    const olds = new Set();
    for (const [k, v] of Object.entries(m)) {
      if (typeof v !== "string" || !v || v === k) errs.push(`${name}: „${k}“ musí mít jiný původní text`);
      if (!cur.has(k)) errs.push(`${name}: „${k}“ v datech není (smaž ho z mapy)`);
      if (!shared && cur.has(v)) errs.push(`${name}: původní text „${v}“ má i jiná současná otázka nebo položka`);
      if (olds.has(v)) errs.push(`${name}: původní text „${v}“ je v mapě dvakrát`); olds.add(v);
    }
  };
  if (Array.isArray(E)) idMap(window.KRILLION_EST_ID, new Set(E.map((r) => L10B(r[2]))), "KRILLION_EST_ID");
  if (HL && HL.V && Array.isArray(HL.G)) {
    const cur = new Set([...Object.values(HL.V).map((d) => L10B(d[0])), ...HL.G.flatMap((g) => g.i.map((x) => L10B(x[0]))),
      ...(HL.X || []).flatMap((x) => [L10B(x[0]), L10B(x[2][0]), L10B(x[3][0])])]);
    idMap(HL.ID, cur, "KRILLION_HL.ID", true);
  }
}
// každý jazyk má zhruba stejně otázek (česká témata jsou v angličtině a němčině nahrazená jinými)
for (const m of ["hl", "x", "est"]) for (const l of ["en", "de"]) {
  const r = count[m][l] / count[m].cs;
  if (r < 0.95 || r > 1.05) errs.push(`${m} (${l}): ${count[m][l]} oproti ${count[m].cs} česky – počty se mají lišit nejvýš o 5 %`);
}

if (errs.length) { console.log(errs.map((e) => "✗ " + e).join("\n")); console.log(`\n${errs.length} chyb`); process.exit(1); }
console.log("Data v pořádku: " + LANGS.map((l) => `${l} – vyšší/nižší ${count.hl[l]} položek a ${count.x[l]} překvapení, odhad ${count.est[l]} otázek`).join(" · "));
