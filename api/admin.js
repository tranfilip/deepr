// Deepr – přehled statistik pro správce (stránka /admin). Heslo je jen v proměnné prostředí ADMIN_PASSWORD (Vercel),
// nikdy v kódu ani v prohlížeči. Bez ní je endpoint vypnutý (503).
//   POST /api/admin {action:"login", pass} → ověří heslo, nastaví cookie pn_adm (podepsaná, HttpOnly, 12 h) a vrátí statistiky
//   GET  /api/admin → statistiky (jen s platnou cookie)
//   POST /api/admin {action:"logout"} → smaže cookie
// Limity: 5 pokusů o heslo / 15 min z jedné IP a 30 / h celkem; statistiky max. 20× za minutu.
// Spotřeba: jedno obnovení ≈ 95 příkazů ve dvou pipeline (30 HGETALL + 30 SCARD + PFCOUNT/SINTERCARD po dnech, SUNIONSTORE+DEL
// pro přesné 7/30 dní) + SCAN/MGET účtů (≈ 1 + účty/10).
import { db, handler, send, fail, readJson, clientIp, limit, memLimit, cookies, sign, unsign, sha, safeEq, sleep, parseUser } from "./_lib/core.js";
import { dayOf, lastDays } from "./_lib/stats.js";
import { DAILY, adminDaily } from "./_lib/daily.js";

const ACOOKIE = "pn_adm", HOURS = 12;
const pw = () => String(process.env.ADMIN_PASSWORD || "");
const tag = () => sha("deepr-admin|" + pw()).slice(0, 16); // změna hesla zneplatní všechna přihlášení
const setCookie = (v, age) => `${ACOOKIE}=${v}; Path=/api/admin; Max-Age=${age}; HttpOnly; Secure; SameSite=Strict`;
const H = { "X-Robots-Tag": "noindex, nofollow" };
function authed(req) {
  const t = unsign(cookies(req)[ACOOKIE]);
  return !!(t && t.adm === 1 && t.x > Date.now() && typeof t.h === "string" && safeEq(t.h, tag()));
}

export default handler(async (req, res) => {
  if (pw().length < 8) fail(503, "admin.off");
  if (req.method === "GET") {
    if (!authed(req)) fail(401, "admin.auth");
    memLimit("adm:" + clientIp(req), 20, 60000);
    return send(res, 200, await stats(await db()), H);
  }
  if (req.method !== "POST") fail(405, "method");
  const b = await readJson(req, 1024);
  if (b.action === "logout") return send(res, 200, { ok: true }, Object.assign({ "Set-Cookie": setCookie("", 0) }, H));
  if (b.action !== "login") fail(400, "action");
  const r = await db(), ip = clientIp(req);
  await limit(r, "rl:ad:" + ip, 5, 900);
  await limit(r, "rl:ad", 30, 3600);
  // porovnání hashů v konstantním čase (délka hesla neprozradí nic)
  if (typeof b.pass !== "string" || !safeEq(sha(b.pass.slice(0, 500)), sha(pw()))) { await sleep(400); fail(401, "admin.bad"); }
  const c = sign({ adm: 1, x: Date.now() + HOURS * 3600e3, h: tag() });
  return send(res, 200, await stats(r), Object.assign({ "Set-Cookie": setCookie(c, HOURS * 3600) }, H));
});

const obj = (r) => { if (!r) return {}; if (Array.isArray(r)) { const o = {}; for (let i = 0; i < r.length; i += 2) o[r[i]] = r[i + 1]; return o; } return r; };
const num = (v) => Math.max(0, +v || 0);
const parse = (s) => { try { return JSON.parse(s); } catch (e) { return null; } };

