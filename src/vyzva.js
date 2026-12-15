// Deepr – Výzvy proti kamarádům přes kód (K7M4Q2) nebo odkaz …/?kod=K7M4Q2, se živým sledováním soupeřů.
// Zakladatel vybere režim, ostatní se připojí kódem do lobby; Start spustí všem odpočet 3-2-1 a hrají současně.
// Kdo přijde později (výzva platí 7 dní), hraje proti „duchům“ – uloženým průběhům ostatních ve stejném tempu, jako hráli.
// Všichni mají stejné otázky ve stejném pořadí: výběr ze seedu výzvy s prázdnou pamětí a jen z obsahu jazyka výzvy;
// výzva se nezapisuje do paměti proti opakování ani do rekordů. Server: api/challenge.js (jeden hash na výzvu).
// Blok mezi značkami testuje tests/challenge.test.js. Hráči bez účtu vystupují pod přezdívkou (SET.nick), přihlášení pod jménem.
// Skripty se načítají v pořadí z index.html a sdílejí horní const/let/function (klasické skripty, bez build kroku).
/* ---------- výzva: otázky a přehrávání průběhu (testuje tests/challenge.test.js) ---------- */
// deterministická náhoda: mulberry32, pro každou otázku vlastní proud (seed + číslo otázky)
const chRng=s=>()=>{s=s+0x6D2B79F5|0;let t=Math.imul(s^s>>>15,1|s);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296};
const chRnd=(seed,n)=>chRng((seed^Math.imul(n,0x9E3779B1))>>>0);
// prázdná paměť: výběr ve výzvě nezávisí na historii hráče a nic se do jeho paměti nezapíše
const chMem=()=>({hl:{seq:0,xc:0,il:{},pl:{}},est:{seq:0,cyc:0,ql:{}}});
const chPickHL=run=>pickPair(run.ch.ms,run,chRnd(run.ch.s,run.n));
const chPickEst=run=>pickEst(run.ch.ms,run,chRnd(run.ch.s,run.n));
// výzva pro nový ponor (jen pro správný režim), s vlastní prázdnou pamětí
const chRun=(c,m)=>c&&typeof c==="object"&&c.m===m&&Number.isFinite(c.s)?{m,s:c.s>>>0,ms:chMem()}:null;
// soupeř v čase tau (ms od mého začátku): poslední odpověď, kterou v tu dobu už měl → hloubka, životy, stav.
// Živý soupeř je tak vidět skoro hned, duch dřív dohraného hráče se přehrává ve stejném tempu, jako hrál.
// stav: wait = ještě nehraje, play = hraje, out = došel kyslík (vyšší/nižší), done = dohráno (odhad), left = odešel uprostřed hry
function chAt(p,tau,m,now){const L=p.L||[];let k=0;while(k<L.length&&L[k][3]<=tau)k++;const x=k?L[k-1]:null,all=k===L.length;
 const st=!p.s?"wait":p.e&&all?(m==="hl"?"out":"done"):!p.e&&all&&now-p.up>120000?"left":"play";
 return{d:x?x[1]:0,o:x?x[2]:m==="hl"?3:0,k,st}}
// pořadí do tabulky: hloubka, pak kdo ji měl dřív; kdo ještě nehrál, je na konci
const chRank=P=>P.slice().sort((a,b)=>(b.s>0)-(a.s>0)||b.d-a.d||(a.t||0)-(b.t||0)||a.j-b.j);
/* ---------- konec logiky výzvy ---------- */

