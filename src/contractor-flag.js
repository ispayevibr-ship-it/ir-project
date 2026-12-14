"use strict";
/*
 * IR Project: «Под флагом генподрядчика» — one setting of the object (the engineer, 11.12.2026 «на всем объекте сделать
 * под флагом генподрядчика … или лучше сделать выборку какие разделы от генподрядчика, тогда и схемы и все остальное
 * где уже стоит от генподрядчика можно убрать»; «и чат также будет»).
 *
 * Kept in the object's «object-meta» as the record `contractor_flag`: data {on: true|false, parts: {report, scheme,
 * daily, schedule, chat, finance}}. Only outputs and what is shown publicly change: inside the program everything stays
 * our company's (the engineer, 11.12.2026 «только в выгрузках и что публично показывается … внутри программы все остается фирмы»). When `on`, every chosen part shows the general contractor's name and logo instead of ours
 * (the object card's «Генподрядчик» and its logo `general_contractor_logo`). The separate boxes of the exports are gone:
 * they follow this setting. Set in the object's card (src/app.js, the form «Редактирование объекта»).
 * The subcontractor (`data.sub` {name, logo}) is filled in by the engineer himself — we work for him as sub-subcontractor
 * (the engineer, 14.12.2026 «я сам данные заполняю, мы субсубподрядчик»): under the flag the report's header shows
 * Заказчик, Генподрядчик and this Субподрядчик; our own company never stands there.
 */
