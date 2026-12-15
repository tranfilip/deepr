// Deepr – potápěč: postava s kostrou (trup, paže, stehna, lýtka, ploutve zvlášť), kop od kyčle s pružnými ploutvemi,
// dech v rytmu (nádech = pauza a mírné nadnesení, výdech = shluk bublin z automatiky), neutrální vztlak při stání,
// rychlé zanoření, zaváhání po chybě, sprint při sérii, natočení hlavy ke zvířatům; bubliny; duchové soupeřů ve výzvě.
// Navazuje na src/vykreslovani.js a src/zvirata.js; hlavní smyčku draw spouští až konec tohoto souboru.

/* ---------- vzhled a stav animace ---------- */
const DSC=1.1; // lokální jednotky postavy → px (pod vodou; původně 1,18 – potápěč je o ~7 % menší)
const SUIT={s1:"#111922",s2:"#24364a",s3:"#3a5470",acc:"#ff8a6b",blade:"#ff7a55",bcd:"#1a2129",bcd2:"#2f3b48",k:"m"};
// stav animace: fáze a síla kopu, dech, natočení hlavy, ruce; mění ho diverAnim podle hry, diver ho jen čte (duchové mají vlastní)
const DV={kp:0,ka:.22,kf:.8,look:0,flare:0,br:.2,fl:0,lastHurt:0,dy:0,dTilt:0,turn:0,hover:0,spr:0,lastTilt:0,emit:0};
const HIP=[-17,1],TH=26,SH=24,FL=33,SHO=[14,-2.5],UA=14.5,FA=13,NECK=[25,-5];
const smooth=(v,to,k)=>v+(to-v)*Math.min(1,k);
function diverAnim(t,dt,vms,swim,tilt){const s=dt/1000,mv=clp(Math.abs(vms)/70,0,1),spr=clp((vms-240)/380,0,1),hov=swim?clp(1-mv*1.4-kick,0,1):0;
 DV.hover=smooth(DV.hover,hov,s*1.4);DV.spr=smooth(DV.spr,spr,s*3);
 // chyba: zaváhání – nohy se zastaví, ruce se rozhodí, krátké vyplavání nahoru a pak zase dolů
 if(hurt>DV.lastHurt+.3)DV.fl=1;DV.lastHurt=hurt;DV.fl=Math.max(0,DV.fl-s/1.6);const fc=DV.fl>0?Math.sin(Math.PI*(1-DV.fl)):0;
 let amp=Math.min(.42,.1+mv*.16+kick*.12+DV.spr*.1),frq=.42+mv*.5+kick*.75+DV.spr*.95;amp*=1-fc*.75;if(!swim&&S.m!=="roll")amp=.18;
 DV.ka=smooth(DV.ka,amp,s*4);DV.kf=smooth(DV.kf,frq,s*4);DV.kp+=s*DV.kf*TAU*(RM?.6:1);
 // dech: perioda kratší při námaze; nádech nadnese, výdech potopí (neutrální vztlak)
 const per=4.4-mv*1.1-DV.spr*1.1;DV.br=(DV.br+s/per)%1;
 DV.dy=-Math.sin(DV.br*TAU)*2.4*(.35+DV.hover)-fc*24;DV.dTilt=-fc*.5;DV.flare=smooth(DV.flare,fc,s*6);
 const tr=(tilt-DV.lastTilt)/Math.max(s,.001);DV.lastTilt=tilt;DV.turn=smooth(DV.turn,clp(Math.abs(tr)*.05,0,.1),s*5)}
// hlava se natočí k nejbližšímu živočichovi (LOOK ze src/zvirata.js), jen omezeně a plynule
function diverLook(hx,hy,tilt,dt){let to=0;if(LOOK&&DV.fl<.1&&DV.spr<.5){const dx=LOOK.x-hx,dy=LOOK.y-hy,a=Math.atan2(dy,dx)-tilt,an=Math.atan2(Math.sin(a),Math.cos(a));if(Math.abs(an)<1.9)to=clp(an,-.45,.35)}DV.look=smooth(DV.look,to,dt/600)}

