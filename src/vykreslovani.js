// Deepr – Rozvržení (klávesnice na telefonu, odlesk skla) a vykreslování oceánu na canvas: barvy vody podle hloubky, mořský sníh
// s paralaxou, kaustiky, sluneční paprsky, vrstva lit (světlo prostředí na objektech), krajina podle hloubky, scéna u hladiny
// (loď, seskok, výstup), hlavní smyčka draw a jiskry burst; omezení pohybu a vibrace. Živočichové jsou v src/zvirata.js,
// potápěč a duchové v src/potapec.js (smyčku draw spouští až jeho konec).
// Skripty se načítají v pořadí z index.html a sdílejí horní const/let/function (klasické skripty, bez build kroku).
/* ---------- klávesnice a sklo ---------- */
const stage=$("stage"),hud=$("hud"),vv=window.visualViewport;let vTop=0,vH=innerHeight,SAT=0;
/* edge-to-edge: scéna se kreslí přes celou plochu displeje (100lvh – i pod status bar, Dynamic Island a průhlednou lištu Safari);
   sonda měří velký viewport (výška se nemění, když se lišta Safari zmenší/zvětší) a horní safe-area (status bar / Dynamic Island) */
const LVP=document.createElement("div");LVP.setAttribute("aria-hidden","true");LVP.style.cssText="position:fixed;left:0;top:0;width:0;height:100vh;height:100lvh;padding-top:env(safe-area-inset-top);box-sizing:content-box;visibility:hidden;pointer-events:none";document.body.appendChild(LVP);
const lvh=()=>Math.max(innerHeight,LVP.offsetHeight-SAT|0);
/* poloha a výška karty pro kreslení (loď, potápěč): čte se z DOM jen po změně (ResizeObserver / MutationObserver), ne v každém snímku */
const CG={top:150,h:0,l:0,w:0,play:false,dirty:true};
function geo(){if(CG.dirty){CG.dirty=!window.ResizeObserver;CG.top=card.offsetTop;CG.h=card.offsetHeight;CG.l=card.offsetLeft;CG.w=card.offsetWidth;CG.play=stage.classList.contains("play")}return CG}
if(window.ResizeObserver){const dirty=()=>{CG.dirty=true};const ro=new ResizeObserver(dirty);ro.observe(card);ro.observe(stage);const mo=new MutationObserver(dirty);mo.observe(stage,{attributes:true,attributeFilter:["class","style"]});mo.observe(document.body,{attributes:true,attributeFilter:["class"]})}
function fit(){CG.dirty=true;SAT=parseFloat(getComputedStyle(LVP).paddingTop)||0;vH=vv?vv.height:innerHeight;vTop=vv?vv.offsetTop:0;stage.style.top=vTop+"px";stage.style.height=vH+"px";hud.style.transform=`translateY(${vTop}px)`;document.body.classList.toggle("kb",!!vv&&innerHeight-vH>140);document.body.style.setProperty("--vb",vTop+vH+"px")}
if(vv){vv.addEventListener("resize",fit);vv.addEventListener("scroll",fit)}addEventListener("resize",fit);fit();
// otočení displeje: iOS hlásí nové rozměry někdy až chvíli po události – rozvržení i plátno se ověří ještě jednou (rs bez změny nic nedělá)
addEventListener("orientationchange",()=>{setTimeout(()=>{fit();rs()},120);setTimeout(()=>{fit();rs()},450)});
addEventListener("scroll",()=>{if(!document.body.classList.contains("kb"))scrollTo(0,0)});
// odlesk skla za myší: nejvýš jednou za snímek a nejdřív všechna měření, pak zápisy (střídání čtení a zápisu nutí prohlížeč přepočítávat layout)
if(!matchMedia("(pointer: coarse)").matches){let pe=null,praf=0;addEventListener("pointermove",e=>{pe=e;if(!praf)praf=requestAnimationFrame(()=>{praf=0;const gs=[...document.querySelectorAll(".glass")],rs=gs.map(g=>g.getBoundingClientRect());
 gs.forEach((g,i)=>{const r=rs[i];if(!r.width||!r.height)return;g.style.setProperty("--mx",((pe.clientX-r.left)/r.width*100).toFixed(1)+"%");g.style.setProperty("--my",((pe.clientY-r.top)/r.height*100).toFixed(1)+"%")})})},{passive:true})}

/* ---------- oceán ---------- */
const cv=$("sea");let cx=cv.getContext("2d"),W=0,H=0; // cx se dočasně přepne jen při kreslení spritů duchů (ghostSpr)
const dk=document.createElement("canvas"),dx=dk.getContext("2d");
// méně pohybu: systémové omezení pohybu (prefers-reduced-motion) nebo vypnuté animace v nastavení hry
const OSRM=matchMedia("(prefers-reduced-motion: reduce)");let RM=false;
function applyMotion(){RM=OSRM.matches||!SET.anim;document.documentElement.classList.toggle("no-anim",!SET.anim)}
applyMotion();try{OSRM.addEventListener("change",applyMotion)}catch(e){}
const MOBILE=matchMedia("(pointer: coarse)").matches;let SBK=MOBILE?0:1,Q=MOBILE?1:2,frameAvg=16;const Q0=Q;
/* plynulá kvalita: QS se k úrovni Q blíží zhruba za 1,5 s. Při ustálené kvalitě (QS === Q) se kreslí přesně jako dřív,
   při změně Q se počty ryb a vloček, paprsky a vzdálená krajina prolnou (žádný skok ani záblesk). qf(l) = viditelnost prvku,
   který potřebuje Q ≥ l (0–1), qlerp(a) = hodnota z tabulky a[0..2] podle QS */
let QS=Q;const qf=l=>QS>=l?1:QS<=l-1?0:QS-l+1,qlerp=a=>{const s=QS<0?0:QS>2?2:QS,i=s>=1?1:0,k=s-i;return k?a[i]+(a[i+1]-a[i])*k:a[i]};
/* jemné vibrace (podle nastavení): Android přes Vibration API; iPhone (Safari 18+) umí jen krátké ťuknutí přes skrytý
   přepínač – použije se jen tehdy, když není otevřená klávesnice (kliknutí nesmí vzít inputu fokus) */
const IOS=/iP(hone|ad|od)/.test(navigator.userAgent)||navigator.platform==="MacIntel"&&navigator.maxTouchPoints>1;
const HAPT=!navigator.vibrate&&IOS?(()=>{const l=document.createElement("label"),i=document.createElement("input");i.type="checkbox";i.setAttribute("switch","");i.tabIndex=-1;l.setAttribute("aria-hidden","true");l.style.cssText="position:fixed;left:-100px;top:0;width:1px;height:1px;opacity:0;overflow:hidden;pointer-events:none";l.appendChild(i);document.body.appendChild(l);return l})():null;
const CANBUZZ=MOBILE&&!!navigator.vibrate||!!HAPT;
function buzz(p){if(!SET.vib||!CANBUZZ)return;try{if(navigator.vibrate){navigator.vibrate(p);return}const a=document.activeElement;if(!(a&&a.tagName==="INPUT"))HAPT.click()}catch(e){}}
// po změně kvality 3 s bez další změny; plátno se přestaví jen při změně rozlišení (mezi Q 0 a 1), ne při každé změně Q
// (přestavění maže plátno, gradienty a vinětu – v okamžiku, kdy je zařízení už tak pomalé, by to byl další záškub)
function coolQ(t){draw.cool=t+3000;rs()}
// gradienty se vytvoří jednou a pak se jen posouvají přes translate (na iPhonu je vytváření gradientů v každém snímku drahé)
let DPR=1,BX=0,BY=0; // DPR plátna; BX/BY = posun při kreslení do vrstvy (lit)
let WG=null,WGK="";const GC=new Map();let GCX=GC;const gcache=(k,f)=>{let g=GCX.get(k);if(!g){g=f();GCX.set(k,g)}return g};
function sbkCtx(c){const d=Object.getOwnPropertyDescriptor(CanvasRenderingContext2D.prototype,"shadowBlur");Object.defineProperty(c,"shadowBlur",{get(){return d.get.call(this)},set(v){d.set.call(this,v*SBK)}})}sbkCtx(cx);
const BUB=document.createElement("canvas");BUB.width=BUB.height=48;{const b=BUB.getContext("2d"),gg=b.createRadialGradient(17,17,0,24,24,24);gg.addColorStop(0,"rgba(255,255,255,.85)");gg.addColorStop(.7,"rgba(255,255,255,.08)");gg.addColorStop(.92,"rgba(255,255,255,.55)");gg.addColorStop(1,"rgba(255,255,255,0)");b.fillStyle=gg;b.fillRect(0,0,48,48)}
let VIG=null;function vignette(){VIG=document.createElement("canvas");VIG.width=Math.ceil(W/2);VIG.height=Math.ceil(H/2);const v=VIG.getContext("2d"),gg=v.createRadialGradient(W/4,H/5,Math.min(W,H)*.17,W/4,H/4,Math.max(W,H)*.4);gg.addColorStop(0,"rgba(0,6,18,0)");gg.addColorStop(1,"rgba(0,6,18,1)");v.fillStyle=gg;v.fillRect(0,0,W,H)}
/* plátno = velký viewport (lvh): změna lišty Safari při posunu ani klávesnice ho nepřestaví; přestaví se jen při skutečné změně
   rozměru nebo měřítka (otočení, okno, DPR, kvalita) – nastavení cv.width maže plátno a stojí čas */
let RSK="";
function rs(){const d=Math.min(devicePixelRatio||1,MOBILE?1.25:2)*(Q<1?.85:1),w=innerWidth,h=lvh(),k=w+"x"+h+"@"+d;if(k===RSK)return;RSK=k;
 GC.clear();WGK="";DPR=d;W=w;H=h;cv.width=W*d;cv.height=H*d;cx.setTransform(d,0,0,d,0,0);dk.width=Math.ceil(W/2);dk.height=Math.ceil(H/2);dx.setTransform(.5,0,0,.5,0,0);vignette()}
addEventListener("resize",rs);rs();
// změna devicePixelRatio (jiný displej, přiblížení prohlížeče) nemusí vyvolat resize: plátno se přestaví i tak
(function dprWatch(){try{const m=matchMedia(`(resolution: ${devicePixelRatio||1}dppx)`);m.addEventListener("change",()=>{rs();dprWatch()},{once:true})}catch(e){}})();
// barva vody podle hloubky: tyrkysová mělčina, modrá, soumrak, půlnoc a černá hlubina (plynulé přechody mezi zónami)
const CS=[[0,[96,214,238]],[40,[64,190,226]],[120,[32,150,200]],[250,[20,114,170]],[500,[13,82,140]],[900,[9,57,106]],[1500,[6,38,78]],[2500,[4,24,54]],[4000,[3,14,34]],[7000,[1,5,14]],[12000,[0,2,6]]];
function col(m){for(let i=1;i<CS.length;i++)if(m<=CS[i][0]){const[a,ca]=CS[i-1],[b,cb]=CS[i],t=(m-a)/(b-a);return ca.map((v,k)=>Math.round(v+(cb[k]-v)*t))}return CS.at(-1)[1]}
const rgb=(c,a=1)=>`rgba(${c[0]},${c[1]},${c[2]},${a})`;
// barva vody podle denní doby (DAY ze src/obloha.js): v noci tmavší mělčina, při východu a západu teplejší tón u hladiny;
// od ~1 800 m beze změny (tam je tma vždy)
function colT(m){const c=col(m),k=DAY.wd*.92*Math.max(0,1-m/1800),w=DAY.warm*.17*Math.max(0,1-m/260);if(k<.004&&w<.004)return c;
 const r=c[0]*(1-.9*k),g=c[1]*(1-.82*k),b=c[2]*(1-.72*k);return[Math.round(r+(255-r)*w),Math.round(g+(176-g)*w),Math.round(b+(150-b)*w)]}
// barva vody od horního po dolní okraj (se zákalem uprostřed): nový gradient jen když se barvy opravdu změní (na místě se nemění vůbec)
function waterG(a,m,b){const k=a+"|"+m+"|"+b+"|"+H;if(k!==WGK){WGK=k;WG=cx.createLinearGradient(0,0,0,H);WG.addColorStop(0,rgb(a));WG.addColorStop(.45,rgb(m));WG.addColorStop(1,rgb(b))}return WG}
const glowP=Array.from({length:55},()=>({x:Math.random(),y:Math.random(),p:Math.random()*6,c:Math.random()<.5?"#8ff7ff":"#a9ffcf"}));
const bub=[],sparks=[];
let depth=0,target=0,lastT=0,kick=0,hurt=0,ease=1000,dyS=170,tiltV=0;
// opakované kopnutí (zrychlený ponor po sérii, streakFx): n pulzů po 130 ms, odměřují se v hlavní smyčce (žádný setInterval)
const KICK={n:0,next:0};
const mkc=(w,h,f)=>{const c=document.createElement("canvas");c.width=w;c.height=h;f(c.getContext("2d"));return c},QF=[.45,.7,1];
/* ---------- mořský sníh: vzdálená vrstva (drobné, pomalé), střední a blízká (velké rozostřené vločky před potápěčem);
   při ponoru se vrstvy posouvají různě rychle (paralaxa z), takže scéna má hloubku ---------- */
const SNOW=[[95,.35,.45,1.05,.5],[60,.75,1,1.9,.55],[18,1.65,2.6,5.4,.3]].map(([n,z,r0,r1,a],li)=>({z,a,li,P:Array.from({length:n},()=>({x:Math.random(),y:Math.random(),r:r0+Math.random()*(r1-r0),w:Math.random()*6,s:.3+Math.random()*.7}))}));
const SOFT=mkc(32,32,b=>{const g=b.createRadialGradient(16,16,0,16,16,16);g.addColorStop(0,"rgba(255,255,255,.85)");g.addColorStop(.45,"rgba(255,255,255,.3)");g.addColorStop(1,"rgba(255,255,255,0)");b.fillStyle=g;b.fillRect(0,0,32,32)});
function snowLayer(L,t,dt,dy,sY,deep){const n=Math.ceil(L.P.length*qlerp(QF)),k=dt/1000*(RM?.5:1),cur=(Math.sin(t/11000)*5+2)*L.z*k/W,dd=dy*L.z/H,sink=k/H,wob=5*L.z,near=L.li===2;
 if(near)cx.globalAlpha=L.a*(1-deep*.85);else{cx.fillStyle=depth<900?`rgba(255,255,255,${L.a*.55})`:`rgba(195,238,255,${L.a*.45})`;cx.beginPath()}
 for(let i=0;i<n;i++){const p=L.P[i];p.y+=dd+(1.5+p.s*3)*sink;p.x+=cur;if(p.y<0){p.y+=1;p.x=Math.random()}else if(p.y>1){p.y-=1;p.x=Math.random()}if(p.x<0)p.x+=1;else if(p.x>1)p.x-=1;
  const x=p.x*W+Math.sin(t/2300+p.w)*wob,y=p.y*H;if(y<sY+4)continue;if(near)cx.drawImage(SOFT,x-p.r,y-p.r,p.r*2,p.r*2);else{cx.moveTo(x+p.r,y);cx.arc(x,y,p.r,0,7)}}
 if(near)cx.globalAlpha=1;else cx.fill()}
/* ---------- kaustiky: světelná síť od zvlněné hladiny. Dlaždice CT×CT (rozdíl dvou nejbližších Voroného vzdáleností = světlé
   čáry), CF snímků periodických v čase; generuje se po jednom snímku za frame, pak se jen vyplňuje vzorkem (createPattern) ---------- */
