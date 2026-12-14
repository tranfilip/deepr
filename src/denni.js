// Deepr – Denní ponor (klient): karta na úvodu, hra (režim Odhad se 6 otázkami dne ze serveru), výsledek se srovnáním
// s ostatními, série dní 🔥, odpočet do další hádanky a jednorázová nabídka účtu. Pravidla jsou v src/denni-pravidla.js (DAILY),
// server v api/daily.js. Skripty se načítají v pořadí z index.html a sdílejí horní const/let/function (klasické skripty).
/* ---------- stav v tomto zařízení (localStorage „krillion-denni“) ----------
   h = {číslo hádanky: hloubka} (historie → série dní; synchronizuje se s účtem, src/slouceni.js),
   cur = dnešní pokus {n, q: otázky ze serveru, g: odhady, st: začátek, done, sent} – zapisuje se hned po každé odpovědi,
   takže reload uprostřed hry pokus dohraje (bez odpovědi = 0 m) a nová hra téhož dne už nezačne,
   res = poslední souhrn ze serveru {n, at, me, st, fr}, ao = nabídka účtu už ukázaná při sérii 5 / 15, bs = nejdelší série dní,
   fr = soupeři z výzev v tomto zařízení {ID: jméno} (žebříček kamarádů). */
const DKEY="krillion-denni";
const DL=(()=>{const o={h:{},cur:null,res:null,ao:0,fr:{},bs:0};
 try{const r=JSON.parse(localStorage.getItem(DKEY)||"null");if(r&&typeof r==="object"){
  if(r.h&&typeof r.h==="object")for(const k in r.h)if(/^\d+$/.test(k)&&Number.isFinite(+r.h[k]))o.h[k]=+r.h[k];
  const c=r.cur;if(c&&typeof c==="object"&&Number.isInteger(c.n)&&Array.isArray(c.q)&&c.q.length===DAILY.N&&Array.isArray(c.g))o.cur=c;
  if(r.res&&typeof r.res==="object"&&Number.isInteger(r.res.n))o.res=r.res;o.ao=+r.ao||0;o.bs=Math.max(0,Math.round(+r.bs||0));
  if(r.fr&&typeof r.fr==="object"&&!Array.isArray(r.fr))for(const k in r.fr)if(typeof r.fr[k]==="string")o.fr[k]=r.fr[k].slice(0,20)}}catch(e){}
 return o})();
const dlSave=()=>{DL.bs=Math.max(DL.bs,SYNC.longest(DL.h));try{localStorage.setItem(DKEY,JSON.stringify(DL))}catch(e){}};
const dlToday=()=>DAILY.numOf(new Date());
const dlStreak=()=>DAILY.streak(DL.h,dlToday());
// nejdelší dosažená série: uložená (i z účtu, src/slouceni.js) a nejméně nejdelší řada v historii
const dlBest=()=>Math.max(DL.bs,SYNC.longest(DL.h),dlStreak());
// pokus je spotřebovaný, jakmile hra začne (i když ji hráč nedohraje)
const dlPlayed=n=>DL.h[n]!==undefined||!!(DL.cur&&DL.cur.n===n&&DL.cur.st);
const DL_ICON='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3.5" y="5" width="17" height="15.5" rx="3"/><path d="M3.5 10h17M8 3v4M16 3v4"/><path d="M9 14.6l2 2 4-4"/></svg>';
// soupeř z výzvy (src/vyzva.js) → kamarád v žebříčku Denního ponoru (nejvýš 60 posledních)
function dlFriend(id,n){if(!id||typeof id!=="string"||id.length>40)return;n=String(n||"").slice(0,20);if(DL.fr[id]===n)return;delete DL.fr[id];DL.fr[id]=n;
 const k=Object.keys(DL.fr);if(k.length>60)delete DL.fr[k[0]];dlSave()}
