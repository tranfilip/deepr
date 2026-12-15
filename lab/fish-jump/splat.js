// Deepr lab – úlovek: 2D flek na „skle“ (canvas nad WebGL). Otisk ryby, mokrá skvrna s cákanci a kapky,
// které po chvíli stékají dolů, nechávají mokrou stopu a nakonec zmizí.
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const rnd = (a, b) => a + Math.random() * (b - a);
const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3);
const easeOutBack = (t) => { const c = 1.9; return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2); };

const mkCanvas = (w, h) => { const c = document.createElement("canvas"); c.width = Math.max(1, Math.ceil(w)); c.height = Math.max(1, Math.ceil(h)); return c; };
const free = (c) => { if (c) c.width = c.height = 1; };

// ---- kapka na skle: předkreslený sprite (čočka – tmavší horní okraj, světlý dolní lem, odlesk) ----
const DS = 96, DR = 40;
function dropSprite() {
  const c = mkCanvas(DS, DS), g = c.getContext("2d"), m = DS / 2;
  // stín pod kapkou
  let gr = g.createRadialGradient(m + 3, m + 5, DR * 0.6, m + 3, m + 5, DR + 6);
  gr.addColorStop(0, "rgba(0,0,0,0.30)"); gr.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = gr; g.beginPath(); g.arc(m + 3, m + 5, DR + 6, 0, 7); g.fill();
  // tělo kapky
  gr = g.createRadialGradient(m - 6, m - 9, 2, m, m, DR);
  gr.addColorStop(0, "rgba(255,255,255,0.10)");
  gr.addColorStop(0.62, "rgba(150,180,200,0.10)");
  gr.addColorStop(0.9, "rgba(205,228,245,0.26)");
  gr.addColorStop(1, "rgba(235,246,255,0.50)");
  g.fillStyle = gr; g.beginPath(); g.arc(m, m, DR, 0, 7); g.fill();
  // tmavší horní okraj (lom tmavého okolí)
  g.lineCap = "round";
  g.strokeStyle = "rgba(0,8,16,0.35)"; g.lineWidth = 5;
  g.beginPath(); g.arc(m, m, DR - 4, Math.PI * 1.1, Math.PI * 1.9); g.stroke();
  // světlý lem dole (soustředěné světlo)
  gr = g.createLinearGradient(0, m, 0, m + DR);
  gr.addColorStop(0, "rgba(230,245,255,0)"); gr.addColorStop(1, "rgba(235,248,255,0.85)");
  g.strokeStyle = gr; g.lineWidth = 4.5;
  g.beginPath(); g.arc(m, m, DR - 4, Math.PI * 0.12, Math.PI * 0.88); g.stroke();
  // odlesk
  g.save(); g.translate(m - 13, m - 15); g.rotate(-0.7);
  gr = g.createRadialGradient(0, 0, 0, 0, 0, 11);
  gr.addColorStop(0, "rgba(255,255,255,0.95)"); gr.addColorStop(0.5, "rgba(255,255,255,0.6)"); gr.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = gr; g.scale(1, 0.62); g.beginPath(); g.arc(0, 0, 11, 0, 7); g.fill();
  g.restore();
  g.fillStyle = "rgba(255,255,255,0.55)"; g.beginPath(); g.arc(m + 12, m + 14, 2.4, 0, 7); g.fill();
  return c;
}

