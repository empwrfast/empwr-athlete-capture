/* EMPWR Athlete Tracker, GitHub edition.
   Gives the tracker the same database calls it used on claude.ai (window.claude.use('db')),
   but reads and writes the private repo empwrfast/empwr-athlete-data with the coach's GitHub key.
   The key is pasted once per device and kept in this browser (localStorage "ec.gh"). */
(function(){
"use strict";
window.__GH=true;
const GH={owner:'empwrfast',repo:'empwr-athlete-data',branch:'main'};
const COLS=['orgs','teams','athletes','metrics','logs','plans','sheets','media','config'];
const lsGet=(k,d)=>{try{const v=localStorage.getItem(k);return v==null?d:JSON.parse(v)}catch(e){return d}};
const lsSet=(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v))}catch(e){}};
const ghTok=()=>lsGet('ec.gh','');
const ghPath=(col,id)=>'data/'+col+'/'+encodeURIComponent(id)+'.json';
let ghHead=null;const ghKnown=new Set();
const store={};COLS.forEach(c=>store[c]={});
const subs={};let ready=false,readyRes,readyP=new Promise(r=>readyRes=r);

async function gql(query,variables){
  const r=await fetch('https://api.github.com/graphql',{method:'POST',headers:{authorization:'bearer '+ghTok(),'content-type':'application/json'},body:JSON.stringify({query,variables})});
  if(r.status===401)throw{code:'auth'};
  const j=await r.json().catch(()=>({}));
  if(!r.ok)throw{code:'http',status:r.status,msg:JSON.stringify(j)};
  if(j.errors&&j.errors.length)throw{code:'gql',msg:j.errors.map(e=>e.message).join('; '),data:j.data};
  return j.data;
}
async function ghRaw(path){
  const r=await fetch(`https://api.github.com/repos/${GH.owner}/${GH.repo}/contents/${path}?ref=${GH.branch}`,{headers:{authorization:'bearer '+ghTok(),accept:'application/vnd.github.raw+json'},cache:'no-store'});
  if(r.status===401)throw{code:'auth'};if(r.status===404)return null;if(!r.ok)throw{code:'http',status:r.status};return r.text();
}
async function ghHeadOid(){const d=await gql(`query($o:String!,$n:String!,$q:String!){repository(owner:$o,name:$n){ref(qualifiedName:$q){target{oid}}}}`,{o:GH.owner,n:GH.repo,q:'refs/heads/'+GH.branch});
  if(!d.repository)throw{code:'noaccess'};return d.repository.ref.target.oid}
async function ghLoadAll(){
  const all=COLS.concat(['_import']);
  const q=`query($o:String!,$n:String!,$q:String!){repository(owner:$o,name:$n){ref(qualifiedName:$q){target{oid}} ${all.map(c=>`${c}:object(expression:"${GH.branch}:data/${c}"){...T}`).join(' ')}}} fragment T on Tree{entries{name object{...on Blob{text isTruncated}}}}`;
  const d=await gql(q,{o:GH.owner,n:GH.repo,q:'refs/heads/'+GH.branch});
  if(!d.repository)throw{code:'noaccess'};
  ghHead=d.repository.ref?d.repository.ref.target.oid:null;
  const out={};ghKnown.clear();
  for(const c of all){out[c]={};const tr=d.repository[c];if(!tr)continue;
    for(const e of tr.entries){if(!/\.json$/.test(e.name)||!e.object)continue;const id=decodeURIComponent(e.name.slice(0,-5));const path='data/'+c+'/'+e.name;ghKnown.add(path);
      let text=e.object.text;if(e.object.isTruncated||text==null)text=await ghRaw(path);
      try{out[c][id]=JSON.parse(text)}catch(er){console.warn('Bad file',path)}}}
  return out;
}
function b64(s){const u=new TextEncoder().encode(s);let b='';for(let i=0;i<u.length;i+=0x8000)b+=String.fromCharCode.apply(null,u.subarray(i,i+0x8000));return btoa(b)}
function mergeLog(local,remote){
  const out=JSON.parse(JSON.stringify(local||{}));out.entries=out.entries||[];
  ((remote&&remote.entries)||[]).forEach(re=>{if(!re||!re.t)return;const le=out.entries.find(x=>x.d===re.d);if(!le){out.entries.push({d:re.d,t:re.t.slice()});return}
    const cnt={};le.t.forEach(v=>cnt[v]=(cnt[v]||0)+1);re.t.forEach(v=>{if(cnt[v])cnt[v]--;else le.t.push(v)})});
  out.entries.sort((x,y)=>x.d<y.d?-1:1);if(!out.hk&&remote&&remote.hk)out.hk=remote.hk;
  ['athleteId','metricId','teamId'].forEach(k=>{if(!out[k]&&remote&&remote[k])out[k]=remote[k]});return out;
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
        if(doc&&p.startsWith('data/logs/')){try{const merged=mergeLog(doc,JSON.parse(txt));ch.set(p,merged);const id=decodeURIComponent(p.slice(10,-5));store.logs[id]=merged;emit('logs')}catch(er){}}}}
  }
  throw last||{code:'http'};
}

