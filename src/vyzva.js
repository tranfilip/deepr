// Ponor – Výzva: hra proti kamarádům přes odkaz, bez serveru a bez přihlašování.
// Odkaz nese režim, jazyk, seed, skóre, přezdívku a otázky, které vyzyvatel hrál (krátké ID z obsahu, ne indexy),
// plus kontrolní součet. Kdo ho otevře, hraje tytéž otázky ve stejném pořadí; když v „Vyšší, nebo nižší?“ vydrží déle,
// další otázky se vyberou deterministicky ze seedu (s prázdnou pamětí, nezávisle na jeho historii) a jen z obsahu jazyka výzvy.
// Výzva se nezapočítá do paměti proti opakování ani do rekordů. Blok mezi značkami testuje tests/challenge.test.js.
// Skripty se načítají v pořadí z index.html a sdílejí horní const/let/function (klasické skripty, bez build kroku).
/* ---------- výzva: odkaz a výběr otázek (testuje tests/challenge.test.js) ---------- */
const CH_B64="ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_",CH_HLT=11,CH_ESTT=5,CH_HL_MAX=400,CH_EST_MAX=10;
// krátké ID položky / otázky v odkazu: 30 bitů stabilního ID (hid) jako 5 znaků base64url
const chId=x=>{if(x._c)return x._c;let n=parseInt(x.id,36)&0x3fffffff,s="";for(let i=0;i<5;i++){s=CH_B64[n&63]+s;n>>>=6}return x._c=s};
// otázka vyšší/nižší v odkazu: příznak (0 = běžný pár, 1 = překvapení) + levá + pravá položka
const chTokHL=p=>(String(p.v).startsWith("x:")?"1":"0")+chId(p.side[0])+chId(p.side[1]);
const chTokEst=q=>chId(q);
// deterministická náhoda: mulberry32, pro každou otázku vlastní proud (seed + číslo otázky)
const chRng=s=>()=>{s=s+0x6D2B79F5|0;let t=Math.imul(s^s>>>15,1|s);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296};
const chRnd=(seed,n)=>chRng((seed^Math.imul(n,0x9E3779B1))>>>0);
const chSeed=()=>{try{return crypto.getRandomValues(new Uint32Array(1))[0]}catch(e){return Math.floor(Math.random()*4294967296)>>>0}};
// prázdná paměť: výběr ve výzvě nezávisí na historii hráče a nic se do jeho paměti nezapíše
const chMem=()=>({hl:{seq:0,xc:0,il:{},pl:{}},est:{seq:0,cyc:0,ql:{}}});
// přezdívka: bez řídicích a neviditelných znaků, mezery sloučené, nejvýš 20 znaků
const chNick=s=>Array.from(String(s??"").replace(/\s+/g," ").replace(/[\u0000-\u001f\u007f-\u009f​-‏‪-‮⁠-⁩﻿]/g,"").trim()).slice(0,20).join("").trim();
const chSum=(m,l,s,p,n,q)=>hid(["1",m,l,s,p,n,q].join("\n"));
// parametry odkazu (bez adresy): {m, l, s = seed, p = skóre, n = přezdívka, q = [tokeny otázek]}
function chQuery(o){const s=(o.s>>>0).toString(36),p=String(Math.max(0,Math.round(o.p)||0)),n=chNick(o.n),q=o.q.join("");
 const u=new URLSearchParams();u.set("vz","1");u.set("m",o.m);u.set("l",o.l);u.set("s",s);u.set("p",p);if(n)u.set("n",n);u.set("q",q);u.set("k",chSum(o.m,o.l,s,p,n,q));return u.toString()}
// null = v adrese žádná výzva není, {bad:true} = odkaz je neplatný nebo poškozený (hra se pak spustí normálně)
function chParse(search){let u;try{u=new URLSearchParams(search||"")}catch(e){return null}if(!u.has("vz"))return null;const bad={bad:true};
 try{const g=k=>u.get(k)??"",m=g("m"),l=g("l"),s=g("s"),p=g("p"),n=g("n"),q=g("q");
  if(g("vz")!=="1"||!(m==="hl"||m==="est")||!LANGS.includes(l))return bad;
  if(!/^[0-9a-z]{1,7}$/.test(s)||parseInt(s,36)>4294967295||!/^\d{1,8}$/.test(p)||+p>1e7)return bad;
  if(n!==chNick(n)||!/^[A-Za-z0-9_-]*$/.test(q))return bad;
  const T=m==="hl"?CH_HLT:CH_ESTT;if(q.length%T||q.length/T>(m==="hl"?CH_HL_MAX:CH_EST_MAX))return bad;
  const Q=[];for(let i=0;i<q.length;i+=T)Q.push(q.slice(i,i+T));if(m==="hl"&&Q.some(t=>t[0]!=="0"&&t[0]!=="1"))return bad;
  if(g("k")!==chSum(m,l,s,p,n,q))return bad;
  return{m,l,s:parseInt(s,36)>>>0,p:+p,n,q:Q}}catch(e){return bad}}
