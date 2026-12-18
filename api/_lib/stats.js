// Deepr – anonymní statistiky hraní (jen pro správce, /admin). Úsporně: denní agregace v Redisu, žádný záznam za otázku.
// Klíče (předpona st:):
//   st:d:<YYYY-MM-DD> = hash za den (čas Europe/Prague): g = her, c = nových výzev, cp = hráčů zapojených do výzev
//   st:t              = hash za celou dobu: g:hl, g:est, g:dl (hry podle režimu, dl = Denní ponor), l:cs/en/de (podle jazyka), c, cp
//   st:u:<YYYY-MM-DD> = HyperLogLog anonymních ID hráčů za den, st:u = za celou dobu
//   st:s:<YYYY-MM-DD> = množina anonymních ID hráčů za den (TTL 35 dní) – přesný počet hráčů dne a průnik dvou dnů (návratnost)
// Hráč = náhodné ID zařízení z localStorage; přihlášený hráč = ID odvozené z účtu (playerKey), takže stejný člověk
// na telefonu i počítači je jeden hráč. Žádné jméno, IP ani jiný osobní údaj. Jedna hra = 7 příkazů v jedné pipeline.
// Testovací nasazení (Vercel Preview) do statistik nezapisují (statsOff) – mohou mít stejný Redis jako produkce.
import { sha, secret, parseSession } from "./core.js";
export const statsOff = () => !!process.env.VERCEL_ENV && process.env.VERCEL_ENV !== "production";
// ID hráče pro statistiky: přihlášený (cookie sezení) → „a“ + hash jména účtu s tajemstvím serveru (z ID nejde zpětně
// zjistit jméno, žádný příkaz Redisu navíc); jinak anonymní ID zařízení. Platnost sezení se neověřuje: podvržená cookie
// dá jen další ID, stejně jako náhodné anonymní ID.
export function playerKey(req, anon) {
  const s = req && parseSession(req);
  return s ? "a" + sha("st|" + secret() + "|" + s.key.toLowerCase()).slice(0, 20) : anon;
}
export const STAT_MODES = ["hl", "est", "dl"], STAT_LANGS = ["cs", "en", "de"];
const DF = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Prague", year: "numeric", month: "2-digit", day: "2-digit" });
export const dayOf = (ms = Date.now()) => DF.format(new Date(ms)); // YYYY-MM-DD
// posledních n dní (nejstarší první), krok po 24 h od poledne, ať přechod letního času nic nepřeskočí
export function lastDays(n, now = Date.now()) {
  const [y, m, d] = dayOf(now).split("-").map(Number), base = Date.UTC(y, m - 1, d, 12), out = [];
  for (let i = n - 1; i >= 0; i--) out.push(new Date(base - i * 864e5).toISOString().slice(0, 10));
  return out;
}
export const SET_TTL = 35 * 86400;
export const anonOk = (s) => typeof s === "string" && /^[A-Za-z0-9_-]{12,40}$/.test(s);
export async function statGame(r, id, m, l, now = Date.now()) {
  const d = dayOf(now);
  await r.pipe([["hincrby", "st:d:" + d, "g", 1], ["hincrby", "st:t", "g:" + m, 1], ["hincrby", "st:t", "l:" + l, 1], ["pfadd", "st:u:" + d, id], ["pfadd", "st:u", id], ["sadd", "st:s:" + d, id], ["expire", "st:s:" + d, SET_TTL]]);
}
// výzva: nová (c) a/nebo zapojený hráč (cp); chyba statistiky nesmí shodit výzvu
export async function statChallenge(r, created, now = Date.now()) {
  if (statsOff()) return;
  try {
    const d = dayOf(now), cmds = [["hincrby", "st:d:" + d, "cp", 1], ["hincrby", "st:t", "cp", 1]];
    if (created) cmds.push(["hincrby", "st:d:" + d, "c", 1], ["hincrby", "st:t", "c", 1]);
    await r.pipe(cmds);
  } catch (e) { console.error("stat", e && e.message); }
}
// Kontrola smyslu statistik přehledu (stats() z api/admin.js): hráčů za den nesmí být nesmyslně málo vůči hrám.
// Vrací pole varování (prázdné = v pořádku). Používá scripts/check-stats.js a tests/api.test.js.
export const MAX_GAMES_PER_PLAYER = 40;
export function statsWarnings(s, maxGpp = MAX_GAMES_PER_PLAYER) {
  const w = [];
  for (const d of s.days || []) {
    if (d.g > 0 && !d.u) w.push(`${d.d}: ${d.g} her, ale 0 hráčů`);
    else if (d.u && d.g / d.u > maxGpp) w.push(`${d.d}: ${d.g} her na ${d.u} hráčů (${(d.g / d.u).toFixed(1)} her na hráče, limit ${maxGpp})`);
  }
  const P = s.players || {}, last = (s.days || [])[(s.days || []).length - 1];
  if (last && P.today !== last.u) w.push(`hráči dnes (${P.today}) nesouhlasí s grafem (${last.u})`);
  if (P.d7 < P.today || P.d30 < P.d7 || P.total < P.d30) w.push(`hráči nejsou monotónní: dnes ${P.today}, 7 dní ${P.d7}, 30 dní ${P.d30}, celkem ${P.total}`);
  return w;
}
