// Deepr – Nastavení hry (SET, localStorage „krillion-nastaveni“), čísla, hodnocení a výběr otázek režimů vyšší/nižší a odhad,
// paměť režimů (loadModes, localStorage „krillion-rezimy1“) a odložené ukládání later.
// Blok mezi značkami testuje tests/modes.test.js – značky nepřejmenovávej.
// Skripty se načítají v pořadí z index.html a sdílejí horní const/let/function (klasické skripty, bez build kroku).
/* ---------- nastavení: animace, vibrace, zvuk (localStorage „krillion-nastaveni“, odděleně od rekordů) ---------- */
const SKEY="krillion-nastaveni";
const SET=(()=>{const s={anim:true,vib:true,snd:false,seen:{},lang:LANG,nick:""};try{const r=JSON.parse(localStorage.getItem(SKEY)||"null");if(r&&typeof r==="object"){if(typeof r.nick==="string")s.nick=r.nick.slice(0,40); // přezdívka pro výzvy (src/vyzva.js)
 for(const k of["anim","vib","snd"])if(typeof r[k]==="boolean")s[k]=r[k];if(r.seen&&typeof r.seen==="object"&&!Array.isArray(r.seen)){s.seen=r.seen;if("sn" in s.seen){delete s.seen.sn;localStorage.setItem(SKEY,JSON.stringify(s))}}}}catch(e){}return s})();
// zvuk jde přepnout i reproduktorem z src/audio.js – stav „snd“ se bere odtud, ať ho uložení nastavení nepřepíše starou hodnotou
const syncSnd=()=>{const x=window.KRILLION_SFX;if(x&&typeof x.on==="boolean")SET.snd=x.on};
const saveSet=()=>{syncSnd();try{localStorage.setItem(SKEY,JSON.stringify(SET))}catch(e){}};
/* ---------- režimy: čísla, hodnocení a výběr (testuje tests/modes.test.js) ---------- */
const HLD=window.KRILLION_HL||{V:{},G:[]},ESTD=window.KRILLION_EST||[],MKEY="krillion-rezimy1",YNOW=new Date().getFullYear();
// položky „Vyšší, nebo nižší?“: veličina (otázka + jednotka) a kategorie se dědí ze skupiny; u y:1 je hodnota rok vzniku → stáří
// známost f: 1 = zná každý, 3 = méně známé (skupina f, výjimky v k → 1 a h → 3)
const famOf=(g,n)=>g.k&&g.k.includes(n)?1:g.h&&g.h.includes(n)?3:g.f||2;
// stabilní ID z obsahu (ne z pořadí v datech): hash textu otázky a názvu položky – přidání nebo přeskládání dat paměť nerozbije.
// Stejná otázka se stejnou položkou má stejné ID i v překvapeních, takže pár „Rakousko × Česko“ je jeden a tentýž v obou seznamech.
const hid=t=>{let x=0x811c9dc5;for(let i=0;i<t.length;i++){x^=t.charCodeAt(i);x=Math.imul(x,16777619)}return(x>>>0).toString(36)};
// Přeformulovaná otázka nebo název si nechá původní ID: data mají mapu „nový výchozí text → původní text“
// (KRILLION_HL.ID, KRILLION_EST_ID); ID, starý formát paměti i překvapení se počítají z původního textu.
const HIDA=HLD.ID||{},EIDA=window.KRILLION_EST_ID||{},hidA=t=>Object.hasOwn(HIDA,t)?HIDA[t]:t,eidA=t=>Object.hasOwn(EIDA,t)?EIDA[t]:t;
const hlItemId=(q,n)=>hid(hidA(q)+"\u0001"+hidA(n)),pairId=(a,b)=>a.id<b.id?a.id+"."+b.id:b.id+"."+a.id;
// jazyky otázky (příznak l v datech: „cs en de“, „cs“ = jen česky, „en de“ = jen anglicky a německy); bez příznaku = všechny.
// Jazyk, ve kterém některý z textů chybí (prázdná část „…||…“), se vynechá – otázka bez textu se nikdy neukáže.
// (každý text se rozdělí jen jednou, ne zvlášť pro každý jazyk – při startu se tohle volá pro tisíce položek; výsledek = L10N(s,x) pro všechny texty)
const LSP=new Map(),langSet=(l,...t)=>{l=typeof l==="string"&&l.trim()?l.trim():"";let L=LSP.get(l);if(!L){L=(l?l.split(/[\s,]+/):LANGS).filter(x=>LANGS.includes(x));LSP.set(l,L)}
 const ok=L.slice();for(let s of t){s=String(s??"");if(s.indexOf("|")<0){if(!s)ok.length=0;continue}for(let i=ok.length;i--;)if(!L10I(s,LANGS.indexOf(ok[i])))ok.splice(i,1)}return new Set(ok)};
