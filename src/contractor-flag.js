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
 * The top of the object's card (Заказчик, Генподрядчик) is ours, for our program; under the flag the parties of the
 * outputs are a separate set (the engineer, 14.12.2026 «вверху это наше, для нас, для нашей программы. а если под флагом
 * генподрядчика то это для отчетности», «заказчик и генподрядчик верни как было»): `data.rep` {customer, gc} {name, logo}
 * and `data.sub` — filled from the card when the block is first opened, then edited here.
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
 const repOf=r=>({customer:subOf(r&&r.customer),gc:subOf(r&&r.gc)});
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
  return{parts,from,show,sub,rep:repOf(d&&d.rep),ownRole:String(d&&d.ownRole||"").trim()||OWN_ROLE}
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
   parts:state&&state.parts||was.parts,show:state&&state.show||was.show,sub:state&&state.sub||was.sub,rep:state&&state.rep||was.rep,ownRole:state&&state.ownRole!=null?state.ownRole:was.ownRole});
  const sub=n.sub;
  const payload={record_type:TYPE,title:"Под флагом генподрядчика",data:{entity_type:TYPE,on:!!(state&&state.on),parts:n.parts,from:n.from,show:n.show,ownRole:n.ownRole,sub,rep:n.rep}};
  // logos replaced in the block are removed — never the card's own (the block starts from the card's logos)
  const g=await gcOf(id).catch(()=>({})),keep=new Set([g.logoPath,g.customerLogo,sub.logo,n.rep.customer.logo,n.rep.gc.logo].filter(Boolean));
  const olds=[was.sub&&was.sub.logo,was.rep&&was.rep.customer&&was.rep.customer.logo,was.rep&&was.rep.gc&&was.rep.gc.logo].map(x=>String(x||"")).filter(x=>x&&!keep.has(x));
  const saved=cur?await api(id).update(cur.id,payload):await api(id).create(payload);
  for(const x of new Set(olds))try{await window.irProject.images.remove(x)}catch(_e){}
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
 // The reporting party: the block's own, else the card's (an object saved before the block had parties).
 const pick=(r,name,logo)=>r&&(r.name||r.logo)?{name:r.name,logoPath:r.logo}:{name,logoPath:logo};
 // On whose behalf this part goes: {name, logoPath, who: "gc"|"sub"} — or null (the part goes under our company).
 async function forPart(id,part){
  if(id==null||id==="")return null;
  try{
   const st=await read(id);if(!st.on||st.from[part]==="own"||!st.parts[part])return null;
   if(st.from[part]==="sub"){if(!st.sub.name)return null;return{name:st.sub.name,logoPath:st.sub.logo,who:"sub"}}
   const g=await gcOf(id),p=pick(st.rep.gc,g.name,g.logoPath);if(!p.name)return null;
   return{name:p.name,logoPath:p.logoPath,who:"gc"}
  }catch(_e){return null}
 }
 // The parties of the header of this part's output, in the chain's order: [{key, role, name, logoPath}] — or null when the
 // flag is off (the output's own header stays). Our company — with its name and logo from the profile.
 async function partiesFor(id,part){
  if(id==null||id==="")return null;
  try{
   const st=await read(id);if(!st.on||!st.parts[part])return null;
   const g=await gcOf(id),out=[],cu=pick(st.rep.customer,g.customer,g.customerLogo),gc=pick(st.rep.gc,g.name,g.logoPath);
   if(st.show.customer&&cu.name)out.push({key:"customer",role:"Заказчик",name:cu.name,logoPath:cu.logoPath});
   if(st.show.gc&&gc.name)out.push({key:"gc",role:"Генподрядчик",name:gc.name,logoPath:gc.logoPath});
   if(st.show.sub&&(st.sub.name||st.sub.logo))out.push({key:"sub",role:"Субподрядчик",name:st.sub.name,logoPath:st.sub.logo});
   if(st.show.own){let c={};try{c=await window.irProject.company.get()||{}}catch(_e){}out.push({key:"own",role:st.ownRole,name:String(c.name||""),logoPath:String(c.logo||"")})}
   return out
  }catch(_e){return null}
 }
 const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
 // The block of the object's form: the box; when on — the parties for the outputs (each: in the header or not, name,
 // logo), our company with its role, and for each part on whose behalf it goes.
 const ROWS=[{key:"customer",name:"Заказчик"},{key:"gc",name:"Генподрядчик"},{key:"sub",name:"Субподрядчик"}];
 function formHtml(){
  const opt=FROM.map(f=>'<option value="'+f.key+'">'+esc(f.name)+'</option>').join("");
  return'<div class="ir-gc-flag" id="irGcFlag"><label class="ir-gc-flag-main"><input type="checkbox" data-gc-on><span><strong>Под флагом генподрядчика</strong><small>Только для выгрузок и ссылок: кто стоит в шапке и от чьего имени идёт каждый раздел. Заказчик и генподрядчик вверху карточки — для нашей программы, они не меняются.</small></span></label>'+
   '<div class="ir-gc-flag-body" data-gc-body hidden>'+
   '<div class="ir-gc-flag-h">Участники для отчётности <small>— галочка: показывать в шапке отчёта и схемы, по порядку</small></div>'+
   '<div class="ir-gc-flag-rows">'+ROWS.map(r=>'<div class="ir-gc-flag-row" data-gc-row="'+r.key+'">'+
    '<label class="ir-gc-flag-role"><input type="checkbox" data-gc-who="'+r.key+'"><span>'+esc(r.name)+'</span></label>'+
    '<input type="text" class="ir-gc-flag-name" data-gc-name="'+r.key+'" placeholder="Наименование" autocomplete="off">'+
    '<div class="ir-gc-flag-sub-logo" data-gc-logo="'+r.key+'"><span>Нет логотипа</span></div>'+
    '<button type="button" class="ir-gc-flag-btn" data-gc-pick="'+r.key+'">Выбрать…</button>'+
    '<button type="button" class="ir-gc-flag-btn" data-gc-clear="'+r.key+'">Убрать</button></div>').join("")+
   '<div class="ir-gc-flag-row ir-gc-flag-row-own"><label class="ir-gc-flag-role"><input type="checkbox" data-gc-who="own"><span>Наша компания</span></label>'+
    '<input type="text" class="ir-gc-flag-name" data-gc-own-role data-gc-ownf placeholder="Роль: '+OWN_ROLE+'" autocomplete="off"></div>'+
   '</div>'+
   '<p class="ir-gc-flag-note" data-gc-note hidden>Укажите генподрядчика — без него разделы «от генподрядчика» остаются от нашей компании.</p>'+
   '<div class="ir-gc-flag-h">Разделы — от кого выгружаются</div>'+
   '<div class="ir-gc-flag-parts">'+PARTS.map(p=>'<label><span>'+esc(p.name)+'</span><select data-gc-from="'+p.key+'">'+opt+'</select></label>').join("")+'</div>'+
   '</div></div>'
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
   ".ir-gc-flag [hidden]{display:none!important}"+
   ".ir-gc-flag-rows{display:grid;gap:8px;margin-bottom:10px}.ir-gc-flag-row{display:grid;grid-template-columns:150px minmax(0,1fr) 110px auto auto;gap:8px;align-items:center}"+
   ".ir-gc-flag-row-own{grid-template-columns:150px minmax(0,1fr)}.ir-gc-flag .ir-gc-flag-role{align-items:center;font-size:12.5px;font-weight:600;color:#2b4c63}"+
   ".ir-gc-flag .ir-gc-flag-row input.ir-gc-flag-name{width:100%;height:34px;box-sizing:border-box;margin:0;flex:none;font-size:13px;padding:0 10px}"+
   ".ir-gc-flag-row.is-off .ir-gc-flag-name,.ir-gc-flag-row.is-off .ir-gc-flag-sub-logo{opacity:.5}.ir-gc-flag-btn:disabled{opacity:.45;cursor:default}"+
   "@media(max-width:760px){.ir-gc-flag-row{grid-template-columns:1fr 1fr}.ir-gc-flag-row .ir-gc-flag-name{grid-column:1/-1}}"+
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
 // Puts the block into the form after the card's parties and fills it: the object's setting, or off for a new one. The
 // parties not set in the block yet start from the card (name and logo).
 async function mountForm(form,id){
  style();
  form.querySelectorAll("[data-gc-sub-field]").forEach(x=>x.remove());form.querySelector(".object-parties")?.classList.remove("ir-parties-three");
  let box=form.querySelector("#irGcFlag");
  if(!box){const anchor=form.querySelector(".object-parties");if(!anchor)return;anchor.insertAdjacentHTML("afterend",formHtml());box=form.querySelector("#irGcFlag")}
  const st=id?await read(id):Object.assign({on:false},norm(null));
  const g=id?await gcOf(id).catch(()=>({})):{};
  const q=x=>box.querySelector(x),qa=x=>[...box.querySelectorAll(x)];
  const on=q("[data-gc-on]"),body=q("[data-gc-body]"),note=q("[data-gc-note]"),ownRole=q("[data-gc-own-role]");
  on.checked=!!st.on;
  qa("[data-gc-who]").forEach(x=>{x.checked=!!st.show[x.dataset.gcWho]});
  qa("[data-gc-from]").forEach(x=>{x.value=st.from[x.dataset.gcFrom]||"gc"});
  ownRole.value=st.ownRole===OWN_ROLE?"":st.ownRole;
  const start={customer:pick(st.rep.customer,g.customer||"",g.customerLogo||""),gc:pick(st.rep.gc,g.name||"",g.logoPath||""),sub:{name:st.sub.name,logoPath:st.sub.logo}};
  // logos chosen in this form and not saved yet are removed when another is chosen (the form's cancel leaves them)
  box._logo={};box._saved={};
  for(const r of ROWS){
   const k=r.key,v=start[k]||{name:"",logoPath:""};
   q('[data-gc-name="'+k+'"]').value=v.name||"";box._logo[k]=v.logoPath||"";box._saved[k]=box._logo[k];
   const prev=q('[data-gc-logo="'+k+'"]'),clear=q('[data-gc-clear="'+k+'"]');
   const show=async()=>{clear.disabled=!box._logo[k];let url="";if(box._logo[k])try{url=await window.irProject.images.read(box._logo[k])}catch(_e){}prev.innerHTML=url?'<img src="'+esc(url)+'" alt="">':'<span>Нет логотипа</span>'};
   const drop=async()=>{const x=box._logo[k];if(x&&x!==box._saved[k]&&x!==g.logoPath&&x!==g.customerLogo)try{await window.irProject.images.remove(x)}catch(_e){}};
   q('[data-gc-pick="'+k+'"]').onclick=async()=>{
    let x="";try{x=await window.irProject.company.selectLogo()}catch(e){alert("Логотип не загружен: "+(e&&e.message||e));return}
    if(!x)return;await drop();box._logo[k]=x;show()
   };
   clear.onclick=async()=>{await drop();box._logo[k]="";show()};
   show()
  }
  const who=k=>{const x=q('[data-gc-who="'+k+'"]');return!!(x&&x.checked)};
  const sync=()=>{
   body.hidden=!on.checked;
   qa("[data-gc-row]").forEach(x=>x.classList.toggle("is-off",!who(x.dataset.gcRow)));
   qa("[data-gc-ownf]").forEach(x=>{x.disabled=!who("own")});
   // «от кого» — only from the parties in the chain (and our company always)
   qa("[data-gc-from]").forEach(sel=>{[...sel.options].forEach(o=>{o.disabled=o.value!=="own"&&!who(o.value)});if(sel.selectedOptions[0]&&sel.selectedOptions[0].disabled)sel.value="own"});
   const gcName=String(q('[data-gc-name="gc"]').value||"").trim();
   note.hidden=!(on.checked&&!gcName&&qa("[data-gc-from]").some(x=>x.value==="gc"))
  };
  on.onchange=sync;qa("[data-gc-who]").forEach(x=>{x.onchange=sync});qa("[data-gc-from]").forEach(x=>{x.onchange=sync});
  q('[data-gc-name="gc"]').addEventListener("input",sync);sync()
 }
 function readForm(form){
  const box=form.querySelector("#irGcFlag");if(!box)return null;
  const from={},parts={},show={};
  box.querySelectorAll("[data-gc-from]").forEach(x=>{from[x.dataset.gcFrom]=fromOf(x.value);parts[x.dataset.gcFrom]=x.value!=="own"});
  box.querySelectorAll("[data-gc-who]").forEach(x=>{show[x.dataset.gcWho]=x.checked});
  const r=box.querySelector("[data-gc-own-role]"),L=box._logo||{};
  const one=k=>{const n=box.querySelector('[data-gc-name="'+k+'"]');return{name:String(n&&n.value||"").trim(),logo:String(L[k]||"")}};
  return{on:box.querySelector("[data-gc-on]").checked,parts,from,show,ownRole:String(r&&r.value||"").trim(),sub:one("sub"),rep:{customer:one("customer"),gc:one("gc")}}
 }
 // The object open in the window now (#/objects/object/<id>/…), for the pages that do not keep it.
 const hereId=()=>{try{const m=String(location.hash||"").match(/^#\/objects\/object\/(\d+)/);return m?m[1]:""}catch(_e){return""}};
 window.irContractorFlag={PARTS,WHO,FROM,read,save,forPart,partiesFor,mountForm,readForm,hereId};
})();
