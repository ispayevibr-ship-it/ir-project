"use strict";
(()=>{
 const workLabel=(v,context="base")=>window.irWorkNames?.format?.(v,context)||String(v??"");
 const esc=v=>String(v??"").replace(/[&<>\"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
 const num=v=>Number(String(v??0).replace(",","."))||0;
 const parseNum=v=>{const n=Number(String(v??"").trim().replace(/\s/g,"").replace(",","."));return Number.isFinite(n)?n:NaN};
 const fmt=v=>{const n=num(v);return Number.isInteger(n)?String(n):String(Number(n.toFixed(4))).replace(".",",")};
 const inputNum=v=>String(v??"").replace(".",",");
 const arr=v=>Array.isArray(v)?v:[];
 const norm=v=>String(v??"").trim().toLowerCase().replace(/\s+/g," ");
 const fmtDate=v=>{if(!v)return"дата не указана";const s=String(v).slice(0,10),p=s.split("-");return p.length===3?`${p[2]}.${p[1]}.${p[0]}`:String(v)};
 const measureMeta=unit=>window.irMeasure?.meta?.(unit)||{kind:"other",totalLabel:"Общий объём",itemLabel:"Объём 1 ед.",accent:"slate"};
 const projectLabel=kind=>({mass:"Вес по проекту",area:"Площадь по проекту",volume:"Объём по проекту",length:"Длина по проекту",count:"Количество по проекту"})[kind]||"Объём по проекту";
 window.irMarksPage=async oid=>{
  const app=document.getElementById("app"),root=irProject.data.forObject(oid),o=await irProject.data.objects.get(oid),marksApi=root.section("marks"),wtApi=root.section("work-types"),reportsApi=root.section("reports"),deliveriesApi=root.section("deliveries");
  let [markRows,workRows,reportRows,deliveryRows]=await Promise.all([marksApi.list().catch(()=>[]),wtApi.list().catch(()=>[]),reportsApi.list().catch(()=>[]),deliveriesApi.list().catch(()=>[])]),active="all",query="",statusFilter="all",page=1,usage=new Map(),usageDetails=new Map(),excelRows=null,excelFile="";const pageSize=20;
  const canEdit=()=>window.irAccess?window.irAccess.canEdit("marks"):false;
  const supportsMarks=r=>{const d=r.data||{},service=(d.accounting_type||"")==="service"||norm(d.unit)==="услуга";if(service||d.has_marks===false||d.work_category==="other")return false;if(d.has_marks===true||["installation","fabrication"].includes(d.work_category))return true;const id=String(r.id),name=norm(d.work_type||r.title||"");return name.includes("монтаж")||name.includes("изготов")||markRows.some(m=>String(m.data?.work_type_id||"")===id)};
  const workTypes=()=>workRows.filter(supportsMarks).map(r=>({id:String(r.id),name:r.data?.work_type||r.title||"Без названия",code:r.data?.project_code||"",code2:String(r.data?.project_code_2||"").trim(),unit:r.data?.unit||""}));
  const serviceWorkIds=()=>new Set(workRows.filter(r=>(r.data?.accounting_type||"")==="service"||norm(r.data?.unit)==="услуга").map(r=>String(r.id)));
  const items=()=>{const allowed=new Set(workTypes().map(w=>w.id));return markRows.map(x=>({id:String(x.id),...(x.data||{}),title:x.title||x.data?.title||""})).filter(x=>x.accounting_type!=="service"&&norm(x.unit)!=="услуга"&&(!x.work_type_id||allowed.has(String(x.work_type_id))))};
  const countFor=id=>items().filter(x=>String(x.work_type_id||"")===String(id)).length;
  const state=x=>{const q=num(x.qty??x.count),d=Math.min(q,num(x.mounted??x.done));return q>0&&d>=q?"done":d>0?"partial":"left"};
  const markTotal=x=>{const raw=x?.total_value??x?.total_volume;if(raw!==undefined&&raw!==null&&String(raw).trim()!==""){const n=parseNum(raw);if(Number.isFinite(n))return n}return num(x?.qty??x?.count)*num(x?.unit_volume??x?.volume_one)};
  const previewText=(rows,unit="")=>{const m=measureMeta(unit),head=["Марка","Наименование","Кол-во",m.itemLabel,m.totalLabel].join("\t"),body=arr(rows).map(x=>[x.mark||x.title||"",x.name||"",fmt(x.qty??x.count),fmt(x.unit_volume??x.volume_one),fmt(markTotal(x))].join("\t")).join("\n");return body?`${head}\n${body}`:head};
  const mountedTotal=x=>{const q=num(x.qty??x.count);if(!q)return 0;return markTotal(x)*(Math.min(q,num(x.mounted??x.done))/q)};
  const usageText=set=>{const a=[...set||[]];if(a.includes("reports")&&a.includes("deliveries"))return"Марка используется в отчётах и накладных";if(a.includes("reports"))return"Марка используется в ежедневных отчётах";if(a.includes("deliveries"))return"Марка используется в накладных";return""};
  function buildUsage(){
   const all=items(),byId=new Map(all.map(x=>[String(x.id),x])),byComposite=new Map(),byCode=new Map(),byMark=new Map();usage=new Map();usageDetails=new Map();
   const addIndex=(map,key,id)=>{if(!key)return;if(!map.has(key))map.set(key,new Set());map.get(key).add(id)};
   all.forEach(x=>{const id=String(x.id),m=norm(x.mark||x.title),wid=String(x.work_type_id||""),code=norm(x.project_code);addIndex(byComposite,`${wid}|${code}|${m}`,id);addIndex(byCode,`${code}|${m}`,id);addIndex(byMark,m,id)});
   const markUsed=(id,source,record)=>{id=String(id||"");if(!byId.has(id))return;if(!usage.has(id))usage.set(id,new Set());usage.get(id).add(source);if(!record)return;const rd=record.data||record,detail={source,id:String(record.id||rd.id||""),date:rd.date||rd.report_date||rd.delivery_date||rd.invoice_date||record.created_at||"",number:rd.number||rd.no||rd.invoice_number||rd.delivery_number||""},list=usageDetails.get(id)||[],key=`${source}|${detail.id}`;if(detail.id&&!list.some(x=>`${x.source}|${x.id}`===key)){list.push(detail);usageDetails.set(id,list)}};
   const resolveObject=(obj,source,record)=>{
    if(!obj||typeof obj!=="object")return;
    const wid=String(obj.work_type_id??obj.workTypeId??""),service=obj.accounting_type==="service"||obj.is_service===true||norm(obj.unit)==="услуга"||(wid&&serviceWorkIds().has(wid));if(service)return;
    const direct=obj.mark_id??obj.markId??obj.mark_record_id??obj.markRecordId;
    if(direct!=null&&direct!=="")markUsed(direct,source,record);
    const ids=obj.mark_ids??obj.markIds;if(Array.isArray(ids))ids.forEach(id=>markUsed(id,source,record));
    const text=norm(obj.mark??obj.mark_name??obj.markName??obj.position_mark??obj.positionMark);
    if(text){const wid=String(obj.work_type_id??obj.workTypeId??""),code=norm(obj.project_code??obj.projectCode??obj.code),sets=[];if(wid||code)sets.push(byComposite.get(`${wid}|${code}|${text}`));if(code)sets.push(byCode.get(`${code}|${text}`));sets.push(byMark.get(text));for(const s of sets){if(s&&s.size===1){markUsed([...s][0],source,record);break}}}
    for(const v of Object.values(obj)){if(v&&typeof v==="object"){if(Array.isArray(v))v.forEach(x=>resolveObject(x,source,record));else resolveObject(v,source,record)}}
   };
   reportRows.forEach(r=>resolveObject(r.data||r,"reports",r));deliveryRows.forEach(r=>resolveObject(r.data||r,"deliveries",r));
  }
  buildUsage();
  const isUsed=x=>usage.has(String(x.id));
  const workLocked=wid=>items().some(x=>String(x.work_type_id||"")===String(wid)&&isUsed(x));
  async function refreshReferences(){[reportRows,deliveryRows]=await Promise.all([reportsApi.list().catch(()=>[]),deliveriesApi.list().catch(()=>[])]);buildUsage()}
  function workCards(){return workTypes().map(w=>{const locked=workLocked(w.id),title=locked?"Ведомость нельзя заменить: одна или несколько марок используются в отчётах или накладных":"Загрузить или заменить ведомость";return`<div class="marks-work-card ${active===w.id?"on":""} ${locked?"locked":""}" data-work="${w.id}" role="button" tabindex="0"><span class="mwc-title">${esc(workLabel(w.name))}</span><span class="mwc-code">${esc([w.code,w.code2].filter(Boolean).join(" / ")||"Шифр не указан")}</span><span class="mwc-meta">${countFor(w.id)} поз. · ${esc(w.unit||"ед.")}</span>${canEdit()?`<button type="button" class="mwc-import ${locked?"locked":""}" data-import="${w.id}" ${locked?"disabled":""} title="${esc(title)}">${locked?"🔒 Ведомость используется":"＋ Загрузить ведомость"}</button>`:""}</div>`}).join("")}
  function statsHtml(base){
   if(active!=="all"){
    const w=workTypes().find(x=>x.id===active),unit=w?.unit||base[0]?.unit||"",m=measureMeta(unit),project=base.reduce((s,x)=>s+markTotal(x),0),mounted=base.reduce((s,x)=>s+mountedTotal(x),0),pct=project?Math.round(mounted/project*100):0;
    return `<div class="marks-stats"><div class="marks-stat"><span>Позиций</span><b>${base.length}</b></div><div class="marks-stat"><span>${esc(projectLabel(m.kind))}</span><b>${fmt(project)} ${esc(unit)}</b></div><div class="marks-stat"><span>Смонтировано</span><b>${fmt(mounted)} ${esc(unit)}</b></div><div class="marks-stat"><span>Осталось</span><b>${fmt(Math.max(0,project-mounted))} ${esc(unit)}</b></div><div class="marks-stat good"><span>Готовность</span><b>${pct}%</b></div></div>`;
   }
   const groups=workTypes().map(w=>{const rows=base.filter(x=>String(x.work_type_id||"")===w.id);if(!rows.length)return"";const m=measureMeta(w.unit),project=rows.reduce((s,x)=>s+markTotal(x),0),mounted=rows.reduce((s,x)=>s+mountedTotal(x),0),pct=project?Math.round(mounted/project*100):0;return`<div class="marks-unit-summary accent-${esc(m.accent)}"><div><strong>${esc(workLabel(w.name))}</strong><small>${esc([w.code,w.code2].filter(Boolean).join(" / ")||"Без шифра")} · ${esc(w.unit||"ед.")}</small></div><div><span>${esc(m.totalLabel)}</span><b>${fmt(project)} ${esc(w.unit)}</b></div><div><span>Смонтировано</span><b>${fmt(mounted)} ${esc(w.unit)}</b></div><div><span>Осталось</span><b>${fmt(Math.max(0,project-mounted))} ${esc(w.unit)}</b></div><div><span>Готовность</span><b>${pct}%</b></div></div>`}).join("");
   return `<div class="marks-all-summary"><div class="marks-stat marks-total-positions"><span>Всего позиций</span><b>${base.length}</b></div>${groups||'<div class="marks-empty">Ведомость пока пустая</div>'}</div>`;
  }
  function usageDialog(){return `<dialog id="markUsageDialog" class="mark-usage-dialog"><div class="form-heading"><div><h2 id="markUsageTitle">Где используется марка</h2><p class="form-subtitle">Связанные ежедневные отчёты и накладные</p></div><button type="button" class="dialog-x" id="markUsageX">×</button></div><div id="markUsageList" class="mark-usage-list"></div><div class="actions"><button type="button" id="markUsageClose">Закрыть</button></div></dialog>`}
  function draw(){
   const all=items(),base=all.filter(x=>(active==="all"||String(x.work_type_id||"")===active)&&(!query||`${x.mark||x.title||""} ${x.name||""}`.toLowerCase().includes(query))),filtered=base.filter(x=>statusFilter==="all"||(statusFilter==="done"?state(x)==="done":state(x)!=="done")),totalPages=Math.max(1,Math.ceil(filtered.length/pageSize));page=Math.min(page,totalPages);const shown=filtered.slice((page-1)*pageSize,page*pageSize),selectedWork=workTypes().find(x=>x.id===active),selectedMeta=measureMeta(selectedWork?.unit||"");
   const lockedActive=active!=="all"&&workLocked(active),lockHint=lockedActive?'<div class="marks-lock-hint">🔒 Ведомость используется в ежедневных отчётах или накладных. Чтобы загрузить новую ведомость, сначала удалите связанные марки из отчётов и накладных.</div>':"";
   const itemHead=active!=="all"?selectedMeta.itemLabel:"Значение 1 ед.",totalHead=active!=="all"?selectedMeta.totalLabel:"Итого";
   app.innerHTML=`<div class="marks-page"><div class="marks-top"><button class="back" id="marksBack">← Назад</button><div><h1>Ведомость марок</h1><p>${esc(o?.name||"")}</p></div></div><div class="marks-work-types"><div class="marks-work-head"><div><b>Виды работ</b><span>Выберите вид работ для просмотра или загрузки ведомости марок</span></div></div><div class="marks-work-grid"><div class="marks-work-card ${active==="all"?"on":""}" data-work="all" role="button" tabindex="0"><span class="mwc-title">Все виды работ</span><span class="mwc-code">Общая ведомость</span><span class="mwc-meta">${all.length} позиций</span></div>${workCards()}</div></div>${lockHint}${statsHtml(base)}<div class="marks-tools"><input id="marksSearch" value="${esc(query)}" placeholder="Поиск по марке или наименованию…"><div class="marks-filter-tabs"><button data-status="all" class="${statusFilter==="all"?"on":""}">Все</button><button data-status="done" class="${statusFilter==="done"?"on":""}">Смонтировано</button><button data-status="left" class="${statusFilter==="left"?"on":""}">Осталось</button></div>${canEdit()&&active!=="all"?'<button class="primary" id="markAdd">＋ Добавить марку</button>':""}</div><div class="marks-table"><div class="marks-head ${canEdit()?"with-actions":""}"><span>Марка</span><span>Наименование</span><span>Кол-во</span><span>${esc(itemHead)}</span><span>${esc(totalHead)}</span><span>Статус</span><span>Факт монтажа</span><span>Прогресс</span>${canEdit()?"<span></span>":""}</div>${shown.length?shown.map(x=>{const q=num(x.qty??x.count),uv=num(x.unit_volume??x.volume_one),d=Math.min(q,num(x.mounted??x.done)),total=markTotal(x),st=state(x),manual=x.manual_status;let label=st==="done"?"Смонтировано":st==="partial"?"Частично":"Не начато",badge=st;if(manual==="added"){label="Добавлено";badge="changed"}else if(manual==="changed"){label="Изменено";badge="changed"}const p=q?Math.min(100,Math.round(d/q*100)):0,used=isUsed(x),reason=usageText(usage.get(String(x.id))),links=(usageDetails.get(String(x.id))||[]).length;return`<div class="marks-row ${canEdit()?"with-actions":""} mark-row-${badge}"><div class="mark-title-cell"><b>${esc(x.mark||x.title||"—")}</b><button type="button" data-mark-usage="${x.id}" title="Где используется">${links?`Связи ${links}`:"Связи"}</button></div><span>${esc(x.name||"")}</span><span>${fmt(q)}</span><span>${fmt(uv)} ${esc(x.unit||"")}</span><span>${fmt(total)} ${esc(x.unit||"")}</span><span><i class="mark-badge ${badge}">${label}</i></span><span>${fmt(d)} / ${fmt(q)}</span><span class="marks-bar ${st}"><i style="width:${p}%"></i></span>${canEdit()?`<span class="mark-actions"><button data-edit-mark="${x.id}" title="Редактировать">✎</button><button data-delete-mark="${x.id}" ${used?"disabled":""} class="${used?"locked":""}" title="${esc(used?reason+". Сначала удалите её использование.":"Удалить")}">${used?"🔒":"×"}</button></span>`:""}</div>`}).join(""):'<div class="marks-empty">По выбранному фильтру марок нет</div>'}</div>${filtered.length>pageSize?`<div class="marks-pagination"><span>Показано ${(page-1)*pageSize+1}–${Math.min(page*pageSize,filtered.length)} из ${filtered.length}</span><div><button data-page="prev" ${page===1?"disabled":""}>←</button><b>Страница ${page} из ${totalPages}</b><button data-page="next" ${page===totalPages?"disabled":""}>→</button></div></div>`:""}${canEdit()?dialogs():""}${usageDialog()}</div>`;bind(totalPages)}
  function dialogs(){return `<dialog id="markEditDialog" class="mark-edit-dialog"><form id="markEditForm"><input type="hidden" name="id"><input type="hidden" name="work_type_id"><div class="form-heading"><div><h2 id="markEditTitle">Редактировать марку</h2><p class="form-subtitle">Данные позиции ведомости</p></div><button type="button" class="dialog-x" id="markEditX">×</button></div><label>Марка<input name="mark" required></label><label>Наименование<input name="name"></label><div class="mark-edit-grid"><label>Кол-во<input name="qty" required inputmode="decimal"></label><label id="markUnitVolumeLabel">Объём 1 ед.<input name="unit_volume" required inputmode="decimal"></label></div><div class="actions"><button type="button" id="markEditCancel">Отмена</button><button type="submit" class="primary">Сохранить</button></div></form></dialog><dialog id="marksImport" class="marks-import-dialog"><form id="marksImportForm"><input type="hidden" name="work_type_id"><div class="form-heading"><div><h2>Загрузить ведомость марок</h2><p id="marksImportWork" class="form-subtitle"></p></div><button type="button" class="dialog-x" id="marksImportX">×</button></div><p class="marks-import-note">Excel или вставка из таблицы. Колонки: <b>Марка | Наименование | Кол-во | Объём 1 ед. | Общий объём</b>. Пятый столбец необязателен, но если он есть — программа использует его как точный итог. Если ведомость уже есть и её марки не используются, новая загрузка полностью заменит старую.</p><div class="marks-excel-actions"><button type="button" class="primary" id="marksExcelSelect">Выбрать Excel (.xlsx/.xls)</button><button type="button" id="marksExcelExample">Скачать пример Excel</button><span id="marksExcelStatus">Файл не выбран</span></div><div class="marks-import-or"><span>или вставьте строки вручную</span></div><textarea name="rows" placeholder="М1 Балка 1000 0,7 700" aria-describedby="marksImportFeedback"></textarea><div class="marks-import-feedback" id="marksImportFeedback" role="status" aria-live="polite" hidden></div><div id="marksImportPreviewWrap" hidden><div class="marks-import-or"><span id="marksImportPreviewTitle">Предпросмотр ведомости</span></div><textarea id="marksImportPreview" readonly></textarea></div><div class="actions"><button type="button" id="marksImportCancel">Отмена</button><button type="submit" class="primary">Загрузить ведомость</button></div></form></dialog>`}
  function parseManual(text){
   const output=[],lines=String(text||"").split(/\r?\n/);
   const numeric=v=>Number.isFinite(parseNum(v));
   const spaceColumns=line=>{
    const parts=line.trim().split(/\s+/);
    if(parts.length<4)throw new Error("Укажите марку, наименование, количество и вес одной единицы");
    const candidates=parts.slice(-3),three=candidates.every(numeric);
    const qty3=three?parseNum(candidates[0]):NaN,unit3=three?parseNum(candidates[1]):NaN,total3=three?parseNum(candidates[2]):NaN;
    // For single-space input, a trailing number may belong to a product name.
    const plausible=three&&parts.length>=5&&Math.abs(qty3*unit3-total3)<=Math.max(.01,Math.abs(total3)*.05);
    const numericCount=plausible?3:2;
    if(parts.length-numericCount<2||!parts.slice(-numericCount).every(numeric))throw new Error("Не удалось определить числовые колонки");
    return[parts[0],parts.slice(1,-numericCount).join(" "),...parts.slice(-numericCount)]
   };
   for(let index=0;index<lines.length;index++){
    const line=lines[index].trim();
    if(!line)continue;
    if(/^марка(?:\s|[;|]|$)/i.test(line)&&/наименование/i.test(line)&&/(кол[\s-]*во|количество)/i.test(line))continue;
    try{
     let columns=/[\t;]/.test(line)?line.split(/[\t;]/).map(x=>x.trim()):
      /\s{2,}/.test(line)?line.split(/\s{2,}/).map(x=>x.trim()):spaceColumns(line);
     // Recover rows whose entire pasted line was previously stored as a mark.
     if(columns.length>=5&&columns[0].includes(" ")&&!columns[1]&&
      columns.slice(2,5).every(x=>!x||parseNum(x)===0))columns=spaceColumns(columns[0]);
     if(columns.length<4)throw new Error("Нужно минимум четыре колонки");
     const c=columns.length>5?[columns[0],columns.slice(1,-3).join(" "),...columns.slice(-3)]:columns;
     const mark=String(c[0]||"").trim(),name=String(c[1]||"").trim();
     const qty=parseNum(c[2]),unit_volume=parseNum(c[3]);
     const hasTotal=c[4]!==undefined&&String(c[4]).trim()!=="";
     const total_value=hasTotal?parseNum(c[4]):qty*unit_volume;
     if(!mark||!name)throw new Error("Не заполнена марка или наименование");
     if(!Number.isFinite(qty)||qty<=0)throw new Error("Количество должно быть больше нуля");
     if(!Number.isFinite(unit_volume)||unit_volume<0)throw new Error("Неверный вес/объём одной единицы");
     if(!Number.isFinite(total_value)||total_value<0)throw new Error("Неверный общий вес/объём");
     output.push({mark,name,qty,unit_volume,total_value})
    }catch(error){
     throw new Error("Строка "+(index+1)+": "+error.message+".\n"+line)
    }
   }
   return output
  }
  function bind(totalPages){
   document.getElementById("marksBack").onclick=()=>location.hash=`/objects/object/${oid}`;
   document.querySelectorAll("[data-work]").forEach(b=>b.onclick=e=>{if(e.target.closest("[data-import]"))return;active=b.dataset.work;page=1;draw()});
   document.querySelectorAll("[data-status]").forEach(b=>b.onclick=()=>{statusFilter=b.dataset.status;page=1;draw()});
   const s=document.getElementById("marksSearch");s.oninput=e=>{query=e.target.value.toLowerCase();page=1;draw();const n=document.getElementById("marksSearch");n.focus();n.setSelectionRange(n.value.length,n.value.length)};
   document.querySelectorAll("[data-page]").forEach(b=>b.onclick=()=>{page+=b.dataset.page==="next"?1:-1;page=Math.max(1,Math.min(totalPages,page));draw()});
   const ud=document.getElementById("markUsageDialog"),ul=document.getElementById("markUsageList"),ut=document.getElementById("markUsageTitle"),closeUsage=()=>ud.close();
   document.getElementById("markUsageX").onclick=closeUsage;document.getElementById("markUsageClose").onclick=closeUsage;
   document.querySelectorAll("[data-mark-usage]").forEach(b=>b.onclick=()=>{const x=items().find(r=>String(r.id)===b.dataset.markUsage),refs=usageDetails.get(String(x?.id))||[];ut.textContent=`Где используется марка «${x?.mark||x?.title||""}»`;ul.innerHTML=refs.length?refs.map((r,i)=>{const label=r.source==="reports"?`Отчёт от ${fmtDate(r.date)}`:`Накладная${r.number?` №${esc(r.number)}`:""} от ${fmtDate(r.date)}`;return`<button type="button" class="mark-usage-item" data-usage-index="${i}"><span><b>${label}</b><small>${r.source==="reports"?"Ежедневный отчёт":"Накладная"}</small></span><i>Перейти →</i></button>`}).join(""):'<div class="mark-usage-empty">Марка пока не используется ни в отчётах, ни в накладных.</div>';ul.querySelectorAll("[data-usage-index]").forEach(btn=>btn.onclick=()=>{const r=refs[Number(btn.dataset.usageIndex)];ud.close();if(r.source==="reports"){location.hash=`/objects/object/${oid}/reports/${r.id}`}else{sessionStorage.setItem(`ir-open-delivery-${oid}`,String(r.id));location.hash=`/objects/object/${oid}/deliveries`}});ud.showModal()});
   if(!canEdit())return;
   const ed=document.getElementById("markEditDialog"),ef=document.getElementById("markEditForm"),openEdit=(x,wid)=>{ef.reset();const work=workTypes().find(w=>w.id===String(x?.work_type_id||wid||active));ef.elements.id.value=x?.id||"";ef.elements.work_type_id.value=work?.id||"";ef.elements.mark.value=x?.mark||x?.title||"";ef.elements.name.value=x?.name||"";ef.elements.qty.value=x?inputNum(x.qty??x.count):"1";ef.elements.unit_volume.value=x?inputNum(x.unit_volume??x.volume_one):"0";document.getElementById("markEditTitle").textContent=x?"Редактировать марку":"Добавить марку";const meta=measureMeta(work?.unit);document.getElementById("markUnitVolumeLabel").childNodes[0].nodeValue=meta.itemLabel;ed.showModal()};
   document.getElementById("markEditX").onclick=()=>ed.close();document.getElementById("markEditCancel").onclick=()=>ed.close();document.getElementById("markAdd")?.addEventListener("click",()=>openEdit(null,active));document.querySelectorAll("[data-edit-mark]").forEach(b=>b.onclick=()=>openEdit(items().find(x=>String(x.id)===b.dataset.editMark)));
   document.querySelectorAll("[data-delete-mark]").forEach(b=>b.onclick=async()=>{const x=items().find(r=>String(r.id)===b.dataset.deleteMark);await refreshReferences();if(isUsed(x)){alert(`${usageText(usage.get(String(x.id)))}.\n\nСначала удалите эту марку из связанных отчётов и накладных.`);draw();return}if(!confirm(`Удалить марку «${x?.mark||x?.title||""}»?`))return;await marksApi.remove(x.id);await root.section("ai-training").create({record_type:"mark_removed",title:String(x?.mark||x?.title||""),data:{mark:String(x?.mark||x?.title||""),name:String(x?.name||""),work_type_id:String(x?.work_type_id||""),volume:String(x?.volume||""),ai_created:x?.ai_created===true,at:new Date().toISOString()}}).catch(()=>null);markRows=await marksApi.list();buildUsage();draw()});
   ef.onsubmit=async e=>{e.preventDefault();const fd=new FormData(ef),id=fd.get("id"),wid=String(fd.get("work_type_id")),w=workTypes().find(x=>x.id===wid),q=parseNum(fd.get("qty")),uv=parseNum(fd.get("unit_volume"));if(!w||!Number.isFinite(q)||!Number.isFinite(uv))return alert("Проверьте количество и значение 1 ед.");const old=id?items().find(x=>String(x.id)===String(id)):null,payload={record_type:"item",title:fd.get("mark"),data:{...(old||{}),work_type_id:wid,work_type:w.name,project_code:w.code,unit:w.unit,mark:fd.get("mark"),name:fd.get("name"),qty:q,unit_volume:uv,total_value:q*uv,mounted:num(old?.mounted??old?.done),received:num(old?.received??old?.got),manual_status:id?"changed":"added"}};delete payload.data.id;delete payload.data.title;if(id)await marksApi.update(id,payload);else await marksApi.create(payload);markRows=await marksApi.list();buildUsage();ed.close();draw()};
   const d=document.getElementById("marksImport"),f=document.getElementById("marksImportForm"),previewWrap=document.getElementById("marksImportPreviewWrap"),preview=document.getElementById("marksImportPreview"),previewTitle=document.getElementById("marksImportPreviewTitle"),manual=f.querySelector('textarea[name="rows"]'),feedback=document.getElementById("marksImportFeedback"),setPreview=(rows,w,title)=>{const list=arr(rows);previewWrap.hidden=!list.length;previewTitle.textContent=title||"Предпросмотр ведомости";preview.value=list.length?previewText(list,w?.unit):""};
    let previousRows=[];
    const updateManualPreview=()=>{
     const raw=manual.value.trim(),w=workTypes().find(x=>x.id===String(f.elements.work_type_id.value));
     if(!raw){
      feedback.hidden=true;feedback.textContent="";feedback.className="marks-import-feedback";
      setPreview(previousRows,w,previousRows.length?"Уже загруженная ведомость · "+previousRows.length+" строк":"");
      preview.readOnly=document.getElementById("marksExcelStatus").classList.contains("ready");
      return
     }
     preview.readOnly=true;
     try{
      const rows=parseManual(raw);
      if(!rows.length)throw new Error("Введите хотя бы одну строку данных");
      setPreview(rows,w,"Предпросмотр НОВОЙ ведомости · "+rows.length+" строк");
      feedback.textContent="✓ Распознано "+rows.length+" строк. Чтобы записать данные, нажмите «Сохранить ведомость».";
      feedback.className="marks-import-feedback valid";feedback.hidden=false
     }catch(err){
      setPreview([],w,"");
      feedback.textContent=err?.message||String(err);
      feedback.className="marks-import-feedback invalid";feedback.hidden=false
     }
    };
    manual.addEventListener("input",updateManualPreview);
   document.querySelectorAll("[data-import]").forEach(b=>b.onclick=async e=>{e.stopPropagation();const wid=b.dataset.import,w=workTypes().find(x=>x.id===wid);await refreshReferences();if(workLocked(wid)){alert("Загрузка новой ведомости заблокирована.\n\nОдна или несколько марок этого вида работ используются в ежедневных отчётах или накладных. Сначала удалите их использование.");draw();return}excelRows=null;excelFile="";f.reset();f.elements.work_type_id.value=w.id;const excelStatus=document.getElementById("marksExcelStatus");excelStatus.textContent="Файл не выбран";excelStatus.classList.remove("ready");document.getElementById("marksImportWork").textContent=`${w.name} · ${[w.code,w.code2].filter(Boolean).join(" / ")} · ${w.unit}`;const current=items().filter(x=>String(x.work_type_id||"")===wid);previousRows=current;setPreview(current,w,current.length?`Уже загруженная ведомость · ${current.length} строк`:"");feedback.hidden=true;feedback.textContent="";feedback.className="marks-import-feedback";d.showModal()});
   document.getElementById("marksImportX").onclick=()=>d.close();document.getElementById("marksImportCancel").onclick=()=>d.close();
   document.getElementById("marksExcelSelect").onclick=async()=>{try{const result=await irProject.marksExcel?.select?.();if(!result)return;excelRows=arr(result.rows);excelFile=result.name||"Excel";const w=workTypes().find(x=>x.id===String(f.elements.work_type_id.value));document.getElementById("marksExcelStatus").textContent=`${excelFile} · ${excelRows.length} строк`;document.getElementById("marksExcelStatus").classList.add("ready");manual.value="";feedback.hidden=true;feedback.textContent="";feedback.className="marks-import-feedback";setPreview(excelRows,w,`Предпросмотр выбранного файла · ${excelRows.length} строк`)}catch(err){alert(err.message||String(err))}};
   document.getElementById("marksExcelExample").onclick=async()=>{try{await irProject.marksExcel?.saveExample?.()}catch(err){alert(err.message||String(err))}};
   f.onsubmit=async e=>{e.preventDefault();const fd=new FormData(f),wid=String(fd.get("work_type_id")),w=workTypes().find(x=>x.id===wid);await refreshReferences();if(workLocked(wid)){alert("Нельзя заменить ведомость: её марки используются в ежедневных отчётах или накладных. Сначала удалите связанные записи.");d.close();draw();return}let rows;try{const entered=String(fd.get("rows")||"").trim();rows=entered?parseManual(entered):excelRows?.length?excelRows:[]}catch(error){alert(error?.message||String(error));return}if(!rows.length)return alert("Выберите Excel-файл или вставьте строки ведомости");const invalid=rows.find(x=>!x.mark||!Number.isFinite(Number(x.qty))||!Number.isFinite(Number(x.unit_volume)));if(invalid)return alert("В ведомости есть строки с неверными данными");const old=items().filter(x=>String(x.work_type_id||"")===wid);for(const x of old)await marksApi.remove(x.id);for(const x of rows){const exact=Number(x.total_value);await marksApi.create({record_type:"item",title:x.mark,data:{work_type_id:wid,work_type:w.name,project_code:w.code,unit:w.unit,mark:x.mark,name:x.name||"",qty:Number(x.qty),unit_volume:Number(x.unit_volume),total_value:Number.isFinite(exact)?exact:Number(x.qty)*Number(x.unit_volume),mounted:0,received:0}})}markRows=await marksApi.list();active=wid;page=1;excelRows=null;excelFile="";buildUsage();d.close();draw()};
  }
  draw();
 };
})();
