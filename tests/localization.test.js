// Hlídá, aby se v angličtině a němčině nezobrazovaly otázky vztažené k Česku (vzdálenosti od Prahy, ceny v korunách,
// česká města, řeky, památky, firmy, osobnosti, údaje „v Česku“ …). Prochází všechny texty, které hráč v daném jazyce uvidí:
// otázku, názvy, jednotky, poznámky, zdroje a zajímavosti režimů „Vyšší, nebo nižší?“ i „Odhad“.
// Česká témata patří do češtiny (příznak l:"cs"); pro EN/DE se dělá lokalizovaná náhrada (např. „dál od Londýna / Berlína“).
// Výjimka (ALLOW) je jen pro položky, které cizinec běžně zná a které nejsou vztažené k Česku – vždy s důvodem.
// Spuštění: npm test
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const LANGS = ["cs", "en", "de"];
const L10N = (s, l) => { s = String(s ?? ""); if (!s.includes("|")) return s; return s.split("|")[LANGS.indexOf(l)] ?? ""; };
const L10B = (s) => { s = String(s ?? ""); if (!s.includes("|")) return s; const p = s.split("|"); return p[0] || p[1] || p[2] || ""; };

// znaky češtiny, které se v angličtině ani němčině nevyskytují (ě ř ů ť ď ň)
const CZ_CHARS = "[ěřůťďňĚŘŮŤĎŇ]";
const COMMON = "Kč|\\bCZK\\b|Škoda|Kofola|Becherovka|Budvar|Masaryk|Václav Havel|Smetana|Jágr|Železný|Vltava|Brno\\b|Ostrava|Plzeň|Pilsner Urquell|Krkonoše|Šumava|Sněžka|Petřín|Vyšehrad|Karlštejn|Český|Česk|Morav|" + CZ_CHARS;
const PATTERNS = {
  en: new RegExp("\\bPrague\\b|Czech|Bohemia|\\bkorun|\\bkoruna|Czech crown|Karlovy Vary|Charles Bridge|Pilsen\\b|Moldau|" + COMMON, "i"),
  de: new RegExp("\\bPrag(er|s)?\\b|Tschech|Böhm|Mähr|Moldau|Brünn|Pilsen\\b|Karlsbad|Karlsbrücke|Riesengebirge|Schneekoppe|Kronen\\b|" + COMMON, "i"),
};

// Výjimky: klíč → důvod. Klíče: „hl:<veličina>:<výchozí název>“, „x:<výchozí A> × <výchozí B>“, „est:<výchozí otázka>“.
const ALLOW = {
  // Praha a Česko jako běžná položka ve světových srovnáních (obyvatelé, rozloha, poloha, délka dne, počasí) – nejde o české reálie
  "hl:mesto:Praha": "evropská metropole mezi světovými městy",
  "hl:obyv:Česko": "stát mezi státy světa",
  "hl:rozloha:Česko": "stát mezi státy světa",
  "hl:sever:Praha": "zeměpisná šířka evropské metropole",
  "hl:cerven:Praha": "délka dne v evropské metropoli",
  "hl:prosinec:Praha": "délka dne v evropské metropoli",
  "hl:cervenec:Praha": "teplota v evropské metropoli",
  "hl:svit:Praha": "slunečné hodiny v evropské metropoli",
  "est:Kolik obyvatel má Česko?": "stát mezi státy světa",
  "est:Kolik obyvatel má Praha?": "evropská metropole",
  "est:Kolik kilometrů čtverečních má Česko?": "stát mezi státy světa",
  "est:Kolik hodin uplyne v Praze 21. června od východu do západu Slunce?": "délka dne v evropské metropoli",
  "est:Kolik hodin uplyne v Praze 21. prosince od východu do západu Slunce?": "délka dne v evropské metropoli",
  "est:Jaká je v Praze v červenci průměrná nejvyšší denní teplota?": "teplota v evropské metropoli",
  // náhrada za „dál od Prahy“: Praha je tu jen jedna z cílových destinací
  "hl:londyn:Prague": "jedna z destinací ve vzdálenosti od Londýna",
  "hl:berlin:Prag": "jedna z destinací ve vzdálenosti od Berlína",
  // mezinárodně známé: Škoda je běžné auto v celé Evropě, Železného rekord je platný světový rekord
  "hl:vykon:Škoda Octavia (1.5 TSI)": "běžné auto v celé Evropě",
  "hl:hmot:Škoda Octavia": "běžné auto v celé Evropě",
  "hl:delka:Škoda Octavia": "běžné auto v celé Evropě",
  "x:Jazyk plejtváka obrovského × Škoda Octavia": "běžné auto v celé Evropě",
  "hl:delka:Světový rekord v hodu oštěpem (Jan Železný)": "platný světový rekord",
  "x:Fotbalové hřiště × Rekordní hod oštěpem Jana Železného": "platný světový rekord",
  "est:Kolik metrů měří světový rekord Jana Železného v hodu oštěpem?": "platný světový rekord",
};

const hits = new Map(); // klíč → [{lang, text}]
const seenKeys = new Set();
const check = (key, langs, texts) => {
  for (const l of langs) {
    // nepovinná pole (jednotka "", zdroj, poznámka) se nezobrazí; povinný text prázdný v jazyce = otázka se v něm nezobrazí
    const t = texts.map((s) => (s == null || s === "" ? " " : L10N(s, l)));
    if (t.some((s) => !s)) continue;
    const s = t.join(" ¦ ");
    if (PATTERNS[l].test(s)) { seenKeys.add(key); if (!ALLOW[key]) (hits.get(key) || hits.set(key, []).get(key)).push(`${l}: ${s}`); }
  }
};
const langsOf = (l) => String(l || "").trim().split(/\s+/).filter((x) => x === "en" || x === "de");

// ---------- Vyšší, nebo nižší? ----------
const window = {};
new Function("window", readFileSync(root + "data/higher-lower.js", "utf8"))(window);
const HL = window.KRILLION_HL;
for (const g of HL.G) {
  const [q, unit] = HL.V[g.v];
  for (const [n, , note] of g.i) check(`hl:${g.v}:${L10B(n)}`, langsOf(g.l), [q, unit, g.s, n, note]);
}
for (const [q, unit, A, B, fact, o = {}] of HL.X) check(`x:${L10B(A[0])} × ${L10B(B[0])}`, langsOf(o.l), [q, unit, A[0], B[0], fact]);

// ---------- Odhad ----------
new Function("window", readFileSync(root + "data/estimates.js", "utf8"))(window);
for (const [, l, q, , unit, note] of window.KRILLION_EST) check(`est:${L10B(q)}`, langsOf(l), [q, unit, note]);

const errs = [];
for (const [k, list] of hits) errs.push(`${k}\n    ${list.join("\n    ")}`);
for (const k of Object.keys(ALLOW)) if (!seenKeys.has(k)) errs.push(`výjimka „${k}“ už nic nepokrývá – smaž ji z ALLOW`);
if (errs.length) {
  console.error("✗ V angličtině nebo němčině se zobrazuje otázka vztažená k Česku.\n  Dej jí l:\"cs\" (a pro EN/DE přidej lokalizovanou náhradu), nebo ji s důvodem přidej do ALLOW v tests/localization.test.js:\n");
  for (const e of errs) console.error("✗ " + e);
  console.error(`\n${errs.length} chyb`);
  process.exit(1);
}
console.log(`Lokalizace v pořádku: v EN/DE žádné české reálie (${Object.keys(ALLOW).length} schválených výjimek)`);
