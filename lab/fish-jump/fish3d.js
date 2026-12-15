// Deepr lab – úlovek: 3D část (three.js). Ryba = „nafouknutá“ silueta: síť podle obrysu z alfa kanálu
// textury, vrcholy vysunuté do hloubky podle vzdálenosti od okraje (distance field). Přední strana má
// texturu, zadní tutéž zrcadlově (stejné UV) a na okraji se potkají ve stejných bodech bez švu.
// Mrskání je ve vertex shaderu. Modul se načítá líně (import() z main.js), three.js tak stahuje jen tahle stránka.
import * as THREE from "three";

const SHRINK_N = 12;             // kroky integrace délky páteře (v shaderu i v JS)

// ---- objem z alfa kanálu ------------------------------------------------------------------------
// přesná euklidovská vzdálenostní transformace (Felzenszwalb & Huttenlocher), vrací vzdálenost v buňkách
const BIG = 1e10;
function edt(feature, w, h) {
  const f = new Float64Array(Math.max(w, h)), d = new Float64Array(Math.max(w, h));
  const v = new Int32Array(Math.max(w, h)), z = new Float64Array(Math.max(w, h) + 1);
  const g = new Float64Array(w * h);
  for (let i = 0; i < w * h; i++) g[i] = feature[i] ? 0 : BIG;
  const pass = (n) => {
    let k = 0; v[0] = 0; z[0] = -BIG; z[1] = BIG;
    for (let q = 1; q < n; q++) {
      let s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
      while (s <= z[k]) { k--; s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]); }
      k++; v[k] = q; z[k] = s; z[k + 1] = BIG;
    }
    k = 0;
    for (let q = 0; q < n; q++) { while (z[k + 1] < q) k++; d[q] = (q - v[k]) * (q - v[k]) + f[v[k]]; }
  };
  for (let x = 0; x < w; x++) { for (let y = 0; y < h; y++) f[y] = g[y * w + x]; pass(h); for (let y = 0; y < h; y++) g[y * w + x] = d[y]; }
  for (let y = 0; y < h; y++) { for (let x = 0; x < w; x++) f[x] = g[y * w + x]; pass(w); for (let x = 0; x < w; x++) g[y * w + x] = Math.sqrt(d[x]); }
  return g;
}
const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// síť: mřížka vrcholů (čtvercové buňky) přes texturu, jen buňky u ryby; z = ± tloušťka v daném bodě
function buildVolume(image, fish, vol) {
  const H = image.naturalHeight / image.naturalWidth;
  const G = vol.grid, NX = G + 1, NY = Math.round(G * H) + 1, n = NX * NY, cs = 1 / G;
  // pokrytí alfou kolem každého vrcholu (průměr 4×4 px zmenšeného obrázku)
  const SS = 4, CW = G * SS, CH = (NY - 1) * SS;
  const c = document.createElement("canvas"); c.width = CW; c.height = CH;
  const g2 = c.getContext("2d", { willReadFrequently: true });
  if (fish.facing < 0) { g2.translate(CW, 0); g2.scale(-1, 1); }   // síť je vždy „hlavou vpravo“ (shader ji tak ohýbá)
  g2.drawImage(image, 0, 0, CW, CH);
  const px = g2.getImageData(0, 0, CW, CH).data;
  c.width = c.height = 1;
  const cov = new Float32Array(n);
  for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) {
    const cy0 = (NY - 1 - j) * SS, cx0 = i * SS;  // v roste nahoru, plátno dolů
    let s = 0, m = 0;
    for (let yy = cy0 - 2; yy < cy0 + 2; yy++) for (let xx = cx0 - 2; xx < cx0 + 2; xx++) {
      if (xx < 0 || yy < 0 || xx >= CW || yy >= CH) { m++; continue; }
      s += px[(yy * CW + xx) * 4 + 3]; m++;
    }
    cov[j * NX + i] = s / (255 * m);
  }
  const inside = new Uint8Array(n), outside = new Uint8Array(n);
  for (let k = 0; k < n; k++) { inside[k] = cov[k] > 0.5 ? 1 : 0; outside[k] = 1 - inside[k]; }
  const dIn = edt(outside, NX, NY), dOut = edt(inside, NX, NY);
  const sd = new Float32Array(n);  // znaménková vzdálenost od obrysu (buňky, uvnitř kladná)
  let maxIn = 0;
  for (let k = 0; k < n; k++) { sd[k] = inside[k] ? dIn[k] - 0.5 : 0.5 - dOut[k]; if (dIn[k] > maxIn) maxIn = dIn[k]; }
  // tělo = silueta bez tenkých částí (morfologické otevření kruhem): ploutve a ocas do něj nepatří
  const r = vol.finCut * maxIn, core = new Uint8Array(n);
  for (let k = 0; k < n; k++) core[k] = dIn[k] >= r ? 1 : 0;
  const dCore = edt(core, NX, NY), notBody = new Uint8Array(n);
  for (let k = 0; k < n; k++) notBody[k] = inside[k] && dCore[k] <= r ? 0 : 1;
  const dB = edt(notBody, NX, NY);
  let DB = 0;
  for (let k = 0; k < n; k++) if (dB[k] > DB) DB = dB[k];
  // tloušťka: tělo zakulacené k okrajům (profil elipsy), ploutve a ocas skoro ploché
  const a = vol.thickness * H / 2, af = vol.fin * H / 2;
  let f = new Float32Array(n);
  for (let k = 0; k < n; k++) {
    if (sd[k] <= 0) continue;
    const u = Math.min(1, Math.max(0, dB[k] - 0.5) / Math.max(DB - 0.5, 1));
    const body = a * Math.pow(Math.max(0, 1 - (1 - u) * (1 - u)), vol.profile);
    f[k] = Math.max(body, af * sstep(0, 3, sd[k]));
  }
  // hladké napojení ploutví na tělo (rozmazání 3×3, dvakrát), na obrysu přesně nula
  for (let pass = 0; pass < 2; pass++) {
    const o = new Float32Array(n);
    for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) {
      let s = 0, m = 0;
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        const ii = i + di, jj = j + dj;
        if (ii < 0 || jj < 0 || ii >= NX || jj >= NY) continue;
        const wgt = (di ? 1 : 2) * (dj ? 1 : 2); s += f[jj * NX + ii] * wgt; m += wgt;
      }
      o[j * NX + i] = s / m;
    }
    f = o;
  }
  for (let k = 0; k < n; k++) f[k] *= sstep(0, 1.2, sd[k]);
  // pro normály: venku plocha pokračuje dolů, takže na obrysu se normála stočí do roviny (oba boky stejně)
  const fe = new Float32Array(n);
  for (let k = 0; k < n; k++) fe[k] = sd[k] > 0 ? f[k] : sd[k] * cs;
  // které buňky do sítě: uvnitř nebo do 1,5 buňky od obrysu (průhledný okraj zahodí fragment shader)
  const near = new Uint8Array(n);
  for (let k = 0; k < n; k++) near[k] = dOut[k] <= 1.5 ? 1 : 0;
  const cell = (i, j) => near[j * NX + i] || near[j * NX + i + 1] || near[(j + 1) * NX + i] || near[(j + 1) * NX + i + 1];
  const idx = new Int32Array(n).fill(-1);
  let nv = 0;
  for (let j = 0; j < NY - 1; j++) for (let i = 0; i < NX - 1; i++) if (cell(i, j))
    for (const k of [j * NX + i, j * NX + i + 1, (j + 1) * NX + i, (j + 1) * NX + i + 1]) if (idx[k] < 0) idx[k] = nv++;
  const pos = new Float32Array(nv * 6), nor = new Float32Array(nv * 6), uvs = new Float32Array(nv * 4);
  for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) {
    const k = j * NX + i, q = idx[k];
    if (q < 0) continue;
    const u = i / G, v = j / (NY - 1);
    const fx = (fe[j * NX + Math.min(i + 1, NX - 1)] - fe[j * NX + Math.max(i - 1, 0)]) / (2 * cs);
    const fy = (fe[Math.min(j + 1, NY - 1) * NX + i] - fe[Math.max(j - 1, 0) * NX + i]) / (2 * cs);
    const l = 1 / Math.sqrt(fx * fx + fy * fy + 1);
    for (let sdn = 0; sdn < 2; sdn++) {       // 0 = přední, 1 = zadní strana
      const o = q + sdn * nv, sg = sdn ? -1 : 1;
      pos[o * 3] = u - 0.5; pos[o * 3 + 1] = (v - fish.spine) * H; pos[o * 3 + 2] = sg * f[k];
      nor[o * 3] = -fx * l; nor[o * 3 + 1] = -fy * l; nor[o * 3 + 2] = sg * l;
      uvs[o * 2] = u; uvs[o * 2 + 1] = v;
    }
  }
  const tri = [];
  for (let j = 0; j < NY - 1; j++) for (let i = 0; i < NX - 1; i++) {
    if (!cell(i, j)) continue;
    const A = idx[j * NX + i], B = idx[j * NX + i + 1], C = idx[(j + 1) * NX + i + 1], D = idx[(j + 1) * NX + i];
    tri.push(A, B, C, A, C, D);                                   // přední: proti směru hodinek zepředu
    tri.push(A + nv, C + nv, B + nv, A + nv, D + nv, C + nv);     // zadní: obráceně
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  geo.setAttribute("normal", new THREE.BufferAttribute(nor, 3));
  geo.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(nv * 2 > 65535 ? new THREE.Uint32BufferAttribute(tri, 1) : new THREE.Uint16BufferAttribute(tri, 1));
  return geo;
}
// síť se počítá jednou pro obrázek (další „Znovu“ ji jen klonuje do nového kontextu)
const VOL = new WeakMap();
function volumeFor(image, fish, vol) {
  const key = JSON.stringify([fish.facing, fish.spine, vol]);
  let e = VOL.get(image);
  if (!e || e.key !== key) { e = { key, geo: buildVolume(image, fish, vol) }; VOL.set(image, e); }
  return e.geo.clone();
}

