"use strict";
/*
 * IR Project: one read of the program's data for all the pieces of a page.
 *
 * A page of an object is drawn by many independent parts (cards, charts, the sidebar, the filters…), and each of them
 * asked the main process for the same lists on its own: opening an object read the daily reports 6 times, the work
 * types 7 times, the marks 4 times. Every read stops the main process of the program (the database there answers
 * synchronously), and while it is stopped the window does not take clicks — the program «подвисает» at every change of
 * page (the engineer 02.11.2026). Here the reads made at the same moment are joined into one, and a list read a moment
 * ago is given again from memory. Any change made through the program (create, update, remove, recognition, import)
 * forgets what was kept, and nothing is kept longer than a few seconds, so a page never shows old data.
 * Every caller gets its own copy: a page may sort or change what it got without touching the others.
 */
(()=>{
 if(window.irProjectFast)return;
 let raw=null;try{raw=window.irProject||window.opener?.irProject||null}catch{raw=null}
 if(!raw?.data?.objects)return;
 const TTL=4000,IMAGE_LIMIT=48e6;
 const kept=new Map();
 const clone=v=>{if(v===null||typeof v!=="object")return v;try{return structuredClone(v)}catch{return JSON.parse(JSON.stringify(v))}};
 const stats={asked:0,read:0};
 function cached(key,read){
  stats.asked++;
  const now=Date.now(),hit=kept.get(key);
  if(hit&&(hit.pending||now-hit.at<TTL))return hit.promise.then(clone);
  stats.read++;
  const entry={at:now,pending:true,promise:null};
  entry.promise=Promise.resolve().then(read).then(v=>{entry.pending=false;entry.at=Date.now();return v},e=>{if(kept.get(key)===entry)kept.delete(key);throw e});
  kept.set(key,entry);
  return entry.promise.then(clone)
 }
 const forget=prefix=>{if(!prefix){kept.clear();return}for(const k of [...kept.keys()])if(k.startsWith(prefix))kept.delete(k)};
 // A change: what was kept of this part is forgotten before and after it (a read started meanwhile is not trusted).
 const changing=(prefixes,run)=>{prefixes.forEach(forget);const done=()=>prefixes.forEach(forget);return Promise.resolve().then(run).then(v=>{done();return v},e=>{done();throw e})};
 const objectPart=id=>"o:"+String(id)+":";
 // A hidden work type (the engineer 02.12.2026: «в видах работ сделай скрыть работу и она ото всюду скрывает эту работу, и
 // она нигде не показывается в объекте»): the record of the work type stays with `data.hidden:true`, and every part of the
 // object reads the object without it — the work type itself, its marks, its elements of the montage scheme, its lines
 // of the daily reports, its rows of the schedule, deliveries, finance, documents. Nothing is deleted: «Вернуть» on the
 // page «Виды работ» (the only reader of `listAll`) gives everything back. A report saved while a work type is hidden
 // keeps that work type's lines (they are put back on save).
 const wtNorm=v=>String(v??"").trim().toLowerCase().replace(/ё/g,"е").replace(/\s+/g," ");
 const isHiddenWork=r=>r?.data?.hidden===true||r?.data?.hidden==="true";
 // Where it is hidden (the engineer 02.12.2026: «как-то надо сделать выборку наверное, потому что в схеме тоже пропали»):
 // `data.hidden_in` — the places ticked when hiding; with no list (hidden in 1.12.379) — everywhere except the scheme.
 const PLACES=["overview","marks","reports","schedule","deliveries","finance","docs","scheme","export","journal"];
 const hiddenIn=(r,place)=>{if(!isHiddenWork(r))return false;const at=r.data.hidden_in;return Array.isArray(at)?at.includes(place):place!=="scheme"};
 // The place of a read — by the page of the tab that reads (its route), or given by the caller (export, journal/site).
 const ROUTE_PLACE={marks:"marks",fasteners:"marks",reports:"reports","extra-works":"reports","acted-days":"reports",schedule:"schedule",deliveries:"deliveries",finance:"finance","executive-docs":"docs",scheme:"scheme","ai-recognition":"scheme"};
 const placeOfHash=h=>{const m=String(h||"").match(/^#?\/objects\/object\/\d+\/([^/?]+)/);return m&&ROUTE_PLACE[m[1]]||"overview"};
 function hiddenOf(works,place){
  // «Монтаж металлоконструкций (из PDF)» — марки, которые «Расставить» взяло из листов КМ: скрыт там же, где скрыт
  // хоть один вид работ КМ (инженер 03.12.2026: «так мы итак скрыли км везде» — а К2, П1, Т1, п1 остались на обзоре)
  const KM=r=>{const c=String(r?.data?.project_code||"")+" "+String(r?.data?.project_code_2||"");return/КМ\d/i.test(c)&&!/КМД/i.test(c)},AUTO=r=>wtNorm(r?.data?.work_type||r?.title)==="монтаж металлоконструкций (из pdf)";
  const all=Array.isArray(works)?works:[],kmHidden=all.some(r=>hiddenIn(r,place||"overview")&&KM(r));
  const list=all,isHid=r=>hiddenIn(r,place||"overview")||kmHidden&&AUTO(r),hid=list.filter(isHid);
  if(!hid.length)return null;
  const ids=new Set(hid.map(r=>String(r.id))),seen=new Set(list.filter(r=>!isHid(r)).map(r=>wtNorm(r.data?.work_type||r.title)));
  const names=new Set(hid.map(r=>wtNorm(r.data?.work_type||r.title)).filter(n=>n&&!seen.has(n)));
  // (by the id of the work type; a line with no id — by the name, when no shown work type has that name)
  return{ids,has:(id,name)=>{const k=String(id??"").trim();if(k)return ids.has(k);const n=wtNorm(name);return!!n&&names.has(n)}}
 }
 const lineHidden=(h,w)=>!!w&&typeof w==="object"&&h.has(w.work_type_id,w.work_type||w.type);
 const recordHidden=(h,r)=>{const d=r?.data||{};return h.has(d.work_type_id,d.work_type)};
 const ITEM_KEYS=["items","works"];
 const stripLines=(h,r)=>{if(!r||typeof r!=="object"||!r.data||typeof r.data!=="object")return r;let changed=false;const data={...r.data};
  for(const k of ITEM_KEYS)if(Array.isArray(data[k])){const keep=data[k].filter(w=>!lineHidden(h,w));if(keep.length!==data[k].length){data[k]=keep;changed=true}}
  return changed?{...r,data}:r};
 // Sections that hold no records of a work type.
 const NO_WORK=new Set(["work-types","object-meta","photos","letters","penalties","ai-training","archive"]);
 const section=(oid,key,placeOf=()=>"overview")=>{
  const api=raw.data.forObject(oid).section(key),pre=objectPart(oid)+"s:"+key+":";
  // The object list shows figures of every section of an object: a change in one section forgets those too.
  const parts=[pre,"objects:"];
  const rawList=()=>cached(pre+"list",()=>api.list());
  const worksAll=()=>key==="work-types"?rawList():section(oid,"work-types").listAll().catch(()=>[]);
  const marksAll=()=>section(oid,"marks").listAll().catch(()=>[]);
  async function shown(){
   const rows=await rawList();
   if(!Array.isArray(rows)||key==="object-meta")return rows;
   const place=placeOf();
   if(key==="work-types"){const h=hiddenOf(rows,place);return h?rows.filter(r=>!h.ids.has(String(r.id))):rows}
   if(NO_WORK.has(key))return rows;
   const h=hiddenOf(await worksAll(),place);if(!h)return rows;
   if(key==="reports")return rows.map(r=>stripLines(h,r));
   if(key==="scheme"){
    const markWork=new Map((await marksAll()).map(m=>[String(m.id),m.data||{}]));
    return rows.filter(r=>{const d=r?.data||{};if(String(d.work_type_id??"").trim())return!h.has(d.work_type_id);const m=markWork.get(String(d.mark_id??""));return!(m&&h.has(m.work_type_id,m.work_type))})
   }
   return rows.filter(r=>!recordHidden(h,r))
  }
  async function fullUpdate(id,data){
   // a report written from a page that does not see the hidden lines: those lines are put back
   if(key!=="reports"||!data?.data)return data;
   const h=hiddenOf(await worksAll().catch(()=>[]),placeOf());if(!h)return data;
   const before=await Promise.resolve(api.get(id)).catch(()=>null),bd=before?.data||{};
   const out={...data,data:{...data.data}};
   for(const k of ITEM_KEYS){const kept=Array.isArray(bd[k])?bd[k].filter(w=>lineHidden(h,w)):[];if(!kept.length)continue;const now=Array.isArray(out.data[k])?out.data[k].filter(w=>!lineHidden(h,w)):[];out.data[k]=[...now,...kept]}
   return out
  }
  return{
   list:()=>shown(),
   listAll:()=>rawList(),
   get:id=>key==="reports"?Promise.resolve(api.get(id)).then(async r=>{const h=r?hiddenOf(await worksAll(),placeOf()):null;return h?stripLines(h,r):r}):api.get(id),
   create:data=>changing(parts,()=>api.create(data)),
   update:(id,data)=>changing(parts,async()=>api.update(id,await fullUpdate(id,data))),
   remove:id=>changing(parts,()=>api.remove(id))
  }
 };
 const objects={...raw.data.objects,
  list:()=>cached("objects:list",()=>raw.data.objects.list()),
  get:id=>cached("objects:get:"+String(id),()=>raw.data.objects.get(id)),
  create:data=>changing(["objects:"],()=>raw.data.objects.create(data)),
  update:(id,data)=>changing(["objects:",objectPart(id)],()=>raw.data.objects.update(id,data)),
  remove:id=>changing(["objects:",objectPart(id)],()=>raw.data.objects.remove(id))
 };
 const sections={...raw.data.sections,
  get:id=>cached(objectPart(id)+"sections",()=>raw.data.sections.get(id)),
  set:(objectId,key,enabled)=>changing([objectPart(objectId)+"sections"],()=>raw.data.sections.set(objectId,key,enabled)),
  create:(objectId,key,title,settings)=>changing([objectPart(objectId)+"sections"],()=>raw.data.sections.create(objectId,key,title,settings))
 };
 // Pictures are files that never change under the same name: kept while they fit, the oldest let go first.
 const images=new Map();let imageBytes=0;
 const imageApi={...raw.images,
  read:file=>{
   const k=String(file||"");if(!k)return raw.images.read(file);
   const hit=images.get(k);if(hit){images.delete(k);images.set(k,hit);return hit}
   const p=Promise.resolve(raw.images.read(file)).then(url=>{
    const size=typeof url==="string"?url.length:0;
    if(typeof url!=="string"||size>IMAGE_LIMIT/4){if(images.get(k)===p)images.delete(k);return url}
    imageBytes+=size;p.size=size;
    for(const [key,old] of images){if(imageBytes<=IMAGE_LIMIT)break;if(key===k)continue;imageBytes-=old.size||0;images.delete(key)}
    return url},e=>{if(images.get(k)===p)images.delete(k);throw e});
   images.set(k,p);return p
  },
  remove:file=>{const k=String(file||""),hit=images.get(k);if(hit){imageBytes-=hit.size||0;images.delete(k)}return raw.images.remove(file)},
  optimize:(file,type)=>{const k=String(file||""),hit=images.get(k);if(hit){imageBytes-=hit.size||0;images.delete(k)}return raw.images.optimize(file,type)}
 };
 // Calls that change data in the main process itself (recognition, placement, import, restore): everything is forgotten.
 const forgetAfter=fn=>typeof fn==="function"?(...a)=>changing([""],()=>fn(...a)):fn;
 const wrapAll=(group,keepReads=[])=>{if(!group||typeof group!=="object")return group;const out={};for(const k of Object.keys(group))out[k]=keepReads.includes(k)?group[k]:forgetAfter(group[k]);return out};
 const forObjectAt=placeOf=>(oid,place)=>{const at=place?()=>String(place):placeOf;return{section:key=>section(oid,key,at),records:key=>section(oid,key,at)}};
 const data={...raw.data,objects,sections,forObject:forObjectAt(()=>"overview")};
 const fast={...raw,objects,sections,data,images:imageApi,
  aiMontage:wrapAll(raw.aiMontage,["latest","onProgress"]),
  aiDocuments:wrapAll(raw.aiDocuments,["list","sheets","preview","open"]),
  ai:raw.ai?{...raw.ai,invoke:(channel,payload)=>/^ai-(montage|documents):(?!(element-card|control|chat-|journal-list|training)\b)/.test(String(channel))?changing([""],()=>raw.ai.invoke(channel,payload)):raw.ai.invoke(channel,payload)}:raw.ai,
  marksExcel:wrapAll(raw.marksExcel),
  backup:raw.backup?{...raw.backup,restore:forgetAfter(raw.backup.restore)}:raw.backup,
  hiddenWork:isHiddenWork,hiddenIn,hiddenPlaces:PLACES,placeOfHash,
  // a tab's own bridge: what it reads is hidden by the page it shows
  inFrame:win=>({...fast,data:{...data,forObject:forObjectAt(()=>{try{return placeOfHash(win.location.hash)}catch{return"overview"}})}}),
  dataCache:{forget:()=>forget(""),stats:()=>({...stats,kept:kept.size,images:images.size,imageBytes})}
 };
 window.irProjectFast=fast;
})();
