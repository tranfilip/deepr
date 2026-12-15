// Deepr – společné věci serverových funkcí (Vercel, Node.js, region fra1): Redis, HTTP, kryptografie, limity, session.
// Soubory v api/_lib nejsou samostatné endpointy (Vercel ignoruje složky začínající podtržítkem).
import { scrypt as _scrypt, randomBytes, randomInt, timingSafeEqual, createHash, createHmac } from "node:crypto";
import { promisify } from "node:util";
import { memRedis } from "./memredis.js";

/* ---------- Redis ----------
   Produkce: Upstash Redis přes REST (proměnné KV_REST_API_URL a KV_REST_API_TOKEN, Redis.fromEnv() je nezná).
   Bez nich (lokální vývoj, testy) běží Redis v paměti procesu. Hodnoty jsou vždy řetězce (JSON skládáme sami). */
let R = null;
export async function db() {
  if (R) return R;
  const url = process.env.KV_REST_API_URL, token = process.env.KV_REST_API_TOKEN;
  if (url && token) {
    const { Redis } = await import("@upstash/redis");
    R = wrap(new Redis({ url, token, automaticDeserialization: false }));
  } else {
    if (process.env.VERCEL_ENV === "production") throw new Error("KV_REST_API_URL / KV_REST_API_TOKEN chybí");
    R = wrap(memRedis());
  }
  return R;
}
export function setDb(client) { R = client ? wrap(client) : null; return R; } // testy: vlastní Redis v paměti
// jednotné návratové hodnoty: hgetall → objekt nebo null, hmget → pole
function wrap(c) {
  if (c.__wrapped) return c;
  const obj = (r) => { if (!r) return null; if (Array.isArray(r)) { if (!r.length) return null; const o = Object.create(null); for (let i = 0; i < r.length; i += 2) o[r[i]] = r[i + 1]; return o; } return Object.keys(r).length ? r : null; };
  return {
    __wrapped: true, raw: c,
    get: (k) => c.get(k),
    mget: (ks) => c.mget(...ks),
    set: (k, v, o) => (o ? c.set(k, v, o) : c.set(k, v)),
    del: (...ks) => c.del(...ks),
    incr: (k) => c.incr(k),
    expire: (k, s) => c.expire(k, s),
    expireat: (k, s) => c.expireat(k, s),
    hgetall: async (k) => obj(await c.hgetall(k)),
    hmget: async (k, fs) => { const r = await c.hmget(k, ...fs); return Array.isArray(r) ? r : fs.map((f) => (r ? r[f] ?? null : null)); },
    hset: (k, o) => c.hset(k, o),
    hsetnx: (k, f, v) => c.hsetnx(k, f, v),
    hdel: (k, ...fs) => c.hdel(k, ...fs),
    hincrby: (k, f, n) => c.hincrby(k, f, n),
    rpush: (k, ...els) => c.rpush(k, ...els),
    lrange: (k, a, b) => c.lrange(k, a, b),
    ltrim: (k, a, b) => c.ltrim(k, a, b),
    pfadd: (k, ...els) => c.pfadd(k, ...els),
    pfcount: (...ks) => c.pfcount(...ks),
    sadd: (k, ...els) => c.sadd(k, ...els),
    scard: (k) => c.scard(k),
    sintercard: (ks) => c.sintercard(ks),
    scan: async (cur, match, count) => { const r = await c.scan(cur, { match, count }); return [String(r[0]), r[1]]; },
    // víc příkazů jedním HTTP požadavkem (Upstash pipeline); každý se počítá jako samostatný příkaz
    // cmds = [[název, ...argumenty], …] → pole výsledků
    pipe: async (cmds) => {
      if (!cmds.length) return [];
      if (typeof c.pipeline === "function") { const p = c.pipeline(); for (const [n, ...a] of cmds) p[n](...a); return p.exec(); }
      const out = []; for (const [n, ...a] of cmds) out.push(await c[n](...a)); return out;
    },
  };
}

