// Deepr – nezávislý přepočet čísel přehledu správce přímo z dat v Redisu a porovnání s tím, co vrací stats() (api/admin.js).
// Počítá jinou cestou než přehled: celé denní množiny hráčů (SMEMBERS) místo SCARD/SINTERCARD/SUNIONSTORE, kalendářní dny
// přes Intl (Europe/Prague) bez lastDays/dayOf, účty a rekordy z klíčů u:/d:, výzvy z klíčů c:* (žijí 7 dní) a Denní ponor
// ze záznamů jednotlivých hráčů dl:p:<n> místo agregace dl:a:<n>.
// Jen čte. Velikost přenosu roste s počtem hráčů (množiny se stahují celé) – na produkci spouštěj ručně (npm run check:stats).
// verify(r, s, now) → {rows: [[metrika, přehled, přepočet, ok, poznámka?]], bad: počet nesouhlasících}
import { DAILY } from "../api/_lib/daily.js";

const PRG = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Prague", year: "numeric", month: "2-digit", day: "2-digit" });
const pragueDay = (ms) => PRG.format(new Date(ms));
const obj = (r) => { if (!r) return {}; if (Array.isArray(r)) { const o = {}; for (let i = 0; i < r.length; i += 2) o[r[i]] = r[i + 1]; return o; } return r; };
const parse = (s) => { try { return JSON.parse(s); } catch (e) { return null; } };
const n0 = (v) => Math.max(0, +v || 0);

async function scanAll(r, match) {
  const out = []; let cur = "0", guard = 0;
  do { const [c, ks] = await r.scan(cur, match, 1000); cur = c; out.push(...ks); } while (cur !== "0" && ++guard < 1000);
  return [...new Set(out)];
}

