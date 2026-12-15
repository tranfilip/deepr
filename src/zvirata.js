// Deepr – živočichové oceánu: ryby z předkreslených spritů (8 fází vlnění těla od hlavy k ocasu), hejna s chováním boids
// (soudržnost, zarovnání, odstup, rozestoupení kolem potápěče), samotáři s plynulým zatáčením a změnami rychlosti, větší zvířata
// kreslená cestami s uloženými gradienty, bioluminiscence (aditivní záře ze spritů po ztmavení hlubiny) a vzdálené siluety.
// Navazuje na src/vykreslovani.js (cx, W, H, DPR, Q, RM, gcache, depth, col …); kreslí se z draw přes lifeFrame / lifeGlow / farLife.

/* ---------- společné ---------- */
const TAU=Math.PI*2,clp=(v,a,b)=>v<a?a:v>b?b:v,newCv=(w,h)=>{const c=document.createElement("canvas");c.width=Math.max(1,Math.ceil(w));c.height=Math.max(1,Math.ceil(h));return c};
// lokální soustava živočicha: poloha, natočení a, směr f (−1…1; při obratu se tělo zúží jako při otočení ve 3D), měřítko s.
// BX/BY = posun vrstvy (lit), aby šlo kreslit stejným kódem na plátno i do vrstvy
function pose(x,y,a,f,s){const c=Math.cos(a)*s,n=Math.sin(a)*s;cx.setTransform(DPR*c*f,DPR*n*f,-DPR*n,DPR*c,DPR*(x+BX),DPR*(y+BY))}
const unpose=()=>cx.setTransform(DPR,0,0,DPR,DPR*BX,DPR*BY);
const face=f=>f<0?Math.min(-.14,f):Math.max(.14,f);
// záře (bioluminiscence, čelovka): radiální sprite pro každou barvu, kreslí se jen drawImage v režimu "lighter"
const GLS=new Map();function glowSpr(c){let s=GLS.get(c);if(s)return s;s=newCv(64,64);const b=s.getContext("2d"),g=b.createRadialGradient(32,32,0,32,32,32);
 g.addColorStop(0,"rgba(255,255,255,1)");g.addColorStop(.14,`rgba(${c},1)`);g.addColorStop(.38,`rgba(${c},.32)`);g.addColorStop(.7,`rgba(${c},.08)`);g.addColorStop(1,`rgba(${c},0)`);b.fillStyle=g;b.fillRect(0,0,64,64);GLS.set(c,s);return s}
function glow(x,y,r,c,a){if(a<=.01)return;cx.globalAlpha=Math.min(1,a);cx.drawImage(glowSpr(c),x-r,y-r,r*2,r*2)}
// pohlcení světla: barvy předkreslených ryb se podle hloubky jejich výskytu smíchají s barvou vody (červená mizí první)
const tintOf=d=>d<8?0:Math.min(.55,d/260*.42+.06);

/* ---------- tělo ryby: obrys podél páteře s postupující vlnou (od hlavy k ocasu, amplituda roste k ocasu) ---------- */
// S: h poloviční výška / délka, p poloha nejvyšší části, nose tvar hlavy (<1 tupá), ped šířka ocasního násadce, amp amplituda, up/dn hřbet/břicho
function bodyPath(c,L,S,ph){const n=18,A=L*(S.amp||.045),p=S.p||.35,ped=S.ped||.2,nz=S.nose||.6,up=S.up||1,dn=S.dn||1,end=S.end||.9,kw=S.kw||5.2;
 const half=s=>L*S.h*(s<p?Math.pow(Math.sin(Math.PI/2*s/p),nz):1-(s-p)/(end-p)*(1-ped)),wv=s=>A*s*s*Math.sin(ph-s*kw);
 const T=[],B=[];for(let i=0;i<=n;i++){const s=i/n*end,x=L*(.5-s),w=wv(s),h=half(s);T.push(x,w-h*up);B.push(x,w+h*dn)}
 c.beginPath();c.moveTo(T[0],T[1]);for(let i=2;i<T.length-2;i+=2)c.quadraticCurveTo(T[i],T[i+1],(T[i]+T[i+2])/2,(T[i+1]+T[i+3])/2);c.lineTo(T[T.length-2],T[T.length-1]);
 c.lineTo(B[B.length-2],B[B.length-1]);for(let i=B.length-4;i>0;i-=2)c.quadraticCurveTo(B[i],B[i+1],(B[i]+B[i-2])/2,(B[i+1]+B[i-1])/2);c.lineTo(B[0],B[1]);c.closePath();
 return{half,wv,L,end,top:s=>wv(s)-half(s)*up,bot:s=>wv(s)+half(s)*dn,x:s=>L*(.5-s),
  // ocasní násadec: poloha a úhel páteře na konci těla; f = zkrácení ploutve, když se ocas při záběru stáčí k nám / od nás
  tail:()=>{const s=end,x=L*(.5-s),y=wv(s),a=Math.atan2(wv(s)-wv(s-.05),-L*.05);return{x,y,a:a-Math.PI,h:half(s),f:.5+.5*Math.abs(Math.cos(ph-s*kw))}}}}
// ocasní ploutev v soustavě násadce (míří do −x): fork vidlicová, lun srpovitá, trunc rovná, round zaoblená
function tailFin(c,T,L,kind,tl,th){c.save();c.translate(T.x,T.y);c.rotate(T.a);const l=L*tl*T.f,h=L*th,h0=T.h;c.beginPath();c.moveTo(1,-h0);
 if(kind==="fork"||kind==="lun"){const nt=kind==="lun"?.25:.42;c.quadraticCurveTo(-l*.45,-h0-h*.3,-l,-h);c.quadraticCurveTo(-l*nt*1.3,-h*.3,-l*nt,0);c.quadraticCurveTo(-l*nt*1.3,h*.3,-l,h);c.quadraticCurveTo(-l*.45,h0+h*.3,1,h0)}
 else if(kind==="round"){c.bezierCurveTo(-l*.6,-h*1.1,-l*1.25,-h*.6,-l*1.1,0);c.bezierCurveTo(-l*1.25,h*.6,-l*.6,h*1.1,1,h0)}
 else{c.quadraticCurveTo(-l*.5,-h*.7,-l,-h);c.quadraticCurveTo(-l*.9,0,-l,h);c.quadraticCurveTo(-l*.5,h*.7,1,h0)}
 c.closePath();c.fill();c.restore()}
// ploutev na hřbetě / břiše: s0–s1 základna, ht výška (záporná = dolů)
function finAt(c,P,s0,s1,ht,sk){const L=P.L,a=ht<0?P.bot:P.top,x0=P.x(s0),x1=P.x(s1),pk=s0+(s1-s0)*(sk||.3);c.beginPath();c.moveTo(x0,a(s0));
 c.quadraticCurveTo(P.x(pk)+L*.02,a(pk)-ht*L*1.15,P.x(pk+(s1-s0)*.25),a(pk)-ht*L);c.quadraticCurveTo(P.x(s1)+L*.03,a(s1)-ht*L*.35,x1,a(s1));c.closePath();c.fill()}

/* ---------- druhy ryb ze spritů: L délka (px), g barvy shora dolů (tmavý hřbet, lesklý bok, světlé břicho), eye oko,
   ploutve dor/ana [s0, s1, výška], tail tvar, x vzor (pruhy, skvrny), pp fotofory [s, y] (svítí po setmění) ---------- */
