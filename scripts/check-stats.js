// Deepr – kontrola statistik přehledu správce: porovná hry a hráče po dnech (posledních 30) a upozorní,
// když je hráčů nesmyslně málo vůči hrám (např. počet hráčů z neúplné denní množiny).
// Spuštění proti produkci: KV_REST_API_URL=… KV_REST_API_TOKEN=… node scripts/check-stats.js [max her na hráče]
// Jen čte (jedno obnovení přehledu ≈ 95 příkazů + účty/10); kód 1 = našlo problém.
import { db } from "../api/_lib/core.js";
import { stats } from "../api/admin.js";
import { statsWarnings, MAX_GAMES_PER_PLAYER } from "../api/_lib/stats.js";

const s = await stats(await db()), w = statsWarnings(s, +process.argv[2] || MAX_GAMES_PER_PLAYER);
for (const d of s.days.slice(-7)) console.log(`${d.d}  her ${String(d.g).padStart(6)}  hráčů ${String(d.u).padStart(5)}`);
console.log(`hráči: dnes ${s.players.today}, 7 dní ${s.players.d7}, 30 dní ${s.players.d30}, celkem ${s.players.total} · přesná návratnost od ${s.retention.since || "–"}`);
if (w.length) { console.log("✗ " + w.join("\n✗ ")); process.exit(1); }
console.log("Statistiky v pořádku");
