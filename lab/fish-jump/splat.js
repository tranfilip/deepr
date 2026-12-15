// Deepr lab – úlovek: 2D flek na „skle“ (canvas nad WebGL). Vodní rozplesknutí se zakřivenými cákanci, rozstřik
// kapek a kapky, které stékají dolů, nechávají tenkou mokrou stopu a nakonec zmizí.
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const rnd = (a, b) => a + Math.random() * (b - a);
const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3);
const easeOutBack = (t) => { const c = 1.9; return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2); };

const mkCanvas = (w, h) => { const c = document.createElement("canvas"); c.width = Math.max(1, Math.ceil(w)); c.height = Math.max(1, Math.ceil(h)); return c; };
const free = (c) => { if (c) c.width = c.height = 1; };

// ---- kapka na skle: předkreslený sprite (světlá čočka: jasný lem, odlesk, kaustika dole, jen jemný stín) ----
const DS = 96, DR = 40;
function dropSprite() {
  const c = mkCanvas(DS, DS), g = c.getContext("2d"), m = DS / 2;
  let gr = g.createRadialGradient(m + 2, m + 4, DR * 0.7, m + 2, m + 4, DR + 5);
  gr.addColorStop(0, "rgba(0,0,0,0.12)"); gr.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = gr; g.beginPath(); g.arc(m + 2, m + 4, DR + 5, 0, 7); g.fill();
  // tělo: uvnitř zesvětlení pozadí, k okraji jasnější (lom světla v okraji kapky)
  gr = g.createRadialGradient(m - 5, m - 8, 2, m, m, DR);
  gr.addColorStop(0, "rgba(255,255,255,0.14)");
  gr.addColorStop(0.6, "rgba(225,240,255,0.10)");
  gr.addColorStop(0.85, "rgba(235,246,255,0.22)");
  gr.addColorStop(1, "rgba(250,253,255,0.45)");
  g.fillStyle = gr; g.beginPath(); g.arc(m, m, DR, 0, 7); g.fill();
  // kaustika: jasný srpek dole uvnitř
  gr = g.createLinearGradient(0, m, 0, m + DR);
  gr.addColorStop(0, "rgba(255,255,255,0)"); gr.addColorStop(1, "rgba(255,255,255,0.95)");
  g.lineCap = "round"; g.strokeStyle = gr; g.lineWidth = 5;
  g.beginPath(); g.arc(m, m, DR - 5, Math.PI * 0.15, Math.PI * 0.85); g.stroke();
  // odlesk vlevo nahoře + malý protiodlesk
  g.save(); g.translate(m - 12, m - 15); g.rotate(-0.7);
  gr = g.createRadialGradient(0, 0, 0, 0, 0, 12);
  gr.addColorStop(0, "rgba(255,255,255,1)"); gr.addColorStop(0.5, "rgba(255,255,255,0.75)"); gr.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = gr; g.scale(1, 0.6); g.beginPath(); g.arc(0, 0, 12, 0, 7); g.fill();
  g.restore();
  g.fillStyle = "rgba(255,255,255,0.7)"; g.beginPath(); g.arc(m + 13, m + 14, 2.6, 0, 7); g.fill();
  return c;
}

