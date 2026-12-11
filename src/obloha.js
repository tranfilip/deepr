// Deepr – cyklus dne a noci podle hodin zařízení: poloha slunce a měsíce (astronomické vzorce, bez knihoven a služeb),
// východ a západ slunce pro dnešní datum, paleta oblohy, moře, mraků a světla podle výšky slunce (noc → modrá hodinka →
// východ → den → zlatá hodinka → západ → soumrak), hvězdy a měsíc ve správné fázi, světla lodi a čelovka na palubě.
// Poloha hráče se nezjišťuje (žádné GPS ani dotaz): přibližná šířka a délka z časového pásma prohlížeče.
// Stav DAY se přepočítá jednou za minutu (a při návratu na stránku); gradienty a sprity oblohy se mění jen tehdy
// (klíč DAY.k), v každém snímku se jen kreslí. Test: adresa s ?cas=HH:MM (nebo ?cas=RRRR-MM-DDTHH:MM) přepíše čas.
// Kreslí se z src/vykreslovani.js (surfaceLayer, draw); glow() je ze src/zvirata.js (volá se až při kreslení).

/* ---------- přibližná poloha z časového pásma: [šířka, délka] ---------- */
const TZLL={"Europe/Prague":[50.1,14.4],"Europe/Bratislava":[48.1,17.1],"Europe/Berlin":[52.5,13.4],"Europe/Busingen":[47.7,8.7],"Europe/Vienna":[48.2,16.4],"Europe/Zurich":[47.4,8.5],
 "Europe/Warsaw":[52.2,21],"Europe/Budapest":[47.5,19],"Europe/Ljubljana":[46.1,14.5],"Europe/Zagreb":[45.8,16],"Europe/Belgrade":[44.8,20.5],"Europe/Bucharest":[44.4,26.1],"Europe/Sofia":[42.7,23.3],
 "Europe/Athens":[38,23.7],"Europe/Istanbul":[41,29],"Europe/Kiev":[50.45,30.5],"Europe/Kyiv":[50.45,30.5],"Europe/Minsk":[53.9,27.6],"Europe/Moscow":[55.75,37.6],"Europe/Vilnius":[54.7,25.3],
 "Europe/Riga":[56.95,24.1],"Europe/Tallinn":[59.4,24.75],"Europe/Helsinki":[60.2,24.9],"Europe/Stockholm":[59.3,18.1],"Europe/Oslo":[59.9,10.75],"Europe/Copenhagen":[55.7,12.6],
 "Europe/Amsterdam":[52.4,4.9],"Europe/Brussels":[50.85,4.35],"Europe/Luxembourg":[49.6,6.1],"Europe/Paris":[48.85,2.35],"Europe/London":[51.5,-.1],"Europe/Dublin":[53.35,-6.3],
 "Europe/Lisbon":[38.7,-9.1],"Europe/Madrid":[40.4,-3.7],"Europe/Rome":[41.9,12.5],"Europe/Malta":[35.9,14.5],"Atlantic/Reykjavik":[64.1,-21.9],"Atlantic/Canary":[28.1,-15.4],
 "America/New_York":[40.7,-74],"America/Toronto":[43.7,-79.4],"America/Chicago":[41.9,-87.6],"America/Denver":[39.7,-105],"America/Phoenix":[33.45,-112.1],"America/Los_Angeles":[34,-118.2],
 "America/Vancouver":[49.3,-123.1],"America/Anchorage":[61.2,-149.9],"Pacific/Honolulu":[21.3,-157.9],"America/Mexico_City":[19.4,-99.1],"America/Bogota":[4.7,-74.1],"America/Lima":[-12,-77],
 "America/Santiago":[-33.45,-70.65],"America/Sao_Paulo":[-23.5,-46.6],"America/Argentina/Buenos_Aires":[-34.6,-58.4],"America/Halifax":[44.65,-63.6],
 "Africa/Cairo":[30,31.2],"Africa/Lagos":[6.5,3.4],"Africa/Nairobi":[-1.3,36.8],"Africa/Johannesburg":[-26.2,28],"Africa/Casablanca":[33.6,-7.6],"Asia/Jerusalem":[31.8,35.2],
 "Asia/Dubai":[25.2,55.3],"Asia/Tehran":[35.7,51.4],"Asia/Karachi":[24.9,67],"Asia/Kolkata":[22.6,80],"Asia/Calcutta":[22.6,80],"Asia/Bangkok":[13.75,100.5],"Asia/Ho_Chi_Minh":[10.8,106.7],
 "Asia/Singapore":[1.35,103.8],"Asia/Jakarta":[-6.2,106.8],"Asia/Manila":[14.6,121],"Asia/Hong_Kong":[22.3,114.2],"Asia/Shanghai":[31.2,121.5],"Asia/Taipei":[25,121.5],"Asia/Seoul":[37.55,127],
 "Asia/Tokyo":[35.7,139.7],"Australia/Perth":[-31.95,115.9],"Australia/Adelaide":[-34.9,138.6],"Australia/Brisbane":[-27.5,153],"Australia/Sydney":[-33.9,151.2],"Australia/Melbourne":[-37.8,145],
 "Pacific/Auckland":[-36.85,174.8]};