// ---- ohyb těla: stejná funkce v GLSL i v JS (kvůli kapkám z ocasu) -----------------------------
const GLSL_BEND = /* glsl */ `
uniform float uTime, uAmp, uFreq, uWaves, uEnvPow, uHeadSway, uPlane, uHead, uSpine, uH;
const float TAU = 6.28318530718;
// boční výchylka páteře; s = 0 čumák … 1 špička ocasu (ve zlomcích délky ryby)
float lat(float s) {
  float sh = 1.0 - uHead;
  float b = clamp((s - sh) / (1.0 - sh), 0.0, 1.5);
  float env = uHeadSway + (1.0 - uHeadSway) * pow(b, uEnvPow);
  return uAmp * env * sin(TAU * (uFreq * uTime - uWaves * s));
}
vec3 latDir() { return vec3(0.0, sin(uPlane * 1.5707963), cos(uPlane * 1.5707963)); }
// bod páteře pro souřadnice textury a lokální rám průřezu (T = tečna k ocasu, Y = nahoru, Z = z boku ven);
// páteř se ohne a průřez se natočí kolmo k ní (délka těla se zachová)
vec3 spineFrame(vec2 uv, out vec3 T, out vec3 Y, out vec3 Z) {
  vec3 L = latDir();
  float s = 1.0 - uv.x;
  float ds = s / float(${SHRINK_N});
  float prev = lat(0.0), shrink = 0.0;
  for (int i = 1; i <= ${SHRINK_N}; i++) {
    float f = lat(ds * float(i));
    float d = f - prev;
    shrink += 0.5 * d * d / max(ds, 1e-4);
    prev = f;
  }
  shrink = min(shrink, 0.5 * max(s, 0.0));
  float e = 0.004;
  float slope = (lat(s + e) - lat(s - e)) / (2.0 * e);
  T = normalize(vec3(-1.0, 0.0, 0.0) + L * slope);
  vec3 up = vec3(0.0, 1.0, 0.0);
  Y = normalize(up - dot(up, T) * T);
  Z = cross(-T, Y);
  return vec3(0.5 - s + shrink, 0.0, 0.0) + L * prev;
}
`;

