{
const $=s=>document.querySelector(s);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const pad=n=>String(n).padStart(2,'0');
const ymd=d=>d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate());
const parseYmd=s=>{const[y,m,d]=s.split('-').map(Number);return new Date(y,m-1,d)};
const addDays=(d,n)=>{const x=new Date(d);x.setDate(x.getDate()+n);return x};
const monday=d=>{const x=new Date(d.getFullYear(),d.getMonth(),d.getDate());return addDays(x,-((x.getDay()+6)%7))};
const hm=d=>d.toLocaleTimeString([], {hour:'numeric',minute:'2-digit'});
const uid8=p=>p+Date.now().toString(36)+Math.random().toString(36).slice(2,6);
const TYPES={Class:{c:'#3ba7ff',g:'9'},Study:{c:'#22d3ee',g:'7'},Assignment:{c:'#a5b4fc',g:'6'},Exam:{c:'#c084fc',g:'11'},Personal:{c:'#5eead4',g:'3'}};
const KINDS={Homework:'#818cf8',Quiz:'#38bdf8',Presentation:'#22d3ee',Exam:'#c084fc',Reading:'#5eead4',Project:'#93c5fd'};
const OTHER='#94a3b8',WD=['SU','MO','TU','WE','TH','FR','SA'],WDN=['Sun','Mon','Tue','Wed','Thu','Fri','Sat'],S='Google Calendar';
const STARTER=['2L of water','Make bed','Read 10 pages','Exercise','Review notes','Plan tomorrow'];

let wk=monday(new Date()),mon=new Date(new Date().getFullYear(),new Date().getMonth(),1);
let gev=[],gState='wait',gNote='',local=[],docs=[],todayEv=null;
let destPicked=false,mcp=null,db=null,uid=null,unwatch=null,unwatchT=null,dbState='wait';
const today=()=>ymd(new Date());
const col=t=>(TYPES[t]||{c:OTHER}).c;
const of=t=>docs.filter(d=>d.t===t);
const habits=()=>of('habit').sort((a,b)=>(a.created||0)-(b.created||0));
const tasks=()=>of('task');
const checks=day=>{const c=docs.find(d=>d.t==='check'&&d.date===day);return c&&c.items||{}};

/* reveal on scroll */
if(window.IntersectionObserver&&matchMedia('(prefers-reduced-motion: no-preference)').matches){
 document.documentElement.classList.add('rvjs');
 const els=[...document.querySelectorAll('.hero > *, section.s')];els.forEach(el=>el.classList.add('rv'));
 const io=new IntersectionObserver(es=>es.forEach(e=>{if(e.isIntersecting){e.target.classList.add('in');io.unobserve(e.target)}}),{threshold:.08});
 els.forEach(el=>io.observe(el));setTimeout(()=>els.forEach(el=>el.classList.add('in')),4000);
}
/* rays fade on scroll */
{const bg=document.querySelector('.bgfx');let q=0;const f=()=>{q=0;bg.style.setProperty('--rf',Math.max(.2,1-scrollY/(innerHeight*1.2)).toFixed(3))};addEventListener('scroll',()=>{if(!q){q=1;requestAnimationFrame(f)}},{passive:true});f()}
function renderSig(){
 const hs=habits(),t=today(),hsig=$('#hsig');
 if(dbState==='ok'&&hs.length){
  const c=checks(t),p=Math.round(hs.filter(h=>c['h:'+h.id]).length/hs.length*100);
  let st=0,d=new Date();const any=x=>hs.some(h=>checks(ymd(x))['h:'+h.id]);
  if(!any(d))d=addDays(d,-1);
  while(st<366&&any(d)){st++;d=addDays(d,-1)}
  const C=2*Math.PI*27;
  hsig.innerHTML=`<div class="ring"><svg viewBox="0 0 64 64" aria-hidden="true"><defs><linearGradient id="rgd" x1="0" x2="1"><stop offset="0" stop-color="#0077ff"/><stop offset="1" stop-color="#8fd8ff"/></linearGradient></defs><circle cx="32" cy="32" r="27" fill="none" stroke="rgba(160,180,255,.12)" stroke-width="6"/><circle cx="32" cy="32" r="27" fill="none" stroke="url(#rgd)" stroke-width="6" stroke-linecap="round" stroke-dasharray="${C}" stroke-dashoffset="${C*(1-p/100)}"/></svg><span>${p}%</span></div><div><b>${st} day${st===1?'':'s'}</b><small>Current streak · today ${p}% done</small><span class="best">Best streak: ${bestStreak()} day${bestStreak()===1?'':'s'}</span></div>`;
 }else hsig.innerHTML='';
 const nx=tasks().filter(x=>!x.done&&x.due>=t).sort((a,b)=>a.due.localeCompare(b.due))[0],nsig=$('#nsig');
 if(dbState==='ok'&&nx){
  const end=parseYmd(nx.due);end.setHours(23,59,59);const ms=Math.max(0,end-new Date()),dd=Math.floor(ms/864e5),hh=Math.floor(ms%864e5/36e5),mi=Math.floor(ms%36e5/6e4);
  nsig.innerHTML=`<div class="cd"><div><b>${dd}</b><i>days</i></div><div><b>${pad(hh)}</b><i>hours</i></div><div><b>${pad(mi)}</b><i>min</i></div></div><span class="sep"></span><div class="nt"><small style="margin:0 0 3px">Next deadline</small><strong>${esc(nx.title)}</strong><small>${esc([nx.course,nx.kind].filter(Boolean).join(' · '))}</small></div>`;
 }else nsig.innerHTML='';
}
setInterval(()=>{if(dbState==='ok')renderSig();renderTop()},30000);
/* clock */
function tick(){const n=new Date();$('#hh').textContent=pad(n.getHours()%12||12);$('#mm').textContent=pad(n.getMinutes());$('#ap').textContent=n.getHours()<12?'AM':'PM';$('#tdate').innerHTML=`<b style="color:var(--ink);font-weight:600">${esc(n.toLocaleDateString([], {weekday:'long'}))}</b><br>${esc(n.toLocaleDateString([], {day:'numeric',month:'long'}))}`}
tick();setInterval(tick,15000);

/* Google mapping */
function fromG(e){
 const desc=e.description||'';const m=desc.match(/Type: (Class|Study|Assignment|Exam|Personal)/);
 const allDay=!!(e.start&&e.start.date);
 const start=allDay?parseYmd(e.start.date):new Date(e.start&&e.start.dateTime);
 let end=allDay?parseYmd((e.end&&e.end.date)||e.start.date):new Date((e.end&&e.end.dateTime)||e.start.dateTime);
 if(allDay&&end<=start)end=addDays(start,1);
 return{dl:(desc.match(/Deadline: (\S+)/)||[])[1]||'',id:e.id,title:e.summary||'(No title)',type:m?m[1]:'Calendar',allDay,start,end,loc:e.location||'',src:'g',mine:desc.includes('Student planner'),rec:e.recurringEventId||'',link:typeof e.htmlLink==='string'&&e.htmlLink.startsWith('https://')?e.htmlLink:''};
}
function localOn(it,day){
 if((it.skip||[]).includes(day))return false;
 if(it.date===day)return true;
 return !!(it.repeat&&it.repeat.length&&day>it.date&&(!it.until||day<=it.until)&&it.repeat.includes(parseYmd(day).getDay()));
}
function itemsFor(day){
 const d0=parseYmd(day),d1=addDays(d0,1),out=[],seen=new Set();
 for(const e of [...gev,...(todayEv||[])])if(e.start<d1&&e.end>d0&&!seen.has(e.id)&&!(e.dl&&tasks().some(t=>t.id===e.dl))){seen.add(e.id);out.push(e)}
 for(const it of local)if(localOn(it,day)){const[sh,sm]=it.start.split(':').map(Number),[eh,em]=it.end.split(':').map(Number);out.push({id:it.id,title:it.title,type:it.type,start:new Date(d0.getFullYear(),d0.getMonth(),d0.getDate(),sh,sm),end:new Date(d0.getFullYear(),d0.getMonth(),d0.getDate(),eh,em),loc:it.loc||'',src:'l',mine:true,rec:it.repeat&&it.repeat.length?it.id:''})}
 out.sort((a,b)=>(b.allDay?1:0)-(a.allDay?1:0)||a.start-b.start);
 for(const t of tasks())if(t.due===day)out.push({id:t.id,title:'Due: '+t.title,type:'Assignment',src:'t',task:t});
 return out;
}
const key=it=>it.src==='t'?'t:'+it.id:'e:'+it.id;
const isDone=(it,day)=>it.src==='t'?!!it.task.done:!!checks(day)[key(it)];
const tlab=t=>t==='Calendar'?'Calendar':t;
const itemLi=(it,j,s,cx)=>{const d=isDone(it,s);return `<li class="ck${d?' done':''}${cx?' clash':''}"><input type="checkbox" data-ck="${j}" ${d?'checked':''} aria-label="Done: ${esc(it.title)}"><button data-it="${j}" style="--c:${col(it.type)}">${it.src==='t'?'<span class="tm">Deadline</span>':it.allDay?`<span class="tm">All day · ${esc(tlab(it.type))}</span>`:`<span class="tm">${esc(hm(it.start))} · ${esc(tlab(it.type))}</span>`}<span class="tt">${esc(it.title)}</span>${cx?'<span class="clashtag">Overlaps</span>':''}</button></li>`};

