"use strict";
/*
 * «Ведомость метизов» of an object (route #/objects/object/<id>/fasteners) and the fasteners block of a daily report.
 * The register filled here goes first; while it is empty the register is read from the drawings (src/fasteners-register.js).
 * Rights: those of the marks register.
 */
(()=>{
 const F=window.irFasteners;if(!F)return;
 const esc=v=>String(v??"").replace(/[&<>\"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
 const num=v=>{if(v==null||String(v).trim()==="")return null;const n=Number(String(v).replace(/\s/g,"").replace(",","."));return Number.isFinite(n)?n:null};
 const fmt=(v,dp=0)=>v==null||!Number.isFinite(v)?"—":Number(v).toLocaleString("ru-RU",{minimumFractionDigits:dp,maximumFractionDigits:dp});
 const kg=v=>v==null?"—":fmt(v,v<10?3:v<1000?1:0);
 const g=v=>v==null?"—":v<1?fmt(v*1000,1)+" г":fmt(v,3)+" кг";
 const canEdit=()=>window.irAccess?window.irAccess.canEdit("fasteners"):false;
 const sizeText=r=>(r.d?(r.item==="washer"?"":"М")+String(r.d).replace(".",",")+(r.item==="washer"?" мм":""):"")+(r.pitch?"×"+String(r.pitch).replace(".",","):"")+(r.len?"×"+r.len:"");
 const itemText=r=>(F.ITEM_NAME[r.item]||r.item||"")+(r.high?" <small>высокопрочный</small>":"");
 // Where a row goes: the marks of its sheets (a table of a КМД sheet), or N on 1 piece of a mark (an assembly sheet).
 const marksCell=r=>{const list=[...new Set((r.chunks||[]).flatMap(c=>c.marks||[]))];
  if(list.length)return esc(list.length>6?list.slice(0,6).join(", ")+" и ещё "+(list.length-6):list.join(", "))+(r.unlinked?`<small class="fst-short">${fmt(r.unlinked)} шт. — марок листа нет в ведомости марок, в «Смонтировано» не входят</small>`:"")+(r.marks_from?'<small>по чертежу</small>':"");
  if(r.marks?.length)return esc(F.marksText(r.marks))+(r.marks_from?'<small>по чертежу</small>':"");
  return'<span class="muted">не привязан к маркам — в «Смонтировано» не входит</span>'};
 // «053-2026 КМД л.26-29 (…).pdf, л. 2», «…, л. 3» — one file once: «053-2026 КМД л.26-29 (…): л. 2, 3».
 const sheetsText=list=>{const by=new Map(),other=[];for(const x of list||[]){const m=/^(.*?)(?:\.pdf)?,\s*л\.\s*(.+)$/iu.exec(String(x));if(!m){other.push(String(x).replace(/\.pdf/giu,""));continue}if(!by.has(m[1]))by.set(m[1],[]);for(const p of m[2].split(/\s*,\s*/))if(!by.get(m[1]).includes(p))by.get(m[1]).push(p)}
  return[...[...by].map(([f,pp])=>f+": л. "+pp.join(", ")),...other].join("; ")};
 const sumCard=(title,pcs,mass,cls="")=>`<div class="fst-card ${cls}"><small>${esc(title)}</small><b>${fmt(pcs)} шт.</b><span>${kg(mass)} кг</span></div>`;
 window.irFastenersPage=async oid=>{
  const app=document.getElementById("app"),root=irProject.data.forObject(oid),api=root.section("fasteners"),object=await irProject.data.objects.get(oid);
  let view="active",query="",editing=null,checkFilter="all";const open=new Set();
  const excelError=e=>/No handler|не зарегистр/i.test(String(e?.message||e))?"Загрузка Excel заработает после перезапуска программы (обновление уже установлено).":(typeof irErrText==="function"?irErrText(e?.message||e):String(e?.message||e));
  // A list from Excel (Наименование, ГОСТ, Кол-во, к.п.): it becomes the register, in place of the one filled before.
  async function load(data){
   let res;try{res=await irProject.ai.invoke("ai-settings:fasteners-excel")}catch(e){alert(excelError(e));return}
   if(!res?.rows?.length)return;
   if(data.manual.length&&!await irConfirm(`Заменить ручную ведомость (${data.manual.length} строк) загруженной из «${res.name}» (${res.rows.length} строк)?`))return;
   for(const r of data.manual)await api.remove(r.id);
   for(const r of res.rows)await api.create({record_type:"fastener",title:r.text,data:{...r,file:res.name}});
   view="active";paint()
  }
  // The montage fasteners of the sheets («Ведомость монтажных метизов»): shown apart, not in the account.
  const montageHtml=list=>`<div class="fst-check"><div class="fst-check-head"><div><b>Монтажные метизы</b><span>Временные, на время монтажа — в итог и отчёты не входят</span></div></div><div class="fst-table-wrap"><table class="fst-table"><thead><tr><th class="no">№</th><th>Метиз</th><th class="n">Кол-во, шт.</th><th class="n">Всего, кг</th></tr></thead><tbody>${list.map((r,i)=>`<tr title="${esc("Листы: "+sheetsText(r.sources))}"><td class="no">${i+1}</td><td><b>${esc(r.text)}</b></td><td class="n">${fmt(r.qty)}</td><td class="n">${kg(r.unit_kg!=null&&r.qty!=null?r.unit_kg*r.qty:null)}</td></tr>`).join("")}</tbody></table></div></div>`;
  // The register against the drawings: where each fastener goes, how many are missing or extra.
  function checkHtml(c){
   const all=[...c.lines,...c.missing],ok=c.lines.filter(l=>l.diff===0).length,none=c.lines.filter(l=>!l.drawn).length;
   const shown=all.filter(l=>checkFilter==="short"?l.diff<0:checkFilter==="extra"?l.diff>0:checkFilter==="none"?l.row&&!l.drawn:true);
   const diff=l=>l.diff==null?'<span class="muted">нет на чертежах</span>':l.diff<0?`<b class="fst-short">не хватает ${fmt(-l.diff)}</b>`:l.diff>0?`<b class="fst-extra">лишние ${fmt(l.diff)}</b>`:'<b class="fst-ok">совпадает</b>';
   const line=l=>`<tr class="${l.row?"":"fst-missing"}"><td><b>${esc(l.row?.text||l.drawn.text)}</b>${l.row?(l.drawn&&l.drawn.text!==l.row.text?`<small>на чертеже: ${esc(l.drawn.text)}</small>`:""):"<small>есть на чертежах, нет в ведомости</small>"}${l.clsDiff?`<small class="fst-short">класс прочности на чертеже ${esc(l.clsDiff)}, в ведомости ${esc(l.row.cls)}</small>`:""}</td><td class="n">${l.row?fmt(l.row.qty):"—"}</td><td class="n">${l.need==null?"—":fmt(l.need)}</td><td class="n">${diff(l)}</td><td>${esc(l.where||"")}</td></tr>`;
   const tab=(k,t,n)=>`<button data-check="${k}" class="${checkFilter===k?"on":""}">${t}${n!=null?` <b>${n}</b>`:""}</button>`;
   return`<div class="fst-check"><div class="fst-check-head"><div><b>Сверка с чертежами</b><span>Ведомость против метизов, прочитанных с листов КМД/КМ: куда идёт метиз, сколько не хватает и сколько лишнее</span></div><div class="fst-tabs">${tab("all","Все",all.length)}${tab("short","Не хватает",c.short)}${tab("extra","Лишние",c.extra)}${tab("none","Нет на чертежах",none)}</div></div><div class="fst-check-sum">Совпадает: <b>${ok}</b> · не хватает: <b class="fst-short">${c.short}</b> · лишние: <b class="fst-extra">${c.extra}</b></div>${shown.length?`<div class="fst-table-wrap"><table class="fst-table"><thead><tr><th>Метиз</th><th class="n">По ведомости, шт.</th><th class="n">По чертежам, шт.</th><th class="n">Разница</th><th>Куда идёт</th></tr></thead><tbody>${shown.map(line).join("")}</tbody></table></div>`:'<div class="fst-check-sum">Нет строк</div>'}</div>`
  }
  const paint=async()=>{
   const data=await F.load(oid),shown=view==="auto"?{...data,rows:data.autoRows}:data,acc=F.account(shown),q=query.trim().toLowerCase();
   const rows=acc.rows.filter(r=>!q||[r.text,r.standard,F.marksText(r.marks)].join(" ").toLowerCase().includes(q));
   const manual=data.mode==="manual",editRows=manual&&view==="active"&&canEdit();
   const file=data.manual.map(r=>r.data?.file).find(Boolean),banner=manual?`<div class="fst-source manual"><b>${file?`Ведомость загружена из «${esc(file)}»`:"Ведомость заполнена вручную"} — она в приоритете.</b> Данные чертежей не используются, пока здесь есть строки.${data.autoRows.length?` С чертежей прочитано ${data.autoRows.length} позиций — их можно открыть для сверки.`:""}</div>`:
    data.autoRows.length?`<div class="fst-source auto">Метизы взяты из ведомостей метизов листов КМД (КМ — где нет КМД). Нажмите на строку — листы, марки и масса 1 шт.</div>`:
    `<div class="fst-source empty"><b>Метизов пока нет.</b> Заполните ведомость вручную или распознайте КМД/КМ в монтажной схеме («ИИ-распознавание») — метизы листов попадут сюда сами.</div>`;
   const tabs=manual&&data.autoRows.length?`<div class="fst-tabs"><button data-view="active" class="${view==="active"?"on":""}">Действующая (ручная)</button><button data-view="auto" class="${view==="auto"?"on":""}">С чертежей — для сверки</button></div>`:"";
   // Like the report: one line per fastener; the details (mass of 1 pc, sheets, marks) open by a click on the line.
   const detail=r=>{const list=[...new Set((r.chunks||[]).flatMap(c=>c.marks||[]))],marks=list.length?list.join(", "):r.marks?.length?F.marksText(r.marks):"";
    return[`<div><span>Масса 1 шт.</span>${g(r.unit_kg)}${r.mass_src?` · ${esc(r.mass_src)}`:""}</div>`,r.sources?.length?`<div><span>Листы</span>${esc(sheetsText(r.sources))}</div>`:"",`<div><span>Марки</span>${marks?esc(marks):"не привязан к маркам — в «Смонтировано» не входит"}</div>`,r.unlinked?`<div class="fst-short"><span>Не привязано</span>${fmt(r.unlinked)} шт. — марок их листов нет в ведомости марок</div>`:"",r.note?`<div><span>Примечание</span>${esc(r.note)}</div>`:""].join("")};
   const cols=editRows?7:6;
   // Sheets under the name, short: file names only («055-2026 КМД л.7-18 · 053-2026 КМД л.66-69»).
   const shortSheets=r=>{const by=new Map(),other=[];for(const x of r.sources||[]){const n=String(x).replace(/\.pdf/giu,"").replace(/,\s*л\.\s*[\d,\s-]+$/u,"").replace(/\s*\([^)]*\)\s*$/u,"").trim(),m=/^(.*?)\s*л\.\s*(.+)$/u.exec(n);if(!m){if(n&&!other.includes(n))other.push(n);continue}if(!by.has(m[1]))by.set(m[1],[]);if(!by.get(m[1]).includes(m[2]))by.get(m[1]).push(m[2])}
    const num=v=>parseFloat(v)||0;return[...[...by].map(([f,l])=>f+" л."+l.sort((a,b)=>num(a)-num(b)).join(", ")),...other].join(" · ")};
   const nameCell=r=>`<b>${esc(r.text||"—")}</b>${r.montage?'<em class="fst-mont">монтажный</em>':""}${r.unlinked?'<i class="fst-dot" title="Часть штук не привязана к маркам"></i>':""}${shortSheets(r)?`<small class="fst-sh">${esc(shortSheets(r))}</small>`:r.note?`<small class="fst-sh">${esc(r.note)}</small>`:""}`;
   const rk=(r,i)=>String(r.id??r.key??i),act=r=>editRows?`<td class="act"><button data-edit="${esc(r.id)}" title="Изменить">✎</button><button data-del="${esc(r.id)}" title="Удалить">×</button></td>`:"";
   const dRow=(r,i,n)=>`<tr class="fst-detail"${open.has(rk(r,i))?"":" hidden"}><td></td><td colspan="${n}">${detail(r)}</td></tr>`;
   const head=`<thead><tr><th class="no">№</th><th>Метиз</th><th class="n">Кол-во, шт.</th><th class="n">Всего, кг</th><th class="n">Смонтировано, шт.</th><th class="n">Осталось, шт.</th>${editRows?"<th></th>":""}</tr></thead>`;
   const line=(r,i,no)=>`<tr class="fst-row${open.has(rk(r,i))?" open":""}" data-row="${esc(rk(r,i))}"><td class="no">${no}</td><td>${nameCell(r)}</td><td class="n">${r.total?fmt(r.total):"—"}</td><td class="n">${kg(r.total_kg)}</td><td class="n done">${fmt(r.used)}</td><td class="n left">${fmt(r.left)}</td>${act(r)}</tr>${dRow(r,i,cols-1)}`;
   const foot=`<tfoot><tr><td></td><td><b>Итого</b></td><td class="n"><b>${fmt(acc.totals.total)}</b></td><td class="n"><b>${kg(acc.totals.total_kg)}</b></td><td class="n done"><b>${fmt(acc.totals.used)}</b></td><td class="n left"><b>${fmt(acc.totals.left)}</b></td>${editRows?"<td></td>":""}</tr></tfoot>`;
   const table=`<div class="fst-table-wrap"><table class="fst-table">${head}<tbody>${rows.map((r,i)=>line(r,i,i+1)).join("")}</tbody>${foot}</table></div>`;
   const form=editing?formHtml(editing):"";
   app.innerHTML=`<div class="fasteners-page"><div class="marks-top"><button class="back" id="fastenersBack">← Назад</button><div><h1>Ведомость метизов</h1><p>${esc(object?.name||"")}</p></div></div>${banner}${tabs}
    <div class="fst-cards">${sumCard("Всего по ведомости",acc.totals.total,acc.totals.total_kg)}${sumCard("Смонтировано",acc.totals.used,acc.totals.used_kg,"done")}${sumCard("Осталось",acc.totals.left,acc.totals.left_kg,"left")}</div>
    ${acc.noMass?`<div class="fst-warn">У ${acc.noMass} поз. масса не найдена в ГОСТ — впишите массу 1 шт. вручную, иначе они не входят в килограммы.</div>`:""}
    <div class="marks-tools"><input id="fstSearch" value="${esc(query)}" placeholder="Поиск по обозначению, ГОСТ или марке…">${canEdit()&&view==="active"?`<button class="primary" id="fstAdd">＋ Добавить метиз</button>${!manual&&data.autoRows.length?'<button class="primary fst-secondary" id="fstCopy">Заполнить вручную из чертежей</button>':""}<button class="primary fst-secondary" id="fstLoad">Загрузить ведомость (Excel)</button><button class="fst-link" id="fstExample">Пример Excel</button>${manual?'<button id="fstClear" class="danger">Очистить ручную ведомость</button>':""}`:""}</div>${form}
    ${rows.length?table:""}
    ${acc.totals.unlinked?`<div class="fst-warn">${fmt(acc.totals.unlinked)} шт. не привязаны: марок их листов нет в ведомости марок — в «Смонтировано» не входят (строки с точкой).</div>`:""}
    ${view!=="auto"&&!manual&&data.montageRows?.length?montageHtml(data.montageRows):""}
    ${view==="active"&&data.check?checkHtml(data.check):""}
    <p class="fst-help">Смонтировано — по ежедневным отчётам: метизы листа КМД идут вместе со смонтированными марками этого листа. Масса — по ГОСТ.</p></div>`;
   document.getElementById("fastenersBack").onclick=()=>location.hash=`/objects/object/${oid}`;
   const search=document.getElementById("fstSearch");search.oninput=()=>{query=search.value;clearTimeout(search._t);search._t=setTimeout(async()=>{await paint();const s=document.getElementById("fstSearch");s.focus();s.setSelectionRange(s.value.length,s.value.length)},250)};
   app.querySelectorAll(".fst-row").forEach(tr=>tr.onclick=e=>{if(e.target.closest("button"))return;const k=tr.dataset.row,d=tr.nextElementSibling;if(open.has(k))open.delete(k);else open.add(k);tr.classList.toggle("open");if(d)d.hidden=!open.has(k)});
   app.querySelectorAll("[data-view]").forEach(b=>b.onclick=()=>{view=b.dataset.view;paint()});
   document.getElementById("fstAdd")?.addEventListener("click",()=>{editing={};paint()});
   document.getElementById("fstCopy")?.addEventListener("click",async()=>{
    if(!await irConfirm(`Перенести ${data.autoRows.length} позиций с чертежей в ручную ведомость? Дальше будет действовать ручная.`))return;
    for(const r of data.autoRows)await api.create({record_type:"fastener",title:r.text,data:rowData(r)});paint()});
   document.getElementById("fstLoad")?.addEventListener("click",()=>load(data));
   document.getElementById("fstExample")?.addEventListener("click",async()=>{try{const f=await irProject.ai.invoke("ai-settings:fasteners-example");if(f)alert("Пример сохранён: "+f)}catch(e){alert(excelError(e))}});
   app.querySelectorAll("[data-check]").forEach(b=>b.onclick=()=>{checkFilter=b.dataset.check;paint()});
   document.getElementById("fstClear")?.addEventListener("click",async()=>{
    if(!await irConfirm("Удалить все строки ручной ведомости? Ведомость снова будет браться с чертежей."))return;
    for(const r of data.manual)await api.remove(r.id);paint()});
   app.querySelectorAll("[data-edit]").forEach(b=>b.onclick=()=>{const r=data.manual.find(x=>String(x.id)===b.dataset.edit);editing={id:String(r.id),...(r.data||{})};paint()});
   app.querySelectorAll("[data-del]").forEach(b=>b.onclick=async()=>{const r=data.manual.find(x=>String(x.id)===b.dataset.del);if(!r||!await irConfirm(`Удалить «${r.data?.text||r.title}»?`))return;await api.remove(r.id);paint()});
   bindForm();
  };
  const rowData=r=>({text:r.text,item:r.item,standard:r.standard,d_mm:r.d,length_mm:r.len,strength_class:r.cls,qty:r.qty!=null?r.qty:null,unit_mass_kg:null,marks:F.marksText(r.marks),note:r.sources?.length?"с чертежа: "+r.sources.join("; "):""});
  function formHtml(e){
   return`<div class="fst-form"><div class="fst-form-grid"><label class="wide">Обозначение (как на чертеже)<input name="text" value="${esc(e.text||"")}" placeholder="Болт М20-6gх60.58 ГОСТ 7798-70"></label><label>Количество всего, шт.<input name="qty" inputmode="decimal" value="${esc(e.qty??"")}" placeholder="пусто — по маркам"></label><label>Масса 1 шт., кг<input name="unit_mass_kg" inputmode="decimal" value="${esc(e.unit_mass_kg??"")}" placeholder="пусто — по ГОСТ"></label><label class="wide">Марки и количество на 1 марку<input name="marks" value="${esc(e.marks||"")}" placeholder="К-1:8; Б-2:4 — пусто, если метизы на весь объект"></label><label class="wide">Примечание<input name="note" value="${esc(e.note||"")}"></label></div><div class="fst-preview" id="fstPreview"></div><div class="fst-form-actions"><button class="primary" id="fstSave">Сохранить</button><button id="fstCancel">Отмена</button></div></div>`
  }
  function bindForm(){
   const box=app.querySelector(".fst-form");if(!box)return;
   const val=n=>box.querySelector(`[name="${n}"]`).value;
   const preview=()=>{const f=F.parse(val("text")),own=num(val("unit_mass_kg")),m=f?F.massOf(f):null,el=document.getElementById("fstPreview");
    el.innerHTML=!val("text").trim()?"":f?`${esc(F.ITEM_NAME[f.item]||f.item)}${f.d?", "+esc(sizeText(f)):""}${f.cls?", кл. "+esc(f.cls):""}${f.standard?", "+esc(f.standard):""} · масса 1 шт.: <b>${own!=null?g(own)+" (вручную)":m?.kg!=null?g(m.kg):"не найдена"}</b> <small>${esc(own!=null?"":m?.src||"")}</small>`:'<span class="fst-bad">Не похоже на метиз: укажите «Болт», «Гайка», «Шайба»… и ГОСТ</span>'};
   box.querySelectorAll("input").forEach(i=>i.addEventListener("input",preview));preview();
   document.getElementById("fstCancel").onclick=()=>{editing=null;paint()};
   document.getElementById("fstSave").onclick=async()=>{
    const text=val("text").trim();if(!text){alert("Укажите обозначение метиза.");return}
    const f=F.parse(text)||{},data={text,item:f.item||"",standard:f.standard||"",d_mm:f.d??null,length_mm:f.len??null,strength_class:f.cls||null,qty:num(val("qty")),unit_mass_kg:num(val("unit_mass_kg")),marks:val("marks").trim(),note:val("note").trim()};
    if(data.qty==null&&!F.parseMarks(data.marks).length){alert("Укажите количество всего или марки с количеством на 1 марку.");return}
    const payload={record_type:"fastener",title:text,data};
    if(editing.id)await api.update(editing.id,payload);else await api.create(payload);
    editing=null;paint()};
  }
  await paint();
  // (a page scrolled sideways before keeps the menu cut at the left)
  document.scrollingElement&&(document.scrollingElement.scrollLeft=0);
 };
 // The daily report: under the works, what the montage of the day used — before the day, on it, in all, left.
 async function reportBlock(oid,reportId){
  const card=document.getElementById("rvCard");if(!card||card.querySelector(".rv-fasteners-section"))return;
  const data=await F.load(oid);if(!data.rows.length)return;
  const report=data.reports.find(r=>String(r.id)===String(reportId));if(!report)return;
  const d=report.data||{},works=Array.isArray(d.items)?d.items:Array.isArray(d.works)?d.works:[];
  if(!works.some(w=>String(w?.mark_id||"").trim()&&w?.accounting_type!=="service"))return;
  const acc=F.account(data,report),rows=acc.rows.filter(r=>r.day>0);
  const noTable=acc.dayMarks.length?`<div class="rv-empty">${acc.dayMarks.length===1?"Марка":"Марки"} ${esc(acc.dayMarks.join(", "))} — на листах КМД нет ведомости метизов для ${acc.dayMarks.length===1?"неё":"них"}, метизы за день по ${acc.dayMarks.length===1?"ней":"ним"} не считаются.</div>`:"";
  const line=r=>`<tr><td><b>${esc(r.text)}</b>${r.montage?'<em class="fst-mont">монтажный</em>':""}</td><td class="n">${fmt(r.total)}<small>${kg(r.total_kg)} кг</small></td><td class="n">${fmt(r.before)}<small>${kg(r.before_kg)} кг</small></td><td class="n done">${fmt(r.day)}<small>${kg(r.day_kg)} кг</small></td><td class="n">${fmt(r.used)}<small>${kg(r.used_kg)} кг</small></td><td class="n left">${fmt(r.left)}<small>${kg(r.left_kg)} кг</small></td></tr>`;
  const t=acc.totals,sec=document.createElement("section");sec.className="rv-section rv-fasteners-section";
  sec.innerHTML=`<div class="rv-section-title"><h2>Метизы</h2><span>${data.mode==="manual"?"по ручной ведомости":"по ведомостям метизов КМД"}</span></div><div class="rv-totals"><div class="rv-total-card"><small>Было смонтировано до дня</small><b>${fmt(t.before)} шт. · ${kg(t.before_kg)} кг</b></div><div class="rv-total-card rv-accent-green"><small>За день</small><b>${fmt(t.day)} шт. · ${kg(t.day_kg)} кг</b></div><div class="rv-total-card"><small>Всего смонтировано</small><b>${fmt(t.used)} шт. · ${kg(t.used_kg)} кг</b></div><div class="rv-total-card rv-accent-amber"><small>Осталось</small><b>${fmt(t.left)} шт. · ${kg(t.left_kg)} кг</b></div></div>${rows.length?`<div class="rv-table-wrap"><table class="rv-work-table rv-fasteners-table"><thead><tr><th>Метиз</th><th>По ведомости</th><th>Было</th><th>За день</th><th>Всего</th><th>Осталось</th></tr></thead><tbody>${rows.map(line).join("")}</tbody></table></div>`:acc.dayMarks.length?"":'<div class="rv-empty">Смонтированные за день марки метизов по ведомости не требуют</div>'}${noTable}`;
  const works_=card.querySelector(".rv-works-section");if(works_)works_.after(sec);else card.append(sec)
 }
 const base=window.irReportsPage;
 if(typeof base==="function")window.irReportsPage=async(oid,opts={})=>{const out=await base(oid,opts);if(opts?.mode==="view"&&opts.reportId)try{await reportBlock(oid,opts.reportId)}catch(e){console.warn("fasteners report",e)}return out};
 window.irFastenersReportBlock=reportBlock;
 // The page loads after the runtime's first route: open the register when the tab starts on it.
 {const m=/^#\/objects\/object\/(\d+)\/fasteners$/.exec(location.hash);if(m)window.irFastenersPage(m[1])}
})();