const VERT = /* glsl */ `
${GLSL_BEND}
uniform float uThick;
varying vec2 vUv;
varying vec3 vN, vView;
void main() {
  vec3 T, Y, Z;
  vec3 S = spineFrame(uv, T, Y, Z);
  // objem: position.z = vysunutí do hloubky (přední +, zadní −); při nárazu se zploští (uThick)
  vec3 p = S + Y * ((uv.y - uSpine) * uH) + Z * (position.z * uThick);
  vec3 nr = normalize(vec3(normal.xy * uThick, normal.z));
  vec3 n = -T * nr.x + Y * nr.y + Z * nr.z;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  vUv = uv;
  vN = normalize(normalMatrix * n);
  vView = -mv.xyz;
  gl_Position = projectionMatrix * mv;
}
`;

const FRAG = /* glsl */ `
uniform sampler2D uMap;
uniform float uFlipU, uAmb, uDiff, uSpec, uShine, uRim, uOpacity;
uniform vec3 uLight;
varying vec2 vUv;
varying vec3 vN, vView;
void main() {
  vec4 tex = texture2D(uMap, vec2(uFlipU > 0.5 ? 1.0 - vUv.x : vUv.x, vUv.y));
  if (tex.a < 0.01) discard;
  vec3 n = normalize(vN);
  vec3 v = normalize(vView);
  vec3 l = normalize(uLight);
  float lum = dot(tex.rgb, vec3(0.2126, 0.7152, 0.0722));
  // směrové světlo + ambient (mírně obalené, ať stinná strana není černá) a lehký lesk šupin
  float ndl = dot(n, l);
  vec3 col = tex.rgb * (uAmb + uDiff * max(ndl * 0.8 + 0.2, 0.0));
  float nh = max(dot(n, normalize(l + v)), 0.0);
  col += vec3(1.0, 0.97, 0.92) * uSpec * (pow(nh, uShine) * (0.35 + 1.4 * lum) + 0.06 * pow(nh, 6.0));
  col += vec3(0.55, 0.75, 0.95) * uRim * pow(1.0 - abs(dot(n, v)), 3.0) * (0.4 + lum);
  gl_FragColor = vec4(col, tex.a * uOpacity);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

// kapky vody ve vzduchu
const P_VERT = /* glsl */ `
attribute float aSize;
attribute float aAlpha;
uniform float uScale;
varying float vA;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  float s = aSize * uScale / max(-mv.z, 0.05);
  gl_PointSize = clamp(s, 1.5, 160.0);
  vA = aAlpha * clamp(s / 2.5, 0.3, 1.0);
}
`;
const P_FRAG = /* glsl */ `
varying float vA;
void main() {
  vec2 p = gl_PointCoord * 2.0 - 1.0;
  float d = dot(p, p);
  if (d > 1.0) discard;
  float edge = smoothstep(1.0, 0.72, d);
  float rim = smoothstep(0.3, 0.95, d);
  vec2 q = p - vec2(-0.34, -0.36);
  float spec = smoothstep(0.09, 0.0, dot(q, q));
  float caus = smoothstep(0.5, 0.95, d) * smoothstep(0.0, 0.6, p.y);
  vec3 c = vec3(0.62, 0.76, 0.86) * (0.45 + 0.7 * rim) + vec3(0.9, 0.96, 1.0) * (spec + 0.6 * caus);
  gl_FragColor = vec4(c, vA * edge * (0.28 + 0.5 * rim + spec + 0.4 * caus));
}
`;

export function createFish3D({ container, before, image, fish, tune, dpr, maxDrops = 220 }) {
  const w = container.clientWidth, h = container.clientHeight;
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(dpr);
  renderer.setSize(w, h);
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.domElement.className = "gl";
  container.insertBefore(renderer.domElement, before || null);

  const camera = new THREE.PerspectiveCamera(tune.fov, w / h, 0.05, 200);
  const scene = new THREE.Scene();

  const tex = new THREE.Texture(image);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;

  const H = image.naturalHeight / image.naturalWidth;  // délka ryby = 1, výška podle obrázku
  const b = tune.bend, li = tune.light;
  const U = {
    uTime: { value: 0 }, uAmp: { value: 0 }, uFreq: { value: 4 },
    uWaves: { value: b.waves }, uEnvPow: { value: b.envPow }, uHeadSway: { value: b.headSway },
    uPlane: { value: b.plane }, uHead: { value: fish.head }, uSpine: { value: fish.spine }, uH: { value: H },
    uMap: { value: tex }, uFlipU: { value: fish.facing < 0 ? 1 : 0 }, uThick: { value: 1 },
    uAmb: { value: li.ambient }, uDiff: { value: li.diffuse }, uSpec: { value: li.spec }, uShine: { value: li.shine },
    uRim: { value: li.rim }, uOpacity: { value: 1 },
    uLight: { value: new THREE.Vector3(-0.45, 0.75, 0.55).normalize() },
  };
  const geo = volumeFor(image, fish, tune.volume);
  const mat = new THREE.ShaderMaterial({
    uniforms: U, vertexShader: VERT, fragmentShader: FRAG,
    side: THREE.FrontSide, transparent: true, depthWrite: true,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.rotation.order = "ZYX";
  mesh.frustumCulled = false;
  scene.add(mesh);

  // ---- kapky ve vzduchu (pevný bazén, žádné alokace během animace) ----
  const N = maxDrops;
  const pPos = new Float32Array(N * 3), pVel = new Float32Array(N * 3);
  const pSize = new Float32Array(N), pAlpha = new Float32Array(N), pLife = new Float32Array(N), pMax = new Float32Array(N);
  const pGeo = new THREE.BufferGeometry();
  const aPos = new THREE.BufferAttribute(pPos, 3).setUsage(THREE.DynamicDrawUsage);
  const aSize = new THREE.BufferAttribute(pSize, 1).setUsage(THREE.DynamicDrawUsage);
  const aAlpha = new THREE.BufferAttribute(pAlpha, 1).setUsage(THREE.DynamicDrawUsage);
  pGeo.setAttribute("position", aPos);
  pGeo.setAttribute("aSize", aSize);
  pGeo.setAttribute("aAlpha", aAlpha);
  const pMat = new THREE.ShaderMaterial({
    uniforms: { uScale: { value: 1 } }, vertexShader: P_VERT, fragmentShader: P_FRAG,
    transparent: true, depthWrite: false,
  });
  const points = new THREE.Points(pGeo, pMat);
  points.frustumCulled = false;
  points.renderOrder = 1;
  scene.add(points);
  let pCount = 0;
  const near = 0.3;

  function setScale() {
    const hh = renderer.domElement.height;  // fyzické px
    pMat.uniforms.uScale.value = hh / (2 * Math.tan(tune.fov * Math.PI / 360));
  }
  setScale();

  // ---- JS kopie ohybu (jen špička ocasu: odkud odletují kapky) ----
  function lat(s) {
    const sh = 1 - fish.head, bb = Math.min(Math.max((s - sh) / (1 - sh), 0), 1.5);
    const env = b.headSway + (1 - b.headSway) * Math.pow(bb, b.envPow);
    return U.uAmp.value * env * Math.sin(2 * Math.PI * (U.uFreq.value * U.uTime.value - b.waves * s));
  }
  const tmp = new THREE.Vector3();
  // špička ocasu ve světě (nový objekt {x, y, z})
  function tailTip() {
    const ds = 1 / SHRINK_N;
    let prev = lat(0), shrink = 0;
    for (let i = 1; i <= SHRINK_N; i++) { const f = lat(ds * i), d = f - prev; shrink += 0.5 * d * d / ds; prev = f; }
    const pl = b.plane * Math.PI / 2;
    tmp.set(-0.5 + Math.min(shrink, 0.5), prev * Math.sin(pl), prev * Math.cos(pl));
    mesh.updateMatrixWorld();
    tmp.applyMatrix4(mesh.matrixWorld);
    return { x: tmp.x, y: tmp.y, z: tmp.z };
  }
  // náhodný bod na těle (ve světě) – kapky, které se strhnou při výskoku
  function bodyPoint() {
    tmp.set(Math.random() - 0.5, (Math.random() - 0.5) * H * 0.5, 0);
    mesh.updateMatrixWorld();
    tmp.applyMatrix4(mesh.matrixWorld);
    return { x: tmp.x, y: tmp.y, z: tmp.z };
  }
  // bod roviny ryby (lokální souřadnice, bez ohybu) → CSS px na obrazovce
  function toScreen(lx, ly, cssW, cssH) {
    mesh.updateMatrixWorld();
    tmp.set(lx, ly, 0).applyMatrix4(mesh.matrixWorld).project(camera);
    return [(tmp.x + 1) / 2 * cssW, (1 - tmp.y) / 2 * cssH];
  }

  function emit(p, v, size, life) {
    let i = pCount < N ? pCount++ : -1;
    if (i < 0) {  // bazén plný: přepiš nejstarší (nejmenší zbývající život)
      let m = 1e9;
      for (let k = 0; k < N; k++) if (pLife[k] < m) { m = pLife[k]; i = k; }
    }
    pPos[i * 3] = p.x; pPos[i * 3 + 1] = p.y; pPos[i * 3 + 2] = p.z;
    pVel[i * 3] = v.x; pVel[i * 3 + 1] = v.y; pVel[i * 3 + 2] = v.z;
    pSize[i] = size; pLife[i] = pMax[i] = life; pAlpha[i] = 1;
  }
  function updateDrops(dt, g) {
    const drag = Math.exp(-0.8 * dt);
    for (let i = 0; i < pCount; i++) {
      if (pLife[i] <= 0) { pAlpha[i] = 0; continue; }
      pLife[i] -= dt;
      const j = i * 3;
      pVel[j + 1] -= g * dt;
      pVel[j] *= drag; pVel[j + 1] *= drag; pVel[j + 2] *= drag;
      pPos[j] += pVel[j] * dt; pPos[j + 1] += pVel[j + 1] * dt; pPos[j + 2] += pVel[j + 2] * dt;
      if (-pPos[j + 2] < near) pLife[i] = 0;
      const t = pLife[i] / pMax[i];
      pAlpha[i] = pLife[i] <= 0 ? 0 : Math.min(1, t * 4) * Math.min(1, (1 - t) * 12 + 0.2);
    }
    pGeo.setDrawRange(0, pCount);
    aPos.needsUpdate = aSize.needsUpdate = aAlpha.needsUpdate = true;
  }
  // kapky blízko kamery v okamžiku nárazu → na sklo (vrátí CSS px), ze vzduchu zmizí
  function dropsNear(maxDist, cssW, cssH) {
    const out = [];
    const pxPerUnit = cssH / (2 * Math.tan(tune.fov * Math.PI / 360));
    for (let i = 0; i < pCount; i++) {
      if (pLife[i] <= 0) continue;
      const j = i * 3, d = -pPos[j + 2];
      if (d > maxDist || d < near) continue;
      tmp.set(pPos[j], pPos[j + 1], pPos[j + 2]).project(camera);
      if (Math.abs(tmp.x) > 1.1 || Math.abs(tmp.y) > 1.1) continue;
      out.push({ x: (tmp.x + 1) / 2 * cssW, y: (1 - tmp.y) / 2 * cssH, r: pSize[i] * pxPerUnit / d * 0.5 });
      pLife[i] = 0; pAlpha[i] = 0;
    }
    return out;
  }

  // předehřátí: shadery a textura na GPU ještě před prvním snímkem
  renderer.compile(scene, camera);
  renderer.initTexture(tex);

  let disposed = false;
  return {
    camera, mesh, H, uniforms: U,
    setPose(o) {
      mesh.position.set(o.x, o.y, o.z);
      mesh.rotation.set(o.roll, o.yaw, o.heading);
      mesh.scale.setScalar(o.scale || 1);
    },
    // thick = násobek tloušťky těla (1 = plná, při nárazu na sklo se zploští)
    setBend(amp, freq, time, thick = 1, opacity = 1) {
      U.uAmp.value = amp; U.uFreq.value = freq; U.uTime.value = time; U.uThick.value = thick; U.uOpacity.value = opacity;
    },
    tailTip, bodyPoint, toScreen, emit, updateDrops, dropsNear,
    resize(cw, ch) {
      renderer.setSize(cw, ch);
      camera.aspect = cw / ch;
      camera.updateProjectionMatrix();
      setScale();
    },
    render() { if (!disposed) renderer.render(scene, camera); },
    // úklid: geometrie, materiály, textura, WebGL kontext i canvas
    dispose() {
      if (disposed) return;
      disposed = true;
      scene.clear();
      geo.dispose(); mat.dispose(); pGeo.dispose(); pMat.dispose(); tex.dispose();
      renderer.renderLists.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      renderer.domElement.remove();
      renderer.domElement.width = renderer.domElement.height = 1;
    },
  };
}