const CT=128,CF=16,CAU=[],CAUP=[],CX0=cx;let cauN=0;
const CPTS=(()=>{let s=11;const r=()=>((s=(s*16807)%2147483647)/2147483647),p=[];for(let i=0;i<20;i++)p.push([r()*CT,r()*CT,4+r()*6,r()*6.283,r()<.5?1:-1]);return p})();
// jeden snímek se počítá po 16 řádcích v několika po sobě jdoucích snímcích hry (žádný záškub po startu) – na palubě v rámci
// předehřátí (jen ve snímku s rezervou), pod hladinou v každém snímku, dokud nejsou hotové; zvlnění souřadnic
// závisí jen na řádku / sloupci, takže stačí 2 × 128 sinů na snímek
let cauJob=null;
function cauGen(){if(cauN>=CF)return;
 if(!cauJob){const f=cauN,a=f/CF*6.2832,q=6.2832/CT,P=new Float64Array(CPTS.length*2),WX=new Float32Array(CT),WY=new Float32Array(CT);
  CPTS.forEach(([x,y,r,ph,s],i)=>{P[i*2]=((x+Math.cos(a*s+ph)*r)%CT+CT)%CT;P[i*2+1]=((y+Math.sin(a*s*2+ph)*r*.7)%CT+CT)%CT});
  for(let i=0;i<CT;i++){WX[i]=Math.sin(i*q*2+a)*3.2+Math.sin(i*q*3-a)*1.4;WY[i]=Math.sin(i*q*2-a)*3.2+Math.sin(i*q*3+a*2)*1.2}
  cauJob={f,P,WX,WY,y:0,im:new ImageData(CT,CT)}}
 const J=cauJob,D=J.im.data,P=J.P,n=P.length,h=CT/2,y1=Math.min(CT,J.y+16);
 for(let y=J.y;y<y1;y++){const wx=J.WX[y];for(let x0=0;x0<CT;x0++){const x=x0+wx,yw=y+J.WY[x0];let d1=1e9,d2=1e9;
  for(let i=0;i<n;i+=2){let dx=x-P[i],dy=yw-P[i+1];if(dx<0)dx=-dx;if(dy<0)dy=-dy;dx%=CT;dy%=CT;if(dx>h)dx=CT-dx;if(dy>h)dy=CT-dy;const d=dx*dx+dy*dy;if(d<d1){d2=d1;d1=d}else if(d<d2)d2=d}
  const v=Math.max(0,1-(Math.sqrt(d2)-Math.sqrt(d1))/2.6),o=(y*CT+x0)*4;D[o]=D[o+1]=D[o+2]=255;D[o+3]=Math.min(255,v*v*270)|0}}
 J.y=y1;if(y1<CT)return;
 const c=document.createElement("canvas");c.width=c.height=CT;c.getContext("2d").putImageData(J.im,0,0);CAU[J.f]=c;cauN++;cauJob=null}
const cauPat=f=>CAUP[f]||(CAUP[f]=CX0.createPattern(CAU[f],"repeat"));
// vyplní obdélník (ve světových souřadnicích) animovanou sítí kotvenou k hladině oy; sq = svislé stlačení (pohled na hladinu zespodu)
function causticFill(c,x,y,w,h,al,t,oy,sq){const q2=qf(2);al*=DAY.cau;if(cauN<CF||al<.01||w<1||h<1)return;const ft=(RM?2:t/105)%CF,f0=ft|0,f1=(f0+1)%CF,k=ft-f0,sc=1.3,sy=sc*(sq||1),ox=(t*.004)%(CT*sc);
 c.save();c.translate(-ox,oy);c.scale(sc,sy);const X=(x+ox)/sc,Y=(y-oy)/sy,Wd=w/sc,Hd=h/sy;c.globalAlpha=al*(1-k);c.fillStyle=cauPat(f0);c.fillRect(X,Y,Wd,Hd);
 if(k>.03){c.globalAlpha=al*k;c.fillStyle=cauPat(f1);c.fillRect(X,Y,Wd,Hd)}c.restore();
 if(q2>0&&!sq){const g=(f0+7)%CF,s2=2.1;c.save();c.translate(ox*.6,oy);c.scale(-s2,s2);c.globalAlpha=al*.4*q2;c.fillStyle=cauPat(g);c.fillRect(-(x+w+ox*.6)/s2,(y-oy)/s2,w/s2,h/s2);c.restore()}}
/* ---------- sluneční paprsky: měkký předkreslený sprite, pomalu se vlní a s hloubkou slábnou (sahají ~450 m pod hladinu) ---------- */
const RAY=mkc(64,256,b=>{const g=b.createLinearGradient(0,0,0,256);g.addColorStop(0,"rgba(255,255,255,1)");g.addColorStop(.3,"rgba(255,255,255,.55)");g.addColorStop(1,"rgba(255,255,255,0)");b.fillStyle=g;b.fillRect(0,0,64,256);
 b.globalCompositeOperation="destination-in";const h=b.createLinearGradient(0,0,64,0);h.addColorStop(0,"rgba(0,0,0,0)");h.addColorStop(.3,"rgba(0,0,0,.65)");h.addColorStop(.5,"rgba(0,0,0,1)");h.addColorStop(.7,"rgba(0,0,0,.65)");h.addColorStop(1,"rgba(0,0,0,0)");b.fillStyle=h;b.fillRect(0,0,64,256)});
// při změně kvality se sada paprsků (jiný počet = jiné rozmístění) prolne s novou; fa = viditelnost (na palubě podle kvality)
const rayN=q=>q>=2?9:q>=1?5:3;
function godRays(t,sY,fa=1){const a=Math.pow(Math.max(0,1-depth/450),1.5)*.21*DAY.ray*fa,len=H*.85;if(a<.004||sY+len<0)return;const RY=skySprites().ray;cx.save();cx.globalCompositeOperation="lighter";
 const lo=Math.floor(QS),k=QS-lo;if(k<.01)rayFan(t,sY,a,RY,len,rayN(lo));else{rayFan(t,sY,a*(1-k),RY,len,rayN(lo));rayFan(t,sY,a*k,RY,len,rayN(lo+1))}cx.restore()}
function rayFan(t,sY,a,RY,len,n){
 for(let i=0;i<n;i++){const u=(i+.5)/n,x=W*(u*1.25-.12)+Math.sin(t/6100+i*2.3)*26,w=24+((i*53)%58),ang=.2+Math.sin(t/5200+i*1.9)*.045+(u-.5)*.1;
  cx.globalAlpha=a*(.5+.5*Math.sin(t/1900+i*2.1))*(.55+.45*((i*7)%3)/2);cx.translate(x,sY);cx.rotate(ang);cx.drawImage(RY,-w/2,0,w,len);cx.setTransform(DPR,0,0,DPR,0,0)}}
/* ---------- vrstva „lit“: objekt se nakreslí do vlastní vrstvy, přes jeho pixely (source-atop) se přidá světlo prostředí
   (pohlcení barev vodou, kaustiky v mělčině, tma a světlo čelovky v hlubině) a pak jedním drawImage na plátno ---------- */
const LYC=document.createElement("canvas"),ly=LYC.getContext("2d");
// litTo vykreslí vrstvu do plátna C (vrací její velikost v px); lit ji hned nakreslí na plátno
function litTo(C,x0,y0,w,h,fn,ov){const l=C.getContext("2d"),pw=Math.ceil(w*DPR)+2,ph=Math.ceil(h*DPR)+2;if(C.width<pw+4||C.height<ph+4){C.width=Math.max(C.width,pw+4);C.height=Math.max(C.height,ph+4)}
 l.setTransform(1,0,0,1,0,0);l.globalCompositeOperation="source-over";l.globalAlpha=1;l.clearRect(0,0,pw+4,ph+4);
 const c0=cx,bx=BX,by=BY;cx=l;BX=-x0;BY=-y0;l.setTransform(DPR,0,0,DPR,-x0*DPR,-y0*DPR);
 try{fn()}finally{cx=c0;BX=bx;BY=by}
 l.save();l.globalCompositeOperation="source-atop";ov(l);l.restore();return[pw,ph]}
function lit(x0,y0,w,h,fn,ov){const ga=cx.globalAlpha,[pw,ph]=litTo(LYC,x0,y0,w,h,fn,ov);cx.globalAlpha=ga;cx.drawImage(LYC,0,0,pw,ph,x0,y0,pw/DPR,ph/DPR)}

/* ---------- krajina podle hloubky (kreslí se za živočichy): korálový útes, šelf s vrakem, hydrotermální průduchy,
   vrak zaoceánské lodi, propastná pláň a hadalský příkop. Statické části jsou předkreslené sprity, v každém snímku
   se jen posouvají; zdi příkopu jsou jeden polygon na stranu. ---------- */
