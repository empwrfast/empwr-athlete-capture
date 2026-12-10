/* EMPWR Athlete Capture: coach app (GitHub Pages, data in private GitHub repo) */
(function(){
"use strict";
const C=window.EC;const {esc,fmt,fmtDate,fmtDateY,fullName,bestOf,isBetter,slug,norm,today}=C;const dropOf=C.dropOf;
const LOGO_SVG=document.querySelector('.logo').innerHTML;
const PP_SVG=document.querySelector('.pp').innerHTML;

/* ---------- theme (House Style: two-way, default light) ---------- */
const SUN='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="4.5"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>';
const MOON='<svg viewBox="0 0 24 24" fill="currentColor"><path d="M20.5 14.6A8.5 8.5 0 0 1 9.4 3.5a8.5 8.5 0 1 0 11.1 11.1z"/></svg>';
function lsGet(k,d){try{const v=localStorage.getItem(k);return v==null?d:JSON.parse(v)}catch(e){return d}}
function lsSet(k,v){try{localStorage.setItem(k,JSON.stringify(v))}catch(e){}}
let theme=lsGet('spdp.theme','light');
function applyTheme(){document.documentElement.setAttribute('data-theme',theme);document.getElementById('themeBtn').innerHTML=theme==='dark'?MOON:SUN}
document.getElementById('themeBtn').onclick=()=>{theme=theme==='dark'?'light':'dark';lsSet('spdp.theme',theme);applyTheme()};
applyTheme();

/* ---------- state ---------- */
const S={orgs:{},teams:{},athletes:{},metrics:{},logs:{},plans:{},config:{}};
let loaded=false,authed=!!lsGet('ec.gh',''),loginErr='';
const U=Object.assign({tab:'capture',metricId:'',orgId:'',teamId:'',rcAthleteId:'',rcTeamId:'',rackTeamId:'',rackS:'cmj_relpower',rackP:'cmj_rsimod',rackRel:false},lsGet('spdp.ui',{}));
U.date=today();U.athleteId='';U.tab='home';
const saveUI=()=>lsSet('spdp.ui',{cardPick:U.cardPick,tab:U.tab,metricId:U.metricId,orgId:U.orgId,teamId:U.teamId,rcAthleteId:U.rcAthleteId,rcTeamId:U.rcTeamId,rackTeamId:U.rackTeamId,rackS:U.rackS,rackP:U.rackP,rackRel:U.rackRel,sprintDist:U.sprintDist,sprintLead:U.sprintLead,bikeMode:U.bikeMode,bikeVal:U.bikeVal,vbtEx:U.vbtEx,vbtLoad:U.vbtLoad,hzDist:U.hzDist,hzEvery:U.hzEvery,hzReps:U.hzReps,sprintSplit:U.sprintSplit,jumpType:U.jumpType,jumpDrop:U.jumpDrop,jumpLoad:U.jumpLoad,rotEx:U.rotEx,rotL:U.rotL,rotR:U.rotR,rotData:U.rotData,rsaDist:U.rsaDist,rsaRest:U.rsaRest});
const pending={};
const byName=(a,b)=>(a.name||'').localeCompare(b.name||'');
const athleteSort=(a,b)=>(a.last||'').localeCompare(b.last||'')||(a.first||'').localeCompare(b.first||'');
const list=k=>Object.values(S[k]);
const metricsList=()=>list('metrics').sort((a,b)=>(a.order||0)-(b.order||0));
const teamsOf=o=>list('teams').filter(t=>t.orgId===o).sort(byName);
const rosterOf=t=>list('athletes').filter(a=>(a.teamId===t||(a.teamIds||[]).includes(t))&&!a.archived).sort(athleteSort);
const isEmpwr=o=>!!o&&(o.id==='empwr'||o.kind==='empwr');
const teamLabel=id=>{const t=S.teams[id];if(!t)return id;const o=S.orgs[t.orgId];return (o&&!isEmpwr(o)?o.name.split(' ')[0]+' ':'EMPWR ')+t.name};
const series=(aid,mid)=>C.series(S.logs,S.metrics,aid,mid);
const summary=(aid,mid)=>C.summary(S.logs,S.metrics,aid,mid);
const latestVal=(aid,mid)=>{const s=series(aid,mid);return s.length?s[s.length-1].v:null};
function toast(msg){const t=document.getElementById('toast');t.textContent=msg;t.hidden=false;clearTimeout(toast._t);toast._t=setTimeout(()=>t.hidden=true,2600)}

/* ---------- storage: private GitHub repo (empwrfast/empwr-athlete-data) ---------- */
const GH={owner:'empwrfast',repo:'empwr-athlete-data',branch:'main'};
const COLS=['orgs','teams','athletes','metrics','logs','plans','config'];
let inflight=0,ghHead=null;const ghKnown=new Set();
const ghTok=()=>lsGet('ec.gh','');
const ghPath=(col,id)=>'data/'+col+'/'+encodeURIComponent(id)+'.json';
function ghAuthFail(){authed=false;lsSet('ec.gh','');render();return{code:'auth'}}
async function gql(query,variables){
  const r=await fetch('https://api.github.com/graphql',{method:'POST',headers:{authorization:'bearer '+ghTok(),'content-type':'application/json'},body:JSON.stringify({query,variables})});
  if(r.status===401)throw ghAuthFail();
  const j=await r.json().catch(()=>({}));
  if(!r.ok)throw{code:'http',status:r.status,msg:JSON.stringify(j)};
  if(j.errors&&j.errors.length)throw{code:'gql',msg:j.errors.map(e=>e.message).join('; '),data:j.data};
  return j.data;
}
async function ghRaw(path){
  const r=await fetch(`https://api.github.com/repos/${GH.owner}/${GH.repo}/contents/${path}?ref=${GH.branch}`,{headers:{authorization:'bearer '+ghTok(),accept:'application/vnd.github.raw+json'},cache:'no-store'});
  if(r.status===401)throw ghAuthFail();if(r.status===404)return null;if(!r.ok)throw{code:'http',status:r.status};return r.text();
}
async function ghHeadOid(){const d=await gql(`query($o:String!,$n:String!,$q:String!){repository(owner:$o,name:$n){ref(qualifiedName:$q){target{oid}}}}`,{o:GH.owner,n:GH.repo,q:'refs/heads/'+GH.branch});
  if(!d.repository)throw{code:'noaccess'};return d.repository.ref.target.oid}
async function ghLoadAll(){
  const q=`query($o:String!,$n:String!,$q:String!){repository(owner:$o,name:$n){ref(qualifiedName:$q){target{oid}} ${COLS.map(c=>`${c}:object(expression:"${GH.branch}:data/${c}"){...T}`).join(' ')}}} fragment T on Tree{entries{name object{...on Blob{text isTruncated}}}}`;
  const d=await gql(q,{o:GH.owner,n:GH.repo,q:'refs/heads/'+GH.branch});
  if(!d.repository)throw{code:'noaccess'};
  ghHead=d.repository.ref?d.repository.ref.target.oid:null;
  const out={};ghKnown.clear();
  for(const c of COLS){out[c]={};const tr=d.repository[c];if(!tr)continue;
    for(const e of tr.entries){if(!/\.json$/.test(e.name)||!e.object)continue;const id=decodeURIComponent(e.name.slice(0,-5));const path='data/'+c+'/'+e.name;ghKnown.add(path);
      let text=e.object.text;if(e.object.isTruncated||text==null)text=await ghRaw(path);
      try{out[c][id]=Object.assign({},JSON.parse(text),{id})}catch(er){console.warn('Bad file',path)}}}
  return out;
}
function b64(s){const u=new TextEncoder().encode(s);let b='';for(let i=0;i<u.length;i+=0x8000)b+=String.fromCharCode.apply(null,u.subarray(i,i+0x8000));return btoa(b)}
function mergeLog(local,remote){
  const out=JSON.parse(JSON.stringify(local));out.entries=out.entries||[];
  (remote.entries||[]).forEach(re=>{const le=out.entries.find(x=>x.d===re.d);if(!le){out.entries.push({d:re.d,t:re.t.slice()});return}
    const cnt={};le.t.forEach(v=>cnt[v]=(cnt[v]||0)+1);re.t.forEach(v=>{if(cnt[v])cnt[v]--;else le.t.push(v)})});
  out.entries.sort((x,y)=>x.d<y.d?-1:1);if(!out.hk&&remote.hk)out.hk=remote.hk;return out;
}
let wq=new Map(),wWait=[],wTimer=null,wRunning=false;
function ghQueue(path,doc){wq.set(path,doc);return new Promise((res,rej)=>{wWait.push({res,rej});clearTimeout(wTimer);wTimer=setTimeout(ghPump,150)})}
async function ghPump(){if(wRunning)return;wRunning=true;
  try{while(wq.size){const ch=wq,ws=wWait;wq=new Map();wWait=[];try{await ghCommit(ch);ws.forEach(w=>w.res())}catch(e){ws.forEach(w=>w.rej(e))}}}finally{wRunning=false}}
async function ghCommit(ch){
  let last=null;
  for(let tries=0;tries<4;tries++){
    if(!ghHead)ghHead=await ghHeadOid();
    const additions=[],deletions=[];
    for(const [p,doc] of ch){if(doc==null){if(ghKnown.has(p))deletions.push({path:p})}else additions.push({path:p,contents:b64(JSON.stringify(doc,null,1))})}
    if(!additions.length&&!deletions.length)return;
    const names=[...ch.keys()].map(p=>p.replace(/^data\//,'').replace(/\.json$/,''));
    try{const d=await gql(`mutation($i:CreateCommitOnBranchInput!){createCommitOnBranch(input:$i){commit{oid}}}`,{i:{branch:{repositoryNameWithOwner:GH.owner+'/'+GH.repo,branchName:GH.branch},message:{headline:(deletions.length&&!additions.length?'Remove ':'Save ')+names.slice(0,3).join(', ')+(names.length>3?' +'+(names.length-3)+' more':'')},expectedHeadOid:ghHead,fileChanges:{additions,deletions}}});
      ghHead=d.createCommitOnBranch.commit.oid;for(const [p,doc] of ch){if(doc==null)ghKnown.delete(p);else ghKnown.add(p)}return;
    }catch(e){if(e.code==='auth')throw e;last=e;ghHead=null;
      for(const [p,doc] of ch){const txt=await ghRaw(p).catch(()=>undefined);if(txt===undefined)continue;
        if(txt===null){ghKnown.delete(p);continue}ghKnown.add(p);
        if(doc&&p.startsWith('data/logs/')){try{const merged=mergeLog(doc,JSON.parse(txt));ch.set(p,merged);const id=decodeURIComponent(p.slice(10,-5));S.logs[id]=Object.assign({},merged,{id})}catch(er){}}}}
  }
  throw last||{code:'http'};
}
async function dset(col,id,data){inflight++;try{const d=Object.assign({},data);delete d.id;return await ghQueue(ghPath(col,id),d)}finally{inflight--}}
async function ddel(col,id){inflight++;try{return await ghQueue(ghPath(col,id),null)}finally{inflight--}}
function writeErr(e){if(e&&e.code==='auth')return;console.warn(e);toast('Could not save. Check your connection and try again.')}
async function loadState(){
  if(inflight||wRunning||wq.size)return;
  try{const d=await ghLoadAll();if(inflight||wRunning||wq.size)return;Object.keys(S).forEach(k=>S[k]=d[k]||{});loaded=true;scheduleRender()}
  catch(e){if(e.code==='noaccess'){loginErr='That key can\'t open the EMPWR data. Check it has access to empwr-athlete-data.';ghAuthFail()}else if(e.code!=='auth'){console.warn(e);toast('Could not load. Check your connection.')}}
}

async function addTrials(aid,mid,date,vals){
  const id=aid+'__'+mid,cur=S.logs[id]||{},a=S.athletes[aid];
  const entries=Array.isArray(cur.entries)?cur.entries.map(e=>({d:e.d,t:e.t.slice()})):[];
  let e=entries.find(x=>x.d===date);if(!e){e={d:date,t:[]};entries.push(e)}
  e.t.push(...vals);entries.sort((x,y)=>x.d<y.d?-1:1);
  const doc=Object.assign({},cur,{athleteId:aid,metricId:mid,teamId:a?a.teamId:'',entries,updatedAt:Date.now()});delete doc.id;
  S.logs[id]=Object.assign({id},doc);await dset('logs',id,doc);
}
async function removeTrial(aid,mid,date,idx){
  const id=aid+'__'+mid,cur=S.logs[id];if(!cur)return;
  const entries=(cur.entries||[]).map(e=>({d:e.d,t:e.t.slice()}));const e=entries.find(x=>x.d===date);if(!e)return;e.t.splice(idx,1);
  const doc=Object.assign({},cur,{entries:entries.filter(x=>x.t.length),updatedAt:Date.now()});delete doc.id;
  S.logs[id]=Object.assign({id},doc);await dset('logs',id,doc);
}
let renderQueued=false;
function scheduleRender(){if(renderQueued)return;renderQueued=true;requestAnimationFrame(()=>{renderQueued=false;render()})}
function saveFile(name,data,type){const b=new Blob([data],{type});const u=URL.createObjectURL(b);const a=document.createElement('a');a.href=u;a.download=name;document.body.appendChild(a);a.click();setTimeout(()=>{URL.revokeObjectURL(u);a.remove()},1000)}

/* ---------- render root ---------- */
function fieldKey(el){if(el.id)return '#'+el.id;const f=el.closest('form');if(!f||!el.name)return null;return [f.dataset.form,f.dataset.id,f.dataset.team,f.dataset.org,el.name].join('|')}
function render(){
  document.querySelectorAll('#tabs button').forEach(b=>b.setAttribute('aria-current',String(b.dataset.tab===U.tab)));
  document.getElementById('tabs').hidden=!authed;
  const app=document.getElementById('app');const focusId=document.activeElement&&document.activeElement.id;
  let html;
  if(!authed)html=vLogin();
  else if(!loaded)html='<div class="section"><p class="muted">Loading the tracker…</p></div>';
  else if(!moveIn&&!Object.keys(S.metrics).length&&!Object.keys(S.athletes).length)html=`<div class="section login card"><div class="eyebrow">No data yet</div><h1>Nothing saved yet</h1><p class="muted">The EMPWR data repository is empty. Add an organization and a team in Roster to get started.</p><button type="button" class="btn red" data-act="go-tab" data-id="roster">Open Roster</button></div>`;
  else html=(U.tab==='home'?moveInBanner()+vHome():homeBar()+({capture:vCapture,report:vReport,racks:vRacks,roster:vRoster,data:vData}[U.tab]||vHome)());
  const keep={};app.querySelectorAll('input[type=text],input[type=password],textarea').forEach(el=>{const k=fieldKey(el);if(k)keep[k]=el.value});
  app.innerHTML=html;
  app.querySelectorAll('input[type=text],input[type=password],textarea').forEach(el=>{const k=fieldKey(el);if(k&&k in keep&&!el.dataset.fresh)el.value=keep[k]});
  if(focusId){const el=document.getElementById(focusId);if(el&&el.focus)el.focus()}
  if(U.tab==='capture'&&U.athleteId){const inp=document.getElementById('valIn');if(inp&&document.activeElement!==inp&&!('ontouchstart' in window))inp.focus()}
}
function vLogin(){return `<form class="login card" id="loginForm"><div class="eyebrow">Coaches only</div><h1>Sign in</h1><p class="muted">Paste the EMPWR GitHub key. This device stays signed in. Results save to the private EMPWR data on GitHub.</p>
  <input type="password" id="keyIn" placeholder="github_pat_…" autocomplete="off" autocapitalize="off" spellcheck="false"><button class="btn red" type="submit">Enter</button>${loginErr?`<div class="banner">${esc(loginErr)}</div>`:''}</form>`}


/* ---------- HOME ---------- */
function vHome(){
  const tiles=[
    ['capture','Capture','Sprint, bike, jumps, VBT and rotational power, live on the floor','hbtn primary'],
    ['report','Report Card','See an athlete\'s progress over the season','hbtn wide'],
    ['racks','Rack Planner','Sort a team into Strength, Power and Reactive','hbtn'],
    ['roster','Roster','Teams and athletes','hbtn'],
    ['data','Hawkin &amp; Metrics','Hawkin files, imports and tests','hbtn']];
  return `<div class="section home eq">${tiles.map(([k,t,s,c])=>`<button type="button" class="${c}" data-act="go-tab" data-id="${k}"><span class="ht">${t}</span><span class="hs">${s}</span></button>`).join('')}</div>`;
}
function homeBar(){return `<div class="navbar"><button type="button" class="btn ghost" data-act="go-back">← Back</button>${U.tab==='capture'?'<button type="button" class="btn ghost" data-act="go-restart">Restart</button>':'<span></span>'}<button type="button" class="btn" data-act="go-home">Home</button></div>`}

/* ---------- CAPTURE ---------- */
function crumb(k,label,val,act){return `<button class="crumb ${val?'set':''}" data-act="${act}"><span class="k">${k}</span>${esc(val||label)}</button>`}
const TESTS={sprint:{name:'Sprint',sub:'Distance and any lead-in',cls:'primary'},bike:{name:'Bike',sub:'Calories, distance or time, plus watts',cls:'wide'},jump:{name:'Jumps',sub:'Plyomat: height, contact time, RSI',cls:''},vbt:{name:'VBT',sub:'Bar speed and power on your lifts',cls:''},rsa:{name:'10x10 Repeat Sprint',sub:'10 x 10 yd: best time and drop-off',cls:'wide'},rot:{name:'Rotational Power',sub:'Ancore Pro: tap plates on each side, log left and right power',cls:''},hansen:{name:'Hansen 10x10',sub:'Turnaround sprints on a clock: set time and gate times',cls:'wide'}};
function capTitle(){const m=S.metrics[U.metricId];if(!m)return '';return (m.name||'').replace(/: (Time|Calories|Mean Velocity|Jump Height|Left Peak Power|Set Time)$/,'')}
function vCapture(){
  const m=S.metrics[U.metricId],o=S.orgs[U.orgId],t=S.teams[U.teamId],a=S.athletes[U.athleteId];
  let h=m?`<div class="section"><div class="capsum"><b>${esc(capTitle())}</b><span>${esc(fmtDate(U.date))}</span>${o?`<span>${esc(o.name)}</span>`:''}${t?`<span>${esc(t.name)}</span>`:''}</div></div>`
    :`<div class="section"><div class="row" style="justify-content:space-between"><h2>${U.setup?TESTS[U.setup].name:'Pick a test'}</h2><label class="f">Session date<input type="date" id="capDate" value="${esc(U.date)}"></label></div></div>`;
  if(!m&&U.setup)return h+setupView(U.setup);
  if(!m)return h+`<div class="section home eq">${Object.keys(TESTS).map(k=>`<button type="button" class="hbtn ${TESTS[k].cls}" data-act="setup" data-id="${k}"><span class="ht">${TESTS[k].name}</span><span class="hs">${TESTS[k].sub}</span></button>`).join('')}</div>`;
  if(!U.bucket&&!o)return h+`<div class="section capstep"><h2>Who are you testing?</h2><div class="home eq" style="padding-block:4px 0"><button type="button" class="hbtn pick primary" data-act="pick-bucket" data-id="empwr"><span class="ht">EMPWR Athletes</span><span class="hs">Our own athletes and training groups</span></button><button type="button" class="hbtn pick wide" data-act="pick-bucket" data-id="orgs"><span class="ht">Organizations</span><span class="hs">Teams we train, like the Warriors</span></button></div></div>`;
  if(!o){const orgs=list('orgs').filter(x=>!isEmpwr(x)).sort(byName);
    return h+`<div class="section capstep"><h2>Organization</h2><div class="home eq" style="padding-block:4px 0">`+orgs.map(x=>`<button type="button" class="hbtn pick" data-act="pick-org" data-id="${x.id}"><span class="ht">${esc(x.name)}</span><span class="hs">${teamsOf(x.id).length} team${teamsOf(x.id).length===1?'':'s'}</span></button>`).join('')+`</div>${orgs.length?'':'<div class="empty">No organizations yet. Add one in Roster.</div>'}</div>`}
  if(!t){const ts=teamsOf(o.id);
    return h+`<div class="section capstep"><h2>${isEmpwr(o)?'Group':'Team'}</h2><div class="home eq" style="padding-block:4px 0">`+ts.map(x=>`<button type="button" class="hbtn pick" data-act="pick-team" data-id="${x.id}"><span class="ht">${esc(x.name)}</span><span class="hs">${rosterOf(x.id).length} athletes${x.season?' · '+esc(x.season):''}</span></button>`).join('')+`</div>${ts.length?'':'<div class="empty">No teams in this org yet. Add one in Roster.</div>'}</div>`}
  const roster=rosterOf(t.id);
  const todayOf=x=>{const e=series(x.id,m.id).find(p=>p.d===U.date);return e||null};
  const done=roster.filter(todayOf).length;
  h+=`<div class="section capstep"><div class="row" style="justify-content:space-between"><h2>Athlete</h2><span class="chip">${done} / ${roster.length} tested ${esc(fmtDate(U.date))}</span></div><div class="grid g-tiles">`;
  h+=roster.map(x=>{const e=todayOf(x);const tb=e?e.v:null;
    const prior=series(x.id,m.id).filter(p=>p.d<U.date);let pb=null;prior.forEach(p=>{if(isBetter(m,p.v,pb))pb=p.v});
    const isPB=tb!=null&&prior.length&&m.better!=='none'&&isBetter(m,tb,pb);
    return `<button class="tile" data-act="pick-athlete" data-id="${x.id}" aria-pressed="${x.id===U.athleteId}"><span class="t">${esc(fullName(x))}</span><span class="s">${esc(x.position||'')}</span>${tb!=null?`<span class="chip ${isPB?'good':''}">${fmt(m,tb)} ${esc(m.unit)}${isPB?' · PB':''}${e.t.length>1?' · '+e.t.length+' reps':''}</span>`:''}</button>`}).join('');
  h+=`</div>${roster.length?'':'<div class="empty">No athletes on this team yet. Add them in Roster.</div>'}</div>`;
  if(a)h+=entryPanel(m,a);
  return h;
}
function extraLabel(x){const n=x.name||'';const i=n.lastIndexOf(': ');return i>0?n.slice(i+2):n}
/* ---------- 10x10 interval timer (optional, beeps on 3, 2, 1 and GO) ---------- */
const RT={on:false,t0:0,every:30,n:10,lead:5,iv:null,ac:null,lastBeep:'',lastStarted:0};
function rsaEvery(m){if(m&&m.every)return +m.every;const x=/every(\d+)/.exec(m&&m.id||'');return x?+x[1]:30}
function beep(f,ms){try{const ac=RT.ac;if(!ac)return;const o=ac.createOscillator(),g=ac.createGain();o.type='square';o.frequency.value=f;g.gain.setValueAtTime(0.3,ac.currentTime);g.gain.exponentialRampToValueAtTime(0.001,ac.currentTime+ms/1000);o.connect(g);g.connect(ac.destination);o.start();o.stop(ac.currentTime+ms/1000)}catch(e){}}
function rtState(){if(!RT.on)return null;const el=(performance.now()-RT.t0)/1000-RT.lead;
  if(el<0)return{phase:'lead',started:0,next:1,left:Math.ceil(-el)};
  const k=Math.floor(el/RT.every);
  if(k>=RT.n-1)return{phase:'last',started:RT.n,since:el-(RT.n-1)*RT.every};
  return{phase:'run',started:k+1,next:k+2,left:Math.ceil(RT.every-(el-k*RT.every))}}
function rtText(s){if(!s)return'';
  if(s.phase==='lead')return `<span class="big">${s.left}</span><span>Sprint 1 of ${RT.n} starts in</span>`;
  if(s.phase==='last')return `<span class="big">GO</span><span>Sprint ${RT.n} of ${RT.n}, the last one</span>`;
  const fresh=RT.every-s.left<1;
  return `<span class="big">${fresh?'GO':s.left}</span><span>${fresh?`Sprint ${s.started} of ${RT.n}`:`Sprint ${s.next} of ${RT.n} starts in`}</span>`}
function rtStart(m){RT.every=rsaEvery(m);RT.n=m&&m.reps||10;
  try{RT.ac=RT.ac||new (window.AudioContext||window.webkitAudioContext)();if(RT.ac.resume)RT.ac.resume()}catch(e){RT.ac=null}
  RT.on=true;RT.t0=performance.now();RT.lastStarted=0;RT.lastBeep='';clearInterval(RT.iv);RT.iv=setInterval(rtTick,100);beep(660,90)}
function rtHalt(){RT.on=false;clearInterval(RT.iv);RT.iv=null}
function rtTick(){const s=rtState();if(!s)return;
  if(s.started>RT.lastStarted){RT.lastStarted=s.started;beep(1320,600);try{if(navigator.vibrate)navigator.vibrate(300)}catch(e){}}
  if(s.phase!=='last'&&s.left>=1&&s.left<=3){const k=s.next+':'+s.left;if(k!==RT.lastBeep){RT.lastBeep=k;beep(880,140)}}
  if(s.phase==='last'&&s.since>4){rtHalt();toast(`Timer done. All ${RT.n} sprints started.`);scheduleRender();return}
  const el=document.getElementById('rsaClock');if(el)el.innerHTML=rtText(s)}
function rtPanel(m){const ev=rsaEvery(m);
  return `<div class="rtimer"><div id="rsaClock" class="rclock">${RT.on?rtText(rtState()):`<span>Optional timer. 5 s to get set, then a new ${m.test==='hansen'?'rep':'sprint'} every ${ev} s. Beeps on 3, 2, 1 and a long beep on GO.</span>`}</div>${RT.on?'<button type="button" class="btn ghost sm" data-act="rt-stop">Stop timer</button>':`<button type="button" class="btn red sm" data-act="rt-start">Start ${ev} s timer</button>`}</div>`}
function entryPanel(m,a){
  const all=series(a.id,m.id);const prior=all.filter(p=>p.d<U.date);let pb=null;prior.forEach(p=>{if(isBetter(m,p.v,pb))pb=p.v});
  const last=prior.length?prior[prior.length-1]:null;const td=all.find(p=>p.d===U.date);
  const L=S.logs[a.id+'__'+m.id];const e=L&&L.entries?L.entries.find(y=>y.d===U.date):null;const reps=e?e.t:[];
  const flash=pending.pbFlash===a.id+m.id;const isDrop=m.agg==='drop';const rf=r=>isDrop?(+r).toFixed(2)+' s':fmt(m,r);
  const dropStats=isDrop?`<div class="row" style="gap:16px;font-size:13px"><span>Sprints <b>${reps.length} / ${m.reps||10}</b></span>${reps.length?`<span>Best <b>${Math.min(...reps).toFixed(2)} s</b></span><span>Average <b>${(reps.reduce((x,y)=>x+y,0)/reps.length).toFixed(2)} s</b></span><span>Drop-off <b>${dropOf(reps).toFixed(1)}%</b></span>`:''}${reps.length>=(m.reps||10)?'<span class="chip good">All 10 done</span>':''}</div>`:'';
  const extras=(U.fields||[]).slice(1).map(id=>S.metrics[id]).filter(Boolean);
  const exToday=x=>{const p=series(a.id,x.id).find(q=>q.d===U.date);return p?p.t.map(v=>fmt(x,v)).join(', '):''};
  return `<div class="entry" id="entry">
   <div class="who"><div><div class="eyebrow">${esc(capTitle())} · ${esc(fmtDate(U.date))}</div><div class="name">${esc(fullName(a))}</div></div>
   <div class="stats"><span>Best ${esc(extraLabel(m).toLowerCase())}<br><b>${pb!=null?fmt(m,pb)+' '+esc(m.unit):'none yet'}</b></span><span>Last test<br><b>${last?fmt(m,last.v):'-'}</b> ${last?esc(fmtDate(last.d)):''}</span><span>Today<br><b>${td?fmt(m,td.v):'-'}</b></span></div></div>
   ${flash?`<div class="pb"><span class="chip good" style="font-size:14px;padding:6px 14px">NEW PERSONAL BEST</span></div>`:''}
   ${isDrop||(m.test==='hansen'&&m.every)?rtPanel(m):''}${m.test==='hansen'?`<div class="muted" style="font-size:12px">Big box: total set time from your stopwatch. Gate box: the reps that ran through the gates, spaces between (e.g. 1.84 1.86 1.88).</div>`:''}${dropStats}<form class="bigin" id="valForm" autocomplete="off"><input id="valIn" type="text" inputmode="decimal" placeholder="${isDrop?'Sprint '+Math.min(reps.length+1,m.reps||10)+' time':esc(m.ph||extraLabel(m))}" aria-label="${esc(m.name)} in ${isDrop?'seconds':esc(m.unit)}"><span class="unit">${isDrop?'s':esc(m.unit)}</span></form>
   ${extras.length?`<div class="xrow">${extras.map(x=>`<label class="f">${esc(extraLabel(x))} (${esc(x.unit)})${exToday(x)?` <span class="chip">today ${esc(exToday(x))}</span>`:''}<input type="text" inputmode="decimal" id="x_${x.id}" form="valForm" class="xin" placeholder="${esc(x.unit)}"></label>`).join('')}</div>`:''}
   <div class="bigbtns"><button class="btn red" type="submit" form="valForm">Save</button><button type="button" class="btn" data-act="next-athlete">Next athlete →</button></div>
   <div class="row" style="justify-content:space-between">
     <div class="row">${reps.map((r,i)=>`<span class="chip">${isDrop?'Sprint':'Rep'} ${i+1}: ${rf(r)} <button type="button" class="btn ghost sm" style="padding:0 6px;border:0" data-act="del-rep" data-i="${i}" aria-label="Remove rep ${i+1}">×</button></span>`).join('')}${!reps.length?`<span class="muted" style="font-size:12px">${isDrop?'Enter each sprint time as it happens, or all 10 at once with spaces.':'Enter each rep. Best rep counts.'}</span>`:''}</div>
     <div class="row"><button type="button" class="btn ghost sm" data-act="close-athlete">Close</button></div>
   </div></div>`;
}

/* ---------- TEST SETUP (sprint, bike, VBT) ---------- */
const SETUP={
  hansen:{rows:[{key:'hzDist',label:'Sprint distance',opts:[10,15,20],f:v=>v+' yd',def:10,custom:'yd'},{key:'hzEvery',label:'A new rep starts every',opts:[6,10,20,0],f:v=>+v?v+' s':'Self-paced',def:6,custom:'s'},{key:'hzReps',label:'Reps in the set',opts:[10,5],f:v=>v+' reps',def:10,custom:'reps'}]},
  rsa:{rows:[{key:'rsaDist',label:'Sprint distance',opts:[10],f:v=>v+' yd',def:10,custom:'yd'},{key:'rsaRest',label:'A new sprint starts every',opts:[20,30,45],f:v=>v+' s',def:30,custom:'s'}]},
  sprint:{rows:[{key:'sprintDist',label:'Timed distance',opts:[5,10,20,30,40],f:v=>v+' yd',def:10,custom:'yd'},{key:'sprintLead',label:'Lead-in (running start before the first gate)',opts:[0,3,5,10,15,20],f:v=>v?v+' yd':'None',def:0,custom:'yd'},{key:'sprintSplit',label:'Split gate (optional, records a split time too)',opts:[0,5,10,20],f:v=>v?v+' yd':'None',def:0,custom:'yd'}]},
  jump:{rows:[{key:'jumpType',label:'Jump',opts:['CMJ','Squat Jump','Drop Jump','Pogo Hops','Single Leg CMJ'],f:v=>v,def:'CMJ',customText:true},{key:'jumpDrop',label:'Box height for drop jumps',opts:[12,18,24,30],f:v=>v+' in',def:12,custom:'in',onlyDrop:true},{key:'jumpLoad',label:'Added load (weighted jumps)',opts:[0],f:v=>'None',def:0,custom:'lb'}]},
  bike:{rows:[{key:'bikeMode',label:'Measure by',opts:['cal','mi','sec'],f:v=>v==='cal'?'Calories':v==='mi'?'Distance (miles)':'Time (seconds)',def:'cal'},{key:'bikeVal',label:'Target',dyn:true,def:7}]},
  vbt:{rows:[{key:'vbtEx',label:'Lift',opts:['Trap Bar Jump','Squat Jump','Trap Bar Deadlift','Hang Clean','Bench Press'],f:v=>v,def:'Trap Bar Jump',customText:true},{key:'vbtLoad',label:'Bar load (optional, keeps comparisons fair)',opts:[0],f:v=>'None',def:0,custom:'lb'}]}};
const BIKE_OPTS={cal:[5,7,10,15,20],mi:[0.5,1,1.5,2,2.5,3],sec:[6,10,15,20,30,60]};
function bikeMode(){const m=sv('bikeMode','cal');return m==='mi'||m==='sec'?m:'cal'}
const BIKE_DEF={cal:7,mi:0.5,sec:10};
function sv(k,def){return U[k]!=null&&U[k]!==''?U[k]:def}
function setupRows(kind){const rows=SETUP[kind].rows.map(r=>Object.assign({},r));
  if(kind==='bike'){const mode=bikeMode();rows[0].def='cal';rows[1].opts=BIKE_OPTS[mode];rows[1].f=v=>mode==='cal'?v+' cal':mode==='mi'?v+' mi':v+' s';rows[1].custom=mode;rows[1].def=BIKE_DEF[mode]}
  if(kind==='jump'){const ty=String(sv('jumpType','CMJ'));return rows.filter(r=>!r.onlyDrop||/drop/i.test(ty))}
  return rows}
function setupView(kind){
  if(kind==='rot')return rotSetupView();
  const rows=setupRows(kind);
  const spec=testSpec(kind);
  let top=`<div class="setup-go home"><button type="button" class="hbtn primary" data-act="setup-go"><span class="ht">${esc(spec.label)} →</span><span class="hs">Records ${esc(spec.fields.map(f=>f.short).join(', '))}. Tap to pick the team</span></button></div>`;
  let h=`<div class="section capstep">`+top;
  rows.forEach(r=>{const cur=sv(r.key,r.def);
    h+=`<div class="eyebrow">${esc(r.label)}</div><div class="chooser-row">`+r.opts.map(v=>`<button type="button" class="hbtn chooser ${/^[0-9]/.test(r.f(v))?'':'txt'}" data-act="set-opt" data-k="${r.key}" data-v="${esc(v)}" aria-pressed="${String(v)===String(cur)}"><span class="ht">${esc(r.f(v))}</span></button>`).join('');
    if(r.custom)h+=`<label class="hbtn chooser custom" aria-pressed="${!r.opts.map(String).includes(String(cur))}"><span class="hs">Other</span><input type="number" inputmode="decimal" min="0" step="${r.custom==='mi'?'0.5':'any'}" id="c_${r.key}" data-k="${r.key}" class="setc" placeholder="${r.custom}" value="${r.opts.map(String).includes(String(cur))?'':esc(cur)}" data-fresh="1"></label>`;
    if(r.customText)h+=`<label class="hbtn chooser custom" aria-pressed="${!r.opts.includes(cur)}"><span class="hs">Other lift</span><input type="text" id="c_${r.key}" data-k="${r.key}" class="setc" placeholder="Name" value="${r.opts.includes(cur)?'':esc(cur)}" data-fresh="1" style="font-family:var(--body);font-size:14px;max-width:130px"></label>`;
    h+=`</div>`});
  return h+`</div>`;
}
function testSpec(kind){
  if(kind==='sprint'){const d=+sv('sprintDist',10),l=+sv('sprintLead',0);
    return{label:l?`${d} yd fly, ${l} yd lead-in`:`${d} yd from a standing start`,fields:[{id:l?`fly${d}_lead${l}`:`sprint${d}`,short:'time',doc:{name:l?`${d} Yard Fly (${l} yd lead-in)`:`${d} Yard Sprint`,unit:'s',better:'lower',cat:'speed',dec:2,order:10+d/100+l/10000,
      hockey:l?'Top speed. Pulling away once you are already moving, like a breakaway.':(d<=10?'First strides from a stop. Beating your check to a loose puck.':'Acceleration into top speed. Winning races the length of the ice.'),
      what:l?`Time over ${d} yards after a ${l} yard running start.`:`Time from a standing start to ${d} yards on the timing gates.`}}].concat(sprintSplitField(d,l))}}
  if(kind==='rsa'){const d=+sv('rsaDist',10),r=+sv('rsaRest',30);const id=(d===10&&r===30)?'rsa10x10':`rsa10x${d}_every${r}`;
    return{label:`10 x ${d} yd, every ${r} s`,fields:[{id,short:'10 sprint times, drop-off %',doc:{name:(d===10&&r===30)?'10x10 Repeat Sprint: Drop-Off':`10 x ${d} Yard Repeat Sprint (every ${r} s): Drop-Off`,unit:'%',better:'lower',cat:'conditioning',dec:1,agg:'drop',reps:10,order:12,
      hockey:'How much speed you keep sprint after sprint, like your 10th shift of the night. Lower drop-off is better.',
      what:`10 sprints of ${d} yards on the timing gates, a new one every ${r} seconds. Drop-off % = (total of the 10 times / (best time x 10) - 1) x 100.`}}]}}
  if(kind==='jump')return jumpSpec();
  if(kind==='rot')return rotSpec();
  if(kind==='hansen'){const d=+sv('hzDist',10),e=+sv('hzEvery',6),n=Math.max(1,Math.round(+sv('hzReps',10)));
    const lab=`Hansen ${n}x${d} yd (${e?'every '+e+' s':'self-paced'})`;const base=`hz${d}_e${e}_r${n}`;
    return{label:lab,fields:[
      {id:base+'_set',short:'set time',doc:{name:`${lab}: Set Time`,unit:'s',better:'lower',cat:'conditioning',dec:1,reps:n,every:e,order:13,hockey:'Repeat acceleration, shift after shift. Getting up to speed again and again without fading.',what:`Total time for ${n} turnaround sprints of ${d} yards (sprint, slow down, step into the next lane, sprint back), from the first start to the last finish.`}},
      {id:base+'_rep',short:'gate rep times',doc:{name:`${lab}: Avg Gate Rep`,unit:'s',better:'lower',cat:'speed',dec:2,agg:'avg',order:13.1,hockey:'How fast each acceleration stays through the whole set.',what:`Average ${d} yard time for the reps that ran through the timing gates.`}}]}}
  if(kind==='bike'&&bikeMode()==='sec'){const v=Math.max(1,Math.round(+sv('bikeVal',10)));const lab=`${v} Sec Bike`;const base=`bike_sec${v}`;const what=`${v} seconds`;
    return{label:`Bike, ${v} seconds`,fields:[
      {id:base+'_cal',short:'calories',doc:{name:`${lab}: Calories`,unit:'cal',better:'higher',cat:'conditioning',dec:1,order:21+v/10000,hockey:'Work you can get done in a shift-length burst.',what:`Calories reached in ${what} on the bike, all out.`}},
      {id:base+'_avgw',short:'avg watts',doc:{name:`${lab}: Avg Watts`,unit:'W',better:'higher',cat:'conditioning',dec:0,order:21.1+v/10000,hockey:'Power you can hold for a whole shift.',what:`Average watts across the ${what} effort.`}},
      {id:base+'_maxw',short:'max watts',doc:{name:`${lab}: Max Watts`,unit:'W',better:'higher',cat:'conditioning',dec:0,order:21.2+v/10000,hockey:'Top-end push. How hard you can fire your first strides.',what:`Highest watts reached during the ${what} effort.`}}]}}
  if(kind==='bike'){const mode=bikeMode();let v=+sv('bikeVal',mode==='cal'?7:0.5);if(mode==='mi')v=Math.max(0.5,Math.round(v*2)/2);const lab=mode==='cal'?`${v} Cal Bike`:`${v} Mile Bike`;const base=`bike_${mode}${String(v).replace('.','_')}`;
    const what=mode==='cal'?`${v} calories`:`${v} ${v===1?'mile':'miles'}`;
    return{label:mode==='cal'?`Bike, ${v} calories`:`Bike, ${v} ${v===1?'mile':'miles'}`,fields:[
      {id:(mode==='cal'&&v===7)?'bike7cal':base,short:'time',doc:{name:`${lab}: Time`,unit:'s',better:'lower',cat:'conditioning',dec:1,order:20+v/10000,hockey:'Repeat shift power. Getting back to top speed late in a shift.',what:`Time to finish ${what} on the bike, all out.`}},
      {id:base+'_avgw',short:'avg watts',doc:{name:`${lab}: Avg Watts`,unit:'W',better:'higher',cat:'conditioning',dec:0,order:20.1+v/10000,hockey:'Power you can hold for a whole shift.',what:`Average watts across the ${what} effort.`}},
      {id:base+'_maxw',short:'max watts',doc:{name:`${lab}: Max Watts`,unit:'W',better:'higher',cat:'conditioning',dec:0,order:20.2+v/10000,hockey:'Top-end push. How hard you can fire your first strides.',what:`Highest watts reached during the ${what} effort.`}}]}}
  const ex=String(sv('vbtEx','Trap Bar Jump')).trim()||'Lift',load=+sv('vbtLoad',0);const lab=load?`${ex} @ ${load} lb`:ex;const base='vbt_'+slug(ex).replace(/-/g,'_')+(load?'_'+load:'');
  return{label:lab,fields:[
    {id:base+'_mv',short:'mean velocity',doc:{name:`${lab}: Mean Velocity`,unit:'m/s',better:'higher',cat:'power',dec:2,order:30,hockey:'How fast you move the bar. Speed on top of strength.',what:'Mean bar velocity for the rep, from the VBT device.'}},
    {id:base+'_pp',short:'peak power',doc:{name:`${lab}: Peak Power`,unit:'W',better:'higher',cat:'power',dec:0,order:30.1,hockey:'Explosive output. Power into every stride and battle.',what:'Peak power for the rep, from the VBT device.'}}]};
}
function sprintSplitField(d,l){const sp=+sv('sprintSplit',0);if(!sp||sp>=d)return[];const base=l?`fly${d}_lead${l}`:`sprint${d}`;
  return[{id:`${base}_split${sp}`,short:`${sp} yd split`,doc:{name:`${l?`${d} Yard Fly (${l} yd lead-in)`:`${d} Yard Sprint`}: ${sp} yd Split`,unit:'s',better:'lower',cat:'speed',dec:2,order:10+d/100+l/10000+0.00001,hockey:'Your first strides inside the full sprint.',what:`Split time at the ${sp} yard gate during the ${d} yard run.`}}]}
function jumpSpec(){
  const ty=String(sv('jumpType','CMJ')).trim()||'Jump',load=+sv('jumpLoad',0),drop=/drop/i.test(ty)?+sv('jumpDrop',12):0;
  const reactive=/drop|pogo|hop|rebound|repeat/i.test(ty);
  const lab=ty+(drop?` (${drop} in box)`:'')+(load?` @ ${load} lb`:'');
  const base='pm_'+slug(ty).replace(/-/g,'_')+(drop?'_d'+drop:'')+(load?'_'+load:'');
  const f=[{id:base+'_htin',short:'jump height',doc:{name:`${lab}: Jump Height`,unit:'in',better:'higher',cat:'power',dec:1,order:25,hockey:'Leg power. Explosiveness off the ice into every stride.',what:'Jump height from the Plyomat.'}}];
  if(reactive)f.push({id:base+'_gct',short:'contact time',doc:{name:`${lab}: Ground Contact`,unit:'ms',better:'lower',cat:'power',dec:0,order:25.1,hockey:'How fast you get off the ground. Quick feet in tight battles.',what:'Ground contact time from the Plyomat.'}},
    {id:base+'_rsi',short:'RSI',doc:{name:`${lab}: RSI`,unit:'RSI',better:'higher',cat:'power',dec:2,order:25.2,hockey:'Spring. Turning force into speed fast, like a quick crossover.',what:'Reactive Strength Index (jump height over contact time) from the Plyomat.'}});
  return{label:lab,fields:f}}
/* ---------- ROTATIONAL POWER (Ancore Pro) ----------
   Plates stack on each side of the unit, up to 3 per side. Tap +10 / +5 under a side to add,
   tap a plate on the picture to take it off. The Data Plate (GymAware) fits like a plate,
   takes a slot on its side and adds no resistance. */
const RP={10:{h:118,w:26,c:'#3D4452'},5:{h:92,w:20,c:'#C23A2D'}};const RMAX=3;
function rotSide(k){return Array.isArray(U[k])?U[k].filter(w=>w===10||w===5):[]}
function rotData(){return !!U.rotData}
function rotLoad(){return rotSide('rotL').concat(rotSide('rotR')).reduce((x,y)=>x+y,0)}
function rotSlots(k){return rotSide(k).length+(k==='rotL'&&rotData()?1:0)}
function rotSvg(){
  const L=rotSide('rotL'),R=rotSide('rotR'),data=rotData(),W=360,H=200,cx=W/2,cy=118,bw=84,bh=64;
  let g=`<line x1="${cx}" y1="${cy-bh/2}" x2="${cx}" y2="14" stroke="var(--ink2)" stroke-width="3"/><rect x="${cx-9}" y="6" width="18" height="14" rx="7" fill="none" stroke="var(--ink2)" stroke-width="3"/>`;
  g+=`<rect x="${cx-bw/2}" y="${cy-bh/2}" width="${bw}" height="${bh}" rx="12" fill="#12161F"/><circle cx="${cx}" cy="${cy}" r="14" fill="#2E3545" stroke="#646B79" stroke-width="2"/>`;
  const stack=(list,dir,isLeft)=>{let x=dir<0?cx-bw/2-4:cx+bw/2+4;const items=(isLeft&&data?['D']:[]).concat(list);let out='';
    items.forEach((w,i)=>{const d=w==='D'?{h:100,w:22,c:'#0E7C86'}:RP[w];const x0=dir<0?x-d.w:x;
      const act=w==='D'?'data-act="rot-data"':`data-act="rot-pop" data-k="${isLeft?'rotL':'rotR'}" data-i="${i-(isLeft&&data?1:0)}"`;
      out+=`<g ${act} style="cursor:pointer" role="button" tabindex="0" aria-label="${w==='D'?'Take off the Data Plate':'Take off '+w+' lb plate'}"><rect x="${x0}" y="${cy-d.h/2}" width="${d.w}" height="${d.h}" rx="6" fill="${d.c}"/><text x="${x0+d.w/2}" y="${cy+5}" text-anchor="middle" ${w==='D'?`transform="rotate(-90 ${x0+d.w/2} ${cy})"`:''} style="fill:#fff;font-family:var(--display);font-size:${w==='D'?14:16}px">${w==='D'?'DATA':w}</text></g>`;
      x+=dir*(d.w+4)});return out};
  g+=stack(L,-1,true)+stack(R,1,false);
  g+=`<text x="${cx-bw/2-6}" y="${H-6}" text-anchor="end" style="fill:var(--muted);font-size:11px;font-weight:700;letter-spacing:.1em">LEFT</text><text x="${cx+bw/2+6}" y="${H-6}" style="fill:var(--muted);font-size:11px;font-weight:700;letter-spacing:.1em">RIGHT</text>`;
  return `<svg viewBox="0 0 ${W} ${H}" style="width:100%;max-width:460px;display:block;margin:0 auto" role="img" aria-label="Ancore Pro with plates">${g}</svg>`}
function rotSetupView(){
  const spec=rotSpec(),load=rotLoad(),data=rotData();
  const ex=String(sv('rotEx','Rotation')),opts=['Rotation','Rotational Press','Rotational Pull'];
  const sideBtns=(k,label)=>{const full=rotSlots(k)>=RMAX;return `<div style="display:flex;flex-direction:column;gap:6px"><div class="eyebrow">${label} side · ${rotSlots(k)}/${RMAX}</div><div class="pbtns" style="grid-template-columns:1fr 1fr">${[10,5].map(w=>`<button type="button" class="pbtn" data-act="rot-add" data-k="${k}" data-v="${w}" style="background:${RP[w].c}" ${full?'disabled':''} aria-label="Add ${w} lb plate to the ${label.toLowerCase()} side">+${w}<small>LB</small></button>`).join('')}</div></div>`};
  let h=`<div class="section capstep"><div class="setup-go home"><button type="button" class="hbtn primary" data-act="setup-go"><span class="ht">${esc(spec.label)} →</span><span class="hs">Records ${esc(spec.fields.map(f=>f.short).join(', '))}. Tap to pick the team</span></button></div>`;
  h+=`<div class="eyebrow">Load the Ancore Pro (tap a plate on the picture to take it off, up to ${RMAX} per side)</div>
  <div class="anchor2"><div class="row" style="justify-content:space-between;align-items:flex-end"><div><div class="eyebrow">Plate load</div><div class="total">${load} lb</div></div>
  <button type="button" class="btn ${data?'':'ghost'} sm" data-act="rot-data" aria-pressed="${data}">${data?'Data Plate on (left side)':'Add Data Plate'}</button></div>
  ${rotSvg()}
  <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px">${sideBtns('rotL','Left')}${sideBtns('rotR','Right')}</div>
  <div class="muted" style="font-size:12px">The Data Plate adds no resistance. It sends velocity and power to the GymAware app.${rotSide('rotL').length+rotSide('rotR').length?' <button type="button" class="btn ghost sm" data-act="rot-clear">Clear all plates</button>':''}</div></div>`;
  h+=`<div class="eyebrow">Movement</div><div class="chooser-row">`+opts.map(v=>`<button type="button" class="hbtn chooser txt" data-act="set-opt" data-k="rotEx" data-v="${esc(v)}" aria-pressed="${v===ex}"><span class="ht">${esc(v)}</span></button>`).join('')+
    `<label class="hbtn chooser custom" aria-pressed="${!opts.includes(ex)}"><span class="hs">Other</span><input type="text" id="c_rotEx" data-k="rotEx" class="setc" placeholder="Name" value="${opts.includes(ex)?'':esc(ex)}" style="font-family:var(--body);font-size:14px;max-width:130px"></label></div>`;
  return h+`</div>`}
function rotSpec(){
  const ex=String(sv('rotEx','Rotation')).trim()||'Rotation',load=rotLoad();
  const lab=`${ex} @ ${load} lb`,base='rot_'+slug(ex).replace(/-/g,'_')+'_'+String(load).replace('.','_');
  const side=(s,o)=>({id:`${base}_${s[0].toLowerCase()}pp`,short:`${s.toLowerCase()} peak power`,doc:{name:`${lab}: ${s} Peak Power`,unit:'W',better:'higher',cat:'power',dec:0,order:32+o+load/100000,load,ph:`${s} side`,
    hockey:'Turning power through the hips and trunk. What drives a hard shot and wins body position along the boards.',
    what:`Peak power rotating to the ${s.toLowerCase()} with ${load} lb on the Ancore Pro.`}});
  return{label:lab,fields:[side('Left',0),side('Right',0.01)]}}
async function startTest(kind){
  const spec=testSpec(kind);
  for(const f of spec.fields){if(!S.metrics[f.id]){const doc=Object.assign({src:'coach',test:kind},f.doc);S.metrics[f.id]=Object.assign({id:f.id},doc);try{await dset('metrics',f.id,doc)}catch(er){writeErr(er)}}}
  U.fields=spec.fields.map(f=>f.id);U.metricId=U.fields[0];U.setup=null;U.lastSetup=kind;U.athleteId='';
}

/* ---------- REPORT CARD ---------- */
function vReport(){
  const teams=list('teams').sort(byName);
  let h=`<div class="section"><div class="eyebrow">Individual progress</div><h1>Report Card</h1><div class="row">
   <label class="f">Team<select id="rcTeam"><option value="">All athletes</option>${teams.map(t=>`<option value="${t.id}" ${t.id===U.rcTeamId?'selected':''}>${esc((S.orgs[t.orgId]||{}).name||'')} · ${esc(t.name)}</option>`).join('')}</select></label>
   <label class="f">Athlete<select id="rcAth"><option value="">Choose athlete</option>${(U.rcTeamId?rosterOf(U.rcTeamId):list('athletes').filter(x=>!x.archived).sort(athleteSort)).map(a=>`<option value="${a.id}" ${a.id===U.rcAthleteId?'selected':''}>${esc(fullName(a))}</option>`).join('')}</select></label></div></div>`;
  const a=S.athletes[U.rcAthleteId];
  if(!a)return h+`<div class="section"><div class="empty">Pick an athlete to see their progress over the season.</div></div>`;
  const t=S.teams[a.teamId]||{},o=S.orgs[t.orgId]||{};
  const D={athlete:a,team:t,org:o,metrics:S.metrics,logs:S.logs};const R=C.reportData(D);
  h+=`<div class="section">${C.reportHero(D,R)}
   ${R.ms.length?cardPanel(a,R):''}</div>`;
  if(!R.ms.length)return h+`<div class="section"><div class="empty">No results recorded for ${esc(a.first||'this athlete')} yet.</div></div>`;
  h+=`<div class="section"><div class="grid g-cards">`+R.ms.map(({m,sm})=>C.metricCard(m,sm,{table:resultsTable(a,m,sm)})).join('')+`</div></div>`;
  return h;
}
function resultsTable(a,m,sm){
  return `<details class="x"><summary>All results (${sm.n})</summary><div class="scroll"><table class="t"><thead><tr><th>Date</th><th>${m.agg==='drop'?'Sprint times (s)':'Reps'}</th><th>${m.agg==='drop'?'Drop-off':m.agg==='avg'?'Avg':'Best'}</th></tr></thead><tbody>${sm.s.slice().reverse().map(p=>`<tr><td>${esc(fmtDateY(p.d))}</td><td>${p.man.map((r,i)=>`${m.agg==='drop'?(+r).toFixed(2):fmt(m,r)} <button type="button" class="btn ghost sm" style="padding:0 5px;border:0" data-act="rc-del" data-a="${a.id}" data-m="${m.id}" data-d="${p.d}" data-i="${i}" aria-label="Delete rep">×</button>`).join(' · ')}${p.hk.length?(p.man.length?' · ':'')+p.hk.map(r=>`${fmt(m,r)}<span class="hk">HK</span>`).join(' · '):''}</td><td><b>${fmt(m,p.v)}${m.agg==='drop'?'%':''}</b></td></tr>`).join('')}</tbody></table></div></details>`;
}
function exportReport(a){
  const t=S.teams[a.teamId]||{},o=S.orgs[t.orgId]||{};const D={athlete:a,team:t,org:o,metrics:S.metrics,logs:S.logs};const R=C.reportData(D);
  fetch('styles.css').then(r=>r.text()).then(st=>{
    const chartOpts={color:'#EB5345',line:'#DDE0E6',muted:'#646B79',bg:'#FFFFFF'};
    const body=`<header class="top" style="position:static"><div class="topin"><span class="logo">${LOGO_SVG}</span><div class="apptitle">Progress Reportcard<small>TESTING AT EMPWR</small></div></div></header><main class="wrap"><div class="section">${C.reportHero(D,R)}</div><div class="section"><div class="grid g-cards">${R.ms.map(({m,sm})=>C.metricCard(m,sm,{chart:chartOpts})).join('')}</div></div><div class="section">${C.shareCard(D,R,LOGO_SVG)}</div></main><footer class="foot"><div class="muted" style="font-size:12px">EMPWR Fitness and Sports Training<br><a href="https://empwrfast.com">empwrfast.com</a></div><span class="pp">${PP_SVG}</span></footer>`;
    const doc=`<!doctype html><html lang="en" data-theme="light"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(fullName(a))} · EMPWR Progress Report</title><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Bebas+Neue&family=Montserrat:wght@400;500;600;700&family=Mr+Dafoe&display=swap"><style>${st}</style></head><body>${body}</body></html>`;
    saveFile((fullName(a).replace(/[^A-Za-z0-9]+/g,'_')||'Athlete')+'_EMPWR_Progress_Report.html',doc,'text/html');
  });
}

/* ---------- RACK PLANNER ---------- */
const BUCKETS={strength:{name:'Strength',var:'--b-strength',why:'Below team average in relative strength. Build force first.',plan:'Heavy bilateral work, 3 to 5 reps at 80 to 90%. Longer rests. This is the base everything else sits on.'},
  power:{name:'Power',var:'--b-power',why:'Strong enough, but jump output trails their strength. Convert it.',plan:'Contrast and complex pairs. 30 to 60% loads moved fast (watch bar speed), loaded and unloaded jumps.'},
  reactive:{name:'Reactive',var:'--b-reactive',why:'Strong and powerful. Train speed and spring.',plan:'Plyometrics, drop jumps, light and fast lifts, sprint and change of direction work between sets.'}};
function rackData(teamId){
  const sM=S.metrics[U.rackS],pM=S.metrics[U.rackP];if(!sM||!pM)return null;
  const bwM=S.metrics.bodyweight;const roster=rosterOf(teamId);const rows=[],missing=[];
  roster.forEach(a=>{let s=latestVal(a.id,sM.id);const p=latestVal(a.id,pM.id);
    if(s!=null&&U.rackRel&&bwM){const bw=latestVal(a.id,bwM.id);s=bw?s/bw:null}
    if(s==null||p==null){missing.push({a,s:s!=null,p:p!=null});return}
    const sp=summary(a.id,pM.id);const flat=sp&&sp.n>1&&pM.better!=='none'&&(pM.better==='higher'?sp.latest<sp.best*0.9:sp.latest>sp.best*1.1);
    rows.push({a,s,p,flat})});
  const z=(arr,k,dir)=>{const v=arr.map(r=>r[k]);const mu=v.reduce((x,y)=>x+y,0)/(v.length||1);const sd=Math.sqrt(v.reduce((x,y)=>x+(y-mu)**2,0)/(v.length||1))||1;arr.forEach(r=>r['z'+k]=(dir==='lower'?-1:1)*(r[k]-mu)/sd)};
  z(rows,'s',sM.better);z(rows,'p',pM.better);
  const ov=(S.plans[teamId]||{}).overrides||{};
  rows.forEach(r=>{const zS=r.zs,zP=r.zp;let b;
    if(zS<=-0.5)b='strength';else if(zS<0&&zP>=zS)b='strength';else if(zP<zS-0.5||zP<0)b='power';else b='reactive';
    r.auto=b;r.bucket=ov[r.a.id]&&BUCKETS[ov[r.a.id]]?ov[r.a.id]:b});
  return{sM,pM,rows,missing,rel:U.rackRel&&!!bwM};
}
function scatter(d){
  const W=340,H=260,p=30,cl=v=>Math.max(-2.6,Math.min(2.6,v));
  const x=v=>p+(cl(v)+2.8)/5.6*(W-2*p),y=v=>H-p-(cl(v)+2.8)/5.6*(H-2*p);
  let g=`<rect x="${p}" y="${p/2}" width="${W-2*p}" height="${H-p*1.5}" fill="var(--surface)" rx="6"/><line x1="${x(0)}" x2="${x(0)}" y1="${p/2}" y2="${H-p}" stroke="var(--line)"/><line x1="${p}" x2="${W-p}" y1="${y(0)}" y2="${y(0)}" stroke="var(--line)"/>`;
  g+=`<text x="${W/2}" y="${H-8}" text-anchor="middle">${esc(d.rel?'Relative strength':'Strength')} (vs team) →</text><text x="10" y="${H/2}" text-anchor="middle" transform="rotate(-90 10 ${H/2})">${esc(d.pM.name)} →</text>`;
  d.rows.forEach(r=>{const cx=x(r.zs).toFixed(1),cy=y(r.zp).toFixed(1);const ini=((r.a.first||'')[0]||'')+((r.a.last||'')[0]||'');
    g+=`<g><title>${esc(fullName(r.a))}: ${BUCKETS[r.bucket].name}</title><circle cx="${cx}" cy="${cy}" r="11" fill="var(${BUCKETS[r.bucket].var})" stroke="var(--bg)" stroke-width="2"/><text x="${cx}" y="${(+cy+3).toFixed(1)}" text-anchor="middle" style="fill:#fff;font-weight:700;font-size:8px">${esc(ini.toUpperCase())}</text></g>`});
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Strength versus power map">${g}</svg>`;
}
function vRacks(){
  const teams=list('teams').sort(byName);const ms=metricsList();
  let h=`<div class="section"><div class="eyebrow">Coach side</div><h1>Rack Planner</h1><p class="muted" style="max-width:62ch">Three racks, three buckets. Each athlete is placed by comparing their latest strength result against their latest power result, relative to the rest of the team.</p>
  <div class="row"><label class="f">Team<select id="rkTeam"><option value="">Choose team</option>${teams.map(t=>`<option value="${t.id}" ${t.id===U.rackTeamId?'selected':''}>${esc((S.orgs[t.orgId]||{}).name||'')} · ${esc(t.name)}</option>`).join('')}</select></label>
  <label class="f">Strength test<select id="rkS">${ms.filter(m=>m.cat==='strength'||m.cat==='power').map(m=>`<option value="${m.id}" ${m.id===U.rackS?'selected':''}>${esc(m.name)}</option>`).join('')}</select></label>
  <label class="f">Power test<select id="rkP">${ms.filter(m=>m.cat==='power'||m.cat==='speed').map(m=>`<option value="${m.id}" ${m.id===U.rackP?'selected':''}>${esc(m.name)}</option>`).join('')}</select></label>
  <label class="f" style="flex-direction:row;align-items:center;gap:8px;margin-top:14px"><input type="checkbox" id="rkRel" ${U.rackRel?'checked':''}> Divide strength by body weight</label></div></div>`;
  if(!S.teams[U.rackTeamId])return h+`<div class="section"><div class="empty">Pick a team to build today's racks.</div></div>`;
  const d=rackData(U.rackTeamId);if(!d)return h+`<div class="section"><div class="empty">Choose a strength test and a power test.</div></div>`;
  const n=d.rows.length,cap=Math.ceil(n/3);
  h+=`<div class="section"><div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:14px">`;
  Object.keys(BUCKETS).forEach((k,i)=>{const B=BUCKETS[k];const rs=d.rows.filter(r=>r.bucket===k).sort((x,y)=>athleteSort(x.a,y.a));
    h+=`<section class="rack"><div class="bar" style="background:var(${B.var})"></div><div class="row" style="justify-content:space-between"><h3>Rack ${i+1} · ${B.name}</h3><span class="chip ${rs.length>cap+1?'warn':''}">${rs.length} athlete${rs.length===1?'':'s'}${rs.length>cap+1?' · crowded':''}</span></div>
    <div class="what">${B.why}</div><div class="hockey" style="font-size:12px"><b>Focus:</b> ${B.plan}</div>
    <ul>${rs.map(r=>`<li><span>${esc(fullName(r.a))}${r.flat?' <span class="chip warn" title="Latest power result is more than 10% below their best">Readiness check</span>':''}${r.bucket!==r.auto?' <span class="chip">moved</span>':''}</span><select data-act="rk-move" data-a="${r.a.id}" aria-label="Move ${esc(fullName(r.a))}">${Object.keys(BUCKETS).map(b=>`<option value="${b}" ${b===r.bucket?'selected':''}>${BUCKETS[b].name}</option>`).join('')}</select></li>`).join('')||'<li class="muted">Nobody here</li>'}</ul></section>`});
  h+=`</div></div><div class="section"><div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(300px,1fr));gap:18px;align-items:start"><div class="card"><h3>Strength vs power map</h3>${n?scatter(d):'<div class="empty">No athletes with both tests yet.</div>'}<div class="row" style="font-size:12px">${Object.keys(BUCKETS).map(k=>`<span class="row" style="gap:5px"><span class="dot" style="background:var(${BUCKETS[k].var})"></span>${BUCKETS[k].name}</span>`).join('')}</div><div class="what">Right = stronger than teammates. Up = more powerful. Athletes low and left build strength first.</div></div>
  <div class="card"><h3>Needs testing</h3>${d.missing.length?`<table class="t"><tbody>${d.missing.map(x=>`<tr><td>${esc(fullName(x.a))}</td><td>${x.s?'':`<span class="chip">${esc(d.sM.name)}${d.rel?' + body weight':''}</span>`} ${x.p?'':`<span class="chip">${esc(d.pM.name)}</span>`}</td></tr>`).join('')}</tbody></table>`:'<div class="muted">Everyone has both tests.</div>'}
  ${Object.keys((S.plans[U.rackTeamId]||{}).overrides||{}).length?`<button type="button" class="btn ghost sm" data-act="rk-reset">Reset manual moves</button>`:''}</div></div></div>`;
  return h;
}

/* ---------- ROSTER ---------- */
function vRoster(){
  const orgs=list('orgs').sort((x,y)=>(isEmpwr(y)-isEmpwr(x))||byName(x,y));
  let h=`<div class="section"><div class="eyebrow">EMPWR Athletes and Organizations</div><h1>Roster</h1><p class="muted" style="font-size:13px;max-width:62ch">An athlete can sit in more than one place. Use <b>+ team</b> on their row when they also train with EMPWR outside their team, and their results show up in both.</p>
  <form class="row" id="addOrg"><input type="text" id="orgName" placeholder="New organization (e.g. Warriors Lac St-Louis)" style="flex:1;min-width:220px"><button class="btn sm">Add org</button></form></div>`;
  orgs.forEach((o,oi)=>{const ts=teamsOf(o.id);if(!isEmpwr(o)&&(oi===0||isEmpwr(orgs[oi-1])))h+=`<div class="section"><h2 style="font-size:34px">Organizations</h2></div>`;else if(isEmpwr(o))h+=`<div class="section"><h2 style="font-size:34px">EMPWR Athletes</h2></div>`;
    h+=`<div class="section"><div class="card"><div class="row" style="justify-content:space-between"><h2>${esc(o.name)}</h2>${delBtn('orgs',o.id,ts.length?'Remove its teams first':'')}</div>
    <form class="row" data-form="addTeam" data-org="${o.id}"><input type="text" name="n" placeholder="New team (e.g. M18 AAA)" style="flex:1;min-width:160px"><input type="text" name="s" placeholder="Season (2026-2027)" style="width:150px"><button class="btn sm ghost">Add team</button></form>`;
    ts.forEach(t=>{const r=rosterOf(t.id);
      
      h+=`<details class="x" ${pending.openTeam===t.id?'open':''} data-team="${t.id}"><summary><b style="font-size:14px;color:var(--ink)">${esc(t.name)}</b> · ${r.length} athletes${t.season?' · '+esc(t.season):''}</summary>
      <div class="scroll" style="margin-top:8px"><table class="t"><thead><tr><th>Name</th><th>Position</th><th>Hawkin</th><th>Also in</th><th></th></tr></thead><tbody>${r.map(a=>{return `<tr><td>${esc(fullName(a))}</td><td>${esc(a.position||'')}</td><td>${a.hawkinId?'<span class="chip good">linked</span>':'<span class="muted" style="font-size:11px">not yet</span>'}</td><td class="alsoin">${[a.teamId].concat(a.teamIds||[]).filter((x,i,arr)=>x&&x!==t.id&&arr.indexOf(x)===i).map(x=>`<span class="chip">${esc(teamLabel(x))}${x!==a.teamId?` <button type="button" class="btn ghost sm" style="padding:0 4px;border:0" data-act="ath-rmteam" data-id="${a.id}" data-t="${x}" aria-label="Remove from ${esc(teamLabel(x))}">×</button>`:''}</span>`).join(' ')} <select class="ath-addteam" data-id="${a.id}" aria-label="Also train in another team"><option value="">+ team</option>${list('teams').filter(x=>x.id!==a.teamId&&!(a.teamIds||[]).includes(x.id)).sort((x,y)=>teamLabel(x.id).localeCompare(teamLabel(y.id))).map(x=>`<option value="${x.id}">${esc(teamLabel(x.id))}</option>`).join('')}</select></td><td style="text-align:right">${delBtn('athletes',a.id)}</td></tr>`}).join('')}</tbody></table></div>
      <div class="eyebrow" style="margin-top:10px">Add athletes, one per line: First Last, Position, Birth year</div>
      <form data-form="addAth" data-team="${t.id}" style="display:flex;flex-direction:column;gap:8px"><textarea name="lines" placeholder="Maya Humes, FORWARD, 2011" style="min-height:70px"></textarea><div class="row"><button class="btn sm">Add to ${esc(t.name)}</button>${delBtn('teams',t.id,r.length?'Remove athletes first':'')}</div></form></details>`});
    h+=`</div></div>`});
  if(!orgs.length)h+=`<div class="section"><div class="empty">No organizations yet.</div></div>`;
  return h;
}
function delBtn(col,id,blocked){
  if(blocked)return `<span class="muted" style="font-size:11px">${esc(blocked)}</span>`;
  if(pending.del===col+':'+id)return `<span class="confirm"><span style="font-size:12px">Delete?</span><button type="button" class="btn red sm" data-act="del-yes" data-col="${col}" data-id="${id}">Delete</button><button type="button" class="btn ghost sm" data-act="del-no">Keep</button></span>`;
  return `<button type="button" class="btn ghost sm" data-act="del-ask" data-col="${col}" data-id="${id}">Remove</button>`;
}

/* ---------- METRICS, HAWKIN & IMPORT ---------- */
let imp={text:'',rows:null,head:[],map:{},nameCol:'',firstCol:'',lastCol:'',dateCol:'',teamId:'',filterCol:'',filterVal:''};
function parseCSV(text){const rows=[];let row=[],f='',q=false;for(let i=0;i<text.length;i++){const c=text[i];if(q){if(c==='"'){if(text[i+1]==='"'){f+='"';i++}else q=false}else f+=c}else{if(c==='"')q=true;else if(c===','||c==='\t'){row.push(f);f=''}else if(c==='\n'||c==='\r'){if(c==='\r'&&text[i+1]==='\n')i++;row.push(f);rows.push(row);row=[];f=''}else f+=c}}if(f.length||row.length){row.push(f);rows.push(row)}return rows.filter(r=>r.some(x=>x.trim()!==''))}
function parseDate(s){s=String(s||'').trim();let m;
  if(m=s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/))return m[1]+'-'+m[2].padStart(2,'0')+'-'+m[3].padStart(2,'0');
  if(m=s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})/)){const y=m[3].length===2?'20'+m[3]:m[3];return y+'-'+m[1].padStart(2,'0')+'-'+m[2].padStart(2,'0')}
  const d=new Date(s);if(!isNaN(d))return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');return null}
const GUESS=[[/rsi.?mod|mrsi/i,'cmj_rsimod'],[/relative.*propulsive.*power|peak.*relative.*propulsive/i,'cmj_relpower'],[/jump height/i,'cmj_height'],[/^rsi|reactive strength/i,'dj_rsi'],[/body ?weight|^weight/i,'bodyweight']];
function matchAthlete(name,teamId){const n=norm(name);if(!n)return null;const pool=teamId?rosterOf(teamId):list('athletes').filter(a=>!a.archived);
  return pool.find(a=>norm(fullName(a))===n)||pool.find(a=>norm((a.last||'')+' '+(a.first||''))===n)||pool.find(a=>{const p=n.split(' ');return p.length>1&&norm(a.last).endsWith(p[p.length-1])&&norm(a.first).startsWith(p[0])})||null}
function importRows(){
  if(!imp.rows)return[];const H=imp.head;const ix=c=>H.indexOf(c);const out=[];
  imp.rows.forEach(r=>{
    if(imp.filterCol&&imp.filterVal&&!String(r[ix(imp.filterCol)]||'').toLowerCase().includes(imp.filterVal.toLowerCase()))return;
    const name=imp.nameCol?r[ix(imp.nameCol)]:((r[ix(imp.firstCol)]||'')+' '+(r[ix(imp.lastCol)]||''));
    const date=parseDate(r[ix(imp.dateCol)]);const a=matchAthlete(name,imp.teamId);
    const vals={};Object.keys(imp.map).forEach(col=>{const mid=imp.map[col];if(!mid)return;const v=parseFloat(String(r[ix(col)]).replace(',','.'));if(!isNaN(v))vals[mid]=v});
    out.push({name:String(name).trim(),a,date,vals})});
  return out;
}
function vData(){
  const ms=metricsList();const teams=list('teams').sort(byName);
  let h=`<div class="section"><div class="eyebrow">Setup</div><h1>Hawkin, Metrics &amp; Import</h1></div>`+hawkinFilePanel()+`
  <div class="section"><h2>Import a CSV</h2><p class="muted" style="max-width:66ch">For any other spreadsheet of results (timing gates, past testing). Map each column you want to keep to a metric. Every row becomes a rep for that athlete on that date.</p>
  <div class="row"><input type="file" id="impFile" accept=".csv,text/csv,text/plain"><label class="f">Match names within<select id="impTeam"><option value="">All athletes</option>${teams.map(t=>`<option value="${t.id}" ${t.id===imp.teamId?'selected':''}>${esc(t.name)}</option>`).join('')}</select></label></div>
  <textarea id="impText" placeholder="…or paste CSV here">${esc(imp.text)}</textarea>`;
  if(imp.rows){
    const opt=sel=>`<option value="">None</option>`+imp.head.map(c=>`<option ${c===sel?'selected':''}>${esc(c)}</option>`).join('');
    h+=`<div class="card"><div class="row"><label class="f">Full name column<select data-imp="nameCol">${opt(imp.nameCol)}</select></label><span class="muted">or</span><label class="f">First name<select data-imp="firstCol">${opt(imp.firstCol)}</select></label><label class="f">Last name<select data-imp="lastCol">${opt(imp.lastCol)}</select></label><label class="f">Date column<select data-imp="dateCol">${opt(imp.dateCol)}</select></label></div>
    <div class="row"><label class="f">Only rows where<select data-imp="filterCol">${opt(imp.filterCol)}</select></label><label class="f">contains<input type="text" id="impFilterVal" value="${esc(imp.filterVal)}" placeholder="Countermovement"></label></div>
    <div class="eyebrow">Columns to import</div><div class="grid" style="grid-template-columns:repeat(auto-fill,minmax(240px,1fr))">${imp.head.filter(c=>![imp.nameCol,imp.dateCol,imp.firstCol,imp.lastCol].includes(c)).map(c=>`<label class="f">${esc(c)}<select data-impmap="${esc(c)}"><option value="">Skip</option>${ms.map(m=>`<option value="${m.id}" ${imp.map[c]===m.id?'selected':''}>${esc(m.name)}</option>`).join('')}</select></label>`).join('')}</div>`;
    const rows=importRows();const ok=rows.filter(r=>r.a&&r.date&&Object.keys(r.vals).length);const miss=[...new Set(rows.filter(r=>!r.a).map(r=>r.name))];const nod=rows.filter(r=>r.a&&!r.date).length;
    h+=`<div class="row"><span class="chip good">${ok.length} rows ready</span>${miss.length?`<span class="chip warn">${miss.length} names not on roster</span>`:''}${nod?`<span class="chip warn">${nod} rows without a date</span>`:''}</div>
    ${miss.length?`<div class="what">Not matched: ${esc(miss.slice(0,20).join(', '))}${miss.length>20?'…':''}. Add them in Roster or fix spelling, then paste again.</div>`:''}
    <div class="row"><button type="button" class="btn red" data-act="imp-go" ${ok.length?'':'disabled'}>Import ${ok.length} rows</button><button type="button" class="btn ghost" data-act="imp-clear">Clear</button></div></div>`;
  }
  h+=`</div><div class="section"><h2>Export everything</h2><p class="muted">One row per rep, for backups or Google Sheets.</p><div><button type="button" class="btn ghost" data-act="export-csv">Download all results (.csv)</button></div></div>`;
  h+=`<div class="section"><h2>Metrics</h2><p class="muted" style="max-width:66ch">What coaches can pick on the Capture screen. "On the ice" is the first line on the report card.</p><div class="grid g-cards">`;
  h+=ms.map(m=>`<form class="card" data-form="metric" data-id="${m.id}"><div class="row" style="justify-content:space-between"><b>${esc(m.name)}</b><span class="chip">${esc(m.id)}</span></div>
   <div class="grid" style="grid-template-columns:1fr 1fr;gap:8px"><label class="f">Name<input type="text" name="name" value="${esc(m.name)}"></label><label class="f">Unit<input type="text" name="unit" value="${esc(m.unit)}"></label>
   <label class="f">Better<select name="better">${['lower','higher','none'].map(b=>`<option ${b===m.better?'selected':''}>${b}</option>`).join('')}</select></label><label class="f">Category<select name="cat">${['speed','power','strength','conditioning','body'].map(b=>`<option ${b===m.cat?'selected':''}>${b}</option>`).join('')}</select></label>
   <label class="f">Decimals<input type="number" name="dec" min="0" max="3" value="${m.dec!=null?m.dec:2}"></label><label class="f">Order<input type="number" name="order" value="${m.order||0}"></label></div>
   <label class="f">On the ice<input type="text" name="hockey" value="${esc(m.hockey||'')}"></label><label class="f">What it is<input type="text" name="what" value="${esc(m.what||'')}"></label>
   <div class="row"><button class="btn sm">Save</button>${delBtn('metrics',m.id)}</div></form>`).join('');
  h+=`<form class="card" data-form="metric" data-id=""><b>Add a metric</b><div class="grid" style="grid-template-columns:1fr 1fr;gap:8px"><label class="f">Name<input type="text" name="name" placeholder="5-10-5 Pro Agility"></label><label class="f">Unit<input type="text" name="unit" placeholder="s"></label><label class="f">Better<select name="better"><option>lower</option><option>higher</option><option>none</option></select></label><label class="f">Category<select name="cat"><option>speed</option><option>power</option><option>strength</option><option>conditioning</option><option>body</option></select></label><label class="f">Decimals<input type="number" name="dec" value="2"></label><label class="f">Order<input type="number" name="order" value="${(ms.length+1)*10}"></label></div><label class="f">On the ice<input type="text" name="hockey"></label><label class="f">What it is<input type="text" name="what"></label><div><button class="btn sm">Add metric</button></div></form></div></div>`;
  return h;
}
function exportCSV(){
  const lines=[['athlete','organization','team','position','metric','unit','date','rep','value','source']];
  list('logs').forEach(L=>{const a=S.athletes[L.athleteId],m=S.metrics[L.metricId];if(!a||!m)return;const t=S.teams[a.teamId]||{},o=S.orgs[t.orgId]||{};
    [['entries','coach'],['hk','hawkin']].forEach(([k,src])=>(L[k]||[]).forEach(e=>e.t.forEach((v,i)=>lines.push([fullName(a),o.name||'',t.name||'',a.position||'',m.name,m.unit,e.d,i+1,v,src]))))});
  const csv=lines.map(r=>r.map(x=>{x=String(x);return /[",\n]/.test(x)?'"'+x.replace(/"/g,'""')+'"':x}).join(',')).join('\n');
  saveFile('EMPWR_Athlete_Results_'+today()+'.csv',csv,'text/csv');
}

/* ---------- events ---------- */
document.getElementById('tabs').addEventListener('click',e=>{const b=e.target.closest('button[data-tab]');if(!b)return;U.tab=b.dataset.tab;pending.del=null;saveUI();render();window.scrollTo(0,0)});
const app=document.getElementById('app');
app.addEventListener('click',async e=>{
  const b=e.target.closest('[data-act]');if(!b||b.tagName==='SELECT')return;const act=b.dataset.act,id=b.dataset.id;
  if(act==='go-back'){pending.del=null;if(U.tab!=='capture'){U.tab='home'}else if(U.athleteId){U.athleteId=''}else if(U.teamId){U.teamId='';const ts=teamsOf(U.orgId);if(ts.length===1){U.orgId='';if(U.bucket==='empwr')U.bucket=null}}else if(U.orgId){U.orgId='';if(U.bucket==='empwr')U.bucket=null}else if(U.bucket){U.bucket=null}else if(U.metricId){U.metricId='';U.fields=[];U.setup=U.lastSetup||null}else if(U.setup){U.setup=null}else{U.tab='home'}window.scrollTo(0,0)}
  else if(act==='go-restart'){rtHalt();U.bucket=null;U.metricId='';U.fields=[];U.orgId='';U.teamId='';U.athleteId='';U.setup=null;window.scrollTo(0,0)}
  else if(act==='go-home'){rtHalt();U.tab='home';U.athleteId='';pending.del=null;window.scrollTo(0,0)}
  else if(act==='go-tab'){U.tab=id;if(id==='capture'){U.bucket=null;U.metricId='';U.orgId='';U.teamId='';U.athleteId='';U.setup=null;U.fields=[]}window.scrollTo(0,0)}
  else if(act==='go-metric'){U.metricId='';U.athleteId='';U.setup=null;U.fields=[]}
  else if(act==='setup'){U.setup=id}
  else if(act==='set-opt'){const k=b.dataset.k,v=b.dataset.v;U[k]=/^[0-9.]+$/.test(v)?+v:v;if(k==='bikeMode')U.bikeVal=null}
  else if(act==='setup-back'){U.setup=null}
  else if(act==='setup-go'){await startTest(U.setup)}
  else if(act==='go-org'){U.orgId='';U.teamId='';U.athleteId=''}
  else if(act==='go-team'){U.teamId='';U.athleteId=''}
  else if(act==='pick-metric'){U.metricId=id;U.fields=[id];U.athleteId=''}
  else if(act==='pick-bucket'){U.bucket=id;U.teamId='';U.athleteId='';if(id==='empwr'){const eo=list('orgs').find(isEmpwr);U.orgId=eo?eo.id:'';const ts=eo?teamsOf(eo.id):[];if(ts.length===1)U.teamId=ts[0].id}else U.orgId=''}
  else if(act==='pick-org'){U.orgId=id;U.teamId='';U.athleteId='';const ts=teamsOf(id);if(ts.length===1)U.teamId=ts[0].id}
  else if(act==='pick-team'){U.teamId=id;U.athleteId=''}
  else if(act==='pick-athlete'){U.athleteId=U.athleteId===id?'':id;pending.pbFlash=null}
  else if(act==='close-athlete'){U.athleteId=''}
  else if(act==='next-athlete'){document.querySelectorAll('#valIn,.xin').forEach(el=>el.value='');const r=rosterOf(U.teamId);const i=r.findIndex(x=>x.id===U.athleteId);U.athleteId=r.length?r[(i+1)%r.length].id:'';pending.pbFlash=null}
  else if(act==='del-rep'){try{await removeTrial(U.athleteId,U.metricId,U.date,+b.dataset.i)}catch(er){writeErr(er)}}
  else if(act==='rc-del'){try{await removeTrial(b.dataset.a,b.dataset.m,b.dataset.d,+b.dataset.i)}catch(er){writeErr(er)}}
  else if(act==='export-rc'){const a=S.athletes[U.rcAthleteId];if(a)exportReport(a);return}
  else if(act==='export-csv'){exportCSV();return}
  else if(act==='card-pick'){const a=S.athletes[U.rcAthleteId];if(!a)return;const R=C.reportData({athlete:a,metrics:S.metrics,logs:S.logs});const cur=cardPicks(a,R).map(x=>x.m.id);const k=cur.indexOf(id);if(k>=0)cur.splice(k,1);else{if(cur.length>=6){toast('Six tests max on one card');return}cur.push(id)}U.cardPick=Object.assign({},U.cardPick,{[a.id]:cur})}
  else if(act==='make-card'){const a=S.athletes[U.rcAthleteId];if(a){b.disabled=true;try{await makeCard(a)}catch(er){console.warn(er);toast('Could not make the card')}b.disabled=false}return}
  else if(act==='hk-go'){if(hkImp)await runHawkinImport();return}
  else if(act==='hk-clear'){hkImp=null}
  else if(act==='move-in'){b.disabled=true;await runMoveIn();return}
  else if(act==='move-skip'){moveIn=null}
  else if(act==='rk-reset'){try{S.plans[U.rackTeamId]={overrides:{}};await dset('plans',U.rackTeamId,{overrides:{},updatedAt:Date.now()})}catch(er){writeErr(er)}}
  else if(act==='del-ask'){pending.del=b.dataset.col+':'+id}
  else if(act==='del-no'){pending.del=null}
  else if(act==='del-yes'){pending.del=null;const col=b.dataset.col;
    try{if(col==='athletes'){const d=Object.assign({},S.athletes[id],{archived:true});delete d.id;S.athletes[id]=Object.assign({id},d);await dset('athletes',id,d)}else{delete S[col][id];await ddel(col,id)}toast('Removed')}catch(er){writeErr(er)}}
  else if(act==='imp-clear'){imp={text:'',rows:null,head:[],map:{},nameCol:'',firstCol:'',lastCol:'',dateCol:'',teamId:imp.teamId,filterCol:'',filterVal:''}}
  else if(act==='ath-rmteam'){const a=S.athletes[id];const d=Object.assign({},a,{teamIds:(a.teamIds||[]).filter(x=>x!==b.dataset.t)});delete d.id;S.athletes[id]=Object.assign({id},d);pending.openTeam=b.dataset.t;try{await dset('athletes',a.id,d)}catch(er){writeErr(er)}}
  else if(act==='imp-go'){await runImport()}
  else if(act==='rot-add'){const k=b.dataset.k;if(rotSlots(k)>=RMAX){toast('That side is full (3 plates max).');return}const pl=rotSide(k);pl.push(+b.dataset.v);pl.sort((x,y)=>y-x);U[k]=pl}
  else if(act==='rot-pop'){const k=b.dataset.k;const pl=rotSide(k);pl.splice(+b.dataset.i,1);U[k]=pl}
  else if(act==='rot-data'){if(!U.rotData&&rotSlots('rotL')>=RMAX){toast('Take a plate off the left side first. The Data Plate needs a slot.');return}U.rotData=!U.rotData}
  else if(act==='rot-clear'){U.rotL=[];U.rotR=[]}
  else if(act==='rt-start'){rtStart(S.metrics[U.metricId])}
  else if(act==='rt-stop'){rtHalt()}
  else return;
  saveUI();render();
});
async function runImport(){
  const rows=importRows().filter(r=>r.a&&r.date&&Object.keys(r.vals).length);
  const group={};rows.forEach(r=>Object.keys(r.vals).forEach(mid=>{const k=r.a.id+'__'+mid;(group[k]=group[k]||{aid:r.a.id,mid,byDate:{}});(group[k].byDate[r.date]=group[k].byDate[r.date]||[]).push(r.vals[mid])}));
  let n=0;toast('Importing…');
  try{for(const k of Object.keys(group)){const g=group[k];const cur=S.logs[k]||{};const entries=(cur.entries||[]).map(e=>({d:e.d,t:e.t.slice()}));
      Object.keys(g.byDate).forEach(d=>{let e=entries.find(x=>x.d===d);if(!e){e={d,t:[]};entries.push(e)}e.t.push(...g.byDate[d])});entries.sort((x,y)=>x.d<y.d?-1:1);
      const a=S.athletes[g.aid];const doc=Object.assign({},cur,{athleteId:g.aid,metricId:g.mid,teamId:a?a.teamId:'',entries,updatedAt:Date.now()});delete doc.id;S.logs[k]=Object.assign({id:k},doc);await dset('logs',k,doc);n++}
    toast('Imported '+rows.length+' rows into '+n+' athlete records');imp.rows=null;imp.text='';render();
  }catch(er){writeErr(er)}
}
app.addEventListener('change',async e=>{
  const t=e.target;
  if(t.classList&&t.classList.contains('ath-email')){const a=S.athletes[t.dataset.id];if(!a)return;const v=t.value.trim().toLowerCase();if(v&&!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v)){toast('That email does not look right');return}
    const d=Object.assign({},a,{email:v});delete d.id;S.athletes[a.id]=Object.assign({id:a.id},d);pending.openTeam=a.teamId;try{await dset('athletes',a.id,d);toast(v?'Email saved':'Email cleared, athlete can re-link')}catch(er){writeErr(er)}return}
  if(t.classList&&t.classList.contains('setc')){const k=t.dataset.k,v=t.value.trim();U[k]=t.type==='number'?(v===''?null:+v):v;render();return}
  if(t.classList&&t.classList.contains('ath-addteam')&&t.value){const a=S.athletes[t.dataset.id];const d=Object.assign({},a,{teamIds:[...new Set((a.teamIds||[]).concat(t.value))]});delete d.id;S.athletes[a.id]=Object.assign({id:a.id},d);try{await dset('athletes',a.id,d);toast(fullName(a)+' added to '+teamLabel(t.value))}catch(er){writeErr(er)}render();return}
  if(t.id==='capDate'){U.date=t.value||today();render();return}
  if(t.id==='rcTeam'){U.rcTeamId=t.value;if(U.rcAthleteId&&S.athletes[U.rcAthleteId]&&t.value&&S.athletes[U.rcAthleteId].teamId!==t.value)U.rcAthleteId='';saveUI();render();return}
  if(t.id==='rcAth'){U.rcAthleteId=t.value;saveUI();render();return}
  if(t.id==='rkTeam'){U.rackTeamId=t.value;saveUI();render();return}
  if(t.id==='rkS'){U.rackS=t.value;saveUI();render();return}
  if(t.id==='rkP'){U.rackP=t.value;saveUI();render();return}
  if(t.id==='rkRel'){U.rackRel=t.checked;saveUI();render();return}
  if(t.dataset.act==='rk-move'){const ov=Object.assign({},(S.plans[U.rackTeamId]||{}).overrides||{});const d=rackData(U.rackTeamId);const r=d&&d.rows.find(x=>x.a.id===t.dataset.a);
    if(r&&r.auto===t.value)delete ov[t.dataset.a];else ov[t.dataset.a]=t.value;S.plans[U.rackTeamId]={overrides:ov};render();
    try{await dset('plans',U.rackTeamId,{overrides:ov,updatedAt:Date.now()})}catch(er){writeErr(er)}return}
  if(t.id==='hkFile'&&t.files&&t.files.length){const fs=[...t.files];Promise.all(fs.map(f=>f.text())).then(txts=>{const all={out:[],miss:[]};txts.forEach(x=>{const r=parseHawkin(x);if(r){all.out.push(...r.out);all.miss.push(...r.miss)}});all.miss=[...new Set(all.miss)];hkImp=all;if(!all.out.length&&!all.miss.length)toast('That file does not look like a Hawkin export');render()});return}
  if(t.id==='impFile'&&t.files&&t.files[0]){const fr=new FileReader();fr.onload=()=>{imp.text=String(fr.result);loadImp();render()};fr.readAsText(t.files[0]);return}
  if(t.id==='impTeam'){imp.teamId=t.value;render();return}
  if(t.dataset.imp){imp[t.dataset.imp]=t.value;render();return}
  if(t.dataset.impmap!=null){imp.map[t.dataset.impmap]=t.value;render();return}
});
app.addEventListener('input',e=>{const t=e.target;
  if(t.id==='impText'){clearTimeout(loadImp._t);loadImp._t=setTimeout(()=>{imp.text=t.value;loadImp();render()},500)}
  if(t.id==='impFilterVal'){imp.filterVal=t.value;clearTimeout(loadImp._f);loadImp._f=setTimeout(render,400)}
});
function loadImp(){const rows=parseCSV(imp.text||'');if(rows.length<2){imp.rows=null;return}
  imp.head=rows[0].map(x=>x.trim());imp.rows=rows.slice(1);imp.map={};
  const find=re=>imp.head.find(c=>re.test(c))||'';
  imp.nameCol=find(/^(athlete|name|athlete name)$/i)||find(/name/i);imp.dateCol=find(/^date$/i)||find(/date/i);imp.firstCol='';imp.lastCol='';
  if(!imp.nameCol){imp.firstCol=find(/first/i);imp.lastCol=find(/last/i)}
  imp.head.forEach(c=>{const g=GUESS.find(([re])=>re.test(c));if(g&&S.metrics[g[1]]&&!Object.values(imp.map).includes(g[1]))imp.map[c]=g[1]});
}
app.addEventListener('submit',async e=>{
  e.preventDefault();const f=e.target;
  if(f.id==='loginForm'){const k=document.getElementById('keyIn').value.trim();if(!k)return;lsSet('ec.gh',k);
    try{await ghHeadOid();authed=true;loginErr='';render();loadState()}catch(er){authed=false;loginErr=er&&er.code==='noaccess'?'That key works, but it can\'t open empwr-athlete-data. Give it access to that repository.':'That key did not work.';lsSet('ec.gh','');render()}return}
  if(f.id==='valForm'){
    const parse=x=>x.trim().replace(/,/g,'.').split(/[\s/;]+/).map(parseFloat).filter(v=>!isNaN(v));
    const inp=document.getElementById('valIn');const vals=parse(inp.value);
    const extras=(U.fields||[]).slice(1).map(id=>[id,document.getElementById('x_'+id)]).filter(([id,el])=>el&&el.value.trim()).map(([id,el])=>[id,parse(el.value)]).filter(([id,v])=>v.length);
    if(!vals.length&&!extras.length){toast('Enter a number');return}
    const m=S.metrics[U.metricId],aid=U.athleteId;pending.pbFlash=null;
    if(vals.length){const all=series(aid,m.id);const prior=all.filter(p=>p.d<U.date);let pb=null;prior.forEach(p=>{if(isBetter(m,p.v,pb))pb=p.v});
      const td=all.find(p=>p.d===U.date);const nb=bestOf(m,vals.concat(td?td.t:[]));
      pending.pbFlash=(!(m.agg==='drop'&&vals.length+(td?td.t.length:0)<(m.reps||10)))&&(prior.length&&m.better!=='none'&&isBetter(m,nb,pb)&&(!td||isBetter(m,nb,td.v)||!isBetter(m,td.v,pb)))?aid+m.id:null}
    inp.value='';document.querySelectorAll('.xin').forEach(el=>el.value='');
    try{if(vals.length)await addTrials(aid,m.id,U.date,vals);for(const [id,v] of extras)await addTrials(aid,id,U.date,v);render();if(!pending.pbFlash)toast('Saved')}catch(er){writeErr(er)}
    return}
  if(f.id==='addOrg'){const n=document.getElementById('orgName').value.trim();if(!n)return;const id=slug(n);if(S.orgs[id]){toast('That org already exists');return}
    try{S.orgs[id]={id,name:n};await dset('orgs',id,{name:n,createdAt:Date.now()});document.getElementById('orgName').value='';toast('Added '+n);render()}catch(er){writeErr(er)}return}
  if(f.dataset.form==='addTeam'){const n=f.n.value.trim();if(!n)return;const id=slug(f.dataset.org+'-'+n);const d={name:n,orgId:f.dataset.org,season:f.s.value.trim(),createdAt:Date.now()};
    try{S.teams[id]=Object.assign({id},d);await dset('teams',id,d);pending.openTeam=id;f.reset();toast('Added '+n);render()}catch(er){writeErr(er)}return}
  if(f.dataset.form==='addAth'){const lines=f.lines.value.split('\n').map(x=>x.trim()).filter(Boolean);const tid=f.dataset.team;pending.openTeam=tid;let n=0;
    try{for(const ln of lines){const p=ln.split(/[,\t]/).map(x=>x.trim());const nm=p[0].split(/\s+/);const first=nm.slice(0,-1).join(' ')||nm[0];const last=nm.length>1?nm[nm.length-1]:'';
      const id=slug(first+'-'+last)+'-'+Math.random().toString(36).slice(2,5);const d={first,last,teamId:tid,position:(p[1]||'').toUpperCase(),dob:p[2]||'',createdAt:Date.now()};S.athletes[id]=Object.assign({id},d);await dset('athletes',id,d);n++}
      f.reset();toast('Added '+n+' athlete'+(n===1?'':'s'));render()}catch(er){writeErr(er)}return}
  if(f.dataset.form==='metric'){const fd=new FormData(f);const name=String(fd.get('name')||'').trim();if(!name){toast('Give the metric a name');return}
    const id=f.dataset.id||slug(name).replace(/-/g,'_');const cur=S.metrics[id]||{};
    const doc=Object.assign({},cur,{name,unit:String(fd.get('unit')||''),better:String(fd.get('better')),cat:String(fd.get('cat')),dec:+fd.get('dec')||0,order:+fd.get('order')||0,hockey:String(fd.get('hockey')||''),what:String(fd.get('what')||'')});delete doc.id;
    try{S.metrics[id]=Object.assign({id},doc);await dset('metrics',id,doc);if(!f.dataset.id)f.reset();toast('Saved '+name);render()}catch(er){writeErr(er)}return}
});
app.addEventListener('toggle',e=>{const d=e.target;if(d.dataset&&d.dataset.team){if(d.open)pending.openTeam=d.dataset.team;else if(pending.openTeam===d.dataset.team)pending.openTeam=null}},true);

/* ---------- individual athlete card (PNG) ---------- */
function cardPicks(a,R){const saved=(U.cardPick||{})[a.id];return saved?R.ms.filter(x=>saved.includes(x.m.id)):R.ms.slice(0,6)}
function cardPanel(a,R){const picks=cardPicks(a,R).map(x=>x.m.id);
  return `<div class="card"><div class="eyebrow">Athlete card</div><div class="muted" style="font-size:13px">Pick up to 6 tests, then make ${esc(a.first||'this athlete')}'s card. It saves as a picture you can text, AirDrop or print.</div>
   <div class="row" style="gap:6px">${R.ms.map(({m})=>`<button type="button" class="tile sm" style="padding:6px 10px;font-size:12px" data-act="card-pick" data-id="${m.id}" aria-pressed="${picks.includes(m.id)}">${esc(m.name)}</button>`).join('')}</div>
   <div class="row"><button type="button" class="btn red" data-act="make-card" ${picks.length?'':'disabled'}>Make card</button><button type="button" class="btn ghost sm" data-act="export-rc">Full report (.html)</button></div></div>`}
function svgImg(svg,color){return new Promise(res=>{const s=svg.replace(/currentColor/g,color);const im=new Image();im.onload=()=>res(im);im.onerror=()=>res(null);im.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(s.indexOf('xmlns')>0?s:s.replace('<svg','<svg xmlns="http://www.w3.org/2000/svg"'))})}
function rr(x,c,y,w,h,r){x.beginPath();x.moveTo(c+r,y);x.arcTo(c+w,y,c+w,y+h,r);x.arcTo(c+w,y+h,c,y+h,r);x.arcTo(c,y+h,c,y,r);x.arcTo(c,y,c+w,y,r);x.closePath()}
function fitText(x,t,max){while(x.measureText(t).width>max&&t.length>3)t=t.slice(0,-2)+'…';return t}
async function makeCard(a){
  const t=S.teams[a.teamId]||{},o=S.orgs[t.orgId]||{};const D={athlete:a,team:t,org:o,metrics:S.metrics,logs:S.logs};const R=C.reportData(D);
  const picks=cardPicks(a,R).slice(0,6);if(!picks.length){toast('Pick at least one test');return}
  try{await document.fonts.load('80px "Bebas Neue"');await document.fonts.load('600 30px Montserrat');await document.fonts.load('40px "Mr Dafoe"')}catch(e){}
  const W=1080,H=1350,cv=document.createElement('canvas');cv.width=W;cv.height=H;const x=cv.getContext('2d');
  const ON='#12161F',RED='#EB5345',MUT='#9AA1AF',CARD='#1A1F2B',LINE='#2E3545',GOOD='#43C47F';
  x.fillStyle=ON;x.fillRect(0,0,W,H);
  const logo=await svgImg(LOGO_SVG,'#FFFFFF');if(logo)x.drawImage(logo,64,56,190,104);
  x.textBaseline='alphabetic';x.fillStyle=RED;x.font='600 24px Montserrat';x.textAlign='right';x.fillText('PROGRESS REPORT CARD',W-64,92);
  x.fillStyle=MUT;x.font='500 22px Montserrat';x.fillText(C.fmtDateY(today()),W-64,126);x.textAlign='left';
  x.fillStyle='#FFFFFF';x.font='120px "Bebas Neue", Impact, sans-serif';x.fillText(fitText(x,C.fullName(a).toUpperCase(),W-128),64,300);
  x.fillStyle=MUT;x.font='500 26px Montserrat';x.fillText(fitText(x,[o.name,t.name,a.position].filter(Boolean).join('  ·  '),W-128),64,346);
  x.fillStyle=RED;x.fillRect(64,378,120,6);
  const n=picks.length,top=420,bottom=H-150,gap=18,rows=n<=3?n:Math.ceil(n/2),cols=n<=3?1:2;
  const cw=(W-128-(cols-1)*gap)/cols,ch=Math.min(rows<=2?300:250,(bottom-top-(rows-1)*gap)/rows);
  picks.forEach(({m,sm},i)=>{const cx=64+(i%cols)*(cw+gap),cy=top+Math.floor(i/cols)*(ch+gap);
    x.fillStyle=CARD;rr(x,cx,cy,cw,ch,22);x.fill();
    const pad=28;x.fillStyle=MUT;x.font='600 22px Montserrat';x.fillText(fitText(x,(m.name||'').toUpperCase(),cw-pad*2),cx+pad,cy+pad+22);
    const unit=m.agg==='drop'?'%':(m.unit||'');const big=C.fmt(m,sm.latest);
    x.fillStyle='#FFFFFF';x.font=(cols===1?'96px':'84px')+' "Bebas Neue", Impact, sans-serif';const by=cy+pad+22+(cols===1?92:80);x.fillText(big,cx+pad,by);
    const bw=x.measureText(big).width;x.fillStyle=MUT;x.font='500 24px Montserrat';x.fillText(unit,cx+pad+bw+10,by);
    const lines=[];if(sm.n>1)lines.push(['First',C.fmt(m,sm.base)]);lines.push(['Best',C.fmt(m,sm.best)]);
    x.font='500 22px Montserrat';let lx=cx+pad;const ly=cy+ch-pad;lines.forEach(([k,v])=>{x.fillStyle=MUT;x.fillText(k,lx,ly);lx+=x.measureText(k+' ').width;x.fillStyle='#FFFFFF';x.fillText(v,lx,ly);lx+=x.measureText(v).width+26});
    if(sm.pct!=null){const up=sm.pct>0;const txt=(up?'+':'')+sm.pct.toFixed(1)+'%';x.font='600 26px Montserrat';const tw=x.measureText(txt).width+28;
      x.fillStyle=up?GOOD:(sm.pct<0?RED:LINE);rr(x,cx+cw-pad-tw,cy+pad-4,tw,40,20);x.fill();x.fillStyle=ON;x.fillText(txt,cx+cw-pad-tw+14,cy+pad+26)}
    const s=sm.s;if(s.length>1){const sx=cx+cw-pad-(cols===1?300:Math.min(170,cw*0.38)),sw=cx+cw-pad-sx,sy=cy+pad+60,sh=ch-pad*2-110;if(sh>30){
      const vals=s.map(p=>p.v);let lo=Math.min(...vals),hi=Math.max(...vals);if(lo===hi){lo-=1;hi+=1}const inv=m.better==='lower';
      const px=j=>sx+j*(sw/(s.length-1)),py=v=>{const f=(v-lo)/(hi-lo);return sy+(inv?f:1-f)*sh};
      x.strokeStyle=RED;x.lineWidth=5;x.lineJoin='round';x.beginPath();s.forEach((p,j)=>j?x.lineTo(px(j),py(p.v)):x.moveTo(px(j),py(p.v)));x.stroke();
      x.fillStyle=RED;x.beginPath();x.arc(px(s.length-1),py(s[s.length-1].v),8,0,7);x.fill()}}
  });
  x.fillStyle=LINE;x.fillRect(64,H-118,W-128,2);
  x.fillStyle=MUT;x.font='500 22px Montserrat';x.fillText('EMPWR Fitness and Sports Training',64,H-66);
  const pp=await svgImg(PP_SVG,RED);if(pp)x.drawImage(pp,W-64-140,H-108,140,87);
  const blob=await new Promise(r=>cv.toBlob(r,'image/png'));const name=(C.fullName(a).replace(/[^A-Za-z0-9]+/g,'_')||'Athlete')+'_EMPWR_Card.png';
  const file=new File([blob],name,{type:'image/png'});
  if(navigator.canShare&&navigator.canShare({files:[file]})){try{await navigator.share({files:[file],title:C.fullName(a)+' EMPWR card'});return}catch(e){if(e&&e.name==='AbortError')return}}
  const u=URL.createObjectURL(blob);const l=document.createElement('a');l.href=u;l.download=name;document.body.appendChild(l);l.click();l.remove();setTimeout(()=>URL.revokeObjectURL(u),4000);toast('Card saved');
}

/* ---------- Hawkin file import ---------- */
let hkImp=null;
const HK_MAP=[
  {type:/counter|cmj/i,col:/^jump height$/i,metric:'cmj_height',scale:2.54},
  {type:/counter|cmj/i,col:/^mrsi$/i,metric:'cmj_rsimod'},
  {type:/counter|cmj/i,col:/^peak relative propulsive power$/i,metric:'cmj_relpower'},
  {type:/drop/i,col:/^rsi$/i,metric:'dj_rsi'},
  {type:/weigh/i,col:/^weight$/i,metric:'bodyweight'}];
function parseHawkin(text){
  const rows=parseCSV(text);if(rows.length<2)return null;const head=rows[0].map(h=>h.trim());const ix=n=>head.findIndex(h=>h.toLowerCase()===n);
  const out=[];const miss=new Set();
  if(ix('athlete')>=0&&ix('metric')>=0&&ix('value')>=0){
    rows.slice(1).forEach(r=>{const name=r[ix('athlete')],d=parseDate(r[ix('date')]),mid=String(r[ix('metric')]||'').trim(),v=parseFloat(r[ix('value')]);if(!name||!d||!S.metrics[mid]||isNaN(v))return;const a=matchAthlete(name,'');if(!a){miss.add(name.trim());return}out.push({a,d,mid,v})});
  }else{
    const iN=ix('name'),iD=ix('date'),iT=ix('type'),iX=ix('excluded');if(iN<0||iD<0)return null;
    rows.slice(1).forEach(r=>{if(iX>=0&&String(r[iX]||'').trim()&&String(r[iX]).toLowerCase()!=='false')return;const name=r[iN],d=parseDate(r[iD]),ty=iT>=0?r[iT]:'';if(!name||!d)return;const a=matchAthlete(name,'');
      HK_MAP.forEach(mp=>{if(!mp.type.test(ty)||!S.metrics[mp.metric])return;const ci=head.findIndex(h=>mp.col.test(h));if(ci<0)return;let v=parseFloat(r[ci]);if(isNaN(v))return;if(!a){miss.add(String(name).trim());return}
        if(mp.scale)v=Math.round(v*mp.scale*10)/10;else v=Math.round(v*1000)/1000;out.push({a,d,mid:mp.metric,v})})});
  }
  return{out,miss:[...miss]};
}
function hawkinFilePanel(){
  let h=`<div class="section"><h2>Hawkin results</h2><p class="muted" style="max-width:66ch">Drop in a Hawkin export (.csv straight from the Hawkin cloud) or the monthly "for import" file. CMJ jump height, mRSI, relative power, drop jump RSI and weigh-in weight go onto each athlete's report card, marked HK. Bringing in the same file twice does not double anything.</p>
  <div class="row"><input type="file" id="hkFile" accept=".csv,text/csv,text/plain" multiple></div>`;
  if(hkImp){const ok=hkImp.out.length;h+=`<div class="card"><div class="row"><span class="chip good">${ok} Hawkin numbers ready</span>${hkImp.miss.length?`<span class="chip warn">${hkImp.miss.length} names not on roster</span>`:''}</div>
    ${hkImp.miss.length?`<div class="what">Not matched: ${esc(hkImp.miss.slice(0,30).join(', '))}${hkImp.miss.length>30?'…':''}. Add them in Roster with the same spelling, then bring the file in again.</div>`:''}
    <div class="row"><button type="button" class="btn red" data-act="hk-go" ${ok?'':'disabled'}>Add ${ok} Hawkin numbers</button><button type="button" class="btn ghost" data-act="hk-clear">Clear</button></div></div>`}
  return h+`</div>`;
}
async function runHawkinImport(){
  const group={};hkImp.out.forEach(r=>{const k=r.a.id+'__'+r.mid;(group[k]=group[k]||{aid:r.a.id,mid:r.mid,byDate:{}});(group[k].byDate[r.d]=group[k].byDate[r.d]||[]).push(r.v)});
  toast('Adding Hawkin results…');let n=0;const jobs=[];
  for(const k of Object.keys(group)){const g=group[k];const cur=S.logs[k]||{};const hkArr=(cur.hk||[]).map(e=>({d:e.d,t:e.t.slice()}));
    Object.keys(g.byDate).forEach(d=>{const e=hkArr.find(x=>x.d===d);if(e)e.t=g.byDate[d];else hkArr.push({d,t:g.byDate[d]})});hkArr.sort((x,y)=>x.d<y.d?-1:1);
    const a=S.athletes[g.aid];const doc=Object.assign({},cur,{athleteId:g.aid,metricId:g.mid,teamId:cur.teamId||(a?a.teamId:''),hk:hkArr,updatedAt:Date.now()});delete doc.id;S.logs[k]=Object.assign({id:k},doc);jobs.push(dset('logs',k,doc));n++}
  try{await Promise.all(jobs);toast('Hawkin results added for '+n+' athlete records');hkImp=null;render()}catch(er){writeErr(er)}
}

/* ---------- one-time move from the old Netlify hub ---------- */
const OLD_HUB='https://empwr-athlete-tracker.netlify.app';let moveIn=null;
if(/[?&]import=1/.test(location.search)){
  window.addEventListener('message',e=>{if(e.origin!==OLD_HUB||!e.data||e.data.type!=='empwr-export'||!e.data.state)return;moveIn=e.data.state;U.tab='home';render()});
  if(window.opener)try{window.opener.postMessage({type:'empwr-ready'},OLD_HUB)}catch(e){}
}
function moveInBanner(){if(!moveIn)return'';const n=k=>Object.keys(moveIn[k]||{}).length;
  return `<div class="section"><div class="card"><div class="eyebrow">Move from the old hub</div><h2>Bring over ${n('athletes')} athletes and ${n('logs')} result records</h2><p class="muted" style="font-size:13px">Teams, athletes, tests, Hawkin results and rack plans from the Netlify hub. Anything already saved here stays.</p><div class="row"><button type="button" class="btn red" data-act="move-in">Bring it over</button><button type="button" class="btn ghost" data-act="move-skip">Not now</button></div></div></div>`}
async function runMoveIn(){
  const st=moveIn;let n=0;const jobs=[];const strip=['shareToken','accessCode','portalOn','portalAccess','email'];
  for(const col of COLS){const src=st[col]||{};for(const id of Object.keys(src)){if(col==='config'&&id==='claude-import')continue;
    let doc=Object.assign({},src[id]);delete doc.id;strip.forEach(k=>delete doc[k]);
    if(col==='logs'&&S.logs[id])doc=mergeLog(Object.assign({},S.logs[id]),doc);else if(S[col][id]&&col!=='logs')continue;
    S[col][id]=Object.assign({id},doc);jobs.push(dset(col,id,doc));n++}}
  toast('Moving '+n+' records…');render();
  try{await Promise.all(jobs);moveIn=null;toast('Moved '+n+' records into GitHub');history.replaceState(null,'',location.pathname);render()}catch(er){writeErr(er)}
}

/* ---------- boot ---------- */
render();
if(authed)loadState();
setInterval(()=>{if(authed&&document.visibilityState==='visible')loadState()},60000);
document.addEventListener('visibilitychange',()=>{if(authed&&document.visibilityState==='visible')loadState()});
})();
