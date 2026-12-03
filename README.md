# Ponor – trivia hra do hlubin

Česká trivia hra o ponoru do hlubin. Na úvodní obrazovce si vybereš jeden ze tří režimů – loď, moře, potápěč i seskok do vody jsou pro všechny stejné:

- **Vyšší, nebo nižší?** – dvě věci a otázka („Co má víc obyvatel – Brno, nebo Ostrava?“, „Co váží víc – plejtvák, nebo 10 slonů?“). Ťukneš na jednu z karet. Správně = hlouběji, chyba = −1 bublina kyslíku (máš 3). Hra je nekonečná a postupně přitvrzuje – od lehkých (velký rozdíl, známé věci) přes střední a těžké po expertní; za těžší otázku je víc metrů (×1 / ×1,5 / ×2 / ×3). Každých 6 správných v řadě dá bonusový ponor (série 6, 12, 18…). Občas padne překvapivé srovnání se zajímavostí. Po odpovědi uvidíš obě skutečné hodnoty i zdroj.
- **Odhad** – 10 otázek s číselnou odpovědí („Kolik kostí má dospělý člověk?“). Čím přesnější odhad, tím víc metrů: do ±5 % maximum (1 000 m), 2× vedle asi polovina, 10× vedle kolem 50 m, 100× kolem 20 m, 1 000× pár metrů, dál nic. Číslo můžeš psát i jako „1,5 mil“, „2 tis.“ nebo „3k“.
- **Sonar** – hra si „myslí“ věc (zvíře, jídlo, dopravní prostředek…) a ty hádáš, co to je. Ptáš se ťukáním na otázky ano/ne z nabídky ve skupinách („Je to zvíře?“, „Je to větší než auto?“, „Má to kola?“…) a hned dostaneš odpověď Ano, Ne nebo Částečně. Kdykoli napiš tip – máš tři na každou věc, překlepy a chybějící háčky nevadí. Jednou za věc můžeš použít ping sonaru (první písmeno a počet písmen). Ponor má 10 věcí; každá věc má maximum podle obtížnosti (500 / 750 / 1 000 m) a každá otázka (−5 %), špatný tip (−10 %) i ping (−15 %) ho snižují, neuhodnutá věc dá 0 m. Před ponorem si vybereš sekci (Zvířata, Jídlo a pití, Věci v domácnosti, Doprava, Příroda a místa, Sport, Povolání nebo Mix) a obtížnost (Lehká, Střední, Těžká, Mix).

Každý režim má vlastní rekord a otázky ani věci se neopakují ani mezi hrami (dokud se nevystřídají všechny).

Při prvním spuštění každého režimu se ukáže krátký návod. Na konci hry uvidíš přehled (úspěšnost, série, průměrná odchylka…), jestli padl rekord a výsledek můžeš poslat kamarádům jako text s emoji. V nastavení (ikona na úvodní kartě) jde vypnout animace a vibrace.

## Struktura

```
index.html          stránka hry
styles.css          vzhled (tekuté sklo, HUD, karty)
src/rozpoznavani.js společné konstanty a rozpoznávání tipů (překlepy, diakritika, tvary slov)
src/data.js         paměť a výběr otázek a věcí všech režimů, hodnocení odhadu a bodů Sonaru, ukládání
src/vykreslovani.js oceán na canvasu, živočichové, potápěč, loď a seskok
src/ui.js           karta, HUD, úvodní obrazovka, nastavení, koncová karta, časový pruh
src/sonar.js        režim Sonar
src/rezimy.js       režimy Vyšší, nebo nižší? a Odhad, zvuky a přístupnost
src/audio.js        zvuky generované v prohlížeči (Web Audio), ve výchozím stavu vypnuté
data/higher-lower.js položky režimu Vyšší, nebo nižší? (1 073 položek, 224 překvapivých srovnání)
data/estimates.js   otázky režimu Odhad (841 otázek)
data/sonar.js       věci a otázky režimu Sonar (322 věcí v 7 sekcích, 51 otázek v 9 skupinách)
tests/              kontrola dat, testy režimů, rozpoznávání tipů a výběru věcí (npm test)
```

### Formát dat „Vyšší, nebo nižší?“ (`data/higher-lower.js`)

```js
V: { obyv: ["Co má víc obyvatel?", "obyvatel"], ... },          // veličina: otázka a jednotka
G: [ { v: "obyv", c: "Česko", s: "ČSÚ, 2024", a: 1, min: 1.1,   // skupina položek
       i: [["Brno", 402000], ["Ostrava", 283000], ...] }, ... ]
```

