// Deepr – Denní ponor na serveru: sada otázek dne, uložení výsledku, souhrn pro hráče a přehled pro správce.
// Pravidla (číslo hádanky, banka, výběr, hodnocení, souhrn) jsou ve sdíleném src/denni-pravidla.js (globalThis.DEEPR_DAILY).
// Redis (předpona dl:):
//   dl:q:<n>    = JSON pole ID otázek hádanky n (vznikne jednou, SET NX; pak se jen čte – a v paměti instance)
//   dl:used     = hash {ID otázky: číslo hádanky} – otázka z denního ponoru se do něj znovu nedostane
//   dl:a:<n>    = hash statistik dne: d<hloubka> = počet hráčů s touto hloubkou, q<i>.<pásmo> = počet odpovědí (TTL 120 dní)
//   dl:p:<n>    = hash hráčů dne: {ID hráče: JSON {d, g, t, f?}} – jeden pokus (HSETNX), žebříček kamarádů (HMGET) (TTL 120 dní)
//   dl:a:<n> p<i> = předpokládaná obtížnost otázky i v době výběru: „<h×100><r|m><odpovědí>“ (r = ruční, m = naměřená)
// Kalibrace obtížnosti (předpona qa, šetrně: jeden příkaz na hru Odhadu, Denní ponor nic navíc):
//   qa:log      = seznam odpovědí z režimu Odhad (a výzev v Odhadu): jedna položka na hru „ID.pásmo ID.pásmo …“ (RPUSH)
//   qa          = JSON {d: poslední započtená hádanka, q: {ID otázky: [počty v pásmech DAILY.CB + bez odpovědi]}}
//   qa:lk       = zámek sloučení (60 s)
// Sloučení (calibrate) proběhne jednou denně při vzniku sady nové hádanky: qa:log + statistiky uzavřených hádanek (dl:a:<n>,
// hádanka n je uzavřená, když vzniká sada n+4) → qa; ~5 příkazů + 2 na každou nově započtenou hádanku.
// ID hráče: přihlášený „u:<jméno malými>“, host „g“ + hash jeho tajného ID zařízení (stejné jako ve výzvách → soupeři z výzev).
import "./okno.js";
import "../../data/estimates.js";
import "../../data/denni-obtiznost.js";
import "../../src/denni-pravidla.js";
import { sha } from "./core.js";
export const DAILY = globalThis.DEEPR_DAILY;
const W = globalThis.window;
export const POOL = DAILY.pool(W.KRILLION_EST || [], W.KRILLION_EST_ID || {}, W.KRILLION_EST_DL);
const BY = new Map(POOL.map((x) => [x.id, x]));
// všechny otázky Odhadu (i mimo banku Denního ponoru): ID → řádek (kalibrace z běžného Odhadu)
export const EST = new Map();
for (const row of W.KRILLION_EST || []) if (row[3] > 0) EST.set(DAILY.idOf(row, W.KRILLION_EST_ID || {}), row);
export const TTL_S = 120 * 86400;
const obj = (r) => { if (!r) return {}; if (Array.isArray(r)) { const o = {}; for (let i = 0; i < r.length; i += 2) o[r[i]] = r[i + 1]; return o; } return r; };
const parse = (s) => { try { return JSON.parse(s); } catch (e) { return null; } };
export const guestPid = (gid) => "g" + sha("g|" + gid).slice(0, 16); // stejné jako host ve výzvě (api/challenge.js)
export const gidOk = (g) => typeof g === "string" && /^[A-Za-z0-9_-]{16,64}$/.test(g);
export const pidOk = (p) => typeof p === "string" && (/^g[A-Za-z0-9_-]{16}$/.test(p) || /^u:[^\s]{1,40}$/.test(p));
// hádanky, které jde hrát (místní datum hráče je UTC −12 h až +14 h; dohrání těsně po půlnoci → o den víc zpátky)
export function nOk(n, now = Date.now(), back = 1) { const c = DAILY.numUTC(now); return Number.isInteger(n) && n >= 1 && n >= c - back && n <= c + 1; }

