// Deepr lab – úlovek (/lab/fish-jump): ryba vyskočí zespodu, s rotací a mrskáním letí ke kameře,
// těsně před dopadem zpomalí, plácne o „sklo“ a nechá flek s kapkami, které stečou dolů.
// three.js se načítá líně (import("./fish3d.js")) – jen na téhle stránce, hlavní hra ho nemá.
import { FISH, TUNE, RARITY } from "./config.js";
import { createSplat } from "./splat.js";

const $ = (s) => document.querySelector(s);
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;
const easeInOutCubic = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const lerpAngle = (a, b, t) => a + ((((b - a) % (2 * Math.PI)) + 3 * Math.PI) % (2 * Math.PI) - Math.PI) * t;
const TAU = Math.PI * 2;

const stage = $("#stage"), splatCv = $("#splat"), again = $("#again"), slowBox = $("#slow"), msg = $("#msg");
const sizeBtns = [...document.querySelectorAll("[data-size]")];
const q = new URLSearchParams(location.search);
let size = RARITY[q.get("size")] ? q.get("size") : "medium";
let side = q.get("side") === "right" ? -1 : 1;
slowBox.checked = q.has("slow");
const FREEZE = q.has("t") ? +q.get("t") : -1;
const VIEW = q.has("view") ? q.get("view").split(",").map(Number) : null;  // ladění objemu: ?view=yaw,roll (°)

const dprNow = () => Math.min(window.devicePixelRatio || 1, TUNE.maxDpr);
const splat = createSplat(splatCv, TUNE);

// ---- načtení: textura + three.js paralelně, až po vykreslení stránky ----
function loadImage(src) {
  const img = new Image();
  img.decoding = "async";
  img.src = src;
  return img.decode().then(() => img);
}
let F3 = null, image = null;
const ready = Promise.all([import("./fish3d.js"), loadImage(FISH.texture)]).then(([m, img]) => {
  F3 = m; image = img;
  splat.prepare(img, FISH);
});

// ---- choreografie letu ----
// Dráha je zadaná v souřadnicích obrazovky (NDC, kvadratická Bézierova křivka) a vzdálenosti od kamery,
// takže funguje na šířku i na výšku. Délka ryby = 1 jednotka světa.
function makeFlight(r, sd, W, H) {
  const tanH = Math.tan(TUNE.fov * Math.PI / 360), asp = W / H, ia = image.naturalHeight / image.naturalWidth;
  const dHit = Math.max(1 / (2 * r.fill * tanH * asp), ia / (2 * r.fillH * tanH));
  const d0 = dHit * TUNE.startDepth;
  const ext = 0.62 / (d0 * tanH);  // ryba musí na začátku být celá pod okrajem
  return {
    r, side: sd, tanH, asp, dHit, d0,
    P0: [-sd * TUNE.startX, -1 - ext], C: [-sd * TUNE.startX * 0.3, TUNE.arcHeight], P1: [0, 0.04],
  };
}
const baseYaw = (sd) => (sd > 0 ? 0 : Math.PI);  // z pravé strany letí ryba zrcadlově (vidíme její druhý bok)
function world(fl, nx, ny, d) { return { x: nx * d * fl.tanH * fl.asp, y: ny * d * fl.tanH, z: -d }; }