// neznámé pásmo: délka ze zimního (standardního) posunu UTC, šířka 45° (jižní polokoule podle názvu pásma)
const SKYLL=(()=>{let tz="";try{tz=Intl.DateTimeFormat().resolvedOptions().timeZone||""}catch(e){}if(TZLL[tz])return TZLL[tz];
 const y=new Date().getFullYear(),o=Math.max(new Date(y,0,1).getTimezoneOffset(),new Date(y,6,1).getTimezoneOffset());
 return[/^(Australia|Antarctica)\/|^Pacific\/(Auckland|Chatham|Fiji)|^America\/(Argentina|Santiago|Sao_Paulo|Montevideo|Asuncion)|^Africa\/(Johannesburg|Maputo|Windhoek)/.test(tz)?-35:45,-o/4]})();
// čas: hodiny zařízení; ?cas=HH:MM (případně s datem RRRR-MM-DDTHH:MM) ho pro testování přepíše a dál běží
const SKYT=(()=>{const m=/[?&]cas=(?:(\d{4})-(\d\d)-(\d\d)T)?(\d{1,2})(?::|%3A)(\d\d)/i.exec(location.search);if(!m)return null;const d=new Date();
 if(m[1])d.setFullYear(+m[1],+m[2]-1,+m[3]);d.setHours(+m[4],+m[5],0,0);return{b:d.getTime(),p:performance.now()}})();
const skyNow=()=>SKYT?SKYT.b+performance.now()-SKYT.p:Date.now();

