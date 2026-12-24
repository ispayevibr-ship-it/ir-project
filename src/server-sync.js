"use strict";
/*
 * IR Project: the data of the program kept the same on every computer through the company's server https://a-ts.kz
 * (the engineer, 09.11.2026 «перенос на хостинг с автосинхронизацией программы»; design — server/README.md).
 * Every computer keeps its own ir-project.db. A change made here (by any part of the program — the windows, the
 * recognition, the trash, the cleanup) is caught by the database itself: triggers write «row N of table T changed» into
 * sync_outbox; this module sends those rows to the server as the person signed in (the server checks the rights:
 * a row of an object or section not given to him is refused and stays only here). Every 20 seconds it asks the server
 * what others changed since the last time and writes it into the database (the triggers are quiet then).
 * A row is known everywhere by its number (rid = id in the program). So that two computers never make two different
 * rows with one number, each database takes its own range of numbers once: range N — from N·10⁹ (the rows that were
 * here before, the administrator's database, are below 10⁹).
 * Not sent (made again on each computer): the training placements, the snapshots of the scheme, the processing log.
 * The drawings and their analyses go too (1.12.139, the engineer 13.11.2026 «чертежи на сервер грузить, чтобы у всех
 * отображались одни и те же чертежи»): the row of a drawing (section ai-documents) carries its file name, the file
 * goes to the collection «files» as «ir-project-ai/objects/<объект>/<имя>»; the analyses (ai-scheme-draft, ~9 MB) go
 * once they have not changed for 90 s, and come down one by one.
 * Deleted rows are marked deleted on the server — nothing is lost there (the history keeps every previous state).
 */
const fs=require("node:fs");
const path=require("node:path");
const os=require("node:os");

const RANGE=1e9;
const LOCAL_ONLY=new Set(["ai-training","scheme-snapshots","ai-project-log"]);
// heavy rows: sent when settled, taken one by one, longer waiting for the answer
const HEAVY=new Set(["ai-scheme-draft"]);
const PULL_PAGE=100;
// Финансы (просьба инженера 02.12.2026 «из базы данных все что связано с финансами загружается только у кого есть
// доступ по роли»): раздел «finance» приходит и уходит только у того, чья роль даёт «Финансы» (изменяет или просмотр);
// сервер сам не отдаёт эти строки (users.finance, pb_migrations/1764700000_ir_finance.js), а уже взятые с сервера
// копии на компьютере без права стираются (financePurge) — без отправки удаления на сервер.
const FINANCE="finance";
const DOCS="ai-documents";
const SAFE_DOC=/^[a-f0-9]{32}\.(pdf|dxf|dwg|png|jpg|jpeg|tif|tiff)$/i;
// the place of a drawing's file inside the program's folder, the same on every computer (an object keeps its number)
function docRel(row){
 if(!row||row.section_key!==DOCS||row.record_type!=="document")return"";
 let d=null;try{d=typeof row.data_json==="string"?JSON.parse(row.data_json):row.data}catch{d=null}
 const name=String(d?.stored_name||""),oid=Number(row.object_id);
 return SAFE_DOC.test(name)&&Number.isSafeInteger(oid)&&oid>0?`ir-project-ai/objects/${oid}/${name}`:""
}
function docInfo(row){let d=null;try{d=JSON.parse(row.data_json||"{}")}catch{d=null}return{sha:String(d?.sha256||""),size:Number(d?.size)||0}}
// (the parts of the readings of OCR of a drawing file — src/ai-ocr-memory.js — go and come with their record)
const ocrParts=row=>{try{return require("./ai-ocr-memory").ocrParts(row)}catch{return[]}};
function filesOf(row){const out=imagesIn(row?.data_json);const r=docRel(row);if(r)out.add(r);for(const p of ocrParts(row))out.add(p);return out}
const TABLES=[
 {table:"objects",coll:"objects",fields:r=>({row:r})},
 {table:"object_sections",coll:"sections",fields:r=>({object_rid:r.object_id,section_key:r.section_key,row:r})},
 {table:"object_records",coll:"records",fields:r=>({object_rid:r.object_id,section_key:r.section_key,record_type:r.record_type||"",row:r})},
];
const byTable=Object.fromEntries(TABLES.map(t=>[t.table,t]));
const MAX_ROW=60*1048576;

// ---- the photos (просьба инженера 10.11.2026: завершённые объекты и их фото видны другому пользователю после входа) ----
// A row keeps the place of its picture on its own computer (C:\Users\…\ir-project\images\reports\….jpg). The file
// goes to the server collection «files» by its place inside the program's folder («images/reports/….jpg»); a row
// that comes from another computer gets the place of the same file here, and the file is taken from the server.
const IMAGE_RE=/[\\/]images[\\/]((?:[A-Za-z0-9_-]+[\\/])?[A-Za-z0-9_.-]+\.(?:jpe?g|png|webp))$/i;
function relOf(value){const m=typeof value==="string"&&value.length<1000?IMAGE_RE.exec(value):null;if(!m||m[1].includes(".."))return"";return"images/"+m[1].replace(/\\/g,"/")}
function imagesIn(json){
 const out=new Set();let data;try{data=JSON.parse(json||"{}")}catch{return out}
 const walk=v=>{if(typeof v==="string"){const r=relOf(v);if(r)out.add(r)}else if(Array.isArray(v))v.forEach(walk);else if(v&&typeof v==="object")Object.values(v).forEach(walk)};
 walk(data);return out
}
// the same text with every picture place of another computer turned into the place here
function localizeJson(json,base){
 if(!base||typeof json!=="string"||!/images/i.test(json))return json;
 let data;try{data=JSON.parse(json)}catch{return json}
 let changed=false;
 const walk=v=>{if(typeof v==="string"){const r=relOf(v);if(r){const here=path.join(base,...r.split("/"));if(here!==v){changed=true;return here}}return v}if(Array.isArray(v))return v.map(walk);if(v&&typeof v==="object"){for(const k of Object.keys(v))v[k]=walk(v[k]);return v}return v};
 data=walk(data);return changed?JSON.stringify(data):json
}
const fileRid=rel=>parseInt(require("node:crypto").createHash("sha1").update(rel).digest("hex").slice(0,12),16);
const FILES_PER_CYCLE=12,BYTES_PER_CYCLE=48*1048576;

