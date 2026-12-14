// Deepr – Denní ponor: společná pravidla pro prohlížeč i server (api/daily.js ho načte jako modul a vezme si
// globalThis.DEEPR_DAILY) – proto žádné import/export ani DOM. Testuje tests/daily.test.js.
// Číslo hádanky: #1 = den spuštění (EPOCH), další den #2…; den = kalendářní den v zařízení hráče (reset o místní půlnoci).
// Banka otázek: jen univerzální otázky Odhadu (všechny tři jazyky, žádné Česko ani jiná konkrétní země, měna nebo cena).
// Obtížnost 1–3: z dávky (metadata d) nebo odhadem z hodnoty a oboru (dlLevel). Výběr dne generuje server (pick) a uloží ho;
// otázka použitá v denním ponoru se do něj znovu nedostane, dokud jsou nepoužité.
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
 // řádky KRILLION_EST → banka {id, lvl, c, row}; idMap = KRILLION_EST_ID (nový výchozí text → původní)
 function pool(rows,idMap){idMap=idMap||{};const out=[],seen=new Set();
  for(const row of rows||[]){const[c,l,q,v,u,note,meta]=row;if(l!=="cs en de"||c==="Česko"||!(v>0)||!isFinite(v))continue;
   if([0,1,2].some(i=>!part(q,i)||!part(u||"",i)&&u))continue;const en=part(q,1),cs=part(q,0),un=String(u||"")+"|"+String(note||"");
   if(PLACE.test(en)||CZ.test(cs)||MONEY.test(en)||MONEY.test(un)||proper(en))continue;
   const b=base(q),id=hid(Object.prototype.hasOwnProperty.call(idMap,b)?idMap[b]:b);if(seen.has(id))continue;seen.add(id);
   out.push({id,lvl:dlLevel(c,v,meta),c,row})}
  return out}
 // pořadí v rámci dne: hash čísla hádanky a ID (deterministické, nezávislé na pořadí v datech)
 const rk=(n,id)=>hid(n+":"+id+":deepr-denni");
 /* výběr dne n: 2 lehké, 2 střední, 2 těžké, pokud možno každá z jiného oboru, jen dosud nepoužité (used = {ID: číslo hádanky}).
    Když nepoužité otázky dané obtížnosti dojdou, vezme se nepoužitá nejbližší obtížnosti; až když dojde celá banka,
    nejdéle nepoužitá. Vrací ID seřazená podle obtížnosti (deterministicky podle čísla hádanky). */
 function pick(n,P,used){used=used||{};const out=[],cats=new Set(),taken=new Set();
  const cmp=(a,b)=>{for(let i=0;i<a.length;i++)if(a[i]!==b[i])return a[i]<b[i]?-1:1;return 0};
  for(const L of LV){let best=null,bk=null;
   for(const x of P){if(taken.has(x.id))continue;const k=[+used[x.id]||0,Math.abs(x.lvl-L),cats.has(x.c)?1:0,rk(n,x.id).padStart(8,"0")];if(!best||cmp(k,bk)<0){best=x;bk=k}}
   if(!best)break;taken.add(best.id);cats.add(best.c);out.push(best)}
  return out.map((x,i)=>[x,i]).sort((a,b)=>a[0].lvl-b[0].lvl||a[1]-b[1]).map(([x])=>x.id)}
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
  // úspěšnost otázek (přehled správce): podíl odpovědí do ±25 % (pásmo ≤ 9), do 2× (≤ 30) a bez odpovědi
  o.qs=Q.map(L=>{let t=0,a=0,b=0,z=0;for(const[x,c]of L){t+=c;if(x<=9)a+=c;if(x<=30)b+=c;if(x>QB)z+=c}return{t,ok25:t?a/t:0,ok2:t?b/t:0,none:t?z/t:0}});
  return o}
 /* ---------- série dní ----------
    h = {číslo hádanky: hloubka}; série = počet dní v řadě končících dnes (nebo včera – dnešek ještě jde dohrát) */
 function streak(h,today){h=h||{};let n=0,d=h[today]!==undefined?today:today-1;while(h[d]!==undefined){n++;d--}return n}
 return{EPOCH,N,LV,MIN,HW,HB,QB,numOf,numUTC,numOfDate,dateOf,nextMidnight,hid,pool,dlLevel,pick,score,qBand,grade,summary,streak}})();
globalThis.DEEPR_DAILY=DAILY;