// ---- vodní rozplesknutí: počítá se jednou z textury (pixelově, mimo animaci) ---------------------------
// Tvar: obrys ryby rozkolébaný, hodně rozmazaný a rozvlněný šumem (drží se ho jen vzdáleně), rozmáznutí dolů,
// krátké zakřivené cákance do stran zakončené kapkou a louže kolem. Vzhled: světlá lesklá voda –
// zesvětlení pozadí, jasný meniskus na okraji, bílé odlesky a kaustiky z „výšky“ vodního filmu. Nic tmavého.
function valueNoise(seed) {
  const h = (x, y) => { let n = (x * 374761393 + y * 668265263 + seed * 982451653) | 0; n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967295; };
  return (x, y) => {
    const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
    const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
    const a = h(xi, yi), b = h(xi + 1, yi), c = h(xi, yi + 1), d = h(xi + 1, yi + 1);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  };
}
function boxBlur(src, w, h, r, passes = 2) {
  if (r < 1) return new Float32Array(src);
  const t = new Float32Array(w * h), o = new Float32Array(src), k = 1 / (2 * r + 1);
  for (let pass = 0; pass < passes; pass++) {
    for (let y = 0; y < h; y++) {
      const row = y * w; let s = 0;
      for (let x = -r; x <= r; x++) s += o[row + clamp(x, 0, w - 1)];
      for (let x = 0; x < w; x++) { t[row + x] = s * k; s += o[row + Math.min(x + r + 1, w - 1)] - o[row + Math.max(x - r, 0)]; }
    }
    for (let x = 0; x < w; x++) {
      let s = 0;
      for (let y = -r; y <= r; y++) s += t[clamp(y, 0, h - 1) * w + x];
      for (let y = 0; y < h; y++) { o[y * w + x] = s * k; s += t[Math.min(y + r + 1, h - 1) * w + x] - t[Math.max(y - r, 0) * w + x]; }
    }
  }
  return o;
}
function makeWet(image, fish, seed, mirror) {
  const IW = 640, IH = Math.round(IW * image.naturalHeight / image.naturalWidth);
  const ox = Math.round(IW * 0.42), oy = Math.round(IW * 0.34);
  const SW = IW + 2 * ox, SH = IH + 2 * oy + Math.round(IW * 0.06), n = SW * SH;
  const c = mkCanvas(SW, SH), g = c.getContext("2d", { willReadFrequently: true });
  if (fish.facing * mirror < 0) { g.translate(ox * 2 + IW, 0); g.scale(-1, 1); }
  g.drawImage(image, ox, oy, IW, IH);
  g.setTransform(1, 0, 0, 1, 0, 0);
  const src = g.getImageData(0, 0, SW, SH).data;
  const A = new Float32Array(n);
  for (let i = 0; i < n; i++) A[i] = src[i * 4 + 3] / 255;
  const noise = valueNoise(seed);
  const rand = (() => { let s = seed * 9301 + 49297; return () => ((s = (s * 9301 + 49297) % 233280) / 233280); })();
  // 1) obrys rozkolébaný (posun pixelů nízkofrekvenčním šumem), rozmáznutý dolů a hodně rozmazaný
  //    → jen vzdáleně připomíná rybu, působí jako rozteklá voda
  const warp = IW * 0.09, wf = 0.0042;
  const Aw = new Float32Array(n);
  for (let y = 0; y < SH; y++) for (let x = 0; x < SW; x++) {
    const sx = Math.round(x + (noise(x * wf + 300, y * wf) - 0.5) * 2 * warp);
    const sy = Math.round(y + (noise(x * wf, y * wf + 700) - 0.5) * 2 * warp * 0.8);
    if (sx >= 0 && sy >= 0 && sx < SW && sy < SH) Aw[y * SW + x] = A[sy * SW + sx];
  }
  const Sm = new Float32Array(n);
  for (const [dy, wgt] of [[0, 1], [0.025, 0.85], [0.055, 0.65], [0.09, 0.4]]) {
    const off = Math.round(dy * IW) * SW;
    for (let i = 0; i < n - off; i++) if (Aw[i] * wgt > Sm[i + off]) Sm[i + off] = Aw[i] * wgt;
  }
  const F = boxBlur(Sm, SW, SH, Math.round(IW * 0.075));
  // 2) cákance a louže kolem obrysu
  const cx = ox + IW / 2, cy = oy + IH / 2, rays = [];
  const stamp = (px, py, R, fn) => {
    for (let yy = Math.max(0, Math.floor(py - R)); yy < Math.min(SH, Math.ceil(py + R)); yy++)
      for (let xx = Math.max(0, Math.floor(px - R)); xx < Math.min(SW, Math.ceil(px + R)); xx++) {
        const v = fn(xx - px, yy - py), i = yy * SW + xx;
        if (v > F[i]) F[i] = v;
      }
  };
  // kde paprsek z těžiště opouští mokrou plochu (rozmazaný obrys, bez šumu) – odtud vyráží cákance a louže
  const F0 = new Float32Array(F);
  const edgeAt = (ang) => {
    const ca = Math.cos(ang), sa = Math.sin(ang);
    let r = 0;
    for (let d = 0; d < SW; d += 2) {
      const x = Math.round(cx + ca * d), y = Math.round(cy + sa * d);
      if (x < 0 || y < 0 || x >= SW || y >= SH) break;
      if (F0[y * SW + x] > 0.3) r = d;
    }
    return [cx + ca * r, cy + sa * r];
  };
  // cákance: krátké, mírně zakřivené, různě dlouhé, na konci kapka (ne rovné „praskliny“)
  const NR = 26;
  for (let k = 0; k < NR; k++) {
    const ang = (k / NR) * Math.PI * 2 + (rand() - 0.5) * 0.4;
    const [ex, ey] = edgeAt(ang);
    const ca = Math.cos(ang), sa = Math.sin(ang);
    const side = Math.abs(ca);                                  // do stran delší než nahoru/dolů
    const len = IW * (0.008 + Math.pow(rand(), 1.6) * 0.07) * (0.55 + 0.65 * side);
    const wid = IW * (0.0035 + rand() * 0.0045);
    const bend = (rand() - 0.5) * 0.9 * len;                    // prohnutí do strany
    // v poli jen kořen: okraj skvrny se do cákance plynule vytáhne
    const c0 = IW * 0.012, c1 = IW * 0.03;
    stamp(ex + ca * (c1 - c0) / 2, ey + sa * (c1 - c0) / 2, (c1 + c0) / 2 + wid * 8, (dx, dy) => {
      const u = dx * ca + dy * sa + (c1 + c0) / 2, v = -dx * sa + dy * ca;
      if (u < 0 || u > c1 + c0) return 0;
      const w = wid * (3.2 - 2 * u / (c1 + c0));
      return Math.exp(-(v * v) / (w * w)) * 1.02;
    });
    const bx = ex + ca * c1 * 0.55, by = ey + sa * c1 * 0.55, L = c1 * 0.45 + len;
    rays.push({
      bx, by, x: bx + ca * L, y: by + sa * L,
      qx: bx + ca * L * 0.5 - sa * bend, qy: by + sa * L * 0.5 + ca * bend,   // kontrolní bod křivky
      w: wid, r: wid * (0.85 + rand() * 0.75),
    });
  }
  for (let k = 0; k < 9; k++) {                                 // louže a výběžky těsně za obrysem
    const ang = rand() * Math.PI * 2, [ex, ey] = edgeAt(ang), R = IW * (0.015 + rand() * 0.03);
    const ca = Math.cos(ang), sa = Math.sin(ang), px = ex + ca * R * 0.05, py = ey + sa * R * 0.05;
    // výběžek protažený podél okraje – splyne se skvrnou, žádné samostatné kolečko
    stamp(px, py, R * 3.2, (dx, dy) => { const u = dx * ca + dy * sa, v = -dx * sa + dy * ca; return Math.exp(-(u * u) / (R * R) - (v * v) / (4 * R * R)) * 0.95; });
  }
  // 3) lehké rozmazání (hladké hrany kuželů a louží), práh s šumem → nepravidelný okraj; výška filmu pro světlo
  F.set(boxBlur(F, SW, SH, 3));
  const wet = new Float32Array(n), hgt = new Float32Array(n);
  for (let y = 0; y < SH; y++) for (let x = 0; x < SW; x++) {
    const i = y * SW + x;
    const f = F[i] + (noise(x * 0.008, y * 0.008) - 0.5) * 0.42 + (noise(x * 0.03 + 50, y * 0.03) - 0.5) * 0.14;
    wet[i] = smooth(0.25, 0.33, f);
    // výška vodního filmu: úzký meniskus na okraji + jemné zvlnění uvnitř (drobné odlesky)
    hgt[i] = smooth(0.27, 0.37, f) * (0.92 + 0.16 * noise(x * 0.03 + 120, y * 0.03));
  }
  const H = boxBlur(hgt, SW, SH, 1, 1);
  // 4) světlo: zleva shora, pozorovatel kolmo na sklo
  const L = [-0.42, -0.62, 0.66], hn = Math.hypot(L[0], L[1], L[2] + 1);
  const Hx = L[0] / hn, Hy = L[1] / hn, Hz = (L[2] + 1) / hn;
  const img = g.createImageData(SW, SH), d = img.data;
  for (let y = 1; y < SH - 1; y++) for (let x = 1; x < SW - 1; x++) {
    const i = y * SW + x, m = wet[i];
    if (m < 0.004) continue;
    const gx = (H[i + 1] - H[i - 1]) * 9, gy = (H[i + SW] - H[i - SW]) * 9;
    const nl = 1 / Math.sqrt(gx * gx + gy * gy + 1), nx = -gx * nl, ny = -gy * nl, nz = nl;
    const gm = Math.min(1, Math.hypot(gx, gy));
    const nh = Math.max(0, nx * Hx + ny * Hy + nz * Hz);
    const facing = nx * L[0] + ny * L[1];
    const a = m * (0.075                                          // zesvětlení pozadí pod vodou
      + gm * (0.07 + 0.65 * Math.pow(Math.max(0, facing), 1.5) + 0.16 * Math.max(0, -facing))  // meniskus: ke světlu jasný, jinde slabší
      + 1.1 * Math.pow(nh, 80) + 0.05 * Math.pow(nh, 10));        // odlesky
    const o = i * 4;
    d[o] = 238; d[o + 1] = 247; d[o + 2] = 255; d[o + 3] = clamp(a) * 255;
  }
  const out = mkCanvas(SW, SH);
  out.getContext("2d").putImageData(img, 0, 0);
  // odlesky na okraji natočeném ke světlu (kreslí se za běhu jako ostré bílé čárky)
  const cand = [];
  for (let y = 2; y < SH - 2; y += 2) for (let x = 2; x < SW - 2; x++) {
    const i = y * SW + x;
    if (wet[i] < 0.35 || wet[i] > 0.65) continue;
    const gx = wet[i + 1] - wet[i - 1], gy = wet[i + SW] - wet[i - SW], gl = Math.hypot(gx, gy);
    if (gl < 0.02) continue;
    const nx = -gx / gl, ny = -gy / gl;                          // normála ven ze skvrny
    if (nx * L[0] + ny * L[1] > 0.6) cand.push([x, y, nx, ny]);
  }
  const glints = [];
  for (let tries = 0; tries < 400 && cand.length && glints.length < 28; tries++) {
    const [x, y, nx, ny] = cand[Math.floor(rand() * cand.length)];
    if (glints.some((q) => Math.hypot(q.x - x, q.y - y) < IW * 0.05)) continue;
    glints.push({ x: x - nx * IW * 0.007, y: y - ny * IW * 0.007, tx: -ny, ty: nx, l: IW * (0.012 + rand() * 0.025) });
  }
  // spodní okraj skvrny (odtud stékají kapky)
  const bottom = [];
  for (let x = 4; x < SW - 4; x += 4) for (let y = SH - 2; y > 0; y--) if (wet[y * SW + x] > 0.5) { bottom.push([x, y]); break; }
  free(c);
  return { wet: out, IW, IH, SW, SH, ox, oy, bottom, rays, glints };
}