// A record written again with the same content is not sent again (the engineer, 12.11.2026: «каждый раз отправляет все
// элементы в бд? при новом распознование?» — after every recognition all 6 600 elements went to the server).
const SAME={object_records:"OLD.data_json IS NEW.data_json AND OLD.title IS NEW.title AND OLD.record_type IS NEW.record_type AND OLD.parent_id IS NEW.parent_id AND OLD.section_key IS NEW.section_key AND OLD.object_id IS NEW.object_id"};
// v2 of the update trigger (1.12.107): installed bases with the old one get it replaced once
const TRIGGER_V="2";
function triggersSql(){
 const quiet="(SELECT v FROM sync_state WHERE k='applying') IS NOT '1'";
 return TABLES.map(({table})=>[
  `CREATE TRIGGER IF NOT EXISTS sync_${table}_ins AFTER INSERT ON ${table} WHEN ${quiet} BEGIN INSERT INTO sync_outbox(tbl,rid) VALUES('${table}',NEW.id); END;`,
  `CREATE TRIGGER IF NOT EXISTS sync_${table}_upd AFTER UPDATE ON ${table} WHEN ${quiet}${SAME[table]?` AND NOT (${SAME[table]})`:""} BEGIN INSERT INTO sync_outbox(tbl,rid) VALUES('${table}',NEW.id); END;`,
  `CREATE TRIGGER IF NOT EXISTS sync_${table}_del AFTER DELETE ON ${table} WHEN ${quiet} BEGIN INSERT INTO sync_outbox(tbl,rid) VALUES('${table}',OLD.id); END;`,
 ].join("\n")).join("\n")
}
const SCHEMA=`CREATE TABLE IF NOT EXISTS sync_state(k TEXT PRIMARY KEY,v TEXT);
CREATE TABLE IF NOT EXISTS sync_outbox(seq INTEGER PRIMARY KEY AUTOINCREMENT,tbl TEXT NOT NULL,rid INTEGER NOT NULL,at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE INDEX IF NOT EXISTS idx_sync_outbox_row ON sync_outbox(tbl,rid);
CREATE TABLE IF NOT EXISTS sync_map(tbl TEXT NOT NULL,rid INTEGER NOT NULL,sid TEXT NOT NULL,version INTEGER NOT NULL DEFAULT 0,PRIMARY KEY(tbl,rid));
CREATE TABLE IF NOT EXISTS sync_files(rel TEXT PRIMARY KEY,state TEXT NOT NULL,object_rid INTEGER,section_key TEXT,tries INTEGER NOT NULL DEFAULT 0,at TEXT DEFAULT CURRENT_TIMESTAMP);`;

