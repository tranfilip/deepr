// Krillion – Nastavení hry (SET, localStorage „krillion-nastaveni“), čísla, hodnocení a výběr otázek režimů vyšší/nižší a odhad,
// data, body a výběr věcí režimu Sonar, paměť režimů (loadModes, localStorage „krillion-rezimy1“) a odložené ukládání later.
// Bloky mezi značkami testují tests/modes.test.js a tests/sonar.test.js – značky nepřejmenovávej.
// Skripty se načítají v pořadí z index.html a sdílejí horní const/let/function (klasické skripty, bez build kroku).
/* ---------- nastavení: animace, vibrace, zvuk (localStorage „krillion-nastaveni“, odděleně od rekordů) ---------- */
const SKEY="krillion-nastaveni";
const SET=(()=>{const s={anim:true,vib:true,snd:false,seen:{}};try{const r=JSON.parse(localStorage.getItem(SKEY)||"null");if(r&&typeof r==="object"){for(const k of["anim","vib","snd"])if(typeof r[k]==="boolean")s[k]=r[k];if(r.seen&&typeof r.seen==="object"&&!Array.isArray(r.seen))s.seen=r.seen}}catch(e){}return s})();
// zvuk jde přepnout i reproduktorem z src/audio.js – stav „snd“ se bere odtud, ať ho uložení nastavení nepřepíše starou hodnotou
const syncSnd=()=>{const x=window.KRILLION_SFX;if(x&&typeof x.on==="boolean")SET.snd=x.on};
const saveSet=()=>{syncSnd();try{localStorage.setItem(SKEY,JSON.stringify(SET))}catch(e){}};
/* ---------- režimy: čísla, hodnocení a výběr (testuje tests/modes.test.js) ---------- */
const HLD=window.KRILLION_HL||{V:{},G:[]},ESTD=window.KRILLION_EST||[],MKEY="krillion-rezimy1",YNOW=new Date().getFullYear();
// položky „Vyšší, nebo nižší?“: veličina (otázka + jednotka) a kategorie se dědí ze skupiny; u y:1 je hodnota rok vzniku → stáří
// známost f: 1 = zná každý, 3 = méně známé (skupina f, výjimky v k → 1 a h → 3)
const famOf=(g,n)=>g.k&&g.k.includes(n)?1:g.h&&g.h.includes(n)?3:g.f||2;
const HLI=[];for(const g of HLD.G||[])for(const[n,val,note]of g.i)HLI.push({id:g.v+":"+n,v:g.v,c:g.c,n,val:g.y?YNOW-val:val,lv:Math.log(g.y?YNOW-val:val),yr:g.y?val:null,note:note||g.s||"",a:!!g.a,min:Math.max(1.05,g.min||1.05),f:famOf(g,n)});
const HLV=new Map();for(const x of HLI){if(!HLV.has(x.v))HLV.set(x.v,[]);HLV.get(x.v).push(x)}
/* obtížnost otázky 1–4 (Lehká–Expert): podle poměru hodnot (velký rozdíl = lehčí) a známosti méně známé položky */
const ratioLvl=lr=>lr>=Math.log(3)?1:lr>=Math.log(1.8)?2:lr>=Math.log(1.3)?3:4;
const pairLevel=(lr,f)=>Math.max(1,Math.min(4,Math.round(ratioLvl(lr)+(f-1)*.75)));
// překvapivá srovnání: pevné páry se zajímavostí, obtížnost o stupeň vyšší (intuice tu klame), nejméně Střední
const HLX=(HLD.X||[]).map(([q,u,A,B,fact,o],i)=>{o=o||{};const mk=([n,val])=>{const v=o.y?YNOW-val:val;return{id:"x"+i+":"+n,v:"x"+i,c:"Překvapení",n,val:v,lv:Math.log(v),yr:o.y?val:null,note:"",a:!!o.a,min:1.05,f:1,u}};
 const a=mk(A),b=mk(B),lr=Math.abs(a.lv-b.lv);return{key:q+"|"+A[0]+"|"+B[0],q,a,b,fact,lr,lvl:Math.max(2,Math.min(4,ratioLvl(lr)+1))}});
