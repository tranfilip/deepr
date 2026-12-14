// Deepr – Režimy „Vyšší, nebo nižší?“ a „Odhad“ (otázky, odpovědi, konec hry), spuštění hry a napojení zvuků (src/audio.js) všech režimů a přístupnosti.
// Skripty se načítají v pořadí z index.html a sdílejí horní const/let/function (klasické skripty, bez build kroku).
/* ---------- režim „Vyšší, nebo nižší?“ ---------- */
// ch = výzva (src/vyzva.js): stejné otázky jako ostatní hráči, bez zápisu do paměti a rekordů, průběh se posílá na server
function startHL(ch){ch=chRun(ch,"hl");statGame("hl");track("game_start",{mode:"hl",lang:LANG,challenge:!!ch});run={mode:"hl",o2:HL_O2,pts:0,n:0,ok:0,res:[],items:new Set(),vc:{},lastV:[],streak:0,bestStreak:0,ch};
 launch(`<div class="prog" id="prog"><i id="bar"></i></div><div class="panel hlq" id="pn"></div><div class="duel" id="duel"></div><div class="hint hln" id="h"></div>`,null,askHL)}
function askHL(){busy=false;advT=null;card.onclick=null;run.n++;const p=run.ch?chPickHL(run):pickPair(ms,run);if(!run.ch)saveM();if(!p){endHL();return}run.p=p;
 if(run.n===1&&run.ch)chStarted(); // čas výzvy běží od první otázky
 const[a,b]=p.side,V=p.q?[p.q]:HLVQ[p.v]||[p.v,""];
 const L=hlLvl(run.n);if(run.n>1&&L!==hlLvl(run.n-1))toast(tt("hl.toastLvl",{l:LVN(L),m:fmtR(HL_MULT[L])}));
 run.paint=re=>{const V=p.q?[p.q]:HLVQ[p.v]||[p.v,""],pn=$("pn");pn.className="panel hlq";pn.innerHTML=`<div style="animation:${re===true?"none":"fade .45s both"}"><div class="qn"><span class="qp l${p.lvl}"><b class="qnum">#${run.n}</b><span class="lvl">${LVN(p.lvl)}</span><span class="bb" aria-hidden="true">${"<i></i>".repeat(p.lvl)}</span></span></div><div class="q">${esc(V[0])}</div></div>`};
 run.opts=()=>{for(const i of[0,1]){const o=$("o"+i);if(o){o.firstChild.textContent=[a,b][i].n;const v=$("v"+i);if(v&&o.disabled)v.textContent=fmtHL([a,b][i])}}const vs=card.querySelector(".vs");if(vs)vs.textContent=tt("hl.or");
  const d=$("duel");if(d)d.setAttribute("aria-label",tt("hl.pick"))};
 $("duel").innerHTML=[a,b].map((x,i)=>`<button class="opt" type="button" id="o${i}" style="--i:${i}"><b>${esc(x.n)}</b><span class="val" id="v${i}"></span></button>${i?"":`<span class="vs">${tt("hl.or")}</span>`}`).join("");
 $("o0").onclick=()=>pickHL(0);$("o1").onclick=()=>pickHL(1);$("h").textContent="";run.paint();run.opts();
 tick(HL_T+readT(V[0].length+a.n.length+b.n.length,50,12,3),()=>pickHL(-1))}
// hodnota se „načítá“ od nuly (krátká animace po odpovědi)
function countUp(el,x){const D=RM?0:750,t0=performance.now(),round=Number.isInteger(x.val)||x.val>=10;
 const f=t=>{const k=D?Math.min(1,Math.max(0,(t-t0)/D)):1,e=1-(1-k)**3,v=k>=1?x.val:round?Math.round(x.val*e):x.val*e;el.textContent=fmtHL(x,v);if(k<1)requestAnimationFrame(f)};requestAnimationFrame(f)}