const FSP={
 sardine:{L:22,h:.13,p:.36,g:[[0,"#1d4c74"],[.3,"#3f7fa8"],[.42,"#d5ebf4"],[.6,"#bcd4df"],[.78,"#f5fafc"]],eye:.075,tail:"fork",tl:.24,th:.12,fin:"rgba(200,222,235,.55)",dor:[.36,.5,.09],ana:[.66,.76,-.05],
  x:(b,P)=>{b.fillStyle="rgba(20,40,60,.55)";for(let i=0;i<5;i++){b.beginPath();b.arc(P.x(.25+i*.07),P.wv(.25+i*.07)-P.half(.25+i*.07)*.05,.75,0,TAU);b.fill()}}},
 anthias:{L:15,h:.2,p:.34,g:[[0,"#f2643f"],[.35,"#ff8f62"],[.55,"#ffb18c"],[.85,"#ffd9c6"]],eye:.09,iris:"#ffd36e",tail:"lun",tl:.34,th:.2,fin:"rgba(255,150,110,.75)",dor:[.2,.72,.12,.15],ana:[.62,.78,-.1],
  x:(b,P)=>{b.strokeStyle="rgba(190,120,255,.7)";b.lineWidth=.9;b.beginPath();b.moveTo(P.x(.05),P.wv(.05)+P.half(.05)*.2);b.lineTo(P.x(.3),P.wv(.3)+P.half(.3)*.55);b.stroke()}},
 ytang:{L:18,h:.4,p:.42,nose:1.05,up:1,dn:.95,g:[[0,"#f2c400"],[.4,"#ffe03a"],[1,"#fff27a"]],eye:.08,tail:"trunc",tl:.18,th:.2,fin:"rgba(255,215,40,.95)",dor:[.2,.82,.16,.4],ana:[.45,.82,-.14,.4],
  x:(b,P)=>{b.fillStyle="#fff";b.beginPath();b.ellipse(P.x(.84),P.wv(.84),1.1,.6,0,0,TAU);b.fill()}},
 btang:{L:21,h:.34,p:.42,nose:.95,g:[[0,"#163fa8"],[.5,"#2a6ff0"],[1,"#5aa6ff"]],eye:.08,tail:"trunc",tl:.2,th:.2,fin:"rgba(25,60,170,.95)",tailc:"#ffd21f",dor:[.18,.84,.1,.4],ana:[.45,.84,-.09,.4],
  x:(b,P)=>{b.fillStyle="#0a1430";b.beginPath();b.moveTo(P.x(.12),P.top(.12)+P.half(.12)*.5);b.quadraticCurveTo(P.x(.4),P.top(.4)-1,P.x(.78),P.top(.7)+P.half(.7)*.6);b.quadraticCurveTo(P.x(.45),P.top(.4)+P.half(.4)*.95,P.x(.2),P.top(.2)+P.half(.2)*.95);b.fill()}},
 clown:{L:14,h:.25,p:.35,nose:.5,g:[[0,"#e85a00"],[.45,"#ff7f1f"],[1,"#ffa04a"]],eye:.1,tail:"round",tl:.2,th:.15,fin:"rgba(255,120,30,.95)",dor:[.25,.75,.1,.35],ana:[.6,.8,-.09],edge:"#111",
  x:(b,P)=>{for(const[s,w]of[[.17,.07],[.48,.08],[.84,.045]]){b.fillStyle="#111";b.fillRect(P.x(s)-P.L*w/2-1,-P.L,P.L*w+2,P.L*2);b.fillStyle="#fff";b.fillRect(P.x(s)-P.L*w/2,-P.L,P.L*w,P.L*2)}}},
 bfly:{L:16,h:.42,p:.45,nose:1.2,g:[[0,"#fff0a6"],[.5,"#fff7d6"],[1,"#ffe066"]],eye:.07,tail:"trunc",tl:.16,th:.18,fin:"rgba(255,214,60,.95)",dor:[.2,.85,.12,.45],ana:[.5,.85,-.12,.4],
  x:(b,P)=>{b.fillStyle="#141414";b.fillRect(P.x(.12)-1.2,-P.L,2.4,P.L*2);b.strokeStyle="rgba(60,60,60,.35)";b.lineWidth=.5;b.beginPath();for(let i=0;i<5;i++){b.moveTo(P.x(.25+i*.12),-P.L*.3);b.lineTo(P.x(.45+i*.12),P.L*.3)}b.stroke();b.fillStyle="#1a1a1a";b.beginPath();b.arc(P.x(.7),P.top(.7)+P.half(.7)*.45,1.3,0,TAU);b.fill()}},
 barracuda:{L:62,h:.065,p:.42,nose:1.35,ped:.28,g:[[0,"#36505f"],[.32,"#6e8b9b"],[.44,"#e3edf1"],[.62,"#cdd9df"],[.85,"#f4f7f8"]],eye:.03,iris:"#e8e2c6",tail:"fork",tl:.17,th:.09,fin:"rgba(120,145,160,.85)",dor:[.38,.46,.07],ana:[.66,.74,-.05],amp:.035,kw:4,
  x:(b,P)=>{b.fillStyle="rgba(25,40,50,.45)";for(let i=0;i<17;i++){const s=.18+i*.04;b.beginPath();b.moveTo(P.x(s),P.top(s));b.lineTo(P.x(s+.03),P.top(s+.03));b.lineTo(P.x(s+.012),P.wv(s)-P.half(s)*.1);b.fill()}b.fillStyle="#111";for(const s of[.8,.84,.87]){b.beginPath();b.arc(P.x(s),P.wv(s)+P.half(s)*.3,.9,0,TAU);b.fill()}
   b.strokeStyle="rgba(20,30,40,.6)";b.lineWidth=.6;b.beginPath();b.moveTo(P.x(0)-1,P.wv(0)+.8);b.lineTo(P.x(.08),P.wv(.08)+P.half(.08)*.35);b.stroke()}},
 mackerel:{L:34,h:.11,p:.38,nose:.8,ped:.12,g:[[0,"#1d5f66"],[.3,"#2f8a8a"],[.43,"#bfe1e2"],[.6,"#d8e6ea"],[.85,"#f6f8f9"]],eye:.05,tail:"fork",tl:.24,th:.15,fin:"rgba(90,140,150,.8)",dor:[.32,.42,.08],ana:[.62,.7,-.05],kw:4.6,
  x:(b,P)=>{b.strokeStyle="rgba(5,25,30,.8)";b.lineWidth=1;b.beginPath();for(let i=0;i<13;i++){const s=.2+i*.052;b.moveTo(P.x(s),P.top(s));b.bezierCurveTo(P.x(s+.02),P.top(s)+P.half(s)*.35,P.x(s-.02),P.top(s)+P.half(s)*.6,P.x(s+.01),P.wv(s)-P.half(s)*.05)}b.stroke();
   b.fillStyle="rgba(200,230,90,.8)";for(let i=0;i<4;i++){const s=.74+i*.035;b.beginPath();b.moveTo(P.x(s),P.top(s));b.lineTo(P.x(s+.015),P.top(s)-1.4);b.lineTo(P.x(s+.025),P.top(s+.025));b.fill();b.beginPath();b.moveTo(P.x(s),P.bot(s));b.lineTo(P.x(s+.015),P.bot(s)+1.4);b.lineTo(P.x(s+.025),P.bot(s+.025));b.fill()}}},
 lantern:{L:15,h:.14,p:.3,nose:.5,g:[[0,"#14202c"],[.4,"#3e5468"],[.6,"#7e93a8"],[1,"#a9b8c8"]],eye:.12,iris:"#9fb8c8",tail:"fork",tl:.22,th:.12,fin:"rgba(90,110,130,.6)",dor:[.38,.52,.08],ana:[.6,.74,-.06],
  pp:[[.14,.7],[.24,.85],[.34,.9],[.44,.9],[.54,.85],[.64,.75],[.74,.6],[.3,.35]],ppc:"#9ff0ff",gl:"120,235,255"},
 hatchet:{L:15,h:.36,p:.22,nose:.45,ped:.12,up:.55,dn:1.35,g:[[0,"#3a4652"],[.25,"#9fb2c2"],[.45,"#e8f1f7"],[.75,"#cbd8e2"],[1,"#eef4f8"]],eye:.12,iris:"#cde8f0",tail:"fork",tl:.2,th:.1,fin:"rgba(190,210,225,.6)",dor:[.42,.55,.08],ana:[.6,.72,-.05],
  pp:[[.15,.92],[.22,.97],[.29,1],[.36,.98],[.43,.92],[.5,.82],[.6,.6]],ppc:"#a8f4ff",gl:"140,240,255",
  x:(b,P)=>{b.strokeStyle="rgba(255,255,255,.55)";b.lineWidth=.6;b.beginPath();b.moveTo(P.x(.15),P.wv(.15));b.lineTo(P.x(.6),P.wv(.6));b.stroke()}},
 dragon:{L:56,h:.06,p:.2,nose:.45,ped:.25,g:[[0,"#020305"],[.5,"#0b1016"],[1,"#18212b"]],eye:.035,iris:"#43516a",tail:"fork",tl:.12,th:.06,fin:"rgba(20,26,34,.85)",dor:[.78,.85,.05],ana:[.76,.84,-.05],amp:.06,kw:4.2,
  pp:[[.1,.85],[.18,.9],[.26,.92],[.34,.92],[.42,.9],[.5,.88],[.58,.85],[.66,.8],[.04,.1]],ppc:"#7cb6ff",gl:"110,170,255",
  x:(b,P)=>{b.strokeStyle="rgba(235,235,225,.85)";b.lineWidth=.5;b.beginPath();for(let i=0;i<4;i++){const x=P.x(.01+i*.02);b.moveTo(x,P.wv(0)-.5);b.lineTo(x+.3,P.wv(0)+1.8)}b.stroke()}},
 rattail:{L:44,h:.12,p:.16,nose:.55,ped:.02,end:1,g:[[0,"#4a443e"],[.4,"#7a7068"],[1,"#a59a8e"]],eye:.045,iris:"#b8c6d0",tail:"none",fin:"rgba(110,100,90,.6)",dor:[.18,.26,.12],ana:[.3,.96,-.04,.05],amp:.07,kw:3.6},
 snailfish:{L:28,h:.15,p:.22,nose:.45,ped:.03,end:1,g:[[0,"rgba(236,196,200,.78)"],[.5,"rgba(248,222,224,.7)"],[1,"rgba(255,236,236,.62)"]],eye:.045,iris:"#3a2a2c",tail:"none",fin:"rgba(250,215,220,.45)",dor:[.3,.98,.05,.05],ana:[.35,.98,-.05,.05],amp:.08,kw:3.4},
};
const FR=8,FK=2,FSPR=new Map();
// FR snímků jednoho druhu (pro hloubku výskytu d: barvy smíchané s vodou), kreslí se jen jednou; fishWarm postaví předem
// jeden chybějící snímek (předehřátí po snímcích hry, warmStep), fishFrames případný zbytek dostaví hned
function fishFrames(id,d){const tk=Math.round(tintOf(d||0)*10),key=id+tk;let a=FSPR.get(key);if(a&&a.length===FR)return a;if(!a){a=[];FSPR.set(key,a)}
 const S=FSP[id];while(a.length<FR)a.push(fishSprite(S,a.length/FR*TAU,tk/10,d||0));return a}
function fishWarm(id,d){const tk=Math.round(tintOf(d||0)*10),key=id+tk;let a=FSPR.get(key);if(!a){a=[];FSPR.set(key,a)}if(a.length>=FR)return false;
 a.push(fishSprite(FSP[id],a.length/FR*TAU,tk/10,d||0));return true}
function fishSprite(S,ph,tk,d){const L=S.L,tl=S.tail==="none"?0:(S.tl||.22),ox=L*(.42+tl)+L*.06+3,hh=L*S.h*Math.max(S.up||1,S.dn||1)+L*Math.max(S.dor?S.dor[2]:0,S.ana?-S.ana[2]:0,S.th||0)+L*.08+3;
 const w=ox+L*.5+4,c=newCv(w*FK,hh*2*FK),b=c.getContext("2d");b.setTransform(FK,0,0,FK,ox*FK,hh*FK);
 // ploutve za tělem
 const P0=bodyPath(b,L,S,ph);b.fillStyle=S.fin;if(S.dor)finAt(b,P0,...S.dor);if(S.ana)finAt(b,P0,...S.ana);if(tl){b.fillStyle=S.tailc||S.fin;tailFin(b,P0.tail(),L,S.tail,tl,S.th||.12)}
 // tělo: protistínování (tmavý hřbet, světlé břicho) a lesk šupin
 const P=bodyPath(b,L,S,ph),hm=L*S.h,g=b.createLinearGradient(0,-hm*(S.up||1),0,hm*(S.dn||1));for(const[o,cl]of S.g)g.addColorStop(o,cl);b.fillStyle=g;b.fill();
 if(S.x){b.save();b.clip();S.x(b,P,ph);b.restore();bodyPath(b,L,S,ph)}
 if(S.edge){b.strokeStyle=S.edge;b.lineWidth=.5;b.stroke()}
 // jemná šupinová mřížka a odlesk podél hřbetu
 if(L>=20){b.save();b.clip();b.strokeStyle="rgba(255,255,255,.07)";b.lineWidth=.4;b.beginPath();for(let x=-L*.45;x<L*.35;x+=2.2){b.moveTo(x,-hm);b.lineTo(x+hm*.8,hm)}b.stroke();b.restore()}
 b.strokeStyle="rgba(255,255,255,.32)";b.lineWidth=.7;b.beginPath();for(let s=.08;s<=.72;s+=.04){const x=P.x(s),y=P.top(s)+P.half(s)*.28;s<.09?b.moveTo(x,y):b.lineTo(x,y)}b.stroke();
 b.strokeStyle="rgba(255,255,255,.18)";b.lineWidth=.45;b.beginPath();for(let s=.2;s<=.85;s+=.05){const x=P.x(s),y=P.wv(s)-P.half(s)*.12;s<.21?b.moveTo(x,y):b.lineTo(x,y)}b.stroke();
 // skřele, prsní ploutev, oko s odleskem
 b.strokeStyle="rgba(0,0,0,.22)";b.lineWidth=.6;b.beginPath();b.arc(P.x(.12)+L*.02,P.wv(.2),P.half(.2)*.8,-1.1,1.1);b.stroke();
 b.fillStyle=S.fin;b.save();b.translate(P.x(.24),P.wv(.24)+P.half(.24)*.25);b.rotate(.5+Math.sin(ph*1.5)*.35);b.beginPath();b.ellipse(-L*.06,0,L*.075,L*.026,0,0,TAU);b.fill();b.restore();
 const er=L*(S.eye||.07),ex=P.x(S.ex||.1),ey=P.wv(S.ex||.1)-P.half(S.ex||.1)*(S.ey||.22);b.fillStyle=S.iris||"#d8cfa6";b.beginPath();b.arc(ex,ey,er,0,TAU);b.fill();b.fillStyle="#05080c";b.beginPath();b.arc(ex+er*.1,ey,er*.66,0,TAU);b.fill();b.fillStyle="rgba(255,255,255,.9)";b.beginPath();b.arc(ex-er*.25,ey-er*.3,Math.max(.35,er*.28),0,TAU);b.fill();
 if(S.pp){b.fillStyle=S.ppc;for(const[s,yf]of S.pp){b.beginPath();b.arc(P.x(s),P.wv(s)+P.half(s)*yf*(yf>0?S.dn||1:S.up||1),Math.max(.45,L*.016),0,TAU);b.fill()}}
 // pohlcení barev ve vodě podle hloubky
 if(tk>0){b.setTransform(1,0,0,1,0,0);b.globalCompositeOperation="source-atop";b.globalAlpha=tk;b.fillStyle=rgb(col(d+60));b.fillRect(0,0,c.width,c.height)}
 c._ox=ox;c._oy=hh;c._w=w;c._h=hh*2;return c}
// fotofory ryby v lokální soustavě (bez ohybu stačí)
function fishLights(S,a,X,Y,sc,ang,f){const L=S.L,c=Math.cos(ang),s=Math.sin(ang),ff=face(f)*sc,hm=L*S.h;for(const[u,yf]of S.pp){const lx=L*(.5-u)*ff,ly=hm*yf*(yf>0?S.dn||1:S.up||1)*sc;cx.drawImage(glowSpr(S.gl),X+lx*c-ly*s-3.2*sc,Y+lx*s+ly*c-3.2*sc,6.4*sc,6.4*sc)}}

/* ---------- hejna (boids): každá ryba má polohu vůči kotvě hejna (hloubka d), hejno bloudí po obrazovce, ryby se drží
   pohromadě, zarovnávají směr, nechávají si odstup a plynule uhýbají potápěči (při rychlém ponoru víc) ---------- */
const DIV={x:-999,y:-999,bx:0,by:0,sp:0,on:false}; // potápěč na obrazovce (bx, by = vektor k ploutvím), plní draw
let LOOK=null; // nejbližší zajímavý živočich – potápěč k němu natočí hlavu
function mkSchool(o){const r=srand(o.seed||7),F=[];for(let i=0;i<o.n;i++){const z=.62+r()*.5,dir=o.dir||1;F.push({x:o.xf*400+(r()-.5)*o.spread,y:(r()-.5)*o.spread*.45,vx:dir*o.v[0]*(1+r()*.4),vy:(r()-.5)*8,z,f:dir,ph:r()*TAU,sp:o.mix?o.mix[i%o.mix.length]:o.sp,ax:0,ay:0})}
 F.sort((a,b)=>a.z-b.z);return Object.assign({kc:.9,ka:1.6,ks:9,kg:.22,kav:900,R:60,sep:14,per:9000,wx:.32,wy:40,avR:105,fq:9,sc:1,init:false},o,{F,tw:r()*100,type:"school"})}
