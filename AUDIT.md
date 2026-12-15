# Audit hry Deepr (15. 12. 2026)

Celková kontrola kódu, API a hry v prohlížeči. **Nic se neopravovalo**, tenhle soubor je jen seznam nálezů.

## Jak se kontrolovalo

- `npm test` prošel, `npm run build` prošel (20 souborů s hashem), `npm run test:e2e` prošel (81 s).
- Vlastní průchod v Playwrightu (lokální server s Redisem v paměti), u každé kombinace **iPhone SE (320 × 568), iPhone 13, desktop 1280 × 800** × **cs / en / de**: úvod, nastavení, všechny 3 návody, přihlášení, registrace (i prázdný formulář), záchranný kód, přehled účtu, nová výzva, „Mám kód“ (i neexistující kód), celá hra Vyšší/nižší a Odhad (včetně neplatného a prázdného tipu a násobitelů), celý Denní ponor, výsledky a návrat na úvod. Běh s vypnutými animacemi pro všech 9 kombinací, s animacemi pro iPhone 13 cs/de. U každé obrazovky se kontrolovaly chyby konzole a sítě, prvky mimo okno, přetékající text a tlačítka, syrové klíče `I18N`, čeština v en/de, `undefined`/`NaN` a jestli se úvod vejde bez posouvání.
- Offline, pomalá síť (API zpožděné o 20 s), poškozený a zablokovaný `localStorage`, adresy `?kod=abc`, `?kod=ZZZZZZ` a `?vz=…`.
- axe-core (přístupnost) na 7 obrazovkách × 2 zařízení, pořadí Tab na úvodu.
- `/admin` s heslem na desktopu i iPhonu.
- Statická analýza: nepoužívaná jména v `src/`, nepoužívané klíče `I18N`, kódy chyb API bez překladu, nepoužívané CSS třídy a `@keyframes`, designové hodnoty ve `styles.css`, velikosti souborů (gzip), načtení na škrcené síti.
- Kontrola dat otázek skripty (tvary jednotek, data s rokem, formulace veličin) a namátkou ručně.

**Co v pořádku:** v žádném běhu nebyla chyba JS ani chyba v konzoli (kromě očekávaného 404 na `/_vercel/insights/script.js` lokálně a 404 u neexistujícího kódu výzvy), nikde se neobjevil syrový klíč překladu, `undefined`/`NaN` ani čeština v en/de. Úvod se všude vešel bez posouvání. Hesla a záchranné kódy jsou ve scryptu, tokeny sezení jen jako sha256, cookie `HttpOnly; Secure; SameSite`, `readJson` hlídá velikost i `Content-Type`, všechna jména hráčů a hodnoty z dat jdou přes `esc()`/`textContent`. Limit registrací z IP funguje (v testu vrátil 429). Hra Vyšší/nižší i Odhad jde offline dohrát a poškozený `localStorage` hru nerozbije.

**Co se netestovalo:** skutečné iOS Safari a Android (jen emulace v Chromiu), produkční Upstash a Vercel (hlavičky, komprese, CSP), měření FPS (`scripts/fps-bench.js`, `perf-trace.js`) a kontrast nad pohyblivým canvasem (axe ho nad canvasem neumí spočítat).

---

## Kritické

