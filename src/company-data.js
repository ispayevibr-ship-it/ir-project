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
 function call(m={}){
  if(m.op==="get")return{ok:true,value:get(String(m.key||""))};
  if(m.op==="set")return{ok:true,value:set(String(m.key||""),m.value)};
  throw Error("Неизвестная команда")
 }
 return{KEYS,all,get,set,call}
}
module.exports={createCompanyData,KEYS};