function schoolStep(s,dt,t,ay,m){const F=s.F,R2=s.R*s.R,sp2=s.sep*s.sep,vmn=s.v[0],vmx=s.v[1];
 if(!s.init){s.init=true;for(const a of F)a.x+=W*s.xf-s.xf*400}
 const gx=W*(s.xf+Math.sin(t/s.per+s.tw)*s.wx),gy=Math.sin(t/(s.per*.63)+s.tw*2)*s.wy,dvx=DIV.x,dvy=DIV.y-ay,avR=s.avR*(1+Math.min(1.4,DIV.sp/260)),av2=avR*avR;
 for(let i=0;i<m;i++){const a=F[i];let cxs=0,cys=0,vxs=0,vys=0,sx=0,sy=0,c=0;
  for(let j=0;j<m;j++){if(i===j)continue;const b=F[j],dx=b.x-a.x,dy=b.y-a.y,d2=dx*dx+dy*dy;if(d2>R2)continue;c++;cxs+=dx;cys+=dy;vxs+=b.vx;vys+=b.vy;if(d2<sp2){const d=Math.sqrt(d2)||.1,k=(s.sep-d)/d;sx-=dx*k;sy-=dy*k}}
  let ax=(gx-a.x)*s.kg,ay2=(gy-a.y)*s.kg*1.6;if(c){ax+=cxs/c*s.kc+(vxs/c-a.vx)*s.ka;ay2+=cys/c*s.kc+(vys/c-a.vy)*s.ka}ax+=sx*s.ks;ay2+=sy*s.ks;
  if(DIV.on)for(let q=0;q<2;q++){const px=q?dvx+DIV.bx:dvx,py=q?dvy+DIV.by:dvy,dx=a.x-px,dy=a.y-py,d2=dx*dx+dy*dy;if(d2<av2){const d=Math.sqrt(d2)||1,k=1-d/avR;ax+=dx/d*k*k*s.kav;ay2+=dy/d*k*k*s.kav}}
  a.ax=ax;a.ay=ay2}
 for(let i=0;i<m;i++){const a=F[i];a.vx+=a.ax*dt;a.vy+=a.ay*dt;a.vy*=1-Math.min(.5,dt*1.2); // ryby plavou spíš vodorovně
  let v=Math.hypot(a.vx,a.vy)||1;const lim=clp(v,vmn,vmx);a.vx*=lim/v;a.vy*=lim/v;a.x+=a.vx*dt;a.y+=a.vy*dt;
  const tf=a.vx>6?1:a.vx<-6?-1:a.f>0?1:-1;a.f+=(tf-a.f)*Math.min(1,dt*3.5);a.ph+=dt*s.fq*(.35+lim/vmx)}}
function schoolDraw(s,ay,m,fog){const F=s.F,FA=s.FA||(s.FA={});for(let i=0;i<m;i++){const a=F[i],fa=FA[a.sp]||(FA[a.sp]=fishFrames(a.sp,s.d)),fr=fa[(((a.ph/TAU*FR)|0)%FR+FR)%FR],sc=a.z*s.sc,f=face(a.f),ang=clp(Math.atan2(a.vy,Math.abs(a.vx)+4),-.55,.55)*(f<0?-1:1);
  cx.globalAlpha=fog*(.5+.5*a.z)*(i===m-1?s.fd:1);pose(a.x,ay+a.y,ang,f,sc);cx.drawImage(fr,-fr._ox,-fr._oy,fr._w,fr._h)}unpose();cx.globalAlpha=1}

/* ---------- samotáři: křižují obrazovku tam a zpět, plynule zatáčejí, mění rychlost (chobotnice a olihně trhavě
   tryskají), vznášející se druhy (medúzy, ďas) se jen pohupují; všichni uhnou potápěči ---------- */
function mkSolo(o){const dir=o.dir||1;return Object.assign({sc:1,yamp:18,yper:5200,agl:.9,fq:6,m:120,hover:false},o,{x:-9999,y:0,vx:dir*(o.v||0),vy:0,f:dir,ph:Math.random()*TAU,gx:0,seed:Math.random()*100,type:"solo",init:false})}
function soloStep(a,dt,t,ay){if(!a.init){a.init=true;a.x=W*a.xf;a.gx=a.vx>=0?W+a.m:-a.m}
 if(a.hover){const hx=W*a.xf+Math.sin(t/9000+a.seed)*W*.07,hy=Math.sin(t/a.yper+a.seed)*a.yamp;a.vx=(hx-a.x)*.6;a.vy=(hy-a.y)*.8;
  if(DIV.on){const dx=a.x-DIV.x,dy=ay+a.y-DIV.y,d=Math.hypot(dx,dy);if(d<120)a.vx+=dx/d*(120-d)*.8}
  a.x+=a.vx*dt;a.y+=a.vy*dt;if(Math.abs(a.vx)>4)a.f+=((a.vx>0?1:-1)-a.f)*Math.min(1,dt*.8);a.ph+=dt*a.fq;return}
 // cíl na druhé straně: buď za okrajem (otočí se mimo obraz), nebo na obrazovce (otočí se před očima)
 if(Math.abs(a.gx-a.x)<50){const r=Math.random();a.gx=a.gx>W/2?(r<.45?-a.m:W*(.1+.3*r)):(r<.45?W+a.m:W*(.6+.3*r))}
 const burst=a.jet?Math.pow(Math.max(0,Math.sin(a.ph/a.fq*a.jet)),3)*1.8+.25:1,spd=a.v*(.78+.3*Math.sin(t/4100+a.seed))*burst;
 const dx=a.gx-a.x,dvx=Math.sign(dx)*spd*Math.min(1,Math.abs(dx)/90+.25),gy=Math.sin(t/a.yper+a.seed)*a.yamp;let dvy=(gy-a.y)*.7;
 if(DIV.on){const ex=a.x-DIV.x,ey=ay+a.y-DIV.y,d=Math.hypot(ex,ey),R=a.m*.9+60;if(d<R)dvy+=(ey>=0?1:-1)*(R-d)*1.6}
 const k=Math.min(1,dt*a.agl);a.vx+=(dvx-a.vx)*k;a.vy+=(dvy-a.vy)*k;a.x+=a.vx*dt;a.y+=a.vy*dt;
 const tf=a.vx>5?1:a.vx<-5?-1:a.f>0?1:-1;a.f+=(tf-a.f)*Math.min(1,dt*1.6*a.agl);a.ph+=dt*a.fq*(.4+Math.abs(a.vx)/Math.max(1,a.v))}
const agAng=(a,lim)=>clp(Math.atan2(a.vy,Math.abs(a.vx)+6),-lim,lim)*(a.f<0?-1:1);

/* ---------- větší živočichové kreslení cestami (v lokální soustavě: hlava vpravo, střed těla v počátku) ---------- */
// žralok útesový: protistínování, vlnění těla, nesouměrná ocasní ploutev, žaberní štěrbiny
function drShark(a){const L=150,ph=a.ph,S={h:.12,p:.3,nose:.95,ped:.11,amp:.035,kw:4.4,dn:.85},G=gcache("shk2",()=>{const g=cx.createLinearGradient(0,-L*.13,0,L*.11);g.addColorStop(0,"#3d5466");g.addColorStop(.42,"#6a8496");g.addColorStop(.56,"#b9c7d0");g.addColorStop(.7,"#e9eff2");g.addColorStop(1,"#f4f7f8");return g});
 cx.fillStyle="#465d6e";let P=bodyPath(cx,L,S,ph);const T=P.tail();cx.save();cx.translate(T.x,T.y);cx.rotate(T.a);const l=L*.3*T.f;cx.beginPath();cx.moveTo(2,-T.h);cx.quadraticCurveTo(-l*.5,-T.h-L*.05,-l,-L*.15);cx.quadraticCurveTo(-l*.55,-L*.04,-l*.35,0);cx.quadraticCurveTo(-l*.5,L*.04,-l*.55,L*.08);cx.quadraticCurveTo(-l*.2,L*.03,2,T.h);cx.fill();cx.restore();
 cx.fillStyle="#3a4f5f";finAt(cx,P,.33,.47,.13,.25);finAt(cx,P,.73,.79,.04);finAt(cx,P,.76,.82,-.035);cx.fillStyle="#56707f";finAt(cx,P,.62,.68,-.05);
 P=bodyPath(cx,L,S,ph);cx.fillStyle=G;cx.fill();
 cx.strokeStyle="rgba(255,255,255,.22)";cx.lineWidth=1;cx.beginPath();for(let s=.06;s<.75;s+=.04){const x=P.x(s),y=P.top(s)+2;s<.07?cx.moveTo(x,y):cx.lineTo(x,y)}cx.stroke();
 cx.strokeStyle="rgba(20,35,48,.45)";cx.lineWidth=.9;cx.beginPath();for(let i=0;i<5;i++){const s=.17+i*.022,x=P.x(s);cx.moveTo(x,P.wv(s)-P.half(s)*.45);cx.quadraticCurveTo(x-1.5,P.wv(s),x,P.wv(s)+P.half(s)*.35)}cx.stroke();
 cx.strokeStyle="rgba(30,40,50,.5)";cx.beginPath();cx.moveTo(P.x(.02),P.bot(.02)-1);cx.quadraticCurveTo(P.x(.06),P.bot(.06)+1,P.x(.1),P.bot(.09)-1);cx.stroke();
 // prsní ploutev (blíž k nám, přes tělo)
 const pf=Math.sin(ph)*.06;cx.fillStyle="#4d6576";cx.beginPath();cx.moveTo(P.x(.24),P.wv(.24)+P.half(.24)*.45);cx.quadraticCurveTo(P.x(.33),P.bot(.3)+L*.06,P.x(.43),P.bot(.36)+L*(.14+pf));cx.quadraticCurveTo(P.x(.35),P.bot(.34)+L*.02,P.x(.31),P.wv(.31)+P.half(.31)*.5);cx.fill();
 const ex=P.x(.075),ey=P.wv(.075)-P.half(.075)*.15;cx.fillStyle="#0c1218";cx.beginPath();cx.ellipse(ex,ey,2.4,2,0,0,TAU);cx.fill();cx.fillStyle="rgba(255,255,255,.7)";cx.beginPath();cx.arc(ex-.6,ey-.7,.7,0,TAU);cx.fill()}
// delfín: hřbetní vlnění (ocasní ploutve vodorovně, proto se hýbou nahoru a dolů), zobák, srpovitá hřbetní ploutev
function drDolphin(a){const L=96,ph=a.ph,S={h:.13,p:.32,nose:.55,ped:.07,amp:.08,kw:3.6,dn:.95,up:1.05};
 const G=gcache("dlp",()=>{const g=cx.createLinearGradient(0,-L*.14,0,L*.13);g.addColorStop(0,"#4c5c6c");g.addColorStop(.4,"#76879a");g.addColorStop(.58,"#b9c6d0");g.addColorStop(1,"#e6ecf0");return g});
 let P=bodyPath(cx,L,S,ph);const T=P.tail();cx.fillStyle="#4f5f6e";cx.save();cx.translate(T.x,T.y);cx.rotate(T.a+Math.cos(ph-.9*S.kw)*.35);cx.beginPath();cx.ellipse(-L*.07,0,L*.085,L*.018,0,0,TAU);cx.fill();cx.restore();
 finAt(cx,P,.42,.56,.14,.55);cx.fillStyle="#5b6b7a";
 P=bodyPath(cx,L,S,ph);cx.fillStyle=G;cx.fill();
 // zobák a meloun
 cx.fillStyle="#6c7d8e";cx.beginPath();cx.moveTo(P.x(.02),P.wv(.02)-1);cx.quadraticCurveTo(L*.56,P.wv(0)-1.5,L*.6,P.wv(0)+1.2);cx.quadraticCurveTo(L*.55,P.wv(0)+3.2,P.x(.03),P.wv(.03)+3.5);cx.fill();
 cx.strokeStyle="rgba(30,40,50,.55)";cx.lineWidth=.8;cx.beginPath();cx.moveTo(L*.58,P.wv(0)+1.4);cx.quadraticCurveTo(L*.5,P.wv(0)+2.6,P.x(.07),P.wv(.07)+1.2);cx.stroke();
 cx.strokeStyle="rgba(255,255,255,.25)";cx.lineWidth=1;cx.beginPath();for(let s=.05;s<.7;s+=.05){const x=P.x(s),y=P.top(s)+1.5;s<.06?cx.moveTo(x,y):cx.lineTo(x,y)}cx.stroke();
 cx.fillStyle="#56677a";cx.save();cx.translate(P.x(.26),P.wv(.26)+P.half(.26)*.5);cx.rotate(.9+Math.sin(ph)*.12);cx.beginPath();cx.ellipse(L*.06,0,L*.075,L*.022,0,0,TAU);cx.fill();cx.restore();
 cx.fillStyle="#0d1318";cx.beginPath();cx.arc(P.x(.1),P.wv(.1)-.5,1.4,0,TAU);cx.fill();cx.fillStyle="#2b3540";cx.beginPath();cx.ellipse(P.x(.16),P.top(.16)+.8,1.3,.6,0,0,TAU);cx.fill()}