let SCN=null;const SCNK={k:""};
const srand=s=>()=>((s=(s*16807)%2147483647)/2147483647);
function sceneSprites(){const k=W+"x"+H+"|"+DPR;if(SCNK.k===k)return SCN;SCNK.k=k;const mp=H/900,SS=Math.min(2,DPR),P2=Math.PI*2;let rnd=srand(7),seed=7;
 // sprite v rozlišení plátna (ostrý i na Retině); _w/_h = velikost v CSS px. Kreslí se až při prvním použití (na úvodu se tak
 // nestaví krajina hlubin), každý s vlastní řadou náhodných čísel, takže nezáleží na pořadí
 const mk=(w,h,f)=>{const sd=seed+=11;let c=null;return()=>{if(c)return c;rnd=srand(sd);c=document.createElement("canvas");c.width=Math.ceil(w*SS);c.height=Math.ceil(h*SS);const b=c.getContext("2d");b.scale(SS,SS);f(b,w,h);c._w=w;c._h=h;return c}};
 // přechod do tmy dole a pohlcení barev s hloubkou (přes všechno nakreslené)
 const absorb=(b,w,h,c0,c1)=>{b.globalCompositeOperation="source-atop";const g=b.createLinearGradient(0,0,0,h);g.addColorStop(0,c0);g.addColorStop(1,c1);b.fillStyle=g;b.fillRect(0,0,w,h);b.globalCompositeOperation="source-over"};
 const speckle=(b,w,h,n,lt,dk)=>{for(let i=0;i<n;i++){const x=rnd()*w,y=rnd()*h,r=.8+rnd()*4.5;b.fillStyle=rnd()<.5?`rgba(${lt},${.04+rnd()*.08})`:`rgba(${dk},${.08+rnd()*.16})`;b.beginPath();b.ellipse(x,y,r*1.6,r,rnd()*3,0,P2);b.fill()}};
 /* útes vlevo: 20–270 m – skála s texturou, písčité římsy, větvičnaté, mozkové a stolové korály, gorgonie, houby, sasanky, měkké korály */
 const RW=Math.min(270,W*.46),RH=250*mp;
 const reef=mk(RW,RH,(b,w,h)=>{const ed=i=>Math.max(6,Math.min(w-4,w*(.28+.5*Math.sin(Math.PI*i/24)+(Math.sin(i*.55)*.18+Math.sin(i*1.7)*.06)*(.4+i/40))));
  const rock=()=>{b.beginPath();b.moveTo(0,h*.015);b.quadraticCurveTo(ed(0)*.5,-h*.012,ed(0),h*.01);for(let i=1;i<=24;i++)b.quadraticCurveTo(ed(i-.5)+3,h*(i-.5)/24,ed(i),h*i/24);b.lineTo(0,h);b.closePath()};
  const g=b.createLinearGradient(0,0,w,h*.3);g.addColorStop(0,"#0b2c42");g.addColorStop(.65,"#185570");g.addColorStop(1,"#226a82");b.fillStyle=g;rock();b.fill();
  b.save();rock();b.clip();speckle(b,w,h,240,"150,200,205","0,14,26");b.strokeStyle="rgba(0,12,22,.4)";b.lineWidth=1.2;for(let i=0;i<16;i++){const x=rnd()*w*.6,y=rnd()*h;b.beginPath();b.moveTo(x,y);b.bezierCurveTo(x+8,y+6,x+3,y+14,x+11,y+22);b.stroke()}
   const lg=b.createLinearGradient(w*.9,0,0,0);lg.addColorStop(0,"rgba(170,235,250,.18)");lg.addColorStop(1,"rgba(0,10,20,.25)");b.fillStyle=lg;b.fillRect(0,0,w,h);b.restore();
  b.fillStyle="rgba(222,206,160,.6)";for(const i of[4,9,14,19]){b.beginPath();b.ellipse(ed(i)-14,h*i/24+2.5,17,3.2,-.08,0,P2);b.fill()}
  b.fillStyle="rgba(214,198,150,.75)";b.beginPath();b.moveTo(0,h);b.quadraticCurveTo(w*.35,h-16,w,h);b.fill();
  const br=(x,y,a,l,d)=>{const x2=x+Math.cos(a)*l,y2=y+Math.sin(a)*l;b.moveTo(x,y);b.lineTo(x2,y2);if(d>0){br(x2,y2,a-.4-rnd()*.25,l*.74,d-1);br(x2,y2,a+.36+rnd()*.25,l*.72,d-1)}};
  b.lineCap="round";
  for(let i=1;i<24;i++){const yy=h*i/24,ex=ed(i)-5,kind=i%7,s=.85+rnd()*.4;
   if(kind===0){b.beginPath();br(ex,yy,-Math.PI/2-.25,9*s,3);b.strokeStyle="#b8704e";b.lineWidth=3;b.stroke();b.strokeStyle="#f2a77a";b.lineWidth=1.5;b.stroke()}
   else if(kind===1){const r=8*s,bg=b.createRadialGradient(ex-r*.4,yy-r*.8,1,ex,yy-r*.2,r*1.3);bg.addColorStop(0,"#efe0a6");bg.addColorStop(1,"#8f7440");b.fillStyle=bg;b.beginPath();b.ellipse(ex,yy,r*1.15,r*.85,0,Math.PI,0);b.closePath();b.fill();
    b.save();b.clip();b.strokeStyle="rgba(95,70,30,.55)";b.lineWidth=.7;b.beginPath();for(let j=-4;j<=0;j++){b.moveTo(ex-r*1.2,yy+j*2.1);for(let x=-r*1.2;x<=r*1.2;x+=1.6)b.lineTo(ex+x,yy+j*2.1+Math.sin(x*.8+j*1.7)*1.1)}b.stroke();b.restore()}
   else if(kind===2){b.strokeStyle="rgba(205,85,175,.85)";b.lineWidth=1;b.beginPath();for(let j=0;j<11;j++){const a=-Math.PI/2+(j-5)*.15;b.moveTo(ex,yy);b.quadraticCurveTo(ex+Math.cos(a)*11,yy+Math.sin(a)*11-2,ex+Math.cos(a)*21*s,yy+Math.sin(a)*21*s)}
    for(let q=1;q<5;q++){const R=q*4.6*s,a0=-Math.PI/2-.78;b.moveTo(ex+Math.cos(a0)*R,yy+Math.sin(a0)*R);b.arc(ex,yy,R,a0,-Math.PI/2+.78)}b.stroke();b.strokeStyle="#6b2048";b.lineWidth=1.6;b.beginPath();b.moveTo(ex,yy+2);b.lineTo(ex,yy-4);b.stroke()}
   else if(kind===3){for(let j=0;j<3;j++){const tx=ex-5+j*4.5,th=(7+j*3+rnd()*3)*s,tg=b.createLinearGradient(tx-2,0,tx+2,0);tg.addColorStop(0,"#4c2468");tg.addColorStop(.5,"#a265c8");tg.addColorStop(1,"#3d1c55");b.fillStyle=tg;b.beginPath();b.roundRect(tx-2,yy-th,4,th,1.6);b.fill();b.fillStyle="#1d0b2a";b.beginPath();b.ellipse(tx,yy-th+.8,1.5,.8,0,0,P2);b.fill()}}
   else if(kind===4){b.fillStyle="#9c8a66";b.fillRect(ex-1,yy-8*s,2.2,8*s);const pg=b.createLinearGradient(0,yy-12*s,0,yy-7*s);pg.addColorStop(0,"#d9e6b0");pg.addColorStop(1,"#6f8a58");b.fillStyle=pg;b.beginPath();b.ellipse(ex+2,yy-9*s,13*s,2.6,-.05,0,P2);b.fill();b.fillStyle="rgba(255,255,230,.5)";for(let j=0;j<7;j++){b.beginPath();b.arc(ex-8*s+j*3*s,yy-10.4*s,.6,0,P2);b.fill()}}
   else if(kind===5){b.fillStyle="#7a3354";b.beginPath();b.roundRect(ex-3,yy-5,6,5,2);b.fill();b.strokeStyle="rgba(140,225,170,.9)";b.lineWidth=1.3;b.beginPath();const tips=[];for(let j=0;j<14;j++){const a=-Math.PI/2+(j-6.5)*.21,x2=ex+Math.cos(a+.3)*10*s,y2=yy-5+Math.sin(a+.3)*10*s;b.moveTo(ex,yy-5);b.quadraticCurveTo(ex+Math.cos(a)*6,yy-5+Math.sin(a)*6,x2,y2);tips.push(x2,y2)}b.stroke();
    b.fillStyle="#f6c9ea";for(let j=0;j<tips.length;j+=2){b.beginPath();b.arc(tips[j],tips[j+1],.9,0,P2);b.fill()}}
   else{for(let j=0;j<5;j++){b.fillStyle=j%2?"rgba(245,150,195,.9)":"rgba(220,120,180,.9)";b.beginPath();b.ellipse(ex-4+j*2.5,yy-4-(j%2)*4,3.2*s,4.5*s,(j-2)*.3,0,P2);b.fill()}b.fillStyle="rgba(255,240,250,.7)";for(let j=0;j<10;j++){b.beginPath();b.arc(ex-5+rnd()*12,yy-9+rnd()*8,.55,0,P2);b.fill()}}}
  absorb(b,w,h,"rgba(40,120,160,0)","rgba(8,45,75,.55)");
  // spodek útesu se ztrácí v modré dálce (žádná ostrá hrana)
  b.globalCompositeOperation="destination-out";const fo=b.createLinearGradient(0,h*.8,0,h);fo.addColorStop(0,"rgba(0,0,0,0)");fo.addColorStop(1,"rgba(0,0,0,.92)");b.fillStyle=fo;b.fillRect(0,h*.8,w,h*.2);b.globalCompositeOperation="source-over"});
 // šelf s vrakem malé lodi vpravo: 240–420 m (písek, kameny, houby, vrak porostlý organismy)
 const SW=Math.min(330,W*.52),SH=180*mp;
 const shelf=mk(SW,SH,(b,w,h)=>{const top=h*.28,sg=b.createLinearGradient(0,top,0,h);sg.addColorStop(0,"#2d5a6a");sg.addColorStop(.25,"#173f55");sg.addColorStop(1,"#0b2436");b.fillStyle=sg;b.beginPath();b.moveTo(w,top-6);for(let i=0;i<=16;i++){const xx=w-w*i/16,yy=top+Math.sin(i*1.3)*3+(i>12?(i-12)*h*.05:0);b.lineTo(xx,yy)}b.lineTo(w*.02,h);b.lineTo(w,h);b.closePath();b.fill();
  b.save();b.clip();speckle(b,w,h,120,"200,210,190","0,16,26");b.restore();b.fillStyle="rgba(170,180,160,.4)";b.fillRect(w*.2,top-2,w*.8,3);
  b.fillStyle="#1d3341";for(const[x,r]of[[.12,7],[.3,4],[.86,6],[.95,9]]){b.beginPath();b.ellipse(w*x,top+1,r*1.5,r,0,Math.PI,0);b.fill()}
  for(const x of[.22,.9]){b.fillStyle="#7c6a3c";b.beginPath();b.moveTo(w*x-5,top+1);b.quadraticCurveTo(w*x-7,top-14,w*x-3,top-16);b.lineTo(w*x+3,top-16);b.quadraticCurveTo(w*x+7,top-14,w*x+5,top+1);b.fill();b.fillStyle="#2c2414";b.beginPath();b.ellipse(w*x,top-15.5,3,1,0,0,P2);b.fill()}
  b.save();b.translate(w*.6,top-8);b.rotate(-.16);const hg=b.createLinearGradient(0,-18,0,2);hg.addColorStop(0,"#53707c");hg.addColorStop(1,"#22343e");b.fillStyle=hg;b.beginPath();b.moveTo(-w*.28,0);b.lineTo(w*.26,0);b.quadraticCurveTo(w*.33,-2,w*.35,-14);b.lineTo(w*.2,-18);b.lineTo(-w*.24,-16);b.quadraticCurveTo(-w*.3,-10,-w*.28,0);b.fill();
  b.fillStyle="#3c5664";b.fillRect(-w*.1,-28,w*.16,12);b.fillStyle="rgba(0,10,20,.7)";b.fillRect(-w*.08,-26,w*.03,4);b.fillRect(-w*.03,-26,w*.03,4);b.strokeStyle="#3c5664";b.lineWidth=3;b.beginPath();b.moveTo(w*.12,-18);b.lineTo(w*.17,-52);b.lineTo(w*.22,-46);b.stroke();
  b.fillStyle="rgba(0,10,20,.7)";for(let j=0;j<5;j++){b.beginPath();b.arc(-w*.18+j*w*.08,-9,2.2,0,P2);b.fill()}
  b.strokeStyle="rgba(150,110,70,.6)";b.lineWidth=1;b.beginPath();b.moveTo(-w*.28,-2);b.lineTo(w*.26,-2);b.stroke();b.fillStyle="rgba(150,90,50,.45)";for(let j=0;j<14;j++){const xx=-w*.25+j*w*.04;b.beginPath();b.moveTo(xx,-14);b.lineTo(xx+1,-8-(j%3)*2);b.lineTo(xx+2,-14);b.fill()}
  b.fillStyle="rgba(130,180,130,.55)";for(let j=0;j<9;j++){b.beginPath();b.ellipse(-w*.25+j*w*.065,-16+Math.sin(j)*2,3,1.6,0,0,P2);b.fill()}b.fillStyle="rgba(230,170,200,.6)";for(let j=0;j<6;j++){b.beginPath();b.arc(-w*.2+j*w*.09,-17.5,1.3,0,P2);b.fill()}b.restore();
  absorb(b,w,h,"rgba(10,50,80,.25)","rgba(4,22,40,.5)")});
 // stěna podmořské hory vpravo: 620–1150 m (soumrak) – římsy, houby, mořští bičíci, lilijice
 const WW=Math.min(190,W*.33),WH=530*mp;
 const wall=mk(WW,WH,(b,w,h)=>{const ed=i=>w*(.38+.22*Math.sin(i*.7)+.1*Math.sin(i*2.3)),n=30;const sh=()=>{b.beginPath();b.moveTo(w,0);for(let i=0;i<=n;i++)b.lineTo(w-ed(i),h*i/n);b.lineTo(w,h);b.closePath()};
  const g=b.createLinearGradient(0,0,w,0);g.addColorStop(0,"#163a4e");g.addColorStop(1,"#0a2030");b.fillStyle=g;sh();b.fill();b.save();sh();b.clip();speckle(b,w,h,200,"140,180,190","0,10,18");b.restore();
  b.strokeStyle="rgba(120,170,185,.3)";b.lineWidth=1.2;b.beginPath();for(let i=1;i<n;i++)if(ed(i)>ed(i-1)+4){b.moveTo(w-ed(i-1),h*(i-1)/n);b.lineTo(w-ed(i),h*i/n)}b.stroke();
  for(let i=2;i<n-1;i+=2){const x=w-ed(i)+3,y=h*i/n,k=(i/2)%4;
   if(k===0){b.fillStyle="#a8862c";b.beginPath();b.moveTo(x-4,y);b.quadraticCurveTo(x-6,y-12,x-3,y-14);b.lineTo(x+3,y-14);b.quadraticCurveTo(x+6,y-12,x+4,y);b.fill();b.fillStyle="#2a1f08";b.beginPath();b.ellipse(x,y-13.6,2.8,.9,0,0,P2);b.fill()}
   else if(k===1){b.strokeStyle="#c0473a";b.lineWidth=1;b.beginPath();for(let j=0;j<3;j++){b.moveTo(x+j*2,y);b.quadraticCurveTo(x-6+j*3,y-14,x-10+j*4,y-26)}b.stroke()}
   else if(k===2){b.strokeStyle="rgba(240,220,150,.85)";b.lineWidth=.9;b.beginPath();for(let j=0;j<8;j++){const a=-Math.PI/2+(j-3.5)*.32;b.moveTo(x,y-3);b.quadraticCurveTo(x+Math.cos(a)*6,y-3+Math.sin(a)*6-2,x+Math.cos(a)*11,y-3+Math.sin(a)*11)}b.moveTo(x,y);b.lineTo(x,y-3);b.stroke()}
   else{b.fillStyle="rgba(230,120,60,.85)";for(let j=0;j<4;j++){b.beginPath();b.ellipse(x-3+j*2.2,y-3-(j%2)*3,2.2,3.4,(j-1.5)*.35,0,P2);b.fill()}}}
  absorb(b,w,h,"rgba(10,40,70,.2)","rgba(2,10,22,.55)")});
 // římsa vlevo: 1650–2120 m (půlnoc) – studenovodní korály (bílé větvení), skleněné houby, hvězdice s dlouhými rameny
 const LDW=Math.min(210,W*.36),LDH=470*mp;
 const ledge=mk(LDW,LDH,(b,w,h)=>{const ed=i=>w*(.32+.3*Math.sin(i*.45+1)+.1*Math.sin(i*1.9)),n=26;const sh=()=>{b.beginPath();b.moveTo(0,0);for(let i=0;i<=n;i++)b.lineTo(ed(i),h*i/n);b.lineTo(0,h);b.closePath()};
  b.fillStyle="#0d1b26";sh();b.fill();b.save();sh();b.clip();speckle(b,w,h,160,"120,150,170","0,6,12");b.restore();
  const br=(x,y,a,l,d)=>{const x2=x+Math.cos(a)*l,y2=y+Math.sin(a)*l;b.moveTo(x,y);b.lineTo(x2,y2);if(d>0){br(x2,y2,a-.5-rnd()*.2,l*.78,d-1);br(x2,y2,a+.45+rnd()*.2,l*.75,d-1)}};
  b.lineCap="round";for(let i=2;i<n-1;i++){const x=ed(i)-4,y=h*i/n,k=i%3;
   if(k===0){b.beginPath();br(x,y,-Math.PI/2+.15,8,3);b.strokeStyle="rgba(235,230,215,.85)";b.lineWidth=1.6;b.stroke();b.strokeStyle="rgba(255,200,190,.5)";b.lineWidth=.6;b.stroke()}
   else if(k===1){b.fillStyle="rgba(220,240,245,.35)";b.strokeStyle="rgba(230,250,255,.55)";b.lineWidth=.6;b.beginPath();b.moveTo(x-3,y);b.quadraticCurveTo(x-7,y-12,x-6,y-20);b.lineTo(x+6,y-20);b.quadraticCurveTo(x+7,y-12,x+3,y);b.closePath();b.fill();b.stroke();b.beginPath();for(let j=1;j<5;j++){b.moveTo(x-5,y-j*4);b.lineTo(x+5,y-j*4)}b.stroke()}
   else{b.strokeStyle="rgba(240,120,70,.85)";b.lineWidth=1;b.beginPath();for(let j=0;j<9;j++){const a=-Math.PI/2+(j-4)*.34;b.moveTo(x,y-2);b.quadraticCurveTo(x+Math.cos(a)*7,y-2+Math.sin(a)*7-3,x+Math.cos(a)*13,y-2+Math.sin(a)*13-4)}b.stroke();b.fillStyle="#d86a3e";b.beginPath();b.arc(x,y-2,2,0,P2);b.fill()}}
  absorb(b,w,h,"rgba(0,10,20,.1)","rgba(0,4,10,.5)")});
 // hydrotermální průduchy vlevo: 2 450–2 650 m
 const VW=Math.min(230,W*.42),VH=200*mp;
 const vents=mk(VW,VH,(b,w,h)=>{const vg=b.createLinearGradient(0,h*.35,0,h);vg.addColorStop(0,"#262830");vg.addColorStop(1,"#121318");b.fillStyle=vg;b.beginPath();b.moveTo(0,h*.35);b.quadraticCurveTo(w*.5,h*.38,w*.9,h*.7);b.lineTo(w,h);b.lineTo(0,h);b.closePath();b.fill();
  for(const[cxp,ch,cw]of[[.22,.34,10],[.42,.24,8],[.6,.17,7]]){const bx=w*cxp,by=h*(.38+cxp*.42),cg=b.createLinearGradient(bx-cw,0,bx+cw,0);cg.addColorStop(0,"#1b1a1c");cg.addColorStop(.45,"#4a3a32");cg.addColorStop(1,"#141315");b.fillStyle=cg;b.beginPath();b.moveTo(bx-cw,by);b.lineTo(bx-cw*.45,by-h*ch);b.lineTo(bx+cw*.45,by-h*ch);b.lineTo(bx+cw,by);b.fill();
   b.fillStyle="rgba(220,130,60,.55)";b.fillRect(bx-cw*.45,by-h*ch,cw*.9,2);b.fillStyle="rgba(230,210,120,.35)";for(let j=0;j<5;j++){b.beginPath();b.arc(bx-cw*.6+j*cw*.3,by-h*ch*(.2+j*.13),1.4,0,P2);b.fill()}
   for(let j=0;j<6;j++){const tx=bx-cw-8+j*6+(j>2?cw*2:0),tl=8+((j*7)%9);b.strokeStyle="rgba(235,235,225,.85)";b.lineWidth=2;b.beginPath();b.moveTo(tx,by);b.lineTo(tx+Math.sin(j)*2,by-tl);b.stroke();b.fillStyle="#e0303a";b.beginPath();b.ellipse(tx+Math.sin(j)*2,by-tl-2,2.2,3.2,0,0,P2);b.fill()}}});
 // vrak zaoceánské lodi vpravo: 3 740–3 860 m (příď zabořená do sedimentu)
 const LW=Math.min(380,W*.6),LH=150*mp;
 const liner=mk(LW,LH,(b,w,h)=>{const top=h*.62;b.fillStyle="rgba(30,30,34,.96)";b.beginPath();b.moveTo(0,top+10);b.quadraticCurveTo(w*.5,top-6,w,top);b.lineTo(w,h);b.lineTo(0,h);b.closePath();b.fill();
  b.save();b.translate(w*.12,top+4);b.rotate(-.05);b.fillStyle="rgba(46,42,40,.97)";b.beginPath();b.moveTo(0,0);b.lineTo(w*.08,-h*.38);b.lineTo(w*.9,-h*.42);b.lineTo(w*.92,-h*.05);b.lineTo(w*.9,6);b.closePath();b.fill();
  b.fillStyle="rgba(120,60,40,.55)";b.fillRect(w*.1,-h*.12,w*.8,h*.05);
  b.fillStyle="rgba(10,10,12,.8)";for(let j=0;j<16;j++){b.beginPath();b.arc(w*.16+j*w*.045,-h*.24,1.8,0,P2);b.fill()}
  b.fillStyle="rgba(46,42,40,.97)";b.fillRect(w*.35,-h*.56,w*.2,h*.15);b.strokeStyle="rgba(150,90,50,.5)";b.lineWidth=1;b.beginPath();b.moveTo(w*.08,-h*.38);b.lineTo(w*.04,-h*.66);b.stroke();
  b.fillStyle="rgba(170,90,50,.45)";for(let j=0;j<22;j++){const xx=w*(.1+((j*37)%80)/100),yy=-h*(.05+((j*13)%30)/100);b.beginPath();b.moveTo(xx,yy);b.lineTo(xx+1.5,yy+6+(j%4)*2);b.lineTo(xx+3,yy);b.fill()}b.restore()});
 // vzdálené hřbety podmořských hor (vrstva s paralaxou): tmavé siluety, které se ztrácejí v oparu
 const ridge=(w,h,side,seed)=>mk(w,h,(b)=>{const r=srand(seed);b.beginPath();b.moveTo(side?w:0,h);let x=side?w:0;for(let i=0;i<=20;i++){const y=h-h*i/20,ww=w*(.2+.6*Math.sin(Math.PI*i/20)+.12*(r()-.5));b.lineTo(side?w-ww:ww,y)}b.lineTo(side?w:0,0);b.closePath();
  const g=b.createLinearGradient(0,0,0,h);g.addColorStop(0,"rgba(0,8,20,0)");g.addColorStop(.3,"rgba(0,8,20,.8)");g.addColorStop(.75,"rgba(0,8,20,.8)");g.addColorStop(1,"rgba(0,8,20,0)");b.fillStyle=g;b.fill()});
 const far1=ridge(W*.5,520*mp,1,3),far2=ridge(W*.45,620*mp,0,5);
 SCN={RW,SW,VW,LW};for(const[n,g]of Object.entries({reef,shelf,wall,ledge,vents,liner,far1,far2}))Object.defineProperty(SCN,n,{get:g});return SCN}
// vzdálená krajina: hřbety v 300–820 m (vpravo) a 1 250–1 870 m (vlevo), pohyb s paralaxou 0,45
function farScenery(t,yFar,sY,fa=1){fa*=qf(1);if(fa<=0)return;const a=Math.max(0,1-depth/2600)*.35*fa;if(a<.01)return;const S2=sceneSprites();cx.globalAlpha=a;
 for(const[sp,d,x]of[[S2.far1,300,W-S2.far1._w],[S2.far2,1250,0]]){const y=yFar(d);if(y>H||y+sp._h<Math.max(0,sY+20))continue;cx.drawImage(sp,x,y,sp._w,sp._h)}cx.globalAlpha=1}