const ESTQ=ESTD.map(([c,q,v,u,note])=>({c,q,v,u:u||"",note:note||""}));
/* číslo od hráče: „1 500“, „1,5 mil“, „2 tis.“, „3k“, „1.500.000“, „2,5 miliardy“, „206 kostí“ */
const MULTW=[[/^(bilion|bil)/,1e12],[/^(miliard|mld|md)/,1e9],[/^(milion|mil|mio)/,1e6],[/^(tis|k$)/,1e3]];
function parseNum(s){let t=String(s??"").toLowerCase().replace(/[\s  '’_]/g,"").replace(/^(~|≈|asi|cca|zhruba|přibližně|priblizne)/,"");
 const m=t.match(/^(\d[\d.,]*)(.*)$/);let num="1",rest=t;if(m){num=m[1].replace(/[.,]+$/,"");rest=m[2]}else if(!t)return NaN;
 const dots=(num.match(/\./g)||[]).length,commas=(num.match(/,/g)||[]).length;
 if(dots&&commas){const dec=num.lastIndexOf(".")>num.lastIndexOf(",")?".":",";num=num.split(dec==="."?",":".").join("").replace(dec,".")}
 else if(commas)num=/^\d{1,3}(,\d{3}){2,}$/.test(num)?num.replace(/,/g,""):commas===1?num.replace(",","."):"x"; // čárka = desetinná (česky), 1,500,000 = tisíce
 else if(dots)num=/^\d{1,3}(\.\d{3})+$/.test(num)?num.replace(/\./g,""):dots===1?num:"x"; // 1.500 = tisíc, 1.5 = desetinné
 let v=/^\d+(\.\d+)?$/.test(num)?parseFloat(num):NaN;if(!isFinite(v))return NaN;
 rest=rest.replace(/^[.,]+/,"");const e=rest.match(/^e(\d{1,2})/);
 if(e)v*=10**+e[1];else if(rest){const w=MULTW.find(([re])=>re.test(rest));if(w)v*=w[1];else if(!m)return NaN}
 return v>0&&isFinite(v)?v:NaN}
/* hodnocení odhadu podle poměru r = max(tip/skutečnost, skutečnost/tip): plynulá křivka, lineární v logaritmech
   mezi body r ≤ 1,05 → 1 000 m, 2 → 500, 10 → 50, 100 → 20, 1 000 → 5, víc než 1 000× → 0 */
const EP=[[1.05,1000],[2,500],[10,50],[100,20],[1000,5]].map(([r,m])=>[Math.log(r),Math.log(m)]);
const EK=[1.05,1.25,2,10].map(Math.log); // nadpis: Přesně! / Skoro! / Blízko / Daleko / Úplně vedle
function estScore(g,t){if(!(g>0)||!(t>0))return{m:0,k:5,q:Infinity};const q=Math.max(g/t,t/g),L=Math.log(q),e=1e-9;let m;
 if(L<=EP[0][0]+e)m=1000;else if(L>EP[EP.length-1][0]+e)m=0;
 else{let i=0;while(L>EP[i+1][0]+e)i++;const[x0,y0]=EP[i],[x1,y1]=EP[i+1];m=Math.exp(y0+(y1-y0)*(L-x0)/(x1-x0))}
 m=m>=100?Math.round(m/10)*10:Math.round(m);let k=0;while(k<EK.length&&L>EK[k]+e)k++;return{m,k,q}}
const fmtR=x=>x.toLocaleString("cs-CZ",{maximumFractionDigits:x<10?1:0});
function estDiff(g,t){if(!(g>0))return"bez odpovědi";const r=g/t;if(Math.abs(r-1)<.005)return"přesně";
 if(r>=1000||r<=.001)return`přes 1 000× ${r>1?"víc":"míň"}`;if(r>=2)return`${fmtR(r)}× víc`;if(r<=.5)return`${fmtR(1/r)}× míň`;const p=Math.max(1,Math.round(Math.abs(r-1)*100));return`o ${p} % ${r>1?"víc":"míň"}`}
/* čísla pro lidi: 1,38 mil. / 2,92 mld. jen když se tím nic neztratí, jinak celé číslo s mezerami */
function fmtNum(v){const a=Math.abs(v),L=(x,d)=>x.toLocaleString("cs-CZ",{maximumFractionDigits:d});
 for(const[k,s]of[[1e12," bil."],[1e9," mld."],[1e6," mil."]])if(a>=k){const x=v/k;if(Math.abs(x*1000-Math.round(x*1000))<1e-6||a>=1e12)return L(x,3)+s;break}
 if(a>=1000)return L(Math.round(v),0);if(a>=1)return L(v,3);if(!a)return"0";
 return L(v,Math.min(8,1-Math.floor(Math.log10(a))+2))}
const plLet=n=>n===1?"rok":Number.isInteger(n)&&n>=2&&n<=4?"roky":Number.isInteger(n)?"let":"roku";
// hodnota s jednotkou: malé kilogramy jako gramy, velké vzdálenosti v km, „let“ ve správném tvaru
function fmtU(v,u){if(u==="kg"&&v<1)return v<.001?fmtNum(v*1e6)+" mg":fmtNum(v*1000)+" g";if(u==="m"&&v>=1e5)return fmtNum(v/1000)+" km";
 if(u==="let")u=plLet(v);return fmtNum(v)+(u?" "+u:"")}
const yrTxt=y=>y<0?`${-y} př. n. l.`:String(y);
function fmtHL(x,val=x.val){const u=x.u!==undefined?x.u:(HLD.V[x.v]||[])[1]||"";return(x.a?"~":"")+fmtU(val,u)+(x.yr!==null?` (${yrTxt(x.yr)})`:"")}
/* paměť režimů (rekordy, použité páry, otázky a věci Sonaru) – přežije reload */
function loadModes(ls){const s={hl:{best:0,runs:0,pairs:[],it:{}},est:{best:0,runs:0,cnt:{},last:{},seq:0},sn:{best:0,runs:0,cnt:{},last:{},seq:0,sec:"mix",lvl:0}},obj=x=>x&&typeof x==="object"&&!Array.isArray(x);
 let r=null;try{r=JSON.parse(ls.getItem(MKEY)||"null")}catch(e){}
 if(obj(r))for(const k of["hl","est","sn"])if(obj(r[k]))Object.assign(s[k],r[k]);
 const h=s.hl,e=s.est;h.best=+h.best||0;h.runs=+h.runs||0;h.pairs=Array.isArray(h.pairs)?h.pairs.filter(x=>typeof x==="string"):[];if(!obj(h.it))h.it={};if(!obj(h.sx))h.sx={};
 e.best=+e.best||0;e.runs=+e.runs||0;e.seq=+e.seq||0;if(!obj(e.cnt))e.cnt={};if(!obj(e.last))e.last={};
 const n=s.sn;n.best=+n.best||0;n.runs=+n.runs||0;n.seq=+n.seq||0;if(!obj(n.cnt))n.cnt={};if(!obj(n.last))n.last={};if(typeof n.sec!=="string")n.sec="mix";n.lvl=[1,2,3].includes(n.lvl)?n.lvl:0; // sonar: naposledy zvolená sekce a obtížnost (0 = Mix)
 for(const o of[h,e,n])o.scores=Array.isArray(o.scores)?o.scores.filter(x=>Number.isFinite(x)).slice(-20):[]; // výsledky posledních her
 return s}
function saveModes(ls,s){try{ls.setItem(MKEY,JSON.stringify(s));return true}catch(e){return false}}
/* „Vyšší, nebo nižší?“: cílová obtížnost roste s počtem otázek (1–4 Lehká, 5–9 Střední, 10–15 Těžká, pak Expert).
   Pár: stejná veličina, poměr ≥ 1,05 (a ≥ min skupiny), co nejblíž cílové obtížnosti, žádná položka dvakrát za ponor,
   pár se mezi hrami neopakuje, méně použité položky mají přednost a veličiny se střídají. Občas padne překvapivé srovnání. */
const hlLvl=n=>n<=4?1:n<=9?2:n<=15?3:4;
const LVR={1:4,2:2.2,3:1.5,4:1.15},HL_MULT={1:1,2:1.5,3:2,4:3};
const hlPoints=l=>100*HL_MULT[l];
const streakBonus=s=>s>0&&s%6===0?300*s/6:0; // série 6 → +300 m, 12 → +600 m, 18 → +900 m…
const hlKey=(a,b)=>a.id<b.id?a.id+"|"+b.id:b.id+"|"+a.id;
function pickSurprise(h,run,L,rnd){if(!HLX.length)return null;const cnt=x=>h.sx[x.key]||0,c0=Math.min(...HLX.map(cnt));
 let pool=HLX.filter(x=>cnt(x)===c0&&!run.items.has(x.a.id));if(!pool.length)return null;
 const d0=Math.min(...pool.map(x=>Math.abs(x.lvl-L)));pool=pool.filter(x=>Math.abs(x.lvl-L)===d0);
 const x=pool[Math.floor(rnd()*pool.length)];h.sx[x.key]=c0+1;run.items.add(x.a.id);run.lastXn=run.n;
 return{v:x.a.v,a:x.a,b:x.b,r:Math.exp(x.lr),lvl:x.lvl,q:x.q,fact:x.fact,side:rnd()<.5?[x.a,x.b]:[x.b,x.a]}}
function pickPair(ms,run,rnd=Math.random){const h=ms.hl;if(!h.sx)h.sx={};const L=hlLvl(run.n||1),T=Math.log(LVR[L]);
 // překvapení: od 3. otázky, asi každá třetí, nikdy dvě hned po sobě
 if(run.n>=3&&(run.n-(run.lastXn||-9))>=2&&rnd()<.34){const x=pickSurprise(h,run,L,rnd);if(x)return x}
 for(let pass=0;pass<2;pass++){const used=new Set(h.pairs);let best=null,bs=Infinity;
  const order=[...HLV.keys()].map(v=>{const w=Math.sqrt(HLV.get(v).length)/(1+3*(run.vc[v]||0))*(run.lastV.includes(v)?.01:1);return{v,k:Math.pow(rnd(),1/w)}}).sort((a,b)=>b.k-a.k);
  order.forEach(({v},rank)=>{const P=HLV.get(v).filter(x=>!run.items.has(x.id)),cnt=x=>h.it[x.id]||0,c0=Math.min(...P.map(cnt));
   const base=rank*.18,ca=P.map(x=>.25*(cnt(x)-c0));if(base>=bs)return;
   for(let i=0;i<P.length;i++){const a=P[i];if(!(a.val>0))continue;for(let j=i+1;j<P.length;j++){const b=P[j];if(!(b.val>0))continue;const lr=Math.abs(a.lv-b.lv);
    if(lr<Math.log(Math.max(a.min,b.min))-1e-12)continue;const d=pairLevel(lr,Math.max(a.f,b.f));
    const s=2.5*Math.abs(d-L)+.6*Math.abs(lr-T)+ca[i]+ca[j]+(a.c!==b.c?.12:0)+base+rnd()*.15;if(s<bs&&!used.has(hlKey(a,b))){bs=s;best={v,a,b,r:Math.exp(lr),lvl:d}}}}});
  if(best){const{v,a,b}=best;h.pairs.push(hlKey(a,b));if(h.pairs.length>4000)h.pairs=h.pairs.slice(-4000);h.it[a.id]=(h.it[a.id]||0)+1;h.it[b.id]=(h.it[b.id]||0)+1;
   run.items.add(a.id);run.items.add(b.id);run.vc[v]=(run.vc[v]||0)+1;run.lastV=[v,...run.lastV].slice(0,2);best.side=rnd()<.5?[a,b]:[b,a];return best}
  h.pairs=[]} // všechny páry už padly → paměť párů od začátku
 return null}
/* „Odhad“: otázka se zopakuje až po vystřídání všech ostatních (i mezi hrami), obory se v ponoru střídají */
function pickEst(ms,run,rnd=Math.random){const e=ms.est,cnt=x=>e.cnt[x.q]||0,last=x=>e.last[x.q]||0;
 let pool=ESTQ.filter(x=>!run.qs.has(x.q));if(!pool.length)pool=ESTQ.slice();
 const c0=Math.min(...pool.map(cnt));pool=pool.filter(x=>cnt(x)===c0);
 const recent=run.cats.slice(-3),fresh=pool.filter(x=>!recent.includes(x.c));if(fresh.length)pool=fresh;
 const l0=Math.min(...pool.map(last));pool=pool.filter(x=>last(x)===l0);
 const p=pool[Math.floor(rnd()*pool.length)];e.seq++;e.cnt[p.q]=c0+1;e.last[p.q]=e.seq;run.qs.add(p.q);run.cats.push(p.c);return p}
/* ---------- konec režimů ---------- */

/* ---------- sonar: data, body a výběr věcí (testuje tests/sonar.test.js) ---------- */
const SND=window.KRILLION_SONAR||{S:{},Q:[],I:[]},SNS=SND.S;
// otázky ve skupinách (záložky nabídky); q.i = pozice znaku v odpovědích věci
const SNG=SND.Q.map(([g,qs])=>({g,qs:qs.map(([id,t])=>({id,t}))})),SNQ=[];SNG.forEach((G,gi)=>{for(const q of G.qs){q.i=SNQ.length;q.gi=gi;SNQ.push(q)}});
const SNI=SND.I.map(([n,s,l,a])=>{const v=n.split("|");return{id:s+":"+norm(v[0]),n:v[0],vars:v,keys:v.map(norm),s,l,a:a.replace(/ /g,"")}});
/* body: maximum podle obtížnosti, každá otázka −5 %, špatný tip −10 %, ping sonaru −15 % (aspoň 10 % maxima); neuhodnuto = 0 */
const SN_N=10,SN_TIPS=3,SN_MAX={1:500,2:750,3:1000},SN_COST={q:.05,w:.1,p:.15},SN_FLOOR=.1;
const snPot=(l,q,w,p)=>Math.round(SN_MAX[l]*Math.max(SN_FLOOR,1-SN_COST.q*q-SN_COST.w*w-SN_COST.p*p)/10)*10;
const snLvlAt=n=>n<=3?1:n<=7?2:3; // Mix obtížnosti: věci 1–3 lehké, 4–7 střední, 8–10 těžké
const snPool=(sec,lvl)=>SNI.filter(x=>(sec==="mix"||x.s===sec)&&(!lvl||x.l===lvl));
// v nabídce jen otázky, které ve zvolené sekci a obtížnosti něco rozlišují (všude stejná odpověď = zbytečná otázka)
const snVisible=pool=>SNQ.filter(q=>pool.some(x=>x.a[q.i]!==pool[0].a[q.i])).map(q=>q.i);
// přesné názvy věcí (norm → věc): tip, který je přesným názvem jiné věci, je vždy špatně – i mimo zvolenou sekci („kočka“ ≠ Kočár)
function snExact(list){const m=new Map();for(const x of list)for(const k of x.keys)if(!m.has(k))m.set(k,x);return m}
const SNX=snExact(SNI);
// nápověda „ping sonaru“: první písmeno a počet písmen (u víceslovných názvů po slovech)
function snHint(name){const w=name.split(/\s+/).map(x=>x.replace(/[^\p{L}\d]/gu,"")).filter(Boolean),L=w.map(x=>x.length),tot=L.reduce((a,b)=>a+b,0);
 const pat=w.map((x,i)=>Array.from(x,(c,j)=>!i&&!j?c.toUpperCase():"_").join(" ")).join("   ");
 return{pat,txt:w.length>1?`${w.length} slova · ${L.join(" + ")} písmen`:`${tot} ${tot===1?"písmeno":tot<=4?"písmena":"písmen"}`}}
/* věc se zopakuje až po vystřídání všech ostatních v nabídce (i mezi hrami), v ponoru nikdy dvakrát;
   v Mixu obtížnosti co nejblíž cíli snLvlAt, v Mixu sekcí se sekce střídají; mezi stejně použitými ta nejdéle nepoužitá */
function pickSonar(ms,run,rnd=Math.random){const s=ms.sn,cnt=x=>s.cnt[x.id]||0,last=x=>s.last[x.id]||0;
 let pool=run.pool.filter(x=>!run.used.has(x.id));if(!pool.length)pool=run.pool.slice();
 const c0=Math.min(...pool.map(cnt));pool=pool.filter(x=>cnt(x)===c0);
 if(!run.lvl){const L=snLvlAt(run.n),d=x=>Math.abs(x.l-L),d0=Math.min(...pool.map(d));pool=pool.filter(x=>d(x)===d0)}
 if(run.sec==="mix"){const rec=run.secs.slice(-2),f=pool.filter(x=>!rec.includes(x.s));if(f.length)pool=f}
 const l0=Math.min(...pool.map(last));pool=pool.filter(x=>last(x)===l0);
 const p=pool[Math.floor(rnd()*pool.length)];s.seq++;s.cnt[p.id]=c0+1;s.last[p.id]=s.seq;run.used.add(p.id);run.secs.push(p.s);return p}
/* ---------- konec sonaru ---------- */
/* zápis do localStorage neběží uprostřed animace nové otázky, ale chvíli po ní; při odchodu ze stránky nebo přepnutí aplikace se uloží hned */
const later=(fn,ms)=>{let t=0;const run=()=>{if(t){clearTimeout(t);t=0;fn()}},f=()=>{if(!t)t=setTimeout(run,ms)};f.flush=run;return f};
// paměť zrušeného režimu Krillion (stovky kB v localStorage) už hra nepotřebuje
try{localStorage.removeItem("krillion5")}catch(e){}
// Safari po 7 dnech bez návštěvy maže localStorage; požádej o trvalé úložiště, kde to jde
try{navigator.storage&&navigator.storage.persist&&navigator.storage.persist().catch(()=>{})}catch(e){}