export async function verify(r, s, now = Date.now()) {
  // 30 kalendářních dní v Praze končících dnes (posun data přes UTC kalendář, ne po 24 h)
  const [y, m, d] = pragueDay(now).split("-").map(Number), days = [];
  for (let i = 29; i >= 0; i--) days.push(new Date(Date.UTC(y, m - 1, d - i)).toISOString().slice(0, 10));
  const today = days[29];
  const head = await r.pipe([["hgetall", "st:t"], ...days.map((x) => ["hgetall", "st:d:" + x]), ...days.map((x) => ["smembers", "st:s:" + x]), ...days.map((x) => ["pfcount", "st:u:" + x]), ["pfcount", "st:u"]]);
  const T = obj(head[0]), D = days.map((x, k) => obj(head[1 + k])), SM = days.map((x, k) => new Set(head[31 + k] || [])), HL = days.map((x, k) => n0(head[61 + k])), hAll = n0(head[91]);
  const s0 = T.s0 || null, full = days.map((x) => !!s0 && x > s0);
  const U = days.map((x, k) => (full[k] ? SM[k].size : Math.max(SM[k].size, HL[k]))), G = D.map((o) => n0(o.g));
  const union = (ks) => { const u = new Set(); for (const k of ks) for (const id of SM[k]) u.add(id); return u.size; };
  const idx = (a, b) => [...Array(b - a)].map((_, i) => a + i);
  const p7 = idx(23, 30).every((k) => full[k]) ? union(idx(23, 30)) : null, p30 = full.every(Boolean) ? union(idx(0, 30)) : null;
  // návratnost: hráči dne k, kteří hráli i den k+1; k+1 musí být ukončený den (≤ včera)
  let base = 0, back = 0;
  for (let k = 0; k <= 27; k++) { if (!full[k] || !SM[k].size) continue; base += SM[k].size; for (const id of SM[k]) if (SM[k + 1].has(id)) back++; }
  let tBack = null; if (full[28]) { tBack = 0; for (const id of SM[28]) if (SM[29].has(id)) tBack++; }
  const byMode = { hl: n0(T["g:hl"]), est: n0(T["g:est"]), dl: n0(T["g:dl"]) }, byLang = { cs: n0(T["l:cs"]), en: n0(T["l:en"]), de: n0(T["l:de"]) };
  const gAll = byMode.hl + byMode.est + byMode.dl, lAll = byLang.cs + byLang.en + byLang.de, sum = (a) => a.reduce((x, z) => x + z, 0);
  const f0 = days.findIndex((x, k) => G[k] > 0 || U[k] > 0), done = f0 >= 0 ? idx(f0, 29) : [];

  // účty a rekordy
  const ukeys = (await scanAll(r, "u:*")).filter((k) => k.startsWith("u:"));
  const acc = { total: ukeys.length, today: 0, d7: 0, d30: 0 }, best = { hl: [], est: [] };
  for (let i = 0; i < ukeys.length; i += 20) {
    const part = ukeys.slice(i, i + 20), vals = await r.mget([...part, ...part.map((k) => "d:" + k.slice(2))]);
    part.forEach((k, j) => {
      const u = parse(vals[j]), dd = parse(vals[part.length + j]);
      if (u && u.ct) { const day = pragueDay(u.ct); if (day === today) acc.today++; if (days.slice(23).includes(day)) acc.d7++; if (days.includes(day)) acc.d30++; }
      for (const md of ["hl", "est"]) { const v = dd && dd[md] && +dd[md].best; if (v > 0) best[md].push(Math.round(v)); }
    });
  }
  for (const md of ["hl", "est"]) best[md] = best[md].sort((a, b) => b - a).slice(0, 10);

  // výzvy z klíčů c:* (TTL 7 dní → dny today-5 … today jsou v databázi celé)
  const ckeys = (await scanAll(r, "c:*")).filter((k) => /^c:[A-Z0-9]{6}$/.test(k)), cDay = {}, cpDay = {};
  for (let i = 0; i < ckeys.length; i += 20) {
    const part = ckeys.slice(i, i + 20), hs = await r.pipe(part.map((k) => ["hgetall", k]));
    hs.forEach((h) => { h = obj(h); const meta = parse(h.meta); if (!meta || !meta.cr) return; const day = pragueDay(meta.cr); cDay[day] = (cDay[day] || 0) + 1; cpDay[day] = (cpDay[day] || 0) + Object.keys(h).filter((f) => f.startsWith("p:")).length; });
  }
  const cWin = days.slice(24);

  // Denní ponor ze záznamů hráčů (bez testovacích x:1)
  const dd = (s.daily && s.daily.days) || [], recs = dd.length ? await r.pipe(dd.map((x) => ["hgetall", "dl:p:" + x.n])) : [];
  const dlRows = dd.map((x, i) => {
    const L = Object.entries(obj(recs[i])).filter(([k]) => k !== "_").map(([, v]) => parse(v)).filter((p) => p && Number.isFinite(p.d) && !p.x).map((p) => p.d).sort((a, b) => a - b);
    const n = L.length, avg = n ? Math.round(L.reduce((a, b) => a + b, 0) / n) : 0, med = n ? Math.round((L[(n - 1) >> 1] + L[n >> 1]) / 2) : 0;
    return { n: x.n, d: DAILY.dateOf(x.n), u: n, avg, med };
  });

  const rows = [], P = s.players, Gs = s.games;
  const row = (name, a, b, note, tol = 0) => rows.push([name, a, b, a === b || (typeof a === "number" && typeof b === "number" && Math.abs(a - b) <= tol), note || ""]);
  const r1 = (x) => (x == null ? null : Math.round(x * 1000) / 1000);
  row("den přehledu (Europe/Prague)", s.today, today);
  row("hry dnes", Gs.today, G[29]);
  row("hry 7 dní", Gs.d7, sum(G.slice(23)));
  row("hry 30 dní", Gs.d30, sum(G));
  row("hry celkem (součet režimů)", Gs.total, gAll);
  row("hry celkem podle jazyka = podle režimu", lAll, gAll, "každá hra má jeden režim i jazyk");
  row("hry za den v průměru (ukončené dny se statistikami)", r1(Gs.avgDay), r1(done.length ? sum(done.map((k) => G[k])) / done.length : null));
  for (const md of ["hl", "est", "dl"]) row("hry podle režimu: " + md, s.byMode[md], byMode[md]);
  for (const l of ["cs", "en", "de"]) row("hry podle jazyka: " + l, s.byLang[l], byLang[l]);
  row("hráči dnes", P.today, U[29], full[29] ? "přesně z množiny" : "HLL (den bez úplné množiny)");
  days.forEach((x, k) => { if (s.days[k].u !== U[k] || s.days[k].g !== G[k] || s.days[k].d !== x) row("graf " + x + " (hry/hráči)", s.days[k].d + " " + s.days[k].g + "/" + s.days[k].u, x + " " + G[k] + "/" + U[k]); });
  row("hráči 7 dní", P.d7, p7 ?? P.d7, p7 == null ? "HLL, nejde přepočítat přesně (některý den bez úplné množiny)" : "přesně (sjednocení množin)");
  row("hráči 30 dní", P.d30, p30 ?? P.d30, p30 == null ? "HLL, nejde přepočítat přesně (některý den bez úplné množiny)" : "přesně (sjednocení množin)");
  row("hráči celkem ≥ 30 dní", P.total >= P.d30, true, "HLL st:u = " + hAll);
  row("průměrně hráčů za ukončený den", r1(P.avgDay), r1(done.length ? sum(done.map((k) => U[k])) / done.length : null));
  row("her na hráče · 30 dní", r1(s.perPlayer.d30), r1(P.d30 ? sum(G) / P.d30 : 0));
  row("návratnost: základ (hráčodny)", s.retention.base, base);
  row("návratnost: vrátilo se", s.retention.back, back);
  row("návratnost: podíl", r1(s.retention.rate), r1(base ? back / base : null));
  row("návratnost průběžně: včera → dnes", s.retention.today.back, tBack);
  for (const x of s.retention.days) { const k = days.indexOf(x.d); const b2 = full[k] ? [...SM[k]].filter((id) => SM[k + 1].has(id)).length : null; if (x.back !== b2 || x.u !== U[k]) row("návratnost " + x.d, x.back + "/" + x.u, b2 + "/" + U[k]); }
  row("účty celkem", s.accounts.total, acc.total);
  row("účty nové dnes", s.accounts.today, acc.today);
  row("účty nové 7 dní", s.accounts.d7, acc.d7);
  row("účty nové 30 dní", s.accounts.d30, acc.d30);
  for (const md of ["hl", "est"]) row("žebříček " + md, JSON.stringify(s.best[md].map((x) => x.d)), JSON.stringify(best[md]));
  row("výzvy (posledních 6 dní, z klíčů c:*)", sum(s.days.slice(24).map((x, k) => n0(D[24 + k].c))), sum(cWin.map((x) => cDay[x] || 0)), "rozdíl = výzvy smazané/prošlé nebo dvojí započtení odvety");
  row("hráči ve výzvách (posledních 6 dní, podle dne založení)", sum(s.days.slice(24).map((x, k) => n0(D[24 + k].cp))), sum(cWin.map((x) => cpDay[x] || 0)), "orientačně: připojení po půlnoci se počítá do dalšího dne", Infinity);
  for (const x of dlRows) {
    const a = dd.find((z) => z.n === x.n);
    if (!a || a.u !== x.u || (x.u && (a.avg !== x.avg || a.med !== x.med))) row("Denní ponor #" + x.n + " (hráčů/průměr/medián)", a ? a.u + "/" + a.avg + "/" + a.med : "–", x.u + "/" + x.avg + "/" + x.med, "rozdíl může způsobit smazaný účet (záznam zmizí, statistika dne zůstane)");
    else row("Denní ponor #" + x.n, a.u + "/" + a.avg + "/" + a.med, x.u + "/" + x.avg + "/" + x.med);
  }
  return { rows, bad: rows.filter((x) => !x[3]).length };
}