// ---- otisk ryby a mokrá skvrna: počítá se jednou z textury (pixelově, mimo animaci) ------------------
// Skvrna = vodní film ve tvaru ryby (rozšířený obrys + rozmáznutí dolů + pár výběžků cákanců, okraj
// rozvlněný šumem). Výška filmu → normála → světlo: světlý meniskus a odlesky na okraji, uvnitř skoro
// průhledné. Otisk = šupiny ryby (detail z jasu textury) nasvícené stejně, bledne dřív než skvrna.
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
const WET_RGB = [214, 234, 248];
function shade(h, w, hh, out, { slope, alphaBase, alphaEdge, spec, dark: darkK, tint, tintK, mask }) {
  // světlo zleva shora (y dolů), pozorovatel kolmo na sklo
  const L = [-0.42, -0.62, 0.66], Hn = Math.hypot(L[0], L[1], L[2] + 1);
  const Hx = L[0] / Hn, Hy = L[1] / Hn, Hz = (L[2] + 1) / Hn;
  const d = out.data;
  for (let y = 1; y < hh - 1; y++) for (let x = 1; x < w - 1; x++) {
    const i = y * w + x, m = mask ? mask[i] : 1;
    if (m < 0.004) continue;
    const gx = (h[i + 1] - h[i - 1]) * slope, gy = (h[i + w] - h[i - w]) * slope;
    const nl = 1 / Math.sqrt(gx * gx + gy * gy + 1), nx = -gx * nl, ny = -gy * nl, nz = nl;
    const g = Math.min(1, Math.hypot(gx, gy));                    // strmost = okraj filmu
    const sp = Math.pow(Math.max(0, nx * Hx + ny * Hy + nz * Hz), 70) * spec;
    const lit = Math.max(0, nx * L[0] + ny * L[1]);              // světlá strana okraje
    const dark = Math.max(0, -(nx * L[0] + ny * L[1]));          // odvrácená strana okraje
    let a = m * (alphaBase + alphaEdge * g * (0.15 + 1.2 * lit) + sp);
    const dk = m * dark * g * darkK;                               // tmavý proužek na odvrácené straně
    const tr = tint ? tintK : 0, o = i * 4;
    const br = clamp(a + dk) || 1e-6, wa = a / br;              // míchání světlé a tmavé složky
    d[o] = (WET_RGB[0] * (1 - tr) + (tint ? tint[o] : 0) * tr) * wa;
    d[o + 1] = (WET_RGB[1] * (1 - tr) + (tint ? tint[o + 1] : 0) * tr) * wa;
    d[o + 2] = (WET_RGB[2] * (1 - tr) + (tint ? tint[o + 2] : 0) * tr) * wa;
    d[o + 3] = clamp(a + dk) * 255;
  }
}
function makeWet(image, fish, seed, mirror) {
  const IW = 760, IH = Math.round(IW * image.naturalHeight / image.naturalWidth);
  const ox = Math.round(IW * 0.22), oy = Math.round(IW * 0.16);
  const SW = IW + 2 * ox, SH = IH + 2 * oy + Math.round(IW * 0.06), n = SW * SH;
  const c = mkCanvas(SW, SH), g = c.getContext("2d", { willReadFrequently: true });
  if (fish.facing * mirror < 0) { g.translate(ox * 2 + IW, 0); g.scale(-1, 1); }
  g.drawImage(image, ox, oy, IW, IH);
  g.setTransform(1, 0, 0, 1, 0, 0);
  const src = g.getImageData(0, 0, SW, SH).data;
  const A = new Float32Array(n), LA = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const a = src[i * 4 + 3] / 255;
    A[i] = a; LA[i] = a * (0.2126 * src[i * 4] + 0.7152 * src[i * 4 + 1] + 0.0722 * src[i * 4 + 2]) / 255;
  }
  const noise = valueNoise(seed);
  // vodní film: obrys rozmáznutý dolů + výběžky cákanců
  const F = new Float32Array(n);
  const shifts = [[0, 1], [0.012, 0.9], [0.026, 0.75], [0.045, 0.55], [0.065, 0.35]];
  for (const [dy, wgt] of shifts) {
    const off = Math.round(dy * IW) * SW;
    for (let i = 0; i < n - off; i++) F[i + off] = Math.max(F[i + off], A[i] * wgt);
  }
  const rand = (() => { let s = seed * 9301 + 49297; return () => ((s = (s * 9301 + 49297) % 233280) / 233280); })();
  const cx = ox + IW / 2, cy = oy + IH / 2, lobes = [];
  for (let k = 0; k < 13; k++) {
    // výběžek začíná na obrysu ryby a míří od jejího středu
    let px = 0, py = 0;
    for (let tries = 0; tries < 40; tries++) {
      px = ox + Math.round(rand() * IW); py = oy + Math.round(rand() * IH);
      const i = py * SW + px;
      if (A[i] > 0.5 && (A[i - 6] < 0.5 || A[i + 6] < 0.5 || A[i - 6 * SW] < 0.5 || A[i + 6 * SW] < 0.5)) break;
    }
    const ang = Math.atan2((py - cy) * 2.2, px - cx) + (rand() - 0.5) * 0.5;
    const len = IW * (0.04 + rand() * 0.1), wid = IW * (0.008 + rand() * 0.014);
    lobes.push({ x: px + Math.cos(ang) * len, y: py + Math.sin(ang) * len, ang, len });
    const ca = Math.cos(ang), sa = Math.sin(ang), R = Math.ceil(len + wid * 3);
    for (let yy = Math.max(0, Math.floor(py - R)); yy < Math.min(SH, py + R); yy++) for (let xx = Math.max(0, Math.floor(px - R)); xx < Math.min(SW, px + R); xx++) {
      const dx = xx - px, dy = yy - py, u = dx * ca + dy * sa, v = -dx * sa + dy * ca;
      if (u < 0 || u > len) continue;
      const wv = wid * (1 - 0.65 * u / len) * (1 + 0.6 * Math.exp(-Math.pow((u - len) / (wid * 1.2), 2)));  // zúžení a kapka na konci
      const val = Math.exp(-(v * v) / (wv * wv));
      const i = yy * SW + xx;
      if (val > F[i]) F[i] = val;
    }
  }
  const Fb = boxBlur(F, SW, SH, Math.round(IW * 0.014));
  const wet = new Float32Array(n), hW = new Float32Array(n);
  const ns = 0.045;
  for (let y = 0; y < SH; y++) for (let x = 0; x < SW; x++) {
    const i = y * SW + x;
    const nz = (noise(x * ns, y * ns) - 0.5) * 0.22 + (noise(x * ns * 3.1 + 50, y * ns * 3.1) - 0.5) * 0.1;
    const f = Fb[i] + nz;
    wet[i] = smooth(0.3, 0.34, f);
    // výška filmu: strmý meniskus na okraji, uvnitř mírně zvlněná vrstva
    hW[i] = smooth(0.3, 0.46, f) * (0.96 + 0.08 * noise(x * 0.02 + 90, y * 0.02));
  }
  const hWb = boxBlur(hW, SW, SH, 2, 1);
  const wetImg = g.createImageData(SW, SH);
  shade(hWb, SW, SH, wetImg, { slope: 22, alphaBase: 0.03, alphaEdge: 0.3, spec: 0.95, dark: 0.16, mask: wet });
  const wetC = mkCanvas(SW, SH); wetC.getContext("2d").putImageData(wetImg, 0, 0);
  // otisk: detail jasu (šupiny) jako drobný reliéf filmu
  const bA = boxBlur(A, SW, SH, 5), bLA = boxBlur(LA, SW, SH, 5);
  const hP = new Float32Array(n), mP = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const a = A[i];
    if (a < 0.01) continue;
    const L0 = LA[i] / a, Lb = bLA[i] / Math.max(bA[i], 1e-3);
    // otisk není dokonalé razítko: místy setřený (šum), u okraje slabší
    const y = (i / SW) | 0, x = i - y * SW;
    const patch = 0.2 + 0.8 * smooth(0.3, 0.7, noise(x * 0.012 + 300, y * 0.012));
    hP[i] = clamp((L0 - Lb) * 3, -1, 1) * a;
    mP[i] = a * patch;
  }
  const printImg = g.createImageData(SW, SH);
  shade(boxBlur(hP, SW, SH, 1, 1), SW, SH, printImg, { slope: 3.2, alphaBase: 0.012, alphaEdge: 0.16, spec: 0.75, dark: 0.08, mask: mP, tint: src, tintK: 0.35 });
  const printC = mkCanvas(SW, SH); printC.getContext("2d").putImageData(printImg, 0, 0);
  // spodní okraj skvrny (odtud stékají kapky)
  const bottom = [];
  for (let x = 4; x < SW - 4; x += 4) for (let y = SH - 2; y > 0; y--) if (wet[y * SW + x] > 0.5) { bottom.push([x, y]); break; }
  free(c);
  return { wet: wetC, print: printC, IW, IH, SW, SH, ox, oy, bottom, lobes };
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
    // skvrna a otisk pro rybu letící zleva (1) a zprava (-1, zrcadlově) se počítají z textury pixelově
    // (stovky ms na telefonu): nejdřív jen ta, kterou potřebuje první průběh, druhá až v klidu po animaci
    prepare(image, fish) { src = { image, fish }; wetBy = {}; },
    ensure(mirror) { const m = mirror > 0 ? 1 : -1; if (!wetBy[m]) wetBy[m] = makeWet(src.image, src.fish, m > 0 ? 7 : 23, m); },
    // plátno na stopy po kapkách připravit předem (ne až v okamžiku nárazu)
    arm() {
      if (trail && trail.width === Math.round(W * dpr) && trail.height === Math.round(H * dpr)) return;
      free(trail);
      trail = mkCanvas(W * dpr, H * dpr); tctx = trail.getContext("2d");
      tctx.setTransform(dpr, 0, 0, dpr, 0, 0); tctx.lineCap = "round";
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
      S = { t: 0, x, y, fw, ang, k, sc, P, sp, rarity, drops: [], fly: [] };
      // cákance: z těla ke koncům výběžků skvrny a kus za ně, pak se z nich stanou kapky
      for (const lb of P.lobes) {
        const [sx, sy] = toScreen(lb.x - Math.cos(lb.ang) * lb.len * 0.8, lb.y - Math.sin(lb.ang) * lb.len * 0.8);
        const n = sc > 1.1 ? 2 : 1;
        for (let i = 0; i < n; i++) {
          const ext = rnd(0.02, 0.09) * P.IW * (i + 0.6) * sc;
          const [tx, ty] = toScreen(lb.x + Math.cos(lb.ang) * ext, lb.y + Math.sin(lb.ang) * ext);
          S.fly.push({ sx, sy, tx, ty, r: rnd(2.2, 4.4) * k * (1.1 - i * 0.3), t0: rnd(0, 0.03), dur: rnd(0.06, 0.12) });
        }
      }
      // drobné cákance všude kolem
      for (let i = 0; i < rarity.drops * 0.4; i++) {
        const a = rnd(0, Math.PI * 2), rr = rnd(0.62, 1.05) * sc;
        const ex = Math.cos(a) * fw * 0.5 * rr, ey = Math.sin(a) * fw * 0.24 * rr;
        S.fly.push({ sx: x + ex * 0.4, sy: y + ey * 0.4, tx: x + ex * cs - ey * sn, ty: y + ex * sn + ey * cs, r: rnd(0.9, 2.6) * k, t0: rnd(0, 0.05), dur: rnd(0.07, 0.16) });
      }
      // kapky na skvrně: drobné po těle, větší podél spodního okraje (z nich se stéká)
      for (let i = 0; i < rarity.drops * 0.35; i++) {
        const [dx, dy] = toScreen(P.ox + rnd(0.1, 0.9) * P.IW, P.oy + rnd(0.3, 0.8) * P.IH);
        addDrop(dx, dy, rnd(0.8, 2.2) * k);
      }
      const bt = P.bottom.filter(([bx]) => bx > P.ox + P.IW * 0.08 && bx < P.ox + P.IW * 0.95);
      for (let i = 0; i < rarity.drops * 0.5; i++) {
        const [bx, by] = bt[(Math.random() * bt.length) | 0];
        const [dx, dy] = toScreen(bx, by - rnd(3, 9));
        addDrop(dx, dy, rnd(2.4, 5.4) * k, { hold: rnd(0.0, 0.6) });
      }
      for (const e of extra) addDrop(e.x, e.y, clamp(e.r, 1.5 * k, 6 * k), { pop: 0 });
    },

    // vrací true, dokud je co kreslit
    update(dt) {
      if (!S) return false;
      S.t += dt;
      const t = S.t, k = S.k;
      for (let i = S.fly.length - 1; i >= 0; i--) {
        const f = S.fly[i];
        if (t >= f.t0 + f.dur) { addDrop(f.tx, f.ty, f.r, { pop: t }); S.fly.splice(i, 1); }
      }
      // stékání: velké kapky se rozjedou (trhaně), cestou ztrácejí vodu do stopy a sbírají menší kapky
      const rRun = 3.0 * k;
      if (t > tune.dripStart) {
        tctx.globalCompositeOperation = "destination-out";
        tctx.fillStyle = `rgba(0,0,0,${1 - Math.exp(-dt / 1.4)})`;
        tctx.fillRect(0, 0, W, H);
        tctx.globalCompositeOperation = "source-over";
      }
      const D = S.drops;
      let dead = false;
      for (const p of D) {
        if (p.dead || t < tune.dripStart || p.r < rRun) { p.vy *= 0.8; continue; }
        if (p.hold > 0) { p.hold -= dt; p.vy *= 0.85; continue; }
        const vT = (24 + (p.r - rRun) * 60 / k) * k;
        p.vy += (vT - p.vy) * Math.min(1, dt * 5);
        const ox = p.x, oy = p.y;
        p.y += p.vy * dt;
        p.x += Math.sin(p.y * 0.04 / k + p.seed) * p.vy * dt * 0.12;
        p.r = Math.max(rRun * 0.8, p.r - p.vy * dt * 0.01);
        tctx.strokeStyle = "rgba(205,228,244,0.13)"; tctx.lineWidth = p.r * 0.9;
        tctx.beginPath(); tctx.moveTo(ox, oy - p.r * 0.3); tctx.lineTo(p.x, p.y - p.r * 0.3); tctx.stroke();
        tctx.strokeStyle = "rgba(240,250,255,0.13)"; tctx.lineWidth = Math.max(0.7, p.r * 0.18);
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
      // záblesk nárazu
      if (t < tune.flashTime) {
        const a = 0.2 * (1 - t / tune.flashTime) * S.sc;
        const gr = ctx.createRadialGradient(S.x, S.y, 0, S.x, S.y, S.fw * 0.6);
        gr.addColorStop(0, `rgba(235,245,255,${a})`); gr.addColorStop(1, "rgba(235,245,255,0)");
        ctx.fillStyle = gr; ctx.fillRect(0, 0, W, H);
      }
      // skvrna a otisk (skvrna se rozlije do strany s mírným překmitem)
      const grow = easeOutBack(clamp(t / 0.11));
      const drawSpr = (img, alpha, scl) => {
        if (alpha < 0.003) return;
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.translate(S.x, S.y); ctx.rotate(S.ang); ctx.scale(S.sp * scl, S.sp * scl);
        ctx.drawImage(img, -(P.ox + P.IW / 2), -(P.oy + P.IH / 2));
        ctx.restore();
      };
      drawSpr(P.wet, G * clamp(t / 0.04 + 0.4), 0.82 + 0.18 * grow);
      drawSpr(P.print, G * (1 - smooth(tune.printFade[0], tune.printFade[1], t)), 0.985 + 0.015 * grow);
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
      const shrink = 1 - 0.3 * smooth(tune.fade[0], tune.fade[1], t);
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
