// Deepr – Společné konstanty (zóny hloubky, $, esc, fmt).
// Skripty se načítají v pořadí z index.html a sdílejí horní const/let/function (klasické skripty, bez build kroku).
// zóny hloubky: horní hranice v metrech; název je ve slovníku (zone.0 – zone.5)
const ZONES=[0,200,1000,4000,6000,11000];
const zoneIdx=m=>{let i=0;while(i+1<ZONES.length&&m>=ZONES[i+1])i++;return i},zoneOf=m=>tt("zone."+zoneIdx(m));
const $=id=>document.getElementById(id),card=$("card");
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
// Vercel Web Analytics: vlastní události bez osobních údajů; nikdy nevyhodí chybu (blokátor reklam)
function track(n,d){try{if(typeof window.va==="function")window.va("event",{name:n,data:d})}catch(e){}}
const fmt=n=>nf(Math.round(n))+" m"; // metry ve všech jazycích, čísla podle jazyka

