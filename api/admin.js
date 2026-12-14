// Deepr – přehled statistik pro správce (stránka /admin). Heslo je jen v proměnné prostředí ADMIN_PASSWORD (Vercel),
// nikdy v kódu ani v prohlížeči. Bez ní je endpoint vypnutý (503).
//   POST /api/admin {action:"login", pass} → ověří heslo, nastaví cookie pn_adm (podepsaná, HttpOnly, 12 h) a vrátí statistiky
//   GET  /api/admin → statistiky (jen s platnou cookie)
//   POST /api/admin {action:"logout"} → smaže cookie
// Limity: 5 pokusů o heslo / 15 min z jedné IP a 30 / h celkem; statistiky max. 20× za minutu.
// Spotřeba: jedno obnovení ≈ 93 příkazů ve dvou pipeline (dokud nemají všechny dny množinu st:s:, až ≈ 123) + SCAN/MGET účtů (≈ 1 + účty/10).
import { db, handler, send, fail, readJson, clientIp, limit, memLimit, cookies, sign, unsign, sha, safeEq, sleep, parseUser } from "./_lib/core.js";
import { dayOf, lastDays } from "./_lib/stats.js";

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
  // 1. krok: denní agregace, přesné počty z denních množin (SCARD), HLL jen na sjednocení (7/30 dní, celkem)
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
  // 2. krok: dny bez množiny (před jejím zavedením) → odhad z HLL; návratnost dvojic (den, další den) včetně (včera, dnes):
  // den s množinou = přesný průnik SINTERCARD, jinak odhad |A| + |B| − |A ∪ B| z HLL
  const est = days.map((d, k) => !S[k]), cmds = [];
  days.forEach((d, k) => { if (est[k]) cmds.push(["pfcount", "st:u:" + d]); });
  for (let k = 0; k < 29; k++) cmds.push(est[k] ? ["pfcount", "st:u:" + days[k], "st:u:" + days[k + 1]] : ["sintercard", ["st:s:" + days[k], "st:s:" + days[k + 1]]]);
  const out2 = await r.pipe(cmds);
  let j2 = 0;
  const U = days.map((d, k) => (est[k] ? num(out2[j2++]) : S[k]));
  const back = [];
  for (let k = 0; k < 29; k++) {
    const v = num(out2[j2++]), a = U[k];
    back.push(est[k] ? Math.min(a, Math.max(0, a + U[k + 1] - v)) : Math.min(a, v));
  }
  const g = D.map((o) => num(o.g)), sum = (a) => a.reduce((x, y) => x + y, 0);
  const byMode = { hl: num(T["g:hl"]), est: num(T["g:est"]) }, byLang = { cs: num(T["l:cs"]), en: num(T["l:en"]), de: num(T["l:de"]) };
  const gAll = byMode.hl + byMode.est, g30 = sum(g);
  // návratnost: dny za posledních 30 bez dneška (dvojice končí včerejškem → dneškem není hotová)
  let base = 0, bk = 0, approx = false;
  for (let k = 0; k < 28; k++) { if (!U[k]) continue; base += U[k]; bk += back[k]; if (est[k]) approx = true; }
  const rdays = [];
  for (let k = 14; k < 28; k++) rdays.push({ d: days[k], u: U[k], back: back[k], approx: est[k] && U[k] > 0 });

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
    players: { today: U[29], d7: u7, d30: u30, total: uAll },
    games: { today: g[29], d7: sum(g.slice(-7)), d30: g30, total: gAll },
    accounts: acc,
    challenges: { total: num(T.c), players: num(T.cp), d30: sum(D.map((o) => num(o.c))), players30: sum(D.map((o) => num(o.cp))) },
    days: days.map((d, k) => ({ d, g: g[k], u: U[k] })),
    byMode, byLang,
    perPlayer: { total: uAll ? gAll / uAll : 0, d30: u30 ? g30 / u30 : 0 },
    retention: {
      rate: base ? bk / base : null, back: bk, base, approx,
      // průběžně: včerejší hráči, kteří už dnes hráli
      today: { back: back[28], base: U[28], rate: U[28] ? back[28] / U[28] : null, approx: est[28] && U[28] > 0 },
      days: rdays, // posledních 14 dokončených dvojic (den → další den)
    },
    best,
  };
}
