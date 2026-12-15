// Deepr – lokální server pro vývoj: statické soubory hry + endpointy api/*.js jako na Vercelu.
// Bez proměnných KV_REST_API_URL / KV_REST_API_TOKEN běží Redis v paměti (data zmizí po ukončení).
// Spuštění: npm run dev (port 3000, jiný přes PORT=8080 npm run dev)
import http from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

// DIR=dist → servíruje výstup buildu (npm run build), jinak zdrojové soubory (verze "dev", bez kontroly aktualizací)
const root = fileURLToPath(new URL("..", import.meta.url)) + (process.env.DIR ? process.env.DIR.replace(/^\/+|\/+$/g, "") + "/" : "");
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".png": "image/png", ".svg": "image/svg+xml", ".webmanifest": "application/manifest+json", ".json": "application/json", ".txt": "text/plain; charset=utf-8", ".xml": "application/xml; charset=utf-8", ".woff2": "font/woff2", ".jpg": "image/jpeg" };
const API = {};
for (const n of ["auth", "sync", "challenge", "stats", "admin", "daily"]) API["/api/" + n] = (await import(new URL(`../api/${n}.js`, import.meta.url))).default;

export function devServer() {
  return http.createServer(async (req, res) => {
    const path = decodeURIComponent((req.url || "/").split("?")[0]);
    if (API[path]) return API[path](req, res);
    if (path.startsWith("/api/") || /^\/(node_modules|tests|scripts|\.)/.test(path)) { res.statusCode = 404; return res.end(); }
    const f = normalize(join(root, path.endsWith("/") ? path + "index.html" : path === "/admin" || path.startsWith("/lab/") && !extname(path) ? path + "/index.html" : path));
    if (path.startsWith("/admin") || path.startsWith("/lab")) res.setHeader("X-Robots-Tag", "noindex, nofollow, noarchive");
    if (!f.startsWith(root)) { res.statusCode = 403; return res.end(); }
    // ze zdrojů: public/ je jako na Vercelu v kořeni webu (build ho tam zkopíruje), three.js pro /lab z node_modules
    const alt = process.env.DIR ? [] : path.startsWith("/lab/vendor/") ? [normalize(join(root, "node_modules/three/build", path.slice(12)))] : [normalize(join(root, "public", path))];
    for (const file of [f, ...alt]) {
      if (!file.startsWith(root)) continue;
      try { const d = await readFile(file); res.setHeader("Content-Type", TYPES[extname(file)] || "application/octet-stream"); res.setHeader("Cache-Control", "no-cache"); return res.end(d); }
      catch (e) { /* další kandidát */ }
    }
    res.statusCode = 404; res.end("Not found");
  });
}
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const port = +process.env.PORT || 3000;
  devServer().listen(port, () => console.log(`Deepr běží na http://localhost:${port} (Redis: ${process.env.KV_REST_API_URL ? "Upstash" : "v paměti"})`));
}
