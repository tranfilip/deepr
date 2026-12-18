// Test čísel přehledu správce (api/admin.js stats()) proti skutečnosti spočítané přímo ze seznamu událostí:
// 30 dní, statistiky spuštěné 10. 12., denní množiny hráčů až od poledne 14. 12. (jako v produkci), hry kolem půlnoci
// (UTC vs. Europe/Prague), hráč s účtem na dvou zařízeních, testovací nasazení, Denní ponor s testovací hrou správce,
// účty a rekordy. Nakonec nezávislý přepočet scripts/stats-verify.js nesmí najít rozdíl.
// Spuštění: node tests/stats.test.js (součást npm test); SHOW=1 vypíše přehled a skutečnost vedle sebe.
import { memRedis } from "../api/_lib/memredis.js";
import { setDb } from "../api/_lib/core.js";
import { statGame, playerKey, statsOff, statsWarnings } from "../api/_lib/stats.js";
import { stats } from "../api/admin.js";
import statsHandler from "../api/stats.js";
import { DAILY, submit, daySet } from "../api/_lib/daily.js";
import { verify } from "../scripts/stats-verify.js";

let fail = 0;
const check = (ok, msg) => { if (!ok) { fail++; console.log("✗ " + msg); } };
const R = memRedis(), r = setDb(R);
const PRG = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Prague", year: "numeric", month: "2-digit", day: "2-digit" });
const pday = (ms) => PRG.format(new Date(ms));
const NOW = Date.parse("2026-12-18T10:30:00Z"); // 11:30 v Praze
const SETS_FROM = Date.parse("2026-12-14T12:00:00Z"); // nasazení denních množin uprostřed dne
const START = Date.parse("2026-12-10T08:00:00Z"); // spuštění statistik

// pseudonáhodně, ale pokaždé stejně
let seed = 7; const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const MODES = ["hl", "est", "dl"], LANGS = ["cs", "en", "de"];
// osoby: 40 anonymních zařízení, 3 hráči s účtem (každý na 2 zařízeních); id = osoba, dev = ID zařízení
const people = [];
for (let i = 0; i < 40; i++) people.push({ id: "anon" + String(i).padStart(10, "0"), devs: ["anon" + String(i).padStart(10, "0")] });
for (const nm of ["filip", "petr", "jana"]) people.push({ acct: nm, devs: [nm + "telefon0001", nm + "pocitac0001"] });
const fakeReq = (acct) => ({ headers: acct ? { cookie: "pn_s=" + acct + "~" + "t".repeat(32) } : {} });
for (const p of people) p.key = playerKey(fakeReq(p.acct), p.devs[0]);
check(people[40].key !== people[40].devs[0] && playerKey(fakeReq("filip"), "jinezarizeni01") === people[40].key && playerKey(fakeReq("Filip"), "x") === people[40].key, "hráč s účtem má na všech zařízeních stejné ID");
check(playerKey(fakeReq(null), "anonymniid0001") === "anonymniid0001", "bez přihlášení ID zařízení");

// události: každý den od spuštění náhodně hraje část osob, hodně her kolem půlnoci (22:00–02:00 Prahy)
const ev = [];
for (let t = START; t < NOW; t += 864e5 / 4) {
  for (const p of people) {
    if (rnd() > 0.18) continue;
    const ts = Math.min(NOW - 1000, t + Math.floor(rnd() * 864e5 / 4)), dev = p.devs[Math.floor(rnd() * p.devs.length)];
    const games = 1 + Math.floor(rnd() * 3);
    for (let k = 0; k < games; k++) ev.push({ p, dev, ts: ts + k * 60000, m: MODES[Math.floor(rnd() * 3)], l: LANGS[Math.floor(rnd() * 3)] });
  }
}
for (const h of [21.5, 22.9, 23.2, 23.9]) for (const p of people.slice(0, 6)) ev.push({ p, dev: p.devs[0], ts: Date.parse("2026-12-16T00:00:00Z") + h * 36e5, m: "hl", l: "cs" }); // 22:30–00:54 Prahy
ev.sort((a, b) => a.ts - b.ts);
// zápis jako v produkci: před nasazením množin jen hry + HLL (stará verze statGame)
for (const e of ev) {
  if (e.ts < SETS_FROM) { const d = pday(e.ts); await r.pipe([["hincrby", "st:d:" + d, "g", 1], ["hincrby", "st:t", "g:" + e.m, 1], ["hincrby", "st:t", "l:" + e.l, 1], ["pfadd", "st:u:" + d, e.p.key], ["pfadd", "st:u", e.p.key]]); }
  else await statGame(r, e.p.key, e.m, e.l, e.ts);
}
// testovací nasazení (Vercel Preview) nic nezapisuje
process.env.VERCEL_ENV = "preview";
{
  const before = R.stats.cmds, out = { s: 0 };
  const res = { set statusCode(v) { out.s = v; }, get statusCode() { return out.s; }, setHeader() {}, end() {} };
  const raw = JSON.stringify({ i: "previewzarizeni01", m: "hl", l: "cs" });
  await statsHandler({ method: "POST", url: "/api/stats", headers: { "content-type": "application/json", "content-length": String(raw.length), "x-forwarded-for": "10.9.9.9" }, body: raw, socket: {} }, res);
  check(statsOff() && out.s === 204 && R.stats.cmds === before, "testovací nasazení: 204 bez zápisu do Redisu (" + (R.stats.cmds - before) + " příkazů)");
}
delete process.env.VERCEL_ENV;
check(!statsOff(), "produkce a lokálně se statistiky zapisují");

