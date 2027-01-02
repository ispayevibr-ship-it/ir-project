"use strict";
/*
 * IR Project AI: main-process services and their IPC channels in one place, so that they can
 * arrive with a hot update together with the renderer. main.js keeps the admin password check.
 * API: the contract with main.js; a hot update with another number is not loaded.
 */
const API=1;
// A failure to start (a module of the update that does not load here) is written to userData/ai-hot-error.txt before
// main.js falls back to the installed modules — otherwise it is seen nowhere.
function register(deps){
 try{return registerAll(deps)}
 catch(error){
  try{const fs=require("node:fs"),path=require("node:path");
   fs.writeFileSync(path.join(deps.getUserDataPath(),"ai-hot-error.txt"),new Date().toISOString()+"\n"+__filename+"\nnode "+process.versions.node+", electron "+(process.versions.electron||"?")+"\n"+String(error?.stack||error),"utf8")}catch(_e){}
  throw error
 }
}
function registerAll({ipcMain,getUserDataPath,safeStorage,netFetch,dialog:nativeDialog,shell,database,getWindow,checkAdmin:checkAdminPassword}){
 // (the connection of the program waits up to 8 s for the placement thread's writes instead of «database is locked»:
 // the installed src/database.js opens it without a wait — opened again here, at the start, with it)
 try{if(typeof database?.closeDatabase==="function"&&typeof database.openDatabase==="function"){database.closeDatabase();database.openDatabase()?.exec?.("PRAGMA busy_timeout=8000")}}
 catch(error){console.warn("IR Project: database wait",error?.message);try{database.getObject?.(0)}catch(_e){try{database.openDatabase()}catch(_e2){}}}
 // Windows names the notification by the program's id: without it the header reads "electron.app.IR Project".
 // The installer's shortcut carries appId com.irproject.app (package.json), so the header becomes "IR Project".
 try{if(process.platform==="win32")require("electron").app.setAppUserModelId("com.irproject.app")}catch(_){}
 // Administrator: signed in to the server as administrator (src/server-account.js) or confirmed by the old password.
 const checkAdmin=e=>{if(account?.isAdmin?.())return;checkAdminPassword(e)};
 // Windows: after a native window (a question, a file dialog) the page takes no keys until the program is minimized and
 // opened again — Chromium leaves the keyboard elsewhere (an Electron bug). The window gets it back the same way: blur,
 // then focus. After every file dialog of these modules, and on request of the page (ai-settings:refocus, see
 // src/ir-dialog-guard.js: after each confirm() and on a click into a field while the page has no focus).
 let account=null;
 const refocus=(win,contents,force)=>{
  if(!win||win.isDestroyed()||win.isMinimized()||!win.isVisible())return false; // (focus would show a window building hidden)
  const page=contents||win.webContents;
  if(!force&&win.isFocused()&&page.isFocused())return false;
  win.blur();win.focus();page.focus();return true
 };
 const afterDialog=fn=>async(...args)=>{try{return await fn(...args)}finally{refocus(getWindow(),null,true)}};
 const dialog=Object.assign(Object.create(nativeDialog),{showOpenDialog:afterDialog((...a)=>nativeDialog.showOpenDialog(...a)),showSaveDialog:afterDialog((...a)=>nativeDialog.showSaveDialog(...a))});
 const {createStore}=require("./ai-document-store");
 const {createEngine}=require("./ai-claude-engine");
 const {createPdfRenderer}=require("./ai-pdf-renderer");
 const {createSchemeDrafts}=require("./ai-scheme-draft");
 const {createMontage}=require("./ai-montage");
 const {createKnowledge}=require("./ai-knowledge");
 const {createKnowledgeBase}=require("./ai-knowledge-base");
 const {createGithubSync}=require("./ai-github-sync");
 const {createTraining}=require("./ai-training");
 try{require("node:fs").rmSync(require("node:path").join(getUserDataPath(),"ai-hot-error.txt"),{force:true})}catch(_e){}
 // Корзина удалённого на 7 дней (src/trash.js): всё, что удаляется в объекте, и сами объекты можно вернуть.
 const trash=require("./trash").createTrash({getUserDataPath});
 const documents=createStore({getUserDataPath,dialog,shell,database,getWindow,trash});
 const ownEngine=createEngine({getUserDataPath,safeStorage,fetch:netFetch});
 // Without Claude of its own and signed in to the company's server — the administrator's Claude through the server
 // (src/server-relay.js): the analysis, the chat «Чат с администратором»; the administrator's program does the jobs.
 let chat=null;
 const relay=require("./server-relay").createRelay({account:()=>account,engine:ownEngine,getUserDataPath,chat:()=>chat,
  version:()=>{try{return require("electron").app.getVersion()}catch{return""}}});
 const engine=relay.engine;
 const raster=createPdfRenderer({database,documents});
 const knowledge=createKnowledge({getUserDataPath});
 // The abbreviations learned from Claude's processing are written out on every sheet before it is read.
 // (the readings of OCR of each drawing file remembered on this computer and on the server: src/ai-ocr-memory.js)
 const drafts=createSchemeDrafts({database,documents,aliases:()=>knowledge.aliases(),ocrMemory:require("./ai-ocr-memory").createOcrMemory({database,getUserDataPath})});
 const base=createKnowledgeBase({getUserDataPath});
 // The engineer's own structure types join the catalog before anything is read or sent to Claude.
 try{knowledge.list()}catch(error){console.warn("IR Project: engineer's types not loaded",error)}
 // What this computer learned goes to the repository (knowledge/inbox/) when the administrator gave a token.
 // Without a token — through the company's server, with the consent asked at the first start (src/server-account-page.js).
 const github=createGithubSync({getUserDataPath,safeStorage,fetch:netFetch,signedIn:()=>{try{return Boolean(account?.info().signedIn)}catch{return false}},
  appVersion:()=>{try{return require("electron").app.getVersion()}catch{return""}}});
 github.startHourly();
 // The database kept light: of each object the 2 newest analyses of the drawings (and the placed one) stay, the older go —
 // 90 s after the start and once a day (src/ai-db-cleanup.js; the engineer, 06.11.2026 «Хранить 2 последних»).
 try{require("./ai-db-cleanup").createCleanup({getUserDataPath}).start()}catch(error){console.warn("IR Project: database cleanup",error)}
 // The data of the drawings come from the closed repository (knowledge/data.json) into userData/knowledge-data: at the
 // start and every hour; the knowledge base reads them before the open knowledge of the update.
 const dataDir=require("node:path").join(getUserDataPath(),"knowledge-data");
 require("./ai-knowledge-dirs").setDataDir(dataDir);
 // (what came is told to the pack of schemes: the window of the scheme then offers «Обновить схему» — the engineer,
 // 04.11.2026: «где кнопка обновить схему? нет такой»)
 const pullData=()=>github.pullData({dir:dataDir}).then(r=>{try{schemePack?.noteData(r?.paths)}catch(_e){}return r})
  .catch(error=>console.warn("IR Project: data of the drawings not pulled",error.message));
 setTimeout(pullData,15e3).unref?.();setInterval(pullData,3600e3).unref?.();
 // The pack of schemes (src/ai-scheme-pack.js): the 3D of the montage scheme and the checked data of the drawings come
 // from the closed repository without a new version of the program — at the start, every 15 minutes and when a scheme
 // is opened (the window asks, src/scheme-updates.js).
 let schemePack=null;
 let prebuild=null;
 const appVersion=()=>{try{return require("electron").app.getVersion()}catch{return"0"}};
 // What runs in the main process: the version of the update these modules came from and when they started.
 const startedAt=new Date().toISOString();
 const hotVersion=()=>{try{return JSON.parse(require("node:fs").readFileSync(require("node:path").join(__dirname,"..","hot-manifest.json"),"utf8")).version||""}catch{return"установленная"}};
 // What the engineer changed after a placement and the schemes confirmed as right: examples for the next analysis.
 const training=createTraining({database,getUserDataPath,base});
 // A placement writes thousands of rows: in one transaction, not one disk wait per row.
 const writes=require("./ai-db-batch").createBatch({getUserDataPath,database});
 const draftIds=require("./ai-db-batch").createIndex({getUserDataPath});
 const montageArgs={database,documents,drafts,renderer:raster,engine,knowledge,base,training,writes,draftIds,trash,rulesInfo:()=>schemePack?.rulesInfo?.()||null,
  // (progress to every window: the recognition page may be in a window of its own, not the main one)
  onProgress:payload=>{for(const w of require("electron").BrowserWindow.getAllWindows())try{if(!w.isDestroyed()&&!w.webContents.isDestroyed())w.webContents.send("ai-montage:progress",payload)}catch{}}};
 const montage=createMontage(montageArgs);
 // The installed preload passes only ai-documents/engine/settings/montage channels: knowledge, GitHub and diagnostics
 // are also served as ai-settings:<group>-<name> (see aiChannel in the windows), so a hot update reaches them.
 const handle=(channel,fn)=>{ipcMain.handle(channel,fn);const m=/^ai-(knowledge|github|diag):([a-z-]+)$/.exec(channel);if(m)ipcMain.handle("ai-settings:"+m[1]+"-"+m[2],fn)};
 handle("ai-documents:list",(_e,id)=>documents.list(id));
 handle("ai-documents:select",(_e,{objectId,kind})=>documents.select(objectId,kind));
 handle("ai-documents:open",(_e,{objectId,id})=>documents.open(objectId,id));
 handle("ai-documents:remove",(_e,{objectId,id})=>documents.remove(objectId,id));
 handle("ai-documents:set-kinds",(_e,{objectId,items})=>documents.setKinds(objectId,items));
 handle("ai-documents:set-work-types",(_e,{objectId,items})=>documents.setWorkTypes(objectId,items));
 handle("ai-documents:set-excluded",(_e,{objectId,id,pages})=>documents.setExcluded(objectId,id,pages));
 handle("ai-documents:sheets",(_e,{objectId,id})=>montage.documentSheets(objectId,id));
 // Снимки узлов с листов чертежей для страницы «Узлы и стыки» (src/ai-node-crops.js, 1.12.140).
 const nodeCrops=require("./ai-node-crops").createNodeCrops({database,renderer:raster,montage,getUserDataPath});
 handle("ai-documents:node-crops",(_e,{objectId})=>nodeCrops.list(objectId));
 // Спецификации металлопроката КМ для страницы «Ведомость металла» 3D (knowledge/specs-km.json — данные чертежей, приходят из
 // закрытого хранилища в userData/knowledge-data; инженер 15.11.2026 «из схемы и рядом из км ведомости», 1.12.166).
 const specsKm=()=>{try{const d=JSON.parse(require("node:fs").readFileSync(require("./ai-knowledge-dirs").file("specs-km.json"),"utf8"));return Array.isArray(d?.records)?d.records:[]}catch{return[]}};
 handle("ai-documents:specs-km",specsKm);
 // Ведомости метизов листов КМД, прочитанные целиком (knowledge/fasteners-kmd.json — данные чертежей, из закрытого хранилища)
 handle("ai-documents:fasteners-kmd",()=>{try{return JSON.parse(require("node:fs").readFileSync(require("./ai-knowledge-dirs").file("fasteners-kmd.json"),"utf8"))}catch{return null}});
 // «Справочник» (инженер 23.12.2026): карточки, таблицы, листы альбомов — src/handbook.js, страница src/handbook-page.js
 const handbook=require("./handbook").createHandbook({getUserDataPath,fetch:netFetch});
 // В объекте — только узлы его чертежей (src/object-nodes.js), каналом справочника: установленный preload его пропускает
 const{createObjectNodes,nodeSource}=require("./object-nodes"),objectNodes=createObjectNodes({source:nodeSource({database,documents,draftIds}),specs:specsKm,scan:(o,d)=>drafts.scan(o,d),busy:()=>Boolean(montage.busy?.()),renderer:raster,getUserDataPath});
 handle("ai-settings:handbook",(_e,{part,...more}={})=>part==="sheet"?handbook.sheet(more):part==="objectNodes"?objectNodes.list(more.objectId):part==="objectMore"?objectNodes.more(more.objectId):part==="objectNode"?objectNodes.picture(more.objectId,more):handbook.data(part||""));
 handle("ai-documents:node-crop",(_e,{objectId,sheet,title})=>nodeCrops.crop(objectId,{sheet,title}));
 handle("ai-documents:purge-info",(_e,{objectId})=>({...documents.purgeInfo(objectId),admin:Boolean(account?.isAdmin?.())||!account?.info?.()?.signedIn}));
 handle("ai-documents:purge-object",(e,{objectId})=>{checkAdmin(e);return documents.purge(objectId)});
 handle("ai-documents:preview",(_e,{objectId,id,page})=>raster.preview(objectId,id,page));
 // «Ведомость метизов» from Excel (src/fasteners-excel.js), through the channels the installed preload passes.
 const fastenersExcel=require("./fasteners-excel"),senderWindow=e=>require("electron").BrowserWindow.fromWebContents(e.sender)||getWindow();
 handle("ai-settings:fasteners-excel",e=>fastenersExcel.select(dialog,senderWindow(e)));
 handle("ai-settings:fasteners-example",e=>fastenersExcel.saveExample(dialog,senderWindow(e)));
 // Ключ шифрования финансов на этом компьютере (src/finance-key.js, 02.12.2026)
 const financeKey=require("./finance-key").createFinanceKey({getUserDataPath,safeStorage});
 // Масштаб окон программы (кнопка «Aa» / Ctrl +/−/0, src/ir-font-scale.js): как масштаб браузера, на все окна.
 handle("ai-settings:ui-zoom",(_e,v)=>{const f=Math.max(.5,Math.min(2,Number(v)||1));for(const w of require("electron").BrowserWindow.getAllWindows())try{if(!w.isDestroyed()&&!w.webContents.isDestroyed())w.webContents.setZoomFactor(f)}catch{}return f});
 handle("ai-settings:finance-key",(_e,m)=>financeKey.call(m||{}));
 // Общие данные компании: налоговый режим и ставки, работники с удостоверениями (src/company-data.js, 02.12.2026)
 const companyData=require("./company-data").createCompanyData({getUserDataPath});
 // Удалённое из работников (работник, удостоверение, вид удостоверения) — в корзину (04.12.2026): старое и новое
 // сравниваются при каждом сохранении из окна; данные с сервера (src/server-sync.js) идут мимо — это не удаление.
 handle("ai-settings:company-data",(_e,m)=>{
  m=m||{};let before=null;
  if(m.op==="set"&&m.key==="workers")try{before=companyData.get("workers")}catch{before=null}
  const r=companyData.call(m);
  if(before)try{const gone=companyData.removedWorkers(before,r?.value);if(gone.length)trash.captureItems(0,"company-workers",gone,{title:"Работники и удостоверения"})}catch(error){console.warn("IR Project: trash workers",error.message)}
  return r});
 // Часть записи, убранная правкой (документ в пункте исполнительной, строка внутри записи): окно отдаёт её в корзину
 // перед сохранением — {objectId, section, recordId, path, value, name} (поле элемента массива — ещё field, matchId). Общий путь для любого нового раздела.
 handle("ai-settings:trash-item",(_e,x={})=>{
  const oid=Number(x.objectId);if(!Number.isSafeInteger(oid)||oid<=0)throw Error("Неверный номер объекта");
  return trash.captureItems(oid,String(x.section||""),[{name:String(x.name||""),restore:{target:"record",record_id:Number(x.recordId),path:String(x.path||""),value:x.value,...(x.field?{field:String(x.field),match_id:String(x.matchId??"")}:{})}}],{title:String(x.title||"")})});
 // «График работ» в Excel без диаграмм (src/schedule-excel.js)
 handle("ai-settings:schedule-excel",(e,m)=>require("./schedule-excel").save(dialog,senderWindow(e),m||{}));
 // «Табель» объекта в Excel (src/timesheet-excel.js)
 handle("ai-settings:timesheet-excel",(e,m)=>require("./timesheet-excel").save(dialog,senderWindow(e),m||{}));
 // The strip under the buttons of the window in the colour of the shade of an open window (src/ir-dialog-guard.js).
 handle("ai-settings:window-overlay",(e,{color,symbolColor,reset}={})=>{
  const w=require("electron").BrowserWindow.fromWebContents(e.sender);if(!w||w.isDestroyed()||typeof w.setTitleBarOverlay!=="function")return false;
  const ok=v=>/^#[0-9a-f]{6}$/i.test(String(v||""));
  try{w.setTitleBarOverlay(reset||!ok(color)?{color:"#f7f7f7",symbolColor:"#1f2937"}:{color,symbolColor:ok(symbolColor)?symbolColor:"#1f2937"});return true}catch{return false}
 });
 // A page of the program in a window of its own (1.12.230, the engineer 20.11.2026: the scheme is built a minute, the
 // program stands meanwhile): a real window with the bridge of its own, not window.open — the window opened from the
 // page shared its process, so a scheme building there stopped the whole program. Here the other windows go on.
 const ownWindows=new Map();
 // The status of an update to every live window, not to the first window only (the engineer 20.11.2026: «Error invoking
 // remote method 'update:check': TypeError: Object has been destroyed» — the program window closed, the window of the
 // scheme open: the updater of main.js sent to the closed one and the check failed). Its listeners are put again here
 // (main.js comes with the installer only), after main.js has set its own.
 // The check and the download of the hot copy of updater.js (1.12.628, the engineer 13.12.2026 «update:check: HTTP 403»):
 // the installed updater asked api.github.com, 60 requests an hour to an internet address without a key; the copy asks
 // the git refs and raw files. main.js calls updates.check()/download() of the installed module at each call — they are
 // put over by those of the copy, its events go to the windows the same way.
 setTimeout(()=>{try{const {app,BrowserWindow}=require("electron"),path=require("path"),fs=require("fs"),upd=require(path.join(app.getAppPath(),"src","updater.js")),ev=upd&&upd.updater;if(!ev||typeof ev.on!=="function")return;
  const evs=[ev];try{const hotFile=path.join(__dirname,"updater.js");if(path.resolve(hotFile)!==path.resolve(app.getAppPath(),"src","updater.js")&&fs.existsSync(hotFile)){const hot=require(hotFile);
   if(typeof hot?.check==="function"&&typeof hot?.download==="function"&&hot.updater&&typeof hot.updater.on==="function"){upd.check=()=>hot.check();upd.download=async()=>{const r=await hot.download();try{upd.cleanupStaleRuntime()}catch{}return r};evs.push(hot.updater)}}}catch(error){console.warn("IR Project: hot updater",error&&error.message)}
  const all=p=>BrowserWindow.getAllWindows().forEach(w=>{try{if(!w.isDestroyed()&&!w.webContents.isDestroyed())w.webContents.send("update:status",p)}catch{}});
  const map={"update-available":i=>({type:"available",...i}),"update-not-available":i=>({type:"current",...i}),"download-progress":p=>({type:"progress",percent:Math.round(p.percent),transferred:p.transferred,total:p.total}),"update-downloaded":i=>({type:"downloaded",version:i.version}),"error":e=>({type:"error",message:e&&e.message})};
  for(const e of evs)for(const n of Object.keys(map)){e.removeAllListeners(n);e.on(n,x=>all(map[n](x||{})))}
 }catch(error){console.warn("IR Project: update status to all windows",error&&error.message)}},0);
 handle("ai-settings:window-open",(e,{route,hidden}={})=>{
  const r=String(route||"");if(r.length>350||!/^\/(?:objects(?:\/object\/\d+(?:\/[a-z0-9_-]+)*)?|workers|handbook)(?:\?[a-z0-9_=&%.+-]{0,200})?$/i.test(r))return false;
  const {BrowserWindow,app}=require("electron"),path=require("path"),fs=require("fs"),dir=app.getAppPath();
  // (one window to a page: asked again — the open one comes forward, not a second scheme built beside it)
  if(hidden!==true)try{prebuild?.seen(r)}catch{}
  // (the scheme being built beforehand out of sight — that window is his, the building goes on: src/scheme-prebuild.js)
  {const pre=hidden!==true&&prebuild?.adopt(r);if(pre){ownWindows.set(r,pre);pre.on("closed",()=>{if(ownWindows.get(r)===pre)ownWindows.delete(r)});return true}}
  const was=ownWindows.get(r);if(was&&!was.isDestroyed()){if(hidden===true)return true;try{if(was.isMinimized())was.restore();was.show();was.focus();was.webContents.executeJavaScript("window.irShowRoute&&window.irShowRoute("+JSON.stringify(r)+")").catch(()=>{})}catch{}return true}
  const icon=path.join(dir,"assets","icon.ico"),id=Date.now().toString(36)+Math.random().toString(36).slice(2,6);
  // hidden (01.12.2026): the scheme window reopened at the start builds in the background and shows when the engineer
  // opens the scheme (asked again — above); closed with the window that opened it, so it never keeps the program alive.
  const w=new BrowserWindow({show:hidden!==true,width:1280,height:820,icon:fs.existsSync(icon)?icon:undefined,autoHideMenuBar:true,titleBarStyle:"hidden",
   titleBarOverlay:{color:"#f7f7f7",symbolColor:"#1f2937",height:38},
   webPreferences:{preload:path.join(dir,"preload.js"),contextIsolation:true,nodeIntegration:false,spellcheck:false,backgroundThrottling:false}});
  try{w.setMenuBarVisibility(false)}catch{}
  w.loadURL("irapp://app/src/tabs-shell.html?detached="+encodeURIComponent(id)+"&own=1#"+r);
  ownWindows.set(r,w);w.on("closed",()=>{if(ownWindows.get(r)===w)ownWindows.delete(r)});
  if(hidden===true){const opener=BrowserWindow.fromWebContents(e.sender);
   if(opener)opener.once("closed",()=>{try{if(!w.isDestroyed()&&!w.isVisible())w.destroy()}catch{}})}
  return true
 });
 // The page of the link with the model built once (the engineer 26.12.2026 «Сразу готовую вывести сможем?»): the page
 // is opened in a window of its own, out of sight, in a session kept in memory only; its 3D builds the model as any
 // viewer would and, in the mode of baking, packs the model it keeps (mcBakeOut in scheme-three-view.js). The scheme
 // window puts it into the page and sends the page again — the link then opens the ready model in seconds.
 let bakeWin=null,bakeState=null;
 // (how far the hidden page has got — the button «🔗 Ссылка» of the scheme shows the per cent, the engineer 26.12.2026
 // «ну так епт сделай чтобы я понимал»: the bar of loading of the page itself, then the packing)
 handle("ai-settings:scheme-bake-status",()=>(bakeWin||bakeWaiting)&&bakeState?bakeState:null);
 // (not at once with the placement of a scheme by the rules — both build the whole scheme and held each other, the
 // engineer 02.01.2027 «вот идет загрузка ссылки и обновление, в итоге висит и то, и это»: the model of the link waits for
 // the end of the placement; a placement that begins takes the model of the link away — the scheme changes after it
 // anyway, and the link is made again from the new one. {later:true} — the window of the scheme tries again later.)
 let bakeTurn=0,bakeWaiting=false,bakeCut=null;
 const cancelBake=()=>{try{if(bakeWin&&!bakeWin.isDestroyed()){bakeCut=bakeWin;bakeWin.destroy()}}catch{}};
 handle("ai-settings:scheme-bake",async(e,{html}={})=>{
  if(typeof html!=="string"||html.length<1000||html.length>150e6)return{error:"Нет страницы схемы"};
  const {BrowserWindow,session}=require("electron");
  try{if(bakeWin&&!bakeWin.isDestroyed())bakeWin.destroy()}catch{}
  const my=++bakeTurn;
  while(rulesOn||handOn){
   if(bakeTurn!==my||e.sender.isDestroyed())return{later:true,error:"Схема расставляется — ссылка после неё"};
   bakeWaiting=true;bakeState={pct:0,text:"Жду конца расстановки схемы"};
   await new Promise(ok=>setTimeout(ok,3000))}
  if(bakeWaiting&&bakeTurn===my){bakeWaiting=false;bakeState=null}
  if(bakeTurn!==my)return{later:true,error:"Ссылка собирается заново"};
  try{prebuild?.hold?.()}catch{}
  const ses=session.fromPartition("ir-bake-"+Date.now().toString(36)),page=html.replace(/<head>/i,"<head><script>window.__irBakeMode=1</script>");
  ses.protocol.handle("https",req=>{let p="";try{p=new URL(req.url).pathname}catch{}
   return p==="/"&&/^https:\/\/ir\.bake\//.test(req.url)?new Response(page,{headers:{"content-type":"text/html; charset=utf-8"}}):new Response("",{status:404})});
  const w=new BrowserWindow({show:false,width:1400,height:900,webPreferences:{session:ses,contextIsolation:true,nodeIntegration:false,spellcheck:false,backgroundThrottling:false},paintWhenInitiallyHidden:true});
  bakeWin=w;bakeState={pct:0,text:"Открываю схему"};
  // (closed with the window that asked: the scheme closed — nobody waits for its model)
  try{const opener=BrowserWindow.fromWebContents(e.sender);if(opener)opener.once("closed",()=>{try{if(!w.isDestroyed())w.destroy()}catch{}})}catch{}
  try{
   await w.loadURL("https://ir.bake/");
   const t0=Date.now();
   while(Date.now()-t0<25*60e3){
    if(w.isDestroyed())return bakeCut===w?{later:true,error:"Схема расставляется — ссылка после неё"}:{error:"Окно сборки модели закрыто"};
    const r=await w.webContents.executeJavaScript("(function(){var b=window.__irBaked;return b?JSON.stringify({k:b.key||'',e:b.error||''}):''})()");
    if(r){const o=JSON.parse(r);if(o.e)return{error:o.e};
     // (made lighter without loss — brotli, the same arrays once, src/scheme-model-pack.js; the engineer 26.12.2026 «все
     // сжать можно без потери качества?»: 12,7 → 5,0 MB on his scheme; failed — the model as the page packed it)
     const gz=await w.webContents.executeJavaScript("window.__irBaked.data");
     // (the picture of the building made with the model — the page shows it at once, before the 3D: the engineer
     // 27.12.2026 «Сделай» on «сразу показывать картинку здания»)
     let poster="",bg="";try{const q=JSON.parse(await w.webContents.executeJavaScript("(function(){var b=window.__irBaked||{};return JSON.stringify({p:b.poster||'',g:b.bg||''})})()"));if(/^data:image\/(webp|jpeg);base64,[A-Za-z0-9+/=]+$/.test(q.p||"")&&q.p.length<3e6)poster=q.p;if(/^#[0-9a-f]{6}$/i.test(q.g||""))bg=q.g}catch{}
     // (the print of the model of the page — the scheme window compares it with its own: one scheme everywhere, the
     // hard rule of the engineer 27.12.2026 «СХЕМА ДОЛЖНА БЫТЬ ОДНА И ТАЖЕ!»)
     let print=null;try{const t=await w.webContents.executeJavaScript("(function(){var b=window.__irBaked||{};return b.print?JSON.stringify(b.print):''})()");if(t&&t.length<20e6){const q=JSON.parse(t);if(q&&typeof q==="object"&&q.per&&typeof q.per==="object")print=q}}catch{}
     // (the page reads the model without the normals three.js gives back itself — "br2": then they are not kept; the
     // engineer 01.01.2027 «А сжать можешь еще?», «Без потери качества и быстроты загрузки»)
     let normals=false;try{normals=await w.webContents.executeJavaScript("(function(){var b=window.__irBaked||{};return Array.isArray(b.encs)&&b.encs.indexOf('br2')>=0})()")===true}catch{}
     try{if(!w.isDestroyed())w.destroy()}catch{}
     bakeState={pct:99,text:"Модель готова, сжимаю её для ссылки"};
     try{const b=await require("./scheme-model-pack").pack(gz,{normals});return{key:o.k,data:b.data,enc:b.enc,gz,poster,bg,print}}catch(err){try{console.warn("scheme-model-pack",err)}catch{}}
     return{key:o.k,data:gz,poster,bg,print}}
    try{const q=await w.webContents.executeJavaScript("(function(){var b=document.getElementById('irLoad'),p=document.getElementById('irLoadPct'),t=document.getElementById('irLoadText');return b?JSON.stringify({h:b.hidden,p:p?p.textContent:'',t:t?t.textContent:''}):''})()");
     if(q&&bakeWin===w){const o=JSON.parse(q),n=parseInt(String(o.p||""),10)||0;bakeState=o.h?{pct:98,text:"Схема построена, упаковываю модель"}:{pct:Math.max(1,Math.min(97,n)),text:String(o.t||"").slice(0,80)}}}catch{}
    await new Promise(ok=>setTimeout(ok,2000))}
   return{error:"Модель не собралась за 25 минут"}
  }catch(error){return{error:String(error?.message||error)}}
  finally{try{if(!w.isDestroyed())w.destroy()}catch{}if(bakeWin===w){bakeWin=null;bakeState=null}try{ses.protocol.unhandle("https")}catch{}try{await ses.clearStorageData()}catch{}}
 });
 // The ready models of the other sets of sections for the link (the engineer 02.01.2027 «Да, сделать» on «Положить в
 // ссылку готовые модели для КМ+КМД, КМ+АР и всех разделов?», «Да, правь сервер»): the page of the link as it went — with
 // its own model — opened out of sight once more; each set of sections switched there as a viewer's click switches it
 // (window.__irBakeSec in scheme-three-view.js), the model built is packed as the model of the page and the whole lot put
 // to the record of the link (report-links.js models) — a click of a section on the link takes it from the server. The
 // same window as the model of the link (bakeWin): a placement by the rules takes it away, a new link closes it.
 handle("ai-settings:scheme-bake-more",async(e,{html,objectId,sets}={})=>{
  if(typeof html!=="string"||html.length<1000||html.length>150e6||html.indexOf('id="ir-model"')<0)return{error:"Нет страницы схемы с готовой моделью"};
  const list=(Array.isArray(sets)?sets:[]).filter(Array.isArray).slice(0,6).map(a=>a.map(String).filter(k=>k==="КМ"||k==="КМД"||k==="АР"));
  if(!list.length)return{n:0};
  if(bakeWin&&!bakeWin.isDestroyed()||bakeWaiting||rulesOn||handOn)return{later:true,error:"Занято — позже"};
  const {BrowserWindow,session}=require("electron"),my=++bakeTurn,sleep=ms=>new Promise(ok=>setTimeout(ok,ms));
  try{prebuild?.hold?.()}catch{}
  const ses=session.fromPartition("ir-bake-"+Date.now().toString(36)),page=html.replace(/<head>/i,"<head><script>window.__irBakeMode=1</script>");
  ses.protocol.handle("https",req=>{let p="";try{p=new URL(req.url).pathname}catch{}
   return p==="/"&&/^https:\/\/ir\.bake\//.test(req.url)?new Response(page,{headers:{"content-type":"text/html; charset=utf-8"}}):new Response("",{status:404})});
  const w=new BrowserWindow({show:false,width:1400,height:900,webPreferences:{session:ses,contextIsolation:true,nodeIntegration:false,spellcheck:false,backgroundThrottling:false},paintWhenInitiallyHidden:true});
  bakeWin=w;bakeState={pct:0,text:"Готовлю модели других разделов для ссылки"};
  try{const opener=BrowserWindow.fromWebContents(e.sender);if(opener)opener.once("closed",()=>{try{if(!w.isDestroyed())w.destroy()}catch{}})}catch{}
  const gone=()=>w.isDestroyed()||bakeTurn!==my;
  const js=t=>w.webContents.executeJavaScript(t);
  const out=[];
  try{
   await w.loadURL("https://ir.bake/");
   // (the page opened — from its own model)
   let t0=Date.now(),open=false;
   while(Date.now()-t0<15*60e3){if(gone())return{later:true,error:"Ссылка собирается заново"};
    const m=await js("(function(){var r=document.querySelector('[data-model]');return r&&typeof window.__irBakeSec==='function'?String(r.getAttribute('data-model')||''):''})()").catch(()=>"");
    if(/^(link|disk|built)/.test(m)){open=true;break}await sleep(2000)}
   if(!open)return{error:"Страница ссылки не открылась за 15 минут"};
   for(let i=0;i<list.length;i++){
    const name=["КМ","КМД","АР"].filter(k=>!list[i].includes(k)).join("+")||"без разделов";
    let r="busy";t0=Date.now();
    while(r==="busy"&&Date.now()-t0<10*60e3){if(gone())return{later:true,error:"Ссылка собирается заново"};r=await js("window.__irBakeSec("+JSON.stringify(list[i])+")").catch(()=>"gone");if(r==="busy")await sleep(2000)}
    if(r!=="built")continue;
    t0=Date.now();let got=null;
    while(Date.now()-t0<25*60e3){if(gone())return{later:true,error:"Ссылка собирается заново"};
     const q=await js("(function(){var b=window.__irBaked;if(b)return JSON.stringify({k:b.key||'',f:b.file||'',e:b.error||'',n:Array.isArray(b.encs)&&b.encs.indexOf('br2')>=0});var p=document.getElementById('irLoadPct');return 'p'+(p?p.textContent:'')})()").catch(()=>"");
     if(q&&q[0]==="{"){got=JSON.parse(q);break}
     const n=parseInt(String(q).slice(1),10)||0;if(bakeWin===w)bakeState={pct:Math.round((i+Math.min(97,n)/100)/list.length*95),text:"Готовлю модель «"+name+"» для ссылки"};
     await sleep(2000)}
    if(!got||got.e||!got.k||!/^m[a-z0-9]{6,30}$/.test(got.f))continue;
    const gz=await js("window.__irBaked.data");
    try{const b=await require("./scheme-model-pack").pack(gz,{normals:got.n===true});
     out.push({file:got.f,key:got.k,name,buffer:Buffer.concat([Buffer.from(b.enc+"\n"),Buffer.from(String(b.data),"base64")])})}catch(err){try{console.warn("scheme-bake-more",err)}catch{}}
   }
  }catch(error){return{error:String(error?.message||error)}}
  finally{try{if(!w.isDestroyed())w.destroy()}catch{}if(bakeWin===w){bakeWin=null;bakeState=null}try{ses.protocol.unhandle("https")}catch{}try{await ses.clearStorageData()}catch{}}
  if(!out.length)return{n:0};
  try{const r=await reportLinks.models({objectId,kind:"scheme",models:out});return{n:out.length,names:out.map(x=>x.name),size:out.reduce((a,x)=>a+x.buffer.length,0),kept:r?.kept||0}}
  catch(error){return{error:String(error?.message||error)}}
 });
 // The data of the page of the link lighter (src/scheme-model-pack.js lightPack): the views of nodes from the server when
 // opened, the rest by brotli; an error — the page goes as it was.
 handle("ai-settings:scheme-pack-light",async(_e,{packed,keepCrops}={})=>{
  if(typeof packed!=="string"||packed.length<100||packed.length>150e6)return{error:"Нет данных схемы"};
  try{return await require("./scheme-model-pack").lightPack(packed,{keepCrops:keepCrops===true})}catch(error){return{error:String(error?.message||error)}}
 });
 // Text of the clipboard from the main process: in the tab frames Chromium's own paste (Ctrl+V, navigator.clipboard)
 // can give nothing on Windows (the engineer 28.11.2026 «копированное вставлять нельзя»), Electron's clipboard always reads.
 handle("ai-settings:clipboard-read",()=>{try{return String(require("electron").clipboard.readText()||"")}catch{return""}});
// Writing the clipboard from the main process (letters editor: copied table cells — text by tabs and the table as HTML).
handle("ai-settings:clipboard-write",(_e,p)=>{try{const t=String(p&&p.text||""),h=p&&p.html?String(p.html):"";require("electron").clipboard.write(h?{text:t,html:h}:{text:t});return true}catch{return false}});
 // сколько секунд за компьютером не трогали мышь и клавиатуру — ссылка на отчёт по объекту обновляется сама, когда он свободен
 // (src/report-autolink.js, инженер 20.12.2026)
 handle("ai-settings:system-idle",()=>{try{return require("electron").powerMonitor.getSystemIdleTime()}catch(_e){return 0}});
 // (an analysis or a run of Claude going on: the restart for an update cuts it — the shell asks first)
 handle("ai-settings:working",()=>montage.busyWith?.()||"");
 handle("ai-settings:refocus",(e,{force}={})=>refocus(require("electron").BrowserWindow.fromWebContents(e.sender),e.sender,force===true));
 handle("ai-engine:status",()=>engine.status());
 handle("ai-engine:start",()=>engine.start());
 handle("ai-settings:info",()=>engine.settings());
 // Changing the key or the model needs a confirmed admin session (checked in main.js).
 handle("ai-settings:set-key",(e,{key,model}={})=>{checkAdmin(e);return engine.setKey(key,model)});
 handle("ai-settings:set-model",(e,model)=>{checkAdmin(e);return engine.setModel(model)});
 handle("ai-settings:clear-key",e=>{checkAdmin(e);return engine.clearKey()});
 handle("ai-settings:set-provider",(e,provider)=>{checkAdmin(e);return engine.setProvider(provider)});
 handle("ai-settings:test",()=>engine.start());
 handle("ai-montage:latest",(_e,objectId)=>montage.latest(objectId));
 // New rules of recognition from the pack (src/ai-scheme-pack.js RULES): their modules dropped from the cache of require
 // and the montage made again on the same object (the handlers keep calling montage.*), then every object that has a
 // placement placed by them — one by one, a pause between, not while an analysis runs (then again in a minute).
 const reloadMontage=()=>{
  const R=require("./ai-scheme-pack").RULES||[];
  for(const rel of R){try{delete require.cache[require.resolve("./"+require("node:path").posix.basename(rel,".js"))]}catch(_e){}}
  Object.assign(montage,require("./ai-montage").createMontage(montageArgs))
 };
 // (the placement holds the main process — every window of the program waits on it: it runs when nobody has touched the
 // computer for 2 minutes, one analysis at a time, the engineer 08.12.2026 «когда схема приходит все зависает»)
 const wait=ms=>new Promise(r=>setTimeout(r,ms));
 const idleNow=()=>{try{return require("electron").powerMonitor.getSystemIdleTime()>=120}catch(_e){return true}};
 const whenIdle=async()=>{await wait(1500);while(!idleNow())await wait(30e3)};
 let rulesOn=null,handOn=null;
 // The placement in a thread of its own (src/ai-place-worker.js): in the main process it held every window — on the
 // engineer's base 09.12.2026 72 s, then 11 s, «если свернуть окно все время расстановки, то все, программа не отвечает».
 // One at a time; a thread that cannot start — the placement here, as before.
 let placeChain=Promise.resolve();
 const placeHere=(objectId,draftId,heights)=>montage.place(objectId,draftId,heights);
 const placeThread=(objectId,draftId,heights)=>new Promise((resolve,reject)=>{
  let w=null,ready=false,done=false;
  const here=()=>{if(done)return;done=true;try{w?.terminate()}catch(_e){}try{resolve(placeHere(objectId,draftId,heights))}catch(e){reject(e)}};
  try{w=new (require("node:worker_threads").Worker)(require("node:path").join(__dirname,"ai-place-worker.js"),{workerData:{userData:getUserDataPath(),dataDir,version:appVersion(),rules:schemePack?.rulesInfo?.()||null}})}
  catch(error){console.warn("IR Project: placement thread",error?.message);return here()}
  w.on("message",m=>{
   if(m?.progress){try{montageArgs.onProgress(m.progress)}catch(_e){}return}
   if(m?.failed){console.warn("IR Project: placement thread",m.failed);return here()}
   if(m?.ready){ready=true;w.postMessage({objectId,draftId,heights});return}
   if(m?.done){done=true;try{w.terminate()}catch(_e){}m.ok?resolve(m.result):reject(Error(m.error||"Расстановка не удалась"))}});
  w.on("error",error=>{console.warn("IR Project: placement thread",error?.message);if(!ready)return here();if(!done){done=true;reject(error)}});
  w.on("exit",()=>{if(!ready)return here();if(!done){done=true;reject(Error("Расстановка прервалась — повторите"))}});
 });
 const placeOff=(objectId,draftId,heights)=>{const run=placeChain.then(()=>placeThread(objectId,draftId,heights));placeChain=run.catch(()=>{});return run};
 const replaceOff=async(objectId,{between=null}={})=>{
  const ids=montage.placedDrafts(objectId),out={object:objectId,drafts:ids.length,created:0,updated:0,errors:[]};
  for(const [i,id] of ids.entries()){
   if(i&&between)await between();
   if(montage.busy?.()){out.errors.push("У объекта начался анализ — остальное позже");break}
   try{const v=await placeOff(objectId,id),p=v?.placed||{};out.created+=Number(p.created)||0;out.updated+=Number(p.updated)||0}
   catch(error){out.errors.push(String(error?.message||error).slice(0,300))}
  }
  return out
 };
 const placeByRules=async(rules,note)=>{
  if(montage.busy?.())return new Promise(r=>setTimeout(r,60e3)).then(()=>placeByRules(rules,note));
  await whenIdle();if(montage.busy?.())return placeByRules(rules,note);
  reloadMontage();
  let all=true;
  for(const o of database.listObjects()){
   let ids=[];try{ids=montage.placedDrafts(o.id)}catch(_e){}
   if(!ids.length)continue;
   if(montage.schemeLocked?.(o.id)){note(o.id,{skipped:"схема запрещена к редактированию"});continue}
   if(montage.busy?.()){all=false;continue}
   await whenIdle();
   // (placed already by the engineer's «Расставить сейчас» with these rules)
   while(handOn)await wait(5e3);
   if(schemePack?.placedFor?.(o.id))continue;
   rulesOn=o.id;cancelBake();try{prebuild?.hold?.()}catch{}
   try{const r=await replaceOff(o.id,{between:whenIdle});note(o.id,{drafts:r.drafts,created:r.created,updated:r.updated,errors:r.errors})}
   catch(error){note(o.id,{errors:[String(error?.message||error).slice(0,300)]});all=false}
   finally{rulesOn=null}
   for(const w of require("electron").BrowserWindow.getAllWindows())try{if(!w.isDestroyed())w.webContents.send("ai-montage:progress",{objectId:o.id,step:"rules",state:"placed",version:rules.version})}catch{}
  }
  return all
 };
 schemePack=require("./ai-scheme-pack").createSchemePack({getUserDataPath,appVersion,montage,dataDir,onRules:placeByRules,
  readBranch:(paths,commit)=>github.readBranch(paths,commit),pull:()=>github.hasToken()?github.pullData({dir:dataDir}):null});
 const packCheck=()=>github.hasToken()?schemePack.check().catch(error=>console.warn("IR Project: pack of schemes",error.message)):null;
 setTimeout(packCheck,25e3).unref?.();setTimeout(()=>{try{schemePack.rulesNow()}catch(_e){}},45e3).unref?.();setInterval(packCheck,900e3).unref?.();
 // The scheme built beforehand (src/scheme-prebuild.js; the engineer 01.01.2027 «Еще как можем ускорить? Без потери
 // качества»): after a new pack, rules placed again or a new version, the scheme of the objects opened last is built out
 // of sight while the computer is left alone, and kept on the disk — the engineer opens it in seconds, not 2–3 minutes.
 prebuild=require("./scheme-prebuild").createPrebuild({getUserDataPath,electron:require("electron"),
  token:()=>{let p={};try{p=JSON.parse(require("node:fs").readFileSync(require("node:path").join(getUserDataPath(),"ai-scheme-pack.json"),"utf8"))||{}}catch{}
   if(p.rules?.version&&p.rulesDone!==p.rules.version)return"";
   return[hotVersion(),appVersion(),p.version||0,p.appliedAt||"",p.rulesDone||"",p.dataAt||""].join("|")},
  ready:()=>idleNow()&&!montage.busy?.()&&!rulesOn&&!handOn&&!bakeWin&&!bakeWaiting,
  isOpen:r=>{const w=ownWindows.get(r);return Boolean(w&&!w.isDestroyed())},
  exists:r=>{const id=Number((String(r).match(/object\/(\d+)/)||[])[1]);try{return database.listObjects().some(o=>Number(o.id)===id)}catch{return true}},
  url:r=>"irapp://app/src/tabs-shell.html?detached=prebuild#"+r,
  windowOptions:()=>{const {app}=require("electron"),path=require("node:path"),fs=require("node:fs"),dir=app.getAppPath(),icon=path.join(dir,"assets","icon.ico");
   return{show:false,width:1280,height:820,icon:fs.existsSync(icon)?icon:undefined,autoHideMenuBar:true,titleBarStyle:"hidden",titleBarOverlay:{color:"#f7f7f7",symbolColor:"#1f2937",height:38},paintWhenInitiallyHidden:true,
    webPreferences:{preload:path.join(dir,"preload.js"),contextIsolation:true,nodeIntegration:false,spellcheck:false,backgroundThrottling:false}}},
  log:(...a)=>console.log("IR Project:",...a)});
 setTimeout(()=>{prebuild.tick();setInterval(()=>prebuild.tick(),60e3).unref?.()},180e3).unref?.();
 handle("ai-montage:scheme-pack",async(_e,{objectId,action}={})=>{
  if(action==="apply")return schemePack.apply(objectId);
  // («Расставить сейчас»: the object placed by the new rules at once, without waiting for the computer to be idle — the
  // engineer 08.12.2026 «я сам тоже хочу обновлять схему когда есть обновления»)
  if(action==="place-now"){
   const r=schemePack.rulesInfo?.();if(!r)return{...schemePack.status(objectId),note:"новых правил нет"};
   if(schemePack.placedFor?.(objectId))return schemePack.status(objectId);
   if(montage.busy?.())throw Error("Идёт анализ чертежей — расставить можно после него");
   if(String(rulesOn)===String(objectId)||handOn)throw Error("Схема уже расставляется по новым правилам — подождите");
   if(montage.schemeLocked?.(objectId))throw Error("Схема запрещена к редактированию");
   let ids=[];try{ids=montage.placedDrafts(objectId)}catch(_e){}
   if(!ids.length)return{...schemePack.status(objectId),note:"у объекта нет расстановки по чертежам"};
   if(!rulesOn)reloadMontage();
   handOn=objectId;cancelBake();try{prebuild?.hold?.()}catch{}let res;try{res=await replaceOff(objectId,{})}finally{handOn=null}
   schemePack.notePlaced(objectId,{drafts:res.drafts,created:res.created,updated:res.updated,errors:res.errors});
   return{...schemePack.status(objectId),placedNow:{created:res.created||0,updated:res.updated||0,errors:res.errors||[]}}}
  // («check-now» — the button «Обновить схему» of the window: at once, not once in 2 minutes)
  if(action==="check"||action==="check-now"){if(!github.hasToken())return{...schemePack.status(objectId),note:"нет ключа GitHub — пакет схем не проверяется"};
   try{await schemePack.check({force:action==="check-now"})}catch(_e2){}}
  return schemePack.status(objectId)
 });
 handle("ai-montage:analyze",(_e,{objectId,documentIds,resume})=>montage.analyze(objectId,documentIds,{resume:resume===true}));
 // The engineer's «Стоп» of a running analysis or Claude run: pause, resume, stop, status.
 handle("ai-montage:control",(_e,{objectId,action}={})=>montage.control(objectId,String(action||"status")));
 handle("ai-montage:pending",(_e,{objectId,draftId})=>montage.pending(objectId,draftId));
 handle("ai-montage:process",async(_e,{objectId,draftId,restart,comment,redo,finish})=>{const r=await montage.process(objectId,draftId,{restart:restart===true,finish:finish===true,comment:typeof comment==="string"?comment:undefined,redo:Array.isArray(redo)?redo.slice(0,2000).map(Number).filter(Number.isFinite):undefined});github.schedule("ответ Claude");return r});
 handle("ai-montage:skip-ai",(_e,{objectId,draftId})=>montage.skipAI(objectId,draftId));
 handle("ai-montage:preview",(_e,{objectId,draftId,heights})=>montage.preview(objectId,draftId,heights));
 handle("ai-montage:place",(_e,{objectId,draftId,heights})=>placeOff(objectId,draftId,heights));
 // Вырез листа у замечания окна «Итог расстановки» (инженер 04.12.2026, вариант «Вкладки»: «прям скриншоты (фото)
 // показывай где и что не так … указывай прям лист какой»): строка марки в «Требуется изготовить» с запасом вокруг и весь
 // лист мелко, место обводит окно (ring — доля выреза). Листы рисуются по одному, ответы помнятся до закрытия программы.
 const sheetCrops=new Map();let cropChain=Promise.resolve();
 handle("ai-montage:sheet-comments",(_e,{objectId}={})=>montage.sheetComments(objectId));
 handle("ai-montage:sheet-comment-save",(_e,v={})=>montage.sheetCommentSave(v.objectId,v));
 handle("ai-montage:sheet-crop",(_e,{objectId,documentId,page,at,w,h,whole})=>{
  const key=[objectId,documentId,page,whole?"w":JSON.stringify(at)].join("|");if(sheetCrops.has(key))return sheetCrops.get(key);
  const W=Number(w)||0,H=Number(h)||0,box=at&&W&&H?at:null;
  const reg=whole||!box?null:(()=>{const mx=Math.max(160,(box.x1-box.x0)*0.6),my=Math.max(110,(box.y1-box.y0)*5);
   const x0=Math.max(0,box.x0-mx),y0=Math.max(0,box.y0-my),x1=Math.min(W,box.x1+mx),y1=Math.min(H,box.y1+my);return{x0,y0,x1,y1}})();
  const job=async()=>{for(let i=0;;i++){try{
   const r=await raster.regionPreview(objectId,documentId,page,reg?{x:reg.x0/W,y:reg.y0/H,width:(reg.x1-reg.x0)/W,height:(reg.y1-reg.y0)/H}:{x:0,y:0,width:1,height:1});
   const f=reg||{x0:0,y0:0,x1:W,y1:H},cw=f.x1-f.x0,ch=f.y1-f.y0;
   return{dataUrl:r.dataUrl,ring:box&&cw&&ch?{left:(box.x0-f.x0)/cw,top:(box.y0-f.y0)/ch,width:(box.x1-box.x0)/cw,height:(box.y1-box.y0)/ch}:null}
  }catch(e){if(i<20&&/уже обрабатывается/u.test(String(e.message||"")))await new Promise(r=>setTimeout(r,800));else throw e}}};
  const p=cropChain.then(job,job);cropChain=p.catch(()=>{});sheetCrops.set(key,p);p.catch(()=>sheetCrops.delete(key));return p
 });
 handle("ai-montage:undo",(_e,{objectId,draftId})=>montage.undo(objectId,draftId));
 handle("ai-montage:clear-scheme",(_e,{objectId,grid,missing,ids,preliminary}={})=>montage.clearScheme(objectId,{grid:grid===true,missing:missing===true,preliminary:preliminary===true,ids:Array.isArray(ids)?ids.slice(0,5000).map(String):null}));
 handle("ai-montage:restore-scheme",(_e,{objectId}={})=>montage.restoreScheme(objectId));
 // Every edit and placement on the montage scheme comes here by itself (auto) or with a comment: a kind the engineer gave
// a mark of a set becomes the rule of that set at once (the next analysis gives the mark that kind) and goes to GitHub.
handle("ai-montage:journal-add",(_e,{objectId,elementId,comment,objectName,action,auto,grid}={})=>{
 const r=training.journalAdd(objectId,{elementId,comment,objectName,action,auto:auto===true,grid});
 if(r.entry?.rule){try{knowledge.setType(r.entry.rule);github.schedule("вид элемента по правке инженера")}catch(e){r.ruleError=String(e.message||e)}}
 return r});
 handle("ai-montage:removed-trims",(_e,{objectId}={})=>({list:training.removedTrims(objectId)}));
 handle("ai-montage:journal-list",(_e,{objectId,limit}={})=>({...training.journalList({objectId,limit}),github:github.info()}));
 handle("ai-montage:journal-send",()=>github.push({reason:"журнал, вручную"}));
 handle("ai-montage:training",(_e,{objectId}={})=>{const r=training.status(objectId);return{...r,base:base.stats?base.stats():null}});
 handle("ai-montage:confirm-scheme",(_e,{objectId,note}={})=>{const r=training.confirmScheme(objectId,{note});github.schedule("схема проверена инженером");return r});
 handle("ai-montage:scheme-snapshot",(_e,{objectId}={})=>montage.schemeSnapshot(objectId));
 handle("ai-montage:element-card",(_e,{objectId,key,mark,volume,file,sheet,pos,ft,kind}={})=>montage.elementCard(objectId,{key,mark,volume,file,sheet,pos,ft,kind}));
 // What the program learned from the engineer: structure types of marks, notes (src/ai-knowledge.js).
 handle("ai-knowledge:list",()=>knowledge.list());
 handle("ai-knowledge:types",()=>{knowledge.list();const ST=require("./ai-structure-types");return ST.TYPES.map(t=>({key:t.key,name:t.name,group:t.group,groupName:ST.group(t.group).label,user:Boolean(t.user)}))});
 handle("ai-knowledge:groups",()=>require("./ai-structure-types").GROUPS.map(g=>({key:g.key,label:g.label})));
 handle("ai-knowledge:set-type",(_e,rule={})=>{const r=knowledge.setType(rule);github.schedule("обучение инженера");return r});
 handle("ai-knowledge:add-note",(_e,{text}={})=>{const r=knowledge.addNote(text);github.schedule("заметка инженера");return r});
 handle("ai-knowledge:remove",(_e,{id}={})=>{const r=knowledge.remove(id);github.schedule("обучение инженера");return r});
 handle("ai-knowledge:add-type",(_e,type={})=>{const r=knowledge.addType(type);github.schedule("новый вид конструкции");return r});
 handle("ai-diag:info",()=>({version:hotVersion(),startedAt,file:__filename}));
 // A note of the program for finding a fault without asking the engineer (02.01.2027 «как это все задолбало»): written to
 // <userData>/diag/<name>, read on his computer — the scheme of the window differing from the link (scheme-page.js diffNote).
 handle("ai-diag:write",(_e,{name,text}={})=>{const n=String(name||"");if(!/^[a-z0-9-]{1,60}\.json$/.test(n)||typeof text!=="string"||text.length>30e6)return false;
  try{const fs=require("node:fs"),path=require("node:path"),dir=path.join(getUserDataPath(),"diag");fs.mkdirSync(dir,{recursive:true});fs.writeFileSync(path.join(dir,n),text);return true}catch{return false}});
 handle("ai-github:info",()=>github.info());
 handle("ai-github:set",(e,v={})=>{if(v.token!==undefined||v.repo!==undefined||v.branch!==undefined||v.auto!==undefined)checkAdmin(e);return github.set(v)});
 handle("ai-github:clear-token",e=>{checkAdmin(e);return github.clearToken()});
 handle("ai-github:test",()=>github.test());
 handle("ai-github:push",()=>github.push({reason:"вручную"}));
 // The engineer's chat with Claude: a screenshot of the window first (the panel hidden), then the message with it.
 chat=require("./ai-chat").createChat({getUserDataPath,safeStorage,fetch:netFetch,version:hotVersion,github,admin:relay.chat});
 setTimeout(()=>{relay.tick();setInterval(()=>relay.tick(),30e3).unref?.()},20e3).unref?.();
 handle("ai-montage:chat-list",()=>chat.list());
 // The window gives the place of the montage scheme (CSS pixels): only it is taken; without it — the whole window.
 handle("ai-montage:chat-shot-take",async(e,{rect}={})=>{
  const z=Number(e.sender.getZoomFactor?.())||1,n=v=>Math.round(Number(v)*z),box=rect&&n(rect.width)>=100&&n(rect.height)>=100?{x:Math.max(0,n(rect.x)),y:Math.max(0,n(rect.y)),width:n(rect.width),height:n(rect.height)}:null;
  const img=await(box?e.sender.capturePage(box):e.sender.capturePage()),size=img.getSize(),k=Math.min(1,1600/Math.max(1,size.width));
  return{shotId:chat.keepShot((k<1?img.resize({width:Math.round(size.width*k),quality:"good"}):img).toJPEG(72))}
 });
 handle("ai-montage:chat-shot",(_e,{id}={})=>chat.shot(String(id||"")));
 // A photo the engineer adds from the computer (the panel makes it JPEG): kept like the screenshot.
 handle("ai-montage:chat-photo",(_e,{data}={})=>{
  if(!(data instanceof Uint8Array)||!data.length||data.length>12e6)throw new Error("Фото не прочитано или больше 12 МБ");
  const img=require("electron").nativeImage.createFromBuffer(Buffer.from(data.buffer,data.byteOffset,data.byteLength));
  if(img.isEmpty())throw new Error("Это не изображение");
  const w=img.getSize().width;
  return{photoId:chat.keepShot((w>2000?img.resize({width:2000,quality:"good"}):img).toJPEG(82))}
 });
 // When Claude answers, the panel asks once for a notification of Windows: a click brings the window and opens the chat.
 const notices=new Set();
 handle("ai-montage:chat-notify",(e,{title,body,route}={})=>{
  const {Notification,BrowserWindow,app}=require("electron");
  if(!Notification.isSupported())return false;
  // The id of the installed program (electron-builder appId): without it Windows does not show the notification.
  if(process.platform==="win32")try{app.setAppUserModelId("com.irproject.app")}catch(_e){}
  const win=BrowserWindow.fromWebContents(e.sender),n=new Notification({title:String(title||"IR Project").slice(0,120),body:String(body||"").slice(0,300)});
  notices.add(n);const done=()=>notices.delete(n);
  n.on("click",()=>{done();if(!win||win.isDestroyed())return;if(win.isMinimized())win.restore();refocus(win,null,true);win.webContents.send("ai-montage:chat-open",{route:String(route||"")})});
  n.on("close",done);n.show();return true
 });
 handle("ai-montage:chat-send",(_e,v={})=>chat.send(v));
 handle("ai-montage:chat-retry",(_e,v={})=>chat.retry(v));
 // the administrator: the engineers' messages come with the chat (tab «Инженеры»)
 const withInbox=async v=>{try{const i=await relay.inbox({maxAge:8e3});return i?{...v,inbox:i}:v}catch(e){return{...v,inbox:{items:[],unread:0,error:String(e.message||e),jobs:relay.jobsInfo()}}}};
 handle("ai-montage:chat-sync",async()=>withInbox(await chat.sync()));
 handle("ai-montage:chat-inbox-seen",()=>relay.inboxSeen());
 handle("ai-montage:chat-inbox-image",(_e,v={})=>relay.image(v));
 handle("ai-montage:chat-inbox-answer",(_e,v={})=>relay.answer(v));
 handle("ai-montage:chat-inbox-forward",async(_e,v={})=>{const r=await relay.forward(v);return withInbox(r.chat||chat.list())});
 handle("ai-montage:chat-jobs",(_e,v={})=>v.on===undefined?relay.jobsInfo():relay.setJobs(v));
 handle("ai-montage:chat-seen",()=>chat.markSeen());
 handle("ai-montage:chat-link",(_e,v={})=>chat.setLink(v));
 handle("ai-montage:chat-unlink",()=>chat.clearLink());
 handle("ai-montage:chat-journal",()=>chat.journal());
 // The page of the task on claude.ai, where its key is made: only that site opens from the chat.
 handle("ai-montage:chat-open",(_e,{url}={})=>{const u=String(url||chat.link().page);if(!/^https:\/\/claude\.ai\//.test(u))throw Error("Открывается только claude.ai");return shell.openExternal(u)});
 // Исполнительная документация: documents of quality of the object and the export to Word / PDF.
 const execDocs=require("./executive-docs-ipc").createExecutiveDocs({getUserDataPath,dialog,shell,getWindow});
 handle("ai-documents:exec-cert-add",(_e,v={})=>execDocs.add(v));
 handle("ai-documents:exec-cert-open",(_e,v={})=>execDocs.open(v));
 // файл документа исполнительной стирается через 7 дней (корзина), а не сразу: восстановленный пункт будет с файлом
 handle("ai-documents:exec-cert-remove",(_e,v={})=>{try{if(trash.deferFile(v.path))return true}catch(_e2){}return execDocs.remove(v)});
 handle("ai-documents:exec-export",(_e,v={})=>execDocs.exportDocs(v));
 handle("ai-documents:exec-export-many",(_e,v={})=>execDocs.exportMany(v));
 handle("ai-documents:exec-export-secure",(_e,v={})=>execDocs.exportSecure(v));
 // Фото и баннер объекта: окно подгонки кадра (src/object-image-crop.js, src/object-media-ui.js).
 const objectImages=require("./object-image-crop").create({getUserDataPath,nativeImage:require("electron").nativeImage});
 handle("ai-settings:image-pick",e=>objectImages.pick(dialog,require("electron").BrowserWindow.fromWebContents(e.sender)||getWindow()));
 handle("ai-settings:image-open",(_e,{file}={})=>objectImages.preview(String(file||"")));
 handle("ai-settings:image-crop",(_e,v={})=>objectImages.crop(v));
 handle("ai-settings:image-forget",(_e,{file}={})=>objectImages.remove(String(file||"")));
 // Фото объекта, загруженные отдельно от отчётов: выбор сразу нескольких файлов и запись (src/object-photos-store.js).
 const objectPhotos=require("./object-photos-store").createObjectPhotos({getUserDataPath});
 handle("ai-settings:photos-pick",e=>objectPhotos.pick(dialog,require("electron").BrowserWindow.fromWebContents(e.sender)||getWindow()));
 handle("ai-settings:photos-save",(_e,v={})=>objectPhotos.save(v||{}));
 // Исходящие письма: вход в почту (Настройки → «Почта», src/mail-smtp.js), выгрузка письма в Word / PDF и отправка.
 // Каналы ai-settings:mail-* и ai-documents:letter-* — их пропускает установленный preload.
 const mail=require("./mail-smtp").createMail({getUserDataPath,safeStorage});
 const letterFile=async({format,html,docx}={})=>format==="pdf"?await execDocs.pdfOf(String(html||"")):Buffer.from(docx||[]);
 // Вход на сервер компании и панель администратора (src/server-account.js, src/server-account-page.js): почта — логин,
 // доступ к объектам и разделам задаёт администратор, приглашение уходит письмом этой же почтой.
 // WhatsApp с номером и текстом: приложение, если оно есть на компьютере (зарегистрирован whatsapp://), иначе WhatsApp Web
// в браузере — без окна Windows «Получите приложение…» (инженер 03.12.2026, у него WhatsApp Web). Письма и пароль входа.
async function openWhatsApp(phone,text){
 let ph=String(phone||"").replace(/\D/g,"");if(/^8\d{10}$/.test(ph))ph="7"+ph.slice(1);
 const q=(ph?"phone="+ph+"&":"")+(text?"text="+encodeURIComponent(String(text)):"");let app_=false;
 try{app_=!!require("electron").app.getApplicationNameForProtocol("whatsapp://")}catch{}
 if(app_)try{await shell.openExternal(ph||text?"whatsapp://send?"+q:"whatsapp://")}catch{app_=false}
 if(!app_)await shell.openExternal(ph||text?"https://web.whatsapp.com/send?"+q:"https://web.whatsapp.com/")
 return app_
}
account=require("./server-account").createServerAccount({getUserDataPath,safeStorage,fetch:netFetch,mail,objects:()=>database.listObjects(),appVersion,whatsapp:openWhatsApp});
 const accountCall=(name,fn)=>handle("ai-settings:server-"+name,(_e,v={})=>fn(v||{}));
 accountCall("info",()=>account.info());accountCall("login",v=>account.login(v));accountCall("refresh",()=>account.refresh());
 accountCall("logout",()=>account.logout());accountCall("password",v=>account.changePassword(v));accountCall("name",v=>account.setName(v));
 accountCall("people",()=>account.people());accountCall("invite",v=>account.invite(v));accountCall("update",v=>account.update(v));
 accountCall("reset",v=>account.resetPassword(v));accountCall("letter-get",()=>account.letterTemplate());accountCall("letter-set",v=>account.setLetterTemplate(v));accountCall("letter-preview",v=>account.previewLetter(v));accountCall("letter-test",v=>account.testLetter(v));accountCall("remove",v=>account.remove(v));accountCall("roles-get",()=>account.rolesGet());accountCall("roles-set",v=>account.rolesSet(v));accountCall("notify-get",()=>account.notifyGet());accountCall("notify-set",v=>account.notifySet(v));accountCall("notify-test",v=>account.notifyTest(v));accountCall("mchat-get",()=>account.mchatGet());accountCall("mchat-set",v=>account.mchatSet(v));
 accountCall("objects",()=>database.listObjects().map(o=>({id:o.id,name:o.name,status:o.status})));
accountCall("share-get",()=>github.shareInfo());accountCall("share-set",({on}={})=>github.setShare(on));
accountCall("share-send",()=>github.push({reason:"вручную"}).then(()=>github.shareInfo()));
// Объекты на сайте a-ts.kz (просьба инженера 10.11.2026): администратор выбирает объекты, сайт считает итоги сам (src/site-objects.js).
const siteObjects=require("./site-objects").createSiteObjects({account,getUserDataPath,nativeImage:require("electron").nativeImage,pdfOf:html=>execDocs.pdfOf(html)});
accountCall("site-objects",()=>siteObjects.info());accountCall("site-publish",v=>siteObjects.publish(v));accountCall("site-status",()=>siteObjects.status());accountCall("site-remove",v=>siteObjects.remove(v));
// Отчёт по объекту ссылкой (src/report-links.js): тот же HTML-отчёт — на сервер, ссылка https://a-ts.kz/r/…
const reportLinks=require("./report-links").createReportLinks({account:()=>account});
// QR-подпись исходящих писем (src/letter-checks.js): письмо — в реестр сервера, QR ведёт на страницу проверки r.a-ts.kz/p/…
const letterChecks=require("./letter-checks").createLetterChecks({account:()=>account});
accountCall("letter-sign",v=>letterChecks.sign(v));
accountCall("report-link",v=>reportLinks.info(v));accountCall("report-share",v=>reportLinks.share(v));accountCall("report-unshare",v=>reportLinks.remove(v));
accountCall("open-link",({url}={})=>{const u=String(url||"");if(!/^https?:\/\/[a-z0-9.:-]+\/(r\/[A-Za-z0-9_-]{32}|[a-z0-9-]{1,48}\/(scheme|report)-[a-z0-9]{10})\/?$/.test(u))throw Error("Это не ссылка на отчёт");return shell.openExternal(u)});
accountCall("ping",async()=>{const t=Date.now();await account.api("/api/health",{auth:false});return{ok:true,ms:Date.now()-t}});
accountCall("open-site",({path}={})=>{const p=path==="/_/"?"/_/":"/";return shell.openExternal("https://a-ts.kz"+p)});
 // Общий чат компании (src/server-team-chat.js, просьба инженера 12.11.2026): всем или одному сотруднику, 3 месяца.
 const teamChat=require("./server-team-chat").createTeamChat({account:()=>account,getUserDataPath});
 accountCall("chat-unread",v=>teamChat.unread(v));accountCall("chat-view",v=>teamChat.view(v));accountCall("chat-seen",v=>teamChat.seen(v));
 accountCall("chat-send",v=>teamChat.send(v));accountCall("chat-remove",v=>teamChat.remove(v));
 accountCall("chat-file",async v=>{const b=await teamChat.fileData(v);return new Uint8Array(b.buffer,b.byteOffset,b.byteLength)});
 accountCall("chat-save",async({id,name}={})=>{
  const b=await teamChat.fileData({id,name}),r=await dialog.showSaveDialog(getWindow(),{defaultPath:teamChat.plain(name)});
  if(r.canceled||!r.filePath)return{saved:false};require("node:fs").writeFileSync(r.filePath,b);return{saved:true,path:r.filePath}});
 accountCall("chat-open-file",async({id,name}={})=>{
  const fs=require("node:fs"),p=require("node:path"),dir=p.join(require("node:os").tmpdir(),"ir-team-chat");fs.mkdirSync(dir,{recursive:true});
  const f=p.join(dir,teamChat.plain(name));fs.writeFileSync(f,await teamChat.fileData({id,name}));const e=await shell.openPath(f);if(e)throw Error(e);return{ok:true}});
 // Every 20 s: new messages; when the program is behind other windows — a notification of Windows, a click opens the chat.
 const chatNotices=new Set();
 const chatTick=async()=>{
  let r;try{r=await teamChat.refresh({maxAge:15e3})}catch{return}
  const fresh=(r?.fresh||[]).filter(m=>m.author!==account?.info?.()?.user?.id);if(!fresh.length)return;
  const {Notification,BrowserWindow}=require("electron"),win=getWindow();
  for(const w of BrowserWindow.getAllWindows())try{w.webContents.send("ai-settings:server-chat-new",{count:fresh.length})}catch{}
  if(!Notification.isSupported()||win&&!win.isDestroyed()&&win.isFocused())return;
  const m=fresh[fresh.length-1],more=fresh.length>1?` (+${fresh.length-1})`:"";
  const n=new Notification({title:"Чат: "+(m.name||"сотрудник")+(m.to?" — вам":" — всем")+more,body:String(m.text||(m.files.length?"📎 файл":"")).slice(0,300)});
  chatNotices.add(n);const done=()=>chatNotices.delete(n);
  n.on("click",()=>{done();const w=getWindow();if(!w||w.isDestroyed())return;if(w.isMinimized())w.restore();refocus(w,null,true);w.webContents.send("ai-settings:server-chat-open",{conv:m.to?m.author:"all"})});
  n.on("close",done);n.show()
 };
 setTimeout(()=>{void chatTick();setInterval(()=>void chatTick(),20e3).unref?.()},15e3).unref?.();
 // Уведомления и напоминания «в программу» (инженер 18.12.2026, «Роли и права» → «Уведомления»): раз в минуту свои
 // непрочитанные с сервера — окном Windows; щелчок открывает программу. Больше трёх сразу — одним окном.
 const noticeShown=new Set();
 const noticeTick=async()=>{
  if(!account?.info?.()?.signedIn||typeof account.notices!=="function")return;
  let list;try{list=await account.notices()}catch{return}if(!list?.length)return;
  const {Notification}=require("electron");if(!Notification.isSupported())return;
  const show=(title,body)=>{const n=new Notification({title:String(title||"IR Project").slice(0,120),body:String(body||"").slice(0,300)});noticeShown.add(n);const done=()=>noticeShown.delete(n);
   n.on("click",()=>{done();const w=getWindow();if(!w||w.isDestroyed())return;if(w.isMinimized())w.restore();refocus(w,null,true)});n.on("close",done);n.show()};
  if(list.length>3)show("Уведомлений: "+list.length,list.map(n=>n.title+": "+n.body).join("\n"));else for(const n of list)show(n.title,n.body)
 };
 setTimeout(()=>{void noticeTick();setInterval(()=>void noticeTick(),60e3).unref?.()},25e3).unref?.();
 // Синхронизация базы программы через сервер (src/server-sync.js): изменения уходят и приходят сами, раз в несколько секунд.
 let sync=null;
 // (the company card taken from the server — the windows paint the new name and logo at once: src/company-profile.js listens to it)
 const companyChanged=()=>{try{for(const w of require("electron").BrowserWindow.getAllWindows())w.webContents.executeJavaScript('window.dispatchEvent(new StorageEvent("storage",{key:"ir-company-profile-updated"}))').catch(()=>{})}catch{}};
 try{sync=require("./server-sync").createServerSync({dbFile:()=>require("node:path").join(getUserDataPath(),"ir-project.db"),account,getUserDataPath,onCompany:companyChanged,onCompanyData:()=>{try{for(const w of require("electron").BrowserWindow.getAllWindows())w.webContents.executeJavaScript('window.dispatchEvent(new StorageEvent("storage",{key:"ir-company-data-updated"}))').catch(()=>{})}catch{}}})}
 catch(e){console.error("IR sync:",e)}
 const syncCall=(name,fn)=>accountCall("sync-"+name,v=>{if(!sync)throw Error("Синхронизация недоступна в этой версии программы — нужен установщик");return fn(v)});
 syncCall("info",()=>sync.info());syncCall("enable",()=>sync.enable());syncCall("disable",()=>sync.disable());
 syncCall("upload",()=>sync.uploadAll());syncCall("now",async()=>{await sync.cycle({force:true});return sync.info()});
 // Статус объекта «Подготовка» (просьба инженера 10.11.2026) — в проверку таблицы objects базы (src/object-statuses.js).
 const objectStatuses=()=>{try{return require("./object-statuses").ensure(require("node:path").join(getUserDataPath(),"ir-project.db"))}catch(e){console.error("IR object statuses:",e);return{statuses:["В работе","Завершен"],error:String(e?.message||e)}}};
 let statusesNow=objectStatuses();
 handle("ai-settings:objects-statuses",()=>{if(statusesNow.error||statusesNow.migrated)statusesNow=objectStatuses();return statusesNow});
 handle("ai-settings:mail-info",()=>mail.info());
 handle("ai-settings:mail-set",(_e,v={})=>mail.set(v));
 handle("ai-settings:mail-clear",()=>mail.clear());
 handle("ai-settings:mail-test",()=>mail.test());
 handle("ai-settings:mail-send",async(_e,{to,cc,subject,text,letter}={})=>{
  const attachments=[];
  if(letter&&(letter.format==="pdf"||letter.format==="docx"))attachments.push({name:String(letter.name||"Письмо").replace(/[<>:"/\\|?*\x00-\x1F]/g,"_").slice(0,120)+"."+letter.format,data:await letterFile(letter)});
  for(const a of Array.isArray(letter?.extra)?letter.extra:[])if(a?.data?.length)attachments.push({name:String(a.name||"файл"),data:Buffer.from(a.data)});
  return mail.send({to,cc,subject,text,attachments})});
 handle("ai-documents:letter-export",async(_e,{format="docx",name="Письмо",html,docx}={})=>{
  const pdf=format==="pdf",safe=String(name||"Письмо").replace(/[<>:"/\\|?*\x00-\x1F]/g,"_").trim().slice(0,120)||"Письмо";
  const r=await dialog.showSaveDialog(getWindow(),{defaultPath:safe+(pdf?".pdf":".docx"),filters:[pdf?{name:"PDF",extensions:["pdf"]}:{name:"Документ Word",extensions:["docx"]}]});
  if(r.canceled||!r.filePath)return null;
  require("node:fs").writeFileSync(r.filePath,await letterFile({format,html,docx}));
  try{shell.showItemInFolder(r.filePath)}catch{}
  return{path:r.filePath}});
 // Письмо в WhatsApp (бесплатно, без своих серверов WhatsApp): PDF сохраняется в «Документы\IR Project\Письма»,
 // кладётся в буфер обмена как файл (Windows), открывается чат WhatsApp с номером и текстом — вставить Ctrl+V и отправить.
 handle("ai-documents:letter-whatsapp",async(_e,{phone="",text="",name="Письмо",html=""}={})=>{
  const fs=require("node:fs"),path=require("node:path"),{app}=require("electron");
  let ph=String(phone||"").replace(/\D/g,"");if(/^8\d{10}$/.test(ph))ph="7"+ph.slice(1);
  const dir=path.join(app.getPath("documents"),"IR Project","Письма");fs.mkdirSync(dir,{recursive:true});
  const safe=String(name||"Письмо").replace(/[<>:"/\\|?*\x00-\x1F]/g,"_").trim().slice(0,120)||"Письмо",file=path.join(dir,safe+".pdf");
  fs.writeFileSync(file,await letterFile({format:"pdf",html}));
  let clip=false;if(process.platform==="win32")clip=await new Promise(ok=>require("node:child_process").execFile("powershell.exe",["-NoProfile","-NonInteractive","-Command","Set-Clipboard -LiteralPath $env:IR_WA_FILE"],{env:{...process.env,IR_WA_FILE:file},windowsHide:true,timeout:15000},err=>ok(!err)));
  // Приложение WhatsApp, если оно есть на компьютере (зарегистрирован whatsapp://), иначе WhatsApp Web в браузере —
  // без окна Windows «Получите приложение…» (инженер 03.12.2026, у него WhatsApp Web). Чат выбирает сам.
  const app_=await openWhatsApp(ph,text);
  if(!clip)try{shell.showItemInFolder(file)}catch{}
  return{path:file,clip,app:app_}});
 // Вложение к письму: файлы с компьютера (до 20 МБ всего).
 handle("ai-documents:letter-attach",async e=>{
  const r=await dialog.showOpenDialog(require("electron").BrowserWindow.fromWebContents(e.sender)||getWindow(),{title:"Приложить к письму",properties:["openFile","multiSelections"]});
  if(r.canceled||!r.filePaths?.length)return[];
  const fs=require("node:fs"),path=require("node:path");
  return r.filePaths.filter(f=>fs.statSync(f).size<=20e6).map(f=>({name:path.basename(f),data:fs.readFileSync(f)}))});
 // Корзина: список (объекта — его удалённое; без объекта — удалённые объекты) и восстановление. Чтение — через
 // ai-settings (кэш окна не сбрасывается), восстановление — ai-montage (окно перечитывает данные).
 handle("ai-settings:trash-list",(_e,{objectId,section,kind}={})=>trash.list({objectId:objectId==null||objectId===""?null:objectId,section:String(section||""),kind:String(kind||"")}));
 handle("ai-montage:trash-restore",(_e,{id}={})=>{
  // (the scheme under its lock — «Запретить к редактированию» — is not restored into: assertUnlocked)
  const r=trash.restore(id,{onCompanyRestore:items=>companyData.restoreItems(items),guard:b=>{if(b.section_key==="scheme"&&b.object_id&&b.kind!=="object")montage.assertUnlocked(b.object_id)}});
  // Очистка схемы держит ещё и свою копию для кнопки «Вернуть»: восстановленное из корзины она больше не вернёт.
  const snap=r.batch?.info?.snapshot;
  if(snap)try{database.deleteEntity(Number(r.batch.objectId),"scheme-snapshots",Number(snap))}catch(_e){}
  return r});
 setTimeout(()=>{try{trash.purge({force:true})}catch(error){console.warn("IR Project: trash purge",error.message)}},20e3).unref?.();
 setInterval(()=>{try{trash.purge({force:true})}catch(_e){}},6*3600e3).unref?.();
 handle("ai-knowledge:base",()=>base.all().map(e=>({id:e.id,title:e.title,project:e.project,files:e.files.length,origin:e.origin,source:e.source,created:e.created})));
 routeDeletesToTrash({trash,database,documents,getUserDataPath});
 return{documents,engine}
}
// Удаление записей и объектов из окна (обработчики main.js, установщик не меняется) — через корзину. Последним шагом
// регистрации: если что-то выше упало, остаются прежние обработчики main.js. Ошибка корзины — удаление как раньше.
function routeDeletesToTrash({trash,database,documents,getUserDataPath}){
 let ipc;try{ipc=require("electron").ipcMain}catch{return false}
 if(!ipc?.removeHandler)return false;
 const swap=(channel,fn)=>{ipc.removeHandler(channel);ipc.handle(channel,fn)};
 swap("entity:delete",(_e,x={})=>{
  try{return trash.deleteRecords(x.objectId,x.entity,[x.id]).removed>0}
  catch(error){if(/Object not found/.test(String(error?.message)))throw error;console.warn("IR Project: trash",error.message);return database.deleteEntity(x.objectId,x.entity,x.id)}
 });
 swap("objects:delete",(_e,id)=>{
  const docsDir=require("node:path").join(getUserDataPath(),"ir-project-ai","objects",String(Number(id)));
  try{return trash.deleteObject(id,{docsDir})}
  catch(error){console.warn("IR Project: trash",error.message);const ok=database.deleteObject(id);if(ok)documents?.deleteObjectFiles(id);return ok}
 });
 // Фото и акты: окно стирает их вместе с записью — файл стирается через 7 дней, восстановленная запись будет с ним.
 const later=(_e,file)=>{try{return trash.deferFile(file)}catch(_e2){return false}};
 swap("images:remove",later);swap("report:remove-photo",later);swap("report:remove-document",later);
 return true
}
module.exports={API,register};