- hra sama skládá páry ze všech položek **stejné veličiny** (i z různých skupin), takže z 1 044 položek vzniknou desítky tisíc otázek,
- `c` = kategorie, `s` = zdroj nebo poznámka (položka může mít vlastní jako třetí prvek), `a: 1` = přibližné hodnoty (ukáže se „~“),
- `min` = nejmenší poměr hodnot, při kterém se dvojice smí zeptat – vždy aspoň 1,05 (rozdíl 5 %), u odhadů víc, aby nevznikaly sporné otázky,
- `y: 1` = hodnota je rok vzniku a porovnává se stáří („Co je starší – iPhone, nebo YouTube?“),
- `f` = známost položek 1–3 (1 = zná každý), `k` / `h` = seznamy výjimek (známější / méně známé). Z poměru hodnot a známosti hra počítá obtížnost otázky,
- `X` = překvapivá srovnání: `["Co je starší?", "let", ["Oxfordská univerzita", 1096], ["Říše Aztéků", 1325], "Zajímavost v jedné větě.", {y: 1}]`.

### Formát otázek „Odhad“ (`data/estimates.js`)

```js
["Zvířata", "Kolik žiraf žije v Africe?", 117000, "žiraf", "odhad GCF, 2020"]
```

kategorie, otázka, skutečná hodnota (kladné číslo), jednotka ve správném tvaru pro tu hodnotu a nepovinná poznámka nebo zdroj, kterou hra ukáže po odpovědi. U odhadovaných čísel zdroj vždy uveď; když si hodnotou nejsi jistý, otázku nepřidávej.

### Formát dat „Sonar“ (`data/sonar.js`)

```js
S: { zv: "Zvířata", jp: "Jídlo a pití", ... },                  // sekce
Q: [ ["Co to je", [["zvire", "Je to zvíře?"], ...]], ... ],      // otázky ve skupinách (záložky v nabídce)
I: [ ["Pes|Pejsek|Psík|Čokl", "zv", 1, "annnn ncnnn cncnn …"], … ] // věc: názvy, sekce, obtížnost 1–3, odpovědi
```

- odpovědi: jeden znak na **každou** otázku v pořadí `Q`, skupiny oddělené mezerou – `a` = ano, `n` = ne, `c` = částečně (sporné, „někdy“, „většinou“); pořadí otázek je v komentáři na začátku souboru,
- žádné dvě věci nesmí mít úplně stejné odpovědi, jinak by je otázkami nešlo rozlišit (hlídá `npm test`, stejně jako to, že odpovědi si neodporují – třeba „vejde se do kapsy“ a zároveň „větší než auto“),
- `|` odděluje různé názvy jedné věci (první se zobrazuje); hra snese překlepy, chybějící diakritiku i jiné tvary slova, ale přesný název jiné věci nikdy neuzná („kočka“ ≠ kočár),
- lehké = běžné věci (pes, jablko, auto), těžké = méně obvyklé, ale pořád známé (pásovec, karambola, vznášedlo); v každé sekci je zhruba stejně lehkých, středních a těžkých věcí,
- v konkrétní sekci hra nabízí jen otázky, které v ní něco rozlišují (zvířatům se neukáže „Má to kola?“), v Mixu všechny.

## Spuštění na počítači

```bash
npm run dev          # spustí hru na lokálním serveru
npm test             # syntaxe skriptů, kontrola dat, testy režimů, rozpoznávání tipů a výběru věcí
```

Pak otevři adresu, kterou příkaz vypíše (obvykle http://localhost:3000).

## Nasazení na web (Vercel, zdarma)

1. Nahraj složku na GitHub (nový repozitář).
2. Na [vercel.com](https://vercel.com) se přihlas přes GitHub → **Add New → Project** → vyber repozitář → **Deploy**. Nic dalšího nastavovat nemusíš.
3. Hra běží na adrese typu `tvuj-projekt.vercel.app` – tu pošli kamarádům.

## Ukládání

Rekordy (zvlášť pro každý režim), paměť odehraných otázek a věcí a nastavení se ukládají v prohlížeči každého hráče (localStorage), ne k účtu. Safari maže data webů, které týden neotevřeš – hra proto žádá o trvalé úložiště, ale zaručené to není. Hra je čistě statická: nepotřebuje server ani API klíč.
