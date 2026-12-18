// Deepr – Účty hráčů (volitelné): přihlášení, registrace se záchranným kódem, obnova a změna hesla, odhlášení, smazání účtu
// a synchronizace rekordů, počtu her, výsledků, paměti otázek, jazyka a viděných návodů mezi zařízeními (src/slouceni.js).
// Hra bez přihlášení funguje jako dřív. Session je httpOnly cookie (JS ji nevidí); tady je jen jméno a stav synchronizace
// v localStorage „krillion-ucet“. Odesílá se s odkladem jen po hře (a při změně jazyka); offline se pošle po připojení.
// Skripty se načítají v pořadí z index.html a sdílejí horní const/let/function (klasické skripty, bez build kroku).
/* ---------- API ---------- */
// chyba má kód ze serveru (err.* ve slovnících), bez připojení „net“
async function api(path,body){let r;
 try{r=await fetch(path,{method:body?"POST":"GET",headers:body?{"Content-Type":"application/json"}:{},body:body?JSON.stringify(body):undefined,credentials:"same-origin",cache:"no-store"})}
 catch(e){throw Object.assign(new Error("net"),{code:"net",status:0})}
 let j=null;try{j=await r.json()}catch(e){}
 if(!r.ok)throw Object.assign(new Error(j&&j.error||"server"),{code:j&&j.error||(r.status>=500?"server":"net"),status:r.status,data:j});
 return j||{}}
const errText=e=>{const k="err."+(e&&e.code||"server"),s=tt(k);return s===k?tt("err.server"):s};
const RID="ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
const rid=n=>{const a=new Uint8Array(n);try{crypto.getRandomValues(a)}catch(e){for(let i=0;i<n;i++)a[i]=Math.random()*256}return Array.from(a,b=>RID[b&63]).join("")};
/* ---------- stav účtu v tomto zařízení ----------
   name = přihlášený hráč (nebo ""), dev = ID zařízení (počty her po zařízeních), gid = tajné ID hosta pro výzvy,
   link = účet, se kterým je paměť zařízení propojená, pushed = číslo otázky při posledním odeslání, dirty = čeká na odeslání */
const AKEY="krillion-ucet";
const ACC=(()=>{const o={name:"",dev:"",gid:"",link:"",pushed:{hl:0,est:0},dirty:0,langT:0};
 try{const r=JSON.parse(localStorage.getItem(AKEY)||"null");if(r&&typeof r==="object"){for(const k of["name","dev","gid","link"])if(typeof r[k]==="string"&&r[k].length<=64)o[k]=r[k];
  if(r.pushed&&typeof r.pushed==="object")o.pushed={hl:+r.pushed.hl||0,est:+r.pushed.est||0};o.dirty=r.dirty?1:0;o.langT=+r.langT||0}}catch(e){}
 if(!/^[A-Za-z0-9_-]{12,32}$/.test(o.dev))o.dev=rid(12);if(!/^[A-Za-z0-9_-]{24,64}$/.test(o.gid))o.gid=rid(24);return o})();
const accSave=()=>{try{localStorage.setItem(AKEY,JSON.stringify(ACC))}catch(e){}};accSave();
const accIn=()=>!!ACC.name;
/* ---------- anonymní statistika (přehled pro správce) ----------
   Při spuštění hry pošle náhodné anonymní ID zařízení (localStorage „krillion-anon“), režim a jazyk.
   Odešle se až po startu animace, bez čekání na odpověď; jakákoli chyba se tiše ignoruje. */
