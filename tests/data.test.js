// Kontrola dat všech režimů: data/higher-lower.js, data/estimates.js (formát, kladné hodnoty, žádné duplicity, minimální počty)
// a data/sonar.js (každá věc má odpověď na KAŽDOU otázku, žádné dvě věci nemají stejné odpovědi, odpovědi si neodporují).
// Spuštění: npm test
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const window = {};
const norm = (s) => String(s).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();

const errs = [];
// ---------- Vyšší, nebo nižší? (data/higher-lower.js) ----------
new Function("window", readFileSync(root + "data/higher-lower.js", "utf8"))(window);
const HL = window.KRILLION_HL;
let hlN = 0;
if (!HL || typeof HL.V !== "object" || !Array.isArray(HL.G)) errs.push("KRILLION_HL chybí nebo má špatný formát");
else {
  for (const [k, d] of Object.entries(HL.V))
    if (!Array.isArray(d) || typeof d[0] !== "string" || !d[0].endsWith("?") || typeof d[1] !== "string") errs.push(`HL veličina ${k}: špatná otázka nebo jednotka`);
  const names = new Map(), perV = new Map();
  HL.G.forEach((g, gi) => {
    const at = `HL skupina ${gi} (${g.v})`;
    if (!HL.V[g.v]) errs.push(`${at}: neznámá veličina`);
    if (typeof g.c !== "string" || !g.c) errs.push(`${at}: chybí kategorie`);
    if (g.min !== undefined && !(g.min >= 1.05)) errs.push(`${at}: min musí být aspoň 1,05 (rozdíl 5 %)`);
    if (!Array.isArray(g.i) || !g.i.length) { errs.push(`${at}: žádné položky`); return; }
    for (const it of g.i) {
      const [n, v, note] = it;
      if (typeof n !== "string" || !n || n !== n.trim()) errs.push(`${at}: špatný název „${n}“`);
      if (typeof v !== "number" || !Number.isFinite(v) || (!g.y && !(v > 0))) errs.push(`${at}: ${n} má špatnou hodnotu ${v}`);
      if (g.y && !(Number.isInteger(v) && v < new Date().getFullYear())) errs.push(`${at}: ${n} – rok vzniku ${v} není v minulosti`);
      if (note !== undefined && (typeof note !== "string" || !note)) errs.push(`${at}: ${n} – poznámka musí být text`);
      if (!g.s && note === undefined && g.v !== "pocet") errs.push(`${at}: ${n} – chybí zdroj nebo poznámka`);
      const key = g.v + ":" + norm(n);
      if (names.has(key)) errs.push(`HL ${g.v}: „${n}“ je dvakrát`);
      names.set(key, 1); hlN++;
      perV.set(g.v, (perV.get(g.v) || 0) + 1);
    }
  });
  HL.G.forEach((g, gi) => {
    if (![1, 2, 3].includes(g.f)) errs.push(`HL skupina ${gi} (${g.v}): známost f musí být 1–3`);
    for (const n of [...(g.k || []), ...(g.h || [])]) if (!g.i.some((x) => x[0] === n)) errs.push(`HL skupina ${gi} (${g.v}): „${n}“ v k/h není mezi položkami`);
  });
  // překvapivá srovnání
  const X = HL.X || [], seenX = new Set(), Y = new Date().getFullYear();
  X.forEach((row, n) => {
    const [q, u, A, B, fact, o = {}] = row, at = `překvapení ${n} (${q})`;
    if (typeof q !== "string" || !q.endsWith("?")) errs.push(`${at}: otázka musí končit otazníkem`);
    if (typeof u !== "string") errs.push(`${at}: jednotka musí být text`);
    if (typeof fact !== "string" || fact.length < 15 || !/[.!?]$/.test(fact)) errs.push(`${at}: chybí zajímavost (jedna věta)`);
    for (const P of [A, B]) if (!Array.isArray(P) || typeof P[0] !== "string" || typeof P[1] !== "number" || !Number.isFinite(P[1])) errs.push(`${at}: špatná položka ${JSON.stringify(P)}`);
    const va = o.y ? Y - A[1] : A[1], vb = o.y ? Y - B[1] : B[1];
    if (!(va > 0 && vb > 0)) errs.push(`${at}: hodnoty musí být kladné`);
    else if (Math.max(va, vb) / Math.min(va, vb) < 1.05) errs.push(`${at}: rozdíl ${A[0]} × ${B[0]} je pod 5 %`);
    const key = norm(q + A[0] + B[0]); if (seenX.has(key)) errs.push(`${at}: je dvakrát`); seenX.add(key);
  });
  if (X.length < 200) errs.push(`HL: jen ${X.length} překvapivých srovnání, cíl je aspoň 200`);
  for (const k of Object.keys(HL.V)) if ((perV.get(k) || 0) < 3) errs.push(`HL veličina ${k}: méně než 3 položky`);
  if (hlN < 2500) errs.push(`HL: jen ${hlN} položek, cíl je aspoň 2500`);
}

