// Deepr – synchronizace dat přihlášeného hráče mezi zařízeními.
// GET /api/sync → {data}: celá data účtu (jeden příkaz MGET: session + data).
// POST /api/sync {data}: změny ze zařízení; server je sloučí s uloženými (src/slouceni.js) → MGET + SET.
import { db, handler, send, fail, readJson, currentUser, memLimit, clientIp } from "./_lib/core.js";
import "../src/slouceni.js";
const SYNC = globalThis.DEEPR_SYNC;

export default handler(async (req, res) => {
  const r = await db();
  memLimit("sy:" + clientIp(req), 60, 60000);
  if (req.method !== "GET" && req.method !== "POST") fail(405, "method");
  const body = req.method === "POST" ? await readJson(req, 600 * 1024) : null;
  const me = await currentUser(r, req, ["d:"]);
  if (!me) fail(401, "auth.none");
  let stored = null; try { stored = me.extra[0] ? JSON.parse(me.extra[0]) : null; } catch (e) {}
  if (req.method === "GET") return send(res, 200, { user: { name: me.u.n }, data: stored ? SYNC.clean(stored) : null });
  const merged = SYNC.merge(stored || {}, body.data);
  await r.set("d:" + me.key, JSON.stringify(merged));
  send(res, 200, { ok: true, seq: { hl: merged.hl.seq, est: merged.est.seq } });
});