/* ---------- výzva: připojení, lobby, odpočet ---------- */
let CHS=null; // aktuální výzva: {code, tok, me, m, l, seed, st (stav ze serveru), off (posun hodin), phase: lobby/count/play/end, L (můj průběh)}
const CH_COL=["#ff8fd8","#ffd36e","#b9a3ff","#7dffb0","#ff9f6e","#7ad7ff"];
const chNow=()=>Date.now()+(CHS?CHS.off:0); // čas serveru
const chMe=()=>CHS&&CHS.st.P.find(p=>p.id===CHS.me);
const chCol=id=>{const o=CHS.st.P.filter(p=>p.id!==CHS.me),i=o.findIndex(p=>p.id===id);return CH_COL[(i<0?0:i)%CH_COL.length]};
const chUrl=()=>GAME_URL||location.origin+location.pathname.replace(/index\.html$/,"");
function chSetUrl(code){try{const u=new URL(location.href);for(const k of["kod","vz","m","l","s","p","n","q","k"])u.searchParams.delete(k);if(code)u.searchParams.set("kod",code);history.replaceState(history.state,"",u.pathname+(u.search||"")+u.hash)}catch(e){}}
// host bez účtu: přezdívka (pamatuje se) + tajné ID zařízení; přihlášený hráč vystupuje pod jménem účtu
const nickField=()=>accIn()?"":`<input class="inp" id="nk" name="nickname" type="text" maxlength="20" autocomplete="nickname" placeholder="${esc(tt("ch.nick"))}" aria-label="${esc(tt("ch.nick"))}" autocorrect="off" spellcheck="false" value="${esc(SET.nick||"")}">`;
function chWho(){if(accIn())return{};const e=$("nk"),n=(e?e.value:SET.nick||"").replace(/\s+/g," ").trim();
 if(n.length<2||n.length>20)throw bad(tt("err.nick.len"));if(n!==SET.nick){SET.nick=n;saveSet()}return{name:n,gid:ACC.gid}}
// „Vyzvat kamaráda“: výběr režimu (karty jako na úvodní obrazovce), tapnutí výzvu založí
function chNew(){menuBase();view=chNew;
 swap(`<div class="chn"><div class="qn">${tt("ch.label")}</div><h2 class="hi">${ic("ch")}<span>${tt("ch.btn")}</span></h2><p class="anote">${tt("ch.new.d")}</p><form class="af" id="af" novalidate>${nickField()}
 <div class="modes hm chm">${["hl","est"].map((k,i)=>modeTile(k,HELPC[k],i)).join("")}</div>
 <p class="aerr" role="alert"></p><button type="submit" hidden></button></form><button class="skip back" id="cbk" type="button">${tt("ch.back")}</button></div>`,()=>{
  const er=card.querySelector(".aerr");$("cbk").onclick=home;$("af").onsubmit=e=>e.preventDefault();
  for(const b of card.querySelectorAll(".mode"))b.onclick=async()=>{if(chNew.busy)return;er.textContent="";
   try{const w=chWho();chNew.busy=1;b.classList.add("busy");const r=await api("/api/challenge",Object.assign({action:"create",m:b.dataset.m,l:LANG},w));track("challenge_create",{mode:b.dataset.m,lang:LANG});chEnter(r)}
   catch(e){er.textContent=e.msg||errText(e);buzz([30,40,30])}finally{chNew.busy=0;b.classList.remove("busy")}}})}
// „Mám kód“: pole na kód (velikost písmen a mezery jedno), odkaz ?kod= ho rovnou vyplní
function chCode(pre){menuBase();view=()=>chCode(($("cc")||{}).value||pre);
 swap(`<div class="chn"><div class="qn">${tt("ch.label")}</div><h2 class="hi">${ic("code")}<span>${tt("ch.have")}</span></h2><p class="anote">${tt("ch.code.d")}</p>
 <form class="af" id="af" method="post" action="#" novalidate><input class="inp ccin" id="cc" name="code" type="text" maxlength="9" autocomplete="off" autocapitalize="characters" autocorrect="off" spellcheck="false" enterkeyhint="go" placeholder="K7M4Q2" aria-label="${esc(tt("ch.code.ph"))}" value="${esc(pre||"")}">${nickField()}
 <p class="aerr" role="alert"></p><div class="row"><button class="btn" type="submit">${tt("ch.join")}</button></div></form><button class="skip back" id="cbk" type="button">${tt("ch.back")}</button></div>`,()=>{
  $("cbk").onclick=home;const c=$("cc");c.oninput=()=>{const v=c.value.toUpperCase();if(v!==c.value)c.value=v};
  if(!MOBILE)try{(pre&&$("nk")||c).focus({preventScroll:true})}catch(e){}
  formGo($("af"),async()=>{const code=c.value.toUpperCase().replace(/\s+/g,"");if(!/^[A-HJ-NP-Z2-9]{6}$/.test(code))throw bad(tt("err.code.bad"));
   const r=await api("/api/challenge",Object.assign({action:"join",c:code},chWho()));track("challenge_join",{});chEnter(r)})})}