### K1. Hra se vůbec nespustí, když prohlížeč blokuje `localStorage`
- **Kde:** `src/i18n.js:357` (`typeof localStorage` stojí mimo `try`), dál `src/data.js` (`loadModes(localStorage)`), `src/ui.js` (`let ms=loadModes(localStorage)`), `src/ucet.js` (`ACC`, `ANON`), `src/denni.js` (`DL`), `src/verze.js` (`sessionStorage`).
- **Co se děje:** když `window.localStorage` vyhodí `SecurityError` (Safari s volbou „Blokovat všechna cookies“, některé vestavěné prohlížeče aplikací, sandboxovaný iframe), spadne už `src/i18n.js`. Za ním padají všechny další skripty (`LANG is not defined`, `SET is not defined`, `HL_O2 before initialization`…) a hráč vidí jen prázdnou stránku. V testu se úvod nezobrazil vůbec.
- **Oprava:** jeden bezpečný obal úložiště v prvním skriptu (`src/i18n.js`), například `const LS = (() => { try { const s = window.localStorage; s.getItem("x"); return s; } catch (e) { return memStorage(); } })()`, kde náhradní úložiště drží data v paměti. Všude místo `localStorage` a `sessionStorage` používat `LS`/`SS`. Přidat test do `tests/syntax.test.js` nebo e2e: stránka s `localStorage`, který vyhazuje výjimku, musí ukázat úvod.

---

## Střední

### S1. Denní ponor: správné odpovědi chodí do prohlížeče předem, včetně zítřejší hádanky
- **Kde:** `api/daily.js:31` (GET `?n=`), `api/_lib/daily.js` (`rowsOf` vrací `v` a poznámku), `nOk(n, now, 2)` povolí `n` až o den dopředu.
- **Co se děje:** `GET /api/daily?n=2` vrátí všech 6 otázek i se správnou hodnotou (ověřeno v síti). Každý ji uvidí v DevTools a zahraje 6× „Přesně!“. Percentil, „blíž než X %“, průměr dne a žebříček kamarádů se tím dají snadno zkreslit. `n = dnes + 1` (kvůli pásmu UTC+14) navíc dovolí stáhnout odpovědi na zítřek o den dřív.
- **Oprava:** GET posílá jen texty, jednotku a obtížnost. Hodnotu a poznámku vrací server až po odpovědi: nová akce `POST {action:"ans", n, i, g}` uloží tip (HSET do rozehraného pokusu) a vrátí `v` a poznámku. `done` pak jen uzavře pokus z uložených tipů. Dopředu povolit jen hádanku, kterou podle `Date` klienta už někde na světě začala (s pásmem 14 h) a nevracet ji dřív, než je potřeba.

### S2. Výzvy: výsledek hlásí klient, takže se dá podvádět v sériích a bilanci „Soupeři“
- **Kde:** `api/challenge.js:203` (`prog`) a `checkLog`.
- **Co se děje:** server kontroluje jen to, že záznam dává smysl (body, životy, pořadí, čas). Jestli byla odpověď správně, (`ok`) ale posílá klient. Kdo pošle `ok=1` s rozumnými časy, vyhraje každou výzvu, série odvet (`s:<SID>`) i bilanci `vs:`. Po dohrání (`e=1`) navíc platný token dovolí poslat další `prog` a přepsat vlastní výsledek, i když už je výzva vyhodnocená (`dn`). Tabulka pak neodpovídá skóre série.
- **Oprava:** server má data (`api/_lib/okno.js`) i seed, takže otázky výzvy (`chPickHL`/`chPickEst` jsou deterministické) může spočítat sám. Klient by posílal jen volbu (0/1) nebo tip a server by vyhodnotil `ok` a hloubku, podobně jako u Denního ponoru. Po `e=1` další `prog` odmítnout. Na tenhle stav stačí pole `e:<hráč>` přes HSETNX, nebo HMGET `p:<hráč>` jen tehdy, když přijde `e`.

### S3. Tlačítka na konci hry jsou na úzkém telefonu oříznutá
- **Kde:** `styles.css:199` (`.erow .btn{flex:1 1 150px;min-width:0;…}`), koncová karta `endCard` v `src/ui.js`.
- **Co se děje:** na šířce 320 px je text tlačítek oříznutý bez trojtečky: „Ponořit se zno…“ (cs, 151 > 115 px), „Neu abtauche…“ a „Anderer Modu…“ (de). Stejně by to vypadalo na zařízeních typu Galaxy Fold (280 px).
- **Oprava:** pod ~360 px dát tlačítka pod sebe (`flex-wrap:wrap` a `flex-basis:100%`), případně povolit zalomení na dva řádky (`white-space:normal`) a zmenšit vodorovný padding. Po opravě ověřit 320–430 px ve všech jazycích.

