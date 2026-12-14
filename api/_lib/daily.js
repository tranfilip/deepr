// Deepr – Denní ponor na serveru: sada otázek dne, uložení výsledku, souhrn pro hráče a přehled pro správce.
// Pravidla (číslo hádanky, banka, výběr, hodnocení, souhrn) jsou ve sdíleném src/denni-pravidla.js (globalThis.DEEPR_DAILY).
// Redis (předpona dl:):
//   dl:q:<n>    = JSON pole ID otázek hádanky n (vznikne jednou, SET NX; pak se jen čte – a v paměti instance)
//   dl:used     = hash {ID otázky: číslo hádanky} – otázka z denního ponoru se do něj znovu nedostane
//   dl:a:<n>    = hash statistik dne: d<hloubka> = počet hráčů s touto hloubkou, q<i>.<pásmo> = počet odpovědí (TTL 120 dní)
//   dl:p:<n>    = hash hráčů dne: {ID hráče: JSON {d, g, t, f?}} – jeden pokus (HSETNX), žebříček kamarádů (HMGET) (TTL 120 dní)
// ID hráče: přihlášený „u:<jméno malými>“, host „g“ + hash jeho tajného ID zařízení (stejné jako ve výzvách → soupeři z výzev).
import "./okno.js";
import "../../data/estimates.js";
import "../../src/denni-pravidla.js";
import { sha } from "./core.js";
export const DAILY = globalThis.DEEPR_DAILY;
const W = globalThis.window;
export const POOL = DAILY.pool(W.KRILLION_EST || [], W.KRILLION_EST_ID || {});
const BY = new Map(POOL.map((x) => [x.id, x]));
export const TTL_S = 120 * 86400;
const obj = (r) => { if (!r) return {}; if (Array.isArray(r)) { const o = {}; for (let i = 0; i < r.length; i += 2) o[r[i]] = r[i + 1]; return o; } return r; };
const parse = (s) => { try { return JSON.parse(s); } catch (e) { return null; } };
export const guestPid = (gid) => "g" + sha("g|" + gid).slice(0, 16); // stejné jako host ve výzvě (api/challenge.js)
export const gidOk = (g) => typeof g === "string" && /^[A-Za-z0-9_-]{16,64}$/.test(g);
export const pidOk = (p) => typeof p === "string" && (/^g[A-Za-z0-9_-]{16}$/.test(p) || /^u:[^\s]{1,40}$/.test(p));
// hádanky, které jde hrát (místní datum hráče je UTC −12 h až +14 h; dohrání těsně po půlnoci → o den víc zpátky)
export function nOk(n, now = Date.now(), back = 1) { const c = DAILY.numUTC(now); return Number.isInteger(n) && n >= 1 && n >= c - back && n <= c + 1; }

/* ---------- sada otázek dne ---------- */
const SETS = new Map(); // n → [ID] (paměť instance; sada se po vzniku nemění)
export async function daySet(r, n) {
  if (SETS.has(n)) return SETS.get(n);
  let ids = parse(await r.get("dl:q:" + n));
  if (!Array.isArray(ids)) {
    const used = obj(await r.hgetall("dl:used"));
    const pick = DAILY.pick(n, POOL, used);
    if (await r.set("dl:q:" + n, JSON.stringify(pick), { nx: true })) {
      ids = pick;
      // otázky jsou použité; statistiky a hráči dne vzniknou hned s platností (HINCRBY/HSETNX pak TTL nemění)
      await r.pipe([["hset", "dl:used", Object.fromEntries(pick.map((id) => [id, String(n)]))], ["hset", "dl:a:" + n, { z: "0" }], ["expire", "dl:a:" + n, TTL_S], ["hset", "dl:p:" + n, { _: "0" }], ["expire", "dl:p:" + n, TTL_S]]);
    } else ids = parse(await r.get("dl:q:" + n)) || pick; // současně ji vytvořila jiná instance
  }
  SETS.set(n, ids);
  if (SETS.size > 20) SETS.delete(SETS.keys().next().value);
  return ids;
}
// otázky pro klienta: texty ve všech jazycích („cs|en|de“), hodnota, jednotka, poznámka a obtížnost
export const rowsOf = (ids) => ids.map((id) => { const x = BY.get(id); if (!x) return null; const [, , q, v, u, note] = x.row; return { id, l: x.lvl, q, v, u: u || "", no: note || "" }; }).filter(Boolean);
export const valsOf = (ids) => ids.map((id) => (BY.get(id) ? BY.get(id).row[3] : 1));
// odpovědi od klienta: přesně N čísel (0 = bez odpovědi)
export function guesses(g) {
  if (!Array.isArray(g) || g.length !== DAILY.N) return null;
  const o = g.map((x) => (x === null || x === 0 ? 0 : typeof x === "number" && x > 0 && isFinite(x) && x < 1e18 ? x : NaN));
  return o.some((x) => Number.isNaN(x)) ? null : o;
}