// vstup do výzvy (po založení / připojení): jazyk výzvy (jen pro tuto výzvu), adresa ?kod=, lobby nebo rovnou tabulka
function chEnter(j){if(CHS)chStop();const st=j.st;
 CHS={code:j.code,tok:j.tok,me:j.me,m:st.m,l:st.l,seed:st.seed,st,off:st.now-Date.now(),phase:"lobby",L:[],rv:{},seen:new Set(st.P.map(p=>p.id)),pt:0,it:0};
 if(CHS.l!==LANG)setLang(CHS.l);chSetUrl(j.code);
 const me=chMe();if(me&&me.s){CHS.phase="end";chResults();return} // tuhle výzvu už hráč odehrál → výsledky
 chLobby();chPoll()}
function chStop(){const c=CHS;if(!c)return;clearTimeout(c.pt);clearTimeout(c.ct);clearInterval(c.it);CHS=null;RIV.length=0;rvPanel(null);chSetUrl("")}
// odkaz a sdílení: na telefonu nabídka systému, jinak schránka
async function chShare(){const c=CHS;if(!c)return;const url=chUrl()+"?kod="+c.code,txt=tt("ch.shareT."+c.m,{c:c.code});
 if(navigator.share&&MOBILE){try{await navigator.share({text:txt,url});return}catch(e){if(e&&e.name==="AbortError")return}}
 const full=txt+"\n"+url;try{await navigator.clipboard.writeText(full);toast(tt("ch.linkCopied"))}catch(e){toast(tt(copyText(full)?"ch.linkCopied":"share.fail"))}}
async function chCopy(){const c=CHS.code;try{await navigator.clipboard.writeText(c);toast(tt("ch.copied"))}catch(e){toast(tt(copyText(c)?"ch.copied":"share.fail"))}}
const chDate=x=>new Date(x).toLocaleString(LOCALE[LANG],{day:"numeric",month:"numeric",hour:"2-digit",minute:"2-digit"});
function chLobby(){const c=CHS;if(!c)return;view=chLobby;menuBase();document.body.classList.add("chal");
 swap(`<div class="lob" style="--c:${HELPC[c.m]}"><div class="qn">${tt("ch.label")} · ${tt("mode."+c.m)}</div><div id="ser"></div>
 <div class="ccode" aria-label="${esc(tt("ch.code"))}: ${c.code.split("").join(" ")}">${c.code}</div><div class="cval">${tt("ch.until",{d:chDate(c.st.x)})}${c.l!==SET.lang?" · "+tt("ch.inLang",{l:LANG_LABEL[c.l][1]}):""}</div>
 <div class="row crow"><button class="btn g sm" id="lcp" type="button">${tt("ch.copy")}</button><button class="btn g sm" id="lsh" type="button">${tt("ch.share")}</button></div>
 <div class="plist" id="pl" aria-live="polite"></div><div class="lact" id="lact"></div><button class="skip out" id="lbk" type="button">${tt("ch.leave")}</button></div>`,()=>{
  $("lcp").onclick=chCopy;$("lsh").onclick=chShare;$("lbk").onclick=home;c.lact="";chLobbyUpd()})}