// kareta obrovská: krunýř se štítky, předními ploutvemi „létá“ (záběr dolů), malé zadní ploutve
function drTurtle(a){const ph=a.ph,f=Math.sin(ph),sk="#7d8a6a";
 const flip=(x,y,rot,len,w,c)=>{cx.save();cx.translate(x,y);cx.rotate(rot);cx.fillStyle=c;cx.beginPath();cx.moveTo(0,-w*.5);cx.quadraticCurveTo(-len*.45,-w*1.2,-len,-w*.1);cx.quadraticCurveTo(-len*.5,w*.6,0,w*.5);cx.fill();cx.restore()};
 flip(16,6,-2.3-f*.75,44,10,"#55603f"); // vzdálená přední ploutev
 flip(-22,6,-3.4+f*.25,16,7,"#5d6947");
 cx.fillStyle=sk;cx.beginPath();cx.moveTo(26,-2);cx.quadraticCurveTo(36,-9,44,-5);cx.quadraticCurveTo(50,-2,47,3);cx.quadraticCurveTo(40,7,28,5);cx.fill();
 cx.fillStyle="rgba(230,225,190,.55)";for(const[x,y,r]of[[37,-4,2.2],[42,-3,1.6],[33,1,1.8],[40,2,1.4]]){cx.beginPath();cx.ellipse(x,y,r,r*.7,0,0,TAU);cx.fill()}
 cx.fillStyle="#2c3324";cx.beginPath();cx.moveTo(47,-.5);cx.quadraticCurveTo(51,1,47,3);cx.fill();cx.fillStyle="#0d0f0a";cx.beginPath();cx.arc(42.5,-3.5,1.5,0,TAU);cx.fill();cx.fillStyle="rgba(255,255,255,.7)";cx.beginPath();cx.arc(42,-4,.5,0,TAU);cx.fill();
 // spodní plastron a krunýř
 cx.fillStyle="#d8c99a";cx.beginPath();cx.moveTo(-30,4);cx.quadraticCurveTo(0,13,30,4);cx.lineTo(30,1);cx.lineTo(-30,1);cx.fill();
 cx.fillStyle=gcache("tsh",()=>{const g=cx.createRadialGradient(-2,-14,2,0,-2,36);g.addColorStop(0,"#9a8a52");g.addColorStop(.5,"#6d6237");g.addColorStop(1,"#3d3a22");return g});cx.beginPath();cx.moveTo(-33,3);cx.bezierCurveTo(-30,-24,26,-26,33,2);cx.quadraticCurveTo(0,8,-33,3);cx.fill();
 cx.strokeStyle="rgba(40,34,18,.7)";cx.lineWidth=1;cx.beginPath();for(const x of[-18,-4,10,22])cx.moveTo(x,-17+Math.abs(x)*.12),cx.lineTo(x+2,2);cx.moveTo(-28,-6);cx.bezierCurveTo(-18,-19,18,-20,29,-5);cx.stroke();
 cx.fillStyle="rgba(205,180,110,.28)";for(const[x,y]of[[-11,-12],[3,-14],[16,-10],[-22,-4],[25,-2],[-8,-3],[8,-4]]){cx.beginPath();cx.ellipse(x,y,4.5,3,0,0,TAU);cx.fill()}
 cx.strokeStyle="rgba(255,250,210,.3)";cx.beginPath();cx.moveTo(-26,-9);cx.bezierCurveTo(-16,-21,14,-22,26,-10);cx.stroke();
 flip(14,4,-2.15+f*.85,48,11,"#6f7b55"); // blízká přední ploutev: hlavní záběr
 cx.strokeStyle="rgba(230,220,170,.35)";cx.lineWidth=.8;cx.save();cx.translate(14,4);cx.rotate(-2.15+f*.85);cx.beginPath();cx.moveTo(-4,-2);cx.quadraticCurveTo(-24,-6,-44,-1);cx.stroke();cx.restore();
 flip(-24,3,-3.3-f*.3,16,7,"#6a7652")}
// rejnok (manta / orlí rejnok): pohled šikmo shora, křídla mávají postupnou vlnou, hlavové laloky, bílé skvrny
function drRay(a){const ph=a.ph,sp=a.spots,f=Math.sin(ph),f2=Math.sin(ph-1),span=a.span||66;
 const G=gcache("ray"+(sp?1:0),()=>{const g=cx.createLinearGradient(0,-span,0,span);g.addColorStop(0,sp?"#2c3a48":"#1b2733");g.addColorStop(.5,sp?"#41566a":"#2c3e50");g.addColorStop(1,sp?"#2c3a48":"#1b2733");return g});
 cx.fillStyle=G;cx.beginPath();cx.moveTo(40,-5);cx.bezierCurveTo(22,-12,8,-span*.55-f2*8,-10,-span-f*14);cx.quadraticCurveTo(-14,-span*.6-f2*6,-30,-4);cx.lineTo(-34,0);cx.lineTo(-30,4);cx.quadraticCurveTo(-14,span*.6+f2*6,-10,span+f*14);cx.bezierCurveTo(8,span*.55+f2*8,22,12,40,5);cx.closePath();cx.fill();
 cx.strokeStyle="rgba(200,230,255,.16)";cx.lineWidth=1.2;cx.beginPath();cx.moveTo(30,-7);cx.bezierCurveTo(14,-12,2,-span*.6-f2*7,-10,-span-f*14);cx.moveTo(30,7);cx.bezierCurveTo(14,12,2,span*.6+f2*7,-10,span+f*14);cx.stroke();
 cx.fillStyle="rgba(10,18,26,.5)";cx.beginPath();cx.ellipse(8,0,26,9,0,0,TAU);cx.fill();
 if(sp){cx.fillStyle="rgba(235,245,255,.75)";for(let i=0;i<22;i++){const u=(i*.618)%1,v=((i*.37)%1-.5)*2;cx.beginPath();cx.arc(-6+u*34-Math.abs(v)*16,v*(span*.6+f2*6)*.8,1.4,0,TAU);cx.fill()}}
 else{cx.fillStyle="rgba(225,238,245,.5)";cx.beginPath();cx.moveTo(18,-9);cx.quadraticCurveTo(4,-span*.35,-6,-span*.42-f2*4);cx.quadraticCurveTo(2,-span*.2,6,-8);cx.moveTo(18,9);cx.quadraticCurveTo(4,span*.35,-6,span*.42+f2*4);cx.quadraticCurveTo(2,span*.2,6,8);cx.fill()}
 cx.fillStyle=sp?"#2c3a48":"#1b2733";cx.beginPath();cx.ellipse(44,-7,7,2.4,.45,0,TAU);cx.ellipse(44,7,7,2.4,-.45,0,TAU);cx.fill();
 cx.strokeStyle=sp?"#2c3a48":"#1b2733";cx.lineWidth=1.3;cx.beginPath();cx.moveTo(-32,0);cx.quadraticCurveTo(-70,Math.sin(ph)*6,-(sp?120:90),Math.sin(ph-1)*9);cx.stroke();
 cx.fillStyle="#05080b";cx.beginPath();cx.arc(37,-8.5,1.3,0,TAU);cx.arc(37,8.5,1.3,0,TAU);cx.fill()}
// chapadla (chobotnice, olihně): zužující se polygon podél vlnící se křivky
function arm(bx,by,len,w0,ang,wave,ph,i,curl){const n=10;let x=bx,y=by,a=ang;const L=[],R=[];for(let j=0;j<=n;j++){const u=j/n,w=w0*(1-u*.9);a+=Math.sin(ph-u*4.2+i*1.3)*wave*u+curl*u*.12;
 const nx=-Math.sin(a),ny=Math.cos(a);L.push(x+nx*w,y+ny*w);R.push(x-nx*w,y-ny*w);x+=Math.cos(a)*len/n;y+=Math.sin(a)*len/n}
 cx.moveTo(L[0],L[1]);for(let j=2;j<L.length;j+=2)cx.lineTo(L[j],L[j+1]);cx.lineTo(x,y);for(let j=R.length-2;j>=0;j-=2)cx.lineTo(R[j],R[j+1]);cx.closePath();return[x,y]}
// chobotnice: plave tryskáním plášť napřed, chapadla za sebou; při nádechu se rozevřou jako deštník
function drOcto(a){const ph=a.ph,jp=Math.max(0,Math.sin(ph*.5)),open=1-jp,pul=Math.sin(ph*.5);
 cx.fillStyle="#8a2c22";cx.beginPath();for(let i=0;i<4;i++)arm(-4,-3+i*2.2,58-i*4,3.2,Math.PI+(i-1.5)*(.12+open*.32),.32,ph,i+4,0);cx.fill();
 const G=gcache("oct",()=>{const g=cx.createRadialGradient(10,-8,2,4,0,26);g.addColorStop(0,"#f08a64");g.addColorStop(.6,"#c24a34");g.addColorStop(1,"#7a2216");return g});
 cx.fillStyle=G;cx.beginPath();cx.ellipse(14-pul*1.5,-4,15+pul*1.5,11-pul*1.5,-.25,0,TAU);cx.fill();
 cx.beginPath();cx.ellipse(-2,0,9,7.5,0,0,TAU);cx.fill();
 cx.fillStyle="rgba(255,210,180,.35)";for(const[x,y,r]of[[16,-9,1.6],[10,-12,1.2],[20,-3,1.3],[6,-6,1],[22,-8,.9]]){cx.beginPath();cx.arc(x,y,r,0,TAU);cx.fill()}
 cx.fillStyle="#b23d2a";cx.beginPath();for(let i=0;i<4;i++)arm(-6,-1+i*2.4,62-i*5,3.6,Math.PI+(i-1.5)*(.1+open*.36),.36,ph,i,0);cx.fill();
 cx.fillStyle="rgba(255,225,205,.55)";for(let i=0;i<9;i++){const u=i/9;cx.beginPath();cx.arc(-10-u*44,6.5+u*(4+open*14)+Math.sin(ph-u*4.2)*u*3,1.3*(1-u*.6),0,TAU);cx.fill()}
 cx.fillStyle="#f6e7b0";cx.beginPath();cx.ellipse(2,-5.5,3,2.4,0,0,TAU);cx.fill();cx.fillStyle="#120806";cx.beginPath();cx.ellipse(2.4,-5.5,1.8,.7,0,0,TAU);cx.fill()}
// oliheň: plášť s ploutvemi míří po směru plavání (tryská pozadu), chapadla vlají za ní; malé olihně svítí
function drSquid(a){const ph=a.ph,big=a.big,pul=Math.max(0,Math.sin(ph*.5)),L=big?110:34,col1=big?"#b34530":"#6a86a8",col2=big?"#e98a62":"#a9c2de";
 const G=gcache("sq"+(big?1:0),()=>{const g=cx.createLinearGradient(0,-L*.12,0,L*.12);g.addColorStop(0,col1);g.addColorStop(.55,col2);g.addColorStop(1,col1);return g});
 cx.fillStyle=big?"rgba(170,60,44,.9)":"rgba(110,140,175,.8)";cx.beginPath();arm(-L*.05,-L*.02,L*(big?.55:.4),L*.018,Math.PI+Math.sin(ph*.5)*.1,.5,ph,1,0);arm(-L*.05,L*.02,L*(big?.6:.42),L*.018,Math.PI-Math.sin(ph*.5)*.1,.5,ph,2,0);
 for(let i=0;i<5;i++)arm(-L*.06,(i-2)*L*.018,L*(.26+(i%2)*.04),L*.028,Math.PI+(i-2)*(.06+pul*.04),.35,ph,i+3,0);cx.fill();
 cx.fillStyle=G;const w=L*(.11-pul*.02);cx.beginPath();cx.moveTo(-L*.08,-w*.85);cx.quadraticCurveTo(L*.2,-w*1.15,L*.48,-w*.2);cx.lineTo(L*.5,0);cx.lineTo(L*.48,w*.2);cx.quadraticCurveTo(L*.2,w*1.15,-L*.08,w*.85);cx.closePath();cx.fill();
 const fw=Math.sin(ph*1.5)*.25;cx.beginPath();cx.moveTo(L*.3,-w*.5);cx.quadraticCurveTo(L*.4,-w*(2.1+fw),L*.5,-w*.15);cx.moveTo(L*.3,w*.5);cx.quadraticCurveTo(L*.4,w*(2.1-fw),L*.5,w*.15);cx.fill();
 cx.fillStyle=col2;cx.beginPath();cx.ellipse(-L*.09,0,L*.07,w*.8,0,0,TAU);cx.fill();
 cx.fillStyle="#f2f6ff";cx.beginPath();cx.arc(-L*.08,-w*.25,L*.035,0,TAU);cx.fill();cx.fillStyle="#04060a";cx.beginPath();cx.arc(-L*.085,-w*.25,L*.022,0,TAU);cx.fill();
 cx.fillStyle="rgba(255,255,255,.18)";cx.beginPath();cx.ellipse(L*.2,-w*.45,L*.18,w*.18,0,0,TAU);cx.fill();
 if(big){cx.fillStyle="rgba(120,30,20,.45)";for(let i=0;i<14;i++){cx.beginPath();cx.arc(L*(.02+((i*.37)%1)*.42),w*(((i*.61)%1)-.5)*1.4,1.2,0,TAU);cx.fill()}}}