// zdi příkopu: deterministický profil (součet sinů), šířka mezery se s hloubkou zužuje
const TOP_PLAIN=5980,trenchGap=d=>W*Math.max(.34,.62-(d-6000)/5000*.28);
const wallNoise=(d,s)=>Math.sin(d/90+s*3)*14+Math.sin(d/230+s)*22+Math.sin(d/37+s*7)*5;
let WG2=null,WG2K="";
let toldWreck=false;
function scenery(t,yOf,sY){const mp=H/900,vis=(a,b)=>yOf(b)>-40&&yOf(a)<H+40,S2=sceneSprites(),dI=(s,x,y)=>cx.drawImage(s,x,y,s._w,s._h);
 const under=y=>y>sY+6; // nic se nekreslí nad hladinou
 // korálový útes s chaluhami; v mělčině po něm běhají kaustiky (vrstva lit, slábnou s hloubkou)
 const diving=S.m==="dive"||S.m==="roll"; // u lodi (úvod, konec) se útes nekreslí – za kartou by rušil čitelnost textu
 if(diving&&vis(20,270)){const y0=yOf(20),R=S2.reef,ca=Q>=1?.42:0;if(under(y0+R._h)){if(ca)lit(0,y0,R._w,R._h,()=>dI(R,0,y0),c=>{const q2=qf(2),n=q2>0?5:3;for(let i=0;i<n;i++)causticFill(c,0,y0+R._h*i*.12,R._w,R._h*.12+.5,ca*Math.pow(.62,i)*(i>2?q2:1),t,sY)});else dI(R,0,y0)}
  cx.lineCap="round";for(const[w,c]of[[4,"rgba(40,110,60,.6)"],[1.6,"rgba(120,190,100,.55)"]]){cx.strokeStyle=c;cx.lineWidth=w;cx.beginPath();for(let i=0;i<6;i++){const by=yOf(110+i*26),bx=S2.RW*(.52+.13*Math.sin(i*2.1)),hgt=58+i*10;if(by<sY+hgt)continue;cx.moveTo(bx,by);
   const sw=Math.sin(t/1300+i*1.3)*10,sw2=Math.sin(t/1700+i)*6;cx.bezierCurveTo(bx+sw*.4,by-hgt*.35,bx-sw+sw2,by-hgt*.65,bx+sw,by-hgt)}cx.stroke()}
  cx.fillStyle="rgba(90,160,80,.5)";cx.beginPath();for(let i=0;i<6;i++){const by=yOf(110+i*26),bx=S2.RW*(.52+.13*Math.sin(i*2.1)),hgt=58+i*10;if(by<sY+hgt)continue;for(let j=1;j<5;j++){const u=j/5,sw=Math.sin(t/1300+i*1.3+u)*10*u,x=bx+sw,y=by-hgt*u;cx.moveTo(x,y);cx.ellipse(x+(j%2?4:-4),y,4.5,1.6,j%2?-.5:.5,0,7)}}cx.fill()}
 // šelf a vrak malé lodi
 if(diving&&vis(240,420))dI(S2.shelf,W-S2.SW,yOf(240));
 // stěna podmořské hory a římsa se studenovodními korály
 if(vis(620,1150))dI(S2.wall,W-S2.wall._w,yOf(620));
 if(vis(1650,2120))dI(S2.ledge,0,yOf(1650));
 // hydrotermální průduchy a černý kouř
 if(vis(2450,2650)){const y0=yOf(2450),vh=S2.vents._h;dI(S2.vents,0,y0);cx.fillStyle="rgba(20,20,24,.35)";cx.beginPath();
  for(const[cxp,ch]of[[.22,.34],[.42,.24],[.6,.17]]){const bx=S2.VW*cxp,by=y0+vh*(.38+cxp*.42)-vh*ch;for(let j=0;j<6;j++){const k=((t/2600+j/6+cxp)%1),r=4+k*16,yy=by-k*vh*.55,xx=bx+Math.sin(t/900+j*2)*k*12+k*8;cx.moveTo(xx+r,yy);cx.arc(xx,yy,r,0,7)}}cx.fill()}
 // vrak zaoceánské lodi
 if(vis(3740,3860)){const y0=yOf(3740);dI(S2.liner,W-S2.LW,y0);
  if(!toldWreck&&S.m==="dive"&&depth>3700&&depth<3900&&target>depth){toldWreck=true;toast(tt("toast.titanic",{d:fmt(3800)}))}}
 if(depth<3000)toldWreck=false;
 // propastná pláň a hadalský příkop
 const yp=yOf(TOP_PLAIN);if(yp<H+40){if(WG2K!==W+"x"+H){WG2K=W+"x"+H;WG2=cx.createLinearGradient(0,0,W*.5,0);WG2.addColorStop(0,"#0c141c");WG2.addColorStop(1,"#2a3d4b")}
  const step=14,yS=Math.max(yp,-20),dAt=y=>depth+(y-yOf(depth))/mp;
  for(const side of[0,1]){cx.save();if(side){cx.translate(W,0);cx.scale(-1,1)}cx.fillStyle=WG2;cx.beginPath();cx.moveTo(-2,H+2);
   // rovná pláň s nerovnostmi až k okraji příkopu (jen když je vidět), pak dolů po stěně
   const ed=d=>W*.5-trenchGap(Math.max(d,6000))/2+wallNoise(d,side),xe=ed(6000);if(yp>-50){cx.lineTo(-2,yp);for(let x=0;x<xe;x+=24)cx.lineTo(x,yp+Math.sin(x/31+side*5)*2.5)}else cx.lineTo(-2,-20);
   for(let y=Math.max(yS,yp+6);y<=H+step;y+=step)cx.lineTo(ed(dAt(y)),y);cx.lineTo(-2,H+2);cx.closePath();cx.fill();
   cx.strokeStyle="rgba(160,195,210,.22)";cx.lineWidth=1.5;cx.beginPath();for(let y=Math.max(yS,yp+6),f=1;y<=H+step;y+=step){const x=ed(dAt(y));f?cx.moveTo(x,y):cx.lineTo(x,y);f=0}cx.stroke();
   if(yp>-50){cx.strokeStyle="rgba(190,200,195,.22)";cx.lineWidth=1;cx.beginPath();for(let x=0;x<xe;x+=24){const y=yp+Math.sin(x/31+side*5)*2.5;x?cx.lineTo(x,y):cx.moveTo(x,y)}cx.stroke()}
   // lilijice a skleněné houby na římsách stěny (pevné hloubky, střídavě vlevo a vpravo)
   for(let d=Math.ceil(Math.max(6100,dAt(-40))/320)*320;d<dAt(H+40);d+=320){if((d/320)%2!==side)continue;const y=yOf(d),x=ed(d)-6;
    if((d/640)%2<1){cx.strokeStyle="rgba(220,200,160,.6)";cx.lineWidth=1.2;cx.beginPath();cx.moveTo(x,y);cx.lineTo(x+10,y-20);const sw=Math.sin(t/900+d)*.3;for(let j=0;j<7;j++){const a=-1.9+j*.5+sw;cx.moveTo(x+10,y-20);cx.lineTo(x+10+Math.cos(a)*11,y-20+Math.sin(a)*11)}cx.stroke()}
    else{cx.fillStyle="rgba(210,225,230,.45)";cx.beginPath();cx.moveTo(x-1,y);cx.quadraticCurveTo(x+8,y-12,x+5,y-24);cx.lineTo(x+11,y-24);cx.quadraticCurveTo(x+12,y-10,x+5,y);cx.fill()}}
   cx.restore()}
  // život na pláni: jen u horní hrany příkopu
  if(yp>-30&&yp<H+30)plainLife(t,yp)}}
/* po tmě (kreslí se přes ztmavení hlubiny): čelovka, světélkující žilky ve stěnách za Mariánským příkopem */
let LAMPS=null;
function afterDark(t,deep,swim,hx,hy,yOf,sY){
 if(deep>0&&swim){if(!LAMPS){LAMPS=document.createElement("canvas");LAMPS.width=LAMPS.height=64;const b=LAMPS.getContext("2d"),g=b.createRadialGradient(32,32,0,32,32,32);g.addColorStop(0,"rgba(255,252,230,1)");g.addColorStop(.18,"rgba(255,246,200,.8)");g.addColorStop(.5,"rgba(255,240,190,.18)");g.addColorStop(1,"rgba(255,240,190,0)");b.fillStyle=g;b.fillRect(0,0,64,64)}
  cx.save();cx.globalCompositeOperation="lighter";const s=22+Math.sin(t/170)*1.2;cx.globalAlpha=Math.min(1,deep*1.6);cx.drawImage(LAMPS,hx-s,hy-s,s*2,s*2);cx.restore()}
 if(depth>10600){const mp=H/900;cx.save();cx.globalCompositeOperation="lighter";cx.fillStyle="#7ff0ff";for(const side of[0,1]){for(let i=0;i<14;i++){const d=Math.floor(depth/60)*60+(i-6)*60;if(d<11000)continue;const y=yOf(d),gp=trenchGap(d),x=side?W*.5+gp/2-wallNoise(d,side)+8:W*.5-gp/2+wallNoise(d,side)-8;
  cx.globalAlpha=Math.min(1,(depth-10600)/600)*(.35+.35*Math.sin(t/600+i+side*3));cx.beginPath();cx.arc(x,y,1.8+(i%3),0,7);cx.fill()}}cx.restore();cx.globalAlpha=1}}
const rot2=(x,y,a)=>{const c=Math.cos(a),s=Math.sin(a);return[x*c-y*s,x*s+y*c]};

/* ---------- scéna u hladiny: obloha, slunce, loď na vlnách a potápěč na zádi.
   Úvod (S.m="roll", ~2,75 s): zakloní se, převalí zády do vody, šplouchnutí, kamera sjede pod hladinu, srovná se a kope dolů.
   Konec (S.m="asc" → "surf"): vystoupá k hladině a vyleze zpátky na loď. Kamera = posun S.co (px) celého světa. ---------- */
const RL={lean:420,fall:1050,cam0:800,cam1:2350,lvl:2550,end:2750},SF={cam:1400,pop:1120,climb0:1260,climb1:2150,end:2350};
const eIO=x=>x<=0?0:x>=1?1:x<.5?2*x*x:1-(-2*x+2)**2/2;
const seg=(e,a,b)=>e<=a?0:e>=b?1:(e-a)/(b-a),mix=(a,b,k)=>a+(b-a)*k;
// Hermitova křivka: navazuje na rychlost z pádu, takže potápěč po dopadu plynule zpomalí (žádné zastavení)
const herm=(p0,m0,p1,s)=>{const s2=s*s,s3=s2*s;return(2*s3-3*s2+1)*p0+(s3-2*s2+s)*m0+(3*s2-2*s3)*p1};
const capM=(m,d)=>Math.sign(m)===Math.sign(d)?Math.sign(m)*Math.min(Math.abs(m),Math.abs(d)*2.4):m*.3;
const S={m:"deck",e:0,sp:1,done:null,co:null,co0:0,coP:0,L:0,bx:0,by:0,r:0,sc0:.6,lay:null,dv:null,snap:30,band:40};
const drops=[],rings=[],foam=[];let crown=null,wwater=null;
const wave=(x,t)=>Math.sin(x/41+t/560)*2.6+Math.sin(x/17-t/340)*1.1+Math.sin(x/8.3+t/230)*.35;
// sprity a gradienty se vytvoří jednou (výkon na iPhonu), pak už jen drawImage / translate
const sprite=(w,h,f)=>{const c=document.createElement("canvas");c.width=w;c.height=h;f(c.getContext("2d"));return c};
const SUN=sprite(240,240,b=>{const g=b.createRadialGradient(120,120,0,120,120,120);g.addColorStop(0,"rgba(255,252,236,1)");g.addColorStop(.15,"rgba(255,247,214,1)");g.addColorStop(.18,"rgba(255,238,186,.6)");g.addColorStop(.4,"rgba(255,228,170,.2)");g.addColorStop(1,"rgba(255,222,160,0)");b.fillStyle=g;b.fillRect(0,0,240,240)});
const CLOUD=sprite(260,104,b=>{for(const[x,y,r]of[[64,70,30],[104,52,40],[150,48,44],[196,64,32],[38,80,20],[128,78,30],[226,80,18]]){const g=b.createRadialGradient(x-r*.2,y-r*.35,r*.1,x,y,r);g.addColorStop(0,"rgba(255,255,255,1)");g.addColorStop(.75,"rgba(246,251,255,.92)");g.addColorStop(1,"rgba(235,246,252,0)");b.fillStyle=g;b.beginPath();b.arc(x,y,r,0,7);b.fill()}
 b.globalCompositeOperation="source-atop";const g=b.createLinearGradient(0,50,0,104);g.addColorStop(0,"rgba(190,222,238,0)");g.addColorStop(1,"rgba(160,200,224,.45)");b.fillStyle=g;b.fillRect(0,0,260,104)});
const FOAM=sprite(64,64,b=>{const g=b.createRadialGradient(32,32,0,32,32,32);g.addColorStop(0,"rgba(255,255,255,.9)");g.addColorStop(.5,"rgba(240,252,255,.45)");g.addColorStop(1,"rgba(240,252,255,0)");b.fillStyle=g;b.fillRect(0,0,64,64)});
// barvy oblohy a moře podle denní doby (paleta DAY.P ze src/obloha.js): nový gradient jen při změně výšky nebo palety (jednou za minutu)
let SKY=null,SKYH="";function skyG(){const k=H+"|"+DAY.k;if(SKYH!==k){SKYH=k;const s=DAY.P.s;SKY=cx.createLinearGradient(0,-H,0,0);[0,.45,.8,.95,1].forEach((o,i)=>SKY.addColorStop(o,rgbA(s[i],1)))}return SKY}
let SEA=null,SEAB="";function seaG(b){const k=Math.round(b)+"|"+DAY.k;if(SEAB!==k){SEAB=k;const e=DAY.P.e;SEA=cx.createLinearGradient(0,0,0,Math.round(b)+6);[0,.1,.55,1].forEach((o,i)=>SEA.addColorStop(o,rgbA(e[i],1)))}return SEA}
let UNB=null;function undG(){if(!UNB){UNB=cx.createLinearGradient(0,0,0,60);UNB.addColorStop(0,"rgba(235,252,255,.4)");UNB.addColorStop(1,"rgba(235,252,255,0)")}return UNB}
// nápis na lodi = název hry ze slovníku
let BOATNAME=tt("brand").toLocaleUpperCase(LOCALE[LANG]);LANG_HOOKS.push(()=>{BOATNAME=tt("brand").toLocaleUpperCase(LOCALE[LANG])});
let BG=null,BGL=0;function boatG(L){if(BGL===L)return BG;BGL=L;const H1=L*.16,g=(a,b,c)=>{const x=cx.createLinearGradient(0,a,0,b);for(const[o,col]of c)x.addColorStop(o,col);return x};
 BG={hull:g(-H1,L*.07,[[0,"#f4fbff"],[.45,"#d6e6ef"],[.62,"#1c3550"],[1,"#0e1f33"]]),cab:g(-H1-L*.17,-H1,[[0,"#ffffff"],[1,"#cfdde6"]]),win:g(-H1-L*.15,-H1-L*.06,[[0,"#e5fdff"],[.4,"#6fd8ef"],[1,"#155d80"]]),
  under:g(0,L*.08,[[0,"rgba(20,120,170,.55)"],[1,"rgba(10,70,120,.75)"]])};return BG}
/* loď (lokálně: čára vody y=0, záď vlevo); ponořená část prosvítá vodou. Na palubě (hiRigid) se boatBody kreslí vektorově
   rovnou v náklonu (HB); při seskoku a výstupu (hiFree) se natočí předkreslený sprite boatSprite (nasvícený podle denní doby;
   mění se jen se změnou velikosti, palety nebo jazyka) a dokreslí se vlající vlajka a pěna u trupu */