/* ---------- kreslení ---------- */
// zúžená „tobolka“ (končetina) jako podcesta: kruh r1 v (x1,y1), kruh r2 v (x2,y2) a tečny mezi nimi
function capsule(x1,y1,r1,x2,y2,r2){const a=Math.atan2(y2-y1,x2-x1),n=a+Math.PI/2;cx.moveTo(x1+Math.cos(n)*r1,y1+Math.sin(n)*r1);cx.arc(x1,y1,r1,n,n+Math.PI);cx.lineTo(x2-Math.cos(n)*r2,y2-Math.sin(n)*r2);cx.arc(x2,y2,r2,n+Math.PI,n+TAU);cx.closePath()}
// odlesk (světlo shora) a šev podél horní hrany končetiny
function limbHl(x1,y1,r1,x2,y2,r2,a){let nx=y2-y1,ny=x1-x2;const l=Math.hypot(nx,ny)||1;nx/=l;ny/=l;if(ny>0){nx=-nx;ny=-ny}cx.strokeStyle=`rgba(190,235,255,${a})`;cx.lineWidth=.8;cx.beginPath();cx.moveTo(x1+nx*r1*.62,y1+ny*r1*.62);cx.lineTo(x2+nx*r2*.62,y2+ny*r2*.62);cx.stroke()}
// dvoukloubová inverzní kinematika (rameno → loket → zápěstí): loket vždy „dolů“ (k břichu)
function ik(sx,sy,tx,ty,l1,l2){let dx=tx-sx,dy=ty-sy,d=Math.hypot(dx,dy)||1;const m=(l1+l2)*.985;if(d>m){dx*=m/d;dy*=m/d;d=m}const b=Math.atan2(dy,dx),a=Math.acos(clp((l1*l1+d*d-l2*l2)/(2*l1*d),-1,1));
 const e1=[sx+Math.cos(b+a)*l1,sy+Math.sin(b+a)*l1],e2=[sx+Math.cos(b-a)*l1,sy+Math.sin(b-a)*l1],e=e1[1]>e2[1]?e1:e2;return[e,[sx+dx,sy+dy]]}
// noha: kyčel → koleno → kotník; plavání = kop od kyčle (koleno se pokrčí se zpožděním), sed = stehna dopředu, lýtka dolů
function legJ(o,A,kk,leg,tuck,t,ph){const p=(ph===undefined?A.kp:ph)+o,amp=A.ka*kk,th=amp*1.15*Math.sin(p)+.05,kn=amp*1.25*(.5+.5*Math.sin(p+1.25))+.07;
 let kx=HIP[0]-Math.cos(th)*TH,ky=HIP[1]+Math.sin(th)*TH;const sa=th-kn;let ax=kx-Math.cos(sa)*SH,ay=ky+Math.sin(sa)*SH;
 if(leg>0){const sw=Math.sin(t/820+o)*.1*(1-tuck),aT=Math.PI/2-tuck*.9+(o?.1:0),aS=aT+Math.PI/2+tuck*.5+sw,qx=HIP[0]+Math.cos(aT)*TH,qy=HIP[1]+Math.sin(aT)*TH;
  kx+=(qx-kx)*leg;ky+=(qy-ky)*leg;ax+=(qx+Math.cos(aS)*SH-ax)*leg;ay+=(qy+Math.sin(aS)*SH-ay)*leg}
 return[kx,ky,ax,ay]}