### S4. Tlačítko zvuku překrývá HUD (série a plamínek)
- **Kde:** `styles.css:136` (`.sndb` vpravo nahoře, `z-index:4`) a `styles.css:47` (`.hud` je na střed přes celou šířku).
- **Co se děje:** ve hře Vyšší/nižší je na iPhonu SE počítadlo série (plamínek, číslo, „1/5“) pod kulatým tlačítkem zvuku úplně schované. Na iPhonu 13 tlačítko zasahuje do okraje pilulky HUD.
- **Oprava:** na úzkých displejích dát HUD pravý okraj podle šířky tlačítka (`padding-right: calc(44px + 12px + env(safe-area-inset-right))` u `.hud`), nebo přesunout tlačítko zvuku do HUD či vlevo. Případně u `max-width:400px` zmenšit bubliny.

### S5. Požadavky na API nemají timeout a pomalá síť nedává žádnou zpětnou vazbu
- **Kde:** `src/ucet.js:8` (`api()`), `src/denni.js:38` (`startDaily`).
- **Co se děje:** při API zpožděném o 20 s zůstalo tlačítko „Přihlásit se“ ve stavu `busy` bez hlášky. Klik na „Ponořit se“ v návodu Denního ponoru (otázky se ještě nestáhly) neudělal nic viditelného, protože „točítko“ dostane jen `#dlgo`, které v návodu už není. Při zaseknutém spojení (mobilní síť, captive portal) to takhle zůstane navždy. Když hra po doběhnutí požadavku spustí Odhad, fokus už není v tapnutí, takže iOS neotevře klávesnici.
- **Oprava:** v `api()` použít `AbortController` s timeoutem (např. 10 s, u `daily`/`sync` 15 s), po vypršení vyhodit `{code:"net"}`. V `startDaily` ukázat stav načítání i na tlačítku `#hgo` a po chybě toast. Když nejsou otázky Denního ponoru stažené, nespouštět hru po odpovědi, ale nabídnout „Zkusit znovu“ (nové tapnutí = klávesnice na iOS).

### S6. První načtení: 1,3 MB dat blokuje první vykreslení
- **Kde:** `index.html` (synchronní `<script src="data/…">` na začátku), `scripts/build.js` (bez minifikace), `data/estimates.js` (766 kB), `data/higher-lower.js` (467 kB).
- **Co se děje:** hráč stáhne a zparsuje data všech tří jazyků (gzip ~143 + 155 kB), než se ukáže cokoli z hry. Lokálně se škrcením 1,6 Mbit/s / 150 ms (dev server bez komprese) byl úvod interaktivní až po 9,5 s a první vykreslení přišlo po 2,2 s. Na Vercelu s kompresí to bude kolem 2–3 s, na slabém telefonu přidá další čas parsování.
- **Oprava:**
  1. Build rozdělí data po jazycích (`data/est.cs.<hash>.js` …): u Odhadu je to gzip ~50 kB místo 143 kB, tedy úspora ~65 %. Stabilní ID (`hid` z `L10B`) build spočítá předem a uloží do dat, takže paměť otázek zůstane stejná. Při přepnutí jazyka se dotáhne druhý soubor.
  2. Datové skripty načítat přes `defer`/dynamicky, aby se scéna a úvod vykreslily dřív. Otázky jsou potřeba až po „Ponořit se“.
  3. Minifikace JS a CSS v `scripts/build.js` (např. `esbuild --minify`, bez změny jmen horních deklarací, ty sdílí víc skriptů), vypustit komentáře a pole `z` z dat.

