"use strict";
/*
 * IR Project: «Справочник» — данные для страницы (инженер 23.12.2026: «создай в программе справочник, в который будешь все
 * записывать, полностью, узлы, стыки, сварки, метизы, нащельники, фасонки, обрезки»).
 *  - knowledge/global/handbook.json — карточки с чертежами, handbook-albums.json — перечень альбомов типовых серий;
 *  - металлопрокат, профлист, метизы, стали, перечень узлов — из того же knowledge/global, второй раз не хранятся;
 *  - узлы объекта — из комплектов чертежей (knowledge/sets, закрытое хранилище), если они пришли на этот компьютер;
 *  - handbook-sheets.json — узлы и листы альбомов по содержанию серий: [обозначение, название, лист, 1 — лист примерно];
 *  - «Нормы РК» — standards-registry.json: что действует в Казахстане и чем заменено («все под Казахстан и нормы РК»);
 *  - листы альбомов (больше 1 ГБ) не входят в обновление: лист берётся из ветки handbook-media открытого хранилища при
 *    показе и остаётся на компьютере в userData/handbook.
 */
const fs=require("node:fs"),path=require("node:path");
const dirs=require("./ai-knowledge-dirs");
const MEDIA="https://raw.githubusercontent.com/ispayevibr-ship-it/ir-project/";
const json=f=>{try{return JSON.parse(fs.readFileSync(f,"utf8"))}catch{return null}};
const glob=name=>json(dirs.file("global/"+name+".json"))||{records:[]};
// Металлопрокат: файл базы → вкладка и вид сечения на чертеже (рисует src/handbook-page.js)
const METAL=[
 ["profiles-ibeams-parallel","Двутавры","I"],["profiles-ibeams-26020","Двутавры","I"],["profiles-ibeams","Двутавры","I"],["profiles-ibeams-19425","Двутавры","I"],
 ["profiles-channels","Швеллеры","C"],["profiles-channels-19425","Швеллеры","C"],["profiles-channels-bent-8278","Швеллеры гнутые","U"],["profiles-channels-bent-8281","Швеллеры гнутые","U"],
 ["profiles-angles","Уголки","L"],["profiles-angles-unequal","Уголки","L"],["profiles-angles-bent-19771","Уголки","L"],["profiles-angles-bent-19772","Уголки","L"],
 ["profiles-box-30245","Трубы профильные","O"],["profiles-pipes-32931","Трубы профильные","O"],["profiles-pipes-square-8639","Трубы профильные","O"],["profiles-pipes-rect-8645","Трубы профильные","O"],
 ["profiles-lipped-8282","С, Z, корытные","CL"],["profiles-z-13229","С, Z, корытные","Z"],["profiles-hat-8283","С, Z, корытные","H"],
 ["rails-crane-4121","Рельсы","R"],["rails-30165","Рельсы","R"],["rails-19240","Рельсы","R"]
];
const KEEP=["designation","standard","h_mm","b_mm","B_mm","b1_mm","b2_mm","a_mm","s_mm","t_mm","R_mm","r_mm","A_cm2","mass_kg_m","flange_slope","status"];
// Чем стандарт заменён в Казахстане; действующему подпись не нужна
function kzOf(){const m={};for(const r of glob("standards-registry").records){const k=r.kz?.status;m[r.designation]=k==="replaced"?"в РК "+(r.kz.current?"действует "+r.kz.current:"заменён"):k==="cancelled"||k==="not_applicable"?"в РК не действует":""}return s=>m[s]||""}
function kzMark(rows){const kz=kzOf();return rows.map(r=>{const now=kz(r.standard);return now?{...r,kz_note:now}:r})}
function norms(){return glob("standards-registry").records.map(r=>({name:r.designation,title:r.title,group:r.group,kz:r.kz?.status||"",now:r.kz?.current||"",note:r.note||""}))}
function metal(){
 const kz=kzOf();
 const out=[];
 for(const[f,group,shape]of METAL)for(const r of glob(f).records){const o={group,shape};for(const k of KEEP)if(r[k]!=null)o[k]=r[k];const now=kz(r.standard);if(now)o.kz_note=now;out.push(o)}
 const list=(f,kind)=>glob(f).records.filter(r=>r.kind===kind);
 const sizes=[
  ...list("sheets","sheet_standard").map(r=>({group:"Лист",standard:r.standard,title:r.title,sizes:r.thicknesses_mm,unit:"толщина, мм",mass:"t"})),
  ...list("bars","bar_standard").map(r=>({group:r.shape==="round"?"Круг, квадрат":"Круг, квадрат",standard:r.standard,title:r.title,sizes:r.sizes_mm,unit:r.shape==="round"?"диаметр, мм":"сторона, мм",mass:r.shape==="round"?"o":r.shape==="square"?"q":""})),
  ...list("pipes","pipe_standard").map(r=>({group:"Трубы круглые",standard:r.standard,title:r.title,sizes:r.diameters_mm,unit:"наружный диаметр, мм",mass:""}))
 ].filter(x=>Array.isArray(x.sizes)&&x.sizes.length);
 return{rows:out,sizes,steel:glob("steel-grades").records}
}
function joints(){const j=glob("joints"),fam={};for(const c of glob("connections").records)fam[c.id]=c;
 return{groups:(j.groups||[]).map(g=>({code:g.code,name:g.name,count:g.count})),records:j.records.map(r=>({code:r.code,group:r.group,name:r.name,method:r.method,behaviour:r.behaviour,family:r.family,status:r.status})),families:fam}}
