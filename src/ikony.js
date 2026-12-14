/* ---------- ikony: jedna sada vlastních inline SVG s potápěčskou tematikou ----------
   Styl: plátno 24×24, obrys čarou 2 (stroke-width), zaoblené konce i spoje, barva currentColor,
   bez podkladů, záře a stínů (filtr by SVG rastroval → rozmazané na vysokém DPR). Velikost a barvu
   určuje CSS podle místa. Ikony s maskou (zkřížené ploutve, štítek, vypnutý zvuk) dostávají při
   každém vložení vlastní id masky (url(#…) by jinak mohlo ukázat na kopii ve skrytém prvku).
   Použití: ic("hl") → řetězec <svg>; ic("set","gear-i") přidá třídu. Plamen série (FLAME),
   šipka (ARROW) a korunka (CROWN) jsou tu taky, ať jsou všechny ikony hry na jednom místě. */
let IC_N=0;
const IC_SVG=(b,c)=>`<svg class="ic${c?" "+c:""}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${b}</svg>`;
// tvar ploutve na výšku (špička listu nahoře, botka dole); otáčí se kolem středu 12,12
const IC_FIN='M7.6 2.4Q12 4.2 16.4 2.4Q14.4 8 14 13.2L13.9 20Q13.9 22 12 22Q10.1 22 10.1 20L10 13.2Q9.6 8 7.6 2.4Z';
const IC_SPK='M4 9.3h3.2l4.4-3.9v13.2l-4.4-3.9H4z';
const ICONS={
 // Vyšší, nebo nižší?: dvě bubliny, velká s leskem a malá nad ní
 hl:()=>'<circle cx="9.3" cy="14.2" r="6.6"/><circle cx="18.2" cy="6.6" r="3.1"/><path d="M5.53 13.19A3.9 3.9 0 0 1 7.65 10.67"/>',
 // Odhad: hloubkoměr – budík, pět rysek, ručička a střed
 est:()=>'<circle cx="12" cy="12" r="9.2"/><path d="M6.1 12H5.5M7.83 7.83L7.4 7.4M12 6.1V5.5M16.17 7.83L16.6 7.4M17.9 12H18.5"/><path d="M12 12L15.34 8.02"/><circle cx="12" cy="12" r="1.6" fill="currentColor" stroke="none"/><path d="M10 16.6h4"/>',
 // Denní ponor: čárky na počítání dní, 4 svislé a 1 šikmá přes ně, jako vyryté rukou (nestejná délka i sklon)
 dl:()=>'<path d="M5.4 5.6Q5 12 5.1 18.3M9.6 4.3Q9.8 11.8 9.2 19.4M13.7 5.9Q13.5 12.4 14 18.1M18.2 4.9Q17.7 11.6 17.6 19"/><path d="M2.6 16.2Q11.4 13.1 21.3 8.3"/>',
 // Vyzvat kamaráda: dvě zkřížené ploutve; zadní je kolem přední přerušená maskou
 ch:i=>`<defs><mask id="icm${i}" maskUnits="userSpaceOnUse" x="0" y="0" width="24" height="24"><rect width="24" height="24" fill="#fff"/><path d="${IC_FIN}" transform="translate(0 .8) rotate(34 12 12)" fill="#000" stroke="#000" stroke-width="5"/></mask></defs>`+
  `<g mask="url(#icm${i})"><g transform="translate(0 .8) rotate(-34 12 12)"><path d="${IC_FIN}"/><path d="M10.1 13.6Q12 14.8 13.9 13.6"/></g></g>`+
  `<g transform="translate(0 .8) rotate(34 12 12)"><path d="${IC_FIN}"/><path d="M10.1 13.6Q12 14.8 13.9 13.6"/></g>`,
 // Mám kód: psí známka (jmenovka na výstroji) s očkem, kroužek vede očkem a mizí za známkou
 code:i=>`<defs><mask id="icm${i}" maskUnits="userSpaceOnUse" x="0" y="0" width="24" height="24"><rect width="24" height="24" fill="#fff"/><g transform="translate(13.4 13.2) rotate(-26)"><rect x="-4.8" y="-6.8" width="9.6" height="14" rx="3.6" fill="#000" stroke="#000" stroke-width="5"/></g></mask></defs>`+
  `<g transform="translate(13.4 13.2) rotate(-26)"><rect x="-4.8" y="-6.8" width="9.6" height="14" rx="3.6"/><circle cx="0" cy="-3.3" r="1.8"/><path d="M-2 1.4h4M-2 4.2h2.4"/></g>`+
  `<circle cx="7.85" cy="9.05" r="4.2" mask="url(#icm${i})"/>`,
 // Nastavení: lodní kormidlo – věnec, náboj a 8 loukotí s rukojeťmi přes věnec
 set:()=>'<circle cx="12" cy="12" r="6.3"/><circle cx="12" cy="12" r="2.2"/><path d="M12 9.8V2.1M13.56 10.44L19 5M14.2 12H21.9M13.56 13.56L19 19M12 14.2V21.9M10.44 13.56L5 19M9.8 12H2.1M10.44 10.44L5 5"/>',
 // Účet: potápěčská maska – rámeček se dvěma skly a kapsou na nos, pásek po stranách, odlesk na skle
 acc:()=>'<path d="M5 6.6h14a2.2 2.2 0 0 1 2.2 2.2v3a4.6 4.6 0 0 1-4.6 4.6h-1.3l-1.6 2.7a1.6 1.6 0 0 1-1.4.8h-.6a1.6 1.6 0 0 1-1.4-.8l-1.6-2.7H7.4a4.6 4.6 0 0 1-4.6-4.6v-3A2.2 2.2 0 0 1 5 6.6z"/><path d="M2.8 10.2H1.3M21.2 10.2h1.5"/><path d="M6.2 12.2l2.2-2.2"/>',
 // zvuk zapnutý: reproduktor a dvě vlny
 sndOn:()=>`<path d="${IC_SPK}"/><path d="M15.3 9.2a4 4 0 0 1 0 5.6M18.1 6.4a8 8 0 0 1 0 11.2"/>`,
 // zvuk vypnutý: stejný reproduktor přeškrtnutý (přes masku s mezerou kolem čáry)
 sndOff:i=>`<defs><mask id="icm${i}" maskUnits="userSpaceOnUse" x="0" y="0" width="24" height="24"><rect width="24" height="24" fill="#fff"/><path d="M3 3L21 21" stroke="#000" stroke-width="5.4"/></mask></defs>`+
  `<g mask="url(#icm${i})"><path d="${IC_SPK}"/><path d="M15.3 9.2a4 4 0 0 1 0 5.6M18.1 6.4a8 8 0 0 1 0 11.2"/></g><path d="M3.5 3.5L20.5 20.5"/>`
};
const ic=(k,c)=>IC_SVG(ICONS[k](++IC_N),c);
// šipka v tlačítku odeslání odhadu
const ARROW='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14M13 6l6 6-6 6"/></svg>';
// plamen série (HUD, Denní ponor, účet, nabídka účtu) v barvě --flame
const FLAME='<svg class="fl" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M12 2.6c.5 3 2.3 4.8 4 6.6 1.6 1.7 2.5 3.5 2.5 5.6a6.5 6.5 0 0 1-13 0c0-2.5 1.1-4.4 2.7-5.9.3 1.6 1 2.7 2.2 3.3-.3-3.4.4-6.6 1.6-9.6z"/><path d="M12 21.3a2.9 2.9 0 0 1-2.9-2.9c0-1.7 1.5-2.8 2.9-4.6 1.4 1.8 2.9 2.9 2.9 4.6a2.9 2.9 0 0 1-2.9 2.9z"/></svg>';
// korunka vedoucího série odvet ve výzvě
const CROWN='<svg class="crown" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 18h16M5 15 3.5 7l5 3.5L12 5l3.5 5.5 5-3.5L19 15z"/></svg>';