(function(){
 const PARTS=[
  {key:"report",name:"Отчёт объекта (выгрузка HTML / PDF / ссылка)"},
  {key:"scheme",name:"Монтажная схема (выгрузка и ссылка)"},
  {key:"daily",name:"Ежедневные отчёты (выгрузка)"},
  {key:"schedule",name:"График работ (HTML, PDF, Excel)"},
  {key:"chat",name:"Чат объекта в телефоне"},
  {key:"finance",name:"Финансы (выгрузка отчёта)"}
 ];
 const TYPE="contractor_flag";
 const allOn=()=>Object.fromEntries(PARTS.map(p=>[p.key,true]));
 const api=id=>window.irProject.data.forObject(id).section("object-meta");
 async function record(id){
  try{const rows=await api(id).list();return(Array.isArray(rows)?rows:[]).find(r=>r&&r.record_type===TYPE)||null}catch(_e){return null}
 }
 // The flag the scheme export had remembered on this computer before (localStorage, 19.11.2026): until the object has
 // its own setting it stays — for the scheme only — so the scheme's link does not change by itself.
 const oldScheme=id=>{try{return localStorage.getItem("irSchemeUnderContractor:"+String(id||""))==="1"}catch(_e){return false}};
 const subOf=x=>({name:String(x&&x.name||"").trim(),logo:String(x&&x.logo||"")});
 async function read(id){
  const r=await record(id),d=r&&r.data||null;
  if(!d){const old=oldScheme(id);return{on:old,parts:old?Object.fromEntries(PARTS.map(p=>[p.key,p.key==="scheme"])):allOn(),sub:{name:"",logo:""},saved:false}}
  const parts={};for(const p of PARTS)parts[p.key]=!d.parts||d.parts[p.key]!==false;
  return{on:d.on===true,parts,sub:subOf(d.sub),saved:true}
 }
 async function save(id,state){
  const parts={};for(const p of PARTS)parts[p.key]=!!(state&&state.parts&&state.parts[p.key]);
  const cur=await record(id);
  // the subcontractor stays as it was when the form did not send it
  const sub=state&&state.sub?subOf(state.sub):subOf(cur&&cur.data&&cur.data.sub);
  const payload={record_type:TYPE,title:"Под флагом генподрядчика",data:{entity_type:TYPE,on:!!(state&&state.on),parts,sub}};
  const oldLogo=String(cur&&cur.data&&cur.data.sub&&cur.data.sub.logo||"");
  const saved=cur?await api(id).update(cur.id,payload):await api(id).create(payload);
  if(oldLogo&&oldLogo!==sub.logo)try{await window.irProject.images.remove(oldLogo)}catch(_e){}
  try{localStorage.removeItem("irSchemeUnderContractor:"+String(id||""))}catch(_e){}
  try{window.dispatchEvent(new CustomEvent("ir-contractor-flag-changed",{detail:{objectId:String(id),state:payload.data}}))}catch(_e){}
  return saved
 }
 // The general contractor for this part of the object: {name, logoPath} — or null (the part goes under our company).
 async function forPart(id,part){
  if(id==null||id==="")return null;
  try{
   const st=await read(id);if(!st.on||!st.parts[part])return null;
   const o=await window.irProject.data.objects.get(id),name=String(o&&o.general_contractor||"").trim();if(!name)return null;
   const rows=await api(id).list().catch(()=>[]);
   const logo=(Array.isArray(rows)?rows:[]).find(r=>r&&r.record_type==="general_contractor_logo");
   return{name,logoPath:String(logo&&logo.data&&logo.data.file_path||"")}
  }catch(_e){return null}
 }
 const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
 // The block of the object's form: one box and, when it is on, the list of parts (all on by default).
 function formHtml(){
  return'<div class="ir-gc-flag" id="irGcFlag"><label class="ir-gc-flag-main"><input type="checkbox" data-gc-on><span><strong>Под флагом генподрядчика</strong><small>Выбранные разделы выгружаются с названием и логотипом генподрядчика вместо нашей компании.</small></span></label>'+
   '<div class="ir-gc-flag-parts" data-gc-parts hidden>'+PARTS.map(p=>'<label><input type="checkbox" data-gc-part="'+p.key+'"><span>'+esc(p.name)+'</span></label>').join("")+'</div>'+
   '<p class="ir-gc-flag-note" data-gc-note hidden>Укажите генподрядчика выше — без него разделы остаются от нашей компании.</p>'+
   '<div class="ir-gc-flag-sub" data-gc-sub hidden><div class="ir-gc-flag-sub-title">Субподрядчик<small>В отчёте — рядом с заказчиком и генподрядчиком</small></div>'+
   '<div class="ir-gc-flag-sub-grid"><span class="ir-gc-flag-sub-lbl">Название</span><input type="text" data-gc-sub-name placeholder="ТОО «…»" autocomplete="off">'+
   '<span class="ir-gc-flag-sub-lbl">Логотип</span><div class="ir-gc-flag-sub-row"><div class="ir-gc-flag-sub-logo" data-gc-sub-preview><span>нет</span></div>'+
   '<button type="button" class="ir-gc-flag-btn" data-gc-sub-pick>Выбрать…</button><button type="button" class="ir-gc-flag-btn" data-gc-sub-clear hidden>Убрать</button></div></div></div></div>'
 }
 function style(){
  if(document.getElementById("ir-gc-flag-style"))return;
  const st=document.createElement("style");st.id="ir-gc-flag-style";
  st.textContent=".ir-gc-flag{margin:12px 0 4px;padding:12px 14px;border:1px solid #c9dfef;border-radius:10px;background:#f1f7fd}"+
   ".ir-gc-flag label{display:flex;gap:10px;align-items:flex-start;cursor:pointer}.ir-gc-flag input{width:17px;height:17px;flex:0 0 17px;margin:1px 0 0;accent-color:#2475b1}"+
   ".ir-gc-flag-main strong{display:block;color:#214a68;font-size:13px}.ir-gc-flag-main small{display:block;margin-top:3px;color:#69879b;font-size:11.5px;font-weight:500}"+
   ".ir-gc-flag-parts{display:grid;grid-template-columns:repeat(auto-fill,minmax(240px,1fr));gap:6px;margin:10px 0 0 27px}.ir-gc-flag-parts label{align-items:center;font-size:12.5px;font-weight:600;color:#2b4c63}"+
   ".ir-gc-flag-note{margin:8px 0 0 27px;color:#a2670c;font-size:11.5px}"+
   ".ir-gc-flag-sub{margin:12px 0 0 27px;padding-top:10px;border-top:1px dashed #c9dfef}.ir-gc-flag-sub-title{display:flex;align-items:baseline;gap:8px;color:#214a68;font-size:13px;font-weight:700;margin-bottom:8px}.ir-gc-flag-sub-title small{color:#69879b;font-weight:500;font-size:11.5px}"+
   ".ir-gc-flag-sub-grid{display:grid;grid-template-columns:72px minmax(0,1fr);gap:8px 10px;align-items:center}.ir-gc-flag-sub-lbl{font-size:12px;font-weight:600;color:#4b6a80}"+
   ".ir-gc-flag .ir-gc-flag-sub-grid input[type=text]{width:100%;height:34px;box-sizing:border-box;margin:0;flex:none;font-size:13px;padding:0 10px}"+
   ".ir-gc-flag-sub-row{display:flex;gap:8px;align-items:center}"+
   ".ir-gc-flag-sub-logo{width:110px;height:34px;box-sizing:border-box;border:1px solid #c9dfef;border-radius:6px;background:#fff;display:flex;align-items:center;justify-content:center;overflow:hidden;font-size:11px;color:#8aa2b3}.ir-gc-flag-sub-logo img{max-width:100%;max-height:100%;object-fit:contain}"+
   ".ir-gc-flag-btn{height:34px;box-sizing:border-box;padding:0 12px;border:1px solid #c9dfef;border-radius:6px;background:#fff;color:#2475b1;font:inherit;font-size:12.5px;font-weight:600;cursor:pointer;white-space:nowrap}.ir-gc-flag-btn:hover{background:#e6f1fb;border-color:#9fc5e3}.ir-gc-flag-btn[hidden]{display:none}"+
   "body.dark .ir-gc-flag-btn,[data-theme=dark] .ir-gc-flag-btn{background:#0f1922;border-color:#2c4458;color:#8cc3ee}body.dark .ir-gc-flag-sub-lbl,[data-theme=dark] .ir-gc-flag-sub-lbl{color:#9fb7c9}"+
   "body.dark .ir-gc-flag-sub-title,[data-theme=dark] .ir-gc-flag-sub-title{color:#cfe3f3}body.dark .ir-gc-flag-sub-logo,[data-theme=dark] .ir-gc-flag-sub-logo{background:#0f1922;border-color:#2c4458}"+
   "body.dark .ir-gc-flag,html.dark .ir-gc-flag,[data-theme=dark] .ir-gc-flag{background:#16232f;border-color:#2c4458}body.dark .ir-gc-flag-main strong,[data-theme=dark] .ir-gc-flag-main strong{color:#cfe3f3}body.dark .ir-gc-flag-parts label,[data-theme=dark] .ir-gc-flag-parts label{color:#c4d6e4}";
  document.head.append(st)
 }
 // Puts the block into the form after the «Генподрядчик» field and fills it: the object's setting, or off for a new one.
 async function mountForm(form,id){
  style();
  let box=form.querySelector("#irGcFlag");
  if(!box){const anchor=form.querySelector(".object-parties");if(!anchor)return;anchor.insertAdjacentHTML("afterend",formHtml());box=form.querySelector("#irGcFlag")}
  const st=id?await read(id):{on:false,parts:allOn()};
  const on=box.querySelector("[data-gc-on]"),list=box.querySelector("[data-gc-parts]"),note=box.querySelector("[data-gc-note]");
  on.checked=!!st.on;box.querySelectorAll("[data-gc-part]").forEach(x=>{x.checked=!!st.parts[x.dataset.gcPart]});
  const gcInput=form.elements.general_contractor;
  const subBox=box.querySelector("[data-gc-sub]"),subName=box.querySelector("[data-gc-sub-name]"),prev=box.querySelector("[data-gc-sub-preview]"),clear=box.querySelector("[data-gc-sub-clear]");
  // a logo chosen in this form and not saved yet is removed when another is chosen (the form's cancel leaves it)
  box._subLogo=st.sub&&st.sub.logo||"";box._subSaved=box._subLogo;subName.value=st.sub&&st.sub.name||"";
  const show=async()=>{clear.hidden=!box._subLogo;let url="";if(box._subLogo)try{url=await window.irProject.images.read(box._subLogo)}catch(_e){}prev.innerHTML=url?'<img src="'+esc(url)+'" alt="Логотип субподрядчика">':'<span>нет</span>'};
  box.querySelector("[data-gc-sub-pick]").onclick=async()=>{
   let x="";try{x=await window.irProject.company.selectLogo()}catch(e){alert("Логотип не загружен: "+(e&&e.message||e));return}
   if(!x)return;if(box._subLogo&&box._subLogo!==box._subSaved)try{await window.irProject.images.remove(box._subLogo)}catch(_e){}
   box._subLogo=x;show()
  };
  clear.onclick=async()=>{if(box._subLogo&&box._subLogo!==box._subSaved)try{await window.irProject.images.remove(box._subLogo)}catch(_e){}box._subLogo="";show()};
  show();
  const sync=()=>{list.hidden=!on.checked;subBox.hidden=!on.checked;note.hidden=!(on.checked&&!String(gcInput&&gcInput.value||"").trim())};
  on.onchange=sync;if(gcInput)gcInput.addEventListener("input",sync);sync()
 }
 function readForm(form){
  const box=form.querySelector("#irGcFlag");if(!box)return null;
  const parts={};box.querySelectorAll("[data-gc-part]").forEach(x=>{parts[x.dataset.gcPart]=x.checked});
  const n=box.querySelector("[data-gc-sub-name]");
  return{on:box.querySelector("[data-gc-on]").checked,parts,sub:{name:String(n&&n.value||"").trim(),logo:String(box._subLogo||"")}}
 }
 // The object open in the window now (#/objects/object/<id>/…), for the pages that do not keep it.
 const hereId=()=>{try{const m=String(location.hash||"").match(/^#\/objects\/object\/(\d+)/);return m?m[1]:""}catch(_e){return""}};
 window.irContractorFlag={PARTS,read,save,forPart,mountForm,readForm,hereId};
})();