// medúzy: pulzující zvon (rychlý stah, pomalé uvolnění), chapadla se zpožděním vlají; druhy: moon, atolla, peri, comb
const jPulse=ph=>{const q=(ph%TAU+TAU)%TAU/TAU;return q<.3?Math.sin(q/.3*Math.PI/2):1-eIO((q-.3)/.7)};
function drJelly(a,t){const k=a.kind,p=jPulse(a.ph),R=a.R||22;
 if(k==="comb"){const w=R*.62,h=R;cx.fillStyle=gcache("comb",()=>{const g=cx.createRadialGradient(-3,-6,2,0,0,R);g.addColorStop(0,"rgba(235,250,255,.45)");g.addColorStop(1,"rgba(170,215,240,.12)");return g});cx.beginPath();cx.ellipse(0,0,w,h,0,0,TAU);cx.fill();
  cx.strokeStyle="rgba(220,245,255,.4)";cx.lineWidth=.8;cx.stroke();cx.lineWidth=1.6;for(let r=0;r<4;r++){const ox=(r-1.5)*w*.42;cx.strokeStyle=`hsla(${(t/6+r*70)%360|0},95%,68%,.85)`;cx.beginPath();for(let i=0;i<9;i++){const yy=-h*.85+i/8*h*1.7,xx=ox*Math.sqrt(1-(yy/h)**2);cx.moveTo(xx,yy);cx.lineTo(xx,yy+2.2)}cx.stroke()}
  cx.strokeStyle="rgba(230,240,255,.35)";cx.lineWidth=.6;cx.beginPath();for(const s of[-1,1]){let x=s*w*.3,y=h*.6;cx.moveTo(x,y);for(let j=1;j<16;j++){const nx=s*w*.3+Math.sin(t/700+j*.5+s)*(3+j*.6),ny=h*.6+j*5.5;cx.lineTo(nx,ny);if(j%2){cx.moveTo(nx,ny);cx.lineTo(nx+s*5,ny+3);cx.moveTo(nx,ny)}x=nx;y=ny}}cx.stroke();return}
 const w=R*(1-.2*p),h=R*(k==="peri"?1.5:k==="atolla"?.5:.72)*(1+.25*p),G=gcache("jl"+k,()=>{const g=cx.createRadialGradient(0,-R*.5,1,0,-R*.2,R*1.2);
  if(k==="moon"){g.addColorStop(0,"rgba(240,248,255,.55)");g.addColorStop(.7,"rgba(200,225,245,.25)");g.addColorStop(1,"rgba(190,215,240,.12)")}
  else if(k==="atolla"){g.addColorStop(0,"rgba(150,25,40,.95)");g.addColorStop(.6,"rgba(110,15,30,.85)");g.addColorStop(1,"rgba(80,10,25,.6)")}
  else{g.addColorStop(0,"rgba(120,40,40,.9)");g.addColorStop(.6,"rgba(150,60,55,.55)");g.addColorStop(1,"rgba(170,90,80,.25)")}return g});
 // chapadla
 const tl=k==="moon"?18:k==="atolla"?26:30,nt=k==="moon"?14:10;cx.strokeStyle=k==="moon"?"rgba(225,235,250,.4)":"rgba(170,60,60,.55)";cx.lineWidth=.7;cx.beginPath();
 for(let i=0;i<nt;i++){const x0=(i/(nt-1)-.5)*2*w*.95;cx.moveTo(x0,1);for(let j=1;j<7;j++){const u=j/6;cx.lineTo(x0*(1-u*.15)+Math.sin(t/520-j*.7+i*1.7)*u*4,u*tl*(1+.25*(1-p)))}}cx.stroke();
 if(k==="atolla"){cx.strokeStyle="rgba(190,40,60,.6)";cx.lineWidth=.9;cx.beginPath();cx.moveTo(0,2);for(let j=1;j<24;j++)cx.lineTo(Math.sin(t/900-j*.35)*(4+j*.8),j*7);cx.stroke()}
 if(k==="moon"){cx.fillStyle="rgba(230,215,245,.25)";cx.beginPath();for(let i=0;i<4;i++){cx.moveTo((i-1.5)*5,2);for(let j=1;j<6;j++)cx.lineTo((i-1.5)*5+Math.sin(t/640-j*.6+i)*3,j*6);for(let j=5;j>0;j--)cx.lineTo((i-1.5)*5+3+Math.sin(t/640-j*.6+i)*3,j*6);cx.closePath()}cx.fill()}
 // zvon
 cx.fillStyle=G;cx.beginPath();cx.moveTo(-w,0);cx.bezierCurveTo(-w,-h*1.3,w,-h*1.3,w,0);cx.quadraticCurveTo(w*.5,h*.18*(1-p),0,h*.12);cx.quadraticCurveTo(-w*.5,h*.18*(1-p),-w,0);cx.fill();
 cx.strokeStyle=k==="moon"?"rgba(240,250,255,.55)":"rgba(220,90,100,.5)";cx.lineWidth=1;cx.beginPath();cx.moveTo(-w,0);cx.bezierCurveTo(-w,-h*1.3,w,-h*1.3,w,0);cx.stroke();
 if(k==="moon"){cx.strokeStyle="rgba(200,150,235,.75)";cx.lineWidth=1.6;cx.beginPath();for(let i=0;i<4;i++){const gx=(i-1.5)*w*.36,r=w*.13;cx.moveTo(gx+Math.cos(.3)*r,-h*.45+Math.sin(.3)*r);cx.arc(gx,-h*.45,r,.3,Math.PI*2-.3)}cx.stroke()}
 if(k==="atolla"){cx.strokeStyle="rgba(60,5,15,.8)";cx.lineWidth=1.2;cx.beginPath();cx.ellipse(0,-h*.35,w*.82,h*.35,0,Math.PI,0);cx.stroke();cx.fillStyle="rgba(180,40,60,.8)";cx.beginPath();cx.ellipse(0,-h*.7,w*.4,h*.4,0,Math.PI,0);cx.fill()}
 if(k==="peri"){cx.fillStyle="rgba(70,10,15,.6)";cx.beginPath();cx.ellipse(0,-h*.55,w*.45,h*.6,0,0,TAU);cx.fill()}
 cx.fillStyle="rgba(255,255,255,.22)";cx.beginPath();cx.ellipse(-w*.35,-h*.7,w*.18,h*.22,-.5,0,TAU);cx.fill()}
function glJelly(a,X,Y,t,lum){const k=a.kind,p=jPulse(a.ph),R=a.R||22,w=R*(1-.2*p),h=R*(k==="peri"?1.5:k==="atolla"?.5:.72)*(1+.25*p);
 if(k==="atolla"){const n=16,ch=t/90;for(let i=0;i<n;i++){const ang=Math.PI+i/(n-1)*Math.PI,b=.35+.65*Math.pow(Math.max(0,Math.cos((i-ch)%n/n*TAU)),6);glow(X+Math.cos(ang)*w*.95,Y+Math.sin(ang)*h*.9*.2,9,"110,170,255",lum*b)}}
 else if(k==="peri"){for(let i=0;i<10;i++){const u=(i*.618)%1,v=(i*.37)%1;glow(X+(u-.5)*w*1.4,Y-h*(.2+v*.9),5+Math.sin(t/300+i)*1.5,"120,190,255",lum*(.4+.5*Math.max(0,Math.sin(t/400+i*2))))}}
 else if(k==="moon"&&a.lum){cx.globalAlpha=lum*.5;cx.drawImage(glowSpr("150,240,255"),X-w*1.6,Y-h*1.8,w*3.2,h*2.6);for(let i=0;i<8;i++){const an=Math.PI+i/7*Math.PI;glow(X+Math.cos(an)*w,Y+Math.sin(an)*h*.25,6,"170,255,240",lum*.8)}}}
// upíří oliheň: plášť s ploutvemi jako uši, plachetka mezi rameny, modré oči; svítí na konci ramen
function drVamp(a){const ph=a.ph,p=(Math.sin(ph*.5)+1)/2;
 cx.fillStyle=gcache("vmp",()=>{const g=cx.createRadialGradient(0,-10,2,0,0,40);g.addColorStop(0,"#8c2030");g.addColorStop(1,"#3a0710");return g});
 cx.beginPath();cx.ellipse(0,-16,13,17,0,0,TAU);cx.fill();
 cx.save();cx.translate(-11,-27);cx.rotate(-.7+Math.sin(ph)*.35);cx.beginPath();cx.ellipse(-5,0,7,3,0,0,TAU);cx.fill();cx.restore();cx.save();cx.translate(11,-27);cx.rotate(.7-Math.sin(ph)*.35);cx.beginPath();cx.ellipse(5,0,7,3,0,0,TAU);cx.fill();cx.restore();
 cx.fillStyle="rgba(70,8,18,.92)";cx.beginPath();cx.moveTo(-12,-4);const n=8;for(let i=0;i<=n;i++){const an=Math.PI*(i/n),r=24+p*14+(i%2)*7;cx.lineTo(-Math.cos(an)*r*(.75+.25*p),Math.sin(an)*r*.75+2)}cx.lineTo(12,-4);cx.fill();
 cx.strokeStyle="rgba(30,2,8,.6)";cx.lineWidth=1;cx.beginPath();for(let i=1;i<n;i++){const an=Math.PI*(i/n),r=24+p*14;cx.moveTo(0,-2);cx.lineTo(-Math.cos(an)*r*.72,Math.sin(an)*r*.7)}cx.stroke();
 cx.fillStyle="#7fd8ff";cx.beginPath();cx.arc(-6,-13,2.6,0,TAU);cx.arc(6,-13,2.6,0,TAU);cx.fill();cx.fillStyle="#08202a";cx.beginPath();cx.arc(-6,-13,1.2,0,TAU);cx.arc(6,-13,1.2,0,TAU);cx.fill()}
function glVamp(a,X,Y,t,lum){const p=(Math.sin(a.ph*.5)+1)/2;for(let i=0;i<=8;i+=2){const an=Math.PI*(i/8),r=(24+p*14+(i%2)*7)*(.75+.25*p);glow(X-Math.cos(an)*r,Y+Math.sin(an)*r*.75+2,7,"110,220,255",lum*(.5+.5*Math.sin(t/260+i)))}glow(X-14,Y-27,6,"110,220,255",lum*.6);glow(X+14,Y-27,6,"110,220,255",lum*.6)}
// dumbo: chobotnice s ploutvemi jako uši, mezi rameny blána
function drDumbo(a){const ph=a.ph,e=Math.sin(ph)*.5;cx.fillStyle=gcache("dmb",()=>{const g=cx.createRadialGradient(-4,-10,2,0,-2,26);g.addColorStop(0,"rgba(255,210,200,.95)");g.addColorStop(1,"rgba(215,120,120,.85)");return g});
 for(const s of[-1,1]){cx.save();cx.translate(s*15,-12);cx.rotate(s*(.55-e));cx.beginPath();cx.ellipse(s*7,0,10,5,0,0,TAU);cx.fill();cx.restore()}
 cx.beginPath();cx.ellipse(0,-6,16,15,0,0,TAU);cx.fill();cx.fillStyle="rgba(230,140,140,.75)";cx.beginPath();cx.moveTo(-15,0);for(let i=0;i<=8;i++)cx.lineTo(-15+i*3.75,12+Math.sin(ph+i)*3+(i%2)*5);cx.lineTo(15,0);cx.fill();
 cx.fillStyle="rgba(255,235,230,.4)";cx.beginPath();cx.ellipse(-5,-14,5,3,-.4,0,TAU);cx.fill();cx.fillStyle="#24080a";cx.beginPath();cx.arc(-6,-5,2.1,0,TAU);cx.arc(6,-5,2.1,0,TAU);cx.fill()}
// ďas: kulaté černé tělo, obrovská tlama se zuby, udice se světélkem (svítí v glow průchodu)
function drAngler(a){const ph=a.ph,mo=.5+.5*Math.sin(ph*.25);
 cx.fillStyle="rgba(10,10,14,.95)";cx.beginPath();cx.moveTo(-28,0);cx.lineTo(-48,-14+Math.sin(ph)*3);cx.quadraticCurveTo(-42,0,-48,14+Math.sin(ph)*3);cx.fill();
 cx.fillStyle=gcache("ang2",()=>{const g=cx.createRadialGradient(4,-8,3,0,0,34);g.addColorStop(0,"#3a3442");g.addColorStop(1,"#08080c");return g});cx.beginPath();cx.moveTo(30,2);cx.quadraticCurveTo(30,-24,0,-24);cx.quadraticCurveTo(-28,-20,-30,0);cx.quadraticCurveTo(-26,20,0,21);cx.quadraticCurveTo(24,21,31,8+mo*4);cx.closePath();cx.fill();
 cx.fillStyle="#020203";cx.beginPath();cx.moveTo(31,3);cx.lineTo(8,8);cx.lineTo(31,8+mo*5);cx.fill();
 cx.strokeStyle="rgba(240,240,232,.85)";cx.lineWidth=.9;cx.beginPath();for(let i=0;i<6;i++){cx.moveTo(12+i*3.5,6);cx.lineTo(13+i*3.5,1.5-(i%2)*1.5);cx.moveTo(12+i*3.5,8+mo*1.5);cx.lineTo(13+i*3.5,12+mo*3+(i%2)*1.5)}cx.stroke();
 cx.fillStyle="rgba(40,38,48,.9)";cx.save();cx.translate(-6,6);cx.rotate(.6+Math.sin(ph*2)*.3);cx.beginPath();cx.ellipse(-4,0,6,2.5,0,0,TAU);cx.fill();cx.restore();
 cx.fillStyle="#0a0a0d";cx.beginPath();cx.arc(15,-9,2.6,0,TAU);cx.fill();cx.fillStyle="rgba(150,180,220,.55)";cx.beginPath();cx.arc(14.4,-9.6,.9,0,TAU);cx.fill();
 cx.strokeStyle="rgba(70,64,80,.9)";cx.lineWidth=1.3;cx.beginPath();cx.moveTo(10,-22);cx.quadraticCurveTo(26,-50,46+Math.sin(ph*.5)*2,-36);cx.stroke();cx.fillStyle="#cdeeff";cx.beginPath();cx.arc(46+Math.sin(ph*.5)*2,-36,2.6,0,TAU);cx.fill()}
