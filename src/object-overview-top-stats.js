"use strict";
(()=>{
 const arr=v=>Array.isArray(v)?v:[];
 const num=v=>{const n=Number(String(v??"").trim().replace(/\s/g,"").replace(",","."));return Number.isFinite(n)?n:0};
 const norm=v=>String(v??"").trim().toLowerCase().replace(/\s+/g," ");
 const esc=v=>String(v??"").replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
 const clamp=(v,min,max)=>Math.max(min,Math.min(max,v));
 const objectId=()=>{const m=(location.hash||"").match(/^#?\/objects\/object\/(\d+)$/);return m?m[1]:""};
 const record=r=>({id:r.id,...(r.data||r)});
 function markTotal(x){const d=x?.data||x||{},raw=d.total_value??d.total_volume;if(raw!==undefined&&raw!==null&&String(raw).trim()!=="")return num(raw);return num(d.qty??d.count)*num(d.unit_volume??d.volume_one)}
 function reportVolume(w){const raw=w?.volume??w?.total_volume,q=num(w?.qty??w?.count??w?.quantity),hasMark=Boolean(String(w?.mark_id||w?.mark||"").trim());if(raw!==undefined&&raw!==null&&String(raw).trim()!==""){const v=num(raw);return v||(!hasMark?q:0)}const uv=num(w?.unit_volume??w?.volume_one);return uv?q*uv:(!hasMark?q:0)}
 function meta(workTypes,marks){return new Map(arr(workTypes).map(r=>{const d=r.data||{},id=String(r.id),service=d.accounting_type==="service"||norm(d.unit)==="услуга",explicitMarked=d.has_marks===true||["installation","fabrication"].includes(d.work_category),hasMarks=!service&&(explicitMarked||(!d.work_category&&d.has_marks!==false&&(norm(d.work_type||r.title).includes("монтаж")||norm(d.work_type||r.title).includes("изготов")||arr(marks).some(m=>String(m.data?.work_type_id||"")===id))));return[id,{id,service,hasMarks,planned:num(d.planned_volume??d.plan_volume)}]}))}
 function completion(workTypes,marks,reports){
  const wt=meta(workTypes,marks),plans=new Map(),facts=new Map(),serviceDone=new Set();
  for(const [id,w] of wt)if(!w.service&&!w.hasMarks&&w.planned>0)plans.set(id,w.planned);
  for(const r of arr(marks)){const d=r.data||{},id=String(d.work_type_id||"");if(id&&!wt.get(id)?.service)plans.set(id,(plans.get(id)||0)+markTotal(r))}
  for(const raw of arr(reports)){const d=record(raw);for(const w of arr(d.items||d.works)){const id=String(w.work_type_id||"");if(!id)continue;const m=wt.get(id),service=m?.service||w.accounting_type==="service"||w.is_service===true||norm(w.unit)==="услуга";if(service){const done=w.completed===true||w.service_completed===true||["done","выполнено"].includes(norm(w.status));if(done)serviceDone.add(id);continue}const v=reportVolume(w);if(v>0)facts.set(id,(facts.get(id)||0)+v)}}
  const percentages=[];
  for(const [id,w] of wt){if(w.service){percentages.push(serviceDone.has(id)?100:0);continue}const plan=plans.get(id)||0;if(plan>0)percentages.push(clamp((facts.get(id)||0)/plan*100,0,100))}
  return percentages.length?Math.round(percentages.reduce((s,x)=>s+x,0)/percentages.length):0;
 }
 function averages(reports){
  const all=arr(reports).map(record),n=all.length;
  if(!n)return{people:0,workers:0,responsible:0,equipment:0,days:0};
  let workers=0,responsible=0,equipment=0;
  for(const d of all){
   const workerRows=arr(d.workers).length?arr(d.workers):arr(d.people);
   const responsibleRows=arr(d.responsible).length?arr(d.responsible):arr(d.responsibles);
   workers+=workerRows.reduce((s,x)=>s+num(x?.count??x?.qty),0);
   responsible+=responsibleRows.reduce((s,x)=>{
    const count=num(x?.count??x?.qty);
    return s+(count>0?count:(String(x?.name||x?.role||"").trim()?1:0));
   },0);
   equipment+=arr(d.equipment).reduce((s,x)=>s+num(x?.count??x?.qty),0);
  }
  // The displayed total must equal the sum of the separately rounded
  // category averages; rounding the raw combined total can show 7 vs 6 + 2.
  const avg=v=>Math.ceil(v/n),averageWorkers=avg(workers),averageResponsible=avg(responsible);
  return{people:averageWorkers+averageResponsible,workers:averageWorkers,responsible:averageResponsible,equipment:avg(equipment),days:n};
 }
 const ring=pct=>`<div class="oos-ring" style="--p:${clamp(pct,0,100)}"><div><b>${pct}%</b><span>выполнено</span></div></div>`;
 const peopleIcon='<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="8" cy="8" r="3"/><circle cx="17" cy="9" r="2.5"/><path d="M3 20v-2.2A4.8 4.8 0 0 1 7.8 13h.4a4.8 4.8 0 0 1 4.8 4.8V20M14 14.5c.7-.7 1.7-1.1 2.8-1.1h.3A3.9 3.9 0 0 1 21 17.3V20"/></svg>';
 const equipmentIcon='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 17v-3h12v3M14 17v-6h4l3 3.5V17M2 17h19M12 14 5 4.5M5 4.5V10M4 10.5h2"/><circle cx="6" cy="18.5" r="1.6"/><circle cx="17.5" cy="18.5" r="1.6"/></svg>';
 const weatherCache=new Map();
 const weatherCodes={0:["Ясно","☀"],1:["Преим. ясно","🌤"],2:["Переменная облачность","⛅"],3:["Пасмурно","☁"],45:["Туман","🌫"],48:["Туман","🌫"],51:["Морось","🌦"],53:["Морось","🌦"],55:["Морось","🌦"],61:["Дождь","🌧"],63:["Дождь","🌧"],65:["Сильный дождь","🌧"],71:["Снег","🌨"],73:["Снег","🌨"],75:["Сильный снег","🌨"],80:["Ливень","🌧"],81:["Ливень","🌧"],82:["Сильный ливень","🌧"],95:["Гроза","⛈"],96:["Гроза","⛈"],99:["Гроза","⛈"]};
 async function loadWeather(address){
  const addr=String(address||"").trim();if(!addr)return{error:true};
  const cached=weatherCache.get(addr);if(cached&&Date.now()-cached.cachedAt<1800000)return cached;
  try{
   let loc=/варваринск|варваринка/i.test(addr)?{latitude:52.945736,longitude:62.125258,name:"Варваринское",country_code:"KZ"}:null;
   if(!loc){
    const clean=x=>String(x||"").replace(/^(республика\s+казахстан|республика|рк|город|г\.?|село|с\.?|поселок|п\.?|аул|а\.?|станция|ст\.?)\s*/i,"").replace(/\s+(область|обл\.?|район|р-н)$/i,"").trim();
    const parts=addr.split(",").map(x=>x.trim()).filter(Boolean),candidates=[];
    for(const x of parts.slice().reverse()){const q=clean(x);if(q&&q.length>2&&!/^(казахстан|kazakhstan)$/i.test(q)&&!/^\d/.test(q))candidates.push(q)}
    candidates.push(addr);
    for(const q of [...new Set(candidates)]){
     const g=await fetch("https://geocoding-api.open-meteo.com/v1/search?count=5&language=ru&format=json&countryCode=KZ&name="+encodeURIComponent(q),{cache:"no-store"});
     if(!g.ok)continue;const gj=await g.json(),list=arr(gj.results);loc=list.find(x=>String(x.country_code||"").toUpperCase()==="KZ")||list[0]||null;if(loc)break;
    }
   }
   if(!loc)throw new Error("location_not_found");
   const w=await fetch("https://api.open-meteo.com/v1/forecast?latitude="+encodeURIComponent(loc.latitude)+"&longitude="+encodeURIComponent(loc.longitude)+"&current=temperature_2m,weather_code,wind_speed_10m,precipitation&wind_speed_unit=ms&timezone=auto&forecast_days=1",{cache:"no-store"});
   if(!w.ok)throw new Error("weather_failed");const j=await w.json(),wc=weatherCodes[j.current?.weather_code]||["Погода","☀"],out={cachedAt:Date.now(),place:loc.name||"",temp:Math.round(num(j.current?.temperature_2m)),text:wc[0],icon:wc[1],wind:num(j.current?.wind_speed_10m).toFixed(1),precip:num(j.current?.precipitation).toFixed(1)};weatherCache.set(addr,out);return out;
  }catch{return{error:true}}
 }
 // Новое оформление сводки (инженер 03.12.2026, образец «2-svodka» вариант 2): одна полоса из четырёх показателей.
 const wsvg=b=>`<svg viewBox="0 0 24 24" aria-hidden="true">${b}</svg>`;
 const weatherIcons={sun:wsvg('<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>'),cloud:wsvg('<path d="M6 18h11a4 4 0 0 0 .4-8A6 6 0 0 0 6.2 9.1 4.5 4.5 0 0 0 6 18z"/>'),rain:wsvg('<path d="M6 15h11a4 4 0 0 0 .4-8A6 6 0 0 0 6.2 6.1 4.5 4.5 0 0 0 6 15zM8 18l-1 3M13 18l-1 3M18 18l-1 3"/>'),snow:wsvg('<path d="M6 14h11a4 4 0 0 0 .4-8A6 6 0 0 0 6.2 5.1 4.5 4.5 0 0 0 6 14z"/><path d="M8 18h.01M12 20h.01M16 18h.01M10 22h.01M14 22h.01"/>'),storm:wsvg('<path d="M6 15h11a4 4 0 0 0 .4-8A6 6 0 0 0 6.2 6.1 4.5 4.5 0 0 0 6 15z"/><path d="m12 15-2 4h4l-2 4"/>'),fog:wsvg('<path d="M4 10h16M3 14h18M6 18h12M7 6h10"/>')};
 const checkIcon=wsvg('<path d="m5 12 4.5 4.5L19 7"/>');
 function weatherHtml(w,address){
  if(!w)return`<section class="oos-card oos-weather ovd-cell"><div class="oos-icon weather">${weatherIcons.cloud}</div><div class="oos-copy oos-weather-loading"><span>Погода</span><b class="oos-value">…</b></div></section>`;
  if(w.error)return`<section class="oos-card oos-weather ovd-cell"><div class="oos-icon weather">${weatherIcons.cloud}</div><div class="oos-copy"><span>Погода</span><b class="oos-value">—</b><small>${esc(address?"Нет данных по адресу":"Адрес не указан")}</small></div></section>`;
  const kind=/ясно/i.test(w.text)?"sun":/гроз/i.test(w.text)?"storm":/снег/i.test(w.text)?"snow":/дожд|ливень|морось/i.test(w.text)?"rain":/туман/i.test(w.text)?"fog":/облач|пасмур/i.test(w.text)?"cloud":"sun";
  const wind=Number(w.wind)||0,windTone=wind>=15?" danger":wind>=10?" warn":"";
  return`<section class="oos-card oos-weather ovd-cell oos-weather-${kind}"><div class="oos-icon weather ${kind}">${weatherIcons[kind]}</div><div class="oos-copy"><span>${esc(w.text)} · <em class="ovd-wind${windTone}">ветер ${esc(String(w.wind).replace(".",","))} м/с</em></span><b class="oos-value">${w.temp>0?"+":""}${w.temp}°</b></div></section>`;
 }
 async function renderOnce(){
  const oid=objectId();if(!oid)return true;
  const app=document.getElementById("app"),dashboard=app?.querySelector(".object-overview-dashboard");if(!app||!dashboard)return false;
  app.querySelector(".object-overview-top-stats")?.remove();
  const root=irProject.data.forObject(oid),[workTypes,marks,reports,object]=await Promise.all([root.section("work-types").list().catch(()=>[]),root.section("marks").list().catch(()=>[]),root.section("reports").list().catch(()=>[]),irProject.data.objects.get(oid).catch(()=>null)]);
  if(objectId()!==String(oid))return true;
  const pct=completion(workTypes,marks,reports),avg=averages(reports),wrap=document.createElement("div");wrap.className="object-overview-top-stats";
  const address=object?.address||"";wrap.classList.add("ovd-strip");wrap.innerHTML=`<section class="oos-card oos-progress ovd-cell"><div class="oos-icon progress">${checkIcon}</div><div class="oos-copy"><span>Выполнено</span><div class="ovd-pct"><b class="oos-value">${pct} %</b><i class="ovd-bar"><em style="width:${clamp(pct,0,100)}%"></em></i></div></div></section><section class="oos-card ovd-cell"><div class="oos-icon people">${peopleIcon}</div><div class="oos-copy"><span>Люди в среднем</span><b class="oos-value">${avg.people}<em>чел.</em></b><small>Работники: ${avg.workers} · Ответственные: ${avg.responsible}</small></div></section><section class="oos-card ovd-cell"><div class="oos-icon equipment">${equipmentIcon}</div><div class="oos-copy"><span>Техника в среднем</span><b class="oos-value">${avg.equipment}<em>ед.</em></b><small>По ${avg.days} ${avg.days===1?"отчёту":"отчётам"}</small></div></section>${weatherHtml(null,address)}`;
  dashboard.insertAdjacentElement("beforebegin",wrap);
  const weather=await loadWeather(address);if(objectId()===String(oid)&&wrap.isConnected){const card=wrap.querySelector(".oos-weather");if(card)card.outerHTML=weatherHtml(weather,address)}
  return true;
 }
 let token=0;
 function schedule(){const mine=++token;let tries=0;const run=async()=>{if(mine!==token)return;try{const done=await renderOnce();if(done)return}catch(e){console.error("object overview top stats",e)}if(++tries<30)setTimeout(run,120)};setTimeout(run,20)}
 window.addEventListener("hashchange",schedule);
 schedule();
})();