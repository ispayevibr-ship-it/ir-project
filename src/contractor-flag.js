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
 // Who stands in the chain (the engineer, 14.12.2026 «есть заказчик, есть генподрядчик, есть субподрядчик и есть мы»;
 // «когда ставим выбираем кто и кто. Далее выбираем разделы и от кого показываем»): `show` — the parties of the headers
 // of the outputs, `from` — on whose behalf each part goes: gc | sub | own (own = as without the flag).
 const WHO=[{key:"customer",name:"Заказчик"},{key:"gc",name:"Генподрядчик"},{key:"sub",name:"Субподрядчик"},{key:"own",name:"Наша компания"}];
 const FROM=[{key:"own",name:"Наша компания"},{key:"gc",name:"Генподрядчик"},{key:"sub",name:"Субподрядчик"}];
 const OWN_ROLE="Исполнитель";
 const fromOf=v=>v==="sub"||v==="own"?v:"gc";
 function norm(d){
  const sub=subOf(d&&d.sub),from={},parts={};
  for(const p of PARTS){
   const f=d&&d.from&&d.from[p.key]?fromOf(d.from[p.key]):(!d||!d.parts||d.parts[p.key]!==false?"gc":"own");
   from[p.key]=f;parts[p.key]=f!=="own"
  }
  const sh=d&&d.show||{};
  const show={customer:sh.customer!==false,gc:sh.gc!==false,sub:sh.sub!=null?!!sh.sub:!!(sub.name||sub.logo),own:!!sh.own};
  return{parts,from,show,sub,ownRole:String(d&&d.ownRole||"").trim()||OWN_ROLE}
 }
 async function read(id){
  const r=await record(id),d=r&&r.data||null;
  if(!d){const old=oldScheme(id),n=norm(old?{parts:Object.fromEntries(PARTS.map(p=>[p.key,p.key==="scheme"]))}:null);return Object.assign({on:old,saved:false},n)}
  return Object.assign({on:d.on===true,saved:true},norm(d))
 }
 async function save(id,state){
  const cur=await record(id),was=cur&&cur.data||{};
  // the subcontractor and the chain stay as they were when the form did not send them
  const n=norm({from:state&&state.from||(state&&state.parts?Object.fromEntries(PARTS.map(p=>[p.key,state.parts[p.key]?"gc":"own"])):was.from),
   parts:state&&state.parts||was.parts,show:state&&state.show||was.show,sub:state&&state.sub||was.sub,ownRole:state&&state.ownRole!=null?state.ownRole:was.ownRole});
  const sub=n.sub;
  const payload={record_type:TYPE,title:"Под флагом генподрядчика",data:{entity_type:TYPE,on:!!(state&&state.on),parts:n.parts,from:n.from,show:n.show,ownRole:n.ownRole,sub}};
  const oldLogo=String(was.sub&&was.sub.logo||"");
  const saved=cur?await api(id).update(cur.id,payload):await api(id).create(payload);
  if(oldLogo&&oldLogo!==sub.logo)try{await window.irProject.images.remove(oldLogo)}catch(_e){}
  try{localStorage.removeItem("irSchemeUnderContractor:"+String(id||""))}catch(_e){}
  try{window.dispatchEvent(new CustomEvent("ir-contractor-flag-changed",{detail:{objectId:String(id),state:payload.data}}))}catch(_e){}
  return saved
 }
 const gcOf=async id=>{
  const o=await window.irProject.data.objects.get(id),name=String(o&&o.general_contractor||"").trim();
  const rows=await api(id).list().catch(()=>[]),A=Array.isArray(rows)?rows:[];
  const lp=t=>{const r=A.find(x=>x&&x.record_type===t);return String(r&&r.data&&r.data.file_path||"")};
  return{o,name,logoPath:lp("general_contractor_logo"),customer:String(o&&o.customer||"").trim(),customerLogo:lp("customer_logo")}
 };
 // On whose behalf this part goes: {name, logoPath, who: "gc"|"sub"} — or null (the part goes under our company).
 async function forPart(id,part){
  if(id==null||id==="")return null;
  try{
   const st=await read(id);if(!st.on||st.from[part]==="own"||!st.parts[part])return null;
   if(st.from[part]==="sub"){if(!st.sub.name)return null;return{name:st.sub.name,logoPath:st.sub.logo,who:"sub"}}
   const g=await gcOf(id);if(!g.name)return null;
   return{name:g.name,logoPath:g.logoPath,who:"gc"}
  }catch(_e){return null}
 }
 // The parties of the header of this part's output, in the chain's order: [{key, role, name, logoPath}] — or null when the
 // flag is off (the output's own header stays). Our company — with its name and logo from the profile.
 async function partiesFor(id,part){
  if(id==null||id==="")return null;
  try{
   const st=await read(id);if(!st.on||!st.parts[part])return null;
   const g=await gcOf(id),out=[];
   if(st.show.customer&&g.customer)out.push({key:"customer",role:"Заказчик",name:g.customer,logoPath:g.customerLogo});
   if(st.show.gc&&g.name)out.push({key:"gc",role:"Генподрядчик",name:g.name,logoPath:g.logoPath});
   if(st.show.sub&&(st.sub.name||st.sub.logo))out.push({key:"sub",role:"Субподрядчик",name:st.sub.name,logoPath:st.sub.logo});
   if(st.show.own){let c={};try{c=await window.irProject.company.get()||{}}catch(_e){}out.push({key:"own",role:st.ownRole,name:String(c.name||""),logoPath:String(c.logo||"")})}
   return out
  }catch(_e){return null}
 }
 const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
 // The block of the object's form: the box; when on — who is in the chain, the subcontractor's name and logo, and for each
 // part on whose behalf it goes.
 function formHtml(){
  const opt=FROM.map(f=>'<option value="'+f.key+'">'+esc(f.name)+'</option>').join("");
  return'<div class="ir-gc-flag" id="irGcFlag"><label class="ir-gc-flag-main"><input type="checkbox" data-gc-on><span><strong>Под флагом генподрядчика</strong><small>Кто участвует и от чьего имени выгружается каждый раздел. Внутри программы всё остаётся нашей компании.</small></span></label>'+
   '<div class="ir-gc-flag-body" data-gc-body hidden>'+
   '<div class="ir-gc-flag-h">Участники <small>— в шапке отчёта и схемы, по порядку</small></div>'+
   '<div class="ir-gc-flag-who">'+WHO.map(w=>'<label><input type="checkbox" data-gc-who="'+w.key+'"><span>'+esc(w.name)+'</span></label>').join("")+'</div>'+
   '<p class="ir-gc-flag-note" data-gc-note hidden>Укажите генподрядчика выше — без него разделы «от генподрядчика» остаются от нашей компании.</p>'+
   '<div class="ir-gc-flag-sub-grid">'+
   '<span class="ir-gc-flag-sub-lbl" data-gc-ownf>Наша роль</span><input type="text" data-gc-own-role data-gc-ownf placeholder="'+OWN_ROLE+'" autocomplete="off">'+
   '</div>'+
   '<div class="ir-gc-flag-h">Разделы — от кого выгружаются</div>'+
   '<div class="ir-gc-flag-parts">'+PARTS.map(p=>'<label><span>'+esc(p.name)+'</span><select data-gc-from="'+p.key+'">'+opt+'</select></label>').join("")+'</div>'+
   '</div></div>'
 }
 // The subcontractor — an ordinary party of the object's card next to the customer and the general contractor, with or
 // without the flag (the engineer, 14.12.2026 «сделай вообще чтобы указывалось все, заказчик, генподрядчик, субподрядчик …
 // под флагом генподрядчика просто условие»). Kept in the same record (data.sub).
 function subFieldHtml(){
  return'<div class="object-party-field" data-gc-sub-field><label>Субподрядчик<input type="text" data-gc-sub-name placeholder="Наименование субподрядчика" autocomplete="off"></label>'+
   '<div class="company-logo-editor object-party-logo-preview" data-gc-sub-preview><span>Логотип не выбран</span></div>'+
   '<div class="object-party-logo-actions"><button type="button" data-gc-sub-pick>Выбрать логотип</button><button type="button" data-gc-sub-clear hidden>Убрать</button></div>'+
   '<small class="file-hint">Рекомендуемый размер: 360×120 px</small></div>'
 }
 function style(){
  if(document.getElementById("ir-gc-flag-style"))return;
  const st=document.createElement("style");st.id="ir-gc-flag-style";
  st.textContent=".ir-gc-flag{margin:12px 0 4px;padding:12px 14px;border:1px solid #c9dfef;border-radius:10px;background:#f1f7fd}"+
   ".ir-gc-flag label{display:flex;gap:10px;align-items:flex-start;cursor:pointer}.ir-gc-flag input{width:17px;height:17px;flex:0 0 17px;margin:1px 0 0;accent-color:#2475b1}"+
   ".ir-gc-flag-main strong{display:block;color:#214a68;font-size:13px}.ir-gc-flag-main small{display:block;margin-top:3px;color:#69879b;font-size:11.5px;font-weight:500}"+
   ".ir-gc-flag-body{margin:4px 0 0 27px}.ir-gc-flag-h{margin:14px 0 8px;padding-top:10px;border-top:1px dashed #c9dfef;color:#214a68;font-size:13px;font-weight:700}.ir-gc-flag-h small{color:#69879b;font-weight:500;font-size:11.5px}"+
   ".ir-gc-flag-who{display:flex;flex-wrap:wrap;gap:8px 22px;margin-bottom:10px}.ir-gc-flag-who label{align-items:center;font-size:12.5px;font-weight:600;color:#2b4c63}"+
   ".ir-gc-flag-parts{display:grid;grid-template-columns:repeat(auto-fill,minmax(330px,1fr));gap:6px 18px}.ir-gc-flag .ir-gc-flag-parts label{display:grid;grid-template-columns:minmax(0,1fr) 170px;align-items:center;gap:10px;font-size:12.5px;font-weight:600;color:#2b4c63;cursor:default}"+
   ".ir-gc-flag .ir-gc-flag-parts select{width:100%;height:32px;box-sizing:border-box;margin:0;padding:0 8px;font:inherit;font-size:12.5px;border:1px solid #c9dfef;border-radius:6px;background:#fff;color:#214a68}"+
   ".ir-gc-flag [hidden]{display:none!important}.object-parties.ir-parties-three{grid-template-columns:repeat(3,minmax(0,1fr))}@media(max-width:900px){.object-parties.ir-parties-three{grid-template-columns:minmax(0,1fr)}}[data-gc-sub-field] [hidden]{display:none!important}"+
   ".ir-gc-flag-note{margin:0 0 8px;color:#a2670c;font-size:11.5px}"+
   ".ir-gc-flag-sub{margin:12px 0 0 27px;padding-top:10px;border-top:1px dashed #c9dfef}.ir-gc-flag-sub-title{display:flex;align-items:baseline;gap:8px;color:#214a68;font-size:13px;font-weight:700;margin-bottom:8px}.ir-gc-flag-sub-title small{color:#69879b;font-weight:500;font-size:11.5px}"+
   ".ir-gc-flag-sub-grid{display:grid;grid-template-columns:96px minmax(0,1fr);gap:8px 10px;align-items:center}.ir-gc-flag-sub-lbl{font-size:12px;font-weight:600;color:#4b6a80}"+
   ".ir-gc-flag .ir-gc-flag-sub-grid input[type=text]{width:100%;height:34px;box-sizing:border-box;margin:0;flex:none;font-size:13px;padding:0 10px}"+
   ".ir-gc-flag-sub-row{display:flex;gap:8px;align-items:center}"+
   ".ir-gc-flag-sub-logo{width:110px;height:34px;box-sizing:border-box;border:1px solid #c9dfef;border-radius:6px;background:#fff;display:flex;align-items:center;justify-content:center;overflow:hidden;font-size:11px;color:#8aa2b3}.ir-gc-flag-sub-logo img{max-width:100%;max-height:100%;object-fit:contain}"+
   ".ir-gc-flag-btn{height:34px;box-sizing:border-box;padding:0 12px;border:1px solid #c9dfef;border-radius:6px;background:#fff;color:#2475b1;font:inherit;font-size:12.5px;font-weight:600;cursor:pointer;white-space:nowrap}.ir-gc-flag-btn:hover{background:#e6f1fb;border-color:#9fc5e3}.ir-gc-flag-btn[hidden]{display:none}"+
   "body.dark .ir-gc-flag-h,[data-theme=dark] .ir-gc-flag-h,body.dark .ir-gc-flag-who label,[data-theme=dark] .ir-gc-flag-who label{color:#cfe3f3}body.dark .ir-gc-flag-parts select,[data-theme=dark] .ir-gc-flag-parts select{background:#0f1922;border-color:#2c4458;color:#cfe3f3}body.dark .ir-gc-flag-btn,[data-theme=dark] .ir-gc-flag-btn{background:#0f1922;border-color:#2c4458;color:#8cc3ee}body.dark .ir-gc-flag-sub-lbl,[data-theme=dark] .ir-gc-flag-sub-lbl{color:#9fb7c9}"+
   "body.dark .ir-gc-flag-sub-title,[data-theme=dark] .ir-gc-flag-sub-title{color:#cfe3f3}body.dark .ir-gc-flag-sub-logo,[data-theme=dark] .ir-gc-flag-sub-logo{background:#0f1922;border-color:#2c4458}"+
   "body.dark .ir-gc-flag,html.dark .ir-gc-flag,[data-theme=dark] .ir-gc-flag{background:#16232f;border-color:#2c4458}body.dark .ir-gc-flag-main strong,[data-theme=dark] .ir-gc-flag-main strong{color:#cfe3f3}body.dark .ir-gc-flag-parts label,[data-theme=dark] .ir-gc-flag-parts label{color:#c4d6e4}";
  document.head.append(st)
 }
 // Puts the block into the form after the «Генподрядчик» field and fills it: the object's setting, or off for a new one.
 async function mountForm(form,id){
  style();
  let box=form.querySelector("#irGcFlag");
  if(!box){const anchor=form.querySelector(".object-parties");if(!anchor)return;anchor.insertAdjacentHTML("afterend",formHtml());box=form.querySelector("#irGcFlag")}
  const parties=form.querySelector(".object-parties");
  if(parties&&!form.querySelector("[data-gc-sub-field]")){parties.insertAdjacentHTML("beforeend",subFieldHtml());parties.classList.add("ir-parties-three")}
  const st=id?await read(id):Object.assign({on:false},norm(null));
  const q=x=>box.querySelector(x)||form.querySelector(x),qa=x=>[...box.querySelectorAll(x)];
  const on=q("[data-gc-on]"),body=q("[data-gc-body]"),note=q("[data-gc-note]");
  on.checked=!!st.on;
  qa("[data-gc-who]").forEach(x=>{x.checked=!!st.show[x.dataset.gcWho]});
  qa("[data-gc-from]").forEach(x=>{x.value=st.from[x.dataset.gcFrom]||"gc"});
  const gcInput=form.elements.general_contractor;
  const subName=q("[data-gc-sub-name]"),prev=q("[data-gc-sub-preview]"),clear=q("[data-gc-sub-clear]"),ownRole=q("[data-gc-own-role]");
  ownRole.value=st.ownRole===OWN_ROLE?"":st.ownRole;
  // a logo chosen in this form and not saved yet is removed when another is chosen (the form's cancel leaves it)
  box._subLogo=st.sub&&st.sub.logo||"";box._subSaved=box._subLogo;subName.value=st.sub&&st.sub.name||"";
  const show=async()=>{clear.hidden=!box._subLogo;let url="";if(box._subLogo)try{url=await window.irProject.images.read(box._subLogo)}catch(_e){}prev.innerHTML=url?'<img src="'+esc(url)+'" alt="Логотип субподрядчика">':'<span>Логотип не выбран</span>'};
  q("[data-gc-sub-pick]").onclick=async()=>{
   let x="";try{x=await window.irProject.company.selectLogo()}catch(e){alert("Логотип не загружен: "+(e&&e.message||e));return}
   if(!x)return;if(box._subLogo&&box._subLogo!==box._subSaved)try{await window.irProject.images.remove(box._subLogo)}catch(_e){}
   box._subLogo=x;show()
  };
  clear.onclick=async()=>{if(box._subLogo&&box._subLogo!==box._subSaved)try{await window.irProject.images.remove(box._subLogo)}catch(_e){}box._subLogo="";show()};
  show();
  const who=k=>{const x=q('[data-gc-who="'+k+'"]');return!!(x&&x.checked)};
  const sync=()=>{
   body.hidden=!on.checked;
   const gcName=String(gcInput&&gcInput.value||"").trim();
   qa("[data-gc-ownf]").forEach(x=>{x.hidden=!who("own")});
   // «от кого» — only from the parties in the chain (and our company always)
   qa("[data-gc-from]").forEach(sel=>{[...sel.options].forEach(o=>{o.disabled=o.value!=="own"&&!who(o.value)});if(sel.selectedOptions[0]&&sel.selectedOptions[0].disabled)sel.value="own"});
   note.hidden=!(on.checked&&!gcName&&qa("[data-gc-from]").some(x=>x.value==="gc"))
  };
  on.onchange=sync;qa("[data-gc-who]").forEach(x=>{x.onchange=sync});qa("[data-gc-from]").forEach(x=>{x.onchange=sync});
  if(gcInput)gcInput.addEventListener("input",sync);sync()
 }
 function readForm(form){
  const box=form.querySelector("#irGcFlag");if(!box)return null;
  const from={},parts={},show={};
  box.querySelectorAll("[data-gc-from]").forEach(x=>{from[x.dataset.gcFrom]=fromOf(x.value);parts[x.dataset.gcFrom]=x.value!=="own"});
  box.querySelectorAll("[data-gc-who]").forEach(x=>{show[x.dataset.gcWho]=x.checked});
  const n=form.querySelector("[data-gc-sub-name]"),r=box.querySelector("[data-gc-own-role]");
  return{on:box.querySelector("[data-gc-on]").checked,parts,from,show,ownRole:String(r&&r.value||"").trim(),sub:{name:String(n&&n.value||"").trim(),logo:String(box._subLogo||"")}}
 }
 // The object open in the window now (#/objects/object/<id>/…), for the pages that do not keep it.
 const hereId=()=>{try{const m=String(location.hash||"").match(/^#\/objects\/object\/(\d+)/);return m?m[1]:""}catch(_e){return""}};
 window.irContractorFlag={PARTS,WHO,FROM,read,save,forPart,partiesFor,mountForm,readForm,hereId};
})();