// historie z účtu (src/ucet.js → accApply): sjednocení, série se počítá z obou zařízení
function dlMergeHist(dl){if(!dl||!dl.h)return;let ch=0;for(const k in dl.h)if(!(DL.h[k]>=dl.h[k])){DL.h[k]=dl.h[k];ch=1}if(+dl.bs>DL.bs){DL.bs=+dl.bs;ch=1}if(ch)dlSave()}
/* ---------- otázky dne ze serveru ---------- */
const DLQ={}; // číslo hádanky → řádky otázek {id, l, q, v, u, no} (texty „cs|en|de“)
function dlFetch(n){if(DLQ[n])return Promise.resolve(DLQ[n]);if(dlFetch.p&&dlFetch.n===n)return dlFetch.p;dlFetch.n=n;
 return dlFetch.p=api("/api/daily?n="+n).then(j=>{if(!Array.isArray(j.q)||j.q.length!==DAILY.N)throw Object.assign(new Error("server"),{code:"server"});DLQ[n]=j.q;return j.q}).finally(()=>{dlFetch.p=null})}
// otázka pro režim Odhad: texty v jazyce hry (getter → přepnutí jazyka uprostřed hry)
const dlQ=r=>({id:r.id,lvl:r.l,v:r.v,get q(){return L10N(r.q)||L10B(r.q)},get u(){return L10N(r.u)},get note(){return L10N(r.no)}});
/* ---------- hra ---------- */
function startDaily(){const n=dlToday();if(n<1)return;if(dlPlayed(n)){dlResult(false,n);return}const Q=DLQ[n];
 if(!Q){if(startDaily.busy)return;startDaily.busy=1;const v=view,b=$("dlgo");if(b)b.classList.add("busy");
  dlFetch(n).then(()=>{if(view===v)startDaily()}).catch(e=>{toast(errText(e))}).finally(()=>{startDaily.busy=0;const b=$("dlgo");if(b)b.classList.remove("busy")});return}
 DL.cur={n,q:Q,g:[],st:Date.now(),done:0,sent:0};dlSave(); // pokus se zapíše hned (reload ho nevrátí)
 startEst(null,{n,Q:Q.map(dlQ)})}
// po každé odpovědi (submitEst v src/rezimy.js): odhady hned do localStorage
function dlAnswer(){const c=DL.cur;if(!c||!run||!run.dl||c.n!==run.dl.n)return;c.g=run.res.map(x=>x.g>0?x.g:0);dlSave()}
// konec hry (endEst): historie, série, výsledek a odeslání na server
function dlEnd(r0){const n=r0.dl.n,c=DL.cur,d=Math.round(r0.pts);track("game_end",{mode:"dl",depth:Math.round(d/100)*100,challenge:false});
 if(c&&c.n===n){c.g=r0.res.map(x=>x.g>0?x.g:0);while(c.g.length<DAILY.N)c.g.push(0);c.done=1}
 DL.h[n]=d;dlSave();accDirty();dlResult(true,n);dlSend()}
// rozehraný pokus z minula (reload, zavřená aplikace): dohraje se s dosavadními odpověďmi, zbytek = bez odpovědi
function dlRecover(){const c=DL.cur;if(!c||!c.st)return;
 if(!c.done){const g=c.g.slice(0,DAILY.N).map(x=>+x>0?+x:0);while(g.length<DAILY.N)g.push(0);c.g=g;c.done=1;DL.h[c.n]=DAILY.grade(c.q.map(x=>x.v),g).d;dlSave();accDirty()}
 if(!c.sent)dlSend()}
