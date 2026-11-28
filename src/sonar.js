// Krillion – Režim „Sonar“: hra si myslí věc, hráč se ptá otázkami z nabídky (Ano / Ne / Částečně) a hádá, co to je.
// Výběr sekce a obtížnosti, ponor = 10 věcí, výsledek po každé věci a koncová karta. Data, body a výběr věcí jsou v src/data.js
// (blok „sonar“), rozpoznávání tipu snMatch v src/rozpoznavani.js. Zvuky napojuje obalem funkcí konec src/rezimy.js.
// Skripty se načítají v pořadí z index.html a sdílejí horní const/let/function (klasické skripty, bez build kroku).
const SNA={a:["Ano","y"],n:["Ne","n"],c:["Částečně","p"]};
const SN_LVL={0:"Mix",1:"Lehká",2:"Střední",3:"Těžká"},SNC={1:"#8ef0c6",2:"#63b6ff",3:"#c9a8ff"};
const plQ=n=>n===1?"otázka":n>=2&&n<=4?"otázky":"otázek";
const plW=n=>n===1?"1 špatný tip":`${n} špatné tipy`;
/* výběr sekce a obtížnosti před ponorem (poslední volba se pamatuje v ms.sn) */
function sonarPick(){const s=ms.sn;if(s.sec!=="mix"&&!SNS[s.sec])s.sec="mix";
 const chips=(k,label,list,cur)=>`<div class="pkl" id="pk${k}">${label}</div><div class="pkg" role="radiogroup" aria-labelledby="pk${k}">${list.map(([v,t])=>`<button type="button" class="pk" role="radio" data-${k}="${v}" aria-checked="${String(v)===String(cur)}">${t}</button>`).join("")}</div>`;
 swap(`<div class="snp"><div class="qn">Sonar</div><h2>Co budeš hledat?</h2>
 ${chips("sec","Sekce",[...Object.entries(SNS),["mix","Mix (všechno)"]],s.sec)}
 ${chips("lvl","Obtížnost",[[1,"Lehká"],[2,"Střední"],[3,"Těžká"],[0,"Mix"]],s.lvl)}
 <p class="hnote" id="pki"></p>
 <div class="row"><button class="btn" id="hgo" type="button">Ponořit se</button></div><button class="skip" id="hbk" type="button">Jiný režim</button></div>`,()=>{
  const info=()=>{$("pki").textContent=`${snPool(s.sec,s.lvl).length} věcí v nabídce · ${SN_N} za ponor · ${s.lvl?`až ${fmt(SN_MAX[s.lvl])}`:`${fmt(SN_MAX[1])} až ${fmt(SN_MAX[3])}`} za věc`};
  for(const b of card.querySelectorAll(".pk"))b.onclick=()=>{const k="sec" in b.dataset?"sec":"lvl";s[k]=k==="sec"?b.dataset.sec:+b.dataset.lvl;
   for(const o of card.querySelectorAll(`[data-${k}]`))o.setAttribute("aria-checked",String(o===b));info();saveM()};
  info();$("hgo").onclick=startSonar;$("hbk").onclick=home;if(!MOBILE)try{$("hgo").focus({preventScroll:true})}catch(e){}})}
/* ponor: otázky ťukáním (karta zůstává bez klávesnice), tip do pole; v nabídce jen otázky, které ve zvolené sekci něco rozlišují */
function startSonar(){const s=ms.sn,pool=snPool(s.sec,s.lvl);
 run={mode:"sn",sec:s.sec,lvl:s.lvl,pool,vis:new Set(snVisible(pool)),exact:SNX,used:new Set(),secs:[],n:0,pts:0,res:[],tips:SN_TIPS,tab:-1};
 launch(`<div class="prog sn" id="prog"><i id="bar"></i></div><div class="panel snh" id="pn"></div>
 <ol class="snl" id="sl" aria-label="Položené otázky a odpovědi" aria-live="polite" aria-relevant="additions"></ol>
 <form class="glass field" id="f" autocomplete="off"><input id="a" placeholder="Tvůj tip – co to je?" aria-label="Tvůj tip" enterkeyhint="send" autocapitalize="sentences" autocorrect="off" spellcheck="false"><button class="go" id="sb" aria-label="Hádat">${ARROW}</button></form>
 <div class="snq" id="sq"><div class="snt" id="tb" role="tablist" aria-label="Skupiny otázek"></div><div class="sng" id="sg"></div>
 <div class="sna"><button class="chip" id="ping" type="button"></button><button class="chip" id="give" type="button">Prozradit</button></div></div><div id="sx"></div>`,()=>{
  $("f").onsubmit=e=>{e.preventDefault();snGuess()};
  $("ping").onclick=snPing;$("give").onclick=snGive;
  $("tb").onclick=e=>{const b=e.target.closest("[data-g]");if(b&&!busy){run.tab=+b.dataset.g;snTabs(true)}};
  $("sg").onclick=e=>{const b=e.target.closest("[data-q]");if(b)snAsk(+b.dataset.q)};
  return null},askSn)}