function snap(c){return{docs:Object.entries(store[c]||{}).map(([id,d])=>({id,exists:true,data:()=>{const x=Object.assign({},d);delete x.id;return x}}))}}
function emit(c){(subs[c]||[]).forEach(f=>{try{f(snap(c))}catch(e){console.warn(e)}})}
const db={
  collection:c=>({onSnapshot:(f,err)=>{(subs[c]=subs[c]||[]).push(f);if(ready)setTimeout(()=>f(snap(c)),0);return()=>{subs[c]=(subs[c]||[]).filter(x=>x!==f)}}}),
  doc:p=>{const [c,id]=p.split('/');return{
    set:async d=>{store[c]=store[c]||{};const x=Object.assign({},d);delete x.id;store[c][id]=x;emit(c);try{await ghQueue(ghPath(c,id),x)}catch(e){if(e&&e.code==='auth'){logout('Your GitHub key stopped working. Paste it again.')}throw e}},
    delete:async()=>{if(store[c])delete store[c][id];emit(c);await ghQueue(ghPath(c,id),null)}}}
};

/* One-time merge: data/_import/*.json is {collection:{id:doc}} (exported from the claude.ai tracker). */
async function runImports(imports){
  const files=Object.keys(imports||{});if(!files.length)return;
  const ch=new Map();
  for(const f of files){const pack=imports[f]||{};
    for(const c of COLS){const src=pack[c];if(!src)continue;store[c]=store[c]||{};
      for(const [id,doc] of Object.entries(src)){const cur=store[c][id];let next;
        if(c==='logs'){let d2=doc;if(cur&&Array.isArray(cur.hk)){d2=JSON.parse(JSON.stringify(doc));(d2.entries||[]).forEach(e=>{const h=cur.hk.find(x=>x.d===e.d);if(!h)return;const cnt={};h.t.forEach(v=>cnt[v]=(cnt[v]||0)+1);e.t=e.t.filter(v=>{if(cnt[v]){cnt[v]--;return false}return true})});d2.entries=(d2.entries||[]).filter(e=>e.t.length)}next=cur?mergeLog(cur,d2):d2}
        else if(c==='athletes'&&cur){next=Object.assign({},doc,cur);const t=new Set([].concat(cur.teamIds||[],doc.teamIds||[],cur.teamId?[cur.teamId]:[],doc.teamId?[doc.teamId]:[]));next.teamIds=[...t]}
        else if(cur&&(c==='sheets'||c==='media'))continue;
        else next=cur?Object.assign({},cur,doc):doc;
        if(JSON.stringify(next)!==JSON.stringify(cur)){store[c][id]=next;ch.set(ghPath(c,id),next)}}}
    ch.set('data/_import/'+f+'.json',null)}
  if(ch.size){for(const [p,d] of ch)ghQueue(p,d);COLS.forEach(emit)}
}

async function load(first){
  const d=await ghLoadAll();
  if(!first&&(wRunning||wq.size))return;
  COLS.forEach(c=>{store[c]=d[c]||{}});
  if(first){await runImports(d._import)}
  ready=true;COLS.forEach(emit);readyRes();
}

/* ---- sign-in (paste the key once per device) ---- */
function gate(msg){
  let g=document.getElementById('ghGate');
  if(!g){g=document.createElement('div');g.id='ghGate';document.body.appendChild(g)}
  g.innerHTML=`<div style="position:fixed;inset:0;z-index:100;background:#12161F;color:#fff;display:grid;place-items:center;padding:24px;font-family:Montserrat,system-ui,sans-serif">
   <form id="ghForm" style="width:100%;max-width:420px;display:flex;flex-direction:column;gap:12px">
    <div style="font-family:'Bebas Neue',Impact,sans-serif;font-size:40px;letter-spacing:.04em;line-height:1">Athlete Tracker</div>
    <div style="opacity:.8;font-size:14px">Paste the EMPWR GitHub key once on this device. It stays saved here after that.</div>
    ${msg?`<div style="color:#EF6A5D;font-size:14px">${msg}</div>`:''}
    <input id="ghKey" type="password" autocomplete="current-password" placeholder="GitHub key" style="font-size:16px;padding:12px 14px;border-radius:10px;border:1px solid #2E3545;background:#1A1F2B;color:#fff">
    <button style="background:#EB5345;color:#fff;border:0;border-radius:999px;padding:14px 18px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;font-size:14px">Open the tracker</button>
   </form></div>`;
  g.querySelector('#ghForm').onsubmit=async e=>{e.preventDefault();const k=g.querySelector('#ghKey').value.trim();if(!k)return;lsSet('ec.gh',k);await start()};
}
function logout(msg){lsSet('ec.gh','');ready=false;gate(msg)}
async function start(){
  if(!ghTok()){gate('');return}
  try{await load(true);const g=document.getElementById('ghGate');if(g)g.remove();
    setInterval(()=>{if(!document.hidden&&!wRunning&&!wq.size)load(false).catch(()=>{})},60000);
    document.addEventListener('visibilitychange',()=>{if(!document.hidden&&!wRunning&&!wq.size)load(false).catch(()=>{})});
  }catch(e){if(e&&(e.code==='auth'||e.code==='noaccess'))logout(e.code==='noaccess'?'That key can\'t open the EMPWR data. It needs access to empwr-athlete-data.':'That key didn\'t work. Try again.');else gate('Could not reach GitHub. Check the connection and try again.')}
}

const downloads={save:async({filename,data})=>{const blob=data instanceof Blob?data:new Blob([data],{type:/\.csv$/i.test(filename)?'text/csv':/\.html?$/i.test(filename)?'text/html':'application/octet-stream'});
  const u=URL.createObjectURL(blob),a=document.createElement('a');a.href=u;a.download=filename;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),4000)}};
window.claude={use:async k=>{
  if(k==='db'){await readyP;return db}
  if(k==='user')return{can:async()=>true};
  if(k==='downloads')return downloads;
  throw{code:'unavailable'};
}};
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start);else start();
})();