/* ---------- kalibrace obtížnosti ---------- */
export const LOG_MAX = 5000; // nejvýš tolik her Odhadu za jedno sloučení (zbytek příště)
const CLOSED = 4; // hádanka n je uzavřená (už nejde odeslat), když vzniká sada n + CLOSED
const calAdd = (q, id, b, k = 1) => { if (!EST.has(id) || !(k > 0)) return; const c = q[id] || (q[id] = Array(DAILY.CN).fill(0)); c[DAILY.cBin(b)] += k; };
export const calParse = (raw) => { const o = parse(raw); return o && typeof o === "object" && o.q && typeof o.q === "object" ? o : { d: 0, q: {} }; };
// položka qa:log „ID.pásmo …“ → do počtů
export function calLog(q, entry) { for (const t of String(entry || "").split(" ")) { const i = t.lastIndexOf("."), b = +t.slice(i + 1); if (i > 0 && Number.isInteger(b) && b >= 0 && b <= DAILY.QB + 1) calAdd(q, t.slice(0, i), b); } }
// statistiky hádanky (dl:a:<n>: q<i>.<pásmo> = počet) → do počtů otázek sady
export function calDay(q, ids, agg) { for (const k in agg || {}) { if (k[0] !== "q") continue; const [i, b] = k.slice(1).split(".").map(Number), c = +agg[k] || 0; if (ids[i] && Number.isInteger(b) && b >= 0 && b <= DAILY.QB + 1) calAdd(q, ids[i], b, c); } }
let CAL = null; // {at, v} – paměť instance (přehled správce)
// sloučení odpovědí do qa (jednou denně, při vzniku sady hádanky n); vrací počty {ID: [pásma]}
export async function calibrate(r, n) {
  if (!(await r.set("qa:lk", "1", { nx: true, ex: 60 }))) return calParse(await r.get("qa")).q; // právě slučuje jiná instance
  const [raw, log] = await r.pipe([["get", "qa"], ["lrange", "qa:log", 0, LOG_MAX - 1]]);
  const C = calParse(raw), days = [];
  for (let k = Math.max(1, (+C.d || 0) + 1); k <= n - CLOSED && days.length < 30; k++) days.push(k);
  const out = days.length ? await r.pipe(days.flatMap((k) => [["get", "dl:q:" + k], ["hgetall", "dl:a:" + k]])) : [];
  days.forEach((k, i) => { const ids = parse(out[2 * i]); if (Array.isArray(ids)) calDay(C.q, ids, obj(out[2 * i + 1])); C.d = k; });
  const L = Array.isArray(log) ? log : [];
  for (const e of L) calLog(C.q, e);
  if (days.length || L.length) await r.pipe([["set", "qa", JSON.stringify(C)], ...(L.length ? [["ltrim", "qa:log", L.length, -1]] : [])]);
  CAL = { at: Date.now(), v: C.q };
  return C.q;
}
// počty pro přehled správce: z paměti instance (5 min), jinak jeden GET
async function calRead(r) { if (CAL && Date.now() - CAL.at < 300e3) return CAL.v; CAL = { at: Date.now(), v: calParse(await r.get("qa")).q }; return CAL.v; }
// odpovědi z jedné hry Odhadu [[ID, tip (0 = bez odpovědi)], …] → jedna položka qa:log (pásmo počítá server z hodnoty v datech)
export function answersEntry(list) {
  if (!Array.isArray(list) || !list.length || list.length > 12) return null;
  const seen = new Set(), out = [];
  for (const x of list) {
    if (!Array.isArray(x) || typeof x[0] !== "string" || !/^[0-9a-z]{1,8}$/.test(x[0]) || seen.has(x[0])) return null;
    const g = x[1], row = EST.get(x[0]);
    if (!(g === 0 || (typeof g === "number" && g > 0 && isFinite(g) && g < 1e18))) return null;
    seen.add(x[0]); if (row) out.push(x[0] + "." + DAILY.qBand(g, row[3]));
  }
  return out.length ? out.join(" ") : null;
}
export async function logAnswers(r, list) { const e = answersEntry(list); if (!e) return false; await r.rpush("qa:log", e); return true; }
// předpokládaná obtížnost uložená při výběru („35r0“, „79m84“) → {h, s, n}
const predOf = (v) => { const m = /^(\d{1,3})([rm])(\d{1,9})$/.exec(String(v || "")); return m ? { h: +m[1] / 100, s: m[2], n: +m[3] } : null; };