/* render: hero + week */
function clashSet(list){const out=new Set();const tl=list.map((x,i)=>[x,i]).filter(([x])=>x.src!=='t'&&!x.allDay);for(let i=0;i<tl.length;i++)for(let k=i+1;k<tl.length;k++){const A=tl[i][0],B=tl[k][0];if(A.start<B.end&&B.start<A.end){out.add(tl[i][1]);out.add(tl[k][1])}}return out}
const PXH=52;
function renderTop(){
 const n=new Date(),t=today(),tl=itemsFor(t),td=tl.filter(it=>isDone(it,t)).length,h=n.getHours();
 {const th=new Date(n.getFullYear(),n.getMonth(),n.getDate()+3-((n.getDay()+6)%7)),w1=new Date(th.getFullYear(),0,4),wkn=1+Math.round(((th-w1)/864e5-3+((w1.getDay()+6)%7))/7);
  $('#greet').textContent=h<12?'Good morning':h<17?'Good afternoon':'Good evening';
  $('#tdate2').textContent=`${n.toLocaleDateString([], {weekday:'long',day:'numeric',month:'long'})} · Week ${wkn}`}
 $('#today').dataset.d=t;
 const cl=clashSet(tl);
 $('#tall').innerHTML=tl.map((it,j)=>it.src==='t'||it.allDay?`<span class="chip2${isDone(it,t)?' done':''}" style="--c:${col(it.type)}"><input type="checkbox" data-ck="${j}" ${isDone(it,t)?'checked':''} aria-label="Done: ${esc(it.title)}"><button data-it="${j}">${esc(it.title)}</button></span>`:'').join('');
 const timed=tl.map((it,j)=>({it,j})).filter(o=>o.it.src!=='t'&&!o.it.allDay);
 const d0=parseYmd(t);let H0=7,H1=22;
 timed.forEach(({it})=>{H0=Math.min(H0,Math.max(0,Math.floor((it.start-d0)/36e5)));H1=Math.max(H1,Math.min(24,Math.ceil((it.end-d0)/36e5)))});
 let g='';for(let x=H0;x<H1;x++)g+=`<div class="hr2" data-h="${x}" role="button" tabindex="0" aria-label="Add something at ${x%12||12} ${x<12?'AM':'PM'}" title="Add at ${x%12||12}${x<12?'am':'pm'}"><span>${x%12||12} ${x<12?'AM':'PM'}</span></div>`;
 const base=new Date(d0.getFullYear(),d0.getMonth(),d0.getDate(),H0),endT=new Date(d0.getFullYear(),d0.getMonth(),d0.getDate(),H1);
 const lanes=[],pos=[];let grp=[],gEnd=0;
 const flush=()=>{const m=Math.max(1,...grp.map(o=>o.lane+1));grp.forEach(o=>o.n=m);grp=[];lanes.length=0};
 timed.slice().sort((a,b)=>a.it.start-b.it.start).forEach(o=>{if(grp.length&&o.it.start>=gEnd)flush();let l=lanes.findIndex(e=>e<=o.it.start);if(l<0){l=lanes.length;lanes.push(0)}lanes[l]=o.it.end;o.lane=l;pos.push(o);grp.push(o);gEnd=grp.length===1?o.it.end:new Date(Math.max(gEnd,o.it.end))});flush();
 const narrow=$('#tgrid').clientWidth<520;
 g+=pos.map(o=>{const it=o.it,top=Math.max(0,(it.start-base)/36e5*PXH),ht=Math.max(30,(Math.min(it.end,endT)-Math.max(it.start,base))/36e5*PXH-3),w=`(100% - 66px)/${o.n}`,dn=isDone(it,t);
  return `<div class="blk${dn?' done':''}${cl.has(o.j)?' clash':''}" style="--c:${col(it.type)};top:${top+1}px;height:${ht}px;${narrow&&o.n>1?`left:calc(62px + ${o.lane*18}px);width:calc(100% - ${66+(o.n-1)*18}px);z-index:${o.lane+1}`:`left:calc(62px + ${w}*${o.lane});width:calc(${w} - 4px)`}"><input type="checkbox" data-ck="${o.j}" ${dn?'checked':''} aria-label="Done: ${esc(it.title)}"><button data-it="${o.j}"><b>${esc(it.title)}${cl.has(o.j)?'<span class="clashtag">Overlaps</span>':''}</b>${ht>40?`<small>${esc(hm(it.start))} – ${esc(hm(it.end))} · ${esc(tlab(it.type))}${it.loc?' · '+esc(it.loc):''}</small>`:''}</button></div>`}).join('');
 const nowTop=(n-base)/36e5*PXH;if(nowTop>=0&&nowTop<=(H1-H0)*PXH)g+=`<div class="nowl" style="top:${nowTop}px"></div>`;
 const grid=$('#tgrid'),st=grid.scrollTop;grid.innerHTML=g;
 if(!grid._done&&grid.scrollHeight>grid.clientHeight){grid._done=1;grid.scrollTop=Math.max(0,nowTop-PXH*1.2)}else grid.scrollTop=st;
 $('#tprog').textContent=tl.length?`${td} of ${tl.length} done today`:'Nothing scheduled today';
 $('#tbar').style.width=(tl.length?td/tl.length*100:0)+'%';
 const cur=timed.map(o=>o.it).find(it=>it.start<=n&&it.end>n&&!isDone(it,t)),nx=timed.map(o=>o.it).filter(it=>it.start>n&&!isDone(it,t)).sort((a,b)=>a.start-b.start)[0];
 const mins=m=>m<60?`${m} min`:`${Math.floor(m/60)} h${m%60?' '+(m%60)+' min':''}`;
 $('#nextup').innerHTML=cur?`<small>Now</small><b>${esc(cur.title)}</b><span>until ${esc(hm(cur.end))}${cur.loc?' · '+esc(cur.loc):''}</span>`:nx?`<small>Up next · in ${esc(mins(Math.round((nx.start-n)/6e4)))}</small><b>${esc(nx.title)}</b><span>${esc(hm(nx.start))}${nx.loc?' · '+esc(nx.loc):''}</span>`:`<small>Up next</small><b>Nothing else today</b><span>Tap an hour in the timeline to plan something.</span>`;
 let cnt=0;for(let i=0;i<7;i++)cnt+=itemsFor(ymd(addDays(monday(new Date()),i))).filter(x=>x.src!=='t').length;
 $('#s1').textContent=cnt;
 const in7=ymd(addDays(new Date(),7));$('#s2').textContent=tasks().filter(x=>!x.done&&x.due>=t&&x.due<=in7).length;
 const hs=habits(),c=checks(t);$('#s3').textContent=hs.length?Math.round(hs.filter(hb=>c['h:'+hb.id]).length/hs.length*100)+'%':'–';
}
function renderWeek(){
 const t=today();
 {const dw=Math.round((wk-monday(new Date()))/6048e5);$('#wtitle').textContent=dw===0?'This week':dw===1?'Next week':dw===-1?'Last week':'Week of '+wk.toLocaleDateString([], {day:'numeric',month:'short'})}
 $('#range').textContent=wk.toLocaleDateString([], {day:'numeric',month:'long'})+' – '+addDays(wk,6).toLocaleDateString([], {day:'numeric',month:'long',year:'numeric'});
 $('#days').innerHTML=Array.from({length:7},(_,i)=>{
  const d=addDays(wk,i),s=ymd(d),list=itemsFor(s),wn=d.toLocaleDateString([], {weekday:'long'}),cl=clashSet(list);
  return `<div class="col${s===t?' on':''}" data-d="${s}" data-n="${d.getDate()}"><header><span class="dn">${d.getDate()}</span><b>${esc(d.toLocaleDateString([], {weekday:'short'}))}</b><button class="add" data-add="${s}" aria-label="Add to ${esc(wn)}">+</button></header>
   <ul class="list">${list.length?list.map((it,j)=>itemLi(it,j,s,cl.has(j))).join(''):`<li class="empty"><button class="free" data-add="${s}" aria-label="Add to ${esc(wn)}">Free · add</button></li>`}</ul></div>`}).join('');
 const sc=$('#days'),ti=Array.from({length:7},(_,i)=>ymd(addDays(wk,i))).indexOf(t);
 if(ti>2&&sc.scrollWidth>sc.clientWidth&&!sc._done){sc._done=1;sc.scrollLeft=sc.children[ti].offsetLeft-20}
 $('#legend').innerHTML=Object.keys(TYPES).map(k=>`<span><i style="background:${TYPES[k].c}"></i>${k}</span>`).join('')+`<span><i style="background:${OTHER}"></i>Other calendar events</span>`;
}