const lurePos=a=>[46+Math.sin(a.ph*.5)*2,-36];
// pelikánovec (hlubinný úhoř): obří tlama, dlouhý bičovitý ocas se svítícím koncem
function drGulper(a){const ph=a.ph;cx.strokeStyle="rgba(18,16,24,.95)";cx.lineCap="round";for(let w=5;w>0;w-=2){cx.lineWidth=w;cx.beginPath();for(let i=0;i<=28;i++){const x=-i*7,y=Math.sin(ph-i*.35)*(3+i*.55);i?cx.lineTo(x,y):cx.moveTo(x,y)}cx.stroke()}
 const mo=.5+.5*Math.sin(ph*.25);cx.fillStyle="rgba(24,20,30,.97)";cx.beginPath();cx.moveTo(0,-2);cx.quadraticCurveTo(18,-16-mo*8,36,-8-mo*4);cx.lineTo(6,0);cx.quadraticCurveTo(22,18+mo*8,36,10+mo*4);cx.lineTo(0,4);cx.fill();
 cx.fillStyle="rgba(60,50,70,.5)";cx.beginPath();cx.moveTo(8,0);cx.quadraticCurveTo(22,4,34,-7-mo*4+2);cx.quadraticCurveTo(22,10,8,3);cx.fill();cx.fillStyle="#cfd8ff";cx.beginPath();cx.arc(4,-3,1,0,TAU);cx.fill()}
// trubýš (sifonofora): řetěz průhledných zvonů a dlouhý stonek s chapadly; po setmění po něm běží světlo
function drSiph(a,t){const ph=a.ph,n=26;cx.strokeStyle="rgba(200,240,255,.35)";cx.lineWidth=.9;cx.beginPath();for(let i=0;i<n;i++){const x=-i*9,y=Math.sin(ph*.3-i*.3)*10;i?cx.lineTo(x,y):cx.moveTo(x,y)}cx.stroke();
 cx.fillStyle="rgba(210,245,255,.28)";for(let i=0;i<4;i++){cx.beginPath();cx.ellipse(10-i*7,Math.sin(ph*.3+.9-i*.3)*10,5,4,0,0,TAU);cx.fill()}
 cx.strokeStyle="rgba(210,240,255,.18)";cx.lineWidth=.6;cx.beginPath();for(let i=3;i<n;i+=3){const x=-i*9,y=Math.sin(ph*.3-i*.3)*10;cx.moveTo(x,y);cx.quadraticCurveTo(x+Math.sin(t/500+i)*4,y+14,x+Math.sin(t/400+i)*6,y+30)}cx.stroke()}
function glSiph(a,X,Y,t,lum,sc,f){for(let i=0;i<26;i+=2){const x=-i*9*sc*f,y=Math.sin(a.ph*.3-i*.3)*10*sc;glow(X+x,Y+y,6,"130,240,255",lum*(.15+.85*Math.pow(Math.max(0,Math.sin(t/300-i*.4)),4)))}}
// chiméra (přízračnice): stříbrná, velké oči, křídlovité prsní ploutve, bičovitý ocas
function drChimera(a){const ph=a.ph,w=Math.sin(ph);cx.fillStyle=gcache("chm",()=>{const g=cx.createLinearGradient(0,-12,0,10);g.addColorStop(0,"#9aa6b4");g.addColorStop(.5,"#d6dde6");g.addColorStop(1,"#eef2f6");return g});
 cx.beginPath();cx.moveTo(34,0);cx.quadraticCurveTo(30,-12,10,-10);cx.quadraticCurveTo(-20,-7,-40,-1);cx.lineTo(-40,2);cx.quadraticCurveTo(-10,8,12,9);cx.quadraticCurveTo(30,9,34,0);cx.fill();
 cx.fillStyle="rgba(190,200,214,.85)";cx.beginPath();cx.moveTo(8,4);cx.quadraticCurveTo(-4,22+w*5,-22,26+w*6);cx.quadraticCurveTo(-8,12,-4,5);cx.fill();cx.beginPath();cx.moveTo(4,-9);cx.lineTo(-2,-22);cx.lineTo(-8,-8);cx.fill();
 cx.strokeStyle="rgba(196,206,218,.75)";cx.lineWidth=1.5;cx.beginPath();cx.moveTo(-40,0);cx.quadraticCurveTo(-60,4*w,-82,-2*w);cx.quadraticCurveTo(-96,-5*w,-108,2);cx.stroke();
 cx.strokeStyle="rgba(90,100,115,.5)";cx.lineWidth=.7;cx.beginPath();cx.moveTo(30,-2);cx.quadraticCurveTo(10,-4,-30,0);cx.stroke();
 cx.fillStyle="#e9fbff";cx.beginPath();cx.arc(22,-3,4.2,0,TAU);cx.fill();cx.fillStyle="#0b1622";cx.beginPath();cx.arc(23,-3,2.6,0,TAU);cx.fill();cx.fillStyle="#fff";cx.beginPath();cx.arc(21.6,-4.2,.8,0,TAU);cx.fill()}
// ryba s průhlednou hlavou (Macropinna): zelené oči uvnitř skleněné kopule
function drBarreleye(a){const ph=a.ph;cx.fillStyle="rgba(70,80,95,.95)";cx.beginPath();cx.moveTo(14,2);cx.quadraticCurveTo(8,-7,-10,-5);cx.quadraticCurveTo(-18,-1,-22,0);cx.quadraticCurveTo(-18,4,-10,6);cx.quadraticCurveTo(6,9,14,2);cx.fill();
 cx.beginPath();cx.moveTo(-20,0);cx.lineTo(-30,-7+Math.sin(ph)*2);cx.lineTo(-27,0);cx.lineTo(-30,7+Math.sin(ph)*2);cx.fill();cx.fillStyle="rgba(140,150,165,.5)";cx.beginPath();cx.ellipse(-2,5,6,2,.4+Math.sin(ph*1.5)*.3,0,TAU);cx.fill();
 cx.fillStyle="rgba(200,240,255,.16)";cx.strokeStyle="rgba(210,245,255,.5)";cx.lineWidth=1;cx.beginPath();cx.ellipse(6,-7,10,7,0,Math.PI,0);cx.closePath();cx.fill();cx.stroke();
 cx.fillStyle="#7dff9a";cx.beginPath();cx.arc(5,-8,2.4,0,TAU);cx.arc(9,-8,2.4,0,TAU);cx.fill();cx.fillStyle="rgba(140,90,70,.8)";cx.fillRect(-2,4,9,3)}
// plavající sumýš (Enypniastes): růžový průsvitný se závojem
function drSwimCuke(a,t){const ph=a.ph;cx.fillStyle="rgba(255,140,160,.5)";cx.beginPath();cx.ellipse(0,0,20,9,0,0,TAU);cx.fill();cx.fillStyle="rgba(255,170,190,.35)";cx.beginPath();cx.moveTo(16,-6);cx.quadraticCurveTo(30+Math.sin(ph)*4,-22,40,-6+Math.sin(ph)*5);cx.quadraticCurveTo(30,4,16,4);cx.fill();
 cx.strokeStyle="rgba(150,40,70,.5)";cx.lineWidth=.8;cx.beginPath();cx.moveTo(-18,0);cx.lineTo(18,-1);cx.stroke();cx.fillStyle="rgba(120,30,50,.5)";for(let i=0;i<6;i++){cx.beginPath();cx.arc(-12+i*5,4+Math.sin(ph+i)*1,1.4,0,TAU);cx.fill()}}
// roj různonožců (drobní korýši v příkopech): malé prohnuté krevetky
const AMPH=(()=>{const s=newCv(24,14),b=s.getContext("2d");b.translate(12,7);b.fillStyle="rgba(240,225,200,.85)";b.beginPath();for(let i=0;i<6;i++){b.ellipse(-7+i*2.6,Math.sin(i/5*Math.PI)*-2.5,2.4-i*.15,1.7,0,0,TAU)}b.fill();b.strokeStyle="rgba(240,225,200,.7)";b.lineWidth=.5;b.beginPath();for(let i=0;i<5;i++){b.moveTo(-6+i*2.6,0);b.lineTo(-7+i*2.6,3)}b.moveTo(7,-2);b.quadraticCurveTo(10,-5,11,-1);b.stroke();b.fillStyle="#101010";b.beginPath();b.arc(6.5,-2.5,.6,0,TAU);b.fill();return s})();
function drAmphi(a,X,Y,t){for(let i=0;i<26;i++){const an=i*2.39+t/(900+(i%5)*120),r=8+(i*13)%60,fx=X+Math.cos(an)*r*1.4,fy=Y+Math.sin(an*1.1)*r*.7,d=Math.sin(an)>0?-1:1;cx.save();cx.translate(fx,fy);cx.scale(d*.7,.7);cx.drawImage(AMPH,-12,-7);cx.restore()}}
// dno pláně: sumýši, trojnožky, hadice (ophiury), mořská pera, manganové konkrece
function plainLife(t,yp){const r=srand(17);cx.fillStyle="rgba(40,44,46,.85)";cx.beginPath();for(let i=0;i<26;i++){const x=r()*W,s=1.2+r()*2.4;cx.moveTo(x+s,yp+1.5);cx.ellipse(x,yp+1.5,s,s*.6,0,0,TAU)}cx.fill();
 cx.strokeStyle="rgba(220,200,170,.55)";cx.lineWidth=.9;cx.beginPath();for(let i=0;i<5;i++){const x=W*(.25+i*.13)+r()*20,y=yp+1;for(let j=0;j<5;j++){const an=j/5*TAU+i+Math.sin(t/1800+i+j)*.2;cx.moveTo(x,y);cx.quadraticCurveTo(x+Math.cos(an)*5,y+Math.sin(an)*1.2-1,x+Math.cos(an+.4)*9,y+Math.sin(an)*1.6)}}cx.stroke();
 for(const x of[W*.33,W*.7]){const sw=Math.sin(t/1400+x)*.12;cx.strokeStyle="rgba(255,200,150,.6)";cx.lineWidth=1.2;cx.beginPath();cx.moveTo(x,yp+1);cx.quadraticCurveTo(x+sw*20,yp-14,x+sw*30,yp-26);cx.stroke();cx.fillStyle="rgba(255,190,140,.5)";for(let j=0;j<6;j++){cx.beginPath();cx.ellipse(x+sw*(8+j*4),yp-10-j*3,3,1,-.3+sw,0,TAU);cx.fill()}}
 cuke(W*.14,yp-4,t,1);cuke(W*.86,yp-3,t,2);tripod(W*.08,yp-26,1);tripod(W*.95,yp-26,-1)}
function tripod(x,y,dir){cx.save();cx.translate(x,y);cx.scale(dir,1);cx.strokeStyle="rgba(200,190,170,.7)";cx.lineWidth=1.1;cx.beginPath();cx.moveTo(4,0);cx.lineTo(8,26);cx.moveTo(-2,1);cx.lineTo(-5,26);cx.moveTo(-14,0);cx.lineTo(-24,25);cx.moveTo(14,-3);cx.lineTo(30,-16);cx.moveTo(12,-3);cx.lineTo(26,-22);cx.stroke();
 cx.fillStyle=gcache("trp",()=>{const g=cx.createLinearGradient(0,-6,0,4);g.addColorStop(0,"#8f8576");g.addColorStop(1,"#cfc4b2");return g});cx.beginPath();cx.moveTo(16,-2);cx.quadraticCurveTo(10,-8,-6,-5);cx.quadraticCurveTo(-18,-3,-28,-1);cx.lineTo(-28,1);cx.quadraticCurveTo(-12,4,4,3);cx.quadraticCurveTo(14,3,16,-2);cx.fill();cx.fillStyle="#1a1410";cx.beginPath();cx.arc(11,-3,1.2,0,TAU);cx.fill();cx.restore()}