/* ---------- sada otázek dne ---------- */
const SETS = new Map(); // n → [ID] (paměť instance; sada se po vzniku nemění)
export async function daySet(r, n) {
  if (SETS.has(n)) return SETS.get(n);
  let ids = parse(await r.get("dl:q:" + n));
  if (!Array.isArray(ids)) {
    const used = obj(await r.hgetall("dl:used"));
    let cal = {};
    try { cal = await calibrate(r, n); } catch (e) { console.error("calibrate", e && e.message); } // kalibrace nesmí zastavit hru
    const pick = DAILY.pick(n, POOL, used, cal);
    if (await r.set("dl:q:" + n, JSON.stringify(pick), { nx: true })) {
      ids = pick;
      // předpokládaná obtížnost v době výběru (přehled správce porovná s naměřenou)
      const pred = {}; pick.forEach((id, i) => { const x = BY.get(id), h = DAILY.hardness(x, cal); pred["p" + i] = Math.round(h.h * 100) + h.s + h.n; });
      // otázky jsou použité; statistiky a hráči dne vzniknou hned s platností (HINCRBY/HSETNX pak TTL nemění)
      await r.pipe([["hset", "dl:used", Object.fromEntries(pick.map((id) => [id, String(n)]))], ["hset", "dl:a:" + n, Object.assign({ z: "0" }, pred)], ["expire", "dl:a:" + n, TTL_S], ["hset", "dl:p:" + n, { _: "0" }], ["expire", "dl:p:" + n, TTL_S]]);
    } else ids = parse(await r.get("dl:q:" + n)) || pick; // současně ji vytvořila jiná instance
  }
  SETS.set(n, ids);
  if (SETS.size > 20) SETS.delete(SETS.keys().next().value);
  return ids;
}
// otázky pro klienta: texty ve všech jazycích („cs|en|de“), hodnota, jednotka a poznámka (obtížnost se hráčům neukazuje)
export const rowsOf = (ids) => ids.map((id) => { const x = BY.get(id); if (!x) return null; const [, , q, v, u, note] = x.row; return { id, q, v, u: u || "", no: note || "" }; }).filter(Boolean);
export const valsOf = (ids) => ids.map((id) => (BY.get(id) ? BY.get(id).row[3] : 1));
// odpovědi od klienta: přesně N čísel (0 = bez odpovědi)
export function guesses(g) {
  if (!Array.isArray(g) || g.length !== DAILY.N) return null;
  const o = g.map((x) => (x === null || x === 0 ? 0 : typeof x === "number" && x > 0 && isFinite(x) && x < 1e18 ? x : NaN));
  return o.some((x) => Number.isNaN(x)) ? null : o;
}

/* ---------- výsledek hráče ---------- */
// uložení: jeden pokus (HSETNX), pak jednou pipeline přičtení do statistik + jejich přečtení
// test = hra správce nebo z testovacího nasazení: výsledek se uloží (hráč ho uvidí, kamarádi taky), ale nezapočítá se
// do statistik dne (dl:a – percentily ostatních hráčů, přehled správce, kalibrace obtížnosti); záznam má x: 1
export async function submit(r, n, pid, g, now = Date.now(), extra = [], test = false) {
  const ids = await daySet(r, n), vals = valsOf(ids), gr = DAILY.grade(vals, g);
  let rec = { d: gr.d, g, t: now };
  if (test) rec.x = 1;
  const isNew = await r.hsetnx("dl:p:" + n, pid, JSON.stringify(rec));
  let out;
  if (isNew && !test) {
    out = await r.pipe([["hincrby", "dl:a:" + n, "d" + gr.d, 1], ...gr.b.map((b, i) => ["hincrby", "dl:a:" + n, "q" + i + "." + b, 1]), ["hgetall", "dl:a:" + n], ...extra]);
    out = out.slice(DAILY.N + 1);
  } else {
    if (!isNew) { const [old] = await r.hmget("dl:p:" + n, [pid]); rec = parse(old) || rec; }
    out = await r.pipe([["hgetall", "dl:a:" + n], ...extra]);
  }
  const agg = obj(out[0]), mine = DAILY.grade(vals, rec.g), st = DAILY.summary(agg, { d: rec.d, b: mine.b });
  if (isNew && !rec.x && st.n === 1) { rec.f = 1; await r.hset("dl:p:" + n, { [pid]: JSON.stringify(rec) }); } // první hráč dne
  return { rec, s: mine.s, st, rest: out.slice(1), isNew };
}
// pro klienta bez přehledu úspěšnosti otázek (ten je jen pro správce)
export const pub = (st) => { const o = Object.assign({}, st); delete o.qs; return o; };

