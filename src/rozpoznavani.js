// Krillion – Společné konstanty (zóny hloubky, $, esc, fmt) a tolerantní rozpoznávání tipů v Sonaru: norm, lev, close, stem, strong, snMatch.
// Blok rozpoznávání (od definice norm po značku „konec rozpoznávání“) testuje tests/sonar.test.js – hranice bloku nepřesouvej.
// Skripty se načítají v pořadí z index.html a sdílejí horní const/let/function (klasické skripty, bez build kroku).
const ZONES=[[0,"Sluneční zóna"],[200,"Soumraková zóna"],[1000,"Půlnoční zóna"],[4000,"Propastná zóna"],[6000,"Hadalská zóna"],[11000,"Hlouběji než Mariánský příkop"]];
const zoneOf=m=>ZONES.filter(z=>m>=z[0]).pop()[1];
const $=id=>document.getElementById(id),card=$("card");
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const fmt=n=>Math.round(n).toLocaleString("cs-CZ")+" m";

/* ---------- rozpoznávání tipů: diakritika, překlepy, tvary slov ---------- */
const norm=s=>String(s).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g,"").replace(/[^a-z0-9 ]/g," ").replace(/\s+/g," ").trim();
const lev=(a,b)=>{if(Math.abs(a.length-b.length)>3)return 9;const d=Array.from({length:b.length+1},(_,i)=>i);for(let i=1;i<=a.length;i++){let p=d[0];d[0]=i;for(let j=1;j<=b.length;j++){const t=d[j];d[j]=Math.min(d[j]+1,d[j-1]+1,p+(a[i-1]===b[j-1]?0:1));p=t}}return d[b.length]};
const tol=L=>L>=9?2:L>=4?1:0;
function close(a,b){if(a===b)return true;const L=Math.min(a.length,b.length);if(Math.abs(a.length-b.length)>3)return false;
 if(lev(a,b)<=tol(L))return true;
 if(L>=5&&Math.abs(a.length-b.length)<=2&&a.slice(0,-2)===b.slice(0,-2))return true; // slovní tvary: tygři, koně…
 if(L>=5&&a.replace(/ej$/,"y")===b.replace(/ej$/,"y"))return true; // hovorové -ej: zubní kartáčkej
 return false}
/* kmen slova: tenisová/tenisový → tenis, čokoláda/čokoládová → cokolad */
const stem=t=>{if(t.length<5)return t;const r=t.replace(/(ovou|ove|ova|ovy|ovi|ou|emu|eho|ych|ymi|ie|ia)$/,"");return(r.length>=4?r:t).replace(/[aeiouy]$/,"")};
const stemEqW=(a,b)=>{const x=stem(a),y=stem(b);return x.length>=4&&x===y};
const stemAll=(n,v)=>{const a=n.split(" "),b=v.split(" ");return a.length===b.length&&a.some(t=>t.length>=5)&&a.every((t,i)=>t===b[i]||stemEqW(t,b[i])||close(t,b[i]))};
// bez mezer jen tehdy, když nejde o vynechané krátké rozlišující slovo („formule“ ≠ Formule 1)
const strong=(n,v)=>close(n,v)||(n.includes(" ")||!v.split(" ").some(t=>t.length<3)?close(n.replace(/ /g,""),v.replace(/ /g,"")):n.replace(/ /g,"")===v.replace(/ /g,""))||stemAll(n,v);
/* tip v Sonaru: přesný název nebo varianta (bez diakritiky, s překlepem, v jiném tvaru). Přesný název JINÉ věci
   je vždy špatně, i když se podobá („kočka“ ≠ Kočár, „hrnec“ ≠ Hrnek). exact = Map(norm → věc) všech věcí ve hře. */
const SN_PRE=/^(je to|to je|myslim ze je to|myslim ze|myslim|asi|mozna|hadam|tipuju|tip)\s+/;
function snMatch(it,ans,exact){let n=norm(ans);for(let i=0;i<2;i++)n=n.replace(SN_PRE,"");if(!n)return false;
 if(it.keys.includes(n))return true;
 const o=exact&&exact.get(n);if(o&&o!==it)return false;
 return it.keys.some(v=>strong(n,v))}
/* ---------- konec rozpoznávání ---------- */
