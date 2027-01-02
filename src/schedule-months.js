"use strict";
/*
 * The scheme by months inside the work schedule (the engineer, 02.01.2027: «вот такое отображение хочу в графике, чтобы
 * показывало прям на схеме» → «я хотел это встроить в график сам, а не отдельно показывать», «в html, в pdf», «в эксель
 * если можно», «и в выгруженном отчёте тоже»). The exports of the schedule (src/schedule-export-html.js, schedule-excel.js)
 * and the report of the object (src/object-report-design.js) take the pictures from build(): one picture of the 3D scheme a
 * month (monthShots in scheme-three-view.js) with its tonnage. The schedule row has one start and one end for a whole work
 * type, so the parts of the building are given in the dialog «Участки»: the work type, the axes, the kind of steel, the dates
 * (not given — proposed by the axes and the terms of the rows). Rules:
 *  - the tonnage of a work type is the plan of its row of the schedule, shared among its members by the marks register;
 *  - a mounted member stands in the month it was mounted (daily reports), the rest — by the plan, from today on;
 *  - a part whose term has passed: what is not mounted goes to the current month;
 *  - a member in no part is not coloured, its tonnage is named apart — never hidden.
 * The parts are kept in the object: object-meta «schedule_stages»; the pictures — on this computer (IndexedDB) till the
 * scheme, the parts or the months change. Loaded with the exports (index.html, data-lazy="export").
 */