// lobby se překresluje na místě (seznam hráčů a akce), bez výměny karty
function chLobbyUpd(){const c=CHS;if(!c||view!==chLobby)return;chWarm();const pl=$("pl"),la=$("lact");if(!pl||!la)return;const now=chNow(),P=c.st.P;
 const se=$("ser"),sh=chSerHtml();if(se&&se._h!==sh){se._h=sh;se.innerHTML=sh}
 const host=P.find(p=>p.id===c.st.h),rows=P.map(p=>{const a=chAt(p,1e12,c.m,now);return`<div class="pr${p.id===c.me?" me":""}"><b>${esc(p.n)}</b>${p.id===c.me?`<span class="tag">${tt("ch.you")}</span>`:""}${p.id===c.st.h?`<span class="tag h">${tt("ch.hostTag")}</span>`:""}<span class="ps s-${a.st}">${p.s?(a.st==="play"?tt("ch.st.play"):fmt(a.d)):tt("ch.st.wait")}</span></div>`}).join("");
 const h=`<div class="pcap">${tt("ch.players",{n:P.length})}</div>${rows}${P.length<2?`<p class="anote">${tt("ch.alone")}</p>`:""}`;if(pl.innerHTML!==h)pl.innerHTML=h;
 const t0=c.st.t0,isHost=c.st.h===c.me;let k,html;
 if(c.phase==="count"){k="count";html=`<div class="cnt" id="cnt" aria-live="assertive"></div><p class="anote">${tt("ch.ready")}</p>`}
 else if(t0&&now>=t0+1500){k="run";html=`<p class="anote">${tt("ch.running")}</p><div class="row"><button class="btn" id="lgo" type="button">${tt("ch.go")}</button></div>`}
 else if(isHost){k="host";html=`<div class="row"><button class="btn" id="lgo" type="button">${tt("ch.start")}</button></div><p class="anote">${tt("ch.startD")}</p>`}
 else{k="wait";html=`<p class="anote wait">${tt("ch.wait",{n:esc(host?host.n:"")})}</p><button class="skip" id="lgo" type="button">${tt("ch.noWait")}</button>`}
 if(c.lact!==k+LANG){c.lact=k+LANG;la.innerHTML=html;const g=$("lgo");if(g)g.onclick=k==="host"?chStart:()=>chGo(true)}
 if(t0&&now<t0+1500&&c.phase==="lobby")chCount()}
async function chStart(){const c=CHS,b=$("lgo");if(!c||c.starting)return;c.starting=1;if(b)b.disabled=true;
 try{const j=await api("/api/challenge",{action:"start",tok:c.tok});if(CHS!==c)return;c.off=j.now-Date.now();c.st.t0=j.t0;chLobbyUpd()}
 catch(e){toast(errText(e));if(b)b.disabled=false}finally{c.starting=0}}
// odpočet 3-2-1 do t0 (čas serveru); hráč se na serveru zapíše jako hrající hned na začátku odpočtu
// sprity duchů soupeřů (barvy podle pořadí hráčů, chCol) se postaví předem po jednom snímku za snímek hry (WARMQ v
// src/zvirata.js) – v lobby a při odpočtu; jinak by se všechny stavěly v prvních snímcích hry naráz
const CHW=new Set();
function chWarm(){const c=CHS;if(!c||!c.st||!c.st.P)return;const n=Math.min(CH_COL.length,Math.max(0,c.st.P.length-1));
 for(let i=0;i<n;i++){const col=CH_COL[i];if(!CHW.has(col)){CHW.add(col);WARMQ.push(()=>ghostWarm(col))}}}
function chCount(){const c=CHS;if(!c||c.phase!=="lobby")return;c.phase="count";c.lact="";chLobbyUpd();chBegin();chWarm();
 const step=()=>{if(CHS!==c||c.phase!=="count")return;const left=c.st.t0-chNow(),n=Math.min(3,Math.ceil(left/1000)),e=$("cnt");
  if(left<=0){chGo(false);return}
  if(e&&e.dataset.n!==String(n)){e.dataset.n=n;e.textContent=n;replay(e,"pop");buzz(15);const x=window.KRILLION_SFX;if(x&&x.on)x.play("tick")}
  c.ct=setTimeout(step,Math.min(250,Math.max(20,left%1000||1000)))};step()}
// zápis začátku hry na serveru (každý hráč jen jednou); token s časem začátku pak podepisuje průběh
function chBegin(){const c=CHS;if(!c)return Promise.resolve();if(c.bp)return c.bp;
 c.bp=api("/api/challenge",{action:"begin",tok:c.tok}).then(j=>{if(CHS!==c)return;c.ptok=j.tok;c.off=j.now-Date.now();chSend()})
  .catch(e=>{if(CHS!==c)return;c.bp=null;if(e.code==="ch.played"){toast(errText(e));if(c.phase==="play"&&run&&run.ch){run=null;stopT();clearTimeout(advT);advT=null}c.phase="end";chResults()}else if(e.code!=="net")toast(errText(e));else setTimeout(()=>{if(CHS===c&&!c.ptok)chBegin()},3000)});
 return c.bp}
