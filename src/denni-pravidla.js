// Deepr – Denní ponor: společná pravidla pro prohlížeč i server (api/daily.js ho načte jako modul a vezme si
// globalThis.DEEPR_DAILY) – proto žádné import/export ani DOM. Testuje tests/daily.test.js.
// Číslo hádanky: #1 = den spuštění (EPOCH), další den #2…; den = kalendářní den v zařízení hráče (reset o místní půlnoci).
// Banka otázek: jen univerzální otázky Odhadu (všechny tři jazyky, žádné Česko ani jiná konkrétní země, měna nebo cena).
// Obtížnost: ruční 1–3 z tabulky data/denni-obtiznost.js (KRILLION_EST_DL), u otázek mimo ni z dávky (metadata d) nebo odhadem
// z hodnoty a oboru (dlLevel). Kalibrace podle skutečných odpovědí (calStat): otázka s aspoň CAL_MIN odpověďmi z Odhadu
// a Denního ponoru má naměřenou obtížnost, ostatní ruční (prior). Obtížnost h = 0–1 (0 = trefí každý, 1 = nikdo).
// Výběr dne generuje server (pick) a uloží ho; otázka použitá v denním ponoru se do něj znovu nedostane, dokud jsou nepoužité.
// Statistiky dne jsou jeden hash v Redisu: d<hloubka> = počet hráčů s přesně touto hloubkou, q<i>.<b> = počet odpovědí na
// otázku i v pásmu přesnosti b (summary je z nich spočítá: počet, průměr, medián, pořadí, percentil, histogram, „blíž než“).
const DAILY=(()=>{
 const EPOCH=[2026,12,14],N=6,LV=[1,1,2,2,3,3],MIN=10,HW=300,HB=20,QB=300; // MIN = srovnání od 10 hráčů; histogram 20 sloupců po 300 m
 const dayIdx=(y,m,d)=>Math.round(Date.UTC(y,m-1,d)/864e5),E0=dayIdx(EPOCH[0],EPOCH[1],EPOCH[2]);
 // číslo hádanky podle místního data zařízení (Date v časovém pásmu zařízení)
 const numOf=(t=new Date())=>{const d=t instanceof Date?t:new Date(t);return dayIdx(d.getFullYear(),d.getMonth()+1,d.getDate())-E0+1};
 // server: číslo hádanky podle data UTC; hráči na Zemi mají místní datum UTC −12 h až +14 h → číslo o 1 menší až o 1 větší
 const numUTC=(ms=Date.now())=>{const d=new Date(ms);return dayIdx(d.getUTCFullYear(),d.getUTCMonth()+1,d.getUTCDate())-E0+1};
 // datum hádanky (YYYY-MM-DD) a příští místní půlnoc (konec odpočtu)
 const numOfDate=s=>{const[y,m,d]=String(s).split("-").map(Number);return dayIdx(y,m,d)-E0+1};
 const dateOf=n=>new Date((E0+n-1)*864e5).toISOString().slice(0,10);
 const nextMidnight=(t=Date.now())=>{const d=new Date(t);return new Date(d.getFullYear(),d.getMonth(),d.getDate()+1).getTime()};
 /* ---------- banka otázek ---------- */
 // stabilní ID otázky stejně jako v režimu Odhad (src/data.js): hash výchozího textu, přeformulovaná otázka přes mapu ID
 const hid=t=>{let x=0x811c9dc5;for(let i=0;i<t.length;i++){x^=t.charCodeAt(i);x=Math.imul(x,16777619)}return(x>>>0).toString(36)};
 const part=(s,i)=>{s=String(s??"");if(s.indexOf("|")<0)return s;return s.split("|")[i]??""};
 const base=s=>{s=String(s??"");if(s.indexOf("|")<0)return s;const p=s.split("|");return p[0]||p[1]||p[2]||""};
 // otázka vázaná na konkrétní zemi, město, měnu nebo cenu → do denního ponoru nepatří (všichni hráči mají stejnou sadu)
 const PLACE=/\b(German|Czech|Austria|Swiss|Switzerland|UK|Britain|British|England|English|Scotland|Ireland|US|USA|U\.S\.|American?|France|French|Ital(y|ian)|Spain|Spanish|Portugal|Poland|Polish|Netherlands|Dutch|Belgi|Denmark|Danish|Swed|Norw|Finland|Finnish|Iceland|Greece|Greek|Hungar|Japan|Japanese|China|Chinese|India|Indian|Russia|Russian|Canada|Canadian|Austral|Mexic|Brazil|Argentin|Egypt|Turk|Korea|Europe|European|EU|Prague|London|Berlin|Vienna|Paris|Rome|Madrid|Munich|Hamburg|Amsterdam|Barcelona|Milan|Copenhagen|Lisbon|New York|Los Angeles|Chicago|Tokyo|Beijing|Sydney|Moscow|Dubai)\b/;
 const CZ=/Česk|Čech|česk|Praha|Prahy|Praze|Kč|korun|Brn|Ostrav|Vltav|Morav|Sněžk/;
 const MONEY=/€|\$|£|USD|EUR|CHF|Kč|\beuro|dollar|pound|price|cost|pay\b|wage|salary/i;
 // vlastní jména (města, státy, stavby, značky, osobnosti) → otázka je vázaná na konkrétní místo nebo zemi; výjimky jsou celosvětové pojmy
 const UNI=new Set("January February March April May June July August September October November December Jan Earth Earth's Earths Moon Moon's Sun Sun's Solar System Mars Venus Jupiter Saturn Mercury Pluto Proxima Centauri Milky Way Celsius C F A4 A0 TV HD LED USB SMS IQ T-shirt Wi-Fi Bluetooth WHO ABO EAN DNA CO2 Olympic Olympics Olympic-distance Summer Winter World Cup FIFA Formula Christmas Easter Advent Eve New Year's Lent Sundays Full Everest Mount Atlantic Pacific Sahara Nile Amazon Mariana Trench Seven Wonders Ancient International Astronomical Union Antarctica".split(" "));
 const proper=en=>(String(en).replace(/^\S+\s/,"").match(/\b[A-Z][\w'-]*/g)||[]).some(w=>!UNI.has(w));
 const EASYC=new Set(["Lidské tělo","Každý den","Každodenní život","Sport","Zvířata","Jídlo","Doprava"]),HARDC=new Set(["Vesmír","Věda","Historie","Technika","Rekordy","Příroda"]);
 // obtížnost 1–3 bez ručního hodnocení: malé celé počty z běžného života lehké, velká, malá a necelá čísla a odborné obory těžké
 function dlLevel(c,v,meta){if(meta&&[1,2,3].includes(meta.d))return meta.d;const int=Number.isInteger(v);
  if(v>=1e5||v<1||(!int&&v<20))return 3;if(HARDC.has(c))return v<=12&&int?2:3;if(int&&v<=24&&EASYC.has(c))return 1;if(v<=200&&int&&EASYC.has(c))return 2;return v<1000?2:3}
 // stabilní ID otázky Odhadu (řádek KRILLION_EST) – stejné jako ID v režimu Odhad (ESTA v src/data.js)
 const idOf=(row,idMap)=>{const b=base(row[2]);return hid(idMap&&Object.prototype.hasOwnProperty.call(idMap,b)?idMap[b]:b)};
 // ruční tabulka {1: "ID ID …", 2: …, 3: …} (data/denni-obtiznost.js; otázka mimo ni má obtížnost z dlLevel) → Map ID → 1–3
 function levels(t){const m=new Map();if(!t)return m;for(const L of[1,2,3])for(const id of String(t[L]||"").split(/\s+/))if(id)m.set(id,L);return m}
 /* ---------- kalibrace obtížnosti podle odpovědí ----------
    Odpovědi jedné otázky = počty v pásmech odchylky CB (horní hranice v setinách řádu jako qBand: ≤ 5 %, ≤ 25 %, ≤ 50 %, ≤ 2×,
    ≤ 3×, ≤ 5×, ≤ 10×, ≤ 100×, víc) + poslední pásmo = bez odpovědi. Z nich podíl do ±25 %, medián odchylky a obtížnost h. */
 const CB=[2,9,17,30,47,69,100,200,QB],CN=CB.length+1,CAL_MIN=30,PRIOR=[0,.35,.6,.85],TH=[.48,.72];
 const cBin=b=>{for(let i=0;i<CB.length;i++)if(b<=CB[i])return i;return CB.length};
 // obtížnost 0–1: půl podíl odpovědí dál než ±25 %, půl medián odchylky (60 setin řádu ≈ 4× vedle = maximum)
 const hOf=(ok25,med)=>Math.round((.5*(1-ok25)+.5*Math.min(1,med/60))*1000)/1000;
 // c = [počet v pásmu 0…CN-1] → {n, ok25, med (setiny řádu; QB+1 = medián je „bez odpovědi“), h}
 function calStat(c){let n=0;for(let i=0;i<CN;i++)n+=+(c&&c[i])||0;if(!n)return{n:0,ok25:0,med:0,h:null};
  const ok25=((+c[0]||0)+(+c[1]||0))/n,half=n/2;let acc=0,med=QB+1;
  for(let i=0;i<CN;i++){const k=+c[i]||0;if(acc+k>=half&&k>0){if(i<CB.length){const lo=i?CB[i-1]+1:0,hi=CB[i];med=lo+(hi-lo)*Math.min(1,Math.max(0,(half-acc)/k))}break}acc+=k}
  return{n,ok25,med:Math.round(med*10)/10,h:hOf(ok25,Math.min(med,QB))}}
 // obtížnost otázky pro výběr: naměřená (aspoň CAL_MIN odpovědí), jinak ruční → {h, s: "m" naměřená / "r" ruční, n}
 function hardness(x,cal){const c=cal&&cal[x.id],st=c?calStat(c):null;return st&&st.n>=CAL_MIN?{h:st.h,s:"m",n:st.n}:{h:PRIOR[x.lvl]||PRIOR[2],s:"r",n:st?st.n:0}}
 const hCls=h=>h<TH[0]?1:h<TH[1]?2:3;
 // řádky KRILLION_EST → banka {id, lvl, c, row}; idMap = KRILLION_EST_ID (nový výchozí text → původní), lv = ruční tabulka obtížnosti
 function pool(rows,idMap,lv){idMap=idMap||{};const L=levels(lv),out=[],seen=new Set();
  for(const row of rows||[]){const[c,l,q,v,u,note,meta]=row;if(l!=="cs en de"||c==="Česko"||!(v>0)||!isFinite(v))continue;
   if([0,1,2].some(i=>!part(q,i)||!part(u||"",i)&&u))continue;const en=part(q,1),cs=part(q,0),un=String(u||"")+"|"+String(note||"");
   if(PLACE.test(en)||CZ.test(cs)||MONEY.test(en)||MONEY.test(un)||proper(en))continue;
   const id=idOf(row,idMap);if(seen.has(id))continue;seen.add(id);
   out.push({id,lvl:L.get(id)||dlLevel(c,v,meta),c,row})}
  return out}
 // pořadí v rámci dne: hash čísla hádanky a ID (deterministické, nezávislé na pořadí v datech)
 const rk=(n,id)=>hid(n+":"+id+":deepr-denni");
 /* výběr dne n: 2 lehké, 2 střední, 2 těžké podle kalibrované obtížnosti (hardness: naměřená, jinak ruční), pokud možno každá
    z jiného oboru, jen dosud nepoužité (used = {ID: číslo hádanky}, cal = {ID: počty v pásmech}). Lehká má h < 0,48 a těžká
    h ≥ 0,72, takže mezi lehkými a těžkými je vždy odstup; ve třídě má přednost otázka dál od hranice (výraznější odstup).
    Když nepoužité otázky dané obtížnosti dojdou, vezme se nepoužitá nejbližší obtížnosti; až když dojde celá banka,
    nejdéle nepoužitá. Vrací ID seřazená od nejlehčí po nejtěžší (deterministicky podle čísla hádanky). */
 function pick(n,P,used,cal){used=used||{};const out=[],cats=new Set(),taken=new Set(),H=new Map();
  for(const x of P){const h=hardness(x,cal).h;H.set(x.id,{h,k:hCls(h)})}
  const cmp=(a,b)=>{for(let i=0;i<a.length;i++)if(a[i]!==b[i])return a[i]<b[i]?-1:1;return 0};
  for(const L of LV){let best=null,bk=null;
   for(const x of P){if(taken.has(x.id))continue;const e=H.get(x.id),k=[+used[x.id]||0,Math.abs(e.k-L),cats.has(x.c)?1:0,rk(n,x.id).padStart(8,"0")];if(!best||cmp(k,bk)<0){best=x;bk=k}}
   if(!best)break;taken.add(best.id);cats.add(best.c);out.push(best)}
  return out.map((x,i)=>[x,i]).sort((a,b)=>H.get(a[0].id).h-H.get(b[0].id).h||a[1]-b[1]).map(([x])=>x.id)}
 /* ---------- hodnocení (stejné jako režim Odhad, estScore v src/data.js; test hlídá shodu) ---------- */
 const EP=[[1.05,1000],[2,500],[10,50],[100,20],[1000,5]].map(([r,m])=>[Math.log(r),Math.log(m)]),EK=[1.05,1.25,2,10].map(Math.log);
 function score(g,t){if(!(g>0)||!(t>0))return{m:0,k:5,q:Infinity};const q=Math.max(g/t,t/g),L=Math.log(q),e=1e-9;let m;
  if(L<=EP[0][0]+e)m=1000;else if(L>EP[EP.length-1][0]+e)m=0;
  else{let i=0;while(L>EP[i+1][0]+e)i++;const[x0,y0]=EP[i],[x1,y1]=EP[i+1];m=Math.exp(y0+(y1-y0)*(L-x0)/(x1-x0))}
  m=m>=100?Math.round(m/10)*10:Math.round(m);let k=0;while(k<EK.length&&L>EK[k]+e)k++;return{m,k,q}}
 // pásmo přesnosti odpovědi: setiny řádu (0 = přesně, 30 ≈ 2×, 100 = 10×, 300 = 1 000× a víc), bez odpovědi QB+1
 const qBand=(g,v)=>g>0&&v>0?Math.min(QB,Math.floor(Math.abs(Math.log10(g/v))*100+1e-9)):QB+1;
 // odpovědi → hloubka a pásma (server počítá sám z hodnot v datech, klientovi nevěří)
 function grade(vals,g){let d=0;const s=[],b=[];vals.forEach((v,i)=>{const x=+(g&&g[i]),ok=x>0&&isFinite(x)&&x<1e18,r=score(ok?x:0,v);d+=r.m;s.push(r.m);b.push(qBand(ok?x:0,v))});return{d,s,b}}
 /* ---------- souhrn dne z hashe statistik ----------
    agg = {d<hloubka>: počet, q<i>.<pásmo>: počet}; me = {d, b: [pásma]} nebo null. Vrací počet hráčů, průměr, medián,
    pořadí (#1 = nejhlubší), percentil (hlouběji než x % ostatních), histogram po HW m a u každé otázky „blíž než x %“. */
 function summary(agg,me){const D=[],Q=[...Array(N)].map(()=>[]);let n=0,sum=0;
  for(const k in agg||{}){const c=+agg[k]||0;if(c<=0)continue;if(k[0]==="d"){const d=+k.slice(1);if(!isFinite(d))continue;D.push([d,c]);n+=c;sum+=d*c}
   else if(k[0]==="q"){const[i,b]=k.slice(1).split(".").map(Number);if(i>=0&&i<N&&isFinite(b))Q[i].push([b,c])}}
  D.sort((a,b)=>a[0]-b[0]);const at=k=>{let acc=0;for(const[d,c]of D){acc+=c;if(acc>k)return d}return 0};
  const med=n?Math.round((at(Math.floor((n-1)/2))+at(Math.ceil((n-1)/2)))/2):0;
  const hist=Array(HB).fill(0);for(const[d,c]of D)hist[Math.min(HB-1,Math.floor(d/HW))]+=c;
  const o={n,avg:n?Math.round(sum/n):0,med,hist,hw:HW};
  if(me){let below=0,above=0;for(const[d,c]of D){if(d<me.d)below+=c;else if(d>me.d)above+=c}
   o.rank=above+1;o.pct=n>1?Math.round(100*below/(n-1)):0;o.bin=Math.min(HB-1,Math.floor(me.d/HW));
   o.qc=Q.map((L,i)=>{const mb=me.b&&me.b[i];let tot=0,worse=0;for(const[b,c]of L){tot+=c;if(b>mb)worse+=c}return tot>1&&mb!==undefined?Math.round(100*worse/(tot-1)):null})}
  // úspěšnost otázek (přehled správce): podíl odpovědí do ±25 % (pásmo ≤ 9), do 2× (≤ 30), bez odpovědi, medián odchylky
  // (setiny řádu, QB+1 = bez odpovědi) a naměřená obtížnost h (jako calStat, jen z přesných pásem dne)
  o.qs=Q.map(L=>{let t=0,a=0,b=0,z=0;for(const[x,c]of L){t+=c;if(x<=9)a+=c;if(x<=30)b+=c;if(x>QB)z+=c}
   L.sort((x,y)=>x[0]-y[0]);let acc=0,med=QB+1;for(const[x,c]of L){acc+=c;if(acc>=t/2){med=x;break}}
   return{t,ok25:t?a/t:0,ok2:t?b/t:0,none:t?z/t:0,med:t?med:null,h:t?hOf(a/t,Math.min(med,QB)):null}});
  return o}
 // percentil hloubky, která v souhrnu není (výsledek z účtu nebo z jiného zařízení): hlouběji než x % všech hráčů dne
 function pctOf(agg,d){let n=0,below=0;for(const k in agg||{}){const c=+agg[k]||0;if(c<=0||k[0]!=="d")continue;const x=+k.slice(1);if(!isFinite(x))continue;n+=c;if(x<d)below+=c}
  return n?Math.round(100*below/n):null}
 /* ---------- série dní ----------
    h = {číslo hádanky: hloubka}; série = počet dní v řadě končících dnes (nebo včera – dnešek ještě jde dohrát) */
 function streak(h,today){h=h||{};let n=0,d=h[today]!==undefined?today:today-1;while(h[d]!==undefined){n++;d--}return n}
 return{EPOCH,N,LV,MIN,HW,HB,QB,CB,CN,CAL_MIN,PRIOR,TH,numOf,numUTC,numOfDate,dateOf,nextMidnight,hid,idOf,levels,pool,dlLevel,cBin,calStat,hardness,hCls,pick,score,qBand,grade,summary,pctOf,streak}})();
globalThis.DEEPR_DAILY=DAILY;
