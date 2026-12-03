"use strict";
(()=>{
 const q=(s,r=document)=>r.querySelector(s),qa=(s,r=document)=>[...r.querySelectorAll(s)];
 const sleep=ms=>new Promise(r=>setTimeout(r,ms));
 function closeMarks(except){qa(".mark-results").forEach(x=>{if(x!==except)x.hidden=true})}
 function syncMarkGate(row){const wt=q('[name="work_type_id"]',row),code=q('[name="project_code"]',row),search=q('[name="mark_search"]',row),box=q('.mark-results',row);if(!wt||!code||!search)return;const ready=Boolean(wt.value&&String(code.value||"").trim());search.disabled=!ready;search.placeholder=ready?"Поиск по марке или наименованию…":"Сначала выберите вид работы и шифр проекта";if(!ready){if(box)box.hidden=true;search.value="";const mid=q('[name="mark_id"]',row);if(mid)mid.value=""}}
 function workOptionLabels(row){const wt=q('[name="work_type_id"]',row);if(!wt)return;qa('option',wt).forEach(opt=>{if(!opt.value)return;const parts=String(opt.textContent||"").split(' · ');if(parts.length<3)return;const unit=parts.pop(),code=parts.pop(),name=parts.join(' · ').trim();opt.textContent=code?`${name} · ${code}`:name})}
 function volumeLabel(unit){const u=String(unit||"").trim(),kind=window.irMeasure?.meta?.(u)?.kind||"other",base=kind==="mass"?"Вес":kind==="area"?"Общая площадь":kind==="volume"?"Общий объём":kind==="length"?"Общая длина":kind==="count"?"Количество":"Объём";return u?`${base}, ${u}`:base}
 function syncVolumeLabel(row){const label=q('.rw-volume',row),unit=q('[name="unit"]',row)?.value||"";if(!label)return;const text=[...label.childNodes].find(n=>n.nodeType===3);if(text)text.nodeValue=volumeLabel(unit)}
 function lockCompletedMarks(row){const box=q('.mark-results',row);if(!box)return;qa('button[data-mid]',box).forEach(btn=>{const info=q('i',btn)?.textContent||"",m=info.match(/Ост\.\s*([-+]?\d+(?:[.,]\d+)?)/i);if(!m)return;const left=Number(m[1].replace(',','.'));if(Number.isFinite(left)&&left<=0){btn.disabled=true;btn.dataset.irComplete="1";btn.classList.remove('mark-result-left','mark-result-partial');btn.classList.add('mark-result-done');btn.title='Марка смонтирована на 100% и больше недоступна для выбора'}})}
 function polishRow(row){workOptionLabels(row);syncVolumeLabel(row);lockCompletedMarks(row)}
 async function copyWorkRow(src){const add=q('[data-add="works"]');if(!add)return;const wt=q('[name="work_type_id"]',src)?.value||"",mid=q('[name="mark_id"]',src)?.value||"",qty=q('[name="qty"]',src)?.value||"",serviceCompleted=q('[name="service_completed"]',src)?.value||"1";add.click();await sleep(0);const rows=qa('.work-row'),dst=rows[rows.length-1];if(!dst||dst===src)return;const dwt=q('[name="work_type_id"]',dst);if(dwt){dwt.value=wt;dwt.dispatchEvent(new Event("change",{bubbles:true}))}await sleep(0);syncMarkGate(dst);polishRow(dst);if(mid){const search=q('[name="mark_search"]',dst),box=q('.mark-results',dst);if(search&&!search.disabled){search.focus();await sleep(0);lockCompletedMarks(dst);const btn=box?.querySelector(`[data-mid="${CSS.escape(mid)}"]`);if(btn&&!btn.disabled)btn.click()}}const dqty=q('[name="qty"]',dst);if(dqty){dqty.value=qty;dqty.dispatchEvent(new Event("input",{bubbles:true}))}const dservice=q('[name="service_completed"]',dst);if(dservice)dservice.value=serviceCompleted}
 function normalizeWind(form){const input=q('[name="wind"]',form);if(!input||input.dataset.windReady)return;input.dataset.windReady="1";input.value=String(input.value||"").replace(/\s*(?:м\s*\/\s*с|m\s*\/\s*s)\s*$/i,"").trim();input.placeholder="Например: 5";input.inputMode="decimal";const label=input.closest('label'),text=label&&[...label.childNodes].find(n=>n.nodeType===3);if(text)text.nodeValue="Ветер, м/с"}
 // Новый отчёт (инженер 03.12.2026): сегодняшняя дата и погода по адресу объекта (Open-Meteo) — температура, ветер; поля остаются редактируемыми.
 const weatherGeo=new Map(),weatherNow=new Map();
 const localDay=(d=new Date())=>`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;
 const weatherWord=c=>{c=Number(c);return c<=1?"Ясно":c<=3?"Облачно":c===45||c===48?"Туман":c>=95?"Гроза":(c>=71&&c<=77)||c===85||c===86?"Снег":"Дождь"};
 async function geoFor(address){
  const addr=String(address||"").trim();if(!addr)return null;if(weatherGeo.has(addr))return weatherGeo.get(addr);
  let loc=/варваринск|варваринка/i.test(addr)?{latitude:52.945736,longitude:62.125258}:null;
  if(!loc){const clean=x=>String(x||"").replace(/^(республика\s+казахстан|республика|рк|город|г\.?|село|с\.?|поселок|посёлок|п\.?|аул|а\.?|станция|ст\.?)\s*/i,"").replace(/\s+(область|обл\.?|район|р-н)$/i,"").trim();
   const cands=[];for(const x of addr.split(",").map(x=>x.trim()).filter(Boolean).reverse()){const c=clean(x);if(c.length>2&&!/^(казахстан|kazakhstan)$/i.test(c)&&!/^\d/.test(c)&&!/^(ул|улица|пр|пр-т|проспект|мкр|микрорайон|д|дом|кв|уч|участок)\.?\s/i.test(c))cands.push(c)}cands.push(addr);
   for(const name of [...new Set(cands)]){try{const r=await fetch("https://geocoding-api.open-meteo.com/v1/search?count=5&language=ru&format=json&countryCode=KZ&name="+encodeURIComponent(name),{cache:"no-store"});if(!r.ok)continue;const list=(await r.json()).results||[];loc=list[0]||null;if(loc)break}catch{}}}
  if(loc)weatherGeo.set(addr,loc);return loc;
 }
 async function weatherFor(address,day){
  const key=address+"|"+day,hit=weatherNow.get(key);if(hit&&Date.now()-hit.at<1800000)return hit;
  const loc=await geoFor(address);if(!loc)return null;
  const base="https://api.open-meteo.com/v1/forecast?latitude="+encodeURIComponent(loc.latitude)+"&longitude="+encodeURIComponent(loc.longitude)+"&wind_speed_unit=ms&timezone=auto";
  let w=null;
  if(day===localDay()){const r=await fetch(base+"&current=temperature_2m,weather_code,wind_speed_10m&forecast_days=1",{cache:"no-store"});if(r.ok){const c=(await r.json()).current||{};w={temp:c.temperature_2m,code:c.weather_code,wind:c.wind_speed_10m}}}
  else{const r=await fetch(base+"&hourly=temperature_2m,weather_code,wind_speed_10m&start_date="+day+"&end_date="+day,{cache:"no-store"});if(r.ok){const h=(await r.json()).hourly||{},i=Math.max(0,(h.time||[]).findIndex(t=>/T12:00/.test(t)));w={temp:h.temperature_2m?.[i],code:h.weather_code?.[i],wind:h.wind_speed_10m?.[i]}}}
  if(!w||!Number.isFinite(Number(w.temp)))return null;
  const out={at:Date.now(),text:weatherWord(w.code),temp:Math.round(Number(w.temp)),wind:Math.round(Number(w.wind)*10)/10};weatherNow.set(key,out);return out;
 }
 function autoWeather(form){
  if(form.dataset.autoWeather||!/\/reports\/new(?:$|[?/])/.test(location.hash))return;
  const date=q('[name="date"]',form),weather=q('[name="weather"]',form),temp=q('[name="temperature"]',form),wind=q('[name="wind"]',form);
  if(!date||!weather||!temp||!wind)return;form.dataset.autoWeather="1";
  date.value=localDay();
  let filling=false;const touched=new Set();[weather,temp,wind].forEach(el=>{const mark=()=>{if(!filling)touched.add(el)};el.addEventListener("input",mark);el.addEventListener("change",mark)});
  const oid=(location.hash.match(/\/objects\/object\/([^/]+)/)||[])[1];
  const fill=async()=>{const day=date.value;if(!oid||!day)return;try{const o=await irProject.data.objects.get(oid),w=await weatherFor(String(o?.address||"").trim(),day);if(!w||!form.isConnected||date.value!==day)return;
   if(!touched.has(weather)){filling=true;weather.value=w.text;try{weather.dispatchEvent(new Event("change",{bubbles:true}))}finally{filling=false}}
   if(!touched.has(temp))temp.value=String(w.temp);
   if(!touched.has(wind))wind.value=String(w.wind);}catch(e){console.warn("report weather",e)}};
  date.addEventListener("change",fill);fill();
 }
 function enhance(form){normalizeWind(form);autoWeather(form);const worksSection=qa('.report-form-section',form).find(s=>q('h2',s)?.textContent.trim()==='Выполненные работы'),hint=worksSection&&q('.rfs-head p',worksSection);if(hint)hint.textContent='Монтаж и изготовление — по маркам; другие работы — по объёму; услуги — выполнено / не выполнено';qa('.work-row',form).forEach(row=>{polishRow(row);if(row.dataset.irTools)return;row.dataset.irTools="1";syncMarkGate(row);const wt=q('[name="work_type_id"]',row),search=q('[name="mark_search"]',row),box=q('.mark-results',row);wt?.addEventListener("change",()=>setTimeout(()=>{syncMarkGate(row);polishRow(row)},0));if(search&&box){search.addEventListener("pointerdown",()=>{search.dataset.wasOpen=box.hidden?"0":"1"});search.addEventListener("click",e=>{if(search.disabled)return;if(search.dataset.wasOpen==="1"){box.hidden=true;e.stopPropagation()}})}const remove=q('.row-remove',row);if(remove&&!q('.work-copy',row)){const b=document.createElement('button');b.type='button';b.className='work-copy';b.title='Копировать выполненную работу';b.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="8" y="8" width="11" height="11" rx="2"></rect><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"></path></svg>';b.onclick=()=>copyWorkRow(row);remove.insertAdjacentElement('beforebegin',b)}})}
 function run(){const form=q('#dailyReportForm');if(form)enhance(form)}
 document.addEventListener('pointerdown',e=>{if(!e.target.closest('.mark-picker'))closeMarks()},true);document.addEventListener('click',e=>{if(e.target.closest('.mark-result-done[disabled],[data-ir-complete="1"]')){e.preventDefault();e.stopImmediatePropagation()}},true);document.addEventListener('keydown',e=>{if(e.key==='Escape')closeMarks()});
 let t=0;new MutationObserver(()=>{clearTimeout(t);t=setTimeout(run,0)}).observe(document.getElementById('app')||document.body,{subtree:true,childList:true});window.addEventListener('hashchange',()=>setTimeout(run,0));run();
})();