function pickHL(i){if(busy||!run||run.mode!=="hl")return;busy=true;stopT();
 const{side:[a,b],r}=run.p,w=a.val>b.val?0:1,ok=i===w,W=[a,b][w];
 [a,b].forEach((x,k)=>{const o=$("o"+k);o.disabled=true;o.classList.add(k===w?"ok":k===i?"bad":"dim");countUp($("v"+k),x)});
 const lv=run.p.lvl,mult=HL_MULT[lv];let head;
 // texty výsledku jsou ve funkci head(): po změně jazyka je run.paint vykreslí znovu
 if(ok){const m=hlPoints(lv);run.pts+=m;run.ok++;run.streak++;run.bestStreak=Math.max(run.bestStreak,run.streak);const bonus=streakBonus(run.streak);run.pts+=bonus;setDepth(run.pts);
  const line=()=>tt("hl.line",{l:LVN(lv),m:fmtR(mult),p:fmt(m)}),k=run.streak;
  if(bonus){streakFx(k,bonus);o2({hot:1});head=()=>`<div class="tier" style="color:#ffd36e;text-shadow:0 0 40px #ffd36e">${tt("hl.streak",{n:k,m:fmt(bonus)})}</div><div class="sub">${tt("hl.ok")} · ${line()}</div>`}
  else{o2();burst("#8ef0c6",10+lv*6);buzz(12);const left=STREAK_N-k%STREAK_N;
   head=()=>`<div class="tier" style="color:#8ef0c6;text-shadow:0 0 34px #8ef0c688">${tt("hl.ok")}</div><div class="sub">${line()}</div>${k>=2?`<div class="sub s2">${tt("hl.toBonus",{k,n:left})}</div>`:""}`}}
 else{const lost=run.streak;run.streak=0;run.o2--;o2({i:run.o2,c:"pop"});ouch();const d=$("duel");d.classList.remove("shake");void d.offsetWidth;d.classList.add("shake");const o2n=run.o2;
  head=()=>`<div class="tier" style="color:#ffb0a5;text-shadow:0 0 30px #ff7a6a77">${tt(o2n<=0?"hl.out":i<0?"hl.time":"hl.lost")}</div><div class="sub">${i<0?tt(o2n>0?"hl.lostS":"hl.timeS"):""}${tt("hl.more",{n:esc(W.n)})}${lost>=3?tt("hl.ended",{n:lost}):""}</div>`}
 run.res.push({ok,r,lv});if(run.ch)chAnswer(ok,run.pts,run.o2);
 const P=run.p;run.paint=()=>{const pn=$("pn");pn.className="panel hlq res";pn.innerHTML=`<div>${head()}</div>`;
  const notes=P.fact?[]:a.note===b.note?[a.note]:[a.note&&`${a.n}: ${a.note}`,b.note&&`${b.n}: ${b.note}`];
  $("h").innerHTML=(P.fact?`<div class="fact"><b>${tt("hl.fact")}</b> ${esc(P.fact)}</div>`:"")+notes.filter(Boolean).map(n=>`<div class="src">${esc(n)}</div>`).join("")};run.paint();
 run.tapAt=performance.now()+450;card.onclick=()=>{if(advT&&performance.now()>run.tapAt)advHL()};
 clearTimeout(advT);advT=setTimeout(advHL,(ok?2500:3000)+(run.p.fact?1800:0))}
// bonus za sérii: velký nápis „+500 m / Série 5!“, záblesk, jiskry a bubliny, zrychlený ponor; vyšší série = výraznější (lv 1–4)
function streakFx(k,bonus){const lv=Math.min(4,Math.max(1,Math.round((k||5)/5))),f=$("flash");f.classList.add("gold","on");setTimeout(()=>f.classList.remove("on"),90+lv*30);setTimeout(()=>f.classList.remove("gold"),900);
 burst("#ffd36e",(MOBILE?40:60)+lv*(MOBILE?10:20));burst("#bfefff",(MOBILE?16:24)+lv*(MOBILE?6:10));ease=450;let n=0;const t=setInterval(()=>{kick=1;if(++n>6+lv*3)clearInterval(t)},130);buzz(lv>2?[30,40,30,40,30,40,80]:[30,40,30,40,60]);
 if(bonus){const o=document.createElement("div");o.className="sbig l"+lv;o.setAttribute("aria-hidden","true");o.innerHTML=`<b>+${esc(fmt(bonus))}</b><span>${esc(tt("hl.streakBig",{n:k}))}</span>`;document.body.appendChild(o);setTimeout(()=>o.remove(),RM?1200:1500)}}
function advHL(){if(!advT)return;clearTimeout(advT);advT=null;card.onclick=null;if(run.o2<=0)endHL();else askHL()}
function endHL(){stopT();card.onclick=null;stage.classList.remove("play");const h=ms.hl,m=run.pts,prev=h.best;track("game_end",{mode:"hl",depth:Math.round(m/100)*100,challenge:!!run.ch});if(!run.ch){if(m>h.best)h.best=m;h.runs++;pushScore(h,m);saveM();accDirty()}else chFinish();
 const r0=run,rs=r0.res.slice(-40),acc=r0.res.length?Math.round(r0.ok/r0.res.length*100):0;
 const mk=()=>({title:r0.ch?tt("ch.endTitle",{mode:tt("mode.hl")}):tt("hl.endTitle"),m,prev,runs:h.runs,scores:h.scores,again:()=>startHL(),
  ch:r0.ch,
  stats:[[tt("hl.st.ok"),r0.ok],[tt("hl.st.acc"),tt("pct",{n:acc})],[tt("hl.st.streak"),r0.bestStreak]],
  body:""});
 endCard(Object.assign(mk(),{mk}))}
