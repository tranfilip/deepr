// Deepr – Uživatelské rozhraní: výměna karty, HUD, úvodní obrazovka s výběrem režimu, společný seskok launch,
// nastavení a návody, koncová karta se sdílením, časový pruh tick a společné pomocné funkce režimů.
// Skripty se načítají v pořadí z index.html a sdílejí horní const/let/function (klasické skripty, bez build kroku).
/* ---------- hra ---------- */
let run=null,left=15,limit=15,busy=false,advT=null;
const LVN=l=>tt("lvl."+l); // název obtížnosti 1–4 v jazyce hry
// výměna obsahu karty; nová výměna zruší nedokončenou předchozí (dvojí tapnutí nesmí přepsat novou obrazovku starou)
function swap(html,after){clearTimeout(swap.t);
 // překreslení po změně jazyka: hned, bez animace a se zachovaným posunem
 if(swap.now){swap.t=0;const y=stage.scrollTop;card.classList.remove("out");card.innerHTML=html;CG.dirty=true;stage.scrollTop=y;after&&after();return}
 card.classList.add("out");swap.t=setTimeout(()=>{swap.t=0;stage.scrollTop=0;card.innerHTML=html;CG.dirty=true;card.classList.remove("out","in");void card.offsetWidth;card.classList.add("in");after&&after()},170)}
// počet otázek Odhadu: běžná hra EST_N, Denní ponor DAILY.N
const estN=()=>run&&run.dl?DAILY.N:EST_N;
function o2(effect){const e=$("o2"),qc=(n,N)=>`<span class="qc">${Math.max(1,Math.min(n,N))}<small> / ${N}</small></span>`;
 if(run&&run.mode==="est"){e.classList.remove("low");e.innerHTML=qc(run.n,estN());return}
 const n=run?run.o2:HL_O2;e.innerHTML=[...Array(HL_O2).keys()].map(i=>`<i class="${i>=n?"off":""}${effect&&effect.i===i?" "+effect.c:""}"></i>`).join("");e.classList.toggle("low",n===1);
 if(run&&run.mode==="hl"){const k=run.streak||0;e.insertAdjacentHTML("beforeend",`<span class="streak${k?"":" off"}${effect&&effect.hot?" hot":""}" aria-label="${esc(tt("hud.streak",{n:k}))}">${FLAME}<b>${k}</b><small class="snext" aria-hidden="true">${k%STREAK_N}/${STREAK_N}</small></span>`)}}
function toast(s){const e=$("toast");e.textContent=s;e.classList.add("on");clearTimeout(e._t);e._t=setTimeout(()=>e.classList.remove("on"),2600)}
function setDepth(m,slow){ease=slow?2600:1000;if(m>target){kick=1;const d=$("dm");d.classList.add("bump");setTimeout(()=>d.classList.remove("bump"),350)}target=m}
/* úvodní obrazovka: název, karta Denního ponoru přes celou šířku (src/denni.js), dvě karty režimů, výzvy (loď, moře i seskok jsou pro všechny režimy stejné) */
// obrazovky mimo hru (úvod, nastavení, účet, výzvy): kamera u lodi, HUD skrytý, žádná otázka ani časovač
function menuBase(){run=null;document.body.classList.remove("chal","done","dlr");document.body.classList.add("menu");o2();setDepth(0,true);stage.classList.remove("play");card.onclick=null;stopT();clearTimeout(advT);advT=null}
/* logo na úvodu: obří wordmark Deepr jako SVG obrys písma (Unbounded Black, SIL OFL; žádný font se nenačítá).
   Spodní část zajede pod kartu Denního ponoru (CSS .logo+.dlw, přesah --lo = (h - cut) / w šířky karty): ostrá kopie
   je pod „hladinou“ cut maskou plynule ztracená, pod kartou prosvítá jen ztlumená rozmazaná kopie (.lgu),
   jemný stín .lgd drží nápis čitelný i na světlém skle ve dne. Kliknutí nezachytává. */