function legDraw(o,A,kk,leg,tuck,t,C,far){const[kx,ky,ax,ay]=legJ(o,A,kk,leg,tuck,t),[,,,ay0]=legJ(o,A,kk,leg,tuck,t,A.kp-.35);
 const sc=far?C.s1:C.s2;cx.fillStyle=far?"#0b1118":C.s1;cx.beginPath();capsule(HIP[0],HIP[1],5.4,kx,ky,4);capsule(kx,ky,3.9,ax,ay,2.6);cx.fill();
 if(!far){cx.fillStyle=C.s3;cx.beginPath();capsule(HIP[0]+.5,HIP[1]+1.5,2.2,kx+.5,ky+1.2,1.6);cx.fill(); // boční panel
  cx.fillStyle="rgba(140,160,180,.35)";cx.beginPath();cx.ellipse(kx+.4,ky+1.8,3,2,Math.atan2(ky-HIP[1],kx-HIP[0]),0,TAU);cx.fill(); // chránič kolena
  limbHl(HIP[0],HIP[1],5.4,kx,ky,4,.3);limbHl(kx,ky,3.9,ax,ay,2.6,.25)}
 // ploutev: kapsa na nohu, pak list, který se ohýbá proti pohybu nohy (zpoždění = pružný materiál)
 let ux=ax-kx,uy=ay-ky;const ul=Math.hypot(ux,uy)||1;ux/=ul;uy/=ul;const fa=Math.atan2(uy,ux)-.1*(1-leg)-leg*1.15,dx=Math.cos(fa),dy=Math.sin(fa),nx=-dy,ny=dx;
 const vel=(ay-ay0)*(1-leg),del=clp(vel*.11,-1,1)*(.55+A.ka)*FL*.62,x0=ax+dx*2,y0=ay+dy*2,x2=ax+dx*FL+nx*del,y2=ay+dy*FL+ny*del,x1=ax+dx*FL*.55+nx*del*.15,y1=ay+dy*FL*.55+ny*del*.15;
 const Lp=[],Rp=[];for(let i=0;i<=6;i++){const u=i/6,v=1-u,px=v*v*x0+2*v*u*x1+u*u*x2,py=v*v*y0+2*v*u*y1+u*u*y2,tx=2*v*(x1-x0)+2*u*(x2-x1),ty=2*v*(y1-y0)+2*u*(y2-y1),tl=Math.hypot(tx,ty)||1,w=2+u*4.4-u*u*2.3;Lp.push(px-ty/tl*w,py+tx/tl*w);Rp.push(px+ty/tl*w,py-tx/tl*w)}
 cx.fillStyle=far?"rgba(150,70,55,.9)":C.blade;cx.beginPath();cx.moveTo(Lp[0],Lp[1]);for(let i=2;i<Lp.length;i+=2)cx.lineTo(Lp[i],Lp[i+1]);for(let i=Rp.length-2;i>=0;i-=2)cx.lineTo(Rp[i],Rp[i+1]);cx.closePath();cx.fill();
 cx.strokeStyle=far?"rgba(20,20,24,.9)":"#1b1d22";cx.lineWidth=1;cx.beginPath();cx.moveTo(Lp[0],Lp[1]);for(let i=2;i<Lp.length;i+=2)cx.lineTo(Lp[i],Lp[i+1]);cx.moveTo(Rp[0],Rp[1]);for(let i=2;i<Rp.length;i+=2)cx.lineTo(Rp[i],Rp[i+1]);cx.stroke();
 if(!far){cx.strokeStyle="rgba(255,255,255,.28)";cx.lineWidth=.6;cx.beginPath();cx.moveTo(x0,y0);cx.quadraticCurveTo(x1,y1,x2,y2);cx.stroke()}
 cx.fillStyle=far?"#08090b":"#16181c";cx.beginPath();capsule(ax-dx*1.5,ay-dy*1.5,3,ax+dx*9,ay+dy*9,2.2);cx.fill();
 if(!far){cx.strokeStyle="rgba(200,220,235,.25)";cx.lineWidth=.6;cx.beginPath();cx.moveTo(ax-dx*1+nx*2.4,ay-dy*1+ny*2.4);cx.lineTo(ax+dx*8+nx*1.6,ay+dy*8+ny*1.6);cx.stroke()}
 return[x2,y2]}
// paže: cíl zápěstí podle situace (klidně pod hrudí, při sprintu podél těla, po chybě rozhozené dopředu, na lodi / při seskoku podle P)
function armDraw(far,A,P,leg,hand,rx,ry,C,t){const s=far?[SHO[0]-1.5,SHO[1]-2.2]:SHO,sw=Math.sin(t/1700+(far?1.3:0))*1.2+A.turn*18;
 let tx=far?10:13,ty=(far?9.5:11)+sw;const sp=A.spr||0,fl=A.flare||0;tx+=(-14-tx)*sp;ty+=(6.5-ty)*sp;tx+=(31-tx)*fl;ty+=(15-ty)*fl;
 if(leg>0){const bx=far?-12:-9,by=far?-8:16;tx+=(bx-tx)*leg*(1-hand);ty+=(by-ty)*leg*(1-hand)}
 if(!far&&hand>0){tx+=(rx+1.5-tx)*hand;ty+=(ry+2.5-ty)*hand}
 const[[ex,ey],[wx,wy]]=ik(s[0],s[1],tx,ty,UA,FA);cx.fillStyle=far?"#0b1118":C.s1;cx.beginPath();capsule(s[0],s[1],3.5,ex,ey,2.7);capsule(ex,ey,2.7,wx,wy,2.2);cx.fill();
 if(!far){cx.fillStyle=C.s3;cx.beginPath();capsule(s[0],s[1]-.8,1.7,ex,ey-.6,1.1);cx.fill();limbHl(s[0],s[1],3.5,ex,ey,2.7,.28);limbHl(ex,ey,2.7,wx,wy,2.2,.22)}
 const fa=Math.atan2(wy-ey,wx-ex);cx.fillStyle=far?"#07090c":"#0d1116";cx.beginPath();cx.ellipse(wx+Math.cos(fa)*2,wy+Math.sin(fa)*2,3.3,2.5,fa,0,TAU);cx.fill();
 if(!far){// počítač na zápěstí
  cx.save();cx.translate(wx-Math.cos(fa)*4,wy-Math.sin(fa)*4);cx.rotate(fa);cx.fillStyle="#22262c";cx.beginPath();cx.roundRect(-3,-2.9,6,5.8,1.4);cx.fill();cx.fillStyle="#7fe6ff";cx.globalAlpha*=.85;cx.fillRect(-2,-1.9,4,3.8);cx.globalAlpha/= .85;
  cx.fillStyle="#0b3240";cx.fillRect(-1.5,-1.1,2.6,.6);cx.fillRect(-1.5,.2,1.8,.6);cx.restore()}}