function createServerSync({dbFile,account,getUserDataPath,DatabaseSync=require("node:sqlite").DatabaseSync,timers=true,now=()=>Date.now(),onCompany=null,onCompanyData=null}){
 let db=null;
 const open=()=>{if(!db){db=new DatabaseSync(dbFile());db.exec("PRAGMA busy_timeout=8000");db.exec("PRAGMA foreign_keys=OFF");db.exec(SCHEMA);upgradeTriggers()}return db};
 function upgradeTriggers(){try{
  const v=db.prepare("SELECT v FROM sync_state WHERE k='triggers'").get()?.v;if(v===TRIGGER_V)return;
  const on=db.prepare("SELECT v FROM sync_state WHERE k='enabled'").get()?.v==="1";
  for(const {table} of TABLES)db.exec(`DROP TRIGGER IF EXISTS sync_${table}_upd`);
  if(on)db.exec(triggersSql());
  db.prepare("INSERT INTO sync_state(k,v) VALUES('triggers',?) ON CONFLICT(k) DO UPDATE SET v=excluded.v").run(TRIGGER_V)
 }catch(e){console.warn("IR Project sync triggers:",e.message)}}
 const getState=k=>{try{return open().prepare("SELECT v FROM sync_state WHERE k=?").get(k)?.v??""}catch{return""}};
 const setState=(k,v)=>open().prepare("INSERT INTO sync_state(k,v) VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v").run(k,String(v));
 const status={state:"off",error:"",lastAt:"",changedAt:0,progress:null,rejected:0,rejectedWhy:""};
 const columns={};
 const colsOf=t=>columns[t]||(columns[t]=open().prepare(`PRAGMA table_info(${t})`).all().map(c=>c.name));
 const enabled=()=>getState("enabled")==="1";
 const userBase=()=>{try{return getUserDataPath?getUserDataPath():""}catch{return""}};
 const fileState=rel=>open().prepare("SELECT state,tries FROM sync_files WHERE rel=?").get(rel);
 const setFile=(rel,state,objectRid,sectionKey)=>open().prepare("INSERT INTO sync_files(rel,state,object_rid,section_key) VALUES(?,?,?,?) ON CONFLICT(rel) DO UPDATE SET state=excluded.state,object_rid=COALESCE(excluded.object_rid,sync_files.object_rid),section_key=COALESCE(excluded.section_key,sync_files.section_key),at=CURRENT_TIMESTAMP").run(rel,state,objectRid??null,sectionKey??null);
 // a sent row: its pictures that the server has not got yet are put in the queue
 function queueUploads(row){
  if(!row||!userBase()||typeof account.upload!=="function")return;
  for(const rel of filesOf(row)){
   const st=fileState(rel)?.state;
   if(st==="up"||st==="down")continue;
   if(fs.existsSync(path.join(userBase(),...rel.split("/"))))setFile(rel,"send",Number(row.object_id),row.section_key)
  }
 }
 async function findFile(rel){const f=await account.api(`/api/collections/files/records?perPage=1&fields=id,file,path&filter=${encodeURIComponent(`path="${rel}"`)}`);return f?.items?.[0]||null}
 async function sendFiles(){
  if(!userBase()||typeof account.upload!=="function")return 0;
  const list=open().prepare("SELECT rel,object_rid,section_key FROM sync_files WHERE state='send' ORDER BY at LIMIT ?").all(FILES_PER_CYCLE);
  let n=0,bytes=0;
  for(const f of list){
   if(bytes>=BYTES_PER_CYCLE)break;
   const file=path.join(userBase(),...f.rel.split("/"));
   if(!fs.existsSync(file)){open().prepare("DELETE FROM sync_files WHERE rel=?").run(f.rel);continue}
   try{bytes+=fs.statSync(file).size}catch{}
   try{
    if(!await findFile(f.rel)){
     try{await account.upload("files",{rid:fileRid(f.rel),path:f.rel,object_rid:Number(f.object_rid)||0,section_key:f.section_key||"",device:Number(getState("range"))||0},path.basename(file),fs.readFileSync(file))}
     catch(e){if(!(e.status===400&&e.data?.data?.rid))throw e}
    }
    setFile(f.rel,"up");n++
   }catch(e){
    if(!e.status||e.status>=500||e.status===401||e.status===429)throw e;
    open().prepare("UPDATE sync_files SET state='refused',tries=tries+1 WHERE rel=?").run(f.rel);status.filesRefused=(status.filesRefused||0)+1
   }
  }
  return n
 }
 // pictures of rows that came from other computers and are not here yet
 async function takeFiles(){
  if(!userBase()||typeof account.download!=="function")return 0;
  const list=open().prepare("SELECT rel FROM sync_files WHERE state='need' AND tries<20 ORDER BY tries,at LIMIT ?").all(FILES_PER_CYCLE);
  let n=0,bytes=0;
  for(const {rel} of list){
   if(bytes>=BYTES_PER_CYCLE)break;
   const file=path.join(userBase(),...rel.split("/"));
   if(fs.existsSync(file)){setFile(rel,"down");continue}
   try{
    const it=await findFile(rel);
    if(!it?.file){open().prepare("UPDATE sync_files SET tries=tries+1 WHERE rel=?").run(rel);continue}
    const buf=await account.download("files",it.id,it.file,rel.startsWith("ir-project-ai/")?1800000:undefined);bytes+=buf.length;
    fs.mkdirSync(path.dirname(file),{recursive:true});const tmp=file+".part";fs.writeFileSync(tmp,buf);fs.renameSync(tmp,file);
    setFile(rel,"down");n++
   }catch(e){
    if(!e.status||e.status>=500||e.status===401||e.status===429)throw e;
    open().prepare("UPDATE sync_files SET tries=tries+1 WHERE rel=?").run(rel)
   }
  }
  if(n)status.changedAt=now();
  return n
 }
 // once: the pictures of the rows that went to the server before the photos were sent (all records of this database)
 function queueOldFiles(){
  if(getState("files_backfill")==="1"||!userBase()||typeof account.upload!=="function")return;
  const ph=[...LOCAL_ONLY].map(()=>"?").join(",");
  const rows=open().prepare(`SELECT object_id,section_key,data_json FROM object_records WHERE section_key NOT IN (${ph}) AND data_json LIKE '%images%'`).all(...LOCAL_ONLY);
  for(const r of rows)queueUploads(r);
  setState("files_backfill","1")
 }
 // once (1.12.139): the drawings and the analyses of this database that never went (they were kept here only). After the
 // first taking from the server, so a drawing another computer has sent already (the same file — by its sum) is not
 // sent a second time; of the analyses — the two newest of each object (the program keeps two).
 function queueOldDocs(){
  if(getState("docs_backfill")==="1"||getState("pulled")!=="1")return;
  const d=open();
  const sent=new Set(d.prepare("SELECT rid FROM sync_map WHERE tbl='object_records'").all().map(r=>Number(r.rid)));
  const docs=d.prepare("SELECT id,object_id,section_key,record_type,data_json FROM object_records WHERE section_key=? AND record_type='document' ORDER BY id").all(DOCS);
  const have=new Set(docs.filter(r=>sent.has(Number(r.id))).map(r=>{const i=docInfo(r);return r.object_id+"|"+i.sha+"|"+i.size}));
  const ins=d.prepare("INSERT INTO sync_outbox(tbl,rid) VALUES('object_records',?)");
  d.exec("BEGIN");
  try{
   for(const r of docs){if(sent.has(Number(r.id)))continue;const i=docInfo(r),k=r.object_id+"|"+i.sha+"|"+i.size;if(i.sha&&have.has(k))continue;have.add(k);ins.run(r.id)}
   const drafts=d.prepare("SELECT id,object_id FROM object_records WHERE section_key='ai-scheme-draft' AND record_type='pdf_scheme_draft' ORDER BY id DESC").all();
   const per={};for(const r of drafts){per[r.object_id]=(per[r.object_id]||0)+1;if(per[r.object_id]<=2&&!sent.has(Number(r.id)))ins.run(r.id)}
   d.prepare("INSERT INTO sync_state(k,v) VALUES('docs_backfill','1') ON CONFLICT(k) DO UPDATE SET v='1'").run();
   d.exec("COMMIT")
  }catch(e){d.exec("ROLLBACK");throw e}
 }
 const filesPending=()=>{try{return open().prepare("SELECT SUM(state='send') up,SUM(state='need' AND tries<20) down FROM sync_files").get()}catch{return{up:0,down:0}}};

 // ---- this database's range of numbers ----
 function fixSequences(){
  const base=Number(getState("range"))*RANGE;if(!base)return;
  for(const {table} of TABLES){
   const top=open().prepare(`SELECT MAX(id) m FROM ${table} WHERE id>=? AND id<?`).get(base,base+RANGE)?.m||base;
   const has=open().prepare("SELECT seq FROM sqlite_sequence WHERE name=?").get(table);
   if(has)open().prepare("UPDATE sqlite_sequence SET seq=? WHERE name=?").run(top,table);
   else open().prepare("INSERT INTO sqlite_sequence(name,seq) VALUES(?,?)").run(table,top)
  }
 }
 async function takeRange(){
  if(Number(getState("range")))return Number(getState("range"));
  const name="База данных · "+os.hostname();
  for(let i=0;i<6;i++){
   const top=await account.api("/api/collections/devices/records?perPage=1&sort=-rid");
   const rid=Math.max(100,(top?.items?.[0]?.rid||0))+1+i;
   try{await account.api("/api/collections/devices/records",{method:"POST",body:{rid,name,machine:os.hostname().slice(0,200)}});setState("range",rid);return rid}
   catch(e){if(e.status!==400)throw e}
  }
  throw Error("Сервер не выдал номер для этой базы — попробуйте ещё раз")
 }

 // ---- on / off ----
 async function enable(){
  if(!account.info().signedIn)throw Error("Сначала войдите в программу (почта и пароль)");
  open();await takeRange();
  open().exec(triggersSql());fixSequences();
  setState("enabled","1");setState("user",account.info().user.id);
  status.state="idle";status.error="";kick();
  return info()
 }
 function disable(){
  if(db)for(const {table} of TABLES)for(const s of ["ins","upd","del"])open().exec(`DROP TRIGGER IF EXISTS sync_${table}_${s}`);
  if(db)setState("enabled","0");status.state="off";return info()
 }
 // The first sending of the whole database — only the administrator's computer, once (the engineer: «База которая
 // сейчас у меня на пк пока главная»). A copy of the database is made first: ir-project-before-sync.db next to it.
 async function uploadAll(){
  if(account.info().user?.role!=="admin")throw Error("Всю базу на сервер отправляет только администратор");
  if(!enabled())await enable();
  const copy=path.join(path.dirname(dbFile()),"ir-project-before-sync.db");
  if(!fs.existsSync(copy))open().exec(`VACUUM INTO '${copy.replace(/'/g,"''")}'`);
  const d=open();
  d.exec("BEGIN");
  try{
   d.exec("INSERT INTO sync_outbox(tbl,rid) SELECT 'objects',id FROM objects ORDER BY id");
   d.exec("INSERT INTO sync_outbox(tbl,rid) SELECT 'object_sections',id FROM object_sections ORDER BY id");
   // (the drawings and the analyses — queueOldDocs, after the first taking, without twins and old analyses)
   const skip=[...LOCAL_ONLY,...HEAVY,DOCS],ph=skip.map(()=>"?").join(",");
   d.prepare(`INSERT INTO sync_outbox(tbl,rid) SELECT 'object_records',id FROM object_records WHERE section_key NOT IN (${ph}) ORDER BY id`).run(...skip);
   d.exec("COMMIT")
  }catch(e){d.exec("ROLLBACK");throw e}
  setState("uploaded",new Date().toISOString());
  status.progress={done:0,total:pending()};kick();
  return info()
 }

 const pending=()=>{try{return open().prepare("SELECT COUNT(DISTINCT tbl||':'||rid) n FROM sync_outbox").get().n}catch{return 0}};
 function info(){
  const on=enabled();
  const fp=on?filesPending():{up:0,down:0};
  return{enabled:on,range:Number(getState("range"))||0,uploaded:getState("uploaded"),pending:on?pending():0,filesUp:Number(fp?.up)||0,filesDown:Number(fp?.down)||0,...status,
   state:on?status.state:"off",localOnly:[...LOCAL_ONLY]}
 }

 // ---- sending ----
 const rowOf=(table,id)=>open().prepare(`SELECT * FROM ${table} WHERE id=?`).get(id);
 const mapOf=(table,rid)=>open().prepare("SELECT sid,version FROM sync_map WHERE tbl=? AND rid=?").get(table,rid);
 const setMap=(table,rid,sid,version)=>open().prepare("INSERT INTO sync_map(tbl,rid,sid,version) VALUES(?,?,?,?) ON CONFLICT(tbl,rid) DO UPDATE SET sid=excluded.sid,version=excluded.version").run(table,rid,sid,version||0);
 const plain=r=>{const o={};for(const [k,v] of Object.entries(r))o[k]=typeof v==="bigint"?Number(v):v;return o};
 async function sendOne({tbl,rid}){
  const t=byTable[tbl];if(!t)return"skip";
  const local=rowOf(tbl,rid);
  if(local&&tbl==="object_records"&&LOCAL_ONLY.has(local.section_key))return"skip";
  if(local&&local.section_key===FINANCE&&!financeOk())return"skip";
  let sid=mapOf(tbl,rid)?.sid;
  if(!sid){const f=await account.api(`/api/collections/${t.coll}/records?perPage=1&fields=id,version&filter=${encodeURIComponent("rid="+Number(rid))}`);sid=f?.items?.[0]?.id||""}
  if(!local&&!sid)return"skip";
  let body;
  if(local){const row=plain(local);if(JSON.stringify(row).length>MAX_ROW)return"big";body={...t.fields(row),deleted:false,device:Number(getState("range"))||0}}
  else body={deleted:true};
  const timeout=local&&HEAVY.has(local.section_key)?300000:undefined;
  const patch=id=>account.api(`/api/collections/${t.coll}/records/${id}`,{method:"PATCH",body,timeout});
  let r;
  if(sid)r=await patch(sid);
  else{
   try{r=await account.api(`/api/collections/${t.coll}/records`,{method:"POST",body:{rid:Number(rid),...body},timeout})}
   catch(e){
    // the row is already there (an earlier sending reached the server, the answer did not come back) — change it instead
    if(e.status!==400||!e.data?.data?.rid)throw e;
    const f=await account.api(`/api/collections/${t.coll}/records?perPage=1&fields=id,version&filter=${encodeURIComponent("rid="+Number(rid))}`);
    const id=f?.items?.[0]?.id;if(!id)throw e;r=await patch(id)
   }
  }
  setMap(tbl,rid,r.id,r.version);
  if(local&&tbl==="object_records")try{queueUploads(local)}catch{}
  return"ok"
 }
 async function pushNow(){
  const d=open();
  for(;;){
   // an analysis still being written (the steps of the recognition change it) waits until it has rested 90 s
   const batch=d.prepare(`SELECT o.tbl,o.rid,MAX(o.seq) seq FROM sync_outbox o LEFT JOIN object_records r ON o.tbl='object_records' AND r.id=o.rid
    WHERE NOT COALESCE(r.section_key IN (${[...HEAVY].map(()=>"?").join(",")}) AND r.updated_at>datetime('now','-90 seconds'),0)
    GROUP BY o.tbl,o.rid ORDER BY MIN(o.seq) LIMIT 60`).all(...HEAVY);
   if(!batch.length)break;
   status.state="sending";
   // the objects before their sections and records (the server gives the rights by the object)
   const groups=[batch.filter(b=>b.tbl==="objects"),batch.filter(b=>b.tbl==="object_sections"),batch.filter(b=>b.tbl==="object_records")];
   for(const g of groups){
    for(let i=0;i<g.length;i+=6){
     // all six finish before the next step (a failed one must not leave the others running into the next cycle,
     // which would send the same rows again — 3 «rid not unique» at the first sending, 09.11.2026)
     const done=await Promise.allSettled(g.slice(i,i+6).map(async b=>{
      let res;
      try{res=await sendOne(b)}
      catch(e){if(!e.status||e.status>=500||e.status===401||e.status===429)throw e;res="refused";status.rejected++;status.rejectedWhy=e.data?.data?.rid?"Строка с таким номером уже есть на сервере":"Нет прав на этот объект или раздел — изменение осталось только на этом компьютере"}
      d.prepare("DELETE FROM sync_outbox WHERE tbl=? AND rid=? AND seq<=?").run(b.tbl,b.rid,b.seq);
      if(status.progress)status.progress.done++;
      return res
     }));
     const failed=done.find(x=>x.status==="rejected");if(failed)throw failed.reason
    }
   }
  }
  if(status.progress&&!pending())status.progress=null;
  if(status.state==="sending")status.state="idle"
 }

 // ---- receiving ----
 // Copy of a record deleted elsewhere (and of its nested records) into the trash tables of this base, one batch per object
 // and section in one receive. Drawings, service and local-only sections are not kept (their files go to «gone»).
 const TRASH_SKIP=new Set(["scheme-snapshots","trash",DOCS,...LOCAL_ONLY]);
 const TRASH_COLS="id,object_id,section_key,record_type,parent_id,title,data_json,created_at,updated_at";
 function remoteTrash(d,rid,batches){
  try{
   const old=d.prepare("SELECT * FROM object_records WHERE id=?").get(rid);
   if(!old||TRASH_SKIP.has(old.section_key))return;
   d.exec(`CREATE TABLE IF NOT EXISTS trash_batches(id INTEGER PRIMARY KEY AUTOINCREMENT,object_id INTEGER NOT NULL,object_name TEXT NOT NULL DEFAULT '',kind TEXT NOT NULL,section_key TEXT NOT NULL DEFAULT '',title TEXT NOT NULL DEFAULT '',count INTEGER NOT NULL DEFAULT 0,deleted_at TEXT NOT NULL,info_json TEXT NOT NULL DEFAULT '{}');
    CREATE TABLE IF NOT EXISTS trash_records(batch_id INTEGER NOT NULL,id INTEGER NOT NULL,object_id INTEGER NOT NULL,section_key TEXT NOT NULL,record_type TEXT NOT NULL,parent_id INTEGER,title TEXT NOT NULL,data_json TEXT NOT NULL,created_at TEXT,updated_at TEXT);`);
   const key=old.object_id+"|"+old.section_key;let b=batches.get(key);
   if(!b){const name=String(d.prepare("SELECT name FROM objects WHERE id=?").get(old.object_id)?.name||""),t=now();
    b=Number(d.prepare("INSERT INTO trash_batches(object_id,object_name,kind,section_key,title,count,deleted_at,info_json) VALUES(?,?,?,?,?,0,?,?)")
     .run(old.object_id,name,"record",old.section_key,"Удалено на телефоне или другом компьютере",new Date(t).toISOString(),JSON.stringify({remote:true,last_at:t})).lastInsertRowid);
    batches.set(key,b)}
   const ids=[rid],kids=d.prepare("SELECT id FROM object_records WHERE parent_id=?");
   for(let i=0;i<ids.length;i++)for(const k of kids.all(ids[i]))if(!ids.includes(k.id))ids.push(k.id);
   const have=d.prepare("SELECT 1 FROM trash_records WHERE batch_id=? AND id=?"),ins=d.prepare(`INSERT INTO trash_records(batch_id,${TRASH_COLS}) SELECT ?,${TRASH_COLS} FROM object_records WHERE id=?`);
   for(const id of ids)if(!have.get(b,id))ins.run(b,id);
   d.prepare("UPDATE trash_batches SET count=(SELECT COUNT(*) FROM trash_records WHERE batch_id=?) WHERE id=?").run(b,b)
  }catch(e){console.warn("IR Project sync trash:",e.message)}
 }
 function applyRows(table,items){
  const d=open(),cols=colsOf(table),gone=[],trashed=new Map();
  let n=0;
  d.exec("BEGIN");
  try{
   setState("applying","1");
   for(const it of items){
    const rid=Number(it.rid);
    // a change made here and not yet sent wins: it goes to the server next
    if(d.prepare("SELECT 1 FROM sync_outbox WHERE tbl=? AND rid=? LIMIT 1").get(table,rid))continue;
    if(it.deleted){
     if(table==="objects"){d.prepare("DELETE FROM object_records WHERE object_id=?").run(rid);d.prepare("DELETE FROM object_sections WHERE object_id=?").run(rid)}
     // a drawing removed on another computer: its file goes here too (the server keeps it 30 days for the trash there)
     if(table==="object_records"&&userBase()){const old=d.prepare("SELECT * FROM object_records WHERE id=?").get(rid);const rel=docRel(old);if(rel)gone.push(rel)}
     // a record deleted on the phone or on another computer: a copy into this computer's trash first (7 days, «Корзина»
     // of the object), as a deletion made here (engineer 25.12.2026 «удаление с телефона через корзину»)
     if(table==="object_records")remoteTrash(d,rid,trashed)
     d.prepare(`DELETE FROM ${table} WHERE id=?`).run(rid)
    }else{
     const row=it.row&&typeof it.row==="object"?it.row:null;if(!row)continue;
     if(table==="object_records"&&LOCAL_ONLY.has(row.section_key))continue;
     if(row.section_key===FINANCE&&!financeOk())continue;
     if(table==="object_records"&&typeof row.data_json==="string"&&userBase()){
      for(const rel of [...imagesIn(row.data_json),...ocrParts(row)]){const st=fileState(rel)?.state;if(st!=="up"&&st!=="down"&&!fs.existsSync(path.join(userBase(),...rel.split("/"))))setFile(rel,"need",Number(row.object_id),row.section_key)}
      const dr=docRel({...row,object_id:row.object_id});
      if(dr&&!fs.existsSync(path.join(userBase(),...dr.split("/")))){
       // the same file here already (loaded on this computer too) — a copy instead of taking it from the server
       const i=docInfo(row),twin=i.sha?d.prepare("SELECT * FROM object_records WHERE object_id=? AND section_key=? AND record_type='document' AND id<>? AND data_json LIKE ?").all(Number(row.object_id),DOCS,rid,"%"+i.sha+"%").map(docRel).map(r=>r&&path.join(userBase(),...r.split("/"))).find(f=>f&&fs.existsSync(f)):null;
       if(twin){try{const to=path.join(userBase(),...dr.split("/"));fs.mkdirSync(path.dirname(to),{recursive:true});fs.copyFileSync(twin,to);setFile(dr,"down")}catch{setFile(dr,"need",Number(row.object_id),DOCS)}}
       else setFile(dr,"need",Number(row.object_id),DOCS)
      }
      row.data_json=localizeJson(row.data_json,userBase())
     }
     const keys=cols.filter(c=>c!=="id"&&row[c]!==undefined);
     const vals=keys.map(k=>{const v=row[k];return v===null||typeof v==="number"||typeof v==="string"?v:typeof v==="boolean"?(v?1:0):JSON.stringify(v)});
     // a row that does not fit this database (an older or a broken one) is passed by, the rest go on
     try{d.prepare(`INSERT INTO ${table}(id${keys.map(k=>","+k).join("")}) VALUES(?${keys.map(()=>",?").join("")}) ON CONFLICT(id) DO UPDATE SET ${keys.map(k=>k+"=excluded."+k).join(",")||"id=id"}`).run(rid,...vals)}
     catch(e){status.skipped=(status.skipped||0)+1;continue}
    }
    setMap(table,rid,it.id,it.version);n++
   }
   setState("applying","0");
   fixSequences();
   d.exec("COMMIT")
  }catch(e){try{setState("applying","0")}catch{}d.exec("ROLLBACK");throw e}
  for(const rel of gone){try{fs.rmSync(path.join(userBase(),...rel.split("/")),{force:true});d.prepare("DELETE FROM sync_files WHERE rel=?").run(rel)}catch{}}
  return n
 }
 // Доступ, выданный позже (просьба инженера 12.11.2026 «инженеру дал доступ в завершённые ранее объекты, а у него
 // они не подгрузились»): забираются только строки, изменённые после прошлого обмена, а строки старого объекта не
 // меняются от того, что человеку открыли доступ. Поэтому набор своих строк доступа (`access`: объект и раздел)
 // сверяется при каждом обмене; изменился — обмен идёт с начала: сервер отдаёт все видимые строки, а забираются
 // только те, которых здесь нет или они старее (по номеру версии).
 async function accessChanged(){
  const u=account.info().user;if(!u||u.role==="admin")return null;
  const rows=await account.list("access",`filter=${encodeURIComponent(`user='${u.id}'`)}`);
  const sig=u.id+":"+rows.map(a=>a.object_rid+"|"+(a.section_key||"")).sort().join(",")+(financeOk()?"|finance":"");
  return sig!==getState("access_sig")?sig:null
 }
 // право на «Финансы» у вошедшего: администратор — всегда; иначе по роли (Панель администратора → «Роли и права»)
 function financeOk(){
  const u=account.info().user;if(!u)return false;if(u.role==="admin")return true;
  return["edit","view"].includes(u.perms?.sections?.[FINANCE])
 }
 // Копии финансов, взятые с сервера (есть в sync_map), на компьютере без права стираются тихо: триггеры молчат
 // (applying), удаление на сервер не уходит, а при выдаче права обмен начнётся с начала (подпись accessChanged).
 // Строки, которых на сервере нет (только здесь), не трогаются — окно их всё равно не показывает.
 function financePurge(){
  if(financeOk())return 0;
  const d=open(),n={c:0};
  const tables=[["object_records","records"],["object_sections","sections"]];
  if(!tables.some(([t])=>d.prepare(`SELECT 1 FROM ${t} x JOIN sync_map m ON m.tbl=? AND m.rid=x.id WHERE x.section_key=? LIMIT 1`).get(t,FINANCE)))return 0;
  d.exec("BEGIN");
  try{
   setState("applying","1");
   for(const [t] of tables){
    const ids=d.prepare(`SELECT x.id FROM ${t} x JOIN sync_map m ON m.tbl=? AND m.rid=x.id WHERE x.section_key=?`).all(t,FINANCE).map(r=>r.id);
    for(const id of ids){d.prepare(`DELETE FROM ${t} WHERE id=?`).run(id);d.prepare("DELETE FROM sync_map WHERE tbl=? AND rid=?").run(t,id);d.prepare("DELETE FROM sync_outbox WHERE tbl=? AND rid=?").run(t,id);n.c++}
   }
   setState("applying","0");d.exec("COMMIT")
  }catch(e){try{setState("applying","0")}catch{}d.exec("ROLLBACK");throw e}
  return n.c
 }
 async function pullNow(){
  let changed=0;
  try{if(financePurge())changed++}catch{}
  let sig=null;try{sig=await accessChanged()}catch{}
  if(sig)for(const {coll} of TABLES)setState("since_"+coll,"");
  for(const {table,coll} of TABLES){
   const since=getState("since_"+coll);
   // Список изменённых — порциями по 100 без подсчёта всего числа, тяжёлые записи (разбор ~9 МБ) отдельным списком:
   // сервер выбирает строки целиком, и страница из 500 с тяжёлыми не укладывалась в его 30 с (15.11.2026, обмен
   // стоял с 08:04 — «context deadline exceeded» в журнале сервера на page=2).
   const heavyF=[...HEAVY].map(k=>`section_key="${k}"`).join("||");
   const parts=coll==="records"?[`section_key!="${[...HEAVY][0]}"`,heavyF]:[""];
   let last=since,need=[],heavy=[];
   for(const part of parts){
    const f=[since?`updated>="${since}"`:"",part].filter(Boolean).map(x=>part&&since?`(${x})`:x).join("&&");
    const filter=f?`&filter=${encodeURIComponent(f)}`:"";
    const per=part===heavyF?10:PULL_PAGE;
    for(let page=1;page<5000;page++){
     const r=await account.api(`/api/collections/${coll}/records?perPage=${per}&page=${page}&skipTotal=1&sort=updated,id&fields=id,rid,version,updated${coll==="records"?",section_key":""}${filter}`,{timeout:60000});
     const items=r?.items||[];
     for(const it of items){
      const m=mapOf(table,Number(it.rid));
      if(!(m&&m.sid===it.id&&Number(m.version)>=Number(it.version)))(HEAVY.has(it.section_key)?heavy:need).push(it.id);
      if(it.updated>last)last=it.updated
     }
     if(items.length<per)break
    }
   }
   for(let i=0;i<need.length;i+=40){
    const ids=need.slice(i,i+40),f=ids.map(id=>`id='${id}'`).join("||");
    const r=await account.api(`/api/collections/${coll}/records?perPage=40&filter=${encodeURIComponent(f)}`,{timeout:120000});
    const items=(r?.items||[]).sort((a,b)=>Number(a.rid)-Number(b.rid));
    changed+=applyRows(table,items)
   }
   for(const id of heavy){
    const it=await account.api(`/api/collections/${coll}/records/${id}`,{timeout:300000}).catch(e=>{if(e.status===404)return null;throw e});
    if(it)changed+=applyRows(table,[it])
   }
   if(last&&last!==since)setState("since_"+coll,last)
  }
  if(sig)setState("access_sig",sig);
  if(getState("pulled")!=="1")setState("pulled","1");
  if(changed)status.changedAt=now();
  return changed
 }

 // ---- the company card: name and logo (the engineer, 12.11.2026 «логотип фирмы не переносится когда другой пользователь
 // заходит под своим логином») ----
 // The card lives in company-profile.json of the computer (src/company-store.js), the logo — a picture in images/. The
 // administrator's card goes to the server collection «meta» (key "company_profile", the logo inline as data:…;
 // everyone signed in reads it, only the administrator writes — pb_migrations/1762690000_ir_access.js); every other
 // computer takes it into its own company-profile.json and the windows paint it at once (onCompany).
 // The last card sent or taken is remembered by its sum: a card changed here goes up (administrator), a newer one on
 // the server comes down; a computer that has not exchanged yet takes the server's card first, so a second computer
 // of the administrator with an old card does not send it over the real one.
 const COMPANY_KEY="company_profile",COMPANY_RID=1;
 const LOGO_RE=/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/;
 const companyFile=()=>path.join(userBase(),"company-profile.json");
 const sumOf=c=>require("node:crypto").createHash("sha1").update(String(c.name||"")+"\n"+String(c.logo||"")).digest("hex");
 function localCompany(){
  let p={};try{p=JSON.parse(fs.readFileSync(companyFile(),"utf8"))||{}}catch{}
  let logo="";
  try{const f=String(p.logo||"");if(f&&fs.existsSync(f)){const ext=path.extname(f).toLowerCase();logo="data:"+(ext===".png"?"image/png":ext===".webp"?"image/webp":"image/jpeg")+";base64,"+fs.readFileSync(f).toString("base64")}}catch{}
  return{name:String(p.name||"").trim(),logo,file:String(p.logo||"")}
 }
 function takeCompany(row,here){
  const name=String(row.name||"").trim().slice(0,300),logo=LOGO_RE.test(String(row.logo||""))&&String(row.logo).length<8e6?String(row.logo):"";
  let file="";
  if(logo){
   const m=/^data:image\/(png|jpeg|webp)/.exec(logo),ext=m[1]==="jpeg"?".jpg":"."+m[1];
   const dir=path.join(userBase(),"images");fs.mkdirSync(dir,{recursive:true});
   file=path.join(dir,"company-logo-"+sumOf({logo}).slice(0,12)+ext);
   if(!fs.existsSync(file)){const tmp=file+".part";fs.writeFileSync(tmp,Buffer.from(logo.slice(logo.indexOf(",")+1),"base64"));fs.renameSync(tmp,file)}
  }
  const tmp=companyFile()+".part";fs.writeFileSync(tmp,JSON.stringify({name,logo:file},null,2),"utf8");fs.renameSync(tmp,companyFile());
  // the earlier logo taken from the server is not needed any more (a logo chosen here by hand is left alone)
  if(here.file&&here.file!==file&&/^company-logo-[0-9a-f]{12}\.(png|jpg|webp)$/.test(path.basename(here.file))){try{fs.rmSync(here.file,{force:true})}catch{}}
  status.companyAt=new Date(now()).toISOString();
  try{onCompany?.({name,logo:file})}catch{}
 }
 async function companyExchange(){
  if(!userBase()||!account.info().signedIn)return"";
  const r=await account.api(`/api/collections/meta/records?perPage=1&filter=${encodeURIComponent(`key="${COMPANY_KEY}"`)}`);
  const it=r?.items?.[0]||null,srv=it&&it.row&&typeof it.row==="object"&&!it.deleted?it.row:null;
  const last=getState("company_sum"),here=localCompany(),hereSum=sumOf(here);
  const admin=account.info().user?.role==="admin";
  if(admin&&hereSum!==last&&(last||!srv)&&(here.name||here.logo)){
   const row={name:here.name,logo:here.logo};
   if(it)await account.api(`/api/collections/meta/records/${it.id}`,{method:"PATCH",body:{row,deleted:false}});
   else await account.api("/api/collections/meta/records",{method:"POST",body:{rid:COMPANY_RID,key:COMPANY_KEY,row,device:Number(getState("range"))||0}});
   setState("company_sum",hereSum);return"sent"
  }
  if(srv){
   const srvSum=sumOf({name:String(srv.name||"").trim(),logo:String(srv.logo||"")});
   if(srvSum!==last){if(srvSum!==hereSum)takeCompany(srv,here);setState("company_sum",srvSum);return srvSum!==hereSum?"taken":""}
  }
  return""
 }
 // ---- общие данные компании (02.12.2026): налоговый режим и ставки, работники с удостоверениями ----
 // Лежат в company-data.json компьютера (src/company-data.js). Как карточка компании: администратор отдаёт на сервер
 // (meta, ключи company_tax / company_workers), остальные берут; сумма последнего отданного или взятого — в state.
 const DATA_KEYS=[["tax","company_tax",3],["workers","company_workers",4]];
 let cdata=null;
 const companyData=()=>cdata||(cdata=require("./company-data").createCompanyData({getUserDataPath:userBase}));
 const dataSum=v=>require("node:crypto").createHash("sha1").update(JSON.stringify(v??null)).digest("hex");
 async function dataExchange(){
  if(!userBase()||!account.info().signedIn)return"";
  const admin=account.info().user?.role==="admin",cd=companyData();let changed=false;
  for(const[key,mkey,rid]of DATA_KEYS){
   const r=await account.api(`/api/collections/meta/records?perPage=1&filter=${encodeURIComponent(`key="${mkey}"`)}`);
   const it=r?.items?.[0]||null,srv=it&&it.row&&typeof it.row==="object"&&!it.deleted?it.row:null;
   const last=getState("data_sum_"+key),here=cd.get(key),hereSum=dataSum(here);
   // работников отдаёт и тот, чья роль «изменяет» раздел «Работники» (инженер 03.12.2026 «я сам буду права распределять»;
   // сервер принимает — pb_migrations/1764900000_ir_company_workers.js); налоги — только администратор
   const may=admin||(key==="workers"&&account.info().user?.perms?.sections?.workers==="edit");
   if(may&&here&&hereSum!==last&&(last||!srv)){
    const row={value:here};
    try{
     if(it)await account.api(`/api/collections/meta/records/${it.id}`,{method:"PATCH",body:{row,deleted:false}});
     else await account.api("/api/collections/meta/records",{method:"POST",body:{rid,key:mkey,row,device:Number(getState("range"))||0}});
    }catch(e){if(admin)throw e;status.companyDataError="Сервер пока не принимает работников не от администратора: "+String(e?.message||e);continue}
    setState("data_sum_"+key,hereSum);continue
   }
   if(srv){const v=srv.value??null,s=dataSum(v);if(s!==last){if(s!==hereSum){cd.set(key,v);changed=true}setState("data_sum_"+key,s)}}
  }
  if(changed)try{onCompanyData?.()}catch{}
  return changed?"taken":""
 }
 let lastCompany=0;
 function companyTick(force){
  if(!force&&now()-lastCompany<60e3)return;
  lastCompany=now();
  serial(companyExchange).catch(e=>{status.companyError=String(e?.message||e)});
  serial(dataExchange).catch(e=>{status.companyDataError=String(e?.message||e)})
 }

 // ---- the loop ----
 // one exchange at a time: a timer and a button must not send the same row twice
 let chain=Promise.resolve();
 const serial=fn=>{const p=chain.then(fn,fn);chain=p.catch(()=>{});return p};
 const push=()=>serial(pushNow),pull=()=>serial(pullNow);
 let running=false,again=false,lastPull=0,timer=null;
 async function cycle({force=false}={}){
  if(running){again=true;return}
  // (the company card goes and comes for everyone signed in, even with the exchange of the base turned off)
  try{if(account.info().signedIn)companyTick(force)}catch{}
  if(!enabled())return;
  if(!account.info().signedIn){status.state="signed-out";return}
  running=true;
  try{
   await push();
   if(force||now()-lastPull>15e3||again){await pull();lastPull=now()}
   await serial(async()=>{queueOldFiles();try{queueOldDocs()}catch(e){console.warn("IR Project sync docs:",e.message)}await sendFiles();await takeFiles()});
   status.state="idle";status.error="";status.lastAt=new Date(now()).toISOString()
  }catch(e){
   // «Нет связи» — только когда до сервера правда не достучались; ошибка внутри программы показывается своими словами
   status.state=e.status?"error":e.net?"offline":"local";status.error=String(e.message||e);
   if(!e.status&&!e.net)console.warn("IR Project sync:",e?.stack||e)
  }
  finally{running=false;if(again){again=false;setTimeout(()=>void cycle(),500)}}
 }
 function kick(){setTimeout(()=>void cycle(),50)}
 if(timers){timer=setInterval(()=>void cycle(),5e3);timer.unref?.();setTimeout(()=>void cycle(),8e3).unref?.()}
 function close(){if(timer)clearInterval(timer);try{db?.close()}catch{}db=null}
 return{info,enable,disable,uploadAll,cycle,push,pull,close,companyExchange:()=>serial(companyExchange),LOCAL_ONLY}
}
module.exports={createServerSync,LOCAL_ONLY,HEAVY,RANGE,triggersSql,relOf,imagesIn,localizeJson,docRel};