function askSn(){busy=false;advT=null;run.n++;run.tips=SN_TIPS;const it=pickSonar(ms,run);saveM();
 Object.assign(run,{it,L:it.l,q:0,w:0,p:false,asked:new Map(),wrong:new Set(),give:0});o2();
 $("pn").className="panel snh";$("pn").innerHTML=`<div style="animation:fade .45s both"><div class="qn">Věc ${run.n} / ${SN_N} · <span class="lvl l${it.l}">${LVN[it.l]}</span> · ${esc(run.sec==="mix"?"Mix":SNS[run.sec])}</div><div class="q">Na co myslím?</div><div class="snm" id="pt"></div></div>`;
 $("sl").innerHTML="";$("sx").innerHTML="";$("sq").hidden=false;
 const a=$("a");a.value="";a.disabled=false;$("f").classList.remove("dim");$("sb").disabled=false;
 const pg=$("ping");pg.disabled=false;pg.innerHTML=`Ping sonaru <small>−${fmt(SN_MAX[it.l]*SN_COST.p)}</small>`;$("give").textContent="Prozradit";
 snTabs(true);snMeter();
 if(!MOBILE)try{a.focus({preventScroll:true})}catch(e){}}
// hloubka, kterou teď dá uhodnutí, a pruh nahoře (podíl z maxima věci)
function snMeter(){const v=snPot(run.L,run.q,run.w,run.p?1:0),k=v/SN_MAX[run.L],t=$("pt");
 if(t)t.innerHTML=`Za uhodnutí teď <b>${fmt(v)}</b> · otázka −${fmt(SN_MAX[run.L]*SN_COST.q)}`;
 const b=$("bar"),p=$("prog");if(b)b.style.transform=`scaleX(${k.toFixed(3)})`;if(p)p.classList.toggle("low",k<=.3)}
/* záložky skupin otázek a mřížka otázek; položené otázky ukazují odpověď přímo na tlačítku */
function snTabs(scroll){const G=SNG.map((g,gi)=>({gi,g:g.g,qs:g.qs.filter(q=>run.vis.has(q.i))})).filter(g=>g.qs.length);
 if(!G.some(g=>g.gi===run.tab))run.tab=G[0].gi;const cur=G.find(g=>g.gi===run.tab);
 const tb=$("tb");tb.innerHTML=G.map(g=>{const done=g.qs.every(q=>run.asked.has(q.i)),on=g.gi===run.tab;return`<button type="button" role="tab" class="snb${on?" on":""}${done?" done":""}" aria-selected="${on}" data-g="${g.gi}">${esc(g.g)}${done?" ✓":""}</button>`}).join("");
 $("sg").innerHTML=cur.qs.map(q=>{const r=run.asked.get(q.i);return r?`<button type="button" class="sqb done ${SNA[r][1]}" disabled><span>${esc(q.t)}</span><b>${SNA[r][0]}</b></button>`:`<button type="button" class="sqb" data-q="${q.i}"><span>${esc(q.t)}</span></button>`}).join("");
 if(scroll){const b=tb.querySelector(".on");if(b&&(b.offsetLeft<tb.scrollLeft||b.offsetLeft+b.offsetWidth>tb.scrollLeft+tb.clientWidth))tb.scrollLeft=Math.max(0,b.offsetLeft-12)}}
const snLog=(cls,q,a)=>$("sl").insertAdjacentHTML("afterbegin",`<li class="${cls}"><span>${q}</span><b>${a}</b></li>`);
function snAsk(i){if(busy||!run||run.mode!=="sn"||run.asked.has(i)||!run.vis.has(i))return;const r=run.it.a[i];run.asked.set(i,r);run.q++;
 snLog(SNA[r][1],esc(SNQ[i].t),SNA[r][0]);$("sl").scrollTop=0;snTabs();snMeter();buzz(8)}
// špatný tip: řádek v seznamu, praskne bublina v HUD; stejný špatný tip podruhé nic nestojí
function snGuess(){if(busy||!run||run.mode!=="sn")return;const a=$("a"),v=a.value.trim();if(!v){try{a.focus({preventScroll:true})}catch(e){}return}
 a.value="";if(snMatch(run.it,v,run.exact)){snEnd(true);return}
 const k=norm(v);if(run.wrong.has(k)){toast(`„${v}“ už jsi zkoušel`);return}
 run.wrong.add(k);run.w++;run.tips--;o2({i:run.tips,c:"pop"});ouch();const f=$("f");f.classList.remove("shake");void f.offsetWidth;f.classList.add("shake");
 snLog("x",`Tip: ${esc(v)}`,"Ne");$("sl").scrollTop=0;
 if(run.tips<=0){snEnd(false,"Došly tipy");return}
 if(run.tips===1)toast("Zbývá poslední tip");snMeter();
 if(MOBILE)a.blur()} // klávesnice se zavře a nabídka otázek je zase vidět