/* Potápěč. P (scéna u lodi): {leg 0–1 sed, tuck 0–1 schoulení, neck natočení hlavy, hand 0–1 ruka u masky, kk síla kopu};
   G (duch): vlastní stav animace a barvy neoprenu. Lokální soustava: hlava vpravo, záda nahoře, kyčel v (−17, 1). */
function diver(x,y,t,tilt,P,G){const A=G||DV,C=G&&G.suit||SUIT,leg=P?P.leg:0,tuck=P?P.tuck:0,neck=P?P.neck:A.look||0,hand=P?P.hand:0,kk=P?P.kk:1;
 cx.save();cx.translate(x,y);cx.rotate(tilt);cx.scale(DSC,DSC*(1-(A.turn||0)));
 const[rx0,ry0]=rot2(37.5-NECK[0],1-NECK[1],neck),rx=NECK[0]+rx0,ry=NECK[1]+ry0;
 // vzdálená noha a paže (tmavší), láhev a trup
 legDraw(Math.PI,A,kk,leg,tuck,t,C,true);armDraw(true,A,P,leg,hand,rx,ry,C,t);
 cx.fillStyle=gcache("dtk"+C.k,()=>{const g=cx.createLinearGradient(0,-23.5,0,-10);g.addColorStop(0,"#fff2c2");g.addColorStop(.18,"#f0cf63");g.addColorStop(.55,"#d29f22");g.addColorStop(1,"#7d5a10");return g});cx.beginPath();cx.roundRect(-25,-23.3,39,12.6,6.3);cx.fill();
 cx.fillStyle="#1d1f23";cx.beginPath();cx.roundRect(-25.5,-23.6,6.5,13.2,[6,1.5,1.5,6]);cx.fill();cx.fillRect(-11,-23.6,3,13.2);cx.fillRect(3,-23.6,3,13.2);
 const hi=Q>=1||!!G;if(hi){cx.strokeStyle="rgba(255,255,255,.6)";cx.lineWidth=1.1;cx.beginPath();cx.moveTo(-18,-20.6);cx.lineTo(10,-20.6);cx.stroke();cx.strokeStyle="rgba(120,80,10,.5)";cx.lineWidth=.7;cx.beginPath();cx.moveTo(-18,-12.4);cx.lineTo(10,-12.4);cx.stroke()}
 cx.fillStyle="#b9c2ca";cx.fillRect(13,-20.5,4.5,6.4);cx.fillStyle="#2a2d32";cx.beginPath();cx.ellipse(15.2,-22.6,3,1.4,0,0,TAU);cx.fill();cx.fillStyle="#cdd5dc";cx.beginPath();cx.roundRect(17,-20.2,6,6.2,1.6);cx.fill();cx.fillStyle="rgba(255,255,255,.6)";cx.fillRect(17.6,-19.6,4.6,1);
 cx.fillStyle=gcache("dto"+C.k,()=>{const g=cx.createLinearGradient(0,-11,0,9);g.addColorStop(0,C.s2);g.addColorStop(.45,C.s1);g.addColorStop(1,"#070b10");return g});
 cx.beginPath();cx.moveTo(-22.5,-4);cx.bezierCurveTo(-14,-10.5,6,-11,19,-9.2);cx.quadraticCurveTo(25.5,-7.5,25,-2);cx.quadraticCurveTo(24,6,15,7.8);cx.bezierCurveTo(6,9.7,-6,8.4,-14,8.2);cx.quadraticCurveTo(-23.5,7.4,-23.5,1);cx.closePath();cx.fill();
 if(hi){cx.strokeStyle="rgba(150,190,220,.14)";cx.lineWidth=.7;cx.beginPath();cx.moveTo(-22,1.5);cx.bezierCurveTo(-8,3,8,3,22,1);cx.stroke()} // šev neoprenu
 // vesta BCD: vak na zádech, popruhy, kapsy, D-kroužky, oranžové lemování
 cx.fillStyle=gcache("dbc"+C.k,()=>{const g=cx.createLinearGradient(0,-14,0,9);g.addColorStop(0,C.bcd2);g.addColorStop(.6,C.bcd);g.addColorStop(1,"#0b0e12");return g});
 cx.beginPath();cx.moveTo(-9.5,-9);cx.bezierCurveTo(-9,-14.5,15,-15,20.5,-10);cx.quadraticCurveTo(23,-4,18.5,6.8);cx.quadraticCurveTo(6,9.6,-8,8);cx.quadraticCurveTo(-10.5,0,-9.5,-9);cx.fill();
 cx.strokeStyle=C.acc;cx.lineWidth=1;cx.beginPath();cx.moveTo(20.5,-10);cx.quadraticCurveTo(23,-4,18.5,6.8);cx.stroke();
 cx.fillStyle="#0e1216";cx.beginPath();cx.moveTo(18,-9.5);cx.lineTo(21.5,-8.8);cx.lineTo(14.5,5.5);cx.lineTo(11.5,4.8);cx.fill();cx.fillRect(-3,4.4,16,2.6);
 cx.fillStyle="#262f39";cx.beginPath();cx.roundRect(-7,0,8.5,7,2);cx.fill();
 if(hi){cx.strokeStyle="rgba(255,255,255,.15)";cx.lineWidth=.5;cx.beginPath();cx.moveTo(-6.4,1.6);cx.lineTo(.8,1.6);cx.stroke();
 cx.strokeStyle="#c8d0d6";cx.lineWidth=.8;cx.beginPath();cx.arc(11,3.4,1.3,0,Math.PI);cx.moveTo(-2,-.4);cx.arc(-2,-1.7,1.3,Math.PI*.5,Math.PI*1.5);cx.stroke();
 cx.strokeStyle="rgba(190,235,255,.35)";cx.lineWidth=.9;cx.beginPath();cx.moveTo(-8,-11.6);cx.bezierCurveTo(0,-14.8,12,-14.6,19.5,-11);cx.stroke()}
 // opasek se závažími
 cx.fillStyle="#0c0d0f";cx.beginPath();cx.moveTo(-15.8,-6.5);cx.lineTo(-12.2,-7.4);cx.lineTo(-12,8.7);cx.lineTo(-15.6,8.4);cx.fill();
 cx.fillStyle="#4b5157";cx.beginPath();cx.roundRect(-16.6,-3.5,5.4,4.6,1.2);cx.roundRect(-16.4,2.6,5,3.8,1.2);cx.fill();cx.fillStyle="rgba(255,255,255,.2)";cx.fillRect(-16,-3,4.2,.8);
 cx.fillStyle="#cfd6dc";cx.fillRect(-15.4,6.6,3.6,2.6);cx.fillStyle="#7d858c";cx.fillRect(-14.6,7.3,2,1.2);
 // hadice: automatika (černá, přes rameno k ústům), octopus (žlutá, k hrudi), manometr (k boku), inflátor (vroubkovaná)
 cx.lineCap="round";cx.strokeStyle="#15181c";cx.lineWidth=2;cx.beginPath();cx.moveTo(22.5,-15.5);cx.bezierCurveTo(31,-17.5,rx-1,ry-10,rx-.5,ry-1.5);cx.stroke();
 cx.strokeStyle="#e6b72e";cx.lineWidth=1.6;cx.beginPath();cx.moveTo(21.5,-13.5);cx.bezierCurveTo(16,-2,20,9,12.5,8.6);cx.stroke();cx.fillStyle="#e6b72e";cx.beginPath();cx.arc(11,8.8,2.3,0,TAU);cx.fill();cx.fillStyle="#2a2d32";cx.beginPath();cx.arc(10.5,8.9,1.1,0,TAU);cx.fill();
 const sw=Math.sin(t/700)*1.2*(1-leg);cx.strokeStyle="#15181c";cx.lineWidth=1.4;cx.beginPath();cx.moveTo(20,-13);cx.bezierCurveTo(12,-2,3,4,-2,9.5+sw);cx.stroke();
 cx.fillStyle="#24282e";cx.beginPath();cx.roundRect(-7.4,8.2+sw,7.6,5.4,2.2);cx.fill();cx.fillStyle="#e6edf1";cx.beginPath();cx.arc(-1.8,10.9+sw,2.1,0,TAU);cx.fill();cx.fillStyle="#9fe3f0";cx.beginPath();cx.arc(-5.3,10.9+sw,1.5,0,TAU);cx.fill();cx.strokeStyle="#d0303a";cx.lineWidth=.7;cx.beginPath();cx.moveTo(-1.8,10.9+sw);cx.lineTo(-.8,9.6+sw);cx.stroke();
 cx.strokeStyle="#3a4047";cx.lineWidth=2.3;cx.beginPath();cx.moveTo(19.5,-16.5);cx.bezierCurveTo(27,-14,22,-2,17.5,3.6);cx.stroke();if(hi){cx.strokeStyle="rgba(150,160,170,.5)";cx.lineWidth=.6;cx.setLineDash([.8,1.3]);cx.stroke();cx.setLineDash([])}
 cx.fillStyle="#565d66";cx.beginPath();cx.roundRect(15.5,3,4.8,3.6,1);cx.fill();cx.lineCap="butt";
 // blízká noha přes trup
 legDraw(0,A,kk,leg,tuck,t,C,false);
 // hlava s kuklou, maskou (sklo s odleskem, oči za sklem), automatikou s výdechovým ventilem a čelovkou; otáčí se v krku
 cx.save();if(neck){cx.translate(NECK[0],NECK[1]);cx.rotate(neck);cx.translate(-NECK[0],-NECK[1])}
 cx.fillStyle=gcache("dhd"+C.k,()=>{const g=cx.createRadialGradient(27,-10,1,30,-6,10);g.addColorStop(0,C.s3);g.addColorStop(.55,C.s2);g.addColorStop(1,C.s1);return g});cx.beginPath();cx.arc(30,-6,8.6,0,TAU);cx.fill();
 cx.fillStyle="#b98a74";cx.beginPath();cx.ellipse(37,-2.6,2.6,3.4,0,0,TAU);cx.fill(); // tvář pod maskou
 cx.strokeStyle="#0b0f14";cx.lineWidth=1.6;cx.beginPath();cx.arc(30,-6,8,-2.45,-.75);cx.stroke();
 cx.fillStyle="#101215";cx.beginPath();cx.roundRect(30.6,-14,11.8,10.8,3.6);cx.fill();
 cx.fillStyle=gcache("dms",()=>{const g=cx.createLinearGradient(32,-13,41,-3);g.addColorStop(0,"#dffbff");g.addColorStop(.3,"#7fd3ea");g.addColorStop(.7,"#2b7ea3");g.addColorStop(1,"#0f3d5a");return g});cx.beginPath();cx.roundRect(32,-12.6,9.2,8.2,2.6);cx.fill();
 cx.fillStyle="rgba(230,190,170,.55)";cx.beginPath();cx.ellipse(37.2,-8,2.6,1.9,0,0,TAU);cx.fill();cx.fillStyle="#1c1410";cx.beginPath();cx.ellipse(37.8,-8.2,1,1.2,0,0,TAU);cx.fill();
 cx.fillStyle="rgba(255,255,255,.75)";cx.beginPath();cx.moveTo(33,-11.8);cx.lineTo(35.8,-11.8);cx.lineTo(33.8,-6.8);cx.lineTo(33,-6.8);cx.fill();cx.fillStyle="rgba(255,255,255,.35)";cx.fillRect(38.6,-11.8,.9,5.4);
 if(hi){cx.strokeStyle="rgba(200,230,245,.5)";cx.lineWidth=.6;cx.beginPath();cx.roundRect(32,-12.6,9.2,8.2,2.6);cx.stroke()}
 cx.strokeStyle="#0d1014";cx.lineWidth=2;cx.beginPath();cx.moveTo(31,-9.5);cx.quadraticCurveTo(26,-12.5,21.8,-8);cx.stroke();
 cx.fillStyle="#1a1d21";cx.beginPath();cx.arc(39.4,1.2,3.7,0,TAU);cx.fill();cx.fillStyle="#3d444c";cx.beginPath();cx.ellipse(40.4,1,2.4,2.9,0,0,TAU);cx.fill();cx.fillStyle="#8a939c";cx.beginPath();cx.arc(40.8,.6,1.1,0,TAU);cx.fill();
 cx.fillStyle="#141619";cx.beginPath();cx.moveTo(36.4,4);cx.quadraticCurveTo(38.6,6.6,41.4,4);cx.lineTo(40.6,3);cx.lineTo(37.2,3);cx.fill();cx.fillStyle="#2b3036";cx.fillRect(35.6,-.3,2.4,2.2);
 cx.fillStyle="#22262b";cx.beginPath();cx.roundRect(24.6,-17.4,7.6,4.8,1.6);cx.fill();cx.fillStyle="#fff6d6";cx.beginPath();cx.ellipse(32.1,-15,1,1.9,0,0,TAU);cx.fill();cx.fillStyle="rgba(255,255,255,.35)";cx.fillRect(25.4,-16.8,5,.8);
 if(hi){cx.strokeStyle="rgba(190,235,255,.5)";cx.lineWidth=1;cx.beginPath();cx.arc(30,-6,8.6,-2.75,-1.45);cx.stroke()}
 cx.restore();
 // blízká paže (před skokem drží masku a automatiku)
 armDraw(false,A,P,leg,hand,rx,ry,C,t);
 if(hi){cx.strokeStyle="rgba(190,235,255,.45)";cx.lineWidth=1;cx.beginPath();cx.moveTo(-22,-4.6);cx.bezierCurveTo(-18,-8,-12,-9.6,-9.5,-9.8);cx.stroke()}
 cx.restore()}