function boatBody(L){const H1=L*.16,G=boatG(L),lw=Math.min(1,L/234);
 const hull=()=>{cx.beginPath();cx.moveTo(-L*.5,-H1);cx.lineTo(L*.36,-H1);cx.quadraticCurveTo(L*.5,-H1-L*.02,L*.53,-H1-L*.05);cx.quadraticCurveTo(L*.44,L*.02,L*.3,L*.07);cx.lineTo(-L*.46,L*.07);cx.quadraticCurveTo(-L*.5,L*.03,-L*.5,-H1)};
 // konzole s předním sklem, stožár s vlajkou „potápěč pod vodou“
 cx.fillStyle=G.cab;cx.beginPath();cx.moveTo(-L*.02,-H1);cx.lineTo(L*.03,-H1-L*.17);cx.lineTo(L*.2,-H1-L*.17);cx.lineTo(L*.27,-H1);cx.closePath();cx.fill();
 cx.fillStyle=G.win;cx.beginPath();cx.moveTo(L*.045,-H1-L*.15);cx.lineTo(L*.19,-H1-L*.15);cx.lineTo(L*.23,-H1-L*.06);cx.lineTo(L*.025,-H1-L*.06);cx.closePath();cx.fill();
 cx.fillStyle="rgba(255,255,255,.8)";cx.beginPath();cx.moveTo(L*.06,-H1-L*.145);cx.lineTo(L*.09,-H1-L*.145);cx.lineTo(L*.06,-H1-L*.07);cx.fill();
 cx.fillStyle="#2a3b50";cx.fillRect(L*.03,-H1-L*.185,L*.17,L*.018);
 cx.strokeStyle="#3b4a58";cx.lineWidth=2*lw;cx.beginPath();cx.moveTo(L*.12,-H1-L*.17);cx.lineTo(L*.12,-H1-L*.36);cx.stroke();
 // náhradní láhve v lodi
 cx.fillStyle="#f4cb55";for(const o of[0,.055]){cx.beginPath();cx.roundRect(-L*(.24-o),-H1-L*.1,L*.042,L*.11,L*.02);cx.fill()}cx.fillStyle="#3b3f45";cx.fillRect(-L*.228,-H1-L*.118,L*.018,L*.022);cx.fillRect(-L*.173,-H1-L*.118,L*.018,L*.022);
 // trup: bílý nahoře, tmavé dno, oranžový pruh, okénka
 cx.fillStyle=G.hull;hull();cx.fill();
 cx.fillStyle="#ff8a6b";cx.beginPath();cx.moveTo(-L*.5,-H1*.5);cx.lineTo(L*.47,-H1*.62);cx.lineTo(L*.45,-H1*.44);cx.lineTo(-L*.5,-H1*.32);cx.closePath();cx.fill();
 cx.fillStyle="#2a3b50";cx.fillRect(-L*.5,-H1-2*lw,L*.87,3*lw);
 cx.fillStyle="rgba(20,50,80,.75)";for(const x of[.1,.18,.26]){cx.beginPath();cx.arc(L*x,-H1*.78,L*.014,0,7);cx.fill()}
 cx.strokeStyle="rgba(255,255,255,.55)";cx.lineWidth=1*lw;cx.beginPath();cx.moveTo(-L*.49,-H1+1.5*lw);cx.lineTo(L*.36,-H1+1.5*lw);cx.stroke();
 cx.strokeStyle="rgba(190,205,215,.9)";cx.lineWidth=1.6*lw;cx.beginPath();cx.moveTo(-L*.36,-H1);cx.lineTo(-L*.36,-H1-L*.07);cx.lineTo(L*.34,-H1-L*.07);cx.lineTo(L*.34,-H1);cx.moveTo(-L*.36,-H1-L*.07);cx.lineTo(-L*.3,-H1-L*.07);cx.stroke();
 // sloupky zábradlí, záchranný kruh, anténa a jméno lodi
 cx.lineWidth=1.2*lw;cx.beginPath();for(let x=-.24;x<.33;x+=.12){cx.moveTo(L*x,-H1);cx.lineTo(L*x,-H1-L*.07)}cx.stroke();
 cx.strokeStyle="#ff6a3d";cx.lineWidth=L*.012;cx.beginPath();cx.arc(-L*.3,-H1-L*.035,L*.026,0,7);cx.stroke();cx.strokeStyle="#fff";cx.beginPath();for(let a=0;a<4;a++){cx.moveTo(-L*.3+Math.cos(a*1.57)*L*.026,-H1-L*.035+Math.sin(a*1.57)*L*.026);cx.arc(-L*.3,-H1-L*.035,L*.026,a*1.57,a*1.57+.45)}cx.stroke();
 cx.strokeStyle="#9fb0bd";cx.lineWidth=1.2*lw;cx.beginPath();cx.moveTo(L*.05,-H1-L*.185);cx.lineTo(L*.02,-H1-L*.42);cx.stroke();cx.fillStyle="#f4f8fb";cx.beginPath();cx.ellipse(L*.17,-H1-L*.198,L*.025,L*.014,0,Math.PI,0);cx.fill();
 cx.fillStyle="rgba(30,55,80,.85)";cx.font=`800 ${Math.max(7,L*.042)}px -apple-system,Inter,sans-serif`;cx.textBaseline="middle";cx.fillText(BOATNAME,-L*.33,-H1*.72);
 // žebřík na zádi (po něm potápěč vyleze zpátky)
 cx.strokeStyle="#b9c7d1";cx.lineWidth=1.8*lw;cx.beginPath();cx.moveTo(-L*.47,-H1-L*.025);cx.quadraticCurveTo(-L*.53,-H1-L*.03,-L*.53,-H1+L*.01);cx.lineTo(-L*.53,L*.07);cx.stroke();
 cx.lineWidth=1.4*lw;cx.beginPath();for(let y=-H1+L*.03;y<L*.07;y+=L*.03){cx.moveTo(-L*.53,y);cx.lineTo(-L*.555,y)}cx.stroke();
 // ponořená část trupu prosvítá vodou
 cx.save();cx.beginPath();cx.rect(-L,0,L*2,L*.2);cx.clip();cx.fillStyle=G.under;hull();cx.fill();cx.restore();
}
const BSP={c:null,k:""};
function boatSprite(L){const d=DPR,k=Math.round(L*2)+"|"+DAY.k+"|"+d+"|"+BOATNAME;if(BSP.k===k)return BSP.c;BSP.k=k;
 const c=BSP.c||document.createElement("canvas");c.width=Math.ceil(L*1.24*d)+2;c.height=Math.ceil(L*.84*d)+2;const b=c.getContext("2d");b.setTransform(d,0,0,d,L*.62*d,L*.64*d);
 const c0=cx;cx=b;try{boatBody(L)}finally{cx=c0}
 const tn=DAY.P.t;if(tn[3]>.02){b.setTransform(1,0,0,1,0,0);b.globalCompositeOperation="source-atop";b.globalAlpha=tn[3];b.fillStyle=rgbA(tn,1);b.fillRect(0,0,c.width,c.height);b.globalCompositeOperation="source-over";b.globalAlpha=1}
 c._w=c.width/d;c._h=c.height/d;BSP.c=c;return c}
function boat(t){const L=S.L,B=boatSprite(L);cx.save();cx.translate(S.bx,S.by);cx.rotate(S.r);cx.drawImage(B,-L*.62,-L*.64,B._w,B._h);boatFlag(t,L);hullFoam(t,L);cx.restore()}
// vlající vlajka „potápěč pod vodou“ a pěna u trupu na čáře vody (souřadnice lodi)
function boatFlag(t,L){const H1=L*.16,fw=Math.sin(t/260)*2,fw2=Math.sin(t/260+1.3)*2;cx.fillStyle=tintC("#e8402f");cx.beginPath();cx.moveTo(L*.12,-H1-L*.36);cx.quadraticCurveTo(L*.18,-H1-L*.36+fw2,L*.24,-H1-L*.355+fw);cx.lineTo(L*.24,-H1-L*.275+fw);cx.quadraticCurveTo(L*.18,-H1-L*.28+fw2,L*.12,-H1-L*.28);cx.closePath();cx.fill();
 cx.strokeStyle=tintC("#fff");cx.lineWidth=2.6;cx.beginPath();cx.moveTo(L*.125,-H1-L*.352);cx.lineTo(L*.235,-H1-L*.283+fw);cx.stroke()}
function hullFoam(t,L){cx.fillStyle=`rgba(255,255,255,${(.45+Math.sin(t/300)*.15)*(.35+.65*DAY.crest)})`;cx.beginPath();cx.ellipse(L*.36,1,L*.07,2.2,0,0,7);cx.ellipse(-L*.48,1,L*.05,1.8,0,0,7);cx.fill()}
/* místo, kde je na úvodní / koncové obrazovce hladina a jak velká je loď: v prostoru mezi HUD a kartou */
// loď na hladině: délka L = 0,75 × velikosti, která se vejde mezi horní lištu a kartu (proporce lodi i potápěče stejné),
// celek (záď s potápěčem až příď) vycentrovaný na střed obrazovky; čára vody wl jako dřív
const BOAT_K=.75;
function deckLayout(){const top=vTop+64,ct=vTop+Math.max(geo().top,150),free=ct-top,L0=Math.max(130,Math.min(W*.6,300,free*1.25)),L=L0*BOAT_K;
 return{wl:top+Math.max(free*.8,L0*.56+8),L,bx:W/2}}
function seat(t){const H1=S.L*.16,[a,b]=rot2(-S.L*.455,-H1-1,S.r);return{x:S.bx+a,y:S.by+b,rot:-Math.PI/2+S.r+Math.sin(t/1900)*.03}}
function fromHip(hx,hy,rot,sc){const k=DSC*sc,[a,b]=rot2(-17*k,k,rot);return[hx-a,hy-b]}
const SEAT_P=t=>({leg:1,tuck:0,neck:1.4+Math.sin(t/2600)*.15,hand:0,kk:0});
/* převal: poloha středu těla vůči hladině během pádu (u = 0–1) */
function fallPose(u,t){const s=S.h0,rot=S.r0-Math.PI*.95*u**1.7,hx=s[0]-S.L*.16*u*u*(3-2*u),hy=s[1]+(22-s[1])*u*u;const[x,y]=fromHip(hx,hy,rot,S.sc0);return{x,y,rot}}
function splash(x,big,sY){const n=big?(MOBILE?22:34):(MOBILE?8:12),s=big?1:.55;
 for(let i=0;i<n;i++){const a=-Math.PI/2+(Math.random()-.5)*(big?1.9:1.3),v=(Math.random()*.3+.14)*s+.04;drops.push({x:x+(Math.random()-.5)*16,y:-2,vx:Math.cos(a)*v,vy:Math.sin(a)*v,r:Math.random()*2.2+.9})}
 for(let i=0;i<(big?3:2);i++)rings.push({x,a:-i*200,big});
 for(let i=0;i<(big?7:3);i++)foam.push({x:x+(Math.random()-.5)*(big?46:18),w:Math.random()*14+8,l:1,s:(Math.random()-.5)*.03});
 if(big){crown={x,a:0};wwater={x,a:0};for(let i=0;i<(MOBILE?26:42);i++)bub.push({x:x+(Math.random()-.5)*50,y:sY+8+Math.random()*80,r:Math.random()*4+1.4,vy:Math.random()*1.3+.7,d:Math.random()*380,w:Math.random()*6,sw:(Math.random()-.5)*2.2})}}
function rollStep(t,e,sY,dxp,dyp,tilt){let x,y,rot,sc=S.sc0,P;
 if(e<RL.lean){const s=seat(t),p=eIO(e/RL.lean);rot=s.rot-.34*p;[x,y]=fromHip(s.x,s.y,rot,sc);P={leg:1,tuck:.35*p,neck:1.4-.6*p,hand:eIO(e/280),kk:0};S.h0=[s.x,s.y-sY];S.r0=rot}
 else if(e<RL.fall){const u=(e-RL.lean)/(RL.fall-RL.lean),f=fallPose(u,t);x=f.x;y=sY+f.y;rot=f.rot;P={leg:1,tuck:.35+.6*eIO(u),neck:.8-.45*u,hand:1,kk:0};
  if(!S.spl&&y>sY-2){S.spl=true;splash(x,true,sY)}}
 else{if(!S.f1){const D=RL.fall-RL.lean,a=fallPose(1,t),b=fallPose(.98,t);S.f1=a;S.fv={x:(a.x-b.x)/(.02*D),y:(a.y-b.y)/(.02*D),r:(a.rot-b.rot)/(.02*D)};if(!S.spl){S.spl=true;splash(a.x,true,sY)}}
  const D=RL.lvl-RL.fall,s=seg(e,RL.fall,RL.lvl),tx=dxp,ty=dyp-(vTop-70),tr=tilt-Math.PI*2,f=S.f1;
  x=herm(f.x,capM(S.fv.x*D,tx-f.x),tx,s);y=sY+herm(f.y,capM(S.fv.y*D,ty-f.y),ty,s);rot=herm(f.rot,capM(S.fv.r*D,tr-f.rot),tr,s);
  if(e>=RL.lvl){x=dxp;y=sY+ty;rot=tr}
  const g=eIO(seg(e,RL.fall,RL.fall+750));P={leg:1-g,tuck:.95*(1-eIO(seg(e,RL.fall,RL.fall+600))),neck:.35*(1-g),hand:1-eIO(seg(e,RL.fall+250,RL.fall+950)),kk:eIO(seg(e,RL.fall+250,RL.fall+900))};
  sc=mix(S.sc0,1,eIO(seg(e,RL.fall,RL.end-250)));if(!S.kicked&&e>RL.fall+350){S.kicked=true;kick=1}}
 S.dv={x,y,rot,sc,P};if(e>=RL.end)endRoll()}
function surfStep(t,e,sY,dxp,dyp,tilt){if(!S.s0)S.s0={x:dxp,y:dyp-sY,rot:tilt};const st=seat(t),ax=st.x-S.L*.07,ay=26,up=-Math.PI/2+.08;let x,y,rot,sc,P;
 if(e<SF.climb0){const p=eIO(seg(e,0,SF.climb0));x=mix(S.s0.x,ax,p);y=sY+mix(S.s0.y,ay,p);rot=mix(S.s0.rot,up,eIO(seg(e,0,SF.climb0*.85)));sc=mix(1,S.sc0,p);P={leg:0,tuck:0,neck:.3*p,hand:0,kk:1}}
 else{const c=eIO(seg(e,SF.climb0,SF.climb1)),[sx,sy]=fromHip(st.x,st.y,st.rot,S.sc0);x=mix(ax,sx,c);y=mix(sY+ay,sy,c);rot=mix(up,st.rot,c);sc=S.sc0;
  P={leg:eIO(seg(e,SF.climb0+60,SF.climb1)),tuck:.45*Math.sin(Math.PI*c),neck:mix(.3,1.4,c),hand:0,kk:1-c};
  if(e<SF.climb1+400&&Math.random()<.3)drops.push({x:x+(Math.random()-.5)*16*S.sc0,y:y-sY+8,vx:0,vy:.02,r:Math.random()*1.3+.6})}
 if(!S.pop&&e>=SF.pop){S.pop=true;splash(ax,false,sY)}
 S.dv={x,y,rot,sc,P};if(e>=SF.end){S.m="deck";S.e=0}}
function beginRoll(done){if(S.m!=="deck"){S.m="deck";depth=target=0;S.co=null;S.snap=1}S.lay=deckLayout();if(S.snap>0||S.co===null){S.L=S.lay.L;S.bx=S.lay.bx;S.co=S.lay.wl-(vTop-70)}
 S.co0=S.co;S.m="roll";S.e=0;S.sp=1;S.spl=false;S.kicked=false;S.f1=null;S.done=done}
function endRoll(){if(S.m!=="roll")return;S.m="dive";S.sp=1;S.dv=null;const d=S.done;S.done=null;d&&d()}
function beginAscent(){if(RM){S.m="deck";depth=target=0;S.co=null;S.snap=1;return}S.m="asc";S.aD=depth;S.aT=Math.max(1300,Math.min(3800,1000+depth*.3));S.e=-500;target=0;S.s0=null;S.pop=false}
/* jeden snímek scény: kamera, loď, póza potápěče; vrací y hladiny na obrazovce */
function sceneStep(t,dt,dxp,dyp,tilt){if(S.m!=="roll")S.lay=deckLayout();const lay=S.lay,k=S.snap>0||S.co===null?1:Math.min(1,dt/280);if(S.snap>0)S.snap--;
 if(S.m!=="roll"){S.L+=(lay.L-S.L)*k;S.bx+=(lay.bx-S.bx)*k}
 const coHome=lay.wl-(vTop-70);S.band=Math.max(26,Math.min(64,H*.07));S.sc0=S.L/300*.86*1.18/DSC;
 if(S.m==="roll"||S.m==="surf")S.e+=dt*S.sp;const e=S.e;
 if(S.m==="deck")S.co=S.co===null?coHome:S.co+(coHome-S.co)*k;
 else if(S.m==="roll")S.co=S.co0*(1-eIO(seg(e,RL.cam0,RL.cam1)));
 else if(S.m==="surf")S.co=coHome*eIO(seg(e,0,SF.cam));
 else S.co=0;
 const sY=vTop-70-depth*(H/900)+S.co;
 S.r=Math.atan2(wave(S.bx+S.L*.38,t)-wave(S.bx-S.L*.38,t),S.L*.76)*1.6+Math.sin(t/1150)*.022+Math.sin(t/640+1)*.008; // náklon podle vln pod přídí a zádí
 S.by=sY+wave(S.bx,t)*.5+Math.sin(t/930)*1.2+1;
 S.dv=null;
 if(S.m==="deck"){const s=seat(t),[x,y]=fromHip(s.x,s.y,s.rot,S.sc0);S.dv={x,y,rot:s.rot,sc:S.sc0,P:SEAT_P(t)}}
 else if(S.m==="roll")rollStep(t,e,sY,dxp,dyp,tilt);
 else if(S.m==="surf")surfStep(t,e,sY,dxp,dyp,tilt);
 return sY}
