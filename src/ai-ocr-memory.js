"use strict";
/* IR Project: the readings of OCR remembered per drawing file — on this computer and, through the server, on the others
 * (the engineer 02.12.2026: «ускорить … не ломая качество», «на сервер отправляй тогда распознанное», «и на пк и на
 * сервере»). A file's readings are kept as parts (`ir-project-ai/ocr/<object>/<sha>-<time>.json.gz`), each part written
 * once — the server keeps a file once by its place —, listed in one record of the object (section «ai-ocr-cache»,
 * one per file by its SHA-256). src/server-sync.js sends the record and its parts and takes them on another computer. */
const fs=require("node:fs"),path=require("node:path"),zlib=require("node:zlib");
const SECTION="ai-ocr-cache",TYPE="ocr_cache";
const PART=/^ir-project-ai\/ocr\/\d+\/[0-9a-f]{16}-\d+\.json\.gz$/;
// The parts a record lists (server-sync: what to send and take with it).
function ocrParts(row){
 if(!row||row.section_key!==SECTION)return[];
 let d=null;try{d=typeof row.data_json==="string"?JSON.parse(row.data_json):row.data}catch{d=null}
 return(Array.isArray(d?.files)?d.files:[]).map(String).filter(r=>PART.test(r))
}
function createOcrMemory({database,getUserDataPath,clock=()=>Date.now()}){
 const base=()=>{try{return getUserDataPath()}catch{return""}};
 const file=rel=>path.join(base(),...rel.split("/"));
 const rowOf=(oid,sha)=>{try{return(database.listEntity(oid,SECTION)||[]).find(r=>r.record_type===TYPE&&r.data?.sha256===sha)||null}catch{return null}};
 // A file's readings: open before its sheets are read, add what the worker reads, close after (a new part if any).
 function open(oid,sha){
  if(!/^[0-9a-f]{64}$/i.test(sha)||!base())return null;
  const row=rowOf(oid,sha),entries={};let missing=0;
  for(const rel of (row?.data?.files||[]).filter(r=>PART.test(r))){
   try{Object.assign(entries,JSON.parse(zlib.gunzipSync(fs.readFileSync(file(rel))).toString("utf8")))}catch{missing++}
  }
  const had=Object.keys(entries).length,fresh={};
  return{entries,missing,
   add:got=>{for(const [k,v] of Object.entries(got||{}))if(!entries[k]){fresh[k]=v;entries[k]=v}},
   close(){
    const added=Object.keys(fresh).length;
    if(added){
     const rel=`ir-project-ai/ocr/${oid}/${sha.slice(0,16).toLowerCase()}-${clock()}.json.gz`;
     try{
      fs.mkdirSync(path.dirname(file(rel)),{recursive:true});fs.writeFileSync(file(rel),zlib.gzipSync(JSON.stringify(fresh)));
      const now=rowOf(oid,sha),files=[...new Set([...(now?.data?.files||[]),rel])];
      const item={record_type:TYPE,title:"Распознанное OCR "+sha.slice(0,12),data:{sha256:sha,files,entries:had+added}};
      if(now)database.updateEntity(oid,SECTION,now.id,item);else database.createEntity(oid,SECTION,item)
     }catch{}
    }
    return{had,added,missing}
   }}
 }
 return{open}
}
module.exports={createOcrMemory,ocrParts,OCR_SECTION:SECTION};