addEventListener("keydown",e=>{if(!run||run.mode!=="hl"||!stage.classList.contains("play")||stage.classList.contains("intro")||e.metaKey||e.ctrlKey||e.altKey)return;
 if(advT&&(e.key==="Enter"||e.key===" ")){e.preventDefault();advHL();return}
 const i={ArrowLeft:0,"1":0,ArrowRight:1,"2":1}[e.key];if(i!==undefined&&!busy){e.preventDefault();pickHL(i)}});
/* přístupnost: výsledek odpovědi a nová otázka se čtou čtečce obrazovky (aria-live), na počítači dostane po výměně karty
   fokus první tlačítko (Enter / mezerník hned funguje), šipky nahoru a dolů procházejí karty režimů */
new MutationObserver(()=>{const pn=$("pn");if(pn&&!pn.hasAttribute("aria-live")){pn.setAttribute("aria-live","polite");pn.setAttribute("aria-atomic","true")}
 const d=$("duel");if(d)d.setAttribute("aria-label",tt("hl.pick"));
 if(MOBILE||stage.classList.contains("play"))return;const a=document.activeElement;if(a&&a!==document.body&&card.contains(a))return;
 const b=card.querySelector(".mode,.btn");if(b)try{b.focus({preventScroll:true})}catch(e){}}).observe(card,{childList:true});
addEventListener("keydown",e=>{const k=e.key,fw=k==="ArrowDown"||k==="ArrowRight";if(stage.classList.contains("play")||!(fw||k==="ArrowUp"||k==="ArrowLeft"))return;const m=[...card.querySelectorAll(".mode")],i=m.indexOf(document.activeElement);
 if(i<0)return;e.preventDefault();m[(i+(fw?1:m.length-1))%m.length].focus()});

/* ---------- režim „Odhad“ ---------- */
// nadpisy hodnocení odhadu (Přesně! … Bez odpovědi): název ze slovníku est.t0–t5, barva
const ESTT=["#ffd36e","#8ef0c6","#63b6ff","#c9a8ff","#ffb0a5","#ffb0a5"].map((c,i)=>({c,get n(){return tt("est.t"+i)}}));
const SHORTU=new Set(["m","km","cm","kg","g","mg","t","l","%","°C","km²","m²","ha","km/h","s","kcal","USD","€","SHU","BTC"]);
const withU=(v,u)=>fmtNum(v)+(u?" "+u:"");
// tip = číslo z inputu × násobitel z tlačítek tis./mil./mld. (na mobilu numerická klávesnice písmena nemá); napsaný násobitel má přednost
const estVal=()=>{const s=$("a").value,v=parseNum(s);return v>0?v*(numHasMul(s)?1:run.mul||1):NaN};
function estPreview(){const g=estVal(),h=$("h");if(!h||advT)return;h.textContent=g>0&&(g>=1e4||run.mul>1)?"= "+(g>=1e15?fmtNum(g):nf(Math.round(g)))+(run.q&&SHORTU.has(run.q.u)?" "+run.q.u:""):""}
// dl = Denní ponor (src/denni.js): {n, Q: 6 otázek dne} – bez paměti otázek a rekordů, konec přes dlEnd
function startEst(ch,dl){ch=dl?null:chRun(ch,"est");statGame(dl?"dl":"est");track("game_start",{mode:dl?"dl":"est",lang:LANG,challenge:!!ch});run={mode:"est",n:0,pts:0,res:[],qs:new Set(),cats:[],mul:1,ch,dl:dl||null};
 // po změně jazyka: texty pevné části karty (pole, tlačítka násobitelů, jednotka, náhled čísla)
 run.statics=()=>{const a=$("a"),sb=$("sb"),un=$("un"),M=tt("est.mul");if(a){a.placeholder=tt("est.ph");a.setAttribute("aria-label",tt("est.ph"))}if(sb)sb.setAttribute("aria-label",tt("est.send"));
  card.querySelectorAll("#mu button").forEach((b,i)=>{b.textContent=M[i]});if(run.q&&un)un.textContent=SHORTU.has(run.q.u)?run.q.u:"";if(a)estPreview()};
 launch(`<div class="prog" id="prog"><i id="bar"></i></div><div class="panel" id="pn"></div>
 <form class="glass field" id="f" autocomplete="off"><input id="a" inputmode="decimal" placeholder="${tt("est.ph")}" aria-label="${tt("est.ph")}" enterkeyhint="send" autocomplete="off" autocorrect="off" spellcheck="false"><span class="unit" id="un"></span><button class="go" id="sb" aria-label="${tt("est.send")}">${ARROW}</button></form>
 <div class="mults" id="mu">${tt("est.mul").map((x,i)=>`<button type="button" data-k="${10**(3*i+3)}">${x}</button>`).join("")}</div><div class="hint" id="h"></div>`,()=>{
  const a=$("a");$("f").onsubmit=e=>{e.preventDefault();if(advT){advEst();return}submitEst(false)};
  a.addEventListener("input",()=>{if(advT){a.value="";return}estPreview()});
  // tlačítka nesmí vzít inputu fokus, jinak se na telefonu zavře klávesnice
  $("sb").onmousedown=e=>e.preventDefault();
  for(const b of card.querySelectorAll("#mu button")){b.onmousedown=e=>e.preventDefault();b.onclick=()=>{if(advT||busy||performance.now()-run.qAt<500)return;const k=+b.dataset.k;run.mul=run.mul===k?1:k;if(numHasMul(a.value))a.value=a.value.replace(/\s*[^\d\s.,][^\d]*$/,"");
   for(const o of card.querySelectorAll("#mu button"))o.classList.toggle("on",+o.dataset.k===run.mul);estPreview();try{a.focus({preventScroll:true})}catch(e){}}}
  return a},askEst)}
