"use strict";
/*
 * IR Project: «Склад (ТМЦ)» объекта (просьба инженера 09.12.2026 «надо еще добавить склад объекта (тмц) туда писать
 * болгарки, диски, электроды, шуруповерты и тд»).
 * Записи раздела "warehouse", record_type "wh_move" — одно движение: op "in" приход, "out" выдача работнику, "back"
 * возврат на склад, "off" списание (со склада или с рук работника — поле who). data: {op,date,name,qty,unit,kind,who,
 * from,note,src,by}. kind "tool" — инструмент и оборудование (выданное числится на руках, возвращается), "cons" —
 * расходники (выданное считается израсходованным). Позиция склада = все движения с одним наименованием.
 * Расходы статьи «Материалы и расходники» (позиции data.items) и «СИЗ и спецодежда» (data.ppe) (финансы программы и чат объекта a-ts.kz/m) сразу
 * пишут приход: src.exp = id расхода (инженер 09.12.2026 «с расходов … на склад добавлять сразу»); правка и удаление
 * расхода пересоздают и убирают эти записи (irWarehouse.fromExpense / dropExpense).
 */
(function(){
 const SEC="warehouse",TYPE="wh_move";
 const OPS={in:"Приход",out:"Выдача",back:"Возврат",off:"Списание"};
 const KINDS={tool:"Инструмент",cons:"Расходник"};
 const UNITS=["шт","компл","пар","уп","кг","м","л"];
 const TOOL=/болгар|ушм|шуруп|дрел|перфорат|сварочн|инвертор|аппарат|генератор|удлинит|лестниц|стремян|домкрат|тал[ьи]|лебед|нивелир|уровень|рулетк|молот|кувалд|ключ|пояс|каск|страхов|резак|горелк|баллон|компрессор|пила|лобзик|фен|струбцин/i;
 // справочник «что к чему» — общий с телефоном (src/stock-kinds.js = server/pb_public/m/stock-kinds.js)
 const kindOf=(name,o)=>window.irStockKind?window.irStockKind.kindOf(name,o):(TOOL.test(String(name||""))?"tool":"cons");
 const esc=v=>String(v??"").replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
 const num=v=>{const n=Number(String(v??"").replace(/\s/g,"").replace(",","."));return Number.isFinite(n)?n:0};
 const fmt=v=>{const n=Math.round(num(v)*1000)/1000;return n.toLocaleString("ru-RU",{maximumFractionDigits:3})};
 const dmy=v=>{const s=String(v||"").slice(0,10);if(!/^\d{4}-\d{2}-\d{2}$/.test(s))return s||"—";const[y,m,d]=s.split("-");return`${d}.${m}.${y}`};
 const today=()=>{const d=new Date();return new Date(d-d.getTimezoneOffset()*6e4).toISOString().slice(0,10)};
 const norm=s=>String(s||"").toLowerCase().replace(/ё/g,"е").replace(/\s+/g," ").trim();
 const title=d=>`${OPS[d.op]||"Движение"} · ${d.name}`;
 const moveOf=r=>({id:r.id,...(r.data||{}),qty:num(r.data?.qty)});

 // Остатки: по каждому наименованию — пришло, на складе, выдано, на руках по работникам, списано.
 function balance(moves){
  const items=new Map();
  const item=m=>{const k=norm(m.name);if(!items.has(k))items.set(k,{key:k,name:m.name,unit:m.unit||"шт",kind:m.kind||kindOf(m.name),came:0,stock:0,issued:0,off:0,hands:new Map(),last:""});return items.get(k)};
  const ordered=moves.slice().sort((a,b)=>String(a.date||"").localeCompare(String(b.date||""))||Number(a.id)-Number(b.id));
  for(const m of ordered){if(!m.name||!(m.qty>0))continue;const it=item(m);it.name=m.name;if(m.unit)it.unit=m.unit;if(m.kind)it.kind=m.kind;if(String(m.date||"")>it.last)it.last=String(m.date||"");
   const who=String(m.who||"").trim(),hand=k=>it.hands.set(k,(it.hands.get(k)||0)+0);
   if(m.op==="in"){it.came+=m.qty;it.stock+=m.qty}
   else if(m.op==="out"){it.stock-=m.qty;it.issued+=m.qty;if(who){hand(who);it.hands.set(who,it.hands.get(who)+m.qty)}}
   else if(m.op==="back"){it.stock+=m.qty;if(who){hand(who);it.hands.set(who,it.hands.get(who)-m.qty)}}
   else if(m.op==="off"){it.off+=m.qty;if(who){hand(who);it.hands.set(who,it.hands.get(who)-m.qty)}else it.stock-=m.qty}}
  for(const it of items.values()){it.onHands=it.kind==="tool"?[...it.hands.values()].reduce((s,v)=>s+Math.max(0,v),0):0;
   for(const [k,v] of it.hands)if(it.kind!=="tool"||v<=1e-9)it.hands.delete(k)}
  return [...items.values()].sort((a,b)=>a.name.localeCompare(b.name,"ru"))
 }

 // Приход со строк расхода (финансы программы): старые записи этого расхода убираются (в корзину), новые пишутся.
 async function fromExpense(oid,exp){
  const api=irProject.data.forObject(String(oid)).section(SEC),id=String(exp?.id||"");if(!id)return 0;
  const rows=await api.list().catch(()=>[]),old=rows.filter(r=>String(r.data?.src?.exp||"")===id);
  const d=exp.data||exp,lines=[],known=window.irStockKind?.knownFrom(rows.map(r=>r.data))||new Map();
  if(["materials","ppe"].includes(d.category)){
   if(d.category==="materials"&&!d.stock_off)for(const x of Array.isArray(d.items)?d.items:[])if(String(x.name||"").trim()&&num(x.qty)>0)lines.push({name:String(x.name).trim(),qty:num(x.qty),unit:x.unit||"шт",kind:x.kind||kindOf(x.name,{known,price:x.price}),who:""});
   if(d.category==="ppe")for(const x of Array.isArray(d.ppe)?d.ppe:[])if(String(x.item||"").trim())lines.push({name:String(x.item).trim(),qty:num(x.qty)||1,unit:"шт",kind:kindOf(x.item,{known,price:x.price}),who:String(x.worker||"").trim()})}
  const same=old.length===lines.length&&old.every((r,i)=>{const a=r.data||{},b=lines[i];return a.name===b.name&&num(a.qty)===b.qty&&a.date===(d.date||"")&&(a.who||"")===(b.who||"")});
  if(same)return lines.length;
  for(const r of old)await api.remove(r.id);
  const from=String(d.who||"").trim(),by=window.irAccount?.name?.()||"";
  for(const x of lines){
   const base={date:d.date||today(),name:x.name,qty:x.qty,unit:x.unit,kind:x.kind,from,note:"",src:{exp:id},by};
   await api.create({record_type:TYPE,title:title({op:"in",...base}),data:{op:"in",...base,who:""}});
   // СИЗ из расхода уже выданы работникам — сразу выдача
   if(x.who)await api.create({record_type:TYPE,title:title({op:"out",...base}),data:{op:"out",...base,who:x.who,from:""}});
  }
  return lines.length
 }
 async function dropExpense(oid,expId){
  const api=irProject.data.forObject(String(oid)).section(SEC),id=String(expId||"");if(!id)return;
  for(const r of (await api.list().catch(()=>[])).filter(r=>String(r.data?.src?.exp||"")===id))await api.remove(r.id)
 }

 async function page(objectId){
  const oid=String(objectId||"");if(!oid)return;
  const app=document.getElementById("app"),api=irProject.data.forObject(oid).section(SEC),object=await irProject.data.objects.get(oid);
  if(!object){location.hash="/objects";return}
  if(window.irAccess&&!irAccess.canView(SEC)){location.hash=`/objects/object/${oid}`;return}
  const canEdit=()=>window.irAccess?irAccess.canEdit(SEC):false;
  let rows=await api.list().catch(()=>[]),tab=sessionStorage.getItem("ir-wh-tab")||"stock",query="";
  let workers=[];try{const v=await window.irCompanyData?.get("workers");const list=Array.isArray(v?.list)?v.list:[];const mine=list.filter(w=>(w.objects||[]).map(String).includes(oid));workers=(mine.length?mine:list).map(w=>String(w.name||"").trim()).filter(Boolean)}catch{}
  const moves=()=>rows.filter(r=>r.record_type===TYPE||r.data?.op).map(moveOf);
  const icon={edit:'<svg viewBox="0 0 24 24"><path d="M4 20h4L19 9l-4-4L4 16v4Z"/><path d="m13.5 6.5 4 4"/></svg>',del:'<svg viewBox="0 0 24 24"><path d="M4 7h16"/><path d="M9 7V4h6v3"/><path d="m6 7 1 13h10l1-13"/><path d="M10 11v5M14 11v5"/></svg>'};
  const match=s=>!query||norm(s).includes(norm(query));

  function stockHtml(items){
   const list=items.filter(it=>match(it.name));
   if(!list.length)return`<div class="wh-empty">${items.length?"Ничего не найдено":"Склад пуст"}</div>`;
   return`<div class="wh-table wh-stock"><div class="wh-th"><span>Наименование</span><span>Вид</span><span>Пришло</span><span>Выдано</span><span>На складе</span><span>На руках</span><span></span></div>${list.map(it=>{const low=it.stock<=1e-9;return`<div class="wh-tr" data-item="${esc(it.key)}"><b class="wh-name">${esc(it.name)}</b>${canEdit()?`<button type="button" class="wh-kind ${it.kind}" data-kind-flip="${esc(it.key)}" title="Нажмите, чтобы сменить вид">${KINDS[it.kind]||""}</button>`:`<span class="wh-kind ${it.kind}">${KINDS[it.kind]||""}</span>`}<span>${fmt(it.came)} ${esc(it.unit)}</span><span>${fmt(it.issued)} ${esc(it.unit)}</span><b class="${low?"wh-zero":"wh-ok"}">${fmt(it.stock)} ${esc(it.unit)}</b><span>${it.kind==="tool"?(it.onHands>0?fmt(it.onHands)+" "+esc(it.unit):"—"):"—"}</span><div class="wh-acts">${canEdit()?`<button type="button" data-op="out" data-name="${esc(it.name)}" ${low?"disabled":""}>Выдать</button><button type="button" class="wh-ico" data-item-edit="${esc(it.key)}" title="Изменить">${icon.edit}</button>`:""}</div></div>`}).join("")}</div>`
  }
  function handsHtml(items){
   const by=new Map();for(const it of items)if(it.kind==="tool")for(const [w,q] of it.hands){if(!(q>1e-9))continue;if(!by.has(w))by.set(w,[]);by.get(w).push({it,q})}
   const people=[...by.keys()].filter(w=>match(w)||by.get(w).some(x=>match(x.it.name))).sort((a,b)=>a.localeCompare(b,"ru"));
   if(!people.length)return`<div class="wh-empty">${by.size?"Ничего не найдено":"Инструмент на руках не числится"}</div>`;
   return`<div class="wh-hands">${people.map(w=>`<section class="wh-person"><h3>${esc(w)}</h3>${by.get(w).map(x=>`<div class="wh-hand"><span>${esc(x.it.name)}</span><b>${fmt(x.q)} ${esc(x.it.unit)}</b>${canEdit()?`<button type="button" data-op="back" data-name="${esc(x.it.name)}" data-who="${esc(w)}">Вернуть</button>`:""}</div>`).join("")}</section>`).join("")}</div>`
  }
  function movesHtml(all){
   const list=all.filter(m=>match(m.name)||match(m.who)||match(m.from)).sort((a,b)=>String(b.date||"").localeCompare(String(a.date||""))||Number(b.id)-Number(a.id));
   if(!list.length)return`<div class="wh-empty">${all.length?"Ничего не найдено":"Движений пока нет"}</div>`;
   return`<div class="wh-table wh-moves"><div class="wh-th"><span>Дата</span><span>Операция</span><span>Наименование</span><span>Кол-во</span><span>Кому / от кого</span><span>Примечание</span><span></span></div>${list.map(m=>`<div class="wh-tr"><span>${dmy(m.date)}</span><span class="wh-op ${esc(m.op)}">${OPS[m.op]||""}</span><b class="wh-name">${esc(m.name)}</b><span>${fmt(m.qty)} ${esc(m.unit||"шт")}</span><span>${esc(m.who||m.from||"—")}</span><span class="wh-note">${esc(m.note||"")}${m.src?.exp?'<em>из расхода</em>':""}</span><div class="wh-acts">${canEdit()?`<button type="button" class="wh-ico" data-edit="${esc(m.id)}" title="Изменить">${icon.edit}</button><button type="button" class="wh-ico wh-del" data-delete="${esc(m.id)}" title="Удалить">${icon.del}</button>`:""}</div></div>`).join("")}</div>`
  }
  function dialogHtml(){if(!canEdit())return"";return`<dialog id="whDialog" class="wh-dialog"><form id="whForm" novalidate autocomplete="off"><input type="hidden" name="id"><div class="wh-form-head"><h2 id="whTitle">Приход</h2><button type="button" class="wh-x" id="whX">×</button></div>
   <div class="wh-seg" id="whSeg">${Object.entries(OPS).map(([k,v])=>`<button type="button" data-seg="${k}">${v}</button>`).join("")}</div><input type="hidden" name="op">
   <div class="wh-grid"><label class="wh-wide">Наименование<input name="name" list="whNames" required placeholder="Болгарка Makita 125"></label>
   <label>Количество<input name="qty" inputmode="decimal" required placeholder="1"></label><label>Ед.<input name="unit" list="whUnits" placeholder="шт"></label>
   <label data-f="kind">Вид<select name="kind"><option value="tool">Инструмент</option><option value="cons">Расходник</option></select></label>
   <label>Дата<input type="date" name="date" required></label>
   <label class="wh-wide" data-f="who"><span id="whWhoL">Кому</span><input name="who" list="whWorkers" placeholder="ФИО работника"></label>
   <label class="wh-wide" data-f="from">Поставщик / накладная<input name="from" placeholder="Необязательно"></label>
   <label class="wh-wide">Примечание<input name="note" placeholder="Необязательно"></label></div>
   <div class="wh-err" id="whErr" hidden></div><div class="actions"><button type="button" id="whCancel">Отмена</button><button type="submit" class="primary">Сохранить</button></div></form>
   <datalist id="whUnits">${UNITS.map(u=>`<option value="${u}">`).join("")}</datalist><datalist id="whWorkers">${[...new Set(workers)].map(w=>`<option value="${esc(w)}">`).join("")}</datalist><datalist id="whNames"></datalist></dialog>
   <dialog id="whItemDialog" class="wh-dialog"><form id="whItemForm" novalidate autocomplete="off"><input type="hidden" name="key"><div class="wh-form-head"><h2>Позиция склада</h2><button type="button" class="wh-x" id="whItemX">×</button></div>
   <div class="wh-grid"><label class="wh-wide">Наименование<input name="name" required></label><label>Ед.<input name="unit" list="whUnits"></label><label>Вид<select name="kind"><option value="tool">Инструмент</option><option value="cons">Расходник</option></select></label></div>
   <div class="wh-err" id="whItemErr" hidden></div><div class="actions"><button type="button" class="wh-danger" id="whItemDel">Удалить позицию</button><span></span><button type="button" id="whItemCancel">Отмена</button><button type="submit" class="primary">Сохранить</button></div></form></dialog>`}

  function draw(){
   const all=moves(),items=balance(all),onHands=items.reduce((s,it)=>s+it.hands.size,0),zero=items.filter(it=>it.stock<=1e-9).length,last=all.reduce((s,m)=>String(m.date||"")>s?String(m.date||""):s,"");
   const people=new Set();for(const it of items)for(const w of it.hands.keys())people.add(w);
   const body=tab==="hands"?handsHtml(items):tab==="moves"?movesHtml(all):stockHtml(items);
   app.innerHTML=`<div class="warehouse-page"><div class="wh-head"><div><h1>Склад (ТМЦ)</h1><p>${esc(object.name||"")}</p></div>${canEdit()?`<div class="wh-head-acts"><button type="button" class="primary" data-op="in">＋ Приход</button><button type="button" data-op="out">Выдать</button><button type="button" data-op="back">Вернуть</button><button type="button" data-op="off">Списать</button></div>`:""}</div>
    <div class="wh-summary"><div><span>Наименований</span><b>${items.length}</b></div><div><span>Закончилось</span><b class="${zero?"wh-zero":""}">${zero}</b></div><div><span>Работников с инструментом</span><b>${people.size}</b></div><div><span>Последнее движение</span><b>${last?dmy(last):"—"}</b></div></div>
    <div class="wh-card"><div class="wh-bar"><div class="wh-tabs">${[["stock","Остатки"],["hands","На руках"],["moves","Движение"]].map(([k,v])=>`<button type="button" data-tab="${k}" class="${tab===k?"on":""}">${v}</button>`).join("")}</div><input class="wh-search" id="whSearch" placeholder="Поиск" value="${esc(query)}"></div>${body}</div>${dialogHtml()}</div>`;
   app.querySelectorAll("[data-tab]").forEach(b=>b.onclick=()=>{tab=b.dataset.tab;sessionStorage.setItem("ir-wh-tab",tab);draw()});
   const s=document.getElementById("whSearch");s.oninput=()=>{query=s.value;const pos=s.selectionStart;draw();const n=document.getElementById("whSearch");n.focus();try{n.setSelectionRange(pos,pos)}catch{}};
   if(canEdit())wire(all,items);
  }

  function wire(all,items){
   const dlg=document.getElementById("whDialog"),f=document.getElementById("whForm"),E=f.elements,err=document.getElementById("whErr");
   const names=document.getElementById("whNames");
   const setOp=op=>{E.op.value=op;f.querySelectorAll("[data-seg]").forEach(b=>b.classList.toggle("on",b.dataset.seg===op));
    document.getElementById("whTitle").textContent=OPS[op];f.querySelector('[data-f="from"]').hidden=op!=="in";f.querySelector('[data-f="who"]').hidden=op==="in";
    document.getElementById("whWhoL").textContent=op==="back"?"От кого":op==="off"?"С кого (пусто — со склада)":"Кому";
    const pool=op==="in"?items:op==="out"?items.filter(it=>it.stock>1e-9):op==="back"?items.filter(it=>it.kind==="tool"&&it.hands.size):items;
    names.innerHTML=pool.map(it=>`<option value="${esc(it.name)}">`).join("");kindRow()};
   const kindRow=()=>{const it=items.find(x=>x.key===norm(E.name.value));f.querySelector('[data-f="kind"]').hidden=E.op.value!=="in"||!!it;if(it&&!E.id.value){E.unit.value=it.unit;E.kind.value=it.kind}};
   E.name.oninput=()=>{const it=items.find(x=>x.key===norm(E.name.value));if(it)E.unit.value=it.unit;else if(E.op.value==="in"&&!E.id.value)E.kind.value=kindOf(E.name.value);kindRow()};
   const open=(op,m={})=>{f.reset();err.hidden=true;E.id.value=m.id||"";E.name.value=m.name||"";E.qty.value=m.qty?fmt(m.qty):"";E.unit.value=m.unit||"шт";E.kind.value=m.kind||kindOf(m.name);E.date.value=m.date||today();E.who.value=m.who||"";E.from.value=m.from||"";E.note.value=m.note||"";
    f.querySelector("#whSeg").hidden=!!m.id;setOp(op);dlg.showModal();(m.name?E.qty:E.name).focus()};
   app.querySelectorAll("[data-op]").forEach(b=>b.onclick=()=>open(b.dataset.op,{name:b.dataset.name||"",who:b.dataset.who||""}));
   f.querySelectorAll("[data-seg]").forEach(b=>b.onclick=()=>setOp(b.dataset.seg));
   document.getElementById("whX").onclick=document.getElementById("whCancel").onclick=()=>dlg.close();
   app.querySelectorAll("[data-edit]").forEach(b=>b.onclick=()=>{const m=all.find(x=>String(x.id)===String(b.dataset.edit));if(m)open(m.op,m)});
   app.querySelectorAll("[data-delete]").forEach(b=>b.onclick=async()=>{const m=all.find(x=>String(x.id)===String(b.dataset.delete));if(!m||!await irConfirm(`Удалить запись «${OPS[m.op]}: ${m.name} — ${fmt(m.qty)} ${m.unit||"шт"}»?`))return;await api.remove(m.id);await reload()});
   f.onsubmit=async e=>{e.preventDefault();err.hidden=true;const bad=t=>{err.textContent=t;err.hidden=false};
    const op=E.op.value,name=String(E.name.value||"").trim(),qty=num(E.qty.value),who=String(E.who.value||"").trim(),id=String(E.id.value||"");
    if(!name)return bad("Укажите наименование.");if(!(qty>0))return bad("Укажите количество больше 0.");if(!E.date.value)return bad("Укажите дату.");
    if((op==="out"||op==="back")&&!who)return bad(op==="out"?"Укажите, кому выдано.":"Укажите, от кого возврат.");
    const it=items.find(x=>x.key===norm(name));if(op!=="in"&&!it)return bad("Такой позиции на складе нет — сначала приход.");
    const prev=id?all.find(x=>String(x.id)===id):null,back=(o,q)=>prev&&prev.op===o&&norm(prev.name)===norm(name)?q:0;
    if(op==="out"||(op==="off"&&!who)){const have=it.stock+back(op,prev?.qty||0);if(qty>have+1e-9)return bad(`На складе только ${fmt(have)} ${it.unit}.`)}
    if(it?.kind==="tool"&&(op==="back"||(op==="off"&&who))){const have=(it.hands.get(who)||0)+(prev&&prev.op===op&&String(prev.who||"")===who?prev.qty:0);if(qty>have+1e-9)return bad(have>0?`У ${who} на руках только ${fmt(have)} ${it.unit}.`:`У ${who} эта позиция не числится.`)}
    const data={op,date:E.date.value,name:it&&op!=="in"?it.name:name,qty,unit:String(E.unit.value||"").trim()||it?.unit||"шт",kind:it?it.kind:E.kind.value,who:op==="in"?"":who,from:op==="in"?String(E.from.value||"").trim():"",note:String(E.note.value||"").trim(),by:prev?.by||window.irAccount?.name?.()||""};
    if(prev?.src)data.src=prev.src;
    const payload={record_type:TYPE,title:title(data),data};
    if(id)await api.update(id,payload);else await api.create(payload);dlg.close();await reload()};
   // позиция: название, ед., вид — во всех её движениях; удалить — все движения (в корзину)
   const ofItem=k=>rows.filter(r=>norm(r.data?.name)===k);
   const idlg=document.getElementById("whItemDialog"),fi=document.getElementById("whItemForm"),I=fi.elements,ierr=document.getElementById("whItemErr");
   app.querySelectorAll("[data-item-edit]").forEach(b=>b.onclick=()=>{const it=items.find(x=>x.key===b.dataset.itemEdit);if(!it)return;fi.reset();ierr.hidden=true;I.key.value=it.key;I.name.value=it.name;I.unit.value=it.unit;I.kind.value=it.kind;idlg.showModal()});
   app.querySelectorAll("[data-kind-flip]").forEach(b=>b.onclick=async()=>{const k=b.dataset.kindFlip,it=items.find(x=>x.key===k);if(!it)return;const kind=it.kind==="tool"?"cons":"tool";b.disabled=true;
    for(const r of ofItem(k)){const d={...r.data,kind};await api.update(r.id,{record_type:r.record_type||TYPE,title:title(d),data:d})}await reload()});
   document.getElementById("whItemX").onclick=document.getElementById("whItemCancel").onclick=()=>idlg.close();
   fi.onsubmit=async e=>{e.preventDefault();const name=String(I.name.value||"").trim();if(!name){ierr.textContent="Укажите наименование.";ierr.hidden=false;return}
    const k=I.key.value,other=items.find(x=>x.key===norm(name)&&x.key!==k);if(other&&!await irConfirm(`Позиция «${other.name}» уже есть. Объединить?`))return;
    for(const r of ofItem(k)){const d={...r.data,name,unit:String(I.unit.value||"").trim()||"шт",kind:I.kind.value};await api.update(r.id,{record_type:r.record_type||TYPE,title:title(d),data:d})}
    idlg.close();await reload()};
   document.getElementById("whItemDel").onclick=async()=>{const k=I.key.value,list=ofItem(k),it=items.find(x=>x.key===k);
    if(!list.length||!await irConfirm(`Удалить позицию «${it?.name||""}» и все её движения (${list.length})?`))return;for(const r of list)await api.remove(r.id);idlg.close();await reload()};
  }
  async function reload(){rows=await api.list().catch(()=>[]);draw()}
  draw();
 }
 window.irWarehouse={page,balance,kindOf,fromExpense,dropExpense,OPS,KINDS};
 window.irWarehousePage=page;
})();
