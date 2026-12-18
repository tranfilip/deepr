// Deepr – Denní ponor: každý den stejných 6 otázek Odhadu pro všechny hráče, jeden pokus, srovnání s ostatními.
//   GET  /api/daily?n=12                       → sada otázek hádanky #12 (cache na CDN, sada se nemění)
//   POST /api/daily {action:"done", n, g, gid?, f?} → uloží výsledek (jen první pokus) a vrátí souhrn dne
//   POST /api/daily {action:"res", n, gid?, f?}     → souhrn dne a můj výsledek (po návratu na výsledek, na úvodu)
// t = 1: hra správce (zařízení vyřazené ze statistik) – výsledek se uloží, ale nepočítá se do statistik dne.
// g = 6 odhadů (0 = bez odpovědi), gid = tajné ID zařízení hosta (jako ve výzvách), f = ID soupeřů z výzev v tomto zařízení.
// Přihlášený hráč hraje pod účtem (u:<jméno>) a jeho kamarádi jsou navíc soupeři z bilance vs:<jméno> (api/challenge.js).
// Hloubku počítá server z hodnot v datech. Spotřeba: výsledek hosta ≈ 10 příkazů, přihlášeného ≈ 12; obnovení souhrnu 2 / 4.
import { db, handler, send, fail, readJson, query, memLimit, clientIp, currentUser } from "./_lib/core.js";
import { statsOff } from "./_lib/stats.js";
import { DAILY, daySet, rowsOf, valsOf, guesses, submit, pub, nOk, gidOk, guestPid, pidOk } from "./_lib/daily.js";

const parse = (s) => { try { return JSON.parse(s); } catch (e) { return null; } };
const obj = (r) => { if (!r) return {}; if (Array.isArray(r)) { const o = {}; for (let i = 0; i < r.length; i += 2) o[r[i]] = r[i + 1]; return o; } return r; };
const MAXF = 60;
// kamarádi: soupeři z výzev (ID ze zařízení + bilance přihlášeného), bez mě
function friendIds(f, vs, mine) {
  const o = new Map();
  if (Array.isArray(f)) for (const x of f.slice(0, MAXF)) if (pidOk(x)) o.set(x, "");
  for (const id in vs || {}) { if (!pidOk(id)) continue; const v = parse(vs[id]); o.set(id, v && typeof v.n === "string" ? v.n.slice(0, 20) : ""); }
  for (const m of mine) o.delete(m);
  return [...o].slice(0, MAXF * 2);
}
async function friends(r, n, ids) {
  if (!ids.length) return [];
  const v = await r.hmget("dl:p:" + n, ids.map(([id]) => id)), out = [];
  ids.forEach(([id, nm], i) => { const p = parse(v[i]); if (p && Number.isFinite(p.d)) out.push({ id, n: nm, d: p.d }); });
  return out;
}

export default handler(async (req, res) => {
  const r = await db(), now = Date.now(), ip = clientIp(req);
  if (req.method === "GET") {
    memLimit("dg:" + ip, 60, 60000);
    const n = +query(req).get("n");
    if (!nOk(n, now, 2)) fail(400, "dl.n");
    const q = rowsOf(await daySet(r, n));
    return send(res, 200, { n, q }, { "Cache-Control": "public, max-age=600, s-maxage=86400" });
  }
  if (req.method !== "POST") fail(405, "method");
  memLimit("dp:" + ip, 60, 60000);
  const b = await readJson(req, 8 * 1024), n = +b.n;
  if (!nOk(n, now, 2)) fail(400, "dl.n");
  const me = await currentUser(r, req), gp = gidOk(b.gid) ? guestPid(b.gid) : null;
  if (!me && !gp) fail(400, "gid");
  const pid = me ? "u:" + me.key : gp, mine = [pid, gp].filter(Boolean), vsCmd = me ? [["hgetall", "vs:" + me.key]] : [];

  if (b.action === "done") {
    const g = guesses(b.g); if (!g) fail(400, "dl.g");
    const x = await submit(r, n, pid, g, now, vsCmd, b.t === 1 || statsOff());
    const fr = await friends(r, n, friendIds(b.f, me ? obj(x.rest[0]) : null, mine));
    return send(res, 200, { n, me: { d: x.rec.d, g: x.rec.g, s: x.s, f: x.rec.f ? 1 : 0, new: x.isNew ? 1 : 0 }, st: pub(x.st), fr });
  }
  if (b.action === "res") {
    // můj výsledek (pod účtem, nebo z tohoto zařízení jako host – před přihlášením) + statistiky dne (+ bilance soupeřů)
    const out = await r.pipe([["hmget", "dl:p:" + n, ...mine], ["hgetall", "dl:a:" + n], ...vsCmd]);
    const recs = (Array.isArray(out[0]) ? out[0] : mine.map((f) => (out[0] ? out[0][f] : null))).map(parse), rec = recs.find((p) => p && Number.isFinite(p.d));
    const agg = obj(out[1]);
    if (!rec) { // výsledek na serveru pod tímto ID není (z účtu, z jiného zařízení): percentil z hloubky, kterou zná klient
      const st = pub(DAILY.summary(agg, null)), d = Number(b.d);
      if (Number.isInteger(d) && d >= 0 && d <= DAILY.N * 1000) { const p = DAILY.pctOf(agg, d); if (p !== null) st.pct = p; }
      return send(res, 200, { n, me: null, st });
    }
    const gr = DAILY.grade(valsOf(await daySet(r, n)), rec.g);
    const fr = await friends(r, n, friendIds(b.f, me ? obj(out[2]) : null, mine));
    return send(res, 200, { n, me: { d: rec.d, g: rec.g, s: gr.s, f: rec.f ? 1 : 0 }, st: pub(DAILY.summary(agg, { d: rec.d, b: gr.b })), fr });
  }
  fail(400, "action");
});