/* render: habits */
function renderHabits(){
 const hs=habits(),t=today(),days=habitDays(),wide=hview==='30';
 $('#hweek').textContent=days[0].toLocaleDateString([], {day:'numeric',month:'short'})+' – '+days[days.length-1].toLocaleDateString([], {day:'numeric',month:'short'});
 if(dbState!=='ok'){$('#htable').innerHTML=`<p class="note pb">${dbState==='wait'?'Loading your habits…':dbState==='none'?'Sign in to Claude to track habits.':'Couldn’t load your habits. Reopen the page to try again.'}</p>`;drawChart();return}
 if(!hs.length){$('#htable').innerHTML=`<div class="pb"><p class="note">No habits yet. Add your own below, or start with a ready-made set.</p><div class="actions"><button class="btn sm" id="starter" type="button">Add starter habits</button></div></div>`;drawChart();return}
 const cs=days.map(d=>checks(ymd(d)));
 const head=d=>wide?`${d.getDate()}`:`${esc(d.toLocaleDateString([], {weekday:'short'}))}<br>${d.getDate()}`;
 $('#htable').innerHTML=`<table class="ht${wide?' h30':''}"><thead><tr><th style="text-align:left;padding-left:16px">Habit</th>${days.map(d=>`<th class="${ymd(d)===t?'on':''}" title="${esc(d.toLocaleDateString([], {weekday:'long',day:'numeric',month:'long'}))}">${head(d)}</th>`).join('')}</tr></thead><tbody>${hs.map(h=>`<tr><th scope="row">${esc(h.name)}<button type="button" data-hdel="${esc(h.id)}" aria-label="Remove ${esc(h.name)}">×</button></th>${days.map((d,i)=>{const s=ymd(d);return `<td class="${s===t?'on':''}"><input type="checkbox" data-hd="${s}" data-h="${esc(h.id)}" ${cs[i]['h:'+h.id]?'checked':''} aria-label="${esc(h.name)} on ${esc(d.toLocaleDateString([], {weekday:'long',day:'numeric',month:'long'}))}"></td>`}).join('')}</tr>`).join('')}</tbody><tfoot><tr><th>Done</th>${cs.map(c=>{const p=Math.round(hs.filter(h=>c['h:'+h.id]).length/hs.length*100);return `<td class="${p===100?'full':''}">${p}${wide?'':'%'}</td>`}).join('')}</tr></tfoot></table>`;
 if(wide){const sc=$('#htable');sc.scrollLeft=sc.scrollWidth}
 drawChart();
}
function drawChart(){
 const svg=$('#chart'),w=svg.clientWidth,h=210;if(!w)return;
 const hs=habits(),t=today(),pts=[];
 const hd=habitDays(),N=hd.length;$('#htitle').textContent=hview==='30'?'Completion, last 30 days':'Completion this week';
 hd.forEach((d,i)=>{const s=ymd(d);if(s>t||!hs.length)return;const c=checks(s);pts.push({i,p:hs.filter(x=>c['h:'+x.id]).length/hs.length*100})});
 $('#havg').textContent=pts.length?'Average '+Math.round(pts.reduce((a,q)=>a+q.p,0)/pts.length)+'%':'';
 const L=36,R=14,T=24,B=26,X=i=>L+(w-L-R)*i/(N-1),Y=p=>T+(h-T-B)*(1-p/100),mu='style="fill:rgba(255,255,255,.45)"';
 let g=`<defs><linearGradient id="fill" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#0099ff" stop-opacity=".4"/><stop offset="1" stop-color="#0099ff" stop-opacity="0"/></linearGradient><linearGradient id="ln" x1="0" x2="1"><stop offset="0" stop-color="#0077ff"/><stop offset="1" stop-color="#8fd8ff"/></linearGradient><filter id="gl" x="-20%" y="-50%" width="140%" height="200%"><feGaussianBlur stdDeviation="4" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs>`;
 [0,50,100].forEach(p=>g+=`<line x1="${L}" x2="${w-R}" y1="${Y(p)}" y2="${Y(p)}" stroke="rgba(255,255,255,.08)"/><text x="${L-8}" y="${Y(p)+4}" ${mu} font-size="11" text-anchor="end">${p}%</text>`);
 hd.forEach((d,i)=>{if(N>7&&i%5!==4&&i!==0)return;g+=`<text x="${X(i)}" y="${h-6}" ${mu} font-size="11" text-anchor="middle">${N>7?d.getDate()+' '+d.toLocaleDateString([], {month:'short'}):WDN[d.getDay()]}</text>`});
 if(pts.length){
  const line=pts.map(q=>`${X(q.i)},${Y(q.p)}`).join(' ');
  if(pts.length>1)g+=`<polygon points="${X(pts[0].i)},${Y(0)} ${line} ${X(pts[pts.length-1].i)},${Y(0)}" fill="url(#fill)"/>`;
  g+=`<polyline points="${line}" fill="none" stroke="url(#ln)" stroke-width="3" stroke-linejoin="round" stroke-linecap="round" filter="url(#gl)"/>`;
  g+=pts.map(q=>`<circle cx="${X(q.i)}" cy="${Y(q.p)}" r="${N>7?3:4.5}" fill="#fff" stroke="#0099ff" stroke-width="2.5"/>${N>7?'':`<text x="${X(q.i)}" y="${Y(q.p)-10}" fill="#fff" font-size="11.5" font-weight="600" text-anchor="middle">${q.p.toFixed(0)}%</text>`}`).join('');
 }else g+=`<text x="${w/2}" y="${h/2}" ${mu} font-size="13" text-anchor="middle">${hs.length?'Tick a habit to start the chart':'Add habits to see your progress'}</text>`;
 svg.setAttribute('viewBox',`0 0 ${w} ${h}`);svg.innerHTML=g;
}
const cro=new ResizeObserver(drawChart);cro.observe($('#chart'));