/* ping sonaru: jednou za věc první písmeno a počet písmen, stojí víc než otázka */
function snPing(){if(busy||!run||run.mode!=="sn"||run.p)return;run.p=true;const h=snHint(run.it.n);
 snLog("ping",`Ping sonaru <b class="pat">${esc(h.pat)}</b>`,esc(h.txt));$("sl").scrollTop=0;
 const pg=$("ping");pg.disabled=true;pg.textContent="Ping použit";snMeter();burst("#9ff4ff",10);buzz([10,60,10])}
// prozrazení: první ťuknutí se zeptá, druhé (do 3 s) věc prozradí za 0 m
function snGive(){if(busy||!run||run.mode!=="sn")return;const g=$("give");
 if(!run.give||performance.now()-run.give>3000){run.give=performance.now();g.textContent="Opravdu prozradit?";setTimeout(()=>{if(run&&run.give&&performance.now()-run.give>=2900&&g.isConnected&&!busy)g.textContent="Prozradit"},3000);return}
 snEnd(false,"Prozrazeno")}
/* konec věci: co to bylo, kolik otázek, kolik metrů; „Další věc“ pokračuje */
function snEnd(ok,why){if(busy)return;busy=true;const it=run.it,m=ok?snPot(run.L,run.q,run.w,run.p?1:0):0;run.pts+=m;
 run.res.push({it,ok,q:run.q,w:run.w,p:run.p,m,L:run.L});
 const a=$("a");a.value="";a.blur();a.disabled=true;$("sb").disabled=true;$("f").classList.add("dim");$("sq").hidden=true;
 const info=`${run.q} ${plQ(run.q)}${run.w?" · "+plW(run.w):""}${run.p?" · ping":""}`;
 $("pn").className="panel snh res";$("pn").innerHTML=ok
  ?`<div><div class="tier" style="color:#8ef0c6;text-shadow:0 0 34px #8ef0c688">Uhodnuto!</div><div class="sub"><b>${esc(it.n)}</b> · ${info} · <b>+${fmt(m)}</b></div></div>`
  :`<div><div class="tier" style="color:#ffb0a5;text-shadow:0 0 30px #ff7a6a77">${esc(why)}</div><div class="sub">Byla to věc <b>${esc(it.n)}</b> · ${info} · <b>0 m</b></div></div>`;
 const last=run.n>=SN_N;$("sx").innerHTML=`<div class="row snx"><button class="btn" id="nx" type="button">${last?"Výsledky ponoru":"Další věc"}</button></div>`;
 $("nx").onclick=advSn;if(!MOBILE)try{$("nx").focus({preventScroll:true})}catch(e){}
 if(ok){setDepth(run.pts);burst(SNC[run.L],10+Math.round(m/40));buzz(run.q<=3?[20,40,20]:12)}else{const b=$("bar");if(b)b.style.transform="scaleX(0)";if(why!=="Došly tipy")buzz([30,30])}
 advT=1}
function advSn(){if(!advT||!run||run.mode!=="sn")return;advT=null;if(run.n>=SN_N)endSn();else askSn()}
function endSn(){card.onclick=null;stage.classList.remove("play");const s=ms.sn,m=run.pts,prev=s.best;if(m>s.best)s.best=m;s.runs++;pushScore(s,m);saveM();
 const r0=run,ok=r0.res.filter(x=>x.ok),avgQ=ok.length?ok.reduce((a,x)=>a+x.q,0)/ok.length:0,clean=ok.filter(x=>!x.w&&!x.p).length;
 const where=`${r0.sec==="mix"?"Mix":SNS[r0.sec]} · ${SN_LVL[r0.lvl]}`;
 endCard({title:`Sonar · ${where}`,m,prev,runs:s.runs,scores:s.scores,again:startSonar,
  stats:[["uhodnuto",`${ok.length} / ${r0.res.length}`],["průměrně otázek",avgQ?fmtR(avgQ):"–"],["bez chyby a pingu",clean]],
  body:`<div class="elist">${r0.res.map((x,i)=>`<div class="er" style="--i:${i}"><span class="eq">${i+1}. ${esc(x.it.n)}</span><b class="em" style="color:${x.ok?SNC[x.L]:"#ffb0a5"}">${x.ok?"+"+fmt(x.m):"0 m"}</b><span class="ev">${LVN[x.L]} · ${x.q} ${plQ(x.q)}${x.w?" · "+plW(x.w):""}${x.p?" · ping":""}${x.ok?"":" · <b>neuhodnuto</b>"}</span></div>`).join("")}</div>`,
  share:(z,rec)=>`🤿 Krillion · Sonar (${where})\n🌊 ${fmt(m)} · ${z}${rec?" · 🏆 nový rekord":""}\n🔊 uhodnuto ${ok.length}/${r0.res.length}${avgQ?` · průměrně ${fmtR(avgQ)} ${Number.isInteger(Math.round(avgQ*10)/10)?plQ(Math.round(avgQ)):"otázky"}`:""}\n${r0.res.map(x=>!x.ok?"⬛":x.w||x.p?"🟨":"🟩").join("")}`})}
