// Deepr – účty hráčů: registrace, přihlášení, obnova hesla záchranným kódem, změna hesla, odhlášení, smazání účtu.
// GET /api/auth → {user: {name} | null}; POST /api/auth {action, …}. Chyby vrací kód (texty má klient ve slovnících).
// Redis: u:<jméno malými> = {n, ph (hash hesla), rh (hash záchranného kódu), ct, ss: {hash tokenu: platnost}},
//        d:<jméno> = data synchronizace (api/sync.js), lf:<jméno> = neúspěšné pokusy, rl:* = limity podle IP.
import { forgetUser } from "./challenge.js";
import { forgetDaily } from "./_lib/daily.js";
import {
  db, handler, send, fail, readJson, clientIp, sleep, limit, checkName, hashSecret, verifySecret, DUMMY_HASH,
  recoveryCode, normRecovery, addSession, sessionCookie, clearCookie, currentUser, parseUser,
} from "./_lib/core.js";

const PASS_MIN = 6, PASS_MAX = 200;
const passOk = (p) => typeof p === "string" && [...p].length >= PASS_MIN && p.length <= PASS_MAX;
const nameKey = (s) => { const n = String(s ?? "").normalize("NFC").trim(); return n.length >= 1 && n.length <= 40 ? n.toLowerCase() : null; };
// nepovedené přihlášení / obnova: od 3. chyby zpomalení, od 10. zámek jména na 15 minut (jednotná hláška auth.bad)
const LOCK = 10, LOCK_S = 900;
const guard = (r, req) => limit(r, "rl:a:" + clientIp(req), 30, 600); // 30 pokusů za 10 minut z jedné IP
async function failed(r, key) {
  const n = await r.incr("lf:" + key);
  if (n === 1) await r.expire("lf:" + key, LOCK_S);
  fail(401, "auth.bad");
}
async function slow(fails) {
  if (fails >= LOCK) fail(429, "auth.locked", { retry: LOCK_S });
  if (fails >= 3) await sleep(Math.min(3000, 250 * 2 ** (fails - 3)));
}
const pub = (u) => ({ name: u.n });

export default handler(async (req, res) => {
  const r = await db();
  if (req.method === "GET") { const me = await currentUser(r, req); return send(res, 200, { user: me ? pub(me.u) : null }); }
  if (req.method !== "POST") fail(405, "method");
  const b = await readJson(req, 4096), a = b.action;

  if (a === "register") {
    const c = checkName(b.name); if (c.error) fail(400, c.error);
    if (!passOk(b.pass)) fail(400, "pass.len");
    await limit(r, "rl:r:" + clientIp(req), 10, 3600); // 10 účtů za hodinu z jedné IP
    const code = recoveryCode(), u = { n: c.name, ph: await hashSecret(b.pass), rh: await hashSecret(normRecovery(code)), ct: Date.now(), ss: {} };
    const tok = addSession(u);
    if (!(await r.set("u:" + c.key, JSON.stringify(u), { nx: true }))) fail(409, "name.taken"); // jméno bez ohledu na velikost písmen
    return send(res, 200, { user: pub(u), code }, { "Set-Cookie": sessionCookie(c.key, tok) });
  }

  if (a === "login" || a === "recover") {
    const key = nameKey(b.name);
    if (a === "login" && typeof b.pass !== "string") fail(400, "auth.bad");
    if (a === "recover" && !passOk(b.pass)) fail(400, "pass.len");
    await guard(r, req);
    if (!key) { await verifySecret("x", DUMMY_HASH); fail(401, "auth.bad"); }
    const [us, lf, data] = await r.mget(["u:" + key, "lf:" + key].concat(a === "login" ? ["d:" + key] : [])); // jeden příkaz (přihlášení vrátí rovnou i data účtu)
    const fails = +lf || 0;
    await slow(fails);
    const u = parseUser(us);
    const secret = a === "login" ? b.pass : normRecovery(b.code);
    const ok = await verifySecret(String(secret).slice(0, PASS_MAX), u ? (a === "login" ? u.ph : u.rh) : DUMMY_HASH);
    if (!u || !ok) await failed(r, key);
    let code;
    if (a === "recover") { code = recoveryCode(); u.ph = await hashSecret(b.pass); u.rh = await hashSecret(normRecovery(code)); u.ss = {}; } // obnova odhlásí všechna zařízení
    const tok = addSession(u);
    await r.set("u:" + key, JSON.stringify(u));
    if (fails) await r.del("lf:" + key);
    let d = null; if (a === "login" && data) try { d = JSON.parse(data); } catch (e) {}
    return send(res, 200, { user: pub(u), data: d, code }, { "Set-Cookie": sessionCookie(key, tok) });
  }

  if (a === "logout") {
    const me = await currentUser(r, req);
    if (me) { delete me.u.ss[me.th]; await r.set("u:" + me.key, JSON.stringify(me.u)); }
    return send(res, 200, { ok: true }, { "Set-Cookie": clearCookie() });
  }

  // změna hesla a smazání účtu: přihlášený hráč + současné heslo
  if (a === "password" || a === "delete") {
    const me = await currentUser(r, req); if (!me) fail(401, "auth.none");
    if (a === "password" && !passOk(b.pass)) fail(400, "pass.len");
    await guard(r, req);
    if (!(await verifySecret(String(b.old ?? "").slice(0, PASS_MAX), me.u.ph))) fail(401, "pass.wrong");
    if (a === "delete") { await forgetUser(r, me.key); await forgetDaily(r, me.key); await r.del("u:" + me.key, "d:" + me.key, "lf:" + me.key, "vs:" + me.key); return send(res, 200, { ok: true }, { "Set-Cookie": clearCookie() }); }
    me.u.ph = await hashSecret(b.pass);
    const keep = me.u.ss[me.th]; me.u.ss = { [me.th]: keep }; // ostatní zařízení se odhlásí
    await r.set("u:" + me.key, JSON.stringify(me.u));
    return send(res, 200, { ok: true });
  }
  fail(400, "action");
});