/* render: assignments */
function dueLabel(due){const n=Math.round((parseYmd(due)-parseYmd(today()))/864e5);if(n<0)return['Overdue','late'];if(n===0)return['Today','soon'];if(n===1)return['Tomorrow','soon'];if(n<7)return['In '+n+' days',''];return[parseYmd(due).toLocaleDateString([], {day:'numeric',month:'short'}),'']}
function renderUpcoming(){
 const up=tasks().filter(x=>!x.done).sort((a,b)=>a.due.localeCompare(b.due));
 $('#ucount').textContent=up.length?up.length+' open':'';
 if(dbState!=='ok'){$('#upc').innerHTML=`<li class="note">${dbState==='wait'?'Loading…':dbState==='none'?'Sign in to Claude to save assignments.':'Couldn’t load assignments.'}</li>`;return}
 $('#upc').innerHTML=up.length?up.slice(0,10).map(x=>{const[l,c]=dueLabel(x.due);return `<li><input type="checkbox" data-done="${esc(x.id)}" aria-label="Mark ${esc(x.title)} done"><button class="t" data-task="${esc(x.id)}"><b>${esc(x.title)}</b><small>${esc([x.course,x.kind].filter(Boolean).join(' · '))}</small></button><span class="due ${c}">${esc(l)}</span></li>`}).join(''):'<li class="calm"><svg viewBox="0 0 40 40" aria-hidden="true"><defs><linearGradient id="sg2" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#8fd8ff"/><stop offset="1" stop-color="#0080ff"/></linearGradient></defs><path d="M8 28h24" stroke="#3a4a5e" stroke-width="2.5" stroke-linecap="round"/><path d="M12 28a8 8 0 0 1 16 0z" fill="url(#sg2)"/><path d="M20 9v4M10 13l2.8 2.8M30 13l-2.8 2.8" stroke="#8fd8ff" stroke-width="2.5" stroke-linecap="round"/></svg><b>All clear</b>Nothing due. Nice.</li>';
}
function renderCal(){
 $('#mtitle').textContent=mon.toLocaleDateString([], {month:'long',year:'numeric'});
 const start=monday(mon),t=today(),ts=tasks();let h=['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].map(d=>`<div class="dh">${d}</div>`).join('');
 const last=new Date(mon.getFullYear(),mon.getMonth()+1,0);const n=Math.ceil(((last-start)/864e5+1)/7)*7;
 for(let i=0;i<n;i++){const d=addDays(start,i),s=ymd(d),list=ts.filter(x=>x.due===s).sort((a,b)=>(a.created||0)-(b.created||0));
  h+=`<div class="cell${d.getMonth()!==mon.getMonth()?' out':''}${s===t?' tdy':''}${list.length?'':' none'}" data-day="${s}" role="button" tabindex="0" aria-label="Add an assignment due ${esc(d.toLocaleDateString([], {weekday:'long',day:'numeric',month:'long'}))}"><span class="n" data-w="${esc(d.toLocaleDateString([], {weekday:'short',month:'short'}))}">${d.getDate()}</span>${list.map(x=>`<button class="ac${x.done?' done':''}" style="--c:${KINDS[x.kind]||'#5b6b82'}" data-task="${esc(x.id)}" title="${esc(x.title)}">${esc(x.title)}</button>`).join('')}</div>`}
 $('#cal').innerHTML=h;
 $('#clist').innerHTML=[...new Set([...of('course').map(c=>c.name),...ts.map(x=>x.course)].filter(Boolean))].map(c=>`<option value="${esc(c)}">`).join('');
}
function renderCourses(){
 const cs=allCourses();
 $('#clist2').innerHTML=cs.length?cs.map(c=>{const p=c.n?c.d/c.n*100:0,ini=c.name.split(/\s+/).map(w=>w[0]).join('').slice(0,2).toUpperCase();
  return `<button type="button" class="panel co" data-course="${esc(c.name)}" style="--cc:${c.color}"><div class="ic">${esc(ini)}</div><b>${esc(c.name)}</b><small>${c.n?`${c.d} of ${c.n} done · ${p.toFixed(0)}%`:'No assignments yet'}</small><div class="bar2"><i style="width:${p}%"></i></div></button>`}).join(''):`<div class="panel pb" style="grid-column:1/-1"><p class="note">${dbState==='ok'?'Add your first course above, or add an assignment with a course name.':'Courses appear once your data loads.'}</p></div>`;
}
function renderStatus(){
 const p=$('#pill'),msg={wait:'Connecting…',load:'Syncing…',ok:'Calendar synced',stale:'Calendar not responding',off:'Calendar not connected',none:'Calendar unavailable'}[gState]||'Google Calendar';
 p.className='status'+(gState==='ok'?' ok':gState==='off'||gState==='none'||gState==='stale'?' bad':'');p.lastElementChild.textContent=msg;
 $('#notice').innerHTML=gNote?`<p class="notice">${gNote}</p>`:'';
 const can=!!mcp&&gState!=='off'&&gState!=='none';
 $('#destbox').hidden=!can||!db;$('#remrow').hidden=!can||!db;if(!can)$('#f-dest').value='l';else if(!destPicked)$('#f-dest').value='g';
}
function render(){renderStatus();renderTop();renderWeek();renderHabits();renderUpcoming();renderCal();renderCourses();renderSig()}

/* navigation */
function setWeek(d){const w=monday(d);if(+w===+wk)return;wk=w;$('#days')._done=0;render();watchWeek()}
$('#prev').onclick=()=>setWeek(addDays(wk,-7));
$('#next').onclick=()=>setWeek(addDays(wk,7));
$('#tdy').onclick=()=>setWeek(new Date());
$('#mprev').onclick=()=>{mon=new Date(mon.getFullYear(),mon.getMonth()-1,1);renderCal()};
$('#mnext').onclick=()=>{mon=new Date(mon.getFullYear(),mon.getMonth()+1,1);renderCal()};
$('#mtdy').onclick=()=>{const n=new Date();mon=new Date(n.getFullYear(),n.getMonth(),1);renderCal()};

/* checks (one write at a time per day doc) */
const q={};
function setCheck(day,k,v){
 if(!db){flash('Sign in to Claude to save ticks.');render();return}
 q[day]=(q[day]||Promise.resolve()).then(async()=>{const ref=db.doc(`data/users/${uid}/c${day}`);let cur=checks(day);try{const sn=await ref.get();if(sn&&sn.exists)cur={...(sn.data().items||{})}}catch(_){}await ref.set({t:'check',date:day,items:{...cur,[k]:v}})}).catch(()=>{flash('Couldn’t save that tick. Try again.');render()});
 const c=docs.find(d=>d.t==='check'&&d.date===day);if(c)c.items={...c.items,[k]:v};else docs.push({t:'check',date:day,id:'c'+day,items:{[k]:v}});render();
}
let toastT=null,toastUndo=null;
function toast(msg,undo){const el=$('#toast');$('#toastmsg').textContent=msg;$('#undo').hidden=!undo;toastUndo=undo||null;el.hidden=false;clearTimeout(toastT);toastT=setTimeout(()=>{el.hidden=true;toastUndo=null},undo?8000:4500)}
function flash(t){toast(t)}
$('#undo').addEventListener('click',async()=>{const u=toastUndo;toastUndo=null;clearTimeout(toastT);$('#toast').hidden=true;if(u)try{await u();toast('Restored.')}catch(_){toast('Couldn’t undo that.')}});
document.addEventListener('visibilitychange',()=>document.documentElement.classList.toggle('paused',document.hidden));
$('#backup').addEventListener('click',async()=>{
 const txt=JSON.stringify({exported:new Date().toISOString(),assignments:tasks(),habits:habits(),courses:of('course'),ticks:of('check'),plannerEvents:local},null,2);
 try{await navigator.clipboard.writeText(txt);toast('Backup copied. Paste it into a note or file to keep it safe.')}
 catch(_){show(`<h3>Your backup</h3><p class="note">Select all of it and copy it somewhere safe.</p><textarea readonly style="width:100%;height:240px;margin-top:10px;background:var(--raise);color:var(--ink);border:1px solid var(--line);border-radius:10px;padding:10px;font:12px/1.4 monospace">${esc(txt)}</textarea><div class="actions"><button class="btn alt" data-a="close">Close</button></div>`,{})}
});

document.addEventListener('change',e=>{
 const cb=e.target;
 if(cb.dataset.ck!==undefined){const day=cb.closest('[data-d]').dataset.d,it=itemsFor(day)[+cb.dataset.ck];if(!it)return;if(it.src==='t')setTaskDone(it.task,cb.checked);else setCheck(day,key(it),cb.checked)}
 else if(cb.dataset.h)setCheck(cb.dataset.hd,'h:'+cb.dataset.h,cb.checked);
 else if(cb.dataset.done){const t=tasks().find(x=>x.id===cb.dataset.done);if(t)setTaskDone(t,true)}
});
document.addEventListener('click',async e=>{
 const a=e.target.closest('[data-add]');if(a){openAdd(a.dataset.add||today());return}
 const b=e.target.closest('[data-it]');if(b){const day=b.closest('[data-d]').dataset.d;openItem(itemsFor(day)[+b.dataset.it],day);return}
 const tk=e.target.closest('[data-task]');if(tk){const t=tasks().find(x=>x.id===tk.dataset.task);if(t)openTask(t);return}
 const hd=e.target.closest('[data-hdel]');if(hd){const id=hd.dataset.hdel,h=habits().find(x=>x.id===id);if(!h||!db)return;const{id:_i,...snap}=h;db.doc(`data/users/${uid}/${id}`).delete().then(()=>toast(`Removed “${h.name}”.`,()=>db.doc(`data/users/${uid}/${id}`).set(snap))).catch(()=>toast('Couldn’t remove that habit.'));return}
 if(e.target.id==='starter'&&db){e.target.disabled=true;let n=Date.now();for(const name of STARTER){try{await db.doc(`data/users/${uid}/${uid8('h')}`).set({t:'habit',name,created:n++})}catch(_){flash('Couldn’t add the starter habits.');break}}return}
 const hr=e.target.closest('.hr2');if(hr){const x=+hr.dataset.h;openAdd(today(),null);$('#f-st').value=pad(x)+':00';$('#f-en').value=x>=23?'23:59':pad(x+1)+':00';return}
 const c=e.target.closest('.cell');if(c){$('#t-due').value=c.dataset.day;$('#t-title').focus()}
});
$('#hform').addEventListener('submit',async e=>{e.preventDefault();const name=$('#h-name').value.trim();if(!name)return;if(!db){flash('Sign in to Claude to track habits.');return}try{await db.doc(`data/users/${uid}/${uid8('h')}`).set({t:'habit',name,created:Date.now()});$('#h-name').value=''}catch(_){flash('Couldn’t add that habit.')}});

/* assignments */
$('#t-kind').innerHTML=Object.keys(KINDS).map(k=>`<option>${k}</option>`).join('');
$('#t-due').value=ymd(addDays(new Date(),7));
const canCal=()=>!!mcp&&gState!=='off'&&gState!=='none';
const nextDay=d=>ymd(addDays(parseYmd(d),1));
const dlInput=(id,x)=>({summary:`Due: ${x.title}`,startTime:`${x.due}T00:00:00`,endTime:`${nextDay(x.due)}T00:00:00`,allDay:true,description:`Added from Student planner\nType: Assignment\nDeadline: ${id}`+(x.course?`\nCourse: ${x.course}`:'')+(x.kind?`\nKind: ${x.kind}`:''),colorId:'6',overrideReminders:[{method:'popup',minutes:3780},{method:'popup',minutes:900}]});
async function findGid(t){try{const res=await mcp.callTool(S,'list_events',{startTime:`${t.due}T00:00:00`,endTime:`${nextDay(t.due)}T00:00:00`,fullText:t.id,pageSize:5},{cache:false});const p=res&&res.payload;const ev=(p&&Array.isArray(p.events)?p.events:[]).find(e=>(e.description||'').includes('Deadline: '+t.id));return ev?ev.id:''}catch(_){return ''}}
async function addReminder(id,x){const res=await mcp.callTool(S,'create_event',dlInput(id,x));const p=res&&res.payload;let gid=p&&typeof p==='object'?(p.id||(p.event&&p.event.id)||''):'';await refreshG();return gid}
$('#tform').addEventListener('submit',async e=>{
 e.preventDefault();const m=$('#tmsg');m.className='msg';
 if(!db){m.className='msg err';m.textContent='Sign in to Claude to save assignments.';return}
 const title=$('#t-title').value.trim(),course=$('#t-course').value.trim(),kind=$('#t-kind').value,due=$('#t-due').value;if(!title||!due)return;
 const id=uid8('t'),doc={t:'task',title,course,kind,due,done:false,created:Date.now()};
 try{await db.doc(`data/users/${uid}/${id}`).set(doc);$('#t-title').value='';m.textContent='Added.';const d=parseYmd(due);mon=new Date(d.getFullYear(),d.getMonth(),1);renderCal()}
 catch(_){m.className='msg err';m.textContent='Couldn’t save that assignment. Try again.';return}
 if(canCal()&&$('#t-rem').checked){m.textContent='Added. Setting up reminders…';
  try{const gid=await addReminder(id,doc);if(gid)await db.doc(`data/users/${uid}/${id}`).set({...doc,gid,rem:true});m.textContent='Added, with reminders in Google Calendar.'}
  catch(err){m.className='msg err';m.textContent=err&&(err.code==='server_unavailable'||err.code==='upstream_error')?'Added. Google Calendar didn’t answer, so the reminder may or may not exist: check before adding it again.':'Added, but the Google Calendar reminder couldn’t be created.'}}
});
async function setTaskDone(t,done){
 const had=!!(t.rem||t.gid);
 if(done){await saveTask(t,{done:true,gid:'',rem:had});
  if(canCal()&&t.gid){const gid=t.gid!=='pending'?t.gid:await findGid(t);if(gid)try{await mcp.callTool(S,'delete_event',{eventId:gid,notificationLevel:'NONE'});await refreshG()}catch(_){flash('Marked done, but its Google Calendar reminder couldn’t be removed. Delete it there.')}}}
 else{await saveTask(t,{done:false});
  if(canCal()&&had&&!t.gid&&t.due>=today())try{const gid=await addReminder(t.id,t);await saveTask({...t,done:false},{gid:gid||'pending',rem:true})}catch(_){flash('Back on your list, but its reminder couldn’t be re-added.')}}
}
async function saveTask(t,patch){if(!db)return;const{id,...rest}=t;try{const ref=db.doc(`data/users/${uid}/${id}`);let base=rest;try{const sn=await ref.get();if(sn&&sn.exists)base=sn.data()}catch(_){}await ref.set({...base,...patch})}catch(_){flash('Couldn’t update that assignment.');render()}}

/* Google Calendar */
function onErr(err){
 const c=err&&err.code;
 if(c==='needs_reauth'){gState='off';gev=[];todayEv=null;gNote='Your Google Calendar sign-in has lapsed. Reconnect it in claude.ai Settings → Connectors, then reopen this page.'}
 else if(c==='server_not_connected'||c==='selection_required'||c==='server_not_found'){gState='off';gev=[];todayEv=null;gNote='Google Calendar isn’t connected. Add it in claude.ai Settings → Connectors to see your classes here. You can still plan meanwhile.'}
 else if(c==='not_in_manifest'||c==='blocked_by_policy'){gState='off';gev=[];todayEv=null;gNote='Calendar access is off for this page, so new items are saved to this planner only.'}
 else if(c==='approval_required'||c==='consent_required'){gState='off';gev=[];todayEv=null;gNote='This page needs your OK to read Google Calendar. <button class="btn sm blue" id="allow" type="button">Allow calendar access</button>'}
 else if(c==='not_granted'||c==='capability_disabled'||c==='capability_removed'||c==='held_export'){gState='none';gev=[];todayEv=null;gNote=c==='held_export'&&err.message?esc(err.message):'Google Calendar can’t be reached from this view. New items are saved to this planner only.'}
 else{gState='stale';gNote='Google Calendar isn’t responding right now. Showing what was last loaded. <button class="btn sm blue" id="gretry" type="button">Try again</button>'}
 render();
}
const rangeInput=d=>({startTime:ymd(d)+'T00:00:00',endTime:ymd(addDays(d,7))+'T00:00:00',orderBy:'startTime',pageSize:250});
const toEvents=res=>{const p=res&&res.payload;const list=p&&typeof p==='object'&&Array.isArray(p.events)?p.events:[];return list.filter(e=>e&&e.status!=='cancelled'&&e.start).map(fromG)};
function takeEvents(res){gev=toEvents(res);gState='ok';gNote='';render()}
const opts={cache:{staleTime:60000,gcTime:86400000},refetchInterval:300000};
function watchWeek(){
 if(!mcp)return;if(unwatch)unwatch();if(gState!=='none'){gState='load';gNote=''}renderStatus();
 unwatch=mcp.watchTool(S,'list_events',rangeInput(wk),ev=>{if(ev.type==='data')takeEvents(ev.result);else onErr(ev.error)},opts);
 if(unwatchT){unwatchT();unwatchT=null}todayEv=null;
 const cur=monday(new Date());
 if(+cur!==+wk)unwatchT=mcp.watchTool(S,'list_events',rangeInput(cur),ev=>{if(ev.type==='data'){todayEv=toEvents(ev.result);render()}},opts);
}
document.addEventListener('click',e=>{if(e.target.id==='gretry'){e.target.disabled=true;watchWeek()}});
document.addEventListener('click',async e=>{if(e.target.id!=='allow')return;e.target.disabled=true;try{takeEvents(await mcp.callTool(S,'list_events',rangeInput(wk)));watchWeek()}catch(err){onErr(err)}});
async function refreshG(){if(mcp)try{await mcp.invalidate(S,'list_events')}catch(_){}}

/* add dialog */
const adlg=$('#adlg');
$('#types').innerHTML=Object.keys(TYPES).map((t,i)=>`<label><input type="radio" name="type" value="${t}" ${i?'':'checked'}><span>${t}</span></label>`).join('');
$('#wd').innerHTML=[1,2,3,4,5,6,0].map(d=>`<label><input type="checkbox" value="${d}"><span>${WDN[d].slice(0,2)}</span></label>`).join('');
const paintTypes=()=>document.querySelectorAll('#types input').forEach(i=>{i.nextElementSibling.style.background=i.checked?TYPES[i.value].c:''});
$('#types').addEventListener('change',paintTypes);paintTypes();
$('#f-rep').addEventListener('change',e=>{$('#repbox').hidden=!e.target.checked;if(e.target.checked){const d=parseYmd($('#f-date').value||today()).getDay();document.querySelectorAll('#wd input').forEach(i=>{if(+i.value===d)i.checked=true});if(!$('#f-until').value)$('#f-until').value=ymd(addDays(parseYmd($('#f-date').value||today()),7*15))}});
let editing=null;
const hhmm=d=>pad(d.getHours())+':'+pad(d.getMinutes());
function openAdd(day,it){
 editing=it?{it,day}:null;
 $('#ftitle').textContent=it?'Edit':'Add to your schedule';$('#save').textContent=it?'Save changes':'Add to day';
 $('#f-date').value=day||today();
 if(it){$('#f-title').value=it.title;$('#f-loc').value=it.loc||'';$('#f-st').value=hhmm(it.start);$('#f-en').value=hhmm(it.end);const tp=TYPES[it.type]?it.type:'Class';document.querySelectorAll('#types input').forEach(i=>i.checked=i.value===tp);paintTypes()}
 $('#f-rep').closest('label').hidden=!!it;$('#f-rep').checked=false;$('#repbox').hidden=true;
 $('#destbox').style.display=it?'none':'';
 const rec=!!(it&&it.rec);$('#editnote').hidden=true;$('#scopebox').hidden=!rec;$('#f-scope').value='one';$('#f-date').disabled=false;
 $('#fmsg').textContent='';adlg.showModal();$('#f-title').focus()}
adlg.addEventListener('close',()=>{if(editing){editing=null;$('#f-title').value='';$('#f-loc').value='';$('#f-date').disabled=false}})
$('#addbtn').onclick=()=>openAdd(today());
$('#f-dest').addEventListener('change',()=>{destPicked=true});
$('#f-scope').addEventListener('change',e=>{$('#f-date').disabled=e.target.value==='all';if(e.target.value==='all'&&editing)$('#f-date').value=editing.day});
$('#fclose').onclick=()=>adlg.close();
$('#form').addEventListener('submit',async e=>{
 e.preventDefault();const m=$('#fmsg');m.className='msg';
 const title=$('#f-title').value.trim(),type=document.querySelector('#types input:checked').value,loc=$('#f-loc').value.trim();
 let date=$('#f-date').value;const st=$('#f-st').value,en=$('#f-en').value;
 const bad=t=>{m.textContent=t;m.className='msg err'};
 if(!title||!date||!st||!en)return bad('Add a title, day and times.');
 if(en<=st)return bad('End time needs to be after the start time.');
 if(editing){const{it}=editing;$('#save').disabled=true;m.textContent='Saving…';
  try{
   const scope=it.rec?$('#f-scope').value:'one';
   if(it.src==='g'){
    if(scope==='all'){
     const res=await mcp.callTool(S,'get_event',{eventId:it.rec});const pl=res&&res.payload;const ms=pl&&(pl.start||(pl.event&&pl.event.start));const sd=ms&&(ms.date||(ms.dateTime&&ymd(new Date(ms.dateTime))));
     if(!sd)throw{message:'couldn’t read the weekly series.'};
     await mcp.callTool(S,'update_event',{eventId:it.rec,summary:title,startTime:`${sd}T${st}:00`,endTime:`${sd}T${en}:00`,location:loc,colorId:TYPES[type].g,description:`Added from Student planner\nType: ${type}`,notificationLevel:'NONE'});
    }else await mcp.callTool(S,'update_event',{eventId:it.id,summary:title,startTime:`${date}T${st}:00`,endTime:`${date}T${en}:00`,location:loc,colorId:TYPES[type].g,description:`Added from Student planner\nType: ${type}`,notificationLevel:'NONE'});
    await refreshG()}
   else{const src=local.find(x=>x.id===it.id);if(!src)throw{message:'That item no longer exists.'};const{id,...rest}=src;const rec=!!(src.repeat&&src.repeat.length);
    if(rec&&scope==='one'){await db.doc(`data/users/${uid}/lists/events/${it.id}`).set({...rest,skip:[...(rest.skip||[]),editing.day]});await db.doc(`data/users/${uid}/lists/events/${uid8('e')}`).set({title,type,date,start:st,end:en,loc,repeat:[],until:'',created:Date.now()})}
    else await db.doc(`data/users/${uid}/lists/events/${it.id}`).set({...rest,title,type,loc,start:st,end:en,date:rec?src.date:date})}
   adlg.close();setWeek(parseYmd(date));flash(`Updated “${title}”.`);
  }catch(err){bad(err&&(err.code==='server_unavailable'||err.code==='upstream_error')?'Google Calendar didn’t answer. Check the day before trying again.':'Couldn’t save: '+((err&&err.message)||'try again.'))}
  finally{$('#save').disabled=false}
  return}
 const rep=$('#f-rep').checked?[...document.querySelectorAll('#wd input:checked')].map(i=>+i.value):[];
 const until=$('#f-until').value;
 if($('#f-rep').checked&&!rep.length)return bad('Pick at least one weekday to repeat on.');
 if(rep.length){if(!until||until<date)return bad('Choose an end date for the repeat.');let d=parseYmd(date);for(let i=0;i<7&&!rep.includes(d.getDay());i++)d=addDays(d,1);date=ymd(d)}
 const dest=$('#destbox').hidden?'l':$('#f-dest').value;
 $('#save').disabled=true;m.textContent='Saving…';
 try{
  if(dest==='g'){
   const input={summary:title,startTime:`${date}T${st}:00`,endTime:`${date}T${en}:00`,description:`Added from Student planner\nType: ${type}`,colorId:TYPES[type].g};
   if(loc)input.location=loc;
   if(rep.length)input.recurrenceData=[`RRULE:FREQ=WEEKLY;BYDAY=${rep.map(d=>WD[d]).join(',')};UNTIL=${until.replace(/-/g,'')}T235959Z`];
   await mcp.callTool(S,'create_event',input);await refreshG();
  }else{
   if(!db)throw{code:'nodb'};
   await db.doc(`data/users/${uid}/lists/events/${uid8('e')}`).set({title,type,date,start:st,end:en,loc,repeat:rep,until:rep.length?until:'',created:Date.now()});
  }
  $('#f-title').value='';$('#f-loc').value='';$('#f-rep').checked=false;$('#repbox').hidden=true;document.querySelectorAll('#wd input').forEach(i=>i.checked=false);
  adlg.close();setWeek(parseYmd(date));flash(`Added “${title}”${dest==='g'?' to Google Calendar':''}.`);
 }catch(err){
  const c=err&&err.code;
  bad(c==='nodb'?'Sign in to Claude to save to this planner.':c==='approval_required'?'Saving to Google Calendar needs your approval. Open this page on claude.ai and try again.':c==='needs_reauth'?'Reconnect Google Calendar in claude.ai Settings → Connectors, then try again.':c==='server_unavailable'||c==='upstream_error'?'Google Calendar didn’t answer. It may have saved anyway: check the day before trying again.':(err&&err.message)?'Couldn’t save: '+err.message:'Couldn’t save that. Try again.');
  if(c==='server_unavailable'||c==='upstream_error')refreshG();
 }finally{$('#save').disabled=false}
});

/* detail dialogs */
const dlg=$('#dlg');let dAct=null;
function show(html,act){$('#dbody').innerHTML=html;dAct=act;dlg.showModal()}
function confirmBox(title,body,label,fn){show(`<h3>${esc(title)}</h3><p class="note">${esc(body)}</p><div class="actions"><button class="btn red" data-a="go">${esc(label)}</button><button class="btn alt" data-a="close">Cancel</button></div><p class="msg" id="dmsg"></p>`,{go:fn})}
function openItem(it,day){
 if(!it)return;if(it.src==='t'){openTask(it.task);return}
 const time=it.allDay?'All day':`${hm(it.start)} – ${hm(it.end)}`;let acts='';
 if(it.mine&&!it.allDay)acts+=`<button class="btn" data-a="edit">Edit</button>`;
 if(it.mine&&it.rec)acts+=`<button class="btn red" data-a="one">Delete this one</button><button class="btn red" data-a="all">Delete every week</button>`;
 else if(it.mine)acts+=`<button class="btn red" data-a="one">Delete</button>`;
 if(it.link)acts+=`<a class="btn alt" href="${esc(it.link)}" target="_blank" rel="noopener">Open in Google Calendar</a>`;
 const delLocal=async all=>{const src=local.find(x=>x.id===it.id);if(!src)return;const{id,...snap}=src;const ref=db.doc(`data/users/${uid}/lists/events/${it.id}`);
  if(all||!it.rec)await ref.delete();else await ref.set({...snap,skip:[...(snap.skip||[]),day]});
  toast(`Deleted “${it.title}”${it.rec&&!all?' on this day':''}.`,()=>ref.set(snap))};
 const delG=all=>{confirmBox(all?`Delete every “${it.title}”?`:`Delete “${it.title}”${it.rec?' on this day':''}?`,all?'This removes the whole weekly series from your Google Calendar.':'This removes it from your Google Calendar.','Delete',async()=>{await mcp.callTool(S,'delete_event',{eventId:all?it.rec:it.id,notificationLevel:'NONE'});await refreshG();toast('Deleted from Google Calendar.')});return 'keep'};
 show(`<h3>${esc(it.title)}</h3><p><span class="tg" style="--c:${col(it.type)}">${esc(it.type==='Calendar'?'From your calendar':it.type)}</span></p><p>${esc(parseYmd(day).toLocaleDateString([], {weekday:'long',day:'numeric',month:'long'}))} · ${esc(time)}${it.loc?' · '+esc(it.loc):''}</p>${it.src==='l'?'<p class="note">Saved in this planner only.</p>':''}<div class="actions">${acts}<button class="btn alt" data-a="close">Close</button></div><p class="msg" id="dmsg"></p>`,{one:()=>it.src==='g'?delG(false):delLocal(false),all:()=>it.src==='g'?delG(true):delLocal(true),edit:()=>{dlg.close();openAdd(day,it);return 'keep'}});
}
function openTask(t){
 const rem=canCal()&&!t.gid&&!t.done?`<button class="btn alt" data-a="rem">Add reminder</button>`:'';
 show(`<h3>${esc(t.title)}</h3><p>${t.course?esc(t.course)+' · ':''}<span class="tg" style="--c:${KINDS[t.kind]||'#38bdf8'}">${esc(t.kind||'Homework')}</span></p><p>Due ${esc(parseYmd(t.due).toLocaleDateString([], {weekday:'long',day:'numeric',month:'long'}))}${t.gid?' · <span class="note" style="display:inline">reminders on</span>':''}</p><div class="actions"><button class="btn" data-a="tog">${t.done?'Mark to do':'Mark done'}</button><button class="btn alt" data-a="edit">Edit</button>${rem}<button class="btn red" data-a="del">Delete</button><button class="btn alt" data-a="close">Close</button></div><p class="msg" id="dmsg"></p>`,{
  tog:()=>setTaskDone(t,!t.done),
  edit:()=>{editTask(t);return 'keep'},
  rem:async()=>{const gid=await addReminder(t.id,t);await saveTask(t,{gid:gid||'pending',rem:true});flash(`Reminders added for “${t.title}”.`)},
  del:async()=>{const{id,...snap}=t;delete snap.gid;await db.doc(`data/users/${uid}/${t.id}`).delete();let had=false;
   if(canCal()&&t.gid){had=true;const gid=t.gid!=='pending'?t.gid:await findGid(t);if(gid)try{await mcp.callTool(S,'delete_event',{eventId:gid,notificationLevel:'NONE'});await refreshG()}catch(_){toast('Deleted. Its Google Calendar reminder couldn’t be removed; delete it there.');return}}
   toast(`Deleted “${t.title}”.`,async()=>{await db.doc(`data/users/${uid}/${t.id}`).set(snap);if(had&&canCal()&&!t.done){const gid=await addReminder(t.id,t);await db.doc(`data/users/${uid}/${t.id}`).set({...snap,gid:gid||'pending',rem:true})}})}
 });
}
function editTask(t){
 show(`<h3>Edit assignment</h3><label for="e-title">Assignment</label><input type="text" id="e-title" maxlength="120" value="${esc(t.title)}"><div class="row2"><div><label for="e-course">Course</label><input type="text" id="e-course" maxlength="60" list="clist" value="${esc(t.course||'')}"></div><div><label for="e-kind">Type</label><select id="e-kind">${Object.keys(KINDS).map(k=>`<option${k===(t.kind||'Homework')?' selected':''}>${k}</option>`).join('')}</select></div></div><label for="e-due">Due</label><input type="date" id="e-due" value="${esc(t.due)}"><div class="actions"><button class="btn blue" data-a="save">Save changes</button><button class="btn alt" data-a="close">Cancel</button></div><p class="msg" id="dmsg"></p>`,{
  save:async()=>{
   const x={title:$('#e-title').value.trim(),course:$('#e-course').value.trim(),kind:$('#e-kind').value,due:$('#e-due').value};
   if(!x.title||!x.due)throw{message:'add a title and due date.'};
   await saveTask(t,x);
   if(canCal()&&t.gid){const gid=t.gid!=='pending'?t.gid:await findGid(t);
    if(gid)try{await mcp.callTool(S,'update_event',{eventId:gid,...dlInput(t.id,x),notificationLevel:'NONE'});if(gid!==t.gid)await saveTask({...t,...x},{gid});await refreshG()}catch(_){flash('Saved. The Google Calendar reminder couldn’t be updated.')}}
  }});
 setTimeout(()=>$('#e-title').focus(),0);
}
dlg.addEventListener('click',async e=>{
 if(e.target===dlg){dlg.close();return}
 const a=e.target.closest('[data-a]');if(!a)return;const act=a.dataset.a;
 if(act==='close'){dlg.close();return}
 const fn=dAct&&dAct[act];if(!fn)return;a.disabled=true;const m=$('#dmsg');m.className='msg';m.textContent='Working…';
 try{const res=await fn();if(res!=='keep'&&dlg.open&&$('#dmsg')===m)dlg.close()}catch(err){m.className='msg err';m.textContent=err&&err.code==='server_unavailable'?'Google Calendar didn’t answer. Check before trying again.':'Couldn’t do that: '+((err&&err.message)||'try again.');a.disabled=false}
});

/* ===== search ===== */
const sdlg=$('#sdlg');let sT=null,sSeq=0;
function openSearch(){$('#sq').value='';$('#sres').innerHTML='<li class="note">Type to search classes, assignments, habits and courses.</li>';sdlg.showModal();$('#sq').focus()}
$('#sbtn').addEventListener('click',openSearch);
document.addEventListener('keydown',e=>{if(e.key==='/'&&!e.target.closest('input,textarea,select,dialog')){e.preventDefault();openSearch()}});
sdlg.addEventListener('click',e=>{if(e.target===sdlg)sdlg.close()});
function sItem(kind,title,meta,attrs){return `<li><button class="sr" ${attrs}><span class="sk">${esc(kind)}</span><b>${esc(title)}</b><small>${esc(meta)}</small></button></li>`}
function runSearch(){
 const qv=$('#sq').value.trim().toLowerCase(),seq=++sSeq,out=[];
 if(!qv){$('#sres').innerHTML='<li class="note">Type to search classes, assignments, habits and courses.</li>';return}
 const has=s=>String(s||'').toLowerCase().includes(qv);
 tasks().filter(x=>has(x.title)||has(x.course)||has(x.kind)).sort((a,b)=>(a.done-b.done)||Math.abs(parseYmd(a.due)-parseYmd(today()))-Math.abs(parseYmd(b.due)-parseYmd(today()))).slice(0,8).forEach(x=>out.push(sItem('Assignment',x.title,`${x.course?x.course+' · ':''}due ${parseYmd(x.due).toLocaleDateString([], {day:'numeric',month:'short'})}${x.done?' · done':''}`,`data-sk="t" data-id="${esc(x.id)}"`)));
 local.filter(x=>has(x.title)||has(x.loc)).slice(0,6).forEach(x=>out.push(sItem(x.type||'Class',x.title,`${x.repeat&&x.repeat.length?'Weekly · ':''}${x.start}–${x.end}${x.loc?' · '+x.loc:''} · planner only`,`data-sk="w" data-date="${esc(x.date)}"`)));
 habits().filter(h=>has(h.name)).slice(0,5).forEach(h=>out.push(sItem('Habit',h.name,'Daily habit','data-sk="h"')));
 allCourses().filter(c=>has(c.name)).slice(0,5).forEach(c=>out.push(sItem('Course',c.name,`${c.n} assignment${c.n===1?'':'s'}`,`data-sk="c" data-name="${esc(c.name)}"`)));
 $('#sres').innerHTML=(out.join('')||'')+(canCal()&&qv.length>=3?'<li class="note" id="sgcal">Searching Google Calendar…</li>':out.length?'':'<li class="note">No matches.</li>');
 if(canCal()&&qv.length>=3){clearTimeout(sT);sT=setTimeout(async()=>{
  try{const n=new Date(),res=await mcp.callTool(S,'list_events',{fullText:$('#sq').value.trim(),startTime:ymd(addDays(n,-90))+'T00:00:00',endTime:ymd(addDays(n,240))+'T00:00:00',orderBy:'startTime',pageSize:15},{cache:{staleTime:60000,gcTime:600000}});
   if(seq!==sSeq)return;const evs=toEvents(res).filter(e=>!(e.dl&&tasks().some(t=>t.id===e.dl)));const el=$('#sgcal');if(!el)return;
   el.outerHTML=evs.length?evs.map(e=>sItem(e.type==='Calendar'?'Calendar':e.type,e.title,`${e.start.toLocaleDateString([], {weekday:'short',day:'numeric',month:'short'})}${e.allDay?'':' · '+hm(e.start)} · Google Calendar`,`data-sk="w" data-date="${ymd(e.start)}"`)).join(''):(out.length?'':'<li class="note">No matches.</li>')}
  catch(_){const el=$('#sgcal');if(el)el.textContent='Couldn’t search Google Calendar just now.'}},350)}
}
$('#sq').addEventListener('input',runSearch);
$('#sq').addEventListener('keydown',e=>{if(e.key==='Enter'){const b=$('#sres .sr');if(b){e.preventDefault();b.click()}}});
$('#sres').addEventListener('click',e=>{const b=e.target.closest('.sr');if(!b)return;sdlg.close();const k=b.dataset.sk;
 if(k==='t'){const t=tasks().find(x=>x.id===b.dataset.id);if(t)openTask(t)}
 else if(k==='w'){setWeek(parseYmd(b.dataset.date));$('#week').scrollIntoView({behavior:'smooth'});const col=document.querySelector(`.col[data-d="${b.dataset.date}"]`);if(col){col.classList.add('hit');setTimeout(()=>col.classList.remove('hit'),2200)}}
 else if(k==='h')$('#habits').scrollIntoView({behavior:'smooth'});
 else if(k==='c')openCourse(b.dataset.name)});

/* ===== restore from backup ===== */
const okId=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,64}$/.test(x);
const pick=(o,keys)=>{const r={};keys.forEach(k=>{if(o[k]!==undefined)r[k]=o[k]});return r};
$('#restore').addEventListener('click',()=>{
 if(!db){toast('Sign in to Claude to restore a backup.');return}
 show(`<h3>Restore from backup</h3><p class="note">Paste a backup you copied from this planner. Anything missing is added back and habit ticks are merged. Items you already have are left as they are.</p><textarea id="rtxt" style="width:100%;height:200px;margin-top:10px;background:var(--raise);color:var(--ink);border:1px solid var(--line);border-radius:10px;padding:10px;font:12px/1.4 monospace" aria-label="Backup text"></textarea><div class="actions"><button class="btn blue" data-a="go">Restore</button><button class="btn alt" data-a="close">Cancel</button></div><p class="msg" id="dmsg"></p>`,{go:async()=>{
  let b;try{b=JSON.parse($('#rtxt').value)}catch(_){throw{message:'that isn’t a valid backup.'}}
  if(!b||typeof b!=='object'||!Array.isArray(b.assignments||[])||!Array.isArray(b.habits||[]))throw{message:'that isn’t a backup from this planner.'};
  const ops=[],have=new Set(docs.map(d=>d.id)),haveEv=new Set(local.map(x=>x.id));
  (b.assignments||[]).forEach(x=>{if(okId(x.id)&&!have.has(x.id)&&typeof x.title==='string'&&/^\d{4}-\d\d-\d\d$/.test(x.due))ops.push([`data/users/${uid}/${x.id}`,{t:'task',...pick(x,['title','course','kind','due','done','created']),gid:'',rem:false}])});
  (b.habits||[]).forEach(x=>{if(okId(x.id)&&!have.has(x.id)&&typeof x.name==='string')ops.push([`data/users/${uid}/${x.id}`,{t:'habit',...pick(x,['name','created'])}])});
  (b.courses||[]).forEach(x=>{if(okId(x.id)&&!have.has(x.id)&&typeof x.name==='string')ops.push([`data/users/${uid}/${x.id}`,{t:'course',...pick(x,['name','color','created'])}])});
  (b.ticks||[]).forEach(x=>{if(!/^\d{4}-\d\d-\d\d$/.test(x.date)||!x.items||typeof x.items!=='object')return;const cur=checks(x.date),add={};Object.entries(x.items).forEach(([k,v])=>{if(/^[a-z]:[A-Za-z0-9_-]{1,64}$/.test(k)&&v===true&&!cur[k])add[k]=true});if(Object.keys(add).length)ops.push([`data/users/${uid}/c${x.date}`,{t:'check',date:x.date,items:{...cur,...add}}])});
  (b.plannerEvents||[]).forEach(x=>{if(okId(x.id)&&!haveEv.has(x.id)&&typeof x.title==='string'&&/^\d{4}-\d\d-\d\d$/.test(x.date))ops.push([`data/users/${uid}/lists/events/${x.id}`,pick(x,['title','type','date','start','end','loc','repeat','until','skip','created'])])});
  if(!ops.length)throw{message:'everything in that backup is already here.'};
  const m=$('#dmsg');for(let i=0;i<ops.length;i++){m.textContent=`Restoring ${i+1} of ${ops.length}…`;await db.doc(ops[i][0]).set(ops[i][1])}
  toast(`Restored ${ops.length} item${ops.length===1?'':'s'}.`)}});
 setTimeout(()=>$('#rtxt')&&$('#rtxt').focus(),0);
});