const LOGO={w:3778,h:915,cut:600,d:"M0 0L398 0Q535 0 638 47Q740 93 797 177Q854 261 854 375Q854 488 797 573Q740 657 638 704Q535 750 398 750L0 750L0 0M256 230L256 520L418 520Q473 520 513 503Q552 485 573 453Q594 420 594 375Q594 329 573 297Q552 265 513 248Q473 230 418 230M1279 768Q1172 768 1088 730Q1003 691 954 622Q905 552 905 460Q905 369 953 301Q1000 233 1082 195Q1164 157 1266 157Q1373 157 1448 203Q1523 248 1563 332Q1603 415 1603 529L1190 529Q1211 555 1248 569Q1292 586 1359 586Q1421 586 1480 572Q1539 558 1589 532L1589 686Q1525 726 1450 747Q1374 768 1279 768M1171 390L1375 390Q1372 384 1369 378Q1354 354 1331 342Q1308 329 1276 329Q1239 329 1214 344Q1188 358 1175 383Q1173 386 1171 390M2029 768Q1922 768 1838 730Q1753 691 1704 622Q1655 552 1655 460Q1655 369 1703 301Q1750 233 1832 195Q1914 157 2016 157Q2123 157 2198 203Q2273 248 2313 332Q2353 415 2353 529L1940 529Q1961 555 1998 569Q2042 586 2109 586Q2171 586 2230 572Q2289 558 2339 532L2339 686Q2275 726 2200 747Q2124 768 2029 768M1921 390L2125 390Q2122 384 2119 378Q2104 354 2081 342Q2058 329 2026 329Q1989 329 1964 344Q1938 358 1925 383Q1923 386 1921 390M2428 915L2428 175L2682 175L2682 263Q2715 221 2760 194Q2824 157 2905 157Q2990 157 3053 195Q3116 233 3152 302Q3187 371 3187 463Q3187 554 3152 623Q3116 692 3053 730Q2990 768 2905 768Q2823 768 2760 730Q2715 703 2682 661L2682 915L2428 915M2931 463Q2931 430 2918 404Q2904 378 2880 363Q2855 348 2823 348Q2790 348 2759 363Q2728 378 2705 404Q2682 430 2672 463Q2682 496 2705 522Q2728 547 2759 562Q2790 577 2823 577Q2855 577 2880 562Q2904 547 2918 522Q2931 496 2931 463M3270 375L3230 175L3490 175L3515 322Q3528 285 3546 253Q3572 209 3612 183Q3652 157 3712 157Q3727 157 3743 159Q3759 160 3778 163L3778 378Q3744 372 3717 370Q3690 367 3669 367Q3631 367 3598 381Q3565 394 3545 429Q3524 464 3524 529L3524 750L3270 750"};
function logoHtml(){const {w,h,cut,d}=LOGO,f=110,o=v=>(v/h).toFixed(4);
 return `<h1 class="logo" style="--lo:${((h-cut)/w).toFixed(4)}" aria-label="${esc(tt("brand"))}"><svg viewBox="0 0 ${w} ${h}" aria-hidden="true" focusable="false"><defs><path id="dpr-lg" d="${d}"/>`+
  `<linearGradient id="dpr-lgt" x1="0" y1="0" x2="0" y2="1"><stop offset="${o(cut-f)}" stop-color="#fff"/><stop offset="${o(cut-8)}" stop-color="#000"/></linearGradient>`+
  `<mask id="dpr-lgm" maskContentUnits="objectBoundingBox"><rect width="1" height="1" fill="url(#dpr-lgt)"/></mask>`+
  `<filter id="dpr-lgf" x="-4%" y="-15%" width="108%" height="130%"><feGaussianBlur stdDeviation="26"/></filter></defs>`+
  `<use href="#dpr-lg" class="lgu" filter="url(#dpr-lgf)"/><use href="#dpr-lg" class="lgd" transform="translate(0 34)" filter="url(#dpr-lgf)" mask="url(#dpr-lgm)"/><use href="#dpr-lg" class="lgs" mask="url(#dpr-lgm)"/></svg></h1>`}