### S7. Přehled správce čte všechny účty při každém obnovení
- **Kde:** `api/admin.js:87` (SCAN `u:*` a MGET `u:`+`d:` po 10).
- **Co se děje:** každé obnovení (automaticky 1× za minutu) stáhne záznam **i celá data synchronizace** každého účtu, jen kvůli počtu nových účtů a žebříčku rekordů. Při 5 000 účtech je to ~500 příkazů a desítky MB přenosu na jedno obnovení. Hodina otevřeného přehledu pak vyčerpá velkou část měsíčního limitu Upstash (500 000 příkazů) a odpovědi MGET mohou narazit na limit velikosti.
- **Oprava:** rekordy a registrace počítat průběžně. Při registraci `HINCRBY st:d:<den> a 1` (počty účtů po dnech, což admin stejně chce v `days[].a`), při synchronizaci rekordu `ZADD best:hl <hloubka> <jméno>` a `ZADD best:est …`. Admin pak čte `ZREVRANGE … 0 9`, celkový počet účtů z `st:t`. SCAN nechat jen jako ruční „přepočítat“.

### S8. Otázky Vyšší/nižší s živinami neříkají, k čemu se hodnota vztahuje
- **Kde:** `data/higher-lower.js`, `V`: `bilk` (151 položek), `cukr` (123), `tuk` (104), `vitc` (38), `vlaknina` (74).
- **Co se děje:** otázka zní „Co má víc bílkovin?“ / „Was hat mehr Eiweiß?“ (v testu „Kartoffeln, nebo Lasagne?“). Že jde o 100 g, se hráč dozví až z jednotky po odpovědi. U porce je odpověď často opačná. U `kcal` je „na 100 g“ v otázce správně.
- **Oprava:** doplnit „na 100 g“ do textu otázky ve všech třech jazycích („Co má víc bílkovin na 100 g?“). Změna textu veličiny ID položek nemění (ID je z názvu položky).

### S9. Zámek jména po 10 chybách jde zneužít k zablokování cizího účtu
- **Kde:** `api/auth.js:18–26` (`failed`, `slow`: `lf:<jméno>`, zámek 15 min platí i pro správné heslo).
- **Co se děje:** kdokoli, kdo zná jméno (jména jsou vidět ve výzvách), může z více IP (limit IP je 30 / 10 min) opakovaně zamykat přihlášení hráče. Stejný princip má globální limit správce `rl:ad` (30 / h celkem) v `api/admin.js`: útočník zablokuje přihlášení do přehledu na hodinu.
- **Oprava:** zámek počítat pro dvojici jméno + IP (nebo jméno + /24) a pro jméno samotné jen zpomalovat (exponenciální čekání bez úplného zámku). Přihlášení se záchranným kódem (`recover`) nechat vždy možné. U admina vynechat globální limit, nebo ho nechat jen jako zpomalení.

---

## Drobné

