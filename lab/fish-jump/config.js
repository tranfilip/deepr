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
    puff: 0.55,         // zakulacení těla pro světlo a odlesk (0 = placka, 1 = válec), při nárazu se zploští
  },

  // světlo na rybě
  light: { spec: 0.75, rim: 0.35, diffuse: 0.32 },

  // zpomalení těsně před dopadem
  slowRamp: 0.03,       // jak plynule se zpomalí (příběhové s)

  // náraz a doznění
  hitStop: 0.05,        // zamrznutí v okamžiku nárazu (s)
  stick: 0.11,          // jak dlouho ryba drží na skle, než odpadne (s)
  flatten: 0.06,        // za jak dlouho se po nárazu ryba zploští (s)
  shakeTime: 0.42,      // doba otřesu (s)
  flashTime: 0.14,      // záblesk při nárazu (s)
  dripStart: 0.22,      // kdy začnou kapky stékat (s po nárazu)
  printFade: [0.25, 1.35], // otisk ryby bledne mezi těmito časy (s po nárazu)
  fade: [1.0, 1.6],     // celý flek mizí mezi těmito časy (s po nárazu) – pak konec a úklid

  maxDpr: 2,            // strop pixel ratio (canvas WebGL i 2D)
};

// ---- Velikosti / vzácnosti ---------------------------------------------------------------------
// fill = šířka ryby při nárazu vůči šířce obrazovky (výška nejvýš fillH), flight = délka letu (příběhové s),
// slowStory + slowSpeed = zpomalený úsek (příběhové s a rychlost; reálně trvá ~slowStory / slowSpeed),
// amp/freq = mrskání (amplituda ve zlomcích délky ryby, Hz), spins = otočky v rovině obrazovky,
// roll = převrácení kolem osy těla (otáčky), spray = kapky ve vzduchu, splat = velikost fleku,
// drops = počet kapek na skle, shake = otřes (px).
export const RARITY = {
  small: {
    label: "Malá", fill: 0.62, fillH: 0.44, flight: 0.86,
    slowStory: 0.03, slowSpeed: 0.15,
    amp: 0.12, freq: 4.6, spins: 1, roll: 0.5,
    spray: 46, splat: 0.85, drops: 26, shake: 6,
  },
  medium: {
    label: "Střední", fill: 0.92, fillH: 0.62, flight: 0.95,
    slowStory: 0.04, slowSpeed: 0.13,
    amp: 0.15, freq: 4.0, spins: 1, roll: 0.5,
    spray: 90, splat: 1.0, drops: 42, shake: 11,
  },
  large: {
    label: "Velká", fill: 1.15, fillH: 0.7, flight: 1.02,
    slowStory: 0.05, slowSpeed: 0.11,
    amp: 0.17, freq: 3.5, spins: 2, roll: 1,
    spray: 150, splat: 1.2, drops: 64, shake: 18,
  },
};