/* obloha, slunce, mraky, moře k obzoru, čára hladiny, loď; při a<1 pohled zespodu (stříbřitá hladina) */
/* obloha, slunce, mraky, moře k obzoru (vlnky v perspektivě, sluneční třpyt), čára hladiny, loď a pěna kolem ní;
   při pohledu zespodu světlý pás a síť odlesků na hladině */
// mraky na obloze: měřítko, výška a průhlednost (konstanty mimo snímek); vlnky: y řady a barvy čar (barvy se počítají jen
// při změně počtu řad nebo jasu hřbetů – v každém snímku žádné nové řetězce ani funkce)
const CLS=[.85,.6,.42],CLY=[1.15,.62,.3],CLA=[.92,.8,.7],WCC={cr:-1,rows:0,f0:"",f1:"",d:[],l:[]};
const wvY=(x,o,yy,wl,t,sp,ph,amp)=>yy+Math.sin(x/wl+t/sp+ph+o)*amp+Math.sin(x/(wl*.47)-t/(sp*.8)+ph*1.3+o)*amp*.45;
function waveCols(rows,cr){const C=WCC;if(C.rows===rows&&C.cr===cr)return C;C.rows=rows;C.cr=cr;C.f0=`rgba(240,250,252,${.6*cr})`;C.f1=`rgba(225,244,250,${.16*cr})`;C.d.length=C.l.length=0;
 for(let j=0;j<rows;j++){const u=(j+1)/(rows+1);C.d.push(`rgba(6,58,100,${.1+u*.16})`);C.l.push(`rgba(240,252,255,${(.08+u*.2)*cr})`)}return C}
function surfaceLayer(t,sY){const band=S.band,hz=sY-band,lay=S.lay,SK=skySprites(),P=DAY.P;
 cx.save();cx.translate(0,hz);cx.fillStyle=skyG();cx.fillRect(-2,-hz-2,W+4,hz+3);cx.restore();
 // hvězdy, záře u obzoru na straně slunce, měsíc, slunce podle skutečné polohy a mraky (vše z hotových spritů, src/obloha.js)
 skyStars(t,hz);const[sx,sy]=skyXY(DAY.sunAz,DAY.h,hz);
 if(SK.glow){const gw=W*.8,gh=Math.max(60,Math.min(hz*.95,320));cx.globalAlpha=P.g[3];cx.drawImage(SK.glow,sx-gw/2,hz-gh,gw,gh);cx.globalAlpha=1}
 const mx=skyMoon(hz);
 if(DAY.h>-1.5){const k=1+.35*(1-sat(DAY.h/10,0,1));cx.drawImage(SK.sun,sx-120*k,sy-120*k,240*k,240*k)}
 const sunH=Math.max(56,(lay.wl-band-vTop-70)*.58);
 for(let i=0;i<3;i++){const s=CLS[i],cw=260*s,x=((i*.39+t/(90000+i*30000))%1)*(W+cw*2)-cw,y=hz-sunH*CLY[i]-52*s;cx.globalAlpha=CLA[i];cx.drawImage(SK.cloud,x,y,cw,104*s)}cx.globalAlpha=1;
 // moře až k obzoru
 cx.save();cx.translate(0,hz);cx.fillStyle=seaG(band);cx.beginPath();cx.moveTo(-2,0);cx.lineTo(W+2,0);for(let x=W+2;x>-16;x-=16)cx.lineTo(x,band+wave(x,t));cx.lineTo(-16,band+wave(-16,t));cx.closePath();cx.fill();
 const cr=DAY.crest,WC=waveCols(Q>=2?10:Q>=1?8:5,cr);cx.fillStyle=WC.f0;cx.fillRect(0,0,W,1.2);cx.fillStyle=WC.f1;cx.fillRect(0,1.2,W,band*.14);
 // vlnky v perspektivě: u obzoru drobné a husté, blíž větší; tmavé údolí a světlý hřbet každé řady
 const rows=WC.rows,stp=Q>=1?8:14;
 for(let j=0;j<rows;j++){const u=(j+1)/(rows+1),yy=band*Math.pow(u,1.3),amp=.25+u*1.6,wl=7+u*30,sp=620-u*250,ph=j*1.9,st=stp+u*8;
  cx.strokeStyle=WC.d[j];cx.lineWidth=.5+u*1.1;cx.beginPath();for(let x=-8;x<=W+st;x+=st){const y=wvY(x,0,yy,wl,t,sp,ph,amp);x>-8?cx.lineTo(x,y):cx.moveTo(x,y)}cx.stroke();
  cx.strokeStyle=WC.l[j];cx.lineWidth=.4+u*.7;cx.beginPath();for(let x=-8;x<=W+st;x+=st){const y=wvY(x,.7,yy,wl,t,sp,ph,amp)-amp*.9;x>-8?cx.lineTo(x,y):cx.moveTo(x,y)}cx.stroke()}
 // třpyt: jiskry ve sloupci pod sluncem (u obzoru oranžové) a v noci pod měsícem, blíž k divákovi širší a větší
 const ng=Q>=2?64:Q>=1?42:22;if(DAY.sunG>.02)glitter(t,sx,band,ng,SK.gc,DAY.sunG);if(mx!==null&&DAY.moonL>.02)glitter(t,mx,band,ng*.7|0,"#e2ebff",Math.min(1,DAY.moonL*1.1));
 cx.restore();
 // kroužky na hladině po šplouchnutí
 for(const r of rings){if(r.a<=0)continue;const k=r.a/1600,rx=(r.big?14:8)+k*(r.big?100:50),ry=2.2+k*(r.big?8:5);cx.strokeStyle=`rgba(255,255,255,${.75*(1-k)*(1-k)})`;cx.lineWidth=1.6*(1-k)+.6;cx.beginPath();cx.ellipse(r.x,sY+wave(r.x,t)*.6,rx,ry,0,0,7);cx.stroke()}
 // čára hladiny a světlý pás těsně pod ní (hladina nad hlavou, když kamera sjíždí pod vodu); zespodu síť odlesků vln
 undG();cx.save();cx.translate(0,sY);cx.fillStyle=UNB;cx.globalAlpha=DAY.uw;cx.fillRect(0,0,W,60);cx.globalAlpha=1;cx.strokeStyle=`rgba(255,255,255,${.25+.65*DAY.uw})`;cx.lineWidth=1.8;cx.beginPath();for(let x=-16;x<=W+16;x+=12){const y=wave(x,t);x>-16?cx.lineTo(x,y):cx.moveTo(x,y)}cx.stroke();
 cx.strokeStyle=`rgba(255,255,255,${.22*DAY.uw})`;cx.lineWidth=1.2;for(let j=1;j<3;j++){cx.beginPath();for(let x=0;x<=W+20;x+=20){const y=j*13+Math.sin(x/(30+j*9)+t/(600-j*90)+j)*3;x?cx.lineTo(x,y):cx.moveTo(x,y)}cx.stroke()}cx.restore();
 if(Q>=1&&S.m!=="deck"){cx.save();cx.globalCompositeOperation="lighter";causticFill(cx,0,sY+3,W,30,.3,t,sY,.3);causticFill(cx,0,sY+33,W,28,.13,t,sY,.3);cx.restore()}
}
/* loď nasvícená podle denní doby, večer rozsvícená světla, pěna u trupu a po šplouchnutí */
function deckLayer(t,sY){boat(t);boatLights(t,sY);deckWater(t,sY)}
function deckWater(t,sY){const cr=DAY.crest;
 // pěna kolem trupu: měkké skvrny u přídě a zádě, které dýchají s vlnami, a krajka drobných ovál
 const L=S.L;for(const[o,s]of[[.42,1],[-.5,.8],[.15,.55],[-.22,.5]]){const x=S.bx+L*o,y=sY+wave(x,t)*.6+1.2,r=L*.075*s*(1+.18*Math.sin(t/380+o*7));cx.globalAlpha=(.5+.22*Math.sin(t/420+o*5))*(.35+.65*cr);cx.drawImage(FOAM,x-r*1.7,y-r*.32,r*3.4,r*.64)}cx.globalAlpha=1;
 cx.fillStyle=`rgba(255,255,255,${.55*(.35+.65*cr)})`;cx.beginPath();for(let i=0;i<16;i++){const u=i/15,x=S.bx+L*(-.6+u*1.2)+Math.sin(t/900+i*2)*4,y=sY+wave(x,t)*.6+1.5+Math.sin(i*3.1+t/700)*1.1,w=1.6+((i*7)%5)*.8;cx.moveTo(x+w,y);cx.ellipse(x,y,w,.65,0,0,7)}cx.fill();
 for(const f of foam){cx.fillStyle=`rgba(255,255,255,${.7*f.l})`;cx.beginPath();cx.ellipse(f.x,sY+wave(f.x,t)*.6,f.w,2+f.w*.12,0,0,7);cx.fill()}}
function splashFx(t,dt,sY){
 for(let i=drops.length-1;i>=0;i--){const d=drops[i];d.x+=d.vx*dt;d.y+=d.vy*dt;d.vy+=.0011*dt;if(d.y>1&&d.vy>0)drops.splice(i,1)}
 for(let i=rings.length-1;i>=0;i--)if((rings[i].a+=dt)>1600)rings.splice(i,1);
 for(let i=foam.length-1;i>=0;i--){const f=foam[i];f.l-=dt/1700;f.w+=dt*.012;f.x+=f.s*dt;if(f.l<=0)foam.splice(i,1)}
 if(wwater){const k=(wwater.a+=dt)/1300;if(k>=1)wwater=null;else{cx.globalAlpha=.55*(1-k);for(let i=0;i<4;i++){const r=(26+k*70)*(1-i*.15),x=wwater.x+(i-1.5)*14*(1+k),y=sY+20+i*9+k*30;cx.drawImage(FOAM,x-r,y-r,r*2,r*2)}cx.globalAlpha=1}}
 if(crown&&(crown.a+=dt)>=480)crown=null}
// koruna a kapky šplouchnutí (nad lodí a potápěčem)
function splashTop(sY){
 if(crown){const k=crown.a/480,h=(S.sc0*70+14)*Math.sin(Math.PI*Math.min(1,k*1.15)),w=7+k*10;cx.fillStyle=`rgba(240,252,255,${.85*(1-k)})`;cx.beginPath();
  for(let i=-3;i<=3;i++){const bx=crown.x+i*w,hh=h*(1-Math.abs(i)/4.2),lean=i*k*4;cx.moveTo(bx-w*.45,sY+2);cx.quadraticCurveTo(bx+lean*.5,sY-hh*.6,bx+lean,sY-hh);cx.quadraticCurveTo(bx+lean*.5+w*.2,sY-hh*.5,bx+w*.45,sY+2)}cx.fill()}
 if(drops.length){cx.fillStyle="rgba(245,253,255,.95)";cx.beginPath();for(const d of drops){const y=sY+d.y;cx.moveTo(d.x+d.r,y);cx.arc(d.x,y,d.r,0,7)}cx.fill()}}
/* potápěč sedící na zádi: předkreslený v souřadnicích lodi (bez jejího náklonu) a kreslený se stejnou transformací jako loď,
   takže se houpe přesně s ní; póza (pohupování, dech) se obnoví 10× za sekundu */
const DDV={c:document.createElement("canvas"),t:-1e9,k:-1,R:0,d:0,L:0,wh:null,x:0,y:0,dv:null};
function deckDiverCache(t,R,tn){const C=DDV,L=S.L;
 if(t-C.t>100||t<C.t||C.k!==DAY.k||C.R!==R||C.d!==DPR||Math.abs(C.L-L)>.3){const H1=L*.16,rot=-Math.PI/2+Math.sin(t/1900)*.03,sc=S.sc0,[x,y]=fromHip(-L*.455,-H1-1,rot,sc),P=SEAT_P(t);
  C.t=t;C.k=DAY.k;C.R=R;C.d=DPR;C.L=L;C.x=x;C.y=y;C.dv={x,y,sc,rot,P};
  C.wh=litTo(C.c,x-R,y-R,R*2,R*2,()=>{cx.save();cx.translate(x,y);cx.scale(sc,sc);diver(0,0,t,rot,P);cx.restore()},c=>{if(tn>.02){c.globalAlpha=tn;c.fillStyle=skySprites().tint;c.fillRect(x-R,y-R,R*2,R*2)}})}
 return C}
const ddvDraw=(C,R)=>cx.drawImage(C.c,0,0,C.wh[0],C.wh[1],C.x-R,C.y-R,C.wh[0]/DPR,C.wh[1]/DPR);
function deckDiver(t,R,tn){const C=deckDiverCache(t,R,tn);cx.save();cx.translate(S.bx,S.by);cx.rotate(S.r);ddvDraw(C,R);cx.restore()}
/* ostré vrstvy lodi: hlavní plátno má na telefonu kvůli výkonu jen DPR 1,25 a prohlížeč ho zvětšuje na skutečné rozlišení
   displeje – loď by byla rozmazaná a nápis nečitelný. Loď, potápěč nad hladinou, vlajka, nápis, pěna u trupu a světla se proto
   kreslí do vlastních malých pláten #deck a #deckw v plném rozlišení displeje (devicePixelRatio, nejvýš 3).
   Plátna se přes CSS nikdy neotáčí ani neškálují: leží na celých fyzických pixelech (posun jen po násobcích 1/DPR, velikost
   = počet pixelů / DPR), takže je prohlížeč skládá 1:1 bez převzorkování. (Natočená plátna přes CSS rotate skládá iOS Safari
   rozmazaně.) Náklon a houpání se kreslí přímo do plátna ze stejných S.bx, S.by, S.r a sY jako hlavní scéna.
   - na palubě (úvod, konec hry) – hiRigid: #deck je jen v ohraničení natočené lodi. Loď se při celém překreslení kreslí
     vektorově rovnou v aktuálním náklonu do mřížky displeje (HB), sedící potápěč také (HDC, 10× za s); do #deck se obě bitmapy
     jen kopírují 1:1 na celé pixely, nikdy se neotáčí, nezvětšují ani neposouvají o zlomek pixelu (to by hrany rozmazalo).
     Aby se v každém snímku nepřekreslovala celá natočená loď, celé plátno se nakreslí znovu jen tehdy, když se náklon změní
     o víc než 1,5 fyzického pixelu na okraji lodi (na pomalém zařízení úměrně delším snímkům); mezi tím se plátno jen posouvá s lodí po celých fyzických pixelech
     (odchylka nejvýš půl pixelu displeje) a překreslí se jen obdélník vlající vlajky a 10× za s oblast potápěče.
     Nad ním #deckw = tenký pás pěny u trupu a odlesků světel na vodě (v každém snímku přesně podle vln hlavní scény).
   - při seskoku, výstupu na loď a šplouchnutí (potápěč se pohybuje vůči lodi) – hiFree: #deck je pás přes celou šířku kolem
     hladiny překreslovaný v každém snímku (loď, potápěč, pěna, koruna a kapky).
   Pod hladinou (sY ≤ -90) jsou plátna skrytá a nekreslí se. */
const HC=$("deck"),HCX=HC.getContext("2d"),HW=$("deckw"),HWX=HW.getContext("2d"),HDC=document.createElement("canvas"),HDX=HDC.getContext("2d"),HB=document.createElement("canvas"),HBX=HB.getContext("2d"),
 HI={fk:0,dw:0,dh:0,ax:0,ay:0,dk:"",on:false,rig:false,d:1,x:0,y:NaN,h:0,px:0,py:0,tf:"",r:0,bx:0,by:0,rk:"",dt:-1e9,dx:0,dy:0,nt:false,wtf:""};sbkCtx(HCX);sbkCtx(HWX);sbkCtx(HDX);sbkCtx(HBX);
const hiShow=(c,v)=>{c.style.visibility=v?"visible":"hidden"};
function hiBegin(on,sY,t){if(!on){if(HI.on){HI.on=false;hiShow(HC,0);hiShow(HW,0)}return}
 if(!HI.on){HI.on=true;hiShow(HC,1)}
 const rig=S.m==="deck"&&!drops.length&&!crown&&!foam.length,d=hiDpr();
 if(rig!==HI.rig){HI.rig=rig;hiShow(HW,rig);HI.y=NaN;HI.rk=""}
 rig?hiRigid(t,d,S.L,sY):hiFree(sY,d,S.L)}
/* skutečné měřítko ostrých vrstev = fyzické pixely na CSS pixel: devicePixelRatio × měřítko stránky (visualViewport.scale), když
   je stránka oddálená (< 1), nejvýš 3. Plátna, sprite lodi (klíč BSP.k) i potápěč (HDC) se kreslí v tomto měřítku a při jeho změně
   (otočení, změna velikosti, jiný displej, oddálení stránky) se samy přestaví – hiBegin ho čte v každém snímku. */