const ANON=(()=>{try{let v=localStorage.getItem("krillion-anon");if(!/^[A-Za-z0-9_-]{12,40}$/.test(v||"")){v=rid(20);localStorage.setItem("krillion-anon",v)}return v}catch(e){return rid(20)}})();
// Zařízení správce se nepočítá (localStorage „deepr-nostat“ = "1": nastaví ho první přihlášení do přehledu správce, jinde
// adresa s ?stat=0; ?stat=1 = "0" = výslovně počítat). Cookie sezení jde s požadavkem: přihlášený hráč se na serveru počítá pod ID účtu (api/_lib/stats.js).
const STAT_OFF=(()=>{try{const m=/[?&]stat=([01])\b/.exec(location.search);if(m)localStorage.setItem("deepr-nostat",m[1]==="0"?"1":"0");return localStorage.getItem("deepr-nostat")==="1"}catch(e){return false}})();
const statPost=b=>{if(STAT_OFF)return;try{fetch("/api/stats",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(b),keepalive:true,credentials:"same-origin"}).catch(()=>{})}catch(e){}};
function statGame(m){setTimeout(()=>statPost({i:ANON,m,l:LANG}),1500)}
// konec hry Odhadu: ID otázek a tipy (0 = bez odpovědi) → kalibrace obtížnosti Denního ponoru (anonymně, bez ID hráče)
function statAnswers(res){const q=(res||[]).filter(x=>x&&x.q&&typeof x.q.id==="string").slice(0,12).map(x=>[x.q.id,x.g>0&&isFinite(x.g)&&x.g<1e18?x.g:0]);if(q.length)statPost({q})}
let accOff=false; // poslední pokus o spojení se serverem selhal (offline)
/* ---------- synchronizace ---------- */
const accLocal=()=>SYNC.fromLocal(ms,ACC.dev,{lang:SET.lang,langT:ACC.langT,seen:SET.seen,dl:{h:DL.h,bs:DL.bs}}); // DL = Denní ponor (src/denni.js): historie → série
// sloučená data zapíše do hry (paměť režimů, jazyk, návody) a obnoví obrazovku mimo hru
function accApply(d){SYNC.toLocal(ms,d);saveM();saveM.flush();
 for(const k in d.seen)SET.seen[k]=1;
 dlMergeHist(d.dl); // historie a série Denního ponoru ze zařízení i z účtu
 if(d.langT>ACC.langT){ACC.langT=d.langT;if(d.lang&&d.lang!==SET.lang){SET.lang=d.lang;if(!CHS)setLang(d.lang)}}
 saveSet();accSave();if(view&&!run&&!CHS){swap.now=true;try{view(true)}finally{swap.now=false}}}
// přihlášení na tomto zařízení: místní data se sloučí s účtem (rekordy = maximum, historie = sjednocení), nic se neztratí
function accLogin(user,data){const key=user.name.toLowerCase();let local=accLocal();const remote=SYNC.clean(data||{});
 if(ACC.link!==key){local=SYNC.shift(local,{hl:remote.hl.seq,est:remote.est.seq});ACC.link=key;ACC.pushed={hl:0,est:0}} // historie zařízení navazuje za historii účtu
 if(!data&&!ACC.langT)ACC.langT=Date.now(); // nový účet převezme jazyk zařízení
 ACC.name=user.name;ACC.dirty=1;accOff=false;accApply(SYNC.merge(local,remote));accPill();accPush()}
function accPull(){if(!accIn())return Promise.resolve();accPull.at=Date.now();
 return api("/api/sync").then(j=>{accOff=false;if(j.user&&j.user.name)ACC.name=j.user.name;accApply(SYNC.merge(accLocal(),j.data||{}));accPill();if(ACC.dirty)accPush()})
  .catch(e=>{if(e.status===401)accGone(true);else accOff=true})}
// odeslání změn od posledního odeslání (paměť otázek) + rekordy, počty a výsledky; při chybě sítě zůstane dirty
let accBusy=null;
function accPush(){if(!accIn()||!ACC.dirty)return accBusy||Promise.resolve();if(accBusy){accPush.again=1;return accBusy}
 const seq={hl:ms.hl.seq,est:ms.est.seq},gen=accPush.gen=(accPush.gen||0)+1;ACC.dirty=0;accSave();
 accBusy=api("/api/sync",{data:SYNC.delta(accLocal(),ACC.pushed)}).then(()=>{accOff=false;ACC.pushed=seq;accSave()})
  .catch(e=>{ACC.dirty=1;accSave();if(e.status===401)accGone(true);else accOff=true})
  .finally(()=>{accBusy=null;if(accPush.again){accPush.again=0;accPush()}});
 return accBusy}
