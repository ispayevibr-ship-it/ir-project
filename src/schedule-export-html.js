"use strict";
/*
 * «График работ» of the object saved as one HTML file (the button «Выгрузить» on the page «График работ», the engineer,
 * 01.12.2026 «сделай выгрузку графика работ»): the bar as the daily report has (logo, object, address, the date of the
 * export in bold, the dark theme), the summary (work types, on schedule, risk / behind, the whole period), the Gantt chart
 * (plan bar, fact inside it, today, the forecast past the deadline) and the table with plan, fact, deviation, the pace
 * needed and the forecast — the same numbers the page shows (src/schedule-page-v2.js gives them, nothing is counted again
 * here). Read-only: no buttons of editing, no links into the program; prints on A4 landscape (print → PDF).
 * Loaded with the object's report (index.html, data-lazy="export").
 */
(()=>{
 const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
 const dataUrl=v=>/^data:image\//i.test(String(v||""));
 const DAY=86400000;
 const MONTHS=["янв","фев","мар","апр","май","июн","июл","авг","сен","окт","ноя","дек"];
 const d2=n=>String(n).padStart(2,"0");
 const fmtMs=ms=>{if(ms==null||!Number.isFinite(ms))return"—";const d=new Date(ms);return d2(d.getUTCDate())+"."+d2(d.getUTCMonth()+1)+"."+d.getUTCFullYear()};
 const fmtIso=v=>{const p=String(v||"").slice(0,10).split("-");return p.length===3?p[2]+"."+p[1]+"."+p[0]:"—"};
 const num=v=>{const n=Number(v);return Number.isFinite(n)?n:0};
 const nfmt=v=>{const n=num(v);const s=Number.isInteger(n)?String(n):String(Number(n.toFixed(3)));const [a,b]=s.split(".");return a.replace(/\B(?=(\d{3})+(?!\d))/g," ")+(b?","+b:"")};
 const pct=v=>String(Number(num(v).toFixed(1))).replace(".",",")+"%";
 const icon=path=>'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+path+'</svg>';
 const MOON=icon('<path d="M20.5 14.5A8.5 8.5 0 0 1 9.5 3.5a8.5 8.5 0 1 0 11 11z"/>');
 const SUN=icon('<circle cx="12" cy="12" r="4.5"/><path d="M12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22M4.9 4.9l1.8 1.8M17.3 17.3l1.8 1.8M4.9 19.1l1.8-1.8M17.3 6.7l1.8-1.8"/>');
 const CALENDAR=icon('<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4M17 3v4M3 10h18"/>');
 const PIN=icon('<path d="M20 10c0 5-8 11-8 11S4 15 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/>');
 const THEME_KEY="ir-project.object-export-theme";
 const CSS=[
  ":root{--bg:#eef3f8;--card:#fff;--line:#dae5ee;--soft:#f4f8fb;--ink:#183b56;--muted:#6b8399;--plan:#cfe1f1;--planb:#9cc3e4;--good:#2e9d5b;--warn:#d99a16;--bad:#d24a3c;--neutral:#7f93a5;--accent:#236da6;--today:#d24a3c}",
  "html.ir-dark{--bg:#111417;--card:#1a1f25;--line:#313a44;--soft:#20262d;--ink:#e7edf3;--muted:#9aabb9;--plan:#23415c;--planb:#2f6c9f;--accent:#6fb2ea;color-scheme:dark}",
  "*{box-sizing:border-box}html,body{margin:0;padding:0;background:var(--bg);color:var(--ink);font:400 13px/1.4 Inter,'Segoe UI',Arial,sans-serif}",
  ".sx-top{position:sticky;top:0;z-index:20;background:var(--card);border-bottom:1px solid var(--line);box-shadow:0 4px 16px rgba(29,60,82,.075)}",
  ".sx-top-in{display:flex;align-items:center;gap:14px;max-width:1280px;margin:0 auto;padding:9px 18px;min-width:0}",
  ".sx-logo{display:block;flex:none;max-height:36px;max-width:150px;object-fit:contain}",
  ".sx-name{display:flex;flex-direction:column;gap:2px;flex:1 1 auto;min-width:0}.sx-name b{font:800 14px/1.3 inherit;font-family:inherit;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}",
  ".sx-name span{color:var(--muted);font-weight:600;font-size:11.5px;display:flex;align-items:center;gap:5px;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}.sx-name span svg{width:13px;height:13px;flex:none}",
  ".sx-date{display:inline-flex;flex:none;align-items:center;gap:7px;padding:7px 14px;border-radius:999px;background:#e3f0fb;border:1px solid #b9d7f0;color:#145f97;font-weight:800;white-space:nowrap}.sx-date svg{width:16px;height:16px}",
  "html.ir-dark .sx-date{background:#163b5c;border-color:#2f6c9f;color:#d4ebff}",
  ".sx-btn{flex:none;display:grid;place-items:center;width:38px;height:38px;border:1px solid var(--line);border-radius:10px;background:var(--card);color:var(--ink);cursor:pointer;font:800 12px/1 inherit;font-family:inherit}.sx-btn svg{width:20px;height:20px}.sx-btn:hover{background:var(--soft)}",
  ".sx-lang{width:auto;min-width:42px;padding:0 8px}",
  "main{max-width:1280px;margin:0 auto;padding:18px 20px 10px}",
  "h1{margin:0 0 4px;padding-left:14px;font-size:22px;font-weight:800}.sx-sub{margin:0 0 14px;padding-left:14px;color:var(--muted);font-size:12.5px}",
  ".sx-card{background:var(--card);border:1px solid var(--line);border-radius:13px;box-shadow:0 5px 18px rgba(24,62,89,.055);padding:16px;margin-bottom:16px}",
  ".sx-card h2{margin:0 0 12px;font-size:15px;font-weight:800}",
  ".sx-chain{display:block;margin-top:3px;color:var(--accent);font-size:10.5px;font-weight:700}",
  ".sx-sumh{margin:4px 0 8px;padding-left:14px;font-size:14px;font-weight:800;color:var(--ink)}.sx-sumh span{color:var(--accent)}",
  ".sx-sum{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px;margin-bottom:16px}",
  ".sx-m{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:11px 13px;display:flex;flex-direction:column;gap:3px}.sx-m span{color:var(--muted);font-size:11.5px;font-weight:600}.sx-m b{font-size:18px;font-weight:800}.sx-m small{color:var(--muted);font-size:11px}",
  ".sx-m.good b{color:var(--good)}.sx-m.bad b{color:var(--bad)}",
  ".sx-g{display:grid;grid-template-columns:minmax(220px,32%) 1fr;align-items:stretch}",
  ".sx-g-head{display:contents}.sx-g-corner{border-bottom:1px solid var(--line)}",
  ".sx-g-months{position:relative;height:44px;border-bottom:1px solid var(--line)}.sx-g-month{position:absolute;top:0;bottom:0;border-left:1px solid var(--line);padding:5px 0 0 5px;color:var(--muted);font-size:11px;font-weight:700;white-space:nowrap;overflow:hidden}",
  ".sx-g-label{padding:7px 10px 7px 0;border-bottom:1px solid var(--line);min-width:0}.sx-g-label b{display:block;font-size:12.5px;font-weight:700;overflow-wrap:anywhere}.sx-g-label span{display:block;color:var(--muted);font-size:11px;overflow-wrap:anywhere}",
  ".sx-g-track{position:relative;border-bottom:1px solid var(--line);min-height:44px}",
  ".sx-g-grid{position:absolute;top:0;bottom:0;border-left:1px dashed var(--line)}",
  ".sx-g-bar{position:absolute;top:13px;height:18px;border-radius:5px;background:var(--plan);border:1px solid var(--planb);overflow:hidden}",
  ".sx-g-fact{position:absolute;left:0;top:0;bottom:0;background:var(--neutral)}.tone-good .sx-g-fact{background:var(--good)}.tone-warn .sx-g-fact{background:var(--warn)}.tone-bad .sx-g-fact{background:var(--bad)}",
  ".sx-g-bar em{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;font-style:normal;font-size:10.5px;font-weight:800;color:var(--ink);text-shadow:0 0 3px var(--card)}",
  ".sx-g-fc{position:absolute;top:21px;height:0;border-top:2px dashed var(--bad)}.sx-g-fc i{position:absolute;right:-5px;top:-6px;width:10px;height:10px;border-radius:50%;background:var(--bad)}",
  ".sx-g-today{position:absolute;top:0;bottom:0;width:0;border-left:2px solid var(--today);z-index:2}.sx-g-today-l{position:absolute;top:23px;transform:translateX(-50%);background:var(--today);color:#fff;font-size:10px;font-weight:800;padding:1px 6px;border-radius:6px;white-space:nowrap;z-index:3}",
  ".sx-mg{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px 14px;margin:0 0 16px}.sx-mg figure{margin:0;min-width:0;border:1px solid var(--line);border-radius:9px;overflow:hidden;background:#fff;color:#183b56;break-inside:avoid}.sx-mg img{display:block;width:100%;height:auto}.sx-mg figcaption{display:flex;flex-wrap:wrap;justify-content:center;gap:0 8px;padding:5px 6px 7px;border-top:1px solid #e3eaf0;font-size:12.5px;text-align:center}.sx-mg figcaption span{color:#6b8399}.sx-mg em,.sx-g-mt{font-style:normal;font-weight:800;color:#c85a08}html.ir-dark .sx-g-mt{color:#ff9d52}",
  ".sx-ml{margin:0 0 10px}.sx-g-mt{text-align:center;line-height:1.25;position:absolute;top:0;bottom:0;display:flex;align-items:center;justify-content:center;font-size:11px;white-space:nowrap}",
  ".sx-legend{display:flex;flex-wrap:wrap;gap:16px;margin-top:12px;color:var(--muted);font-size:11.5px}.sx-legend span{display:inline-flex;align-items:center;gap:6px}.sx-legend i{display:inline-block;width:18px;height:10px;border-radius:3px}",
  ".sx-tw{overflow-x:auto}table{width:100%;border-collapse:collapse;font-size:12px}th,td{padding:7px 8px;border-bottom:1px solid var(--line);text-align:left;vertical-align:top}",
  "th{color:var(--muted);font-size:11px;font-weight:700;background:var(--soft);white-space:nowrap}td.n{text-align:right;white-space:nowrap}td.c{white-space:nowrap}td.cd{min-width:90px;max-width:150px;overflow-wrap:anywhere}td b{font-weight:700}td.cd strong,.sx-g-label strong{font-weight:800;color:var(--ink)}td small{display:block;color:var(--muted);font-size:11px;margin-top:2px}",
  ".sx-st{display:inline-block;padding:3px 9px;border-radius:999px;font-size:11px;font-weight:800;white-space:nowrap;background:var(--soft);color:var(--neutral)}",
  ".tone-good .sx-st{background:rgba(46,157,91,.13);color:var(--good)}.tone-warn .sx-st{background:rgba(217,154,22,.15);color:#a8740a}.tone-bad .sx-st{background:rgba(210,74,60,.13);color:var(--bad)}",
  "html.ir-dark .tone-warn .sx-st{color:#f0c060}",
  ".sx-dev-neg{color:var(--bad);font-weight:700}.sx-dev-pos{color:var(--good);font-weight:700}",
  ".sx-note{border-left:4px solid var(--accent)}.sx-note-t{white-space:pre-wrap;font-size:13px;line-height:1.5}",
  ".sx-rc{margin-top:5px;padding:5px 8px;border-radius:7px;background:var(--soft);font-size:11.5px;white-space:pre-wrap}.sx-rc b{font-weight:700}",
  ".sx-ext{display:flex;align-items:center;gap:6px;width:fit-content;max-width:100%;margin-top:4px;padding:3px 9px 3px 6px;border-radius:6px;border-left:3px solid #e08a1e;background:#fff7ec;color:#6f4210;font-style:normal;font-size:11px;font-weight:600;line-height:1.3}.sx-ext svg{flex:0 0 auto;width:14px;height:14px;color:#d27d14}.sx-ext span{min-width:0;overflow-wrap:anywhere}.sx-ext i{display:block;font-style:normal;font-size:8.5px;font-weight:700;letter-spacing:.05em;text-transform:uppercase;color:#b47328}html.ir-dark .sx-ext{background:#3a2814;color:#ffd9a6;border-left-color:#f0a040}html.ir-dark .sx-ext i,html.ir-dark .sx-ext svg{color:#f0a040}",
  ".sx-g-track.ext .sx-g-bar{background:repeating-linear-gradient(135deg,var(--plan) 0 6px,transparent 6px 10px);border-style:dashed}",
  ".sx-empty{padding:30px;text-align:center;color:var(--muted)}",
  ".sx-sign{display:flex;flex-wrap:wrap;align-items:flex-end;gap:10px 18px;font-size:13px}.sx-sign i{font-style:normal;color:var(--muted);font-size:11px;text-transform:uppercase;letter-spacing:.4px}.sx-sign b{font-weight:700}.sx-sign .ln{flex:1 1 140px;max-width:220px;border-bottom:1px solid var(--muted);height:18px}",
  ".sx-foot{max-width:1280px;margin:0 auto;padding:0 20px 24px;color:var(--muted);font-size:11px;text-align:right}",
  "@media screen and (max-width:820px){.sx-mg{grid-template-columns:1fr 1fr;gap:8px}.sx-sum{grid-template-columns:repeat(2,minmax(0,1fr))}.sx-g{grid-template-columns:42% 1fr}main{padding:12px 8px}.sx-card{padding:10px}.sx-top-in{flex-wrap:wrap;gap:9px;padding:7px 10px}.sx-logo{max-height:26px;max-width:90px}.sx-name{flex-basis:calc(100% - 140px)}.sx-date{order:3;padding:5px 11px;font-size:12px}.sx-lang{margin-left:auto}}",
  "@media print{@page{size:A4 landscape;margin:8mm}html,body,html.ir-dark,html.ir-dark body{background:#fff!important}.sx-top{position:static;box-shadow:none}.sx-btn{display:none!important}main{max-width:none;padding:0}.sx-card{box-shadow:none;break-inside:auto}.sx-brk{break-before:page}.sx-mg{gap:3mm 4mm;margin-bottom:3mm}.sx-mg img{height:43mm;object-fit:contain}.sx-mg figcaption{padding:3px 6px 4px}.sx-ml{margin-bottom:5px;break-before:avoid}.sx-m{box-shadow:none;break-inside:avoid}.sx-tw{overflow:visible}tr{break-inside:avoid}thead{display:table-header-group}h2{break-after:avoid}.sx-g-label,.sx-g-bar,.sx-g-months,.sx-g-corner{break-inside:avoid}main{padding-top:5mm!important}td .sx-ext{font-size:10px;overflow-wrap:normal;word-break:normal}*{-webkit-print-color-adjust:exact;print-color-adjust:exact}}"
 ].join("\n");

 // («Под флагом генподрядчика» — по настройке объекта, раздел «schedule»: src/contractor-flag.js, инженер 11.12.2026)
 async function companyLogo(objectId){
  try{
   const gc=window.irContractorFlag?await window.irContractorFlag.forPart(objectId,"schedule").catch(()=>null):null;
   const profile=gc?{name:gc.name,logo:gc.logoPath}:await irProject.company?.get?.();const path=String(profile?.logo||"");
   if(!path)return{logo:"",name:String(profile?.name||"")};
   const src=dataUrl(path)?path:await irProject.images.read(path).catch(()=>"");
   return{logo:dataUrl(src)?src:"",name:String(profile?.name||"")}
  }catch(_e){return{logo:"",name:""}}
 }

 // The months of the chart: from the first of the month of the earliest start to the end of the month of the latest date.
 function range(items,today){
  // прогноз окончания на диаграмме не рисуется (инженер 01.12.2026 «не выводи так в графике прогноз окончания»), он — в таблице
  const ms=[];for(const x of items)ms.push(x.start,x.end);
  const lo0=Math.min(...ms),hi0=Math.max(...ms,today>=Math.min(...ms)?Math.min(today,Math.max(...ms)+92*DAY):-Infinity);
  const a=new Date(lo0),b=new Date(hi0);
  const lo=Date.UTC(a.getUTCFullYear(),a.getUTCMonth(),1),hi=Date.UTC(b.getUTCFullYear(),b.getUTCMonth()+1,1);
  return{lo,hi}
 }
 // the 3D scheme by months (src/schedule-months.js) inside the chart: the pictures over the bars, the tonnage in a row under its months
 const tn3=v=>{const [a,b]=(Math.round(num(v)*1000)/1000).toFixed(3).split(".");return a.replace(/\B(?=(\d{3})+(?!\d))/g,"\u00a0")+","+b+"\u00a0т"};
 function monthPics(M){
  if(!M||!M.months||!M.months.length)return"";
  const n=M.months.length,c=n===1?1:n===2||n===4?2:n>9?4:3;
  return'<div class="sx-mg"'+(c===3?"":' style="grid-template-columns:repeat('+c+',minmax(0,1fr))"')+'>'+M.months.map(m=>'<figure><img src="'+esc(m.img)+'" alt="'+esc(m.name)+'"><figcaption><b>'+esc(m.name)+'</b><em>'+esc(m.text||tn3(m.t))+'</em><span>всего '+esc(pct(m.pct))+'</span></figcaption></figure>').join("")+'</div>'+
   '<div class="sx-legend sx-ml"><span><i style="background:#d2600a"></i>Монтаж месяца</span><span><i style="background:#6f7d8a"></i>Смонтировано ранее</span><span><i style="background:#e1e7ec"></i>Ещё не смонтировано</span>'+(M.none>.0005||M.noneText?'<span>Не отмечено: '+esc(M.noneText||tn3(M.none))+'</span>':"")+'</div>'
 }
 // brk — in print from a new page: the pictures do not fit under what stands above
 function gantt(items,today,M,brk){
  const timed=items.filter(x=>x.start!=null&&x.end!=null&&x.end>=x.start);
  if(!timed.length)return M?'<section class="sx-card'+(M&&brk?" sx-brk":"")+'"><h2>Диаграмма графика</h2>'+monthPics(M)+'</section>':"";
  const {lo,hi}=range(M&&M.months.length?timed.concat([{start:Date.parse(M.months[0].key+"-01T00:00:00Z"),end:Date.parse(M.months[M.months.length-1].key+"-01T00:00:00Z")}]):timed,today),span=hi-lo,pos=ms=>Math.max(0,Math.min(100,(ms-lo)/span*100));
  const months=[];for(let d=new Date(lo);d.getTime()<hi;d=new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,1)))months.push(d.getTime());
  const showYear=new Date(lo).getUTCFullYear()!==new Date(hi-1).getUTCFullYear();
  const monthHtml=months.map((m,i)=>{const next=months[i+1]||hi,d=new Date(m);return'<div class="sx-g-month" style="left:'+pos(m).toFixed(3)+'%;width:'+(pos(next)-pos(m)).toFixed(3)+'%">'+MONTHS[d.getUTCMonth()]+(showYear||d.getUTCMonth()===0||i===0?" "+d.getUTCFullYear():"")+'</div>'}).join("");
  const grid=months.slice(1).map(m=>'<div class="sx-g-grid" style="left:'+pos(m).toFixed(3)+'%"></div>').join("");
  const todayIn=today>=lo&&today<hi;
  const todayLine=todayIn?'<div class="sx-g-today" style="left:'+pos(today).toFixed(3)+'%"></div>':"";
  const tons=M&&M.months.length?'<div class="sx-g-label"><b>Монтаж по месяцам'+(M.show?' · '+esc(M.show.join(", ")):"")+'</b><span>всего '+esc(M.totalText||tn3(M.total))+'</span></div><div class="sx-g-track">'+grid+M.months.map(m=>{const a=Date.parse(m.key+"-01T00:00:00Z"),d=new Date(a),b=Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,1);return'<div class="sx-g-mt" style="left:'+pos(a).toFixed(3)+'%;width:'+(pos(b)-pos(a)).toFixed(3)+'%">'+(m.text||tn3(m.t)).split(" · ").map(esc).join("<br>")+'</div>'}).join("")+'</div>':"";
  const rows=timed.map((x,i)=>{
   const a=x.a||{},l=pos(x.start),r=pos(x.end+DAY),w=Math.max(.4,r-l);
   const fill=x.service?(a.completed?100:0):num(a.factPct);
   const label=w<7?"":x.service?(a.completed?"выполнено":""):(a.plan>0?pct(a.factPct):"");
   const fc=false&&!x.service&&a.forecastMs!=null&&a.forecastMs>x.end?'<div class="sx-g-fc" style="left:'+r.toFixed(3)+'%;width:'+Math.max(0,pos(a.forecastMs+DAY)-r).toFixed(3)+'%" title="Прогноз окончания '+esc(fmtMs(a.forecastMs))+'"><i></i></div>':"";
   const tip=x.name+": "+fmtMs(x.start)+" — "+fmtMs(x.end)+(x.service?"":(a.plan>0?", выполнено "+pct(a.factPct):""));
   return'<div class="sx-g-label"><b>'+esc((i+1)+". "+x.name)+'</b>'+(x.external?'<em class="sx-ext"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 21h18M5 21V7l7-4 7 4v14M9 21v-5h6v5M9 10h.01M15 10h.01"/></svg><span>'+esc(x.executor||"Генподрядчик")+'</span></em>':"")+'<span>'+(x.service?"Услуга":'<strong>'+esc(x.code||"—")+'</strong>'+(x.code2?" · "+esc(x.code2):"")+(x.contracts||[]).map(t=>" · "+esc(t)).join(""))+'</span><span>'+esc(fmtMs(x.start)+" — "+fmtMs(x.end))+'</span></div>'+
    '<div class="sx-g-track'+(x.external?' ext':'')+' tone-'+esc(a.tone||"neutral")+'">'+grid+todayLine+
    '<div class="sx-g-bar" style="left:'+l.toFixed(3)+'%;width:'+w.toFixed(3)+'%" title="'+esc(tip)+'"><div class="sx-g-fact" style="width:'+fill.toFixed(2)+'%"></div><em>'+esc(label)+'</em></div>'+fc+'</div>'
  }).join("");
  return'<section class="sx-card'+(M&&brk?" sx-brk":"")+'"><h2>Диаграмма графика</h2>'+monthPics(M)+'<div class="sx-g"><div class="sx-g-corner"></div><div class="sx-g-months">'+monthHtml+(todayIn?'<div class="sx-g-today-l" style="left:'+pos(today).toFixed(3)+'%">Сегодня</div>':"")+'</div>'+tons+rows+'</div>'+
   '<div class="sx-legend"><span><i style="background:var(--plan);border:1px solid var(--planb)"></i>Плановый срок</span><span><i style="background:var(--good)"></i>Выполнено — по графику</span><span><i style="background:var(--warn)"></i>Есть риск</span><span><i style="background:var(--bad)"></i>Отставание / срок истёк</span><span><i style="border-top:2px dashed var(--bad);height:0;border-radius:0"></i>Прогноз окончания позже срока</span>'+(todayIn?'<span><i style="width:2px;height:12px;background:var(--today)"></i>Сегодня, '+esc(fmtMs(today))+'</span>':"")+'</div></section>'
 }
 function table(items){
  const head='<tr><th>№</th><th>Вид работы</th><th>Шифр, договор</th><th>Срок</th><th>План</th><th>Выполнено</th><th>Осталось</th><th>План на сегодня</th><th>Отклонение</th><th>Нужно в день</th><th>Прогноз окончания</th><th>Статус</th></tr>';
  const rows=items.map((x,i)=>{
   const a=x.a||{},days=x.start!=null&&x.end!=null&&x.end>=x.start?Math.floor((x.end-x.start)/DAY)+1:0;
   const base='<td class="n">'+(i+1)+'</td><td><b>'+esc(x.name)+'</b>'+(x.external?'<em class="sx-ext"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 21h18M5 21V7l7-4 7 4v14M9 21v-5h6v5M9 10h.01M15 10h.01"/></svg><span>'+esc(x.executor||"Генподрядчик")+'</span></em>':"")+(a.note?'<small>'+esc(a.note)+'</small>':"")+(x.comment?'<div class="sx-rc"><b>Комментарий:</b> '+esc(x.comment)+'</div>':"")+'</td><td class="cd">'+(x.service?"Услуга":'<strong>'+esc(x.code||"—")+'</strong>')+(!x.service&&x.code2?'<small>'+esc(x.code2)+'</small>':"")+(x.contracts||[]).map(t=>'<small>'+esc(t)+'</small>').join("")+'</td>'+
    '<td class="c">'+esc(fmtMs(x.start))+' —<br>'+esc(fmtMs(x.end))+(days?'<small>'+days+' дн.</small>':"")+'</td>';
   const st='<td><span class="sx-st">'+esc(a.status||"—")+'</span></td>';
   if(x.service)return'<tr class="tone-'+esc(a.tone||"neutral")+'">'+base+'<td colspan="7">'+(a.completed?"Выполнено"+(a.doneDate?" "+esc(fmtIso(a.doneDate)):""):"Не выполнено")+'</td>'+st+'</tr>';
   const u=x.unit||"ед.",has=a.plan>0,dev=num(a.deviation),v=n=>nfmt(n)+" "+u;
   if(x.external&&!has)return'<tr class="tone-'+esc(a.tone||"neutral")+'">'+base+'<td class="n">—</td><td class="n">'+pct(a.factPct)+'</td><td class="n">'+pct(100-num(a.factPct))+'</td><td class="n">'+pct(a.planPct)+'</td><td class="n '+(dev<-3?"sx-dev-neg":dev>=0?"sx-dev-pos":"")+'">'+(dev>=0?"+":"")+pct(dev)+(num(a.lagDays)>0?'<small>−'+a.lagDays+' дн.</small>':"")+'</td><td class="n">—</td><td class="c">—</td><td><span class="sx-st">'+esc(a.status||"—")+'</span></td></tr>';
   const need=Number.isFinite(a.need)?(a.need>0?v(a.need):"—"):(a.remain>0?"срок истёк":"—");
   return'<tr class="tone-'+esc(a.tone||"neutral")+'">'+base+'<td class="n">'+esc(has?v(a.plan):"—")+'</td><td class="n">'+esc(v(a.fact))+(has?'<small>'+pct(a.factPct)+'</small>':"")+'</td><td class="n">'+esc(has?v(a.remain):"—")+'</td>'+
    '<td class="n">'+(has?pct(a.planPct):"—")+'</td><td class="n '+(has?(dev<-3?"sx-dev-neg":dev>=0?"sx-dev-pos":""):"")+'">'+(has?(dev>=0?"+":"")+pct(dev):"—")+(num(a.lagDays)>0?'<small>−'+a.lagDays+' дн.</small>':"")+'</td>'+
    '<td class="n">'+esc(need)+'</td><td class="c">'+esc(a.forecast||"—")+'</td>'+st+'</tr>'
  }).join("");
  return'<section class="sx-card"><h2>Плановые сроки и выполнение</h2><div class="sx-tw"><table><thead>'+head+'</thead><tbody>'+rows+'</tbody></table></div></section>'
 }
 // Summary: our works and the works of other organisations separately (engineer 01.12.2026 «отдельно надо вывести по другим организациям»).
 // Block headings are the organisations themselves (engineer 01.12.2026 «не наши работы, а прям организации поставь»).
 function summaries(items,today,ourName){
  const ext=items.filter(x=>x.external),own=items.filter(x=>!x.external);
  if(!ext.length)return summary(items,today);
  const by=new Map();for(const x of ext){const k=String(x.executor||"Генподрядчик").trim()||"Генподрядчик";if(!by.has(k))by.set(k,[]);by.get(k).push(x)}
  // «Фирма — Монтаж», «Фирма — Изготовление» (инженер 01.12.2026 «пропиши какая фирма монтаж, какая изготовление»)
  const kind=list=>{const k=[];if(list.some(x=>/изготов/i.test(x.name||"")))k.push("Изготовление");if(list.some(x=>/монтаж/i.test(x.name||"")))k.push("Монтаж");return k.length?" — "+k.join(", "):""};
  const head=(name,list)=>'<h2 class="sx-sumh">'+esc(name)+'<span>'+esc(kind(list))+'</span></h2>';
  return(own.length?head(String(ourName||"").trim()||"Наша организация",own)+summary(own,today):"")+
   [...by].map(([k,list])=>head(k,list)+summary(list,today)).join("")
 }
 function summary(items,today){
  const m=(label,value,sub,cls)=>'<div class="sx-m'+(cls?" "+cls:"")+'"><span>'+esc(label)+'</span><b>'+esc(value)+'</b>'+(sub?'<small>'+esc(sub)+'</small>':"")+'</div>';
  const tone=t=>items.filter(x=>(x.a||{}).tone===t).length;
  const done=items.filter(x=>x.a&&(x.service?x.a.completed:x.a.plan>0&&x.a.factPct>=99.999)).length;
  const starts=items.map(x=>x.start).filter(v=>v!=null),ends=items.map(x=>x.end).filter(v=>v!=null);
  const lo=starts.length?Math.min(...starts):null,hi=ends.length?Math.max(...ends):null,left=hi!=null?Math.max(0,Math.ceil((hi-today)/DAY)):0;
  const warn=tone("warn"),bad=tone("bad");
  // «Выполнено, %» вместо «По графику» (инженер 01.12.2026): факт к плану по строкам с планом; в тоннах — по тоннам, иначе среднее процентов
  const doneTile=()=>{const w=items.filter(x=>!x.service&&num((x.a||{}).plan)>0);if(!w.length)return m("Выполнено","—","нет плана");const tn=w.filter(x=>/^(т|тн|тонн[аы]?)\.?$/i.test(String(x.unit||"").trim()));const pick=tn.length?tn:w;const P=tn.length?tn.reduce((t,x)=>t+num(x.a.plan),0):0;const f=tn.length?Math.min(100,tn.reduce((t,x)=>t+num(x.a.fact),0)/P*100):pick.reduce((t,x)=>t+num(x.a.factPct),0)/pick.length;const pl=tn.length?tn.reduce((t,x)=>t+num(x.a.plan)*num(x.a.planPct)/100,0)/P*100:pick.reduce((t,x)=>t+num(x.a.planPct),0)/pick.length;const r1=v=>nfmt(Math.round(v*10)/10);return m("Выполнено",r1(f)+"%","по плану на сегодня должно быть "+r1(pl)+"%",f+3>=pl?"good":"bad")};
  const lagTop=items.reduce((t,x)=>num((x.a||{}).lagDays)>num((t&&t.a||{}).lagDays)?x:t,null),maxLag=lagTop?num(lagTop.a.lagDays):0,lagName=lagTop?String(lagTop.name||""):"";
  // Total tonnage to mount / to fabricate: the plan of the rows in tonnes whose name says «монтаж» / «изготов».
  const isT=u=>/^(т|тн|тонн[аы]?)\.?$/i.test(String(u||"").trim());
  const tons=re=>{const r=items.filter(x=>!x.service&&isT(x.unit)&&re.test(String(x.name||""))&&num((x.a||{}).plan)>0);return{n:r.length,t:r.reduce((s,x)=>s+num(x.a.plan),0),f:r.reduce((s,x)=>s+num(x.a.fact),0)}};
  const r2=x=>nfmt(Math.round(x*100)/100),ton=(label,v,done)=>v.t>0?m(label,r2(v.t)+" т",done+" "+r2(v.f)+" т · остаток "+r2(Math.max(0,v.t-v.f))+" т"):"";
  const mount=tons(/монтаж/i),fab=tons(/изготов/i);
  return'<div class="sx-sum">'+ton("Общий тоннаж к монтажу",mount,"смонтировано")+ton("Общий тоннаж к изготовлению",fab,"изготовлено")+doneTile()+
   m("Отставание, дней",maxLag>0?maxLag+" дн.":"0",maxLag>0?"":"отставания нет",maxLag>0?"bad":"")+
   m("Общий период",lo!=null&&hi!=null?Math.floor((hi-lo)/DAY)+1+" дн.":"—",lo!=null&&hi!=null?fmtMs(lo)+" — "+fmtMs(hi):"")+m("До общего срока",hi==null?"—":left?left+" дн.":"срок наступил",hi!=null?"на "+fmtMs(today):"")+'</div>'
 }
 const safe=v=>JSON.stringify(v).replace(/</g,"\\u003c").replace(/\u2028/g,"\\u2028").replace(/\u2029/g,"\\u2029");
 // o: {object, items:[{name, code, unit, start, end (ms, UTC midnight), service, a (the page's analysis)}], today (ms), company:{logo,name}, kk}
 // кто выгрузил (инженер 01.12.2026 «кто выгружает фио и должность ставить надо»)
 function signHtml(s){const fio=String(s&&s.fio||"").trim(),pos=String(s&&s.position||"").trim();if(!fio&&!pos)return"";
  return'<section class="sx-card sx-sign"><i>Выгрузил</i>'+(pos?'<b>'+esc(pos)+'</b>':"")+'<span class="ln"></span>'+(fio?'<b>'+esc(fio)+'</b>':"")+'</section>'}
 const SIGN_KEY="ir-schedule-signer";
 function askSigner(){return new Promise(done=>{
  let saved={};try{saved=JSON.parse(localStorage.getItem(SIGN_KEY)||"{}")||{}}catch{}
  let label="";try{label=localStorage.getItem("ir-account-label")||""}catch{}
  const parts=label&&label!=="Войти"?label.split(" · "):[];
  const fio0=saved.fio||parts[0]||"",pos0=saved.position||parts[1]||"";
  const d=document.createElement("dialog");d.className="schedule-dialog";
  d.innerHTML='<form method="dialog" style="min-width:min(420px,86vw)"><div class="form-heading"><div><h2>Кто выгружает</h2><p class="form-subtitle">ФИО и должность будут указаны в выгруженном графике</p></div></div>'+
   '<label>ФИО<input type="text" name="fio" required placeholder="Например, Иванов И. И."></label><label>Должность<input type="text" name="position" required placeholder="Например, Инженер ПТО"></label>'+
   '<div class="actions"><button type="button" data-x>Отмена</button><button type="submit" class="primary">Выгрузить</button></div></form>';
  document.body.appendChild(d);const f=d.querySelector("form");f.elements.fio.value=fio0;f.elements.position.value=pos0;
  const end=v=>{try{d.close()}catch{}d.remove();done(v)};
  d.querySelector("[data-x]").onclick=()=>end(null);d.addEventListener("cancel",ev=>{ev.preventDefault();end(null)});
  f.onsubmit=ev=>{ev.preventDefault();const v={fio:f.elements.fio.value.replace(/\s+/g," ").trim(),position:f.elements.position.value.replace(/\s+/g," ").trim()};
   try{localStorage.setItem(SIGN_KEY,JSON.stringify(v))}catch{}end(v)};
  d.showModal();(fio0?f.elements.position:f.elements.fio).focus()})}
 function build(o){
  const nonce=btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(16))));
  const object=o.object||{},objectName=String(object.name||object.short_name||"Объект"),shortName=String(object.short_name||object.name||"Объект").trim();
  const address=String(object.address||"").trim(),company=o.company||{},today=o.today,items=o.items||[];
  const dateText=fmtMs(today);
  const title="График работ на "+dateText+"г., "+shortName;
  const bar='<header class="sx-top"><div class="sx-top-in">'+(company.logo?'<img class="sx-logo" src="'+esc(company.logo)+'" alt="Логотип">':"")+
   '<div class="sx-name"><b>'+esc(objectName)+'</b><span>'+(address?PIN+esc(address):(company.name?esc(company.name)+" · ":"")+"График работ")+'</span></div>'+
   '<span class="sx-date">'+CALENDAR+'График на '+esc(dateText)+'г.</span>'+
   (o.kk?'<button type="button" class="sx-btn sx-lang" id="ir-export-lang" title="Қазақша" aria-label="Қазақша" aria-pressed="false" lang="kk">ҚАЗ</button>':"")+
   '<button type="button" class="sx-btn" id="ir-export-theme" title="Тёмная тема" aria-label="Тёмная тема" aria-pressed="false">'+MOON+'</button></div></header>';
  const note=String(o.comment||"").trim(),noteHtml=note?'<section class="sx-card sx-note"><h2>Комментарий к графику</h2><div class="sx-note-t">'+esc(note)+'</div></section>':"";
  const content=items.length?summaries(items,today,company.name)+noteHtml+gantt(items,today,o.months,Boolean(note)||items.some(x=>x.external)||(o.months?.months?.length||0)>6)+table(items):noteHtml+'<section class="sx-card"><div class="sx-empty">График работ пока не заполнен</div></section>';
  const body=bar+'<main><h1>График работ</h1><p class="sx-sub">'+(company.name?esc(company.name)+" · ":"")+'План, факт, темп выполнения и прогноз по срокам на '+esc(dateText)+'г.</p>'+content+signHtml(o.signer)+'</main>'+
   '<div class="sx-foot"><span>Выгружено из IR Project</span> <span>'+esc(new Date().toLocaleString("ru-RU"))+'</span> · <span>Только для просмотра</span></div>';
  const scripts='<script nonce="'+nonce+'">(function(){var b=document.getElementById("ir-export-theme"),k='+JSON.stringify(THEME_KEY)+',moon='+JSON.stringify(MOON)+',sun='+JSON.stringify(SUN)+';'+
   'function paint(d){document.documentElement.classList.toggle("ir-dark",d);document.documentElement.classList.remove("ir-dark-wait");b.innerHTML=d?sun:moon;b.title=d?"Светлая тема":"Тёмная тема";b.setAttribute("aria-label",b.title);b.setAttribute("aria-pressed",String(d))}'+
   'var d=false;try{d=localStorage.getItem(k)==="dark"}catch(e){}paint(d);'+
   'b.addEventListener("click",function(){d=!document.documentElement.classList.contains("ir-dark");paint(d);try{localStorage.setItem(k,d?"dark":"light")}catch(e){}});'+
   'addEventListener("beforeprint",function(){document.documentElement.classList.remove("ir-dark")});addEventListener("afterprint",function(){if(d)document.documentElement.classList.add("ir-dark")})})();'+
   (o.kk?'(function(){var K=('+o.kk.runtime.toString()+')('+safe(o.kk.dict)+','+safe(o.kk.patterns)+'),b=document.getElementById("ir-export-lang"),key="ir-project.object-export-lang",main=K.make(document),on=false;'+
    'function paint(){main.set(on);b.textContent=on?"РУС":"ҚАЗ";b.title=on?"Орысша":"Қазақша";b.setAttribute("lang",on?"ru":"kk");b.setAttribute("aria-label",b.title);b.setAttribute("aria-pressed",String(on))}'+
    'try{on=localStorage.getItem(key)==="kk"}catch(e){}if(on)paint();b.addEventListener("click",function(){on=!on;paint();try{localStorage.setItem(key,on?"kk":"ru")}catch(e){}})})();':"")+
   '</script>';
  const csp="default-src &#39;none&#39;; style-src &#39;unsafe-inline&#39;; img-src data:; font-src data:; script-src &#39;nonce-"+nonce+"&#39;; connect-src &#39;none&#39;; object-src &#39;none&#39;";
  const early='<style>html.ir-dark-wait,html.ir-dark-wait body{background:#111417!important}html.ir-dark-wait body>*{visibility:hidden!important}</style><script nonce="'+nonce+'">try{if(localStorage.getItem('+JSON.stringify(THEME_KEY)+')==="dark"){document.documentElement.classList.add("ir-dark-wait");setTimeout(function(){document.documentElement.classList.remove("ir-dark-wait")},4000)}}catch(e){}</script>';
  return'<!doctype html><html lang="ru"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="'+csp+'"><title>'+esc(title)+'</title>'+early+
   '<style>'+CSS+'</style></head><body>'+body+scripts+'</body></html>'
 }
 const fileSafe=s=>String(s||"").replace(/[\\/:*?"<>|\u0000-\u001f]+/g," ").replace(/\s+/g," ").trim().slice(0,120);
 async function save(o){
  const signer=o.signer||await askSigner();if(!signer)return null;
  const company=await companyLogo(o.object&&o.object.id);
  const kk=window.irReportKk&&typeof window.irReportKk.runtime==="function"?window.irReportKk:null;
  const today=o.today??(()=>{const d=new Date();return Date.UTC(d.getFullYear(),d.getMonth(),d.getDate())})();
  const months=typeof o.months==="function"?await o.months():o.months;const html=build({...o,months,today,company,kk,signer});
  const object=o.object||{},name=fileSafe(object.short_name||object.name||"Объект");
  const fileName=["График работ",fileSafe(company.name||""),name].map(x=>x.replace(/[.\s]+$/,"")).filter(Boolean).join(". ")+".html";
  const result=await irProject.reportExport.html(html,fileName);
  if(result&&typeof window.irProjectNotice==="function")window.irProjectNotice("График работ сохранён в HTML. Файл только для просмотра, печатается на А4 (альбом).","success");
  return result
 }
 // PDF — та же страница, что HTML, печатью программы на А4 (альбом) через ai-documents:exec-export (инженер 02.12.2026
 // «выгрузку в пдф сделай», «чтобы смотрелось также красиво как в html»); окно печати без скриптов — светлая тема.
 async function savePdf(o){
  const signer=o.signer||await askSigner();if(!signer)return null;
  const company=await companyLogo(o.object&&o.object.id);
  const kk=window.irReportKk&&typeof window.irReportKk.runtime==="function"?window.irReportKk:null;
  const today=o.today??(()=>{const d=new Date();return Date.UTC(d.getFullYear(),d.getMonth(),d.getDate())})();
  const months=typeof o.months==="function"?await o.months():o.months;const html=build({...o,months,today,company,kk,signer});
  const object=o.object||{},name=fileSafe(object.short_name||object.name||"Объект");
  const fileName=["График работ",fileSafe(company.name||""),name].map(x=>x.replace(/[.\s]+$/,"")).filter(Boolean).join(". ");
  const result=await irProject.ai.invoke("ai-documents:exec-export",{format:"pdf",name:fileName,html});
  if(result&&typeof window.irProjectNotice==="function")window.irProjectNotice("График работ сохранён в PDF (А4, альбом).","success");
  return result
 }
 // Excel: разделы «Монтаж» и «Изготовление», сроки и объёмы (src/schedule-excel.js — канал ai-settings:schedule-excel)
 function excelModel(o,company,signer){
  const items=o.items||[],today=o.today,iso=ms=>ms==null?"":new Date(ms).toISOString().slice(0,10);
  const r2=v=>{const n=Number(v);return Number.isFinite(n)?Math.round(n*100)/100:null},r1=v=>{const n=Number(v);return Number.isFinite(n)?Math.round(n*10)/10:null};
  const ours=String(company.name||"").trim()||"Наша организация";
  const rowOf=(x,n)=>{const a=x.a||{};return{n,name:x.name,org:x.external?(x.executor||"Генподрядчик"):ours,code:[x.code||"",x.code2||""].concat(x.contracts||[]).filter(Boolean).join("\n"),start:iso(x.start),end:iso(x.end),unit:x.service?"услуга":(a.unit||x.unit||""),
   plan:a.plan>0?r2(a.plan):null,fact:a.plan>0?r2(a.fact):null,remain:a.plan>0?r2(a.remain):null,pct:a.plan>0?r1(a.factPct):null,status:x.service?(a.completed?"Выполнено":"Не выполнено"):"",tone:a.tone||""}};
  const all=items.map((x,i)=>({x,n:i+1})),fab=all.filter(({x})=>/изготов/i.test(x.name||"")),mount=all.filter(({x})=>!/изготов/i.test(x.name||""));
  const object=o.object||{},name=String(object.short_name||object.name||"Объект").trim();
  return{sheet:"График работ",title:"График работ — "+name,subtitle:[ours,String(object.address||"").trim(),"на "+fmtMs(today)+"г."].filter(Boolean).join(" · "),
   today:iso(today),sections:[mount.length?{title:"Монтаж",rows:mount.map(({x},i)=>rowOf(x,i+1))}:null,fab.length?{title:"Изготовление",rows:fab.map(({x},i)=>rowOf(x,mount.length+i+1))}:null].filter(Boolean),signer}
 }
 async function saveExcel(o){
  const signer=o.signer||await askSigner();if(!signer)return null;
  const company=await companyLogo(o.object&&o.object.id);
  const today=o.today??(()=>{const d=new Date();return Date.UTC(d.getFullYear(),d.getMonth(),d.getDate())})();
  const object=o.object||{},name=fileSafe(object.short_name||object.name||"Объект");
  const fileName=["График работ",fileSafe(company.name||""),name].map(x=>x.replace(/[.\s]+$/,"")).filter(Boolean).join(". ");
  const months=typeof o.months==="function"?await o.months():o.months;
  const result=await irProject.ai.invoke("ai-settings:schedule-excel",{...excelModel({...o,today,months:null},company,signer),months:months||null,fileName});
  if(result&&typeof window.irProjectNotice==="function")window.irProjectNotice("График работ сохранён в Excel.","success");
  return result
 }
 window.irScheduleHtml={save,savePdf,build,saveExcel,excelModel,askSigner,companyLogo,fileSafe};
})();