// poloha čelovky a úst na obrazovce (natočení hlavy se počítá)
function head(x,y,tilt){const[a,b]=rot2(31.6-NECK[0],-14.6-NECK[1],DV.look),lx=(NECK[0]+a)*DSC,ly=(NECK[1]+b)*DSC,c=Math.cos(tilt),s=Math.sin(tilt);return[x+c*lx-s*ly,y+s*lx+c*ly]}
function mouth(x,y,tilt){const[a,b]=rot2(38.8-NECK[0],5.5-NECK[1],DV.look),lx=(NECK[0]+a)*DSC,ly=(NECK[1]+b)*DSC,c=Math.cos(tilt),s=Math.sin(tilt);return[x+c*lx-s*ly,y+s*lx+c*ly]}
// konec ploutve (pro záblesky planktonu): přibližně
function finTip(x,y,tilt,sc){const lx=-98*DSC*sc,ly=2*DSC*sc,c=Math.cos(tilt),s=Math.sin(tilt);return[x+c*lx-s*ly,y+s*lx+c*ly]}

/* ---------- dech a bubliny: výdech = shluk bublin z výdechového ventilu; bubliny stoupají, zvětšují se a kolébají ---------- */
function breathe(mx,my,under,dt){const ex=DV.br>.56&&DV.br<.98;if(!under||!ex){DV.emit=0;return}
 DV.emit-=dt;if(DV.emit>0||bub.length>90)return;const first=DV.br<.61;DV.emit=first?70:120+Math.random()*90;
 const n=first?3:1+(Math.random()<.5);for(let i=0;i<n;i++)bub.push({x:mx+(Math.random()-.5)*4,y:my,r:first?Math.random()*2.4+2:Math.random()*1.8+1,vy:Math.random()*.5+.9,d:i*25,w:Math.random()*6})}