// start hry výzvy (po odpočtu nebo tapnutím „Ponořit se“ – pak v rámci tapnutí kvůli klávesnici na iOS)
function chGo(tap){const c=CHS;if(!c||c.phase==="play"||c.phase==="end")return;c.phase="play";clearTimeout(c.ct);chBegin();
 c.it=setInterval(chTick,500);MODE_START[c.m]({m:c.m,s:c.seed})}
/* ---------- průběh: odeslání po každé odpovědi ---------- */
// volá se z režimů: první otázka (začátek mého času), odpověď (správně, hloubka, životy), konec hry
function chStarted(){if(CHS&&CHS.phase==="play"&&!CHS.start){CHS.start=performance.now();chTick()}}
function chAnswer(ok,d,o){const c=CHS;if(!c||c.phase!=="play")return;const last=c.L.length?c.L[c.L.length-1][3]:-1;
 c.L.push([ok?1:0,Math.round(d),o,Math.max(Math.round(performance.now()-(c.start||performance.now())),last+160)]);chSend();chTick()}
function chFinish(){const c=CHS;if(!c||c.phase!=="play")return;c.phase="end";c.done=1;clearInterval(c.it);RIV.length=0;rvPanel(null);chSend();chPoll()}
// odeslání celého mého průběhu (idempotentní): když běží jiné, pošle se po něm nejnovější stav; bez sítě se zkusí znovu
function chSend(){const c=CHS;if(!c||!c.ptok||!c.L.length&&!c.done)return;if(c.sending){c.more=1;return}c.sending=1;c.more=0;const n=c.L.length,e=c.done?1:0;
 api("/api/challenge",{action:"prog",tok:c.ptok,L:c.L,e}).then(()=>{c.sent=n;c.sentE=e})
  .catch(x=>{if(x.code==="net"||x.status>=500)setTimeout(()=>{if(c.sent!==c.L.length||c.sentE!==(c.done?1:0))chSend()},3000);else console.warn("výzva: průběh odmítnut",x.code)})
  .finally(()=>{c.sending=0;if(c.more&&CHS===c)chSend()})}
/* ---------- polling: jeden dotaz na celou výzvu, jen v lobby, ve hře a na výsledcích; na pozadí stojí ---------- */
function chDelay(){const c=CHS;if(!c)return 0;const now=chNow(),P=c.st.P.filter(p=>p.id!==c.me),live=P.some(p=>p.s&&!p.e&&now-p.up<60000);
 if(c.phase==="lobby"||c.phase==="count")return 2000;
 if(c.phase==="play")return live?2000:6000;
 if(Date.now()-(c.endAt||(c.endAt=Date.now()))>15*60000)return 0; // výsledky se obnovují nejvýš 15 minut
 return live?2000:P.some(p=>!p.s)||P.some(p=>p.s&&!p.e&&now-p.up<120000)?6000:15000} // všichni dohráli → občas kvůli pozdním hráčům
function chPoll(){const c=CHS;if(!c)return;clearTimeout(c.pt);c.pt=0;if(document.hidden)return;const t0=Date.now();
 api("/api/challenge?c="+c.code).then(st=>{if(CHS!==c)return;c.off=st.now-(t0+Date.now())/2;chState(st)})
  .catch(e=>{if(CHS===c&&e.code==="code.none"&&c.phase!=="play"){toast(errText(e));home()}})
  .finally(()=>{if(CHS!==c||document.hidden||c.pt)return;const d=chDelay();if(d)c.pt=setTimeout(chPoll,d)})}
document.addEventListener("visibilitychange",()=>{if(!document.hidden&&CHS&&!CHS.pt)chPoll()});
function chState(st){const c=CHS;for(const p of st.P)if(p.id!==c.me)dlFriend(p.id,p.n); // soupeři → kamarádi v Denním ponoru (src/denni.js)
 for(const p of st.P)if(!c.seen.has(p.id)){c.seen.add(p.id);if(c.phase==="lobby"||c.phase==="count")chNote(tt("ch.n.join",{n:p.n}))}
 const hadRm=c.st.rm;c.st=st;
 if(c.phase==="lobby"||c.phase==="count")chLobbyUpd();else if(c.phase==="play")chTick();else{chResUpd();if(st.rm&&!hadRm&&!c.myRm)chNote(tt("ch.rmReady"))}}