export async function stats(r, now = Date.now()) {
  const days = lastDays(30, now), today = days[29], d7 = days.slice(-7);
  // 1. krok: denní agregace, velikosti denních množin (SCARD), HLL na sjednocení (7/30 dní, celkem)
  const out = await r.pipe([
    ...days.map((d) => ["hgetall", "st:d:" + d]),
    ["hgetall", "st:t"],
    ...days.map((d) => ["scard", "st:s:" + d]),
    ["pfcount", ...d7.map((d) => "st:u:" + d)],
    ["pfcount", ...days.map((d) => "st:u:" + d)],
    ["pfcount", "st:u"],
  ]);
  let i = 0;
  const D = days.map(() => obj(out[i++])), T = obj(out[i++]);
  const S = days.map(() => num(out[i++])), u7 = num(out[i++]), u30 = num(out[i++]), uAll = num(out[i++]);
  // Denní množina st:s: je úplná až od dne PO nasazení: v den nasazení (s0) obsahuje jen hráče od nasazení.
  // s0 = první den s množinou; uloží se jednou do st:t (HSETNX), protože starší množiny po 35 dnech vyprší.
  let s0 = typeof T.s0 === "string" ? T.s0 : null;
  const cmds = [];
  if (!s0) { const k0 = S.findIndex((v) => v > 0); if (k0 >= 0) { s0 = days[k0]; cmds.push(["hsetnx", "st:t", "s0", s0]); } }
  const full = days.map((d, k) => !!s0 && d > s0);
  // hráči za 7 a 30 dní: přesně (SUNIONSTORE do dočasného klíče, vrací velikost; hned DEL), když jsou všechny dny okna úplné;
  // jinak HLL (odchylka ~1 %, u malých počtů mohl vyjít 7denní počet menší než přesný dnešní)
  const tmp = "st:tmp:" + Date.now().toString(36) + Math.random().toString(36).slice(2, 8), ex7 = full.slice(-7).every(Boolean), ex30 = full.every(Boolean);
  if (ex7) cmds.push(["sunionstore", tmp + ":7", ...d7.map((d) => "st:s:" + d)], ["del", tmp + ":7"]);
  if (ex30) cmds.push(["sunionstore", tmp + ":30", ...days.map((d) => "st:s:" + d)], ["del", tmp + ":30"]);
  // 2. krok: hráči dne = množina, je-li úplná; jinak HLL (statGame zapisuje do obou → HLL dne je nadmnožinou množiny,
  // sjednocení HLL a množiny = HLL, max() jen pojistka); návratnost jen z úplných množin (přesný průnik SINTERCARD)
  days.forEach((d, k) => { if (!full[k]) cmds.push(["pfcount", "st:u:" + d]); });
  for (let k = 0; k < 29; k++) if (full[k]) cmds.push(["sintercard", ["st:s:" + days[k], "st:s:" + days[k + 1]]]);
  const out2 = cmds.length ? await r.pipe(cmds) : [];
  let j2 = cmds.length && cmds[0][0] === "hsetnx" ? 1 : 0;
  const x7 = ex7 ? num(out2[j2]) : null; if (ex7) j2 += 2;
  const x30 = ex30 ? num(out2[j2]) : null; if (ex30) j2 += 2;
  const U = days.map((d, k) => (full[k] ? S[k] : Math.max(S[k], num(out2[j2++]))));
  const back = []; // null = data se teprve sbírají (den bez úplné množiny)
  for (let k = 0; k < 29; k++) back.push(full[k] ? Math.min(U[k], num(out2[j2++])) : null);
  const g = D.map((o) => num(o.g)), sum = (a) => a.reduce((x, y) => x + y, 0);
  const P7 = x7 ?? Math.max(u7, U[29]), P30 = x30 ?? Math.max(u30, P7), PAll = Math.max(uAll, P30); // pojistka: celkem ≥ 30 dní ≥ 7 dní ≥ dnes
  // první den okna se statistikami (statistiky běží od 10. 12. 2026 – dny před ním nejsou nuly, ale „bez dat“) a průměry
  // jen přes ukončené dny (dnešek ještě běží)
  const f0 = g.findIndex((v, k) => v > 0 || U[k] > 0), first = f0 >= 0 ? days[f0] : today, done = f0 >= 0 ? days.slice(f0, 29).map((d, k) => k + f0) : [];
  const avgOf = (a) => (done.length ? sum(done.map((k) => a[k])) / done.length : null);
  const byMode = { hl: num(T["g:hl"]), est: num(T["g:est"]), dl: num(T["g:dl"]) }, byLang = { cs: num(T["l:cs"]), en: num(T["l:en"]), de: num(T["l:de"]) };
  const gAll = byMode.hl + byMode.est + byMode.dl, g30 = sum(g);
  // návratnost: hráči dne d, kteří hráli i v den d+1; jen dvojice, kde oba dny už skončily (d ≤ předevčírem) a d má úplnou množinu
  let base = 0, bk = 0;
  for (let k = 0; k < 28; k++) { if (back[k] == null || !U[k]) continue; base += U[k]; bk += back[k]; }
  const rdays = [];
  for (let k = 14; k < 28; k++) rdays.push({ d: days[k], u: U[k], back: back[k], pending: back[k] == null });

  // účty a rekordy: přímo z uložených účtů (započítá i ty z doby před statistikami)
  const keys = [];
  let cur = "0", guard = 0;
  do { const [n, ks] = await r.scan(cur, "u:*", 1000); cur = n; for (const k of ks) if (k.startsWith("u:")) keys.push(k.slice(2)); } while (cur !== "0" && ++guard < 500);
  const set7 = new Set(d7), set30 = new Set(days), acc = { total: keys.length, today: 0, d7: 0, d30: 0 }, best = { hl: [], est: [] };
  for (let j = 0; j < keys.length; j += 10) { // data účtu mohou být velká (paměť otázek) → po 10
    const part = keys.slice(j, j + 10), vals = await r.mget([...part.map((k) => "u:" + k), ...part.map((k) => "d:" + k)]);
    part.forEach((k, x) => {
      const u = parseUser(vals[x]), d = parse(vals[part.length + x]);
      if (u && u.ct) { const day = dayOf(u.ct); if (day === today) acc.today++; if (set7.has(day)) acc.d7++; if (set30.has(day)) acc.d30++; }
      const name = String((u && u.n) || k).slice(0, 20);
      for (const m of ["hl", "est"]) { const v = d && d[m] && num(d[m].best); if (v > 0) best[m].push({ n: name, d: Math.round(v) }); }
    });
  }
  for (const m of ["hl", "est"]) best[m] = best[m].sort((a, b) => b.d - a.d || a.n.localeCompare(b.n)).slice(0, 10);

  return {
    at: now, today,
    first, // první den se statistikami v okně 30 dní (dřív se nesbíraly)
    players: { today: U[29], d7: P7, d30: P30, total: PAll, exact7: ex7, exact30: ex30, avgDay: avgOf(U), avgDays: done.length },
    games: { today: g[29], d7: sum(g.slice(-7)), d30: g30, total: gAll, avgDay: avgOf(g), avgDays: done.length },
    accounts: acc,
    challenges: { total: num(T.c), players: num(T.cp), d30: sum(D.map((o) => num(o.c))), players30: sum(D.map((o) => num(o.cp))) },
    days: days.map((d, k) => ({ d, g: g[k], u: U[k] })),
    byMode, byLang,
    perPlayer: { total: PAll ? gAll / PAll : 0, d30: P30 ? g30 / P30 : 0 },
    retention: {
      rate: base ? bk / base : null, back: bk, base, approx: false, pending: !base, since: s0,
      // průběžně: včerejší hráči, kteří už dnes hráli (jen s úplnou množinou včerejška)
      today: { back: back[28], base: U[28], rate: back[28] != null && U[28] ? back[28] / U[28] : null, approx: false, pending: back[28] == null },
      days: rdays, // posledních 14 dokončených dvojic (den → další den); pending = sbírá se
    },
    best,
    daily: await adminDaily(r, DAILY.numOfDate(today)), // Denní ponor: hráči, průměr a medián po dnech, úspěšnost dnešních otázek (≈ 31 příkazů)
  };
}