/* ---------- HTTP ---------- */
export class HttpError extends Error { constructor(status, code, extra) { super(code); this.status = status; this.code = code; this.extra = extra; } }
export const fail = (status, code, extra) => { throw new HttpError(status, code, extra); };
export function send(res, status, obj, headers = {}) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  for (const [k, v] of Object.entries(headers)) res.setHeader(k, v);
  res.end(JSON.stringify(obj));
}
// tělo požadavku (JSON) s limitem velikosti; Vercel ho někdy už rozparsuje do req.body
export async function readJson(req, limit) {
  const len = +(req.headers["content-length"] || 0);
  if (len > limit) fail(413, "too_large");
  if (!/^application\/json\b/i.test(req.headers["content-type"] || "")) fail(415, "json_only"); // i ochrana proti CSRF z formulářů
  let b;
  try { b = req.body; } catch (e) { fail(400, "bad_json"); }
  if (b !== undefined && b !== null && typeof b === "object" && !Buffer.isBuffer(b)) {
    if (JSON.stringify(b).length > limit) fail(413, "too_large");
    return b;
  }
  let text = typeof b === "string" ? b : Buffer.isBuffer(b) ? b.toString("utf8") : null;
  if (text === null) {
    const chunks = []; let n = 0;
    for await (const ch of req) { n += ch.length; if (n > limit) fail(413, "too_large"); chunks.push(ch); }
    text = Buffer.concat(chunks).toString("utf8");
  }
  if (text.length > limit) fail(413, "too_large");
  try { const o = JSON.parse(text || "{}"); if (!o || typeof o !== "object" || Array.isArray(o)) throw 0; return o; } catch (e) { fail(400, "bad_json"); }
}
export function query(req) { try { return new URL(req.url || "/", "http://x").searchParams; } catch (e) { return new URLSearchParams(); } }
export function clientIp(req) {
  const h = req.headers || {}, f = String(h["x-forwarded-for"] || "").split(",")[0].trim();
  return (f || String(h["x-real-ip"] || "") || (req.socket && req.socket.remoteAddress) || "0").slice(0, 64);
}
export function cookies(req) {
  const o = {};
  for (const p of String((req.headers && req.headers.cookie) || "").split(";")) { const i = p.indexOf("="); if (i > 0) o[p.slice(0, i).trim()] = p.slice(i + 1).trim(); }
  return o;
}
// obal endpointu: chyby → JSON s kódem chyby (texty pro hráče má klient ve slovnících), nečekané chyby → 500
export const handler = (fn) => async (req, res) => {
  try { await fn(req, res); }
  catch (e) {
    if (e instanceof HttpError) return send(res, e.status, Object.assign({ error: e.code }, e.extra || {}), e.status === 429 && e.extra && e.extra.retry ? { "Retry-After": String(e.extra.retry) } : {});
    console.error(e);
    send(res, 500, { error: "server" });
  }
};
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* ---------- kryptografie ---------- */
const scrypt = promisify(_scrypt);
const SC = { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
const b64 = (b) => Buffer.from(b).toString("base64url");
// heslo / záchranný kód → „s1$sůl$hash“ (scrypt z node:crypto, náhodná sůl 16 B)
export async function hashSecret(s) { const salt = randomBytes(16), key = await scrypt(String(s).normalize("NFC"), salt, 32, SC); return `s1$${b64(salt)}$${b64(key)}`; }
export async function verifySecret(s, stored) {
  const [v, salt, hash] = String(stored || "").split("$");
  const want = v === "s1" && salt && hash ? Buffer.from(hash, "base64url") : Buffer.alloc(32);
  const key = await scrypt(String(s).normalize("NFC"), salt ? Buffer.from(salt, "base64url") : Buffer.alloc(16), 32, SC);
  return want.length === key.length && timingSafeEqual(want, key) && v === "s1"; // porovnání v konstantním čase
}
export const DUMMY_HASH = "s1$AAAAAAAAAAAAAAAAAAAAAA$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA"; // neznámé jméno: stejně dlouhý výpočet
export const sha = (s) => createHash("sha256").update(String(s)).digest("base64url");
export const token = (n = 32) => b64(randomBytes(n));
export function safeEq(a, b) { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && timingSafeEqual(x, y); }
// záchranný kód XXXX-XXXX-XXXX (bez 0/O, 1/I), 60 bitů
export const CODE_ABC = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export const randCode = (n) => Array.from({ length: n }, () => CODE_ABC[randomInt(CODE_ABC.length)]).join("");
export const recoveryCode = () => [randCode(4), randCode(4), randCode(4)].join("-");
export const normRecovery = (s) => String(s || "").toUpperCase().replace(/[\s-]/g, "").replace(/O/g, "0").slice(0, 40);
// podpis tokenů výzvy (HMAC): tajemství z CHALLENGE_SECRET, jinak odvozené z tokenu databáze (nic dalšího se nemusí nastavovat)
// Předpona „ponor|“ je interní (z dřívějšího názvu hry) – NEMĚNIT, jinak přestanou platit tokeny hráčů v běžících výzvách.
export function secret() {
  const s = process.env.CHALLENGE_SECRET || (process.env.KV_REST_API_TOKEN ? "ponor|" + process.env.KV_REST_API_TOKEN : "ponor-dev-secret");
  return createHash("sha256").update(s).digest();
}
export function sign(obj) { const p = b64(JSON.stringify(obj)); return p + "." + createHmac("sha256", secret()).update(p).digest("base64url").slice(0, 32); }
export function unsign(t) {
  const s = String(t || ""), i = s.lastIndexOf(".");
  if (i < 1 || s.length > 1200) return null;
  const p = s.slice(0, i), mac = createHmac("sha256", secret()).update(p).digest("base64url").slice(0, 32);
  if (!safeEq(mac, s.slice(i + 1))) return null;
  try { return JSON.parse(Buffer.from(p, "base64url").toString("utf8")); } catch (e) { return null; }
}

/* ---------- limity požadavků ----------
   limit(): v Redisu (INCR + EXPIRE jen u prvního), pro přihlášení, registraci a zakládání výzev.
   memLimit(): v paměti instance funkce (zdarma, jen orientační) pro časté dotazy (polling, průběh). */
export async function limit(r, key, max, sec) {
  const n = await r.incr(key);
  if (n === 1) await r.expire(key, sec);
  if (n > max) fail(429, "rate", { retry: sec });
  return n;
}
const ML = new Map();
export function memLimit(key, max, ms) {
  const now = Date.now(); let e = ML.get(key);
  if (!e || e.reset <= now) { e = { n: 0, reset: now + ms }; ML.set(key, e); if (ML.size > 5000) for (const [k, v] of ML) if (v.reset <= now) ML.delete(k); }
  if (++e.n > max) fail(429, "rate", { retry: Math.ceil((e.reset - now) / 1000) });
}

/* ---------- jména ---------- */
// uživatelské jméno: 3–20 znaků, latinská písmena (i s diakritikou), číslice, _ a tečka; ne na začátku/konci a ne dvě za sebou
export function checkName(s) {
  const n = String(s ?? "").normalize("NFC").trim();
  if (n.length < 3 || n.length > 20) return { error: "name.len" };
  if (!/^[\p{Script=Latin}0-9_.]+$/u.test(n) || /^\.|\.$|\.\./.test(n)) return { error: "name.chars" };
  if (isRude(n)) return { error: "name.rude" };
  return { name: n, key: n.toLowerCase() };
}
// přezdívka hosta ve výzvě: 2–20 znaků, navíc mezera a pomlčka
export function checkNick(s) {
  const n = String(s ?? "").normalize("NFC").replace(/\s+/g, " ").trim();
  if (n.length < 2 || n.length > 20) return { error: "nick.len" };
  if (!/^[\p{Script=Latin}0-9_. -]+$/u.test(n)) return { error: "nick.chars" };
  if (isRude(n)) return { error: "name.rude" };
  return { name: n, key: n.toLowerCase() };
}
// filtr sprostých slov (cs/en/de): normalizace (bez diakritiky, malá písmena, 0→o, 1→i, 3→e, 4→a, 5→s, 7→t, @→a, $→s), pak hledání kořenů.
// SUB = kořen kdekoli ve jméně; WORD = jen jako celé jméno nebo samostatné slovo (kratší kořeny, které by jinak chytaly nevinná slova).
const SUB = ["kurv", "kurev", "pica", "pici", "picu", "picus", "kokot", "curak", "zmrd", "mrdat", "mrdka", "mrdk", "vymrd", "hovno", "hovna", "sracka", "sraci", "kunda", "kundo", "buzerant", "buzna", "jebat", "jeban", "jebn", "vyjeb", "zajeb", "pojeb", "debil", "kretén", "kreten", "prdel", "sulin", "cigan", "cikan", "negr",
  "fuck", "shit", "cunt", "bitch", "nigg", "nigga", "faggot", "whore", "slut", "dickhead", "cocksuck", "pussy", "asshole", "bastard", "rapist", "hitler", "penis", "vagina", "porn", "wank", "twat", "retard", "motherf", "jerkoff",
  "scheiss", "scheis", "fotze", "ficken", "ficker", "arschl", "arschg", "hurens", "wichser", "nutte", "schlampe", "missgeburt", "spast", "schwuchtel", "neger", "kanake", "fick", "pimmel", "titten", "behindert"];
const WORD = ["ass", "dick", "cock", "fag", "hure", "arsch", "sex", "kys", "anal", "piča", "pico", "srac", "srat", "chcanky", "hitler", "ss", "sieg", "heil", "kkk", "nazi", "cum", "mongo", "fuk"];
export function isRude(s) {
  const n = String(s).toLowerCase().replace(/ß/g, "ss").normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[0134578@$]/g, (c) => ({ 0: "o", 1: "i", 3: "e", 4: "a", 5: "s", 7: "t", 8: "b", "@": "a", $: "s" })[c]);
  const flat = n.replace(/[^a-z]/g, ""), words = n.split(/[^a-z]+/).filter(Boolean);
  if (SUB.some((w) => flat.includes(w.normalize("NFD").replace(/[\u0300-\u036f]/g, "")))) return true;
  const W = WORD.map((w) => w.normalize("NFD").replace(/[\u0300-\u036f]/g, ""));
  return words.some((w) => W.includes(w)) || W.includes(flat);
}