/* ===== courses ===== */
const CCOL=['#3ba7ff','#22d3ee','#a5b4fc','#c084fc','#5eead4','#93c5fd','#f9a8d4','#fcd34d'];
const hashCol=c=>CCOL[[...c].reduce((a,ch)=>(a*31+ch.charCodeAt(0))%997,0)%6];
function allCourses(){
 const m={};of('course').forEach(c=>{m[c.name]={name:c.name,color:c.color||hashCol(c.name),doc:c,n:0,d:0}});
 tasks().forEach(x=>{const c=x.course||'General';(m[c]=m[c]||{name:c,color:hashCol(c),doc:null,n:0,d:0}).n++;if(x.done)m[c].d++});
 return Object.values(m).sort((a,b)=>a.name.localeCompare(b.name));
}
const swatches=(name,sel)=>CCOL.map((c,i)=>`<label class="swl"><input type="radio" name="${name}" value="${c}" ${c===sel?'checked':''}><span style="background:${c}" aria-label="Color ${i+1}"></span></label>`).join('');
$('#c-col').innerHTML=swatches('ccol',CCOL[0]);
$('#cform').addEventListener('submit',async e=>{e.preventDefault();const name=$('#c-name').value.trim();if(!name)return;if(!db){toast('Sign in to Claude to save courses.');return}
 if(allCourses().some(c=>c.name.toLowerCase()===name.toLowerCase()&&c.doc)){toast('You already have that course.');return}
 const color=(document.querySelector('input[name=ccol]:checked')||{}).value||CCOL[0];
 try{await db.doc(`data/users/${uid}/${uid8('k')}`).set({t:'course',name,color,created:Date.now()});$('#c-name').value='';toast(`Added “${name}”.`)}catch(_){toast('Couldn’t add that course.')}});