const accLater=later(()=>accPush(),3000);
// něco se změnilo (konec hry, jazyk, návod) → odeslat s odkladem
function accDirty(){if(!accIn())return;ACC.dirty=1;accSave();accLater()}
function accTouchLang(){ACC.langT=Date.now();accSave();accDirty()}
// session vypršela nebo byla zrušena (změna hesla jinde, smazání účtu): odhlásit jen lokálně, data ve hře zůstanou
function accGone(expired){if(!accIn())return;ACC.name="";ACC.dirty=0;accSave();accPill();if(expired)toast(tt("acc.expired"));if(view===accountCard&&!run)home()}
addEventListener("online",()=>{if(accIn())ACC.dirty?accPush():accPull()});
document.addEventListener("visibilitychange",()=>{if(document.hidden){if(ACC.dirty)accLater.flush();return}
 if(accIn()&&(ACC.dirty||Date.now()-(accPull.at||0)>600000))(ACC.dirty?accPush():accPull())});
function accInit(){if(accIn())accPull()}
/* ---------- tlačítko účtu vlevo nahoře (jen na úvodní obrazovce, jako přepínač jazyka vpravo) ---------- */
function accPill(){let b=$("acc");if(!b){b=document.createElement("button");b.id="acc";b.type="button";b.className="accb glass";document.body.appendChild(b);b.onclick=()=>accIn()?accountCard():authCard("login",home)}
 b.classList.toggle("in",accIn());b.innerHTML=ic("acc")+`<span>${esc(ACC.name||tt("acc.pill"))}</span>`;b.setAttribute("aria-label",ACC.name?tt("acc.pillAria",{n:ACC.name}):tt("acc.pill"))}
accPill();LANG_HOOKS.push(accPill);
/* ---------- obrazovky účtu ---------- */
// pole formuláře: autocomplete kvůli klíčence (iPhone uloží a doplní heslo)
const fld=(id,type,ac,ph,x="")=>`<input class="inp" id="${id}" name="${id}" type="${type}" autocomplete="${ac}" placeholder="${esc(ph)}" aria-label="${esc(ph)}" autocapitalize="none" autocorrect="off" spellcheck="false"${x}>`;
const NAMEX=' maxlength="20" minlength="3" required',PASSX=' minlength="6" maxlength="200" required';
// odeslání formuláře: tlačítko zaneprázdněné, chyba do řádku s role=alert
function formGo(f,run){const btn=f.querySelector("button[type=submit]"),er=f.querySelector(".aerr");
 f.onsubmit=async e=>{e.preventDefault();if(btn.disabled)return;er.textContent="";btn.disabled=true;btn.classList.add("busy");
  try{await run()}catch(x){er.textContent=x&&x.msg?x.msg:errText(x);buzz([30,40,30])}finally{btn.disabled=false;btn.classList.remove("busy")}}}
