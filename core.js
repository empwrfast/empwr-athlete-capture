/* EMPWR Athlete Tracker: shared helpers for the coach app and athlete report pages */
(function(){
"use strict";
const C={};
C.esc=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
C.norm=s=>String(s||'').normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().replace(/[^a-z ]/g,' ').replace(/\s+/g,' ').trim();
C.slug=s=>String(s).normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,60)||'x';
C.fullName=a=>a?((a.first||'')+' '+(a.last||'')).trim():'';
C.today=()=>{const d=new Date();return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')};
C.fmt=(m,v)=>v==null||isNaN(v)?'-':Number(v).toFixed(m&&m.dec!=null?m.dec:2);
C.fmtDate=d=>{if(!d)return'';const [y,mo,da]=d.split('-').map(Number);return new Date(y,mo-1,da).toLocaleDateString('en-CA',{month:'short',day:'numeric'})};
C.fmtDateY=d=>{if(!d)return'';const [y,mo,da]=d.split('-').map(Number);return new Date(y,mo-1,da).toLocaleDateString('en-CA',{month:'short',day:'numeric',year:'numeric'})};
C.dropOf=arr=>{const b=Math.min(...arr),sum=arr.reduce((x,y)=>x+y,0);return b>0?Math.round((sum/(b*arr.length)-1)*1000)/10:0};
C.bestOf=(m,arr)=>{if(!arr||!arr.length)return null;if(m.agg==='drop')return C.dropOf(arr);if(m.agg==='avg')return Math.round(arr.reduce((x,y)=>x+y,0)/arr.length*1000)/1000;if(m.better==='lower')return Math.min(...arr);if(m.better==='higher')return Math.max(...arr);return arr[arr.length-1]};
C.isBetter=(m,a,b)=>{if(b==null)return true;return m.better==='lower'?a<b:m.better==='higher'?a>b:false};

/* A log doc holds coach-entered reps in `entries` and Hawkin-synced reps in `hk`. Both are [{d:'YYYY-MM-DD', t:[numbers]}]. */
C.mergedEntries=L=>{const by={};
  (L&&Array.isArray(L.entries)?L.entries:[]).forEach(e=>{if(!e||!e.t)return;const x=by[e.d]=by[e.d]||{d:e.d,t:[],man:[],hk:[]};x.t.push(...e.t);x.man.push(...e.t)});
  (L&&Array.isArray(L.hk)?L.hk:[]).forEach(e=>{if(!e||!e.t)return;const x=by[e.d]=by[e.d]||{d:e.d,t:[],man:[],hk:[]};x.t.push(...e.t);x.hk.push(...e.t)});
  return Object.values(by).filter(x=>x.t.length).sort((a,b)=>a.d<b.d?-1:a.d>b.d?1:0)};
C.series=(logs,metrics,aid,mid)=>{const L=logs[aid+'__'+mid],m=metrics[mid];if(!L||!m)return[];return C.mergedEntries(L).map(e=>({d:e.d,v:C.bestOf(m,e.t),t:e.t,man:e.man,hk:e.hk}))};
C.summary=(logs,metrics,aid,mid)=>{const m=metrics[mid],s=C.series(logs,metrics,aid,mid);if(!s.length)return null;const base=s[0].v,latest=s[s.length-1].v;let best=s[0].v;s.forEach(p=>{if(C.isBetter(m,p.v,best))best=p.v});
  const pct=(s.length>1&&base)?((m.better==='lower'?base-latest:latest-base)/Math.abs(base)*100):null;return{s,base,latest,best,pct:m.better==='none'?null:pct,n:s.length}};

C.lineChart=(m,s,opts)=>{
  opts=opts||{};const esc=C.esc,fmt=C.fmt;const W=opts.w||320,H=opts.h||118,pl=34,pr=12,pt=12,pb=20;
  if(!s.length)return'';
  const t0=+new Date(s[0].d),t1=+new Date(s[s.length-1].d),span=Math.max(1,t1-t0);
  const vals=s.map(p=>p.v);let lo=Math.min(...vals),hi=Math.max(...vals);
  if(lo===hi){const pad=Math.abs(lo)*0.05||1;lo-=pad;hi+=pad}else{const pad=(hi-lo)*0.18;lo-=pad;hi+=pad}
  const inv=m.better==='lower';
  const x=d=>s.length===1?pl+(W-pl-pr)/2:pl+((+new Date(d))-t0)/span*(W-pl-pr);
  const y=v=>{const f=(v-lo)/(hi-lo);return pt+(inv?f:1-f)*(H-pt-pb)};
  const col=opts.color||'var(--accent)',line=opts.line||'var(--line)',muted=opts.muted||'var(--muted)',bg=opts.bg||'var(--bg)';
  let g='';
  [lo+(hi-lo)*0.15,(lo+hi)/2,hi-(hi-lo)*0.15].forEach(v=>{g+=`<line x1="${pl}" x2="${W-pr}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}" stroke="${line}" stroke-width="1"/><text x="${pl-5}" y="${(y(v)+3).toFixed(1)}" text-anchor="end">${fmt(m,v)}</text>`});
  g+=`<line x1="${pl}" x2="${W-pr}" y1="${y(s[0].v).toFixed(1)}" y2="${y(s[0].v).toFixed(1)}" stroke="${muted}" stroke-dasharray="3 3" stroke-width="1"/>`;
  if(s.length>1){const pts=s.map(p=>x(p.d).toFixed(1)+','+y(p.v).toFixed(1)).join(' ');
    g+=`<polygon points="${x(s[0].d).toFixed(1)},${H-pb} ${pts} ${x(s[s.length-1].d).toFixed(1)},${H-pb}" fill="${col}" opacity=".10"/><polyline points="${pts}" fill="none" stroke="${col}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>`}
  s.forEach((p,i)=>{const last=i===s.length-1,cx=x(p.d).toFixed(1),cy=y(p.v).toFixed(1);
    g+=`<g><title>${esc(C.fmtDateY(p.d))}: ${fmt(m,p.v)} ${esc(m.unit)} (best of ${p.t.length})</title><circle cx="${cx}" cy="${cy}" r="12" fill="transparent"/><circle cx="${cx}" cy="${cy}" r="${last?5:3.5}" fill="${last?col:bg}" stroke="${col}" stroke-width="2"/></g>`});
  g+=`<text x="${pl}" y="${H-5}">${esc(C.fmtDate(s[0].d))}</text>`;
  if(s.length>1)g+=`<text x="${W-pr}" y="${H-5}" text-anchor="end">${esc(C.fmtDate(s[s.length-1].d))}</text>`;
  g+=`<text x="${W-pr}" y="${pt-2}" text-anchor="end">${inv?'faster ↑':m.better==='higher'?'better ↑':''}</text>`;
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(m.name)} over time">${g}</svg>`;
};
C.deltaChip=(m,sm)=>{const fmt=C.fmt,esc=C.esc;if(sm.pct==null)return sm.n>1?`<span class="chip">${fmt(m,sm.latest-sm.base)} ${esc(m.unit)}</span>`:'<span class="chip">Baseline set</span>';
  if(Math.abs(sm.pct)<0.05)return'<span class="chip">No change</span>';
  return sm.pct>0?`<span class="chip good">▲ ${sm.pct.toFixed(1)}% better</span>`:`<span class="chip warn">▼ ${Math.abs(sm.pct).toFixed(1)}%</span>`};
/* opts.table: html for a results table (coach view only) */
C.metricCard=(m,sm,opts)=>{opts=opts||{};const esc=C.esc,fmt=C.fmt;
  return `<article class="card"><div class="metric-head"><div><div class="eyebrow">${esc(m.cat||'')}</div><h3>${esc(m.name)}</h3></div>${C.deltaChip(m,sm)}</div>
   ${m.hockey?`<div class="hockey"><b>On the ice:</b> ${esc(m.hockey)}</div>`:''}
   ${C.lineChart(m,sm.s,opts.chart)}
   ${(()=>{const d=m.agg==='drop',pc=d?'%':'',lp=sm.s[sm.s.length-1],av=t=>t.reduce((x,y)=>x+y,0)/t.length;
     return `<div class="kv"><div><div class="l">${d?'First drop-off':'Baseline'}</div><div class="v">${fmt(m,sm.base)}${pc}</div></div><div><div class="l">${d?'Latest drop-off':'Latest'}</div><div class="v">${fmt(m,sm.latest)}${pc}</div></div><div><div class="l">${d?'Best drop-off':'Best'}</div><div class="v">${fmt(m,sm.best)}${pc}</div></div></div>`
      +(d?`<div class="kv"><div><div class="l">Best sprint (latest)</div><div class="v">${Math.min(...lp.t).toFixed(2)} s</div></div><div><div class="l">Average (latest)</div><div class="v">${av(lp.t).toFixed(2)} s</div></div><div><div class="l">Fastest ever</div><div class="v">${Math.min(...[].concat(...sm.s.map(p=>p.t))).toFixed(2)} s</div></div></div>`:'')})()}
   ${m.what?`<div class="what">${esc(m.what)} (${esc(m.unit)})</div>`:''}${opts.table||''}</article>`};
/* The athlete-facing report body. D = {athlete, team, org, metrics:{}, logs:{}} */
C.reportData=D=>{const a=D.athlete;const ms=Object.values(D.metrics).sort((x,y)=>(x.order||0)-(y.order||0)).map(m=>({m,sm:C.summary(D.logs,D.metrics,a.id,m.id)})).filter(x=>x.sm);
  const imp=ms.filter(x=>x.sm.pct!=null).sort((x,y)=>y.sm.pct-x.sm.pct);const most=imp.length&&imp[0].sm.pct>0?imp[0]:null;
  const dates=new Set();ms.forEach(x=>x.sm.s.forEach(p=>dates.add(p.d)));return{ms,imp,most,improved:imp.filter(x=>x.sm.pct>0),days:dates.size}};
C.reportHero=(D,R)=>{const esc=C.esc,fmt=C.fmt,a=D.athlete;
  let h=`<div class="hero"><div><div class="script">Progress Report</div><h1>${esc(C.fullName(a))}</h1><div class="meta">${esc([D.org&&D.org.name,D.team&&D.team.name,a.position].filter(Boolean).join(' · '))}</div></div>
    <div class="meta" style="text-align:right">${R.days} testing day${R.days===1?'':'s'}<br>${R.improved.length} of ${R.imp.length} metrics improved</div></div>`;
  if(R.most)h+=`<div class="mi"><div><div class="eyebrow">Most improved</div><div class="big">+${R.most.sm.pct.toFixed(1)}%</div></div><div style="flex:1;min-width:200px"><h3>${esc(R.most.m.name)}</h3><div class="hockey">${esc(R.most.m.hockey||'')}</div><div class="what">${fmt(R.most.m,R.most.sm.base)} → ${fmt(R.most.m,R.most.sm.latest)} ${esc(R.most.m.unit)}</div></div></div>`;
  return h};
C.shareCard=(D,R,logo)=>{const esc=C.esc;const top=R.improved.slice(0,3);if(!top.length)return'';
  return `<div class="share"><span class="sl">${logo}</span><div class="eyebrow" style="color:#9AA1AF">Share your hard work with your friends</div><h3>${esc(D.athlete.first||C.fullName(D.athlete))} got better</h3>${top.map(x=>`<div class="srow"><span>${esc(x.m.name)}</span><b>+${x.sm.pct.toFixed(1)}%</b></div>`).join('')}<div class="script" style="font-size:28px;color:#EB5345">Pitter Patter Make It Matter</div></div>`};
window.EC=C;
})();
