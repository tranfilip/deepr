// Deepr lab – úlovek: vše, co se dá ladit, je tady.
// Časy jsou v sekundách. „Příběhový čas“ = čas animace před zpomalením (zpomalený záběr ho natahuje).

// ---- Ryba (výměna textury = změna `texture`) --------------------------------------------------
// PNG s průhledností, ryba z boku. `facing`: 1 = hlava vpravo, -1 = hlava vlevo.
// `head` = kde (0–1 od ocasu) začíná tuhá hlava – od tohoto místa k čumáku se tělo skoro neohýbá.
// `spine` = výška osy těla v textuře (0 = dole, 1 = nahoře) – kolem ní se ohyb otáčí.
export const FISH = {
  texture: "/fish/shad.png",
  facing: 1,
  head: 0.78,
  spine: 0.5,
};

// ---- Společné parametry ------------------------------------------------------------------------
export const TUNE = {
  fov: 38,              // zorný úhel kamery (°)
  startDepth: 9,        // kolikrát dál než při nárazu ryba startuje (= kolikrát vyroste)
  approachPow: 1.0,     // průběh přibližování: 1 = rovnoměrně, < 1 = víc se řítí na konci
  arcHeight: 1.65,      // výška oblouku skoku (kontrolní bod Bézierovy křivky v NDC)
  startX: 0.55,         // odkud z boku vyskočí (NDC, strana se střídá)

  // mrskání (vertex shader): ohyb podle sinusovky, který se k ocasu zesiluje
  bend: {
    waves: 0.62,        // kolik vln je na těle (méně = víc „C“, víc = plavání „S“)
    envPow: 1.7,        // jak rychle amplituda roste k ocasu
    headSway: 0.04,     // zbytkový pohyb hlavy (0 = hlava úplně rovně)
    plane: 0.62,        // 0 = ohyb jen z roviny (do hloubky), 1 = jen v rovině obrázku
  },

  // objem: síť z alfa kanálu textury „nafouknutá“ podle vzdálenosti od obrysu
  volume: {
    thickness: 0.2,     // tloušťka těla v nejtlustším místě, podíl výšky ryby (výšky obrázku); 0,18–0,22 = věrohodná ryba
    profile: 0.5,       // tvar průřezu: 0,5 = elipsa (zakulacený okraj), víc = ostřejší hřbet, méně = plošší „polštář“
    fin: 0.02,          // tloušťka ploutví a ocasu, podíl výšky ryby (skoro ploché)
    finCut: 0.3,        // co je ještě tělo: části užší než finCut × nejširší místo těla se berou jako ploutve
    grid: 220,          // hustota sítě (vrcholů po délce ryby); víc = hladší ohyb i obrys, víc práce pro GPU
    squash: 0.4,        // na kolik se tělo při plácnutí o sklo zploští (1 = vůbec)
  },

  // světlo na rybě: směrové zleva shora zepředu + ambient, lehký lesk
  light: { ambient: 0.6, diffuse: 0.55, spec: 0.55, shine: 48, rim: 0.3 },

  // natáčení během letu
  rollMax: 60,          // největší náklon kolem podélné osy (°) – ryba se nikdy neukáže jen hranou
  yawMax: 0.6,          // natočení hlavou ke kameře (rad) během letu

  // zpomalení těsně před dopadem
  slowRamp: 0.03,       // jak plynule se zpomalí (příběhové s)

  // náraz a doznění
  hitStop: 0.05,        // zamrznutí v okamžiku nárazu (s)
  stick: 0.11,          // jak dlouho ryba drží na skle, než odpadne (s)
  flatten: 0.06,        // za jak dlouho se po nárazu ryba zploští (s)
  shakeTime: 0.5,       // doba otřesu (s)
  flashTime: 0.09,      // bílý záblesk celé obrazovky při nárazu (s)
  dripStart: 0.3,       // kdy začnou kapky stékat (s po nárazu)
  fade: [1.5, 3.5],     // flek je plně vidět do 1,5 s po nárazu, pak do 3,5 s bledne – pak konec a úklid

  maxDpr: 2,            // strop pixel ratio (canvas WebGL i 2D)
};

// ---- Velikosti / vzácnosti ---------------------------------------------------------------------
// fill = délka ryby při nárazu vůči šířce obrazovky (> 1 = přesahuje okraje; výška nejvýš fillH × výška obrazovky), flight = délka letu (příběhové s),
// slowStory + slowSpeed = zpomalený úsek (příběhové s a rychlost; reálně trvá ~slowStory / slowSpeed),
// amp/freq = mrskání (amplituda ve zlomcích délky ryby, Hz), spins = otočky v rovině obrazovky,
// roll = kolikrát se během letu zhoupne kolem osy těla (vždy nejvýš ±rollMax), spray = kapky ve vzduchu, splat = velikost fleku,
// drops = počet kapek na skle, shake = otřes (px).
export const RARITY = {
  small: {
    label: "Malá", fill: 0.85, fillH: 1.2, flight: 0.86,
    slowStory: 0.03, slowSpeed: 0.15,
    amp: 0.12, freq: 4.6, spins: 1, roll: 1,
    spray: 46, splat: 0.85, drops: 30, shake: 10,
  },
  medium: {
    label: "Střední", fill: 1.08, fillH: 1.5, flight: 0.95,
    slowStory: 0.04, slowSpeed: 0.13,
    amp: 0.15, freq: 4.0, spins: 1, roll: 1,
    spray: 90, splat: 1.0, drops: 46, shake: 18,
  },
  large: {
    label: "Velká", fill: 1.32, fillH: 1.8, flight: 1.02,
    slowStory: 0.05, slowSpeed: 0.11,
    amp: 0.17, freq: 3.5, spins: 2, roll: 1.5,
    spray: 150, splat: 1.2, drops: 68, shake: 28,
  },
};
