/* #1: src/access.js */
"use strict";
window.irAccess=(()=>{
 const KEYS=["reports","work-types","marks","deliveries","schedule","photos","scheme","ai-recognition","acted-days","penalties","finance"];
 const defaults=()=>Object.fromEntries(KEYS.map(k=>[k,true]));
 function load(){try{const saved=JSON.parse(localStorage.getItem("ir-access"))||{};const savedRole=localStorage.getItem("ir-active-role");return {role:["admin","engineer","guest"].includes(savedRole)?savedRole:"guest",engineer:{...defaults(),...(saved.engineer||{})}}}catch{return {role:"guest",engineer:defaults()}}}
 function savePermissions(s){localStorage.setItem("ir-access",JSON.stringify({engineer:s.engineer}));return s}
 function state(){const s=load();s.engineer={...defaults(),...(s.engineer||{})};return s}
 function role(){return state().role||"guest"}
 function setRole(role){const next=["admin","engineer","guest"].includes(role)?role:"guest";localStorage.setItem("ir-active-role",next);return next}
 function logout(){localStorage.setItem("ir-active-role","guest");setPerms(null);return "guest"}
 // Права роли с сервера (Панель администратора → «Роли и права», src/server-account.js): у каждого раздела
 // «edit» / «view» / «none» и действия create / delete / export. Без входа на сервер — как раньше (профиль компьютера).
 // Разделы окон → разделы прав: доп. работы — с отчётами, метизы — с ведомостью марок, ИИ — со схемой.
 const GROUP={"ai-recognition":"scheme","ai-scheme-draft":"scheme"};
 // свои права с 02.12.2026; роль, где их ещё нет, — по родительскому разделу
 const OLD={"executive-docs":"reports",letters:"reports","extra-works":"reports",fasteners:"marks",contracts:"work-types",workers:"reports"};
 function perms(){try{const p=JSON.parse(localStorage.getItem("ir-role-perms")||"null");return p&&typeof p==="object"&&p.sections?p:null}catch{return null}}
 function setPerms(p){try{if(p&&p.sections)localStorage.setItem("ir-role-perms",JSON.stringify(p));else localStorage.removeItem("ir-role-perms")}catch{}}
 const levelOf=(p,section)=>{const k=GROUP[section]||section;return p.sections[k]||(OLD[k]&&p.sections[OLD[k]])||"view"};
 function canEdit(section){const s=state();if(s.role==="admin")return true;if(s.role==="guest")return false;const p=perms();if(p)return section?levelOf(p,section)==="edit":false;const k=OLD[section]||section;return k?Boolean(s.engineer[k]):false}
 // «Финансы» (просьба инженера 02.12.2026 «все что связано с финансами загружается только у кого есть доступ по роли»):
 // по роли с сервера — «изменяет» или «просмотр»; без входа на сервер — администратор и инженер с галочкой «Финансы»,
 // гость не видит. Без права раздел финансов не загружается из базы и не попадает в выгрузку.
 function canView(section){const s=state();if(s.role==="admin"||!section)return true;const p=perms();if(p)return levelOf(p,section)!=="none";
  if(section==="finance")return s.role==="engineer"&&Boolean(s.engineer.finance);return true}
 function can(action){const s=state();if(s.role==="admin")return true;const p=perms();if(p)return Boolean(p.actions?.[action]);
  return action==="export"?true:action==="delete"?s.role!=="guest":false}
 function setEngineer(section,enabled){if(!KEYS.includes(section))return;const s=state();s.engineer[section]=Boolean(enabled);savePermissions(s)}
 function engineer(){return state().engineer}
 return {KEYS,role,setRole,logout,canEdit,canView,can,perms,setPerms,setEngineer,engineer};
})();

;

/* #2: src/measurement-utils.js */
"use strict";
(()=>{
 // Visual labels only; source work types and IDs are preserved.
 const labels={
  metal:["Металлоконструкция","Монтаж металлоконструкций","Поставка металлоконструкций"],
  sandwich:["Сэндвич-панели","Монтаж сэндвич-панелей","Поставка сэндвич-панелей"],
  profile:["Профнастил","Монтаж профнастила","Поставка профнастила"]
 };
 const normalizeName=v=>String(v??"").trim().toLowerCase().replace(/ё/g,"е")
  .replace(/\s+/g," ").replace(/\s*[-–—]\s*/g,"-").replace(/^(?:монтаж|поставка)\s+/,"");
 // Preserve descriptive Cyrillic tails (боксов, кровли, веншахт).
 // Numeric drawing identifiers stay untouched.
 const parseWork=raw=>{
  const m=normalizeName(raw).match(/^(металлоконструкция|металлоконструкции|металлоконструкций|сэндвич-панель|сэндвич-панели|сэндвич-панелей|профнастил|профнастила)(\s+[а-яё]+(?:[\s-][а-яё]+)*)?$/u);
  if(!m)return null;
  const kind=m[1].startsWith("металло")?"metal":m[1].startsWith("сэндвич")?"sandwich":"profile";
  return{kind,suffix:m[2]||""}
 };
 const workKind=raw=>parseWork(raw)?.kind||null;
 const formatName=(raw,context="base")=>{
  const parsed=parseWork(raw);
  // The name of a work type as the engineer wrote it: «Монтаж металлоконструкций» stays so in «Виды работ», the cards
  // of the marks register and the lists (30.10.2026 «почему я пишу … Монтаж металлоконструкций, а выдает
  // Металлоконструкция»); only a report (mounted) and a delivery (supplied) name it by what was done.
  if(!parsed||context==="base")return String(raw??"");
  const noun=labels[parsed.kind][context==="mount"?1:context==="delivery"?2:0];
  return noun+parsed.suffix
 };
 window.irWorkNames={category:workKind,format:formatName,base:v=>formatName(v),mount:v=>formatName(v,"mount"),delivery:v=>formatName(v,"delivery")};
 // A work type saved in one tab (or made by the placement of the montage scheme) is known at once in every other tab
 // and window of the program: «Виды работ», the montage scheme and its drawings show the new name without reopening.
 // One tab tells the others through the shared storage (its «storage» event reaches every other page).
 const SYNC_KEY="ir-work-types-changed";
 window.irWorkTypesSync={
  announce:oid=>{
   const detail={objectId:String(oid||"")};
   try{window.dispatchEvent(new CustomEvent(SYNC_KEY,{detail}))}catch(_e){}
   try{localStorage.setItem(SYNC_KEY,JSON.stringify({...detail,at:Date.now()}))}catch(_e){}
  },
  // alive(): the page is still shown; when it is not, it stops listening.
  watch:(oid,alive,fn)=>{
   const id=String(oid||"");
   const on=e=>{
    if(e.key!==SYNC_KEY||!e.newValue)return;
    if(!alive()){window.removeEventListener("storage",on);return}
    let d=null;try{d=JSON.parse(e.newValue)}catch(_e){return}
    if(d&&(!d.objectId||!id||d.objectId===id))fn()
   };
   window.addEventListener("storage",on)
  }
 };
 const clean=u=>String(u||"").trim().toLowerCase().replace(/²/g,"2").replace(/³/g,"3").replace(/\s+/g,"");
 const meta=unit=>{
  const u=clean(unit);
  if(["тн","т","тонна","тонн","kg","кг"].includes(u))return{kind:"mass",totalLabel:"Общий вес",itemLabel:"Вес 1 ед.",accent:"blue"};
  if(["м2","m2","кв.м","квм"].includes(u))return{kind:"area",totalLabel:"Общая площадь",itemLabel:"Площадь 1 ед.",accent:"violet"};
  if(["м3","m3","куб.м","кубм"].includes(u))return{kind:"volume",totalLabel:"Общий объём",itemLabel:"Объём 1 ед.",accent:"green"};
  if(["м","m","пог.м","погм","п.м"].includes(u))return{kind:"length",totalLabel:"Общая длина",itemLabel:"Длина 1 ед.",accent:"cyan"};
  if(["шт","шт.","ед","ед.","компл","комплект","комп."].includes(u))return{kind:"count",totalLabel:"Общее количество",itemLabel:"Количество",accent:"amber"};
  return{kind:"other",totalLabel:"Общий объём",itemLabel:"Объём 1 ед.",accent:"slate"};
 };
 const num=v=>Number(String(v??0).replace(",","."))||0;
 const valueOf=w=>{const direct=num(w?.volume),q=num(w?.qty??w?.count),uv=num(w?.unit_volume??w?.volume_one??w?.volume1),hasMark=Boolean(String(w?.mark_id||w?.mark||"").trim());return direct||(uv?q*uv:(!hasMark?q:0))};
 const totals=items=>{
  const map=new Map();
  for(const w of Array.isArray(items)?items:[]){
   const unit=String(w?.unit||"").trim()||"ед.",workType=String(w?.work_type||w?.type||"Работа").trim(),code=String(w?.project_code||w?.code||"").trim(),m=meta(unit),key=[workType.toLowerCase(),code.toLowerCase(),clean(unit)||unit].join("|");
   if(!map.has(key))map.set(key,{unit,workType,projectCode:code,label:code?`${m.totalLabel} · ${code}`:m.totalLabel,kind:m.kind,accent:m.accent,value:0});
   map.get(key).value+=valueOf(w);
  }
  return [...map.values()];
 };
 window.irMeasure={clean,meta,valueOf,totals};
})();
;

/* #3: src/marks-page.js */
"use strict";
(()=>{
 const workLabel=(v,context="base")=>window.irWorkNames?.format?.(v,context)||String(v??"");
 const esc=v=>String(v??"").replace(/[&<>\"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
 const num=v=>Number(String(v??0).replace(",","."))||0;
 const parseNum=v=>{const n=Number(String(v??"").trim().replace(/\s/g,"").replace(",","."));return Number.isFinite(n)?n:NaN};
 const fmtRaw=v=>{const n=num(v);return Number.isInteger(n)?String(n):String(Number(n.toFixed(4))).replace(".",",")};
 // числа в таблице — разряды через пробел и запятая (просьба инженера 02.12.2026: «23 307 478,51»)
 const fmt=v=>{const r=Math.round(num(v)*10000)/10000,[i,f]=Math.abs(r).toFixed(4).replace(/0+$/,"").replace(/\.$/,"").split(".");return(r<0?"−":"")+i.replace(/\B(?=(\d{3})+(?!\d))/g,"\u00a0")+(f?","+f:"")};
 const fmtWhen=v=>{const d=new Date(v);if(isNaN(d))return"";const z=n=>String(n).padStart(2,"0");return`${z(d.getDate())}.${z(d.getMonth()+1)}.${d.getFullYear()} ${z(d.getHours())}:${z(d.getMinutes())}`};
 const inputNum=v=>String(v??"").replace(".",",");
 const arr=v=>Array.isArray(v)?v:[];
 const norm=v=>String(v??"").trim().toLowerCase().replace(/\s+/g," ");
 const fmtDate=v=>{if(!v)return"дата не указана";const s=String(v).slice(0,10),p=s.split("-");return p.length===3?`${p[2]}.${p[1]}.${p[0]}`:String(v)};
 const measureMeta=unit=>window.irMeasure?.meta?.(unit)||{kind:"other",totalLabel:"Общий объём",itemLabel:"Объём 1 ед.",accent:"slate"};
 const projectLabel=kind=>({mass:"Вес по проекту",area:"Площадь по проекту",volume:"Объём по проекту",length:"Длина по проекту",count:"Количество по проекту"})[kind]||"Объём по проекту";
 window.irMarksPage=async oid=>{
  const app=document.getElementById("app"),root=irProject.data.forObject(oid),o=await irProject.data.objects.get(oid),marksApi=root.section("marks"),wtApi=root.section("work-types"),reportsApi=root.section("reports"),deliveriesApi=root.section("deliveries");
  let [markRows,workRows,reportRows,deliveryRows]=await Promise.all([marksApi.list().catch(()=>[]),wtApi.list().catch(()=>[]),reportsApi.list().catch(()=>[]),deliveriesApi.list().catch(()=>[])]),active="all",query="",statusFilter="all",page=1,usage=new Map(),usageDetails=new Map(),excelRows=null,excelFile="";const pageSize=20;
  const canEdit=()=>window.irAccess?window.irAccess.canEdit("marks"):false;
  // Исправление ведомости (просьба инженера 03.12.2026 «дай администратору возможность исправлять ведомость марок»):
  // администратор, и роль с правом «marks_fix» в «Роли и права», исправляет и уже используемую в отчётах и накладных
  // ведомость — правит любые поля строки (ед. изм., итог), удаляет строки, загружает исправленную ведомость (строки с
  // той же маркой обновляются на месте и остаются в отчётах), пересчитывает кг ↔ т. Каждая правка — в журнале.
  const askLeft=keep=>new Promise(res=>{const fix=canFix(),dl=document.createElement("dialog");dl.className="mark-edit-dialog mark-left-dialog";const twin=x=>items().find(y=>y.id!==String(x.id)&&norm(y.mark||y.title)===norm(x.mark||x.title)&&String(y.work_type_id||"")!==String(x.work_type_id||"")),wname=id=>workTypes().find(w=>w.id===String(id||""))?.name||"",names=keep.map(x=>{const t=twin(x);return`<li><b>${esc(x.mark||x.title||"")}</b>${x.name?` — ${esc(x.name)}`:""}${t?`<i> → отчёты и накладные перейдут в «${esc(wname(t.work_type_id))}»</i>`:""}</li>`}).join("");dl.innerHTML=`<form method="dialog"><div class="form-heading"><div><h2>Марок нет в новой ведомости</h2><p class="form-subtitle">${keep.length} марок используются в отчётах или накладных</p></div><button type="button" class="dialog-x" value="">×</button></div><ul class="mark-left-list">${names}</ul><p class="mark-left-note">${fix?"Если удалить — записи в отчётах и накладных останутся. Если такая марка есть в другом виде работ, строки отчётов и накладных сами перейдут на неё (вид работ сменится); если нет — перейдут, когда марку добавят в нужную ведомость.":"Они останутся в ведомости. Удалить их может администратор."}</p><div class="actions"><button type="button" value="">Отмена</button><button type="button" value="keep"${fix?"":' class="primary"'}>Оставить их</button>${fix?'<button type="button" value="del" class="danger">Удалить и их</button>':""}</div></form>`;document.body.append(dl);const end=v=>{dl.close();dl.remove();res(v||null)};dl.querySelectorAll("button").forEach(b=>b.onclick=()=>end(b.value));dl.addEventListener("cancel",e=>{e.preventDefault();end(null)});dl.showModal()});const canFix=()=>canEdit()&&(window.irAccess?.role?.()==="admin"||Boolean(window.irAccess?.can?.("marks_fix")));
  const who=()=>{let n="";try{n=localStorage.getItem("ir-account-label")||""}catch{}return n||(window.irAccess?.role?.()==="admin"?"Администратор":"Инженер")};
  const FIELDS=[["mark","Марка"],["name","Наименование"],["qty","Кол-во"],["unit_volume","1 ед."],["total_value","Итого"],["unit","Ед. изм."]];
  const diffText=(a,b)=>FIELDS.map(([k,l])=>{const x=k==="total_value"?markTotal(a):a?.[k]??(k==="qty"?a?.count:k==="unit_volume"?a?.volume_one:""),y=k==="total_value"?markTotal(b):b?.[k];const isN=["qty","unit_volume","total_value"].includes(k),same=isN?Math.abs(num(x)-num(y))<1e-9:String(x??"").trim()===String(y??"").trim();return same?"":`${l}: ${isN?fmt(x):x||"—"} → ${isN?fmt(y):y||"—"}`}).filter(Boolean).join("; ");
  const withLog=(data,what)=>{if(!what)return data;data.history=[...arr(data.history),{at:new Date().toISOString(),by:who(),what}].slice(-30);return data};
  const delIco=()=>window.irFinIco?.del||"🗑",editIco=()=>window.irFinIco?.edit||"✎";
  const supportsMarks=r=>{const d=r.data||{},service=(d.accounting_type||"")==="service"||norm(d.unit)==="услуга";if(service||d.has_marks===false||d.work_category==="other")return false;if(d.has_marks===true||["installation","fabrication"].includes(d.work_category))return true;const id=String(r.id),name=norm(d.work_type||r.title||"");return name.includes("монтаж")||name.includes("изготов")||markRows.some(m=>String(m.data?.work_type_id||"")===id)};
  // карточки видов работ перетаскиваются мышью, порядок помнится на компьютере по объекту (инженер 03.12.2026 «блоки можно менять местами»)
  const ORDER_KEY=`ir-marks-order-${oid}`,readOrder=()=>{try{return arr(JSON.parse(localStorage.getItem(ORDER_KEY)||"[]")).map(String)}catch{return[]}},saveOrder=a=>{try{localStorage.setItem(ORDER_KEY,JSON.stringify(a))}catch{}};
  const workTypes=()=>{const ord=readOrder(),pos=id=>{const i=ord.indexOf(id);return i<0?1e6:i};return workRows.filter(supportsMarks).map((r,i)=>({id:String(r.id),name:r.data?.work_type||r.title||"Без названия",code:r.data?.project_code||"",code2:String(r.data?.project_code_2||"").trim(),unit:r.data?.unit||"",i})).sort((a,b)=>pos(a.id)-pos(b.id)||a.i-b.i)};
  const serviceWorkIds=()=>new Set(workRows.filter(r=>(r.data?.accounting_type||"")==="service"||norm(r.data?.unit)==="услуга").map(r=>String(r.id)));
  const items=()=>{const allowed=new Set(workTypes().map(w=>w.id));return markRows.map(x=>({id:String(x.id),...(x.data||{}),title:x.title||x.data?.title||""})).filter(x=>x.accounting_type!=="service"&&norm(x.unit)!=="услуга"&&(!x.work_type_id||allowed.has(String(x.work_type_id))))};
  const countFor=id=>items().filter(x=>String(x.work_type_id||"")===String(id)).length;
  const state=x=>{const q=num(x.qty??x.count),d=Math.min(q,num(x.mounted??x.done));return q>0&&d>=q?"done":d>0?"partial":"left"};
  const markTotal=x=>{const raw=x?.total_value??x?.total_volume;if(raw!==undefined&&raw!==null&&String(raw).trim()!==""){const n=parseNum(raw);if(Number.isFinite(n))return n}return num(x?.qty??x?.count)*num(x?.unit_volume??x?.volume_one)};
  const previewText=(rows,unit="")=>{const m=measureMeta(unit),head=["Марка","Наименование","Кол-во",m.itemLabel,m.totalLabel].join("\t"),body=arr(rows).map(x=>[x.mark||x.title||"",x.name||"",fmtRaw(x.qty??x.count),fmtRaw(x.unit_volume??x.volume_one),fmtRaw(markTotal(x))].join("\t")).join("\n");return body?`${head}\n${body}`:head};
  const mountedTotal=x=>{const q=num(x.qty??x.count);if(!q)return 0;return markTotal(x)*(Math.min(q,num(x.mounted??x.done))/q)};
  const usageText=set=>{const a=[...set||[]];if(a.includes("reports")&&a.includes("deliveries"))return"Марка используется в отчётах и накладных";if(a.includes("reports"))return"Марка используется в ежедневных отчётах";if(a.includes("deliveries"))return"Марка используется в накладных";return""};
  function buildUsage(){
   const all=items(),byId=new Map(all.map(x=>[String(x.id),x])),byComposite=new Map(),byCode=new Map(),byMark=new Map();usage=new Map();usageDetails=new Map();
   const addIndex=(map,key,id)=>{if(!key)return;if(!map.has(key))map.set(key,new Set());map.get(key).add(id)};
   all.forEach(x=>{const id=String(x.id),m=norm(x.mark||x.title),wid=String(x.work_type_id||""),code=norm(x.project_code);addIndex(byComposite,`${wid}|${code}|${m}`,id);addIndex(byCode,`${code}|${m}`,id);addIndex(byMark,m,id)});
   const markUsed=(id,source,record)=>{id=String(id||"");if(!byId.has(id))return;if(!usage.has(id))usage.set(id,new Set());usage.get(id).add(source);if(!record)return;const rd=record.data||record,detail={source,id:String(record.id||rd.id||""),date:rd.date||rd.report_date||rd.delivery_date||rd.invoice_date||record.created_at||"",number:rd.number||rd.no||rd.invoice_number||rd.delivery_number||""},list=usageDetails.get(id)||[],key=`${source}|${detail.id}`;if(detail.id&&!list.some(x=>`${x.source}|${x.id}`===key)){list.push(detail);usageDetails.set(id,list)}};
   const resolveObject=(obj,source,record)=>{
    if(!obj||typeof obj!=="object")return;
    const wid=String(obj.work_type_id??obj.workTypeId??""),service=obj.accounting_type==="service"||obj.is_service===true||norm(obj.unit)==="услуга"||(wid&&serviceWorkIds().has(wid));if(service)return;
    const direct=obj.mark_id??obj.markId??obj.mark_record_id??obj.markRecordId;
    if(direct!=null&&direct!=="")markUsed(direct,source,record);
    const ids=obj.mark_ids??obj.markIds;if(Array.isArray(ids))ids.forEach(id=>markUsed(id,source,record));
    const text=norm(obj.mark??obj.mark_name??obj.markName??obj.position_mark??obj.positionMark);
    if(text){const wid=String(obj.work_type_id??obj.workTypeId??""),code=norm(obj.project_code??obj.projectCode??obj.code),sets=[];if(wid||code)sets.push(byComposite.get(`${wid}|${code}|${text}`));if(code)sets.push(byCode.get(`${code}|${text}`));sets.push(byMark.get(text));for(const s of sets){if(s&&s.size===1){markUsed([...s][0],source,record);break}}}
    for(const v of Object.values(obj)){if(v&&typeof v==="object"){if(Array.isArray(v))v.forEach(x=>resolveObject(x,source,record));else resolveObject(v,source,record)}}
   };
   reportRows.forEach(r=>resolveObject(r.data||r,"reports",r));deliveryRows.forEach(r=>resolveObject(r.data||r,"deliveries",r));
  }
  buildUsage();
  const isUsed=x=>usage.has(String(x.id));
  const workUsed=wid=>items().some(x=>String(x.work_type_id||"")===String(wid)&&isUsed(x));
  const workLocked=wid=>workUsed(wid)&&!canFix();
  async function syncLinks(){await refreshReferences();const all=items(),byId=new Map(all.map(x=>[x.id,x])),wt=new Map(workTypes().map(w=>[w.id,w])),idx=new Map(),add=(k,x)=>{if(!idx.has(k))idx.set(k,[]);idx.get(k).push(x)};all.forEach(x=>{const m=norm(x.mark||x.title);add(`${x.work_type_id||""}|${norm(x.project_code)}|${m}`,x);add(`*|${norm(x.project_code)}|${m}`,x);add(`*|*|${m}`,x)});const find=o=>{const t=norm(o.mark??o.mark_name??o.markName);if(!t)return null;for(const k of[`${o.work_type_id??""}|${norm(o.project_code)}|${t}`,`*|${norm(o.project_code)}|${t}`,`*|*|${t}`]){const l=idx.get(k);if(l&&l.length===1)return l[0]}return null};let n=0;for(const[api,rows]of[[reportsApi,reportRows],[deliveriesApi,deliveryRows]])for(const r of rows){const copy=JSON.parse(JSON.stringify(r)),body=copy.data||copy;let hit=false;const walk=o=>{if(!o||typeof o!=="object")return;if(Array.isArray(o)){o.forEach(walk);return}const key=o.mark_id!=null&&o.mark_id!==""?"mark_id":o.markId!=null&&o.markId!==""?"markId":null;if(key&&o.accounting_type!=="service"&&o.is_service!==true){const m=byId.get(String(o[key]))||find(o);if(m){const w=wt.get(String(m.work_type_id||"")),moved=Boolean(m.work_type_id)&&String(o.work_type_id??"")!==String(m.work_type_id),set=(f,v)=>{if(v===undefined||v===null)return;if(f in o||moved){if(String(o[f]??"")!==String(v)){o[f]=typeof o[f]==="number"&&v!==""&&Number.isFinite(Number(v))?Number(v):v;hit=true}}};set(key,m.id);if("work_type_id"in o||moved)set("work_type_id",m.work_type_id||"");if("work_type"in o)set("work_type",m.work_type||w?.name||"");if("project_code"in o)set("project_code",m.project_code||w?.code||"");if("mark"in o)set("mark",m.mark||m.title||"");if("name"in o)set("name",m.name||"");if(moved&&"unit"in o)set("unit",m.unit||w?.unit||"")}}for(const v of Object.values(o))if(v&&typeof v==="object")walk(v)};walk(body);if(hit){await api.update(r.id,{record_type:copy.record_type,title:copy.title,data:copy.data});n++}}if(n)await refreshReferences();return n}
 async function refreshReferences(){[reportRows,deliveryRows]=await Promise.all([reportsApi.list().catch(()=>[]),deliveriesApi.list().catch(()=>[])]);buildUsage()}
  function workCards(){return workTypes().map(w=>{const locked=workLocked(w.id),title=locked?"Ведомость нельзя заменить: одна или несколько марок используются в отчётах или накладных":"Загрузить или заменить ведомость";return`<div class="marks-work-card ${active===w.id?"on":""} ${locked?"locked":""}" data-work="${w.id}" draggable="true" title="Перетащите, чтобы поменять местами" role="button" tabindex="0"><span class="mwc-title">${esc(workLabel(w.name))}</span><span class="mwc-code">${esc([w.code,w.code2].filter(Boolean).join(" / ")||"Шифр не указан")}</span><span class="mwc-meta">${countFor(w.id)} поз. · ${esc(w.unit||"ед.")}</span>${canEdit()?`<button type="button" class="mwc-import ${locked?"locked":""}" data-import="${w.id}" ${locked?"disabled":""} title="${esc(title)}">${locked?"🔒 Ведомость используется":"＋ Загрузить ведомость"}</button>`:""}</div>`}).join("")}
  function statsHtml(base){
   if(active!=="all"){
    const w=workTypes().find(x=>x.id===active),unit=w?.unit||base[0]?.unit||"",m=measureMeta(unit),project=base.reduce((s,x)=>s+markTotal(x),0),mounted=base.reduce((s,x)=>s+mountedTotal(x),0),pct=project?Math.round(mounted/project*100):0;
    return `<div class="marks-stats"><div class="marks-stat"><span>Позиций</span><b>${base.length}</b></div><div class="marks-stat"><span>${esc(projectLabel(m.kind))}</span><b>${fmt(project)} ${esc(unit)}</b></div><div class="marks-stat"><span>Смонтировано</span><b>${fmt(mounted)} ${esc(unit)}</b></div><div class="marks-stat"><span>Осталось</span><b>${fmt(Math.max(0,project-mounted))} ${esc(unit)}</b></div><div class="marks-stat good"><span>Готовность</span><b>${pct}%</b></div></div>`;
   }
   const groups=workTypes().map(w=>{const rows=base.filter(x=>String(x.work_type_id||"")===w.id);if(!rows.length)return"";const m=measureMeta(w.unit),project=rows.reduce((s,x)=>s+markTotal(x),0),mounted=rows.reduce((s,x)=>s+mountedTotal(x),0),pct=project?Math.round(mounted/project*100):0;return`<div class="marks-unit-summary accent-${esc(m.accent)}"><div><strong>${esc(workLabel(w.name))}</strong><small>${esc([w.code,w.code2].filter(Boolean).join(" / ")||"Без шифра")} · ${esc(w.unit||"ед.")}</small></div><div><span>${esc(m.totalLabel)}</span><b>${fmt(project)} ${esc(w.unit)}</b></div><div><span>Смонтировано</span><b>${fmt(mounted)} ${esc(w.unit)}</b></div><div><span>Осталось</span><b>${fmt(Math.max(0,project-mounted))} ${esc(w.unit)}</b></div><div><span>Готовность</span><b>${pct}%</b></div></div>`}).join("");
   return `<div class="marks-all-summary"><div class="marks-stat marks-total-positions"><span>Всего позиций</span><b>${base.length}</b></div>${groups||'<div class="marks-empty">Ведомость пока пустая</div>'}</div>`;
  }
  function logDialog(){return `<dialog id="markLogDialog" class="mark-usage-dialog mark-log-dialog"><div class="form-heading"><div><h2>Журнал правок ведомости</h2><p class="form-subtitle" id="markLogSub"></p></div><button type="button" class="dialog-x" id="markLogX">×</button></div><div id="markLogList" class="mark-log-list"></div><div class="actions"><button type="button" id="markLogClose">Закрыть</button></div></dialog><dialog id="markRescaleDialog" class="mark-edit-dialog"><form id="markRescaleForm"><div class="form-heading"><div><h2>Пересчитать кг ↔ т</h2><p class="form-subtitle" id="markRescaleSub"></p></div><button type="button" class="dialog-x" id="markRescaleX">×</button></div><label class="mark-rescale-opt"><input type="radio" name="k" value="0.001" checked><span>Значения записаны в кг, а должны быть в т — разделить на 1000</span></label><label class="mark-rescale-opt"><input type="radio" name="k" value="1000"><span>Значения записаны в т, а должны быть в кг — умножить на 1000</span></label><div class="mark-rescale-sum" id="markRescaleSum"></div><div class="actions"><button type="button" id="markRescaleCancel">Отмена</button><button type="submit" class="primary">Пересчитать</button></div></form></dialog>`}
  function usageDialog(){return `<dialog id="markUsageDialog" class="mark-usage-dialog"><div class="form-heading"><div><h2 id="markUsageTitle">Где используется марка</h2><p class="form-subtitle">Ежедневные отчёты и накладные с этой маркой</p></div><button type="button" class="dialog-x" id="markUsageX">×</button></div><div id="markUsageList" class="mark-usage-list"></div><div class="actions"><button type="button" id="markUsageClose">Закрыть</button></div></dialog>`}
  function draw(){
   const all=items(),base=all.filter(x=>(active==="all"||String(x.work_type_id||"")===active)&&(!query||`${x.mark||x.title||""} ${x.name||""}`.toLowerCase().includes(query))),filtered=base.filter(x=>statusFilter==="all"||(statusFilter==="done"?state(x)==="done":state(x)!=="done")),totalPages=Math.max(1,Math.ceil(filtered.length/pageSize));page=Math.min(page,totalPages);const shown=filtered.slice((page-1)*pageSize,page*pageSize),selectedWork=workTypes().find(x=>x.id===active),selectedMeta=measureMeta(selectedWork?.unit||"");
   const lockedActive=active!=="all"&&workLocked(active),fixHint=active!=="all"&&workUsed(active)&&canFix(),lockHint=lockedActive?'<div class="marks-lock-hint">🔒 Ведомость используется в ежедневных отчётах или накладных. Чтобы загрузить новую ведомость, сначала уберите эти марки из отчётов и накладных. Исправить её может администратор.</div>':fixHint?'<div class="marks-lock-hint fix">✎ Ведомость используется в отчётах и накладных. Вам разрешено её исправлять: строки с той же маркой при загрузке исправленной ведомости обновляются и остаются в отчётах.</div>':"";
   const itemHead=active!=="all"?selectedMeta.itemLabel:"Значение 1 ед.",totalHead=active!=="all"?selectedMeta.totalLabel:"Итого";
   app.innerHTML=`<div class="marks-page"><div class="marks-top"><button class="back" id="marksBack">← Назад</button><div><h1>Ведомость марок</h1><p>${esc(o?.name||"")}</p></div></div><div class="marks-work-types"><div class="marks-work-head"><div><b>Виды работ</b><span>Выберите вид работ для просмотра или загрузки ведомости марок</span></div></div><div class="marks-work-grid"><div class="marks-work-card ${active==="all"?"on":""}" data-work="all" role="button" tabindex="0"><span class="mwc-title">Все виды работ</span><span class="mwc-code">Общая ведомость</span><span class="mwc-meta">${all.length} позиций</span></div>${workCards()}</div></div>${lockHint}${statsHtml(base)}<div class="marks-tools"><input id="marksSearch" value="${esc(query)}" placeholder="Поиск по марке или наименованию…"><div class="marks-filter-tabs"><button data-status="all" class="${statusFilter==="all"?"on":""}">Все</button><button data-status="done" class="${statusFilter==="done"?"on":""}">Смонтировано</button><button data-status="left" class="${statusFilter==="left"?"on":""}">Осталось</button></div>${canFix()&&active!=="all"?'<button type="button" class="mtool" id="markRescale" title="Пересчитать значения 1 ед. и итог всех марок вида работ">⚖ Пересчитать кг ↔ т</button>':""}${canEdit()?'<button type="button" class="mtool" id="markLog">🕘 Журнал правок</button>':""}${canEdit()&&active!=="all"?'<button class="primary" id="markAdd">＋ Добавить марку</button>':""}</div><div class="marks-table"><div class="marks-head ${canEdit()?"with-actions":""}"><span>Марка</span><span>Наименование</span><span>Кол-во</span><span>${esc(itemHead)}</span><span>${esc(totalHead)}</span><span>Статус</span><span>Факт монтажа</span><span>Прогресс</span>${canEdit()?"<span></span>":""}</div>${shown.length?shown.map(x=>{const q=num(x.qty??x.count),uv=num(x.unit_volume??x.volume_one),d=Math.min(q,num(x.mounted??x.done)),total=markTotal(x),st=state(x),manual=x.manual_status;let label=st==="done"?"Смонтировано":st==="partial"?"Частично":"Не начато",badge=st;if(manual==="added"){label="Добавлено";badge="changed"}else if(manual==="changed"){label="Изменено";badge="changed"}const p=q?Math.min(100,Math.round(d/q*100)):0,used=isUsed(x),reason=usageText(usage.get(String(x.id))),links=(usageDetails.get(String(x.id))||[]).length;return`<div class="marks-row ${canEdit()?"with-actions":""} mark-row-${badge}"><div class="mark-title-cell"><b>${esc(x.mark||x.title||"—")}</b>${links?`<button type="button" class="mark-used-btn" data-mark-usage="${x.id}" title="Есть в отчётах и накладных: ${links}. Нажмите, чтобы посмотреть"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 1.5h5.5L13 5v9.5H4z"/><path d="M9.5 1.5V5H13M6 8h5M6 10.5h5"/></svg>${links}</button>`:""}</div><span>${esc(x.name||"")}</span><span>${fmt(q)}</span><span>${fmt(uv)} ${esc(x.unit||"")}</span><span>${fmt(total)} ${esc(x.unit||"")}</span><span><i class="mark-badge ${badge}">${label}</i></span><span>${fmt(d)} / ${fmt(q)}</span><span class="marks-bar ${st}"><i style="width:${p}%"></i></span>${canEdit()?`<span class="mark-actions"><button data-edit-mark="${x.id}" title="Редактировать">${editIco()}</button>${used&&!canFix()?`<button data-delete-mark="${x.id}" disabled class="locked" title="${esc(reason+". Сначала удалите её использование. Удалить может администратор.")}">🔒</button>`:`<button data-delete-mark="${x.id}" title="${esc(used?reason+". Удалить всё равно":"Удалить")}">${delIco()}</button>`}</span>`:""}</div>`}).join(""):'<div class="marks-empty">По выбранному фильтру марок нет</div>'}</div>${filtered.length>pageSize?`<div class="marks-pagination"><span>Показано ${(page-1)*pageSize+1}–${Math.min(page*pageSize,filtered.length)} из ${filtered.length}</span><div><button data-page="prev" ${page===1?"disabled":""}>←</button><b>Страница ${page} из ${totalPages}</b><button data-page="next" ${page===totalPages?"disabled":""}>→</button></div></div>`:""}${canEdit()?dialogs()+logDialog():""}${usageDialog()}</div>`;bind(totalPages)}
  function dialogs(){return `<dialog id="markEditDialog" class="mark-edit-dialog"><form id="markEditForm"><input type="hidden" name="id"><input type="hidden" name="work_type_id"><div class="form-heading"><div><h2 id="markEditTitle">Редактировать марку</h2><p class="form-subtitle">Данные позиции ведомости</p></div><button type="button" class="dialog-x" id="markEditX">×</button></div><label>Марка<input name="mark" required></label><label>Наименование<input name="name"></label><div class="mark-edit-grid"><label>Кол-во<input name="qty" required inputmode="decimal"></label><label id="markUnitVolumeLabel">Объём 1 ед.<input name="unit_volume" required inputmode="decimal"></label></div>${canFix()?'<div class="mark-edit-grid"><label>Ед. изм.<input name="unit" placeholder="как у вида работ"></label><label>Итого<input name="total_value" inputmode="decimal" placeholder="= кол-во × 1 ед."></label></div>':""}<div class="mark-edit-log" id="markEditLog" hidden></div><div class="actions"><button type="button" id="markEditCancel">Отмена</button><button type="submit" class="primary">Сохранить</button></div></form></dialog><dialog id="marksImport" class="marks-import-dialog"><form id="marksImportForm"><input type="hidden" name="work_type_id"><div class="form-heading"><div><h2>Загрузить ведомость марок</h2><p id="marksImportWork" class="form-subtitle"></p></div><button type="button" class="dialog-x" id="marksImportX">×</button></div><p class="marks-import-note">Excel или вставка из таблицы. Колонки: <b>Марка | Наименование | Кол-во | Объём 1 ед. | Общий объём</b>. Пятый столбец необязателен, но если он есть — программа использует его как точный итог. Если ведомость уже есть и её марки не используются, новая загрузка полностью заменит старую.</p><div class="marks-excel-actions"><button type="button" class="primary" id="marksExcelSelect">Выбрать Excel (.xlsx/.xls)</button><button type="button" id="marksExcelExample">Скачать пример Excel</button><span id="marksExcelStatus">Файл не выбран</span></div><div class="marks-import-or"><span>или вставьте строки вручную</span></div><textarea name="rows" placeholder="М1 Балка 1000 0,7 700" aria-describedby="marksImportFeedback"></textarea><div class="marks-import-feedback" id="marksImportFeedback" role="status" aria-live="polite" hidden></div><div id="marksImportPreviewWrap" hidden><div class="marks-import-or"><span id="marksImportPreviewTitle">Предпросмотр ведомости</span></div><textarea id="marksImportPreview" readonly></textarea></div><div class="actions"><button type="button" id="marksImportCancel">Отмена</button><button type="submit" class="primary">Загрузить ведомость</button></div></form></dialog>`}
  function parseManual(text){
   const output=[],lines=String(text||"").split(/\r?\n/);
   const numeric=v=>Number.isFinite(parseNum(v));
   const spaceColumns=line=>{
    const parts=line.trim().split(/\s+/);
    if(parts.length<4)throw new Error("Укажите марку, наименование, количество и вес одной единицы");
    const candidates=parts.slice(-3),three=candidates.every(numeric);
    const qty3=three?parseNum(candidates[0]):NaN,unit3=three?parseNum(candidates[1]):NaN,total3=three?parseNum(candidates[2]):NaN;
    // For single-space input, a trailing number may belong to a product name.
    const plausible=three&&parts.length>=5&&Math.abs(qty3*unit3-total3)<=Math.max(.01,Math.abs(total3)*.05);
    const numericCount=plausible?3:2;
    if(parts.length-numericCount<2||!parts.slice(-numericCount).every(numeric))throw new Error("Не удалось определить числовые колонки");
    return[parts[0],parts.slice(1,-numericCount).join(" "),...parts.slice(-numericCount)]
   };
   for(let index=0;index<lines.length;index++){
    const line=lines[index].trim();
    if(!line)continue;
    if(/^марка(?:\s|[;|]|$)/i.test(line)&&/наименование/i.test(line)&&/(кол[\s-]*во|количество)/i.test(line))continue;
    try{
     let columns=/[\t;]/.test(line)?line.split(/[\t;]/).map(x=>x.trim()):
      /\s{2,}/.test(line)?line.split(/\s{2,}/).map(x=>x.trim()):spaceColumns(line);
     // Recover rows whose entire pasted line was previously stored as a mark.
     if(columns.length>=5&&columns[0].includes(" ")&&!columns[1]&&
      columns.slice(2,5).every(x=>!x||parseNum(x)===0))columns=spaceColumns(columns[0]);
     if(columns.length<4)throw new Error("Нужно минимум четыре колонки");
     const c=columns.length>5?[columns[0],columns.slice(1,-3).join(" "),...columns.slice(-3)]:columns;
     const mark=String(c[0]||"").trim(),name=String(c[1]||"").trim();
     const qty=parseNum(c[2]),unit_volume=parseNum(c[3]);
     const hasTotal=c[4]!==undefined&&String(c[4]).trim()!=="";
     const total_value=hasTotal?parseNum(c[4]):qty*unit_volume;
     if(!mark||!name)throw new Error("Не заполнена марка или наименование");
     if(!Number.isFinite(qty)||qty<=0)throw new Error("Количество должно быть больше нуля");
     if(!Number.isFinite(unit_volume)||unit_volume<0)throw new Error("Неверный вес/объём одной единицы");
     if(!Number.isFinite(total_value)||total_value<0)throw new Error("Неверный общий вес/объём");
     output.push({mark,name,qty,unit_volume,total_value})
    }catch(error){
     throw new Error("Строка "+(index+1)+": "+error.message+".\n"+line)
    }
   }
   return output
  }
  function bind(totalPages){
   document.getElementById("marksBack").onclick=()=>location.hash=`/objects/object/${oid}`;
   document.querySelectorAll("[data-work]").forEach(b=>b.onclick=e=>{if(e.target.closest("[data-import]"))return;active=b.dataset.work;page=1;draw()});
   let dragId="";document.querySelectorAll(".marks-work-card[draggable]").forEach(c=>{c.ondragstart=e=>{dragId=c.dataset.work;c.classList.add("dragging");try{e.dataTransfer.effectAllowed="move";e.dataTransfer.setData("text/plain",dragId)}catch{}};c.ondragend=()=>{c.classList.remove("dragging");document.querySelectorAll(".marks-work-card.drop-before,.marks-work-card.drop-after").forEach(x=>x.classList.remove("drop-before","drop-after"))};c.ondragover=e=>{if(!dragId||dragId===c.dataset.work)return;e.preventDefault();const r=c.getBoundingClientRect(),after=e.clientX>r.left+r.width/2;c.classList.toggle("drop-after",after);c.classList.toggle("drop-before",!after)};c.ondragleave=()=>c.classList.remove("drop-before","drop-after");c.ondrop=e=>{e.preventDefault();const to=c.dataset.work,after=c.classList.contains("drop-after");c.classList.remove("drop-before","drop-after");if(!dragId||dragId===to)return;const ids=workTypes().map(w=>w.id).filter(id=>id!==dragId);ids.splice(ids.indexOf(to)+(after?1:0),0,dragId);saveOrder(ids);dragId="";draw()}});
   document.querySelectorAll("[data-status]").forEach(b=>b.onclick=()=>{statusFilter=b.dataset.status;page=1;draw()});
   const s=document.getElementById("marksSearch");s.oninput=e=>{query=e.target.value.toLowerCase();page=1;draw();const n=document.getElementById("marksSearch");n.focus();n.setSelectionRange(n.value.length,n.value.length)};
   document.querySelectorAll("[data-page]").forEach(b=>b.onclick=()=>{page+=b.dataset.page==="next"?1:-1;page=Math.max(1,Math.min(totalPages,page));draw()});
   const ud=document.getElementById("markUsageDialog"),ul=document.getElementById("markUsageList"),ut=document.getElementById("markUsageTitle"),closeUsage=()=>ud.close();
   document.getElementById("markUsageX").onclick=closeUsage;document.getElementById("markUsageClose").onclick=closeUsage;
   document.querySelectorAll("[data-mark-usage]").forEach(b=>b.onclick=()=>{const x=items().find(r=>String(r.id)===b.dataset.markUsage),refs=usageDetails.get(String(x?.id))||[];ut.textContent=`Где используется марка «${x?.mark||x?.title||""}»`;ul.innerHTML=refs.length?refs.map((r,i)=>{const label=r.source==="reports"?`Отчёт от ${fmtDate(r.date)}`:`Накладная${r.number?` №${esc(r.number)}`:""} от ${fmtDate(r.date)}`;return`<button type="button" class="mark-usage-item" data-usage-index="${i}"><span><b>${label}</b><small>${r.source==="reports"?"Ежедневный отчёт":"Накладная"}</small></span><i>Перейти →</i></button>`}).join(""):'<div class="mark-usage-empty">Марка пока не используется ни в отчётах, ни в накладных.</div>';ul.querySelectorAll("[data-usage-index]").forEach(btn=>btn.onclick=()=>{const r=refs[Number(btn.dataset.usageIndex)];ud.close();if(r.source==="reports"){location.hash=`/objects/object/${oid}/reports/${r.id}`}else{sessionStorage.setItem(`ir-open-delivery-${oid}`,String(r.id));location.hash=`/objects/object/${oid}/deliveries`}});ud.showModal()});
   if(!canEdit())return;
   const ld=document.getElementById("markLogDialog"),closeLog=()=>ld.close();document.getElementById("markLogX").onclick=closeLog;document.getElementById("markLogClose").onclick=closeLog;
   document.getElementById("markLog").onclick=async()=>{const w=workTypes().find(x=>x.id===active),rows=items().filter(x=>active==="all"||String(x.work_type_id||"")===active);const list=rows.flatMap(x=>arr(x.history).map(h=>({...h,mark:x.mark||x.title||""})));const gone=await root.section("ai-training").list().catch(()=>[]);gone.filter(r=>r.record_type==="mark_removed"||r.data?.record_type==="mark_removed").map(r=>r.data||{}).filter(d=>d.at&&(active==="all"||String(d.work_type_id||"")===active)).forEach(d=>list.push({at:d.at,by:d.by||"",mark:d.mark||"",what:`Удалена${d.used?" (была в отчётах)":""}${d.qty?` · кол-во ${fmt(d.qty)}`:""}`}));list.sort((a,b)=>String(b.at).localeCompare(String(a.at)));document.getElementById("markLogSub").textContent=(w?workLabel(w.name):"Все виды работ")+` · правок: ${list.length}`;document.getElementById("markLogList").innerHTML=list.length?list.slice(0,300).map(h=>`<div class="mark-log-item"><span>${esc(fmtWhen(h.at))}</span><b>${esc(h.mark)}</b><i>${esc(h.by||"")}</i><p>${esc(h.what||"")}</p></div>`).join(""):'<div class="mark-usage-empty">Правок пока нет. Журнал ведётся с версии 1.12.464.</div>';ld.showModal()};
   const rd=document.getElementById("markRescaleDialog"),rf=document.getElementById("markRescaleForm"),closeRs=()=>rd.close();document.getElementById("markRescaleX").onclick=closeRs;document.getElementById("markRescaleCancel").onclick=closeRs;
   const rsRows=()=>items().filter(x=>String(x.work_type_id||"")===active),rsSum=()=>{const k=Number(rf.elements.k.value),w=workTypes().find(x=>x.id===active),t=rsRows().reduce((s,x)=>s+markTotal(x),0);document.getElementById("markRescaleSum").innerHTML=`Итого сейчас: <b>${fmt(t)} ${esc(w?.unit||"")}</b><br>После пересчёта: <b>${fmt(t*k)} ${esc(w?.unit||"")}</b><br><small>Количество штук и смонтированное не меняются.</small>`};
   rf.querySelectorAll("input[name=k]").forEach(r=>r.onchange=rsSum);
   document.getElementById("markRescale")?.addEventListener("click",()=>{const w=workTypes().find(x=>x.id===active);document.getElementById("markRescaleSub").textContent=`${workLabel(w?.name||"")} · ${rsRows().length} марок`;rf.reset();rsSum();rd.showModal()});
   rf.onsubmit=async e=>{e.preventDefault();const k=Number(rf.elements.k.value),label=k<1?"кг → т (÷1000)":"т → кг (×1000)";const btn=rf.querySelector("button[type=submit]");btn.disabled=true;try{for(const x of rsRows()){const data={...x};delete data.id;delete data.title;data.unit_volume=num(x.unit_volume??x.volume_one)*k;const raw=x.total_value??x.total_volume;if(raw!==undefined&&raw!==null&&String(raw).trim()!=="")data.total_value=parseNum(raw)*k;if(data.total_volume!==undefined&&data.total_volume!==null&&String(data.total_volume).trim()!=="")data.total_volume=parseNum(data.total_volume)*k;withLog(data,`Пересчёт ${label}: итог ${fmt(markTotal(x))} → ${fmt(markTotal(data))}`);await marksApi.update(x.id,{record_type:"item",title:x.mark||x.title,data})}markRows=await marksApi.list();await syncLinks();buildUsage();rd.close();draw()}finally{btn.disabled=false}};
   const ed=document.getElementById("markEditDialog"),ef=document.getElementById("markEditForm"),openEdit=(x,wid)=>{ef.reset();const work=workTypes().find(w=>w.id===String(x?.work_type_id||wid||active));ef.elements.id.value=x?.id||"";ef.elements.work_type_id.value=work?.id||"";ef.elements.mark.value=x?.mark||x?.title||"";ef.elements.name.value=x?.name||"";ef.elements.qty.value=x?inputNum(x.qty??x.count):"1";ef.elements.unit_volume.value=x?inputNum(x.unit_volume??x.volume_one):"0";if(ef.elements.unit){ef.elements.unit.value=x?.unit||work?.unit||"";const t=x?markTotal(x):0,auto=num(x?.qty??x?.count)*num(x?.unit_volume??x?.volume_one);ef.elements.total_value.value=x&&Math.abs(t-auto)>1e-9?inputNum(t):""}const lg=document.getElementById("markEditLog"),hist=arr(x?.history).slice(-5).reverse();lg.hidden=!hist.length;lg.innerHTML=hist.length?"<b>Последние правки</b>"+hist.map(h=>`<div><span>${esc(fmtWhen(h.at))} · ${esc(h.by||"")}</span>${esc(h.what||"")}</div>`).join(""):"";document.getElementById("markEditTitle").textContent=x?"Редактировать марку":"Добавить марку";const meta=measureMeta(work?.unit);document.getElementById("markUnitVolumeLabel").childNodes[0].nodeValue=meta.itemLabel;ed.showModal()};
   document.getElementById("markEditX").onclick=()=>ed.close();document.getElementById("markEditCancel").onclick=()=>ed.close();document.getElementById("markAdd")?.addEventListener("click",()=>openEdit(null,active));document.querySelectorAll("[data-edit-mark]").forEach(b=>b.onclick=()=>openEdit(items().find(x=>String(x.id)===b.dataset.editMark)));
   document.querySelectorAll("[data-delete-mark]").forEach(b=>b.onclick=async()=>{const x=items().find(r=>String(r.id)===b.dataset.deleteMark);await refreshReferences();const usedNow=isUsed(x);if(usedNow&&!canFix()){alert(`${usageText(usage.get(String(x.id)))}.\n\nСначала уберите эту марку из отчётов и накладных, где она есть.`);draw();return}if(!await irConfirm(usedNow?`${usageText(usage.get(String(x.id)))} (${(usageDetails.get(String(x.id))||[]).length}).\n\nУдалить марку «${x?.mark||x?.title||""}» всё равно? Записи в отчётах и накладных останутся. Если такая марка есть в другом виде работ, они сами перейдут на неё (вид работ сменится).`:`Удалить марку «${x?.mark||x?.title||""}»?`))return;await marksApi.remove(x.id);await root.section("ai-training").create({record_type:"mark_removed",title:String(x?.mark||x?.title||""),data:{mark:String(x?.mark||x?.title||""),name:String(x?.name||""),work_type_id:String(x?.work_type_id||""),volume:String(x?.volume||""),ai_created:x?.ai_created===true,qty:num(x?.qty??x?.count),total:markTotal(x),by:who(),used:usedNow,at:new Date().toISOString()}}).catch(()=>null);markRows=await marksApi.list();await syncLinks();buildUsage();draw()});
   ef.onsubmit=async e=>{e.preventDefault();const fd=new FormData(ef),id=fd.get("id"),wid=String(fd.get("work_type_id")),w=workTypes().find(x=>x.id===wid),q=parseNum(fd.get("qty")),uv=parseNum(fd.get("unit_volume"));if(!w||!Number.isFinite(q)||!Number.isFinite(uv))return alert("Проверьте количество и значение 1 ед.");const fix=canFix()&&ef.elements.total_value,tRaw=fix?String(fd.get("total_value")||"").trim():"",tv=tRaw?parseNum(tRaw):q*uv;if(!Number.isFinite(tv)||tv<0)return alert("Проверьте итог");const old=id?items().find(x=>String(x.id)===String(id)):null,payload={record_type:"item",title:fd.get("mark"),data:{...(old||{}),work_type_id:wid,work_type:w.name,project_code:w.code,unit:fix?String(fd.get("unit")||"").trim()||w.unit:w.unit,mark:fd.get("mark"),name:fd.get("name"),qty:q,unit_volume:uv,total_value:tv,mounted:num(old?.mounted??old?.done),received:num(old?.received??old?.got),manual_status:id?"changed":"added"}};delete payload.data.id;delete payload.data.title;withLog(payload.data,old?diffText(old,payload.data):"Добавлена вручную");if(id)await marksApi.update(id,payload);else await marksApi.create(payload);markRows=await marksApi.list();await syncLinks();buildUsage();ed.close();draw()};
   const d=document.getElementById("marksImport"),f=document.getElementById("marksImportForm"),previewWrap=document.getElementById("marksImportPreviewWrap"),preview=document.getElementById("marksImportPreview"),previewTitle=document.getElementById("marksImportPreviewTitle"),manual=f.querySelector('textarea[name="rows"]'),feedback=document.getElementById("marksImportFeedback"),setPreview=(rows,w,title)=>{const list=arr(rows);previewWrap.hidden=!list.length;previewTitle.textContent=title||"Предпросмотр ведомости";preview.value=list.length?previewText(list,w?.unit):""};
    let previousRows=[];
    const updateManualPreview=()=>{
     const raw=manual.value.trim(),w=workTypes().find(x=>x.id===String(f.elements.work_type_id.value));
     if(!raw){
      feedback.hidden=true;feedback.textContent="";feedback.className="marks-import-feedback";
      setPreview(previousRows,w,previousRows.length?"Уже загруженная ведомость · "+previousRows.length+" строк":"");
      preview.readOnly=document.getElementById("marksExcelStatus").classList.contains("ready");
      return
     }
     preview.readOnly=true;
     try{
      const rows=parseManual(raw);
      if(!rows.length)throw new Error("Введите хотя бы одну строку данных");
      setPreview(rows,w,"Предпросмотр НОВОЙ ведомости · "+rows.length+" строк");
      feedback.textContent="✓ Распознано "+rows.length+" строк. Чтобы записать данные, нажмите «Сохранить ведомость».";
      feedback.className="marks-import-feedback valid";feedback.hidden=false
     }catch(err){
      setPreview([],w,"");
      feedback.textContent=err?.message||String(err);
      feedback.className="marks-import-feedback invalid";feedback.hidden=false
     }
    };
    manual.addEventListener("input",updateManualPreview);
   document.querySelectorAll("[data-import]").forEach(b=>b.onclick=async e=>{e.stopPropagation();const wid=b.dataset.import,w=workTypes().find(x=>x.id===wid);await refreshReferences();if(workLocked(wid)){alert("Загрузка новой ведомости заблокирована.\n\nОдна или несколько марок этого вида работ используются в ежедневных отчётах или накладных. Сначала удалите их использование.");draw();return}excelRows=null;excelFile="";f.reset();f.elements.work_type_id.value=w.id;const excelStatus=document.getElementById("marksExcelStatus");excelStatus.textContent="Файл не выбран";excelStatus.classList.remove("ready");document.getElementById("marksImportWork").textContent=`${w.name} · ${[w.code,w.code2].filter(Boolean).join(" / ")} · ${w.unit}`;const current=items().filter(x=>String(x.work_type_id||"")===wid);previousRows=current;setPreview(current,w,current.length?`Уже загруженная ведомость · ${current.length} строк`:"");feedback.hidden=true;feedback.textContent="";feedback.className="marks-import-feedback";d.showModal()});
   document.getElementById("marksImportX").onclick=()=>d.close();document.getElementById("marksImportCancel").onclick=()=>d.close();
   document.getElementById("marksExcelSelect").onclick=async()=>{try{const result=await irProject.marksExcel?.select?.();if(!result)return;excelRows=arr(result.rows);excelFile=result.name||"Excel";const w=workTypes().find(x=>x.id===String(f.elements.work_type_id.value));document.getElementById("marksExcelStatus").textContent=`${excelFile} · ${excelRows.length} строк`;document.getElementById("marksExcelStatus").classList.add("ready");manual.value="";feedback.hidden=true;feedback.textContent="";feedback.className="marks-import-feedback";setPreview(excelRows,w,`Предпросмотр выбранного файла · ${excelRows.length} строк`)}catch(err){alert(err.message||String(err))}};
   document.getElementById("marksExcelExample").onclick=async()=>{try{await irProject.marksExcel?.saveExample?.()}catch(err){alert(err.message||String(err))}};
   f.onsubmit=async e=>{e.preventDefault();const fd=new FormData(f),wid=String(fd.get("work_type_id")),w=workTypes().find(x=>x.id===wid);await refreshReferences();if(workLocked(wid)){alert("Нельзя заменить ведомость: её марки используются в ежедневных отчётах или накладных. Сначала уберите их из этих отчётов и накладных.");d.close();draw();return}let rows;try{const entered=String(fd.get("rows")||"").trim();rows=entered?parseManual(entered):excelRows?.length?excelRows:[]}catch(error){alert(error?.message||String(error));return}if(!rows.length)return alert("Выберите Excel-файл или вставьте строки ведомости");const invalid=rows.find(x=>!x.mark||!Number.isFinite(Number(x.qty))||!Number.isFinite(Number(x.unit_volume)));if(invalid)return alert("В ведомости есть строки с неверными данными");const old=items().filter(x=>String(x.work_type_id||"")===wid),pool=new Map();old.forEach(x=>{const k=norm(x.mark||x.title);if(!pool.has(k))pool.set(k,[]);pool.get(k).push(x)});const plan=rows.map(x=>({x,prev:pool.get(norm(x.mark))?.shift()||null})),left=[...pool.values()].flat(),keep=left.filter(isUsed),drop=left.filter(x=>!isUsed(x));let gone=[];if(keep.length){const ans=await askLeft(keep);if(!ans)return;if(ans==="del")gone=keep.splice(0)}let upd=0,add=0;for(const {x,prev} of plan){const exact=Number(x.total_value),data={work_type_id:wid,work_type:w.name,project_code:w.code,unit:w.unit,mark:x.mark,name:x.name||"",qty:Number(x.qty),unit_volume:Number(x.unit_volume),total_value:Number.isFinite(exact)?exact:Number(x.qty)*Number(x.unit_volume)};if(prev){const merged={...prev,...data,mounted:num(prev.mounted??prev.done),received:num(prev.received??prev.got)};delete merged.id;delete merged.title;const what=diffText(prev,merged);if(!what)continue;withLog(merged,"Загрузка ведомости: "+what);await marksApi.update(prev.id,{record_type:"item",title:x.mark,data:merged});upd++}else{await marksApi.create({record_type:"item",title:x.mark,data:withLog({...data,mounted:0,received:0},old.length?"Добавлена загрузкой ведомости":"")});add++}}for(const x of drop)await marksApi.remove(x.id);for(const x of gone){await marksApi.remove(x.id);await root.section("ai-training").create({record_type:"mark_removed",title:String(x?.mark||x?.title||""),data:{mark:String(x?.mark||x?.title||""),name:String(x?.name||""),work_type_id:String(x?.work_type_id||""),volume:String(x?.volume||""),ai_created:x?.ai_created===true,qty:num(x?.qty??x?.count),total:markTotal(x),by:who(),used:true,via:"import",at:new Date().toISOString()}})}markRows=await marksApi.list();await syncLinks();if(old.length)setTimeout(()=>alert(`Ведомость сохранена: обновлено ${upd}, добавлено ${add}, удалено ${drop.length+gone.length}${gone.length?` (из них используемых в отчётах ${gone.length})`:""}${keep.length?`, оставлено используемых ${keep.length}`:""}.`),50);active=wid;page=1;excelRows=null;excelFile="";buildUsage();d.close();draw()};
  }
  draw();
 };
})();

;

/* #4: src/marks-editable-preview.js */
"use strict";
(()=>{
 const patch=()=>{
  document.querySelectorAll("#marksImportForm").forEach(form=>{
   if(form.dataset.editablePreview==="1")return;
   const preview=form.querySelector("#marksImportPreview"),wrap=form.querySelector("#marksImportPreviewWrap"),status=form.querySelector("#marksExcelStatus"),manual=form.querySelector('textarea[name="rows"]'),submit=form.querySelector('button[type="submit"]');
   if(!preview||!wrap||!manual||!submit)return;
   form.dataset.editablePreview="1";
   preview.removeAttribute("readonly");
   preview.spellcheck=false;
   submit.textContent="Сохранить ведомость";
   const hint=document.createElement("div");hint.className="marks-import-edit-hint";wrap.appendChild(hint);
   const syncMode=()=>{const excelReady=!!status?.classList.contains("ready"),hasManual=!!manual.value.trim();preview.readOnly=excelReady||hasManual;hint.textContent=hasManual?"Ниже показано, как программа разобрала новую строку. Для записи нажмите «Сохранить ведомость».":excelReady?"Предпросмотр Excel. Для изменения данных исправьте Excel или вставьте строки вручную выше.":"Это ранее сохранённая ведомость. Её можно исправить здесь либо ввести новые строки выше."};
   if(status)new MutationObserver(syncMode).observe(status,{childList:true,subtree:true,attributes:true,attributeFilter:["class"]});
   syncMode();
   manual.addEventListener("input",syncMode);
   const originalSubmit=form.onsubmit;
   form.onsubmit=async e=>{const editingCurrent=!wrap.hidden&&!status?.classList.contains("ready");if(editingCurrent&&!manual.value.trim()&&preview.value.trim())manual.value=preview.value;return originalSubmit?originalSubmit.call(form,e):undefined};
  });
 };
 new MutationObserver(patch).observe(document.documentElement,{childList:true,subtree:true});
 patch();
})();

;

/* #5: src/marks-summary-ui.js */
"use strict";
(()=>{
 const num=v=>{const n=Number(String(v??0).replace(",","."));return Number.isFinite(n)?n:0};
 const fmt=v=>{const n=num(v);return Number.isInteger(n)?String(n):String(Number(n.toFixed(4))).replace(".",",")};
 const oidFromHash=()=>{const m=String(location.hash||"").match(/\/objects\/object\/([^/]+)\/marks/);return m?decodeURIComponent(m[1]):""};
 const style=document.createElement("style");style.textContent=`.marks-overview-metrics{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px}.marks-overview-metrics .marks-stat{margin:0}.marks-summary-progress{height:6px;margin-top:7px;border-radius:999px;background:#e8edf1;overflow:hidden}.marks-summary-progress i{display:block;height:100%;border-radius:inherit;background:#2a9b63;transition:width .2s ease}@media(max-width:900px){.marks-overview-metrics{grid-template-columns:repeat(2,minmax(0,1fr))}}`;document.head.appendChild(style);
 let timer=0,requestId=0;
 function renameButtons(){document.querySelectorAll(".marks-work-card").forEach(card=>{const btn=card.querySelector(".mwc-import"),meta=card.querySelector(".mwc-meta");if(!btn||!meta)return;const m=meta.textContent.match(/(\d+)\s*поз/),count=m?Number(m[1]):0,wanted=count>0?"Редактировать":"＋ Загрузить ведомость";if(btn.textContent!==wanted)btn.textContent=wanted})}
 function progressLines(){document.querySelectorAll(".marks-unit-summary").forEach(row=>{const cells=[...row.children],ready=cells[cells.length-1],value=ready?.querySelector("b");if(!ready||!value)return;const pct=Math.max(0,Math.min(100,Number(String(value.textContent).replace(/[^0-9.,-]/g,"").replace(",","."))||0));let bar=ready.querySelector(".marks-summary-progress");if(!bar){bar=document.createElement("div");bar.className="marks-summary-progress";bar.innerHTML="<i></i>";ready.appendChild(bar)}const fill=bar.querySelector("i"),width=`${pct}%`;if(fill.style.width!==width)fill.style.width=width})}
 async function enhance(){const page=document.querySelector(".marks-page"),oid=oidFromHash();if(!page||!oid||!window.irProject?.data?.forObject)return;const id=++requestId;let rows=[];try{rows=await irProject.data.forObject(oid).section("marks").list()}catch{return}if(id!==requestId||!document.querySelector(".marks-page"))return;const items=(Array.isArray(rows)?rows:[]).map(r=>({id:r.id,...(r.data||{})}));const summary=document.querySelector(".marks-all-summary");if(!summary)return;summary.querySelectorAll(":scope > .marks-stat").forEach(el=>el.hidden=true);const positions=items.length,totalMarks=items.reduce((s,x)=>s+num(x.qty??x.count),0),mountedPositions=items.filter(x=>{const q=num(x.qty??x.count),d=num(x.mounted??x.done);return q>0&&d>=q}).length,mountedMarks=items.reduce((s,x)=>{const q=num(x.qty??x.count),d=num(x.mounted??x.done);return s+Math.min(q,Math.max(0,d))},0);let box=summary.querySelector(".marks-overview-metrics");if(!box){box=document.createElement("div");box.className="marks-overview-metrics";summary.insertBefore(box,summary.firstChild)}const signature=[positions,totalMarks,mountedPositions,mountedMarks].join("|");if(box.dataset.signature!==signature){box.dataset.signature=signature;box.innerHTML=`<div class="marks-stat"><span>Всего позиций</span><b>${fmt(positions)}</b></div><div class="marks-stat"><span>Всего марок</span><b>${fmt(totalMarks)}</b></div><div class="marks-stat"><span>Всего позиций смонтировано</span><b>${fmt(mountedPositions)}</b></div><div class="marks-stat good"><span>Всего марок смонтировано</span><b>${fmt(mountedMarks)}</b></div>`}}
 const schedule=()=>{renameButtons();progressLines();clearTimeout(timer);timer=setTimeout(enhance,20)};
 new MutationObserver(schedule).observe(document.getElementById("app")||document.documentElement,{childList:true,subtree:true});
 addEventListener("hashchange",schedule);schedule();
})();

;

/* #6: src/marks-summary-selected-fix.js */
"use strict";
(()=>{
 const num=v=>{const n=Number(String(v??0).replace(",","."));return Number.isFinite(n)?n:0};
 const parseNum=v=>{const n=Number(String(v??"").trim().replace(/\s/g,"").replace(",","."));return Number.isFinite(n)?n:NaN};
 const fmt=v=>{const n=num(v);return Number.isInteger(n)?String(n):String(Number(n.toFixed(4))).replace(".",",")};
 const oidFromHash=()=>{const m=String(location.hash||"").match(/\/objects\/object\/([^/]+)\/marks/);return m?decodeURIComponent(m[1]):""};
 const markTotal=x=>{const raw=x?.total_value??x?.total_volume;if(raw!==undefined&&raw!==null&&String(raw).trim()!==""){const n=parseNum(raw);if(Number.isFinite(n))return n}return num(x?.qty??x?.count)*num(x?.unit_volume??x?.volume_one)};
 const style=document.createElement("style");style.textContent=`.marks-stats>.marks-selected-count-metrics{grid-column:1/-1;display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:10px}.marks-stats>.marks-selected-count-metrics .marks-stat{margin:0}@media(max-width:1200px){.marks-stats>.marks-selected-count-metrics{grid-template-columns:repeat(3,minmax(0,1fr))}}@media(max-width:900px){.marks-stats>.marks-selected-count-metrics{grid-template-columns:repeat(2,minmax(0,1fr))}}`;document.head.appendChild(style);
 let timer=0,requestId=0;
 async function enhance(){
  const page=document.querySelector(".marks-page"),summary=document.querySelector(".marks-stats"),activeCard=document.querySelector('.marks-work-card.on[data-work]:not([data-work="all"])'),oid=oidFromHash();
  if(!page||!summary||!activeCard||!oid||!window.irProject?.data?.forObject)return;
  const id=++requestId;let markRows=[],workRows=[];try{[markRows,workRows]=await Promise.all([irProject.data.forObject(oid).section("marks").list(),irProject.data.forObject(oid).section("work-types").list()])}catch{return}
  if(id!==requestId||!document.querySelector(".marks-page"))return;
  const wid=String(activeCard.dataset.work||""),items=(Array.isArray(markRows)?markRows:[]).map(r=>({id:r.id,...(r.data||{})})).filter(x=>String(x.work_type_id||"")===wid),work=(Array.isArray(workRows)?workRows:[]).map(r=>({id:String(r.id),...(r.data||{})})).find(x=>x.id===wid);
  const unit=String(work?.unit||items.find(x=>x.unit)?.unit||"").trim(),meta=window.irMeasure?.meta?.(unit)||{totalLabel:"Общий объём"},positions=items.length,totalMarks=items.reduce((s,x)=>s+num(x.qty??x.count),0),totalValue=items.reduce((s,x)=>s+markTotal(x),0),mountedPositions=items.filter(x=>{const q=num(x.qty??x.count),d=num(x.mounted??x.done);return q>0&&d>=q}).length,mountedMarks=items.reduce((s,x)=>{const q=num(x.qty??x.count),d=num(x.mounted??x.done);return s+Math.min(q,Math.max(0,d))},0);
  summary.querySelectorAll(":scope > .marks-stat").forEach(el=>el.hidden=true);
  let box=summary.querySelector(":scope > .marks-selected-count-metrics");if(!box){box=document.createElement("div");box.className="marks-selected-count-metrics";summary.insertBefore(box,summary.firstChild)}
  const sig=[wid,positions,totalMarks,totalValue,unit,mountedPositions,mountedMarks].join("|");if(box.dataset.signature===sig)return;box.dataset.signature=sig;box.innerHTML=`<div class="marks-stat"><span>Всего позиций</span><b>${fmt(positions)}</b></div><div class="marks-stat"><span>Всего марок</span><b>${fmt(totalMarks)}</b></div><div class="marks-stat"><span>${meta.totalLabel||"Общий объём"}</span><b>${fmt(totalValue)}${unit?` ${unit}`:""}</b></div><div class="marks-stat"><span>Всего позиций смонтировано</span><b>${fmt(mountedPositions)}</b></div><div class="marks-stat good"><span>Всего марок смонтировано</span><b>${fmt(mountedMarks)}</b></div>`;
 }
 const schedule=()=>{clearTimeout(timer);timer=setTimeout(enhance,20)};
 new MutationObserver(schedule).observe(document.getElementById("app")||document.documentElement,{childList:true,subtree:true});addEventListener("hashchange",schedule);schedule();
})();

;

/* #7: src/work-types-page.js */
"use strict";
(()=>{
 const workLabel=(v,context="base")=>window.irWorkNames?.format?.(v,context)||String(v??"");
 const esc=v=>String(v??"").replace(/[&<>\"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
 const arr=v=>Array.isArray(v)?v:[];
 const num=v=>{const n=Number(String(v??"").trim().replace(/\s/g,"").replace(",","."));return Number.isFinite(n)?n:0};
 const fmt=v=>{const n=Number(num(v).toFixed(4)),[i,f]=String(Math.abs(n)).split(".");return(n<0?"−":"")+i.replace(/\B(?=(\d{3})+(?!\d))/g," ")+(f?","+f:"")};
 const norm=v=>String(v??"").trim().toLowerCase().replace(/\s+/g," ");
 const dmy=v=>{const p=String(v||"").slice(0,10).split("-");return p.length===3?`${p[2]}.${p[1]}.${p[0]}`:""};
 const isServiceData=d=>(d?.accounting_type||"")==="service"||norm(d?.unit)==="услуга";
 const markTotal=x=>{const d=x?.data||x||{},raw=d.total_value??d.total_volume;if(raw!==undefined&&raw!==null&&String(raw).trim()!=="")return num(raw);return num(d.qty??d.count)*num(d.unit_volume??d.volume_one)};
 const mountedTotal=x=>{const d=x?.data||x||{},q=num(d.qty??d.count);if(!q)return 0;const mounted=Math.min(q,num(d.mounted??d.done));return markTotal(x)*(mounted/q)};
 const units=[
  ["тн","тн"],["кг","кг"],["м","м"],["м2","м2"],["м3","м3"],["шт","шт"],["компл","компл"],
  ["пог.м","пог.м"],["км","км"],["л","л"],["час","час"],["смена","смена"],["маш/час","маш/час"],
  ["чел/час","чел/час"],["рейс","рейс"],["услуга","услуга"],["__other__","Другая"]
 ];
 const knownUnits=new Set(units.filter(x=>x[0]!=="__other__").map(x=>x[0]));
 const unitOptions=selected=>units.map(([v,t])=>`<option value="${esc(v)}" ${v===selected?"selected":""}>${esc(t)}</option>`).join("");
 const categories=[["installation","Монтажные работы"],["fabrication","Изготовление металлоконструкций"],["other","Другой вид работы"]];
 let pageSerial=0;
 const categoryOptions=selected=>categories.map(([v,t])=>`<option value="${v}" ${v===selected?"selected":""}>${t}</option>`).join("");
 window.irWorkTypesPage=async oid=>{
  const app=document.getElementById("app"),root=irProject.data.forObject(oid),api=root.section("work-types"),marksApi=root.section("marks"),reportsApi=root.section("reports"),o=await irProject.data.objects.get(oid);
  // (the page «Виды работ» sees the hidden work types and their marks and lines too — the rest of the object does not)
  const all=x=>typeof x.listAll==="function"?x.listAll():x.list(),listWorks=()=>all(api);
  const isHidden=r=>r?.data?.hidden===true||r?.data?.hidden==="true";
  let [rows,marks,reports]=await Promise.all([listWorks().catch(()=>[]),all(marksApi).catch(()=>[]),all(reportsApi).catch(()=>[])]),activeGroup="main";
  // договоры объекта (просьба инженера 02.12.2026 «сделай прям в видах работ Договора», «переключалка Виды работ и Договора»):
  // записи object-meta record_type "contract" {number,date,party_kind,party,subject,work_type_ids}; суммы — только в «Финансах»
  const metaApi=root.section("object-meta"),PARTY={customer:"Заказчик",general:"Генподрядчик",sub:"Субподрядчик"};
  const ctrSeen=!window.irAccess?.canView||irAccess.canView("contracts"),ctrEdit=()=>Boolean(window.irAccess?.canEdit("contracts"));
  let contracts=[],view=(()=>{try{return ctrSeen&&sessionStorage.getItem("ir-wt-view")==="contracts"?"contracts":"works"}catch{return"works"}})();
  const loadContracts=async()=>{contracts=(await metaApi.list().catch(()=>[])).filter(r=>r.record_type==="contract").sort((a,b)=>String(a.data?.date||"").localeCompare(String(b.data?.date||""))||Number(a.id)-Number(b.id))};await loadContracts();
  const dmy=v=>{const m=String(v||"").match(/^(\d{4})-(\d{2})-(\d{2})/);return m?`${m[3]}.${m[2]}.${m[1]}`:""};
  const ctrTitle=c=>{const d=c?.data||{};return`Договор № ${d.number||"—"}${d.date?" от "+dmy(d.date):""}`};
  // «Где показывать» (инженер 02.12.2026 «поставь настройки у договора, где показывать, а где нет», «письма исходящие»):
  // data.show_in — список мест; нет списка — везде (договоры, заведённые раньше)
  const SHOW_IN={works:"Виды работ",finance:"Финансы",schedule:"График работ",reports:"Отчёты",letters:"Исходящие письма",export:"Выгрузка отчёта"};
  const ctrShow=(c,k)=>!Array.isArray(c?.data?.show_in)||c.data.show_in.includes(k);
  const ctrOf=id=>!ctrSeen?[]:contracts.filter(c=>ctrShow(c,"works")&&(c.data?.work_type_ids||[]).map(String).includes(String(id)));
  const canEdit=()=>window.irAccess?window.irAccess.canEdit("work-types"):false;
  const route=location.hash,me=++pageSerial,alive=()=>me===pageSerial&&location.hash===route;
  const announce=()=>window.irWorkTypesSync?window.irWorkTypesSync.announce(oid):window.dispatchEvent(new CustomEvent("ir-work-types-changed",{detail:{objectId:String(oid)}}));
  // Another tab changed the work types (a placement made one, a name was saved there): the list is read again.
  window.irWorkTypesSync?.watch(oid,alive,async()=>{if(document.getElementById("wtDialog")?.open)return;[rows,marks]=await Promise.all([listWorks().catch(()=>rows),all(marksApi).catch(()=>marks)]);if(alive())draw()});
  const isService=r=>isServiceData(r?.data||r||{});
  const categoryOf=r=>{const d=r?.data||r||{},saved=String(d.work_category||"");if(["installation","fabrication","other"].includes(saved))return saved;if(d.has_marks===false||isServiceData(d))return"other";const name=norm(d.work_type||r?.title||"");if(name.includes("изготов"))return"fabrication";if(name.includes("монтаж"))return"installation";const id=String(r?.id||"");return marks.some(m=>String(m.data?.work_type_id||"")===id)?"installation":"other"};
  const hasMarks=r=>categoryOf(r)!=="other"&&!isService(r);
  function workMarks(r){if(!hasMarks(r))return[];const d=r.data||{},id=String(r.id),name=norm(d.work_type||r.title),code=norm(d.project_code);return marks.filter(m=>{const x=m.data||{};if(String(x.work_type_id||"")===id)return true;const xName=norm(x.work_type),xCode=norm(x.project_code);return !x.work_type_id&&((name&&xName===name&&(!code||!xCode||xCode===code))||(code&&xCode===code))})}
  function workStats(r){const list=workMarks(r),total=list.reduce((s,x)=>s+markTotal(x),0),mounted=list.reduce((s,x)=>s+mountedTotal(x),0),ready=total>0?Math.max(0,Math.min(100,mounted/total*100)):0;return{total,mounted,ready,count:list.length}}
  function otherStats(r){const d=r.data||{},id=String(r.id),name=norm(d.work_type||r.title),plan=num(d.planned_volume??d.plan_volume),fact=arr(reports).reduce((sum,rec)=>{const rd=rec.data||rec;return sum+arr(rd.items||rd.works).reduce((s,w)=>{const same=String(w.work_type_id||"")===id||(!w.work_type_id&&norm(w.work_type||w.type)===name);if(!same||w.accounting_type==="service"||w.is_service===true||norm(w.unit)==="услуга")return s;const raw=num(w.volume??w.total_volume),q=num(w.qty??w.count??w.quantity);return s+(raw||q)},0)},0),ready=plan>0?Math.max(0,Math.min(100,fact/plan*100)):0;return{plan,fact,ready}}
  function serviceState(r){const d=r.data||{},id=String(r.id),name=norm(d.work_type||r.title);let completed=false,when="";for(const rec of arr(reports)){const rd=rec.data||rec,date=String(rd.date||rd.report_date||"").slice(0,10);for(const w of arr(rd.items||rd.works)){const same=String(w.work_type_id||"")===id||(!w.work_type_id&&norm(w.work_type||w.type)===name);if(!same)continue;const done=w.completed===true||w.service_completed===true||String(w.status||"").toLowerCase()==="done"||String(w.status||"").toLowerCase()==="выполнено";if(done){completed=true;if(!when||date>when)when=date}}}return{completed,when}}
  const HIDE_PLACES=[["overview","Обзор объекта и список объектов"],["marks","Ведомость марок и метизов"],["reports","Ежедневные отчёты и доп. работы"],["schedule","График работ"],["deliveries","Поставки"],["finance","Финансы"],["docs","Исполнительная документация"],["scheme","Монтажная схема"],["export","Отчёт по объекту (выгрузка)"],["journal","Журнал, буклет, сайт"]];
  const hiddenPlaces=r=>{const at=r?.data?.hidden_in;return isHidden(r)?(Array.isArray(at)?at:HIDE_PLACES.map(p=>p[0]).filter(k=>k!=="scheme")):HIDE_PLACES.map(p=>p[0]).filter(k=>k!=="scheme")};
  function hideDialog(r){
   document.getElementById("wtHideDialog")?.remove();
   const was=isHidden(r),on=new Set(hiddenPlaces(r)),d=document.createElement("dialog");d.id="wtHideDialog";d.className="wt-dialog wt-hide-dialog";
   d.innerHTML=`<form method="dialog"><div class="form-heading"><div><h2>${was?"Где скрыто":"Скрыть вид работ"}</h2><p class="form-subtitle">${esc(workLabel(r.data?.work_type||r.title||""))}${(c=>c?" · "+esc(c):"")([r.data?.project_code,r.data?.project_code_2].map(v=>String(v||"").trim()).filter(Boolean).join(" / "))}</p></div><button type="button" class="dialog-x" data-x>×</button></div><div class="wt-hide-list">${HIDE_PLACES.map(([k,t])=>`<label><input type="checkbox" name="${k}" ${on.has(k)?"checked":""}> ${esc(t)}</label>`).join("")}</div><div class="form-actions">${was?'<button type="button" class="secondary" data-show>Вернуть везде</button>':""}<button type="button" class="secondary" data-x>Отмена</button><button type="submit" class="primary">${was?"Сохранить":"Скрыть"}</button></div></form>`;
   document.body.append(d);
   const save=async places=>{const now=await api.get(r.id).catch(()=>null)||r,data={...(now.data||{})};if(places.length){data.hidden=true;data.hidden_in=places}else{delete data.hidden;delete data.hidden_in}await api.update(r.id,{record_type:now.record_type||"item",parent_id:now.parent_id??null,title:now.title||"",data});d.close();d.remove();rows=await listWorks();announce();draw()};
   d.querySelectorAll("[data-x]").forEach(x=>x.onclick=()=>{d.close();d.remove()});
   d.querySelector("[data-show]")?.addEventListener("click",()=>save([]));
   d.querySelector("form").onsubmit=e=>{e.preventDefault();save(HIDE_PLACES.map(p=>p[0]).filter(k=>d.querySelector(`[name="${k}"]`).checked))};
   d.showModal()
  }
  const hideButton=r=>isHidden(r)?`<button type="button" data-hide="${r.id}" title="Где скрыто" aria-label="Где скрыто"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2.5 12C3.5 10 7 6 12 6s8.5 4 9.5 6c-1 2-4.5 6-9.5 6s-8.5-4-9.5-6Z"/><circle cx="12" cy="12" r="3"/></svg></button>`:`<button type="button" data-hide="${r.id}" title="Скрыть" aria-label="Скрыть"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 3l18 18M10.6 6.1A9.8 9.8 0 0 1 12 6c5 0 8.5 4 9.5 6a13 13 0 0 1-2.7 3.4M6.6 7.6A13 13 0 0 0 2.5 12c1 2 4.5 6 9.5 6 1.5 0 2.9-.4 4.1-1M9.9 9.9a3 3 0 0 0 4.2 4.2"/></svg></button>`;
  function item(r){
   const d=r.data||{},service=isService(r),category=categoryOf(r),code=[d.project_code,d.project_code_2].map(v=>String(v||"").trim()).filter(Boolean).join(" / ")||"—";
   if(service){const s=serviceState(r);return `<div class="wt-row wt-service-row" data-id="${r.id}"><div><span>Вид работы</span><b>${esc(workLabel(d.work_type||r.title||"—"))}</b></div><div><span>Шифр проекта</span><b>—</b></div><div><span>Ед. изм.</span><b>услуга</b></div><div class="wt-volume"><span>Общий объём</span><b>Не требуется</b><small>Без ведомости марок</small></div><div class="wt-ready"><span>Готовность</span><div class="wt-service-status ${s.completed?"done":"pending"}"><b>${s.completed?"✓ Выполнено":"Не выполнено"}</b>${s.when?`<small>${dmy(s.when)}</small>`:""}</div></div>${canEdit()?`<div class="wt-actions"><button type="button" data-edit="${r.id}" title="Редактировать" aria-label="Редактировать"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16v4ZM13.5 6.5l4 4"/></svg></button>${hideButton(r)}<button type="button" class="danger" data-delete="${r.id}" title="Удалить" aria-label="Удалить"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3M7 7l1 13h8l1-13M10 11v5M14 11v5"/></svg></button></div>`:"<div></div>"}</div>`}
   if(category==="other"){const s=otherStats(r),unit=d.unit||"—",ready=String(Number(s.ready.toFixed(1))).replace(".",",");return `<div class="wt-row wt-other-row" data-id="${r.id}"><div><span>Вид работы</span><b>${esc(workLabel(d.work_type||r.title||"—"))}</b></div><div><span>Шифр проекта</span><b>—</b></div><div><span>Ед. изм.</span><b>${esc(unit)}</b></div><div class="wt-volume"><span>Общий объём</span><b>${s.plan?esc(fmt(s.plan))+" "+esc(unit):"—"}</b><small>${s.plan?`Выполнено ${esc(fmt(s.fact))} ${esc(unit)}`:"Объём не задан"}</small></div><div class="wt-ready"><span>Готовность</span><div class="wt-ready-value"><b>${s.plan?ready+"%":"—"}</b>${s.plan?`<i><em style="width:${s.ready.toFixed(2)}%"></em></i>`:""}</div></div>${canEdit()?`<div class="wt-actions"><button type="button" data-edit="${r.id}" title="Редактировать" aria-label="Редактировать"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16v4ZM13.5 6.5l4 4"/></svg></button>${hideButton(r)}<button type="button" class="danger" data-delete="${r.id}" title="Удалить" aria-label="Удалить"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3M7 7l1 13h8l1-13M10 11v5M14 11v5"/></svg></button></div>`:"<div></div>"}</div>`}
   const s=workStats(r),pre=num(d.preliminary_volume),unit=d.unit||"—",ready=String(Number(s.ready.toFixed(1))).replace(".",",");
   return `<div class="wt-row" data-id="${r.id}"><div><span>Вид работы</span><b>${esc(workLabel(d.work_type||r.title||"—"))}</b></div><div><span>Шифр проекта</span><b>${esc(code)}</b>${ctrOf(r.id).map(c=>`<small class="wt-ctr">${esc(ctrTitle(c))}</small>`).join("")}</div><div><span>Ед. изм.</span><b>${esc(unit)}</b></div><div class="wt-volume"><span>Общий объём</span><b>${s.count?esc(fmt(s.total))+" "+esc(unit):pre?esc(fmt(pre))+" "+esc(unit):"—"}</b><small>${s.count?s.count+" поз.":pre?"Предварительный":"Ведомость не загружена"}</small></div><div class="wt-ready"><span>Средняя готовность</span><div class="wt-ready-value"><b>${s.count?ready+"%":"—"}</b>${s.count?`<i><em style="width:${s.ready.toFixed(2)}%"></em></i>`:""}</div></div>${canEdit()?`<div class="wt-actions"><button type="button" data-edit="${r.id}" title="Редактировать" aria-label="Редактировать"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16v4ZM13.5 6.5l4 4"/></svg></button>${hideButton(r)}<button type="button" class="danger" data-delete="${r.id}" title="Удалить" aria-label="Удалить"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3M7 7l1 13h8l1-13M10 11v5M14 11v5"/></svg></button></div>`:"<div></div>"}</div>`
  }
  const viewSwitch=()=>!ctrSeen?"":`<div class="wt-view" role="tablist"><button type="button" class="${view==="works"?"on":""}" data-wt-view="works">Виды работ <span>${rows.filter(r=>!isHidden(r)).length}</span></button><button type="button" class="${view==="contracts"?"on":""}" data-wt-view="contracts">Договоры <span>${contracts.length}</span></button></div>`;
  const bindView=()=>document.querySelectorAll("[data-wt-view]").forEach(b=>b.onclick=()=>{view=b.dataset.wtView==="contracts"?"contracts":"works";try{sessionStorage.setItem("ir-wt-view",view)}catch{}draw()});
  function drawContracts(){
   const works=rows.filter(r=>!isHidden(r)),wName=id=>{const w=rows.find(r=>String(r.id)===String(id));if(!w)return"";const d=w.data||{};return workLabel(d.work_type||w.title||"")+([d.project_code,d.project_code_2].filter(Boolean).length?" · "+[d.project_code,d.project_code_2].filter(Boolean).join(" / "):"")};
   const list=contracts.map(c=>{const d=c.data||{},ws=(d.work_type_ids||[]).map(wName).filter(Boolean);return`<div class="wt-ctr-row"><div><span>Договор</span><b>№ ${esc(d.number||"—")}</b><small>${d.date?"от "+dmy(d.date):"дата не указана"}</small></div><div><span>Виды работ</span>${ws.length?ws.map(x=>`<b class="wt-ctr-work">${esc(x)}</b>`).join(""):"<b>—</b>"}<small class="wt-ctr-show">${(()=>{const on=Object.keys(SHOW_IN).filter(k=>ctrShow(c,k));return on.length===Object.keys(SHOW_IN).length?"Показывается везде":on.length?"Показывается: "+on.map(k=>SHOW_IN[k]).join(", "):"Нигде не показывается"})()}</small></div>${ctrEdit()?`<div class="wt-actions"><button type="button" data-ctr-edit="${c.id}" title="Редактировать" aria-label="Редактировать"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16v4ZM13.5 6.5l4 4"/></svg></button><button type="button" class="danger" data-ctr-delete="${c.id}" title="Удалить" aria-label="Удалить"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3M7 7l1 13h8l1-13M10 11v5M14 11v5"/></svg></button></div>`:"<div></div>"}</div>`}).join("");
   app.innerHTML=`<div class="wt-page"><div class="wt-head"><button class="back" id="wtBack">← Назад</button><div><h1>Договоры</h1><p>${esc(o?.name||"")}</p></div>${ctrEdit()?'<button class="primary" id="ctrAdd">＋ Добавить договор</button>':""}</div>${viewSwitch()}<div class="wt-list"><div class="wt-ctr-head"><span>Договор</span><span>Виды работ</span><span></span></div>${list||'<div class="wt-empty">Договоры пока не добавлены. Номер и дата договора будут видны у его видов работ по всему объекту; суммы — в «Финансах».</div>'}</div>${ctrEdit()?`<dialog id="ctrDialog" class="wt-dialog"><form id="ctrForm" novalidate><input type="hidden" name="id"><div class="form-heading"><div><h2 id="ctrTitle">Добавить договор</h2><p class="form-subtitle">Сумма и условия оплаты — в «Финансах»</p></div><button type="button" class="dialog-x" id="ctrX">×</button></div><div class="wt-ctr-grid"><label>Номер договора<input name="number" placeholder="Например: 15/2026"></label><label>Дата<input type="date" name="date"></label></div><div class="wt-ctr-works"><b>Виды работ по договору</b>${works.length?works.map(w=>`<label class="wt-ctr-check"><input type="checkbox" name="work" value="${w.id}"> ${esc(wName(w.id))}</label>`).join(""):"<small>Сначала добавьте виды работ</small>"}</div><div class="wt-ctr-works wt-ctr-show-box"><b>Где показывать номер и дату договора</b>${Object.entries(SHOW_IN).map(([k,v])=>`<label class="wt-ctr-check"><input type="checkbox" name="show" value="${k}"> ${v}</label>`).join("")}</div><div class="form-error" id="ctrError" hidden></div><div class="actions"><button type="button" id="ctrCancel">Отмена</button><button type="submit" class="primary">Сохранить</button></div></form></dialog>`:""}</div>`;
   document.getElementById("wtBack").onclick=()=>location.hash=`/objects/object/${oid}`;bindView();
   if(!ctrEdit())return;
   const dlg=document.getElementById("ctrDialog"),f=document.getElementById("ctrForm"),err=document.getElementById("ctrError");
   const open=c=>{f.reset();err.hidden=true;const d=c?.data||{};f.elements.id.value=c?.id||"";for(const k of["number","date"])f.elements[k].value=d[k]||"";const ids=(d.work_type_ids||[]).map(String);f.querySelectorAll('[name="work"]').forEach(x=>x.checked=ids.includes(x.value));f.querySelectorAll('[name="show"]').forEach(x=>x.checked=ctrShow(c,x.value));document.getElementById("ctrTitle").textContent=c?"Изменить договор":"Добавить договор";dlg.showModal()};
   document.getElementById("ctrAdd").onclick=()=>open(null);
   document.querySelectorAll("[data-ctr-edit]").forEach(b=>b.onclick=()=>open(contracts.find(c=>String(c.id)===b.dataset.ctrEdit)));
   document.querySelectorAll("[data-ctr-delete]").forEach(b=>b.onclick=async()=>{const c=contracts.find(x=>String(x.id)===b.dataset.ctrDelete);if(!c||!await irConfirm(`Удалить ${ctrTitle(c)}?`))return;await metaApi.remove(c.id);await loadContracts();draw()});
   document.getElementById("ctrX").onclick=document.getElementById("ctrCancel").onclick=()=>dlg.close();
   f.onsubmit=async e=>{e.preventDefault();const number=String(f.elements.number.value||"").trim();if(!number){err.textContent="Укажите номер договора.";err.hidden=false;return}
    const data={number,date:f.elements.date.value||"",work_type_ids:[...f.querySelectorAll('[name="work"]:checked')].map(x=>x.value),show_in:[...f.querySelectorAll('[name="show"]:checked')].map(x=>x.value)};
    const payload={record_type:"contract",title:"Договор № "+number,data};const id=f.elements.id.value;if(id)await metaApi.update(id,payload);else await metaApi.create(payload);await loadContracts();dlg.close();draw()};
  }
  function draw(){
   if(view==="contracts")return drawContracts();
   const visible=rows.filter(r=>!isHidden(r)),hiddenRows=canEdit()?rows.filter(isHidden):[];if(activeGroup==="hidden"&&!hiddenRows.length)activeGroup="main";const mainRows=visible.filter(r=>categoryOf(r)!=="other"),otherRows=visible.filter(r=>categoryOf(r)==="other"),shown=activeGroup==="hidden"?hiddenRows:activeGroup==="other"?otherRows:mainRows,emptyText=activeGroup==="other"?"Другие виды работ пока не добавлены":"Монтажные работы и изготовление пока не добавлены";
   app.innerHTML=`<div class="wt-page"><div class="wt-head"><button class="back" id="wtBack">← Назад</button><div><h1>Виды работ</h1><p>${esc(o?.name||"")}</p></div>${canEdit()?'<button class="primary" id="wtAdd">＋ Добавить вид работ</button>':""}</div>${viewSwitch()}<div class="wt-switch" role="tablist"><button type="button" class="${activeGroup==="main"?"on":""}" data-wt-group="main" role="tab" aria-selected="${activeGroup==="main"}">Монтаж / изготовление <span>${mainRows.length}</span></button><button type="button" class="${activeGroup==="other"?"on":""}" data-wt-group="other" role="tab" aria-selected="${activeGroup==="other"}">Другие виды работ <span>${otherRows.length}</span></button>${hiddenRows.length?`<button type="button" class="${activeGroup==="hidden"?"on":""}" data-wt-group="hidden" role="tab" aria-selected="${activeGroup==="hidden"}">Скрытые <span>${hiddenRows.length}</span></button>`:""}</div><div class="wt-list"><div class="wt-table-head"><span>Вид работы</span><span>Шифр проекта</span><span>Ед. изм.</span><span>Общий объём</span><span>Готовность</span><span></span></div>${shown.length?shown.map(item).join(""):`<div class="wt-empty">${emptyText}</div>`}</div>${canEdit()?`<dialog id="wtDialog" class="wt-dialog"><form id="wtForm" novalidate><input type="hidden" name="id"><div class="form-heading"><div><h2 id="wtTitle">Добавить вид работ</h2><p class="form-subtitle">Параметры вида работ для этого объекта</p></div><button type="button" class="dialog-x" id="wtX">×</button></div><label>Вид работы<select name="work_category" required>${categoryOptions("installation")}</select></label><label data-subtype>Подвид работы<input name="work_type" placeholder="Например: Монтаж сэндвич-панелей"></label><label data-other-name hidden>Вид работы<input name="other_work_type" placeholder="Например: Уборка территории"></label><label data-project-code>Шифр проекта<input name="project_code" placeholder="Например: 053-2025-КМД"></label><label data-project-code-2>Дополнительный шифр<input name="project_code_2" placeholder="Например: КМ-1"></label><label>Ед. измерения<select name="unit_select" required>${unitOptions("тн")}</select></label><label data-custom-unit hidden>Другая единица измерения<input name="unit_custom" placeholder="Например: секция, узел, м.п."></label><label data-plan-volume hidden>Объём выполняемой работы<input name="planned_volume" inputmode="decimal" placeholder="Например: 120"></label><label data-pre-volume>Общий объём предварительный<input name="preliminary_volume" inputmode="decimal" placeholder="Например: 120"></label><label class="wt-scheme-option" data-scheme-option><input type="checkbox" name="scheme_enabled"><span><b>Нужна монтажная схема</b><small>Показывать этот вид работ в разделе «Монтажная схема»</small></span></label><div class="wt-service-hint" data-service-hint hidden>Единица «услуга»: объём не считается. В ежедневном отчёте указывается только выполнено / не выполнено.</div><div class="actions"><button type="button" id="wtCancel">Отмена</button><button type="submit" class="primary">Сохранить</button></div></form></dialog>`:""}</div>`;
   // A wide grid must never leave the entire object page scrolled sideways.
   const pageScroll=document.scrollingElement||document.documentElement;
   if(pageScroll?.scrollLeft)pageScroll.scrollLeft=0;
   if(document.body.scrollLeft)document.body.scrollLeft=0;
   document.getElementById("wtBack").onclick=()=>location.hash=`/objects/object/${oid}`;bindView();
   document.querySelectorAll("[data-wt-group]").forEach(b=>b.onclick=()=>{activeGroup=["other","hidden"].includes(b.dataset.wtGroup)?b.dataset.wtGroup:"main";draw()});
   if(!canEdit())return;
   const dialog=document.getElementById("wtDialog"),form=document.getElementById("wtForm"),categorySelect=form.elements.work_category,unitSelect=form.elements.unit_select,customWrap=form.querySelector("[data-custom-unit]"),serviceHint=form.querySelector("[data-service-hint]"),subtypeWrap=form.querySelector("[data-subtype]"),otherNameWrap=form.querySelector("[data-other-name]"),planWrap=form.querySelector("[data-plan-volume]"),preWrap=form.querySelector("[data-pre-volume]"),schemeWrap=form.querySelector("[data-scheme-option]");
   const prettySelect=select=>{select.classList.add("ir-pretty-native");const box=document.createElement("div");box.className="ir-pretty-select";const trigger=document.createElement("button");trigger.type="button";trigger.className="ir-pretty-trigger";const menu=document.createElement("div");menu.className="ir-pretty-menu";menu.hidden=true;box.append(trigger,menu);select.insertAdjacentElement("afterend",box);const close=()=>{menu.hidden=true;box.classList.remove("open","open-up");trigger.setAttribute("aria-expanded","false")};const refresh=()=>{const current=select.options[select.selectedIndex];trigger.innerHTML=`<span>${esc(current?.textContent||"Выберите")}</span><i></i>`;menu.innerHTML=[...select.options].map(o=>`<button type="button" data-value="${esc(o.value)}" class="${o.selected?"selected":""}" ${o.disabled?"disabled":""}>${esc(o.textContent)}</button>`).join("")};const openMenu=()=>{document.querySelectorAll(".ir-pretty-select.open").forEach(x=>{if(x!==box){x.classList.remove("open","open-up");const m=x.querySelector(".ir-pretty-menu");if(m)m.hidden=true}});refresh();menu.hidden=false;box.classList.add("open");trigger.setAttribute("aria-expanded","true");requestAnimationFrame(()=>{const r=trigger.getBoundingClientRect(),need=Math.min(menu.scrollHeight,280)+10,below=window.innerHeight-r.bottom;box.classList.toggle("open-up",below<need&&r.top>below)})};trigger.onclick=e=>{e.preventDefault();e.stopPropagation();menu.hidden?openMenu():close()};menu.onclick=e=>{const b=e.target.closest("button[data-value]");if(!b||b.disabled)return;e.preventDefault();select.value=b.dataset.value;select.dispatchEvent(new Event("change",{bubbles:true}));refresh();close()};box.onclick=e=>e.stopPropagation();refresh();return{refresh,close}};
   const categoryPretty=prettySelect(categorySelect),unitPretty=prettySelect(unitSelect);dialog.addEventListener("click",e=>{if(!e.target.closest(".ir-pretty-select")){categoryPretty.close();unitPretty.close()}});
   const codeWrap=form.querySelector("[data-project-code]"),code2Wrap=form.querySelector("[data-project-code-2]");
   form.noValidate=true;
   const clearCodeRequirement=()=>{for(const input of [form.elements.project_code,form.elements.project_code_2]){input.required=false;input.removeAttribute("required")}};
   const syncForm=()=>{const category=categorySelect.value||"installation",marked=category!=="other";let service=unitSelect.value==="услуга";const serviceOption=unitSelect.querySelector('option[value="услуга"]');if(serviceOption)serviceOption.disabled=marked;if(marked&&service){unitSelect.value="тн";service=false}const otherUnit=unitSelect.value==="__other__";subtypeWrap.hidden=!marked;otherNameWrap.hidden=marked;codeWrap.hidden=!marked;code2Wrap.hidden=!marked;planWrap.hidden=marked||service;preWrap.hidden=!marked||service;schemeWrap.hidden=!marked;customWrap.hidden=!otherUnit;serviceHint.hidden=!service;if(!marked)form.elements.scheme_enabled.checked=false;form.elements.work_type.required=marked;form.elements.other_work_type.required=!marked;form.elements.unit_custom.required=otherUnit;form.elements.planned_volume.required=!marked&&!service;clearCodeRequirement();if(!otherUnit)form.elements.unit_custom.value="";categoryPretty.refresh();unitPretty.refresh()};
   const open=r=>{form.reset();const d=r?.data||{},category=r?categoryOf(r):"installation",rawUnit=isServiceData(d)?"услуга":String(d.unit||"тн").trim(),known=knownUnits.has(rawUnit),name=d.work_type||r?.title||"";form.elements.id.value=r?.id||"";categorySelect.value=category;if(category==="other")form.elements.other_work_type.value=name;else form.elements.work_type.value=name;form.elements.project_code.value=d.project_code||"";form.elements.project_code_2.value=d.project_code_2||"";form.elements.planned_volume.value=d.planned_volume??d.plan_volume??"";form.elements.preliminary_volume.value=num(d.preliminary_volume)?fmt(d.preliminary_volume):"";form.elements.scheme_enabled.checked=d.scheme_enabled===true;unitSelect.value=known?rawUnit:"__other__";form.elements.unit_custom.value=known?"":rawUnit;syncForm();document.getElementById("wtTitle").textContent=r?"Редактировать вид работ":"Добавить вид работ";dialog.showModal()};
   categorySelect.onchange=syncForm;unitSelect.onchange=syncForm;document.getElementById("wtAdd").onclick=()=>open();document.getElementById("wtX").onclick=()=>dialog.close();document.getElementById("wtCancel").onclick=()=>dialog.close();
   document.querySelectorAll("[data-edit]").forEach(b=>b.onclick=()=>open(shown.find(r=>String(r.id)===b.dataset.edit)||rows.find(r=>String(r.id)===b.dataset.edit)));
   // «Скрыть» / «Вернуть»: the work type stays with all its marks, elements and lines, only the object does not show it
   // «Скрыть» / «Где скрыто»: галочками — где не показывать (инженер 02.12.2026 «как-то надо сделать выборку наверное,
   // потому что в схеме тоже пропали»); схема по умолчанию не скрывается; ничего не удаляется
   document.querySelectorAll("[data-hide]").forEach(b=>b.onclick=async()=>{const r=rows.find(x=>String(x.id)===b.dataset.hide);if(r)hideDialog(r)});
   document.querySelectorAll("[data-delete]").forEach(b=>b.onclick=async()=>{const r=rows.find(x=>String(x.id)===b.dataset.delete);if(!await irConfirm(`Удалить вид работ «${r?.data?.work_type||r?.title||""}»?`))return;await api.remove(r.id);rows=await listWorks();announce();draw()});
   form.onsubmit=async e=>{e.preventDefault();clearCodeRequirement();const fd=new FormData(form),id=String(fd.get("id")||""),category=String(fd.get("work_category")||"installation"),marked=category!=="other",workType=String(fd.get(marked?"work_type":"other_work_type")||"").trim(),selected=String(fd.get("unit_select")||"").trim(),unit=selected==="__other__"?String(fd.get("unit_custom")||"").trim():selected,service=norm(unit)==="услуга",code=marked?String(fd.get("project_code")||"").trim():"",code2=marked?String(fd.get("project_code_2")||"").trim():"",planned=marked||service?0:num(fd.get("planned_volume")),scheme_enabled=marked&&fd.get("scheme_enabled")==="on";if(!workType)return alert(marked?"Укажите подвид работы.":"Укажите вид работы.");if(!unit)return alert("Введите единицу измерения.");if(selected==="__other__"&&!unit)return alert("Введите единицу измерения.");if(!marked&&!service&&planned<=0)return alert("Укажите объём выполняемой работы.");
    // The record as it is now: its other fields stay (ai_created and the batch of a work type the montage scheme made
    // from PDF — without them the next placement made «Монтаж металлоконструкций (из PDF)» again). A record that is
    // gone (a placement in another tab replaced it) is not saved into nothing: the list is read again.
    const before=id?await api.get(id).catch(()=>null):null;
    if(id&&!before){rows=await listWorks();dialog.close();draw();return alert("Этот вид работ уже заменён в другой вкладке (расстановкой монтажной схемы). Список обновлён — откройте вид работ ещё раз и измените название.")}
    const payload={record_type:"item",title:workType,data:{...(before?.data||{}),work_category:category,has_marks:marked&&!service,work_type:workType,accounting_type:service?"service":"volume",project_code:service?"":code,project_code_2:service?"":code2,unit,planned_volume:planned,preliminary_volume:marked&&!service?num(fd.get("preliminary_volume")):0,scheme_enabled}};if(id)await api.update(id,payload);else await api.create(payload);rows=await listWorks();announce();dialog.close();draw()};
  }
  draw();
 };
})();
;

/* #8: src/work-types-secondary-code.js */
"use strict";
(()=>{ /* Дополнительный шифр теперь встроен прямо в work-types-page.js. Файл оставлен для совместимости hot-update. */ })();
;

/* #9: src/reports-page.js */
"use strict";
(()=>{
 const workLabel=(v,context="base")=>window.irWorkNames?.format?.(v,context)||String(v??"");
 const esc=v=>String(v??"").replace(/[&<>\"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
 const arr=v=>Array.isArray(v)?v:[];
 const num=v=>Number(String(v??0).replace(",","."))||0;
 const fmt=v=>{const n=num(v);return Number.isInteger(n)?String(n):String(Number(n.toFixed(4))).replace(".",",")};
 const norm=v=>String(v??"").trim().toLowerCase().replace(/\s+/g," ");
 const serviceDone=w=>w?.completed===true||w?.service_completed===true||["done","выполнено"].includes(norm(w?.status));
 const date=v=>{if(!v)return"—";const p=String(v).slice(0,10).split("-");return p.length===3?`${p[2]}.${p[1]}.${p[0]}`:v};
 const weatherIcon=w=>({"Ясно":"☀","Облачно":"☁","Дождь":"🌧","Снег":"🌨","Гроза":"⛈","Туман":"🌫"})[w]||"☁";
 const weatherText=d=>typeof d.weather==="string"?d.weather:(d.weather?.text||d.weather_text||"Не указана");
 const peopleCount=d=>arr(d.workers).reduce((s,x)=>s+num(x.count),0)+arr(d.people).reduce((s,x)=>s+num(x.count),0);
 const equipmentCount=d=>arr(d.equipment).reduce((s,x)=>s+num(x.count),0);
 const reportData=r=>({id:String(r.id),record_type:r.record_type||"item",title:r.title||"",...(r.data||{})});
 let CODE2=new Map(),CTRS=[];const ctrShow=(c,k)=>!Array.isArray(c?.data?.show_in)||c.data.show_in.includes(k);const ctrName=c=>{const d=c?.data||{},m=String(d.date||"").match(/^(\d{4})-(\d{2})-(\d{2})/);return"Договор № "+(d.number||"—")+(m?` от ${m[3]}.${m[2]}.${m[1]}`:"")};const ctrsOf=id=>CTRS.filter(c=>ctrShow(c,"reports")&&id&&(c.data?.work_type_ids||[]).map(String).includes(String(id))).map(ctrName);const fullCode=(c,w)=>[c,w?.project_code_2||CODE2.get(String(w?.work_type_id||""))].map(v=>String(v||"").trim()).filter(Boolean).join(" / ");
 const groupedWorks=d=>{
  const map=new Map();
  for(const w of arr(d.items||d.works)){
   const service=w.accounting_type==="service"||w.is_service===true||norm(w.unit)==="услуга",key=[w.work_type_id||w.work_type||"",w.project_code||"",service?"service":w.unit||""].join("|");
   if(!map.has(key))map.set(key,{work_type:w.work_type||"Работа",project_code:fullCode(w.project_code,w),contracts:ctrsOf(w.work_type_id),unit:w.unit||"",volume:0,service,completed:false});
   if(service)map.get(key).completed=map.get(key).completed||serviceDone(w);else map.get(key).volume+=num(w.volume)||num(w.qty)*num(w.unit_volume);
  }
  return [...map.values()];
 };
 window.irReportsPage=async(oid,route={})=>{
  const app=document.getElementById("app"),root=irProject.data.forObject(oid),api=root.section("reports"),wtApi=root.section("work-types"),marksApi=root.section("marks"),object=await irProject.data.objects.get(oid);
  let reportRows=await api.list().catch(()=>[]),query="",workRows=null,markRows=null;try{CODE2=new Map((await wtApi.list()).map(r=>[String(r.id),String(r.data?.project_code_2||"").trim()]))}catch{}try{CTRS=(await root.section("object-meta").list()).filter(r=>r.record_type==="contract")}catch{}
  const reports=()=>reportRows.map(reportData).sort((a,b)=>String(b.date||b.report_date||"").localeCompare(String(a.date||a.report_date||""))||Number(b.id)-Number(a.id));
  const canEdit=()=>window.irAccess?window.irAccess.canEdit("reports"):false;
  const loadRefs=async()=>{if(!workRows||!markRows)[workRows,markRows]=await Promise.all([wtApi.list().catch(()=>[]),marksApi.list().catch(()=>[])]);};
  const workTypes=()=>arr(workRows).map(r=>{const d=r.data||{},unit=d.unit||"",service=(d.accounting_type||"")==="service"||norm(unit)==="услуга",explicitMarked=d.has_marks===true||["installation","fabrication"].includes(d.work_category),explicitPlain=d.has_marks===false||d.work_category==="other",legacyMarked=!explicitMarked&&!explicitPlain&&!service&&(norm(d.work_type||r.title).includes("монтаж")||norm(d.work_type||r.title).includes("изготов")||arr(markRows).some(m=>String(m.data?.work_type_id||"")===String(r.id))),has_marks=!service&&(explicitMarked||legacyMarked);return{id:String(r.id),name:d.work_type||r.title||"Без названия",code:d.project_code||"",unit:service?"услуга":unit,accounting_type:service?"service":"volume",has_marks,work_category:d.work_category||"",planned_volume:num(d.planned_volume??d.plan_volume)}});
  const isServiceWork=w=>w?.accounting_type==="service"||w?.is_service===true||norm(w?.unit)==="услуга"||workTypes().some(x=>x.id===String(w?.work_type_id||"")&&x.accounting_type==="service");
  const marks=()=>arr(markRows).map(r=>({id:String(r.id),record_type:r.record_type||"item",title:r.title||"",...(r.data||{})}));
  const mountedMap=excludeId=>{const map={};for(const r of reports()){if(excludeId&&String(r.id)===String(excludeId))continue;for(const w of arr(r.items||r.works)){if(isServiceWork(w))continue;const id=String(w.mark_id||"");if(id)map[id]=(map[id]||0)+num(w.qty??w.count??w.quantity)}}return map};
  const allMountedMap=()=>mountedMap(null);
  async function syncMarks(){await loadRefs();const mm=allMountedMap();for(const raw of markRows){const d=raw.data||{},total=num(d.qty??d.count),next=Math.max(0,Math.min(total,mm[String(raw.id)]||0)),current=num(d.mounted??d.done);if(Math.abs(next-current)<1e-9)continue;await marksApi.update(raw.id,{record_type:raw.record_type||"item",title:raw.title||d.mark||"",data:{...d,mounted:next}})}markRows=await marksApi.list().catch(()=>markRows)}
  function list(){
   const all=reports(),q=query.trim().toLowerCase(),shown=all.filter(r=>!q||arr(r.items||r.works).some(w=>`${w.work_type||""} ${w.project_code||""} ${w.mark||""} ${w.name||""}`.toLowerCase().includes(q)));
   app.innerHTML=`<div class="reports-page"><div class="reports-titlebar"><button class="back" id="reportsBack">← Назад</button><div><h1>Ежедневные отчёты</h1><p>${esc(object?.name||"")}</p></div>${canEdit()?'<button class="reports-new" id="reportNew">＋ Новый отчёт</button>':""}</div><div class="reports-summary"><div><span>Всего отчётов</span><b>${all.length}</b></div><div><span>Последний отчёт</span><b>${all.length?date(all[0].date||all[0].report_date):"—"}</b></div><div><span>Дней с работами</span><b>${new Set(all.map(x=>x.date||x.report_date).filter(Boolean)).size}</b></div></div><div class="reports-toolbar"><input id="reportsSearch" value="${esc(query)}" placeholder="Поиск по виду работы, шифру или марке…"></div><div class="reports-list">${shown.length?shown.map(card).join(""):'<div class="reports-empty">Сохранённых ежедневных отчётов пока нет</div>'}</div></div>`;
   document.getElementById("reportsBack").onclick=()=>location.hash=`/objects/object/${oid}`;
   document.getElementById("reportNew")?.addEventListener("click",()=>location.hash=`/objects/object/${oid}/reports/new`);
   const s=document.getElementById("reportsSearch");if(s)s.oninput=e=>{query=e.target.value;list();const n=document.getElementById("reportsSearch");n.focus();n.setSelectionRange(n.value.length,n.value.length)};
   document.querySelectorAll("[data-report-id]").forEach(row=>{row.onclick=e=>{if(e.target.closest(".report-actions"))return;location.hash=`/objects/object/${oid}/reports/${row.dataset.reportId}`}});
   document.querySelectorAll("[data-report-edit]").forEach(b=>b.onclick=e=>{e.stopPropagation();location.hash=`/objects/object/${oid}/reports/${b.dataset.reportEdit}/edit`});
   document.querySelectorAll("[data-report-copy]").forEach(b=>b.onclick=e=>{e.stopPropagation();const r=all.find(x=>String(x.id)===String(b.dataset.reportCopy));if(!r)return;sessionStorage.setItem(`ir-report-copy-${window.name?.startsWith("ir-tab-")?window.name+"-":""}${oid}`,JSON.stringify(r));location.hash=`/objects/object/${oid}/reports/new`});
   document.querySelectorAll("[data-report-delete]").forEach(b=>b.onclick=async e=>{e.stopPropagation();const id=b.dataset.reportDelete;if(!await irConfirm(`Удалить ежедневный отчёт #${id}?`))return;await api.remove(id);reportRows=await api.list().catch(()=>[]);await syncMarks();list()});
  }
  function card(r){
   const groups=groupedWorks(r),w=weatherText(r),wind=String(r.wind||"").trim(),people=peopleCount(r),equipment=equipmentCount(r);
   const measured=groups.filter(g=>!g.service&&g.volume>0),services=groups.filter(g=>g.service),activity=window.irReportActivityPreview?.(r);
    const showText=!measured.length&&activity?.kind!=="empty",content=measured.length?[...measured,...services]:showText?[]:services;
    const workHtml=content.length?content.map(g=>`<div class="report-work-line"><strong>${esc(workLabel(g.work_type,"mount"))}</strong><span>${g.service?(g.completed?"✓ Выполнено":"Не выполнено"):`${g.project_code?`Шифр: ${esc(g.project_code)} · `:""}${(g.contracts||[]).map(t=>esc(t)+" · ").join("")}Объём: ${fmt(g.volume)} ${esc(g.unit)}`}</span></div>`).join(""):(activity?.lines||["Работы не проводились"]).slice(0,4).map(t=>'<div class="report-work-line"><strong>'+esc(workLabel(t,"mount"))+'</strong></div>').join("");
   return `<article class="report-row" data-report-id="${r.id}"><div class="report-date"><b>${date(r.date||r.report_date)}</b><span>Отчёт #${r.id}</span></div><div class="report-main">${workHtml}<div class="report-meta"><span>${weatherIcon(w)} ${esc(w)}</span>${wind?`<span>🌬 ${esc(wind)}</span>`:""}<span>♟ ${fmt(people)} чел.</span><span><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="vertical-align:-3px"><path d="M2 17v-3h12v3M14 17v-6h4l3 3.5V17M2 17h19M12 14 5 4.5M5 4.5V10M4 10.5h2"/><circle cx="6" cy="18.5" r="1.6"/><circle cx="17.5" cy="18.5" r="1.6"/></svg> ${fmt(equipment)} ед. техники</span></div></div><div class="report-side"><span>${arr(r.items||r.works).length} работ</span>${canEdit()?`<div class="report-actions"><button data-report-edit="${r.id}" title="Редактировать">✎</button><button data-report-copy="${r.id}" title="Копировать">⧉</button><button data-report-delete="${r.id}" class="report-delete" title="Удалить">⌫</button></div>`:""}</div></article>`;
  }
  const wtOptions=selected=>`<option value="">Выберите вид работы</option>${workTypes().map(w=>`<option value="${w.id}" ${String(selected||"")===w.id?"selected":""}>${esc(workLabel(w.name,"mount"))}${w.accounting_type==="service"?" · Услуга":w.has_marks?`${w.code?" · "+esc(w.code):""} · ${esc(w.unit)}`:` · ${esc(w.unit)}`}</option>`).join("")}`;
  const workerRow=x=>`<div class="dynamic-row worker-row"${x?.crew?' data-crew="1"':""}${x&&!Object.keys(x).length?' data-blank="1"':""}><label>Должность<input name="worker_role" value="${esc(x?.role||x?.name||"Монтажник")}"></label><label>Количество<input type="number" min="1" name="worker_count" value="${esc(x?.count||1)}"></label><button type="button" class="row-remove">×</button></div>`;
  const responsibleRow=x=>`<div class="dynamic-row responsible-row"${x?.crew?' data-crew="1"':""}><label>Должность<input name="responsible_role" value="${esc(x?.role||"")}" placeholder="Прораб"></label><label>ФИО<input name="responsible_name" value="${esc(x?.name||"")}"></label><button type="button" class="row-remove">×</button></div>`;
  const equipmentRow=x=>`<div class="dynamic-row equipment-row"><label>Техника<input name="equipment_name" value="${esc(x?.name||"")}" placeholder="Автокран"></label><label>Количество<input type="number" min="1" name="equipment_count" value="${esc(x?.count||1)}"></label><button type="button" class="row-remove">×</button></div>`;
  const workRow=x=>`<div class="dynamic-row work-row report-work-picker" data-initial-mark="${esc(x?.mark_id||"")}" data-initial-qty="${esc(x?.qty||"")}"><label class="rw-work">Вид работы<select name="work_type_id">${wtOptions(x?.work_type_id)}</select></label><label class="rw-code">Шифр проекта<input name="project_code" readonly value="${esc(x?.project_code||"")}" placeholder="—"></label><label class="rw-unit">Ед. изм.<input name="unit" readonly value="${esc(x?.unit||"")}" placeholder="—"></label><label class="rw-mark">Марка из ведомости<div class="mark-picker"><input name="mark_search" autocomplete="off" value="${esc(x?.mark?`${x.mark}${x.name?" — "+x.name:""}`:"")}" placeholder="Поиск по марке или наименованию…"><input type="hidden" name="mark_id" value="${esc(x?.mark_id||"")}"><div class="mark-results" hidden></div></div><div class="selected-mark-balance" hidden></div></label><label class="rw-qty">Количество<input name="qty" inputmode="decimal" value="${esc(x?.qty||"")}" placeholder="0"></label><label class="rw-volume">Объём<input name="volume" readonly value="${esc(x?.volume||"")}" placeholder="0"></label><label class="rw-service" hidden>Статус услуги<select name="service_completed"><option value="1" ${x?.completed!==false?"selected":""}>Выполнено</option><option value="0" ${x?.completed===false?"selected":""}>Не выполнено</option></select></label><button type="button" class="row-remove">×</button></div>`;
  async function form(mode,data={}){
   await loadRefs();
   const editing=mode==="edit",view=mode==="view",editId=editing||view?String(data.id||route.reportId||""):null,baseMounted=mountedMap(editing?editId:null),mountedAll=allMountedMap();
   const workers=arr(data.workers||data.people),responsible=arr(data.responsible),equipment=arr(data.equipment),rawWorks=arr(data.items||data.works),works=[];{const serviceIndex=new Map();for(const w of rawWorks){const wt=workTypes().find(x=>x.id===String(w.work_type_id||"")),service=w.accounting_type==="service"||w.is_service===true||norm(w.unit)==="услуга"||wt?.accounting_type==="service";if(!service){works.push(w);continue}const key=String(w.work_type_id||wt?.id||w.work_type||"");if(!serviceIndex.has(key)){serviceIndex.set(key,works.length);works.push({...w,accounting_type:"service",is_service:true,unit:"услуга"})}else{const i=serviceIndex.get(key),prev=works[i],done=serviceDone(prev)||serviceDone(w);works[i]={...prev,...w,completed:done,service_completed:done,accounting_type:"service",is_service:true,unit:"услуга"}}}}
   const title=view?`Ежедневный отчёт #${editId}`:editing?`Редактирование ежедневного отчёта #${editId}`:"Новый ежедневный отчёт";
   app.innerHTML=`<div class="report-form-page"><div class="report-form-head"><button class="back" id="reportFormBack">← К отчётам</button><div><h1>${title}</h1><p>${esc(object?.name||"")}</p></div>${!view?`<button class="report-save" form="dailyReportForm">${editing?"Сохранить изменения":"Сохранить отчёт"}</button>`:""}</div><form id="dailyReportForm" class="daily-report-form"><section class="report-form-section"><div class="rfs-head"><span>01</span><div><h2>Дата и погода</h2><p>Основная информация за рабочий день</p></div></div><div class="rfs-body report-grid-3"><label>Дата отчёта<input type="date" name="date" required value="${esc(data.date||data.report_date||"")}"></label><label>Погода<select name="weather">${["Ясно","Облачно","Дождь","Снег","Гроза","Туман"].map(x=>`<option ${weatherText(data)===x?"selected":""}>${x}</option>`).join("")}</select></label><label>Ветер<input name="wind" value="${esc(data.wind||"")}" placeholder="Например: 5 м/с"></label></div></section><section class="report-form-section"><div class="rfs-head"><span>02</span><div><h2>Работники по должностям</h2><p>Количество людей на объекте</p></div>${!view?'<button type="button" class="rfs-add" id="crewPickBtn" title="Отметить, кто из работников объекта был на смене">👷 Из списка работников</button><button type="button" class="rfs-add" data-add="workers">＋ Добавить</button>':""}</div><div class="rfs-body dynamic-list" id="workersList">${(workers.length?workers:[{}]).map(workerRow).join("")}</div><div class="report-crew" id="crewBox"></div></section><section class="report-form-section"><div class="rfs-head"><span>03</span><div><h2>Ответственные лица</h2><p>Прораб, мастер, инженер ПТО и другие</p></div>${!view?'<button type="button" class="rfs-add" data-add="responsible">＋ Добавить</button>':""}</div><div class="rfs-body dynamic-list" id="responsibleList">${(responsible.length?responsible:[{}]).map(responsibleRow).join("")}</div></section><section class="report-form-section"><div class="rfs-head"><span>04</span><div><h2>Техника</h2><p>Техника, задействованная за день</p></div>${!view?'<button type="button" class="rfs-add" data-add="equipment">＋ Добавить</button>':""}</div><div class="rfs-body dynamic-list" id="equipmentList">${(equipment.length?equipment:[{}]).map(equipmentRow).join("")}</div></section><section class="report-form-section"><div class="rfs-head"><span>05</span><div><h2>Выполненные работы</h2><p>Монтаж и изготовление — по маркам; другие работы — по объёму; услуги — выполнено / не выполнено</p></div>${!view?'<button type="button" class="rfs-add" data-add="works">＋ Добавить работу</button>':""}</div><div class="rfs-body dynamic-list" id="worksList">${(works.length?works:[{}]).map(workRow).join("")}</div></section><section class="report-form-section"><div class="rfs-head"><span>06</span><div><h2>Дополнительная информация</h2></div></div><div class="rfs-body"><textarea name="note" class="report-note" placeholder="Введите дополнительную информацию…">${esc(data.note||"")}</textarea></div></section><section class="report-form-section"><div class="rfs-head"><span>07</span><div><h2>Фото</h2><p>До 12 фотографий с объекта</p></div></div><div class="rfs-body"><div class="report-photo-grid">${Array.from({length:12},(_,i)=>`<button type="button" class="report-photo-slot"><b>＋</b><span>Фото ${i+1}</span></button>`).join("")}</div></div></section>${!view?`<div class="report-form-bottom"><button type="button" id="reportCancel">Отмена</button><button class="report-save">${editing?"Сохранить изменения":"Сохранить отчёт"}</button></div>`:""}</form></div>`;
   if(!view){const reportForm=document.getElementById("dailyReportForm");reportForm.dataset.extraInlineSave="1";await window.irReportExtraSections?.enhanceForm?.(data)}
   const back=()=>location.hash=`/objects/object/${oid}/reports`;document.getElementById("reportFormBack").onclick=back;document.getElementById("reportCancel")?.addEventListener("click",back);
   if(view){document.querySelectorAll("#dailyReportForm input,#dailyReportForm select,#dailyReportForm textarea,#dailyReportForm button").forEach(x=>x.disabled=true);return}
   const markState=m=>{const total=num(m.qty??m.count),mounted=Math.min(total,mountedAll[String(m.id)]||0),base=Math.min(total,baseMounted[String(m.id)]||0),left=Math.max(0,total-mounted),available=Math.max(0,total-base),uv=num(m.unit_volume??m.volume_one);return{total,mounted,left,available,uv}};
   function setupWorkRow(r){
    const wt=r.querySelector('[name="work_type_id"]'),code=r.querySelector('[name="project_code"]'),unit=r.querySelector('[name="unit"]'),search=r.querySelector('[name="mark_search"]'),mid=r.querySelector('[name="mark_id"]'),qty=r.querySelector('[name="qty"]'),vol=r.querySelector('[name="volume"]'),serviceSelect=r.querySelector('[name="service_completed"]'),box=r.querySelector('.mark-results'),balance=r.querySelector('.selected-mark-balance');let selected=marks().find(m=>m.id===String(mid.value));
    const showBalance=()=>{if(!selected){balance.hidden=true;return}const s=markState(selected);balance.innerHTML=`<span>Всего: <b>${fmt(s.total)}</b></span><span class="mounted">Смонтировано: <b>${fmt(s.mounted)}</b></span><span class="left">Осталось: <b>${fmt(s.left)}</b></span><span>Доступно в отчёте: <b>${fmt(s.available)}</b></span>`;balance.hidden=false;qty.max=String(s.available)};
    const calc=()=>{const w=workTypes().find(x=>x.id===String(wt.value));if(w&&!w.has_marks&&w.accounting_type!=="service"){vol.value=fmt(num(qty.value));return}if(!selected){vol.value="0";return}const s=markState(selected),q=num(qty.value);if(q>s.available)qty.value=fmt(s.available);vol.value=fmt(num(qty.value)*s.uv)};
    const renderMarks=()=>{const q=search.value.trim().toLowerCase(),wid=String(wt.value),list=marks().filter(m=>String(m.work_type_id||"")===wid&&(!q||`${m.mark||m.title||""} ${m.name||""}`.toLowerCase().includes(q))).sort((a,b)=>String(a.mark||a.title||"").localeCompare(String(b.mark||b.title||""),"ru",{numeric:true}));box.innerHTML=list.length?list.map(m=>{const s=markState(m),done=s.left<=0&&!editing;return `<button type="button" data-mid="${m.id}" class="mark-result-${done?"done":s.mounted>0?"partial":"left"}" ${done?"disabled title=\"Марка смонтирована на 100%\"":""}><b>${esc(m.mark||m.title||"—")}</b><span>${esc(m.name||"")}</span><i>Всего ${fmt(s.total)} · Смонт. ${fmt(s.mounted)} · Ост. ${fmt(s.left)} · ${fmt(s.uv)} ${esc(m.unit||unit.value)}</i></button>`}).join(""):'<div class="mark-result-empty">Марки не найдены</div>';box.hidden=false;box.querySelectorAll("button:not(:disabled)[data-mid]").forEach(b=>b.onclick=()=>{selected=marks().find(m=>m.id===String(b.dataset.mid));mid.value=selected.id;search.value=`${selected.mark||selected.title||""}${selected.name?" — "+selected.name:""}`;box.hidden=true;showBalance();calc()})};
    const syncType=()=>{const w=workTypes().find(x=>x.id===String(wt.value)),service=w?.accounting_type==="service",plain=Boolean(w&&!service&&!w.has_marks),serviceLabel=serviceSelect?.closest(".rw-service"),markLabel=search?.closest(".rw-mark"),qtyLabel=qty?.closest(".rw-qty"),volumeLabel=vol?.closest(".rw-volume");r.classList.toggle("service-mode",service);r.classList.toggle("plain-mode",plain);if(serviceLabel)serviceLabel.hidden=!service;if(markLabel)markLabel.hidden=service||plain;if(qtyLabel){qtyLabel.hidden=service;const text=[...qtyLabel.childNodes].find(n=>n.nodeType===3);if(text)text.nodeValue=plain?"Объём выполнено":"Количество"}if(volumeLabel)volumeLabel.hidden=service||plain;code.value=service||plain?"":w?.code||"";unit.value=service?"услуга":w?.unit||"";if(service||plain){selected=null;mid.value="";search.value="";balance.hidden=true;box.hidden=true;if(service){qty.value="";vol.value=""}else calc()}else{showBalance();calc()}};wt.onchange=()=>{const w=workTypes().find(x=>x.id===String(wt.value));if(w?.accounting_type==="service"&&wt.value){const duplicate=[...document.querySelectorAll(".work-row")].some(other=>other!==r&&String(other.querySelector('[name="work_type_id"]')?.value||"")===String(wt.value));if(duplicate){reportError("Эта услуга уже добавлена в отчёт. Одна работа не может одновременно быть выполнена и не выполнена.");wt.value="";}}selected=null;mid.value="";search.value="";qty.value="";vol.value="";balance.hidden=true;box.hidden=true;syncType()};search.onfocus=()=>{const w=workTypes().find(x=>x.id===String(wt.value));if(w?.accounting_type!=="service")renderMarks()};search.oninput=()=>{selected=null;mid.value="";balance.hidden=true;renderMarks()};qty.oninput=calc;syncType();
   }
   const bindRows=()=>{document.querySelectorAll(".work-row").forEach(r=>{if(!r.dataset.bound){r.dataset.bound="1";setupWorkRow(r)}});document.querySelectorAll(".row-remove").forEach(b=>b.onclick=()=>{const list=b.closest(".dynamic-list");if(list.children.length>1)b.closest(".dynamic-row").remove()})};
   document.querySelectorAll("[data-add]").forEach(b=>b.onclick=()=>{const map={workers:["workersList",()=>workerRow({})],responsible:["responsibleList",()=>responsibleRow({})],equipment:["equipmentList",()=>equipmentRow({})],works:["worksList",()=>workRow({})]},[id,fn]=map[b.dataset.add];document.getElementById(id).insertAdjacentHTML("beforeend",fn());bindRows()});bindRows();
   let crew=arr(data.crew).filter(x=>x&&x.name);
   const crewPaint=()=>{const b=document.getElementById("crewBox");if(!b)return;b.innerHTML=crew.length?`<span class="report-crew-title">На смене (${crew.length}):</span>${crew.map(c=>`<span class="report-crew-chip" title="${esc(c.position||"")}">${esc(c.name)}${!view?`<button type="button" data-crew-off="${esc(c.id)}" title="Убрать">×</button>`:""}</span>`).join("")}`:"";b.querySelectorAll("[data-crew-off]").forEach(x=>x.onclick=()=>{crew=crew.filter(c=>String(c.id)!==x.dataset.crewOff);crewRows()})};
   const isItr=pos=>/прораб|производител[ья] работ|мастер|инженер|пто|начальник|главн|руководител|директор|технолог|геодезист|сметчик|охран[аы] труда|техник[ -]по|по тб|специалист|менеджер/i.test(String(pos||""));
   const shortName=n=>{const p=String(n||"").trim().split(/\s+/);return p.length>1?`${p[0]} ${p.slice(1,3).map(x=>x[0].toUpperCase()+".").join("")}`:p[0]||""};
   const crewRows=()=>{const list=document.getElementById("workersList"),rl=document.getElementById("responsibleList");list.querySelectorAll('.worker-row[data-crew],.worker-row[data-blank]').forEach(x=>x.remove());if(rl){rl.querySelectorAll(".responsible-row").forEach(x=>{const v=[...x.querySelectorAll("input")].map(i=>i.value.trim()).join("");if(x.dataset.crew||!v)x.remove()});const have=new Set([...rl.querySelectorAll('[name="responsible_name"]')].map(i=>norm(i.value)));rl.insertAdjacentHTML("beforeend",crew.filter(c=>isItr(c.position)&&!have.has(norm(shortName(c.name)))&&!have.has(norm(c.name))).map(c=>responsibleRow({role:c.position,name:shortName(c.name),crew:1})).join(""));if(!rl.children.length)rl.insertAdjacentHTML("beforeend",responsibleRow({}))}const g=new Map();for(const c of crew.filter(c=>!isItr(c.position))){const k=String(c.position||"").trim()||"Рабочий";g.set(k,(g.get(k)||0)+1)}list.insertAdjacentHTML("afterbegin",[...g].map(([role,count])=>workerRow({role,count,crew:1})).join(""));if(!list.children.length)list.insertAdjacentHTML("beforeend",workerRow({}));bindRows();crewPaint()};
   crewPaint();
   const crewBtn=document.getElementById("crewPickBtn");if(crewBtn)crewBtn.onclick=async()=>{let all=[];try{const v=await window.irCompanyData.get("workers",true);all=arr(v?.list).filter(w=>w&&w.name&&(w.objects||[]).map(String).includes(String(oid)))}catch{}all.sort((a,b)=>String(a.name).localeCompare(String(b.name),"ru"));document.getElementById("crewPick")?.remove();document.body.insertAdjacentHTML("beforeend",`<dialog id="crewPick" class="finance-dialog workers-dialog"><div class="finance-form-head"><div><h2>Кто был на смене</h2><p>Работники объекта — количество по должностям посчитается само</p></div><button type="button" class="finance-x" id="crewX">×</button></div>${all.length?`<input id="crewSearch" class="workers-pick-search" placeholder="Поиск: ФИО, должность"><div class="report-crew-all" id="crewAll" role="checkbox" tabindex="0"><span class="rc-box"></span>Отметить всех</div><div class="report-crew-list" id="crewList">${all.map(w=>`<div class="report-crew-row${crew.some(c=>String(c.id)===String(w.id))?" on":""}" role="checkbox" tabindex="0" data-id="${esc(w.id)}" data-q="${esc(norm(w.name+" "+(w.position||"")))}"><span class="rc-box"></span><b>${esc(w.name)}</b><small>${esc(w.position||"—")}</small></div>`).join("")}</div>`:`<div class="finance-empty">На объекте пока нет работников — добавьте их в разделе «Работники» объекта.</div>`}<div class="actions"><button type="button" id="crewCancel">Отмена</button>${all.length?'<button type="button" class="primary" id="crewOk">Готово</button>':""}</div></dialog>`);const d=document.getElementById("crewPick"),close=()=>{d.close();d.remove()};document.getElementById("crewX").onclick=close;document.getElementById("crewCancel").onclick=close;const rows=()=>[...d.querySelectorAll(".report-crew-row")],tog=(el,v)=>{el.classList.toggle("on",v);el.setAttribute("aria-checked",v?"true":"false")},ca=document.getElementById("crewAll"),allSync=()=>{if(ca){const vis=rows().filter(x=>!x.hidden);tog(ca,!!vis.length&&vis.every(x=>x.classList.contains("on")))}};rows().forEach(x=>{tog(x,x.classList.contains("on"));x.onclick=()=>{tog(x,!x.classList.contains("on"));allSync()};x.onkeydown=e=>{if(e.key===" "||e.key==="Enter"){e.preventDefault();x.click()}}});const s=document.getElementById("crewSearch");if(s)s.oninput=()=>{const q=norm(s.value);rows().forEach(x=>x.hidden=!!q&&!x.dataset.q.includes(q));allSync()};if(ca){allSync();ca.onclick=()=>{const v=!ca.classList.contains("on");rows().filter(x=>!x.hidden).forEach(x=>tog(x,v));tog(ca,v)};ca.onkeydown=e=>{if(e.key===" "||e.key==="Enter"){e.preventDefault();ca.click()}}}const ok=document.getElementById("crewOk");if(ok)ok.onclick=()=>{const ids=new Set(rows().filter(x=>x.classList.contains("on")).map(x=>x.dataset.id));crew=all.filter(w=>ids.has(String(w.id))).map(w=>({id:String(w.id),name:String(w.name),position:String(w.position||"")}));crewRows();close()};d.showModal()};
   const reportForm=document.getElementById("dailyReportForm");
   const reportError=(message,field)=>{
    let box=reportForm.querySelector(".report-inline-error");
    if(!box){box=document.createElement("div");box.className="report-inline-error";box.setAttribute("role","alert");reportForm.prepend(box)}
    box.textContent=String(message);box.hidden=false;
    if(field)reportForm.querySelector('[name="'+field+'"]')?.focus();
   };
   reportForm.addEventListener("input",()=>{const box=reportForm.querySelector(".report-inline-error");if(box)box.hidden=true});
   reportForm.onsubmit=async e=>{
    e.preventDefault();const f=e.currentTarget,fd=new FormData(f),chosenDate=String(fd.get("date")||"");
    if(!chosenDate)return reportError("Укажите дату отчёта.","date");
    if(reports().some(r=>String(r.id)!==String(editId||"")&&String(r.date||r.report_date||"")===chosenDate))return reportError(`На дату ${date(chosenDate)} ежедневный отчёт уже существует.`,"date");
    const workersNow=[...f.querySelectorAll(".worker-row")].map(r=>({role:r.querySelector('[name="worker_role"]').value,count:num(r.querySelector('[name="worker_count"]').value),...(r.dataset.crew?{crew:1}:{})})).filter(x=>x.role&&x.count);
    const responsibleNow=[...f.querySelectorAll(".responsible-row")].map(r=>({role:r.querySelector('[name="responsible_role"]').value,name:r.querySelector('[name="responsible_name"]').value,...(r.dataset.crew?{crew:1}:{})})).filter(x=>x.role||x.name);
    const equipmentNow=[...f.querySelectorAll(".equipment-row")].map(r=>({name:r.querySelector('[name="equipment_name"]').value,count:num(r.querySelector('[name="equipment_count"]').value)})).filter(x=>x.name&&x.count);
    const worksNow=[...f.querySelectorAll(".work-row")].map(r=>{const wid=String(r.querySelector('[name="work_type_id"]').value),w=workTypes().find(x=>x.id===wid),service=w?.accounting_type==="service";if(service){const completed=r.querySelector('[name="service_completed"]')?.value!=="0";return{work_type_id:wid,work_type:w?.name||"",accounting_type:"service",is_service:true,completed,service_completed:completed,project_code:"",unit:"услуга",mark_id:"",mark:"",name:"",qty:0,unit_volume:0,volume:0}}const q=num(r.querySelector('[name="qty"]').value);if(w&&!w.has_marks)return{work_type_id:wid,work_type:w.name||"",accounting_type:"volume",project_code:"",unit:w.unit||"",mark_id:"",mark:"",name:"",qty:q,unit_volume:1,volume:q};const mid=String(r.querySelector('[name="mark_id"]').value),m=marks().find(x=>x.id===mid),uv=num(m?.unit_volume??m?.volume_one);return{work_type_id:wid,work_type:w?.name||"",accounting_type:"volume",project_code:w?.code||"",unit:w?.unit||"",mark_id:mid,mark:m?.mark||m?.title||"",name:m?.name||"",qty:q,unit_volume:uv,volume:q*uv}}).filter(x=>x.work_type_id&&(x.accounting_type==="service"||x.mark_id||x.qty));const serviceIds=worksNow.filter(x=>x.accounting_type==="service").map(x=>String(x.work_type_id));if(new Set(serviceIds).size!==serviceIds.length)return reportError("Одна услуга может быть добавлена в ежедневный отчёт только один раз.");
        const byMark={};for(const w of worksNow)if(w.mark_id)byMark[w.mark_id]=(byMark[w.mark_id]||0)+num(w.qty);for(const [mid,q] of Object.entries(byMark)){const m=marks().find(x=>x.id===mid),s=m?markState(m):null;if(s&&q>s.available+1e-9)return reportError(`По марке ${m.mark||m.title||""} доступно ${fmt(s.available)}, а указано ${fmt(q)}.`)}
    const extra=window.irReportExtraSections?.capture?.(f)||{daily_summary:arr(data.daily_summary),additional_works:arr(data.additional_works),signed_act:data.signed_act||null};
    const filledSummary=arr(extra.daily_summary).some(x=>String(typeof x==="string"?x:x?.text||"").trim());
    const filledAdditional=arr(extra.additional_works).some(x=>String(x?.name||x?.qty||x?.volume||"").trim());
    if(!worksNow.length&&!String(fd.get("note")||"").trim()&&!filledSummary&&!filledAdditional)return reportError("Добавьте выполненную работу, сводку за день или дополнительную информацию.");
    const payload={record_type:"item",title:`Отчёт ${date(chosenDate)}`,data:{date:chosenDate,weather:fd.get("weather"),wind:fd.get("wind"),workers:workersNow,crew,responsible:responsibleNow,equipment:equipmentNow,items:worksNow,note:fd.get("note"),photos:arr(data.photos),daily_summary:arr(extra.daily_summary),additional_works:arr(extra.additional_works),signed_act:extra.signed_act||null}};
    try{
    let saved;if(editing){await api.update(editId,payload);saved={id:editId}}else saved=await api.create(payload);
    if(extra.delete_act&&extra.delete_act!==extra.signed_act?.path){try{await irProject.reportDocuments?.remove?.(extra.delete_act)}catch(e){console.warn("Старый общий акт не удалён:",e)}}
    reportRows=await api.list().catch(()=>reportRows);await syncMarks();location.hash=`/objects/object/${oid}/reports/${saved.id}`;
    }catch(error){console.error("Report save failed",error);reportError("Не удалось сохранить отчёт: "+String(error?.message||error));}
   };
  }
  if(route.mode==="new"){
   let copied={};try{const keys=[`ir-report-copy-${window.name?.startsWith("ir-tab-")?window.name+"-":""}${oid}`,`ir-report-copy-${oid}`],key=keys.find(k=>sessionStorage.getItem(k)),raw=key&&sessionStorage.getItem(key);if(raw){const{id,...rest}=JSON.parse(raw)||{};copied=rest;keys.forEach(k=>sessionStorage.removeItem(k))}}catch{}return form("new",copied);
  }
  if(route.mode==="edit"||route.mode==="view"){
   const rec=reports().find(r=>String(r.id)===String(route.reportId));if(!rec){location.hash=`/objects/object/${oid}/reports`;return}return form(route.mode,rec);
  }
  list();
 };
})();

;

/* #10: src/report-view-page.js */
"use strict";
(()=>{
 const workLabel=(v,context="base")=>window.irWorkNames?.format?.(v,context)||String(v??"");
 const base=window.irReportsPage;if(typeof base!=="function")return;
 const esc=v=>String(v??"").replace(/[&<>\"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
 const arr=v=>Array.isArray(v)?v:[];
 const num=v=>Number(String(v??0).replace(",","."))||0;
 const fmt=v=>{const n=num(v);return Number.isInteger(n)?String(n):String(Number(n.toFixed(4))).replace(".",",")};
 const norm=v=>String(v??"").trim().toLowerCase().replace(/\s+/g," ");
 const serviceDone=w=>w?.completed===true||w?.service_completed===true||["done","выполнено"].includes(norm(w?.status));
 const hasMark=w=>Boolean(String(w?.mark_id||w?.mark||"").trim());
 const workQty=w=>num(w?.qty??w?.count??w?.quantity);
 const workValue=w=>{const direct=num(w?.volume??w?.total_volume);if(direct)return direct;const uv=num(w?.unit_volume??w?.volume_one??w?.volume1);if(uv)return workQty(w)*uv;return hasMark(w)?0:workQty(w)};
 const dmy=v=>{const p=String(v||"").slice(0,10).split("-");return p.length===3?`${p[2]}.${p[1]}.${p[0]}`:"—"};
 const canEdit=()=>window.irAccess?window.irAccess.canEdit("reports"):false;
 const reportData=r=>({id:String(r.id),record_type:r.record_type||"item",title:r.title||"",...(r.data||{})});
 const countPeople=r=>{const workers=arr(r.workers).length?arr(r.workers):arr(r.people),responsible=arr(r.responsible).length?arr(r.responsible):arr(r.responsibles),workersCount=workers.reduce((s,x)=>s+num(x.count??x.qty),0),responsibleCount=responsible.reduce((s,x)=>{const explicit=num(x.count??x.qty);return s+(explicit>0?explicit:(String(x.name||x.role||"").trim()?1:0))},0);return workersCount+responsibleCount};
 const countEquipment=r=>arr(r.equipment).reduce((s,x)=>s+num(x.count??x.qty),0);
 const measure=()=>window.irMeasure||{meta:()=>({totalLabel:"Общий объём",itemLabel:"Объём 1 ед.",accent:"slate"}),totals:()=>[]};
 const tempText=v=>{if(v===""||v==null)return"Температура не указана";const n=num(v);return`${n>0?"+":""}${fmt(n)}°C`};
 const svg=body=>`<svg viewBox="0 0 24 24" aria-hidden="true">${body}</svg>`;
 const weatherKind=w=>({"Ясно":"sun","Облачно":"cloud","Дождь":"rain","Снег":"snow","Гроза":"storm","Туман":"fog"})[w]||"cloud";
 const weatherSvg=w=>{const k=weatherKind(w),m={sun:'<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',cloud:'<path d="M6 18h11a4 4 0 0 0 .4-8A6 6 0 0 0 6.2 9.1 4.5 4.5 0 0 0 6 18z"/>',rain:'<path d="M6 15h11a4 4 0 0 0 .4-8A6 6 0 0 0 6.2 6.1 4.5 4.5 0 0 0 6 15zM8 18l-1 3M13 18l-1 3M18 18l-1 3"/>',snow:'<path d="M6 14h11a4 4 0 0 0 .4-8A6 6 0 0 0 6.2 5.1 4.5 4.5 0 0 0 6 14zM8 18h.01M13 19h.01M18 18h.01"/>',storm:'<path d="M6 14h11a4 4 0 0 0 .4-8A6 6 0 0 0 6.2 5.1 4.5 4.5 0 0 0 6 14zM13 15l-3 5h3l-1 3 4-6h-3z"/>',fog:'<path d="M4 8h16M2 12h20M5 16h14"/>'};return svg(m[k])};
 const userSvg=()=>svg('<circle cx="12" cy="7" r="3"/><path d="M6 21v-2a6 6 0 0 1 12 0v2"/>');
 const photoSvg=()=>svg('<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="10" r="2"/><path d="m5 17 4-4 3 3 2-2 5 3"/>');
 const printableHtml=(title,card)=>`<!doctype html><html lang="ru"><head><meta charset="UTF-8"><title>${esc(title)}</title><style>@page{size:A4;margin:8mm 0}*{box-sizing:border-box}body{margin:0;padding:0;background:#fff;color:#17364d;font:13px Arial,sans-serif}.report-view-card{width:100%;margin:0;padding:0 8mm}.report-view-hero{display:flex;justify-content:space-between;align-items:flex-end;border-bottom:2px solid #d9e4eb;padding:0 0 12px;margin-bottom:14px}.report-view-hero h1{margin:4px 0;font-size:22px}.rv-summary,.rv-totals{display:grid;grid-template-columns:repeat(4,1fr);gap:8px}.rv-summary>div,.rv-total-card,.rv-section{border:1px solid #dfe7ed;border-radius:10px;padding:12px}.rv-section{margin-top:10px}.rv-work-table{width:100%;border-collapse:collapse}.rv-work-table th,.rv-work-table td{padding:8px;border-bottom:1px solid #e7edf1;text-align:left}.rv-photo-grid{display:grid;grid-template-columns:repeat(3,1fr);gap:7px}.rv-photo-grid img{width:100%;height:160px;object-fit:cover;border-radius:7px}.report-view-actions,.report-view-back,.rv-lightbox{display:none!important}</style></head><body>${card}</body></html>`;
 async function renderView(oid,reportId){
  const app=document.getElementById("app"),root=irProject.data.forObject(oid),api=root.section("reports"),object=await irProject.data.objects.get(oid),raw=await api.list().catch(()=>[]),record=raw.find(x=>String(x.id)===String(reportId));if(!record){location.hash=`/objects/object/${oid}/reports`;return}
  const r=reportData(record),ordered=[...raw].sort((a,b)=>(Number(a.id)||0)-(Number(b.id)||0)),no=Math.max(1,ordered.findIndex(x=>String(x.id)===String(reportId))+1),weather=typeof r.weather==="string"?r.weather:(r.weather?.text||r.weather?.condition||"Не указана"),temperature=r.temperature??r.temp??r.weather?.temperature??r.weather?.temp??"",people=countPeople(r),equipment=countEquipment(r),rawWorks=arr(r.items||r.works),works=[];{const serviceIndex=new Map();for(const w of rawWorks){const service=w.accounting_type==="service"||w.is_service===true||norm(w.unit)==="услуга";if(!service){works.push(w);continue}const key=String(w.work_type_id||w.work_type||"");if(!serviceIndex.has(key)){serviceIndex.set(key,works.length);works.push({...w,unit:"услуга",accounting_type:"service",is_service:true})}else{const i=serviceIndex.get(key),prev=works[i],done=serviceDone(prev)||serviceDone(w);works[i]={...prev,...w,completed:done,service_completed:done,unit:"услуга",accounting_type:"service",is_service:true}}}}const photos=arr(r.photos).slice(0,12),photoUrls=await Promise.all(photos.map(p=>irProject.images.read(p).catch(()=>"")));
  const workers=arr(r.workers||r.people),responsible=arr(r.responsible||r.responsibles),equipmentRows=arr(r.equipment),isService=w=>w.accounting_type==="service"||w.is_service===true||norm(w.unit)==="услуга",volumeWorks=works.filter(w=>!isService(w)).map(w=>({...w,volume:workValue(w)})),totals=measure().totals(volumeWorks);
  const activity=window.irReportActivityPreview?.(r);
  const markedWorks=works.filter(w=>!isService(w)&&hasMark(w)),plainWorks=works.filter(w=>!isService(w)&&!hasMark(w)),serviceWorks=works.filter(isService),markedRows=markedWorks.map(w=>{const m=measure().meta(w.unit);return`<tr><td><b>${esc(workLabel(w.work_type||w.type||"Работа","mount"))}</b></td><td>${esc(w.project_code||w.code||"—")}</td><td>${esc(w.mark||"—")}${w.name?`<small>${esc(w.name)}</small>`:""}</td><td>${fmt(workQty(w))}</td><td><span class="rv-value-label">${esc(m.totalLabel)}</span><b>${fmt(workValue(w))} ${esc(w.unit||"")}</b></td></tr>`}).join(""),plainRows=plainWorks.map(w=>`<tr><td><b>${esc(workLabel(w.work_type||w.type||"Работа","mount"))}</b></td><td></td><td>${esc(w.unit||"—")}</td><td><b>${fmt(workQty(w))}</b></td></tr>`).join(""),serviceRows=serviceWorks.map(w=>`<tr class="rv-service-row"><td><b>${esc(workLabel(w.work_type||w.type||"Услуга","mount"))}</b></td><td><b class="${serviceDone(w)?"rv-service-done":"rv-service-pending"}">${serviceDone(w)?"✓ Выполнено":"Не выполнено"}</b></td></tr>`).join(""),markedBlock=markedWorks.length?`<div class="rv-work-block"><div class="rv-work-block-title">Работы по маркам</div><div class="rv-table-wrap"><table class="rv-work-table"><thead><tr><th>Вид работы</th><th>Шифр</th><th>Марка</th><th>Кол-во</th><th>Итог</th></tr></thead><tbody>${markedRows}</tbody></table></div></div>`:"",plainBlock=plainWorks.length?`<div class="rv-work-block rv-plain-work-block"><div class="rv-work-block-title">Работы</div><div class="rv-table-wrap"><table class="rv-work-table rv-plain-work-table"><thead><tr><th>Вид работы</th><th></th><th>Ед. измерения</th><th>Кол-во Итого</th></tr></thead><tbody>${plainRows}</tbody></table></div></div>`:"",serviceBlock=serviceWorks.length?`<div class="rv-work-block rv-service-work-block"><div class="rv-work-block-title">Услуги</div><div class="rv-table-wrap"><table class="rv-work-table rv-service-work-table"><thead><tr><th>Вид работы</th><th>Статус</th></tr></thead><tbody>${serviceRows}</tbody></table></div></div>`:"",workBlocks=markedBlock+plainBlock+serviceBlock||(activity?.kind!=="empty"?"":'<div class="rv-empty">Работы не проводились</div>');
  const serviceDoneCount=serviceWorks.filter(serviceDone).length,totalHtml=(totals.length?totals.map(t=>`<div class="rv-total-card rv-accent-${esc(t.accent)}"><small>${esc(t.label)}</small><b>${fmt(t.value)} ${esc(t.unit)}</b></div>`).join(""):"")+(serviceWorks.length?`<div class="rv-total-card rv-accent-green"><small>Услуги выполнено</small><b>${serviceDoneCount} / ${serviceWorks.length}</b></div>`:"")||(activity?.kind!=="empty"?"":'<div class="rv-total-card"><small>Выполненные работы</small><b>Нет объёмов</b></div>');
  const chip=(title,value)=>`<div class="rv-chip"><small>${esc(title)}</small><b>${esc(value)}</b></div>`;
  const workerChips=workers.map(x=>chip(x.role||x.name||"Работник",`${fmt(x.count??x.qty)} чел.`)).join("")||'<span class="rv-empty">Не указаны</span>';
  const responsibleChips=responsible.map(x=>chip(x.role||"Ответственный",x.name||"—")).join("")||'<span class="rv-empty">Не указаны</span>';
  const equipmentChips=equipmentRows.map(x=>chip(x.name||x.type||"Техника",`${fmt(x.count??x.qty)} ед.`)).join("")||'<span class="rv-empty">Не указана</span>';
  const photoCount=photoUrls.filter(Boolean).length,photoHtml=photoCount?photoUrls.map((src,i)=>src?`<button type="button" class="rv-photo" data-photo-index="${i}"><img src="${src}" alt="Фото ${i+1}"><span>Фото ${i+1}</span></button>`:"").join(""):'<div class="rv-empty">Фотографии не добавлены</div>';
  app.innerHTML=`<div class="report-view-page"><div class="report-view-top"><button class="back report-view-back" id="rvBack">← Ко всем отчётам</button><div class="report-view-actions">${canEdit()?`<button id="rvEdit">✎ Редактировать</button><button id="rvDelete" class="danger">Удалить</button>`:""}<button id="rvHtml">HTML</button><button id="rvPdf">PDF</button><button id="rvPrint">Печать</button></div></div><article class="report-view-card" id="rvCard"><div class="report-view-hero"><div><small>ЕЖЕДНЕВНЫЙ ОТЧЁТ №${no}</small><h1>Отчёт за ${dmy(r.date||r.report_date)}</h1><p>${esc(object?.name||"")}</p></div><div class="rv-report-id">ID ${esc(r.id)}</div></div><div class="rv-summary"><div class="rv-summary-weather weather-${weatherKind(weather)}"><span class="rv-summary-icon">${weatherSvg(weather)}</span><div><small>Погода</small><b>${esc(weather)} <strong>${esc(tempText(temperature))}</strong></b><em>${r.wind?`Ветер: ${esc(r.wind)}`:"Ветер не указан"}</em></div></div><div class="rv-summary-people"><span class="rv-summary-icon">${userSvg()}</span><div><small>Работники</small><b>${fmt(people)} чел.</b></div></div><div class="rv-summary-equipment"><span class="rv-summary-icon rv-crane-icon"></span><div><small>Техника</small><b>${fmt(equipment)} ед.</b></div></div><div class="rv-summary-photo"><span class="rv-summary-icon">${photoSvg()}</span><div><small>Фото</small><b>${photoCount}</b><em>Фотографий: ${photoCount}</em></div></div></div><section class="rv-section rv-works-section" ${!works.length&&activity?.kind!=="empty"?'style="display:none"':""}><div class="rv-section-title"><h2>Выполненные работы</h2><span>${works.length} работ</span></div>${totalHtml?`<div class="rv-totals">${totalHtml}</div>`:""}${workBlocks}</section><div class="rv-two"><section class="rv-section rv-people-section"><h2>Работники</h2><div class="rv-chip-list">${workerChips}</div></section><section class="rv-section rv-responsible-section"><h2>Ответственные лица</h2><div class="rv-chip-list">${responsibleChips}</div></section></div><section class="rv-section rv-equipment-section"><h2>Техника</h2><div class="rv-chip-list">${equipmentChips}</div></section>${r.note||r.extra?`<section class="rv-section rv-note-section"><h2>Дополнительная информация</h2><div class="rv-note">${esc(r.note||r.extra)}</div></section>`:""}<section class="rv-section rv-photo-section"><div class="rv-section-title"><h2>Фотографий: ${photoCount}</h2><span>до 12</span></div><div class="rv-photo-grid">${photoHtml}</div></section></article><div class="rv-lightbox" id="rvLightbox" hidden><button id="rvLightboxClose">×</button><img id="rvLightboxImg" alt="Фото отчёта"></div></div>`;
  document.getElementById("rvBack").onclick=()=>location.hash=`/objects/object/${oid}/reports`;
  document.getElementById("rvEdit")?.addEventListener("click",()=>location.hash=`/objects/object/${oid}/reports/${reportId}/edit`);
  document.getElementById("rvDelete")?.addEventListener("click",async()=>{if(!await irConfirm(`Удалить ежедневный отчёт №${no}?`))return;await api.remove(reportId);for(const p of photos)await irProject.reportPhotos?.remove?.(p).catch(()=>{});if(window.irSyncMountedFromReports)await window.irSyncMountedFromReports(oid);location.hash=`/objects/object/${oid}/reports`});
  const title=`IR Project — ежедневный отчёт №${no} — ${dmy(r.date||r.report_date)}`;
  document.getElementById("rvHtml").onclick=async()=>{const fileName=`Отчёт №${no} ${dmy(r.date||r.report_date).replaceAll(".","-")}.html`,card=document.getElementById("rvCard");try{if(typeof window.irLazy==="function")await window.irLazy("export");if(window.irDailyReportHtml?.save)return await window.irDailyReportHtml.save({card,object,no,date:dmy(r.date||r.report_date),fileName})}catch(e){console.warn("Daily report HTML in the program look failed",e)}const html=printableHtml(title,card.outerHTML);return irProject.reportExport?.html?.(html,fileName)};
  document.getElementById("rvPdf").onclick=()=>irProject.reportExport?.pdf?.(`Отчёт №${no} ${dmy(r.date||r.report_date).replaceAll(".","-")}.pdf`);
  document.getElementById("rvPrint").onclick=()=>irProject.reportExport?.print?.();
  const lb=document.getElementById("rvLightbox"),img=document.getElementById("rvLightboxImg");document.querySelectorAll("[data-photo-index]").forEach(b=>b.onclick=()=>{img.src=photoUrls[Number(b.dataset.photoIndex)]||"";lb.hidden=false});document.getElementById("rvLightboxClose").onclick=()=>lb.hidden=true;lb.onclick=e=>{if(e.target===lb)lb.hidden=true};document.addEventListener("keydown",e=>{if(e.key==="Escape")lb.hidden=true});
 }
 window.irReportsPage=async(oid,route={})=>route?.mode==="view"&&route.reportId?renderView(oid,String(route.reportId)):base(oid,route);
})();
;

;
/* #11: src/report-secondary-code.js */
"use strict";
(()=>{
 const base=window.irReportsPage;if(typeof base!=="function")return;
 async function addSecondaryCode(oid,reportId){
  const table=document.querySelector(".rv-work-table tbody");if(!table)return;
  const root=irProject.data.forObject(oid),[reports,workTypes]=await Promise.all([root.section("reports").list().catch(()=>[]),root.section("work-types").list().catch(()=>[])]);
  const record=reports.find(r=>String(r.id)===String(reportId));if(!record)return;
  const works=Array.isArray(record.data?.items)?record.data.items:Array.isArray(record.data?.works)?record.data.works:[];
  const wtMap=new Map(workTypes.map(r=>[String(r.id),r.data||{}]));
  [...table.querySelectorAll("tr")].forEach((tr,i)=>{
   const w=works[i];if(!w)return;
   const secondary=String(w.project_code_2||wtMap.get(String(w.work_type_id||""))?.project_code_2||"").trim();if(!secondary)return;
   const cell=tr.children[1];if(!cell||cell.querySelector(".rv-project-code-2"))return;
   const small=document.createElement("small");small.className="rv-project-code-2";small.textContent=`Доп. шифр: ${secondary}`;cell.appendChild(small);
  });
 }
 window.irReportsPage=async(oid,route={})=>{await base(oid,route);if(route?.mode==="view"&&route.reportId)await addSecondaryCode(oid,String(route.reportId))};
})();

;

/* #12: src/report-temperature.js */
"use strict";
(()=>{
 const base=window.irReportsPage;if(typeof base!=="function")return;
 const pendingKey=oid=>`ir-report-temperature-pending-${oid}`;
 const numText=v=>String(v??"").replace(",",".");
 const clearPending=oid=>sessionStorage.removeItem(pendingKey(oid));
 async function applyPending(oid,route){
  if(route?.mode!=="view"||!route.reportId)return;
  const raw=sessionStorage.getItem(pendingKey(oid));if(!raw)return;
  let p;try{p=JSON.parse(raw)}catch{clearPending(oid);return}
  const age=Date.now()-Number(p.at||0),validAge=age>=0&&age<60000,validTarget=p.mode==="new"||String(p.reportId||"")===String(route.reportId);
  if(!validAge||!validTarget){clearPending(oid);return}
  clearPending(oid);
  const api=irProject.data.forObject(oid).section("reports"),rec=await api.get(route.reportId).catch(()=>null);if(!rec)return;
  const data={...(rec.data||{}),temperature:p.value===""?"":Number(numText(p.value))};
  await api.update(route.reportId,{record_type:rec.record_type||"item",title:rec.title||"",data}).catch(()=>{});
 }
 async function enhanceForm(oid,route){
  if(!["new","edit"].includes(route?.mode))return;
  const form=document.getElementById("dailyReportForm"),grid=form?.querySelector(".report-grid-3");if(!form||!grid||form.querySelector('[name="temperature"]'))return;
  let initial="";if(route.mode==="edit"&&route.reportId){const rec=await irProject.data.forObject(oid).section("reports").get(route.reportId).catch(()=>null),d=rec?.data||{};initial=d.temperature??d.temp??""}
  const label=document.createElement("label");label.className="report-temperature-field";label.innerHTML=`Температура, °C<input type="number" step="0.1" name="temperature" value="${String(initial).replace(/"/g,"&quot;")}" placeholder="Например: 12">`;
  const wind=grid.querySelector('[name="wind"]')?.closest('label');grid.insertBefore(label,wind||null);grid.classList.add("report-grid-weather");
  const old=form.onsubmit;form.onsubmit=async e=>{sessionStorage.setItem(pendingKey(oid),JSON.stringify({value:String(form.querySelector('[name="temperature"]')?.value||""),mode:route.mode,reportId:route.reportId||"",at:Date.now()}));return old?.call(form,e)};
  document.getElementById("reportCancel")?.addEventListener("click",()=>clearPending(oid),{once:true});
 }
 window.irReportsPage=async(oid,route={})=>{
  if(!["new","edit","view"].includes(route?.mode))clearPending(oid);
  await applyPending(oid,route);
  const out=await base(oid,route);
  await enhanceForm(oid,route);
  return out;
 };
})();
;

/* #13: src/report-extra-sections.js */
"use strict";
(()=>{
 const q=(s,r=document)=>r.querySelector(s),qa=(s,r=document)=>[...r.querySelectorAll(s)],arr=v=>Array.isArray(v)?v:[],esc=v=>String(v??"").replace(/[&<>\"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
 const route=()=>{const h=location.hash;let m=h.match(/^#?\/objects\/object\/(\d+)\/reports\/new$/);if(m)return{oid:m[1],mode:"new",rid:""};m=h.match(/^#?\/objects\/object\/(\d+)\/reports\/(\d+)\/edit$/);if(m)return{oid:m[1],mode:"edit",rid:m[2]};m=h.match(/^#?\/objects\/object\/(\d+)\/reports\/(\d+)$/);if(m)return{oid:m[1],mode:"view",rid:m[2]};return null};
 const tabScope=()=>window.name?.startsWith("ir-tab-")?window.name+"-":"";
 const pendingKey=oid=>`ir-report-extra-pending-${tabScope()}${oid}`,api=oid=>irProject.data.forObject(oid).section("reports");
 const summaryText=x=>{if(typeof x==="string")return x;if(x?.text)return String(x.text);const parts=[];if(x?.name||x?.point)parts.push(String(x.name||x.point));if(x?.work||x?.stage)parts.push(String(x.work||x.stage));if(x?.percent!==""&&x?.percent!=null)parts.push(`${x.percent}% завершено`);else if(x?.progress!==""&&x?.progress!=null)parts.push(`${x.progress}% завершено`);return parts.join(" — ")};
 window.irReportActivityPreview=r=>{
   const summaries=arr(r?.daily_summary).map(summaryText).map(s=>String(s||"").trim()).filter(Boolean);
   if(summaries.length)return{kind:"summary",label:"Сводка за день",lines:summaries};
   const notes=[r?.note,r?.extra].map(s=>String(s||"").trim()).filter(Boolean);
   const additional=arr(r?.additional_works).map(x=>{
    const name=String(x?.name||x?.work||"").trim(),qty=String(x?.qty??x?.count??"").trim(),unit=String(x?.unit||"").trim();
    return[name,qty?[qty,unit].filter(Boolean).join(" "):""].filter(Boolean).join(" · ")
   }).filter(Boolean);
   if(notes.length||additional.length)return{kind:"additional",label:"Дополнительная информация / работы",lines:[...notes,...additional]};
   return{kind:"empty",label:"Работы",lines:["Работы не проводились"]}
  };
  const summaryRow=x=>`<div class="dynamic-row daily-summary-row"><label>Сводка<textarea name="summary_text" rows="2" placeholder="Например: Конвейер 1 — укрупнительная сборка завершена на 75%">${esc(summaryText(x))}</textarea></label><button type="button" class="row-remove" title="Удалить">×</button></div>`;
 const newExtraId=()=>["EW",Date.now().toString(36),Math.random().toString(36).slice(2,10)].join("-");
 const extraId=(entry,rid,index)=>String(entry?.id||entry?.work_id||((rid&&index>=0)?"EW-"+rid+"-"+(index+1):newExtraId()));
 const extraAct=x=>x?.signed_act?.path?x.signed_act:null;
 const extraRow=(x={},reportId="",index=-1)=>`<div class="dynamic-row additional-work-row" data-extra-id="${esc(extraId(x,reportId,index))}" data-extra-act="${esc(JSON.stringify(extraAct(x)))}"><label>Наименование<input name="additional_name" value="${esc(x?.name||"")}" placeholder="Наименование работы"></label><label>Количество<input name="additional_qty" inputmode="decimal" value="${esc(x?.qty??x?.count??"")}" placeholder="0"></label><label>Ед. измерения<input name="additional_unit" list="irAdditionalUnits" value="${esc(x?.unit||"")}" placeholder="тн, м2, м3, шт..."></label><label>Объём<input name="additional_volume" inputmode="decimal" value="${esc(x?.volume??"")}" placeholder="0"></label><button type="button" class="row-remove" title="Удалить">×</button></div>`;
 function copyData(oid){try{const x=JSON.parse(sessionStorage.getItem(`ir-report-copy-${tabScope()}${oid}`)||"null");return x?.data||x||{}}catch{return{}}}
 async function initial(r){if(r.mode==="edit"){const rec=await api(r.oid).get(r.rid).catch(()=>null);return rec?.data||{}}return r.mode==="new"?copyData(r.oid):{}}
 function renumber(form){qa('.report-form-section .rfs-head>span',form).forEach((n,i)=>n.textContent=String(i+1).padStart(2,'0'))}
 function collect(form){return{daily_summary:qa('.daily-summary-row',form).map(row=>({text:q('[name="summary_text"]',row)?.value.trim()||""})).filter(x=>x.text),additional_works:qa('.additional-work-row',form).map(row=>({id:row.dataset.extraId||newExtraId(),signed_act:(()=>{try{return JSON.parse(row.dataset.extraAct||"null")}catch{return null}})(),name:q('[name="additional_name"]',row)?.value.trim()||"",qty:q('[name="additional_qty"]',row)?.value.trim()||"",unit:q('[name="additional_unit"]',row)?.value.trim()||"",volume:q('[name="additional_volume"]',row)?.value.trim()||""})).filter(x=>x.name||x.qty||x.unit||x.volume)}}
 function wireRows(section,type){if(section.dataset.rowsWired==="1")return;section.dataset.rowsWired="1";section.addEventListener('click',e=>{const add=e.target.closest('[data-extra-add]');if(add&&section.contains(add)){e.preventDefault();e.stopPropagation();const list=q('.dynamic-list',section);if(list)list.insertAdjacentHTML('beforeend',type==='summary'?summaryRow({}):extraRow({id:newExtraId()}));return}const remove=e.target.closest('.row-remove');if(remove&&section.contains(remove)){e.preventDefault();e.stopPropagation();remove.closest('.dynamic-row')?.remove()}})}

 // Visibility only: collapse does not clear inputs or modify saved records.
 function setupCollapsibleSections(form,mode){
  if(form.dataset.reportFoldWired==="1")return;
  const names=new Set(["Дополнительные работы","Сводка за день","Работники по должностям","Ответственные лица","Техника","Дополнительная информация"]);
  const sections=qa(".report-form-section",form).filter(s=>names.has(q(".rfs-head h2",s)?.textContent?.trim()||""));
  if(sections.length!==6)return;
  form.dataset.reportFoldWired="1";
  for(const section of sections){
   const head=q(".rfs-head",section),caption=q("h2",head)?.textContent||"раздел";
   const content=[...section.children].filter(node=>node!==head);
   const button=document.createElement("button");
   button.type="button";button.className="report-fold-toggle";
   button.setAttribute("aria-label","Свернуть или развернуть: "+caption);
   button.innerHTML='<span class="report-fold-chevron" aria-hidden="true">⌄</span>';
   const collapse=closed=>{
    section.classList.toggle("report-section-collapsed",closed);
    section.dataset.collapsed=closed?"1":"0";
    content.forEach(node=>node.hidden=closed);
    button.setAttribute("aria-expanded",String(!closed));
    button.title=(closed?"Развернуть: ":"Свернуть: ")+caption;
   };
   head.appendChild(button);
   button.addEventListener("click",()=>collapse(section.dataset.collapsed!=="1"));
   head.addEventListener("click",event=>{
    if(event.target.closest("button,a,input,select,textarea"))return;
    collapse(section.dataset.collapsed!=="1");
   });
   head.querySelectorAll("[data-add],[data-extra-add]").forEach(add=>
    add.addEventListener("click",()=>collapse(false),true));
   collapse(mode==="new");
  }
 }

 function paintAct(section,act){const name=q('.report-act-name',section),open=q('.report-act-open',section),remove=q('.report-act-remove',section);section.dataset.actPath=act?.path||"";section.dataset.actName=act?.name||"";if(name)name.textContent=act?.name||"Документ не прикреплён";const select=q(".report-act-select",section);if(select)select.textContent=act?.path?"Заменить":"Загрузить документ";if(open)open.hidden=!act?.path;if(remove)remove.hidden=!act?.path}
 function wireAct(section,initialAct){section.dataset.originalActPath=initialAct?.path||"";paintAct(section,initialAct);q('.report-act-select',section).onclick=async()=>{const file=await irProject.reportDocuments?.selectAct?.();if(!file)return;const current=section.dataset.actPath;if(current&&current!==section.dataset.originalActPath)await irProject.reportDocuments.remove(current).catch(()=>{});paintAct(section,file)};q('.report-act-open',section).onclick=()=>irProject.reportDocuments?.open?.(section.dataset.actPath);q('.report-act-remove',section).onclick=()=>paintAct(section,null)}
 async function enhanceForm(reportData){const r=route(),form=q('#dailyReportForm');if(!r||!["new","edit"].includes(r.mode)||!form||form.dataset.extraSections==='1'||(form.dataset.extraInlineSave==='1'&&!reportData))return;const sections=qa('.report-form-section',form),info=sections.find(s=>/Дополнительная информация/i.test(q('h2',s)?.textContent||""));if(!info)return;form.dataset.extraSections='1';if(!q('#irAdditionalUnits'))document.body.insertAdjacentHTML('beforeend','<datalist id="irAdditionalUnits"><option value="тн"><option value="кг"><option value="м2"><option value="м3"><option value="м"><option value="шт"><option value="ед."></datalist>');const data=reportData&&typeof reportData==='object'?reportData:await initial(r);if(!form.isConnected||route()?.oid!==r.oid||route()?.mode!==r.mode)return;
  const extra=document.createElement('section');extra.className='report-form-section report-additional-works-section';extra.innerHTML=`<div class="rfs-head"><span></span><div><h2>Дополнительные работы</h2><p>Работы вне основной ведомости марок</p></div><button type="button" class="rfs-add" data-extra-add>＋ Добавить работу</button></div><div class="rfs-body dynamic-list">${(arr(data.additional_works).length?arr(data.additional_works):[{}]).map((w,i)=>extraRow(r.mode==='new'?{...w,id:newExtraId(),signed_act:null}:w,r.rid,i)).join('')}</div><div class="report-act-box"><div><strong>Подтверждающий документ к ежедневному отчёту</strong><span class="report-act-name">Документ не прикреплён</span></div><div class="report-act-actions"><button type="button" class="report-act-select">Загрузить документ</button><button type="button" class="report-act-open" hidden>Открыть</button><button type="button" class="report-act-remove" hidden>Удалить</button></div></div>`;
  const summary=document.createElement('section');summary.className='report-form-section report-daily-summary-section';summary.innerHTML=`<div class="rfs-head"><span></span><div><h2>Сводка за день</h2><p>Краткие текстовые пункты за рабочий день</p></div><button type="button" class="rfs-add" data-extra-add>＋ Добавить пункт</button></div><div class="rfs-body dynamic-list">${(arr(data.daily_summary).length?arr(data.daily_summary):[{}]).map(summaryRow).join('')}</div>`;
  info.parentNode.insertBefore(extra,info);info.parentNode.insertBefore(summary,info);wireRows(extra,'extra');wireRows(summary,'summary');wireAct(extra,r.mode==='new'?null:data.signed_act||null);renumber(form);setupCollapsibleSections(form,r.mode);
  if(form.dataset.extraInlineSave!=='1')form.addEventListener('submit',()=>{if(!form.checkValidity())return;const c=collect(form),act=extra.dataset.actPath?{path:extra.dataset.actPath,name:extra.dataset.actName}:null,old=extra.dataset.originalActPath||"";sessionStorage.setItem(pendingKey(r.oid),JSON.stringify({...c,signed_act:act,delete_act:old&&old!==(act?.path||"")?old:"",targetId:r.rid||"",date:q('[name="date"]',form)?.value||""}))},true)
 }
 async function applyPending(){const r=route();if(!r||r.mode!=="view")return;const raw=sessionStorage.getItem(pendingKey(r.oid));if(!raw)return;let p;try{p=JSON.parse(raw)}catch{return sessionStorage.removeItem(pendingKey(r.oid))}const rec=await api(r.oid).get(r.rid).catch(()=>null);if(!rec)return;const d=rec.data||{};if(p.targetId&&String(p.targetId)!==String(r.rid))return;if(!p.targetId&&p.date&&String(d.date||d.report_date||"")!==String(p.date))return;await api(r.oid).update(r.rid,{record_type:rec.record_type||"item",title:rec.title||"",data:{...d,daily_summary:arr(p.daily_summary),additional_works:arr(p.additional_works),signed_act:p.signed_act||null}});if(p.delete_act)await irProject.reportDocuments?.remove?.(p.delete_act).catch(()=>{});sessionStorage.removeItem(pendingKey(r.oid))}
 function summaryHtml(items){const texts=arr(items).map(summaryText).map(x=>x.trim()).filter(Boolean);if(!texts.length)return"";return `<section class="rv-section rv-daily-summary-section"><div class="rv-section-title"><h2>Сводка за день</h2><span>${texts.length} пункт.</span></div><div class="rv-summary-text-list">${texts.map((text,i)=>`<div class="rv-summary-text-item"><span>${i+1}</span><p>${esc(text)}</p></div>`).join('')}</div></section>`}
 function extraHtml(items,act,oid,reportId){if(!items.length&&!act?.path)return"";return`<section class="rv-section rv-additional-works-section"><div class="rv-section-title"><h2>Дополнительные работы</h2><span>${items.length} поз.</span></div>${items.length?`<div class="rv-table-wrap"><table class="rv-work-table"><thead><tr><th>Наименование</th><th>Кол-во</th><th>Ед. измерения</th><th>Объём</th><th>Карточка</th></tr></thead><tbody>${items.map((x,i)=>`<tr><td><b>${esc(x.name||"—")}</b></td><td>${esc(x.qty||"—")}</td><td>${esc(x.unit||"—")}</td><td><b>${esc(x.volume||"—")}${x.unit?` ${esc(x.unit)}`:""}</b></td><td><a class="rv-extra-open" href="#/objects/object/${encodeURIComponent(oid)}/extra-works/${encodeURIComponent(extraId(x,reportId,i))}">Открыть →</a></td></tr>`).join('')}</tbody></table></div>`:""}${act?.path?`<div class="rv-act"><div><small>Приложение к отчёту</small><b>${esc(act.name||"Акт")}</b></div><button type="button" data-report-act-open="${esc(act.path)}">Открыть приложение</button></div>`:""}</section>`}
 async function enhanceView(){const r=route(),card=q('#rvCard');if(!r||r.mode!=="view"||!card||card.dataset.extraSections==='1')return;await applyPending();const rec=await api(r.oid).get(r.rid).catch(()=>null),d=rec?.data||{};card.dataset.extraSections='1';const works=q('.rv-works-section',card),note=q('.rv-note-section',card),photo=q('.rv-photo-section',card);const eh=extraHtml(arr(d.additional_works),d.signed_act,r.oid,r.rid),sh=summaryHtml(arr(d.daily_summary));if(eh&&works)works.insertAdjacentHTML('afterend',eh);if(sh)(note||photo)?.insertAdjacentHTML('beforebegin',sh);qa('[data-report-act-open]',card).forEach(b=>b.onclick=()=>irProject.reportDocuments?.open?.(b.dataset.reportActOpen))}
 function capture(form){
  const section=q('.report-additional-works-section',form);
  const rows=collect(form);
  const act=section?.dataset.actPath?{path:section.dataset.actPath,name:section.dataset.actName}:null;
  const old=section?.dataset.originalActPath||'';
  return{...rows,signed_act:act,delete_act:old&&old!==(act?.path||'')?old:''}
 }
 // Called directly from daily report rendering and saving; observer is only a fallback.
 window.irReportExtraSections={enhanceForm,capture,enhanceView};
 let busy=false;async function run(){if(busy)return;busy=true;try{await enhanceForm();await enhanceView()}finally{busy=false}}
 let timer=0;new MutationObserver(()=>{if(!route())return;clearTimeout(timer);timer=setTimeout(run,75)}).observe(q('#app')||document.body,{subtree:true,childList:true});window.addEventListener('hashchange',()=>{clearTimeout(timer);if(route())timer=setTimeout(run,40)});run();
})();
;

/* #14: src/reports-list-layout.js */
"use strict";
(()=>{
 let running=false,lastKey="",CODE2=new Map();
 const arr=v=>Array.isArray(v)?v:[];
 const num=v=>Number(String(v??0).replace(",","."))||0;
 const fmt=v=>{const n=num(v);return Number.isInteger(n)?String(n):String(Number(n.toFixed(4))).replace(".",",")};
 const esc=v=>String(v??"").replace(/[&<>\"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
 const norm=v=>String(v??"").trim().toLowerCase().replace(/\s+/g," ");
 const serviceDone=w=>w?.completed===true||w?.service_completed===true||["done","выполнено"].includes(norm(w?.status));
 const date=v=>{if(!v)return"—";const p=String(v).slice(0,10).split("-");return p.length===3?`${p[2]}.${p[1]}.${p[0]}`:v};
 const windText=v=>{const s=String(v??"").trim();if(!s)return"";return /(?:м\s*\/\s*с|m\s*\/\s*s)$/i.test(s)?s:`${s} м/с`};
 const peopleTotal=r=>{const workers=arr(r.workers).length?arr(r.workers):arr(r.people),responsible=arr(r.responsible).length?arr(r.responsible):arr(r.responsibles),workersCount=workers.reduce((s,x)=>s+num(x.count??x.qty),0),responsibleCount=responsible.reduce((s,x)=>{const explicit=num(x.count??x.qty);return s+(explicit>0?explicit:(String(x.name||x.role||"").trim()?1:0))},0);return workersCount+responsibleCount};
 const oid=()=>location.hash.match(/^#?\/objects\/object\/(\d+)\/reports/)?.[1]||"";
 const icon=name=>{
  if(name==="equipment")return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 17v-3h12v3M14 17v-6h4l3 3.5V17M2 17h19M12 14 5 4.5M5 4.5V10M4 10.5h2"/><circle cx="6" cy="18.5" r="1.6"/><circle cx="17.5" cy="18.5" r="1.6"/></svg>';
  const icons={calendar:'<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M8 3v4M16 3v4M4 10h16M8 14l2 2 5-5"/>',user:'<circle cx="12" cy="7" r="3"/><path d="M6 21v-2a6 6 0 0 1 12 0v2"/>',image:'<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="10" r="2"/><path d="m5 17 4-4 3 3 2-2 5 3"/>',copy:'<rect x="8" y="8" width="11" height="11" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>',edit:'<path d="M4 20h4l11-11-4-4L4 16v4Z"/><path d="m13.5 6.5 4 4"/>',trash:'<path d="M4 7h16M9 7V4h6v3M7 7l1 13h8l1-13M10 11v5M14 11v5"/>',sun:'<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41"/>',cloud:'<path d="M6 18h11a4 4 0 0 0 .4-7.98A6 6 0 0 0 6.2 9.1 4.5 4.5 0 0 0 6 18z"/>',rain:'<path d="M6 15h11a4 4 0 0 0 .4-7.98A6 6 0 0 0 6.2 6.1 4.5 4.5 0 0 0 6 15zM8 18l-1 3M13 18l-1 3M18 18l-1 3"/>',snow:'<path d="M6 14h11a4 4 0 0 0 .4-7.98A6 6 0 0 0 6.2 5.1 4.5 4.5 0 0 0 6 14zM8 18h.01M13 19h.01M18 18h.01"/>',storm:'<path d="M6 14h11a4 4 0 0 0 .4-7.98A6 6 0 0 0 6.2 5.1 4.5 4.5 0 0 0 6 14zM13 15l-3 5h3l-1 3 4-6h-3z"/>',fog:'<path d="M4 8h16M2 12h20M5 16h14"/>'};
  return `<svg viewBox="0 0 24 24" aria-hidden="true">${icons[name]||icons.cloud}</svg>`;
 };
 const weatherType=w=>({"Ясно":"sun","Облачно":"cloud","Дождь":"rain","Снег":"snow","Гроза":"storm","Туман":"fog"})[w]||"cloud";
 const reportData=r=>({id:String(r.id),...(r.data||{})});
 const groups=d=>{const types=new Map();for(const w of arr(d.items||d.works)){const type=w.work_type||"Работа",service=w.accounting_type==="service"||w.is_service===true||norm(w.unit)==="услуга",plain=!service&&!String(w.mark_id||w.mark||"").trim();if(!types.has(type))types.set(type,new Map());const byCode=types.get(type);if(service){const key="__service__";if(!byCode.has(key))byCode.set(key,{service:true,completed:false});byCode.get(key).completed=byCode.get(key).completed||serviceDone(w);continue}if(plain){const unit=w.unit||"",key="__plain__|"+unit,value=num(w.volume)||num(w.qty)*num(w.unit_volume)||num(w.qty);if(!byCode.has(key))byCode.set(key,{plain:true,service:false,unit,volume:0});byCode.get(key).volume+=value;continue}const c2=String(w.project_code_2||CODE2.get(String(w.work_type_id||""))||"").trim(),code=(w.project_code?w.project_code+(c2?" / "+c2:""):"")||"Без шифра",unit=w.unit||"",key=code+"|"+unit;if(!byCode.has(key))byCode.set(key,{project_code:code,unit,volume:0,service:false,plain:false});byCode.get(key).volume+=num(w.volume)||num(w.qty)*num(w.unit_volume)}return [...types.entries()].map(([work_type,codes])=>({work_type,codes:[...codes.values()]}))};
 async function enhance(){if(running)return;const id=oid(),list=document.querySelector(".reports-list");if(!id||!list||!document.querySelector(".reports-page"))return;const key=id+":"+[...list.querySelectorAll(".report-row")].map(x=>x.dataset.reportId).join(",");if(key===lastKey&&[...list.querySelectorAll(".report-row")].every(x=>x.dataset.referenceLayout==="1"))return;running=true;try{const api=irProject.data.forObject(id).section("reports"),raw=await api.list().catch(()=>[]),wts=await irProject.data.forObject(id).section("work-types").list().catch(()=>[]),_c2=(CODE2=new Map(wts.map(r=>[String(r.id),String(r.data?.project_code_2||"").trim()]))),map=new Map(raw.map(r=>[String(r.id),reportData(r)])),reportNo=new Map([...raw].sort((a,b)=>(Number(a.id)||0)-(Number(b.id)||0)).map((r,i)=>[String(r.id),i+1]));for(const row of list.querySelectorAll(".report-row[data-report-id]")){const r=map.get(String(row.dataset.reportId));if(!r)continue;const people=peopleTotal(r),equipment=arr(r.equipment).reduce((s,x)=>s+num(x.count),0),photos=arr(r.photos||r.reportPhotos).length,w=typeof r.weather==="string"?r.weather:(r.weather?.text||r.weather_text||"Не указана"),wind=windText(r.wind),workGroups=groups(r),defaultWorkHtml=workGroups.length?workGroups.map(g=>{const details=g.codes.map(c=>c.service?`<span>Услуга — ${c.completed?"✓ Выполнено":"Не выполнено"}</span>`:c.plain?(c.volume>0?`<span>${fmt(c.volume)} ${esc(c.unit)}</span>`:""):`<span>${esc(c.project_code)} — ${fmt(c.volume)} ${esc(c.unit)}</span>`).join(""),plainOnly=!details;return `<div class="reference-work-group ${plainOnly?"reference-work-group-plain":""}"><strong>${esc(g.work_type)}</strong>${details?`<div class="reference-work-codes">${details}</div>`:""}</div>`}).join('<div class="reference-work-separator" aria-hidden="true"></div>'):`<div class="reference-work-group"><strong>Работы не проводились</strong></div>`,activity=window.irReportActivityPreview?.(r),hasMeasured=workGroups.some(g=>g.codes.some(c=>!c.service&&Number(c.volume)>0)),workHtml=!hasMeasured&&activity?.kind!=="empty"?'<div class="reference-work-summary"><strong>'+esc(activity.label)+'</strong>'+activity.lines.slice(0,3).map(t=>'<span>'+esc(t)+'</span>').join("")+(activity.lines.length>3?'<small>+ ещё '+(activity.lines.length-3)+'</small>':"")+'</div>':defaultWorkHtml,wt=weatherType(w),no=reportNo.get(String(r.id))||1;row.classList.add("ir-reference-row");row.dataset.referenceLayout="1";row.innerHTML=`<div class="report-cell report-cell-date"><span class="report-list-icon">${icon("calendar")}</span><div><b>${date(r.date||r.report_date)}</b><small>Отчёт №${no}</small></div></div><div class="report-cell report-cell-people"><span class="report-list-icon">${icon("user")}</span><div><b>${fmt(people)}</b><small>чел.</small></div></div><div class="report-cell report-cell-equipment"><span class="report-list-icon">${icon("equipment")}</span><div><b>${fmt(equipment)}</b><small>ед. техники</small></div></div><div class="report-cell report-cell-photo"><span class="report-list-icon">${icon("image")}</span><div><b>${fmt(photos)}</b><small>фото</small></div></div><div class="report-cell report-cell-weather weather-${wt}"><span class="report-list-icon">${icon(wt)}</span><div><b>${esc(w)}</b>${wind?`<small>≈ ${esc(wind)}</small>`:"<small>—</small>"}</div></div><div class="report-cell report-cell-work">${workHtml}</div><div class="report-cell report-cell-actions">${window.irAccess&&window.irAccess.canEdit("reports")?`<div class="report-actions"><button type="button" data-ref-copy="${r.id}" title="Копировать">${icon("copy")}</button><button type="button" data-ref-edit="${r.id}" title="Редактировать">${icon("edit")}</button><button type="button" data-ref-delete="${r.id}" class="report-delete" title="Удалить">${icon("trash")}</button></div>`:""}</div>`;row.querySelector('[data-ref-edit]')?.addEventListener("click",e=>{e.stopPropagation();location.hash=`/objects/object/${id}/reports/${r.id}/edit`});row.querySelector('[data-ref-copy]')?.addEventListener("click",e=>{e.stopPropagation();sessionStorage.setItem(`ir-report-copy-${window.name?.startsWith("ir-tab-")?window.name+"-":""}${id}`,JSON.stringify(r));location.hash=`/objects/object/${id}/reports/new`});row.querySelector('[data-ref-delete]')?.addEventListener("click",async e=>{e.stopPropagation();if(!await irConfirm(`Удалить ежедневный отчёт №${no}?`))return;await api.remove(r.id);if(window.irSyncMountedFromReports)await window.irSyncMountedFromReports(id);await window.irReportsPage(id)})}lastKey=key}catch(e){console.error("reports reference layout",e)}finally{running=false}}
 const mo=new MutationObserver(()=>setTimeout(enhance,0));mo.observe(document.documentElement,{subtree:true,childList:true});window.addEventListener("hashchange",()=>{lastKey="";setTimeout(enhance,0)});setTimeout(enhance,0);
})();
;

/* #15: src/reports-no-flicker.js */
"use strict";
(()=>{
 const app=document.getElementById("app");if(!app)return;
 function sync(){
  document.querySelectorAll(".reports-page .reports-list").forEach(list=>{
   const rows=[...list.querySelectorAll(":scope > .report-row")];
   const ready=!rows.length||rows.every(r=>r.dataset.referenceLayout==="1"||r.classList.contains("ir-reference-row"));
   list.classList.toggle("reports-final-ready",ready);
  });
 }
 const mo=new MutationObserver(sync);
 mo.observe(app,{subtree:true,childList:true,attributes:true,attributeFilter:["class","data-reference-layout"]});
 window.addEventListener("hashchange",()=>requestAnimationFrame(sync));
 sync();
})();

;

/* #16: src/reports-pagination.js */
"use strict";
(()=>{
 const PAGE_SIZE=15;
 const pages=new Map();
 let timer=0;
 const objectKey=()=>location.hash.match(/^#?\/objects\/object\/(\d+)\/reports/)?.[1]||"reports";
 const schedule=(delay=20)=>{clearTimeout(timer);timer=setTimeout(apply,delay)};
 function controls(list,total,page,totalPages){
  let bar=list.parentElement.querySelector(':scope > .reports-pagination');
  if(totalPages<=1){bar?.remove();return}
  if(!bar){bar=document.createElement('div');bar.className='reports-pagination';list.insertAdjacentElement('afterend',bar)}
  const start=(page-1)*PAGE_SIZE+1,end=Math.min(page*PAGE_SIZE,total),sig=`${total}:${page}:${totalPages}`;
  if(bar.dataset.sig===sig)return;
  bar.dataset.sig=sig;
  const nums=[];for(let p=1;p<=totalPages;p++){if(totalPages<=7||p===1||p===totalPages||Math.abs(p-page)<=1)nums.push(p);else if(nums[nums.length-1]!==0)nums.push(0)}
  bar.innerHTML=`<div class="reports-pagination-info">Показано ${start}–${end} из ${total}</div><div class="reports-pagination-buttons"><button type="button" data-page="prev" ${page===1?'disabled':''} aria-label="Предыдущая страница">←</button>${nums.map(p=>p===0?'<span class="reports-pagination-dots">…</span>':`<button type="button" data-page="${p}" class="${p===page?'active':''}">${p}</button>`).join('')}<button type="button" data-page="next" ${page===totalPages?'disabled':''} aria-label="Следующая страница">→</button></div>`;
  bar.querySelectorAll('button[data-page]').forEach(btn=>btn.onclick=()=>{const key=objectKey(),cur=pages.get(key)||1,v=btn.dataset.page;const next=v==='prev'?cur-1:v==='next'?cur+1:Number(v);pages.set(key,Math.max(1,Math.min(totalPages,next)));apply(true)});
 }
 function apply(fromClick=false){
  const list=document.querySelector('.reports-page .reports-list');if(!list)return;
  const rows=[...list.querySelectorAll(':scope > .report-row')],total=rows.length,key=objectKey();
  if(!total){list.parentElement.querySelector(':scope > .reports-pagination')?.remove();return}
  const totalPages=Math.ceil(total/PAGE_SIZE);let page=pages.get(key)||1;if(page>totalPages)page=totalPages;if(page<1)page=1;pages.set(key,page);
  rows.forEach((row,i)=>{const visible=totalPages<=1||Math.floor(i/PAGE_SIZE)+1===page;if(visible)row.style.removeProperty('display');else row.style.setProperty('display','none','important')});
  controls(list,total,page,totalPages);
  if(fromClick){document.querySelector('.reports-toolbar')?.scrollIntoView({block:'nearest'})}
 }
 document.addEventListener('input',e=>{if(e.target?.id==='reportsSearch'){pages.set(objectKey(),1);schedule(30)}},true);
 window.addEventListener('hashchange',()=>schedule(30));
 new MutationObserver(()=>schedule()).observe(document.getElementById('app')||document.body,{subtree:true,childList:true});
 schedule(50);
})();
;

/* #17: src/report-form-tools.js */
"use strict";
(()=>{
 const q=(s,r=document)=>r.querySelector(s),qa=(s,r=document)=>[...r.querySelectorAll(s)];
 const sleep=ms=>new Promise(r=>setTimeout(r,ms));
 function closeMarks(except){qa(".mark-results").forEach(x=>{if(x!==except)x.hidden=true})}
 function syncMarkGate(row){const wt=q('[name="work_type_id"]',row),code=q('[name="project_code"]',row),search=q('[name="mark_search"]',row),box=q('.mark-results',row);if(!wt||!code||!search)return;const ready=Boolean(wt.value&&String(code.value||"").trim());search.disabled=!ready;search.placeholder=ready?"Поиск по марке или наименованию…":"Сначала выберите вид работы и шифр проекта";if(!ready){if(box)box.hidden=true;search.value="";const mid=q('[name="mark_id"]',row);if(mid)mid.value=""}}
 function workOptionLabels(row){const wt=q('[name="work_type_id"]',row);if(!wt)return;qa('option',wt).forEach(opt=>{if(!opt.value)return;const parts=String(opt.textContent||"").split(' · ');if(parts.length<3)return;const unit=parts.pop(),code=parts.pop(),name=parts.join(' · ').trim();opt.textContent=code?`${name} · ${code}`:name})}
 function volumeLabel(unit){const u=String(unit||"").trim(),kind=window.irMeasure?.meta?.(u)?.kind||"other",base=kind==="mass"?"Вес":kind==="area"?"Общая площадь":kind==="volume"?"Общий объём":kind==="length"?"Общая длина":kind==="count"?"Количество":"Объём";return u?`${base}, ${u}`:base}
 function syncVolumeLabel(row){const label=q('.rw-volume',row),unit=q('[name="unit"]',row)?.value||"";if(!label)return;const text=[...label.childNodes].find(n=>n.nodeType===3);if(text)text.nodeValue=volumeLabel(unit)}
 function lockCompletedMarks(row){const box=q('.mark-results',row);if(!box)return;qa('button[data-mid]',box).forEach(btn=>{const info=q('i',btn)?.textContent||"",m=info.match(/Ост\.\s*([-+]?\d+(?:[.,]\d+)?)/i);if(!m)return;const left=Number(m[1].replace(',','.'));if(Number.isFinite(left)&&left<=0){btn.disabled=true;btn.dataset.irComplete="1";btn.classList.remove('mark-result-left','mark-result-partial');btn.classList.add('mark-result-done');btn.title='Марка смонтирована на 100% и больше недоступна для выбора'}})}
 function polishRow(row){workOptionLabels(row);syncVolumeLabel(row);lockCompletedMarks(row)}
 async function copyWorkRow(src){const add=q('[data-add="works"]');if(!add)return;const wt=q('[name="work_type_id"]',src)?.value||"",mid=q('[name="mark_id"]',src)?.value||"",qty=q('[name="qty"]',src)?.value||"",serviceCompleted=q('[name="service_completed"]',src)?.value||"1";add.click();await sleep(0);const rows=qa('.work-row'),dst=rows[rows.length-1];if(!dst||dst===src)return;const dwt=q('[name="work_type_id"]',dst);if(dwt){dwt.value=wt;dwt.dispatchEvent(new Event("change",{bubbles:true}))}await sleep(0);syncMarkGate(dst);polishRow(dst);if(mid){const search=q('[name="mark_search"]',dst),box=q('.mark-results',dst);if(search&&!search.disabled){search.focus();await sleep(0);lockCompletedMarks(dst);const btn=box?.querySelector(`[data-mid="${CSS.escape(mid)}"]`);if(btn&&!btn.disabled)btn.click()}}const dqty=q('[name="qty"]',dst);if(dqty){dqty.value=qty;dqty.dispatchEvent(new Event("input",{bubbles:true}))}const dservice=q('[name="service_completed"]',dst);if(dservice)dservice.value=serviceCompleted}
 function normalizeWind(form){const input=q('[name="wind"]',form);if(!input||input.dataset.windReady)return;input.dataset.windReady="1";input.value=String(input.value||"").replace(/\s*(?:м\s*\/\s*с|m\s*\/\s*s)\s*$/i,"").trim();input.placeholder="Например: 5";input.inputMode="decimal";const label=input.closest('label'),text=label&&[...label.childNodes].find(n=>n.nodeType===3);if(text)text.nodeValue="Ветер, м/с"}
 function enhance(form){normalizeWind(form);const worksSection=qa('.report-form-section',form).find(s=>q('h2',s)?.textContent.trim()==='Выполненные работы'),hint=worksSection&&q('.rfs-head p',worksSection);if(hint)hint.textContent='Монтаж и изготовление — по маркам; другие работы — по объёму; услуги — выполнено / не выполнено';qa('.work-row',form).forEach(row=>{polishRow(row);if(row.dataset.irTools)return;row.dataset.irTools="1";syncMarkGate(row);const wt=q('[name="work_type_id"]',row),search=q('[name="mark_search"]',row),box=q('.mark-results',row);wt?.addEventListener("change",()=>setTimeout(()=>{syncMarkGate(row);polishRow(row)},0));if(search&&box){search.addEventListener("pointerdown",()=>{search.dataset.wasOpen=box.hidden?"0":"1"});search.addEventListener("click",e=>{if(search.disabled)return;if(search.dataset.wasOpen==="1"){box.hidden=true;e.stopPropagation()}})}const remove=q('.row-remove',row);if(remove&&!q('.work-copy',row)){const b=document.createElement('button');b.type='button';b.className='work-copy';b.title='Копировать выполненную работу';b.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="8" y="8" width="11" height="11" rx="2"></rect><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"></path></svg>';b.onclick=()=>copyWorkRow(row);remove.insertAdjacentElement('beforebegin',b)}})}
 function run(){const form=q('#dailyReportForm');if(form)enhance(form)}
 document.addEventListener('pointerdown',e=>{if(!e.target.closest('.mark-picker'))closeMarks()},true);document.addEventListener('click',e=>{if(e.target.closest('.mark-result-done[disabled],[data-ir-complete="1"]')){e.preventDefault();e.stopImmediatePropagation()}},true);document.addEventListener('keydown',e=>{if(e.key==='Escape')closeMarks()});
 let t=0;new MutationObserver(()=>{clearTimeout(t);t=setTimeout(run,0)}).observe(document.getElementById('app')||document.body,{subtree:true,childList:true});window.addEventListener('hashchange',()=>setTimeout(run,0));run();
})();
;

/* #18: src/report-photo-manager.js */
"use strict";
(()=>{
 const q=(s,r=document)=>r.querySelector(s),qa=(s,r=document)=>[...r.querySelectorAll(s)];
 const oid=()=>location.hash.match(/^#?\/objects\/object\/(\d+)\/reports/)?.[1]||"";
 const pendingDeleteKey=id=>`ir-report-photo-delete-${id}`;
 const added=new Set(),deleted=new Set();
 const trashIcon='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3M7 7l1 13h8l1-13M10 11v5M14 11v5"/></svg>';
 async function paint(slot,path,index){slot.dataset.photoPath=path||"";slot.innerHTML="";if(!path){slot.classList.remove("has-photo");slot.innerHTML=`<b>＋</b><span>Фото ${index+1}</span>`;return}const src=await irProject.images.read(path).catch(()=>"");if(!src){slot.classList.remove("has-photo");slot.innerHTML=`<b>＋</b><span>Фото ${index+1}</span>`;slot.dataset.photoPath="";return}slot.classList.add("has-photo");slot.innerHTML=`<img src="${src}" alt="Фото ${index+1}"><span>Фото ${index+1}</span><button type="button" class="report-photo-remove" title="Удалить фото" aria-label="Удалить фото">${trashIcon}</button>`;slot.querySelector(".report-photo-remove").onclick=async e=>{e.stopPropagation();const old=slot.dataset.photoPath||"";if(!old)return;if(added.has(old)){added.delete(old);await irProject.reportPhotos?.remove?.(old).catch(()=>{})}else deleted.add(old);await paint(slot,"",index)}}
 async function choose(slot,index){if(slot.dataset.photoPath)return;const path=await (irProject.reportPhotos?.selectImage?.()||irProject.objects.selectImage());if(!path)return;added.add(path);await paint(slot,path,index)}
 async function wireSlots(){const form=q("#dailyReportForm"),grid=q(".report-photo-grid",form||document);if(!form||!grid)return;const slots=qa(".report-photo-slot",grid);if(!slots.length)return;for(let i=0;i<slots.length;i++){const slot=slots[i],path=slot.dataset.photoPath||"";if(path&&!slot.querySelector(".report-photo-remove"))await paint(slot,path,i);slot.onclick=e=>{if(e.target.closest(".report-photo-remove"))return;choose(slot,i)}}if(form.dataset.photoManagerSubmit!=="1"){form.dataset.photoManagerSubmit="1";form.addEventListener("submit",()=>{const id=oid();if(id&&deleted.size)sessionStorage.setItem(pendingDeleteKey(id),JSON.stringify([...deleted]))},true)}}
 async function commitDeletes(){const m=location.hash.match(/^#?\/objects\/object\/(\d+)\/reports\/(\d+)$/);if(!m)return;const key=pendingDeleteKey(m[1]),raw=sessionStorage.getItem(key);if(!raw)return;sessionStorage.removeItem(key);let files=[];try{files=JSON.parse(raw)||[]}catch{}for(const file of files)await irProject.reportPhotos?.remove?.(file).catch(()=>{});deleted.clear();added.clear()}
 let timer=0;function schedule(){clearTimeout(timer);timer=setTimeout(()=>{wireSlots();commitDeletes()},220);setTimeout(wireSlots,700);setTimeout(wireSlots,1200)}
 if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",schedule);else schedule();new MutationObserver(schedule).observe(document.getElementById("app")||document.body,{subtree:true,childList:true});window.addEventListener("hashchange",schedule);
})();
;

/* #19: src/report-mounted-sync.js */
"use strict";
(()=>{
 const num=v=>{const n=Number(String(v??0).replace(/\s/g,"").replace(",","."));return Number.isFinite(n)?n:0};
 async function syncMounted(oid){
  oid=String(oid||"");if(!oid)throw Error("Не указан объект для сверки ведомости.");
  const root=irProject.data.forObject(oid),reportsApi=root.section("reports"),marksApi=root.section("marks");
  // Ошибка чтения не должна превращаться в пустой список: иначе можно обнулить монтаж.
  const [reports,marks]=await Promise.all([reportsApi.list(),marksApi.list()]);
  if(!Array.isArray(reports)||!Array.isArray(marks))throw Error("Не удалось получить отчёты или ведомость марок.");
  const mounted=Object.create(null),ids=new Set(marks.map(m=>String(m.id)));
  let workLines=0,linkedLines=0,withoutMarkId=0;
  for(const report of reports){
   const d=report.data||report,works=Array.isArray(d.items)?d.items:Array.isArray(d.works)?d.works:[];
   for(const w of works){
    workLines++;
    if(w?.accounting_type==="service"||w?.is_service===true)continue;
    const id=String(w?.mark_id??w?.markId??"").trim();
    if(!id){if(w?.mark||w?.mark_name||w?.markName)withoutMarkId++;continue}
    const qty=Math.max(0,num(w.qty??w.count??w.quantity));
    mounted[id]=(mounted[id]||0)+qty;linkedLines++
   }
  }
  const updates=[];
  for(const m of marks){
   const d=m.data||{},total=Math.max(0,num(d.qty??d.count)),next=Math.max(0,Math.min(total,mounted[String(m.id)]||0)),current=num(d.mounted??d.done);
   if(Math.abs(next-current)<1e-9)continue;
   updates.push({m,data:d,next,before:current})
  }
  const changedMarks=[];
  for(const item of updates){
   const {m,data,next,before}=item;
   await marksApi.update(m.id,{record_type:m.record_type||"item",title:m.title||data.mark||"",data:{...data,mounted:next}});
   changedMarks.push({id:String(m.id),mark:String(data.mark||m.title||m.id),before,after:next})
  }
  const unrecognizedIds=Object.keys(mounted).filter(id=>!ids.has(id));
  return{reportsChecked:reports.length,workLines,linkedLines,withoutMarkId,unrecognizedIds,marksChecked:marks.length,updated:changedMarks.length,changedMarks}
 }
 window.irSyncMountedFromReports=syncMounted;
 const original=window.irMarksPage;
 if(typeof original==="function")window.irMarksPage=async oid=>{await syncMounted(oid);return original(oid)};
})();

;

/* #20: src/measurement-ui.js */
"use strict";
(()=>{
 const q=(s,r=document)=>r.querySelector(s),qa=(s,r=document)=>[...r.querySelectorAll(s)],meta=u=>window.irMeasure?.meta?.(u)||{totalLabel:"Общий объём",itemLabel:"Объём 1 ед."};
 function unitFromActiveMarks(){const card=q('.marks-work-card.on');if(!card)return"";if(card.dataset.work==="all"){const units=qa('.marks-work-card:not([data-work="all"]) .mwc-meta').map(x=>(x.textContent.split('·').pop()||'').trim()).filter(Boolean);const uniq=[...new Set(units)];return uniq.length===1?uniq[0]:""}return(card.querySelector('.mwc-meta')?.textContent.split('·').pop()||'').trim()}
 function directText(label){return[...label.childNodes].filter(n=>n.nodeType===3).map(n=>n.textContent).join('').trim()}
 function textBeforeInput(label,text){if(!label||directText(label)===text)return false;for(const n of [...label.childNodes])if(n.nodeType===3)n.remove();label.insertBefore(document.createTextNode(text),label.firstChild);return true}
 function setText(el,text){if(el&&el.textContent!==text)el.textContent=text}
 function apply(){
  const marks=q('.marks-page');if(marks){const unit=unitFromActiveMarks(),m=meta(unit),heads=qa('.marks-head>span',marks);setText(heads[3],unit?m.itemLabel:'Объём / вес 1 ед.');setText(heads[4],unit?m.totalLabel:'Общий объём / вес');const ed=q('#markEditForm',marks),active=q('.marks-work-card.on',marks);if(ed&&active&&unit)textBeforeInput(ed.querySelector('label:nth-of-type(4)'),m.itemLabel)}
  qa('.work-row').forEach(row=>{const unit=q('[name="unit"]',row)?.value||'',label=q('.rw-volume',row);if(label&&unit)textBeforeInput(label,meta(unit).totalLabel.replace('Общий ','')||'Объём')});
 }
 let t=0;const schedule=()=>{clearTimeout(t);t=setTimeout(apply,30)};new MutationObserver(schedule).observe(document.documentElement,{subtree:true,childList:true,attributes:true,attributeFilter:['class']});document.addEventListener('change',schedule,true);window.addEventListener('hashchange',schedule);schedule();
})();

;

;
/* #21: src/wind-units.js */
"use strict";
(()=>{
 const unit=v=>{const s=String(v??"").trim();if(!s)return"";return /(?:м\s*\/\s*с|m\s*\/\s*s)$/i.test(s)?s:`${s} м/с`};
 function apply(){const el=document.querySelector('.rv-summary-weather em');if(!el||el.dataset.windUnitReady==='1')return;const t=el.textContent.trim();if(/^Ветер:\s*/i.test(t)&&!/не указан/i.test(t)){el.textContent=`Ветер: ${unit(t.replace(/^Ветер:\s*/i,""))}`;el.dataset.windUnitReady='1'}}
 let timer=0;const schedule=()=>{clearTimeout(timer);timer=setTimeout(apply,20)};new MutationObserver(schedule).observe(document.getElementById('app')||document.body,{subtree:true,childList:true});window.addEventListener('hashchange',schedule);schedule();
})();
;

/* #22: src/reports-view-weather-fix.js */
"use strict";
(()=>{
 const base=window.irReportsPage;if(typeof base!=="function")return;
 const arr=v=>Array.isArray(v)?v:[];
 const norm=v=>String(v??"").trim().toLowerCase().replace(/\s+/g," ");
 const num=v=>{const n=Number(String(v??"").trim().replace(/\s/g,"").replace(",","."));return Number.isFinite(n)?n:null};
 const fmt=v=>{const n=num(v);if(n===null)return"";return String(Number(n.toFixed(1))).replace(".",",")};
 const tempText=v=>{const n=num(v);return n===null?"":`${n>0?"+":""}${fmt(n)}°C`};
 const dataOf=r=>({id:String(r.id),...(r.data||{})});
 async function refs(oid){const root=irProject.data.forObject(oid),[reports,workTypes]=await Promise.all([root.section("reports").list().catch(()=>[]),root.section("work-types").list().catch(()=>[])]);return{reports:reports.map(dataOf),workTypes:workTypes.map(r=>({id:String(r.id),...(r.data||{}),title:r.title||""}))}}
 function findWorkType(work,types){const id=String(work?.work_type_id||"");if(id){const byId=types.find(x=>x.id===id);if(byId)return byId}const code=norm(work?.project_code||work?.code),name=norm(work?.work_type||work?.type);return types.find(x=>norm(x.project_code)===code&&(!name||norm(x.work_type||x.title)===name))||types.find(x=>name&&norm(x.work_type||x.title)===name)||types.find(x=>code&&norm(x.project_code)===code)||null}
 async function fixView(oid,reportId){const table=document.querySelector(".rv-work-table tbody");if(!table)return false;const {reports,workTypes}=await refs(oid),report=reports.find(x=>x.id===String(reportId));if(!report)return false;const works=arr(report.items||report.works),trs=[...table.querySelectorAll("tr")];trs.forEach((tr,i)=>{const w=works[i];if(!w)return;const wt=findWorkType(w,workTypes),secondary=String(w.project_code_2||w.secondary_project_code||w.code_2||wt?.project_code_2||wt?.secondary_project_code||wt?.code_2||"").trim();if(!secondary)return;const cell=tr.children[1];if(!cell)return;let small=cell.querySelector(".rv-project-code-2");if(!small){small=document.createElement("small");small.className="rv-project-code-2";cell.appendChild(small)}small.textContent=`Доп. шифр: ${secondary}`});return true}
 async function fixList(oid){const rows=[...document.querySelectorAll(".report-row[data-report-id]")];if(!rows.length)return false;const {reports}=await refs(oid),map=new Map(reports.map(r=>[r.id,r]));rows.forEach(row=>{const r=map.get(String(row.dataset.reportId));if(!r)return;const t=r.temperature??r.temp??r.weather?.temperature??r.weather?.temp,txt=tempText(t),b=row.querySelector(".report-cell-weather b");if(!b)return;let s=b.querySelector(".report-list-temperature");if(!txt){s?.remove();return}if(!s){s=document.createElement("strong");s.className="report-list-temperature";b.appendChild(s)}s.textContent=txt});return true}
 async function apply(oid,route){if(route?.mode==="view"&&route.reportId){for(const ms of [0,30,100])setTimeout(()=>fixView(oid,String(route.reportId)),ms);return}if(!route?.mode){for(const ms of [0,40,120])setTimeout(()=>fixList(oid),ms)}}
 window.irReportsPage=async(oid,route={})=>{const out=await base(oid,route);apply(oid,route);return out};
})();

;

/* #23: src/report-photos-sync.js */
"use strict";
(()=>{
 const base=window.irReportsPage;
 if(typeof base!=="function")return;
 const arr=v=>Array.isArray(v)?v:[];
 const pendingKey=oid=>`ir-report-photos-sync-${oid}`;
 const api=oid=>irProject.data.forObject(oid).section("reports");
 const uniq=a=>[...new Set(arr(a).map(x=>String(x||"").trim()).filter(Boolean))].slice(0,12);
 const collect=()=>uniq([...document.querySelectorAll("#dailyReportForm .report-photo-slot")].map(x=>x.dataset.photoPath||""));
 async function paintSeed(slot,path,index){
  slot.dataset.photoPath=path||"";
  if(!path)return;
  const src=await irProject.images.read(path).catch(()=>"");
  if(!src)return;
  slot.classList.add("has-photo");
  slot.innerHTML=`<img src="${src}" alt="Фото ${index+1}"><span>Фото ${index+1}</span>`;
 }
 async function seedForm(photos){
  const form=document.getElementById("dailyReportForm");
  if(!form||form.dataset.photoSyncSeeded==="1")return;
  form.dataset.photoSyncSeeded="1";
  const slots=[...form.querySelectorAll(".report-photo-slot")],list=uniq(photos);
  for(let i=0;i<slots.length;i++)if(list[i])await paintSeed(slots[i],list[i],i);
 }
 function wireSubmit(oid,route){
  const form=document.getElementById("dailyReportForm");
  if(!form||form.dataset.photoSyncSubmit==="1")return;
  form.dataset.photoSyncSubmit="1";
  form.addEventListener("submit",()=>{
   const date=form.querySelector('[name="date"]')?.value||"";
   sessionStorage.setItem(pendingKey(oid),JSON.stringify({targetId:route?.mode==="edit"?String(route.reportId||""):"",date,photos:collect()}));
  },true);
  const clear=()=>sessionStorage.removeItem(pendingKey(oid));
  document.getElementById("reportCancel")?.addEventListener("click",clear,{once:true});
  document.getElementById("reportFormBack")?.addEventListener("click",clear,{once:true});
 }
 async function applyPending(oid,rid){
  const raw=sessionStorage.getItem(pendingKey(oid));
  if(!raw)return;
  let p;try{p=JSON.parse(raw)||{}}catch{return sessionStorage.removeItem(pendingKey(oid))}
  const rec=await api(oid).get(rid).catch(()=>null);
  if(!rec)return;
  const d=rec.data||{};
  if(p.targetId&&String(p.targetId)!==String(rid))return;
  if(!p.targetId&&p.date&&String(d.date||d.report_date||"").slice(0,10)!==String(p.date).slice(0,10))return;
  const next=uniq(p.photos),prev=uniq(d.photos);
  if(JSON.stringify(next)!==JSON.stringify(prev))await api(oid).update(rid,{record_type:rec.record_type||"item",title:rec.title||"",data:{...d,photos:next}});
  sessionStorage.removeItem(pendingKey(oid));
 }
 window.irReportsPage=async(oid,route={})=>{
  let initialPhotos=[];
  if(route?.mode==="view"&&route.reportId)await applyPending(oid,String(route.reportId));
  if(route?.mode==="edit"&&route.reportId){const rec=await api(oid).get(String(route.reportId)).catch(()=>null);initialPhotos=arr(rec?.data?.photos)}
  if(route?.mode==="new"){
   try{const copy=JSON.parse(sessionStorage.getItem(`ir-report-copy-${window.name?.startsWith("ir-tab-")?window.name+"-":""}${oid}`)||sessionStorage.getItem(`ir-report-copy-${oid}`)||"null")||{};initialPhotos=arr(copy?.data?.photos||copy?.photos)}catch{}
  }
  const result=await base(oid,route);
  if(route?.mode==="new"||route?.mode==="edit"){
   await seedForm(initialPhotos);
   wireSubmit(oid,route);
  }
  return result;
 };
})();

;

/* #24: src/acted-days-page-v3.js */
"use strict";
window.irActedDaysPageV3=async function(objectId){
 const oid=String(objectId||"");if(!oid)return;
 const app=document.getElementById("app"),root=irProject.data.forObject(oid),api=root.section("acted-days"),reportsApi=root.section("reports"),object=await irProject.data.objects.get(oid);
 if(!object){location.hash="/objects";return}
 const canEdit=()=>window.irAccess?window.irAccess.canEdit("acted-days"):false;
 const esc=v=>String(v??"").replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
 const reasons=[
  ["wind","Ветер"],
  ["power","Отключение электроэнергии"],
  ["readiness","Отсутствие стройготовности"],
  ["low_temp","Низкая температура (например, −40 °C)"],
  ["high_temp","Повышенная температура (например, +40 °C)"],
  ["precipitation","Сильные осадки"],
  ["other","Другая причина"]
 ];
 const reasonText=(code,other="")=>code==="other"?(String(other||"").trim()||"Другая причина"):(reasons.find(x=>x[0]===code)?.[1]||code||"—");
 const dmy=v=>{const s=String(v||"");if(!/^\d{4}-\d{2}-\d{2}$/.test(s))return s||"—";const[y,m,d]=s.split("-");return`${d}.${m}.${y}`};
 const mins=v=>{const m=String(v||"").match(/^(\d{1,2}):(\d{2})$/);return m?(Number(m[1])*60+Number(m[2])):0};
 const duration=(a,b)=>{const x=mins(a),y=mins(b);return y>x?(y-x)/60:0};
 const fmtHours=h=>{const n=Math.round(Number(h||0)*100)/100;return String(n).replace(".",",")+" ч"};
 let [rows,reportRows]=await Promise.all([api.list().catch(()=>[]),reportsApi.list().catch(()=>[])]);
 const data=r=>({id:r.id,title:r.title||"",...(r.data||{})});
 const sorted=()=>rows.map(data).sort((a,b)=>String(b.date||"").localeCompare(String(a.date||""))||Number(b.id)-Number(a.id));
 const isoDate=v=>{const s=String(v||"").slice(0,10);return /^\d{4}-\d{2}-\d{2}$/.test(s)?s:""};
 const monthNames=["Январь","Февраль","Март","Апрель","Май","Июнь","Июль","Август","Сентябрь","Октябрь","Ноябрь","Декабрь"];
 const weekdays=["Пн","Вт","Ср","Чт","Пт","Сб","Вс"];
 const reportData=r=>({id:r.id,...(r.data||r)});
 const reportWorkDates=()=>new Set(reportRows.map(reportData).filter(r=>{const items=Array.isArray(r.items)?r.items:Array.isArray(r.works)?r.works:[];return items.length>0}).map(r=>isoDate(r.date||r.report_date)).filter(Boolean));
 const analysisHtml=all=>{if(!all.length)return'<section class="acted-analysis"><div class="analysis-head"><div><h2>Анализ</h2><p>Причины актированных дней</p></div></div><div class="analysis-empty">Недостаточно данных для анализа</div></section>';const map=new Map();for(const r of all){const key=r.reason==="other"?"other":String(r.reason||"other"),label=key==="other"?"Другая причина":reasonText(key,"");if(!map.has(key))map.set(key,{key,label,count:0,hours:0});const x=map.get(key);x.count++;x.hours+=duration(r.time_from,r.time_to)}const total=all.length,max=Math.max(1,...[...map.values()].map(x=>x.count)),items=[...map.values()].sort((a,b)=>b.count-a.count||b.hours-a.hours).map(x=>{const pct=Math.round(x.count/total*100),width=x.count/max*100;return`<div class="analysis-row"><div class="analysis-row-top"><div><b>${esc(x.label)}</b><span>${x.count} ${x.count===1?"случай":"случ."} · ${fmtHours(x.hours)}</span></div><strong>${pct}%</strong></div><div class="analysis-bar"><i style="width:${width.toFixed(2)}%"></i></div></div>`}).join("");return`<section class="acted-analysis"><div class="analysis-head"><div><h2>Анализ</h2><p>Причины актированных дней</p></div><span>Всего: ${total}</span></div><div class="analysis-list">${items}</div></section>`};
 const calendarHtml=all=>{const workDates=reportWorkDates(),actedDates=new Set(all.map(r=>isoDate(r.date)).filter(Boolean)),months=[...new Set([...workDates,...actedDates].map(d=>d.slice(0,7)))].sort();if(!months.length)return'<section class="acted-calendar-section"><div class="acted-calendar-head"><div><h2>Календарь работ</h2><p>Рабочие и актированные дни по месяцам</p></div></div><div class="acted-calendar-empty">Пока нет дат для отображения</div></section>';const cards=months.map(key=>{const[y,m]=key.split("-").map(Number),first=new Date(Date.UTC(y,m-1,1)),days=new Date(Date.UTC(y,m,0)).getUTCDate(),offset=(first.getUTCDay()+6)%7;let cells="";for(let i=0;i<offset;i++)cells+='<div class="acted-cal-day empty"></div>';let workCount=0,actedCount=0;for(let d=1;d<=days;d++){const iso=`${y}-${String(m).padStart(2,"0")}-${String(d).padStart(2,"0")}`,work=workDates.has(iso),acted=actedDates.has(iso);if(work)workCount++;if(acted)actedCount++;const actRows=acted?all.filter(r=>isoDate(r.date)===iso):[],tip=[work?"Работы выполнялись":"",...actRows.map(r=>`${reasonText(r.reason,r.reason_other)}${r.indicator?" · "+r.indicator:""}${r.time_from&&r.time_to?" · "+r.time_from+"–"+r.time_to:""}`)].filter(Boolean).join(" | ");cells+=`<div class="acted-cal-day${work?" work":""}${acted?" acted":""}" title="${esc(tip)}"><b>${d}</b>${work?'<i class="work-dot"></i>':""}${acted?'<i class="acted-dot"></i>':""}</div>`}let totalCells=offset+days;while(totalCells%7!==0){cells+='<div class="acted-cal-day empty"></div>';totalCells++;}return`<article class="acted-calendar-month"><div class="acted-calendar-month-head"><div><b>${monthNames[m-1]}</b><span>${y}</span></div><small>Работы: ${workCount} · Акт.: ${actedCount}</small></div><div class="acted-calendar-weekdays">${weekdays.map(x=>`<span>${x}</span>`).join("")}</div><div class="acted-calendar-days">${cells}</div></article>`}).join("");return`<section class="acted-calendar-section"><div class="acted-calendar-head"><div><h2>Календарь работ и актированных дней</h2><p>По месяцам, в которых есть ежедневные отчёты или актирование</p></div><div class="acted-calendar-legend"><span><i class="work"></i>Работы</span><span><i class="acted"></i>Актированный день</span></div></div><div class="acted-calendar-grid">${cards}</div></section>`};
 function dialogHtml(){if(!canEdit())return"";return `<dialog id="actedDialog" class="acted-dialog"><form id="actedForm" novalidate><input type="hidden" name="id"><div class="acted-form-head"><div><h2 id="actedFormTitle">Добавить актированный день</h2><p>Дата, причина, показатель и время остановки работ</p></div><button type="button" id="actedX" class="acted-x">×</button></div><label>Дата<input type="date" name="date" required></label><label>Причина актирования<select name="reason" required>${reasons.map(([v,t])=>`<option value="${v}">${esc(t)}</option>`).join("")}</select></label><label data-other-reason hidden>Другая причина<input name="reason_other" placeholder="Укажите причину актирования"></label><label>Показатель<input name="indicator" placeholder="Например: 22 м/с"></label><div class="acted-time-grid"><label>Время с<input type="time" name="time_from" value="08:00" required></label><label>Время по<input type="time" name="time_to" value="17:00" required></label></div><div class="acted-form-error" id="actedError" hidden></div><div class="actions"><button type="button" id="actedCancel">Отмена</button><button type="submit" class="primary">Сохранить</button></div></form></dialog>`}
 function draw(){
  const all=sorted(),uniqueDays=new Set(all.map(x=>x.date).filter(Boolean)).size,totalHours=all.reduce((s,x)=>s+duration(x.time_from,x.time_to),0),latest=all[0]?.date||"";
  const body=all.length?all.map(r=>`<div class="acted-row" data-id="${esc(r.id)}"><div><span>Дата</span><b>${dmy(r.date)}</b></div><div class="acted-reason"><span>Причина</span><b>${esc(reasonText(r.reason,r.reason_other))}</b></div><div class="acted-indicator"><span>Показатель</span><b>${esc(r.indicator||"—")}</b></div><div><span>Время актирования</span><b>${esc(r.time_from||"—")} — ${esc(r.time_to||"—")}</b></div><div><span>Продолжительность</span><b>${fmtHours(duration(r.time_from,r.time_to))}</b></div>${canEdit()?`<div class="acted-actions"><button type="button" data-edit="${esc(r.id)}" title="Редактировать" aria-label="Редактировать"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16v4Z"/><path d="m13.5 6.5 4 4"/></svg></button><button type="button" class="acted-delete" data-delete="${esc(r.id)}" title="Удалить" aria-label="Удалить"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16"/><path d="M9 7V4h6v3"/><path d="m6 7 1 13h10l1-13"/><path d="M10 11v5M14 11v5"/></svg></button></div>`:"<div></div>"}</div>`).join(""):'<div class="acted-empty">Актированные дни пока не добавлены</div>';
  app.innerHTML=`<div class="acted-days-page"><div class="acted-head"><button class="back" id="actedBack">← Назад</button><div><h1>Актированные дни</h1><p>${esc(object.name||"")}</p></div>${canEdit()?'<button class="primary" id="actedAdd">＋ Добавить актированный день</button>':""}</div><div class="acted-summary"><div><span>Записей</span><b>${all.length}</b></div><div><span>Актированных дней</span><b>${uniqueDays}</b></div><div><span>Всего времени</span><b>${fmtHours(totalHours)}</b></div><div><span>Последняя дата</span><b>${latest?dmy(latest):"—"}</b></div></div>${analysisHtml(all)}${calendarHtml(all)}<div class="acted-card"><div class="acted-table-head"><span>Дата</span><span>Причина актирования</span><span>Показатель</span><span>Время актирования</span><span>Продолжительность</span><span></span></div><div class="acted-list">${body}</div></div>${dialogHtml()}</div>`;
  document.getElementById("actedBack").onclick=()=>location.hash=`/objects/object/${oid}`;
  if(canEdit())wireForm(all);
 }
 function wireForm(all){
  const dialog=document.getElementById("actedDialog"),form=document.getElementById("actedForm"),otherWrap=form.querySelector("[data-other-reason]"),error=document.getElementById("actedError"),reason=form.elements.reason;
  const prettySelect=select=>{select.classList.add("ir-pretty-native");const box=document.createElement("div");box.className="ir-pretty-select";const trigger=document.createElement("button");trigger.type="button";trigger.className="ir-pretty-trigger";const menu=document.createElement("div");menu.className="ir-pretty-menu";menu.hidden=true;box.append(trigger,menu);select.insertAdjacentElement("afterend",box);const close=()=>{menu.hidden=true;box.classList.remove("open","open-up");trigger.setAttribute("aria-expanded","false")};const refresh=()=>{const current=select.options[select.selectedIndex];trigger.innerHTML=`<span>${esc(current?.textContent||"Выберите")}</span><i></i>`;menu.innerHTML=[...select.options].map(o=>`<button type="button" data-value="${esc(o.value)}" class="${o.selected?"selected":""}" ${o.disabled?"disabled":""}>${esc(o.textContent)}</button>`).join("")};const openMenu=()=>{refresh();menu.hidden=false;box.classList.add("open");trigger.setAttribute("aria-expanded","true");requestAnimationFrame(()=>{const r=trigger.getBoundingClientRect(),need=Math.min(menu.scrollHeight,280)+10,below=window.innerHeight-r.bottom;box.classList.toggle("open-up",below<need&&r.top>below)})};trigger.onclick=e=>{e.preventDefault();e.stopPropagation();menu.hidden?openMenu():close()};menu.onclick=e=>{const b=e.target.closest("button[data-value]");if(!b||b.disabled)return;e.preventDefault();select.value=b.dataset.value;select.dispatchEvent(new Event("change",{bubbles:true}));refresh();close()};box.onclick=e=>e.stopPropagation();refresh();return{refresh,close}};
  const reasonPretty=prettySelect(reason);dialog.addEventListener("click",e=>{if(!e.target.closest(".ir-pretty-select"))reasonPretty.close()});
  const syncReason=()=>{const other=reason.value==="other";otherWrap.hidden=!other;form.elements.reason_other.required=other;if(!other)form.elements.reason_other.value="";const hints={wind:"Например: 22 м/с",low_temp:"Например: -30 °C",high_temp:"Например: +40 °C",precipitation:"Например: 20 мм",power:"Например: 380 В отсутствует",readiness:"Например: 0% готовности",other:"Введите показатель"};form.elements.indicator.placeholder=hints[reason.value]||"Введите показатель";reasonPretty.refresh()};
  const open=r=>{form.reset();error.hidden=true;form.elements.id.value=r?.id||"";form.elements.date.value=r?.date||new Date().toISOString().slice(0,10);form.elements.reason.value=r?.reason||"wind";form.elements.reason_other.value=r?.reason_other||"";form.elements.indicator.value=r?.indicator||"";form.elements.time_from.value=r?.time_from||"08:00";form.elements.time_to.value=r?.time_to||"17:00";syncReason();document.getElementById("actedFormTitle").textContent=r?"Редактировать актированный день":"Добавить актированный день";dialog.showModal()};
  reason.onchange=syncReason;document.getElementById("actedAdd").onclick=()=>open(null);document.getElementById("actedX").onclick=()=>dialog.close();document.getElementById("actedCancel").onclick=()=>dialog.close();
  document.querySelectorAll("[data-edit]").forEach(b=>b.onclick=()=>open(all.find(r=>String(r.id)===String(b.dataset.edit))));
  document.querySelectorAll("[data-delete]").forEach(b=>b.onclick=async()=>{const r=all.find(x=>String(x.id)===String(b.dataset.delete));if(!r||!await irConfirm(`Удалить актирование за ${dmy(r.date)}?`))return;await api.remove(r.id);rows=await api.list().catch(()=>[]);draw()});
  form.onsubmit=async e=>{e.preventDefault();error.hidden=true;const fd=new FormData(form),id=String(fd.get("id")||""),date=String(fd.get("date")||""),reasonCode=String(fd.get("reason")||""),other=String(fd.get("reason_other")||"").trim(),indicator=String(fd.get("indicator")||"").trim(),from=String(fd.get("time_from")||""),to=String(fd.get("time_to")||"");if(!date||!reasonCode||!from||!to){error.textContent="Заполните дату, причину и время актирования.";error.hidden=false;return}if(reasonCode==="other"&&!other){error.textContent="Укажите другую причину актирования.";error.hidden=false;return}if(mins(to)<=mins(from)){error.textContent="Время окончания должно быть позже времени начала.";error.hidden=false;return}const payload={record_type:"acted_day",title:`Актированный день ${dmy(date)}`,data:{date,reason:reasonCode,reason_other:reasonCode==="other"?other:"",indicator,time_from:from,time_to:to}};if(id)await api.update(id,payload);else await api.create(payload);rows=await api.list().catch(()=>[]);dialog.close();draw()};
 }
 draw();
};
;

/* #25: src/penalties-page-v2.js */
"use strict";
window.irPenaltiesPageV2=async function(objectId){
 const oid=String(objectId||"");if(!oid)return;
 const app=document.getElementById("app"),root=irProject.data.forObject(oid),api=root.section("penalties"),object=await irProject.data.objects.get(oid);
 if(!object){location.hash="/objects";return}
 const canEdit=()=>window.irAccess?window.irAccess.canEdit("penalties"):false;
 const esc=v=>String(v??"").replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
 const num=v=>{const n=Number(String(v??"").replace(/\s/g,"").replace(",","."));return Number.isFinite(n)?n:0};
 const money=v=>Math.round(num(v)).toLocaleString("ru-RU")+" тг";
 const dmy=v=>{const s=String(v||"").slice(0,10);if(!/^\d{4}-\d{2}-\d{2}$/.test(s))return s||"—";const[y,m,d]=s.split("-");return`${d}.${m}.${y}`};
 const data=r=>({id:r.id,title:r.title||"",...(r.data||{})});
 let rows=await api.list().catch(()=>[]);
 const sorted=()=>rows.map(data).sort((a,b)=>String(b.date||"").localeCompare(String(a.date||""))||Number(b.id)-Number(a.id));
 function dialogHtml(){if(!canEdit())return"";return `<dialog id="penaltyDialog" class="penalty-dialog"><form id="penaltyForm" novalidate><input type="hidden" name="id"><div class="penalty-form-head"><div><h2 id="penaltyFormTitle">Добавить штраф</h2><p>Дата, ответственный, причина и сумма штрафа</p></div><button type="button" id="penaltyX" class="penalty-x">×</button></div><label>Дата<input type="date" name="date" required></label><label>Ответственный<input name="responsible" required placeholder="ФИО ответственного"></label><label>Причина штрафа<textarea name="reason" required placeholder="Укажите причину штрафа"></textarea></label><label>Сумма штрафа, тг<input name="amount" inputmode="decimal" required placeholder="Например: 50 000"></label><div class="penalty-form-error" id="penaltyError" hidden></div><div class="actions"><button type="button" id="penaltyCancel">Отмена</button><button type="submit" class="primary">Сохранить</button></div></form></dialog>`}
 function analysisHtml(all){if(!all.length)return'<section class="penalty-analysis"><div class="analysis-head"><div><h2>Анализ</h2><p>Причины штрафов</p></div></div><div class="analysis-empty">Недостаточно данных для анализа</div></section>';const map=new Map();for(const r of all){const label=String(r.reason||"Без причины").trim()||"Без причины",key=label.toLowerCase().replace(/\s+/g," ");if(!map.has(key))map.set(key,{label,count:0,amount:0});const x=map.get(key);x.count++;x.amount+=num(r.amount)}const totalAmount=all.reduce((s,r)=>s+num(r.amount),0),max=Math.max(1,...[...map.values()].map(x=>x.amount));const items=[...map.values()].sort((a,b)=>b.amount-a.amount||b.count-a.count).map(x=>{const pct=totalAmount>0?Math.round(x.amount/totalAmount*100):0,width=x.amount/max*100;return`<div class="analysis-row"><div class="analysis-row-top"><div><b>${esc(x.label)}</b><span>${x.count} ${x.count===1?"штраф":"штрафа/ов"} · ${money(x.amount)}</span></div><strong>${pct}%</strong></div><div class="analysis-bar"><i style="width:${width.toFixed(2)}%"></i></div></div>`}).join("");return`<section class="penalty-analysis"><div class="analysis-head"><div><h2>Анализ</h2><p>Причины штрафов по сумме и количеству</p></div><span>Всего: ${money(totalAmount)}</span></div><div class="analysis-list">${items}</div></section>`}
 function draw(){
  const all=sorted(),total=all.reduce((s,r)=>s+num(r.amount),0),latest=all[0]?.date||"",people=new Set(all.map(r=>String(r.responsible||"").trim()).filter(Boolean)).size;
  const body=all.length?all.map(r=>`<div class="penalty-row" data-id="${esc(r.id)}"><div><span>Дата</span><b>${dmy(r.date)}</b></div><div class="penalty-responsible"><span>Ответственный</span><b>${esc(r.responsible||"—")}</b></div><div class="penalty-reason"><span>Причина штрафа</span><b>${esc(r.reason||"—")}</b></div><div class="penalty-amount"><span>Сумма</span><b>${money(r.amount)}</b></div>${canEdit()?`<div class="penalty-actions"><button type="button" data-edit="${esc(r.id)}" title="Редактировать" aria-label="Редактировать"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16v4Z"/><path d="m13.5 6.5 4 4"/></svg></button><button type="button" class="penalty-delete" data-delete="${esc(r.id)}" title="Удалить" aria-label="Удалить"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16"/><path d="M9 7V4h6v3"/><path d="m6 7 1 13h10l1-13"/><path d="M10 11v5M14 11v5"/></svg></button></div>`:"<div></div>"}</div>`).join(""):'<div class="penalty-empty">Штрафы пока не добавлены</div>';
  app.innerHTML=`<div class="penalties-page"><div class="penalties-head"><button class="back" id="penaltiesBack">← Назад</button><div><h1>Штрафы</h1><p>${esc(object.name||"")}</p></div>${canEdit()?'<button class="primary" id="penaltyAdd">＋ Добавить штраф</button>':""}</div><div class="penalty-summary"><div><span>Всего штрафов</span><b>${all.length}</b></div><div><span>Общая сумма</span><b>${money(total)}</b></div><div><span>Ответственных</span><b>${people}</b></div><div><span>Последний штраф</span><b>${latest?dmy(latest):"—"}</b></div></div>${analysisHtml(all)}<div class="penalty-card"><div class="penalty-table-head"><span>Дата</span><span>Ответственный</span><span>Причина штрафа</span><span>Сумма</span><span></span></div><div class="penalty-list">${body}</div></div>${dialogHtml()}</div>`;
  document.getElementById("penaltiesBack").onclick=()=>location.hash=`/objects/object/${oid}`;
  if(canEdit())wireForm(all);
 }
 function wireForm(all){
  const dialog=document.getElementById("penaltyDialog"),form=document.getElementById("penaltyForm"),error=document.getElementById("penaltyError");
  const open=r=>{form.reset();error.hidden=true;form.elements.id.value=r?.id||"";form.elements.date.value=r?.date||new Date().toISOString().slice(0,10);form.elements.responsible.value=r?.responsible||"";form.elements.reason.value=r?.reason||"";form.elements.amount.value=r?.amount??"";document.getElementById("penaltyFormTitle").textContent=r?"Редактировать штраф":"Добавить штраф";dialog.showModal()};
  document.getElementById("penaltyAdd").onclick=()=>open(null);document.getElementById("penaltyX").onclick=()=>dialog.close();document.getElementById("penaltyCancel").onclick=()=>dialog.close();
  document.querySelectorAll("[data-edit]").forEach(b=>b.onclick=()=>open(all.find(r=>String(r.id)===String(b.dataset.edit))));
  document.querySelectorAll("[data-delete]").forEach(b=>b.onclick=async()=>{const r=all.find(x=>String(x.id)===String(b.dataset.delete));if(!r||!await irConfirm(`Удалить штраф за ${dmy(r.date)} на сумму ${money(r.amount)}?`))return;await api.remove(r.id);rows=await api.list().catch(()=>[]);draw()});
  form.onsubmit=async e=>{e.preventDefault();error.hidden=true;const fd=new FormData(form),id=String(fd.get("id")||""),date=String(fd.get("date")||""),responsible=String(fd.get("responsible")||"").trim(),reason=String(fd.get("reason")||"").trim(),amount=num(fd.get("amount"));if(!date||!responsible||!reason){error.textContent="Заполните дату, ответственного и причину штрафа.";error.hidden=false;return}if(amount<=0){error.textContent="Сумма штрафа должна быть больше 0.";error.hidden=false;return}const payload={record_type:"penalty",title:`Штраф ${dmy(date)} · ${responsible}`,data:{date,responsible,reason,amount}};if(id)await api.update(id,payload);else await api.create(payload);rows=await api.list().catch(()=>[]);dialog.close();draw()};
 }
 draw();
};
;

/* #26: src/finance-page.js */
"use strict";
// Кнопки значками (просьба инженера 03.12.2026): изменить, удалить, отчёт.
window.irFinIco={edit:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16v4z"/><path d="M13.5 6.5l4 4"/></svg>',del:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16"/><path d="M9 7V4h6v3"/><path d="M6 7l1 13h10l1-13"/><path d="M10 11v6M14 11v6"/></svg>',rep:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 3h7l5 5v13H7z"/><path d="M14 3v5h5"/><path d="M10 13h6M10 17h6"/></svg>'};
// Общие данные компании (02.12.2026): налоговый режим и ставки, работники с удостоверениями — в company-data.json
// компьютера (src/company-data.js), на сервер их отдаёт администратор (src/server-sync.js). Окна читают через канал.
window.irCompanyData=(()=>{
 const call=m=>window.irProject?.ai?.invoke?irProject.ai.invoke("ai-settings:company-data",m).catch(e=>{if(/no handler/i.test(String(e?.message||e)))throw Error("Закройте и снова откройте программу — после обновления");throw e}):Promise.reject(Error("Нет связи с программой"));
 const cache={};
 async function get(key,fresh){if(!fresh&&key in cache)return cache[key];const r=await call({op:"get",key});cache[key]=r?.value??null;return cache[key]}
 async function set(key,value){const r=await call({op:"set",key,value});cache[key]=r?.value??null;try{localStorage.setItem("ir-company-data-updated",String(Date.now()))}catch{}window.dispatchEvent(new Event("ir-company-data-changed"));return cache[key]}
 window.addEventListener?.("storage",e=>{if(e.key==="ir-company-data-updated"){for(const k in cache)delete cache[k];window.dispatchEvent(new Event("ir-company-data-changed"))}});
 return{get,set}
})();
// Налоги (просьба инженера 02.12.2026 «подсчет налогов делай автоматически»; режим — «ОУР с НДС»). Ставки по
// Налоговому кодексу РК 2026 года; меняются в «Профиль компании → Налоги». Расчёт: НДС с закрытых АВР и накладных
// минус НДС в расходах; с зарплаты — ОПВ, ВОСМС, ИПН (удерживаются из начисленного), ОПВР, СО, ООСМС, соцналог
// (сверху, за счёт работодателя); КПН с прибыли; упрощённая декларация — процент с дохода без КПН и НДС.
window.irFinanceTax=(()=>{
 const REGIMES={our_vat:"Общеустановленный режим, плательщик НДС",our:"Общеустановленный режим, без НДС",simple:"Упрощённая декларация"};
 const DEFAULTS={regime:"our_vat",prices_with_vat:true,vat:16,cit:20,simple:4,ipn:10,ipn_high:15,ipn_year_mrp:8500,deduction_mrp:30,opv:10,vosms:2,opvr:3.5,so:5,oosms:3,sn:6,mrp:4325,mzp:85000,opv_cap_mzp:50,vosms_cap_mzp:20,oosms_cap_mzp:40,so_min_mzp:1,so_max_mzp:7};
 const FIELDS=[["vat","НДС, %"],["cit","КПН, %"],["simple","Упрощённая декларация, % с дохода"],["ipn","ИПН, %"],["ipn_high","ИПН свыше порога, %"],["ipn_year_mrp","Порог ИПН в год, МРП"],["deduction_mrp","Вычет ИПН в месяц, МРП"],["opv","ОПВ работника, %"],["vosms","ВОСМС работника, %"],["opvr","ОПВР работодателя, %"],["so","Соц. отчисления (СО), %"],["oosms","ООСМС работодателя, %"],["sn","Социальный налог, %"],["mrp","МРП, тг"],["mzp","МЗП, тг"]];
 const n=v=>{const x=Number(String(v??"").replace(/\s/g,"").replace(",","."));return Number.isFinite(x)?x:0};
 const norm=t=>{const o={...DEFAULTS,...(t&&typeof t==="object"?t:{})};for(const k in DEFAULTS)if(typeof DEFAULTS[k]==="number")o[k]=n(o[k]);if(!REGIMES[o.regime])o.regime=DEFAULTS.regime;o.prices_with_vat=o.prices_with_vat!==false;return o};
 async function load(){try{return norm(await window.irCompanyData.get("tax"))}catch{return norm(null)}}
 const vatOn=t=>t.regime==="our_vat";
 // документ расхода: vat — с НДС (НДС и КПН в зачёт), our — ИП на ОУР без НДС (КПН в зачёт), simple — ИП на упрощёнке, none — без документов (не в зачёт КПН)
 const DOCS={vat:"С НДС — счёт-фактура (НДС и КПН в зачёт)",our:"ИП на общеустановленном, без НДС (в зачёт КПН)",simple:"ИП на упрощёнке (не в зачёт КПН)",none:"Без документов (не в зачёт КПН)"};
 const docOf=e=>DOCS[e?.doc]?e.doc:e?.with_vat?"vat":"our";
 // НДС внутри суммы (сумма с НДС) или сверху (сумма без НДС)
 const vatIn=(amount,t,withVat=true)=>vatOn(t)&&withVat?amount*t.vat/(100+t.vat):0;
 // зарплата за месяц одного работника: начислено → удержания, на руки, налоги работодателя
 function salary(gross,t,o={}){
  const g=Math.max(0,n(gross)),mzp=t.mzp,mrp=t.mrp,p=x=>x/100;
  const opv=Math.min(g,t.opv_cap_mzp*mzp)*p(t.opv),vosms=Math.min(g,t.vosms_cap_mzp*mzp)*p(t.vosms);
  const ded=o.noDeduct?0:t.deduction_mrp*mrp,base=Math.max(0,g-opv-vosms-ded),thr=t.ipn_year_mrp*mrp/12;
  const ipn=Math.min(base,thr)*p(t.ipn)+Math.max(0,base-thr)*p(t.ipn_high);
  const opvr=Math.min(g,t.opv_cap_mzp*mzp)*p(t.opvr),so=g>0?Math.min(Math.max(g-opv,t.so_min_mzp*mzp),t.so_max_mzp*mzp)*p(t.so):0;
  const oosms=Math.min(g,t.oosms_cap_mzp*mzp)*p(t.oosms),sn=t.regime==="simple"?0:Math.max(0,g-opv-vosms)*p(t.sn);
  const held=opv+vosms+ipn,employer=opvr+so+oosms+sn;
  return{gross:g,ded,opv,vosms,ipn,held,net:g-held,opvr,so,oosms,sn,employer,cost:g+employer}
 }
 // начислено по сумме на руки (налоги сверху)
 function grossOf(net,t,o={}){const want=Math.max(0,n(net));if(!want)return 0;let lo=want,hi=want*2+1e6;while(salary(hi,t,o).net<want)hi*=2;for(let i=0;i<60;i++){const mid=(lo+hi)/2;if(salary(mid,t,o).net<want)lo=mid;else hi=mid}return Math.round(hi*100)/100}
 // запись зарплаты: entered — введено, on_hand — это на руки, unofficial — часть неофициально, official — из них официально (так же на руки или начислено)
 function salaryParts(e,t){const ent=n(e.entered??e.amount),hand=!!e.on_hand,un=!!e.unofficial,off=un?Math.min(n(e.official),ent):ent;
  const o={noDeduct:e.no_deduct===true},gross=hand?grossOf(off,t,o):off,cash=Math.max(0,ent-off),s=salary(gross,t,o);return{gross,cash,net:s.net+cash,paid:gross+cash,s}}
 // итог объекта: docs — закрывающие документы [{date,amount}], exps — расходы [{month,category,amount,with_vat,worker}]
 function totals(docs,exps,t){
  const months={},m=k=>months[k]||(months[k]={month:k,revenue:0,vat_out:0,expenses:0,vat_in:0,salary:0,held:0,employer:0,nodeduct:0,by:{}});
  for(const d of docs){const k=String(d.date||"").slice(0,7)||"—",r=m(k),a=n(d.amount);const v=vatOn(t)?(t.prices_with_vat?a*t.vat/(100+t.vat):a*t.vat/100):0;r.revenue+=t.prices_with_vat||!vatOn(t)?a:a+v;r.vat_out+=v}
  const pay={},ded={};
  for(const e of exps){const k=String(e.month||"").slice(0,7)||"—",r=m(k),a=n(e.amount);r.by[e.category]=(r.by[e.category]||0)+a;
   if(e.category==="salary"){const w=k+"|"+(e.worker_id||e.worker||e.id),sp=e.entered!=null?salaryParts(e,t):{gross:a,cash:0,paid:a};pay[w]=(pay[w]||0)+sp.gross;if(e.no_deduct!==true)ded[w]=1;r.salary+=sp.paid;r.cash=(r.cash||0)+sp.cash;r.nodeduct+=sp.cash}
   else{const dk=docOf(e),v=vatIn(a,t,dk==="vat");r.expenses+=a;r.vat_in+=v;if(dk==="simple"||dk==="none")r.nodeduct+=a}}
  for(const w in pay){const s=salary(pay[w],t,{noDeduct:!ded[w]}),r=m(w.split("|")[0]);r.held+=s.held;r.employer+=s.employer}
  const list=Object.values(months).sort((a,b)=>a.month.localeCompare(b.month));
  const sum=k=>list.reduce((s,r)=>s+r[k],0);
  const revenue=sum("revenue"),vat_out=sum("vat_out"),vat_in=sum("vat_in"),expenses=sum("expenses"),sal=sum("salary"),held=sum("held"),employer=sum("employer"),nodeduct=sum("nodeduct"),cash=list.reduce((s,r)=>s+(r.cash||0),0);
  const netRevenue=revenue-vat_out,netExp=expenses-vat_in,vat_pay=Math.max(0,vat_out-vat_in);
  const before=netRevenue-netExp-sal-employer;
  const cit_base=before+nodeduct;
 const income_tax=t.regime==="simple"?netRevenue*t.simple/100:Math.max(0,cit_base)*t.cit/100;
  for(const r of list){r.vat_pay=r.vat_out-r.vat_in}
  return{months:list,revenue,vat_out,vat_in,vat_pay,expenses,salary:sal,held,employer,netRevenue,before,nodeduct,cit_base,income_tax,cash,profit:before-income_tax,taxes:vat_pay+held+employer+income_tax,spent:expenses+sal+employer}
 }
 // Аванс и гарантийные удержания (просьба инженера 02.12.2026 «предоплата, гарантийные удержания?»): аванс — % от суммы
 // договора или суммой; из каждого закрывающего документа по порядку дат зачитывается % аванса (по умолчанию — тот же %,
 // что аванс от договора), пока не зачтён весь полученный аванс (пока аванс не внесён — по условиям); гарантийное
 // удержание — % от каждого документа, к возврату по сроку условий. Оплаты заказчика — аванс, по документам, возврат удержания.
 function settle(docs,terms,payments,contract){
  const n=v=>{const x=Number(String(v??"").replace(/\s/g,"").replace(",","."));return Number.isFinite(x)?x:0};
  const t=terms||{},pays=payments||[],sum=k=>pays.filter(p=>p.kind===k).reduce((s,p)=>s+n(p.amount),0);
  // аванс «суммой» до 100 при пустом % — это проценты (инженер вписал 10 и получил «аванс 10 тг», 02.12.2026)
  const amt=n(t.advance_amount),pctIn=n(t.advance_pct)>0,pctAmt=!pctIn&&amt>0&&amt<=100;
  const advance=pctIn?contract*n(t.advance_pct)/100:amt>0&&!pctAmt?amt:contract*amt/100;
  // зачёт аванса из АВР — только если вписан % зачёта (инженер 02.12.2026 «с аванса авансовые удержания не делаются»)
  const offPct=Math.max(0,n(t.offset_pct));
  const advPaid=sum("advance"),base=advPaid>0?advPaid:advance,retPct=n(t.retention_pct);
  let left=base;const rows=[...docs].sort((a,b)=>String(a.date||"").localeCompare(String(b.date||""))).map(d=>{const a=n(d.amount),off=Math.max(0,Math.min(left,a*offPct/100));left-=off;const ret=a*retPct/100;return{...d,amount:a,offset:off,retention:ret,pay:a-off-ret}});
  const tot=k=>rows.reduce((s,r)=>s+r[k],0),actPaid=sum("act"),retBack=sum("retention");
  return{advance,offset_pct:offPct,retention_pct:retPct,adv_paid:advPaid,adv_left:Math.max(0,advance-advPaid),offset:tot("offset"),adv_open:Math.max(0,base-tot("offset")),closed:tot("amount"),retention:tot("retention"),due:tot("pay"),act_paid:actPaid,debt:tot("pay")-actPaid,ret_back:retBack,ret_left:tot("retention")-retBack,paid:advPaid+actPaid+retBack,rows}
 }
 return{REGIMES,DEFAULTS,FIELDS,DOCS,docOf,norm,load,salary,grossOf,salaryParts,totals,vatOn,settle}
})();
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
 // суммы в полях — с пробелами между разрядами, «23 307 478,51» (инженер 02.12.2026 «вот так суммы не ставь, разделяй»);
 // num() пробелы и запятую понимает
 const grp=v=>{let t=String(v??"").replace(/[\s ]/g,"").replace(".",",");if(!t)return"";const neg=t[0]==="-"?"-":"",m=/^-?(\d*)(,?)(\d*)/.exec(t)||[];const i=(m[1]||"").replace(/^0+(?=\d)/,""),g=i.replace(/\B(?=(\d{3})+(?!\d))/g," ");return neg+g+(m[2]||"")+(m[3]||"").slice(0,4)};
 const grpNum=v=>v===""||v===null||v===undefined?"":grp(Number(Math.round(num(v)*100)/100));
 const fmtAll=(root=document)=>root.querySelectorAll('input[inputmode="decimal"]').forEach(i=>{if(i.value)i.value=grp(i.value)});
 if(!window.__irGrpBound){window.__irGrpBound=true;document.addEventListener("input",e=>{const i=e.target;if(!(i instanceof HTMLInputElement)||i.inputMode!=="decimal"||!i.closest(".finance-page,.finance-dialog"))return;const pos=i.selectionStart??i.value.length,before=i.value.slice(0,pos).replace(/[\s ]/g,"").length,v=grp(i.value);if(v===i.value)return;i.value=v;let n=0,p=0;while(p<v.length&&n<before){if(!/\s/.test(v[p]))n++;p++}try{i.setSelectionRange(p,p)}catch{}},true)}
 // (проверка ключа — после объявлений выше: экран пароля пользуется esc и object; 1.12.373 падал на esc)
 const fc=window.irFinanceCrypto;
 if(!await fc.load())return lockScreen();
 let [rawRows,workRows,markRows]=await Promise.all([api.list().catch(()=>[]),wtApi.list().catch(()=>[]),marksApi.list().catch(()=>[])]);
 const contractsOf=await root.section("object-meta").list().then(r=>{const c=(r||[]).filter(x=>x.record_type==="contract"&&(!Array.isArray(x.data?.show_in)||x.data.show_in.includes("finance")));return id=>c.filter(x=>(x.data?.work_type_ids||[]).map(String).includes(String(id))).map(x=>{const d=x.data||{},m=String(d.date||"").match(/^(\d{4})-(\d{2})-(\d{2})/);return"Договор № "+(d.number||"—")+(m?` от ${m[3]}.${m[2]}.${m[1]}`:"")})}).catch(()=>()=>[]);
 let financeRows=await fc.open(rawRows);
 let tax=await window.irFinanceTax.load(),workersData=await window.irCompanyData.get("workers").catch(()=>null);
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
 // ---- Расходы и налоги (просьба инженера 02.12.2026: зарплаты по месяцам, субподрядчики, техника и крановщики…) ----
 const CATS={salary:"Зарплата",subcontract:"Субподрядчики",equipment:"Техника и крановщики",materials:"Материалы и расходники",travel:"Командировочные",transport:"Доставка и транспорт",rent:"Аренда",fuel:"ГСМ",ppe:"СИЗ и спецодежда",certs:"Квалификационные удостоверения",other:"Прочие"};
 const WHO={salary:"Работник",subcontract:"Организация",equipment:"Техника",materials:"Поставщик",travel:"Кому",transport:"Перевозчик",rent:"Что арендовано",fuel:"Поставщик",ppe:"Поставщик",certs:"Учебный центр",other:"Кому / за что"};
 const MONTHS=["январь","февраль","март","апрель","май","июнь","июль","август","сентябрь","октябрь","ноябрь","декабрь"];
 const monthText=k=>{const m=/^(\d{4})-(\d{2})$/.exec(String(k||""));return m?MONTHS[Number(m[2])-1]+" "+m[1]:"—"};
 const expenses=()=>finance().filter(x=>x.record_type==="finance_expense").map(x=>({...x,month:x.category==="salary"?String(x.month||"").slice(0,7):String(x.date||x.month||"").slice(0,7)})).sort((a,b)=>String(b.category==="salary"?b.month:b.date||"").localeCompare(String(a.category==="salary"?a.month:a.date||""))||Number(b.id)-Number(a.id));
 let expFilter="all";
 const T=window.irFinanceTax;
 const calc=()=>T.totals(documents().map(d=>({date:d.date,amount:totalDoc(d)})),expenses(),tax);
 // «Расчёты с субподрядчиками» (инженер 02.12.2026 «кому сколько за что оплатили и сколько осталось»): запись
 // finance_sub {name, contract:{number,date}, items:[{work_type_id,price,volume}], amount}; инженер 02.12.2026: цена за 1 ед.
 // по виду работ, сумма считается сама, предмета нет, договор — если есть; оплаты — расходы статьи «Субподрядчики» с той же организацией
 const subs=()=>finance().filter(x=>x.record_type==="finance_sub").sort((a,b)=>String(a.name||"").localeCompare(String(b.name||""),"ru"));
 const orgKey=v=>String(v||"").toLowerCase().replace(/[«»"'`]/g,"").replace(/\s+/g," ").trim();
 const subPays=name=>expenses().filter(e=>e.category==="subcontract"&&orgKey(e.who)===orgKey(name)).sort((a,b)=>String(a.date||"").localeCompare(String(b.date||"")));
 let openExp=null;
 // расходы за счёт субподрядчика (инженер 02.12.2026 «некоторые расходы ложатся на субподрядчика, например спец одежда (не вся),
 // квалификац удост (не все)»): у СИЗ и удостоверений — по работнику (поле sub строки), у прочих статей — charge_sub и
 // charge_amount (пусто — вся сумма); удерживаются из оплаты субподрядчику
 const subCharges=name=>{const k=orgKey(name),out=[];if(!k)return out;for(const e of expenses()){if(e.category==="salary"||e.category==="subcontract")continue;const list=e.category==="ppe"?e.ppe:e.category==="certs"?e.certs:null;
   if(list){const its=arr(list).filter(x=>x.sub&&orgKey(x.sub)===k);if(its.length)out.push({e,date:e.date,what:CATS[e.category],items:its,amount:its.reduce((s,x)=>s+num(x.price)*(num(x.qty)||1),0)})}
   else if(e.charge_sub&&orgKey(e.charge_sub)===k){const a=num(e.charge_amount)>0?Math.min(num(e.charge_amount),num(e.amount)):num(e.amount);out.push({e,date:e.date,what:CATS[e.category]+(e.who?" · "+e.who:""),items:[],amount:a})}}
  return out.sort((a,b)=>String(a.date||"").localeCompare(String(b.date||"")))};
 const chargeSum=name=>subCharges(name).reduce((s,x)=>s+x.amount,0);
 let lastWorks=[];
 const subItems=r=>arr(r?.items).filter(x=>num(x.price)>0);
 const subAmount=r=>subItems(r).length?subItems(r).reduce((s,x)=>s+num(x.price)*num(x.volume),0):num(r?.amount);
 // долг субподрядчикам — по каждому договору: сумма − оплаты − удержано за его счёт, только где осталось (инженер 02.12.2026)
 // выполненные объёмы субподрядчика — кнопка «＋ Объём» (инженер 02.12.2026 «там будут указываться выполненные объемы
 // субподрядчиков», «из этого будет складываться долг субподрядчику»): finance_sub_vol {sub, date, items:[{i, work_type_id,
 // volume, price, amount}], amount, note}; сумма — объём × цена его договора, править можно; долг = выполнено − оплаты − удержано
 const subVols=name=>finance().filter(x=>x.record_type==="finance_sub_vol"&&orgKey(x.sub)===orgKey(name)).sort((a,b)=>String(a.date||"").localeCompare(String(b.date||"")));
 const subDoneSum=name=>subVols(name).reduce((s,v)=>s+num(v.amount),0);
 const subDoneVol=(name,i,skipId="")=>subVols(name).filter(v=>String(v.id)!==String(skipId)).reduce((s,v)=>s+arr(v.items).filter(x=>num(x.i)===i).reduce((a,x)=>a+num(x.volume),0),0);
 const subDebt=()=>{let sum=0,n=0;for(const r of subs()){const left=subDoneSum(r.name)-subPays(r.name).reduce((s,e)=>s+num(e.amount),0)-chargeSum(r.name);if(left>0.5){sum+=left;n++}}return{sum,n}};
 function subsCard(allWorks){
  const recs=subs(),known=new Set(recs.map(r=>orgKey(r.name))),loose=[...new Map(expenses().filter(e=>e.category==="subcontract"&&e.who&&!known.has(orgKey(e.who))).map(e=>[orgKey(e.who),e.who])).values()];
  const wName=id=>{const w=allWorks.find(x=>String(x.id)===String(id));return w?w.name+(w.code?" · "+w.code:""):""};
  const list=[...recs.map(r=>({rec:r,name:r.name})),...loose.map(n=>({rec:null,name:n}))];
  let tc=0,tp=0;
  lastWorks=allWorks;let tch=0,td=0;const rows=list.map(({rec,name})=>{const pays=subPays(name),paid=pays.reduce((s,e)=>s+num(e.amount),0),ch=chargeSum(name),amount=subAmount(rec),left=amount-paid-ch,done=subDoneSum(name),debt=done-paid-ch;tc+=amount;tp+=paid;tch+=ch;td+=done;
   const unitOf=id=>allWorks.find(x=>String(x.id)===String(id))?.unit||"";
   const wOf=id=>allWorks.find(x=>String(x.id)===String(id)),items=subItems(rec);
   const what=items.length?[]:[rec?.subject,...arr(rec?.work_type_ids).map(wName)].filter(Boolean);
   const tbl=items.length?`<div class="finance-sub-wt"><div class="finance-sub-wthead"><span>Вид работ</span><span>Шифр</span><span>Объём</span><span>Цена за 1 ед.</span><span>Сумма</span></div>${items.map((x,i)=>{const w=wOf(x.work_type_id),nm=w?.name||"Вид работы",same=i>0&&(wOf(items[i-1].work_type_id)?.name||"Вид работы")===nm;return`<div class="finance-sub-wtrow${same?" same":""}"><b>${same?"":esc(nm)}</b><span>${esc(w?.code||"—")}</span><span>${fmt(x.volume)} ${esc(unitOf(x.work_type_id))}${(()=>{const dv=subDoneVol(name,i);return dv>0?`<small>выполнено ${fmt(Math.round(dv*1000)/1000)}</small>`:""})()}</span><span>${money(x.price)}</span><b>${money(num(x.volume)*num(x.price))}</b></div>`}).join("")}</div>`:"";
   const ctr=rec?.contract?.number?`Договор № ${rec.contract.number}${rec.contract.date?" от "+dmy(rec.contract.date):""}`:"";
       // карточка субподрядчика — вариант 1, выбор инженера 03.12.2026: 4 цифры, полоса по договору, работы с полосками
    // выполнения, внизу рядом «Выполненные объёмы» и «Оплаты» (с удержаниями за его счёт), ✎ / 🗑 у каждой строки
    const lock='<i class="finance-lock-ico" title="Сохранено — изменить можно только значком «Редактировать»"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg></i>';
    const pc=v=>amount>0?Math.max(0,v/amount*100):0,pf=v=>fmt(Math.round(pc(v)))+"%",vs=subVols(name),charges=subCharges(name);
    const kp=`<div class="fsc-kp"><div><span>Сумма договора</span><b>${amount?money(amount):"—"}</b>${ctr?`<small>${esc(ctr)}</small>`:""}</div><div><span>Выполнено</span><b>${money(done)}</b><small>${amount?`${pf(done)} · ${amount-done>0.5?"осталось "+money(amount-done):"выполнено полностью"}`:vs.length?"":"объёмов нет"}</small></div><div><span>Оплачено</span><b>${money(paid)}</b><small>${ch>0.5?"удержано за его счёт "+money(ch):pays.length?"":"оплат нет"}</small></div>${debt<-0.5?`<div class="over"><span>Переплата</span><b>${money(-debt)}</b><small>оплачено больше выполненного</small></div>`:`<div class="${debt>0.5?"debt":"zero"}"><span>Долг</span><b>${money(Math.max(0,debt))}</b><small>${debt>0.5?"выполнено − оплачено − удержано":done>0.5?"оплачено за выполненное":"выполнено − оплачено − удержано"}</small></div>`}</div>`;
    const pd=Math.min(paid+ch,amount),op=Math.max(0,Math.min(done,amount)-pd);
    const bar=amount>0?`<div class="fsc-bar"><i class="p" style="width:${pc(pd).toFixed(2)}%"></i><i class="c" style="width:${pc(op).toFixed(2)}%"></i></div><div class="fsc-leg"><span><i class="p"></i>Оплачено ${money(paid)}${ch>0.5?" + удержано "+money(ch):""}</span><span><i class="c"></i>Выполнено, не оплачено ${money(Math.max(0,debt))}</span><span><i></i>Не выполнено ${money(Math.max(0,amount-done))}</span></div>`:"";
    const works=items.length?(()=>{let prev="";return`<div class="fsc-works">${items.map((x,i)=>{const w=wOf(x.work_type_id),nm=w?.name||"Вид работы",u=unitOf(x.work_type_id),dv=subDoneVol(name,i),p=num(x.volume)>0?Math.min(100,dv/num(x.volume)*100):0,hd=nm!==prev?`<div class="fsc-wh">${esc(nm)} · ${money(x.price)} за 1 ${esc(u||"ед.")}</div>`:"";prev=nm;return`${hd}<div class="fsc-wk"><div class="fsc-code"><b>${esc(w?.code?String(w.code).split(/[\/·]/).pop().trim().replace(/^.*-(?=[А-ЯA-Z]+\d*$)/,""):nm)}</b><small>${esc(w?.code||"")}</small></div><div>${fmt(Math.round(dv*1000)/1000)} из ${fmt(x.volume)} ${esc(u)}<div class="fsc-mini"><i style="width:${p.toFixed(1)}%"></i></div></div><small>${dv>0?"выполнено на "+money(dv*num(x.price)):"не выполнялось"}</small><b class="r">${money(num(x.volume)*num(x.price))}</b></div>`}).join("")}</div>`})():what.length?`<div class="fsc-what">${what.map(t=>esc(t)).join(" · ")}</div>`:rec?"":`<div class="fsc-what">Цены не внесены — кнопка «Внести цены»</div>`;
    const ib=(attr,id,d)=>canEdit()?`<span class="fsc-ib">${lock}<button type="button" class="fi" title="Редактировать" ${attr}-edit="${esc(id)}">${irFinIco.edit}</button><button type="button" class="fi danger" title="Удалить" ${attr}-delete="${esc(id)}">${irFinIco.del}</button></span>`:"";
    const volBox=`<div class="fsc-box"><h4>Выполненные объёмы</h4>${vs.length?vs.map(v=>`<div class="fsc-it"><div><b>${dmy(v.date)}</b>${arr(v.items).filter(x=>num(x.volume)>0).map(x=>{const w=wOf(x.work_type_id),c=w?.code?String(w.code).split(/[\/·]/).pop().trim().replace(/^.*-(?=[А-ЯA-Z]+\d*$)/,""):"";return`<span class="fsc-chip">${esc(c?c+" ":"")}${fmt(x.volume)} ${esc(unitOf(x.work_type_id))}</span>`}).join("")}${v.note?`<small>${esc(v.note)}</small>`:""}</div><b class="r">${money(v.amount)}</b>${ib("data-vol",v.id)}</div>`).join(""):`<div class="fsc-none">${rec&&items.length?"Нет — кнопка «＋ Объём»":"Нет"}</div>`}</div>`;
    const payBox=`<div class="fsc-box"><h4>Оплаты</h4>${pays.length?pays.map(e=>`<div class="fsc-it"><div><b>${dmy(e.date)}</b>${e.note?`<small>${esc(e.note)}</small>`:""}</div><b class="r green">${money(e.amount)}</b>${ib("data-exp",e.id)}</div>`).join(""):`<div class="fsc-none">Нет — кнопка «＋ Оплата»</div>`}${charges.map(c=>`<div class="fsc-it"><div><b>${dmy(c.date)}</b><small>удержано за его счёт · ${esc(c.what||"")}</small></div><b class="r">${money(c.amount)}</b>${ib("data-exp",c.e.id)}</div>`).join("")}</div>`;
    const acts=canEdit()?`<div class="finance-acts">${rec?lock:""}${rec&&items.length?`<button type="button" class="primary" data-sub-vol="${esc(rec.id)}">＋ Объём</button>`:""}<button type="button" data-sub-pay="${esc(name)}">＋ Оплата</button><button type="button" class="fi" title="Отчёт по субподрядчику" data-sub-rep="${esc(name)}">${irFinIco.rep}</button>${rec?`<button type="button" class="fi" title="Редактировать" data-sub-edit="${rec.id}" data-sub-name="${esc(name)}">${irFinIco.edit}</button>`:`<button type="button" data-sub-edit="" data-sub-name="${esc(name)}">Внести цены</button>`}${rec?`<button type="button" class="fi danger" title="Удалить" data-sub-delete="${rec.id}">${irFinIco.del}</button>`:""}</div>`:`<div class="finance-acts"><button type="button" class="fi" title="Отчёт по субподрядчику" data-sub-rep="${esc(name)}">${irFinIco.rep}</button></div>`;
    return`<div class="fsc"><div class="fsc-head"><div class="fsc-nm"><b>${esc(name)}</b><small>${[rec&&T.DOCS[rec.doc]?SUB_DOCS[rec.doc]:"",...(items.length?[]:[])].filter(Boolean).map(esc).join(" · ")}</small></div>${acts}</div>${kp}${bar}${works}<div class="fsc-two">${volBox}${payBox}</div></div>`}).join("");
  return`<section class="finance-card finance-subs"><div class="finance-card-head"><div><h2>Расчёты с субподрядчиками</h2><p>Кому, за что, сколько по договору, сколько выполнено (кнопка «＋ Объём»), оплачено и долг. Оплаты — расходы статьи «Субподрядчики»</p></div>${canEdit()?'<button type="button" id="financeAddSub">＋ Субподрядчик</button>':""}</div><div class="finance-sub-list fsc-list">${rows||'<div class="finance-empty">Субподрядчики пока не добавлены</div>'}</div>${list.length>1?(()=>{const d=td-tp-tch;return`<div class="fsc-total"><span>Итого по субподрядчикам</span><div><small>Договоры</small><b>${money(tc)}</b></div><div><small>Выполнено</small><b>${money(td)}</b></div><div><small>Оплачено</small><b>${money(tp)}</b>${tch>0.5?`<small>удержано ${money(tch)}</small>`:""}</div><div><small>${d<-0.5?"Переплата":"Долг"}</small><b class="${d>0.5?"neg":""}">${money(Math.abs(d))}</b></div></div>`})():""}${canEdit()?`<dialog id="financeSubDialog" class="finance-dialog"><form id="financeSubForm" novalidate><input type="hidden" name="id"><div class="finance-form-head"><div><h2 id="financeSubTitle">Субподрядчик</h2><p>Договор с субподрядчиком</p></div><button type="button" class="finance-x" id="financeSubX">×</button></div><div class="finance-rate-grid"><label class="finance-rate-work">Организация<input name="name" placeholder="ТОО «…»"></label><label>Договор №<input name="ctr_number" placeholder="если есть"></label><label>Дата договора<input type="date" name="ctr_date"></label><label class="finance-rate-work">Режим налогообложения субподрядчика<select name="doc">${Object.entries(T.DOCS).map(([k,v])=>`<option value="${k}">${esc(v)}</option>`).join("")}</select></label></div><div class="finance-sub-items"><div class="finance-sub-ihead"><span>Вид работы</span><span>Цена за 1 ед., тг</span><span>Объём</span><span>Сумма</span></div>${allWorks.map(w=>`<div class="finance-sub-item" data-wid="${esc(w.id)}"><div><b>${esc(w.name)}</b><small>${esc(w.code||"")}</small></div><input name="price" inputmode="decimal" placeholder="0"><span class="finance-unit-in"><input name="volume" inputmode="decimal" placeholder="${esc(fmt(vol(w)))}"><em>${esc(w.unit||"")}</em></span><b data-sum>—</b></div>`).join("")}<div class="finance-sub-itotal"><span>Сумма договора</span><b id="financeSubSum">0 тг</b></div></div><div class="finance-form-error" id="financeSubError" hidden></div><div class="actions"><button type="button" id="financeSubCancel">Отмена</button><button type="submit" class="primary">Сохранить</button></div></form></dialog><dialog id="financeVolDialog" class="finance-dialog"><form id="financeVolForm" novalidate><input type="hidden" name="id"><input type="hidden" name="sub"><div class="finance-form-head"><div><h2 id="financeVolTitle">Выполненный объём</h2><p id="financeVolLead">Объём × цена договора = сумма к оплате; сумму можно поправить</p></div><button type="button" class="finance-x" id="financeVolX">×</button></div><div class="finance-rate-grid"><label>Дата<input type="date" name="date"></label></div><div class="finance-sub-items" id="financeVolRows"></div><label class="finance-rate-work">Примечание<input name="note" placeholder="Акт субподрядчика №…, что именно"></label><div class="finance-form-error" id="financeVolError" hidden></div><div class="actions"><button type="button" class="danger" id="financeVolDel" hidden>Удалить</button><button type="button" id="financeVolCancel">Отмена</button><button type="submit" class="primary">Сохранить</button></div></form></dialog>`:""}</section>`
 }
 const SUB_DOCS={vat:"С НДС (ТОО / ИП на ОУР с НДС)",our:"ОУР без НДС",simple:"ИП на упрощёнке",none:"Без документов"};
 function bindSubs(){
  if(!canEdit())return;
  const dlg=document.getElementById("financeSubDialog"),f=document.getElementById("financeSubForm"),err=document.getElementById("financeSubError");
  const rowsEl=()=>[...f.querySelectorAll(".finance-sub-item")];
  const recalc=()=>{let t=0;for(const r of rowsEl()){const pr=num(r.querySelector('[name="price"]').value),v=String(r.querySelector('[name="volume"]').value||"").trim(),vv=v===""?num(r.querySelector('[name="volume"]').placeholder):num(v),sm=pr*vv;t+=sm;r.querySelector("[data-sum]").textContent=pr>0?money(sm):"—";r.classList.toggle("on",pr>0)}document.getElementById("financeSubSum").textContent=money(t)};
  f.querySelectorAll('.finance-sub-item input').forEach(i=>i.oninput=recalc);
  const open=(rec,name)=>{f.reset();err.hidden=true;f.elements.id.value=rec?.id||"";f.elements.name.value=rec?.name||name||"";f.elements.ctr_number.value=rec?.contract?.number||"";f.elements.ctr_date.value=rec?.contract?.date||"";f.elements.doc.value=T.DOCS[rec?.doc]?rec.doc:(T.vatOn(tax)?"vat":"our");const items=arr(rec?.items);for(const r of rowsEl()){const it=items.find(x=>String(x.work_type_id)===r.dataset.wid);r.querySelector('[name="price"]').value=it&&num(it.price)>0?grpNum(it.price):"";r.querySelector('[name="volume"]').value=it&&num(it.price)>0?grpNum(it.volume):""}recalc();document.getElementById("financeSubTitle").textContent=rec?"Изменить договор субподрядчика":"Субподрядчик";dlg.showModal();fmtAll(dlg)};
  document.getElementById("financeAddSub").onclick=()=>open(null,"");
  document.querySelectorAll("[data-sub-edit]").forEach(b=>b.onclick=()=>open(subs().find(x=>String(x.id)===b.dataset.subEdit)||null,b.dataset.subName));
  document.querySelectorAll("[data-sub-pay]").forEach(b=>b.onclick=()=>openExp&&openExp(null,{category:"subcontract",who:b.dataset.subPay}));
  {const vd=document.getElementById("financeVolDialog"),vf=document.getElementById("financeVolForm"),ve=document.getElementById("financeVolError"),box=document.getElementById("financeVolRows");let items=[];
   const w=id=>lastWorks.find(x=>String(x.id)===String(id));
   const sumUp=()=>{let t=0,any=false;box.querySelectorAll("[data-sv]").forEach(q=>{const i=num(q.dataset.sv),vv=num(q.value),sm=vv*num(items[i].price);if(vv>0)any=true;t+=sm;box.querySelector(`[data-svs="${i}"]`).textContent=vv>0?money(sm):"—";q.closest(".finance-sub-item").classList.toggle("on",vv>0)});if(any)vf.elements.amount.value=grpNum(Math.round(t*100)/100)};
   const openVol=(r,v)=>{vf.reset();ve.hidden=true;items=subItems(r);vf.elements.id.value=v?.id||"";vf.elements.sub.value=r.name;vf.elements.date.value=v?.date||new Date().toISOString().slice(0,10);vf.elements.note.value=v?.note||"";
    document.getElementById("financeVolTitle").textContent=(v?"Изменить выполненный объём":"Выполненный объём")+" — "+r.name;document.getElementById("financeVolDel").hidden=!v;
    box.innerHTML=`<div class="finance-sub-ihead"><span>Вид работы</span><span>Цена за 1 ед., тг</span><span>Выполнено</span><span>Сумма</span></div>`+items.map((x,i)=>{const ww=w(x.work_type_id),dv=subDoneVol(r.name,i,v?.id),it=arr(v?.items).find(y=>num(y.i)===i),on=it&&num(it.volume)>0;return`<div class="finance-sub-item${on?" on":""}"><div><b>${esc(ww?.name||"Вид работы")}</b><small>${esc(ww?.code||"")}</small><small>по договору ${fmt(x.volume)} ${esc(ww?.unit||"")} · выполнено ранее ${fmt(Math.round(dv*1000)/1000)}</small></div><span>${money(x.price)}</span><span class="finance-unit-in"><input data-sv="${i}" inputmode="decimal" placeholder="0" value="${on?String(it.volume).replace(".",","):""}"><em>${esc(ww?.unit||"")}</em></span><b data-svs="${i}" data-sum>${on?money(num(it.volume)*num(x.price)):"—"}</b></div>`}).join("")+`<div class="finance-sub-itotal finance-vol-total"><span>Итого к оплате, тг — считается само, можно поправить</span><input name="amount" inputmode="decimal" placeholder="0" value="${v?grpNum(v.amount):""}"></div>`;
    box.querySelectorAll("[data-sv]").forEach(q=>q.oninput=sumUp);vd.showModal();fmtAll(vd)};
   document.querySelectorAll("[data-sub-vol]").forEach(b=>b.onclick=()=>{const r=subs().find(x=>String(x.id)===b.dataset.subVol);if(r)openVol(r,null)});
   document.querySelectorAll("[data-vol-delete]").forEach(b=>b.onclick=async()=>{const v=finance().find(x=>String(x.id)===b.dataset.volDelete);if(!v||!await irConfirm(`Удалить выполненный объём от ${dmy(v.date)} на ${money(v.amount)}?`))return;await api.remove(v.id);await reload();draw()});
   document.querySelectorAll("[data-vol-edit]").forEach(a=>a.onclick=e=>{e.preventDefault();const v=finance().find(x=>String(x.id)===a.dataset.volEdit),r=v&&subs().find(x=>orgKey(x.name)===orgKey(v.sub));if(r)openVol(r,v)});
   document.getElementById("financeVolX").onclick=document.getElementById("financeVolCancel").onclick=()=>vd.close();
   document.getElementById("financeVolDel").onclick=async()=>{const id=vf.elements.id.value;if(!id||!await irConfirm("Удалить запись выполненного объёма?"))return;await api.remove(id);await reload();vd.close();draw()};
   vf.onsubmit=async e=>{e.preventDefault();ve.hidden=true;const out=[];box.querySelectorAll("[data-sv]").forEach(q=>{const i=num(q.dataset.sv),vv=num(q.value),x=items[i];if(x&&vv>0)out.push({i,work_type_id:x.work_type_id,volume:vv,price:num(x.price),amount:Math.round(vv*num(x.price)*100)/100})});
    const amount=num(vf.elements.amount.value);if(!vf.elements.date.value){ve.textContent="Укажите дату.";ve.hidden=false;return}if(!out.length&&!(amount>0)){ve.textContent="Укажите объём или сумму.";ve.hidden=false;return}
    await save(vf.elements.id.value,{record_type:"finance_sub_vol",title:"Выполнено — "+vf.elements.sub.value,data:{sub:vf.elements.sub.value,date:vf.elements.date.value,items:out,amount:amount>0?amount:out.reduce((s,x)=>s+x.amount,0),note:String(vf.elements.note.value||"").trim()}});await reload();vd.close();draw()}}
  document.querySelectorAll("[data-sub-delete]").forEach(b=>b.onclick=async()=>{const x=subs().find(r=>String(r.id)===b.dataset.subDelete);if(!x||!await irConfirm(`Удалить договор с «${x.name}»? Оплаты в расходах останутся.`))return;await api.remove(x.id);await reload();draw()});
  document.getElementById("financeSubX").onclick=document.getElementById("financeSubCancel").onclick=()=>dlg.close();
  f.onsubmit=async e=>{e.preventDefault();const name=String(f.elements.name.value||"").trim();if(!name){err.textContent="Укажите организацию.";err.hidden=false;return}
   const id=f.elements.id.value;if(subs().some(x=>String(x.id)!==String(id)&&orgKey(x.name)===orgKey(name))){err.textContent="Такой субподрядчик уже есть.";err.hidden=false;return}
   const items=rowsEl().map(r=>{const pr=num(r.querySelector('[name="price"]').value),vi=r.querySelector('[name="volume"]'),v=String(vi.value||"").trim();return{work_type_id:r.dataset.wid,price:pr,volume:v===""?num(vi.placeholder):num(v)}}).filter(x=>x.price>0);
   const number=String(f.elements.ctr_number.value||"").trim(),data={name,items,doc:f.elements.doc.value,amount:items.reduce((s,x)=>s+x.price*x.volume,0)};if(number)data.contract={number,date:f.elements.ctr_date.value||""};
   await save(id,{record_type:"finance_sub",title:name,data});await reload();dlg.close();draw()};
 }
 const workerList=()=>Array.isArray(workersData?.list)?workersData.list:[];
 const fvLock=`<i class="finance-lock-ico" title="Сохранено — изменить можно только значком «Редактировать»"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg></i>`;
 const fvActs=(e,d)=>canEdit()?`<div class="finance-acts">${fvLock}<button type="button" class="fi" title="Редактировать" ${e}>${irFinIco.edit}</button><button type="button" class="fi danger" title="Удалить" ${d}>${irFinIco.del}</button></div>`:"<div></div>";
 const fvBar=(p,c)=>`<i class="finance-mbar"><i style="width:${Math.max(0,Math.min(100,num(p))).toFixed(1)}%${c?";background:"+c:""}"></i></i>`;
 const CAT_COL={salary:"#7a5cc8",subcontract:"#2a6fdb",equipment:"#c9772b",materials:"#5b8c2a",travel:"#b8509a",transport:"#1d9a8a",rent:"#8a6d3b",fuel:"#d0453a",ppe:"#e0a23a",certs:"#4b7fa8",other:"#8a99a4"};
 const fvPct=(a,b)=>b>0?Math.round(a/b*100)+"%":"0%";
 function expensesTable(){
  const all=expenses(),list=expFilter==="all"?all:all.filter(x=>x.category===expFilter),by={};for(const e of all)by[e.category]=(by[e.category]||0)+num(e.amount);
  const total=all.reduce((s,e)=>s+num(e.amount),0),noDocs=all.filter(e=>e.category!=="salary"&&T.docOf(e)==="none").reduce((s,e)=>s+num(e.amount),0),cats=Object.keys(CATS).filter(k=>by[k]>0).sort((a,b)=>by[b]-by[a]),col=k=>CAT_COL[k]||CAT_COL.other;
  const bar=total>0?`<div class="fv-bar">${cats.map(k=>`<i style="width:${(by[k]/total*100).toFixed(2)}%;background:${col(k)}" title="${CATS[k]} · ${money(by[k])}"></i>`).join("")}</div>`:"";
  const chips=`<div class="finance-chips fv1"><button type="button" data-exp-filter="all" class="${expFilter==="all"?"on":""}">Все · ${money(total)}</button>${cats.map(k=>`<button type="button" data-exp-filter="${k}" class="${expFilter===k?"on":""}"><i class="fv-dot" style="background:${col(k)}"></i>${CATS[k]} · ${money(by[k])} · ${fvPct(by[k],total)}</button>`).join("")}</div>`;
  const rows=list.map(e=>{const sal=e.category==="salary",sp=sal?T.salaryParts(e,tax):null,s=sp?sp.s:null,eq=e.category==="equipment";
   const what=[esc(e.who||e.worker||"—"),eq&&e.operator?"крановщик: "+esc(e.operator):"",eq&&num(e.qty)?fmt(e.qty)+" ч × "+money(e.rate):"",(()=>{const l=[...arr(e.ppe),...arr(e.certs)];if(!l.length)return"";const n=new Set(l.map(x=>x.worker).filter(Boolean)).size,q=l.reduce((t,x)=>t+(num(x.qty)||1),0);return(n?n+" чел. · ":"")+(e.category==="certs"?q+" удостов.":q+" шт.")})(),(()=>{const m=new Map();for(const x of [...arr(e.ppe),...arr(e.certs)])if(x.sub)m.set(x.sub,(m.get(x.sub)||0)+num(x.price)*(num(x.qty)||1));if(e.charge_sub&&!arr(e.ppe).length&&!arr(e.certs).length)m.set(e.charge_sub,num(e.charge_amount)>0?Math.min(num(e.charge_amount),num(e.amount)):num(e.amount));return[...m].map(([k,v])=>`за счёт «${esc(k)}» ${money(v)}`).join(" · ")})(),e.note?esc(e.note):""].filter(Boolean);
   const d=sal?"":T.docOf(e),doc=sal?`<span class="fv-tag sal">зарплата</span><small>налоги +${money(s.employer+s.held)}</small>`:{vat:`<span class="fv-tag ok">с НДС</span>${T.vatOn(tax)?`<small>НДС ${money(num(e.amount)*tax.vat/(100+tax.vat))}</small>`:""}`,our:`<span class="fv-tag ok">ИП на ОУР</span>`,simple:`<span class="fv-tag mid">ИП упрощёнка</span><small>не в зачёт КПН</small>`,none:`<span class="fv-tag no">без документов</span><small>не в зачёт КПН</small>`}[d]||"";
   return`<div class="finance-exp-row fv1"><div><span>Дата</span><b>${sal?monthText(e.month):dmy(e.date)}</b></div><div><span>Статья</span><b><i class="fv-dot" style="background:${col(e.category)}"></i>${CATS[e.category]||"Прочие"}</b></div><div><span>Кому / что</span><b>${what[0]}</b>${what.length>1?`<small>${what.slice(1).join(" · ")}</small>`:""}</div><div><span>Сумма</span><b>${money(e.amount)}</b>${sal?`<small>${sp.cash>0?`официально ${money(sp.gross)} · неофициально ${money(sp.cash)} · `:""}на руки ${money(sp.net)}</small>`:""}</div><div><span>Документы</span>${doc}</div>${fvActs(`data-exp-edit="${e.id}"`,`data-exp-delete="${e.id}"`)}</div>`}).join("");
  return`<section class="finance-card finance-expenses"><div class="finance-card-head"><div><h2>Расходы</h2><p>${all.length?`Всего ${money(total)} · с документами ${money(total-noDocs)} · без документов ${money(noDocs)}`:"Зарплата по месяцам, субподрядчики, техника и крановщики, материалы и прочее"}</p></div>${canEdit()?'<button type="button" id="financeAddExp">＋ Добавить расход</button>':""}</div>${bar}${all.length?chips:""}<div class="finance-exp-head fv1"><span>Дата / месяц</span><span>Статья</span><span>Кому / что</span><span>Сумма</span><span>Документы</span><span></span></div><div class="finance-exp-list">${rows||'<div class="finance-empty">Расходы пока не добавлены</div>'}</div></section>`
 }
 function taxCard(t){
  const vat=T.vatOn(tax),simple=tax.regime==="simple",wk=t.held+t.employer,max=Math.max(1,...t.months.map(r=>Math.max(num(r.revenue),num(r.expenses)+num(r.salary))));
  const tiles=`<div class="finance-tax-total fv1${vat?"":" novat"}"><div class="bad"><span>Всего налогов</span><b class="neg">${money(t.taxes)}</b><small>${[vat?"НДС":"",simple?"упрощёнка":"КПН","по работникам"].filter(Boolean).join(" + ")}</small></div>${vat?`<div><span>НДС ${fmt(tax.vat)}% к уплате</span><b>${money(t.vat_pay)}</b><small>начислено ${money(t.vat_out)} − в зачёт ${money(t.vat_in)}</small></div>`:""}<div><span>${simple?"Упрощённая декларация "+fmt(tax.simple)+"%":"КПН "+fmt(tax.cit)+"% (оценка)"}</span><b>${money(t.income_tax)}</b><small>${simple?"с дохода":`с базы ${money(Math.max(0,t.cit_base))}`+(t.nodeduct>0?` · +${money(t.nodeduct)} не в зачёт`:"")}</small></div><div><span>Налоги по работникам</span><b>${money(wk)}</b><small>${wk>0||t.cash>0?`ИПН, ОПВ, ВОСМС ${money(t.held)} · ОПВР, СО, ООСМС, соцналог ${money(t.employer)}${t.cash>0?` · неофициально ${money(t.cash)} — без налогов`:""}`:"нет зарплат в расходах"}</small></div></div>`;
  let sr=0,se=0;
  const rows=t.months.map(r=>{const ex=num(r.expenses)+num(r.salary);sr+=num(r.revenue);se+=ex;return`<div class="finance-tax-row fv1"><div><span>Месяц</span><b>${monthText(r.month)}</b></div><div><span>Доходы</span><b>${money(r.revenue)}</b>${fvBar(num(r.revenue)/max*100,"#2a6fdb")}</div><div><span>Расходы</span><b>${money(ex)}</b>${fvBar(ex/max*100,"#e0a23a")}</div>${vat?`<div><span>НДС к уплате</span><b class="${r.vat_pay<0?"green":""}">${money(r.vat_pay)}</b><small>${money(r.vat_out)} − ${money(r.vat_in)}${r.vat_pay<0?" · в зачёт":""}</small></div>`:""}<div><span>Налоги по работникам</span><b>${money(r.held+r.employer)}</b>${r.held+r.employer>0?`<small>удержано ${money(r.held)} · работодатель ${money(r.employer)}</small>`:""}</div></div>`}).join("");
  const tot=t.months.length?`<div class="finance-tax-row fv1 tot"><div><span>Месяц</span><b>Итого</b></div><div><span>Доходы</span><b>${money(sr)}</b></div><div><span>Расходы</span><b>${money(se)}</b></div>${vat?`<div><span>НДС к уплате</span><b>${money(t.vat_pay)}</b></div>`:""}<div><span>Налоги по работникам</span><b>${money(wk)}</b></div></div>`:"";
  return`<section class="finance-card finance-taxes"><div class="finance-card-head"><div><h2>Налоги</h2><p>${esc(T.REGIMES[tax.regime])}${vat?" · НДС "+fmt(tax.vat)+"%":""}${simple?"":" · КПН "+fmt(tax.cit)+"%"}. Считаются сами; ставки — «Профиль компании → Налоги»</p></div></div>${tiles}<div class="finance-tax-head fv1 ${vat?"":"novat"}"><span>Месяц</span><span>Доходы</span><span>Расходы</span>${vat?"<span>НДС к уплате</span>":""}<span>Налоги по работникам</span></div><div class="finance-tax-list ${vat?"":"novat"}">${rows?rows+tot:'<div class="finance-empty">Нет закрытых документов и расходов</div>'}</div></section>`
 }
 function expDialog(){if(!canEdit())return"";return`<dialog id="financeExpDialog" class="finance-dialog finance-exp-dialog"><form id="financeExpForm" novalidate><input type="hidden" name="id"><div class="finance-form-head"><div><h2 id="financeExpTitle">Добавить расход</h2><p>Выберите статью расхода</p></div><button type="button" class="finance-x" id="financeExpX">×</button></div><datalist id="financeWorkers"></datalist><datalist id="financeSubs"></datalist><datalist id="financePast"></datalist><div class="finance-rate-grid"><label>Статья<select name="category">${Object.entries(CATS).map(([k,v])=>`<option value="${k}">${v}</option>`).join("")}</select></label><label data-f="date">Дата<input type="date" name="date"></label><label data-f="month">Месяц<span class="finance-month"><select data-mm>${MONTHS.map((m,i)=>`<option value="${String(i+1).padStart(2,"0")}">${m[0].toUpperCase()+m.slice(1)}</option>`).join("")}</select><select data-yy>${Array.from({length:9},(_,i)=>new Date().getFullYear()-5+i).map(y=>`<option value="${y}">${y}</option>`).join("")}</select></span><input type="hidden" name="month"></label><label data-f="workerpick" class="finance-rate-work">Работник<select name="workerpick"></select></label><label data-f="subpick" class="finance-rate-work">Субподрядчик<select name="subpick" id="financeExpSub"></select><small class="finance-sub-info" id="financeExpSubInfo"></small></label><label data-f="who" class="finance-rate-work"><em id="financeExpWho">Кому</em><input name="who" list="" placeholder=""></label><label data-f="operator">Крановщик<input name="operator" list="financeWorkers" placeholder="ФИО"></label><label data-f="qty">Часов (смен)<input name="qty" inputmode="decimal" placeholder="0"></label><label data-f="rate">Ставка за час, тг<input name="rate" inputmode="decimal" placeholder="0"></label><div data-f="ppe" class="finance-rate-work finance-ppe"><div id="financePpeList"></div><div class="finance-ppe-bar"><button type="button" id="financePpeAddW">＋ Работник</button><label id="financePpeUntilL">Действует до<input type="date" id="financePpeUntil"></label><span class="finance-ppe-grand">Итого <b id="financePpeGrand">—</b></span></div><datalist id="financePpeItems"></datalist></div><div data-f="salflags" class="finance-rate-work finance-checks"><label class="finance-check"><input type="checkbox" name="on_hand"> Сумма на руки — налоги сверху</label><label class="finance-check"><input type="checkbox" name="unofficial"> Часть неофициально</label><label class="finance-check"><input type="checkbox" name="deduct" checked> Вычет ${fmt(tax.deduction_mrp)} МРП</label></div><label><em id="financeExpAmountL">Сумма, тг</em><input name="amount" inputmode="decimal" placeholder="0"></label><label data-f="official"><em id="financeExpOffL">Из них официально, тг</em><input name="official" inputmode="decimal" placeholder="0"></label><label data-f="vat" class="finance-rate-work">Документы<select name="doc">${Object.entries(T.DOCS).map(([k,v])=>`<option value="${k}">${v}</option>`).join("")}</select></label><label data-f="charge" class="finance-rate-work">За счёт субподрядчика<select name="charge_sub"></select></label><label data-f="chargeamt">Удержать с него, тг<input name="charge_amount" inputmode="decimal" placeholder="вся сумма"></label><label data-f="note" class="finance-rate-work">Примечание<input name="note" placeholder="Договор, счёт, что именно"></label><div class="finance-rate-sum" id="financeExpCalc"></div></div><div class="finance-form-error" id="financeExpError" hidden></div><div class="actions"><button type="button" id="financeExpCancel">Отмена</button><button type="submit" class="primary">Сохранить</button></div></form></dialog>`}
 function bindExpenses(){
  document.querySelectorAll("[data-exp-filter]").forEach(b=>b.onclick=()=>{expFilter=b.dataset.expFilter;draw()});
  if(!canEdit())return;
  const dlg=document.getElementById("financeExpDialog"),f=document.getElementById("financeExpForm"),err=document.getElementById("financeExpError"),E=f.elements;
  document.getElementById("financeSubs").innerHTML=subs().map(r=>`<option value="${esc(r.name)}">${esc(r.subject||"")}</option>`).join("");document.getElementById("financeWorkers").innerHTML=workerList().map(w=>`<option value="${esc(w.name)}">${esc(w.position||"")}</option>`).join("");
  const show=()=>{const c=E.category.value,sal=c==="salary",eq=c==="equipment",pick=c==="subcontract"&&subs().length>0,wp=sal&&workerList().length>0,vis={workerpick:wp,subpick:pick,date:!sal,month:sal,who:wp?E.workerpick.value==="":!pick||E.subpick.value==="",operator:eq,qty:eq,rate:eq,vat:!sal,note:!sal,charge:!sal&&c!=="subcontract"&&c!=="ppe"&&c!=="certs"&&subs().length>0,chargeamt:!sal&&c!=="subcontract"&&c!=="ppe"&&c!=="certs"&&subs().length>0&&!!E.charge_sub.value,ppe:c==="ppe"||c==="certs",salflags:sal,official:sal&&E.unofficial.checked};
   f.querySelectorAll("[data-f]").forEach(l=>l.hidden=!vis[l.dataset.f]);document.getElementById("financeExpWho").textContent=WHO[c]||"Кому";E.who.setAttribute("list","");pastFill();E.who.placeholder=sal?"ФИО — из списка «Работники» или вручную":eq?"Например: автокран 25 т":"";
   document.getElementById("financeExpAmountL").textContent=sal?(E.on_hand.checked?"На руки за месяц, тг":"Начислено за месяц, тг"):"Сумма, тг";document.getElementById("financeExpOffL").textContent=E.on_hand.checked?"Из них официально на руки, тг":"Из них официально начислено, тг";E.amount.readOnly=eq;calcShow()};
  const calcShow=()=>{const c=E.category.value,box=document.getElementById("financeExpCalc");if(c==="equipment")E.amount.value=grpNum(num(E.qty.value)*num(E.rate.value)||"");
   if(c==="salary"){const sp=T.salaryParts({entered:num(E.amount.value),on_hand:E.on_hand.checked,unofficial:E.unofficial.checked,official:num(E.official.value),no_deduct:!E.deduct.checked},tax),s=sp.s;box.innerHTML=`<span>${sp.cash>0?`Официально начислено ${money(sp.gross)} · неофициально ${money(sp.cash)} — без налогов, в КПН не идёт<br>`:E.on_hand.checked?`Начислено ${money(sp.gross)}<br>`:""}${sp.cash>0?"Официально на руки":"На руки"} ${money(s.net)} · удержано ${money(s.held)} (ИПН ${money(s.ipn)}${s.ded?` с вычетом ${money(s.ded)}`:" без вычета"}, ОПВ ${money(s.opv)}, ВОСМС ${money(s.vosms)})<br>Сверху работодатель ${money(s.employer)} (ОПВР ${money(s.opvr)}, СО ${money(s.so)}, ООСМС ${money(s.oosms)}, соцналог ${money(s.sn)})</span><b>${money(s.cost+sp.cash)}</b>`}
   else box.innerHTML=`<span>${E.doc.value==="vat"&&T.vatOn(tax)?"в т.ч. НДС "+money(num(E.amount.value)*tax.vat/(100+tax.vat)):"Сумма расхода"}</span><b>${money(E.amount.value)}</b>`};
  // при статье «Субподрядчики» — выбор из «Расчётов с субподрядчиками» и сразу договор, сумма, оплачено, осталось (инженер 02.12.2026)
  const subInfo=()=>{const r=subs().find(x=>String(x.id)===E.subpick.value),box=document.getElementById("financeExpSubInfo");if(!r){box.textContent="";return}
   const paid=subPays(r.name).filter(e=>String(e.id)!==String(E.id.value)).reduce((s,e)=>s+num(e.amount),0),amt=subAmount(r);
   box.textContent=[r.contract?.number?`Договор № ${r.contract.number}${r.contract.date?" от "+dmy(r.contract.date):""}`:"",amt?`по договору ${money(amt)}`:"",`оплачено ${money(paid)}`,amt?`осталось ${money(Math.max(0,amt-paid))}`:""].filter(Boolean).join(" · ")};
  let autoWho="";
  const subSel=who=>{E.subpick.innerHTML=subs().map(r=>`<option value="${esc(r.id)}">${esc(r.name)}</option>`).join("")+'<option value="">Другая организация — вписать</option>';const r=subs().find(x=>orgKey(x.name)===orgKey(who));E.subpick.value=r?String(r.id):who?"":(subs()[0]?String(subs()[0].id):"");if(r||!who){E.who.value=r?r.name:(subs()[0]?.name||"");autoWho=E.who.value}const rr=r||(!who?subs()[0]:null);if(rr&&T.DOCS[rr.doc]&&!E.id.value)E.doc.value=rr.doc;subInfo()};
  E.subpick.onchange=()=>{const r=subs().find(x=>String(x.id)===E.subpick.value);E.who.value=r?r.name:"";autoWho=E.who.value;if(r&&T.DOCS[r.doc])E.doc.value=r.doc;subInfo();show();if(!r)E.who.focus()};
  const mm=f.querySelector("[data-mm]"),yy=f.querySelector("[data-yy]");
  const monthPut=()=>{const m=/^(\d{4})-(\d{2})/.exec(E.month.value||"");if(!m)return;if(![...yy.options].some(o=>o.value===m[1]))yy.insertAdjacentHTML("beforeend",`<option value="${m[1]}">${m[1]}</option>`);yy.value=m[1];mm.value=m[2]};
  const workerSel=who=>{const list=workerList();E.workerpick.innerHTML=list.map(w=>`<option value="${esc(w.name)}">${esc(w.name)}${w.position?" — "+esc(w.position):""}</option>`).join("")+'<option value="">Другой — вписать</option>';const hit=list.find(w=>String(w.name||"").trim().toLowerCase()===String(who||"").trim().toLowerCase());E.workerpick.value=hit?hit.name:who?"":(list[0]?.name||"");if(hit||!who){E.who.value=E.workerpick.value;autoWho=E.who.value}};
  E.workerpick.onchange=()=>{E.who.value=E.workerpick.value;autoWho=E.who.value;show();if(!E.workerpick.value)E.who.focus()};
  mm.onchange=yy.onchange=()=>{E.month.value=yy.value+"-"+mm.value};
  const PPE=["Костюм рабочий","Куртка утеплённая","Брюки рабочие","Комбинезон","Жилет сигнальный","Каска","Подшлемник","Перчатки","Рукавицы","Ботинки","Сапоги","Очки защитные","Щиток сварщика","Костюм сварщика","Пояс страховочный","Привязь страховочная","Респиратор","Беруши"];
  const CERT_KINDS=["Электросварщик (НАКС)","Стропальщик","Монтажник стальных конструкций","Машинист крана (крановщик)","Газорезчик","Работы на высоте","Электробезопасность","Пожарно-технический минимум","Охрана труда","Промышленная безопасность","Водитель погрузчика"];
  let ppeExtra={who:[],items:[]};const $=id=>document.getElementById(id);
  const ppeWorkers=()=>{const own=workerList().filter(w=>arr(w.objects).map(String).includes(oid)),ws=own.length?own:workerList();return[...ws.map(w=>({value:w.name,label:w.name+(w.position?" — "+w.position:"")})),...ppeExtra.who.filter(n=>!ws.some(w=>w.name===n)).map(n=>({value:n,label:n}))]};
  const ppeBase=()=>{const cert=E.category.value==="certs",key=cert?"certs":"ppe";const base=cert?[...CERT_KINDS,...arr(workersData?.kinds).map(String),...workerList().flatMap(w=>arr(w.certs).map(c=>String(c.kind||"").trim()))]:[...PPE,...arr(workersData?.ppe_items).map(String),...workerList().flatMap(w=>arr(w.ppe).map(x=>String(x.item||"").trim()))];
   return[...new Set([...base,...[...expenses(),...(past||[])].flatMap(e=>arr(e[key]).map(x=>String(x.item||"").trim())),...ppeExtra.items].filter(v=>v&&v!=="Квалификационное удостоверение"))]};
  const ppeChecked=id=>new Set([...$(id).querySelectorAll("input:checked")].map(i=>i.value));
  const chips=(id,vals,sel,empty)=>{$(id).innerHTML=vals.map(v=>`<label class="finance-chip"><input type="checkbox" value="${esc(v.value)}"${sel.has(v.value)?" checked":""}><span>${esc(v.label)}</span></label>`).join("")||`<span class="finance-chips-empty">${empty}</span>`};
  const lastPrice=it=>{const key=E.category.value==="certs"?"certs":"ppe";let best=null;for(const e of [...expenses(),...(past||[])])for(const x of arr(e[key]))if(x.item===it&&num(x.price)>0&&(!best||String(e.date||"")>best.d))best={d:String(e.date||""),p:num(x.price)};return best?.p||num((workersData||{})[key==="certs"?"cert_prices":"ppe_prices"]?.[it])||""};
  let ppeG=[];const ppeEmpty=()=>({item:"",qty:"",price:""});
  const ppeFree=()=>{const used=new Set(ppeG.map(g=>g.w).filter(Boolean));return ppeWorkers().find(w=>!used.has(w.value))?.value||""};
  const ppeTotal=()=>{const cert=E.category.value==="certs";let t=0,any=false;
   $("financePpeList").querySelectorAll(".finance-ppe-g").forEach(el=>{const g=ppeG[+el.dataset.g];let gt=0;el.querySelectorAll(".finance-ppe-price").forEach(r=>{const x=g.rows[+r.dataset.r],p=num(x.price),q=cert?1:num(x.qty)||1,sub=p*q;if(p>0)any=true;gt+=sub;r.querySelector("b").textContent=p>0?money(sub):"—"});t+=gt;el.querySelector(".finance-ppe-gh b").textContent=gt>0?money(gt):"—"});
   $("financePpeGrand").textContent=any?money(t):"—";if(any){E.amount.value=grpNum(t);calcShow()}};
  const ppeRender=()=>{const cert=E.category.value==="certs",ws=ppeWorkers(),what=cert?"Удостоверение":"Что выдано";
   $("financePpeUntilL").hidden=!cert;$("financePpeAddW").textContent="＋ Работник";
   $("financePpeItems").innerHTML=ppeBase().map(v=>`<option value="${esc(v)}"></option>`).join("");
   $("financePpeList").innerHTML=ppeG.map((g,gi)=>{const opts=[...ws,...(g.w&&!ws.some(w=>w.value===g.w)?[{value:g.w,label:g.w}]:[])];
    return`<div class="finance-ppe-g" data-g="${gi}"><div class="finance-ppe-gh"><select data-w><option value="">— выберите работника —</option>${opts.map(w=>`<option value="${esc(w.value)}"${w.value===g.w?" selected":""}>${esc(w.label)}</option>`).join("")}</select>${subs().length?`<select data-sub title="Чей счёт"><option value="">За наш счёт</option>${[...subs().map(r=>r.name),...(g.sub&&!subs().some(r=>r.name===g.sub)?[g.sub]:[])].map(n=>`<option value="${esc(n)}"${n===g.sub?" selected":""}>За счёт «${esc(n)}»</option>`).join("")}</select>`:""}<b>—</b><button type="button" class="finance-ppe-del" data-delg title="Убрать работника">×</button></div>
    <div class="finance-ppe-phead${cert?" cert":""}"><span>${what}</span>${cert?"":"<span>Кол-во</span>"}<span>Цена за 1 шт.</span><span>Сумма</span><span></span></div>`+g.rows.map((x,ri)=>`<div class="finance-ppe-price${cert?" cert":""}" data-r="${ri}"><input data-item list="financePpeItems" placeholder="Выберите или впишите" value="${esc(x.item)}">${cert?"":`<input data-qty inputmode="decimal" placeholder="1" value="${esc(x.qty)}">`}<input data-price inputmode="decimal" placeholder="0" value="${esc(x.price)}"><b>—</b><button type="button" class="finance-ppe-del" data-delr title="Убрать строку">×</button></div>`).join("")+
    `<div class="finance-ppe-gf"><button type="button" data-addr>＋ ${cert?"Удостоверение":"Вещь"}</button>${gi>0?'<button type="button" data-copy>Как у предыдущего</button>':""}</div></div>`}).join("")||`<div class="finance-chips-empty">Нажмите «＋ Работник» и выберите человека</div>`;
   ppeTotal()};
  const ppeAt=e=>{const g=e.target.closest(".finance-ppe-g"),r=e.target.closest(".finance-ppe-price");return{g:g?ppeG[+g.dataset.g]:null,gi:g?+g.dataset.g:-1,x:g&&r?ppeG[+g.dataset.g].rows[+r.dataset.r]:null,ri:r?+r.dataset.r:-1}};
  $("financePpeList").oninput=e=>{const {x}=ppeAt(e);if(!x)return;const t=e.target;if(t.matches("[data-item]"))x.item=t.value;else if(t.matches("[data-qty]"))x.qty=t.value;else if(t.matches("[data-price]"))x.price=t.value;else return;ppeTotal()};
  $("financePpeList").onchange=e=>{const {g,x}=ppeAt(e),t=e.target;if(t.matches("[data-w]")&&g){g.w=t.value;return}if(t.matches("[data-sub]")&&g){g.sub=t.value;return}
   if(t.matches("[data-item]")&&x){x.item=String(t.value||"").trim();if(!num(x.price)){const lp=lastPrice(x.item);if(lp){x.price=grpNum(lp);t.closest(".finance-ppe-price").querySelector("[data-price]").value=x.price}}ppeTotal()}};
  $("financePpeList").onclick=e=>{const {g,gi,ri}=ppeAt(e),t=e.target.closest("button");if(!t||!g)return;
   if(t.matches("[data-delg]"))ppeG.splice(gi,1);else if(t.matches("[data-delr]")){g.rows.splice(ri,1);if(!g.rows.length)g.rows.push(ppeEmpty())}
   else if(t.matches("[data-addr]"))g.rows.push(ppeEmpty());else if(t.matches("[data-copy]")){g.rows=ppeG[gi-1].rows.filter(x=>x.item).map(x=>({...x}));g.sub=ppeG[gi-1].sub||""}else return;
   ppeRender();if(t.matches("[data-addr]")){const l=$("financePpeList").querySelectorAll(`.finance-ppe-g[data-g="${gi}"] [data-item]`);l[l.length-1]?.focus()}};
  $("financePpeAddW").onclick=()=>{ppeG.push({w:ppeFree(),rows:[ppeEmpty()]});ppeRender()};
  const ppeItems=()=>ppeRender();
  const ppeSet=list=>{const l=arr(list);ppeG=[];for(const x of l){const w=String(x.worker||"");const sb=String(x.sub||"");let g=ppeG.find(g=>g.w===w&&(g.sub||"")===sb);if(!g)ppeG.push(g={w,sub:sb,rows:[]});g.rows.push({item:String(x.item||""),qty:num(x.qty)>1?grpNum(x.qty):"",price:num(x.price)>0?grpNum(x.price):""})}
   if(!ppeG.length)ppeG.push({w:ppeFree(),rows:[ppeEmpty()]});$("financePpeUntil").value=l[0]?.until||"";ppeRender()};
  const ppeGet=()=>{const cert=E.category.value==="certs",until=cert?$("financePpeUntil").value||"":"";
   return ppeG.flatMap(g=>g.rows.filter(x=>String(x.item||"").trim()).map(x=>({worker:g.w,item:String(x.item).trim(),qty:cert?1:num(x.qty)||1,until,price:num(x.price),...(g.sub?{sub:g.sub}:{})})))};
  let past=null;
  const pastLoad=async()=>{if(past)return past;const out=[];const objs=await irProject.data.objects.list().catch(()=>[]);
   for(const o of objs||[]){if(String(o.id)===String(oid))continue;const rows=await irProject.data.forObject(String(o.id)).section("finance").list().catch(()=>[]);if(!rows?.length)continue;
    for(const r of await window.irFinanceKey.open(rows).catch(()=>[]))if(r.record_type==="finance_expense"&&r.data?.who)out.push({...r.data,id:r.id})}
   past=out;return past};
  const pastFor=c=>{const map=new Map();for(const e of [...expenses(),...(past||[])]){if(e.category!==c||c==="salary")continue;const k=String(e.who||"").trim();if(!k)continue;const key=k.toLowerCase(),m=map.get(key)||{name:k,n:0,doc:T.docOf(e)};m.n++;map.set(key,m)}return[...map.values()].sort((a,b)=>b.n-a.n||a.name.localeCompare(b.name,"ru"))};
  const pastFill=()=>{const c=E.category.value,dl=document.getElementById("financePast"),list=pastFor(c);dl.innerHTML=list.map(x=>`<option value="${esc(x.name)}"></option>`).join("");
   if(c!=="salary"&&c!=="subcontract"||c==="subcontract"&&!subs().length)E.who.setAttribute("list",list.length?"financePast":"")};
  E.who.addEventListener("change",()=>{const c=E.category.value;if(c==="salary"||E.id.value)return;const hit=pastFor(c).find(x=>x.name.toLowerCase()===String(E.who.value||"").trim().toLowerCase());if(hit&&E.doc.querySelector(`option[value="${hit.doc}"]`)){E.doc.value=hit.doc;calcShow()}});
  ["amount","qty","rate","official"].forEach(k=>E[k].oninput=calcShow);E.on_hand.onchange=E.unofficial.onchange=show;E.charge_sub.onchange=show;E.deduct.onchange=calcShow;E.doc.onchange=calcShow;const docDef=c=>T.vatOn(tax)&&["subcontract","equipment","materials","fuel","rent","ppe","transport"].includes(c)?"vat":"our";E.category.onchange=()=>{if(!E.id.value&&autoWho&&E.who.value===autoWho)E.who.value="";autoWho="";if(!E.id.value)E.doc.value=docDef(E.category.value);if(E.category.value==="subcontract")subSel(E.who.value);if(E.category.value==="salary")workerSel(E.who.value);if(["ppe","certs"].includes(E.category.value))ppeItems();show()};
  const open=(x,pre)=>{f.reset();err.hidden=true;E.id.value=x?.id||"";E.category.value=x?.category||pre?.category||(expFilter!=="all"?expFilter:"salary");const today=new Date().toISOString();E.date.value=x?.date||today.slice(0,10);E.month.value=x?.month||today.slice(0,7);monthPut();E.who.value=x?.who||pre?.who||"";E.operator.value=x?.operator||"";E.qty.value=x?.qty??"";E.rate.value=x?.rate??"";E.amount.value=x?.entered??x?.amount??"";E.on_hand.checked=!!x?.on_hand;E.unofficial.checked=!!x?.unofficial;E.deduct.checked=x?.no_deduct!==true;E.official.value=x?.official??"";E.note.value=x?.note||"";E.charge_sub.innerHTML='<option value="">Нет — наш расход</option>'+subs().map(r=>`<option value="${esc(r.name)}">${esc(r.name)}</option>`).join("")+(x?.charge_sub&&!subs().some(r=>orgKey(r.name)===orgKey(x.charge_sub))?`<option value="${esc(x.charge_sub)}">${esc(x.charge_sub)}</option>`:"");E.charge_sub.value=x?.charge_sub||"";E.charge_amount.value=num(x?.charge_amount)>0?grpNum(x.charge_amount):"";ppeSet(x?.category==="certs"?x?.certs:x?.ppe);E.doc.value=x?T.docOf(x):docDef(E.category.value);if(E.category.value==="subcontract")subSel(E.who.value);if(E.category.value==="salary")workerSel(E.who.value);document.getElementById("financeExpTitle").textContent=x?"Изменить расход":"Добавить расход";show();pastLoad().then(()=>{if(dlg.open)pastFill()}).catch(()=>{});(dlg.showModal(),fmtAll(dlg))};
  openExp=open;document.getElementById("financeAddExp").onclick=()=>open(null);
  document.querySelectorAll("[data-exp-edit]").forEach(b=>b.onclick=()=>open(expenses().find(x=>String(x.id)===String(b.dataset.expEdit))));
  document.querySelectorAll("[data-exp-delete]").forEach(b=>b.onclick=async()=>{const x=expenses().find(e=>String(e.id)===String(b.dataset.expDelete));if(!x||!await irConfirm(`Удалить расход «${CATS[x.category]||""}» на ${money(x.amount)}?`))return;await api.remove(x.id);if(x.cert_key)try{const v=await window.irCompanyData.get("workers",true),list=arr(v?.list);let ch=false;for(const w of list){const n0=arr(w.certs).length+arr(w.ppe).length;w.certs=arr(w.certs).filter(c=>c.exp!==x.cert_key);w.ppe=arr(w.ppe).filter(c=>c.exp!==x.cert_key);if(w.certs.length+w.ppe.length!==n0)ch=true}if(ch){await window.irCompanyData.set("workers",{...v,list,at:new Date().toISOString()});workersData=await window.irCompanyData.get("workers").catch(()=>workersData)}}catch{}await reload();draw()});
  document.getElementById("financeExpX").onclick=document.getElementById("financeExpCancel").onclick=()=>dlg.close();
  f.onsubmit=async e=>{e.preventDefault();err.hidden=true;const c=E.category.value,sal=c==="salary",amount=num(E.amount.value),who=String(E.who.value||"").trim();
   const bad=t=>{err.textContent=t;err.hidden=false};
   if(sal&&!/^\d{4}-\d{2}$/.test(E.month.value))return bad("Укажите месяц.");if(!sal&&!E.date.value)return bad("Укажите дату.");if(!who)return bad(`Укажите: ${WHO[c]||"кому"}.`);if(amount<=0)return bad(c==="equipment"?"Укажите часы и ставку.":"Укажите сумму больше 0.");
   if(sal&&E.unofficial.checked&&num(E.official.value)>amount)return bad("Официальная часть больше всей суммы.");
   const w=sal?workerList().find(x=>String(x.name||"").trim().toLowerCase()===who.toLowerCase()):null;
   const data={category:c,who,amount,with_vat:!sal&&T.vatOn(tax)&&E.doc.value==="vat"};if(!sal)data.doc=E.doc.value;
   if(sal){const sp=T.salaryParts({entered:amount,on_hand:E.on_hand.checked,unofficial:E.unofficial.checked,official:num(E.official.value),no_deduct:!E.deduct.checked},tax);Object.assign(data,{no_deduct:!E.deduct.checked,entered:amount,on_hand:E.on_hand.checked,unofficial:E.unofficial.checked,official:E.unofficial.checked?num(E.official.value):amount,official_gross:sp.gross,cash:sp.cash,amount:sp.paid});data.month=E.month.value;data.worker_id=w?.id||"";data.position=w?.position||""}else{data.date=E.date.value;data.note=String(E.note.value||"").trim();if(!["subcontract","ppe","certs"].includes(c)&&E.charge_sub.value){data.charge_sub=E.charge_sub.value;if(num(E.charge_amount.value)>0)data.charge_amount=Math.min(num(E.charge_amount.value),amount)}}
   if(c==="ppe")data.ppe=ppeGet();if(c==="certs")data.certs=ppeGet();if(c==="ppe"||c==="certs"){data.cert_key=String(expenses().find(x=>String(x.id)===String(E.id.value))?.cert_key||("exp-"+Date.now().toString(36)+Math.random().toString(36).slice(2,6)))}if(c==="equipment"){data.operator=String(E.operator.value||"").trim();data.qty=num(E.qty.value);data.rate=num(E.rate.value)}
   await save(E.id.value,{record_type:"finance_expense",title:CATS[c],data});
   // оплаченные удостоверения — сразу в карточку работника («Работники»), правка расхода заменяет их же (инженер 02.12.2026 «в работники сразу будет уходить?»)
   if(c==="certs"||c==="ppe")try{const v=await window.irCompanyData.get("workers",true)||{},fld=c==="certs"?"kinds":"ppe_items",base=c==="certs"?CERT_KINDS:PPE,have=arr(v[fld]).map(String),add=[...new Set(data[c].map(x=>x.item))].filter(x=>x&&!base.includes(x)&&!have.includes(x));
    const pf=c==="certs"?"cert_prices":"ppe_prices",prices={...(v[pf]||{})};let pch=false;for(const x of data[c])if(num(x.price)>0&&prices[x.item]!==num(x.price)){prices[x.item]=num(x.price);pch=true}
    if(add.length||pch){await window.irCompanyData.set("workers",{...v,[fld]:[...have,...add],[pf]:prices});workersData=await window.irCompanyData.get("workers").catch(()=>workersData)}}catch{}
   if(c==="certs"||c==="ppe"||E.id.value){try{const v=await window.irCompanyData.get("workers",true),list=arr(v?.list),key=data.cert_key||String(expenses().find(x=>String(x.id)===String(E.id.value))?.cert_key||"");
    if(key&&list.length){let ch=false;for(const w of list){const before=arr(w.certs).length+arr(w.ppe).length;w.certs=arr(w.certs).filter(x=>x.exp!==key);w.ppe=arr(w.ppe).filter(x=>x.exp!==key);if(w.certs.length+w.ppe.length!==before)ch=true}
     if(c==="certs")for(const r of data.certs){const w=list.find(x=>String(x.name||"").trim().toLowerCase()===String(r.worker||"").trim().toLowerCase());if(!w)continue;w.certs=[...arr(w.certs),{id:"c"+Date.now().toString(36)+Math.random().toString(36).slice(2,6),kind:r.item,number:"",issuer:who,issued:data.date||"",until:r.until||"",exp:key}];ch=true}
     if(c==="ppe")for(const r of data.ppe){const w=list.find(x=>String(x.name||"").trim().toLowerCase()===String(r.worker||"").trim().toLowerCase());if(!w)continue;w.ppe=[...arr(w.ppe),{id:"p"+Date.now().toString(36)+Math.random().toString(36).slice(2,6),item:r.item,qty:r.qty||1,date:data.date||"",exp:key}];ch=true}
     if(ch){await window.irCompanyData.set("workers",{...v,list,at:new Date().toISOString()});workersData=await window.irCompanyData.get("workers").catch(()=>workersData)}}}catch{}}
   await reload();dlg.close();draw()};
 }
 const workTypes=()=>workRows.map(r=>{const d=r.data||{},id=String(r.id),unit=d.accounting_type==="service"||norm(d.unit)==="услуга"?"услуга":String(d.unit||""),service=unit==="услуга",marked=!service&&(d.has_marks===true||["installation","fabrication"].includes(d.work_category)||(!d.work_category&&d.has_marks!==false&&arr(markRows).some(m=>String(m.data?.work_type_id||"")===id))),workPlan=num(d.planned_volume??d.plan_volume),marksPlan=markRows.filter(m=>String(m.data?.work_type_id||"")===id).reduce((s,m)=>s+markTotal(m),0),plan=service?1:Math.max(workPlan,marksPlan);return{id,name:d.work_type||r.title||"Без названия",code:[d.project_code,d.project_code_2].map(x=>String(x||"").trim()).filter(Boolean).join(" / "),unit,service,marked,workPlan,marksPlan,plan}});
 const rateFor=id=>rateRows().find(r=>String(r.work_type_id||"")===String(id));
 const vol=w=>{const r=rateFor(w.id),v=num(r?.volume);return v>0?v:w.plan};
 const docItems=(excludeId="")=>documents().filter(d=>String(d.id)!==String(excludeId)).flatMap(d=>arr(d.items));
 const closedQty=(wid,excludeId="")=>docItems(excludeId).filter(x=>String(x.work_type_id||"")===String(wid)).reduce((s,x)=>s+num(x.qty),0);
 const closedAmount=wid=>documents().flatMap(d=>arr(d.items)).filter(x=>String(x.work_type_id||"")===String(wid)).reduce((s,x)=>s+num(x.amount??num(x.qty)*num(x.price)),0);
 const totalDoc=d=>arr(d.items).reduce((s,x)=>s+num(x.amount??num(x.qty)*num(x.price)),0);
 function rateDialog(){if(!canEdit())return"";return`<dialog id="financeRateDialog" class="finance-dialog finance-rate-dialog"><form id="financeRateForm" novalidate><input type="hidden" name="id"><div class="finance-form-head"><div><h2>Вид работы по договору</h2><p id="financeRateWork">Выберите вид работы, цену за 1 ед. и объём по договору</p></div><button type="button" class="finance-x" id="financeRateX">×</button></div><div class="finance-rate-grid"><label class="finance-rate-work">Вид работы<select name="work_type_id" required></select></label><label>Цена за 1 ед., тг<input name="price" inputmode="decimal" required placeholder="Например: 240 000"></label><label>Общий объём по договору<span class="finance-unit-in"><input name="volume" inputmode="decimal" required placeholder="0"><i id="financeRateUnit"></i></span></label><div class="finance-rate-sum"><span>Стоимость по договору</span><b id="financeRateSum">0 тг</b></div><label>Закрывается документом<select name="closing_type"><option value="avr">Акт выполненных работ (АВР)</option><option value="invoice">Накладная</option></select></label></div><div class="finance-form-error" id="financeRateError" hidden></div><div class="actions"><button type="button" class="danger" id="financeRateDelete" hidden>Убрать из договора</button><button type="button" id="financeRateCancel">Отмена</button><button type="submit" class="primary">Сохранить</button></div></form></dialog>`}
 function docDialog(){if(!canEdit())return"";return`<dialog id="financeDocDialog" class="finance-dialog finance-doc-dialog"><form id="financeDocForm" novalidate><input type="hidden" name="id"><div class="finance-form-head"><div><h2 id="financeDocTitle">Добавить закрывающий документ</h2><p>АВР или накладная по договорным расценкам</p></div><button type="button" class="finance-x" id="financeDocX">×</button></div><div class="finance-doc-meta"><label>Тип документа<select name="doc_type"><option value="avr">Акт выполненных работ (АВР)</option><option value="invoice">Накладная</option></select></label><label>№ документа<input name="number" required placeholder="Например: 5"></label><label>Дата<input type="date" name="date" required></label></div><div class="finance-doc-items-head"><div><b>Позиции документа</b><span>Объём × договорная цена = сумма</span></div><button type="button" id="financeAddItem">＋ Добавить позицию</button></div><div id="financeDocItems" class="finance-doc-items"></div><div class="finance-doc-total"><span>Итого по документу</span><b id="financeDocTotal">0 тг</b></div><div class="finance-form-error" id="financeDocError" hidden></div><div class="actions"><button type="button" id="financeDocCancel">Отмена</button><button type="submit" class="primary">Сохранить документ</button></div></form></dialog>`}
 // верх страницы — порядок и подписи инженера 02.12.2026: договоры, фактические расходы, закрыто АВР и оплачено (диаграммой),
 // остаток к выплате по закрытым АВР, официальные / неофициальные расходы, удержания, НДС, КПН, зарплатные налоги
 // верх страницы — вариант 2, выбор инженера 03.12.2026: три главные цифры крупно, договор одной полосой
 // (оплачено / закрыто не оплачено / не закрыто), остальное — короткими списками: налоги, удержания, субподрядчики
 let sumWorks=[];
 function summary(allWorks,drop){sumWorks=allWorks;drop=drop||new Set();
  const t=calc(),vat=T.vatOn(tax),simple=tax.regime==="simple",contract=contractSum(allWorks),closed=documents().reduce((s,d)=>s+totalDoc(d),0),st=settled(allWorks),spentNet=t.expenses+expenses().filter(e=>e.category==="salary").reduce((s,e)=>s+(e.entered!=null?T.salaryParts(e,tax).net:num(e.amount)),0),withDocs=t.expenses-t.nodeduct,noDocs=expenses().filter(e=>e.category!=="salary"&&T.docOf(e)==="none").reduce((s,e)=>s+num(e.amount),0);
  const vatDiff=t.vat_out-t.vat_in,adv=st.advance>0||st.adv_paid>0,sd=subDebt(),pc=v=>contract>0?Math.max(0,v/contract*100):0,pct=v=>fmt(Math.round(pc(v)))+"%";
  const big=(l,v,sm,cls="")=>`<div class="fs2-big${cls}"><span>${l}</span><b>${money(v)}</b>${sm?`<small>${sm}</small>`:""}</div>`;
  const row=(l,v,cls="")=>`<div class="fs2-row"><span>${l}</span><b class="${cls}">${money(v)}</b></div>`;
  const list=(h,rows)=>rows?`<div class="fs2-list"><h4>${h}</h4>${rows}</div>`:"";
  const paid=Math.min(st.paid,contract>0?contract:st.paid),open=Math.max(0,closed-st.paid),rest=Math.max(0,contract-Math.max(closed,st.paid));
  const seg=(v,c)=>v>0&&contract>0?`<i class="${c}" style="width:${Math.min(100,pc(v)).toFixed(2)}%"></i>`:"";
  const taxes=drop.has("taxes")?"":row("НДС к уплате",vatDiff,vatDiff>0.5?"neg":"").repeat(vat?1:0)+row(simple?"Налог по упрощёнке":"КПН к уплате",t.income_tax,t.income_tax>0.5?"neg":"")+row("Налоги по работникам",t.held+t.employer)+`<div class="fs2-row fs2-sum"><span>Всего налогов</span><b>${money(Math.max(0,vat?vatDiff:0)+t.income_tax+t.held+t.employer)}</b></div>`;
  const subDone=subs().reduce((a,r)=>a+subDoneSum(r.name),0),subPaid=subs().reduce((a,r)=>a+subPays(r.name).reduce((x,e)=>x+num(e.amount),0),0);
  return`<div class="finance-top fs2"><div class="fs2-tops${drop.has("expenses")?" n2":""}">${big("Чистый доход с объекта",t.profit,"АВР − расходы − зарплаты − все налоги",t.profit>0.5?" hero":t.profit<-0.5?" hero neg":" hero")}${big("Заказчик должен по АВР",Math.max(0,st.debt),"остаток к выплате по закрытым АВР",st.debt>0.5?" good":"")}${drop.has("expenses")?"":big("Расходы по объекту",spentNet,`с документами ${money(withDocs)} · без ${money(noDocs)}`)}</div>`
   +`<div class="fs2-bar"><div class="fs2-bar-h"><span>Сумма по договорам <b>${money(contract)}</b></span><span>Закрыто АВР <b>${money(closed)}</b> <em>${pct(closed)}</em></span><span>Оплачено заказчиком <b>${money(st.paid)}</b> <em>${pct(st.paid)}</em></span></div><div class="fs2-line">${seg(paid,"p")}${seg(open,"c")}</div><div class="fs2-leg"><span><i class="p"></i>Оплачено ${money(st.paid)}</span><span><i class="c"></i>Закрыто, не оплачено ${money(open)}</span><span><i></i>Не закрыто ${money(rest)}</span></div></div>`
   +`<div class="fs2-lists">${list("Налоги к уплате",taxes)}${list("Удержания заказчика",row("Гарантийные"+(st.retention_pct>0?` · ${fmt(st.retention_pct)}%`:""),st.retention)+row("Аванс удержан",st.offset)+(adv&&st.offset_pct>0?row("Аванс осталось удержать",st.adv_open):""))}${list("Субподрядчики",row("Выполнено субподрядчиками",subDone)+row("Оплачено субподрядчикам",subPaid)+row("Долг субподрядчикам",sd.sum,sd.sum>0.5?"neg":"")+(sd.n?`<div class="fs2-note">${sd.n} ${sd.n%10===1&&sd.n%100!==11?"субподрядчику":"субподрядчикам"} · выполнено − оплачено</div>`:`<div class="fs2-note">выполнено − оплачено</div>`))}</div></div>`
 }
 function workTable(allWorks){
  const list=allWorks.filter(w=>rateFor(w.id)),groups=new Map(),S={cost:0,closed:0,left:0,vol:0,units:new Set()};
  for(const w of list){const k=String(w.name||"").trim()||"Вид работы";if(!groups.has(k))groups.set(k,[]);groups.get(k).push(w)}
  const short=c=>{c=String(c||"").trim();if(!c)return"Без шифра";const p=c.split(/[-–—\s]+/).filter(Boolean);return c.length>14&&p.length>1?p[p.length-1]:c};
  const rowOf=(w,showPrice)=>{const rate=rateFor(w.id),price=num(rate.price),v=vol(w),cost=price*v,closed=closedAmount(w.id),left=Math.max(0,cost-closed),pct=cost?Math.min(100,closed/cost*100):0,code=String(w.code||""),sc=short(code);
   S.closed+=closed;if(v>0){S.cost+=cost;S.left+=left;S.vol+=v;S.units.add(String(w.unit||""))}
   const note=num(rate.volume)>0?(w.plan>0&&Math.abs(w.plan-v)>1e-9?"по проекту "+fmt(w.plan)+" "+esc(w.unit):"по договору"):w.service?"услуга":v>0?"не задан — по проекту":"не задан";
   return`<div class="finance-work-row fv1"><div><span>Шифр</span><b>${esc(sc)}</b>${code&&sc!==code?`<small>${esc(code)}</small>`:""}</div><div><span>Объём</span><b>${v>0?fmt(v)+" "+esc(w.unit):"—"}</b><small>${note}</small></div><div><span>Стоимость</span><b>${v>0?money(cost):"—"}</b>${showPrice?`<small>${money(price)} за 1 ${esc(w.unit||"ед.")}</small>`:""}</div><div><span>Закрыто</span><b>${money(closed)}${cost?" · "+Math.round(pct)+"%":""}</b>${cost?fvBar(pct,"#1d7a3e"):""}</div><div><span>Остаток</span><b>${v>0?money(left):"—"}</b></div>${fvActs(`data-rate="${w.id}"`,`data-rate-delete="${rate.id}"`)}</div>`};
  const body=[...groups].map(([name,ws])=>{const one=new Set(ws.map(w=>num(rateFor(w.id).price))).size===1,u=ws[0].unit||"ед.",ctr=[...new Set(ws.flatMap(w=>contractsOf(w.id)))];
   return`<div class="finance-grp"><b>${esc(name)}</b><small>${[one?money(rateFor(ws[0].id).price)+" за 1 "+esc(u):"",...ctr.map(esc)].filter(Boolean).join(" · ")}</small></div>`+ws.map(w=>rowOf(w,!one)).join("")}).join("");
  const tot=list.length>1?`<div class="finance-work-row fv1 tot gt"><div><span>Итого</span><b>Итого</b></div><div><span>Объём</span><b>${S.units.size===1?fmt(Math.round(S.vol*1000)/1000)+" "+esc([...S.units][0]):"—"}</b></div><div><span>Стоимость</span><b>${money(S.cost)}</b></div><div><span>Закрыто</span><b>${money(S.closed)}${S.cost?" · "+Math.round(Math.min(100,S.closed/S.cost*100))+"%":""}</b></div><div><span>Остаток</span><b>${money(S.left)}</b></div><div></div></div>`:"";
  return`<section class="finance-card finance-contract"><div class="finance-card-head"><div><h2>Стоимость по видам работ</h2><p>Вид работы, цена за 1 ед. и объём по договору</p></div>${canEdit()&&allWorks.some(w=>!rateFor(w.id))?'<button type="button" id="financeAddRate">＋ Вид работы</button>':""}</div>${list.length?`<div class="finance-work-head fv1"><span>Шифр</span><span>Объём</span><span>Стоимость</span><span>Закрыто</span><span>Остаток</span><span></span></div>`:""}<div class="finance-work-list">${body?body+tot:`<div class="finance-empty">${allWorks.length?"Добавьте вид работы по договору — кнопка «＋ Вид работы»":"Сначала добавьте виды работ объекта"}</div>`}</div></section>`
 }
 function docsTable(){
  const docs=documents(),rows=docs.map(d=>{const total=totalDoc(d);return`<div class="finance-doc-row"><div><span>Документ</span><b><i class="finance-doc-badge ${d.doc_type==="invoice"?"invoice":"avr"}">${docTypeText(d.doc_type)}</i> № ${esc(d.number||"—")}</b></div><div><span>Дата</span><b>${dmy(d.date)}</b></div><div><span>Позиций</span><b>${arr(d.items).length}</b></div><div><span>Сумма</span><b>${money(total)}</b></div>${canEdit()?`<div class="finance-acts"><i class="finance-lock-ico" title="Сохранено — изменить можно только значком «Редактировать»"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg></i><button type="button" class="fi" title="Редактировать" data-doc-edit="${d.id}">${irFinIco.edit}</button><button type="button" class="fi danger" title="Удалить" data-doc-delete="${d.id}">${irFinIco.del}</button></div>`:"<div></div>"}</div>`}).join("");
  return`<section class="finance-card finance-documents"><div class="finance-card-head"><div><h2>Закрывающие документы</h2><p>Акты выполненных работ и накладные</p></div>${canEdit()?'<button type="button" id="financeAddDoc">＋ Добавить документ</button>':""}</div><div class="finance-doc-head"><span>Документ</span><span>Дата</span><span>Позиций</span><span>Сумма</span><span></span></div><div class="finance-doc-list">${rows||'<div class="finance-empty">Закрывающие документы пока не добавлены</div>'}</div></section>`
 }
 // ---- Аванс, гарантийные удержания и оплаты заказчика ----
 const PAY={advance:"Аванс (предоплата)",act:"Оплата по АВР / накладной",retention:"Возврат гарантийного удержания"};
 const termsRec=()=>finance().find(x=>x.record_type==="finance_terms")||null;
 const payments=()=>finance().filter(x=>x.record_type==="finance_payment").sort((a,b)=>String(b.date||"").localeCompare(String(a.date||""))||Number(b.id)-Number(a.id));
 const contractSum=works=>works.reduce((s,w)=>{const r=rateFor(w.id);return s+(r&&vol(w)>0?num(r.price)*vol(w):0)},0);
 const settled=works=>T.settle(documents().map(d=>({id:d.id,number:d.number,doc_type:d.doc_type,date:d.date,amount:totalDoc(d)})),termsRec(),payments(),contractSum(works));
 function settleCard(works){
  const t=termsRec()||{},r=settled(works),has=r.advance>0||r.retention_pct>0;
  const terms=has?[r.advance>0?`аванс ${n2(t.advance_amount)>100&&!(n2(t.advance_pct)>0)?money(r.advance):fmt(n2(t.advance_pct)>0?t.advance_pct:t.advance_amount)+"% — "+money(r.advance)}, ${r.offset_pct>0?`зачёт ${fmt(Math.round(r.offset_pct*100)/100)}% из каждого АВР`:"без зачёта из АВР"}`:"без аванса",r.retention_pct>0?`гарантийное удержание ${fmt(r.retention_pct)}%${t.retention_return?" — возврат "+esc(t.retention_return):""}`:"без гарантийного удержания"].join(" · "):"Аванс и гарантийное удержание не заданы";
  const S={a:0,o:0,r:0,p:0};
  const rows=r.rows.slice().reverse().map(d=>{S.a+=num(d.amount);S.o+=num(d.offset);S.r+=num(d.retention);S.p+=num(d.pay);return`<div class="finance-set-row fv1"><div><span>Документ</span><b>${docTypeText(d.doc_type)} № ${esc(d.number||"—")}</b><small>${dmy(d.date)}</small></div><div><span>Сумма</span><b>${money(d.amount)}</b></div><div><span>− Аванс</span><b class="red">${d.offset?"− "+money(d.offset):"—"}</b></div><div><span>− Гарантийные</span><b class="red">${d.retention?"− "+money(d.retention):"—"}</b></div><div><span>К оплате</span><b>${money(d.pay)}</b></div>${fvActs(`data-doc-edit="${d.id}"`,`data-doc-delete="${d.id}"`)}</div>`}).join("");
  const tot=r.rows.length>1?`<div class="finance-set-row fv1 tot"><div><span>Документ</span><b>Итого</b></div><div><span>Сумма</span><b>${money(S.a)}</b></div><div><span>− Аванс</span><b class="red">${S.o?"− "+money(S.o):"—"}</b></div><div><span>− Гарантийные</span><b class="red">${S.r?"− "+money(S.r):"—"}</b></div><div><span>К оплате</span><b>${money(S.p)}</b></div><div></div></div>`:"";
  const pays=payments().map(p=>`<div class="finance-pay-row fv1"><div><span>Дата</span><b>${dmy(p.date)}</b></div><div><span>Вид оплаты</span><b>${PAY[p.kind]||"Оплата"}</b>${p.note?`<small>${esc(p.note)}</small>`:""}</div><div><span>Сумма</span><b class="green">${money(p.amount)}</b></div>${fvActs(`data-pay-edit="${p.id}"`,`data-pay-delete="${p.id}"`)}</div>`).join("");
  const ap=r.adv_paid>0?Math.min(100,r.offset/r.adv_paid*100):0;
  return`<section class="finance-card finance-settle"><div class="finance-card-head"><div><h2>Аванс, гарантийные удержания и оплаты</h2><p>${terms}</p></div><div class="finance-head-btns">${canEdit()?'<button type="button" id="financeTerms">Условия оплаты</button><button type="button" id="financeAddPay" class="primary">＋ Оплата заказчика</button>':""}</div></div>
  <div class="finance-summary finance-summary-set fv1"><div><span>Аванс получен</span><b>${money(r.adv_paid)}</b>${r.adv_paid>0&&r.offset_pct>0?`<div class="finance-meter"><i style="width:${ap.toFixed(1)}%"></i></div>`:""}<small>${r.offset_pct>0?`зачтено ${money(r.offset)} · осталось зачесть ${money(r.adv_open)}`:r.advance>0?"из АВР не зачитывается":"аванса нет"}${r.adv_left>0?" · не получено "+money(r.adv_left):""}</small></div><div><span>Гарантийные удержания</span><b>${money(r.ret_left)}</b><small>${r.ret_back>0?`удержано ${money(r.retention)} − возвращено ${money(r.ret_back)}`:r.retention_pct>0?"вернут после гарантийного срока":"не удерживаются"}${t.retention_return?" · возврат "+esc(t.retention_return):""}</small></div><div class="${r.debt>0.5?"bad":""}"><span>Заказчик должен</span><b class="${r.debt>0.5?"neg":""}">${money(r.debt)}</b><small>к оплате ${money(r.due)} − оплачено ${money(r.act_paid)}</small></div></div>
  <div class="finance-set-block"><div class="finance-set-title"><b>Расчёт по АВР</b><small>сумма − аванс − гарантийные = к оплате</small></div>${rows?`<div class="finance-set-head fv1"><span>Документ</span><span>Сумма</span><span>− Аванс</span><span>− Гарантийные</span><span>К оплате</span><span></span></div><div class="finance-set-list">${rows}${tot}</div>`:'<div class="finance-empty">Закрывающих документов пока нет</div>'}</div>
  <div class="finance-set-block"><div class="finance-set-title"><b>Оплаты заказчика · всего ${money(r.paid)}</b></div><div class="finance-pay-list">${pays||'<div class="finance-empty">Оплаты пока не внесены</div>'}</div></div></section>`
 }
 const n2=num;
 // Выгрузка отчёта под паролем (инженер 02.12.2026): PDF или HTML, пароль обязателен; расчёты с субподрядчиками,
 // налоги и расходы по умолчанию не выгружаются — в итогах сверху без них нет и их плиток.
 const REP=[["summary","Итоги",1],["contract","Договоры — виды работ",1],["documents","АВР и накладные",1],["settle","Аванс, удержания и оплаты",1],["subs","Расчёты с субподрядчиками",0],["expenses","Расходы",0],["taxes","Налоги",0]];
 function reportDialog(){return`<dialog id="financeRepDialog" class="finance-dialog finance-rep-dialog"><form id="financeRepForm" novalidate data-view-form><div class="finance-form-head"><div><h2 id="financeRepTitle">Выгрузить отчёт</h2><p id="financeRepLead">Что войдёт в отчёт, формат и пароль на файл</p></div><button type="button" class="finance-x" id="financeRepX">×</button></div>
  <div class="finance-rep-sec">${REP.map(([k,t,on])=>`<label class="finance-check"><input type="checkbox" name="sec" value="${k}"${on?" checked":""}><span>${t}</span></label>`).join("")}</div>
  <div class="finance-rep-fmt"><label class="finance-check"><input type="radio" name="fmt" value="pdf" checked><span>PDF</span></label><label class="finance-check"><input type="radio" name="fmt" value="html"><span>HTML</span></label></div>
  <div class="finance-rate-grid"><label>Пароль на файл<input type="password" name="pw" autocomplete="new-password" required></label><label>Повторите пароль<input type="password" name="pw2" autocomplete="new-password" required></label></div>
  <div class="finance-form-error" id="financeRepError" hidden></div><div class="actions"><button type="button" id="financeRepCancel">Отмена</button><button type="submit" class="primary">Выгрузить</button></div></form></dialog>`}
 const b64=u8=>{let s="";for(let i=0;i<u8.length;i+=32768)s+=String.fromCharCode.apply(null,u8.subarray(i,i+32768));return btoa(s)};
 async function sealHtml(html,pw,title,what){
  const co=await repCompany(),day=new Date().toLocaleDateString("ru-RU");
  const salt=crypto.getRandomValues(new Uint8Array(16)),iv=crypto.getRandomValues(new Uint8Array(12)),it=310000;
  const base=await crypto.subtle.importKey("raw",new TextEncoder().encode(pw),"PBKDF2",false,["deriveKey"]);
  const key=await crypto.subtle.deriveKey({name:"PBKDF2",salt,iterations:it,hash:"SHA-256"},base,{name:"AES-GCM",length:256},false,["encrypt"]);
  const data=new Uint8Array(await crypto.subtle.encrypt({name:"AES-GCM",iv},key,new TextEncoder().encode(html)));
  return`<!doctype html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title><style>body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#f3f6f8;font-family:"Segoe UI",Arial,sans-serif;color:#17364d}form{width:min(340px,calc(100vw - 32px));padding:22px;border:1px solid #dfe7ed;border-radius:12px;background:#fff;box-shadow:0 10px 30px rgba(23,54,77,.08)}h1{margin:0 0 4px;font-size:17px}p{margin:0 0 14px;color:#81909c;font-size:12px}input{box-sizing:border-box;width:100%;height:40px;padding:0 11px;border:1px solid #d5dee5;border-radius:8px;font-size:14px}button{margin-top:10px;width:100%;height:40px;border:0;border-radius:8px;background:#1769e0;color:#fff;font-size:14px;font-weight:700;cursor:pointer}#e{color:#b42318;font-size:12px;margin-top:8px;min-height:14px}.lg{display:block;max-width:180px;max-height:64px;margin:0 auto 12px;object-fit:contain}.co{margin:0 0 16px;padding-bottom:14px;border-bottom:1px solid #e6edf2;text-align:center;line-height:1.45}.co b{display:block;font-size:15px}.co span{display:block;color:#3f5a70;font-size:13px}.co small{display:block;margin-top:2px;color:#81909c;font-size:12px}</style></head><body><form id="f">${co.logo?`<img class="lg" src="${esc(co.logo)}" alt="">`:""}<div class="co"><b>${esc(co.name||"ТОО «А-Темир Строй»")}</b><span>${esc(what||title)}</span><small>${esc(day)}г.</small></div><h1>${/^Расч/.test(what||"")?"Расчёты с субподрядчиком":"Финансовая отчетность"}</h1><p>Файл защищён паролем</p><input type="password" id="p" placeholder="Пароль" autofocus><button>Открыть</button><div id="e"></div></form>
<script>const D={s:"${b64(salt)}",i:"${b64(iv)}",n:${it},d:"${b64(data)}"};const u=b=>Uint8Array.from(atob(b),c=>c.charCodeAt(0));
document.getElementById("f").onsubmit=async ev=>{ev.preventDefault();const e=document.getElementById("e");e.textContent="";try{const b=await crypto.subtle.importKey("raw",new TextEncoder().encode(document.getElementById("p").value),"PBKDF2",false,["deriveKey"]);const k=await crypto.subtle.deriveKey({name:"PBKDF2",salt:u(D.s),iterations:D.n,hash:"SHA-256"},b,{name:"AES-GCM",length:256},false,["decrypt"]);const h=new TextDecoder().decode(await crypto.subtle.decrypt({name:"AES-GCM",iv:u(D.i)},k,u(D.d)));document.open();document.write(h);document.close()}catch(x){e.textContent="Неверный пароль"}};<\/script></body></html>`}
 // Отчёт оформлен как выгрузка графика работ (инженер 02.12.2026 «посмотри как график выгружается красиво»): шапка с
 // логотипом, объектом, адресом и датой, плитки итогов, обычные таблицы вместо строк страницы, тёмная тема, печать A4.
 async function repCompany(){try{const pr=await irProject.company?.get?.(),path=String(pr?.logo||"");let logo="";if(path){const src=/^data:image\//.test(path)?path:await irProject.images.read(path).catch(()=>"");if(/^data:image\//.test(src))logo=src}return{logo,name:String(pr?.name||"")}}catch{return{logo:"",name:""}}}
 const REP_CSS=[".sx-meter{position:relative;height:16px;margin-top:8px;border-radius:8px;background:var(--soft);border:1px solid var(--line);overflow:hidden}.sx-meter i{position:absolute;left:0;top:0;bottom:0;background:linear-gradient(90deg,#4f9be0,var(--accent));border-radius:8px}.sx-meter em{position:absolute;right:6px;top:0;line-height:14px;font-size:10px;font-style:normal;font-weight:800;color:var(--ink)}",":root{--bg:#eef3f8;--card:#fff;--line:#dae5ee;--soft:#f4f8fb;--ink:#183b56;--muted:#6b8399;--good:#2e9d5b;--bad:#d24a3c;--accent:#236da6}",
  "html.ir-dark{--bg:#111417;--card:#1a1f25;--line:#313a44;--soft:#20262d;--ink:#e7edf3;--muted:#9aabb9;--accent:#6fb2ea;color-scheme:dark}",
  "*{box-sizing:border-box}html,body{margin:0;padding:0;background:var(--bg);color:var(--ink);font:400 13px/1.4 Inter,'Segoe UI',Arial,sans-serif}",
  ".sx-top{position:sticky;top:0;z-index:20;background:var(--card);border-bottom:1px solid var(--line);box-shadow:0 4px 16px rgba(29,60,82,.075)}.sx-top-in{display:flex;align-items:center;gap:14px;max-width:1280px;margin:0 auto;padding:9px 18px;min-width:0}",
  ".sx-logo{display:block;flex:none;max-height:36px;max-width:150px;object-fit:contain}.sx-name{display:flex;flex-direction:column;gap:2px;flex:1 1 auto;min-width:0}.sx-name b{font-weight:800;font-size:14px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.sx-name span{color:var(--muted);font-weight:600;font-size:11.5px;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}",
  ".sx-date{display:inline-flex;flex:none;align-items:center;gap:7px;padding:7px 14px;border-radius:999px;background:#e3f0fb;border:1px solid #b9d7f0;color:#145f97;font-weight:800;white-space:nowrap}html.ir-dark .sx-date{background:#163b5c;border-color:#2f6c9f;color:#d4ebff}",
  ".sx-btn{flex:none;display:grid;place-items:center;width:38px;height:38px;border:1px solid var(--line);border-radius:10px;background:var(--card);color:var(--ink);cursor:pointer;font-size:17px}.sx-btn:hover{background:var(--soft)}",
  "main{max-width:1280px;margin:0 auto;padding:18px 20px 10px}h1{margin:0 0 4px;padding-left:16px;font-size:22px;font-weight:800}.sx-sub{margin:0 0 14px;padding-left:16px;color:var(--muted);font-size:12.5px}",
  ".sx-card{background:var(--card);border:1px solid var(--line);border-radius:13px;box-shadow:0 5px 18px rgba(24,62,89,.055);padding:16px;margin-bottom:16px}.sx-card h2{margin:0 0 2px;font-size:15px;font-weight:800}.sx-card>p{margin:0 0 12px;color:var(--muted);font-size:11.5px}",
  ".sx-card h3{margin:14px 0 6px;font-size:13px;font-weight:800}.sx-card h3 small{margin-left:8px;color:var(--muted);font-size:11px;font-weight:600}",
  ".sx-sum{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:10px;margin-bottom:16px}.sx-card .sx-sum{margin:0 0 6px}.sx-card .sx-tw+.sx-sum,.sx-card .sx-empty+.sx-sum{margin-top:14px}.sx-card .sx-sum+.sx-tw,.sx-card .sx-sum+h3{margin-top:14px}",
  ".sx-m{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:11px 13px;display:flex;flex-direction:column;gap:3px}.sx-card .sx-m{background:var(--soft)}.sx-m span{color:var(--muted);font-size:11.5px;font-weight:600}.sx-m b{font-size:18px;font-weight:800}.sx-m small{color:var(--muted);font-size:11px}.sx-m.bad b{color:var(--bad)}.sx-m.good b{color:#1d7a3e}",
  ".sx-tw{overflow-x:auto}table{width:100%;border-collapse:collapse;font-size:12px}th,td{padding:7px 8px;border-bottom:1px solid var(--line);text-align:left;vertical-align:top}th{color:var(--muted);font-size:11px;font-weight:700;background:var(--soft);white-space:nowrap}",
  "td.n,th.n{text-align:right;white-space:nowrap}td b{font-weight:700}td small{display:block;color:var(--muted);font-size:11px;margin-top:2px}td .neg,td b.neg{color:var(--bad)}tr.nest>td{padding:0 0 10px 18px;background:transparent}tr.nest table{font-size:11.5px}tr.nest th{background:transparent}tr.nest tbody>tr:last-child>td,tbody>tr.nest:last-child>td{border-bottom:0}tr.has-nest>td{border-bottom:0}",
  ".sx-empty{padding:22px;text-align:center;color:var(--muted)}.sx-foot{max-width:1280px;margin:0 auto;padding:0 20px 24px;color:var(--muted);font-size:11px;text-align:right}",
  ".fs2{margin-bottom:16px}.fs2-tops{display:grid;grid-template-columns:1.2fr 1fr 1fr;gap:10px;margin-bottom:10px}.fs2-tops.n2{grid-template-columns:1.2fr 1fr}.fs2-big,.fs2-bar,.fs2-list{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:12px 15px}.fs2-big span{display:block;color:var(--muted);font-size:11.5px;font-weight:600}.fs2-big b{display:block;margin:4px 0 2px;font-size:24px;font-weight:800;white-space:nowrap}.fs2-big small{color:var(--muted);font-size:11px}.fs2-big.good b{color:#1d7a3e}.fs2-big.hero{border:0;background:linear-gradient(160deg,#1d7a3e,#13582c);color:#fff}.fs2-big.hero.neg{background:linear-gradient(160deg,#c0392b,#8e2a20)}.fs2-big.hero span,.fs2-big.hero small{color:#d4ecdc}.fs2-big.hero b{font-size:28px;color:#fff}",
  ".fs2-bar{margin-bottom:10px}.fs2-bar-h{display:flex;justify-content:space-between;align-items:baseline;gap:12px;flex-wrap:wrap}.fs2-bar-h span{color:var(--muted);font-size:12px;font-weight:600}.fs2-bar-h span b{margin-left:4px;color:var(--ink);font-size:16px;font-weight:800}.fs2-bar-h small{color:var(--muted);font-size:11.5px}.fs2-line{display:flex;gap:2px;height:16px;margin-top:8px;border-radius:8px;background:var(--soft);border:1px solid var(--line);overflow:hidden}.fs2-line i{display:block;height:100%}.fs2-line i.p,.fs2-leg i.p{background:#1d7a3e}.fs2-line i.c,.fs2-leg i.c{background:#7fb0f0}.fs2-leg{display:flex;flex-wrap:wrap;gap:6px 18px;margin-top:8px;color:var(--muted);font-size:11.5px}.fs2-leg span{display:flex;align-items:center;gap:6px}.fs2-leg i{width:10px;height:10px;border-radius:3px;background:var(--soft);border:1px solid var(--line)}.fs2-leg i.p,.fs2-leg i.c{border:0}",
  ".fs2-lists{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:10px}.fs2-list h4{margin:0 0 4px;font-size:13px;font-weight:800}.fs2-row{display:flex;justify-content:space-between;align-items:baseline;gap:10px;padding:6px 0;border-top:1px solid var(--line);font-size:12.5px}.fs2-list h4+.fs2-row{border-top:0}.fs2-row span{color:var(--muted)}.fs2-row b{white-space:nowrap}.fs2-row b.neg{color:var(--bad)}.fs2-note{color:var(--muted);font-size:11px;padding-bottom:4px}.fs2-bar-h span em{margin-left:4px;font-style:normal;font-weight:700}.fs2-row.fs2-sum span{color:var(--ink);font-weight:700}@media screen and (max-width:820px){.fs2-tops{grid-template-columns:1fr}}@media print{.fs2-big,.fs2-bar,.fs2-list{break-inside:avoid}}",
  "@media screen and (max-width:820px){.sx-sum{grid-template-columns:repeat(2,minmax(0,1fr))}main{padding:12px 8px}.sx-card{padding:10px}.sx-top-in{flex-wrap:wrap;gap:9px;padding:7px 10px}.sx-name{flex-basis:calc(100% - 140px)}.sx-date{order:3}}",
  "@page{size:A4 landscape;margin:8mm}@media print{.sx-sum{grid-template-columns:repeat(auto-fit,minmax(150px,1fr))!important}.sx-top-in{flex-wrap:nowrap!important}.sx-date{order:0!important}html,body,html.ir-dark,html.ir-dark body{background:#fff!important}.sx-top{position:static;box-shadow:none}.sx-btn{display:none!important}main{max-width:none;padding:12px 0 0}.sx-card,.sx-m{box-shadow:none}.sx-m{break-inside:avoid}.sx-tw{overflow:visible}tr{break-inside:avoid}*{-webkit-print-color-adjust:exact;print-color-adjust:exact}}"].join("\n");
 function repTables(root){
  let out="",head=null,rows=[];const tok=el=>String(el.className||"").split(/\s+/);
  const isHead=el=>tok(el).some(c=>/^finance-.*head$/.test(c)&&!/^finance-(card|form)-head$/.test(c));
  const isRow=el=>tok(el).some(c=>/^finance-.*row$/.test(c));
  const numCell=t=>!/^\d{2}\.\d{2}\.\d{4}/.test(t.trim())&&(/(тг|тн|т|%|шт\.?|м²|м)$/.test(t.trim())||/^[−\-–]?\s?[\d\s.,]+$/.test(t.trim()));
  const cellOf=c=>{if(c.tagName!=="DIV")return{h:esc(c.textContent.trim())?`<${c.tagName==="B"?"b":"span"}>${esc(c.textContent.trim())}</${c.tagName==="B"?"b":"span"}>`:"",t:c.textContent};const k=c.cloneNode(true);const l=k.querySelector(":scope>span");if(l)l.remove();return{h:k.innerHTML.trim(),t:(k.querySelector("b")?.textContent||k.textContent)}};
  const flush=()=>{if(!rows.length){head=null;return}let hs=head?head.slice():[];while(hs.length&&!hs[hs.length-1])hs.pop();const n=Math.max(hs.length,...rows.map(r=>r.cells.length));
   const numCol=[...Array(n)].map((_,i)=>rows.filter(r=>r.cells[i]).every(r=>!r.cells[i].t.trim()||numCell(r.cells[i].t))&&rows.some(r=>r.cells[i]?.t.trim()));
   out+=`<div class="sx-tw"><table>${hs.length?`<thead><tr>${[...Array(n)].map((_,i)=>`<th${numCol[i]?' class="n"':""}>${esc(hs[i]||"")}</th>`).join("")}</tr></thead>`:""}<tbody>${rows.map(r=>`<tr${r.nest?' class="has-nest"':""}>${[...Array(n)].map((_,i)=>`<td${numCol[i]?' class="n"':""}>${r.cells[i]?.h||""}</td>`).join("")}</tr>${r.nest?`<tr class="nest"><td colspan="${n}">${r.nest}</td></tr>`:""}`).join("")}</tbody></table></div>`;head=null;rows=[]};
  const walk=node=>{for(const el of node.children){const c=tok(el);
   if(c.includes("finance-card-head")){flush();out+=`<h2>${esc(el.querySelector("h2")?.textContent||"")}</h2>${el.querySelector("p")?.textContent?`<p>${esc(el.querySelector("p").textContent)}</p>`:""}`;continue}
   if(c.includes("finance-summary")||c.includes("finance-tax-total")){flush();out+=`<div class="sx-sum">${[...el.children].map(d=>{const b=d.querySelector("b");return`<div class="sx-m${b?.classList.contains("neg")||d.classList.contains("bad")?" bad":d.classList.contains("good")?" good":""}"><span>${esc(d.querySelector("span")?.textContent||"")}</span><b>${esc(b?.textContent||"")}</b>${d.querySelector(".finance-meter")?d.querySelector(".finance-meter").outerHTML.replace(/finance-meter/,"sx-meter"):""}${d.querySelector("small")?`<small>${esc(d.querySelector("small").textContent)}</small>`:""}</div>`}).join("")}</div>`;continue}
   if(c.includes("finance-set-title")||c.includes("finance-sub-title")||c.includes("finance-grp")){flush();out+=`<h3>${esc(el.querySelector("b")?.textContent||el.textContent)}${el.querySelector("small")?`<small>${esc(el.querySelector("small").textContent)}</small>`:""}</h3>`;continue}
   if(c.includes("finance-empty")){flush();out+=`<div class="sx-empty">${esc(el.textContent.trim().replace(/\s*[—-]\s*кнопк[аи].*$/i,""))}</div>`;continue}
   if(c.includes("finance-chips"))continue;
   if(isHead(el)){flush();head=[...el.children].map(x=>x.textContent.trim());continue}
   if(isRow(el)&&c.includes("gt"))flush();
   if(isRow(el)){const cells=[],nests=[];for(const ch of el.children){if(ch.matches(".finance-acts"))continue;if(ch.tagName==="DIV"&&ch.querySelector('[class*="head"],[class*="row"]')){nests.push(repTables(ch));continue}cells.push(cellOf(ch))}
    if(!head&&!rows.length)head=[...el.children].filter(ch=>ch.tagName==="DIV"&&!ch.matches(".finance-acts")&&!ch.querySelector('[class*="row"]')).map(ch=>ch.querySelector(":scope>span")?.textContent.trim()||"");
    rows.push({cells,nest:nests.join("")});continue}
   walk(el)}};
  walk(root);flush();return out}
 // отчёт: каждый субподрядчик — заголовок, 4 цифры, таблица работ, выполненные объёмы, оплаты и удержания
 function subsRep(c){const h=c.querySelector(".finance-card-head");let out=h?`<h2>${esc(h.querySelector("h2")?.textContent||"")}</h2>`:"";
  const tw=(hs,rows,nc)=>rows.length?`<div class="sx-tw"><table><thead><tr>${hs.map((x,i)=>`<th${nc.includes(i)?' class="n"':""}>${esc(x)}</th>`).join("")}</tr></thead><tbody>${rows.map(r=>`<tr>${r.map((x,i)=>`<td${nc.includes(i)?' class="n"':""}>${x}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`:"";
  c.querySelectorAll(".fsc").forEach(k=>{const nm=k.querySelector(".fsc-nm b")?.textContent||"",sm=k.querySelector(".fsc-nm small")?.textContent||"";out+=`<h3>${esc(nm)}${sm?`<small>${esc(sm)}</small>`:""}</h3><div class="sx-sum">${[...k.querySelectorAll(".fsc-kp>div")].map(d=>`<div class="sx-m${d.classList.contains("debt")||d.classList.contains("over")?" bad":""}"><span>${esc(d.querySelector("span")?.textContent||"")}</span><b>${esc(d.querySelector("b")?.textContent||"")}</b>${d.querySelector("small")?.textContent?`<small>${esc(d.querySelector("small").textContent)}</small>`:""}</div>`).join("")}</div>`;
   const wk=[...k.querySelectorAll(".fsc-wk")].map(r=>{const cs=r.children;return[`<b>${esc(cs[0].querySelector("b")?.textContent||"")}</b> ${esc(cs[0].querySelector("small")?.textContent||"")}`,esc(cs[1].firstChild?.textContent||""),esc(cs[2].textContent),`<b>${esc(cs[3].textContent)}</b>`]});
   out+=tw(["Работа","Выполнено из договора","Выполнено на сумму","Сумма по договору"],wk,[3]);
   const it=box=>[...box.querySelectorAll(".fsc-it")].map(r=>[`<b>${esc(r.querySelector("div>b")?.textContent||"")}</b>`,esc([...r.querySelectorAll(".fsc-chip")].map(x=>x.textContent).join(", ")+(r.querySelector("div>small")?(r.querySelector(".fsc-chip")?" · ":"")+r.querySelector("div>small").textContent:"")),`<b>${esc(r.querySelector("b.r")?.textContent||"")}</b>`]);
   const bx=k.querySelectorAll(".fsc-box");if(bx[0])out+=tw(["Выполнено, дата","Объём / примечание","Сумма"],it(bx[0]),[2]);if(bx[1])out+=tw(["Оплата, дата","Примечание","Сумма"],it(bx[1]),[2])});
  const t=c.querySelector(".fsc-total");if(t)out+=`<h3>Итого по субподрядчикам</h3><div class="sx-sum">${[...t.querySelectorAll(":scope>div")].map(d=>`<div class="sx-m${d.querySelector("b.neg")?" bad":""}"><span>${esc(d.querySelector("small")?.textContent||"")}</span><b>${esc(d.querySelector("b")?.textContent||"")}</b></div>`).join("")}</div>`;
  if(!c.querySelector(".fsc"))out+=`<div class="sx-empty">Субподрядчики пока не добавлены</div>`;return out}
 async function reportHtml(secs,title){
  const page=document.querySelector(".finance-page"),on=new Set(secs),parts=[],co=await repCompany(),today=new Date().toLocaleDateString("ru-RU");
  const drop=new Set([...(on.has("expenses")?[]:["expenses"]),...(on.has("taxes")?[]:["taxes"])]);
  for(const [k] of REP){if(!on.has(k))continue;const el=page.querySelector(k==="summary"?".finance-top":".finance-"+k);if(!el)continue;const c=el.cloneNode(true);
   c.querySelectorAll("button,dialog,input,select,.finance-acts,.finance-work-actions,.finance-doc-actions,.finance-head-btns,.finance-lock-ico,.finance-chips").forEach(x=>x.remove());
   if(k==="summary")parts.push(summary(sumWorks,drop))
   else if(k==="subs")parts.push(`<section class="sx-card">${subsRep(c)}</section>`)
   else parts.push(`<section class="sx-card">${repTables(c)}</section>`)}
  return repPage(title,co,"Финансовая отчетность",`${co.name?esc(co.name)+" · ":""}Договоры, закрытие, расчёты с заказчиком на ${esc(today)}г.`,parts.join(""))}
 function repPage(title,co,h1,lead,body){const today=new Date().toLocaleDateString("ru-RU");
  const addr=String(object.address||"").trim();
  const bar=`<header class="sx-top"><div class="sx-top-in">${co.logo?`<img class="sx-logo" src="${esc(co.logo)}" alt="">`:""}<div class="sx-name"><b>${esc(object.name||"Объект")}</b><span>${esc(addr||co.name||"Финансы")}</span></div><span class="sx-date">${h1==="Финансовая отчетность"?"Финансовая отчетность":"Расчёты"} на ${esc(today)}г.</span><button type="button" class="sx-btn" id="repTheme" title="Тёмная тема">☾</button></div></header>`;
  const js=`<script>(function(){var b=document.getElementById("repTheme"),k="ir-project.object-export-theme";function p(d){document.documentElement.classList.toggle("ir-dark",d);b.textContent=d?"☀":"☾";b.title=d?"Светлая тема":"Тёмная тема"}var d=false;try{d=localStorage.getItem(k)==="dark"}catch(e){}p(d);b.onclick=function(){d=!d;p(d);try{localStorage.setItem(k,d?"dark":"light")}catch(e){}};addEventListener("beforeprint",function(){document.documentElement.classList.remove("ir-dark")});addEventListener("afterprint",function(){if(d)document.documentElement.classList.add("ir-dark")})})();<\/script>`;
  return`<!doctype html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title><style>${REP_CSS}</style></head><body>${bar}<main><h1>${esc(h1)}</h1><p class="sx-sub">${lead}</p>${body}</main><div class="sx-foot">Выгружено из IR Project · ${esc(new Date().toLocaleString("ru-RU"))} · Только для просмотра</div>${js}</body></html>`}
 // отчёт для субподрядчика (инженер 02.12.2026): только его договор, оплаты и удержания за его счёт
 async function subReportHtml(name,title){
  const co=await repCompany(),today=new Date().toLocaleDateString("ru-RU"),rec=subs().find(x=>orgKey(x.name)===orgKey(name))||null,wOf=id=>lastWorks.find(x=>String(x.id)===String(id));
  const pays=subPays(name),paid=pays.reduce((s,e)=>s+num(e.amount),0),chs=subCharges(name),ch=chs.reduce((s,x)=>s+x.amount,0),amount=subAmount(rec),left=amount-paid-ch;
  const tile=(l,v,sm,cls="")=>`<div class="sx-m${cls}"><span>${l}</span><b>${money(v)}</b>${sm?`<small>${sm}</small>`:""}</div>`;
  const tbl=(hs,rows,nc)=>`<div class="sx-tw"><table><thead><tr>${hs.map((h,i)=>`<th${nc.includes(i)?' class="n"':""}>${esc(h)}</th>`).join("")}</tr></thead><tbody>${rows.map(r=>`<tr>${r.map((c,i)=>`<td${nc.includes(i)?' class="n"':""}>${c}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
  const items=subItems(rec),ctr=rec?.contract?.number?`Договор № ${esc(rec.contract.number)}${rec.contract.date?" от "+dmy(rec.contract.date):""}`:"Договор без номера";
  let body=(()=>{const done=subDoneSum(name),d=done-paid-ch;return`<div class="sx-sum">${tile("Сумма договора",amount,ctr)}${tile("Выполнено",done,amount?"осталось выполнить "+money(Math.max(0,amount-done)):"")}${tile("Оплачено",paid,pays.length?pays.length+" "+(pays.length%10===1&&pays.length%100!==11?"оплата":[2,3,4].includes(pays.length%10)&&![12,13,14].includes(pays.length%100)?"оплаты":"оплат"):"оплат нет")}${tile("Удержано за ваш счёт",ch,"спецодежда, удостоверения и др.")}${d<-0.5?tile("Переплата",-d,"оплачено больше выполненного"," bad"):tile("К оплате",Math.max(0,d),"выполнено − оплачено − удержано")}</div>`})();
  body+=`<section class="sx-card"><h2>Договор</h2><p>${ctr}</p>${items.length?tbl(["Вид работ","Шифр","Объём","Цена за 1 ед.","Сумма"],items.map(x=>{const w=wOf(x.work_type_id);return[`<b>${esc(w?.name||"Вид работы")}</b>`,esc(w?.code||"—"),fmt(x.volume)+" "+esc(w?.unit||""),money(x.price),`<b>${money(num(x.price)*num(x.volume))}</b>`]}),[2,3,4]):'<div class="sx-empty">Цены по видам работ не внесены</div>'}</section>`;
  {const vs=subVols(name),vr=vs.flatMap(v=>arr(v.items).filter(x=>num(x.volume)>0).length?arr(v.items).filter(x=>num(x.volume)>0).map(x=>{const w=wOf(x.work_type_id);return[dmy(v.date),`<b>${esc(w?.name||"Вид работы")}</b>`,fmt(x.volume)+" "+esc(w?.unit||""),money(x.price),`<b>${money(x.amount)}</b>`]}):[[dmy(v.date),esc(v.note||"—"),"—","—",`<b>${money(v.amount)}</b>`]]);
   body+=`<section class="sx-card"><h2>Выполненные объёмы</h2>${vr.length?tbl(["Дата","Вид работ","Объём","Цена за 1 ед.","Сумма"],vr,[2,3,4]):'<div class="sx-empty">Выполненных объёмов пока нет</div>'}</section>`}
  body+=`<section class="sx-card"><h2>Оплаты</h2>${pays.length?tbl(["Дата","Примечание","Сумма"],pays.map(e=>[dmy(e.date),esc(e.note||""),`<b>${money(e.amount)}</b>`]),[2]):'<div class="sx-empty">Оплат пока нет</div>'}</section>`;
  const chRows=chs.flatMap(x=>x.items.length?x.items.map(it=>[dmy(x.date),esc(x.what),esc(it.worker||"—"),esc(it.item)+(num(it.qty)>1?" × "+fmt(it.qty):""),`<b>${money(num(it.price)*(num(it.qty)||1))}</b>`]):[[dmy(x.date),esc(x.what),"—",esc(x.e.note||""),`<b>${money(x.amount)}</b>`]]);
  body+=`<section class="sx-card"><h2>Удержано за ваш счёт</h2><p>Расходы, которые оплатили мы и удерживаем из оплаты по договору</p>${chRows.length?tbl(["Дата","Статья","Работник","Что","Сумма"],chRows,[4]):'<div class="sx-empty">Удержаний нет</div>'}</section>`;
  return repPage(title,co,"Расчёты с субподрядчиком",`${esc(name)} · ${esc(object.name||"")} · на ${esc(today)}г.`,body)}
 function bindReport(){
  const dlg=document.getElementById("financeRepDialog"),f=document.getElementById("financeRepForm"),err=document.getElementById("financeRepError");
  const close=()=>dlg.close();document.getElementById("financeRepX").onclick=close;document.getElementById("financeRepCancel").onclick=close;
  let repSub="";const openRep=sub=>{repSub=sub||"";err.hidden=true;f.elements.pw.value=f.elements.pw2.value="";f.querySelector(".finance-rep-sec").style.display=repSub?"none":"";document.getElementById("financeRepTitle").textContent=repSub?`Отчёт для «${repSub}»`:"Выгрузить отчёт";document.getElementById("financeRepLead").textContent=repSub?"Только расчёты с этим субподрядчиком: договор, оплаты, удержания за его счёт":"Что войдёт в отчёт, формат и пароль на файл";dlg.showModal()};
  document.getElementById("financeReport").onclick=()=>openRep("");document.querySelectorAll("[data-sub-rep]").forEach(b=>b.onclick=()=>openRep(b.dataset.subRep));
  f.onsubmit=async e=>{e.preventDefault();const show=t=>{err.textContent=t;err.hidden=false};
   const secs=[...f.querySelectorAll("[name=sec]:checked")].map(i=>i.value),fmt=f.querySelector("[name=fmt]:checked").value,pw=f.elements.pw.value;
   if(!secs.length&&!repSub)return show("Отметьте, что выгрузить");if(pw.length<4)return show("Пароль — не короче 4 знаков");if(pw!==f.elements.pw2.value)return show("Пароли не совпадают");
   const btn=f.querySelector(".primary");btn.disabled=true;
   try{const title=repSub?`Расчёты — ${repSub} — ${object.name||""} — ${new Date().toLocaleDateString("ru-RU")}`:`Финансовая отчетность — ${object.name||""} — ${new Date().toLocaleDateString("ru-RU")}`,html=repSub?await subReportHtml(repSub,title):await reportHtml(secs,title);
    const r=await irProject.ai.invoke("ai-documents:exec-export-secure",{format:fmt,name:title,html:fmt==="html"?await sealHtml(html,pw,title,repSub?`Расчёты с субподрядчиком ${repSub} по объекту ${object.name||""}`:`Финансовая отчетность по объекту ${object.name||""}`):html,password:pw});
    if(r)close()}
   catch(x){show(/No handler|not registered|ai-documents:exec-export-secure/i.test(String(x?.message||x))?"Перезапустите программу — выгрузка с паролем включится после перезапуска":"Не удалось выгрузить: "+(x?.message||x))}
   finally{btn.disabled=false}};
 }
 function settleDialogs(){if(!canEdit())return"";return`<dialog id="financeTermsDialog" class="finance-dialog finance-terms-dialog"><form id="financeTermsForm" novalidate><div class="finance-form-head"><div><h2>Условия оплаты по договору</h2><p>Аванс, его зачёт в актах и гарантийное удержание</p></div><button type="button" class="finance-x" id="financeTermsX">×</button></div><div class="finance-rate-grid"><label>Аванс, % от суммы договора<input name="advance_pct" inputmode="decimal" placeholder="Например: 30"></label><label>или аванс суммой, тг<input name="advance_amount" inputmode="decimal" placeholder="Если задан — главнее %"></label><label>Авансовое удержание из каждого АВР, %<input name="offset_pct" inputmode="decimal" placeholder="Пусто — не удерживается"></label><label>Гарантийное удержание, %<input name="retention_pct" inputmode="decimal" placeholder="Например: 5"></label><label class="finance-rate-work">Возврат удержания<input name="retention_return" placeholder="Например: через 12 месяцев после ввода объекта"></label></div><div class="actions"><button type="button" id="financeTermsCancel">Отмена</button><button type="submit" class="primary">Сохранить</button></div></form></dialog>
 <dialog id="financePayDialog" class="finance-dialog finance-pay-dialog"><form id="financePayForm" novalidate><input type="hidden" name="id"><div class="finance-form-head"><div><h2 id="financePayTitle">Оплата заказчика</h2><p>Аванс, оплата по документу или возврат гарантийного удержания</p></div><button type="button" class="finance-x" id="financePayX">×</button></div><div class="finance-rate-grid"><label>Вид оплаты<select name="kind">${Object.entries(PAY).map(([k,v])=>`<option value="${k}">${v}</option>`).join("")}</select></label><label>Дата<input type="date" name="date" required></label><label>Сумма, тг<input name="amount" inputmode="decimal" required placeholder="0"></label><label>Примечание<input name="note" placeholder="№ платёжки, за какой АВР"></label></div><div class="finance-form-error" id="financePayError" hidden></div><div class="actions"><button type="button" id="financePayCancel">Отмена</button><button type="submit" class="primary">Сохранить</button></div></form></dialog>`}
 function bindSettle(){
  if(!canEdit())return;
  const td=document.getElementById("financeTermsDialog"),tf=document.getElementById("financeTermsForm"),pd=document.getElementById("financePayDialog"),pf=document.getElementById("financePayForm"),perr=document.getElementById("financePayError");
  const K=["advance_pct","advance_amount","offset_pct","retention_pct","retention_return"];
  document.getElementById("financeTerms").onclick=()=>{const t=termsRec()||{};for(const k of K)tf.elements[k].value=t[k]??"";(td.showModal(),fmtAll(td))};
  document.getElementById("financeTermsX").onclick=document.getElementById("financeTermsCancel").onclick=()=>td.close();
  tf.onsubmit=async e=>{e.preventDefault();const data={};for(const k of K)data[k]=k==="retention_return"?String(tf.elements[k].value||"").trim():(String(tf.elements[k].value||"").trim()===""?"":num(tf.elements[k].value));await save(termsRec()?.id||"",{record_type:"finance_terms",title:"Условия оплаты",data});await reload();td.close();draw()};
  const openPay=p=>{pf.reset();perr.hidden=true;pf.elements.id.value=p?.id||"";pf.elements.kind.value=p?.kind||(settled(workTypes()).adv_paid>0?"act":"advance");pf.elements.date.value=p?.date||new Date().toISOString().slice(0,10);pf.elements.amount.value=p?.amount??"";pf.elements.note.value=p?.note||"";document.getElementById("financePayTitle").textContent=p?"Изменить оплату":"Оплата заказчика";(pd.showModal(),fmtAll(pd))};
  document.getElementById("financeAddPay").onclick=()=>openPay(null);
  document.querySelectorAll("[data-pay-edit]").forEach(b=>b.onclick=()=>openPay(payments().find(x=>String(x.id)===String(b.dataset.payEdit))));
  document.querySelectorAll("[data-pay-delete]").forEach(b=>b.onclick=async()=>{const x=payments().find(p=>String(p.id)===String(b.dataset.payDelete));if(!x||!await irConfirm(`Удалить оплату ${money(x.amount)} от ${dmy(x.date)}?`))return;await api.remove(x.id);await reload();draw()});
  document.getElementById("financePayX").onclick=document.getElementById("financePayCancel").onclick=()=>pd.close();
  pf.onsubmit=async e=>{e.preventDefault();perr.hidden=true;const amount=num(pf.elements.amount.value);if(!pf.elements.date.value||!(amount>0)){perr.textContent="Укажите дату и сумму.";perr.hidden=false;return}
   await save(pf.elements.id.value,{record_type:"finance_payment",title:PAY[pf.elements.kind.value],data:{kind:pf.elements.kind.value,date:pf.elements.date.value,amount,note:String(pf.elements.note.value||"").trim()}});await reload();pd.close();draw()};
 }
 function draw(){
  const works=workTypes();
  app.innerHTML=`<div class="finance-page"><div class="finance-head"><button class="back" id="financeBack">← Назад</button><div><h1>Финансовая отчетность</h1><p>${esc(object.name||"")}</p></div><button type="button" id="financeReport" class="finance-report-btn">Выгрузить отчёт</button></div>${financeRows.bad?`<div class="finance-form-error">Не расшифровано записей: ${financeRows.bad} — другой пароль финансов</div>`:""}${summary(works)}${workTable(works)}${docsTable()}${settleCard(works)}${subsCard(works)}${expensesTable()}${taxCard(calc())}${rateDialog()}${docDialog()}${expDialog()}${settleDialogs()}${reportDialog()}</div>`;
  document.getElementById("financeBack").onclick=()=>location.hash=`/objects/object/${oid}`;bindReport();
  if(canEdit())bind(works);
  bindExpenses();bindSettle();bindSubs();
 }
 function bind(works){
  const rateDialogEl=document.getElementById("financeRateDialog"),rateForm=document.getElementById("financeRateForm"),rateErr=document.getElementById("financeRateError");
  const rateSel=rateForm.elements.work_type_id,rateDel=document.getElementById("financeRateDelete");
  const rateSum=()=>{const w=works.find(x=>x.id===String(rateSel.value));document.getElementById("financeRateUnit").textContent=w?w.unit:"";document.getElementById("financeRateSum").textContent=money(num(rateForm.elements.price.value)*num(rateForm.elements.volume.value))};
  const openRate=(wid="")=>{const r=wid?rateFor(wid):null,list=works.filter(w=>String(w.id)===String(wid)||!rateFor(w.id));if(!list.length)return;rateForm.reset();rateErr.hidden=true;rateForm.elements.id.value=r?.id||"";rateSel.innerHTML=(wid?"":'<option value="">Выберите вид работы</option>')+list.map(w=>`<option value="${w.id}">${esc(w.name)}${w.code?" · "+esc(w.code):""}</option>`).join("");rateSel.value=wid?String(wid):"";rateSel.disabled=!!wid;const w=works.find(x=>x.id===String(wid));rateForm.elements.price.value=r?.price??"";rateForm.elements.volume.value=w?(num(r?.volume)>0?r.volume:(w.plan||"")):"";rateForm.elements.closing_type.value=r?.closing_type||"avr";rateDel.hidden=!r;rateSum();(rateDialogEl.showModal(),fmtAll(rateDialogEl))};
  rateSel.onchange=()=>{const w=works.find(x=>x.id===String(rateSel.value));if(w&&!rateForm.elements.volume.value)rateForm.elements.volume.value=w.plan||"";rateSum()};
  rateForm.elements.price.oninput=rateSum;rateForm.elements.volume.oninput=rateSum;
  const addRate=document.getElementById("financeAddRate");if(addRate)addRate.onclick=()=>openRate();
  rateDel.onclick=async()=>{const id=rateForm.elements.id.value,wid=String(rateSel.value);if(!id)return;if(closedQty(wid)>0){rateErr.textContent="По этой работе уже есть закрывающие документы — сначала удалите их позиции.";rateErr.hidden=false;return}if(!await irConfirm("Убрать этот вид работы из договора?"))return;await api.remove(id);await reload();rateDialogEl.close();draw()};
  document.querySelectorAll("[data-rate]").forEach(b=>b.onclick=()=>openRate(b.dataset.rate));
  document.querySelectorAll("[data-rate-delete]").forEach(b=>b.onclick=async()=>{const r=rateRows().find(x=>String(x.id)===b.dataset.rateDelete);if(!r||!await irConfirm("Удалить цену и объём этого вида работы из договора? Закрывающие документы останутся."))return;await api.remove(r.id);await reload();draw()});
  document.querySelectorAll("[data-row-rate]").forEach(r=>r.onclick=e=>{if(!e.target.closest("button"))openRate(r.dataset.rowRate)});
  document.getElementById("financeRateX").onclick=()=>rateDialogEl.close();document.getElementById("financeRateCancel").onclick=()=>rateDialogEl.close();
  rateForm.onsubmit=async e=>{e.preventDefault();rateErr.hidden=true;const fd=new FormData(rateForm),id=String(fd.get("id")||""),wid=String(rateSel.value||""),price=num(fd.get("price")),volume=num(fd.get("volume")),closing=String(fd.get("closing_type")||"avr"),w=works.find(x=>x.id===wid);if(!w){rateErr.textContent="Выберите вид работы.";rateErr.hidden=false;return}if(price<=0){rateErr.textContent="Укажите цену за 1 ед. больше 0.";rateErr.hidden=false;return}if(volume<=0){rateErr.textContent="Укажите общий объём по договору больше 0.";rateErr.hidden=false;return}const done=closedQty(wid);if(volume+1e-9<done){rateErr.textContent=`Уже закрыто документами ${fmt(done)} ${w.unit} — объём по договору не может быть меньше.`;rateErr.hidden=false;return}const payload={record_type:"finance_rate",title:w.name,data:{work_type_id:w.id,work_type:w.name,unit:w.unit,price,volume,closing_type:closing}};await save(id,payload);await reload();rateDialogEl.close();draw()};

  const dialog=document.getElementById("financeDocDialog"),form=document.getElementById("financeDocForm"),itemsBox=document.getElementById("financeDocItems"),err=document.getElementById("financeDocError"),docType=form.elements.doc_type;
  const eligible=type=>works.filter(w=>{const r=rateFor(w.id);return r&&r.closing_type===type&&vol(w)>0});
  const rowOptions=(type,selected="")=>'<option value="">Выберите вид работы</option>'+eligible(type).map(w=>`<option value="${w.id}" ${String(selected)===w.id?"selected":""}>${esc(w.name)}${w.code?" · "+esc(w.code):""}</option>`).join("");
  const rowHtml=(item={},excludeId="")=>`<div class="finance-doc-item"><label>Вид работы<select name="item_work_type">${rowOptions(docType.value,item.work_type_id||"")}</select></label><label>Объём<input name="item_qty" inputmode="decimal" value="${item.qty??""}" placeholder="0"></label><div class="finance-item-price"><span>Цена</span><b data-item-price>—</b></div><div class="finance-item-amount"><span>Сумма</span><b data-item-amount>0 тг</b><small data-item-left></small></div><button type="button" class="finance-item-remove" title="Удалить позицию">×</button></div>`;
  const refreshTotal=()=>{let total=0;itemsBox.querySelectorAll(".finance-doc-item").forEach(row=>{const wid=String(row.querySelector('[name="item_work_type"]').value||""),qty=num(row.querySelector('[name="item_qty"]').value),r=rateFor(wid),amount=qty*num(r?.price);total+=amount;row.querySelector("[data-item-price]").textContent=r?money(r.price):"—";row.querySelector("[data-item-amount]").textContent=money(amount);const w=works.find(x=>x.id===wid),docId=form.elements.id.value,available=w?Math.max(0,vol(w)-closedQty(wid,docId)):0;row.querySelector("[data-item-left]").textContent=w?`Доступно: ${fmt(available)} ${w.unit}`:""}) ;document.getElementById("financeDocTotal").textContent=money(total)};
  const bindItem=row=>{const sel=row.querySelector('[name="item_work_type"]'),qty=row.querySelector('[name="item_qty"]');sel.onchange=refreshTotal;qty.oninput=refreshTotal;row.querySelector(".finance-item-remove").onclick=()=>{row.remove();refreshTotal()};refreshTotal()};
  const addItem=item=>{itemsBox.insertAdjacentHTML("beforeend",rowHtml(item,form.elements.id.value));bindItem(itemsBox.lastElementChild)};
  const refillOptions=()=>{itemsBox.querySelectorAll(".finance-doc-item").forEach(row=>{const s=row.querySelector('[name="item_work_type"]'),old=s.value;s.innerHTML=rowOptions(docType.value,old);if(![...s.options].some(o=>o.value===old))s.value="";s._irSelectUI?.refresh?.()});refreshTotal()};
  const openDoc=d=>{form.reset();itemsBox.innerHTML="";err.hidden=true;form.elements.id.value=d?.id||"";docType.value=d?.doc_type||"avr";form.elements.number.value=d?.number||"";form.elements.date.value=d?.date||new Date().toISOString().slice(0,10);document.getElementById("financeDocTitle").textContent=d?"Редактировать закрывающий документ":"Добавить закрывающий документ";arr(d?.items).forEach(addItem);if(!d?.items?.length)addItem({});(dialog.showModal(),fmtAll(dialog));docType._irSelectUI?.refresh?.();refreshTotal()};
  document.getElementById("financeAddDoc").onclick=()=>openDoc(null);document.querySelectorAll("[data-doc-edit]").forEach(b=>b.onclick=()=>openDoc(documents().find(x=>String(x.id)===String(b.dataset.docEdit))));
  document.querySelectorAll("[data-doc-delete]").forEach(b=>b.onclick=async()=>{const d=documents().find(x=>String(x.id)===String(b.dataset.docDelete));if(!d||!await irConfirm(`Удалить ${docTypeText(d.doc_type)} № ${d.number||"—"} на сумму ${money(totalDoc(d))}?`))return;await api.remove(d.id);await reload();draw()});
  document.getElementById("financeDocX").onclick=()=>dialog.close();document.getElementById("financeDocCancel").onclick=()=>dialog.close();document.getElementById("financeAddItem").onclick=()=>addItem({});docType.onchange=refillOptions;
  form.onsubmit=async e=>{e.preventDefault();err.hidden=true;const fd=new FormData(form),id=String(fd.get("id")||""),type=String(fd.get("doc_type")||"avr"),number=String(fd.get("number")||"").trim(),date=String(fd.get("date")||"");if(!number||!date){err.textContent="Укажите номер и дату документа.";err.hidden=false;return}const items=[];for(const row of itemsBox.querySelectorAll(".finance-doc-item")){const wid=String(row.querySelector('[name="item_work_type"]').value||""),qty=num(row.querySelector('[name="item_qty"]').value),w=works.find(x=>x.id===wid),r=rateFor(wid);if(!wid&&!qty)continue;if(!w||!r||r.closing_type!==type||qty<=0){err.textContent="Проверьте вид работы и объём в позициях документа.";err.hidden=false;return}const available=Math.max(0,vol(w)-closedQty(wid,id));if(qty>available+1e-9){err.textContent=`По работе «${w.name}» доступно к закрытию ${fmt(available)} ${w.unit}, указано ${fmt(qty)}.`;err.hidden=false;return}items.push({work_type_id:w.id,work_type:w.name,unit:w.unit,qty,price:num(r.price),amount:qty*num(r.price)})}if(!items.length){err.textContent="Добавьте хотя бы одну позицию.";err.hidden=false;return}const payload={record_type:"finance_document",title:`${docTypeText(type)} № ${number}`,data:{doc_type:type,number,date,items}};await save(id,payload);await reload();dialog.close();draw()};
 }
 function lockScreen(){
  fc.anyCheck().catch(()=>null).then(check=>{
   const first=!check;
   app.innerHTML=`<div class="finance-page"><div class="finance-head"><button class="back" id="financeBack">← Назад</button><div><h1>Финансовая отчетность</h1><p>${esc(object.name||"")}</p></div></div><section class="finance-card finance-lock"><form id="financeLock" novalidate data-view-form><h2>${first?"Задайте пароль финансов":"Пароль финансов"}</h2><label>Пароль<input type="password" name="pw" autocomplete="off" required></label>${first?'<label>Повторите<input type="password" name="again" autocomplete="off" required></label>':""}<div class="finance-form-error" id="financeLockError" hidden></div><div class="actions"><button type="submit" class="primary">Открыть</button></div></form></section></div>`;
   document.getElementById("financeBack").onclick=()=>location.hash=`/objects/object/${oid}`;
   const f=document.getElementById("financeLock"),err=document.getElementById("financeLockError");f.elements.pw.focus();
   f.onsubmit=async e=>{e.preventDefault();err.hidden=true;const b=f.querySelector("button[type=submit]");b.disabled=true;
    try{await fc.unlock(f.elements.pw.value,f.elements.again?.value);await fc.sealAll().catch(e=>console.warn("Finance encryption:",e));window.irFinancePage(oid)}
    catch(x){err.textContent=String(x?.message||x);err.hidden=false;b.disabled=false}}
  })
 }
 draw();
};
;

/* #27: src/scheme-page.js */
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
 function paintEditState(){const info=editInfo3d(),n=(editStage?stageOps(editStage.ops).length:0)+info.n;
  const b=document.getElementById("schemeEditSave");if(b){b.textContent=n?`Сохранить (${n})`:"Сохранить";b.disabled=!n}
  const w=document.getElementById("schemeEditWord");if(w)w.textContent=n?`Правок: ${n}`:"Правок нет";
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
    catch(error){alert("Не удалось вернуть: "+String(error?.message||error).replace(/^Error invoking remote method '[^']+': (Error: )?/,""))}paint()})};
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
 function editTopHtml(){return`<div class="scheme-edit-top" role="toolbar" aria-label="Режим редактирования"><b>✎ Редактирование</b><small id="schemeEditWord">Правок нет</small><button type="button" id="schemeEditUndo" title="Отменить последнюю правку (Ctrl+Z)" disabled>↶ Отменить</button><button type="button" id="schemeEditRedo" title="Повторить (Ctrl+Y)" disabled>↷ Повторить</button><button type="button" id="schemeEditLog" title="Все правки схемы: когда, кто, что — и возврат">🕘 Журнал правок</button><span class="scheme-edit-gap"></span><button type="button" class="ok" id="schemeEditSave" disabled>Сохранить</button><button type="button" id="schemeEditCancel">Выйти без сохранения</button></div>`}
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
  document.getElementById("schemeEditUndo")?.addEventListener("click",editUndo);document.getElementById("schemeEditLog")?.addEventListener("click",openFixLog);document.getElementById("schemeEditRedo")?.addEventListener("click",editRedo);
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
 function editEnter(){if(!canWrite()||editOn)return;editOn=true;editStage=newStage();draw()}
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
   }catch(error){alert(`Сохранено ${Math.max(0,i-1)} из ${ops.length} правок. Остальные не записались: `+String(error?.message||error))}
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
  const keep=!!editStage;editStage=null;try{return await fn()}finally{if(keep&&editOn)editStage=newStage()}};
 await readLock();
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
 let porchMade=[],specsKm=null,frameMode=true,selectedId="",activeWorkId="",activeScheme="all",rows=[],markRows=[],workRows=[],gridXSpans=[],gridYSpans=[],spanX=targetSpanX,spanY=targetSpanY,axisXPos=new Map(),axisYPos=new Map(),labelsVisible=false,dimensionsVisible=false,hiddenGroups=new Set(),hiddenSections=new Set(),confFilter="all",statusFilter="all",levelMin="",levelMax="",layersPanelOpen=false,elementSearch="",pickerScrollTop=0,previewFullscreen=false,previewNativeFullscreen=false,previewOriginalOverflow="";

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
 const cutBands=()=>[
  ...axesX.slice(0,-1).map((axis,i)=>({id:"x:"+axis+":"+axesX[i+1],axis:"X",label:axis+"–"+axesX[i+1],index:i})),
  ...axesY.slice(0,-1).map((axis,i)=>({id:"y:"+axis+":"+axesY[i+1],axis:"Y",label:axis+"–"+axesY[i+1],index:i}))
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
 [rows,markRows,workRows]=await Promise.all([schemeApi.list().catch(()=>[]),root.section("marks").list().catch(()=>[]),root.section("work-types").list().catch(()=>[])]);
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
   syncNotice={ok:false,text:"Не удалось обновить ведомость: "+String(e?.message||e)}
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
 const statusCounts=()=>{
  const m=activeMarks(),placed=records(),total=m.reduce((acc,x)=>acc+(markProgress(x)?.total||0),0),mounted=m.reduce((acc,x)=>acc+(markProgress(x)?.mounted||0),0),partial=placed.filter(x=>effectiveStatus(x)==="partial").length,done=placed.filter(x=>effectiveStatus(x)==="mounted").length;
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
 const sectionOfRecord=c=>{const s=String(c?.source_section||(c?.import_batch?"КМД":sectionOfWork(recordWorkId(c)||c?.work_type_id)));return s==="КМД"&&/^\s*КМ\d*(?![\dД])/u.test(String(c?.source_sheet||""))?"КМ":s};
 const sectionsPresent=()=>{const m=new Map();for(const c of records()){const k=sectionOfRecord(c);m.set(k,(m.get(k)||0)+1)}return[...m].sort((a,b)=>["КМ","КМД","АР","ТХ","Вручную"].indexOf(a[0])-["КМ","КМД","АР","ТХ","Вручную"].indexOf(b[0]))};
 const isShown=c=>{if(hiddenGroups.has(recordMarkGroup(c).key))return false;if(hiddenSections.size&&hiddenSections.has(sectionOfRecord(c)))return false;if(confFilter==="sure"&&isPreliminary(c)||confFilter==="prelim"&&!isPreliminary(c))return false;if(statusFilter!=="all"&&effectiveStatus(c)!==statusFilter)return false;const start=num(c.z0_mm),end=num(c.end_z_mm??c.z1_mm??8400),mid=geometry(c)==="bent"?num(c.mid_z_mm):start,lo=Math.min(start,end,mid),hi=Math.max(start,end,mid),min=String(levelMin).trim()===""?null:Number(levelMin),max=String(levelMax).trim()===""?null:Number(levelMax);if(min!==null&&Number.isFinite(min)&&hi<min)return false;if(max!==null&&Number.isFinite(max)&&lo>max)return false;return true};
 const columns=()=>records().filter(isShown).map(c=>({...c,...coord(c),status:effectiveStatus(c)}));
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
   }catch(error){alert("Не удалось удалить элемент: "+String(error?.message||error))}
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
   }catch(error){alert("Не удалось удалить: "+String(error?.message||error))}
  };
  removeManyNow=removeMany;
  // (the specifications of the КМ for the page «Ведомость металла» — once; the 3D drawn again when they come)
  if(specsKm===null){specsKm=[];window.irSchemeSpecsReload=specsReload;specsReload()}
  window.irThreeSchemeView.render(box,{
   objectId:oid,axesX:[...axesX],axesY:[...axesY],spanX,spanY,gridDirX,gridDirY,
   gridX:Object.fromEntries(axisXPos),gridY:Object.fromEntries(axisYPos),
   elements:members.map(c=>({...c,scheme_group:recordMarkGroup(c).key,role:recordRole(c),work:recordWorkId(c)||(frameMode?"":String(activeWorkId||""))})),
   // (the work types with their names: the page «Ведомость металла» of the 3D — a tab to each, beside its specification КМ)
   works:enabledWorks().map(w=>({id:w.id,label:w.name+(w.code?" · "+w.code:"")})),
   specs:specsKm,trimFixes:trimFixes(),removedTrims:removedTrimsNow(),
   selected:selectedId,
   maxZ:members.reduce((m,c)=>Math.max(m,num(c.z0),num(c.z2),num(c.mz)),0),
   colorMode:schemeColorMode,showLabels:labelsVisible,showDimensions:dimensionsVisible,
   background:currentBackground(),backgroundColor:currentCustomBackground(),
   canEdit:Boolean(canEdit()&&(activeWorkId||frameMode)),
   editGlobal:editOn,
   // Marks with their remaining quantity for placing new members by clicks.
   marks:addMarks().map(m=>{const q=markPlacement(m);return{id:m.id,title:markLabel(m),mark:m.mark||m.title,total:q.total,placed:q.placed,left:q.left,geometry:isTrimMark(m)?"trim":guessGeometry(m),panel:isPanelMark(m),work:markWork(m)}}),
   works:enabledWorks().map(w=>({id:w.id,name:workTitle(w)})),porchMade,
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
   onFirstPaint:()=>{opened=true;rebuildBar(1);loading.done()}
  })
 }

 // The scheme as one HTML file for viewing without the program (src/scheme-export-html.js): what is on the screen now
 // — this scheme, its grid and elements with their kinds, sections, statuses and the marks register; no editing.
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
  const list=records().map(c=>{const p={...c,...coord(c)},g=recordMarkGroup(c),lm=linkedMark(c),pr=markProgress(lm),name=String(lm?.name||"").trim()||String(c.mark_name||""),day=mountDay(lm,pr);
   return{id:String(c.id),mark:String(c.mark||""),mark_name:name,title:String(name||c.title||""),type_name:String(c.type_name||FITTING_LABEL[p.ft]||geometryLabel(p.geometryType)),
    section:sectionShown(p),profile:profileShown(p),status:effectiveStatus(c),scheme_group:g.key,role:recordRole(c),axisX:p.axisX,axisY:p.axisY,axisText:axisText(p),
    x:p.x,y:p.y,x2:p.x2,y2:p.y2,z0:p.z0,z1:p.z1,z2:p.z2,mx:p.mx,my:p.my,mz:p.mz,r:p.r,ri:p.ri,open:p.open,sa:p.sa,sw:p.sw,cr:p.cr,lay:p.lay,ft:p.ft,fd:p.fd,geometryType:p.geometryType,
    progress:pr&&pr.total>0?pr:null,draft:false,draft_doc:String(c.source_import_doc||""),work:workOf(c),
    // What the 3D draws a member by: its rolled section, a truss or a lattice column, the base, the joint and the nodes of
    // the drawings — without them the exported scheme showed conventional sections, trusses as beams and no bolts.
    profile_name:String(c.profile_name||""),profile_standard:String(c.profile_standard||""),section_type:String(c.section_type||""),type_key:String(c.type_key||""),
    truss:c.truss||undefined,column:c.column||undefined,base:c.base||undefined,rotation_deg:num(c.rotation_deg)||undefined,steel:c.steel||undefined,joint:c.joint||undefined,drill:Array.isArray(c.drill)?c.drill:undefined,cuts:Array.isArray(c.cuts?.rows)?c.cuts:undefined,parts:Array.isArray(c.parts?.rows)?c.parts:undefined,plates:Array.isArray(c.plates?.rows)||Array.isArray(c.plates?.gussets)?c.plates:undefined,place:Array.isArray(c.place?.rows)?c.place:undefined,bevels:Array.isArray(c.bevels?.rows)?c.bevels:undefined,cross:c.cross||undefined,flat:c.flat||undefined,nodes:c.nodes||undefined,
    // How fully the drawings determined it and its section: the exported page shows the same pale «предварительно».
    preliminary:isPreliminary(c)||undefined,instance_status:INSTANCE_STATUS[c.instance_status]?String(c.instance_status):undefined,
    instance_reasons:Array.isArray(c.instance_reasons)&&c.instance_reasons.length?c.instance_reasons.map(String).slice(0,5):undefined,source_section:sectionOfRecord(c),source_sheet:c.source_sheet?String(c.source_sheet):undefined,source_file:c.source_file?String(c.source_file):undefined,
    param_sources:c.param_sources&&typeof c.param_sources==="object"?c.param_sources:undefined,
    // The card in plain words of the exported page (src/scheme-element-card.js): what a new analysis gives after an edit,
    // what to check, an element placed by hand.
    pdf_new:c.pdf_new&&typeof c.pdf_new==="object"?c.pdf_new:undefined,check_note:c.check_note?String(c.check_note):undefined,manual:c.import_batch||c.ft==="porch_part"?undefined:true,
    engineer_confirmed:c.engineer_confirmed&&typeof c.engineer_confirmed==="object"?c.engineer_confirmed:undefined,engineer_edited:c.engineer_edited?true:undefined,
    // The top of the card as in the report of 21.10.2026: the day of mounting, the sheet, the mass of the КМД.
    status_date:day.date||undefined,status_more:day.more||undefined,sheet:sheetOfRecord(c)||undefined,mass_kmd:markMass(c,lm)||undefined}});
  if(!list.length)return null;
  const counts=new Map();for(const c of list){const g=counts.get(c.scheme_group)||{key:c.scheme_group,label:recordMarkGroup(records().find(r=>String(r.id)===c.id)).label,count:0};g.count++;counts.set(c.scheme_group,g)}
  // All the work types together: the exported page can show each apart, as the scheme does.
  const workCounts=new Map();for(const c of list){const w=workCounts.get(c.work)||{id:c.work,label:c.work?String(liveWorks.get(c.work).work_type||"Без названия")+([liveWorks.get(c.work).project_code,liveWorks.get(c.work).project_code_2].filter(x=>String(x||"").trim()).map(x=>" · "+x).join("")):"Без вида работ",count:0};w.count++;workCounts.set(c.work,w)}
  const currentWork=frameMode?null:enabledWorks().find(w=>w.id===activeWorkId);
  // (снимки узлов с листов чертежей, уже сделанные, — в выгрузку и отчёт: страница «Узлы и стыки» показывает их там же, 1.12.140)
  let nodeCrops=null;try{nodeCrops=await irProject.ai?.invoke?.("ai-documents:node-crops",{objectId:oid})||null}catch(_error){nodeCrops=null}
  // (the specifications of the КМ of these work types — the page «Ведомость металла» of the exported scheme and the report)
  let specs=[];try{const all=await irProject.ai?.invoke?.("ai-documents:specs-km"),nc=v=>String(v||"").replace(/\s+/g,"").replace(/[.\-–_]/g,"").toUpperCase(),labs=[...workCounts.values()].map(w=>nc(w.label));
   // (all of them: the 3D finds the one of each work type — by the code in its name, the files or the volume of its sheets)
   specs=Array.isArray(all)?all:[];void labs}catch(_error){specs=[]}
  // (the sections switched off on the scheme of the program — off in the exported scheme and the report too, 03.12.2026)
  let secOff=[];try{const v=JSON.parse(localStorage.getItem("irSecOff:"+oid)||"[]");secOff=Array.isArray(v)?v.map(String):[]}catch(_e){secOff=[]}
  return{objectId:oid,nodeCrops,specs,porchMade,trimFixes:trimFixes(),removedTrims:removedTrimsNow(),secOff,object:{name:String(object.name||object.title||""),short:String(object.short_name||""),address:String(object.address||"")},title:activeGroup()?.label||"Все",
    axesX:[...axesX],axesY:[...axesY],spanX,spanY,gridDirX,gridDirY,gridX:Object.fromEntries(axisXPos),gridY:Object.fromEntries(axisYPos),background:currentBackground(),
    elements:list,groups:[...counts.values()].sort((a,b)=>b.count-a.count),summary:statusCounts(),
    work:frameMode?(workCounts.size>1?"Все виды работ":""):currentWork?currentWork.name+(currentWork.code?" · "+currentWork.code:""):"",works:frameMode&&workCounts.size>1?[...workCounts.values()].sort((a,b)=>b.count-a.count):[]}
 }
 async function exportSchemeHtml(btn){
  if(!window.irSchemeHtmlExport){alert("Выгрузка схемы в HTML недоступна — обновите программу.");return}
  const old=btn?.textContent;if(btn){btn.disabled=true;btn.textContent="Выгрузка…"}
  try{
   const data=await exportSchemeData();
   if(!data){alert("На схеме нет элементов для выгрузки.");return}
   const saved=await window.irSchemeHtmlExport.save(data);
   if(saved)alert("Монтажная схема сохранена:\n"+saved)
  }catch(error){alert("Не удалось выгрузить схему: "+String(error?.message||error))}
  finally{if(btn){btn.disabled=false;btn.textContent=old}}
 }
 // The montage scheme by a link (the engineer, 11.11.2026 «как получить ссылку на монтажную схему?» — «добавь»): the page
 // of the «HTML» button goes to the company's server (src/report-links.js, kind "scheme" — a link of its own per object,
 // the report's link apart); the dialog — the report's one (src/object-export-html.js, irReportLinkDialog).
 async function shareSchemeLink(btn){
  if(!window.irSchemeHtmlExport){alert("Выгрузка схемы недоступна — обновите программу.");return}
  const old=btn?.textContent;if(btn){btn.disabled=true;btn.textContent="Отправка…"}
  try{
   const data=await exportSchemeData();
   if(!data){alert("На схеме нет элементов для ссылки.");return}
   const html=await window.irSchemeHtmlExport.build(data);
   const r=await irProject.ai.invoke("ai-settings:server-report-share",{objectId:data.objectId,objectName:data.object.name,label:data.object.short||data.object.name,title:"Монтажная схема, "+(data.object.name||"Объект"),html,kind:"scheme"});
   if(r?.link)schemeDigest(data).then(sig=>{try{localStorage.setItem(autoLinkKey(data.objectId),sig)}catch(_e){}});
   if(typeof window.irReportLinkDialog!=="function"&&typeof window.irLazy==="function")await window.irLazy("export").catch(()=>null);
   if(typeof window.irReportLinkDialog==="function")window.irReportLinkDialog(data.objectId,r,"scheme");
   else if(r?.link?.url){try{await navigator.clipboard.writeText(r.link.url)}catch(_e){}alert("Ссылка на монтажную схему скопирована:\n"+r.link.url)}
  }catch(error){alert("Не удалось сделать ссылку: "+String(error?.message||error).replace(/^Error invoking remote method '[^']+': (Error: )?/,""))}
  finally{if(btn){btn.disabled=false;btn.textContent=old}}
 }
 // The scheme link keeps itself fresh (the engineer, 18.11.2026 «как нам сделать так чтобы я тебе постоянно не загружал схему»
 // — «по ссылке она автоматически сама обновлялась, а ты оттуда брал»): once the object has a scheme link («🔗 Ссылка»), the
 // whole scheme (all work types, the general view) goes to the same address by itself a minute after the scheme changed —
 // a placement, an edit, a status. Nothing is sent when nothing changed (a digest of the members and the grid), when no link
 // was made, when not signed in; no window, no message — the manual button shows the dialog as before.
 let autoLinkTimer=0,autoLinkBusy=false;
 const AUTO_LINK_WAIT=60e3,autoLinkKey=id=>"ir-scheme-autolink."+id;
 async function schemeDigest(data){
  const text=JSON.stringify({e:data.elements,x:data.gridX,y:data.gridY,w:data.works});
  try{const h=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(text));return [...new Uint8Array(h)].map(b=>b.toString(16).padStart(2,"0")).join("")}
  catch(_e){let a=0;for(let i=0;i<text.length;i++)a=(a*31+text.charCodeAt(i))|0;return text.length+":"+a}
 }
 // (the module of the HTML page is loaded with the 3D, after the first drawing — not asked here, 1.12.221 never started:
 // the engineer, 18.11.2026 «ничего нет там»; it is loaded when the timer comes)
 const autoLinkOk=()=>frameMode&&activeScheme==="all"&&typeof irProject!=="undefined"&&Boolean(irProject?.ai?.invoke);
 // (one timer at a time, not put off by each drawing: the scheme draws itself anew often — a timer moved at each drawing
 // may never come; the first check 5 s after the scheme opened; the mark on the button put back after the drawing)
 let autoLinkFirst=true,autoLinkLast=null;
 function autoLinkLater(){
  if(autoLinkLast)setTimeout(()=>autoLinkMark(autoLinkLast[0],autoLinkLast[1],true),0);
  if(autoLinkTimer||!autoLinkOk())return;
  autoLinkTimer=setTimeout(()=>{autoLinkTimer=0;autoLinkNow()},autoLinkFirst?5e3:AUTO_LINK_WAIT);autoLinkFirst=false
 }
 async function autoLinkNow(){
  // (unsaved edits of the mode of editing do not go to the link — after «Сохранить» it updates)
  if(editStage){autoLinkLater();return}
  if(autoLinkBusy||!autoLinkOk()||!document.getElementById("schemeShareLink"))return;
  autoLinkBusy=true;
  try{
   if(!window.irSchemeHtmlExport&&typeof window.irLazy==="function")await window.irLazy("scheme").catch(()=>null);
   if(!window.irSchemeHtmlExport){autoLinkMark("⚠","Ссылка не обновилась сама: модуль выгрузки схемы не загрузился");return}
   const data=await exportSchemeData();if(!data)return;
   const sig=await schemeDigest(data);let last="";try{last=localStorage.getItem(autoLinkKey(data.objectId))||""}catch(_e){}
   if(last===sig){autoLinkMark("✓","Схема по ссылке такая же, как в программе"+autoLinkWhen(data.objectId));return}
   const info=await irProject.ai.invoke("ai-settings:server-report-link",{objectId:data.objectId,kind:"scheme"});
   if(!info?.link){autoLinkMark("","Ссылки на схему ещё нет — нажмите, чтобы сделать; потом она будет обновляться сама"+(info?.error?" · "+info.error:""));return}
   autoLinkMark("…","Отправляю схему по ссылке…");
   const html=await window.irSchemeHtmlExport.build(data);
   await irProject.ai.invoke("ai-settings:server-report-share",{objectId:data.objectId,objectName:data.object.name,label:data.object.short||data.object.name,title:"Монтажная схема, "+(data.object.name||"Объект"),html,kind:"scheme"});
   try{localStorage.setItem(autoLinkKey(data.objectId),sig);localStorage.setItem(autoLinkKey(data.objectId)+".at",new Date().toISOString())}catch(_e){}
   autoLinkMark("✓","Схема по ссылке обновлена сама"+autoLinkWhen(data.objectId))
  }catch(error){
   // (the engineer sees why it did not go — on the button and in the log of the window; 18.11.2026 the link stayed old with no word why)
   const why=String(error?.message||error).replace(/^Error invoking remote method '[^']+': (Error: )?/,"");
   autoLinkMark("⚠","Ссылка не обновилась сама: "+why);try{console.warn("autoLink",error)}catch(_e){}
  }finally{autoLinkBusy=false}
 }
 function autoLinkWhen(id){let at="";try{at=localStorage.getItem(autoLinkKey(id)+".at")||""}catch(_e){}const d=at?new Date(at):null;return d&&!isNaN(d)?" — "+d.toLocaleString("ru-RU",{day:"2-digit",month:"2-digit",hour:"2-digit",minute:"2-digit"}):""}
 function autoLinkMark(sign,text,again){
  if(!again)autoLinkLast=[sign,text];const b=document.getElementById("schemeShareLink");if(!b||b.disabled)return;
  b.textContent="🔗 Ссылка"+(sign?" "+sign:"");b.title=text+". Нажмите — ссылка и окно с ней."
 }
 let pickerCollator=null;
 // (a trim shown by its position and kind — «поз. 39 · Примыкание кровли к стене», not «Нщ» for all of them: the engineer
 // 20.11.2026 «что есть что из фасонки вообще не понятно»)
 function markShown(c){const l=c?.lay||c?.layout,ft=String(c?.ft||c?.fitting_type||""),pos=ft==="trim"&&l?.shape?.pos;if(ft!=="trim")return String(c?.mark||"");
  const nm=String(c?.mark_name||"").trim();return(pos?"поз. "+pos:String(c?.mark||"Нщ"))+(nm?" · "+nm:"")}
 const trimSketch=(lay,W,H)=>window.irSchemeElementCard?.trimSketch?.(lay,W,H)||"";
 function pickerRecords(){
  // (one comparer for the whole list: the comparison of strings with options built a new one at each of the ~60 000 comparisons of
  // 5000 members, and the list is drawn anew at every choice on the scheme — «монтажная схема подвисает», 03.11.2026)
  pickerCollator||=new Intl.Collator("ru",{numeric:true,sensitivity:"base"});
  return records().map(c=>({...c,...coord(c),status:effectiveStatus(c)})).sort((a,b)=>pickerCollator.compare(String(a.mark||""),String(b.mark||""))||Number(a.id)-Number(b.id))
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
  try{const card=await irProject.ai.invoke("ai-montage:element-card",{objectId:oid,key:c.source_import_key||"",mark:c.mark,file:c.source_file||"",sheet:String(c.source_sheet||""),pos,ft:c.ft,kind});markCards.set(key,card);if(box.isConnected)show(card)}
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
  catch(error){if(box.isConnected)box.innerHTML=`<div class="scheme-mark-card"><small class="scheme-mark-card-error">Чертёж марки не прочитан: ${esc(String(error?.message||error).replace(/^Error invoking remote method[^:]*: (Error: )?/,""))}</small></div>`}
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
  const m=num(linked?.mass_kg);if(m>0)return m;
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
   catch(error){if(st)st.textContent="Не сохранено: "+String(error?.message||error)}finally{if(btn)btn.disabled=false}};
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
  const undo=async(list,btn)=>{if(btn)btn.disabled=true;try{for(const r of list){await schemeApi.update(r.id,{record_type:"scheme_trim_fix",title:r.title,data:{...r.data,undone:new Date().toISOString()}});r.data={...r.data,undone:true}}refreshAfterMemberChange()}catch(error){if(st)st.textContent="Не вернулось: "+String(error?.message||error)}finally{if(btn)btn.disabled=false}};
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
    doc:String(c.source_import_doc||""),src_section:c.source_section?sectionOfRecord(c):"",src_sheet:String(c.source_sheet||""),src_file:String(c.source_file||""),instance_status:String(c.instance_status||""),preliminary:isPreliminary(c),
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
   Object.assign(e,{status_date:day.date,status_more:day.more,sheet:sheetOfRecord(c),mass_kmd:markMass(c,linked),model:V?.card?.(c.id)||null,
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
   catch(error){alert(String(error?.message||error));b.disabled=false}}));
  bindTrimFix(panel,c,pk,fixedHere);
  // The journal of edits: the element as it is now, what the program placed and the comment (src/ai-training.js).
  panel.querySelector("[data-scheme-journal]")?.addEventListener("click",async e=>{
   const btn=e.currentTarget,state=panel.querySelector("[data-scheme-journal-state]"),note=panel.querySelector("[data-scheme-journal-note]");btn.disabled=true;
   try{const r=await irProject.ai.invoke("ai-montage:journal-add",{objectId:oid,elementId:String(c.id),comment:note?.value||""});
    const t=journalStamp(r.entry.text);journalSent.set(String(c.id),t);if(state)state.textContent="В журнале: "+t;if(note)note.value=""}
   catch(error){if(state)state.textContent="Не записано: "+String(error?.message||error).replace(/^Error invoking remote method[^:]*: (Error: )?/,"")}
   finally{btn.disabled=false}
  });
  const confirmBy=async(ids,btn)=>{
   if(btn)btn.disabled=true;
   try{const n=await confirmElements(ids);if(!n)alert("Нечего подтверждать: элементы уже подтверждены или удалены.")}
   catch(error){alert("Не подтверждено: "+String(error?.message||error))}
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
   }catch(error){alert(`Удалено ${n} из ${ids.length}: `+String(error?.message||error))}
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
   }catch(error){showGridError("Не удалось сохранить сетку: "+String(error?.message||error))}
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
   }catch(error){err.textContent="Не удалось проверить остатки по схеме: "+String(error?.message||error);err.hidden=false;return}
   if(!id&&isTrimMark(m)){
    const tpl=trimTemplateOf(m.id)||allRecords().find(r=>trimLay(r));
    if(tpl){const ax=String(fd.get("axis_x")||""),ay=String(fd.get("axis_y")||""),ex=String(fd.get("end_axis_x")||""),ey=String(fd.get("end_axis_y")||"");
     try{await createTrimPiece({template:tpl.id,markId:m.id,start:{ax,ay,dx:num(fd.get("offset_x_mm")),dy:num(fd.get("offset_y_mm")),z:String(fd.get("z0_mm")??"")},
      end:{ax:ex,ay:ey,dx:num(fd.get("end_offset_x_mm")),dy:num(fd.get("end_offset_y_mm")),z:String(fd.get("z1_mm")??"")}})}
     catch(error){err.textContent=String(error?.message||error);err.hidden=false;return}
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
   }catch(error){err.textContent="Не удалось сохранить элемент: "+String(error?.message||error);err.hidden=false}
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
   }catch(e){reportError("Не удалось прочитать пример: "+String(e?.message||e))}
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
   try{rows=await schemeApi.list()}catch(e){reportError("Элементы добавлены, но перечитать базу не удалось: "+String(e?.message||e));return}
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
  document.getElementById("schemeDeleteView")?.addEventListener("click",async()=>{const v=activeView();if(!v||!confirm(`Удалить сетку «${v.data?.name||v.title}»? Все элементы останутся на Общей схеме.`))return;try{await schemeApi.remove(v.id);rows=await schemeApi.list();activeScheme="all";selectedId="";refreshGridModel();draw()}catch(e){alert("Ошибка удаления сетки: "+String(e?.message||e))}});
  form.onsubmit=async e=>{e.preventDefault();err.hidden=true;const id=String(form.elements.view_id.value||""),name=String(form.elements.view_name.value||"").trim(),groups=[...form.querySelectorAll('input[name="mark_group"]:checked')].map(el=>el.value);
   if(!name||!groups.length){err.textContent="Введите название сетки и выберите минимум один вид марок.";err.hidden=false;return}
   if(customViews().some(v=>String(v.id)!==id&&norm(v.data?.name||v.title)===norm(name))){err.textContent="Такая сетка уже существует.";err.hidden=false;return}
   const old=customViews().find(v=>String(v.id)===id),data={...old?.data,entity_type:"scheme_view",work_type_id:activeWorkId,name,mark_groups:groups,grid:old?.data?.grid||JSON.parse(JSON.stringify(baseGrid()))};
   try{const saved=id?await schemeApi.update(id,{record_type:"scheme_view",title:name,data}):await schemeApi.create({record_type:"scheme_view",title:name,data});rows=await schemeApi.list();const v=customViews().find(v=>String(v.id)===String(saved?.id||id))||customViews().find(v=>v.data?.name===name);
    activeScheme=v?"view:"+v.id:"all";selectedId="";refreshGridModel();dlg.close();draw()
   }catch(e){err.textContent="Ошибка сохранения сетки: "+String(e?.message||e);err.hidden=false}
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
  }catch(error){alert("Не удалось очистить схему: "+String(error?.message||error).replace(/^Error invoking remote method '[^']+': (Error: )?/,""))}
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
  }catch(error){if(btn)btn.disabled=false;alert("Не удалось изменить запрет: "+String(error?.message||error).replace(/^Error invoking remote method '[^']+': (Error: )?/,""))}
 }
 async function clearMissing(){
  if(!canEdit())return;
  const n=leftovers().length;if(!n)return;
  if(!confirm("Удалить элементы, которых нет в новом анализе чертежей ("+n+")? Это остатки прежних расстановок; смонтированные и изменённые вами остаются. Копия сохранится — её можно вернуть кнопкой «Вернуть».")){restoreKeyboardAfterConfirm();return}
  restoreKeyboardAfterConfirm();
  try{
   const r=await irProject.ai.invoke("ai-montage:clear-scheme",{objectId:oid,missing:true});
   schemeSnapshot=r.snapshot;await loadTrashCount();rows=await schemeApi.list().catch(()=>rows);if(selectedId&&!allRecords().some(x=>x.id===selectedId))selectedId="";draw()
  }catch(error){alert("Не удалось убрать элементы: "+String(error?.message||error).replace(/^Error invoking remote method '[^']+': (Error: )?/,""))}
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
  }catch(error){alert("Не удалось удалить предварительные элементы: "+String(error?.message||error).replace(/^Error invoking remote method '[^']+': (Error: )?/,""))}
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
  }catch(error){alert("Не удалось вернуть схему: "+String(error?.message||error).replace(/^Error invoking remote method '[^']+': (Error: )?/,""))}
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
   lockBanner=lockRow?`<div class="scheme-lock-banner" role="status">🔒 <b>Схема запрещена к редактированию</b>${lockWho?`<span>${esc(lockWho)}</span>`:""}<small>Изменения вручную, расстановка по чертежам и автоматические изменения не вносятся, пока запрет не снимут.</small></div>`:"",
   emptyOverlay=activeWorkId?(s.total?"":`<div class="scheme-empty-overlay"><b>Схема пока пустая</b><span>Нажмите «Добавить элемент» и выберите марку для этой монтажной схемы${window.irAiRecognitionPage?" или загрузите чертежи в «ИИ-распознавание»":""}.</span></div>`):`<div class="scheme-empty-overlay"><b>Монтажная схема не включена</b><span>Откройте «Виды работ» и включите галочку «Нужна монтажная схема» у нужного вида работ.</span></div>`;
  app.innerHTML=`<div class="scheme-page${editOn?" scheme-editing":""}">${editOn?editTopHtml():""}
   <div class="scheme-head"><button class="back" id="schemeBack">← Назад</button><div><h1>Монтажная схема</h1><p>${esc(object.name||"")}${frameMode?"":currentWork?` · ${esc(currentWork.name)}`:""} · ${esc(activeGroup().label)}</p></div><div class="scheme-head-actions">${window.irAiRecognitionPage?`<a class="scheme-grid-button scheme-ai-button" id="schemeAiRecognition" href="#/objects/object/${esc(oid)}/ai-recognition" title="Загрузить чертежи КМ / КМД / АР и расставить элементы на этой схеме">ИИ-распознавание</a>`:""}<label class="scheme-type-select-wrap work"><span>Режим / вид работ</span><select id="schemeWorkSelect">${workOptions}</select></label><label class="scheme-type-select-wrap"><span>Схема</span><select id="schemeTypeSelect" ${frameMode||activeWorkId?"":"disabled"}>${groupOptions}</select></label>${editAction}${editActions}${lockAction}${ownWindowAction()}</div></div>${lockBanner}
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
     <span class="scheme-visible-counter">На экране: <b>${shownNow.length}</b> из ${s.total}</span>
    </div>
   </section>
   <div class="scheme-workspace ${sidePanelOpen?"":"side-off"}">${editOn?editToolsHtml():""}
    <section class="scheme-stage scheme-three-stage ${previewFullscreen?"scheme-preview-fullscreen":""}" id="schemePreviewStage" aria-label="Предпросмотр монтажной схемы" data-scheme-background="${currentBackground()}" data-scheme-contrast="${backgroundIsDark()?"dark":"light"}" style="--scheme-custom-background:${currentCustomBackground()}">
     <div class="scheme-stage-toolbar"><div class="scheme-preview-title"><b>Монтажная схема · ${esc(activeGroup().label)}</b><span>${s.total} элементов · 3D</span></div>
      <div class="scheme-toolbar-actions"><button type="button" id="schemeExportHtml" class="scheme-fullscreen-toggle" title="Выгрузить монтажную схему в HTML: 3D, фильтры, карточки элементов — без редактирования">⇩ HTML</button><button type="button" id="schemeShareLink" class="scheme-fullscreen-toggle" title="Ссылка на эту монтажную схему: открывается в браузере и на телефоне без программы — только просмотр">🔗 Ссылка</button><button type="button" id="schemeFullscreenToggle" class="scheme-fullscreen-toggle" title="${previewFullscreen?"Закрыть полноэкранный просмотр":"Предпросмотр схемы на весь экран"}">${previewFullscreen?"✕ Закрыть":"⛶ На весь экран"}</button><button type="button" id="schemeBackgroundToggle" class="scheme-background-toggle" aria-pressed="${backgroundIsDark()}" title="${backgroundIsDark()?"Светлый фон":"Тёмный фон"}" aria-label="${backgroundIsDark()?"Светлый фон":"Тёмный фон"}">${backgroundIcon()}</button><button type="button" id="schemeToggleLabels" class="${labelsVisible?"on":""}" title="Показать марки элементов">Подписи</button><button type="button" id="schemeToggleDimensions" class="${dimensionsVisible?"on":""}" title="Показать межосевые размеры сетки">Размеры</button></div>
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
  document.getElementById("schemeConfFilter")?.addEventListener("change",e=>{confFilter=e.target.value;updateLayerVisibility()});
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
;

/* #28: src/additional-works-page.js */
"use strict";
window.irAdditionalWorksPage=async function(objectId,route={}){
 const oid=String(objectId||""),app=document.getElementById("app"),root=irProject.data.forObject(oid),reportsApi=root.section("reports");
 const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
 const arr=v=>Array.isArray(v)?v:[];
 const unit=v=>String(v??"").trim()||"—";
 const number=v=>{const n=Number(String(v??"").replace(/\s/g,"").replace(",","."));return Number.isFinite(n)?n:null};
 const value=v=>{const n=number(v);return n==null?"—":n.toLocaleString("ru-RU",{maximumFractionDigits:4})};
 const date=v=>{const t=String(v||"");if(/^\d{4}-\d{2}-\d{2}/.test(t))return t.slice(8,10)+"."+t.slice(5,7)+"."+t.slice(0,4);return t||"—"};
 const legacyId=(rid,index)=>"EW-"+String(rid)+"-"+String(index+1);
 const listRoute="/objects/object/"+encodeURIComponent(oid)+"/extra-works";
 const itemRoute=id=>listRoute+"/"+encodeURIComponent(id);
 const canEdit=()=>window.irAccess?window.irAccess.canEdit("extra-works"):false;
 const safeAct=act=>act&&typeof act==="object"&&typeof act.path==="string"&&act.path?{path:act.path,name:String(act.name||"Подписанный акт")}:null;
 const sections=await Promise.all([irProject.data.objects.get(oid),reportsApi.list()]);
 let [object,reportRows]=sections;
 if(!object){location.hash="/objects";return}
 // Assign each old additional-work line its own permanent ID, retaining its report and data.
 if(canEdit()){
  const normalized=[];
  for(const report of arr(reportRows)){
   const previous=arr(report.data?.additional_works);
   if(!previous.some(w=>!w?.id&&!w?.work_id)){normalized.push(report);continue}
   const additional_works=previous.map((w,i)=>({...w,id:String(w?.id||w?.work_id||legacyId(report.id,i))}));
   try{
    await reportsApi.update(report.id,{record_type:report.record_type||"item",title:report.title||"",data:{...(report.data||{}),additional_works}});
    normalized.push({...report,data:{...(report.data||{}),additional_works}})
   }catch(error){normalized.push(report);console.warn("Не удалось закрепить ID доп. работ в отчёте "+report.id,error)}
  }
  reportRows=normalized
 }
 const all=arr(reportRows).flatMap(report=>{
  const d=report.data||{},items=arr(d.additional_works);
  return items.map((w,index)=>({
   id:String(w?.id||w?.work_id||legacyId(report.id,index)),
   reportId:String(report.id),
   reportTitle:String(report.title||""),
   report,
   index,
   name:String(w?.name||"").trim(),
   qty:w?.qty??w?.count??"",
   volume:w?.volume??"",
   unit:unit(w?.unit),
   date:String(d.date||d.report_date||""),
   signedAct:safeAct(w?.signed_act),
   reportAct:safeAct(d.signed_act)
  })).filter(w=>w.name||String(w.qty).trim()||String(w.volume).trim());
 }).sort((a,b)=>b.date.localeCompare(a.date)||Number(b.reportId)-Number(a.reportId)||a.index-b.index);
 // IDs must remain unique, including after legacy report copies.
 const byId=new Map();for(const entry of all){if(!byId.has(entry.id))byId.set(entry.id,entry)}
 const workId=String(route.workId||"");
 let search="";
 const head=caption=>'<div class="additional-works-top"><button type="button" id="additionalWorksBack" class="additional-works-back">← '+(workId?"К списку дополнительных работ":"К объекту")+'</button><div><h1 style="font-size:20px!important;line-height:1.2!important;font-weight:750!important;color:#18364b!important">'+esc(caption)+'</h1><p>'+esc(object.name||"Объект")+'</p></div></div>';
 function openAct(path){
  return irProject.reportDocuments?.open?.(path).then(ok=>{if(ok===false)alert("Не удалось открыть акт: файл не найден.")}).catch(e=>alert("Не удалось открыть акт: "+String(e.message||e)))
 }
 // Match the other object section KPIs even in an existing Electron tab
 // where a stale stylesheet or more specific theme rules might remain loaded.
 function enforceCompactSummary(){
  const set=(selector,props)=>{
   app.querySelectorAll(selector).forEach(node=>{
    for(const [property,value] of Object.entries(props))node.style.setProperty(property,value,"important");
   });
  };
  set(".aw-stats",{gap:"9px"});
  set(".aw-stats > div",{
   "min-height":"64px",padding:"11px 13px",gap:"5px",
   "align-content":"center","border-radius":"9px"
  });
  set(".aw-stats span",{
   "font-size":"8px","font-weight":"400","line-height":"1.35",
   color:"#7c8d99"
  });
  set(".aw-stats b",{
   "font-size":"16px","font-weight":"750","line-height":"1.15",
   color:"#17364d"
  });
 }
 function listView(){
  const matched=all.filter(w=>!search||[w.name,w.id,w.reportId,w.date,w.unit].join(" ").toLowerCase().includes(search.toLowerCase())),withActs=all.filter(w=>w.signedAct).length;
  app.innerHTML='<div class="additional-works-page">'+head("Доп. работы")+
   '<div class="aw-stats"><div><span>Всего дополнительных работ</span><b>'+all.length+'</b></div><div><span>Подписанные акты загружены</span><b>'+withActs+'</b></div><div><span>Без индивидуального акта</span><b>'+Math.max(0,all.length-withActs)+'</b></div></div>'+
   '<div class="aw-list-toolbar"><div><h2>Дополнительные работы из ежедневных отчётов</h2><p>Каждая запись имеет собственный ID. Нажмите на строку, чтобы открыть её карточку и акт.</p></div><input type="search" id="awSearch" placeholder="Поиск по названию, ID, отчёту…" value="'+esc(search)+'" aria-label="Поиск дополнительных работ"></div>'+
   '<div class="aw-list-wrap"><table class="aw-table"><thead><tr><th>ID</th><th>Дата отчёта</th><th>Дополнительная работа</th><th>Количество</th><th>Объём</th><th>Подписанный акт</th></tr></thead><tbody>'+
   (matched.length?matched.map(w=>'<tr data-aw-id="'+esc(w.id)+'" tabindex="0" role="link"><td><span class="aw-id">'+esc(w.id)+'</span></td><td>'+esc(date(w.date))+'</td><td><b>'+esc(w.name||"Без наименования")+'</b><small>Ежедневный отчёт · ID '+esc(w.reportId)+'</small></td><td>'+esc(value(w.qty))+' '+esc(w.unit)+'</td><td>'+esc(value(w.volume))+' '+esc(w.unit)+'</td><td><span class="aw-status '+(w.signedAct?"ok":"pending")+'">'+(w.signedAct?"✓ Загружен":"Не загружен")+'</span></td></tr>').join(""):'<tr><td colspan="6" class="aw-empty">Дополнительных работ'+(search?" по запросу не найдено":" в ежедневных отчётах пока нет")+'.</td></tr>')+
   '</tbody></table></div><p class="aw-help">Список формируется из сохранённых ежедневных отчётов объекта. Для добавления работы откройте нужный отчёт.</p></div>';
  enforceCompactSummary();
  document.getElementById("additionalWorksBack").onclick=()=>location.hash="/objects/object/"+oid;
  document.getElementById("awSearch").oninput=e=>{const pos=e.target.selectionStart;search=e.target.value;listView();const i=document.getElementById("awSearch");i.focus();i.setSelectionRange(pos,pos)};
  document.querySelectorAll("[data-aw-id]").forEach(row=>{const go=()=>location.hash=itemRoute(row.dataset.awId);row.onclick=go;row.onkeydown=e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();go()}}})
 }
 function detailView(entry){
  const act=entry.signedAct,reportAct=entry.reportAct;
  app.innerHTML='<div class="additional-works-page aw-detail">'+head("Дополнительная работа")+
   '<div class="aw-detail-head"><div><span>ID дополнительной работы</span><strong>'+esc(entry.id)+'</strong><h2>'+esc(entry.name||"Без наименования")+'</h2></div><span class="aw-status '+(act?"ok":"pending")+'">'+(act?"✓ Файл акта загружен":"Акт не загружен")+'</span></div>'+
   '<div class="aw-detail-metrics"><div><span>Дата ежедневного отчёта</span><b>'+esc(date(entry.date))+'</b></div><div><span>Количество</span><b>'+esc(value(entry.qty))+' '+esc(entry.unit)+'</b></div><div><span>Объём</span><b>'+esc(value(entry.volume))+' '+esc(entry.unit)+'</b></div><div><span>Отчёт</span><button id="awSourceReport">Открыть ежедневный отчёт #'+esc(entry.reportId)+' →</button></div></div>'+
   '<section class="aw-document"><div class="aw-document-heading"><div><h2>Подписанный акт</h2><p>Отдельный документ, закреплённый за этой дополнительной работой. PDF, JPG или PNG.</p></div></div>'+
   '<div class="aw-document-body"><div class="aw-file-icon">PDF</div><div class="aw-document-info"><b>'+esc(act?.name||"Подписанный акт не прикреплён")+'</b><small>'+(act?"Файл хранится в документах IR Project":"Выберите подписанный акт для этой работы")+'</small></div></div>'+
   '<div class="aw-document-actions">'+(act?'<button id="awOpenAct" class="aw-primary">Открыть акт</button>':'')+(canEdit()?'<button id="awUploadAct" class="'+(act?"":"aw-primary")+'">'+(act?"Заменить акт":"＋ Загрузить подписанный акт")+'</button>':'')+(act&&canEdit()?'<button id="awRemoveAct" class="aw-danger">Удалить акт</button>':'')+'</div><p id="awActionNote" class="aw-action-note" role="status" aria-live="polite"></p></section>'+
   (reportAct?'<section class="aw-legacy-document"><div><b>Приложение к ежедневному отчёту</b><p>Подтверждающий документ относится к отчёту целиком и не является индивидуальным актом дополнительной работы.</p></div><button id="awOpenReportAct">Открыть приложение</button></section>':'')+
   '</div>';
  document.getElementById("additionalWorksBack").onclick=()=>location.hash=listRoute;
  document.getElementById("awSourceReport").onclick=()=>location.hash="/objects/object/"+oid+"/reports/"+entry.reportId;
  document.getElementById("awOpenAct")?.addEventListener("click",()=>openAct(act.path));
  document.getElementById("awOpenReportAct")?.addEventListener("click",()=>openAct(reportAct.path));
  const note=document.getElementById("awActionNote"),busy=new Set();
  async function saveAct(next){
   const previous=entry.signedAct,report=entry.report,current=arr(report.data?.additional_works);
   const latest=await reportsApi.get(entry.reportId);
   if(!latest)throw Error("Исходный отчёт не найден.");
   const works=arr(latest.data?.additional_works);
   const found=works.findIndex((w,i)=>String(w.id||w.work_id||legacyId(entry.reportId,i))===entry.id);
   if(found<0)throw Error("Работа больше не найдена в ежедневном отчёте.");
   const normalized=works.map((w,i)=>({...w,id:String(w.id||w.work_id||legacyId(entry.reportId,i))}));
   const latestAct=safeAct(normalized[found].signed_act);
   normalized[found]={...normalized[found],signed_act:next};
   await reportsApi.update(entry.reportId,{record_type:latest.record_type||"item",title:latest.title||"",data:{...(latest.data||{}),additional_works:normalized}});
   // Do not delete any shared or legacy report act automatically.
   if(latestAct?.path&&latestAct.path!==next?.path){
    const stillUsed=normalized.some(w=>w.signed_act?.path===latestAct.path)||latest.data?.signed_act?.path===latestAct.path;
    if(!stillUsed)await irProject.reportDocuments?.remove?.(latestAct.path).catch(()=>{});
   }
   entry.signedAct=next;
   detailView(entry);
   const success=document.getElementById("awActionNote");if(success)success.textContent=next?"Акт сохранён для этой дополнительной работы.":"Индивидуальный акт удалён из карточки."
  }
  const run=async(callback)=>{
   if(busy.size)return;busy.add("saving");
   document.querySelectorAll(".aw-document-actions button").forEach(b=>b.disabled=true);note.textContent="Сохраняем изменения…";
   try{await callback()}catch(error){note.textContent="Ошибка: "+String(error?.message||error);document.querySelectorAll(".aw-document-actions button").forEach(b=>b.disabled=false)}finally{busy.clear()}
  };
  document.getElementById("awUploadAct")?.addEventListener("click",()=>run(async()=>{
   const file=await irProject.reportDocuments?.selectAct?.();
   if(!file?.path){note.textContent="Загрузка отменена.";document.querySelectorAll(".aw-document-actions button").forEach(b=>b.disabled=false);return}
   try{await saveAct({path:file.path,name:file.name||"Подписанный акт"})}catch(e){await irProject.reportDocuments?.remove?.(file.path).catch(()=>{});throw e}
  }));
  document.getElementById("awRemoveAct")?.addEventListener("click",async()=>{if(!await irConfirm("Убрать подписанный акт из карточки этой работы?"))return;return run(()=>saveAct(null))});
 }
 if(!workId){listView();return}
 const entry=byId.get(workId);
 if(!entry){app.innerHTML='<div class="additional-works-page aw-not-found">'+head("Дополнительная работа не найдена")+'<p>Запись удалена из ежедневного отчёта или её ID изменён.</p></div>';document.getElementById("additionalWorksBack").onclick=()=>location.hash=listRoute;return}
 detailView(entry)
};
;

/* #29: src/app.js */
"use strict";
const app=document.getElementById("app");
// A noun after a number in Russian: 1 объект, 2–4 объекта, 5–20 объектов, 21 объект, 22 объекта, 11–14 объектов (the
// engineer, 31.10.2026: «склонения где? 4 объекта, 3 объекта, 1 объект, 5 объектов»).
const ruCount=(n,one,few,many)=>{const a=Math.abs(Math.trunc(Number(n)||0))%100,b=a%10;return a>10&&a<20?many:b===1?one:b>=2&&b<=4?few:many};
const esc=v=>String(v??"").replace(/[&<>\"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
const sectionNames={reports:"Ежедневные отчеты","work-types":"Виды работ",marks:"Ведомость марок",deliveries:"Поставки",schedule:"График работ",photos:"Фотографии объекта",scheme:"Монтажная схема","ai-recognition":"ИИ-распознавание","acted-days":"Актированные дни",penalties:"Штрафы",finance:"Финансы"};
let displayedVersion="...";const el=id=>document.getElementById(id);const data=()=>irProject.data||irProject;const objectSection=(id,key)=>data().forObject(id).section(key);
async function refreshVersion(){try{displayedVersion=await irProject.updater.version()}catch{}const v=document.querySelector(".app-version");if(v)v.textContent=`IR Project v${displayedVersion}`;const homeVersion=el("homeInstalledVersion");if(homeVersion)homeVersion.textContent=`IR Project · версия ${displayedVersion}`}
function go(path){location.hash=path}function mb(v){return(Number(v||0)/1048576).toFixed(1).replace(".",",")}function versionHtml(){return `<div class="app-version">IR Project v${esc(displayedVersion)}</div>`}
function updateDialogHtml(){return `<dialog id="updateDialog" class="update-dialog"><h2 id="updateTitle">Проверка обновления</h2><p id="updateText">Проверяем наличие новой версии...</p><div id="updateProgress" class="update-progress" hidden><div id="updateBar"></div></div><div id="updateActions" class="actions"></div></dialog>`}
function updateRefs(){return{d:el("updateDialog"),title:el("updateTitle"),text:el("updateText"),progress:el("updateProgress"),bar:el("updateBar"),actions:el("updateActions")}}
function showUpdate(){if(window!==window.top){try{if(window.parent?.irTabUpdates?.open)return window.parent.irTabUpdates.open()}catch(e){}}const u=updateRefs();if(!u.d)return;u.d.showModal();u.title.textContent="Проверка обновления";u.text.textContent="Проверяем наличие новой версии...";u.progress.hidden=true;u.actions.innerHTML="";irProject.updater.check().catch(e=>showUpdateError(e.message))}
function showUpdateError(message){const u=updateRefs();if(!u.d)return;if(!u.d.open)u.d.showModal();u.title.textContent="Ошибка обновления";u.text.textContent=message||"Не удалось проверить обновление.";u.progress.hidden=true;u.actions.innerHTML='<button id="updateClose">Закрыть</button>';el("updateClose").onclick=()=>u.d.close()}
if(window===window.top)irProject.updater.onStatus(status=>{const u=updateRefs();if(!u.d)return;if(!u.d.open)u.d.showModal();if(status.type==="available"){u.title.textContent="Доступно обновление";u.text.textContent=`Доступна версия ${status.version}. Обновить IR Project?`;u.progress.hidden=true;u.actions.innerHTML='<button id="updateNo">Нет</button><button id="updateYes" class="primary">Да, обновить</button>';el("updateNo").onclick=()=>u.d.close();el("updateYes").onclick=()=>{u.title.textContent="Скачивание обновления";u.text.textContent="Подготовка к загрузке...";u.progress.hidden=false;u.bar.style.width="0%";u.actions.innerHTML="";irProject.updater.download().catch(e=>showUpdateError(e.message))}}else if(status.type==="current"){displayedVersion=status.version||displayedVersion;refreshVersion();u.title.textContent="Обновление не требуется";u.text.textContent=`У вас установлена последняя версия IR Project ${displayedVersion}.`;u.progress.hidden=true;u.actions.innerHTML='<button id="updateClose">Закрыть</button>';el("updateClose").onclick=()=>u.d.close()}else if(status.type==="progress"){u.title.textContent="Скачивание обновления";u.text.textContent=`Загружено ${status.total?`${mb(status.transferred)} МБ из ${mb(status.total)} МБ`:mb(status.transferred)+" МБ"} — ${status.percent}%`;u.progress.hidden=false;u.bar.style.width=`${status.percent}%`}else if(status.type==="downloaded"){u.title.textContent="Обновление готово";u.text.textContent=`Версия ${status.version} скачана.`;u.progress.hidden=true;u.actions.innerHTML='<button id="installUpdate" class="primary">Установить и перезапустить</button>';el("installUpdate").onclick=()=>irProject.updater.install()}else if(status.type==="error")showUpdateError(status.message)});
function objectCard(o){const active=o.status!=="Завершен";return `<article class="object-card" data-object="${o.id}"><div class="object-cover"><div class="object-cover-top"><span class="status ${o.status==="Подготовка"?"prep":active?"active":"done"}"><i></i>${esc(o.status||"В работе")}</span><span class="open-arrow">↗</span></div><div class="object-cover-title"><h2>${esc(o.name)}</h2><p>${esc(o.address||"Адрес не указан")}</p></div></div><div class="object-info"><div><span>Заказчик</span><strong>${esc(o.customer||"—")}</strong></div><div><span>Генподрядчик</span><strong>${esc(o.general_contractor||"—")}</strong></div></div></article>`}
function sectionChecks(values={}){return Object.entries(sectionNames).map(([key,name])=>`<label class="section-check"><input type="checkbox" data-form-section="${key}" ${values[key]!==false?"checked":""}><span><strong>${esc(name)}</strong><small>${values[key]!==false?"Раздел включён":"Раздел отключён"}</small></span></label>`).join("")}
function formHtml(){return `<dialog id="formDialog" class="object-dialog"><form id="objectForm"><input type="hidden" name="id"><div class="form-heading"><div><h2 id="formTitle">Новый объект</h2><p class="form-subtitle">Основная информация и доступные разделы объекта</p></div><button type="button" class="dialog-x" id="dialogX">×</button></div><div class="form-grid object-basic-fields"><label>Название объекта<input name="name" required></label><label>Краткое название объекта *<input name="short_name" required maxlength="80" placeholder="Например, Северное"></label><label>Статус<select name="status"><option>Подготовка</option><option selected>В работе</option><option>Завершен</option></select></label><label>Адрес<input name="address" required></label></div><div class="object-parties"><div class="object-party-field"><label>Заказчик<input name="customer" required></label><div class="company-logo-editor object-party-logo-preview" id="customerLogoPreview"><span>Логотип не выбран</span></div><div class="object-party-logo-actions"><button type="button" id="customerLogoButton">Выбрать логотип</button><span id="customerLogoName">Не выбрано</span></div><small class="file-hint">Рекомендуемый размер: 360×120 px</small></div><div class="object-party-field"><label>Генподрядчик<input name="general_contractor" placeholder="Наименование генподрядчика"></label><div class="company-logo-editor object-party-logo-preview" id="contractorLogoPreview"><span>Логотип не выбран</span></div><div class="object-party-logo-actions"><button type="button" id="contractorLogoButton">Выбрать логотип</button><span id="contractorLogoName">Не выбрано</span></div><small class="file-hint">Рекомендуемый размер: 360×120 px</small></div></div><div class="file-row object-media-fields"><label>Фото объекта<small class="file-hint">Размер в программе: 900×155 px. Сохраняется только подготовленная версия.</small><div class="asset-preview asset-preview-cover" id="photoPreview"><span>Предпросмотр фото</span></div><div><button type="button" id="photoButton">Выбрать фото</button><button type="button" id="photoAdjust" class="crop-adjust" hidden>Подогнать кадр</button><span id="photoName">Не выбрано</span></div></label><label>Баннер объекта<small class="file-hint">Размер в программе: 1920×180 px. Сохраняется только подготовленная версия.</small><div class="asset-preview asset-preview-banner" id="bannerPreview"><span>Предпросмотр баннера</span></div><div><button type="button" id="bannerButton">Выбрать баннер</button><button type="button" id="bannerAdjust" class="crop-adjust" hidden>Подогнать кадр</button><span id="bannerName">Не выбрано</span></div></label></div><label class="archive-kind-check"><input type="checkbox" id="archiveKind"><span><strong>Ранее завершённый объект</strong><small>Только заказчик, генподрядчик, адрес, фото объекта, виды работ с объёмами и фотографии. Отчёты, схема, чертежи и другие разделы не выводятся.</small></span></label><div class="archive-years"><label>Год начала<input name="year_start" inputmode="numeric" maxlength="4" placeholder="Например, 2019" autocomplete="off"></label><label>Год завершения<input name="year_end" inputmode="numeric" maxlength="4" placeholder="Например, 2021" autocomplete="off"></label></div><div class="form-section-title"><div><strong>Разделы объекта</strong><span>Выберите, какие разделы будут доступны в этом объекте</span></div><button type="button" id="toggleAllSections">Включить все</button></div><div class="form-sections" id="formSections">${sectionChecks()}</div><div class="actions split"><button type="button" id="deleteObject" class="danger" hidden>Удалить объект</button><div><button type="button" id="cancel">Отмена</button><button type="submit" class="primary" id="saveObject">Создать объект</button></div></div></form></dialog>`}
function readSectionChecks(){const out={};document.querySelectorAll("[data-form-section]").forEach(x=>out[x.dataset.formSection]=x.checked);return out}function syncSectionLabels(){document.querySelectorAll("[data-form-section]").forEach(x=>{const small=x.closest(".section-check")?.querySelector("small");if(small)small.textContent=x.checked?"Раздел включён":"Раздел отключён"})}
async function objectPhotoMap(objectId){const rows=await objectSection(objectId,"photos").list();return Object.fromEntries(rows.filter(x=>["cover","banner"].includes(x.record_type)||["cover","banner"].includes(x.data?.photo_type)).map(x=>[x.record_type!=="item"?x.record_type:x.data.photo_type,x]))}
async function saveObjectPhoto(objectId,type,file,current,meta){const old=current?.data?.file_path||current?.data?.file||"",oldOriginal=current?.data?.original_path||"",payload={record_type:type,title:type,data:{photo_type:type,file_path:file,...(meta?.original?{original_path:meta.original,crop:meta.crop||null}:{})}},saved=current?await objectSection(objectId,"photos").update(current.id,payload):await objectSection(objectId,"photos").create(payload);if(old&&old!==file)try{await irProject.images.remove(old)}catch{}if(oldOriginal&&oldOriginal!==meta?.original)try{await window.irImageCrop?.forget(oldOriginal)}catch{}return saved}

async function objectLogoMap(objectId){
 const rows=await objectSection(objectId,"object-meta").list();
 return Object.fromEntries(rows.filter(r=>["customer_logo","general_contractor_logo"].includes(r.record_type)).map(r=>[r.record_type,r]))
}
async function saveObjectLogo(objectId,type,file,current){
 const api=objectSection(objectId,"object-meta");
 const payload={record_type:type,title:type==="customer_logo"?"Логотип заказчика":"Логотип генподрядчика",data:{file_path:file}};
 const saved=current?await api.update(current.id,payload):await api.create(payload);
 const old=current?.data?.file_path||"";
 if(old&&old!==file)try{await irProject.images.remove(old)}catch{}
 return saved
}
async function objectActivity(id){let lastId=0,lastTime=0;await Promise.all(Object.keys(sectionNames).map(async key=>{try{const rows=await objectSection(id,key).list();for(const r of rows){const rid=Number(r.id)||0,t=Date.parse(String(r.updated_at||r.created_at||"").replace(" ","T")+"Z")||0;if(rid>lastId)lastId=rid;if(t>lastTime)lastTime=t}}catch{}}));return{lastId,lastTime}}
async function sortedObjects(){const objects=await data().objects.list(),enriched=await Promise.all(objects.map(async o=>({...o,_activity:await objectActivity(o.id)})));return enriched.sort((a,b)=>{const aDone=a.status==="Завершен",bDone=b.status==="Завершен";if(aDone!==bDone)return aDone?1:-1;if(b._activity.lastId!==a._activity.lastId)return b._activity.lastId-a._activity.lastId;if(b._activity.lastTime!==a._activity.lastTime)return b._activity.lastTime-a._activity.lastTime;return Number(b.id)-Number(a.id)})}

async function renderHomePortfolio(objects){
 const host=document.getElementById("homePortfolio");if(!host)return;
 const arr=x=>Array.isArray(x)?x:[];
 const val=x=>{const n=Number(String(x??"").trim().replace(/\s/g,"").replace(",","."));return Number.isFinite(n)?n:0};
 const norm=x=>String(x??"").trim().toLowerCase();
 const rec=r=>({id:String(r.id),...(r.data||{})});
 const time=r=>{const s=String(r.date||r.report_date||"").trim(),v=/^\d{4}-\d{2}-\d{2}/.test(s)?s.slice(0,10):/^\d{2}\.\d{2}\.\d{4}/.test(s)?s.slice(6,10)+"-"+s.slice(3,5)+"-"+s.slice(0,2):"";return v?Date.parse(v+"T00:00:00Z")||0:0};
 const day=r=>{const s=String(r.date||r.report_date||"");return /^\d{4}-\d{2}-\d{2}/.test(s)?s.slice(8,10)+"."+s.slice(5,7)+"."+s.slice(0,4):s||"—"};
 const fmt=x=>Number(x.toFixed(1)).toLocaleString("ru-RU",{maximumFractionDigits:1});
 const personnel=r=>{const w=arr(r.workers).length?arr(r.workers):arr(r.people),c=arr(r.responsible).length?arr(r.responsible):arr(r.responsibles);return w.reduce((s,x)=>s+val(x.count??x.qty),0)+c.reduce((s,x)=>s+(val(x.count??x.qty)>0?val(x.count??x.qty):(String(x.name||x.role||"").trim()?1:0)),0)};
 const equipment=r=>arr(r.equipment).reduce((s,x)=>s+val(x.count??x.qty),0);
 const volume=w=>{const n=w.volume??w.total_volume,q=val(w.qty??w.count??w.quantity),marked=!!String(w.mark_id||w.mark||"").trim(),uv=val(w.unit_volume??w.volume_one);return n!==undefined&&n!==null&&String(n).trim()!==""?(val(n)||(!marked?q:0)):(uv?q*uv:(!marked?q:0))};
 const markVolume=m=>{const d=m.data||m,n=d.total_value??d.total_volume;return n!==undefined&&n!==null&&String(n).trim()!==""?val(n):val(d.qty??d.count)*val(d.unit_volume??d.volume_one)};
  const reportVolumes=r=>{
   const grouped=new Map();
   for(const w of arr(r.items||r.works)){
    const service=w.accounting_type==="service"||w.is_service===true||norm(w.unit)==="услуга";
    const name=String(w.work_type||w.type||"Работа").trim()||"Работа";
    const unit=String(w.unit||w.measure_unit||"").trim()||(service?"":"ед.");
    const quantity=service?0:volume(w);
    if(!service&&quantity<=0)continue;
    const key=name.toLowerCase()+"|"+(service?"service":unit.toLowerCase());
    if(!grouped.has(key))grouped.set(key,{name,unit,total:0,service,done:false});
    const item=grouped.get(key);
    if(service)item.done=item.done||w.completed===true||w.service_completed===true||["done","выполнено"].includes(norm(w.status));
    else item.total+=quantity;
   }
   return [...grouped.values()];
  };

 // Identifies overdue scheduled works and works more than 10 percentage points behind plan.
 function lateWorkRows(schedule,work,marks,reports){
  const DAY=86400000,todayLocal=new Date(),today=Date.UTC(todayLocal.getFullYear(),todayLocal.getMonth(),todayLocal.getDate());
  const parse=x=>{const s=String(x||"").slice(0,10);if(!/^\d{4}-\d{2}-\d{2}$/.test(s))return null;const ms=Date.parse(s+"T00:00:00Z");return Number.isFinite(ms)&&new Date(ms).toISOString().slice(0,10)===s?ms:null};
  const types=new Map(arr(work).map(row=>{const d=row.data||row,id=String(row.id),service=d.accounting_type==="service"||norm(d.unit)==="услуга";const hasMarks=!service&&(d.has_marks===true||["installation","fabrication"].includes(d.work_category)||(!d.work_category&&d.has_marks!==false&&(norm(d.work_type||row.title).includes("монтаж")||norm(d.work_type||row.title).includes("изготов")||arr(marks).some(m=>String(m.data?.work_type_id||"")===id))));return[id,{name:d.work_type||row.title||"Без названия",service,hasMarks,plan:val(d.planned_volume??d.plan_volume)}]}));
  const plans=new Map(),facts=new Map(),done=new Set();
  for(const [id,t] of types)if(!t.service&&!t.hasMarks&&t.plan>0)plans.set(id,t.plan);
  for(const m of arr(marks)){const d=m.data||m,id=String(d.work_type_id||""),t=types.get(id),amount=markVolume(m);if(t&&!t.service&&amount>0)plans.set(id,(plans.get(id)||0)+amount)}
  for(const r of reports)for(const w of arr(r.items||r.works)){
   const id=String(w.work_type_id||""),type=types.get(id),finished=w.completed===true||w.service_completed===true||["done","выполнено"].includes(norm(w.status));
   if(type?.service){if(finished)done.add(id)}
   else if(type){if(w.accounting_type==="service"||w.is_service===true||norm(w.unit)==="услуга")continue;const amount=volume(w);if(amount>0)facts.set(id,(facts.get(id)||0)+amount)}
   else if(finished&&!id){for(const [key,t] of types)if(t.service&&norm(t.name)===norm(w.work_type||w.type))done.add(key)}
  }
  const results=[];
  for(const row of arr(schedule)){
   const d=row.data||row||{},id=String(d.work_type_id||""),type=types.get(id),start=parse(d.start_date),end=parse(d.end_date);
   if(!type||start===null||end===null||end<start||today<start)continue;
   const expired=today>end,days=expired?Math.floor((today-end)/DAY):0,name=type.name;
   if(type.service){if(expired&&!done.has(id))results.push({name,start:String(d.start_date).slice(0,10),end:String(d.end_date).slice(0,10),days,lag:null,progress:0,kind:"overdue"});continue}
   const plan=plans.get(id)||0;if(plan<=0)continue;
   const percentage=Math.max(0,Math.min(100,(facts.get(id)||0)/plan*100));
   if(percentage>=99.999)continue;
   const duration=Math.max(1,Math.floor((end-start)/DAY)+1),elapsed=expired?duration:Math.floor((today-start)/DAY)+1,expected=Math.max(0,Math.min(100,elapsed/duration*100)),lag=expected-percentage;
   if(expired||lag>10)results.push({name,start:String(d.start_date).slice(0,10),end:String(d.end_date).slice(0,10),days,lag:Number(lag.toFixed(1)),progress:Number(percentage.toFixed(1)),kind:expired?"overdue":"behind"});
  }
  return results.sort((a,b)=>b.days-a.days||(b.lag??0)-(a.lag??0)||a.end.localeCompare(b.end));
 }

 function completion(work,marks,reports){
  const t=new Map(arr(work).map(r=>{const d=r.data||{},id=String(r.id),service=d.accounting_type==="service"||norm(d.unit)==="услуга",marked=d.has_marks===true||["installation","fabrication"].includes(d.work_category)||(!d.work_category&&d.has_marks!==false&&(norm(d.work_type||r.title).includes("монтаж")||norm(d.work_type||r.title).includes("изготов")||arr(marks).some(m=>String(m.data?.work_type_id||"")===id)));return[id,{service,marked,plan:val(d.planned_volume??d.plan_volume)}]}));
  const plan=new Map(),fact=new Map(),done=new Set();
  for(const [id,x] of t)if(!x.service&&!x.marked&&x.plan>0)plan.set(id,x.plan);
  for(const m of arr(marks)){const id=String(m.data?.work_type_id||"");if(t.has(id)&&!t.get(id).service)plan.set(id,(plan.get(id)||0)+markVolume(m))}
  for(const r of reports)for(const w of arr(r.items||r.works)){const id=String(w.work_type_id||""),x=t.get(id);if(!x)continue;if(x.service||w.accounting_type==="service"||w.is_service===true||norm(w.unit)==="услуга"){if(w.completed===true||w.service_completed===true||["done","выполнено"].includes(norm(w.status)))done.add(id)}else{const n=volume(w);if(n>0)fact.set(id,(fact.get(id)||0)+n)}}
  let sum=0,count=0;
  for(const [id,x] of t){if(x.service){sum+=done.has(id)?100:0;count++}else if((plan.get(id)||0)>0){sum+=Math.min(100,Math.max(0,(fact.get(id)||0)/plan.get(id)*100));count++}}
  return{sum,count};
 }
 try{
  let incomplete=false;
  const bundles=await Promise.all(objects.map(async o=>{
   const load=async section=>{try{return arr(await objectSection(o.id,section).list())}catch(e){console.warn("Home portfolio:",o.id,section,e);incomplete=true;return[]}};
   const [w,m,raw,schedule,objectMeta]=await Promise.all([load("work-types"),load("marks"),load("reports"),o.status==="В работе"?load("schedule"):Promise.resolve([]),load("object-meta")]);
   const reports=raw.map(rec).filter(r=>time(r)>0).sort((a,b)=>time(b)-time(a)||val(b.id)-val(a.id));
   const numbers=new Map([...reports].sort((a,b)=>val(a.id)-val(b.id)).map((x,i)=>[x.id,i+1]));
   return{object:o,shortName:String(objectMeta.find(x=>x.record_type==="object_short_name"||x.data?.entity_type==="object_short_name")?.data?.value||o.name),active:o.status==="В работе",reports,numbers,progress:completion(w,m,reports),late:o.status==="В работе"?lateWorkRows(schedule,w,m,reports):[]};
  }));
  if(!host.isConnected||location.hash.slice(1)!=="/objects")return;
  const active=bundles.filter(b=>b.active),last=active.map(b=>b.reports[0]).filter(Boolean),staff=last.reduce((s,r)=>s+personnel(r),0),totalEquipment=last.reduce((s,r)=>s+equipment(r),0);
  const sum=bundles.reduce((s,b)=>s+b.progress.sum,0),count=bundles.reduce((s,b)=>s+b.progress.count,0),pct=count?Math.round(sum/count):0;
  const recent=active.flatMap(b=>b.reports.map(r=>({r,obj:b.object,shortName:b.shortName,num:b.numbers.get(r.id)||1}))).sort((a,b)=>time(b.r)-time(a.r)||val(b.r.id)-val(a.r.id)).slice(0,4);
  const homeSvg=b=>'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+b+'</svg>';
  const chartIcon=homeSvg('<path d="M3 20h18M6 17v-6m6 6V5m6 12V9"/><path d="m5 8 4-4 4 4 6-5"/>');
  const peopleIcon=homeSvg('<circle cx="9" cy="8" r="3"/><path d="M3 20v-2a6 6 0 0 1 12 0v2M16 5a3 3 0 0 1 0 6M18 14a5 5 0 0 1 3 5v1"/>');
  const craneIcon=homeSvg('<path d="M2 17v-3h12v3M14 17v-6h4l3 3.5V17M2 17h19M12 14 5 4.5M5 4.5V10M4 10.5h2"/><circle cx="6" cy="18.5" r="1.6"/><circle cx="17.5" cy="18.5" r="1.6"/>');
  const tile=x=>{
   const r=x.r,all=reportVolumes(r),shown=all.slice(0,3);
   const weather=String(typeof r.weather==="string"?r.weather:r.weather?.text||r.weather?.condition||r.weather_text||"Не указана");
   const rawTemperature=r.temperature??r.temp??r.weather?.temperature??r.weather?.temp;
   const temperature=rawTemperature===null||rawTemperature===undefined||String(rawTemperature).trim()===""?"":String(rawTemperature).trim();
   const w=norm(weather),weatherKey=w.includes("ясно")?"sun":w.includes("дожд")?"rain":w.includes("снег")?"snow":w.includes("гроз")?"storm":w.includes("туман")?"fog":"cloud";
   const weatherShapes={sun:'<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2"/>',cloud:'<path d="M6 18h11a4 4 0 0 0 .4-8A6 6 0 0 0 6.2 9.1 4.5 4.5 0 0 0 6 18z"/>',rain:'<path d="M6 14h11a4 4 0 0 0 .4-8A6 6 0 0 0 6.2 5.1 4.5 4.5 0 0 0 6 14zM8 18l-1 3M13 18l-1 3M18 18l-1 3"/>',snow:'<path d="M6 14h11a4 4 0 0 0 .4-8A6 6 0 0 0 6.2 5.1 4.5 4.5 0 0 0 6 14zM8 18h.01M13 19h.01M18 18h.01"/>',storm:'<path d="M6 14h11a4 4 0 0 0 .4-8A6 6 0 0 0 6.2 5.1 4.5 4.5 0 0 0 6 14zM13 15l-3 5h3l-1 3 4-6h-3z"/>',fog:'<path d="M4 8h16M2 12h20M5 16h14"/>'};
   const weatherIcon=homeSvg(weatherShapes[weatherKey]);
   const pretty=v=>Number(v.toFixed(4)).toLocaleString("ru-RU",{maximumFractionDigits:4});
   const hasMeasuredVolume=all.some(w=>!w.service&&w.total>0);
   const activity=window.irReportActivityPreview?.(r),dailySummaries=activity?.kind!=="empty"?activity?.lines||[]:[];
   const volumeHtml=!hasMeasuredVolume&&dailySummaries.length
    ?dailySummaries.slice(0,2).map(t=>'<span class="hpr-summary-line">'+esc(t)+'</span>').join("")+(dailySummaries.length>2?'<small class="hpr-volume-more">+ ещё '+(dailySummaries.length-2)+' пункт.</small>':"")
    :shown.length
    ?shown.map(w=>'<span class="hpr-volume-row"><span class="hpr-volume-name" title="'+esc(w.name)+'">'+esc(w.name)+'</span><strong class="hpr-volume-value">'+(w.service?(w.done?"✓ Выполнено":"Не выполнено"):pretty(w.total)+" "+esc(w.unit))+'</strong></span>').join("")+(all.length>3?'<small class="hpr-volume-more">+ ещё '+(all.length-3)+' видов работ</small>':"")
    :'<small class="hpr-volume-empty">Работы не проводились</small>';
   return '<button class="home-portfolio-report" type="button" data-home-object="'+esc(x.obj.id)+'" data-home-report="'+esc(r.id)+'" title="'+esc(x.obj.name)+'">'+
    '<span class="hpr-head"><span class="hpr-date">'+esc(day(r))+'</span><span class="hpr-number">Отчёт №'+x.num+'</span></span>'+
    '<strong class="hpr-object">'+esc(x.shortName||x.obj.name)+'</strong>'+
    '<span class="hpr-section-title">'+(!hasMeasuredVolume&&dailySummaries.length?activity.label:hasMeasuredVolume?"Выполненные объёмы":"Работы за день")+'</span>'+
    '<span class="hpr-volumes">'+volumeHtml+'</span>'+
    '<span class="hpr-footer"><span class="hpr-footer-stat">'+peopleIcon+' '+fmt(personnel(r))+' чел.</span><span class="hpr-footer-stat">'+craneIcon+' '+fmt(equipment(r))+' ед.</span><span class="hpr-arrow" aria-hidden="true">↗</span></span>'+
    '<span class="hpr-weather">'+weatherIcon+'<span>'+esc(weather)+(temperature?" · "+esc(temperature)+(temperature.includes("°")?"":"°C"):"")+'</span></span>'+
   '</button>';
  };
  const lateObjects=active.filter(b=>b.late.length).sort((a,b)=>(b.late[0]?.days||0)-(a.late[0]?.days||0)||(b.late[0]?.lag||0)-(a.late[0]?.lag||0)||String(a.object.name).localeCompare(String(b.object.name),"ru"));
  const lateDate=s=>{const p=String(s||"").split("-");return p.length===3?p[2]+"."+p[1]+"."+p[0]:"—"};
  const ganttMarkup=rows=>{
   const DAY=86400000,parse=s=>Date.parse(String(s||"")+"T00:00:00Z");
   const dates=rows.flatMap(r=>[parse(r.start),parse(r.end)]).filter(Number.isFinite);
   if(!dates.length)return'<div class="home-gantt-missing">Не заполнены плановые даты графика.</div>';
   const clock=new Date(),today=Date.UTC(clock.getFullYear(),clock.getMonth(),clock.getDate());
   const min=Math.min(...dates),max=Math.max(...dates,today),span=Math.max(DAY,max-min+DAY);
   const position=ms=>Math.max(0,Math.min(100,(ms-min)/span*100));
   const ticks=[0,25,50,75,100].map(i=>'<i style="left:'+i+'%">'+lateDate(new Date(min+(max-min)*i/100).toISOString().slice(0,10))+'</i>').join("");
   const bars=rows.map(r=>{
    const start=parse(r.start),stop=parse(r.end);if(!Number.isFinite(start)||!Number.isFinite(stop))return"";
    const left=position(start),width=Math.max(.8,Math.min(100-left,(stop-start+DAY)/span*100)),done=Math.max(0,Math.min(100,Number(r.progress)||0));
    const percent=done.toLocaleString("ru-RU",{maximumFractionDigits:1})+"%";
    return '<div class="home-gantt-row" title="'+esc(r.name)+' · План: '+lateDate(r.start)+' — '+lateDate(r.end)+' · Факт: '+percent+'">'+
     '<span class="home-gantt-name">'+esc(r.name)+'</span><div class="home-gantt-track">'+
     '<i class="home-gantt-plan" style="left:'+left.toFixed(3)+'%;width:'+width.toFixed(3)+'%"></i>'+
     '<i class="home-gantt-fact" style="left:'+left.toFixed(3)+'%;width:'+(width*done/100).toFixed(3)+'%"></i>'+
     '<i class="home-gantt-today" style="left:'+position(today).toFixed(3)+'%"></i></div>'+
     '<b class="home-gantt-percent">'+percent+'</b></div>'
   }).join("");
   return '<div class="home-gantt" role="group" aria-label="График Ганта: план и фактическое выполнение">'+
    '<div class="home-gantt-title">План и факт по срокам</div>'+
    '<div class="home-gantt-header"><span>Виды работ</span><div class="home-gantt-ticks">'+ticks+'</div><span>Факт</span></div>'+
    '<div class="home-gantt-rows">'+bars+'</div>'+
    '<div class="home-gantt-legend"><span><i class="plan"></i>План</span><span><i class="fact"></i>Выполнено</span><span><i class="today"></i>Сегодня</span></div></div>'
  };
  const lateTile=b=>{
   const overdue=b.late.filter(x=>x.kind==="overdue"),main=overdue[0]||b.late[0],visible=b.late.slice(0,4);
   return '<button type="button" class="home-late-object" data-late-object="'+esc(b.object.id)+'" title="Перейти в график работ объекта">'+
    '<span class="home-late-top"><strong>'+esc(b.shortName||b.object.name)+'</strong><span class="home-late-badge '+(overdue.length?"is-expired":"is-behind")+'">'+(overdue.length?"Срок истёк":"Отставание")+'</span></span>'+
    '<span class="home-late-summary">'+b.late.length+' '+ruCount(b.late.length,"отстающий вид работ","отстающих вида работ","отстающих видов работ")+'</span>'+
    ganttMarkup(visible)+(b.late.length>4?'<small class="home-gantt-more">Ещё '+(b.late.length-4)+' '+ruCount(b.late.length-4,"вид работ","вида работ","видов работ")+'</small>':"")+
    '<span class="home-late-open">Перейти в график работ объекта <span aria-hidden="true">→</span></span></button>'
  };
  host.innerHTML=
   '<div class="home-portfolio-shell">'+
    '<div class="home-portfolio-heading"><div><h2>Общая статистика</h2></div></div>'+
    '<div class="home-portfolio-kpis">'+
      '<article class="home-portfolio-kpi hpk-active"><div class="home-kpi-top"><span class="home-kpi-icon">'+homeSvg('<path d="M3 21V6l9-4 9 4v15M3 21h18M8 21v-7h8v7M7 8h2M15 8h2M7 11h2M15 11h2"/>')+'</span><span class="home-kpi-scope">Объекты компании</span></div><h3>Объектов в работе</h3><div class="home-kpi-value">'+active.length+' <em>'+ruCount(active.length,"объект","объекта","объектов")+'</em></div><div class="home-kpi-foot"></div></article>'+
     '<article class="home-portfolio-kpi hpk-progress"><div class="home-kpi-top"><span class="home-kpi-icon">'+chartIcon+'</span><span class="home-kpi-scope">Все объекты</span></div><h3>Среднее выполнение работ</h3><div class="home-kpi-value">'+(count?pct+"%":"—")+'</div><div class="home-kpi-foot"><div class="hpk-track"><i style="width:'+pct+'%"></i></div></div></article>'+
     '<article class="home-portfolio-kpi hpk-workers"><div class="home-kpi-top"><span class="home-kpi-icon">'+peopleIcon+'</span><span class="home-kpi-scope">Объекты в работе</span></div><h3>Всего людей на объектах</h3><div class="home-kpi-value">'+fmt(staff)+' <em>чел.</em></div><div class="home-kpi-foot"></div></article>'+
     '<article class="home-portfolio-kpi hpk-equipment"><div class="home-kpi-top"><span class="home-kpi-icon">'+craneIcon+'</span><span class="home-kpi-scope">Объекты в работе</span></div><h3>Всего техники на объектах</h3><div class="home-kpi-value">'+fmt(totalEquipment)+' <em>ед.</em></div><div class="home-kpi-foot"></div></article>'+
    '</div>'+
    '<section class="home-portfolio-reports"><div class="home-portfolio-reports-title"><div><h2>Последние отчёты с объектов</h2></div></div>'+
     '<div class="home-portfolio-report-scroll"><div class="home-portfolio-report-grid">'+(recent.length?recent.map(tile).join(""):'<div class="home-portfolio-empty">По действующим объектам пока нет отчётов</div>')+'</div></div></section>'+
    '<section class="home-late-section">'+
     '<div class="home-late-heading"><div><h2>Объекты, требующие внимания</h2></div>'+
      '<span class="home-late-count">'+lateObjects.length+' '+ruCount(lateObjects.length,"объект","объекта","объектов")+'</span></div>'+
     '<div class="home-late-grid">'+(lateObjects.length?lateObjects.map(lateTile).join(""):'<div class="home-late-empty">По заполненным графикам работ отстающих объектов нет.</div>')+'</div>'+
    '</section>'+
    (incomplete?'<p class="home-portfolio-warning">Часть данных не загружена — статистика может быть неполной.</p>':"")+
   '</div>';
  host.querySelectorAll("[data-home-report]").forEach(b=>b.onclick=()=>go("/objects/object/"+b.dataset.homeObject+"/reports/"+b.dataset.homeReport));
  host.querySelectorAll("[data-late-object]").forEach(b=>b.onclick=()=>go("/objects/object/"+b.dataset.lateObject+"/schedule"));
 }catch(e){console.error("Home portfolio",e);if(host.isConnected)host.innerHTML='<div class="home-portfolio-error">Не удалось загрузить общую статистику</div>'}
}

async function objectsPage(){try{const objects=await sortedObjects();const prep=objects.filter(o=>o.status==="Подготовка").length,done=objects.filter(o=>o.status==="Завершен").length,active=objects.length-prep-done;app.innerHTML=`<div class="home-shell"><header class="home-header"><div class="brand" data-company-ready="0" aria-label="Логотип компании загружается"></div></header><section class="home-hero"><div><h1>Объекты</h1><p>Контроль текущих строительных проектов, отчётности и выполнения работ.</p></div><div class="summary"><div><span>Всего объектов</span><strong>${objects.length}</strong></div>${prep?`<div><span>Подготовка</span><strong>${prep}</strong></div>`:""}<div><span>В работе</span><strong>${active}</strong></div><div><span>Завершено</span><strong>${done}</strong></div></div></section><section class="home-portfolio" id="homePortfolio" aria-label="Общая статистика"><div class="home-portfolio-loading">Загрузка общей статистики…</div></section><section class="objects-section"><div class="section-head"><div><h3>Все объекты</h3><p>Показано объектов: ${objects.length}</p></div><div class="objects-add-buttons"><button id="addArchive" type="button" title="Законченный объект: виды работ, объёмы и фото"><svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 11l3 3 8-8"/><path d="M20 12v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h9"/></svg><span>Завершённый объект</span></button><button id="add" class="primary"><svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 5v14M5 12h14"/></svg><span>Добавить объект</span></button></div></div><div class="objects">${objects.map(objectCard).join("")}</div></section><footer class="home-update-footer"><button id="homeCheckUpdate" type="button" class="home-update-button"><span aria-hidden="true">↻</span> Проверить обновления</button><span id="homeInstalledVersion" class="home-update-version"></span></footer></div>${formHtml()}${updateDialogHtml()}${versionHtml()}`;refreshVersion();renderHomePortfolio(objects);document.querySelectorAll("[data-object]").forEach(x=>x.onclick=()=>go(`/objects/object/${x.dataset.object}`));setupObjectForm();el("add").onclick=()=>openObjectForm();el("addArchive").onclick=()=>openObjectForm(null,{archive:true});const homeCheckUpdate=el("homeCheckUpdate");if(homeCheckUpdate)homeCheckUpdate.onclick=()=>{try{if(window!==window.top&&window.parent?.irTabUpdates?.open)return window.parent.irTabUpdates.open()}catch(e){}return showUpdate()};window.irTrash?.mountHome?.()}catch(e){console.error(e);app.innerHTML=`<div class="empty-state" style="margin:50px"><h2>Не удалось открыть список объектов</h2><p>${esc(e.message||e)}</p></div>`}}
async function objectShortNameRecord(id){const list=await objectSection(id,"object-meta").list();return list.find(x=>x.record_type==="object_short_name"||x.data?.entity_type==="object_short_name")||null}
 function setupObjectForm(){const d=el("formDialog"),form=el("objectForm");let photo="",banner="",customerLogo="",contractorLogo="",savedPhotos={},savedLogos={},cropMeta={};const cropAvailable=()=>!!window.irImageCrop?.available?.();const syncAdjust=()=>{for(const [t,id,f] of [["cover","photoAdjust",photo],["banner","bannerAdjust",banner]]){const b=el(id);if(b)b.hidden=!cropAvailable()||!(f||savedPhotos[t]?.data?.file_path)}};const forgetPendingOriginal=async t=>{const o=cropMeta[t]?.original;cropMeta[t]=null;if(o&&o!==savedPhotos[t]?.data?.original_path)try{await window.irImageCrop.forget(o)}catch{}};const showPreview=async(id,file,text)=>{const box=el(id);if(!box)return;if(!file){box.innerHTML=`<span>${esc(text)}</span>`;return}try{const url=await irProject.images.read(file);box.innerHTML=url?`<img src="${url}" alt="${esc(text)}">`:`<span>${esc(text)}</span>`}catch{box.innerHTML=`<span>${esc(text)}</span>`}};const resetFiles=()=>{photo="";banner="";customerLogo="";contractorLogo="";savedPhotos={};savedLogos={};cropMeta={};syncAdjust();el("photoName").textContent="Не выбрано";el("bannerName").textContent="Не выбрано";el("customerLogoName").textContent="Не выбрано";el("contractorLogoName").textContent="Не выбрано";showPreview("photoPreview","","Предпросмотр фото");showPreview("bannerPreview","","Предпросмотр баннера");showPreview("customerLogoPreview","","Логотип не выбран");showPreview("contractorLogoPreview","","Логотип не выбран")};const discardPending=async()=>{for(const file of [photo,banner,customerLogo,contractorLogo])if(file)try{await irProject.images.remove(file)}catch{}await forgetPendingOriginal("cover");await forgetPendingOriginal("banner");photo="";banner="";customerLogo="";contractorLogo=""};const setArchiveForm=on=>{const box=el("archiveKind");if(!box)return;box.checked=!!on;form.classList.toggle("is-archive",!!on);if(on)form.elements.status.value="Завершен";form.elements.status.disabled=!!on;const t=el("formTitle");if(t&&!form.elements.id.value)t.textContent=on?"Завершённый объект":"Новый объект"};el("archiveKind")?.addEventListener("change",e=>setArchiveForm(e.target.checked));window.openObjectForm=async(id,opts={})=>{form.reset();{const prep=[...form.elements.status.options].find(x=>x.value==="Подготовка");if(prep)Promise.resolve(irProject.ai?.invoke?.("ai-settings:objects-statuses")).then(r=>{prep.hidden=prep.disabled=!(r?.statuses||[]).includes("Подготовка")}).catch(()=>{prep.hidden=prep.disabled=true})}resetFiles();el("formSections").innerHTML=sectionChecks();el("deleteObject").hidden=!id;el("formTitle").textContent=id?"Редактирование объекта":"Новый объект";el("saveObject").textContent=id?"Сохранить изменения":"Создать объект";if(id){const o=await data().objects.get(id),sections=await data().sections.get(id);if(!o)return;form.elements.id.value=o.id;form.elements.name.value=o.name;const shortRecord=await objectShortNameRecord(id);form.elements.short_name.value=String(shortRecord?.data?.value||o.name||"");form.elements.customer.value=o.customer;form.elements.general_contractor.value=o.general_contractor||"";form.elements.address.value=o.address;form.elements.status.value=o.status;savedPhotos=await objectPhotoMap(id);savedLogos=await objectLogoMap(id);const coverFile=savedPhotos.cover?.data?.file_path||"",bannerFile=savedPhotos.banner?.data?.file_path||"";el("photoName").textContent=coverFile.split(/[\\/]/).pop()||"Не выбрано";el("bannerName").textContent=bannerFile.split(/[\\/]/).pop()||"Не выбрано";const customerLogoFile=savedLogos.customer_logo?.data?.file_path||"",contractorLogoFile=savedLogos.general_contractor_logo?.data?.file_path||"";el("customerLogoName").textContent=customerLogoFile.split(/[\\/]/).pop()||"Не выбрано";el("contractorLogoName").textContent=contractorLogoFile.split(/[\\/]/).pop()||"Не выбрано";await Promise.all([showPreview("photoPreview",coverFile,"Предпросмотр фото"),showPreview("bannerPreview",bannerFile,"Предпросмотр баннера"),Promise.resolve(syncAdjust()),showPreview("customerLogoPreview",customerLogoFile,"Логотип заказчика"),showPreview("contractorLogoPreview",contractorLogoFile,"Логотип генподрядчика")]);const vals={};sections.forEach(s=>vals[s.section_key]=s.enabled);el("formSections").innerHTML=sectionChecks(vals)}let archived=!!opts.archive;if(id)try{archived=!!(await window.irArchive?.isArchive(id))}catch{}setArchiveForm(archived);if(id&&archived)try{const y=await window.irArchive.getYears(id);form.elements.year_start.value=y.start;form.elements.year_end.value=y.end}catch{}syncSectionLabels();d.showModal()};const closeWithoutSave=async()=>{await discardPending();d.close()};el("cancel").onclick=closeWithoutSave;el("dialogX").onclick=closeWithoutSave;const media={cover:{name:"photoName",box:"photoPreview",text:"Предпросмотр фото",get:()=>photo,set:v=>{photo=v}},banner:{name:"bannerName",box:"bannerPreview",text:"Предпросмотр баннера",get:()=>banner,set:v=>{banner=v}}};const takeImage=async(t,x,meta)=>{const m=media[t],prev=m.get();if(prev&&prev!==x)try{await irProject.images.remove(prev)}catch{}if(meta){if(cropMeta[t]?.original&&cropMeta[t].original!==meta.original)await forgetPendingOriginal(t);cropMeta[t]=meta}else await forgetPendingOriginal(t);m.set(x);el(m.name).textContent=x.split(/[\\/]/).pop();await showPreview(m.box,x,m.text);syncAdjust()};const chooseImage=async t=>{try{if(cropAvailable()){const r=await window.irImageCrop.pick(t);if(r)await takeImage(t,r.file,{original:r.original,crop:r.crop});return}const x=await irProject.objects.selectImage(t);if(x)await takeImage(t,x,null)}catch(e){alert("Картинка не загружена: "+(e.message||e))}};const adjustImage=async t=>{const saved=savedPhotos[t]?.data||{},meta=cropMeta[t],source=meta?.original||(!media[t].get()&&saved.original_path)||media[t].get()||saved.file_path||"";if(!source)return chooseImage(t);const crop=meta?.original?meta.crop:(!media[t].get()&&saved.original_path?saved.crop:null);try{const r=await window.irImageCrop.open({type:t,file:source,crop});if(r)await takeImage(t,r.file,{original:r.original,crop:r.crop})}catch(e){alert("Не удалось открыть окно подгонки: "+(e.message||e))}};el("photoButton").onclick=()=>chooseImage("cover");el("bannerButton").onclick=()=>chooseImage("banner");el("photoAdjust").onclick=()=>adjustImage("cover");el("bannerAdjust").onclick=()=>adjustImage("banner");el("customerLogoButton").onclick=async()=>{const x=await irProject.company.selectLogo();if(x){if(customerLogo)try{await irProject.images.remove(customerLogo)}catch{}customerLogo=x;el("customerLogoName").textContent=x.split(/[\\/]/).pop();await showPreview("customerLogoPreview",x,"Логотип заказчика")}};el("contractorLogoButton").onclick=async()=>{const x=await irProject.company.selectLogo();if(x){if(contractorLogo)try{await irProject.images.remove(contractorLogo)}catch{}contractorLogo=x;el("contractorLogoName").textContent=x.split(/[\\/]/).pop();await showPreview("contractorLogoPreview",x,"Логотип генподрядчика")}};el("formSections").addEventListener("change",syncSectionLabels);form.elements.short_name.addEventListener("input",()=>form.elements.short_name.setCustomValidity(""));el("toggleAllSections").onclick=()=>{document.querySelectorAll("[data-form-section]").forEach(x=>x.checked=true);syncSectionLabels()};form.onsubmit=async e=>{e.preventDefault();const f=new FormData(form),id=f.get("id"),shortName=String(f.get("short_name")||"").trim(),payload={name:f.get("name"),customer:f.get("customer"),general_contractor:f.get("general_contractor"),address:f.get("address"),status:f.get("status")||"Завершен",sections:readSectionChecks()};const archive=!!el("archiveKind")?.checked;if(archive){payload.status="Завершен";payload.sections=Object.fromEntries(Object.keys(sectionNames).map(k=>[k,false]))}if(!shortName){form.elements.short_name.focus();form.elements.short_name.setCustomValidity("Укажите краткое название объекта.");form.elements.short_name.reportValidity();return}
 let objectId=id;if(id)await data().objects.update(id,payload);else objectId=(await data().objects.create(payload)).id;try{if(window.irArchive&&(archive||id))await window.irArchive.setArchive(objectId,archive);if(archive&&window.irArchive?.setYears)await window.irArchive.setYears(objectId,form.elements.year_start?.value,form.elements.year_end?.value)}catch(e){console.error("archive kind",e)}
 const previousShort=await objectShortNameRecord(objectId),shortPayload={record_type:"object_short_name",title:"Краткое название объекта",data:{entity_type:"object_short_name",value:shortName}};
 if(previousShort)await objectSection(objectId,"object-meta").update(previousShort.id,shortPayload);
 else await objectSection(objectId,"object-meta").create(shortPayload);
 try{window.parent?.irTabRefreshObjectName?.(String(objectId))}catch(e){}
 if(photo){savedPhotos.cover=await saveObjectPhoto(objectId,"cover",photo,savedPhotos.cover,cropMeta.cover);photo="";cropMeta.cover=null}if(banner){savedPhotos.banner=await saveObjectPhoto(objectId,"banner",banner,savedPhotos.banner,cropMeta.banner);banner="";cropMeta.banner=null}if(customerLogo){savedLogos.customer_logo=await saveObjectLogo(objectId,"customer_logo",customerLogo,savedLogos.customer_logo);customerLogo=""}if(contractorLogo){savedLogos.general_contractor_logo=await saveObjectLogo(objectId,"general_contractor_logo",contractorLogo,savedLogos.general_contractor_logo);contractorLogo=""}d.close();if(payload.status==="Завершен"&&!archive)setTimeout(()=>window.irDrawingsPurge?.offer?.(objectId),300);if(id)go(`/objects/object/${id}`);else if(archive)go(`/objects/object/${objectId}`);else objectsPage()};el("deleteObject").onclick=async()=>{const id=form.elements.id.value,name=form.elements.name.value;if(!id)return;if(!await irConfirm(`Удалить объект «${name}»?\n\nВсе данные этого объекта будут удалены.`))return;await discardPending();await data().objects.remove(id);d.close();go("/objects");objectsPage()}}
async function objectPage(id){const o=await data().objects.get(id);if(!o)return go("/objects");const [sections,photos]=await Promise.all([data().sections.get(id),objectPhotoMap(id)]);let bannerUrl="";const bannerFile=photos.banner?.data?.file_path||"";if(bannerFile)try{bannerUrl=await irProject.images.read(bannerFile)}catch{}app.innerHTML=`${bannerUrl?'<div class="object-page-banner" id="objectPageBanner"></div>':""}<div class="object-page-head"><button class="back" id="back">← Объекты</button><div><h1>${esc(o.name)}</h1><p>Заказчик: ${esc(o.customer||"—")}${String(o.general_contractor||"").trim()?" · Генподрядчик: "+esc(o.general_contractor):""} · ${esc(o.address)}</p></div><button class="ghost-btn" id="editObject">✎ Редактировать объект</button></div><div class="sections">${sections.map(s=>`<div class="section-row"><button class="section-link" data-section="${esc(s.section_key)}" ${s.enabled?"":"disabled"}>${esc(s.title||sectionNames[s.section_key]||s.section_key)}</button><span class="section-state ${s.enabled?"on":"off"}">${s.enabled?"Включён":"Отключён"}</span></div>`).join("")}<div class="section-row"><button class="section-link" data-section="ai-recognition">ИИ-распознавание</button><span class="section-state on">Отдельный модуль</span></div></div>${formHtml()}${versionHtml()}`;if(bannerUrl){const b=el("objectPageBanner");b.style.backgroundImage=`linear-gradient(180deg,rgba(10,17,27,.03),rgba(10,17,27,.20)),url("${bannerUrl}")`}refreshVersion();el("back").onclick=()=>go("/objects");document.querySelectorAll("[data-section]").forEach(x=>x.onclick=()=>go(`/objects/object/${id}/${x.dataset.section}`));setupObjectForm();el("editObject").onclick=()=>openObjectForm(id)}
async function sectionPage(id,key){const o=await data().objects.get(id);if(!o)return go("/objects");const sections=await data().sections.get(id),section=sections.find(x=>x.section_key===key);if(!section?.enabled)return go(`/objects/object/${id}`);if(key==="photos"&&typeof window.irPhotosPage==="function")return window.irPhotosPage(id);app.innerHTML=`<button class="back" id="back">← ${esc(o.name)}</button><h1>${esc(section.title||sectionNames[key]||key)}</h1>${versionHtml()}`;refreshVersion();el("back").onclick=()=>go(`/objects/object/${id}`)}
async function render(){const route=location.hash.slice(1)||"/objects";if(route==="/objects")return objectsPage();if(route==="/workers"&&window.irWorkersPage)return window.irWorkersPage();let m=route.match(/^\/objects\/object\/(\d+)$/);if(m)return objectPage(m[1]);m=route.match(/^\/objects\/object\/(\d+)\/reports(?:\/(new|\d+)(?:\/(edit))?)?$/);if(m&&window.irReportsPage){const oid=m[1],part=m[2]||"",edit=m[3]==="edit";if(part==="new")return window.irReportsPage(oid,{mode:"new"});if(/^\d+$/.test(part))return window.irReportsPage(oid,{mode:edit?"edit":"view",reportId:part});return window.irReportsPage(oid)}m=route.match(/^\/objects\/object\/(\d+)\/extra-works(?:\/([A-Za-z0-9_-]+))?$/);if(m&&window.irAdditionalWorksPage)return window.irAdditionalWorksPage(m[1],{workId:m[2]||""});m=route.match(/^\/objects\/object\/(\d+)\/([^/]+)$/);if(m){const key=decodeURIComponent(m[2]);if(key==="reports"&&window.irReportsPage)return window.irReportsPage(m[1]);if(key==="marks"&&window.irMarksPage)return window.irMarksPage(m[1]);if(key==="fasteners")return window.irFastenersPage?.(m[1]);if(key==="executive-docs")return window.irExecDocsPage?.(m[1]);if(key==="letters")return window.irLettersPage?.(m[1]);if(key==="trash")return window.irTrash?.page(m[1]);if(key==="work-types"&&window.irWorkTypesPage)return window.irWorkTypesPage(m[1]);if(key==="acted-days"&&window.irActedDaysPageV3)return window.irActedDaysPageV3(m[1]);if(key==="penalties"&&window.irPenaltiesPageV2)return window.irPenaltiesPageV2(m[1]);if(key==="finance"&&window.irFinancePage)return window.irFinancePage(m[1]);if(key==="workers"&&window.irWorkersPage)return window.irWorkersPage(m[1]);if(key==="scheme"&&window.irSchemePage)return window.irSchemePage(m[1]);if(key==="ai-recognition"&&window.irAiRecognitionPage)return window.irAiRecognitionPage(m[1]);return sectionPage(m[1],key)}go("/objects")}
try{if("scrollRestoration"in history)history.scrollRestoration="manual"}catch{}
function scrollPageTop(){window.scrollTo(0,0);document.documentElement.scrollTop=0;document.body.scrollTop=0}
async function routeChanged(){scrollPageTop();await render();requestAnimationFrame(()=>scrollPageTop())}
window.addEventListener("hashchange",routeChanged);
// The first page only after every script of the window has put its pages in (the engineer 03.12.2026: «внутри накладной
// нажимаю обновить и кидает на все объекты»). The router picks the page at once, and at this point the later files — the
// deliveries with their «?id=…» / «?mode=edit», «Работники», the schedule, the unified sections — had not come yet: a
// page opened anew (reload, a duplicated tab, a new window) fell to the bare section page («deliveries») or to the object.
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",()=>routeChanged(),{once:true});else setTimeout(routeChanged,0);
;

/* #30: src/object-sort-latest-report.js */
"use strict";
(()=>{
 const dateStamp=v=>{
  const s=String(v||"").trim();if(!s)return 0;
  const iso=s.slice(0,10),t=Date.parse(/^\d{4}-\d{2}-\d{2}$/.test(iso)?`${iso}T00:00:00Z`:s);
  return Number.isFinite(t)?t:0;
 };
 const updatedStamp=r=>{const s=String(r?.updated_at||r?.created_at||"").trim();if(!s)return 0;const t=Date.parse(s.includes("T")?s:s.replace(" ","T")+"Z");return Number.isFinite(t)?t:0};
 async function reportFreshness(id){
  try{
   const rows=await irProject.data.forObject(id).section("reports").list();
   let best={has:false,date:0,id:0,updated:0};
   for(const r of Array.isArray(rows)?rows:[]){
    const d=r?.data||r||{},date=dateStamp(d.date||d.report_date),rid=Number(r?.id)||0,updated=updatedStamp(r);
    if(!best.has||date>best.date||(date===best.date&&rid>best.id)||(date===best.date&&rid===best.id&&updated>best.updated))best={has:true,date,id:rid,updated};
   }
   return best;
  }catch(e){console.error("object latest report sort",id,e);return{has:false,date:0,id:0,updated:0}}
 }
 async function reportActivity(id){
  let lastId=0,lastTime=0;
  try{for(const r of await irProject.data.forObject(id).section("reports").list()){const rid=Number(r?.id)||0,t=updatedStamp(r);if(rid>lastId)lastId=rid;if(t>lastTime)lastTime=t}}catch{}
  return{lastId,lastTime}
 }
 async function sortObjectsByLatestReport(){
  const objects=await irProject.data.objects.list();
  const enriched=await Promise.all((Array.isArray(objects)?objects:[]).map(async o=>({
   ...o,
   _latestReport:await reportFreshness(o.id),
   // Last change of the object from its reports only (read above anyway): the old way read every section of every
   // object — the montage scheme of thousands of elements too — at each return to the list of objects, and the
   // program stood (the engineer 02.11.2026 «при переходе в объекты со страницы объекта… подвисает»).
   _activity:await reportActivity(o.id)
  })));
  return enriched.sort((a,b)=>{
   const aActive=a.status!=="Завершен",bActive=b.status!=="Завершен";
   if(aActive!==bActive)return aActive?-1:1;
   if(a._latestReport.has!==b._latestReport.has)return a._latestReport.has?-1:1;
   if(b._latestReport.date!==a._latestReport.date)return b._latestReport.date-a._latestReport.date;
   if(b._latestReport.id!==a._latestReport.id)return b._latestReport.id-a._latestReport.id;
   if(b._latestReport.updated!==a._latestReport.updated)return b._latestReport.updated-a._latestReport.updated;
   if((b._activity?.lastId||0)!==(a._activity?.lastId||0))return(b._activity?.lastId||0)-(a._activity?.lastId||0);
   if((b._activity?.lastTime||0)!==(a._activity?.lastTime||0))return(b._activity?.lastTime||0)-(a._activity?.lastTime||0);
   return Number(b.id)-Number(a.id);
  });
 }
 try{sortedObjects=sortObjectsByLatestReport}catch{}
 try{window.sortedObjects=sortObjectsByLatestReport}catch{}
 if((location.hash.slice(1)||"/objects")==="/objects")setTimeout(()=>{try{if(typeof objectsPage==="function")objectsPage()}catch(e){console.error(e)}},0);
})();

;

;
/* #31: src/schedule-page-v2.js */
"use strict";
(()=>{
 const workLabel=(v,context="base")=>window.irWorkNames?.format?.(v,context)||String(v??"");
 const esc=v=>String(v??"").replace(/[&<>\"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
 const fmt=v=>{if(!v)return"—";const p=String(v).slice(0,10).split("-");return p.length===3?`${p[2]}.${p[1]}.${p[0]}`:String(v)};
 const route=()=>location.hash.match(/^#\/objects\/object\/(\d+)\/schedule\/?$/)?.[1]||"";
 const DAY=86400000;
 const arr=v=>Array.isArray(v)?v:[];
 const num=v=>{const n=Number(String(v??"").trim().replace(/\s/g,"").replace(",","."));return Number.isFinite(n)?n:0};
 const nfmt=v=>{const n=num(v);return Number.isInteger(n)?String(n):String(Number(n.toFixed(4))).replace(".",",")};
 const norm=v=>String(v??"").trim().toLowerCase().replace(/\s+/g," ");
 const iso=v=>String(v||"").slice(0,10);
 const dateMs=v=>{const s=iso(v),t=s?Date.parse(`${s}T00:00:00Z`):NaN;return Number.isFinite(t)?t:null};
 const todayMs=()=>{const d=new Date();return Date.UTC(d.getFullYear(),d.getMonth(),d.getDate())};
 const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
 const markTotal=x=>{const d=x?.data||x||{},raw=d.total_value??d.total_volume;if(raw!==undefined&&raw!==null&&String(raw).trim()!=="")return num(raw);return num(d.qty??d.count)*num(d.unit_volume??d.volume_one)};
 const reportVolume=w=>{const raw=w?.volume??w?.total_volume,q=num(w?.qty??w?.count??w?.quantity),hasMark=Boolean(String(w?.mark_id||w?.mark||"").trim());if(raw!==undefined&&raw!==null&&String(raw).trim()!==""){const v=num(raw);return v||(!hasMark?q:0)}const uv=num(w?.unit_volume??w?.volume_one);return uv?q*uv:(!hasMark?q:0)};
 window.irSchedulePage=async oid=>{
  document.body.classList.remove("ir-object-overview");
  const app=document.getElementById("app"),o=await irProject.data.objects.get(oid);if(!app||!o)return;
  const root=irProject.data.forObject(oid),scheduleApi=root.section("schedule"),workApi=root.section("work-types"),marksApi=root.section("marks"),reportsApi=root.section("reports");
  const metaApi=root.section("object-meta");
  let [rows,workTypes,marks,reports,metas]=await Promise.all([scheduleApi.list().catch(()=>[]),workApi.list().catch(()=>[]),marksApi.list().catch(()=>[]),reportsApi.list().catch(()=>[]),metaApi.list().catch(()=>[])]);
  // «Комментарий к графику» (инженер 01.12.2026): общий — запись object-meta «schedule_comment», у строки — data.comment
  const ctrShow=(c,k)=>!Array.isArray(c?.data?.show_in)||c.data.show_in.includes(k);const ctrName=c=>{const d=c?.data||{},m=String(d.date||"").match(/^(\d{4})-(\d{2})-(\d{2})/);return"Договор № "+(d.number||"—")+(m?` от ${m[3]}.${m[2]}.${m[1]}`:"")};
  const ctrFor=id=>arr(metas).filter(c=>c.record_type==="contract"&&ctrShow(c,"schedule")&&id&&(c.data?.work_type_ids||[]).map(String).includes(String(id))).map(ctrName);
  const NOTE="schedule_comment";let noteRec=arr(metas).find(r=>r.record_type===NOTE)||null;
  const noteText=()=>String(noteRec?.data?.text||"");
  const canEdit=()=>window.irAccess?window.irAccess.canEdit("schedule"):false;
  const sortRows=()=>rows.sort((a,b)=>String(a.data?.start_date||"").localeCompare(String(b.data?.start_date||""))||Number(a.id)-Number(b.id));
  // цепочка «КМ → изготовление по КМД → монтаж» (инженер 01.12.2026): строка изготовления другой организации связана со строкой монтажа (data.link_id) и стоит перед ней
  const isExt=r=>r?.data?.external===true,linkOf=r=>isExt(r)?String(r.data?.link_id||""):"",linkedTo=r=>{const k=linkOf(r);return k?rows.find(o=>!isExt(o)&&String(o.id)===k)||null:null};
  const ordered=()=>{sortRows();const out=[];for(const r of rows){if(linkedTo(r))continue;if(!isExt(r))for(const x of rows)if(linkOf(x)===String(r.id))out.push(x);out.push(r)}return out};
  const listHtml=()=>{const list=ordered();let html="",i=0;while(i<list.length){const r=list[i];if(linkedTo(r)){const k=linkOf(r),from=i;while(i<list.length&&linkOf(list[i])===k)i++;const t=list[i],code=t?.data?.project_code||"";html+=`<div class="schedule-chain"><div class="schedule-chain-head"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/></svg>${code?`<b>${esc(code)}</b>`:""}<span>изготовление по КМД → монтаж</span></div>${list.slice(from,i+1).map((x,j)=>rowHtml(x,from+j)).join("")}</div>`;i++}else{html+=rowHtml(r,i);i++}}return html};
  const optionText=w=>{const d=w.data||{},service=d.accounting_type==="service"||norm(d.unit)==="услуга";return `${workLabel(d.work_type||w.title||"Без названия","mount")}${service?" · Услуга":d.project_code?` · ${d.project_code}`:""}`};
  const catalog=()=>arr(workTypes).map(w=>{const d=w.data||{},service=d.accounting_type==="service"||norm(d.unit)==="услуга",explicitMarked=d.has_marks===true||["installation","fabrication"].includes(d.work_category),has_marks=!service&&(explicitMarked||(!d.work_category&&d.has_marks!==false&&(norm(d.work_type||w.title).includes("монтаж")||norm(d.work_type||w.title).includes("изготов")||arr(marks).some(m=>String(m.data?.work_type_id||"")===String(w.id)))));return{id:String(w.id),name:d.work_type||w.title||"Без названия",code:d.project_code||"",code2:String(d.project_code_2||"").trim(),unit:d.unit||"",accounting_type:service?"service":"volume",has_marks,planned_volume:num(d.planned_volume??d.plan_volume),preliminary_volume:num(d.preliminary_volume)}});
  const resolveWork=(rawId,name,code)=>{const list=catalog(),id=String(rawId||""),byId=list.find(x=>x.id===id);if(byId){const nameOk=!name||norm(byId.name)===norm(name),codeOk=!code||!byId.code||norm(byId.code)===norm(code);if(nameOk&&codeOk)return byId}let hit=list.find(x=>norm(x.name)===norm(name)&&norm(x.code)===norm(code));if(!hit&&code){const a=list.filter(x=>norm(x.code)===norm(code));if(a.length===1)hit=a[0]}if(!hit&&name){const a=list.filter(x=>norm(x.name)===norm(name));if(a.length===1)hit=a[0]}return hit||{id,name:name||"Без названия",code:code||"",unit:""}};
  function analysisMaps(){
   const plans=new Map(),facts=new Map(),days=new Map(),first=new Map();
   for(const w of catalog())if(w.accounting_type!=="service"&&!w.has_marks&&w.planned_volume>0)plans.set(w.id,w.planned_volume);
   for(const r of arr(marks)){const d=r.data||{},m=resolveWork(d.work_type_id,d.work_type,d.project_code);if(!m?.id||m.accounting_type==="service")continue;plans.set(m.id,(plans.get(m.id)||0)+markTotal(r))}
   for(const r of arr(reports)){const d=r.data||r,day=iso(d.date||d.report_date);for(const w of arr(d.items||d.works)){const m=resolveWork(w.work_type_id,w.work_type||w.type,w.project_code||w.code);if(!m?.id||m.accounting_type==="service"||w.accounting_type==="service"||w.is_service===true||norm(w.unit)==="услуга")continue;const v=reportVolume(w);if(v<=0)continue;facts.set(m.id,(facts.get(m.id)||0)+v);if(day){if(!days.has(m.id))days.set(m.id,new Set());days.get(m.id).add(day);const t=dateMs(day);if(t!==null&&(first.get(m.id)==null||t<first.get(m.id)))first.set(m.id,t)}}}
   // пока нет ведомости марок — план по предварительному общему объёму вида работ (инженер 02.12.2026)
   for(const w of catalog())if(w.has_marks&&w.accounting_type!=="service"&&!plans.get(w.id)&&w.preliminary_volume>0)plans.set(w.id,w.preliminary_volume);
   return{plans,facts,days,first}
  }
  function analysisFor(r){
   const d=r.data||{},m=resolveWork(d.work_type_id,d.work_type||r.title,d.project_code),id=m.id,start=dateMs(d.start_date),end=dateMs(d.end_date),today=todayMs(),unit=m.unit||"ед.";
   // работа другой организации (инженер 01.12.2026: «изготовление КМ1–КМ3 делает генподрядчик»): процент выполнения вручную
   if(d.external===true){
    const u=d.unit||"т",plan=num(d.plan_volume),hasFact=d.fact_volume!==undefined&&d.fact_volume!=="",fact=hasFact?Math.max(0,num(d.fact_volume)):(plan>0?plan*clamp(num(d.fact_pct),0,100)/100:0),factPct=plan>0?clamp(fact/plan*100,0,100):0,remain=plan>0?Math.max(0,plan-fact):0;
    const totalDays=start!==null&&end!==null&&end>=start?Math.max(1,Math.floor((end-start)/DAY)+1):0,elapsed=totalDays?(today<start?0:today>end?totalDays:Math.floor((today-start)/DAY)+1):0,planPct=totalDays?clamp(elapsed/totalDays*100,0,100):0,deviation=factPct-planPct,daysLeft=end===null?0:(today>end?0:Math.max(0,Math.ceil((end-today)/DAY))),need=plan>0?(daysLeft>0?remain/daysLeft:remain>0?Infinity:0):NaN;
    const who=d.executor||"Генподрядчик";let tone="neutral",status="Не начато",note=plan>0?"":"Задайте плановый объём — тогда график посчитает процент выполнения.";
    if(factPct>=99.999){tone="good";status="Выполнено";note=""}
    else if(end!==null&&today>end){tone="bad";status="Срок истёк";note=`Плановый срок прошёл, выполнено ${nfmt(fact)} ${u}${plan>0?` (${nfmt(Math.round(factPct*10)/10)}%)`:""}.`}
    else if(start!==null&&today<start&&fact>0){tone="good";status="Раньше срока";note=`Начато раньше срока: по графику начало ${fmt(d.start_date)}.`}
    else if(start!==null&&today<start){status="Ещё не начато";note=`Начало по графику ${fmt(d.start_date)}.`}
    else if(deviation>=-3){tone="good";status="По графику"}
    else if(deviation>=-10){tone="warn";status="Есть риск";note=`Отставание ${totalDays?Math.round(Math.max(0,-deviation)/100*totalDays)+" дн. ":""}(${nfmt(Math.round(Math.abs(deviation)*10)/10)} п.п.)`}
    else{tone="bad";status="Отставание";note=`Отставание ${totalDays?Math.round(Math.max(0,-deviation)/100*totalDays)+" дн. ":""}(${nfmt(Math.round(Math.abs(deviation)*10)/10)} п.п.)`}
    let forecast="Нет темпа",forecastMs=null;if(plan<=0)forecast="Нет плана";else if(remain<=1e-9){forecast="Завершено";forecastMs=today}else if(fact>0&&elapsed>0){forecastMs=today+Math.ceil(remain/(fact/elapsed))*DAY;forecast=fmt(new Date(forecastMs).toISOString().slice(0,10))}else if(start!==null&&today<start)forecast="Ещё не начато";
    const r1=x=>Math.round(x*10)/10,lagDays=totalDays&&planPct>factPct&&factPct<99.999?Math.round((planPct-factPct)/100*totalDays):0;return{lagDays,external:true,executor:who,unit:u,plan,own:plan>0,fact,remain,workedDays:0,avg:0,need:Number.isFinite(need)?Math.round(need*100)/100:need,daysLeft,planPct:r1(planPct),factPct:r1(factPct),deviation:r1(deviation),forecast,forecastMs,end,tone,status,note}
   }
   if(m.accounting_type==="service"){
    let completed=false,doneDate="";
    for(const rec of arr(reports)){const rd=rec.data||rec,date=iso(rd.date||rd.report_date);for(const w of arr(rd.items||rd.works)){const same=String(w.work_type_id||"")===id||(!w.work_type_id&&norm(w.work_type||w.type)===norm(m.name));if(!same)continue;const done=w.completed===true||w.service_completed===true||String(w.status||"").toLowerCase()==="done"||String(w.status||"").toLowerCase()==="выполнено";if(done){completed=true;if(!doneDate||date>doneDate)doneDate=date}}}
    let tone="neutral",status="Не выполнено",note="Услуга ещё не отмечена выполненной в ежедневном отчёте.";
    if(completed){tone="good";status="Выполнено";note=doneDate?`Выполнение отмечено в отчёте от ${fmt(doneDate)}.`:"Услуга выполнена."}
    else if(end!==null&&today>end){tone="bad";status="Просрочено";note="Плановый срок услуги истёк, выполнение не отмечено."}
    else if(start!==null&&today<start){status="Ещё не начато";note=`По графику услуга начинается ${fmt(d.start_date)}.`}
    return{service:true,start,end,completed,doneDate,tone,status,note}
   }
   const maps=analysisMaps();
   // плановый объём, заданный инженером в строке графика (01.12.2026 «мне надо где-то веса проставить»), главнее схемы
   const own=num(d.plan_volume),plan=own>0?own:(maps.plans.get(id)||0),fact=maps.facts.get(id)||0,remain=Math.max(0,plan-fact),workedDays=maps.days.get(id)?.size||0,avg=workedDays?fact/workedDays:0;
   const totalDays=start!==null&&end!==null&&end>=start?Math.max(1,Math.floor((end-start)/DAY)+1):0,elapsed=totalDays?(today<start?0:today>end?totalDays:Math.floor((today-start)/DAY)+1):0,planPct=totalDays?clamp(elapsed/totalDays*100,0,100):0,factPct=plan>0?clamp(fact/plan*100,0,100):0,deviation=factPct-planPct,daysLeft=end===null?0:(today>end?0:Math.max(0,Math.ceil((end-today)/DAY))),need=daysLeft>0?remain/daysLeft:remain>0?Infinity:0;
   const firstMs=maps.first.get(id),calendarDays=firstMs!=null?Math.max(1,Math.floor((Math.max(firstMs,today)-firstMs)/DAY)+1):0,calendarRate=calendarDays?fact/calendarDays:0;
   let forecast="Нет темпа",forecastMs=null;if(plan<=0)forecast="Нет плана";else if(remain<=1e-9){forecast="Завершено";forecastMs=today}else if(calendarRate>0){forecastMs=today+Math.ceil(remain/calendarRate)*DAY;forecast=fmt(new Date(forecastMs).toISOString().slice(0,10))}
   let tone="neutral",status="Не начато",note="Фактические объёмы ещё не отражены в ежедневных отчётах.";
   if(plan<=0){status="Нет плана";note=m.has_marks?"В ведомости марок нет планового объёма для этого вида работ.":"Не указан объём выполняемой работы."}
   else if(factPct>=99.999){tone="good";status="Выполнено";note="Плановый объём выполнен."}
   else if(end!==null&&today>end&&remain>0){tone="bad";status="Срок истёк";note=`До выполнения плана осталось ${nfmt(remain)} ${unit}; плановый срок уже завершён.`}
   // начато раньше срока — зелёным (инженер 01.12.2026 «что изготовлено раньше срока или в срок зеленым»)
   else if(start!==null&&today<start&&fact>0){tone="good";status="Раньше срока";note=`Начато раньше срока: по графику начало ${fmt(d.start_date)}.`}
   else if(start!==null&&today<start){status="Ещё не начато";note=`Работы по графику начинаются ${fmt(d.start_date)}.`}
   else if(deviation>=-3){tone="good";status="По графику";note=avg>0?`Текущий средний темп — ${nfmt(avg)} ${unit}/день.`:"Работы идут в пределах планового графика."}
   else if(deviation>=-10){tone="warn";status="Есть риск";note=`Отставание ${totalDays?Math.round(Math.max(0,-deviation)/100*totalDays)+" дн. ":""}(${nfmt(Math.round(Math.abs(deviation)*10)/10)} п.п.); требуется темп ${Number.isFinite(need)?nfmt(Math.round(need*100)/100)+" "+unit+"/день":"срок истёк"}.`}
   else{tone="bad";status="Отставание";note=`Отставание ${totalDays?Math.round(Math.max(0,-deviation)/100*totalDays)+" дн. ":""}(${nfmt(Math.round(Math.abs(deviation)*10)/10)} п.п.); для выхода в срок требуется ${Number.isFinite(need)?nfmt(Math.round(need*100)/100)+" "+unit+"/день":"пересмотр срока"}.`}
   const links=rows.filter(x=>linkOf(x)===String(r.id));let made=null;
   if(links.length){made=links.reduce((t,x)=>t+num(analysisFor(x).fact),0);const due=plan*planPct/100;if(plan>0&&factPct<99.999&&due>made+1e-6)note=`${note} Изготовлено ${nfmt(Math.round(made*100)/100)} ${unit}, а по плану на сегодня нужно смонтировать ${nfmt(Math.round(due*100)/100)} ${unit}.`.trim()}
   const lagDays=plan>0&&totalDays&&planPct>factPct&&factPct<99.999?Math.round((planPct-factPct)/100*totalDays):0;
   return{unit,plan,own:own>0,fact,remain,workedDays,avg,need,daysLeft,planPct,factPct,deviation,forecast,forecastMs,end,tone,status,note,made,lagDays}
  }
  const metric=(label,value,sub="")=>`<div class="schedule-analysis-metric"><span>${esc(label)}</span><b>${esc(value)}</b>${sub?`<small>${esc(sub)}</small>`:""}</div>`;
  const moreOpen=new Set();
  function analysisHtml(r){const a=analysisFor(r);if(a.service)return `<div class="schedule-analysis schedule-analysis-service tone-${a.tone}${moreOpen.has(String(r.id))?" open":""}"><div class="schedule-analysis-title"><div><b>Анализ услуги</b><span>${esc(a.note)}</span></div><div class="schedule-analysis-side"><em>${esc(a.status)}${a.lagDays>0?` · ${a.lagDays} дн.`:""}</em><button type="button" class="schedule-analysis-more" data-analysis-more="${esc(r.id)}" aria-expanded="${moreOpen.has(String(r.id))}">${moreOpen.has(String(r.id))?"Скрыть":"Подробнее"}</button></div></div><div class="schedule-analysis-metrics service">${metric("Ед. изм.","услуга")}${metric("Начало",a.start!==null?fmt(new Date(a.start).toISOString().slice(0,10)):"—")}${metric("Срок",a.end!==null?fmt(new Date(a.end).toISOString().slice(0,10)):"—")}${metric("Выполнено",a.completed?(a.doneDate?fmt(a.doneDate):"Да"):"Нет")}</div></div>`;if(a.external){const u=a.unit,has=a.plan>0,dev=`${a.deviation>=0?"+":""}${String(Number(a.deviation.toFixed(1))).replace(".",",")}%`;return `<div class="schedule-analysis schedule-analysis-ext tone-${a.tone}${moreOpen.has(String(r.id))?" open":""}"><div class="schedule-analysis-title"><div><b>Анализ</b><span>${esc(a.note)}</span></div><div class="schedule-analysis-side"><em>${esc(a.status)}${a.lagDays>0?` · ${a.lagDays} дн.`:""}</em><button type="button" class="schedule-analysis-more" data-analysis-more="${esc(r.id)}" aria-expanded="${moreOpen.has(String(r.id))}">${moreOpen.has(String(r.id))?"Скрыть":"Подробнее"}</button></div></div><div class="schedule-analysis-metrics">${metric("План",has?`${nfmt(a.plan)} ${u}`:"—")}${metric("Выполнено",`${nfmt(Math.round(a.factPct*10)/10)}%`,has?`${nfmt(a.fact)} ${u}`:"")}${metric("Осталось",has?`${nfmt(a.remain)} ${u}`:`${nfmt(100-a.factPct)}%`)}${metric("Нужно / день",has?(Number.isFinite(a.need)?`${nfmt(Math.round(a.need*100)/100)} ${u}`:"Срок истёк"):"—")}${metric("Дней осталось",a.daysLeft?String(a.daysLeft):"0")}${metric("Отклонение",dev)}${metric("Прогноз",a.forecast,a.forecastMs&&a.end&&a.forecastMs>a.end?"Позже плана":a.forecastMs&&a.end&&a.forecastMs<=a.end?"В пределах срока":"")}</div><div class="schedule-analysis-progress"><div class="schedule-analysis-progress-labels"><span>Факт <b>${nfmt(Math.round(a.factPct*10)/10)}%</b>${a.plan>0?` · ${nfmt(a.fact)} из ${nfmt(a.plan)} ${a.unit}`:""}${a.made!=null?` · изготовлено ${nfmt(Math.round(a.made*100)/100)} ${a.unit}`:""}</span><span>План на сегодня <b>${nfmt(Math.round(a.planPct*10)/10)}%</b></span></div><div class="schedule-analysis-track"><i class="schedule-analysis-fact" style="width:${a.factPct.toFixed(2)}%"></i><i class="schedule-analysis-plan" style="left:${a.planPct.toFixed(2)}%"></i></div></div></div>`}const u=a.unit,needText=Number.isFinite(a.need)?`${nfmt(Math.round(a.need*100)/100)} ${u}/день`:a.remain>0?"Срок истёк":"0",dev=`${a.deviation>=0?"+":""}${String(Number(a.deviation.toFixed(1))).replace(".",",")}%`,progress=a.plan>0?`<div class="schedule-analysis-progress"><div class="schedule-analysis-progress-labels"><span>Факт <b>${nfmt(Math.round(a.factPct*10)/10)}%</b>${a.plan>0?` · ${nfmt(a.fact)} из ${nfmt(a.plan)} ${a.unit}`:""}${a.made!=null?` · изготовлено ${nfmt(Math.round(a.made*100)/100)} ${a.unit}`:""}</span><span>План на сегодня <b>${nfmt(Math.round(a.planPct*10)/10)}%</b></span></div><div class="schedule-analysis-track"><i class="schedule-analysis-fact" style="width:${a.factPct.toFixed(2)}%"></i><i class="schedule-analysis-plan" style="left:${a.planPct.toFixed(2)}%"></i></div></div>`:"";return `<div class="schedule-analysis tone-${a.tone}${moreOpen.has(String(r.id))?" open":""}"><div class="schedule-analysis-title"><div><b>Анализ</b><span>${esc(a.note)}</span></div><div class="schedule-analysis-side"><em>${esc(a.status)}${a.lagDays>0?` · ${a.lagDays} дн.`:""}</em><button type="button" class="schedule-analysis-more" data-analysis-more="${esc(r.id)}" aria-expanded="${moreOpen.has(String(r.id))}">${moreOpen.has(String(r.id))?"Скрыть":"Подробнее"}</button></div></div><div class="schedule-analysis-metrics">${metric("План",a.plan>0?`${nfmt(a.plan)} ${u}`:"—")}${metric("Выполнено",`${nfmt(a.fact)} ${u}`,a.plan>0?`${nfmt(Math.round(a.factPct*10)/10)}%`:"")}${metric("Осталось",a.plan>0?`${nfmt(a.remain)} ${u}`:"—")}${metric("Среднее / день",a.avg?`${nfmt(a.avg)} ${u}`:"—",a.workedDays?`${a.workedDays} дн. с работами`:"Нет факта")}${metric("Нужно / день",a.plan>0?needText:"—")}${metric("Дней осталось",a.daysLeft?String(a.daysLeft):a.remain>0?"0":"—")}${metric("Отклонение",a.plan>0?dev:"—")}${metric("Прогноз",a.forecast,a.forecastMs&&a.end&&a.forecastMs>a.end?"Позже плана":a.forecastMs&&a.end&&a.forecastMs<=a.end?"В пределах срока":"")}</div>${progress}</div>`}
  function rowHtml(r,i){const d=r.data||{},m=resolveWork(d.work_type_id,d.work_type||r.title,d.project_code),service=m.accounting_type==="service";return `<div class="schedule-row ${service?"schedule-service-row":""}" data-id="${r.id}"><div class="schedule-num">${i+1}</div><div><span>Вид работы</span><b>${esc(d.external?(d.work_type||r.title||"—"):workLabel(d.work_type||r.title||"—","mount"))}</b>${d.external?`<em class="schedule-ext-badge"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 21h18M5 21V7l7-4 7 4v14M9 21v-5h6v5M9 10h.01M15 10h.01"/></svg><span>${esc(d.executor||"Генподрядчик")}</span></em>`:""}</div><div><span>Шифр</span><b>${service?"—":`<strong class="schedule-code1">${esc(d.project_code||"—")}</strong>`}${!service&&!d.external&&m.code2?`<small class="schedule-code2">${esc(m.code2)}</small>`:""}${d.external?"":ctrFor(m.id||d.work_type_id).map(t=>`<small class="schedule-code2">${esc(t)}</small>`).join("")}</b></div><div><span>Дата начала</span><b>${fmt(d.start_date)}</b></div><div><span>Дата окончания</span><b>${fmt(d.end_date)}</b></div>${canEdit()?`<div class="schedule-actions"><button type="button" data-schedule-edit="${r.id}">Редактировать</button><button type="button" class="danger" data-schedule-delete="${r.id}">Удалить</button></div>`:"<div></div>"}</div>${String(d.comment||"").trim()?`<div class="schedule-row-comment"><b>Комментарий</b><span>${esc(String(d.comment).trim())}</span></div>`:""}${analysisHtml(r)}`}
  function draw(){
   sortRows();
   app.innerHTML=`<div class="schedule-page"><div class="wt-head schedule-head"><button class="back" id="scheduleBack">← Назад</button><div><h1>График работ</h1><p>${esc(o.name||"")}</p></div><div class="schedule-head-actions"><button type="button" class="schedule-export" id="scheduleExport" title="Сохранить график работ в HTML-файл (только просмотр, печать на А4)"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 4v11M7 10l5 5 5-5M5 20h14"/></svg>Выгрузить</button><button type="button" class="schedule-export" id="schedulePdf" title="Сохранить график работ в PDF — как HTML-выгрузка, на А4 (альбом)"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M14 3v6h6M8 17v-4h1.5a1.5 1.5 0 0 1 0 3H8M14 13v4M14 13h2M14 15h1.5"/></svg>PDF</button><button type="button" class="schedule-export" id="scheduleExcel" title="Сохранить график работ в Excel: монтаж и изготовление, сроки и объёмы, без диаграмм"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M14 3v6h6M8 13l4 5M12 13l-4 5"/></svg>Excel</button>${canEdit()?'<button type="button" class="primary" id="scheduleAdd">＋ Добавить срок</button>':""}</div></div>${canEdit()?`<div class="schedule-note"><label for="scheduleNote">Комментарий к графику</label><textarea id="scheduleNote" rows="2" placeholder="Например: причины отставания, договорённости по срокам">${esc(noteText())}</textarea><div class="schedule-note-bar"><span id="scheduleNoteState"></span><button type="button" id="scheduleNoteSave" hidden>Сохранить комментарий</button></div></div>`:noteText().trim()?`<div class="schedule-note"><label>Комментарий к графику</label><div class="schedule-note-text">${esc(noteText().trim())}</div></div>`:""}<div class="schedule-card"><div class="schedule-table-head"><span>№</span><span>Вид работы</span><span>Шифр</span><span>Дата начала</span><span>Дата окончания</span><span></span></div><div class="schedule-list">${rows.length?listHtml():'<div class="schedule-empty">График работ пока не заполнен</div>'}</div></div>${canEdit()?`<dialog id="scheduleDialog" class="schedule-dialog"><form id="scheduleForm"><input type="hidden" name="id"><div class="form-heading"><div><h2 id="scheduleDialogTitle">Добавить срок</h2><p class="form-subtitle">Плановые даты выполнения выбранного вида работ</p></div><button type="button" class="dialog-x" id="scheduleX">×</button></div><div class="schedule-who" role="radiogroup" aria-label="Кто выполняет"><label><input type="radio" name="who" value="our" checked>Выполняем мы</label><label><input type="radio" name="who" value="ext">Выполняет другая организация</label></div><div class="schedule-ext" id="scheduleExt" hidden><label>Наименование работы<input type="text" name="ext_name" placeholder="Например, Изготовление металлоконструкций КМ1"></label><div class="schedule-date-grid"><label>Исполнитель<input type="text" name="ext_executor" placeholder="Генподрядчик"></label><label>Шифр<input type="text" name="ext_code" placeholder="Необязательно"></label></div><div class="schedule-date-grid"><label>Единица<input type="text" name="ext_unit" placeholder="т"></label><label>Выполнено, ед.<input type="text" inputmode="decimal" name="ext_fact" placeholder="0"></label></div><label>К монтажу<select name="ext_link"><option value="">Не связано</option></select></label></div><label id="scheduleOur">Вид работы / шифр<select name="work_type_id"><option value="">Выберите вид работы</option>${workTypes.map(w=>`<option value="${w.id}">${esc(optionText(w))}</option>`).join("")}</select></label><div class="schedule-date-grid"><label>Дата начала<input type="date" name="start_date" required></label><label>Дата окончания<input type="date" name="end_date" required></label></div><label>Плановый объём<span class="schedule-plan-hint" id="schedulePlanHint"></span><input type="text" inputmode="decimal" name="plan_volume" placeholder="Например, 731,5"></label><label>Комментарий<textarea name="comment" rows="3" placeholder="Необязательно"></textarea></label><div class="schedule-form-error" id="scheduleError" hidden></div><div class="actions"><button type="button" id="scheduleCancel">Отмена</button><button type="submit" class="primary">Сохранить</button></div></form></dialog>`:""}</div>`;
   document.getElementById("scheduleBack").onclick=()=>location.hash=`/objects/object/${oid}`;
   // «Выгрузить»: the schedule as one HTML file (src/schedule-export-html.js) with the same numbers as this page
   // выборка строк перед выгрузкой (инженер 01.12.2026 «выгрузить в эксель, html - выборку дай»)
   const pickRows=what=>new Promise(done=>{const list=ordered();if(list.length<2){done(null);return}
    const lbl=r=>{const d=r.data||{},m=resolveWork(d.work_type_id,d.work_type||r.title,d.project_code);return{name:d.external?(d.work_type||r.title||"—"):workLabel(d.work_type||r.title||"—","mount"),code:m.accounting_type==="service"?"Услуга":(d.project_code||m.code||"")}};
    const groups=[["Монтаж",list.filter(r=>!/изготов/i.test(lbl(r).name))],["Изготовление",list.filter(r=>/изготов/i.test(lbl(r).name))]].filter(g=>g[1].length);
    const dlg=document.createElement("dialog");dlg.className="schedule-dialog";
    dlg.innerHTML='<form method="dialog" class="schedule-pick"><div class="form-heading"><div><h2>Что выгрузить — '+esc(what)+'</h2><p class="form-subtitle">Отметьте строки графика</p></div></div><div class="schedule-pick-all"><button type="button" data-all="1">Выбрать все</button><button type="button" data-all="0">Снять все</button></div><div class="schedule-pick-list">'+
     groups.map(([t,g])=>'<fieldset><legend><label><input type="checkbox" data-group checked>'+esc(t)+'</label></legend>'+g.map(r=>{const l=lbl(r);return'<label><input type="checkbox" name="row" value="'+esc(r.id)+'" checked><span>'+esc(l.name)+(l.code?' · <b>'+esc(l.code)+'</b>':"")+'</span></label>'}).join("")+'</fieldset>').join("")+
     '</div><div class="schedule-form-error" data-err hidden>Отметьте хотя бы одну строку</div><div class="actions"><button type="button" data-x>Отмена</button><button type="submit" class="primary">Выгрузить</button></div></form>';
    document.body.appendChild(dlg);const f=dlg.querySelector("form"),boxes=()=>[...f.querySelectorAll('input[name=row]')];
    const end=v=>{try{dlg.close()}catch{}dlg.remove();done(v)};
    f.querySelectorAll("[data-all]").forEach(b=>b.onclick=()=>{f.querySelectorAll("input[type=checkbox]").forEach(c=>c.checked=b.dataset.all==="1")});
    f.querySelectorAll("[data-group]").forEach(g=>g.onchange=()=>{g.closest("fieldset").querySelectorAll('input[name=row]').forEach(c=>c.checked=g.checked)});
    f.addEventListener("change",e=>{if(e.target.name!=="row")return;const fs=e.target.closest("fieldset"),rs=[...fs.querySelectorAll('input[name=row]')];fs.querySelector("[data-group]").checked=rs.some(c=>c.checked)});
    dlg.querySelector("[data-x]").onclick=()=>end(false);dlg.addEventListener("cancel",ev=>{ev.preventDefault();end(false)});
    f.onsubmit=ev=>{ev.preventDefault();const s=new Set(boxes().filter(c=>c.checked).map(c=>c.value));if(!s.size){f.querySelector("[data-err]").hidden=false;return}end(s.size===list.length?null:s)};
    dlg.showModal()});
   const exportItems=pick=>{const list=ordered().filter(x=>!pick||pick.has(String(x.id))),pos=new Map(list.map((x,k)=>[String(x.id),k+1]));const items=list.map(r=>{const d=r.data||{},m=resolveWork(d.work_type_id,d.work_type||r.title,d.project_code),service=m.accounting_type==="service";return{external:d.external===true,executor:d.external?(d.executor||"Генподрядчик"):"",name:d.external?(d.work_type||r.title||"—"):workLabel(d.work_type||r.title||"—","mount"),code:service?"":(d.project_code||m.code||""),code2:service||d.external?"":(m.code2||""),unit:service?"услуга":d.external?(d.unit||"т"):(m.unit||d.unit||""),start:dateMs(d.start_date),end:dateMs(d.end_date),service,comment:String(d.comment||"").trim(),chain:linkedTo(r)&&pos.has(linkOf(r))?`→ монтаж №${pos.get(linkOf(r))}`:list.some(x=>linkOf(x)===String(r.id))?`по КМД после изготовления №${list.filter(x=>linkOf(x)===String(r.id)).map(x=>pos.get(String(x.id))).sort((a,b)=>a-b).join(", ")}`:"",a:analysisFor(r)}});return items};
   // Excel без диаграмм (инженер 01.12.2026 «сделай в экселе версию без графиков, просто монтаж и изготовление сроки, количество»)
   document.getElementById("scheduleExcel").onclick=async e=>{const b=e.currentTarget;b.disabled=true;try{if(typeof window.irLazy==="function")await window.irLazy("export");if(!window.irScheduleHtml?.saveExcel)throw Error("модуль выгрузки не загрузился");const pick=await pickRows("Excel");if(pick===false)return;await window.irScheduleHtml.saveExcel({object:o,items:exportItems(pick),today:todayMs()})}catch(err){const text="Не удалось выгрузить график в Excel: "+String(err&&err.message||err);if(typeof window.irProjectNotice==="function")window.irProjectNotice(text,"error");else alert(text)}finally{b.disabled=false}};
   document.getElementById("schedulePdf").onclick=async e=>{const b=e.currentTarget;b.disabled=true;try{if(typeof window.irLazy==="function")await window.irLazy("export");if(!window.irScheduleHtml?.savePdf)throw Error("модуль выгрузки не загрузился");const pick=await pickRows("PDF");if(pick===false)return;await window.irScheduleHtml.savePdf({object:o,items:exportItems(pick),comment:noteText().trim(),today:todayMs()})}catch(err){const text="Не удалось выгрузить график в PDF: "+String(err&&err.message||err);if(typeof window.irProjectNotice==="function")window.irProjectNotice(text,"error");else alert(text)}finally{b.disabled=false}};
   document.getElementById("scheduleExport").onclick=async e=>{const b=e.currentTarget;b.disabled=true;try{if(typeof window.irLazy==="function")await window.irLazy("export");if(!window.irScheduleHtml?.save)throw Error("модуль выгрузки не загрузился");const pick=await pickRows("HTML");if(pick===false)return;const items=exportItems(pick);await window.irScheduleHtml.save({object:o,items,comment:noteText().trim(),today:todayMs()})}catch(err){const text="Не удалось выгрузить график работ: "+String(err&&err.message||err);if(typeof window.irProjectNotice==="function")window.irProjectNotice(text,"error");else alert(text)}finally{b.disabled=false}};
   if(!canEdit())return;
   const note=document.getElementById("scheduleNote"),noteSave=document.getElementById("scheduleNoteSave"),noteState=document.getElementById("scheduleNoteState");
   note.oninput=()=>{noteSave.hidden=note.value.trim()===noteText().trim();noteState.textContent=""};
   noteSave.onclick=async()=>{noteSave.disabled=true;try{const text=note.value.trim(),payload={record_type:NOTE,title:"Комментарий к графику",data:{entity_type:NOTE,text}};if(noteRec)noteRec=await metaApi.update(noteRec.id,payload)||{...noteRec,...payload};else noteRec=await metaApi.create(payload)||payload;noteRec={...noteRec,data:payload.data};noteSave.hidden=true;noteState.textContent="Сохранено"}catch(err){noteState.textContent="Не сохранилось: "+String(err&&err.message||err)}finally{noteSave.disabled=false}};
   const dialog=document.getElementById("scheduleDialog"),form=document.getElementById("scheduleForm"),error=document.getElementById("scheduleError");
   const extOn=()=>form.elements.who.value==="ext",whoPaint=()=>{const x=extOn();document.getElementById("scheduleExt").hidden=!x;document.getElementById("scheduleOur").hidden=x;ph()};
   const ph=()=>{const hint=document.getElementById("schedulePlanHint");if(extOn()){hint.textContent=`Единица: ${form.elements.ext_unit.value.trim()||"ед."}. Выполненный объём вписывается в этих же единицах, процент считает график.`;form.elements.ext_fact.closest("label").firstChild.textContent=`Выполнено, ${form.elements.ext_unit.value.trim()||"ед."}`;return}const wt=workTypes.find(w=>String(w.id)===String(form.elements.work_type_id.value)),m=wt?resolveWork(wt.id,wt.data?.work_type||wt.title,wt.data?.project_code):null,calc=m?.id?(analysisMaps().plans.get(m.id)||0):0;hint.textContent=m?`Единица: ${m.unit||"ед."}${calc>0?` · сейчас по ведомости марок ${nfmt(calc)} ${m.unit||"ед."}`:""}. Пусто — считать по ведомости.`:""};
   form.querySelectorAll('input[name="who"]').forEach(x=>x.onchange=whoPaint);form.elements.ext_unit.oninput=ph;
   const open=r=>{form.reset();error.hidden=true;form.elements.id.value=r?.id||"";const ext=r?r.data?.external===true:!workTypes.length;form.elements.who.value=ext?"ext":"our";{const sel=form.elements.ext_link,cur=String(r?.data?.link_id||"");sel.innerHTML='<option value="">Не связано</option>'+ordered().filter(x=>!isExt(x)&&String(x.id)!==String(r?.id||"")).map(x=>{const d=x.data||{},mm=resolveWork(d.work_type_id,d.work_type||x.title,d.project_code);return `<option value="${esc(x.id)}">${esc(workLabel(d.work_type||x.title||"—","mount")+((d.project_code||mm.code)?" · "+(d.project_code||mm.code):""))}</option>`}).join("");sel.value=cur;if(sel.value!==cur)sel.value=""}if(ext&&r){const d=r.data||{};form.elements.ext_name.value=d.work_type||r.title||"";form.elements.ext_executor.value=d.executor||"";form.elements.ext_code.value=d.project_code||"";form.elements.ext_unit.value=d.unit||"";const fv=d.fact_volume!==undefined&&d.fact_volume!==""?num(d.fact_volume):(num(d.plan_volume)>0?num(d.plan_volume)*num(d.fact_pct)/100:0);form.elements.ext_fact.value=fv>0?nfmt(Math.round(fv*1000)/1000):""}form.elements.work_type_id.value=ext?"":(r?.data?.work_type_id||"");form.elements.start_date.value=r?.data?.start_date||"";form.elements.end_date.value=r?.data?.end_date||"";form.elements.comment.value=r?.data?.comment||"";form.elements.plan_volume.value=num(r?.data?.plan_volume)>0?nfmt(r.data.plan_volume):"";whoPaint();form.elements.work_type_id.onchange=ph;document.getElementById("scheduleDialogTitle").textContent=r?"Редактировать срок":"Добавить срок";dialog.showModal()};
   document.getElementById("scheduleAdd").onclick=()=>open();
   document.getElementById("scheduleX").onclick=()=>dialog.close();document.getElementById("scheduleCancel").onclick=()=>dialog.close();
   document.querySelectorAll("[data-schedule-edit]").forEach(b=>b.onclick=()=>open(rows.find(r=>String(r.id)===b.dataset.scheduleEdit)));document.querySelectorAll("[data-analysis-more]").forEach(b=>b.onclick=()=>{const k=b.dataset.analysisMore,box=b.closest(".schedule-analysis"),on=!moreOpen.has(k);if(on)moreOpen.add(k);else moreOpen.delete(k);box.classList.toggle("open",on);b.textContent=on?"Скрыть":"Подробнее";b.setAttribute("aria-expanded",String(on))});
   document.querySelectorAll("[data-schedule-delete]").forEach(b=>b.onclick=async()=>{const r=rows.find(x=>String(x.id)===b.dataset.scheduleDelete);if(!r)return;if(!await irConfirm(`Удалить срок для «${r.data?.work_type||r.title||""}»?`))return;await scheduleApi.remove(r.id);rows=await scheduleApi.list().catch(()=>[]);draw()});
   form.onsubmit=async e=>{e.preventDefault();error.hidden=true;const fd=new FormData(form),id=fd.get("id"),wid=String(fd.get("work_type_id")||""),start=String(fd.get("start_date")||""),end=String(fd.get("end_date")||"");if(end<start){error.textContent="Дата окончания не может быть раньше даты начала.";error.hidden=false;return}
    if(extOn()){const name=String(fd.get("ext_name")||"").trim();if(!name){error.textContent="Впишите наименование работы.";error.hidden=false;return}const factV=num(fd.get("ext_fact")),payload={record_type:"schedule_item",title:name,data:{external:true,executor:String(fd.get("ext_executor")||"").trim()||"Генподрядчик",work_type:name,accounting_type:"volume",project_code:String(fd.get("ext_code")||"").trim(),unit:String(fd.get("ext_unit")||"").trim(),start_date:start,end_date:end,fact_volume:Math.max(0,factV),link_id:String(fd.get("ext_link")||""),comment:String(fd.get("comment")||"").trim(),plan_volume:num(fd.get("plan_volume"))>0?num(fd.get("plan_volume")):""}};if(id)await scheduleApi.update(id,payload);else await scheduleApi.create(payload);rows=await scheduleApi.list().catch(()=>[]);dialog.close();draw();return}
    const wt=workTypes.find(w=>String(w.id)===wid);if(!wt){error.textContent="Выберите вид работы.";error.hidden=false;return}const duplicate=rows.find(r=>!r.data?.external&&String(r.data?.work_type_id||"")===wid&&String(r.id)!==String(id||""));if(duplicate){error.textContent="Для этого вида работ график уже задан. Откройте существующую строку и отредактируйте её.";error.hidden=false;return}const d=wt.data||{},service=d.accounting_type==="service"||norm(d.unit)==="услуга",payload={record_type:"schedule_item",title:d.work_type||wt.title||"",data:{work_type_id:Number(wt.id),work_type:d.work_type||wt.title||"",accounting_type:service?"service":"volume",project_code:service?"":d.project_code||"",unit:service?"услуга":d.unit||"",start_date:start,end_date:end,comment:String(fd.get("comment")||"").trim(),plan_volume:num(fd.get("plan_volume"))>0?num(fd.get("plan_volume")):""}};if(id)await scheduleApi.update(id,payload);else await scheduleApi.create(payload);rows=await scheduleApi.list().catch(()=>[]);dialog.close();draw()};
  }
  draw();
 };
 const baseSectionPage=typeof sectionPage==="function"?sectionPage:null;
 if(baseSectionPage){sectionPage=async(id,key)=>key==="schedule"?window.irSchedulePage(id):baseSectionPage(id,key)}
 const initial=route();if(initial)setTimeout(()=>window.irSchedulePage(initial),0);
})();
;

/* #32: src/object-overview-direct-v3.js */
"use strict";
(()=>{
const icon=body=>`<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;
const icons={check:icon('<path d="m5 12 4 4L19 6"/>'),calendar:icon('<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M8 3v4M16 3v4M3 10h18"/>'),pin:icon('<path d="M20 10c0 5-8 11-8 11S4 15 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/>'),plus:icon('<path d="M12 5v14M5 12h14"/>'),edit:icon('<path d="M4 20h4L19 9l-4-4L4 16v4Z"/><path d="m13.5 6.5 4 4"/>'),dots:icon('<circle cx="12" cy="5" r="1" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1" fill="currentColor" stroke="none"/><circle cx="12" cy="19" r="1" fill="currentColor" stroke="none"/>')};
const DAY=86400000;
const arr=v=>Array.isArray(v)?v:[];
const num=v=>{const n=Number(String(v??"").trim().replace(/\s/g,"").replace(",","."));return Number.isFinite(n)?n:0};
const fmt=v=>{const n=num(v);return Number.isInteger(n)?String(n):String(Number(n.toFixed(4))).replace(".",",")};
const norm=v=>String(v??"").trim().toLowerCase().replace(/\s+/g," ");
const isoDate=v=>String(v||"").slice(0,10);
const dateMs=v=>{const s=isoDate(v),t=s?Date.parse(`${s}T00:00:00Z`):NaN;return Number.isFinite(t)?t:null};
const formatDate=v=>{if(!v)return"";const p=isoDate(v).split("-");return p.length===3?`${p[2]}.${p[1]}.${p[0]}`:String(v)};
const formatMs=t=>formatDate(new Date(t).toISOString().slice(0,10));
const clamp=(v,min,max)=>Math.max(min,Math.min(max,v));
const todayMs=()=>{const n=new Date();return Date.UTC(n.getFullYear(),n.getMonth(),n.getDate())};
function scheduleDates(rows){const starts=[],ends=[];for(const row of arr(rows)){const d=row?.data||row||{};if(d.start_date)starts.push(isoDate(d.start_date));if(d.end_date)ends.push(isoDate(d.end_date))}starts.sort();ends.sort();return{start:starts[0]?formatDate(starts[0]):"",end:ends.length?formatDate(ends[ends.length-1]):""}}
function markTotal(x){const d=x?.data||x||{},raw=d.total_value??d.total_volume;if(raw!==undefined&&raw!==null&&String(raw).trim()!=="")return num(raw);return num(d.qty??d.count)*num(d.unit_volume??d.volume_one)}
function reportVolume(w){const raw=w?.volume??w?.total_volume,q=num(w?.qty??w?.count??w?.quantity),hasMark=Boolean(String(w?.mark_id||w?.mark||"").trim());if(raw!==undefined&&raw!==null&&String(raw).trim()!==""){const v=num(raw);return v||(!hasMark?q:0)}const uv=num(w?.unit_volume??w?.volume_one);return uv?q*uv:(!hasMark?q:0)}
function workTypeMeta(rows,marks){return new Map(arr(rows).map(r=>{const d=r.data||{},service=d.accounting_type==="service"||norm(d.unit)==="услуга",explicitMarked=d.has_marks===true||["installation","fabrication"].includes(d.work_category),has_marks=!service&&(explicitMarked||(!d.work_category&&d.has_marks!==false&&(norm(d.work_type||r.title).includes("монтаж")||norm(d.work_type||r.title).includes("изготов")||arr(marks).some(m=>String(m.data?.work_type_id||"")===String(r.id)))));return[String(r.id),{id:String(r.id),name:d.work_type||r.title||"Без названия",code:[d.project_code,d.project_code_2].map(v=>String(v||"").trim()).filter(Boolean).join(" / "),unit:d.unit||"",accounting_type:service?"service":"volume",has_marks,planned_volume:num(d.planned_volume??d.plan_volume)}]}))}
function planByWork(marks,wt){const map=new Map();for(const [id,w] of wt)if(w.accounting_type!=="service"&&!w.has_marks&&w.planned_volume>0)map.set(id,w.planned_volume);for(const r of arr(marks)){const d=r.data||{},id=String(d.work_type_id||"");if(!id||wt.get(id)?.accounting_type==="service")continue;map.set(id,(map.get(id)||0)+markTotal(r))}return map}
function factByWork(reports,wt){const map=new Map(),days=new Map(),first=new Map();for(const r of arr(reports)){const d=r.data||r||{},day=isoDate(d.date||d.report_date);for(const w of arr(d.items||d.works)){const id=String(w.work_type_id||"");if(!id||wt.get(id)?.accounting_type==="service"||w.accounting_type==="service"||w.is_service===true||norm(w.unit)==="услуга")continue;const v=reportVolume(w);if(v<=0)continue;map.set(id,(map.get(id)||0)+v);if(day){if(!days.has(id))days.set(id,new Set());days.get(id).add(day);const t=dateMs(day);if(t!==null&&(first.get(id)==null||t<first.get(id)))first.set(id,t)}}}return{map,days,first}}
function controlRows(schedule,workTypes,marks,reports){
 const wt=workTypeMeta(workTypes,marks),plans=planByWork(marks,wt),facts=factByWork(reports,wt),today=todayMs();
 return arr(schedule).filter(row=>row?.data?.external!==true).map(row=>{const d=row.data||{},id=String(d.work_type_id||""),meta=wt.get(id)||{id,name:d.work_type||row.title||"Без названия",code:[d.project_code,d.project_code_2].map(v=>String(v||"").trim()).filter(Boolean).join(" / "),unit:d.unit||"",accounting_type:d.accounting_type||"volume"},start=dateMs(d.start_date),end=dateMs(d.end_date);if(start===null||end===null||end<start)return null;
  if(meta.accounting_type==="service"){let completed=false,doneDate="";for(const rec of arr(reports)){const rd=rec.data||rec,day=isoDate(rd.date||rd.report_date);for(const w of arr(rd.items||rd.works)){const same=String(w.work_type_id||"")===id||(!w.work_type_id&&norm(w.work_type||w.type)===norm(meta.name));if(!same)continue;const done=w.completed===true||w.service_completed===true||["done","выполнено"].includes(norm(w.status));if(done){completed=true;if(!doneDate||day>doneDate)doneDate=day}}}let tone="neutral",statusText="Не выполнено";if(completed){tone="good";statusText="Выполнено"}else if(today>end){tone="bad";statusText="Просрочено"}else if(today<start){statusText="Ещё не начато"}return{id,meta,start,end,service:true,completed,doneDate,tone,statusText}}
  const own=Number(String(d.plan_volume??"").replace(/\s/g,"").replace(",",".")),plan=own>0?own:(plans.get(id)||0),fact=facts.map.get(id)||0,remain=Math.max(0,plan-fact),factPct=plan>0?clamp(fact/plan*100,0,100):0,totalDays=Math.max(1,Math.floor((end-start)/DAY)+1),elapsed=today<start?0:today>end?totalDays:Math.floor((today-start)/DAY)+1,planPct=clamp(elapsed/totalDays*100,0,100),deviation=factPct-planPct,daysLeft=today>end?0:Math.max(0,Math.ceil((end-today)/DAY)),workedDays=facts.days.get(id)?.size||0,avg=workedDays?fact/workedDays:0,need=daysLeft>0?remain/daysLeft:remain>0?Infinity:0,first=facts.first.get(id),elapsedCalendar=first!=null?Math.max(1,Math.floor((Math.max(first,today)-first)/DAY)+1):0,calendarRate=elapsedCalendar?fact/elapsedCalendar:0;
  let forecast="Нет темпа",forecastMs=null;if(remain<=1e-9){forecast="Завершено";forecastMs=today}else if(calendarRate>0){forecastMs=today+Math.ceil(remain/calendarRate)*DAY;forecast=formatMs(forecastMs)}
  let tone="neutral",statusText="Не начато";if(factPct>=99.999){tone="good";statusText="Выполнено"}else if(today>end&&remain>0){tone="bad";statusText="Срок истёк"}else if(today<start){tone="neutral";statusText="Ещё не начато"}else if(deviation>=-3){tone="good";statusText="По графику"}else if(deviation>=-10){tone="warn";statusText="Есть риск"}else{tone="bad";statusText="Отставание"}
  return{id,meta,start,end,plan,fact,remain,factPct,planPct,deviation,daysLeft,workedDays,avg,need,forecast,forecastMs,tone,statusText};
 }).filter(Boolean).sort((a,b)=>a.start-b.start||a.end-b.end||a.meta.name.localeCompare(b.meta.name,"ru"));
}
function metric(label,value,sub=""){return `<div class="schedule-control-metric"><span>${esc(label)}</span><b>${esc(value)}</b>${sub?`<small>${esc(sub)}</small>`:""}</div>`}
function scheduleControl(schedule,workTypes,marks,reports){
 const rows=controlRows(schedule,workTypes,marks,reports),today=todayMs();
 const head=`<div class="object-overview-block-head"><div><h2>График работ</h2><p>План, факт, темп выполнения и прогноз по срокам</p></div><button type="button" data-overview-schedule>Открыть график</button></div>`;
 if(!rows.length)return `<div class="object-overview-dashboard"><section class="object-overview-schedule">${head}<div class="object-overview-empty">Раздел График работ пуст</div></section></div>`;
 const good=rows.filter(x=>x.tone==="good").length,warn=rows.filter(x=>x.tone==="warn").length,bad=rows.filter(x=>x.tone==="bad").length,overallEnd=Math.max(...rows.map(x=>x.end)),overallLeft=Math.max(0,Math.ceil((overallEnd-today)/DAY));
 const summary=`<div class="schedule-control-summary">${metric("Видов работ",String(rows.length))}${metric("По графику",String(good))}${metric("Риск / отставание",String(warn+bad),bad?`${bad} с отставанием`:warn?`${warn} в зоне риска`:"Отклонений нет")}${metric("До общего срока",overallLeft?`${overallLeft} дн.`:"Срок наступил",formatMs(overallEnd))}</div>`;
 const html=rows.map(x=>{const period=`${formatMs(x.start)} — ${formatMs(x.end)}`;if(x.service)return `<article class="schedule-control-row tone-${x.tone} schedule-control-service"><div class="schedule-control-row-head"><div class="schedule-control-title"><div><b>${esc(x.meta.name)}</b><span>Услуга · выполнено / не выполнено</span></div><em>${esc(period)}</em></div><span class="schedule-control-status">${esc(x.statusText)}</span></div><div class="schedule-control-metrics service">${metric("Ед. изм.","услуга")}${metric("Срок",formatMs(x.end))}${metric("Выполнено",x.completed?(x.doneDate?formatDate(x.doneDate):"Да"):"Нет")}</div></article>`;const unit=x.meta.unit||"ед.",needText=Number.isFinite(x.need)?`${fmt(x.need)} ${unit}/день`:x.remain>0?"Срок истёк":"0",devText=`${x.deviation>=0?"+":""}${String(Number(x.deviation.toFixed(1))).replace(".",",")}%`;return `<article class="schedule-control-row tone-${x.tone}"><div class="schedule-control-row-head"><div class="schedule-control-title"><div><b>${esc(x.meta.name)}</b><span>${esc(x.meta.code||"Шифр не указан")} · ${esc(unit)}</span></div><em>${esc(period)}</em></div><span class="schedule-control-status">${esc(x.statusText)}</span></div><div class="schedule-control-metrics">${metric("План",`${fmt(x.plan)} ${unit}`)}${metric("Выполнено",`${fmt(x.fact)} ${unit}`,`${String(Number(x.factPct.toFixed(1))).replace(".",",")}%`)}${metric("Осталось",`${fmt(x.remain)} ${unit}`)}${metric("Среднее / день",x.avg?`${fmt(x.avg)} ${unit}`:"—",x.workedDays?`${x.workedDays} дн. с работами`:"Нет факта")}${metric("Нужно / день",needText)}${metric("Дней осталось",x.daysLeft?String(x.daysLeft):x.remain>0?"0":"—")}${metric("План на сегодня",`${String(Number(x.planPct.toFixed(1))).replace(".",",")}%`)}${metric("Отклонение",devText)}${metric("Прогноз",x.forecast,x.forecastMs&&x.forecastMs>x.end?"Позже плана":x.forecastMs&&x.forecastMs<=x.end?"В пределах срока":"")}</div><div class="schedule-control-progress"><div class="schedule-control-progress-labels"><span>Факт <b>${String(Number(x.factPct.toFixed(1))).replace(".",",")}%</b></span><span>План <b>${String(Number(x.planPct.toFixed(1))).replace(".",",")}%</b></span></div><div class="schedule-control-track"><i class="schedule-control-fact" style="width:${x.factPct.toFixed(2)}%"></i><i class="schedule-control-plan" style="left:${x.planPct.toFixed(2)}%"></i></div></div></article>`}).join("");
 return `<div class="object-overview-dashboard"><section class="object-overview-schedule">${head}${summary}<div class="schedule-control-list">${html}</div></section></div>`;
}
async function directObjectPageV3(id){
 const o=await data().objects.get(id);if(!o)return go("/objects");
 document.body.classList.remove("ir-archive-object");try{if(window.irArchive&&await window.irArchive.isArchive(id))return window.irArchive.page(id)}catch(e){console.error("archive object",e)}
 document.body.classList.add("ir-object-overview");
 const root=data().forObject(id),[photos,schedule,workTypes,marks,reports]=await Promise.all([objectPhotoMap(id),root.section("schedule").list().catch(()=>[]),root.section("work-types").list().catch(()=>[]),root.section("marks").list().catch(()=>[]),root.section("reports").list().catch(()=>[])]);
 let bannerUrl="";const bannerFile=photos.banner?.data?.file_path||"";if(bannerFile)try{bannerUrl=await irProject.images.read(bannerFile)}catch{}
 const dates=scheduleDates(schedule),period=dates.start&&dates.end?`${dates.start} — ${dates.end}`:dates.start?`с ${dates.start}`:dates.end?`до ${dates.end}`:"Срок не задан";
 const status=o.status||"В работе",active=status!=="Завершен";
 app.innerHTML=`<section class="object-overview-hero" data-object-id="${id}">${bannerUrl?`<div class="object-overview-hero-bg" style="background-image:linear-gradient(180deg,rgba(10,17,27,.03),rgba(10,17,27,.20)),url(&quot;${bannerUrl}&quot;)"></div>`:""}<div class="object-hero-shade"></div><div class="object-hero-content"><div class="object-hero-top"><div class="object-hero-copy"><div class="object-hero-breadcrumbs"><button type="button" data-hero-objects>Объекты</button><span>›</span><span>${esc(o.name)}</span></div><h1>${esc(o.name)}</h1><div class="object-hero-contract"><span><b>Заказчик:</b> ${esc(o.customer||"—")}</span>${String(o.general_contractor||"").trim()?`<span><b>Генподрядчик:</b> ${esc(o.general_contractor)}</span>`:""}</div></div><div class="object-hero-actions"><button type="button" class="object-hero-action primary" data-hero-report>${icons.plus}<span>Добавить отчёт</span></button><button type="button" class="object-hero-action" data-hero-edit>${icons.edit}<span>Редактировать</span></button><button type="button" class="object-hero-action icon-only" data-hero-more aria-label="Дополнительные действия">${icons.dots}</button><div class="object-hero-menu" data-hero-menu hidden><button type="button" data-hero-export-html>Выгрузить весь объект в HTML</button><button type="button" data-hero-menu-edit>Редактировать объект</button><button type="button" data-hero-menu-objects>Все объекты</button></div></div></div><div class="object-hero-info"><div class="object-hero-status ${status==="Подготовка"?"prep":active?"active":"done"}">${icons.check}<span>${esc(status)}</span></div><div class="object-hero-info-item">${icons.calendar}<div><b>${esc(period)}</b><span>Срок строительства</span></div></div><div class="object-hero-info-item location">${icons.pin}<div><b>${esc(o.address||"Адрес не указан")}</b><span>Расположение объекта</span></div></div></div></div></section>${scheduleControl(schedule,workTypes,marks,reports)}${formHtml()}${versionHtml()}`;
 refreshVersion();setupObjectForm();
 const hero=app.querySelector(".object-overview-hero"),goObjects=()=>go("/objects"),edit=()=>openObjectForm(id);
 hero.querySelector("[data-hero-objects]").onclick=goObjects;hero.querySelector("[data-hero-report]").onclick=()=>go(`/objects/object/${id}/reports/new`);hero.querySelector("[data-hero-edit]").onclick=edit;hero.querySelector("[data-hero-menu-edit]").onclick=edit;hero.querySelector("[data-hero-menu-objects]").onclick=goObjects;
 hero.querySelector("[data-hero-export-html]").onclick=()=>{menu.hidden=true;const save=window.irObjectHtmlExport?.save;if(typeof save==="function")void save(id);else alert("Экспорт HTML пока недоступен. Перезапустите IR Project.")};
 app.querySelector("[data-overview-schedule]")?.addEventListener("click",()=>go(`/objects/object/${id}/schedule`));
 const more=hero.querySelector("[data-hero-more]"),menu=hero.querySelector("[data-hero-menu]");more.onclick=e=>{e.stopPropagation();menu.hidden=!menu.hidden};setTimeout(()=>document.addEventListener("click",e=>{if(!hero.contains(e.target))menu.hidden=true},{once:true}),0);
}
try{objectPage=directObjectPageV3}catch{}window.objectPage=directObjectPageV3;
const m=location.hash.match(/^#\/objects\/object\/(\d+)\/?$/);if(m)setTimeout(()=>directObjectPageV3(m[1]),0);
})();

;

/* #33: src/object-overview-trend-v3.js */
"use strict";
(()=>{
 const arr=v=>Array.isArray(v)?v:[];
 const num=v=>{const n=Number(String(v??"").trim().replace(/\s/g,"").replace(",","."));return Number.isFinite(n)?n:0};
 const esc=v=>String(v??"").replace(/[&<>\"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
 const norm=v=>String(v??"").trim().toLowerCase().replace(/\s+/g," ");
 const iso=v=>String(v||"").slice(0,10);
 const fmtDate=v=>{const p=iso(v).split("-");return p.length===3?`${p[2]}.${p[1]}`:String(v||"")};
 const fmt=v=>{const n=num(v);return Number.isInteger(n)?String(n):String(Number(n.toFixed(3))).replace(".",",")};
 const reportVolume=w=>{const raw=w?.volume??w?.total_volume,q=num(w?.qty??w?.count??w?.quantity),hasMark=Boolean(String(w?.mark_id||w?.mark||"").trim());if(raw!==undefined&&raw!==null&&String(raw).trim()!==""){const v=num(raw);return v||(!hasMark?q:0)}const uv=num(w?.unit_volume??w?.volume_one);return uv?q*uv:(!hasMark?q:0)};
 const selected=new Map();
 function objectId(){return location.hash.match(/^#\/objects\/object\/(\d+)\/?$/)?.[1]||""}
 async function buildData(oid){
  const root=irProject.data.forObject(oid),[reports,workTypes]=await Promise.all([root.section("reports").list().catch(()=>[]),root.section("work-types").list().catch(()=>[])]);
  const serviceIds=new Set(arr(workTypes).filter(r=>(r.data?.accounting_type||"")==="service"||norm(r.data?.unit)==="услуга").map(r=>String(r.id))),catalog=arr(workTypes).filter(r=>(r.data?.accounting_type||"")!=="service"&&norm(r.data?.unit)!=="услуга").map(r=>{const d=r.data||{};return{id:String(r.id),name:d.work_type||r.title||"Без названия",code:d.project_code||"",code2:String(d.project_code_2||"").trim(),unit:d.unit||""}}),byId=new Map(catalog.map(x=>[x.id,x]));
  const exact=(name,code)=>catalog.find(x=>norm(x.name)===norm(name)&&norm(x.code)===norm(code));
  const resolve=w=>{
   const rawId=String(w.work_type_id||""),name=w.work_type||w.type||"",code=w.project_code||w.code||"",unit=w.unit||"";
   const byRaw=rawId?byId.get(rawId):null;
   if(byRaw){const nameOk=!name||norm(byRaw.name)===norm(name),codeOk=!code||!byRaw.code||norm(byRaw.code)===norm(code);if(nameOk&&codeOk)return byRaw}
   let hit=exact(name,code);
   if(!hit&&code){const matches=catalog.filter(x=>norm(x.code)===norm(code));if(matches.length===1)hit=matches[0]}
   if(!hit&&name){const matches=catalog.filter(x=>norm(x.name)===norm(name));if(matches.length===1)hit=matches[0]}
   if(hit)return hit;
   const id=`legacy:${norm(name)}|${norm(code)}|${norm(unit)}`;return{id,name:name||"Без названия",code,unit};
  };
  const volumes=new Map(),used=new Map();
  for(const r of arr(reports)){
   const d=r.data||r,date=iso(d.date||d.report_date);if(!date)continue;
   for(const w of arr(d.items||d.works)){
    if(w.accounting_type==="service"||w.is_service===true||norm(w.unit)==="услуга"||serviceIds.has(String(w.work_type_id||"")))continue;const type=resolve(w),id=type.id;used.set(id,type);
    if(!volumes.has(id))volumes.set(id,new Map());
    const byDate=volumes.get(id);byDate.set(date,(byDate.get(date)||0)+reportVolume(w));
   }
  }
  const types=[...used.values()].sort((a,b)=>a.name.localeCompare(b.name,"ru")||a.code.localeCompare(b.code,"ru"));
  return{volumes,types};
 }
 function chartHtml(oid,data){
  if(!data.types.length)return `<div class="schedule-trend schedule-trend-empty"><div><b>Динамика по ежедневным отчётам</b><span>Нет выполненных объёмов в ежедневных отчётах</span></div></div>`;
  let active=selected.get(String(oid));if(!data.types.some(x=>x.id===active))active=data.types[0].id;selected.set(String(oid),active);
  const m=data.types.find(x=>x.id===active),byDate=data.volumes.get(active)||new Map(),dates=[...byDate.keys()].sort(),points=dates.map(date=>({date,value:byDate.get(date)||0}));
  if(!points.length)return `<div class="schedule-trend schedule-trend-empty"><div><b>Динамика по ежедневным отчётам</b><span>По выбранному виду работ нет объёмов</span></div></div>`;
  const nonZero=points.filter(x=>x.value>0),last=points.at(-1),prev=points.length>1?points.at(-2):null,total=points.reduce((s,x)=>s+x.value,0),avg=nonZero.length?total/nonZero.length:0,max=Math.max(0,...points.map(x=>x.value)),diff=prev?last.value-prev.value:0,trend=prev?(diff>0?`▲ +${fmt(diff)}`:diff<0?`▼ ${fmt(diff)}`:`● 0`):"—",trendClass=diff>0?"up":diff<0?"down":"flat",unit=m.unit||"ед.";
  const W=Math.max(900,points.length*48),H=210,L=48,R=20,T=20,B=34,innerH=H-T-B,innerW=W-L-R,maxY=Math.max(1,max,avg),step=innerW/Math.max(1,points.length),barW=Math.max(18,Math.min(72,step*.64)),avgY=T+innerH-(avg/maxY)*innerH;
  const bars=points.map((p,i)=>{const h=(p.value/maxY)*innerH,x=L+i*step+(step-barW)/2,yy=H-B-h;return `<g class="daily-bar"><rect x="${x.toFixed(1)}" y="${yy.toFixed(1)}" width="${barW.toFixed(1)}" height="${Math.max(1,h).toFixed(1)}" rx="4"></rect><text x="${(x+barW/2).toFixed(1)}" y="${Math.max(12,yy-5).toFixed(1)}" text-anchor="middle">${p.value>0?esc(fmt(p.value)):""}</text><text class="daily-date" x="${(x+barW/2).toFixed(1)}" y="${H-11}" text-anchor="middle">${esc(fmtDate(p.date))}</text></g>`}).join("");
  const options=data.types.map(x=>`<option value="${esc(x.id)}" ${x.id===active?"selected":""}>${esc(x.name)}${x.code?` · ${esc(x.code)}`:""}${x.code2?` / ${esc(x.code2)}`:""}</option>`).join("");
  const avgLabel=`Среднее ${fmt(avg)} ${unit}`,avgBoxW=Math.max(112,72+String(avgLabel).length*4.6),avgBoxX=Math.max(L+4,W-R-avgBoxW-6),avgBoxY=Math.max(T+3,Math.min(H-B-22,avgY-12));
  const averageOverlay=avg>0?`<g class="daily-average-overlay"><line class="daily-average" x1="${L}" y1="${avgY.toFixed(1)}" x2="${W-R}" y2="${avgY.toFixed(1)}"></line><rect class="daily-average-bg" x="${avgBoxX.toFixed(1)}" y="${avgBoxY.toFixed(1)}" width="${avgBoxW.toFixed(1)}" height="19" rx="5"></rect><text class="daily-average-label" x="${(avgBoxX+avgBoxW-7).toFixed(1)}" y="${(avgBoxY+13).toFixed(1)}" text-anchor="end">${esc(avgLabel)}</text></g>`:"";
  return `<div class="schedule-trend"><div class="schedule-trend-head"><div><b>Динамика по ежедневным отчётам</b><span>Фактический объём выбранного вида работ по дням</span></div><select class="schedule-trend-select" data-trend-work>${options}</select></div><div class="schedule-trend-stats"><div><span>Последний день</span><b>${esc(fmt(last.value))} ${esc(unit)}</b><small>${esc(fmtDate(last.date))}</small></div><div><span>Выполнено за период</span><b>${esc(fmt(total))} ${esc(unit)}</b><small>${nonZero.length} дн. с объёмом</small></div><div><span>Максимум за день</span><b>${esc(fmt(max))} ${esc(unit)}</b></div><div class="trend-delta ${trendClass}"><span>К предыдущему отчёту</span><b>${esc(trend)} ${esc(unit)}</b></div></div><div class="schedule-trend-chart daily-volume-chart"><div class="daily-volume-scroll"><svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" aria-label="Фактические объёмы выбранного вида работ"><line class="daily-grid" x1="${L}" y1="${T}" x2="${W-R}" y2="${T}"></line><line class="daily-grid" x1="${L}" y1="${T+innerH/2}" x2="${W-R}" y2="${T+innerH/2}"></line><line class="daily-grid" x1="${L}" y1="${H-B}" x2="${W-R}" y2="${H-B}"></line><text class="daily-axis" x="4" y="${T+4}">${esc(fmt(maxY))}</text><text class="daily-axis" x="4" y="${H-B+4}">0</text>${bars}${averageOverlay}</svg></div></div></div>`;
 }
 async function renderInto(oid,host){
  const data=await buildData(oid);if(objectId()!==String(oid))return;
  const current=host.querySelector(".schedule-trend"),summary=host.querySelector(".schedule-control-summary"),wrap=document.createElement("div");wrap.innerHTML=chartHtml(oid,data);const node=wrap.firstElementChild;
  if(current)current.replaceWith(node);else if(summary)summary.replaceWith(node);else host.querySelector(".schedule-control-list")?.before(node);
  node.querySelector("[data-trend-work]")?.addEventListener("change",e=>{selected.set(String(oid),e.target.value);renderInto(oid,host)});
 }
 async function apply(){const oid=objectId();if(!oid)return;const host=document.querySelector(".object-overview-schedule");if(!host)return;await renderInto(oid,host)}
 window.addEventListener("hashchange",()=>setTimeout(apply,80));
 setTimeout(apply,120);
})();

;

/* #34: src/object-overview-reports-v4.js */
"use strict";
(()=>{
 const workLabel=(v,context="base")=>window.irWorkNames?.format?.(v,context)||String(v??"");
 const arr=v=>Array.isArray(v)?v:[];
 // второй шифр вида работ рядом с первым (инженер 02.12.2026 «вторые шифры пиши если есть везде»)
 let CODE2=new Map();const codes=(c,c2)=>[c,c2].map(x=>String(x||"").trim()).filter(Boolean).join(" / ");
 const codeOf=w=>codes(w.project_code||w.code,w.project_code_2||CODE2.get(String(w.work_type_id||""))||"");
 const num=v=>{const n=Number(String(v??0).replace(",","."));return Number.isFinite(n)?n:0};
 const fmt=v=>{const n=num(v);return Number.isInteger(n)?String(n):String(Number(n.toFixed(4))).replace(".",",")};
 const esc=v=>String(v??"").replace(/[&<>\"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
 const norm=v=>String(v??"").trim().toLowerCase().replace(/\s+/g," ");
 const dmy=v=>{const p=String(v||"").slice(0,10).split("-");return p.length===3?`${p[2]}.${p[1]}.${p[0]}`:"—"};
 const objectId=()=>location.hash.match(/^#\/objects\/object\/(\d+)\/?$/)?.[1]||"";
 const reportData=r=>({id:String(r.id),record_type:r.record_type||"item",title:r.title||"",...(r.data||{})});
 const workersOf=r=>arr(r.workers).length?arr(r.workers):arr(r.people);
 const responsibleOf=r=>arr(r.responsible).length?arr(r.responsible):arr(r.responsibles);
 const peopleTotal=r=>workersOf(r).reduce((s,x)=>s+num(x.count??x.qty),0)+responsibleOf(r).reduce((s,x)=>{const n=num(x.count??x.qty);return s+(n>0?n:(String(x.name||x.role||"").trim()?1:0))},0);
 const equipmentTotal=r=>arr(r.equipment).reduce((s,x)=>s+num(x.count??x.qty),0);
 const weatherText=r=>typeof r.weather==="string"?r.weather:(r.weather?.text||r.weather?.condition||r.weather_text||"Не указана");
 const temperatureText=r=>{const raw=r.temperature??r.temp??r.weather?.temperature??r.weather?.temp;if(raw===""||raw==null)return"";const n=num(raw);return`${n>0?"+":""}${fmt(n)}°C`};
 const windText=r=>{const raw=r.wind??r.wind_speed??r.windSpeed??r.weather?.wind??r.weather?.wind_speed??r.weather?.windSpeed??r.wind_text??"";const s=String(raw??"").trim();if(!s)return"Не указан";return /(?:м\s*\/\s*с|m\s*\/\s*s)$/i.test(s)?s:`${s} м/с`};
 const hasMark=w=>Boolean(String(w?.mark_id||w?.mark||"").trim());
 const workQty=w=>num(w?.qty??w?.count??w?.quantity);
 const workValue=w=>{const direct=num(w?.volume??w?.total_volume);if(direct)return direct;const uv=num(w?.unit_volume??w?.volume1);if(uv)return workQty(w)*uv;return hasMark(w)?0:workQty(w)};
 const serviceDone=w=>w?.completed===true||w?.service_completed===true||["done","выполнено"].includes(norm(w?.status));
 const weatherKind=w=>({"Ясно":"sun","Облачно":"cloud","Дождь":"rain","Снег":"snow","Гроза":"storm","Туман":"fog"})[w]||"cloud";
 const svg=body=>`<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;
 const icons={calendar:svg('<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M8 3v4M16 3v4M4 10h16M8 14l2 2 5-5"/>'),user:svg('<circle cx="12" cy="7" r="3"/><path d="M6 21v-2a6 6 0 0 1 12 0v2"/>'),crane:svg('<path d="M2 17v-3h12v3M14 17v-6h4l3 3.5V17M2 17h19M12 14 5 4.5M5 4.5V10M4 10.5h2"/><circle cx="6" cy="18.5" r="1.6"/><circle cx="17.5" cy="18.5" r="1.6"/>'),box:svg('<path d="M4 7l8-4 8 4-8 4-8-4Z"/><path d="M4 7v10l8 4 8-4V7M12 11v10"/>'),sun:svg('<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>'),cloud:svg('<path d="M6 18h11a4 4 0 0 0 .4-8A6 6 0 0 0 6.2 9.1 4.5 4.5 0 0 0 6 18z"/>'),rain:svg('<path d="M6 15h11a4 4 0 0 0 .4-8A6 6 0 0 0 6.2 6.1 4.5 4.5 0 0 0 6 15zM8 18l-1 3M13 18l-1 3M18 18l-1 3"/>'),snow:svg('<path d="M6 14h11a4 4 0 0 0 .4-8A6 6 0 0 0 6.2 5.1 4.5 4.5 0 0 0 6 14zM8 18h.01M13 19h.01M18 18h.01"/>'),storm:svg('<path d="M6 14h11a4 4 0 0 0 .4-8A6 6 0 0 0 6.2 5.1 4.5 4.5 0 0 0 6 14zM13 15l-3 5h3l-1 3 4-6h-3z"/>'),fog:svg('<path d="M4 8h16M2 12h20M5 16h14"/>'),chevron:svg('<path d="m7 9 5 5 5-5"/>')};
 function totals(r){const map=new Map();for(const w of arr(r.items||r.works)){if(w.accounting_type==="service"||w.is_service===true||norm(w.unit)==="услуга")continue;const unit=String(w.unit||"ед.");map.set(unit,(map.get(unit)||0)+workValue(w))}return [...map.entries()].map(([unit,value])=>({unit,value}))}
 function workGroups(r){const map=new Map();for(const w of arr(r.items||r.works)){const service=w.accounting_type==="service"||w.is_service===true||norm(w.unit)==="услуга",plain=!service&&!hasMark(w),name=w.work_type||w.type||"Работа",code=service?"Услуга":plain?"":codeOf(w)||"Без шифра",unit=service?"":w.unit||"ед.",key=[name,code,service?"service":unit].join("|");if(!map.has(key))map.set(key,{name,code,unit,value:0,service,plain,completed:false});const g=map.get(key);if(service)g.completed=g.completed||serviceDone(w);else g.value+=workValue(w)}return [...map.values()]}
 function volumeHtml(r){const groups=workGroups(r).filter(x=>x.service||x.value>0),measured=groups.some(x=>!x.service&&x.value>0),activity=window.irReportActivityPreview?.(r);
 if(!measured&&activity?.kind!=="empty")return '<div class="oor2-volume-groups">'+activity.lines.slice(0,3).map(t=>'<div class="oor2-volume-line"><span><b>'+esc(t)+'</b></span></div>').join("")+(activity.lines.length>3?'<small>+ ещё '+(activity.lines.length-3)+'</small>':"")+'</div>';
 if(!groups.length)return'<span class="oor2-volume-empty">Работы не проводились</span>';return `<div class="oor2-volume-groups">${groups.slice(0,3).map(x=>`<div class="oor2-volume-line"><span><b>${esc(workLabel(x.name,"mount"))}</b>${x.code?`<em>${esc(x.code)}</em>`:""}</span><strong>${x.service?(x.completed?"✓ Выполнено":"Не выполнено"):`${fmt(x.value)} ${esc(x.unit)}`}</strong></div>`).join("")}${groups.length>3?`<small>+ ещё ${groups.length-3}</small>`:""}</div>`}
 function toggleHtml(){return `<span class="oor2-chevron">${icons.chevron}</span>`}
 function brief(r,no,open){const weather=weatherText(r),temp=temperatureText(r),wind=windText(r),kind=weatherKind(weather),label=open?"Свернуть":"Развернуть";return `<div class="oor2-brief oor2-brief-wrap ${open?"is-open":""}" data-toggle-report="${esc(r.id)}"><div class="oor2-brief-metrics"><div class="oor2-cell oor2-date"><span class="oor2-icon">${icons.calendar}</span><div><small>Дата</small><b>${dmy(r.date||r.report_date)}</b><em>Отчёт №${no}</em></div></div><div class="oor2-cell oor2-weather weather-${kind}"><span class="oor2-icon">${icons[kind]}</span><div><small>Погода</small><b>${esc(weather)}${temp?` · ${esc(temp)}`:""}</b><em>Ветер: ${esc(wind)}</em></div></div><div class="oor2-cell"><span class="oor2-icon people">${icons.user}</span><div><small>Люди</small><b>${fmt(peopleTotal(r))} чел.</b></div></div><div class="oor2-cell"><span class="oor2-icon equipment">${icons.crane}</span><div><small>Техника</small><b>${fmt(equipmentTotal(r))} ед.</b></div></div><div class="oor2-cell oor2-volume"><span class="oor2-icon volume">${icons.box}</span><div><small>${!workGroups(r).some(g=>!g.service&&g.value>0)?esc(window.irReportActivityPreview?.(r)?.label||"Объём"):"Объём"}</small>${volumeHtml(r)}</div></div></div><button class="oor2-toggle" type="button" data-toggle-button="${esc(r.id)}" aria-expanded="${open?"true":"false"}" aria-label="${label}" title="${label}">${toggleHtml()}</button></div>`}
 function works(r){const rows=arr(r.items||r.works),activity=window.irReportActivityPreview?.(r),isService=w=>w.accounting_type==="service"||w.is_service===true||norm(w.unit)==="услуга",marked=rows.filter(w=>!isService(w)&&hasMark(w)),hasMeasured=rows.some(w=>!isService(w)&&workValue(w)>0),plain=rows.filter(w=>!isService(w)&&!hasMark(w)),services=rows.filter(isService),t=totals(r),hasServices=services.length>0,totalsHtml=t.length?t.map(x=>`<div class="oor2-total"><small>Выполнено</small><b>${fmt(x.value)} ${esc(x.unit)}</b></div>`).join(""):(hasServices?'<div class="oor2-total"><small>Услуги</small><b>Без объёма</b></div>':(window.irReportActivityPreview?.(r)?.kind!=="empty"?"":'<div class="oor2-total"><small>Выполненные работы</small><b>Нет объёмов</b></div>')),markedBody=marked.map(w=>`<tr><td><b>${esc(workLabel(w.work_type||w.type||"Работа","mount"))}</b></td><td>${esc(codeOf(w)||"—")}</td><td>${esc(w.mark||"—")}${w.name?`<small>${esc(w.name)}</small>`:""}</td><td>${fmt(workQty(w))}</td><td><span>Объём</span><b>${fmt(workValue(w))} ${esc(w.unit||"")}</b></td></tr>`).join(""),plainBody=plain.map(w=>`<tr><td><b>${esc(workLabel(w.work_type||w.type||"Работа","mount"))}</b></td><td></td><td>${esc(w.unit||"—")}</td><td><b>${fmt(workQty(w))}</b></td></tr>`).join(""),serviceBody=services.map(w=>`<tr><td><b>${esc(w.work_type||w.type||"Услуга")}</b></td><td><b class="${serviceDone(w)?"oor2-service-done":"oor2-service-pending"}">${serviceDone(w)?"✓ Выполнено":"Не выполнено"}</b></td></tr>`).join(""),markedBlock=marked.length?`<div class="oor2-work-block"><div class="oor2-work-block-title">Работы по маркам</div><div class="oor2-table-wrap"><table><thead><tr><th>Вид работы</th><th>Шифр</th><th>Марка</th><th>Кол-во</th><th>Итог</th></tr></thead><tbody>${markedBody}</tbody></table></div></div>`:"",plainBlock=plain.length?`<div class="oor2-work-block oor2-plain-work-block"><div class="oor2-work-block-title">Работы</div><div class="oor2-table-wrap"><table class="oor2-plain-table"><thead><tr><th>Вид работы</th><th></th><th>Ед. измерения</th><th>Кол-во Итого</th></tr></thead><tbody>${plainBody}</tbody></table></div></div>`:"",serviceBlock=services.length?`<div class="oor2-work-block oor2-service-block"><div class="oor2-work-block-title">Услуги</div><div class="oor2-table-wrap"><table class="oor2-service-table"><thead><tr><th>Вид работы</th><th>Статус</th></tr></thead><tbody>${serviceBody}</tbody></table></div></div>`:"",body=(!hasMeasured&&activity?.kind!=="empty")?'<div class="oor2-activity"><div class="oor2-activity-kind">'+esc(activity.label)+'</div><div class="oor2-activity-list">'+activity.lines.map((line,i)=>'<div class="oor2-activity-line"><span>'+String(i+1).padStart(2,"0")+'</span><p>'+esc(line)+'</p></div>').join("")+'</div></div>':markedBlock+plainBlock+serviceBlock||'<div class="oor2-empty-cell">Работы не проводились</div>';return `<div class="oor2-details" data-details-report="${esc(r.id)}"><section class="oor2-works"><div class="oor2-works-title"><div><h3>${!hasMeasured&&activity?.kind!=="empty"?esc(activity.label):"Выполненные работы"}</h3><p>Детализация отчёта за ${dmy(r.date||r.report_date)}</p></div><button type="button" data-open-report="${esc(r.id)}">Открыть отчёт</button></div>${totalsHtml?`<div class="oor2-totals">${totalsHtml}</div>`:""}${body}</section></div>`}
 const photoPath=p=>typeof p==="string"?p:String(p?.file_path||p?.file||p?.path||"").trim();
 async function latestPhotos(reports,noMap){const candidates=[];for(const r of reports){const list=arr(r.photos).length?arr(r.photos):arr(r.reportPhotos);for(const p of list){const path=photoPath(p);if(path)candidates.push({path,reportId:String(r.id),date:r.date||r.report_date||"",no:noMap.get(String(r.id))||1})}}const out=[];for(let i=0;i<candidates.length&&out.length<12;i+=12){const batch=candidates.slice(i,i+12),urls=await Promise.all(batch.map(x=>irProject.images.read(x.path).catch(()=>"")));for(let j=0;j<batch.length&&out.length<12;j++)if(urls[j])out.push({...batch[j],src:urls[j]})}return out}
 function overviewMarksBlock(markRows,workRows,reports){
  const workMap=new Map(arr(workRows).map(r=>{const d=r.data||{};return[String(r.id),{name:d.work_type||r.title||"Без вида работ",code:codes(d.project_code,d.project_code_2),unit:d.unit||""}]}));
  const mounted=new Map();for(const r of arr(reports).map(reportData))for(const w of arr(r.items||r.works)){const id=String(w.mark_id||"");if(id)mounted.set(id,(mounted.get(id)||0)+workQty(w))}
  const markTotal=x=>{const raw=x.total_value??x.total_volume;if(raw!==undefined&&raw!==null&&String(raw).trim()!=="")return num(raw);return num(x.qty??x.count)*num(x.unit_volume??x.volume_one)};
  const rows=arr(markRows).map(r=>({id:String(r.id),title:r.title||"",...(r.data||{})})).filter(x=>x.accounting_type!=="service"&&norm(x.unit)!=="услуга").map(x=>{const total=num(x.qty??x.count),done=Math.min(total,mounted.has(x.id)?num(mounted.get(x.id)):num(x.mounted??x.done)),status=total>0&&done>=total-1e-9?"done":done>0?"partial":"left",work=workMap.get(String(x.work_type_id||""))||{name:x.work_type||"Без вида работ",code:x.project_code||"",unit:x.unit||""},pct=total?Math.min(100,done/total*100):0;return{...x,total,done,status,work,pct,totalVolume:markTotal(x)}}).filter(x=>x.total>0);
  const order={partial:0,left:1,done:2},shown=[...rows].sort((a,b)=>order[a.status]-order[b.status]||String(a.work.name).localeCompare(String(b.work.name),"ru")||String(a.mark||a.title).localeCompare(String(b.mark||b.title),"ru",{numeric:true})).slice(0,6);
  const totalQty=rows.reduce((s,x)=>s+x.total,0),doneQty=rows.reduce((s,x)=>s+x.done,0),ready=totalQty?Math.min(100,doneQty/totalQty*100):0,doneCount=rows.filter(x=>x.status==="done").length,partialCount=rows.filter(x=>x.status==="partial").length,leftCount=rows.length-doneCount;
  const body=shown.length?shown.map(x=>`<div class="oor-marks-row"><div><b>${esc(x.mark||x.title||"—")}</b><span>${esc(x.name||"")}</span></div><div><b>${esc(workLabel(x.work.name))}</b><span>${esc(x.work.code||"Без шифра")}</span></div><div><b>${fmt(x.done)} / ${fmt(x.total)}</b><span>${esc(x.unit||x.work.unit||"шт")}</span></div><div class="oor-marks-progress"><i><em style="width:${x.pct.toFixed(2)}%"></em></i><b>${Math.round(x.pct)}%</b></div><span class="oor-marks-status ${x.status}">${x.status==="done"?"Смонтировано":x.status==="partial"?"Частично":"Не начато"}</span></div>`).join(""):'<div class="oor2-empty">Ведомость марок пока пустая</div>';
  return`<section class="oor2-card oor-marks-card"><div class="oor2-head"><div><h2>Ведомость / марки</h2><p>Краткий контроль монтажа по маркам</p></div><button type="button" data-all-marks>Открыть ведомость</button></div><div class="oor-marks-stats"><div><span>Позиций</span><b>${rows.length}</b></div><div><span>Смонтировано</span><b>${doneCount}</b></div><div><span>В работе</span><b>${partialCount}</b></div><div><span>Осталось</span><b>${leftCount}</b></div><div class="oor-marks-ready"><span>Готовность</span><b>${Math.round(ready)}%</b><i><em style="width:${ready.toFixed(2)}%"></em></i></div></div><div class="oor-marks-head"><span>Марка</span><span>Вид работы</span><span>Монтаж</span><span>Прогресс</span><span>Статус</span></div><div class="oor-marks-list">${body}</div>${rows.length>shown.length?`<div class="oor-marks-footer"><span>Показано ${shown.length} из ${rows.length}</span><button type="button" data-all-marks>Показать все</button></div>`:""}</section>`;
 }
 function photosBlock(items){const head=`<div class="oor2-head"><div><h2>Последние фото</h2><p>Последние 12 фото из ежедневных отчётов</p></div><button type="button" data-photo-reports>Все отчёты</button></div>`;if(!items.length)return `<section class="oor2-card oor2-photo-card">${head}<div class="oor2-empty">В ежедневных отчётах пока нет фотографий</div></section>`;return `<section class="oor2-card oor2-photo-card">${head}<div class="oor2-photo-grid">${items.map((x,i)=>`<button type="button" class="oor2-photo-item" data-photo-report="${esc(x.reportId)}" title="Открыть отчёт №${esc(x.no)} за ${esc(dmy(x.date))}"><img src="${esc(x.src)}" alt="Фото из отчёта №${esc(x.no)}"><span><b>${esc(dmy(x.date))}</b><em>Отчёт №${esc(x.no)}</em></span></button>`).join("")}</div></section>`}
 function findReport(wrap,id){return [...wrap.querySelectorAll("[data-report]")].find(x=>String(x.dataset.report)===String(id))||null}
 async function renderOnce(){const oid=objectId();if(!oid)return true;const app=document.getElementById("app"),schedule=app?.querySelector(".object-overview-dashboard");if(!app||!schedule)return false;app.querySelector(".object-overview-reports")?.remove();const root=irProject.data.forObject(oid),[raw,rawMarks,rawWorkTypes]=await Promise.all([root.section("reports").list().catch(()=>[]),root.section("marks").list().catch(()=>[]),root.section("work-types").list().catch(()=>[])]);CODE2=new Map(arr(rawWorkTypes).map(r=>[String(r.id),String(r.data?.project_code_2||"").trim()]));if(objectId()!==String(oid))return true;const orderedAll=raw.map(reportData).sort((a,b)=>String(b.date||b.report_date||"").localeCompare(String(a.date||a.report_date||""))||Number(b.id)-Number(a.id)),noMap=new Map([...raw].sort((a,b)=>(Number(a.id)||0)-(Number(b.id)||0)).map((r,i)=>[String(r.id),i+1])),reports=orderedAll.slice(0,5),photos=await latestPhotos(orderedAll,noMap);if(objectId()!==String(oid))return true;const wrap=document.createElement("div");wrap.className="object-overview-reports";const head=`<div class="oor2-head"><div><h2>Последние ежедневные отчёты</h2><p>Последние 5 отчётов по объекту</p></div><button type="button" data-all-reports>Все отчёты</button></div>`,reportsHtml=reports.length?`<section class="oor2-card">${head}<div class="oor2-list">${reports.map((r,i)=>{const open=i===0,detail=works(r);return `<article class="oor2-report" data-report="${esc(r.id)}">${brief(r,noMap.get(String(r.id))||1,open)}${open?detail:detail.replace('<div class="oor2-details"','<div class="oor2-details" hidden')}</article>`}).join("")}</div></section>`:`<section class="oor2-card">${head}<div class="oor2-empty">Раздел Ежедневные отчёты пуст</div></section>`;wrap.innerHTML=`${overviewMarksBlock(rawMarks,rawWorkTypes,raw)}${reportsHtml}${photosBlock(photos)}`;schedule.insertAdjacentElement("afterend",wrap);wrap.querySelectorAll("[data-all-marks]").forEach(b=>b.addEventListener("click",()=>location.hash=`/objects/object/${oid}/marks`));wrap.querySelector("[data-all-reports]")?.addEventListener("click",()=>location.hash=`/objects/object/${oid}/reports`);wrap.querySelector("[data-photo-reports]")?.addEventListener("click",()=>location.hash=`/objects/object/${oid}/reports`);wrap.querySelectorAll("[data-photo-report]").forEach(b=>b.addEventListener("click",()=>location.hash=`/objects/object/${oid}/reports/${b.dataset.photoReport}`));const toggle=id=>{const report=findReport(wrap,id);if(!report)return;const details=report.querySelector(".oor2-details"),briefRow=report.querySelector(".oor2-brief"),button=report.querySelector(".oor2-toggle");if(!details||!briefRow||!button)return;const opening=details.hasAttribute("hidden");if(opening)details.removeAttribute("hidden");else details.setAttribute("hidden","");briefRow.classList.toggle("is-open",opening);button.setAttribute("aria-expanded",opening?"true":"false");const label=opening?"Свернуть":"Развернуть";button.setAttribute("aria-label",label);button.setAttribute("title",label);button.innerHTML=toggleHtml()};wrap.querySelectorAll("[data-toggle-report]").forEach(row=>row.addEventListener("click",e=>{if(e.target.closest("button"))return;toggle(row.dataset.toggleReport)}));wrap.querySelectorAll("[data-toggle-button]").forEach(b=>b.onclick=e=>{e.stopPropagation();toggle(b.dataset.toggleButton)});wrap.querySelectorAll("[data-open-report]").forEach(b=>b.onclick=e=>{e.stopPropagation();location.hash=`/objects/object/${oid}/reports/${b.dataset.openReport}`});return true}
 let runToken=0;function scheduleApply(){const token=++runToken;let attempt=0;const run=async()=>{if(token!==runToken)return;try{const done=await renderOnce();if(done||token!==runToken)return}catch(e){console.error("object overview reports",e)}if(++attempt<30)setTimeout(run,150)};setTimeout(run,0)}window.addEventListener("hashchange",scheduleApply);scheduleApply();
})();

;

/* #35: src/object-overview-deliveries.js */
"use strict";
(()=>{
 const workLabel=(v,context="base")=>window.irWorkNames?.format?.(v,context)||String(v??"");
 const arr=v=>Array.isArray(v)?v:[];
 const num=v=>{const n=Number(String(v??"").trim().replace(/\s/g,"").replace(",","."));return Number.isFinite(n)?n:0};
 const esc=v=>String(v??"").replace(/[&<>\"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
 const norm=v=>String(v??"").trim().toLowerCase().replace(/\s+/g," ");
 const iso=v=>String(v||"").slice(0,10);
 const fmtDate=v=>{const p=iso(v).split("-");return p.length===3?`${p[2]}.${p[1]}.${p[0]}`:String(v||"—")};
 const fmtShort=v=>{const p=iso(v).split("-");return p.length===3?`${p[2]}.${p[1]}`:String(v||"")};
 const fmt=v=>{const n=num(v);return Number.isInteger(n)?String(n):String(Number(n.toFixed(3))).replace(".",",")};
 const normUnit=u=>{const s=String(u||"").trim().toLowerCase().replace(/²/g,"2").replace(/³/g,"3").replace(/\s/g,"");if(["т","тн","tn","ton","tons"].includes(s))return"тн";if(["м2","m2"].includes(s))return"м2";if(["м3","m3"].includes(s))return"м3";return s||"ед."};
 const itemsOf=r=>{for(const k of ["items","marks","positions","rows"]){if(Array.isArray(r?.[k]))return r[k]}return[]};
 const record=r=>({id:String(r.id),record_type:r.record_type||"item",title:r.title||"",...(r.data||{})});
 const objectId=()=>location.hash.match(/^#\/objects\/object\/(\d+)\/?$/)?.[1]||"";
 const selected=new Map();
 function valueOf(x){const raw=x?.volume??x?.total_volume;if(raw!==undefined&&raw!==null&&String(raw).trim()!=="")return num(raw);return num(x?.qty??x?.count??x?.quantity)*num(x?.unit_volume??x?.volume_one)}
 function isServiceItem(x,serviceIds){return x?.accounting_type==="service"||x?.is_service===true||norm(x?.unit)==="услуга"||serviceIds?.has(String(x?.work_type_id||""))}
 // второй шифр вида работ рядом с первым (инженер 02.12.2026 «вторые шифры пиши если есть везде»)
 let CODE2=new Map();const setCode2=rows=>{CODE2=new Map((Array.isArray(rows)?rows:[]).map(r=>[String(r.id),String(r.data?.project_code_2||"").trim()]))};
 const withCode2=x=>[x.project_code,x.project_code_2||CODE2.get(String(x.work_type_id||""))].map(v=>String(v||"").trim()).filter(Boolean).join(" / ");
 function workGroups(r,serviceIds){const map=new Map();for(const x of itemsOf(r).filter(x=>!isServiceItem(x,serviceIds))){const key=[x.work_type_id||x.work_type||"",x.project_code||""].join("|");if(!map.has(key))map.set(key,{name:x.work_type||"Работа",code:withCode2(x),count:0});map.get(key).count++}return[...map.values()]}
 function totalsByUnit(r,serviceIds){const out={};for(const x of itemsOf(r).filter(x=>!isServiceItem(x,serviceIds))){const u=normUnit(x.unit),v=valueOf(x);out[u]=(out[u]||0)+v}if(!Object.keys(out).length&&!itemsOf(r).length&&r?.totals_by_unit&&typeof r.totals_by_unit==="object")for(const [u,v] of Object.entries(r.totals_by_unit))out[normUnit(u)]=(out[normUnit(u)]||0)+num(v);return out}
 function totalsText(r,serviceIds){const p=Object.entries(totalsByUnit(r,serviceIds)).filter(([,v])=>Math.abs(v)>1e-9).map(([u,v])=>`${fmt(v)} ${u}`);return p.length?p.join(" · "):"0"}
 function buildCatalog(rows){return arr(rows).map(r=>{const d=r.data||{};return{id:String(r.id),name:d.work_type||r.title||"Без названия",code:d.project_code||"",unit:normUnit(d.unit||"")}})}
 function resolver(catalog){const byId=new Map(catalog.map(x=>[x.id,x]));return x=>{const rawId=String(x?.work_type_id||""),name=x?.work_type||x?.type||"",code=x?.project_code||x?.code||"",unit=normUnit(x?.unit||"");const direct=rawId?byId.get(rawId):null;if(direct){const nameOk=!name||norm(direct.name)===norm(name),codeOk=!code||!direct.code||norm(direct.code)===norm(code);if(nameOk&&codeOk)return direct}let hit=catalog.find(w=>norm(w.name)===norm(name)&&norm(w.code)===norm(code));if(!hit&&code){const m=catalog.filter(w=>norm(w.code)===norm(code));if(m.length===1)hit=m[0]}if(!hit&&name){const m=catalog.filter(w=>norm(w.name)===norm(name));if(m.length===1)hit=m[0]}return hit||{id:`legacy:${norm(name)}|${norm(code)}|${unit}`,name:name||"Без названия",code,unit}}}
 function summarizeTypes(deliveries,reports,catalog,serviceIds){const resolve=resolver(catalog),used=new Map(),del=new Map(),mnt=new Map();
  const add=(map,type,date,value)=>{if(!date||value<=0)return;used.set(type.id,type);if(!map.has(type.id))map.set(type.id,new Map());const d=map.get(type.id);d.set(date,(d.get(date)||0)+value)};
  for(const r of deliveries){const date=iso(r.date||r.delivery_date);for(const x of itemsOf(r)){if(isServiceItem(x,serviceIds))continue;const t=resolve(x);add(del,t,date,valueOf(x))}}
  for(const r of reports){const date=iso(r.date||r.report_date);for(const x of arr(r.items||r.works)){if(isServiceItem(x,serviceIds))continue;const t=resolve(x);add(mnt,t,date,valueOf(x))}}
  return{types:[...used.values()].sort((a,b)=>a.name.localeCompare(b.name,"ru")||a.code.localeCompare(b.code,"ru")),del,mnt};
 }
 const irSupplyChartFactory=function SupplyEngine(){
 const arr=x=>Array.isArray(x)?x:[],str=x=>String(x??"").trim(),norm=x=>str(x).toLowerCase().replace(/ё/g,"е").replace(/\s+/g," "),num=x=>{const n=Number(str(x).replace(/\s/g,"").replace(",","."));return Number.isFinite(n)?n:0},esc=x=>String(x??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
 const unit=x=>{const u=norm(x).replace(/[²³]/g,c=>c==="²"?"2":"3").replace(/\s/g,"");return["т","тн","тонна","тонн","тонны"].includes(u)?"тн":["м2","m2"].includes(u)?"м2":["м3","m3"].includes(u)?"м3":u||"ед."};
 const date=x=>{const v=str(x),m=v.match(/^(\d{2})\.(\d{2})\.(\d{4})/);return /^\d{4}-\d{2}-\d{2}/.test(v)?v.slice(0,10):m?`${m[3]}-${m[2]}-${m[1]}`:""};
 const fmt=v=>num(v).toLocaleString("ru-RU",{maximumFractionDigits:3}),short=x=>x?x.slice(8,10)+"."+x.slice(5,7):"",long=x=>x?short(x)+"."+x.slice(0,4):"";
 const vol=(x,marks)=>{
  const v=x.volume??x.total_volume;if(v!==undefined&&v!==null&&str(v)!=="")return num(v);
  const q=num(x.qty??x.count??x.quantity),uv=x.unit_volume??x.volume_one??marks.get(str(x.mark_id))?.unit_volume;
  return uv!==undefined&&uv!==null&&str(uv)!==""?q*num(uv):x.mark_id?0:q
 };
 function prepare(workRows,deliveries,reports,markRows=[]){
  const types=arr(workRows).map(r=>{const d=r.data||r;return{id:str(r.id),name:str(d.work_type||r.title||"Вид работ"),code:str(d.project_code||d.code),unit:unit(d.unit),service:d.accounting_type==="service"||norm(d.unit)==="услуга",codes:[]}});
  const marks=new Map(arr(markRows).map(r=>[str(r.id),r.data||r])),byId=new Map(types.map(t=>[t.id,t])),events=[];
  const resolve=x=>{const t=byId.get(str(x.work_type_id));if(t)return t;const n=norm(x.work_type||x.type),c=norm(x.project_code||x.code);let hits=types.filter(t=>norm(t.name)===n&&norm(t.code)===c);if(!hits.length&&c)hits=types.filter(t=>norm(t.code)===c);if(!hits.length&&n)hits=types.filter(t=>norm(t.name)===n);return hits.length===1?hits[0]:null};
  for(const [records,kind] of [[deliveries,"delivered"],[reports,"mounted"]])for(const r of arr(records)){
   const d=r.data||r,dt=date(d.date||d.delivery_date||d.report_date);if(!dt)continue;
   const items=arr(d.items).length?d.items:kind==="delivered"?(d.marks||d.positions||[]):(d.works||[]);
   for(const x of arr(items)){
    const t=resolve(x);if(!t||t.service||x.accounting_type==="service"||x.is_service===true||norm(x.unit)==="услуга")continue;
    const u=unit(x.unit||marks.get(str(x.mark_id))?.unit||t.unit),value=vol(x,marks);
    if(!(value>0))continue;
    if(t.unit!=="ед."&&u!==t.unit)continue;
    const code=str(x.project_code||x.code||t.code);if(code&&!t.codes.includes(code))t.codes.push(code);
    events.push({typeId:t.id,code,unit:u,date:dt,kind,value})
   }
  }
  for(const t of types){if(t.code&&!t.codes.includes(t.code))t.codes.push(t.code);if(t.unit==="ед.")t.unit=events.find(e=>e.typeId===t.id)?.unit||"ед."}
  // Merge duplicate work types across codes, but never across measurement units.
  const displayName=value=>{
   const name=str(value).replace(/^(?:монтаж|поставка)\s+/i,"");
   const n=norm(name),pos=name.indexOf(" "),suffix=pos<0?"":name.slice(pos);
   if(/^металлоконструкц/.test(n))return"Монтаж металлоконструкций"+suffix;
   if(/^сэндвич-панел/.test(n))return"Монтаж сэндвич-панелей"+suffix;
   if(/^профнастил/.test(n))return"Монтаж профнастила"+suffix;
   return /^(?:монтаж|поставка)\s/i.test(str(value))?str(value):name
  };
  const groups=new Map();
  for(const t of types){
   const name=displayName(t.name),key=norm(name)+"|"+t.unit;
   if(!groups.has(key))groups.set(key,{...t,name,members:[],codes:[]});
   const group=groups.get(key);group.members.push(t.id);
   for(const code of [t.code,...t.codes])if(code&&!group.codes.includes(code))group.codes.push(code)
  }
  for(const group of groups.values()){
   group.codes.sort((a,b)=>a.localeCompare(b,"ru",{numeric:true}));
   const activities=events.filter(e=>group.members.includes(e.typeId)&&e.unit===group.unit);
   group.activeDays=new Set(activities.map(e=>e.date)).size;
   group.activities=activities.length
  }
  const ranked=[...groups.values()].sort((a,b)=>b.activeDays-a.activeDays||b.activities-a.activities||a.name.localeCompare(b.name,"ru",{numeric:true})||a.unit.localeCompare(b.unit,"ru"));
  return{types:ranked,events}
 }
 function calc(model,id,code="",mode="daily"){
  const type=arr(model.types).find(t=>t.id===id)||arr(model.types)[0];
  if(!type)return{type:null,points:[],delivered:0,mounted:0,remaining:0,unit:""};
  const members=new Set(type.members||[type.id]);
  const data=arr(model.events).filter(e=>members.has(e.typeId)&&e.unit===type.unit&&(!code||code===e.code));
  const delivered=data.filter(e=>e.kind==="delivered").reduce((sum,e)=>sum+e.value,0),mounted=data.filter(e=>e.kind==="mounted").reduce((sum,e)=>sum+e.value,0);
  const grouped=new Map();
  for(const e of data){if(!grouped.has(e.date))grouped.set(e.date,{date:e.date,delivered:0,mounted:0});grouped.get(e.date)[e.kind]+=e.value}
  const points=[...grouped.values()].sort((a,b)=>a.date.localeCompare(b.date));
  if(mode==="cumulative"){let a=0,b=0;for(const p of points){a+=p.delivered;b+=p.mounted;p.delivered=a;p.mounted=b}}
  return{type,points,delivered,mounted,remaining:delivered-mounted,unit:type.unit}
 }
 function graph(s,mode){
  if(!s.points.length)return'<div class="supply-empty">Нет данных за выбранный период</div>';
  const pts=s.points,n=pts.length,W=Math.max(660,n*(mode==="daily"?86:76)),H=328,L=55,R=20,T=20,B=50,IW=W-L-R,IH=H-T-B,top=Math.max(1,...pts.flatMap(p=>[p.delivered,p.mounted]))*1.15,y=x=>T+IH-(x/top)*IH,x=i=>L+IW*(i+.5)/n;
  const grid=[0,.25,.5,.75,1].map(z=>`<line class="sup-grid" x1="${L}" x2="${W-R}" y1="${y(top*z)}" y2="${y(top*z)}"/><text class="sup-axis" x="${L-7}" y="${y(top*z)+4}" text-anchor="end">${esc(fmt(top*z))}</text>`).join("");
  const labels=pts.map((p,i)=>`<text class="sup-axis" text-anchor="middle" x="${x(i)}" y="${H-17}">${short(p.date)}</text>`).join("");
  let shapes="";
  if(mode==="daily"){shapes=pts.map((p,i)=>[["delivered","#3B82F6",-1],["mounted","#16A34A",1]].map(([key,color,side])=>{const bw=Math.min(28,IW/n*.3),h=p[key]/top*IH,xx=x(i)+(side===-1?-bw-2:2);return`<rect fill="${color}" x="${xx}" y="${y(p[key])}" width="${bw}" height="${h}"><title>${long(p.date)}\nПоставлено: ${fmt(p.delivered)} ${s.unit}\nСмонтировано: ${fmt(p.mounted)} ${s.unit}</title></rect>`}).join("")).join("")}
  else{const path=k=>pts.map((p,i)=>`${i?"L":"M"}${x(i)},${y(p[k])}`).join(" ");shapes=`<path stroke="#3B82F6" stroke-width="3" stroke-linejoin="round" stroke-linecap="round" fill="none" d="${path("delivered")}"/><path stroke="#16A34A" stroke-width="3" stroke-linejoin="round" stroke-linecap="round" fill="none" d="${path("mounted")}"/>`+pts.map((p,i)=>["delivered","mounted"].map(k=>`<circle fill="${k==="delivered"?"#3B82F6":"#16A34A"}" stroke="white" stroke-width="1.5" cx="${x(i)}" cy="${y(p[k])}" r="4"><title>${long(p.date)}: ${k==="delivered"?"Поставлено":"Смонтировано"} ${fmt(p[k])} ${s.unit}</title></circle>`).join("")).join("")}
  return`<div class="supply-scroll" tabindex="0"><svg width="${W}" height="${H}" style="min-width:${W}px" viewBox="0 0 ${W} ${H}" role="img" aria-label="Поставки и монтаж, ${esc(s.unit)}">${grid}${shapes}${labels}</svg></div>`
 }
 function render(model,state={}){
  const types=arr(model.types),type=types.find(t=>t.id===state.typeId)||types[0],id=type?.id,code=type?.codes.includes(state.code)?state.code:"",mode=state.mode==="cumulative"?"cumulative":"daily",s=calc(model,id,code,mode);
  const opt=types.map(t=>`<option value="${esc(t.id)}"${t.id===id?" selected":""}>${esc(t.name)}</option>`).join("");
  return`<section class="ood-card ood-comparison ir-supply-chart" data-supply-chart><div class="supply-title"><h2>Поставки и монтаж</h2><p>Поставки из накладных · монтаж из ежедневных отчётов</p></div><div class="supply-filters"><label class="supply-work">Вид работ<select data-supply-work aria-label="Вид работ">${opt}</select></label><label>Шифр<select data-supply-code aria-label="Шифр"><option value="">Все шифры</option>${(type?.codes||[]).map(c=>`<option value="${esc(c)}"${c===code?" selected":""}>${esc(c)}</option>`).join("")}</select></label><div class="supply-modes"><button type="button" data-supply-mode="daily" class="${mode==="daily"?"active":""}" aria-pressed="${mode==="daily"}">По дням</button><button type="button" data-supply-mode="cumulative" class="${mode==="cumulative"?"active":""}" aria-pressed="${mode==="cumulative"}">Накопительно</button></div></div><div class="supply-metrics"><div><span>Поставлено</span><b>${fmt(s.delivered)} <small>${esc(s.unit)}</small></b></div><div><span>Смонтировано</span><b>${fmt(s.mounted)} <small>${esc(s.unit)}</small></b></div><div class="${s.remaining<0?"negative":""}"><span>Остаток</span><b>${fmt(s.remaining)} <small>${esc(s.unit)}</small></b></div></div><div class="supply-legend"><span><i class="delivered"></i>Поставки</span><span><i class="mounted"></i>Монтаж</span></div>${graph(s,mode)}</section>`
 }
 function bind(card,model,state={},onChange){
  if(!card)return;const curr={...state};
  const next=()=>{onChange?.(curr);const temp=document.createElement("div");temp.innerHTML=render(model,curr);const fresh=temp.firstElementChild;card.replaceWith(fresh);bind(fresh,model,curr,onChange)};
  card.addEventListener("change",e=>{if(e.target.matches("[data-supply-work]")){curr.typeId=e.target.value;curr.code="";next()}else if(e.target.matches("[data-supply-code]")){curr.code=e.target.value;next()}});
  card.addEventListener("click",e=>{const b=e.target.closest("[data-supply-mode]");if(b){curr.mode=b.dataset.supplyMode;next()}});
 }
 function initOffline(){const e=document.getElementById("ir-supply-chart-data");if(!e)return;try{const model=JSON.parse(e.textContent);for(const c of document.querySelectorAll("[data-supply-chart]"))bind(c,model)}catch{}}
 const css=`
 .ir-supply-chart{box-sizing:border-box;max-width:100%;min-width:0;width:100%;overflow:hidden;background:white;font-family:Inter,'Segoe UI',Arial,sans-serif}.ir-supply-chart *{box-sizing:border-box}
 .ir-supply-chart .supply-title{padding:17px 18px 5px}.ir-supply-chart .supply-title h2{color:#17364d;font:700 14px/1.2 Inter,'Segoe UI',Arial,sans-serif;margin:0 0 3px}.ir-supply-chart .supply-title p{color:#81909c;font:400 9px/1.2 Inter,'Segoe UI',Arial,sans-serif;margin:0}
 .ir-supply-chart .supply-filters{display:grid;grid-template-columns:minmax(0,2fr) minmax(125px,1fr) auto;align-items:end;gap:10px;padding:14px 18px}
 .ir-supply-chart .supply-filters label{display:grid;gap:5px;min-width:0;color:#56778b;font-size:11px;font-weight:700}
 .ir-supply-chart input,.ir-supply-chart select{box-sizing:border-box;width:100%;min-width:0;height:36px;padding:0 10px;background:#f9fbfe;border:1px solid #d5e3ed;border-radius:8px;color:#35546c;font:600 12px Inter,'Segoe UI',Arial,sans-serif}
.ir-supply-chart .supply-modes{display:flex;gap:3px;padding:3px;background:#f0f5fa;border:1px solid #dae6ef;border-radius:8px}
 .ir-supply-chart .supply-modes button{padding:9px 11px;border:0;border-radius:7px;background:transparent;color:#59788b;cursor:pointer;white-space:nowrap;font:700 11px Inter,'Segoe UI',Arial,sans-serif}
 .ir-supply-chart .supply-modes button.active{background:#246da7;color:white}
 .ir-supply-chart .supply-metrics{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;padding:0 18px 13px}
 .ir-supply-chart .supply-metrics>div{padding:12px;border:1px solid #e0e9f0;border-radius:10px;background:#f8fbfe;min-width:0}
 .ir-supply-chart .supply-metrics span{font-size:10px;color:#8498a8}.ir-supply-chart .supply-metrics b{display:block;margin-top:5px;color:#3B82F6;font-size:19px;overflow-wrap:anywhere}
 .ir-supply-chart .supply-metrics>div:nth-child(2) b{color:#16A34A}.ir-supply-chart .supply-metrics>div:nth-child(3) b{color:#244c69}.ir-supply-chart .supply-metrics .negative b{color:#c24b4b}.ir-supply-chart .supply-metrics small{font-size:10px}
 .ir-supply-chart .supply-legend{display:flex;justify-content:flex-end;gap:17px;padding:1px 18px 9px;color:#698397;font-size:11px}.ir-supply-chart .supply-legend span{display:flex;align-items:center;gap:5px}
 .ir-supply-chart .supply-legend i{width:16px;height:5px;border-radius:6px;background:#3B82F6}.ir-supply-chart .supply-legend i.mounted{background:#16A34A}
 .ir-supply-chart .supply-scroll{max-width:100%;overflow-x:auto;overflow-y:hidden;margin:0 16px 16px;border:1px solid #e0e8ee;border-radius:9px}
 .ir-supply-chart .supply-scroll svg{display:block;height:328px;max-width:none}.ir-supply-chart .sup-axis{fill:#8096a6;font-size:10px;font-family:Inter,'Segoe UI',Arial,sans-serif}.ir-supply-chart .sup-grid{stroke:#e7eef4;stroke-width:1}
 .ir-supply-chart .supply-empty{height:328px;display:flex;align-items:center;justify-content:center;text-align:center;margin:0 16px 16px;border:1px dashed #d6e1e9;border-radius:9px;color:#8fa4b2;font-size:12px}
 @media(max-width:850px){.ir-supply-chart .supply-filters{grid-template-columns:minmax(0,1fr) minmax(120px,1fr)}.ir-supply-chart .supply-modes{grid-column:1/-1;width:max-content}}
 @media(max-width:550px){.ir-supply-chart .supply-title{padding:15px 11px 5px}.ir-supply-chart .supply-filters{grid-template-columns:minmax(0,1fr);padding:11px}.ir-supply-chart .supply-modes{grid-column:auto;width:100%}.ir-supply-chart .supply-modes button{flex:1}.ir-supply-chart .supply-metrics{gap:5px;padding:0 8px 11px}.ir-supply-chart .supply-metrics>div{padding:8px 5px;text-align:center}.ir-supply-chart .supply-metrics b{font-size:14px}.ir-supply-chart .supply-scroll{margin:0 8px 12px}.ir-supply-chart .supply-empty{margin:0 8px 12px}}
 
 /* IR Project shared compact chart layout: same spacing and typography in the app and exported HTML. */
 .ir-supply-chart{width:100%;max-width:100%;min-width:0;margin:0;box-shadow:none;font-family:Inter,'Segoe UI',Arial,sans-serif;font-size:12px;line-height:1.35}
 .ir-supply-chart .supply-title{padding:12px 14px;min-height:56px;border-bottom:1px solid #e7edf1;display:flex;flex-direction:column;justify-content:center}
 .ir-supply-chart .supply-title h2{font:700 14px/1.2 Inter,'Segoe UI',Arial,sans-serif;color:#17364d;margin:0 0 3px}
 .ir-supply-chart .supply-title p{font:400 9px/1.2 Inter,'Segoe UI',Arial,sans-serif;color:#81909c;margin:0}
 .ir-supply-chart .supply-filters{grid-template-columns:minmax(0,2fr) minmax(0,1fr);align-items:end;gap:10px;padding:12px 14px 10px}
 .ir-supply-chart .supply-filters label{font:700 11px/1.3 Inter,'Segoe UI',Arial,sans-serif}
 .ir-supply-chart .supply-filters select{width:100%;max-width:100%;font:600 12px/1.35 Inter,'Segoe UI',Arial,sans-serif}
 .ir-supply-chart .supply-modes{grid-column:1/-1;justify-self:end;min-width:0;max-width:100%}
 .ir-supply-chart .supply-modes button{font:700 11px/1.35 Inter,'Segoe UI',Arial,sans-serif}
 .ir-supply-chart .supply-metrics{gap:9px;padding:0 14px 10px}
 .ir-supply-chart .supply-metrics>div{padding:10px 11px}
 .ir-supply-chart .supply-metrics span{font-size:11px;font-weight:650;color:#82919c}
 .ir-supply-chart .supply-metrics b{font:700 18px/1.2 Inter,'Segoe UI',Arial,sans-serif;margin-top:5px;font-variant-numeric:tabular-nums}
 .ir-supply-chart .supply-metrics small{font-size:12px;font-weight:600;color:inherit;opacity:.75}
 .ir-supply-chart .supply-legend{gap:15px;padding:3px 14px 9px;font:500 11px/1.35 Inter,'Segoe UI',Arial,sans-serif}
 .ir-supply-chart .supply-scroll{box-sizing:border-box;width:calc(100% - 28px);max-width:calc(100% - 28px);margin:0 14px 12px;overflow-x:auto;overflow-y:hidden}
 .ir-supply-chart .supply-scroll svg{width:100%;max-width:none;height:328px}
 .ir-supply-chart .supply-empty{margin:0 14px 12px}
 /* The offline archive wraps this card twice. Remove those extra wrappers, not the chart content. */
 body.ir-object-overview #app #section-deliveries .ir-export-deliveries-unified{box-sizing:border-box!important;width:100%!important;max-width:100%!important;min-width:0!important;margin:0!important;padding:14px 20px 18px!important}
 body.ir-object-overview #app #section-deliveries .ir-export-deliveries-unified>.ir-export-preview{box-sizing:border-box!important;display:block!important;width:100%!important;max-width:100%!important;min-width:0!important;margin:0!important;padding:0!important}
 body.ir-object-overview #app #section-deliveries .ir-export-preview>.ir-supply-chart{box-sizing:border-box!important;width:100%!important;max-width:100%!important;min-width:0!important;margin:0!important;padding:0!important;border:0!important;border-radius:0!important;box-shadow:none!important}
 body.ir-object-overview #app #section-deliveries .ir-supply-chart .supply-title{padding:0 0 5px!important;min-height:0!important;border-bottom:0!important}
 body.ir-object-overview #app #section-deliveries .ir-supply-chart .supply-title h2{font:800 16px/1.35 Inter,'Segoe UI',Arial,sans-serif!important;color:#214b66!important;margin:0!important}
 body.ir-object-overview #app #section-deliveries .ir-supply-chart .supply-title p{font:400 11px/1.4 Inter,'Segoe UI',Arial,sans-serif!important;color:#8195a4!important;margin:3px 0 0!important}
 body.ir-object-overview #app #section-deliveries .ir-supply-chart .supply-filters{padding:10px 0!important}
 body.ir-object-overview #app #section-deliveries .ir-supply-chart .supply-metrics{padding:0 0 10px!important}
 body.ir-object-overview #app #section-deliveries .ir-supply-chart .supply-legend{padding:2px 0 8px!important}
 body.ir-object-overview #app #section-deliveries .ir-supply-chart .supply-scroll{width:100%!important;max-width:100%!important;margin:0 0 12px!important}
 body.ir-object-overview #app #section-deliveries .ir-supply-chart .supply-empty{margin:0 0 12px!important}
 @media(max-width:850px){.ir-supply-chart .supply-filters{grid-template-columns:minmax(0,2fr) minmax(0,1fr)}.ir-supply-chart .supply-modes{grid-column:1/-1;justify-self:end;width:auto}}
 @media(max-width:550px){.ir-supply-chart .supply-title{padding:11px 10px 4px}.ir-supply-chart .supply-filters{grid-template-columns:minmax(0,1fr);gap:8px;padding:9px 10px}.ir-supply-chart .supply-modes{width:100%;justify-self:stretch}.ir-supply-chart .supply-metrics{gap:5px;padding:0 8px 9px}.ir-supply-chart .supply-metrics>div{padding:8px 5px}.ir-supply-chart .supply-metrics b{font-size:14px}.ir-supply-chart .supply-metrics span{font-size:10px}.ir-supply-chart .supply-legend{padding:2px 9px 8px}.ir-supply-chart .supply-scroll{width:calc(100% - 16px);max-width:calc(100% - 16px);margin:0 8px 10px}.ir-supply-chart .supply-empty{margin:0 8px 10px}body.ir-object-overview #app #section-deliveries .ir-export-deliveries-unified{padding:12px 12px 16px!important}}
 `;
 return {prepare,calc,render,bind,initOffline,css}
};
 window.irSupplyChartFactory=irSupplyChartFactory;
 window.irSupplyChart=irSupplyChartFactory();
 if(!document.getElementById("ir-supply-styles")){const style=document.createElement("style");style.id="ir-supply-styles";style.textContent=window.irSupplyChart.css;document.head.appendChild(style)}
 const chartStates=new Map();
 function comparisonHtml(oid,model){return window.irSupplyChart.render(model,chartStates.get(String(oid))||{})}
 function deliveriesHtml(oid,deliveries,serviceIds){const ordered=[...deliveries].sort((a,b)=>String(b.date||b.delivery_date||"").localeCompare(String(a.date||a.delivery_date||""))||Number(b.id)-Number(a.id)).slice(0,5);const head=`<div class="ood-head"><div><h2>Последние накладные</h2><p>Последние 5 поставок по объекту</p></div><button type="button" data-ood-all>Все накладные</button></div>`;if(!ordered.length)return `<section class="ood-card ood-deliveries">${head}<div class="ood-empty">Раздел Поставки пуст</div></section>`;
  const rows=ordered.map(r=>{const groups=workGroups(r,serviceIds);return `<article class="ood-delivery-row" data-ood-delivery="${esc(r.id)}"><div><small>Накладная</small><b>№${esc(r.number||r.delivery_number||r.id)}</b><span>${fmtDate(r.date||r.delivery_date)}</span></div><div><small>Транспорт</small><b>${esc(r.vehicle_number||"—")}</b><span>${esc(r.driver_name||"Водитель не указан")}</span></div><div class="ood-delivery-works"><small>Работы</small>${groups.length?groups.slice(0,3).map(g=>`<span><b>${esc(workLabel(g.name,"delivery"))}</b> · ${esc(g.code||"Без шифра")} · ${g.count} поз.</span>`).join(""):'<span>Позиции не указаны</span>'}${groups.length>3?`<em>+ ещё ${groups.length-3}</em>`:""}</div><div class="ood-delivery-total"><small>Общий объём</small><b>${esc(totalsText(r,serviceIds))}</b></div><span class="ood-open">›</span></article>`}).join("");return `<section class="ood-card ood-deliveries">${head}<div class="ood-delivery-list">${rows}</div></section>`;
 }
 async function renderOnce(){const oid=objectId();if(!oid)return true;const app=document.getElementById("app"),anchor=app?.querySelector(".object-overview-reports")||app?.querySelector(".object-overview-dashboard");if(!app||!anchor)return false;app.querySelector(".object-overview-deliveries-wrap")?.remove();const root=irProject.data.forObject(oid),[rawDeliveries,rawReports,rawTypes]=await Promise.all([root.section("deliveries").list().catch(()=>[]),root.section("reports").list().catch(()=>[]),root.section("work-types").list().catch(()=>[])]);setCode2(rawTypes);if(objectId()!==String(oid))return true;const deliveries=rawDeliveries.map(record),reports=rawReports.map(record),serviceIds=new Set(arr(rawTypes).filter(r=>(r.data?.accounting_type||"")==="service"||norm(r.data?.unit)==="услуга"||r.data?.has_marks===false||r.data?.work_category==="other").map(r=>String(r.id))),model=window.irSupplyChart.prepare(rawTypes,rawDeliveries,rawReports),wrap=document.createElement("div");wrap.className="object-overview-deliveries-wrap";wrap.innerHTML=`${comparisonHtml(oid,model)}${deliveriesHtml(oid,deliveries,serviceIds)}`;anchor.insertAdjacentElement("afterend",wrap);window.irSupplyChart.bind(wrap.querySelector("[data-supply-chart]"),model,chartStates.get(String(oid))||{},s=>chartStates.set(String(oid),{...s}));wrap.querySelector("[data-ood-all]")?.addEventListener("click",()=>location.hash=`/objects/object/${oid}/deliveries`);wrap.querySelectorAll("[data-ood-delivery]").forEach(row=>row.addEventListener("click",()=>location.hash=`/objects/object/${oid}/deliveries?id=${encodeURIComponent(row.dataset.oodDelivery)}`));return true}
 let token=0;function schedule(){const mine=++token;let tries=0;const run=async()=>{if(mine!==token)return;try{const done=await renderOnce();if(done)return}catch(e){console.error("object overview deliveries",e)}if(++tries<30)setTimeout(run,150)};setTimeout(run,60)}window.addEventListener("hashchange",schedule);schedule();
})();

;

/* #36: src/object-overview-admin-analysis.js */
"use strict";
(()=>{
 const arr=v=>Array.isArray(v)?v:[];
 const esc=v=>String(v??"").replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
 const num=v=>{const n=Number(String(v??"").replace(/\s/g,"").replace(",","."));return Number.isFinite(n)?n:0};
 const money=v=>Math.round(num(v)).toLocaleString("ru-RU")+" тг";
 const mins=v=>{const m=String(v||"").match(/^(\d{1,2}):(\d{2})$/);return m?(Number(m[1])*60+Number(m[2])):0};
 const hours=(a,b)=>{const x=mins(a),y=mins(b);return y>x?(y-x)/60:0};
 const fmtHours=v=>String(Math.round(num(v)*100)/100).replace(".",",")+" ч";
 const objectId=()=>{const m=(location.hash||"").match(/^#?\/objects\/object\/(\d+)$/);return m?m[1]:""};
 const record=r=>({id:r.id,...(r.data||r)});
 const actedLabels={
  wind:"Ветер",
  power:"Отключение электроэнергии",
  readiness:"Отсутствие стройготовности",
  low_temp:"Низкая температура",
  high_temp:"Повышенная температура",
  precipitation:"Сильные осадки",
  other:"Другая причина"
 };
 const palette=["#2f91cc","#d76969","#d8a13b","#6f72c9","#43a67a","#8e6db0","#7f929f","#c57b3f"];
 const donutStyle=items=>{
  const total=items.reduce((s,x)=>s+x.value,0);
  if(total<=0)return"background:conic-gradient(#e8edf1 0 100%)";
  let at=0;const parts=items.map((x,i)=>{const start=at,end=at+(x.value/total*100);at=end;return`${palette[i%palette.length]} ${start.toFixed(3)}% ${end.toFixed(3)}%`});
  return`background:conic-gradient(${parts.join(",")})`;
 };
 const actedCard=rows=>{
  const all=rows.map(record),days=new Set(all.map(x=>String(x.date||"").slice(0,10)).filter(Boolean)).size,totalHours=all.reduce((s,x)=>s+hours(x.time_from,x.time_to),0),map=new Map();
  for(const r of all){const key=String(r.reason||"other"),label=key==="other"?(String(r.reason_other||"").trim()||actedLabels.other):(actedLabels[key]||key||"Другая причина");if(!map.has(label))map.set(label,{label,count:0,hours:0});const x=map.get(label);x.count++;x.hours+=hours(r.time_from,r.time_to)}
  const items=[...map.values()].sort((a,b)=>b.count-a.count).map(x=>({...x,value:x.count}));
  const total=all.length||1,legend=items.length?items.map((x,i)=>`<div class="ooa-legend-row"><i style="background:${palette[i%palette.length]}"></i><div><b>${esc(x.label)}</b><span>${x.count} ${x.count===1?"случай":"случ."} · ${fmtHours(x.hours)}</span></div><strong>${Math.round(x.count/total*100)}%</strong></div>`).join(""):'<div class="ooa-empty-list">Актированных дней пока нет</div>';
  return`<section class="ooa-card ooa-acted"><div class="ooa-head"><div><h2>Актированные дни</h2><p>Анализ причин остановки работ</p></div><button type="button" data-ooa-open="acted-days">Открыть раздел</button></div><div class="ooa-body"><div class="ooa-donut-wrap"><div class="ooa-donut" style="${donutStyle(items)}"><div><b>${days}</b><span>дней</span></div></div><div class="ooa-mini-stats"><span>Записей <b>${all.length}</b></span><span>Время <b>${fmtHours(totalHours)}</b></span></div></div><div class="ooa-legend">${legend}</div></div></section>`;
 };
 const penaltyCard=rows=>{
  const all=rows.map(record),totalAmount=all.reduce((s,x)=>s+num(x.amount),0),map=new Map();
  for(const r of all){const label=String(r.reason||"Без причины").trim()||"Без причины",key=label.toLowerCase().replace(/\s+/g," ");if(!map.has(key))map.set(key,{label,count:0,amount:0});const x=map.get(key);x.count++;x.amount+=num(r.amount)}
  const items=[...map.values()].sort((a,b)=>b.amount-a.amount||b.count-a.count).map(x=>({...x,value:x.amount>0?x.amount:x.count}));
  const divisor=totalAmount||items.reduce((s,x)=>s+x.count,0)||1,legend=items.length?items.map((x,i)=>`<div class="ooa-legend-row"><i style="background:${palette[i%palette.length]}"></i><div><b>${esc(x.label)}</b><span>${x.count} ${x.count===1?"штраф":"штрафа/ов"} · ${money(x.amount)}</span></div><strong>${Math.round((totalAmount>0?x.amount:x.count)/divisor*100)}%</strong></div>`).join(""):'<div class="ooa-empty-list">Штрафов пока нет</div>';
  return`<section class="ooa-card ooa-penalties"><div class="ooa-head"><div><h2>Штрафы</h2><p>Анализ причин по сумме штрафов</p></div><button type="button" data-ooa-open="penalties">Открыть раздел</button></div><div class="ooa-body"><div class="ooa-donut-wrap"><div class="ooa-donut" style="${donutStyle(items)}"><div><b>${all.length}</b><span>штрафов</span></div></div><div class="ooa-mini-stats penalty"><span>Общая сумма <b>${money(totalAmount)}</b></span></div></div><div class="ooa-legend">${legend}</div></div></section>`;
 };
 async function renderOnce(){
  const oid=objectId();if(!oid)return true;
  const app=document.getElementById("app"),dashboard=app?.querySelector(".object-overview-dashboard");if(!app||!dashboard)return false;
  app.querySelector(".object-overview-admin-analysis")?.remove();
  const root=irProject.data.forObject(oid),[acted,penalties]=await Promise.all([root.section("acted-days").list().catch(()=>[]),root.section("penalties").list().catch(()=>[])]);
  if(objectId()!==String(oid))return true;
  const wrap=document.createElement("div");wrap.className="object-overview-admin-analysis";wrap.innerHTML=actedCard(acted)+penaltyCard(penalties);
  const anchor=app.querySelector(".object-overview-deliveries-wrap")||app.querySelector(".object-overview-reports")||dashboard;
  anchor.insertAdjacentElement("afterend",wrap);
  wrap.querySelectorAll("[data-ooa-open]").forEach(b=>b.onclick=()=>location.hash=`/objects/object/${oid}/${b.dataset.ooaOpen}`);
  return true;
 }
 let token=0;
 function schedule(){const mine=++token;let tries=0;const run=async()=>{if(mine!==token)return;try{const done=await renderOnce();if(done)return}catch(e){console.error("object overview acted/penalties",e)}if(++tries<30)setTimeout(run,150)};setTimeout(run,120)}
 window.addEventListener("hashchange",schedule);
 schedule();
})();
;

/* #37: src/object-overview-top-stats.js */
"use strict";
(()=>{
 const arr=v=>Array.isArray(v)?v:[];
 const num=v=>{const n=Number(String(v??"").trim().replace(/\s/g,"").replace(",","."));return Number.isFinite(n)?n:0};
 const norm=v=>String(v??"").trim().toLowerCase().replace(/\s+/g," ");
 const esc=v=>String(v??"").replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
 const clamp=(v,min,max)=>Math.max(min,Math.min(max,v));
 const objectId=()=>{const m=(location.hash||"").match(/^#?\/objects\/object\/(\d+)$/);return m?m[1]:""};
 const record=r=>({id:r.id,...(r.data||r)});
 function markTotal(x){const d=x?.data||x||{},raw=d.total_value??d.total_volume;if(raw!==undefined&&raw!==null&&String(raw).trim()!=="")return num(raw);return num(d.qty??d.count)*num(d.unit_volume??d.volume_one)}
 function reportVolume(w){const raw=w?.volume??w?.total_volume,q=num(w?.qty??w?.count??w?.quantity),hasMark=Boolean(String(w?.mark_id||w?.mark||"").trim());if(raw!==undefined&&raw!==null&&String(raw).trim()!==""){const v=num(raw);return v||(!hasMark?q:0)}const uv=num(w?.unit_volume??w?.volume_one);return uv?q*uv:(!hasMark?q:0)}
 function meta(workTypes,marks){return new Map(arr(workTypes).map(r=>{const d=r.data||{},id=String(r.id),service=d.accounting_type==="service"||norm(d.unit)==="услуга",explicitMarked=d.has_marks===true||["installation","fabrication"].includes(d.work_category),hasMarks=!service&&(explicitMarked||(!d.work_category&&d.has_marks!==false&&(norm(d.work_type||r.title).includes("монтаж")||norm(d.work_type||r.title).includes("изготов")||arr(marks).some(m=>String(m.data?.work_type_id||"")===id))));return[id,{id,service,hasMarks,planned:num(d.planned_volume??d.plan_volume)}]}))}
 function completion(workTypes,marks,reports){
  const wt=meta(workTypes,marks),plans=new Map(),facts=new Map(),serviceDone=new Set();
  for(const [id,w] of wt)if(!w.service&&!w.hasMarks&&w.planned>0)plans.set(id,w.planned);
  for(const r of arr(marks)){const d=r.data||{},id=String(d.work_type_id||"");if(id&&!wt.get(id)?.service)plans.set(id,(plans.get(id)||0)+markTotal(r))}
  for(const raw of arr(reports)){const d=record(raw);for(const w of arr(d.items||d.works)){const id=String(w.work_type_id||"");if(!id)continue;const m=wt.get(id),service=m?.service||w.accounting_type==="service"||w.is_service===true||norm(w.unit)==="услуга";if(service){const done=w.completed===true||w.service_completed===true||["done","выполнено"].includes(norm(w.status));if(done)serviceDone.add(id);continue}const v=reportVolume(w);if(v>0)facts.set(id,(facts.get(id)||0)+v)}}
  const percentages=[];
  for(const [id,w] of wt){if(w.service){percentages.push(serviceDone.has(id)?100:0);continue}const plan=plans.get(id)||0;if(plan>0)percentages.push(clamp((facts.get(id)||0)/plan*100,0,100))}
  return percentages.length?Math.round(percentages.reduce((s,x)=>s+x,0)/percentages.length):0;
 }
 function averages(reports){
  const all=arr(reports).map(record),n=all.length;
  if(!n)return{people:0,workers:0,responsible:0,equipment:0,days:0};
  let workers=0,responsible=0,equipment=0;
  for(const d of all){
   const workerRows=arr(d.workers).length?arr(d.workers):arr(d.people);
   const responsibleRows=arr(d.responsible).length?arr(d.responsible):arr(d.responsibles);
   workers+=workerRows.reduce((s,x)=>s+num(x?.count??x?.qty),0);
   responsible+=responsibleRows.reduce((s,x)=>{
    const count=num(x?.count??x?.qty);
    return s+(count>0?count:(String(x?.name||x?.role||"").trim()?1:0));
   },0);
   equipment+=arr(d.equipment).reduce((s,x)=>s+num(x?.count??x?.qty),0);
  }
  // The displayed total must equal the sum of the separately rounded
  // category averages; rounding the raw combined total can show 7 vs 6 + 2.
  const avg=v=>Math.ceil(v/n),averageWorkers=avg(workers),averageResponsible=avg(responsible);
  return{people:averageWorkers+averageResponsible,workers:averageWorkers,responsible:averageResponsible,equipment:avg(equipment),days:n};
 }
 const ring=pct=>`<div class="oos-ring" style="--p:${clamp(pct,0,100)}"><div><b>${pct}%</b><span>выполнено</span></div></div>`;
 const peopleIcon='<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="8" cy="8" r="3"/><circle cx="17" cy="9" r="2.5"/><path d="M3 20v-2.2A4.8 4.8 0 0 1 7.8 13h.4a4.8 4.8 0 0 1 4.8 4.8V20M14 14.5c.7-.7 1.7-1.1 2.8-1.1h.3A3.9 3.9 0 0 1 21 17.3V20"/></svg>';
 const equipmentIcon='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 17v-3h12v3M14 17v-6h4l3 3.5V17M2 17h19M12 14 5 4.5M5 4.5V10M4 10.5h2"/><circle cx="6" cy="18.5" r="1.6"/><circle cx="17.5" cy="18.5" r="1.6"/></svg>';
 const weatherCache=new Map();
 const weatherCodes={0:["Ясно","☀"],1:["Преим. ясно","🌤"],2:["Переменная облачность","⛅"],3:["Пасмурно","☁"],45:["Туман","🌫"],48:["Туман","🌫"],51:["Морось","🌦"],53:["Морось","🌦"],55:["Морось","🌦"],61:["Дождь","🌧"],63:["Дождь","🌧"],65:["Сильный дождь","🌧"],71:["Снег","🌨"],73:["Снег","🌨"],75:["Сильный снег","🌨"],80:["Ливень","🌧"],81:["Ливень","🌧"],82:["Сильный ливень","🌧"],95:["Гроза","⛈"],96:["Гроза","⛈"],99:["Гроза","⛈"]};
 async function loadWeather(address){
  const addr=String(address||"").trim();if(!addr)return{error:true};
  const cached=weatherCache.get(addr);if(cached&&Date.now()-cached.cachedAt<1800000)return cached;
  try{
   let loc=/варваринск|варваринка/i.test(addr)?{latitude:52.945736,longitude:62.125258,name:"Варваринское",country_code:"KZ"}:null;
   if(!loc){
    const clean=x=>String(x||"").replace(/^(республика\s+казахстан|республика|рк|город|г\.?|село|с\.?|поселок|п\.?|аул|а\.?|станция|ст\.?)\s*/i,"").replace(/\s+(область|обл\.?|район|р-н)$/i,"").trim();
    const parts=addr.split(",").map(x=>x.trim()).filter(Boolean),candidates=[];
    for(const x of parts.slice().reverse()){const q=clean(x);if(q&&q.length>2&&!/^(казахстан|kazakhstan)$/i.test(q)&&!/^\d/.test(q))candidates.push(q)}
    candidates.push(addr);
    for(const q of [...new Set(candidates)]){
     const g=await fetch("https://geocoding-api.open-meteo.com/v1/search?count=5&language=ru&format=json&countryCode=KZ&name="+encodeURIComponent(q),{cache:"no-store"});
     if(!g.ok)continue;const gj=await g.json(),list=arr(gj.results);loc=list.find(x=>String(x.country_code||"").toUpperCase()==="KZ")||list[0]||null;if(loc)break;
    }
   }
   if(!loc)throw new Error("location_not_found");
   const w=await fetch("https://api.open-meteo.com/v1/forecast?latitude="+encodeURIComponent(loc.latitude)+"&longitude="+encodeURIComponent(loc.longitude)+"&current=temperature_2m,weather_code,wind_speed_10m,precipitation&wind_speed_unit=ms&timezone=auto&forecast_days=1",{cache:"no-store"});
   if(!w.ok)throw new Error("weather_failed");const j=await w.json(),wc=weatherCodes[j.current?.weather_code]||["Погода","☀"],out={cachedAt:Date.now(),place:loc.name||"",temp:Math.round(num(j.current?.temperature_2m)),text:wc[0],icon:wc[1],wind:num(j.current?.wind_speed_10m).toFixed(1),precip:num(j.current?.precipitation).toFixed(1)};weatherCache.set(addr,out);return out;
  }catch{return{error:true}}
 }
 function weatherHtml(w,address){
  if(!w)return`<section class="oos-card oos-weather oos-weather-cloud"><div class="oos-weather-loading"><span>Погода сегодня</span><b>Загрузка…</b><small>${esc(address||"Адрес объекта не указан")}</small></div></section>`;
  if(w.error)return`<section class="oos-card oos-weather oos-weather-cloud"><div class="oos-weather-loading"><span>Погода сегодня</span><b>Нет данных</b><small>Не удалось получить погоду по адресу объекта</small></div></section>`;
  const kind=/ясно/i.test(w.text)?"sun":/гроз/i.test(w.text)?"storm":/снег/i.test(w.text)?"snow":/дожд|ливень|морось/i.test(w.text)?"rain":/туман/i.test(w.text)?"fog":/облач|пасмур/i.test(w.text)?"cloud":"sun";
  const wind=Number(w.wind)||0,windTone=wind>=15?" danger":wind>=10?" warn":"";
  return`<section class="oos-card oos-weather oos-weather-${kind}">
   <span class="oos-weather-orb orb-one"></span><span class="oos-weather-orb orb-two"></span>
   <div class="oos-weather-main">
    <div class="oos-weather-title"><span>Погода сегодня</span><small>${esc(w.place||"")}</small></div>
    <div class="oos-weather-current"><div class="oos-weather-icon"><i>${w.icon}</i></div><div class="oos-weather-temp"><b>${w.temp>0?"+":""}${w.temp}°</b><span>${esc(w.text)}</span></div></div>
   </div>
   <div class="oos-weather-meta">
    <span class="oos-weather-chip${windTone}"><small>Ветер</small><b>${esc(w.wind)} м/с</b></span>
    <span class="oos-weather-chip"><small>Осадки</small><b>${esc(w.precip)} мм</b></span>
   </div>
  </section>`;
 }
 async function renderOnce(){
  const oid=objectId();if(!oid)return true;
  const app=document.getElementById("app"),dashboard=app?.querySelector(".object-overview-dashboard");if(!app||!dashboard)return false;
  app.querySelector(".object-overview-top-stats")?.remove();
  const root=irProject.data.forObject(oid),[workTypes,marks,reports,object]=await Promise.all([root.section("work-types").list().catch(()=>[]),root.section("marks").list().catch(()=>[]),root.section("reports").list().catch(()=>[]),irProject.data.objects.get(oid).catch(()=>null)]);
  if(objectId()!==String(oid))return true;
  const pct=completion(workTypes,marks,reports),avg=averages(reports),wrap=document.createElement("div");wrap.className="object-overview-top-stats";
  const address=object?.address||"";wrap.innerHTML=`<section class="oos-card oos-progress"><div class="oos-copy"><span>Общий показатель</span><b>Выполнение по всем работам</b><small>Средняя готовность по видам работ</small></div>${ring(pct)}</section><section class="oos-card"><div class="oos-icon people">${peopleIcon}</div><div class="oos-copy"><span>Среднее количество людей</span><b class="oos-value">${avg.people} чел.</b><small>Работники: ${avg.workers} · Ответственные: ${avg.responsible}</small></div></section><section class="oos-card"><div class="oos-icon equipment">${equipmentIcon}</div><div class="oos-copy"><span>Среднее количество техники</span><b class="oos-value">${avg.equipment} ед.</b><small>Среднее по ${avg.days} ${avg.days===1?"отчёту":"отчётам"}</small></div></section>${weatherHtml(null,address)}`;
  dashboard.insertAdjacentElement("beforebegin",wrap);
  const weather=await loadWeather(address);if(objectId()===String(oid)&&wrap.isConnected){const card=wrap.querySelector(".oos-weather");if(card)card.outerHTML=weatherHtml(weather,address)}
  return true;
 }
 let token=0;
 function schedule(){const mine=++token;let tries=0;const run=async()=>{if(mine!==token)return;try{const done=await renderOnce();if(done)return}catch(e){console.error("object overview top stats",e)}if(++tries<30)setTimeout(run,120)};setTimeout(run,20)}
 window.addEventListener("hashchange",schedule);
 schedule();
})();
;

/* #38: src/deliveries-page.js */
"use strict";
(()=>{
 const workLabel=(v,context="base")=>window.irWorkNames?.format?.(v,context)||String(v??"");
 const arr=v=>Array.isArray(v)?v:[];
 const esc=v=>String(v??"").replace(/[&<>\"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
 const num=v=>{const n=Number(String(v??0).trim().replace(/\s/g,"").replace(",","."));return Number.isFinite(n)?n:0};
 const fmt=v=>{const n=num(v);return Number.isInteger(n)?String(n):String(Number(n.toFixed(4))).replace(".",",")};
 const norm=v=>String(v??"").trim().toLowerCase().replace(/\s+/g," ");
 const dmy=v=>{const p=String(v||"").slice(0,10).split("-");return p.length===3?`${p[2]}.${p[1]}.${p[0]}`:"—"};
 const record=r=>({id:String(r.id),record_type:r.record_type||"delivery",title:r.title||"",...(r.data||{})});
 const itemsOf=r=>{for(const k of ["items","marks","positions","rows"]){if(Array.isArray(r?.[k]))return r[k]}return[]};
 const svg=body=>`<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;
 const editIcon=svg('<path d="M4 20h4L19 9l-4-4L4 16v4Z"/><path d="m13.5 6.5 4 4"/>');
 const trashIcon=svg('<path d="M4 7h16M9 7V4h6v3M7 7l1 13h8l1-13M10 11v5M14 11v5"/>');
 window.irDeliveriesPage=async oid=>{
  const app=document.getElementById("app"),root=irProject.data.forObject(oid),api=root.section("deliveries"),wtApi=root.section("work-types"),marksApi=root.section("marks"),object=await irProject.data.objects.get(oid);if(!object){location.hash="/objects";return}
  let [raw,workRows,markRows]=await Promise.all([api.list().catch(()=>[]),wtApi.list().catch(()=>[]),marksApi.list().catch(()=>[])]),selectedId="";
  const canEdit=()=>window.irAccess?window.irAccess.canEdit("deliveries"):false;
  const rows=()=>raw.map(record).sort((a,b)=>String(b.date||b.delivery_date||"").localeCompare(String(a.date||a.delivery_date||""))||Number(b.id)-Number(a.id));
  const codeFull=x=>{const w=arr(workRows).find(r=>String(r.id)===String(x?.work_type_id||""));return[x?.project_code,x?.project_code_2||w?.data?.project_code_2].map(v=>String(v||"").trim()).filter(Boolean).join(" / ")};
  const workTypes=()=>arr(workRows).filter(r=>{const d=r.data||{},service=(d.accounting_type||"")==="service"||norm(d.unit)==="услуга";if(service||d.has_marks===false||d.work_category==="other")return false;if(d.has_marks===true||["installation","fabrication"].includes(d.work_category))return true;const id=String(r.id),name=norm(d.work_type||r.title||"");return name.includes("монтаж")||name.includes("изготов")||arr(markRows).some(m=>String(m.data?.work_type_id||"")===id)}).map(r=>{const d=r.data||{};return{id:String(r.id),name:d.work_type||r.title||"Без названия",code:d.project_code||"",unit:d.unit||""}});
  const serviceWorkIds=()=>new Set(arr(workRows).filter(r=>(r.data?.accounting_type||"")==="service"||norm(r.data?.unit)==="услуга").map(r=>String(r.id)));
  const isServiceItem=x=>x?.accounting_type==="service"||x?.is_service===true||norm(x?.unit)==="услуга"||serviceWorkIds().has(String(x?.work_type_id||""));
  const deliveryItems=r=>itemsOf(r).filter(x=>!isServiceItem(x));
  const marks=()=>arr(markRows).map(r=>({id:String(r.id),record_type:r.record_type||"item",title:r.title||"",...(r.data||{})}));
  const totalTonnage=()=>rows().reduce((s,x)=>s+num(x.total_tonnage??x.tonnage),0);
  const deliveredMap=excludeId=>{const map={};for(const r of rows()){if(excludeId&&String(r.id)===String(excludeId))continue;for(const x of deliveryItems(r)){const mid=String(x.mark_id||"");if(mid)map[mid]=(map[mid]||0)+num(x.qty??x.count??x.quantity)}}return map};
  const markState=(m,excludeId)=>{const total=num(m.qty??m.count),delivered=Math.min(total,deliveredMap(excludeId)[String(m.id)]||0),left=Math.max(0,total-delivered),uv=num(m.unit_volume??m.volume_one);return{total,delivered,left,uv}};
  const wtOptions=selected=>`<option value="">Выберите вид работы</option>${workTypes().map(w=>`<option value="${w.id}" ${String(selected||"")===w.id?"selected":""}>${esc(workLabel(w.name,"delivery"))}${w.code?` · ${esc(w.code)}`:""}</option>`).join("")}`;
  const positionRow=x=>`<div class="delivery-position-row" data-initial-mark="${esc(x?.mark_id||"")}"><label class="dp-work">Вид работы<select name="work_type_id">${wtOptions(x?.work_type_id)}</select></label><label class="dp-code">Шифр<input name="project_code" readonly value="${esc(x?.project_code||"")}" placeholder="—"></label><label class="dp-mark">Марка из ведомости<div class="mark-picker"><input name="mark_search" autocomplete="off" value="${esc(x?.mark?`${x.mark}${x.name?" — "+x.name:""}`:"")}" placeholder="Поиск по марке или наименованию…"><input type="hidden" name="mark_id" value="${esc(x?.mark_id||"")}"><div class="mark-results" hidden></div></div><div class="selected-mark-balance" hidden></div></label><label class="dp-qty">Количество<input name="qty" inputmode="decimal" value="${esc(x?.qty??x?.count??"")}" placeholder="0"></label><label class="dp-volume">Объём<input name="volume" readonly value="${esc(x?.volume??x?.total_volume??"")}" placeholder="0"></label><label class="dp-unit">Ед.<input name="unit" readonly value="${esc(x?.unit||"")}" placeholder="—"></label><button type="button" class="delivery-position-remove row-remove" title="Удалить позицию">×</button></div>`;
  const composition=r=>{const items=deliveryItems(r);if(!items.length)return'<span class="delivery-composition-empty">Позиции не указаны</span>';const map=new Map();for(const x of items){const key=[x.work_type_id||x.work_type||"",x.project_code||""].join("|");if(!map.has(key))map.set(key,{name:x.work_type||"Работа",code:codeFull(x),count:0});map.get(key).count++}const groups=[...map.values()];return `<div class="delivery-composition">${groups.slice(0,2).map(g=>`<div><b>${esc(workLabel(g.name,"delivery"))}</b><span>${esc(g.code||"Шифр не указан")} · ${g.count} поз.</span></div>`).join("")}${groups.length>2?`<small>+ ещё ${groups.length-2}</small>`:""}</div>`};
  function dialogHtml(){return canEdit()?`<dialog id="deliveryDialog" class="delivery-dialog"><form id="deliveryForm"><input type="hidden" name="id"><div class="delivery-form-head"><div><h2 id="deliveryFormTitle">Добавить накладную</h2><p>Данные накладной и фактически привезённые марки</p></div><button type="button" id="deliveryDialogX" class="delivery-dialog-x">×</button></div><div class="delivery-form-grid delivery-main-fields"><label>Номер накладной<input name="number" required placeholder="Например: 154"></label><label>Дата<input type="date" name="date" required></label><label>Машина №<input name="vehicle_number" placeholder="Например: 777 ABC 09"></label><label>ФИО водителя<input name="driver_name" placeholder="ФИО водителя"></label><label class="wide">Общий тоннаж<input name="total_tonnage" inputmode="decimal" required placeholder="0,000"><small>Общий вес по накладной, тн</small></label></div><section class="delivery-positions"><div class="delivery-positions-head"><div><h3>Марки по накладной</h3><p>Вид работы → шифр → марка → количество</p></div><button type="button" id="deliveryAddPosition">＋ Добавить марку</button></div><div id="deliveryPositionsList" class="delivery-positions-list"></div></section><div class="delivery-form-actions"><button type="button" id="deliveryCancel">Отмена</button><button type="submit" class="primary">Сохранить</button></div></form></dialog>`:""}
  function list(){
   selectedId="";const all=rows();
   const body=all.length?all.map(r=>`<div class="delivery-row" data-delivery-id="${esc(r.id)}"><div><span>№</span><b>${esc(r.number||r.delivery_number||r.id)}</b></div><div><span>Дата</span><b>${dmy(r.date||r.delivery_date)}</b></div><div class="delivery-row-composition"><span>Вид работы · Шифр · Марки</span>${composition(r)}</div><div><span>Машина №</span><b>${esc(r.vehicle_number||"—")}</b></div><div><span>Водитель</span><b>${esc(r.driver_name||"—")}</b></div><div class="delivery-tonnage"><span>Общий тоннаж</span><b>${fmt(r.total_tonnage??r.tonnage)} тн</b></div>${canEdit()?`<div class="delivery-actions report-actions"><button type="button" data-delivery-edit="${esc(r.id)}" title="Редактировать">${editIcon}</button><button type="button" data-delivery-delete="${esc(r.id)}" class="report-delete" title="Удалить">${trashIcon}</button></div>`:"<div></div>"}</div>`).join(""):'<div class="delivery-empty">Раздел Поставки пуст</div>';
   app.innerHTML=`<div class="deliveries-page"><div class="deliveries-head"><button class="back" id="deliveriesBack">← Назад</button><div><h1>Поставки</h1><p>${esc(object.name||"")}</p></div>${canEdit()?'<button class="delivery-add" id="deliveryAdd">＋ Добавить накладную</button>':""}</div><div class="delivery-summary"><div><span>Накладных</span><b>${all.length}</b></div><div><span>Общий тоннаж</span><b>${fmt(totalTonnage())} тн</b></div><div><span>Последняя поставка</span><b>${all.length?dmy(all[0].date||all[0].delivery_date):"—"}</b></div></div><div class="delivery-card"><div class="delivery-table-head"><span>Номер</span><span>Дата</span><span>Вид работы · Шифр · Марки</span><span>Машина №</span><span>Водитель</span><span>Тоннаж</span><span></span></div><div class="delivery-list">${body}</div></div>${dialogHtml()}</div>`;
   document.getElementById("deliveriesBack").onclick=()=>location.hash=`/objects/object/${oid}`;
   document.querySelectorAll("[data-delivery-id]").forEach(row=>row.onclick=e=>{if(e.target.closest(".delivery-actions"))return;detail(row.dataset.deliveryId)});
   if(canEdit())setupDialog();
  }
  function detail(id){
   selectedId=String(id);const r=rows().find(x=>String(x.id)===selectedId);if(!r)return list();const items=deliveryItems(r);
   const tableRows=items.length?items.map(x=>`<tr><td><b>${esc(workLabel(x.work_type||"Работа","delivery"))}</b></td><td>${esc(codeFull(x)||"—")}</td><td><b>${esc(x.mark||"—")}</b>${x.name?`<small>${esc(x.name)}</small>`:""}</td><td>${fmt(x.qty??x.count)}</td><td><b>${fmt(x.volume??x.total_volume)} ${esc(x.unit||"")}</b></td></tr>`).join(""):'<tr><td colspan="5" class="delivery-detail-empty">Позиции по маркам не указаны</td></tr>';
   app.innerHTML=`<div class="deliveries-page"><div class="deliveries-head"><button class="back" id="deliveryDetailBack">← К накладным</button><div><h1>Накладная №${esc(r.number||r.delivery_number||r.id)}</h1><p>${esc(object.name||"")}</p></div>${canEdit()?`<div class="delivery-detail-actions report-actions"><button id="deliveryDetailEdit" title="Редактировать">${editIcon}</button><button id="deliveryDetailDelete" class="report-delete" title="Удалить">${trashIcon}</button></div>`:""}</div><div class="delivery-detail-card"><div class="delivery-detail-title"><span>ПОСТАВКА</span><h2>Накладная №${esc(r.number||r.delivery_number||r.id)}</h2><p>от ${dmy(r.date||r.delivery_date)}</p></div><div class="delivery-detail-grid"><div><span>Номер накладной</span><b>${esc(r.number||r.delivery_number||r.id)}</b></div><div><span>Дата</span><b>${dmy(r.date||r.delivery_date)}</b></div><div><span>Машина №</span><b>${esc(r.vehicle_number||"—")}</b></div><div><span>ФИО водителя</span><b>${esc(r.driver_name||"—")}</b></div><div><span>Позиций</span><b>${items.length}</b></div><div class="accent"><span>Общий тоннаж</span><b>${fmt(r.total_tonnage??r.tonnage)} тн</b></div></div><section class="delivery-items-section"><div class="delivery-items-title"><h3>Марки по накладной</h3><span>${items.length} поз.</span></div><div class="delivery-items-table"><table><thead><tr><th>Вид работы</th><th>Шифр</th><th>Марка</th><th>Кол-во</th><th>Объём</th></tr></thead><tbody>${tableRows}</tbody></table></div></section></div>${dialogHtml()}</div>`;
   document.getElementById("deliveryDetailBack").onclick=list;
   if(canEdit()){setupDialog();document.getElementById("deliveryDetailEdit").onclick=()=>openDialog(r);document.getElementById("deliveryDetailDelete").onclick=()=>remove(r)}
  }
  function setupPositionRow(row,editId){
   const wt=row.querySelector('[name="work_type_id"]'),code=row.querySelector('[name="project_code"]'),unit=row.querySelector('[name="unit"]'),search=row.querySelector('[name="mark_search"]'),mid=row.querySelector('[name="mark_id"]'),qty=row.querySelector('[name="qty"]'),volume=row.querySelector('[name="volume"]'),box=row.querySelector('.mark-results'),balance=row.querySelector('.selected-mark-balance');let selected=marks().find(m=>String(m.id)===String(mid.value));
   const showBalance=()=>{if(!selected){balance.hidden=true;return}const s=markState(selected,editId);balance.innerHTML=`<span>Всего: <b>${fmt(s.total)}</b></span><span class="mounted">Завезено: <b>${fmt(s.delivered)}</b></span><span class="left">Осталось: <b>${fmt(s.left)}</b></span>`;balance.hidden=false;qty.max=String(s.left)};
   const calc=()=>{if(!selected){volume.value="0";return}const s=markState(selected,editId),q=Math.max(0,num(qty.value));if(q>s.left)qty.value=fmt(s.left);volume.value=fmt(num(qty.value)*s.uv)};
   const renderMarks=()=>{const wid=String(wt.value),q=search.value.trim().toLowerCase();if(!wid){box.innerHTML='<div class="mark-result-empty">Сначала выберите вид работы</div>';box.hidden=false;return}const list=marks().filter(m=>String(m.work_type_id||"")===wid&&(!q||`${m.mark||m.title||""} ${m.name||""}`.toLowerCase().includes(q))).sort((a,b)=>String(a.mark||a.title||"").localeCompare(String(b.mark||b.title||""),"ru",{numeric:true}));box.innerHTML=list.length?list.map(m=>{const s=markState(m,editId),done=s.left<=0;return `<button type="button" data-mid="${m.id}" class="${done?"mark-result-done":s.delivered>0?"mark-result-partial":"mark-result-left"}" ${done?'disabled title="Марка завезена полностью"':""}><b>${esc(m.mark||m.title||"—")}</b><span>${esc(m.name||"")}</span><i>Всего ${fmt(s.total)} · Завезено ${fmt(s.delivered)} · Ост. ${fmt(s.left)}</i></button>`}).join(""):'<div class="mark-result-empty">Марки не найдены</div>';box.hidden=false;box.querySelectorAll("button:not(:disabled)[data-mid]").forEach(b=>b.onclick=()=>{selected=marks().find(m=>String(m.id)===String(b.dataset.mid));mid.value=selected.id;search.value=`${selected.mark||selected.title||""}${selected.name?" — "+selected.name:""}`;box.hidden=true;showBalance();calc()})};
   wt.onchange=()=>{const w=workTypes().find(x=>x.id===String(wt.value));code.value=w?.code||"";unit.value=w?.unit||"";selected=null;mid.value="";search.value="";qty.value="";volume.value="";balance.hidden=true;box.hidden=true};
   search.onfocus=renderMarks;search.oninput=()=>{selected=null;mid.value="";balance.hidden=true;renderMarks()};qty.oninput=calc;row.querySelector('.delivery-position-remove').onclick=()=>row.remove();showBalance();calc();
  }
  function setupDialog(){
   const d=document.getElementById("deliveryDialog"),f=document.getElementById("deliveryForm"),listEl=document.getElementById("deliveryPositionsList");if(!d||!f||!listEl)return;
   document.getElementById("deliveryAdd")?.addEventListener("click",()=>openDialog());
   document.getElementById("deliveryDialogX").onclick=()=>d.close();document.getElementById("deliveryCancel").onclick=()=>d.close();
   document.getElementById("deliveryAddPosition").onclick=()=>{listEl.insertAdjacentHTML("beforeend",positionRow({}));setupPositionRow(listEl.lastElementChild,String(f.elements.id.value||""))};
   document.querySelectorAll("[data-delivery-edit]").forEach(b=>b.onclick=e=>{e.stopPropagation();openDialog(rows().find(x=>String(x.id)===String(b.dataset.deliveryEdit)))});
   document.querySelectorAll("[data-delivery-delete]").forEach(b=>b.onclick=e=>{e.stopPropagation();const r=rows().find(x=>String(x.id)===String(b.dataset.deliveryDelete));if(r)remove(r)});
   f.onsubmit=async e=>{e.preventDefault();const fd=new FormData(f),id=String(fd.get("id")||""),number=String(fd.get("number")||"").trim(),date=String(fd.get("date")||""),vehicle=String(fd.get("vehicle_number")||"").trim(),driver=String(fd.get("driver_name")||"").trim(),tonnage=num(fd.get("total_tonnage"));if(!number||!date)return;if(tonnage<0)return alert("Общий тоннаж не может быть отрицательным.");const items=[...f.querySelectorAll('.delivery-position-row')].map(row=>{const wid=String(row.querySelector('[name="work_type_id"]').value),w=workTypes().find(x=>x.id===wid),mid=String(row.querySelector('[name="mark_id"]').value),m=marks().find(x=>String(x.id)===mid),q=num(row.querySelector('[name="qty"]').value),uv=num(m?.unit_volume??m?.volume_one);return{work_type_id:wid,work_type:w?.name||"",project_code:w?.code||"",unit:w?.unit||m?.unit||"",mark_id:mid,mark:m?.mark||m?.title||"",name:m?.name||"",qty:q,unit_volume:uv,volume:q*uv}}).filter(x=>x.work_type_id&&x.mark_id&&x.qty>0);if(!items.length)return alert("Добавьте хотя бы одну марку в накладную.");const byMark={};for(const x of items)byMark[x.mark_id]=(byMark[x.mark_id]||0)+num(x.qty);for(const [mid,q] of Object.entries(byMark)){const m=marks().find(x=>String(x.id)===String(mid)),s=m?markState(m,id):null;if(s&&q>s.left+1e-9)return alert(`По марке ${m.mark||m.title||""} осталось ${fmt(s.left)}, а в накладной указано ${fmt(q)}.`)}const duplicate=rows().find(x=>String(x.id)!==id&&String(x.number||x.delivery_number||"").trim().toLowerCase()===number.toLowerCase());if(duplicate&&!await irConfirm(`Накладная №${number} уже существует. Всё равно сохранить?`))return;const payload={record_type:"delivery",title:`Накладная №${number}`,data:{number,date,vehicle_number:vehicle,driver_name:driver,total_tonnage:tonnage,items}};if(id)await api.update(id,payload);else await api.create(payload);raw=await api.list().catch(()=>raw);d.close();if(selectedId&&id===selectedId)detail(id);else list()};
  }
  function openDialog(r){
   const d=document.getElementById("deliveryDialog"),f=document.getElementById("deliveryForm"),listEl=document.getElementById("deliveryPositionsList");if(!d||!f||!listEl)return;f.reset();const editId=String(r?.id||"");f.elements.id.value=editId;f.elements.number.value=r?.number||r?.delivery_number||"";f.elements.date.value=String(r?.date||r?.delivery_date||"").slice(0,10);f.elements.vehicle_number.value=r?.vehicle_number||"";f.elements.driver_name.value=r?.driver_name||"";f.elements.total_tonnage.value=r?fmt(r.total_tonnage??r.tonnage):"";const items=deliveryItems(r||{});listEl.innerHTML=(items.length?items:[{}]).map(positionRow).join("");listEl.querySelectorAll('.delivery-position-row').forEach(row=>setupPositionRow(row,editId));document.getElementById("deliveryFormTitle").textContent=r?"Редактировать накладную":"Добавить накладную";d.showModal()
  }
  async function remove(r){if(!await irConfirm(`Удалить накладную №${r.number||r.delivery_number||r.id}?`))return;await api.remove(r.id);raw=await api.list().catch(()=>[]);list()}
  list();
 };
 const direct=location.hash.match(/^#?\/objects\/object\/(\d+)\/deliveries$/);if(direct)setTimeout(()=>window.irDeliveriesPage(direct[1]),0);
})();

;

/* #39: src/deliveries-route-v2.js */
"use strict";
(()=>{
 const workLabel=(v,context="base")=>window.irWorkNames?.format?.(v,context)||String(v??"");
 const base=window.irDeliveriesPage;if(typeof base!=="function")return;
 const PAGE_SIZE=15;
 const arr=v=>Array.isArray(v)?v:[];
 const esc=v=>String(v??"").replace(/[&<>\"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
 const num=v=>{const n=Number(String(v??0).trim().replace(/\s/g,"").replace(",","."));return Number.isFinite(n)?n:0};
 const fmt=v=>{const n=num(v);return Number.isInteger(n)?String(n):String(Number(n.toFixed(4))).replace(".",",")};
 const norm=v=>String(v??"").trim().toLowerCase().replace(/\s+/g," ");
 const record=r=>({id:String(r.id),record_type:r.record_type||"delivery",title:r.title||"",...(r.data||{})});
 const itemsOf=r=>{for(const k of ["items","marks","positions","rows"]){if(Array.isArray(r?.[k]))return r[k]}return[]};
 const normUnit=u=>{const s=String(u||"").trim().toLowerCase().replace(/²/g,"2").replace(/³/g,"3").replace(/\s/g,"");if(["т","тн","tn","ton","tons"].includes(s))return"тн";if(["м2","m2"].includes(s))return"м2";if(["м3","m3"].includes(s))return"м3";return s||"ед."};
 const serviceIdsFromRows=rows=>new Set(arr(rows).filter(r=>(r.data?.accounting_type||"")==="service"||norm(r.data?.unit)==="услуга").map(r=>String(r.id)));
 const isServiceItem=(x,ids)=>x?.accounting_type==="service"||x?.is_service===true||norm(x?.unit)==="услуга"||ids?.has(String(x?.work_type_id||""));
 const visibleItems=(r,ids)=>itemsOf(r).filter(x=>!isServiceItem(x,ids));
 const baseHash=oid=>`/objects/object/${oid}/deliveries`;
 const detailHash=(oid,id)=>`${baseHash(oid)}?id=${encodeURIComponent(id)}`;
 const newHash=oid=>`${baseHash(oid)}?mode=new`;
 const editHash=(oid,id)=>`${baseHash(oid)}?mode=edit&id=${encodeURIComponent(id)}`;
 const pageHash=(oid,page)=>page>1?`${baseHash(oid)}?page=${page}`:baseHash(oid);
 const copyIcon=`<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="9" width="10" height="10" rx="2"></rect><path d="M15 9V7a2 2 0 0 0-2-2H7a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h2"></path></svg>`;
 function syncBodyClass(){document.body.classList.toggle("ir-delivery-form-route",/^#?\/objects\/object\/\d+\/deliveries\?(?=[^#]*mode=(?:new|edit))/.test(location.hash))}
 window.addEventListener("hashchange",syncBodyClass);syncBodyClass();
 function replaceButton(el,handler){if(!el)return null;const clone=el.cloneNode(true);el.replaceWith(clone);clone.onclick=e=>{e.preventDefault();e.stopPropagation();handler(e)};return clone}
 // второй шифр вида работ рядом с первым (инженер 02.12.2026 «вторые шифры пиши если есть везде»)
 let CODE2=new Map();const setCode2=rows=>{CODE2=new Map((Array.isArray(rows)?rows:[]).map(r=>[String(r.id),String(r.data?.project_code_2||"").trim()]))};
 const withCode2=x=>[x.project_code,x.project_code_2||CODE2.get(String(x.work_type_id||""))].map(v=>String(v||"").trim()).filter(Boolean).join(" / ");
 function workGroups(r,serviceIds){const map=new Map();for(const x of visibleItems(r,serviceIds)){const key=`${x.work_type_id||x.work_type||""}|${x.project_code||""}`;if(!map.has(key))map.set(key,{name:x.work_type||"Работа",code:withCode2(x),count:0});map.get(key).count++}return[...map.values()]}
 function volumeTotals(r,serviceIds){const totals={};for(const x of visibleItems(r,serviceIds)){const u=normUnit(x.unit),v=num(x.volume??x.total_volume??(num(x.qty??x.count)*num(x.unit_volume??x.volume_one)));totals[u]=(totals[u]||0)+v}if(!Object.keys(totals).length&&!itemsOf(r).length&&r?.totals_by_unit&&typeof r.totals_by_unit==="object")for(const [u,v] of Object.entries(r.totals_by_unit))totals[normUnit(u)]=(totals[normUnit(u)]||0)+num(v);return totals}
 // итоги с разделением разрядов: 12 345,678 тн (инженер 02.12.2026)
 const fmtG=v=>{const t=fmt(v),[i,d]=t.split(",");return i.replace(/\B(?=(\d{3})+(?!\d))/g,"\u00a0")+(d?","+d:"")};
 function totalsText(totals){const parts=Object.entries(totals).filter(([,v])=>Math.abs(num(v))>1e-9).map(([u,v])=>`${fmtG(v)} ${u}`);return parts.length?parts.join(" · "):"0"}
 function patchList(oid,records,serviceIds){
  const byId=new Map(records.map(r=>[String(r.id),r]));
  const head=document.querySelector(".delivery-table-head span:nth-child(3)");if(head)head.textContent="Наименование работы · Шифр · Позиций";
  const volumeHead=document.querySelector(".delivery-table-head span:nth-child(6)");if(volumeHead)volumeHead.textContent="Объём";
  document.querySelectorAll(".delivery-row[data-delivery-id]").forEach(row=>{
   const r=byId.get(String(row.dataset.deliveryId));if(!r)return;
   const cell=row.querySelector(".delivery-row-composition");if(cell){const groups=workGroups(r,serviceIds);cell.innerHTML=`<span>Наименование работы · Шифр · Позиций</span>${groups.length?`<div class="delivery-composition">${groups.map(g=>`<div><b>${esc(workLabel(g.name,"delivery"))}</b><span>${esc(g.code||"Шифр не указан")} · ${g.count} поз.</span></div>`).join("")}</div>`:'<span class="delivery-composition-empty">Позиции не указаны</span>'}`}
   const total=row.querySelector(".delivery-tonnage b");if(total)total.textContent=totalsText(volumeTotals(r,serviceIds));
  });
  replaceButton(document.getElementById("deliveryAdd"),()=>location.hash=newHash(oid));
  document.querySelectorAll("[data-delivery-edit]").forEach(btn=>replaceButton(btn,()=>location.hash=editHash(oid,btn.dataset.deliveryEdit)));
 }
 function wireDetail(oid,id,r,serviceIds){
  const back=document.getElementById("deliveryDetailBack");if(back)back.onclick=()=>location.hash=baseHash(oid);
  replaceButton(document.getElementById("deliveryDetailEdit"),()=>location.hash=editHash(oid,id));
  const grid=document.querySelector(".delivery-detail-grid");if(grid){const accent=grid.querySelector(".accent");if(accent){const s=accent.querySelector("span"),b=accent.querySelector("b");if(s)s.textContent="Общий объём";if(b)b.textContent=totalsText(volumeTotals(r,serviceIds))}}
 }
 function paginate(oid,page){
  const list=document.querySelector(".delivery-list");if(!list)return;
  const rows=[...list.querySelectorAll(".delivery-row")];if(!rows.length)return;
  const totalPages=Math.max(1,Math.ceil(rows.length/PAGE_SIZE)),current=Math.max(1,Math.min(totalPages,Number(page)||1));
  rows.forEach((row,i)=>{row.hidden=i<(current-1)*PAGE_SIZE||i>=current*PAGE_SIZE;row.addEventListener("click",e=>{if(e.target.closest(".delivery-actions"))return;e.preventDefault();e.stopImmediatePropagation();location.hash=detailHash(oid,row.dataset.deliveryId)},true)});
  document.querySelector(".delivery-pagination")?.remove();if(totalPages<=1)return;
  const wrap=document.createElement("div");wrap.className="delivery-pagination";const nums=Array.from({length:totalPages},(_,i)=>i+1);
  wrap.innerHTML=`<div class="delivery-pagination-info">Показано ${Math.min((current-1)*PAGE_SIZE+1,rows.length)}–${Math.min(current*PAGE_SIZE,rows.length)} из ${rows.length}</div><div class="delivery-pagination-buttons"><button type="button" data-page="${current-1}" ${current<=1?"disabled":""}>‹</button>${nums.map(n=>`<button type="button" data-page="${n}" class="${n===current?"active":""}">${n}</button>`).join("")}<button type="button" data-page="${current+1}" ${current>=totalPages?"disabled":""}>›</button></div>`;
  document.querySelector(".delivery-card")?.insertAdjacentElement("afterend",wrap);wrap.querySelectorAll("button[data-page]").forEach(b=>b.onclick=()=>{const p=Number(b.dataset.page);if(p>=1&&p<=totalPages)location.hash=pageHash(oid,p)})
 }
 async function renderForm(oid,route){
  document.body.classList.add("ir-delivery-form-route");
  const app=document.getElementById("app"),root=irProject.data.forObject(oid),api=root.section("deliveries"),wtApi=root.section("work-types"),marksApi=root.section("marks"),object=await irProject.data.objects.get(oid);if(!object){location.hash="/objects";return}
  const [raw,workRows,markRows]=await Promise.all([api.list().catch(()=>[]),wtApi.list().catch(()=>[]),marksApi.list().catch(()=>[])]),records=raw.map(record),editing=route.mode==="edit",editId=editing?String(route.deliveryId||""):"",current=editing?records.find(x=>String(x.id)===editId):null;
  if(editing&&!current){location.hash=baseHash(oid);return}
  const canEdit=()=>window.irAccess?window.irAccess.canEdit("deliveries"):false;if(!canEdit()){location.hash=editing?detailHash(oid,editId):baseHash(oid);return}
  const serviceWorkIds=serviceIdsFromRows(workRows);
  const workTypes=()=>arr(workRows).filter(r=>{const d=r.data||{},service=(d.accounting_type||"")==="service"||norm(d.unit)==="услуга";if(service||d.has_marks===false||d.work_category==="other")return false;if(d.has_marks===true||["installation","fabrication"].includes(d.work_category))return true;const id=String(r.id),name=norm(d.work_type||r.title||"");return name.includes("монтаж")||name.includes("изготов")||arr(markRows).some(m=>String(m.data?.work_type_id||"")===id)}).map(r=>{const d=r.data||{};return{id:String(r.id),name:d.work_type||r.title||"Без названия",code:d.project_code||"",code2:String(d.project_code_2||"").trim(),unit:normUnit(d.unit||"")}});
  // второй шифр в списке «Вид работы» и в поле «Шифр» (инженер 03.12.2026 «где второй шифр?»)
  const fullCode=w=>[w?.code,w?.code2].map(v=>String(v||"").trim()).filter(Boolean).join(" / ");setCode2(workRows);
  const marks=()=>arr(markRows).map(r=>({id:String(r.id),record_type:r.record_type||"item",title:r.title||"",...(r.data||{})}));
  const deliveredMap=excludeId=>{const map={};for(const r of records){if(excludeId&&String(r.id)===String(excludeId))continue;for(const x of visibleItems(r,serviceWorkIds)){const mid=String(x.mark_id||"");if(mid)map[mid]=(map[mid]||0)+num(x.qty??x.count??x.quantity)}}return map};
  const delivered=deliveredMap(editId);
  const baseState=m=>{const total=num(m.qty??m.count),done=Math.min(total,delivered[String(m.id)]||0),uv=num(m.unit_volume??m.volume_one);return{total,done,left:Math.max(0,total-done),uv}};
  const wtOptions=selected=>`<option value="">Выберите вид работы</option>${workTypes().map(w=>`<option value="${w.id}" ${String(selected||"")===w.id?"selected":""}>${esc(workLabel(w.name,"delivery"))}${fullCode(w)?` · ${esc(fullCode(w))}`:""}</option>`).join("")}`;
  const positionRow=x=>`<div class="delivery-form-position"><label class="dfp-work">Вид работы<select name="work_type_id">${wtOptions(x?.work_type_id)}</select></label><label class="dfp-code">Шифр<input name="project_code" readonly value="${esc((()=>{const w=workTypes().find(t=>t.id===String(x?.work_type_id||""));return w?fullCode(w):withCode2(x||{})})())}" placeholder="—"></label><label class="dfp-mark">Марка из ведомости<div class="mark-picker"><input name="mark_search" autocomplete="off" value="${esc(x?.mark?`${x.mark}${x.name?" — "+x.name:""}`:"")}" placeholder="Поиск по марке или наименованию…"><input type="hidden" name="mark_id" value="${esc(x?.mark_id||"")}"><div class="mark-results" hidden></div></div><div class="selected-mark-balance" hidden></div></label><label class="dfp-qty">Количество<input name="qty" inputmode="decimal" value="${esc(x?.qty??x?.count??"")}" placeholder="0"></label><label class="dfp-volume">Объём<input name="volume" readonly value="${esc(x?.volume??x?.total_volume??"")}" placeholder="0"></label><label class="dfp-unit">Ед.<input name="unit" readonly value="${esc(normUnit(x?.unit||""))}" placeholder="—"></label><button type="button" class="delivery-form-copy" title="Копировать позицию">${copyIcon}</button><button type="button" class="row-remove delivery-form-remove" title="Удалить позицию">×</button></div>`;
  const initial=editing?visibleItems(current,serviceWorkIds):[];
  app.innerHTML=`<div class="delivery-form-page"><div class="delivery-form-page-head"><button class="back" id="deliveryFormBack">← К накладным</button><div><h1>${editing?`Редактирование накладной №${esc(current.number||current.delivery_number||current.id)}`:"Новая накладная"}</h1><p>${esc(object.name||"")}</p></div><button class="delivery-form-save-top" form="deliveryStandaloneForm">${editing?"Сохранить изменения":"Сохранить накладную"}</button></div><form id="deliveryStandaloneForm" class="delivery-standalone-form"><section class="delivery-form-section"><div class="delivery-form-section-head"><span>01</span><div><h2>Данные накладной</h2><p>Номер, дата и транспорт</p></div></div><div class="delivery-form-section-body delivery-form-main-grid"><label>Номер накладной<input name="number" required value="${esc(current?.number||current?.delivery_number||"")}" placeholder="Например: 154"></label><label>Дата<input type="date" name="date" required value="${esc(String(current?.date||current?.delivery_date||"").slice(0,10))}"></label><label>Машина №<input name="vehicle_number" value="${esc(current?.vehicle_number||"")}" placeholder="Например: 777 ABC 09"></label><label>ФИО водителя<input name="driver_name" value="${esc(current?.driver_name||"")}" placeholder="ФИО водителя"></label><label>Общий объём<input id="deliveryAutoTotal" readonly value=""><small>Рассчитывается автоматически по выбранным маркам</small></label></div></section><section class="delivery-form-section"><div class="delivery-form-section-head"><span>02</span><div><h2>Марки по накладной</h2><p>Вид работы → шифр → марка → количество</p></div><button type="button" class="delivery-form-add-position" id="deliveryFormAddPosition">＋ Добавить марку</button></div><div class="delivery-form-section-body"><div id="deliveryFormPositions" class="delivery-form-positions">${(initial.length?initial:[{}]).map(positionRow).join("")}</div></div></section><div class="delivery-form-bottom"><div class="delivery-form-grand" id="deliveryFormGrand"><span>Итого объём</span><b>0</b><small></small></div><button type="button" id="deliveryFormCancel">Отмена</button><button type="submit" class="delivery-form-save">${editing?"Сохранить изменения":"Сохранить накладную"}</button></div></form></div>`;
  const list=document.getElementById("deliveryFormPositions"),form=document.getElementById("deliveryStandaloneForm"),totalField=document.getElementById("deliveryAutoTotal");
  const rowQtyForMark=(mid,except)=>[...list.querySelectorAll(".delivery-form-position")].reduce((s,r)=>r===except||String(r.querySelector('[name="mark_id"]')?.value||"")!==String(mid)?s:s+num(r.querySelector('[name="qty"]')?.value),0);
  const stateFor=(m,row)=>{const s=baseState(m);return{...s,left:Math.max(0,s.left-rowQtyForMark(m.id,row))}};
  const currentTotals=()=>{const totals={};for(const row of list.querySelectorAll(".delivery-form-position")){const u=normUnit(row.querySelector('[name="unit"]')?.value),v=num(row.querySelector('[name="volume"]')?.value);if(v>0)totals[u]=(totals[u]||0)+v}return totals};
  // «Итого объём» внизу формы рядом с «Сохранить» — добавление и редактирование (инженер 03.12.2026)
  const updateTotal=()=>{const text=totalsText(currentTotals());totalField.value=text;const g=document.getElementById("deliveryFormGrand");if(!g)return;let n=0,q=0;for(const row of list.querySelectorAll(".delivery-form-position")){if(row.querySelector('[name="mark_id"]')?.value&&num(row.querySelector('[name="qty"]')?.value)>0){n++;q+=num(row.querySelector('[name="qty"]')?.value)}}g.querySelector("b").textContent=text;g.querySelector("small").textContent=n?`${n} поз. · ${fmtG(q)} шт.`:"марки не выбраны"};
  const rowData=row=>({work_type_id:row.querySelector('[name="work_type_id"]')?.value||"",project_code:row.querySelector('[name="project_code"]')?.value||"",mark_id:row.querySelector('[name="mark_id"]')?.value||"",mark:(()=>{const mid=row.querySelector('[name="mark_id"]')?.value,m=marks().find(x=>String(x.id)===String(mid));return m?.mark||m?.title||""})(),name:(()=>{const mid=row.querySelector('[name="mark_id"]')?.value,m=marks().find(x=>String(x.id)===String(mid));return m?.name||""})(),qty:row.querySelector('[name="qty"]')?.value||"",volume:row.querySelector('[name="volume"]')?.value||"",unit:row.querySelector('[name="unit"]')?.value||""});
  const appendRow=data=>{const host=document.createElement("div");host.innerHTML=positionRow(data||{});const row=host.firstElementChild;list.appendChild(row);setupRow(row);updateTotal();return row};
  const setupRow=row=>{
   const wt=row.querySelector('[name="work_type_id"]'),code=row.querySelector('[name="project_code"]'),unit=row.querySelector('[name="unit"]'),search=row.querySelector('[name="mark_search"]'),mid=row.querySelector('[name="mark_id"]'),qty=row.querySelector('[name="qty"]'),volume=row.querySelector('[name="volume"]'),box=row.querySelector('.mark-results'),balance=row.querySelector('.selected-mark-balance');let selected=marks().find(m=>String(m.id)===String(mid.value));
   const showBalance=()=>{if(!selected){balance.hidden=true;return}const s=stateFor(selected,row);balance.innerHTML=`<span>Всего: <b>${fmt(s.total)}</b></span><span class="mounted">Завезено: <b>${fmt(s.done)}</b></span><span class="left">Доступно: <b>${fmt(s.left)}</b></span>`;balance.hidden=false};
   const calc=()=>{if(!selected){volume.value="0";updateTotal();return}const s=stateFor(selected,row);let q=Math.max(0,num(qty.value));if(q>s.left){q=s.left;qty.value=fmt(q)}volume.value=fmt(q*s.uv);showBalance();updateTotal()};
   const renderMarks=()=>{const wid=String(wt.value),q=search.value.trim().toLowerCase();if(!wid){box.innerHTML='<div class="mark-result-empty">Сначала выберите вид работы</div>';box.hidden=false;return}const found=marks().filter(m=>String(m.work_type_id||"")===wid&&(!q||`${m.mark||m.title||""} ${m.name||""}`.toLowerCase().includes(q))).sort((a,b)=>String(a.mark||a.title||"").localeCompare(String(b.mark||b.title||""),"ru",{numeric:true}));box.innerHTML=found.length?found.map(m=>{const s=stateFor(m,row),done=s.left<=0;return `<button type="button" data-mid="${esc(m.id)}" class="${done?"mark-result-done":s.done>0?"mark-result-partial":"mark-result-left"}" ${done?'disabled title="Марка завезена полностью"':""}><b>${esc(m.mark||m.title||"—")}</b><span>${esc(m.name||"")}</span><i>Всего ${fmt(s.total)} · Завезено ${fmt(s.done)} · Доступно ${fmt(s.left)} · ${fmt(s.uv)} ${esc(normUnit(m.unit||unit.value||""))}</i></button>`}).join(""):'<div class="mark-result-empty">Марки не найдены</div>';box.hidden=false;box.querySelectorAll("button:not(:disabled)[data-mid]").forEach(b=>b.onclick=()=>{selected=marks().find(m=>String(m.id)===String(b.dataset.mid));mid.value=selected?.id||"";search.value=selected?`${selected.mark||selected.title||""}${selected.name?" — "+selected.name:""}`:"";const w=workTypes().find(x=>x.id===String(wt.value));unit.value=normUnit(selected?.unit||w?.unit||"");box.hidden=true;showBalance();calc()})};
   wt.onchange=()=>{const w=workTypes().find(x=>x.id===String(wt.value));code.value=fullCode(w);unit.value=w?.unit||"";selected=null;mid.value="";search.value="";qty.value="";volume.value="";balance.hidden=true;box.hidden=true;updateTotal()};
   search.onfocus=renderMarks;search.oninput=()=>{selected=null;mid.value="";balance.hidden=true;renderMarks();updateTotal()};qty.oninput=calc;
   row.querySelector(".delivery-form-copy").onclick=()=>appendRow(rowData(row));
   row.querySelector(".delivery-form-remove").onclick=()=>{if(list.children.length===1){wt.value="";wt.onchange();return}row.remove();[...list.children].forEach(r=>{const q=r.querySelector('[name="qty"]');if(q)q.dispatchEvent(new Event("input"))});updateTotal()};
   showBalance();calc();
  };
  [...list.children].forEach(setupRow);updateTotal();
  document.getElementById("deliveryFormAddPosition").onclick=()=>appendRow({});
  const back=()=>location.hash=editing?detailHash(oid,editId):baseHash(oid);document.getElementById("deliveryFormBack").onclick=back;document.getElementById("deliveryFormCancel").onclick=back;
  form.onsubmit=async e=>{
   e.preventDefault();const fd=new FormData(form),number=String(fd.get("number")||"").trim(),date=String(fd.get("date")||""),vehicle=String(fd.get("vehicle_number")||"").trim(),driver=String(fd.get("driver_name")||"").trim();if(!number||!date)return;
   const duplicate=records.find(x=>String(x.id)!==editId&&String(x.number||x.delivery_number||"").trim().toLowerCase()===number.toLowerCase());if(duplicate&&!await irConfirm(`Накладная №${number} уже существует. Всё равно сохранить?`))return;
   const items=[...list.querySelectorAll(".delivery-form-position")].map(row=>{const wid=String(row.querySelector('[name="work_type_id"]').value),w=workTypes().find(x=>x.id===wid),mid=String(row.querySelector('[name="mark_id"]').value),m=marks().find(x=>String(x.id)===mid),q=num(row.querySelector('[name="qty"]').value),uv=num(m?.unit_volume??m?.volume_one),unit=normUnit(m?.unit||w?.unit||row.querySelector('[name="unit"]').value);return{work_type_id:wid,work_type:w?.name||"",project_code:w?.code||"",project_code_2:w?.code2||"",unit,mark_id:mid,mark:m?.mark||m?.title||"",name:m?.name||"",qty:q,unit_volume:uv,volume:q*uv}}).filter(x=>x.work_type_id&&x.mark_id&&x.qty>0);
   if(!items.length)return alert("Добавьте хотя бы одну марку в накладную.");
   const byMark={};for(const x of items)byMark[x.mark_id]=(byMark[x.mark_id]||0)+num(x.qty);for(const [mid,q] of Object.entries(byMark)){const m=marks().find(x=>String(x.id)===String(mid));if(m&&q>baseState(m).left+1e-9)return alert(`Количество по марке ${m.mark||m.title||mid} превышает доступный остаток.`)}
   const totals={};for(const x of items)totals[x.unit]=(totals[x.unit]||0)+num(x.volume);const keys=Object.keys(totals),payload={record_type:"delivery",title:`Накладная №${number}`,data:{number,date,vehicle_number:vehicle,driver_name:driver,items,totals_by_unit:totals,total_tonnage:num(totals["тн"]),total_volume:keys.length===1?num(totals[keys[0]]):0,total_unit:keys.length===1?keys[0]:""}};
   let saved;if(editing){saved=await api.update(editId,payload);location.hash=detailHash(oid,editId)}else{saved=await api.create(payload);location.hash=detailHash(oid,saved?.id||"")}
  };
 }
 window.irDeliveriesPage=async(oid,route={})=>{
  if(route.mode==="new"||route.mode==="edit")return renderForm(oid,route);
  document.body.classList.remove("ir-delivery-form-route");
  const root=irProject.data.forObject(oid),api=root.section("deliveries"),[deliveryRows,workRows]=await Promise.all([api.list().catch(()=>[]),root.section("work-types").list().catch(()=>[])]),records=deliveryRows.map(record),serviceIds=serviceIdsFromRows(workRows);setCode2(workRows);
  await base(oid);
  const id=String(route.deliveryId||"");if(id){const row=[...document.querySelectorAll(".delivery-row[data-delivery-id]")].find(x=>String(x.dataset.deliveryId)===id);if(!row){location.hash=baseHash(oid);return}row.click();wireDetail(oid,id,records.find(r=>String(r.id)===id),serviceIds);return}
  patchList(oid,records,serviceIds);paginate(oid,route.page||1);
 };
})();

;

/* #40: src/deliveries-filters.js */
"use strict";
(()=>{
 const arr=v=>Array.isArray(v)?v:[];
 const norm=v=>String(v??"").trim().toLowerCase().replace(/ё/g,"е").replace(/\s+/g," ");
 const esc=v=>String(v??"").replace(/[&<>\"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
 const itemsOf=r=>{for(const k of ["items","marks","positions","rows"]){if(Array.isArray(r?.[k]))return r[k]}return[]};
 const rec=r=>({id:String(r.id),title:r.title||"",...(r.data||{})});
 const states=window.irDeliveryFiltersState||(window.irDeliveryFiltersState=new Map());
 let token=0;
 function route(){
  const m=location.hash.match(/^#?\/objects\/object\/(\d+)\/deliveries(?:\?([^#]*))?$/);if(!m)return null;
  const p=new URLSearchParams(m[2]||"");if(p.get("mode")||p.get("id"))return null;
  return{oid:m[1]};
 }
 function resolveItem(item,typesById){
  const wt=typesById.get(String(item.work_type_id||""));
  return{
   work:item.work_type||item.type||wt?.name||"",
   code:item.project_code||item.code||wt?.code||"",
   code2:String(item.project_code_2||wt?.code2||"").trim(),
   mark:item.mark||item.title||"",
   name:item.name||item.mark_name||item.item_name||""
  };
 }
 async function build(){
  const r=route();if(!r)return true;
  const card=document.querySelector(".delivery-card"),summary=document.querySelector(".delivery-summary");
  if(!card||!summary)return false;
  document.querySelector(".delivery-filters")?.remove();
  document.querySelector(".delivery-filter-empty")?.remove();
  const root=irProject.data.forObject(r.oid);
  const [rawDeliveries,rawTypes]=await Promise.all([
   root.section("deliveries").list().catch(()=>[]),
   root.section("work-types").list().catch(()=>[])
  ]);
  if(!route()||route().oid!==r.oid)return true;
  const deliveries=rawDeliveries.map(rec);
  const types=rawTypes.map(x=>({id:String(x.id),name:x.data?.work_type||x.title||"",code:x.data?.project_code||"",code2:String(x.data?.project_code_2||"").trim()}));
  const byTypeId=new Map(types.map(x=>[x.id,x]));
  const byDeliveryId=new Map(deliveries.map(x=>[x.id,x]));
  const worksMap=new Map(),codesByWork=new Map(),allCodes=new Map();
  for(const d of deliveries)for(const raw of itemsOf(d)){
   const x=resolveItem(raw,byTypeId),wk=norm(x.work),ck=norm(x.code);
   if(wk&&!worksMap.has(wk))worksMap.set(wk,x.work);
   if(ck&&!allCodes.has(ck))allCodes.set(ck,x.code+(x.code2?" / "+x.code2:""));
   if(wk&&ck){if(!codesByWork.has(wk))codesByWork.set(wk,new Map());if(!codesByWork.get(wk).has(ck))codesByWork.get(wk).set(ck,x.code+(x.code2?" / "+x.code2:""))}
  }
  let state=states.get(String(r.oid));if(!state){state={q:"",work:"",code:""};states.set(String(r.oid),state)}
  const workOptions=[...worksMap.entries()].sort((a,b)=>a[1].localeCompare(b[1],"ru",{numeric:true}));
  const toolbar=document.createElement("div");toolbar.className="delivery-filters";
  toolbar.innerHTML=`<div class="delivery-filter-search"><span class="delivery-filter-search-icon">⌕</span><input type="search" id="deliveryFilterQuery" placeholder="Поиск: № накладной, марка или наименование марки" value="${esc(state.q)}"></div><select id="deliveryFilterWork"><option value="">Все виды работ</option>${workOptions.map(([v,t])=>`<option value="${esc(v)}" ${state.work===v?"selected":""}>${esc(t)}</option>`).join("")}</select><select id="deliveryFilterCode"><option value="">Все шифры</option></select><button type="button" id="deliveryFilterReset">Сбросить</button><div class="delivery-filter-count" id="deliveryFilterCount"></div>`;
  summary.insertAdjacentElement("afterend",toolbar);
  const qEl=toolbar.querySelector("#deliveryFilterQuery"),workEl=toolbar.querySelector("#deliveryFilterWork"),codeEl=toolbar.querySelector("#deliveryFilterCode"),resetEl=toolbar.querySelector("#deliveryFilterReset"),countEl=toolbar.querySelector("#deliveryFilterCount");
  function fillCodes(){
   const source=state.work?(codesByWork.get(state.work)||new Map()):allCodes;
   const opts=[...source.entries()].sort((a,b)=>a[1].localeCompare(b[1],"ru",{numeric:true}));
   if(state.code&&!source.has(state.code))state.code="";
   codeEl.innerHTML=`<option value="">Все шифры</option>${opts.map(([v,t])=>`<option value="${esc(v)}" ${state.code===v?"selected":""}>${esc(t)}</option>`).join("")}`;
  }
  function matches(d){
   const q=norm(state.q),number=norm(d.number||d.delivery_number||d.title||d.id),items=itemsOf(d).map(x=>resolveItem(x,byTypeId));
   const searchOk=!q||number.includes(q)||items.some(x=>norm(x.mark).includes(q)||norm(x.name).includes(q));
   if(!searchOk)return false;
   if(!state.work&&!state.code)return true;
   return items.some(x=>(!state.work||norm(x.work)===state.work)&&(!state.code||norm(x.code)===state.code));
  }
  function apply(resetPage=false){
   let found=0;const rows=[...document.querySelectorAll(".delivery-list .delivery-row[data-delivery-id]")];
   for(const row of rows){const d=byDeliveryId.get(String(row.dataset.deliveryId)),ok=!!d&&matches(d);row.dataset.filterMatch=ok?"1":"0";if(ok)found++}
   countEl.textContent=`Найдено: ${found} из ${deliveries.length}`;
   document.querySelector(".delivery-filter-empty")?.remove();
   if(!found){const empty=document.createElement("div");empty.className="delivery-filter-empty";empty.textContent="По заданным условиям накладные не найдены";card.insertAdjacentElement("afterend",empty)}
   if(resetPage){const base=`/objects/object/${r.oid}/deliveries`;if(location.hash.replace(/^#/,"")!==base)history.replaceState(null,"",`#${base}`)}
   window.dispatchEvent(new CustomEvent("deliveries-filter-change",{detail:{oid:r.oid,found}}));
  }
  let timer=0;qEl.addEventListener("input",()=>{state.q=qEl.value;clearTimeout(timer);timer=setTimeout(()=>apply(true),120)});
  workEl.addEventListener("change",()=>{state.work=workEl.value;state.code="";fillCodes();apply(true)});
  codeEl.addEventListener("change",()=>{state.code=codeEl.value;apply(true)});
  resetEl.addEventListener("click",()=>{state.q="";state.work="";state.code="";qEl.value="";workEl.value="";fillCodes();apply(true);qEl.focus()});
  fillCodes();apply(false);return true;
 }
 function schedule(){const mine=++token;let tries=0;const run=async()=>{if(mine!==token)return;try{if(await build())return}catch(e){console.error("deliveries filters",e)}if(++tries<40)setTimeout(run,100)};setTimeout(run,30)}
 window.addEventListener("hashchange",schedule);
 setInterval(()=>{if(route()&&!document.querySelector(".delivery-filters")&&document.querySelector(".delivery-card"))schedule()},350);
 schedule();
})();

;

;
/* #41: src/deliveries-pagination-fix.js */
"use strict";
(()=>{
 const PAGE_SIZE=15;
 let token=0,lastSig="";
 const route=()=>{
  const m=location.hash.match(/^#?\/objects\/object\/(\d+)\/deliveries(?:\?([^#]*))?$/);
  if(!m)return null;
  const params=new URLSearchParams(m[2]||"");
  if(params.get("mode")||params.get("id"))return null;
  return{oid:m[1],page:Math.max(1,Number(params.get("page"))||1)};
 };
 const hashFor=(oid,page)=>page>1?`/objects/object/${oid}/deliveries?page=${page}`:`/objects/object/${oid}/deliveries`;
 function apply(){
  const r=route();if(!r)return false;
  const list=document.querySelector(".delivery-list");
  if(!list)return false;
  const allRows=[...list.querySelectorAll(".delivery-row[data-delivery-id]")];
  if(!allRows.length){document.querySelectorAll(".delivery-pagination").forEach(x=>x.remove());return true}
  const rows=allRows.filter(row=>row.dataset.filterMatch!=="0");
  allRows.filter(row=>row.dataset.filterMatch==="0").forEach(row=>{row.hidden=true;row.style.display="none"});
  document.querySelectorAll(".delivery-pagination").forEach(x=>x.remove());
  if(!rows.length)return true;
  const totalPages=Math.max(1,Math.ceil(rows.length/PAGE_SIZE));
  const current=Math.min(totalPages,r.page);
  if(current!==r.page){location.hash=hashFor(r.oid,current);return true}
  rows.forEach((row,i)=>{
   const visible=i>=(current-1)*PAGE_SIZE&&i<current*PAGE_SIZE;
   row.hidden=!visible;
   row.style.display=visible?"":"none";
  });
  if(totalPages<=1)return true;
  const start=(current-1)*PAGE_SIZE+1,end=Math.min(current*PAGE_SIZE,rows.length);
  const wrap=document.createElement("div");wrap.className="delivery-pagination delivery-pagination-fixed";
  wrap.innerHTML=`<div class="delivery-pagination-info">Показано ${start}–${end} из ${rows.length}</div><div class="delivery-pagination-buttons"><button type="button" data-fixed-page="${current-1}" ${current===1?"disabled":""}>‹</button>${Array.from({length:totalPages},(_,i)=>i+1).map(p=>`<button type="button" data-fixed-page="${p}" class="${p===current?"active":""}">${p}</button>`).join("")}<button type="button" data-fixed-page="${current+1}" ${current===totalPages?"disabled":""}>›</button></div>`;
  (document.querySelector(".delivery-card")||list).insertAdjacentElement("afterend",wrap);
  wrap.querySelectorAll("button[data-fixed-page]").forEach(btn=>btn.addEventListener("click",e=>{
   e.preventDefault();e.stopPropagation();
   const p=Number(btn.dataset.fixedPage);if(!p||p<1||p>totalPages||p===current)return;
   location.hash=hashFor(r.oid,p);
   setTimeout(schedule,30);
  }));
  return true;
 }
 function schedule(){
  const mine=++token;let tries=0;
  const run=()=>{
   if(mine!==token)return;
   try{if(apply())return}catch(e){console.error("deliveries pagination fix",e)}
   if(++tries<40)setTimeout(run,100);
  };
  setTimeout(run,20);
 }
 window.addEventListener("hashchange",()=>{lastSig="";schedule()});
 window.addEventListener("deliveries-filter-change",()=>{lastSig="";schedule()});
 setInterval(()=>{
  const r=route();if(!r)return;
  const rows=[...document.querySelectorAll(".delivery-list .delivery-row[data-delivery-id]")];
  const matched=rows.filter(x=>x.dataset.filterMatch!=="0").length;
  const sig=`${location.hash}|${rows.length}|${matched}|${!!document.querySelector(".delivery-card")}`;
  if(sig!==lastSig){lastSig=sig;schedule()}
 },300);
 schedule();
})();

;

/* #42: src/photos-page.js */
"use strict";
(()=>{
 const arr=v=>Array.isArray(v)?v:[];
 const esc=v=>String(v??"").replace(/[&<>\"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
 const iso=v=>String(v||"").slice(0,10);
 const dmy=v=>{const p=iso(v).split("-");return p.length===3?`${p[2]}.${p[1]}.${p[0]}`:"—"};
 const today=()=>{const d=new Date();return`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`};
 const reportData=r=>({id:String(r.id),title:r.title||"",...(r.data||{})});
 // Фото, загруженные кнопкой «Загрузить фото» (просьба инженера 03.12.2026): записи раздела «photos» с record_type
 // «upload» {file_path, taken, name}; обложка и баннер объекта лежат в том же разделе (cover / banner) и здесь не видны.
 const UPLOAD="upload",MAX_SIDE=2400,QUALITY=.86;
 const ai=()=>window.irProject?.ai;
 const canEdit=()=>window.irAccess?window.irAccess.canEdit("photos"):true;
 async function loadPhotos(report){
  const out=[];
  for(const [index,path] of arr(report.photos).slice(0,12).entries()){
   if(!path)continue;
   const src=await irProject.images.read(path).catch(()=>"");
   if(src)out.push({path,src,index});
  }
  return out;
 }
 // снимок → JPEG не больше MAX_SIDE по длинной стороне; браузер сам поворачивает его по EXIF
 async function shrink(src){
  const img=new Image();img.decoding="async";img.src=src;await img.decode();
  const w=img.naturalWidth,h=img.naturalHeight;if(!w||!h)throw Error("пустой снимок");
  const k=Math.min(1,MAX_SIDE/Math.max(w,h)),c=document.createElement("canvas");
  c.width=Math.max(1,Math.round(w*k));c.height=Math.max(1,Math.round(h*k));
  const g=c.getContext("2d");g.fillStyle="#fff";g.fillRect(0,0,c.width,c.height);g.imageSmoothingQuality="high";g.drawImage(img,0,0,c.width,c.height);
  const blob=await new Promise(r=>c.toBlob(r,"image/jpeg",QUALITY));if(!blob)throw Error("снимок не сжат");
  return new Uint8Array(await blob.arrayBuffer());
 }
 async function upload(oid,onStep){
  if(!ai()?.invoke)throw Error("Загрузка фото появится после обновления программы.");
  const files=arr(await ai().invoke("ai-settings:photos-pick"));
  let done=0,bad=[];
  for(const f of files){
   onStep(done+1,files.length);
   try{
    const src=await irProject.images.read(f.path);if(!src)throw Error("не прочитан");
    const file=await ai().invoke("ai-settings:photos-save",{data:await shrink(src)});
    await irProject.data.forObject(oid).section("photos").create({record_type:UPLOAD,title:f.name||"Фото",data:{file_path:file,taken:f.taken||today(),name:f.name||"",added_at:new Date().toISOString()}});
    done++;
   }catch(e){console.warn("Фото не загружено",f?.name,e);bad.push(f?.name||"?")}
  }
  return{done,bad,total:files.length};
 }
 window.irPhotosPage=async oid=>{
  const app=document.getElementById("app"),object=await irProject.data.objects.get(oid);
  if(!object){location.hash="/objects";return}
  document.body.classList.remove("ir-object-overview");
  const api=irProject.data.forObject(oid);
  const [raw,photoRows]=await Promise.all([api.section("reports").list().catch(()=>[]),api.section("photos").list().catch(()=>[])]);
  const reports=raw.map(reportData).sort((a,b)=>String(b.date||b.report_date||"").localeCompare(String(a.date||a.report_date||""))||Number(b.id)-Number(a.id));
  const groups=[];
  for(const report of reports){
   const photos=await loadPhotos(report);
   if(photos.length)groups.push({kind:"report",date:report.date||report.report_date||"",report,photos});
  }
  // загруженные — по дате съёмки, одна группа на день
  const uploads=photoRows.filter(r=>r.record_type===UPLOAD&&r.data?.file_path),byDay=new Map();
  for(const r of uploads.sort((a,b)=>Number(a.id)-Number(b.id))){
   const src=await irProject.images.read(r.data.file_path).catch(()=>"");if(!src)continue;
   const day=iso(r.data.taken||r.created_at)||today();
   if(!byDay.has(day))byDay.set(day,{kind:"upload",date:day,photos:[]});
   byDay.get(day).photos.push({id:String(r.id),path:r.data.file_path,src,name:r.data.name||""});
  }
  groups.push(...byDay.values());
  groups.sort((a,b)=>String(b.date).localeCompare(String(a.date))||(a.kind===b.kind?0:a.kind==="upload"?-1:1));
  const total=groups.reduce((s,g)=>s+g.photos.length,0),latest=groups[0]?.date||"";
  const nReports=groups.filter(g=>g.kind==="report").length,nUploads=groups.filter(g=>g.kind==="upload").reduce((s,g)=>s+g.photos.length,0);
  const edit=canEdit();
  const tile=(p,i,date,del)=>`<div class="object-photo-cell"><button type="button" class="object-photo-tile" data-photo-src="${esc(p.src)}" data-photo-date="${esc(dmy(date))}" data-photo-number="${i+1}"><img src="${esc(p.src)}" alt="Фото ${i+1} от ${esc(dmy(date))}" loading="lazy"><span>Фото ${i+1}</span></button>${del?`<button type="button" class="object-photo-del" data-del-photo="${esc(p.id)}" title="Удалить фото">×</button>`:""}</div>`;
  const content=groups.length?groups.map(g=>g.kind==="report"
   ?`<section class="object-photo-report-group" data-report-id="${esc(g.report.id)}"><div class="object-photo-report-head"><div><h2>${esc(dmy(g.date))}</h2><p>Ежедневный отчёт · ${g.photos.length} фото</p></div><button type="button" data-open-report="${esc(g.report.id)}">Открыть отчёт</button></div><div class="object-photo-grid">${g.photos.map((p,i)=>tile(p,i,g.date,false)).join("")}</div></section>`
   :`<section class="object-photo-report-group object-photo-upload-group"><div class="object-photo-report-head"><div><h2>${esc(dmy(g.date))}</h2><p>Загруженные фото · ${g.photos.length} фото</p></div></div><div class="object-photo-grid">${g.photos.map((p,i)=>tile(p,i,g.date,edit)).join("")}</div></section>`
  ).join(""):`<div class="object-photos-empty"><b>Фотографий пока нет</b><span>Здесь появятся фотографии из ежедневных отчётов и загруженные кнопкой «Загрузить фото».</span></div>`;
  const icon='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 16V5M7 10l5-5 5 5M5 20h14"/></svg>';
  app.innerHTML=`<div class="object-photos-page"><div class="object-photos-head"><button class="back" id="objectPhotosBack">← Назад</button><div><h1>Фотографии объекта</h1><p>${esc(object.name||"")} · фото из ежедневных отчётов и загруженные</p></div>${edit?`<div class="object-photos-actions"><button type="button" class="object-photos-upload" id="objectPhotosUpload" title="Выбрать сразу несколько фото (Ctrl или Shift — несколько файлов)">${icon}<span>Загрузить фото</span></button></div>`:""}</div><div class="object-photos-summary"><div><span>Всего фотографий</span><b>${total}</b></div><div><span>Отчётов с фото</span><b>${nReports}</b></div><div><span>Загружено отдельно</span><b>${nUploads}</b></div><div><span>Последняя съёмка</span><b>${latest?dmy(latest):"—"}</b></div></div><div class="object-photo-groups">${content}</div></div><div class="object-photo-lightbox" id="objectPhotoLightbox" hidden><button type="button" class="object-photo-lightbox-close" id="objectPhotoLightboxClose">×</button><div class="object-photo-lightbox-meta" id="objectPhotoLightboxMeta"></div><img id="objectPhotoLightboxImg" alt="Фото объекта"></div>`;
  document.getElementById("objectPhotosBack").onclick=()=>location.hash=`/objects/object/${oid}`;
  document.querySelectorAll("[data-open-report]").forEach(btn=>btn.onclick=()=>location.hash=`/objects/object/${oid}/reports/${btn.dataset.openReport}`);
  const up=document.getElementById("objectPhotosUpload");
  if(up)up.onclick=async()=>{
   const label=up.querySelector("span");up.disabled=true;
   try{
    const r=await upload(oid,(n,all)=>{label.textContent=`Загрузка ${n} из ${all}…`});
    if(r.bad.length)alert(`Не загружено ${r.bad.length} из ${r.total}: ${r.bad.join(", ")}. Подходят JPG, PNG, WEBP.`);
    if(r.total)return window.irPhotosPage(oid);
   }catch(e){alert(String(e?.message||e))}
   up.disabled=false;label.textContent="Загрузить фото";
  };
  document.querySelectorAll("[data-del-photo]").forEach(b=>b.onclick=async e=>{
   e.stopPropagation();if(!await irConfirm("Удалить это фото?"))return;
   const row=uploads.find(x=>String(x.id)===b.dataset.delPhoto);
   await api.section("photos").remove(b.dataset.delPhoto);
   if(row?.data?.file_path)await irProject.images.remove(row.data.file_path).catch(()=>{});
   window.irPhotosPage(oid);
  });
  const lb=document.getElementById("objectPhotoLightbox"),img=document.getElementById("objectPhotoLightboxImg"),meta=document.getElementById("objectPhotoLightboxMeta");
  document.querySelectorAll(".object-photo-tile").forEach(tile=>tile.onclick=()=>{img.src=tile.dataset.photoSrc||"";meta.textContent=`${tile.dataset.photoDate||""} · Фото ${tile.dataset.photoNumber||""}`;lb.hidden=false});
  const close=()=>{lb.hidden=true;img.src=""};
  document.getElementById("objectPhotoLightboxClose").onclick=close;lb.onclick=e=>{if(e.target===lb)close()};
 };
})();

;

/* #43: src/section-unified.js */
"use strict";
(()=>{
 const esc=v=>String(v??"").replace(/[&<>\"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
 const names={deliveries:"Поставки",photos:"Фотографии объекта",scheme:"Монтажная схема","acted-days":"Актированные дни",penalties:"Штрафы",finance:"Финансы"};
 const previous=typeof sectionPage==="function"?sectionPage:null;
 sectionPage=async(id,key)=>{
  if(key==="schedule"&&previous)return previous(id,key);
  if(key==="photos"&&typeof window.irPhotosPage==="function")return window.irPhotosPage(id);
  if(key==="acted-days"&&typeof window.irActedDaysPageV3==="function")return window.irActedDaysPageV3(id);
  if(key==="penalties"&&typeof window.irPenaltiesPageV2==="function")return window.irPenaltiesPageV2(id);
  if(key==="finance"&&typeof window.irFinancePage==="function")return window.irFinancePage(id);
  if(key==="scheme"&&typeof window.irSchemePage==="function")return window.irSchemePage(id);
  const deliveryMatch=String(key||"").match(/^deliveries(?:\?(.*))?$/);
  if(deliveryMatch&&typeof window.irDeliveriesPage==="function"){
   const params=new URLSearchParams(deliveryMatch[1]||"");
   return window.irDeliveriesPage(id,{deliveryId:params.get("id")||"",page:Number(params.get("page")||1),mode:params.get("mode")||""});
  }
  const o=await irProject.data.objects.get(id);if(!o){location.hash="/objects";return}
  const sections=await irProject.data.sections.get(id).catch(()=>[]),section=sections.find(x=>x.section_key===key);if(section&&!section.enabled){location.hash=`/objects/object/${id}`;return}
  document.body.classList.remove("ir-object-overview");
  const title=section?.title||names[key]||key,api=irProject.data.forObject(id).section(key),rows=await api.list().catch(()=>[]),app=document.getElementById("app");
  const rowHtml=rows.map((r,i)=>{const d=r.data||{},main=r.title||d.title||d.name||d.number||`${title} #${i+1}`,sub=d.date||d.report_date||d.delivery_date||d.invoice_date||r.created_at||"";return `<div class="section-unified-row"><b>${esc(main)}</b><span>${esc(sub)}</span></div>`}).join("");
  app.innerHTML=`<div class="section-unified-page"><div class="section-unified-head"><button class="back" id="unifiedBack">← Назад</button><div><h1>${esc(title)}</h1><p>${esc(o.name||"")}</p></div></div><div class="section-unified-card">${rows.length?`<div class="section-unified-list">${rowHtml}</div>`:`<div class="section-unified-empty" data-empty="Раздел ${esc(title)} пуст"></div>`}</div></div>`;
  document.getElementById("unifiedBack").onclick=()=>location.hash=`/objects/object/${id}`;
 };
})();

;

/* #44: src/object-card-photo.js */
"use strict";
(()=>{
  async function enhance(){
    const root=window.irProject?.data;
    const imageApi=window.irProject?.images;
    if(!root?.forObject)return;
    for(const card of document.querySelectorAll(".object-card[data-object]")){
      if(card.dataset.photoReady==="1")continue;
      card.dataset.photoReady="1";
      try{
        const objectId=card.dataset.object,photosApi=root.forObject(objectId).section("photos");
        const photos=await photosApi.list();
        const photo=photos.find(x=>x.record_type==="cover"||x.data?.photo_type==="cover");
        let file=photo?.data?.file_path||photo?.data?.file||"";
        const cover=card.querySelector(".object-cover");
        if(!cover||!file)continue;
        if(imageApi?.optimize&&photo){const old=file,optimized=await imageApi.optimize(file,"cover");if(optimized&&optimized!==file){await photosApi.update(photo.id,{record_type:photo.record_type||"cover",title:photo.title||"cover",data:{...(photo.data||{}),photo_type:"cover",file_path:optimized}});file=optimized;if(imageApi.remove)await imageApi.remove(old)}}
        const url=imageApi?.read?await imageApi.read(file):"";
        if(!url)continue;
        cover.style.backgroundImage=`linear-gradient(180deg,rgba(10,17,27,.08),rgba(10,17,27,.70)),url("${url}")`;
        cover.style.backgroundSize="100% 100%,cover";
        cover.style.backgroundPosition="center,center";
        cover.style.backgroundRepeat="no-repeat,no-repeat";
        cover.classList.add("has-object-photo");
      }catch(e){console.warn("Object cover:",e)}
    }
  }
  new MutationObserver(enhance).observe(document.documentElement,{childList:true,subtree:true});
  enhance();
})();

;

/* #45: src/object-media-ui.js */
"use strict";
(()=>{
  const patchHints=()=>{
    const photo=document.querySelector("#photoPreview")?.closest("label")?.querySelector(".file-hint");
    const banner=document.querySelector("#bannerPreview")?.closest("label")?.querySelector(".file-hint");
    if(photo&&photo.textContent!=="Размер в программе: 900×400 px. После выбора откроется окно подгонки кадра.")photo.textContent="Размер в программе: 900×400 px. После выбора откроется окно подгонки кадра.";
    if(banner&&banner.textContent!=="Размер в программе: 1920×180 px. После выбора откроется окно подгонки кадра.")banner.textContent="Размер в программе: 1920×180 px. После выбора откроется окно подгонки кадра.";
  };
  let scheduled=false;
  const schedule=()=>{
    if(scheduled)return;
    scheduled=true;
    requestAnimationFrame(()=>{scheduled=false;patchHints()});
  };
  const app=document.getElementById("app");
  if(app)new MutationObserver(schedule).observe(app,{childList:true,subtree:true});
  window.addEventListener("hashchange",schedule);
  schedule();
})();
// Окно подгонки кадра фото (900×400) и баннера (1920×180) объекта: рамка с заданной пропорцией двигается мышью,
// угол рамки и колесо мыши меняют масштаб, ниже — предпросмотр точно так, как картинка встанет в программе.
// Обрезает главный процесс по исходнику (src/object-image-crop.js), исходник хранится для повторной подгонки.
(()=>{
  const SIZES={cover:{width:900,height:400,title:"Фото объекта"},banner:{width:1920,height:180,title:"Баннер объекта"}};
  const ai=()=>window.irProject&&window.irProject.ai;
  const invoke=(ch,arg)=>ai()&&ai().invoke?ai().invoke(ch,arg):Promise.reject(Error("Подгонка кадра появится после обновления программы"));
  const css=`.ir-crop{width:min(980px,94vw);max-width:none;padding:0;border:0;border-radius:14px;box-shadow:0 24px 60px rgba(15,23,42,.35);color:#1f2937;font-family:inherit}
.ir-crop::backdrop{background:rgba(15,23,42,.55)}
.ir-crop-head{display:flex;align-items:baseline;gap:12px;padding:16px 20px 6px}.ir-crop-head h3{margin:0;font-size:16px}.ir-crop-head span{color:#8b95a2;font-size:11px}
.ir-crop-help{padding:0 20px 10px;color:#596473;font-size:11px}
.ir-crop-stage{position:relative;margin:0 20px;height:min(440px,52vh);background:#1a2632;border-radius:10px;overflow:hidden;user-select:none;touch-action:none}
.ir-crop-stage img{position:absolute;pointer-events:none;max-width:none}
.ir-crop-frame{position:absolute;box-shadow:0 0 0 9999px rgba(10,17,27,.62);outline:2px solid #fff;cursor:move}
.ir-crop-frame:before,.ir-crop-frame:after{content:"";position:absolute;inset:0;pointer-events:none;border:1px dashed rgba(255,255,255,.35)}
.ir-crop-frame:before{left:33.33%;right:33.33%;border-top:0;border-bottom:0}.ir-crop-frame:after{top:33.33%;bottom:33.33%;border-left:0;border-right:0}
.ir-crop-handle{position:absolute;width:14px;height:14px;background:#fff;border:2px solid #2563eb;border-radius:3px;z-index:1}
.ir-crop-handle[data-h=nw]{left:-8px;top:-8px;cursor:nwse-resize}.ir-crop-handle[data-h=ne]{right:-8px;top:-8px;cursor:nesw-resize}
.ir-crop-handle[data-h=sw]{left:-8px;bottom:-8px;cursor:nesw-resize}.ir-crop-handle[data-h=se]{right:-8px;bottom:-8px;cursor:nwse-resize}
.ir-crop-tools{display:flex;align-items:center;gap:10px;padding:12px 20px 4px;font-size:12px;color:#596473}.ir-crop-tools input[type=range]{flex:1}
.ir-crop-tools button{padding:7px 12px;border:1px solid #d4dbe3;border-radius:8px;background:#fff;font:inherit;font-size:12px;cursor:pointer}.ir-crop-foot button{min-height:34px;padding:0 14px;border:1px solid #dce1e8;border-radius:8px;background:#fff;color:#3c4654;font:inherit;font-size:11px;font-weight:600;cursor:pointer}
.ir-crop-label{padding:10px 20px 4px;font-size:11px;font-weight:600;color:#596473}
.ir-crop-preview{display:block;margin:0 20px;width:calc(100% - 40px);border:1px solid #dce3ea;border-radius:8px;background:#f5f7f9}
.ir-crop-foot{display:flex;justify-content:flex-end;gap:10px;padding:14px 20px 18px}.ir-crop-foot .ir-crop-ok{background:#1f2937;color:#fff;border-color:#1f2937}
.ir-crop-foot .ir-crop-msg{margin-right:auto;align-self:center;font-size:11px;color:#b42318}`;
  const style=()=>{if(document.getElementById("irCropStyle"))return;const s=document.createElement("style");s.id="irCropStyle";s.textContent=css;document.head.appendChild(s)};
  // Рамка по умолчанию: наибольшая по центру (так программа резала раньше).
  const fit=(W,H,ratio)=>{const w=Math.min(W,H*ratio),h=w/ratio;return {x:(W-w)/2,y:(H-h)/2,w,h}};
  function open({type,file,crop}={}){
    const size=SIZES[type==="banner"?"banner":"cover"],ratio=size.width/size.height;
    return invoke("ai-settings:image-open",{file}).then(src=>new Promise(resolve=>{
      style();
      const W=src.width,H=src.height,maxW=Math.min(W,H*ratio),minW=Math.min(maxW,Math.max(40,maxW*0.05));
      let r=crop&&crop.w>0&&crop.w<=W+1&&crop.h<=H+1?{x:+crop.x,y:+crop.y,w:+crop.w,h:+crop.w/ratio}:fit(W,H,ratio);
      const d=document.createElement("dialog");d.className="ir-crop";
      d.innerHTML=`<div class="ir-crop-head"><h3>${size.title}: подгонка кадра</h3><span>в программе ${size.width}×${size.height} px · исходник ${W}×${H} px</span></div>
<div class="ir-crop-help">Перетащите рамку на нужную часть картинки. Размер рамки — за угол, колесом мыши или ползунком. Что внутри рамки, то и будет в программе.</div>
<div class="ir-crop-stage"><img alt=""><div class="ir-crop-frame"><i class="ir-crop-handle" data-h="nw"></i><i class="ir-crop-handle" data-h="ne"></i><i class="ir-crop-handle" data-h="sw"></i><i class="ir-crop-handle" data-h="se"></i></div></div>
<div class="ir-crop-tools"><span>Масштаб</span><input type="range" min="0" max="1000" step="1"><button type="button" data-a="fit">Во всю картинку</button><button type="button" data-a="center">По центру</button></div>
<div class="ir-crop-label">Как будет в программе</div><canvas class="ir-crop-preview"></canvas>
<div class="ir-crop-foot"><span class="ir-crop-msg"></span><button type="button" data-a="cancel">Отмена</button><button type="button" class="ir-crop-ok" data-a="ok">Применить</button></div>`;
      document.body.appendChild(d);
      const stage=d.querySelector(".ir-crop-stage"),img=d.querySelector("img"),frame=d.querySelector(".ir-crop-frame"),range=d.querySelector("input[type=range]"),canvas=d.querySelector("canvas"),msg=d.querySelector(".ir-crop-msg");
      let view={k:1,ox:0,oy:0},done=false;
      const clamp=()=>{r.w=Math.max(minW,Math.min(maxW,r.w));r.h=r.w/ratio;r.x=Math.max(0,Math.min(W-r.w,r.x));r.y=Math.max(0,Math.min(H-r.h,r.y))};
      const layout=()=>{const sw=stage.clientWidth,sh=stage.clientHeight,k=Math.min(sw/W,sh/H);view={k,ox:(sw-W*k)/2,oy:(sh-H*k)/2};Object.assign(img.style,{left:view.ox+"px",top:view.oy+"px",width:W*k+"px",height:H*k+"px"});draw()};
      const draw=()=>{clamp();const k=view.k;Object.assign(frame.style,{left:view.ox+r.x*k+"px",top:view.oy+r.y*k+"px",width:r.w*k+"px",height:r.h*k+"px"});
        range.value=String(Math.round(maxW===minW?1000:(maxW-r.w)/(maxW-minW)*1000));
        const cw=Math.max(1,canvas.clientWidth||900),ch=Math.round(cw/ratio),dpr=window.devicePixelRatio||1;
        if(canvas.width!==Math.round(cw*dpr)){canvas.width=Math.round(cw*dpr);canvas.height=Math.round(ch*dpr)}canvas.style.height=ch+"px";
        const s=img.naturalWidth/W,g=canvas.getContext("2d");g.imageSmoothingQuality="high";
        if(img.complete&&img.naturalWidth)g.drawImage(img,r.x*s,r.y*s,r.w*s,r.h*s,0,0,canvas.width,canvas.height)};
      // Масштаб вокруг точки (центр рамки или курсор), чтобы картинка не «уезжала».
      const zoomTo=(w,cx=r.x+r.w/2,cy=r.y+r.h/2)=>{const fx=(cx-r.x)/r.w,fy=(cy-r.y)/r.h;w=Math.max(minW,Math.min(maxW,w));const h=w/ratio;r={x:cx-fx*w,y:cy-fy*h,w,h};draw()};
      let drag=null;
      stage.addEventListener("pointerdown",e=>{const h=e.target.dataset&&e.target.dataset.h;
        const sx=(e.clientX-stage.getBoundingClientRect().left-view.ox)/view.k,sy=(e.clientY-stage.getBoundingClientRect().top-view.oy)/view.k;
        if(h){const ax=h.includes("w")?r.x+r.w:r.x,ay=h.includes("n")?r.y+r.h:r.y;drag={mode:"size",h,ax,ay}}
        else if(e.target===frame)drag={mode:"move",dx:sx-r.x,dy:sy-r.y};
        else{r.x=sx-r.w/2;r.y=sy-r.h/2;draw();drag={mode:"move",dx:r.w/2,dy:r.h/2}}
        stage.setPointerCapture(e.pointerId);e.preventDefault()});
      stage.addEventListener("pointermove",e=>{if(!drag)return;const b=stage.getBoundingClientRect(),sx=(e.clientX-b.left-view.ox)/view.k,sy=(e.clientY-b.top-view.oy)/view.k;
        if(drag.mode==="move"){r.x=sx-drag.dx;r.y=sy-drag.dy;draw();return}
        // Угол: противоположный угол рамки стоит на месте, пропорция сохраняется.
        const left=drag.h.includes("w"),top=drag.h.includes("n");
        let w=Math.max(Math.abs(sx-drag.ax),Math.abs(sy-drag.ay)*ratio);
        w=Math.min(w,maxW,left?drag.ax:W-drag.ax,(top?drag.ay:H-drag.ay)*ratio);w=Math.max(minW,w);const h=w/ratio;
        r={x:left?drag.ax-w:drag.ax,y:top?drag.ay-h:drag.ay,w,h};draw()});
      const stop=()=>{drag=null};stage.addEventListener("pointerup",stop);stage.addEventListener("pointercancel",stop);
      stage.addEventListener("wheel",e=>{e.preventDefault();const b=stage.getBoundingClientRect(),sx=(e.clientX-b.left-view.ox)/view.k,sy=(e.clientY-b.top-view.oy)/view.k;
        const inFrame=sx>=r.x&&sx<=r.x+r.w&&sy>=r.y&&sy<=r.y+r.h;zoomTo(r.w*(e.deltaY>0?1.08:1/1.08),inFrame?sx:undefined,inFrame?sy:undefined)},{passive:false});
      range.addEventListener("input",()=>zoomTo(maxW-(maxW-minW)*Number(range.value)/1000));
      const finish=v=>{if(done)return;done=true;window.removeEventListener("resize",layout);d.close();d.remove();resolve(v)};
      d.addEventListener("cancel",e=>{e.preventDefault();finish(null)});
      d.addEventListener("click",async e=>{const a=e.target.dataset&&e.target.dataset.a;if(!a)return;
        if(a==="fit"){r=fit(W,H,ratio);draw()}else if(a==="center"){r.x=(W-r.w)/2;r.y=(H-r.h)/2;draw()}else if(a==="cancel")finish(null);
        else if(a==="ok"){e.target.disabled=true;msg.textContent="";try{clamp();finish(await invoke("ai-settings:image-crop",{source:file,type,rect:{x:r.x,y:r.y,w:r.w,h:r.h}}))}catch(err){msg.textContent="Не удалось сохранить: "+(err.message||err);e.target.disabled=false}}});
      window.addEventListener("resize",layout);
      img.onload=layout;img.src=src.url;d.showModal();requestAnimationFrame(layout);
    }));
  }
  async function pick(type){const src=await invoke("ai-settings:image-pick");if(!src)return null;return open({type,file:src.file})}
  window.irImageCrop={available:()=>!!(ai()&&ai().invoke),pick,open,forget:file=>file?invoke("ai-settings:image-forget",{file}).catch(()=>false):Promise.resolve(false)};
})();

;

/* #46: src/object-card-actions.js */
"use strict";
(()=>{
  function enhance(){
    document.querySelectorAll(".object-card[data-object]").forEach(card=>{
      if(card.querySelector(".object-card-actions"))return;
      const id=card.dataset.object;
      const info=card.querySelector(".object-info");
      if(!info)return;
      const actions=document.createElement("div");
      actions.className="object-card-actions";
      actions.innerHTML='<button type="button" class="object-card-edit">✎ Редактировать</button><button type="button" class="object-card-delete">Удалить</button>';
      actions.addEventListener("click",e=>e.stopPropagation());
      actions.querySelector(".object-card-edit").onclick=async e=>{
        e.preventDefault();e.stopPropagation();
        if(typeof window.openObjectForm==="function")await window.openObjectForm(id);
      };
      actions.querySelector(".object-card-delete").onclick=async e=>{
        e.preventDefault();e.stopPropagation();
        const api=window.irProject?.data?.objects||window.irProject?.objects;
        if(!api)return;
        const object=await api.get(id);
        if(!object)return;
        if(!await irConfirm(`Удалить объект «${object.name}»?\n\nВсе данные этого объекта будут удалены.`))return;
        await api.remove(id);
        card.remove();
        location.reload();
      };
      card.appendChild(actions);
    });
  }
  new MutationObserver(enhance).observe(document.documentElement,{childList:true,subtree:true});
  enhance();
})();

;

/* #47: src/profile-ui.js */
"use strict";
(()=>{
 const names={admin:"Администратор",engineer:"Инженер ПТО",guest:"Гость"};
 const sectionNames={reports:"Ежедневные отчеты","work-types":"Виды работ",marks:"Ведомость марок",schedule:"График работ",photos:"Фотографии объекта",scheme:"Монтажная схема","acted-days":"Актированные дни",penalties:"Штрафы",finance:"Финансы"};
 // Вход на сервер (src/server-account-page.js): на значке — имя и роль вошедшего, без входа — «Войти».
 function accountLabel(){try{return window.irServerAccount?localStorage.getItem("ir-account-label")||"":""}catch{return""}}
 function sectionFromHash(){const m=location.hash.match(/^#\/objects\/object\/\d+\/([^/]+)$/);return m?m[1]:null}
 function editable(){const r=irAccess.role();if(r==="admin")return true;if(r==="guest")return false;const section=sectionFromHash();return section?irAccess.canEdit(section):false}
 // Действия по правам роли (Панель администратора → «Роли и права»): нет права — кнопка неактивна, с подсказкой.
 function lockBy(action,sel){if(!irAccess.can||irAccess.can(action))return;document.querySelectorAll(sel).forEach(el=>{el.disabled=true;el.setAttribute("data-access-lock","1");el.title="Нет права по вашей роли — его даёт администратор"})}
 function apply(){document.querySelectorAll("[data-access-lock]").forEach(x=>x.removeAttribute("data-access-lock"));const role=irAccess.role(),can=editable();document.querySelectorAll("#photoButton,#bannerButton,[data-toggle]").forEach(el=>{if(role!=="admin"){el.disabled=true;el.setAttribute("data-access-lock","1")}});lockBy("create","#add,#addArchive");lockBy("delete","#deleteObject,.object-card-delete,[data-arch-delete]");lockBy("export","[data-hero-export-html],#schemeExportHtml,#schemeShareLink");const hid=sectionFromHash(),oidm=location.hash.match(/^#\/objects\/object\/(\d+)\//);if(hid&&oidm&&irAccess.canView&&!irAccess.canView(hid)){location.hash="/objects/object/"+oidm[1];return}if(!can&&sectionFromHash())document.querySelectorAll("button").forEach(el=>{if(!el.classList.contains("back")&&!el.hasAttribute("data-view-control")&&!el.closest(".profile-panel")&&!el.closest(".login-dialog")){el.disabled=true;el.setAttribute("data-access-lock","1")}});const badge=document.getElementById("profileBadge");if(badge)badge.textContent=accountLabel()||names[role];const settings=document.getElementById("engineerSettings");if(settings)settings.hidden=role!=="admin";const select=document.getElementById("roleSelect");if(select)select.value=role;}
 function passwordDialog(role){return new Promise(resolve=>{const d=document.createElement("dialog");d.className="login-dialog";d.innerHTML=`<form method="dialog" style="min-width:340px"><h2 style="margin-top:0">Вход: ${names[role]}</h2><p>Введите пароль для продолжения.</p><input id="rolePassword" type="password" autocomplete="current-password" placeholder="Пароль" style="box-sizing:border-box;width:100%;padding:10px 12px;margin:8px 0 6px"><div id="loginError" style="min-height:20px;color:#b42318;font-size:13px"></div><div style="display:flex;justify-content:flex-end;gap:8px;margin-top:12px"><button type="button" id="loginCancel">Отмена</button><button type="submit" id="loginSubmit">Войти</button></div></form>`;document.body.appendChild(d);const input=d.querySelector("#rolePassword"),err=d.querySelector("#loginError"),cancel=d.querySelector("#loginCancel"),form=d.querySelector("form");let finished=false;const done=v=>{if(finished)return;finished=true;try{d.close()}catch{}d.remove();resolve(v)};cancel.onclick=()=>done(false);d.addEventListener("cancel",e=>{e.preventDefault();done(false)});form.addEventListener("submit",async e=>{e.preventDefault();err.textContent="";let ok=false;try{ok=await irProject.access.login(role,input.value)}catch{err.textContent="Не удалось проверить пароль.";return}if(!ok){err.textContent="Неверный пароль.";input.select();return}done(true)});d.showModal();setTimeout(()=>input.focus(),0)})}
 async function switchRole(next){const current=irAccess.role();if(next===current)return true;if(next==="guest"){irAccess.logout?irAccess.logout():irAccess.setRole("guest");apply();return true}if(next!=="admin"&&next!=="engineer")return false;const ok=await passwordDialog(next);if(!ok){apply();return false}irAccess.setRole(next);apply();return true}
 // A single read-only "About" dialog for both standalone windows and the
 // tab host: the settings menu is moved into the host document when bridged.
 async function aboutDialog(settingsMenu){
  const doc=settingsMenu.ownerDocument;
  if(doc.querySelector(".ir-about-dialog"))return;
  const dialog=doc.createElement("dialog");
  dialog.className="ir-about-dialog";
  dialog.setAttribute("aria-labelledby","irAboutTitle");
  dialog.innerHTML='<div class="ir-about-head">'+
   '<span class="ir-about-icon" aria-hidden="true">i</span>'+
   '<div><h2 id="irAboutTitle">О программе</h2><p>IR Project</p></div>'+
   '<button type="button" class="ir-about-close" aria-label="Закрыть">×</button></div>'+
   '<div class="ir-about-info">'+
   '<div class="ir-about-line"><span>Авторское право</span>'+
   '<strong>© 2026 IR Project. Все права защищены.</strong></div>'+
   '<div class="ir-about-line"><span>Версия программы</span>'+
   '<strong class="ir-about-version">Определяется…</strong></div></div>'+
   '<div class="ir-about-footer"><button type="button" class="ir-about-done">Закрыть</button></div>';
  doc.body.appendChild(dialog);
  const close=()=>dialog.close();
  dialog.querySelector(".ir-about-close").onclick=close;
  dialog.querySelector(".ir-about-done").onclick=close;
  dialog.addEventListener("close",()=>dialog.remove(),{once:true});
  dialog.showModal();
  try{
   const version=await irProject.updater.version();
   if(dialog.isConnected)
    dialog.querySelector(".ir-about-version").textContent=String(version||"Не определена")
  }catch(_error){
   if(dialog.isConnected)dialog.querySelector(".ir-about-version").textContent="Не определена"
  }
 }
 function panel(){
  const old=document.querySelector(".profile-panel");if(old)old.remove();
  const p=document.createElement("div");p.className="profile-panel";
  const gear='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10 2h4l.7 2.4a8 8 0 0 1 2.1 1.2l2.4-.6 2 3.5-1.7 1.8a8 8 0 0 1 0 2.4l1.7 1.8-2 3.5-2.4-.6a8 8 0 0 1-2.1 1.2L14 22h-4l-.7-2.4a8 8 0 0 1-2.1-1.2l-2.4.6-2-3.5 1.7-1.8a8 8 0 0 1 0-2.4L2.8 9.5l2-3.5 2.4.6a8 8 0 0 1 2.1-1.2L10 2Z"/><circle cx="12" cy="12" r="3"/></svg>';
  const menuIcon=shape=>'<span class="program-settings-item-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">'+shape+'</svg></span>';
  const companyIcon=menuIcon('<rect x="3" y="7" width="18" height="14" rx="2"/><path d="M7 7V4a1 1 0 0 1 1-1h8a1 1 0 0 1 1 1v3M3 12h18M10 12v2h4v-2"/>');
  const aboutIcon=menuIcon('<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 7.5h.01"/>');
  const refreshIcon=menuIcon('<path d="M20 11a8 8 0 0 0-14.8-4"/><path d="M4 4v5h5"/><path d="M4 13a8 8 0 0 0 14.8 4"/><path d="M20 20v-5h-5"/>');
  const backupIcon=menuIcon('<ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M3 5v7c0 1.66 4.03 3 9 3s9-1.34 9-3V5"/><path d="M3 12v7c0 1.66 4.03 3 9 3s9-1.34 9-3v-7"/>');
  // (the connections after the gear: Claude — its spark, GitHub — a branch of the repository)
  const linkIcon=shape=>'<svg viewBox="0 0 24 24" aria-hidden="true">'+shape+'</svg>';
  const claudeMark=linkIcon('<path d="M12 3v18M3 12h18M5.6 5.6l12.8 12.8M18.4 5.6 5.6 18.4"/>');
  const syncMark=linkIcon('<path d="M20 12a8 8 0 0 1-13.7 5.7M4 12a8 8 0 0 1 13.7-5.7"/><path d="M18 3v4h-4M6 21v-4h4"/>');
  const chatMark=linkIcon('<path d="M21 12a8 8 0 0 1-11.6 7.1L4 20.5l1.5-4.9A8 8 0 1 1 21 12z"/><path d="M8.5 10.5h7M8.5 13.5h4.5"/>');
  const gitMark=linkIcon('<path d="M6 3v12"/><circle cx="18" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M18 9a9 9 0 0 1-9 9"/>');
  const siteIcon=menuIcon('<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>');
  const mailIcon=menuIcon('<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>');
  const aiModelsIcon=menuIcon('<rect x="4" y="4" width="16" height="16" rx="4"/><path d="M9 9h6v6H9zM12 1v3m0 16v3M1 12h3m16 0h3"/>');
  p.innerHTML='<button type="button" id="profileBadge" class="profile-badge">'+names[irAccess.role()]+'</button>'+
   '<button type="button" id="programSettingsButton" class="program-settings-button" title="Настройки программы" aria-label="Настройки программы" aria-expanded="false">'+gear+'</button>'+
   '<span id="programLinks" class="program-links" role="group" aria-label="Подключения">'+
   '<button type="button" class="program-link" data-link="claude" data-state="unknown" title="Claude: проверяем…" aria-label="Claude: проверяем…">'+claudeMark+'<i class="program-link-dot" aria-hidden="true"></i></button>'+
   '<button type="button" class="program-link" data-link="github" data-state="unknown" title="GitHub: проверяем…" aria-label="GitHub: проверяем…">'+gitMark+'<i class="program-link-dot" aria-hidden="true"></i></button>'+
   '<button type="button" class="program-link" data-link="sync" data-state="unknown" title="Синхронизация: проверяем…" aria-label="Синхронизация: проверяем…">'+syncMark+'<i class="program-link-dot" aria-hidden="true"></i></button>'+
   '<button type="button" class="program-link" data-link="chat" data-state="on" title="Чат компании" aria-label="Чат компании">'+chatMark+'</button>'+
   '</span>'+
   '<div id="programSettingsMenu" class="program-settings-menu" hidden role="group" aria-label="Настройки программы">'+
   '<div class="program-settings-menu-head"><div class="program-settings-menu-title">Настройки</div><small>IR Project</small></div>'+
   '<div class="program-settings-menu-items">'+
   '<button type="button" id="companyProfileSettings" class="program-settings-item">'+companyIcon+'<span class="program-settings-item-text"><strong>Профиль компании</strong><small>Реквизиты и логотип</small></span></button>'+
   '<button type="button" id="programAiModels" class="program-settings-item">'+aiModelsIcon+'<span class="program-settings-item-text"><strong>ИИ-помощник Claude</strong><small>API-ключ и проверка подключения</small></span></button>'+
   '<button type="button" id="programSite" class="program-settings-item">'+siteIcon+'<span class="program-settings-item-text"><strong>Сайт и синхронизация</strong><small>Вход, сервер, инструкция</small></span></button>'+
   '<button type="button" id="programMail" class="program-settings-item">'+mailIcon+'<span class="program-settings-item-text"><strong>Почта</strong><small>Вход в почту для отправки писем</small></span></button>'+
   '<button type="button" id="programExportDatabase" class="program-settings-item" title="Выбрать папку для сохранения файла базы данных">'+backupIcon+'<span class="program-settings-item-text"><strong>Выгрузить базу данных</strong><small>Выбрать папку и сохранить .db</small></span></button>'+
   '<button type="button" id="programAboutButton" class="program-settings-item">'+aboutIcon+'<span class="program-settings-item-text"><strong>О программе</strong><small>Авторские права и версия</small></span></button>'+
   '<div class="program-settings-divider" role="separator"></div>'+
   '<button type="button" id="programCheckUpdates" class="program-settings-item program-settings-update">'+refreshIcon+'<span class="program-settings-item-text"><strong>Проверить обновления</strong><small>Найти новую версию</small></span></button>'+
   '</div></div>'+
   '<div id="profileMenu" class="profile-menu" hidden><label>Профиль<select id="roleSelect"><option value="guest">Гость</option><option value="admin">Администратор</option><option value="engineer">Инженер ПТО</option></select></label><button id="engineerSettings" hidden>Доступ инженера</button></div>';
  document.body.appendChild(p);
  const badge=p.querySelector("#profileBadge"),menu=p.querySelector("#profileMenu"),
   select=p.querySelector("#roleSelect"),settings=p.querySelector("#engineerSettings"),
   settingsButton=p.querySelector("#programSettingsButton"),settingsMenu=p.querySelector("#programSettingsMenu"),
   companyButton=p.querySelector("#companyProfileSettings"),modelButton=p.querySelector("#programAiModels"),
   aboutButton=p.querySelector("#programAboutButton"),
   backupButton=p.querySelector("#programExportDatabase"),updateButton=p.querySelector("#programCheckUpdates");
  // A moved profile panel lives in the tab host, while its page remains in
  // an iframe. Pointer events do not cross iframe boundaries, so observe both.
  const settingsDismissDocs=new Set();
  const closeSettings=()=>{
   settingsMenu.hidden=true;settingsButton.setAttribute("aria-expanded","false");
   settingsButton.classList.remove("is-open");
   for(const doc of settingsDismissDocs){
    doc.removeEventListener("pointerdown",onSettingsOutside,true);
    doc.removeEventListener("keydown",onSettingsEscape,true)
   }
   settingsDismissDocs.clear()
  };
  const onSettingsOutside=event=>{
   if(settingsMenu.hidden)return;
   if(settingsMenu.contains(event.target)||settingsButton.contains(event.target))return;
   closeSettings()
  };
  const onSettingsEscape=event=>{
   if(event.key==="Escape"&&!settingsMenu.hidden)closeSettings()
  };
  const watchSettingsDismiss=()=>{
   for(const doc of [document,settingsMenu.ownerDocument]){
    if(!doc||settingsDismissDocs.has(doc))continue;
    doc.addEventListener("pointerdown",onSettingsOutside,true);
    doc.addEventListener("keydown",onSettingsEscape,true);
    settingsDismissDocs.add(doc)
   }
  };
  // The tab bar clips absolute-positioned dropdowns. Position a fixed menu
  // against the real gear button using the owning document's viewport.
  const positionSettings=()=>{
   const doc=settingsMenu.ownerDocument;
   if(!settingsButton.closest(".tabs-profile-slot")){
    settingsMenu.style.left="";settingsMenu.style.top="";settingsMenu.style.right="";settingsMenu.style.bottom="";
    return
   }
   const rect=settingsButton.getBoundingClientRect();
   const viewport=doc.defaultView?.innerWidth||doc.documentElement.clientWidth;
   const width=286,gap=8;
   settingsMenu.style.left=Math.max(gap,Math.min(Math.round(rect.right-width),viewport-width-gap))+"px";
   settingsMenu.style.top=Math.round(rect.bottom+8)+"px";
   settingsMenu.style.right="auto";settingsMenu.style.bottom="auto"
  };
  select.value=irAccess.role();
  badge.onclick=()=>{closeSettings();if(typeof window!=="undefined"&&window.irServerAccount?.menu){menu.hidden=true;window.irServerAccount.menu(badge);return}menu.hidden=!menu.hidden};
  // прежний вход по паролю роли — без сервера (кнопка «Вход без сервера» в окне входа)
  if(typeof window!=="undefined")window.irProfileRoles={open:()=>{closeSettings();menu.hidden=false}};
  settingsButton.onclick=()=>{
   if(!settingsMenu.hidden){closeSettings();return}
   menu.hidden=true;settingsMenu.hidden=false;
   settingsButton.setAttribute("aria-expanded","true");
   settingsButton.classList.add("is-open");
   positionSettings();
   watchSettingsDismiss()
  };
  settingsMenu.ownerDocument.defaultView?.addEventListener("resize",()=>{
   if(!settingsMenu.hidden)positionSettings()
  });
  select.onchange=async()=>{const requested=select.value;select.value=irAccess.role();menu.hidden=true;await switchRole(requested);select.value=irAccess.role()};
  settings.onclick=()=>permissions();
  aboutButton.onclick=()=>{
   closeSettings();
   void aboutDialog(settingsMenu)
  };
  p.querySelector("#programSite").onclick=()=>{
   closeSettings();
   const open=window.irServerAccount?.siteDialog;
   if(typeof open!=="function"){alert("Сайт и синхронизация появятся после обновления IR Project.");return}
   open(settingsMenu.ownerDocument)
  };
  p.querySelector("#programMail").onclick=()=>{
   closeSettings();
   const open=window.irMailSettings?.open;
   if(typeof open!=="function"){alert("Почта появится после обновления IR Project.");return}
   void open(settingsMenu)
  };
  modelButton.onclick=()=>{
   closeSettings();
   const open=window.irAiModelSettings?.open;
   if(typeof open!=="function"){alert("Настройки ИИ недоступны в этой версии IR Project.");return}
   void open(settingsMenu)
  };
  // Use the existing native Save dialog: the user selects both destination
  // folder and .db filename. No database schema or updater code changes.
  let exportingDatabase=false;
  backupButton.onclick=async()=>{
   if(exportingDatabase)return;
   closeSettings();
   if(irAccess.role()!=="admin"){
    alert("Выгрузка базы данных доступна только администратору.");
    return
   }
   if(typeof irProject.backup?.create!=="function"){
    alert("Выгрузка базы данных недоступна. Перезапустите IR Project.");
    return
   }
   exportingDatabase=true;backupButton.disabled=true;
   try{
    const saved=await irProject.backup.create();
    if(saved===true){
     try{localStorage.setItem("irBackupDone",new Date().toDateString())}catch{}
     const message="База данных успешно выгружена в выбранную папку.";
     if(typeof irProjectNotice==="function")irProjectNotice(message,"success");
     else alert(message)
    }
    // false means the user cancelled the Save dialog; no message needed.
   }catch(error){
    alert("Не удалось выгрузить базу данных: "+String(error?.message||error))
   }finally{
    exportingDatabase=false;backupButton.disabled=false
   }
  };
  updateButton.onclick=()=>{
   closeSettings();
   try{
    const host=window.parent!==window?window.parent:window;
    if(typeof host.irTabUpdates?.open==="function"){host.irTabUpdates.open();return}
   }catch(error){console.warn("Settings update dialog:",error)}
   if(typeof showUpdate==="function"){showUpdate();return}
   alert("Проверка обновлений недоступна в этом окне IR Project.");
  };
  // Claude and GitHub as this computer sees them, by the icons after the gear (the engineer, 30.10.2026: «показывать
  // подключение клауд и гитхаб статус. просто иконками»): the dot green — connected, red — not, grey — not known yet;
  // the words in the hint. Checked at the start, every minute while the panel is shown and on a click; nothing is sent.
  const links=p.querySelector("#programLinks");
  const mark=(name,state,text)=>{const b=links.querySelector('[data-link="'+name+'"]');if(!b)return;b.dataset.state=state;b.title=text;b.setAttribute("aria-label",text)};
  const when=iso=>{const d=new Date(iso);return Number.isNaN(d.getTime())?"":d.toLocaleString("ru-RU",{day:"2-digit",month:"2-digit",hour:"2-digit",minute:"2-digit"})};
  let checking=false;
  const checkLinks=async()=>{
   if(checking)return;checking=true;
   const ai=window.irProject?.ai;
   try{
    if(typeof ai?.invoke!=="function"){mark("claude","unknown","Claude: состояние не видно в этой версии");mark("github","unknown","GitHub: состояние не видно в этой версии");return}
    try{
     const s=await ai.invoke("ai-engine:status");
     const on=Boolean(s?.installed)&&s.state!=="missing"&&s.state!=="failed";
     mark("claude",on?"on":"off",on?"Claude: подключено"+(s.model?" · "+s.model:""):"Claude: не подключено"+(s?.reason?" — "+s.reason:""))
    }catch(e){mark("claude","off","Claude: не удалось проверить — "+String(e?.message||e))}
    try{
     const g=await ai.invoke("ai-settings:github-info"),error=g?.lastError||g?.data?.error||"";
     if(!g?.hasToken)mark("github","off","GitHub: не подключено — нет ключа доступа");
     else if(error)mark("github","off","GitHub: ошибка — "+error);
     else mark("github","on","GitHub: подключено"+(g.data?.pulled?.at?" · данные получены "+when(g.data.pulled.at):"")+(g.last?.at?" · отправлено "+when(g.last.at):"")+(g.pending?" · ждёт отправки: "+g.pending:""))
    }catch(e){mark("github","off","GitHub: не удалось проверить — "+String(e?.message||e))}
   }finally{checking=false}
  };
  // The sync with the company's server (the engineer, 10.11.2026 «где-нибудь иконку автосинхронизации выведи, работает
  // или нет»): green — on and everything sent, blue turning — sending or taking now, grey — off, red — no connection or
  // refused; the hint says when the last exchange was and how many changes wait. A click opens «Синхронизация».
  const checkSync=async()=>{
   const ai=window.irProject?.ai;if(typeof ai?.invoke!=="function")return mark("sync","unknown","Синхронизация: не видно в этой версии");
   try{
    const y=await ai.invoke("ai-settings:server-sync-info"),n=v=>Number(v||0).toLocaleString("ru-RU");
    const last=y?.lastAt?" · последний обмен "+when(y.lastAt):"";
    if(!y?.enabled)mark("sync","unknown","Синхронизация выключена — нажмите, чтобы включить");
    else if(y.state==="offline")mark("sync","off","Синхронизация: нет связи с сервером"+(y.error?" ("+String(y.error).replace(/^Нет связи с сервером\s*—\s*/,"")+")":"")+(y.pending?" · ждут отправки: "+n(y.pending):"")+last);
    else if(y.state==="local")mark("sync","off","Синхронизация: ошибка в программе — "+(y.error||"ошибка")+last);
    else if(y.state==="signed-out")mark("sync","off","Синхронизация: войдите в программу");
    else if(y.state==="error")mark("sync","off","Синхронизация: сервер не принял — "+(y.error||"ошибка")+last);
    else if(y.pending||y.progress||y.state==="sending")mark("sync","busy","Синхронизация: идёт обмен"+(y.pending?" · ждут отправки: "+n(y.pending):""));
    else mark("sync","on","Синхронизация: работает, всё отправлено"+last)
   }catch(e){mark("sync","unknown","Синхронизация недоступна — "+String(e?.message||e).replace(/^Error invoking remote method '[^']+': (Error: )?/,""))}
  };
  links.onclick=e=>{
   // the shared chat of the company (src/team-chat-page.js, the engineer 12.11.2026)
   if(e.target.closest?.('[data-link="chat"]')){const c=window.irTeamChat;if(c?.open){let doc=document;try{doc=window.top.document||document}catch{}c.open(doc)}else alert("Чат компании заработает после перезапуска программы.");return}
   if(e.target.closest?.('[data-link="sync"]')){const a=window.irServerAccount;if(a?.syncDialog){const d=a.syncDialog(p.ownerDocument);d?.addEventListener?.("close",()=>void checkSync(),{once:true})}else void checkSync();return}
   void checkLinks()};
  void checkSync();
  const syncTimer=setInterval(()=>{if(!p.isConnected){clearInterval(syncTimer);return}if(document.visibilityState!=="hidden")void checkSync()},10000);
  void checkLinks();
  const linkTimer=setInterval(()=>{if(!p.isConnected){clearInterval(linkTimer);return}if(!p.hidden&&document.visibilityState!=="hidden")void checkLinks()},60000);
  companyButton.onclick=async()=>{
   closeSettings();
   if(irAccess.role()!=="admin"){alert("Профиль компании может изменять только администратор.");return}
   const open=window.irCompanyProfile?.open;
   if(typeof open!=="function"){alert("Редактор профиля компании временно недоступен.");return}
   await open();
  };
  // The administrator is reminded of the backup copy of the base every day at 17:00 of the computer (the engineer,
  // 13.11.2026: «каждый вечер Администратору (мне) например в 17:00 приходит уведомление не забудьте сделать резервную
  // копию базы, пока так»): once a day, not after a copy made today; «Напомнить через час» puts it off. The tabs of the
  // program are pages of their own — one of them shows it (a lock, then the day written down).
  const REMIND_HOUR=17;
  function backupReminder(){
   const doc=document,d=doc.createElement("dialog");d.className="ir-backup-remind";
   d.style.cssText="border:0;border-radius:14px;padding:22px 24px;max-width:420px;box-shadow:0 18px 60px rgba(15,30,50,.35);font:14px/1.45 Inter,'Segoe UI',Arial,sans-serif;color:#18202b";
   d.innerHTML='<b style="display:block;font-size:17px;margin-bottom:8px">Резервная копия базы</b><p style="margin:0 0 16px">Не забудьте сделать резервную копию базы данных. Сохраните файл на другой диск или флешку.</p>'+
    '<div style="display:flex;gap:8px;flex-wrap:wrap;justify-content:flex-end"><button type="button" data-later style="padding:8px 14px;border:1px solid #c9d3de;border-radius:8px;background:#fff;cursor:pointer">Напомнить через час</button>'+
    '<button type="button" data-skip style="padding:8px 14px;border:1px solid #c9d3de;border-radius:8px;background:#fff;cursor:pointer">Не сегодня</button>'+
    '<button type="button" data-make style="padding:8px 14px;border:0;border-radius:8px;background:#1f6fb2;color:#fff;cursor:pointer">Сделать копию сейчас</button></div>';
   doc.body.appendChild(d);const close=()=>{try{d.close()}catch{}d.remove()};
   d.querySelector("[data-later]").onclick=()=>{try{localStorage.setItem("irBackupSnooze",String(Date.now()+36e5));localStorage.removeItem("irBackupRemind")}catch{}close()};
   d.querySelector("[data-skip]").onclick=close;
   d.querySelector("[data-make]").onclick=()=>{close();backupButton.onclick()};
   try{d.showModal()}catch{d.setAttribute("open","")}
   // the program behind other windows — the notification of Windows too
   try{const front=doc.visibilityState!=="hidden"&&doc.hasFocus(),ai=window.irProject&&window.irProject.ai;
    if(!front&&ai&&ai.invoke)ai.invoke("ai-montage:chat-notify",{title:"IR Project — резервная копия базы",body:"Не забудьте сделать резервную копию базы данных.",route:""}).catch(()=>{})}catch{}
  }
  function backupRemindDue(now){
   if(irAccess.role()!=="admin"||now.getHours()<REMIND_HOUR)return false;
   // (the page of a tab that is not the open one stays silent: its window would not be seen)
   try{const f=window.frameElement;if(f&&!f.getClientRects().length)return false}catch{}
   const day=now.toDateString();let L;try{L=localStorage}catch{return false}
   if(L.getItem("irBackupDone")===day||L.getItem("irBackupRemind")===day)return false;
   return!(Number(L.getItem("irBackupSnooze"))>now.getTime())
  }
  function backupRemindTick(){
   if(!backupRemindDue(new Date()))return;
   const show=()=>{const now=new Date();if(!backupRemindDue(now))return;try{localStorage.setItem("irBackupRemind",now.toDateString())}catch{return}backupReminder()};
   if(navigator.locks&&navigator.locks.request)navigator.locks.request("ir-backup-remind",{ifAvailable:true},lock=>{if(lock)show()}).catch(()=>{});else show()
  }
  setTimeout(backupRemindTick,20000+Math.random()*5000);setInterval(backupRemindTick,60000);
  apply()
 }
 function permissions(){if(irAccess.role()!=="admin"){alert("Настройки доступа изменяет только администратор.");return}const current=irAccess.engineer();const d=document.createElement("dialog");d.className="permissions-dialog";d.innerHTML=`<h2>Доступ инженера ПТО</h2><p>Отметьте разделы, которые инженер ПТО может изменять. Остальные доступны только для просмотра.</p><div class="permission-list">${irAccess.KEYS.map(k=>`<label><input type="checkbox" data-perm="${k}" ${current[k]?"checked":""}>${sectionNames[k]}</label>`).join("")}</div><div class="actions"><button id="permClose">Готово</button></div>`;document.body.appendChild(d);d.querySelectorAll("[data-perm]").forEach(x=>x.onchange=()=>irAccess.setEngineer(x.dataset.perm,x.checked));d.querySelector("#permClose").onclick=()=>{d.close();d.remove()};d.showModal()}
 const observer=new MutationObserver(()=>apply());observer.observe(document.getElementById("app"),{childList:true,subtree:true});window.addEventListener("hashchange",()=>setTimeout(apply,0));panel();apply();
})();

;

/* #48: src/company-profile.js */
"use strict";
(()=>{
let profile={name:"",logo:""},profileLoaded=false,brandPaintSerial=0;
const esc=v=>String(v||"").replace(/[&<>\"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
async function load(){try{profile=await irProject.company.get()||profile;if(profile.logo&&irProject.images?.optimize){const old=profile.logo,optimized=await irProject.images.optimize(old,"logo");if(optimized&&optimized!==old){profile=await irProject.company.save({...profile,logo:optimized});if(irProject.images.remove)await irProject.images.remove(old)}}}catch(e){console.warn("Company profile:",e)}finally{profileLoaded=true;await paintBrand(true)}}
async function paintBrand(force=false){
 if(!profileLoaded)return;
 const brand=document.querySelector(".brand");
 if(!brand||(!force&&(brand.dataset.companyReady==="1"||brand.dataset.companyLoading==="1")))return;
 const serial=++brandPaintSerial;
 brand.dataset.companyLoading="1";
 let logo="";
 if(profile.logo)try{logo=await irProject.images.read(profile.logo)}catch(error){console.warn("Company logo read:",error)}
 let image=null;
 if(logo){
  const candidate=document.createElement("img");
  candidate.alt=profile.name||"Логотип компании";
  candidate.src=logo;
  try{
   // Wait until the image itself is decoded, not just its IPC read.
   if(typeof candidate.decode==="function")await candidate.decode();
   else if(!candidate.complete)await new Promise((resolve,reject)=>{
    candidate.onload=resolve;candidate.onerror=reject;
   });
   if(candidate.naturalWidth>0)image=candidate;
  }catch(error){console.warn("Company logo decode:",error)}
 }
 // Ignore a stale async result when the route changes or a new logo is saved.
 if(serial!==brandPaintSerial||!brand.isConnected||document.querySelector(".brand")!==brand)return;
 if(image){
  const mark=document.createElement("div");
  mark.className="brand-mark company-logo";
  mark.appendChild(image);
  brand.classList.add("brand-logo-only");
  brand.replaceChildren(mark);
 }else{
  brand.classList.remove("brand-logo-only");
  brand.innerHTML=`<div class="brand-mark company-logo">IR</div><div><strong>${esc(profile.name||"IR Project")}</strong><span>Управление строительными объектами</span></div>`;
 }
 brand.style.cursor="pointer";
 brand.title="На главную страницу";
 brand.setAttribute("role","link");
 brand.tabIndex=0;
 brand.onclick=()=>{location.hash="/objects"};
 brand.onkeydown=e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();location.hash="/objects"}};
 brand.dataset.companyReady="1";
 delete brand.dataset.companyLoading;
 brand.removeAttribute("aria-label");
}
async function open(){if(window.irAccess?.role?.()!=="admin"){alert("Настройки профиля компании доступны только администратору.");return}let d=document.getElementById("companyDialog");if(!d){d=document.createElement("dialog");d.id="companyDialog";d.className="company-dialog";document.body.appendChild(d)}const originalLogo=profile.logo||"";let pendingLogo=originalLogo,pendingOwned="",logoUrl="";const TX=window.irFinanceTax,tax=TX?await TX.load():null;if(pendingLogo)try{logoUrl=await irProject.images.read(pendingLogo)}catch{};const discard=async()=>{if(pendingOwned)try{await irProject.images.remove(pendingOwned)}catch{}pendingOwned=""};const draw=()=>{d.innerHTML=`<form id="companyForm"><div class="form-heading"><div><h2>Профиль компании</h2><p class="form-subtitle">Фирменные данные для IR Project и документов</p></div><button type="button" class="dialog-x" id="companyClose">×</button></div><div class="company-profile-body"><div class="company-logo-editor" id="companyLogoPreview">${logoUrl?`<img src="${logoUrl}" alt="Логотип">`:`<span>Логотип не выбран</span>`}</div><div class="company-fields"><label>Название компании<input id="companyName" value="${esc(profile.name)}" placeholder="Например, ТОО «Компания»" required></label><div><button type="button" class="ghost-btn" id="companyLogoButton">${logoUrl?"Заменить логотип":"Выбрать логотип"}</button><p class="company-hint"><strong>Рекомендуемый размер: 360×120 px.</strong><br>PNG, JPG или WEBP. В IR Project сохраняется только оптимизированная версия логотипа.</p></div></div></div>${tax?`<fieldset class="company-tax"><legend>Налоги</legend><label>Налоговый режим<select id="companyTaxRegime">${Object.entries(TX.REGIMES).map(([k,v])=>`<option value="${k}" ${tax.regime===k?"selected":""}>${esc(v)}</option>`).join("")}</select></label><label class="company-tax-check"><input type="checkbox" id="companyTaxPrices" ${tax.prices_with_vat?"checked":""}> Цены по договорам — с НДС</label><details><summary>Ставки (Налоговый кодекс РК 2026)</summary><div class="company-tax-grid">${TX.FIELDS.map(([k,l])=>`<label>${esc(l)}<input data-tax="${k}" inputmode="decimal" value="${tax[k]}"></label>`).join("")}</div><p class="company-hint">Сверьте с бухгалтером. Программа сама считает по ним налоги в «Финансах» каждого объекта.</p></details></fieldset>`:""}<div class="actions"><button type="button" id="companyCancel">Отмена</button><button type="submit" class="primary">Сохранить</button></div></form>`;const close=async()=>{await discard();d.close()};d.querySelector("#companyClose").onclick=d.querySelector("#companyCancel").onclick=close;d.querySelector("#companyLogoButton").onclick=async()=>{const x=await irProject.company.selectLogo();if(!x)return;if(pendingOwned)try{await irProject.images.remove(pendingOwned)}catch{}pendingOwned=x;pendingLogo=x;logoUrl=await irProject.images.read(x);draw()};d.querySelector("#companyForm").onsubmit=async e=>{e.preventDefault();profile=await irProject.company.save({name:d.querySelector("#companyName").value,logo:pendingLogo});if(tax){const t={...tax,regime:d.querySelector("#companyTaxRegime").value,prices_with_vat:d.querySelector("#companyTaxPrices").checked};d.querySelectorAll("[data-tax]").forEach(i=>{t[i.dataset.tax]=Number(String(i.value).replace(/\s/g,"").replace(",","."))||0});try{await window.irCompanyData.set("tax",TX.norm(t))}catch(x){alert("Налоги не сохранены: "+(x?.message||x))}}if(originalLogo&&originalLogo!==pendingLogo)try{await irProject.images.remove(originalLogo)}catch{}pendingOwned="";d.close();paintBrand(true);window.dispatchEvent(new Event("ir-company-profile-updated"));try{localStorage.setItem("ir-company-profile-updated",String(Date.now()))}catch{}}};draw();d.showModal()}
window.irCompanyProfile={open};
window.addEventListener("storage",async e=>{if(e.key!=="ir-company-profile-updated")return;try{profile=await irProject.company.get()||profile;profileLoaded=true;await paintBrand(true);window.dispatchEvent(new Event("ir-company-profile-updated"))}catch(error){console.warn("Company profile refresh:",error)}});
const root=document.getElementById("app");if(root)new MutationObserver(()=>paintBrand()).observe(root,{childList:true,subtree:true});load();
})();
;

/* #49: src/object-filters.js */
"use strict";
(()=>{
  let lastSignature="";
  async function enhance(){
    const section=document.querySelector(".objects-section"),grid=section?.querySelector(".objects"),head=section?.querySelector(".section-head");
    if(!section||!grid||!head||head.dataset.filtersReady)return;
    head.dataset.filtersReady="1";
    const addButton=head.querySelector("#add");
    if(addButton&&window.irAccess?.role?.()==="guest")addButton.remove();
    const cards=[...grid.querySelectorAll(".object-card")];
    const meta=cards.map(card=>({card,id:card.dataset.object,status:card.querySelector(".status")?.textContent.trim()||"В работе"}));
    const left=head.querySelector("div");
    if(left){left.innerHTML='<div class="object-filter-tabs"><button class="object-filter active" data-filter="all">Все</button><button class="object-filter" data-filter="prep">Подготовка</button><button class="object-filter" data-filter="active">В работе</button><button class="object-filter" data-filter="done">Завершен</button></div><p class="object-count"></p>'}
    const apply=filter=>{
      let shown=0;
      meta.forEach(x=>{const visible=filter==="all"||(filter==="prep"&&x.status==="Подготовка")||(filter==="active"&&x.status!=="Завершен"&&x.status!=="Подготовка")||(filter==="done"&&x.status==="Завершен");x.card.hidden=!visible;if(visible)shown++});
      head.querySelectorAll(".object-filter").forEach(b=>b.classList.toggle("active",b.dataset.filter===filter));
      const count=head.querySelector(".object-count");if(count)count.textContent=`Показано объектов: ${shown}`;
    };
    head.querySelectorAll(".object-filter").forEach(b=>b.onclick=()=>apply(b.dataset.filter));
    apply("all");
  }
  setInterval(()=>{const sig=location.hash+":"+(document.querySelector(".objects")?.childElementCount||0)+":"+(window.irAccess?.role?.()||"");if(sig!==lastSignature){lastSignature=sig;enhance().catch(console.error)}},300);
})();

;

/* #50: src/route-indicator.js */
"use strict";
// The route label at the bottom of the window («objects/id1/…») is not shown any more (the engineer, 27.10.2026:
// «убери надпись снизу objects/id и тд, уже не нужно»); a label left by an older copy of the page is removed.
(()=>{const drop=()=>document.getElementById("routeIndicator")?.remove();drop();window.addEventListener("hashchange",drop)})();

;

;
/* #51: src/titlebar.js */
"use strict";
(async()=>{try{const v=await irProject.updater.version(),el=document.getElementById("titlebarVersion");if(el)el.textContent="("+v+")"}catch{}})();
const updateBtn=document.getElementById("titlebarUpdate");if(updateBtn)updateBtn.onclick=async()=>{
 const b=document.getElementById("checkUpdate");if(b){b.click();return}
 const dialog=document.getElementById("updateDialog");if(dialog&&typeof showUpdate==="function"){showUpdate();return}
 updateBtn.disabled=true;
 try{
  const r=await irProject.updater.check(),remote=r&&r.updateInfo&&r.updateInfo.version,current=await irProject.updater.version();
  if(!remote||remote===current){alert("У вас установлена последняя версия IR Project "+current+".");return}
  if(!await irConfirm("Доступна версия "+remote+". Обновить IR Project?"))return;
  await irProject.updater.download();await irProject.updater.install();
 }catch(e){alert("Не удалось проверить обновление: "+(e&&e.message?e.message:e))}
 finally{updateBtn.disabled=false}
};
;

/* #52: src/object-shell.js */
"use strict";
(()=>{
const root=document.getElementById("app");if(!root)return;
const names={reports:"Ежедневные отчёты","extra-works":"Доп. работы","work-types":"Виды работ",marks:"Ведомость марок",fasteners:"Ведомость метизов","executive-docs":"Испол-я докум-я",letters:"Исходящие письма",trash:"Корзина",deliveries:"Поставки",schedule:"График работ",photos:"Фотографии объекта",scheme:"Монтажная схема","ai-recognition":"ИИ-распознавание","acted-days":"Актированные дни",penalties:"Штрафы",finance:"Финансы",workers:"Работники"};
const iconPaths={
overview:'<path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V21h14V9.5"/><path d="M9 21v-6h6v6"/>',
reports:'<path d="M6 3h9l3 3v15H6z"/><path d="M15 3v4h4"/><path d="M9 11h6M9 15h6M9 19h4"/>',
"extra-works":'<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 8h8M8 12h4m-4 4h8m-5-4 1.5 1.5L17 9"/>',
"work-types":'<path d="M4 6h16M4 12h16M4 18h16"/><circle cx="8" cy="6" r="1.5"/><circle cx="16" cy="12" r="1.5"/><circle cx="10" cy="18" r="1.5"/>',
marks:'<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
fasteners:'<path d="M9 3h6v4H9z"/><path d="M12 7v14"/><path d="M9 10h6M9 13h6M9 16h6"/>',
"executive-docs":'<path d="M6 3h9l3 3v15H6z"/><path d="M15 3v3h3M9 11l2 2 4-4M9 17h6"/>',
letters:'<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>',
trash:'<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6"/>',
deliveries:'<path d="M3 6h11v10H3z"/><path d="M14 9h4l3 3v4h-7z"/><circle cx="7" cy="18" r="2"/><circle cx="18" cy="18" r="2"/>',
schedule:'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M8 3v4M16 3v4M3 10h18M8 14h3M13 14h3M8 18h3"/>',
photos:'<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m5 17 4-4 3 3 2-2 5 3"/>',
scheme:'<circle cx="5" cy="6" r="2"/><circle cx="19" cy="6" r="2"/><circle cx="12" cy="18" r="2"/><path d="M7 6h10M6.5 7.5l4 8M17.5 7.5l-4 8"/>',
"ai-recognition":'<rect x="3" y="3" width="18" height="18" rx="4"/><path d="M9 9h6v6H9zM12 1v2m0 18v2M1 12h2m18 0h2M6 6l2 2m8 8 2 2"/>',
"acted-days":'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M8 3v4M16 3v4M3 10h18"/><path d="m8 15 2.5 2.5L16 12"/>',
penalties:'<path d="M12 3 2.8 20h18.4z"/><path d="M12 9v5M12 17h.01"/>',
finance:'<rect x="3" y="6" width="18" height="14" rx="2"/><path d="M3 10h18M7 15h4M16 14h2"/>',
workers:'<circle cx="9" cy="8" r="3.2"/><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6"/><circle cx="17" cy="9" r="2.6"/><path d="M15.5 14.2c3 .2 5.5 2.6 5.5 5.8"/>'};
const svg=(key,cls="")=>`<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${iconPaths[key]||'<circle cx="12" cy="12" r="7"/>'}</svg>`;
const simpleSvg=(kind,cls="")=>kind==="back"?`<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m15 18-6-6 6-6"/></svg>`:`<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m6 15 6-6 6 6"/></svg>`;
let sidebar=null,currentObjectId="",navSerial=0;
const routeInfo=()=>{const r=(location.hash.slice(1)||"/objects").split(/[?#]/)[0];const m=r.match(/^\/objects\/object\/(\d+)(?:\/([^/]+))?/);return m?{id:m[1],key:m[2]||"overview"}:null};
function cleanupLegacyShell(){const shell=root.querySelector(":scope > .ir-object-shell");if(!shell)return;const main=shell.querySelector(":scope > .ir-object-main");const nodes=main?[...main.childNodes]:[];root.replaceChildren(...nodes)}
const fullNames={"executive-docs":"Исполнительная документация"};
function makeButton(label,key,disabled,onClick){const b=document.createElement("button");b.type="button";b.dataset.key=key;if(fullNames[key])b.title=fullNames[key];b.disabled=!!disabled;const i=document.createElement("span");i.className="nav-icon";i.innerHTML=svg(key);const t=document.createElement("span");t.className="nav-label";t.textContent=label;b.append(i,t);if(!disabled)b.onclick=onClick;return b}
function ensureSidebar(){if(sidebar&&document.body.contains(sidebar))return sidebar;sidebar=document.createElement("aside");sidebar.className="ir-object-sidebar-fixed";sidebar.innerHTML=`<button class="ir-object-brand" type="button" title="На главную страницу" aria-label="На главную страницу"><span>IR Project</span></button><button class="ir-object-all" type="button"><span class="menu-icon">${simpleSvg("back")}</span><b>Все объекты</b></button><nav class="ir-object-nav"></nav><button class="ir-object-top" type="button"><span class="menu-icon round">${simpleSvg("up")}</span><b>Наверх</b></button>`;sidebar.querySelector(".ir-object-brand").onclick=()=>location.hash="/objects";sidebar.querySelector(".ir-object-all").onclick=()=>location.hash="/objects";sidebar.querySelector(".ir-object-top").onclick=()=>window.scrollTo({top:0,behavior:"smooth"});if(window.ResizeObserver)new ResizeObserver(()=>fitTopnav()).observe(sidebar);document.body.appendChild(sidebar);paintBrand();return sidebar}
async function paintBrand(){const aside=sidebar;if(!aside)return;const host=aside.querySelector(".ir-object-brand");if(!host)return;try{const p=await irProject.company.get()||{};if(aside!==sidebar)return;if(p.logo){const u=await irProject.images.read(p.logo);if(u){const im=document.createElement("img");im.src=u;im.alt=p.name||"Логотип компании";host.replaceChildren(im);return}}const s=document.createElement("span");s.textContent=p.name||"IR Project";host.replaceChildren(s)}catch{if(aside!==sidebar)return;const s=document.createElement("span");s.textContent="IR Project";host.replaceChildren(s)}}
function setActive(key){if(!sidebar)return;const nav=sidebar.querySelector(".ir-object-nav");if(key==="ai-recognition"&&nav&&!nav.querySelector('button[data-key="ai-recognition"]'))key="scheme";sidebar.querySelectorAll(".ir-object-nav button").forEach(b=>b.classList.toggle("active",b.dataset.key===key));
fitTopnav()}
// The menu a strip on top (the scheme): the sections that do not fit go into the list «Ещё ▾» at its end, the chosen one
// always in the strip (the engineer, 06.11.2026: «сделай выпадющее меню если не вмещается»).
let moreMenu=null;
function closeMore(){if(moreMenu){moreMenu.remove();moreMenu=null}const b=sidebar&&sidebar.querySelector(".ir-object-more");if(b)b.setAttribute("aria-expanded","false")}
function fitTopnav(){
 if(!sidebar)return;const nav=sidebar.querySelector(".ir-object-nav");if(!nav)return;
 const items=[...nav.querySelectorAll(":scope>button[data-key]")];items.forEach(b=>b.hidden=false);
 let more=nav.querySelector(":scope>.ir-object-more");
 if(!document.body.classList.contains("ir-object-topnav")){if(more)more.remove();closeMore();return}
 if(!more){more=document.createElement("button");more.type="button";more.className="ir-object-more";more.setAttribute("aria-haspopup","menu");more.setAttribute("aria-expanded","false");more.innerHTML='<span class="nav-label">Ещё</span><b aria-hidden="true">▾</b>';more.onclick=e=>{e.stopPropagation();if(moreMenu){closeMore();return}openMore(more)}}
 nav.append(more);more.hidden=true;
 if(nav.scrollWidth<=nav.clientWidth+1){closeMore();return}
 more.hidden=false;
 for(let i=items.length-1;i>=0&&nav.scrollWidth>nav.clientWidth+1;i--)if(!items[i].classList.contains("active"))items[i].hidden=true;
 if(moreMenu)openMore(more)
}
function openMore(more){
 closeMore();const hidden=[...sidebar.querySelectorAll(".ir-object-nav>button[data-key][hidden]")];if(!hidden.length)return;
 moreMenu=document.createElement("div");moreMenu.className="ir-object-more-menu";moreMenu.setAttribute("role","menu");
 hidden.forEach(b=>{const c=b.cloneNode(true);c.hidden=false;c.setAttribute("role","menuitem");c.onclick=()=>{closeMore();b.click()};moreMenu.append(c)});
 const r=more.getBoundingClientRect();moreMenu.style.top=Math.round(r.bottom+4)+"px";moreMenu.style.right=Math.max(6,Math.round(innerWidth-r.right))+"px";
 document.body.append(moreMenu);more.setAttribute("aria-expanded","true")
}
document.addEventListener("pointerdown",e=>{if(moreMenu&&!moreMenu.contains(e.target)&&!(e.target.closest&&e.target.closest(".ir-object-more")))closeMore()},true);
document.addEventListener("keydown",e=>{if(e.key==="Escape"&&moreMenu)closeMore()});
async function buildNav(info){const aside=ensureSidebar(),nav=aside.querySelector(".ir-object-nav"),token=++navSerial;nav.replaceChildren();nav.append(makeButton("Обзор объекта","overview",false,()=>location.hash=`/objects/object/${info.id}`));let sections=[],schemeVisible=false;try{sections=await irProject.data.sections.get(info.id)||[]}catch{}try{const wt=await irProject.data.forObject(info.id).section("work-types").list();schemeVisible=Array.isArray(wt)&&wt.some(r=>r?.data?.scheme_enabled===true)}catch{}let archived=false;try{archived=!!(await window.irArchive?.isArchive(info.id))}catch{}if(token!==navSerial||aside!==sidebar||currentObjectId!==info.id)return;if(archived){nav.querySelector('button[data-key="overview"] .nav-label').textContent="Карточка объекта";setActive(info.key);return}// «ИИ-распознавание» opens from the montage scheme it fills (the engineer, 27.10.2026); in the menu only while the scheme is not.
const schemeShown=schemeVisible&&sections.some(s=>s.section_key==="scheme");const seen=k=>!window.irAccess?.canView||irAccess.canView(k);for(const s of sections){const key=s.section_key;if(key==="scheme"&&!schemeVisible||key==="ai-recognition")continue;const label=names[key]||s.title||key;if(seen(key))nav.append(makeButton(label,key,!s.enabled,()=>location.hash=`/objects/object/${info.id}/${encodeURIComponent(key)}`));if(key==="reports")if(seen("extra-works"))nav.append(makeButton("Доп. работы","extra-works",false,()=>location.hash=`/objects/object/${info.id}/extra-works`));if(key==="marks")if(seen("fasteners"))nav.append(makeButton("Ведомость метизов","fasteners",!s.enabled,()=>location.hash=`/objects/object/${info.id}/fasteners`));if(key==="marks"){if(seen("executive-docs"))nav.append(makeButton(names["executive-docs"],"executive-docs",false,()=>location.hash=`/objects/object/${info.id}/executive-docs`));if(seen("letters"))nav.append(makeButton(names.letters,"letters",false,()=>location.hash=`/objects/object/${info.id}/letters`));}if(key==="marks"&&!schemeShown)if(seen("ai-recognition"))nav.append(makeButton("ИИ-распознавание","ai-recognition",false,()=>location.hash=`/objects/object/${info.id}/ai-recognition`))}if(!schemeShown&&!sections.some(s=>s.section_key==="marks"))if(seen("ai-recognition"))nav.append(makeButton("ИИ-распознавание","ai-recognition",false,()=>location.hash=`/objects/object/${info.id}/ai-recognition`));if(!sections.some(s=>s.section_key==="marks")){if(seen("executive-docs"))nav.append(makeButton(names["executive-docs"],"executive-docs",false,()=>location.hash=`/objects/object/${info.id}/executive-docs`));if(seen("letters"))nav.append(makeButton(names.letters,"letters",false,()=>location.hash=`/objects/object/${info.id}/letters`));}if(!sections.some(s=>s.section_key==="reports"))if(seen("extra-works"))nav.append(makeButton("Доп. работы","extra-works",false,()=>location.hash=`/objects/object/${info.id}/extra-works`));// «Работники» объекта (инженер 02.12.2026): работники из общего списка компании, src/workers-page.js.
if(window.irWorkersPage&&seen("workers"))nav.append(makeButton(names.workers,"workers",false,()=>location.hash=`/objects/object/${info.id}/workers`));// Корзина объекта: удалённое за 7 дней (src/trash-page.js).
nav.append(makeButton(names.trash,"trash",false,()=>location.hash=`/objects/object/${info.id}/trash`));setActive(info.key)}
// (the montage scheme and its «ИИ-распознавание»: the menu a strip on top, the scheme over the whole width — the engineer,
// 06.11.2026 «левое меню сделаем сверху, чтобы была сама схема на всю страницу»; object-shell.css; ранее завершённый объект — тоже полосой сверху, 12.11.2026: «убери левое меню и баннер, сделай вверху меню как в монтажной схеме»)
function routeClasses(info){document.body.classList.toggle("ir-object-route",!!info);document.body.classList.toggle("ir-object-overview",!!info&&info.key==="overview");document.body.classList.toggle("ir-object-topnav",!!info&&(info.key==="scheme"||info.key==="ai-recognition"||info.key==="overview"&&window.irArchive?.known?.get(String(info.id))===true))}
function leaveObject(){closeMore();routeClasses(null);currentObjectId="";navSerial++;if(sidebar){sidebar.remove();sidebar=null}}
// Leaving the object: the menu stays until the next page has put its content in (it was taken away at once, and the
// object page stood there without it while the list of objects loaded — the engineer 02.11.2026).
let leaving=null;
function stopLeaving(){if(leaving){leaving.observer.disconnect();clearTimeout(leaving.timer);leaving=null}}
function leaveWhenReady(){if(!sidebar){leaveObject();return}if(leaving)return;const done=()=>{stopLeaving();if(!routeInfo())leaveObject()};const observer=new MutationObserver(()=>{if(root.querySelector(".home-shell"))done()});observer.observe(root,{childList:true,subtree:true});leaving={observer,timer:setTimeout(done,4000)}}
function apply(){cleanupLegacyShell();const info=routeInfo();if(!info){leaveWhenReady();return}stopLeaving();routeClasses(info);ensureSidebar();if(currentObjectId!==info.id){currentObjectId=info.id;buildNav(info)}else setActive(info.key)}
window.addEventListener("ir-company-profile-updated",()=>{if(sidebar)paintBrand()});window.addEventListener("hashchange",apply);window.addEventListener("ir-work-types-changed",e=>{const id=String(e?.detail?.objectId||"");if(id&&id===currentObjectId){const info=routeInfo();if(info)buildNav(info)}});apply();
})();

;

/* #53: src/select-ui.js */
"use strict";
window.irSelectUI=(()=>{
 const openState={api:null};
 const isSelect=x=>x&&x.tagName==="SELECT"&&!x.multiple;
 const optionText=o=>String(o?.textContent||"").trim();
 const close=api=>{
  if(!api)return;
  api.menu.hidden=true;
  api.wrap.classList.remove("open");
  api.trigger.setAttribute("aria-expanded","false");
  if(openState.api===api)openState.api=null;
 };
 const closeOpen=()=>close(openState.api);
 const place=api=>{
  if(!api||api.menu.hidden||!api.trigger.isConnected)return;
  const r=api.trigger.getBoundingClientRect(),vw=window.innerWidth,vh=window.innerHeight,gap=6,pad=8;
  // (as wide as its longest line, up to 520 — a long name of a kind of works wrapped into three lines in a narrow menu)
  api.menu.style.width="max-content";const natural=(api.menu.offsetWidth||0)+14;
  const width=Math.min(Math.max(180,r.width,Math.min(520,natural)),vw-2*pad),below=vh-r.bottom-gap-pad,above=r.top-gap-pad;
  const want=Math.min(280,Math.max(120,api.menu.scrollHeight||180));
  const up=below<want&&above>below;
  const maxH=Math.max(90,Math.min(280,up?above:below));
  const left=Math.max(pad,Math.min(r.left,vw-width-pad));
  api.menu.style.width=width+"px";
  api.menu.style.maxHeight=maxH+"px";
  api.menu.style.left=left+"px";
  api.menu.style.top=up?Math.max(pad,r.top-gap-maxH)+"px":Math.min(vh-pad,r.bottom+gap)+"px";
  api.menu.classList.toggle("open-up",up);
 };
 const renderMenu=api=>{
  const select=api.select;
  api.menu.innerHTML=[...select.options].map((o,i)=>`<button type="button" data-index="${i}" class="${o.selected?"selected":""}${o.dataset.exhausted==="1"?" exhausted":""}" ${o.disabled?"disabled":""}><span>${optionText(o)}</span>${o.selected?'<i>✓</i>':""}</button>`).join("");
 };
 const refresh=api=>{
  const s=api.select,o=s.options[s.selectedIndex];
  api.trigger.querySelector("span").textContent=optionText(o)||"Выберите";
  api.trigger.disabled=Boolean(s.disabled);
  api.wrap.classList.toggle("disabled",Boolean(s.disabled));
  if(!api.menu.hidden){renderMenu(api);requestAnimationFrame(()=>place(api))}
 };
 const open=api=>{
  if(api.select.disabled)return;
  if(openState.api&&openState.api!==api)close(openState.api);
  renderMenu(api);
  api.menu.hidden=false;
  api.wrap.classList.add("open");
  api.trigger.setAttribute("aria-expanded","true");
  openState.api=api;
  requestAnimationFrame(()=>place(api));
 };
 const enhance=select=>{
  if(!isSelect(select)||select.classList.contains("ir-global-native")||select.classList.contains("ir-pretty-native")||select.dataset.nativeSelect==="1")return;
  select.classList.add("ir-global-native");
  const wrap=document.createElement("div");wrap.className="ir-global-select";
  const trigger=document.createElement("button");trigger.type="button";trigger.className="ir-global-select-trigger";trigger.setAttribute("aria-haspopup","listbox");trigger.setAttribute("aria-expanded","false");trigger.innerHTML="<span></span><i></i>";
  wrap.appendChild(trigger);select.insertAdjacentElement("afterend",wrap);
  const host=select.closest("dialog")||document.body,menu=document.createElement("div");menu.className="ir-global-select-menu";menu.setAttribute("role","listbox");menu.hidden=true;host.appendChild(menu);
  const api={select,wrap,trigger,menu,refresh:null,close:null};api.refresh=()=>refresh(api);api.close=()=>close(api);select._irSelectUI=api;
  trigger.onclick=e=>{e.preventDefault();e.stopPropagation();menu.hidden?open(api):close(api)};
  trigger.onkeydown=e=>{
   if(["ArrowDown","ArrowUp","Enter"," "].includes(e.key)){e.preventDefault();if(menu.hidden)open(api);const enabled=[...menu.querySelectorAll("button:not(:disabled)")];if(!enabled.length)return;const active=document.activeElement,at=enabled.indexOf(active),next=e.key==="ArrowUp"?Math.max(0,at<=0?enabled.length-1:at-1):Math.min(enabled.length-1,at<0?0:at+1);enabled[next]?.focus()}
   if(e.key==="Escape"){e.preventDefault();close(api);trigger.focus()}
  };
  menu.onclick=e=>{
   const b=e.target.closest("button[data-index]");if(!b||b.disabled)return;
   e.preventDefault();e.stopPropagation();
   const idx=Number(b.dataset.index),opt=select.options[idx];if(!opt)return;
   select.selectedIndex=idx;
   select.dispatchEvent(new Event("input",{bubbles:true}));
   select.dispatchEvent(new Event("change",{bubbles:true}));
   refresh(api);close(api);trigger.focus();
  };
  menu.onkeydown=e=>{
   const enabled=[...menu.querySelectorAll("button:not(:disabled)")],at=enabled.indexOf(document.activeElement);
   if(e.key==="ArrowDown"){e.preventDefault();enabled[Math.min(enabled.length-1,at+1)]?.focus()}
   if(e.key==="ArrowUp"){e.preventDefault();enabled[Math.max(0,at-1)]?.focus()}
   if(e.key==="Escape"){e.preventDefault();close(api);trigger.focus()}
   if(e.key==="Enter"||e.key===" "){const b=document.activeElement;if(b?.matches?.("button[data-index]")){e.preventDefault();b.click()}}
  };
  select.addEventListener("change",()=>refresh(api));
  select.addEventListener("invalid",()=>{wrap.classList.add("invalid");setTimeout(()=>wrap.classList.remove("invalid"),1400)});
  const mo=new MutationObserver(()=>refresh(api));mo.observe(select,{attributes:true,childList:true,subtree:true,characterData:true});api.mo=mo;
  refresh(api);
 };
 const scan=root=>{
  if(!root)return;
  if(isSelect(root))enhance(root);
  root.querySelectorAll?.("select").forEach(enhance);
 };
 // A select gone from the page (a panel drawn anew — the montage scheme redraws its header and card) takes its menu away.
 const drop=root=>{const list=isSelect(root)?[root]:[...(root.querySelectorAll?.("select.ir-global-native")||[])];
  list.forEach(s=>{const api=s._irSelectUI;if(!api||s.isConnected)return;if(openState.api===api)openState.api=null;api.menu.remove();api.mo?.disconnect();s._irSelectUI=null})};
 const refreshAll=root=>(root||document).querySelectorAll?.("select.ir-global-native").forEach(s=>s._irSelectUI?.refresh());
 document.addEventListener("mousedown",e=>{const api=openState.api;if(api&&!api.wrap.contains(e.target)&&!api.menu.contains(e.target))close(api)},true);
 document.addEventListener("change",e=>{if(isSelect(e.target))e.target._irSelectUI?.refresh()},true);
 window.addEventListener("resize",()=>place(openState.api));
 window.addEventListener("scroll",()=>place(openState.api),true);
 const observer=new MutationObserver(muts=>{
  for(const m of muts){
   if(m.type==="childList"){m.addedNodes.forEach(n=>n.nodeType===1&&scan(n));m.removedNodes.forEach(n=>n.nodeType===1&&drop(n))}
   if(m.type==="attributes"&&m.target.tagName==="DIALOG"&&m.target.hasAttribute("open"))requestAnimationFrame(()=>refreshAll(m.target));
  }
 });
 const start=()=>{scan(document);observer.observe(document.documentElement,{childList:true,subtree:true,attributes:true,attributeFilter:["open"]})};
 if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",start,{once:true});else start();
 return{scan,refreshAll,closeOpen};
})();
;

/* #54: src/object-overview-right-column.js */
"use strict";
/* Object overview right column, version 1.7.73.
 * Move existing module WRAPPERS, not their interactive children:
 * report toggles, photos, delivery filters and graph links keep their handlers.
 * Source sections and database records are never changed.
 */
(()=>{
 const app=document.getElementById("app");if(!app)return;
 const routeId=()=>String((location.hash||"").match(/^#?\/objects\/object\/(\d+)\/?$/)?.[1]||"");
 const blocks=[
  ["reports",".object-overview-reports"],
  ["deliveries",".object-overview-deliveries-wrap"],
  ["schedule",".object-overview-dashboard"],
  ["marks",".object-overview-marks-wrap"],
  ["analysis",".object-overview-admin-analysis"]
 ];
 const cards=[
  ["reports","Последние отчёты","Последние ежедневные отчёты"],
  ["photos","Фото","Последние фотографии из отчётов"],
  ["deliveries","Накладные","Последние поставки по объекту"],
  ["schedule","График работ","План и выполнение по видам работ"],
  ["supply","График поставок","Поставлено и смонтировано"],
  ["marks","Ведомость марок","Монтаж, остатки и готовность"],
  ["acted","Актированные дни","Причины остановки работ"],
  ["penalties","Штрафы","Суммы и причины штрафов"]
 ];
 let pending=false,lastId="";
 function queue(){
  if(pending)return;
  pending=true;
  requestAnimationFrame(()=>{pending=false;apply()});
 }
 function childrenFor(right){
  const report=right.querySelector(".object-overview-reports"),
   delivery=right.querySelector(".object-overview-deliveries-wrap"),
   schedule=right.querySelector(".object-overview-dashboard"),
   marks=right.querySelector(".object-overview-marks-wrap"),
   analysis=right.querySelector(".object-overview-admin-analysis");
  const overviewMarks=report?.querySelector(".oor-marks-card");
  const detailedMarks=marks?.querySelector(".object-overview-marks-card");
  return {
   reports:!!report?.querySelector(".oor2-card:not(.oor2-photo-card):not(.oor-marks-card)"),
   photos:!!report?.querySelector(".oor2-photo-card"),
   deliveries:!!delivery?.querySelector(".ood-deliveries"),
   schedule:!!schedule?.querySelector(".object-overview-schedule"),
   supply:!!delivery?.querySelector(".ood-comparison"),
   marks:!!(detailedMarks||overviewMarks),
   acted:!!analysis?.querySelector(".ooa-acted"),
   penalties:!!analysis?.querySelector(".ooa-penalties"),
   detailedMarks:!!detailedMarks
  };
 }
 function makeLayout(id,anchor){
  const shell=document.createElement("section");
  shell.className="ir-object-overview-layout";shell.dataset.objectId=id;
  const left=document.createElement("aside");
  left.className="ir-object-overview-left";
  left.setAttribute("aria-label","Сводка объекта");
  const heading=document.createElement("div");heading.className="ir-object-overview-sidehead";
  heading.innerHTML="<h2>Сводка объекта</h2><p>Готовность, ресурсы и погода</p>";
  left.appendChild(heading);
  const right=document.createElement("div");
  right.className="ir-object-overview-right";
  right.setAttribute("aria-label","Разделы объекта");
  for(const [key,title,subtitle] of cards){
   const fallback=document.createElement("section");
   fallback.className="ir-object-overview-placeholder";fallback.dataset.panel=key;
   fallback.innerHTML="<div><h2>"+title+"</h2><p>"+subtitle+"</p></div><span>Раздел пока не отображается</span>";
   right.appendChild(fallback);
  }
  shell.append(left,right);
  app.insertBefore(shell,anchor);
  return shell;
 }
 function apply(){
  const id=routeId();if(!id){lastId="";return}
  const dashboard=app.querySelector(".object-overview-dashboard");
  if(!dashboard)return;
  const existing=app.querySelector(":scope > .ir-object-overview-layout");
  let layout=existing;
  if(layout&&layout.dataset.objectId!==id){layout.remove();layout=null}
  if(!layout){
   const anchor=app.contains(dashboard)?dashboard:null;
   layout=makeLayout(id,anchor);
  }
  lastId=id;
  const left=layout.querySelector(".ir-object-overview-left"),right=layout.querySelector(".ir-object-overview-right");
  const stats=app.querySelector(".object-overview-top-stats");
  if(stats&&stats.parentElement!==left)left.append(stats);
  for(const [,selector] of blocks){
   const wrapper=app.querySelector(selector);
   if(wrapper&&wrapper.parentElement!==right)right.append(wrapper);
  }
  const present=childrenFor(right);
  layout.classList.toggle("ir-object-overview-has-marks",present.detailedMarks);
  for(const card of right.querySelectorAll(":scope > .ir-object-overview-placeholder")){
   card.hidden=Boolean(present[card.dataset.panel]);
  }
 }
 const observer=new MutationObserver(queue);
 observer.observe(app,{subtree:true,childList:true});
 window.addEventListener("hashchange",queue);
 window.addEventListener("ir-project-object-updated",queue);
 queue();
})();

;

/* #55: src/workers-page.js */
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
 const canEdit=()=>window.irAccess?.role?.()==="admin";
 // свои виды удостоверений (инженер 02.12.2026 «если другое, то вписать и сохраняется то что добавил») — в списке kinds
 let savedKinds=[],savedPos=[],savedIss=[],savedTerms={};
 const POS=["Монтажник","Электрогазосварщик","Стропальщик","Машинист крана","Прораб","Мастер","Инженер ПТО","Водитель"];
 async function load(){try{const v=await window.irCompanyData.get("workers",true);savedKinds=Array.isArray(v?.kinds)?v.kinds.map(String):[];savedPos=Array.isArray(v?.positions)?v.positions.map(String):[];savedIss=Array.isArray(v?.issuers)?v.issuers.map(String):[];savedTerms=v?.terms&&typeof v.terms==="object"?{...v.terms}:{};return Array.isArray(v?.list)?v.list:[]}catch{return[]}}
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
 const kindsOf=list=>[...new Set([...KINDS,...savedKinds,...list.flatMap(w=>(w.certs||[]).map(c=>String(c.kind||"").trim()))].filter(Boolean))];
 // удостоверения, у которых срок кончился или кончается в ближайшие 30 дней
 function attention(list){const out=[];for(const w of list)for(const c of w.certs||[]){const s=stateOf(c);if(s!=="ok")out.push({w,c,s,d:daysLeft(c.until)})}return out.sort((a,b)=>a.d-b.d)}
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
   const shown=list.filter(w=>(!q||[w.name,w.position,...(w.certs||[]).map(c=>c.kind+" "+c.number)].join(" ").toLowerCase().includes(q))&&(filter==="all"||(w.certs||[]).some(c=>stateOf(c)===filter))).sort((a,b)=>String(a.name).localeCompare(String(b.name),"ru"));
   const rows=shown.map(w=>`<div class="workers-row"><div><b>${esc(w.name)}</b><small>${esc(w.position||"—")}</small>${others(w).length?`<small class="workers-objs">${oid?"Также на объектах":"Объекты"}: ${esc(others(w).join(", "))}</small>`:""}</div><div class="workers-certs">${(w.certs||[]).length?(w.certs||[]).slice().sort((a,b)=>daysLeft(a.until)-daysLeft(b.until)).map(c=>{const s=stateOf(c),d=daysLeft(c.until);return`<span class="workers-cert ${s}" title="${esc([c.number&&"№ "+c.number,c.issuer,c.issued&&"выдано "+dmy(c.issued)].filter(Boolean).join(", "))}"><b>${esc(c.kind||"Квалификационное удостоверение")}</b> ${c.until?(s==="bad"?"просрочено с "+dmy(c.until):"до "+dmy(c.until)+(s==="soon"?` · осталось ${d} дн.`:"")):"бессрочно"}</span>`}).join(""):'<span class="workers-none">Квалификационных удостоверений нет</span>'}${(w.ppe||[]).length?`<div class="workers-ppe"><span class="workers-ppe-t">Спецодежда и СИЗ</span>${(()=>{const g=new Map();for(const x of (w.ppe||[]).slice().sort((a,b)=>String(b.date||"").localeCompare(String(a.date||"")))){const k=String(x.date||"");if(!g.has(k))g.set(k,[]);g.get(k).push(`${x.item}${Number(x.qty)>1?" × "+x.qty:""}`)}return[...g].map(([d,l])=>`<div class="workers-ppe-g">${d?`<i>${esc(dmy(d))}</i>`:""}<span>${esc(l.join(", "))}</span></div>`).join("")})()}</div>`:""}</div>${canEdit()?`<div class="workers-actions"><button type="button" data-w-edit="${esc(w.id)}" title="Изменить">✎</button>${oid?`<button type="button" class="danger" data-w-out="${esc(w.id)}" title="Убрать из объекта">×</button>`:`<button type="button" class="danger" data-w-del="${esc(w.id)}" title="Удалить">×</button>`}</div>`:"<div></div>"}</div>`).join("");
   app.innerHTML=`<div class="workers-page"><div class="workers-head${oid?" obj":""}">${oid?"":'<button class="back" id="workersBack">← Назад</button>'}<div><h1>${oid?"Работники объекта":"Все работники компании"}</h1><p>${oid?"Работник добавляется из общего списка компании — его можно взять и на другой объект":"Квалификационные удостоверения и сроки действия"}</p></div>${canEdit()?'<button type="button" class="primary" id="workersAdd">＋ Добавить работника</button>':""}</div>
   ${att.length?`<div class="workers-alert"><b>${bad?`Просрочено удостоверений: ${bad}`:""}${bad&&soon?" · ":""}${soon?`Истекает в ближайшие ${SOON} дней: ${soon}`:""}</b><span>${att.slice(0,6).map(x=>`${esc(x.w.name)} — ${esc(x.c.kind)} ${x.s==="bad"?"просрочено":"до "+dmy(x.c.until)}`).join("; ")}${att.length>6?"…":""}</span></div>`:""}
   <div class="workers-bar"><input id="workersSearch" placeholder="Поиск: ФИО, должность, удостоверение" value="${esc(query)}"><div class="finance-chips">${[["all","Все · "+list.length],["soon","Истекают · "+soon],["bad","Просрочены · "+bad]].map(([k,t])=>`<button type="button" data-w-filter="${k}" class="${filter===k?"on":""}">${t}</button>`).join("")}</div></div>
   <section class="workers-card"><div class="workers-row workers-row-head"><span>Работник</span><span>Квалификационные удостоверения</span><span></span></div>${rows||`<div class="finance-empty">${list.length?"Никого не найдено":oid?"На объекте пока нет работников — «＋ Добавить работника»":"Работники пока не добавлены"}</div>`}</section>${dialogHtml()}${oid&&canEdit()?pickHtml():""}</div>`;
   const back=document.getElementById("workersBack");if(back)back.onclick=()=>history.length>1?history.back():location.hash="/objects";
   const s=document.getElementById("workersSearch");s.oninput=()=>{query=s.value;const pos=s.selectionStart;draw();const n=document.getElementById("workersSearch");n.focus();n.setSelectionRange(pos,pos)};
   document.querySelectorAll("[data-w-filter]").forEach(b=>b.onclick=()=>{filter=b.dataset.wFilter;draw()});
   if(!canEdit())return;
   document.getElementById("workersAdd").onclick=()=>oid?pick():edit(null);
   document.querySelectorAll("[data-w-out]").forEach(b=>b.onclick=async()=>{const w=all.find(x=>x.id===b.dataset.wOut);if(!w||!await irConfirm(`Убрать «${w.name}» из этого объекта? В общем списке работников он останется.`))return;w.objects=(w.objects||[]).map(String).filter(x=>x!==oid);await store();draw()});
   document.querySelectorAll("[data-w-edit]").forEach(b=>b.onclick=()=>edit(list.find(w=>w.id===b.dataset.wEdit)));
   document.querySelectorAll("[data-w-del]").forEach(b=>b.onclick=async()=>{const w=list.find(x=>x.id===b.dataset.wDel);if(!w||!await irConfirm(`Удалить работника «${w.name}» вместе с его удостоверениями?`))return;all=all.filter(x=>x!==w);await store();draw()});
  };
  const store=async()=>{savedKinds=kindsOf(all).filter(k=>!KINDS.includes(k));savedPos=posOf(all).filter(k=>!POS.includes(k));savedIss=issOf(all);savedTerms=termsOf(all);await window.irCompanyData.set("workers",{list:all,kinds:savedKinds,positions:savedPos,issuers:savedIss,terms:savedTerms,at:new Date().toISOString()});list=all.filter(w=>inObj(w,oid));paintBadge()};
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
  const certRow=(c={})=>`<div class="workers-cert-row" data-id="${esc(c.id||uid())}"><label>Вид<select name="kindPick">${kindsOf(all).map(k=>`<option${k===(c.kind||KINDS[0])?" selected":""}>${esc(k)}</option>`).join("")}<option value="__other">Другое — вписать…</option></select><input name="kind" value="${esc(c.kind||KINDS[0])}" placeholder="Впишите вид удостоверения" hidden></label><label>№<input name="number" value="${esc(c.number||"")}"></label><label>Кем выдано<input name="issuer" list="workerIssuers" autocomplete="off" placeholder="Выберите или впишите" value="${esc(c.issuer||"")}"></label><label>Выдано<input type="date" name="issued" value="${esc(c.issued||"")}"></label><label>Срок действия<select name="term">${termOpts(c.id?c:{term:termsOf(all)[c.kind||KINDS[0]]||""})}</select><input type="hidden" name="until" value="${esc(c.until||"")}"></label><label class="workers-renew" title="Продлить по сроку действия: новая дата выдачи — день окончания прежнего (если он уже прошёл — сегодня), прежнее удостоверение сохранится в истории"><input type="checkbox" name="renew"${c.id&&c.issued?"":" disabled"}>Продлить</label><button type="button" class="finance-item-remove" title="Удалить">×</button>${(c.history||[]).length?`<small class="workers-cert-hist">Прежние: ${c.history.slice(-3).reverse().map(h=>`${h.number?"№ "+esc(h.number)+", ":""}${dmy(h.issued)}${h.until?" – "+dmy(h.until):""}`).join("; ")}${c.history.length>3?` и ещё ${c.history.length-3}`:""}</small>`:""}</div>`;
  function edit(w){
   const d=document.getElementById("workerDialog"),f=document.getElementById("workerForm"),box=document.getElementById("workerCerts"),err=document.getElementById("workerError");
   f.reset();err.hidden=true;document.getElementById("workerTitle").textContent=w?"Изменить работника":"Новый работник";
   for(const k of["name","position"])f.elements[k].value=w?.[k]||"";document.getElementById("workerPositions").innerHTML=posOf(all).map(p=>`<option value="${esc(p)}">`).join("");document.getElementById("workerIssuers").innerHTML=issOf(all).map(p=>`<option value="${esc(p)}">`).join("");
   box.innerHTML=(w?.certs||[]).map(certRow).join("");
   const bindRows=()=>{box.querySelectorAll(".finance-item-remove").forEach(b=>b.onclick=()=>b.closest(".workers-cert-row").remove());box.querySelectorAll('[name="kindPick"]').forEach(sel=>{const inp=sel.parentElement.querySelector('[name="kind"]');const ts=sel.closest(".workers-cert-row").querySelector('[name="term"]'),fit=()=>{const t=termsOf(all)[inp.value.trim()];if(t&&ts&&ts.value!=="keep"&&[...ts.options].some(o=>o.value===t))ts.value=t};sel.onchange=()=>{if(sel.value==="__other"){inp.value="";inp.hidden=false;inp.focus()}else{inp.value=sel.value;inp.hidden=true;fit()}};inp.onchange=fit});box.querySelectorAll('[name="renew"]').forEach(cb=>{const row=cb.closest(".workers-cert-row"),iss=row.querySelector('[name="issued"]'),ts=row.querySelector('[name="term"]'),un=row.querySelector('[name="until"]');cb.onchange=()=>{if(cb.checked){row.dataset.prev=JSON.stringify({issued:iss.value,term:ts.value,until:un.value});const t=today(),u=un.value;iss.value=u&&u>t?u:t;if(ts.value==="keep"){const k=row.querySelector('[name="kind"]').value.trim(),m=termsOf(all)[k],y=Math.round((new Date(u)-new Date(JSON.parse(row.dataset.prev).issued))/31557600000);ts.value=m||String(y>=1&&y<=7?y:1)}row.classList.add("renewing")}else if(row.dataset.prev){const p=JSON.parse(row.dataset.prev);iss.value=p.issued;ts.value=p.term;un.value=p.until;delete row.dataset.prev;row.classList.remove("renewing")}}})};
   bindRows();
   document.getElementById("workerAddCert").onclick=()=>{box.insertAdjacentHTML("beforeend",certRow());bindRows();box.lastElementChild.querySelector("input").focus()};
   document.getElementById("workerX").onclick=document.getElementById("workerCancel").onclick=()=>d.close();
   f.onsubmit=async e=>{e.preventDefault();err.hidden=true;const name=String(f.elements.name.value||"").trim();if(!name){err.textContent="Укажите ФИО.";err.hidden=false;return}
    const certs=[...box.querySelectorAll(".workers-cert-row")].map(r=>{const g=k=>String(r.querySelector(`[name="${k}"]`).value||"").trim();const old=(w?.certs||[]).find(c=>c.id===r.dataset.id);const term=g("term"),issued=g("issued"),until=term==="keep"?g("until"):term==="inf"?"":addYears(issued,Number(term));const ren=r.querySelector('[name="renew"]')?.checked&&old,hist=[...(old?.history||[]),...(ren?[{number:old.number||"",issuer:old.issuer||"",issued:old.issued||"",until:old.until||"",renewed:today()}]:[])];return{id:r.dataset.id,kind:g("kind"),number:g("number"),issuer:g("issuer"),issued,until,term:term==="keep"?"":term,...(old?.exp?{exp:old.exp}:{}),...(hist.length?{history:hist}:{})}}).filter(c=>c.kind||c.number||c.issued||c.until);
    const noDate=certs.find(c=>c.term&&c.term!=="inf"&&!c.issued);if(noDate){err.textContent="Укажите дату выдачи — от неё считается срок действия.";err.hidden=false;return}
    const bad=certs.find(c=>!c.kind);if(bad){err.textContent="Укажите вид каждого удостоверения.";err.hidden=false;return}
    const rec={id:w?.id||uid(),objects:w?(w.objects||[]):oid?[oid]:[],name,position:String(f.elements.position.value||"").trim(),iin:w?.iin||"",phone:w?.phone||"",certs,ppe:w?.ppe||[]};
    try{all=w?all.map(x=>x===w?rec:x):[...all,rec];await store();d.close();draw()}catch(x){err.textContent=String(x?.message||x);err.hidden=false}};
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
 window.irWorkers={load,attention,paintBadge};
 window.addEventListener("ir-company-data-changed",()=>{paintBadge();const m=location.hash.match(/^#\/objects\/object\/(\d+)\/workers$/);if(location.hash==="#/workers")page();else if(m)page(m[1])});
 setTimeout(()=>{remind().catch(()=>{})},8000);
})();

;
