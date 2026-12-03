"use strict";
(()=>{
 const arr=v=>Array.isArray(v)?v:[];
 const esc=v=>String(v??"").replace(/[&<>\"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
 const iso=v=>String(v||"").slice(0,10);
 const dmy=v=>{const p=iso(v).split("-");return p.length===3?`${p[2]}.${p[1]}.${p[0]}`:"—"};
 const today=()=>{const d=new Date();return`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`};
 const reportData=r=>({id:String(r.id),title:r.title||"",...(r.data||{})});
 // Фото, загруженные кнопкой «Загрузить фото» (просьба инженера 03.12.2026): записи раздела «photos» с record_type
 // «upload» {file_path, taken, name}; обложка и баннер объекта лежат в том же разделе (cover / banner) и здесь не видны.
 const UPLOAD="upload",MAX_SIDE=2400,QUALITY=.86;
 const ai=()=>window.irProject?.ai;
 const canEdit=()=>window.irAccess?window.irAccess.canEdit("photos"):true;
 async function loadPhotos(report){
  const out=[];
  for(const [index,path] of arr(report.photos).slice(0,12).entries()){
   if(!path)continue;
   const src=await irProject.images.read(path).catch(()=>"");
   if(src)out.push({path,src,index});
  }
  return out;
 }
 // снимок → JPEG не больше MAX_SIDE по длинной стороне; браузер сам поворачивает его по EXIF
 async function shrink(src){
  const img=new Image();img.decoding="async";img.src=src;await img.decode();
  const w=img.naturalWidth,h=img.naturalHeight;if(!w||!h)throw Error("пустой снимок");
  const k=Math.min(1,MAX_SIDE/Math.max(w,h)),c=document.createElement("canvas");
  c.width=Math.max(1,Math.round(w*k));c.height=Math.max(1,Math.round(h*k));
  const g=c.getContext("2d");g.fillStyle="#fff";g.fillRect(0,0,c.width,c.height);g.imageSmoothingQuality="high";g.drawImage(img,0,0,c.width,c.height);
  const blob=await new Promise(r=>c.toBlob(r,"image/jpeg",QUALITY));if(!blob)throw Error("снимок не сжат");
  return new Uint8Array(await blob.arrayBuffer());
 }
 async function upload(oid,onStep){
  if(!ai()?.invoke)throw Error("Загрузка фото появится после обновления программы.");
  const files=arr(await ai().invoke("ai-settings:photos-pick"));
  let done=0,bad=[];
  for(const f of files){
   onStep(done+1,files.length);
   try{
    const src=await irProject.images.read(f.path);if(!src)throw Error("не прочитан");
    const file=await ai().invoke("ai-settings:photos-save",{data:await shrink(src)});
    await irProject.data.forObject(oid).section("photos").create({record_type:UPLOAD,title:f.name||"Фото",data:{file_path:file,taken:f.taken||today(),name:f.name||"",added_at:new Date().toISOString()}});
    done++;
   }catch(e){console.warn("Фото не загружено",f?.name,e);bad.push(f?.name||"?")}
  }
  return{done,bad,total:files.length};
 }
 window.irPhotosPage=async oid=>{
  const app=document.getElementById("app"),object=await irProject.data.objects.get(oid);
  if(!object){location.hash="/objects";return}
  document.body.classList.remove("ir-object-overview");
  const api=irProject.data.forObject(oid);
  const [raw,photoRows]=await Promise.all([api.section("reports").list().catch(()=>[]),api.section("photos").list().catch(()=>[])]);
  const reports=raw.map(reportData).sort((a,b)=>String(b.date||b.report_date||"").localeCompare(String(a.date||a.report_date||""))||Number(b.id)-Number(a.id));
  const groups=[];
  for(const report of reports){
   const photos=await loadPhotos(report);
   if(photos.length)groups.push({kind:"report",date:report.date||report.report_date||"",report,photos});
  }
  // загруженные — по дате съёмки, одна группа на день
  const uploads=photoRows.filter(r=>r.record_type===UPLOAD&&r.data?.file_path),byDay=new Map();
  for(const r of uploads.sort((a,b)=>Number(a.id)-Number(b.id))){
   const src=await irProject.images.read(r.data.file_path).catch(()=>"");if(!src)continue;
   const day=iso(r.data.taken||r.created_at)||today();
   if(!byDay.has(day))byDay.set(day,{kind:"upload",date:day,photos:[]});
   byDay.get(day).photos.push({id:String(r.id),path:r.data.file_path,src,name:r.data.name||""});
  }
  groups.push(...byDay.values());
  groups.sort((a,b)=>String(b.date).localeCompare(String(a.date))||(a.kind===b.kind?0:a.kind==="upload"?-1:1));
  const total=groups.reduce((s,g)=>s+g.photos.length,0),latest=groups[0]?.date||"";
  const nReports=groups.filter(g=>g.kind==="report").length,nUploads=groups.filter(g=>g.kind==="upload").reduce((s,g)=>s+g.photos.length,0);
  const edit=canEdit();
  const tile=(p,i,date,del)=>`<div class="object-photo-cell"><button type="button" class="object-photo-tile" data-photo-src="${esc(p.src)}" data-photo-date="${esc(dmy(date))}" data-photo-number="${i+1}"><img src="${esc(p.src)}" alt="Фото ${i+1} от ${esc(dmy(date))}" loading="lazy"><span>Фото ${i+1}</span></button>${del?`<button type="button" class="object-photo-del" data-del-photo="${esc(p.id)}" title="Удалить фото">×</button>`:""}</div>`;
  const content=groups.length?groups.map(g=>g.kind==="report"
   ?`<section class="object-photo-report-group" data-report-id="${esc(g.report.id)}"><div class="object-photo-report-head"><div><h2>${esc(dmy(g.date))}</h2><p>Ежедневный отчёт · ${g.photos.length} фото</p></div><button type="button" data-open-report="${esc(g.report.id)}">Открыть отчёт</button></div><div class="object-photo-grid">${g.photos.map((p,i)=>tile(p,i,g.date,false)).join("")}</div></section>`
   :`<section class="object-photo-report-group object-photo-upload-group"><div class="object-photo-report-head"><div><h2>${esc(dmy(g.date))}</h2><p>Загруженные фото · ${g.photos.length} фото</p></div></div><div class="object-photo-grid">${g.photos.map((p,i)=>tile(p,i,g.date,edit)).join("")}</div></section>`
  ).join(""):`<div class="object-photos-empty"><b>Фотографий пока нет</b><span>Здесь появятся фотографии из ежедневных отчётов и загруженные кнопкой «Загрузить фото».</span></div>`;
  const icon='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 16V5M7 10l5-5 5 5M5 20h14"/></svg>';
  app.innerHTML=`<div class="object-photos-page"><div class="object-photos-head"><button class="back" id="objectPhotosBack">← Назад</button><div><h1>Фотографии объекта</h1><p>${esc(object.name||"")} · фото из ежедневных отчётов и загруженные</p></div>${edit?`<div class="object-photos-actions"><button type="button" class="object-photos-upload" id="objectPhotosUpload" title="Выбрать сразу несколько фото (Ctrl или Shift — несколько файлов)">${icon}<span>Загрузить фото</span></button></div>`:""}</div><div class="object-photos-summary"><div><span>Всего фотографий</span><b>${total}</b></div><div><span>Отчётов с фото</span><b>${nReports}</b></div><div><span>Загружено отдельно</span><b>${nUploads}</b></div><div><span>Последняя съёмка</span><b>${latest?dmy(latest):"—"}</b></div></div><div class="object-photo-groups">${content}</div></div><div class="object-photo-lightbox" id="objectPhotoLightbox" hidden><button type="button" class="object-photo-lightbox-close" id="objectPhotoLightboxClose">×</button><div class="object-photo-lightbox-meta" id="objectPhotoLightboxMeta"></div><img id="objectPhotoLightboxImg" alt="Фото объекта"></div>`;
  document.getElementById("objectPhotosBack").onclick=()=>location.hash=`/objects/object/${oid}`;
  document.querySelectorAll("[data-open-report]").forEach(btn=>btn.onclick=()=>location.hash=`/objects/object/${oid}/reports/${btn.dataset.openReport}`);
  const up=document.getElementById("objectPhotosUpload");
  if(up)up.onclick=async()=>{
   const label=up.querySelector("span");up.disabled=true;
   try{
    const r=await upload(oid,(n,all)=>{label.textContent=`Загрузка ${n} из ${all}…`});
    if(r.bad.length)alert(`Не загружено ${r.bad.length} из ${r.total}: ${r.bad.join(", ")}. Подходят JPG, PNG, WEBP.`);
    if(r.total)return window.irPhotosPage(oid);
   }catch(e){alert(String(e?.message||e))}
   up.disabled=false;label.textContent="Загрузить фото";
  };
  document.querySelectorAll("[data-del-photo]").forEach(b=>b.onclick=async e=>{
   e.stopPropagation();if(!await irConfirm("Удалить это фото?"))return;
   const row=uploads.find(x=>String(x.id)===b.dataset.delPhoto);
   await api.section("photos").remove(b.dataset.delPhoto);
   if(row?.data?.file_path)await irProject.images.remove(row.data.file_path).catch(()=>{});
   window.irPhotosPage(oid);
  });
  const lb=document.getElementById("objectPhotoLightbox"),img=document.getElementById("objectPhotoLightboxImg"),meta=document.getElementById("objectPhotoLightboxMeta");
  document.querySelectorAll(".object-photo-tile").forEach(tile=>tile.onclick=()=>{img.src=tile.dataset.photoSrc||"";meta.textContent=`${tile.dataset.photoDate||""} · Фото ${tile.dataset.photoNumber||""}`;lb.hidden=false});
  const close=()=>{lb.hidden=true;img.src=""};
  document.getElementById("objectPhotoLightboxClose").onclick=close;lb.onclick=e=>{if(e.target===lb)close()};
 };
})();
