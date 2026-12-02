"use strict";
// Шифрование финансов (просьба инженера 02.12.2026 «финансы надо зашифровать чтобы при утечке базы ничего не понятно
// было»): строка раздела «finance» в базе и на сервере — record_type "finance_enc", пустое название и data {v,iv,ct}:
// AES-256-GCM от {record_type,title,data}. Ключ — из пароля финансов (PBKDF2-SHA256, 600 000 повторов); пароль задаёт
// администратор, каждый с правом «Финансы» вводит его один раз на своём компьютере, ключ хранится вне базы, защищённым
// Windows (src/finance-key.js). Строка "finance_check" в каждом объекте — проверка пароля. Без ключа — ни одной цифры.
window.irFinanceCrypto=(()=>{
 const ENC="finance_enc",CHECK="finance_check",OK="ir-project-finance-ok",SALT="IR Project · финансы · v1",ROUNDS=600000;
 const te=new TextEncoder(),td=new TextDecoder();
 const b64=buf=>{const u=new Uint8Array(buf);let s="";for(let i=0;i<u.length;i+=0x8000)s+=String.fromCharCode.apply(null,u.subarray(i,i+0x8000));return btoa(s)};
 const unb64=s=>Uint8Array.from(atob(String(s||"")),c=>c.charCodeAt(0));
 // (канал главного процесса появляется после перезапуска программы — до него понятная просьба, а не «No handler»)
 const invoke=m=>window.irProject?.ai?.invoke?irProject.ai.invoke("ai-settings:finance-key",m).catch(e=>{if(/no handler/i.test(String(e?.message||e)))throw Error("Закройте и снова откройте программу — после обновления");throw e}):Promise.reject(Error("Нет связи с программой"));
 let key=null;
 const importKey=raw=>crypto.subtle.importKey("raw",unb64(raw),{name:"AES-GCM"},false,["encrypt","decrypt"]);
 async function derive(password){
  const base=await crypto.subtle.importKey("raw",te.encode(String(password)),"PBKDF2",false,["deriveBits"]);
  return b64(await crypto.subtle.deriveBits({name:"PBKDF2",hash:"SHA-256",salt:te.encode(SALT),iterations:ROUNDS},base,256))
 }
 async function encryptWith(k,value){const iv=crypto.getRandomValues(new Uint8Array(12));
  return{v:1,iv:b64(iv),ct:b64(await crypto.subtle.encrypt({name:"AES-GCM",iv},k,te.encode(JSON.stringify(value))))}}
 async function decryptWith(k,d){return JSON.parse(td.decode(await crypto.subtle.decrypt({name:"AES-GCM",iv:unb64(d.iv)},k,unb64(d.ct))))}
 async function load(){if(key)return key;try{const r=await invoke({op:"get"});if(r?.key)key=await importKey(r.key)}catch{}return key}
 const isCheck=r=>r?.record_type===CHECK,isEnc=r=>r?.record_type===ENC;
 // проверочная строка пароля из любого объекта (пароль один на всю компанию)
 async function anyCheck(){
  const objs=await irProject.data.objects.list().catch(()=>[]);
  for(const o of objs||[]){const rows=await irProject.data.forObject(String(o.id)).section("finance").list().catch(()=>[]);const c=(rows||[]).find(isCheck);if(c)return c}
  return null
 }
 // пароль → ключ; первый раз (проверки нет нигде) — пароль задаётся, иначе сверяется
 async function unlock(password,again){
  const pw=String(password||"");if(pw.length<8)throw Error("Пароль финансов — не короче 8 знаков");
  const check=await anyCheck(),raw=await derive(pw),k=await importKey(raw);
  if(check){let ok=false;try{ok=(await decryptWith(k,check.data||{}))===OK}catch{}if(!ok)throw Error("Неверный пароль финансов")}
  else{if(window.irAccess?.role&&window.irAccess.role()!=="admin")throw Error("Пароль финансов ещё не задан — его задаёт администратор");if(again!==pw)throw Error("Пароли не совпадают")}
  await invoke({op:"set",key:raw});key=k;return{first:!check}
 }
 async function forget(){key=null;await invoke({op:"clear"}).catch(()=>{})}
 const checkRecord=async()=>({record_type:CHECK,title:"",data:await encryptWith(await load(),OK)});
 const seal=async payload=>({record_type:ENC,title:"",data:await encryptWith(await load(),{record_type:payload.record_type||"",title:payload.title||"",data:payload.data||{}})});
 // строки из базы → как раньше {id, record_type, title, data}; проверка пропускается; не расшифрованные считаются
 async function open(rows){
  const k=await load(),out=[];let bad=0;
  for(const r of rows||[]){if(isCheck(r))continue;
   if(isEnc(r)){if(!k){bad++;continue}try{const v=await decryptWith(k,r.data||{});out.push({...r,record_type:v.record_type,title:v.title,data:v.data||{}})}catch{bad++}}
   else out.push({...r,plain:true})}
  out.bad=bad;return out
 }
 // все объекты сразу: старые открытые строки — в шифр, проверка пароля — в каждый объект с финансами (у кого право изменять)
 async function sealAll(){
  if(!await load()||!(window.irAccess?.canEdit?.("finance")))return 0;let n=0;
  const objs=await irProject.data.objects.list().catch(()=>[]);
  for(const o of objs||[]){const api=irProject.data.forObject(String(o.id)).section("finance");const rows=await api.list().catch(()=>[]);if(!rows?.length)continue;
   for(const r of rows)if(["finance_rate","finance_document"].includes(r.record_type)){await api.update(r.id,await seal(r));n++}
   if(!rows.some(isCheck))await api.create(await checkRecord())}
  return n
 }
 return{load,unlock,forget,open,seal,sealAll,checkRecord,anyCheck,isCheck,ENC,CHECK}
})();
window.irFinancePage=async function(objectId){
 const oid=String(objectId||"");if(!oid)return;
 // без права «Финансы» по роли — ни одной строки финансов из базы (просьба инженера 02.12.2026)
 if(window.irAccess?.canView&&!window.irAccess.canView("finance")){location.hash=`/objects/object/${oid}`;return}
 const app=document.getElementById("app"),root=irProject.data.forObject(oid),api=root.section("finance"),wtApi=root.section("work-types"),marksApi=root.section("marks"),object=await irProject.data.objects.get(oid);
 if(!object){location.hash="/objects";return}
 const canEdit=()=>window.irAccess?window.irAccess.canEdit("finance"):false;
 const arr=v=>Array.isArray(v)?v:[];
 const esc=v=>String(v??"").replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
 const num=v=>{const n=Number(String(v??"").trim().replace(/\s/g,"").replace(",","."));return Number.isFinite(n)?n:0};
 const fmt=v=>{const n=num(v);return Number.isInteger(n)?n.toLocaleString("ru-RU"):Number(n.toFixed(4)).toLocaleString("ru-RU",{maximumFractionDigits:4})};
 const money=v=>Math.round(num(v)).toLocaleString("ru-RU")+" тг";
 const dmy=v=>{const s=String(v||"").slice(0,10);if(!/^\d{4}-\d{2}-\d{2}$/.test(s))return s||"—";const[y,m,d]=s.split("-");return d+"."+m+"."+y};
 const norm=v=>String(v??"").trim().toLowerCase().replace(/\s+/g," ");
 const markTotal=x=>{const d=x?.data||x||{},raw=d.total_value??d.total_volume;if(raw!==undefined&&raw!==null&&String(raw).trim()!=="")return num(raw);return num(d.qty??d.count)*num(d.unit_volume??d.volume_one)};
 const docTypeText=t=>t==="invoice"?"Накладная":"АВР";
 // (проверка ключа — после объявлений выше: экран пароля пользуется esc и object; 1.12.373 падал на esc)
 const fc=window.irFinanceCrypto;
 if(!await fc.load())return lockScreen();
 let [rawRows,workRows,markRows]=await Promise.all([api.list().catch(()=>[]),wtApi.list().catch(()=>[]),marksApi.list().catch(()=>[])]);
 let financeRows=await fc.open(rawRows);
 const reload=async()=>{financeRows=await fc.open(await api.list().catch(()=>[]))};
 const save=async(id,payload)=>{const sealed=await fc.seal(payload);if(id)await api.update(id,sealed);else await api.create(sealed)};
 // проверка пароля в этом объекте и старые открытые строки — в шифр (только у кого право изменять)
 if(canEdit()){try{
  if(!rawRows.some(fc.isCheck))await api.create(await fc.checkRecord());
  if(financeRows.some(r=>r.plain)&&await fc.sealAll())await reload()
 }catch(e){console.warn("Finance encryption:",e)}}
 const rec=r=>({id:r.id,record_type:r.record_type||"",title:r.title||"",...(r.data||{})});
 const finance=()=>financeRows.map(rec);
 const rateRows=()=>finance().filter(x=>x.record_type==="finance_rate");
 const documents=()=>finance().filter(x=>x.record_type==="finance_document").sort((a,b)=>String(b.date||"").localeCompare(String(a.date||""))||Number(b.id)-Number(a.id));
 const workTypes=()=>workRows.map(r=>{const d=r.data||{},id=String(r.id),unit=d.accounting_type==="service"||norm(d.unit)==="услуга"?"услуга":String(d.unit||""),service=unit==="услуга",marked=!service&&(d.has_marks===true||["installation","fabrication"].includes(d.work_category)||(!d.work_category&&d.has_marks!==false&&arr(markRows).some(m=>String(m.data?.work_type_id||"")===id))),workPlan=num(d.planned_volume??d.plan_volume),marksPlan=markRows.filter(m=>String(m.data?.work_type_id||"")===id).reduce((s,m)=>s+markTotal(m),0),plan=service?1:Math.max(workPlan,marksPlan);return{id,name:d.work_type||r.title||"Без названия",code:d.project_code||"",unit,service,marked,workPlan,marksPlan,plan}});
 const rateFor=id=>rateRows().find(r=>String(r.work_type_id||"")===String(id));
 const vol=w=>{const r=rateFor(w.id),v=num(r?.volume);return v>0?v:w.plan};
 const docItems=(excludeId="")=>documents().filter(d=>String(d.id)!==String(excludeId)).flatMap(d=>arr(d.items));
 const closedQty=(wid,excludeId="")=>docItems(excludeId).filter(x=>String(x.work_type_id||"")===String(wid)).reduce((s,x)=>s+num(x.qty),0);
 const closedAmount=wid=>documents().flatMap(d=>arr(d.items)).filter(x=>String(x.work_type_id||"")===String(wid)).reduce((s,x)=>s+num(x.amount??num(x.qty)*num(x.price)),0);
 const totalDoc=d=>arr(d.items).reduce((s,x)=>s+num(x.amount??num(x.qty)*num(x.price)),0);
 function rateDialog(){if(!canEdit())return"";return`<dialog id="financeRateDialog" class="finance-dialog finance-rate-dialog"><form id="financeRateForm" novalidate><input type="hidden" name="id"><div class="finance-form-head"><div><h2>Вид работы по договору</h2><p id="financeRateWork">Выберите вид работы, цену за 1 ед. и объём по договору</p></div><button type="button" class="finance-x" id="financeRateX">×</button></div><div class="finance-rate-grid"><label class="finance-rate-work">Вид работы<select name="work_type_id" required></select></label><label>Цена за 1 ед., тг<input name="price" inputmode="decimal" required placeholder="Например: 240 000"></label><label>Общий объём по договору<span class="finance-unit-in"><input name="volume" inputmode="decimal" required placeholder="0"><i id="financeRateUnit"></i></span></label><div class="finance-rate-sum"><span>Стоимость по договору</span><b id="financeRateSum">0 тг</b></div><label>Закрывается документом<select name="closing_type"><option value="avr">Акт выполненных работ (АВР)</option><option value="invoice">Накладная</option></select></label></div><div class="finance-form-error" id="financeRateError" hidden></div><div class="actions"><button type="button" class="danger" id="financeRateDelete" hidden>Убрать из договора</button><button type="button" id="financeRateCancel">Отмена</button><button type="submit" class="primary">Сохранить</button></div></form></dialog>`}
 function docDialog(){if(!canEdit())return"";return`<dialog id="financeDocDialog" class="finance-dialog finance-doc-dialog"><form id="financeDocForm" novalidate><input type="hidden" name="id"><div class="finance-form-head"><div><h2 id="financeDocTitle">Добавить закрывающий документ</h2><p>АВР или накладная по договорным расценкам</p></div><button type="button" class="finance-x" id="financeDocX">×</button></div><div class="finance-doc-meta"><label>Тип документа<select name="doc_type"><option value="avr">Акт выполненных работ (АВР)</option><option value="invoice">Накладная</option></select></label><label>№ документа<input name="number" required placeholder="Например: 5"></label><label>Дата<input type="date" name="date" required></label></div><div class="finance-doc-items-head"><div><b>Позиции документа</b><span>Объём × договорная цена = сумма</span></div><button type="button" id="financeAddItem">＋ Добавить позицию</button></div><div id="financeDocItems" class="finance-doc-items"></div><div class="finance-doc-total"><span>Итого по документу</span><b id="financeDocTotal">0 тг</b></div><div class="finance-form-error" id="financeDocError" hidden></div><div class="actions"><button type="button" id="financeDocCancel">Отмена</button><button type="submit" class="primary">Сохранить документ</button></div></form></dialog>`}
 function summary(allWorks){
  const contract=allWorks.reduce((s,w)=>{const r=rateFor(w.id);return s+(r&&vol(w)>0?num(r.price)*vol(w):0)},0),closed=documents().reduce((s,d)=>s+totalDoc(d),0),left=Math.max(0,contract-closed),pct=contract?Math.max(0,Math.min(100,closed/contract*100)):0;
  return`<div class="finance-summary"><div><span>Сумма договора</span><b>${money(contract)}</b><small>Цена × объём по договору</small></div><div><span>Закрыто</span><b>${money(closed)}</b><small>АВР + накладные</small></div><div><span>Осталось закрыть</span><b>${money(left)}</b><small>От договорной стоимости</small></div><div class="finance-progress-card"><div><span>Закрыто</span><b>${Math.round(pct)}%</b></div><i style="--p:${pct.toFixed(2)}"><em></em></i></div></div>`
 }
 function workTable(allWorks){
  const rows=allWorks.filter(w=>rateFor(w.id)).map(w=>{const rate=rateFor(w.id),price=rate?num(rate.price):0,v=vol(w),cost=price*v,closed=closedAmount(w.id),left=Math.max(0,cost-closed),pct=cost?Math.min(100,closed/cost*100):0,closing=rate?docTypeText(rate.closing_type):"—";return`<div class="finance-work-row"><div><span>Вид работы</span><b>${esc(w.name)}</b><small>${esc(w.code||"Без шифра")}</small></div><div><span>Объём по договору</span><b>${v>0?fmt(v)+" "+esc(w.unit):"—"}</b><small>${num(rate.volume)>0?(w.plan>0&&Math.abs(w.plan-v)>1e-9?"По проекту "+fmt(w.plan)+" "+esc(w.unit):"По договору"):w.service?"Услуга":v>0?"Не задан — по проекту":"Не задан"}</small></div><div><span>Цена за 1 ед.</span><b>${rate?money(price):"Не задана"}</b></div><div><span>Стоимость</span><b>${v>0?money(cost):"—"}</b></div><div><span>Закрыто</span><b>${money(closed)}</b><small>${cost?Math.round(pct)+"%":"—"}</small></div><div><span>Остаток</span><b>${v>0?money(left):"—"}</b></div><div><span>Документ</span><b>${closing}</b></div>${canEdit()?`<div class="finance-work-actions"><button type="button" data-rate="${w.id}">Редактировать</button></div>`:"<div></div>"}</div>`}).join("");
  return`<section class="finance-card finance-contract"><div class="finance-card-head"><div><h2>Стоимость по видам работ</h2><p>Вид работы, цена за 1 ед. и общий объём по договору</p></div>${canEdit()&&allWorks.some(w=>!rateFor(w.id))?'<button type="button" id="financeAddRate">＋ Добавить вид работы</button>':""}</div><div class="finance-work-head"><span>Вид работы</span><span>Объём по договору</span><span>Цена за 1 ед.</span><span>Стоимость</span><span>Закрыто</span><span>Остаток</span><span>Документ</span><span></span></div><div class="finance-work-list">${rows||`<div class="finance-empty">${allWorks.length?"Добавьте вид работы по договору — кнопка «＋ Добавить вид работы»":"Сначала добавьте виды работ объекта"}</div>`}</div></section>`
 }
 function docsTable(){
  const docs=documents(),rows=docs.map(d=>{const total=totalDoc(d);return`<div class="finance-doc-row"><div><span>Документ</span><b><i class="finance-doc-badge ${d.doc_type==="invoice"?"invoice":"avr"}">${docTypeText(d.doc_type)}</i> № ${esc(d.number||"—")}</b></div><div><span>Дата</span><b>${dmy(d.date)}</b></div><div><span>Позиций</span><b>${arr(d.items).length}</b></div><div><span>Сумма</span><b>${money(total)}</b></div>${canEdit()?`<div class="finance-doc-actions"><button type="button" data-doc-edit="${d.id}" title="Редактировать">✎</button><button type="button" class="danger" data-doc-delete="${d.id}" title="Удалить">×</button></div>`:"<div></div>"}</div>`}).join("");
  return`<section class="finance-card finance-documents"><div class="finance-card-head"><div><h2>Закрывающие документы</h2><p>Акты выполненных работ и накладные</p></div>${canEdit()?'<button type="button" id="financeAddDoc">＋ Добавить документ</button>':""}</div><div class="finance-doc-head"><span>Документ</span><span>Дата</span><span>Позиций</span><span>Сумма</span><span></span></div><div class="finance-doc-list">${rows||'<div class="finance-empty">Закрывающие документы пока не добавлены</div>'}</div></section>`
 }
 function draw(){
  const works=workTypes();
  app.innerHTML=`<div class="finance-page"><div class="finance-head"><button class="back" id="financeBack">← Назад</button><div><h1>Финансы</h1><p>${esc(object.name||"")}</p></div></div>${financeRows.bad?`<div class="finance-form-error">Не расшифровано записей: ${financeRows.bad} — другой пароль финансов</div>`:""}${summary(works)}${workTable(works)}${docsTable()}${rateDialog()}${docDialog()}</div>`;
  document.getElementById("financeBack").onclick=()=>location.hash=`/objects/object/${oid}`;
  if(canEdit())bind(works);
 }
 function bind(works){
  const rateDialogEl=document.getElementById("financeRateDialog"),rateForm=document.getElementById("financeRateForm"),rateErr=document.getElementById("financeRateError");
  const rateSel=rateForm.elements.work_type_id,rateDel=document.getElementById("financeRateDelete");
  const rateSum=()=>{const w=works.find(x=>x.id===String(rateSel.value));document.getElementById("financeRateUnit").textContent=w?w.unit:"";document.getElementById("financeRateSum").textContent=money(num(rateForm.elements.price.value)*num(rateForm.elements.volume.value))};
  const openRate=(wid="")=>{const r=wid?rateFor(wid):null,list=works.filter(w=>String(w.id)===String(wid)||!rateFor(w.id));if(!list.length)return;rateForm.reset();rateErr.hidden=true;rateForm.elements.id.value=r?.id||"";rateSel.innerHTML=(wid?"":'<option value="">Выберите вид работы</option>')+list.map(w=>`<option value="${w.id}">${esc(w.name)}${w.code?" · "+esc(w.code):""} · ${esc(w.unit)}</option>`).join("");rateSel.value=wid?String(wid):"";rateSel.disabled=!!wid;const w=works.find(x=>x.id===String(wid));rateForm.elements.price.value=r?.price??"";rateForm.elements.volume.value=w?(num(r?.volume)>0?r.volume:(w.plan||"")):"";rateForm.elements.closing_type.value=r?.closing_type||"avr";rateDel.hidden=!r;rateSum();rateDialogEl.showModal()};
  rateSel.onchange=()=>{const w=works.find(x=>x.id===String(rateSel.value));if(w&&!rateForm.elements.volume.value)rateForm.elements.volume.value=w.plan||"";rateSum()};
  rateForm.elements.price.oninput=rateSum;rateForm.elements.volume.oninput=rateSum;
  const addRate=document.getElementById("financeAddRate");if(addRate)addRate.onclick=()=>openRate();
  rateDel.onclick=async()=>{const id=rateForm.elements.id.value,wid=String(rateSel.value);if(!id)return;if(closedQty(wid)>0){rateErr.textContent="По этой работе уже есть закрывающие документы — сначала удалите их позиции.";rateErr.hidden=false;return}if(!confirm("Убрать этот вид работы из договора?"))return;await api.remove(id);await reload();rateDialogEl.close();draw()};
  document.querySelectorAll("[data-rate]").forEach(b=>b.onclick=()=>openRate(b.dataset.rate));
  document.getElementById("financeRateX").onclick=()=>rateDialogEl.close();document.getElementById("financeRateCancel").onclick=()=>rateDialogEl.close();
  rateForm.onsubmit=async e=>{e.preventDefault();rateErr.hidden=true;const fd=new FormData(rateForm),id=String(fd.get("id")||""),wid=String(rateSel.value||""),price=num(fd.get("price")),volume=num(fd.get("volume")),closing=String(fd.get("closing_type")||"avr"),w=works.find(x=>x.id===wid);if(!w){rateErr.textContent="Выберите вид работы.";rateErr.hidden=false;return}if(price<=0){rateErr.textContent="Укажите цену за 1 ед. больше 0.";rateErr.hidden=false;return}if(volume<=0){rateErr.textContent="Укажите общий объём по договору больше 0.";rateErr.hidden=false;return}const done=closedQty(wid);if(volume+1e-9<done){rateErr.textContent=`Уже закрыто документами ${fmt(done)} ${w.unit} — объём по договору не может быть меньше.`;rateErr.hidden=false;return}const payload={record_type:"finance_rate",title:w.name,data:{work_type_id:w.id,work_type:w.name,unit:w.unit,price,volume,closing_type:closing}};await save(id,payload);await reload();rateDialogEl.close();draw()};

  const dialog=document.getElementById("financeDocDialog"),form=document.getElementById("financeDocForm"),itemsBox=document.getElementById("financeDocItems"),err=document.getElementById("financeDocError"),docType=form.elements.doc_type;
  const eligible=type=>works.filter(w=>{const r=rateFor(w.id);return r&&r.closing_type===type&&vol(w)>0});
  const rowOptions=(type,selected="")=>'<option value="">Выберите вид работы</option>'+eligible(type).map(w=>`<option value="${w.id}" ${String(selected)===w.id?"selected":""}>${esc(w.name)} · ${esc(w.unit)}</option>`).join("");
  const rowHtml=(item={},excludeId="")=>`<div class="finance-doc-item"><label>Вид работы<select name="item_work_type">${rowOptions(docType.value,item.work_type_id||"")}</select></label><label>Объём<input name="item_qty" inputmode="decimal" value="${item.qty??""}" placeholder="0"></label><div class="finance-item-price"><span>Цена</span><b data-item-price>—</b></div><div class="finance-item-amount"><span>Сумма</span><b data-item-amount>0 тг</b><small data-item-left></small></div><button type="button" class="finance-item-remove" title="Удалить позицию">×</button></div>`;
  const refreshTotal=()=>{let total=0;itemsBox.querySelectorAll(".finance-doc-item").forEach(row=>{const wid=String(row.querySelector('[name="item_work_type"]').value||""),qty=num(row.querySelector('[name="item_qty"]').value),r=rateFor(wid),amount=qty*num(r?.price);total+=amount;row.querySelector("[data-item-price]").textContent=r?money(r.price):"—";row.querySelector("[data-item-amount]").textContent=money(amount);const w=works.find(x=>x.id===wid),docId=form.elements.id.value,available=w?Math.max(0,vol(w)-closedQty(wid,docId)):0;row.querySelector("[data-item-left]").textContent=w?`Доступно: ${fmt(available)} ${w.unit}`:""}) ;document.getElementById("financeDocTotal").textContent=money(total)};
  const bindItem=row=>{const sel=row.querySelector('[name="item_work_type"]'),qty=row.querySelector('[name="item_qty"]');sel.onchange=refreshTotal;qty.oninput=refreshTotal;row.querySelector(".finance-item-remove").onclick=()=>{row.remove();refreshTotal()};refreshTotal()};
  const addItem=item=>{itemsBox.insertAdjacentHTML("beforeend",rowHtml(item,form.elements.id.value));bindItem(itemsBox.lastElementChild)};
  const refillOptions=()=>{itemsBox.querySelectorAll(".finance-doc-item").forEach(row=>{const s=row.querySelector('[name="item_work_type"]'),old=s.value;s.innerHTML=rowOptions(docType.value,old);if(![...s.options].some(o=>o.value===old))s.value="";s._irSelectUI?.refresh?.()});refreshTotal()};
  const openDoc=d=>{form.reset();itemsBox.innerHTML="";err.hidden=true;form.elements.id.value=d?.id||"";docType.value=d?.doc_type||"avr";form.elements.number.value=d?.number||"";form.elements.date.value=d?.date||new Date().toISOString().slice(0,10);document.getElementById("financeDocTitle").textContent=d?"Редактировать закрывающий документ":"Добавить закрывающий документ";arr(d?.items).forEach(addItem);if(!d?.items?.length)addItem({});dialog.showModal();docType._irSelectUI?.refresh?.();refreshTotal()};
  document.getElementById("financeAddDoc").onclick=()=>openDoc(null);document.querySelectorAll("[data-doc-edit]").forEach(b=>b.onclick=()=>openDoc(documents().find(x=>String(x.id)===String(b.dataset.docEdit))));
  document.querySelectorAll("[data-doc-delete]").forEach(b=>b.onclick=async()=>{const d=documents().find(x=>String(x.id)===String(b.dataset.docDelete));if(!d||!confirm(`Удалить ${docTypeText(d.doc_type)} № ${d.number||"—"} на сумму ${money(totalDoc(d))}?`))return;await api.remove(d.id);await reload();draw()});
  document.getElementById("financeDocX").onclick=()=>dialog.close();document.getElementById("financeDocCancel").onclick=()=>dialog.close();document.getElementById("financeAddItem").onclick=()=>addItem({});docType.onchange=refillOptions;
  form.onsubmit=async e=>{e.preventDefault();err.hidden=true;const fd=new FormData(form),id=String(fd.get("id")||""),type=String(fd.get("doc_type")||"avr"),number=String(fd.get("number")||"").trim(),date=String(fd.get("date")||"");if(!number||!date){err.textContent="Укажите номер и дату документа.";err.hidden=false;return}const items=[];for(const row of itemsBox.querySelectorAll(".finance-doc-item")){const wid=String(row.querySelector('[name="item_work_type"]').value||""),qty=num(row.querySelector('[name="item_qty"]').value),w=works.find(x=>x.id===wid),r=rateFor(wid);if(!wid&&!qty)continue;if(!w||!r||r.closing_type!==type||qty<=0){err.textContent="Проверьте вид работы и объём в позициях документа.";err.hidden=false;return}const available=Math.max(0,vol(w)-closedQty(wid,id));if(qty>available+1e-9){err.textContent=`По работе «${w.name}» доступно к закрытию ${fmt(available)} ${w.unit}, указано ${fmt(qty)}.`;err.hidden=false;return}items.push({work_type_id:w.id,work_type:w.name,unit:w.unit,qty,price:num(r.price),amount:qty*num(r.price)})}if(!items.length){err.textContent="Добавьте хотя бы одну позицию.";err.hidden=false;return}const payload={record_type:"finance_document",title:`${docTypeText(type)} № ${number}`,data:{doc_type:type,number,date,items}};await save(id,payload);await reload();dialog.close();draw()};
 }
 function lockScreen(){
  fc.anyCheck().catch(()=>null).then(check=>{
   const first=!check;
   app.innerHTML=`<div class="finance-page"><div class="finance-head"><button class="back" id="financeBack">← Назад</button><div><h1>Финансы</h1><p>${esc(object.name||"")}</p></div></div><section class="finance-card finance-lock"><form id="financeLock" novalidate><h2>${first?"Задайте пароль финансов":"Пароль финансов"}</h2><label>Пароль<input type="password" name="pw" autocomplete="off" required></label>${first?'<label>Повторите<input type="password" name="again" autocomplete="off" required></label>':""}<div class="finance-form-error" id="financeLockError" hidden></div><div class="actions"><button type="submit" class="primary">Открыть</button></div></form></section></div>`;
   document.getElementById("financeBack").onclick=()=>location.hash=`/objects/object/${oid}`;
   const f=document.getElementById("financeLock"),err=document.getElementById("financeLockError");f.elements.pw.focus();
   f.onsubmit=async e=>{e.preventDefault();err.hidden=true;const b=f.querySelector("button[type=submit]");b.disabled=true;
    try{await fc.unlock(f.elements.pw.value,f.elements.again?.value);await fc.sealAll().catch(e=>console.warn("Finance encryption:",e));window.irFinancePage(oid)}
    catch(x){err.textContent=String(x?.message||x);err.hidden=false;b.disabled=false}}
  })
 }
 draw();
};