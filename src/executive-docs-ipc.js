"use strict";
/*
 * Исполнительная документация, main process: the documents of quality loaded for an object (copied into
 * userData/executive-documents/<object>) and the export — a .docx made by the page, or a PDF printed here from its HTML in
 * a hidden window; the loaded documents of quality and as-built surveys go next to it, in a folder by groups.
 * Every export keeps a copy in userData/executive-documents/<object>/issued for the list of exported acts; the signed
 * scans of the acts are loaded like the documents of quality (kind «scan»).
 * Channels ai-documents:exec-* — the installed preload passes ai-documents:*.
 */
const fs=require("node:fs"),path=require("node:path"),crypto=require("node:crypto");
function createExecutiveDocs({getUserDataPath,dialog,shell,getWindow}){
 const root=()=>{const dir=path.join(getUserDataPath(),"executive-documents");fs.mkdirSync(dir,{recursive:true});return dir};
 const safe=v=>String(v||"файл").replace(/[<>:"/\\|?*\x00-\x1F]/g,"_").replace(/\s+/g," ").trim().slice(0,120)||"файл";
 const inside=file=>{if(!file)return false;const t=path.resolve(String(file));return t.startsWith(path.resolve(root())+path.sep)};
 // Documents of quality: PDF or a photo; as-built surveys also come as drawings (DWG, DXF) and scans (TIFF).
 const KINDS={cert:{title:"Документ о качестве (сертификат, паспорт)",name:"Сертификат",ext:["pdf","png","jpg","jpeg"]},
  survey:{title:"Исполнительная съёмка",name:"Исполнительная съёмка",ext:["pdf","png","jpg","jpeg","tif","tiff","dwg","dxf"]},
  scan:{title:"Скан подписанного акта",name:"Скан",ext:["pdf","png","jpg","jpeg","tif","tiff"]}};
 async function add({objectId,kind}={}){
  const K=KINDS[kind]||KINDS.cert,EXT=K.ext.map(e=>"."+e);
  const r=await dialog.showOpenDialog(getWindow(),{title:K.title,properties:["openFile","multiSelections"],filters:[{name:K.name,extensions:K.ext}]});
  if(r.canceled||!r.filePaths?.length)return[];
  const dir=path.join(root(),String(Number(objectId)||0));fs.mkdirSync(dir,{recursive:true});
  return r.filePaths.filter(f=>EXT.includes(path.extname(f).toLowerCase())).map(f=>{const ext=path.extname(f).toLowerCase(),name=path.basename(f),dest=path.join(dir,`${Date.now()}-${crypto.randomBytes(4).toString("hex")}-${safe(path.basename(f,ext))}${ext}`);fs.copyFileSync(f,dest);return{path:dest,name}})
 }
 async function open({path:file}={}){if(!inside(file)||!fs.existsSync(file))return false;const e=await shell.openPath(path.resolve(file));if(e)throw Error(e);return true}
 function remove({path:file}={}){if(!inside(file))return false;try{fs.rmSync(path.resolve(file),{force:true});return true}catch{return false}}
 async function pdfOf(html,opts={}){
  const {BrowserWindow}=require("electron"),tmp=path.join(root(),`print-${Date.now()}-${crypto.randomBytes(3).toString("hex")}.html`);
  fs.writeFileSync(tmp,String(html||""),"utf8");
  const w=new BrowserWindow({show:false,webPreferences:{javascript:false,sandbox:true}});
  try{await w.loadFile(tmp);return await w.webContents.printToPDF({pageSize:"A4",printBackground:true,preferCSSPageSize:true,...(opts.margins?{margins:opts.margins}:{})})}
  finally{w.destroy();fs.rmSync(tmp,{force:true})}
 }
 // margins — поля листа в дюймах (выгрузка объекта в PDF: узкие поля, инженер 03.12.2026 «на весь лист»)
 async function exportDocs({format="docx",name="Исполнительная документация",html="",docx=null,attachments=[],objectId=null,margins=null}={}){
  const pdf=format==="pdf",r=await dialog.showSaveDialog(getWindow(),{defaultPath:safe(name)+(pdf?".pdf":".docx"),filters:[pdf?{name:"PDF",extensions:["pdf"]}:{name:"Документ Word",extensions:["docx"]}]});
  if(r.canceled||!r.filePath)return null;
  const bytes=pdf?await pdfOf(html,{margins:margins&&typeof margins==="object"?{top:+margins.top||0,bottom:+margins.bottom||0,left:+margins.left||0,right:+margins.right||0}:null}):Buffer.from(docx||[]);fs.writeFileSync(r.filePath,bytes);
  // A copy for the list of exported acts («Выгруженные акты»): it opens even when the saved file is moved.
  let archived="";if(objectId!=null){try{const dir=path.join(root(),String(Number(objectId)||0),"issued");fs.mkdirSync(dir,{recursive:true});archived=path.join(dir,`${Date.now()}-${safe(path.basename(r.filePath,path.extname(r.filePath)))}${pdf?".pdf":".docx"}`);fs.writeFileSync(archived,bytes)}catch{archived=""}}
  // The documents of quality and surveys: next to the file, «<имя> — приложения/<группа>/<что это> — <файл>».
  let copied=0;const missing=[];
  if(Array.isArray(attachments)&&attachments.length){
   const base=path.join(path.dirname(r.filePath),path.basename(r.filePath,path.extname(r.filePath))+" — приложения");
   for(const a of attachments){if(!inside(a?.path)||!fs.existsSync(a.path)){missing.push(a?.name||"");continue}
    const dir=path.join(base,safe(a.group||"Прочее"));fs.mkdirSync(dir,{recursive:true});
    const ext=path.extname(a.path);let dest=path.join(dir,safe((a.title?a.title+" — ":"")+path.basename(a.name||a.path,path.extname(a.name||a.path)))+ext);
    for(let i=2;fs.existsSync(dest);i++)dest=dest.replace(/( \(\d+\))?(\.[^.]+)$/,` (${i})$2`);
    fs.copyFileSync(a.path,dest);copied++}}
  try{shell.showItemInFolder(r.filePath)}catch{}
  return{path:r.filePath,archived,copied,missing}
 }
 // Несколько PDF за раз — по одному на объект (буклеты): папка выбирается один раз, файлы — по названиям объектов
 // (инженер 28.11.2026 «каждый буклет должен выгружаться отдельно, с названием объекта»); тот же файл — «(2)», «(3)».
 async function exportMany({files=[],title="Папка для буклетов"}={}){
  const list=(Array.isArray(files)?files:[]).filter(f=>f&&f.html);if(!list.length)return null;
  const r=await dialog.showOpenDialog(getWindow(),{title,properties:["openDirectory","createDirectory"]});
  if(r.canceled||!r.filePaths?.[0])return null;
  const dir=r.filePaths[0],paths=[];
  for(const f of list){let dest=path.join(dir,safe(f.name)+".pdf");for(let i=2;fs.existsSync(dest);i++)dest=path.join(dir,safe(f.name)+` (${i}).pdf`);
   fs.writeFileSync(dest,await pdfOf(f.html));paths.push(dest)}
  try{shell.showItemInFolder(paths[0])}catch{}
  return{path:paths[0],paths,dir}
 }
 // Отчёт под паролем (финансы, инженер 02.12.2026): PDF — стандартная защита AES-256 (pdf-encrypt.js), HTML приходит
 // из окна уже зашифрованным (открывается в браузере только с паролем).
 async function exportSecure({format="pdf",name="Отчёт",html="",password=""}={}){
  const pdf=format==="pdf",r=await dialog.showSaveDialog(getWindow(),{defaultPath:safe(name)+(pdf?".pdf":".html"),filters:[pdf?{name:"PDF",extensions:["pdf"]}:{name:"Страница HTML",extensions:["html"]}]});
  if(r.canceled||!r.filePath)return null;
  const bytes=pdf?require("./pdf-encrypt.js").encryptPdf(await pdfOf(html),String(password||"")):Buffer.from(String(html||""),"utf8");
  fs.writeFileSync(r.filePath,bytes);try{shell.showItemInFolder(r.filePath)}catch{}
  return{path:r.filePath}
 }
 return{add,open,remove,exportDocs,exportMany,exportSecure,pdfOf}
}
module.exports={createExecutiveDocs};