function openCourse(name){
 const c=allCourses().find(x=>x.name===name);if(!c)return;const p=c.n?Math.round(c.d/c.n*100):0;
 show(`<h3>${esc(c.name)}</h3><p class="note">${c.n?`${c.d} of ${c.n} assignments done · ${p}%`:'No assignments yet.'}</p><label for="k-name">Name</label><input type="text" id="k-name" maxlength="60" value="${esc(c.name)}"><label>Color</label><div class="sw">${swatches('kcol',c.color)}</div><div class="actions"><button class="btn blue" data-a="save">Save</button>${c.doc?'<button class="btn red" data-a="del">Remove course</button>':''}<button class="btn alt" data-a="close">Close</button></div><p class="msg" id="dmsg"></p>`,{
  save:async()=>{const nn=$('#k-name').value.trim(),color=(document.querySelector('input[name=kcol]:checked')||{}).value||c.color;if(!nn)throw{message:'add a name.'};
   if(c.doc){const{id,...r}=c.doc;await db.doc(`data/users/${uid}/${id}`).set({...r,name:nn,color})}else await db.doc(`data/users/${uid}/${uid8('k')}`).set({t:'course',name:nn,color,created:Date.now()});
   if(nn!==c.name)for(const t of tasks().filter(x=>(x.course||'General')===c.name))await saveTask(t,{course:nn});
   toast(nn!==c.name?`Renamed to “${nn}”.`:'Saved.')},
  del:async()=>{const{id,...snap}=c.doc;await db.doc(`data/users/${uid}/${id}`).delete();toast(`Removed “${c.name}”. Its assignments are kept.`,()=>db.doc(`data/users/${uid}/${id}`).set(snap))}});
}
$('#clist2').addEventListener('click',e=>{const b=e.target.closest('[data-course]');if(b)openCourse(b.dataset.course)});