// účty (jeden založený před statistikami, jeden těsně po půlnoci Prahy) a rekordy
const accts = { filip: Date.parse("2026-11-20T10:00:00Z"), petr: Date.parse("2026-12-17T23:20:00Z"), jana: NOW - 3600e3 };
for (const [n, ct] of Object.entries(accts)) {
  await r.set("u:" + n, JSON.stringify({ n, ct, ss: {} }));
  await r.set("d:" + n, JSON.stringify({ v: 1, hl: { best: n.length * 1000 + 0.4 }, est: { best: n === "jana" ? 0 : 3210 } }));
}
// Denní ponor: hádanky #1–#5, náhodní hráči; dnes navíc testovací hra správce (nesmí se započítat)
const dlTruth = {};
for (let n = 1; n <= 5; n++) {
  const vals = (await daySet(r, n)).map(() => 0), ids = await daySet(r, n), L = [];
  const v = ids.map((id) => { for (const x of DAILY.pool(globalThis.window.KRILLION_EST, globalThis.window.KRILLION_EST_ID || {}, globalThis.window.KRILLION_EST_DL)) if (x.id === id) return x.row[3]; return 1; });
  for (let i = 0; i < 4 + n * 3; i++) {
    const g = v.map((x) => (rnd() < 0.1 ? 0 : x * Math.pow(10, (rnd() - 0.5) * 2)));
    await submit(r, n, "g" + String(n * 100 + i).padStart(16, "0"), g, NOW);
    L.push(DAILY.grade(v, g).d);
  }
  if (n === 5) { const t = await submit(r, n, "u:filip", v, NOW, [], true); check(t.rec.x === 1 && !t.rec.f, "testovací hra správce se uloží s x: 1"); }
  L.sort((a, b) => a - b); dlTruth[n] = { u: L.length, avg: Math.round(L.reduce((a, b) => a + b, 0) / L.length), med: Math.round((L[(L.length - 1) >> 1] + L[L.length >> 1]) / 2) };
  void vals;
}

/* ---------- skutečnost ze seznamu událostí ---------- */
const days = []; { const [y, m, d] = pday(NOW).split("-").map(Number); for (let i = 29; i >= 0; i--) days.push(new Date(Date.UTC(y, m - 1, d - i)).toISOString().slice(0, 10)); }
const per = new Map(days.map((d) => [d, { g: 0, P: new Set() }]));
for (const e of ev) { const x = per.get(pday(e.ts)); if (x) { x.g++; x.P.add(e.p.key); } }
const G = days.map((d) => per.get(d).g), PS = days.map((d) => per.get(d).P), sum = (a) => a.reduce((x, y) => x + y, 0);
const uni = (a) => { const u = new Set(); for (const s of a) for (const x of s) u.add(x); return u.size; };
const s0 = pday(SETS_FROM), first = days.find((d, k) => G[k] > 0), doneK = days.map((d, k) => k).filter((k) => days[k] >= first && k < 29);
let base = 0, back = 0; for (let k = 0; k <= 27; k++) { if (days[k] <= s0) continue; base += PS[k].size; for (const id of PS[k]) if (PS[k + 1].has(id)) back++; }
const truth = {
  gamesToday: G[29], games7: sum(G.slice(23)), games30: sum(G), gamesAll: ev.length,
  playersToday: PS[29].size, players7: uni(PS.slice(23)), players30: uni(PS), playersAll: new Set(ev.map((e) => e.p.key)).size,
  avgGames: sum(doneK.map((k) => G[k])) / doneK.length, avgPlayers: sum(doneK.map((k) => PS[k].size)) / doneK.length,
  retBase: base, retBack: back,
  byMode: Object.fromEntries(MODES.map((m) => [m, ev.filter((e) => e.m === m).length])), byLang: Object.fromEntries(LANGS.map((l) => [l, ev.filter((e) => e.l === l).length])),
};