function home(){if(CHS)chStop(); // odchod z výzvy: konec pollingu, duchů a jazyka výzvy
 view=null;if(LANG!==SET.lang)setLang(SET.lang);chSetUrl("");menuBase();view=home;verMenu(); // kontrola nové verze (src/verze.js)
 const rec=b=>b?tt("home.rec",{m:fmt(b)}):tt("home.norec"),M=[["hl","#8ef0c6",ms.hl.best],["est","#63b6ff",ms.est.best]].map(([k,c,b])=>[k,c,tt("mode."+k),b]);
 swap(`<button class="gear" id="gear" type="button" aria-label="${tt("set.gear")}" title="${tt("set.gear")}">${ic("set")}</button>${logoHtml()}<div class="dlw" id="dlw">${dlCardHtml()}</div><div class="modes hm hmh">${M.map(([k,c,t,b],i)=>modeTile(k,c,i,`<span class="mr${b?"":" no"}">${rec(b)}</span>`)).join("")}</div>
 <div class="hch"><button class="btn g sm" id="chn" type="button">${ic("ch")}${tt("ch.btn")}</button><button class="btn g sm" id="chk" type="button">${ic("code")}${tt("ch.have")}</button></div>`,
  ()=>{for(const b of card.querySelectorAll(".mode"))b.onclick=()=>openMode(b.dataset.m);$("gear").onclick=settings;dlWire();$("chn").onclick=chNew;$("chk").onclick=()=>chCode("")})}
/* společný seskok z lodi pro všechny režimy. Karta se vytvoří hned při tapnutí a input dostane fokus v rámci
   tapnutí (jinak iOS neotevře klávesnici); do dopadu je karta skrytá třídou .stage.intro. */
function launch(html,setup,first){view=null;document.body.classList.remove("menu","chal","done","dlr");target=0;o2();card.onclick=null;stopT();clearTimeout(advT);advT=null;busy=false;
 // poloha lodi a hladiny se změří ještě s úvodní kartou, pak se karta přepne do herního rozložení
 const done=()=>{document.removeEventListener("pointerdown",skip,true);stage.classList.remove("intro");card.classList.remove("in");void card.offsetWidth;card.classList.add("in");first()};
 if(RM){S.m="dive";S.co=0;S.dv=null;depth=0}else{beginRoll(done);stage.classList.add("intro")}
 clearTimeout(swap.t);swap.t=0;stage.classList.add("play");card.classList.remove("out","in");card.innerHTML=html;CG.dirty=true;void card.offsetWidth;card.classList.add("in");
 const a=setup&&setup();
 // iOS otevře klávesnici jen při fokusu v rámci tapnutí → fokus hned teď, karta je zatím neviditelná
 if(a)try{a.focus({preventScroll:true})}catch(e){}
 if(RM){first();return}
 // tapnutí během seskoku ho zrychlí (doběhne plynule za zlomek sekundy), fokus inputu zůstane
 function skip(e){if(a&&e.target&&e.target.closest&&e.target.closest("#f"))return;e.preventDefault();if(a)try{a.focus({preventScroll:true})}catch(_){}S.sp=6}
 document.addEventListener("pointerdown",skip,true)}
/* ---------- společné pro všechny režimy ---------- */
/* přepnutí jazyka bez reloadu: relang() překreslí všechny texty aktuální obrazovky ze slovníků I18N.
   view = funkce, která aktuální kartu (úvod, nastavení, návod, výsledky) vykreslí znovu; ve hře run.paint() přepíše
   otázku nebo výsledek odpovědi na místě (časovač ani stav hry se nemění) a run.statics() texty pevné části karty. */
let view=null;
function relang(){const x=window.KRILLION_SFX;if(x&&x.paint)x.paint();o2();
 if(run&&stage.classList.contains("play")){for(const f of[run.statics,run.opts,run.paint])if(f)f(true);return}
 if(view){swap.now=true;try{view(true)}finally{swap.now=false}}}
