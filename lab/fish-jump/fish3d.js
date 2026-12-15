// Deepr lab – úlovek: 3D část (three.js). Ryba = rovina s průhlednou texturou, mrskání ve vertex shaderu.
// Modul se načítá líně (import() z main.js), three.js tak stahuje jen tahle stránka.
import * as THREE from "three";

const SEG_X = 160, SEG_Y = 16;   // segmenty roviny – dost na hladký ohyb i světlo
const SHRINK_N = 12;             // kroky integrace délky páteře (v shaderu i v JS)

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
// bod těla pro souřadnice textury; páteř se ohne a průřez se natočí kolmo k ní (délka těla se zachová)
vec3 bodyPos(vec2 uv, out vec3 yp) {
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
  vec3 S = vec3(0.5 - s + shrink, 0.0, 0.0) + L * prev;
  vec3 T = normalize(vec3(-1.0, 0.0, 0.0) + L * slope);
  vec3 Y = vec3(0.0, 1.0, 0.0);
  yp = normalize(Y - dot(Y, T) * T);
  return S + yp * ((uv.y - uSpine) * uH);
}
`;

const VERT = /* glsl */ `
${GLSL_BEND}
varying vec2 vUv;
varying vec3 vN, vYp, vView;
void main() {
  vec3 yp, y1, y2;
  vec3 p = bodyPos(uv, yp);
  vec3 pu = bodyPos(uv - vec2(0.003, 0.0), y1);
  vec3 pv = bodyPos(uv + vec2(0.0, 0.02), y2);
  vec3 n = normalize(cross(p - pu, pv - p));
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  vUv = uv;
  vN = normalize(normalMatrix * n);
  vYp = normalize(normalMatrix * yp);
  vView = -mv.xyz;
  gl_Position = projectionMatrix * mv;
}
`;

const FRAG = /* glsl */ `
uniform sampler2D uMap;
uniform float uFlipU, uRound, uSpine, uSpec, uRim, uDiff, uOpacity;
uniform vec3 uLight;
varying vec2 vUv;
varying vec3 vN, vYp, vView;
void main() {
  vec4 tex = texture2D(uMap, vec2(uFlipU > 0.5 ? 1.0 - vUv.x : vUv.x, vUv.y));
  if (tex.a < 0.01) discard;
  vec3 n = normalize(vN);
  if (!gl_FrontFacing) n = -n;
  // tělo není placka: normála se k hřbetu a břichu stáčí jako u válce (jen pro světlo, obrys se nemění)
  float h = clamp((vUv.y - uSpine) / 0.34, -1.0, 1.0) * uRound;
  n = normalize(n * sqrt(max(1.0 - h * h, 0.0)) + normalize(vYp) * h);
  vec3 v = normalize(vView);
  vec3 l = normalize(uLight);
  float lum = dot(tex.rgb, vec3(0.2126, 0.7152, 0.0722));
  vec3 col = tex.rgb * (1.0 - uDiff + uDiff * 1.25 * (0.5 + 0.5 * dot(n, l)));
  float nh = max(dot(n, normalize(l + v)), 0.0);
  col += vec3(1.0, 0.97, 0.92) * uSpec * (pow(nh, 60.0) * (0.35 + 1.6 * lum) + 0.07 * pow(nh, 6.0));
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
    uMap: { value: tex }, uFlipU: { value: fish.facing < 0 ? 1 : 0 }, uRound: { value: b.puff },
    uSpec: { value: li.spec }, uRim: { value: li.rim }, uDiff: { value: li.diffuse }, uOpacity: { value: 1 },
    uLight: { value: new THREE.Vector3(-0.45, 0.75, 0.55).normalize() },
  };
  const geo = new THREE.PlaneGeometry(1, H, SEG_X, SEG_Y);
  const mat = new THREE.ShaderMaterial({
    uniforms: U, vertexShader: VERT, fragmentShader: FRAG,
    side: THREE.DoubleSide, transparent: true, depthWrite: true,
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
    setBend(amp, freq, time, round, opacity = 1) {
      U.uAmp.value = amp; U.uFreq.value = freq; U.uTime.value = time; U.uRound.value = round; U.uOpacity.value = opacity;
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