/* ---------- server: uložení výsledku a souhrn dne ---------- */
let dlErrAt=0; // poslední neúspěšné spojení (výsledek ukáže „nepodařilo se načíst“ místo „porovnávám…“)
const dlFr=()=>Object.keys(DL.fr);
function dlGot(j){if(!j||!Number.isInteger(j.n))return;DL.res=Object.assign({at:Date.now()},j);dlErrAt=0;if(j.me&&Number.isFinite(j.me.d))DL.h[j.n]=j.me.d;dlSave();dlRepaint()}
function dlFail(e){dlErrAt=Date.now();dlRepaint();return e}
function dlSend(){const c=DL.cur;if(!c||!c.done||c.sent||dlSend.busy)return;dlSend.busy=1;
 api("/api/daily",{action:"done",n:c.n,g:c.g,gid:ACC.gid,f:dlFr()}).then(j=>{c.sent=1;dlGot(j)})
  .catch(e=>{if(e.code==="dl.n"){c.sent=1;dlSave()}dlFail(e)}).finally(()=>{dlSend.busy=0})}
// souhrn se obnoví po návratu na výsledek (nejvýš 1× za 20 s) a na úvodu (nejvýš 1× za 3 min)
function dlRefresh(n,maxAge){const r=DL.res;if(dlRefresh.busy||r&&r.n===n&&Date.now()-r.at<maxAge)return;const c=DL.cur;
 if(c&&c.n===n&&c.done&&!c.sent){dlSend();return}dlRefresh.busy=1;
 api("/api/daily",{action:"res",n,gid:ACC.gid,f:dlFr()}).then(j=>{if(!j.me&&c&&c.n===n&&c.done){c.sent=0;dlSave();dlSend();return}dlGot(j)}) // server o pokusu neví → poslat znovu
  .catch(dlFail).finally(()=>{dlRefresh.busy=0})}
addEventListener("online",()=>{const c=DL.cur;if(c&&c.done&&!c.sent)dlSend()});
/* ---------- odpočet do další hádanky (místní půlnoc) a přechod přes půlnoc ---------- */
const dlCd=ms=>{const s=Math.max(0,Math.ceil(ms/1000));return[Math.floor(s/3600),Math.floor(s%3600/60),s%60].map(v=>String(v).padStart(2,"0")).join(":")};
const dlLeft=()=>dlCd(DAILY.nextMidnight()-Date.now());
let dlDay=dlToday();
function dlRepaint(){if(run&&stage.classList.contains("play"))return;if(view===home){const w=$("dlw");if(w){w.innerHTML=dlCardHtml();dlWire(true)}}else if(view&&view.dl){swap.now=true;try{view(true)}finally{swap.now=false}}}
setInterval(()=>{if(document.hidden)return;const n=dlToday();
 if(n!==dlDay){dlDay=n;if(!(run&&stage.classList.contains("play")))if(view===home||view&&view.dl){swap.now=true;try{view(true)}finally{swap.now=false}}return}
 const els=document.querySelectorAll("[data-cd]");if(!els.length)return;const t=dlLeft();for(const e of els)if(e.textContent!==t)e.textContent=t},1000);
/* ---------- karta na úvodní obrazovce ---------- */
// text srovnání: percentil (od 10 hráčů, „zatím“), jinak první hráč dne / čeká se na víc hráčů
function dlPctText(r,short){if(!r||!r.st)return dlErrAt?tt(short?"dl.offS":"dl.off"):tt(short?"dl.loadS":"dl.loading");const st=r.st;
 if(st.n<DAILY.MIN)return r.me&&r.me.f?tt("dl.first"):tt(short?"dl.waitS":"dl.wait");
 if(!r.me||!Number.isFinite(st.pct))return tt("dl.played",{n:st.n}); // výsledek není na serveru (např. jen v historii z jiného zařízení)
 return tt("dl.pct",{n:st.pct})+` <small>· ${tt("dl.sofar")}</small>`}