LANG_HOOKS.push(relang);
let ms=loadModes(localStorage);const saveM=later(()=>saveModes(localStorage,ms),700);
const flushAll=()=>saveM.flush();addEventListener("pagehide",flushAll);document.addEventListener("visibilitychange",()=>{if(document.hidden)flushAll()});
const HL_T=15,HL_O2=3,EST_N=10,EST_T=30;
/* časový pruh: zbývající čas z performance.now() (konec = start + limit), kreslí se v requestAnimationFrame přes
   transform: scaleX. Během vyhodnocování (busy) se čas zastaví a konec se posune o dobu pauzy. Smyčka skončí s otázkou. */
let tm=null;
function stopT(){if(tm){cancelAnimationFrame(tm.raf);tm=null}}
function tick(sec,onEnd){stopT();limit=left=sec;const b0=$("bar"),p0=$("prog");if(b0)b0.style.transform="scaleX(1)";if(p0)p0.classList.remove("low","pause");
 const t={raf:0,end:performance.now()+sec*1000,pausedAt:0,prev:performance.now()};tm=t;
 const f=now=>{if(tm!==t)return;const b=$("bar"),p=$("prog");if(!b||!p){stopT();return}
  // aplikace na pozadí (iPhone: přepnutí aplikace, zamčení) – snímky neběží, čas se nepočítá
  if(now-t.prev>400&&!t.pausedAt)t.end+=now-t.prev-17;t.prev=now;
  if(busy){if(!t.pausedAt)t.pausedAt=now}else if(t.pausedAt){t.end+=now-t.pausedAt;t.pausedAt=0}
  if(p.classList.contains("pause")!==busy)p.classList.toggle("pause",busy);
  left=Math.max(0,((t.pausedAt||now)-t.end)/-1000);const sx=(left/limit).toFixed(4);if(sx!==t.sx){t.sx=sx;b.style.transform="scaleX("+sx+")"}
  const low=left<6;if(p.classList.contains("low")!==low)p.classList.toggle("low",low);
  if(left<=0){stopT();onEnd();return}t.raf=requestAnimationFrame(f)};
 t.raf=requestAnimationFrame(f)}
function ouch(){hurt=1;const f=$("flash");f.classList.add("on");setTimeout(()=>f.classList.remove("on"),60);buzz([40,30,40])}
function ascendLater(){const r0=run;setTimeout(()=>{if(run===r0&&S.m==="dive")beginAscent()},700)}
/* ---------- návod při prvním spuštění režimu, nastavení, koncová obrazovka a sdílení ---------- */
// dlaždice režimu (úvod i výběr režimu výzvy): ikona režimu ic(k) v barvě režimu --c (bez podkladu), název, volitelně rekord
// všechny ikony (režimy, výzva, kód, nastavení, účet, zvuk, plamen) jsou v sadě src/ikony.js
const modeTile=(k,c,i,x="")=>`<button class="mode" type="button" data-m="${k}" style="--c:${c};--i:${i}"><span class="mi" aria-hidden="true">${ic(k)}</span><span class="mn">${tt("mode."+k)}</span>${x}</button>`;
const MODE_START={hl:c=>startHL(c),est:c=>startEst(c),dl:()=>startDaily()}; // c = výzva {m, s: seed} (src/vyzva.js), jinak nic; dl = Denní ponor (src/denni.js)
// návody: [název, barva, body, text tlačítka?]; čísla z konfigurace hry – texty ze slovníku v jazyce hry
const HELPC={hl:"#8ef0c6",est:"#63b6ff",dl:"#ffd36e"};
const HELPP={hl:{s:STREAK_N,n:HL_O2},est:{n:EST_N},dl:{n:DAILY.N,t:EST_T}};
const HELP=k=>[tt("mode."+k),HELPC[k],[1,2,3].map(i=>tt(`help.${k}.${i}`,k==="est"&&i===3?{n:EST_T}:HELPP[k]))];
function openMode(k){if(k==="dl"&&dlPlayed(dlToday())){dlResult(false);return}if(SET.seen[k])MODE_START[k]();else helpCard(k)}
// tlačítko „Ponořit se“ spouští hru přímo v tapnutí → iOS otevře klávesnici (viz launch)
function helpCard(k,back){view=()=>helpCard(k,back);const[ti,c,P,go]=HELP(k);
 swap(`<div class="help" style="--c:${c}"><div class="qn">${tt("help.head")}</div><h2 class="hi">${ic(k)}<span>${ti}</span></h2><ol>${P.map((x,i)=>`<li style="--i:${i}"><i aria-hidden="true">${i+1}</i><span>${x}</span></li>`).join("")}</ol>
 <div class="row"><button class="btn" id="hgo" type="button">${go||tt("help.go")}</button></div><button class="skip${back?" back":""}" id="hbk" type="button">${tt(back?"help.back":"help.other")}</button></div>`,()=>{
  $("hgo").onclick=()=>{SET.seen[k]=1;saveSet();accDirty();MODE_START[k]()};$("hbk").onclick=back||home})}