// rejstřík krátkých ID pro jazyk hry (obsah jazyka výzvy – hra se na něj při otevření odkazu přepne)
let CHX=null;
function chIdx(){if(CHX&&CHX.l===LANG)return CHX;const hl=new Map(),x=new Map(),est=new Map();
 for(const it of HLI){const k=chId(it);if(!hl.has(k))hl.set(k,[]);hl.get(k).push(it)}
 for(const s of HLX){const a=chId(s.a),b=chId(s.b);x.set(a+b,s);x.set(b+a,s)}
 for(const q of ESTQ){const k=chId(q);if(!est.has(k))est.set(k,q)}
 return CHX={l:LANG,hl,x,est}}
function chResolveHL(t,run){const I=chIdx(),A=t.slice(1,6),B=t.slice(6,11),free=y=>!run.items.has(y.id);
 if(t[0]==="1"){const s=I.x.get(A+B);if(!s||!free(s.a)||!free(s.b))return null;const L=chId(s.a)===A?s.a:s.b,R=L===s.a?s.b:s.a;
  return{s,v:s.a.v,a:s.a,b:s.b,r:Math.exp(s.lr),lvl:s.lvl,get q(){return s.q},get fact(){return s.fact},side:[L,R]}}
 for(const a of I.hl.get(A)||[])for(const b of I.hl.get(B)||[])if(a!==b&&a.v===b.v&&a.val>0&&b.val>0&&free(a)&&free(b)){
  const lr=Math.abs(a.lv-b.lv);if(!(lr>0))continue;return{v:a.v,a,b,r:Math.exp(lr),lvl:pairLevel(lr,Math.max(a.f,b.f)),side:[a,b]}}
 return null}
// další otázka výzvy: nejdřív otázky z odkazu (ve stejném pořadí), pak deterministicky ze seedu
function chPickHL(run){const c=run.ch,h=c.ms.hl,t=c.q[run.n-1],p=t&&chResolveHL(t,run);
 if(p){if(p.s){const s=p.s;delete p.s;hlCommit(h,run,s.a,s.b,s.key);run.lastXn=run.n}
  else{hlCommit(h,run,p.a,p.b,pairId(p.a,p.b));run.vc[p.v]=(run.vc[p.v]||0)+1;run.lastV=[p.v,...run.lastV].slice(0,2)}return p}
 return pickPair(c.ms,run,chRnd(c.s,run.n))}
function chPickEst(run){const c=run.ch,e=c.ms.est,t=c.q[run.n-1],x=t&&chIdx().est.get(t);
 if(x&&!run.qs.has(x.id)){e.seq++;e.ql[x.id]=e.seq;run.qs.add(x.id);run.cats.push(x.c);return x}
 return pickEst(c.ms,run,chRnd(c.s,run.n))}
// výzva pro nový ponor (jen pro správný režim), s vlastní prázdnou pamětí
const chRun=(c,m)=>c&&typeof c==="object"&&c.m===m&&Array.isArray(c.q)?Object.assign({},c,{ms:chMem()}):null;
/* ---------- konec logiky výzvy ---------- */

