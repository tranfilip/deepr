// Testy serverových endpointů (api/auth.js, api/sync.js, api/challenge.js) s Redisem v paměti a posouvatelnými hodinami:
// registrace, přihlášení na dvou zařízeních, synchronizace, limity a zámky, obnova a změna hesla, smazání účtu,
// živá výzva dvou hráčů, pozdější hra proti duchům, kontrola průběhu, odveta, plná a prošlá výzva, spotřeba příkazů Redis.
// Spuštění: npm test
import { memRedis } from "../api/_lib/memredis.js";
import { setDb, isRude } from "../api/_lib/core.js";
import auth from "../api/auth.js";
import sync from "../api/sync.js";
import challenge, { checkLog } from "../api/challenge.js";
import stats from "../api/stats.js";
import admin, { stats as adminStats } from "../api/admin.js";
import { statsWarnings } from "../api/_lib/stats.js";

let fail = 0;
const check = (ok, msg) => { if (!ok) { fail++; console.log("✗ " + msg); } };
// posouvatelné hodiny (Date.now) – výzvy mají TTL 7 dní, zámky přihlášení 15 minut
const realNow = Date.now.bind(Date); let skew = 0; Date.now = () => realNow() + skew;
const R = memRedis(); setDb(R);

// zařízení = vlastní cookie (jako dva prohlížeče s různým localStorage)
function device(ip = "10.0.0.1") {
  const jar = {};
  return {
    jar, ip,
    async call(h, method, url, body, opt = {}) {
      const headers = { "x-forwarded-for": opt.ip || this.ip, "content-type": opt.type || "application/json" };
      const c = Object.entries(jar).map(([k, v]) => k + "=" + v).join("; "); if (c) headers.cookie = c;
      const raw = body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body);
      if (raw !== undefined) headers["content-length"] = String(Buffer.byteLength(raw));
      const req = { method, url, headers, body: raw, socket: {} };
      const out = { status: 0, headers: {}, text: "" };
      const res = { set statusCode(v) { out.status = v; }, get statusCode() { return out.status; }, setHeader(k, v) { out.headers[k.toLowerCase()] = v; }, end(t) { out.text = t || ""; } };
      await h(req, res);
      const sc = out.headers["set-cookie"];
      if (sc) { const [kv] = sc.split(";"), i = kv.indexOf("="); const k = kv.slice(0, i), v = kv.slice(i + 1); if (/Max-Age=0/.test(sc)) delete jar[k]; else jar[k] = v; }
      try { out.json = JSON.parse(out.text); } catch (e) { out.json = null; }
      return out;
    },
    auth(b) { return this.call(auth, "POST", "/api/auth", b); },
    me() { return this.call(auth, "GET", "/api/auth"); },
    pull() { return this.call(sync, "GET", "/api/sync"); },
    push(data) { return this.call(sync, "POST", "/api/sync", { data }); },
    ch(b) { return this.call(challenge, "POST", "/api/challenge", b); },
    poll(code) { return this.call(challenge, "GET", "/api/challenge?c=" + code); },
  };
}