/* ---------- astronomie (nízká přesnost, stačí na obrazovku): slunce, měsíc, fáze měsíce, východ a západ slunce ---------- */
const AST=(()=>{const R=Math.PI/180,J1970=2440588,J2000=2451545,e=R*23.4397,sin=Math.sin,cos=Math.cos,asin=Math.asin,atan2=Math.atan2,
 days=ms=>ms/864e5-.5+J1970-J2000,
 ra=(l,b)=>atan2(sin(l)*cos(e)-Math.tan(b)*sin(e),cos(l)),dec=(l,b)=>asin(sin(b)*cos(e)+cos(b)*sin(e)*sin(l)),
 az=(H,p,d)=>atan2(sin(H),cos(H)*sin(p)-Math.tan(d)*cos(p)),alt=(H,p,d)=>asin(sin(p)*sin(d)+cos(p)*cos(d)*cos(H)),
 sid=(d,lw)=>R*(280.16+360.9856235*d)-lw,sM=d=>R*(357.5291+.98560028*d),
 eL=M=>M+R*(1.9148*sin(M)+.02*sin(2*M)+.0003*sin(3*M))+R*102.9372+Math.PI,
 sun=d=>{const L=eL(sM(d));return{dec:dec(L,0),ra:ra(L,0)}},
 moon=d=>{const L=R*(218.316+13.176396*d),M=R*(134.963+13.064993*d),F=R*(93.272+13.22935*d),l=L+R*6.289*sin(M),b=R*5.128*sin(F);return{ra:ra(l,b),dec:dec(l,b),dist:385001-20905*cos(M)}},
 // výška a azimut (od severu po směru hodin, ve stupních)
 pos=(c,d,lat,lng)=>{const p=R*lat,H=sid(d,R*-lng)-c.ra;return{alt:alt(H,p,c.dec)/R,az:(az(H,p,c.dec)/R+540)%360}};
 return{
  sun:(ms,lat,lng)=>{const d=days(ms);return pos(sun(d),d,lat,lng)},
  moon:(ms,lat,lng)=>{const d=days(ms),m=moon(d),s=sun(d),P=pos(m,d,lat,lng),
    ph=Math.acos(sin(s.dec)*sin(m.dec)+cos(s.dec)*cos(m.dec)*cos(s.ra-m.ra)),inc=atan2(149598000*sin(ph),m.dist-149598000*cos(ph)),
    an=atan2(cos(s.dec)*sin(s.ra-m.ra),sin(s.dec)*cos(m.dec)-cos(s.dec)*sin(m.dec)*cos(s.ra-m.ra));
   // fr = osvětlená část (0 nov – 1 úplněk), phase 0 nov → 0,25 první čtvrť → 0,5 úplněk → 0,75 poslední čtvrť
   P.fr=(1+cos(inc))/2;P.phase=.5+.5*inc*(an<0?-1:1)/Math.PI;return P},
  // východ a západ slunce (výška −0,833° = horní okraj s lomem světla) a pravé poledne pro den okolo ms (standardní rovnice)
  times:(ms,lat,lng)=>{const lw=R*-lng,p=R*lat,d=days(ms),J0=.0009,n=Math.round(d-J0-lw/(2*Math.PI)),ds=J0+lw/(2*Math.PI)+n,M=sM(ds),L=eL(M),dc=dec(L,0),
    tr=(a)=>J2000+a+.0053*sin(M)-.0069*sin(2*L),noon=tr(ds),w=Math.acos((sin(R*-.833)-sin(p)*sin(dc))/(cos(p)*cos(dc))),
    set=tr(J0+(w+lw)/(2*Math.PI)+n),ms_=j=>(j+.5-J1970)*864e5;
   return{noon:ms_(noon),rise:isNaN(w)?null:ms_(noon-(set-noon)),set:isNaN(w)?null:ms_(set),polar:isNaN(w)?(sin(p)*sin(dc)>0?"day":"night"):""}}}})();

/* ---------- paleta podle výšky slunce: klíčové snímky ráno a večer (večer červenější), mezi nimi plynulý přechod.
   s = obloha (5 barev od vrchu k obzoru), e = moře (4 barvy od obzoru k lodi), t = nasvícení lodi a potápěče [r,g,b,síla],
   c/b = vrch/spodek mraků [r,g,b,síla], g = záře u obzoru na straně slunce [r,g,b,síla] ---------- */