function bubbles(t,dt,sY){cx.globalAlpha=depth>600?Math.max(.4,1-(depth-600)/2600):1; // v hlubině je vidí jen světlo čelovky
 for(let i=bub.length-1;i>=0;i--){const b=bub[i];if(b.d>0){b.d-=dt;continue}if(b.r0===undefined){b.r0=b.r;b.y0=b.y;b.age=0}
 b.age+=dt;const k=dt/16;b.y-=(b.vy+b.r*.06)*k;b.r=b.r0*Math.min(2.1,1+(b.y0-b.y)/520);b.x+=Math.sin(b.age/170+b.w)*.35*k+(b.sw?Math.cos(b.age/210+b.w)*b.sw*k*Math.max(0,1-b.age/1600):0);
 if(b.y<sY+3||b.y<-12){bub.splice(i,1);continue}
 const q=Math.sin(b.age/95+b.w)*.14,sx=1+q,sy=(1-q)*(b.r>4.2?.78:1);cx.drawImage(BUB,b.x-b.r*sx,b.y-b.r*sy,b.r*2*sx,b.r*2*sy)}cx.globalAlpha=1}
// záblesky světélkujícího planktonu za ploutvemi v hlubině (při silném kopu)
const FLASH=[];
function plankton(t,dt,fx,fy,deep){if(deep>.3&&DV.ka>.2&&FLASH.length<40&&Math.random()<dt*.012*DV.ka*(Q>=1?1:.5))FLASH.push({x:fx+(Math.random()-.5)*30,y:fy+(Math.random()-.5)*24,l:1,r:3+Math.random()*4});
 if(!FLASH.length)return;cx.save();cx.globalCompositeOperation="lighter";for(let i=FLASH.length-1;i>=0;i--){const f=FLASH[i];f.l-=dt/900;f.y-=dt*.006;if(f.l<=0){FLASH.splice(i,1);continue}glow(f.x,f.y,f.r*(1.5-f.l*.5),"120,235,255",f.l*deep)}cx.restore();cx.globalAlpha=1}

