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
 // A day without works says which works were not done (инженер 12.12.2026: «пишет работы не проводились, надо написать
 // Монтажные работы не проводились — если это монтаж»): by the work types of the object — монтаж → «Монтажные работы
 // не проводились», изготовление → «Работы по изготовлению не проводились», only one other work type → by its name.
 const NO_WORK="Работы не проводились",noWorkCache=new Map();
 const workCategory=r=>{const d=r?.data||r||{},saved=String(d.work_category||"");if(["installation","fabrication","other"].includes(saved))return saved;const name=normalizeName(d.work_type||r?.title||""),raw=String(d.work_type||r?.title||"").trim().toLowerCase();if(String(d.unit||"").trim().toLowerCase()==="услуга"||d.accounting_type==="service"||d.has_marks===false)return"other";if(raw.includes("изготов"))return"fabrication";if(raw.includes("монтаж")||workKind(name))return"installation";return"other"};
 const noWorkText=list=>{
  const rows=(Array.isArray(list)?list:[]).filter(r=>r&&!(r.data||r).deleted&&!(r.data||r).hidden),cats=new Set(rows.map(workCategory));
  if(cats.has("installation")&&cats.has("fabrication"))return"Монтажные работы и работы по изготовлению не проводились";
  if(cats.has("installation"))return"Монтажные работы не проводились";
  if(cats.has("fabrication"))return"Работы по изготовлению не проводились";
  const names=[...new Set(rows.map(r=>String((r.data||r).work_type||r.title||"").trim()).filter(Boolean))];
  return names.length===1?"Работы «"+names[0]+"» не проводились":NO_WORK
 };
 window.irWorkNames.noWorkText=noWorkText;
 window.irWorkNames.noWork=oid=>noWorkCache.get(String(oid??""))||NO_WORK;
 window.irWorkNames.primeNoWork=async oid=>{const id=String(oid??"");if(!id)return NO_WORK;try{const list=await window.irProject?.data?.forObject(id)?.section("work-types")?.list();if(Array.isArray(list))noWorkCache.set(id,noWorkText(list))}catch(_e){}return window.irWorkNames.noWork(id)};
 window.irWorkNames.setNoWork=(oid,list)=>{const t=noWorkText(list);if(oid!=null)noWorkCache.set(String(oid),t);return t};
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