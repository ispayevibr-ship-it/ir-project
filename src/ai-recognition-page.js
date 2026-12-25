"use strict";
/* IR Project AI: PDF → montage scheme. Sub-pages: drawings and sheets, analysis, Claude, placement, journal. */
window.irAiRecognitionPage=async function(objectId){
 const app=document.getElementById("app"),id=String(objectId||"");
 if(!app||!/^[0-9]+$/.test(id))return;
 const route=location.hash,esc=v=>String(v==null?"":v).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
 // What the program reads itself and what came from Claude; what Claude's runs taught it.
 const learnedLine=view=>{
  const n=view?.sources,l=view?.lessons;if(!n&&!l)return"";
  const all=n?n.program+n.base+n.claude:0;
  return'<p><small>'+(all?'Элементов на схеме '+all+': прочитано программой '+n.program+', из проверенной базы '+n.base+', от Claude '+n.claude+'.':'')+
   (l?' Программа выучила правил: '+l.total+(l.checked?' (проверено '+l.checked+')':'')+(l.run?', из этой обработки '+l.run:'')+'.':'')+'</small></p>'
 };
 const mm=v=>Number(v||0).toLocaleString("ru-RU");
 const bridge=irProject.aiDocuments,montage=irProject.aiMontage,runtime=irProject.aiEngine;
 const canEdit=!!window.irAccess?.canEdit?.("ai-recognition");
 // (the scheme under its lock — «Запретить к редактированию» on the scheme, object-meta «scheme_lock»: nothing is placed,
 // undone or cleared; the main process refuses it too — assertUnlocked in ai-montage.js)
 let locked=null;
 const readLock=()=>irProject.data.forObject(id).section("object-meta").list().then(r=>{locked=(Array.isArray(r)?r:[]).find(x=>x.record_type==="scheme_lock"&&x.data?.value===true)||null}).catch(()=>{locked=null});
 const TABS=[["drawings","Чертежи"],["analyze","Анализ"],["claude","Обработка Claude"],["place","Монтажная схема"],["journal","Журнал"]];
 const tabKey="ir-ms-tab-"+id;
 let object,coming=0,pdfs=[],picked=new Set(),anaSel=null,view=null,engine=null,busy="",error="",heights={},progress="",since=0,filter="";
 // A run of this object in the program (analysis or Claude) and the engineer's pause or stop of it (ai-montage:control).
 let ctl={step:"",state:"idle"};
 // The engineer's comment to Claude for this analysis: null until edited, then the typed text (saved with the run).
 let aiNote=null;
 // What the program has learned from the engineer (src/ai-knowledge.js) and the catalog of structure types.
 let knowledge={rules:[],notes:[],types:[]},stypes=[],sgroups=[],teach={mark:"",prefix:false,type:"",project:"",note:""},newType={name:"",group:"other",geometry:"beam",marks:"",words:""};
 const invoke=(ch,arg)=>irProject.ai?.invoke?irProject.ai.invoke(String(ch).replace(/^ai-(knowledge|github|diag):/,"ai-settings:$1-"),arg):Promise.reject(Error("Обновите программу"));
 async function loadKnowledge(){
  try{const [k,t,g]=await Promise.all([invoke("ai-knowledge:list"),invoke("ai-knowledge:types"),invoke("ai-knowledge:groups").catch(()=>[])]);knowledge={types:[],...k};stypes=t;sgroups=g;
   // The engineer's own kinds join the catalog of this window too (scheme page, 3D, panel).
   window.irStructureTypes?.extend?.(knowledge.types)}catch{}
 }
 let tab=(()=>{try{const t=localStorage.getItem(tabKey);return TABS.some(x=>x[0]===t)?t:"drawings"}catch{return"drawings"}})();
 let selected=null,sheetFilter="",setsOpenedFor=null;
 // что уйдёт Claude: прочитано / новые листы по файлам (инженер 08.12.2026 «Обработать новые файлы», «2 вариант»)
 let pend=null,pendFor="";
 function loadPending(){const k=String(view?.draftId||"")+"|"+(view?.ai?.status||"")+"|"+(view?.ai?.partial||0);if(!view?.draftId||pendFor===k)return;pendFor=k;pend=null;
  invoke("ai-montage:pending",{objectId:id,draftId:view.draftId}).then(r=>{if(pendFor===k){pend=r;if(alive())render()}}).catch(()=>{})}
 function pendingBox(){
  if(!pend)return'<p class="ir-ms-note">Считаю, какие листы уже прочитаны…</p>';
  const files=new Map();for(const f of pend.fresh){const k=String(f.documentId??"");if(!files.has(k))files.set(k,0);files.set(k,files.get(k)+1)}
  const nm=k=>{const d=pdfs.find(x=>String(x.id)===k);return d?(d.name||d.fileName||d.title||"файл"):"файл"};
  const lw=n=>n%10===1&&n%100!==11?"лист":n%10>=2&&n%10<=4&&(n%100<12||n%100>14)?"листа":"листов";
  return'<div class="ir-ms-pend"><span class="ir-ms-pchip ok">Уже прочитано: '+pend.answered+' '+lw(pend.answered)+'</span><span class="ir-ms-pchip new">Новые или изменённые: '+pend.fresh.length+' '+lw(pend.fresh.length)+'</span></div>'+
   (files.size?'<ul class="ir-ms-pfiles">'+[...files].map(([k,n])=>'<li><b>'+(pend.answered?'новый':'')+'</b> '+esc(nm(k))+' — '+n+' '+lw(n)+'</li>').join("")+'</ul>':'<p class="ir-ms-note">Новых листов нет — всё уже прочитано Claude.</p>')
 }const sheetCache=new Map(),openJournal=new Set();
 try{object=await irProject.data.objects.get(id)}catch(e){app.textContent="Не удалось прочитать объект: "+(typeof irErrText==="function"?irErrText(e):String(e.message||e));return}
 if(!object){location.hash="/objects";return}
 if(!montage||!bridge){
  app.innerHTML='<div class="ir-ms"><div class="ir-ms-error">Эта установка IR Project не содержит модуля «Монтажная схема из PDF». Установите новую версию программы.</div></div>';return
 }
 const alive=()=>location.hash===route;
 const setPdfs=list=>{pdfs=list.filter(x=>x.ext===".pdf"&&x.exists);coming=list.filter(x=>x.ext===".pdf"&&!x.exists).length;if(!pdfs.some(d=>String(d.id)===String(selected)))selected=pdfs[0]?.id??null};
 async function load(){
  const jobs=[bridge.list(id).then(setPdfs).catch(()=>{pdfs=[]}),
   montage.latest(id).then(v=>{view=v}).catch(e=>{error=(typeof irErrText==="function"?irErrText(e):String(e.message||e))})];
  if(runtime)jobs.push(runtime.status().then(v=>{engine=v}).catch(()=>{engine=null}));
  jobs.push(readLock(),loadKnowledge(),loadWorks(),invoke("ai-montage:control",{objectId:id,action:"status"}).then(r=>{ctl=r||ctl}).catch(()=>{}));
  await Promise.all(jobs);
  syncHeights();
  if(alive()){render();loadSheets(selected)}
 }
 // Heights shown on the placement page: the engineer's values, otherwise the AI's.
 function syncHeights(){
  const next={};
  for(const s of view?.plan?.schemes||[])next[s.key]={place:s.place,z0_mm:s.z0_mm??"",z1_mm:s.z1_mm??""};
  heights=next
 }
 const aiDone=()=>["done","skipped"].includes(view?.ai?.status);
 // A run of Claude cut short: an error or the limit, stopped by the engineer, or the program closed in the middle.
 const aiCut=()=>["failed","stopped","running"].includes(view?.ai?.status)&&!running("ai");
 async function run(step,job){
  if(busy)return;busy=step;error="";render();
  try{await job()}catch(e){error=(typeof irErrText==="function"?irErrText(e):String(e.message||e))}
  finally{busy="";progress="";since=0;if(alive())render()}
 }
 function go(next){tab=next;try{localStorage.setItem(tabKey,next)}catch{}render();if(next==="drawings")loadSheets(selected)}

 // ---- Drawings: kind of every PDF and the sheets taken into the analysis.
 // (КМД — one kind: its montage and assembly sheets the program tells apart itself, sheet by sheet; the engineer,
 // 31.10.2026: «объедини кмд монтажные и сборочные в одно, сделай так чтобы программа их сама различала»)
 const KINDS=["КМ","КМД","АР","ТХ","Не анализировать"];
 const typed=d=>KINDS.includes(d.kind);
 const kindSelect=(attr,value,placeholder)=>'<select '+attr+' '+(busy||!canEdit?'disabled':'')+'>'+(placeholder?'<option value="">'+esc(placeholder)+'</option>':'')+
  KINDS.map(k=>'<option value="'+esc(k)+'" '+(k===value?'selected':'')+'>'+esc(k)+'</option>').join("")+'</select>';
 async function setKinds(items){
  const valid=items.filter(x=>KINDS.includes(x.kind));
  if(!valid.length||!bridge.setKinds)return;
  try{setPdfs((await bridge.setKinds(id,valid)).documents)}catch(e){error=(typeof irErrText==="function"?irErrText(e):String(e.message||e))}
  render()
 }
 // The work types of the object (section «Виды работ»): each drawing goes under one; the montage scheme shows them
 // together or each apart.
 let works=[];
 async function loadWorks(){
  try{works=(await irProject.data.forObject(id).section("work-types").list()).map(r=>({id:String(r.id),name:String(r.data?.work_type||r.title||"Без названия"),code:[r.data?.project_code,r.data?.project_code_2].map(v=>String(v||"").trim()).filter(Boolean).join(" / ")}))}
  catch{works=[]}
 }
 // A drawing may have several work types (the engineer, 31.10.2026: «в АР идет Монтаж окон, сэндвич-панелей, дверей и
 // ворот»): its elements go each to the one that names its kind (irStructureTypes.workTypeFor); the first is the main one.
 const worksOf=d=>[...new Set((Array.isArray(d.workTypeIds)&&d.workTypeIds.length?d.workTypeIds:[d.workTypeId]).map(x=>String(x||"")))].filter(x=>works.some(w=>w.id===x));
 const workOf=d=>worksOf(d)[0]||"";
 const workName=x=>works.find(w=>w.id===x)?.name||"";
 // (у вида работ — его шифры, первый и второй: инженер 08.12.2026 «шифры не показываются у работ»)
 const workLabel=x=>{const w=works.find(o=>o.id===x);return w?w.name+(w.code?" · "+w.code:""):""};
 const workCell=d=>{const l=worksOf(d);return l.length>1?'<span class="ir-ms-works" title="'+esc(l.map(workLabel).join(", "))+' — изменить справа, над листами">'+esc(workLabel(l[0]))+' <b>+'+(l.length-1)+'</b></span>':workSelect('data-ms-work="'+d.id+'"',workOf(d),"не выбран")};
 function workEditor(d){
  const l=worksOf(d),rest=works.filter(w=>!l.includes(w.id)),st=window.irStructureTypes,split=l.length>1&&st&&st.workSplit?st.workSplit(l.map(x=>({id:x,name:workName(x)}))):[];
  return'<div class="ir-ms-works-edit"><span class="muted">Виды работ:</span>'+(l.length?l.map(x=>'<span class="ir-ms-chip">'+esc(workLabel(x))+(canEdit&&!busy?'<button class="link" data-ms-work-drop="'+d.id+'|'+esc(x)+'" title="Убрать этот вид работ у чертежа">✕</button>':'')+'</span>').join(""):'<span class="muted">не выбран</span>')+
   (canEdit&&rest.length?'<select data-ms-work-add="'+d.id+'" '+(busy?'disabled':'')+' title="Добавить чертежу ещё один вид работ: элементы разойдутся по видам работ по своему виду"><option value="">'+(l.length?'+ ещё вид работ':'+ вид работ')+'</option>'+rest.map(w=>'<option value="'+esc(w.id)+'">'+esc(w.name)+(w.code?' · '+esc(w.code):'')+'</option>').join("")+'</select>':'')+'</div>'+
   (split.length?'<p class="ir-ms-note ir-ms-split">Элементы чертежа расходятся по видам работ: '+split.filter(x=>x.kinds.length).map(x=>esc(x.kinds.join(", "))+' → <b>'+esc(x.name)+'</b>').join(" · ")+'. После изменения нажмите «Расставить заново».</p>':'')
 }
 const workSelect=(attr,value,placeholder)=>'<select '+attr+' '+(busy||!canEdit||!works.length?'disabled':'')+' title="'+(works.length?'Вид работ объекта, под которым элементы этого чертежа встанут в монтажную схему':'У объекта нет видов работ — добавьте в разделе «Виды работ»')+'">'+
  '<option value="">'+esc(placeholder)+'</option>'+works.map(w=>'<option value="'+esc(w.id)+'" '+(w.id===value?'selected':'')+'>'+esc(w.name)+(w.code?' · '+esc(w.code):'')+'</option>').join("")+'</select>';
 async function setWorkTypes(items){
  if(!items.length)return;
  try{setPdfs((await invoke("ai-documents:set-work-types",{objectId:id,items})).documents)}catch(e){error=(typeof irErrText==="function"?irErrText(e):String(e.message||e))}
  render()
 }
 async function loadSheets(docId,force=false){
  if(docId==null||!bridge.sheets||(!force&&sheetCache.has(String(docId))))return;
  sheetCache.set(String(docId),{loading:true});render();
  try{const r=await bridge.sheets(id,docId);sheetCache.set(String(docId),{sheets:r.sheets,excluded:new Set(r.excluded||[])})}
  catch(e){sheetCache.set(String(docId),{error:(typeof irErrText==="function"?irErrText(e):String(e.message||e))})}
  if(alive())render()
 }
 async function setExcluded(docId,excluded){
  const entry=sheetCache.get(String(docId));if(!entry?.sheets)return;
  entry.excluded=new Set(excluded);render();
  try{const doc=await bridge.setExcluded(id,docId,[...entry.excluded]);setPdfs(pdfs.map(d=>String(d.id)===String(docId)?doc:d))}
  catch(e){error=(typeof irErrText==="function"?irErrText(e):String(e.message||e))}
  render()
 }
 const sheetCount=d=>{const c=sheetCache.get(String(d.id));const total=c?.sheets?.length||d.pages;
  if(!total)return'<span class="muted">—</span>';const ex=(c?.excluded?c.excluded.size:(d.excluded||[]).length);return(total-ex)+" из "+total};
 async function upload(){
  if(busy||!canEdit)return;
  let imported=null;
  try{imported=await bridge.select(id,"")}catch(e){error=(typeof irErrText==="function"?irErrText(e):String(e.message||e));render();return}
  if(!imported||imported.canceled)return;
  const dup=(imported.duplicates||[]).map(x=>"«"+x.name+"» уже загружен"+(x.as&&x.as!==x.name?" (как «"+x.as+"»)":"")+" — повтор не добавлен");
  if(imported.errors?.length||dup.length)error=[...dup,...(imported.errors||[]).map(x=>x.name+": "+x.error)].join("; ");
  const first=imported.imported?.find(x=>x.ext===".pdf");
  await load();if(first){selected=first.id;render();loadSheets(first.id)}
 }
 // One, picked or all files; the source files on disk stay.
 async function removeDocs(list){
  if(!list.length)return;
  if(!await irConfirm((list.length===1?"Удалить «"+list[0].name+"»":"Удалить файлов: "+list.length)+" из IR Project AI? Исходные файлы на диске не затрагиваются."))return;
  busy="remove";render();
  for(const doc of list){try{await bridge.remove(id,doc.id);sheetCache.delete(String(doc.id));picked.delete(String(doc.id))}catch(e){error=(typeof irErrText==="function"?irErrText(e):String(e.message||e))}}
  busy="";await load()
 }
 async function previewSheet(docId,page){
  if(!bridge.preview)return;
  const dlg=document.createElement("dialog");dlg.className="ir-ms-preview";
  dlg.innerHTML='<header><b>Лист '+page+'</b><button type="button" data-close>Закрыть ✕</button></header><div class="ir-ms-preview-body"><p class="ir-ms-wait"><i></i>Готовим изображение листа…</p></div>';
  dlg.querySelector("[data-close]").onclick=()=>dlg.close();dlg.addEventListener("close",()=>dlg.remove(),{once:true});
  document.body.appendChild(dlg);dlg.showModal();
  try{const r=await bridge.preview(id,docId,page);
   if(!/^data:image\/png;base64,/.test(r.dataUrl))throw Error("Неверный формат изображения");
   dlg.querySelector(".ir-ms-preview-body").innerHTML='<img alt="Лист '+page+'" src="'+r.dataUrl+'">'}
  catch(e){dlg.querySelector(".ir-ms-preview-body").innerHTML='<p class="ir-ms-error">'+esc(e.message||e)+'</p>'}
 }
 // The file list stretches (01.12.2026 «сделай растягивать окно»): the bar between the panes sets its width, the bottom
 // corner of the table its height; both are remembered on this computer.
 const SPLIT_KEY="ir-ms-split-size";
 const splitSize=()=>{try{const v=JSON.parse(localStorage.getItem(SPLIT_KEY)||"{}");return{w:Number(v.w)||0,h:Number(v.h)||0}}catch{return{w:0,h:0}}};
 const splitSave=v=>{try{localStorage.setItem(SPLIT_KEY,JSON.stringify({...splitSize(),...v}))}catch{}};
 const splitStyle=()=>{const {w}=splitSize();return w?'grid-template-columns:'+Math.round(w)+'px 10px minmax(0,1fr)':''};
 function splitBind(){
  const box=app.querySelector(".ir-ms-split-drag"),bar=box&&box.querySelector("[data-ms-gutter]"),files=box&&box.querySelector(".ir-ms-files");
  if(!box||!bar||!files)return;
  const list=files.querySelector(".ir-ms-scroll"),{h}=splitSize();
  if(list&&h)list.style.height=Math.round(h)+"px";
  if(list)list.addEventListener("mouseup",()=>{const hh=list.offsetHeight;if(list.style.height&&hh>100)splitSave({h:hh})});
  bar.addEventListener("pointerdown",e=>{
   e.preventDefault();const x0=e.clientX,w0=files.getBoundingClientRect().width,full=box.getBoundingClientRect().width;
   const clamp=w=>Math.max(320,Math.min(full-300,w));let w=w0;
   const move=ev=>{w=clamp(w0+ev.clientX-x0);box.style.gridTemplateColumns=Math.round(w)+'px 10px minmax(0,1fr)'};
   const up=()=>{window.removeEventListener("pointermove",move);window.removeEventListener("pointerup",up);document.body.classList.remove("ir-ms-dragging");splitSave({w})};
   document.body.classList.add("ir-ms-dragging");window.addEventListener("pointermove",move);window.addEventListener("pointerup",up)});
  bar.addEventListener("dblclick",()=>{splitSave({w:0,h:0});box.style.gridTemplateColumns="";if(list)list.style.height=""});
 }

 // «Чертежи» по комплектам (выбор инженера 05.12.2026, вариант 1 «Комплекты по видам работ»): файлы сложены в карточки
 // по типу и виду работ — «КМ», «КМД по КМ1», «КМД по КМ2», «АР»; тип и вид работ написаны у карточки один раз,
 // карточка раскрывается списком файлов, справа — выбранный файл с картинкой листа.
 const openSets=new Set();const thumbs=new Map();
 const setKey=d=>(typed(d)?d.kind:"")+"|"+workOf(d);
 const KIND_ORD={"КМ":1,"КМД":2,"АР":3,"ТХ":4,"Не анализировать":6};
 const KIND_BG={"КМ":"#475569","КМД":"#1d4ed8","АР":"#0f766e","ТХ":"#7c3aed","Не анализировать":"#94a3b8"};
 const pagesOf=d=>{const c=sheetCache.get(String(d.id));return c?.sheets?.length||d.pages||0};
 // Which files go into the analysis (the engineer 08.12.2026 «заставляешь делать анализы по 15 минут»): each file says
 // whether the last analysis read it, and as it is now; by default only the new and the changed go, the rest keep it.
 const readable=d=>typed(d)&&d.kind!=="Не анализировать";
 // (a file with all its sheets unticked on the right is not read at all — it said «Новый — не анализировался» and stood
 // ticked «в анализ», КМ1–КМ3 and АР «0 из 41»; the engineer 12.12.2026 «почему каждый раз выключен анализ стоит?»,
 // «не пойму эту систему»)
 const allOff=d=>{const t=pagesOf(d);return t>0&&exOf(d)>=t};
 const fileStat=d=>{if(allOff(d))return{k:"off",t:"Все листы сняты — не читается"};const f=view?.fileState?.[String(d.id)];if(!f)return{k:"new",t:"Новый — не анализировался"};
  if(f.sha256&&d.sha256&&f.sha256!==d.sha256)return{k:"changed",t:"Изменён после анализа"};if(f.partial)return{k:"changed",t:"Прочитан не весь — анализ был остановлен"};
  const at=f.at?new Date(f.at):null;return{k:"done",t:"Проанализирован"+(at&&!isNaN(at)?" "+String(at.getDate()).padStart(2,"0")+"."+String(at.getMonth()+1).padStart(2,"0"):"")}};
 const anaSet=()=>{if(anaSel)return new Set([...anaSel].filter(k=>pdfs.some(d=>String(d.id)===k&&readable(d))));
  return new Set(pdfs.filter(d=>readable(d)&&!allOff(d)&&(!view||fileStat(d).k!=="done")).map(d=>String(d.id)))};
 const anaIds=()=>{const a=anaSet(),all=pdfs.filter(readable);return a.size&&a.size<all.length?[...a]:null};
 const exOf=d=>{const c=sheetCache.get(String(d.id));return c?.excluded?.size??(d.excluded||[]).length};
 function anaBar(){
  const a=anaSet(),files=pdfs.filter(d=>a.has(String(d.id))),sheets=files.reduce((n,d)=>n+Math.max(0,pagesOf(d)-exOf(d)),0),all=pdfs.filter(readable).length,rest=all-files.length;
  const min=Math.max(1,Math.round(sheets*6.5/60));
  return'<div class="ir-ana-bar"><span><b>В анализ: '+files.length+' '+(files.length%10===1&&files.length%100!==11?'файл':files.length%10>=2&&files.length%10<=4&&(files.length%100<12||files.length%100>14)?'файла':'файлов')+
   (sheets?' · '+sheets+' л. · примерно '+min+' мин':'')+'</b>'+(rest&&view?'<small>остальные '+rest+' сохраняют прошлый анализ</small>':'')+'</span>'+
   (canEdit?'<span class="ir-ana-pre"><button data-ana-pre="fresh">Новые и изменённые</button><button data-ana-pre="all">Все в анализ</button><button data-ana-pre="none">Убрать все</button></span>'+
   '<button class="primary" data-ana-run '+(busy||!files.length?'disabled':'')+'>Анализировать выбранные</button>':'')+'</div>'
 }
 function setCards(){
  if(!pdfs.length)return'<p class="muted ir-set-empty">Загрузите PDF чертежей: КМ, КМД, АР, ТХ. Монтажные и сборочные листы КМД программа различает сама.</p>';
  const groups=new Map();for(const d of pdfs){const k=setKey(d);if(!groups.has(k))groups.set(k,[]);groups.get(k).push(d)}
  // карточку выбранного файла раскрываем один раз при выборе — дальше её можно свернуть (инженер 08.12.2026 «почему не закрывается»)
  const sel=pdfs.find(d=>String(d.id)===String(selected));if(sel&&String(selected)!==setsOpenedFor){setsOpenedFor=String(selected);openSets.add(setKey(sel))}
  const list=[...groups].sort((x,y)=>{const bx=!x[0].split("|")[0]||!x[0].split("|")[1],by=!y[0].split("|")[0]||!y[0].split("|")[1];if(bx!==by)return bx?-1:1;
   return(KIND_ORD[x[0].split("|")[0]]||5)-(KIND_ORD[y[0].split("|")[0]]||5)||workName(x[0].split("|")[1]).localeCompare(workName(y[0].split("|")[1]),"ru")});
  return'<div class="ir-ms-scroll ir-sets">'+list.map(([k,l])=>{const [kind,wid]=k.split("|"),w=works.find(x=>x.id===wid),open=openSets.has(k),bad=!kind||!wid&&works.length;
   const sheets=l.reduce((n,d)=>n+pagesOf(d),0),all=l.every(d=>picked.has(String(d.id))),some=l.filter(d=>picked.has(String(d.id))).length;
   return'<div class="ir-set'+(open?' open':'')+(bad?' warn':'')+'"><div class="ir-set-head" data-set-toggle="'+esc(k)+'">'+
    '<span class="ir-set-arr">'+(open?'▾':'▸')+'</span><span class="ir-set-tag" style="background:'+(KIND_BG[kind]||"#c2410c")+'">'+esc(kind||"без типа")+'</span>'+
    '<span class="ir-set-name"><b>'+esc(w?w.name:(works.length?"Вид работ не выбран":"Монтаж металлоконструкций (из PDF)"))+'</b>'+(w?.code?'<small>'+esc(w.code)+'</small>':'')+'</span>'+
    '<span class="ir-set-count">'+l.length+' '+(l.length%10===1&&l.length%100!==11?'файл':l.length%10>=2&&l.length%10<=4&&(l.length%100<12||l.length%100>14)?'файла':'файлов')+(sheets?' · '+sheets+' л.':'')+'</span></div>'+
    (open?'<div class="ir-set-body">'+(canEdit?'<div class="ir-set-edit"><label><input type="checkbox" data-set-pick="'+esc(k)+'" '+(all?'checked':'')+'> все</label><span class="muted">'+(some&&!all?'Отмеченным файлам ('+some+'):':'Всем файлам карточки:')+'</span>'+kindSelect('data-set-kind="'+esc(k)+'"',kind,"тип")+(works.length?workSelect('data-set-work="'+esc(k)+'"',wid,"вид работ"):'')+
     (l.some(readable)?'<span class="ir-ana-pre ir-set-ana"><button data-set-ana="'+esc(k)+'" data-on="1">Все в анализ</button><button data-set-ana="'+esc(k)+'" data-on="0">Убрать все</button></span>':'')+'</div>':'')+
     l.map(d=>'<div class="ir-set-file'+(String(d.id)===String(selected)?' sel':'')+'" data-ms-select="'+d.id+'">'+(canEdit?'<input type="checkbox" data-ms-pick="'+d.id+'" '+(picked.has(String(d.id))?'checked':'')+'>':'')+
      '<span class="ir-set-fname" title="'+esc(d.name)+'">'+esc(String(d.name).replace(/\.pdf$/iu,""))+'</span><span class="muted">'+sheetCount(d)+'</span>'+
      (readable(d)?(()=>{const st=fileStat(d),on=anaSet().has(String(d.id));return'<span class="ir-ana-chip '+st.k+'">'+esc(st.t)+'</span>'+
       (canEdit?'<label class="ir-ana-pick" title="'+(st.k==="off"?'Все листы файла сняты справа. Галочка вернёт все листы и прочитает файл при следующем анализе.':st.k==="done"?'Файл уже прочитан, его марки в схеме. Галочка — прочитать его ещё раз при следующем анализе. Без галочки остаётся прошлый анализ.':'Прочитать этот файл при следующем анализе')+'"><input type="checkbox" data-ana-pick="'+d.id+'" '+(on?'checked':'')+'> '+(st.k==="done"?'прочитать заново':'в анализ')+'</label>':'')})():'')+
      '<span class="'+(typed(d)&&(workOf(d)||!works.length)?'ok':'bad')+'">'+(typed(d)&&(workOf(d)||!works.length)?'✓':'!')+'</span>'+
      (canEdit?'<button class="link" data-ms-remove="'+d.id+'" title="Удалить из IR Project AI">✕</button>':'')+'</div>').join("")+'</div>':'')+'</div>'}).join("")+'</div>'
 }
 async function wantThumb(doc,page){
  const k=doc+"|"+page;if(thumbs.has(k)||!bridge.preview)return;thumbs.set(k,"");
  try{const r=await bridge.preview(id,doc,page);if(/^data:image\/png;base64,/.test(r.dataUrl)){thumbs.set(k,r.dataUrl);if(alive()&&tab==="drawings"&&String(selected)===String(doc))render()}}catch{}
 }
 function fileThumb(doc,entry){
  const list=entry?.sheets||[],ex=entry?.excluded||new Set(),first=list.find(s=>!ex.has(s.page))||list[0];if(!first)return"";
  const k=doc.id+"|"+first.page,src=thumbs.get(k);if(src===undefined)setTimeout(()=>wantThumb(doc.id,first.page),0);
  return'<div class="ir-set-thumb" data-ms-preview="'+first.page+'" title="Лист '+first.page+' — открыть крупно">'+(src?'<img alt="Лист '+first.page+'" src="'+src+'">':'<span class="muted">Лист '+first.page+'…</span>')+'</div>'
 }
 function drawingsPage(){
  const missing=pdfs.filter(d=>!typed(d)).length,counts={};for(const d of pdfs)if(typed(d))counts[d.kind]=(counts[d.kind]||0)+1;
  const doc=pdfs.find(d=>String(d.id)===String(selected)),entry=doc&&sheetCache.get(String(doc.id));
  const chosen=pdfs.filter(d=>picked.has(String(d.id)));
  const files='<div class="ir-ms-pane ir-ms-files"><div class="ir-ms-pane-head"><b>Файлы · '+pdfs.length+'</b>'+(pdfs.length?(missing||works.length&&pdfs.some(d=>!workOf(d))?'<span class="ir-set-badge bad">Нет типа или вида работ: '+pdfs.filter(d=>!typed(d)||works.length&&!workOf(d)).length+'</span>':'<span class="ir-set-badge">✓ У всех файлов есть тип и вид работ</span>'):'')+
   '<button class="primary" data-ms-upload '+(busy||!canEdit?'disabled':'')+'>Загрузить PDF…</button></div>'+
   (pdfs.length?'<div class="ir-ms-row ir-ms-bulk">Всем без типа: '+kindSelect("data-ms-bulk","","— тип —")+'<button data-ms-bulk-apply '+(busy||!canEdit||!missing?'disabled':'')+'>Применить</button></div>':'')+
   (pdfs.length&&works.length?'<div class="ir-ms-row ir-ms-bulk">Вид работ всем без него: '+workSelect("data-ms-work-bulk","","— вид работ —")+'<button data-ms-work-bulk-apply '+(busy||!canEdit||!pdfs.some(d=>!workOf(d))?'disabled':'')+'>Применить</button></div>':'')+
   (pdfs.length&&canEdit?'<div class="ir-ms-row ir-ms-bulk"><button data-ms-remove-picked '+(busy||!chosen.length?'disabled':'')+'>Удалить выбранные'+(chosen.length?' ('+chosen.length+')':'')+'</button><button data-ms-remove-all '+(busy?'disabled':'')+'>Удалить все</button></div>':'')+
   setCards()+

   '<p class="ir-ms-note">'+(missing?'<b class="bad">Без типа: '+missing+'</b> · ':'')+Object.entries(counts).map(([k,v])=>esc(k)+' — '+v).join(" · ")+'</p>'+
   (coming?'<p class="ir-ms-note">Ещё '+coming+' — загружается с сервера: чертежи общие для всех компьютеров, файл приходит при обмене с сайтом.</p>':'')+
   (pdfs.length?'<p class="ir-ms-note">'+(works.length?'Вид работ — под каким видом работ объекта элементы чертежа встанут в монтажную схему (там можно смотреть все виды вместе или каждый отдельно). Чертежу можно дать несколько видов работ (справа, над листами): окна, панели, двери и ворота разойдутся по ним сами. Не выбран — «Монтаж металлоконструкций (из PDF)».':'У объекта нет видов работ: элементы встанут под «Монтаж металлоконструкций (из PDF)». Свои виды работ добавляются в разделе «Виды работ».')+'</p>':'')+'</div>';
  let sheets='<div class="ir-ms-pane ir-ms-sheets"><p class="muted">Выберите файл слева.</p></div>';
  if(doc){
   const list=entry?.sheets||[],excluded=entry?.excluded||new Set();
   const shown=list.filter(s=>!sheetFilter||(s.page+" "+s.name+" "+s.code).toLowerCase().includes(sheetFilter.toLowerCase()));
   sheets='<div class="ir-ms-pane ir-ms-sheets"><div class="ir-ms-pane-head"><b title="'+esc(doc.name)+'">'+esc(doc.name)+'</b>'+kindSelect('data-ms-kind="'+doc.id+'"',typed(doc)?doc.kind:"","тип не выбран")+'</div>'+(works.length?workEditor(doc):'')+
    (entry&&!entry.loading&&!entry.error&&doc.kind!=="Не анализировать"?fileThumb(doc,entry):'')+
    '<div class="ir-ms-row ir-set-acts"><button data-ms-open-pdf="'+doc.id+'">Открыть PDF</button>'+(canEdit?'<button class="danger" data-ms-remove="'+doc.id+'" '+(busy?'disabled':'')+'>Удалить</button>':'')+'</div>'+
    (doc.kind==="Не анализировать"?'<p class="muted">Файл не участвует в анализе.</p>':
    entry?.loading?'<p class="ir-ms-wait"><i></i>Читаем листы и штампы…</p>':entry?.error?'<p class="ir-ms-error">'+esc(entry.error)+'</p>':
    '<div class="ir-ms-row ir-ms-sheet-tools"><input type="search" data-ms-sheet-filter placeholder="Найти лист по номеру, названию, марке" value="'+esc(sheetFilter)+'">'+
     '<button data-ms-sheets-on '+(busy||!canEdit?'disabled':'')+'>Отметить'+(sheetFilter?' найденные':' все')+'</button>'+
     '<button data-ms-sheets-off '+(busy||!canEdit?'disabled':'')+'>Снять'+(sheetFilter?' найденные':' все')+'</button>'+
     '<span class="muted">На анализ: '+(list.length-excluded.size)+' из '+list.length+'</span></div>'+
    '<div class="ir-ms-scroll"><table class="ir-ms-table ir-ms-log"><thead><tr><th></th><th>Лист</th><th>Название (из штампа)</th><th>Шифр</th><th></th></tr></thead><tbody>'+
     shown.map(s=>'<tr class="'+(excluded.has(s.page)?'off':'')+'"><td><input type="checkbox" data-ms-sheet="'+s.page+'" '+(excluded.has(s.page)?'':'checked')+' '+(busy||!canEdit?'disabled':'')+'></td>'+
      '<td>'+s.page+'</td><td>'+(s.name?esc(s.name):'<span class="muted">—</span>')+'</td><td><small>'+esc(s.code)+'</small></td>'+
      '<td><button class="link" data-ms-preview="'+s.page+'">Просмотр</button></td></tr>').join("")+
    '</tbody></table></div>')+'</div>'
  }
  const ready=!missing&&pdfs.some(d=>typed(d)&&d.kind!=="Не анализировать");
  return'<div class="ir-ms-split ir-ms-split-drag" style="'+splitStyle()+'">'+files+'<div class="ir-ms-gutter" data-ms-gutter title="Потяните, чтобы сделать таблицу файлов шире или уже"></div>'+sheets+'</div>'+
   (ready?anaBar():'')+'<div class="ir-ms-next">'+(ready?'':'<span class="ir-ms-hint">'+(pdfs.length?'Укажите тип для всех чертежей':'Загрузите чертежи')+'</span>')+
   '<button class="primary" data-ms-go="analyze" '+(ready?'':'disabled')+'>Далее: анализ →</button></div>'
 }

 // ---- Analysis.
 const wait=text=>'<p class="ir-ms-wait"><i></i><span data-ms-progress>'+esc(progress||text)+'</span></p>';
 const sheetLabel=s=>s.file?esc(s.file)+", лист "+s.sheet:"Лист "+s.page;
 async function analyze(){const ids=anaIds();await run("analyze",async()=>{view=await montage.analyze(id,ids);syncHeights()});anaSel=null;if(!view?.stopped)await autoPlace()}
 // A stopped analysis continued: the sheets read are kept, the rest are read from where it stopped.
 async function resumeAnalysis(){await run("analyze",async()=>{view=await invoke("ai-montage:analyze",{objectId:id,documentIds:null,resume:true});syncHeights()});if(!view?.stopped)await autoPlace()}
 // The engineer's «Стоп» (28.10.2026: «сделай кнопку стоп при анализе, а потом остановить полностью (сохранит результат
 // который есть) и продолжить с момента остановки»): «Стоп» pauses; then «Продолжить» or «Остановить полностью».
 const running=step=>busy===step||ctl.step===step&&ctl.state!=="idle";
 async function control(action){
  try{ctl=await invoke("ai-montage:control",{objectId:id,action})||ctl}catch(e){error=(typeof irErrText==="function"?irErrText(e):String(e.message||e))}
  render()
 }
 function stopBar(step){
  if(!canEdit)return"";
  const ai=step==="ai";
  if(ctl.state==="stop")return'<p class="ir-ms-hint">Останавливаем и сохраняем '+(ai?'готовые ответы Claude':'прочитанные листы')+'…</p>';
  if(ctl.state==="pause")return'<div class="ir-ms-card warn"><b>Пауза</b><p>'+(ai?'Новые запросы к Claude не отправляются; уже отправленные закончатся.':'Лист, который читался, дочитывается, следующий ждёт.')+
   ' «Остановить полностью» сохранит '+(ai?'готовые ответы':'прочитанные листы')+' — потом можно продолжить с места остановки.</p>'+
   '<div class="ir-ms-row"><button class="primary" data-ms-ctl="resume">Продолжить</button><button class="stop" data-ms-ctl="stop">Остановить полностью (сохранить '+(ai?'готовое':'прочитанное')+')</button></div></div>';
  return'<div class="ir-ms-row"><button class="stop" data-ms-ctl="pause" title="Пауза; затем — продолжить или остановить с сохранением">■ Стоп</button></div>'
 }
 // Everything goes on the scheme by itself: after the analysis Claude (when connected), then the placement, with no
 // drafts to confirm. What the program is unsure of is placed too, with a note «проверьте» on the element.
 async function autoPlace(){
  if(!canEdit||!view||error)return;
  if(!aiDone()&&engine?.installed&&!aiCut())await processAI(false);
  // (Claude stopped by the engineer, by the limit of the subscription or by an error: nothing goes on by itself, the
  // answers got are kept, the page shows the reason and «Продолжить». Until 25.12.2026 an error here went on «без Claude»
  // at once: the limit of 24.12, 18:08, after 21 requests, and the placement 13 seconds later took 1333 members of the
  // КМД off — the engineer «ну так сделай чтобы такого не было». Without him by itself — only when he is not connected)
  if(!aiDone()&&(!engine||engine.installed||aiCut())){go("claude");return}
  if(!aiDone())await run("skip",async()=>{view=await montage.skipAI(id,view.draftId);syncHeights()});
  if(!aiDone()||!view?.plan?.ready)return;
  await run("place",async()=>{view=await montage.place(id,view.draftId,heights)});
  // The placement may have made the work type «Монтаж металлоконструкций (из PDF)»: this page and the other tabs know it.
  await loadWorks();window.irWorkTypesSync?.announce(id);
  if(alive())go("place")
 }

 // ---- Листы анализа (выбор инженера 05.12.2026, вариант А: «киллометр текста и ничего не понятно визуально»): слева листы
 // с числом прочитанного, по центру сам лист с отметками — зелёная прочитано, жёлтая марка без элемента, красная не
 // распознано, — увеличение; щелчок по месту — карточка «Комментарий для Claude» прямо у отметки (как в варианте 4);
 // справа вкладки «Не распознано / Без элемента / Готово»; «Повторить анализ с комментариями».
 const SV={key:null,zoom:1,side:"miss",card:null,comments:null,shown:new Map(),thumbs:new Map(),list:"all"};
 const svSheets=()=>view?.journal?.audit?.view||[];
 const svKey=s=>s.doc+"|"+s.pdf;
 const svCount=s=>{const c={ok:0,half:0,miss:0};for(const p of s.pins)c[p.s]++;return c};
 async function svLoadComments(){if(SV.comments)return;SV.comments=[];try{SV.comments=(await invoke("ai-montage:sheet-comments",{objectId:id})).list||[]}catch{}if(alive()&&tab==="analyze")render()}
 const svMine=s=>(SV.comments||[]).filter(c=>c.doc===s.doc&&Number(c.pdf)===s.pdf);
 async function svImage(s,small){const k=svKey(s),map=small?SV.thumbs:SV.shown;if(map.has(k))return;map.set(k,"");
  try{const r=await bridge.preview(id,Number(s.doc),s.pdf);if(/^data:image\/png;base64,/.test(r.dataUrl)){map.set(k,r.dataUrl);if(!small)SV.thumbs.set(k,r.dataUrl);if(small&&!SV.shown.get(k))SV.shown.set(k,r.dataUrl);if(alive()&&tab==="analyze")render()}}catch{map.delete(k)}}
 function sheetsBlock(){
  const list=svSheets();if(!list.length)return"";svLoadComments();
  const tot={ok:0,half:0,miss:0};for(const s of list){const c=svCount(s);tot.ok+=c.ok;tot.half+=c.half;tot.miss+=c.miss}
  const shownList=list.filter(s=>{const c=svCount(s);return SV.list==="all"||SV.list==="miss"&&(c.miss||c.half)});
  if(!SV.key||!list.some(s=>svKey(s)===SV.key))SV.key=svKey((shownList[0]||list[0]));
  const cur=list.find(s=>svKey(s)===SV.key),cc=svCount(cur),img=SV.shown.get(SV.key);if(img===undefined)setTimeout(()=>svImage(cur,false),0);
  const nComments=(SV.comments||[]).length;
  const left='<div class="ir-sv-list"><div class="ir-sv-filter"><button class="'+(SV.list==="all"?'on':'')+'" data-sv-list="all">Все '+list.length+'</button><button class="'+(SV.list==="miss"?'on':'')+'" data-sv-list="miss">С ошибками '+list.filter(s=>{const c=svCount(s);return c.miss||c.half}).length+'</button></div><div class="ir-sv-items">'+
   shownList.map(s=>{const c=svCount(s),k=svKey(s),th=SV.thumbs.get(k),mine=svMine(s).length;
    return'<button class="ir-sv-item'+(k===SV.key?' sel':'')+'" data-sv-sheet="'+esc(k)+'"><span class="ir-sv-thumb" data-sv-thumb="'+esc(k)+'">'+(th?'<img alt="" src="'+th+'">':'')+'</span><span class="ir-sv-meta"><b>'+esc(s.sheet)+'</b><small>'+esc(s.name)+'</small>'+
     '<span class="ir-sv-cnt"><i class="ok">✓ '+c.ok+'</i><i class="half">◐ '+c.half+'</i><i class="miss">✕ '+c.miss+'</i>'+(mine?'<i class="cm">💬 '+mine+'</i>':'')+'</span></span></button>'}).join("")+'</div></div>';
  const W=cur.w||842,H=cur.h||595,z=SV.zoom;
  const pins=cur.pins.map((p,i)=>'<button class="ir-sv-pin '+p.s+'" style="left:'+(p.x/W*100)+'%;top:'+(p.y/H*100)+'%" data-sv-pin="'+i+'" title="'+esc(p.t+(p.s==="ok"?" — прочитано, элемент на схеме":" — "+(p.why||"")))+'"></button>').join("")+
   svMine(cur).map(c=>'<button class="ir-sv-pin cm" style="left:'+(c.x/W*100)+'%;top:'+(c.y/H*100)+'%" data-sv-cm="'+esc(c.id)+'" title="'+esc("Комментарий: "+c.text)+'">💬</button>').join("");
  let card="";if(SV.card){const c=SV.card,st={ok:["ok","Прочитано"],half:["half","Марка без элемента"],miss:["miss","Не распознано"],free:["cm","Место на листе"]}[c.s]||["cm",""];
   card='<div class="ir-sv-card" style="left:'+(c.x/W*100)+'%;top:'+(c.y/H*100)+'%"><div class="ir-sv-card-head"><span class="ir-sv-chip '+st[0]+'">'+st[1]+'</span>'+(c.t?'<b>'+esc(c.t)+'</b>':'')+'</div>'+(c.why?'<p class="muted">'+esc(c.why)+'</p>':'')+
    (c.s==="ok"&&!c.edit?'':'<label>Комментарий для Claude<textarea data-sv-text rows="3" placeholder="Например: «это П31-2, лист 053 КМД л.26», «здесь узел, не элемент»">'+esc(c.text||"")+'</textarea></label>'+
    '<div class="ir-ms-row"><button class="primary" data-sv-save '+(canEdit?'':'disabled')+'>Сохранить</button><button data-sv-cancel>Отмена</button>'+(c.id?'<button class="link" data-sv-del>Удалить</button>':'')+'</div>')+
    (c.s==="ok"&&!c.edit?'<div class="ir-ms-row"><button data-sv-edit>Комментарий для Claude</button><button data-sv-cancel>Закрыть</button></div>':'')+'</div>'}
  const centre='<div class="ir-sv-main"><div class="ir-sv-bar"><b>'+esc(cur.sheet)+'</b><span class="muted">'+esc(cur.name)+'</span><span class="ir-sv-grow"></span><button data-sv-zoom="-1">−</button><span>'+Math.round(z*100)+'%</span><button data-sv-zoom="1">+</button><button data-sv-zoom="0">По размеру</button></div>'+
   '<div class="ir-sv-view" data-sv-view><div class="ir-sv-paper" data-sv-paper style="width:'+(z*100)+'%;aspect-ratio:'+W+'/'+H+'">'+(img?'<img alt="" src="'+img+'" draggable="false">':'<p class="ir-ms-wait"><i></i>Готовим изображение листа…</p>')+pins+card+'</div></div>'+
   '<p class="ir-sv-legend"><i class="ok"></i>прочитано · <i class="half"></i>марка без элемента · <i class="miss"></i>не распознано · 💬 ваш комментарий. Щёлкните по отметке или по любому месту листа, чтобы написать Claude.</p></div>';
  const groups={miss:cur.pins.map((p,i)=>[p,i]).filter(([p])=>p.s==="miss"),half:cur.pins.map((p,i)=>[p,i]).filter(([p])=>p.s==="half"),ok:cur.pins.map((p,i)=>[p,i]).filter(([p])=>p.s==="ok")};
  const right='<div class="ir-sv-side"><div class="ir-sv-tabs">'+[["miss","Не распознано"],["half","Без элемента"],["ok","Готово"]].map(([k,t])=>'<button class="'+(SV.side===k?'on ':'')+k+'" data-sv-side="'+k+'">'+t+' <b>'+groups[k].length+'</b></button>').join("")+'</div><div class="ir-sv-rows">'+
   (groups[SV.side].map(([p,i])=>'<button class="ir-sv-row" data-sv-pin="'+i+'"><i class="'+p.s+'"></i><b>'+esc(p.t)+'</b><small>'+esc(p.why||(p.s==="ok"?"элемент на схеме":""))+(p.axes?' · '+esc(p.axes):'')+'</small></button>').join("")||'<p class="muted">Нет</p>')+'</div></div>';
  return'<div class="ir-ms-card ir-sv"><div class="ir-sv-top"><b>Листы</b><span class="ir-sv-cnt"><i class="ok">✓ '+mm(tot.ok)+' прочитано</i><i class="half">◐ '+mm(tot.half)+' без элемента</i><i class="miss">✕ '+mm(tot.miss)+' не распознано</i></span><span class="ir-sv-grow"></span>'+
   '<button class="primary" data-sv-redo '+(busy||!canEdit||!nComments||!engine?.installed?'disabled':'')+' title="'+(engine?.installed?'Claude читает заново листы с вашими комментариями, затем схема расставляется':'Claude не подключён')+'">Повторить анализ с комментариями'+(nComments?' ('+nComments+')':'')+'</button></div>'+
   '<div class="ir-sv-grid">'+left+centre+right+'</div></div>'
 }
 async function svRedo(){
  const list=svSheets(),pages=[...new Set((SV.comments||[]).map(c=>list.find(s=>s.doc===c.doc&&s.pdf===Number(c.pdf))?.page).filter(Number.isFinite))];
  if(!pages.length)return;
  await run("ai",async()=>{try{view=await invoke("ai-montage:process",{objectId:id,draftId:view.draftId,restart:false,comment:view?.comment||"",redo:pages})}finally{if(!view?.ai||view.ai.status!=="done")view=await montage.latest(id)}});
  if(view?.ai?.status==="done"&&view?.plan?.ready&&canEdit){await run("place",async()=>{view=await montage.place(id,view.draftId,heights)});await loadWorks();window.irWorkTypesSync?.announce(id)}
  render()
 }
 function sheetsBind(){
  const box=app.querySelector(".ir-sv");if(!box)return;
  const on=(sel,fn,type)=>box.querySelectorAll(sel).forEach(el=>el.addEventListener(type||"click",fn));
  const cur=()=>svSheets().find(s=>svKey(s)===SV.key);
  on("[data-sv-list]",e=>{SV.list=e.currentTarget.dataset.svList;render()});
  on("[data-sv-sheet]",e=>{SV.key=e.currentTarget.dataset.svSheet;SV.card=null;SV.zoom=1;render()});
  on("[data-sv-side]",e=>{SV.side=e.currentTarget.dataset.svSide;render()});
  on("[data-sv-zoom]",e=>{const d=Number(e.currentTarget.dataset.svZoom);SV.zoom=d===0?1:Math.max(1,Math.min(8,SV.zoom*(d>0?1.5:1/1.5)));render()});
  on("[data-sv-pin]",e=>{e.stopPropagation();const p=cur().pins[Number(e.currentTarget.dataset.svPin)];if(!p)return;const old=svMine(cur()).find(c=>Math.abs(c.x-p.x)<1&&Math.abs(c.y-p.y)<1);
   SV.card={x:p.x,y:p.y,t:p.t,s:p.s,why:p.why,id:old?.id||"",text:old?.text||""};render();
   const v=box.ownerDocument.querySelector("[data-sv-paper] .ir-sv-card");v?.scrollIntoView({block:"nearest",inline:"nearest"})});
  on("[data-sv-cm]",e=>{e.stopPropagation();const c=svMine(cur()).find(x=>x.id===e.currentTarget.dataset.svCm);if(c){SV.card={x:c.x,y:c.y,t:c.mark,s:c.state||"free",id:c.id,text:c.text,edit:true};render()}});
  on("[data-sv-edit]",e=>{e.stopPropagation();SV.card.edit=true;render()});
  on("[data-sv-cancel]",e=>{e.stopPropagation();SV.card=null;render()});
  box.querySelector(".ir-sv-card")?.addEventListener("click",e=>e.stopPropagation());
  const save=async remove=>{const s=cur(),c=SV.card,text=box.querySelector("[data-sv-text]")?.value||"";
   try{SV.comments=(await invoke("ai-montage:sheet-comment-save",{objectId:id,id:c.id,doc:s.doc,pdf:s.pdf,page:s.page,x:c.x,y:c.y,mark:c.t||"",state:c.s,text,remove})).list||[];SV.card=null}catch(err){error=(typeof irErrText==="function"?irErrText(err):String(err.message||err))}render()};
  on("[data-sv-save]",e=>{e.stopPropagation();save(false)});on("[data-sv-del]",e=>{e.stopPropagation();save(true)});
  on("[data-sv-redo]",svRedo);
  for(const [sel,k] of [[".ir-sv-items","li"],[".ir-sv-rows","ri"]]){const el=box.querySelector(sel);if(!el)continue;if(SV[k])el.scrollTop=SV[k];el.addEventListener("scroll",()=>{SV[k]=el.scrollTop})}
  const paper=box.querySelector("[data-sv-paper]"),vw=box.querySelector("[data-sv-view]");
  if(paper)paper.addEventListener("click",e=>{if(moved||!canEdit)return;const s=cur(),r=paper.getBoundingClientRect();SV.card={x:Math.round((e.clientX-r.left)/r.width*(s.w||842)*10)/10,y:Math.round((e.clientY-r.top)/r.height*(s.h||595)*10)/10,t:"",s:"free",text:"",edit:true};render()});
  let moved=false;
  if(vw){if(SV.scroll){vw.scrollLeft=SV.scroll[0];vw.scrollTop=SV.scroll[1]}
   vw.addEventListener("scroll",()=>{SV.scroll=[vw.scrollLeft,vw.scrollTop]});
   vw.addEventListener("wheel",e=>{if(!e.ctrlKey&&!e.altKey&&SV.zoom===1&&e.deltaY>0)return;e.preventDefault();const r=vw.getBoundingClientRect(),fx=(vw.scrollLeft+e.clientX-r.left)/vw.scrollWidth,fy=(vw.scrollTop+e.clientY-r.top)/vw.scrollHeight;
    const z0=SV.zoom;SV.zoom=Math.max(1,Math.min(8,SV.zoom*(e.deltaY<0?1.25:0.8)));if(SV.zoom===z0)return;paper.style.width=(SV.zoom*100)+"%";
    box.querySelector(".ir-sv-bar span:nth-of-type(3)")&&(box.querySelector(".ir-sv-bar span:nth-of-type(3)").textContent=Math.round(SV.zoom*100)+"%");
    vw.scrollLeft=fx*vw.scrollWidth-(e.clientX-r.left);vw.scrollTop=fy*vw.scrollHeight-(e.clientY-r.top)},{passive:false});
   vw.addEventListener("pointerdown",e=>{if(e.target.closest(".ir-sv-card,.ir-sv-pin"))return;moved=false;const x0=e.clientX,y0=e.clientY,l0=vw.scrollLeft,t0=vw.scrollTop;
    const mv=ev=>{if(Math.abs(ev.clientX-x0)+Math.abs(ev.clientY-y0)>4)moved=true;vw.scrollLeft=l0-(ev.clientX-x0);vw.scrollTop=t0-(ev.clientY-y0)};
    const up=()=>{window.removeEventListener("pointermove",mv);window.removeEventListener("pointerup",up);setTimeout(()=>{moved=false},0)};window.addEventListener("pointermove",mv);window.addEventListener("pointerup",up)})}
  // миниатюры листов — по мере прокрутки списка
  const io=new IntersectionObserver(es=>{for(const en of es)if(en.isIntersecting){const k=en.target.dataset.svThumb,s=svSheets().find(x=>svKey(x)===k);io.unobserve(en.target);if(s&&!SV.thumbs.has(k))svImage(s,true)}},{root:box.querySelector(".ir-sv-items")});
  box.querySelectorAll("[data-sv-thumb]").forEach(el=>{if(!el.querySelector("img"))io.observe(el)});
 }
 function analyzePage(){
  const missing=pdfs.filter(d=>!typed(d)).length,files=pdfs.filter(d=>typed(d)&&d.kind!=="Не анализировать");
  const sheetsTotal=files.reduce((n,d)=>{const c=sheetCache.get(String(d.id));const total=c?.sheets?.length||d.pages||0;return n+Math.max(0,total-(c?.excluded?c.excluded.size:(d.excluded||[]).length))},0);
  const types={};for(const d of files)types[d.kind]=(types[d.kind]||0)+1;
  let body='<p>Файлов на анализ: <b>'+files.length+'</b> ('+Object.entries(types).map(([k,v])=>esc(k)+' — '+v).join(", ")+')'+(sheetsTotal?' · листов: '+(files.some(d=>!sheetCache.get(String(d.id))&&!d.pages)?'не меньше ':'')+sheetsTotal:'')+'</p>'+
   '<p class="muted">В КМД программа сама различает листы: из монтажных — оси, координаты и марки; из сборочных — отметки низа и верха, длины и количество марок (что определено — видно в журнале, «Листы»). Из КМ — схемы и профили. Без интернета.</p>';
  if(running("analyze"))body+=wait("Разбираем PDF…")+stopBar("analyze");
  else body+='<div class="ir-ms-row"><button class="primary" data-ms-analyze '+(busy||!canEdit||!files.length||missing?'disabled':'')+'>'+(anaIds()?'Анализировать выбранные ('+anaIds().length+' из '+pdfs.filter(readable).length+')':view?'Анализировать заново':'Анализировать')+'</button>'+
   (missing?'<span class="ir-ms-hint">Укажите тип для всех чертежей на странице «Чертежи»</span>':'')+'</div>';
  if(view?.stopped&&!running("analyze")){const st=view.stopped;
   body+='<div class="ir-ms-card warn"><b>Анализ остановлен</b><p>Прочитано листов: <b>'+view.sheets+'</b> — сохранено. Остановлен на файле '+st.file+' из '+st.files+' («'+esc(st.name)+'»)'+
    (st.at?', '+esc(new Date(st.at).toLocaleString("ru-RU")):'')+'. «Продолжить анализ» дочитает остальные листы с места остановки; можно и перейти дальше с тем, что прочитано.</p>'+
    '<div class="ir-ms-row"><button class="primary" data-ms-resume '+(busy||!canEdit?'disabled':'')+'>Продолжить анализ</button></div></div>'}
  if(view&&!running("analyze")){
   const types2={};for(const f of view.journal?.files||[])types2[f.type]=(types2[f.type]||0)+1;
   if(view.outdated)body+='<div class="ir-ms-card warn"><b>Анализ сделан старой версией правил</b><p>Программа обновилась и читает чертежи лучше. Нажмите «Анализировать все PDF» ещё раз — иначе на монтажную схему пойдёт старый результат.</p></div>';
   body+='<div class="ir-ms-card ok"><b>Последний анализ</b><p>Файлов: <b>'+view.files+'</b> ('+Object.entries(types2).map(([k,v])=>esc(k)+' — '+v).join(", ")+') · листов: '+view.sheets+
    ' · схем: <b>'+view.schemesFound+'</b>, элементов: '+view.elementsFound+' · марок с чертежей: '+(view.journal?.catalog||[]).filter(c=>c.sources?.some(x=>!/монтажная схема/.test(x))).length+'</p>'+
    (view.failed?.length?'<details class="ir-ms-skipped"><summary>Не разобрано файлов: '+view.failed.length+'</summary><ul>'+view.failed.map(f=>'<li>'+esc(f.name)+' — '+esc(f.error)+'</li>').join("")+'</ul></details>':'')+'</div>'+
    '<div class="ir-ms-next"><button class="primary" data-ms-go="claude">Далее: обработка Claude →</button></div>'+sheetsBlock()
  }
  return'<div class="ir-ms-page">'+body+'</div>'
 }

 // ---- Claude. After an error the finished batches are kept: a new run continues unless a restart is asked for.
 async function processAI(restart=false,finish=false){
  const comment=aiNote===null?(view?.comment||""):aiNote;
  await run("ai",async()=>{try{view=await (irProject.ai?.invoke?invoke("ai-montage:process",{objectId:id,draftId:view.draftId,restart:restart===true,finish:finish===true,comment}):montage.process(id,view.draftId,restart===true));aiNote=null}finally{if(!view?.ai||view.ai.status!=="done")view=await montage.latest(id)}syncHeights()})
 }
 // What Claude should pay attention to — sent with every request of the run and kept with the analysis.
 const noteBox=()=>'<label class="ir-ms-note"><b>Комментарий для Claude</b> — на что обратить внимание при обработке'+
  '<textarea data-ms-ai-note rows="3" '+(busy||!canEdit?'disabled':'')+' placeholder="Например: «колонны К1 стоят на отметке +0.150», «связи СВ1 только в осях 3–4», «лестницу и площадки не ставить», «марки на листе 5 читать по спецификации»">'+esc(aiNote===null?(view?.comment||""):aiNote)+'</textarea></label>';
 function claudePage(){
  const ai=view?.ai;let body="";
  if(!view)body='<p class="muted">Сначала выполните анализ.</p>';
  else if(running("ai"))body=wait("Claude изучает листы, разрезы и отметки…")+stopBar("ai");
  else if(ai?.status==="done"){
   body=(ai.source==="knowledge"?'<div class="ir-ms-card ok"><b>Комплект уже знаком — взят из базы знаний</b><p>'+esc((view.knowledge||[]).map(k=>"«"+(k.title||k.id)+"» ("+k.origin+(k.source?", "+k.source:"")+")").join("; "))+'. Запрос к Claude не нужен; «Обработать через Claude» — если хотите прочитать заново.</p></div>':'')+
    '<div class="ir-ms-card ok"><p>'+esc(ai.summary||"Готово.")+'</p><small>'+esc(ai.model)+' · запросов '+ai.batches+' · марок прочитано '+ai.marks+'</small>'+learnedLine(view)+(view.comment?'<p><small>С вашим комментарием: «'+esc(view.comment)+'»</small></p>':'')+'</div><ul class="ir-ms-list">'+view.plan.schemes.map(s=>
    '<li><b>'+sheetLabel(s)+' · '+esc(s.title)+'</b> — '+(s.place?'ставим, отметки '+mm(s.z0_mm)+' … '+mm(s.z1_mm)+' мм':'не ставим')+(s.reason?'<small>'+esc(s.reason)+'</small>':'')+'</li>').join("")+'</ul>'+noteBox()+
    (ai.source==="knowledge"?(loadPending(),pend&&pend.fresh.length?pendingBox()+'<div class="ir-ms-row"><button class="primary" data-ms-ai '+(busy||!canEdit?'disabled':'')+'>Обработать новые листы ('+pend.fresh.length+')</button></div>':''):'')+
    '<div class="ir-ms-next"><button class="link" data-ms-ai-restart '+(busy?'disabled':'')+'>Обработать заново</button><button class="primary" data-ms-go="place">Далее: монтажная схема →</button></div>'
  }else if(ai?.status==="skipped")body='<div class="ir-ms-card warn"><b>Листы через Claude не обработаны</b><p>'+(ai.error?esc(ai.error)+' ':'')+'Расставлено без ИИ.'+(ai.partial?' Готовые ответы сохранены (запросов: '+ai.partial+') — «Продолжить» отправит только остальные листы.':'')+'</p></div><div class="ir-ms-row">'+(engine?.installed?'<button class="primary" data-ms-ai '+(busy||!canEdit?'disabled':'')+'>'+(ai.partial?'Продолжить (готово запросов: '+ai.partial+')':'Обработать через Claude')+'</button>':'')+'<button '+(engine?.installed?'':'class="primary" ')+'data-ms-go="place">Далее: монтажная схема →</button></div>';
  else{
   const noKey=!engine?.installed;
   body=(ai?.status==="stopped"?'<div class="ir-ms-card warn"><b>Обработка остановлена</b><p>Готовые ответы Claude сохранены (запросов: '+(ai.partial||0)+'). «Продолжить» отправит только остальные листы, кроме не изменившихся с прошлого анализа — их ответы берутся оттуда. «Расставить по готовым ответам» — без запросов к Claude.</p></div>':
    ai?.status==="failed"?(error?'':'<p class="ir-ms-error">'+esc(ai.error)+'</p>')+'<p>'+(ai.partial?'Готовые ответы Claude сохранены (запросов: '+ai.partial+'). «Продолжить» отправит только остальные листы.':'')+' Схема не изменена.</p>':
    ai?.status==="running"?'<div class="ir-ms-card warn"><b>Обработка прервана</b><p>Программа была закрыта во время обработки. Готовые ответы сохранены (запросов: '+(ai.partial||0)+') — «Продолжить» отправит только остальные листы.</p></div>':
    noKey?'<p>Claude не подключён. Укажите API-ключ в настройках или войдите в программу (профиль → «Войти») — тогда листы обработает Claude администратора. Можно продолжить без ИИ.</p>':(engine?.provider==="admin"?'<p class="ir-ms-note">На этом компьютере Claude не подключён: листы уйдут администратору, его программа обработает их своим Claude и вернёт ответ. Если программа администратора закрыта, обработка подождёт.</p>':'')+'<p>Claude посмотрит монтажные схемы, сборочные чертежи и таблицы: решит, какие схемы ставить, уточнит типы элементов и отметки, прочитает профили, длины и количество марок. Запускается только по кнопке.</p>')+
    (noKey?'':(loadPending(),pendingBox())+noteBox())+'<div class="ir-ms-row">'+(noKey?'<button data-ms-settings>Настроить Claude</button>':pend&&pend.answered?(pend.fresh.length?'<button class="primary" data-ms-ai '+(busy||!canEdit?'disabled':'')+'>'+(aiCut()?'Продолжить (осталось листов: ':'Обработать новые листы (')+pend.fresh.length+')</button>':'')+
     '<button '+(pend.fresh.length?'':'class="primary" ')+'data-ms-ai-finish '+(busy||!canEdit?'disabled':'')+'>Расставить по готовым ответам</button>':'<button class="primary" data-ms-ai '+(busy||!canEdit?'disabled':'')+'>'+(aiCut()&&ai.partial?'Продолжить (готово запросов: '+ai.partial+')':ai?.status==="stopped"?'Продолжить':ai?.status==="failed"?'Повторить':engine?.provider==="claude-code"?'Обработать через Claude Code (подписка)':'Обработать через Claude')+'</button>')+
    // (готовые ответы — сразу в расстановку, без запросов: инженер 08.12.2026 «не дает к расстановке пройти?», «все токены сожрет»)
    (!(pend&&pend.answered)&&aiCut()&&ai.partial?'<button data-ms-ai-finish '+(busy||!canEdit?'disabled':'')+'>Расставить по готовым ответам</button>':'')+
    '<button data-ms-skip '+(busy||!canEdit?'disabled':'')+'>Продолжить без ИИ</button>'+
    (!noKey&&pend&&pend.answered?'<button class="link" data-ms-ai-restart '+(busy||!canEdit?'disabled':'')+'>Обработать все заново ('+pend.total+')</button>':aiCut()&&ai.partial&&!noKey?'<button class="link" data-ms-ai-restart '+(busy||!canEdit?'disabled':'')+'>Начать заново</button>':'')+'</div>'
  }
  return'<div class="ir-ms-page">'+body+'</div>'
 }

 // ---- Placement.
 async function preview(){
  try{view=await montage.preview(id,view.draftId,heights);syncHeights()}catch(e){error=(typeof irErrText==="function"?irErrText(e):String(e.message||e))}
  render()
 }
 function skippedHtml(list,count){
  if(!count)return"";
  return'<details class="ir-ms-skipped"><summary>Не расставлено: '+count+'</summary><ul>'+(list||[]).map(s=>'<li>'+esc(s.mark)+' · лист '+s.page+(s.file?' ('+esc(s.file)+')':'')+' — '+esc(s.reason)+'</li>').join("")+'</ul></details>'
 }
 // Clearing goes through the generic AI channel (installer 1.8.1 and later).
 const clearButton=()=>irProject.ai?.invoke?'<button class="link" data-ms-clear '+(busy||!canEdit||locked?'disabled':'')+'>Очистить монтажную схему</button>':"";
 async function clearScheme(){
  if(!await irConfirm("Удалить все элементы монтажной схемы? Сетка осей останется. Копия сохранится — её можно вернуть на странице монтажной схемы."))return;
  await run("clear",async()=>{const r=await irProject.ai.invoke("ai-montage:clear-scheme",{objectId:id});alert("Удалено элементов: "+r.removed)})
 }
 // The journal of edits: everything the engineer edits and places on the scheme page goes there by itself (with a
 // comment by «В журнал»); a kind given to a mark becomes the rule of the set. Sent to GitHub every hour by itself, or
 // now with the button.
 let edits=null;
 async function loadEdits(){
  if(!irProject.ai?.invoke||edits?.loading)return;
  edits={loading:true};
  try{edits=await irProject.ai.invoke("ai-montage:journal-list",{objectId:id,limit:300})}catch(e){edits={error:(typeof irErrText==="function"?irErrText(e):String(e.message||e))}}
  if(alive())render()
 }
 async function sendEdits(){
  await run("send",async()=>{const r=await irProject.ai.invoke("ai-montage:journal-send",{});edits=null;alert(r.sent?"Отправлено файлов: "+r.sent:"Новых записей нет — всё уже отправлено")})
 }
 function editsCard(){
  if(!irProject.ai?.invoke)return"";
  if(!edits){setTimeout(loadEdits,0);return""}
  if(edits.loading)return"";
  if(edits.error)return'<div class="ir-ms-card"><p class="muted">'+esc(edits.error)+'</p></div>';
  const g=edits.github||{},last=g.last?.at?new Date(g.last.at).toLocaleString("ru-RU"):"ещё не отправлялся";
  const rows=(edits.entries||[]).map(e=>'<tr><td>'+esc(new Date(e.at).toLocaleString("ru-RU"))+'</td><td><b>'+esc(e.element?.mark||(e.grid?"Сетка":""))+'</b></td><td>'+esc(e.text)+'</td><td>'+esc(e.rule?"Вид «"+e.rule.typeName+"» для марки "+e.rule.mark+" в комплекте "+e.rule.project:e.grid||e.changes?.some(k=>k!=="added"&&k!=="deleted")?"Claude — при следующем анализе этих чертежей":e.changes?.includes("added")?"Claude — пропущенный элемент":e.changes?.includes("deleted")?"Claude — лишний элемент":"")+'</td><td>'+esc(e.comment||"")+'</td></tr>');
  return'<div class="ir-ms-card"><p><b>Журнал правок</b> · записей по объекту: <b>'+edits.count+'</b> (всего '+edits.total+')</p>'+
   '<p class="muted">Всё, что вы правите и расставляете на монтажной схеме, записывается сюда само: что поставила программа и что стало. Вид, заданный марке, сразу становится правилом этого комплекта; остальное учитывается при следующем анализе тех же чертежей и разбирается в правила программы. Комментарий к элементу — кнопкой «В журнал» у элемента. Журнал уходит на GitHub сам каждый час'+(g.hasToken?'':' — когда в настройках ИИ указан ключ GitHub')+'. Последняя отправка: '+esc(last)+(g.lastError?' · <span class="bad">'+esc(g.lastError)+'</span>':'')+'.</p>'+
   (rows.length?table(["Когда","Марка","Что изменено","Куда пошло","Комментарий"],rows):'')+
   '<div class="ir-ms-row"><button data-ms-edits-send '+(busy||!g.hasToken?'disabled':'')+'>Отправить журнал сейчас</button></div></div>'
 }
 // The journal of fixes: what Claude changed by the engineers' messages from the chat (knowledge/chat/journal.json of
 // the update) — the message, the answer, the rules it went into.
 let fixes=null;
 async function loadFixes(){
  if(!irProject.ai?.invoke||fixes?.loading)return;
  fixes={loading:true};
  try{fixes=await irProject.ai.invoke("ai-montage:chat-journal",{})}catch(e){fixes={entries:[],error:(typeof irErrText==="function"?irErrText(e):String(e.message||e))}}
  if(alive())render()
 }
 function fixesCard(){
  if(!irProject.ai?.invoke)return"";
  if(!fixes){setTimeout(loadFixes,0);return""}
  if(fixes.loading||fixes.error&&/No handler|не зарегистр/i.test(fixes.error))return"";
  const rows=(fixes.entries||[]).map(e=>'<tr><td>'+esc(e.at?new Date(e.at).toLocaleString("ru-RU"):"")+'</td><td>'+esc(e.version||"")+'</td><td>'+esc(e.question||"")+
   (e.element?'<small>'+esc(e.element)+'</small>':'')+'</td><td>'+esc(e.text||"")+'</td><td>'+esc((e.rules||[]).join("; "))+'</td></tr>');
  return'<div class="ir-ms-card"><p><b>Исправления Claude по сообщениям из чата</b> · записей: <b>'+rows.length+'</b></p>'+
   '<p class="muted">Напишите в чат (значок чата на монтажной схеме), что не так, — Claude исправит программу, а запись появится здесь с обновлением.</p>'+
   (rows.length?table(["Когда","Обновление","Сообщение","Что сделано","Правило"],rows):'')+'</div>'
 }
 // The result of «Расставить» in tabs (the engineer, 04.12.2026, of the window of tiles and lists: «в этой каше ничего не
 // пойму», he chose «Вариант 3. Вкладки … прям скриншоты (фото) показывай где и что не так … указывай прям лист какой»):
 // a strip of three figures, then one table at a time; a remark opens to its facts and the place cut from its sheet,
 // ringed in red (ai-montage:sheet-crop). Marks of one family with the same figures go on one row: «П25 (−1, −2)».
 let resTab="",resOpen="";const crops=new Map();
 const pairUp=(list,sig)=>{const out=[],by=new Map();
  for(const x of list){const m=/^(.+?)-(\d{1,3})$/u.exec(String(x.mark||"")),k=m?m[1]+"|"+sig(x):null;
   if(k&&by.has(k)){const g=by.get(k);g.subs.push(m[2]);g.items.push(x);continue}
   const g={...x,subs:m?[m[2]]:[],base:m?m[1]:String(x.mark||""),items:[x]};if(k)by.set(k,g);out.push(g)}
  return out.map(g=>({...g,label:g.subs.length>1?g.base+" (−"+g.subs.join(", −")+")":String(g.mark||"")}))};
 const cropKey=(r,whole)=>r.doc+"|"+r.pdf+"|"+(whole||!r.at?"w":r.at.x0+","+r.at.y0+","+r.at.x1+","+r.at.y1);
 function wantCrops(refs){
  for(const r of(refs||[]).slice(0,1))for(const whole of r.at?[false,true]:[true]){const k=cropKey(r,whole);if(crops.has(k))continue;crops.set(k,{loading:true});
   invoke("ai-montage:sheet-crop",{objectId:Number(id),documentId:r.doc,page:r.pdf,at:whole?null:r.at,w:r.w,h:r.h,whole:whole&&!r.at?true:whole}).then(v=>{crops.set(k,v);if(alive())render()},e=>{crops.set(k,{error:(typeof irErrText==="function"?irErrText(e):String(e.message||e))});if(alive())render()})}
 }
 function shot(r,whole,cap){
  const c=crops.get(cropKey(r,whole))||{loading:true},ring=whole&&r.at&&r.w&&r.h?{left:r.at.x0/r.w,top:r.at.y0/r.h,width:(r.at.x1-r.at.x0)/r.w,height:(r.at.y1-r.at.y0)/r.h}:c.ring;
  const pct=v=>(v*100).toFixed(2)+"%";
  return'<figure class="ir-res-shot'+(whole?' whole':'')+'"><div class="ir-res-ph">'+(c.dataUrl?'<img src="'+c.dataUrl+'" alt="">'+(ring?'<span class="ir-res-ring" style="left:'+pct(ring.left)+';top:'+pct(ring.top)+';width:'+pct(Math.max(ring.width,0.01))+';height:'+pct(Math.max(ring.height,0.006))+'"></span>':''):'<span class="muted">'+(c.error?esc(c.error):'Вырезаем с листа…')+'</span>')+'</div><figcaption>'+esc(cap)+'</figcaption></figure>'
 }
 function resRow(key,mark,what,refs,facts,extra=""){
  const open=resOpen===key,r=(refs||[])[0];if(open)wantCrops(refs);
  const sheets=(refs||[]).map(x=>x.sheet).filter((v,i,a)=>v&&a.indexOf(v)===i).join(", ");
  return'<div class="ir-res-row'+(open?' open':'')+'"><div class="ir-res-head" data-res-row="'+esc(key)+'"><b>'+esc(mark)+'</b><span>'+esc(what)+'</span><span class="ir-res-sheet">'+esc(sheets||"—")+'</span><span class="ir-res-arr">'+(open?'▴':'▾')+'</span></div>'+
   (open?'<div class="ir-res-body"><dl class="ir-res-facts">'+facts.map(([k,v])=>'<dt>'+esc(k)+'</dt><dd>'+esc(v)+'</dd>').join("")+(sheets?'<dt>Лист</dt><dd>'+esc(sheets)+(r?.file&&r.file!==sheets?'<small> · '+esc(r.file)+'</small>':'')+'</dd>':'')+
    (r?'<div class="ir-ms-row"><button data-res-sheet="'+esc(r.doc)+'">Открыть чертёж</button>'+extra+'</div>':'')+'</dl>'+
    (r?'<div class="ir-res-shots">'+(r.at?shot(r,false,"Таблица «Требуется изготовить» на листе: "+mark):'')+shot(r,true,r.at?"Где эта таблица на листе":"Лист "+r.sheet)+'</div>':'<p class="muted">Лист, где написана эта марка, в разобранных чертежах не найден.</p>')+'</div>':'')+'</div>'
 }
 function resultTabs(placed){
  const qd=pairUp(placed.qtyDiffs||[],d=>d.register+"/"+d.placed+"/"+(d.sheet||"")),
   nr=pairUp(placed.notInRegisterList||(placed.notInRegisterMarks||[]).map(m=>({mark:m})),()=>""),
   rm=pairUp(placed.registerMissing||[],m=>m.qty+"|"+m.work),
   skAll=(placed.skipped||[]).filter(x=>!x.register),sk=[...new Map(skAll.map(x=>[x.mark+"|"+x.reason,x])).values()],
   works=placed.byWork||[],onScheme=works.reduce((a,w)=>a+(w.count||0),0);
  const ra=placed.registerAll||[],raLeft=ra.filter(x=>x.qty>x.on||!x.qty&&!x.on);
  // Cards of reasons (the engineer, 07.12.2026, of the tabs: «в этом бардаке тоже ничего не понятно», he chose «3 вариант»
  // — cards): only what needs attention, one card per reason, the biggest open with its marks, the rest small with a figure;
  // a click on a card opens its list below. The same reason on many sheets is one card (the sheet in brackets is cut off,
  // the nested «(по ИР-… КМ1) л.42)» once broke the grouping). Hidden work types are folded out of the cards.
  const reasonOf=w=>String(w||"").replace(/\s*\(.*\)/u,"").trim();
  const C=[],gBy=new Map();
  for(const x of ra){if(x.hid||!x.why)continue;const left=Math.max(0,x.qty-x.on);const byKm=/ждёт монтажную схему/u.test(x.why)&&x.on>0;if(!left&&!byKm)continue;const k=reasonOf(x.why);
   if(!gBy.has(k))gBy.set(k,{key:"g:"+k,title:k,marks:[],q:0,tone:/вид работ не в этом анализе/u.test(k)?"mute":byKm&&!left?"warn":"bad"});const g=gBy.get(k);g.marks.push(x);g.q+=left}
  for(const g of gBy.values())C.push({...g,n:g.marks.length,chips:g.marks.map(x=>x.mark),hint:g.q?g.q+" шт. не на схеме":"на схеме по КМ, проверить"});
  if(qd.length)C.push({key:"q",title:"Штук не столько, сколько в ведомости",n:qd.length,tone:"warn",chips:qd.map(d=>d.label),hint:"больше или меньше, чем в вашей ведомости"});
  if(nr.length)C.push({key:"r",title:"Нет в ведомости",n:nr.length,tone:"warn",chips:nr.map(d=>d.label),hint:"марка на листе есть, в ведомости нет — не поставлено"});
  const sBy=new Map();for(const x of sk){const k=reasonOf(x.reason)||"без причины";if(!sBy.has(k))sBy.set(k,[]);sBy.get(k).push(x)}
  for(const[k,l]of sBy)C.push({key:"s:"+k,title:"Не расставлено: "+k,n:l.length,tone:"bad",chips:l.map(x=>x.mark),hint:"с листа прочитано, на схему не поставлено",list:l});
  const rank={bad:0,warn:1,mute:2};C.sort((x,y)=>rank[x.tone]-rank[y.tone]||y.n-x.n);
  const T=[["a"],["w"],...C.map(c=>[c.key])];
  if(!resTab||!T.some(t=>t[0]===resTab))resTab=(C[0]||{key:"a"}).key;
  const check=(placed.qtyDiffs||[]).length+(placed.missing||0),hidN=ra.filter(x=>x.hid).length;
  let pane="";
  if(resTab==="w")pane=works.map(w=>'<div class="ir-res-row"><div class="ir-res-head plain"><b>'+esc(w.name)+'</b>'+(w.code?'<small class="muted"> '+esc(w.code)+'</small>':'')+'<span></span><span class="ir-res-sheet">'+w.count+' на схеме</span><span></span></div></div>').join("")||'<p class="muted">Нет данных</p>';
  // His whole register (the engineer, 04.12.2026, «В ведомости 1000+ марок»): figures, then by work type each mark —
  // on the scheme of the register, and why the rest is not.
  if(resTab==="a"){const fmtN=n=>String(n).replace(/\B(?=(\d{3})+(?!\d))/gu," "),sum=(l,f)=>l.reduce((a,x)=>a+f(x),0),
    mk=n=>n+" "+(n%10===1&&n%100!==11?"марка":n%10>=2&&n%10<=4&&(n%100<12||n%100>14)?"марки":"марок");
   const byW=new Map();for(const x of ra){if(!byW.has(x.work))byW.set(x.work,[]);byW.get(x.work).push(x)}
   const why=new Map();for(const x of ra){const left=Math.max(0,x.qty-x.on);if(!left||!x.why)continue;const k=reasonOf(x.why);if(!why.has(k))why.set(k,{n:0,q:0});const w=why.get(k);w.n++;w.q+=left}
   const raVis=ra.filter(x=>!x.hid),raHid=ra.length-raVis.length,pos=n=>n+" "+(n%10===1&&n%100!==11?"позиция":n%10>=2&&n%10<=4&&(n%100<12||n%100>14)?"позиции":"позиций");
   // (the figures as «Ведомость марок» counts them — positions and pieces, the hidden work types apart: the engineer,
   // 05.12.2026, «почему в распознование пишет 1488, а в ведомости марок 1513» — 1488 were the positions not all on the
   // scheme, of all work types with the hidden ones, against the pieces of the shown ones)
   pane=ra.length?'<div class="ir-res-row"><div class="ir-res-head plain"><b>Ведомость</b><span>'+pos(ra.length)+', '+fmtN(sum(ra,x=>x.qty))+' шт.'+(raHid?' — все виды работ, со скрытыми':'')+'</span><span class="ir-res-sheet">на схеме '+fmtN(sum(ra,x=>Math.min(x.qty||x.on,x.on)))+' шт.</span><span></span></div></div>'+
    (raHid?'<div class="ir-res-row"><div class="ir-res-head plain"><b>Видно в «Ведомости марок»</b><span>'+pos(raVis.length)+', '+fmtN(sum(raVis,x=>x.qty))+' шт. — без скрытых видов работ ('+pos(raHid)+' в скрытых)</span><span class="ir-res-sheet">на схеме '+fmtN(sum(raVis,x=>Math.min(x.qty||x.on,x.on)))+' шт.</span><span></span></div></div>':'')+
    '<div class="ir-res-row"><div class="ir-res-head plain"><b>Не все на схеме</b><span>'+pos(raLeft.length)+', '+fmtN(sum(raLeft,x=>Math.max(0,x.qty-x.on)))+' шт. — почему:</span><span class="ir-res-sheet"></span><span></span></div></div>'+
    [...why].sort((a,b)=>b[1].q-a[1].q).map(([k,w])=>'<div class="ir-res-row"><div class="ir-res-head plain"><b>'+fmtN(w.q)+' шт.</b><span>'+esc(k)+'</span><span class="ir-res-sheet">'+mk(w.n)+'</span><span></span></div></div>').join("")+
    [...byW].map(([w,l],i)=>{const key="a"+i,open=resOpen===key,on=sum(l,x=>Math.min(x.qty||x.on,x.on)),q=sum(l,x=>x.qty);
     return'<div class="ir-res-row'+(open?' open':'')+'"><div class="ir-res-head wide" data-res-row="'+key+'"><b>'+esc(w||"без вида работ")+' <small>'+mk(l.length)+'</small></b><span class="ir-res-sheet">на схеме '+fmtN(on)+' из '+fmtN(q)+' шт.</span><span class="ir-res-arr">'+(open?'▴':'▾')+'</span></div>'+
      (open?'<div class="ir-res-body"><table class="ir-res-reg"><tr><th>Марка</th><th>Ведомость</th><th>На схеме</th><th>Почему нет / примечание</th></tr>'+[...l].sort((a,b)=>(b.qty-b.on>0)-(a.qty-a.on>0)).map(x=>'<tr'+(x.qty>x.on?' class="left"':'')+'><td>'+esc(x.mark)+'</td><td>'+fmtN(x.qty)+'</td><td>'+fmtN(x.on)+'</td><td>'+esc(x.why)+'</td></tr>').join("")+'</table></div>':'')+'</div>'}).join(""):'<p class="muted">Ведомость пуста.</p>'}
  if(resTab==="q")pane=qd.map((d,i)=>{const more=d.placed-d.register;return resRow("q"+i,d.label,"на схеме "+d.placed+", в ведомости "+d.register+(d.sheet?", на листе "+d.sheet:""),d.refs,
   [["Что не так",more>0?"На схеме больше, чем в вашей ведомости: лишних "+more*d.items.length+" шт.":"На схеме меньше, чем в вашей ведомости: не хватает "+(-more)*d.items.length+" шт."],["Ваша ведомость",d.register+" шт."+(d.items.length>1?" каждой":"")],["На схеме",d.placed+" шт."+(d.items.length>1?" каждой":"")],...(d.sheet?[["На листе «Требуется изготовить»",d.sheet+" шт."]]:[]),...(d.work?[["Вид работ",d.work]]:[])])}).join("");
  if(resTab==="r")pane=nr.map((d,i)=>resRow("r"+i,d.label,"есть на листе, нет в вашей ведомости — не расставлено",d.refs,[["Что не так","Марки нет в вашей ведомости марок. Ведомость задана вами и не меняется, поэтому элемент не поставлен."],["Что сделать","Добавьте строку марки в ведомость, и при следующей расстановке он встанет."]])).join("");
  if(resTab==="d")pane=rm.map((m,i)=>resRow("d"+i,m.label,"в ведомости "+(m.qty?m.qty+" шт.":"есть")+", на чертежах не найдено",[],[["Что не так","В вашей ведомости марка есть, а на разобранных листах её не нашли: лист ещё не выпущен или не загружен в «Чертежи»."],...(m.work?[["Вид работ",m.work]]:[])])).join("");
  if(resTab==="s")pane=sk.map((x,i)=>resRow("s"+i,x.mark,x.reason,x.ref?[x.ref]:[],[["Почему",x.reason]])).join("");
  const cur=C.find(c=>c.key===resTab);
  if(cur&&cur.key.startsWith("g:"))pane='<table class="ir-res-reg"><tr><th>Марка</th><th>Вид работ</th><th>Ведомость</th><th>На схеме</th><th>Примечание</th></tr>'+cur.marks.map(x=>'<tr'+(x.qty>x.on?' class="left"':'')+'><td>'+esc(x.mark)+'</td><td>'+esc(x.work)+'</td><td>'+x.qty+'</td><td>'+x.on+'</td><td>'+esc(x.why)+'</td></tr>').join("")+'</table>';
  if(cur&&cur.key.startsWith("s:"))pane=cur.list.map((x,i)=>resRow("s"+i,x.mark,x.reason,x.ref?[x.ref]:[],[["Почему",x.reason]])).join("");
  if(!pane)pane='<p class="muted">Замечаний нет.</p>';
  const chipsOf=c=>{const l=[...new Set(c.chips)];return l.slice(0,14).map(m=>'<span class="ir-rc-chip">'+esc(m)+'</span>').join("")+(l.length>14?'<span class="ir-rc-chip more">ещё '+(l.length-14)+'</span>':'')};
  const big=C.find(c=>c.key===resTab),rest=C.filter(c=>c!==big);
  const card=c=>'<button class="ir-rc-card '+c.tone+'" data-res-tab="'+esc(c.key)+'"><b>'+c.n+'</b><span class="t">'+esc(c.title)+'</span><span class="h">'+esc(c.hint)+'</span><span class="a">Все '+c.n+' ▸</span></button>';
  return'<div class="ir-res"><div class="ir-res-sum"><span><b>'+onScheme+'</b> на схеме</span>'+(check?'<span class="warn"><b>'+check+'</b> проверить</span>':'')+
   '<small>новых '+placed.created+' · обновлено '+(placed.updated||0)+(placed.same!=null?' · без изменений '+placed.same:'')+(placed.keptEdited?' · ваших правок сохранено '+placed.keptEdited:'')+(placed.removed?' · удалено прежних '+placed.removed:'')+(placed.noAnswer?' · КМД оставлено как было '+placed.kmdKept+' — Claude листы не прочитал':'')+'</small></div>'+
   '<div class="ir-rc-grid">'+(big?'<div class="ir-rc-big '+big.tone+'"><div class="ir-rc-top"><span class="t">'+esc(big.title)+'</span><b>'+big.n+'</b></div><p>'+esc(big.hint)+'</p><div class="ir-rc-chips">'+chipsOf(big)+'</div></div>':'')+rest.map(card).join("")+'</div>'+
   (C.length?'':'<p class="muted">Замечаний нет — всё по ведомости на схеме.</p>')+
   '<div class="ir-rc-links"><button class="ir-res-tab'+(resTab==="a"?' on':'')+'" data-res-tab="a">Вся ведомость · '+ra.length+'</button><button class="ir-res-tab'+(resTab==="w"?' on':'')+'" data-res-tab="w">Виды работ · '+works.length+'</button>'+(hidN?'<span class="muted">скрытые виды работ ('+hidN+' '+(hidN%10===1&&hidN%100!==11?'позиция':hidN%10>=2&&hidN%10<=4&&(hidN%100<12||hidN%100>14)?'позиции':'позиций')+') свёрнуты — в карточках их нет</span>':'')+'</div>'+
   '<div class="ir-res-pane">'+(big||resTab==="a"||resTab==="w"?pane:'')+'</div>'+(placed.missing?'<p class="muted">Нет в новом анализе: <b>'+placed.missing+'</b> — оставлены на схеме бледными. Если такой конструкции нет, уберите их на схеме кнопкой «Убрать «нет в анализе»».</p>':'')+'</div>'
 }
 function placePage(){
  const placed=view?.placed,plan=view?.plan;let body="";
  if(!view)body='<p class="muted">Сначала выполните анализ.</p>';
  else if(!aiDone())body='<p class="muted">Сначала обработайте листы через Claude или выберите «Продолжить без ИИ» на странице «Обработка Claude».</p>';
  else if(busy==="place")body=wait("Сверяем элементы со схемой: меняются только новые и изменившиеся…");
  else if(placed){
   const gridText={created:"сетка осей создана",replaced:"сетка осей заменена",kept:"ваша сетка осей сохранена (она главная), элементы привязаны по названиям осей"}[placed.gridMode]||"";
   // The result in short lines and figures (the engineer, 13.11.2026, of the one paragraph before: «тут такая каша,
   // ничего не понятно»): tiles of the figures, a line each for the rest, the long lists folded under a click.
   const tile=(n,t,hint)=>'<div class="ir-ms-tile"'+(hint?' title="'+esc(hint)+'"':'')+'><b>'+n+'</b><span>'+esc(t)+'</span></div>';
   const ST={confirmed:"подтверждено",computed:"вычислено",partial:"частично",ambiguous:"неоднозначно",conflict:"конфликт",not_found:"нет в анализе"};
   const fold=(title,inner)=>'<details class="ir-ms-fold"><summary>'+title+'</summary>'+inner+'</details>';
   const qd=placed.qtyDiffs||[],mc=placed.marksCreatedList||[];
   body='<div class="ir-ms-card ok"><p class="ir-ms-head">Расстановка выполнена</p>'+resultTabs(placed)+
    (gridText?'<p class="muted">Оси: '+esc(gridText)+'</p>':'')+
    (placed.marksCreated?'<p class="muted">Новые строки ведомости: <b>'+placed.marksCreated+'</b> — только в видах работ, где своей ведомости у вас ещё не было.</p>'+(mc.length?fold('Какие марки добавлены',table(["Марка","Название","Вид работ","Шт."],mc.map(m=>'<tr><td>'+esc(m.mark)+'</td><td>'+esc(m.name)+'</td><td>'+esc(m.work)+'</td><td>'+(m.qty||"")+'</td></tr>'))):''):'')+
    (placed.gridDiffs?.length?'<p class="ir-ms-error">Ваша сетка осей отличается от PDF: '+placed.gridDiffs.length+'</p>'+fold('Показать',esc(placed.gridDiffs.join('; '))):'')+'</div>'+
    '<div class="ir-ms-row"><button class="primary" data-ms-open>Открыть монтажную схему</button><button data-ms-placeit '+(busy||!plan?.ready||!canEdit||locked?'disabled':'')+'>Расставить заново</button><button data-ms-undo '+(busy||!canEdit||locked?'disabled':'')+'>Отменить расстановку</button>'+clearButton()+'</div>'+editsCard()
  }else{
   const g=plan.grid;
   body=(g?'<p class="ir-ms-result">Оси '+esc(g.axes_x.join(", "))+' · '+mm(g.span_x_mm)+' мм; оси '+esc(g.axes_y.join(", "))+' · '+mm(g.span_y_mm)+' мм</p>':'')+
    '<div class="ir-ms-scroll"><table class="ir-ms-table"><thead><tr><th></th><th>Схема</th><th>Низ, мм</th><th>Верх, мм</th></tr></thead><tbody>'+
    plan.schemes.map(s=>{const h=heights[s.key]||{};return'<tr><td><input type="checkbox" data-ms-place="'+esc(s.key)+'" '+(h.place?'checked':'')+' '+(s.count?'':'disabled')+'></td>'+
     '<td>'+sheetLabel(s)+' · '+esc(s.title)+'<small>'+s.count+' элементов'+(s.reason&&!s.place?' · '+esc(s.reason):'')+'</small></td>'+
     '<td><input type="number" step="1" data-ms-z0="'+esc(s.key)+'" value="'+esc(h.z0_mm)+'" '+(h.place?'':'disabled')+'></td>'+
     '<td><input type="number" step="1" data-ms-z1="'+esc(s.key)+'" value="'+esc(h.z1_mm)+'" '+(h.place?'':'disabled')+'></td></tr>'}).join("")+'</tbody></table></div>'+
    (plan.problems.length?'<ul class="ir-ms-problems">'+plan.problems.map(p=>'<li>'+esc(p)+'</li>').join("")+'</ul>':'')+
    '<p class="ir-ms-result">Элементов по чертежам: <b>'+plan.elements+'</b>'+Object.entries(plan.groups).map(([k,v])=>' · '+esc(k)+' '+v).join("")+'</p>'+
    '<p class="muted">Программа сверит их со схемой: новые добавит, изменит только те, у которых по чертежам изменились координаты, отметки или узлы, одинаковые не трогает (статус монтажа сохраняется), исчезнувшие марки удаляются. Элементы, добавленные вручную, не трогаются. Марок, которых нет в ведомости, программа добавит её сама (вид работ «Монтаж металлоконструкций (из PDF)»), сетку осей — тоже, если её нет.</p>'+
    '<div class="ir-ms-row"><button class="primary big" data-ms-placeit '+(busy||!plan.ready||!canEdit||locked?'disabled':'')+'>Расставить на монтажной схеме</button><button data-ms-undo '+(busy||!canEdit||locked?'disabled':'')+' title="Отменить последнюю расстановку объекта, из какого бы анализа она ни была">Отменить последнюю расстановку</button>'+clearButton()+'</div>'+
    skippedHtml(plan.skipped,plan.skippedCount)
  }
  if(locked)body='<div class="ir-ms-card warn"><b>🔒 Схема запрещена к редактированию</b><p>'+(locked.data?.by?esc(locked.data.by)+'. ':'')+'Расстановка, её отмена и очистка не выполняются, пока запрет не снимут кнопкой «Разрешить редактирование» на схеме.</p></div>'+body;
  return'<div class="ir-ms-page">'+body+'</div>'
 }

 // ---- Journal: everything found by the analysis, Claude and the placement.
 const cell=v=>v===null||v===undefined||v===""?'<span class="muted">—</span>':esc(typeof v==="number"?mm(v):v);
 const table=(head,rows)=>'<div class="ir-ms-scroll"><table class="ir-ms-table ir-ms-log"><thead><tr>'+head.map(h=>'<th>'+esc(h)+'</th>').join("")+'</tr></thead><tbody>'+
  (rows.length?rows.join(""):'<tr><td colspan="'+head.length+'" class="muted">Нет данных</td></tr>')+'</tbody></table></div>';
 const block=(key,title,count,body)=>'<details data-ms-journal="'+key+'" '+(openJournal.has(key)?'open':'')+'><summary>'+esc(title)+(count!==null?' · '+count:'')+'</summary>'+body+'</details>';
 const matches=(...values)=>!filter||values.join(" ").toLowerCase().includes(filter.toLowerCase());
 // Teaching: "this mark (or every mark on these letters) is such a structure", for all objects or one project.
 function teachBlock(){
  const groups={};for(const t of stypes)(groups[t.groupName||t.group]=groups[t.groupName||t.group]||[]).push(t);
  const options='<option value="">— вид конструкции —</option>'+Object.entries(groups).map(([g,list])=>'<optgroup label="'+esc(g)+'">'+list.map(t=>'<option value="'+esc(t.key)+'" '+(t.key===teach.type?'selected':'')+'>'+esc(t.name)+'</option>').join("")+'</optgroup>').join("");
  const rows=knowledge.rules.map(r=>'<tr><td><b>'+esc(r.mark||r.prefix+"…")+'</b></td><td>'+esc(r.typeName)+'</td><td>'+esc(r.project||"подсказка для всех комплектов")+'</td><td><small>'+esc(r.note||"")+'</small></td><td><button type="button" class="ir-ms-link" data-teach-del="'+esc(r.id)+'">удалить</button></td></tr>');
  const notes=knowledge.notes.map(n=>'<li>'+esc(n.text)+' <button type="button" class="ir-ms-link" data-teach-del="'+esc(n.id)+'">удалить</button></li>');
  return'<p class="muted">Что вы укажете здесь, программа запомнит для всех объектов: при расстановке это важнее её собственных догадок, а Claude получает это в каждом запросе.</p>'+
   '<div class="ir-ms-teach"><input data-teach-mark placeholder="Марка (А20) или буквы (А)" value="'+esc(teach.mark)+'">'+
   '<label><input type="checkbox" data-teach-prefix '+(teach.prefix?'checked':'')+'> все марки на эти буквы</label>'+
   '<select data-teach-type>'+options+'</select>'+
   '<input data-teach-project placeholder="Комплект (шифр); пусто — этот комплект" value="'+esc(teach.project)+'">'+
   '<button type="button" class="primary" data-teach-save '+(canEdit?'':'disabled')+'>Запомнить</button></div>'+
   table(["Марка / буквы","Вид конструкции","Где действует","Примечание",""],rows)+
   '<div class="ir-ms-teach"><input data-teach-note placeholder="Заметка для Claude: например, «в проектах этого заказчика пояса стенки по 1490 мм»" value="'+esc(teach.note)+'">'+
   '<button type="button" data-teach-note-add '+(canEdit?'':'disabled')+'>Добавить заметку</button></div>'+(notes.length?'<ul class="ir-ms-events">'+notes.join("")+'</ul>':'')+typesBlock()
 }
 // New kinds of structures for the catalog: the engineer's own and those Claude met in the drawings.
 const GEOMETRY_NAME={column:"Стойка (вертикально)",beam:"Горизонтальный элемент",brace:"Наклонный элемент",plate:"Плоский (лист, площадка)"};
 function typesBlock(){
  const gopts=v=>(sgroups.length?sgroups:[{key:"other",label:"Прочее"}]).map(g=>'<option value="'+esc(g.key)+'" '+(g.key===v?'selected':'')+'>'+esc(g.label)+'</option>').join("");
  const geo=v=>Object.entries(GEOMETRY_NAME).map(([k,n])=>'<option value="'+k+'" '+(k===v?'selected':'')+'>'+n+'</option>').join("");
  const own=(knowledge.types||[]).map(t=>'<tr><td><b>'+esc(t.name)+'</b></td><td>'+esc(t.groupName||t.group)+'</td><td>'+esc(GEOMETRY_NAME[t.geometry]||t.geometry)+'</td><td>'+esc((t.marks||[]).join(", "))+'</td><td><small>'+esc((t.words||[]).join(", "))+(t.source&&t.source!=="инженер"?" · "+esc(t.source):"")+'</small></td><td><button type="button" class="ir-ms-link" data-teach-del="'+esc(t.key)+'">удалить</button></td></tr>');
  const offers=(view?.ai?.newTypes||[]).filter(o=>!(knowledge.types||[]).some(t=>t.name.toLowerCase()===String(o.name).toLowerCase()));
  return'<h4 style="margin:16px 0 6px">Виды конструкций</h4><p class="muted">Вида нет в справочнике (например, «Балка-стенка», «Опора под оборудование»)? Добавьте его: программа сразу будет так называть, группировать и рисовать такие элементы, Claude получит его в запросах, а с отправкой на GitHub он попадёт во встроенный справочник для всех компьютеров.</p>'+
   (offers.length?'<div class="ir-ms-card warn"><b>Claude предлагает новые виды</b>'+offers.map((o,i)=>'<p><b>'+esc(o.name)+'</b> — '+esc((sgroups.find(g=>g.key===o.group)||{}).label||o.group)+', '+esc(GEOMETRY_NAME[o.geometry]||o.geometry)+((o.marks||[]).length?', марки '+esc(o.marks.join(", ")):"")+(o.reason?'. <small>'+esc(o.reason)+'</small>':"")+' <button type="button" class="ir-ms-link" data-type-offer="'+i+'" '+(canEdit?'':'disabled')+'>Добавить в справочник</button></p>').join("")+'</div>':'')+
   '<div class="ir-ms-teach"><input data-nt-name placeholder="Наименование, напр. Балка-стенка" value="'+esc(newType.name)+'">'+
   '<select data-nt-group title="Группа на монтажной схеме">'+gopts(newType.group)+'</select><select data-nt-geometry title="Как ставится">'+geo(newType.geometry)+'</select>'+
   '<input data-nt-marks placeholder="Буквы марок через запятую (БСт)" value="'+esc(newType.marks)+'">'+
   '<input data-nt-words placeholder="Слова наименования через запятую (балка-стенк)" value="'+esc(newType.words)+'">'+
   '<button type="button" class="primary" data-nt-save '+(canEdit?'':'disabled')+'>Добавить вид</button></div>'+
   (own.length?table(["Вид","Группа схемы","Геометрия","Буквы марок","Слова наименования",""],own):'')
 }
 function journalPage(){
  if(!view?.journal)return'<div class="ir-ms-page">'+fixesCard()+editsCard()+'<p class="muted">Журнал анализа появится после анализа.</p></div>';
  const j=view.journal,ai=view.ai;
  const marks=j.catalog.filter(c=>matches(c.mark,c.doc,c.profile,(c.sources||[]).join(" ")));
  const elements=j.elements.filter(e=>matches(e.mark,e.group,e.profile,e.file));
  const files=j.files.map(f=>'<tr><td>'+esc(f.name)+'</td><td><b>'+esc(f.type)+'</b></td><td>'+f.pages+'</td><td>'+f.schemes+'</td><td>'+f.marks+'</td></tr>');
  const sheets=j.sheets.map(p=>'<tr><td>'+p.page+'</td><td>'+esc(p.file)+', стр. '+p.sheet+(p.stamp?'<small>'+esc(p.stamp)+'</small>':'')+'</td><td>'+esc(p.docType)+(p.docTypeBy?'<small>'+esc(p.docTypeBy)+'</small>':'')+'</td><td>'+esc(p.kind)+'</td><td>'+esc(p.name)+
   (p.schemes.length?'<small>'+esc(p.schemes.join("; "))+'</small>':'')+(p.sections?'<small>разрезы: '+p.sections+' марок с отметками</small>':'')+
   (p.noText?(p.ocr?'<small>Текст в кривых — прочитан OCR: '+p.ocr+' надп.; проверьте, лист также уйдёт Claude</small>':'<small class="ir-ms-error">Текст в кривых — локально не читается, лист прочитает только Claude</small>'):'')+
   // A reading that failed and lines over the reader's limit: told, not hidden (the engineer's rule).
   (p.ocrError?'<small class="ir-ms-error">OCR листа не удался: '+esc(p.ocrError)+'</small>':'')+(p.cut?'<small class="ir-ms-error">Лист прочитан не весь: линий больше 400 000, не прочитано путей '+p.cut+'</small>':'')+'</td><td>'+(p.views||"")+'</td>'+
   // The journal of the sheet: time, axes, marks, elements found and placed, errors, calibration of its plans.
   '<td>'+(p.ms?(p.ms/1000).toFixed(1)+' с':'')+'</td><td>'+(p.axes||'')+'</td><td>'+(p.marks||'')+'</td><td>'+(p.found||p.placed?(p.found||0)+' / '+(p.placed||0):'')+'</td>'+
   '<td>'+(p.errors?'<span class="ir-ms-error">'+p.errors+'</span>':'')+(p.warnings?'<small>замечаний '+p.warnings+'</small>':'')+'</td>'+
   '<td>'+(p.calibration?'<span class="'+(p.calibration.max_pct>2?'ir-ms-error':'')+'" title="Наибольшее расхождение пролёта между осями по чертежу (по масштабу) с написанным размером; пролётов: '+p.calibration.spans+'">'+p.calibration.max_mm+' мм ('+p.calibration.max_pct+'%)</span>':'')+'</td></tr>');
  // The check of the sheets (the engineer's hard rule of 02.11.2026): what each sheet shows and what of it got into the
  // program; after placement — the marks of the sheets no element carries; the node callouts and their sheets.
  const au=j.audit||null,KIND={mark:"марка",axis:"ось",dim:"размер",level:"отметка"};
  const pct=c=>c&&c.total?Math.round(c.used/c.total*100)+'% ('+c.used+' из '+c.total+')':'—';
  const auditBlock=au?block("audit","Сверка листов",au.after.length+au.nodesMissing,
   '<p class="muted">Каждая надпись листа проверена: попала ли она в то, что программа взяла с листа. Проверено листов '+au.checked+' из '+j.sheets.length+', надписей '+mm(au.texts)+
   '. Взято: марок '+pct(au.marks)+', осей '+pct(au.axes)+', размеров схем '+pct(au.dims)+', отметок '+pct(au.levels)+(au.bolts&&au.bolts.total?', нарисованных болтов '+pct(au.bolts):'')+(au.welds&&au.welds.total?', нарисованных швов '+pct(au.welds):'')+'. Пропуски листов идут Claude отдельным списком — разместить или объяснить. Весь текст каждого листа — все надписи, таблицы, примечания — уходит Claude целиком, большой лист — ещё и частями крупно (с 1.12.117).</p>'+
   (au.after.length?'<div class="ir-ms-card warn"><b>После расстановки не хватает марок: '+au.after.length+'</b>'+table(["Марка","Лист","У осей","Почему"],au.after.filter(m=>matches(m.mark,m.file)).slice(0,500).map(m=>'<tr><td><b>'+esc(m.mark)+'</b></td><td>'+esc(m.file)+', стр. '+m.sheet+'</td><td>'+esc(m.axes||"—")+'</td><td><small>'+esc(m.why)+'</small></td></tr>'))+'</div>':
    '<p><b>Все марки, подписанные на схемах листов, есть в расстановке.</b></p>')+
   (au.nodes.length?'<details><summary>Выноски узлов: '+au.nodes.length+(au.nodesMissing?' — листа узла нет в комплекте: '+au.nodesMissing:'')+'</summary>'+table(["Узел","Лист узла","Где выноска","У осей","Проверка"],au.nodes.map(n=>'<tr class="'+(n.state==="no-sheet"?'warn':'')+'"><td>'+esc(n.node)+'</td><td>'+esc(n.sheet)+'</td><td>лист '+n.page+'</td><td>'+esc(n.axes||"—")+'</td><td>'+(n.state==="found"?'узел найден на листе':n.state==="no-title"?'лист есть, заголовок «Узел '+esc(n.node)+'» не прочитан':'лист узла не загружен')+'</td></tr>'))+'</details>':'')+
   (au.sheets.length?'<details><summary>Пропуски по листам ('+au.missed+')</summary>'+au.sheets.map(p=>'<p><b>Лист '+p.page+'</b> '+esc(p.file)+', стр. '+p.sheet+' — пропусков '+p.missed.length+'</p>'+
    table(["Что","Надпись","У осей","Почему"],p.missed.map(m=>'<tr><td>'+esc(KIND[m.kind]||m.kind)+'</td><td><b>'+esc(m.text)+'</b></td><td>'+esc(m.axes||"")+'</td><td><small>'+esc(m.why)+'</small></td></tr>'))+
    (p.unknown.length?'<p class="muted">Не опознано: '+esc(p.unknown.join(" · "))+'</p>':'')+
    ((p.drawing||[]).length?'<p><b>Расхождения самого чертежа</b> (лист сам с собой — взято как написано):</p>'+table(["Что","Расхождение"],p.drawing.map(d=>'<tr class="warn"><td><b>'+esc(d.text)+'</b></td><td><small>'+esc(d.why)+'</small></td></tr>')):'')).join("")+'</details>':'')):'';
  const markRows=marks.slice(0,1500).map(c=>{
   const short=c.count&&c.planned&&c.planned<c.count,over=c.count&&c.planned>c.count;
   return'<tr class="'+(over?'bad':short?'warn':'')+'"><td><b>'+esc(c.mark)+'</b></td><td>'+cell(c.doc)+'</td><td>'+cell(c.profile)+(c.steel?' <small>'+esc(c.steel)+'</small>':'')+'</td><td>'+cell(c.length_mm)+'</td>'+
    '<td>'+cell(c.z0_mm)+'</td><td>'+cell(c.z1_mm)+'</td><td>'+cell(c.levelsFrom)+'</td><td>'+cell(c.count)+'</td><td>'+(c.planned||'<span class="muted">0</span>')+'</td><td>'+cell(c.mass_kg)+'</td>'+
    '<td><small>'+esc((c.sources||[]).join("; "))+'</small></td></tr>'});
  const elementRows=elements.slice(0,1500).map(e=>'<tr><td><b>'+esc(e.mark)+'</b> <button type="button" class="ir-ms-link" data-teach-pick="'+esc(e.mark)+'" title="Указать вид конструкции для этой марки">✎</button></td><td>'+esc(e.kind||"—")+'<small>'+esc(e.group)+'</small></td><td>'+cell(e.x)+(e.x2!==undefined&&e.x2!==null&&e.x2!==e.x?' → '+mm(e.x2):'')+'</td>'+
   '<td>'+cell(e.y)+(e.y2!==undefined&&e.y2!==null&&e.y2!==e.y?' → '+mm(e.y2):'')+'</td><td>'+cell(e.z0)+'</td><td>'+cell(e.z1)+'</td><td>'+cell(e.levels)+'</td><td>'+cell(e.profile)+'</td><td>'+esc(e.file)+', стр. '+e.sheet+'</td></tr>');
  const log=j.log.map(l=>'<li class="'+(l.error?'bad':'')+'"><time>'+esc(new Date(l.at).toLocaleString("ru-RU"))+'</time>'+esc(l.text)+'</li>');
  // The object's project base: one card per mark, every value with the sheet it was read from.
  const fv=(c,k)=>{const v=c.fields[k];return v?'<span title="'+esc(v.source+" · "+(v.grade||(v.status==="confirmed"?"подтверждено":"требует проверки")))+'">'+(typeof v.value==="number"?mm(v.value):esc(v.value))+'</span>':'<span class="muted">—</span>'};
  const cards=(j.projectCards||[]).filter(c=>matches(c.mark,c.scope,c.fields.profile?.value,c.fields.steel?.value));
  const cardRows=cards.slice(0,1500).map(c=>'<tr class="'+(c.conflicts.length?'warn':'')+'"><td><b>'+esc(c.mark)+'</b></td><td>'+esc(c.scope)+'</td><td>'+fv(c,"profile")+(c.fields.steel?' <small>'+fv(c,"steel")+'</small>':'')+'</td>'+
   '<td>'+fv(c,"length_mm")+'</td><td>'+fv(c,"size_mm")+'</td><td>'+fv(c,"z0_mm")+'</td><td>'+fv(c,"z1_mm")+'</td><td>'+fv(c,"count")+'</td><td>'+fv(c,"mass_kg")+'</td>'+
   '<td><small>'+esc([...new Set(Object.values(c.fields).map(v=>v.source))].join("; "))+'</small>'+(c.conflicts.length?'<small class="ir-ms-error">Расхождения: '+esc(c.conflicts.join("; "))+'</small>':'')+'</td></tr>');
  const runs=(j.projectLog||[]).map(e=>'<tr class="'+(e.status==="error"?'bad':'')+'"><td>'+esc(new Date(e.at).toLocaleString("ru-RU"))+'</td><td>'+esc(e.file)+'</td><td>'+esc(e.kind||"")+'</td><td>'+(e.sheets??"")+'</td>'+
   '<td>'+(e.marks||[]).length+'</td><td>'+(e.placements||0)+'</td><td>'+(e.duration_ms!=null?Math.round(e.duration_ms/1000)+' с':'')+'</td><td><small>'+esc([...(e.errors||[]),...(e.uncertain||[]),...(e.checks||[])].slice(0,6).join("; "))+'</small></td></tr>');
  // Fasteners of the last processing of each file (the log is newest first).
  const ITEM={bolt:"Болт",nut:"Гайка",washer:"Шайба",anchor:"Фундаментный болт",stud:"Шпилька",screw:"Саморез, винт",rivet:"Заклёпка",pin:"Штифт, шплинт"};
  const lastRun=new Map();for(const e of j.projectLog||[])if(e.status!=="error"&&!lastRun.has(e.file))lastRun.set(e.file,e);
  const fasteners=[...lastRun.values()].flatMap(e=>(e.fasteners||[]).map(f=>({...f,file:e.file}))).filter(f=>matches(f.text,f.file,f.standard));
  const fastenerRows=fasteners.slice(0,1500).map(f=>'<tr class="'+(f.high_strength?'warn':'')+'"><td>'+esc(f.text)+'</td><td>'+esc(ITEM[f.item]||f.item)+(f.high_strength?' <small>высокопрочный</small>':'')+'</td><td>'+(f.d_mm?'М'+f.d_mm:'')+'</td><td>'+(f.length_mm??'')+'</td>'+
   '<td>'+esc(f.strength_class||(f.tensile_MPa?f.tensile_MPa+' МПа':''))+(f.steel?' <small>'+esc(f.steel)+'</small>':'')+'</td><td>'+esc(f.standard||'')+(f.standard_note?'<small class="ir-ms-error">'+esc(f.standard_note)+'</small>':'')+'</td><td>'+(f.count??'')+'</td><td><small>'+esc(f.file)+(f.sheets?.length?', л. '+f.sheets.join(", "):'')+'</small></td></tr>');
  return'<div class="ir-ms-page ir-ms-journal">'+fixesCard()+editsCard()+
   '<input type="search" class="ir-ms-filter" data-ms-filter placeholder="Поиск по марке, профилю, файлу" value="'+esc(filter)+'">'+
   block("files","Файлы",j.files.length,table(["Файл","Тип","Листов","Схем","Марок на сборочных"],files))+
   auditBlock+
   block("sheets","Листы",j.sheets.length,table(["№","Файл","Документ","Тип листа","Название","Видов марок","Время","Осей","Марок","Найдено / расставлено","Ошибки","Калибровка"],sheets))+
   block("marks","Марки",marks.length,'<p class="muted">Жёлтым — на схеме меньше, чем требуется; красным — больше. Отметки «PDF» прочитаны с вида марки, «Claude» — с картинки.</p>'+
    table(["Марка","Документ","Профиль","Длина","Низ","Верх","Отметки","Требуется","На схеме","Масса, кг","Источник"],markRows))+
   block("cards","Карточки марок объекта",cards.length,'<p class="muted">Проектная база объекта: значения только этого объекта, у каждого — лист, изменение листа и способ (наведите на значение). Оценка значения: подтверждено (инженером или одинаково на двух листах), вычислено, неоднозначно (листы расходятся или прочитано один раз), не найдено. Жёлтым — листы дают разные значения.</p>'+
    (j.projectError?'<p class="ir-ms-error">'+esc(j.projectError)+'</p>':'')+
    table(["Марка","Документ","Профиль","Длина","Размер вида","Низ","Верх","Требуется","Масса, кг","Откуда"],cardRows))+
   block("fasteners","Метизы",fasteners.length,'<p class="muted">Болты, гайки, шайбы, анкеры из таблиц листов. Метизы не марки: на схему не ставятся. Количество — только из графы «Кол.».</p>'+
    table(["Обозначение","Вид","Резьба","Длина","Класс, прочность","Стандарт","Кол.","Где"],fastenerRows))+
   block("runs","Журнал обработки объекта",(j.projectLog||[]).length,table(["Когда","Файл","Тип","Листов","Марок","Размещений","Время","Ошибки и неопределённости"],runs))+
   block("elements","Элементы к расстановке",elements.length,table(["Марка","Вид конструкции","X, мм","Y, мм","Низ","Верх","Отметки из","Профиль","Лист"],elementRows))+
   (ai?block("ai","Claude",null,'<p>'+(ai.status==="done"?esc(ai.summary||"")+'<br><small>'+esc(ai.model)+' · запросов '+ai.batches+' · марок прочитано '+ai.marks+' · токенов: вход '+mm(ai.usage.input)+', из кэша '+mm(ai.usage.cacheRead)+', запись в кэш '+mm(ai.usage.cacheWrite)+', ответ '+mm(ai.usage.output)+'</small>':
    ai.status==="failed"?'Ошибка: '+esc(ai.error):ai.partial?'Не закончено, готово запросов: '+ai.partial:'Не использовался')+'</p>'):'')+
   (j.quality?block("quality","Качество способов чтения",j.quality.weak.length,'<p class="muted">По перепроверке проверенных комплектов'+(j.quality.at?' от '+esc(new Date(j.quality.at).toLocaleDateString("ru-RU")):'')+(j.quality.version?' (версия '+esc(j.quality.version)+')':'')+': способов '+j.quality.methods+'; ниже — где верно меньше 90%. Чем ниже, тем внимательнее проверяйте такие элементы.</p>'+
    table(["Способ (вид элементов: поле)","Верно, %","Верно","Неверно","Не найдено","Лишнее","Комплектов"],j.quality.weak.map(r=>'<tr><td>'+esc(r.name)+'</td><td><b>'+r.pct+'</b></td><td>'+r.ok+'</td><td>'+r.bad+'</td><td>'+r.missing+'</td><td>'+r.extra+'</td><td>'+r.sets+'</td></tr>'))+
    (j.quality.errors.length?'<details><summary>Исправленные ошибки распознавания ('+j.quality.errors.length+')</summary><ul class="ir-ms-events">'+j.quality.errors.map(r=>'<li><b>'+esc(r.release)+'</b> '+esc(r.where)+': было — '+esc(r.was)+'; стало — '+esc(r.now)+'</li>').join("")+'</ul></details>':'')):'')+
   block("teach","Обучение программы",knowledge.rules.length+knowledge.notes.length+(knowledge.types||[]).length,teachBlock())+
   block("log","События",j.log.length,'<ul class="ir-ms-events">'+log.join("")+'</ul>')+
  '</div>'
 }

 // ---- Shell: header, sub-page navigation with the state of every step.
 function tabState(key){
  const missing=pdfs.filter(d=>!typed(d)).length;
  if(key==="drawings")return{done:pdfs.length>0&&!missing,note:pdfs.length?(missing?"без типа: "+missing:pdfs.length+" файлов"):"нет файлов"};
  if(key==="analyze")return{done:!!view&&!view.outdated&&!view.stopped,note:running("analyze")?(ctl.state==="pause"?"пауза":"идёт…"):view?.stopped?"остановлен — можно продолжить":view?.outdated?"устарел — повторите":view?"схем "+view.schemesFound+(view.tank?" · резервуар":""):"не выполнен"};
  if(key==="claude")return{done:view?.ai?.status==="done"&&!running("ai"),warn:!running("ai")&&(aiCut()||view?.ai?.status==="skipped"),note:running("ai")?(ctl.state==="pause"?"пауза":"идёт…"):view?.ai?.source==="knowledge"?"из базы знаний":{done:"готово",skipped:"без ИИ — листы не обработаны",failed:"не закончено — нажмите «Продолжить»",running:"прервано — нажмите «Продолжить»",stopped:"остановлено — можно продолжить"}[view?.ai?.status]||"не запускался"};
  if(key==="place")return{done:!!view?.placed,note:view?.placed?"расставлено "+view.placed.created:view?.plan?"к расстановке "+view.plan.elements:"—"};
  return{done:false,note:view?.journal?(view.journal.log.length+" событий"):"—"}
 }
 function render(){
  if(!alive())return;
  const page={drawings:drawingsPage,analyze:analyzePage,claude:claudePage,place:placePage,journal:journalPage}[tab]();
  // The redraw keeps every scroll where it was (01.12.2026: a type or work type picked low in the file list threw it to the top).
  const keep=[...app.querySelectorAll(".ir-ms-scroll")].map(el=>[el.scrollTop,el.scrollLeft]),ups=[];
  for(let el=app;el;el=el.parentElement)if(el.scrollTop||el.scrollLeft)ups.push([el,el.scrollTop,el.scrollLeft]);
  const se=document.scrollingElement,page0=se?[se.scrollTop,se.scrollLeft]:null;
  app.innerHTML='<div class="ir-ms"><header class="ir-ms-hero"><div><button type="button" class="back ir-ms-back" data-ms-back>← Монтажная схема</button><small>IR PROJECT AI</small><h1>Монтажная схема из PDF</h1><p>'+esc(object.name)+'</p></div>'+
   '<button class="ir-ms-claude '+(engine?.installed?'on':'')+'" data-ms-settings>'+(engine?.provider==="admin"?'Claude администратора':engine?.installed?'Claude подключён':'Claude не подключён')+'</button></header>'+
   '<nav class="ir-ms-tabs">'+TABS.map(([key,title],i)=>{const st=tabState(key);
    return'<button type="button" data-ms-tab="'+key+'" class="'+(tab===key?'active ':'')+(st.done?'done':st.warn?'warn':'')+'"><span class="ir-ms-num">'+(key==="journal"?"≡":st.done?"✓":st.warn?"!":i+1)+'</span><span><b>'+esc(title)+'</b><small>'+esc(st.note)+'</small></span></button>'}).join("")+'</nav>'+
   (error?'<div class="ir-ms-error" role="alert">'+esc(error)+'</div>':'')+
   '<section class="ir-ms-content">'+page+'</section></div>';
  app.querySelectorAll(".ir-ms-scroll").forEach((el,i)=>{if(keep[i]){el.scrollTop=keep[i][0];el.scrollLeft=keep[i][1]}});
  for(const [el,t,l] of ups){el.scrollTop=t;el.scrollLeft=l}
  if(se&&page0){se.scrollTop=page0[0];se.scrollLeft=page0[1]}
  splitBind();sheetsBind();
  const on=(sel,fn,type)=>app.querySelectorAll(sel).forEach(el=>el.addEventListener(type||(el.tagName==="SELECT"||el.tagName==="INPUT"?"change":"click"),fn));
  on("[data-ms-tab]",e=>go(e.currentTarget.dataset.msTab));
  on("[data-ms-go]",e=>go(e.currentTarget.dataset.msGo));
  on("[data-ms-select]",e=>{if(e.target.closest("select,button,input,label"))return;selected=e.currentTarget.dataset.msSelect;sheetFilter="";render();loadSheets(selected)},"click");
  on("[data-ms-kind]",e=>setKinds([{id:Number(e.target.dataset.msKind),kind:e.target.value}]));
  on("[data-ms-work]",e=>setWorkTypes([{id:Number(e.target.dataset.msWork),workTypeIds:e.target.value?[e.target.value]:[]}]));
  on("[data-ms-work-add]",e=>{const d=pdfs.find(x=>String(x.id)===e.target.dataset.msWorkAdd);if(d&&e.target.value)setWorkTypes([{id:d.id,workTypeIds:[...worksOf(d),e.target.value]}])});
  on("[data-ms-work-drop]",e=>{e.stopPropagation();const [id,w]=e.currentTarget.dataset.msWorkDrop.split("|"),d=pdfs.find(x=>String(x.id)===id);if(d)setWorkTypes([{id:d.id,workTypeIds:worksOf(d).filter(x=>x!==w)}])});
  on("[data-ms-work-bulk-apply]",()=>{const w=app.querySelector("[data-ms-work-bulk]")?.value;if(w)setWorkTypes(pdfs.filter(d=>!workOf(d)).map(d=>({id:d.id,workTypeIds:[w]})))});
  on("[data-ms-bulk-apply]",()=>{const kind=app.querySelector("[data-ms-bulk]")?.value;if(kind)setKinds(pdfs.filter(d=>!typed(d)).map(d=>({id:d.id,kind})))});
  on("[data-ms-remove]",e=>{const d=pdfs.find(x=>String(x.id)===e.currentTarget.dataset.msRemove);if(d)removeDocs([d])});
  on("[data-ana-pick]",async e=>{const k=e.target.dataset.anaPick,want=e.target.checked;anaSel=anaSet();if(want)anaSel.add(k);else anaSel.delete(k);
   // (a file with all its sheets unticked: the tick brings its sheets back — the tick alone read nothing, 053 МС л.1.2 «0 из 1»;
   // the engineer 12.12.2026 «уже несколько раз кидал на анализ»)
   const d=pdfs.find(x=>String(x.id)===k);if(want&&d&&allOff(d)&&bridge.setExcluded){try{const doc=await bridge.setExcluded(id,d.id,[]);setPdfs(pdfs.map(x=>String(x.id)===k?doc:x));const c=sheetCache.get(k);if(c?.sheets)c.excluded=new Set()}catch(err){error=(typeof irErrText==="function"?irErrText(err):String(err.message||err))}}
   render()});
  // кнопки карточки комплекта: все файлы карточки в анализ / убрать (инженер 09.12.2026 «сделать все убрать и все в анализ»)
  on("[data-set-ana]",e=>{const b=e.currentTarget,k=b.dataset.setAna,on1=b.dataset.on==="1";anaSel=anaSet();for(const d of pdfs)if(setKey(d)===k&&readable(d)){if(on1)anaSel.add(String(d.id));else anaSel.delete(String(d.id))}render()});
  on("[data-ana-pre]",e=>{const k=e.currentTarget.dataset.anaPre;anaSel=k==="fresh"?null:new Set(k==="all"?pdfs.filter(readable).map(d=>String(d.id)):[]);render()});
  on("[data-ana-run]",()=>analyze());
  on("[data-ms-pick]",e=>{const k=e.target.dataset.msPick;if(e.target.checked)picked.add(k);else picked.delete(k);render()});
  on("[data-ms-pick-all]",e=>{picked.clear();if(e.target.checked)for(const d of pdfs)picked.add(String(d.id));render()});
  on("[data-ms-remove-picked]",()=>removeDocs(pdfs.filter(d=>picked.has(String(d.id)))));
  on("[data-ms-remove-all]",()=>removeDocs(pdfs));
  on("[data-set-toggle]",e=>{const k=e.currentTarget.dataset.setToggle;if(openSets.has(k))openSets.delete(k);else openSets.add(k);render()});
  on("[data-set-pick]",e=>{const k=e.target.dataset.setPick;for(const d of pdfs)if(setKey(d)===k){if(e.target.checked)picked.add(String(d.id));else picked.delete(String(d.id))}render()});
  // отмеченные галочкой файлы карточки — только им, иначе всем (инженер 08.12.2026 «выбрал КМ3 (КМД 054) в итоге они в 053 закидываются»)
  const setFiles=k=>{const l=pdfs.filter(d=>setKey(d)===k),ch=l.filter(d=>picked.has(String(d.id)));return ch.length?ch:l};
  on("[data-set-kind]",e=>{const k=e.target.dataset.setKind,v=e.target.value;if(v){const l=setFiles(k);openSets.add(v+"|"+k.split("|")[1]);setKinds(l.map(d=>({id:d.id,kind:v})))}});
  on("[data-set-work]",e=>{const k=e.target.dataset.setWork,v=e.target.value;const l=setFiles(k);openSets.add(k.split("|")[0]+"|"+v);setWorkTypes(l.map(d=>({id:d.id,workTypeIds:v?[v]:[]})))});
  on("[data-ms-open-pdf]",e=>invoke("ai-documents:open",{objectId:Number(id),id:Number(e.currentTarget.dataset.msOpenPdf)}).catch(err=>{error=(typeof irErrText==="function"?irErrText(err):String(err.message||err));render()}));
  on("[data-ms-upload]",upload);
  const sheetsOf=()=>sheetCache.get(String(selected));
  const filtered=()=>(sheetsOf()?.sheets||[]).filter(s=>!sheetFilter||(s.page+" "+s.name+" "+s.code).toLowerCase().includes(sheetFilter.toLowerCase())).map(s=>s.page);
  on("[data-ms-sheet]",e=>{const ex=new Set(sheetsOf().excluded),n=Number(e.target.dataset.msSheet);if(e.target.checked)ex.delete(n);else ex.add(n);setExcluded(selected,[...ex])});
  on("[data-ms-sheets-on]",()=>{const ex=new Set(sheetsOf().excluded);for(const n of filtered())ex.delete(n);setExcluded(selected,[...ex])});
  on("[data-ms-sheets-off]",()=>{const ex=new Set(sheetsOf().excluded);for(const n of filtered())ex.add(n);setExcluded(selected,[...ex])});
  on("[data-ms-preview]",e=>previewSheet(selected,Number(e.currentTarget.dataset.msPreview)));
  const keepTyping=(sel,apply)=>{const el=app.querySelector(sel);if(el)el.addEventListener("input",e=>{const at=e.target.selectionStart;apply(e.target.value);render();const next=app.querySelector(sel);next?.focus();try{next?.setSelectionRange(at,at)}catch{}})};
  keepTyping("[data-ms-sheet-filter]",v=>{sheetFilter=v});
  keepTyping("[data-ms-filter]",v=>{filter=v});
  on("[data-ms-analyze]",()=>analyze());
  on("[data-ms-resume]",()=>resumeAnalysis());
  on("[data-ms-ctl]",e=>control(e.currentTarget.dataset.msCtl));
  const teachValues=()=>({mark:app.querySelector("[data-teach-mark]")?.value||"",prefix:!!app.querySelector("[data-teach-prefix]")?.checked,
   type:app.querySelector("[data-teach-type]")?.value||"",project:app.querySelector("[data-teach-project]")?.value||"",note:app.querySelector("[data-teach-note]")?.value||""});
  const setCode=()=>{const n=String(pdfs[0]?.name||"").replace(/\.pdf$/i,"");return(/\d{2,}(?:[-.]\d{2,})+/.exec(n)||[n])[0].slice(0,60)};
  const relearn=async()=>{await loadKnowledge();if(view)view=await montage.latest(id);syncHeights()};
  on("[data-teach-pick]",e=>{teach={...teachValues(),mark:e.currentTarget.dataset.teachPick,prefix:false};openJournal.add("teach");render();app.querySelector("[data-teach-type]")?.focus()});
  on("[data-teach-save]",()=>run("teach",async()=>{const v=teachValues();teach=v;if(!v.type)throw Error("Выберите вид конструкции");
   // A mark means different things in different sets: one mark is remembered for this set (its code or file) only.
   const mark=v.mark.trim(),project=v.project.trim()||(v.prefix?"":setCode());
   await invoke("ai-knowledge:set-type",v.prefix?{prefix:mark,type:v.type,project}:{mark,type:v.type,project});
   teach={...teach,mark:"",type:""};await relearn()}));
  on("[data-teach-note-add]",()=>run("teach",async()=>{const v=teachValues();await invoke("ai-knowledge:add-note",{text:v.note});teach={...teach,note:""};await relearn()}));
  const ntValues=()=>({name:app.querySelector("[data-nt-name]")?.value||"",group:app.querySelector("[data-nt-group]")?.value||"other",geometry:app.querySelector("[data-nt-geometry]")?.value||"beam",
   marks:app.querySelector("[data-nt-marks]")?.value||"",words:app.querySelector("[data-nt-words]")?.value||""});
  on("[data-nt-save]",()=>run("teach",async()=>{const v=ntValues();newType=v;await invoke("ai-knowledge:add-type",v);newType={name:"",group:v.group,geometry:v.geometry,marks:"",words:""};await relearn()}));
  on("[data-type-offer]",e=>run("teach",async()=>{const o=(view?.ai?.newTypes||[])[Number(e.currentTarget.dataset.typeOffer)];if(!o)return;
   await invoke("ai-knowledge:add-type",{name:o.name,group:o.group,geometry:o.geometry,marks:o.marks||[],words:o.words||[],note:o.reason||"",source:"предложил Claude"});await relearn()}));
  on("[data-teach-del]",e=>run("teach",async()=>{await invoke("ai-knowledge:remove",{id:e.currentTarget.dataset.teachDel});await relearn()}));
  app.querySelectorAll("[data-ms-journal]").forEach(d=>d.addEventListener("toggle",()=>{if(d.open)openJournal.add(d.dataset.msJournal);else openJournal.delete(d.dataset.msJournal)}));
  on("[data-ms-ai]",async()=>{await processAI(false);if(aiDone())await autoPlace()});
  on("[data-ms-ai-finish]",async()=>{await processAI(false,true);if(aiDone())await autoPlace()});
  on("[data-ms-ai-note]",e=>{aiNote=e.target.value},"input");
  on("[data-ms-ai-restart]",async()=>{if(await irConfirm("Обработать все листы заново? Уже полученные ответы Claude будут отброшены."))processAI(true)});
  on("[data-ms-skip]",async()=>{await run("skip",async()=>{view=await montage.skipAI(id,view.draftId);syncHeights()});await autoPlace()});
  on("[data-ms-settings]",()=>{
   const open=window.irAiModelSettings?.open;
   if(typeof open!=="function"){error="Настройки ИИ недоступны в этой версии";render();return}
   open(app).then(()=>{const dlg=document.querySelector(".ir-ai-model-dialog");dlg?.addEventListener("close",()=>load(),{once:true})})
  });
  on("[data-ms-place]",e=>{const k=e.target.dataset.msPlace;heights[k]={...heights[k],place:e.target.checked};preview()});
  on("[data-ms-z0]",e=>{const k=e.target.dataset.msZ0;heights[k]={...heights[k],z0_mm:e.target.value};preview()});
  on("[data-ms-z1]",e=>{const k=e.target.dataset.msZ1;heights[k]={...heights[k],z1_mm:e.target.value};preview()});
  on("[data-ms-placeit]",()=>run("place",async()=>{view=await montage.place(id,view.draftId,heights);await loadWorks();window.irWorkTypesSync?.announce(id)}));
  on("[data-ms-undo]",async()=>{
   if(!await irConfirm("Удалить расставленные элементы из монтажной схемы?"))return;
   run("undo",async()=>{const r=await montage.undo(id,view.draftId);view=r.view;syncHeights();await loadWorks();window.irWorkTypesSync?.announce(id)})
  });
  on("[data-ms-clear]",clearScheme);
  on("[data-res-tab]",e=>{resTab=e.currentTarget.dataset.resTab;resOpen="";render()});
  on("[data-res-row]",e=>{const k=e.currentTarget.dataset.resRow;resOpen=resOpen===k?"":k;render()});
  on("[data-res-sheet]",e=>invoke("ai-documents:open",{objectId:Number(id),id:Number(e.currentTarget.dataset.resSheet)}).catch(err=>{error=(typeof irErrText==="function"?irErrText(err):String(err.message||err));render()}));
  on("[data-ms-edits-send]",sendEdits);
  on("[data-ms-open]",()=>{location.hash="#/objects/object/"+id+"/scheme"});
  on("[data-ms-back]",()=>{location.hash="#/objects/object/"+id+"/scheme"})
 }
 // Live progress without re-rendering the page.
 const stopProgress=montage.onProgress?.(d=>{
  if(String(d?.objectId)!==id)return;
  // (pause, stop, the end of a run — of this page or another window: the buttons follow it)
  if(d.step==="control"){const was=ctl.state;ctl={step:d.state==="idle"?"":d.run||ctl.step,state:d.state};if(d.state==="idle"&&!busy&&was!=="idle")load();else render();return}
  if(d.step==="analyze"&&d.since)since=d.since;
  progress=d.step==="analyze"?(d.sheetsAll?"Листов прочитано "+d.sheetsDone+" из "+(d.sheetsUnknown?"≥":"")+d.sheetsAll+" · файл ":"Файл ")+d.file+" из "+d.files+": "+d.name+(d.paused?" — пауза, прочитано листов "+d.done:d.page?" — лист "+d.page+" из "+d.total+(d.ocr?" · распознаём текст-кривые (OCR)":""):""):
   d.step==="ai"?"Claude обрабатывает листы: пакет "+d.batch+" из "+d.batches+(d.reused?" (из прошлого анализа взято листов: "+d.reused+")":d.resumed?" (продолжение, готово ранее: "+d.resumed+")":"")+"…":"";
  paintProgress()
 });
 // The analysis timer: how long it has been reading, every second under the spinner (the engineer 02.12.2026).
 function paintProgress(){const el=app.querySelector("[data-ms-progress]");if(!el)return;
  const run=running("analyze")&&since?Math.max(0,Math.round((Date.now()-since)/1000)):-1;
  el.textContent=(progress||"Разбираем PDF…")+(run>=0?" · идёт "+(run>=60?Math.floor(run/60)+" мин ":"")+(run%60)+" с":"")}
 const tick=setInterval(()=>{if(!app.isConnected){clearInterval(tick);return}if(running("analyze"))paintProgress()},1000);
 window.addEventListener("hashchange",()=>clearInterval(tick),{once:true});
 window.addEventListener("hashchange",()=>stopProgress?.(),{once:true});
 render();
 await load();
 // A work type renamed or made in another tab: the lists of the drawings show it.
 const pageSerial=window.__irAiPageSerial=(window.__irAiPageSerial||0)+1;
 window.irWorkTypesSync?.watch(id,()=>pageSerial===window.__irAiPageSerial&&alive(),async()=>{await loadWorks();if(pageSerial===window.__irAiPageSerial&&alive())render()})
};