const dlStreakHtml=k=>`<span class="dls${k?"":" off"}" title="${esc(tt("dl.streakT"))}"><i aria-hidden="true">🔥</i><b>${nf(k)}</b><small>${tt("dl.streak",{n:k})}</small></span>`;
function dlCardHtml(){const n=dlToday();if(n<1)return"";const k=dlStreak(),S=dlStreakHtml(k),T=`<span class="dln">${tt("mode.dl")} <b>#${nf(n)}</b></span>`;
 if(!dlPlayed(n))return`<div class="dlc" id="dlc" role="group" aria-label="${esc(tt("mode.dl"))} #${n}"><div class="dlh"><span class="mi" aria-hidden="true">${DL_ICON}</span>${T}<span class="dlnew">${tt("dl.new")}</span></div>
 <div class="dlb"><div class="dli"><span class="dlsub">${tt("dl.sub",{n:DAILY.N})}</span>${S}</div><button class="btn dlgo" id="dlgo" type="button">${tt("dl.play")}</button></div></div>`;
 const r=DL.res&&DL.res.n===n?DL.res:null,d=DL.h[n];
 return`<button class="dlc done" id="dlc" type="button"><span class="dlh"><span class="mi" aria-hidden="true">${DL_ICON}</span>${T}${S}</span>
 <span class="dlb"><b class="dld">${d!==undefined?fmt(d):"…"}</b><span class="dlpc">${dlPctText(r,true)}</span></span>
 <span class="dlf"><span>${tt("dl.next",{t:`<b data-cd>${dlLeft()}</b>`})}</span><span class="dlmore">${tt("dl.more")}<i aria-hidden="true">›</i></span></span></button>`}
function dlWire(again){const n=dlToday(),e=$("dlc");if(!e)return;
 if(dlPlayed(n)){e.onclick=()=>dlResult(false,n);if(!again)dlRefresh(n,180000)}
 else{e.onclick=()=>openMode("dl");if(!again)dlFetch(n).catch(()=>{})}} // otázky dne předem → „Zahrát“ spustí hru hned v tapnutí (klávesnice na iOS)
/* ---------- výsledek dne ---------- */
let dlOfferOn=0; // číslo hádanky, u které se teď ukazuje nabídka účtu
function dlResult(after,n=dlToday()){
 if(after)document.body.classList.add("done","dlr");else{menuBase();document.body.classList.add("dlr")}
 const v=re=>dlRender(n,re);v.dl=1;v.end=1;view=v;verMenu(); // výsledky = bezpečná chvíle pro obnovení na novou verzi (src/verze.js)
 // nabídka účtu jednou při sérii 5 dní, po „Teď ne“ (nebo přehlédnutí) znovu nejdřív při 15
 const k=dlStreak(),th=DL.ao<5?5:DL.ao<15?15:0;if(!accIn()&&th&&k>=th){DL.ao=th;dlSave();dlOfferOn=n}
 dlRender(n,false);
 if(after)ascendLater();else dlRefresh(n,20000);
 if(!DLQ[n]&&!(DL.cur&&DL.cur.n===n))dlFetch(n).then(()=>{if(view===v)dlRepaint()}).catch(()=>{})}
function dlHist(st){const H=st.hist;let a=H.findIndex(c=>c>0),b=H.length-1;while(b>0&&!H[b])b--;if(a<0)a=b=st.bin;
 const lo=Math.max(0,Math.min(a,st.bin)-1),hi=Math.min(H.length-1,Math.max(b,st.bin)+1),S=H.slice(lo,hi+1),mx=Math.max(1,...S);
 return`<div class="dlhist" role="img" aria-label="${esc(tt("dl.histA",{p:st.pct}))}"><div class="dlhb">${S.map((c,j)=>{const me=lo+j===st.bin;
  return`<i class="${me?"me":""}" style="height:${c?Math.max(7,Math.round(c/mx*100)):3}%">${me?`<em>${tt("dl.you")}</em>`:""}</i>`}).join("")}</div>
 <div class="dlhx"><span>${fmt(lo*st.hw)}</span><span>${tt("dl.hist")}</span><span>${fmt((hi+1)*st.hw)}</span></div></div>`}