// násobitel platí vždy jen pro jednu otázku: nová otázka ho vypne; ťuknutí na tlačítko v prvních 500 ms se nebere
// (rychlé druhé ťuknutí na „pokračovat“ by po posunu karty trefilo tlačítko tis./mil./mld. a tip by se znásobil)
function estMulReset(){run.mul=1;for(const o of card.querySelectorAll("#mu button"))o.classList.remove("on")}
function askEst(){busy=false;advT=null;run.n++;estMulReset();run.qAt=performance.now();o2();const q=run.dl?run.dl.Q[run.n-1]:run.ch?chPickEst(run):pickEst(ms,run);if(!run.ch&&!run.dl)saveM();run.q=q;
 if(run.n===1&&run.ch)chStarted();
 run.paint=re=>{const pn=$("pn");pn.className="panel";pn.onclick=null;pn.innerHTML=`<div style="animation:${re===true?"none":"fade .45s both"}"><div class="qn">${run.dl?`<span class="qp l${q.lvl}"><b class="qnum">${run.n}</b><span class="lvl">${LVN(q.lvl)}</span><span class="bb" aria-hidden="true">${"<i></i>".repeat(q.lvl)}</span></span>`:`<span class="qp"><b class="qnum">${run.n}</b><span class="lvl">${tt("est.of",{n:EST_N})}</span></span>`}</div><div class="q">${esc(q.q)}</div></div>`};run.paint();
 const a=$("a");a.value="";$("f").classList.remove("dim");$("h").textContent="";$("un").textContent=SHORTU.has(q.u)?q.u:"";$("mu").style.visibility="";
 try{a.focus({preventScroll:true})}catch(e){}
 tick(EST_T+readT(q.q.length,80,10,5),()=>submitEst(true))}