function flightPose(fl, p, tau) {
  const { P0, C, P1, r, side: sd } = fl, u = 1 - p;
  const d = fl.dHit + (fl.d0 - fl.dHit) * Math.pow(u, TUNE.approachPow);
  const nx = u * u * P0[0] + 2 * p * u * C[0] + p * p * P1[0];
  const ny = u * u * P0[1] + 2 * p * u * C[1] + p * p * P1[1];
  const vx = 2 * u * (C[0] - P0[0]) + 2 * p * (P1[0] - C[0]);
  const vy = 2 * u * (C[1] - P0[1]) + 2 * p * (P1[1] - C[1]);
  // hlava míří po směru letu, ke konci se srovná do mírného sklonu „bokem ke sklu“
  const dirV = Math.atan2(vy, vx * fl.asp);
  const dirF = sd > 0 ? -0.12 : Math.PI + 0.12;
  let dir = lerpAngle(dirV, dirF, smooth(0.5, 0.985, p));
  dir += sd * r.spins * TAU * (1 - easeInOutCubic(clamp(p / 0.86)));          // salto v rovině obrazovky
  dir += 0.1 * Math.sin(TAU * r.freq * 0.5 * tau + 1.3) * (1 - smooth(0.7, 1, p));  // cukání celým tělem
  // houpání kolem osy těla: nejvýš ±rollMax, nikdy ne hranou ke kameře; k nárazu se srovná bokem
  const roll = sd * (TUNE.rollMax * Math.PI / 180) * Math.sin(TAU * r.roll * easeInOutCubic(clamp(p / 0.94)));
  const yawA = TUNE.yawMax * smooth(0, 0.3, p) * (1 - smooth(0.9, 1, p));    // hlavou ke kameře, v zpomaleném záběru se stočí bokem
  return {
    ...world(fl, nx, ny, d), d, nx, ny,
    heading: dir - baseYaw(sd), yaw: baseYaw(sd) - sd * yawA, roll, scale: 1,
  };
}
function storySpeed(tau, r) {
  const a = r.flight - r.slowStory;
  if (tau < a - TUNE.slowRamp) return 1;
  return lerp(1, r.slowSpeed, smooth(a - TUNE.slowRamp, a, tau));
}

// ---- jeden průběh animace ----
let run = null;
function stop() {
  if (!run) return;
  cancelAnimationFrame(run.raf);
  run.f3.dispose();
  run = null;
  splat.clear();
  stage.style.transform = "";
}

