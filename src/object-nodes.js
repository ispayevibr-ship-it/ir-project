"use strict";
/*
 * IR Project: «Узлы объекта» (инженер 23.12.2026: «в объекте зачем справочник, это же общий на всю программу, если ты
 * делаешь на объект, то делай только те которые идут в кмд и км и ар и тд»). Узлы и разрезы узлов, нарисованные на листах
 * КМ, КМД, АР, ТХ этого объекта, — из последнего анализа (details.views листа), картинка — вырез того же листа.
 * Разбор листа называет «Узел N» всякий кружок с числом, поэтому здесь отбор:
 *  — на сборочных листах КМД кружок с числом — номер позиции: берутся только разрезы;
 *  — на планах и схемах — ссылка на узел, ось, номер помещения: своего рисунка рядом нет (мало места, нет размеров);
 *  — разрез по каркасу или зданию во весь лист — не узел;
 *  — «Узел» посреди фразы примечаний — не заголовок.
 */
const fs=require("node:fs"),path=require("node:path"),crypto=require("node:crypto");
const flat=v=>String(v??"").replace(/\s+/gu," ").trim();
// вкладка по имени файла: «…-КМ3 100,89т.pdf» — КМ3, «053-2026 КМД л.1-6.pdf» — КМД 053, «…-АР ч.2.pdf» — АР ч.2
function tabOf(name,kind){
 const n=flat(name).replace(/\.pdf$/iu,""),code=/(?:^|[^0-9])(\d{2,4})(?:-\d{2,4})?[\s_-]*КМД/iu.exec(n);
 if(/КМД/iu.test(n)||kind==="КМД")return{set:"КМД",name:code?"КМД "+code[1]:"КМД"};
 const m=/(?:^|[^а-яё])(КМ|АР|АС|КЖ|ТХ|ОВ|ВК)[\s_-]?(\d{0,2})(?![а-яё])/iu.exec(n),k=m?m[1].toUpperCase():["КМ","АР","ТХ"].includes(kind)?kind:"";if(!k)return null;
 const part=/(?:^|[\s_-])ч(?:асть)?\.?\s?(\d{1,2})/iu.exec(n);
 return{set:k,name:k+(m?.[2]||"")+(part?" ч."+part[1]:"")}
}
const ORDER=["КМ","КМД","АР","АС","КЖ","ТХ","ОВ","ВК"];
const cnt=v=>Array.isArray(v)?v.length:0;
const share=(v,p)=>v.box?(v.box.x1-v.box.x0)*(v.box.y1-v.box.y0)/(p.widthPt*p.heightPt):0;
// заголовок вида: «Узел 16», «Разрез 1-1» («1-1/Section 1-1», «2-2(6)»), «База колонн Бк1»; иначе — пусто
function titleOf(v){
 const t=flat(v.title);let m;
 if(m=/^Узел\s+(\d{1,3}(?:\.\d{1,2})?[а-я]?)$/u.exec(t))return"Узел "+m[1];
 if(m=/^Разрез\s+((?:\d{1,3}|[а-яА-Я])\s?[-–]\s?(?:\d{1,3}|[а-яА-Я]))(?![\d])/u.exec(t)){const[a,b]=m[1].split(/\s?[-–]\s?/);return a===b?"Разрез "+a+"-"+b:""}
 if(/^(База|Базы|Деталь|Узел)\s+\S/u.test(t)&&/^[А-Я]/u.test(t)&&t.length<60&&!/смотр|см\.|лист/iu.test(t))return t;
 return""
}
function good(v,p,set,sheetName){
 const t=titleOf(v);if(!t||!v.box)return"";
 const a=share(v,p),dims=cnt(v.dims),own=dims+cnt(v.plates)+(Number(v.bolts_drawn?.count)||0);
 if(a<.004)return"";
 const node=/^(Узел|Деталь)/u.test(t),frame=/^Разрез/u.test(t)&&(a>.25||(a>.12&&/^Разрезы? по/u.test(sheetName)));
 if(frame||(/Монтажн|по каркас/iu.test(sheetName)&&/^Разрез/u.test(t)&&(v.box.y1-v.box.y0)>.55*p.heightPt))return"";
 if(set==="КМД"&&/по каркас/iu.test(sheetName))return"";
 // на монтажном листе КМД «Узлы 6-14» узлы нарисованы, на сборочном «Узел N» — номер позиции
 if(set==="КМД")return dims>=2&&(!node||/Узл/u.test(sheetName))?t:"";
 // в АР под номером узла стоит номер листа, где он вызван; без него — только на листе узлов
 if(set!=="КМ"){if(node)return v.sheet||/Узл|Узел/u.test(sheetName)&&dims>=2?t:"";return""}
 return own>=2?t:""
}
const AXIS=/^[ОO0]?\d{1,2}(\/\d)?$|^[А-ЯA-Z]$/u;
// что написано у вида: марки, болты, пластины — подпись под названием и слова для поиска
function noteOf(v){
 const marks=[...new Set((v.marks||[]).map(flat).filter(m=>m&&!AXIS.test(m)&&/\d/u.test(m)))];
 const list=[marks.slice(0,5).join(", "),[...new Set((v.bolts||[]).map(b=>flat(b).replace(/^([МM])\s?(\d+)/u,"М$2")))].slice(0,2).join(", "),[...new Set((v.plates||[]).map(flat))].slice(0,4).join(", ")].filter(Boolean);
 return list.join(" · ")
}
// надписи узлов АР стоят дальше от рисунка — поле шире
function region(v,p,set){
 const pad=Math.max(p.widthPt,p.heightPt)*(set==="АР"?.028:.012),c=x=>Math.max(0,Math.min(1,x)),b=v.box;
 const x=c((b.x0-pad)/p.widthPt),y=c((b.y0-pad)/p.heightPt),x1=c((b.x1+pad)/p.widthPt),y1=c((b.y1+pad)/p.heightPt);
 return x1-x<.012||y1-y<.012?null:{x,y,width:x1-x,height:y1-y}
}
// узлы всех листов разбора: вкладки по томам, в них листы, на листе — узлы и разрезы сверху вниз
function nodesOf(pages,kinds={}){
 const tabs=new Map(),files=new Map();
 for(const p of pages||[]){
  if(!p?.details?.views?.length||!(p.widthPt>0)||!(p.heightPt>0)||!p.documentId||p.turn)continue;
  const tab=tabOf(p.sourceName,kinds[p.documentId]);if(!tab)continue;
  const stamp=p.sheet?.stamp?.block||p.sheet?.stamp||{},name=flat(stamp.name).replace(/^.*?области\.?\s*/u,"").slice(0,140),best=new Map();
  if(/^Общие данные/u.test(name))continue;
  p.details.views.forEach((v,i)=>{
   const title=good(v,p,tab.set,name);if(!title)return;
   const r=region(v,p,tab.set);if(!r)return;
   const w=cnt(v.dims)+cnt(v.plates)*2+(Number(v.bolts_drawn?.count)||0)+share(v,p),was=best.get(title);
   if(!was||w>was.w)best.set(title,{w,i,title,r,note:noteOf(tab.set==="АР"?{...v,bolts:[]}:v),x:flat([title,...(v.marks||[]),...(v.bolts||[]),...(v.plates||[]),...(v.profiles||[]),...(v.text||[])].join(" ")).slice(0,600)})
  });
  if(!best.size)continue;
  const page=p.pdfPage||p.page,sheet=flat(stamp.sheet),nodes=[...best.values()].sort((a,b)=>Math.abs(a.r.y-b.r.y)>.06?a.r.y-b.r.y:a.r.x-b.r.x);
  const t=tabs.get(tab.name)||{name:tab.name,set:tab.set,sheets:[]};tabs.set(tab.name,t);
  t.sheets.push({doc:p.documentId,file:flat(p.sourceName),page,sheet,name,nodes:nodes.map(n=>({id:[p.documentId,page,n.i].join("-"),title:n.title,note:n.note,x:n.x,region:n.r}))})
 }
 const num=t=>Number(/л\.\s?(\d+)/u.exec(t)?.[1])||0;
 for(const t of tabs.values())t.sheets.sort((a,b)=>num(a.file)-num(b.file)||a.file.localeCompare(b.file,"ru")||a.page-b.page);
 return[...tabs.values()].sort((a,b)=>ORDER.indexOf(a.set)-ORDER.indexOf(b.set)||a.name.localeCompare(b.name,"ru",{numeric:true}))
}
// листы последнего анализа объекта (номер разбора ищется без чтения остальных разборов)
const nodeSource=({database,documents,draftIds})=>oid=>{
 const mine=r=>r?.record_type==="pdf_scheme_draft";let ids=null,row=null;
 try{ids=draftIds?draftIds(oid,"ai-scheme-draft","pdf_scheme_draft"):null}catch{}
 if(Array.isArray(ids)&&typeof database.getEntity==="function")for(const id of ids){const r=database.getEntity(oid,"ai-scheme-draft",id);if(mine(r)){row=r;break}}
 else row=database.listEntity(oid,"ai-scheme-draft").filter(mine).sort((a,b)=>b.id-a.id)[0]||null;
 if(!row)return null;
 const kinds={};try{for(const d of documents.list(oid))kinds[d.id]=d.kind}catch{}
 return{id:row.id,pages:row.data?.pages||[],kinds,sha:Object.fromEntries((row.data?.source?.documents||[]).map(s=>[s.documentId,String(s.sha256||"")]))}
};
// картинка узла: лист рисуется один раз и хранится в папке программы (не в базе); мелкая — для плиток
function createObjectNodes({source,renderer,getUserDataPath,toJpeg=null,wait=ms=>new Promise(r=>setTimeout(r,ms))}){
 const lists=new Map(),line=[];let busy=false;
 // лист рисуется по одному; открытый узел — раньше плиток, из плиток раньше та, которую попросили последней
 const next=async()=>{if(busy)return;busy=true;try{while(line.length){const i=line.findIndex(j=>j.big),j=line.splice(i>=0?i:line.length-1,1)[0];try{j.ok(await j.job())}catch(e){j.no(e)}}}finally{busy=false}};
 const jpeg=toJpeg||((png,width,quality)=>{const{nativeImage}=require("electron");let i=nativeImage.createFromBuffer(png);if(i.getSize().width>width)i=i.resize({width,quality:"best"});return i.toJPEG(quality)});
 const read=oid=>{const a=source(oid);const v=a?{analysis:a.id,sha:a.sha,tabs:nodesOf(a.pages,a.kinds)}:{analysis:null,sha:{},tabs:[]};lists.set(oid,v);return v};
 function list(objectId){const v=read(Number(objectId));return{analysis:v.analysis,tabs:v.tabs.map(t=>({...t,sheets:t.sheets.map(s=>({...s,nodes:s.nodes.map(({region,...n})=>n)}))}))}}
 function find(oid,id,whole){
  for(const again of[false,true]){
   const v=again?read(oid):lists.get(oid)||read(oid);
   for(const t of v.tabs)for(const s of t.sheets)for(const n of s.nodes)if(n.id===id)return{s,region:whole?{x:0,y:0,width:1,height:1}:n.region,sha:v.sha[s.doc]||""}
  }
  return null
 }
 async function picture(objectId,{id="",thumb=false,whole=false}={}){
  const oid=Number(objectId),f=find(oid,String(id),whole);if(!f)throw Error("Узла нет в последнем анализе чертежей");
  const dir=path.join(getUserDataPath(),"handbook","nodes"),key=crypto.createHash("sha1").update([f.sha||oid+"|"+f.s.doc,f.s.page,JSON.stringify(f.region)].join("|")).digest("hex");
  const big=path.join(dir,key+".jpg"),small=path.join(dir,key+"-s.jpg"),want=thumb?small:big;
  const out=()=>"data:image/jpeg;base64,"+fs.readFileSync(want).toString("base64");
  if(fs.existsSync(want))return out();
  const job=async()=>{
   if(fs.existsSync(want))return out();
   for(let i=0;;i++){
    try{
     const r=await renderer.regionPreview(oid,f.s.doc,f.s.page,f.region),png=Buffer.from(String(r.dataUrl).replace(/^data:image\/png;base64,/u,""),"base64");
     fs.mkdirSync(dir,{recursive:true});
     for(const[file,w,q]of[[small,420,80],[big,1800,88]]){fs.writeFileSync(file+".tmp",jpeg(png,w,q));fs.renameSync(file+".tmp",file)}
     return out()
    }catch(e){if(i<40&&/уже обрабатывается/u.test(String(e?.message||"")))await wait(700);else throw e}
   }};
  return new Promise((ok,no)=>{line.push({big:!thumb,job,ok,no});next()})
 }
 return{list,picture}
}
module.exports={nodeSource,createObjectNodes,nodesOf,tabOf};
