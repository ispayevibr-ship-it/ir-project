"use strict";
/*
 * IR Project AI: the placement of an analysis («Расставить», the placement by new rules of the pack) in a thread of its own.
 * In the main process it held every window of the program: on the engineer's base 09.12.2026 one placement of ИР-71535 —
 * 72 s, then 11 s — and Windows wrote «не отвечает» (the engineer 09.12.2026 «если свернуть окно все время расстановки, то
 * все, программа не отвечает»). Here the same montage runs on its own connection to the same file (as the batch of
 * writes in src/ai-db-batch.js does); the main process only waits for the answer. One placement per thread: the thread
 * loads the rules as they are now (a new pack — the next thread takes it).
 */
const {parentPort,workerData}=require("node:worker_threads");
const Module=require("node:module"),path=require("node:path");
const W=workerData||{};
// (no Electron in a thread: what the modules ask of it — the folder of the data and the version)
const electron={app:{getPath:()=>W.userData,getVersion:()=>W.version||"0",isPackaged:true,on(){}},BrowserWindow:{getAllWindows:()=>[]},ipcMain:{handle(){},on(){}}};
const load0=Module._load;Module._load=function(request,...rest){return request==="electron"?electron:load0.call(this,request,...rest)};
const send=m=>{try{parentPort.postMessage(m)}catch(_e){}};
let montage=null;
try{
 const getUserDataPath=()=>W.userData;
 const database=require("./database");database.openDatabase();
 if(W.dataDir)require("./ai-knowledge-dirs").setDataDir(W.dataDir);
 const trash=require("./trash").createTrash({getUserDataPath});
 const knowledge=require("./ai-knowledge").createKnowledge({getUserDataPath});
 try{knowledge.list()}catch(_e){}
 const base=require("./ai-knowledge-base").createKnowledgeBase({getUserDataPath});
 const training=require("./ai-training").createTraining({database,getUserDataPath,base});
 const batch=require("./ai-db-batch");
 const documents=require("./ai-document-store").createStore({getUserDataPath,dialog:null,shell:null,database,trash});
 montage=require("./ai-montage").createMontage({database,documents,drafts:{},renderer:{regionPreview:async()=>{throw Error("нет листа в потоке расстановки")}},engine:{},
  knowledge,base,training,writes:batch.createBatch({getUserDataPath,database}),draftIds:batch.createIndex({getUserDataPath}),trash,
  rulesInfo:()=>W.rules||null,onProgress:payload=>send({progress:payload})});
}catch(error){send({failed:String(error?.stack||error?.message||error).slice(0,2000)})}
if(montage){
 parentPort.on("message",m=>{
  const t=Date.now();
  try{const result=montage.place(m.objectId,m.draftId,m.heights);send({done:true,ok:true,result,ms:Date.now()-t})}
  catch(error){send({done:true,ok:false,error:String(error?.message||error).slice(0,1000)})}
 });
 send({ready:true,at:path.basename(__dirname)});
}
