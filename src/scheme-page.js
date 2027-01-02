"use strict";
// Visible immediately on navigation, before the DB and GPU work begins.
// A generation token prevents an old paint callback from hiding a newer load.
// The bar as in the exported scheme (the engineer, 04.11.2026: «загрузку монтажной схемы сделай также как в выгрузке в
// программе»): the share done and what is done now — the object, its elements from the base, the page, then the 3D model
// built by steps (scheme-three-view.js, onProgress: 12 % to 98 %); its first picture — 100 %, the bar goes.
const irSchemeLoading=(()=>{
 let active=null,nextId=0;
 const cardHtml=(title,what)=>'<div class="ir-scheme-loading-card"><strong>'+title+'</strong>'+
  '<div class="ir-scheme-loading-row"><div class="ir-scheme-loading-bar" role="progressbar" aria-label="'+title+'" aria-valuemin="0" aria-valuemax="100" aria-valuenow="2"><i style="width:2%"></i></div>'+
  '<em class="ir-scheme-loading-pct">2 %</em></div><p class="ir-scheme-loading-step">'+what+'</p></div>';
 // (share 0…1; the words of the step kept when none are given)
 const setBar=(element,share,what)=>{
  const p=Math.max(2,Math.min(100,Math.round(Number(share)*100)||0)),bar=element.querySelector(".ir-scheme-loading-bar");
  if(bar){bar.setAttribute("aria-valuenow",String(p));const fill=bar.querySelector("i");if(fill)fill.style.width=p+"%"}
  const pct=element.querySelector(".ir-scheme-loading-pct");if(pct)pct.textContent=p+" %";
  const step=element.querySelector(".ir-scheme-loading-step");if(what&&step)step.textContent=String(what)
 };
 // (a frame for the bar to be drawn before work that holds the window; a hidden window draws no frames — 100 ms at most)
 const paint=()=>new Promise(resolve=>{let ok=false;const go=()=>{if(!ok){ok=true;resolve()}};
  try{requestAnimationFrame(()=>setTimeout(go,0))}catch(_e){}setTimeout(go,100)});
 function begin(){
  const id=++nextId,route=location.hash;
  active?.element?.remove();
  const element=document.createElement("div");
  element.id="irSchemeLoading";
  element.className="ir-scheme-loading";
  element.setAttribute("role","status");
  element.setAttribute("aria-live","polite");
  element.innerHTML=cardHtml("Загрузка монтажной схемы","Открываем объект");
  document.body.appendChild(element);
  active={id,route,element};
  let shown=.02,closing=false;
  const current=()=>active?.id===id&&active.element===element;
  // Inside the 3D field itself, over all of it with a plain background, the card in its middle (the engineer 01.12.2026
  // «сделай фон и сверху загрузка как раньше»; a cover placed over the field by the program lagged behind the page while
  // the model was built — «если вниз и вверх двигать видно вверх схемы»): it scrolls with the field by itself.
  const place=()=>{if(!current()||element.classList.contains("full"))return;
   const box=document.getElementById("schemeCanvas");
   if(box){if(element.parentNode!==box)box.appendChild(element);element.classList.add("inbox");return}
   if(!element.isConnected){element.classList.remove("inbox");document.body.appendChild(element)}};
  window.addEventListener("scroll",place,true);window.addEventListener("resize",place);
  const cancel=()=>{if(current()){element.remove();active=null}window.removeEventListener("scroll",place,true);window.removeEventListener("resize",place)};
  return {
   cancel,paint,
   // Moves the bar (never back: a model begun again goes on from where the bar stands); false — no bar of this
   // opening any more (finished, replaced or left).
   progress(share,what){
    if(!current()||closing)return false;
    const v=Number(share);if(Number.isFinite(v))shown=Math.max(shown,Math.min(1,v));
    setBar(element,shown,what);place();return true
   },
   done(){
    if(!current())return;
    closing=true;setBar(element,1,"Готово");
    requestAnimationFrame(()=>{if(current()&&location.hash===route)cancel()})
   },
   fail(error){
    if(!current())return;
    closing=true;
    const card=element.querySelector(".ir-scheme-loading-card");
    if(!card)return cancel();
    element.classList.add("full");
    card.classList.add("error");
    card.innerHTML='<strong>Не удалось загрузить монтажную схему</strong>'+
     '<p>Проверьте данные или попробуйте открыть схему повторно.</p>'+
     '<button type="button" class="ir-scheme-loading-back">Вернуться к объекту</button>';
    card.querySelector("button").onclick=()=>{cancel();location.hash=route.replace(/\/scheme$/,"")};
    console.error("Монтажная схема: ошибка загрузки",error)
   }
  }
 }
 window.addEventListener("hashchange",()=>{
  if(active&&location.hash!==active.route){active.element.remove();active=null}
 });
 return{begin,cardHtml,setBar}
})();
// (прежняя страница вкладки — схема, открытая своим окном, возвращает вкладку туда, где она была)
(()=>{let cur=location.hash;window.addEventListener("hashchange",()=>{if(location.hash!==cur){window.__irPrevRoute=cur;cur=location.hash}})})();
window.irSchemePage=async function(objectId,opts){
 // Схема всегда своим окном (инженер 20.11.2026 «так и подвисает программа когда схема грузится»): вкладки окна
 // программы — один процесс, схема, которая читает тысячи элементов и строит 3D во вкладке, держала все вкладки. Из
 // вкладки окна программы схема открывается в окне со своим процессом (1.12.230, ai-settings:window-open — одно окно на
 // схему объекта), во вкладке — короткая плашка; «Открыть здесь» — по-старому, в этой вкладке до её закрытия.
 if(!(opts&&opts.exportData)){let top=null;try{top=window.top}catch(e){}
  const here=(()=>{try{return sessionStorage.getItem("irSchemeHere")===location.hash}catch(e){return false}})();
  if(top&&top!==window&&top.irTabWindow&&!/[?&](own=1|detached=)/.test(top.location.search)&&!here){
   const app=document.getElementById("app"),route=location.hash.slice(1);
   try{top.irTabWindow.open(route)}catch(e){}
   // (без промежуточной плашки — инженер 20.11.2026 «просто отдельным окном открывай»: вкладка остаётся там, где была)
   if(app)app.innerHTML="";
   {const prev=window.__irPrevRoute,back=prev&&prev!==location.hash&&!/\/scheme(?:$|[/?])/.test(prev)?prev:"#/objects/object/"+String(objectId||"");try{location.replace(location.href.split("#")[0]+back)}catch(e){location.hash=back}}
   return}}
 // (the 3D modules come with the scheme — src/lazy-modules.js; asked at once, while the data are read)
 const lazy3d=typeof window.irLazy==="function"?window.irLazy("scheme").catch(()=>null):null;
 const oid=String(objectId||"");if(!oid)return;
 // {exportData:true} — without the page: the object's scheme read from the base and given back as the data of the
 // exported scheme (exportSchemeData), the same as the «HTML» button gathers — the report of the object shows the very
 // same scheme (the engineer, 06.11.2026: «монтажную схему выведи ту которую мы при выгрузке используем … 100%»).
 const headless=Boolean(opts&&opts.exportData);
 // (the chat of the open scheme keeps its own context: the gathering sets them as the page does, then puts them back)
 const chatBefore=headless?[window.irChatContext,window.irChatAction]:null,chatBack=()=>{if(chatBefore){window.irChatContext=chatBefore[0];window.irChatAction=chatBefore[1]}};
 const loading=headless?{progress:()=>true,cancel(){},paint:async()=>{},done(){},fail(error){chatBack();throw error}}:irSchemeLoading.begin(),requestedRoute=location.hash;
 // The first picture of the 3D drawn: the opening is over (its bar gone); later rebuilds — at once.
 let opened=false;
 const rebuildBar=(share,what)=>{
  const box=document.getElementById("schemeCanvas");let bar=box?box.querySelector(".ir-scheme-rebuild"):null;
  // (one card at a time: while a newer opening of the scheme shows its card — the data changed under a build, the page
  // began again — this older build shows none; the engineer 01.12.2026 two cards «Загрузка» and «Перестроение»: «кашу сделал»)
  if(!box||!(share<1)||document.getElementById("irSchemeLoading")){bar?.remove();return}
  if(!bar){bar=document.createElement("div");bar.className="ir-scheme-rebuild";bar.setAttribute("role","status");bar.innerHTML=irSchemeLoading.cardHtml("Перестроение 3D-схемы","Построение модели");box.appendChild(bar)}
  irSchemeLoading.setBar(bar,share,what)
 };
 try{
 // (the page of the scheme first, its loading on it — not over the page left: the engineer 03.12.2026 «еще даже не
 // прешло на страницу а уже грузится»; the card goes into this field and stays there when the page is drawn)
 if(!headless){const a0=document.getElementById("app");if(a0&&!a0.querySelector("#schemeCanvas")){a0.innerHTML='<section class="scheme-page scheme-page-wait"><div id="schemeCanvas" style="position:relative;min-height:calc(100vh - 170px)"></div></section>';loading.progress(.02,"Открываем объект")}}
 // (the scheme reads the object as the page «Монтажная схема», wherever it is gathered from: a work type hidden in the
 // overview or the export but not in the scheme stays in it — the report of the object gathered from the overview lost
 // КМ1–КМ3 hidden there, the engineer 03.12.2026 «монтажная схема в выгруженном отчете сегодня»)
 const app=document.getElementById("app"),root=irProject.data.forObject(oid,"scheme"),realApi=root.section("scheme"),object=await irProject.data.objects.get(oid);
 if(location.hash!==requestedRoute){loading.cancel();return}
 if(!object){loading.cancel();if(!headless)location.hash="/objects";return}
 loading.progress(.04,"Читаем элементы схемы из базы");
 const esc=v=>String(v??"").replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
 const arr=v=>Array.isArray(v)?v:[];
 // Схема в своём окне (1.12.230, инженер 20.11.2026 «фоновая загрузка схемы»): окно со своим процессом — пока схема
 // строится там, остальная программа не стоит. Кнопки нет в самом таком окне и в программе без окна вкладок.
 const ownWindowAction=()=>{let top=null;try{top=window.top}catch(e){}
  if(!top||top===window||!top.irTabWindow||/[?&]own=1/.test(top.location.search))return"";
  return`<button type="button" class="scheme-grid-button" id="schemeOwnWindow" title="Открыть схему в отдельном окне: пока она строится, остальная программа работает">⧉ В отдельном окне</button>`};
 // Запрет к редактированию (просьба инженера 15.11.2026: «кнопку Запретить к редактированию, после этого нельзя вносить
 // в схему никаких изменений пока не снимут запрет (даже автоматически она не меняется)»): запись object-meta
 // «scheme_lock» объекта, data.value=true, кто и когда. Пока она есть, схема только для просмотра: ни правок, ни
 // расстановки и повторной расстановки, ни очистки, ни «Вернуть», ни восстановления из корзины — их запрещает и
 // главный процесс (assertUnlocked в ai-montage.js). Запись идёт на сервер с остальными данными объекта — запрет у всех.
 const metaApi=root.section("object-meta"),LOCK="scheme_lock";
 let lockRow=null;
 const readLock=async()=>{try{lockRow=arr(await metaApi.list()).find(r=>r.record_type===LOCK&&r.data?.value===true)||null}catch{lockRow=null}return lockRow};
 // Хроника монтажа в выгрузке и по ссылке — запись «scheme_chronicle» объекта, data.value=true; без неё выключена
 // (инженер 20.12.2026 «в выгруженной схеме … отключать и включать», «пока кмд не готово толку от хроники»).
 const CHRON="scheme_chronicle";let chronRow=null;
 const readChron=async()=>{try{chronRow=arr(await metaApi.list()).find(r=>r.record_type===CHRON&&r.data?.value===true)||null}catch{chronRow=null}return chronRow};
 const mayEdit=()=>window.irAccess?window.irAccess.canEdit("scheme"):false;
 // Режим редактирования (просьба инженера 20.11.2026: «захожу, только могу смотреть. перехожу в режим редактирования.
 // редактирую (чтобы ничего не висло…), далее нажимаю сохранить и схема перестраивается»): схема открывается только для
 // просмотра; кнопка «✎ Режим редактирования» включает правку. Пока режим включён, правки не пишутся в базу — копятся в
 // памяти окна (editStage), 3D меняется на месте; «Сохранить» записывает их по порядку и один раз перестраивает схему,
 // «Отмена» возвращает всё как было до входа в режим. canWrite — право и запрет (самоисправления при открытии схемы).
 let editOn=false,editStage=null,removeManyNow=null,removedTrimsList=[];
 // (a trim deleted now joins the list at once: by its place on the scheme, in mm)
 const goneTrimOf=r=>{const d=r?.data||{};return{id:String(r?.id||""),mark:String(d.mark||r?.title||""),x:Number(d.absolute_x_mm),y:Number(d.absolute_y_mm),x2:d.absolute_x2_mm!=null?Number(d.absolute_x2_mm):null,y2:d.absolute_y2_mm!=null?Number(d.absolute_y2_mm):null,z0:Number(d.z0_mm),z1:d.end_z_mm!=null?Number(d.end_z_mm):d.z1_mm!=null?Number(d.z1_mm):null}};
 const isTrimRow=r=>{const d=r?.data||{};return String(d.fitting_type||d.ft||"")==="trim"||/^trim/.test(String(d.type_key||""))||String(d.scheme_group||"")==="trims"};
 const removedTrimsNow=()=>{const live=new Set(arr(rows).map(r=>String(r.id)));return removedTrimsList.filter(t=>!live.has(String(t.id)))};
 const canWrite=()=>mayEdit()&&!lockRow;
 const canEdit=()=>canWrite()&&editOn;
 const clone=v=>v==null?v:JSON.parse(JSON.stringify(v));
 const newStage=()=>({ops:[],n:0,rows:arr(rows).slice(),snap:clone(arr(rows))});
 const sameId=(a,b)=>String(a)===String(b);
 const schemeApi={
  list:()=>editStage?Promise.resolve(editStage.rows.slice()):realApi.list(),
  get:id=>editStage?Promise.resolve(editStage.rows.find(r=>sameId(r.id,id))||null):typeof realApi.get==="function"?realApi.get(id):realApi.list().then(l=>arr(l).find(r=>sameId(r.id,id))||null),
  create:p=>{if(!editStage)return realApi.create(p);const rec={...clone(p),id:"edit"+(++editStage.n)};editStage.rows=[rec,...editStage.rows];editStage.ops.push({op:"create",id:rec.id,p:clone(p),at:Date.now()});editStage.redo=[];paintEditState();return Promise.resolve(rec)},
  update:(id,p)=>{if(!editStage)return realApi.update(id,p);let rec=null;editStage.rows=editStage.rows.map(r=>sameId(r.id,id)?(rec={...r,...clone(p),id:r.id}):r);editStage.ops.push({op:"update",id,p:clone(p),at:Date.now()});editStage.redo=[];paintEditState();return Promise.resolve(rec)},
  remove:id=>{if(!editStage)return realApi.remove(id);editStage.rows=editStage.rows.filter(r=>!sameId(r.id,id));editStage.ops.push({op:"remove",id,at:Date.now()});editStage.redo=[];paintEditState();return Promise.resolve(true)}
 };
 // (an element added and removed in the same session is not written at all; ids of added ones inside later records —
 // a fix of an added trim — are replaced by the ids the base gives)
 const stageOps=list=>{const dropped=new Set(list.filter(o=>o.op==="remove"&&/^edit\d+$/.test(String(o.id))).map(o=>String(o.id)));
  return list.filter(o=>!dropped.has(String(o.id))&&!(o.p&&dropped.size&&[...dropped].some(k=>JSON.stringify(o.p).includes('"'+k+'"'))))};
 const mapIds=(p,map)=>p==null?p:JSON.parse(JSON.stringify(p).replace(/"(edit\d+)"/g,(m,k)=>map.has(k)?JSON.stringify(map.get(k)):m));
 let directNote="";
 function paintEditState(){const info=editInfo3d(),n=(editStage?stageOps(editStage.ops).length:0)+info.n;
  const b=document.getElementById("schemeEditSave");if(b){b.textContent=n?`Сохранить (${n})`:"Сохранить";b.disabled=!n}
  // (with no edits of the mode the exit button says only «Выйти»: «Убрать «нет в анализе»», «Удалить все предварительные»
  // write to the base at once, past the mode — after them «Выйти без сохранения» read as if the removal were undone; the
  // engineer, 07.12.2026 «удалил нет в анализе и получается надо выходить без сохранения»)
  const w=document.getElementById("schemeEditWord");if(w)w.textContent=n?`Правок: ${n}`:directNote||"Правок нет";
  const c=document.getElementById("schemeEditCancel");if(c)c.textContent=n?"Выйти без сохранения":"Выйти";
  const u=document.getElementById("schemeEditUndo");if(u)u.disabled=!(info.undo||editStage?.ops.length);
  const r=document.getElementById("schemeEditRedo");if(r)r.disabled=!(info.redo||editStage?.redo?.length);
  document.body?.classList.toggle("scheme-editing",editOn)}
 // Режим редактирования на всё окно (инженер 20.11.2026 «убирается все лишнее, как в программах других сделано»): сверху
 // тонкая полоса — правок, ↶ Отменить, ↷ Повторить, Сохранить, Выйти без сохранения; слева инструменты значками (Esc —
 // «Выбрать»), справа карточка выбранного, внизу виды и разделы КМ/АР — панель 3D. Инструмент нажимает кнопку режима
 // в карточке выбранного (как меню правой кнопки), без выбранного — недоступен.
 const editInfo3d=()=>{try{return window.irThreeSchemeView?.editInfo?.()||{n:0,undo:0,redo:0,at:0}}catch(e){return{n:0,undo:0,redo:0,at:0}}};
 const EDIT_TOOLS=[["select","Выбрать (Esc)","↖"],["add","Добавить элемент","＋"],["-"],["move","Двигать (фасонный — целиком)","✥",["[data-edit-move]","[data-trim-mode='whole']"]],["piece","Двигать полку — только кусок фасонного под щелчком","⇅",["[data-trim-mode='piece']"]],["shift","Сдвинуть на мм (Ctrl+щелчок — добавить элемент к выбору)","⇲"],["copy","Копировать / массив (Ctrl+C, Ctrl+V)","⎘"],["turn","Повернуть / зеркало","⟲"],["extend","Продлить до грани: щёлкните элемент, потом грань","⇤"],["split","Разрезать на два: щёлкните элемент стали в месте реза","⫽"],["join","Соединить два выбранных в один (Ctrl+щелчок — второй)","⊕"],["props","Общие свойства выбранных: статус, профиль, поворот","☰"],["pull","Тянуть край","⇥",["[data-edit-pull]"]],["line","Срезать по линии","✂",["[data-trim-line]","[data-panel-mode='line']"]],["rect","Вырез прямоугольником","▭",["[data-panel-mode='rect']"]],["mitre","Сделать угол","◿",["[data-trim-corner]"]],["over","Этот поверх","⧉",["[data-trim-over]"]],["-"],["back","Показать позади","⤓",["[data-order-step='-1']"]],["front","Показать поверх","⤒",["[data-order-step='1']"]],["-"],["hide","Убрать кусок","⌫",["[data-trim-hide]"]],["delete","Удалить элемент","🗑",["[data-scheme-delete]"]]];
 // Журнал правок схемы (инженер 20.11.2026 «сделай журнал и возможность возврата»): каждая правка мышью или в карточке —
 // когда, кто, что; «Вернуть» — эта правка, «Вернуть к этому» — все правки после неё. Возврат тоже идёт через режим
 // редактирования: пишется по «Сохранить», модель не перестраивается целиком
 const FIX_WORD={hide:"убран кусок",move:"перенесён",ends:"изменена длина",cut:"срезан",rect:"вырез",mitre:"угол на ус",over:"поверх соседнего",line:"срезан по линии"};
 function whoNow(){try{const st=window.irServerAccount?.state?.(),u=st?.signedIn?st.user:null;return String(u?.name||"")||{admin:"администратор",engineer:"инженер"}[window.irAccess?.role?.()]||""}catch{return""}}
 function fixLogRows(){return arr(rows).filter(r=>r.record_type==="scheme_trim_fix"&&r.data).sort((a,b)=>String(b.data.at||"").localeCompare(String(a.data.at||"")))}
 function fixLogWhat(r){const d=r.data||{},c=allRecords().find(x=>String(x.id)===String(d.member_id));return`${esc(String(c?(c.mark||c.title||""):(d.mark||"")))} — ${esc(FIX_WORD[d.action]||String(d.action||"правка"))}`}
 async function fixLogUndo(list){for(const r of list){if(r.data.undone)continue;await schemeApi.update(r.id,{record_type:"scheme_trim_fix",title:r.title,data:{...r.data,undone:new Date().toISOString()}});r.data={...r.data,undone:true}}refreshAfterMemberChange()}
 // (и удалённые элементы — сохранённые из «🗑 Удалённые» за 7 дней, удалённые в этом режиме — из его списка, у каждого
 // «Вернуть»: инженер 26.11.2026 «я удаляю все фасонки которые мне не нравятся как стоят»)
 function openFixLog(){document.getElementById("schemeFixLog")?.remove();const dlg=document.createElement("dialog");dlg.id="schemeFixLog";dlg.className="scheme-fix-log";
  const t=v=>{const d=new Date(v);return isNaN(d)?"":d.toLocaleString("ru-RU",{day:"2-digit",month:"2-digit",hour:"2-digit",minute:"2-digit"})};
  const goneName=b=>{const n=[...new Set((Array.isArray(b.items)?b.items:[]).map(i=>String(i?.name||"").trim()).filter(Boolean))];return(n.length?n.slice(0,3).join(", ")+(n.length>3?" и др.":""):String(b.title||"элемент"))+(Number(b.count)>1?" ("+b.count+")":"")};
  const stagedName=id=>{const r=(editStage?.snap||[]).find(x=>sameId(x.id,id)),d=r?.data||{};return String(d.mark||r?.title||id)};
  const paint=async()=>{let gone=[];try{const g=await irProject.ai?.invoke?.("ai-settings:trash-list",{objectId:oid,section:"scheme"});gone=Array.isArray(g)?g:[]}catch(_e){gone=[]}
   const l=fixLogRows(),staged=editStage?editStage.ops.filter(o=>o.op==="remove"&&!/^edit\d+$/.test(String(o.id))):[];
   const items=[...l.map(r=>({at:Date.parse(r.data.at)||0,html:`<li class="${r.data.undone?"undone":""}"><time>${t(r.data.at)}</time><span>${esc(String(r.data.by||""))}</span><em>${fixLogWhat(r)}</em>${r.data.undone?"<small>возвращено</small>":`<button type="button" data-one="${esc(String(r.id))}">Вернуть</button><button type="button" data-upto="${esc(String(r.id))}" title="Вернуть эту и все правки после неё">Вернуть к этому</button>`}</li>`})),
    ...staged.map(o=>({at:o.at||0,html:`<li class="gone"><time>${t(o.at)}</time><span></span><em>${esc(stagedName(o.id))} — удалён (до «Сохранить»)</em><button type="button" data-stage="${esc(String(o.id))}">Вернуть</button></li>`})),
    ...gone.map(b=>({at:Date.parse(b.deletedAt)||0,html:`<li class="gone"><time>${t(b.deletedAt)}</time><span></span><em>${esc(goneName(b))} — удалён</em><button type="button" data-gone="${esc(String(b.id))}">Вернуть</button></li>`}))].sort((a,b)=>b.at-a.at);
   dlg.innerHTML=`<form method="dialog"><header><b>Журнал правок схемы</b><button value="close" aria-label="Закрыть">✕</button></header>${items.length?`<ol>${items.map(x=>x.html).join("")}</ol>`:"<p>Правок нет.</p>"}<footer>Возврат правки запишется по «Сохранить». Удалённый элемент возвращается на своё место.</footer></form>`;
   dlg.querySelectorAll("[data-one]").forEach(b=>b.onclick=async()=>{b.disabled=true;await fixLogUndo(l.filter(r=>String(r.id)===b.dataset.one));paint()});
   dlg.querySelectorAll("[data-upto]").forEach(b=>b.onclick=async()=>{b.disabled=true;const i=l.findIndex(r=>String(r.id)===b.dataset.upto);await fixLogUndo(l.slice(0,i+1));paint()});
   dlg.querySelectorAll("[data-stage]").forEach(b=>b.onclick=()=>{if(!editStage)return;const id=b.dataset.stage,i=editStage.ops.findIndex(o=>o.op==="remove"&&sameId(o.id,id));
    if(i>=0){editStage.ops.splice(i,1);if(Array.isArray(editStage.journal))editStage.journal=editStage.journal.filter(j=>!(sameId(j[0],id)&&j[1]==="deleted"));editReplay()}paint()});
   dlg.querySelectorAll("[data-gone]").forEach(b=>b.onclick=async()=>{b.disabled=true;
    try{await direct(async()=>{await irProject.ai.invoke("ai-montage:trash-restore",{id:Number(b.dataset.gone)});rows=await realApi.list().catch(()=>rows);await loadSnapshot();refreshGridModel();draw()});bumpTrash()}
    catch(error){alert("Не удалось вернуть: "+(typeof irErrText==="function"?irErrText(error?.message||error):String(error?.message||error)))}paint()})};
  paint();document.body.appendChild(dlg);dlg.addEventListener("close",()=>{dlg.remove();restoreKeyboardAfterConfirm()});dlg.showModal()}
 // Сдвиг на мм (инженер 24.11.2026, инструменты редактора: «выделение нескольких», «сдвиг на мм»): выбранные элементы —
 // щелчком, ещё — Ctrl+щелчок — переносятся целиком на ΔX (вдоль цифровых осей), ΔY (вдоль буквенных), ΔZ (вверх) одной
 // правкой: ↶ возвращает все сразу
 function openShift(){const V=window.irThreeSchemeView;document.getElementById("schemeShift")?.remove();const ids=V?.selection?.()||[];
  const dlg=document.createElement("dialog");dlg.id="schemeShift";dlg.className="scheme-shift";
  dlg.innerHTML=`<form method="dialog"><header><b>Сдвинуть на мм</b><button value="close" aria-label="Закрыть">✕</button></header>${ids.length?`<p>Выбрано элементов: ${ids.length}. Ещё — Ctrl+щелчок по элементу.</p><div class="scheme-shift-row"><label>ΔX <input type="number" step="1" name="dx" value="0"></label><label>ΔY <input type="number" step="1" name="dy" value="0"></label><label>ΔZ <input type="number" step="1" name="dz" value="0"></label></div><footer><button type="submit" value="go" class="ok">Сдвинуть</button></footer>`:`<p>Сначала выберите элемент щелчком, ещё — Ctrl+щелчок.</p>`}</form>`;
  document.body.appendChild(dlg);dlg.addEventListener("close",()=>{const f=dlg.querySelector("form");if(dlg.returnValue==="go"&&f){const n=V?.moveBy?.(f.dx.value,f.dy.value,f.dz.value)||0;if(n){paintEditState();if(selectedId)renderDetails()}}dlg.remove();restoreKeyboardAfterConfirm()});
  dlg.showModal();dlg.querySelector("input")?.select()}
 // Копировать и массив (инженер 24.11.2026, инструменты редактора: «копировать/вставить», «массив»): выбранные элементы
 // (щелчок, ещё — Ctrl+щелчок) — N копий с шагом ΔX/ΔY/ΔZ мм, каждая копия — новая запись того же вида с координатами
 // со сдвигом k×шаг, перенос элемента правкой «Сдвинуть» входит в место копии; одна правка — ↶ убирает все копии; до
 // «Сохранить» ничего не пишется; схема не строится заново — копии строятся на месте (addLocal)
 let copyBuf=[];const COPY_MAX=60,NO_COPY=new Set(["floor","building"]);
 const COPY_X=["absolute_x_mm","absolute_x2_mm","absolute_mid_x_mm","offset_x_mm","end_offset_x_mm","mid_offset_x_mm"],COPY_Y=["absolute_y_mm","absolute_y2_mm","absolute_mid_y_mm","offset_y_mm","end_offset_y_mm","mid_offset_y_mm"],COPY_Z=["z0_mm","z1_mm","end_z_mm","mid_z_mm"];
 function movedOf(id){const m={dx:0,dy:0,dz:0};for(const r of trimFixRows()){const f=r.data;if(String(f.member_id||"")!==String(id)||f.action!=="move")continue;const c=storedSchemeElement(id);if((c?.fitting_type==="trim"||c?.fitting_type==="panel")&&!f.whole)continue;m.dx+=num(f.dx);m.dy+=num(f.dy);m.dz+=num(f.dz)}return m}
 function copyOne(r,dx,dy,dz,used,raw){const d=clone(r.data||{}),mv=raw?{dx:0,dy:0,dz:0}:movedOf(r.id);
  const sh=(keys,v)=>{for(const k of keys)if(d[k]!==undefined&&d[k]!==null&&d[k]!==""&&Number.isFinite(Number(d[k])))d[k]=Math.round(Number(d[k])+v)};
  sh(COPY_X,dx+mv.dx);sh(COPY_Y,dy+mv.dy);sh(COPY_Z,dz+mv.dz);
  for(const k of ["start_anchor_member_id","end_anchor_member_id","mid_anchor_member_id","engineer_edited","legs_fixed"])delete d[k];
  if(d.layout&&typeof d.layout==="object"){d.layout={...d.layout};delete d.layout.legs_fixed}
  const pre=d.fitting_type==="trim"?"TRM-":d.fitting_type==="panel"?"PNL-":"COL-";let i=1,title;do{title=pre+String(i++).padStart(4,"0")}while(used.has(title));used.add(title);
  Object.assign(d,{position:title,status:"planned",engineer_added:true,copied_from:String(r.id)});
  return{record_type:"scheme_column",title,data:d}}
 async function copyMembers(ids,n,dx,dy,dz){if(!editStage||!canEdit())return 0;n=Math.max(1,Math.min(COPY_MAX,Math.round(num(n))||1));dx=num(dx);dy=num(dy);dz=num(dz);
  if(!dx&&!dy&&!dz)return 0;const src=ids.map(id=>arr(rows).find(r=>sameId(r.id,id))).filter(r=>r&&(r.record_type==="scheme_column"||r.data?.entity_type==="column")&&!NO_COPY.has(String(r.data?.fitting_type||"")));
  if(!src.length)return 0;const total=src.length*n;if(total>COPY_MAX){alert("За один раз — не больше "+COPY_MAX+" копий: выбрано "+src.length+" × "+n+".");return 0}
  const used=new Set(allRecords().map(r=>String(r.position||r.title||""))),g="copy"+Date.now(),at0=editStage.ops.length,made=[];
  for(let k=1;k<=n;k++)for(const r of src){const rec=await schemeApi.create(copyOne(r,dx*k,dy*k,dz*k,used));made.push(rec.id);journalAuto(rec.id,"placed",{copied_from:String(r.id)})}
  editStage.ops.slice(at0).forEach(o=>{o.g=g});rows=clone(editStage.rows);if(made.length)selectedId=String(made.at(-1));paintEditState();refreshAfterMemberChange();return made.length}
 function openCopy(paste){const V=window.irThreeSchemeView;document.getElementById("schemeCopy")?.remove();const ids=paste&&copyBuf.length?copyBuf.slice():V?.selection?.()||[];
  const dlg=document.createElement("dialog");dlg.id="schemeCopy";dlg.className="scheme-shift";
  dlg.innerHTML=`<form method="dialog"><header><b>${paste?"Вставить копию":"Копировать / массив"}</b><button value="close" aria-label="Закрыть">✕</button></header>${ids.length?`<p>Элементов: ${ids.length}. Копия ставится со сдвигом на шаг, массив — N копий через шаг.</p><div class="scheme-shift-row"><label>Копий <input type="number" min="1" max="${COPY_MAX}" step="1" name="n" value="1"></label></div><div class="scheme-shift-row"><label>шаг ΔX <input type="number" step="1" name="dx" value="0"></label><label>ΔY <input type="number" step="1" name="dy" value="0"></label><label>ΔZ <input type="number" step="1" name="dz" value="0"></label></div><footer><button type="submit" value="go" class="ok">${paste?"Вставить":"Копировать"}</button></footer>`:`<p>Сначала выберите элемент щелчком, ещё — Ctrl+щелчок.</p>`}</form>`;
  document.body.appendChild(dlg);dlg.addEventListener("close",async()=>{const f=dlg.querySelector("form");const go=dlg.returnValue==="go"&&f;const v=go?[f.n.value,f.dx.value,f.dy.value,f.dz.value]:null;dlg.remove();restoreKeyboardAfterConfirm();
   if(v){const made=await copyMembers(ids,...v);if(!made&&!(num(v[1])||num(v[2])||num(v[3])))alert("Укажите шаг — копия на том же месте прошла бы сквозь элемент.")}});
  dlg.showModal();dlg.querySelector("input[name=dx]")?.select()}
 // Повернуть и зеркало (инженер 24.11.2026, инструменты редактора: «зеркало / поворот»): выбранные элементы — поворот
 // на угол в плане вокруг вертикали через середину выбора или зеркало по X / по Y через неё; на месте — правка точек
 // каждой записи (перенос правкой «Сдвинуть» остаётся переносом: p' = T(p+сдвиг) − сдвиг), копией — новые записи, как
 // «Копировать»; полки фасонных и поворот колонны — с элементом; одна правка — ↶ возвращает всё; до «Сохранить» ничего
 // не пишется; схема не строится заново — элементы строятся на месте (changedOnly / addLocal)
 const TURN_PTS=[["absolute_x_mm","absolute_y_mm","offset_x_mm","offset_y_mm"],["absolute_x2_mm","absolute_y2_mm","end_offset_x_mm","end_offset_y_mm"],["absolute_mid_x_mm","absolute_mid_y_mm","mid_offset_x_mm","mid_offset_y_mm"]];
 const finiteOf=v=>v!==undefined&&v!==null&&v!==""&&Number.isFinite(Number(v));
 function turnCentre(src){let x0=Infinity,x1=-Infinity,y0=Infinity,y1=-Infinity;for(const r of src){const d=r.data||{},mv=movedOf(r.id);
   for(const[kx,ky]of TURN_PTS)if(finiteOf(d[kx])&&finiteOf(d[ky])){const x=Number(d[kx])+mv.dx,y=Number(d[ky])+mv.dy;x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y)}}
  return Number.isFinite(x0)?{x:(x0+x1)/2,y:(y0+y1)/2}:null}
 function turnMap(kind,deg,cen){const a=num(deg)*Math.PI/180,c=Math.cos(a),s=Math.sin(a);
  if(kind==="mx")return{p:(x,y)=>[2*cen.x-x,y],v:(x,y)=>[-x,y],r:r=>-r};if(kind==="my")return{p:(x,y)=>[x,2*cen.y-y],v:(x,y)=>[x,-y],r:r=>-r};
  return{p:(x,y)=>[cen.x+(x-cen.x)*c-(y-cen.y)*s,cen.y+(x-cen.x)*s+(y-cen.y)*c],v:(x,y)=>[x*c-y*s,x*s+y*c],r:r=>r+num(deg)}}
 function turnData(r,T,copy){const d=clone(r.data||{}),mv=movedOf(r.id),k4=v=>Math.round(v*1e4)/1e4;
  for(const[kx,ky,ox,oy]of TURN_PTS){if(!finiteOf(d[kx])||!finiteOf(d[ky]))continue;const x=Number(d[kx]),y=Number(d[ky]),q=T.p(x+mv.dx,y+mv.dy),nx=Math.round(q[0]-(copy?0:mv.dx)),ny=Math.round(q[1]-(copy?0:mv.dy));
   if(finiteOf(d[ox]))d[ox]=Math.round(Number(d[ox])+nx-x);if(finiteOf(d[oy]))d[oy]=Math.round(Number(d[oy])+ny-y);d[kx]=nx;d[ky]=ny}
  if(copy&&mv.dz)for(const k of COPY_Z)if(finiteOf(d[k]))d[k]=Math.round(Number(d[k])+mv.dz);
  if(d.layout&&typeof d.layout==="object"&&Array.isArray(d.layout.legs)){d.layout={...d.layout};d.layout.legs=d.layout.legs.map(l=>Array.isArray(l)&&l.length>=4?(q=>[k4(q[0]),k4(q[1]),...l.slice(2)])(T.v(num(l[0]),num(l[1]))):l)}
  if(finiteOf(d.rotation_deg)||(d.geometry_type==="column"&&!d.fitting_type)){const n=((T.r(num(d.rotation_deg))%360)+540)%360-180;d.rotation_deg=Math.round(n*100)/100}
  delete d.engineer_confirmed;d.engineer_edited=true;return d}
 async function turnMembers(ids,kind,deg,copy){if(!editStage||!canEdit())return 0;if(kind==="rot"&&!(num(deg)%360))return 0;
  const src=ids.map(id=>arr(rows).find(r=>sameId(r.id,id))).filter(r=>r&&(r.record_type==="scheme_column"||r.data?.entity_type==="column")&&!NO_COPY.has(String(r.data?.fitting_type||"")));
  if(!src.length)return 0;if(src.length>COPY_MAX){alert("За один раз — не больше "+COPY_MAX+" элементов: выбрано "+src.length+".");return 0}
  // (обрезка, вырез, конец, протянутый мышью, стоят на своём месте схемы: элемент с ними на месте не поворачивается — копией
  // можно, копия без них)
  if(!copy){const cut=src.filter(r=>trimFixRows().some(f=>String(f.data.member_id||"")===String(r.id)&&!["move","hide","confirmed"].includes(String(f.data.action||""))));
   if(cut.length){alert("У "+cut.length+" из "+src.length+" выбранных элементов есть обрезка или вырез — на месте они не поворачиваются. Поставьте галочку «копией» или уберите обрезку через «🕘 Журнал правок».");return 0}}
  const cen=turnCentre(src);if(!cen)return 0;const T=turnMap(kind,deg,cen),g="turn"+Date.now(),at0=editStage.ops.length,made=[];
  const used=new Set(allRecords().map(r=>String(r.position||r.title||"")));
  for(const r of src){if(copy){const c=copyOne({id:r.id,data:turnData(r,T,true)},0,0,0,used,true);
    const rec=await schemeApi.create(c);made.push(rec.id);journalAuto(rec.id,"placed",{copied_from:String(r.id)})}
   else{await schemeApi.update(r.id,{record_type:r.record_type||"scheme_column",parent_id:r.parent_id,title:r.title,data:turnData(r,T,false)});made.push(r.id)}}
  editStage.ops.slice(at0).forEach(o=>{o.g=g});rows=clone(editStage.rows);if(made.length)selectedId=String(made.at(-1));paintEditState();if(selectedId)renderDetails();refreshAfterMemberChange();return made.length}
 function openTurn(){const V=window.irThreeSchemeView;document.getElementById("schemeTurn")?.remove();const ids=V?.selection?.()||[];
  const dlg=document.createElement("dialog");dlg.id="schemeTurn";dlg.className="scheme-shift";
  dlg.innerHTML=`<form method="dialog"><header><b>Повернуть / зеркало</b><button value="close" aria-label="Закрыть">✕</button></header>${ids.length?`<p>Элементов: ${ids.length}. Вокруг середины выбранного, в плане.</p><div class="scheme-shift-row"><label>Поворот, ° <input type="number" step="1" name="deg" value="90"></label></div><div class="scheme-shift-row"><label><input type="checkbox" name="copy"> копией, исходные на месте</label></div><footer><button type="submit" value="rot" class="ok">⟲ Повернуть</button><button type="submit" value="mx" title="Отразить слева направо">⇆ Зеркало по X</button><button type="submit" value="my" title="Отразить спереди назад">⇅ Зеркало по Y</button></footer>`:`<p>Сначала выберите элемент щелчком, ещё — Ctrl+щелчок.</p>`}</form>`;
  document.body.appendChild(dlg);dlg.addEventListener("close",async()=>{const f=dlg.querySelector("form"),k=dlg.returnValue;const v=f&&["rot","mx","my"].includes(k)?[k,f.deg.value,f.copy.checked]:null;dlg.remove();restoreKeyboardAfterConfirm();
   if(v)await turnMembers(ids,...v)});
  dlg.showModal();dlg.querySelector("input[name=deg]")?.select()}
 // Продлить до грани (инженер 24.11.2026, инструменты редактора: «продлить до грани»): элемент, потом грань другого —
 // ближний конец элемента идёт по его линии до плоскости этой грани, длиннее или короче; фасонный и сэндвич — правкой
 // «конец» в 3D (как «Тянуть край», с упором), сталь — правкой точек записи (start или end по линии); одна правка —
 // ↶ возвращает; до «Сохранить» ничего не пишется; схема не строится заново — элемент строится на месте (changedOnly)
 function extendData(d0,mv,kind,S0,E0,P,n){if(/^(?:bent|shell|plate)$/.test(kind))return{why:"У гнутого элемента, оболочки и листа конец так не продлевается."};
  const S={x:S0.x+mv.dx,y:S0.y+mv.dy,z:S0.z+mv.dz},E={x:E0.x+mv.dx,y:E0.y+mv.dy,z:E0.z+mv.dz},dir={x:E.x-S.x,y:E.y-S.y,z:E.z-S.z},L=Math.hypot(dir.x,dir.y,dir.z);
  if(!(L>1))return{why:"У элемента нет длины."};n=n&&Number.isFinite(n.x+n.y+n.z)&&Math.hypot(n.x,n.y,n.z)>1e-6?n:{x:dir.x/L,y:dir.y/L,z:dir.z/L};
  const nl=Math.hypot(n.x,n.y,n.z),den=(n.x*dir.x+n.y*dir.y+n.z*dir.z)/nl;if(Math.abs(den)<.1*L)return{why:"Грань идёт вдоль элемента — конец до неё не доходит. Щёлкните грань поперёк элемента."};
  const t=(n.x*(P.x-S.x)+n.y*(P.y-S.y)+n.z*(P.z-S.z))/nl/den,X={x:S.x+t*dir.x,y:S.y+t*dir.y,z:S.z+t*dir.z},atEnd=t>=.5,o=atEnd?S:E;
  if(Math.hypot(X.x-o.x,X.y-o.y,X.z-o.z)<20)return{why:"Элемент стал бы короче 20 мм."};
  return{data:endTo(d0,mv,kind,S0,E0,X,atEnd),end:atEnd?"end":"start",len:Math.round(Math.hypot(X.x-o.x,X.y-o.y,X.z-o.z))}}
 // (один конец записи — в точку X: atEnd — конец, иначе начало; X — с переносами правками «Сдвинуть», mv)
 function endTo(d0,mv,kind,S0,E0,X,atEnd){
  const d=clone(d0),r=v=>Math.round(v),nx=r(X.x-mv.dx),ny=r(X.y-mv.dy),nz=r(X.z-mv.dz),add=(k,dv)=>{if(finiteOf(d[k]))d[k]=r(Number(d[k])+dv)};
  if(!atEnd){add("offset_x_mm",nx-S0.x);add("offset_y_mm",ny-S0.y);d.absolute_x_mm=nx;d.absolute_y_mm=ny;d.z0_mm=nz;delete d.start_anchor_member_id}
  else if(kind==="column"){d.z1_mm=nz;if(finiteOf(d.end_z_mm))d.end_z_mm=nz;delete d.end_anchor_member_id}
  else{add("end_offset_x_mm",nx-E0.x);add("end_offset_y_mm",ny-E0.y);d.absolute_x2_mm=nx;d.absolute_y2_mm=ny;d.end_z_mm=nz;d.z1_mm=nz;delete d.end_anchor_member_id}
  if(kind!=="column"&&finiteOf(d.absolute_mid_x_mm)&&finiteOf(d.absolute_mid_y_mm)){const s1=atEnd?S0:{x:nx,y:ny,z:nz},e1=atEnd?{x:nx,y:ny,z:nz}:E0,mx=r((s1.x+e1.x)/2),my=r((s1.y+e1.y)/2);
   add("mid_offset_x_mm",mx-Number(d.absolute_mid_x_mm));add("mid_offset_y_mm",my-Number(d.absolute_mid_y_mm));d.absolute_mid_x_mm=mx;d.absolute_mid_y_mm=my;if(finiteOf(d.mid_z_mm))d.mid_z_mm=r((s1.z+e1.z)/2)}
  delete d.engineer_confirmed;d.engineer_edited=true;return d}
 async function extendMember(q){if(!editStage||!canEdit()||!q)return false;const r=arr(rows).find(x=>sameId(x.id,q.id));if(!r)return false;
  const d=r.data||{},kind=geometry(d),c=coord(d),S0={x:c.x,y:c.y,z:c.z0},E0=kind==="column"?{x:c.x,y:c.y,z:c.z1}:{x:c.x2,y:c.y2,z:c.z2};
  const P=Array.isArray(q.point)?{x:num(q.point[0]),y:num(q.point[1]),z:num(q.point[2])}:null,n=Array.isArray(q.normal)?{x:num(q.normal[0]),y:num(q.normal[1]),z:num(q.normal[2])}:null;if(!P)return false;
  const out=extendData(d,movedOf(r.id),kind,S0,E0,P,n);if(out.why){alert(out.why);return false}
  const at0=editStage.ops.length;await schemeApi.update(r.id,{record_type:r.record_type||"scheme_column",parent_id:r.parent_id,title:r.title,data:out.data});
  editStage.ops.slice(at0).forEach(o=>{o.g="extend"+Date.now()});rows=clone(editStage.rows);selectedId=String(r.id);paintEditState();renderDetails();refreshAfterMemberChange();return true}
 // Разрезать на два и соединить (инженер 24.11.2026, инструменты редактора: «разрезать / соединить»): «Разрезать» —
 // щелчок по элементу стали в месте реза: запись кончается там, вторая часть — новая запись той же марки от этого места
 // до прежнего конца (split_from — в ведомости марки не лишняя штука); «Соединить» — два выбранных элемента одной марки
 // и сечения на одной прямой, стык или нахлёст до 50 мм — первый от дальнего конца одного до дальнего конца другого,
 // второй удаляется (в корзину). Одна правка — ↶ возвращает; до «Сохранить» ничего не пишется
 const LINEAR=k=>!/^(?:bent|shell|plate|truss)$/.test(k);
 function endsOf(r){const d=r.data||{},kind=geometry(d),c=coord(d),mv=movedOf(r.id),S0={x:c.x,y:c.y,z:c.z0},E0=kind==="column"?{x:c.x,y:c.y,z:c.z1}:{x:c.x2,y:c.y2,z:c.z2};
  return{d,kind,mv,S0,E0,S:{x:S0.x+mv.dx,y:S0.y+mv.dy,z:S0.z+mv.dz},E:{x:E0.x+mv.dx,y:E0.y+mv.dy,z:E0.z+mv.dz}}}
 async function splitMember(q){if(!editStage||!canEdit()||!q)return false;const r=arr(rows).find(x=>sameId(x.id,q.id));if(!r)return false;
  const e=endsOf(r),P=Array.isArray(q.point)?{x:num(q.point[0]),y:num(q.point[1]),z:num(q.point[2])}:null;if(!P)return false;
  if(e.d.fitting_type==="trim"||e.d.fitting_type==="panel"){alert("Фасонный элемент и сэндвич-панель режьте инструментом «Срезать по линии».");return false}
  if(!LINEAR(e.kind)){alert("Гнутый элемент, ферму, оболочку и лист так не разрезать.");return false}
  const v={x:e.E.x-e.S.x,y:e.E.y-e.S.y,z:e.E.z-e.S.z},L=Math.hypot(v.x,v.y,v.z);if(!(L>100)){alert("Элемент слишком короткий.");return false}
  const t=((P.x-e.S.x)*v.x+(P.y-e.S.y)*v.y+(P.z-e.S.z)*v.z)/L/L;if(t*L<50||(1-t)*L<50){alert("Место реза ближе 50 мм к концу элемента.");return false}
  const X={x:e.S.x+t*v.x,y:e.S.y+t*v.y,z:e.S.z+t*v.z},g="split"+Date.now(),at0=editStage.ops.length,used=new Set(allRecords().map(x=>String(x.position||x.title||"")));
  const cp=copyOne(r,0,0,0,used);cp.data=endTo(cp.data,{dx:0,dy:0,dz:0},e.kind,e.S,e.E,X,false);Object.assign(cp.data,{status:e.d.status||"planned",split_from:String(r.id)});delete cp.data.copied_from;
  await schemeApi.update(r.id,{record_type:r.record_type||"scheme_column",parent_id:r.parent_id,title:r.title,data:endTo(e.d,e.mv,e.kind,e.S0,e.E0,X,true)});
  const rec=await schemeApi.create(cp);journalAuto(rec.id,"placed",{comment:"Разрезан элемент "+String(e.d.mark||r.title||"")});
  editStage.ops.slice(at0).forEach(o=>{o.g=g});rows=clone(editStage.rows);selectedId=String(rec.id);paintEditState();renderDetails();refreshAfterMemberChange();return true}
 async function joinMembers(ids){if(!editStage||!canEdit())return false;const rs=(ids||[]).map(id=>arr(rows).find(x=>sameId(x.id,id))).filter(Boolean);
  if(rs.length!==2){alert("Выберите два элемента: щелчок по первому, Ctrl+щелчок по второму.");return false}
  const a=endsOf(rs[0]),b=endsOf(rs[1]),key=d=>String(d.mark_id||d.mark||"")+"|"+String(d.profile_name||d.section||"");
  if(a.d.fitting_type||b.d.fitting_type){alert("Соединяются только элементы стали.");return false}
  if(!LINEAR(a.kind)||a.kind!==b.kind){alert("Соединяются два прямых элемента одного вида.");return false}
  if(key(a.d)!==key(b.d)){alert("Соединяются только элементы одной марки и одного сечения.");return false}
  const sub=(p,q)=>({x:p.x-q.x,y:p.y-q.y,z:p.z-q.z}),dot=(p,q)=>p.x*q.x+p.y*q.y+p.z*q.z,len=p=>Math.hypot(p.x,p.y,p.z),u=sub(a.E,a.S),La=len(u);if(!(La>1))return false;const n={x:u.x/La,y:u.y/La,z:u.z/La};
  const off=p=>{const w=sub(p,a.S),k=dot(w,n);return len({x:w.x-k*n.x,y:w.y-k*n.y,z:w.z-k*n.z})};
  const w=sub(b.E,b.S),Lb=len(w);if(!(Lb>1)||Math.abs(dot(w,n))/Lb<.9998||off(b.S)>10||off(b.E)>10){alert("Элементы не на одной прямой.");return false}
  const ta=[0,La],tb=[dot(sub(b.S,a.S),n),dot(sub(b.E,a.S),n)].sort((p,q)=>p-q);if(tb[0]>La+50||tb[1]<-50){alert("Между элементами больше 50 мм — соедините их «Продлить до грани».");return false}
  const lo=Math.min(ta[0],tb[0]),hi=Math.max(ta[1],tb[1]),at=t=>({x:a.S.x+t*n.x,y:a.S.y+t*n.y,z:a.S.z+t*n.z});
  let d=a.d;if(hi>La+.5)d=endTo(d,a.mv,a.kind,a.S0,a.E0,at(hi),true);if(lo<-.5){const e2={...a.S0},e3={...a.E0};if(hi>La+.5){const H=at(hi);e3.x=H.x-a.mv.dx;e3.y=H.y-a.mv.dy;e3.z=H.z-a.mv.dz}d=endTo(d,a.mv,a.kind,e2,e3,at(lo),false)}
  const g="join"+Date.now(),at0=editStage.ops.length;
  await schemeApi.update(rs[0].id,{record_type:rs[0].record_type||"scheme_column",parent_id:rs[0].parent_id,title:rs[0].title,data:d});
  await journalAuto(rs[1].id,"deleted",{comment:"Соединён с "+String(a.d.mark||rs[0].title||"")});await schemeApi.remove(rs[1].id);bumpTrash();
  editStage.ops.slice(at0).forEach(o=>{o.g=g});rows=clone(editStage.rows);selectedId=String(rs[0].id);paintEditState();renderDetails();refreshAfterMemberChange();return true}
 // Общие свойства выбранных (инженер 24.11.2026, инструменты редактора): статус монтажа, профиль, поворот — у всех
 // выбранных сразу; поле с разными значениями показано «разные» и не меняется, пока его не изменить. Одна правка — ↶
 function openProps(){const V=window.irThreeSchemeView;document.getElementById("schemeProps")?.remove();const ids=V?.selection?.()||[];
  const rs=ids.map(id=>arr(rows).find(x=>sameId(x.id,id))).filter(Boolean),same=k=>{const l=[...new Set(rs.map(r=>String(r.data?.[k]??"")))];return l.length===1?l[0]:null};
  const st=same("status"),pr=same("profile_name"),rot=same("rotation_deg"),dlg=document.createElement("dialog");dlg.id="schemeProps";dlg.className="scheme-shift";
  const opt=(v,t)=>`<option value="${v}"${st===v?" selected":""}>${t}</option>`;
  dlg.innerHTML=`<form method="dialog"><header><b>Общие свойства</b><button value="close" aria-label="Закрыть">✕</button></header>${rs.length?`<p>Выбрано элементов: ${rs.length}. Ещё — Ctrl+щелчок по элементу.</p>
   <div class="scheme-shift-row"><label>Статус монтажа <select name="status">${st===null?'<option value="" selected>разные</option>':""}${opt("planned","Не смонтирована")}${opt("partial","Частично")}${opt("mounted","Смонтирована")}</select></label></div>
   <div class="scheme-shift-row"><label>Профиль <input name="profile_name" value="${esc(pr??"")}" placeholder="${pr===null?"разные":""}"></label></div>
   <div class="scheme-shift-row"><label>Поворот, ° <input type="number" step="1" name="rotation_deg" value="${esc(rot??"")}" placeholder="${rot===null?"разные":""}"></label></div>
   <footer><button type="submit" value="go" class="ok">Применить</button></footer>`:`<p>Сначала выберите элементы: щелчок, ещё — Ctrl+щелчок.</p>`}</form>`;
  document.body.appendChild(dlg);dlg.addEventListener("close",async()=>{const f=dlg.querySelector("form"),go=dlg.returnValue==="go"&&f&&rs.length;const ch={};
   if(go){if(f.status.value&&f.status.value!==st)ch.status=f.status.value;const pv=f.profile_name.value.trim();if(pv&&pv!==pr)ch.profile_name=pv;const rv=f.rotation_deg.value;if(rv!==""&&String(num(rv))!==String(rot??""))ch.rotation_deg=num(rv)}
   dlg.remove();restoreKeyboardAfterConfirm();if(!Object.keys(ch).length||!editStage||!canEdit())return;
   const g="props"+Date.now(),at0=editStage.ops.length;for(const r of rs){const d={...clone(r.data||{}),...ch};if(ch.profile_name!==undefined||ch.rotation_deg!==undefined){delete d.engineer_confirmed;d.engineer_edited=true}
    await schemeApi.update(r.id,{record_type:r.record_type||"scheme_column",parent_id:r.parent_id,title:r.title,data:d})}
   editStage.ops.slice(at0).forEach(o=>{o.g=g});rows=clone(editStage.rows);paintEditState();if(selectedId)renderDetails();refreshAfterMemberChange()});
  dlg.showModal()}
 function editTopHtml(){return`<div class="scheme-edit-top" role="toolbar" aria-label="Режим редактирования"><b>✎ Редактирование</b><small id="schemeEditWord">Правок нет</small><button type="button" id="schemeEditUndo" title="Отменить последнюю правку (Ctrl+Z)" disabled>↶ Отменить</button><button type="button" id="schemeEditRedo" title="Повторить (Ctrl+Y)" disabled>↷ Повторить</button><button type="button" id="schemeEditLog" title="Все правки схемы: когда, кто, что — и возврат">🕘 Журнал правок</button>${prelimLive().length?`<button type="button" id="schemeEditPrelim" title="Удалить все несмонтированные предварительные элементы (бледные). Копия сохраняется — вернуть кнопкой «Вернуть».">Удалить все предварительные (${prelimLive().length})</button>`:""}${leftovers().length?`<button type="button" id="schemeEditMissing" title="Удалить остатки прежних расстановок, которых нет в новом анализе. Копия сохраняется.">Убрать «нет в анализе» (${leftovers().length})</button>`:""}<span class="scheme-edit-gap"></span><button type="button" class="ok" id="schemeEditSave" disabled>Сохранить</button><button type="button" id="schemeEditCancel">Выйти без сохранения</button></div>`}
 function editToolsHtml(){return`<nav class="scheme-edit-tools" aria-label="Инструменты">${EDIT_TOOLS.map(t=>t[0]==="-"?"<hr>":`<button type="button" data-edit-tool="${t[0]}" title="${esc(t[1])}" aria-label="${esc(t[1])}">${t[2]}</button>`).join("")}</nav>`}
 const toolBtn=t=>{const box=document.getElementById("schemeDetails");if(!box||!t[3])return null;for(const q of t[3]){const b=box.querySelector(q);if(b&&!b.disabled)return b}return null};
 function paintTools(){const nav=document.querySelector(".scheme-edit-tools");if(!nav)return;const kind=window.irThreeSchemeView?.editMode?.()||"";
  nav.querySelectorAll("[data-edit-tool]").forEach(b=>{const t=EDIT_TOOLS.find(x=>x[0]===b.dataset.editTool);
   const whole=window.irThreeSchemeView?.dragWhole?.()!==false;
   b.disabled=Boolean(t[3])&&!toolBtn(t);b.classList.toggle("on",t[0]==="select"?(!kind||kind==="select"):t[0]==="piece"?kind==="move"&&!whole:t[0]==="move"?kind==="move"&&whole:t[0]===kind)})}
 function editTool(id){const V=window.irThreeSchemeView,t=EDIT_TOOLS.find(x=>x[0]===id);if(!t)return;
  if(id==="select"){try{V?.editStart?.("select")}catch(e){}paintTools();return}
  if(id==="add"){if(V?.startPlacement)V.startPlacement();else openEditor();return}
  if(id==="shift"){openShift();return}if(id==="copy"){openCopy(false);return}if(id==="turn"){openTurn();return}
  if(id==="extend"){try{V?.setPairMode?.("extend")}catch(e){}paintTools();return}
  if(id==="split"){try{V?.setPairMode?.("split")}catch(e){}paintTools();return}
  if(id==="join"){joinMembers(V?.selection?.()||[]);return}if(id==="props"){openProps();return}
  // (several chosen — Ctrl+щелчок — deleted at once, one question; the engineer 26.11.2026 «я удаляю все фасонки которые мне не нравятся»)
  if(id==="delete"){const sel=V?.selection?.()||[];if(sel.length>1&&removeManyNow){removeManyNow(sel);return}}
  toolBtn(t)?.click();setTimeout(paintTools,60)}
 // (↶ — последняя правка: мышью в 3D — шагом 3D, на месте; добавление, удаление, правка в окне — список схемы назад)
 const applyOp=(rs,o)=>o.op==="create"?[{...clone(o.p),id:o.id},...rs]:o.op==="update"?rs.map(r=>sameId(r.id,o.id)?{...r,...clone(o.p),id:r.id}:r):rs.filter(r=>!sameId(r.id,o.id));
 function editReplay(){editStage.rows=editStage.ops.reduce(applyOp,clone(editStage.snap));rows=clone(editStage.rows);
  if(selectedId&&!allRecords().some(x=>sameId(x.id,selectedId)))selectedId="";paintEditState();refreshAfterMemberChange()}
 function editUndo(){if(!editStage)return;const V=window.irThreeSchemeView,info=editInfo3d(),op=editStage.ops.at(-1);
  if(info.undo&&(!op||info.at>=(op.at||0))){V.editUndo();paintEditState();if(selectedId)renderDetails();return}
  if(!op)return;editStage.redo=editStage.redo||[];do{editStage.redo.push(editStage.ops.pop())}while(op.g&&editStage.ops.at(-1)?.g===op.g);editReplay()}
 function editRedo(){if(!editStage)return;const V=window.irThreeSchemeView,info=editInfo3d();
  if(info.redo){V.editRedo();paintEditState();if(selectedId)renderDetails();return}
  if(!editStage.redo?.length)return;const g=editStage.redo.at(-1).g;do{editStage.ops.push(editStage.redo.pop())}while(g&&editStage.redo.at(-1)?.g===g);editReplay()}
 let editKeysOn=false,toolsSeen=null;
 function bindEditLayout(){
  if(!editOn){document.body.classList.remove("scheme-editing");return}
  const tb=document.querySelector(".window-titlebar");let h=0;try{if(tb&&getComputedStyle(tb).display!=="none")h=Math.round(tb.getBoundingClientRect().bottom)}catch(e){}
  document.body.style.setProperty("--scheme-edit-top",h+"px");
  document.getElementById("schemeEditUndo")?.addEventListener("click",editUndo);document.getElementById("schemeEditLog")?.addEventListener("click",openFixLog);document.getElementById("schemeEditPrelim")?.addEventListener("click",()=>direct(clearPreliminary));document.getElementById("schemeEditMissing")?.addEventListener("click",()=>direct(clearMissing));document.getElementById("schemeEditRedo")?.addEventListener("click",editRedo);
  document.querySelectorAll("[data-edit-tool]").forEach(b=>b.addEventListener("click",()=>editTool(b.dataset.editTool)));
  const box=document.getElementById("schemeDetails");if(box&&toolsSeen?.box!==box){toolsSeen?.o?.disconnect();const o=new MutationObserver(()=>paintTools());o.observe(box,{childList:true,subtree:true});toolsSeen={box,o}}
  paintTools();
  if(!editKeysOn){editKeysOn=true;document.addEventListener("keydown",e=>{if(!editOn||e.target?.closest?.("input,textarea,select,[contenteditable]"))return;
   if(e.key==="Escape"&&!document.querySelector("dialog[open]")){editTool("select")}
   else if((e.ctrlKey||e.metaKey)&&!e.shiftKey&&(e.key==="z"||e.key==="я"||e.code==="KeyZ")){e.preventDefault();editUndo()}
   else if((e.ctrlKey||e.metaKey)&&(e.key==="y"||e.code==="KeyY"||e.shiftKey&&e.code==="KeyZ")){e.preventDefault();editRedo()}
   else if((e.ctrlKey||e.metaKey)&&e.code==="KeyC"){const ids=window.irThreeSchemeView?.selection?.()||[];if(ids.length){e.preventDefault();copyBuf=ids.slice()}}
   else if((e.ctrlKey||e.metaKey)&&e.code==="KeyV"&&copyBuf.length){e.preventDefault();openCopy(true)}
   else if(e.key==="Delete"&&!e.ctrlKey&&!e.altKey&&!e.metaKey&&!document.querySelector("dialog[open]")){const sel=window.irThreeSchemeView?.selection?.()||[];if(sel.length||selectedId){e.preventDefault();editTool("delete")}}})}}
 function editEnter(){if(!canWrite()||editOn)return;editOn=true;directNote="";editStage=newStage();draw()}
 async function editLeave(save){
  if(!editOn)return;const V=window.irThreeSchemeView;
  if(save){
   try{await V?.editSave?.()}catch(e){}
   const ops=stageOps(editStage?.ops||[]),map=new Map(),btn=document.getElementById("schemeEditSave");let i=0,removed=false;
   try{for(const o of ops){if(btn)btn.textContent=`Сохраняется… ${++i}/${ops.length}`;
     const id=map.has(String(o.id))?map.get(String(o.id)):o.id;
     if(o.op==="create"){const saved=await realApi.create(mapIds(o.p,map));if(saved?.id!=null)map.set(String(o.id),saved.id)}
     else if(o.op==="update")await realApi.update(id,mapIds(o.p,map));
     else{await realApi.remove(id);removed=true}}
   }catch(error){alert(`Сохранено ${Math.max(0,i-1)} из ${ops.length} правок. Остальные не записались: `+(typeof irErrText==="function"?irErrText(error):String(error?.message||error)))}
   const jr=editStage?.journal||[];
   editStage=null;editOn=false;rows=await realApi.list().catch(()=>rows);if(removed)bumpTrash();
   for(const[e,a,x]of jr)try{journalNow(e!=null&&map.has(String(e))?map.get(String(e)):e,a,x)}catch(err){}
   if(selectedId&&!allRecords().some(x=>sameId(x.id,selectedId)))selectedId=map.has(String(selectedId))?String(map.get(String(selectedId))):"";
   if(ops.length&&document.querySelector("#schemeCanvas .ir-three-root")){draw();try{V?.rebuild?.()}catch(e){}}else draw();
   return}
  const n3=editInfo3d().n,had=(editStage?editStage.ops.length:0)+n3;if(had&&!confirm(`Выйти без сохранения? Правки (${stageOps(editStage?.ops||[]).length+n3}) не запишутся, схема вернётся как была до режима редактирования.`)){restoreKeyboardAfterConfirm();return}
  if(had)restoreKeyboardAfterConfirm();
  // (the 3D lays its pieces back; where the model is not as before the mode, it is built again from the rows given back
  // just below — draw(), not from the edited ones)
  try{V?.editCancel?.({later:true})}catch(e){}
  if(editStage?.ops.length)rows=editStage.snap;editStage=null;editOn=false;
  if(selectedId&&!allRecords().some(x=>sameId(x.id,selectedId)))selectedId="";
  draw()}
 // (clearing, «Вернуть», «Удалённые» go through the main program straight to the base: only without unsaved edits)
 const direct=async fn=>{if(editStage&&stageOps(editStage.ops).length){alert("Сначала нажмите «Сохранить» или «Отмена» в режиме редактирования.");return}
  const keep=!!editStage,was=allRecords().length;editStage=null;try{return await fn()}finally{if(keep&&editOn)editStage=newStage();const gone=was-allRecords().length;if(gone>0){directNote=`Удалено ${gone}, записано`;paintEditState()}}};
 await readLock();await readChron();
 const num=v=>{const n=Number(String(v??"").trim().replace(/\s/g,"").replace(",","."));return Number.isFinite(n)?n:0};
 // (one number format for the page: toLocaleString with options builds a new one at each call — several thousand
 // elements of the list cost a third of a second of the opening)
 const FMT=new Intl.NumberFormat("ru-RU",{maximumFractionDigits:1}),fmt=v=>FMT.format(Number(num(v).toFixed(1)));
 const defaultAxesX=["1","2","3","4","5","6"],defaultAxesY=["А","Б","В","Г","Д","Е","Ж","И","К","Л"],defaultSpanX=45000,defaultSpanY=60000;
 let axesX=[...defaultAxesX],axesY=[...defaultAxesY],targetSpanX=defaultSpanX,targetSpanY=defaultSpanY,gridDirX="ltr",gridDirY="btt";
 // The data of the scheme over the plan (the axes, placed, readiness, the marks list) can be folded and opened again
 // (the engineer, 31.10.2026: «сделай возможность скрыть эти данные и когда надо открывать»); the choice is kept.
 let dataPanelOpen=true;try{dataPanelOpen=localStorage.getItem("ir-scheme-data-open")!=="0"}catch(e){}
 // and the panel on the right (the placed elements, the chosen one): folded to a narrow strip, the 3D wider («также правую сторону»).
 let sidePanelOpen=true;try{sidePanelOpen=localStorage.getItem("ir-scheme-side-open")!=="0"}catch(e){}
 let dlvRows=[],dlvIndex=null,porchMade=[],specsKm=null,frameMode=true,selectedId="",activeWorkId="",activeScheme="all",rows=[],markRows=[],workRows=[],gridXSpans=[],gridYSpans=[],spanX=targetSpanX,spanY=targetSpanY,axisXPos=new Map(),axisYPos=new Map(),labelsVisible=false,dimensionsVisible=false,hiddenGroups=new Set(),hiddenSections=new Set(),confFilter="all",statusFilter="all",levelMin="",levelMax="",layersPanelOpen=false,elementSearch="",pickerScrollTop=0,previewFullscreen=false,previewNativeFullscreen=false,previewOriginalOverflow="";

 // Shared view state: neither the 2D plan nor 3D owns a separate data model.
 // The scheme opens coloured by montage (the engineer, 25.10.2026: «по стандарту первым вывод делай монтаж в схеме»); a
 // colouring chosen after that is kept.
 let schemeColorMode="status",cutHidden=[];
 try{
  const mode=localStorage.getItem("ir-project-3d-colors");
  if(localStorage.getItem("ir-project-3d-colors-v3")==="ready"&&["status","type","mark","confidence"].includes(mode))schemeColorMode=mode;
  const saved=JSON.parse(localStorage.getItem("ir-project-3d-sections."+oid)||"[]");
  if(Array.isArray(saved))cutHidden=saved.filter(x=>typeof x==="string")
 }catch(_error){}
 // (the axes in the list of cuts as on the drawing — 01–02, not «О1–О2»: axName of the card; the engineer 08.12.2026 «у нас правильно написаны оси?»)
 const cutAx=v=>(window.irSchemeElementCard?.axName||String)(v);
 const cutBands=()=>[
  ...axesX.slice(0,-1).map((axis,i)=>({id:"x:"+axis+":"+axesX[i+1],axis:"X",label:cutAx(axis)+"–"+cutAx(axesX[i+1]),index:i})),
  ...axesY.slice(0,-1).map((axis,i)=>({id:"y:"+axis+":"+axesY[i+1],axis:"Y",label:cutAx(axis)+"–"+cutAx(axesY[i+1]),index:i}))
 ];
 const cutFor=(c,axis)=>{
  const bands=cutBands().filter(b=>b.axis===axis);
  if(!bands.length)return null;
  const positions=axis==="X"?axesX.map(a=>num(axisXPos.get(a))):axesY.map(a=>num(axisYPos.get(a)));
  const pos=axis==="X"?(c.geometryType==="column"?num(c.x):c.geometryType==="bent"?(num(c.x)+num(c.mx)+num(c.x2))/3:(num(c.x)+num(c.x2))/2):
   c.geometryType==="column"?num(c.y):c.geometryType==="bent"?(num(c.y)+num(c.my)+num(c.y2))/3:(num(c.y)+num(c.y2))/2;
  return bands.find(b=>pos>=Math.min(positions[b.index],positions[b.index+1])-.1&&pos<=Math.max(positions[b.index],positions[b.index+1])+.1)||
   bands.reduce((a,b)=>Math.abs((positions[b.index]+positions[b.index+1])/2-pos)<Math.abs((positions[a.index]+positions[a.index+1])/2-pos)?b:a,bands[0])
 };
 const planCutVisible=c=>!["X","Y"].some(axis=>{const band=cutFor(c,axis);return band&&cutHidden.includes(band.id)});
 const changeColorMode=next=>{
  if(!["status","type","mark","confidence"].includes(next))return;
  schemeColorMode=next;
  try{localStorage.setItem("ir-project-3d-colors",next);localStorage.setItem("ir-project-3d-colors-v3","ready")}catch(_error){}
  renderScene()
 };
 const backgroundChoices=["standard","white","gray","blue","sand","dark","custom"],
  backgroundStorageKey="ir-project.scheme-background."+oid;
 let schemeBackground="standard",schemeCustomBackground="#e9f2ff";
 const isHexColor=v=>/^#[\da-f]{6}$/i.test(String(v||""));
 try{
  const stored=JSON.parse(window.localStorage?.getItem(backgroundStorageKey)||"null");
  if(stored&&backgroundChoices.includes(stored.mode))schemeBackground=stored.mode;
  if(stored&&isHexColor(stored.color))schemeCustomBackground=stored.color.toLowerCase()
 }catch(e){}
 // (the background light or dark only, one icon — the engineer, 06.11.2026: «убери цвета кроме светлого и темного.
 // Переключение где-нибудь сделай иконкой просто»; a colour chosen before — the light one)
 // The scheme always opens on the light background (the engineer, 06.11.2026: «стандарт светлый фон»); the dark one —
 // by the icon, for this viewing only.
 schemeBackground="standard";
 const backgroundIcon=()=>schemeBackground==="dark"?'<svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="4.5"/><path d="M12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22M4.9 4.9l1.8 1.8M17.3 17.3l1.8 1.8M4.9 19.1l1.8-1.8M17.3 6.7l1.8-1.8"/></svg>':'<svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20.5 14.5A8.5 8.5 0 0 1 9.5 3.5a8.5 8.5 0 1 0 11 11z"/></svg>';
 const currentBackground=()=>schemeBackground;
 const currentCustomBackground=()=>schemeCustomBackground;
 const backgroundIsDark=()=>{
  const selected=currentBackground();
  if(selected==="dark")return true;
  if(selected!=="custom")return false;
  const hex=currentCustomBackground(),r=parseInt(hex.slice(1,3),16),g=parseInt(hex.slice(3,5),16),b=parseInt(hex.slice(5,7),16);
  return(r*299+g*587+b*114)/1000<155
 };
 function applySchemeBackground(selected=currentBackground(),color=currentCustomBackground()){
  if(selected!=="dark")selected="standard";
  schemeBackground=selected;
  if(isHexColor(color))schemeCustomBackground=color.toLowerCase();
  const stage=document.getElementById("schemePreviewStage");
  if(stage){
   stage.dataset.schemeBackground=currentBackground();
   stage.dataset.schemeContrast=backgroundIsDark()?"dark":"light";
   stage.style.setProperty("--scheme-custom-background",currentCustomBackground())
  }
  const toggle=document.getElementById("schemeBackgroundToggle");
  if(toggle){const dark=backgroundIsDark();toggle.innerHTML=backgroundIcon();toggle.title=dark?"Светлый фон":"Тёмный фон";toggle.setAttribute("aria-label",toggle.title);toggle.setAttribute("aria-pressed",String(dark))}
  try{window.localStorage?.setItem(backgroundStorageKey,JSON.stringify({mode:currentBackground(),color:currentCustomBackground()}))}catch(e){}
  renderScene()
 }
 // (the trims the engineer deleted — the 3D does not put a trim back along one of them by its rules, 26.11.2026)
 const goneTrimsAsk=Promise.resolve(irProject.ai?.invoke?.("ai-montage:removed-trims",{objectId:oid})).then(r=>Array.isArray(r?.list)?r.list:[]).catch(()=>[]);
 [rows,markRows,workRows,dlvRows]=await Promise.all([schemeApi.list().catch(()=>[]),root.section("marks").list().catch(()=>[]),root.section("work-types").list().catch(()=>[]),root.section("deliveries").list().catch(()=>[])]);dlvIndex=null;
 removedTrimsList=await goneTrimsAsk;
 if(location.hash!==requestedRoute){loading.cancel();return}
 // The profiled sheet of a porch and the abutment over it — elements of their own (the engineer 20.11.2026: «профлист и
 // нащельник над ним отдельными элементами», «очерёдность … нащельник над профлистом сверху»): one record each per porch
 // of the scheme, made once by one who may edit; a part deleted by the engineer is not made again — the list of the made
 // in object-meta «scheme_porch_parts» (the 3D does not draw a made part that is gone).
 try{
  const PORCH_SRC=["work_type_id","source_sheet","source_file","source_page","source_section","source_document_id"];
  const PORCH=/Крыльцо\s+(Кр\d+[^—]*?)\s*—\s*(прогон|балка конька)/i,by=new Map(),have=new Set();
  for(const r of arr(rows)){const d=r.data||{};if(String(d.fitting_type||"")==="porch_part"&&d.layout)have.add(String(d.layout.porch)+"|"+String(d.layout.part));
   const m=PORCH.exec(String(d.mark_name||r.title||""));if(m&&d.geometry_type!=="column"&&d.absolute_x2_mm!==undefined){if(!by.has(m[1]))by.set(m[1],[]);by.get(m[1]).push(d)}}
  // (a part made before — in the work type and on the sheet of its porch, КМ3 л.32–43, not «вручную»: the engineer 20.11.2026
  // «почему профлист в ручной? он где то в км должен быть»)
  for(const r of arr(rows)){const d=r.data||{};if(String(d.fitting_type||"")!=="porch_part"||!d.layout)continue;const src=(by.get(String(d.layout.porch))||[])[0];if(!src)continue;
   const fix={};for(const f of PORCH_SRC)if(src[f]!==undefined&&d[f]===undefined)fix[f]=src[f];if(d.engineer_added)fix.engineer_added=false;if(!Object.keys(fix).length)continue;
   r.data={...d,...fix};if(!headless&&canWrite())realApi.update(r.id,{record_type:r.record_type||"scheme_column",parent_id:r.parent_id,title:r.title,data:r.data}).catch(()=>{})}
  const metaRow=arr(await metaApi.list()).find(r=>r.record_type==="scheme_porch_parts"),made=new Set(arr(metaRow?.data?.keys).map(String));
  const add=[];if(!headless&&canWrite())for(const[k,ls]of by)if(ls.length>=2)for(const part of["sheet","abut"]){const kk=k+"|"+part;if(!have.has(kk)&&!made.has(kk))add.push([k,part,ls[0]])}
  if(add.length){const used=new Set(arr(rows).map(r=>String(r.title||r.data?.position||"")));let n=0;
   for(const[k,part,src]of add){let title;do{title="PRC-"+String(++n).padStart(4,"0")}while(used.has(title));used.add(title);
    const keep=["axis_x","axis_y","offset_x_mm","offset_y_mm","absolute_x_mm","absolute_y_mm","absolute_x2_mm","absolute_y2_mm","end_axis_x","end_axis_y","end_offset_x_mm","end_offset_y_mm","z0_mm","z1_mm","end_z_mm","work_type_id",...PORCH_SRC];
    const data={entity_type:"column",position:title,geometry_type:"beam",fitting_type:"porch_part",layout:{porch:k,part},status:"planned",scheme_view_id:"all",
     mark:(part==="sheet"?"Профлист ":"Нащельник ")+k,mark_name:"Крыльцо "+k+" — "+(part==="sheet"?"профлист":"нащельник над профлистом"),type_name:part==="sheet"?"Профлист крыльца":"Нащельник над профлистом"};
    for(const f of keep)if(src[f]!==undefined)data[f]=src[f];
    await schemeApi.create({record_type:"scheme_column",title,data});made.add(k+"|"+part)}
   const md={entity_type:"scheme_porch_parts",keys:[...made]};
   if(metaRow)await metaApi.update(metaRow.id,{record_type:"scheme_porch_parts",title:"Части крылец",data:md});else await metaApi.create({record_type:"scheme_porch_parts",title:"Части крылец",data:md});
   rows=await schemeApi.list().catch(()=>rows)}
  porchMade=[...made];
 }catch(error){console.warn("porch parts",error)}
 loading.progress(.08,"Элементы прочитаны: "+rows.length);
 const equalSpans=(total,count)=>{count=Math.max(1,count);const base=Math.floor(total/count),rem=Math.round(total-base*count);return Array.from({length:count},(_,i)=>base+(i<rem?1:0))};
 const validAxes=v=>Array.isArray(v)&&v.length>=2&&v.every(x=>String(x||"").trim());
 const validSpans=(v,count,total)=>Array.isArray(v)&&v.length===count&&v.every(x=>num(x)>0)&&Math.abs(v.reduce((s,x)=>s+num(x),0)-total)<.11;
 // Grid and view records are unchanged during a single render. Recomputing
 // them for every steel member made legacy placements O(members * DB rows).
 let gridRowsSnapshot=null,gridRowSnapshot=null;
 let viewRowsSnapshot=null,viewWorkSnapshot=null,viewRowsSnapshotValue=[];
 const emptyGrid=Object.freeze({});
 const gridRecord=()=>{
  if(gridRowsSnapshot!==rows){
   gridRowsSnapshot=rows;
   gridRowSnapshot=arr(rows).find(r=>r.record_type==="scheme_grid"||r.data?.entity_type==="grid")||null
  }
  return gridRowSnapshot
 };
 const customViews=()=>{
  if(viewRowsSnapshot!==rows||viewWorkSnapshot!==activeWorkId){
   viewRowsSnapshot=rows;viewWorkSnapshot=activeWorkId;
   viewRowsSnapshotValue=arr(rows).filter(r=>(r.record_type==="scheme_view"||r.data?.entity_type==="scheme_view")&&String(r.data?.work_type_id||"")===activeWorkId)
  }
  return viewRowsSnapshotValue
 };
 let activeViewSnapshotRows=null,activeViewSnapshotWork=null,activeViewSnapshotKey=null,activeViewSnapshot=null;
 const activeView=()=>{
  if(frameMode)return null;
  if(activeViewSnapshotRows!==rows||activeViewSnapshotWork!==activeWorkId||activeViewSnapshotKey!==activeScheme){
   activeViewSnapshotRows=rows;activeViewSnapshotWork=activeWorkId;activeViewSnapshotKey=activeScheme;
   activeViewSnapshot=customViews().find(r=>"view:"+r.id===activeScheme)||null
  }
  return activeViewSnapshot
 };
 const baseGrid=()=>gridRecord()?.data||emptyGrid;
 const activeGrid=()=>activeView()?.data?.grid||baseGrid();
 const groupKeys=v=>arr(v?.data?.mark_groups).map(String);
 const availableGroups=()=>{const map=new Map();for(const m of workMarks()){const g=markGroup(m),x=map.get(g.key)||{...g,count:0};x.count++;map.set(g.key,x)}return [...map.values()].sort((a,b)=>a.label.localeCompare(b.label,"ru"))};
 const gridCoords=(g,key)=>{const x=key==="x",axes=validAxes(g[x?"axes_x":"axes_y"])?g[x?"axes_x":"axes_y"]:(x?defaultAxesX:defaultAxesY),total=num(g[x?"span_x_mm":"span_y_mm"])||(x?defaultSpanX:defaultSpanY),spans=validSpans(g[x?"x_spans_mm":"y_spans_mm"],axes.length-1,total)?g[x?"x_spans_mm":"y_spans_mm"]:equalSpans(total,axes.length-1);return cumulative(axes,spans)};
 let baseCoordGrid=null,baseCoordX=null,baseCoordY=null;
 const worldPosition=c=>{
  if(c.absolute_x_mm!==undefined&&c.absolute_y_mm!==undefined&&Number.isFinite(Number(c.absolute_x_mm))&&Number.isFinite(Number(c.absolute_y_mm)))
   return{x:Number(c.absolute_x_mm),y:Number(c.absolute_y_mm)};
  const grid=baseGrid();
  if(baseCoordGrid!==grid){baseCoordGrid=grid;baseCoordX=gridCoords(grid,"x");baseCoordY=gridCoords(grid,"y")}
  return{x:num(baseCoordX.get(String(c.axis_x)))+num(c.offset_x_mm),y:num(baseCoordY.get(String(c.axis_y)))+num(c.offset_y_mm)}
 };
 const cumulative=(axes,spans)=>{let at=0;return new Map(axes.map((axis,i)=>{const here=at;if(i<spans.length)at+=num(spans[i]);return[axis,here]}))};
 const refreshGridModel=()=>{const g=activeGrid();axesX=validAxes(g.axes_x)?g.axes_x.map(x=>String(x).trim()):[...defaultAxesX];axesY=validAxes(g.axes_y)?g.axes_y.map(x=>String(x).trim()):[...defaultAxesY];gridDirX=g.x_direction==="rtl"?"rtl":"ltr";gridDirY=g.y_direction==="ttb"?"ttb":"btt";targetSpanX=num(g.span_x_mm)>0?num(g.span_x_mm):defaultSpanX;targetSpanY=num(g.span_y_mm)>0?num(g.span_y_mm):defaultSpanY;const gx=validSpans(g.x_spans_mm,axesX.length-1,targetSpanX)?g.x_spans_mm.map(num):equalSpans(targetSpanX,axesX.length-1),gy=validSpans(g.y_spans_mm,axesY.length-1,targetSpanY)?g.y_spans_mm.map(num):equalSpans(targetSpanY,axesY.length-1);gridXSpans=gx;gridYSpans=gy;spanX=gx.reduce((s,x)=>s+x,0);spanY=gy.reduce((s,x)=>s+x,0);axisXPos=cumulative(axesX,gx);axisYPos=cumulative(axesY,gy)};
 const workById=new Map(arr(workRows).map(r=>[String(r.id),r.data||{}]));
 const marks=arr(markRows).map(r=>({id:String(r.id),title:r.title||"",...(r.data||{})}));
 const norm=s=>String(s||"").trim().toLowerCase().replace(/ё/g,"е");
 const enabledWorks=()=>arr(workRows).filter(r=>r.data?.scheme_enabled===true).map(r=>({id:String(r.id),name:r.data?.work_type||r.title||"Без названия",code:r.data?.project_code||"",data:r.data||{}}));
 const schemeGroupOf=(name,mark="")=>{const st=window.irStructureTypes?.typeByName?.(name);if(st){const g=window.irStructureTypes.group(st.group);return{key:g.key,label:g.label}}const s=norm(name);if(s.includes("резервуар")||s.includes("стенк"))return{key:"tanks",label:"Резервуар"};if(s.includes("патруб")||s.includes("люк"))return{key:"nozzles",label:"Патрубки, люки"};if(s.includes("крыш"))return{key:"roof",label:"Крыша"};if(s.includes("фахвер"))return{key:"fahwerk",label:"Фахверк"};if(s.includes("колон"))return{key:"columns",label:"Колонны"};if(s.includes("связ"))return{key:"ties",label:"Связи"};if(s.includes("прогон"))return{key:"purlins",label:"Прогоны"};if(s.includes("распорк"))return{key:"spacers",label:"Распорки"};if(s.includes("балк"))return{key:"beams",label:"Балки"};if(s.includes("ферм"))return{key:"trusses",label:"Фермы"};if(s.includes("ригел"))return{key:"girders",label:"Ригели"};if(s.includes("огражд"))return{key:"guards",label:"Ограждения"};if(s.includes("лестн"))return{key:"stairs",label:"Лестницы"};if(s.includes("площад"))return{key:"platforms",label:"Площадки"};if(s.includes("стойк"))return{key:"posts",label:"Стойки"};const raw=String(name||mark||"Прочие марки").trim()||"Прочие марки",key="name:"+norm(raw).replace(/[^a-zа-я0-9]+/gi,"-").replace(/^-|-$/g,"");return{key,label:raw}};
 const markGroupCache=new WeakMap();
 // A mark and its elements are of one kind (the engineer, 28.10.2026: «1 марок - 535 элемента, это как понять?» —
 // «Стойки: 12 марок, 0 элементов», «Фахверк: 0 марок, 563 элемента»): the kind of the mark by its name in the register;
 // a mark the register names no kind of (no name, a word that is no kind) — the kind most of its elements were placed
 // with by the analysis.
 let placedKinds=null,placedKindsOf=null;
 const placedKind=id=>{
  const list=allRecords();
  if(placedKindsOf!==list){placedKindsOf=list;placedKinds=new Map();const count=new Map();
   for(const r of list){const g=String(r.scheme_group||"");if(!g||g==="all"||!r.mark_id)continue;const k=String(r.mark_id),c=count.get(k)||new Map();c.set(g,(c.get(g)||{n:0,label:r.scheme_group_label}));c.get(g).n++;count.set(k,c)}
   for(const [k,c] of count){const [key,best]=[...c].sort((a,b)=>b[1].n-a[1].n)[0];placedKinds.set(k,{key,label:frameLabels[key]||String(best.label||key)})}}
  return placedKinds.get(String(id))||null
 };
 const markGroup=m=>{
  let group=m&&typeof m==="object"&&markGroupCache.has(m)?markGroupCache.get(m):null;
  if(!group){group=schemeGroupOf([m?.name,m?.work_type,workById.get(String(m?.work_type_id||""))?.work_type].filter(Boolean).join(" "),m?.mark||m?.title);
   if(m&&typeof m==="object")markGroupCache.set(m,group)}
  return!frameKeys.has(group.key)&&m?.id!=null&&placedKind(m.id)||group
 };
  const frameCategories=window.irStructureTypes?window.irStructureTypes.GROUPS.map(g=>g.key):["columns","fahwerk","girders","purlins","spacers","ties","beams","trusses","posts","tanks","bottom","roof","nozzles","stairs","platforms","guards"];
  const frameKeys=new Set(frameCategories);
  const frameLabels=window.irStructureTypes?Object.fromEntries(window.irStructureTypes.GROUPS.map(g=>[g.key,g.label])):{columns:"Колонны",fahwerk:"Фахверки",girders:"Ригели",purlins:"Прогоны",spacers:"Распорки",ties:"Связи",beams:"Балки",posts:"Стойки",tanks:"Резервуар",bottom:"Днище",roof:"Крыша",nozzles:"Патрубки, люки",stairs:"Лестницы",platforms:"Площадки",guards:"Ограждения"};
 const markLabel=m=>{const w=workById.get(String(m.work_type_id||""))||{},name=m.name||"",wt=w.work_type||m.work_type||"";return [m.mark||m.title||"Без марки",name||wt].filter(Boolean).join(" · ")};

 const markById=new Map(marks.map(m=>[m.id,m]));
 // Preserve the original unique-match rules for old records without IDs,
 // but use indexed lookups instead of filtering every mark per member.
 const marksByName=new Map(),marksByWorkName=new Map();
 const markLookupKey=(workId,label)=>String(workId)+"\u001f"+norm(label);
 const appendMarkLookup=(index,key,value)=>{
  let values=index.get(key);if(!values){values=[];index.set(key,values)}values.push(value)
 };
 function rebuildMarkLookup(){
  marksByName.clear();marksByWorkName.clear();
  for(const mark of marks){
   const label=norm(mark.mark||mark.title);
   appendMarkLookup(marksByName,label,mark);
   appendMarkLookup(marksByWorkName,markLookupKey(mark.work_type_id||"",label),mark)
  }
 }
 rebuildMarkLookup();
 let updatingMarkProgress=false,syncNotice=null;
 async function refreshSchemeMarkProgress(){
  if(updatingMarkProgress)return;updatingMarkProgress=true;syncNotice=null;
  const button=document.getElementById("schemeRefreshMarkProgress"),message=document.getElementById("schemeMarkSyncNotice");
  if(button){button.disabled=true;button.textContent="Обновляем…"}
  if(message){message.hidden=false;message.className="scheme-mark-sync-result pending";message.textContent="Сверяем ежедневные отчёты и обновляем ведомость марок…"}
  const snapshot=m=>({id:String(m.id),mark:String(m.mark||m.title||""),workId:String(m.work_type_id||""),qty:Math.max(0,num(m.qty??m.count)),mounted:Math.max(0,num(m.mounted??m.done))});
  const before=new Map(activeMarks().map(m=>{const v=snapshot(m);return[v.id,v]}));
  try{
   if(typeof window.irSyncMountedFromReports!=="function")throw Error("Модуль сверки отчётов не подключён. Перезапустите приложение после обновления.");
   const audit=await window.irSyncMountedFromReports(oid);mountDays=null;
   const fresh=await root.section("marks").list();
   const updated=arr(fresh).map(x=>({id:String(x.id),title:x.title||"",...(x.data||{})}));
   markRows=fresh;marks.splice(0,marks.length,...updated);
   markById.clear();marks.forEach(x=>markById.set(x.id,x));
   rebuildMarkLookup();
   cachedPlacementRows=null; // refreshed mark links invalidate the quota index
   const after=activeMarks().map(snapshot),seen=new Set(),changed=[];
   for(const v of after){
    seen.add(v.id);const old=before.get(v.id);
    if(!old||old.qty!==v.qty||old.mounted!==v.mounted)changed.push(v.mark||v.id)
   }
   for(const old of before.values())if(!seen.has(old.id))changed.push(old.mark||old.id);
   const summary=statusCounts(),names=[...new Set(changed)].slice(0,5);
   const details=changed.length?"Изменено марок: "+changed.length+(names.length?" ("+names.join(", ")+(changed.length>names.length?", …":"")+")":"")+".":"Изменений нет.";
   const verified="Сверено отчётов: "+audit.reportsChecked+", строк с привязкой к маркам: "+audit.linkedLines+". В ведомости объекта обновлено позиций: "+audit.updated+". ";
   const warnings=(audit.unrecognizedIds?.length?" В отчётах найдены отсутствующие в ведомости ID марок: "+audit.unrecognizedIds.length+".":"")+(audit.withoutMarkId?" Строк с названием марки, но без ID: "+audit.withoutMarkId+".":"");
   syncNotice={ok:true,text:"✓ Проверено в "+new Date().toLocaleTimeString("ru-RU",{hour:"2-digit",minute:"2-digit",second:"2-digit"})+". "+verified+details+" Смонтировано "+fmt(summary.mounted)+" из "+fmt(summary.total)+" шт., осталось "+fmt(summary.left)+" шт."+warnings};
  }catch(e){
   syncNotice={ok:false,text:"Не удалось обновить ведомость: "+(typeof irErrText==="function"?irErrText(e):String(e?.message||e))}
  }finally{
   updatingMarkProgress=false;draw();
   const ready=document.getElementById("schemeRefreshMarkProgress");if(ready){ready.disabled=false;ready.textContent="↻ Обновить по ведомости"}
  }
 }
 const markProgress=m=>{
  if(!m)return null;
  const total=Math.max(0,num(m.qty??m.count)),mounted=Math.min(total,Math.max(0,num(m.mounted??m.done)));
  return{total,mounted,left:Math.max(0,total-mounted),state:total<=0?"unknown":mounted>=total-1e-9?"mounted":mounted>0?"partial":"planned"}
 };
 // The days of mounting of each mark by the daily reports (their sum is the register's «смонтировано», report-mounted-sync):
 // the day its count was reached and the last day of work on it — the card shows «смонтирован 24.09.2026» (the engineer,
 // 27.10.2026, after the report of 21.10).
 let mountDays=null,mountDaysLoading=null;
 function loadMountDays(){
  if(mountDays)return Promise.resolve(mountDays);
  if(!mountDaysLoading)mountDaysLoading=root.section("reports").list().then(list=>{
   const by=new Map();
   for(const report of arr(list)){
    const d=report?.data||report||{},day=String(d.date||d.report_date||"").slice(0,10),works=Array.isArray(d.items)?d.items:Array.isArray(d.works)?d.works:[];
    if(!/^\d{4}-\d{2}-\d{2}$/.test(day))continue;
    for(const w of works){
     if(w?.accounting_type==="service"||w?.is_service===true)continue;
     const id=String(w?.mark_id??w?.markId??"").trim(),q=Math.max(0,num(w?.qty??w?.count??w?.quantity));if(!id||!q)continue;
     if(!by.has(id))by.set(id,[]);by.get(id).push([day,q])
    }
   }
   by.forEach(l=>l.sort((a,b)=>a[0]<b[0]?-1:a[0]>b[0]?1:0));return mountDays=by
  }).catch(()=>mountDays=new Map()).finally(()=>{mountDaysLoading=null});
  return mountDaysLoading
 }
 // «Хроника монтажа» (the engineer 20.12.2026 «показывается с нуля как монтаж идет», «а нашу 3д схему нельзя?»): the day
 // each member of the scheme was mounted, by the daily reports — of the N pieces of its mark the j-th of the M members on
 // the scheme (by id) is mounted on the first day the reports reach ceil((j+1)·N/M) pieces; not reached — no day.
 const chronicleDays=()=>{
  const out={};if(!mountDays)return out;const by=new Map();
  for(const r of allRecords()){const m=linkedMark(r);if(!m)continue;const k=String(m.id);if(!by.has(k))by.set(k,{m,list:[]});by.get(k).list.push(r)}
  by.forEach(({m,list})=>{
   const l=mountDays.get(String(m.id)),total=Math.max(0,num(m.qty??m.count));if(!l?.length||!total)return;
   list.sort((a,b)=>Number(a.id)-Number(b.id)||String(a.id).localeCompare(String(b.id)));const M=list.length;
   let i=0,sum=0;for(const [day,q] of l){sum+=q;while(i<M&&sum>=Math.ceil((i+1)*total/M)-1e-9){out[String(list[i].id)]=day;i++}}
  });
  return out
 };
 const ruDay=d=>{const m=/^(\d{4})-(\d{2})-(\d{2})$/.exec(String(d||""));return m?m[3]+"."+m[2]+"."+m[1]:""};
 const mountDay=(m,progress)=>{
  const l=m&&mountDays?.get(String(m.id));if(!l?.length||!progress?.total)return{date:"",more:""};
  let sum=0,done="";for(const [day,q] of l){sum+=q;if(!done&&sum>=progress.total-1e-9)done=day}
  return progress.state==="mounted"?{date:ruDay(done),more:""}:progress.state==="partial"?{date:"",more:fmt(progress.mounted)+" из "+fmt(progress.total)+" шт., последний монтаж "+ruDay(l[l.length-1][0])}:{date:"",more:""}
 };
 const linkedMark=r=>{
  const byId=markById.get(String(r.mark_id||"")),workId=recordWorkId(r);
  if(byId&&String(byId.work_type_id||"")===workId)return byId;
  const candidates=marksByWorkName.get(markLookupKey(workId,r.mark))||[];
  return candidates.length===1?candidates[0]:null
 };
 const effectiveStatus=r=>{
  const progress=markProgress(linkedMark(r));
  return progress&&progress.state!=="unknown"?progress.state:String(r.status||"planned")
 };
 // What came by the waybills (the engineer 08.12.2026 «выведи на схеме что по накладным пришло, чтобы понятно было»,
 // «цветом каким-нибудь»): the pieces of a mark in the waybills of the object — its own mark or the mark of the same name
 // under the delivery work type of the same code (КМ1 montage and КМ1 delivery are two rows of the register) — against the
 // pieces of that mark. The 3D paints a member not mounted whose mark came whole «Завезено», in part «Завезено частично».

 function deliveryIndex(){
  if(dlvIndex)return dlvIndex;
  const by=new Map(),items=r=>{const d=r?.data||r||{};for(const k of ["items","marks","positions","rows"])if(Array.isArray(d[k]))return d[k];return[]};
  for(const r of arr(dlvRows)){const d=r?.data||r||{},no=String(d.number||d.delivery_number||r.id||""),day=ruDay(String(d.date||d.delivery_date||"").slice(0,10));
   for(const x of items(r)){if(x?.accounting_type==="service"||x?.is_service===true)continue;const id=String(x?.mark_id||"").trim(),q=Math.max(0,num(x?.qty??x?.count??x?.quantity));if(!id||!q)continue;
    if(!by.has(id))by.set(id,{qty:0,docs:[]});const e=by.get(id);e.qty+=q;e.docs.push({no,day,q})}}
  return dlvIndex=by
 }
 const codeOfWork=id=>String(workById.get(String(id||""))?.project_code||"").trim().toLowerCase();
 function deliveryOf(c){
  const idx=deliveryIndex();if(!idx.size)return null;
  const lm=linkedMark(c),own=lm&&idx.get(String(lm.id));
  let m=own?lm:null;
  if(!m){const code=codeOfWork(recordWorkId(c)),named=(marksByName.get(norm(c?.mark))||[]).filter(x=>idx.has(String(x.id)));
   const same=code?named.filter(x=>codeOfWork(x.work_type_id)===code):[];m=same.length===1?same[0]:named.length===1?named[0]:null}
  if(!m)return null;
  const e=idx.get(String(m.id)),total=Math.max(0,num(m.qty??m.count)),got=total>0?Math.min(total,e.qty):e.qty;
  return{state:total>0&&got>=total-1e-9?"full":"part",qty:got,total,docs:e.docs.slice(-3).map(d=>"№"+d.no+(d.day?" от "+d.day:"")).join(", ")+(e.docs.length>3?" и ещё "+(e.docs.length-3):"")}
 }
 // Марки элемента для живой окраски выгруженной схемы по ссылке (инженер 20.12.2026 «вот отчет … в нем одна схема», без
 // программы): mid — марка ведомости и ms — сумма её штук по ежедневным отчётам на время выгрузки (страница прибавляет к
 // смонтированному разницу свежей суммы с сервера), dl — марки накладных [id, штук по ведомости]: своя, затем той же
 // марки других видов работ того же шифра — как deliveryOf.
 const liveKeys=(c,lm,pr)=>{
  const o={};if(lm&&pr&&pr.total>0){o.mid=String(lm.id);o.mw=String(lm.work_type_id||"");o.ms=(mountDays?.get(String(lm.id))||[]).reduce((s,x)=>s+x[1],0)}
  const code=codeOfWork(recordWorkId(c)),named=(marksByName.get(norm(c?.mark))||[]).filter(x=>!lm||String(x.id)!==String(lm.id)),same=code?named.filter(x=>codeOfWork(x.work_type_id)===code):[];
  const dl=[...(lm?[lm]:[]),...(same.length?same:named)].slice(0,6).map(x=>[String(x.id),Math.max(0,num(x.qty??x.count))]);if(dl.length)o.dl=dl;
  return o
 };
 const dlvFields=c=>{const d=deliveryOf(c);return d?{dlv:d.state,delivery_more:"Завезено "+fmt(d.qty)+(d.total?" из "+fmt(d.total):"")+" шт. · накл. "+d.docs}:{}};
 // (the engineer 12–13.12.2026 «почему 49021 марка? если кмд включен?»: «По ведомости марок» of «Весь каркас» summed every
 // mark of the object, of the work types not on the scheme too — only the work types shown on the scheme count)
 const schemeOnly=list=>{if(!frameMode)return list;const live=new Set(enabledWorks().map(w=>w.id));return list.filter(m=>live.has(String(m.work_type_id||"")))};
 const statusCounts=()=>{
  const m=schemeOnly(activeMarks()),placed=records(),total=m.reduce((acc,x)=>acc+(markProgress(x)?.total||0),0),mounted=m.reduce((acc,x)=>acc+(markProgress(x)?.mounted||0),0),partial=placed.filter(x=>effectiveStatus(x)==="partial").length,done=placed.filter(x=>effectiveStatus(x)==="mounted").length;
  return{total,mounted,left:Math.max(0,total-mounted),pct:total?Math.round(mounted/total*100):0,placed:placed.length,placedMounted:done,placedPartial:partial}
 };
 // Cache the placed records once per database snapshot. The editor previously
 // rescanned the complete scheme for every mark and every filter refresh.
 let cachedSchemeRows=null,cachedSchemeElements=[],indexedSchemeElements=new Map();
 let cachedPlacementRows=null,cachedPlacementCounts=new Map();
 const allRecords=()=>{
  if(cachedSchemeRows!==rows){
   cachedSchemeRows=rows;
   cachedSchemeElements=arr(rows).filter(r=>r.record_type==="scheme_column"||r.data?.entity_type==="column")
    .map(r=>({id:String(r.id),title:r.title||"",...(r.data||{})}));
   indexedSchemeElements=new Map(cachedSchemeElements.map(r=>[String(r.id),r]));
   cachedPlacementRows=null;
  }
  return cachedSchemeElements;
 };
 const storedSchemeElement=id=>{allRecords();return indexedSchemeElements.get(String(id))||null};
 // Merge the normalized saved row from SQLite: a second full list() is not
 // necessary for a single create/update and would block a large 3D view.
 function rememberSavedSchemeRecord(saved){
  if(saved?.id==null)return false;
  const id=String(saved.id),at=arr(rows).findIndex(r=>String(r.id)===id);
  rows=at>=0?rows.map((r,i)=>i===at?saved:r):[saved,...rows];
  return true
 }
 const recordWorkId=r=>{
  const direct=String(r?.work_type_id||"");if(direct)return direct;
  const byId=markById.get(String(r?.mark_id||""));
  if(byId?.work_type_id)return String(byId.work_type_id);
  const matches=marksByName.get(norm(r?.mark))||[];
  return matches.length===1?String(matches[0].work_type_id||""):""
 };
 const workMarks=()=>frameMode?marks.filter(m=>frameKeys.has(markGroup(m).key)):activeWorkId?marks.filter(m=>String(m.work_type_id||"")===activeWorkId):[];
 const workRecords=()=>frameMode?allRecords().filter(r=>frameKeys.has(recordMarkGroup(r).key)):activeWorkId?allRecords().filter(r=>recordWorkId(r)===activeWorkId):[];
 const recordGroup=r=>r?.scheme_group&&String(r.scheme_group)!=="all"?{key:String(r.scheme_group),label:String(r.scheme_group_label||schemeGroupOf(r.mark_name,r.mark).label)}:schemeGroupOf(r?.mark_name,r?.mark);
 const recordMarkGroup=r=>{const m=markById.get(String(r.mark_id||""));return m?markGroup(m):recordGroup(r)};
 // What the analysis found the element to be draws it in 3D (`role`: a wall girder of the framing on its brackets, a
 // brace with its gussets) — the kind of its mark only counts and colours it: «Стеновой ригель» counted with the girders
 // lost its brackets and hung in the air (the engineer, 28.10.2026: «на чем держится? в воздухе будто висит»).
 const recordRole=r=>r.import_batch&&r.scheme_group&&String(r.scheme_group)!=="all"?String(r.scheme_group):recordMarkGroup(r).key;
 const inView=(r,v)=>{const assigned=String(r.scheme_view_id||"");return assigned?assigned!=="all"&&assigned===String(v.id):groupKeys(v).includes(recordMarkGroup(r).key)};
 const schemeGroups=()=>{const scoped=workMarks(),placed=workRecords();if(frameMode)return[{key:"all",label:"Весь каркас",marks:scoped.length,placed:placed.length},...frameCategories.map(key=>({key,label:frameLabels[key],marks:scoped.filter(m=>markGroup(m).key===key).length,placed:placed.filter(r=>recordMarkGroup(r).key===key).length})).filter(g=>g.marks>0||g.placed>0||g.key===activeScheme)];return[{key:"all",label:"Общая схема",marks:scoped.length,placed:placed.length},...customViews().map(v=>({key:"view:"+v.id,label:v.data?.name||v.title||"Новая сетка",marks:scoped.filter(m=>groupKeys(v).includes(markGroup(m).key)).length,placed:placed.filter(r=>inView(r,v)).length}))]};
 const records=()=>{const v=activeView();return activeScheme==="all"?workRecords():frameMode?workRecords().filter(r=>recordMarkGroup(r).key===activeScheme):v?workRecords().filter(r=>inView(r,v)):[]};
 const activeGroup=()=>schemeGroups().find(g=>g.key===activeScheme)||schemeGroups()[0];
 // (adding in «Все виды работ вместе»: the marks of every work type of the object, the work type chosen first in the
 // window of adding — the engineer 20.11.2026 «где кнопка добавить элемент»; with one work type chosen — its own marks)
 const addMarks=()=>{if(!frameMode)return activeMarks();const live=new Set(enabledWorks().map(w=>w.id));return marks.filter(m=>live.has(String(m.work_type_id||""))||isTrimMark(m))};
 const activeMarks=()=>{const scoped=workMarks(),v=activeView();return activeScheme==="all"?scoped:frameMode?scoped.filter(m=>markGroup(m).key===activeScheme):v?scoped.filter(m=>groupKeys(v).includes(markGroup(m).key)):[]};
 if(!activeWorkId)activeWorkId=enabledWorks()[0]?.id||String(workRows[0]?.id||"");
 refreshGridModel();
 // (a mark of a trim — «Нщ», «Нащельник…», «Планка…» — or of a sandwich panel of АР: a trim, not a «балка», in the add form
 // and in the panel of the 3D; every kind of them in the list, the placed too — the engineer 20.11.2026 «почему пишет
 // балка?», «а где остальные фасонки?»)
 const TRIM_WORDS=/^\s*Нщ(?![а-яё])|нащельник|(?:торцев|конько|карниз|ветров)\S*\s+планк|планк\S*\s+(?:примыкан|конька|карниза)|накрывк|откос|отлив|примыкан|фасонн\S*\s+элемент|угловой\s+элемент/iu;
 let trimMarksOf=null,trimMarksSet=null;
 const trimMarkIds=()=>{const all=allRecords();if(trimMarksOf!==all){trimMarksOf=all;trimMarksSet=new Set();for(const r of all)if(trimLay(r)){const id=String(r.mark_id||""),mk=String(r.mark||"").trim();if(id)trimMarksSet.add("id:"+id);if(mk)trimMarksSet.add("m:"+mk)}}return trimMarksSet};
 const isTrimMark=m=>{if(!m)return false;if(TRIM_WORDS.test(String(m.mark||m.title||""))||TRIM_WORDS.test(String(m.name||"")))return true;const t=trimMarkIds();return t.has("id:"+String(m.id))||t.has("m:"+String(m.mark||m.title||"").trim())};
 const isPanelMark=m=>/^\s*П[скc]\s*-?\s*\d/u.test(String(m?.mark||m?.title||""));
 // (the work of a trim mark — the work of its trims on the scheme: the marks «Нщ» added to the list under КМ1 when the
 // trims stood there showed under «Монтаж металлоконструкций»; the engineer 20.11.2026)
 const markWork=m=>{if(!isTrimMark(m))return String(m.work_type_id||"");const t=trimTemplateOf(m.id)||allRecords().find(r=>trimLay(r));return String(t?.work_type_id||m.work_type_id||"")};
 // (a work by its code too — «КМ1 · Монтаж металлоконструкций»: КМ1, КМ2, КМ3 one name; the engineer 20.11.2026 «шифр пиши тоже»)
 const workTitle=w=>{const code=String(w.code||""),short=(code.match(/(?:^|[-.\s])((?:КМД|КМ|АР|ТХ|КЖ|ОВ|ВК)\d*)\s*$/u)||[])[1]||code;return short?short+" · "+w.name:w.name};
 const guessGeometry=m=>{const key=markGroup(m).key;if(["columns","fahwerk","posts"].includes(key))return"column";if(key==="ties")return"brace";if(key==="trusses")return"truss";return"beam"};
 const geometry=c=>["column","beam","bent","brace","truss","shell","plate"].includes(c.geometry_type)?c.geometry_type:c.absolute_x2_mm!==undefined&&c.absolute_y2_mm!==undefined?guessGeometry(c):"column";
 const FITTING_LABEL={porch_part:"Часть крыльца",nozzle:"Патрубок",manhole:"Люк-лаз",hatch:"Люк на крыше",valve:"Клапан",foam:"Пеногенератор",ring:"Кольцо на стенке",rod:"Молниеприёмник",sensor:"Патрубок прибора",railing:"Ограждение",flight:"Лестничный марш",ladder:"Стремянка",deck:"Настил площадки",panel:"Сэндвич-панели",trim:"Нащельник, доборный элемент"};
 // A window, a door, a gate — its block, height × width as its mark writes them; a sandwich panel — its thickness.
const fittingSection=c=>c.ft==="flight"||c.ft==="ladder"||c.ft==="deck"?(c.fd>0?"Ширина "+Math.round(c.fd):""):
 c.ft==="window"||c.ft==="door"||c.ft==="gate"?"Блок "+(c.fd>0?Math.round(c.fd)+"×"+Math.round(num(c.lay?.width_mm)||Math.hypot(c.x2-c.x,c.y2-c.y))+" (высота × ширина)":""):
 c.ft==="panel"?"Сэндвич-панель"+(num(c.lay?.thickness_mm)>0?" "+Math.round(num(c.lay.thickness_mm))+" мм":""):c.ft==="trim"?"Фасонный элемент":c.ft==="building"?"Существующее здание (условно)":c.ft==="partition"?"Стена, перегородка по плану АР"+(num(c.lay?.partition?.thickness_mm)>0?" "+Math.round(num(c.lay.partition.thickness_mm))+" мм":""):
 c.ft&&c.ft!=="ring"&&c.ft!=="railing"?"Труба"+(c.fd>0?" Ø"+Math.round(c.fd):""):"";
 const SHAPE_SECTION={ibeam:"Двутавр",channel:"Швеллер",angle:"Уголок",round:"Труба",plate:"Лист",shell:"Лист (обечайка)",ring:"Лист (кольцо)",rail:"Уголок (ограждение)",stair:"Швеллер (косоур марша)",truss:"Ферма",frame:"Рама",box:"Короб",manhole:"Труба с крышкой (люк)",hatch:"Труба с крышкой (люк)",valve:"Труба с клапаном",foam:"Пеногенератор",sensor:"Труба",nozzle:"Труба",rod:"Стержень",panel:"Сэндвич-панель",trim:"Гнутый элемент (нащельник, планка)"};
 // The section of an element without a profile read from the drawings: what the catalog says it is made of
 // (a tank wall is a sheet, a railing — angles, a nozzle — a pipe), not an I-beam by default.
 const catalogSection=c=>{if(c.ft==="railing")return"Уголок (стойки, поручень)";const t=window.irStructureTypes?.byKey?.get?.(String(c.type_key||""));
  if(t)return SHAPE_SECTION[t.shape]||"";return c.geometryType==="shell"?"Лист (обечайка)":c.geometryType==="plate"?"Лист":""};
 const hasProfile=c=>String(c?.profile_name||"").trim()!=="";
 // The section by how the profile is written: «2L75×6» is a pair of angles, «[16П» a channel — not «Двутавр» for all.
 const profileSection=p=>{const t=String(p||"").replace(/\s+/g,"");if(!t)return"";
  if(/^2[L∟]/i.test(t))return"Уголки парные";if(/^[L∟]/i.test(t))return"Уголок";if(/^2\[/.test(t))return"Швеллеры парные";
  if(/^\[/.test(t)||/^\d+(?:\.5)?а?[УПЭЛ]$/.test(t))return"Швеллер";if(/Гн|□|▢|^Кв/.test(t))return"Труба профильная";
  if(/^(?:Тр|Ø|ø|∅)/.test(t))return/[xх×*]/.test(t)?(window.irThreeSchemeView?.sectionOf?.(t)?.shape==="box"?"Труба профильная":"Труба"):"Круг";if(/^[−-]\d/.test(t))return"Лист, полоса";
  if(/^(?:Р|КР)\d{2,3}$/.test(t))return"Рельс";if(/^Сварной/i.test(t))return"Двутавр сварной";if(/^I|^\d+[БКШДМ]\d*$/.test(t))return"Двутавр";return""};
 const sectionShown=c=>fittingSection(c)||(hasProfile(c)?profileSection(c.profile_name)||sectionTypeLabel(sectionType(c)):catalogSection(c)||sectionTypeLabel(sectionType(c)));
 const profileShown=c=>String(c?.profile_name||"").trim()||fittingSection(c)||catalogSection(c)||"—";
 const closestAxis=(value,axes,pos)=>axes.reduce((best,a)=>Math.abs(num(pos.get(a))-value)<Math.abs(num(pos.get(best))-value)?a:best,axes[0]||"");
 const coord=c=>{const p=worldPosition(c),v=activeView(),own=v&&String(c.scheme_view_id||"")===String(v.id),axisX=own&&axesX.includes(String(c.axis_x))?String(c.axis_x):closestAxis(p.x,axesX,axisXPos),axisY=own&&axesY.includes(String(c.axis_y))?String(c.axis_y):closestAxis(p.y,axesY,axisYPos),dx=p.x-num(axisXPos.get(axisX)),dy=p.y-num(axisYPos.get(axisY)),x2=c.absolute_x2_mm!==undefined?num(c.absolute_x2_mm):p.x,y2=c.absolute_y2_mm!==undefined?num(c.absolute_y2_mm):p.y,z0=num(c.z0_mm),z1=num(c.z1_mm??8400),kind=geometry(c);return{x:p.x,y:p.y,x2,y2,z0,z1,z2:kind==="column"||kind==="shell"||kind==="plate"?z1:num(c.end_z_mm??c.z1_mm??8400),r:num(c.radius_mm),ri:num(c.inner_radius_mm),open:c.shell_open===true,sa:num(c.sector_start_deg),sw:num(c.sector_deg),cr:num(c.cone_rise_mm),lay:c.layout&&typeof c.layout==="object"?c.layout:null,ft:String(c.fitting_type||""),fd:num(c.diameter_mm),mx:num(c.absolute_mid_x_mm??p.x),my:num(c.absolute_mid_y_mm??p.y),mz:num(c.mid_z_mm??z1),axisX,axisY,dx,dy,geometryType:kind}};
 const allVisibleTypes=()=>availableGroups().filter(g=>activeScheme==="all"||(frameMode?g.key===activeScheme:groupKeys(activeView()).includes(g.key))).sort((a,b)=>frameMode?frameCategories.indexOf(a.key)-frameCategories.indexOf(b.key):a.label.localeCompare(b.label,"ru"));
 // How fully the reading of the drawings determined an element (src/ai-montage.js) and the section it came from: an
 // element not fully determined is placed all the same, pale, as «предварительно» — the engineer edits it afterwards.
 const INSTANCE_STATUS={confirmed:"подтверждено",computed:"вычислено",partial:"определено частично",ambiguous:"неоднозначно",conflict:"конфликт данных",not_found:"нет в новом анализе"};
 const isPreliminary=c=>c?.preliminary===true;
 // (placed from a scheme checked by the engineer — a set of КМ — the elements were all «КМД», 11.11.2026 «почему кмд? если
 // чертежи были км»: the sheet of the element tells — «КМ1 л.8» is КМ)
 // (an element added by hand — in the section of its work type, not «Вручную»: the engineer, 20.11.2026 «при добавлении
 // элемента надо выборку вида работ сделать, без В ручную»)
 const sectionOfWork=id=>{const w=enabledWorks().find(x=>x.id===String(id||""));const t=w?w.name+" "+w.code:"";return/АР|сэндвич|панел|фасон/i.test(t)?"АР":/КМД/i.test(t)?"КМД":/ТХ|технолог/i.test(t)?"ТХ":"КМ"};
 // A member of the КМ that took the sheet of a КМД shipping mark (kmd_mark / kmd_file: КМД first, КМ beside it) is of the
 // КМД — the layers of the 3D showed «КМД 12» for 84 such members and 12 of the КМД alone (the engineer, 04.12.2026).
 // The drawing and sheet of a member of the КМД layer: its own (kmd_doc / kmd_sheet / kmd_file) — a member of the КМД
 // copied from the КМ (by place or «по КМ, ждёт монтажную схему») kept the sheet of the КМ: П75 of the 053 showed «КМ1–КМ3,
 // КМ1 л.11» and no mark card (the engineer 07.12.2026 «почему листы км, если это кмд»). The place by the КМ is in its reasons.
 const srcOf=c=>{const k=Boolean(c?.kmd_mark||c?.kmd_file)&&Boolean(c?.kmd_doc||c?.kmd_sheet||c?.kmd_file);
  return k?{doc:String(c.kmd_doc||c.kmd_file||""),sheet:String(c.kmd_sheet||""),file:String(c.kmd_file||"")}:{doc:String(c?.source_import_doc||""),sheet:String(c?.source_sheet||""),file:String(c?.source_file||"")}};
 const sectionOfRecord=c=>{if(c?.kmd_mark||c?.kmd_file)return"КМД";const s=String(c?.source_section||(c?.import_batch?"КМД":sectionOfWork(recordWorkId(c)||c?.work_type_id)));return s==="КМД"&&/^\s*КМ\d*(?![\dД])/u.test(String(c?.source_sheet||""))?"КМ":s};
 const sectionsPresent=()=>{const m=new Map();for(const c of records()){const k=sectionOfRecord(c);m.set(k,(m.get(k)||0)+1)}return[...m].sort((a,b)=>["КМ","КМД","АР","ТХ","Вручную"].indexOf(a[0])-["КМ","КМД","АР","ТХ","Вручную"].indexOf(b[0]))};
 const isShown=c=>{if(hiddenGroups.has(recordMarkGroup(c).key))return false;if(hiddenSections.size&&hiddenSections.has(sectionOfRecord(c)))return false;if(confFilter==="sure"&&isPreliminary(c)||confFilter==="prelim"&&!isPreliminary(c))return false;if(statusFilter!=="all"&&effectiveStatus(c)!==statusFilter)return false;const start=num(c.z0_mm),end=num(c.end_z_mm??c.z1_mm??8400),mid=geometry(c)==="bent"?num(c.mid_z_mm):start,lo=Math.min(start,end,mid),hi=Math.max(start,end,mid),min=String(levelMin).trim()===""?null:Number(levelMin),max=String(levelMax).trim()===""?null:Number(levelMax);if(min!==null&&Number.isFinite(min)&&hi<min)return false;if(max!==null&&Number.isFinite(max)&&lo>max)return false;return true};
 // (the mass of one piece of the КМД by the engineer's register also in the program, not only in the exported scheme:
 // the «Ведомость металла» КМД stood «нет массы» in the window of the program, the link had them — the engineer, 09.12.2026
 // «где вес металла по кмд?»)
 const columns=()=>records().filter(isShown).map(c=>{const o={...c,...coord(c),status:effectiveStatus(c),...dlvFields(c)};o.mass_kmd=markMass(c,linkedMark(c))||undefined;return o});
 // (the selected one alone, not all the shown elements built to find it)
 const selected=()=>{if(!selectedId)return null;const r=records().find(x=>x.id===selectedId);return r&&isShown(r)?{...r,...coord(r),status:effectiveStatus(r)}:null};
 // What the chat with Claude sends with a message from this page: the object and the element selected on the scheme.
 window.irChatContext=()=>{if(location.hash!==requestedRoute)return null;const c=selected();
  return{page:"Монтажная схема",object:String(object.name||object.title||""),objectId:oid,element:c?{id:String(c.id),mark:String(c.mark||""),name:String(c.mark_name||c.title||""),
   profile:String(c.profile_name||""),axes:[c.axisX,c.axisY].filter(Boolean).join("/"),z:Math.round(c.z0)+"…"+Math.round(c.z2),
   x:Math.round(c.x),y:Math.round(c.y),sheet:String(c.source_sheet||c.sheet||""),status:String(c.status||"")}:null}};
 const resolveSavedMarkId=c=>{const pool=activeMarks();if(!c)return String(pool[0]?.id||"");const direct=pool.find(m=>m.id===String(c.mark_id||""));if(direct)return direct.id;const snap=String(c.mark||"").trim().toLowerCase(),snapName=String(c.mark_name||"").trim().toLowerCase();const exact=snap&&pool.find(m=>String(m.mark||m.title||"").trim().toLowerCase()===snap);if(exact)return exact.id;const byName=snapName&&pool.find(m=>String(m.name||"").trim().toLowerCase()===snapName);return byName?.id||""};
 const gridForEditor=key=>{
  const v=String(key||"")==="all"?null:customViews().find(view=>"view:"+view.id===key)||null;
  const g=v?.data?.grid||baseGrid();
  const ax=validAxes(g.axes_x)?g.axes_x.map(String):[...defaultAxesX],ay=validAxes(g.axes_y)?g.axes_y.map(String):[...defaultAxesY];
  return{view:v,key:v?"view:"+v.id:"all",axesX:ax,axesY:ay,xPos:gridCoords(g,"x"),yPos:gridCoords(g,"y")}
 };
 const marksForGrid=key=>{
  const v=key==="all"?null:customViews().find(x=>"view:"+x.id===key);
  return v?workMarks().filter(m=>groupKeys(v).includes(markGroup(m).key)):workMarks()
 };
 const markPlacement=m=>{
  if(!m)return{total:0,placed:0,left:0};
  allRecords();
  if(cachedPlacementRows!==rows){
   const counts=new Map();
   for(const r of cachedSchemeElements){
    // (вторая часть разрезанного элемента — не ещё одна штука марки: «Разрезать», split_from)
    if(r.split_from)continue;
    const ids=new Set([String(r.mark_id||""),String(linkedMark(r)?.id||"")]);
    ids.delete("");
    for(const id of ids)counts.set(id,(counts.get(id)||0)+1);
   }
   cachedPlacementCounts=counts;
   cachedPlacementRows=rows;
  }
  const total=Math.max(0,Math.floor(num(m.qty??m.count)));
  const placed=cachedPlacementCounts.get(String(m.id))||0;
  return{total,placed,left:Math.max(0,total-placed)}
 };
 const markAvailable=(m,editingId="")=>{
  const q=markPlacement(m),own=editingId&&storedSchemeElement(editingId);
  // Existing placements remain editable even if older data exceeded today's quantity.
  return Boolean(own&&(String(own.mark_id||"")===String(m.id)||String(linkedMark(own)?.id||"")===String(m.id)))||q.placed<q.total
 };
 const searchMarks=(query,pool=activeMarks())=>{const q=String(query||"").trim().toLowerCase();if(!q)return [...pool];return pool.map(m=>{const mark=String(m.mark||m.title||"").trim().toLowerCase(),name=String(m.name||"").trim().toLowerCase(),text=`${mark} ${name}`;let score=99;if(mark===q)score=0;else if(mark.startsWith(q))score=1;else if(mark.includes(q))score=2;else if(name.startsWith(q))score=3;else if(name.includes(q)||text.includes(q))score=4;return{m,score}}).filter(x=>x.score<99).sort((a,b)=>a.score-b.score||String(a.m.mark||a.m.title||"").localeCompare(String(b.m.mark||b.m.title||""),"ru",{numeric:true,sensitivity:"base"})).map(x=>x.m)};
 const markOptions=(selectedMark,query="",unresolved=false,pool=activeMarks(),editingId="")=>{
  const q=String(query||"").trim(),visible=searchMarks(q,pool),available=visible.filter(m=>markAvailable(m,editingId));
  const hasSelected=visible.some(m=>m.id===String(selectedMark)&&markAvailable(m,editingId));
  let prefix="";
  if(unresolved&&!q)prefix='<option value="" selected>Марка не найдена — выберите заново</option>';
  else if(!hasSelected)prefix='<option value="" selected>Выберите марку (доступно: '+available.length+')</option>';
  if(!visible.length)return'<option value="" selected>Ничего не найдено</option>';
  return prefix+visible.map(m=>{
   const q=markPlacement(m),remaining=markAvailable(m,editingId),disabled=!remaining;
   return `<option value="${esc(m.id)}" ${disabled?'disabled data-exhausted="1"':''} ${hasSelected&&String(selectedMark)===m.id?"selected":""}>${esc(markLabel(m))} · На схеме: ${q.placed} из ${q.total} · Осталось: ${q.left}${disabled?" · НЕТ ОСТАТКА":""}</option>`
  }).join("")
 };
 const axisOptions=(items,value)=>items.map(x=>`<option value="${esc(x)}" ${String(value)===x?"selected":""}>${esc(x)}</option>`).join("");
 const statusText=s=>s==="mounted"?"Смонтирована":s==="partial"?"Частично смонтирована":"Не смонтирована";
 // What an element is besides a frame member — a sandwich panel, a profiled sheet, a trim, a railing, a tank sheet: its kind
 // decides which sections and geometries the element editor offers (not «Двутавр» and «Балка» for a sandwich panel).
 const SECTION_LABEL={ibeam:"Двутавр",square:"Квадратная труба",round:"Круглая труба",box:"Короб / сплошное",panel:"Сэндвич-панель",profsheet:"Профлист (профнастил)",trim:"Гнутый элемент (нащельник, планка)",deck:"Настил (рифлёный лист, решётка)",angle:"Уголок (стойки, поручень)",stair:"Косоуры и ступени",block:"Блок (окно, дверь, ворота)",sheet:"Лист"};
 const SECTION_KIND={panel:["panel","profsheet"],profsheet:["profsheet","panel"],trim:["trim"],deck:["deck"],railing:["angle"],flight:["stair"],ladder:["stair"],window:["block"],door:["block"],gate:["block"],ring:["sheet"],sheet:["sheet"]};
 const sectionChoices=ek=>SECTION_KIND[ek]||(ek?["round"]:["ibeam","square","round","box"]);
 // A saved «ibeam» of a panel is the old default of the editor, not a reading of the drawings: a kind takes its own section.
 const sectionFor=(c,ek)=>{const list=sectionChoices(ek),t=sectionType(c);return list.includes(t)?t:list[0]};
 const GEOMETRY_LABEL={column:"Колонна / стойка",beam:"Балка / прогон / ригель",bent:"Ломаная балка (3 точки)",brace:"Связь / раскос",truss:"Ферма",shell:"Обечайка резервуара (по радиусу)",plate:"Лист днища, крыши (по радиусу)"};
 const KIND_NAME={panel:"Сэндвич-панели",profsheet:"Профлист",trim:"Фасонный элемент",sheet:"Лист резервуара",window:"Окно",door:"Дверь",gate:"Ворота"};
 const elementKind=(c,m)=>{const ft=String(c?.ft||c?.fitting_type||"");if(ft)return ft;const g=String(c?.geometryType||c?.geometry_type||"");if(g==="shell"||g==="plate")return"sheet";
  const types=window.irStructureTypes,t=types?.byKey?.get?.(String(c?.type_key||""))||types?.typeByName?.(String(c?.mark_name||m?.name||m?.title||""));
  return t?.key==="sheeting"?"profsheet":t?.shape==="panel"?"panel":t?.shape==="trim"||!c?.id&&isTrimMark(m)?"trim":""};
 // A tank sheet keeps its shell or plate (a point and a radius); a fitting, a panel, a trim goes along its line or stands up.
 const geometryChoices=(kind,ek)=>{const list=ek==="sheet"?[["shell",GEOMETRY_LABEL.shell],["plate",GEOMETRY_LABEL.plate]]:ek?[["beam",(KIND_NAME[ek]||FITTING_LABEL[ek]||"Элемент")+" — по линии от точки до точки"],["column",(KIND_NAME[ek]||FITTING_LABEL[ek]||"Элемент")+" — вертикально, от низа до верха"]]:["column","beam","bent","brace","truss"].map(k=>[k,GEOMETRY_LABEL[k]]);
  return kind&&!list.some(x=>x[0]===kind)?list.concat([[kind,GEOMETRY_LABEL[kind]||kind]]):list};
 const pointGeometry=kind=>kind==="column"||kind==="shell"||kind==="plate";
 const sectionType=c=>{const explicit=String(c?.section_type||"").trim().toLowerCase();if(SECTION_LABEL[explicit])return explicit;const s=`${c?.profile_name||""} ${c?.mark_name||""}`.toLowerCase();if(/профлист|профнастил/.test(s))return"profsheet";if(/сэндвич|тр[её]хслойн/.test(s))return"panel";if(/круг|труб.*ø|труб.*ф|ø|⌀/.test(s))return"round";if(/квад|проф.*труб|\d+\s*[xх×]\s*\d+/.test(s))return"square";if(/короб|сварн.*короб/.test(s))return"box";return"ibeam"};
 const sectionTypeLabel=t=>SECTION_LABEL[t]||"Двутавр";
 const profileText=c=>String(c?.profile_name||"").trim()||sectionTypeLabel(sectionType(c));
 const sectionOptions=(value,ek="")=>sectionChoices(ek).map(v=>`<option value="${v}" ${value===v?"selected":""}>${SECTION_LABEL[v]}</option>`).join("");
 const geometryLabel=kind=>GEOMETRY_LABEL[kind]||"Колонна / стойка";
 const geometryOptions=(kind,ek="")=>geometryChoices(kind,ek).map(([k,label])=>`<option value="${k}" ${k===kind?"selected":""}>${label}</option>`).join("");
 const spanSummary=spans=>{const min=Math.min(...spans),max=Math.max(...spans),avg=spans.reduce((s,x)=>s+x,0)/Math.max(1,spans.length);return max-min<=1?`≈ по ${fmt(avg)} мм`:"индивидуальные размеры"};
 const pairLabel=(items,i)=>`${items[i]}–${items[i+1]}`;
 function stats(){
  const cols=records(),mounted=cols.filter(x=>effectiveStatus(x)==="mounted").length,partial=cols.filter(x=>effectiveStatus(x)==="partial").length;
  return{total:cols.length,mounted,partial,left:cols.length-mounted-partial,pct:cols.length?Math.round(mounted/cols.length*100):0}
 }
 const line=(a,b,cls)=>`<line x1="${a.x.toFixed(1)}" y1="${a.y.toFixed(1)}" x2="${b.x.toFixed(1)}" y2="${b.y.toFixed(1)}" class="${cls}"/>`;
 function axisText(c){
  const x=c.dx?`${c.axisX} ${c.dx>=0?"+":"−"} ${fmt(Math.abs(c.dx))} мм`:c.axisX,y=c.dy?`${c.axisY} ${c.dy>=0?"+":"−"} ${fmt(Math.abs(c.dy))} мм`:c.axisY;
  // (shown as on the drawing — 01…010: axName of the card; the names inside stay one key, «О» and «0» the same axis)
  const AX=window.irSchemeElementCard?.axName||String;
  return{x:AX(x),y:AX(y)}
 }

 // Direct placement uses the existing scheme_column record format.
 async function createFrameMember(placement){
  if(!canEdit())throw Error("Нет прав для изменения монтажной схемы.");
  const mark=marks.find(m=>m.id===String(placement?.markId||""));
  if(!mark||!addMarks().some(m=>m.id===mark.id)||!markAvailable(mark))throw Error("Марка отсутствует или все экземпляры уже размещены.");
  const kind=guessGeometry(mark);
  if(kind!==placement.geometry&&!(kind==="beam"&&placement.geometry==="bent"))throw Error("Выбранная марка и тип конструкции не совпадают.");
  const existingAnchors=allRecords();
  // An existing column or beam may legitimately overhang the nominal grid.
  // The exact snap point is allowed only when it lies ON that stored element.
  const attachedToExisting=(id,x,y,z)=>{
   const found=existingAnchors.find(r=>String(r.id)===id);
   if(!found)return false;
   // (a panel or a trim is a surface, not a line: a point clicked on its face is on it)
   if(found.ft==="panel"||found.ft==="trim")return true;
   const c=coord(found),start=[c.x,c.y,c.z0],
    end=c.geometryType==="column"?[c.x,c.y,c.z2]:[c.x2,c.y2,c.z2],
    vertices=c.geometryType==="bent"?[start,[c.mx,c.my,c.mz],end]:[start,end];
   return vertices.slice(1).some((b,i)=>{
    const a=vertices[i],vx=b[0]-a[0],vy=b[1]-a[1],vz=b[2]-a[2],
     length2=vx*vx+vy*vy+vz*vz,
     t=Math.max(0,Math.min(1,((x-a[0])*vx+(y-a[1])*vy+(z-a[2])*vz)/(length2||1)));
    return Math.hypot(x-a[0]-vx*t,y-a[1]-vy*t,z-a[2]-vz*t)<=35
   });
  };
  // (what is wrong said plainly — the engineer, 20.11.2026, both ends clicked on a panel and a trim, Z filled in, and «Укажите
  // оси и точную отметку Z» all the same: the axis as shown, «08», is not the name kept, «О8»)
  const AXN=window.irSchemeElementCard?.axName||String,axOf=(list,v)=>list.includes(String(v))?String(v):list.find(n=>AXN(n)===String(v)||String(n).replace(/^О/u,"0")===String(v))||"";
  const point=(a,which)=>{
   if(!a)throw Error(which+": не выбрано место — щёлкните точку на схеме.");
   a={...a,ax:axOf(axesX,a.ax),ay:axOf(axesY,a.ay)};
   if(!a.ax||!a.ay)throw Error(which+": не найдены оси точки — щёлкните точку на схеме ещё раз.");
   if(!Number.isFinite(Number(a.z))||String(a.z).trim()==="")throw Error(which+": не указана отметка Z, мм.");
   const rawX=num(axisXPos.get(String(a.ax)))+num(a.dx),
    rawY=num(axisYPos.get(String(a.ay)))+num(a.dy),z=Number(a.z),
    // Treat only sub-millimetre numeric imprecision at an edge as in-bounds.
    x=rawX<0&&rawX>=-1?0:rawX>spanX&&rawX<=spanX+1?spanX:rawX,
    y=rawY<0&&rawY>=-1?0:rawY>spanY&&rawY<=spanY+1?spanY:rawY,
    memberId=String(a.memberId||a.columnId||""),
    inBounds=x>=0&&x<=spanX&&y>=0&&y<=spanY;
   if(!inBounds&&!memberId)throw Error("Точка X "+fmt(x)+" / Y "+fmt(y)+" мм выходит за сетку "+fmt(spanX)+" × "+fmt(spanY)+" мм. Выберите место внутри сетки или привязку к существующему элементу.");
   if(memberId&&!attachedToExisting(memberId,x,y,z))throw Error("Точка крепления не совпадает с существующим элементом. Выберите его ещё раз.");
   return{x,y,z,ax:String(a.ax),ay:String(a.ay),dx:x-num(axisXPos.get(String(a.ax))),dy:y-num(axisYPos.get(String(a.ay))),memberId};
  };
  const start=point(placement.start,"Начало");
  const end=kind==="column"?{...start,z:Number(placement.topZ)}:point(placement.end,"Конец");
  const centerRidge=placement.geometry==="bent"&&placement.ridgeMode!=="manual";
  // In center mode, X/Y are derived from the two endpoints, never from a
  // cursor-picked coordinate or an arbitrary nearby axis.
  const ridgeInput=placement.geometry==="bent"?placement.middle:null;
  const middle=placement.geometry!=="bent"?null:centerRidge?
   (()=>{
    if(!ridgeInput||!Number.isFinite(Number(ridgeInput.z)))throw Error("Укажите отметку Z конька.");
    const x=Math.round((start.x+end.x)/2),y=Math.round((start.y+end.y)/2),
     ax=closestAxis(x,axesX,axisXPos),ay=closestAxis(y,axesY,axisYPos);
    return{x,y,z:Number(ridgeInput.z),ax,ay,dx:x-num(axisXPos.get(ax)),dy:y-num(axisYPos.get(ay)),memberId:""}
   })():point(ridgeInput,"Конёк");
  if(middle&&(Math.hypot(middle.x-start.x,middle.y-start.y,middle.z-start.z)<1||Math.hypot(end.x-middle.x,end.y-middle.y,end.z-middle.z)<1))throw Error("Для ломаной балки нужны три различные точки.");
  if(!Number.isFinite(end.z)||Math.hypot(end.x-start.x,end.y-start.y,end.z-start.z)<1)throw Error("Начало и конец должны различаться.");
  if(kind==="column"&&end.z<=start.z)throw Error("Верх колонны должен быть выше низа.");
  const existing=allRecords(),used=new Set(existing.map(r=>String(r.position||r.title||"")));
  let index=1,title;do{title="COL-"+String(index++).padStart(4,"0")}while(used.has(title));
  const group=markGroup(mark),reference=existing.find(r=>String(r.mark_id||"")===mark.id);
  const payload={record_type:"scheme_column",title,data:{
   entity_type:"column",position:title,mark_id:mark.id,mark:mark.mark||mark.title||"",mark_name:mark.name||"",work_type_id:String(mark.work_type_id||""),
   axis_x:start.ax,axis_y:start.ay,offset_x_mm:start.dx,offset_y_mm:start.dy,absolute_x_mm:start.x,absolute_y_mm:start.y,
   geometry_type:placement.geometry,absolute_x2_mm:kind==="column"?undefined:end.x,absolute_y2_mm:kind==="column"?undefined:end.y,
   absolute_mid_x_mm:middle?.x,absolute_mid_y_mm:middle?.y,mid_z_mm:middle?.z,
   mid_axis_x:middle?.ax,mid_axis_y:middle?.ay,mid_offset_x_mm:middle?.dx,mid_offset_y_mm:middle?.dy,mid_anchor_member_id:middle?.memberId||undefined,
   ridge_mode:placement.geometry==="bent"?(centerRidge?"center":"manual"):undefined,
   end_axis_x:kind==="column"?undefined:end.ax,end_axis_y:kind==="column"?undefined:end.ay,
   end_offset_x_mm:kind==="column"?undefined:end.dx,end_offset_y_mm:kind==="column"?undefined:end.dy,
   z0_mm:start.z,z1_mm:end.z,end_z_mm:kind==="column"?undefined:end.z,
   start_anchor_member_id:start.memberId||undefined,end_anchor_member_id:end.memberId||undefined,
   status:"planned",section_type:sectionType(reference||{}),profile_name:reference?.profile_name||"",
   scheme_group:group.key,scheme_group_label:group.label,scheme_view_id:"all"
  }};
  const saved=await schemeApi.create(payload);
  if(!rememberSavedSchemeRecord(saved))rows=await schemeApi.list();
  selectedId=String(saved?.id||"");journalAuto(saved?.id,"placed");
  return{savedEnd:{ax:end.ax,ay:end.ay,x:end.x,y:end.y,z:end.z}};
 }

 // Меню правой кнопкой у курсора (инженер 20.11.2026 «при нажатии правой кнопкой можно редактировать элемент»): те же
 // действия, что в карточке выбранного элемента, — какие у него есть; пункт нажимает кнопку карточки.
 let ctxMenu=null;
 // Карточка без кнопок (инженер 20.11.2026 «столько кнопок, куда что, убери лишнее»): действия — правой кнопкой мыши по
 // элементу (contextMenu нажимает эти же кнопки, они в карточке скрыты); во время режима правки видно только поле его
 // мм («Тянуть край», «Резать линией») — блок режима; без режима карточка только сведения.
 // Карточка — только сведения: блоки «Фасонный элемент», «Сэндвич-панель под щелчком», «Перенос» не показываются и в режиме
 // редактирования — их кнопки нажимают инструменты слева и меню правой кнопки (инженер 26.11.2026 «это зачем? если есть редактор»)
 function cardActs(mode,order,acts,em){return`<div class="scheme-card-acts" hidden>${mode||""}</div><div class="scheme-card-acts" hidden>${order||""}${acts||""}</div>`}
 function contextMenu(at){
  ctxMenu?.remove();ctxMenu=null;if(!at||!canEdit())return;
  const ITEMS=[["Изменить","[data-scheme-edit]"],["Двигать","[data-edit-move]"],["Двигать целиком","[data-trim-mode='whole']"],["Двигать одну полку","[data-trim-mode='piece']"],["Тянуть край","[data-edit-pull]"],["Срезать по линии","[data-trim-line]"],["Резать линией","[data-panel-mode='line']"],["Вырез прямоугольником","[data-panel-mode='rect']"],["Сделать угол","[data-trim-corner]"],["Показать позади","[data-order-step='-1']"],["Показать поверх","[data-order-step='1']"],["Этот поверх","[data-trim-over]"],["Убрать кусок","[data-trim-hide]"],["Отменить последнее","[data-trim-undo-last]"],["Удалить элемент","[data-scheme-delete]"]];
  let tries=0;
  const show=()=>{
   const box=document.getElementById("schemeDetails");const found=box?ITEMS.map(([t,q])=>[t,box.querySelector(q)]).filter(x=>x[1]&&!x[1].disabled):[];
   if(!found.length&&tries++<15){setTimeout(show,70);return}
   if(!found.length)return;
   const m=document.createElement("div");m.className="scheme-ctx-menu";m.setAttribute("role","menu");
   m.style.cssText="position:fixed;z-index:9999;min-width:190px;background:var(--surface,#fff);color:inherit;border:1px solid rgba(0,0,0,.18);border-radius:8px;box-shadow:0 8px 24px rgba(0,0,0,.18);padding:4px;font:13px Segoe UI,system-ui,sans-serif";
   for(const [t,btn] of found){const b=document.createElement("button");b.type="button";b.textContent=t;b.setAttribute("role","menuitem");
    b.style.cssText="display:block;width:100%;text-align:left;border:0;background:none;padding:7px 10px;border-radius:6px;cursor:pointer;color:inherit;font:inherit";
    b.onmouseenter=()=>{b.style.background="rgba(37,99,235,.12)"};b.onmouseleave=()=>{b.style.background="none"};
    b.onclick=()=>{close();btn.click()};m.append(b)}
   document.body.append(m);ctxMenu=m;
   const r=m.getBoundingClientRect();m.style.left=Math.max(4,Math.min(at.x,innerWidth-r.width-4))+"px";m.style.top=Math.max(4,Math.min(at.y,innerHeight-r.height-4))+"px";
   const close=()=>{m.remove();if(ctxMenu===m)ctxMenu=null;document.removeEventListener("pointerdown",away,true);document.removeEventListener("keydown",esc,true)};
   const away=e=>{if(!m.contains(e.target))close()},esc=e=>{if(e.key==="Escape")close()};
   setTimeout(()=>{document.addEventListener("pointerdown",away,true);document.addEventListener("keydown",esc,true)},0)
  };
  setTimeout(show,40)
 }
 // The kinds of trims on the scheme for adding one by two clicks (the engineer, 20.11.2026: «простое добавление фасонки»):
 // each kind and position once, the first such trim as its template — mark, profile by the sketch of its position, colour.
 const trimLay=r=>{const ft=String(r?.ft||r?.fitting_type||""),lay=r?.lay||r?.layout;return ft==="trim"&&lay&&typeof lay==="object"?lay:null};
 // A trim of a mark of the list: the template — a trim of that mark, by the mark of the list or by its letters («Нщ»)
 function trimTemplateOf(markId,memberId){
  const m=marks.find(x=>String(x.id)===String(markId||""));const txt=String(m?.mark||m?.title||"").trim();
  const recs=allRecords().filter(r=>trimLay(r)&&(String(r.mark_id||"")===String(markId||"")||txt&&String(r.mark||"").trim()===txt));
  return recs.find(r=>String(r.id)===String(memberId||""))||recs[0]||null
 }
 function trimKinds(){
  const seen=new Map();
  // (the records keep fitting_type and layout — ft and lay are the names of the 3D: 1.12.229 looked for those and found none)
  for(const r of allRecords()){const lay=trimLay(r);if(!lay)continue;const pos=String(lay.shape?.pos||""),k=String(lay.trim||"")+"|"+pos;if(seen.has(k))continue;
   seen.set(k,{id:String(r.id),sketch:trimSketch(lay,150,80),title:(pos?"поз. "+pos+" · ":"")+String(r.mark_name||r.mark||r.title||"Фасонный элемент")+(lay.ral?" · RAL "+lay.ral:"")})}
  return[...seen.values()].sort((a,b)=>a.title.localeCompare(b.title,"ru"))
 }
 async function createTrimPiece(placement){
  if(!canEdit())throw Error("Нет прав для изменения монтажной схемы.");
  const tpl=allRecords().find(r=>String(r.id)===String(placement?.template||""));
  if(!tpl||!trimLay(tpl))throw Error("Выберите вид фасонного элемента.");
  const AXN=window.irSchemeElementCard?.axName||String,axOf=(list,v)=>list.includes(String(v))?String(v):list.find(n=>AXN(n)===String(v)||String(n).replace(/^О/u,"0")===String(v))||"";
  const point=(a,which)=>{
   if(!a)throw Error(which+": не выбрано место — щёлкните точку на схеме.");
   const ax=axOf(axesX,a.ax),ay=axOf(axesY,a.ay);if(!ax||!ay)throw Error(which+": не найдены оси точки — щёлкните ещё раз.");
   const z=Number(a.z);if(!Number.isFinite(z)||String(a.z).trim()==="")throw Error(which+": не указана отметка Z, мм.");
   const x=num(axisXPos.get(ax))+num(a.dx),y=num(axisYPos.get(ay))+num(a.dy);
   return{x,y,z,ax,ay,dx:num(a.dx),dy:num(a.dy),memberId:String(a.memberId||"")}
  };
  const start=point(placement.start,"Начало"),end=point(placement.end,"Конец");
  if(Math.hypot(end.x-start.x,end.y-start.y,end.z-start.z)<50)throw Error("Начало и конец ближе 50 мм — щёлкните концы фасонного элемента.");
  const existing=allRecords(),used=new Set(existing.map(r=>String(r.position||r.title||"")));
  let index=1,title;do{title="TRM-"+String(index++).padStart(4,"0")}while(used.has(title));
  const lay={...trimLay(tpl)};delete lay.legs_fixed;
  // (the legs of the template turned in plan with the line: a gable trim along a row added along an axis keeps its shelves
  // across its own line, not across the template's)
  {const tx=num(tpl.absolute_x2_mm)-num(tpl.absolute_x_mm),ty=num(tpl.absolute_y2_mm)-num(tpl.absolute_y_mm),nx=end.x-start.x,ny=end.y-start.y;
   if(Array.isArray(lay.legs)&&Math.hypot(tx,ty)>1&&Math.hypot(nx,ny)>1){const a=Math.atan2(ny,nx)-Math.atan2(ty,tx),c=Math.cos(a),sn=Math.sin(a),r=v=>Math.round(v*1e4)/1e4;
    lay.legs=lay.legs.map(l=>Array.isArray(l)&&l.length>=4?[r(num(l[0])*c-num(l[1])*sn),r(num(l[0])*sn+num(l[1])*c),num(l[2]),...l.slice(3)]:l)}}lay.length_mm=Math.round(Math.hypot(end.x-start.x,end.y-start.y,end.z-start.z));lay.engineer_added=true;
  const keep=["mark_id","mark","mark_name","work_type_id","fitting_type","diameter_mm","type_key","type_name","section_type","profile_name","source_section","scheme_group","scheme_group_label"];
  const data={entity_type:"column",position:title,geometry_type:"beam",layout:lay,fitting_type:"trim",status:"planned",scheme_view_id:"all",engineer_added:true,
   axis_x:start.ax,axis_y:start.ay,offset_x_mm:start.dx,offset_y_mm:start.dy,absolute_x_mm:start.x,absolute_y_mm:start.y,absolute_x2_mm:end.x,absolute_y2_mm:end.y,
   end_axis_x:end.ax,end_axis_y:end.ay,end_offset_x_mm:end.dx,end_offset_y_mm:end.dy,z0_mm:start.z,z1_mm:end.z,end_z_mm:end.z,
   start_anchor_member_id:start.memberId||undefined,end_anchor_member_id:end.memberId||undefined};
  for(const k of keep)if(tpl[k]!==undefined&&tpl[k]!==null&&tpl[k]!=="")data[k]=tpl[k];
  // (the mark chosen in the list — «Нщ …» of its own — over the template's: the kind gives the profile, the mark its name)
  {const pm=placement.markId?marks.find(x=>String(x.id)===String(placement.markId)):null;
   if(pm){data.mark_id=pm.id;data.mark=pm.mark||pm.title||"";data.mark_name=pm.name||data.mark_name||""}}
  const saved=await schemeApi.create({record_type:"scheme_column",title,data});
  if(!rememberSavedSchemeRecord(saved))rows=await schemeApi.list();
  selectedId=String(saved?.id||"");journalAuto(saved?.id,"placed");
  return{savedEnd:{ax:end.ax,ay:end.ay,x:end.x,y:end.y,z:end.z}}
 }

 // Confirm dialogs in nested Electron tabs can leave the keyboard aimed
 // at a destroyed/hidden native browsing context, despite a visible caret.
 function restoreKeyboardAfterConfirm(){
  try{window.frameElement?.focus({preventScroll:true});window.focus()}catch(_error){}
  requestAnimationFrame(()=>{
   try{window.frameElement?.focus({preventScroll:true});window.focus()}catch(_error){}
   const search=document.getElementById("irbMarkSearch");
   if(search?.isConnected)search.focus({preventScroll:true});
  });
 }
 // Preserve the existing 3D canvas, WebGL context and active input on
 // layer/status/elevation changes. Only update currently visible elements.
 function updateLayerVisibility(){
  const groups=allVisibleTypes();
  document.querySelectorAll("[data-scheme-layer]").forEach(btn=>{
   const visible=!hiddenGroups.has(btn.dataset.schemeLayer);
   btn.classList.toggle("on",visible);btn.classList.toggle("off",!visible);
   btn.setAttribute("aria-pressed",String(visible));
  });
  document.querySelectorAll("[data-scheme-section]").forEach(btn=>{
   const visible=!hiddenSections.has(btn.dataset.schemeSection);
   btn.classList.toggle("on",visible);btn.classList.toggle("off",!visible);btn.setAttribute("aria-pressed",String(visible));
  });
  const heading=document.querySelector(".scheme-layers>summary small");
  if(heading)heading.textContent=groups.filter(g=>!hiddenGroups.has(g.key)).length+" из "+groups.length;
  const visible=columns();
  const count=document.querySelector(".scheme-visible-counter b");if(count)count.textContent=String(visible.length);
  renderScene({steps:true});
 }

 // Updating the current 3D model does not require destroying the entire
 // application layout or recreating its expensive WebGL resources.
 function refreshAfterMemberChange(){
  if(!document.querySelector("#schemeCanvas .ir-three-root")){draw();return}
  const visible=columns();
  // (by steps, with the bar over the 3D — the window does not stand still a minute after a saving; the engineer, 20.11.2026
  // «после изменения программа подвисает и надо ждать около минуты»)
  renderScene({steps:true});
  renderDetails();
  const s=stats(),mp=statusCounts();
  const summary=document.querySelector(".scheme-summary");
  if(summary?.children[2]){
   const value=summary.children[2].querySelector("b");
   if(value)value.textContent=String(s.total);
   const note=summary.children[2].querySelector("small");
   if(note)note.textContent=activeGroup().label+" · "+activeMarks().length+" позиций ведомости";
  }
  if(summary?.children[3]){
   const value=summary.children[3].querySelector("b");
   if(value)value.textContent=mp.pct+"%";
   const note=summary.children[3].querySelector("small");
   if(note)note.textContent=fmt(mp.mounted)+" из "+fmt(mp.total)+" шт. смонтировано";
  }
  const markSummary=document.querySelector(".scheme-mark-summary");
  if(markSummary?.children[3]){
   const value=markSummary.children[3].querySelector("b");
   if(value)value.innerHTML=mp.placed+' <small>элем.</small>';
   const note=markSummary.children[3].querySelector("small:last-child");
   if(note)note.textContent=mp.placedMounted+" полностью смонтировано · "+mp.placedPartial+" частично";
  }
  const counter=document.querySelector(".scheme-visible-counter b");
  if(counter)counter.textContent=String(visible.length);
  const caption=document.querySelector(".scheme-preview-title span");
  if(caption)caption.textContent=s.total+" элементов · 3D";
  const select=document.getElementById("schemeTypeSelect");
  if(select){
   const byKey=new Map(schemeGroups().map(g=>[g.key,g]));
   for(const option of select.options){
    const g=byKey.get(option.value);
    if(g)option.textContent=g.label+" · "+g.marks+" марок · "+g.placed+" элементов";
   }
  }
 }
 // Copy a complete member to a new XY location, preserving length,
 // cross-section, elevations, orientation and intermediate bend.
 async function copySchemeMember(sourceId,destination){
  if(!canEdit())throw Error("Нет прав на копирование монтажной схемы.");
  // Re-read the authoritative rows before counting placements.
  rows=await schemeApi.list();
  const source=allRecords().find(r=>String(r.id)===String(sourceId));
  if(!source)throw Error("Исходный элемент удалён. Выберите его заново.");
  const mark=linkedMark(source);
  if(!mark)throw Error("Марка элемента отсутствует в ведомости. Копирование недоступно.");
  const quota=markPlacement(mark);
  if(quota.left<=0)throw Error("Нет остатка по марке "+String(mark.mark||mark.title)+": "+quota.placed+" из "+quota.total+" шт.");
  const original=coord(source),targetX=Number(destination?.x),targetY=Number(destination?.y);
  if(!Number.isFinite(targetX)||!Number.isFinite(targetY))throw Error("Укажите точные координаты нового начала X/Y.");
  const dx=targetX-original.x,dy=targetY-original.y;
  if(Math.hypot(dx,dy)<1)throw Error("Выберите другое место: копию нельзя наложить на оригинал.");
  const kind=original.geometryType,roundMm=value=>Math.round(value*1000)/1000;
  const translate=(x,y)=>{
   const px=roundMm(x+dx),py=roundMm(y+dy);
   if(!Number.isFinite(px)||!Number.isFinite(py)||px<0||px>spanX||py<0||py>spanY)
    throw Error("Весь элемент должен помещаться в сетку "+fmt(spanX)+" × "+fmt(spanY)+" мм. Точка X "+fmt(px)+" / Y "+fmt(py)+" выходит за границу.");
   const ax=closestAxis(px,axesX,axisXPos),ay=closestAxis(py,axesY,axisYPos);
   return{x:px,y:py,ax,ay,offX:roundMm(px-num(axisXPos.get(ax))),offY:roundMm(py-num(axisYPos.get(ay)))}
  };
  const start=translate(original.x,original.y),
   end=kind==="column"?start:translate(original.x2,original.y2),
   middle=kind==="bent"?translate(original.mx,original.my):null;
  const samePoint=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z)<5;
  const destPoints=[{...start,z:original.z0},...(middle?[{...middle,z:original.mz}]:[]),{...end,z:original.z2}];
  const collides=allRecords().some(r=>{
   if(String(r.mark_id||"")!==String(mark.id)&&String(linkedMark(r)?.id||"")!==String(mark.id))return false;
   const p=coord(r);
   if(p.geometryType!==kind)return false;
   const points=[{x:p.x,y:p.y,z:p.z0},...(kind==="bent"?[{x:p.mx,y:p.my,z:p.mz}]:[]),
    {x:kind==="column"?p.x:p.x2,y:kind==="column"?p.y:p.y2,z:p.z2}];
   return points.every((a,i)=>samePoint(a,destPoints[i]))||
    points.every((a,i)=>samePoint(a,destPoints[points.length-1-i]));
  });
  if(collides)throw Error("В этом месте уже размещён такой же элемент. Выберите другой ряд.");
  const used=new Set(allRecords().map(r=>String(r.position||r.title||"")));
  let index=1,title;do{title="COL-"+String(index++).padStart(4,"0")}while(used.has(title));
  const group=recordMarkGroup(source);
  const ridgeIsCentered=kind==="bent"&&Math.hypot(original.mx-(original.x+original.x2)/2,
   original.my-(original.y+original.y2)/2)<0.01;
  const saved=await schemeApi.create({record_type:"scheme_column",title,data:{
   entity_type:"column",position:title,mark_id:mark.id,
   mark:mark.mark||mark.title||"",mark_name:mark.name||source.mark_name||"",
   work_type_id:recordWorkId(source)||String(mark.work_type_id||""),
   axis_x:start.ax,axis_y:start.ay,offset_x_mm:start.offX,offset_y_mm:start.offY,
   absolute_x_mm:start.x,absolute_y_mm:start.y,geometry_type:kind,
   absolute_x2_mm:kind==="column"?undefined:end.x,absolute_y2_mm:kind==="column"?undefined:end.y,
   end_axis_x:kind==="column"?undefined:end.ax,end_axis_y:kind==="column"?undefined:end.ay,
   end_offset_x_mm:kind==="column"?undefined:end.offX,end_offset_y_mm:kind==="column"?undefined:end.offY,
   absolute_mid_x_mm:middle?.x,absolute_mid_y_mm:middle?.y,
   mid_axis_x:middle?.ax,mid_axis_y:middle?.ay,
   mid_offset_x_mm:middle?.offX,mid_offset_y_mm:middle?.offY,
   mid_z_mm:middle?original.mz:undefined,
   // Preserve an off-centre ridge without re-centring on the next edit.
   ridge_mode:kind==="bent"?(ridgeIsCentered?String(source.ridge_mode||"manual"):"manual"):undefined,
   z0_mm:original.z0,
   z1_mm:source.z1_mm!=null&&Number.isFinite(Number(source.z1_mm))?Number(source.z1_mm):original.z2,
   end_z_mm:kind==="column"?undefined:original.z2,
   rotation_deg:num(source.rotation_deg),
   section_type:sectionType(source),profile_name:String(source.profile_name||""),
   scheme_group:group.key,scheme_group_label:group.label,
   scheme_view_id:String(source.scheme_view_id||"all"),status:"planned"
  }});
  if(!rememberSavedSchemeRecord(saved))rows=await schemeApi.list();
  journalAuto(saved?.id,"placed");
  return String(saved?.id||"");
 }

 // The montage scheme is shown in 3D only; filters, cuts and the details panel stay on the page.
 // (steps: a filter or a cut changed what is shown — the model rebuilt by steps with the bar over the 3D, as in the
 // exported scheme; at once it held the window as long as the opening)
 // Спецификации КМ для «Ведомости металла»: данные приходят из закрытого хранилища через 15 с после запуска и раз в час —
 // схема, открытая раньше, спрашивает ещё раз (через 20 с, 1, 3, 10 мин и при открытии вкладки), а не остаётся без них.
 let specsTry=0,specsBusy=false;
 // (already here — given to the 3D again: it was built before they came, with the empty list of then; the engineer,
 // 16.11.2026, «спецификации КМ нет» in every tab, the file on the computer)
 function specsReload(){if(specsKm?.length){window.irThreeSchemeView?.setSpecs?.(specsKm);return}if(specsBusy)return;specsBusy=true;Promise.resolve(irProject.ai?.invoke?.("ai-documents:specs-km")).then(r=>{if(Array.isArray(r)&&r.length){specsKm=r;window.irThreeSchemeView?.setSpecs?.(r)}else if(specsTry<4)setTimeout(specsReload,[2e4,6e4,18e4,6e5][specsTry++])}).catch(()=>{if(specsTry<4)setTimeout(specsReload,[2e4,6e4,18e4,6e5][specsTry++])}).finally(()=>{specsBusy=false})}
 // ---- The engineer's fixes of trims in the card (20.11.2026 «можем сделать так чтобы фасонку я сам поправлял?»): records
 // «scheme_trim_fix» of the scheme — the piece clicked (a point on it), taken away or its ends along its length moved (mm);
 // his word over the rules of the 3D, kept through rebuilds, re-placements and packs of schemes, in the export and the link.
 function trimFixRows(){return arr(rows).filter(r=>r.record_type==="scheme_trim_fix"&&r.data&&!r.data.undone).sort((a,b)=>String(a.data.at||"").localeCompare(String(b.data.at||""))||String(a.id).localeCompare(String(b.id)))}
 function trimFixes(){return trimFixRows().map(r=>({x:num(r.data.x),y:num(r.data.y),z:num(r.data.z),action:String(r.data.action||""),ax:r.data.ax||undefined,lo:r.data.lo!==undefined?num(r.data.lo):undefined,hi:r.data.hi!==undefined?num(r.data.hi):undefined,...Object.fromEntries(["dx","dy","dz"].filter(k=>r.data[k]!==undefined).map(k=>[k,num(r.data[k])])),...(r.data.member2?{member2:String(r.data.member2)}:{}),...(r.data.trim?{trim:1,leg:r.data.leg?1:0}:{}),...(r.data.whole?{whole:1}:{}),...(r.data.one?{one:1}:{}),...(Array.isArray(r.data.from)&&r.data.from.length===2?{from:r.data.from.map(num)}:{}),...Object.fromEntries(["a","b","d","n"].filter(k=>Array.isArray(r.data[k])&&r.data[k].length===3).map(k=>[k,r.data[k].map(num)])),member_id:r.data.member_id?String(r.data.member_id):undefined}))}
 function renderScene(opts){
  const box=document.getElementById("schemeCanvas");if(!box)return;
  // (the 3D is loaded when the scheme opens, not in every tab — src/lazy-modules.js)
  if(!window.irThreeSchemeView&&typeof window.irLazy==="function"&&!opts?.lazyTried){
   loading.progress(.06,"Загрузка 3D-модуля");
   window.irLazy("scheme").then(()=>renderScene({...(opts||{}),lazyTried:true}),()=>renderScene({...(opts||{}),lazyTried:true}));return
  }
  if(!window.irThreeSchemeView){
   box.innerHTML='<div class="scheme-three-failed">Модуль 3D не подключён. Переустановите программу.</div>';
   loading.done();return
  }
  const members=columns().filter(planCutVisible);
  loading.progress(.11,"3D-модуль и сортаменты");
  const count=document.querySelector(".scheme-visible-counter b");
  if(count)count.textContent=String(members.length);
  const cutSummary=document.querySelector(".scheme-plan-cuts>summary>small");
  if(cutSummary)cutSummary.textContent=cutHidden.length?"Скрыто: "+cutHidden.length:"Все видны";
  const remove=async id=>{
   if(!canEdit())return;
   const record=allRecords().find(r=>String(r.id)===String(id));
   if(!record)return;
   const name=String(record.mark||record.title||"").trim();
   if(!confirm("Удалить элемент "+(name?"«"+name+"» ":"")+"со схемы?\nВернуть можно 7 дней: кнопка «🗑 Удалённые».")){restoreKeyboardAfterConfirm();return}
   restoreKeyboardAfterConfirm();
   try{
    await journalAuto(id,"deleted");if(isTrimRow(record))removedTrimsList.push(goneTrimOf(record));
    await schemeApi.remove(id);bumpTrash();
    rows=await schemeApi.list().catch(()=>rows.filter(r=>String(r.id)!==String(id)));
    selectedId="";refreshAfterMemberChange();restoreKeyboardAfterConfirm()
   }catch(error){alert("Не удалось удалить элемент: "+(typeof irErrText==="function"?irErrText(error):String(error?.message||error)))}
  };
  // Несколько выбранных сразу (Ctrl+щелчок, затем Delete или 🗑): один вопрос, каждый — как удалённый по одному (в журнал,
  // в «Удалённые» на 7 дней, при «Расставить» не возвращается), 3D убирает их на месте без перестройки (до 50 сразу).
  const removeMany=async ids=>{
   if(!canEdit())return;const list=allRecords().filter(r=>ids.some(id=>String(id)===String(r.id)));if(!list.length)return;
   if(list.length===1){remove(list[0].id);return}
   const names=[...new Set(list.map(r=>String(r.mark||r.title||"").trim()).filter(Boolean))];
   if(!confirm("Удалить выбранные элементы ("+list.length+")"+(names.length?": "+names.slice(0,5).join(", ")+(names.length>5?" и др.":""):"")+"?\nВернуть можно 7 дней: кнопка «🗑 Удалённые».")){restoreKeyboardAfterConfirm();return}
   restoreKeyboardAfterConfirm();
   try{for(const r of list){await journalAuto(r.id,"deleted");if(isTrimRow(r))removedTrimsList.push(goneTrimOf(r));await schemeApi.remove(r.id)}bumpTrash();
    rows=await schemeApi.list().catch(()=>rows.filter(r=>!list.some(q=>String(q.id)===String(r.id))));
    selectedId="";try{window.irThreeSchemeView?.multiClear?.()}catch(e){}refreshAfterMemberChange();restoreKeyboardAfterConfirm()
   }catch(error){alert("Не удалось удалить: "+(typeof irErrText==="function"?irErrText(error):String(error?.message||error)))}
  };
  removeManyNow=removeMany;
  // (the specifications of the КМ for the page «Ведомость металла» — once; the 3D drawn again when they come)
  if(specsKm===null){specsKm=[];window.irSchemeSpecsReload=specsReload;specsReload()}
  window.irThreeSchemeView.render(box,{
   objectId:oid,axesX:[...axesX],axesY:[...axesY],spanX,spanY,gridDirX,gridDirY,
   gridX:Object.fromEntries(axisXPos),gridY:Object.fromEntries(axisYPos),
   elements:members.map(c=>({...c,...schemeElement(c,null),id:c.id,draft:c.draft,draft_doc:c.draft_doc,scheme_group:recordMarkGroup(c).key,role:recordRole(c),work:recordWorkId(c)||(frameMode?"":String(activeWorkId||""))})),
   // (the work types with their names: the page «Ведомость металла» of the 3D — a tab to each, beside its specification КМ)
   // (one key: a second «works» further down, with the short title only, took its place — the tab of 054 stood «КМД» with
   // no code, the tabs КМ found no specification, «По КМ — нет» — the engineer, 09.12.2026, «у кмд нет шифра», «где
   // тоннаж по км»; name — the short title for the list of the new member)
   works:enabledWorks().map(w=>({id:w.id,label:w.name+[w.code,w.data?.project_code_2].filter(x=>String(x||"").trim()).map(x=>" · "+String(x).trim()).join(""),name:workTitle(w)})),
   specs:specsKm,trimFixes:trimFixes(),removedTrims:removedTrimsNow(),
   selected:selectedId,
   maxZ:members.reduce((m,c)=>Math.max(m,num(c.z0),num(c.z2),num(c.mz)),0),
   colorMode:schemeColorMode,showLabels:labelsVisible,showDimensions:dimensionsVisible,
   background:currentBackground(),backgroundColor:currentCustomBackground(),
   canEdit:Boolean(canEdit()&&(activeWorkId||frameMode)),
   editGlobal:editOn,
   // Marks with their remaining quantity for placing new members by clicks.
   marks:addMarks().map(m=>{const q=markPlacement(m);return{id:m.id,title:markLabel(m),mark:m.mark||m.title,total:q.total,placed:q.placed,left:q.left,geometry:isTrimMark(m)?"trim":guessGeometry(m),panel:isPanelMark(m),work:markWork(m)}}),
   porchMade,
   onColorModeChange:next=>changeColorMode(next),
   onSelect:id=>{selectedId=id;renderDetails()},
   // (the right click on a member: the actions of its card in a menu at the cursor — the engineer, 20.11.2026)
   onContextMenu:canEdit()?at=>contextMenu(at):null,
   onEditMode:()=>{if(selectedId)renderDetails();paintTools()},onEditCount:()=>{paintEditState();paintTools()},
   onAdd:()=>{if(canEdit()&&activeWorkId)openEditor()},
   // (a trim chosen by its mark — «Нщ» — is built by its own profile on the face of the panel, as the other trims, not as
   // a beam of the form: the template — the trim clicked on, if of that mark, else the first of that mark; the engineer,
   // 20.11.2026, a yellow I-beam for «Нащельник стыка ярусов»)
   onPlacement:placement=>{const pm=marks.find(x=>String(x.id)===String(placement?.markId||""));
    const tpl=placement?.start?trimTemplateOf(placement.markId,placement.start.memberId||placement.end?.memberId)||(isTrimMark(pm)?allRecords().find(r=>trimLay(r)):null):null;
    if(tpl&&placement?.start&&placement?.end&&placement.end!==placement.start){
     const zf=q=>Object.assign({},q,{z:q.z??placement.height});return createTrimPiece({template:tpl.id,markId:placement.markId,start:zf(placement.start),end:zf(placement.end)}).then(()=>refreshAfterMemberChange()).catch(e=>alert(e?.message||String(e)))}
    return openEditor(null,false,placement)},
   onQuickPlace:frameMode?createFrameMember:null,
   // (a trim added by two clicks: its kind from the trims on the scheme, the profile with it — the engineer, 20.11.2026)
   trimKinds:()=>trimKinds(),trimTemplateOf:(markId,memberId)=>{const t=trimTemplateOf(markId,memberId);return t?String(t.id):""},onQuickTrim:frameMode?createTrimPiece:null,
   onQuickPlaced:()=>refreshAfterMemberChange(),
   onCopyPlacement:(id,target)=>copySchemeMember(id,target),
   onCopied:id=>{selectedId=String(id||"");refreshAfterMemberChange()},
   onDelete:remove,
   // (a piece of a trim changed in the 3D itself — saved as a fix of the card; applied:true — the 3D has laid it already)
   onExtendMember:canEdit()?q=>{extendMember(q)}:null,
   onSplitMember:canEdit()?q=>{splitMember(q)}:null,
   onTrimFix:canEdit()?f=>{if(!canEdit()||!f)return Promise.resolve(false);const c=allRecords().find(r=>String(r.id)===String(f.member_id))||{id:f.member_id,mark:""};return trimFixSave(c,{...f,applied:true}).then(ok=>{if(String(selectedId)===String(c.id))renderDetails();return ok})}:null,
   // The model built by steps with the bar of the opening — 12 % to 98 % of it, as in the exported scheme. After the
   // opening a rebuild after a filter or a cut goes by steps too, with the same bar over the 3D (one asked for while the
   // model was still being built — as well); after an edit, at once, as before (a member placed, copied or deleted is
   // looked at and focused at once).
   onProgress:opened&&!(opts&&opts.steps)?undefined:(v,what)=>{const share=.12+.86*Math.max(0,Math.min(1,Number(v)||0));if(!loading.progress(share,what||"Построение модели"))rebuildBar(share,what)},
   chronicle:()=>loadMountDays().then(()=>chronicleDays()),
   onFirstPaint:()=>{opened=true;rebuildBar(1);loading.done()}
  })
 }

 // The scheme as one HTML file for viewing without the program (src/scheme-export-html.js): what is on the screen now
 // — this scheme, its grid and elements with their kinds, sections, statuses and the marks register; no editing.
 // One member as the 3D draws it — the same object in the window of the program, in the page of the link and in the exported
 // scheme (the hard rule of one scheme): the window gave the 3D the record as it is, without the section and the profile
 // the export works out («Сварной −25×500, −20×400», «[16П»), and the stairs В167–В181, П12-2, П139, П142 were built
 // otherwise than by the link — 151 members, the engineer 02.01.2027 «ничего не понимаю», «что за бред»
 function schemeElement(c,workOf){const p={...c,...coord(c)},g=recordMarkGroup(c),lm=linkedMark(c),pr=markProgress(lm),name=String(lm?.name||"").trim()||String(c.mark_name||""),day=mountDay(lm,pr);
   return{id:String(c.id),mark:String(c.mark||""),mark_name:name,title:String(name||c.title||""),type_name:String(c.type_name||FITTING_LABEL[p.ft]||geometryLabel(p.geometryType)),
    section:sectionShown(p),profile:profileShown(p),status:effectiveStatus(c),...dlvFields(c),scheme_group:g.key,role:recordRole(c),axisX:p.axisX,axisY:p.axisY,axisText:axisText(p),
    x:p.x,y:p.y,x2:p.x2,y2:p.y2,z0:p.z0,z1:p.z1,z2:p.z2,mx:p.mx,my:p.my,mz:p.mz,r:p.r,ri:p.ri,open:p.open,sa:p.sa,sw:p.sw,cr:p.cr,lay:p.lay,ft:p.ft,fd:p.fd,geometryType:p.geometryType,
    progress:pr&&pr.total>0?pr:null,...liveKeys(c,lm,pr),draft:false,draft_doc:srcOf(c).doc,work:workOf?workOf(c):"",
    // What the 3D draws a member by: its rolled section, a truss or a lattice column, the base, the joint and the nodes of
    // the drawings — without them the exported scheme showed conventional sections, trusses as beams and no bolts.
    profile_name:String(c.profile_name||""),profile_standard:String(c.profile_standard||""),section_type:String(c.section_type||""),type_key:String(c.type_key||""),
    truss:c.truss||undefined,column:c.column||undefined,base:c.base||undefined,rotation_deg:num(c.rotation_deg)||undefined,steel:c.steel||undefined,joint:c.joint||undefined,drill:Array.isArray(c.drill)?c.drill:undefined,cuts:Array.isArray(c.cuts?.rows)?c.cuts:undefined,parts:Array.isArray(c.parts?.rows)?c.parts:undefined,plates:Array.isArray(c.plates?.rows)||Array.isArray(c.plates?.gussets)?c.plates:undefined,place:Array.isArray(c.place?.rows)?c.place:undefined,bevels:Array.isArray(c.bevels?.rows)?c.bevels:undefined,cross:c.cross||undefined,section_cross:c.section_cross?true:undefined,flat:c.flat||undefined,nodes:c.nodes||undefined,
    // How fully the drawings determined it and its section: the exported page shows the same pale «предварительно».
    preliminary:isPreliminary(c)||undefined,instance_status:INSTANCE_STATUS[c.instance_status]?String(c.instance_status):undefined,
    instance_reasons:Array.isArray(c.instance_reasons)&&c.instance_reasons.length?c.instance_reasons.map(String).slice(0,5):undefined,source_section:sectionOfRecord(c),kmd:c.kmd_mark||c.kmd_file?1:undefined,kmd_of:c.kmd_of?String(c.kmd_of):undefined,source_sheet:srcOf(c).sheet||undefined,source_file:srcOf(c).file||undefined,
    param_sources:c.param_sources&&typeof c.param_sources==="object"?c.param_sources:undefined,
    // The card in plain words of the exported page (src/scheme-element-card.js): what a new analysis gives after an edit,
    // what to check, an element placed by hand.
    pdf_new:c.pdf_new&&typeof c.pdf_new==="object"?c.pdf_new:undefined,check_note:c.check_note?String(c.check_note):undefined,manual:c.import_batch||c.ft==="porch_part"?undefined:true,
    engineer_confirmed:c.engineer_confirmed&&typeof c.engineer_confirmed==="object"?c.engineer_confirmed:undefined,engineer_edited:c.engineer_edited?true:undefined,
    // The top of the card as in the report of 21.10.2026: the day of mounting, the sheet, the mass of the КМД.
    status_date:day.date||undefined,status_more:day.more||undefined,sheet:sheetOfRecord(c)||undefined,mass_kmd:markMass(c,lm)||undefined}
 }
 async function exportSchemeData(){
  await loadMountDays();
  // (a member whose work type is no longer in the object — deleted or its id left from an old placement — goes as
  // «Без вида работ», not as «Вид работ 12» that the object has not: the engineer, 06.11.2026 «почему выводятся виды
  // работ которых нет?»)
  // Only the work types the scheme is on for («Нужна монтажная схема»), as the list «Вид работ» of the program: a member
  // whose mark is also listed under another work type of the object (delivery, painting — the same mark name) went to
  // the filter as that work type, which has no scheme (the engineer, 06.11.2026: «так и показывает лишние виды работ»).
  // Such a member goes to the scheme work type its mark name has there, or to the only one when there is one.
  const liveWorks=new Map(enabledWorks().map(w=>[w.id,{...w.data,work_type:w.name,project_code:w.code}])),onlyWork=liveWorks.size===1?[...liveWorks.keys()][0]:"",
   workOf=c=>{const w=recordWorkId(c);if(w&&liveWorks.has(w))return w;const named=(marksByName.get(norm(c?.mark))||[]).map(m=>String(m.work_type_id||"")).filter(id=>liveWorks.has(id));return named.length&&named.every(id=>id===named[0])?named[0]:onlyWork};
  const list=records().map(c=>schemeElement(c,workOf));
  if(!list.length)return null;
  const counts=new Map();for(const c of list){const g=counts.get(c.scheme_group)||{key:c.scheme_group,label:recordMarkGroup(records().find(r=>String(r.id)===c.id)).label,count:0};g.count++;counts.set(c.scheme_group,g)}
  // All the work types together: the exported page can show each apart, as the scheme does.
  const workCounts=new Map();for(const c of list){const w=workCounts.get(c.work)||{id:c.work,label:c.work?String(liveWorks.get(c.work).work_type||"Без названия")+([liveWorks.get(c.work).project_code,liveWorks.get(c.work).project_code_2].filter(x=>String(x||"").trim()).map(x=>" · "+x).join("")):"Без вида работ",count:0};w.count++;workCounts.set(c.work,w)}
  const currentWork=frameMode?null:enabledWorks().find(w=>w.id===activeWorkId);
  // The register of each work type on the scheme — its marks, pieces and pieces mounted: the exported page counts «По
  // ведомости марок» only of the layers switched on (КМД on — the КМД marks; 13.12.2026 «почему 49021 марка? если кмд включен?»)
  const reg=[...workCounts.values()].filter(w=>w.id).map(w=>{const ms=marks.filter(m=>String(m.work_type_id||"")===w.id).map(markProgress).filter(x=>x&&x.total>0);
   return{id:w.id,marks:ms.length,total:ms.reduce((a,x)=>a+x.total,0),mounted:ms.reduce((a,x)=>a+x.mounted,0)}});
  // (снимки узлов с листов чертежей, уже сделанные, — в выгрузку и отчёт: страница «Узлы и стыки» показывает их там же, 1.12.140)
  let nodeCrops=null;try{nodeCrops=await irProject.ai?.invoke?.("ai-documents:node-crops",{objectId:oid})||null}catch(_error){nodeCrops=null}
  // (the specifications of the КМ of these work types — the page «Ведомость металла» of the exported scheme and the report)
  let specs=[];try{const all=await irProject.ai?.invoke?.("ai-documents:specs-km"),nc=v=>String(v||"").replace(/\s+/g,"").replace(/[.\-–_]/g,"").toUpperCase(),labs=[...workCounts.values()].map(w=>nc(w.label));
   // (all of them: the 3D finds the one of each work type — by the code in its name, the files or the volume of its sheets)
   specs=Array.isArray(all)?all:[];void labs}catch(_error){specs=[]}
  // (the sections switched off on the scheme of the program — off in the exported scheme and the report too, 03.12.2026)
  let secOff=[];try{const v=JSON.parse(localStorage.getItem("irSecOff:"+oid)||"[]");secOff=Array.isArray(v)?v.map(String):[]}catch(_e){secOff=[]}
  return{objectId:oid,chronicle:chronRow?chronicleDays():null,nodeCrops,specs,porchMade,trimFixes:trimFixes(),removedTrims:removedTrimsNow(),secOff,object:{name:String(object.name||object.title||""),short:String(object.short_name||""),address:String(object.address||"")},title:activeGroup()?.label||"Все",
    axesX:[...axesX],axesY:[...axesY],spanX,spanY,gridDirX,gridDirY,gridX:Object.fromEntries(axisXPos),gridY:Object.fromEntries(axisYPos),background:currentBackground(),
    elements:list,groups:[...counts.values()].sort((a,b)=>b.count-a.count),summary:statusCounts(),reg,
    work:frameMode?(workCounts.size>1?"Все виды работ":""):currentWork?currentWork.name+(currentWork.code?" · "+currentWork.code:""):"",works:frameMode&&workCounts.size>1?[...workCounts.values()].sort((a,b)=>b.count-a.count):[]}
 }
 async function exportSchemeHtml(btn){
  if(!btn||btn.dataset.busy)return;
  // (the row above the scheme, variant «3А», the engineer 01.01.2027: one press; the model built for the link already is
  // taken — not built for minutes once more; a word on the button instead of a window when all is well)
  const say=t=>{const b=document.getElementById("schemeExportHtml")||btn;b.dataset.busy="1";b.disabled=true;b.textContent=t};
  let done="";
  say("Готовлю…");
  try{
   if(!window.irSchemeHtmlExport&&typeof window.irLazy==="function")await window.irLazy("scheme").catch(()=>null);
   if(!window.irSchemeHtmlExport){alert("Выгрузка схемы в HTML недоступна — обновите программу.");return}
   const data=await exportSchemeData();
   if(!data){alert("На схеме нет элементов для выгрузки.");return}
   // (the file with the ready model — opens in seconds, not built for minutes: the engineer 26.12.2026 «а вот я скачал когда
   // схему в html» — «Сделай»; the button counts the per cent; a link being built is waited for, one model at a time; the
   // views of nodes left out as in the link — they are shown only by the page «Узлы и стыки», which no button opens since
   // 1.12.569, and the file stays under 10 MB of WhatsApp: ИР-71535 7,3 → 9,9 MB with the model)
   let html=await window.irSchemeHtmlExport.build(data);
   const b=await window.irSchemeBake(html,{data,kept:true,say:p=>say("Готовлю… "+(p||0)+" %")}).catch(()=>null);
   if(b?.html)html=b.html;
   say("Сохранение…");
   const saved=await window.irSchemeHtmlExport.save(data,html);
   if(saved){done=String(saved);
    const bad=[b?.baked?"":"Готовая модель не собралась — файл построит схему сам при открытии, это несколько минут.",b?.same?.ok===false?b.same.text.replace(/по ссылке/g,"в файле"):""].filter(Boolean);
    if(bad.length)alert("Монтажная схема сохранена:\n"+saved+"\n\n⚠ "+bad.join("\n"))}
  }catch(error){alert("Не удалось выгрузить схему: "+(typeof irErrText==="function"?irErrText(error):String(error?.message||error)))}
  finally{const b=document.getElementById("schemeExportHtml")||btn;for(const x of new Set([b,btn])){delete x.dataset.busy;if(!x.hasAttribute("data-access-lock"))x.disabled=false;x.textContent="Скачать файл"}
   if(done){b.title="Сохранён: "+done;flashButton(b,"✓ Файл сохранён","Скачать файл")}}
 }
 // A word on a button for a moment after the press («✓ Скопирована»), then its own name again.
 function flashButton(b,text,name){if(!b)return;b.textContent=text;b.classList.add("done");setTimeout(()=>{b.classList.remove("done");if(!b.dataset.busy)b.textContent=name;paintLink()},2500)}
 async function copyText(text){
  let ok=false;try{ok=await irProject.ai.invoke("ai-settings:clipboard-write",{text})===true}catch(_e){ok=false}
  if(!ok)try{await navigator.clipboard.writeText(text);ok=true}catch(_e){ok=false}
  return ok
 }
 // The link of the scheme: its address kept on this computer too — copied with no connection as well. {url,link,error}
 async function schemeLinkInfo(){
  const k=autoLinkKey(oid)+".url";let info=null,why="";
  try{info=await irProject.ai.invoke("ai-settings:server-report-link",{objectId:oid,kind:"scheme"})}catch(error){why=String(error?.message||error)}
  why=why||String(info?.error||"");
  if(info?.link?.url){try{localStorage.setItem(k,info.link.url)}catch(_e){}return{url:info.link.url,link:info.link,error:""}}
  if(info&&!why){try{localStorage.removeItem(k)}catch(_e){}return{url:"",error:""}}
  let url="";try{url=localStorage.getItem(k)||""}catch(_e){}
  return{url,link:url?{url}:null,error:why||"нет ответа сервера"}
 }
 // The montage scheme by a link (the engineer, 11.11.2026 «как получить ссылку на монтажную схему?» — «добавь»): the page
 // of the file goes to the company's server (src/report-links.js, kind "scheme" — a link of its own per object, the
 // report's link apart). The row «3А» (the engineer 01.01.2027): the link made already — its address copied at once, what
 // opens by it now is written at the left of the row (the address never changes, the scheme at it refreshes itself); no
 // link yet — the button makes it, and the address is copied when the page with the ready model is at it (the engineer
 // 27.12.2026 «сразу захожу по ссылке, а загружено только 80 процентов»).
 async function shareSchemeLink(btn){
  if(linkClickWait)return;linkClickWait=true;
  const now=()=>document.getElementById("schemeShareLink")||btn;
  try{
   const li=await schemeLinkInfo();
   if(li.url){
    if(await copyText(li.url))flashButton(now(),"✓ Скопирована","Скопировать ссылку");else alert("Ссылка на монтажную схему:\n"+li.url);
    if(!autoLinkBusy&&!bakingSig)setTimeout(autoLinkNow,0);
    return
   }
   if(li.error)throw new Error(li.error);
   if(!window.irSchemeHtmlExport&&typeof window.irLazy==="function")await window.irLazy("scheme").catch(()=>null);
   if(!window.irSchemeHtmlExport){alert("Выгрузка схемы недоступна — обновите программу.");return}
   autoLinkMark("…","Делаю ссылку на схему");
   const data=await exportSchemeData();
   if(!data){autoLinkMark("","На схеме нет элементов для ссылки",false,{none:true});alert("На схеме нет элементов для ссылки.");return}
   const html=await window.irSchemeHtmlExport.build(data),sig=await schemeDigest(data);
   // (the first link of the object — sent as it is to get its address, then once more with the ready model)
   const r=await irProject.ai.invoke("ai-settings:server-report-share",{objectId:data.objectId,objectName:data.object.name,label:data.object.short||data.object.name,title:"Монтажная схема, "+(data.object.name||"Объект"),html,kind:"scheme"});
   if(!r?.link?.url)throw new Error("сервер не вернул ссылку");
   try{localStorage.setItem(autoLinkKey(data.objectId)+".url",r.link.url);localStorage.setItem(autoLinkKey(data.objectId),sig);localStorage.setItem(autoLinkKey(data.objectId)+".at",new Date().toISOString())}catch(_e){}
   autoLinkBusy=true;try{await sendLink(data,html,sig)}finally{if(!bakingSig)autoLinkBusy=false}
   if(await copyText(r.link.url))flashButton(now(),"✓ Скопирована","Скопировать ссылку");else alert("Ссылка на монтажную схему:\n"+r.link.url)
  }catch(error){const why=(typeof irErrText==="function"?irErrText(error?.message||error):String(error?.message||error));autoLinkMark("⚠","Не удалось сделать ссылку: "+why,false,{fail:why});alert("Не удалось сделать ссылку: "+why)}
  finally{linkClickWait=false;paintLink()}
 }
 // «QR-код»: the window of the link — the code for a phone, the address, open, delete (src/object-export-html.js).
 async function openSchemeQr(btn){
  if(btn?.dataset.busy)return;if(btn)btn.dataset.busy="1";
  try{
   const li=await schemeLinkInfo();
   if(!li.url){alert(li.error?"Не удалось получить ссылку: "+(typeof irErrText==="function"?irErrText(li.error):li.error):"Ссылки на схему ещё нет. Нажмите «Сделать ссылку», после этого появится и QR-код.");return}
   if(typeof window.irReportLinkDialog!=="function"&&typeof window.irLazy==="function")await window.irLazy("export").catch(()=>null);
   if(typeof window.irReportLinkDialog!=="function"){alert("Ссылка на монтажную схему:\n"+li.url);return}
   window.irReportLinkDialog(oid,{link:li.link,state:linkState(),same:autoLinkLast?.[2]?.same?.ok===false?autoLinkLast[2].same:null,gone:()=>{for(const k of["",".at",".url",".baked",".same",".print",".tried",".printTried"])try{localStorage.removeItem(autoLinkKey(oid)+k)}catch(_e){}autoLinkMark("","Ссылка удалена",false,{none:true})}},"scheme")
  }catch(error){alert("Не удалось открыть QR-код: "+(typeof irErrText==="function"?irErrText(error?.message||error):String(error?.message||error)))}
  finally{if(btn)delete btn.dataset.busy}
 }
 // The scheme link keeps itself fresh (the engineer, 18.11.2026 «как нам сделать так чтобы я тебе постоянно не загружал схему»
 // — «по ссылке она автоматически сама обновлялась, а ты оттуда брал»): once the object has a scheme link («🔗 Ссылка»), the
 // whole scheme (all work types, the general view) goes to the same address by itself a minute after the scheme changed —
 // a placement, an edit, a status. Nothing is sent when nothing changed (a digest of the members and the grid), when no link
 // was made, when not signed in; no window, no message — the manual button shows the dialog as before.
 let autoLinkTimer=0,autoLinkBusy=false,linkClickWait=false;
 const AUTO_LINK_WAIT=60e3,autoLinkKey=id=>"ir-scheme-autolink."+id;
 // (the code of the 3D in it — a pack of schemes sends the link again: the hard rule of the engineer 27.12.2026 «СХЕМА
 // ДОЛЖНА БЫТЬ ОДНА И ТАЖЕ!», the link kept the 3D of the pack before until the members changed)
 async function schemeDigest(data){
  let code="";try{code=window.irSchemeHtmlExport?.codeSig?await window.irSchemeHtmlExport.codeSig():""}catch(_e){code=""}
  // (the engineer's trims — pulled, cut, deleted — are not in the members: with them the link goes again after such an edit)
  const text=JSON.stringify({e:data.elements,x:data.gridX,y:data.gridY,w:data.works,c:code,t:data.trimFixes,r:data.removedTrims,p:data.porchMade,h:data.chronicle});
  try{const h=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(text));return [...new Uint8Array(h)].map(b=>b.toString(16).padStart(2,"0")).join("")}
  catch(_e){let a=0;for(let i=0;i<text.length;i++)a=(a*31+text.charCodeAt(i))|0;return text.length+":"+a}
 }
 // (the module of the HTML page is loaded with the 3D, after the first drawing — not asked here, 1.12.221 never started:
 // the engineer, 18.11.2026 «ничего нет там»; it is loaded when the timer comes)
 const autoLinkOk=()=>frameMode&&activeScheme==="all"&&typeof irProject!=="undefined"&&Boolean(irProject?.ai?.invoke);
 // (one timer at a time, not put off by each drawing: the scheme draws itself anew often — a timer moved at each drawing
 // may never come; the first check 5 s after the scheme opened; the mark on the button put back after the drawing)
 let autoLinkFirst=true,autoLinkLast=null;
 // (the scheme built beforehand out of sight — src/scheme-prebuild.js — sends no link: the window goes the moment its model
 // is on the disk, the link goes when the engineer opens the scheme)
 const prebuildWin=(()=>{try{return/[?&]detached=prebuild(&|$)/.test(window.top.location.search)}catch(_e){return false}})();
 function autoLinkLater(){
  if(prebuildWin)return;
  if(autoLinkLast)setTimeout(()=>autoLinkMark(autoLinkLast[0],autoLinkLast[1],true),0);else setTimeout(paintLink,0);
  if(autoLinkTimer||!autoLinkOk())return;
  autoLinkTimer=setTimeout(()=>{autoLinkTimer=0;autoLinkNow()},autoLinkFirst?5e3:AUTO_LINK_WAIT);autoLinkFirst=false
 }
 // The page of the link sent once more with the model built once (the engineer 26.12.2026 «Сразу готовую вывести
 // сможем?»): the program opens the page out of sight, its 3D builds and packs the model (ai-settings:scheme-bake), the model
 // goes into the page — a viewer's computer takes it instead of building for minutes; a phone and another set of sections
 // shown build as before. Sent only while the scheme is still the one sent (a change since — the next sending bakes anew).
 // (a newer scheme sent while one is baking — the main process closes the older window, that answer is dropped)
 let bakingSig="";
 // One sending of the link, with the ready model (the engineer 26.12.2026 «какая быстрая ссылка блин», «сделай нормально»,
 // «да делай так»: the link went first without the model and a second time minutes later — the page he opened in between
 // was built anew): the model is built first, the button «🔗 Ссылка» shows its per cent (ai-settings:scheme-bake-status),
 // then the page goes once and the button gets ✓. The model not built — the page goes without it, the button says so.
 // (a newer scheme sent while one is building — the main process closes the older window, the older one is dropped)
 // The ready model put into a page of the scheme — the link, the file of the «HTML» button, the report of the object (the
 // engineer 26.12.2026 «Сразу готовую вывести сможем?», «а вот я скачал когда схему в html» — «Сделай»): the program
 // builds the page out of sight (ai-settings:scheme-bake), the model goes into it, the page opens it instead of building
 // for minutes. o.say(pct,text) — how far; o.live() false — a newer page asked, this one dropped (null); o.keepCrops —
 // the views of nodes stay in the page (a file opened from the disk has no server to ask them from). The model not built —
 // the page as it was ({baked:false}).
 let fileBaking=false;
 let bakeLater=false;
 async function bakeHtml(html,o){
  o=o||{};const kept=o.ready&&o.ready.data&&o.ready.key?o.ready:null,say=typeof o.say==="function"?o.say:()=>{},live=typeof o.live==="function"?o.live:()=>true;
  let r=kept;
  if(!r){let stop=false;
  const tick=(async()=>{while(!stop){await new Promise(ok=>setTimeout(ok,2000));if(stop||!live())break;
   const st=await irProject.ai.invoke("ai-settings:scheme-bake-status").catch(()=>null);if(stop||!live())break;if(st)say(st.pct||0,st.text||"")}})();
  try{r=await irProject.ai.invoke("ai-settings:scheme-bake",{html})}catch(_e){r=null}finally{stop=true}
  await tick.catch(()=>{})}
  if(!live())return null;
  // (the scheme being placed by the rules — the model of the link after it, from the scheme as it comes out: the engineer
  // 02.01.2027 «вот идет загрузка ссылки и обновление, в итоге висит и то, и это»)
  if(r?.later){bakeLater=true;return null}
  if(r?.error)try{console.warn("bakeHtml",r.error)}catch(_e){}
  let out=html,baked=false,decIn=false;
  const brDec=()=>fetch(new URL("vendor/brotli/decode.js",document.baseURI)).then(x=>x.ok?x.text():"").catch(()=>"").then(t=>t&&!/<\/script/i.test(t)&&/window\.irBrotliDecode=/.test(t)?t:"");
  if(r?.data&&r.key){
   const esc=t=>String(t).replace(/&/g,"&amp;").replace(/"/g,"&quot;"),pk=html.indexOf('id="ir-pack"'),at=pk>0?html.lastIndexOf("<script",pk):html.lastIndexOf("</body>");
   // (the model made lighter without loss — brotli, src/scheme-model-pack.js — goes with its decoder; no decoder — the
   // model as the page packed it; the engineer 26.12.2026 «все сжать можно без потери качества?»)
   let model=r.data,enc="",dec="";
   // ("br2" — also without the normals three.js gives back itself: src/scheme-model-pack.js dropNormals, 01.01.2027)
   if(r.enc==="br1"||r.enc==="br2"){dec=await brDec();if(dec)enc=r.enc;else model=r.gz||""}
   if(at>0&&model){out=html.slice(0,at)+(dec?"<script>"+dec+"</script>":"")+'<script type="application/octet-stream" id="ir-model"'+(enc?' data-enc="'+enc+'"':"")+' data-key="'+esc(r.key)+'">'+model+"</script>"+html.slice(at);baked=true;decIn=Boolean(dec)
    // (the picture of the building made with the model, over the 3D until its first picture — the page shows it as soon as
    // it comes, the 3D is made under it: the engineer 27.12.2026 «Сделай» on «сразу показывать картинку здания»)
    const st='<div id="stage3d"></div>',si=out.indexOf(st);
    if(si>0&&/^data:image\/(webp|jpeg);base64,[A-Za-z0-9+/=]+$/.test(String(r.poster||""))){const bg=/^#[0-9a-f]{6}$/i.test(String(r.bg||""))?r.bg:"#dbe6f1";
     out=out.slice(0,si)+'<style>#irPoster{position:absolute;inset:0;width:100%;height:100%;object-fit:contain;z-index:1;pointer-events:none}html.dark #irPoster{display:none}</style><div id="stage3d"><img id="irPoster" alt="" src="'+r.poster+'" style="background:'+bg+'"></div>'+out.slice(si+st.length)}}}
  // The data of the page lighter (the engineer 26.12.2026 «да»): the views of nodes from the sheets are asked from the
  // server when a node is opened (the link; a file keeps them), the rest packed by brotli (ai-settings:scheme-pack-light);
  // not done — as it was.
  try{
   const tag='<script type="application/octet-stream" id="ir-pack">',p0=out.indexOf(tag),e0=p0>0?out.indexOf("</script>",p0+tag.length):-1;
   if(p0>0&&e0>0){
    const lt=await irProject.ai.invoke("ai-settings:scheme-pack-light",{packed:out.slice(p0+tag.length,e0),keepCrops:o.keepCrops===true}).catch(()=>null);
    const dec2=lt?.data&&lt.enc==="br1"?(decIn?"":await brDec()):"";
    if(lt?.data&&lt.enc==="br1"&&(decIn||dec2))out=out.slice(0,p0)+(decIn?"":"<script>"+dec2+"</script>")+'<script type="application/octet-stream" id="ir-pack" data-enc="br1">'+lt.data+out.slice(e0)
   }
  }catch(_e){}
  return{html:out,baked,raw:baked?r:null,error:String(r?.error||""),print:r?.print&&typeof r.print==="object"?r.print:null}
 }
 // The model built last, kept for the object — in the window and on the disk (IndexedDB): the file «Скачать файл» and a
 // link that did not go take it instead of building it once more (the engineer 29.12.2026 «а то тяжко»). Taken only for
 // the same digest and the same sections shown; the page itself takes a model only under its own key (mcEntryKey).
 const BAKE_DB="ir-scheme-bake",BAKE_ST="b";let bakeKept=null;
 const bakeSec=data=>JSON.stringify([...(data?.secOff||[])].sort());
 const bakeStore=(mode,f)=>new Promise(ok=>{let q;try{q=indexedDB.open(BAKE_DB,1)}catch(_e){ok(null);return}
  q.onupgradeneeded=()=>q.result.createObjectStore(BAKE_ST);q.onerror=()=>ok(null);q.onblocked=()=>ok(null);
  q.onsuccess=()=>{const db=q.result;try{const t=db.transaction(BAKE_ST,mode),x=f(t.objectStore(BAKE_ST));t.oncomplete=()=>{db.close();ok(x?.result||null)};t.onerror=t.onabort=()=>{db.close();ok(null)}}catch(_e){try{db.close()}catch(_x){}ok(null)}}});
 async function keepBake(data,sig,raw){
  if(!raw?.data||!raw.key||!sig)return;
  const {gz,...r}=raw;bakeKept={id:String(data.objectId),sig,sec:bakeSec(data),r:r.enc==="br1"||r.enc==="br2"?r:{...r,gz}};
  await bakeStore("readwrite",st=>st.put(bakeKept,bakeKept.id))
 }
 async function takeBake(data,sig){
  const id=String(data.objectId),fit=k=>k&&k.id===id&&k.sig===sig&&k.sec===bakeSec(data)?k.r:null;
  return fit(bakeKept)||fit(await bakeStore("readonly",st=>st.get(id)))
 }
 // One scheme everywhere (the hard rule of the engineer 27.12.2026 «СДЕЛАЙ ЖЕСТКОЕ ПРАВИЛО, ЧТО В СХЕМЕ ЧТО ПО ССЫЛКЕ, ЧТО
 // В ВЫГРУЗКЕ. СХЕМА ДОЛЖНА БЫТЬ ОДНА И ТАЖЕ!»): the model of the page built out of sight compared with the model of this
 // window, member by member (modelPrint in scheme-three-view.js); the members that differ named on the button «🔗 Ссылка»
 // and kept for the next look. {ok, text, diff:[ids]}; ok null — not compared (and why).
 let pagePrint=null;
 // (the link sent, the comparison not made — sections switched off in the window, the window still building —: made again
 // with the kept print of the page, without sending the link once more)
 function sameAgain(data,sig,same){
  if(same&&same.ok===true)return same;
  let pp=pagePrint;if(!pp||pp.sig!==sig)try{pp=JSON.parse(localStorage.getItem(autoLinkKey(data.objectId)+".print")||"null")}catch(_e){pp=null}
  if(!pp||pp.sig!==sig||!pp.print)return same;
  const s2=printCompare(pp.print,data);
  const out={sig,ok:s2.ok,text:s2.text};try{localStorage.setItem(autoLinkKey(data.objectId)+".same",JSON.stringify(out))}catch(_e){}
  return out
 }
 // (the window's model changed in place since it was built whole — a member changed by the placement by the rules, added,
 // renamed — or taken from the disk, and the page of the link, always built whole, differs from it: the window builds its
 // scheme whole once more and compares again; only what still differs is said — the engineer 02.01.2027 «по ссылке
 // отличается от программы элементов: 166 (П88-1 04/И, П89-1 05/И …)»)
 let wholeSig="";
 async function wholeAgain(data,sig){
  const v=window.irThreeSchemeView;let mine=null;try{mine=v?.modelPrint?.()||null}catch(_e){mine=null}
  if(!mine||wholeSig===sig||!(mine.local||/^(disk|link|server)/.test(String(mine.from||""))))return;
  wholeSig=sig;if(!v.fullRebuild||!v.fullRebuild())return;
  autoLinkMark("…","Схема в окне собиралась по частям — перестраиваю её целиком для сверки со ссылкой",false);
  for(let i=0;i<900;i++){await new Promise(ok=>setTimeout(ok,2000));let m=null;try{m=v.modelPrint()}catch(_e){}if(m&&!m.local&&!/^(disk|link|server)/.test(String(m.from||"")))break}
  const same=sameAgain(data,sig,null);
  autoLinkMark(same&&same.ok===false?"⚠":"✓","Схема по ссылке отправлена"+autoLinkWhen(data.objectId)+(same?". "+same.text:""),false,{same})
 }
 // (what differs, written for finding the fault on the engineer's computer without asking him — <userData>/diag/
 // scheme-diff-<object>.json: for the first members that differ, the part of the print (the pieces, «|d» the details of the
 // nodes, «|b» the bolts) in the window and in the page, the fields of the record the page does not get, the record and
 // what the page got; the engineer 02.01.2027 «что за бред», «как это все задолбало»)
 function diffNote(data,mine,page,diff){
  try{const rec=new Map(records().map(c=>[String(c.id),c])),ex=new Map((data?.elements||[]).map(e=>[String(e.id),e]));
   const items=diff.slice(0,40).map(id=>{const r=rec.get(id)||null,e=ex.get(id)||null;
    return{id,mark:String(e?.mark||r?.mark||""),win:mine.per?.[id]||null,page:page.per?.[id]||null,miss:r?Object.keys(r).filter(k=>r[k]!=null&&r[k]!==""&&!(e&&k in e)):[],rec:r,exp:e}});
   const text=JSON.stringify({at:new Date().toISOString(),object:String(data?.objectId||""),code:mine.code,codePage:page.code,sec:mine.sec,n:diff.length,win:{n:mine.n,bolts:mine.bolts,h:mine.h,from:mine.from,local:mine.local},page:{n:page.n,bolts:page.bolts,h:page.h},ids:diff.slice(0,2000),items});
   irProject.ai.invoke("ai-settings:diag-write",{name:"scheme-diff-"+String(data?.objectId||"x").replace(/[^a-z0-9-]/gi,"")+".json",text}).catch(()=>{})}catch(_e){}
 }
 function printCompare(page,data){
  let mine=null;try{mine=window.irThreeSchemeView?.modelPrint?.()||null}catch(_e){mine=null}
  if(!page)return{ok:null,text:"сверка с программой не сделана: страница ссылки не дала модель"};
  if(!mine)return{ok:null,text:"сверка с программой не сделана: схема в окне ещё строится"};
  // (the key of the code is not compared: in the window the libraries of sections, fasteners and joints are read from the
  // base, in the page they are written into it — the key never matched, and the window was said «on the former code»
  // while it was on the same, the engineer 27.12.2026 «???»; a different code shows as different elements)
  const secName=k=>k?"выключены "+k.split(",").join(", "):"все разделы включены";
  if(mine.sec!==page.sec)return{ok:null,text:"сверка с программой не сделана: в окне "+secName(mine.sec)+", по ссылке "+secName(page.sec)+(mine.sec?" — включите "+mine.sec.split(",").join(", ")+" в окне, сверка пройдёт сама":"")};
  const a=mine.per||{},b=page.per||{},ids=new Set([...Object.keys(a),...Object.keys(b)]),diff=[];
  for(const id of ids)if(a[id]!==b[id])diff.push(id);
  if(!diff.length)return{ok:true,text:"сверка: по ссылке та же модель, что в программе — элементов "+mine.n+", болтов "+mine.bolts+", отличий 0",diff};
  diffNote(data,mine,page,diff);
  const byId=new Map((data?.elements||[]).map(e=>[String(e.id),e])),name=id=>{const e=byId.get(id);if(!e)return"№"+id;const ax=[e.axisX,e.axisY].filter(Boolean).map(a=>(window.irSchemeElementCard?.axName||String)(a)).join("/");return String(e.mark||"элемент")+(ax?" "+ax:"")};
  const shown=[...new Set(diff.slice(0,40).map(name))].slice(0,6).join(", ");
  try{console.warn("IR Project: scheme of the link differs from the program",diff.slice(0,200))}catch(_e){}
  return{ok:false,text:"по ссылке отличается от программы элементов: "+diff.length+" ("+shown+(diff.length>6?" …":"")+")",diff}
 }
 // (the report of the object asks it — src/object-export-html.js)
 window.irSchemeBake=async(html,o)=>{while(bakingSig||fileBaking){if(bakingSig&&o?.say)o.say(parseInt(autoLinkLast?.[0],10)||0,"");await new Promise(ok=>setTimeout(ok,1500))}fileBaking=true;try{const sig=o?.kept&&o.data?await schemeDigest(o.data):"",b=await bakeHtml(html,{...o,ready:sig?await takeBake(o.data,sig):null});if(sig&&b?.raw)await keepBake(o.data,sig,b.raw);if(b&&b.baked)b.same=printCompare(b.print,o?.data);return b}finally{fileBaking=false}};
 // The ready models of the other sets of sections beside the link (the engineer 02.01.2027 «Да, сделать» on «Положить в
 // ссылку готовые модели для КМ+КМД, КМ+АР и всех разделов?», «Да, правь сервер»): after the link went with its model, the
 // program opens that page out of sight once more, switches the sections there as a viewer's click does, packs each model
 // built and puts them to the record of the link on the server (ai-settings:scheme-bake-more); a viewer's click of a
 // section then downloads the ready model instead of building minutes. Once for a scheme (…".more" = its digest); the
 // scheme being placed by the rules or the link made anew — later.
 let linkMore="",moreSig="";
 const MORE_SETS=[["АР"],["КМД"],[],["КМД","АР"]];
 async function bakeMore(data,html,sig){
  const id=data?.objectId;if(!id||!html||!sig||moreSig===sig)return;
  try{if(localStorage.getItem(autoLinkKey(id)+".more")===sig)return}catch(_e){}
  // (at most three tries for a scheme that does not come out — not a window out of sight every minute)
  let tries=0;try{const t=String(localStorage.getItem(autoLinkKey(id)+".moreTry")||"").split("|");tries=t[0]===sig?Number(t[1])||0:0}catch(_e){}
  if(tries>=3)return;
  const own=JSON.stringify([...(data.secOff||[])].map(String).filter(k=>k==="КМ"||k==="КМД"||k==="АР").sort());
  const sets=MORE_SETS.filter(a=>JSON.stringify([...a].sort())!==own);
  moreSig=sig;linkMore="готовлю модели других разделов";paintLink();
  let r=null;
  try{r=await irProject.ai.invoke("ai-settings:scheme-bake-more",{html,objectId:id,sets})}catch(e){r={error:String(e?.message||e)}}
  finally{if(moreSig===sig)moreSig=""}
  if(r?.later){linkMore="";paintLink();autoLinkLater();return}
  try{localStorage.setItem(autoLinkKey(id)+".moreTry",sig+"|"+(tries+1))}catch(_e){}
  if(r?.error){linkMore="модели других разделов не готовы: "+(typeof irErrText==="function"?irErrText(r.error):r.error);try{console.warn("bakeMore",r.error)}catch(_e){}paintLink();return}
  try{localStorage.setItem(autoLinkKey(id)+".more",sig)}catch(_e){}
  linkMore=r?.n?"готовы модели других разделов: "+r.n:"";paintLink()
 }
 async function sendLink(data,html,sig){
  const id=data?.objectId;if(!id||!html||!sig)return null;
  while(fileBaking)await new Promise(ok=>setTimeout(ok,1500));
  bakingSig=sig;
  try{
   const say=(p,t)=>autoLinkMark(p?p+" %":"…","Собираю схему для ссылки"+(p?" — "+p+" %":"")+(t?" · "+t:"")+". Ссылка уйдёт один раз, сразу с готовой моделью, и будет открываться за секунды");
   say(0,"");
   bakeLater=false;
   const ready=await takeBake(data,sig),b=await bakeHtml(html,ready?{ready,say,live:()=>bakingSig===sig}:{say,live:()=>bakingSig===sig});
   if(!b&&bakeLater){bakeLater=false;autoLinkMark("…","Схема расставляется по новым правилам — ссылка уйдёт после этого, с новой схемой");autoLinkLater();return null}
   if(!b||bakingSig!==sig)return null;
   if(b.raw&&b.raw!==ready)await keepBake(data,sig,b.raw);
   const out=b.html,baked=b.baked;
   autoLinkMark("…","Отправляю схему по ссылке"+(baked?" с готовой моделью":"")+"…");
   const res=await irProject.ai.invoke("ai-settings:server-report-share",{objectId:id,objectName:data.object.name,label:data.object.short||data.object.name,title:"Монтажная схема, "+(data.object.name||"Объект"),html:out,kind:"scheme"});
   const same=printCompare(b.print,data);
   if(same.ok===false)setTimeout(()=>{wholeAgain(data,sig).catch(()=>{})},0);
   pagePrint={sig,print:b.print};try{localStorage.setItem(autoLinkKey(id)+".print",JSON.stringify(pagePrint))}catch(_e){}
   try{localStorage.setItem(autoLinkKey(id),sig);localStorage.setItem(autoLinkKey(id)+".at",new Date().toISOString());localStorage.setItem(autoLinkKey(id)+".baked",baked?sig:"");localStorage.setItem(autoLinkKey(id)+".same",JSON.stringify({sig,ok:same.ok,text:same.text}))}catch(_e){}
   autoLinkMark(same.ok===false?"⚠":"✓",(baked?"Схема по ссылке обновлена, с готовой моделью — открывается за секунды":"Схема по ссылке обновлена, но готовая модель не собралась — по ссылке схема строится сама, несколько минут")+autoLinkWhen(id)+". "+same.text,false,{same,slow:!baked});
   if(baked&&res?.link)setTimeout(()=>{bakeMore(data,out,sig).catch(()=>{})},0);
   return res
  }finally{if(bakingSig===sig)bakingSig=""}
 }
 async function autoLinkNow(){
  // (unsaved edits of the mode of editing do not go to the link — after «Сохранить» it updates; a file or a report being
  // built with its model — the link after it)
  if(editStage||fileBaking){autoLinkLater();return}
  if(autoLinkBusy||!autoLinkOk()||!document.getElementById("schemeShareLink"))return;
  autoLinkBusy=true;
  try{
   if(!window.irSchemeHtmlExport&&typeof window.irLazy==="function")await window.irLazy("scheme").catch(()=>null);
   if(!window.irSchemeHtmlExport){autoLinkMark("⚠","Ссылка не обновилась сама: модуль выгрузки схемы не загрузился",false,{fail:"не загрузился модуль выгрузки"});return}
   const data=await exportSchemeData();if(!data)return;
   const sig=await schemeDigest(data);let last="";try{last=localStorage.getItem(autoLinkKey(data.objectId))||""}catch(_e){}
   if(last===sig){let same=null;try{same=JSON.parse(localStorage.getItem(autoLinkKey(data.objectId)+".same")||"null")}catch(_e){same=null}if(same&&same.sig!==sig)same=null;
    // (not compared yet — sections switched off in the window, the window still building —: compared again with the kept
    // print of the page, without sending the link once more)
    same=sameAgain(data,sig,same);
    if(same&&same.ok===false)setTimeout(()=>{wholeAgain(data,sig).catch(()=>{})},0);
    autoLinkMark(same&&same.ok===false?"⚠":"✓","Схема по ссылке отправлена с тех же данных и того же кода 3D"+autoLinkWhen(data.objectId)+(same?". "+same.text:""),false,{same});
    // (sent before the ready model was put into the link — once more with it)
    let baked="";try{baked=localStorage.getItem(autoLinkKey(data.objectId)+".baked")||""}catch(_e){}
    if(baked===sig&&bakingSig!==sig&&!moreSig&&localStorage.getItem(autoLinkKey(data.objectId)+".more")!==sig){const ready=await takeBake(data,sig);
     if(ready){const b=await bakeHtml(await window.irSchemeHtmlExport.build(data),{ready});if(b?.baked)bakeMore(data,b.html,sig).catch(()=>{})}}
    if(baked!==sig&&bakingSig!==sig&&!(localStorage.getItem(autoLinkKey(data.objectId)+".tried")===sig)){try{localStorage.setItem(autoLinkKey(data.objectId)+".tried",sig)}catch(_e){}
     await sendLink(data,await window.irSchemeHtmlExport.build(data),sig)}
    // (sent by 1.12.728: the print of the page was not kept, and its comparison said «on the former code» wrongly — sent
    // once more, to compare)
    else if(!same||same.ok!==true){let pp=null;try{pp=JSON.parse(localStorage.getItem(autoLinkKey(data.objectId)+".print")||"null")}catch(_e){pp=null}
     if((!pp||pp.sig!==sig)&&(!pagePrint||pagePrint.sig!==sig)&&bakingSig!==sig&&localStorage.getItem(autoLinkKey(data.objectId)+".printTried")!==sig){try{localStorage.setItem(autoLinkKey(data.objectId)+".printTried",sig)}catch(_e){}
      await sendLink(data,await window.irSchemeHtmlExport.build(data),sig)}}
    return}
   const info=await schemeLinkInfo();
   if(info.error)throw new Error(info.error);
   if(!info.link){autoLinkMark("","Ссылки на схему ещё нет — нажмите, чтобы сделать; потом она будет обновляться сама",false,{none:true});return}
   if(bakingSig===sig)return;
   await sendLink(data,await window.irSchemeHtmlExport.build(data),sig)
  }catch(error){
   // (the engineer sees why it did not go — on the button and in the log of the window; 18.11.2026 the link stayed old with no word why)
   const why=(typeof irErrText==="function"?irErrText(error?.message||error):String(error?.message||error));
   autoLinkMark("⚠","Ссылка не обновилась сама: "+why,false,{fail:why});try{console.warn("autoLink",error)}catch(_e){}
  }finally{autoLinkBusy=Boolean(bakingSig)}
 }
 function autoLinkWhen(id){let at="";try{at=localStorage.getItem(autoLinkKey(id)+".at")||""}catch(_e){}const d=at?new Date(at):null;return d&&!isNaN(d)?" — "+d.toLocaleString("ru-RU",{day:"2-digit",month:"2-digit",hour:"2-digit",minute:"2-digit"}):""}
 // (the state of the link in words at the left of the row — the engineer 01.01.2027 chose «3А: одна общая строка»; the long
 // text of before stays in the hint of the mouse)
 // (the difference in plain words — the engineer 02.01.2027 «ничего не понимаю», «что за бред»)
 const diffWords=t=>{const n=(/элементов: (\d+)/.exec(t)||[])[1]||"",who=(/\((.+?)( …)?\)/.exec(t)||[])[1]||"";
  return n?"Схема по ссылке собрана заново и отличается от схемы в этом окне в "+n+" элементах"+(who?" ("+who+")":"")+". Вам ничего делать не нужно: что отличается, программа записала сама, это разберут по записи.":t};
 function autoLinkMark(sign,text,again,more){if(!again)autoLinkLast=[sign,text,more||null];paintLink()}
 const linkDay=()=>{let at="";try{at=localStorage.getItem(autoLinkKey(oid)+".at")||""}catch(_e){}const d=at?new Date(at):null;if(!d||isNaN(d))return"";
  const t=d.toLocaleTimeString("ru-RU",{hour:"2-digit",minute:"2-digit"});return(d.toDateString()===new Date().toDateString()?"":d.toLocaleDateString("ru-RU",{day:"2-digit",month:"2-digit"})+" в ")+t};
 // {k: ok|wait|warn|none|"", head, sub, pct, act, hint}
 function linkState(){
  const [sign,hint,m]=autoLinkLast||["?","",null],day=linkDay(),open=day?"По ссылке схема от "+day:"";
  if(m?.none)return{k:"none",head:"Ссылки на схему ещё нет",sub:"Её откроют на телефоне без программы",hint};
  if(sign==="?")return{k:"",head:day?"Схема по ссылке от "+day:"Ссылка на схему",sub:day?"Проверяю, изменилась ли схема":"",hint:""};
  if(m?.fail)return{k:"warn",head:"Ссылка не обновилась",sub:[String(m.fail).replace(/\.$/,"").replace(/^./,x=>x.toUpperCase()),open].filter(Boolean).join(". "),act:"again",hint};
  if(m?.same?.ok===false){const n=(/элементов: (\d+)/.exec(m.same.text)||[])[1]||"";return{k:"warn",head:"По ссылке есть отличия"+(n?": "+n:""),sub:day?"Отправлена в "+day:"",act:"diff",hint}}
  if(sign==="✓")return{k:"ok",head:"Ссылка обновлена "+(/^\d\d\.\d\d в/.test(day)?day:"в "+day),sub:(m?.slow?"Готовая модель не собралась, открывается дольше":m?.same?.ok?"То же, что в программе":"Отправлена последняя схема")+(linkMore?". "+linkMore:""),hint};
  const pct=parseInt(sign,10)||0;return{k:"wait",head:(day?"Ссылка обновляется":"Ссылка готовится")+(pct?", "+pct+" %":""),sub:day?"Пока открывается схема от "+day:"",pct,hint}
 }
 function paintLink(){
  const box=document.getElementById("schemeLinkState");if(!box)return;const st=linkState();
  box.className="scheme-link-state"+(st.k?" "+st.k:"");box.title=st.hint||"";
  const html="<i></i><span><b>"+esc(st.head)+"</b>"+(st.sub?"<small>"+esc(st.sub)+"</small>":"")+"</span>"+(st.act?'<button type="button" data-link-act="'+st.act+'" data-view-control>'+(st.act==="again"?"Повторить":"Что отличается")+"</button>":"")+(st.k==="wait"?'<u><s style="width:'+(st.pct||2)+'%"></s></u>':"");
  if(box.dataset.html!==html){box.dataset.html=html;box.innerHTML=html;
   box.querySelector("[data-link-act]")?.addEventListener("click",()=>{if(st.act==="diff")alert(diffWords(String(autoLinkLast?.[2]?.same?.text||"")));else{autoLinkMark("…","Отправляю схему по ссылке");autoLinkNow()}})}
  const b=document.getElementById("schemeShareLink");if(b&&!b.classList.contains("done"))b.textContent=linkClickWait&&st.k==="wait"&&!st.sub?"Делаю ссылку…":st.k==="none"?"Сделать ссылку":"Скопировать ссылку"
 }
 let pickerCollator=null;
 // (a trim shown by its position and kind — «поз. 39 · Примыкание кровли к стене», not «Нщ» for all of them: the engineer
 // 20.11.2026 «что есть что из фасонки вообще не понятно»)
 function markShown(c){const l=c?.lay||c?.layout,ft=String(c?.ft||c?.fitting_type||""),pos=ft==="trim"&&l?.shape?.pos;if(ft!=="trim")return String(c?.mark||"");
  const nm=String(c?.mark_name||"").trim();return(pos?"поз. "+pos:String(c?.mark||"Нщ"))+(nm?" · "+nm:"")}
 const trimSketch=(lay,W,H)=>window.irSchemeElementCard?.trimSketch?.(lay,W,H)||"";
 // (the layers КМ / КМД / АР switched off on the 3D — the list «Размещённые элементы», its search and «На экране» show only the
 // switched-on ones; the engineer 07.12.2026 «поиске тоже надо поправить, а то все элементы показывает»)
 function layOffNow(){try{const v=JSON.parse(localStorage.getItem("irSecOff:"+oid)||"[]");return new Set(Array.isArray(v)?v.map(String):[])}catch(_e){return new Set()}}
 function inLayers(list){const off=layOffNow(),f=window.irSchemeSecOf;if(!off.size||typeof f!=="function")return list;
  return list.filter(c=>{let k="";try{k=f(c)}catch(_e){k=""}return!((k==="КМ"||k==="КМД"||k==="АР")&&off.has(k))})}
 // (a switch of a layer on the 3D — the list and the counter anew; one window listener, the latest page takes it)
 window.__irLayRefresh=e=>{if(String(e?.detail?.objectId||"")!==String(oid))return;if(Array.isArray(e.detail.off))try{localStorage.setItem("irSecOff:"+oid,JSON.stringify(e.detail.off))}catch(_e){}try{renderDetails()}catch(_e){}
  const b=document.querySelector(".scheme-visible-counter b");if(b)try{b.textContent=String(inLayers(columns()).length)}catch(_e){}};
 if(!window.__irLayHook){window.__irLayHook=1;window.addEventListener("ir-sec-off",e=>window.__irLayRefresh?.(e))}
 // (sections switched on or off — the comparison with the link once more, when the window has built: «включите КМД, АР в
 // окне, сверка пройдёт сама»)
 window.__irSameRefresh=e=>{if(String(e?.detail?.objectId||"")!==String(oid))return;const t0=Date.now(),tick=()=>{let p=null;try{p=window.irThreeSchemeView?.modelPrint?.()||null}catch(_e){p=null}
  if(p){autoLinkLater();return}if(Date.now()-t0<15*60e3)setTimeout(tick,3000)};setTimeout(tick,3000)};
 if(!window.__irSameHook){window.__irSameHook=1;window.addEventListener("ir-sec-off",e=>window.__irSameRefresh?.(e))}
 function pickerRecords(){
  // (one comparer for the whole list: the comparison of strings with options built a new one at each of the ~60 000 comparisons of
  // 5000 members, and the list is drawn anew at every choice on the scheme — «монтажная схема подвисает», 03.11.2026)
  pickerCollator||=new Intl.Collator("ru",{numeric:true,sensitivity:"base"});
  return inLayers(records()).map(c=>({...c,...coord(c),status:effectiveStatus(c)})).sort((a,b)=>pickerCollator.compare(String(a.mark||""),String(b.mark||""))||Number(a.id)-Number(b.id))
 }
 function pickerMatches(c,query){
  const q=norm(query);return !q||norm([c.mark,c.mark_name,c.position,c.title,c.id,c.axisX,c.axisY,fmt(c.x),fmt(c.y)].join(" ")).includes(q)
 }
 function pickerOptionText(c){const progress=markProgress(linkedMark(c));return [markShown(c)||"Без марки",c.axisX+"/"+c.axisY,"X "+fmt(c.x),"Y "+fmt(c.y),progress?.total>0?fmt(progress.mounted)+"/"+fmt(progress.total)+" смонт.":"Статус вручную","#"+c.id].join(" · ")}
 function pickerOptions(found){
  // (the first 200 and the chosen one: 6783 options were made anew at every drawing of the panel — the engineer,
  // 13.11.2026: «чтобы так много не кушало памяти»; the search narrows the list)
  const MAX=200,shown=found.slice(0,MAX),sel=selectedId&&!shown.some(c=>c.id===selectedId)?found.find(c=>c.id===selectedId):null;if(sel)shown.unshift(sel);
  return '<option value="">Выберите размещённый элемент…</option>'+shown.map(c=>'<option value="'+esc(c.id)+'" '+(c.id===selectedId?'selected':'')+'>'+esc(pickerOptionText(c))+'</option>').join("")+
   (found.length>shown.length?'<option value="" disabled>… ещё '+(found.length-shown.length)+' — уточните поиск</option>':'')
 }
 function pickerRows(found){
  const overlapping=new Map();
  for(const r of records()){const p=coord(r),key=[Math.round(p.x),Math.round(p.y),Math.round(p.z0)].join("|");overlapping.set(key,(overlapping.get(key)||0)+1)}
  return found.slice(0,150).map(c=>{
   const key=[Math.round(c.x),Math.round(c.y),Math.round(c.z0)].join("|"),stack=overlapping.get(key)||1,progress=markProgress(linkedMark(c));
   return '<div class="scheme-element-row '+(c.id===selectedId?'on':'')+' status-'+esc(c.status)+'"><button type="button" data-pick-element="'+esc(c.id)+'" title="Выбрать элемент"><b>'+esc(markShown(c)||"Без марки")+'</b><span>'+esc(c.axisX+'/'+c.axisY)+' · X '+fmt(c.x)+' · Y '+fmt(c.y)+'</span><small>#'+esc(c.id)+(stack>1?' · '+stack+' в точке':'')+(progress?.total>0?' · '+fmt(progress.mounted)+'/'+fmt(progress.total)+' смонт.':'')+'</small></button>'+(canEdit()?'<button type="button" class="scheme-list-copy" data-copy-element="'+esc(c.id)+'" title="Копировать элемент">⧉</button>':'')+'</div>'
  }).join("")+(found.length>150?'<div class="scheme-picker-more">Показаны первые 150 из '+found.length+'. Уточните поиск.</div>':'')
 }
 function sideToggleHtml(){
  return sidePanelOpen?'<button type="button" class="scheme-side-toggle" data-scheme-side data-view-control title="Скрыть панель — схема шире">Скрыть панель ▸</button>':'<button type="button" class="scheme-side-toggle" data-scheme-side data-view-control title="Показать панель: размещённые элементы, выбранный элемент">◂ <span>Элементы</span></button>'
 }
 function setSidePanel(open){
  sidePanelOpen=open;try{localStorage.setItem("ir-scheme-side-open",open?"1":"0")}catch(e){}
  document.querySelector(".scheme-workspace")?.classList.toggle("side-off",!open);renderDetails()
 }
 function pickerHtml(){
  const all=pickerRecords(),found=all.filter(c=>pickerMatches(c,elementSearch));
  return '<section class="scheme-element-picker"><div class="scheme-picker-title"><b>Размещённые элементы</b><span>'+all.length+'</span></div>'+
   '<label class="scheme-picker-search">Поиск марки или осей<input id="schemeElementSearch" type="search" value="'+esc(elementSearch)+'" autocomplete="off" placeholder="Марка, ось, ID"></label>'+
   '<select id="schemeElementSelect" aria-label="Выбрать размещённый элемент">'+pickerOptions(found)+'</select>'+
   '<div class="scheme-picker-count" id="schemeElementCount">Найдено: '+found.length+(found.length<all.length?' из '+all.length:'')+'</div>'+
   '<div class="scheme-element-list" id="schemeElementRows">'+pickerRows(found)+'</div></section>'
 }
 function selectFromPicker(id){
  const entry=records().find(c=>String(c.id)===String(id));selectedId=entry?String(entry.id):"";
  if(entry&&(!isShown(entry)||!planCutVisible({...entry,...coord(entry)}))){
   hiddenGroups.delete(recordMarkGroup(entry).key);hiddenSections.clear();confFilter="all";statusFilter="all";levelMin="";levelMax="";cutHidden=[];
   try{localStorage.setItem("ir-project-3d-sections."+oid,"[]")}catch(_error){}
   draw()
  }else{renderScene();renderDetails()}
  // Fly the camera to the chosen element once the model has it.
  if(entry)setTimeout(()=>window.irThreeSchemeView?.focus?.(String(entry.id)),60)
 }
 function bindElementPicker(panel){
  const search=panel.querySelector("#schemeElementSearch"),select=panel.querySelector("#schemeElementSelect");
  if(search)search.oninput=()=>{
   elementSearch=search.value;pickerScrollTop=0;const all=pickerRecords(),found=all.filter(c=>pickerMatches(c,elementSearch));
   if(select)select.innerHTML=pickerOptions(found);
   const list=panel.querySelector("#schemeElementRows");if(list){list.innerHTML=pickerRows(found);list.scrollTop=0}
   const counter=panel.querySelector("#schemeElementCount");if(counter)counter.textContent="Найдено: "+found.length+(found.length<all.length?" из "+all.length:"")
  };
  if(select)select.onchange=()=>selectFromPicker(select.value);
  // (the place in the list kept only when it was moved: setting it laid the whole page out again at every drawing)
  const list=panel.querySelector("#schemeElementRows");if(list){if(pickerScrollTop)list.scrollTop=pickerScrollTop;list.onscroll=()=>{pickerScrollTop=list.scrollTop}}
  panel.onclick=e=>{
   const copy=e.target.closest?.("[data-copy-element]");if(copy){const row=records().find(r=>String(r.id)===copy.dataset.copyElement);if(row&&canEdit())openEditor({...row,...coord(row)},true);return}
   const pick=e.target.closest?.("[data-pick-element]");if(pick)selectFromPicker(pick.dataset.pickElement)
  }
 }
 function cloneOffset(c){
  const step=Math.min(1000,Math.max(200,Math.min(spanX,spanY)/10));
  const options=[[step,0],[-step,0],[0,step],[0,-step],[step,step],[-step,-step],[step,-step],[-step,step]];
  const existing=allRecords().map(r=>({...r,...coord(r)}));
  const inside=(dx,dy)=>[c.x+dx,c.x2+dx].every(x=>x>=0&&x<=spanX)&&[c.y+dy,c.y2+dy].every(y=>y>=0&&y<=spanY);
  return options.find(([dx,dy])=>inside(dx,dy)&&!existing.some(r=>Math.hypot(r.x-(c.x+dx),r.y-(c.y+dy))<100&&Math.abs(r.z0-c.z0)<100))||options.find(([dx,dy])=>inside(dx,dy))||[step,0]
 }
 // Card of a member placed from the drawings: what the sheets say of its mark and the pieces of the PDF where it is
 // drawn (the montage scheme with a ring round it, the mark's own view). Read locally by the recognition module.
 const markCards=new Map();
 const journalSent=new Map();
 // Everything the engineer edits and places goes to the journal of edits by itself (src/ai-training.js): what the program
 // placed, what it is now, what changed; a kind given to a mark becomes the rule of the set. Never in the way of the
 // edit: a failure is only written to the console.
 const journalStamp=text=>new Date().toLocaleTimeString("ru-RU",{hour:"2-digit",minute:"2-digit"})+" · "+text;
 // The engineer confirms elements as they stand: «подтверждено», who and when; the journal keeps it for the drawings.
 async function confirmElements(ids){
  const want=new Set(ids.map(String)),who={admin:"администратор",engineer:"инженер"}[window.irAccess?.role?.()]||"",at=new Date().toISOString();let n=0;
  for(const row of arr(rows).filter(r=>want.has(String(r.id)))){
   const d=row.data||{};if(d.engineer_confirmed)continue;
   const data={...d,instance_status:"confirmed",preliminary:false,engineer_confirmed:{at,...(who?{by:who}:{})}};delete data.instance_reasons;
   const saved=await schemeApi.update(row.id,{record_type:row.record_type||"scheme_column",parent_id:row.parent_id,title:row.title,data});n++;
   if(!rememberSavedSchemeRecord(saved))rows=arr(rows).map(r=>String(r.id)===String(row.id)?{...r,data}:r);
   if(irProject.ai?.invoke)irProject.ai.invoke("ai-montage:journal-add",{objectId:oid,elementId:String(row.id),action:"confirmed",auto:false,comment:"Подтверждено инженером",objectName:String(object?.name||object?.title||"")}).catch(()=>null)
  }
  if(n)refreshAfterMemberChange();
  return n
 }
 // (in the mode of editing the journal of edits is written with «Сохранить», and not at all with «Отмена»)
 function journalAuto(elementId,action,extra){if(editStage){(editStage.journal||(editStage.journal=[])).push([elementId,action,extra]);return Promise.resolve()}return journalNow(elementId,action,extra)}
 function journalNow(elementId,action,extra){
  if(!irProject.ai?.invoke||(!elementId&&action!=="grid"))return Promise.resolve(null);
  return irProject.ai.invoke("ai-montage:journal-add",{objectId:oid,elementId:elementId?String(elementId):undefined,action,auto:true,objectName:String(object?.name||object?.title||""),...(extra||{})})
   .then(r=>{if(r?.entry&&elementId)journalSent.set(String(elementId),journalStamp(r.entry.text+(r.entry.rule?" → правило: "+r.entry.rule.mark+" — "+r.entry.rule.typeName:"")));return r})
   .catch(e=>{console.warn("Монтажная схема: журнал правок не записан",e);return null})
 }
 function markCardHtml(card){
  const k=card?.catalog,lv=v=>v===null||v===undefined||v===""?"":(v>0?"+":v<0?"−":"")+(Math.abs(v)/1000).toFixed(3).replace(".",",");
  const rows=k?[["Профиль",k.profile+(k.profile_standard?" ("+k.profile_standard+")":"")],["Сталь",k.steel],["Длина",k.length_mm?fmt(k.length_mm)+" мм":""],["Кол-во по чертежу",k.count?k.count+" шт.":""],["Масса",k.mass_kg?fmt(k.mass_kg)+" кг":""],
   ["Отметки по разрезу",k.z0_mm!==null&&k.z1_mm!==null?lv(k.z0_mm)+" … "+lv(k.z1_mm):""],["Отметка балки",k.beam_mm!==null?lv(k.beam_mm):""]].filter(r=>r[1]):[];
  return`<div class="scheme-mark-card"><b>Марка ${esc(card.mark||"")} на чертежах${k?.doc?" · "+esc(k.doc):""}</b>
   ${rows.length?`<div class="scheme-mark-card-grid">${rows.map(r=>`<span>${esc(r[0])}</span><b>${esc(r[1])}</b>`).join("")}</div>`:'<small>Сведений о марке в разобранных листах нет.</small>'}
   ${(card.crops||[]).map(c=>c.error?`<small class="scheme-mark-card-error">${esc(c.title)}: ${esc(c.error)}</small>`:`<figure><div class="scheme-mark-card-shot" data-mark-zoom tabindex="0" title="Нажмите, чтобы увеличить"><img src="${esc(c.dataUrl)}" alt="${esc(c.title)}">${c.at&&c.at.x>=0&&c.at.x<=1&&c.at.y>=0&&c.at.y<=1?`<i style="left:${(c.at.x*100).toFixed(2)}%;top:${(c.at.y*100).toFixed(2)}%"></i>`:""}</div><figcaption>${esc(c.title)}<small>${esc(c.source)}</small></figcaption></figure>`).join("")}
   ${k?.sources?.length?`<details><summary>Где описана марка (${k.sources.length})</summary>${k.sources.map(s=>`<div>${esc(s)}</div>`).join("")}</details>`:""}
  </div>`
 }
 function arCardHtml(card){
  const sp=card?.spec,crops=(card?.crops||[]).filter(x=>!x.error);
  const rows=!sp?[]:sp.kind==="panel"?[["Размер",[sp.length_mm,sp.width_mm,sp.thickness_mm].every(Boolean)?fmt(sp.length_mm)+" × "+fmt(sp.width_mm)+" × "+fmt(sp.thickness_mm)+" мм":""],["Площадь одной",sp.area_m2!==null?String(sp.area_m2).replace(".",",")+" м²":""],["Кол-во по спецификации",sp.count!==null&&sp.count!==undefined?sp.count+" шт.":""],["Площадь всех",sp.total_m2!==null?String(sp.total_m2).replace(".",",")+" м²":""],["Цвет",sp.ral?"RAL "+sp.ral:""]]
   :[["Позиция",sp.pos?"поз. "+sp.pos:""],["Наименование",sp.name||""],["Развёртка",sp.developed_mm?fmt(sp.developed_mm)+" мм":""],["Длина по спецификации",sp.length_m?String(sp.length_m).replace(".",",")+" м":""],["Кол-во",sp.count?sp.count+" шт.":""],["Цвет",sp.ral?"RAL "+sp.ral:""]];
  const list=rows.filter(r=>r[1]);if(!list.length&&!crops.length)return"";
  const ring=q=>q&&q.x>=0&&q.x<=1&&q.y>=0&&q.y<=1?`<i style="left:${(q.x*100).toFixed(2)}%;top:${(q.y*100).toFixed(2)}%"></i>`:"";
  return`<div class="scheme-mark-card">${list.length?`<b>${esc(card.mark||"")} по спецификации АР</b><div class="scheme-mark-card-grid">${list.map(r=>`<span>${esc(r[0])}</span><b>${esc(r[1])}</b>`).join("")}</div>${sp.source?`<small>${esc(sp.source)}</small>`:""}`:""}
   ${crops.map(c=>`<figure><div class="scheme-mark-card-shot" data-mark-zoom tabindex="0" title="Нажмите, чтобы увеличить"><img src="${esc(c.dataUrl)}" alt="${esc(c.title)}">${(c.ats&&c.ats.length?c.ats:[c.at]).map(ring).join("")}</div><figcaption>${esc(c.title)}<small>${esc(c.source)}</small></figcaption></figure>`).join("")}</div>`
 }
 async function loadArCard(box,c){
  const pos=String(c.lay?.shape?.pos||""),kind=String(c.lay?.trim||""),key=oid+"|ar|"+c.mark+"|"+(c.source_file||"")+"|"+(c.source_sheet||"")+"|"+pos+"|"+c.ft;
  const show=card=>{box.innerHTML=arCardHtml(card);box.querySelectorAll("[data-mark-zoom]").forEach(el=>el.onclick=()=>{const img=el.querySelector("img");if(!img)return;const o=document.createElement("div");o.className="scheme-mark-card-shot zoom";o.style.zIndex="2147483600";o.title="Нажмите, чтобы закрыть";const w=document.createElement("div");w.style.cssText="position:relative;display:inline-block;max-width:100%;max-height:100%";const i=document.createElement("img");i.src=img.src;i.style.cssText="display:block;max-width:92vw;max-height:92vh;width:auto;height:auto";w.appendChild(i);o.appendChild(w);
   el.querySelectorAll("i").forEach(r=>{const q=r.cloneNode();q.style.display="block";w.appendChild(q)});const k=e=>{if(e.key==="Escape"){e.stopPropagation();close()}};const close=()=>{o.remove();document.removeEventListener("keydown",k,true)};o.onclick=close;document.addEventListener("keydown",k,true);document.body.appendChild(o)})};
  if(markCards.has(key)){show(markCards.get(key));return}
  box.innerHTML='<div class="scheme-mark-card"><small>Ищу на чертеже…</small></div>';
  try{const card=await irProject.ai.invoke("ai-montage:element-card",{objectId:oid,key:c.source_import_key||"",mark:c.mark,file:srcOf(c).file,sheet:srcOf(c).sheet,pos,ft:c.ft,kind});markCards.set(key,card);if(box.isConnected)show(card)}
  catch(error){if(box.isConnected)box.innerHTML=""}
 }
 async function loadMarkCard(panel,c){
  const box=document.createElement("div");box.className="scheme-mark-card-host";
  const arEl=c.ft==="trim"||c.ft==="panel";
  if(!irProject.ai?.invoke||!c.source_import_key&&!(arEl&&(c.source_file||c.lay?.shape?.pos)))return;
  const host=panel.querySelector(".ec-mark-host"),actions=panel.querySelector(".scheme-detail-actions");
  if(host)host.appendChild(box);else if(actions)panel.insertBefore(box,actions);else panel.appendChild(box);
  // (a panel or a trim of the АР: its own sheet with its labels ringed and its row of the specification — arCardHtml; the
  // engineer 20.11.2026 «почему не показывает на чертеже где»)
  if(arEl)return loadArCard(box,c);
  // (the volume of the member by its own sheet first — «КМ1 л.35»: a set of КМ1–КМ3 in one file named the first volume, and the
  // same mark in another volume is another member — ИР-71535 the bracket Кр4 of КМ1 л.35 got the porch Кр4 of КМ3 л.5)
  const volume=(/КМ\s*\d+/u.exec(String(c.source_sheet||""))||/КМ\s*\d+/u.exec(String(c.source_import_doc||""))||[""])[0].replace(/\s+/g,"");
  const key=oid+"|"+c.source_import_key+"|"+c.mark+"|"+volume;
  // (the steel of the mark by its drawings into the characteristic of the card when the record has none)
  // 1.11.73: the enlarged drawing opens in its own layer on top of the whole window (the details panel is a stacking context, so the 3D toolbar and the cuts chip were drawn over it)
  const zoomMarkShot=img=>{if(!img)return;const o=document.createElement("div");o.className="scheme-mark-card-shot zoom";o.style.zIndex="2147483600";o.title="Нажмите, чтобы закрыть";const i=document.createElement("img");i.src=img.src;i.alt=img.alt;o.appendChild(i);
   const key=e=>{if(e.key==="Escape"){e.stopPropagation();close()}};const close=()=>{o.remove();document.removeEventListener("keydown",key,true)};o.onclick=close;document.addEventListener("keydown",key,true);document.body.appendChild(o)};
  const show=card=>{if(!card){box.innerHTML="";return}box.innerHTML=markCardHtml(card);box.querySelectorAll("[data-mark-zoom]").forEach(el=>el.onclick=()=>zoomMarkShot(el.querySelector("img")));
   const st=panel.querySelector("[data-ec-steel]");if(st?.hidden&&card.catalog?.steel){st.querySelector("dd").textContent=card.catalog.steel;st.hidden=false}};
  if(markCards.has(key)){show(markCards.get(key));return}
  box.innerHTML='<div class="scheme-mark-card"><small>Читаю чертёж марки…</small></div>';
  try{const card=await irProject.ai.invoke("ai-montage:element-card",{objectId:oid,key:c.source_import_key,mark:c.mark,volume});markCards.set(key,card);if(box.isConnected)show(card)}
  catch(error){if(box.isConnected)box.innerHTML=`<div class="scheme-mark-card"><small class="scheme-mark-card-error">Чертёж марки не прочитан: ${esc((typeof irErrText==="function"?irErrText(error?.message||error):String(error?.message||error)))}</small></div>`}
 }
 // In the card: how the drawings determined the element and why it is preliminary; for an element the engineer changed,
 // what the latest reading of the drawings gives instead (his values stay).
 function instanceHtml(c){
  const st=String(c.instance_status||""),n=c.pdf_new&&typeof c.pdf_new==="object"?c.pdf_new:null;
  const ps=c.param_sources&&typeof c.param_sources==="object"?c.param_sources:null;
  const from=ps?[["Положение",ps.position],["Отметки",ps.levels],["Наименование",ps.name],["Наименование на чертеже",ps.name_other],["Профиль",ps.profile],["Габарит",ps.size],["Другой профиль",ps.profile_other]].filter(r=>r[1]):[];
  if(!INSTANCE_STATUS[st]&&!n&&!from.length)return"";
  const reasons=Array.isArray(c.instance_reasons)?c.instance_reasons.map(String):[];
  const top=c.geometryType==="column"||c.geometryType==="shell"||c.geometryType==="plate"?n?.z1:n?.end_z??n?.z1;
  const diffs=n?[["X",c.x,n.x],["Y",c.y,n.y],["низ",c.z0,n.z0],["верх",c.z2,top]].filter(r=>r[2]!==undefined&&r[2]!==null&&Number.isFinite(Number(r[2]))&&Math.abs(num(r[1])-num(r[2]))>5).map(r=>r[0]+" "+fmt(r[2])+" мм"):[];
  if(n?.mark&&String(n.mark).trim().toLowerCase()!==String(c.mark||"").trim().toLowerCase())diffs.unshift("марка "+String(n.mark));
  return`<div class="scheme-instance ${isPreliminary(c)?"preliminary":""}"><b>По чертежам: ${esc(INSTANCE_STATUS[st]||"—")}${isPreliminary(c)?" · предварительно":""}</b>${c.source_section?`<small>Раздел: ${esc(sectionOfRecord(c))}${c.source_import_doc?" · "+esc(c.source_import_doc):""}</small>`:""}${reasons.map(r=>`<small>• ${esc(r)}</small>`).join("")}${n?`<small>Ваша правка сохранена. Новый анализ чертежей: ${diffs.length?esc(diffs.join(", ")):"то же, что у вас"}.</small>`:""}${from.length?`<details><summary>Откуда данные</summary>${from.map(r=>`<small>${esc(r[0])}: ${esc(String(r[1]))}</small>`).join("")}</details>`:""}</div>`
 }
 // The permanent fasteners and the holes of the member's assembly sheet («Ведомость постоянных метизов», «Все отверстия
 // Ø23, кроме оговоренных»): the engineer, 25.10.2026, «где метизы? выдай метизы и отверстия».
 function fastenersHtml(c){
  const j=c.joint;if(!j||!(j.fasteners?.length||j.holes_mm?.length))return"";
  return`<div class="scheme-fasteners"><b>Метизы и отверстия</b>${(j.fasteners||[]).map(f=>`<span>${esc(f)}</span>`).join("")}${j.holes_mm?.length?`<span>Отверстия Ø${esc(j.holes_mm.join(", Ø"))}${j.hole_mm?` (все Ø${esc(j.hole_mm)}, кроме оговоренных)`:""}</span>`:""}${j.fasteners_sheet?`<small>${esc(j.fasteners_sheet)}</small>`:""}</div>`
 }
 // The holes of the member at their places on the views of its assembly sheet (c.drill, src/ai-holes-extract.js): along
 // it from the start of the view, by diameter; those of the gussets on it counted apart.
 function drillHtml(c){
  const views=Array.isArray(c.drill)?c.drill.filter(v=>v&&Array.isArray(v.holes)):[];if(!views.length)return"";
  // (a half of a bent member: which, its holes from its start — the second's from the kink; those of the far face seen
  // through a cutaway counted apart)
  const row=v=>{const own=v.holes.filter(h=>!h[3]),part=v.holes.filter(h=>num(h[3])===1).length,far=v.holes.filter(h=>num(h[3])===2).length,by=new Map();
   for(const h of own){const d=num(h[2]);if(!by.has(d))by.set(d,[]);by.get(d).push(num(h[0]))}
   const groups=[...by].map(([d,at])=>(d?"Ø"+d:"Ø не указан")+" — "+at.length+" шт.: "+[...new Set(at)].sort((a,b)=>a-b).slice(0,24).map(fmt).join(", ")+" мм от "+(v.leg===1?"перелома":"начала"));
   return`<span>Вид «${esc(v.view||"")}»${v.leg===0?", первая половина":v.leg===1?", вторая половина":""}${v.scale?", М "+esc(v.scale):""}, длина ${fmt(v.length_mm)} мм${v.not_to_scale?" (нарисован не в масштабе — по размерам чертежа)":""}: ${esc(groups.join("; ")||"—")}${part?"; в фасонках на нём — "+part+" шт.":""}${far?"; дальней полки сквозь вырыв — "+far+" шт.":""}</span>`};
  return`<div class="scheme-fasteners"><b>Отверстия по сборочному чертежу</b>${views.map(row).join("")}${views[0].sheet?`<small>${esc(views[0].sheet)}</small>`:""}</div>`
 }
 // The plates drawn apart with their holes (c.cuts, src/ai-holes-extract.js sheetHoles: a base plate «1 - 1», an end
 // plate «2 - 2» seen from the end of a beam): size, where its cut is along the mark, the holes from the plate's middle.
 function cutsHtml(c){
  const rows=Array.isArray(c.cuts?.rows)?c.cuts.rows:[];if(!rows.length)return"";
  const line=r=>{const p=Array.isArray(r.plate)?r.plate:[],L=num(p[0]),flat=r.dir!=="по вертикали",of=num(r.of),at=num(r.at);
   // (at an end as the 3D takes it: within 5% of the view, 250 mm at least; an upright view starts at the top)
   const edge=Math.max(250,of*0.05),up=r.on_dir==="по вертикали",cut=`разрез в ${fmt(at)} из ${fmt(of)} мм от ${up?"верха":"начала"} вида «${esc(r.on||"")}»`;
   const where=r.at===undefined||r.at===null?"":r.both?`, у обоих концов (стрелки вида у обоих концов вида «${esc(r.on||"")}»)`:of>0&&at>=of-edge?`, ${up?"внизу":"у конца"} (${cut})`:of>0&&at<=edge?`, ${up?"вверху":"у начала"} (${cut})`:`, ${cut}`;
   // (a shim on it — ГПЭС В112 «4» −250×6 on the end rib «3»: its size and thickness by its row of the specification)
   const ip=Array.isArray(r.inner?.plate)?r.inner.plate:null,shim=ip?`; на ней прокладка ${fmt(flat?num(ip[0]):num(ip[1]))}×${fmt(flat?num(ip[1]):num(ip[0]))}×${fmt(num(r.inner.t))} мм — поз. ${esc(r.inner.pos??"—")}`:"";
   const spec=(r.section?` — поз. ${esc(r.pos??"—")} «${esc(r.section)}» по спецификации`:"")+shim;
   const by=new Map();for(const h of Array.isArray(r.holes)?r.holes:[]){const d=num(h[2]);if(!by.has(d))by.set(d,[]);const a=num(h[0])-L/2,o=num(h[1]);by.get(d).push(flat?[a,o]:[o,a])}
   const holes=[...by].map(([d,list])=>(d?"Ø"+d:"Ø не указан")+" — "+list.length+" шт.: "+list.slice(0,16).map(([x,y])=>"("+fmt(x)+"; "+fmt(y)+")").join(", ")).join("; ");
   return`<span>«${esc(r.view||"")}»: пластина ${fmt(flat?L:num(p[1]))}×${fmt(flat?num(p[1]):L)} мм${spec}${where}; отверстия ${esc(holes||"—")} мм от середины пластины (вправо; вниз по чертежу)</span>`};
  return`<div class="scheme-fasteners"><b>Пластины с отверстиями по разрезам</b>${rows.map(line).join("")}<small>${esc(c.cuts.sheet||"")}</small></div>`
 }
 // The plates across the member (ribs, connection plates) at their places on its assembly sheet (c.plates,
 // src/ai-holes-extract.js sheetPlates): one line for the plates at one place, both sides of the web or one; then its
 // gussets — where along it, in which plane, how far out.
 function platesHtml(c){
  const rows=Array.isArray(c.plates?.rows)?c.plates.rows:[];
  const groups=new Map();for(const r of rows){const k=(r.at||[]).join("–")+"|"+(r.pos??r.section??r.t);if(!groups.has(k))groups.set(k,[]);groups.get(k).push(r)}
  const line=list=>{const r=list[0],x=list.filter(o=>Array.isArray(o.x)),signs=new Set(x.map(o=>Math.sign(num(o.x[0])+num(o.x[1])))),w=x.length?Math.max(...x.map(o=>num(o.x[1])-num(o.x[0]))):0;
   const h=Array.isArray(r.z)?num(r.z[1])-num(r.z[0]):num(r.h_mm);
   const side=!x.length?"сторона стенки на плане не показана":signs.size>1?"с двух сторон стенки":"с одной стороны стенки";
   return`<span>${r.pos?"поз. "+esc(r.pos)+" — ":""}${esc(r.section||"пластина "+fmt(r.t)+" мм")}: ${fmt(num(r.at?.[0]))}–${fmt(num(r.at?.[1]))} мм от начала, ${side}${w?", ширина "+fmt(w)+" мм":""}${h?", высота "+fmt(h)+" мм":", высота — между полками"}${r.approx?" (место примерно: вид нарисован с разрывом)":""}</span>`};
  const gussets=Array.isArray(c.plates?.gussets)?c.plates.gussets:[];
  const gline=g=>{const cs=(g.poly||[]).map(e=>num(e[1])),out=cs.length?Math.max(...cs.map(Math.abs)):0,d=Array.isArray(g.depth)?g.depth:null,x=Array.isArray(g.x)?g.x:null;
   const where=g.plane==="план"?(d?`параллельно полкам, ${fmt(num(d[0]))}–${fmt(num(d[1]))} мм от ${g.edge>0?"нижней":"верхней"} грани`:"параллельно полкам"):(x&&Math.abs(num(x[0])+num(x[1]))>10?`параллельно стенке, ${fmt(num(x[0]))}…${fmt(num(x[1]))} мм от оси`:"в плоскости стенки");
   // (its holes, by diameter: where along)
   const by=new Map();for(const h of Array.isArray(g.holes)?g.holes:[]){const dm=num(h[2]);if(!by.has(dm))by.set(dm,[]);by.get(dm).push(num(h[0]))}
   const holes=[...by].map(([dm,at])=>(dm?"Ø"+dm:"Ø не указан")+" — "+at.length+" шт. ("+at.sort((a,b)=>a-b).map(fmt).join(", ")+" мм от начала)").join("; ");
   return`<span>${g.pos?"поз. "+esc(g.pos)+" — ":""}${esc(g.section||"пластина "+fmt(g.t)+" мм")}: фасонка ${fmt(num(g.at?.[0]))}–${fmt(num(g.at?.[1]))} мм от начала, ${where}${out?", до "+fmt(out)+" мм от оси":""}${holes?", отверстия: "+esc(holes):""}</span>`};
  if(!rows.length&&!gussets.length)return"";
  return`<div class="scheme-fasteners"><b>Рёбра, пластины и фасонки по сборочному чертежу</b>${[...groups.values()].map(line).join("")}${gussets.map(gline).join("")}<small>${esc(c.plates.sheet||"")}</small></div>`
 }
 // The parts of the member as the specification of its assembly sheet lists them (c.parts): position, section, length,
 // count, note (the engineer, 25.10.2026: «каждый узел должен быть показан идеально»).
 function partsHtml(c){
  const rows=Array.isArray(c.parts?.rows)?c.parts.rows:[];if(!rows.length)return"";
  return`<div class="scheme-fasteners"><b>Детали марки по спецификации</b>${rows.map(r=>`<span>${r.pos?"поз. "+esc(r.pos)+" — ":""}${esc(r.section||"сечение не прочитано")}${r.length_mm?", L "+fmt(r.length_mm)+" мм":""}${r.count?", "+fmt(r.count)+" шт.":""}${r.note?" ("+esc(r.note)+")":""}</span>`).join("")}<small>${esc(c.parts.sheet||"")}${c.parts.by?" · как "+esc(c.parts.by):""}</small></div>`
 }
 // The sheet of the member for its card: its assembly sheet (the specification, the plates, the cuts, the fasteners), else
 // the sheet it was placed from.
 function sheetOfRecord(c){return String(c.parts?.sheet||c.plates?.sheet||c.cuts?.sheet||c.joint?.fasteners_sheet||c.source_import_doc||"")}
 // The mass of the mark by the КМД: of the register, else of the specification when it gives every part's.
 function markMass(c,linked){
  // (a member of two marks of one place — «П25-1, П25-2», the column of the axis 08 by the КМ waiting for its assembly
  // sheet —: the masses of both marks of the register summed; it stood «нет массы», the engineer 09.12.2026)
  if(!linked&&/,/.test(String(c.mark||""))){const w=recordWorkId(c),ms=String(c.mark).split(/\s*,\s*/).filter(Boolean).map(mk=>{const l=marksByWorkName.get(markLookupKey(w,mk))||[];return l.length===1?markMass({},l[0]):null});
   if(ms.length>1&&ms.every(v=>v>0))return Math.round(ms.reduce((a,v)=>a+v,0)*10)/10}
  // (a whole truss of the КМД — «У124» 055 КМД л.34-36 — linked to the row of one of its shipping parts «У124-8» 0,163 т:
  // the mass of the whole — the parts «У124-1…-8» of the register summed, 6 812 кг; the card stood «по ведомости 163 кг»)
  if(linked&&c&&c.mark){const own=norm(c.mark),lm=norm(linked.mark||linked.title);if(own&&lm!==own&&lm.startsWith(own+"-")&&/^\d+$/.test(lm.slice(own.length+1))){
   const w=String(linked.work_type_id||""),ps=marks.filter(x=>String(x.work_type_id||"")===w&&(t=>t.startsWith(own+"-")&&/^\d+$/.test(t.slice(own.length+1)))(norm(x.mark||x.title))),ks=ps.map(p=>markMass({},p));
   if(ps.length>1&&ks.every(v=>v>0))return Math.round(ks.reduce((a,v)=>a+v,0)*10)/10}}
  const m=num(linked?.mass_kg);if(m>0)return m;
  // (the mass of one piece from the engineer's register of marks — «Вес в кг, ед.» of the «Ведомость отправочных марок»
  // 054 КМД, kept as «1 ед.» in the unit of the work type: т → ×1000; the КМД tab stood «нет массы» for every mark of
  // 054 — the engineer, 09.12.2026, «в кмд нет весов»)
  const uv=num(linked?.unit_volume??linked?.volume_one);if(uv>0){const u=String(linked?.unit||"").toLowerCase().trim();if(/кг/.test(u))return uv;if(/^т|тонн/.test(u))return Math.round(uv*1e4)/10;if(!u)return uv<60?Math.round(uv*1e4)/10:uv}
  const rows=Array.isArray(c.parts?.rows)?c.parts.rows:[];
  return rows.length&&rows.every(r=>num(r.mass_kg)>0&&num(r.count)>0)?Math.round(rows.reduce((a,r)=>a+num(r.mass_kg)*num(r.count),0)*10)/10:null
 }
 // (one fix saved — from the card or from the 3D itself (onTrimFix: a piece pulled by the mouse) — and laid on the model at once)
 async function trimFixSave(c,data){const V=window.irThreeSchemeView;
  const f={x:data.x,y:data.y,z:data.z,action:data.action,ax:data.ax,lo:data.lo,hi:data.hi,a:data.a,b:data.b,d:data.d,n:data.n,dx:data.dx,dy:data.dy,dz:data.dz,member2:data.member2,whole:data.whole||undefined,one:data.one||undefined,from:data.from||undefined,trim:data.trim||undefined,leg:data.leg||undefined,member_id:String(c.id),stop:data.stop};
  // (laid on the model first — the end stops at a trim or a roof on its way, «сквозь нельзя» —, then saved as it came out)
  const ok=data.applied?true:V?.trimFix?.(f,null);const d={...data,lo:f.lo,hi:f.hi,stop:f.stop||undefined};delete d.applied;for(const k of Object.keys(d))if(d[k]===undefined)delete d[k];
  const rec={record_type:"scheme_trim_fix",title:(c.ft==="panel"?"Правка панели ":c.ft==="trim"?"Правка фасонного ":"Перенос элемента ")+String(c.mark||""),data:{...d,member_id:String(c.id),mark:String(c.mark||""),by:whoNow()||undefined,at:new Date().toISOString()}};
  const saved=await schemeApi.create(rec);rows=[...arr(rows),saved?.id!=null?saved:{...rec,id:"tmp"+Date.now()}];V?.trimFix?.(null,trimFixes());
  journalAuto(c.id,"edited",{comment:(c.ft==="panel"?"Правка сэндвич-панели: ":c.ft==="trim"?"Правка фасонного куска: ":"Элемент мышью: ")+(d.action==="hide"?"убран кусок":d.action==="cut"?(d.trim?"срезан по линии":"разрезана линией, часть убрана"):d.action==="rect"?"вырез прямоугольником":d.action==="move"?"перенесён на "+[d.dx,d.dy,d.dz].map(v=>Math.round(v||0)).join(" / ")+" мм":d.action==="mitre"?"угол на ус с соседним куском":d.action==="over"?"поверх соседнего куска":"края "+d.lo+"…"+d.hi+" мм")+(d.stop?", упёрлась в «"+d.stop+"», сквозь нельзя":"")}).catch(()=>{});
  return ok===false?false:{stop:d.stop||""}}
 function bindTrimFix(panel,c,pk,fixedHere){
  const st=panel.querySelector("[data-trim-state]"),lo=panel.querySelector("[data-trim-lo]"),hi=panel.querySelector("[data-trim-hi]"),len=panel.querySelector("[data-trim-len]"),V=window.irThreeSchemeView;
  if(lo&&hi&&len){lo.oninput=()=>{len.value=String(Math.round(num(hi.value)-num(lo.value)))};hi.oninput=lo.oninput;len.oninput=()=>{hi.value=String(Math.round(num(lo.value)+num(len.value)))}}
  const save=async(data,btn)=>{if(btn)btn.disabled=true;if(st)st.textContent="Сохраняется…";
   try{const ok=await trimFixSave(c,data);if(st)st.textContent=ok===false?"Сохранено; кусок не найден на модели — правка придёт при следующей перестройке.":ok?.stop?"Готово, конец упёрся в «"+ok.stop+"» — сквозь нельзя.":"Готово — на модели и в выгрузке.";setTimeout(()=>{if(String(selectedId)===String(c.id))renderDetails()},400)}
   catch(error){if(st)st.textContent="Не сохранено: "+(typeof irErrText==="function"?irErrText(error):String(error?.message||error))}finally{if(btn)btn.disabled=false}};
  panel.querySelector("[data-trim-apply]")?.addEventListener("click",e=>{const a=num(lo.value),b=num(hi.value);if(!(b-a>5)){if(st)st.textContent="Конец должен быть дальше начала больше чем на 5 мм.";return}save({x:pk.x,y:pk.y,z:pk.z,action:"ends",ax:pk.ax,lo:Math.round(a),hi:Math.round(b)},e.currentTarget)});
  panel.querySelectorAll("[data-trim-mode]").forEach(btn=>btn.addEventListener("click",()=>{V?.setDragWhole?.(btn.dataset.trimMode==="whole");renderDetails()}));
  // (the modes of editing — nothing changes by the mouse before one is chosen; the bar «Сохранить · Отмена» on the scheme)
  panel.querySelectorAll("[data-edit-pull]:not([data-panel-mode])").forEach(btn=>btn.addEventListener("click",()=>{V?.editStart?.("pull");renderDetails()}));
  panel.querySelectorAll("[data-edit-move]").forEach(btn=>btn.addEventListener("click",()=>{V?.editStart?.("move");renderDetails()}));
  panel.querySelector("[data-trim-hide]")?.addEventListener("click",e=>save({x:pk.x,y:pk.y,z:pk.z,action:"hide"},e.currentTarget));
  panel.querySelector("[data-trim-corner]")?.addEventListener("click",()=>{const m=V?.setPairMode?.("mitre");if(st)st.textContent=m?"Щёлкните второй кусок в углу.":"Сначала щёлкните на схеме кусок этого элемента."});
  panel.querySelector("[data-trim-line]")?.addEventListener("click",()=>{const m=V?.setPanelMode?.("line");if(st)st.textContent=m==="line"?"Щёлкните две точки линии реза на полке, затем часть, которую убрать.":"Сначала выберите кусок на схеме."});
  panel.querySelector("[data-trim-over]")?.addEventListener("click",()=>{const m=V?.setPairMode?.("over");if(st)st.textContent=m?"Щёлкните кусок, поверх которого пройдёт этот.":"Сначала щёлкните на схеме кусок этого элемента."});
  panel.querySelectorAll("[data-panel-mode]").forEach(btn=>btn.addEventListener("click",()=>{V?.setPanelMode?.(btn.dataset.panelMode);renderDetails()}));
  // (the edges of a panel typed: each axis changed — its own fix, one after the other)
  panel.querySelector("[data-panel-apply]")?.addEventListener("click",async e=>{const q=k=>panel.querySelector("[data-panel-"+k+"]"),fs=[];
   const a=num(q("lo")?.value),b=num(q("hi")?.value);if(!(b-a>5)){if(st)st.textContent="Верхний край должен быть дальше нижнего больше чем на 5 мм.";return}
   if(Math.round(a)!==pk.lo||Math.round(b)!==pk.hi)fs.push({ax:pk.ax,lo:Math.round(a),hi:Math.round(b)});
   if(pk.ax2&&q("lo2")){const a2=num(q("lo2").value),b2=num(q("hi2").value);if(!(b2-a2>5)){if(st)st.textContent="Конец должен быть дальше начала больше чем на 5 мм.";return}if(Math.round(a2)!==pk.lo2||Math.round(b2)!==pk.hi2)fs.push({ax:pk.ax2,lo:Math.round(a2),hi:Math.round(b2)})}
   if(!fs.length){if(st)st.textContent="Размеры не изменились.";return}
   for(const f of fs)await save({x:pk.x,y:pk.y,z:pk.z,action:"ends",...f},e.currentTarget)});
  // (back: the fixes of this element marked undone — kept for the journal —, the model built again by steps)
  const undo=async(list,btn)=>{if(btn)btn.disabled=true;try{for(const r of list){await schemeApi.update(r.id,{record_type:"scheme_trim_fix",title:r.title,data:{...r.data,undone:new Date().toISOString()}});r.data={...r.data,undone:true}}refreshAfterMemberChange()}catch(error){if(st)st.textContent="Не вернулось: "+(typeof irErrText==="function"?irErrText(error):String(error?.message||error))}finally{if(btn)btn.disabled=false}};
  panel.querySelector("[data-trim-undo-last]")?.addEventListener("click",e=>undo(fixedHere.slice(-1),e.currentTarget));
  panel.querySelector("[data-trim-undo]")?.addEventListener("click",e=>undo(fixedHere,e.currentTarget))
 }
 function renderDetails(){
  const panel=document.getElementById("schemeDetails");if(!panel)return;const c=selected();
  if(!c){panel.innerHTML=sideToggleHtml()+pickerHtml()+`<div class="scheme-detail-empty"><b>Элемент не выбран</b><span>Нажмите на элемент на схеме или добавьте новый.</span>${canEdit()?'<button type="button" data-scheme-add>＋ Добавить элемент</button>':""}</div>`;panel.querySelector("[data-scheme-add]")?.addEventListener("click",()=>{const V=window.irThreeSchemeView;if(V?.startPlacement)V.startPlacement();else openEditor()});bindElementPicker(panel);return}
  // The name as the register of the program has it now (it goes first: the engineer, 26.10.2026), else as placed.
  const a=axisText(c),between=c.dx||c.dy,linked=linkedMark(c),progress=markProgress(linked),name=String(linked?.name||"").trim()||c.mark_name;
  const progressHtml=progress?.total>0?`<div class="scheme-mark-progress">
    <b>Марка ${esc(c.mark)} · данные из ведомости</b>
    <div><span>Всего <strong>${fmt(progress.total)} шт.</strong></span><span>Смонтировано <strong>${fmt(progress.mounted)} шт.</strong></span><span>Осталось <strong>${fmt(progress.left)} шт.</strong></span></div>
    <div class="scheme-mark-progress-bar"><i style="width:${Math.max(0,Math.min(100,progress.mounted/progress.total*100))}%"></i></div>
    ${progress.state==="partial"?'<small>Ведомость показывает частичное выполнение марки, но не указывает, какой именно экземпляр смонтирован.</small>':""}
   </div>`:"";
  // Confirmation by the engineer (31.10.2026: «вот есть колонна, она не подтверждана статус, как ее подтвердить?»): the
  // element as it stands is right; a new placement keeps it as it is (the new reading beside it, in its card).
  const sameMark=c.import_batch?records().filter(r=>String(r.id)!==String(c.id)&&r.import_batch&&!r.engineer_confirmed&&String(r.mark||"")===String(c.mark||"")&&String(c.mark||"")):[];
  const confirmHtml=(c.import_batch&&!c.engineer_confirmed?`<button type="button" class="ok" data-scheme-confirm title="Положение, отметки и сечение верны: элемент станет «подтверждено», повторная расстановка его не изменит">✓ Подтвердить</button>`:"")+
   (sameMark.length?`<button type="button" class="ok" data-scheme-confirm-mark title="Подтвердить все неподтверждённые элементы марки ${esc(c.mark)} на схеме">✓ Все ${esc(c.mark)} (${sameMark.length+(c.engineer_confirmed?0:1)})</button>`:"");
  // (all of the mark at once, beside «✓ Все» — the engineer, 03.11.2026: «и удалить все? если есть подтвердить все»)
  const allOfMark=String(c.mark||"")?records().filter(r=>String(r.mark||"")===String(c.mark)):[];
  const actionsHtml=canEdit()?`<div class="scheme-detail-actions">${confirmHtml}<button type="button" data-scheme-edit>Редактировать</button><button type="button" data-scheme-copy-place>⧉ Размещение</button><button type="button" data-scheme-copy>⧉ Копировать позицию</button><button type="button" class="danger" data-scheme-delete>Удалить</button>${allOfMark.length>1?`<button type="button" class="danger" data-scheme-delete-mark title="Удалить со схемы все элементы марки ${esc(c.mark)}">Удалить все ${esc(c.mark)} (${allOfMark.length})</button>`:""}</div>${irProject.ai?.invoke?`<div class="scheme-journal-send"><input type="text" data-scheme-journal-note maxlength="500" placeholder="Комментарий к правке (необязательно)"><button type="button" data-scheme-journal title="Правки и расстановка записываются в журнал сами; кнопка добавляет к элементу ваш комментарий. Журнал уходит на GitHub каждый час">В журнал</button><small data-scheme-journal-state>${journalSent.has(String(c.id))?"В журнале: "+esc(journalSent.get(String(c.id))):""}</small></div>`:""}`:"";
  // (the piece of a trim clicked — its ends in mm, «убрать», «вернуть»: trimFixRows; at once on the model, no rebuilding)
  const pick=canEdit()?window.irThreeSchemeView?.pickInfo?.():null,pk=pick&&pick.trim&&String(pick.id)===String(c.id)&&pick.lo!=null?pick:null,fixedHere=trimFixRows().filter(r=>String(r.data.member_id||"")===String(c.id));
  const axWord={z:["Низ куска, мм","Верх куска, мм","по высоте"],x:["Начало куска, мм","Конец куска, мм","вдоль цифровых осей"],y:["Начало куска, мм","Конец куска, мм","вдоль буквенных осей"]};
  // (a sandwich panel clicked — its edges on two axes, its area, the modes of the mouse: pull an edge, cut by a line, cut out
  // a rectangle — the engineer, 20.11.2026 «сделай также с сэндвич панелями, но только чтобы сэндвич можно было резать как хочешь»)
  const em=window.irThreeSchemeView?.editMode?.()||"",pm=em==="line"||em==="rect"||em==="pull"?em:"",pAx=a=>a==="z"?["Низ, мм","Верх, мм","по высоте"]:axWord[a];
  const panelHtml=pk&&pk.panel?`<div class="scheme-trim-fix"><b>Сэндвич-панель под щелчком${pk.area!=null?" · площадь "+fmt(pk.area)+" м²":""}</b><div class="scheme-trim-drag"><button type="button" data-panel-mode="pull" data-edit-pull class="${pm==="pull"?"on":""}">Тянуть край</button><button type="button" data-panel-mode="line" class="${pm==="line"?"on":""}">Резать линией</button><button type="button" data-panel-mode="rect" class="${pm==="rect"?"on":""}">Вырез прямоугольником</button></div><small>${pm==="line"?"Щёлкните на панели две точки — линия реза под любым углом, третьим щелчком — часть, которую убрать.":pm==="rect"?"Нажмите на панели и протяните прямоугольник — в панели будет вырез, у края или в середине.":pm==="pull"?"Нажмите на панель ближе к верху, низу или боку и тяните.":"Выберите режим кнопкой выше, после правки — «Сохранить»."}</small>
    <div class="scheme-trim-fix-row"><label>${esc(pAx(pk.ax)[0])}<input data-panel-lo inputmode="decimal" value="${pk.lo}"></label><label>${esc(pAx(pk.ax)[1])}<input data-panel-hi inputmode="decimal" value="${pk.hi}"></label></div>
    ${pk.ax2?`<div class="scheme-trim-fix-row"><label>${esc(pAx(pk.ax2)[0])}<input data-panel-lo2 inputmode="decimal" value="${pk.lo2}"></label><label>${esc(pAx(pk.ax2)[1])}<input data-panel-hi2 inputmode="decimal" value="${pk.hi2}"></label></div>`:""}
    <div class="scheme-detail-actions"><button type="button" class="ok" data-panel-apply>Применить</button><button type="button" class="danger" data-trim-hide>Убрать этот кусок</button></div>${fixedHere.length?`<div class="scheme-detail-actions"><button type="button" data-trim-undo-last>↶ Отменить последнюю правку</button><button type="button" data-trim-undo>Вернуть как строит программа (${fixedHere.length})</button></div>`:""}<span class="scheme-trim-fix-state" data-trim-state></span></div>`:"";
  // (the card of a trim piece as on the mock-up the engineer approved — no paragraphs: the engineer, 20.11.2026 «ничего абсолютно
  // не понятно, убери лишний текст»; one short line, the rest in the tooltips)
  const whole=window.irThreeSchemeView?.dragWhole?.();
  // (a member of steel — carried whole by the mouse, with its details, bolts and welds; undo as for the trims — the engineer,
  // 20.11.2026 «сталь тоже двигать мышью»)
  const steelHtml=canEdit()&&!c.ft&&window.irThreeSchemeView?.pickInfo?`<div class="scheme-trim-fix"><b>Перенос</b><div class="scheme-trim-drag"><button type="button" data-edit-move class="${(window.irThreeSchemeView?.editMode?.()||"")==="move"?"on":""}" title="Переносить мышью весь элемент со всеми деталями и болтами; сквозь другую сталь нельзя — упирается">Двигать</button></div>${fixedHere.length?`<div class="scheme-detail-actions"><button type="button" data-trim-undo-last>↶ Отменить последний перенос</button><button type="button" data-trim-undo>Вернуть как строит программа</button></div>`:""}</div>`:"";
  // (the order of drawing of a trim or a part of a porch — «Назад» / «Вперёд»: over the others or behind them where two lie
  // in one place; the engineer 20.11.2026 «очерёдность … поменять в каждом элементе»)
  const orderOf=r=>{const l=r.lay||{};if(l.order!==undefined&&l.order!==null&&l.order!==""&&Number.isFinite(Number(l.order)))return Math.max(-2,Math.min(2,Math.round(Number(l.order))));if(r.ft==="trim"&&(l.trim==="reveal"||l.trim==="sill"))return-1;if(r.ft==="porch_part"&&l.part==="abut")return 1;return 0};
  const ORDER_WORD={"-2":"в самом низу","-1":"позади","0":"обычная","1":"впереди","2":"поверх всех"};
  const orderHtml=canEdit()&&(c.ft==="trim"||c.ft==="porch_part")?`<div class="scheme-detail-actions scheme-order-row"><span>Очерёдность: <b>${ORDER_WORD[String(orderOf(c))]}</b></span><button type="button" data-order-step="-1" ${orderOf(c)<=-2?"disabled":""} title="Показывать позади соседних элементов">Назад</button><button type="button" data-order-step="1" ${orderOf(c)>=2?"disabled":""} title="Поверх: проходящую сквозь металл или панель — поднять поверх них, иначе показывать поверх соседних">Вперёд</button></div>`:"";
  const trimHtml=panelHtml||(canEdit()&&(pk||fixedHere.length)?`<div class="scheme-trim-fix"><b>Фасонный элемент</b>${pk?`<div class="scheme-trim-drag"><button type="button" data-trim-mode="whole" class="${em==="move"&&whole?"on":""}" title="Переносить мышью все полки и куски этого элемента вместе">Двигать целиком</button><button type="button" data-trim-mode="piece" class="${em==="move"&&!whole?"on":""}" title="Переносить мышью только кусок под щелчком">Двигать полку</button><button type="button" data-edit-pull class="${em==="pull"?"on":""}" title="Тянуть мышью конец куска — длина">Тянуть край</button></div>
    <div class="scheme-trim-fix-row"><label>${pk.ax==="z"?"Низ":"Начало"}, мм<input data-trim-lo inputmode="decimal" value="${pk.lo}"></label><label>${pk.ax==="z"?"Верх":"Конец"}, мм<input data-trim-hi inputmode="decimal" value="${pk.hi}"></label><label>Длина, мм<input data-trim-len inputmode="decimal" value="${pk.hi-pk.lo}"></label></div>
    <div class="scheme-detail-actions"><button type="button" class="ok" data-trim-apply>Применить</button><button type="button" class="danger" data-trim-hide>Убрать кусок</button><button type="button" data-trim-corner title="Щёлкните потом второй кусок в углу: оба обрежутся на ус и сомкнутся впритык">Сделать угол</button><button type="button" data-trim-over title="Щёлкните потом второй кусок: этот пройдёт поверх него до его дальней грани, тот упрётся">Этот поверх</button><button type="button" data-trim-line title="Щёлкните две точки на полке — линия реза под любым углом, затем часть, которую убрать. «Одну полку» — режется только она, «Весь элемент» — весь профиль у линии">Срезать по линии</button></div>`:""}${fixedHere.length?`<div class="scheme-detail-actions"><button type="button" data-trim-undo-last>↶ Отменить</button><button type="button" data-trim-undo title="Убрать все ваши правки этого элемента (${fixedHere.length})">Вернуть как было</button></div>`:""}<span class="scheme-trim-fix-state" data-trim-state></span></div>`:"");
  // The card in plain words, by the drawings (src/scheme-element-card.js): what it is, its section, where it stands, what
  // the drawings say of it; the exact coordinates folded away. The tiles of before only when the module is not loaded.
  const EC=window.irSchemeElementCard;
  if(EC){
   const e={mark:c.ft==="trim"?markShown(c).split(" · ")[0]:c.mark,name,type_name:String(c.type_name||FITTING_LABEL[c.ft]||""),type_key:String(c.type_key||""),lay:c.lay||null,group:recordMarkGroup(c).key,geometry:c.geometryType,
    profile:profileShown(c),standard:String(c.profile_standard||""),section:sectionShown(c),steel:String(c.steel||""),joint:c.joint||null,status:c.status,
    status_label:statusText(c.status),status_title:progress?.total>0?"Статус по ведомости марок":"Статус задан вручную",
    x:c.x,y:c.y,x2:c.x2,y2:c.y2,z0:c.z0,z2:c.z2,mx:c.mx,my:c.my,mz:c.mz,r:c.r,ri:c.ri,sw:c.sw,ft:c.ft,
    doc:srcOf(c).doc,src_section:c.source_section||c.kmd_mark||c.kmd_file?sectionOfRecord(c):"",kmd:c.kmd_mark||c.kmd_file?1:undefined,src_sheet:srcOf(c).sheet,src_file:srcOf(c).file,instance_status:String(c.instance_status||""),preliminary:isPreliminary(c),
    reasons:Array.isArray(c.instance_reasons)?c.instance_reasons.map(String):[],sources:c.param_sources&&typeof c.param_sources==="object"?c.param_sources:null,
    pdf_new:c.pdf_new&&typeof c.pdf_new==="object"?c.pdf_new:null,check_note:String(c.check_note||""),manual:!c.import_batch&&c.ft!=="porch_part",
    confirmed:c.engineer_confirmed&&typeof c.engineer_confirmed==="object"?c.engineer_confirmed:null,edited:Boolean(c.engineer_edited)};
   // (the axes as on the drawing — 01…010, not «О1…О10»: axName of the card; the engineer, 17.11.2026 «03 и О3 разные вещи»)
   const AX=window.irSchemeElementCard?.axName||String,rnAX=m=>Object.fromEntries([...m].map(([k,v])=>[AX(k),v]));
   const grid={axesX:axesX.map(AX),axesY:axesY.map(AX),posX:rnAX(axisXPos),posY:rnAX(axisYPos)};
   // As the card of the report of 21.10.2026: the day of mounting, the sheet, the masses, the bolts, the nodes and the parts
   // of the member in their colours on the model (src/scheme-element-card.js head … parts).
   if(!mountDays&&progress?.total>0)loadMountDays().then(()=>{if(selectedId===c.id)renderDetails()});
   const V=window.irThreeSchemeView,day=mountDay(linked,progress),fitTrim=c.ft==="trim"||c.ft==="panel"&&Boolean(trimHtml);
   Object.assign(e,{status_date:day.date,status_more:day.more,delivery_more:dlvFields(c).delivery_more||"",sheet:sheetOfRecord(c),mass_kmd:markMass(c,linked),model:V?.card?.(c.id)||null,
    spec:Array.isArray(c.parts?.rows)?c.parts:null,kgm:t=>V?.massPerMetre?.(t,c.profile_standard)??null});
   panel.innerHTML=sideToggleHtml()+pickerHtml()+`<div class="ec-card"><div class="scheme-detail-title"><span>Выбранный элемент</span></div>${EC.head(e)}${EC.facts(e)}${EC.nodes(e)}${EC.parts(e)}${EC.traits(e,grid)}${EC.drawings(e)}${fitTrim?"":'<div class="ec-mark-host"></div>'}
    ${progressHtml}${fastenersHtml(c)}${drillHtml(c)}${cutsHtml(c)}${platesHtml(c)}${fitTrim?"":EC.coords(e)}</div>${cardActs(trimHtml||steelHtml,orderHtml,actionsHtml,em)}`;
   EC.bind(panel,String(c.id));
  }else
  panel.innerHTML=sideToggleHtml()+pickerHtml()+`<div class="scheme-detail-title"><span>Выбранный элемент</span><b>${esc(c.mark||"—")}</b>${name?`<small>${esc(name)}</small>`:""}</div>${instanceHtml(c)}
   <div class="scheme-detail-grid">
    <div><span>Наименование</span><b>${esc(name||"—")}</b></div>
    <div><span>Тип элемента</span><b>${esc(c.type_name||FITTING_LABEL[c.ft]||geometryLabel(c.geometryType))}</b></div><div><span>Сечение</span><b>${esc(sectionShown(c))}</b></div>
    <div><span>Профиль</span><b>${esc(profileShown(c))}</b></div>
    <div><span>${progress?.total>0?"Статус по ведомости":"Статус (ручной)"}</span><b class="${c.status==="mounted"?"ok":c.status==="partial"?"partial":"wait"}">${statusText(c.status)}</b></div>
    <div><span>Ось ${esc(axesX[0])}–${esc(axesX.at(-1))}</span><b>${esc(a.x)}</b></div>
    <div><span>Ось ${esc(axesY[0])}–${esc(axesY.at(-1))}</span><b>${esc(a.y)}</b></div>
    <div><span>Коорд. X</span><b>${fmt(c.x)} мм</b></div>
    <div><span>Коорд. Y</span><b>${fmt(c.y)} мм</b></div>
    <div><span>Низ</span><b>${fmt(c.z0)} мм</b></div>
    <div><span>Верх / конец Z</span><b>${fmt(c.z2)} мм</b></div>
    ${c.geometryType==="bent"?`<div><span>Конёк X</span><b>${fmt(c.mx)} мм</b></div><div><span>Конёк Y</span><b>${fmt(c.my)} мм</b></div><div><span>Конёк Z</span><b>${fmt(c.mz)} мм</b></div><div><span>Длина обеих ветвей</span><b>${fmt(Math.hypot(c.mx-c.x,c.my-c.y,c.mz-c.z0)+Math.hypot(c.x2-c.mx,c.y2-c.my,c.z2-c.mz))} мм</b></div>`:""}
    ${c.geometryType!=="column"?`<div><span>Конец X</span><b>${fmt(c.x2)} мм</b></div><div><span>Конец Y</span><b>${fmt(c.y2)} мм</b></div>`:""}
   </div>
   ${progressHtml}
   ${fastenersHtml(c)}${drillHtml(c)}${cutsHtml(c)}${platesHtml(c)}${partsHtml(c)}
   ${between?`<div class="scheme-between"><b>Элемент между осями</b><span>${esc(a.x)} / ${esc(a.y)}</span><small>Положение вычисляется от выбранных базовых осей и сохраняется точно в миллиметрах.</small></div>`:""}
   ${cardActs(trimHtml||steelHtml,orderHtml,actionsHtml,em)}`;
  loadMarkCard(panel,c);
  // («Показать поверх» of a trim going through the steel or a panel — the trim lifted over them by the 3D, an edit of the
  // mode; the order of drawing only where it goes through nothing: the engineer 20.11.2026 «когда нажимаешь показать сверху,
  // он ее выше поднимает, но не ставит поверх металла»)
  panel.querySelectorAll("[data-order-step]").forEach(b=>b.addEventListener("click",async()=>{if(!canEdit())return;const row=arr(rows).find(r=>String(r.id)===String(c.id));if(!row)return;
   const stEl=panel.querySelector("[data-trim-state]");
   if(Number(b.dataset.orderStep)>0&&c.ft==="trim"&&window.irThreeSchemeView?.liftOver){const lf=window.irThreeSchemeView.liftOver(c.id);
    if(lf?.mm>0){if(stEl)stEl.textContent=`Поднята поверх металла и панелей на ${lf.mm} мм. «Сохранить» — записать, «↶» — отменить.`;try{paintEditState()}catch(e){}return}
    if(lf?.mm<0&&stEl)stEl.textContent=`Пересекает ${(lf.who||[]).slice(0,3).join(", ")||"металл или панель"}: ${lf.stuck?"одним сдвигом не выйти":`выйти можно сдвигом на ${-lf.mm} мм — больше 30 мм`}, не двигаю. Изменена только очерёдность показа — сдвиньте вручную («Двигать»).`}
   const next=Math.max(-2,Math.min(2,orderOf(c)+Number(b.dataset.orderStep))),d=row.data||{},data={...d,layout:{...(d.layout||{}),order:next}};b.disabled=true;
   try{const saved=await schemeApi.update(row.id,{record_type:row.record_type||"scheme_column",parent_id:row.parent_id,title:row.title,data});if(!rememberSavedSchemeRecord(saved))rows=arr(rows).map(r=>String(r.id)===String(row.id)?{...r,data}:r);refreshAfterMemberChange()}
   catch(error){alert((typeof irErrText==="function"?irErrText(error):String(error?.message||error)));b.disabled=false}}));
  bindTrimFix(panel,c,pk,fixedHere);
  // The journal of edits: the element as it is now, what the program placed and the comment (src/ai-training.js).
  panel.querySelector("[data-scheme-journal]")?.addEventListener("click",async e=>{
   const btn=e.currentTarget,state=panel.querySelector("[data-scheme-journal-state]"),note=panel.querySelector("[data-scheme-journal-note]");btn.disabled=true;
   try{const r=await irProject.ai.invoke("ai-montage:journal-add",{objectId:oid,elementId:String(c.id),comment:note?.value||""});
    const t=journalStamp(r.entry.text);journalSent.set(String(c.id),t);if(state)state.textContent="В журнале: "+t;if(note)note.value=""}
   catch(error){if(state)state.textContent="Не записано: "+(typeof irErrText==="function"?irErrText(error?.message||error):String(error?.message||error))}
   finally{btn.disabled=false}
  });
  const confirmBy=async(ids,btn)=>{
   if(btn)btn.disabled=true;
   try{const n=await confirmElements(ids);if(!n)alert("Нечего подтверждать: элементы уже подтверждены или удалены.")}
   catch(error){alert("Не подтверждено: "+(typeof irErrText==="function"?irErrText(error):String(error?.message||error)))}
   finally{if(btn)btn.disabled=false}
  };
  panel.querySelector("[data-scheme-confirm]")?.addEventListener("click",e=>confirmBy([String(c.id)],e.currentTarget));
  panel.querySelector("[data-scheme-confirm-mark]")?.addEventListener("click",e=>{
   const ids=[...(c.engineer_confirmed?[]:[String(c.id)]),...sameMark.map(r=>String(r.id))];
   if(!confirm(`Подтвердить все элементы марки «${c.mark}» на схеме: ${ids.length}?\nИх положение и отметки станут «подтверждено», повторная расстановка их не изменит.`)){restoreKeyboardAfterConfirm();return}
   restoreKeyboardAfterConfirm();confirmBy(ids,e.currentTarget)
  });
  panel.querySelector("[data-scheme-edit]")?.addEventListener("click",()=>openEditor(c));
  panel.querySelector("[data-scheme-copy]")?.addEventListener("click",()=>openEditor(c,true));
  panel.querySelector("[data-scheme-copy-place]")?.addEventListener("click",()=>{
   const mark=linkedMark(c),quota=mark&&markPlacement(mark);
   if(!quota?.left){alert("Нет остатка марки по ведомости.");return}
   window.irThreeSchemeView?.startCopy?.(String(c.id))
  });
  panel.querySelector("[data-scheme-delete-mark]")?.addEventListener("click",async e=>{
   const btn=e.currentTarget,ids=allOfMark.map(r=>String(r.id));
   if(!confirm(`Удалить со схемы все элементы марки «${c.mark}»: ${ids.length}?\nВернуть можно 7 дней: кнопка «🗑 Удалённые».`)){restoreKeyboardAfterConfirm();return}
   restoreKeyboardAfterConfirm();btn.disabled=true;let n=0;
   try{
    // (one line in the journal for the whole mark: the journal is read whole for each line)
    await journalAuto(c.id,"deleted",{comment:`Удалены все элементы марки ${c.mark}: ${ids.length}`});
    for(const id of ids){btn.textContent=`Удаляется… ${n}/${ids.length}`;await schemeApi.remove(id);n++}
   }catch(error){alert(`Удалено ${n} из ${ids.length}: `+(typeof irErrText==="function"?irErrText(error):String(error?.message||error)))}
   bumpTrash();
   rows=await schemeApi.list().catch(()=>rows);selectedId="";refreshAfterMemberChange();restoreKeyboardAfterConfirm()
  });
  panel.querySelector("[data-scheme-delete]")?.addEventListener("click",async()=>{if(!confirm(`Удалить элемент ${c.mark?`«${c.mark}» `:""}со схемы?\nВернуть можно 7 дней: кнопка «🗑 Удалённые».`)){restoreKeyboardAfterConfirm();return}restoreKeyboardAfterConfirm();await journalAuto(c.id,"deleted");{const rr=allRecords().find(r=>String(r.id)===String(c.id));if(rr&&isTrimRow(rr))removedTrimsList.push(goneTrimOf(rr))}await schemeApi.remove(c.id);bumpTrash();rows=await schemeApi.list().catch(()=>rows);selectedId="";refreshAfterMemberChange();restoreKeyboardAfterConfirm()});bindElementPicker(panel)
 }
 let gridDraft=null;
 const yAlphabet=["А","Б","В","Г","Д","Е","Ж","З","И","К","Л","М","Н","П","Р","С","Т","У","Ф","Х","Ц","Ч","Ш","Щ","Э","Ю","Я"];
 function nextAxisLabel(key,items){
  if(key==="x"){const nums=items.map(x=>Number(x)).filter(Number.isFinite);return String((nums.length?Math.max(...nums):items.length)+1)}
  return yAlphabet.find(x=>!items.includes(x))||`Ось ${items.length+1}`
 }
 function gridDirectionHtml(key){
  const isX=key==="x",items=isX?gridDraft.axesX:gridDraft.axesY,spans=isX?gridDraft.spansX:gridDraft.spansY,size=isX?gridDraft.sizeX:gridDraft.sizeY,title=`${items[0]}–${items.at(-1)}`,direction=isX?gridDraft.dirX:gridDraft.dirY;
  return`<section data-grid-section="${key}">
   <div class="scheme-grid-config-head"><div><b>Направление ${esc(title)}</b><span>${items.length} осей · ${spans.length} пролётов</span></div><button type="button" data-grid-equal="${key}">Распределить равномерно</button></div>
   <label class="scheme-grid-size"><span>Общий размер</span><input type="text" inputmode="decimal" data-grid-size="${key}" value="${esc(fmt(size))}"><small>мм</small></label>
   <label class="scheme-grid-direction"><span>Отображение осей</span><select data-grid-direction="${key}">${isX?`<option value="ltr" ${direction==="ltr"?"selected":""}>Слева направо: ${esc(items[0])} → ${esc(items.at(-1))}</option><option value="rtl" ${direction==="rtl"?"selected":""}>Справа налево: ${esc(items[0])} → ${esc(items.at(-1))}</option>`:`<option value="btt" ${direction==="btt"?"selected":""}>Снизу вверх: ${esc(items[0])} → ${esc(items.at(-1))}</option><option value="ttb" ${direction==="ttb"?"selected":""}>Сверху вниз: ${esc(items[0])} → ${esc(items.at(-1))}</option>`}</select></label>
   <div class="scheme-grid-axis-title"><span>Оси</span><small>Название оси можно изменить</small></div>
   <div class="scheme-axis-list">${items.map((axis,i)=>`<div class="scheme-axis-item"><input type="text" data-grid-axis="${key}" data-index="${i}" value="${esc(axis)}"><button type="button" data-grid-remove-axis="${key}" data-index="${i}" ${items.length<=2?"disabled":""} title="Удалить ось">×</button></div>`).join("")}<button type="button" class="scheme-add-axis" data-grid-add-axis="${key}">＋ Добавить ось</button></div>
   <div class="scheme-grid-axis-title"><span>Пролёты</span><small>Расстояние между соседними осями</small></div>
   <div class="scheme-grid-spans">${spans.map((value,i)=>`<label><span>${esc(pairLabel(items,i))}</span><input type="text" inputmode="decimal" data-grid-span="${key}" data-index="${i}" value="${esc(fmt(value))}"><small>мм</small></label>`).join("")}</div>
   <div class="scheme-grid-total" id="schemeGridTotal${isX?"X":"Y"}"></div>
  </section>`
 }
 function gridEditorHtml(){
  return`<dialog id="schemeGridEditor" class="scheme-grid-editor"><form id="schemeGridForm" novalidate><div class="scheme-editor-head"><div><h2>Параметры сетки</h2><p>Добавляйте и удаляйте оси, меняйте их названия, пролёты и общий размер сетки.</p></div><button type="button" id="schemeGridX">×</button></div>
   <div class="scheme-grid-warning">В Общей схеме нельзя удалить используемые оси. Дополнительная сетка настраивается отдельно, координаты элементов сохраняются в миллиметрах.</div>
   <div class="scheme-grid-config" id="schemeGridBody"></div>
   <div class="scheme-form-error" id="schemeGridError" hidden></div>
   <div class="actions"><button type="button" id="schemeGridCancel">Отмена</button><button type="submit" class="primary" id="schemeGridSave">Сохранить сетку</button></div>
  </form></dialog>`
 }
 function showGridError(message){
  const err=document.getElementById("schemeGridError");if(!err)return;err.textContent=message||"";err.hidden=!message
 }
 function renderGridEditor(){
  const body=document.getElementById("schemeGridBody");if(!body||!gridDraft)return;body.innerHTML=gridDirectionHtml("x")+gridDirectionHtml("y");
  body.querySelectorAll("[data-grid-axis]").forEach(el=>{el.oninput=()=>{const key=el.dataset.gridAxis,i=Number(el.dataset.index),items=key==="x"?gridDraft.axesX:gridDraft.axesY;items[i]=el.value};el.onchange=()=>{const key=el.dataset.gridAxis,i=Number(el.dataset.index),items=key==="x"?gridDraft.axesX:gridDraft.axesY;items[i]=el.value.trim();renderGridEditor()}});
  body.querySelectorAll("[data-grid-span]").forEach(el=>el.oninput=()=>{const key=el.dataset.gridSpan,i=Number(el.dataset.index),spans=key==="x"?gridDraft.spansX:gridDraft.spansY;spans[i]=num(el.value);refreshGridEditor()});
  body.querySelectorAll("[data-grid-size]").forEach(el=>el.oninput=()=>{if(el.dataset.gridSize==="x")gridDraft.sizeX=num(el.value);else gridDraft.sizeY=num(el.value);refreshGridEditor()});
  body.querySelectorAll("[data-grid-direction]").forEach(el=>el.onchange=()=>{if(el.dataset.gridDirection==="x")gridDraft.dirX=el.value;else gridDraft.dirY=el.value});
  body.querySelectorAll("[data-grid-equal]").forEach(btn=>btn.onclick=()=>{const key=btn.dataset.gridEqual,count=(key==="x"?gridDraft.axesX:gridDraft.axesY).length-1,total=key==="x"?gridDraft.sizeX:gridDraft.sizeY,vals=equalSpans(total,count);if(key==="x")gridDraft.spansX=vals;else gridDraft.spansY=vals;renderGridEditor()});
  body.querySelectorAll("[data-grid-add-axis]").forEach(btn=>btn.onclick=()=>{const key=btn.dataset.gridAddAxis,items=key==="x"?gridDraft.axesX:gridDraft.axesY,sources=key==="x"?gridDraft.sourceX:gridDraft.sourceY,spans=key==="x"?gridDraft.spansX:gridDraft.spansY,sizeKey=key==="x"?"sizeX":"sizeY",suggested=Math.max(1,Math.round(spans.length?spans.reduce((s,x)=>s+num(x),0)/spans.length:6000));items.push(nextAxisLabel(key,items));sources.push(null);spans.push(suggested);gridDraft[sizeKey]+=suggested;renderGridEditor()});
  body.querySelectorAll("[data-grid-remove-axis]").forEach(btn=>btn.onclick=()=>{const key=btn.dataset.gridRemoveAxis,i=Number(btn.dataset.index),items=key==="x"?gridDraft.axesX:gridDraft.axesY,sources=key==="x"?gridDraft.sourceX:gridDraft.sourceY,spans=key==="x"?gridDraft.spansX:gridDraft.spansY,sizeKey=key==="x"?"sizeX":"sizeY";if(items.length<=2)return;const source=sources[i],used=activeScheme==="all"&&source&&allRecords().some(r=>String(key==="x"?r.axis_x:r.axis_y)===String(source));if(used){showGridError(`Ось «${source}» используется колоннами. Сначала перенесите эти колонны на другую ось.`);return}showGridError("");if(i===0){gridDraft[sizeKey]-=num(spans.shift());items.shift();sources.shift()}else if(i===items.length-1){gridDraft[sizeKey]-=num(spans.pop());items.pop();sources.pop()}else{spans[i-1]=num(spans[i-1])+num(spans[i]);spans.splice(i,1);items.splice(i,1);sources.splice(i,1)}renderGridEditor()});
  refreshGridEditor()
 }
 function openGridEditor(){
  const d=document.getElementById("schemeGridEditor");if(!d)return;gridDraft={axesX:[...axesX],axesY:[...axesY],sourceX:[...axesX],sourceY:[...axesY],spansX:[...gridXSpans],spansY:[...gridYSpans],sizeX:targetSpanX,sizeY:targetSpanY,dirX:gridDirX,dirY:gridDirY};showGridError("");renderGridEditor();d.showModal()
 }
 function refreshGridEditor(){
  if(!gridDraft)return;const tx=document.getElementById("schemeGridTotalX"),ty=document.getElementById("schemeGridTotalY"),save=document.getElementById("schemeGridSave"),sx=gridDraft.spansX.reduce((s,x)=>s+num(x),0),sy=gridDraft.spansY.reduce((s,x)=>s+num(x),0);
  const paint=(el,sum,target)=>{const diff=target-sum,ok=target>0&&Math.abs(diff)<.11;el.className=`scheme-grid-total ${ok?"ok":"bad"}`;el.innerHTML=`<span>Сумма пролётов</span><b>${fmt(sum)} мм</b><small>${ok?"Совпадает с размером":diff>0?`Не хватает ${fmt(diff)} мм`:`Превышение ${fmt(Math.abs(diff))} мм`}</small>`;return ok};
  const unique=a=>a.length===new Set(a.map(x=>String(x).trim().toLowerCase())).size&&a.every(x=>String(x).trim()),okX=paint(tx,sx,gridDraft.sizeX),okY=paint(ty,sy,gridDraft.sizeY),positive=gridDraft.spansX.every(x=>num(x)>0)&&gridDraft.spansY.every(x=>num(x)>0),names=unique(gridDraft.axesX)&&unique(gridDraft.axesY);save.disabled=!(okX&&okY&&positive&&names&&gridDraft.axesX.length>=2&&gridDraft.axesY.length>=2)
 }
 function bindGridEditor(){
  if(!canEdit())return;const d=document.getElementById("schemeGridEditor"),form=document.getElementById("schemeGridForm");if(!d||!form)return;
  document.getElementById("schemeGridConfig")?.addEventListener("click",openGridEditor);document.getElementById("schemeGridX").onclick=()=>d.close();document.getElementById("schemeGridCancel").onclick=()=>d.close();
  form.onsubmit=async e=>{e.preventDefault();showGridError("");if(!gridDraft)return;const ax=gridDraft.axesX.map(x=>String(x).trim()),ay=gridDraft.axesY.map(x=>String(x).trim()),xs=gridDraft.spansX.map(num),ys=gridDraft.spansY.map(num),sx=xs.reduce((s,x)=>s+x,0),sy=ys.reduce((s,x)=>s+x,0);if(ax.some(x=>!x)||ay.some(x=>!x)||new Set(ax.map(x=>x.toLowerCase())).size!==ax.length||new Set(ay.map(x=>x.toLowerCase())).size!==ay.length){showGridError("Названия осей должны быть заполнены и не должны повторяться.");return}if(xs.some(x=>x<=0)||ys.some(x=>x<=0)||gridDraft.sizeX<=0||gridDraft.sizeY<=0){showGridError("Размеры и расстояния между осями должны быть больше 0.");return}if(Math.abs(sx-gridDraft.sizeX)>=.11||Math.abs(sy-gridDraft.sizeY)>=.11){showGridError("Сумма пролётов должна совпадать с общим размером каждого направления.");return}
   const mapX=new Map(gridDraft.sourceX.map((old,i)=>old?[String(old),ax[i]]:null).filter(Boolean)),mapY=new Map(gridDraft.sourceY.map((old,i)=>old?[String(old),ay[i]]:null).filter(Boolean));
   const nextGrid={axes_x:ax,axes_y:ay,x_spans_mm:xs,y_spans_mm:ys,span_x_mm:gridDraft.sizeX,span_y_mm:gridDraft.sizeY,x_direction:gridDraft.dirX,y_direction:gridDraft.dirY};
   const view=activeView(),gridBefore={axes_x:[...axesX],axes_y:[...axesY],x_spans_mm:[...gridXSpans],y_spans_mm:[...gridYSpans]};try{
    if(view)await schemeApi.update(view.id,{record_type:"scheme_view",title:view.data?.name||view.title||"Монтажная сетка",data:{...view.data,grid:nextGrid}});
    else{
     for(const row of arr(rows).filter(r=>r.record_type==="scheme_column"||r.data?.entity_type==="column")){
      const d0=row.data||{},nx=mapX.get(String(d0.axis_x||""))||String(d0.axis_x||""),ny=mapY.get(String(d0.axis_y||""))||String(d0.axis_y||"");
      if(nx!==String(d0.axis_x||"")||ny!==String(d0.axis_y||""))await schemeApi.update(row.id,{record_type:row.record_type||"scheme_column",title:row.title||d0.position||"Колонна",data:{...d0,axis_x:nx,axis_y:ny}})
     }
     const existing=gridRecord(),payload={record_type:"scheme_grid",title:"Сетка осей",data:{entity_type:"grid",...nextGrid}};
     if(existing)await schemeApi.update(existing.id,payload);else await schemeApi.create(payload);
    }
    rows=await schemeApi.list();refreshGridModel();d.close();gridDraft=null;draw();journalAuto(null,"grid",{grid:{before:gridBefore,after:nextGrid}})
   }catch(error){showGridError("Не удалось сохранить сетку: "+(typeof irErrText==="function"?irErrText(error):String(error?.message||error)))}
  }
 }
 function editorHtml(){
  return`<dialog id="schemeEditor" class="scheme-editor"><form id="schemeForm" novalidate><input type="hidden" name="id"><div class="scheme-editor-head"><div><h2 id="schemeEditorTitle">Добавить элемент</h2><p>Выберите марку для текущей монтажной схемы и задайте положение относительно осей.</p></div><button type="button" id="schemeEditorX">×</button></div>
   <div class="scheme-form-grid">
    <label class="wide scheme-editor-grid-field">Сетка размещения<select name="scheme_target" id="schemeEditorGridSelect">${schemeGroups().map(g=>`<option value="${esc(g.key)}">${esc(g.label)}</option>`).join("")}</select><small>По умолчанию — текущая сетка. На Общей схеме видны все размещённые конструкции.</small></label>
    <label class="wide scheme-mark-field">Марка из ведомости<div class="scheme-mark-search"><input id="schemeMarkSearch" type="search" autocomplete="off" placeholder="Поиск по марке или наименованию…"><span id="schemeMarkCount"></span></div><select name="mark_id" required>${markOptions("")}</select><div id="schemeMarkPlacementInfo" class="scheme-mark-placement-info" aria-live="polite"></div></label>
    <label>Статус монтажа<select name="status"><option value="planned">Не смонтирована</option><option value="partial">Частично</option><option value="mounted">Смонтирована</option></select></label><div class="scheme-editor-mount-info wide" id="schemeEditorMountInfo"></div>
    <label>Геометрия элемента<select name="geometry_type" id="schemeGeometryType">${geometryOptions("column")}</select></label>
    <label>Тип сечения<select name="section_type">${sectionOptions("ibeam")}</select></label>
    <label class="wide">Профиль / обозначение<input name="profile_name" placeholder="Например: 40К2, 300×300×10, Ø273×8"></label>
    <div class="scheme-simple wide" id="schemeSimple"><b>Положение и размеры</b><div class="scheme-simple-where" id="schemeSimpleWhere"></div>
     <label>Длина, мм<input name="len_mm" inputmode="decimal" title="Меняет конец элемента, начало остаётся на месте"></label>
     <label>Низ (отметка начала), мм<input name="z0_mm" inputmode="decimal" value="0"></label>
     <label>Верх (отметка конца), мм<input name="z1_mm" inputmode="decimal" value="8400"></label>
     <small class="wide">Оранжевая линия на схеме показывает элемент так, как он будет сохранён.</small>
    </div>
    <details class="wide scheme-exact" id="schemeExact"><summary>Где стоит: оси и смещения (точные координаты)</summary><div class="scheme-exact-body">
    <div class="scheme-form-axis"><b>Направление ${esc(axesX[0])}–${esc(axesX.at(-1))}</b><label>Базовая ось<select name="axis_x">${axisOptions(axesX,axesX[0])}</select></label><label>Смещение, мм<input name="offset_x_mm" inputmode="decimal" value="0"></label></div>
    <div class="scheme-form-axis"><b>Направление ${esc(axesY[0])}–${esc(axesY.at(-1))}</b><label>Базовая ось<select name="axis_y">${axisOptions(axesY,axesY[0])}</select></label><label>Смещение, мм<input name="offset_y_mm" inputmode="decimal" value="0"></label></div>
    <div class="scheme-member-end wide" id="schemeMemberEnd" hidden><b>Конец элемента — вторая точка для балки, связи или фермы</b>
     <div><label>Ось по X<select name="end_axis_x">${axisOptions(axesX,axesX[1]||axesX[0])}</select></label><label>Смещение X, мм<input name="end_offset_x_mm" inputmode="decimal" value="0"></label>
     <label>Ось по Y<select name="end_axis_y">${axisOptions(axesY,axesY[0])}</select></label><label>Смещение Y, мм<input name="end_offset_y_mm" inputmode="decimal" value="0"></label></div></div>
    <div class="scheme-member-end wide" id="schemeMemberMiddle" hidden><b>Конёк / излом — одна балка, две наклонные части</b>
     <label class="wide scheme-ridge-mode">Расположение конька
      <select name="ridge_mode" id="schemeRidgeMode">
       <option value="center">По центру — X/Y между началом и концом</option>
       <option value="manual">Вручную — точные оси и смещения X/Y</option>
      </select>
     </label>
     <div class="scheme-middle-coordinates" id="schemeMiddleCoordinates">
      <label>Ось по X<select name="mid_axis_x">${axisOptions(axesX,axesX[1]||axesX[0])}</select></label><label>Смещение X, мм<input name="mid_offset_x_mm" inputmode="decimal" value="0"></label>
      <label>Ось по Y<select name="mid_axis_y">${axisOptions(axesY,axesY[0])}</select></label><label>Смещение Y, мм<input name="mid_offset_y_mm" inputmode="decimal" value="0"></label>
     </div>
     <div class="scheme-ridge-note" id="schemeRidgeNote">X/Y конька рассчитываются автоматически точно посередине между началом и концом. Смещения вручную не требуются.</div>
     <label>Отметка конька Z, мм<input name="mid_z_mm" inputmode="decimal" value="10000"></label>
    </div>
    <label>Поворот, °<input name="rotation_deg" inputmode="decimal" value="0"></label>
    <div class="scheme-coordinate-preview wide" id="schemeCoordPreview"></div>
    </div></details>
   </div>
   <div class="scheme-form-error" id="schemeFormError" hidden></div>
   <div class="actions"><button type="button" id="schemeEditorCancel">Отмена</button><button type="submit" class="primary">Сохранить элемент</button></div>
  </form></dialog>`
 }
 function openEditor(c=null,copy=false,placement=null){
  const d=document.getElementById("schemeEditor"),f=document.getElementById("schemeForm"),err=document.getElementById("schemeFormError");if(!d||!f)return;
  // Position templates retain exact XY, both Z elevations, ridge, profile
  // and rotation, while creating a new record with its own available mark.
  const copyingPosition=Boolean(c&&copy);
  if(copyingPosition)c={...c,id:"",status:"planned",position:"",title:""};
  f.reset();f.dataset.copyPosition=copyingPosition?"1":"0";err.hidden=true;
  // The geometries and sections of the element's kind: a sandwich panel offers a panel and a profiled sheet, not an I-beam.
  const fitShape=(src,m,geo)=>{const ek=elementKind(src,m);f.elements.geometry_type.innerHTML=geometryOptions(geo,ek);f.elements.section_type.innerHTML=sectionOptions(sectionFor(src,ek),ek);f.elements.profile_name.placeholder=ek==="panel"||ek==="profsheet"?"Например: ПС 5490.1190.150, Н57-750-0,7":"Например: 40К2, 300×300×10, Ø273×8"};
  document.getElementById("schemeEditorTitle").textContent=copyingPosition?"Копировать позицию — параметры и отметки Z":c?"Редактировать элемент":"Добавить элемент";
  f.elements.id.value=copyingPosition?"":c?.id||"";
  // Reopen the actual stored grid for edits and copies, including the shared grid.
  const sourceView=c?.scheme_view_id&&c.scheme_view_id!=="all"?customViews().find(x=>String(x.id)===String(c.scheme_view_id)):null;
  let gridChoice=c?.scheme_view_id==="all"?"all":sourceView?"view:"+sourceView.id:activeScheme,editorGrid=gridForEditor(gridChoice),editorMarks=marksForGrid(gridChoice);
  const sourceGeometry=c?.geometryType||c?.geometry_type||"";
  const compatibleMark=m=>!copyingPosition||guessGeometry(m)===(sourceGeometry==="bent"?"beam":sourceGeometry);
  if(copyingPosition)editorMarks=editorMarks.filter(compatibleMark);
  f.elements.scheme_target.value=gridChoice;
  let chosenMark=placement?.markId||resolveSavedMarkId(c),currentMark=chosenMark;
  const editingId=String(f.elements.id.value||""),unresolvedExisting=!!editingId&&!currentMark,
   search=document.getElementById("schemeMarkSearch"),count=document.getElementById("schemeMarkCount"),
   selection=f.elements.mark_id,availability=document.getElementById("schemeMarkPlacementInfo");
  if(!editorMarks.some(m=>m.id===chosenMark&&markAvailable(m,editingId)))chosenMark=editorMarks.find(m=>markAvailable(m,editingId))?.id||"";
  const renderMarkOptions=()=>{
   const q=search?.value||"",matched=searchMarks(q,editorMarks),valid=matched.some(m=>m.id===chosenMark&&markAvailable(m,editingId));
   if(!valid)chosenMark="";
   selection.innerHTML=markOptions(chosenMark,q,unresolvedExisting&&!chosenMark,editorMarks,editingId);
   selection.value=chosenMark;
   count.textContent=q?`Найдено: ${matched.length} · Доступно: ${matched.filter(m=>markAvailable(m,editingId)).length}`:`Марок: ${editorMarks.length} · Доступно: ${editorMarks.filter(m=>markAvailable(m,editingId)).length}`;
   selection._irSelectUI?.refresh?.();refreshEditorProgress()
  };
  selection.onchange=()=>{
   const value=String(selection.value||"");
   if(value&&!editorMarks.some(m=>m.id===value&&markAvailable(m,editingId))){selection.value="";chosenMark="";renderMarkOptions();return}
   chosenMark=value;
   if(value&&!editingId&&!copyingPosition){const m=editorMarks.find(x=>x.id===value),same=allRecords().find(x=>String(x.mark_id||"")===value);f.elements.profile_name.value=same?.profile_name||"";fitShape(same||{},m,same?geometry(same):m?guessGeometry(m):"column");updateGeometry(true)}
   refreshEditorProgress()
  };
  if(search){search.value="";search.oninput=renderMarkOptions}
  f.elements.status.value=c?.status||"planned";
  function refreshEditorProgress(){
   const m=editorMarks.find(x=>x.id===String(selection.value||"")),progress=markProgress(m),info=document.getElementById("schemeEditorMountInfo");
   const q=markPlacement(m),remaining=m?markAvailable(m,editingId):false;
   availability.classList.toggle("exhausted",!remaining);
   selection.classList.toggle("exhausted",!remaining);
   const field=selection.closest(".scheme-mark-field");field?.classList.toggle("exhausted",!remaining);
   availability.textContent=m?`По ведомости: ${q.total} шт. · На схеме: ${q.placed} шт. · Осталось разместить: ${q.left} шт.${remaining?"":" · НЕТ ОСТАТКА"}`:"Выберите марку, доступную для размещения. Красные марки уже полностью размещены.";

   f.elements.status.disabled=!!progress&&progress.total>0;
   if(progress?.total>0){
    f.elements.status.value=progress.state;
    if(info)info.innerHTML=`<b>Статус определяется по ведомости марок</b><span>Всего: ${fmt(progress.total)} шт. · Смонтировано: ${fmt(progress.mounted)} шт. · Осталось: ${fmt(progress.left)} шт.</span>${progress.state==="partial"?"<small>Частичный монтаж: конкретные экземпляры пока не сопоставлены с отчётами.</small>":""}`
   }else{
    f.elements.status.value=c?.status||"planned";
    if(info)info.innerHTML='<span>У этой марки нет количества в ведомости. Доступен ручной статус.</span>'
   }
  }
  refreshEditorProgress();
  const sameMark=allRecords().find(x=>String(x.mark_id||"")===chosenMark&&(!c||x.id!==c.id)),shapeSource=c||sameMark||{},chosen=editorMarks.find(x=>x.id===chosenMark);
  f.elements.profile_name.value=shapeSource.profile_name||"";
  f.elements.axis_x.value=c?.axisX||editorGrid.axesX[0]||"";f.elements.axis_y.value=c?.axisY||editorGrid.axesY[0]||"";
  f.elements.offset_x_mm.value=c?.dx??0;f.elements.offset_y_mm.value=c?.dy??0;
  f.elements.z0_mm.value=c?.z0??c?.z0_mm??0;f.elements.z1_mm.value=c?.z2??c?.z1_mm??8400;f.elements.rotation_deg.value=c?.rotation_deg??0;
  fitShape(shapeSource,chosen,c?.geometryType||c?.geometry_type||(sameMark?geometry(sameMark):chosen?guessGeometry(chosen):"column"));
  const assignAxes=(reset=false)=>{
   editorGrid=gridForEditor(gridChoice);
   const prevX=reset?editorGrid.axesX[0]:f.elements.axis_x.value,
    prevY=reset?editorGrid.axesY[0]:f.elements.axis_y.value;
   f.elements.axis_x.innerHTML=axisOptions(editorGrid.axesX,prevX);
   f.elements.axis_y.innerHTML=axisOptions(editorGrid.axesY,prevY);
   f.elements.end_axis_x.innerHTML=axisOptions(editorGrid.axesX,editorGrid.axesX[1]||editorGrid.axesX[0]);
   f.elements.end_axis_y.innerHTML=axisOptions(editorGrid.axesY,editorGrid.axesY[0]);
   f.elements.mid_axis_x.innerHTML=axisOptions(editorGrid.axesX,editorGrid.axesX[1]||editorGrid.axesX[0]);
   f.elements.mid_axis_y.innerHTML=axisOptions(editorGrid.axesY,editorGrid.axesY[0]);
   if(!reset&&c){
    // Prefer the saved axes and offsets. Nearest-axis matching is only for legacy records.
    const firstX=editorGrid.axesX.includes(String(c.axis_x||""))?String(c.axis_x):editorGrid.axesX.includes(String(c.axisX||""))?String(c.axisX):closestAxis(c.x,editorGrid.axesX,editorGrid.xPos);
    const firstY=editorGrid.axesY.includes(String(c.axis_y||""))?String(c.axis_y):editorGrid.axesY.includes(String(c.axisY||""))?String(c.axisY):closestAxis(c.y,editorGrid.axesY,editorGrid.yPos);
    f.elements.axis_x.value=firstX;f.elements.axis_y.value=firstY;
    const eX=editorGrid.axesX.includes(String(c.end_axis_x||""))?String(c.end_axis_x):closestAxis(c.x2,editorGrid.axesX,editorGrid.xPos);
    const eY=editorGrid.axesY.includes(String(c.end_axis_y||""))?String(c.end_axis_y):closestAxis(c.y2,editorGrid.axesY,editorGrid.yPos);
    f.elements.end_axis_x.value=eX;f.elements.end_axis_y.value=eY;
    f.elements.offset_x_mm.value=c.offset_x_mm!==undefined?c.offset_x_mm:c.x-num(editorGrid.xPos.get(firstX));
    f.elements.offset_y_mm.value=c.offset_y_mm!==undefined?c.offset_y_mm:c.y-num(editorGrid.yPos.get(firstY));
    f.elements.end_offset_x_mm.value=c.end_offset_x_mm!==undefined?c.end_offset_x_mm:c.x2-num(editorGrid.xPos.get(eX));
    f.elements.end_offset_y_mm.value=c.end_offset_y_mm!==undefined?c.end_offset_y_mm:c.y2-num(editorGrid.yPos.get(eY));
    const mxAxis=closestAxis(c.mx,editorGrid.axesX,editorGrid.xPos),myAxis=closestAxis(c.my,editorGrid.axesY,editorGrid.yPos);
    f.elements.mid_axis_x.value=editorGrid.axesX.includes(String(c.mid_axis_x))?String(c.mid_axis_x):mxAxis;
    f.elements.mid_axis_y.value=editorGrid.axesY.includes(String(c.mid_axis_y))?String(c.mid_axis_y):myAxis;
    f.elements.mid_offset_x_mm.value=c.mx-num(editorGrid.xPos.get(f.elements.mid_axis_x.value));
    f.elements.mid_offset_y_mm.value=c.my-num(editorGrid.yPos.get(f.elements.mid_axis_y.value));
    f.elements.mid_z_mm.value=c.mz;
   }else{
    f.elements.offset_x_mm.value=0;f.elements.offset_y_mm.value=0;
    f.elements.end_offset_x_mm.value=0;f.elements.end_offset_y_mm.value=0;
    f.elements.mid_offset_x_mm.value=0;f.elements.mid_offset_y_mm.value=0
   }
   const heads=f.querySelectorAll(".scheme-form-axis>b");
   if(heads[0])heads[0].textContent="Направление "+editorGrid.axesX[0]+"–"+editorGrid.axesX.at(-1);
   if(heads[1])heads[1].textContent="Направление "+editorGrid.axesY[0]+"–"+editorGrid.axesY.at(-1);
   f.elements.axis_x._irSelectUI?.refresh?.();f.elements.axis_y._irSelectUI?.refresh?.();
   f.elements.end_axis_x._irSelectUI?.refresh?.();f.elements.end_axis_y._irSelectUI?.refresh?.();
   f.elements.mid_axis_x._irSelectUI?.refresh?.();f.elements.mid_axis_y._irSelectUI?.refresh?.()
  };
  assignAxes(false);
  f.elements.scheme_target.onchange=()=>{
   gridChoice=f.elements.scheme_target.value;
   editorGrid=gridForEditor(gridChoice);editorMarks=marksForGrid(gridChoice).filter(compatibleMark);
   chosenMark=editorMarks.some(m=>m.id===chosenMark&&markAvailable(m,editingId))?chosenMark:editorMarks.find(m=>markAvailable(m,editingId))?.id||"";
   assignAxes(true);renderMarkOptions();refreshPreview()
  };
  renderMarkOptions();
  function updateGeometry(defaultHeights=false){
   const kind=f.elements.geometry_type.value,member=!pointGeometry(kind),end=document.getElementById("schemeMemberEnd");
   if(end)end.hidden=!member;
   const middle=document.getElementById("schemeMemberMiddle");if(middle)middle.hidden=kind!=="bent";
   const manual=f.elements.ridge_mode.value==="manual",
    midCoords=document.getElementById("schemeMiddleCoordinates"),
    note=document.getElementById("schemeRidgeNote");
   if(midCoords)midCoords.hidden=!manual;
   if(note)note.hidden=manual;
   if(defaultHeights&&member){if(kind==="brace"){f.elements.z0_mm.value=0;f.elements.z1_mm.value=8400}else{f.elements.z0_mm.value=8400;f.elements.z1_mm.value=8400}}
   if(defaultHeights&&!member){f.elements.z0_mm.value=0;f.elements.z1_mm.value=8400}
   if(defaultHeights&&kind==="bent"){f.elements.z0_mm.value=9400;f.elements.z1_mm.value=9400;f.elements.mid_z_mm.value=10000}
   refreshPreview()
  }
  const refreshPreview=()=>{
   const ax=f.elements.axis_x.value,ay=f.elements.axis_y.value,x=num(editorGrid.xPos.get(ax))+num(f.elements.offset_x_mm.value),y=num(editorGrid.yPos.get(ay))+num(f.elements.offset_y_mm.value),member=!pointGeometry(f.elements.geometry_type.value),endX=num(editorGrid.xPos.get(f.elements.end_axis_x.value))+num(f.elements.end_offset_x_mm.value),endY=num(editorGrid.yPos.get(f.elements.end_axis_y.value))+num(f.elements.end_offset_y_mm.value),
   bent=f.elements.geometry_type.value==="bent",centered=f.elements.ridge_mode.value!=="manual",
   mx=centered?(x+endX)/2:num(editorGrid.xPos.get(f.elements.mid_axis_x.value))+num(f.elements.mid_offset_x_mm.value),
   my=centered?(y+endY)/2:num(editorGrid.yPos.get(f.elements.mid_axis_y.value))+num(f.elements.mid_offset_y_mm.value),
   length=bent?Math.hypot(mx-x,my-y,num(f.elements.mid_z_mm.value)-num(f.elements.z0_mm.value))+Math.hypot(endX-mx,endY-my,num(f.elements.z1_mm.value)-num(f.elements.mid_z_mm.value)):0;
   {const z0=num(f.elements.z0_mm.value),z1=num(f.elements.z1_mm.value),kind=f.elements.geometry_type.value,col=kind==="column",AXN=window.irSchemeElementCard?.axName||String,
     sg=v=>v?(v>0?" + ":" − ")+fmt(Math.abs(v))+" мм":"",dx=endX-x,dy=endY-y,L=col?z1-z0:bent?length:Math.hypot(dx,dy,z1-z0),
     dirW=col?"вертикально":!member?"точкой":Math.abs(dy)<1&&Math.abs(z1-z0)<1?"вдоль осей "+AXN(editorGrid.axesX[0])+"–"+AXN(editorGrid.axesX.at(-1)):Math.abs(dx)<1&&Math.abs(z1-z0)<1?"вдоль осей "+AXN(editorGrid.axesY[0])+"–"+AXN(editorGrid.axesY.at(-1)):Math.hypot(dx,dy)<1?"вертикально":"наклонно";
    const from="ось "+AXN(ax)+sg(num(f.elements.offset_x_mm.value))+" / ось "+AXN(ay)+sg(num(f.elements.offset_y_mm.value)),to="ось "+AXN(f.elements.end_axis_x.value)+sg(num(f.elements.end_offset_x_mm.value))+" / ось "+AXN(f.elements.end_axis_y.value)+sg(num(f.elements.end_offset_y_mm.value));
    const w=document.getElementById("schemeSimpleWhere");if(w)w.innerHTML=`<div>Направление: <b>${esc(dirW)}</b></div><div>${col||!member?"Стоит":"Начало"}: <b>${esc(from)}</b>${member&&!col?`</div><div>Конец: <b>${esc(to)}</b>`:""}</div><div>Длина <b>${fmt(Math.round(L))} мм</b> · низ <b>${fmt(z0)}</b> · верх <b>${fmt(z1)}</b> мм</div>`;
    if(document.activeElement!==f.elements.len_mm)f.elements.len_mm.value=String(Math.round(L));f.elements.len_mm.disabled=!member&&!col||bent;
    const pts=col||!member?[{x,y,z:z0},{x,y,z:col?z1:z0+1}]:bent?[{x,y,z:z0},{x:mx,y:my,z:num(f.elements.mid_z_mm.value)},{x:endX,y:endY,z:z1}]:[{x,y,z:z0},{x:endX,y:endY,z:z1}];
    try{window.irThreeSchemeView?.formPreview?.(pts)}catch{}}
   document.getElementById("schemeCoordPreview").innerHTML=`<span>Точные координаты</span><b>Начало X = ${fmt(x)} мм · Y = ${fmt(y)} мм</b><small>${member?`${bent?"Конёк X = "+fmt(mx)+" мм · Y = "+fmt(my)+" мм · Z = "+fmt(f.elements.mid_z_mm.value)+" мм · ":""}Конец X = ${fmt(endX)} мм · Y = ${fmt(endY)} мм${bent?" · Длина "+fmt(length)+" мм":""}`:f.elements.geometry_type.value==="column"?"Колонна расположена вертикально":"Центр листа, размер — по радиусу элемента"}</small>`;
  };
  // Existing asymmetric beams must stay asymmetric unless explicitly changed.
  // Legacy records without a ridge_mode are classified using their saved X/Y.
  const existingCentered=c?.geometryType==="bent"&&
   Math.hypot(num(c.mx)-(num(c.x)+num(c.x2))/2,num(c.my)-(num(c.y)+num(c.y2))/2)<1.1;
  f.elements.ridge_mode.value=c?.ridge_mode==="manual"?"manual":
   c?.ridge_mode==="center"||!c||existingCentered?"center":"manual";
  f.elements.ridge_mode.onchange=()=>updateGeometry(false);
  f.elements.geometry_type.onchange=()=>updateGeometry(false);updateGeometry(!c&&f.elements.geometry_type.value!=="column");
  if(placement){
   const start=placement.start,end=placement.end||start;
   f.elements.mark_id.value=placement.markId;chosenMark=placement.markId;
   {const same=allRecords().find(x=>String(x.mark_id||"")===String(placement.markId));fitShape(same||{},editorMarks.find(x=>x.id===String(placement.markId)),placement.geometry)}
   // (the axis clicked, by one key — «08» shown, «О8» in the grid: a name not among the options left the select on its
   // first axis, the trim clicked at 08/Л was saved at 01/Л behind the building — the engineer, 20.11.2026)
   const axKey=v=>String(v??"").trim().toUpperCase().replace(/[ОO]/g,"0").replace(/^0+(?=\d)/,"").replace(/\s+/g,"");
   const pickAx=(list,v)=>list.includes(String(v))?String(v):(list.find(a=>axKey(a)===axKey(v))??String(v??""));
   f.elements.axis_x.value=pickAx(editorGrid.axesX,start.ax);f.elements.axis_y.value=pickAx(editorGrid.axesY,start.ay);
   f.elements.offset_x_mm.value=start.dx??0;f.elements.offset_y_mm.value=start.dy??0;
   f.elements.end_axis_x.value=pickAx(editorGrid.axesX,end.ax);f.elements.end_axis_y.value=pickAx(editorGrid.axesY,end.ay);
   f.elements.end_offset_x_mm.value=end.dx??0;f.elements.end_offset_y_mm.value=end.dy??0;
   f.elements.z0_mm.value=placement.geometry==="column"?0:(start.z??placement.height);
   f.elements.z1_mm.value=placement.geometry==="column"?placement.height:(end.z??placement.height);
   if(placement.middle){const mid=placement.middle;f.elements.mid_axis_x.value=pickAx(editorGrid.axesX,mid.ax);f.elements.mid_axis_y.value=pickAx(editorGrid.axesY,mid.ay);f.elements.mid_offset_x_mm.value=mid.dx??0;f.elements.mid_offset_y_mm.value=mid.dy??0;f.elements.mid_z_mm.value=mid.z??10000}
   f.elements.ridge_mode.value=placement.ridgeMode==="manual"?"manual":"center";
   updateGeometry(false);renderMarkOptions();
  }
  ["axis_x","axis_y","offset_x_mm","offset_y_mm","end_axis_x","end_axis_y","end_offset_x_mm","end_offset_y_mm","mid_axis_x","mid_axis_y","mid_offset_x_mm","mid_offset_y_mm","mid_z_mm","z0_mm","z1_mm"].forEach(n=>f.elements[n].oninput=refreshPreview);
  ["axis_x","axis_y","end_axis_x","end_axis_y","mid_axis_x","mid_axis_y","geometry_type"].forEach(n=>f.elements[n].addEventListener("change",refreshPreview));
  // (the length typed — the end moves along the member, the start stays; a column — its top)
  f.elements.len_mm.oninput=()=>{const L=num(f.elements.len_mm.value);if(!(L>0))return;const kind=f.elements.geometry_type.value;
   if(kind==="column"){f.elements.z1_mm.value=String(Math.round(num(f.elements.z0_mm.value)+L));refreshPreview();return}if(pointGeometry(kind)||kind==="bent")return;
   const x=num(editorGrid.xPos.get(f.elements.axis_x.value))+num(f.elements.offset_x_mm.value),y=num(editorGrid.yPos.get(f.elements.axis_y.value))+num(f.elements.offset_y_mm.value),z0=num(f.elements.z0_mm.value),
    ex=num(editorGrid.xPos.get(f.elements.end_axis_x.value))+num(f.elements.end_offset_x_mm.value),ey=num(editorGrid.yPos.get(f.elements.end_axis_y.value))+num(f.elements.end_offset_y_mm.value),z1=num(f.elements.z1_mm.value),L0=Math.hypot(ex-x,ey-y,z1-z0);if(L0<1)return;
   const k=L/L0;f.elements.end_offset_x_mm.value=String(Math.round(x+(ex-x)*k-num(editorGrid.xPos.get(f.elements.end_axis_x.value))));f.elements.end_offset_y_mm.value=String(Math.round(y+(ey-y)*k-num(editorGrid.yPos.get(f.elements.end_axis_y.value))));f.elements.z1_mm.value=String(Math.round(z0+(z1-z0)*k));refreshPreview()};
  d.addEventListener("close",()=>{try{window.irThreeSchemeView?.formPreview?.(null)}catch{}},{once:true});
  const ex=document.getElementById("schemeExact");if(ex)ex.open=!c&&!placement;
  refreshPreview();d.showModal()
 }
 function bindEditor(){
  if(!canEdit())return;const d=document.getElementById("schemeEditor"),f=document.getElementById("schemeForm"),err=document.getElementById("schemeFormError");
   document.getElementById("schemeEditorX").onclick=()=>d.close();document.getElementById("schemeEditorCancel").onclick=()=>d.close();
  f.onsubmit=async e=>{
   e.preventDefault();err.hidden=true;
   const fd=new FormData(f),id=String(fd.get("id")||"");
   const choice=String(fd.get("scheme_target")||"all"),allowed=schemeGroups().some(g=>g.key===choice);
   if(!allowed){err.textContent="Выбранная сетка больше не существует.";err.hidden=false;return}
   const targetGrid=gridForEditor(choice),pool=marksForGrid(choice);
   if(!pool.length){err.textContent="Для выбранной сетки нет подходящих марок.";err.hidden=false;return}
   const m=pool.find(x=>x.id===String(fd.get("mark_id")||""));
   if(!m){err.textContent="Выберите доступную марку из ведомости.";err.hidden=false;return}
   // (one record read, not the whole scheme: the list of 8 thousand elements with their nodes was read from the base
   // twice at every saving, the window stood still meanwhile — the engineer, 14.11.2026 «почему долго сохраняется»)
   try{
    if(id&&typeof schemeApi.get==="function"){const fresh=await schemeApi.get(id);if(fresh?.id!=null)rememberSavedSchemeRecord(fresh);else rows=await schemeApi.list()}
    else if(!Array.isArray(rows)||!rows.length)rows=await schemeApi.list()
   }catch(error){err.textContent="Не удалось проверить остатки по схеме: "+(typeof irErrText==="function"?irErrText(error):String(error?.message||error));err.hidden=false;return}
   if(!id&&isTrimMark(m)){
    const tpl=trimTemplateOf(m.id)||allRecords().find(r=>trimLay(r));
    if(tpl){const ax=String(fd.get("axis_x")||""),ay=String(fd.get("axis_y")||""),ex=String(fd.get("end_axis_x")||""),ey=String(fd.get("end_axis_y")||"");
     try{await createTrimPiece({template:tpl.id,markId:m.id,start:{ax,ay,dx:num(fd.get("offset_x_mm")),dy:num(fd.get("offset_y_mm")),z:String(fd.get("z0_mm")??"")},
      end:{ax:ex,ay:ey,dx:num(fd.get("end_offset_x_mm")),dy:num(fd.get("end_offset_y_mm")),z:String(fd.get("z1_mm")??"")}})}
     catch(error){err.textContent=(typeof irErrText==="function"?irErrText(error):String(error?.message||error));err.hidden=false;return}
     d.close();refreshAfterMemberChange();return}}
   if(!markAvailable(m,id)&&!isPanelMark(m)){const quota=markPlacement(m);err.textContent="Марка "+(m.mark||m.title)+" полностью размещена: "+quota.placed+" из "+quota.total+" шт. Добавление невозможно.";err.hidden=false;return}
   const axisX=String(fd.get("axis_x")||targetGrid.axesX[0]),axisY=String(fd.get("axis_y")||targetGrid.axesY[0]),dx=num(fd.get("offset_x_mm")),dy=num(fd.get("offset_y_mm")),x=num(targetGrid.xPos.get(axisX))+dx,y=num(targetGrid.yPos.get(axisY))+dy;
   const kind=String(fd.get("geometry_type")||"column"),point=pointGeometry(kind),z0=num(fd.get("z0_mm")),z1=num(fd.get("z1_mm"));
   if(!id&&f.dataset.copyPosition==="1"&&guessGeometry(m)!==(kind==="bent"?"beam":kind)){
    err.textContent="Для копируемой позиции выберите марку соответствующего типа конструкции.";err.hidden=false;return
   }
   const endX=String(fd.get("end_axis_x")||targetGrid.axesX[0]),endY=String(fd.get("end_axis_y")||targetGrid.axesY[0]),endDx=num(fd.get("end_offset_x_mm")),endDy=num(fd.get("end_offset_y_mm")),x2=num(targetGrid.xPos.get(endX))+endDx,y2=num(targetGrid.yPos.get(endY))+endDy;
   const ridgeMode=fd.get("ridge_mode")==="manual"?"manual":"center",
    manualMidX=String(fd.get("mid_axis_x")||targetGrid.axesX[0]),
    manualMidY=String(fd.get("mid_axis_y")||targetGrid.axesY[0]),
    manualDx=num(fd.get("mid_offset_x_mm")),manualDy=num(fd.get("mid_offset_y_mm")),
    mx=ridgeMode==="center"?Math.round((x+x2)/2):num(targetGrid.xPos.get(manualMidX))+manualDx,
    my=ridgeMode==="center"?Math.round((y+y2)/2):num(targetGrid.yPos.get(manualMidY))+manualDy,
    midX=ridgeMode==="center"?closestAxis(mx,targetGrid.axesX,targetGrid.xPos):manualMidX,
    midY=ridgeMode==="center"?closestAxis(my,targetGrid.axesY,targetGrid.yPos):manualMidY,
    mdx=mx-num(targetGrid.xPos.get(midX)),mdy=my-num(targetGrid.yPos.get(midY)),
    mz=num(fd.get("mid_z_mm"));
   if(!targetGrid.axesX.includes(axisX)||!targetGrid.axesY.includes(axisY)||!point&&(!targetGrid.axesX.includes(endX)||!targetGrid.axesY.includes(endY))){err.textContent="Выберите существующие оси выбранной сетки.";err.hidden=false;return}
   if(kind==="bent"){
    if(guessGeometry(m)!=="beam"||!targetGrid.axesX.includes(midX)||!targetGrid.axesY.includes(midY)){err.textContent="Ломаная балка подходит только для балок, ригелей и прогонов. Проверьте оси конька.";err.hidden=false;return}
    if(!String(fd.get("mid_z_mm")||"").trim()||Math.hypot(mx-x,my-y,mz-z0)<1||Math.hypot(x2-mx,y2-my,z1-mz)<1){err.textContent="Нужны три различные точки и отметка Z конька.";err.hidden=false;return}
   }
   if(kind==="column"&&z1<=z0){err.textContent="У колонны верх должен быть выше низа.";err.hidden=false;return}
   if(!point&&Math.hypot(x2-x,y2-y,z1-z0)<1){err.textContent="Конечная точка должна отличаться от начальной.";err.hidden=false;return}
   if(!id&&f.dataset.copyPosition==="1"){
    const overlap=allRecords().some(row=>{
     const q=coord(row);if(q.geometryType!==kind)return false;
     const same=(a,b)=>Math.abs(a-b)<5;
     return same(q.x,x)&&same(q.y,y)&&same(q.z0,z0)&&
      (point||same(q.x2,x2)&&same(q.y2,y2))&&same(q.z2,z1)&&
      (kind!=="bent"||same(q.mx,mx)&&same(q.my,my)&&same(q.mz,mz))
    });
    if(overlap){err.textContent="Позиция полностью совпадает с размещённой конструкцией. Измените оси, смещение или отметки Z перед сохранением копии.";err.hidden=false;return}
   }
   const storedRow=id?records().find(x=>String(x.id)===id):null,status=String(fd.get("status")||storedRow?.status||"planned"),section_type=String(fd.get("section_type")||"ibeam"),profile_name=String(fd.get("profile_name")||"").trim(),rot=num(fd.get("rotation_deg"));
   const existing=id?records().find(r=>r.id===id):null,used=new Set(allRecords().map(r=>String(r.position||r.title||"")));
   let internalPosition=String(existing?.position||existing?.title||"");
   if(!internalPosition){let n=1;do{internalPosition="COL-"+String(n++).padStart(4,"0")}while(used.has(internalPosition))}
   const g=markGroup(m),oldRow=id?arr(rows).find(r=>String(r.id)===id):null,previous=oldRow?.data||{},view=targetGrid.view;
   const payload={record_type:"scheme_column",title:internalPosition,data:{...previous,entity_type:"column",position:internalPosition,mark_id:m.id,mark:m.mark||m.title||"",mark_name:m.name||"",work_type_id:m.work_type_id||"",axis_x:axisX,axis_y:axisY,offset_x_mm:dx,offset_y_mm:dy,absolute_x_mm:x,absolute_y_mm:y,geometry_type:kind,absolute_x2_mm:point?undefined:x2,absolute_y2_mm:point?undefined:y2,
   absolute_mid_x_mm:kind==="bent"?mx:undefined,absolute_mid_y_mm:kind==="bent"?my:undefined,mid_z_mm:kind==="bent"?mz:undefined,
   mid_axis_x:kind==="bent"?midX:undefined,mid_axis_y:kind==="bent"?midY:undefined,
   mid_offset_x_mm:kind==="bent"?mdx:undefined,mid_offset_y_mm:kind==="bent"?mdy:undefined,
   ridge_mode:kind==="bent"?ridgeMode:undefined,
   mid_anchor_member_id:kind==="bent"&&ridgeMode==="manual"?previous.mid_anchor_member_id:undefined,end_axis_x:point?undefined:endX,end_axis_y:point?undefined:endY,end_offset_x_mm:point?undefined:endDx,end_offset_y_mm:point?undefined:endDy,end_z_mm:point?undefined:z1,z0_mm:z0,z1_mm:z1,rotation_deg:rot,status,section_type,profile_name,scheme_group:g.key,scheme_group_label:g.label,scheme_view_id:view?.id||"all",engineer_edited:id?{at:new Date().toISOString()}:previous.engineer_edited}};
   try{
    const saved=id?await schemeApi.update(id,payload):await schemeApi.create(payload);
    const merged=rememberSavedSchemeRecord(saved);
    // Edited elevations must be read back from the authoritative saved record
    // before refreshing the in-place 3D renderer. Otherwise an older local
    // snapshot can remain on screen until the entire page is reloaded.
    // (an edited element is read back alone — the authoritative record, not the whole list)
    let reread=false;
    if(id&&typeof schemeApi.get==="function"){try{const back=await schemeApi.get(id);reread=back?.id!=null&&back.data!=null&&rememberSavedSchemeRecord(back)}catch{reread=false}}
    if(id&&!reread||!merged){
     try{
      const latest=await schemeApi.list();
      if(Array.isArray(latest))rows=latest;
      else if(!merged)throw Error("Список элементов не получен после сохранения.");
     }catch(refreshError){
      if(!merged)throw refreshError;
      console.warn("Монтажная схема: чтение сохранённых координат недоступно, используем подтверждённую запись.",refreshError);
     }
    }
    selectedId=String(saved?.id||id||"");d.close();
    journalAuto(saved?.id||id,id?"edited":"placed").then(r=>{if(r?.entry&&String(selectedId)===String(saved?.id||id))renderDetails()});
    refreshAfterMemberChange()
   }catch(error){err.textContent="Не удалось сохранить элемент: "+(typeof irErrText==="function"?irErrText(error):String(error?.message||error));err.hidden=false}
  }
 }

 function importDialogHtml(){
  return `<dialog id="schemeImportDialog" class="scheme-view-dialog scheme-import-dialog">
    <div class="scheme-editor-head"><div><h2>Импорт размещения из КМД (JSON)</h2><p>Проверка марок по ведомости текущего вида работ, без изменения существующих элементов.</p></div><button type="button" id="schemeImportClose">×</button></div>
    <label class="scheme-view-name">Файл примера JSON<input id="schemeImportFile" type="file" accept=".json,application/json"></label>
    <div class="scheme-import-result" id="schemeImportResult">Выберите файл размещения. Он будет сначала проверен без записи в базу данных.</div>
    <label class="scheme-import-consent"><input id="schemeImportConsent" type="checkbox"><span>Я понимаю, что черновые координаты и высоты требуют проверки по чертежам. Импортируемые элементы будут помечены «Не смонтирована».</span></label>
    <div class="scheme-form-error" id="schemeImportError" hidden></div>
    <div class="actions"><button type="button" id="schemeImportCancel">Отмена</button><button type="button" class="primary" id="schemeImportApply" disabled>Добавить проверенные совпадения марок</button></div>
   </dialog>`
 }
 function bindImportDialog(){
  if(!canEdit()||!activeWorkId)return;
  const dialog=document.getElementById("schemeImportDialog"),fileInput=document.getElementById("schemeImportFile"),message=document.getElementById("schemeImportResult"),consent=document.getElementById("schemeImportConsent"),apply=document.getElementById("schemeImportApply"),error=document.getElementById("schemeImportError");
  if(!dialog||!fileInput||!message||!consent||!apply||!error)return;
  let batch=[];
  const reportError=text=>{error.textContent=text;error.hidden=!text};
  const updateApply=()=>{apply.disabled=!batch.length||!consent.checked};
  const normalizedMark=v=>norm(v).replace(/\s+/g,"").replace(/^k(?=\d)/,"к").replace(/^b(?=\d)/,"в").replace(/^f(?=\d)/,"ф");
  const open=()=>{batch=[];fileInput.value="";consent.checked=false;message.textContent="Сначала выберите файл: данные не будут записаны до вашего подтверждения.";reportError("");updateApply();dialog.showModal()};
  document.getElementById("schemeImportOpen")?.addEventListener("click",open);
  document.getElementById("schemeImportCancel").onclick=()=>dialog.close();
  document.getElementById("schemeImportClose").onclick=()=>dialog.close();
  consent.onchange=updateApply;
  fileInput.onchange=async()=>{
   batch=[];consent.checked=false;updateApply();reportError("");
   const file=fileInput.files?.[0];if(!file)return;
   if(file.size>5*1024*1024){reportError("Слишком большой JSON-файл (максимум 5 МБ).");return}
   try{
    const info=JSON.parse(await file.text());
    if(info?.schema!=="ir-project-scheme-placements-v1"||!Array.isArray(info.placements)||info.placements.length>3000||!info.placements.length)throw Error("Неверный формат или отсутствуют элементы.");
    const scoped=workMarks(),candidates=new Map();
    for(const m of scoped){const k=normalizedMark(m.mark||m.title);if(k){if(!candidates.has(k))candidates.set(k,[]);candidates.get(k).push(m)}}
    const keys=new Set(),existing=workRecords(),unmatched=[],ambiguous=[],invalid=[],duplicates=[];
    for(const p of info.placements){
     const key=String(p?.source_key||"").trim(),mark=String(p?.mark||"").trim(),matches=candidates.get(normalizedMark(mark))||[],kind=String(p?.geometry_type||"column"),x=Number(p?.x_mm),y=Number(p?.y_mm),z0=Number(p?.z0_mm),z1=Number(p?.z1_mm),x2=Number(p?.x2_mm),y2=Number(p?.y2_mm);
     if(!key||keys.has(key)||!mark||!Number.isFinite(x)||!Number.isFinite(y)||!Number.isFinite(z0)||!Number.isFinite(z1)||x<0||x>spanX||y<0||y>spanY||Math.abs(z0)>100000||Math.abs(z1)>100000||!["column","beam","brace","truss"].includes(kind)||kind==="column"&&z1<=z0||kind!=="column"&&(!Number.isFinite(x2)||!Number.isFinite(y2)||Math.hypot(x2-x,y2-y,z1-z0)<1)){invalid.push(mark||key||"неизвестный");continue}
     keys.add(key);
     if(!matches.length){unmatched.push(mark);continue}
     if(matches.length>1){ambiguous.push(mark);continue}
     const m=matches[0];
     if(existing.some(r=>String(r.source_import_key||"")===key||String(r.mark_id||"")===String(m.id)&&Math.abs(worldPosition(r).x-x)<250&&Math.abs(worldPosition(r).y-y)<250&&Math.abs(num(r.z0_mm)-z0)<250)){duplicates.push(mark);continue}
     batch.push({m,p,key,kind,x,y,z0,z1,x2,y2})
    }
    const gridNote=(JSON.stringify(info.axes_x||[])!==JSON.stringify(axesX)||JSON.stringify(info.axes_y||[])!==JSON.stringify(axesY))?" Названия осей отличаются от активной сетки — применены абсолютные координаты в миллиметрах.":"";
    message.innerHTML=`<b>${esc(info.project||file.name)}</b><div>В файле: ${info.placements.length}; можно добавить: <strong>${batch.length}</strong>; уже размещены: ${duplicates.length}; не найдены в ведомости: ${unmatched.length}; неоднозначные марки: ${ambiguous.length}; ошибки: ${invalid.length}.</div><small>${esc(gridNote)}${unmatched.length?" Не найдены: "+esc([...new Set(unmatched)].slice(0,16).join(", ")):""}${ambiguous.length?" Неоднозначные: "+esc([...new Set(ambiguous)].slice(0,12).join(", ")):""}</small><p><b>Внимание:</b> координаты и отметки в демо-файле предварительные. Никакие существующие записи не изменяются.</p>`;
    updateApply()
   }catch(e){reportError("Не удалось прочитать пример: "+(typeof irErrText==="function"?irErrText(e):String(e?.message||e)))}
  };
  apply.onclick=async()=>{
   if(!canEdit()||!batch.length||!consent.checked)return;
   apply.disabled=true;fileInput.disabled=true;reportError("");
   let created=0,failed=0;
   for(const item of batch){
    const {m,p,key,kind,x,y,z0,z1,x2,y2}=item;
    const ax=closestAxis(x,axesX,axisXPos),ay=closestAxis(y,axesY,axisYPos),g=markGroup(m);
    const position="COL-DEMO-"+key.replace(/[^a-z0-9_-]/gi,"").slice(0,48);
    const payload={record_type:"scheme_column",title:position,data:{entity_type:"column",position,mark_id:m.id,mark:m.mark||m.title||"",mark_name:m.name||"",work_type_id:activeWorkId,axis_x:ax,axis_y:ay,offset_x_mm:x-num(axisXPos.get(ax)),offset_y_mm:y-num(axisYPos.get(ay)),absolute_x_mm:x,absolute_y_mm:y,geometry_type:kind,absolute_x2_mm:kind==="column"?undefined:x2,absolute_y2_mm:kind==="column"?undefined:y2,end_z_mm:kind==="column"?undefined:z1,z0_mm:z0,z1_mm:z1,status:"planned",section_type:"ibeam",profile_name:"",scheme_group:g.key,scheme_group_label:g.label,source_import_key:key,source_import_doc:String(p.source_sheet||"КМД"),import_requires_verification:true,import_approximate:p.approximate===true}};
    try{await schemeApi.create(payload);created++}catch(e){failed++;console.error("Ошибка импорта КМД",key,e)}
   }
   fileInput.disabled=false;
   try{rows=await schemeApi.list()}catch(e){reportError("Элементы добавлены, но перечитать базу не удалось: "+(typeof irErrText==="function"?irErrText(e):String(e?.message||e)));return}
   activeScheme="all";selectedId="";hiddenGroups.clear();hiddenSections.clear();confFilter="all";statusFilter="all";levelMin="";levelMax="";
   dialog.close();draw();
   alert(`Импорт чернового размещения завершён. Добавлено: ${created}. Ошибок: ${failed}. Проверьте координаты и высоты по КМД.`)
  };
 }
 function viewDialogHtml(){
  const types=availableGroups();
  return `<dialog id="schemeViewDialog" class="scheme-view-dialog"><form id="schemeViewForm" novalidate><input type="hidden" name="view_id">
  <div class="scheme-editor-head"><div><h2 id="schemeViewTitle">Добавить сетку</h2><p>Общая схема остаётся всегда. Выберите виды марок для дополнительной сетки.</p></div><button type="button" id="schemeViewClose">×</button></div>
  <label class="scheme-view-name">Название сетки<input type="text" name="view_name" maxlength="90" required placeholder="Например: Фахверк, стены А–Л"></label>
  <b class="scheme-view-types-title">Виды марок из ведомости</b>
  <div class="scheme-view-types">${types.map(t=>`<label><input type="checkbox" name="mark_group" value="${esc(t.key)}"><span><b>${esc(t.label)}</b><small>${t.count} марок</small></span></label>`).join("")||'<p>В ведомости нет подходящих марок.</p>'}</div>
  <p class="scheme-view-explain">Каждая сетка может иметь собственные оси и размеры. Все элементы дополнительно отображаются в Общей схеме.</p>
  <div id="schemeViewError" class="scheme-form-error" hidden></div>
  <div class="actions"><button type="button" id="schemeViewCancel">Отмена</button><button type="submit" class="primary">Сохранить сетку</button></div></form></dialog>`
 }
 function bindViewManager(){
  if(!canEdit())return;
  const dlg=document.getElementById("schemeViewDialog"),form=document.getElementById("schemeViewForm"),err=document.getElementById("schemeViewError");if(!dlg||!form)return;
  const open=(v=null)=>{form.reset();err.hidden=true;form.elements.view_id.value=v?.id||"";form.elements.view_name.value=v?.data?.name||v?.title||"";document.getElementById("schemeViewTitle").textContent=v?"Настроить сетку":"Добавить сетку";const keys=groupKeys(v);form.querySelectorAll('input[name="mark_group"]').forEach(el=>el.checked=keys.includes(el.value));dlg.showModal()};
  document.getElementById("schemeNewView")?.addEventListener("click",()=>open());
  document.getElementById("schemeEditView")?.addEventListener("click",()=>open(activeView()));
  document.getElementById("schemeViewCancel").onclick=()=>dlg.close();document.getElementById("schemeViewClose").onclick=()=>dlg.close();
  document.getElementById("schemeDeleteView")?.addEventListener("click",async()=>{const v=activeView();if(!v||!confirm(`Удалить сетку «${v.data?.name||v.title}»? Все элементы останутся на Общей схеме.`))return;try{await schemeApi.remove(v.id);rows=await schemeApi.list();activeScheme="all";selectedId="";refreshGridModel();draw()}catch(e){alert("Ошибка удаления сетки: "+(typeof irErrText==="function"?irErrText(e):String(e?.message||e)))}});
  form.onsubmit=async e=>{e.preventDefault();err.hidden=true;const id=String(form.elements.view_id.value||""),name=String(form.elements.view_name.value||"").trim(),groups=[...form.querySelectorAll('input[name="mark_group"]:checked')].map(el=>el.value);
   if(!name||!groups.length){err.textContent="Введите название сетки и выберите минимум один вид марок.";err.hidden=false;return}
   if(customViews().some(v=>String(v.id)!==id&&norm(v.data?.name||v.title)===norm(name))){err.textContent="Такая сетка уже существует.";err.hidden=false;return}
   const old=customViews().find(v=>String(v.id)===id),data={...old?.data,entity_type:"scheme_view",work_type_id:activeWorkId,name,mark_groups:groups,grid:old?.data?.grid||JSON.parse(JSON.stringify(baseGrid()))};
   try{const saved=id?await schemeApi.update(id,{record_type:"scheme_view",title:name,data}):await schemeApi.create({record_type:"scheme_view",title:name,data});rows=await schemeApi.list();const v=customViews().find(v=>String(v.id)===String(saved?.id||id))||customViews().find(v=>v.data?.name===name);
    activeScheme=v?"view:"+v.id:"all";selectedId="";refreshGridModel();dlg.close();draw()
   }catch(e){err.textContent="Ошибка сохранения сетки: "+(typeof irErrText==="function"?irErrText(e):String(e?.message||e));err.hidden=false}
  }
 }

 function onSchemePreviewKeydown(event){
  if(event.key==="Escape"&&previewFullscreen){event.preventDefault();leaveSchemeFullscreen()}
 }
 function onSchemePreviewNativeChange(){
  if(previewFullscreen&&previewNativeFullscreen&&!document.fullscreenElement)leaveSchemeFullscreen()
 }
 function onSchemePreviewRouteChange(){
  if(previewFullscreen)leaveSchemeFullscreen(false)
 }
 function leaveSchemeFullscreen(redraw=true){
  if(!previewFullscreen)return;
  const wasNative=previewNativeFullscreen;
  previewFullscreen=false;previewNativeFullscreen=false;
  document.body.style.overflow=previewOriginalOverflow;
  document.removeEventListener("keydown",onSchemePreviewKeydown);
  document.removeEventListener("fullscreenchange",onSchemePreviewNativeChange);
  window.removeEventListener("hashchange",onSchemePreviewRouteChange);
  if(wasNative&&document.fullscreenElement&&typeof document.exitFullscreen==="function")Promise.resolve(document.exitFullscreen()).catch(()=>{});
  if(redraw)draw()
 }
 function enterSchemeFullscreen(){
  if(previewFullscreen)return;
  previewOriginalOverflow=document.body.style.overflow;
  previewFullscreen=true;document.body.style.overflow="hidden";
  document.addEventListener("keydown",onSchemePreviewKeydown);
  document.addEventListener("fullscreenchange",onSchemePreviewNativeChange);
  window.addEventListener("hashchange",onSchemePreviewRouteChange);
  draw();
  if(!document.fullscreenElement&&typeof document.documentElement?.requestFullscreen==="function"){
   let fullscreenPromise;try{fullscreenPromise=document.documentElement.requestFullscreen()}catch(e){fullscreenPromise=Promise.reject(e)}
   Promise.resolve(fullscreenPromise).then(()=>{
    if(previewFullscreen)previewNativeFullscreen=true;
    else if(document.fullscreenElement&&typeof document.exitFullscreen==="function")return document.exitFullscreen()
   }).catch(()=>{})
  }
 }
 let schemeSnapshot=null;
 // Корзина схемы (src/trash.js, src/trash-page.js): сколько удалённого за 7 дней можно вернуть.
 let schemeTrashCount=0;
 const loadSnapshot=async()=>{try{schemeSnapshot=await irProject.ai?.invoke?.("ai-montage:scheme-snapshot",{objectId:oid})||null}catch(_error){schemeSnapshot=null}
  await loadTrashCount()};
 async function loadTrashCount(){try{const list=await irProject.ai.invoke("ai-settings:trash-list",{objectId:oid,section:"scheme"});schemeTrashCount=(Array.isArray(list)?list:[]).reduce((n,b)=>n+(Number(b.count)||0),0)}catch(_error){schemeTrashCount=0}}
 // После удаления: число на кнопке «Удалённые» — без перерисовки схемы.
 function bumpTrash(){loadTrashCount().then(()=>{const b=document.getElementById("schemeTrash");if(b)b.textContent="🗑 Удалённые"+(schemeTrashCount?" ("+schemeTrashCount+")":"")}).catch(()=>{})}
 async function openSchemeTrash(){
  if(!window.irTrash){alert("Корзина заработает после перезапуска программы: закройте IR Project и откройте снова.");return}
  window.irTrash.open({objectId:oid,section:"scheme",title:"Удалённое со схемы",onRestored:async()=>{rows=await realApi.list().catch(()=>rows);if(editStage)editStage=newStage();await loadSnapshot();refreshGridModel();draw()}})
 }
 async function clearScheme(){
  if(!canEdit())return;
  const total=allRecords().length;
  if(!confirm("Удалить все элементы монтажной схемы ("+total+")? Сетка осей останется. Копия сохранится — её можно вернуть кнопкой «Вернуть».")){restoreKeyboardAfterConfirm();return}
  restoreKeyboardAfterConfirm();
  try{
   const r=await irProject.ai.invoke("ai-montage:clear-scheme",{objectId:oid});
   schemeSnapshot=r.snapshot;await loadTrashCount();rows=await schemeApi.list().catch(()=>[]);selectedId="";draw()
  }catch(error){alert("Не удалось очистить схему: "+(typeof irErrText==="function"?irErrText(error?.message||error):String(error?.message||error)))}
 }
 // Elements a later placement no longer found («нет в новом анализе»): leftovers of an older reading (the engineer,
 // 31.10.2026, mast ПМС-18,4: «это что за лестница?», «стойки нет по чертежам»). Mounted ones and those he changed stay.
 const leftovers=()=>allRecords().filter(r=>r.missing_in_analysis&&r.import_batch&&(!r.status||r.status==="planned")&&!r.engineer_edited);
 // Запретить / разрешить редактирование схемы: запись «scheme_lock» объекта (см. readLock).
 async function toggleLock(){
  if(!mayEdit())return;
  const btn=document.getElementById("schemeLock");if(btn)btn.disabled=true;
  try{
   await readLock();
   if(lockRow){
    if(!confirm("Снять запрет? Схему снова можно будет менять вручную и расстановкой по чертежам.")){restoreKeyboardAfterConfirm();if(btn)btn.disabled=false;return}
    restoreKeyboardAfterConfirm();
    await metaApi.remove(lockRow.id);lockRow=null
   }else{
    if(!confirm("Запретить изменения схемы? Пока запрет не снимут, в схему ничего не вносится: ни вручную, ни расстановкой по чертежам, ни автоматически.")){restoreKeyboardAfterConfirm();if(btn)btn.disabled=false;return}
    restoreKeyboardAfterConfirm();
    const who=(()=>{try{const st=window.irServerAccount?.state?.(),u=st?.signedIn?st.user:null;return String(u?.name||"")||{admin:"администратор",engineer:"инженер"}[window.irAccess?.role?.()]||""}catch{return""}})();
    await metaApi.create({record_type:LOCK,title:"Запрет к редактированию схемы",data:{entity_type:LOCK,value:true,at:new Date().toISOString(),...(who?{by:who}:{})}});
    await readLock()
   }
   try{irProject.dataCache?.forget?.()}catch{}
   draw()
  }catch(error){if(btn)btn.disabled=false;alert("Не удалось изменить запрет: "+(typeof irErrText==="function"?irErrText(error?.message||error):String(error?.message||error)))}
 }
 async function toggleChron(){
  if(!mayEdit())return;
  const btn=document.getElementById("schemeChronExp");if(btn)btn.disabled=true;
  try{
   await readChron();
   if(chronRow){await metaApi.remove(chronRow.id);chronRow=null}
   else{await metaApi.create({record_type:CHRON,title:"Хроника монтажа в выгрузке схемы",data:{entity_type:CHRON,value:true,at:new Date().toISOString()}});await readChron()}
   try{irProject.dataCache?.forget?.()}catch{}
   autoLinkLater();draw()
  }catch(error){if(btn)btn.disabled=false;alert("Не удалось изменить хронику: "+(typeof irErrText==="function"?irErrText(error?.message||error):String(error?.message||error)))}
 }
 async function clearMissing(){
  if(!canEdit())return;
  const n=leftovers().length;if(!n)return;
  if(!confirm("Удалить элементы, которых нет в новом анализе чертежей ("+n+")? Это остатки прежних расстановок; смонтированные и изменённые вами остаются. Копия сохранится — её можно вернуть кнопкой «Вернуть».")){restoreKeyboardAfterConfirm();return}
  restoreKeyboardAfterConfirm();
  try{
   const r=await irProject.ai.invoke("ai-montage:clear-scheme",{objectId:oid,missing:true});
   schemeSnapshot=r.snapshot;await loadTrashCount();rows=await schemeApi.list().catch(()=>rows);if(selectedId&&!allRecords().some(x=>x.id===selectedId))selectedId="";draw()
  }catch(error){alert("Не удалось убрать элементы: "+(typeof irErrText==="function"?irErrText(error?.message||error):String(error?.message||error)))}
 }
 // All the preliminary elements at once (the engineer, 04.11.2026: «сделай функцию Удалить все предварительное»): the
 // pale ones the drawings did not determine fully; mounted ones stay. Their ids go with the request, so a program whose
 // main part is older takes away just these (as by the chat's button), never the whole scheme; the newer one also keeps
 // them as deleted by the engineer — a later placement does not put them back. The same copy as the clearing, «Вернуть».
 const prelimLive=()=>allRecords().filter(r=>isPreliminary(r)&&(!r.status||r.status==="planned"));
 async function clearPreliminary(){
  if(!canEdit())return;
  const live=prelimLive(),stay=allRecords().filter(isPreliminary).length-live.length;if(!live.length)return;
  if(!confirm("Удалить все предварительные элементы ("+live.length+")? Это элементы, определённые по чертежам не полностью (бледные на схеме)."+
   (stay?"\nСмонтированные ("+stay+") остаются.":"")+"\nСледующая расстановка их заново не ставит. Копия сохранится — её можно вернуть кнопкой «Вернуть»; 7 дней они есть и в «🗑 Удалённые».")){restoreKeyboardAfterConfirm();return}
  restoreKeyboardAfterConfirm();
  try{
   const r=await irProject.ai.invoke("ai-montage:clear-scheme",{objectId:oid,preliminary:true,ids:live.map(x=>String(x.id))});
   schemeSnapshot=r.snapshot;await loadTrashCount();rows=await schemeApi.list().catch(()=>rows);if(selectedId&&!allRecords().some(x=>x.id===selectedId))selectedId="";draw()
  }catch(error){alert("Не удалось удалить предварительные элементы: "+(typeof irErrText==="function"?irErrText(error?.message||error):String(error?.message||error)))}
 }
 // A button of Claude's answer in the chat (the engineer, 31.10.2026: «перепроверь этот прогон, если его нет удали»):
 // the elements it names — by their ids or by the mark and words of the name — leave the scheme when he presses it and
 // confirms; mounted ones stay; the same copy as the clearing, brought back by «Вернуть». Another page: null.
 window.irChatAction=async a=>{
  if(location.hash!==requestedRoute||!a||a.type!=="remove"||String(a.object_id)!==String(oid))return null;
  if(!canEdit())return"Нет права менять монтажную схему";
  const ids=new Set((Array.isArray(a.ids)?a.ids:[]).map(String)),low=v=>String(v||"").trim().toLowerCase(),mk=v=>low(v).replace(/[\s\-–—]/g,""),words=low(a.name_has);
  const asked=allRecords().filter(r=>ids.has(r.id)||Boolean(a.mark&&words)&&mk(r.mark)===mk(a.mark)&&low(r.mark_name||r.title).includes(words));
  const live=asked.filter(r=>!r.status||r.status==="planned"),stay=asked.length-live.length;
  if(!live.length)return asked.length?"Эти элементы смонтированы — они остаются на схеме":"Этих элементов на схеме уже нет";
  const names=[...new Set(live.map(r=>[r.mark,r.mark_name||r.title].filter(Boolean).join(" · ")))];
  if(!confirm("Удалить со схемы элементов: "+live.length+" — "+names.slice(0,4).join("; ")+(names.length>4?" и др.":"")+"?"+(a.reason?"\n"+a.reason:"")+
   (stay?"\nСмонтированные ("+stay+") остаются.":"")+"\nКопия сохранится — её можно вернуть кнопкой «Вернуть».")){restoreKeyboardAfterConfirm();return"Отменено — элементы остались"}
  restoreKeyboardAfterConfirm();
  const r=await irProject.ai.invoke("ai-montage:clear-scheme",{objectId:oid,ids:live.map(x=>x.id)});
  schemeSnapshot=r.snapshot;await loadTrashCount();rows=await schemeApi.list().catch(()=>rows);if(selectedId&&!allRecords().some(x=>x.id===selectedId))selectedId="";draw();
  return"Удалено со схемы: "+r.removed+(stay?", смонтированные ("+stay+") оставлены":"")+". Вернуть — кнопка «Вернуть» на схеме"
 };
 async function restoreScheme(){
  if(!canEdit()||!schemeSnapshot)return;
  if(!confirm("Вернуть "+schemeSnapshot.count+" элементов, удалённых "+(schemeSnapshot.prelim?"кнопкой «Удалить все предварительные»":schemeSnapshot.missing?"кнопкой «Убрать «нет в анализе»»":schemeSnapshot.chat?"кнопкой из ответа в чате":"очисткой")+"?")){restoreKeyboardAfterConfirm();return}
  restoreKeyboardAfterConfirm();
  try{
   const r=await irProject.ai.invoke("ai-montage:restore-scheme",{objectId:oid});
   schemeSnapshot=r.snapshot;await loadTrashCount();rows=await schemeApi.list().catch(()=>rows);refreshGridModel();draw()
  }catch(error){alert("Не удалось вернуть схему: "+(typeof irErrText==="function"?irErrText(error?.message||error):String(error?.message||error)))}
 }
 function draw(){
  if(activeScheme!=="all"&&!frameMode&&!activeView()){activeScheme="all";refreshGridModel()}
  autoLinkLater();
  // (the shown elements once for the drawing: each listing of them took the coordinates of all of them again)
  const shownNow=columns();
  if(selectedId&&!shownNow.some(c=>c.id===selectedId))selectedId="";
  const s=stats(),mp=statusCounts(),works=enabledWorks(),currentWork=works.find(w=>w.id===activeWorkId)||null,workOptions='<option value="__frame__" '+(frameMode?'selected':'')+'>Все виды работ вместе</option>'+works.map(w=>'<option value="'+esc(w.id)+'" '+(!frameMode&&w.id===activeWorkId?'selected':'')+'>'+esc(w.name)+(w.code?' · '+esc(w.code):'')+'</option>').join(""),groupOptions=schemeGroups().map(g=>`<option value="${esc(g.key)}" ${g.key===activeScheme?"selected":""}>${esc(g.label)} · ${g.marks} марок · ${g.placed} элементов</option>`).join(""),editActions=canEdit()?`<button type="button" class="scheme-grid-button" id="schemeGridConfig">⚙ Параметры сетки</button>${irProject.ai?.invoke?`<button type="button" class="scheme-grid-button danger" id="schemeClear" ${s.total?"":"disabled"} title="Удалить все элементы схемы; копия сохраняется">Очистить схему</button>${prelimLive().length?`<button type="button" class="scheme-grid-button danger" id="schemeClearPrelim" title="Удалить все предварительные элементы — определённые по чертежам не полностью (бледные). Смонтированные остаются. Следующая расстановка их заново не ставит. Копия сохраняется — их можно вернуть кнопкой «Вернуть».">Удалить все предварительные (${prelimLive().length})</button>`:""}${leftovers().length?`<button type="button" class="scheme-grid-button danger" id="schemeClearMissing" title="Удалить элементы, которых нет в новом анализе чертежей, — остатки прежних расстановок. Смонтированные и изменённые вами остаются. Копия сохраняется — их можно вернуть кнопкой «Вернуть».">Убрать «нет в анализе» (${leftovers().length})</button>`:""}${schemeSnapshot?`<button type="button" class="scheme-grid-button" id="schemeRestore" title="Вернуть элементы, удалённые очисткой ${esc(new Date(schemeSnapshot.at).toLocaleString("ru-RU"))}">↺ Вернуть (${schemeSnapshot.count})</button>`:""}${`<button type="button" class="scheme-grid-button" id="schemeTrash" title="Удалённое со схемы за последние 7 дней: элементы, марки целиком, сетки, очистки — можно вернуть">🗑 Удалённые${schemeTrashCount?" ("+schemeTrashCount+")":""}</button>`}`:""}${!frameMode&&activeWorkId?`<button type="button" class="scheme-grid-button" id="schemeNewView">＋ Добавить сетку</button>${activeView()?`<button type="button" class="scheme-grid-button" id="schemeEditView">Изменить</button><button type="button" class="scheme-grid-button danger" id="schemeDeleteView">Удалить сетку</button>`:""}`:""}`:"",lockWho=lockRow?[lockRow.data?.by,lockRow.data?.at?new Date(lockRow.data.at).toLocaleString("ru-RU",{day:"2-digit",month:"2-digit",year:"numeric",hour:"2-digit",minute:"2-digit"}):""].filter(Boolean).join(", "):"",
   editAction=canWrite()?(editOn?"":`<button type="button" class="scheme-grid-button scheme-edit-on" id="schemeEditOn" title="Включить правку схемы: правки видны сразу, записываются кнопкой «Сохранить»">✎ Режим редактирования</button>`):"",
   lockAction=mayEdit()&&!editOn?(lockRow?`<button type="button" class="scheme-grid-button scheme-lock-button on" id="schemeLock" aria-pressed="true" title="Снять запрет: схему снова можно менять вручную и расстановкой по чертежам">🔓 Разрешить редактирование</button>`:`<button type="button" class="scheme-grid-button scheme-lock-button" id="schemeLock" aria-pressed="false" title="Запретить любые изменения схемы — вручную, расстановкой по чертежам и автоматически — пока запрет не снимут">🔒 Запретить к редактированию</button>`):"",
   chronAction=mayEdit()&&!editOn?`<button type="button" class="scheme-grid-button${chronRow?" on":""}" id="schemeChronExp" aria-pressed="${chronRow?"true":"false"}" title="Кнопка «▶ Хроника» в выгруженной схеме, отчёте и по ссылке">${chronRow?"▶ Хроника в выгрузке: вкл":"▶ Хроника в выгрузке: выкл"}</button>`:"",
   lockBanner=lockRow?`<div class="scheme-lock-banner" role="status">🔒 <b>Схема запрещена к редактированию</b>${lockWho?`<span>${esc(lockWho)}</span>`:""}<small>Изменения вручную, расстановка по чертежам и автоматические изменения не вносятся, пока запрет не снимут.</small></div>`:"",
   emptyOverlay=activeWorkId?(s.total?"":`<div class="scheme-empty-overlay"><b>Схема пока пустая</b><span>Нажмите «Добавить элемент» и выберите марку для этой монтажной схемы${window.irAiRecognitionPage?" или загрузите чертежи в «ИИ-распознавание»":""}.</span></div>`):`<div class="scheme-empty-overlay"><b>Монтажная схема не включена</b><span>Откройте «Виды работ» и включите галочку «Нужна монтажная схема» у нужного вида работ.</span></div>`;
  app.innerHTML=`<div class="scheme-page${editOn?" scheme-editing":""}">${editOn?editTopHtml():""}
   <div class="scheme-head"><button class="back" id="schemeBack">← Назад</button><div><h1>Монтажная схема</h1><p>${esc(object.name||"")}${frameMode?"":currentWork?` · ${esc(currentWork.name)}`:""} · ${esc(activeGroup().label)}</p></div><div class="scheme-head-actions">${window.irAiRecognitionPage?`<a class="scheme-grid-button scheme-ai-button" id="schemeAiRecognition" href="#/objects/object/${esc(oid)}/ai-recognition" title="Загрузить чертежи КМ / КМД / АР и расставить элементы на этой схеме">ИИ-распознавание</a>`:""}<label class="scheme-type-select-wrap work"><span>Режим / вид работ</span><select id="schemeWorkSelect">${workOptions}</select></label><label class="scheme-type-select-wrap"><span>Схема</span><select id="schemeTypeSelect" ${frameMode||activeWorkId?"":"disabled"}>${groupOptions}</select></label>${editAction}${editActions}${chronAction}${lockAction}${ownWindowAction()}</div></div>${lockBanner}
   <details class="scheme-data" id="schemeDataPanel" ${dataPanelOpen?"open":""}><summary><b>Данные схемы</b><small>оси ${fmt(spanX)} × ${fmt(spanY)} мм · на схеме ${s.total} · готовность ${mp.pct}% · смонтировано ${fmt(mp.mounted)} из ${fmt(mp.total)} шт.</small><span class="scheme-data-act"><i class="when-open">Скрыть</i><i class="when-closed">Показать</i></span></summary>
   <div class="scheme-summary">
    <div><span>Оси ${esc(axesX[0])}–${esc(axesX.at(-1))}</span><b>${fmt(spanX)} мм</b><small>${gridDirX==="ltr"?"Слева направо":"Справа налево"}: ${esc(axesX[0])} → ${esc(axesX.at(-1))} · ${gridXSpans.length} пролётов</small></div>
    <div><span>Оси ${esc(axesY[0])}–${esc(axesY.at(-1))}</span><b>${fmt(spanY)} мм</b><small>${gridDirY==="btt"?"Снизу вверх":"Сверху вниз"}: ${esc(axesY[0])} → ${esc(axesY.at(-1))} · ${gridYSpans.length} пролётов</small></div>
    <div><span>Размещено на схеме</span><b>${s.total}</b><small>${esc(activeGroup().label)} · ${activeMarks().length} позиций ведомости</small></div>
    <div><span>Готовность по ведомости</span><b>${mp.pct}%</b><small>${fmt(mp.mounted)} из ${fmt(mp.total)} шт. смонтировано</small></div>
   </div>
   <div class="scheme-mark-summary" aria-label="Состояние марок по ведомости">
    <div><span>Всего по ведомости</span><b>${fmt(mp.total)} <small>шт.</small></b></div>
    <div class="mounted"><span>Смонтировано</span><b>${fmt(mp.mounted)} <small>шт.</small></b></div>
    <div class="remaining"><span>Осталось</span><b>${fmt(mp.left)} <small>шт.</small></b></div>
    <div><span>На схеме</span><b>${mp.placed} <small>элем.</small></b><small>${mp.placedMounted} полностью смонтировано · ${mp.placedPartial} частично</small></div>
   </div>
   <div class="scheme-mark-sync-hint"><span>Статусы связаны с ведомостью марок и ежедневными отчётами. Частичное выполнение не определяет конкретную установленную конструкцию.</span><button type="button" id="schemeRefreshMarkProgress">↻ Обновить по ведомости</button></div>
   <div id="schemeMarkSyncNotice" class="scheme-mark-sync-result ${syncNotice?(syncNotice.ok?"success":"error"):""}" role="status" aria-live="polite" ${syncNotice?"":"hidden"}>${syncNotice?esc(syncNotice.text):""}</div>
   </details>
   <section class="scheme-visibility" aria-label="Фильтры монтажной схемы">
    <div class="scheme-visibility-top">
     <details class="scheme-layers" ${layersPanelOpen?"open":""}><summary>Слои по видам марок <small>${allVisibleTypes().filter(g=>!hiddenGroups.has(g.key)).length} из ${allVisibleTypes().length}</small></summary>
      <div class="scheme-layer-panel">
       <div class="scheme-layer-header"><b>Показать конструкции</b><div><button type="button" id="schemeLayersShowAll">Все</button><button type="button" id="schemeLayersHideAll">Скрыть</button></div></div>
       <div class="scheme-layer-list">${allVisibleTypes().map(g=>`<button type="button" data-scheme-layer="${esc(g.key)}" class="${hiddenGroups.has(g.key)?"off":"on"}" aria-pressed="${!hiddenGroups.has(g.key)}" title="${esc(g.label)}">${esc(g.label)} <small>${g.count}</small></button>`).join("")}</div>
      </div>
     </details>
     <details class="scheme-plan-cuts"><summary>▤ Разрезы <small>${cutHidden.length?"Скрыто: "+cutHidden.length:"Все видны"}</small></summary><div class="scheme-plan-cut-list">${["X","Y"].map(axis=>`<b>${axis==="X"?"Цифровые оси":"Буквенные оси"}</b>`+cutBands().filter(b=>b.axis===axis).map(b=>`<label><input type="checkbox" data-plan-cut="${esc(b.id)}" ${cutHidden.includes(b.id)?"":"checked"}><span>${esc(b.label)}</span></label>`).join("")).join("")}<button type="button" id="schemePlanCutsReset">Все разрезы</button></div></details>
     <label>Статус<select id="schemeStatusFilter"><option value="all" ${statusFilter==="all"?"selected":""}>Все</option><option value="planned" ${statusFilter==="planned"?"selected":""}>Не смонтированы</option><option value="mounted" ${statusFilter==="mounted"?"selected":""}>Смонтированы</option><option value="partial" ${statusFilter==="partial"?"selected":""}>Частично</option></select></label>
     ${records().some(isPreliminary)?`<label title="Предварительно — экземпляры, определённые по чертежам не полностью (низ не найден, отметки по соседним, листы расходятся, нет в новом анализе). Они расставлены и показаны бледно; правьте их как обычно.">Достоверность<select id="schemeConfFilter"><option value="all" ${confFilter==="all"?"selected":""}>Все</option><option value="sure" ${confFilter==="sure"?"selected":""}>Определены полностью</option><option value="prelim" ${confFilter==="prelim"?"selected":""}>Только предварительные (${records().filter(isPreliminary).length})</option></select></label>`:""}
     <label>Отметка от, мм<input id="schemeLevelMin" type="number" step="100" placeholder="Любая" value="${esc(levelMin)}"></label>
     <label>До, мм<input id="schemeLevelMax" type="number" step="100" placeholder="Любая" value="${esc(levelMax)}"></label>
     <button id="schemeVisibilityReset" type="button">Сбросить фильтры</button>
     <span class="scheme-visible-counter">На экране: <b>${inLayers(shownNow).length}</b> из ${s.total}</span>
    </div>
   </section>
   <div class="scheme-workspace ${sidePanelOpen?"":"side-off"}">${editOn?editToolsHtml():""}
    <section class="scheme-stage scheme-three-stage ${previewFullscreen?"scheme-preview-fullscreen":""}" id="schemePreviewStage" aria-label="Предпросмотр монтажной схемы" data-scheme-background="${currentBackground()}" data-scheme-contrast="${backgroundIsDark()?"dark":"light"}" style="--scheme-custom-background:${currentCustomBackground()}">
     <div class="scheme-stage-toolbar"><div class="scheme-preview-title"><b>Монтажная схема · ${esc(activeGroup().label)}</b><span>${s.total} элементов · 3D</span></div>
      <div class="scheme-link-state" id="schemeLinkState" aria-live="polite"></div><div class="scheme-toolbar-actions"><button type="button" id="schemeShareLink" class="scheme-link-main" title="Скопировать ссылку на схему: открывается в браузере и на телефоне без программы, только просмотр">Скопировать ссылку</button><button type="button" id="schemeShareQr" title="QR-код ссылки для телефона, адрес, открыть, удалить">QR-код</button><button type="button" id="schemeExportHtml" title="Сохранить схему файлом HTML: 3D, фильтры, карточки элементов, без редактирования">Скачать файл</button><span class="scheme-toolbar-sep"></span><button type="button" id="schemeFullscreenToggle" class="scheme-fullscreen-toggle" title="${previewFullscreen?"Закрыть полноэкранный просмотр":"Предпросмотр схемы на весь экран"}">${previewFullscreen?"✕ Закрыть":"⛶ На весь экран"}</button><button type="button" id="schemeBackgroundToggle" class="scheme-background-toggle" aria-pressed="${backgroundIsDark()}" title="${backgroundIsDark()?"Светлый фон":"Тёмный фон"}" aria-label="${backgroundIsDark()?"Светлый фон":"Тёмный фон"}">${backgroundIcon()}</button><button type="button" id="schemeToggleLabels" class="${labelsVisible?"on":""}" title="Показать марки элементов">Подписи</button><button type="button" id="schemeToggleDimensions" class="${dimensionsVisible?"on":""}" title="Показать межосевые размеры сетки">Размеры</button></div>
     </div>
     <div class="scheme-canvas" id="schemeCanvas"></div>
     ${emptyOverlay}
    </section>
    <aside class="scheme-details" id="schemeDetails"></aside>
   </div>
   ${canEdit()?gridEditorHtml()+editorHtml()+viewDialogHtml():""}
  </div>`;
  document.getElementById("schemeBack").onclick=()=>{if(editStage&&stageOps(editStage.ops).length&&!confirm("Есть несохранённые правки режима редактирования. Уйти без сохранения?")){restoreKeyboardAfterConfirm();return}location.hash=`/objects/object/${oid}`};document.getElementById("schemeAiRecognition")?.addEventListener("click",e=>{e.preventDefault();const r=`/objects/object/${oid}/ai-recognition`;
   // (in the window of the scheme — a window of its own, the scheme goes on building: the engineer 01.12.2026 «ии распознование заходить»)
   let t=null;try{t=window.top}catch(_e){}if(t&&t.irTabWindow&&/[?&]own=1/.test(t.location.search)){try{t.irTabWindow.open(r);return}catch(_e){}}location.hash=r});document.getElementById("schemeWorkSelect")?.addEventListener("change",e=>{frameMode=e.target.value==="__frame__";if(!frameMode)activeWorkId=e.target.value;activeScheme="all";selectedId="";syncNotice=null;elementSearch="";pickerScrollTop=0;hiddenGroups.clear();hiddenSections.clear();confFilter="all";statusFilter="all";levelMin="";levelMax="";refreshGridModel();draw()});document.getElementById("schemeTypeSelect")?.addEventListener("change",e=>{activeScheme=e.target.value;selectedId="";syncNotice=null;elementSearch="";pickerScrollTop=0;refreshGridModel();draw()});
  document.querySelector(".scheme-layers")?.addEventListener("toggle",e=>{layersPanelOpen=e.target.open});
  document.getElementById("schemeDetails")?.addEventListener("click",e=>{if(e.target.closest("[data-scheme-side]"))setSidePanel(!sidePanelOpen)});
  document.getElementById("schemeDataPanel")?.addEventListener("toggle",e=>{dataPanelOpen=e.target.open;try{localStorage.setItem("ir-scheme-data-open",dataPanelOpen?"1":"0")}catch(err){}});
  document.querySelectorAll("[data-scheme-layer]").forEach(btn=>btn.addEventListener("click",()=>{layersPanelOpen=true;const key=btn.dataset.schemeLayer;if(hiddenGroups.has(key))hiddenGroups.delete(key);else hiddenGroups.add(key);updateLayerVisibility()}));
  document.getElementById("schemeLayersShowAll")?.addEventListener("click",()=>{layersPanelOpen=true;hiddenGroups.clear();updateLayerVisibility()});
  document.getElementById("schemeLayersHideAll")?.addEventListener("click",()=>{layersPanelOpen=true;allVisibleTypes().forEach(g=>hiddenGroups.add(g.key));updateLayerVisibility()});
  document.getElementById("schemeRefreshMarkProgress")?.addEventListener("click",refreshSchemeMarkProgress);
  document.getElementById("schemeStatusFilter")?.addEventListener("change",e=>{statusFilter=e.target.value;updateLayerVisibility()});
  document.getElementById("schemeConfFilter")?.addEventListener("change",e=>{confFilter=e.target.value;
   // (the layers and groups of the preliminary members switched on with the filter — not hidden from it; the engineer
   // 27.12.2026 «где этот предварительный 1? не могу найти, исправь» — the КМД was off, «На экране: 0»)
   if(confFilter==="prelim"){const pre=records().filter(isPreliminary);pre.forEach(c=>{hiddenSections.delete(sectionOfRecord(c));hiddenGroups.delete(recordMarkGroup(c).key)});
    const f=window.irSchemeSecOf,ks=new Set();if(typeof f==="function")columns().forEach(c=>{try{ks.add(String(f(c)||""))}catch(_e){}});
    if(ks.size){const off=[...layOffNow()].filter(k=>!ks.has(k));try{localStorage.setItem("irSecOff:"+oid,JSON.stringify(off))}catch(_e){}try{window.irSchemeSecOn?.(oid,[...ks])}catch(_e){}}}
   updateLayerVisibility()});
  document.querySelectorAll("[data-scheme-section]").forEach(btn=>btn.addEventListener("click",()=>{const key=btn.dataset.schemeSection;if(hiddenSections.has(key))hiddenSections.delete(key);else hiddenSections.add(key);updateLayerVisibility()}));
  document.getElementById("schemeLevelMin")?.addEventListener("change",e=>{levelMin=e.target.value;updateLayerVisibility()});
  document.getElementById("schemeLevelMax")?.addEventListener("change",e=>{levelMax=e.target.value;updateLayerVisibility()});
  document.getElementById("schemeVisibilityReset")?.addEventListener("click",()=>{hiddenGroups.clear();hiddenSections.clear();confFilter="all";statusFilter="all";levelMin="";levelMax="";cutHidden=[];try{localStorage.setItem("ir-project-3d-sections."+oid,"[]")}catch(_error){}updateLayerVisibility()});

  document.querySelectorAll("[data-plan-cut]").forEach(input=>input.addEventListener("change",()=>{
   const id=input.dataset.planCut;
   cutHidden=input.checked?cutHidden.filter(x=>x!==id):[...new Set([...cutHidden,id])];
   try{localStorage.setItem("ir-project-3d-sections."+oid,JSON.stringify(cutHidden))}catch(_error){}
   renderScene({steps:true})
  }));
  document.getElementById("schemePlanCutsReset")?.addEventListener("click",()=>{
   cutHidden=[];document.querySelectorAll("[data-plan-cut]").forEach(input=>input.checked=true);
   try{localStorage.setItem("ir-project-3d-sections."+oid,"[]")}catch(_error){}
   renderScene({steps:true})
  });
  document.getElementById("schemeExportHtml")?.addEventListener("click",e=>exportSchemeHtml(e.currentTarget));
  document.getElementById("schemeShareLink")?.addEventListener("click",e=>shareSchemeLink(e.currentTarget));
  document.getElementById("schemeShareQr")?.addEventListener("click",e=>openSchemeQr(e.currentTarget));
  document.getElementById("schemeFullscreenToggle")?.addEventListener("click",()=>previewFullscreen?leaveSchemeFullscreen():enterSchemeFullscreen());
  document.getElementById("schemeBackgroundToggle")?.addEventListener("click",()=>applySchemeBackground(currentBackground()==="dark"?"standard":"dark"));
  // Annotation switches only update the existing 3D model; WebGL is not recreated.
  const updateAnnotations=()=>{
   document.getElementById("schemeToggleLabels")?.classList.toggle("on",labelsVisible);
   document.getElementById("schemeToggleDimensions")?.classList.toggle("on",dimensionsVisible);
   renderScene()
  };
  document.getElementById("schemeToggleLabels")?.addEventListener("click",()=>{labelsVisible=!labelsVisible;updateAnnotations()});
  document.getElementById("schemeToggleDimensions")?.addEventListener("click",()=>{dimensionsVisible=!dimensionsVisible;updateAnnotations()});
  document.getElementById("schemeClear")?.addEventListener("click",()=>direct(clearScheme));
  document.getElementById("schemeRestore")?.addEventListener("click",()=>direct(restoreScheme));
  document.getElementById("schemeTrash")?.addEventListener("click",()=>direct(openSchemeTrash));
  document.getElementById("schemeClearMissing")?.addEventListener("click",()=>direct(clearMissing));
  document.getElementById("schemeClearPrelim")?.addEventListener("click",()=>direct(clearPreliminary));
  document.getElementById("schemeLock")?.addEventListener("click",toggleLock);
 document.getElementById("schemeChronExp")?.addEventListener("click",toggleChron);
  document.getElementById("schemeEditOn")?.addEventListener("click",editEnter);document.getElementById("schemeEditSave")?.addEventListener("click",()=>editLeave(true));document.getElementById("schemeEditCancel")?.addEventListener("click",()=>editLeave(false));bindEditLayout();paintEditState();
  document.getElementById("schemeOwnWindow")?.addEventListener("click",()=>{try{window.top.irTabWindow.open(location.hash.slice(1))}catch(e){}});
  renderScene();renderDetails();bindGridEditor();bindEditor();bindViewManager()
 }
 await loadSnapshot();
 if(headless&&lazy3d)await lazy3d;if(headless){refreshGridModel();try{return await exportSchemeData()}finally{chatBack()}}
 // (the bar drawn before the page and its lists are built: they hold the window for a moment)
 loading.progress(.1,"Оси, марки и список элементов");await loading.paint();
 if(location.hash!==requestedRoute){loading.cancel();return}
 // A work type renamed in another tab («Виды работ») or made by a placement: its name here too, without reopening.
 const pageSerial=window.__irSchemePageSerial=(window.__irSchemePageSerial||0)+1;
 window.irWorkTypesSync?.watch(oid,()=>pageSerial===window.__irSchemePageSerial&&location.hash===requestedRoute,async()=>{
  workRows=await root.section("work-types").list().catch(()=>workRows);
  if(pageSerial===window.__irSchemePageSerial&&location.hash===requestedRoute)try{draw()}catch(error){console.error("Монтажная схема: виды работ",error)}
 });
 draw();
 }catch(error){loading.fail(error)}
};