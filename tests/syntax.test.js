// Kontrola syntaxe všech skriptů hry (bez spuštění). Spuštění: npm test
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
const root = fileURLToPath(new URL("..", import.meta.url));
// pořadí jako v index.html; dohromady musí jít přeložit jako jeden celek (sdílejí horní const/let)
const FILES = ["data/higher-lower.js", "data/estimates.js", "src/i18n.js", "src/ikony.js", "src/audio.js", "src/rozpoznavani.js", "src/data.js", "src/slouceni.js", "src/denni-pravidla.js", "src/vykreslovani.js", "src/obloha.js", "src/zvirata.js", "src/potapec.js", "src/ui.js", "src/ucet.js", "src/vyzva.js", "src/denni.js", "src/verze.js", "src/rezimy.js"];
const html = readFileSync(root + "index.html", "utf8");
let fail = 0;
for (const f of FILES) { try { new Function(readFileSync(root + f, "utf8")); } catch (e) { fail++; console.log(`✗ ${f}: ${e.message}`); } if (!html.includes(`src="${f}"`)) { fail++; console.log(`✗ ${f} chybí v index.html`); } }
try { new Function(FILES.filter((f) => f.startsWith("src/") && f !== "src/audio.js").map((f) => readFileSync(root + f, "utf8")).join("\n")); } catch (e) { fail++; console.log("✗ skripty dohromady: " + e.message); }
const order = FILES.map((f) => html.indexOf(`src="${f}"`));
if (order.some((x, i) => i && x < order[i - 1])) { fail++; console.log("✗ pořadí skriptů v index.html neodpovídá"); }
// přehled správce: samostatná stránka, nesmí být ve hře odkazovaná
try { new Function(readFileSync(root + "admin/admin.js", "utf8")); } catch (e) { fail++; console.log("✗ admin/admin.js: " + e.message); }
for (const f of ["index.html", ...FILES]) if (/\/admin\b|api\/admin/.test(readFileSync(root + f, "utf8"))) { fail++; console.log(`✗ ${f} odkazuje na /admin`); }
if (!/noindex/.test(readFileSync(root + "admin/index.html", "utf8"))) { fail++; console.log("✗ admin/index.html bez noindex"); }
// laboratoř /lab/…: ES moduly (jen kontrola syntaxe), hra je nesmí načítat ani odkazovat
for (const f of ["config.js", "main.js", "fish3d.js", "splat.js"]) {
  try { execFileSync(process.execPath, ["--check", root + "lab/fish-jump/" + f], { stdio: "pipe" }); } catch (e) { fail++; console.log(`✗ lab/fish-jump/${f}: ${String(e.stderr).trim().split("\n").slice(0, 5).join(" ")}`); }
}
for (const f of ["index.html", ...FILES]) if (/\/lab\/|three\.(module|core)|["']three["']/.test(readFileSync(root + f, "utf8"))) { fail++; console.log(`✗ ${f} odkazuje na /lab nebo three.js`); }
if (!/noindex/.test(readFileSync(root + "lab/fish-jump/index.html", "utf8"))) { fail++; console.log("✗ lab/fish-jump/index.html bez noindex"); }
// žádná emoji v UI ani v datech (ikony jsou vlastní SVG, např. plamen série FLAME v src/ui.js)
const EMOJI = /\p{Extended_Pictographic}/u;
for (const f of ["index.html", "styles.css", "manifest.webmanifest", ...FILES]) readFileSync(root + f, "utf8").split("\n").forEach((l, i) => { const m = l.match(EMOJI); if (m) { fail++; console.log(`✗ ${f}:${i + 1} obsahuje emoji ${m[0]}`); } });
console.log(fail ? `${fail} chyb syntaxe` : "Syntaxe skriptů v pořádku");
process.exit(fail ? 1 : 0);