// přepínač jazyka vpravo nahoře (mimo kartu): přepne hned bez reloadu (setLang → LANG_HOOKS → relang), uloží se do nastavení
function langSw(){let w=$("lsw");if(!w){w=document.createElement("div");w.id="lsw";w.className="lsw glass";w.setAttribute("role","radiogroup");document.body.appendChild(w);
  w.onclick=e=>{const b=e.target.closest("button[data-l]");if(!b)return;const l=b.dataset.l;if(l===LANG)return;SET.lang=l;saveSet();accTouchLang();setLang(l)}}
 w.setAttribute("aria-label",tt("set.lang"));w.innerHTML=LANGS.map(l=>`<button type="button" role="radio" lang="${l}" aria-checked="${l===LANG}" aria-label="${esc(LANG_LABEL[l][1])}" data-l="${l}">${esc(LANG_LABEL[l][0])}</button>`).join("")}
langSw();LANG_HOOKS.push(langSw);
function settings(){view=settings;syncSnd();const sfx=window.KRILLION_SFX,row=(k,t,d)=>`<button class="sw" type="button" role="switch" aria-checked="${SET[k]}" data-k="${k}"><span><b>${t}</b><small>${d}</small></span><i aria-hidden="true"></i></button>`;
 swap(`<div class="setc"><div class="qn">${tt("brand")}</div><h2 class="hi">${ic("set")}<span>${tt("set.title")}</span></h2>
 <div class="sets">
 ${row("anim",tt("set.anim"),tt("set.anim.d"))}
 ${CANBUZZ?row("vib",tt("set.vib"),tt("set.vib.d")):""}
 ${sfx?row("snd",tt("set.snd"),tt("set.snd.d")):""}</div>
 ${OSRM.matches?`<p class="hnote">${tt("set.osrm")}</p>`:""}
 <div class="hlp"><span>${tt("set.help")}</span>${Object.keys(HELPC).map(k=>`<button type="button" class="chip ich" data-h="${k}" style="--c:${HELPC[k]}">${ic(k)}${tt("mode."+k)}</button>`).join("")}</div>
 <div class="row"><button class="btn" id="bk" type="button">${tt("set.done")}</button></div></div>`,()=>{
  for(const b of card.querySelectorAll(".sw"))b.onclick=()=>{const k=b.dataset.k;SET[k]=!SET[k];if(k==="snd"&&sfx&&sfx.set)sfx.set(SET.snd);saveSet();b.setAttribute("aria-checked",String(SET[k]));if(k==="anim")applyMotion();if(k==="vib"&&SET.vib)buzz(25)};
  for(const b of card.querySelectorAll("[data-h]"))b.onclick=()=>helpCard(b.dataset.h,settings);
  $("bk").onclick=home})}
