// Deepr – Společné konstanty (zóny hloubky, $, esc, fmt).
// Skripty se načítají v pořadí z index.html a sdílejí horní const/let/function (klasické skripty, bez build kroku).
const $=id=>document.getElementById(id),card=$("card");
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
// Vercel Web Analytics: vlastní události bez osobních údajů; nikdy nevyhodí chybu (blokátor reklam)
function track(n,d){try{if(typeof window.va==="function")window.va("event",{name:n,data:d})}catch(e){}}
const fmt=n=>nf(Math.round(n))+" m"; // metry ve všech jazycích, čísla podle jazyka
// znovu spustí CSS animaci třídy c bez vynuceného přepočtu layoutu (dřív remove → void offsetWidth → add): střídají se
// třídy c a c+"2" se stejnou animací pod jiným jménem (styles.css), změna jména animaci spustí od začátku
function replay(el,c){if(!el)return;const b=c+"2",a=el.classList.contains(c);el.classList.remove(c,b);el.classList.add(a?b:c)}

