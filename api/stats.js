// Deepr – anonymní statistiky hraní:
//   POST /api/stats {i: anonymní ID, m: režim, l: jazyk} → 204 (spuštění hry)
//   POST /api/stats {q: [[ID otázky, tip], …]} → 204 (odpovědi z konce hry Odhadu pro kalibraci obtížnosti Denního ponoru;
//        jeden RPUSH do qa:log, pásmo odchylky počítá server z hodnoty v datech, viz api/_lib/daily.js)
// Klient posílá bez čekání na odpověď a chyby ignoruje. Limit v paměti instance (žádný příkaz Redisu navíc).
import { db, handler, fail, readJson, memLimit, clientIp } from "./_lib/core.js";
import { statGame, anonOk, STAT_MODES, STAT_LANGS } from "./_lib/stats.js";

export default handler(async (req, res) => {
  if (req.method !== "POST") fail(405, "method");
  const b = await readJson(req, 1024);
  if (b.q !== undefined) {
    memLimit("sq:" + clientIp(req), 20, 60000);
    const { logAnswers } = await import("./_lib/daily.js"); // data otázek až tady (spuštění hry je nenačítá)
    if (!(await logAnswers(await db(), b.q))) fail(400, "bad");
  } else {
    memLimit("st:" + clientIp(req), 30, 60000);
    if (!anonOk(b.i) || !STAT_MODES.includes(b.m) || !STAT_LANGS.includes(b.l)) fail(400, "bad");
    await statGame(await db(), b.i, b.m, b.l);
  }
  res.statusCode = 204; res.setHeader("Cache-Control", "no-store"); res.end();
});
