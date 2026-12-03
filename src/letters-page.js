"use strict";
/*
 * «Исходящие письма» объекта (route #/objects/object/<id>/letters): список писем, письмо — исходящий номер и дата,
 * «на №», адресат, адрес почты, заголовок, текст в редакторе программы (жирный, курсив, подчёркнутый, списки,
 * выравнивание), подпись и исполнитель; выгрузка в Word / PDF на бланке компании и отправка на почту прямо отсюда.
 * Вход в почту — Настройки → «Почта» (window.irMailSettings, тот же диалог открывается и отсюда).
 * Записи раздела объекта «letters» (record_type «letter»); бланк и почта — общие для программы (src/mail-smtp.js).
 * Права: как у ежедневных отчётов.
 */
(()=>{
 const L=window.irLetters;if(!L)return;
 const esc=v=>String(v??"").replace(/[&<>\"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
 const arr=v=>Array.isArray(v)?v:[];
 const canEdit=()=>window.irAccess?window.irAccess.canEdit("letters"):false;
 const call=(channel,payload)=>window.irProject?.ai?.invoke?irProject.ai.invoke(channel,payload):Promise.reject(Error("Нет связи с программой"));
 const errText=e=>/No handler|не зарегистр/i.test(String(e?.message||e))?"Почта и выгрузка писем заработают после перезапуска программы (обновление уже установлено): закройте IR Project и откройте снова.":String(e?.message||e).replace(/^Error invoking remote method '[^']+': (Error: )?/,"");
 const today=()=>new Date(Date.now()-new Date().getTimezoneOffset()*6e4).toISOString().slice(0,10);
 const when=iso=>{const d=new Date(iso);return isNaN(d)?"":d.toLocaleString("ru-RU",{day:"2-digit",month:"2-digit",year:"numeric",hour:"2-digit",minute:"2-digit"})};
 const icon=p=>`<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${p}</svg>`;
 const TOOLS=[
  ["bold","Жирный (Ctrl+B)","<b>Ж</b>"],["italic","Курсив (Ctrl+I)","<i>К</i>"],["underline","Подчёркнутый (Ctrl+U)","<u>Ч</u>"],null,
  ["insertUnorderedList","Маркированный список",icon('<path d="M9 6h11M9 12h11M9 18h11"/><circle cx="4.5" cy="6" r="1"/><circle cx="4.5" cy="12" r="1"/><circle cx="4.5" cy="18" r="1"/>')],
  ["insertOrderedList","Нумерованный список",icon('<path d="M10 6h10M10 12h10M10 18h10M4 4v4M3 18h3l-3 2h3"/>')],null,
  ["justifyLeft","По левому краю",icon('<path d="M4 6h16M4 10h10M4 14h16M4 18h10"/>')],["justifyCenter","По центру",icon('<path d="M4 6h16M7 10h10M4 14h16M7 18h10"/>')],
  ["justifyRight","По правому краю",icon('<path d="M4 6h16M10 10h10M4 14h16M10 18h10"/>')],["justifyFull","По ширине",icon('<path d="M4 6h16M4 10h16M4 14h16M4 18h16"/>')],null,
  ["insertTable","Вставить таблицу",icon('<rect x="3" y="4" width="18" height="16" rx="1.5"/><path d="M3 10h18M3 15h18M9 4v16M15 4v16"/>')],null,
  ["removeFormat","Убрать оформление",icon('<path d="M6 4h12M12 4l-4 16M4 20l16-16"/>')],["undo","Отменить (Ctrl+Z)",icon('<path d="M9 14 4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/>')],["redo","Вернуть (Ctrl+Y)",icon('<path d="m15 14 5-5-5-5"/><path d="M20 9H10a6 6 0 0 0 0 12h3"/>')]];
 // Таблица в письме (инженер 03.12.2026): строки и столбцы добавляются и удаляются у ячейки с курсором.
 const TBL=[["row+","Добавить строку ниже","＋ строка"],["col+","Добавить столбец справа","＋ столбец"],["row-","Удалить строку","− строка"],["col-","Удалить столбец","− столбец"],["vtop","Текст в ячейке — сверху","⤒"],["vmid","Текст в ячейке — по середине высоты","↕"],["vbot","Текст в ячейке — снизу","⤓"],["eq","Все столбцы одной ширины","Столбцы поровну"],["del","Удалить таблицу","Удалить таблицу"]];
 // Под таблицей в конце письма — пустая строка, чтобы было куда писать дальше.
 const editorHtml=h=>{const b=L.blocksFromHtml(h||"");return L.blocksHtml(b)+(b.length&&b[b.length-1].table?"<p><br></p>":"")};
 const tableHtml=(r,c)=>`<table class="lt"><tbody>${Array.from({length:r},()=>`<tr>${Array.from({length:c},()=>"<td><br></td>").join("")}</tr>`).join("")}</tbody></table><p><br></p>`;
 // Бланк и почта программы (главный процесс); до перезапуска программы каналов ещё нет.
 let mailInfo=null;
 const loadMail=async()=>{try{mailInfo=await call("ai-settings:mail-info")}catch(e){mailInfo={error:errText(e),letterhead:{}}}return mailInfo};
 async function companyHead(){
  const head={...(mailInfo?.letterhead||{})};let company=null;try{company=await irProject.company?.get?.()}catch{}
  if(!head.org&&company?.name)head.org=company.name;head.sender=company?.name||head.org||"";
  if(company?.logo)try{const url=await irProject.images.read(company.logo);if(url)head.logo=await pngOf(url)}catch(e){console.warn("letter logo",e)}
  return head
 }
 // Логотип для Word — PNG (webp Word не читает) и его пропорция.
 async function pngOf(url){
  const img=new Image();await new Promise((ok,no)=>{img.onload=ok;img.onerror=no;img.src=url});
  const k=Math.min(1,600/Math.max(img.naturalWidth,img.naturalHeight)),c=document.createElement("canvas");c.width=Math.max(1,Math.round(img.naturalWidth*k));c.height=Math.max(1,Math.round(img.naturalHeight*k));
  c.getContext("2d").drawImage(img,0,0,c.width,c.height);const blob=await new Promise(ok=>c.toBlob(ok,"image/png"));
  return{url,type:"image/png",data:new Uint8Array(await blob.arrayBuffer()),ratio:c.height/c.width}
 }
 // Письма и сохранённые адресаты всех объектов: исходящий номер — общий для компании и не повторяется
 // (инженер 03.12.2026 «нумерация не должна повторяться, нельзя создавать с одним и тем же номером»).
 async function allRecords(){
  const out={letters:[],addressees:[]};try{const objs=await irProject.data.objects.list();
   for(const o of arr(objs)){const rows=await irProject.data.forObject(o.id).section("letters").list().catch(()=>[]);
    for(const r of rows){const t=r.record_type||"letter";
     if(t==="letter"&&r.data?.number)out.letters.push({oid:String(o.id),id:Number(r.id)||0,n:String(r.data.number),object:o.name||""});
     else if(t==="addressee"&&r.data?.to)out.addressees.push({oid:String(o.id),id:r.id,to:String(r.data.to),email:String(r.data.email||"")})}}}catch{}
  out.letters.sort((a,b)=>b.id-a.id);return out
 }
 const allNumbers=async()=>(await allRecords()).letters.map(x=>x.n);
 const noKey=v=>String(v||"").toLowerCase().replace(/[\s№#\-‐-―−_]+/g,"");// «АТ-2», «ат 2», «№ АТ‑2» — один номер
 const letterOf=(d,qr)=>({...d,blocks:L.blocksFromHtml(d.html||""),qr:qr||null});
 const files=async(d,head,qr)=>{const x=letterOf(d,qr);return{name:L.fileName(d,head?.sender),html:L.toHtml(x,head),docx:L.toDocx(x,head)}};
 // QR-подпись: SHA-256 текста письма и PNG кода для Word (в PDF код — SVG).
 const sha256=async t=>L.sha256(t);
 async function qrPng(m){const n=m.length,b=2,k=10,c=document.createElement("canvas");c.width=c.height=(n+2*b)*k;const g=c.getContext("2d");g.fillStyle="#fff";g.fillRect(0,0,c.width,c.height);g.fillStyle="#000";
  for(let y=0;y<n;y++)for(let x=0;x<n;x++)if(m[y][x])g.fillRect((x+b)*k,(y+b)*k,k,k);const blob=await new Promise(ok=>c.toBlob(ok,"image/png"));return new Uint8Array(await blob.arrayBuffer())}

 window.irLettersPage=async oid=>{
  const app=document.getElementById("app"),api=irProject.data.forObject(oid).section("letters"),object=await irProject.data.objects.get(oid);
  let ctrs=[],objSet=null,rows=[],cur=null,query="",note="",noteKind="",saveTimer=null,dirty=false,busy=false,headOpen=false;
  const reload=async()=>{rows=(await api.list().catch(()=>[])).filter(r=>(r.record_type||"letter")==="letter").sort((a,b)=>String(b.data?.date||"").localeCompare(String(a.data?.date||""))||Number(b.id)-Number(a.id))};
  await Promise.all([reload(),loadMail()]);await loadObj();
  const say=(text,kind="")=>{note=text;noteKind=kind;const n=app.querySelector("[data-note]");if(n){n.className="ltr-note "+kind;n.textContent=text}};
  const routeOk=()=>new RegExp(`^/objects/object/${oid}/letters$`).test(location.hash.slice(1));
  // ---- список ----
  function listHtml(){
   const q=query.trim().toLowerCase(),shown=rows.filter(r=>!q||[r.data?.number,r.data?.title,r.data?.to,r.data?.email].join(" ").toLowerCase().includes(q));
   // «Кому» в списке: фирма адресата целиком, под ней — кому лично (инженер 03.12.2026 «адресат???»)
   const toCell=d=>{const ls=String(d.to||"").split(/\r?\n/).map(x=>x.trim()).filter(Boolean),firm=L.firmOf?L.firmOf(d):"",who=firm?ls.filter(x=>!/[«"]/.test(x)).join(", "):"";return`<span class="ltr-to" title="${esc(ls.join("\n"))}">${firm?`<b>${esc(firm)}</b>${who?`<small>${esc(who)}</small>`:""}`:esc(ls.join(", "))}</span>`};
   const status=d=>{const s=arr(d.sent);if(!s.length)return'<span class="ltr-badge draft">Черновик</span>';const last=s[s.length-1];return`<span class="ltr-badge sent" title="${esc(s.map(x=>when(x.at)+" → "+arr(x.to).join(", ")).join("\n"))}">Отправлено ${esc(when(last.at))}</span><small>${esc(arr(last.to).join(", "))}</small>`};
   return`<div class="ltr-tools"><input id="ltrSearch" placeholder="Поиск по номеру, заголовку, адресату" value="${esc(query)}">${canEdit()?'<button class="primary" id="ltrNew">＋ Новое письмо</button>':""}</div>
   ${shown.length?`<div class="ltr-table"><div class="ltr-row head"><span>Исх. №</span><span>Дата</span><span>Кому</span><span>Заголовок</span><span>Статус</span><span></span></div>${shown.map(r=>{const d=r.data||{};return`<div class="ltr-row" role="button" tabindex="0" data-open="${r.id}"><b>${esc(d.number||"б/н")}</b><span>${esc(L.ruDate(d.date))}</span>${toCell(d)}<span class="ltr-title">${esc(d.title||"Без заголовка")}</span><span class="ltr-st">${status(d)}</span><span class="ltr-act">${canEdit()?`<button type="button" data-del="${r.id}" title="Удалить письмо"><svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6"/></svg></button><button type="button" data-copy="${r.id}" title="Копировать письмо"><svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/></svg></button>`:""}</span></div>`}).join("")}</div>`
   :`<div class="ltr-empty">${rows.length?"Ничего не найдено":"Писем пока нет."+(canEdit()?" Нажмите «＋ Новое письмо».":"")}</div>`}`
  }
  function headHtml(){
   const h=mailInfo?.letterhead||{},ed=canEdit()&&!mailInfo?.error?"":"disabled";
   return`<div class="ltr-card"><button class="ltr-card-head" id="ltrHeadToggle"><h2>Бланк письма</h2><small>Шапка (по-русски и по-казахски), реквизиты, начало номера, подпись и исполнитель — для всех объектов. Логотип — из профиля компании, по центру шапки.</small><span>${headOpen?"▲":"▼"}</span></button>
   ${headOpen?`${mailInfo?.error?`<div class="ltr-note err">${esc(mailInfo.error)}</div>`:""}<div class="ltr-grid"><label class="wide">Шапка слева (по-русски)<textarea data-h="org" rows="5" placeholder="Республика Казахстан&#10;город …&#10;&#10;«Компания»&#10;Товарищество с ограниченной ответственностью" ${ed}>${esc(h.org||"")}</textarea></label><label class="wide">Шапка справа (по-казахски)<textarea data-h="orgKz" rows="5" placeholder="Қазақстан Республикасы&#10;… қаласы&#10;&#10;«Компания»&#10;Жауапкершілігі Шектеулі Серіктестік" ${ed}>${esc(h.orgKz||"")}</textarea></label><label class="full">Реквизиты под чертой (адрес, телефон, БИН, ИИК, банк, БИК, почта)<textarea data-h="details" rows="2" ${ed}>${esc(h.details||"")}</textarea></label>
   <label>Начало номера<input data-h="prefix" placeholder="напр. ИСХ-26/ или ИСХ-1" title="Буквы перед номером. Если в конце число — с него начнётся нумерация" value="${esc(h.prefix||"")}" ${ed}></label><label>Должность подписанта<textarea data-h="signPosition" rows="2" placeholder="Директор ТОО «…»" ${ed}>${esc(h.signPosition||"")}</textarea></label><label>ФИО подписанта<input data-h="signName" placeholder="И.И. Иванов" value="${esc(h.signName||"")}" ${ed}></label><label>Исполнитель<textarea data-h="executor" rows="2" placeholder="Исп.: Петров П.П.&#10;тел. +7 …" ${ed}>${esc(h.executor||"")}</textarea></label></div>
   ${ed?"":'<div class="ltr-actions"><button id="ltrHeadSave">Сохранить бланк</button></div>'}`:""}</div>`
  }
  // Объект и договор: полное название и договор подставляются в каждое новое письмо этого объекта.
  // договоры объекта с галочкой «Исходящие письма» (инженер 02.12.2026) — на выбор в поле «Договор», один — сам по умолчанию
  const ctrText=c=>{const d=c.data||{},m=String(d.date||"").match(/^(\d{4})-(\d{2})-(\d{2})/);return"№ "+(d.number||"—")+(m?` от ${m[3]}.${m[2]}.${m[1]} г.`:"")};
  const ctrList=()=>ctrs.length?`<datalist id="ltrCtrList">${ctrs.map(c=>`<option value="${esc(ctrText(c))}">`).join("")}</datalist>`:"";
  async function loadObj(){const all=await api.list().catch(()=>[]);objSet=all.find(r=>r.record_type==="settings")||null;
   ctrs=(await irProject.data.forObject(oid).section("object-meta").list().catch(()=>[])).filter(r=>r.record_type==="contract"&&(!Array.isArray(r.data?.show_in)||r.data.show_in.includes("letters"))).sort((a,b)=>String(a.data?.date||"").localeCompare(String(b.data?.date||"")))}
  const objData=()=>({object_name:objSet?.data?.object_name||object?.name||"",contract:objSet?.data?.contract||(ctrs.length===1?ctrText(ctrs[0]):"")});
  function objectHtml(){
   const d=objData(),ed=canEdit()?"":"disabled";
   return`<div class="ltr-card ltr-obj"><label>Полное название объекта<input id="ltrObjName" value="${esc(d.object_name)}" placeholder="напр. «Строительство цеха в Республике Казахстан, … область, г. …»" ${ed}></label><label>Договор<input id="ltrContract" list="ltrCtrList" value="${esc(d.contract)}" placeholder="№ 15/2026 от 01.03.2026 г." ${ed}></label>${ctrList()}${ed?"":'<button id="ltrObjSave">Сохранить</button>'}<small>Подставляются в каждое новое письмо объекта (в письме можно изменить).</small></div>`
  }
  function mailLine(){
   if(mailInfo?.error)return`<div class="ltr-mail warn">${esc(mailInfo.error)}</div>`;
   return mailInfo?.ready?`<div class="ltr-mail ok">Письма уходят с адреса <b>${esc(mailInfo.user)}</b><button class="link" data-mailset>изменить</button></div>`:`<div class="ltr-mail warn">Почта не подключена — письма можно выгружать в Word и PDF. Чтобы отправлять прямо отсюда, войдите в почту: <button class="link" data-mailset>Настройки → Почта</button></div>`
  }
  function paintList(){
   cur=null;
   app.innerHTML=`<div class="letters-page"><div class="marks-top"><button class="back" id="lettersBack">← Назад</button><div><h1>Исходящие письма</h1><p>${esc(objData().object_name)}${objData().contract?" · Договор "+esc(objData().contract):""}</p></div></div>${mailLine()}${objectHtml()}${headHtml()}${listHtml()}</div>`;
   document.getElementById("ltrObjSave")?.addEventListener("click",async()=>{
    const data={object_name:document.getElementById("ltrObjName").value.trim(),contract:document.getElementById("ltrContract").value.trim()};
    try{objSet=objSet?await api.update(objSet.id,{record_type:"settings",title:"Объект и договор",data}):await api.create({record_type:"settings",title:"Объект и договор",data});paintList()}catch(e){alert(errText(e))}});
   document.getElementById("lettersBack").onclick=()=>location.hash=`/objects/object/${oid}`;
   const s=document.getElementById("ltrSearch");s.oninput=()=>{query=s.value;const pos=s.selectionStart;paintList();const n=document.getElementById("ltrSearch");n.focus();n.setSelectionRange(pos,pos)};
   document.getElementById("ltrNew")?.addEventListener("click",create);
   app.querySelectorAll("[data-open]").forEach(b=>{const go=()=>{cur=rows.find(r=>String(r.id)===b.dataset.open);if(cur)paintEdit()};b.onclick=ev=>{if(!ev.target.closest("[data-copy],[data-del]"))go()};b.onkeydown=ev=>{if(ev.key==="Enter"&&ev.target===b)go()}});
   app.querySelectorAll("[data-del]").forEach(b=>b.onclick=async ev=>{ev.stopPropagation();const r=rows.find(x=>String(x.id)===b.dataset.del);if(!r)return;const d=r.data||{};
    if(!await irConfirm(`Удалить письмо № ${d.number||"б/н"}${d.title?" «"+d.title+"»":""}?\nУдалённое письмо не вернуть.`))return;
    try{await api.remove(r.id);await reload();paintList()}catch(e){alert(errText(e))}});
   app.querySelectorAll("[data-copy]").forEach(b=>b.onclick=ev=>{ev.stopPropagation();const r=rows.find(x=>String(x.id)===b.dataset.copy);if(r)copyLetter(r)});
   app.querySelectorAll("[data-mailset]").forEach(b=>b.onclick=()=>openMail());
   document.getElementById("ltrHeadToggle").onclick=()=>{headOpen=!headOpen;paintList()};
   document.getElementById("ltrHeadSave")?.addEventListener("click",async()=>{
    const h={};app.querySelectorAll("[data-h]").forEach(i=>h[i.dataset.h]=i.value);
    try{mailInfo=await call("ai-settings:mail-set",{letterhead:h});headOpen=false;paintList()}catch(e){alert(errText(e))}});
  }
  async function create(){
   const h=mailInfo?.letterhead||{},number=L.nextNumber(await allNumbers(),h.prefix||"");
   const data={number,date:today(),...objData(),to:"",email:"",cc:"",title:"",html:"",sign_position:h.signPosition||"",sign_name:h.signName||"",executor:h.executor||"",reply_number:"",reply_date:"",sent:[]};
   cur=await api.create({record_type:"letter",title:"Исх. "+number,data});await reload();paintEdit()
  }
  // Копия письма: тот же адресат, почта, заголовок, текст и подпись; новый номер, сегодняшняя дата, не отправлено.
  async function copyLetter(src){
   if(busy||!canEdit())return;busy=true;
   try{if(cur&&dirty)await save();const h=mailInfo?.letterhead||{},d=src.data||{},nums=await allNumbers(),number=L.nextAfter(nums,d.number)||L.nextNumber(nums,h.prefix||"");
    const data={...d,number,date:today(),reply_number:"",reply_date:"",sent:[],copied_from:d.number||""};
    cur=await api.create({record_type:"letter",title:(d.title||"Исх. "+number).slice(0,200),data});dirty=false;await reload();
    note="Создана копия письма № "+(d.number||"б/н")+" — новый номер "+number+". Проверьте адресата и текст.";noteKind="ok";paintEdit()}
   catch(e){alert(errText(e))}finally{busy=false}
  }
  // ---- письмо ----
  function editHtml(){
   const d=cur.data||{},ed=canEdit()?"":"disabled",f=(k,l,o={})=>`<label class="${o.cls||""}">${esc(l)}<input data-f="${k}" ${o.type?`type="${o.type}"`:""} ${k==="contract"&&ctrs.length?'list="ltrCtrList"':""} value="${esc(d[k]||"")}" placeholder="${esc(o.ph||"")}" ${ed}></label>`;
   const sent=arr(d.sent);
   return`<div class="letters-page"><div class="marks-top"><button class="back" id="ltrToList">← К списку писем</button><div><h1>${esc(d.title||"Новое письмо")}</h1><p>${esc(d.object_name||object?.name||"")} · Исх. № ${esc(d.number||"б/н")}</p></div><span class="ltr-saved" data-saved>${dirty?"Не сохранено":"Сохранено"}</span></div>
   <div class="ltr-note ${noteKind}" data-note>${esc(note)}</div>
   <div class="ltr-edit"><div class="ltr-side">
    <div class="ltr-card"><div class="ltr-to-head"><span>Кому (адресат)</span>${ed?"":'<button type="button" class="ltr-mini" id="ltrToPick" title="Выбрать из сохранённых адресатов">Сохранённые ▾</button><button type="button" class="ltr-mini" id="ltrToSave" title="Сохранить адресата и его почту, чтобы выбирать в следующих письмах">Сохранить</button>'}</div><label class="ltr-lbl"><textarea data-f="to" rows="4" wrap="off" title="Каждая строка — как в письме; новая строка — Enter" aria-label="Кому (адресат)" placeholder="Директору ТОО «…»&#10;Иванову И.И." ${ed}>${esc(d.to||"")}</textarea></label>
    <div class="ltr-grid two">${f("number","Исх. №",{cls:"ltr-no"})}${f("date","Дата",{type:"date"})}${f("reply_number","На ваш №",{ph:"если ответ"})}${f("reply_date","от",{type:"date"})}</div>
    <label class="ltr-lbl">Объект<textarea data-f="object_name" rows="2" ${ed}>${esc(d.object_name||"")}</textarea></label>${f("contract","Договор",{ph:"№ … от …",cls:"ltr-lbl"})}${ctrList()}
    ${f("email","Эл. почта получателя",{ph:"name@company.kz; можно несколько через ;",cls:"ltr-lbl"})}${f("cc","Копия",{ph:"необязательно",cls:"ltr-lbl"})}</div>
    <div class="ltr-card"><label class="ltr-lbl">Должность подписанта<textarea data-f="sign_position" rows="2" ${ed}>${esc(d.sign_position||"")}</textarea></label>${f("sign_name","ФИО подписанта",{cls:"ltr-lbl"})}
    <label class="ltr-lbl">Исполнитель<textarea data-f="executor" rows="2" ${ed}>${esc(d.executor||"")}</textarea></label>
    <label class="ltr-qr"><input type="checkbox" data-qr ${d.qr_on?"checked":""} ${ed}><span><b>QR-подпись</b>На письме QR-код со ссылкой на страницу проверки на сайте компании: номер, дата, подписант и код текста${d.qr?.url?`<small>Зарегистрировано: <span class="ltr-sel">${esc(d.qr.url)}</span>${d.qr.version>1?" · версия "+d.qr.version:""}</small>`:""}</span></label></div>
    ${sent.length?`<div class="ltr-card"><h3>Отправлено</h3>${sent.slice().reverse().map(s=>`<div class="ltr-sent"><b>${esc(when(s.at))}</b> ${esc(arr(s.to).join(", "))}${arr(s.cc).length?`<small>копия: ${esc(arr(s.cc).join(", "))}</small>`:""}<small>с ${esc(s.from||"")} · ${esc((s.format||"").toUpperCase())}</small></div>`).join("")}</div>`:""}
   </div><div class="ltr-main">
    <input class="ltr-title-input" data-f="title" placeholder="Заголовок письма (напр. «О поставке металлоконструкций»)" value="${esc(d.title||"")}" ${ed}>
    ${ed?"":`<div class="ltr-toolbar">${TOOLS.map(t=>t?`<button type="button" data-cmd="${t[0]}" title="${esc(t[1])}">${t[2]}</button>`:'<i></i>').join("")}<span class="ltr-tbar" hidden>${TBL.map(t=>`<button type="button" data-t="${t[0]}" title="${esc(t[1])}">${t[2]}</button>`).join("")}</span></div>`}
    <div class="ltr-paper"><div class="ltr-editor" id="ltrEditor" contenteditable="${ed?"false":"true"}" spellcheck="true" data-ph="Текст письма…">${editorHtml(d.html)}</div></div>
    <div class="ltr-actions"><button id="ltrSave" ${ed}>Сохранить</button><button id="ltrPreview">Предпросмотр</button><button id="ltrDocx">Выгрузить в Word</button><button id="ltrPdf">Выгрузить в PDF</button><button id="ltrCopy" title="Новое письмо с тем же адресатом и текстом, со следующим номером">Копировать письмо</button><button id="ltrWa" title="PDF письма в чат WhatsApp">Отправить в WhatsApp</button><button class="primary" id="ltrSend">Отправить на почту</button><span class="grow"></span>${canEdit()?'<button class="danger" id="ltrDel">Удалить письмо</button>':""}</div>
   </div></div></div>`
  }
  const collect=()=>{const d={...(cur.data||{})};app.querySelectorAll("[data-f]").forEach(i=>d[i.dataset.f]=i.value);const q=app.querySelector("[data-qr]");if(q)d.qr_on=q.checked;const e=document.getElementById("ltrEditor");if(e)d.html=L.blocksHtml(L.blocksFromHtml(e.innerHTML));return d};
  const markSaved=t=>{const s=app.querySelector("[data-saved]");if(s)s.textContent=t};
  async function save(){
   if(!cur||!canEdit())return;clearTimeout(saveTimer);saveTimer=null;const data=collect();
   try{const r=await api.update(cur.id,{record_type:"letter",title:(data.title||"Исх. "+(data.number||"")).slice(0,200),data});if(r)cur=r;else cur.data=data;dirty=false;markSaved("Сохранено");
    const i=rows.findIndex(x=>x.id===cur.id);if(i>=0)rows[i]=cur}catch(e){markSaved("Не сохранено: "+errText(e))}
  }
  const later=()=>{dirty=true;markSaved("Сохраняется…");clearTimeout(saveTimer);saveTimer=setTimeout(save,900)};
  const later0=later;
  // Лишнее оформление из Word и сайтов не нужно: вставляется текст.
  function bindEditor(e){
   // Своя история «Отменить / Вернуть» (инженер 03.12.2026 «не работает кнопка возврат», «отмена т.е.»): встроенная история
   // браузера рвётся, как только программа сама меняет текст (таблицы, ширины столбцов, выравнивание, ячейки) — снимок письма
   // после каждой правки, набор текста — одним шагом через 0,6 с, курсор возвращается на своё место в тексте.
   const caretPos=()=>{const s=getSelection();if(!s.rangeCount||!e.contains(s.anchorNode))return null;const r=document.createRange();r.selectNodeContents(e);try{r.setEnd(s.anchorNode,s.anchorOffset)}catch{return null}return r.toString().length};
   const caretTo=k=>{const w=document.createTreeWalker(e,NodeFilter.SHOW_TEXT);let n,left=k??Infinity,last=null;
    while((n=w.nextNode())){last=n;if(left<=n.length){const r=document.createRange();r.setStart(n,left);r.collapse(true);const s=getSelection();s.removeAllRanges();s.addRange(r);return}left-=n.length}
    const r=document.createRange();if(last){r.setStart(last,last.length)}else{r.selectNodeContents(e);r.collapse(false)}r.collapse(true);const s=getSelection();s.removeAllRanges();s.addRange(r)};
   const clean=()=>e.innerHTML.replace(/ ?ltr-csel/g,"").replace(/ class=""/g,"");
   const hist={list:[{h:clean(),k:null}],pos:0,t:0};
   const histPush=()=>{clearTimeout(hist.t);hist.t=0;const h=clean();if(h===hist.list[hist.pos].h){hist.list[hist.pos].k=caretPos();return}
    hist.list.splice(hist.pos+1);hist.list.push({h,k:caretPos()});if(hist.list.length>200)hist.list.shift();hist.pos=hist.list.length-1};
   const histGo=d=>{if(hist.t)histPush();const i=hist.pos+d;if(i<0||i>=hist.list.length)return;hist.pos=i;const x=hist.list[i];
    e.innerHTML=x.h;e.focus();caretTo(x.k);e.classList.remove("ltr-cselon");later0();tools()};
   const later=()=>{later0();histPush()};
   e.addEventListener("input",ev=>{if(ev.inputType==="historyUndo"||ev.inputType==="historyRedo")return;later0();clearTimeout(hist.t);hist.t=setTimeout(histPush,600)});
   e.addEventListener("beforeinput",ev=>{if(ev.inputType==="historyUndo"||ev.inputType==="historyRedo"){ev.preventDefault();histGo(ev.inputType==="historyUndo"?-1:1)}});
   e.addEventListener("keydown",ev=>{if(!(ev.ctrlKey||ev.metaKey)||ev.altKey)return;
    const z=ev.code==="KeyZ",y=ev.code==="KeyY";if(!z&&!y)return;ev.preventDefault();ev.stopPropagation();histGo(z&&!ev.shiftKey?-1:1)},true);
   // Копировать / вставить (инженер 03.12.2026 «копировать - вставить не могу»): в окне вкладки вставка Chromium может прийти
   // пустой — текст буфера берётся через программу; выделенные ячейки копируются и вырезаются как в Word и Excel (столбцы —
   // табуляцией, строки — с новой строки), такой текст, вставленный в ячейку, раскладывается по ячейкам, строки добавляются.
   const inv=(()=>{try{return(window.irProject||window.parent?.irProject)?.ai?.invoke}catch{return null}})();
   const cellsText=cs=>{const rows=new Map();for(const c of cs){const r=c.parentNode;if(!rows.has(r))rows.set(r,[]);rows.get(r).push(c)}
    return{text:[...rows.values()].map(r=>r.map(c=>c.innerText.replace(/\n+$/,"").replace(/[\t\n]+/g," ")).join("\t")).join("\r\n"),
     html:"<table>"+[...rows.values()].map(r=>"<tr>"+r.map(c=>"<td>"+c.innerHTML+"</td>").join("")+"</tr>").join("")+"</table>"}};
   let copyCells=null;
   e.addEventListener("copy",ev=>{const cs=marked();if(!cs.length||!ev.clipboardData)return;const x=cellsText(cs);ev.preventDefault();ev.clipboardData.setData("text/plain",x.text);ev.clipboardData.setData("text/html",x.html)});
   e.addEventListener("cut",ev=>{const cs=marked();if(!cs.length||!ev.clipboardData)return;const x=cellsText(cs);ev.preventDefault();ev.clipboardData.setData("text/plain",x.text);ev.clipboardData.setData("text/html",x.html);for(const c of cs)c.innerHTML="<br>";caretIn(cs[0]);later()});
   e.addEventListener("keydown",ev=>{if(!(ev.ctrlKey||ev.metaKey)||ev.altKey||!(ev.code==="KeyC"||ev.code==="KeyX"))return;const cs=marked();if(!cs.length)return;
    ev.preventDefault();ev.stopPropagation();const x=cellsText(cs);copyCells=x.text;
    const done=()=>{if(ev.code==="KeyX"){for(const c of cs)c.innerHTML="<br>";caretIn(cs[0]);later()}};
    if(typeof inv==="function")Promise.resolve(inv("ai-settings:clipboard-write",{text:x.text,html:x.html})).then(r=>{if(!r)document.execCommand("copy");done()},()=>{document.execCommand("copy");done()});
    else{document.execCommand("copy");done()}},true);
   const pasteText=t=>{t=String(t||"").replace(/\r\n?/g,"\n");if(!t)return;const c=marked()[0]||cellAt();const grid=t.replace(/\n$/,"").split("\n").map(r=>r.split("\t"));
    if(c&&(grid.length>1||grid[0].length>1)){const tb=c.closest("table"),r0=c.parentNode.rowIndex,c0=c.cellIndex;unmark();
     grid.forEach((row,i)=>{let tr=tb.rows[r0+i];if(!tr){tr=tb.insertRow(-1);for(let k=0;k<nCols(tb);k++)blank(tr)}
      row.forEach((v,j)=>{const x=tr.cells[c0+j];if(!x)return;x.textContent=v.trim();if(!v.trim())x.innerHTML="<br>"})});
     caretIn(tb.rows[r0+grid.length-1].cells[Math.min(c0+grid[grid.length-1].length-1,tb.rows[r0+grid.length-1].cells.length-1)]);later();return}
    if(c&&marked().length){unmark();caretIn(c)}
    if(!document.execCommand("insertText",false,t)){const r=getSelection().rangeCount&&getSelection().getRangeAt(0);if(r){r.deleteContents();r.insertNode(document.createTextNode(t));r.collapse(false)}}later()};
   e.addEventListener("keydown",ev=>{const v=(ev.ctrlKey||ev.metaKey)&&!ev.altKey&&!ev.shiftKey&&ev.code==="KeyV"||ev.shiftKey&&ev.key==="Insert";
    if(!v||typeof inv!=="function")return;ev.preventDefault();ev.stopPropagation();e.focus();
    Promise.resolve(inv("ai-settings:clipboard-read")).then(t=>{if(t)pasteText(t);else if(copyCells)pasteText(copyCells)},()=>{})},true);
   e.addEventListener("paste",ev=>{ev.preventDefault();const c=ev.clipboardData;let t=c?.getData("text/plain")||"";
    if(!t){const h=c?.getData("text/html");if(h){const d=document.createElement("div");d.innerHTML=h;t=d.innerText||d.textContent||""}}pasteText(t)});
   const cellAt=()=>{const s=getSelection();let n=s.rangeCount?s.anchorNode:null;if(n&&n.nodeType!==1)n=n.parentNode;const c=n?.closest?.("td,th");return c&&e.contains(c)?c:null};
   const caretIn=c=>{const r=document.createRange();r.selectNodeContents(c);r.collapse(true);const s=getSelection();s.removeAllRanges();s.addRange(r)};
   const blank=row=>{const c=row.insertCell();c.innerHTML="<br>";return c};
   e.addEventListener("keydown",ev=>{if(ev.key!=="Tab")return;ev.preventDefault();const c=cellAt();
    if(c){const cells=[...c.closest("table").querySelectorAll("td,th")],k=cells.indexOf(c)+(ev.shiftKey?-1:1);
     if(k>=0&&k<cells.length)caretIn(cells[k]);else if(k>=cells.length){const t=c.closest("table"),row=t.insertRow(-1);for(let i=0;i<t.rows[0].cells.length;i++)blank(row);caretIn(row.cells[0]);later()}return}
    document.execCommand(ev.shiftKey?"outdent":"indent")});
   const tbar=app.querySelector(".ltr-tbar");
   // Ширины столбцов (инженер 03.12.2026 «уменьшать столбцы в ширине»): <colgroup> в процентах, перетаскиванием границы.
   const nCols=t=>Math.max(1,...[...t.rows].map(r=>r.cells.length));
   const colsOf=t=>{const n=nCols(t),c=[...t.querySelectorAll(":scope>colgroup>col")].map(x=>parseFloat(x.style.width)||0);
    if(c.length===n&&c.every(v=>v>0)){const sm=c.reduce((a,b)=>a+b,0);return c.map(v=>v*100/sm)}return Array(n).fill(100/n)};
   const setCols=(t,w)=>{t.querySelector(":scope>colgroup")?.remove();if(!w)return;const g=document.createElement("colgroup");
    for(const v of w){const x=document.createElement("col");x.style.width=(Math.round(v*100)/100)+"%";g.appendChild(x)}t.insertBefore(g,t.firstChild)};
   const edgeAt=ev=>{const c=ev.target?.closest?.("td,th");if(!c||!e.contains(c))return null;const t=c.closest("table"),r=c.getBoundingClientRect();
    let i=c.cellIndex;if(ev.clientX-r.left<=5)i--;else if(r.right-ev.clientX>5)return null;
    return i>=0&&i<nCols(t)-1?{t,i}:null};
   e.addEventListener("mousemove",ev=>{if(!drag)e.classList.toggle("ltr-colrs",!!edgeAt(ev))});
   let drag=null;
   e.addEventListener("mousedown",ev=>{const h=ev.button===0&&edgeAt(ev);if(!h)return;ev.preventDefault();
    drag={...h,x:ev.clientX,w:colsOf(h.t),W:h.t.getBoundingClientRect().width||1};e.classList.add("ltr-colrs");
    const move=m=>{const d=(m.clientX-drag.x)/drag.W*100,w=drag.w.slice(),a=w[drag.i],b=w[drag.i+1],mn=4;
     const dd=Math.max(mn-a,Math.min(b-mn,d));w[drag.i]=a+dd;w[drag.i+1]=b-dd;setCols(drag.t,w)};
    const up=()=>{document.removeEventListener("mousemove",move);document.removeEventListener("mouseup",up);drag=null;e.classList.remove("ltr-colrs");later()};
    document.addEventListener("mousemove",move);document.addEventListener("mouseup",up)});
   // Выравнивание в ячейках: кнопки «по левому/центру/правому/ширине» меняют ячейки под курсором или выделением.
   // Выделение ячеек прямоугольником, как в Word и Excel (инженер 03.12.2026 «при выделении одного столбца выделяется всё»):
   // протянуть мышью от ячейки до ячейки — выделяются только ячейки между ними по строкам и столбцам; щелчок по верхней
   // кромке ячейки первой строки — весь столбец; Shift+щелчок — до этой ячейки; Delete — очистить выделенные ячейки.
   let selA=null;
   const marked=()=>[...e.querySelectorAll("td.ltr-csel,th.ltr-csel")];
   const unmark=()=>{for(const c of marked())c.classList.remove("ltr-csel");e.classList.remove("ltr-cselon")};
   const cellOf=n=>{if(n&&n.nodeType!==1)n=n.parentNode;const c=n?.closest?.("td,th");return c&&e.contains(c)?c:null};
   const rect=(a,b)=>{const t=a?.closest("table");if(!t||t!==b?.closest("table"))return[];
    const r0=Math.min(a.parentNode.rowIndex,b.parentNode.rowIndex),r1=Math.max(a.parentNode.rowIndex,b.parentNode.rowIndex),
     c0=Math.min(a.cellIndex,b.cellIndex),c1=Math.max(a.cellIndex,b.cellIndex),out=[];
    for(let i=r0;i<=r1;i++)for(let j=c0;j<=c1;j++){const x=t.rows[i]?.cells[j];if(x)out.push(x)}return out};
   const colTop=(ev,c)=>!!c&&c.parentNode.rowIndex===0&&ev.clientY-c.getBoundingClientRect().top<=4;
   const colRect=(a,b)=>{const t=a.closest("table");return rect(a,t.rows[t.rows.length-1].cells[Math.min(b.cellIndex,t.rows[t.rows.length-1].cells.length-1)]||b)};
   const mark=cs=>{unmark();if(cs.length<2)return;for(const c of cs)c.classList.add("ltr-csel");e.classList.add("ltr-cselon")};
   let colPick=false;
   e.addEventListener("mousemove",ev=>{if(!drag&&!(ev.buttons&1))e.classList.toggle("ltr-colpick",!edgeAt(ev)&&colTop(ev,ev.target?.closest?.("td,th")))});
   e.addEventListener("mousedown",ev=>{if(ev.button!==0||edgeAt(ev))return;const c=cellOf(ev.target);
    if(c&&colTop(ev,c)){ev.preventDefault();e.focus();if(!(ev.shiftKey&&selA&&colPick&&rect(selA,c).length))selA=c;colPick=true;
     const cs=colRect(selA,c);unmark();for(const x of cs)x.classList.add("ltr-csel");e.classList.add("ltr-cselon");caretIn(c);tools();return}
    if(ev.shiftKey&&c&&selA&&rect(selA,c).length){ev.preventDefault();colPick=false;mark(rect(selA,c));caretIn(c);tools();return}
    unmark();colPick=false;selA=c});
   e.addEventListener("mousemove",ev=>{if(!(ev.buttons&1)||!selA||drag)return;const c=cellOf(ev.target);if(!c)return;
    if(colPick){const cs=colRect(selA,c);if(cs.length){unmark();for(const x of cs)x.classList.add("ltr-csel");e.classList.add("ltr-cselon")}return}
    if(c===selA){if(marked().length)unmark();return}
    const cs=rect(selA,c);if(cs.length)mark(cs)});
   e.addEventListener("mouseup",()=>{if(marked().length){const s=getSelection(),c=cellOf(s.focusNode);caretIn(c&&c.classList.contains("ltr-csel")?c:marked()[0]);tools()}});
   const FMT=new Set(["bold","italic","underline","removeFormat"]);
   const cellFmt=cmd=>{const cs=marked();if(!cs.length)return false;const s=getSelection(),pick=c=>{const r=document.createRange();r.selectNodeContents(c);s.removeAllRanges();s.addRange(r)};
    let want=null;if(cmd!=="removeFormat"){pick(cs[0]);try{want=!document.queryCommandState(cmd)}catch{want=true}}
    for(const c of cs){pick(c);let st=null;if(want!==null)try{st=document.queryCommandState(cmd)}catch{}if(want===null||st!==want)document.execCommand(cmd,false,null)}
    caretIn(cs[0]);return true};
   e.addEventListener("keydown",ev=>{const cs=marked();if(!cs.length)return;
    if(ev.key==="Delete"||ev.key==="Backspace"){ev.preventDefault();for(const c of cs)c.innerHTML="<br>";caretIn(cs[0]);later();return}
    const k=(ev.ctrlKey||ev.metaKey)&&{b:"bold",i:"italic",u:"underline","и":"bold","ш":"italic","г":"underline"}[ev.key.toLowerCase()];
    if(k){ev.preventDefault();cellFmt(k);later();tools();return}
    if(ev.ctrlKey||ev.metaKey||ev.key==="Shift"||ev.key==="Control"||ev.key==="Alt"||ev.key==="Meta")return;
    unmark()},true);
   const selCells=()=>{const m=marked();if(m.length)return m;const s=getSelection();if(!s.rangeCount)return[];
    const a=cellOf(s.anchorNode),b=cellOf(s.focusNode);if(a&&b&&a!==b){const cs=rect(a,b);if(cs.length)return cs}
    return a?[a]:(b?[b]:[])};
   const CELL_AL={justifyLeft:"left",justifyCenter:"center",justifyRight:"right",justifyFull:"justify"};
   const cellAlign=cmd=>{const cs=selCells();if(!cs.length)return false;
    for(const c of cs){c.style.textAlign=CELL_AL[cmd]==="left"?"":CELL_AL[cmd];c.querySelectorAll("[style]").forEach(x=>x.style.removeProperty("text-align"));if(!c.getAttribute("style"))c.removeAttribute("style")}
    return true};
   const tableOp=async op=>{const c=cellAt();if(!c)return;const t=c.closest("table"),tr=c.parentNode,i=c.cellIndex;
    const w0=t.querySelector(":scope>colgroup")?colsOf(t):null;
    if(op==="vtop"||op==="vmid"||op==="vbot"){const v={vtop:"",vmid:"middle",vbot:"bottom"}[op];for(const x of selCells())x.style.verticalAlign=v;later();tools();return}
    if(op==="eq"){setCols(t,null);later();tools();return}
    if(op==="row+"){const row=t.insertRow(tr.rowIndex+1);for(let k=0;k<tr.cells.length;k++)blank(row);caretIn(row.cells[Math.min(i,row.cells.length-1)])}
    else if(op==="col+"){for(const row of t.rows){const x=row.insertCell(Math.min(i+1,row.cells.length));x.innerHTML="<br>"}if(w0){const w=w0.slice(),h=w[i]/2;w.splice(i,1,h,h);setCols(t,w)}caretIn(tr.cells[i+1])}
    else if(op==="row-"){if(t.rows.length<=1)t.remove();else{const nx=t.rows[tr.rowIndex+1]||t.rows[tr.rowIndex-1];tr.remove();caretIn(nx.cells[Math.min(i,nx.cells.length-1)])}}
    else if(op==="col-"){if(tr.cells.length<=1)t.remove();else{for(const row of [...t.rows])row.cells[i]?.remove();if(w0){const w=w0.slice();w.splice(i,1);setCols(t,w)}caretIn(tr.cells[Math.min(i,tr.cells.length-1)])}}
    else if(op==="del"){if(!await irConfirm("Удалить таблицу из письма?"))return;const p=document.createElement("p");p.innerHTML="<br>";t.replaceWith(p);caretIn(p)}
    later();tools()};
   app.querySelectorAll("[data-t]").forEach(b=>{b.onmousedown=ev=>ev.preventDefault();b.onclick=()=>tableOp(b.dataset.t)});
   // Вставка таблицы: число строк и столбцов в маленьком окне у кнопки (prompt в программе не работает).
   function tablePop(btn){
    app.querySelector(".ltr-pop")?.remove();const s=getSelection(),saved=s.rangeCount&&e.contains(s.anchorNode)?s.getRangeAt(0).cloneRange():null;
    const pop=document.createElement("div");pop.className="ltr-pop";
    pop.innerHTML='<b>Таблица</b><label>Строк<input type="number" min="1" max="60" value="3" data-r></label><label>Столбцов<input type="number" min="1" max="12" value="3" data-c></label><div><button type="button" class="primary" data-ok>Вставить</button><button type="button" data-no>Отмена</button></div>';
    btn.parentNode.appendChild(pop);pop.style.left=btn.offsetLeft+"px";pop.querySelector("[data-r]").select();
    const shut=()=>{pop.remove();document.removeEventListener("mousedown",away,true)},away=ev=>{if(!pop.contains(ev.target)&&ev.target!==btn)shut()};
    document.addEventListener("mousedown",away,true);
    const ok=()=>{const r=Math.max(1,Math.min(60,parseInt(pop.querySelector("[data-r]").value)||3)),c=Math.max(1,Math.min(12,parseInt(pop.querySelector("[data-c]").value)||3));shut();
     e.focus();const sel=getSelection();sel.removeAllRanges();if(saved)sel.addRange(saved);else{const g=document.createRange();g.selectNodeContents(e);g.collapse(false);sel.addRange(g)}
     if(cellAt()){const t=cellAt().closest("table"),g=document.createRange();g.setStartAfter(t);g.collapse(true);sel.removeAllRanges();sel.addRange(g)}
     document.execCommand("insertHTML",false,tableHtml(r,c));const fresh=[...e.querySelectorAll("table")].find(t=>!t.dataset.seen);e.querySelectorAll("table").forEach(t=>delete t.dataset.seen);if(fresh?.rows[0]?.cells[0])caretIn(fresh.rows[0].cells[0]);
     later();tools()};
    e.querySelectorAll("table").forEach(t=>t.dataset.seen="1");
    pop.querySelector("[data-ok]").onclick=ok;pop.querySelector("[data-no]").onclick=shut;
    pop.addEventListener("keydown",ev=>{if(ev.key==="Enter"){ev.preventDefault();ok()}else if(ev.key==="Escape")shut()})}
   try{document.execCommand("defaultParagraphSeparator",false,"p")}catch{}
   app.querySelectorAll("[data-cmd]").forEach(b=>{b.onmousedown=ev=>ev.preventDefault();b.onclick=()=>{if(b.dataset.cmd==="insertTable")return tablePop(b);e.focus();if(b.dataset.cmd==="undo"||b.dataset.cmd==="redo")return histGo(b.dataset.cmd==="undo"?-1:1);if(!(CELL_AL[b.dataset.cmd]&&cellAlign(b.dataset.cmd))&&!(FMT.has(b.dataset.cmd)&&cellFmt(b.dataset.cmd)))document.execCommand(b.dataset.cmd,false,null);later();tools()}});
   function tools(){const c=cellAt(),al=c?(c.style.textAlign||"left"):"",va=c?(c.style.verticalAlign||"top"):"";
    app.querySelectorAll("[data-cmd]").forEach(b=>{let on=false;if(c&&CELL_AL[b.dataset.cmd])on=CELL_AL[b.dataset.cmd]===al;else try{on=b.dataset.cmd!=="insertTable"&&/^(bold|italic|underline|insert|justify)/.test(b.dataset.cmd)&&document.queryCommandState(b.dataset.cmd)}catch{}b.classList.toggle("on",on)});
    app.querySelectorAll("[data-t^=v]").forEach(b=>b.classList.toggle("on",!!c&&{vtop:"top",vmid:"middle",vbot:"bottom"}[b.dataset.t]===va));
    if(tbar)tbar.hidden=!c}
   document.addEventListener("selectionchange",()=>{if(document.activeElement===e)tools()});
  }
  function paintEdit(){
   app.innerHTML=editHtml();
   document.getElementById("ltrToList").onclick=async()=>{if(dirty)await save();note="";await reload();paintList()};
   app.querySelectorAll("[data-f]").forEach(i=>i.addEventListener("input",()=>{later();if(i.dataset.f==="title"){const h=app.querySelector(".marks-top h1");if(h)h.textContent=i.value||"Новое письмо"}}));
   const e=document.getElementById("ltrEditor");if(canEdit()){bindEditor(e);bindTo();bindNumber()}
   document.getElementById("ltrPreview").onclick=()=>preview();
   // «Сохранить» (инженер 03.12.2026 «где кнопка сохранить?»): письмо и так пишется само, кнопка — записать сейчас и увидеть.
   document.getElementById("ltrSave").onclick=async()=>{await save();if(!dirty)say("Письмо сохранено — оно в списке писем, его можно открыть и редактировать.","ok")};
   app.querySelector("[data-qr]")?.addEventListener("change",later);
   document.getElementById("ltrDocx").onclick=()=>exportAs("docx");
   document.getElementById("ltrPdf").onclick=()=>exportAs("pdf");
   document.getElementById("ltrSend").onclick=()=>sendDialog();
   document.getElementById("ltrWa").onclick=()=>waDialog();
   document.getElementById("ltrCopy").onclick=()=>copyLetter(cur);
   document.getElementById("ltrDel")?.addEventListener("click",async()=>{if(!await irConfirm(`Удалить письмо «${cur.data?.title||cur.data?.number||""}»?`))return;clearTimeout(saveTimer);await api.remove(cur.id);dirty=false;await reload();paintList()});
  }
  // QR-подпись: письмо — в реестр сервера компании (ai-settings:server-letter-sign, src/letter-checks.js). Код текста
  // тот же — без запроса; текст изменён — та же ссылка, новый код и версия.
  async function qrFor(d){
   if(!d.qr_on)return null;
   const hash=await sha256(L.canonText(d));let q=d.qr;
   if(!q?.url||q.hash!==hash){
    let company="";try{company=(await irProject.company?.get?.())?.name||""}catch{}
    const r=await call("ai-settings:server-letter-sign",{objectId:Number(oid),letterId:Number(cur.id),objectName:d.object_name||object?.name||"",company:company||String(mailInfo?.letterhead?.org||"").split(/\n/).filter(Boolean).pop()||"",
     number:d.number,date:d.date,to:String(d.to||"").split(/\r?\n/).map(x=>x.trim()).join("\n").trim(),title:d.title,contract:d.contract,signer:[String(d.sign_position||"").replace(/\s*\n\s*/g," "),d.sign_name].filter(Boolean).join(" — "),hash});
    q={code:r.code,url:r.url,hash:r.hash||hash,version:r.version||1};
    const data={...collect(),qr:q};cur=await api.update(cur.id,{record_type:"letter",title:(data.title||"Исх. "+(data.number||"")).slice(0,200),data})||{...cur,data};
    const i=rows.findIndex(x=>x.id===cur.id);if(i>=0)rows[i]=cur}
   const matrix=window.irQr.matrix(q.url);return{...q,matrix,png:await qrPng(matrix)}
  }
  // Номер письма не повторяется: тот же номер у другого письма любого объекта — предупреждение и следующий свободный.
  const selfKey=r=>r.oid===String(oid)&&r.id===Number(cur.id);
  async function dupOf(number){if(!String(number||"").trim())return null;const k=noKey(number);return(await allRecords()).letters.find(x=>!selfKey(x)&&noKey(x.n)===k)||null}
  const freeNumber=async()=>L.nextNumber((await allRecords()).letters.filter(x=>!selfKey(x)).map(x=>x.n),mailInfo?.letterhead?.prefix||"");
  const dupText=x=>`№ ${x.n} уже есть у другого письма${x.object&&x.oid!==String(oid)?" (объект «"+x.object+"»)":""}.`;
  function bindNumber(){
   const i=app.querySelector('[data-f="number"]');if(!i)return;
   i.addEventListener("change",async()=>{const v=i.value.trim(),x=await dupOf(v);if(!x)return;
    const n=await freeNumber();i.value=n;later();const h=app.querySelector(".marks-top p");if(h)h.textContent=(cur.data?.object_name||object?.name||"")+" · Исх. № "+n;
    say(dupText(x)+" Номер письма не может повторяться — поставлен следующий свободный: "+n+".","err")});
   // Письмо со старым повтором (до проверки или с другого компьютера) — сказать сразу.
   dupOf(cur.data?.number).then(x=>{if(x&&routeOk()&&cur)say(dupText(x)+" Номер письма не может повторяться — исправьте номер (при выходе из поля повтор заменяется следующим свободным).","err")});
  }
  // Сохранённые адресаты (инженер 03.12.2026 «адресата дай возможность сохранять»): общие для всех объектов.
  function bindTo(){
   const to=app.querySelector('[data-f="to"]'),mail=app.querySelector('[data-f="email"]');
   document.getElementById("ltrToSave")?.addEventListener("click",async()=>{
    const v=to.value.trim();if(!v){say("Сначала впишите адресата.","err");return}
    try{const list=(await allRecords()).addressees,same=list.find(a=>a.to.trim().toLowerCase()===v.toLowerCase()),data={to:v,email:mail?.value.trim()||""};
     if(same)await irProject.data.forObject(same.oid).section("letters").update(same.id,{record_type:"addressee",title:v.split(/\n/)[0].slice(0,200),data});
     else await api.create({record_type:"addressee",title:v.split(/\n/)[0].slice(0,200),data});
     say(same?"Адресат обновлён в сохранённых.":"Адресат сохранён — выбирайте его кнопкой «Сохранённые ▾» в любом письме.","ok")}catch(e){say(errText(e),"err")}});
   const pick=document.getElementById("ltrToPick");
   pick?.addEventListener("click",async()=>{
    if(app.querySelector(".ltr-pop.to")){app.querySelector(".ltr-pop.to").remove();return}
    const list=(await allRecords()).addressees.sort((a,b)=>a.to.localeCompare(b.to,"ru")),pop=document.createElement("div");pop.className="ltr-pop to";
    const paint=q=>{const k=q.trim().toLowerCase(),shown=list.filter(a=>!k||(a.to+" "+a.email).toLowerCase().includes(k));
     pop.querySelector("[data-list]").innerHTML=shown.length?shown.map(a=>`<div class="ltr-addr"><button type="button" data-use="${list.indexOf(a)}"><span>${esc(a.to).replace(/\n/g,"<br>")}</span>${a.email?`<small>${esc(a.email)}</small>`:""}</button><button type="button" class="x" data-drop="${list.indexOf(a)}" title="Убрать из сохранённых">✕</button></div>`).join(""):`<p>${list.length?"Ничего не найдено.":"Сохранённых адресатов пока нет: впишите адресата и нажмите «Сохранить адресата»."}</p>`};
    pop.innerHTML='<input data-q placeholder="Поиск адресата"><div class="ltr-addrs" data-list></div>';
    pick.parentNode.appendChild(pop);paint("");pop.querySelector("[data-q]").focus();
    const shut=()=>{pop.remove();document.removeEventListener("mousedown",away,true)},away=ev=>{if(!pop.contains(ev.target)&&ev.target!==pick)shut()};
    document.addEventListener("mousedown",away,true);
    pop.querySelector("[data-q]").oninput=ev=>paint(ev.target.value);
    pop.addEventListener("click",async ev=>{const u=ev.target.closest("[data-use]"),d=ev.target.closest("[data-drop]");
     if(u){const a=list[u.dataset.use];to.value=a.to;if(mail&&a.email)mail.value=a.email;shut();later()}
     else if(d){const a=list[d.dataset.drop];if(!await irConfirm("Убрать адресата из сохранённых?\n\n"+a.to))return;
      try{await irProject.data.forObject(a.oid).section("letters").remove(a.id);list.splice(list.indexOf(a),1);paint(pop.querySelector("[data-q]").value)}catch(e){say(errText(e),"err")}}});
   });
  }
  // Предпросмотр: письмо на листе A4 так, как оно уйдёт в PDF; отсюда же — PDF, Word и отправка.
  async function preview(){
   if(dirty)await save();const d0=collect();let qr=null;try{qr=await qrFor(d0)}catch(e){say("QR-подпись: "+errText(e),"err")}
   const head=await companyHead(),html=L.toHtml(letterOf(d0,qr),head);
   const dlg=document.createElement("dialog");dlg.className="ltr-prev";
   dlg.innerHTML=`<div class="ltr-prev-bar"><b>Предпросмотр</b><span class="grow"></span><button data-x="pdf">PDF</button><button data-x="docx">Word</button><button class="primary" data-x="send">Отправить на почту</button><button data-x="close" title="Закрыть">✕</button></div><div class="ltr-prev-wrap"><iframe sandbox="allow-same-origin" title="Письмо"></iframe></div>`;
   document.body.appendChild(dlg);dlg.querySelector("iframe").srcdoc=html.replace("<body>",'<body style="padding:15mm 15mm 18mm 25mm;box-sizing:border-box;min-height:297mm;background:#fff">');const fr=dlg.querySelector("iframe");fr.onload=()=>{try{const h=fr.contentDocument.documentElement.scrollHeight;if(h>fr.clientHeight)fr.style.height=h+"px"}catch{}};dlg.showModal();dlg.addEventListener("close",()=>dlg.remove());
   dlg.querySelectorAll("[data-x]").forEach(b=>b.onclick=()=>{const x=b.dataset.x;dlg.close();if(x==="pdf"||x==="docx")exportAs(x);else if(x==="send")sendDialog()});
  }
  async function exportAs(format){
   if(busy)return;busy=true;try{if(dirty)await save();{const x=await dupOf(collect().number);if(x){say(dupText(x)+" Номер письма не может повторяться — исправьте его.","err");return}}say(format==="pdf"?"Готовим PDF…":"Готовим Word…");
    const head=await companyHead(),d0=collect(),x=await files(d0,head,await qrFor(d0));
    const r=await call("ai-documents:letter-export",{format,name:x.name,html:format==="pdf"?x.html:"",docx:format==="docx"?x.docx:null});
    say(r?.path?"Сохранено: "+r.path:"","ok")}catch(e){say(errText(e),"err")}finally{busy=false}
  }
  // ---- отправка ----
  async function sendDialog(){
   if(dirty)await save();{const x=await dupOf(collect().number);if(x){say(dupText(x)+" Номер письма не может повторяться — исправьте его.","err");return}}await loadMail();
   if(!mailInfo?.ready){if(mailInfo?.error){say(mailInfo.error,"err");return}
    if(await irConfirm("Почта не подключена. Открыть Настройки → «Почта», чтобы войти в почтовый ящик?"))await openMail();await loadMail();if(!mailInfo?.ready)return}
   const d=collect(),subject=(d.title?d.title+" — ":"")+L.numberText(d).replace(/^Исх\. /,"исх. ");
   const sign=[d.sign_position&&String(d.sign_position).split(/\n/).join(" "),d.sign_name].filter(Boolean).join(" ");
   const text=`Добрый день!\n\nНаправляем письмо ${L.numberText(d).replace(/^Исх\. /,"исх. ")}${d.title?" «"+d.title+"»":""}. Письмо во вложении.\n\nС уважением,\n${sign||mailInfo.fromName||""}${object?.name?"\nОбъект: "+object.name:""}`;
   const dlg=document.createElement("dialog");dlg.className="ltr-send";let extra=[];
   dlg.innerHTML=`<form method="dialog"><h2>Отправить письмо</h2><p class="ltr-from">С адреса <b>${esc(mailInfo.user)}</b>${mailInfo.copySelf?" · копия придёт вам":""}</p>
    <label>Кому<input name="to" value="${esc(d.email||"")}" placeholder="name@company.kz; можно несколько через ;" required></label>
    <label>Копия<input name="cc" value="${esc(d.cc||"")}"></label>
    <label>Тема<input name="subject" value="${esc(subject)}"></label>
    <label>Текст письма<textarea name="text" rows="8">${esc(text)}</textarea></label>
    <div class="ltr-fmt">Письмо во вложении: <label><input type="radio" name="fmt" value="pdf" checked> PDF</label><label><input type="radio" name="fmt" value="docx"> Word</label><button type="button" data-add>＋ Приложить файлы</button></div>
    <div class="ltr-files" data-files></div>
    <div class="ltr-note" data-st></div>
    <div class="ltr-actions"><span class="grow"></span><button type="button" data-cancel>Отмена</button><button type="submit" class="primary" data-go>Отправить</button></div></form>`;
   document.body.appendChild(dlg);dlg.showModal();dlg.addEventListener("close",()=>dlg.remove());
   const st=dlg.querySelector("[data-st]"),go=dlg.querySelector("[data-go]");
   const paintFiles=()=>{dlg.querySelector("[data-files]").innerHTML=extra.map((f,i)=>`<span>${esc(f.name)} <button type="button" data-rm="${i}" title="Убрать">✕</button></span>`).join("");dlg.querySelectorAll("[data-rm]").forEach(b=>b.onclick=()=>{extra.splice(Number(b.dataset.rm),1);paintFiles()})};
   dlg.querySelector("[data-cancel]").onclick=()=>dlg.close();
   dlg.querySelector("[data-add]").onclick=async()=>{try{extra=extra.concat(await call("ai-documents:letter-attach")||[]);paintFiles()}catch(e){st.className="ltr-note err";st.textContent=errText(e)}};
   dlg.querySelector("form").onsubmit=async ev=>{
    ev.preventDefault();if(go.disabled)return;const fd=new FormData(ev.target),format=fd.get("fmt");go.disabled=true;st.className="ltr-note";st.textContent="Отправляем…";
    try{const head=await companyHead(),d0=collect(),x=await files(d0,head,await qrFor(d0));
     const r=await call("ai-settings:mail-send",{to:fd.get("to"),cc:fd.get("cc"),subject:fd.get("subject"),text:fd.get("text"),letter:{format,name:x.name,html:format==="pdf"?x.html:"",docx:format==="docx"?x.docx:null,extra}});
     const data={...collect(),sent:[...arr(cur.data?.sent),{at:r.at,to:r.to,cc:r.cc,from:r.from,format,subject:fd.get("subject")}]};
     if(!data.email)data.email=String(fd.get("to")||"");
     cur=await api.update(cur.id,{record_type:"letter",title:(data.title||"Исх. "+(data.number||"")).slice(0,200),data})||{...cur,data};dirty=false;
     dlg.close();note="Письмо отправлено: "+r.to.join(", ");noteKind="ok";if(routeOk())paintEdit()}
    catch(e){st.className="ltr-note err";st.textContent=errText(e);go.disabled=false}
   };
  }
  // ---- WhatsApp: номер получателя (помнится у письма), текст; PDF — в буфер обмена, чат открывается с текстом ----
  async function waDialog(){
   if(busy)return;if(dirty)await save();{const x=await dupOf(collect().number);if(x){say(dupText(x)+" Номер письма не может повторяться — исправьте его.","err");return}}
   const d=collect(),sign=[d.sign_position&&String(d.sign_position).split(/\n/).join(" "),d.sign_name].filter(Boolean).join(" ");
   const text=`Добрый день!\n\nНаправляем письмо ${L.numberText(d).replace(/^Исх\. /,"исх. ")}${d.title?" «"+d.title+"»":""}.${sign?"\n\nС уважением,\n"+sign:""}`;
   const dlg=document.createElement("dialog");dlg.className="ltr-send";
   dlg.innerHTML=`<form method="dialog"><h2>Отправить в WhatsApp</h2><p class="ltr-from">Программа сохранит PDF письма и откроет чат WhatsApp. Файл уже будет в буфере обмена — нажмите в чате <b>Ctrl+V</b> и «Отправить».</p>
    <label>Номер WhatsApp получателя<input name="phone" value="${esc(d.wa_phone||"")}" placeholder="+7 701 000 00 00 (пусто — выбрать чат в WhatsApp)"></label>
    <label>Текст<textarea name="text" rows="6">${esc(text)}</textarea></label>
    <div class="ltr-note" data-st></div>
    <div class="ltr-actions"><span class="grow"></span><button type="button" data-cancel>Отмена</button><button type="submit" class="primary" data-go>Открыть WhatsApp</button></div></form>`;
   document.body.appendChild(dlg);dlg.showModal();dlg.addEventListener("close",()=>dlg.remove());
   const st=dlg.querySelector("[data-st]"),go=dlg.querySelector("[data-go]");dlg.querySelector("[data-cancel]").onclick=()=>dlg.close();
   dlg.querySelector("form").onsubmit=async ev=>{
    ev.preventDefault();if(go.disabled)return;const fd=new FormData(ev.target),phone=String(fd.get("phone")||"").trim();go.disabled=true;st.className="ltr-note";st.textContent="Готовим PDF…";
    try{const head=await companyHead(),d0=collect(),x=await files(d0,head,await qrFor(d0));
     const r=await call("ai-documents:letter-whatsapp",{phone,text:fd.get("text"),name:x.name,html:x.html});
     if(phone!==String(d0.wa_phone||"")&&canEdit()){const data={...collect(),wa_phone:phone};cur=await api.update(cur.id,{record_type:"letter",title:(data.title||"Исх. "+(data.number||"")).slice(0,200),data})||{...cur,data};dirty=false}
     dlg.close();note=r?.clip?"WhatsApp открыт, PDF в буфере обмена — нажмите в чате Ctrl+V и «Отправить». Файл: "+r.path:"WhatsApp открыт. Перетащите в чат файл из открытой папки: "+(r?.path||"");noteKind="ok";if(routeOk())paintEdit()}
    catch(e){st.className="ltr-note err";st.textContent=/No handler|не найден|letter-whatsapp/i.test(errText(e))?"Перезапустите программу — отправка в WhatsApp заработает после перезапуска.":errText(e);go.disabled=false}
   };
  }
  async function openMail(){if(window.irMailSettings?.open)await window.irMailSettings.open(document.body);await loadMail();if(!cur&&routeOk())paintList()}
  paintList()
 };

 // ---- Настройки → «Почта»: вход в почтовый ящик ----
 const STYLE_ID="ir-mail-style-1";
 const CSS=`.ir-mail{inset:0;margin:auto;box-sizing:border-box;width:min(640px,96vw);max-height:92vh;padding:0;border:0;border-radius:16px;background:#f3f6fa;color:#1d3247;box-shadow:0 30px 90px rgba(8,28,48,.45);font:13px/1.5 "Segoe UI",system-ui,Arial,sans-serif;overflow:auto}
.ir-mail *{box-sizing:border-box}.ir-mail::backdrop{background:rgba(6,24,42,.62)}
.ir-mail-head{display:flex;justify-content:space-between;gap:16px;padding:20px 24px;background:linear-gradient(115deg,#0f3553,#17628b);color:#fff}
.ir-mail-head small{display:block;font-size:10.5px;letter-spacing:.12em;font-weight:700;color:#9fd0ee}.ir-mail-head h2{margin:4px 0;font-size:21px;color:#fff}.ir-mail-head p{margin:0;font-size:12px;color:#cfe5f3}
.ir-mail-x{flex:none;width:34px;height:34px;border-radius:9px;border:1px solid rgba(255,255,255,.3);background:rgba(255,255,255,.08);color:#fff;cursor:pointer}
.ir-mail-body{padding:18px 24px;display:grid;gap:12px}
.ir-mail-body label{display:grid;gap:4px;font-size:11.5px;font-weight:600;color:#3c5568}
.ir-mail-body input,.ir-mail-body select{height:36px;border:1px solid #cfdbe5;border-radius:8px;padding:0 10px;font:inherit;background:#fff}
.ir-mail-row{display:grid;grid-template-columns:2fr 1fr 1.3fr;gap:10px}
.ir-mail-body .ir-mail-check{display:flex;justify-content:flex-start;align-items:center;gap:8px;font-weight:500}.ir-mail-body .ir-mail-check input{flex:none;width:16px;height:16px;margin:0;padding:0}.ir-mail-check span{flex:1}
.ir-mail-help{padding:10px 12px;border-radius:9px;background:#eaf3fb;border:1px solid #d3e4f2;color:#2f5876;font-size:11.5px}
.ir-mail-st{min-height:18px;font-size:12px}.ir-mail-st.ok{color:#1f7a4c}.ir-mail-st.err{color:#b4321f}
.ir-mail-foot{display:flex;gap:8px;align-items:center;padding:14px 24px;border-top:1px solid #dbe5ee;background:#fff}.ir-mail-foot .grow{flex:1}
.ir-mail-btn{height:34px;padding:0 14px;border:1px solid #c9d8e4;border-radius:8px;background:#fff;color:#1d4f75;font-size:11px;font-weight:600;cursor:pointer}.ir-mail-btn.main{background:#176dc1;border-color:#176dc1;color:#fff}.ir-mail-btn:disabled{opacity:.5;cursor:default}
.ir-mail-btn.danger{color:#b4321f;border-color:#efc9c3}`;
 async function openSettings(menu){
  const doc=menu?.ownerDocument||document;
  if(!doc.getElementById(STYLE_ID)){const s=doc.createElement("style");s.id=STYLE_ID;s.textContent=CSS;doc.head.appendChild(s)}
  if(window.irAccess?.role?.()==="guest"){alert("Почту подключает администратор или инженер (войдите в профиль).");return}
  let info;try{info=await call("ai-settings:mail-info")}catch(e){alert(errText(e));return}
  const dlg=doc.createElement("dialog");dlg.className="ir-mail";
  dlg.innerHTML=`<form><div class="ir-mail-head"><div><small>IR PROJECT · НАСТРОЙКИ</small><h2>Почта</h2><p>Вход в почтовый ящик, с которого раздел «Исходящие письма» отправляет письма. Пароль хранится на этом компьютере зашифрованным.</p></div><button type="button" class="ir-mail-x" data-close aria-label="Закрыть">✕</button></div>
   <div class="ir-mail-body"><label>Адрес почты<input name="user" type="email" autocomplete="off" value="${esc(info.user)}" placeholder="name@site.kz" required></label>
   <label>Пароль${info.hasPassword?" (сохранён — введите, чтобы заменить)":""}<input name="password" type="password" autocomplete="new-password" placeholder="${info.hasPassword?"••••••••":"пароль приложения"}"></label>
   <label>Имя отправителя<input name="fromName" value="${esc(info.fromName)}" placeholder="ТОО «Компания», ПТО"></label>
   <div class="ir-mail-row"><label>Сервер SMTP<input name="host" value="${esc(info.host)}" placeholder="smtp.gmail.com"></label><label>Порт<input name="port" inputmode="numeric" value="${esc(info.port||465)}"></label><label>Шифрование<select name="security"><option value="ssl" ${info.security!=="starttls"?"selected":""}>SSL (порт 465)</option><option value="starttls" ${info.security==="starttls"?"selected":""}>STARTTLS (порт 587)</option></select></label></div>
   <label class="ir-mail-check"><input type="checkbox" name="copySelf" ${info.copySelf?"checked":""}><span>Присылать себе копию каждого отправленного письма</span></label>
   <div class="ir-mail-help" data-help></div><div class="ir-mail-st" data-st>${info.ready?(info.checkedAt?"Почта подключена, проверена "+esc(when(info.checkedAt)):"Почта сохранена"):""}</div></div>
   <div class="ir-mail-foot">${info.user?'<button type="button" class="ir-mail-btn danger" data-out>Выйти из почты</button>':""}<span class="grow"></span><button type="button" class="ir-mail-btn" data-close>Закрыть</button><button type="submit" class="ir-mail-btn main" data-go>Сохранить и проверить</button></div></form>`;
  doc.body.appendChild(dlg);dlg.showModal();
  const form=dlg.querySelector("form"),st=dlg.querySelector("[data-st]"),help=dlg.querySelector("[data-help]"),go=dlg.querySelector("[data-go]");
  const preset=u=>{const dom=String(u||"").split("@")[1]?.toLowerCase()||"";return arr(info.presets).find(p=>arr(p.domains).includes(dom))};
  const showHelp=()=>{const p=preset(form.user.value);help.innerHTML=p?esc(p.help):"Для корпоративной почты сервер, порт и шифрование даёт администратор почты (обычно smtp.<домен>, порт 465 SSL или 587 STARTTLS). Если в ящике включён двухэтапный вход — нужен пароль приложения."};
  form.user.addEventListener("input",()=>{const p=preset(form.user.value);if(p){form.host.value=p.host;form.port.value=p.port;form.security.value=p.security}showHelp()});
  form.security.onchange=()=>{if(form.security.value==="ssl"&&form.port.value==="587")form.port.value="465";if(form.security.value==="starttls"&&form.port.value==="465")form.port.value="587"};
  showHelp();
  return new Promise(resolve=>{
   dlg.addEventListener("close",()=>{dlg.remove();resolve()},{once:true});
   dlg.querySelectorAll("[data-close]").forEach(b=>b.onclick=()=>dlg.close());
   dlg.querySelector("[data-out]")?.addEventListener("click",async()=>{if(!await irConfirm("Выйти из почты? Адрес и пароль будут удалены с этого компьютера."))return;try{await call("ai-settings:mail-clear");dlg.close()}catch(e){st.className="ir-mail-st err";st.textContent=errText(e)}});
   form.onsubmit=async ev=>{ev.preventDefault();go.disabled=true;st.className="ir-mail-st";st.textContent="Сохраняем и входим в почту…";
    try{const v={user:form.user.value.trim(),fromName:form.fromName.value,host:form.host.value.trim(),port:form.port.value,security:form.security.value,copySelf:form.copySelf.checked};
     if(form.password.value)v.password=form.password.value;
     await call("ai-settings:mail-set",v);form.password.value="";
     info=await call("ai-settings:mail-test");st.className="ir-mail-st ok";st.textContent="Вход выполнен — письма можно отправлять."}
    catch(e){st.className="ir-mail-st err";st.textContent=errText(e)}finally{go.disabled=false}}
  })
 }
 window.irMailSettings={open:openSettings};
 // Страница грузится после первого перехода программы: если вкладка открывается сразу на письмах (после обновления,
 // в новой вкладке) — открыть их (иначе вкладка ждёт «Открываем Исходящие письма…» без конца).
 {const m=/^#\/objects\/object\/(\d+)\/letters$/.exec(location.hash);if(m)window.irLettersPage(m[1])}
})();