// texty v datech jsou „česky|anglicky|německy“; ID se počítá z výchozího (českého) textu, takže je stejné ve všech jazycích
// klíč veličiny pro starý formát paměti (oid) podle původní otázky – položka přesunutá do nové veličiny ho nezmění
const HLVK=Object.create(null);for(const v in HLD.V){const q=L10B(HLD.V[v][0]);if(!(q in HLVK))HLVK[q]=v}
const HLIA=[];for(const g of HLD.G||[]){const vb=L10B((HLD.V[g.v]||[g.v])[0]),ub=L10B((HLD.V[g.v]||[])[1]||""),ov=HLVK[hidA(vb)]||g.v;
 for(const[n,val,note]of g.i){const nb=L10B(n);HLIA.push({id:hlItemId(vb,nb),oid:ov+":"+hidA(nb),v:g.v,c:g.c,N:n,n:nb,NO:note||g.s||"",note:"",u:"",ub,val:g.y?YNOW-val:val,lv:Math.log(g.y?YNOW-val:val),yr:g.y?val:null,a:!!g.a,min:Math.max(1.05,g.min||1.05),f:famOf(g,nb),L:langSet(g.l,n,HLD.V[g.v][0])})}}
// položky a veličiny aktuálního jazyka (applyContentLang je naplní znovu při změně jazyka; jsou to pořád tytéž objekty)
const HLI=[],HLV=new Map(),HLVQ={};
/* obtížnost otázky 1–4 (Lehká–Expert): podle poměru hodnot (velký rozdíl = lehčí) a známosti méně známé položky */
const ratioLvl=lr=>lr>=Math.log(3)?1:lr>=Math.log(1.8)?2:lr>=Math.log(1.3)?3:4;
const pairLevel=(lr,f)=>Math.max(1,Math.min(4,Math.round(ratioLvl(lr)+(f-1)*.75)));
// překvapivá srovnání: pevné páry se zajímavostí, obtížnost o stupeň vyšší (intuice tu klame), nejméně Střední
const HLXA=(HLD.X||[]).map(([q,u,A,B,fact,o])=>{o=o||{};const qb=L10B(q),mk=([n,val])=>{const v=o.y?YNOW-val:val;return{id:hlItemId(qb,L10B(n)),c:"x",N:n,n:L10B(n),val:v,lv:Math.log(v),yr:o.y?val:null,note:"",a:!!o.a,min:1.05,f:1,U:u,u:L10B(u),ub:L10B(u)}};
 const a=mk(A),b=mk(B),lr=Math.abs(a.lv-b.lv),key=pairId(a,b);a.v=b.v="x:"+key;return{key,ok:hidA(qb)+"|"+hidA(L10B(A[0]))+"|"+hidA(L10B(B[0])),Q:q,q:qb,F:fact,fact:L10B(fact),a,b,lr,lvl:Math.max(2,Math.min(4,ratioLvl(lr)+1)),L:langSet(o.l,q,fact,A[0],B[0])}});
const HLX=[],HLXK=new Set();
// odhad: [kategorie, jazyky, otázka, hodnota, jednotka, poznámka?]
const ESTA=ESTD.map(([c,l,q,v,u,note])=>({id:hid(eidA(L10B(q))),qb:eidA(L10B(q)),c,v,Q:q,q:L10B(q),U:u||"",u:L10B(u||""),NO:note||"",note:L10B(note||""),L:langSet(l,q)}));
const ESTQ=[];
/* číslo od hráče podle jazyka hry: česky a německy „1 500“, „1,5 mil“ / „1,5 Mio.“, „2 tis.“ / „2 Tsd.“, „1.500.000“;
   anglicky „1,500“, „1.5 million“, „2.5bn“; všude „3k“ a „206 kostí“ (slovo za číslem, které není násobitel, se ignoruje).
   Násobitele a slova „asi“ jsou ve slovnících src/i18n.js (parse.mul, parse.approx). */
