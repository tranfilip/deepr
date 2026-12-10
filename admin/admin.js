// Deepr – přehled správce (/admin). Heslo se jen jednou pošle na server (POST /api/admin), ten ho ověří
// a nastaví HttpOnly cookie; v prohlížeči se heslo neukládá. Bez přihlášení stránka nic neukáže.
// Hodnoty ze serveru (jména hráčů) se vkládají přes textContent.
"use strict";
(() => {
  const app = document.getElementById("app");
  const NF = new Intl.NumberFormat("cs-CZ"), NF1 = new Intl.NumberFormat("cs-CZ", { maximumFractionDigits: 1, minimumFractionDigits: 1 });
  const nf = (n) => NF.format(n), pct = (x) => (x == null ? "–" : NF1.format(x * 100) + " %");
  const MODE = { hl: "Vyšší, nebo nižší?", est: "Odhad" }, LANG = { cs: "Čeština", en: "Angličtina", de: "Němčina" };
  const COL = { hl: "#8ef0c6", est: "#63b6ff", cs: "#ff9fb2", en: "#a9e4ff", de: "#ffd36b" };
  const ERR = { "admin.bad": "Špatné heslo.", rate: "Příliš mnoho pokusů. Zkus to později.", "admin.off": "Přehled není zapnutý (chybí ADMIN_PASSWORD).", net: "Server neodpovídá." };

  const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
  async function call(method, body) {
    let r;
    try { r = await fetch("/api/admin", { method, credentials: "same-origin", cache: "no-store", headers: body ? { "Content-Type": "application/json" } : {}, body: body ? JSON.stringify(body) : undefined }); }
    catch (e) { throw Object.assign(new Error("net"), { code: "net" }); }
    let j = null; try { j = await r.json(); } catch (e) {}
    if (!r.ok) throw Object.assign(new Error("http"), { code: (j && j.error) || "net", status: r.status });
    return j;
  }

  /* ---------- přihlášení ---------- */
  function login(msg) {
    app.replaceChildren();
    const f = el("form", "login glass"); f.noValidate = true;
    f.append(el("h1", "", "Deepr"), el("p", "", "Přehled statistik pro správce"));
    const i = el("input", "inp"); Object.assign(i, { type: "password", name: "password", autocomplete: "current-password", placeholder: "Heslo", required: true }); i.setAttribute("aria-label", "Heslo");
    const e = el("p", "err", msg || ""); e.setAttribute("role", "alert");
    const b = el("button", "btn", "Přihlásit"); b.type = "submit";
    f.append(i, e, b); app.append(f); i.focus();
    f.onsubmit = async (ev) => {
      ev.preventDefault(); if (!i.value) return; b.disabled = true; e.textContent = "";
      try { const s = await call("POST", { action: "login", pass: i.value }); i.value = ""; render(s); }
      catch (x) { e.textContent = ERR[x.code] || "Chyba (" + x.code + ")."; b.disabled = false; i.select(); }
    };
  }

  /* ---------- přehled ---------- */
  function kpi(lab, big, unit, cells) {
    const c = el("section", "card glass kpi");
    const g = el("div", "big", nf(big)); if (unit) g.append(el("small", "", unit));
    const row = el("div", "row");
    for (const [v, t] of cells) { const d = el("div"); d.append(el("b", "", typeof v === "number" ? nf(v) : v), el("span", "", t)); row.append(d); }
    c.append(el("div", "lab", lab), g, row); return c;
  }
  function chart(days) {
    const c = el("section", "card glass chart"); c.append(el("h2", "", "Hry a hráči – posledních 30 dní"));
    const lg = el("div", "legend"); for (const [col, t] of [["#63b6ff", "Hry"], ["#ffd36b", "Hráči"]]) { const s = el("span"); const i = el("i"); i.style.background = col; s.append(i, t); lg.append(s); }
    c.append(lg);
    const nar = innerWidth < 600, W = nar ? 340 : 640, Hh = nar ? 230 : 220, L = 30, B = 22, T = 8, n = days.length, bw = (W - L) / n;
    const max = Math.max(4, ...days.map((d) => Math.max(d.g, d.u)));
    const step = Math.pow(10, Math.floor(Math.log10(max))), top = Math.ceil(max / step) * step;
    const y = (v) => T + (Hh - T - B) * (1 - v / top);
    const NS = "http://www.w3.org/2000/svg", mk = (t, a) => { const e = document.createElementNS(NS, t); for (const k in a) e.setAttribute(k, a[k]); return e; };
    const svg = mk("svg", { viewBox: `0 0 ${W} ${Hh}`, role: "img", "aria-label": "Graf her a hráčů za 30 dní" });
    for (let k = 0; k <= 4; k++) {
      const v = (top / 4) * k, yy = y(v);
      svg.append(mk("line", { x1: L, x2: W, y1: yy, y2: yy, stroke: "rgba(255,255,255,.12)", "stroke-width": 1 }));
      const t = mk("text", { x: L - 6, y: yy + 4, "text-anchor": "end", "font-size": 11, fill: "rgba(225,242,255,.7)" }); t.textContent = nf(Math.round(v)); svg.append(t);
    }
    days.forEach((d, k) => {
      const x = L + k * bw, h = Hh - B - y(d.g);
      const r = mk("rect", { x: x + bw * 0.16, y: y(d.g), width: bw * 0.68, height: Math.max(0, h), rx: Math.min(4, bw * 0.3), fill: "#63b6ff", opacity: k === n - 1 ? 0.6 : 0.9 });
      const tt = mk("title", {}); const [yy, mm, dd] = d.d.split("-"); tt.textContent = `${+dd}. ${+mm}. ${yy}: ${nf(d.g)} her, ${nf(d.u)} hráčů`; r.append(tt); svg.append(r);
      if (k % (nar ? 7 : 5) === (n - 1) % (nar ? 7 : 5)) { const t = mk("text", { x: x + bw / 2, y: Hh - 6, "text-anchor": "middle", "font-size": 11, fill: "rgba(225,242,255,.7)" }); t.textContent = `${+dd}. ${+mm}.`; svg.append(t); }
    });
    const pts = days.map((d, k) => `${(L + k * bw + bw / 2).toFixed(1)},${y(d.u).toFixed(1)}`).join(" ");
    svg.append(mk("polyline", { points: pts, fill: "none", stroke: "#ffd36b", "stroke-width": 2.5, "stroke-linejoin": "round", "stroke-linecap": "round" }));
    days.forEach((d, k) => { if (d.u) svg.append(mk("circle", { cx: L + k * bw + bw / 2, cy: y(d.u), r: 2.6, fill: "#ffd36b" })); });
    c.append(svg); return c;
  }
  function split(title, data, names) {
    const c = el("section", "card glass bars"); c.append(el("h2", "", title));
    const tot = Object.values(data).reduce((a, b) => a + b, 0);
    for (const k of Object.keys(names)) {
      const v = data[k] || 0, it = el("div", "it"), hd = el("div", "hd"), tr = el("div", "tr"), i = el("i");
      hd.append(el("span", "", names[k]), el("b", "", `${nf(v)} · ${tot ? Math.round((v / tot) * 100) : 0} %`));
      i.style.width = (tot ? (v / tot) * 100 : 0) + "%"; tr.style.setProperty("--c", COL[k]); tr.append(i); it.append(hd, tr); c.append(it);
    }
    if (!tot) c.append(el("div", "note", "Zatím žádné hry."));
    return c;
  }
  function board(m, list) {
    const c = el("section", "card glass"); c.append(el("h2", "", "Top 10 · " + MODE[m]));
    if (!list.length) { c.append(el("div", "empty", "Zatím žádné rekordy.")); return c; }
    const ol = el("ol", "lb"); ol.style.setProperty("--c", COL[m]);
    for (const p of list) { const li = el("li"); li.append(el("span", "n", p.n), el("span", "d", nf(p.d) + " m")); ol.append(li); }
    c.append(ol); return c;
  }

  let busy = false;
  function render(s) {
    app.replaceChildren();
    const top = el("header", "top");
    const when = new Date(s.at).toLocaleString("cs-CZ", { day: "numeric", month: "numeric", hour: "2-digit", minute: "2-digit", second: "2-digit" });
    const rf = el("button", "btn"); rf.type = "button"; const sp = el("span", "spin", "↻"); rf.append(sp, " Obnovit");
    const out = el("button", "btn ghost", "Odhlásit"); out.type = "button";
    top.append(el("h1", "", "Deepr"), el("div", "sub", "Přehled · aktualizováno " + when), rf, out);
    rf.onclick = refresh; out.onclick = async () => { try { await call("POST", { action: "logout" }); } catch (e) {} login(); };

    const P = s.players, G = s.games, A = s.accounts, C = s.challenges;
    const g1 = el("div", "grid");
    g1.append(
      kpi("Různých hráčů", P.total, "celkem", [[P.today, "dnes"], [P.d7, "7 dní"], [P.d30, "30 dní"]]),
      kpi("Odehraných her", G.total, "celkem", [[G.today, "dnes"], [G.d7, "7 dní"], [G.d30, "30 dní"]]),
      kpi("Účtů", A.total, "celkem", [["+" + nf(A.today), "nové dnes"], ["+" + nf(A.d7), "7 dní"], ["+" + nf(A.d30), "30 dní"]]),
      kpi("Výzev", C.total, "vytvořeno", [[C.players, "zapojení hráči"], [C.d30, "výzev 30 dní"], [C.players30, "hráčů 30 dní"]]),
    );
    const g2 = el("div", "grid2");
    const eng = el("section", "card glass"); eng.append(el("h2", "", "Zapojení"));
    const duo = el("div", "duo");
    for (const [v, t] of [[NF1.format(s.perPlayer.total), "her na hráče (celkem)"], [NF1.format(s.perPlayer.d30), "her na hráče (30 dní)"], [pct(s.retention.rate), "návratnost další den"], [nf(s.retention.back), "návratů (30 dní)"]]) { const d = el("div"); d.append(el("b", "", v), el("span", "", t)); duo.append(d); }
    eng.append(duo, el("div", "note", "Návratnost = podíl hráčů, kteří hráli i následující den (dny za posledních 30 dní, bez dneška; odhad z HyperLogLog)."));
    g2.append(split("Hry podle režimu", s.byMode, MODE), split("Hry podle jazyka", s.byLang, LANG), eng);
    const g3 = el("div", "grid2"); g3.append(board("hl", s.best.hl), board("est", s.best.est));
    const foot = el("div", "note", "Hráči a hry se počítají od nasazení statistik (anonymní ID zařízení, bez osobních údajů). Účty a rekordy zahrnují i starší data.");
    app.append(top, g1, chart(s.days), g2, g3, foot);
  }
  async function refresh() {
    if (busy) return; busy = true; const b = app.querySelector(".top .btn"); if (b) { b.disabled = true; b.classList.add("busy"); }
    try { render(await call("GET")); }
    catch (e) { if (e.status === 401) login(); else if (b) { b.disabled = false; b.classList.remove("busy"); alert(ERR[e.code] || "Chyba (" + e.code + ")."); } }
    finally { busy = false; }
  }
  // první načtení: platná cookie → rovnou přehled, jinak přihlášení
  call("GET").then(render, (e) => login(e.code === "admin.off" ? ERR["admin.off"] : ""));
})();
