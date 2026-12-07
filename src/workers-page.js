"use strict";
// «Работники» (просьба инженера 02.12.2026): список работников компании с квалификационными удостоверениями
// (сварщик, стропальщик, монтажник, крановщик…) со сроком действия и напоминанием об окончании. Хранится в общих данных
// компании (window.irCompanyData, ключ "workers"; на сервер отдаёт администратор). Изменяет администратор, видят все.
// С 02.12.2026 (инженер: «в каждый объект добавляется работник, но его можно использовать и в другом объекте», «поиск
// сделай») — раздел «Работники» в меню объекта: работник объекта — работник общего списка с номером объекта в objects;
// «Добавить работника» — поиск по общему списку или новый; «Убрать из объекта» не удаляет его из общего списка.
(()=>{
 const KINDS=["Квалификационное удостоверение","Электросварщик (НАКС)","Стропальщик","Монтажник стальных конструкций","Машинист крана (крановщик)","Газорезчик","Работы на высоте","Электробезопасность","Пожарно-технический минимум","Охрана труда","Промышленная безопасность","Водитель погрузчика"];
 const SOON=30;
 const esc=v=>String(v??"").replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
 const dmy=v=>{const s=String(v||"").slice(0,10);if(!/^\d{4}-\d{2}-\d{2}$/.test(s))return"—";const[y,m,d]=s.split("-");return d+"."+m+"."+y};
 const today=()=>new Date().toISOString().slice(0,10);
 const daysLeft=until=>{if(!/^\d{4}-\d{2}-\d{2}$/.test(String(until||"")))return Infinity;return Math.round((Date.parse(until)-Date.parse(today()))/864e5)};
 const stateOf=c=>{const d=daysLeft(c.until);return d<0?"bad":d<=SOON?"soon":"ok"};
 const uid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,7);
 // право по роли (Панель администратора → «Роли и права» → «Работники»; инженер 03.12.2026 «я сам буду права распределять»)
 const canEdit=()=>Boolean(window.irAccess?.canEdit?.("workers"));
 // свои виды удостоверений (инженер 02.12.2026 «если другое, то вписать и сохраняется то что добавил») — в списке kinds
 let mergedDup=false,savedKinds=[],savedPos=[],savedIss=[],savedTerms={},kindNames={},kindsOff=[],kindsOrder=[];
 // переименование и удаление видов удостоверений (инженер 04.12.2026 «сами удостоверения чтобы менять можно было и удалять»):
 // kind_names — старое название → новое, kinds_off — убранные из списка; сравнение без лишних пробелов, регистра и латиницы-двойника
 const kkey=s=>String(s||"").replace(/\s+/g," ").trim().toLowerCase().replace(/ё/g,"е").replace(/[aceopxykmthb]/g,c=>"асеорхукмтнв"["aceopxykmthb".indexOf(c)]);
 const kindFix=(k,names=kindNames)=>{let s=String(k||"").replace(/\s+/g," ").trim();for(let i=0;i<5;i++){const n=Object.entries(names||{}).find(([o])=>kkey(o)===kkey(s));if(!n||kkey(n[1])===kkey(s))break;s=String(n[1])}return s};
 const kindList=(base,used=[],names=kindNames,off=kindsOff)=>{const seen=new Set,out=[],offK=new Set((off||[]).map(kkey));for(const[k0,isBase]of[...base.map(k=>[k,1]),...used.map(k=>[k,0])]){const k=kindFix(k0,names),q=kkey(k);if(!k||seen.has(q)||(isBase&&offK.has(q)))continue;seen.add(q);out.push(k)}return out};
 const POS=["Монтажник","Электрогазосварщик","Стропальщик","Машинист крана","Прораб","Мастер","Инженер ПТО","Водитель"];
 async function load(){try{const v=await window.irCompanyData.get("workers",true);savedKinds=Array.isArray(v?.kinds)?v.kinds.map(String):[];savedPos=Array.isArray(v?.positions)?v.positions.map(String):[];savedIss=Array.isArray(v?.issuers)?v.issuers.map(String):[];savedTerms=v?.terms&&typeof v.terms==="object"?{...v.terms}:{};kindNames=v?.kind_names&&typeof v.kind_names==="object"?{...v.kind_names}:{};kindsOff=Array.isArray(v?.kinds_off)?v.kinds_off.map(String):[];kindsOrder=Array.isArray(v?.kinds_order)?v.kinds_order.map(String):[];const l=Array.isArray(v?.list)?v.list:[],m=l.map(oneKind);mergedDup=m.some((w,i)=>w!==l[i]);return m}catch{return[]}}
 // должности (инженер 02.12.2026 «должности пусть сохраняются и показывается выборка»)
 const posOf=list=>[...new Set([...POS,...savedPos,...list.map(w=>String(w.position||"").trim())].filter(Boolean))].sort((a,b)=>a.localeCompare(b,"ru"));
 // «Кем выдано» (инженер 03.12.2026 «поля которые вводим сами должны запоминаться») — выборка вписанного раньше
 const termsOf=list=>{const m={...savedTerms};for(const w of list)for(const c of w.certs||[]){const k=String(c.kind||"").trim();if(k&&c.term)m[k]=String(c.term)}return m};
const issOf=list=>[...new Set([...savedIss,...list.flatMap(w=>(w.certs||[]).map(c=>String(c.issuer||"").trim()))].filter(Boolean))].sort((a,b)=>a.localeCompare(b,"ru"));
 // срок действия удостоверения (инженер 03.12.2026 «Выдано Дата - Срок действия 1 год … 7 лет, бессрочно»): дата окончания —
 // от даты выдачи; старое удостоверение со своей датой окончания, не совпадающей со сроком, — пунктом «до <дата>»
 const TERMS=[[1,"1 год"],[2,"2 года"],[3,"3 года"],[4,"4 года"],[5,"5 лет"],[6,"6 лет"],[7,"7 лет"],["inf","бессрочно"]];
 const addYears=(d,n)=>{if(!/^\d{4}-\d{2}-\d{2}$/.test(String(d||"")))return"";const[y,m,dd]=d.split("-").map(Number);const t=new Date(Date.UTC(y+n,m-1,dd));if(t.getUTCMonth()!==m-1)t.setUTCDate(0);return t.toISOString().slice(0,10)};
 const termOf=c=>{if(c.term)return String(c.term);if(!c.until)return c.issued?"inf":"1";for(const[n]of TERMS)if(n!=="inf"&&addYears(c.issued,n)===c.until)return String(n);return"keep"};
 const termOpts=c=>{const t=termOf(c);return(t==="keep"?`<option value="keep" selected>до ${dmy(c.until)}</option>`:"")+TERMS.map(([n,l])=>`<option value="${n}"${String(n)===t?" selected":""}>${l}</option>`).join("")};
 const kindsOf=list=>kindList([...KINDS,...savedKinds],list.flatMap(w=>(w.certs||[]).map(c=>String(c.kind||"").trim())));
 // удостоверения, у которых срок кончился или кончается в ближайшие 30 дней
 // kinds_order — порядок видов, настроенный в «Виды удостоверений»; не настроенные — по алфавиту после них
 const kindRank=k=>{const q=kkey(kindFix(k));const i=kindsOrder.findIndex(o=>kkey(kindFix(o))===q);return i<0?1e6:i};
 const byKind=(a,b)=>kindRank(a)-kindRank(b)||kindFix(a).localeCompare(kindFix(b),"ru");
 const leftTxt=d=>d<0?"истёк "+(-d)+" дн. назад":d<=SOON?"осталось "+d+" дн.":d<=365?"ещё "+Math.max(1,Math.round(d/30))+" мес.":"больше года";
 const typoKind=k=>/\d\s*Вт(?![А-Яа-яЁё\w])/.test(String(k||""))?'<span class="workers-ct-fix" title="Похоже на опечатку: исправьте в «Виды удостоверений»">проверьте</span>':"";
 function certGroups(w){const m=new Map();for(const c of w.certs||[]){const k=kkey(kindFix(c.kind)||"Квалификационное удостоверение");const d=daysLeft(c.until),o=m.get(k);if(!o){m.set(k,{c,d,old:[]});continue}if(d>o.d||(d===o.d&&String(c.issued||"")>String(o.c.issued||""))){m.set(k,{c,d,old:[...o.old,o.c]})}else o.old.push(c)}return[...m.values()].sort((a,b)=>a.d-b.d)}
 // у работника одно удостоверение каждого вида (инженер 04.12.2026): дубли сводятся в последнее, прежние — в его историю
 function oneKind(w){const g=certGroups(w);if(g.length>=(w.certs||[]).length)return w;const keep=new Map(g.map(x=>[x.c,x.old]));return{...w,certs:(w.certs||[]).filter(c=>keep.has(c)).map(c=>{const old=keep.get(c);if(!old.length)return c;const h=[...old.flatMap(o=>[...(o.history||[]),{number:o.number||"",issuer:o.issuer||"",issued:o.issued||"",until:o.until||"",renewed:""}]),...(c.history||[])].sort((a,b)=>String(a.issued||"").localeCompare(String(b.issued||"")));return{...c,history:h}})}}
 function certTable(w){return`<div class="workers-ct-wrap"><table class="workers-ct"><thead><tr><th>Вид</th><th>№</th><th>до</th><th>Срок</th></tr></thead><tbody>${certGroups(w).sort((a,b)=>byKind(a.c.kind||"",b.c.kind||"")).map(({c,d})=>{const s=c.until?stateOf(c):"inf";return`<tr class="${s==="bad"||s==="soon"?s:""}" title="${esc([c.issuer,c.issued&&"выдано "+dmy(c.issued)].filter(Boolean).join(", "))}"><td class="k" title="${esc(kindFix(c.kind)||"Квалификационное удостоверение")}">${esc(kindFix(c.kind)||"Квалификационное удостоверение")}${typoKind(kindFix(c.kind))}</td><td class="n">${esc(c.number||"—")}</td><td class="n">${c.until?dmy(c.until):"—"}</td><td><span class="workers-ct-st ${s}">${c.until?leftTxt(d):"бессрочно"}</span></td></tr>`}).join("")}</tbody></table></div>`}
 function attention(list){const out=[];for(const w of list)for(const{c}of certGroups(w)){const s=stateOf(c);if(s!=="ok")out.push({w,c,s,d:daysLeft(c.until)})}return out.sort((a,b)=>a.d-b.d)}
 let filter="all",query="";
 const names=new Map();
 async function objName(id){if(names.has(id))return names.get(id);let n="Объект "+id;try{const o=await irProject.data.objects.get(id);n=o?.name||o?.title||n}catch{}names.set(id,n);return n}
 const inObj=(w,oid)=>!oid||(w.objects||[]).map(String).includes(String(oid));
 async function page(oid){
  oid=oid?String(oid):"";
  const app=document.getElementById("app");let all=await load(),list=all.filter(w=>inObj(w,oid));
  const ids=[...new Set(all.flatMap(w=>(w.objects||[]).map(String)))];await Promise.all(ids.map(objName));
  const others=w=>(w.objects||[]).map(String).filter(x=>x!==oid).map(x=>names.get(x)||"Объект "+x);
  const draw=()=>{
   const att=attention(list),bad=att.filter(x=>x.s==="bad").length,soon=att.length-bad;
   const q=query.trim().toLowerCase();
   const shown=list.filter(w=>(!q||[w.name,w.position,...(w.certs||[]).map(c=>c.kind+" "+c.number)].join(" ").toLowerCase().includes(q))&&(filter==="all"||certGroups(w).some(({c})=>stateOf(c)===filter))).sort((a,b)=>String(a.name).localeCompare(String(b.name),"ru"));
   const rows=shown.map(w=>`<div class="workers-row"><div><b>${esc(w.name)}</b><small>${esc(w.position||"—")}</small>${others(w).length?`<small class="workers-objs">${oid?"Также на объектах":"Объекты"}: ${esc(others(w).join(", "))}</small>`:""}</div><div class="workers-certs">${(w.certs||[]).length?certTable(w):'<span class="workers-none">Квалификационных удостоверений нет</span>'}${(w.ppe||[]).length?`<div class="workers-ppe"><span class="workers-ppe-t">Спецодежда и СИЗ</span>${(()=>{const g=new Map();for(const x of (w.ppe||[]).slice().sort((a,b)=>String(b.date||"").localeCompare(String(a.date||"")))){const k=String(x.date||"");if(!g.has(k))g.set(k,[]);g.get(k).push(`${x.item}${Number(x.qty)>1?" × "+x.qty:""}`)}return[...g].map(([d,l])=>`<div class="workers-ppe-g">${d?`<i>${esc(dmy(d))}</i>`:""}<span>${esc(l.join(", "))}</span></div>`).join("")})()}</div>`:""}</div>${canEdit()?`<div class="workers-actions"><button type="button" data-w-edit="${esc(w.id)}" title="Изменить">✎</button>${oid?`<button type="button" class="danger" data-w-out="${esc(w.id)}" title="Убрать из объекта">×</button>`:`<button type="button" class="danger" data-w-del="${esc(w.id)}" title="Удалить">×</button>`}</div>`:"<div></div>"}</div>`).join("");
   app.innerHTML=`<div class="workers-page"><div class="workers-head${oid?" obj":""}">${oid?"":'<button class="back" id="workersBack">← Назад</button>'}<div><h1>${oid?"Работники объекта":"Все работники компании"}</h1><p>${oid?"Работник добавляется из общего списка компании — его можно взять и на другой объект":"Квалификационные удостоверения и сроки действия"}</p></div>${canEdit()?'<div class="workers-head-btns"><button type="button" id="workersKinds">Виды удостоверений</button><button type="button" class="primary" id="workersAdd">＋ Добавить работника</button></div>':""}</div>
   ${att.length?`<div class="workers-alert"><b>${bad?`Просрочено удостоверений: ${bad}`:""}${bad&&soon?" · ":""}${soon?`Истекает в ближайшие ${SOON} дней: ${soon}`:""}</b><span>${att.slice(0,6).map(x=>`${esc(x.w.name)} — ${esc(x.c.kind)} ${x.s==="bad"?"просрочено":"до "+dmy(x.c.until)}`).join("; ")}${att.length>6?"…":""}</span></div>`:""}
   <div class="workers-bar"><input id="workersSearch" placeholder="Поиск: ФИО, должность, удостоверение" value="${esc(query)}"><div class="finance-chips">${[["all","Все · "+list.length],["soon","Истекают · "+soon],["bad","Просрочены · "+bad]].map(([k,t])=>`<button type="button" data-w-filter="${k}" class="${filter===k?"on":""}">${t}</button>`).join("")}</div></div>
   <section class="workers-card"><div class="workers-row workers-row-head"><span>Работник</span><span>Квалификационные удостоверения</span><span></span></div>${rows||`<div class="finance-empty">${list.length?"Никого не найдено":oid?"На объекте пока нет работников — «＋ Добавить работника»":"Работники пока не добавлены"}</div>`}</section>${dialogHtml()}${canEdit()?kindsHtml():""}${oid&&canEdit()?pickHtml():""}</div>`;
   const back=document.getElementById("workersBack");if(back)back.onclick=()=>history.length>1?history.back():location.hash="/objects";
   const s=document.getElementById("workersSearch");s.oninput=()=>{query=s.value;const pos=s.selectionStart;draw();const n=document.getElementById("workersSearch");n.focus();n.setSelectionRange(pos,pos)};
   document.querySelectorAll("[data-w-filter]").forEach(b=>b.onclick=()=>{filter=b.dataset.wFilter;draw()});
   if(!canEdit())return;
   document.getElementById("workersAdd").onclick=()=>oid?pick():edit(null);
   document.getElementById("workersKinds").onclick=kinds;
   document.querySelectorAll("[data-w-out]").forEach(b=>b.onclick=async()=>{const w=all.find(x=>x.id===b.dataset.wOut);if(!w||!await irConfirm(`Убрать «${w.name}» из этого объекта? В общем списке работников он останется.`))return;w.objects=(w.objects||[]).map(String).filter(x=>x!==oid);await store();draw()});
   document.querySelectorAll("[data-w-edit]").forEach(b=>b.onclick=()=>edit(list.find(w=>w.id===b.dataset.wEdit)));
   document.querySelectorAll("[data-w-del]").forEach(b=>b.onclick=async()=>{const w=list.find(x=>x.id===b.dataset.wDel);if(!w||!await irConfirm(`Удалить работника «${w.name}» вместе с его удостоверениями?`))return;all=all.filter(x=>x!==w);await store();draw()});
  };
  const store=async()=>{savedKinds=kindsOf(all).filter(k=>!KINDS.includes(k));savedPos=posOf(all).filter(k=>!POS.includes(k));savedIss=issOf(all);savedTerms=termsOf(all);await window.irCompanyData.set("workers",{list:all,kinds:savedKinds,positions:savedPos,issuers:savedIss,terms:savedTerms,kind_names:kindNames,kinds_off:kindsOff,kinds_order:kindsOrder,at:new Date().toISOString()});list=all.filter(w=>inObj(w,oid));paintBadge()};
  if(mergedDup&&canEdit()){mergedDup=false;store().catch(()=>{})}
  const kindsHtml=()=>`<dialog id="kindsDialog" class="finance-dialog workers-kinds-dialog"><form id="kindsForm" novalidate><div class="finance-form-head"><div><h2>Виды удостоверений</h2><p>Исправьте название — оно поменяется у всех работников. Одинаковые названия объединятся в одно. Стрелками ↑↓ задайте порядок — в нём удостоверения показываются у работников.</p></div><button type="button" class="finance-x" id="kindsX">×</button></div><div id="kindsList" class="workers-kinds-list"></div><div class="finance-form-error" id="kindsErr" hidden></div><div class="actions"><button type="button" id="kindsCancel">Отмена</button><button type="submit" class="primary">Сохранить</button></div></form></dialog>`;
  function kinds(){
   const d=document.getElementById("kindsDialog"),f=document.getElementById("kindsForm"),box=document.getElementById("kindsList"),err=document.getElementById("kindsErr");
   const used=k=>all.reduce((n,w)=>n+(w.certs||[]).filter(c=>kkey(c.kind)===kkey(k)).length,0);
   err.hidden=true;
   box.innerHTML=kindsOf(all).sort(byKind).map(k=>{const n=used(k);return`<div class="workers-kind-row" data-k="${esc(k)}"><span class="workers-kind-move"><button type="button" data-mv="-1" title="Выше">↑</button><button type="button" data-mv="1" title="Ниже">↓</button></span><input value="${esc(k)}"><small>${n?"у работников: "+n:"не используется"}</small><button type="button" class="finance-item-remove" title="Удалить вид">×</button></div>`}).join("");
   box.querySelectorAll("[data-mv]").forEach(b=>b.onclick=()=>{const row=b.closest(".workers-kind-row"),up=b.dataset.mv==="-1";let t=up?row.previousElementSibling:row.nextElementSibling;while(t&&t.hidden)t=up?t.previousElementSibling:t.nextElementSibling;if(!t)return;up?t.before(row):t.after(row);b.focus()});
   box.querySelectorAll(".finance-item-remove").forEach(b=>b.onclick=async()=>{const row=b.closest(".workers-kind-row"),k=row.dataset.k,n=used(k);if(n&&!await irConfirm(`Вид «${k}» есть у работников: ${n} удостоверений. Удалить вид вместе с этими удостоверениями? Это случится после «Сохранить».`))return;row.hidden=true;row.dataset.off="1"});
   document.getElementById("kindsX").onclick=document.getElementById("kindsCancel").onclick=()=>d.close();
   f.onsubmit=async e=>{e.preventDefault();err.hidden=true;const rows=[...box.querySelectorAll(".workers-kind-row")];
    if(rows.some(r=>!r.dataset.off&&!r.querySelector("input").value.trim())){err.textContent="Название вида не может быть пустым — для удаления нажмите ×.";err.hidden=false;return}
    const names={...kindNames},off=[...kindsOff],terms={...savedTerms};let lst=all.map(w=>({...w,certs:(w.certs||[]).map(c=>({...c}))}));
    for(const r of rows){const old=r.dataset.k,nw=r.querySelector("input").value.replace(/\s+/g," ").trim();
     if(r.dataset.off){off.push(old);for(const[o,v]of Object.entries(names))if(kkey(v)===kkey(old))off.push(o);lst=lst.map(w=>({...w,certs:w.certs.filter(c=>kkey(kindFix(c.kind,names))!==kkey(old))}));continue}
     if(nw===old)continue;
     names[old]=nw;for(const[o,v]of Object.entries(names))if(kkey(v)===kkey(old))names[o]=nw;
     for(const w of lst)for(const c of w.certs)if(kkey(c.kind)===kkey(old))c.kind=nw;
     if(terms[old]&&!terms[nw])terms[nw]=terms[old];delete terms[old];
     for(let i=off.length-1;i>=0;i--)if(kkey(off[i])===kkey(nw))off.splice(i,1)}
    const order=rows.filter(r=>!r.dataset.off).map(r=>r.querySelector("input").value.replace(/\s+/g," ").trim()).filter((k,i,a)=>a.findIndex(x=>kkey(x)===kkey(k))===i);
    try{const prev=[all,kindNames,kindsOff,savedTerms,kindsOrder];all=lst;kindNames=names;kindsOff=[...new Set(off)];savedTerms=terms;kindsOrder=order;
     try{await store()}catch(x){[all,kindNames,kindsOff,savedTerms,kindsOrder]=prev;throw x}
     savedKinds=savedKinds.filter(k=>!kindsOff.some(o=>kkey(o)===kkey(k)));d.close();draw()}catch(x){err.textContent=(typeof irErrText==="function"?irErrText(x):String(x?.message||x));err.hidden=false}};
   d.showModal()
  }
  const pickHtml=()=>`<dialog id="workerPick" class="finance-dialog workers-dialog"><div class="finance-form-head"><div><h2>Добавить работника на объект</h2><p>Найдите в общем списке компании или создайте нового</p></div><button type="button" class="finance-x" id="pickX">×</button></div><input id="pickSearch" class="workers-pick-search" placeholder="Поиск: ФИО, должность, удостоверение"><div id="pickList" class="workers-pick-list"></div><div class="actions"><button type="button" id="pickNew">＋ Новый работник</button><button type="button" class="primary" id="pickDone">Готово</button></div></dialog>`;
  function pick(){
   const d=document.getElementById("workerPick"),s=document.getElementById("pickSearch"),box=document.getElementById("pickList");
   const paint=()=>{const q=s.value.trim().toLowerCase(),rest=all.filter(w=>!inObj(w,oid)&&(!q||[w.name,w.position,...(w.certs||[]).map(c=>c.kind+" "+c.number)].join(" ").toLowerCase().includes(q))).sort((a,b)=>String(a.name).localeCompare(String(b.name),"ru"));
    box.innerHTML=rest.length?rest.slice(0,100).map(w=>`<div class="workers-pick-row"><div><b>${esc(w.name)}</b><small>${esc([w.position,(w.certs||[]).map(c=>c.kind).join(", "),others(w).length?"объекты: "+others(w).join(", "):""].filter(Boolean).join(" · ")||"—")}</small></div><button type="button" data-pick="${esc(w.id)}">Добавить</button></div>`).join(""):`<div class="finance-empty">${all.length>list.length?"Никого не найдено":"В общем списке нет других работников — создайте нового"}</div>`;
    box.querySelectorAll("[data-pick]").forEach(b=>b.onclick=async()=>{const w=all.find(x=>x.id===b.dataset.pick);if(!w)return;w.objects=[...new Set([...(w.objects||[]).map(String),oid])];await store();paint()})};
   s.value="";s.oninput=paint;paint();
   document.getElementById("pickX").onclick=document.getElementById("pickDone").onclick=()=>{d.close();draw()};
   document.getElementById("pickNew").onclick=()=>{d.close();edit(null)};
   d.showModal();s.focus()
  }
  const dialogHtml=()=>canEdit()?`<dialog id="workerDialog" class="finance-dialog workers-dialog"><form id="workerForm" novalidate><div class="finance-form-head"><div><h2 id="workerTitle">Работник</h2><p>ФИО, должность и квалификационные удостоверения</p></div><button type="button" class="finance-x" id="workerX">×</button></div><div class="finance-rate-grid"><label>ФИО<input name="name" required placeholder="Фамилия Имя Отчество"></label><label>Должность<input name="position" list="workerPositions" autocomplete="off" placeholder="Выберите или впишите"><datalist id="workerPositions"></datalist><datalist id="workerIssuers"></datalist></label></div><div class="finance-doc-items-head"><div><b>Квалификационные удостоверения</b><span>Вид, номер, кем выдано, срок действия</span></div><button type="button" id="workerAddCert">＋ Квалификационное удостоверение</button></div><div id="workerCerts" class="workers-cert-list"></div><div class="finance-form-error" id="workerError" hidden></div><div class="actions"><button type="button" id="workerCancel">Отмена</button><button type="submit" class="primary">Сохранить</button></div></form></dialog>`:"";
  const certRow=(c={},taken=new Set)=>{const ks=kindsOf(all).sort(byKind),k0=kindFix(c.kind)||ks.find(k=>!taken.has(kkey(k)))||"",oth=!ks.some(k=>kkey(k)===kkey(k0));return`<div class="workers-cert-row" data-id="${esc(c.id||uid())}"><label class="workers-cert-kind" title="${esc(k0)}">Вид<select name="kindPick" title="${esc(k0)}">${ks.map(k=>`<option${kkey(k)===kkey(k0)?" selected":""}>${esc(k)}</option>`).join("")}<option value="__other"${oth?" selected":""}>Другое — вписать…</option></select><input name="kind" value="${esc(k0)}" placeholder="Впишите вид удостоверения"${oth?"":" hidden"}></label><label>№<input name="number" value="${esc(c.number||"")}"></label><label>Кем выдано<input name="issuer" list="workerIssuers" autocomplete="off" placeholder="Выберите или впишите" value="${esc(c.issuer||"")}"></label><label>Выдано<input type="date" name="issued" value="${esc(c.issued||"")}"></label><label>Срок действия<select name="term">${termOpts(c.id?c:{term:termsOf(all)[c.kind||KINDS[0]]||""})}</select><input type="hidden" name="until" value="${esc(c.until||"")}"></label><label class="workers-renew" title="Продлить по сроку действия: новая дата выдачи — день окончания прежнего (если он уже прошёл — сегодня), прежнее удостоверение сохранится в истории"><input type="checkbox" name="renew"${c.id&&c.issued?"":" disabled"}>Продлить</label><button type="button" class="finance-item-remove" title="Удалить">×</button>${(c.history||[]).length?`<small class="workers-cert-hist">Прежние: ${c.history.slice(-3).reverse().map(h=>`${h.number?"№ "+esc(h.number)+", ":""}${dmy(h.issued)}${h.until?" – "+dmy(h.until):""}`).join("; ")}${c.history.length>3?` и ещё ${c.history.length-3}`:""}</small>`:""}</div>`}
  function edit(w){
   const d=document.getElementById("workerDialog"),f=document.getElementById("workerForm"),box=document.getElementById("workerCerts"),err=document.getElementById("workerError");
   f.reset();err.hidden=true;document.getElementById("workerTitle").textContent=w?"Изменить работника":"Новый работник";
   for(const k of["name","position"])f.elements[k].value=w?.[k]||"";document.getElementById("workerPositions").innerHTML=posOf(all).map(p=>`<option value="${esc(p)}">`).join("");document.getElementById("workerIssuers").innerHTML=issOf(all).map(p=>`<option value="${esc(p)}">`).join("");
   box.innerHTML=(w?.certs||[]).map(certRow).join("");
   const usedKinds=skip=>new Set([...box.querySelectorAll(".workers-cert-row")].filter(r=>r!==skip).map(r=>kkey(kindFix(r.querySelector('[name="kind"]').value.trim()))).filter(Boolean));
   const syncKinds=()=>box.querySelectorAll(".workers-cert-row").forEach(r=>{const u=usedKinds(r);r.querySelectorAll('[name="kindPick"] option').forEach(o=>{if(o.value==="__other")return;const t=u.has(kkey(o.value));o.disabled=t;o.title=t?"Уже есть у работника — измените его":""})});
   const bindRows=()=>{box.querySelectorAll(".finance-item-remove").forEach(b=>b.onclick=async()=>{const row=b.closest(".workers-cert-row"),old=(w?.certs||[]).find(c=>c.id===row.dataset.id);if(old){if(!await irConfirm(`Удалить сохранённое удостоверение «${old.kind||""}»${old.number?" № "+old.number:""}? Оно удалится после «Сохранить».`))return}row.remove();syncKinds()});box.querySelectorAll('[name="kindPick"]').forEach(sel=>{const inp=sel.parentElement.querySelector('[name="kind"]');const ts=sel.closest(".workers-cert-row").querySelector('[name="term"]'),fit=()=>{const t=termsOf(all)[inp.value.trim()];if(t&&ts&&ts.value!=="keep"&&[...ts.options].some(o=>o.value===t))ts.value=t};const tip=()=>{const t=inp.value.trim();sel.title=inp.title=sel.parentElement.title=t};sel.onchange=()=>{if(sel.value==="__other"){inp.value="";inp.hidden=false;inp.focus()}else{inp.value=sel.value;inp.hidden=true;fit()}tip()};inp.oninput=tip;inp.onchange=()=>{tip();fit();syncKinds()};const ch=sel.onchange;sel.onchange=()=>{ch();syncKinds()}});syncKinds();box.querySelectorAll('[name="renew"]').forEach(cb=>{const row=cb.closest(".workers-cert-row"),iss=row.querySelector('[name="issued"]'),ts=row.querySelector('[name="term"]'),un=row.querySelector('[name="until"]');cb.onchange=()=>{if(cb.checked){row.dataset.prev=JSON.stringify({issued:iss.value,term:ts.value,until:un.value});const t=today(),u=un.value;iss.value=u&&u>t?u:t;if(ts.value==="keep"){const k=row.querySelector('[name="kind"]').value.trim(),m=termsOf(all)[k],y=Math.round((new Date(u)-new Date(JSON.parse(row.dataset.prev).issued))/31557600000);ts.value=m||String(y>=1&&y<=7?y:1)}row.classList.add("renewing")}else if(row.dataset.prev){const p=JSON.parse(row.dataset.prev);iss.value=p.issued;ts.value=p.term;un.value=p.until;delete row.dataset.prev;row.classList.remove("renewing")}}})};
   bindRows();
   document.getElementById("workerAddCert").onclick=()=>{const t=usedKinds(null);box.insertAdjacentHTML("beforeend",certRow({},t));bindRows();const r=box.lastElementChild,i=r.querySelector('[name="kind"]');(i.hidden?r.querySelector('[name="number"]'):i).focus()};
   document.getElementById("workerX").onclick=document.getElementById("workerCancel").onclick=()=>d.close();
   f.onsubmit=async e=>{e.preventDefault();err.hidden=true;const name=String(f.elements.name.value||"").trim();if(!name){err.textContent="Укажите ФИО.";err.hidden=false;return}
    const certs=[...box.querySelectorAll(".workers-cert-row")].map(r=>{const g=k=>String(r.querySelector(`[name="${k}"]`).value||"").trim();const old=(w?.certs||[]).find(c=>c.id===r.dataset.id);const term=g("term"),issued=g("issued"),until=term==="keep"?g("until"):term==="inf"?"":addYears(issued,Number(term));const ren=r.querySelector('[name="renew"]')?.checked&&old,hist=[...(old?.history||[]),...(ren?[{number:old.number||"",issuer:old.issuer||"",issued:old.issued||"",until:old.until||"",renewed:today()}]:[])];return{id:r.dataset.id,kind:g("kind"),number:g("number"),issuer:g("issuer"),issued,until,term:term==="keep"?"":term,...(old?.exp?{exp:old.exp}:{}),...(hist.length?{history:hist}:{})}}).filter(c=>c.kind||c.number||c.issued||c.until);
    const noDate=certs.find(c=>c.term&&c.term!=="inf"&&!c.issued);if(noDate){err.textContent="Укажите дату выдачи — от неё считается срок действия.";err.hidden=false;return}
    const bad=certs.find(c=>!c.kind);if(bad){err.textContent="Укажите вид каждого удостоверения.";err.hidden=false;return}
    const seenK=new Set,dup=certs.find(c=>{const q=kkey(kindFix(c.kind));if(seenK.has(q))return true;seenK.add(q)});if(dup){err.textContent=`Удостоверение «${kindFix(dup.kind)}» уже есть у работника — у каждого вида только одно. Измените существующее (для нового срока — «Продлить»), а лишнюю строку удалите.`;err.hidden=false;return}
    const rec={id:w?.id||uid(),objects:w?(w.objects||[]):oid?[oid]:[],name,position:String(f.elements.position.value||"").trim(),iin:w?.iin||"",phone:w?.phone||"",certs,ppe:w?.ppe||[]};
    try{all=w?all.map(x=>x===w?rec:x):[...all,rec];await store();d.close();draw()}catch(x){err.textContent=(typeof irErrText==="function"?irErrText(x):String(x?.message||x));err.hidden=false}};
   d.showModal()
  }
  draw()
 }
 // значок «Работники» в верхней полосе: число просроченных и истекающих удостоверений; раз в день — напоминание
 async function paintBadge(){
  const list=await load(),att=attention(list),docs=new Set([document]);try{docs.add(window.top.document)}catch{}
  for(const doc of docs)doc.querySelectorAll('[data-link="workers"]').forEach(b=>{let i=b.querySelector(".program-link-count");if(!att.length){i?.remove();b.title="Работники";return}if(!i){i=doc.createElement("i");i.className="program-link-count";b.appendChild(i)}i.textContent=String(att.length);b.title=`Работники: удостоверений просрочено или истекает — ${att.length}`});
  return att
 }
 async function remind(){
  const att=await paintBadge();if(!att.length)return;
  const key="ir-workers-remind",day=today();try{if(localStorage.getItem(key)===day)return;localStorage.setItem(key,day)}catch{return}
  let doc=document;try{doc=window.top.document||document}catch{}
  const d=doc.createElement("dialog");d.className="finance-dialog workers-remind";
  d.innerHTML=`<div class="finance-form-head"><div><h2>Квалификационные удостоверения работников</h2><p>Просрочены или истекают в ближайшие ${SOON} дней</p></div></div><div class="workers-remind-list">${att.slice(0,12).map(x=>`<div class="${x.s}"><b>${esc(x.w.name)}</b> — ${esc(x.c.kind)}: ${x.s==="bad"?"просрочено с "+dmy(x.c.until):"до "+dmy(x.c.until)+" (осталось "+x.d+" дн.)"}</div>`).join("")}${att.length>12?`<div>…и ещё ${att.length-12}</div>`:""}</div><div class="actions"><button type="button" data-a="later">Позже</button><button type="button" class="primary" data-a="open">Открыть «Работники»</button></div>`;
  doc.body.appendChild(d);d.querySelector('[data-a="later"]').onclick=()=>{d.close();d.remove()};d.querySelector('[data-a="open"]').onclick=()=>{d.close();d.remove();location.hash="/workers"};d.showModal()
 }
 window.irWorkersPage=page;
 window.irWorkers={load,attention,paintBadge,fixKinds:(base,used,v)=>kindList(base,used||[],v?.kind_names||{},v?.kinds_off||[])};
 window.addEventListener("ir-company-data-changed",()=>{paintBadge();const m=location.hash.match(/^#\/objects\/object\/(\d+)\/workers$/);if(location.hash==="#/workers")page();else if(m)page(m[1])});
 setTimeout(()=>{remind().catch(()=>{})},8000);
})();
