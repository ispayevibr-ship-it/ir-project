"use strict";
/*
 * IR Project: the link to the object report keeps itself fresh (the engineer, 20.12.2026 «При выгрузке в чате отчета он не
 * обновляется?» — «Да делай»). The mobile chat's «Отчёт по объекту» opens the report link made by «Поделиться ссылкой»
 * (src/object-export-html.js, src/report-links.js); a report written from the phone came into the program by sync but not
 * into the link until the next «Поделиться ссылкой». Now, as the scheme link (scheme-page.js, autoLinkNow): once a report of
 * the object was shared by link, the program rebuilds it with the same sections and puts it under the same address by itself
 * when the object's data changed — not more often than every 10 minutes, only while nobody touches the computer for
 * 2 minutes (the build holds the window for up to a minute) and the program window is open, one window at a time.
 * Nothing goes when nothing changed (a digest of the sections of the report), when the link was removed, when not signed in.
 */
(function(){
 const PFX="ir-report-autolink.",LOCK="ir-report-autolink-lock",EVERY=5*60e3,GAP=10*60e3,IDLE=120,HOLD=20*60e3;
 const ls={get(k){try{return localStorage.getItem(k)}catch(_e){return null}},set(k,v){try{localStorage.setItem(k,v)}catch(_e){}},del(k){try{localStorage.removeItem(k)}catch(_e){}}};
 const array=v=>Array.isArray(v)?v:[];
 // the digest of what the report shows: the object and its sections (reports, marks and work types always — the overview)
 async function sig(id,keys){
  const api=irProject.data.forObject(String(id),"export"),ks=[...new Set([...array(keys),"reports","marks","work-types"])].filter(k=>k!=="finance").sort();
  const parts=[];try{parts.push(JSON.stringify(await irProject.data.objects.get(String(id))))}catch(_e){parts.push("")}
  for(const k of ks){let rows=[];try{rows=k==="workers"?[]:array(await api.section(k).list())}catch(_e){}parts.push(k+":"+JSON.stringify(rows))}
  const text=parts.join("\n");
  try{const h=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(text));return[...new Uint8Array(h)].map(b=>b.toString(16).padStart(2,"0")).join("")}
  catch(_e){let a=0;for(let i=0;i<text.length;i++)a=(a*31+text.charCodeAt(i))|0;return text.length+":"+a}
 }
 // «Поделиться ссылкой» remembers the sections chosen and the digest of the data sent
 function remember(id,sel,s){ls.set(PFX+id,JSON.stringify({keys:array(sel&&sel.keys),overview:!!(sel&&sel.overview)}));if(s)ls.set(PFX+id+".sig",s);ls.set(PFX+id+".at",String(Date.now()))}
 function objects(){const out=[];try{for(let i=0;i<localStorage.length;i++){const k=localStorage.key(i),m=/^ir-report-autolink\.(\d+)$/.exec(k||"");if(m)out.push(m[1])}}catch(_e){}return out}
 let busy=false;
 async function tick(force){
  if(busy)return"busy";
  if(!force&&(document.hidden||!(window.innerWidth>0)))return"hidden";
  const inv=window.irProject&&irProject.ai&&irProject.ai.invoke;if(!inv||!irProject.data||!irProject.data.forObject)return"no-program";
  const ids=objects();if(!ids.length)return"no-links";
  if(!force){let idle=0;try{idle=Number(await irProject.ai.invoke("ai-settings:system-idle"))||0}catch(_e){return"no-idle"}if(idle<IDLE)return"busy-user"}
  const held=Number(ls.get(LOCK))||0;if(!force&&Date.now()-held<HOLD)return"other-window";
  busy=true;ls.set(LOCK,String(Date.now()));const done=[];
  try{
   for(const id of ids){
    let sel=null;try{sel=JSON.parse(ls.get(PFX+id)||"null")}catch(_e){}if(!sel)continue;
    if(!force&&Date.now()-(Number(ls.get(PFX+id+".at"))||0)<GAP)continue;
    const s=await sig(id,sel.keys);if(s===ls.get(PFX+id+".sig"))continue;
    const info=await irProject.ai.invoke("ai-settings:server-report-link",{objectId:id}).catch(()=>null);
    if(!info||!info.link){if(info&&!info.error){ls.del(PFX+id);ls.del(PFX+id+".sig");ls.del(PFX+id+".at")}continue}
    if(!window.irObjectHtmlExport&&typeof window.irLazy==="function")await window.irLazy("export").catch(()=>null);
    if(!window.irObjectHtmlExport||typeof window.irObjectHtmlExport.auto!=="function")break;
    try{const r=await window.irObjectHtmlExport.auto(id,sel);if(r&&r.ok){ls.set(PFX+id+".sig",s);ls.set(PFX+id+".at",String(Date.now()));done.push(id)}}
    catch(e){console.warn("Ссылка на отчёт объекта "+id+" сама не обновилась:",e);ls.set(PFX+id+".at",String(Date.now()))}
    ls.set(LOCK,String(Date.now()));
   }
  }finally{busy=false;ls.del(LOCK)}
  return done
 }
 window.irReportAutoLink={sig,remember,tick};
 setTimeout(()=>tick().catch(()=>{}),90e3);setInterval(()=>tick().catch(()=>{}),EVERY);
})();