function cuke(x,y,t,d){cx.save();cx.translate(x,y);const p=Math.sin(t/1400+d)*.06;cx.fillStyle="rgba(235,140,170,.6)";cx.beginPath();cx.ellipse(0,0,22*(1+p),8*(1-p),0,0,TAU);cx.fill();cx.fillStyle="rgba(255,190,210,.55)";cx.beginPath();for(let i=0;i<6;i++){const xx=-15+i*6;cx.moveTo(xx+2,-7);cx.arc(xx,-7-Math.sin(t/500+i)*1.5,2,0,TAU)}cx.fill();cx.restore()}

/* ---------- obsazení oceánu podle zón (biologicky): [druh, hloubka, x 0–1, další] ---------- */
const DRAW={shark:drShark,dolphin:drDolphin,turtle:drTurtle,ray:drRay,octo:drOcto,squid:drSquid,jelly:drJelly,vamp:drVamp,dumbo:drDumbo,angler:drAngler,gulper:drGulper,siph:drSiph,chimera:drChimera,barreleye:drBarreleye,swimcuke:drSwimCuke};
const GLOWS={jelly:(a,X,Y,t,l)=>glJelly(a,X,Y,t,l),vamp:(a,X,Y,t,l)=>glVamp(a,X,Y,t,l),siph:(a,X,Y,t,l,sc,f)=>glSiph(a,X,Y,t,l,sc,f)};
/* ---------- předkreslené snímky větších živočichů (při Q<2, tj. na telefonu): kreslicí funkce se pro každou z 16×m fází pohybu
   zavolá jen jednou do spritu (i s pohlcením barev podle hloubky), dál už jen drawImage. Fáze je periodická s periodou m×2π
   (násobky ph v kreslení jsou proto celé, nebo n/m). [m, ohraničení x0, y0, w, h v lokální soustavě]; sprite patří objektu
   (hejno sdílí jeden) a zahodí se, když živočich 6 s není vidět. Medúzy, sifonofory a hltoun závisí na čase – kreslí se vždy. ---------- */
const PSP={shark:[1,-114,-44,196,95],dolphin:[1,-61,-32,126,57],turtle:[1,-40,-26,109,85],ray:[2,-128,-88,186,176],octo:[2,-79,-44,115,107],
 squid:[2,-23,-16,47,32],squidB:[2,-80,-45,142,92],vamp:[2,-49,-40,98,81],dumbo:[1,-39,-28,78,55],angler:[4,-55,-49,113,77],chimera:[1,-116,-29,157,68],barreleye:[2,-37,-22,61,39]};
function procSpr(o,a,k,sc,t,X,Y){const P=PSP[k==="squid"&&a.big?"squidB":k],m=P[0],nf=16*m,K=Math.min(2,DPR),per=TAU*m;
 // první snímek spritu: nejvýš jeden za snímek hry (při seskoku vplouvá do okraje víc živočichů naráz); kdo je ještě celý
 // mimo obrazovku, počká na další snímek (null = nekreslit, stejně není vidět)
 let A=o._ps;if((!A||!A.n||A.K!==Math.min(2,DPR))&&LF.nb<=0){const r=(P[3]+P[4])*sc;if(X<-r||X>W+r||Y<-r||Y>H+r)return null}o._pt=t;if(!A||A.K!==K){const cw=Math.ceil(P[3]*sc*K)+2,ch=Math.ceil(P[4]*sc*K)+2,cols=Math.min(nf,8);
  A=o._ps={K,cw,ch,cols,ok:new Uint8Array(nf),cv:newCv(cw*cols,ch*Math.ceil(nf/cols)),x:P[1]*sc,y:P[2]*sc,w:P[3]*sc,h:P[4]*sc}}
 let i=Math.floor((a.ph%per+per)%per/per*nf)%nf;
 // nejvýš LF.bud nových snímků za snímek hry; jinak nejbližší hotová fáze
 if(!A.ok[i]&&LF.bud<=0&&A.n)for(let d=1;d<nf;d++){if(A.ok[(i+d)%nf]){i=(i+d)%nf;break}if(A.ok[(i-d+nf)%nf]){i=(i-d+nf)%nf;break}}
 const px=i%A.cols*A.cw+1,py=(i/A.cols|0)*A.ch+1;
 if(!A.ok[i]){if(!A.n)LF.nb--;LF.bud--;A.n=(A.n||0)+1;A.ok[i]=1;const b=A.cv.getContext("2d"),c0=cx,d0=DPR,bx=BX,by=BY;b.save();b.setTransform(1,0,0,1,0,0);b.beginPath();b.rect(px-1,py-1,A.cw,A.ch);b.clip();
  cx=b;DPR=K;BX=px/K;BY=py/K;try{pose(-P[1]*sc,-P[2]*sc,0,1,sc);DRAW[k]({...a,ph:i/nf*per},t)}finally{cx=c0;DPR=d0;BX=bx;BY=by}
  const tk=tintOf(o.d)*.7;if(tk>0){b.setTransform(1,0,0,1,0,0);b.globalCompositeOperation="source-atop";b.globalAlpha=tk;b.fillStyle=rgb(col(o.d));b.fillRect(px-1,py-1,A.cw,A.ch)}b.restore()}
 A.sx=px;A.sy=py;return A}
const ZOO=[
 // sluneční zóna: korálové rybky (jen při ponoru, ne u lodi), delfíni, sardinky, želva, rejnoci, barakudy, žralok
 mkSchool({sp:"anthias",mix:["anthias","ytang","btang","clown","bfly","anthias"],n:14,d:65,xf:.2,v:[10,30],spread:70,R:40,sep:9,kg:.5,wx:.12,wy:25,avR:80,fq:14,reef:1,seed:3}),
 mkSchool({mix:["anthias","bfly","ytang","anthias"],n:10,d:175,xf:.18,v:[8,26],spread:60,R:36,sep:9,kg:.55,wx:.1,wy:20,avR:80,fq:14,reef:1,seed:5}),
 mkSchool({sp:"dolphin",n:3,d:30,xf:.7,v:[55,95],spread:120,R:140,sep:46,kg:.12,wx:.45,wy:18,per:11000,avR:130,fq:5,proc:"dolphin",sc:1,seed:9}),
 mkSchool({sp:"sardine",n:40,d:85,xf:.55,v:[38,70],spread:140,R:46,sep:10,ka:2.2,kg:.18,wx:.3,wy:35,avR:115,kav:1300,fq:16,seed:11}),
 mkSolo({k:"turtle",d:110,xf:.75,v:22,dir:-1,m:90,yamp:20,fq:2.4,agl:.5,sc:.85}),
 mkSolo({k:"ray",d:150,xf:.3,v:26,dir:1,m:120,yamp:16,fq:2.2,agl:.4,sc:.8,spots:1,span:52}),
 mkSchool({sp:"barracuda",n:6,d:125,xf:.6,v:[18,40],spread:120,R:90,sep:26,kc:.4,ka:1.2,kg:.16,wx:.35,wy:24,avR:120,fq:7,seed:13}),
 mkSolo({k:"shark",d:195,xf:.62,v:40,dir:-1,m:180,yamp:14,fq:3,agl:.45,sc:.85}),
 // soumraková zóna: makrely, medúzy, chobotnice, manta, žebernatka, ryby s průhlednou hlavou, světlonoši, sekerky, upíří oliheň
 mkSchool({sp:"mackerel",n:28,d:270,xf:.45,v:[45,85],spread:150,R:50,sep:13,ka:2,kg:.2,wx:.35,wy:30,avR:120,kav:1100,fq:13,seed:17}),
 mkSolo({k:"ray",d:330,xf:.7,v:24,dir:-1,m:140,yamp:12,fq:2,agl:.35,sc:.95}),
 mkSolo({k:"jelly",kind:"moon",d:380,xf:.22,hover:true,fq:1.5,yamp:22,R:22}),
 mkSolo({k:"jelly",kind:"moon",d:445,xf:.82,hover:true,fq:1.3,yamp:18,R:16}),
 mkSolo({k:"octo",d:540,xf:.35,v:30,dir:1,m:110,yamp:20,fq:3,jet:1,agl:.7,sc:.85}),
 mkSolo({k:"jelly",kind:"comb",d:620,xf:.75,hover:true,fq:1,yamp:14,R:16}),
 mkSchool({sp:"lantern",n:24,d:700,xf:.55,v:[22,45],spread:120,R:42,sep:9,kg:.25,wx:.3,wy:30,avR:100,fq:15,seed:19,glow:1}),
 mkSolo({k:"barreleye",d:760,xf:.25,v:10,dir:1,m:60,yamp:10,fq:4,agl:.5}),
 mkSchool({sp:"hatchet",n:10,d:850,xf:.7,v:[10,24],spread:80,R:40,sep:12,kg:.35,wx:.15,wy:20,avR:90,fq:12,seed:23,glow:1}),
 mkSolo({k:"jelly",kind:"moon",lum:1,d:930,xf:.2,hover:true,fq:1.2,yamp:20,R:20}),
 mkSolo({k:"vamp",d:1020,xf:.65,hover:true,fq:2,yamp:16}),
 // půlnoční zóna: světlonoši, atoly, svítící olihně, drakovky, kalmar obrovský, chiméra, ďasové, pelikánovci, trubýši, dumbo
 mkSchool({sp:"lantern",n:22,d:1180,xf:.4,v:[22,45],spread:120,R:42,sep:9,kg:.25,wx:.3,wy:30,avR:100,fq:15,seed:29,glow:1}),
 mkSolo({k:"jelly",kind:"atolla",d:1380,xf:.78,hover:true,fq:1.4,yamp:16,R:20}),
 mkSchool({sp:"squid",n:5,d:1560,xf:.3,v:[20,45],spread:90,R:70,sep:22,kg:.2,wx:.3,wy:20,avR:110,fq:3,proc:"squid",sc:1,seed:31,glow:1}),
 mkSolo({k:"fish",sp:"dragon",d:1820,xf:.7,v:16,dir:-1,m:80,yamp:12,fq:4,agl:.5,glow:1}),
 mkSolo({k:"angler",d:2000,xf:.28,hover:true,fq:2,yamp:10,dir:1}),
 mkSolo({k:"squid",big:1,d:2180,xf:.6,v:22,dir:-1,m:200,yamp:18,fq:1.6,jet:1,agl:.4,sc:1}),
 mkSolo({k:"chimera",d:2330,xf:.2,v:16,dir:1,m:120,yamp:12,fq:3,agl:.45}),
 mkSolo({k:"siph",d:2760,xf:.62,hover:true,fq:1,yamp:12}),
 mkSolo({k:"jelly",kind:"atolla",d:2950,xf:.3,hover:true,fq:1.3,yamp:14,R:18}),
 mkSolo({k:"gulper",d:3150,xf:.7,v:12,dir:-1,m:220,yamp:14,fq:3,agl:.4}),
 mkSolo({k:"fish",sp:"dragon",d:3380,xf:.25,v:14,dir:1,m:80,yamp:12,fq:4,agl:.5,glow:1}),
 mkSolo({k:"siph",d:3560,xf:.3,hover:true,fq:.9,yamp:12}),
 mkSolo({k:"angler",d:3650,xf:.72,hover:true,fq:2,yamp:10,dir:-1}),
 mkSolo({k:"dumbo",d:3950,xf:.6,hover:true,fq:2.6,yamp:14}),
 // propastná zóna: hlavouni (rattail), ďas, periphylla, plavající sumýš, dumbo
 mkSolo({k:"fish",sp:"rattail",d:4350,xf:.35,v:12,dir:1,m:70,yamp:8,fq:3,agl:.5}),
 mkSolo({k:"angler",d:4600,xf:.3,hover:true,fq:2,yamp:10,dir:1}),
 mkSolo({k:"jelly",kind:"peri",d:4850,xf:.75,hover:true,fq:1,yamp:16,R:14}),
 mkSolo({k:"swimcuke",d:5200,xf:.5,hover:true,fq:1.4,yamp:18}),
 mkSolo({k:"fish",sp:"rattail",d:5450,xf:.7,v:10,dir:-1,m:70,yamp:8,fq:3,agl:.5}),
 mkSolo({k:"dumbo",d:5750,xf:.3,hover:true,fq:2.4,yamp:12}),
 // hadalská zóna (příkop): terčovnice, různonožci, medúzy
 mkSchool({sp:"snailfish",n:6,d:6450,xf:.5,v:[6,16],spread:90,R:80,sep:26,kc:.3,kg:.2,wx:.08,wy:18,avR:90,fq:5,seed:37}),
 mkSolo({k:"jelly",kind:"peri",d:7200,xf:.4,hover:true,fq:1,yamp:14,R:13}),
 mkSchool({sp:"snailfish",n:5,d:7800,xf:.5,v:[6,14],spread:80,R:80,sep:26,kc:.3,kg:.2,wx:.06,wy:16,avR:90,fq:5,seed:41}),
 mkSolo({k:"amphi",d:8600,xf:.5,hover:true,fq:1,yamp:6}),
 mkSolo({k:"swimcuke",d:9300,xf:.45,hover:true,fq:1.2,yamp:14}),
 mkSolo({k:"amphi",d:10500,xf:.42,hover:true,fq:1,yamp:6}),
];
/* předehřátí: sprity ryb (8 fází na druh a hloubku) a krajiny mělčiny se jinak staví při prvním zobrazení – v prvních
   snímcích seskoku všechny naráz (záškub desítky ms). Dokud je potápěč na lodi nebo plave, postaví se předem nejvýš jeden
   kus za snímek, od mělčiny dolů (warmStep z draw). WARMQ = další práce na předehřátí (duchové soupeřů ve výzvě, src/vyzva.js):
   funkce vrací true, dokud má co dělat; warmStep vrací true, když něco postavil. */