/* ---------- výzva: obrazovky ---------- */
let CH=null; // výzva z odkazu, dokud ji hráč nepřijme nebo neodmítne
const chUrl=()=>{try{const u=GAME_URL||location.href.split(/[?#]/)[0];return u}catch(e){return""}};
// adresa bez parametrů výzvy (reload pak spustí normální hru)
function chClearUrl(){try{const u=new URL(location.href);if(!u.searchParams.has("vz"))return;for(const k of["vz","m","l","s","p","n","q","k"])u.searchParams.delete(k);history.replaceState(history.state,"",u.pathname+(u.search||"")+u.hash)}catch(e){}}
// při startu: platná výzva → úvodní karta výzvy v jazyce výzvy; neplatná → normální hra a krátká hláška
function chalStart(){const c=chParse(location.search);if(!c)return false;
 if(c.bad){chClearUrl();setTimeout(()=>toast(tt("ch.bad")),900);return false}
 if(c.l!==LANG)setLang(c.l); // jen pro tuto návštěvu, uložená volba jazyka zůstává
 CH=c;chalIntro();return true}
function chalIntro(){view=chalIntro;run=null;const c=CH;if(!c){home();return}
 document.body.classList.add("menu","chal");o2();setDepth(0,true);stage.classList.remove("play");card.onclick=null;stopT();clearTimeout(advT);advT=null;
 const who=c.n?tt("ch.from",{n:esc(c.n)}):tt("ch.anon"),col=HELPC[c.m];
 swap(`<div class="chi" style="--c:${col}"><div class="qn">${tt("ch.label")}</div><h2>${who}</h2><div class="big">${fmt(c.p)}</div><div class="zone">${tt("ch.in."+c.m)}</div>
 <p class="hnote">${tt("mode."+c.m+".d")} ${tt("ch.note")}</p>
 <div class="row"><button class="btn" id="cgo" type="button">${tt("ch.go")}</button></div><button class="skip" id="cno" type="button">${tt("ch.later")}</button></div>`,()=>{
  // hra startuje přímo v tapnutí (iOS otevře klávesnici u odhadu)
  $("cgo").onclick=()=>{const c=CH;CH=null;chClearUrl();if(c)MODE_START[c.m](c);else home()};
  $("cno").onclick=()=>{CH=null;chClearUrl();home()}})}
// sdílení odkazu: na telefonu nabídka systému, jinak schránka
async function chShare(url,txt){if(navigator.share&&MOBILE){try{await navigator.share({text:txt,url});return}catch(e){if(e&&e.name==="AbortError")return}}
 const full=txt+"\n"+url;try{await navigator.clipboard.writeText(full);toast(tt("ch.copied"))}catch(e){toast(tt(copyText(full)?"ch.copied":"share.fail"))}}
// tlačítko „Vyzvat kamaráda“ / „Poslat odvetu“: rozbalí pole s přezdívkou (nepovinná, pamatuje se), odeslání otevře sdílení
function chBtn(btn,o,re){btn.onclick=()=>{const f=document.createElement("form");f.className="glass field chf";f.autocomplete="off";
 f.innerHTML=`<input id="nick" maxlength="20" placeholder="${esc(tt("ch.nick"))}" aria-label="${esc(tt("ch.nick"))}" enterkeyhint="send" autocomplete="nickname" autocorrect="off" spellcheck="false"><button class="go" id="nsb" aria-label="${esc(tt("ch.send"))}" title="${esc(tt("ch.send"))}">${ARROW}</button>`;
 btn.replaceWith(f);const a=$("nick");a.value=SET.nick||"";if(!MOBILE||!a.value)try{a.focus({preventScroll:true})}catch(e){}
 f.onsubmit=e=>{e.preventDefault();const n=chNick(a.value);a.value=n;if(n!==(SET.nick||"")){SET.nick=n;saveSet()}
  const url=chUrl()+"?"+chQuery({m:o.m,l:o.l,s:o.seed,p:o.p,n,q:o.log});
  chShare(url,tt((re?"ch.re.":"ch.share.")+o.m,{m:fmt(o.p)}))}}}
// srovnání obou výsledků: dvě „trubice“ se naplní do hloubky, čísla se načtou, vítěz dostane korunku
function chVs(you,c,re){const them=c.p,top=Math.max(you,them,1),res=you>them?0:you<them?1:2,nm=c.n?esc(c.n):tt("ch.them");
 const col=(name,m,win,i)=>`<div class="cvc${win?" win":""}" style="--k:${Math.max(.02,m/top).toFixed(3)};--i:${i}"><div class="cvn">${win?'<span aria-hidden="true">👑</span> ':""}${name}</div><div class="cvt"><i></i></div><b class="cvm" data-m="${Math.round(m)}">${fmt(re||RM?m:0)}</b></div>`;
 return`<div class="cvs${re?" re":""}" role="img" aria-label="${esc(tt("ch.aria",{a:fmt(you),n:c.n||tt("ch.them"),b:fmt(them)}))}"><div class="cvh r${res}">${tt("ch.res"+res)}</div><div class="cvd">${tt("ch.by"+res,{d:fmt(Math.abs(you-them))})}</div>
 <div class="cvb">${col(tt("ch.you"),you,res===0,0)}${col(nm,them,res===1,1)}</div></div>`}
function chVsAnim(you,them){if(RM)return;const D=1500;for(const el of card.querySelectorAll(".cvm")){const m=+el.dataset.m,i=+getComputedStyle(el.parentNode).getPropertyValue("--i")||0,t0=performance.now()+300+i*350;
 const f=t=>{if(!el.isConnected)return;const k=Math.min(1,Math.max(0,(t-t0)/D)),e=1-(1-k)**3;el.textContent=fmt(m*e);if(k<1)requestAnimationFrame(f)};requestAnimationFrame(f)}
 setTimeout(()=>{if(!card.querySelector(".cvs"))return;if(you>them){burst("#ffd36e",MOBILE?50:80);buzz([30,50,30,50,90])}else if(you<them)buzz(20)},2200)}