// ---------- Odhad (data/estimates.js) ----------
new Function("window", readFileSync(root + "data/estimates.js", "utf8"))(window);
const E = window.KRILLION_EST;
if (!Array.isArray(E)) errs.push("KRILLION_EST chybí");
else {
  const seenQ = new Set();
  E.forEach((row, n) => {
    const [c, q, v, u, note] = row;
    if (row.length < 4 || row.length > 5) { errs.push(`odhad ${n}: špatný formát`); return; }
    if (typeof c !== "string" || !c) errs.push(`${q}: chybí kategorie`);
    if (typeof q !== "string" || !q.endsWith("?") || q !== q.trim()) errs.push(`odhad ${n}: otázka „${q}“ musí končit otazníkem`);
    if (!(typeof v === "number" && Number.isFinite(v) && v > 0)) errs.push(`${q}: hodnota musí být kladné číslo (je ${v})`);
    if (typeof u !== "string") errs.push(`${q}: jednotka musí být text`);
    if (note !== undefined && (typeof note !== "string" || !note)) errs.push(`${q}: poznámka musí být text`);
    if (seenQ.has(norm(q))) errs.push(`${q}: otázka je dvakrát`);
    seenQ.add(norm(q));
  });
  if (E.length < 1600) errs.push(`Odhad: jen ${E.length} otázek, cíl je aspoň 1600`);
}