/* ---------- živé sledování ve hře: duchové v oceánu (RIV, src/vykreslovani.js), panel v HUD, hlášky ---------- */
let chQ=[],chQT=0;
function chNote(s){chQ.push(s);if(!chQT)chNext()}
function chNext(){const s=chQ.shift();if(!s){chQT=0;return}toast(s);chQT=setTimeout(chNext,2700)}
function chTick(){const c=CHS;if(!c||c.phase!=="play"||!c.start||!run)return;const tau=performance.now()-c.start,now=chNow(),my=run.pts||0,R=[],sw=c.st.sr&&c.st.sr.g?c.st.sr.w||{}:null,wo=id=>sw?sw[id]|0:-1;
 for(const p of c.st.P){if(p.id===c.me||!p.s)continue;const a=chAt(p,tau,c.m,now);R.push({id:p.id,n:p.n,d:a.d,st:a.st,t:a.k?p.L[a.k-1][3]:0,j:p.j,s:1,c:chCol(p.id),w:wo(p.id)})}
 // hlášky: předjetí (oběma směry) a konec soupeře
 for(const r of R){const v=c.rv[r.id];if(v){
  if(v.d<=c.my&&r.d>my&&r.d>0)chNote(tt("ch.n.pass",{n:r.n}));else if(v.d>c.my&&r.d<my)chNote(tt("ch.n.youPass",{n:r.n}));
  if(v.st!==r.st&&(r.st==="out"||r.st==="done"||r.st==="left"))chNote(tt(r.st==="out"?"ch.n.out":r.st==="done"?"ch.n.done":"ch.n.left",{n:r.n,m:fmt(r.d)}))}
  c.rv[r.id]={d:r.d,st:r.st}}
 c.my=my;
 // duchové: plynule klesají do své hloubky (vyhlazení v kreslení)
 const keep=new Set(R.map(r=>r.id));for(let i=RIV.length-1;i>=0;i--)if(!keep.has(RIV[i].id))RIV.splice(i,1);
 for(const r of R){let g=RIV.find(x=>x.id===r.id);if(!g){g={id:r.id,n:r.n,c:r.c,d:r.d,y:r.d,st:r.st};RIV.push(g)}g.d=r.d;g.st=r.st;g.c=r.c}
 rvPanel(R.length?R.concat({id:c.me,n:accIn()?ACC.name:SET.nick||tt("ch.you"),d:my,st:"play",me:1,t:tau,s:1,j:0,c:"#fff",w:wo(c.me)}):null)}
// panel v HUD: jména, hloubka a stav, seřazeno podle hloubky; řádky se posouvají přes transform (animace předjetí)
const RV_H=24,RVI={play:"▸",out:"✕",done:"✓",left:"✕",wait:"…"};
function rvPanel(list){let p=$("rv");if(!list){if(p)p.classList.remove("on");return}
 if(!p){p=document.createElement("div");p.id="rv";p.className="rv glass";p.setAttribute("role","list");document.body.appendChild(p);p._r=new Map()}
 p.setAttribute("aria-label",tt("ch.panel"));const max=document.body.classList.contains("kb")?3:MOBILE?5:7,S=chRank(list);let show=S.slice(0,max);
 if(!show.some(x=>x.me)){show=S.slice(0,max-1).concat(S.find(x=>x.me))}
 const seen=new Set();show.forEach((x,i)=>{let r=p._r.get(x.id);if(!r){r=document.createElement("div");r.className="rvr"+(x.me?" me":"");r.setAttribute("role","listitem");r.innerHTML=`<i></i><b></b><em class="rvw"></em><span class="rvd"></span><span class="rvs"></span>`;r.style.transform=`translateY(${i*RV_H}px)`;p.appendChild(r);p._r.set(x.id,r)}
  seen.add(x.id);const y=`translateY(${i*RV_H}px)`;if(r.style.transform!==y)r.style.transform=y;r.style.opacity="1";
  const w=x.w>=0?x.w:-1,k=x.n+"|"+x.d+"|"+x.st+"|"+x.c+"|"+w;if(r._k!==k){r._k=k;r.children[0].style.background=x.c;r.children[1].textContent=x.n;r.children[2].textContent=w<0?"":nf(w);r.children[2].hidden=w<0;r.children[3].textContent=fmt(x.d);r.children[4].textContent=RVI[x.st]||"";r.dataset.st=x.st;r.setAttribute("aria-label",`${x.n}: ${fmt(x.d)}, ${tt("ch.st."+(x.st==="left"?"out":x.st))}${w<0?"":", "+tt("ser.wins",{k:tt("ser.title"),n:w})}`)}});
 for(const[id,r]of p._r)if(!seen.has(id)){r.style.opacity="0"}
 p.style.height=show.length*RV_H+10+"px";p.classList.add("on")}