const DAYPAL=(()=>{const day={s:[[42,143,205],[93,182,227],[166,220,240],[226,246,248],[246,252,246]],e:[[143,211,228],[70,170,210],[42,147,196],[24,120,173]],t:[255,255,255,0],c:[255,255,255,0],b:[175,205,225,0],g:[255,240,200,0]},
 night={s:[[3,7,18],[6,14,32],[12,25,50],[18,32,60],[24,38,66]],e:[[26,38,60],[10,26,46],[6,20,38],[4,14,30]],t:[6,12,30,.64],c:[22,28,44,.93],b:[30,38,56,.93],g:[30,50,90,0]},
 am=[[-18,night],
  [-11,{s:[[6,13,32],[14,28,62],[30,50,94],[50,70,116],[62,80,124]],e:[[44,60,94],[16,38,66],[10,30,56],[6,22,44]],t:[12,20,48,.58],c:[36,44,70,.9],b:[50,56,84,.88],g:[70,90,150,.22]}],
  [-6,{s:[[18,34,80],[40,70,136],[80,110,170],[140,140,185],[175,150,175]],e:[[112,112,150],[40,70,118],[24,58,104],[14,44,86]],t:[34,46,100,.46],c:[70,78,118,.8],b:[140,120,160,.75],g:[200,140,160,.35]}],
  [-2.5,{s:[[34,58,118],[82,110,175],[170,150,185],[240,160,150],[255,180,140]],e:[[214,160,152],[80,100,150],[40,82,138],[22,64,116]],t:[200,120,120,.32],c:[120,110,155,.62],b:[255,165,140,.7],g:[255,150,110,.55]}],
  [1,{s:[[52,90,156],[118,150,200],[225,170,170],[255,170,115],[255,198,130]],e:[[245,180,130],[110,130,170],[46,104,160],[24,82,138]],t:[255,140,90,.24],c:[185,160,180,.5],b:[255,170,110,.72],g:[255,160,90,.5]}],
  [5,{s:[[60,120,186],[132,182,226],[232,205,185],[255,212,160],[255,225,180]],e:[[240,210,170],[90,160,200],[40,130,185],[22,104,160]],t:[255,180,110,.14],c:[255,230,210,.25],b:[255,200,150,.45],g:[255,200,140,.3]}],
  [12,{s:[[46,136,200],[100,178,224],[180,220,236],[236,240,228],[248,246,230]],e:[[160,210,224],[72,168,208],[42,147,196],[24,120,173]],t:[255,210,150,.06],c:[255,255,255,0],b:[255,225,190,.3],g:[255,230,180,.12]}],
  [22,day]],
 pm=[[-18,night],
  [-11,{s:[[7,12,32],[16,26,62],[34,46,94],[58,62,112],[70,70,120]],e:[[48,56,92],[18,36,66],[10,28,56],[6,20,44]],t:[14,18,48,.58],c:[38,42,70,.9],b:[54,52,84,.88],g:[90,80,150,.25]}],
  [-6,{s:[[20,30,76],[52,62,130],[110,96,160],[180,120,150],[205,130,140]],e:[[124,100,140],[44,62,112],[26,52,98],[16,40,82]],t:[44,40,96,.46],c:[72,70,112,.82],b:[170,110,140,.78],g:[230,120,120,.4]}],
  [-2.5,{s:[[38,54,112],[100,96,165],[200,120,150],[250,130,100],[255,150,95]],e:[[232,132,108],[96,90,140],[44,74,128],[24,58,108]],t:[210,100,100,.34],c:[130,96,140,.6],b:[255,130,90,.8],g:[255,110,70,.65]}],
  [1,{s:[[50,82,150],[130,130,190],[235,150,150],[255,145,85],[255,175,100]],e:[[250,160,100],[120,115,160],[50,96,150],[26,76,130]],t:[255,120,70,.26],c:[175,130,160,.55],b:[255,140,80,.8],g:[255,130,60,.6]}],
  [5,{s:[[56,112,180],[140,170,215],[240,190,170],[255,190,130],[255,210,150]],e:[[250,195,140],[96,150,190],[42,124,180],[22,100,156]],t:[255,165,95,.16],c:[255,215,190,.3],b:[255,180,120,.55],g:[255,180,110,.35]}],
  [12,{s:[[46,134,198],[104,176,220],[190,218,230],[242,232,210],[250,240,218]],e:[[160,206,220],[72,164,204],[42,145,194],[24,118,171]],t:[255,200,140,.07],c:[255,255,255,0],b:[255,215,180,.32],g:[255,220,170,.14]}],
  [22,day]];
 const mix=(a,b,k)=>Array.isArray(a)?a.map((v,i)=>mix(v,b[i],k)):a+(b-a)*k;
 return(h,isAm)=>{const K=isAm?am:pm;if(h<=K[0][0])return K[0][1];for(let i=1;i<K.length;i++)if(h<=K[i][0]){const[a,A]=K[i-1],[b,B]=K[i];let k=(h-a)/(b-a);k=k*k*(3-2*k);const o={};for(const n in A)o[n]=mix(A[n],B[n],k);return o}return K.at(-1)[1]}})();

