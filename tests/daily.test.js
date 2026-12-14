// Testy Denního ponoru: sdílená pravidla (src/denni-pravidla.js) a endpoint api/daily.js s Redisem v paměti.
// Banka jen z univerzálních otázek, deterministický výběr 2/2/2 bez opakování, hodnocení shodné s režimem Odhad, souhrn
// (počet, průměr, medián, pořadí, percentil, histogram, „blíž než“), série dní, jeden pokus, kamarádi, sloučení historie
// s účtem, přehled správce, smazání účtu a spotřeba příkazů Redisu. Spuštění: npm test
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { memRedis } from "../api/_lib/memredis.js";
import { setDb } from "../api/_lib/core.js";
import daily from "../api/daily.js";
import auth from "../api/auth.js";
import sync from "../api/sync.js";
import { POOL, DAILY, adminDaily } from "../api/_lib/daily.js";
import { stats as adminStats } from "../api/admin.js";
import "../src/slouceni.js";

const root = fileURLToPath(new URL("..", import.meta.url));
let fail = 0;
const check = (ok, msg) => { if (!ok) { fail++; console.log("✗ " + msg); } };
const D = DAILY, SYNC = globalThis.DEEPR_SYNC;

/* ---------- 1) pravidla ---------- */
// číslování: #1 = den spuštění, místní datum zařízení
{
  const [y, m, d] = D.EPOCH;
  check(D.numOf(new Date(y, m - 1, d, 0, 0, 1)) === 1 && D.numOf(new Date(y, m - 1, d, 23, 59, 59)) === 1, "#1 = celý den spuštění (místní čas)");
  check(D.numOf(new Date(y, m - 1, d + 1, 0, 0, 0)) === 2 && D.numOf(new Date(y, m - 1, d + 40, 12)) === 41, "o půlnoci další číslo");
  check(D.dateOf(1) === `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}` && D.numOfDate(D.dateOf(77)) === 77, "datum ↔ číslo hádanky");
  const t = new Date(2027, 2, 27, 22, 15, 0).getTime(); // přes přechod na letní čas
  check(D.nextMidnight(t) === new Date(2027, 2, 28).getTime(), "odpočet do místní půlnoci");
}
// banka: jen univerzální otázky (všechny jazyky, žádné Česko, země, města, měny)
{
  check(POOL.length >= 900, "banka denního ponoru má aspoň 900 otázek: " + POOL.length);
  for (const L of [1, 2, 3]) check(POOL.filter((x) => x.lvl === L).length >= 150, `obtížnost ${L}: aspoň 150 otázek`);
  const bad = POOL.filter((x) => { const [c, l, q] = x.row; return l !== "cs en de" || c === "Česko" || /Prah|Česk|Kč|korun|Germany|London|Berlin|USA|€|\$/.test(q); });
  check(!bad.length, "banka bez místních otázek: " + bad.slice(0, 3).map((x) => x.row[2]).join(" / "));
  check(POOL.every((x) => x.row[2].split("|").length === 3 && x.row[2].split("|").every(Boolean)), "každá otázka banky je ve všech třech jazycích");
  // ID stejné jako v režimu Odhad (stabilní, z výchozího textu)
  const ids = new Set(POOL.map((x) => x.id)); check(ids.size === POOL.length, "ID otázek banky jsou jedinečná");
}
// výběr: deterministický, 2 lehké + 2 střední + 2 těžké, bez opakování mezi dny
{
  let used = {}, rep = 0;
  const a = D.pick(5, POOL, {}), b = D.pick(5, POOL, {});
  check(a.join() === b.join() && a.length === 6, "výběr dne je deterministický podle čísla hádanky");
  check(D.pick(6, POOL, {}).join() !== a.join(), "jiný den = jiná sada");
  const by = new Map(POOL.map((x) => [x.id, x]));
  for (let n = 1; n <= 120; n++) {
    const ids = D.pick(n, POOL, used);
    if (ids.map((id) => by.get(id).lvl).join("") !== "112233") { check(false, `den ${n}: obtížnosti 2/2/2 seřazené`); break; }
    for (const id of ids) { if (used[id]) rep++; used[id] = n; }
  }
  check(rep === 0, "120 dní bez jediného opakování otázky: " + rep);
  // vyčerpaná banka: nejdřív nepoužité (i jiné obtížnosti), pak nejdéle nepoužité
  const all = {}; POOL.forEach((x, i) => { all[x.id] = 10 + i; });
  const free = POOL.find((x) => x.lvl === 1); delete all[free.id];
  const z = D.pick(999, POOL, all);
  check(z.includes(free.id) && z.length === 6, "po vyčerpání banky se bere poslední nepoužitá a pak nejdéle nepoužité");
}
// hodnocení shodné s režimem Odhad (estScore v src/data.js)
{
  const src = readFileSync(root + "src/data.js", "utf8"), a = src.indexOf("/* ---------- režimy: čísla"), b = src.indexOf("/* ---------- konec režimů");
  const ls = { getItem: () => null, setItem() {} };
  const M = new Function("window", "localStorage", "navigator", readFileSync(root + "src/i18n.js", "utf8") + "\n" + src.slice(a, b) + "\nreturn{estScore};")({}, ls, { languages: ["cs"] });
  let diff = 0;
  for (const t of [1, 3.7, 12, 206, 1e6]) for (const k of [0, .5, .9, 1, 1.04, 1.1, 1.3, 2, 3, 9.99, 10, 55, 100, 999, 1001, 5000]) {
    const x = M.estScore(t * k, t), y = D.score(t * k, t); if (x.m !== y.m || x.k !== y.k) diff++;
  }
  check(!diff, "hodnocení Denního ponoru = hodnocení Odhadu: " + diff + " rozdílů");
  check(D.qBand(100, 100) === 0 && D.qBand(200, 100) === 30 && D.qBand(1000, 100) === 100 && D.qBand(0, 5) === D.QB + 1, "pásma přesnosti (setiny řádu)");
}
// souhrn: počet, průměr, medián, pořadí, percentil, histogram, blíž než
{
  const agg = { z: "0", d1000: "2", d2000: "1", d3000: "3", d500: "1", "q0.0": "3", "q0.10": "2", "q0.301": "2" };
  const s = D.summary(agg, { d: 2000, b: [10, 0, 0, 0, 0, 0] });
  check(s.n === 7 && s.avg === Math.round((2000 + 2000 + 9000 + 500) / 7), "počet hráčů a průměr: " + JSON.stringify([s.n, s.avg]));
  check(s.med === 2000, "medián: " + s.med);
  check(s.rank === 4 && s.pct === Math.round(100 * 3 / 6), "pořadí #4 a percentil (hlouběji než 3 z 6 ostatních): " + s.rank + " " + s.pct);
  check(s.hist.reduce((a, b) => a + b, 0) === 7 && s.hist[Math.floor(3000 / D.HW)] === 3 && s.bin === Math.floor(2000 / D.HW), "histogram po " + D.HW + " m s mojí pozicí");
  check(s.qc[0] === Math.round(100 * 2 / 6), "blíž než x % u otázky (horší pásmo / ostatní): " + s.qc[0]);
  check(D.summary({ d40: "1", d60: "1" }, null).med === 50, "medián sudého počtu");
  check(Math.abs(s.qs[0].ok25 - 3 / 7) < 1e-9 && Math.abs(s.qs[0].ok2 - 5 / 7) < 1e-9 && Math.abs(s.qs[0].none - 2 / 7) < 1e-9, "úspěšnost otázky pro správce");
}
// série dní
{
  check(D.streak({ 8: 1, 9: 1, 10: 1 }, 10) === 3, "série končící dnes");
  check(D.streak({ 8: 1, 9: 1 }, 10) === 2, "dnes ještě nehrál → série trvá");
  check(D.streak({ 7: 1, 9: 1, 10: 0 }, 10) === 2 && D.streak({ 7: 1, 8: 1 }, 10) === 0, "vynechaný den sérii přeruší (i hloubka 0 se počítá jako odehraný den)");
}
// historie ve synchronizaci účtu: sjednocení, očištění
{
  const m = SYNC.merge({ dl: { h: { 1: 1200, 2: 0 } } }, { dl: { h: { 3: 5000, x: 1, 4: 99999, 5: -1 } } });
  check(JSON.stringify(m.dl.h) === JSON.stringify({ 1: 1200, 2: 0, 3: 5000 }), "historie z obou zařízení, neplatné záznamy pryč: " + JSON.stringify(m.dl.h));
  check(SYNC.clean({ seen: { dl: 1, xx: 1 } }).seen.dl === 1, "viděný návod Denního ponoru se synchronizuje");
  // nejdelší série: zpětně z historie a maximum z obou stran (drží se i po ořezání historie)
  check(SYNC.longest({ 1: 0, 2: 5, 3: 1, 5: 1, 6: 1 }) === 3 && SYNC.longest({}) === 0, "nejdelší řada po sobě jdoucích dní v historii");
  check(m.dl.bs === 3, "nejdelší série se dopočítá z historie: " + m.dl.bs);
  const b = SYNC.merge({ dl: { h: { 10: 1 }, bs: 12 } }, { dl: { h: { 11: 1 }, bs: 4 } });
  check(b.dl.bs === 12 && SYNC.clean({ dl: { bs: -3, h: {} } }).dl.bs === 0 && SYNC.clean({ dl: { bs: 1e9 } }).dl.bs === 1e5, "nejdelší série = maximum, očištěná: " + b.dl.bs);
}

