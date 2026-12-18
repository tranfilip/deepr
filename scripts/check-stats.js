// Deepr – kontrola statistik přehledu správce:
//  1. smysl: hry vs. hráči po dnech (posledních 30), monotónnost hráčů (statsWarnings),
//  2. nezávislý přepočet všech čísel přehledu přímo z dat v Redisu (scripts/stats-verify.js) a porovnání.
// Spuštění proti produkci: KV_REST_API_URL=… KV_REST_API_TOKEN=… node scripts/check-stats.js [max her na hráče]
// Jen čte (přehled ≈ 130 příkazů + účty/10; přepočet ≈ 100 příkazů + účty/20 + výzvy/20 a stahuje celé denní množiny);
// kód 1 = našlo problém. Přehled při výpočtu poprvé uloží s0 do st:t (stejně jako při otevření /admin).
import { db } from "../api/_lib/core.js";
import { stats } from "../api/admin.js";
import { statsWarnings, MAX_GAMES_PER_PLAYER } from "../api/_lib/stats.js";
import { verify } from "./stats-verify.js";

const r = await db(), now = Date.now(), s = await stats(r, now), w = statsWarnings(s, +process.argv[2] || MAX_GAMES_PER_PLAYER);
for (const d of s.days.slice(-7)) console.log(`${d.d}  her ${String(d.g).padStart(6)}  hráčů ${String(d.u).padStart(5)}`);
console.log(`hráči: dnes ${s.players.today}, 7 dní ${s.players.d7}, 30 dní ${s.players.d30}, celkem ${s.players.total} · přesná návratnost od ${s.retention.since || "–"}`);
const v = await verify(r, s, now), W = Math.max(...v.rows.map((x) => x[0].length));
console.log("\nmetrika".padEnd(W + 1) + "  přehled | přepočet");
for (const [n, a, b, ok, note] of v.rows) console.log(`${ok ? " " : "✗"} ${n.padEnd(W)}  ${a} | ${b}${note ? "  (" + note + ")" : ""}`);
if (w.length) console.log("✗ " + w.join("\n✗ "));
if (w.length || v.bad) process.exit(1);
console.log("Statistiky v pořádku");
