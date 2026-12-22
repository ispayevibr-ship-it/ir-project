"use strict";
(()=>{
 const q=(s,r=document)=>r.querySelector(s),qa=(s,r=document)=>[...r.querySelectorAll(s)],arr=v=>Array.isArray(v)?v:[],esc=v=>String(v??"").replace(/[&<>\"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
 const route=()=>{const h=location.hash;let m=h.match(/^#?\/objects\/object\/(\d+)\/reports\/new$/);if(m)return{oid:m[1],mode:"new",rid:""};m=h.match(/^#?\/objects\/object\/(\d+)\/reports\/(\d+)\/edit$/);if(m)return{oid:m[1],mode:"edit",rid:m[2]};m=h.match(/^#?\/objects\/object\/(\d+)\/reports\/(\d+)$/);if(m)return{oid:m[1],mode:"view",rid:m[2]};return null};
 const tabScope=()=>window.name?.startsWith("ir-tab-")?window.name+"-":"";
 const pendingKey=oid=>`ir-report-extra-pending-${tabScope()}${oid}`,api=oid=>irProject.data.forObject(oid).section("reports");
 const summaryText=x=>{if(typeof x==="string")return x;if(x?.text)return String(x.text);const parts=[];if(x?.name||x?.point)parts.push(String(x.name||x.point));if(x?.work||x?.stage)parts.push(String(x.work||x.stage));if(x?.percent!==""&&x?.percent!=null)parts.push(`${x.percent}% завершено`);else if(x?.progress!==""&&x?.progress!=null)parts.push(`${x.progress}% завершено`);return parts.join(" — ")};
 window.irReportActivityPreview=r=>{
   const summaries=arr(r?.daily_summary).map(summaryText).map(s=>String(s||"").trim()).filter(Boolean);
   if(summaries.length)return{kind:"summary",label:"Сводка за день",lines:summaries};
   const notes=[r?.note,r?.extra].map(s=>String(s||"").trim()).filter(Boolean);
   const additional=arr(r?.additional_works).map(x=>{
    const name=String(x?.name||x?.work||"").trim(),volume=String(x?.volume??"").trim(),qty=volume||String(x?.qty??x?.count??"").trim(),unit=String(x?.unit||"").trim();
    return[name,qty?[qty,unit].filter(Boolean).join(" "):""].filter(Boolean).join(" · ")
   }).filter(Boolean);
   if(notes.length||additional.length)return{kind:"additional",label:"Дополнительная информация / работы",lines:[...notes,...additional]};
   return{kind:"empty",label:"Работы",lines:["Работы не проводились"]}
  };
  const summaryRow=x=>`<div class="dynamic-row daily-summary-row"><label>Сводка<textarea name="summary_text" rows="2" placeholder="Например: Конвейер 1 — укрупнительная сборка завершена на 75%">${esc(summaryText(x))}</textarea></label><button type="button" class="row-remove" title="Удалить">×</button></div>`;
 const newExtraId=()=>["EW",Date.now().toString(36),Math.random().toString(36).slice(2,10)].join("-");
 const extraId=(entry,rid,index)=>String(entry?.id||entry?.work_id||((rid&&index>=0)?"EW-"+rid+"-"+(index+1):newExtraId()));
 const extraAct=x=>x?.signed_act?.path?x.signed_act:null;
 const extraRow=(x={},reportId="",index=-1)=>`<div class="dynamic-row additional-work-row" data-extra-id="${esc(extraId(x,reportId,index))}" data-extra-act="${esc(JSON.stringify(extraAct(x)))}"><label>Наименование<input name="additional_name" value="${esc(x?.name||"")}" placeholder="Наименование работы"></label><label>Количество<input name="additional_qty" inputmode="decimal" value="${esc(x?.qty??x?.count??"")}" placeholder="0"></label><label>Ед. измерения<input name="additional_unit" list="irAdditionalUnits" value="${esc(x?.unit||"")}" placeholder="тн, м2, м3, шт..."></label><label>Объём<input name="additional_volume" inputmode="decimal" value="${esc(x?.volume??"")}" placeholder="0"></label><button type="button" class="row-remove" title="Удалить">×</button></div>`;
 function copyData(oid){try{const x=JSON.parse(sessionStorage.getItem(`ir-report-copy-${tabScope()}${oid}`)||"null");return x?.data||x||{}}catch{return{}}}
 async function initial(r){if(r.mode==="edit"){const rec=await api(r.oid).get(r.rid).catch(()=>null);return rec?.data||{}}return r.mode==="new"?copyData(r.oid):{}}
 function renumber(form){qa('.report-form-section .rfs-head>span',form).forEach((n,i)=>n.textContent=String(i+1).padStart(2,'0'))}
 function collect(form){return{daily_summary:qa('.daily-summary-row',form).map(row=>({text:q('[name="summary_text"]',row)?.value.trim()||""})).filter(x=>x.text),additional_works:qa('.additional-work-row',form).map(row=>({id:row.dataset.extraId||newExtraId(),signed_act:(()=>{try{return JSON.parse(row.dataset.extraAct||"null")}catch{return null}})(),name:q('[name="additional_name"]',row)?.value.trim()||"",qty:q('[name="additional_qty"]',row)?.value.trim()||"",unit:q('[name="additional_unit"]',row)?.value.trim()||"",volume:q('[name="additional_volume"]',row)?.value.trim()||""})).filter(x=>x.name||x.qty||x.unit||x.volume)}}
 function wireRows(section,type){if(section.dataset.rowsWired==="1")return;section.dataset.rowsWired="1";section.addEventListener('click',e=>{const add=e.target.closest('[data-extra-add]');if(add&&section.contains(add)){e.preventDefault();e.stopPropagation();const list=q('.dynamic-list',section);if(list)list.insertAdjacentHTML('beforeend',type==='summary'?summaryRow({}):extraRow({id:newExtraId()}));return}const remove=e.target.closest('.row-remove');if(remove&&section.contains(remove)){e.preventDefault();e.stopPropagation();remove.closest('.dynamic-row')?.remove()}})}

 // «＋ Марки»: выбранные марки ведомости — текстом в сводку и доп. информацию, строками в доп. работы (инженер 22.12.2026).
 // Монтаж по ведомости от этого не меняется: он считается только по «Выполненным работам».
 const num=v=>{const n=Number(String(v??"").replace(/\s/g,"").replace(",","."));return Number.isFinite(n)?n:0};
 const norm=v=>String(v??"").trim().toLowerCase().replace(/\s+/g," ");
 const isTonne=u=>/^(т|тн|тонн[аы]?)\.?$/.test(norm(u));
 const showQty=v=>num(v).toLocaleString("ru-RU",{maximumFractionDigits:3});
 const showVolume=(v,unit)=>num(v).toLocaleString("ru-RU",{minimumFractionDigits:isTonne(unit)?3:0,maximumFractionDigits:3});
 const markName=m=>[m.mark,m.name].filter(Boolean).join(" ");
 function markText(m){
  if(!m.count)return markName(m);
  return markName(m)+" — "+showQty(m.count)+" шт"+(m.each?", "+showVolume(m.count*m.each,m.unit)+" "+(isTonne(m.unit)?"т":m.unit):"");
 }
 async function loadMarks(oid){
  const root=irProject.data.forObject(oid),[types,rows]=await Promise.all([root.section("work-types").list(),root.section("marks").list()]);
  const byType=new Map(arr(types).map(t=>[String(t.id),{id:String(t.id),name:String(t.data?.work_type||t.title||""),code:String(t.data?.project_code||""),unit:String(t.data?.unit||"")}]));
  const marks=arr(rows).map(r=>{const d=r.data||{},type=byType.get(String(d.work_type_id||""));return{id:String(r.id),mark:String(d.mark||r.title||"").trim(),name:String(d.name||"").trim(),total:num(d.qty??d.count),each:num(d.unit_volume??d.volume_one),unit:String(d.unit||type?.unit||"").trim(),type:type?.id||""}}).filter(m=>m.mark);
  marks.sort((a,b)=>a.mark.localeCompare(b.mark,"ru",{numeric:true}));
  return{marks,types:[...byType.values()].filter(t=>marks.some(m=>m.type===t.id))}
 }
 const MARKS_SHOWN=200;
 async function pickMarks(oid){
  let data;try{data=await loadMarks(oid)}catch(e){alert("Не удалось открыть ведомость марок: "+(window.irErrText?.(e)||e?.message||e));return[]}
  const {marks,types}=data,chosen=new Map();
  // Одна марка бывает и в изготовлении, и в монтаже — сначала показан монтаж.
  const first=types.find(t=>norm(t.name).includes("монтаж"))||types[0];
  const typeName=t=>(window.irWorkNames?.format?.(t.name,"mount")||t.name)+(t.code?" · "+t.code:"");
  q("#markPick")?.remove();
  document.body.insertAdjacentHTML("beforeend",`<dialog id="markPick" class="finance-dialog workers-dialog"><div class="finance-form-head"><div><h2>Марки из ведомости</h2></div><button type="button" class="finance-x" data-pick-close>×</button></div>${marks.length?`${types.length>1?`<select class="mark-pick-type">${types.map(t=>`<option value="${esc(t.id)}"${t===first?" selected":""}>${esc(typeName(t))}</option>`).join("")}<option value="">Все виды работ</option></select>`:""}<input class="workers-pick-search" placeholder="Поиск: марка, наименование"><div class="report-crew-list mark-pick-list"></div>`:'<div class="finance-empty">В ведомости марок пока пусто</div>'}<div class="actions"><button type="button" data-pick-close>Отмена</button>${marks.length?'<button type="button" class="primary" data-pick-ok disabled>Вставить</button>':""}</div></dialog>`);
  const d=q("#markPick"),list=q(".mark-pick-list",d),search=q(".workers-pick-search",d),type=q(".mark-pick-type",d),ok=q("[data-pick-ok]",d);
  const byId=new Map(marks.map(m=>[m.id,m]));
  const paintOk=()=>{ok.disabled=!chosen.size;ok.textContent=chosen.size?`Вставить (${chosen.size})`:"Вставить"};
  const paint=()=>{
   const text=norm(search.value),tid=type?type.value:"",found=marks.filter(m=>(!tid||m.type===tid)&&(!text||norm(m.mark+" "+m.name).includes(text)));
   list.innerHTML=found.slice(0,MARKS_SHOWN).map(m=>`<div class="report-crew-row mark-pick-row${chosen.has(m.id)?" on":""}" data-id="${esc(m.id)}" role="checkbox" tabindex="0" aria-checked="${chosen.has(m.id)}"><span class="rc-box"></span><b>${esc(m.mark)}${m.name?` <small>${esc(m.name)}</small>`:""}</b><small>${m.total?"из "+showQty(m.total)+" шт":""}</small><input inputmode="decimal" placeholder="Кол-во" aria-label="Количество" value="${esc(chosen.get(m.id)??"")}"></div>`).join("")+(found.length>MARKS_SHOWN?`<div class="mark-pick-more">Ещё ${found.length-MARKS_SHOWN} — уточните поиск</div>`:"")||'<div class="mark-pick-more">Марки не найдены</div>';
  };
  const mark=(row,on)=>{const id=row.dataset.id,input=q("input",row);if(on)chosen.set(id,input.value.trim());else{chosen.delete(id);input.value=""}row.classList.toggle("on",on);row.setAttribute("aria-checked",String(on));paintOk()};
  if(list){
   list.addEventListener("click",e=>{const row=e.target.closest(".mark-pick-row");if(row&&!e.target.closest("input"))mark(row,!chosen.has(row.dataset.id))});
   list.addEventListener("keydown",e=>{const row=e.target.closest(".mark-pick-row");if(row&&e.target===row&&(e.key===" "||e.key==="Enter")){e.preventDefault();mark(row,!chosen.has(row.dataset.id))}});
   list.addEventListener("input",e=>{const row=e.target.closest(".mark-pick-row"),m=row&&byId.get(row.dataset.id);if(!m)return;if(m.total&&num(e.target.value)>m.total)e.target.value=showQty(m.total);mark(row,true)});
   search.oninput=paint;if(type)type.onchange=paint;paint();
  }
  return new Promise(resolve=>{
   const finish=result=>{d.close();d.remove();resolve(result)};
   d.addEventListener("cancel",e=>{e.preventDefault();finish([])});
   qa("[data-pick-close]",d).forEach(b=>b.onclick=()=>finish([]));
   if(ok)ok.onclick=()=>finish(marks.filter(m=>chosen.has(m.id)).map(m=>({...m,count:num(chosen.get(m.id))})));
   d.showModal();search?.focus();
  });
 }
 function insertText(area,text,atCaret){
  const start=atCaret?area.selectionStart:area.value.length,end=atCaret?area.selectionEnd:start,before=area.value.slice(0,start),after=area.value.slice(end);
  const put=(before&&!/\s$/.test(before)?" ":"")+text+(after&&!/^[\s.,;:)]/.test(after)?" ":"");
  area.value=before+put+after;area.focus();area.setSelectionRange(before.length+put.length,before.length+put.length);
  area.dispatchEvent(new Event("input",{bubbles:true}));
 }
 function insertMarks(section,kind,marks,last){
  const list=q(".dynamic-list",section);
  if(kind==="extra"){
   qa(".additional-work-row",list).filter(row=>qa("input",row).every(i=>!i.value.trim())).forEach(row=>row.remove());
   list.insertAdjacentHTML("beforeend",marks.map(m=>extraRow({id:newExtraId(),name:markName(m),qty:m.count?showQty(m.count):"",unit:m.unit,volume:m.count&&m.each?showVolume(m.count*m.each,m.unit):""})).join(""));
   list.dispatchEvent(new Event("input",{bubbles:true}));return
  }
  let area=last&&section.contains(last)?last:null;const atCaret=Boolean(area);
  if(!area&&kind==="note")area=q("textarea",section);
  if(!area){area=qa("textarea",section).find(a=>!a.value.trim());if(!area){list.insertAdjacentHTML("beforeend",summaryRow({}));area=[...qa("textarea",section)].pop()}}
  insertText(area,marks.map(markText).join("; "),atCaret);
 }
 function wireMarks(section,kind,oid){
  const button=q("[data-mark-insert]",section);if(!button)return;
  let last=null;section.addEventListener("focusin",e=>{if(e.target.matches("textarea"))last=e.target});
  button.addEventListener("click",async()=>{const marks=await pickMarks(oid);if(marks.length&&section.isConnected)insertMarks(section,kind,marks,last)});
 }

 // Visibility only: collapse does not clear inputs or modify saved records.
 function setupCollapsibleSections(form,mode){
  if(form.dataset.reportFoldWired==="1")return;
  const names=new Set(["Дополнительные работы","Сводка за день","Работники по должностям","Ответственные лица","Техника","Дополнительная информация"]);
  const sections=qa(".report-form-section",form).filter(s=>names.has(q(".rfs-head h2",s)?.textContent?.trim()||""));
  if(sections.length!==6)return;
  form.dataset.reportFoldWired="1";
  for(const section of sections){
   const head=q(".rfs-head",section),caption=q("h2",head)?.textContent||"раздел";
   const content=[...section.children].filter(node=>node!==head);
   const button=document.createElement("button");
   button.type="button";button.className="report-fold-toggle";
   button.setAttribute("aria-label","Свернуть или развернуть: "+caption);
   button.innerHTML='<span class="report-fold-chevron" aria-hidden="true">⌄</span>';
   const collapse=closed=>{
    section.classList.toggle("report-section-collapsed",closed);
    section.dataset.collapsed=closed?"1":"0";
    content.forEach(node=>node.hidden=closed);
    button.setAttribute("aria-expanded",String(!closed));
    button.title=(closed?"Развернуть: ":"Свернуть: ")+caption;
   };
   head.appendChild(button);
   button.addEventListener("click",()=>collapse(section.dataset.collapsed!=="1"));
   head.addEventListener("click",event=>{
    if(event.target.closest("button,a,input,select,textarea"))return;
    collapse(section.dataset.collapsed!=="1");
   });
   head.querySelectorAll("[data-add],[data-extra-add],[data-mark-insert]").forEach(add=>
    add.addEventListener("click",()=>collapse(false),true));
   collapse(mode==="new");
  }
 }

 function paintAct(section,act){const name=q('.report-act-name',section),open=q('.report-act-open',section),remove=q('.report-act-remove',section);section.dataset.actPath=act?.path||"";section.dataset.actName=act?.name||"";if(name)name.textContent=act?.name||"Документ не прикреплён";const select=q(".report-act-select",section);if(select)select.textContent=act?.path?"Заменить":"Загрузить документ";if(open)open.hidden=!act?.path;if(remove)remove.hidden=!act?.path}
 function wireAct(section,initialAct){section.dataset.originalActPath=initialAct?.path||"";paintAct(section,initialAct);q('.report-act-select',section).onclick=async()=>{const file=await irProject.reportDocuments?.selectAct?.();if(!file)return;const current=section.dataset.actPath;if(current&&current!==section.dataset.originalActPath)await irProject.reportDocuments.remove(current).catch(()=>{});paintAct(section,file)};q('.report-act-open',section).onclick=()=>irProject.reportDocuments?.open?.(section.dataset.actPath);q('.report-act-remove',section).onclick=()=>paintAct(section,null)}
 async function enhanceForm(reportData){const r=route(),form=q('#dailyReportForm');if(!r||!["new","edit"].includes(r.mode)||!form||form.dataset.extraSections==='1'||(form.dataset.extraInlineSave==='1'&&!reportData))return;const sections=qa('.report-form-section',form),info=sections.find(s=>/Дополнительная информация/i.test(q('h2',s)?.textContent||""));if(!info)return;form.dataset.extraSections='1';if(!q('#irAdditionalUnits'))document.body.insertAdjacentHTML('beforeend','<datalist id="irAdditionalUnits"><option value="тн"><option value="кг"><option value="м2"><option value="м3"><option value="м"><option value="шт"><option value="ед."></datalist>');const data=reportData&&typeof reportData==='object'?reportData:await initial(r);if(!form.isConnected||route()?.oid!==r.oid||route()?.mode!==r.mode)return;
  const extra=document.createElement('section');extra.className='report-form-section report-additional-works-section';extra.innerHTML=`<div class="rfs-head"><span></span><div><h2>Дополнительные работы</h2><p>Работы вне основной ведомости марок</p></div><button type="button" class="rfs-add" data-mark-insert="extra">＋ Марки</button><button type="button" class="rfs-add" data-extra-add>＋ Добавить работу</button></div><div class="rfs-body dynamic-list">${(arr(data.additional_works).length?arr(data.additional_works):[{}]).map((w,i)=>extraRow(r.mode==='new'?{...w,id:newExtraId(),signed_act:null}:w,r.rid,i)).join('')}</div><div class="report-act-box"><div><strong>Подтверждающий документ к ежедневному отчёту</strong><span class="report-act-name">Документ не прикреплён</span></div><div class="report-act-actions"><button type="button" class="report-act-select">Загрузить документ</button><button type="button" class="report-act-open" hidden>Открыть</button><button type="button" class="report-act-remove" hidden>Удалить</button></div></div>`;
  const summary=document.createElement('section');summary.className='report-form-section report-daily-summary-section';summary.innerHTML=`<div class="rfs-head"><span></span><div><h2>Сводка за день</h2><p>Краткие текстовые пункты за рабочий день</p></div><button type="button" class="rfs-add" data-mark-insert="summary">＋ Марки</button><button type="button" class="rfs-add" data-extra-add>＋ Добавить пункт</button></div><div class="rfs-body dynamic-list">${(arr(data.daily_summary).length?arr(data.daily_summary):[{}]).map(summaryRow).join('')}</div>`;
  info.parentNode.insertBefore(extra,info);info.parentNode.insertBefore(summary,info);wireRows(extra,'extra');wireRows(summary,'summary');wireAct(extra,r.mode==='new'?null:data.signed_act||null);q('.rfs-head',info)?.insertAdjacentHTML('beforeend','<button type="button" class="rfs-add" data-mark-insert="note">＋ Марки</button>');wireMarks(extra,'extra',r.oid);wireMarks(summary,'summary',r.oid);wireMarks(info,'note',r.oid);renumber(form);setupCollapsibleSections(form,r.mode);
  if(form.dataset.extraInlineSave!=='1')form.addEventListener('submit',()=>{if(!form.checkValidity())return;const c=collect(form),act=extra.dataset.actPath?{path:extra.dataset.actPath,name:extra.dataset.actName}:null,old=extra.dataset.originalActPath||"";sessionStorage.setItem(pendingKey(r.oid),JSON.stringify({...c,signed_act:act,delete_act:old&&old!==(act?.path||"")?old:"",targetId:r.rid||"",date:q('[name="date"]',form)?.value||""}))},true)
 }
 async function applyPending(){const r=route();if(!r||r.mode!=="view")return;const raw=sessionStorage.getItem(pendingKey(r.oid));if(!raw)return;let p;try{p=JSON.parse(raw)}catch{return sessionStorage.removeItem(pendingKey(r.oid))}const rec=await api(r.oid).get(r.rid).catch(()=>null);if(!rec)return;const d=rec.data||{};if(p.targetId&&String(p.targetId)!==String(r.rid))return;if(!p.targetId&&p.date&&String(d.date||d.report_date||"")!==String(p.date))return;await api(r.oid).update(r.rid,{record_type:rec.record_type||"item",title:rec.title||"",data:{...d,daily_summary:arr(p.daily_summary),additional_works:arr(p.additional_works),signed_act:p.signed_act||null}});if(p.delete_act)await irProject.reportDocuments?.remove?.(p.delete_act).catch(()=>{});sessionStorage.removeItem(pendingKey(r.oid))}
 function summaryHtml(items){const texts=arr(items).map(summaryText).map(x=>x.trim()).filter(Boolean);if(!texts.length)return"";return `<section class="rv-section rv-daily-summary-section"><div class="rv-section-title"><h2>Сводка за день</h2><span>${texts.length} пункт.</span></div><div class="rv-summary-text-list">${texts.map((text,i)=>`<div class="rv-summary-text-item"><span>${i+1}</span><p>${esc(text)}</p></div>`).join('')}</div></section>`}
 function extraHtml(items,act,oid,reportId){if(!items.length&&!act?.path)return"";return`<section class="rv-section rv-additional-works-section"><div class="rv-section-title"><h2>Дополнительные работы</h2><span>${items.length} поз.</span></div>${items.length?`<div class="rv-table-wrap"><table class="rv-work-table"><thead><tr><th>Наименование</th><th>Кол-во</th><th>Ед. измерения</th><th>Объём</th><th>Карточка</th></tr></thead><tbody>${items.map((x,i)=>`<tr><td><b>${esc(x.name||"—")}</b></td><td>${esc(x.qty||"—")}</td><td>${esc(x.unit||"—")}</td><td><b>${esc(x.volume||"—")}${x.unit?` ${esc(x.unit)}`:""}</b></td><td><a class="rv-extra-open" href="#/objects/object/${encodeURIComponent(oid)}/extra-works/${encodeURIComponent(extraId(x,reportId,i))}">Открыть →</a></td></tr>`).join('')}</tbody></table></div>`:""}${act?.path?`<div class="rv-act"><div><small>Приложение к отчёту</small><b>${esc(act.name||"Акт")}</b></div><button type="button" data-report-act-open="${esc(act.path)}">Открыть приложение</button></div>`:""}</section>`}
 async function enhanceView(){const r=route(),card=q('#rvCard');if(!r||r.mode!=="view"||!card||card.dataset.extraSections==='1')return;await applyPending();const rec=await api(r.oid).get(r.rid).catch(()=>null),d=rec?.data||{};card.dataset.extraSections='1';const works=q('.rv-works-section',card),note=q('.rv-note-section',card),photo=q('.rv-photo-section',card);const eh=extraHtml(arr(d.additional_works),d.signed_act,r.oid,r.rid),sh=summaryHtml(arr(d.daily_summary));if(eh&&works)works.insertAdjacentHTML('afterend',eh);if(sh)(note||photo)?.insertAdjacentHTML('beforebegin',sh);qa('[data-report-act-open]',card).forEach(b=>b.onclick=()=>irProject.reportDocuments?.open?.(b.dataset.reportActOpen))}
 function capture(form){
  const section=q('.report-additional-works-section',form);
  const rows=collect(form);
  const act=section?.dataset.actPath?{path:section.dataset.actPath,name:section.dataset.actName}:null;
  const old=section?.dataset.originalActPath||'';
  return{...rows,signed_act:act,delete_act:old&&old!==(act?.path||'')?old:''}
 }
 // Called directly from daily report rendering and saving; observer is only a fallback.
 window.irReportExtraSections={enhanceForm,capture,enhanceView};
 let busy=false;async function run(){if(busy)return;busy=true;try{await enhanceForm();await enhanceView()}finally{busy=false}}
 let timer=0;new MutationObserver(()=>{if(!route())return;clearTimeout(timer);timer=setTimeout(run,75)}).observe(q('#app')||document.body,{subtree:true,childList:true});window.addEventListener('hashchange',()=>{clearTimeout(timer);if(route())timer=setTimeout(run,40)});run();
})();