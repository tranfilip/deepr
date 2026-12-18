// Deepr – živé výzvy proti kamarádům přes kód (K7M4Q2) nebo odkaz …/?kod=K7M4Q2.
// Celá výzva je jeden hash v Redisu c:<KÓD> (TTL 7 dní od založení):
//   meta = {m, l, seed, h (zakladatel), cr, x (konec platnosti)}, t0 = čas startu (odpočet), rm = kód odvety,
//   p:<hráč> = průběh hráče jako jedno pole {n, a, j, s (začátek), L: [[správně, hloubka, životy, ms od začátku], …], e (konec), up}.
// Polling = jeden HGETALL na celou výzvu, průběh po odpovědi = jeden HSET (hráče pozná podepsaný token, nic se nečte).
//   GET  /api/challenge?c=KÓD                      → stav výzvy
//   POST /api/challenge {action:"create", m, l, name?, gid?}
//   POST /api/challenge {action:"join", c, name?, gid?}
//   POST /api/challenge {action:"start"|"begin"|"prog"|"rematch", tok, …}
// Série = výzvy spojené odvetou (meta.sid = kód první výzvy). Skóre série je jeden klíč s:<SID> (JSON, viz seriesAdd);
// jeho kopie je pole sr v hashi každé výzvy série, takže polling dál stojí jeden HGETALL. Výsledek výzvy (dn = {w: vítěz | ""})
// se spočítá na serveru, až dohrají všichni, kdo se do výzvy zapojili (kdo nezačal nebo nedohrál, výzvu nepočítá).
// Přihlášený hráč má vs:<jméno> = {ID soupeře: {n, w, l, d}} – celková bilance napříč sériemi (GET ?vs=1).
// Hráč s účtem má navíc uc:<jméno> = {KÓD: konec platnosti} – podle toho smazání účtu odstraní jeho průběh ze všech výzev.
import { randomInt } from "node:crypto";
import { db, handler, send, fail, readJson, query, clientIp, limit, memLimit, currentUser, checkNick, sha, sign, unsign, randCode } from "./_lib/core.js";
import { statChallenge } from "./_lib/stats.js";

export const MAXP = 20, TTL_S = 7 * 86400, COUNTDOWN = 4000, MODES = ["hl", "est"], LANGS = ["cs", "en", "de"];
export const HL_MAX = 400, EST_N = 10, HL_PTS = [100, 150, 200, 300];
const K = (c) => "c:" + c;
export const normCode = (s) => { const c = String(s ?? "").toUpperCase().replace(/\s+/g, ""); return /^[A-HJ-NP-Z2-9]{6}$/.test(c) ? c : null; };
const parse = (s) => { try { return JSON.parse(s); } catch (e) { return null; } };

/* kontrola průběhu: pořadí, čas a body odpovídají pravidlům režimu (správná odpověď ve vyšší/nižší = 100 / 150 / 200 / 300 m
   + bonus za každou 5. v řadě (délka série × 100 m), chyba = −1 život a 0 m; odhad = 0–1 000 m za otázku, 10 otázek).
   elapsed = ms od začátku hráče podle serveru (odpověď nesmí být „z budoucnosti“). Vrací kód chyby nebo null. */
export function checkLog(m, L, e, elapsed) {
  if (!Array.isArray(L) || L.length > (m === "hl" ? HL_MAX : EST_N)) return "log.len";
  let d = 0, o = 3, streak = 0, t = -1;
  for (const x of L) {
    if (!Array.isArray(x) || x.length !== 4 || !x.every((v) => Number.isInteger(v))) return "log.form";
    const [ok, dd, oo, tt] = x;
    if (ok !== 0 && ok !== 1) return "log.form";
    if (tt < 0 || tt <= t + 150 || tt > 864e5 || tt > elapsed + 15000) return "log.time";
    t = tt;
    if (m === "hl") {
      if (o <= 0) return "log.after";
      if (ok) { streak++; const bonus = streak % 5 === 0 ? streak * 100 : 0; /* série 5 → +500 m, 10 → +1 000 m… */ if (oo !== o || !HL_PTS.includes(dd - d - bonus)) return "log.points"; }
      else { streak = 0; if (oo !== o - 1 || dd !== d) return "log.points"; }
      o = oo;
    } else if (dd - d < 0 || dd - d > 1000 || oo !== 0) return "log.points";
    d = dd;
  }
  if (e && (m === "hl" ? o !== 0 : L.length !== EST_N)) return "log.end";
  return null;
}

