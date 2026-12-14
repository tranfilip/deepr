# Deepr – kvíz, který tě vezme do hloubky

Hra běží na **[playdeepr.app](https://playdeepr.app)**.

Deepr je trivia hra o ponoru do hlubin v češtině, angličtině a němčině. Na úvodní obrazovce si vybereš jeden ze dvou režimů – loď, moře, potápěč i seskok do vody jsou pro všechny stejné:

- **Vyšší, nebo nižší?** – dvě věci a otázka („Co má víc obyvatel – Brno, nebo Ostrava?“, „Co váží víc – plejtvák, nebo 10 slonů?“). Ťukneš na jednu z karet. Správně = hlouběji, chyba = −1 bublina kyslíku (máš 3). Hra je nekonečná a postupně přitvrzuje – od lehkých (velký rozdíl, známé věci) přes střední a těžké po expertní; za těžší otázku je víc metrů (×1 / ×1,5 / ×2 / ×3). Každých 6 správných v řadě dá bonusový ponor (série 6, 12, 18…). Občas padne překvapivé srovnání se zajímavostí. Po odpovědi uvidíš obě skutečné hodnoty i zdroj.
- **Odhad** – 10 otázek s číselnou odpovědí („Kolik kostí má dospělý člověk?“). Čím přesnější odhad, tím víc metrů: do ±5 % maximum (1 000 m), 2× vedle asi polovina, 10× vedle kolem 50 m, 100× kolem 20 m, 1 000× pár metrů, dál nic. Číslo můžeš psát i jako „1,5 mil“, „2 tis.“ nebo „3k“.

Každý režim má vlastní rekord a otázky se neopakují ani mezi hrami (dokud se nevystřídají všechny).

- **Denní ponor** – karta nahoře na úvodní obrazovce: každý den nová hádanka (Deepr #1, #2…, nová o půlnoci podle času zařízení) – 6 otázek Odhadu od lehkých po těžké, stejné pro všechny hráče a jen jeden pokus. Metry se sčítají. Na výsledku uvidíš, kolik procent hráčů jsi předčil, pořadí, průměr dne, rozložení hloubek všech hráčů, u každé otázky, kolik hráčů bylo dál od správné odpovědi, a kamarády ze soupeřů ve výzvách (srovnání se ukáže od 10 hráčů). Série dní 🔥 se přeruší vynechaným dnem; bez účtu zůstává v zařízení, s účtem na všech zařízeních. Otázky jsou jen mezinárodní (nic vázaného na konkrétní zemi) a v Denním ponoru se nikdy nezopakují.

Při prvním spuštění každého režimu se ukáže krátký návod. Na konci hry uvidíš přehled (úspěšnost, série, průměrná odchylka…), jestli padl rekord a výsledek můžeš poslat kamarádům jako text s emoji. V nastavení (ikona na úvodní kartě) jde přepnout jazyk (CZ / EN / DE) a vypnout animace a vibrace.

## Účty a výzvy

- **Účet je nepovinný.** Tlačítko „Přihlásit se“ vlevo nahoře: registrace (jméno 3–20 znaků, heslo aspoň 6 znaků) ukáže jednorázový záchranný kód `XXXX-XXXX-XXXX` – bez něj zapomenuté heslo obnovit nejde. Přihlášený hráč má rekordy, počty her, paměť odehraných otázek a jazyk na všech zařízeních; po přihlášení se data zařízení s účtem sloučí (rekordy = maximum, historie = sjednocení), nic se neztratí. Hraje se i offline, synchronizace proběhne po připojení. V nastavení: změna hesla, odhlášení, smazání účtu.
- **Vyzvat kamaráda** (úvodní obrazovka): vybereš režim a dostaneš kód o 6 znacích (a odkaz `…/?kod=K7M4Q2`). Kamarádi zadají kód přes **Mám kód** (stačí přezdívka, účet není potřeba). V lobby zakladatel stiskne Start, všichni dostanou odpočet 3-2-1 a hrají naráz se stejnými otázkami – soupeře vidíš jako průhledného potápěče s cedulkou a v panelu vlevo dole. Kdo přijde později (výzva platí 7 dní), hraje proti „duchům“ těch, kdo už dohráli, ve stejném tempu. Nakonec tabulka a tlačítko **Odveta**. Výzvy se nepočítají do rekordů ani paměti otázek; každý hraje výzvu jen jednou, nejvýš 20 hráčů.

## Jazyky

Hra je česky, anglicky a německy. Při první návštěvě se jazyk zvolí podle prohlížeče (jinak čeština) a uloží se; v nastavení jde přepnout hned, bez načtení stránky. Rekordy ani paměť odehraných otázek se při změně jazyka neztratí – otázky mají stejné ID ve všech jazycích.

Otázky o českých reáliích (české seriály, osobnosti, firmy, místní zvyklosti) se v angličtině a němčině nezobrazují; místo nich mají tyto jazyky zhruba stejný počet otázek o věcech, které znají Angličané a Němci. Čísla se píšou i čtou podle jazyka (1 500,5 / 1,500.5 / 1.500,5), metry zůstávají všude.

| | čeština | angličtina | němčina |
|---|---:|---:|---:|
| Vyšší, nebo nižší? – položky | 2 847 | 2 864 | 2 868 |
| Vyšší, nebo nižší? – překvapivá srovnání | 224 | 222 | 222 |
| Odhad – otázky | 1 704 | 1 705 | 1 705 |

## Struktura

```
index.html          stránka hry
styles.css          vzhled (tekuté sklo, HUD, karty)
src/i18n.js         slovníky textů rozhraní (cs/en/de), výběr a přepnutí jazyka, formát čísel
src/rozpoznavani.js společné konstanty (zóny hloubky, pomocné funkce)
src/data.js         paměť a výběr otázek obou režimů, hodnocení odhadu, ukládání
src/vykreslovani.js oceán na canvasu (voda, kaustiky, paprsky, krajina), hladina, loď a seskok
src/zvirata.js      živočichové: ryby, hejna (boids), větší zvířata, bioluminiscence, velryby
src/potapec.js      potápěč s kostrou a výstrojí, dech a bubliny, duchové soupeřů
src/ui.js           karta, HUD, úvodní obrazovka, nastavení, koncová karta, časový pruh
src/slouceni.js     sloučení herních dat zařízení a účtu (sdílí ho prohlížeč i server)
src/ucet.js         účet: přihlášení, registrace, obnova hesla, synchronizace
src/vyzva.js        výzvy kamarádům: lobby, živé sledování soupeřů, duchové, tabulka
src/denni-pravidla.js pravidla Denního ponoru (výběr otázek, hodnocení, souhrn) pro prohlížeč i server
src/denni.js        Denní ponor: karta na úvodu, hra, výsledek, série dní
src/rezimy.js       režimy Vyšší, nebo nižší? a Odhad, zvuky a přístupnost
src/audio.js        zvuky generované v prohlížeči (Web Audio), ve výchozím stavu vypnuté
data/higher-lower.js položky režimu Vyšší, nebo nižší? ve třech jazycích
data/estimates.js   otázky režimu Odhad ve třech jazycích
api/                serverové funkce Vercelu: auth.js (účty), sync.js (synchronizace), challenge.js (výzvy), daily.js (Denní ponor)
api/_lib/           společný kód backendu (Redis, hesla, sezení, limity, filtr jmen) a Redis v paměti pro testy
scripts/dev-server.js lokální server: statické soubory + /api, bez proměnných běží s Redisem v paměti
scripts/fps-bench.js měření plynulosti oceánu (iPhone 13 v Playwrightu, zpomalené CPU): node scripts/fps-bench.js 4
tests/              kontrola dat, testy režimů, střídání otázek, výzev, Denního ponoru a endpointů (npm test), e2e v prohlížeči (npm run test:e2e)
```

### Formát dat „Vyšší, nebo nižší?“ (`data/higher-lower.js`)

```js
V: { obyv: ["Co má víc obyvatel?|Which has more people?|Wo leben mehr Menschen?", "obyvatel|people|Einwohner"], ... },
G: [ { v: "obyv", c: "Česko", s: "ČSÚ, 2024|…|…", a: 1, min: 1.1, l: "cs",          // skupina položek
       i: [["Brno", 402000], ["Ostrava", 283000], ...] }, ... ]
```

- texty jsou ve tvaru `"česky|anglicky|německy"`; bez svislítka je text stejný ve všech jazycích, prázdná část znamená, že v tom jazyce položka není,
- `l` = jazyky skupiny: `"cs en de"`, `"cs"` (české reálie) nebo `"en de"` (náhrada za ně v angličtině a němčině),
- hra sama skládá páry ze všech položek **stejné veličiny** (i z různých skupin), takže z necelých 3 000 položek vzniknou desítky tisíc otázek,
- `c` = kategorie, `s` = zdroj nebo poznámka (položka může mít vlastní jako třetí prvek), `a: 1` = přibližné hodnoty (ukáže se „~“),
- `min` = nejmenší poměr hodnot, při kterém se dvojice smí zeptat – vždy aspoň 1,05 (rozdíl 5 %), u odhadů víc, aby nevznikaly sporné otázky,
- `y: 1` = hodnota je rok vzniku a porovnává se stáří („Co je starší – iPhone, nebo YouTube?“),
- `f` = známost položek 1–3 (1 = zná každý), `k` / `h` = seznamy výjimek (známější / méně známé). Z poměru hodnot a známosti hra počítá obtížnost otázky,
- `X` = překvapivá srovnání: `["Co je starší?|Which is older?|Was ist älter?", "let|years|Jahre", ["Oxfordská univerzita|University of Oxford|Universität Oxford", 1096], [...], "Zajímavost.|Fact.|Fakt.", {y: 1, l: "cs en de"}]`.

### Formát otázek „Odhad“ (`data/estimates.js`)

```js
["Zvířata", "cs en de", "Kolik žiraf žije v Africe?|How many giraffes live in Africa?|Wie viele Giraffen leben in Afrika?", 117000, "žiraf|giraffes|Giraffen", "odhad GCF, 2020|GCF estimate, 2020|GCF-Schätzung, 2020"]
```

kategorie (interní), jazyky (`"cs en de"`, `"cs"`, `"en de"`), otázka, skutečná hodnota (kladné číslo), jednotka ve správném tvaru pro tu hodnotu a nepovinná poznámka nebo zdroj, kterou hra ukáže po odpovědi. Čísla v poznámkách piš podle jazyka (1 500 / 1,500 / 1.500). U odhadovaných čísel zdroj vždy uveď; když si hodnotou nejsi jistý, otázku nepřidávej.

## Spuštění na počítači

```bash
npm install
npm run dev          # spustí hru i /api na lokálním serveru (bez proměnných s Redisem v paměti)
npm test             # syntaxe skriptů, data, režimy, střídání otázek, výzvy, endpointy
npm run test:e2e     # celý průběh v prohlížeči (Playwright): účty na dvou zařízeních, živá výzva, duch, prošlý kód
```

Pak otevři adresu, kterou příkaz vypíše (obvykle http://localhost:3000). Účty i výzvy fungují lokálně taky, data se ale po vypnutí serveru ztratí.

## Nasazení na web (Vercel, zdarma)

1. Nahraj složku na GitHub (nový repozitář).
2. Na [vercel.com](https://vercel.com) se přihlas přes GitHub → **Add New → Project** → vyber repozitář → **Deploy**.
3. Pro účty a výzvy připoj v projektu **Storage → Upstash Redis** (free tier stačí). Vercel nastaví proměnné `KV_REST_API_URL` a `KV_REST_API_TOKEN`. Nepovinně přidej `CHALLENGE_SECRET` (náhodný řetězec na podepisování tokenů výzev; jinak se odvodí z tokenu Redisu). Funkce běží ve Frankfurtu (`vercel.json` → `fra1`).
4. Vercel při nasazení spustí `npm run build` (`vercel.json` → výstup `dist/`): soubory dostanou hash v názvu a `/version.json` novou verzi. Otevřená hra si verzi hlídá a po nasazení se sama obnoví, jakmile hráč nehraje (úvod, výsledky, skrytá záložka).
5. Hra běží na adrese typu `tvuj-projekt.vercel.app`; ostrá verze je na vlastní doméně [playdeepr.app](https://playdeepr.app). Odkazy na výzvy a sdílení berou adresu z `window.location.origin`, takže fungují na jakékoli doméně. Absolutní `og:url`/`og:image` v `index.html` míří na playdeepr.app.

## Ukládání

Hra se dřív jmenovala Ponor (a ještě dřív Krillion). Interní klíče úložiště (`krillion-*` v localStorage, klíče v Redisu, cookie `pn_s`) zůstávají beze změny, aby hráčům nezmizely účty, rekordy ani výzvy.


Rekordy (zvlášť pro každý režim), paměť odehraných otázek a nastavení včetně jazyka se ukládají v prohlížeči každého hráče (localStorage). Safari maže data webů, které týden neotevřeš – hra proto žádá o trvalé úložiště, ale zaručené to není. Přihlášenému hráči se data navíc ukládají k účtu (Upstash Redis), takže o ně nepřijde.

Hesla a záchranné kódy jsou v databázi jen jako hash (scrypt se solí), přihlášení drží náhodný token v cookie `HttpOnly; Secure; SameSite=Lax` na 90 dní (v databázi jen jeho hash). Pokusy o přihlášení jsou omezené podle IP i jména.

Spotřeba Redisu (free tier 500 000 příkazů měsíčně): běžná hra přihlášeného hráče ~3 příkazy (synchronizace), přihlášení/registrace ~3–5, jeden hráč v živé výzvě ~100 (polling každé 2 s = 1 příkaz na celou výzvu, průběh = 1 příkaz na odpověď).
