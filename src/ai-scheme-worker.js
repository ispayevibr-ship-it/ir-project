"use strict";
/* IR Project: montage-scheme extraction from one PDF page in an isolated Node worker. */
const {parentPort,workerData}=require("node:worker_threads");
const {readPageGeometry,readPageTexts}=require("./ai-scheme-geometry");
const {extractScheme}=require("./ai-scheme-extract");
const {extractSheet,sheetStamp,specCells,cellAccept,specPictures,specGrid,vectorRules,regrid,joinedRows,refText,gridTexts,groupCells,groupMass}=require("./ai-sheet-extract");
const {extractSections,extractElevations,extractSectionViews,schemeNotes,nearbySchemeNotes}=require("./ai-section-extract");
const {importPdfjs,requireCanvas,pdfWasm}=require("./ai-packages");
const {joinSplitTexts}=require("./ai-scheme-geometry");
const {ocrPage,ocrImages,readCells,tableRules,readTableCells,SHEAR,dropLettering,createOcrWorker,sheetTurn,turnGeometry,ringsOf,readRings,shelvesOf,readShelves}=require("./ai-ocr");
const {extractTank}=require("./ai-tank-extract");
const {auditSheet,sheetText}=require("./ai-sheet-audit");
const {sheetDetails}=require("./ai-sheet-details");
const {extractTrusses}=require("./ai-truss-extract");
const {extractBaseDetails}=require("./ai-base-extract");
const {extractColumnDetails}=require("./ai-column-extract");
const {extractRailOffsets}=require("./ai-rail-extract");
const {expandTexts}=require("./ai-text-aliases");
const {extractArchitecture}=require("./ai-ar-extract");
const {msViews,msCuts,planeViews}=require("./ai-ms-elevation");
const {rasterLines,readGlyphWords}=require("./ai-raster-lines");
// The level marks written on the sheet («+4,700», «0,000»): the levels of a structure drawn on its own sheets.
function levelMarksOf(geometry){
 const out=new Set();
 for(const t of geometry?.texts||[]){const m=/^([+−-]?)(\d{1,2})[,.](\d{3})$/u.exec(String(t.str||"").trim());if(m)out.add(Math.round(Number((m[1]==="−"||m[1]==="-"?"-":"")+m[2]+"."+m[3])*1000))}
 return[...out].sort((a,b)=>a-b)
}
// Sheet text that the AI step needs: titles, level marks and a bounded excerpt.
function pageContext(texts){
 const strings=texts.map(t=>t.str);
 const titles=[...new Set(strings.filter(s=>/^(Схема|Разрез|Сечение|Узел|Ведомость|Спецификация|Вид|Фасад|План|Общий вид)(?![а-яё])/iu.test(s)))].slice(0,40);
 const levels=[...new Set(strings.filter(s=>/^[+\-−±]?\d{1,2}[,.]\d{3}$/.test(s)))].slice(0,60);
 // (the whole text by blocks for Claude — every label of the sheet, 13.11.2026; `text` stays the short line of the set's list)
 let blocks=[];try{blocks=sheetText(texts)}catch{}
 return{titles,levels,text:strings.join(" ").slice(0,2500),blocks,labels:strings.filter(s=>String(s||"").trim()).length}
}
// The engineer's pause (src/ai-scheme-draft.js, gate): the next sheet waits for «Продолжить»; a stop ends the worker
// from outside, the sheets sent so far are kept.
let paused=false,wake=null;
parentPort.on("message",m=>{if(m?.type==="pause")paused=true;else if(m?.type==="resume"){paused=false;if(wake){wake();wake=null}}});
// A sign of life every 20 s while the worker waits — on the OCR of a sheet (its own thread), on pdf.js —: the runner
// (src/ai-scheme-draft.js) gives a file up only after minutes of silence; a sheet of ГПЭС АР-1 read by OCR is silent up
// to 3 minutes between its areas on the stand (04.11.2026).
setInterval(()=>parentPort.postMessage({type:"alive"}),20000).unref();
// The readings of OCR remembered for this file (src/ai-ocr.js withMemory): those of earlier analyses come in, the new
// ones go out after each sheet, so a stopped analysis keeps them too.
const known=new Map(Object.entries(workerData.ocrMemo||{})),fresh={};
const memo={get:k=>known.get(k)||null,set:(k,v)=>{known.set(k,v);fresh[k]=v}};
function sendMemo(){const keys=Object.keys(fresh);if(!keys.length)return;parentPort.postMessage({type:"ocr",entries:{...fresh}});for(const k of keys)delete fresh[k]}
(async()=>{
 let loading,ocrWorker=null;
 try{
  const pdfjs=await importPdfjs(workerData.packages);
  loading=pdfjs.getDocument({data:new Uint8Array(workerData.bytes),isEvalSupported:false,wasmUrl:pdfWasm(workerData.packages),disableFontFace:true,
   useSystemFonts:false,stopAtErrors:false,verbosity:pdfjs.VerbosityLevel.ERRORS});
  const pdf=await loading.promise;
  // Sheets the engineer left out are not read at all.
  const excluded=new Set((workerData.exclude||[]).map(Number));
  const pages=Array.from({length:pdf.numPages},(_,i)=>i+1).filter(n=>!excluded.has(n));
  const results=[];
  let sent=0;
  for(const n of pages){
   if(paused){parentPort.postMessage({type:"progress",page:n,total:pages.length,paused:true,done:sent});await new Promise(r=>{wake=r})}
   const page=await pdf.getPage(n);
   if(workerData.mode==="sheets"){
    const texts=await readPageTexts(page);
    // Rotated КМ stamps often give no name; the first drawing title still tells the sheet apart.
    results.push({page:n,...sheetStamp(texts),title:pageContext(texts.texts.map(t=>t)).titles[0]||""});
    parentPort.postMessage({type:"progress",page:n,total:pages.length});
    page.cleanup();continue
   }
   const started=Date.now();
   let geometry=await readPageGeometry(pdfjs,page);
   // The list of the page's paths read for its lines is let go before the sheet is drawn for OCR (drawing builds a list
   // of its own): a sheet of 800 000 paths held both and the worker ran out of memory (ГПЭС «Раскладка сэндвич-панелей»).
   page.cleanup();
   // A drawing whose lettering was exported as curves, or a scanned sheet, has no text layer: the lettering
   // is recognised from the image.
   // A few stray text items (angle signs "∟", single digits, the stamp's side labels) do not make a sheet readable:
   // what counts is how much lettering there is for a drawing of that size.
   const letters=geometry.texts.reduce((n,t)=>n+(String(t.str).match(/[0-9A-Za-zА-Яа-яЁё]/gu)||[]).length,0);
   // Dimensions drawn as strokes beside a stamp in text: many tiny strokes (letters) and not one number in the text layer.
   // (the specks the reader only counted on a sheet of very many lines — src/ai-scheme-geometry.js — are of them)
   const tiny=geometry.segments.reduce((n,s)=>n+(Math.hypot(s.a.x-s.b.x,s.a.y-s.b.y)<2?1:0),0)+(geometry.tiny||0),lines=geometry.segments.length+(geometry.tiny||0);
   const strokedDims=tiny>1500&&!geometry.texts.some(t=>/^\d{3,6}$/.test(String(t.str).trim()));
   const noText=strokedDims||(lines>3000?letters<Math.max(120,lines/150):geometry.texts.length<5&&geometry.segments.length<50);
   // Pictures pasted into a sheet (scanned tables) are read the same way, only their areas.
   let ocr=0,ocrError="";
   const pictures=noText?[]:(geometry.images||[]).filter(b=>(b.x1-b.x0)*(b.y1-b.y0)>=4000);
   if((noText||pictures.length)&&workerData.ocr!==false&&workerData.packages?.ocr){
    parentPort.postMessage({type:"progress",page:n,total:pages.length,ocr:true});
    try{
     ocrWorker=ocrWorker||await createOcrWorker(workerData.packages.ocr,memo);
     const options={canvas:requireCanvas(workerData.packages),worker:ocrWorker,
      onArea:()=>parentPort.postMessage({type:"progress",page:n,total:pages.length,ocr:true})};
     let turn=0;
     if(noText){
      // A scan lying sideways or upside down is read in its reading position; its lines are turned with it.
      // (Dimensions in strokes beside lettering in text: the text layer says how the sheet lies. A sheet all in curves, with
      // no text layer at all, may lie sideways without a turn of its page — 053 КМД л.43–47 — and is tried too.)
      turn=strokedDims&&geometry.texts.length?0:await sheetTurn(page,options);
      if(turn)geometry=turnGeometry(geometry,turn);
      // A sheet that is one picture (a CAD sheet saved as an image, ГПЭС М1.9) has no lines either: they are read from
      // the image — axes, members, sizes, axis bubbles — before its lettering, as a sheet in lines gives them.
      const area=geometry.widthPt*geometry.heightPt;let picture=null;
      if(geometry.segments.length<50&&(geometry.images||[]).some(b=>(b.x1-b.x0)*(b.y1-b.y0)>=area*0.5)){
       picture=await rasterLines(page,{canvas:options.canvas,rotation:turn});
       geometry={...geometry,segments:[...geometry.segments,...picture.segments],picture:true}
      }
      // (the colours panels are laid with — hatching over their labels — are wiped before reading: ГПЭС «Р68», «Р220»)
      const colours=[...new Set((geometry.paint||[]).map(p=>p.c))];
      let read=joinSplitTexts(await ocrPage(page,{...options,turn,colours}));
      // Its words read one by one from their own pixels, turned to their direction: where one is read so, it stands for
      // what the reading of the whole sheet made of that place.
      if(picture){
       const words=(await readGlyphWords(picture,options)).filter(t=>t.valid||t.confidence>=60);picture=null;
       const frame=t=>{const a=(Number(t.angle)||0)*Math.PI/180,d={x:Math.cos(a),y:-Math.sin(a)},u={x:d.y,y:-d.x},h=(t.size||8)*0.75,w=t.width||0;
        const ps=[[0,0],[w,0],[0,h],[w,h]].map(([p,q])=>({x:t.x+d.x*p+u.x*q,y:t.y+d.y*p+u.y*q}));
        return{x0:Math.min(...ps.map(p=>p.x)),x1:Math.max(...ps.map(p=>p.x)),y0:Math.min(...ps.map(p=>p.y)),y1:Math.max(...ps.map(p=>p.y))}};
       const boxes=words.map(frame),hit=(a,b)=>a.x0<b.x1&&b.x0<a.x1&&a.y0<b.y1&&b.y0<a.y1;
       read=[...read.filter(t=>{const b=frame(t);return!boxes.some(o=>hit(o,b))}),...words.map(({valid,...t})=>t)]
      }
      // Axis bubbles read one by one; what the whole sheet read over a bubble (its ring as "Ш", "О") gives way.
      const labels=await readRings(page,ringsOf(geometry.segments),{...options,rotation:turn});
      if(labels.length){const inRing=t=>labels.some(l=>Math.hypot(t.x+(t.width||0)/2-(l.x+l.width/2),t.y-(t.size||8)*0.36-(l.y-l.size*0.36))<l.size/0.9);read=[...read.filter(t=>!inRing(t)),...labels]}
      // Labels on leader shelves the sheet's reading missed, read one by one.
      read=[...read,...await readShelves(page,shelvesOf(geometry.segments,[...geometry.texts,...read]),{...options,rotation:turn})];
      // Dimensions drawn as strokes on a sheet whose names are text: the text layer stays, OCR adds what it lacks.
      const box=t=>({x0:t.x,x1:t.x+(t.width||String(t.str).length*(t.size||8)*0.55),y0:t.y-(t.size||8),y1:t.y});
      const over=(a,b)=>a.x0<b.x1&&b.x0<a.x1&&a.y0<b.y1&&b.y0<a.y1;
      const texts=strokedDims&&geometry.texts.length?[...geometry.texts,...read.filter(o=>!geometry.texts.some(t=>over(box(t),box(o))))]:read;
      // The lines of a picture hold no lettering (its blots are kept apart as words): a word misread over an axis bubble
      // («С)» over «1») must not take the bubble's ring with it.
      geometry={...geometry,texts,segments:geometry.picture?geometry.segments:dropLettering(geometry.segments,read)};ocr=read.length
     }else{
      const extra=await ocrImages(page,pictures,geometry.texts,options);
      geometry={...geometry,texts:[...geometry.texts,...extra]};ocr=extra.length
     }
     // A specification pasted as a picture: its cells by the rules of its table, and a row whose numbers do not agree
     // (the mass of one part is not its section × its length, a count lost) read again cell by cell, at the usual slant,
     // a steeper one and the usual one a little taller — the thin italic «4» comes and goes with a tenth of a pixel
     // (ГПЭС К26: «140» read «10», «∟125х10» «1125х10», the row «−65х6 | 110 | 13» lost).
     for(const table of specPictures(geometry.texts)){
      const grid=specGrid(table,vectorRules(await tableRules(page,table.rect,{...options,rotation:turn}),geometry.segments,table.rect),geometry.texts);if(!grid)continue;
      // (A row across the columns — «Поз. 1, 2, 4 по марке П78» — read as one line, not cell by cell.)
      {const joined=joinedRows(grid);
       // (of the readings — the usual, a little lower, flatter: where the thin «4» of «1, 2, 4» comes back — the one
       // that names the most positions)
       if(joined.length){const nums=v=>(String(v).match(/\d{1,2}(?=\s*[,;-]|\s+по)/g)||[]).length;
        for(const [shear,grow] of [[SHEAR,0],[SHEAR,-0.6],[Math.tan(10*Math.PI/180),-0.6]]){
         const got=await readTableCells(page,joined.map(j=>({...j.cell,y:j.cell.y-grow,h:j.cell.h+2*grow})),{...options,shear,rotation:turn});
         joined.forEach((j,i)=>{const v=refText(got[i]?.str);if(j.row.ref===undefined||nums(v)>nums(j.row.ref))j.row.ref=v});ocr+=got.filter(Boolean).length}
        regrid(grid)}}
      for(const [shear,grow] of [[SHEAR,0],[Math.tan(16*Math.PI/180),0],[SHEAR,0.6]]){
       const need=grid.rows.flatMap(r=>r.need.map(col=>({r,col})));if(!need.length)break;
       const got=await readTableCells(page,need.map(x=>{const c=x.r.cells[x.col];return{x:c.x,y:c.y-grow,w:c.w,h:c.h+2*grow}}),{...options,shear,rotation:turn});
       need.forEach((x,i)=>{(x.r.reads[x.col]=x.r.reads[x.col]||[]).push(got[i])});regrid(grid);ocr+=got.filter(Boolean).length
      }
      // A plate lighter by its outline than the part is (its width lost its first digits — «−70х16» of −470×16, the thin
      // italic «4» gone with its dash): its section read again a little lower at the usual slant and at a flatter one,
      // where the «4» comes back. 053 КМД л.46 (П78–П81), 26.12.2026.
      for(const [shear,grow] of [[SHEAR,-0.6],[Math.tan(10*Math.PI/180),-0.6],[Math.tan(12*Math.PI/180),-0.6]]){
       const light=grid.rows.filter(r=>r.part&&r.pick.light&&r.cells.section);if(!light.length)break;
       const got=await readTableCells(page,light.map(r=>{const c=r.cells.section;return{x:c.x,y:c.y-grow,w:c.w,h:c.h+2*grow}}),{...options,shear,rotation:turn});
       light.forEach((r,i)=>{(r.reads.section=r.reads.section||[]).push(got[i])});regrid(grid);ocr+=got.filter(Boolean).length
      }
      geometry={...geometry,texts:gridTexts(geometry.texts,grid)}
      // The marks of the groups and their masses the reading of the picture lost: read in their own cells.
      {const gone=new Set(),add=[],groups=groupCells(grid,geometry.texts),letters=groups.letters||[];
       // (a reading whose letters are not those of the table's other marks — «ГГ02» beside П85, П86 — is not its mark)
       const lettersOk=v=>!letters.length||letters.includes((/^[А-ЯЁ]{1,3}(?=\d)/u.exec(v)||[])[0]);
       for(const g of groups){
        // (of the windows of its label, the reading with the most digits — «П67» over «П6» —, then the surest)
        if(g.mark){let top=null;
         for(const cell of g.mark){const got=await readCells(page,[cell],{...options,rotation:turn,accept:cellAccept.mark}),r=got[0];if(!r||!lettersOk(r.str)||!g.markAgrees(r.str))continue;
          const n=String(r.str).replace(/\D/g,"").length;if(!top||n>top.n||n===top.n&&(r.confidence||0)>(top.r.confidence||0))top={r,n}}
         if(top){for(const t of g.markTexts)if(t.ocr)gone.add(t);add.push({...top.r,grid:true});ocr++}}
        if(g.mass){const reads=[];
         for(const shear of [SHEAR,Math.tan(16*Math.PI/180)]){const got=await readTableCells(page,[g.mass.cell],{...options,shear,rotation:turn});if(got[0])reads.push(got[0].str)}
         const v=groupMass(g.mass,reads),c=g.mass.cell;
         if(v){for(const t of g.mass.texts)if(t.ocr)gone.add(t);const size=Math.min(c.h*0.25,12),width=v.length*size*0.5;
          add.push({str:v,x:c.x+c.w/2-width/2,y:c.y+c.h/2+size*0.4,width,size,angle:0,ocr:true,grid:true,confidence:60});ocr++}}}
       if(add.length||gone.size)geometry={...geometry,texts:[...geometry.texts.filter(t=>!gone.has(t)),...add]}}
     }
     // Cells of a specification the reading left empty (a section, a mark of a group or of «Требуется»): read again one
     // by one, as a line, and taken when they hold what their column holds.
     const cells=specCells(geometry.texts);
     for(const kind of Object.keys(cellAccept)){
      const got=await readCells(page,cells.filter(c=>c.kind===kind),{...options,rotation:turn,accept:cellAccept[kind]});
      // What the reading of the whole picture made of such a cell («ро» for «Тр.□160х5») gives way.
      const inCell=t=>t.ocr&&got.some(g=>t.x>=g.cell.x-2&&t.x<=g.cell.x+g.cell.w&&t.y>=g.cell.y&&t.y<=g.cell.y+g.cell.h+2);
      if(got.length){geometry={...geometry,texts:[...geometry.texts.filter(t=>!inCell(t)),...got]};ocr+=got.length}
     }
    }catch(error){
     // A reading that failed is told on the sheet, not left as a sheet with nothing to read (the engineer's rule:
     // errors of recognition are not hidden).
     ocrError=String(error?.message||error||"ошибка").slice(0,300)
    }
   }
   // Abbreviations the program has learned (Claude's lessons): written out before the sheet is read.
   if(workerData.aliases?.length)geometry={...geometry,texts:expandTexts(geometry.texts,workerData.aliases)};
   const result=extractScheme({...geometry,page:n});
   // Elevations along one grid line ("по оси 1", "по ряду А") place members with their own heights.
   result.schemes.push(...extractElevations(geometry,n));
   // Level notes written next to the elements ("низ на отм. +0,050") and levels read from sections.
   for(const s of result.schemes){const notes=schemeNotes(geometry.texts,s.bbox,s.title);if(notes.notes.length||notes.z0_mm!==null||notes.z1_mm!==null)s.levelNotes=notes}
   // Levels written only on the views beside a plan (all alike): the levels of its members.
   nearbySchemeNotes(geometry.texts,result.schemes);
   // A section «Разрез 1-1» without a row of its own: its axes and levels as a view that places nothing (АР ч.1 л.12).
   result.schemes.push(...extractSectionViews(geometry,n,result.schemes));
   // The levels written along the rows of axes of its sections (the slope of a roof), filled by extractSections.
   const profiles={};
   // Read by OCR or not at all, such a sheet also goes to Claude as an image.
   // Everything else of the sheet by rules — notes and requirements, tables, views of nodes, sketches of flashings (the
   // engineer, 13.11.2026: «измени правила чтобы все брал по листам всем, без разницы км, кмд, ар, тх»).
   const ctx=pageContext(geometry.texts);let details=null;try{details=sheetDetails(geometry,ctx.blocks)}catch(error){details={error:String(error?.message||error).slice(0,200)}}
   results.push({page:n,widthPt:geometry.widthPt,heightPt:geometry.heightPt,schemes:result.schemes,context:ctx,details,noText,ocr,...(ocrError?{ocrError}:{}),...(geometry.cut?{cut:geometry.cut}:{}),...(geometry.turn?{turn:geometry.turn}:{}),
    sheet:extractSheet(geometry),sections:extractSections(geometry,profiles),sectionProfiles:profiles.profiles||[],tank:extractTank(geometry),trusses:extractTrusses(geometry),baseDetails:extractBaseDetails(geometry),columnDetails:extractColumnDetails(geometry),railOffsets:extractRailOffsets(geometry),levelMarks:levelMarksOf(geometry),ar:extractArchitecture(geometry),ms:Date.now()-started});
   // Mounting schemes of КМД (МС): sections and wall views with bare marks on shelves, and the cuts drawn on the plans
   // (the engineer, 07.12.2026: «металл в воздухе висеть не может, где-то на монтажной схеме пропуск»).
   {const p=results[results.length-1];if((geometry.texts||[]).some(t=>/монтажн|Разрез по каркасу|в\s*осях/i.test(t.text||t.str||""))){try{const v=msViews(geometry);if(v.length)p.msViews=v;const c=msCuts(geometry);if(c.length)p.msCuts=c}catch(error){p.msError=String(error?.message||error).slice(0,200)}}}
   // Sections of a structure drawn without the building's axes — «6-6»…«9-9» of the tower 054 КМД М1.6: levels, columns by
   // tiers, beams, braces by bays, the planes of the other sections (claudeLocal puts them on the КМ frame).
   {const p=results[results.length-1];try{const pv=planeViews(geometry);if(pv.length)p.msPlanes=pv}catch(error){p.msPlanesError=String(error?.message||error).slice(0,200)}}
   // The check of the sheet (the engineer's hard rule of 02.11.2026): every label of it against what was taken from it.
   {const p=results[results.length-1];try{p.audit=auditSheet(geometry,p)}catch(error){p.audit={error:String(error?.message||error).slice(0,200)}}p.ms=Date.now()-started}
   // (each sheet sent as soon as it is read: a stopped analysis keeps it)
   sendMemo();
   parentPort.postMessage({type:"page",page:results.pop()});sent++;
   parentPort.postMessage({type:"progress",page:n,total:pages.length});
   page.cleanup()
  }
  await ocrWorker?.terminate();
  await loading.destroy();
  parentPort.postMessage({type:"result",pages:workerData.mode==="sheets"?results:null,totalPages:pdf.numPages})
 }catch(error){
  try{await ocrWorker?.terminate()}catch{}
  try{await loading?.destroy()}catch{}
  parentPort.postMessage({type:"error",message:String(error?.message||error).slice(0,600)})
 }
})();