/* ---------- série a výsledek výzvy (testuje tests/api.test.js) ---------- */
// výsledek hráče: konečná hloubka a čas poslední odpovědi
const finalOf = (p) => { const L = Array.isArray(p.L) ? p.L : [], x = L[L.length - 1]; return { d: x ? x[1] : 0, t: x ? x[3] : 0 }; };
// porovnání dvou hráčů: >0 = a je lepší (hlubší, při shodě kratší čas), 0 = remíza
export const cmpRes = (a, b) => a.d - b.d || b.t - a.t;
// vítěz výzvy z hráčů {id, d, t}: jediný nejlepší, jinak remíza ("")
export function winnerOf(P) {
  if (P.length < 2) return null;
  const S = P.slice().sort((a, b) => cmpRes(b, a));
  return cmpRes(S[0], S[1]) > 0 ? S[0].id : "";
}
// přičtení výsledku do skóre série: w = {hráč: výher}, n = {hráč: jméno}, g = počítaných výzev, d = remíz, c = poslední kód
export function seriesAdd(sr, code, P, w, x) {
  sr = sr && typeof sr === "object" ? sr : {};
  const out = { w: Object.assign({}, sr.w), n: Object.assign({}, sr.n), g: (sr.g || 0) + 1, d: (sr.d || 0) + (w ? 0 : 1), c: code, lw: w, x: Math.max(sr.x || 0, x) };
  for (const p of P) { out.n[p.id] = p.n; if (!(p.id in out.w)) out.w[p.id] = 0; }
  if (w) out.w[w] = (out.w[w] || 0) + 1;
  return out;
}
// po konci hráče: když už dohráli všichni zapojení, výzva se jednou (HSETNX dn) započítá do série a do bilancí přihlášených
async function decide(r, code, now) {
  const k = K(code), h = await r.hgetall(k), meta = h && parse(h.meta);
  if (!meta || h.dn) return;
  const P = [];
  for (const f in h) if (f.startsWith("p:")) { const p = parse(h[f]); if (!p) continue; if (!p.s || !p.e) return; P.push(Object.assign({ id: f.slice(2), n: p.n, a: p.a }, finalOf(p))); }
  const w = winnerOf(P); if (w === null) return;
  if (!(await r.hsetnx(k, "dn", JSON.stringify({ w })))) return; // započítá jen jeden z hráčů, kteří dohráli současně
  const sid = meta.sid || code, sk = "s:" + sid, x = Math.max(meta.x, now + TTL_S * 1000);
  const sr = seriesAdd(parse(await r.get(sk)), code, P, w, x), js = JSON.stringify(sr);
  await r.set(sk, js, { px: sr.x - now + 5000 });
  await r.hset(k, { sr: js });
  const rm = h.rm || (await r.hmget(k, ["rm"]))[0]; // odveta už existuje → uvidí nové skóre (čte se až po zápisu série, viz rematch)
  if (rm) await r.hset(K(rm), { sr: js });
  // bilance přihlášených hráčů proti každému soupeři (dvojice podle stejného pravidla jako vítěz)
  for (const me of P) {
    if (!me.a || !me.id.startsWith("u:")) continue;
    const vk = "vs:" + me.id.slice(2), O = P.filter((o) => o.id !== me.id);
    const cur = await r.hmget(vk, O.map((o) => o.id)), upd = {};
    O.forEach((o, i) => { const v = parse(cur[i]) || { w: 0, l: 0, d: 0 }, c = cmpRes(me, o); v.n = o.n; v.u = now; if (c > 0) v.w++; else if (c < 0) v.l++; else v.d++; upd[o.id] = JSON.stringify(v); });
    await r.hset(vk, upd);
  }
}
// stav výzvy pro klienta (z HGETALL)
function state(code, h, now) {
  const meta = parse(h.meta) || {}, P = [];
  for (const k in h) if (k.startsWith("p:")) { const p = parse(h[k]); if (p) P.push({ id: k.slice(2), n: p.n, a: p.a || 0, j: p.j, s: p.s || 0, L: Array.isArray(p.L) ? p.L : [], e: p.e || 0, up: p.up || 0 }); }
  P.sort((a, b) => a.j - b.j);
  const sr = parse(h.sr), dn = parse(h.dn);
  return { now, code, m: meta.m, l: meta.l, seed: meta.seed, h: meta.h, x: meta.x, t0: +h.t0 || 0, rm: h.rm || "", sid: meta.sid || code, sr: sr ? { w: sr.w, n: sr.n, g: sr.g, d: sr.d } : null, dn: dn ? dn.w : null, P };
}
// kdo hraje: přihlášený hráč pod svým jménem, jinak host s přezdívkou a náhodným ID zařízení (gid zná jen jeho prohlížeč)
async function who(r, req, b) {
  const me = await currentUser(r, req);
  if (me) return { pid: "u:" + me.key, n: me.u.n, a: 1 };
  if (typeof b.gid !== "string" || !/^[A-Za-z0-9_-]{16,64}$/.test(b.gid)) fail(400, "gid");
  const c = checkNick(b.name); if (c.error) fail(400, c.error);
  if (await r.get("u:" + c.key)) fail(409, "nick.taken"); // jméno registrovaného hráče si host nevezme
  return { pid: "g" + sha("g|" + b.gid).slice(0, 16), n: c.name, a: 0 };
}
// výzva hráče s účtem (kvůli smazání účtu); klíč zanikne s poslední výzvou
async function noteUser(r, id, code, x) {
  if (!id.a || !id.pid.startsWith("u:")) return;
  const k = "uc:" + id.pid.slice(2);
  await r.hset(k, { [code]: String(x) }); await r.expireat(k, Math.ceil(x / 1000) + 5);
}
// smazání účtu: průběh hráče zmizí ze všech jeho platných výzev
export async function forgetUser(r, key, now = Date.now()) {
  const h = await r.hgetall("uc:" + key);
  for (const code in h || {}) if (+h[code] > now && normCode(code)) await r.hdel(K(code), "p:u:" + key);
  await r.del("uc:" + key);
}
const tokFor = (code, meta, id, j, s, host) => sign({ c: code, m: meta.m, l: meta.l, x: meta.x, p: id.pid, n: id.n, a: id.a, j, s, h: host ? 1 : 0 });
async function create(r, m, l, id, now, sid) {
  for (let i = 0; i < 6; i++) {
    const code = randCode(6), meta = { m, l, seed: randomInt(0, 2 ** 32), h: id.pid, cr: now, x: now + TTL_S * 1000 };
    if (sid) meta.sid = sid;
    if (!(await r.hsetnx(K(code), "meta", JSON.stringify(meta)))) continue; // kód už existuje → jiný
    const p = { n: id.n, a: id.a, j: now, s: 0, L: [], e: 0, up: now };
    await r.hset(K(code), { ["p:" + id.pid]: JSON.stringify(p) });
    let sr = null;
    if (sid) { // odveta: kopie skóre série do nové výzvy; série platí 7 dní od poslední odvety
      sr = await r.get("s:" + sid);
      if (sr) { const o = parse(sr) || {}; o.x = Math.max(o.x || 0, meta.x); sr = JSON.stringify(o); await r.set("s:" + sid, sr, { px: o.x - now + 5000 }); await r.hset(K(code), { sr }); }
    }
    await r.expireat(K(code), Math.ceil(meta.x / 1000) + 5); // klíč žije o chvilku déle než tokeny (žádný zápis do prošlé výzvy)
    await noteUser(r, id, code, meta.x);
    return { code, tok: tokFor(code, meta, id, now, 0, true), me: id.pid, st: state(code, { meta: JSON.stringify(meta), ["p:" + id.pid]: JSON.stringify(p), ...(sr ? { sr } : {}) }, now) };
  }
  fail(503, "busy");
}
// token hráče (podepsaný serverem): kód, režim, jazyk, hráč, jméno, začátek hry; platí, dokud platí výzva
function tokOf(b, now) { const t = unsign(b.tok); if (!t || !normCode(t.c) || !(t.x > now)) fail(401, "tok"); return t; }