/* ---------- série odvet: skóre výher (počítá a ukládá server, přichází v každém stavu výzvy jako st.srr, výsledek výzvy st.dn) ---------- */
// hráči série podle výher; vedoucí = jediný s nejvíc výhrami
function chSer(sr){if(!sr||!sr.g)return null;const N=sr.n||{},S=Object.keys(sr.w||{}).map(id=>({id,n:String(N[id]||"?"),w:sr.w[id]|0})).sort((a,b)=>b.w-a.w||a.n.localeCompare(b.n));
 return{S,lead:S.length>1&&S[0].w>S[1].w?S[0].id:"",g:sr.g|0,d:sr.d|0}}
// skóre série: dva hráči „filip 3 : 2 petr“ (já vlevo), víc hráčů = tabulka; add = komu se právě přičetla výhra (animace)
function chSerHtml(add,big){const c=CHS,s=c&&chSer(c.st.sr);if(!s)return"";
 const nm=x=>`<span class="srn">${x.id===s.lead?CROWN:""}<b>${esc(x.n)}</b></span>`,num=x=>`<span class="srv${x.id===add?" add":""}">${nf(x.w)}</span>`;
 let body;if(s.S.length===2){let[a,b]=s.S;if(b.id===c.me)[a,b]=[b,a];body=`<div class="sduo" role="img" aria-label="${esc(a.n)} ${a.w} : ${b.w} ${esc(b.n)}">${nm(a)}${num(a)}<span class="srs">:</span>${num(b)}${nm(b)}</div>`}
 else body=`<div class="stab">${s.S.map((x,i)=>`<div class="srr${x.id===c.me?" me":""}" style="--i:${i}">${nm(x)}${num(x)}</div>`).join("")}</div>`;
 return`<div class="ser${big?" big":""}"><div class="srh">${tt("ser.title")} · ${tt("ser.games",{n:s.g})}</div>${body}<div class="srl">${s.lead?tt("ser.lead",{n:esc(s.S[0].n)}):tt("ser.tie")}${s.d?" · "+tt("riv.draws",{n:s.d}):""}</div></div>`}
// konec výzvy: skóre série výrazně, po výsledku animace přičtení výhry vítězi (jednou)
function chSerEnd(){const c=CHS;if(!c||c.st.P.length<2)return"";const dn=c.st.dn;
 if(dn===null||dn===undefined)return chSerHtml("",1)+`<p class="anote spend">${tt("ser.pend")}</p>`;
 if(!c.serAnim){c.serAnim=dn||"-";if(dn){buzz([20,40,20]);const x=window.KRILLION_SFX;if(x&&x.on)x.play("streak")}}
 const w=dn&&chSer(c.st.sr)?.S.find(x=>x.id===dn);
 return chSerHtml(dn,1)+`<p class="anote sres${dn?" win":""}">${dn?tt("ser.win",{n:esc(w?w.n:"")}):tt("ser.draw")}</p>`}
/* ---------- výsledky: tabulka výzvy (obnovuje se, dokud ostatní nedohrají) a odveta ---------- */
// řádky tabulky: můj průběh je místní (může být napřed před serverem), ostatní podle serveru
function chRows(){const c=CHS,now=chNow();return c.st.P.map(p=>{const mine=p.id===c.me,L=mine&&c.L.length?c.L:p.L||[],a=chAt(Object.assign({},p,{L,e:mine&&c.done?1:p.e}),1e12,c.m,now);
 return{id:p.id,n:p.n,d:a.d,st:a.st,s:p.s||(mine&&c.L.length?1:0),t:L.length?L[L.length-1][3]:0,j:p.j,k:L.length,me:mine}})}
