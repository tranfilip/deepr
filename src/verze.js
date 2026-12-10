// Deepr – automatická aktualizace po nasazení. Verzi do <meta name="deepr-version"> zapíše build (scripts/build.js),
// stejná je v /version.json. Kontrola (bez cache, malý JSON): při návratu do záložky, při návratu do menu
// a jinak každé 3 minuty, jen když je stránka vidět. Nová verze se načte jen v bezpečné chvíli:
// úvod nebo výsledky (bez hraní, bez rozjeté výzvy, bez psaní do políčka) – plynule přes ztmavení;
// když stránka není vidět, hned. Během hry (i ve výzvě, v lobby a při odpočtu) se nikdy neobnovuje.
// Před obnovením se uloží paměť režimů (saveM), nastavení i účet a odešlou se neodeslané změny účtu.
// Lokálně (npm run dev, verze "dev") je kontrola vypnutá.
const VER=(document.querySelector('meta[name="deepr-version"]')||{}).content||"dev";
const VER_EVERY=180000,VER_MIN=30000; // pravidelná kontrola / nejkratší rozestup kontrol
const UPD={at:0,busy:false,next:"",going:false,act:Date.now(),t:0};
// plynulý přechod po obnovení: stránka začne pod tmavou vrstvou a ta se rozplyne
const VFADE=(()=>{const e=document.createElement("div");e.id="vfade";e.setAttribute("aria-hidden","true");document.body.appendChild(e);
 let on=false;try{on=sessionStorage.getItem("deepr-upd")===VER;sessionStorage.removeItem("deepr-upd")}catch(_){}
 if(on){e.classList.add("on");requestAnimationFrame(()=>requestAnimationFrame(()=>e.classList.remove("on")))}
 return e})();
function verCheck(force){if(VER==="dev"||UPD.next||UPD.busy||UPD.going||document.hidden)return;
 const now=Date.now();if(!force&&now-UPD.at<VER_MIN)return;if(navigator.onLine===false)return;UPD.at=now;UPD.busy=true;
 fetch("/version.json?t="+now,{cache:"no-store",credentials:"omit"}).then(r=>r.ok?r.json():null)
  .then(j=>{if(j&&typeof j.v==="string"&&j.v&&j.v!==VER){UPD.next=j.v;verTry()}}).catch(()=>{}).finally(()=>{UPD.busy=false})}
// hraje se: seskok, otázky, lobby a odpočet výzvy; výstup k hladině a vylézání na loď se nechají doběhnout
const verPlaying=()=>stage.classList.contains("play")||!!(CHS&&CHS.phase!=="end")||view===chLobby;
const verAnim=()=>S.m==="roll"||S.m==="asc"||S.m==="surf";
const verEnd=()=>view===home||view===chResults||!!(view&&view.end); // úvod nebo výsledky
const verTyping=()=>{const a=document.activeElement;return!!(a&&(a.tagName==="INPUT"||a.tagName==="TEXTAREA"))};
// výsledky po hře zůstanou chvíli vidět; na úvodu stačí krátká chvíle bez dotyku (počítá se od dotyku i od příchodu na obrazovku)
const verIdle=()=>Date.now()-UPD.act>(view===home?2500:45000);
// čeká se na bezpečnou chvíli; dokud je nová verze nenačtená a stránka vidět, zkouší se každé 2 s (jen porovnání stavu)
function verTry(){clearTimeout(UPD.t);UPD.t=0;if(!UPD.next||UPD.going)return;
 if(document.hidden){if(!verPlaying()&&(verEnd()||view===settings)&&!verTyping())verReload(false);return}
 if(!verPlaying()&&!verAnim()&&verEnd()&&!verTyping()&&!swap.t&&verIdle())verReload(true);else UPD.t=setTimeout(verTry,2000)}
async function verReload(fade){UPD.going=true;
 try{flushAll();saveSet();accSave();if(accIn())await Promise.race([accPush(),new Promise(r=>setTimeout(r,2500))])}catch(e){}
 if(verPlaying()||!document.hidden&&!verEnd()){UPD.going=false;verTry();return} // mezitím začala hra → počkat na její konec
 try{sessionStorage.setItem("deepr-upd",UPD.next)}catch(e){}
 if(fade&&!RM){VFADE.classList.add("on");await new Promise(r=>setTimeout(r,420))}
 location.reload()}
// návrat do menu (home) a konec hry (endCard) → kontrola, případně obnovení
function verMenu(){UPD.act=Date.now();if(UPD.next)verTry();else verCheck(false)}
for(const ev of["pointerdown","keydown"])addEventListener(ev,()=>{UPD.act=Date.now()},{capture:true,passive:true});
document.addEventListener("visibilitychange",()=>{if(document.hidden){if(UPD.next)verTry()}else{UPD.act=Date.now();if(UPD.next)verTry();else verCheck(false)}});
addEventListener("pageshow",e=>{if(e.persisted)verCheck(true)}); // návrat z bfcache (Safari)
addEventListener("online",()=>verCheck(false));
if(VER!=="dev")setInterval(()=>{if(UPD.next)verTry();else verCheck(true)},VER_EVERY);