/* ---------- stav: přepočet jednou za minutu ---------- */
const sat=(v,a,b)=>v<a?a:v>b?b:v;
const DAY={k:0,h:45,am:true,sunAz:180,moon:null,star:0,sunL:1,wd:0,lamp:0,lights:0,warm:0,crest:1,sunG:1,moonL:0,moonA:0,cau:1,ray:1,uw:1,P:DAYPAL(45,true),rise:0,set:0};
function dayUpdate(){const ms=skyNow(),[lat,lng]=SKYLL,s=AST.sun(ms,lat,lng),m=AST.moon(ms,lat,lng),tm=AST.times(ms,lat,lng),h=s.alt;
 DAY.h=h;DAY.sunAz=s.az;DAY.am=ms<tm.noon;DAY.rise=tm.rise;DAY.set=tm.set;DAY.moon=m;DAY.P=DAYPAL(h,DAY.am);
 DAY.star=sat((-h-3)/9,0,1);                      // hvězdy: od −3° do −12° (nautický soumrak)
 DAY.sunL=h<-3?0:Math.pow(sat((h+3)/25,0,1),.7);  // sluneční světlo pod hladinou (paprsky, kaustiky)
 DAY.wd=Math.pow(sat((5-h)/16,0,1),1.3);          // tma vody v mělčině
 DAY.lamp=sat((1-h)/7,0,1);                       // čelovka: rozsvítí se kolem západu slunce
 DAY.lights=sat((2-h)/6,0,1);                     // světla lodi
 DAY.warm=Math.max(0,1-Math.abs(h-1.5)/8);        // teplý tón u hladiny při východu a západu
 DAY.crest=.3+.7*sat((h+6)/14,0,1);               // světlé hřbety vln a pěna
 DAY.sunG=sat((h+.5)/5,0,1);                      // sluneční třpyt na vlnách
 DAY.moonA=m.alt>-1?sat((m.alt+1)/3,0,1)*(.28+.72*DAY.star):0; // měsíc je vidět i ve dne (slabě)
 DAY.moonL=sat(m.alt/12,0,1)*(.15+.85*m.fr)*DAY.star; // měsíční světlo (odlesk na vlnách, slabé kaustiky)
 DAY.cau=Math.min(1,DAY.sunL+.32*DAY.moonL);DAY.ray=Math.min(1,DAY.sunL+.18*DAY.moonL);DAY.uw=.22+.78*Math.max(DAY.sunL,.45*DAY.moonL);
 DAY.k++;skyCss()}
// sklo karet a přepínačů: v noci tmavší (na telefonu je jinak nad tmavou oblohou a vodou mléčně světlé), třída html.sky-n
function skyCss(){document.documentElement.classList.toggle("sky-n",DAY.star>.45)}
dayUpdate();setInterval(dayUpdate,60000);document.addEventListener("visibilitychange",()=>{if(!document.hidden)dayUpdate()});

/* ---------- poloha na obloze: azimut → x (pohled k jihu: východ vlevo, západ vpravo), výška → y nad obzorem hz ---------- */
function skyXY(az,alt,hz){const x=W*sat(.5+(az-180)/200,.07,.93),hs=Math.max(50,hz-vTop-34),y=alt>=0?hz-hs*Math.pow(Math.min(1,alt/60),.75):hz-alt*4;return[x,y]}

