// Deepr – Redis v paměti pro testy a lokální vývoj (npm run dev bez proměnných KV_REST_API_URL/TOKEN).
// Umí jen příkazy, které backend používá, se stejnými návratovými hodnotami jako @upstash/redis
// (automaticDeserialization: false: hgetall dává pole [pole, hodnota, …]) a počítá příkazy (cmds) – testy podle toho odhadují spotřebu.
export function memRedis(clock = () => Date.now()) {
  const kv = new Map(); // klíč → {v: string | Map, x: expirace v ms nebo 0}
  const st = { cmds: 0, byCmd: {} };
  const live = (k) => { const e = kv.get(k); if (!e) return null; if (e.x && e.x <= clock()) { kv.delete(k); return null; } return e; };
  const c = (name) => { st.cmds++; st.byCmd[name] = (st.byCmd[name] || 0) + 1; };
  const str = (k) => { const e = live(k); if (e && typeof e.v !== "string") throw new Error("WRONGTYPE"); return e; };
  const hash = (k, make) => { let e = live(k); if (e && !(e.v instanceof Map)) throw new Error("WRONGTYPE"); if (!e && make) { e = { v: new Map(), x: 0 }; kv.set(k, e); } return e; };
  return {
    stats: st,
    reset() { st.cmds = 0; st.byCmd = {}; },
    dump: () => kv,
    async get(k) { c("get"); const e = str(k); return e ? e.v : null; },
    async mget(...ks) { c("mget"); ks = ks.flat(); return ks.map((k) => { const e = live(k); return e && typeof e.v === "string" ? e.v : null; }); },
    async set(k, v, o = {}) {
      c("set"); const e = live(k); if (o.nx && e) return null; if (o.xx && !e) return null;
      const x = o.ex ? clock() + o.ex * 1000 : o.px ? clock() + o.px : o.keepTtl && e ? e.x : 0; kv.set(k, { v: String(v), x }); return "OK";
    },
    async del(...ks) { c("del"); let n = 0; for (const k of ks.flat()) if (live(k)) { kv.delete(k); n++; } return n; },
    async incr(k) { c("incr"); const e = str(k); const n = (e ? parseInt(e.v, 10) || 0 : 0) + 1; kv.set(k, { v: String(n), x: e ? e.x : 0 }); return n; },
    async expire(k, s) { c("expire"); const e = live(k); if (!e) return 0; e.x = clock() + s * 1000; return 1; },
    async expireat(k, s) { c("expireat"); const e = live(k); if (!e) return 0; e.x = s * 1000; return 1; },
    async pttl(k) { c("pttl"); const e = live(k); return !e ? -2 : e.x ? e.x - clock() : -1; },
    async exists(...ks) { c("exists"); return ks.flat().filter((k) => live(k)).length; },
    async hgetall(k) { c("hgetall"); const e = hash(k); return e ? [...e.v].flat() : []; },
    async hget(k, f) { c("hget"); const e = hash(k); return e && e.v.has(f) ? e.v.get(f) : null; },
    async hmget(k, ...fs) { c("hmget"); fs = fs.flat(); const e = hash(k); return fs.map((f) => (e && e.v.has(f) ? e.v.get(f) : null)); },
    async hset(k, o) { c("hset"); const e = hash(k, true); let n = 0; for (const [f, v] of Object.entries(o)) { if (!e.v.has(f)) n++; e.v.set(f, String(v)); } return n; },
    async hsetnx(k, f, v) { c("hsetnx"); const e = hash(k, true); if (e.v.has(f)) return 0; e.v.set(f, String(v)); return 1; },
    async hincrby(k, f, n) { c("hincrby"); const e = hash(k, true); const v = (parseInt(e.v.get(f), 10) || 0) + (+n || 0); e.v.set(f, String(v)); return v; },
    // HyperLogLog jako přesná množina (stejné návratové hodnoty)
    async pfadd(k, ...els) { c("pfadd"); let e = live(k); if (!e) { e = { v: new Set(), x: 0 }; kv.set(k, e); } if (!(e.v instanceof Set)) throw new Error("WRONGTYPE"); const n = e.v.size; for (const x of els.flat()) e.v.add(String(x)); return e.v.size > n ? 1 : 0; },
    async pfcount(...ks) { c("pfcount"); const u = new Set(); for (const k of ks.flat()) { const e = live(k); if (e && e.v instanceof Set) for (const x of e.v) u.add(x); } return u.size; },
    // množiny (denní ID hráčů pro přesnou návratnost)
    async sadd(k, ...els) { c("sadd"); let e = live(k); if (!e) { e = { v: new Set(), x: 0 }; kv.set(k, e); } if (!(e.v instanceof Set)) throw new Error("WRONGTYPE"); const n = e.v.size; for (const x of els.flat()) e.v.add(String(x)); return e.v.size - n; },
    async smembers(k) { c("smembers"); const e = live(k); return e && e.v instanceof Set ? [...e.v] : []; },
    async sunionstore(dst, ...ks) { c("sunionstore"); const u = new Set(); for (const k of ks.flat()) { const e = live(k); if (e && e.v instanceof Set) for (const x of e.v) u.add(x); } if (u.size) kv.set(dst, { v: u, x: 0 }); else kv.delete(dst); return u.size; },
    async scard(k) { c("scard"); const e = live(k); return e && e.v instanceof Set ? e.v.size : 0; },
    async sintercard(ks) { c("sintercard"); const sets = ks.map((k) => { const e = live(k); return e && e.v instanceof Set ? e.v : new Set(); }); let n = 0; for (const x of sets[0]) if (sets.every((t) => t.has(x))) n++; return n; },
    async scan(cur, o = {}) {
      c("scan"); const re = new RegExp("^" + String(o.match || "*").replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*").replace(/\?/g, ".") + "$");
      const keys = [...kv.keys()].filter((k) => live(k)), i = +cur || 0, n = o.count || 10, part = keys.slice(i, i + n);
      return [i + n >= keys.length ? "0" : String(i + n), part.filter((k) => re.test(k))];
    },
    // seznamy (odpovědi Odhadu pro kalibraci obtížnosti)
    async rpush(k, ...els) { c("rpush"); let e = live(k); if (!e) { e = { v: [], x: 0 }; kv.set(k, e); } if (!Array.isArray(e.v)) throw new Error("WRONGTYPE"); for (const x of els.flat()) e.v.push(String(x)); return e.v.length; },
    async lrange(k, a, b) { c("lrange"); const e = live(k); if (!e) return []; const n = e.v.length, s = a < 0 ? Math.max(0, n + a) : a, t = b < 0 ? n + b : Math.min(b, n - 1); return e.v.slice(s, t + 1); },
    async ltrim(k, a, b) { c("ltrim"); const e = live(k); if (!e) return "OK"; const n = e.v.length, s = a < 0 ? Math.max(0, n + a) : a, t = b < 0 ? n + b : Math.min(b, n - 1); e.v = e.v.slice(s, t + 1); if (!e.v.length) kv.delete(k); return "OK"; },
    async hdel(k, ...fs) { c("hdel"); const e = hash(k); if (!e) return 0; let n = 0; for (const f of fs.flat()) if (e.v.delete(f)) n++; if (!e.v.size) kv.delete(k); return n; },
  };
}