/* ---------- výsledek hráče ---------- */
// uložení: jeden pokus (HSETNX), pak jednou pipeline přičtení do statistik + jejich přečtení
export async function submit(r, n, pid, g, now = Date.now(), extra = []) {
  const ids = await daySet(r, n), vals = valsOf(ids), gr = DAILY.grade(vals, g);
  let rec = { d: gr.d, g, t: now };
  const isNew = await r.hsetnx("dl:p:" + n, pid, JSON.stringify(rec));
  let out;
  if (isNew) {
    out = await r.pipe([["hincrby", "dl:a:" + n, "d" + gr.d, 1], ...gr.b.map((b, i) => ["hincrby", "dl:a:" + n, "q" + i + "." + b, 1]), ["hgetall", "dl:a:" + n], ...extra]);
    out = out.slice(DAILY.N + 1);
  } else {
    const [old] = await r.hmget("dl:p:" + n, [pid]);
    rec = parse(old) || rec;
    out = await r.pipe([["hgetall", "dl:a:" + n], ...extra]);
  }
  const agg = obj(out[0]), mine = DAILY.grade(vals, rec.g), st = DAILY.summary(agg, { d: rec.d, b: mine.b });
  if (isNew && st.n === 1) { rec.f = 1; await r.hset("dl:p:" + n, { [pid]: JSON.stringify(rec) }); } // první hráč dne
  return { rec, s: mine.s, st, rest: out.slice(1), isNew };
}
// pro klienta bez přehledu úspěšnosti otázek (ten je jen pro správce)
export const pub = (st) => { const o = Object.assign({}, st); delete o.qs; return o; };

/* ---------- přehled pro správce (/admin) ---------- */
// hádanky posledních 30 dní: hráči, průměrná a mediánová hloubka; u dnešní úspěšnost jednotlivých otázek
export async function adminDaily(r, todayN) {
  const ns = []; for (let n = Math.max(1, todayN - 29); n <= todayN; n++) ns.push(n);
  if (!ns.length || todayN < 1) return { today: todayN, days: [], q: [] };
  const out = await r.pipe([...ns.map((n) => ["hgetall", "dl:a:" + n]), ["get", "dl:q:" + todayN]]);
  const days = ns.map((n, i) => { const s = DAILY.summary(obj(out[i]), null); return { n, d: DAILY.dateOf(n), u: s.n, avg: s.avg, med: s.med, qs: s.qs }; });
  const ids = parse(out[ns.length]) || [], tq = days[days.length - 1].qs;
  const q = ids.map((id, i) => { const x = BY.get(id), row = x ? x.row : [], cs = (s) => String(s || "").split("|")[0]; return Object.assign({ id, lvl: x ? x.lvl : 0, q: cs(row[2]), v: row[3] || 0, u: cs(row[4]) }, tq[i] || {}); }); // t = odpovědí, ok25 / ok2 = podíl do ±25 % / do 2×, none = bez odpovědi
  for (const d of days) delete d.qs;
  return { today: todayN, days, q };
}
// smazání účtu: výsledky hráče z hádanek v platnosti (statistiky dne jsou anonymní a zůstanou)
export async function forgetDaily(r, key, now = Date.now()) {
  const c = DAILY.numUTC(now), cmds = [];
  for (let n = Math.max(1, c - 125); n <= c + 1; n++) cmds.push(["hdel", "dl:p:" + n, "u:" + key]);
  if (cmds.length) await r.pipe(cmds);
}