function hiDpr(){const s=vv&&vv.scale>0&&vv.scale<1?vv.scale:1;return Math.min(3,Math.round((devicePixelRatio||1)*s*1000)/1000)}
// nápis na lodi: po načtení písem se sprite lodi jednou přestaví (kdyby se nejdřív nakreslil náhradním písmem)
if(document.fonts&&document.fonts.ready)document.fonts.ready.then(()=>{BSP.k="";HI.fk++}).catch(()=>{});
// kreslení na ostrou vrstvu stejným kódem jako na hlavní plátno (cx, DPR a posun vrstvy BX/BY se dočasně přepnou)
function onHi(c,X,Y,fn){const c0=cx,d0=DPR,bx=BX,by=BY;cx=c;DPR=HI.d;BX=X;BY=Y;try{fn()}finally{cx=c0;DPR=d0;BX=bx;BY=by}}
const hiMove=(X,Y)=>{const tf=`translate3d(${X}px,${Y}px,0)`;if(tf!==HI.tf){HI.tf=tf;HC.style.transform=tf}};
// umístění #deck na obdélník x, y, w×h (CSS px): levý horní roh na celém fyzickém pixelu, plátno se zvětší jen při potřebě
// (se zásobou, ať se při houpání nealokuje), vyčistí se a nastaví se transformace do souřadnic obrazovky
function hiPlace(d,x,y,w,h){const px=Math.floor(x*d),py=Math.floor(y*d),cw=Math.ceil((x+w)*d)-px,ch=Math.ceil((y+h)*d)-py,m=Math.ceil(8*d);
 if(HI.d!==d||cw>HC.width||ch>HC.height||cw<HC.width-4*m||ch<HC.height-4*m){HI.d=d;hiSize(HC,d,cw+m,ch+m)}
 HI.px=px;HI.py=py;HI.x=px/d;HI.y=py/d;HI.h=h;hiMove(HI.x,HI.y);
 HCX.setTransform(1,0,0,1,0,0);HCX.globalCompositeOperation="source-over";HCX.globalAlpha=1;HCX.clearRect(0,0,HC.width,HC.height);HCX.setTransform(d,0,0,d,-px,-py)}
// velikost ostrého plátna: aspoň w × h fyzických pixelů, CSS velikost v celých px a bitmapa = CSS × d (při celém DPR přesně),
// takže se plátno skládá 1:1 (zlomková CSS velikost se zaokrouhlí na 1/64 px a celé plátno by se převzorkovalo = rozmazalo)
function hiSize(c,d,w,h){const cw=Math.ceil(w/d),ch=Math.ceil(h/d);c.width=Math.round(cw*d);c.height=Math.round(ch*d);c.style.width=cw+"px";c.style.height=ch+"px"}
function hiFree(sY,d,L){const up=Math.ceil(Math.max(L*.72,120)+6);hiPlace(d,0,sY-up,W,up+Math.ceil(Math.max(L*.24+10,160)))}
// obdélník v souřadnicích lodi natočený o r kolem (bx, by) → ohraničení na obrazovce [x0, y0, x1, y1]
function hiBox(u0,v0,u1,v1,bx,by,r){const c=Math.cos(r),s=Math.sin(r);let x0=1e9,y0=1e9,x1=-1e9,y1=-1e9;
 for(const u of[u0,u1])for(const v of[v0,v1]){const x=bx+u*c-v*s,y=by+u*s+v*c;if(x<x0)x0=x;if(x>x1)x1=x;if(y<y0)y0=y;if(y>y1)y1=y}return[x0,y0,x1,y1]}
function hiRigid(t,d,L,sY){const bk=Math.round(L*2)+"|"+DAY.k+"|"+d+"|"+BOATNAME+"|"+HI.fk+"|"+S.sc0;
 if(HI.rk!==bk||Math.abs(S.r-HI.r)*L*.65*d>1.5*Math.max(1,frameAvg/16.7)){
  // celé plátno: loď natočená o aktuální náklon, nakreslená vektorově přímo do mřížky displeje (HB), potápěč v témže náklonu (HDC)
  HI.rk=bk;HI.r=S.r;HI.bx=S.bx;HI.by=S.by;const[x0,y0,x1,y1]=hiBox(-L*.62-2,-L*.64-2,L*.62+2,L*.2+2,S.bx,S.by,S.r);
  hiPlace(d,x0,y0,x1-x0,y1-y0);hiBase(d,L);if(!hiDiver(t,d,L))hiDvAt(L);hiPaint(t,d,L,null)}
 else{// jinak se plátno jen posune s lodí po celých fyzických pixelech; potápěč po obnovení (jen jeho obdélník)
  hiMove((HI.px+Math.round((S.bx-HI.bx)*d))/d,(HI.py+Math.round((S.by-HI.by)*d))/d);
  if(hiDiver(t,d,L))hiPaint(t,d,L,[HI.dx,HI.dy,HI.dx+HI.dw,HI.dy+HI.dh])}
 // vlající vlajka: v každém snímku jen její obdélník
 const[f0,g0,f1,g1]=hiBox(L*.12-4,-L*.52-6,L*.24+4,-L*.435+6,HI.bx,HI.by,HI.r);
 hiPaint(t,d,L,[Math.floor(f0*d)-HI.px-1,Math.floor(g0*d)-HI.py-1,Math.ceil(f1*d)-HI.px+1,Math.ceil(g1*d)-HI.py+1]);
 // pěna u trupu, pěna a odlesky světel na vodě: tenký pás kolem čáry vody nad lodí, v každém snímku přesně podle vln
 const wx=Math.floor((S.bx-L*.66-12)*d),wy=Math.floor((sY-L*.04-14)*d),ww=Math.ceil((S.bx+L*.66+12)*d)-wx,wh=Math.ceil((sY+28)*d)-wy;
 if(ww>HW.width||wh>HW.height||ww<HW.width-30*d||wh<HW.height-20*d){hiSize(HW,d,ww+6*d,wh+4*d);HI.wtf=""}
 const wt=`translate3d(${wx/d}px,${wy/d}px,0)`;if(wt!==HI.wtf){HI.wtf=wt;HW.style.transform=wt}
 HWX.setTransform(1,0,0,1,0,0);HWX.globalCompositeOperation="source-over";HWX.globalAlpha=1;HWX.clearRect(0,0,HW.width,HW.height);HWX.setTransform(d,0,0,d,-wx,-wy);
 onHi(HWX,-wx/d,-wy/d,()=>{cx.save();cx.translate(S.bx,S.by);cx.rotate(S.r);hullFoam(t,L);cx.restore();deckWater(t,sY);lightsOnWater(t,sY)})}
// HB = natočená loď bez vlajky a potápěče v pixelech #deck (stejná velikost, mřížka 1:1): kreslí se vektorově jen při celém
// překreslení, částečná překreslení (vlajka, potápěč) z ní jen kopírují pixely 1:1 – nic se nepřevzorkovává ani nezvětšuje
function hiBase(d,L){if(HB.width!==HC.width||HB.height!==HC.height){HB.width=HC.width;HB.height=HC.height}
 HBX.setTransform(1,0,0,1,0,0);HBX.globalCompositeOperation="source-over";HBX.globalAlpha=1;HBX.clearRect(0,0,HB.width,HB.height);HBX.setTransform(d,0,0,d,-HI.px,-HI.py);
 onHi(HBX,-HI.x,-HI.y,()=>{cx.save();cx.translate(HI.bx,HI.by);cx.rotate(HI.r);boatBody(L);cx.restore()});
 const tn=DAY.P.t;if(tn[3]>.02){HBX.setTransform(1,0,0,1,0,0);HBX.globalCompositeOperation="source-atop";HBX.globalAlpha=tn[3];HBX.fillStyle=rgbA(tn,1);HBX.fillRect(0,0,HB.width,HB.height);HBX.globalCompositeOperation="source-over";HBX.globalAlpha=1}}
// překreslení #deck (celé, nebo jen obdélníku b = [x0, y0, x1, y1] ve fyzických pixelech plátna): loď z HB, vlajka a světla
// vektorově v náklonu z posledního celého překreslení, potápěč z HDC – obě bitmapy na celých pixelech 1:1
function hiPaint(t,d,L,b){HCX.save();HCX.setTransform(1,0,0,1,0,0);HCX.imageSmoothingEnabled=false; // kopie 1:1 bez vyhlazování
 if(b){const x=Math.max(0,b[0]),y=Math.max(0,b[1]),w=Math.min(HC.width,b[2])-x,h=Math.min(HC.height,b[3])-y;if(w<=0||h<=0){HCX.restore();return}
  HCX.beginPath();HCX.rect(x,y,w,h);HCX.clip();HCX.clearRect(x,y,w,h);HCX.drawImage(HB,x,y,w,h,x,y,w,h)}
 else{HCX.clearRect(0,0,HC.width,HC.height);HCX.drawImage(HB,0,0)}
 HCX.setTransform(d,0,0,d,-HI.px,-HI.py);HCX.imageSmoothingEnabled=true; // záře světel jsou zvětšené měkké sprity
 onHi(HCX,-HI.x,-HI.y,()=>{cx.translate(HI.bx,HI.by);cx.rotate(HI.r);boatFlag(t,L);boatLamps(t,L,true)});
 HCX.setTransform(1,0,0,1,0,0);HCX.imageSmoothingEnabled=false;HCX.drawImage(HDC,0,0,HI.dw,HI.dh,HI.dx,HI.dy,HI.dw,HI.dh);
 HCX.restore()}
/* sedící potápěč (nasvícený podle denní doby) se záďovým světlem a čelovkou, 10× za sekundu (pomalé pohupování a dech):
   kreslí se vektorově rovnou v náklonu lodi do HDC, jehož pixely leží na mřížce #deck (HI.dx, HI.dy = levý horní roh
   v pixelech #deck, HI.dw × HI.dh = použitá část), takže se do #deck jen kopíruje 1:1. Při celém překreslení lodi mezi
   obnoveními se HDC jen posune s místem sedu po celých pixelech (hiDvAt; náklon se do další obnovy liší o setiny stupně).
   Jen obdélník kolem potápěče, večer a v noci i s kuželem čelovky. Vrací, zda se obnovil. */
// místo sedu na zádi ve fyzických pixelech obrazovky při aktuální poloze a náklonu #deck
const hiSeat=(L,d)=>{const[a,b]=rot2(-L*.455,-L*.16,HI.r);return[(HI.bx+a)*d,(HI.by+b)*d]};
function hiDvAt(L){const d=HI.d,[x,y]=hiSeat(L,d);HI.dx=Math.round(HI.ax+x)-HI.px;HI.dy=Math.round(HI.ay+y)-HI.py}
function hiDiver(t,d,L){const night=DAY.lights>.02||DAY.lamp>.02,L1=L*.16,sc=S.sc0,dk=HI.rk+"|"+night;
 if(HI.dk===dk&&t-HI.dt<=100&&t>=HI.dt)return false;HI.dt=t;HI.dk=dk;
 let u0=-L*.56-6,v0=-L*.38-6,u1=-L*.23+6,v1=L*.02+6;
 if(night){const rot=-Math.PI/2,[x,y]=fromHip(-L*.455,-L1-1,rot,sc),[lx,ly]=lampAt({x,y,sc,rot,P:SEAT_P(0)});
  u0=Math.min(u0,lx-14,-L*.51-2);v0=Math.min(v0,ly-42,-L*.28-2);u1=Math.max(u1,lx+78);v1=Math.max(v1,ly+42)}
 const[X0,Y0,X1,Y1]=hiBox(u0,v0,u1,v1,HI.bx,HI.by,HI.r),dx=HI.dx=Math.floor(X0*d)-HI.px,dy=HI.dy=Math.floor(Y0*d)-HI.py,w=HI.dw=Math.ceil(X1*d)-HI.px-dx,h=HI.dh=Math.ceil(Y1*d)-HI.py-dy;
 {const[sx,sy]=hiSeat(L,d);HI.ax=HI.px+dx-sx;HI.ay=HI.py+dy-sy} // levý horní roh HDC vůči místu sedu (pro hiDvAt)
 if(w>HDC.width||h>HDC.height||w<HDC.width-60*d||h<HDC.height-60*d){HDC.width=w+Math.ceil(10*d);HDC.height=h+Math.ceil(10*d)} // se zásobou, ať se při houpání nealokuje
 HDX.setTransform(1,0,0,1,0,0);HDX.globalCompositeOperation="source-over";HDX.globalAlpha=1;HDX.clearRect(0,0,HDC.width,HDC.height);HDX.setTransform(d,0,0,d,-(HI.px+dx),-(HI.py+dy));
 // potápěč, přes jeho pixely nasvícení podle denní doby, záďové světlo pod potápěče a čelovka (vše v souřadnicích lodi)
 const rot=-Math.PI/2+Math.sin(t/1900)*.03,[x,y]=fromHip(-L*.455,-L1-1,rot,sc),P=SEAT_P(t),tn=DAY.P.t[3];
 onHi(HDX,-(HI.px+dx)/d,-(HI.py+dy)/d,()=>{cx.save();cx.translate(HI.bx,HI.by);cx.rotate(HI.r);
  cx.save();cx.translate(x,y);cx.scale(sc,sc);diver(0,0,t,rot,P);cx.restore();
  if(tn>.02){cx.save();cx.setTransform(1,0,0,1,0,0);cx.globalCompositeOperation="source-atop";cx.globalAlpha=tn;cx.fillStyle=skySprites().tint;cx.fillRect(0,0,w,h);cx.restore()}
  sternLight(L,true);if(DAY.lamp>.02){const[lx,ly,la]=lampAt({x,y,sc,rot,P});deckLamp(t,lx,ly,la,DAY.lamp)}cx.restore()});
 return true}
// kreslí se potápěč na ostrou vrstvu? (vejde se i s okrajem vrstvy lit celý do pásu; na palubě je vždy na ní)
function dvOnHi(dv,dyp){if(!HI.on)return false;if(HI.rig)return true;const y=dv?dv.y:dyp,R=130*(dv?dv.sc:1);return y-R>=HI.y&&y+R<=HI.y+HI.h}
/* potápěč přes vrstvu lit: pod vodou ho zabarví voda (pohlcení), v mělčině po něm běží kaustiky, v hlubině je tmavý
   a nasvícený jen rozptýleným světlem vlastní čelovky; nad hladinou (na lodi) se kreslí přímo */
function drawDiver(t,dv,dxp,dyp,tilt,sY,deep,hx,hy){const x=dv?dv.x:dxp,y=dv?dv.y:dyp,sc=dv?dv.sc:1,under=y>sY+16&&S.m!=="deck";
 const fn=dv?()=>{cx.save();cx.translate(dv.x,dv.y);cx.scale(dv.sc,dv.sc);diver(0,0,t,dv.rot,dv.P);cx.restore()}:()=>diver(dxp,dyp,t,tilt);
 if(!under||Q<1){const R=130*sc,tn=DAY.P.t[3];
  // nad hladinou: nasvícení podle denní doby a večer rozsvícená čelovka; na palubě předkreslený potápěč, který se houpe s lodí
  if(S.m==="deck"&&dv)deckDiver(t,R,tn);
  else if(!under&&tn>.02)lit(x-R,y-R,R*2,R*2,fn,c=>{c.globalAlpha=tn;c.fillStyle=skySprites().tint;c.fillRect(x-R,y-R,R*2,R*2)});
  else fn();
  if(dv&&!under&&DAY.lamp>.02){const[lx,ly,la]=lampAt(dv);deckLamp(t,lx,ly,la,DAY.lamp)}return}
 const R=130*sc,tk=Math.min(.36,depth/520)+.05,ca=depth<120?(1-depth/120)*.42:0,dk=deep*.45;
 lit(x-R,y-R,R*2,R*2,fn,c=>{c.globalAlpha=tk;c.fillStyle=rgb(colT(depth+30));c.fillRect(x-R,y-R,R*2,R*2);
  if(ca>0)causticFill(c,x-R,y-R,R*2,R*2,ca,t,sY);
  if(dk>0){c.globalAlpha=dk;c.fillStyle="#020812";c.fillRect(x-R,y-R,R*2,R*2);c.globalAlpha=deep*.5;c.translate(hx,hy);
   c.fillStyle=gcache("dspill",()=>{const g=c.createRadialGradient(0,0,0,0,0,80);g.addColorStop(0,"rgba(255,246,220,.55)");g.addColorStop(1,"rgba(255,246,220,0)");return g});c.fillRect(-80,-80,160,160)}})}
/* barva okrajů podle scény (nahoře obloha nebo voda): theme-color a pozadí html – podle nich prohlížeč obarví status bar a lištu
   (Safari před iOS 26, Chrome, přidaná na plochu); jen při změně a nejvýš 2,5× za sekundu, žádné čtení pixelů z plátna */
