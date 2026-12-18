// Deepr – přehled správce (/admin). Heslo se jen jednou pošle na server (POST /api/admin), ten ho ověří
// a nastaví HttpOnly cookie; v prohlížeči se heslo neukládá. Bez přihlášení stránka nic neukáže.
// Hodnoty ze serveru (jména hráčů) se vkládají jen přes textContent. Grafy jsou vlastní SVG (bez knihoven);
// barvy jen přes třídy a CSS proměnné (CSP zakazuje inline styly v atributech, CSSOM je v pořádku).
// Načítá se bez defer: barevné schéma se nastaví hned v <head>, zbytek čeká na DOMContentLoaded.
"use strict";
(() => {
  /* ---------- barevné schéma (localStorage, jen tato stránka) ---------- */
  const SKEY = "deepr-admin-barvy";
  const SCHEMES = [["k", "Černá", "#000000"], ["w", "Bílá", "#ffffff"], ["c", "Tyrkysová (logo)", "#6fd8ef"], ["b", "Modrá (logo)", "#1f86bf"]];
  const root = document.documentElement;
  function scheme(k, save) {
    const s = SCHEMES.find((x) => x[0] === k) || SCHEMES[0];
    root.dataset.scheme = s[0];
    const m = document.querySelector('meta[name="theme-color"]'); if (m) m.content = s[2];
    if (save) try { localStorage.setItem(SKEY, s[0]); } catch (e) {}
    for (const b of document.querySelectorAll(".sw button")) b.setAttribute("aria-pressed", String(b.dataset.k === s[0]));
  }
  let stored = null; try { stored = localStorage.getItem(SKEY); } catch (e) {}
  scheme(stored || "k");

  const NF = new Intl.NumberFormat("cs-CZ"), NF1 = new Intl.NumberFormat("cs-CZ", { maximumFractionDigits: 1, minimumFractionDigits: 1 });
  const nf = (n) => NF.format(n), pct = (x) => (x == null || !isFinite(x) ? "–" : NF1.format(x * 100) + " %");
  const MODE = { hl: "Vyšší, nebo nižší?", est: "Odhad", dl: "Denní ponor" }, LANG = { cs: "Čeština", en: "Angličtina", de: "Němčina" };
  const ERR = { "admin.bad": "Špatné heslo.", rate: "Příliš mnoho pokusů. Zkus to později.", "admin.off": "Přehled není zapnutý (chybí ADMIN_PASSWORD).", net: "Server neodpovídá." };
  const errText = (c) => ERR[c] || "Chyba (" + c + ").";
  const AUTO = 60e3, IDLE = 30 * 60e3; // obnovení každou minutu, po 30 min bez pohybu se pozastaví (šetří příkazy Redisu)

  const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
  const NS = "http://www.w3.org/2000/svg";
  const sv = (tag, a, txt) => { const e = document.createElementNS(NS, tag); for (const k in a) e.setAttribute(k, a[k]); if (txt != null) e.textContent = txt; return e; };
  const lnk = (txt, fn) => { const b = el("button", "lnk", txt); b.type = "button"; if (fn) b.onclick = fn; return b; };
  const sum = (a) => a.reduce((x, y) => x + y, 0);
  const parseDay = (d) => { const [y, m, dd] = d.split("-").map(Number); return new Date(Date.UTC(y, m - 1, dd, 12)); };
  const dShort = (d) => { const x = parseDay(d); return x.getUTCDate() + ". " + (x.getUTCMonth() + 1) + "."; };
  const dLong = (d) => parseDay(d).toLocaleDateString("cs-CZ", { weekday: "short", day: "numeric", month: "numeric", year: "numeric", timeZone: "UTC" });

  async function call(method, body) {
    let r;
    try { r = await fetch("/api/admin", { method, credentials: "same-origin", cache: "no-store", headers: body ? { "Content-Type": "application/json" } : {}, body: body ? JSON.stringify(body) : undefined }); }
    catch (e) { throw Object.assign(new Error("net"), { code: "net" }); }
    let j = null; try { j = await r.json(); } catch (e) {}
    if (!r.ok) throw Object.assign(new Error("http"), { code: (j && j.error) || "net", status: r.status });
    return j;
  }

  let app, S = null, per = 30, busy = false, lastAt = 0, lastInput = Date.now(), ro = null;

  function swatches() {
    const w = el("div", "sw"); w.setAttribute("role", "group"); w.setAttribute("aria-label", "Barevné schéma");
    for (const [k, n] of SCHEMES) {
      const b = el("button"); b.type = "button"; b.dataset.k = k; b.title = n; b.setAttribute("aria-label", n);
      b.setAttribute("aria-pressed", String(root.dataset.scheme === k)); b.onclick = () => scheme(k, true); w.append(b);
    }
    return w;
  }
  function section(cls, title, n, right) {
    const s = el("section", "sec " + (cls || "")), g = el("div", "g");
    if (title) {
      const h = el("div", "sh full"), h2 = el("h2"); h2.append(el("span", "n", n), title); h.append(h2); if (right) h.append(right); g.append(h);
    }
    s.append(g); return [s, g];
  }

  /* ---------- přihlášení ---------- */
  function login(msg) {
    S = null; if (ro) { ro.disconnect(); ro = null; }
    app.replaceChildren();
    const [top, g] = section("top");
    const h = el("h1", "c8", "Deepr — přehled");
    const meta = el("div", "meta c4"); meta.append(el("p", "sm mut", "Statistiky pro správce"), swatches());
    g.append(h, meta);
    const [s2, g2] = section("");
    const f = el("form", "login c6"); f.noValidate = true;
    const lab = el("label", "", "Heslo"); lab.htmlFor = "pw";
    const i = el("input", "inp"); Object.assign(i, { id: "pw", type: "password", name: "password", autocomplete: "current-password", placeholder: "••••••••", required: true });
    const e = el("p", "err", msg || ""); e.setAttribute("role", "alert");
    const b = el("button", "lnk", "Přihlásit"); b.type = "submit";
    f.append(lab, i, e, b); g2.append(f);
    app.append(top, s2); i.focus();
    f.onsubmit = async (ev) => {
      ev.preventDefault(); if (!i.value) return; b.disabled = true; e.textContent = "";
      try { const s = await call("POST", { action: "login", pass: i.value }); i.value = ""; show(s); }
      catch (x) { e.textContent = errText(x.code); b.disabled = false; i.select(); }
    };
  }

  /* ---------- KPI ---------- */
  // řada po dnech, jen když ji API posílá pro všechny dny (hry a hráči vždy; účty a výzvy zatím ne)
  const series = (days, k) => (days.length && days.every((d) => typeof d[k] === "number") ? days.map((d) => d[k]) : null);
  function spark(vals) {
    const n = vals.length, max = Math.max(1, ...vals), H = 40;
    const svg = sv("svg", { class: "spark", viewBox: `0 0 100 ${H}`, preserveAspectRatio: "none", "aria-hidden": "true" });
    svg.append(sv("line", { class: "sb", x1: 0, x2: 100, y1: H - 0.5, y2: H - 0.5, "vector-effect": "non-scaling-stroke" }));
    const pts = vals.map((v, k) => `${n > 1 ? ((k / (n - 1)) * 100).toFixed(2) : 50},${(H - 1 - (v / max) * (H - 4)).toFixed(2)}`).join(" ");
    svg.append(sv("polyline", { class: "sl", points: pts, "vector-effect": "non-scaling-stroke" }));
    return svg;
  }
  function delta(t, y) {
    const d = el("div", "delta");
    if (t == null || y == null) { d.append(el("span", "mut", "změna proti včerejšku není k dispozici")); return d; }
    let v;
    if (!y) v = t ? "nově" : "beze změny";
    else if (t === y) v = "0,0 %";
    else { const r = (t - y) / y; v = (r > 0 ? "↑ +" : "↓ −") + NF1.format(Math.abs(r) * 100) + " %"; }
    d.append(el("span", "", v + " "), el("span", "mut", "proti včerejšku (" + nf(y) + ")"));
    return d;
  }
  function kpi(o) {
    const c = el("div", "kpi c3"), lab = el("div", "lab");
    lab.append(el("span", "", o.lab), el("span", "mut sm", o.bigLab));
    const txt = o.big == null ? "–" : nf(o.big), big = el("div", "big" + (txt.length > 6 ? " l7" : txt.length > 4 ? " l5" : ""), txt);
    const kv = el("dl", "kv");
    for (const [t, v] of o.rows) { kv.append(el("dt", "", t), el("dd", "", v == null ? "–" : nf(v))); }
    c.append(lab, big, kv);
    if (o.spark) {
      const cap = el("div", "spark-cap"); cap.append(el("span", "", "30 dní"), el("span", "", "dnes"));
      c.append(delta(o.big, o.yest), spark(o.spark), cap);
    } else c.append(delta(null, null), el("div", "nos", "denní řadu API neposílá"));
    return c;
  }

  /* ---------- hlavní graf: hry (sloupce, levá osa) a hráči (čára, pravá osa) ---------- */
  function niceTop(max, steps) {
    const raw = Math.max(1, max) / steps, p = Math.pow(10, Math.floor(Math.log10(raw)));
    const st = [1, 2, 2.5, 5, 10].map((m) => m * p).find((x) => x >= raw);
    return Math.max(steps, Math.ceil(st) === st ? st * steps : Math.ceil(st) * steps);
  }
  function drawChart(wrap, days, today) {
    wrap.replaceChildren();
    const W = Math.max(260, Math.round(wrap.clientWidth)), narrow = W < 560, H = narrow ? 240 : 340;
    const L = narrow ? 34 : 46, R = narrow ? 34 : 46, T = 26, B = 26, n = days.length, pw = W - L - R, ph = H - T - B, bw = pw / n;
    const STEPS = 3, gTop = niceTop(Math.max(...days.map((d) => d.g)), STEPS), uTop = niceTop(Math.max(...days.map((d) => d.u)), STEPS);
    const yg = (v) => T + ph * (1 - v / gTop), yu = (v) => T + ph * (1 - v / uTop), cx = (k) => L + k * bw + bw / 2;
    const svg = sv("svg", { class: "plot", width: W, height: H, viewBox: `0 0 ${W} ${H}`, tabindex: 0, role: "img",
      "aria-label": `Hry a hráči po dnech, ${dShort(days[0].d)} až ${dShort(days[n - 1].d)}: celkem ${nf(sum(days.map((d) => d.g)))} her. Šipkami doleva a doprava projdeš jednotlivé dny.` });
    // osy: popisky nahoře, minimum mřížky (3 linky + základna)
    svg.append(sv("text", { x: L - 8, y: 11, "text-anchor": "end" }, "hry"), sv("text", { x: W - R + 8, y: 11 }, "hráči"));
    for (let k = 1; k <= STEPS; k++) {
      const y = T + ph * (1 - k / STEPS);
      svg.append(sv("line", { class: "gl", x1: L, x2: W - R, y1: y, y2: y }));
      svg.append(sv("text", { x: L - 8, y: y + 4, "text-anchor": "end" }, nf((gTop / STEPS) * k)), sv("text", { x: W - R + 8, y: y + 4 }, nf((uTop / STEPS) * k)));
    }
    svg.append(sv("text", { x: L - 8, y: T + ph + 4, "text-anchor": "end" }, "0"), sv("text", { x: W - R + 8, y: T + ph + 4 }, "0"));
    const gap = bw > 8 ? 2 : bw > 3 ? 1 : 0.5, bars = [];
    days.forEach((d, k) => {
      const y = yg(d.g), r = sv("rect", { class: "bar" + (d.d === today ? " part" : ""), x: (L + k * bw + gap / 2).toFixed(2), y: y.toFixed(2), width: Math.max(0.5, bw - gap).toFixed(2), height: Math.max(0, T + ph - y).toFixed(2) });
      bars.push(r); svg.append(r);
    });
    svg.append(sv("line", { class: "base", x1: L, x2: W - R, y1: T + ph + 0.5, y2: T + ph + 0.5 }));
    const pts = days.map((d, k) => `${cx(k).toFixed(1)},${yu(d.u).toFixed(1)}`).join(" ");
    svg.append(sv("polyline", { class: "halo", points: pts }), sv("polyline", { class: "ln", points: pts })); // lem v barvě pozadí: čára je čitelná i přes sloupce
    // popisky dnů: zarovnané na dnešek, aspoň ~64 px od sebe
    const every = Math.max(1, Math.ceil(64 / bw));
    for (let k = n - 1; k >= 0; k -= every) {
      const x = cx(k), a = x < L + 20 ? "start" : x > W - R - 20 ? "end" : "middle";
      svg.append(sv("text", { x: a === "start" ? L : a === "end" ? W - R : x, y: H - 6, "text-anchor": a }, dShort(days[k].d)));
    }
    // hover / dotyk / klávesnice: svislá linka, bod na čáře, tooltip
    const hair = sv("line", { class: "hair", y1: T, y2: T + ph, visibility: "hidden" }), dot = sv("circle", { class: "dot", r: 4, visibility: "hidden" });
    svg.append(hair, dot);
    const tip = el("div", "tip"); tip.hidden = true; tip.setAttribute("aria-hidden", "true");
    let cur = -1;
    function at(k) {
      if (k < 0 || k >= n) { cur = -1; svg.classList.remove("hov"); hair.setAttribute("visibility", "hidden"); dot.setAttribute("visibility", "hidden"); tip.hidden = true; for (const b of bars) b.classList.remove("on"); return; }
      if (cur >= 0) bars[cur].classList.remove("on");
      cur = k; const d = days[k], x = cx(k);
      svg.classList.add("hov"); bars[k].classList.add("on");
      hair.setAttribute("x1", x); hair.setAttribute("x2", x); hair.setAttribute("visibility", "visible");
      dot.setAttribute("cx", x); dot.setAttribute("cy", yu(d.u)); dot.setAttribute("visibility", "visible");
      const b = el("b", "", dLong(d.d) + (d.d === today ? " · zatím" : "")), r1 = el("span"), r2 = el("span");
      r1.append(el("span", "", "Hry"), el("span", "", nf(d.g))); r2.append(el("span", "", "Hráči"), el("span", "", nf(d.u)));
      tip.replaceChildren(b, r1, r2); tip.hidden = false;
      const tw = tip.offsetWidth; tip.style.left = Math.min(W - tw / 2, Math.max(tw / 2, x)) + "px";
      tip.style.top = Math.max(0, Math.min(yg(d.g), yu(d.u)) - tip.offsetHeight - 12) + "px";
    }
    const idx = (ev) => { const r = svg.getBoundingClientRect(); const x = ((ev.clientX - r.left) / r.width) * W; return x < L || x > W - R ? -1 : Math.min(n - 1, Math.floor((x - L) / bw)); };
    svg.addEventListener("pointermove", (ev) => at(idx(ev)));
    svg.addEventListener("pointerdown", (ev) => at(idx(ev)));
    svg.addEventListener("pointerleave", (ev) => { if (ev.pointerType === "mouse") at(-1); });
    svg.addEventListener("keydown", (ev) => {
      if (ev.key === "ArrowLeft" || ev.key === "ArrowRight") { ev.preventDefault(); at(cur < 0 ? n - 1 : Math.max(0, Math.min(n - 1, cur + (ev.key === "ArrowLeft" ? -1 : 1)))); }
      else if (ev.key === "Escape") at(-1);
    });
    svg.addEventListener("blur", () => at(-1));
    wrap.append(svg, tip);
  }

  function chartSection(s) {
    const avail = s.days.length;
    const seg = el("div", "seg"); seg.setAttribute("role", "group"); seg.setAttribute("aria-label", "Období grafu");
    const [sec, g] = section("", "Hry a hráči po dnech", "02", seg);
    const head = el("div", "full"), sm = el("div", "sum"), lg = el("div", "legend");
    const l1 = el("span"), l2 = el("span"); l1.append(el("i"), "hry (levá osa)"); l2.append(el("i", "ln"), "hráči (pravá osa)"); lg.append(l1, l2);
    const wrap = el("div", "chw"), box = el("div", "full");
    head.append(sm); box.append(lg, wrap);
    const note = el("p", "note full");
    g.append(head, box, note);
    function paint() {
      const days = s.days.slice(-Math.min(per, avail)), games = sum(days.map((d) => d.g)), peak = days.reduce((a, d) => (d.u > a.u ? d : a), days[0]);
      const uniq = per === 7 ? s.players.d7 : per === 30 ? s.players.d30 : null;
      // průměr jen přes ukončené dny se statistikami: dnešek ještě běží a dny před spuštěním statistik nejsou nuly, ale bez dat
      const done = days.filter((d) => d.d !== s.today && (!s.first || d.d >= s.first)), avg = done.length ? sum(done.map((d) => d.g)) / done.length : null;
      sm.replaceChildren();
      for (const [v, t] of [[nf(games), "her za " + days.length + " dní"], [avg == null ? "–" : NF1.format(avg), "her za den v průměru (" + done.length + " ukončených dní)"], [uniq == null ? "–" : nf(uniq), "různých hráčů"], [nf(peak.u), "nejvíc hráčů za den" + (peak.u ? " (" + dShort(peak.d) + ")" : "")]]) {
        const d = el("div"); d.append(el("b", "", v), el("span", "sm mut", t)); sm.append(d);
      }
      for (const b of seg.children) b.setAttribute("aria-pressed", String(+b.dataset.p === per));
      const pre = s.first && days[0].d < s.first ? " Statistiky se sbírají od " + dShort(s.first) + "; dny před tím jsou bez dat (ne nula)." : "";
      note.textContent = "Dnešní den je zatím neúplný (světlejší sloupec). Den = kalendářní den v čase Europe/Prague." + pre + (avail < 90 ? " Delší období než " + avail + " dní API zatím neposílá." : "");
      drawChart(wrap, days, s.today);
    }
    for (const p of [7, 30, 90]) {
      const b = lnk(p + " dní", () => { per = p; paint(); }); b.dataset.p = p;
      if (p > avail) { b.disabled = true; b.title = "API posílá jen posledních " + avail + " dní"; }
      seg.append(b);
    }
    if (per > avail) per = avail >= 30 ? 30 : 7;
    let lw = 0;
    if (ro) ro.disconnect();
    ro = new ResizeObserver(() => { const w = Math.round(wrap.clientWidth); if (w && w !== lw) { lw = w; paint(); } });
    ro.observe(wrap);
    return sec;
  }

  /* ---------- rozložení: tenké pruhy seřazené od největšího ---------- */
  function rows(title, items, cls) {
    const c = el("div", "c4 bd " + (cls || "")); c.append(el("h3", "", title));
    const ul = el("ul", "rows");
    for (const it of items) {
      const li = el("li"), hd = el("div", "hd"), v = el("span", "v");
      v.append(it.v); if (it.p != null) v.append(el("span", "mut", pct(it.p)));
      const nm = el("span", "", it.n); if (it.tag) nm.append(" ", el("span", "mut sm", it.tag));
      hd.append(nm, v); li.append(hd);
      if (it.p != null) { const tr = el("div", "tr"), i = el("i"); i.style.width = Math.max(0, Math.min(1, it.p)) * 100 + "%"; tr.append(i); li.append(tr); }
      ul.append(li);
    }
    c.append(ul); return c;
  }
  function share(title, data, names) {
    const tot = sum(Object.values(data)), items = Object.keys(names).map((k) => ({ n: names[k], c: data[k] || 0 })).sort((a, b) => b.c - a.c);
    return rows(title, items.map((x) => ({ n: x.n, v: nf(x.c) + " ", p: tot ? x.c / tot : 0 })));
  }
  const PEND = "sbírá se"; // den bez úplné množiny hráčů (před zavedením přesného počítání nebo den nasazení)
  const ofN = (back, base) => nf(back) + " z " + nf(base) + " ";
  function engagement(s) {
    const P = s.players, C = s.challenges, r = s.retention, td = r.today;
    const ret = [r.pending || r.back == null ? { n: "Návratnost další den", v: PEND } : { n: "Návratnost další den", v: ofN(r.back, r.base) + "hráčů ", p: r.rate }];
    if (td) ret.push(td.pending || td.back == null ? { n: "Včerejší hráči, kteří dnes hráli znovu", tag: "průběžně", v: PEND }
      : { n: "Včerejší hráči, kteří dnes hráli znovu", tag: "průběžně", v: ofN(td.back, td.base), p: td.rate });
    // DAU/MAU: průměrný počet hráčů za ukončený den (od spuštění statistik) z hráčů za 30 dní; dnešek ještě běží, nepočítá se
    const bars = [
      { n: "Hráči 7 dní z 30denních", v: nf(P.d7) + " ", p: P.d30 ? P.d7 / P.d30 : null },
      { n: "Průměrný den z 30denních hráčů", tag: "DAU/MAU", v: (P.avgDay == null ? "–" : NF1.format(P.avgDay)) + " ", p: P.d30 && P.avgDay != null ? P.avgDay / P.d30 : null },
    ].filter((x) => x.p != null).sort((a, b) => b.p - a.p);
    const nums = [
      { n: "Her na hráče · 30 dní", v: NF1.format(s.perPlayer.d30) },
      { n: "Her na hráče · celkem", v: NF1.format(s.perPlayer.total) },
      { n: "Hráčů na výzvu", v: C.total ? NF1.format(C.players / C.total) : "–" },
    ];
    const c = rows("Zapojení", [...ret, ...bars, ...nums]);
    const since = r.since ? " Přesné počítání (denní množiny anonymních ID) běží od " + dShort(r.since) + "; ten den a dny před ním jsou neúplné a ukazují „" + PEND + "“." : "";
    c.append(el("p", "note", "Návratnost = kolik hráčů dne hrálo i následující den, z kolika hráčů toho dne; všichni hráči dne, nejen noví (dvojice dnů za posledních 30 dní, kde už skončil i následující den, tedy do předevčírka). Průběžný řádek: včerejší hráči, kteří už dnes hráli; dnešek ještě neskončil, číslo během dne roste. Hráč = zařízení, přihlášený hráč = účet (i na víc zařízeních); zařízení správce se nepočítá." + since));
    return c;
  }
  // návratnost po dnech: posledních 14 dokončených dní (den → další den)
  function retTable(s) {
    const list = (s.retention && s.retention.days) || [], c = el("div", "c8 rt");
    c.append(el("h3", "", "Návratnost po dnech"));
    if (!list.length) { c.append(el("p", "sm mut", "Zatím žádná data.")); return c; }
    const t = el("table", "rtab"), hd = el("tr");
    for (const [h, cl] of [["Den", ""], ["Hráčů", "n"], ["Vrátilo se další den", "n"], ["%", "n"], ["", "b"]]) hd.append(el("th", cl, h));
    const th = el("thead"); th.append(hd); t.append(th);
    const tb = el("tbody");
    for (const d of [...list].reverse()) {
      const pend = d.pending || d.back == null, tr = el("tr" , pend ? "pend" : ""), p = !pend && d.u ? d.back / d.u : null;
      const bar = el("td", "b"); if (!pend) { const tk = el("div", "tr"), i = el("i"); i.style.width = (p || 0) * 100 + "%"; tk.append(i); bar.append(tk); }
      tr.append(el("td", "", parseDay(d.d).toLocaleDateString("cs-CZ", { weekday: "short", day: "numeric", month: "numeric", timeZone: "UTC" })), el("td", "n", nf(d.u)),
        el("td", "n" + (pend ? " mut" : ""), pend ? PEND : nf(d.back)), el("td", "n mut", pend ? "" : pct(p)), bar);
      tb.append(tr);
    }
    t.append(tb); c.append(t); return c;
  }
  function board(m, list) {
    const c = el("div", "c6"); c.append(el("h3", "", MODE[m]));
    if (!list.length) { c.append(el("p", "sm mut", "Zatím žádné rekordy.")); return c; }
    const ol = el("ol", "lb");
    list.forEach((p, k) => { const li = el("li"); li.append(el("span", "r", String(k + 1).padStart(2, "0")), el("span", "nm", p.n), el("span", "", nf(p.d) + " m")); ol.append(li); });
    c.append(ol); return c;
  }

  /* ---------- Denní ponor: hráči, průměrná a mediánová hloubka po dnech, úspěšnost a obtížnost otázek ---------- */
  // obtížnost 0–100 (0 = trefí každý, 100 = nikdo): půl podíl odpovědí dál než ±25 %, půl medián odchylky (do 4×)
  const H = (h) => (h == null || !isFinite(h) ? "–" : String(Math.round(h * 100)));
  const QB = 300, dev = (m) => (m == null ? "–" : m > QB ? "bez odp." : NF1.format(Math.pow(10, m / 100)) + "×"); // medián odchylky (setiny řádu → násobek)
  const SRC = { r: "ručně", m: "z dat", o: "odhad" };
  const predTxt = (p) => (p ? H(p.h) + " " + SRC[p.s] + (p.s === "m" ? " (" + nf(p.n) + ")" : "") : "–");
  function dailySection(s) {
    const D = s.daily || { days: [], q: [] }, [sec, g] = section("", "Denní ponor", "05", el("span", "sm mut", D.today >= 1 ? "dnes hádanka #" + D.today + " · statistiky podle čísla hádanky" : "zatím nespuštěný"));
    const list = (D.days || []).slice(-14), t = el("div", "c8 rt");
    t.append(el("h3", "", "Po dnech"));
    if (!list.some((d) => d.u)) t.append(el("p", "sm mut", "Zatím nikdo nehrál."));
    else {
      const tab = el("table", "rtab"), hd = el("tr"), mx = Math.max(1, ...list.map((d) => d.u));
      for (const [h, cl] of [["Hádanka", ""], ["Hráčů", "n"], ["Průměr", "n"], ["Medián", "n"], ["", "b"]]) hd.append(el("th", cl, h));
      const th = el("thead"); th.append(hd); tab.append(th);
      const tb = el("tbody");
      for (const d of [...list].reverse()) {
        const tr = el("tr", d.n === D.today ? "pend" : ""), bar = el("td", "b"), tk = el("div", "tr"), i = el("i"); i.style.width = (d.u / mx) * 100 + "%"; tk.append(i); bar.append(tk);
        tr.append(el("td", "", "#" + d.n + " · " + parseDay(d.d).toLocaleDateString("cs-CZ", { weekday: "short", day: "numeric", month: "numeric", timeZone: "UTC" })), el("td", "n", nf(d.u)),
          el("td", "n", d.u ? nf(d.avg) + " m" : "–"), el("td", "n", d.u ? nf(d.med) + " m" : "–"), bar);
        tb.append(tr);
      }
      tab.append(tb); t.append(tab);
      t.append(el("p", "note", "Dnešní hádanka (světlejší řádek) ještě běží. Hloubka = součet bodů ze 6 otázek (nejvýš 6 000 m)."));
    }
    const q = D.q || [], items = q.map((x, k) => ({ n: (k + 1) + ". " + x.q, tag: "správně " + nf(x.v) + (x.u ? " " + x.u : "") + " · do 2× " + pct(x.ok2) + " · medián " + dev(x.med) + (x.none ? " · bez odpovědi " + pct(x.none) : "") + " · obtížnost " + (x.p ? H(x.p.h) : "–") + " → " + (x.t ? H(x.h) : "–"), v: nf(x.t || 0) + " odp. ", p: x.t ? x.ok25 : null }));
    const c = items.length ? rows("Dnešní otázky – do ±25 %", items) : el("div", "c4");
    if (!items.length) c.append(el("h3", "", "Dnešní otázky"), el("p", "sm mut", "Sada vznikne s prvním hráčem dne."));
    else c.append(el("p", "note", "Pruh = podíl odpovědí nejvýš o 25 % vedle (Přesně / Skoro). Obtížnost = předpoklad při výběru → naměřeno dnes."));
    g.append(c, t, calBlock(D));
    return sec;
  }
  // předpokládaná × naměřená obtížnost otázek posledních hádanek + shoda ruční obtížnosti s daty
  function calBlock(D) {
    const b = el("div", "full rt"), C = D.cal || {}, sets = (D.sets || []).filter((x) => x.q && x.q.length);
    b.append(el("h3", "", "Obtížnost otázek: předpoklad × měření"));
    b.append(el("p", "sm mut", "Obtížnost 0–100: 0 = trefí každý, 100 = nikdo (půl podíl odpovědí dál než ±25 %, půl medián odchylky). "
      + "Hádanka se skládá ze dvou otázek pod " + H(C.th && C.th[0]) + ", dvou mezi a dvou od " + H(C.th && C.th[1]) + " výš, seřazených od nejnižší. "
      + "Předpoklad = obtížnost v době výběru: z dat (aspoň " + nf(C.min || 30) + " odpovědí z Odhadu a Denního ponoru), jinak ručně; hádanky před kalibrací měly odhad podle oboru a hodnoty."));
    const sm = C.n ? "Otázky banky s aspoň " + nf(C.min) + " odpověďmi: " + nf(C.n) + " · ruční obtížnost ve stejném pásmu jako naměřená: " + pct(C.agree) + " · průměrný rozdíl " + H(C.mae) + " bodů"
      : "Zatím žádná otázka banky nemá " + nf(C.min || 30) + " odpovědí";
    b.append(el("p", "sm", sm + " · odpovědí v kalibraci celkem " + nf(C.answers || 0) + " (" + nf(C.withData || 0) + " z " + nf(C.pool || 0) + " otázek; sloučení jednou denně)."));
    if (sets.length) {
      const tab = el("table", "rtab cal"), hd = el("tr");
      for (const [h, cl] of [["Otázka", ""], ["Předpoklad", "n"], ["Naměřeno v hádance", "n"], ["Do ±25 %", "n"], ["Medián odchylky", "n"], ["Celkem z dat", "n"]]) hd.append(el("th", cl, h));
      const th = el("thead"); th.append(hd); tab.append(th);
      const tb = el("tbody");
      for (const st of sets) {
        const gr = el("tr", "grp"); gr.append(el("td", "", "Hádanka #" + st.n + (st.n === D.today ? " (dnes)" : ""))); tb.append(gr);
        st.q.forEach((x, i) => {
          const tr = el("tr"), far = x.p && x.t >= 10 && x.h != null && Math.abs(x.h - x.p.h) >= 0.2;
          tr.append(el("td", "qt", (i + 1) + ". " + x.q), el("td", "n", predTxt(x.p)), el("td", "n" + (far ? " hot" : ""), x.t ? H(x.h) + " (" + nf(x.t) + ")" : "–"),
            el("td", "n", x.t ? pct(x.ok25) : "–"), el("td", "n", x.t ? dev(x.med) : "–"), el("td", "n mut", x.all && x.all.n ? H(x.all.h) + " (" + nf(x.all.n) + ")" : "–"));
          tb.append(tr);
        });
      }
      tab.append(tb); b.append(tab);
      b.append(el("p", "note", "Tučně = naměřená obtížnost se od předpokladu liší aspoň o 20 bodů (od 10 odpovědí). Číslo v závorce = počet odpovědí. „Celkem z dat“ = všechny odpovědi z Odhadu i Denního ponoru (uzavřené hádanky, sloučené jednou denně)."));
    }
    if (C.off && C.off.length) {
      const tab = el("table", "rtab cal"), hd = el("tr");
      for (const [h, cl] of [["Největší rozdíly ruční a naměřené obtížnosti", ""], ["Ručně", "n"], ["Naměřeno", "n"], ["Do ±25 %", "n"], ["Medián odchylky", "n"]]) hd.append(el("th", cl, h));
      const th = el("thead"); th.append(hd); tab.append(th);
      const tb = el("tbody");
      for (const x of C.off) { const tr = el("tr"); tr.append(el("td", "qt", x.q), el("td", "n", H(x.p)), el("td", "n hot", H(x.h) + " (" + nf(x.n) + ")"), el("td", "n", pct(x.ok25)), el("td", "n", dev(x.med))); tb.append(tr); }
      tab.append(tb); b.append(tab);
      b.append(el("p", "note", "U těchto otázek už výběr používá naměřenou obtížnost; ruční tabulka (data/denni-obtiznost.js) se dá podle nich opravit."));
    }
    return b;
  }

  /* ---------- vlastní zařízení mimo statistiky ----------
     Přihlášení do přehledu nastaví v localStorage (stejná doména jako hra) „deepr-nostat“: hra pak z tohoto zařízení
     nic neposílá do statistik a výsledky Denního ponoru se nepočítají do statistik dne. Jiné zařízení: hra s ?stat=0. */
  const NOSTAT = "deepr-nostat";
  // "1" = nepočítat, "0" = výslovně počítat (správce to tu vypnul nebo hra dostala ?stat=1); bez hodnoty = poprvé → nepočítat
  const nsRaw = () => { try { return localStorage.getItem(NOSTAT); } catch (e) { return null; } };
  const nsGet = () => nsRaw() === "1";
  const nsSet = (on) => { try { localStorage.setItem(NOSTAT, on ? "1" : "0"); } catch (e) {} };
  function noStat() {
    const c = el("div", "c6"), p = el("p", "sm mut");
    const paint = () => {
      const on = nsGet();
      p.replaceChildren((on ? "Hry z tohoto zařízení se do statistik nepočítají" : "Hry z tohoto zařízení se do statistik počítají") + " (jiné zařízení: hra s adresou ?stat=0, zpět ?stat=1). ",
        lnk(on ? "Počítat i toto zařízení" : "Nepočítat toto zařízení", () => { nsSet(!on); paint(); }));
    };
    paint(); c.append(p); return c;
  }

  /* ---------- celý přehled ---------- */
  function show(s) {
    if (nsRaw() == null) nsSet(true); // první přihlášení na tomto zařízení: vlastní hry se nepočítají
    const f = document.activeElement && document.activeElement.dataset ? document.activeElement.dataset.f : null;
    S = s; lastAt = Date.now();
    app.replaceChildren();
    const [top, g] = section("top");
    const meta = el("div", "meta c4");
    const when = new Date(s.at).toLocaleString("cs-CZ", { day: "numeric", month: "numeric", year: "numeric", hour: "2-digit", minute: "2-digit", second: "2-digit" });
    const acts = el("div", "acts"), rf = lnk("Obnovit", refresh), out = lnk("Odhlásit", async () => { try { await call("POST", { action: "logout" }); } catch (e) {} login(); });
    rf.dataset.f = "rf"; out.dataset.f = "out"; acts.append(rf, out);
    meta.append(el("p", "sm mut", "Aktualizováno " + when), acts, swatches(), el("p", "st sm mut"));
    g.append(el("h1", "c8", "Deepr — přehled"), meta);

    const days = s.days, last30 = days.slice(-30), y = days.length > 1 ? days[days.length - 2] : null;
    const P = s.players, G = s.games, A = s.accounts, C = s.challenges;
    const aS = series(last30, "a"), cS = series(last30, "c"); // účty a výzvy po dnech, pokud je API někdy přidá
    const [k1, gk] = section("", "Dnes", "01", el("span", "sm mut", "den v čase Europe/Prague · změna proti celému včerejšku"));
    gk.classList.add("kpis");
    gk.append(
      kpi({ lab: "Hráči", bigLab: "dnes", big: P.today, yest: y && y.u, rows: [["7 dní", P.d7], ["30 dní", P.d30], ["celkem", P.total]], spark: last30.map((d) => d.u) }),
      kpi({ lab: "Hry", bigLab: "dnes", big: G.today, yest: y && y.g, rows: [["7 dní", G.d7], ["30 dní", G.d30], ["celkem", G.total]], spark: last30.map((d) => d.g) }),
      kpi({ lab: "Účty", bigLab: "nové dnes", big: A.today, yest: aS ? aS[aS.length - 2] : null, rows: [["7 dní", A.d7], ["30 dní", A.d30], ["celkem", A.total]], spark: aS }),
      cS ? kpi({ lab: "Výzvy", bigLab: "nové dnes", big: cS[cS.length - 1], yest: cS[cS.length - 2], rows: [["7 dní", sum(cS.slice(-7))], ["30 dní", C.d30], ["celkem", C.total]], spark: cS })
        : kpi({ lab: "Výzvy", bigLab: "30 dní", big: C.d30, rows: [["hráčů 30 dní", C.players30], ["celkem", C.total], ["hráčů celkem", C.players]], spark: null }),
    );

    const [b3, g3] = section("", "Rozložení her", "03", el("span", "sm mut", "režimy a jazyky: všechny hry od spuštění statistik"));
    g3.append(share("Podle režimu", s.byMode, MODE), share("Podle jazyka", s.byLang, LANG), engagement(s), retTable(s));
    const [b4, g4] = section("", "Nejhlubší ponory", "04", el("span", "sm mut", "top 10 podle rekordu účtu"));
    g4.append(board("hl", s.best.hl), board("est", s.best.est));
    const [b5, g5] = section("");
    g5.append(el("p", "sm mut c6", "Hráči a hry se počítají od nasazení statistik (anonymní ID zařízení, přihlášený hráč pod ID odvozeným z účtu; bez osobních údajů). Hra = spuštěná hra (i ve výzvě a Denní ponor). Hráči za 7 a 30 dní jsou přesní, jakmile mají všechny dny okna úplnou denní množinu, jinak odhad HyperLogLog (±1 %); hráči celkem jsou vždy odhad. Účty a rekordy zahrnují i starší data."), noStat());
    app.append(top, k1, chartSection(s), b3, b4, dailySection(s), b5);
    status();
    if (f) { const b = app.querySelector(`[data-f="${f}"]`); if (b) b.focus(); }
  }
  // stavový řádek v hlavičce: průběh obnovení, chyba, pozastavení
  function status(msg) {
    const st = app.querySelector(".st"); if (!st) return;
    st.textContent = msg || (Date.now() - lastInput > IDLE ? "Automatické obnovení pozastaveno – stačí pohnout myší." : "Obnovuje se automaticky každou minutu.");
  }
  async function refresh() {
    if (busy || !S) return; busy = true;
    const b = app.querySelector('[data-f="rf"]'); if (b) b.disabled = true; status("Načítám…");
    try { show(await call("GET")); }
    catch (e) { if (e.status === 401) login("Přihlášení vypršelo."); else { if (b) b.disabled = false; status("Obnovení se nepovedlo: " + errText(e.code)); lastAt = Date.now(); } }
    finally { busy = false; }
  }
  function tick() {
    if (!S || busy || document.visibilityState !== "visible") return;
    if (Date.now() - lastInput > IDLE) return status();
    if (Date.now() - lastAt >= AUTO) refresh();
  }
  function start() {
    app = document.getElementById("app");
    for (const ev of ["pointerdown", "pointermove", "keydown", "wheel", "scroll", "touchstart"]) addEventListener(ev, () => { const was = Date.now() - lastInput > IDLE; lastInput = Date.now(); if (was) { status(); tick(); } }, { passive: true });
    setInterval(tick, 5000);
    document.addEventListener("visibilitychange", tick);
    // první načtení: platná cookie → rovnou přehled, jinak přihlášení
    call("GET").then(show, (e) => login(e.code === "admin.off" ? ERR["admin.off"] : ""));
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
})();