// 1) registrace
const A = device("10.0.0.1"), A2 = device("10.0.0.2");
{
  const r = await A.auth({ action: "register", name: "Filip.N", pass: "tajne-heslo" });
  check(r.status === 200 && r.json.user.name === "Filip.N", "registrace: " + r.text);
  check(/^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/.test(r.json.code || ""), "záchranný kód XXXX-XXXX-XXXX: " + r.json.code);
  const sc = r.headers["set-cookie"] || "";
  check(/HttpOnly/.test(sc) && /Secure/.test(sc) && /SameSite=Lax/.test(sc) && /Max-Age=7776000/.test(sc) && /Path=\//.test(sc), "cookie session: httpOnly, Secure, SameSite=Lax, 90 dní: " + sc);
  globalThis.CODE1 = r.json.code;
  const st = JSON.parse(R.dump().get("u:filip.n").v);
  check(/^s1\$/.test(st.ph) && /^s1\$/.test(st.rh) && !JSON.stringify(st).includes("tajne-heslo") && !JSON.stringify(st).includes(r.json.code.replace(/-/g, "")), "heslo i záchranný kód jen jako hash");
  check(Object.keys(st.ss).length === 1 && !JSON.stringify(st).includes(sc.split("~")[1].split(";")[0]), "v databázi jen hash tokenu session");
  check((await A.me()).json.user?.name === "Filip.N", "přihlášený po registraci");
  const B = device("10.0.0.9");
  for (const [b, code] of [
    [{ name: "filip.n", pass: "123456" }, "name.taken"], [{ name: "FILIP.N", pass: "123456" }, "name.taken"],
    [{ name: "ab", pass: "123456" }, "name.len"], [{ name: "a".repeat(21), pass: "123456" }, "name.len"], [{ name: "Filip N", pass: "123456" }, "name.chars"],
    [{ name: "jan-ek", pass: "123456" }, "name.chars"], [{ name: ".jan", pass: "123456" }, "name.chars"], [{ name: "Пётр", pass: "123456" }, "name.chars"],
    [{ name: "kurva123", pass: "123456" }, "name.rude"], [{ name: "Fuck_you", pass: "123456" }, "name.rude"], [{ name: "Arschloch", pass: "123456" }, "name.rude"], [{ name: "sh1thead", pass: "123456" }, "name.rude"],
    [{ name: "Jana", pass: "12345" }, "pass.len"], [{ name: "Jana", pass: 123456 }, "pass.len"],
  ]) { const r = await B.auth(Object.assign({ action: "register" }, b)); check(r.json && r.json.error === code, `registrace ${JSON.stringify(b)} → ${code}, je ${r.text}`); }
  check(!isRude("Šimon") && !isRude("Ignazio") && !isRude("Dickens") && !isRude("glass") && !isRude("Marsch") && !isRude("Pikachu"), "filtr sprostých slov nechytá nevinná jména");
  const ok = await B.auth({ action: "register", name: "Šárka_99", pass: "heslo123" });
  check(ok.status === 200 && ok.json.user.name === "Šárka_99", "jméno s diakritikou, číslicemi a podtržítkem: " + ok.text);
}

// 2) přihlášení na druhém zařízení, jednotná hláška, zpomalení a zámek
{
  const bad1 = await A2.auth({ action: "login", name: "filip.n", pass: "spatne" });
  const bad2 = await A2.auth({ action: "login", name: "nikdo-takovy", pass: "spatne" });
  check(bad1.status === 401 && bad1.json.error === "auth.bad" && bad2.status === 401 && bad2.json.error === "auth.bad", "špatné heslo i neznámé jméno = stejná chyba auth.bad");
  const ok = await A2.auth({ action: "login", name: "FILIP.n", pass: "tajne-heslo" });
  check(ok.status === 200 && ok.json.user.name === "Filip.N" && ok.json.data === null, "přihlášení bez ohledu na velikost písmen: " + ok.text);
  check((await A.me()).json.user && (await A2.me()).json.user, "obě zařízení přihlášená zároveň");
  check(!R.dump().get("lf:filip.n"), "po úspěšném přihlášení se počítadlo chyb smaže");
  const X = device("10.0.1.1");
  await X.auth({ action: "register", name: "zamek", pass: "spravne-heslo" });
  const t0 = realNow(); let st = [];
  for (let i = 0; i < 11; i++) st.push((await device("10.0.2." + i).auth({ action: "login", name: "zamek", pass: "x" + i })).json.error);
  check(st.slice(0, 10).every((e) => e === "auth.bad") && st[10] === "auth.locked", "10 chyb → zámek jména: " + st.join());
  check(realNow() - t0 > 2000, "od 3. chyby se přihlášení zpomaluje");
  const locked = await device("10.0.3.1").auth({ action: "login", name: "zamek", pass: "spravne-heslo" });
  check(locked.status === 429 && locked.json.error === "auth.locked", "zamčené jméno nepustí ani se správným heslem");
  skew += 16 * 60000;
  check((await device("10.0.3.2").auth({ action: "login", name: "zamek", pass: "spravne-heslo" })).status === 200, "po 15 minutách zámek vyprší");
  const I = device("10.9.9.9"); let last;
  for (let i = 0; i < 31; i++) last = await I.auth({ action: "login", name: "u" + i, pass: "x" });
  check(last.status === 429 && last.json.error === "rate" && last.headers["retry-after"], "limit pokusů na IP");
}

// 3) synchronizace: dvě zařízení, sloučení bez ztrát
await import("../src/slouceni.js");
const SYNC = globalThis.DEEPR_SYNC;
{
  const dA = { hl: { best: 1200, rb: { devAAAAAA: 3 }, sc: [[100, 500], [200, 1200]], seq: 30, xc: 0, il: { a1: 10, a2: 30 }, pl: { "a1.a2": 30 } }, est: { best: 3000, rb: { devAAAAAA: 1 }, sc: [[150, 3000]], seq: 10, cyc: 0, ql: { q1: 10 } }, lang: "en", langT: 1000, seen: { hl: 1 } };
  const r1 = await A.push(dA);
  check(r1.status === 200 && r1.json.seq.hl === 30, "odeslání dat z prvního zařízení: " + r1.text);
  const g = await A2.pull();
  check(g.status === 200 && g.json.data.hl.best === 1200 && g.json.data.est.ql.q1 === 10 && g.json.data.lang === "en", "druhé zařízení stáhne data účtu");
  const dB = { hl: { best: 900, rb: { devBBBBBB: 2 }, sc: [[300, 900]], seq: 12, xc: 0, il: { b1: 12, a1: 5 }, pl: { "a1.b1": 12 } }, est: { best: 4000, rb: { devBBBBBB: 4 }, sc: [], seq: 40, cyc: 0, ql: { q2: 40 } }, lang: "de", langT: 2000, seen: { est: 1 } };
  await A2.push(dB);
  const m = (await A.pull()).json.data;
  check(m.hl.best === 1200 && m.est.best === 4000, "rekordy = maximum");
  check(m.hl.rb.devAAAAAA === 3 && m.hl.rb.devBBBBBB === 2 && m.est.rb.devBBBBBB === 4, "počty her po zařízeních");
  check(m.hl.il.a1 === 10 && m.hl.il.a2 === 30 && m.hl.il.b1 === 12 && m.hl.pl["a1.a2"] && m.hl.pl["a1.b1"] && m.est.ql.q1 && m.est.ql.q2, "historie otázek = sjednocení");
  check(m.hl.sc.length === 3 && m.hl.sc.map((x) => x[1]).join() === "500,1200,900", "výsledky posledních her sjednocené podle času");
  check(m.lang === "de" && m.seen.hl && m.seen.est, "jazyk = naposledy změněný, návody sjednocené");
  await A.push(dA); // stará data znovu nic nepřepíšou
  const m2 = (await A2.pull()).json.data;
  check(m2.est.best === 4000 && m2.lang === "de" && m2.hl.rb.devBBBBBB === 2, "opakované odeslání starých dat nic nesmaže");
  const bad = await A.push({ hl: { best: "1e99", il: { "<script>": 5, ok: -3, x: "abc" }, rb: { "../..": 9 } }, est: "nesmysl", lang: "xx" });
  const m3 = (await A.pull()).json.data;
  check(bad.status === 200 && m3.hl.best === 1200 && !m3.hl.il["<script>"] && !m3.hl.rb["../.."] && m3.lang === "de", "nesmyslná data server očistí");
  const big = await A.call(sync, "POST", "/api/sync", "x".repeat(700 * 1024));
  check(big.status === 413, "příliš velké tělo požadavku → 413");
  check((await A.call(sync, "POST", "/api/sync", JSON.stringify({ data: {} }), { type: "text/plain" })).status === 415, "jen JSON (ochrana proti odeslání formulářem z cizí stránky)");
  check((await device("10.0.0.5").pull()).status === 401, "synchronizace bez přihlášení → 401");
}

// 4) změna hesla, odhlášení, obnova záchranným kódem, smazání účtu
{
  const wrong = await A.auth({ action: "password", old: "spatne", pass: "nove-heslo" });
  check(wrong.status === 401 && wrong.json.error === "pass.wrong", "změna hesla se špatným současným heslem");
  const ch = await A.auth({ action: "password", old: "tajne-heslo", pass: "nove-heslo" });
  check(ch.status === 200 && (await A.me()).json.user && !(await A2.me()).json.user, "změna hesla: toto zařízení zůstane přihlášené, ostatní se odhlásí");
  check((await A2.auth({ action: "login", name: "filip.n", pass: "tajne-heslo" })).status === 401 && (await A2.auth({ action: "login", name: "filip.n", pass: "nove-heslo" })).status === 200, "po změně platí jen nové heslo");
  const out = await A2.auth({ action: "logout" });
  check(out.status === 200 && !A2.jar.pn_s && !(await A2.me()).json.user && (await A.me()).json.user, "odhlášení smaže cookie a session jen tohoto zařízení");
  const badc = await A2.auth({ action: "recover", name: "filip.n", code: "AAAA-BBBB-CCCC", pass: "jine-heslo" });
  check(badc.status === 401 && badc.json.error === "auth.bad", "obnova se špatným kódem");
  const rec = await A2.auth({ action: "recover", name: "Filip.N", code: globalThis.CODE1.toLowerCase().replace(/-/g, " "), pass: "obnovene" });
  check(rec.status === 200 && /^[A-HJ-NP-Z2-9-]{14}$/.test(rec.json.code) && rec.json.code !== globalThis.CODE1, "obnova záchranným kódem (velikost písmen a mezery jedno) dá nový kód: " + rec.text);
  check(!(await A.me()).json.user && (await A2.me()).json.user, "obnova odhlásí ostatní zařízení");
  check((await A.auth({ action: "recover", name: "filip.n", code: globalThis.CODE1, pass: "zase-jine" })).status === 401, "starý záchranný kód po obnově neplatí");
  check((await A.auth({ action: "login", name: "filip.n", pass: "obnovene" })).status === 200, "přihlášení novým heslem");
  // výzva, kterou hráč s účtem založil, a výzva, do které se připojil (smazání účtu ho z obou odstraní)
  const Gx = device("10.0.0.77");
  const own = await A.ch({ action: "create", m: "hl", l: "cs" });
  const other = await Gx.ch({ action: "create", m: "est", l: "cs", name: "Hostitel", gid: "gx".repeat(10) });
  const jn = await A.ch({ action: "join", c: other.json.code });
  check(own.status === 200 && jn.status === 200 && R.dump().get("uc:filip.n"), "výzvy hráče s účtem se zapíšou k účtu");
  const del0 = await A.auth({ action: "delete", old: "spatne" });
  check(del0.status === 401 && R.dump().get("u:filip.n"), "smazání účtu chce heslo");
  const del = await A.auth({ action: "delete", old: "obnovene" });
  check(del.status === 200 && !R.dump().get("u:filip.n") && !R.dump().get("d:filip.n") && !A.jar.pn_s, "smazání účtu smaže hráče i jeho data");
  const st1 = (await Gx.poll(own.json.code)).json, st2 = (await Gx.poll(other.json.code)).json;
  check(!R.dump().get("uc:filip.n") && !st1.P.some((p) => p.id === "u:filip.n") && st2.P.length === 1 && st2.P[0].n === "Hostitel", "smazání účtu odstraní hráče i z jeho výzev");
  check((await A.auth({ action: "login", name: "filip.n", pass: "obnovene" })).status === 401 && (await A2.pull()).status === 401, "smazaný účet už nejde použít");
  const again = await A.auth({ action: "register", name: "Filip.N", pass: "znovu123" });
  check(again.status === 200, "jméno smazaného účtu je zase volné");
}

// 5) kontrola průběhu (checkLog)
{
  const ok = [[1, 100, 3, 3000], [1, 250, 3, 8000], [0, 250, 2, 12000], [1, 450, 2, 15000], [0, 450, 1, 20000], [0, 450, 0, 25000]];
  check(checkLog("hl", ok, 1, 30000) === null, "platný průběh vyšší/nižší");
  let s = [], d = 0; for (let i = 1; i <= 20; i++) { d += 300 + (i % 5 ? 0 : i * 100); s.push([1, d, 3, i * 2000]); }
  check(checkLog("hl", s, 0, 50000) === null, "bonus za sérii 5/10/15/20 (+500/1 000/1 500/2 000 m)");
  check(checkLog("hl", [[1, 100, 3, 2000], [1, 200, 3, 4000], [1, 300, 3, 6000], [1, 400, 3, 8000], [1, 500, 3, 10000], [1, 900, 3, 12000]], 0, 20000) === "log.points" && checkLog("hl", s.slice(0, 6).map((x, i) => i === 5 ? [1, x[1] + 300, 3, x[3]] : x), 0, 50000) === "log.points", "starý bonus za 6 a chybějící bonus za 5 neplatí");
  check(checkLog("hl", [[1, 5000, 3, 3000]], 0, 9000) === "log.points", "nemožné body");
  check(checkLog("hl", [[0, 0, 3, 3000]], 0, 9000) === "log.points", "chyba musí vzít život");
  check(checkLog("hl", [[1, 100, 3, 3000], [1, 200, 3, 2000]], 0, 9000) === "log.time", "čas jde jen dopředu");
  check(checkLog("hl", [[1, 100, 3, 60000]], 0, 9000) === "log.time", "odpověď z budoucnosti");
  check(checkLog("hl", ok.concat([[1, 550, 0, 30000]]), 1, 40000) === "log.after", "po ztrátě všech životů už nic");
  check(checkLog("hl", ok.slice(0, 3), 1, 30000) === "log.end", "konec jen bez životů");
  check(checkLog("est", [[1, 1000, 0, 5000], [0, 1000, 0, 9000]], 0, 10000) === null && checkLog("est", [[1, 1001, 0, 5000]], 0, 9000) === "log.points", "odhad: 0–1 000 m za otázku");
  check(checkLog("est", Array.from({ length: 11 }, (_, i) => [1, i * 10, 0, (i + 1) * 1000]), 0, 99999) === "log.len", "odhad: nejvýš 10 otázek");
  check(checkLog("hl", "x", 0, 1) === "log.len" && checkLog("hl", [[1, 100, 3, "1"]], 0, 1e5) === "log.form", "nesmyslný průběh");
}

// 6) živá výzva dvou hráčů, pak pozdější hráč proti duchům
const P1 = device("10.1.0.1"), P2 = device("10.1.0.2"), P3 = device("10.1.0.3");
const gid = (n) => "g".repeat(16) + n;
{
  await P1.auth({ action: "register", name: "Petr", pass: "petr-heslo" }); // přihlášený: vystupuje pod svým jménem
  R.reset();
  const c = await P1.ch({ action: "create", m: "hl", l: "cs" });
  check(c.status === 200 && /^[A-HJ-NP-Z2-9]{6}$/.test(c.json.code) && c.json.st.P.length === 1 && c.json.st.P[0].n === "Petr" && c.json.st.P[0].a === 1, "založení výzvy: " + c.text);
  const code = c.json.code; globalThis.CODE = code;
  const createCmds = R.stats.cmds;
  check((await P2.ch({ action: "join", c: code, name: "Petr", gid: gid(2) })).json.error === "nick.taken", "host si nevezme jméno registrovaného hráče");
  const j = await P2.ch({ action: "join", c: " " + code.toLowerCase().slice(0, 3) + " " + code.toLowerCase().slice(3), name: "Jana", gid: gid(2) });
  check(j.status === 200 && j.json.st.P.length === 2 && j.json.me.startsWith("g"), "připojení kódem (malá písmena a mezery nevadí): " + j.text);
  check((await P2.ch({ action: "join", c: code, name: "Jana", gid: gid(2) })).json.st.P.length === 2, "opakované připojení stejného hráče nikoho nepřidá");
  const bad = await P3.ch({ action: "join", c: "ZZZZZZ", name: "Eva", gid: gid(3) });
  check(bad.status === 404 && bad.json.error === "code.none", "neexistující kód");
  check((await P3.ch({ action: "join", c: "K0M1Q2", name: "Eva", gid: gid(3) })).json.error === "code.bad", "kód s 0/1 je neplatný");
  check((await P3.ch({ action: "join", c: code, name: "kokot", gid: gid(3) })).json.error === "name.rude", "filtr sprostých přezdívek");
  const pl = await P1.poll(code);
  check(pl.status === 200 && pl.json.P.map((p) => p.n).join() === "Petr,Jana" && pl.json.t0 === 0 && pl.json.m === "hl" && pl.json.seed >= 0, "lobby: seznam hráčů");
  check((await P2.ch({ action: "start", tok: j.json.tok })).status === 403, "spustit může jen zakladatel");
  const s = await P1.ch({ action: "start", tok: c.json.tok });
  check(s.status === 200 && s.json.t0 - s.json.now >= 3000, "start: odpočet");
  check((await P2.poll(code)).json.t0 === s.json.t0, "všichni vidí stejný čas startu");
  const b1 = await P1.ch({ action: "begin", tok: c.json.tok }), b2 = await P2.ch({ action: "begin", tok: j.json.tok });
  check(b1.status === 200 && b2.status === 200, "oba začínají hrát");
  check((await P2.ch({ action: "begin", tok: j.json.tok })).json.error === "ch.played", "každý hraje jen jednou");
  check((await P1.ch({ action: "prog", tok: c.json.tok, L: [[1, 100, 3, 3000]] })).json.error === "ch.notbegun", "průběh jen s tokenem ze začátku hry");
  const T1 = b1.json.tok, T2 = b2.json.tok;
  const L1 = [[1, 100, 3, 3000], [1, 250, 3, 8000], [0, 250, 2, 12000], [1, 450, 2, 15000], [0, 450, 1, 20000], [0, 450, 0, 25000]];
  const L2 = [[1, 100, 3, 4000], [1, 200, 3, 7000], [1, 400, 3, 10000], [0, 400, 2, 14000], [0, 400, 1, 18000], [1, 550, 1, 22000], [0, 550, 0, 26000]];
  skew += 30000;
  let progCmds = 0;
  for (let i = 1; i <= 7; i++) {
    const before = R.stats.cmds;
    if (i <= 6) check((await P1.ch({ action: "prog", tok: T1, L: L1.slice(0, i), e: i === 6 ? 1 : 0 })).status === 200, "průběh Petra " + i);
    check((await P2.ch({ action: "prog", tok: T2, L: L2.slice(0, i), e: i === 7 ? 1 : 0 })).status === 200, "průběh Jany " + i);
    if (i === 5) progCmds = R.stats.cmds - before; // konec hry navíc jednou započítá výsledek (decide)
    const v = (await P1.poll(code)).json, me = v.P.find((p) => p.n === "Jana");
    check(me.L.length === i, "živé sledování: Petr vidí Janin průběh po odpovědi " + i);
  }
  check(progCmds <= 2, "průběh po odpovědi = 1 příkaz na hráče, je " + progCmds / 2);
  const cheat = await P2.ch({ action: "prog", tok: T2, L: [[1, 99999, 3, 4000]], e: 1 });
  check(cheat.status === 422 && cheat.json.error === "log.points", "nemožný výsledek server odmítne");
  const forged = await P2.ch({ action: "prog", tok: T2.slice(0, -2) + (T2.endsWith("A") ? "BB" : "AA"), L: [], e: 0 });
  check(forged.status === 401, "podvržený token");
  const v = (await P1.poll(code)).json;
  check(v.P.every((p) => p.e === 1) && v.P.find((p) => p.n === "Jana").L.at(-1)[1] === 550, "oba dohráli, konečné hloubky");
  globalThis.LIVE_CMDS = { create: createCmds };

  // pozdější hráč (o den později): hraje sám proti duchům, dostane celé průběhy ostatních i s časy
  skew += 864e5;
  const j3 = await P3.ch({ action: "join", c: code, name: "Eva", gid: gid(3) });
  check(j3.status === 200 && j3.json.st.t0 === s.json.t0, "pozdější připojení do už odehrané výzvy");
  const ghosts = j3.json.st.P.filter((p) => p.e);
  check(ghosts.length === 2 && ghosts.every((p) => p.L.length && p.L.every((x) => x[3] > 0)), "duchové: uložené průběhy s časy odpovědí");
  const b3 = await P3.ch({ action: "begin", tok: j3.json.tok });
  check(b3.status === 200, "pozdější hráč začíná");
  skew += 20000;
  check((await P3.ch({ action: "prog", tok: b3.json.tok, L: [[1, 100, 3, 5000], [0, 100, 2, 9000]], e: 0 })).status === 200, "průběh pozdějšího hráče");
  // odveta: první ji založí, další dostanou stejný kód
  const rm1 = await P2.ch({ action: "rematch", tok: T2 }), rm2 = await P1.ch({ action: "rematch", tok: T1 });
  check(rm1.status === 200 && rm1.json.tok && rm1.json.code !== code && rm2.json.code === rm1.json.code && !rm2.json.tok, "odveta: jedna nová výzva pro všechny");
  check((await P1.poll(code)).json.rm === rm1.json.code, "kód odvety je vidět ve staré výzvě");
  const rj = await P1.ch({ action: "join", c: rm1.json.code });
  check(rj.status === 200 && rj.json.st.P.map((p) => p.n).join() === "Jana,Petr" && rj.json.st.h === rm1.json.me && rj.json.st.m === "hl", "odveta: stejní hráči, stejný režim");
}

// 7) plná výzva (20 hráčů) a prošlý kód
{
  const H = device("10.2.0.1");
  const c = await H.ch({ action: "create", m: "est", l: "de", name: "Host", gid: gid(100) });
  const code = c.json.code; let last;
  for (let i = 1; i <= 20; i++) last = await device("10.2.1." + i).ch({ action: "join", c: code, name: "Spieler " + i, gid: gid(200 + i) });
  check(last.status === 409 && last.json.error === "ch.full", "do výzvy se vejde nejvýš 20 hráčů: " + last.text);
  const st = (await H.poll(code)).json;
  check(st.P.length === 20, "20 hráčů ve výzvě");
  const dup = await device("10.2.2.1").ch({ action: "join", c: globalThis.CODE, name: "Jana", gid: gid(300) });
  check(dup.status === 200 && dup.json.st.P.some((p) => p.n === "Jana 2"), "stejná přezdívka ve výzvě dostane číslo");
  skew += 7 * 864e5 + 60000;
  const ex = await device("10.2.3.1").ch({ action: "join", c: code, name: "Zu spät", gid: gid(400) });
  check(ex.status === 404 && ex.json.error === "code.none", "prošlý kód (po 7 dnech): " + ex.text);
  check((await H.poll(code)).status === 404, "prošlá výzva se nedá ani sledovat");
  check((await H.ch({ action: "begin", tok: c.json.tok })).status === 401, "token prošlé výzvy neplatí");
  check(![...R.dump().keys()].includes("c:" + code), "Redis prošlou výzvu smazal (TTL)");
}

// 8) spotřeba příkazů Redis na jednu hru výzvy (jen orientačně – vypíše se)
{
  R.reset(); skew += 1000;
  const H = device("10.3.0.1"), G = device("10.3.0.2");
  const c = await H.ch({ action: "create", m: "hl", l: "cs", name: "Hana", gid: gid(500) });
  const j = await G.ch({ action: "join", c: c.json.code, name: "Gustav", gid: gid(501) });
  for (let i = 0; i < 10; i++) { await H.poll(c.json.code); await G.poll(c.json.code); } // 20 s v lobby
  await H.ch({ action: "start", tok: c.json.tok });
  const t1 = (await H.ch({ action: "begin", tok: c.json.tok })).json.tok, t2 = (await G.ch({ action: "begin", tok: j.json.tok })).json.tok;
  // 20 otázek po ~6 s (chyba každá 5., dokud zbývají 2 životy), po každé odpovědi průběh a mezi tím polling po 2 s
  const n = 20, L = []; let d = 0, o = 3, k6 = 0;
  for (let i = 1; i <= n; i++) {
    skew += 6000; const ok = i % 5 !== 0 || o <= 1; if (ok) { k6++; d += 100 + (k6 % 5 ? 0 : k6 * 100); } else { o--; k6 = 0; }
    L.push([ok ? 1 : 0, d, o, i * 6000]);
    const r1 = await H.ch({ action: "prog", tok: t1, L, e: 0 }), r2 = await G.ch({ action: "prog", tok: t2, L, e: 0 });
    if (r1.status !== 200 || r2.status !== 200) check(false, "průběh v měření: " + r1.text);
    for (let k = 0; k < 3; k++) { await H.poll(c.json.code); await G.poll(c.json.code); }
  }
  for (let i = 0; i < 5; i++) { await H.poll(c.json.code); await G.poll(c.json.code); }
  const per = Math.round(R.stats.cmds / 2);
  console.log(`Redis: výzva 2 hráčů, ${n} otázek (~2 min hry + 20 s lobby): ${R.stats.cmds} příkazů = ~${per} na hráče ${JSON.stringify(R.stats.byCmd)}`);
  check(per < 200, "spotřeba na hráče a hru pod 200 příkazů");
}


// 9) série odvet: skóre výher, remíza, nedohraná výzva, bilance přihlášeného hráče
{
  skew += 1000;
  const Ru = device("10.4.0.1"), Ka = device("10.4.0.2"), Ev = device("10.4.0.3");
  await Ru.auth({ action: "register", name: "Ruzena", pass: "ruzena-heslo" });
  const LO = [[1, 100, 3, 3000], [0, 100, 2, 6000], [0, 100, 1, 9000], [0, 100, 0, 12000]];
  const HI = [[1, 100, 3, 3000], [1, 200, 3, 6000], [0, 200, 2, 9000], [0, 200, 1, 10000], [0, 200, 0, 12000]];
  // jedna výzva: oba začnou, pak pošlou průběh (e = dohráno)
  async function play(t1, t2, L1, L2, e2 = 1) {
    const b1 = (await Ru.ch({ action: "begin", tok: t1 })).json.tok, b2 = (await Ka.ch({ action: "begin", tok: t2 })).json.tok;
    skew += 30000;
    const r1 = await Ru.ch({ action: "prog", tok: b1, L: L1, e: 1 }), r2 = await Ka.ch({ action: "prog", tok: b2, L: L2, e: e2 });
    check(r1.status === 200 && r2.status === 200, "série: průběh " + r1.text + r2.text);
    return [b1, b2];
  }
  const c = await Ru.ch({ action: "create", m: "hl", l: "cs" }), code1 = c.json.code;
  const j = await Ka.ch({ action: "join", c: code1, name: "Karel", gid: gid(600) });
  check(c.json.st.sr === null && c.json.st.sid === code1, "nová výzva: série bez skóre, ID série = kód");
  let [b1, b2] = await play(c.json.tok, j.json.tok, HI, LO);
  let st = (await Ka.poll(code1)).json;
  check(st.dn === "u:ruzena" && st.sr.g === 1 && st.sr.w["u:ruzena"] === 1 && st.sr.w[j.json.me] === 0, "výzva 1: vyhrála Růžena, skóre ve stejném dotazu jako stav: " + JSON.stringify(st.sr));
  // odveta 1 (Karel vyhraje), založená až po výsledku → kopie skóre
  const rm1 = await Ka.ch({ action: "rematch", tok: b2 });
  check(rm1.json.st.sid === code1 && rm1.json.st.sr.g === 1, "odveta převezme skóre série");
  const rj1 = await Ru.ch({ action: "join", c: rm1.json.code });
  [b2, b1] = await (async () => { const [x1, x2] = await play(rj1.json.tok, rm1.json.tok, LO, HI); return [x2, x1]; })();
  st = (await Ru.poll(rm1.json.code)).json;
  check(st.dn === j.json.me && st.sr.g === 2 && st.sr.w["u:ruzena"] === 1 && st.sr.w[j.json.me] === 1, "výzva 2: vyhrál Karel, 1 : 1");
  // odveta 2: založená dřív, než výsledek padne → skóre se do ní dopíše
  const rm2 = await Ru.ch({ action: "rematch", tok: b1 });
  const rj2 = await Ka.ch({ action: "join", c: rm2.json.code, name: "Karel", gid: gid(600) });
  const [b1c, b2c] = await play(rm2.json.tok, rj2.json.tok, HI, LO);
  const rm3 = await Ka.ch({ action: "rematch", tok: b2c });
  check(rm3.json.st.sr.g === 3, "odveta 3 má skóre po třech výzvách");
  st = (await Ka.poll(rm2.json.code)).json;
  check(st.sr.w["u:ruzena"] === 2 && st.sr.w[j.json.me] === 1 && st.sr.d === 0, "série tří výzev: 2 : 1");
  // remíza: stejná hloubka i čas
  const rj3 = await Ru.ch({ action: "join", c: rm3.json.code });
  const [b1d, b2d] = await play(rj3.json.tok, rm3.json.tok, HI, HI);
  st = (await Ru.poll(rm3.json.code)).json;
  check(st.dn === "" && st.sr.g === 4 && st.sr.d === 1 && st.sr.w["u:ruzena"] === 2 && st.sr.w[j.json.me] === 1, "remíza: nikdo nedostane výhru: " + JSON.stringify(st.sr));
  check(R.dump().get("s:" + code1) && R.dump().get("s:" + code1).x - Date.now() > 7 * 864e5 - 120000, "série platí 7 dní od poslední odvety");
  // nedohraná výzva (Karel nepošle konec) a výzva s hráčem, který se nezapojil, se nepočítají
  const rm4 = await Ru.ch({ action: "rematch", tok: b1d }), rj4 = await Ka.ch({ action: "join", c: rm4.json.code, name: "Karel", gid: gid(600) });
  const [b1e] = await play(rm4.json.tok, rj4.json.tok, HI, LO.slice(0, 2), 0);
  st = (await Ru.poll(rm4.json.code)).json;
  check(st.dn === null && st.sr.g === 4, "nedohraná výzva se nepočítá");
  const rm5 = await Ru.ch({ action: "rematch", tok: b1e }), rj5 = await Ka.ch({ action: "join", c: rm5.json.code, name: "Karel", gid: gid(600) });
  await Ev.ch({ action: "join", c: rm5.json.code, name: "Eva", gid: gid(601) });
  await play(rm5.json.tok, rj5.json.tok, HI, LO);
  st = (await Ru.poll(rm5.json.code)).json;
  check(st.dn === null && st.sr.g === 4, "výzva s hráčem, který nezačal hrát, se nepočítá");
  // bilance přihlášené hráčky proti Karlovi napříč sérií; host bilanci nemá
  const vs = await Ru.call(challenge, "GET", "/api/challenge?vs=1");
  const k = vs.json.V.find((v) => v.id === j.json.me);
  check(vs.status === 200 && k && k.n === "Karel" && k.w === 2 && k.l === 1 && k.d === 1, "bilance přihlášeného hráče: " + vs.text);
  check((await Ka.call(challenge, "GET", "/api/challenge?vs=1")).status === 401, "bilance jen pro přihlášené");
  // druhá série proti stejnému soupeři se do bilance přičte
  const n1 = await Ka.ch({ action: "create", m: "est", l: "cs", name: "Karel", gid: gid(600) }), n2 = await Ru.ch({ action: "join", c: n1.json.code });
  const E1 = Array.from({ length: 10 }, (_, i) => [1, (i + 1) * 500, 0, (i + 1) * 2000]), E2 = Array.from({ length: 10 }, (_, i) => [1, (i + 1) * 400, 0, (i + 1) * 2000]);
  await play(n2.json.tok, n1.json.tok, E1, E2);
  const vs2 = (await Ru.call(challenge, "GET", "/api/challenge?vs=1")).json.V.find((v) => v.id === j.json.me);
  check(vs2.w === 3 && vs2.l === 1 && vs2.d === 1 && (await Ru.poll(n1.json.code)).json.sr.g === 1, "bilance napříč sériemi, nová série začíná od nuly");
  await Ru.auth({ action: "delete", old: "ruzena-heslo" });
  check(!R.dump().get("vs:ruzena"), "smazání účtu smaže i bilanci");
}

// 7) anonymní statistiky a přehled správce
{
  const S = device("10.0.9.1"), id1 = "anonA1234567890", id2 = "anonB1234567890";
  const before = R.stats.cmds;
  const s1 = await S.call(stats, "POST", "/api/stats", { i: id1, m: "hl", l: "cs" });
  check(s1.status === 204 && R.stats.cmds - before <= 7, "statistika hry: 204 a nejvýš 7 příkazů: " + s1.status + " " + (R.stats.cmds - before));
  { // nepřihlášený hráč (bez cookie): zápis do HLL i do denní množiny
    const { dayOf } = await import("../api/_lib/stats.js"), k = dayOf(), m = R.dump();
    check(m.get("st:u:" + k)?.v.has(id1) && m.get("st:u")?.v.has(id1) && m.get("st:s:" + k)?.v.has(id1) && m.get("st:s:" + k).x > Date.now() + 34 * 864e5, "hra bez přihlášení: HLL dne, HLL celkem i množina dne s TTL");
  }
  await S.call(stats, "POST", "/api/stats", { i: id1, m: "est", l: "en" });
  await S.call(stats, "POST", "/api/stats", { i: id2, m: "hl", l: "de" });
  for (const b of [{ i: "x", m: "hl", l: "cs" }, { i: id1, m: "sn", l: "cs" }, { i: id1, m: "hl", l: "fr" }]) check((await S.call(stats, "POST", "/api/stats", b)).status === 400, "statistika: neplatný vstup " + JSON.stringify(b));
  check((await S.call(stats, "GET", "/api/stats")).status === 405, "statistika jen POST");

  const Adm = device("10.0.9.2");
  delete process.env.ADMIN_PASSWORD;
  check((await Adm.call(admin, "GET", "/api/admin")).status === 503, "bez ADMIN_PASSWORD je přehled vypnutý");
  process.env.ADMIN_PASSWORD = "spravce-tajne-123";
  check((await Adm.call(admin, "GET", "/api/admin")).status === 401, "bez přihlášení nic");
  const bad = await Adm.call(admin, "POST", "/api/admin", { action: "login", pass: "spatne" });
  check(bad.status === 401 && !bad.json.games && !bad.headers["set-cookie"], "špatné heslo: 401 bez dat");
  check((await Adm.call(admin, "GET", "/api/admin", undefined)).status === 401 && !Adm.jar.pn_adm, "bez cookie stále nic");
  const forged = device("10.0.9.3"); forged.jar.pn_adm = "eyJhZG0iOjEsIngiOjk5OTk5OTk5OTk5OTl9.xxxxxxxx";
  check((await forged.call(admin, "GET", "/api/admin")).status === 401, "podvržená cookie neplatí");
  const ok = await Adm.call(admin, "POST", "/api/admin", { action: "login", pass: "spravce-tajne-123" });
  const sc = ok.headers["set-cookie"] || "";
  check(ok.status === 200 && /HttpOnly/.test(sc) && /Secure/.test(sc) && /SameSite=Strict/.test(sc) && /Path=\/api\/admin/.test(sc), "přihlášení správce, cookie: " + sc);
  check(!ok.text.includes("spravce-tajne-123") && !sc.includes("spravce-tajne-123"), "heslo se nikam nevrací");
  const g = await Adm.call(admin, "GET", "/api/admin"), st = g.json;
  check(g.status === 200 && /noindex/.test(g.headers["x-robots-tag"] || ""), "přehled s cookie, noindex");
  check(st.players.today === 2 && st.players.total === 2 && st.games.today === 3 && st.games.total === 3 && st.byMode.hl === 2 && st.byMode.est === 1 && st.byLang.en === 1, "počty hráčů a her: " + JSON.stringify([st.players, st.games, st.byMode, st.byLang]));
  check(st.days.length === 30 && st.days[29].g === 3 && st.days[29].u === 2, "graf 30 dní");
  const rt = st.retention;
  check(rt.days.length === 14 && rt.today.pending && rt.pending && rt.since === st.today && rt.days.every((d) => d.pending && d.back === null), "návratnost v den nasazení množin: sbírá se " + JSON.stringify(rt.today));
  check(statsWarnings(st).length === 0, "kontrola statistik bez varování: " + statsWarnings(st));
  {
    const { dayOf } = await import("../api/_lib/stats.js"), t = dayOf(), y = dayOf(Date.now() - 864e5), y2 = dayOf(Date.now() - 2 * 864e5);
    const id = (n) => "anonymniid" + String(n).padStart(4, "0");
    const mk = () => { const raw = memRedis(); return [raw, { pipe: async (c) => { const o = []; for (const [n, ...a] of c) o.push(await raw[n](...a)); return o; }, scan: async () => ["0", []], mget: async (ks) => ks.map(() => null) }]; };
    // chyba z produkce: množiny se začaly plnit až v polovině dne → dnes 10 hráčů v HLL, v množině jen 2
    let [raw, w] = mk();
    for (let n = 0; n < 5; n++) await raw.pfadd("st:u:" + y, id(n));
    for (let n = 0; n < 10; n++) { await raw.pfadd("st:u:" + t, id(n)); await raw.pfadd("st:u", id(n)); }
    for (let n = 0; n < 5; n++) await raw.pfadd("st:u", id(n));
    for (let n = 8; n < 10; n++) await raw.sadd("st:s:" + t, id(n));
    await raw.hincrby("st:d:" + t, "g", 30); await raw.hincrby("st:d:" + y, "g", 12);
    raw.reset();
    let x = await adminStats(w);
    check(x.players.today === 10 && x.days[29].u === 10 && x.days[28].u === 5 && x.players.d7 === 10 && x.players.total === 10, "hráči dnes i v den nasazení množin z HLL (10, ne 2): " + JSON.stringify(x.players));
    check(x.retention.since === t && x.retention.today.pending && x.retention.pending && x.retention.rate === null, "den nasazení a dny před ním: návratnost se sbírá");
    check(raw.stats.cmds <= 130, "přehled (i s Denním ponorem ≈ 31): nejvýš 130 příkazů Redisu: " + raw.stats.cmds);
    check(statsWarnings(x).length === 0, "kontrola: v pořádku " + statsWarnings(x));
    check(statsWarnings({ days: [{ d: t, g: 586, u: 2 }], players: { today: 2, d7: 40, d30: 90, total: 300 } }).length === 1, "kontrola: 586 her na 2 hráče je varování");
    // druhý den: s0 už uložené, včerejší množina úplná → přesná návratnost (včera 3, dnes znovu 2 + 1 nový)
    [raw, w] = mk();
    await raw.hset("st:t", { s0: dayOf(Date.now() - 3 * 864e5) });
    for (let n = 0; n < 3; n++) { await raw.sadd("st:s:" + y, id(n)); await raw.pfadd("st:u:" + y, id(n)); }
    for (const n of [0, 1, 3]) { await raw.sadd("st:s:" + t, id(n)); await raw.pfadd("st:u:" + t, id(n)); }
    x = await adminStats(w);
    check(x.retention.today.base === 3 && x.retention.today.back === 2 && !x.retention.today.pending && x.players.today === 3 && x.days[28].u === 3, "včera 3, dnes znovu 2: " + JSON.stringify(x.retention.today));
    check(x.retention.days[13].pending === false && x.retention.days[12].pending === true, "předvčerejšek je úplný, den nasazení se sbírá");
  }
  check(st.accounts.total > 0 && st.accounts.total === [...R.dump().keys()].filter((k) => k.startsWith("u:")).length, "účty se počítají zpětně z databáze: " + JSON.stringify(st.accounts));
  check(st.challenges.total > 0 && st.challenges.players >= st.challenges.total, "výzvy a zapojení hráči: " + JSON.stringify(st.challenges));
  check(Array.isArray(st.best.hl) && st.best.hl.length <= 10 && st.best.hl.every((p, i, a) => typeof p.n === "string" && p.d > 0 && (!i || a[i - 1].d >= p.d) && Object.keys(p).length === 2), "žebříček: jen jméno a hloubka, seřazený: " + JSON.stringify(st.best));
  // limit pokusů o heslo
  const Brute = device("10.0.9.4"); let last;
  for (let i = 0; i < 6; i++) last = await Brute.call(admin, "POST", "/api/admin", { action: "login", pass: "x" + i });
  check(last.status === 429, "po 5 pokusech limit: " + last.status);
  check((await Brute.call(admin, "POST", "/api/admin", { action: "login", pass: "spravce-tajne-123" })).status === 429, "limit platí i pro správné heslo");
  process.env.ADMIN_PASSWORD = "jine-heslo-456";
  check((await Adm.call(admin, "GET", "/api/admin")).status === 401, "změna hesla zneplatní přihlášení");
  process.env.ADMIN_PASSWORD = "spravce-tajne-123";
  await Adm.call(admin, "POST", "/api/admin", { action: "logout" });
  check(!Adm.jar.pn_adm && (await Adm.call(admin, "GET", "/api/admin")).status === 401, "odhlášení správce");
}

console.log(fail ? `${fail} chyb v testech endpointů` : "Testy endpointů v pořádku (účty, synchronizace, výzvy)");
process.exit(fail ? 1 : 0);