const THM=document.querySelector('meta[name="theme-color"]'),SKO=[0,.45,.8,.95,1];let EDT=-1e9,EDK="";
function edgeTint(t,sY,dD){if(t-EDT<400)return;EDT=t;let c;
 if(sY>vTop+2){const s=DAY.P.s,o=sat(1-(sY-S.band)/H,0,1);let i=1;while(i<4&&o>SKO[i])i++;const f=sat((o-SKO[i-1])/(SKO[i]-SKO[i-1]),0,1);c=s[i-1].map((v,j)=>v+(s[i][j]-v)*f)}
 else{const w=colT(Math.max(0,depth-160)),k=(1-.84*dD)*.88;c=w.map(v=>v*k)}
 const hx="#"+c.map(v=>(sat(Math.round(v),0,255)|0).toString(16).padStart(2,"0")).join("");if(hx===EDK)return;EDK=hx;
 if(THM)THM.setAttribute("content",hx);document.documentElement.style.backgroundColor=hx}
function draw(t){const dt=draw.rs?(draw.rs=0,16):Math.min(t-lastT,50)||16,t0=performance.now();lastT=t;frameAvg=frameAvg*.95+dt*.05;
 // adaptivní kvalita: při dlouhodobě pomalých snímcích (průměr nad 24 ms aspoň 1,5 s – ne kvůli jednomu záškubu) sníží
 // (méně ryb, částic a efektů), po 15 s plynulého běhu ji (nejvýš dvakrát) zase vrátí; QS přechod rozloží do ~1,5 s
 if(t>8000&&t>draw.cool){if(frameAvg>24&&Q>0){if((draw.bad+=dt)>1500){Q--;SBK=0;draw.good=0;draw.bad=0;coolQ(t)}}
  else{draw.bad=0;if(Q<Q0&&draw.ups<2){if(frameAvg<17.4){if((draw.good+=dt)>15000){Q++;draw.ups++;draw.good=0;if(Q===Q0)SBK=MOBILE?0:1;coolQ(t)}}else draw.good=0}}}
 if(QS!==Q){QS+=(Q-QS)*Math.min(1,dt/500);if(Math.abs(QS-Q)<.01)QS=Q}
 const prev=depth;if(S.m==="asc"){S.e+=dt;depth=S.aD*(1-eIO(seg(S.e,0,S.aT)));if(S.e>=S.aT){depth=0;S.m="surf";S.e=0;S.s0=null;S.pop=false}}else depth+=(target-depth)*(RM?1:Math.min(1,dt/ease));const v=depth-prev;
 while(KICK.n>0&&t>=KICK.next){kick=1;KICK.n--;KICK.next+=130}
 kick=Math.max(0,kick-dt/1400);hurt=Math.max(0,hurt-dt/700);if(S.m!=="deck"&&depth<400)cauGen();LF.bud=2;LF.nb=1;
 // potápěč v prostoru mezi HUD a kartou; svět je kotvený k dyS, potápěč se vůči němu vznáší a pohybuje (DV.dy)
 const g0=geo(),freeTop=vTop+Math.max(66,SAT+54),freeBot=vTop+Math.max(g0.top,140);const playing=g0.play;const want=playing?Math.min(vTop+g0.top+g0.h+95,vTop+vH-70):Math.max(freeTop+40,Math.min(freeTop+(freeBot-freeTop)*.42,vTop+230));dyS+=(want-dyS)*Math.min(1,dt/350);
 const swim=S.m==="dive"||S.m==="asc";
 tiltV+=((dt>0?v/dt*1000:0)-tiltV)*Math.min(1,dt/220); // rychlost klesání v m/s, vyhlazená (stejně při 60 i 120 Hz)
 const tilt0=.16+Math.sin(t/1300)*.05*(1-DV.hover*.6)+Math.max(-.4,Math.min(tiltV*.0005,.55))+kick*.22-(target<depth-5?1:0);
 diverAnim(t,dt,tiltV,swim,tilt0);
 const tilt=tilt0+DV.dTilt,dxp=W*.5+Math.sin(t/3100)*W*.04,dyp=dyS+Math.sin(t/900)*5*(1-DV.hover*.5)+DV.dy;
 const sY=sceneStep(t,dt,dxp,dyp,tilt),co=S.co,dco=co-S.coP;S.coP=co;
 if(dco)for(const b of bub){b.y+=dco;if(b.y0!==undefined)b.y0+=dco}
 const mp=H/900,yOf=d=>dyS+40+(d-depth)*mp+co,yFar=d=>dyS+40+(d-depth)*mp*.45+co*.45,wdy=-v*mp+dco;
 cx.fillStyle=waterG(colT(Math.max(0,depth-160)),colT(depth+300),colT(depth+750));cx.fillRect(0,0,W,H);
 // na palubě (úvod, konec hry) kryje vodu karta: při nižší kvalitě bez vzdálené krajiny a paprsků (lk = jejich viditelnost)
 const lk=S.m==="deck"?qf(2):1;
 if(lk>0){farScenery(t,yFar,sY,lk);farLife(t,yFar,sY,lk)} // vzdálené hřbety a siluety velryb a žraloků v oparu
 snowLayer(SNOW[0],t,dt,wdy,sY,0);
 if(lk>0)godRays(t,sY,lk);
 scenery(t,yOf,sY); // útes, stěny, vraky, průduchy, dno a příkop (za živočichy)
 cx.font="600 11px -apple-system,Inter,sans-serif";cx.textBaseline="middle";
 for(let m=Math.max(500,Math.floor((depth-500)/500)*500);m<depth+900;m+=500){const y=yOf(m);if(y<0||y>H)continue;cx.strokeStyle="rgba(255,255,255,.12)";cx.setLineDash(DASH);cx.beginPath();cx.moveTo(0,y);cx.lineTo(W*.22,y);cx.stroke();cx.setLineDash(NODASH);cx.fillStyle="rgba(255,255,255,.35)";cx.fillText(mLabel(m),10,y-9)}
 const deep=Math.min(1,Math.max(0,(depth-600)/1800));
 // noc (src/obloha.js): pod hladinou tma a čelovka už od hladiny (camU = jak moc je kamera pod vodou), víc bioluminiscence
 const camU=sat((vTop+80-sY)/150,0,1),dD=Math.max(deep,DAY.wd*.5*camU),lampK=Math.max(deep,DAY.lamp*camU),bio=Math.max(deep,DAY.wd*.65);
 // živočichové (hejna uhýbají potápěči: poloha hlavy a vektor k ploutvím)
 DIV.on=S.m==="dive";DIV.x=dxp;DIV.y=dyp;DIV.sp=Math.abs(tiltV);{const[a,b]=rot2(-75,0,tilt);DIV.bx=a;DIV.by=b}
 lifeFrame(t,dt,yOf,sY,S.m==="dive"||S.m==="roll",Q>=1&&depth<230?(1-depth/230)*.5:0);
 snowLayer(SNOW[1],t,dt,wdy,sY,deep);
 // čelovka: při plavání z pózy v draw, při seskoku a výstupu na loď z pózy scény (S.dv)
 const sdv=S.dv,LA=sdv?lampAt(sdv):null,[hx,hy]=LA||head(dxp,dyp,tilt),bx0=sdv?sdv.x:dxp,by0=sdv?sdv.y:dyp;
 // tma v hlubině s kuželem čelovky (poloviční rozlišení); gradienty jsou uložené a posouvají se na hlavu / tělo potápěče
 if(dD>0){dx.globalCompositeOperation="copy";dx.fillStyle="rgb(0,3,10)";dx.globalAlpha=.84*dD;dx.fillRect(0,0,W,H);dx.globalAlpha=Math.min(1,lampK/dD);dx.globalCompositeOperation="destination-out";
  const ang=(LA?LA[2]:tilt+.32+DV.look*.8)+Math.sin(t/2300)*.08,len=Math.max(W,H)*.8,spr=.34;dx.save();dx.translate(hx,hy);dx.fillStyle=gcache("lamp"+len,()=>{const lg=dx.createRadialGradient(0,0,0,0,0,len);lg.addColorStop(0,"rgba(0,0,0,1)");lg.addColorStop(.5,"rgba(0,0,0,.78)");lg.addColorStop(1,"rgba(0,0,0,0)");return lg});dx.beginPath();dx.moveTo(0,0);dx.arc(0,0,len,ang-spr,ang+spr);dx.closePath();dx.fill();dx.restore();
  dx.save();dx.translate(bx0,by0);dx.fillStyle=gcache("halo",()=>{const hg=dx.createRadialGradient(0,0,0,0,0,130);hg.addColorStop(0,"rgba(0,0,0,.92)");hg.addColorStop(1,"rgba(0,0,0,0)");return hg});dx.beginPath();dx.arc(0,0,130,0,7);dx.fill();dx.restore();
  dx.globalAlpha=1;cx.drawImage(dk,0,0,W,H);
  if(lampK>.01){cx.save();cx.globalCompositeOperation="lighter";cx.translate(hx,hy);cx.globalAlpha=lampK;cx.fillStyle=gcache("beam"+len,()=>{const g=cx.createRadialGradient(0,0,0,0,0,len*.85);g.addColorStop(0,"rgba(225,250,255,.17)");g.addColorStop(1,"rgba(225,250,255,0)");return g});cx.beginPath();cx.moveTo(0,0);cx.arc(0,0,len*.85,ang-spr*.8,ang+spr*.8);cx.closePath();cx.fill();
  cx.fillStyle="#fff";for(let i=0;i<(Q>=1?16:8);i++){const a=ang+(((i*.37)%1)-.5)*spr*1.4,r=((t/40+i*61)%(len*.7))+30;cx.globalAlpha=.35*lampK*(1-r/(len*.7));cx.beginPath();cx.arc(Math.cos(a)*r,Math.sin(a)*r,1.2,0,7);cx.fill()}cx.restore()}}
 if(bio>.05){cx.save();cx.globalCompositeOperation="lighter";cx.globalAlpha=bio*.55;for(const c of["#8ff7ff","#a9ffcf"]){cx.fillStyle=c;cx.beginPath();for(const p of glowP){if(p.c!==c||Math.sin(t/700+p.p)<0)continue;const x=p.x*W,y=((p.y-depth/4000)%1+1)%1*H;cx.moveTo(x+1.7,y);cx.arc(x,y,1.7,0,7)}cx.fill()}cx.restore();cx.globalAlpha=1}
 lifeGlow(t,bio); // bioluminiscence přes tmu (v noci i v mělčině)
 if(swim){const[fx,fy]=finTip(dxp,dyp,tilt,1);plankton(t,dt,fx,fy,bio);diverLook(hx,hy,tilt,dt)}else DV.look=smooth(DV.look,0,dt/400);
 // dech: shluky bublin z výdechového ventilu při výdechu, jen pod vodou
 const dv=S.dv;let mx,my;if(dv){const[a,b]=rot2(38.8*DSC*dv.sc,5.5*DSC*dv.sc,dv.rot);mx=dv.x+a;my=dv.y+b}else[mx,my]=mouth(dxp,dyp,tilt);
 breathe(mx,my,my>sY+12&&S.m!=="deck",dt);bubbles(t,dt,sY);
 if(sY>-90)surfaceLayer(t,sY);
 hiBegin(sY>-90,sY,t);const dHi=dvOnHi(dv,dyp);
 if(RIV.length&&S.m==="dive"&&g0.play)rivals(t,dt,dxp,dyS); // duchové soupeřů ve výzvě (za hráčem)
 if(!dHi)drawDiver(t,dv,dxp,dyp,tilt,sY,dD,hx,hy);
 snowLayer(SNOW[2],t,dt,wdy,sY,deep); // blízké rozostřené vločky před potápěčem
 if(sY>-120){splashFx(t,dt,sY);if(!HI.on)splashTop(sY)}
 afterDark(t,lampK,swim,hx,hy,yOf,sY); // popisky zón, záře čelovky, světélkování za Mariánským příkopem
 if(lampK>.05&&swim){cx.save();cx.globalCompositeOperation="lighter";cx.fillStyle="rgba(255,250,220,.95)";cx.beginPath();cx.arc(hx,hy,2.6,0,7);cx.fill();cx.restore()}
 cx.save();cx.globalCompositeOperation="lighter";for(let i=sparks.length-1;i>=0;i--){const s=sparks[i];s.x+=s.vx*dt/16;s.y+=s.vy*dt/16;s.vy+=.02*dt/16.67;s.l-=dt/950;if(s.l<=0){sparks.splice(i,1);continue}cx.globalAlpha=s.l;cx.fillStyle=s.c;cx.shadowBlur=12;cx.shadowColor=s.c;cx.beginPath();cx.arc(s.x,s.y,s.r*s.l+.4,0,7);cx.fill()}cx.restore();
 cx.globalAlpha=.22*Math.min(1,Math.max(.25,(vTop-sY)/H))+Math.max(deep*.3,DAY.wd*.12*camU);cx.drawImage(VIG,0,0,W,H);cx.globalAlpha=1;
 // seskok, výstup, šplouchnutí: loď, potápěč nad hladinou a pěna ostře v pásu kolem hladiny (HI)
 if(HI.on&&!HI.rig)onHi(HCX,-HI.x,-HI.y,()=>{deckLayer(t,sY);if(dHi)drawDiver(t,dv,dxp,dyp,tilt,sY,dD,hx,hy);splashTop(sY)});
 // HUD: text hloubky se přepíše jen při změně (formátování čísla i zápis do DOM stojí čas)
 const dr=Math.round(depth);if(dr!==hudD){hudD=dr;dmEl.textContent=fmt(dr)}
 edgeTint(t,sY,dD);
 // předehřátí spritů (ryby, krajina mělčiny, duchové soupeřů): nejvýš jeden kus za snímek, ne během seskoku a výstupu
 // a jen ve snímku, který má rezervu (zařízení stíhá – průměr snímku pod 20 ms – a kreslení trvalo do 6 ms); jinak nejvýš
// jednou za 100 ms, ať pomalé zařízení nezatíží, ale předehřátí úplně nevynechá
 // Až je hotové, dopočítají se na palubě i snímky kaustik (cauGen), které by jinak běžely v prvních sekundách ponoru – ty se
// ale počítají po kouscích, takže záškub nedělají a jdou až nakonec.
 if((S.m==="deck"||S.m==="dive")&&t>2500&&(frameAvg<20&&performance.now()-t0<6||t-WARM.t>100)){WARM.t=t;if(!warmStep()&&S.m==="deck"&&cauN<CF)cauGen()}
 if(FPS)fpsMeter(t,performance.now()-t0);
 requestAnimationFrame(draw)}
const FPS=/[?&]fps\b/.test(location.search);let fpsEl=null,fpsN=0,fpsT0=0,fpsMax=0,fpsJs=0;
function fpsMeter(t,js){if(!fpsEl){fpsEl=document.createElement("div");fpsEl.style.cssText="position:fixed;left:8px;bottom:8px;z-index:9;font:600 11px/1.3 ui-monospace,monospace;color:#fff;background:rgba(0,0,0,.55);padding:4px 7px;border-radius:7px;pointer-events:none;white-space:pre";document.body.appendChild(fpsEl);fpsT0=t}
 fpsN++;fpsJs+=js;fpsMax=Math.max(fpsMax,t-(fpsMeter.l||t));fpsMeter.l=t;
 if(t-fpsT0>=1000){fpsEl.textContent=`${Math.round(fpsN*1000/(t-fpsT0))} fps · max ${Math.round(fpsMax)} ms\n${tt("fps.draw")} ${(fpsJs/fpsN).toFixed(1)} ms · Q${Q}`;fpsN=0;fpsJs=0;fpsMax=0;fpsT0=t}}
let hudD=-1;const dmEl=$("dm"),DASH=[3,6],NODASH=[];
const MLB=new Map();const mLabel=m=>{let s=MLB.get(m);if(!s){s=nf(m)+" m";MLB.set(m,s)}return s};
// při změně jazyka: nové popisky hloubky a zón (čísla podle jazyka)
LANG_HOOKS.push(()=>{MLB.clear();hudD=-1});
// střed karty z cache rozložení geo(): čtení offsetLeft/offsetTop hned po změně DOM by vynutilo přepočet layoutu
function burst(c,n){if(RM)return;const g=geo(),x=g.l+g.w/2,y=vTop+g.top+60;for(let i=0;i<n;i++){const a=Math.random()*Math.PI*2,s=Math.random()*4+1.5;sparks.push({x,y,vx:Math.cos(a)*s,vy:Math.sin(a)*s-2,r:Math.random()*2.6+1,l:1,c})}}