### Chyby a okrajové stavy
- **D1. Chybějící texty chyb API:** server vrací kódy `host`, `gid`, `mode`, `busy`, `ch.notbegun`, `too_large`, `bad_json`, `json_only`, `action`, které nemají `err.*` v `src/i18n.js`, takže hráč vidí obecné „chyba serveru“. Když přijde odpověď, která není JSON (např. HTML 404/502 z Vercelu), `api()` (`src/ucet.js:12`) ji u kódů < 500 označí jako `net` = „Bez připojení“, což je zavádějící. **Oprava:** doplnit aspoň `err.host`, `err.busy`, `err.too_large` a `err.ch.notbegun`, a v `api()` rozlišit chybu sítě (fetch selže) od odpovědi, která není JSON (`server`).
- **D2. Funkce `limit()` není atomická:** `api/_lib/core.js:150` volá INCR a teprve pak EXPIRE. Když EXPIRE selže (timeout REST), klíč `rl:*` zůstane bez TTL a IP je zablokovaná natrvalo. **Oprava:** pipeline `INCR` + `EXPIRE … NX` v jednom požadavku (`r.pipe`), nebo `SET key 0 EX sec NX` před INCR.
- **D3. Host ve výzvě pozná, jestli účet existuje:** `api/challenge.js:100` (`who`) vrátí `nick.taken`, když přezdívka odpovídá registrovanému jménu. Je to stejná informace, jakou dává registrace, ale bez limitu (jen `memLimit` 120/min). **Oprava:** dát na `create`/`join` hosta limit v Redisu, nebo hlášku sjednotit.
- **D4. Anonymní statistiky jdou nafouknout:** `api/stats.js` přijme libovolné ID (limit jen v paměti instance) a Denní ponor hosta jde opakovat s novým `gid` (smazání dat prohlížeče). Do přehledu to zanese falešná čísla. Je to přijatelné, ale stojí za poznámku v adminu („odhad“). Případně limit podle IP a dne v Redisu.
- **D5. Odhlášení správce neruší token:** `api/admin.js` jen smaže cookie, podepsaný token platí dál 12 h. **Oprava:** do tokenu přidat náhodné `sid`, při odhlášení ho uložit do krátkého seznamu zneplatněných (TTL 12 h).
- **D6. Karta Denního ponoru u nového hráče ukazuje „0 dní v řadě“ s plamenem.** Působí to spíš demotivačně. **Oprava:** při sérii 0 štítek skrýt, nebo ukázat „Začni sérii“.

### Nepoužívaný kód, styly, překlady a soubory
- **D7. Nepoužívaný sprite `SUN`:** `src/vykreslovani.js:287` se při načtení stránky kreslí do plátna 240 × 240 s radiálním gradientem a nikde se nepoužije (slunce kreslí `skySprites` v `src/obloha.js`). Smazat.
- **D8. Nepoužívané klíče `I18N` (ve všech třech jazycích):** `home.lede` (`src/i18n.js:39`), `share.copied`, `share.copied2`, `share.rec`, `end.share` (54–57), `hl.share` (107), `est.share` (116), `ser.lw` (95), dále totéž v en/de. Zbylo to po odstraněném sdílení výsledků a podtitulu. Smazat. `share.fail` se dál používá.
- **D9. Nepoužívané CSS:** třída `.mt` (`styles.css:155, 158, 274, 278`), `@keyframes dlbar` (534), pravidlo `h1{… background-clip:text}` (82) se uplatní jen na logo, kde ho `.logo` přepisuje. Smazat.
- **D10. Zbytečné podmnožiny písma:** `fonts/inter-v21-cyrillic*.woff2`, `greek*`, `vietnamese` (~85 kB) a jejich `@font-face` ve `styles.css`. Hra je jen cs/en/de a prohlížeč je stáhne jen kvůli znakům mimo latinku, ale build je kopíruje do `dist/`. Smazat i s `@font-face`.
- **D11. `docs/` má ~4 MB snímků před/po:** nenasazuje se (build kopíruje jen vyjmenované soubory), jen zvětšuje repozitář. Zvážit přesun do popisu PR nebo komprimaci.
- **D12. CLAUDE.md nesedí s `index.html`:** pořadí skriptů v `index.html` je `data.js → slouceni.js → denni-pravidla.js → vykreslovani.js …`, CLAUDE.md uvádí `slouceni.js` a `denni-pravidla.js` až za `potapec.js`. Opravit dokumentaci.
- **D13. Admin ukazuje vývojářské texty:** „denní řadu API neposílá“ u Účtů a Výzev. Buď poslat `days[].a`/`days[].c` (viz S7), nebo texty skrýt.