R.reset();
const s = await stats(r, NOW);
check(R.stats.cmds <= 140, "přehled: nejvýš 140 příkazů Redisu: " + R.stats.cmds);
check(![...R.dump().keys()].some((k) => k.startsWith("st:tmp")), "dočasné klíče sjednocení se smažou");
if (process.env.SHOW) console.log(JSON.stringify({ dashboard: { players: s.players, games: s.games, perPlayer: s.perPlayer, retention: { base: s.retention.base, back: s.retention.back, rate: s.retention.rate }, byMode: s.byMode, byLang: s.byLang, daily: s.daily.days.filter((d) => d.u) }, truth, dlTruth }, null, 1));
check(s.today === "2026-12-18" && s.first === "2026-12-10", "dnešek a první den statistik v čase Prahy: " + s.today + " " + s.first);
check(s.days.every((d, k) => d.d === days[k] && d.g === G[k]), "hry po dnech podle kalendáře Prahy (i hry kolem půlnoci UTC)");
check(s.days.every((d, k) => d.u === PS[k].size), "hráči po dnech (dny před množinami z HLL, ostatní přesně): " + JSON.stringify(s.days.map((d, k) => [d.u, PS[k].size]).filter(([a, b]) => a !== b)));
check(s.games.today === truth.gamesToday && s.games.d7 === truth.games7 && s.games.d30 === truth.games30 && s.games.total === truth.gamesAll, "hry dnes / 7 / 30 / celkem: " + JSON.stringify(s.games));
check(s.players.today === truth.playersToday && s.players.d7 === truth.players7 && s.players.d30 === truth.players30 && s.players.total === truth.playersAll, "hráči dnes / 7 / 30 / celkem: " + JSON.stringify([s.players, truth]));
check(!s.players.exact7 && !s.players.exact30, "7 i 30 dní z HLL (okno zasahuje do dnů bez úplné množiny)");
check(Math.abs(s.games.avgDay - truth.avgGames) < 1e-9 && s.games.avgDays === 8, "průměr her za den jen přes 8 ukončených dní se statistikami: " + s.games.avgDay + " vs " + truth.avgGames);
check(Math.abs(s.players.avgDay - truth.avgPlayers) < 1e-9, "průměr hráčů za ukončený den (DAU pro DAU/MAU)");
check(s.retention.base === truth.retBase && s.retention.back === truth.retBack && s.retention.since === s0, "návratnost jen z úplných dvojic dnů (do předevčírka): " + JSON.stringify([s.retention.base, s.retention.back, truth.retBase, truth.retBack]));
check(s.retention.today.base === PS[28].size && s.retention.today.back === [...PS[28]].filter((x) => PS[29].has(x)).length, "průběžná návratnost včera → dnes");
check(JSON.stringify(s.byMode) === JSON.stringify(truth.byMode) && JSON.stringify(s.byLang) === JSON.stringify(truth.byLang), "rozložení podle režimu a jazyka");
check(Math.abs(s.perPlayer.d30 - truth.games30 / truth.players30) < 1e-9, "her na hráče za 30 dní");
check(s.accounts.total === 3 && s.accounts.today === 2 && s.accounts.d7 === 2 && s.accounts.d30 === 3, "účty: petr založený 18. 12. v 0:20 Prahy patří do dneška: " + JSON.stringify(s.accounts));
check(JSON.stringify(s.best.hl.map((x) => x.d)) === "[5000,4000,4000]" && s.best.est.length === 2, "žebříček z rekordů účtů: " + JSON.stringify(s.best));
for (let n = 1; n <= 5; n++) { const a = s.daily.days.find((d) => d.n === n), t = dlTruth[n]; check(a && a.u === t.u && a.avg === t.avg && a.med === t.med, "Denní ponor #" + n + " bez testovací hry: " + JSON.stringify([a, t])); }
check(statsWarnings(s).length === 0, "kontrola smyslu bez varování: " + statsWarnings(s));
{ // o 4 dny později: celé 7denní okno má úplné množiny → přesné sjednocení (SUNIONSTORE)
  const L = NOW + 4 * 864e5, x = await stats(r, L), w7 = uni(PS.slice(27));
  check(x.players.exact7 && x.players.d7 === w7 && !x.players.exact30, "7 dní přesně ze sjednocení množin: " + x.players.d7 + " vs " + w7);
  const vv = await verify(r, x, L); check(vv.bad === 0, "přepočet o 4 dny později: " + vv.rows.filter((z) => !z[3]).map((z) => z.join(" | ")).join("; "));
}
const v = await verify(r, s, NOW);
for (const x of v.rows) if (!x[3]) console.log("  nesouhlasí: " + x.join(" | "));
check(v.bad === 0 && v.rows.length > 30, "nezávislý přepočet z Redisu souhlasí (" + v.rows.length + " metrik)");

console.log(fail ? `${fail} chyb v testech statistik přehledu` : "Statistiky přehledu správce v pořádku");
process.exit(fail ? 1 : 0);