export default handler(async (req, res) => {
  const r = await db(), now = Date.now(), ip = clientIp(req);
  if (req.method === "GET") {
    memLimit("cg:" + ip, 120, 60000);
    if (query(req).get("vs")) { // bilance přihlášeného hráče proti soupeřům
      const me = await currentUser(r, req); if (!me) fail(401, "auth.none");
      const h = await r.hgetall("vs:" + me.key) || {}, V = [];
      for (const id in h) { const v = parse(h[id]); if (v) V.push({ id, n: String(v.n || ""), w: v.w | 0, l: v.l | 0, d: v.d | 0, u: v.u || 0 }); }
      V.sort((a, b) => b.w + b.l + b.d - (a.w + a.l + a.d) || b.u - a.u);
      return send(res, 200, { V: V.slice(0, 100) });
    }
    const code = normCode(query(req).get("c")); if (!code) fail(400, "code.bad");
    const h = await r.hgetall(K(code)); if (!h || !h.meta) fail(404, "code.none");
    return send(res, 200, state(code, h, now));
  }
  if (req.method !== "POST") fail(405, "method");
  const b = await readJson(req, 32 * 1024), a = b.action;
  memLimit("cp:" + ip, 120, 60000);

  if (a === "create") {
    if (!MODES.includes(b.m) || !LANGS.includes(b.l)) fail(400, "mode");
    const id = await who(r, req, b);
    await limit(r, "rl:c:" + ip, 30, 3600); // 30 nových výzev za hodinu z jedné IP
    const made = await create(r, b.m, b.l, id, now);
    await statChallenge(r, true, now); // nová výzva + zakladatel
    return send(res, 200, made);
  }

  if (a === "join") {
    const code = normCode(b.c); if (!code) fail(400, "code.bad");
    const h = await r.hgetall(K(code)), meta = h && parse(h.meta);
    if (!meta || !(meta.x > now)) fail(404, "code.none");
    const id = await who(r, req, b), mine = parse(h["p:" + id.pid]);
    if (mine) return send(res, 200, { code, tok: tokFor(code, meta, Object.assign(id, { n: mine.n }), mine.j, mine.s || 0, meta.h === id.pid), me: id.pid, st: state(code, h, now) });
    const others = Object.keys(h).filter((k) => k.startsWith("p:")).map((k) => parse(h[k])).filter(Boolean);
    if (others.length >= MAXP) fail(409, "ch.full");
    // stejné jméno už ve výzvě je → „Petr 2“
    const taken = new Set(others.map((p) => String(p.n).toLowerCase()));
    if (taken.has(id.n.toLowerCase())) { let i = 2; const base = id.n.slice(0, 17); while (taken.has((base + " " + i).toLowerCase())) i++; id.n = base + " " + i; }
    const p = { n: id.n, a: id.a, j: now, s: 0, L: [], e: 0, up: now };
    h["p:" + id.pid] = JSON.stringify(p);
    await r.hset(K(code), { ["p:" + id.pid]: h["p:" + id.pid] });
    await noteUser(r, id, code, meta.x);
    await statChallenge(r, false, now);
    return send(res, 200, { code, tok: tokFor(code, meta, id, now, 0, false), me: id.pid, st: state(code, h, now) });
  }

  const t = tokOf(b, now), k = K(t.c);
  if (a === "start") { // zakladatel spustí hru všem v lobby: odpočet do t0
    if (!t.h) fail(403, "host");
    let t0 = now + COUNTDOWN;
    if (!(await r.hsetnx(k, "t0", String(t0)))) t0 = +(await r.hmget(k, ["t0"]))[0] || t0;
    return send(res, 200, { t0, now });
  }
  if (a === "begin") { // hráč začíná hrát (živě po odpočtu, nebo později sám proti duchům) – každý jen jednou
    const [f] = await r.hmget(k, ["p:" + t.p]), p = parse(f);
    if (!p) fail(404, "code.none");
    if (p.s) fail(409, "ch.played");
    p.s = now; p.up = now;
    await r.hset(k, { ["p:" + t.p]: JSON.stringify(p) });
    return send(res, 200, { tok: sign(Object.assign({}, t, { s: now })), now });
  }
  if (a === "prog") { // průběh po každé odpovědi: celý záznam hráče, server ho zkontroluje a uloží jedním HSET
    if (!t.s) fail(409, "ch.notbegun");
    const L = b.L, e = b.e ? 1 : 0, err = checkLog(t.m, L, e, now - t.s);
    if (err) fail(422, err);
    const p = { n: t.n, a: t.a, j: t.j, s: t.s, L, e, up: now };
    await r.hset(k, { ["p:" + t.p]: JSON.stringify(p) });
    if (e) await decide(r, t.c, now);
    return send(res, 200, { ok: true, now });
  }
  if (a === "rematch") { // odveta: nová výzva se stejným režimem a jazykem; kód se uloží do staré, ostatní se přidají
    const [rm, mj] = await r.hmget(k, ["rm", "meta"]);
    if (rm) return send(res, 200, { code: rm });
    await limit(r, "rl:c:" + ip, 30, 3600);
    const id = { pid: t.p, n: t.n, a: t.a }, made = await create(r, t.m, t.l, id, now, (parse(mj) || {}).sid || t.c);
    if (!(await r.hsetnx(k, "rm", made.code))) { await r.del(K(made.code)); return send(res, 200, { code: (await r.hmget(k, ["rm"]))[0] }); }
    await statChallenge(r, true, now); // odveta + zakladatel; až po HSETNX: při souběhu dvou odvet se smazaná nepočítá (ostatní se počítají při join)
    // výsledek se mohl započítat mezi kopií skóre a zápisem rm → nové skóre ještě jednou
    const sid = made.st.sid, s2 = await r.get("s:" + sid);
    if (s2 && (!made.st.sr || (parse(s2) || {}).g !== made.st.sr.g)) { await r.hset(K(made.code), { sr: s2 }); const o = parse(s2); made.st.sr = { w: o.w, n: o.n, g: o.g, d: o.d }; }
    return send(res, 200, made);
  }
  fail(400, "action");
});