/* ===== habit views ===== */
let hview='week';
document.addEventListener('click',e=>{const b=e.target.closest('[data-hv]');if(!b)return;hview=b.dataset.hv;document.querySelectorAll('[data-hv]').forEach(x=>x.setAttribute('aria-pressed',x===b));renderHabits()});
function habitDays(){return hview==='30'?Array.from({length:30},(_,i)=>addDays(parseYmd(today()),i-29)):Array.from({length:7},(_,i)=>addDays(wk,i))}
function bestStreak(){const hs=habits();if(!hs.length)return 0;const ds=of('check').filter(c=>hs.some(h=>c.items&&c.items['h:'+h.id])).map(c=>c.date).sort();let best=0,run=0,prev=null;for(const d of ds){run=prev&&ymd(addDays(parseYmd(prev),1))===d?run+1:1;best=Math.max(best,run);prev=d}return best}

/* ===== keyboard access for clickable cells ===== */
document.addEventListener('keydown',e=>{if((e.key==='Enter'||e.key===' ')&&e.target.matches('.hr2,.cell')){e.preventDefault();e.target.click()}});

/* ===== install as desktop app ===== */
(async()=>{try{const d=await claude.use('desktop');if(!d||!d.install)return;const st=await d.install.state();const b=$('#instbtn');
 if(st==='available'){b.hidden=false;b.textContent='Install app';b.onclick=async()=>{try{await d.install.request()}catch(_){toast('Couldn’t start the install.')}}}
 else if(st==='installed'&&d.install.open){b.hidden=false;b.textContent='Open app';b.onclick=()=>d.install.open()}}catch(_){}})();