const WARM={q:null,i:0,t:0},WARMQ=[],WSC=new Set();
function warmScn(n){sceneSprites();const k=SCNK.k+"|"+n;if(WSC.has(k))return false;WSC.add(k);sceneSprites()[n];return true}
function warmStep(){
 while(WARMQ.length){if(WARMQ[0]())return true;WARMQ.shift()}
 if(!WARM.q){const q=[],seen=new Set(),add=(id,d)=>{const k=id+Math.round(tintOf(d)*10);if(!seen.has(k)){seen.add(k);q.push([d,()=>fishWarm(id,d)])}};
  for(const o of ZOO){if(o.type==="school"){if(!o.proc)for(const sp of o.mix||[o.sp])add(sp,o.d)}else if(o.k==="fish")add(o.sp,o.d)}
  // útes (20 m), šelf (240 m), vzdálené hřbety (300 m a 1 250 m)
  q.push([20,()=>warmScn("reef")],[240,()=>warmScn("shelf")],[300,()=>warmScn("far1")],[1250,()=>warmScn("far2")]);
  q.sort((a,b)=>a[0]-b[0]);WARM.q=q}
 const q=WARM.q;while(WARM.i<q.length){if(q[WARM.i][1]())return true;WARM.i++}return false} // false = vše hotové
// glow druhy (bioluminiscence)
const isGlow=o=>o.glow||o.k==="jelly"&&o.kind!=="moon"&&o.kind!=="comb"||o.k==="jelly"&&o.lum||o.k==="vamp"||o.k==="siph"||o.k==="angler";
const QN=[.5,.75,1];
// počet ryb hejna podle kvality: při ustálené kvalitě jako dřív (zaokrouhleně), při přechodu (QS mezi úrovněmi) plynule –
// poslední ryba se prolne (o.fd = její průhlednost), takže při změně kvality nezmizí čtvrtina hejna naráz
function qCount(n){const s=QS<0?0:QS>2?2:QS,i=s>=1?1:0,k=s-i,a=Math.max(2,Math.round(n*QN[i]));if(!k)return a;const b=Math.max(2,Math.round(n*QN[i+1]));return a+(b-a)*k}

/* jeden snímek života: pohyb (jen u viditelných), tělo; po ztmavení hlubiny se zvlášť kreslí záře (lifeGlow) */
let LF={on:[],fog:1,t:0,bud:2,nb:1};
function lifeFrame(t,dt,yOf,sY,diving,shallowLit){const s=Math.min(.05,dt/1000)*(RM?.55:1),fog=1-Math.min(.42,Math.max(0,depth-120)/2600),on=LF.on;on.length=0;LF.fog=fog;LF.t=t;
 let best=1e9;LOOK=null;
 for(const o of ZOO){if(o._ps&&t-o._pt>6000)o._ps=null;const ay=yOf(o.d);if(ay<-260||ay>H+260||ay<sY+30||o.reef&&!diving)continue;on.push(o);o.ay=ay;
  if(o.type==="school"){const mf=qCount(o.n),m=o.m=Math.ceil(mf-1e-6);o.fd=1-(m-mf);schoolStep(o,s,t,ay,m);
   if(o.proc){const sp=Q<2;for(let i=0;i<m;i++){const a=o.F[i],f=face(a.f),ang=agAng(a,.5);cx.globalAlpha=fog*(i===m-1?o.fd:1);
     if(sp){const A=procSpr(o,a,o.proc,o.sc,t,a.x,ay+a.y);if(!A)continue;pose(a.x,ay+a.y,ang,f,a.z);cx.drawImage(A.cv,A.sx,A.sy,A.cw-2,A.ch-2,A.x,A.y,A.w,A.h)}else{pose(a.x,ay+a.y,ang,f,o.sc*a.z);if(o.proc==="dolphin")drDolphin(a);else drSquid(a)}}unpose();cx.globalAlpha=1}
   else schoolDraw(o,ay,m,fog);
   const a=o.F[0],d=Math.abs(a.x-DIV.x)+Math.abs(ay+a.y-DIV.y);if(d<best){best=d;LOOK={x:a.x,y:ay+a.y}}}
  else{soloStep(o,s,t,ay);const X=o.x,Y=ay+o.y;if(X<-260||X>W+260)continue;
   if(o.k==="amphi"){drAmphi(o,X,Y,t);continue}
   const f=face(o.f),ang=o.hover?0:agAng(o,.4);
   const draw1=()=>{const ff=o.hover&&o.k!=="angler"&&o.k!=="gulper"?1:f;if(Q<2&&PSP[o.k]){const A=procSpr(o,o,o.k,o.sc,t,X,Y);if(!A)return;pose(X,Y,ang,ff,1);cx.drawImage(A.cv,A.sx,A.sy,A.cw-2,A.ch-2,A.x,A.y,A.w,A.h);unpose();return}
    pose(X,Y,ang,ff,o.sc);if(o.k==="fish"){const fr=(o.FA||(o.FA=fishFrames(o.sp,o.d)))[(((o.ph/TAU*FR)|0)%FR+FR)%FR];cx.drawImage(fr,-fr._ox,-fr._oy,fr._w,fr._h)}else DRAW[o.k](o,t);unpose()};
   cx.globalAlpha=fog;
   // velcí živočichové v mělčině: kaustiky a pohlcení barev přes vrstvu (lit)
   if(shallowLit&&Q>=2&&diving&&(o.k==="turtle"||o.k==="shark"||o.k==="ray")&&o.d<260){const R=(o.k==="shark"?150:95)*o.sc;lit(X-R,Y-R,R*2,R*2,draw1,c=>{c.globalAlpha=tintOf(o.d)*.7;c.fillStyle=rgb(col(o.d));c.fillRect(X-R,Y-R,R*2,R*2);causticFill(c,X-R,Y-R,R*2,R*2,shallowLit*(1-o.d/260),t,sY)})}
   else draw1();cx.globalAlpha=1;
   const d=Math.abs(X-DIV.x)+Math.abs(Y-DIV.y)*1.4;if(d<best){best=d;LOOK={x:X,y:Y}}}}
 if(best>420)LOOK=null}
// bioluminiscence: kreslí se přes tmu hlubiny (lighter), lum = jak moc je tma
function lifeGlow(t,deep){const lum=Math.min(1,.25+deep*1.1);if(!LF.on.length)return;cx.save();cx.globalCompositeOperation="lighter";
 for(const o of LF.on){if(!isGlow(o))continue;
  if(o.type==="school"){const S=FSP[o.sp],m=o.m;for(let i=0;i<m;i++){const a=o.F[i],X=a.x,Y=o.ay+a.y,fd=i===m-1?o.fd:1;if(o.proc==="squid"){for(let j=0;j<4;j++)glow(X+face(a.f)*(j*7-6)*a.z,Y+(j%2?2:-2),5,"90,170,255",lum*fd*(.5+.5*Math.sin(t/240+i+j)));continue}
   if(!S||!S.pp)continue;const ga=lum*fd*(.55+.45*Math.sin(t/330+i));if(Q<1){glow(X,Y,S.L*o.sc*a.z*.32,S.gl,ga*.7);continue}cx.globalAlpha=ga;fishLights(S,a,X,Y,o.sc*a.z,agAng(a,.55),a.f)}}
  else{const X=o.x,Y=o.ay+o.y,f=face(o.f);
   if(o.k==="fish"){const S=FSP[o.sp];cx.globalAlpha=lum*.85;fishLights(S,o,X,Y,o.sc,agAng(o,.4),o.f);glow(X+f*S.L*.5,Y+S.L*.1,7,"255,80,70",lum*.7);glow(X+f*S.L*.42,Y+S.L*.28,6,"150,200,255",lum*(.6+.4*Math.sin(t/300)))}
   else if(o.k==="angler"){const[lx,ly]=lurePos(o),g=.7+Math.sin(t/280)*.3;glow(X+f*lx*o.sc,Y+ly*o.sc,34,"140,230,255",lum*g*.55);glow(X+f*lx*o.sc,Y+ly*o.sc,9,"200,250,255",lum*g)}
   else if(o.k==="gulper")glow(X-f*196,Y+Math.sin(o.ph-28*.35)*18,12,"255,110,190",lum*(.6+.4*Math.sin(t/250)));
   else{const g=GLOWS[o.k];if(g)g(o,X,Y,t,lum,o.sc,f)}}}
 cx.restore();cx.globalAlpha=1}

/* ---------- vzdálené siluety (paralaxa 0,45: pohybují se pomaleji, tlumené vodou): keporkak, vorvaň, žraloci, hejno ---------- */
const FAR=[{k:"hump",d:150,xf:.75,v:-9,s:1},{k:"sharks",d:90,xf:.2,v:14,s:1},{k:"cloud",d:420,xf:.3,v:6,s:1},{k:"sperm",d:1250,xf:.3,v:10,s:1},{k:"hump",d:620,xf:.2,v:7,s:.8}];
function farLife(t,yFar,sY,fa=1){const a0=Math.max(0,1-depth/3000)*fa*qf(1);if(a0<=0)return;
 for(const o of FAR){const y=yFar(o.d);if(y<sY+40||y<-200||y>H+200)continue;const span=W+700,x=((W*o.xf+o.v*t/1000)%span+span)%span-350,dir=o.v<0?-1:1,al=a0*(o.k==="cloud"?.16:.2);
  cx.save();cx.translate(x,y);cx.scale(dir*o.s,o.s);cx.fillStyle=`rgba(0,10,24,${al})`;const ph=t/1600;
  if(o.k==="hump"){cx.beginPath();cx.moveTo(150,4);cx.quadraticCurveTo(140,-22,70,-26);cx.quadraticCurveTo(-60,-24,-150,-4);cx.quadraticCurveTo(-170,-2+Math.sin(ph)*6,-200,-26+Math.sin(ph)*10);cx.quadraticCurveTo(-186,0,-204,22+Math.sin(ph)*10);cx.quadraticCurveTo(-172,8,-150,6);cx.quadraticCurveTo(-40,26,80,24);cx.quadraticCurveTo(140,20,150,4);cx.fill();
   cx.beginPath();cx.moveTo(70,14);cx.quadraticCurveTo(20,60+Math.sin(ph*.7)*8,-30,76+Math.sin(ph*.7)*10);cx.quadraticCurveTo(10,40,46,16);cx.fill()}
  else if(o.k==="sperm"){cx.beginPath();cx.moveTo(130,-26);cx.quadraticCurveTo(140,-26,140,-12);cx.lineTo(138,16);cx.quadraticCurveTo(128,28,96,26);cx.quadraticCurveTo(0,26,-90,10);cx.quadraticCurveTo(-130,4,-150,2);cx.quadraticCurveTo(-170,-4+Math.sin(ph)*8,-190,-24+Math.sin(ph)*10);cx.quadraticCurveTo(-176,0,-192,22+Math.sin(ph)*10);cx.quadraticCurveTo(-166,6,-150,-4);cx.quadraticCurveTo(-60,-24,30,-30);cx.closePath();cx.fill()}
  else if(o.k==="sharks"){for(let i=0;i<3;i++){cx.save();cx.translate(i*70-70,i%2*26-10);cx.scale(.45,.45);cx.beginPath();cx.moveTo(80,0);cx.quadraticCurveTo(40,-18,-60,-4);cx.lineTo(-90,-26+Math.sin(ph*3+i)*4);cx.lineTo(-80,0);cx.lineTo(-92,16);cx.lineTo(-60,4);cx.quadraticCurveTo(30,16,80,0);cx.moveTo(10,-12);cx.lineTo(-6,-34);cx.lineTo(-18,-10);cx.fill();cx.restore()}}
  else{cx.beginPath();for(let i=0;i<40;i++){const an=i*2.4+t/3000,r=12+(i*17)%70;cx.moveTo(Math.cos(an)*r*1.6+3,Math.sin(an)*r*.5);cx.ellipse(Math.cos(an)*r*1.6,Math.sin(an)*r*.5,3,1.1,0,0,TAU)}cx.fill()}
  cx.restore()}}