// Узлы чертежей объекта — подписи узлов проверенных комплектов («КМ1 л.31» → болты, сварка, пластины)
function objectJoints(){const out=[];
 for(const d of dirs.dirs("sets")){let files=[];try{files=fs.readdirSync(d)}catch{continue}
  for(const f of files.filter(x=>x.endsWith(".json"))){const s=json(path.join(d,f)),v=s?.result?.verified;if(!v?.joints)continue;
   const list=Array.isArray(v.joints)?v.joints.map(x=>[x.sheet||"",x]):Object.entries(v.joints);
   const rows=list.map(([k,x])=>({key:k,sheet:x.sheet||k,bolt:x.bolt||"",cls:x.cls||"",weld:Boolean(x.weld),gusset:x.gusset_mm||"",text:String(x.text||"")}));
   if(rows.length&&!out.some(o=>o.file===f))out.push({file:f,title:String(s.project||s.title||f.slice(0,-5)).toUpperCase(),rows})}}
 return out}
function rules(){return(json(dirs.file("hard-rules.json"))?.rules||[]).map(r=>({title:r.title,text:r.text,since:r.since,area:r.area,hard:Boolean(r.hard)}))}
function data(part){
 if(part==="metal")return metal();
 if(part==="joints")return joints();
 if(part==="norms")return norms();
 if(part==="sheets")return json(dirs.file("global/handbook-sheets.json"))?.albums||{};
 if(part==="object")return objectJoints();
 if(part==="rules")return rules();
 if(part==="deck")return{gost:kzMark(glob("profiled-sheets-24045").records),market:glob("profiled-sheets-market").records};
 if(part==="ral")return glob("colors-ral").records.filter(r=>r.system==="classic").map(r=>({code:"RAL "+r.code,name:r.name_ru||r.name_en,group:r.group,hex:r.hex}));
 if(part==="fasteners")return kzMark(glob("fasteners").records);
 const h=glob("handbook"),a=glob("handbook-albums"),src={};
 for(const s of glob("sources").records)src[s.id]={title:s.title,url:s.url||""};
 const used=new Set(h.records.flatMap(r=>r.sources||[]));
 return{sections:h.sections||[],links:h.links||{},cards:h.records,albums:a.records,sheetCount:a.sheets||0,sources:Object.fromEntries([...used].filter(k=>src[k]).map(k=>[k,src[k]]))}
}
// Коротко для распознавания: что уже записано об узлах — Claude читает узел листа, зная, как он собран и что в нём неверно
function forPrompt(limit=9000){
 const lines=[];let n=0;
 for(const r of glob("handbook").records){
  if(!["uzly","styki","svarka","metizy","fasonki","nashchelniki","obrezki"].includes(r.section))continue;
  if(!(r.sources||[]).includes("engineer")||!r.how?.length)continue;
  const s="- "+r.name+": "+r.how.join("; ")+(r.errors?.length?". Нельзя: "+r.errors.join("; "):"");
  if(n+s.length>limit)break;n+=s.length;lines.push(s)}
 return lines.length?"СПРАВОЧНИК УЗЛОВ (правила инженера, knowledge/global/handbook.json; размеры бери только с листа):\n"+lines.join("\n"):""
}
function createHandbook({getUserDataPath,fetch,retryMs=2000}){
 const wait=new Map();
 // Не больше четырёх листов разом, открытый лист раньше миниатюр. Хранилище отказывает при частых запросах (429) —
 // тогда все ждут и пробуют снова, а не показывают ошибку.
 const line=[];let busy=0,holdTill=0;
 const pause=ms=>new Promise(ok=>setTimeout(ok,ms));
 const next=()=>{while(busy<4&&line.length){busy++;const j=line.shift();j.run().then(j.ok,j.no).finally(()=>{busy--;next()})}};
 const queued=(run,first)=>new Promise((ok,no)=>{line[first?"unshift":"push"]({run,ok,no});next()});
 async function take(url){
  for(let n=0;;n++){
   if(holdTill>Date.now())await pause(holdTill-Date.now());
   const r=await fetch(url,{signal:AbortSignal.timeout(60000)});
   if(r.ok)return r;
   if(r.status!==429&&r.status<500)throw Error("Лист не загрузился — проверьте интернет");
   if(n>=4)throw Error("Хранилище листов занято — откройте лист через минуту");
   const sec=Number(r.headers?.get?.("retry-after"));
   holdTill=Math.max(holdTill,Date.now()+(sec>0?Math.min(sec,60)*1000:retryMs*2**n))}
 }
 // Лист альбома картинкой: с диска программы, иначе из хранилища; один и тот же лист разом не качается дважды.
 async function sheet({album,page,thumb}){
  const a=glob("handbook-albums"),rec=a.records.find(x=>x.id===String(album)),p=Number(page);
  if(!rec||!Number.isInteger(p)||p<rec.first||p>=rec.first+rec.pages)throw Error("Такого листа в справочнике нет");
  const name=(thumb?"t":"")+p+".webp",dir=path.join(getUserDataPath(),"handbook",rec.id),file=path.join(dir,name);
  const url=b=>"data:image/webp;base64,"+b.toString("base64");
  try{const b=fs.readFileSync(file);if(b.length)return url(b)}catch{}
  if(!wait.has(file))wait.set(file,queued(async()=>{
   const r=await take(MEDIA+a_media()+"/s/"+rec.id+"/"+name);
   const b=Buffer.from(await r.arrayBuffer());
   if(b.toString("latin1",0,4)!=="RIFF")throw Error("Лист не загрузился — проверьте интернет");
   fs.mkdirSync(dir,{recursive:true});const tmp=file+"."+process.pid+".tmp";fs.writeFileSync(tmp,b);fs.renameSync(tmp,file);return b
  },!thumb).finally(()=>wait.delete(file)));
  return url(await wait.get(file))
 }
 const a_media=()=>json(dirs.file("global/handbook-albums.json"))?.media||"handbook-media";
 return{data,sheet}
}
module.exports={createHandbook,data,forPrompt};