/* ---------- sprity: mění se jen se změnou palety (DAY.k), velikosti nebo fáze měsíce ---------- */
const SKS={k:-1,sun:null,cloud:null,ray:null,glow:null,stars:null,sk:"",moon:null,mk:""};
const rgbA=(c,a)=>`rgba(${c[0]|0},${c[1]|0},${c[2]|0},${a})`;
function skySprites(){if(SKS.k===DAY.k)return SKS;SKS.k=DAY.k;const P=DAY.P,h=DAY.h,lo=sat(h/14,0,1),hk=(lo*20|0);
 // slunce: u obzoru oranžové s velkou září, výš bělavé
 if(SKS.hk!==hk){SKS.hk=hk;const core=[255,mix(196,252,lo),mix(120,236,lo)],gl=[255,mix(150,228,lo),mix(80,170,lo)];
  SKS.sun=sprite(240,240,b=>{const g=b.createRadialGradient(120,120,0,120,120,120);g.addColorStop(0,"rgba(255,253,240,1)");g.addColorStop(.12,rgbA(core,1));g.addColorStop(.16,rgbA(gl,.65));g.addColorStop(.4,rgbA(gl,mix(.38,.2,lo)));g.addColorStop(1,rgbA(gl,0));b.fillStyle=g;b.fillRect(0,0,240,240)});
  SKS.ray=lo>.95?RAY:sprite(64,256,b=>{b.drawImage(RAY,0,0);b.globalCompositeOperation="source-atop";b.fillStyle=rgbA([255,mix(190,255,lo),mix(130,255,lo)],.6*(1-lo));b.fillRect(0,0,64,256)})}
 SKS.tint=rgbA(P.t,1);SKS.gc=rgbA([255,mix(200,251,lo),mix(140,232,lo)],1);
 // mraky: v noci tmavé, při západu nasvícené zespodu (přebarvená kopie spritu CLOUD)
 SKS.cloud=P.c[3]<.01&&P.b[3]<.01?CLOUD:sprite(260,104,b=>{b.drawImage(CLOUD,0,0);b.globalCompositeOperation="source-atop";const g=b.createLinearGradient(0,20,0,100);g.addColorStop(0,rgbA(P.c,P.c[3]));g.addColorStop(1,rgbA(P.b,P.b[3]));b.fillStyle=g;b.fillRect(0,0,260,104)});
 // záře u obzoru na straně slunce (svítání, západ)
 SKS.glow=P.g[3]<.01?null:sprite(128,64,b=>{const g=b.createRadialGradient(64,64,0,64,64,64);g.addColorStop(0,rgbA(P.g,1));g.addColorStop(.45,rgbA(P.g,.45));g.addColorStop(1,rgbA(P.g,0));b.fillStyle=g;b.fillRect(0,0,128,64)});
 return SKS}
// barva nasvícená podle denní doby (vlajka lodi apod.): přepočet jen při změně palety
const TCC=new Map();let TCK=-1;
function tintC(hex){if(TCK!==DAY.k){TCK=DAY.k;TCC.clear()}let s=TCC.get(hex);if(!s){const h=hex.length===4?hex.replace(/[0-9a-f]/gi,"$&$&"):hex,n=parseInt(h.slice(1),16),t=DAY.P.t,a=t[3];
 s=rgbA([n>>16&255,n>>8&255,n&255].map((v,i)=>v+(t[i]-v)*a),1);TCC.set(hex,s)}return s}
// hvězdy: jeden sprite přes celou oblohu (spodek u obzoru slábne v oparu); vlastní řada náhodných čísel → stejné rozložení
const TWINK=Array.from({length:26},(_,i)=>({x:((i*.6180339)%1),y:.25+((i*.3819+.17*i*i%1)%1)*.75,p:i*1.7,s:.9+(i%3)*.45}));
function starSprite(){const w=Math.ceil(W),h=Math.ceil(Math.min(H,700)),k=w+"x"+h;if(SKS.sk===k)return SKS.stars;SKS.sk=k;const r=srand(29);
 SKS.stars=sprite(w,h,b=>{const n=Math.round(w*h/900);for(let i=0;i<n;i++){const x=r()*w,y=r()*h,up=h-y,a=(.35+r()*.65)*Math.min(1,.25+up/60),s=r()<.1?1.8:r()<.4?1.25:.9;
  b.fillStyle=r()<.15?`rgba(255,226,190,${a})`:r()<.3?`rgba(190,215,255,${a})`:`rgba(255,255,255,${a})`;b.fillRect(x,y,s,s)}});return SKS.stars}
function skyStars(t,hz){const a=DAY.star;if(a<.02||hz<=2)return;const S0=starSprite(),h=Math.min(hz,S0.height);cx.globalAlpha=a;cx.drawImage(S0,0,S0.height-h,S0.width,h,0,hz-h,W,h);
 // jemné blikání jasnějších hvězd
 cx.fillStyle="#fff";for(const s of TWINK){const y=hz-s.y*Math.min(hz,S0.height);if(y<2||hz-y<30)continue;cx.globalAlpha=a*(.45+.45*Math.sin(t/(700+s.p*90)+s.p));cx.fillRect(s.x*W-s.s/2,y-s.s/2,s.s,s.s)}cx.globalAlpha=1}