// ---------- Sonar (data/sonar.js) ----------
new Function("window", readFileSync(root + "data/sonar.js", "utf8"))(window);
const SN = window.KRILLION_SONAR;
let snInfo = "";
if (!SN || typeof SN.S !== "object" || !Array.isArray(SN.Q) || !Array.isArray(SN.I)) errs.push("KRILLION_SONAR chybí nebo má špatný formát");
else {
  const ids = [], texts = new Set(), sizes = [];
  for (const g of SN.Q) {
    if (!Array.isArray(g) || typeof g[0] !== "string" || !Array.isArray(g[1]) || !g[1].length) { errs.push(`sonar: špatná skupina otázek ${JSON.stringify(g)}`); continue; }
    if (g[1].length > 8) errs.push(`sonar: skupina „${g[0]}“ má ${g[1].length} otázek, víc než 8 se na telefonu nevejde`);
    sizes.push(g[1].length);
    for (const q of g[1]) {
      const [id, t] = q;
      if (typeof id !== "string" || !/^[a-z]+$/.test(id) || ids.includes(id)) errs.push(`sonar: špatné nebo zdvojené id otázky ${id}`);
      if (typeof t !== "string" || !t.endsWith("?") || t !== t.trim()) errs.push(`sonar: otázka „${t}“ musí končit otazníkem`);
      if (texts.has(norm(t))) errs.push(`sonar: otázka „${t}“ je dvakrát`);
      ids.push(id); texts.add(norm(t));
    }
  }
  const at = Object.fromEntries(ids.map((id, i) => [id, i])), N = ids.length;
  const secs = Object.keys(SN.S), per = {}, names = new Map(), disp = new Map(), vec = new Map();
  for (const k of secs) per[k] = { 1: 0, 2: 0, 3: 0 };
  SN.I.forEach((row, n) => {
    const [name, sec, lvl, ans] = row, who = `sonar ${typeof name === "string" ? name.split("|")[0] : n}`;
    if (row.length !== 4 || typeof name !== "string" || typeof ans !== "string") { errs.push(`${who}: špatný formát`); return; }
    if (!SN.S[sec]) errs.push(`${who}: neznámá sekce ${sec}`);
    if (![1, 2, 3].includes(lvl)) errs.push(`${who}: obtížnost musí být 1–3`);
    else if (per[sec]) per[sec][lvl]++;
    // odpověď na KAŽDOU otázku: jeden znak a / n / c na otázku, skupiny oddělené mezerou
    const parts = ans.split(" ");
    if (parts.length !== sizes.length || parts.some((p, i) => p.length !== sizes[i])) errs.push(`${who}: odpovědi „${ans}“ neodpovídají skupinám otázek (${sizes.join("+")})`);
    const a = parts.join("");
    if (a.length !== N) errs.push(`${who}: má ${a.length} odpovědí, otázek je ${N}`);
    if (/[^anc]/.test(a)) errs.push(`${who}: odpovědi smí být jen a (ano), n (ne), c (částečně)`);
    if (vec.has(a)) errs.push(`${who}: má úplně stejné odpovědi jako ${vec.get(a)} – nejde je rozlišit`);
    vec.set(a, who.slice(7));
    const v = name.split("|");
    if (v.some((x) => !x || x !== x.trim() || !norm(x))) errs.push(`${who}: prázdná nebo neočištěná varianta názvu`);
    const d = norm(v[0]);
    if (disp.has(d)) errs.push(`${who}: název je už u ${disp.get(d)}`);
    disp.set(d, who.slice(7));
    const own = new Set();
    for (const x of v) { // varianty se nesmí opakovat ve stejné sekci (tip by nešel přiřadit)
      const k = sec + ":" + norm(x);
      if (own.has(k)) errs.push(`${who}: varianta „${x}“ je dvakrát`);
      else if (names.has(k)) errs.push(`${who}: varianta „${x}“ patří i k ${names.get(k)}`);
      own.add(k); names.set(k, who.slice(7));
    }
    // odpovědi si nesmí odporovat
    const g = (id) => a[at[id]], yes = (id) => g(id) === "a", no = (id) => g(id) === "n";
    const rule = (ok, msg) => { if (!ok) errs.push(`${who}: ${msg}`); };
    rule((sec === "zv") === yes("zvire") || (g("zvire") === "c" && sec !== "zv"), "„Je to zvíře?“ musí odpovídat sekci");
    rule((sec === "po") === yes("clovek"), "„Je to člověk?“ = ano právě u povolání");
    rule((sec === "jp") === yes("jidlo"), "„Je to jídlo nebo pití?“ = ano právě u jídla a pití");
    rule(!(yes("kapsa") && !yes("ruka")), "co se vejde do kapsy, unesu v ruce");
    rule(!(g("kapsa") !== "n" && (g("vclov") !== "n" || g("vauto") !== "n" || g("vdum") !== "n")), "věc do kapsy nemůže být větší než člověk");
    rule(!(yes("ruka") && (g("vauto") !== "n" || g("vdum") !== "n")), "co unesu v ruce, není větší než auto");
    rule(!(g("vauto") !== "n" && no("vclov")), "větší než auto ⇒ větší než člověk");
    rule(!(yes("vdum") && no("vauto")), "vyšší než dům ⇒ větší než auto");
    rule(!(yes("zvire") && (g("vyrob") !== "n" || g("rostl") !== "n" || g("elek") !== "n" || g("motor") !== "n")), "zvíře nikdo nevyrobil a nepotřebuje elektřinu");
    rule(!(yes("clovek") && (!yes("nohy") || g("ruka") !== "n" || g("vclov") !== "n")), "člověk má nohy a není větší než člověk");
    for (const id of ["motor", "kola", "elek", "cest", "kolej"]) rule(!(g(id) !== "n" && no("vyrob")), `„${id}“ má jen to, co vyrobil člověk`);
    rule(!(g("kolej") !== "n" && no("jezdi")), "po kolejích se jezdí");
    rule(!(yes("leta") && no("vyrob") && !yes("kridla")), "zvíře, které létá, má křídla");
    for (const id of ["sladke", "pije", "maso", "mleko", "tepl", "loupe"]) rule(!(g(id) !== "n" && no("jidlo")), `„${id}“ se ptá jen na jídlo a pití`);
    rule(!(g("zere") !== "n" && no("zvire")), "„Žere to maso?“ se ptá jen na zvířata");
    rule(!(g("srst") !== "n" && no("zvire")), "srst nebo peří mají jen zvířata");
    for (const id of ["unif", "leci", "deti", "zvir", "public", "remes", "vs", "ridi"]) rule(!(yes(id) && !yes("clovek")), `„${id}“ = ano jen u člověka`);
  });
  for (const [i, id] of ids.entries()) { const col = SN.I.map((r) => r[3].replace(/ /g, "")[i]); if (!col.includes("a")) errs.push(`sonar: na otázku „${id}“ nemá žádná věc odpověď ano`); }
  if (SN.I.length < 300) errs.push(`Sonar: jen ${SN.I.length} věcí, cíl je aspoň 300`);
  for (const k of secs) { const t = per[k][1] + per[k][2] + per[k][3]; if (t < 40) errs.push(`Sonar ${SN.S[k]}: jen ${t} věcí`); for (const l of [1, 2, 3]) if (per[k][l] < 13) errs.push(`Sonar ${SN.S[k]}, obtížnost ${l}: jen ${per[k][l]} věcí`); }
  snInfo = ` · sonar ${SN.I.length} věcí, ${N} otázek (${secs.map((k) => `${SN.S[k]} ${per[k][1]}/${per[k][2]}/${per[k][3]}`).join(", ")})`;
}

if (errs.length) { console.log(errs.map((e) => "✗ " + e).join("\n")); console.log(`\n${errs.length} chyb`); process.exit(1); }
console.log(`Data v pořádku: vyšší/nižší ${hlN} položek a ${(HL.X || []).length} překvapení · odhad ${E.length} otázek${snInfo}`);
