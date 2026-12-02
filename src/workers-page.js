"use strict";
// «Работники» (просьба инженера 02.12.2026): список работников компании с квалификационными удостоверениями
// (сварщик, стропальщик, монтажник, крановщик…) со сроком действия и напоминанием об окончании. Хранится в общих данных
// компании (window.irCompanyData, ключ "workers"; на сервер отдаёт администратор). Изменяет администратор, видят все.
(()=>{
 const KINDS=["Электросварщик (НАКС)","Стропальщик","Монтажник стальных конструкций","Машинист крана (крановщик)","Газорезчик","Работы на высоте","Электробезопасность","Пожарно-технический минимум","Охрана труда","Промышленная безопасность","Водитель погрузчика","Другое"];
 const SOON=30;
 const esc=v=>String(v??"").replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
 const dmy=v=>{const s=String(v||"").slice(0,10);if(!/^\d{4}-\d{2}-\d{2}$/.test(s))return"—";const[y,m,d]=s.split("-");return d+"."+m+"."+y};
 const today=()=>new Date().toISOString().slice(0,10);
 const daysLeft=until=>{if(!/^\d{4}-\d{2}-\d{2}$/.test(String(until||"")))return Infinity;return Math.round((Date.parse(until)-Date.parse(today()))/864e5)};
 const stateOf=c=>{const d=daysLeft(c.until);return d<0?"bad":d<=SOON?"soon":"ok"};
 const uid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,7);
 const canEdit=()=>window.irAccess?.role?.()==="admin";
 async function load(){try{const v=await window.irCompanyData.get("workers",true);return Array.isArray(v?.list)?v.list:[]}catch{return[]}}
 // удостоверения, у которых срок кончился или кончается в ближайшие 30 дней
 function attention(list){const out=[];for(const w of list)for(const c of w.certs||[]){const s=stateOf(c);if(s!=="ok")out.push({w,c,s,d:daysLeft(c.until)})}return out.sort((a,b)=>a.d-b.d)}
 let filter="all",query="";
 async function page(){
  const app=document.getElementById("app");let list=await load();
  const draw=()=>{
   const att=attention(list),bad=att.filter(x=>x.s==="bad").length,soon=att.length-bad;
   const q=query.trim().toLowerCase();
   const shown=list.filter(w=>(!q||[w.name,w.position,w.phone,...(w.certs||[]).map(c=>c.kind+" "+c.number)].join(" ").toLowerCase().includes(q))&&(filter==="all"||(w.certs||[]).some(c=>stateOf(c)===filter))).sort((a,b)=>String(a.name).localeCompare(String(b.name),"ru"));
   const rows=shown.map(w=>`<div class="workers-row"><div><b>${esc(w.name)}</b><small>${esc([w.position,w.phone].filter(Boolean).join(" · ")||"—")}</small></div><div class="workers-certs">${(w.certs||[]).length?(w.certs||[]).slice().sort((a,b)=>daysLeft(a.until)-daysLeft(b.until)).map(c=>{const s=stateOf(c),d=daysLeft(c.until);return`<span class="workers-cert ${s}" title="${esc([c.number&&"№ "+c.number,c.issuer,c.issued&&"выдано "+dmy(c.issued)].filter(Boolean).join(", "))}"><b>${esc(c.kind||"Удостоверение")}</b> ${c.until?(s==="bad"?"просрочено с "+dmy(c.until):"до "+dmy(c.until)+(s==="soon"?` · осталось ${d} дн.`:"")):"бессрочно"}</span>`}).join(""):'<span class="workers-none">Удостоверений нет</span>'}</div>${canEdit()?`<div class="workers-actions"><button type="button" data-w-edit="${esc(w.id)}" title="Изменить">✎</button><button type="button" class="danger" data-w-del="${esc(w.id)}" title="Удалить">×</button></div>`:"<div></div>"}</div>`).join("");
   app.innerHTML=`<div class="workers-page"><div class="workers-head"><button class="back" id="workersBack">← Назад</button><div><h1>Работники</h1><p>Квалификационные удостоверения и сроки действия</p></div>${canEdit()?'<button type="button" class="primary" id="workersAdd">＋ Добавить работника</button>':""}</div>
   ${att.length?`<div class="workers-alert"><b>${bad?`Просрочено удостоверений: ${bad}`:""}${bad&&soon?" · ":""}${soon?`Истекает в ближайшие ${SOON} дней: ${soon}`:""}</b><span>${att.slice(0,6).map(x=>`${esc(x.w.name)} — ${esc(x.c.kind)} ${x.s==="bad"?"просрочено":"до "+dmy(x.c.until)}`).join("; ")}${att.length>6?"…":""}</span></div>`:""}
   <div class="workers-bar"><input id="workersSearch" placeholder="Поиск: ФИО, должность, удостоверение" value="${esc(query)}"><div class="finance-chips">${[["all","Все · "+list.length],["soon","Истекают · "+soon],["bad","Просрочены · "+bad]].map(([k,t])=>`<button type="button" data-w-filter="${k}" class="${filter===k?"on":""}">${t}</button>`).join("")}</div></div>
   <section class="workers-card"><div class="workers-row workers-row-head"><span>Работник</span><span>Удостоверения</span><span></span></div>${rows||`<div class="finance-empty">${list.length?"Никого не найдено":"Работники пока не добавлены"}</div>`}</section>${dialogHtml()}</div>`;
   document.getElementById("workersBack").onclick=()=>history.length>1?history.back():location.hash="/objects";
   const s=document.getElementById("workersSearch");s.oninput=()=>{query=s.value;const pos=s.selectionStart;draw();const n=document.getElementById("workersSearch");n.focus();n.setSelectionRange(pos,pos)};
   document.querySelectorAll("[data-w-filter]").forEach(b=>b.onclick=()=>{filter=b.dataset.wFilter;draw()});
   if(!canEdit())return;
   document.getElementById("workersAdd").onclick=()=>edit(null);
   document.querySelectorAll("[data-w-edit]").forEach(b=>b.onclick=()=>edit(list.find(w=>w.id===b.dataset.wEdit)));
   document.querySelectorAll("[data-w-del]").forEach(b=>b.onclick=async()=>{const w=list.find(x=>x.id===b.dataset.wDel);if(!w||!confirm(`Удалить работника «${w.name}» вместе с его удостоверениями?`))return;list=list.filter(x=>x!==w);await store();draw()});
  };
  const store=async()=>{await window.irCompanyData.set("workers",{list,at:new Date().toISOString()});paintBadge()};
  const dialogHtml=()=>canEdit()?`<dialog id="workerDialog" class="finance-dialog workers-dialog"><form id="workerForm" novalidate><div class="finance-form-head"><div><h2 id="workerTitle">Работник</h2><p>ФИО, должность и квалификационные удостоверения</p></div><button type="button" class="finance-x" id="workerX">×</button></div><datalist id="workerKinds">${KINDS.map(k=>`<option value="${esc(k)}">`).join("")}</datalist><div class="finance-rate-grid"><label>ФИО<input name="name" required placeholder="Фамилия Имя Отчество"></label><label>Должность<input name="position" placeholder="Монтажник, сварщик…"></label><label>ИИН<input name="iin" inputmode="numeric" maxlength="12" placeholder="12 цифр"></label><label>Телефон<input name="phone" placeholder="+7 …"></label></div><div class="finance-doc-items-head"><div><b>Удостоверения</b><span>Вид, номер, кем выдано, срок действия</span></div><button type="button" id="workerAddCert">＋ Добавить удостоверение</button></div><div id="workerCerts" class="workers-cert-list"></div><div class="finance-form-error" id="workerError" hidden></div><div class="actions"><button type="button" id="workerCancel">Отмена</button><button type="submit" class="primary">Сохранить</button></div></form></dialog>`:"";
  const certRow=(c={})=>`<div class="workers-cert-row" data-id="${esc(c.id||uid())}"><label>Вид<input name="kind" list="workerKinds" value="${esc(c.kind||"")}" placeholder="Например: Стропальщик"></label><label>№<input name="number" value="${esc(c.number||"")}"></label><label>Кем выдано<input name="issuer" value="${esc(c.issuer||"")}"></label><label>Выдано<input type="date" name="issued" value="${esc(c.issued||"")}"></label><label>Действует до<input type="date" name="until" value="${esc(c.until||"")}"></label><button type="button" class="finance-item-remove" title="Удалить">×</button></div>`;
  function edit(w){
   const d=document.getElementById("workerDialog"),f=document.getElementById("workerForm"),box=document.getElementById("workerCerts"),err=document.getElementById("workerError");
   f.reset();err.hidden=true;document.getElementById("workerTitle").textContent=w?"Изменить работника":"Новый работник";
   for(const k of["name","position","iin","phone"])f.elements[k].value=w?.[k]||"";
   box.innerHTML=(w?.certs||[]).map(certRow).join("");
   const bindRows=()=>box.querySelectorAll(".finance-item-remove").forEach(b=>b.onclick=()=>b.closest(".workers-cert-row").remove());
   bindRows();
   document.getElementById("workerAddCert").onclick=()=>{box.insertAdjacentHTML("beforeend",certRow());bindRows();box.lastElementChild.querySelector("input").focus()};
   document.getElementById("workerX").onclick=document.getElementById("workerCancel").onclick=()=>d.close();
   f.onsubmit=async e=>{e.preventDefault();err.hidden=true;const name=String(f.elements.name.value||"").trim();if(!name){err.textContent="Укажите ФИО.";err.hidden=false;return}
    const certs=[...box.querySelectorAll(".workers-cert-row")].map(r=>{const g=k=>String(r.querySelector(`[name="${k}"]`).value||"").trim();return{id:r.dataset.id,kind:g("kind"),number:g("number"),issuer:g("issuer"),issued:g("issued"),until:g("until")}}).filter(c=>c.kind||c.number||c.until);
    const bad=certs.find(c=>!c.kind);if(bad){err.textContent="Укажите вид каждого удостоверения.";err.hidden=false;return}
    const rec={id:w?.id||uid(),name,position:String(f.elements.position.value||"").trim(),iin:String(f.elements.iin.value||"").replace(/\D/g,""),phone:String(f.elements.phone.value||"").trim(),certs};
    try{list=w?list.map(x=>x===w?rec:x):[...list,rec];await store();d.close();draw()}catch(x){err.textContent=String(x?.message||x);err.hidden=false}};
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
  d.innerHTML=`<div class="finance-form-head"><div><h2>Удостоверения работников</h2><p>Просрочены или истекают в ближайшие ${SOON} дней</p></div></div><div class="workers-remind-list">${att.slice(0,12).map(x=>`<div class="${x.s}"><b>${esc(x.w.name)}</b> — ${esc(x.c.kind)}: ${x.s==="bad"?"просрочено с "+dmy(x.c.until):"до "+dmy(x.c.until)+" (осталось "+x.d+" дн.)"}</div>`).join("")}${att.length>12?`<div>…и ещё ${att.length-12}</div>`:""}</div><div class="actions"><button type="button" data-a="later">Позже</button><button type="button" class="primary" data-a="open">Открыть «Работники»</button></div>`;
  doc.body.appendChild(d);d.querySelector('[data-a="later"]').onclick=()=>{d.close();d.remove()};d.querySelector('[data-a="open"]').onclick=()=>{d.close();d.remove();location.hash="/workers"};d.showModal()
 }
 window.irWorkersPage=page;
 window.irWorkers={load,attention,paintBadge};
 window.addEventListener("ir-company-data-changed",()=>{paintBadge();if(location.hash==="#/workers")page()});
 setTimeout(()=>{remind().catch(()=>{})},8000);
})();