function chTable(){const c=CHS;if(!c)return"";const R=chRank(chRows()),st=x=>x.st==="play"?`${tt("ch.st.play")} · ${tt("ch.q",{n:x.k+1})}`:tt("ch.st."+(x.st==="left"?"out":x.st));
 const live=R.some(x=>x.st==="play"&&!x.me);
 return`<div class="ctab" role="table">${R.map((x,i)=>`<div class="ctr${x.me?" me":""}" role="row" style="--i:${i}"><span class="ck" role="cell">${x.s?i+1+".":"–"}</span><b class="cn" role="cell">${esc(x.n)}${x.me?` <span class="tag">${tt("ch.you")}</span>`:""}</b><span class="cd" role="cell">${x.s?fmt(x.d):""}</span><span class="cs s-${x.st}" role="cell">${st(x)}</span></div>`).join("")}</div>
 <p class="anote ctn">${tt(live?"ch.tableWait":"ch.tableDone")}</p>`}
const chPlace=()=>{const R=chRank(chRows()).filter(x=>x.s),i=R.findIndex(x=>x.me);return i<0||R.length<2?"":tt("ch.place",{k:i+1,n:R.length})};
function chResUpd(){const c=CHS;if(!c)return;const se=$("cser");if(se){const h=chSerEnd();if(se._h!==h){se._h=h;se.innerHTML=h}}const t=$("ctab"),p=$("cpl"),b=$("cr");if(t){const h=chTable();if(t._h!==h){t._h=h;t.innerHTML=h}}if(p)p.textContent=chPlace();if(b)b.textContent=tt(c.st.rm&&!c.myRm?"ch.rmJoin":"ch.rematch")}
// výsledky bez odehrané hry v tomto zařízení (znovu otevřený kód, už odehraná výzva)
function chResults(){const c=CHS;if(!c)return;view=chResults;menuBase();document.body.classList.add("chal");
 const me=chRows().find(x=>x.me)||{d:0};
 swap(`<div class="end chend"><div class="qn">${esc(tt("ch.endTitle",{mode:tt("mode."+c.m)}))}</div><div class="big">${fmt(me.d)}</div><div class="place" id="cpl">${chPlace()}</div>${chEndBody()}${chEndBtns()}</div>`,()=>{chEndWire();chPoll()})}
const chEndBody=()=>`<div id="cser">${chSerEnd()}</div><div id="ctab">${chTable()}</div>`;
const chEndBtns=()=>`<div class="row"><button class="btn gold" id="cr" type="button">${tt(CHS.st.rm&&!CHS.myRm?"ch.rmJoin":"ch.rematch")}</button><button class="btn g" id="chm" type="button">${tt("ch.home")}</button></div>`;
function chEndWire(){$("cr").onclick=chRematch;$("chm").onclick=home}
// odveta: nová výzva se stejným režimem; kdo ji založí, je zakladatel, ostatní se k ní přidají ze své tabulky
async function chRematch(){const c=CHS,b=$("cr");if(!c||c.rmBusy)return;c.rmBusy=1;if(b)b.disabled=true;
 try{const j=await api("/api/challenge",{action:"rematch",tok:c.ptok||c.tok});
  const n=j.tok?j:await api("/api/challenge",Object.assign({action:"join",c:j.code},chWho()));if(CHS!==c)return;c.myRm=1;chEnter(n)}
 catch(e){toast(e.msg||errText(e));if(b)b.disabled=false}finally{c.rmBusy=0}}
// při startu: ?kod= vyplní kód (hráč jen potvrdí, případně zadá přezdívku); starý odkaz s výsledkem (?vz=) už neplatí
function chalStart(){let u;try{u=new URLSearchParams(location.search)}catch(e){return false}
 if(u.has("vz")){chSetUrl("");setTimeout(()=>toast(tt("ch.old")),900);return false}
 if(!u.has("kod"))return false;chCode(String(u.get("kod")||"").toUpperCase().replace(/[^A-Z0-9]/g,"").slice(0,6));return true}