const bad=msg=>Object.assign(new Error(msg),{msg});
const val=id=>{const e=$(id);return e?e.value:""};
function authCard(tab,back){back=back||home;view=()=>authCard(tab,back);
 const T={login:[fld("an","text","username",tt("acc.name"),NAMEX)+fld("ap","password","current-password",tt("acc.pass"),PASSX),tt("acc.login")],
  register:[fld("an","text","username",tt("acc.name"),NAMEX)+fld("ap","password","new-password",tt("acc.pass"),PASSX)+fld("ap2","password","new-password",tt("acc.pass2"),PASSX)+`<p class="anote arul">${tt("acc.rules")}</p>`,tt("acc.register")],
  recover:[fld("an","text","username",tt("acc.name"),NAMEX)+fld("ac","text","off",tt("acc.code"),' maxlength="20" required autocapitalize="characters"')+fld("ap","password","new-password",tt("acc.newpass"),PASSX)+fld("ap2","password","new-password",tt("acc.newpass2"),PASSX),tt("acc.recover")]}[tab];
 swap(`<div class="acct"><div class="qn">${tt("brand")}</div><h2>${tt("acc.t."+tab)}</h2><p class="anote">${tab==="recover"?tt("acc.recover.d"):tt("acc.why")}</p>
 <form class="af" id="af" method="post" action="#" novalidate>${T[0]}<p class="aerr" role="alert"></p><div class="row"><button class="btn" type="submit">${T[1]}</button></div></form>
 <div class="alinks">${tab==="login"?`<button class="skip" id="al1" type="button">${tt("acc.forgot")}</button><button class="skip" id="al2" type="button">${tt("acc.toReg")}</button>`:`<button class="skip" id="al2" type="button">${tt("acc.toLogin")}</button>`}<button class="skip back" id="al3" type="button">${tt("acc.back")}</button></div></div>`,()=>{
  const f=$("af"),a1=$("al1");if(a1)a1.onclick=()=>authCard("recover",back);$("al2").onclick=()=>authCard(tab==="login"?"register":"login",back);$("al3").onclick=back;
  if(!MOBILE)try{$("an").focus({preventScroll:true})}catch(e){}
  formGo(f,async()=>{const name=val("an").trim(),pass=val("ap");
   if(tab==="login"){const j=await api("/api/auth",{action:"login",name,pass});track("login",{});accLogin(j.user,j.data);toast(tt("acc.hello",{n:j.user.name}));back();return}
   if(pass.length<6)throw bad(tt("err.pass.len"));if(pass!==val("ap2"))throw bad(tt("acc.mismatch"));
   if(tab==="register"){const j=await api("/api/auth",{action:"register",name,pass});track("register",{});accLogin(j.user,null);codeCard(j.code,back);return}
   const j=await api("/api/auth",{action:"recover",name,code:val("ac"),pass}),d=await api("/api/sync").catch(()=>null);accLogin(j.user,d&&d.data||{});codeCard(j.code,back)})})}
// záchranný kód se ukáže jen jednou (po registraci a po obnově hesla)
function codeCard(code,back){view=()=>codeCard(code,back);
 swap(`<div class="acct"><div class="qn">${esc(ACC.name)}</div><h2>${tt("acc.codeT")}</h2><div class="rcode" id="rc">${esc(code)}</div>
 <p class="anote warn">${tt("acc.codeWarn")}</p><div class="row"><button class="btn g" id="rcc" type="button">${tt("acc.copy")}</button><button class="btn" id="rco" type="button">${tt("acc.codeOk")}</button></div></div>`,()=>{
  $("rcc").onclick=async()=>{try{await navigator.clipboard.writeText(code);toast(tt("acc.copied"))}catch(e){toast(tt(copyText(code)?"acc.copied":"share.fail"))}};$("rco").onclick=back})}
// přehled účtu (z tlačítka vlevo nahoře): jméno, stav synchronizace, změna hesla, odhlášení, smazání
function accountCard(){if(!accIn()){authCard("login",home);return}view=accountCard;
 swap(`<div class="acct"><div class="qn">${tt("acc.signed")}</div><h2 class="aname hi">${ic("acc")}<span>${esc(ACC.name)}</span></h2>${accOff?`<p class="anote">${tt("acc.syncOff")}</p>`:""}
 <p class="sstat">${tt("set.stat",{a:nf(ms.hl.runs),b:nf(ms.est.runs)})}</p><p class="sstat adl">${tt("acc.dl",{f:FLAME,k:nf(dlStreak()),b:nf(dlBest())})}</p>${accBtns()}<div class="row"><button class="btn" id="bk" type="button">${tt("set.done")}</button></div></div>`,()=>{accWire(accountCard);$("bk").onclick=home})}
const accBtns=()=>`<div class="hlp accb2"><button type="button" class="chip" data-a="riv">${tt("riv.btn")}</button><button type="button" class="chip" data-a="pass">${tt("acc.chpass")}</button><button type="button" class="chip" data-a="out">${tt("acc.logout")}</button><button type="button" class="chip red" data-a="del">${tt("acc.delete")}</button></div>`;
// tlačítka účtu v přehledu; back = obrazovka, kam se vrátit
function accWire(back){for(const b of card.querySelectorAll("[data-a]"))b.onclick=()=>{const a=b.dataset.a;
 if(a==="riv")rivCard(back);else if(a==="pass")passCard(back);else if(a==="del")deleteCard(back);else if(a==="out")accLogout(back)}}