/* ---------- 2) server ---------- */
const realNow = Date.now.bind(Date); let skew = 20 * 864e5; Date.now = () => realNow() + skew; // hádanka ≥ #20 (existuje včerejší)
const R = memRedis(); setDb(R);
function device(ip) {
  const jar = {};
  return {
    async call(h, method, url, body) {
      const headers = { "x-forwarded-for": ip, "content-type": "application/json" };
      const c = Object.entries(jar).map(([k, v]) => k + "=" + v).join("; "); if (c) headers.cookie = c;
      const raw = body === undefined ? undefined : JSON.stringify(body); if (raw) headers["content-length"] = String(Buffer.byteLength(raw));
      const out = { status: 0, headers: {}, text: "" };
      await h({ method, url, headers, body: raw, socket: {} }, { set statusCode(v) { out.status = v; }, get statusCode() { return out.status; }, setHeader(k, v) { out.headers[k.toLowerCase()] = v; }, end(t) { out.text = t || ""; } });
      const sc = out.headers["set-cookie"]; if (sc) { const [kv] = sc.split(";"), i = kv.indexOf("="); if (/Max-Age=0/.test(sc)) delete jar[kv.slice(0, i)]; else jar[kv.slice(0, i)] = kv.slice(i + 1); }
      try { out.json = JSON.parse(out.text); } catch (e) { out.json = null; }
      return out;
    },
    set(n) { return this.call(daily, "GET", "/api/daily?n=" + n); },
    post(b) { return this.call(daily, "POST", "/api/daily", b); },
  };
}
const N = D.numUTC(Date.now()), gid = (i) => "gid-hrace-" + String(i).padStart(8, "0");
const A = device("10.1.0.1");
let Q;
{
  const r = await A.set(N);
  check(r.status === 200 && r.json.q.length === 6, "sada otázek dne: " + r.text.slice(0, 200));
  check(/s-maxage=86400/.test(r.headers["cache-control"] || ""), "sada se cachuje na CDN");
  Q = r.json.q;
  check(Q.map((x) => x.l).join("") === "112233" && Q.every((x) => x.q.split("|").length === 3 && x.v > 0), "otázky s obtížností 2/2/2 a texty ve všech jazycích");
  const again = await device("10.1.0.2").set(N);
  check(JSON.stringify(again.json.q) === JSON.stringify(Q), "všichni hráči mají stejnou sadu");
  check(JSON.parse(R.dump().get("dl:q:" + N).v).length === 6 && R.dump().get("dl:used").v.size === 6, "sada uložená v Redisu, otázky označené jako použité");
  for (const n of [0, N + 2, N - 3, "x"]) check((await A.set(n)).status === 400, "hádanka mimo povolené dny: " + n);
  // další den: jiné otázky, žádná z dneška
  const t = await A.set(N + 1); check(t.status === 200 && !t.json.q.some((x) => Q.find((y) => y.id === x.id)), "zítřejší sada bez dnešních otázek");
}
// první hráč dne
const vals = () => Q.map((x) => x.v);
{
  R.reset();
  const g = vals().map((v, i) => (i < 3 ? v : v * 3));
  const r = await A.post({ action: "done", n: N, g, gid: gid(1) });
  check(r.status === 200 && r.json.me.f === 1 && r.json.st.n === 1, "první hráč dne: " + r.text.slice(0, 200));
  const want = D.grade(vals(), g).d; check(r.json.me.d === want && want === 3000 + 3 * D.score(3, 1).m, "hloubku spočítá server z hodnot v datech: " + r.json.me.d);
  check(R.stats.cmds <= 10, "uložení výsledku hosta ≤ 10 příkazů: " + R.stats.cmds + " " + JSON.stringify(R.stats.byCmd));
  // druhý pokus: výsledek se nezmění (jeden pokus denně)
  const r2 = await A.post({ action: "done", n: N, g: vals(), gid: gid(1) });
  check(r2.status === 200 && r2.json.me.d === want && r2.json.st.n === 1 && !r2.json.me.new, "opakovaný pokus vrátí původní výsledek");
  R.reset();
  const res = await A.post({ action: "res", n: N, gid: gid(1) });
  check(res.status === 200 && res.json.me.d === want && res.json.me.f === 1, "souhrn: můj výsledek a příznak prvního hráče");
  check(R.stats.cmds <= 2, "obnovení souhrnu hosta ≤ 2 příkazy: " + R.stats.cmds);
  const none = await A.post({ action: "res", n: N, gid: gid(99) });
  check(none.status === 200 && none.json.me === null && none.json.st.n === 1, "hráč, který ještě nehrál: jen počet hráčů");
  for (const bad of [[1, 2, 3], [1, 2, 3, 4, 5, "x"], [1, 2, 3, 4, 5, -1], null]) check((await A.post({ action: "done", n: N, g: bad, gid: gid(2) })).status === 400, "neplatné odpovědi: " + JSON.stringify(bad));
  check((await A.post({ action: "done", n: N, g: vals() })).status === 400, "host bez ID zařízení");
}
// dalších 14 hráčů (nasimulovaná data) → percentil, pořadí, histogram, blíž než
{
  for (let i = 2; i <= 15; i++) { const k = 1 + i * .25; await device("10.2.0." + i).post({ action: "done", n: N, g: vals().map((v) => v * k), gid: gid(i) }); }
  const r = await A.post({ action: "res", n: N, gid: gid(1) });
  const st = r.json.st;
  check(st.n === 15 && st.n >= D.MIN, "15 hráčů dne");
  check(st.rank >= 1 && st.rank <= 15 && st.pct >= 0 && st.pct <= 100 && st.hist.reduce((a, b) => a + b, 0) === 15, "pořadí, percentil a histogram: " + JSON.stringify([st.rank, st.pct]));
  check(st.qc.length === 6 && st.qc[0] === 100, "první otázka přesně → blíž než 100 % hráčů: " + st.qc[0]);
  check(!("qs" in st), "úspěšnost otázek jen pro správce");
}
// kamarádi: soupeři z výzev (ID ze zařízení) a bilance přihlášeného
{
  const { guestPid } = await import("../api/_lib/daily.js");
  const r = await A.post({ action: "res", n: N, gid: gid(1), f: [guestPid(gid(3)), guestPid(gid(77)), "nesmysl", guestPid(gid(1))] });
  check(r.json.fr.length === 1 && r.json.fr[0].id === guestPid(gid(3)), "žebříček kamarádů: jen ti, kdo dnes hráli, bez mě: " + JSON.stringify(r.json.fr));
  const U = device("10.3.0.1");
  await U.call(auth, "POST", "/api/auth", { action: "register", name: "Potapec", pass: "heslo-123456" });
  await R.hset("vs:potapec", { [guestPid(gid(4))]: JSON.stringify({ n: "Petr", w: 1, l: 0, d: 0 }) });
  R.reset();
  const u = await U.post({ action: "done", n: N, g: vals(), gid: gid(500) });
  check(u.status === 200 && u.json.me.d === 6000 && u.json.st.n === 16, "přihlášený hráč hraje pod účtem");
  check(u.json.fr.length === 1 && u.json.fr[0].n === "Petr", "kamarádi přihlášeného ze soupeřů výzev (vs:): " + JSON.stringify(u.json.fr));
  check(R.stats.cmds <= 13, "uložení výsledku přihlášeného ≤ 13 příkazů: " + R.stats.cmds);
  check(!!R.dump().get("dl:p:" + N).v.get("u:potapec"), "výsledek pod ID účtu");
  // historie a série ze zařízení se při přihlášení přenesou na účet (sync = sloučení)
  const s = await U.call(sync, "POST", "/api/sync", { data: { dl: { h: { [N - 1]: 2500, [N]: 6000 } } } });
  check(s.status === 200, "synchronizace historie");
  const g = await U.call(sync, "GET", "/api/sync");
  check(g.json.data.dl.h[N - 1] === 2500 && D.streak(g.json.data.dl.h, N) === 2 && g.json.data.dl.bs === 2, "historie, série a nejdelší série na účtu: " + g.text);
  // smazání účtu: výsledek zmizí z hráčů dne, anonymní statistiky zůstanou
  await U.call(auth, "POST", "/api/auth", { action: "delete", old: "heslo-123456" });
  check(!R.dump().get("dl:p:" + N).v.get("u:potapec") && D.summary(Object.fromEntries(R.dump().get("dl:a:" + N).v), null).n === 16, "smazání účtu odstraní výsledky z Denního ponoru");
}
// přehled správce
{
  const s = await adminDaily(await (await import("../api/_lib/core.js")).db(), N);
  const t = s.days[s.days.length - 1];
  check(t.n === N && t.u === 16 && t.avg > 0 && t.med > 0, "správce: hráči, průměr a medián dnešní hádanky: " + JSON.stringify(t));
  check(s.q.length === 6 && s.q.every((q) => q.q && !q.q.includes("|") && q.t === 16 && q.ok25 >= 0), "správce: úspěšnost dnešních otázek (česky)");
  const full = await adminStats(await (await import("../api/_lib/core.js")).db());
  check(full.daily && Array.isArray(full.daily.days) && "dl" in full.byMode, "přehled správce obsahuje Denní ponor");
}
// dohrání těsně po půlnoci: včerejší hádanka jde ještě uložit, starší ne
{
  check((await A.post({ action: "done", n: N - 1, g: vals(), gid: gid(1) })).status === 200, "dohrání včerejší hádanky (místní půlnoc)");
  check((await A.post({ action: "done", n: N - 3, g: vals(), gid: gid(1) })).status === 400, "starší hádanka už ne");
}

console.log(fail ? `${fail} chyb v Denním ponoru` : "Denní ponor v pořádku");
process.exit(fail ? 1 : 0);