// měsíc ve správné fázi (osvětlená strana podle dorůstání / couvání; na jižní polokouli zrcadlově) se září
function moonSprite(r){const m=DAY.moon,ph=Math.round(m.phase*200)/200,k=ph+"|"+r;if(SKS.mk===k)return SKS.moon;SKS.mk=k;const d=Math.min(2,Math.max(1,DPR)),R=r*4,n=Math.ceil(R*2*d);
 SKS.moon=sprite(n,n,b=>{b.scale(d,d);const g=b.createRadialGradient(R,R,r*.8,R,R,R);g.addColorStop(0,"rgba(200,220,255,.28)");g.addColorStop(.35,"rgba(190,210,255,.09)");g.addColorStop(1,"rgba(190,210,255,0)");b.fillStyle=g;b.fillRect(0,0,R*2,R*2);
  b.translate(R,R);const wax=ph<.5,fr=(1-Math.cos(ph*2*Math.PI))/2,kx=1-2*fr;if((wax?1:-1)*(SKYLL[0]<0?-1:1)<0)b.scale(-1,1);
  const mg=b.createRadialGradient(-r*.3,-r*.3,0,0,0,r);mg.addColorStop(0,"#fffdf2");mg.addColorStop(1,"#e4e4d6");b.fillStyle=mg;
  b.beginPath();b.moveTo(0,-r);b.arc(0,0,r,-Math.PI/2,Math.PI/2);b.ellipse(0,0,Math.abs(kx)*r+.01,r,0,Math.PI/2,-Math.PI/2,kx>0);b.fill();b.clip();
  b.fillStyle="rgba(150,150,135,.22)";for(const[x,y,q]of[[-.3,-.25,.22],[.25,.1,.18],[-.05,.4,.14],[.35,-.4,.1]]){b.beginPath();b.arc(x*r,y*r,q*r,0,7);b.fill()}});
 SKS.moon._R=R;return SKS.moon}
function skyMoon(hz){if(DAY.moonA<.02)return null;const m=DAY.moon,[x,y]=skyXY(m.az,m.alt,hz);if(y>hz+14)return null;const r=W<560?10:12,S0=moonSprite(r),R=S0._R;
 // popelavý svit neosvětlené části jen na tmavé obloze (ve dne by byl vidět jako šedý kotouč)
 if(DAY.star>.05){cx.globalAlpha=DAY.moonA*DAY.star*.55;cx.fillStyle="#46526c";cx.beginPath();cx.arc(x,y,r-.3,0,7);cx.fill()}
 cx.globalAlpha=DAY.moonA;cx.drawImage(S0,x-R,y-R,R*2,R*2);cx.globalAlpha=1;return x}
// třpyt na vlnách pod sluncem nebo měsícem (sloupec jisker, blíž k divákovi širší)
function glitter(t,x,band,n,col,al){cx.fillStyle=col;for(let i=0;i<n;i++){const u=(i*.618)%1,fl=Math.sin(t/(110+(i%7)*23)+i*2.7);if(fl<.5)continue;const yy=1.5+u*(band-4),spread=5+u*u*72,xx=x+(((i*.377)%1)-.5)*2*spread+Math.sin(t/1300+i)*3,w=1.4+u*6.5;
 cx.globalAlpha=(fl-.5)*2*(.55+u*.45)*al;cx.fillRect(xx-w/2,yy,w,.7+u*1.2)}cx.globalAlpha=1}