function dlRender(n,re){const c=DL.cur&&DL.cur.n===n?DL.cur:null,r=DL.res&&DL.res.n===n?DL.res:null,rows=DLQ[n]||(c&&c.q)||null,me=r&&r.me;
 const g=me&&Array.isArray(me.g)?me.g:c?c.g:null,d=me?me.d:DL.h[n]!==undefined?DL.h[n]:0,st=r&&r.st,ok=!!st&&st.n>=DAILY.MIN&&!!me&&Number.isFinite(st.rank),today=n===dlToday();
 const k=dlStreak(),A=re===true?" re":"";
 const qs=rows&&g?rows.map((x,i)=>{const q=dlQ(x),gi=+g[i]||0,s=DAILY.score(gi,q.v),T=ESTT[s.k],qc=ok&&st.qc?st.qc[i]:null;
  return`<div class="er" style="--i:${i}"><span class="eq">${i+1}. ${esc(q.q)}</span><b class="em" style="color:${T.c}">+${fmt(s.m)}</b><span class="ev">${tt("est.row",{g:gi>0?esc(fmtNum(gi)):"—",v:esc(withU(q.v,q.u))})}${qc!==null&&qc!==undefined?` · <span class="dlq">${tt("dl.closer",{n:qc})}</span>`:""}</span></div>`}).join(""):"";
 let fr="";if(r&&Array.isArray(r.fr)&&r.fr.length){const L=r.fr.map(x=>({n:x.n||DL.fr[x.id]||"?",d:x.d})).concat({n:tt("dl.you"),d,me:1}).sort((a,b)=>b.d-a.d||(b.me?1:0)-(a.me?1:0));
  fr=`<div class="dlsec"><div class="dlsh">${tt("dl.friends")}</div><div class="dlfr">${L.map((x,i)=>`<div class="dlfrr${x.me?" me":""}" style="--i:${i}"><span>${i+1}.</span><b>${esc(x.n)}</b><em>${fmt(x.d)}</em></div>`).join("")}</div></div>`}
 const offer=dlOfferOn===n&&!accIn()?`<div class="dloffer"><b>${tt("dl.offer.t",{n:k})}</b><p>${tt("dl.offer.d")}</p><div class="row"><button class="btn sm" id="dloy" type="button">${tt("dl.offer.yes")}</button><button class="btn g sm" id="dlon" type="button">${tt("dl.offer.no")}</button></div></div>`:"";
 const next=today?"":`<button class="skip dlnx" id="dlnx" type="button">${tt("dl.ready")}</button>`; // odpočet do další hádanky jen na kartě na úvodu
 swap(`<div class="end dlres${A}"><div class="qn">${tt("mode.dl")} #${nf(n)}</div><div class="big">${fmt(d)}</div>
 <div class="dlp${ok?"":" wait"}">${dlPctText(r,false)}</div>
 <div class="dlm">${dlStreakHtml(k)}${next}</div>
 ${ok?`<div class="stats dlst"><div style="--i:0"><b>${tt("dl.rankV",{r:nf(st.rank),n:nf(st.n)})}</b><small>${tt("dl.rank")}</small></div><div style="--i:1"><b>${fmt(st.avg)}</b><small>${tt("dl.avg")}</small></div></div>${dlHist(st)}`:""}
 ${offer}${fr}${qs?`<div class="elist dll">${qs}</div>`:""}
 <div class="row"><button class="btn" id="dlh" type="button">${tt("ch.home")}</button></div></div>`,()=>{
  $("dlh").onclick=home;const nx=$("dlnx");if(nx)nx.onclick=()=>openMode("dl");
  const y=$("dloy");if(y){y.onclick=()=>{dlOfferOn=0;authCard("register",()=>dlResult(false,n))};$("dlon").onclick=()=>{dlOfferOn=0;dlRepaint()}}})}
dlRecover();