async function accLogout(back){await accPush().catch(()=>{});try{await api("/api/auth",{action:"logout"})}catch(e){}
 ACC.name="";ACC.dirty=0;accSave();accPill();toast(tt("acc.out"));(back===accountCard?home:back)()}
// „Soupeři“: bilance proti každému soupeři napříč všemi sériemi výzev (počítá server, GET /api/challenge?vs=1)
function rivCard(back){view=()=>rivCard(back);
 swap(`<div class="acct"><div class="qn">${esc(ACC.name)}</div><h2>${tt("riv.btn")}</h2><p class="anote">${tt("riv.d")}</p><div class="rivl" id="rivl" aria-live="polite"></div><button class="skip back" id="al3" type="button">${tt("acc.back")}</button></div>`,()=>{
  $("al3").onclick=back;const mine=view;
  api("/api/challenge?vs=1").then(j=>{const e=$("rivl");if(!e||view!==mine)return;const V=j.V||[];
   e.innerHTML=V.length?V.map((v,i)=>`<div class="rvl" style="--i:${i}"><b>${esc(v.n)}</b><span class="rsc${v.w>v.l?" up":v.w<v.l?" dn":""}">${nf(v.w)} : ${nf(v.l)}</span>${v.d?`<small>${tt("riv.draws",{n:v.d})}</small>`:""}</div>`).join(""):`<p class="anote">${tt("riv.none")}</p>`})
  .catch(e=>{if(e.status===401&&e.code==="auth.none")accGone(true);const x=$("rivl");if(x)x.innerHTML=`<p class="aerr">${esc(errText(e))}</p>`})})}
function passCard(back){view=()=>passCard(back);
 swap(`<div class="acct"><div class="qn">${esc(ACC.name)}</div><h2>${tt("acc.t.pass")}</h2>
 <form class="af" id="af" method="post" action="#" novalidate><input type="text" name="username" autocomplete="username" value="${esc(ACC.name)}" hidden>${fld("ao","password","current-password",tt("acc.oldpass"),PASSX)+fld("ap","password","new-password",tt("acc.newpass"),PASSX)+fld("ap2","password","new-password",tt("acc.newpass2"),PASSX)}
 <p class="aerr" role="alert"></p><div class="row"><button class="btn" type="submit">${tt("acc.save")}</button></div></form><button class="skip back" id="al3" type="button">${tt("acc.back")}</button></div>`,()=>{
  $("al3").onclick=back;formGo($("af"),async()=>{const pass=val("ap");if(pass.length<6)throw bad(tt("err.pass.len"));if(pass!==val("ap2"))throw bad(tt("acc.mismatch"));
   try{await api("/api/auth",{action:"password",old:val("ao"),pass})}catch(e){if(e.status===401&&e.code==="auth.none")accGone(true);throw e}
   toast(tt("acc.changed"));back()})})}
function deleteCard(back){view=()=>deleteCard(back);
 swap(`<div class="acct"><div class="qn">${esc(ACC.name)}</div><h2>${tt("acc.t.delete")}</h2><p class="anote warn">${tt("acc.del.d")}</p>
 <form class="af" id="af" method="post" action="#" novalidate><input type="text" name="username" autocomplete="username" value="${esc(ACC.name)}" hidden>${fld("ao","password","current-password",tt("acc.oldpass"),PASSX)}
 <p class="aerr" role="alert"></p><div class="row"><button class="btn red" type="submit">${tt("acc.del.go")}</button></div></form><button class="skip back" id="al3" type="button">${tt("acc.back")}</button></div>`,()=>{
  $("al3").onclick=back;formGo($("af"),async()=>{await api("/api/auth",{action:"delete",old:val("ao")});ACC.name="";ACC.link="";ACC.dirty=0;accSave();accPill();toast(tt("acc.deleted"));home()})})}