/* ---------- světla lodi (kajuta, okénka, poziční světla) a jejich odlesk na vodě; kreslí se přes ztmavenou loď ---------- */
function boatLights(t,sY){if(DAY.lights<.02)return;cx.save();cx.translate(S.bx,S.by);cx.rotate(S.r);boatLamps(t,S.L);cx.restore();lightsOnWater(t,sY)}
// světla na lodi v souřadnicích lodi (čára vody y=0)
function boatLamps(t,L,noStern){const a=DAY.lights;if(a<.02)return;const H1=L*.16;cx.save();
 cx.fillStyle=`rgba(255,212,140,${.85*a})`;cx.beginPath();cx.moveTo(L*.045,-H1-L*.15);cx.lineTo(L*.19,-H1-L*.15);cx.lineTo(L*.23,-H1-L*.06);cx.lineTo(L*.025,-H1-L*.06);cx.closePath();cx.fill();
 cx.fillStyle=`rgba(255,225,160,${.9*a})`;for(const x of[.1,.18,.26]){cx.beginPath();cx.arc(L*x,-H1*.78,L*.012,0,7);cx.fill()}
 cx.globalCompositeOperation="lighter";const f=.85+.15*Math.sin(t/900);
 glow(L*.13,-H1-L*.1,L*.16,"255,190,110",.35*a);for(const x of[.1,.18,.26])glow(L*x,-H1*.78,L*.04,"255,200,130",.5*a);
 glow(L*.12,-H1-L*.375,L*.05,"255,255,240",a*f);glow(L*.12,-H1-L*.375,L*.015,"255,255,255",a);   // vrcholové světlo na stožáru
 glow(L*.25,-H1-L*.02,L*.045,"80,255,140",a*f);glow(L*.25,-H1-L*.02,L*.013,"200,255,210",a);      // zelené boční (pravobok)
 if(!noStern)sternLight(L,false); // záďové bílé
 cx.restore();cx.globalAlpha=1}
// záďové bílé světlo; under = pod už nakresleného potápěče (destination-over, jádro se proto kreslí první)
function sternLight(L,under){const a=DAY.lights,H1=L*.16;if(a<.02)return;cx.save();
 if(under){cx.globalCompositeOperation="destination-over";glow(-L*.47,-H1-L*.08,L*.012,"255,255,255",a);glow(-L*.47,-H1-L*.08,L*.04,"255,250,235",.9*a)}
 else{cx.globalCompositeOperation="lighter";glow(-L*.47,-H1-L*.08,L*.04,"255,250,235",.9*a);glow(-L*.47,-H1-L*.08,L*.012,"255,255,255",a)}
 cx.restore();cx.globalAlpha=1}
// odlesky světel na vlnách: krátké chvějící se pruhy pod lodí
function lightsOnWater(t,sY){const a=DAY.lights;if(a<.02)return;const L=S.L;
 cx.save();cx.globalCompositeOperation="lighter";for(const[o,c,s]of[[.25,"80,255,140",1],[.12,"255,240,210",.8],[-.47,"255,245,225",.8],[.18,"255,200,130",.7]]){const[rx]=rot2(L*o,0,S.r),x=S.bx+rx;
  for(let j=0;j<3;j++){const y=sY+5+j*5+Math.sin(t/400+j*2+o*9)*1.2,w=(4+j*3)*s*(1+.3*Math.sin(t/300+j+o*5));cx.globalAlpha=a*(.42-j*.1);cx.fillStyle=`rgb(${c})`;cx.fillRect(x-w/2+Math.sin(t/520+j*1.7)*2,y,w,1.4)}}cx.restore();cx.globalAlpha=1}
// čelovka potápěče mimo hloubku (paluba, seskok, výstup): poloha a směr z pózy dv (stejný řetězec transformací jako diver)
function lampAt(dv){const n=dv.P?dv.P.neck:0,[a,b]=rot2(32.1-NECK[0],-15-NECK[1],n),[c,d]=rot2((NECK[0]+a)*DSC*dv.sc,(NECK[1]+b)*DSC*dv.sc,dv.rot);return[dv.x+c,dv.y+d,dv.rot+n]}
function deckLamp(t,x,y,ang,k){if(k<.02)return;cx.save();cx.globalCompositeOperation="lighter";cx.translate(x,y);cx.rotate(ang);
 cx.globalAlpha=k*.9;cx.fillStyle=gcache("dlb",()=>{const g=cx.createRadialGradient(0,0,0,0,0,70);g.addColorStop(0,"rgba(255,246,215,.5)");g.addColorStop(1,"rgba(255,246,215,0)");return g});
 cx.beginPath();cx.moveTo(0,0);cx.arc(0,0,70,-.3,.3);cx.closePath();cx.fill();cx.restore();
 glow(x,y,9,"255,246,215",k*.8);glow(x,y,2.6,"255,255,255",k);cx.globalAlpha=1}