### Design
- **D14. Gradientové písmo u velkého čísla není všude stejné:** `.big` (`styles.css:131`) má gradient, u běžné hry ho `.end.solo .big` vypíná, ale u výsledku výzvy (`.chend .big`, 427) a Denního ponoru (`.dlres .big`, 528) zůstává. Sjednotit na čistou bílou (přesunout `background:none;color:#fff` do `.big`).
- **D15. `filter: drop-shadow` na SVG:** `.crown` (`styles.css:439`) porušuje pravidlo ikon (SVG se kvůli filtru rastruje). Nahradit jemným `text-shadow` u rodiče nebo nechat bez záře.
- **D16. Málo designových tokenů:** ve `styles.css` je 17 různých `border-radius` (4, 9, 12, 14, 16, 18, 20, 22, 24, 26, 28, 34 px, 99/999 px…), 47 různých `font-size` a ~330 hex barev, ale jen 5 CSS proměnných. Barvy režimů (`#8ef0c6`, `#63b6ff`, `#ffd36e`) jsou natvrdo v JS (`HELPC` a `home` v `src/ui.js`, `ESTT` a inline `style="color:…;text-shadow:…"` v `pickHL` v `src/rezimy.js`). **Oprava:** zavést `--c-hl`, `--c-est`, `--c-dl`, `--ok`, `--bad`, `--gold`, škálu `--r-s/m/l` a `--fs-*`. Výsledkové nadpisy dostanou třídy (`.tier.ok/.bad/.gold`) místo inline stylu.
- **D17. Ikony mimo sadu:** šipky u `.skip.back` a `.skip.out` jsou SVG jako data-URI ve `styles.css`, ne v `src/ikony.js`. Přesunout do `ic()`, nebo aspoň zdokumentovat výjimku.
- **D18. Na 320 px chybí ikony:** na úvodu iPhonu SE chybí čárky u Denního ponoru a ikony v „Vyzvat kamaráda“ / „Mám kód“. Na ostatních šířkách jsou. Pokud je to záměr kvůli místu, je to v pořádku. Jinak ikony zmenšit místo skrytí. Německý úvod na 320 px láme „6 Fragen · 1 / Versuch“ a „Tagestauchgang / #2“, takže by pomohlo `white-space:nowrap` u `.dlsub` a u čísla.

### Výkon a velikost
- **D19. `og-image.png` má 700 kB:** WhatsApp a některé další aplikace náhled nad ~300 kB nezobrazí. Převést na JPEG nebo WebP (~80–120 kB) ve stejném rozměru 1200 × 630.
- **D20. Admin načítá písmo z Google Fonts:** `admin/index.html` posílá IP správce Googlu a závisí na cizí službě, přitom hra má písmo vlastní. Self-hostovat Space Grotesk stejně jako Inter a zúžit CSP ve `vercel.json`.

### Přístupnost
- **D21. Stránka nemá orientační body:** axe hlásí `region` na každé obrazovce. Zabalit `#stage` do `<main>` (nebo `role="main"`) a HUD do `<header role="status">`/`aria-label`.
- **D22. Pořadí Tab neodpovídá vzhledu:** na úvodu je pořadí „Nastavení → Zahrát → režimy → výzvy → cs/en/de → Přihlásit se“. Přepínač jazyka a tlačítko účtu jsou nahoře, ale v DOM až na konci (`document.body.appendChild` v `langSw` a `accPill`). **Oprava:** vkládat je před `#stage` (`document.body.insertBefore`).
- **D23. Přepínač jazyka jako `radiogroup` neumí šipky:** každé rádio je samostatná zastávka Tabu a šipky nefungují (vzor ARIA radiogroup). **Oprava:** roving `tabindex` a šipky, nebo obyčejná tlačítka s `aria-pressed`.
- **D24. Admin má `aria-live` na celém `<main>`:** čtečka přečte celý přehled při každém automatickém obnovení (1× za minutu). Dát `aria-live` jen na řádek „Aktualizováno …“.
- **D25. Kontrast nad světlou hladinou:** na desktopu ve dne je šedé „Bez rekordu“ (`.mr.no`) a `--mut` text na světlém skle úvodu málo kontrastní. axe nad canvasem kontrast nespočítá, takže to chce ruční kontrolu v denní i noční scéně (`?cas=12:00`, `?cas=23:00`) a případně tmavší sklo nebo plnou barvu textu.