// adresa hry do sdíleného textu (jen veřejná, ne localhost); bez ?fps a podobných parametrů
const GAME_URL=/^https?:$/.test(location.protocol)&&!/^(localhost|127\.|0\.0\.0\.0|\[::1\]|192\.168\.|10\.)/.test(location.hostname)?location.origin+location.pathname.replace(/index\.html$/,""):"";
function copyText(t){try{const a=document.createElement("textarea");a.value=t;a.setAttribute("readonly","");a.style.cssText="position:fixed;left:-9999px;top:0";document.body.appendChild(a);a.select();const ok=document.execCommand("copy");a.remove();return ok}catch(e){return false}}
// výsledky posledních her + jejich časy (st, stejné pořadí – podle nich se výsledky z více zařízení sloučí)
const pushScore=(o,m)=>{o.scores=(o.scores||[]).concat(Math.round(m)).slice(-20);o.st=(Array.isArray(o.st)?o.st:[]).concat(Date.now()).slice(-20)};
/* koncová karta: výsledek, rekord (nový / dosavadní), statistiky, průběh hry, „Ponořit se znovu“ a „Jiný režim“.
   o.ch = výzva, kterou hráč právě hrál (src/vyzva.js) → místo rekordu pořadí, živá tabulka výzvy a odveta */
// view.end = výsledky: bezpečná chvíle pro obnovení na novou verzi (src/verze.js)
function endCard(o){document.body.classList.add("done"); // po konci hry je HUD skrytý (styles.css), launch/menuBase ho vrátí
 if(!o.re){view=re=>endCard(Object.assign(o.mk(),{re}));view.end=1;verMenu()}const{m,prev,ch}=o,rec=!ch&&m>prev&&m>0;
 const chOn=ch&&CHS,anim=!o.re&&!RM&&m>0; // napočítání hloubky jen při prvním zobrazení (ne po změně jazyka) a bez omezení pohybu
 // běžná hra: vlevo hloubka (napočítá se od 0) a stav rekordu, vpravo hloubkoměr; průměr posledních her se neukazuje
 const note=rec?`<div class="rec">${tt("end.newrec")}</div>${anim?`<div class="rbub" aria-hidden="true">${RBUB}</div>`:""}`
  :prev>0?`<div class="recn">${m===prev?tt("end.tie"):tt("end.gap",{m:fmt(prev-m)})}</div>`:"";
 const head=ch?`<div class="big">${fmt(m)}</div>${chOn?`<div class="place" id="cpl">${chPlace()}</div>`:""}`
  :`<div class="ehead"><div class="ehm"><div class="big" id="bigm"><span class="bgv">${fmt(m)}</span><span class="bcn" aria-hidden="true">${fmt(anim?0:m)}</span></div>${note}</div>${depthGauge(m,prev,rec,anim)}</div>`;
 swap(`<div class="end${ch?" chend":" solo"+(o.body?"":" roomy")}"><div class="qn">${esc(o.title)}</div>${head}
 ${chOn?chEndBody():""}
 <div class="stats">${o.stats.map(([k,v],i)=>`<div style="--i:${i}"><b>${v}</b><small>${k}</small></div>`).join("")}</div>${o.note||""}
 ${o.body}${ch?"":`<div class="hist">${tt("end.game",{n:nf(o.runs)})}</div>`}
 ${ch?(chOn?chEndBtns():`<div class="row"><button class="btn" id="chm" type="button">${tt("ch.home")}</button></div>`)
  :`<div class="row erow"><button class="btn" id="nx" type="button">${tt("end.again")}</button><button class="btn g" id="md" type="button">${tt("end.other")}</button></div>`}</div>`,()=>{
  if(rec&&!o.re){burst("#ffd36e",70);buzz([30,50,30,50,90])}
  if(ch){if(chOn)chEndWire();else $("chm").onclick=home;return}
  bigFit();if(anim)depthCount(card.querySelector("#bigm .bcn"),m,1000);
  $("nx").onclick=()=>o.again();$("md").onclick=home});
 if(!o.re)ascendLater()}
