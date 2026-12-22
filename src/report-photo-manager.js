"use strict";
(()=>{
 const q=(s,r=document)=>r.querySelector(s),qa=(s,r=document)=>[...r.querySelectorAll(s)];
 const oid=()=>location.hash.match(/^#?\/objects\/object\/(\d+)\/reports/)?.[1]||"";
 const pendingDeleteKey=id=>`ir-report-photo-delete-${id}`;
 const added=new Set(),deleted=new Set();
 const trashIcon='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3M7 7l1 13h8l1-13M10 11v5M14 11v5"/></svg>';
 async function paint(slot,path,index){slot.dataset.photoPath=path||"";slot.innerHTML="";if(!path){slot.classList.remove("has-photo");slot.innerHTML=`<b>＋</b><span>Фото ${index+1}</span>`;return}const src=await irProject.images.read(path).catch(()=>"");if(!src){slot.classList.remove("has-photo");slot.innerHTML=`<b>＋</b><span>Фото ${index+1}</span>`;slot.dataset.photoPath="";return}slot.classList.add("has-photo");slot.innerHTML=`<img src="${src}" alt="Фото ${index+1}"><span>Фото ${index+1}</span><button type="button" class="report-photo-remove" title="Удалить фото" aria-label="Удалить фото">${trashIcon}</button>`;slot.querySelector(".report-photo-remove").onclick=async e=>{e.stopPropagation();const old=slot.dataset.photoPath||"";if(!old)return;if(added.has(old)){added.delete(old);await irProject.reportPhotos?.remove?.(old).catch(()=>{})}else deleted.add(old);await paint(slot,"",index)}}
 async function choose(slot,index){if(slot.dataset.photoPath)return;const path=await (irProject.reportPhotos?.selectImage?.()||irProject.objects.selectImage());if(!path)return;added.add(path);await paint(slot,path,index)}
 async function wireSlots(){const form=q("#dailyReportForm"),grid=q(".report-photo-grid",form||document);if(!form||!grid)return;const slots=qa(".report-photo-slot",grid);if(!slots.length)return;for(let i=0;i<slots.length;i++){const slot=slots[i],path=slot.dataset.photoPath||"";if(path&&!slot.querySelector(".report-photo-remove"))await paint(slot,path,i);slot.onclick=e=>{if(e.target.closest(".report-photo-remove"))return;choose(slot,i)}}if(form.dataset.photoManagerSubmit!=="1"){form.dataset.photoManagerSubmit="1";form.addEventListener("submit",()=>{const id=oid();if(id&&deleted.size)sessionStorage.setItem(pendingDeleteKey(id),JSON.stringify([...deleted]))},true)}}
 async function commitDeletes(){const m=location.hash.match(/^#?\/objects\/object\/(\d+)\/reports\/(\d+)$/);if(!m)return;const key=pendingDeleteKey(m[1]),raw=sessionStorage.getItem(key);if(!raw)return;sessionStorage.removeItem(key);let files=[];try{files=JSON.parse(raw)||[]}catch{}const free=await window.irReportPhotosFree(m[1],files);for(const file of free)await irProject.reportPhotos?.remove?.(file).catch(()=>{});deleted.clear();added.clear()}
 // Отчёты, скопированные раньше вместе с фото, держат те же файлы: стирать можно только файл, которого нет ни в одном отчёте.
 window.irReportPhotosFree=async(id,files)=>{
  if(!files.length)return[];
  try{const list=await irProject.data.forObject(id).section("reports").list(),used=new Set(list.flatMap(r=>Array.isArray(r.data?.photos)?r.data.photos:[]).map(String));return files.filter(f=>!used.has(String(f)))}
  catch{return[]}
 };
 let timer=0;function schedule(){clearTimeout(timer);timer=setTimeout(()=>{wireSlots();commitDeletes()},220);setTimeout(wireSlots,700);setTimeout(wireSlots,1200)}
 if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",schedule);else schedule();new MutationObserver(schedule).observe(document.getElementById("app")||document.body,{subtree:true,childList:true});window.addEventListener("hashchange",schedule);
})();