/* ---------- přehled pro správce (/admin) ---------- */
export const SETS_SHOWN = 7; // otázky posledních 7 hádanek s předpokládanou a naměřenou obtížností
// hádanky posledních 30 dní: hráči, průměrná a mediánová hloubka; otázky posledních hádanek: úspěšnost a obtížnost
// (předpoklad v době výběru × naměřená ten den × naměřená celkem z Odhadu i Denního ponoru) a shoda ruční obtížnosti s měřením
export async function adminDaily(r, todayN) {
  const ns = []; for (let n = Math.max(1, todayN - 29); n <= todayN; n++) ns.push(n);
  if (!ns.length || todayN < 1) return { today: todayN, days: [], q: [], sets: [], cal: calSummary({}) };
  const sn = ns.slice(-SETS_SHOWN);
  const out = await r.pipe([...ns.map((n) => ["hgetall", "dl:a:" + n]), ...sn.map((n) => ["get", "dl:q:" + n])]);
  const cal = await calRead(r), A = ns.map((n, i) => obj(out[i]));
  const days = ns.map((n, i) => { const s = DAILY.summary(A[i], null); return { n, d: DAILY.dateOf(n), u: s.n, avg: s.avg, med: s.med, qs: s.qs }; });
  const cs = (s) => String(s || "").split("|")[0];
  const sets = sn.map((n, j) => {
    const ids = parse(out[ns.length + j]) || [], k = ns.indexOf(n), agg = A[k], qs = days[k].qs;
    const q = ids.map((id, i) => {
      const x = BY.get(id), row = x ? x.row : EST.get(id) || [];
      // předpoklad: uložený při výběru; hádanky z doby před kalibrací měly obtížnost z odhadu podle oboru a hodnoty (dlLevel)
      const p = predOf(agg["p" + i]) || (row.length ? { h: DAILY.PRIOR[DAILY.dlLevel(row[0], row[3], row[6])], s: "o", n: 0 } : null);
      const day = qs[i] || { t: 0 }, all = DAILY.calStat(cal[id]);
      return Object.assign({ id, q: cs(row[2]), v: row[3] || 0, u: cs(row[4]), p, all: { n: all.n, ok25: all.ok25, med: all.med, h: all.h }, cur: x ? DAILY.PRIOR[x.lvl] : null }, day);
    });
    return { n, q };
  }).reverse(); // nejnovější první
  for (const d of days) delete d.qs;
  return { today: todayN, days, q: sets.length && sets[0].n === todayN ? sets[0].q : [], sets, cal: calSummary(cal) };
}
// shoda ruční obtížnosti s naměřenou u otázek banky s aspoň CAL_MIN odpověďmi (+ největší rozdíly k opravě tabulky)
export function calSummary(cal) {
  const L = [];
  let answers = 0, withData = 0;
  for (const x of POOL) {
    const st = DAILY.calStat(cal[x.id]); if (!st.n) continue; answers += st.n; withData++;
    if (st.n < DAILY.CAL_MIN) continue;
    const p = DAILY.PRIOR[x.lvl]; L.push({ id: x.id, q: String(x.row[2]).split("|")[0], p, h: st.h, n: st.n, ok25: st.ok25, med: st.med, same: DAILY.hCls(p) === DAILY.hCls(st.h) });
  }
  const mae = L.length ? L.reduce((a, x) => a + Math.abs(x.h - x.p), 0) / L.length : null;
  const off = L.slice().sort((a, b) => Math.abs(b.h - b.p) - Math.abs(a.h - a.p)).slice(0, 8);
  return { pool: POOL.length, withData, answers, n: L.length, agree: L.length ? L.filter((x) => x.same).length / L.length : null, mae, off, min: DAILY.CAL_MIN, th: DAILY.TH };
}
// smazání účtu: výsledky hráče z hádanek v platnosti (statistiky dne jsou anonymní a zůstanou)
export async function forgetDaily(r, key, now = Date.now()) {
  const c = DAILY.numUTC(now), cmds = [];
  for (let n = Math.max(1, c - 125); n <= c + 1; n++) cmds.push(["hdel", "dl:p:" + n, "u:" + key]);
  if (cmds.length) await r.pipe(cmds);
}
