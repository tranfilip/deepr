// Deepr – anonymní statistika spuštění hry: POST /api/stats {i: anonymní ID, m: režim, l: jazyk} → 204.
// Klient posílá bez čekání na odpověď a chyby ignoruje. Limit v paměti instance (žádný příkaz Redisu navíc).
import { db, handler, fail, readJson, memLimit, clientIp } from "./_lib/core.js";
import { statGame, anonOk, STAT_MODES, STAT_LANGS } from "./_lib/stats.js";

export default handler(async (req, res) => {
  if (req.method !== "POST") fail(405, "method");
  memLimit("st:" + clientIp(req), 30, 60000);
  const b = await readJson(req, 512);
  if (!anonOk(b.i) || !STAT_MODES.includes(b.m) || !STAT_LANGS.includes(b.l)) fail(400, "bad");
  await statGame(await db(), b.i, b.m, b.l);
  res.statusCode = 204; res.setHeader("Cache-Control", "no-store"); res.end();
});