function submitEst(timeout){const a=$("a");if(!a||busy||!run||run.mode!=="est")return;const g=estVal();
 if(!timeout&&!(g>0)){$("h").textContent=tt("est.bad");const f=$("f");f.classList.remove("shake");void f.offsetWidth;f.classList.add("shake");try{a.focus({preventScroll:true})}catch(e){}return}
 busy=true;stopT();estMulReset();const q=run.q,s=estScore(g,q.v),T=ESTT[s.k];run.pts+=s.m;run.res.push({q,g,s});if(run.ch)chAnswer(s.k<=1,run.pts,0);if(run.dl)dlAnswer();
 if(s.m){setDepth(run.pts);burst(T.c,Math.max(4,6+(3-s.k)*12));buzz(s.k<=1?[15,30,15]:12)}else{ouch();const f=$("f");f.classList.remove("shake");void f.offsetWidth;f.classList.add("shake")}
 run.paint=()=>{const pn=$("pn");pn.className="panel res";pn.onclick=advEst;pn.innerHTML=`<div><div class="tier" style="color:${T.c};text-shadow:0 0 30px ${T.c}77">${T.n}</div>
 <div class="sub">${tt("est.actual",{v:esc(withU(q.v,q.u))})}</div>
 <div class="sub">${g>0?tt("est.yours",{g:esc(fmtNum(g)),d:esc(estDiff(g,q.v))}):tt("est.time")} · <b>+${fmt(s.m)}</b></div>${gauge(g,q.v,T.c)}${q.note?`<div class="src">${esc(q.note)}</div>`:""}</div>`};run.paint();
 $("f").classList.add("dim");$("mu").style.visibility="hidden";$("h").textContent="";
 try{a.focus({preventScroll:true})}catch(e){}
 clearTimeout(advT);advT=setTimeout(advEst,5500)}
function advEst(){if(!advT)return;clearTimeout(advT);advT=null;if(run.n>=estN())endEst();else askEst()}
function endEst(){stopT();const a=$("a");a&&a.blur();card.onclick=null;stage.classList.remove("play");if(run.dl){dlEnd(run);return}const e=ms.est,m=run.pts,prev=e.best;track("game_end",{mode:"est",depth:Math.round(m/100)*100,challenge:!!run.ch});if(!run.ch){if(m>e.best)e.best=m;e.runs++;pushScore(e,m);saveM();accDirty()}else chFinish();
 const r0=run,ex=r0.res.filter(x=>x.s.k===0).length,good=r0.res.filter(x=>x.s.k<=1).length,ans=r0.res.filter(x=>x.g>0),dev=ans.length?Math.exp(ans.reduce((s,x)=>s+Math.log(x.s.q),0)/ans.length):0;
 const mk=()=>({title:r0.ch?tt("ch.endTitle",{mode:tt("mode.est")}):tt("est.endTitle"),m,prev,runs:e.runs,scores:e.scores,again:()=>startEst(),
  ch:r0.ch,
  stats:[[tt("est.st.ex"),ex],[tt("est.st.good"),good],[tt("est.st.dev"),dev?(dev<1.05?tt("est.under5"):pct(dev)):"–"]],
  body:`<div class="elist">${r0.res.map((x,i)=>{const T=ESTT[x.s.k];return`<div class="er" style="--i:${i}"><span class="eq">${i+1}. ${esc(x.q.q)}</span><b class="em" style="color:${T.c}">+${fmt(x.s.m)}</b><span class="ev">${tt("est.row",{g:x.g>0?esc(fmtNum(x.g)):"—",v:esc(withU(x.q.v,x.q.u))})}${x.g>0?" · "+esc(estDiff(x.g,x.q.v)):""}</span></div>`}).join("")}</div>`});
 endCard(Object.assign(mk(),{mk}))}
o2();accInit();chalStart()||home(); // účet: stáhnout data (src/ucet.js); odkaz s kódem výzvy (src/vyzva.js) otevře „Mám kód“, jinak úvodní obrazovka
/* ---------- zvuky (src/audio.js): napojení na události hry obalem funkcí – herní logika zůstává beze změny ---------- */
{const A=window.KRILLION_SFX;if(A){const after=(f,g)=>function(...a){const pre={hl:ms.hl.best,est:ms.est.best,n:run&&run.res?run.res.length:0};const r=f.apply(this,a);try{g(pre,...a)}catch(e){}return r};
 splash=after(splash,(p,x,big)=>A.play(big?"splash":"plop"));
 pickHL=after(pickHL,p=>{if(!run||!run.res||run.res.length===p.n)return;const x=run.res[run.res.length-1];if(!x.ok)A.play("bad");else if(!streakBonus(run.streak))A.play(x.lv>=3?"rare":"ok")});
 streakFx=after(streakFx,()=>A.play("streak"));
 submitEst=after(submitEst,p=>{if(!run||!run.res||run.res.length===p.n)return;const k=run.res[run.res.length-1].s.k;A.play(k<=1?"rare":k<=3?"ok":"bad")});
 setDepth=after(setDepth,(p,m)=>{if(m>0&&Math.random()<.8)A.play("bubble")});
 endHL=after(endHL,p=>{if(ms.hl.best>p.hl)setTimeout(()=>A.play("record"),400)});
 endEst=after(endEst,p=>{if(ms.est.best>p.est)setTimeout(()=>A.play("record"),400)})}}