/* ---------- session ----------
   Cookie pn_s = „jméno~token“ (httpOnly, Secure, SameSite=Lax, 90 dní). V databázi je jen hash tokenu v záznamu hráče
   (u:jméno → {ss: {hash: platnost}}), takže ověření session je jeden příkaz GET. */
export const SESSION_DAYS = 90, SESSION_MS = SESSION_DAYS * 864e5, MAX_SESSIONS = 10;
export const COOKIE = "pn_s";
export function sessionCookie(key, tok) {
  return `${COOKIE}=${encodeURIComponent(key)}~${tok}; Path=/; Max-Age=${SESSION_DAYS * 86400}; HttpOnly; Secure; SameSite=Lax`;
}
export const clearCookie = () => `${COOKIE}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax`;
export function parseSession(req) {
  const v = cookies(req)[COOKIE]; if (!v || v.length > 200) return null;
  const i = v.lastIndexOf("~"); if (i < 1) return null;
  let key; try { key = decodeURIComponent(v.slice(0, i)); } catch (e) { return null; }
  const tok = v.slice(i + 1);
  return /^[A-Za-z0-9_-]{20,80}$/.test(tok) && key.length <= 40 ? { key, tok, th: sha(tok) } : null;
}
// přidá novou session do záznamu hráče (prošlé smaže, nejvýš MAX_SESSIONS nejnovějších)
export function addSession(u, now = Date.now()) {
  const tok = token(), ss = Object.entries(u.ss || {}).filter(([, x]) => x > now).sort((a, b) => b[1] - a[1]).slice(0, MAX_SESSIONS - 1);
  u.ss = Object.fromEntries(ss); u.ss[sha(tok)] = now + SESSION_MS;
  return tok;
}
export const parseUser = (s) => { try { const u = JSON.parse(s); return u && typeof u === "object" && u.n ? u : null; } catch (e) { return null; } };
// přihlášený hráč z cookie (jeden GET), jinak null
export async function currentUser(r, req, extra = []) {
  const s = parseSession(req); if (!s) return null;
  const vals = extra.length ? await r.mget(["u:" + s.key, ...extra.map((k) => k + s.key)]) : [await r.get("u:" + s.key)];
  const u = parseUser(vals[0]);
  if (!u || !u.ss || !(u.ss[s.th] > Date.now())) return null;
  return { key: s.key, u, th: s.th, extra: vals.slice(1) };
}