async function play() {
  stop();
  const token = Symbol();
  play.token = token;
  const sd = side;
  if (!F3 || !splat.ready(sd)) {
    again.disabled = true; msg.textContent = "Načítám…";
    try {
      await ready;
      await new Promise((ok) => requestAnimationFrame(() => setTimeout(ok)));  // nápis se stihne vykreslit
      splat.ensure(sd);  // flek pro tuhle stranu spočítat ještě před startem, ne v okamžiku nárazu
    } catch (e) { msg.textContent = "Nepodařilo se načíst rybu nebo three.js."; console.error(e); return; }
    again.disabled = false; msg.textContent = "";
  }
  if (play.token !== token) return;
  const r = RARITY[size];
  side = -sd;  // příště z druhé strany
  const W = stage.clientWidth, H = stage.clientHeight;
  splat.resize();
  const f3 = F3.createFish3D({ container: stage, before: splatCv, image, fish: FISH, tune: TUNE, dpr: dprNow() });
  const fl = makeFlight(r, sd, W, H);
  const R = { f3, raf: 0, fl };
  run = R;
  splat.arm();

  // fáze mrskání: na začátku zpomaleného záběru je ocas v krajní poloze a v něm se švihne přes střed
  const phase = (0.25 + TUNE.bend.waves) / r.freq - (r.flight - r.slowStory);
  let tau = 0, tp = -1, last = 0, acc = 0, hit = null, prevTail = null, prevTailTau = 0;
  const shPh = [Math.random() * 9, Math.random() * 9, Math.random() * 9];
  const v3 = (x = 0, y = 0, z = 0) => ({ x, y, z });
  const G = 6;  // gravitace kapek (délky ryby / s²)

  function spray(n, fromTail) {
    for (let i = 0; i < n; i++) {
      const p = fromTail ? f3.tailTip() : f3.bodyPoint();
      // kapky z ocasu dostanou jeho rychlost (pohyb ryby + mrsknutí), strhnuté při výskoku letí nahoru a ke kameře
      let tv = v3(0, 2.2, 1.2);
      if (fromTail && prevTail) {
        const k = 1 / Math.max(tau - prevTailTau, 1e-3);
        tv = v3((p.x - prevTail.x) * k, (p.y - prevTail.y) * k, (p.z - prevTail.z) * k);
      }
      const s = 0.25 + Math.random() * 0.4, j = fromTail ? 1.2 : 2.2;
      const vel = v3(tv.x * s + (Math.random() - 0.5) * j, tv.y * s + (Math.random() - 0.3) * j, tv.z * s + (Math.random() - 0.5) * j);
      f3.emit(p, vel, 0.007 + Math.random() * 0.016, 0.5 + Math.random() * 0.6);
    }
  }

  function impact(pose) {
    // kde je ryba na obrazovce: střed, hlava a ocas roviny (při nárazu je rovná a bokem ke sklu)
    const yc = (0.5 - FISH.spine) * f3.H;
    const [cx, cy] = f3.toScreen(0, yc, W, H), [hx, hy] = f3.toScreen(0.5, yc, W, H), [tx, ty] = f3.toScreen(-0.5, yc, W, H);
    const dx = hx - tx, dy = hy - ty, fw = Math.hypot(dx, dy);
    const extra = f3.dropsNear(fl.dHit * 1.8, W, H);
    splat.hit({ x: cx, y: cy, fw, ang: Math.atan2(sd * dy, sd * dx), mirror: sd, rarity: r, extra });
    hit = { ...pose, tau };
  }

  // jeden krok simulace; false = hotovo
  function step(dt) {
    let shake = 0;
    if (tp < 0) {
      // let: příběhový čas zpomaluje před dopadem
      const dTau = dt * storySpeed(tau, r);
      tau = Math.min(tau + dTau, r.flight);
      const p = tau / r.flight;
      const pose = flightPose(fl, p, tau);
      f3.setPose(pose);
      // mrskání: hned naplno, v zpomaleném záběru ještě víc, těsně před plácnutím se tělo narovná
      const amp = r.amp * (p < 0.12 ? 0.55 + 3.75 * p : 1) * (1 + 0.45 * smooth(0.85, 0.95, p)) * (1 - smooth(0.993, 1, p));
      f3.setBend(amp, r.freq, tau + phase, 1);
      if (tau === dTau) spray(Math.round(r.spray * 0.35), false);              // voda strhnutá při výskoku
      acc += r.spray * 1.5 * Math.pow(1 - p, 1.3) * dTau;                     // kapky z mrskajícího ocasu
      if (acc >= 1) { const n = acc | 0; acc -= n; spray(n, true); }
      prevTail = f3.tailTip(); prevTailTau = tau;
      f3.updateDrops(dTau, G);
      if (p >= 1) { tp = 0; impact(pose); }
    } else {
      tp += dt;
      const h = hit, st = TUNE.stick, t2 = Math.max(0, tp - st);
      // přilepení na sklo (rozplácnutí), sjetí kousek dolů, pak odpadne pryč
      const spread = 1 + 0.06 * Math.sin(Math.PI * clamp(tp / (st * 1.3))) + 0.02 * smooth(0, st, tp);
      const ny = h.ny - 0.025 * smooth(0, st, tp) - 0.3 * t2 - 3.6 * t2 * t2;
      const d = h.d + fl.dHit * 1.1 * t2 + fl.dHit * 1.2 * t2 * t2;
      const pos = world(fl, h.nx, ny, d);
      f3.setPose({ ...pos, heading: h.heading - sd * 1.3 * t2 * t2 - sd * 0.25 * t2, yaw: h.yaw + sd * 0.5 * t2, roll: sd * Math.min(0.9 * t2, 0.6), scale: spread });
      const flat = 1 - smooth(0, TUNE.flatten, tp), wake = smooth(st, st + 0.18, tp);
      const amp = r.amp * Math.max(flat, 0.45 * wake);
      f3.setBend(amp, r.freq * 1.2, h.tau + phase + t2, lerp(TUNE.volume.squash, 1, Math.max(flat, wake)), 1 - smooth(0.55, 0.85, t2));
      f3.updateDrops(dt, G);
      const alive = splat.update(tp < TUNE.hitStop ? dt * 0.2 : dt, dt);  // krátké „zamrznutí“ cákance při nárazu
      // otřes celé „obrazovky“ (WebGL i flek na skle)
      const ts = tp / TUNE.shakeTime;
      if (ts < 1) {
        const a = r.shake * Math.pow(1 - ts, 2.2);
        const sx = a * (0.62 * Math.sin(tp * 71 + shPh[0]) + 0.38 * Math.sin(tp * 43 + shPh[1]));
        const sy = a * (0.62 * Math.sin(tp * 67 + shPh[1]) + 0.38 * Math.sin(tp * 37 + shPh[2])) + a * 0.8 * Math.exp(-tp * 40);  // první cuknutí dolů
        stage.style.transform = `translate3d(${sx.toFixed(2)}px,${sy.toFixed(2)}px,0) rotate(${(a * 0.045 * Math.sin(tp * 53 + shPh[2])).toFixed(3)}deg)`;
        shake = 1;
      } else if (stage.style.transform) stage.style.transform = "";
      if (!alive && !shake) return false;
    }
    return true;
  }
  function frame(now) {
    R.raf = requestAnimationFrame(frame);
    const dtReal = last ? Math.min((now - last) / 1000, 1 / 20) : 1 / 60;
    last = now;
    if (!step(dtReal * (slowBox.checked ? 0.25 : 1))) { finish(); return; }
    f3.render();
    splat.draw();
  }
  // konec: zastavit smyčku a uvolnit GPU (WebGL kontext, geometrie, textura) i plátna fleku
  function finish() {
    if (run !== R) return;
    stop();
    splat.release();
    // v klidu dopočítat flek pro druhou stranu, ať další „Znovu“ nečeká
    const idle = window.requestIdleCallback || ((f) => setTimeout(f, 200));
    idle(() => { if (!run) splat.ensure(side); });
  }
  if (VIEW) {  // ladění: stojící ryba natočená o yaw/roll (°), bez letu – kontrola objemu a světla
    const rad = Math.PI / 180;
    f3.setPose({ x: 0, y: 0, z: -fl.dHit * 1.7, heading: 0, yaw: (VIEW[0] || 0) * rad, roll: (VIEW[1] || 0) * rad });
    f3.setBend(r.amp * (VIEW[2] || 0), r.freq, 0.1, 1);
    f3.render();
    return;
  }
  if (FREEZE >= 0) {  // ladění: ?t=1.2 ukáže zastavený snímek v čase t (s od startu)
    for (let e = 0; e < FREEZE; e += 1 / 60) if (!step(1 / 60)) break;
    f3.render(); splat.draw();
    return;
  }
  // první vykreslení (nahrání bufferů na GPU) ještě před startem času – ryba je zatím pod okrajem
  step(0);
  f3.render();
  R.raf = requestAnimationFrame(frame);
}

// ---- ovládání ----
function setSize(s) {
  size = s;
  sizeBtns.forEach((b) => b.setAttribute("aria-checked", String(b.dataset.size === s)));
}
sizeBtns.forEach((b) => b.addEventListener("click", () => { setSize(b.dataset.size); play(); }));
again.addEventListener("click", play);
addEventListener("keydown", (e) => {
  if (e.target.closest && e.target.closest("button,input")) return;
  if (e.key === " " || e.key === "Enter") { e.preventDefault(); play(); }
  const s = { 1: "small", 2: "medium", 3: "large" }[e.key];
  if (s) { setSize(s); play(); }
});
let rz = 0;
addEventListener("resize", () => {
  cancelAnimationFrame(rz);
  rz = requestAnimationFrame(() => { if (run) run.f3.resize(stage.clientWidth, stage.clientHeight); splat.resize(); });
});
document.addEventListener("visibilitychange", () => { if (document.hidden) stop(); });
setSize(size);
play();