const MULW={},APX={};
const mulOf=rest=>{let w=MULW[LANG];if(!w)w=MULW[LANG]=tt("parse.mul").map(([re,k])=>[new RegExp(re),k]);const x=w.find(([re])=>re.test(rest));return x?x[1]:0};
const approxRe=()=>APX[LANG]||(APX[LANG]=new RegExp("^(~|≈|"+tt("parse.approx")+")\\.?"));
const numClean=s=>String(s??"").toLowerCase().replace(/[\s  '’_]/g,"");
// napsal hráč za číslo násobitel („2,5 mil“, „3k“)? Pak má přednost před tlačítky tis./mil./mld.
function numHasMul(s){const m=numClean(s).match(/^\D*\d[\d.,]*(.*)$/);return!!m&&!!mulOf(m[1].replace(/^[.,]+/,""))}
function parseNum(s){let t=numClean(s).replace(approxRe(),"");const dec=LANG==="en"?".":",";
 const m=t.match(/^(\d[\d.,]*)(.*)$/);let num="1",rest=t;if(m){num=m[1].replace(/[.,]+$/,"");rest=m[2]}else if(!t)return NaN;
 const dots=(num.match(/\./g)||[]).length,commas=(num.match(/,/g)||[]).length;
 if(dots&&commas){const dec=num.lastIndexOf(".")>num.lastIndexOf(",")?".":",";num=num.split(dec==="."?",":".").join("").replace(dec,".")}
 // čárka: česky a německy desetinná (1,5), anglicky oddělovač tisíců (1,500); 1,500,000 = vždy tisíce
 else if(commas)num=/^\d{1,3}(,\d{3})+$/.test(num)&&(dec==="."||commas>1)?num.replace(/,/g,""):commas===1?num.replace(",","."):"x";
 // tečka: česky a německy oddělovač tisíců (1.500), anglicky desetinná (1.5); 1.500.000 = vždy tisíce
 else if(dots)num=/^\d{1,3}(\.\d{3})+$/.test(num)&&(dec===","||dots>1)?num.replace(/\./g,""):dots===1?num:"x";
 let v=/^\d+(\.\d+)?$/.test(num)?parseFloat(num):NaN;if(!isFinite(v))return NaN;
 rest=rest.replace(/^[.,]+/,"");const e=rest.match(/^e(\d{1,2})/);
 if(e)v*=10**+e[1];else if(rest){const k=mulOf(rest);if(k)v*=k;else if(!m)return NaN}
 return v>0&&isFinite(v)?v:NaN}
/* hodnocení odhadu podle poměru r = max(tip/skutečnost, skutečnost/tip): plynulá křivka, lineární v logaritmech
   mezi body r ≤ 1,05 → 1 000 m, 2 → 500, 10 → 50, 100 → 20, 1 000 → 5, víc než 1 000× → 0 */
const EP=[[1.05,1000],[2,500],[10,50],[100,20],[1000,5]].map(([r,m])=>[Math.log(r),Math.log(m)]);
const EK=[1.05,1.25,2,10].map(Math.log); // nadpis: Přesně! / Skoro! / Blízko / Daleko / Úplně vedle
function estScore(g,t){if(!(g>0)||!(t>0))return{m:0,k:5,q:Infinity};const q=Math.max(g/t,t/g),L=Math.log(q),e=1e-9;let m;
 if(L<=EP[0][0]+e)m=1000;else if(L>EP[EP.length-1][0]+e)m=0;
 else{let i=0;while(L>EP[i+1][0]+e)i++;const[x0,y0]=EP[i],[x1,y1]=EP[i+1];m=Math.exp(y0+(y1-y0)*(L-x0)/(x1-x0))}
 m=m>=100?Math.round(m/10)*10:Math.round(m);let k=0;while(k<EK.length&&L>EK[k]+e)k++;return{m,k,q}}
const fmtR=x=>nf(x,x<10?1:0);
function estDiff(g,v){if(!(g>0))return tt("diff.none");const r=g/v;if(Math.abs(r-1)<.005)return tt("diff.exact");
 if(r>=1000||r<=.001)return tt(r>1?"diff.over":"diff.under");if(r>=2)return tt("diff.xmore",{r:fmtR(r)});if(r<=.5)return tt("diff.xless",{r:fmtR(1/r)});const p=Math.max(1,Math.round(Math.abs(r-1)*100));return tt(r>1?"diff.pmore":"diff.pless",{p})}
/* čísla pro lidi: 1,38 mil. / 2,92 mld. jen když se tím nic neztratí, jinak celé číslo s mezerami */
function fmtNum(v){const a=Math.abs(v),L=(x,d)=>nf(x,d),W=tt("num.big");
 for(const[k,s]of[[1e12,W[0]],[1e9,W[1]],[1e6,W[2]]])if(a>=k){const x=v/k;if(Math.abs(x*1000-Math.round(x*1000))<1e-6||a>=1e12)return L(x,3)+s;break}
 if(a>=1000)return L(Math.round(v),0);if(a>=1)return L(v,3);if(!a)return"0";
 return L(v,Math.min(8,1-Math.floor(Math.log10(a))+2))}
// hodnota s jednotkou: malé kilogramy jako gramy, velké vzdálenosti v km, roky (v datech „let“) ve správném tvaru jazyka;
// ub = výchozí (česká) jednotka, podle které se rozhoduje, u = jednotka v jazyce hry
function fmtU(v,u,ub=u){if(ub==="kg"&&v<1)return v<.001?fmtNum(v*1e6)+" mg":fmtNum(v*1000)+" g";if(ub==="m"&&v>=1e5)return fmtNum(v/1000)+" km";
 if(ub==="let")u=tt("unit.years",{n:v});return fmtNum(v)+(u?" "+u:"")}
const yrTxt=y=>y<0?tt("num.bc",{y:-y}):String(y);
function fmtHL(x,val=x.val){return(x.a?"~":"")+fmtU(val,x.u,x.ub)+(x.yr!==null?` (${yrTxt(x.yr)})`:"")}
/* paměť režimů (rekordy, kdy naposledy padla která položka, pár a otázka) – přežije reload.
   Vyšší/nižší: hl.seq = počítadlo otázek, hl.il = ID položky → číslo otázky, kdy naposledy padla, hl.pl = ID páru → totéž,
   hl.xc = začátek kola překvapení. Odhad: est.seq, est.ql = ID otázky → kdy naposledy padla, est.cyc = začátek kola. */
const num=x=>{x=+x;return x>0&&isFinite(x)?x:0},numMap=(m,keep)=>{const o={};if(m&&typeof m==="object"&&!Array.isArray(m))for(const k in m){const v=num(m[k]);if(v&&(!keep||keep.has(k)))o[k]=v}return o};
const maxOf=(m,x=0)=>{for(const k in m)if(m[k]>x)x=m[k];return x};
// ID všech jazyků: paměť položek, které v aktuálním jazyce nejsou, se při načtení nesmaže (přepnutí jazyka nic neztratí)
const HLIDS=new Set([...HLIA,...HLXA.flatMap(x=>[x.a,x.b])].map(x=>x.id)),ESTIDS=new Set(ESTA.map(x=>x.id));
// starý formát (do konce roku 2026): páry „veličina:název|…“, počty položek, počty překvapení a odhad podle textu otázky
function migrateHL(h,r){const O=new Map(HLIA.map(x=>[x.oid,x.id]));
 if(Array.isArray(r.pairs))for(const p of r.pairs){if(typeof p!=="string")continue;const k=p.split("|");if(k.length!==2)continue;const a=O.get(k[0]),b=O.get(k[1]);if(!a||!b)continue;
  h.seq++;h.pl[a<b?a+"."+b:b+"."+a]=h.seq;h.il[a]=h.il[b]=h.seq}
 if(r.sx&&typeof r.sx==="object")for(const x of HLXA)if(num(r.sx[x.ok])&&!h.pl[x.key])h.pl[x.key]=1}
function migrateEst(e,r){const cnt=r.cnt&&typeof r.cnt==="object"?r.cnt:{},last=r.last&&typeof r.last==="object"?r.last:{};let c0=Infinity,cyc=0;
 for(const x of ESTA){const l=num(last[x.qb]);if(l&&!e.ql[x.id])e.ql[x.id]=l;c0=Math.min(c0,num(cnt[x.qb]))}
 if(c0>0&&c0<Infinity)for(const x of ESTA)if(num(cnt[x.qb])===c0)cyc=Math.max(cyc,num(last[x.qb])); // otázky z nedokončeného kola zůstanou nové
 e.cyc=Math.max(e.cyc,cyc)}
function loadModes(ls){const s={hl:{best:0,runs:0,seq:0,xc:0,il:{},pl:{}},est:{best:0,runs:0,seq:0,cyc:0,ql:{}}},obj=x=>x&&typeof x==="object"&&!Array.isArray(x);
 let r=null;try{r=JSON.parse(ls.getItem(MKEY)||"null")}catch(e){}
 if(obj(r))for(const k of["hl","est"])if(obj(r[k]))Object.assign(s[k],r[k]);
 const h=s.hl,e=s.est,rh=obj(r)&&obj(r.hl)?r.hl:{},re=obj(r)&&obj(r.est)?r.est:{};
 h.best=num(h.best);h.runs=num(h.runs);h.seq=num(h.seq);h.xc=num(h.xc);h.il=numMap(h.il,HLIDS);h.pl=numMap(h.pl);
 if(rh.pairs||rh.it||rh.sx){migrateHL(h,rh);delete h.pairs;delete h.it;delete h.sx}
 h.seq=Math.max(h.seq,maxOf(h.il),maxOf(h.pl));h.xc=Math.min(h.xc,h.seq);
 e.best=num(e.best);e.runs=num(e.runs);e.seq=num(e.seq);e.cyc=num(e.cyc);e.ql=numMap(e.ql,ESTIDS);
 if(re.cnt||re.last){migrateEst(e,re);delete e.cnt;delete e.last}
 e.seq=Math.max(e.seq,maxOf(e.ql));e.cyc=Math.min(e.cyc,e.seq);
 for(const o of[h,e])o.scores=Array.isArray(o.scores)?o.scores.filter(x=>Number.isFinite(x)).slice(-20):[]; // výsledky posledních her
 return s}
function saveModes(ls,s){try{ls.setItem(MKEY,JSON.stringify(s));return true}catch(e){return false}}
/* „Vyšší, nebo nižší?“: cílová obtížnost roste s počtem otázek (1–4 Lehká, 5–9 Střední, 10–15 Těžká, pak Expert).
   Pár: stejná veličina, poměr ≥ 1,05 (a ≥ min skupiny), co nejblíž cílové obtížnosti, žádná položka dvakrát za ponor,
   pár se mezi hrami neopakuje (ani jako překvapení), veličiny se střídají. Položka odpočívá, dokud od jejího posledního
   použití nepadla většina ostatních položek její veličiny se stejnou známostí. Když jiná možnost není, bere se nejdéle
   nepoužitá položka / pár – nic se nemaže a nevybírá naslepo. Občas padne překvapivé srovnání. */
const hlLvl=n=>n<=4?1:n<=9?2:n<=15?3:4;
const LVR={1:4,2:2.2,3:1.5,4:1.15},HL_MULT={1:1,2:1.5,3:2,4:3};
const hlPoints=l=>100*HL_MULT[l];
const STREAK_N=5,streakBonus=s=>s>0&&s%STREAK_N===0?s*100:0; // série 5 → +500 m, 10 → +1 000 m, 15 → +1 500 m… (délka série × 100 m)
const HL_REST=.5,HL_PL_MAX=6000; // odpočinek = víc než polovina ostatních; paměť párů nejvýš 6 000 (nejstarší se zapomenou)
// skupiny pro odpočinek: veličina + známost (slavné položky se střídají se slavnými, ať lehké otázky zůstanou lehké)
const HLR=new Map(); // naplní applyContentLang (skupiny jen z položek aktuálního jazyka)
// kolik jiných položek skupiny padlo od posledního použití x (nepoužitá = Infinity); rest < x.rt = položka odpočívá
const HLBY=new Map(HLIA.map(x=>[x.id,x]));
const hlRestOf=(il,x)=>{const t=il[x.id]||0;if(!t)return Infinity;let k=0;for(const y of x.rg)if((il[y.id]||0)>t)k++;return k};
function hlCommit(h,run,a,b,key){h.seq++;h.pl[key]=h.seq;h.il[a.id]=h.il[b.id]=h.seq;run.items.add(a.id);run.items.add(b.id);
 const rn=run.names||(run.names=new Set());rn.add(a.n);rn.add(b.n);
 if(h.seq%100===0){const e=Object.entries(h.pl);if(e.length>HL_PL_MAX){e.sort((x,y)=>y[1]-x[1]);h.pl=Object.fromEntries(e.slice(0,HL_PL_MAX-1000))}}}
// nejdéle nepoužité: náhodně z nejstarší čtvrtiny (při shodě se berou všechny stejně staré)
function oldest(pool,age,rnd){const P=pool.map(x=>[age(x),x]).sort((p,q)=>p[0]-q[0]),k=P[Math.max(0,Math.ceil(P.length/4)-1)][0],W=P.filter(p=>p[0]<=k);return W[Math.floor(rnd()*W.length)][1]}
function pickSurprise(h,run,L,rnd){if(!HLX.length)return null;const last=x=>h.pl[x.key]||0;
 if(!HLX.some(x=>last(x)<=h.xc))h.xc=h.seq; // všechna překvapení už padla → nové kolo, začíná se nejdéle nepoužitými
 // jen nová překvapení bez položek z tohoto ponoru a bez odpočívajících položek (jinak teď běžný pár)
 const rest=y=>{const r=HLBY.get(y.id);return!!r&&hlRestOf(h.il,r)<r.rt};
 let pool=HLX.filter(x=>last(x)<=h.xc&&!run.items.has(x.a.id)&&!run.items.has(x.b.id)&&!rest(x.a)&&!rest(x.b));if(!pool.length)return null;
 const d0=Math.min(...pool.map(x=>Math.abs(x.lvl-L)));pool=pool.filter(x=>Math.abs(x.lvl-L)===d0);
 const x=oldest(pool,x=>Math.max(last(x),h.il[x.a.id]||0,h.il[x.b.id]||0),rnd);hlCommit(h,run,x.a,x.b,x.key);run.lastXn=run.n;
 return{v:x.a.v,a:x.a,b:x.b,r:Math.exp(x.lr),lvl:x.lvl,get q(){return x.q},get fact(){return x.fact},side:rnd()<.5?[x.a,x.b]:[x.b,x.a]}}
function pickPair(ms,run,rnd=Math.random){const h=ms.hl,il=h.il,pl=h.pl,L=hlLvl(run.n||1),T=Math.log(LVR[L]),rn=run.names||(run.names=new Set());
 // překvapení: od 3. otázky, asi každá třetí, nikdy dvě hned po sobě
 if(run.n>=3&&(run.n-(run.lastXn||-9))>=2&&rnd()<.34){const x=pickSurprise(h,run,L,rnd);if(x)return x}
 let best=null,bs=Infinity;
 const order=[...HLV.keys()].map(v=>{const w=Math.sqrt(HLV.get(v).length)/(1+3*(run.vc[v]||0))*(run.lastV.includes(v)?.01:1);return{v,k:Math.pow(rnd(),1/w)}}).sort((a,b)=>b.k-a.k);
 order.forEach(({v},rank)=>{const base=rank*.18;if(base>=bs)return;const P=HLV.get(v).filter(x=>!run.items.has(x.id));
  // penalizace položek: odpočívající (čím čerstvěji použitá, tím víc) ≫ jiné použité > nikdy nepoužité; jméno už v tomto ponoru (Kůň: váha i dožití) mírně
  const ca=P.map(x=>{const r=hlRestOf(il,x);return(r<x.rt?40+10*(1-r/x.rt):r<Infinity?.3*x.rt/Math.max(r,x.rt):0)+(rn.has(x.n)?3:0)});
  for(let i=0;i<P.length;i++){const a=P[i];if(!(a.val>0))continue;for(let j=i+1;j<P.length;j++){const b=P[j];if(!(b.val>0))continue;const lr=Math.abs(a.lv-b.lv);
   if(lr<Math.log(Math.max(a.min,b.min))-1e-12)continue;const d=pairLevel(lr,Math.max(a.f,b.f));
   let s=2.5*Math.abs(d-L)+.6*Math.abs(lr-T)+ca[i]+ca[j]+(a.c!==b.c?.12:0)+base+rnd()*.15;if(s>=bs)continue;
   const key=pairId(a,b),t=pl[key]; // použitý pár až úplně nakonec (nejdéle nepoužitý první), pár z překvapení si nech pro překvapení
   if(t)s+=1e6+200*t;else if(HLXK.has(key))s+=500;
   if(s<bs){bs=s;best={v,a,b,r:Math.exp(lr),lvl:d,key}}}}});
 if(!best)return null;const{v,a,b,key}=best;delete best.key;hlCommit(h,run,a,b,key);
 run.vc[v]=(run.vc[v]||0)+1;run.lastV=[v,...run.lastV].slice(0,2);best.side=rnd()<.5?[a,b]:[b,a];return best}
/* „Odhad“: v kole padne každá otázka jednou (i přes reloady a mezi hrami); když padly všechny, začne nové kolo
   a berou se nejdéle nepoužité. Obory se v ponoru střídají. */
function pickEst(ms,run,rnd=Math.random){const e=ms.est,last=x=>e.ql[x.id]||0;
 if(!ESTQ.some(x=>last(x)<=e.cyc))e.cyc=e.seq; // všechny už padly → nové kolo
 let pool=ESTQ.filter(x=>last(x)<=e.cyc&&!run.qs.has(x.id));if(!pool.length)pool=ESTQ.filter(x=>!run.qs.has(x.id));if(!pool.length)pool=ESTQ.slice();
 const recent=run.cats.slice(-3),fresh=pool.filter(x=>!recent.includes(x.c));if(fresh.length)pool=fresh;
 const p=oldest(pool,last,rnd);e.seq++;e.ql[p.id]=e.seq;run.qs.add(p.id);run.cats.push(p.c);return p}
/* obsah v jazyce hry: texty položek, otázek a poznámek a jen otázky s příznakem tohoto jazyka.
   Pole HLI, HLX, ESTQ a mapy HLV, HLR, HLXK zůstávají stejné objekty, jen se znovu naplní. Paměť (ID) se nemění. */
function applyContentLang(){const l=LANG;
 for(const v in HLD.V)HLVQ[v]=[L10N(HLD.V[v][0]),L10N(HLD.V[v][1])];
 HLI.length=0;HLV.clear();HLR.clear();
 for(const x of HLIA){x.n=L10N(x.N)||x.n;x.note=L10N(x.NO);x.u=(HLVQ[x.v]||[])[1]||"";if(!x.L.has(l))continue;HLI.push(x);
  if(!HLV.has(x.v))HLV.set(x.v,[]);HLV.get(x.v).push(x);const k=x.v+"/"+x.f;if(!HLR.has(k))HLR.set(k,[]);HLR.get(k).push(x)}
 for(const[,G]of HLR)for(const x of G){x.rg=G;x.rt=Math.min(G.length-1,Math.floor((G.length-1)*HL_REST)+1)}
 HLX.length=0;HLXK.clear();
 for(const x of HLXA){x.q=L10N(x.Q)||x.q;x.fact=L10N(x.F);for(const y of[x.a,x.b]){y.n=L10N(y.N)||y.n;y.u=L10N(y.U)}if(x.L.has(l)){HLX.push(x);HLXK.add(x.key)}}
 ESTQ.length=0;for(const x of ESTA){x.q=L10N(x.Q)||x.q;x.u=L10N(x.U);x.note=L10N(x.NO);if(x.L.has(l))ESTQ.push(x)}}
applyContentLang();LANG_HOOKS.push(applyContentLang);
/* ---------- konec režimů ---------- */

/* zápis do localStorage neběží uprostřed animace nové otázky, ale chvíli po ní; při odchodu ze stránky nebo přepnutí aplikace se uloží hned */
const later=(fn,ms)=>{let t=0;const run=()=>{if(t){clearTimeout(t);t=0;fn()}},f=()=>{if(!t)t=setTimeout(run,ms)};f.flush=run;return f};
// paměť zrušeného starého režimu (stovky kB v localStorage) už hra nepotřebuje
try{localStorage.removeItem("krillion5")}catch(e){}
// zrušený režim Sonar: jeho rekord a paměť věcí („sn“ v paměti režimů) smaž, rekordy a historie ostatních režimů zůstanou
try{const r=JSON.parse(localStorage.getItem(MKEY)||"null");if(r&&typeof r==="object"&&!Array.isArray(r)&&"sn" in r){delete r.sn;localStorage.setItem(MKEY,JSON.stringify(r))}}catch(e){}
// Safari po 7 dnech bez návštěvy maže localStorage; požádej o trvalé úložiště, kde to jde
try{navigator.storage&&navigator.storage.persist&&navigator.storage.persist().catch(()=>{})}catch(e){}