/* re-draw the timeline when it crosses the phone width */
const tro=new ResizeObserver(()=>{const nw=$('#tgrid').clientWidth<520;if(nw!==tro.last){tro.last=nw;renderTop()}});tro.observe($('#tgrid'));
/* boot */
render();
setInterval(()=>{const n=new Date();if(n.getHours()===0&&n.getMinutes()===0)render()},60000);
(async()=>{
 try{mcp=await claude.use('mcp')}catch(_){mcp=null}
 if(!mcp){gState='none';gNote='Google Calendar can’t be reached from this view. Open the planner on claude.ai with the Google Calendar connector added.';render();return}
 watchWeek();
})();
(async()=>{
 const timer=setTimeout(()=>{if(dbState==='wait'){dbState='err';render()}},10000);
 try{
  db=await claude.use('db');const user=db&&await claude.use('user');uid=user&&await user.id();
  if(!db||!uid){db=null;dbState='none';clearTimeout(timer);render();return}
  db.collection(`data/users/${uid}`).onSnapshot(s=>{clearTimeout(timer);dbState='ok';docs=s.docs.map(d=>({...d.data(),id:d.id}));render()},()=>{clearTimeout(timer);dbState='err';render()});
  db.collection(`data/users/${uid}/lists/events`).onSnapshot(s=>{local=s.docs.map(d=>({...d.data(),id:d.id}));render()},()=>{});
 }catch(_){clearTimeout(timer);db=null;dbState='none';render()}
})();
}
