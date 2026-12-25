"use strict";
/*
 * IR Project: «Табель» объекта (инженер 12.12.2026 «1, 2, 3, 5, 4, 8 пункт и в программу надо добавить» — п.5 табель
 * учёта рабочего времени, в программе и в мобильном чате a-ts.kz/m).
 * Записи раздела "timesheet", record_type "day" — один день объекта: data {date, rows:[{worker, position, hours,
 * status, note}], by}. status: work (часы), off выходной, sick больничный, vacation отпуск, absent неявка, trip командировка.
 * Работники — из «Работники объекта» (irCompanyData "workers", worker.objects) и все, кто уже есть в табеле.
 * Месяц сеткой «работник × число», итоги: дни, часы. Мобильный чат пишет те же записи (одна запись на дату).
 */
(function(){
 const SEC="timesheet",TYPE="day";
 const ST={work:{t:"Я",n:"Работал"},off:{t:"В",n:"Выходной"},sick:{t:"Б",n:"Больничный"},vacation:{t:"О",n:"Отпуск"},absent:{t:"Н",n:"Неявка"},trip:{t:"К",n:"Командировка"}};
 const MONTHS=["Январь","Февраль","Март","Апрель","Май","Июнь","Июль","Август","Сентябрь","Октябрь","Ноябрь","Декабрь"];
 const esc=v=>String(v??"").replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
 const num=v=>{const n=Number(String(v??"").replace(/\s/g,"").replace(",","."));return Number.isFinite(n)?n:0};
 const fmt=v=>(Math.round(num(v)*10)/10).toLocaleString("ru-RU",{maximumFractionDigits:1});
 const dmy=v=>{const s=String(v||"").slice(0,10);if(!/^\d{4}-\d{2}-\d{2}$/.test(s))return s||"—";const[y,m,d]=s.split("-");return`${d}.${m}.${y}`};
 const today=()=>{const d=new Date();return new Date(d-d.getTimezoneOffset()*6e4).toISOString().slice(0,10)};
 const norm=s=>String(s||"").toLowerCase().replace(/ё/g,"е").replace(/\s+/g," ").trim();
 const pad=n=>String(n).padStart(2,"0");
 const daysIn=(y,m)=>new Date(y,m+1,0).getDate();
 const title=date=>`Табель · ${dmy(date)}`;
 const rowOk=r=>r&&String(r.worker||"").trim();
 // «Садыков С.У.» и «Садыков Сейлхан Уайсович» — один человек (ответственный в отчёте пишется коротко): короткое имя уходит,
 // остаётся полное (инженер 25.12.2026 «в программе тоже дублируется», как в мобильном чате tsSameMan)
 const nameKey=w=>norm(w).replace(/ё/g,"е");
 const shortOf=w=>{const t=nameKey(w).replace(/\./g,". ").split(/\s+/).filter(Boolean);return t.length>=2&&t.slice(1).every(x=>/^[a-zа-яәіңғүұқөһ]\.?$/i.test(x))?t[0]+"|"+t.slice(1).map(x=>x[0]).join(""):""};
 const fullOf=w=>{const t=nameKey(w).split(/\s+/).filter(Boolean);return t.length>=2&&!shortOf(w)?t[0]+"|"+t.slice(1).map(x=>x[0]).join(""):""};
 const sameMan=(a,b)=>{const x=shortOf(a),f=fullOf(b);return!!x&&!!f&&(f===x||f.startsWith(x)||x.startsWith(f))};
 function dropShort(map,nameOf){for(const [k,v] of [...map])if([...map.values()].some(y=>y!==v&&sameMan(nameOf(v),nameOf(y))))map.delete(k);return map}
 // одна запись на дату: если их несколько (с телефона и программы разом) — строки сливаются, последняя правка главнее
 function byDate(records){
  const map=new Map();
  for(const r of records.filter(r=>(r.record_type===TYPE||Array.isArray(r.data?.rows))&&r.data?.date).sort((a,b)=>Number(a.id)-Number(b.id))){
   const d=String(r.data.date).slice(0,10);if(!map.has(d))map.set(d,{date:d,ids:[],rows:new Map()});const day=map.get(d);day.ids.push(r.id);
   for(const x of r.data.rows||[])if(rowOk(x))day.rows.set(norm(x.worker),{worker:String(x.worker).trim(),position:x.position||"",hours:num(x.hours),status:ST[x.status]?x.status:"work",note:x.note||""})}
  for(const day of map.values())dropShort(day.rows,x=>x.worker);
  // короткое имя в дне без полного — к полному из других дней, если он один
  const fulls=new Map();for(const day of map.values())for(const [k,x] of day.rows)if(fullOf(x.worker))fulls.set(k,x);
  for(const day of map.values())for(const [k,x] of [...day.rows]){if(!shortOf(x.worker))continue;const f=[...fulls].filter(([,y])=>sameMan(x.worker,y.worker));
   if(f.length===1&&!day.rows.has(f[0][0])){day.rows.delete(k);day.rows.set(f[0][0],{...x,worker:f[0][1].worker,position:x.position||f[0][1].position})}}
  return map
 }
 // ИТР в табеле выше всех (как в мобильном чате tsItr, инженер 25.12.2026 «итр выше всех»)
 const isItr=p=>/производител|прораб|мастер|инженер|начальник|пто|руковод|директор|технадзор|геодез|снабжен|итр/i.test(String(p||""))?1:0;
 const allH=()=>{const v=Number(localStorage.getItem("ir-ts-allh"));return v>0&&v<=24?v:8};
 const cellOf=x=>!x?"":x.status==="work"?(x.hours?fmt(x.hours):ST.work.t):ST[x.status].t;
 // итоги работника за список дней
 function totals(days,key){let d=0,h=0,s={};for(const day of days){const x=day.rows.get(key);if(!x)continue;if(x.status==="work"){d++;h+=x.hours}else s[x.status]=(s[x.status]||0)+1}return{d,h,s}}

 async function saveDay(api,dayMap,date,rows){
  const day=dayMap.get(date),clean=rows.filter(rowOk).map(x=>({worker:String(x.worker).trim(),position:x.position||"",hours:x.status==="work"?num(x.hours):0,status:ST[x.status]?x.status:"work",note:x.note||""}));
  const data={date,rows:clean,by:window.irAccount?.name?.()||""};
  if(day?.ids?.length){await api.update(day.ids[0],{record_type:TYPE,title:title(date),data});for(const id of day.ids.slice(1))await api.remove(id)}
  else if(clean.length)await api.create({record_type:TYPE,title:title(date),data})
 }

 async function page(objectId){
  const oid=String(objectId||"");if(!oid)return;
  const app=document.getElementById("app"),api=irProject.data.forObject(oid).section(SEC),object=await irProject.data.objects.get(oid);
  if(!object){location.hash="/objects";return}
  if(window.irAccess&&!irAccess.canView(SEC)){location.hash=`/objects/object/${oid}`;return}
  const canEdit=()=>window.irAccess?irAccess.canEdit(SEC):false;
  let rows=await api.list().catch(()=>[]),query="";
  const t0=today();let y=Number(sessionStorage.getItem("ir-ts-y"))||Number(t0.slice(0,4)),m=sessionStorage.getItem("ir-ts-m")!=null?Number(sessionStorage.getItem("ir-ts-m")):Number(t0.slice(5,7))-1;
  let staff=[];try{const v=await window.irCompanyData?.get("workers");const list=Array.isArray(v?.list)?v.list:[];staff=list.filter(w=>(w.objects||[]).map(String).includes(oid)).map(w=>({worker:String(w.name||"").trim(),position:String(w.position||"").trim()})).filter(w=>w.worker)}catch{}

  function people(dayMap){
   const all=new Map();for(const w of staff)all.set(norm(w.worker),{...w});
   for(const day of dayMap.values())for(const [k,x] of day.rows)if(!all.has(k))all.set(k,{worker:x.worker,position:x.position||""});else if(!all.get(k).position&&x.position)all.get(k).position=x.position;
   dropShort(all,w=>w.worker);
   return[...all.entries()].map(([key,w])=>({key,...w})).sort((a,b)=>isItr(b.position)-isItr(a.position)||a.worker.localeCompare(b.worker,"ru"))
  }
  function draw(){
   const dayMap=byDate(rows),n=daysIn(y,m),pre=`${y}-${pad(m+1)}-`,dates=[...Array(n)].map((_,i)=>pre+pad(i+1));
   const days=dates.map(d=>dayMap.get(d)).filter(Boolean),list=people(dayMap).filter(p=>!query||norm(p.worker).includes(norm(query))||norm(p.position).includes(norm(query)));
   const wk=d=>{const w=new Date(d+"T00:00").getDay();return w===0||w===6};
   const tot=days.reduce((s,day)=>{for(const x of day.rows.values())if(x.status==="work"){s.d++;s.h+=x.hours}return s},{d:0,h:0});
   const todayDay=dayMap.get(t0),todayN=todayDay?[...todayDay.rows.values()].filter(x=>x.status==="work").length:0;
   const head=`<div class="ts-th"><span class="ts-w">Работник</span>${dates.map(d=>`<span class="ts-d${wk(d)?" we":""}${d===t0?" now":""}" ${canEdit()?`data-day="${d}" title="Заполнить ${dmy(d)}"`:""}>${Number(d.slice(8))}</span>`).join("")}<span class="ts-t">Дни</span><span class="ts-t">Часы</span></div>`;
   const body=list.length?list.map(p=>{const t=totals(days,p.key),miss=Object.entries(t.s).map(([k,v])=>`${ST[k].t}${v}`).join(" ");
    return`<div class="ts-tr"><span class="ts-w"><b>${esc(p.worker)}</b>${p.position?`<em>${esc(p.position)}</em>`:""}</span>${dates.map(d=>{const x=dayMap.get(d)?.rows.get(p.key);return`<span class="ts-c ${x?x.status:""}${wk(d)?" we":""}" ${canEdit()?`data-cell="${d}" data-w="${esc(p.key)}"`:""} title="${x?esc(ST[x.status].n+(x.status==="work"?`, ${fmt(x.hours)} ч`:"")+(x.note?` — ${x.note}`:"")):""}">${cellOf(x)}</span>`}).join("")}<span class="ts-t"><b>${t.d}</b>${miss?`<em>${esc(miss)}</em>`:""}</span><span class="ts-t"><b>${fmt(t.h)}</b></span></div>`}).join(""):`<div class="ts-empty">${staff.length||dayMap.size?"Ничего не найдено":"Работников объекта нет — добавьте их в «Работники объекта» или заполните день"}</div>`;
   // строка «Итого» (инженер 25.12.2026 «итого дней и часов нет»): по каждому дню — часов и людей на смене, в конце всего
   const keys=new Set(list.map(p=>p.key)),sum=dates.map(d=>{const day=dayMap.get(d);let n=0,h=0;if(day)for(const [k,x] of day.rows)if(keys.has(k)&&x.status==="work"){n++;h+=x.hours}return{n,h}});
   const foot=list.length?`<div class="ts-tr ts-sum"><span class="ts-w"><b>Итого</b><em>часов / человек</em></span>${dates.map((d,i)=>`<span class="ts-c${wk(d)?" we":""}">${sum[i].n?`<b>${fmt(sum[i].h)}</b><em>${sum[i].n}</em>`:""}</span>`).join("")}<span class="ts-t"><b>${sum.reduce((a,x)=>a+x.n,0)}</b></span><span class="ts-t"><b>${fmt(sum.reduce((a,x)=>a+x.h,0))}</b></span></div>`:"";
   app.innerHTML=`<div class="timesheet-page"><div class="ts-head"><div><h1>Табель</h1><p>${esc(object.name||"")}</p></div><div class="ts-head-acts"><button type="button" class="ts-exp" data-exp="pdf" title="Табель за месяц в PDF">Выгрузить PDF</button><button type="button" class="ts-exp" data-exp="xlsx" title="Табель за месяц в Excel">Выгрузить Excel</button>${canEdit()?`<button type="button" class="primary" data-day="${t0}">Заполнить сегодня</button>`:""}</div></div>
    <div class="ts-summary"><div><span>Работников в табеле</span><b>${people(dayMap).length}</b></div><div><span>На смене сегодня</span><b>${todayN}</b></div><div><span>Человеко-дней за месяц</span><b>${tot.d}</b></div><div><span>Часов за месяц</span><b>${fmt(tot.h)}</b></div></div>
    <div class="ts-card"><div class="ts-bar"><div class="ts-month"><button type="button" data-mon="-1" title="Прошлый месяц">‹</button><b>${MONTHS[m]} ${y}</b><button type="button" data-mon="1" title="Следующий месяц">›</button></div><div class="ts-legend">${Object.values(ST).map(s=>`<span><i>${s.t}</i>${s.n}</span>`).join("")}</div><input class="ts-search" id="tsSearch" placeholder="Поиск" value="${esc(query)}"></div>
    <div class="ts-scroll"><div class="ts-grid" style="--days:${n}">${head}${body}${foot}</div></div></div>${canEdit()?dialogHtml():""}</div>`;
   app.querySelectorAll("[data-mon]").forEach(b=>b.onclick=()=>{m+=Number(b.dataset.mon);if(m<0){m=11;y--}if(m>11){m=0;y++}sessionStorage.setItem("ir-ts-y",y);sessionStorage.setItem("ir-ts-m",m);draw()});
   const s=document.getElementById("tsSearch");s.oninput=()=>{query=s.value;const pos=s.selectionStart;draw();const e=document.getElementById("tsSearch");e.focus();try{e.setSelectionRange(pos,pos)}catch{}};
   app.querySelectorAll("[data-exp]").forEach(b=>b.onclick=()=>exportMonth(b.dataset.exp,b));
   if(canEdit())wire(dayMap);
  }
  // выгрузка табеля за месяц (инженер 25.12.2026 «сделай в программе выгрузить табель в пдф и эксель»): все работники
  // месяца, ИТР сверху, числа, дни, часы, «Итого» по дням и в целом, обозначения
  function sheetModel(){
   const dayMap=byDate(rows),n=daysIn(y,m),pre=`${y}-${pad(m+1)}-`,dates=[...Array(n)].map((_,i)=>pre+pad(i+1)),days=dates.map(d=>dayMap.get(d)).filter(Boolean);
   const we=d=>{const w=new Date(d+"T00:00").getDay();return w===0||w===6};
   const list=people(dayMap).filter(p=>days.some(day=>day.rows.has(p.key)));
   const out=list.map((p,i)=>{const t=totals(days,p.key);return{n:i+1,worker:p.worker,position:p.position,d:t.d,h:Math.round(t.h*10)/10,miss:Object.keys(t.s).length?1:0,
    cells:dates.map(d=>{const x=dayMap.get(d)?.rows.get(p.key);return!x?"":x.status==="work"?(x.hours?Math.round(x.hours*10)/10:ST.work.t):ST[x.status].t})}});
   const people_=dates.map(d=>{const day=dayMap.get(d);let c=0;if(day)for(const p of list){const x=day.rows.get(p.key);if(x&&x.status==="work")c++}return c});
   const hours=dates.map(d=>{const day=dayMap.get(d);let h=0;if(day)for(const p of list){const x=day.rows.get(p.key);if(x&&x.status==="work")h+=x.hours}return Math.round(h*10)/10});
   return{title:"Табель учёта рабочего времени",object:object.name||"",month:`${MONTHS[m]} ${y}`,company:companyName,sheet:`Табель ${MONTHS[m]} ${y}`,
    days:dates.map(d=>({n:Number(d.slice(8)),we:we(d)})),rows:out,sum:{people:people_,hours,d:out.reduce((a,w)=>a+w.d,0),h:Math.round(out.reduce((a,w)=>a+w.h,0)*10)/10},
    legend:Object.values(ST).filter(s=>s.t!=="Я").map(s=>[s.t,s.n]),by:`Выгружено ${dmy(today())}${window.irAccount?.name?.()?` · ${window.irAccount.name()}`:""}`,
    fileName:`Табель ${MONTHS[m]} ${y} — ${String(object.name||"").replace(/[\\/:*?"<>|]+/g," ").trim()}`.slice(0,150)}
  }
  function sheetHtml(M){
   const e=esc,N=M.days.length,cls=(v,d)=>typeof v==="number"?"w":v&&v!=="В"?"m":d.we?"we":"";
   return`<!doctype html><html><head><meta charset="utf-8"><title>${e(M.fileName)}</title><style>
@page{size:A4 landscape;margin:8mm}*{box-sizing:border-box}body{margin:0;font:8px/1.25 Arial,sans-serif;color:#1d2b36;-webkit-print-color-adjust:exact;print-color-adjust:exact}
h1{margin:0 0 2px;font-size:13px}.sub{color:#5b6b78;font-size:9px;margin-bottom:6px}table{width:100%;border-collapse:collapse;table-layout:fixed}
th,td{border:1px solid #c9d3db;padding:2px 1px;text-align:center;vertical-align:middle;overflow:hidden}th{background:#eef3f7;font-weight:700}
td.nm{text-align:left;padding:2px 4px}td.nm b{display:block;font-size:8px}td.nm i{display:block;font-style:normal;color:#6b7a87;font-size:7px}
.we{background:#f7f2ea;color:#8d99a6}.w{background:#e9f6ef;color:#16794c;font-weight:700}.m{background:#fdeeee;color:#b42318;font-weight:700}td.t{font-weight:700}
tr.sum td{background:#dce8f1;font-weight:700}tr{page-break-inside:avoid}thead{display:table-header-group}.leg{margin-top:6px;color:#5b6b78;font-size:8px}
</style></head><body><h1>${e(M.title)}</h1><div class="sub">${e([M.object,M.month,M.company].filter(Boolean).join(" · "))}</div>
<table><colgroup><col style="width:3%"><col style="width:17%">${M.days.map(()=>`<col style="width:${(72/N).toFixed(3)}%">`).join("")}<col style="width:4%"><col style="width:4%"></colgroup>
<thead><tr><th>№</th><th>Работник</th>${M.days.map(d=>`<th class="${d.we?"we":""}">${d.n}</th>`).join("")}<th>Дни</th><th>Часы</th></tr></thead><tbody>
${M.rows.map(w=>`<tr><td>${w.n}</td><td class="nm"><b>${e(w.worker)}</b>${w.position?`<i>${e(w.position)}</i>`:""}</td>${w.cells.map((v,i)=>`<td class="${cls(v,M.days[i])}">${e(typeof v==="number"?fmt(v):v)}</td>`).join("")}<td class="t">${w.d}</td><td class="t">${fmt(w.h)}</td></tr>`).join("")}
<tr class="sum"><td colspan="2" style="text-align:left;padding-left:4px">Итого, человек</td>${M.sum.people.map(v=>`<td>${v||""}</td>`).join("")}<td>${M.sum.d}</td><td></td></tr>
<tr class="sum"><td colspan="2" style="text-align:left;padding-left:4px">Итого, часов</td>${M.sum.hours.map(v=>`<td>${v?fmt(v):""}</td>`).join("")}<td></td><td>${fmt(M.sum.h)}</td></tr>
</tbody></table><div class="leg">Обозначения: ${M.legend.map(([t,n])=>`${e(t)} — ${e(n)}`).join(", ")}; число — отработано часов.</div><div class="leg">${e(M.by)}</div></body></html>`
  }
  async function exportMonth(kind,btn){
   try{companyName=String((await irProject.company?.get?.())?.name||"").trim()}catch{}
   const M=sheetModel();if(!M.rows.length){alert(`За ${M.month.toLowerCase()} в табеле никого нет.`);return}
   const t=btn.textContent;btn.disabled=true;btn.textContent="Выгружаю…";
   try{const r=kind==="pdf"?await irProject.ai.invoke("ai-documents:exec-export",{format:"pdf",name:M.fileName,html:sheetHtml(M)}):await irProject.ai.invoke("ai-settings:timesheet-excel",M);
    if(r)btn.textContent="✓ Выгружено"}
   catch(e){(window.irErrorBox||alert)(window.irErrText?irErrText(e):String(e?.message||e))}
   finally{setTimeout(()=>{btn.disabled=false;btn.textContent=t},r0())}
  }
  const r0=()=>1800;let companyName="";
  const stOpts=v=>Object.entries(ST).map(([k,s])=>`<option value="${k}"${k===v?" selected":""}>${s.n}</option>`).join("");
  function dialogHtml(){return`<dialog id="tsDialog" class="ts-dialog"><form id="tsForm" novalidate autocomplete="off"><div class="ts-form-head"><h2 id="tsTitle">Табель</h2><button type="button" class="ts-x" id="tsX">×</button></div>
   <label class="ts-date">Дата<input type="date" name="date" required></label><div class="ts-rows" id="tsRows"></div>
   <div class="ts-add"><input id="tsNew" list="tsWorkers" placeholder="Добавить работника (ФИО)"><button type="button" id="tsAdd">Добавить</button><span></span><span class="ts-allh">Всем<input id="tsAllH" inputmode="decimal" value="${fmt(allH())}" aria-label="Часов всем">ч<button type="button" id="tsAll8">Поставить</button></span></div>
   <datalist id="tsWorkers">${staff.map(w=>`<option value="${esc(w.worker)}">`).join("")}</datalist>
   <div class="ts-err" id="tsErr" hidden></div><div class="actions"><button type="button" id="tsCancel">Отмена</button><button type="submit" class="primary">Сохранить</button></div></form></dialog>`}
  function wire(dayMap){
   const dlg=document.getElementById("tsDialog"),f=document.getElementById("tsForm"),box=document.getElementById("tsRows"),err=document.getElementById("tsErr");
   const rowHtml=x=>`<div class="ts-row" data-k="${esc(norm(x.worker))}"><span class="ts-rn"><b>${esc(x.worker)}</b>${x.position?`<em>${esc(x.position)}</em>`:""}</span><select data-f="status">${stOpts(x.status||"work")}</select><input data-f="hours" inputmode="decimal" value="${x.status&&x.status!=="work"?"":fmt(x.hours??allH())}" placeholder="ч"><input data-f="note" value="${esc(x.note||"")}" placeholder="Примечание"><button type="button" class="ts-rm" title="Убрать из дня">×</button><input type="hidden" data-f="worker" value="${esc(x.worker)}"><input type="hidden" data-f="position" value="${esc(x.position||"")}"></div>`;
   const bindRow=el=>{const st=el.querySelector('[data-f="status"]'),h=el.querySelector('[data-f="hours"]');st.onchange=()=>{h.disabled=st.value!=="work";if(st.value==="work"&&!h.value)h.value=fmt(allH());if(st.value!=="work")h.value=""};h.disabled=st.value!=="work";el.querySelector(".ts-rm").onclick=()=>el.remove()};
   const fill=(date,focus)=>{err.hidden=true;f.elements.date.value=date;document.getElementById("tsTitle").textContent=`Табель на ${dmy(date)}`;const day=dayMap.get(date),list=people(dayMap);
    const rowsNow=list.map(p=>day?.rows.get(p.key)||(day?null:{worker:p.worker,position:p.position,status:"work",hours:allH()})).filter(Boolean);
    if(day)for(const [k,x] of day.rows)if(!list.some(p=>p.key===k))rowsNow.push(x);
    box.innerHTML=rowsNow.length?rowsNow.map(rowHtml).join(""):`<div class="ts-none">Работников нет — добавьте ниже</div>`;box.querySelectorAll(".ts-row").forEach(bindRow);
    if(focus){const r=box.querySelector(`.ts-row[data-k="${CSS.escape(focus)}"]`);if(r){r.classList.add("hl");r.querySelector('[data-f="status"]').focus()}}};
   const open=(date,focus)=>{fill(date,focus);dlg.showModal()};
   f.elements.date.onchange=()=>{if(f.elements.date.value)fill(f.elements.date.value)};
   app.querySelectorAll("[data-day]").forEach(b=>b.onclick=()=>open(b.dataset.day));
   app.querySelectorAll("[data-cell]").forEach(c=>c.onclick=()=>{const d=c.dataset.cell,k=c.dataset.w,day=dayMap.get(d);open(d,k);
    if(day&&!day.rows.get(k)){const p=people(dayMap).find(x=>x.key===k);if(p){box.querySelector(".ts-none")?.remove();box.insertAdjacentHTML("beforeend",rowHtml({...p,status:"work",hours:allH()}));const r=box.lastElementChild;bindRow(r);r.classList.add("hl")}}});
   document.getElementById("tsAdd").onclick=()=>{const v=String(document.getElementById("tsNew").value||"").trim();if(!v)return;if(box.querySelector(`.ts-row[data-k="${CSS.escape(norm(v))}"]`))return;const p=staff.find(w=>norm(w.worker)===norm(v));box.querySelector(".ts-none")?.remove();box.insertAdjacentHTML("beforeend",rowHtml({worker:p?.worker||v,position:p?.position||"",status:"work",hours:allH()}));bindRow(box.lastElementChild);document.getElementById("tsNew").value=""};
   // «сколько всем ставить часы, не просто 8» (инженер 25.12.2026): своё число, запоминается на этом компьютере
   document.getElementById("tsAll8").onclick=()=>{const inp=document.getElementById("tsAllH"),v=num(inp.value);if(!(v>0&&v<=24)){err.textContent="Часы всем — от 0 до 24.";err.hidden=false;inp.focus();return}err.hidden=true;localStorage.setItem("ir-ts-allh",String(v));
    box.querySelectorAll(".ts-row").forEach(r=>{const st=r.querySelector('[data-f="status"]'),h=r.querySelector('[data-f="hours"]');if(st.value!=="work"&&st.value!=="off")return;st.value="work";h.disabled=false;h.value=fmt(v)})};
   document.getElementById("tsX").onclick=document.getElementById("tsCancel").onclick=()=>dlg.close();
   f.onsubmit=async e=>{e.preventDefault();err.hidden=true;const date=f.elements.date.value;if(!date){err.textContent="Укажите дату.";err.hidden=false;return}
    const list=[...box.querySelectorAll(".ts-row")].map(r=>{const v=k=>r.querySelector(`[data-f="${k}"]`).value;return{worker:v("worker"),position:v("position"),status:v("status"),hours:num(v("hours")),note:String(v("note")||"").trim()}});
    const bad=list.find(x=>x.status==="work"&&!(x.hours>0&&x.hours<=24));if(bad){err.textContent=`Укажите часы (от 0 до 24): ${bad.worker}.`;err.hidden=false;return}
    if(!list.length&&dayMap.get(date)&&!await irConfirm(`Убрать табель за ${dmy(date)} целиком?`))return;
    if(!list.length&&dayMap.get(date)){for(const id of dayMap.get(date).ids)await api.remove(id)}else await saveDay(api,dayMap,date,list);
    dlg.close();await reload()};
  }
  async function reload(){rows=await api.list().catch(()=>[]);draw()}
  draw();
 }
 window.irTimesheet={page,byDate,saveDay,ST,SEC,TYPE};
 window.irTimesheetPage=page;
})();