/* ---------- duchové soupeřů ve výzvě (RIV plní src/vyzva.js: {id, n, c barva, d cílová hloubka, y vyhlazená, st}) ----------
   Stejná postava jako hráč, jen poloprůhledná a s neoprenem v barvě soupeře. Kreslí se z předpřipravených spritů (8 fází
   kopu na barvu, jmenovka jako obrázek), takže ve snímku je jen pár drawImage – žádné gradienty, stíny ani text. */
const RIV=[],GSP=new Map(),GTAG=new Map(),G_F=8,G_W=196,G_H=110,G_OX=134,G_OY=56,G_SC=.8,G_LANE=[-.27,.27,-.17,.17,-.36,.36];
const shade=(c,k)=>{const m=/^#?([\da-f]{2})([\da-f]{2})([\da-f]{2})$/i.exec(c);if(!m)return c;return"#"+[1,2,3].map(i=>Math.round(parseInt(m[i],16)*k).toString(16).padStart(2,"0")).join("")};
// sprity ducha v barvě c: G_F fází kopu; ghostWarm postaví předem jeden snímek (během odpočtu výzvy, viz WARMQ), ghostSpr zbytek
function ghostFrame(c,a){const i=a.length,d=Math.min(devicePixelRatio||1,MOBILE?1.25:2)*G_SC,c0=cx,g0=GCX,suit=a.suit||(a.suit={s1:shade(c,.32),s2:shade(c,.62),s3:shade(c,.85),acc:c,blade:c,bcd:"#1a2129",bcd2:"#2f3b48",k:"g"+c});
 try{GCX=a.gc||(a.gc=new Map());const s=document.createElement("canvas");s.width=Math.ceil(G_W*d);s.height=Math.ceil(G_H*d);const b=s.getContext("2d");cx=b;
  b.setTransform(d,0,0,d,G_OX*d,G_OY*d);diver(0,0,i*1445/G_F,.12,null,{kp:i/G_F*TAU,ka:.3,look:0,flare:0,spr:0,turn:0,suit});b.setTransform(1,0,0,1,0,0);b.globalCompositeOperation="source-atop";b.globalAlpha=.22;b.fillStyle=c;b.fillRect(0,0,s.width,s.height);a.push(s)}
 finally{cx=c0;GCX=g0}}
function ghostSpr(c){let a=GSP.get(c);if(a&&a.length===G_F)return a;if(!a){a=[];GSP.set(c,a)}while(a.length<G_F)ghostFrame(c,a);a.gc=null;return a}
function ghostWarm(c){let a=GSP.get(c);if(!a){a=[];GSP.set(c,a)}if(a.length>=G_F)return false;ghostFrame(c,a);if(a.length===G_F)a.gc=null;return true}
function ghostTag(n,c){const k=n+"|"+c;let s=GTAG.get(k);if(s)return s;if(GTAG.size>60)GTAG.clear();const d=Math.min(devicePixelRatio||1,2),f="700 12px -apple-system,Inter,sans-serif";
 const m=document.createElement("canvas").getContext("2d");m.font=f;const w=Math.ceil(m.measureText(n).width)+26,h=20;s=document.createElement("canvas");s.width=w*d;s.height=h*d;const b=s.getContext("2d");b.scale(d,d);
 b.fillStyle="rgba(3,18,40,.66)";b.beginPath();b.roundRect(0,0,w,h,10);b.fill();b.fillStyle=c;b.beginPath();b.arc(10,10,3.6,0,7);b.fill();b.font=f;b.textBaseline="middle";b.fillStyle="#fff";b.fillText(n,18,10.5);s._w=w;s._h=h;GTAG.set(k,s);return s}
function rivals(t,dt,dxp,dyp){const sc=H/900,k=Math.min(1,dt/1400);for(const r of RIV)r.y+=(r.d-r.y)*k; // plynulé klesání do aktuální hloubky
 const L=RIV.map((r,i)=>[Math.abs(r.y-depth),r,i]).sort((a,b)=>a[0]-b[0]).slice(0,6);
 for(const[,r,i]of L){const x=Math.max(70,Math.min(W-70,dxp+G_LANE[i%6]*W))+Math.sin(t/2600+i*1.9)*10,y=dyp+(r.y-depth)*sc+Math.sin(t/1100+i)*5,tag=ghostTag(r.n,r.c);
  if(y<-60)continue;
  if(y>H+40){cx.globalAlpha=.85;cx.drawImage(tag,x-tag._w/2,H-34,tag._w,tag._h);cx.fillStyle=r.c;cx.beginPath();cx.moveTo(x-5,H-10);cx.lineTo(x+5,H-10);cx.lineTo(x,H-4);cx.fill();continue} // hlouběji než obrazovka: jmenovka dole
  const fin=r.st!=="play",F=ghostSpr(r.c);cx.globalAlpha=fin?.3:.58;cx.drawImage(F[Math.floor((t+i*370)/1445*G_F)%G_F],x-G_OX*G_SC,y-G_OY*G_SC,G_W*G_SC,G_H*G_SC);
  cx.globalAlpha=fin?.5:.9;cx.drawImage(tag,x-tag._w/2,y-G_OY*G_SC-10,tag._w,tag._h)}
 cx.globalAlpha=1}

draw.good=0;draw.ups=0;draw.bad=0;draw.cool=0;draw.rs=0;
// návrat na skrytou kartu: snímky (requestAnimationFrame) mezitím stály; první snímek po návratu počítá s běžnou délkou,
// ať pauza nezvedne průměr délky snímku (adaptivní kvalita) ani neposune animace o kus
document.addEventListener("visibilitychange",()=>{if(!document.hidden)draw.rs=1});
requestAnimationFrame(draw); // hlavní smyčka až po načtení všech kreslicích skriptů