// bubliny u nového rekordu (jen CSS animace transform/opacity, jednou; bez animací se neukážou)
const RBUB=[[8,9,0],[18,6,.25],[30,11,.1],[44,7,.4],[57,9,.15],[70,6,.5],[82,10,.05],[92,7,.35]].map(([x,s,d])=>`<i style="--x:${x}%;--s:${s}px;--d:${d}s"></i>`).join("");
// velké číslo hloubky: když se dlouhé číslo (např. „12 345 m“) nevejde vedle hloubkoměru, zmenší se písmo
function bigFit(){const b=$("bigm");if(!b)return;b.style.fontSize="";const w=b.parentNode.clientWidth,g=b.querySelector(".bgv").offsetWidth;if(g>w)b.style.fontSize=Math.floor(parseFloat(getComputedStyle(b).fontSize)*w/g)+"px"}
// napočítání čísla od 0 za dur ms (ease-out); šířku drží skrytá kopie konečné hodnoty (.bgv), takže text neposkakuje
function depthCount(el,m,dur){if(!el)return;const t0=performance.now();
 const f=t=>{if(!el.isConnected)return;const k=Math.min(1,(t-t0)/dur),e=1-Math.pow(1-k,3);el.textContent=fmt(k<1?Math.floor(m*e):m);if(k<1)requestAnimationFrame(f)};requestAnimationFrame(f)}
// „hezký“ krok stupnice ≥ x: 1, 2, 2,5, 5 × 10^n
const niceStep=x=>{const p=Math.pow(10,Math.floor(Math.log10(x)));for(const k of[1,2,2.5,5,10])if(k*p>=x)return k*p;return 10*p};
/* hloubkoměr na koncové kartě: svislá linka (hladina nahoře), rysky po hezkém kroku, značka mé hloubky (napočítá se
   spolu s číslem) a rekordu, u nového rekordu předchozí rekord; popisky se při blízkých hodnotách rozestoupí */
function depthGauge(m,prev,rec,anim){const hi=Math.max(m,prev,1),st=niceStep(hi/4),top=Math.ceil(hi*1.08/st)*st,Y=v=>6+88*v/top;
 let tk="";for(let v=0;v<=top+1e-9;v+=st/2)tk+=`<i class="tk${Math.round(v/st*2)%2?" s":""}" style="--y:${Y(v).toFixed(1)}%"></i>`;
 const M=[{v:m,c:"me"+(rec?" nr":"")+(anim?" an":""),k:"end.g.you"}];if(prev>0)M.push({v:prev,c:rec?"pb old":"pb",k:rec?"end.g.prev":"end.g.best"});
 for(const x of M)x.y=x.l=Y(x.v);
 if(M.length>1){const[a,b]=M,G=30;if(Math.abs(a.l-b.l)<G){const mid=Math.min(88-G/2,Math.max(12+G/2,(a.l+b.l)/2)),dn=a.v>b.v||(a.v===b.v&&!rec);a.l=mid+(dn?G/2:-G/2);b.l=mid+(dn?-G/2:G/2)}}
 for(const x of M)x.l=Math.min(88,Math.max(12,x.l));
 const lab=M.map(x=>tt(x.k)+" "+fmt(x.v)).join(", ");
 return`<div class="dg" role="img" aria-label="${esc(lab)}">${tk}${M.reverse().map(x=>`<div class="gm ${x.c}" style="--y:${x.y.toFixed(1)}%;--l:${x.l.toFixed(1)}%"><i></i><span><small>${tt(x.k)}</small><b>${fmt(x.v)}</b></span></div>`).join("")}</div>`}
const pct=r=>r<2?tt("pct",{n:Math.max(5,Math.round((r-1)*100))}):`${fmtR(r)}×`;
// sekundy navíc na přečtení dlouhého zadání: (délka textu − základ) / znaků za sekundu, nejvýš max
const readT=(len,base,per,max)=>Math.min(max,Math.max(0,Math.round((len-base)/per)));
// stupnice odhadu (logaritmická): uprostřed skutečnost, okraje = 1 000× míň / víc; pásma ±25 %, 2×, 10×
function gauge(g,v,c){if(!(g>0))return"";const x=50+Math.max(-1,Math.min(1,Math.log10(g/v)/3))*50;
 return`<div class="gauge" role="img" aria-label="${esc(tt("gauge.aria",{d:estDiff(g,v)}))}"><span>${tt("gauge.less")}</span><span>${tt("gauge.exact")}</span><span>${tt("gauge.more")}</span><i style="left:${x.toFixed(1)}%;background:${c};box-shadow:0 0 10px ${c}"></i></div>`}
