// Deepr – build pro Vercel (npm run build → dist/): skripty a styly dostanou do názvu hash obsahu
// (src/ui.3fa9c2b1.js), index.html na ně odkáže a dostane verzi, která se zapíše i do /version.json.
// Hra si /version.json hlídá (src/verze.js) a po nasazení se sama obnoví. Hlavičky cache jsou ve vercel.json:
// index.html a version.json bez cache, soubory s hashem v názvu na rok (immutable).
// Lokálně: npm run build, pak např. DIR=dist npm run dev.
import { createHash } from "node:crypto";
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { validateData } from "./validate-data.js";

const root = fileURLToPath(new URL("..", import.meta.url));
const out = join(root, "dist");
const hash = (b, n = 10) => createHash("sha256").update(b).digest("hex").slice(0, n);
// nejdřív validace herních dat: chyba (chybějící překlad, duplicita, jednotka, poměr, obtížnost, zdroj) = build selže
{
  const { errors } = validateData(root);
  if (errors.length) {
    for (const e of errors) console.error("✗ " + e);
    console.error(`\nbuild: validace dat selhala (${errors.length} chyb), nic se nesestavilo`);
    process.exit(1);
  }
}
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });

let html = readFileSync(join(root, "index.html"), "utf8");
const hashed = [];
// každý místní skript a styl z index.html → kopie s hashem obsahu v názvu
html = html.replace(/(<script[^>]*\ssrc="|<link[^>]*\shref=")([^"/:][^":]*\.(?:js|css))"/g, (all, pre, f) => {
  const src = join(root, f);
  if (!existsSync(src)) throw new Error("build: chybí " + f);
  const b = readFileSync(src), name = f.replace(/\.(js|css)$/, `.${hash(b)}.$1`);
  mkdirSync(dirname(join(out, name)), { recursive: true });
  writeFileSync(join(out, name), b);
  hashed.push(name);
  return `${pre}${name}"`;
});
if (!hashed.length) throw new Error("build: v index.html nejsou žádné skripty");
// ostatní statické soubory beze změny názvu (krátká cache, viz vercel.json)
for (const f of ["icon.svg", "apple-touch-icon.png", "icon-512.png", "og-image.png", "manifest.webmanifest", "robots.txt", "admin", "fonts"]) cpSync(join(root, f), join(out, f), { recursive: true });
// public/ = soubory v kořeni webu (např. /fish/shad.png), stejně jako v npm run dev
if (existsSync(join(root, "public"))) cpSync(join(root, "public"), out, { recursive: true });

// laboratoř /lab/…: samostatné testovací stránky, hlavní hra je nenačítá. Moduly se sbalí esbuildem
// (three.js se přibalí a rozdělí do líně načítaného kusu), import map pro vývoj ze zdrojů se z HTML odstraní.
{
  const { build } = await import("esbuild");
  for (const page of ["fish-jump"]) {
    const dir = join(root, "lab", page), to = join(out, "lab", page);
    mkdirSync(to, { recursive: true });
    await build({
      entryPoints: [join(dir, "main.js")], bundle: true, splitting: true, format: "esm", minify: true,
      target: ["es2020", "safari15"], outdir: to, entryNames: "[name]", chunkNames: "chunks/[name]-[hash]",
      legalComments: "eof", logLevel: "warning",
    });
    const page_html = readFileSync(join(dir, "index.html"), "utf8").replace(/\s*<!--[^>]*-->\s*<script type="importmap">[\s\S]*?<\/script>/, "");
    if (page_html.includes("importmap")) throw new Error("build: lab/" + page + " – import map se nepodařilo odstranit");
    writeFileSync(join(to, "index.html"), page_html);
  }
}

// verze = hash výsledného obsahu: nové nasazení se stejnými soubory hráče zbytečně neobnoví
const sha = (process.env.VERCEL_GIT_COMMIT_SHA || "").slice(0, 7);
const v = hash(html + hashed.join(","), 12);
if (!html.includes('<meta name="deepr-version" content="dev">')) throw new Error("build: index.html bez <meta name=\"deepr-version\">");
html = html.replace('<meta name="deepr-version" content="dev">', `<meta name="deepr-version" content="${v}">`);
writeFileSync(join(out, "index.html"), html);
writeFileSync(join(out, "version.json"), JSON.stringify({ v, sha, built: new Date().toISOString() }) + "\n");
// sitemap pro vyhledávače: jen hlavní stránka (ne /admin), lastmod = datum buildu
writeFileSync(join(out, "sitemap.xml"), `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url><loc>https://playdeepr.app/</loc><lastmod>${new Date().toISOString().slice(0, 10)}</lastmod></url>
</urlset>
`);
console.log(`Deepr build ${v}${sha ? " (" + sha + ")" : ""}: ${hashed.length} souborů s hashem → dist/`);