(()=>{
 const DAY=86400000,META="schedule_stages",EDGE=600,SHOT_W=1400,SHOT_H=808;
 const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
 const arr=v=>Array.isArray(v)?v:[],num=v=>{const n=Number(String(v??"").replace(/\s/g,"").replace(",","."));return Number.isFinite(n)?n:0};
 const MONTHS=["Январь","Февраль","Март","Апрель","Май","Июнь","Июль","Август","Сентябрь","Октябрь","Ноябрь","Декабрь"];
 const KINDS=[["","Всё"],["frame","Каркас"],["fahwerk","Фахверк"],["outer","Лестницы, площадки, ограждения"],["panel","Панели, фасонки, окна, ворота"]];
 const ms=v=>{const t=Date.parse(String(v||"").slice(0,10)+"T00:00:00Z");return Number.isFinite(t)?t:null},iso=t=>new Date(t).toISOString().slice(0,10);
 const ruDay=v=>{const p=/^(\d{2})\.(\d{2})\.(\d{4})/.exec(String(v||""));return p?ms(p[3]+"-"+p[2]+"-"+p[1]):ms(v)};
 const mKey=t=>iso(t).slice(0,7),mName=k=>MONTHS[Number(k.slice(5,7))-1]+" "+k.slice(0,4);
 const dm=t=>{const s=iso(t);return s.slice(8,10)+"."+s.slice(5,7)+"."+s.slice(0,4)};
 // the tonnage to the kilogram, with the digits grouped (rule of the engineer 09.12.2026)
 const tn=v=>{const [a,b]=(Math.round(num(v)*1000)/1000).toFixed(3).split(".");return a.replace(/\B(?=(\d{3})+(?!\d))/g,"\u00a0")+","+b+"\u00a0т"};
 const pct=v=>String(Math.round(v*10)/10).replace(".",",")+"\u00a0%";
 const axName=n=>String(n).replace(/^[ОO](?=\d)/,"0");
 const isTon=u=>/^(т|тн|тонн[аы]?)\.?$/i.test(String(u||"").trim());
 const AR=/^(panel|trim|window|door|gate|partition|funnel)$/,unitOf=u=>isTon(u)?"т":String(u||"").trim();
 // {"т":36.01,"м²":120} → «36,010 т · 120 м²»: the tonnage first, to the kilogram
 const byText=by=>{const k=Object.keys(by||{}).filter(u=>by[u]>.0005).sort((a,b)=>(a==="т"?0:1)-(b==="т"?0:1));return k.length?k.map(u=>{if(u==="т")return tn(by[u]);const [a,b]=String(Math.round(by[u]*100)/100).split(".");return a.replace(/\B(?=(\d{3})+(?!\d))/g,"\u00a0")+(b?","+b:"")+"\u00a0"+u}).join(" · "):tn(0)};
 const kindOf=e=>{if(AR.test(e.ft||""))return"panel";const r=String(e.role||e.scheme_group||"").toLowerCase();return r==="fahwerk"?"fahwerk":/^(stairs|guards|platforms|posts|porch)$/.test(r)||e.ft==="deck"||e.ft==="porch_part"?"outer":"frame"};
 const layerOf=e=>{const f=typeof window!=="undefined"&&window.irSchemeSecOf;return f?f(e):e.kmd?"КМД":String(e.source_section||"КМ")};

 /* The members of the chosen work types with their tonnage and the day of mounting.
  * works — [{id, plan, facts:{"2026-12":t}}], marks — Map id → tonnage of the whole mark by the register. */
 function members(D,works,marks,massOf){
  const ids=new Set(works.map(w=>String(w.id))),out=[],copies=new Map();
  for(const e of arr(D.elements))if(e&&e.kmd_of&&layerOf(e)==="КМД"){const k=String(e.kmd_of);if(!copies.has(k))copies.set(k,[]);copies.get(k).push(e)}
  const mounted=e=>e.status==="mounted"?ruDay(e.status_date)??0:null;
  const count=new Map();
  const mine=arr(D.elements).filter(e=>e&&e.id!=null&&ids.has(String(e.work||""))&&!/^(building|slab|floor)$/.test(e.ft||"")&&(layerOf(e)==="АР"||!AR.test(e.ft||"")));
  const unit=new Map(works.map(w=>[String(w.id),unitOf(w.unit)||"т"]));
  for(const e of mine)if(e.mid){const k=String(e.mid);count.set(k,(count.get(k)||0)+1)}
  for(const e of mine){
   let day=mounted(e);
   // a member of the КМ is mounted when all the КМД members on it are (the same rule as the picture of the report)
   if(day===null&&!e.kmd){const l=copies.get(String(e.id));if(l&&l.length){const d=l.map(mounted);if(d.every(x=>x!==null))day=Math.max(...d)}}
   const col=e.geometryType==="column",x=col?num(e.x):(num(e.x)+num(e.x2))/2,y=col?num(e.y):(num(e.y)+num(e.y2))/2,z=Math.min(num(e.z0),num(e.z2));
   const reg=e.mid&&marks.has(String(e.mid))?marks.get(String(e.mid))/count.get(String(e.mid)):0;
   out.push({id:String(e.id),mark:String(e.mark||""),name:String(e.mark_name||e.title||""),profile:String(e.profile_name||e.profile||""),work:String(e.work),layer:layerOf(e),of:String(e.kmd_of||""),u:unit.get(String(e.work)),kind:kindOf(e),x,y,z,x0:col?x:Math.min(num(e.x),num(e.x2)),x1:col?x:Math.max(num(e.x),num(e.x2)),day,reg,t:reg>0?reg:AR.test(e.ft||"")?(e.ft==="panel"?Math.hypot(num(e.x2)-num(e.x),num(e.y2)-num(e.y))*num(e.fd)/1e6:0):Math.max(0,num(massOf?massOf(e):0))/1000})
  }
  const off={};
  for(const w of works){
   const l=out.filter(m=>m.work===String(w.id));let sum=l.reduce((a,m)=>a+m.t,0);off[w.id]=Math.max(0,num(w.plan)-l.reduce((a,m)=>a+m.reg,0));
   if(l.length&&!(sum>0)){l.forEach(m=>{m.t=1});sum=l.length}
   if(!(w.plan>0)||!(sum>0))continue;
   // the months already worked — exactly the tonnage of the daily reports of this work type; the rest to the plan
   const facts=w.facts||{},done=l.filter(m=>m.day!==null),byM=new Map();for(const m of done){const k=m.day?mKey(m.day):"";if(!byM.has(k))byM.set(k,[]);byM.get(k).push(m)}
   const hasFact=Object.values(facts).some(v=>v>0);let fixed=0;const free=new Set(l);
   if(hasFact)byM.forEach((g,k)=>{const f=num(facts[k]),s=g.reduce((a,m)=>a+m.t,0);if(f>0&&s>0&&fixed+f<=w.plan){g.forEach(m=>{m.t*=f/s;free.delete(m)});fixed+=f}});
   const fs=[...free].reduce((a,m)=>a+m.t,0);if(fs>0)free.forEach(m=>{m.t*=(w.plan-fixed)/fs})
  }
  return{list:out,off}
 }
 // (out — from the first or to the last axis of the grid also with what stands outside the grid at that end: only for a
 // member no part takes by its own place)
 const between=(v,a,b,grid,out)=>{const g=Object.values(grid).map(num),lo=Math.min(a,b),hi=Math.max(a,b);return(v>=lo-EDGE||out&&lo<=Math.min(...g))&&(v<=hi+EDGE||out&&hi>=Math.max(...g))};
 function fits(m,s,D,out){
  if(s.work&&String(s.work)!==m.work)return false;if(s.kind&&s.kind!==m.kind)return false;
  const g=(grid,n)=>n!==""&&n!=null&&grid&&grid[n]!=null?num(grid[n]):null;
  const a=g(D.gridX,s.ax0),b=g(D.gridX,s.ax1),c=g(D.gridY,s.ay0),d=g(D.gridY,s.ay1);
  if(a!==null&&b!==null&&!between(m.x,a,b,D.gridX,out))return false;if(c!==null&&d!==null&&!between(m.y,c,d,D.gridY,out))return false;return true
 }
 const ready=s=>s&&ms(s.start)!==null&&ms(s.end)!==null&&ms(s.end)>=ms(s.start);
 /* Each member — its part and its month. from: "min" | "max" — the end of the grid the mounting starts at. */
 function plan(D,list,stages,today,from,manual){
  // the more exact part first: with the kind, with the axes, then the one that begins earlier
  const order=stages.map((s,i)=>({s,i})).filter(x=>ready(x.s)).sort((a,b)=>(a.s.kind?0:1)-(b.s.kind?0:1)||(a.s.ay0&&a.s.ay1?0:1)-(b.s.ay0&&b.s.ay1?0:1)||(a.s.ax0&&a.s.ax1?0:1)-(b.s.ax0&&b.s.ax1?0:1)||ms(a.s.start)-ms(b.s.start)||a.i-b.i);
  const per=stages.map(()=>({n:0,by:{}})),inc=(o,m)=>{const u=m.u||"т";o.by[u]=(o.by[u]||0)+m.t;o.n++},by=new Map(),month=new Map(),none={n:0,by:{}};let firstPlan=Infinity;
  for(const s of stages)if(ready(s))firstPlan=Math.min(firstPlan,ms(s.start));
  const add=(m,k)=>{month.set(m.id,k)};
  for(const m of list){
   const hit=order.find(x=>fits(m,x.s,D))||order.find(x=>fits(m,x.s,D,true));m.stage=hit?hit.i:-1;if(hit)inc(per[hit.i],m);
   if(m.day!==null){add(m,m.day?mKey(m.day):mKey(Math.min(today,Number.isFinite(firstPlan)?firstPlan:today)));continue}
   // marked on the scheme by the engineer: his month; what he did not mark is named apart
   if(manual&&manual.secs.has(m.layer)){const k=manual.map.get(m.id);if(k)add(m,k<mKey(today)?mKey(today):k);else{inc(none,m)}continue}
   if(!hit){inc(none,m);continue}
   if(!by.has(hit.i))by.set(hit.i,[]);by.get(hit.i).push(m)
  }
  const sg=from==="max"?-1:1;
  by.forEach((l,i)=>{
   const s=stages[i],e=ms(s.end)+DAY,a=Math.min(Math.max(ms(s.start),today),e);
   if(e<=today){l.forEach(m=>add(m,mKey(today)));return}
   // along the building bay by bay (6 m) by the far end of a member — what it lies on stands first —, in a bay from the bottom up
   const bay=m=>Math.floor(((sg>0?m.x1:-m.x0)-300)/6000);
   l.sort((p,q)=>bay(p)-bay(q)||p.z-q.z||(p.id<q.id?-1:1));
   const all=l.reduce((x,m)=>x+m.t,0)||1;let run=0;
   for(const m of l){add(m,mKey(Math.min(e-1,a+(run+m.t/2)/all*(e-a))));run+=m.t}
  });
  const sums=new Map();for(const m of list){const k=month.get(m.id);if(!k)continue;const q=sums.get(k)||{key:k,n:0,by:{},ids:[]};inc(q,m);q.ids.push(m.id);sums.set(k,q)}
  const months=[...sums.values()].sort((a,b)=>a.key<b.key?-1:1),total={};
  // rounded to the kilogram so that the months make up the total exactly; the percent — of the tonnage, without it of the first unit
  for(const u of new Set(months.flatMap(m=>Object.keys(m.by)))){let run=0,was=0;for(const m of months){run+=m.by[u]||0;const r=Math.round(run*1000)/1000;m.by[u]=Math.round((r-was)*1000)/1000;was=r;(m.sum=m.sum||{})[u]=r}total[u]=was}
  const main=total["т"]>0?"т":Object.keys(total)[0];
  // of everything shown: what is not marked is not in the hundred
  const whole=(total[main]||0)+(none.by[main]||0);for(const m of months){m.t=m.by["т"]||0;m.text=byText(m.by);m.pct=whole>0?(m.sum[main]||0)/whole*100:0}
  none.t=none.by["т"]||0;
  return{months,per,none,total:total["т"]||0,totals:total}
 }
 /* The parts proposed by the grid: the work type cut at the axes into lengths of 9 m and more, the term of its row shared by
  * the tonnage; stairs, platforms and railings — one part. Only a start for the engineer: everything is editable. */
 function propose(D,works,list,from){
  const ax=arr(D.axesX).filter(n=>D.gridX&&D.gridX[n]!=null).sort((a,b)=>num(D.gridX[a])-num(D.gridX[b])),out=[];
  for(const w of works){
   const l=list.filter(m=>m.work===String(w.id)),all=l.reduce((a,m)=>a+m.t,0);if(!l.length||w.start==null||w.end==null)continue;
   const outer=l.filter(m=>m.kind==="outer").reduce((a,m)=>a+m.t,0);
   if(outer>all*.5||ax.length<2){out.push({name:(outer>all*.5?"Лестницы, площадки, ограждения":w.label),work:String(w.id),ax0:"",ax1:"",ay0:"",ay1:"",kind:"",start:iso(w.start),end:iso(w.end)});continue}
   const X=n=>num(D.gridX[n]),byX=l.slice().sort((p,q)=>p.x-q.x);
   // (from where to where the work type stands — by 2 % of its tonnage at each end, not by a single member out there)
   let lo=byX[0].x,hi=byX[byX.length-1].x,q=0;for(const m of byX){q+=m.t;if(q>=all*.02){lo=m.x;break}}q=0;for(const m of byX.slice().reverse()){q+=m.t;if(q>=all*.02){hi=m.x;break}}
   let a=0;while(a+1<ax.length&&X(ax[a+1])<=lo+EDGE)a++;let segs=[];
   for(let i=a+1,st=a;i<ax.length;i++){const last=i===ax.length-1||X(ax[i])>=hi-EDGE;if(X(ax[i])-X(ax[st])>=9000||last){segs.push([st,i]);st=i;if(last)break}}
   if(!segs.length)segs=[[0,ax.length-1]];
   const T=segs.map(()=>0);for(const m of l){let k=segs.findIndex(s=>m.x<X(ax[s[1]])+EDGE);if(k<0)k=segs.length-1;T[k]+=m.t}
   for(let i=segs.length-1;i>=0&&segs.length>1;i--)if(T[i]<all*.05){const j=i?i-1:1;segs[j]=[Math.min(segs[j][0],segs[i][0]),Math.max(segs[j][1],segs[i][1])];T[j]+=T[i];segs.splice(i,1);T.splice(i,1)}
   // the first and the last reach the ends of the grid: nothing of the work type is left without a part
   segs[0][0]=0;segs[segs.length-1][1]=ax.length-1;
   if(from==="max"){segs.reverse();T.reverse()}
   const days=Math.round((w.end-w.start)/DAY)+1;let run=0;
   segs.forEach((s,i)=>{const d0=Math.min(days-1,Math.round(run/all*days));run+=T[i];const d1=Math.max(d0,Math.min(days,Math.round(run/all*days))-1);
    out.push({name:(w.short?w.short+", ":"")+"оси "+axName(ax[s[0]])+"–"+axName(ax[s[1]]),work:String(w.id),ax0:ax[s[0]],ax1:ax[s[1]],ay0:"",ay1:"",kind:"",start:iso(w.start+d0*DAY),end:iso(w.start+d1*DAY)})})
  }
  return out
 }

 const norm=v=>String(v??"").trim().toLowerCase().replace(/\s+/g," ");
 /* The rows of the schedule as build() and the dialog take them, from the records of the object: the plan as the page of the
  * schedule counts it (own volume of the row, else the marks register, else the preliminary one), the months of the reports. */
 function rowsOf(o,rest){
  const WN=typeof window!=="undefined"&&window.irWorkNames,label=v=>WN?.format?.(v,"mount")||String(v??"");
  const markT=r=>{const d=r?.data||{},raw=d.total_value??d.total_volume;return raw!=null&&String(raw).trim()!==""?num(raw):num(d.qty??d.count)*num(d.unit_volume??d.volume_one)};
  const cat=arr(o.workTypes).map(w=>{const d=w.data||{};return{id:String(w.id),name:d.work_type||w.title||"",code:String(d.project_code||"").trim(),code2:String(d.project_code_2||"").trim(),unit:d.unit||"",service:d.accounting_type==="service"||norm(d.unit)==="услуга",planned:num(d.planned_volume??d.plan_volume),prelim:num(d.preliminary_volume)}});
  const find=(id,name,code)=>{const same=(x,y)=>!x||!y||norm(x)===norm(y),c=cat.find(x=>x.id===String(id||""));if(c&&same(c.name,name)&&same(c.code,code))return c;
   const one=l=>l.length===1?l[0]:null;return cat.find(x=>norm(x.name)===norm(name)&&norm(x.code)===norm(code))||(code?one(cat.filter(x=>norm(x.code)===norm(code))):null)||(name?one(cat.filter(x=>norm(x.name)===norm(name))):null)};
  const sums=new Map(),facts=new Map();
  for(const r of arr(o.marks)){const d=r.data||{},m=find(d.work_type_id,d.work_type,d.project_code);if(m)sums.set(m.id,(sums.get(m.id)||0)+markT(r))}
  for(const r of arr(o.reports)){const d=r.data||r,day=String(d.date||d.report_date||"").slice(0,7);if(!/^\d{4}-\d\d$/.test(day))continue;
   for(const w of arr(d.items||d.works)){const m=find(w.work_type_id,w.work_type||w.type,w.project_code||w.code);if(!m||w.accounting_type==="service"||w.is_service===true)continue;
    const raw=w.volume??w.total_volume,q=num(w.qty??w.count??w.quantity),uv=num(w.unit_volume??w.volume_one),bare=String(w.mark_id||w.mark||"").trim()?0:q,v=raw!=null&&String(raw).trim()!==""?num(raw)||bare:uv?q*uv:bare;
    if(v>0){const f=facts.get(m.id)||{};f[day]=(f[day]||0)+v;facts.set(m.id,f)}}}
  // the other mounting works of the object (rest): no row of their own in the schedule — prepare() gives them the term and the
  // volume of the row of the same steel (КМ ↔ КМД), so every section of the scheme can be shown
  if(rest){const used=new Set(arr(o.schedule).filter(r=>r?.data?.external!==true).map(r=>{const d=r.data||{};return find(d.work_type_id,d.work_type||r.title,d.project_code)?.id}));
   return cat.filter(c=>!used.has(c.id)&&!c.service&&c.unit&&!/изготов/i.test(c.name)).map(c=>{const km=/(?:КМД|КМ|АР)\s*\d*$/i.exec(c.code);return{id:c.id,row:"",extra:true,code:c.code,code2:c.code2,label:[label(c.name||"—"),c.code,c.code2].filter(Boolean).join(" · "),short:km?km[0]:c.code,unit:c.unit,plan:sums.get(c.id)||c.planned||c.prelim,facts:facts.get(c.id)||{}}})}
  return arr(o.schedule).filter(r=>r?.data?.external!==true).map(r=>{const d=r.data||{},m=find(d.work_type_id,d.work_type||r.title,d.project_code);if(!m||m.service)return null;
   const code=String(d.project_code||m.code||""),km=/(?:КМД|КМ|АР)\s*\d*$/i.exec(code),own=num(d.plan_volume);
   return{id:m.id,row:String(r.id),code,code2:m.code2,label:[label(d.work_type||r.title||m.name||"—"),code,m.code2].filter(Boolean).join(" · "),short:km?km[0]:code,unit:m.unit||d.unit||"",start:ms(d.start_date),end:ms(d.end_date),plan:own>0?own:(sums.get(m.id)||m.planned||m.prelim),facts:facts.get(m.id)||{}}
  }).filter(x=>x&&!/изготов/i.test(x.label))
 }
 const markTons=marks=>arr(marks).map(r=>{const d=r?.data||{},raw=d.total_value??d.total_volume;return{id:r.id,t:raw!=null&&String(raw).trim()!==""?num(raw):num(d.qty??d.count)*num(d.unit_volume??d.volume_one)}});

 // the 3D of the scheme built out of sight, fn takes from it what it needs
 async function withModel(D,layers,say,fn){
  const V=window.irThreeSchemeView;if(!V?.monthShots||!V.monthParts)throw Error("3D-схема старой версии — нажмите «Обновить схему» и повторите");
  const host=document.createElement("div");host.style.cssText="position:fixed;left:-20000px;top:0;width:1600px;height:1000px;pointer-events:none";document.body.appendChild(host);
  try{
   const cl=x=>{try{return structuredClone(x)}catch{return JSON.parse(JSON.stringify(x))}},els=cl(arr(D.elements).filter(Boolean));
   await new Promise((ok,no)=>{const t=setTimeout(()=>no(Error("3D-схема строилась дольше 15 минут")),900000);
    V.render(host,{objectId:D.objectId,axesX:D.axesX,axesY:D.axesY,spanX:D.spanX,spanY:D.spanY,gridDirX:D.gridDirX,gridDirY:D.gridDirY,gridX:D.gridX,gridY:D.gridY,elements:els,selected:"",
     maxZ:els.reduce((m,c)=>Math.max(m,num(c.z0),num(c.z2),num(c.mz)),0),colorMode:"status",showLabels:false,showDimensions:false,background:"light",canEdit:false,marks:[],report:true,company:null,specs:D.specs||[],
     trimFixes:cl(arr(D.trimFixes)),removedTrims:cl(D.removedTrims||[]),works:D.works||[],work:D.work||"",secForce:["КМ","КМД","АР"].filter(k=>!layers.has(k)),
     onFirstPaint:()=>{clearTimeout(t);ok()},onProgress:v=>say("Строю 3D-схему — "+Math.round(Math.max(0,Math.min(1,num(v)))*100)+" %")})});
   await new Promise(r=>setTimeout(r,400));return await fn(V)
  }finally{try{V.dispose()}catch{}host.remove()}
 }
 const shots=(D,frames,layers,from,say,axes)=>withModel(D,layers,say,async V=>{
  say("Делаю картинки по месяцам");await new Promise(r=>setTimeout(r,30));
  const out=V.monthShots(frames,{from,axes,w:SHOT_W,h:SHOT_H});if(!out||out.length!==frames.length)throw Error("картинки схемы не получились");return out});
 /* What the engineer marked on the scheme (src/schedule-months-3d.js), kept without the ids of the members — a new placing
  * of the drawings gives them new ones: {"2027-01":{"К1":["x.y.z",…]}}, the middle of the member in cm. */
 const at=m=>[m.x/10,m.y/10,m.z/10].map(v=>Math.round(v).toString(36)).join(".");
 function packMarks(list,month){
  const out={};for(const m of list){const k=m.day===null&&month.get(m.id);if(!k)continue;((out[k]=out[k]||{})[m.mark]=out[k][m.mark]||[]).push(at(m))}
  return out
 }
 // the exact place first, then the nearest one of the same mark not further than half a metre
 function readMarks(list,kept){
  const by=new Map(),out=new Map(),rest=[];for(const m of list){if(!by.has(m.mark))by.set(m.mark,[]);by.get(m.mark).push(m)}
  const ex=new Map();for(const m of list){const k=m.mark+"|"+at(m);if(!ex.has(k))ex.set(k,[]);ex.get(k).push(m)}
  for(const[k,marks]of Object.entries(kept||{}))for(const[mark,l]of Object.entries(marks||{}))for(const p of arr(l)){const q=ex.get(mark+"|"+p);if(q&&q.length)out.set(q.shift().id,k);else rest.push([k,mark,p.split(".").map(v=>parseInt(v,36))])}
  for(const[k,mark,p]of rest){let best=null,bd=50;for(const m of by.get(mark)||[]){if(out.has(m.id))continue;const d=Math.hypot(m.x/10-p[0],m.y/10-p[1],m.z/10-p[2]);if(d<bd){bd=d;best=m}}if(best)out.set(best.id,k)}
  return out
 }


 const DB="ir-month-shots",ST="m";
 const hash=t=>{let a=2166136261,b=5381;for(let i=0;i<t.length;i++){const c=t.charCodeAt(i);a=Math.imul(a^c,16777619);b=Math.imul(b,33)^c}return(a>>>0).toString(36)+"."+(b>>>0).toString(36)+"."+t.length};
 const db=(mode,fn)=>new Promise(ok=>{const t=setTimeout(()=>ok(null),4000),end=v=>{clearTimeout(t);ok(v)};try{const r=indexedDB.open(DB,1);r.onupgradeneeded=()=>r.result.createObjectStore(ST);r.onerror=r.onblocked=()=>end(null);
  r.onsuccess=()=>{const d=r.result;try{const x=d.transaction(ST,mode),q=fn(x.objectStore(ST));x.oncomplete=()=>{d.close();end(q&&q.result||null)};x.onerror=x.onabort=()=>{d.close();end(null)}}catch{d.close();end(null)}}}catch{end(null)}});
 // the status, the waybills and the percents do not change the picture: what is mounted comes with the frames
 const SKIP=["status","status_date","progress","instance_status","dlv","delivery_more","mounted_at","mounted_date","mass_kmd","check_note"];
 const calm=c=>{if(!c)return c;const o={...c};for(const k of SKIP)delete o[k];return o};
 /* A work of the scheme without its own row in the schedule («и как выбрать км показывать или кмд? или ар?», 02.01.2027 — his
  * schedule has the rows of the КМД alone): the КМ takes the volume, the term and the reports of the rows of its КМД, the КМД —
  * its share of the row of its КМ; the АР — its register and the term of the whole schedule. picked — only some rows are
  * exported: steel without a row among them is left out. */
 function restOf(D,own,rest,picked){
  if(!rest.length)return[];
  const el=new Map(),sec=new Map();for(const e of arr(D.elements))if(e){const w=String(e.work||"");el.set(String(e.id),w);if(!sec.has(w))sec.set(w,layerOf(e))}
  const link=new Map();for(const e of arr(D.elements))if(e&&e.kmd_of){const a=String(e.work||""),b=el.get(String(e.kmd_of));if(b&&a!==b){const k=a+"|"+b;link.set(k,(link.get(k)||0)+1)}}
  const isOf=(kmd,km)=>kmd.code2&&km.code?norm(kmd.code2)===norm(km.code):(link.get(kmd.id+"|"+km.id)||0)>0,out=[],lo=Math.min(...own.map(r=>r.start)),hi=Math.max(...own.map(r=>r.end));
  for(const r of rest){
   const s=sec.get(String(r.id)),pair=s==="КМ"?"КМД":s==="КМД"?"КМ":"",tw=pair?own.filter(o=>sec.get(String(o.id))===pair&&unitOf(o.unit)===unitOf(r.unit)&&(s==="КМ"?isOf(o,r):isOf(r,o))):[];
   if(!tw.length){if(r.plan>0&&!(picked&&pair))out.push({...r,start:lo,end:hi});continue}
   let plan=0,facts={};const add=(o,k)=>{plan+=o.plan*k;for(const[m,v]of Object.entries(o.facts||{}))facts[m]=(facts[m]||0)+v*k};
   if(s==="КМ")tw.forEach(o=>add(o,1));
   else{const all=rest.filter(q=>sec.get(String(q.id))==="КМД"&&isOf(q,tw[0])),sum=all.reduce((a,q)=>a+num(q.plan),0);add(tw[0],all.length<2?1:sum>0?num(r.plan)/sum:1/all.length)}
   out.push({...r,plan,facts,start:Math.min(...tw.map(o=>o.start)),end:Math.max(...tw.map(o=>o.end)),twins:tw.map(o=>String(o.id))})
  }
  return out.filter(r=>r.plan>0)
 }
 /* Everything the months are counted from. ctx: {oid, rows (rowsOf), marks (markTons), metaApi, data (the scheme, if the
  * caller has it)}; pick — ids of the work types to take, null — all. Throws a plain reason when there is nothing to show. */
 async function prepare(ctx,pick,over){
  const rows=arr(ctx.rows).filter(r=>unitOf(r.unit)&&r.plan>0&&r.start!=null&&r.end!=null&&(!pick||pick.has(String(r.id))));
  if(!rows.length)throw Error("в графике нет строк монтажа со сроками и объёмом");
  if(typeof window.irLazy==="function")await window.irLazy("scheme");
  if(!ctx.data&&typeof window.irSchemePage!=="function")throw Error("монтажная схема недоступна");
  const [D,rec]=await Promise.all([ctx.data||window.irSchemePage(ctx.oid,{exportData:true}),ctx.metaApi.list().catch(()=>[]).then(l=>arr(l).find(r=>r.record_type===META)||null)]);
  if(!D||!arr(D.elements).length)throw Error("на монтажной схеме нет элементов");
  await window.irThreeSchemeView?.loadSections?.().catch?.(()=>null);
  const have=new Set(D.elements.map(e=>String(e?.work||""))),own=rows.filter(r=>have.has(String(r.id))),use=own.concat(own.length?restOf(D,own,arr(ctx.rest).filter(r=>have.has(String(r.id))),ctx.picked):[]);
  if(!use.length)throw Error("элементов этих работ на монтажной схеме нет");
  const marks=new Map(arr(ctx.marks).map(m=>[String(m.id),num(m.t)])),V=window.irThreeSchemeView;
  const massOf=e=>{try{const k=num(V?.massPerMetre?.(e.profile_name||e.profile));return k*Math.hypot(num(e.x2)-num(e.x),num(e.y2)-num(e.y),num(e.z2)-num(e.z0))/1000}catch{return 0}};
  const kept=rec?.data||{};
  // the КМ and the КМД of one and the same steel, both in the schedule: one layer, else the tonnage would be counted twice
  const layer=id=>{const e=D.elements.find(x=>String(x?.work||"")===String(id));return e?layerOf(e):""};
  const real=new Set(own.map(r=>layer(r.id))),secOf=new Map(use.map(r=>[String(r.id),layer(r.id)])),secs=["КМ","КМД","АР"].filter(k=>[...secOf.values()].includes(k));[...secOf.values()].forEach(k=>{if(!secs.includes(k))secs.push(k)});
  // what is shown — chosen by the engineer in the window of the months («выбор км, кмд или ар и тд», 02.01.2027)
  let show=arr(over?over.show:kept.show).filter(k=>secs.includes(k));if(show.includes("КМ")&&show.includes("КМД"))show=show.filter(k=>k!=="КМД");if(!show.length)show=[secs.find(k=>real.has(k))||secs[0]];
  const on=new Set(use.filter(r=>show.includes(secOf.get(String(r.id)))).map(r=>String(r.id))),man=over?over.manual:kept.manual;
  // the parts given for the row of the same steel serve its other section too
  const stages=arr(kept.stages).map(s=>({...s}));for(const r of use)if(r.twins&&!stages.some(s=>String(s.work)===String(r.id)))stages.push(...stages.filter(s=>r.twins.includes(String(s.work))).map(s=>({...s,work:String(r.id)})));
  return{D,rec,use,marks,massOf,on,secs,show,secOf,kept:man&&typeof man==="object"?man:null,from:kept.from==="max"?"max":"min",stages}
 }
 /* The members shown, their parts and months: the marks of the engineer, where a section has none of its own — those of the
  * other section of the same steel (КМД by its КМ member and back), else the parts and the terms. */
 function months(P,today){
  const works=P.use.filter(r=>P.on.has(String(r.id))),list=members(P.D,works,P.marks,P.massOf).list,map=new Map(),secs=new Set(),K=P.kept||{};
  for(const sec of new Set(list.map(m=>m.layer))){
   const mine=list.filter(m=>m.layer===sec),pair=sec==="КМД"?"КМ":sec==="КМ"?"КМД":"";
   if(K[sec]){readMarks(mine,K[sec]).forEach((k,id)=>map.set(id,k));secs.add(sec);continue}
   if(!pair||!K[pair])continue;
   const other=members(P.D,P.use.filter(r=>P.secOf.get(String(r.id))===pair),P.marks,P.massOf).list;if(!other.length)continue;
   const got=readMarks(other,K[pair]);secs.add(sec);
   if(sec==="КМД")mine.forEach(m=>{const k=got.get(m.of);if(k)map.set(m.id,k)});
   else other.forEach(m=>{const k=got.get(m.id);if(k&&m.of&&!(map.get(m.of)>k))map.set(m.of,k)})
  }
  // a work type without a part of its own in the kept ones — by the axes and its term
  const has=new Set(P.stages.map(s=>String(s.work||""))),stages=has.has("")?P.stages:P.stages.concat(propose(P.D,works.filter(w=>!has.has(String(w.id))),list,P.from));
  return{works,list,stages,R:plan(P.D,list,stages,today,P.from,{map,secs})}
 }
 /* The months with their pictures for the exports: {months:[{key, name, t, pct, img}], total, none, today, w, h}. */
 async function build(ctx,pick,say){
  say=say||(()=>{});say("Читаю монтажную схему");
  const P=await prepare(ctx,pick),{D,on,from}=P,{list,stages,R}=months(P,ctx.today);
  if(!R.months.length)throw Error("ни один элемент схемы не отнесён к месяцам");
  const before=[],frames=R.months.map(m=>{const f={now:m.ids,before:before.slice()};before.push(...m.ids);return f}),layers=new Set(list.map(m=>m.layer)),axes=stages.flatMap(s=>[s.ax0,s.ax1,s.ay0,s.ay1]).filter(Boolean),V=window.irThreeSchemeView;
  let sig="",img=null;const key=String(ctx.oid)+"|"+[...on].sort().join();
  try{sig=hash(JSON.stringify([D.elements.map(calm),D.trimFixes||[],D.removedTrims||[],D.axesX,D.axesY,D.gridX,D.gridY,[...layers].sort(),R.months.map(m=>m.ids),from,axes,SHOT_W])+"|"+String(V?.render)+"|"+String(V?.monthShots))}catch{}
  if(sig){const k=await db("readonly",st=>st.get(key));if(k&&k.sig===sig&&arr(k.img).length===frames.length)img=k.img}
  if(!img){img=await shots(D,frames,layers,from,say,axes);if(sig)db("readwrite",st=>{st.put({sig,img,at:Date.now()},key);return null})}
  return{months:R.months.map((m,i)=>({key:m.key,name:mName(m.key),t:m.t,text:m.text,pct:i===R.months.length-1&&!R.none.n?100:Math.min(R.none.n?99.9:100,Math.round(m.pct*10)/10),img:img[i]})),total:R.total,totalText:byText(R.totals),none:R.none.n?R.none.t:0,noneText:R.none.n?byText(R.none.by):"",show:P.show,today:ctx.today,w:SHOT_W,h:SHOT_H}
 }
 const DCSS=".mm-dlg{width:min(1180px,96vw);max-width:96vw;max-height:94vh;overflow:auto}.mm-dlg form{display:flex;flex-direction:column;gap:12px}.mm-works{display:flex;flex-wrap:wrap;gap:6px 18px}.mm-works label,.mm-opt label{display:flex;align-items:center;gap:7px;margin:0;font-weight:600}.mm-works input,.mm-opt input{width:auto;min-height:0;margin:0}"+
  ".mm-tw{overflow-x:auto}.mm-t{width:100%;border-collapse:collapse;font-size:13px}.mm-t th{text-align:left;font-weight:700;padding:4px;white-space:nowrap}.mm-t td{padding:3px 4px;vertical-align:middle}.mm-t input,.mm-t select{width:100%;min-width:64px;min-height:34px;margin:0;padding:4px 6px;font-size:13px}.mm-t td:first-child input{min-width:170px}.mm-t input[type=date]{min-width:126px}.mm-t .n{text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums}.mm-t button{min-width:32px;padding:4px 8px}.mm-opt button{min-height:34px;padding:6px 12px;border:1px solid #d3dde6;border-radius:8px;background:#fff;color:inherit;font:inherit;font-size:13px;font-weight:600;cursor:pointer}.mm-opt button:hover{background:#f2f6f9}"+
  ".mm-sum{display:flex;flex-wrap:wrap;gap:6px 18px;font-variant-numeric:tabular-nums}.mm-sum b{font-weight:700}.mm-sum .bad{color:#c0392b;font-weight:700}.mm-opt{display:flex;flex-wrap:wrap;align-items:center;gap:8px 18px}.mm-opt select{width:auto;min-width:80px;margin:0 0 0 6px}.mm-state{min-height:20px;font-weight:600}.mm-state.bad{color:#c0392b}";
 /* The dialog «Участки». ctx as in prepare() and today, canEdit. */
 function openParts(ctx,over){return new Promise(done=>partsDialog(ctx,done,over))}
 async function partsDialog(ctx,done,over){
  let saved=false;
  if(!document.getElementById("mmDlgCss")){const s=document.createElement("style");s.id="mmDlgCss";s.textContent=DCSS;document.head.appendChild(s)}
  const dlg=document.createElement("dialog");dlg.className="schedule-dialog mm-dlg";
  dlg.innerHTML='<form method="dialog"><div class="form-heading"><div><h2>Разбить по осям и срокам</h2><p class="form-subtitle">Программа отметит месяцы на схеме по этим участкам</p></div><button type="button" class="dialog-x" data-x>×</button></div><div data-body></div><div class="mm-state" role="status"></div><div class="actions"><button type="button" data-x>Закрыть</button>'+(ctx.canEdit?'<button type="button" class="primary" data-save hidden>Сохранить</button>':"")+'</div></form>';
  document.body.appendChild(dlg);const $=q=>dlg.querySelector(q),state=$(".mm-state"),say=(t,bad)=>{state.textContent=t||"";state.classList.toggle("bad",Boolean(bad))};
  const close=()=>{try{dlg.close()}catch{}dlg.remove();done(saved)};dlg.querySelectorAll("[data-x]").forEach(b=>b.onclick=close);dlg.addEventListener("cancel",e=>{e.preventDefault();close()});
  dlg.querySelector("form").onsubmit=e=>e.preventDefault();dlg.showModal();say("Читаю монтажную схему…");
  let P;try{P=await prepare(ctx,null,over)}catch(e){if(dlg.isConnected)say("Не получилось: "+String(e&&e.message||e),true);return}
  if(!dlg.isConnected)return;
  const {D,use,marks,massOf,on}=P;let {rec,from,stages}=P;
  let list=[],res=null;
  const works=()=>use.filter(r=>on.has(String(r.id))),calc=()=>{list=members(D,works(),marks,massOf).list;stages=months({...P,stages,kept:null},ctx.today).stages};
  const axX=arr(D.axesX).filter(n=>D.gridX?.[n]!=null).sort((a,b)=>num(D.gridX[a])-num(D.gridX[b])),axY=arr(D.axesY).filter(n=>D.gridY?.[n]!=null).sort((a,b)=>num(D.gridY[a])-num(D.gridY[b]));
  const opt=(l,v)=>l.map(([k,t])=>'<option value="'+esc(k)+'"'+(String(k)===String(v??"")?" selected":"")+'>'+esc(t)+'</option>').join(""),ax=(l,v)=>opt([["","—"],...l.map(n=>[n,axName(n)])],v);
  const paint=()=>{
   res=plan(D,list,stages,ctx.today,from);
   dlg.querySelectorAll("[data-t]").forEach(c=>{const p=res.per[Number(c.dataset.t)];c.textContent=p&&p.n?byText(p.by):"нет элементов"});
   $("[data-sum]").innerHTML='<span>Всего <b>'+esc(byText(Object.fromEntries([...new Set([...Object.keys(res.totals),...Object.keys(res.none.by)])].map(u=>[u,(res.totals[u]||0)+(res.none.by[u]||0)]))))+'</b></span>'+res.months.map(m=>'<span>'+esc(mName(m.key))+' <b>'+esc(m.text)+'</b></span>').join("")+(res.none.n?'<span class="bad">Без участка '+esc(byText(res.none.by))+', элементов: '+res.none.n+'</span>':"")
  };
  const draw=()=>{
   const dis=ctx.canEdit?"":" disabled",o=ctx.canEdit;
   $("[data-body]").innerHTML=
    '<div class="mm-tw"><table class="mm-t"><thead><tr><th>Участок</th><th>Раздел</th><th>Конструкции</th><th>Оси с</th><th>по</th><th>Ряды с</th><th>по</th><th>Начало</th><th>Окончание</th><th class="n">Объём</th><th></th></tr></thead><tbody>'+
    stages.map((s,i)=>'<tr data-i="'+i+'"><td><input data-k="name" value="'+esc(s.name)+'"'+dis+'></td><td><select data-k="work"'+dis+'>'+opt([["","Все"],...use.map(r=>[String(r.id),r.short||r.label])],s.work)+'</select></td><td><select data-k="kind"'+dis+'>'+opt(KINDS,s.kind)+'</select></td><td><select data-k="ax0"'+dis+'>'+ax(axX,s.ax0)+'</select></td><td><select data-k="ax1"'+dis+'>'+ax(axX,s.ax1)+'</select></td><td><select data-k="ay0"'+dis+'>'+ax(axY,s.ay0)+'</select></td><td><select data-k="ay1"'+dis+'>'+ax(axY,s.ay1)+'</select></td><td><input type="date" data-k="start" value="'+esc(s.start)+'"'+dis+'></td><td><input type="date" data-k="end" value="'+esc(s.end)+'"'+dis+'></td><td class="n" data-t="'+i+'"></td><td>'+(o?'<button type="button" data-del="'+i+'" title="Удалить участок" aria-label="Удалить участок">✕</button>':"")+'</td></tr>').join("")+'</tbody></table></div>'+
    '<div class="mm-opt">'+(o?'<button type="button" data-add>＋ Участок</button><button type="button" data-auto title="Заново разделить работы по осям; сроки — из графика">Разбить по осям</button>':"")+'<label>Начало монтажа с оси<select data-from>'+(axX.length?opt([["min",axName(axX[0])],["max",axName(axX[axX.length-1])]],from):"")+'</select></label></div><div class="mm-sum" data-sum></div>';
   dlg.querySelectorAll("[data-k]").forEach(b=>b.onchange=()=>{const s=stages[Number(b.closest("tr").dataset.i)];s[b.dataset.k]=b.value;say(s.start&&s.end&&s.end<s.start?"«"+s.name+"»: окончание раньше начала":"",true);paint()});
   dlg.querySelectorAll("[data-del]").forEach(b=>b.onclick=()=>{stages.splice(Number(b.dataset.del),1);draw()});
   const add=$("[data-add]");if(add)add.onclick=()=>{const l=stages[stages.length-1];stages.push({name:"",work:"",kind:"",ax0:"",ax1:"",ay0:"",ay1:"",start:l?.end||iso(ctx.today),end:l?.end||iso(ctx.today)});draw();dlg.querySelector('tr[data-i="'+(stages.length-1)+'"] input')?.focus()};
   const auto=$("[data-auto]");if(auto)auto.onclick=async()=>{if(stages.length&&typeof window.irConfirm==="function"&&!await window.irConfirm("Заменить участки разбивкой по осям?"))return;stages=propose(D,works(),list,from);draw()};
   $("[data-from]").onchange=e=>{from=e.target.value;paint()};paint()
  };
  calc();draw();say("");
  const save=async()=>{const data={...(rec?.data||{}),entity_type:META,stages,works:[...on],show:P.show,from,manual:null},payload={record_type:META,title:"Участки монтажа",data};rec=rec?{...rec,...(await ctx.metaApi.update(rec.id,payload)||{}),data}:{...(await ctx.metaApi.create(payload)||payload),data}};
  const sv=$("[data-save]");if(sv){sv.hidden=false;sv.onclick=async()=>{if(stages.some(s=>!ready(s))){say("Проверьте сроки участков: у каждого нужны начало и окончание.",true);return}if(P.kept&&typeof window.irConfirm==="function"&&!await window.irConfirm("Отметки месяцев на схеме заменятся разбивкой по участкам. Продолжить?"))return;sv.disabled=true;try{await save();saved=true;close()}catch(e){say("Не сохранилось: "+String(e&&e.message||e),true)}finally{sv.disabled=false}}}
 }
 window.irScheduleMonths={openParts,restOf,prepare,months,byText,unitOf,withModel,packMarks,readMarks,build,rowsOf,markTons,members,plan,propose,META,tn,mName,mKey,layerOf}
})();
