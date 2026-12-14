// Deepr – Synchronizace účtu: sloučení dat hráče z více zařízení (rekordy, počty her, poslední výsledky, paměť otázek,
// jazyk, viděné návody, historie Denního ponoru). Stejný kód běží v prohlížeči (klasický skript, sdílí horní const) i na serveru
// (api/sync.js ho načte jako modul a vezme si globalThis.DEEPR_SYNC) – proto žádné import/export ani DOM.
// Pravidla sloučení: rekord = maximum, počty her = součet přes zařízení (u každého zařízení maximum), výsledky = sjednocení
// podle času, paměť otázek = sjednocení (u každého ID pozdější použití), jazyk = naposledy změněný. Nic se neztratí.
// Denní ponor: dl = {h: {číslo hádanky: hloubka}, bs: nejdelší série} – sjednocení historie (série dní se z ní počítá,
// src/denni-pravidla.js), nejdelší série = maximum (a nejméně nejdelší řada v historii).
const SYNC=(()=>{
 const N=x=>{x=+x;return x>0&&isFinite(x)?x:0},I=x=>Math.min(1e12,Math.round(N(x)));
 const PL_KEEP=6000,LIM={il:20000,pl:9000,ql:10000},isKey=k=>typeof k==="string"&&k.length<=40&&/^[0-9a-z._]+$/.test(k),isDev=k=>typeof k==="string"&&/^[A-Za-z0-9_-]{6,32}$/.test(k);
 const obj=x=>x&&typeof x==="object"&&!Array.isArray(x);
 // mapa ID → číslo otázky posledního použití (jen platná ID a kladná celá čísla, nejvýš max položek – nejnovější)
 function cleanMap(m,max,ok=isKey){const o={};if(!obj(m))return o;let e=Object.entries(m).filter(([k,v])=>ok(k)&&N(v)>0);if(e.length>max){e.sort((a,b)=>N(b[1])-N(a[1]));e=e.slice(0,max)}for(const[k,v]of e)o[k]=I(v);return o}
 const maxOf=m=>{let x=0;for(const k in m)if(m[k]>x)x=m[k];return x};
 const cleanSc=a=>Array.isArray(a)?a.filter(x=>Array.isArray(x)&&x.length===2&&N(x[0])>=0&&Number.isFinite(+x[0])&&Number.isFinite(+x[1])&&+x[1]>=0).map(([t,m])=>[I(t),Math.min(1e7,Math.round(+m))]).slice(-40):[];
 function side(s,map,round){s=obj(s)?s:{};const o={best:N(s.best)<=1e7?Math.round(N(s.best)):0,rb:cleanMap(s.rb,50,isDev),sc:cleanSc(s.sc),seq:I(s.seq),[round]:I(s[round]),[map]:cleanMap(s[map],LIM[map])};
  if(map==="il")o.pl=cleanMap(s.pl,LIM.pl);
  o.seq=Math.max(o.seq,maxOf(o[map]),o.pl?maxOf(o.pl):0);o[round]=Math.min(o[round],o.seq);return o}
 // historie Denního ponoru: číslo hádanky → hloubka (0–6 000 m), nejvýš DL_KEEP nejnovějších
 const DL_KEEP=400;
 // nejdelší série dní = nejdelší řada po sobě jdoucích čísel hádanek v historii (i hloubka 0 = odehraný den)
 function longest(h){const n=Object.keys(obj(h)?h:{}).map(Number).filter(x=>x>0).sort((a,b)=>a-b);let b=0,c=0;for(let i=0;i<n.length;i++){c=i&&n[i]===n[i-1]+1?c+1:1;if(c>b)b=c}return b}
 function cleanDl(x){const h={};if(obj(x)&&obj(x.h)){let e=Object.entries(x.h).filter(([k,v])=>/^[1-9]\d{0,5}$/.test(k)&&Number.isFinite(+v)&&+v>=0&&+v<=6000);
  if(e.length>DL_KEEP){e.sort((a,b)=>b[0]-a[0]);e=e.slice(0,DL_KEEP)}for(const[k,v]of e)h[k]=Math.round(+v)}
  // bs = nejdelší dosažená série (drží se i po ořezání staré historie), nejvýš počet dní od spuštění hry
  return{h,bs:Math.max(Math.min(1e5,I(obj(x)?x.bs:0)),longest(h))}}
 // očištěná data (i od klienta – server nevěří ničemu, co přijde)
 function clean(d){d=obj(d)?d:{};const L=["cs","en","de"],seen={};if(obj(d.seen))for(const k of["hl","est","dl"])if(d.seen[k])seen[k]=1;
  return{v:1,hl:side(d.hl,"il","xc"),est:side(d.est,"ql","cyc"),lang:L.includes(d.lang)?d.lang:"",langT:I(d.langT),seen,dl:cleanDl(d.dl)}}
 const mergeMap=(a,b)=>{const o=Object.assign({},a);for(const k in b)if(!(o[k]>=b[k]))o[k]=b[k];return o};
 const mergeSc=(a,b)=>{const m=new Map();for(const x of a.concat(b))m.set(x[0]+":"+x[1],x);return[...m.values()].sort((x,y)=>x[0]-y[0]).slice(-20)};
 function mergeSide(a,b,map,round){const o={best:Math.max(a.best,b.best),rb:mergeMap(a.rb,b.rb),sc:mergeSc(a.sc,b.sc),seq:Math.max(a.seq,b.seq),[round]:Math.max(a[round],b[round]),[map]:mergeMap(a[map],b[map])};
  if(map==="il"){o.pl=mergeMap(a.pl,b.pl);if(Object.keys(o.pl).length>PL_KEEP)o.pl=cleanMap(o.pl,PL_KEEP)}
  return o}
 function merge(a,b){a=clean(a);b=clean(b);const l=b.langT>a.langT?b:a;
  const dh=Object.assign({},a.dl.h);for(const k in b.dl.h)if(!(dh[k]>=b.dl.h[k]))dh[k]=b.dl.h[k];
  return{v:1,hl:mergeSide(a.hl,b.hl,"il","xc"),est:mergeSide(a.est,b.est,"ql","cyc"),lang:l.lang||a.lang||b.lang,langT:l.langT,seen:Object.assign({},a.seen,b.seen),dl:cleanDl({h:dh,bs:Math.max(a.dl.bs,b.dl.bs)})}}
 // posun paměti zařízení za historii účtu při prvním propojení: odehrané otázky zařízení se berou jako nejnovější
 function shift(d,by){d=clean(d);for(const[k,map,round]of[["hl","il","xc"],["est","ql","cyc"]]){const n=I(by&&by[k]),s=d[k];if(!n||!s.seq)continue;
  for(const m of[map,"pl"])if(s[m])for(const id in s[m])s[m][id]+=n;s.seq+=n;if(s[round])s[round]+=n}return d}
 // jen změny od posledního odeslání (paměť otázek s pozdějším číslem); rekordy, počty a výsledky vždy celé (jsou malé)
 function delta(d,since){d=clean(d);for(const[k,maps]of[["hl",["il","pl"]],["est",["ql"]]]){const n=I(since&&since[k]);if(!n)continue;for(const m of maps){const o={};for(const id in d[k][m])if(d[k][m][id]>n)o[id]=d[k][m][id];d[k][m]=o}}return d}
 /* paměť režimů ve hře (ms z loadModes) a data účtu (oběma směry). runs = součet her přes zařízení (rb), hry bez zařízení se připíší tomuto;
    výsledky posledních her mají časy v st (stejné pořadí jako scores). */
 function fromLocal(ms,dev,extra){const out={v:1};
  for(const[k,map,round]of[["hl","il","xc"],["est","ql","cyc"]]){const o=ms[k]||{},rb=Object.assign({},obj(o.rb)?o.rb:{}),sum=Object.values(rb).reduce((a,b)=>a+N(b),0),un=Math.round(N(o.runs)-sum);
   if(un>0&&isDev(dev))rb[dev]=N(rb[dev])+un;const sc=Array.isArray(o.scores)?o.scores:[],st=Array.isArray(o.st)?o.st:[],off=sc.length-st.length;
   out[k]={best:o.best,rb,sc:sc.map((m,i)=>[i-off>=0?N(st[i-off]):0,m]),seq:o.seq,[round]:o[round],[map]:o[map]};if(k==="hl")out.hl.pl=o.pl}
  return clean(Object.assign(out,extra||{}))}
 function toLocal(ms,d){d=clean(d);for(const[k,map,round]of[["hl","il","xc"],["est","ql","cyc"]]){const o=ms[k],s=d[k];
  o.best=Math.max(N(o.best),s.best);o.rb=s.rb;o.runs=Math.max(Object.values(s.rb).reduce((a,b)=>a+b,0),0);o.scores=s.sc.map(x=>x[1]);o.st=s.sc.map(x=>x[0]);
  o.seq=Math.max(N(o.seq),s.seq);o[round]=s[round];o[map]=Object.assign(o[map]||{},s[map]);if(k==="hl")o.pl=Object.assign(o.pl||{},s.pl)}
  return d}
 return{clean,merge,shift,delta,fromLocal,toLocal,longest,PL_KEEP}})();
globalThis.DEEPR_SYNC=SYNC;
