"use strict";
// Общие данные компании на этом компьютере (02.12.2026): налоговый режим и ставки («tax»), список работников с
// квалификационными удостоверениями («workers»). Файл userData/company-data.json; на сервер их отдаёт администратор,
// остальные компьютеры берут с сервера (src/server-sync.js, коллекция meta, ключи company_tax / company_workers).
const fs=require("node:fs"),path=require("node:path");
const KEYS=["tax","workers"];
function createCompanyData({getUserDataPath}){
 const file=()=>path.join(getUserDataPath(),"company-data.json");
 const all=()=>{try{const v=JSON.parse(fs.readFileSync(file(),"utf8"));return v&&typeof v==="object"?v:{}}catch{return{}}};
 const write=v=>{const f=file(),tmp=f+".part";fs.mkdirSync(path.dirname(f),{recursive:true});fs.writeFileSync(tmp,JSON.stringify(v,null,1),"utf8");fs.renameSync(tmp,f)};
 const get=key=>KEYS.includes(key)?(all()[key]??null):null;
 function set(key,value){
  if(!KEYS.includes(key))throw Error("Неизвестный раздел: "+key);
  const s=JSON.stringify(value??null);if(s.length>5e6)throw Error("Слишком много данных");
  const v=all();v[key]=JSON.parse(s);write(v);return v[key]
 }
 // Что ушло из списка работников при сохранении (для корзины, 04.12.2026): работник целиком, удостоверение у работника,
 // вид удостоверения. Сравнение по номеру работника и удостоверения.
 function removedWorkers(before,after){
  const out=[],a=Array.isArray(after?.list)?after.list:[],byId=new Map(a.map(w=>[String(w?.id),w]));
  const certName=(w,c)=>`${c.kind||"Удостоверение"}${c.number?" № "+c.number:""} — ${w.name||""}`;
  for(const w of(Array.isArray(before?.list)?before.list:[])){
   if(!w||w.id==null)continue;const now=byId.get(String(w.id));
   if(!now){out.push({name:"Работник «"+(w.name||"")+"»"+((w.certs||[]).length?` и удостоверений: ${(w.certs||[]).length}`:""),restore:{target:"company",key:"workers",type:"worker",value:w}});continue}
   const keep=new Set((now.certs||[]).map(c=>String(c?.id)));
   for(const c of w.certs||[])if(c&&c.id!=null&&!keep.has(String(c.id)))out.push({name:certName(w,c),restore:{target:"company",key:"workers",type:"cert",worker_id:w.id,value:c}})
  }
  const offBefore=new Set((before?.kinds_off||[]).map(String));
  for(const k of(after?.kinds_off||[]).map(String))if(!offBefore.has(k))out.push({name:"Вид удостоверения «"+k+"»",restore:{target:"company",key:"workers",type:"kind",value:k,listed:(before?.kinds||[]).map(String).includes(k)}});
  return out
 }
 // Вернуть из корзины (src/trash.js → onCompanyRestore).
 function restoreItems(items){
  const v=JSON.parse(JSON.stringify(get("workers")||{}));v.list=Array.isArray(v.list)?v.list:[];
  for(const r of items||[]){
   if(r.type==="worker"){if(!v.list.some(w=>String(w.id)===String(r.value?.id)))v.list.push(r.value)}
   else if(r.type==="cert"){const w=v.list.find(x=>String(x.id)===String(r.worker_id));if(!w)throw Error("Работника этого удостоверения уже нет — сначала восстановите работника");w.certs=Array.isArray(w.certs)?w.certs:[];if(!w.certs.some(c=>String(c.id)===String(r.value?.id)))w.certs.push(r.value)}
   else if(r.type==="kind"){v.kinds_off=(v.kinds_off||[]).filter(k=>String(k)!==String(r.value));if(r.listed){v.kinds=Array.isArray(v.kinds)?v.kinds:[];if(!v.kinds.includes(r.value))v.kinds.push(r.value)}}
  }
  v.at=new Date().toISOString();return set("workers",v)
 }
 function call(m={}){
  if(m.op==="get")return{ok:true,value:get(String(m.key||""))};
  if(m.op==="set")return{ok:true,value:set(String(m.key||""),m.value)};
  throw Error("Неизвестная команда")
 }
 return{KEYS,all,get,set,call,removedWorkers,restoreItems}
}
module.exports={createCompanyData,KEYS};