export function createSplat(canvas, tune) {
  const ctx = canvas.getContext("2d");
  const drop = dropSprite();
  let W = 1, H = 1, dpr = 1, wetBy = {}, src = null;
  let trail = null, tctx = null;
  let S = null;  // stav aktuálního fleku

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, tune.maxDpr);
    W = canvas.clientWidth; H = canvas.clientHeight;
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
  }
  resize();

  function addDrop(x, y, r, extra) {
    S.drops.push({ x, y, r, vy: 0, hold: rnd(0, 0.35), born: S.t, seed: rnd(0, 100), ...extra });
  }

  return {
    resize() { resize(); free(trail); trail = tctx = null; if (S) this.arm(); },
    // úklid po animaci: uvolnit velká plátna (stopy), sprity fleku zůstávají pro další průběh
    release() { this.clear(); free(trail); trail = tctx = null; },
    // mokrá skvrna pro rybu letící zleva (1) a zprava (-1, zrcadlově) se počítají z textury pixelově
    // (stovky ms na telefonu): nejdřív jen ta, kterou potřebuje první průběh, druhá až v klidu po animaci
    prepare(image, fish) { src = { image, fish }; wetBy = {}; },
    ensure(mirror) { const m = mirror > 0 ? 1 : -1; if (!wetBy[m]) wetBy[m] = makeWet(src.image, src.fish, m > 0 ? 7 : 23, m); },
    // plátno na stopy po kapkách připravit předem (ne až v okamžiku nárazu)
    arm() {
      if (trail && trail.width === Math.round(W * dpr) && trail.height === Math.round(H * dpr)) return;
      free(trail);
      trail = mkCanvas(W * dpr, H * dpr); tctx = trail.getContext("2d");
      tctx.setTransform(dpr, 0, 0, dpr, 0, 0); tctx.lineCap = "butt";
    },
    ready(mirror) { return !!wetBy[mirror > 0 ? 1 : -1]; },

    // náraz: x, y = střed ryby (CSS px), fw = délka ryby na obrazovce, ang = natočení, mirror = ±1
    hit({ x, y, fw, ang, mirror, rarity, extra = [] }) {
      this.clear();
      this.ensure(mirror);
      const P = wetBy[mirror > 0 ? 1 : -1];
      const k = clamp(fw / 700, 0.45, 1.7), sc = rarity.splat, sp = fw / P.IW;
      this.arm();
      const cs = Math.cos(ang), sn = Math.sin(ang), fx = P.ox + P.IW / 2, fy = P.oy + P.IH / 2;
      const toScreen = (px, py) => { const lx = (px - fx) * sp, ly = (py - fy) * sp; return [x + lx * cs - ly * sn, y + lx * sn + ly * cs]; };
      S = { t: 0, rt: 0, x, y, fw, ang, k, sc, P, sp, rarity, drops: [], fly: [], rays: [], glints: [] };
      // rozstřik: kapky různých velikostí letí od těla ven (hodně malých, málo velkých)
      S.glints = P.glints.map((q) => {
        const [gx, gy] = toScreen(q.x, q.y);
        return { x: gx, y: gy, dx: (q.tx * cs - q.ty * sn) * q.l * sp / 2, dy: (q.tx * sn + q.ty * cs) * q.l * sp / 2 };
      });
      S.rays = P.rays.map((ray) => {                                      // cákance v obrazovce
        const [bx, by] = toScreen(ray.bx, ray.by), [tx, ty] = toScreen(ray.x, ray.y), [qx, qy] = toScreen(ray.qx, ray.qy);
        return { bx, by, tx, ty, qx, qy, w: ray.w * sp, r: ray.r * sp, d: rnd(0, 0.03) };
      });
      for (const ray of S.rays) {                                       // za konci cákanců odlétají kapky
        const n = (Math.random() < 0.45 ? 1 : 0) + (sc > 1.1 && Math.random() < 0.5 ? 1 : 0);
        const dx = ray.tx - ray.qx, dy = ray.ty - ray.qy, l = Math.hypot(dx, dy) || 1;
        for (let i = 0; i < n; i++) {
          const ext = (0.04 + 0.07 * i + rnd(0, 0.05)) * fw * 0.5 * sc;
          S.fly.push({ sx: ray.bx, sy: ray.by, tx: ray.tx + dx / l * ext, ty: ray.ty + dy / l * ext, r: Math.max(1, ray.r * rnd(0.5, 1) * (1 - i * 0.3)), t0: rnd(0.01, 0.04), dur: rnd(0.07, 0.14) });
        }
      }
      for (let i = 0; i < rarity.drops * 1.3; i++) {                  // všude kolem, víc do stran
        const a = rnd(0, Math.PI * 2), u = Math.random();
        const dist = rnd(0.5, 1.25) * sc;
        const ex = Math.cos(a) * fw * 0.55 * dist, ey = Math.sin(a) * fw * 0.3 * dist;
        const tx = x + ex * cs - ey * sn, ty = y + ex * sn + ey * cs;
        if (tx < -40 || ty < -40 || tx > W + 40 || ty > H + 40) continue;   // mimo obrazovku nemá smysl
        S.fly.push({ sx: x + (tx - x) * 0.35, sy: y + (ty - y) * 0.35, tx, ty, r: (0.8 + 6.5 * u * u * u) * k, t0: rnd(0, 0.05), dur: rnd(0.07, 0.17) });
      }
      // kapky na mokré ploše; větší podél spodního okraje (odtud se stéká, postupně až do konce)
      for (let i = 0; i < rarity.drops * 0.5; i++) {
        const [dx, dy] = toScreen(P.ox + rnd(0.05, 0.95) * P.IW, P.oy + rnd(0.15, 0.9) * P.IH);
        const u = Math.random();
        addDrop(dx, dy, (1 + 4.5 * u * u * u) * k, { hold: rnd(0, 2.2) });
      }
      const bt = P.bottom.filter(([bx]) => bx > P.ox && bx < P.ox + P.IW);
      for (let i = 0; i < rarity.drops * 0.55; i++) {
        const [bx, by] = bt[(Math.random() * bt.length) | 0];
        const [dx, dy] = toScreen(bx, by - rnd(2, 8));
        addDrop(dx, dy, rnd(2.6, 5.8) * k, { hold: rnd(0.0, 2.4) });
      }
      for (const e of extra) addDrop(e.x, e.y, clamp(e.r, 1.5 * k, 6 * k), { pop: 0 });
    },

    // vrací true, dokud je co kreslit
    // dt = čas fleku (při zamrznutí nárazu zpomalený), real = skutečný čas (záblesk se nezpomaluje)
    update(dt, real = dt) {
      if (!S) return false;
      S.t += dt; S.rt += real;
      const t = S.t, k = S.k;
      for (let i = S.fly.length - 1; i >= 0; i--) {
        const f = S.fly[i];
        if (t >= f.t0 + f.dur) { addDrop(f.tx, f.ty, f.r, { pop: t }); S.fly.splice(i, 1); }
      }
      // stékání: velké kapky se rozjedou (trhaně), cestou ztrácejí vodu do stopy a sbírají menší kapky
      const rRun = 3.0 * k;
      if (t > tune.dripStart) {
        tctx.globalCompositeOperation = "destination-out";
        tctx.fillStyle = `rgba(0,0,0,${1 - Math.exp(-dt / 2.2)})`;
        tctx.fillRect(0, 0, W, H);
        tctx.globalCompositeOperation = "source-over";
      }
      const D = S.drops;
      let dead = false;
      for (const p of D) {
        if (p.dead || t < tune.dripStart || p.r < rRun) { p.vy *= 0.8; continue; }
        if (p.hold > 0) { p.hold -= dt; p.vy *= 0.85; continue; }
        const vT = (18 + (p.r - rRun) * 45 / k) * k;
        p.vy += (vT - p.vy) * Math.min(1, dt * 5);
        const ox = p.x, oy = p.y;
        p.y += p.vy * dt;
        p.x += Math.sin(p.y * 0.04 / k + p.seed) * p.vy * dt * 0.12;
        p.r = Math.max(rRun * 0.8, p.r - p.vy * dt * 0.006);
        tctx.strokeStyle = "rgba(230,243,255,0.14)"; tctx.lineWidth = p.r * 0.5;
        tctx.beginPath(); tctx.moveTo(ox, oy - p.r * 0.3); tctx.lineTo(p.x, p.y - p.r * 0.3); tctx.stroke();
        tctx.strokeStyle = "rgba(255,255,255,0.22)"; tctx.lineWidth = Math.max(0.6, p.r * 0.13);
        tctx.beginPath(); tctx.moveTo(ox + p.r * 0.35, oy); tctx.lineTo(p.x + p.r * 0.35, p.y); tctx.stroke();
        if (Math.random() < dt * 1.5) { p.hold = rnd(0.04, 0.2); p.vy *= 0.3; }
        for (const q of D) {
          if (q === p || q.dead) continue;
          const dx = q.x - p.x, dy = q.y - p.y;
          if (dx * dx + dy * dy < (p.r + q.r) * (p.r + q.r) * 0.55) { p.r = Math.hypot(p.r, q.r); q.dead = dead = true; }
        }
        if (p.y > H + 20) p.dead = dead = true;
      }
      if (dead) S.drops = D.filter((p) => !p.dead);
      return t < tune.fade[1];
    },

    draw() {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      if (!S) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const t = S.t, k = S.k, P = S.P;
      const G = 1 - smooth(tune.fade[0], tune.fade[1], t);
      // záblesk nárazu: krátce celá obrazovka, pak dozní světlo v místě nárazu
      if (S.rt < tune.flashTime) {
        ctx.fillStyle = `rgba(245,250,255,${(0.6 * Math.pow(1 - S.rt / tune.flashTime, 1.5)).toFixed(3)})`;
        ctx.fillRect(0, 0, W, H);
      }
      if (t < 0.25) {
        const a = 0.14 * (1 - t / 0.25) * S.sc;
        const gr = ctx.createRadialGradient(S.x, S.y, 0, S.x, S.y, S.fw * 0.6);
        gr.addColorStop(0, `rgba(235,245,255,${a})`); gr.addColorStop(1, "rgba(235,245,255,0)");
        ctx.fillStyle = gr; ctx.fillRect(0, 0, W, H);
      }
      // vodní skvrna: vystříkne do stran s mírným překmitem
      const grow = easeOutBack(clamp(t / 0.12));
      const sc = 0.55 + 0.45 * grow;
      if (G > 0.003) {
        ctx.save();
        ctx.globalAlpha = G * clamp(t / 0.03 + 0.5);
        ctx.translate(S.x, S.y); ctx.rotate(S.ang); ctx.scale(S.sp * sc, S.sp * sc);
        ctx.drawImage(P.wet, -(P.ox + P.IW / 2), -(P.oy + P.IH / 2));
        ctx.restore();
        // ostré odlesky na okraji vody (objeví se, až se skvrna rozlije)
        ctx.globalAlpha = G * smooth(0.06, 0.16, t);
        ctx.strokeStyle = "rgba(255,255,255,0.8)"; ctx.lineCap = "round"; ctx.lineWidth = Math.max(1, 1.6 * k);
        ctx.beginPath();
        for (const q of S.glints) {
          const qx = S.x + (q.x - S.x) * sc, qy = S.y + (q.y - S.y) * sc;
          ctx.moveTo(qx - q.dx, qy - q.dy); ctx.lineTo(qx + q.dx, qy + q.dy);
        }
        ctx.stroke();
        // cákance: zakřivená kapající stopa (u kořene širší, ke konci krček), na konci kapka; lesk na straně ke světlu
        ctx.globalAlpha = G;
        const s2 = DS / DR / 2, NS = 9;
        for (const ray of S.rays) {
          const e = easeOutCubic(clamp((t - ray.d) / 0.12));
          if (e <= 0) continue;
          const B = (u, o) => {                                         // bod křivky v e·u, posunutý o o kolmo
            const v = u * e, m = 1 - v;
            const x = m * m * ray.bx + 2 * m * v * ray.qx + v * v * ray.tx, y = m * m * ray.by + 2 * m * v * ray.qy + v * v * ray.ty;
            let dx = 2 * m * (ray.qx - ray.bx) + 2 * v * (ray.tx - ray.qx), dy = 2 * m * (ray.qy - ray.by) + 2 * v * (ray.ty - ray.qy);
            const l = Math.hypot(dx, dy) || 1; dx /= l; dy /= l;
            return [x - dy * o, y + dx * o, dx, dy];
          };
          const wAt = (u) => ray.w * (1.3 - 0.95 * Math.pow(u, 0.7)) * (0.6 + 0.4 * e);   // ke kapce se zúží do krčku
          const [ex, ey] = B(1, 0);
          const gr = ctx.createLinearGradient(ray.bx, ray.by, ex, ey);
          gr.addColorStop(0, "rgba(238,247,255,0.08)"); gr.addColorStop(0.35, "rgba(238,247,255,0.2)"); gr.addColorStop(1, "rgba(245,250,255,0.38)");
          ctx.fillStyle = gr;
          ctx.beginPath();
          for (let i = 0; i <= NS; i++) { const u = i / NS, [x, y] = B(u, wAt(u)); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }
          for (let i = NS; i >= 0; i--) { const u = i / NS, [x, y] = B(u, -wAt(u)); ctx.lineTo(x, y); }
          ctx.closePath(); ctx.fill();
          // lesk: tenká bílá linka podél strany natočené ke světlu (vlevo nahoře)
          const [, , tdx, tdy] = B(0.5, 0);
          const sd = -tdy * -0.55 + tdx * -0.83 > 0 ? 1 : -1;
          ctx.strokeStyle = "rgba(255,255,255,0.5)";
          ctx.lineWidth = Math.max(0.7, ray.w * 0.3);
          ctx.beginPath();
          for (let i = 1; i <= NS - 2; i++) { const u = i / NS, [x, y] = B(u, sd * wAt(u) * 0.5); i > 1 ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }
          ctx.stroke();
          // kapka na konci: naroste, jak se cákanec dotáhne
          const rr = ray.r * (0.4 + 0.6 * smooth(0.4, 1, e));
          ctx.drawImage(drop, ex - rr * s2, ey - rr * s2, 2 * rr * s2, 2 * rr * s2);
        }
        ctx.globalAlpha = 1;
      }
      // mokré stopy po stékání
      ctx.globalAlpha = G;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.drawImage(trail, 0, 0);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      // letící cákance: kapka protažená ve směru letu (rozmazání pohybem)
      const s = DS / DR / 2;
      for (const f of S.fly) {
        const u = clamp((t - f.t0) / f.dur);
        if (u <= 0) continue;
        const e = easeOutCubic(u), v = 3 * Math.pow(1 - u, 2);  // rychlost (0–3) podle easingu
        const len = 1 + Math.min(v * 1.4, 3.2);
        ctx.save();
        ctx.globalAlpha = G * 0.9;
        ctx.translate(f.sx + (f.tx - f.sx) * e, f.sy + (f.ty - f.sy) * e);
        ctx.rotate(Math.atan2(f.ty - f.sy, f.tx - f.sx));
        ctx.drawImage(drop, -f.r * s * (2 * len - 1), -f.r * s * 0.8, 2 * f.r * s * len, 1.6 * f.r * s);
        ctx.restore();
      }
      // kapky
      const shrink = 1 - 0.35 * smooth(tune.fade[0], tune.fade[1], t);
      for (const p of S.drops) {
        const pop = p.pop != null ? 1 + 0.35 * Math.exp(-(t - p.pop) * 18) * Math.cos((t - p.pop) * 40) : 1;
        const st = Math.min(p.vy / (260 * k), 0.45);
        const r = p.r * shrink * pop, rx = r * (1 - st * 0.25), ry = r * (1 + st);
        ctx.globalAlpha = G * clamp((t - p.born) / 0.05 + 0.3);
        ctx.drawImage(drop, p.x - rx * s, p.y - ry * s - st * r * 0.6, 2 * rx * s, 2 * ry * s);
      }
      ctx.globalAlpha = 1;
    },

    clear() {
      S = null;
      if (tctx) { tctx.clearRect(0, 0, W, H); }
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    },
  };
}