### Kvalita otázek
- **D26. Špatné tvary jednotek v češtině (Odhad):**
  - `mláďat` u hodnot 3–4 („Skutečnost 3 mláďat“ místo „3 mláďata“): `data/estimates.js:2361–2376` (vrhy zvířat). Jednotka je jedna pro celou otázku, takže je potřeba tvar pro danou hodnotu (`mláďata`), nebo skloňovat přes `tt` jako `unit.years`.
  - `měsících` jako jednotka („Skutečnost 12 měsících“): řádky 555, 715, 716, 2751, 2752. Opravit na `měsíců` / `měsíce` (3).
  - `krát` jako samostatné slovo („15 krát“) u 10 otázek („Kolikrát…“): psát `×` nebo `krát` bez mezery. Ve všech jazycích bude čitelnější `×`.
  - Němčina `-mal` (řádek 714) se zobrazí jako „3 -mal“. Opravit na `Mal` nebo `×`.
- **D27. Angličtina:** „an Eurasian beaver“ → „a Eurasian beaver“ (`data/estimates.js:2376`).
- **D28. Otázky vázané na rok zastarávají:** ceny a mzdy „v roce 2024/2025“ (`data/estimates.js:448–450, 643, 886, 893, 894`: rohlík, MHD Praha, kupon, dálniční známka, minimální a průměrná mzda). Deutschlandticket 2025 = 58 € (řádek 903) už v roce 2026 stojí 63 €. Počty obyvatel „2024“. Formálně jsou správně (mají rok), ale působí zastarale. **Oprava:** jednou ročně je zkontrolovat, nebo je přeformulovat bez roku na stabilní hodnoty. K tomu přidat kontrolu do `scripts/validate-data.js`, která upozorní na otázky s rokem starším než letošní − 1.
- **D29. Drobné nesrovnalosti v datech:** Eurostar Londýn–Paříž má odpověď 140 min, ale poznámka říká „nejrychlejší 2 h 16 min“ = 136 min (`data/estimates.js:2141`): sjednotit. Německé otázky `l:"de"` (řádky 903–910) mají kategorii „Česko“ a vyplněný anglický text, který se nikdy nezobrazí. Kategorie je interní, ale klame (např. „Deutschland“).
- **D30. Starší a „historické“ položky:** veličina `stari` („Co je starší?“, 317 položek) obsahuje i letopočty staveb a událostí. Pravidla v CLAUDE.md zahraniční stavby a historická data zakazují. Stojí za ruční průchod, hlavně u položek s `f:3`.

---

## Co opravit jako první

1. **K1 – bezpečné úložiště.** Jediná chyba, kvůli které se hra vůbec nespustí. Malá změna s velkým dopadem.
2. **S3 + S4 – oříznutá tlačítka a překrytý HUD na telefonech.** Hráči to vidí v každé hře. Oprava je čistě v CSS.
3. **S1 – odpovědi Denního ponoru v síti.** Denní ponor je hlavní sdílená funkce a srovnání s ostatními je bez toho snadno zkreslitelné.
4. **S5 – timeout a zpětná vazba při pomalé síti** (přihlášení, start Denního ponoru).
5. **S8 + D26–D28 – texty otázek:** „na 100 g“, tvary jednotek, zastaralé ceny. Rychlé úpravy dat a test do `validate-data.js`.
6. **S6 – rozdělení dat po jazycích a minifikace.** Největší zrychlení prvního načtení.
7. **S7 – admin bez čtení všech účtů**, dokud účtů není moc.
8. **S2, S9** a pak drobné úklidy (D7–D13), design (D14–D18) a přístupnost (D21–D25).
