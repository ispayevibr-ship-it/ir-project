"use strict";
/*
 * IR Project: the montage scheme as one HTML file for viewing without the program — the same 3D (views, colours,
 * labels, sizes, element selection), filters by kinds, statuses and levels, search, the element card and the progress
 * by the marks register; nothing can be changed. The header carries the company (name, logo), the object and its
 * address. Three.js, the 3D module and the catalog of structure types are put into the file, so it opens offline.
 * window.irSchemeHtmlExport.save(data) — data is gathered by the scheme page (src/scheme-page.js).
 */
(function(){
 var esc=function(v){return String(v==null?"":v).replace(/[&<>"']/g,function(c){return{"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]})};
 var dataUrl=function(v){return /^data:image\/(?:png|jpe?g|webp|gif|svg\+xml)[;,]/i.test(String(v||""))};
 // Scripts are read from the files the program itself loaded (the hot update folder or the installed app).
 function scriptUrl(name){
  var s=[].slice.call(document.scripts).find(function(x){return x.src&&x.src.split("?")[0].endsWith("/"+name)});
  return s?s.src:"./"+name
 }
 async function text(url){var r=await fetch(url,{cache:"no-store"});if(!r.ok)throw Error("Не прочитан файл "+url);return r.text()}
 // The styles of the 3D view (.ir-three-…) as the program has them now.
 function threeCss(){
  // (a rule whose every property a later rule of the same selector gives again is left out — the later one wins there
  // anyway, whatever stands between; the same rule twice once; the spaces of the text out: «уменьши размер схемы
  // выгружаемой, удали стили если повторно друг на друга наложены», the engineer, 03.11.2026)
  var out=[],seen=new Set();
  [].slice.call(document.styleSheets).forEach(function(sheet){
   var rules;try{rules=sheet.cssRules}catch(_e){return}
   [].slice.call(rules||[]).forEach(function(r){if(!/ir-three/.test(r.cssText))return;
    if(r.type===1&&r.style){var ps=[],imp=[];for(var i=0;i<r.style.length;i++){ps.push(r.style[i]);if(r.style.getPropertyPriority(r.style[i]))imp.push(r.style[i])}out.push({sel:r.selectorText,ps:ps,imp:imp,text:r.cssText})}
    else if(!seen.has(r.cssText)){seen.add(r.cssText);out.push({text:r.cssText})}})
  });
  var keep=out.map(function(o,i){if(!o.ps)return true;
   for(var j=i+1;j<out.length;j++){var l=out[j];if(!l.ps||l.sel!==o.sel)continue;
    if(l.text===o.text)return false;
    if(o.ps.every(function(p){return l.ps.indexOf(p)>=0&&(o.imp.indexOf(p)<0||l.imp.indexOf(p)>=0)}))return false}
   return true});
  return out.filter(function(o,i){return keep[i]}).map(function(o){return o.text.replace(/\s*\{\s*/,"{").replace(/;\s+/g,";").replace(/\s*\}\s*$/,"}")}).join("\n")
 }
 async function logoOf(company){
  var logo=String(company&&company.logo||"");if(!logo)return"";if(dataUrl(logo))return logo;
  try{var src=await window.irProject.images.read(logo);return dataUrl(src)?src:""}catch(_e){return""}
 }
 var inline=function(code){return String(code).replace(/<\/(script)/gi,"<\\/$1")};
 var LS=String.fromCharCode(0x2028),PS=String.fromCharCode(0x2029);
 var json=function(v){return JSON.stringify(v).replace(/</g,"\\u003c").split(LS).join("\\u2028").split(PS).join("\\u2029")};
 var safeFile=function(v){return String(v||"Монтажная схема").replace(/[<>:"/\\|?*\u0000-\u001f]/g,"_").trim().slice(0,90)||"Монтажная схема"};

 var PAGE_CSS=[
  // Without scripts the page is an ordinary scrolling document: the window layout, the toolbar and the panels need the 3D.
  "html:not(.js) .stage-bar,html:not(.js) .side,html:not(.js) .card{display:none!important}",
  ".still{padding:12px;max-width:1100px;margin:0 auto}.still-note{margin:0 0 12px;padding:10px 12px;background:#fff8e6;border:1px solid #f0d48a;border-radius:10px;font-size:13px}",
  ".still figure{margin:0 0 14px;background:#fff;border:1px solid var(--line);border-radius:10px;overflow:hidden}.still img{display:block;width:100%;height:auto}",
  ".still figcaption{padding:6px 10px;font-size:12.5px;color:var(--muted)}.still h2{font-size:16px;margin:18px 0 8px}",
  ".still details{background:#fff;border:1px solid var(--line);border-radius:10px;margin-bottom:8px}.still summary{padding:9px 12px;cursor:pointer}.still summary span{color:var(--muted);font-size:12.5px}",
  ".still-table{overflow-x:auto}.still table{width:100%;border-collapse:collapse;font-size:12.5px}.still th,.still td{padding:5px 8px;border-top:1px solid #eef2f7;text-align:left;vertical-align:top}",
  ".still th{color:var(--muted);font-weight:600;white-space:nowrap}.still td small{display:block;color:var(--muted)}.still td:nth-child(4),.still td:nth-child(5){white-space:nowrap;font-variant-numeric:tabular-nums}",
  ":root{--bg:#eef2f7;--card:#fff;--ink:#17233a;--muted:#5d6b80;--line:#dbe3ee;--accent:#1f5fbf;--ok:#1f8a4c;--part:#c98a0b;--wait:#7a8699;color-scheme:light}",
  "*{box-sizing:border-box}html,body{margin:0}html.js,html.js body{height:100%}body{background:var(--bg);color:var(--ink);font:14px/1.4 'Segoe UI',system-ui,-apple-system,sans-serif}",
  ".hx{display:flex;flex-direction:column;align-items:center;text-align:center;gap:3px;padding:12px 20px;background:var(--card);border-bottom:1px solid var(--line)}",
  ".hx-co img{display:block;max-height:54px;max-width:150px;object-fit:contain}",
  ".hx-pt{display:flex;align-items:center;justify-content:center;gap:10px;text-align:left}.hx-pt img{display:block;max-height:54px;max-width:150px;object-fit:contain}.hx-pt span{font-size:15px;font-weight:700;line-height:1.25;max-width:680px}",
  ".hx h1{margin:4px 0 0;font-size:15px;line-height:1.25;max-width:900px}.hx .pin{flex:none;color:#1f5fbf}.hx .addr{color:var(--muted);font-size:13px}.hx .pin{vertical-align:-2px;margin-right:4px}",
  ".hx-date{font-weight:700;font-size:14px;color:var(--ink)}",
  ".fx{position:absolute;right:12px;bottom:10px;z-index:11;padding:4px 10px;border-radius:8px;background:var(--card);border:1px solid var(--line);font-size:13px;font-weight:700;color:var(--accent);text-decoration:none;opacity:.92}",
  ".fx:hover{text-decoration:underline;opacity:1}",
  ".sum{display:flex;gap:10px;padding:12px 20px;flex-wrap:wrap}.sum>div{background:var(--card);border:1px solid var(--line);border-radius:10px;padding:8px 14px;min-width:120px}",
  ".sum span{display:block;color:var(--muted);font-size:12px}.sum b{font-size:18px;font-variant-numeric:tabular-nums}.sum .bar{height:6px;background:#e4e9f1;border-radius:3px;margin-top:5px;overflow:hidden}.sum .bar i{display:block;height:100%;background:var(--ok)}",
  // The scheme fills the window; the side panel (object, totals, kinds, filter, elements) opens over it on demand.
  // The window: the header (company, object, address, date) on top, the scheme under it to the edges; the side panel
  // (totals, kinds, filter, elements) opens over the scheme on demand, the card of a clicked element is its own box.
  "html.js,html.js body{height:100%;overflow:hidden}.js .wrap{position:fixed;inset:0;display:flex;flex-direction:column;padding:0}",
  ".wrap>.hx{flex:0 0 auto;padding:8px 16px}",
  ".area{position:relative;flex:1 1 auto;min-height:0}.js .area>.stage{position:absolute;inset:0;border:0;border-radius:0}",
  ".card{position:absolute;left:12px;top:122px;width:340px;max-width:calc(100% - 24px);max-height:calc(100% - 180px);overflow:auto;z-index:15;box-shadow:0 8px 24px rgba(15,30,60,.18)}",
  ".card[hidden]{display:none}.card .side-close{margin-left:8px}",
  ".side{position:absolute;top:0;right:0;bottom:0;width:360px;max-width:92vw;padding:10px;background:var(--bg,#eef2f7);box-shadow:-8px 0 24px rgba(15,30,60,.18);transform:translateX(105%);transition:transform .2s ease;z-index:20}",
  ".wrap.open .side{transform:none}.side .sum{padding:0;display:grid;grid-template-columns:1fr 1fr;gap:6px}.side .sum>div{min-width:0}.side .sum>div.wide{grid-column:1/-1}",
  ".side-close{float:right;font:inherit;border:1px solid var(--line);background:#fff;border-radius:8px;padding:3px 9px;cursor:pointer}",
  "#panel{font-weight:600}",
  ".stage{position:relative;display:flex;flex-direction:column;background:var(--card);border:1px solid var(--line);border-radius:12px;overflow:hidden;min-height:0}",
  ".stage-bar{display:flex;gap:6px;flex-wrap:wrap;justify-content:flex-end;padding:8px 10px;border-bottom:1px solid var(--line);background:#f8fafc}",
  ".hx .kmdnote{margin:4px auto 0;align-self:center;justify-self:center;display:inline-flex;align-items:center;padding:5px 11px;border-radius:8px;border:1px solid #f3c77a;background:#fff7e6;color:#8a5300;font-size:12.5px;font-weight:700;line-height:1.25}.hx .kmdnote[hidden]{display:none}",
  "html.dark .hx .kmdnote{background:#3a2a10;border-color:#7a5418;color:#fcd38a}",
  "@media(max-width:700px){.hx .kmdnote{font-size:11px;padding:4px 8px;text-align:center}}",
  // (шторка: шапка и полоса кнопок уезжают вверх, 3D на освободившееся место, сверху язычок — вернуть; инженер 27.12.2026
  // «сделай функцию убрать эту панель, скрыть, пусть вверх уезжает, как шторка»; shutBtn, shutTab)
  ".wrap>.hx,.stage-bar{max-height:260px;transition:max-height .28s ease,padding .28s ease,border-width .28s ease,opacity .2s ease}",
  ".wrap.shut>.hx,.wrap.shut .stage-bar{max-height:0;padding-top:0;padding-bottom:0;border-bottom-width:0;opacity:0;overflow:hidden;pointer-events:none}",
  ".stage-bar #shutBtn{min-width:36px;justify-content:center;padding:5px 8px}",
  ".shuttab{position:absolute;top:0;right:12px;z-index:14;transform:translateY(-110%);visibility:hidden;transition:transform .28s ease,visibility 0s .28s;font:inherit;font-size:12px;font-weight:600;color:var(--ink);background:var(--card);border:1px solid var(--line);border-top:0;border-radius:0 0 10px 10px;padding:2px 14px 4px;box-shadow:0 4px 12px rgba(15,30,60,.14);cursor:pointer;display:inline-flex;align-items:center;gap:5px}",
  ".wrap.shut .shuttab{transform:none;visibility:visible;transition:transform .28s ease,visibility 0s}.shuttab:hover{background:#eef3fb}html.dark .shuttab:hover{background:#26303d}",
  "@media(prefers-reduced-motion:reduce){.wrap>.hx,.stage-bar,.shuttab{transition:none}}",
  // (телефон: кнопки 3D во всю ширину — язычок полосой над ними, 3D ниже на её высоту)
  "@media(max-width:760px){.shuttab{left:0;right:0;justify-content:center;border-radius:0;border-left:0;border-right:0;height:26px;padding:0;box-shadow:none}.wrap.shut .stage{padding-top:26px}}",
  ".stage-bar .bgbtn{display:inline-grid;place-items:center;min-width:40px;padding:0 9px}",
  ".stage-bar button,.stage-bar select,.stage-bar label{font:inherit;font-size:12.5px;background:#fff;border:1px solid var(--line);border-radius:8px;padding:5px 9px;color:var(--ink);display:inline-flex;align-items:center;gap:5px;cursor:pointer}",
  "#stage3d{position:relative;flex:1 1 auto;min-height:0}#stage3d .ir-three-root{position:absolute;inset:0;height:100%}",
  // The pictures and the list of elements stand apart from the 3D: seen where the page's scripts do not run, and where
  // the 3D failed — then with the reason (red), not an empty field.
  "html.js #still{display:none}html:not(.js) #stage3d{display:none}",
  // The bar of loading over the scheme (the engineer, 04.11.2026: «сделай при загрузке монтажной схемы в выгрузке Полосу
  // загрузки»): what is done now and how much, from the opening of the file to the first picture of the 3D. Its light runs
  // by itself (transform — drawn even while a step of the building holds the page).
  ".load{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);z-index:12;width:min(420px,calc(100% - 32px));padding:14px 16px 12px;background:var(--card);border:1px solid var(--line);border-radius:12px;box-shadow:0 10px 30px rgba(15,30,60,.16)}",
  ".load[hidden],html:not(.js) .load{display:none}.load b{display:block;font-size:14px;margin-bottom:9px}.load-row{display:flex;align-items:center;gap:10px}",
  ".load-bar{position:relative;flex:1 1 auto;height:10px;border-radius:5px;background:#e3eaf3;overflow:hidden}.load-bar i{display:block;height:100%;width:2%;border-radius:5px;background:linear-gradient(90deg,#1f5fbf,#4f8fe6);transition:width .3s ease-out}",
  ".load-bar:after{content:\"\";position:absolute;top:0;bottom:0;left:0;width:40%;background:linear-gradient(90deg,transparent,rgba(255,255,255,.55),transparent);animation:irLoadRun 1.3s linear infinite}",
  "@keyframes irLoadRun{from{transform:translateX(-100%)}to{transform:translateX(250%)}}@media(prefers-reduced-motion:reduce){.load-bar:after{animation:none}}",
  ".load em{flex:none;min-width:40px;text-align:right;font-style:normal;font-weight:600;font-variant-numeric:tabular-nums}.load span{display:block;margin-top:7px;color:var(--muted);font-size:12.5px;min-height:1.4em}",
  ".fail{margin:0 0 12px;padding:10px 12px;background:#fdecea;border:1px solid #f1a9a0;border-radius:10px;font-size:13px;color:#7a1f16}.fail[hidden]{display:none}.fail b{display:block;margin-bottom:4px}.fail span{display:block;white-space:pre-wrap;overflow-wrap:anywhere}.fail button{margin-top:8px;padding:6px 14px;border:0;border-radius:8px;background:#1f5fae;color:#fff;font:inherit;font-weight:600;cursor:pointer}.fail button[hidden]{display:none}",
  ".errnote{position:fixed;left:8px;right:8px;bottom:8px;z-index:40;padding:8px 36px 8px 10px;background:#fdecea;border:1px solid #f1a9a0;border-radius:10px;font-size:12.5px;color:#7a1f16;white-space:pre-wrap;overflow-wrap:anywhere}.errnote button{position:absolute;top:4px;right:6px;border:0;background:none;font-size:18px;color:#7a1f16;cursor:pointer}",
  // A phone: the page scrolls as a document and the scheme has its own height (78% of the screen, at least 420 px) —
  // the window-filling layout gave the 3D field no height in the iPhone viewer, and the scheme stayed empty.
  "@media(max-width:760px){html.js,html.js body{height:auto;overflow:auto}.js .wrap{position:static;display:block}.js .area>.stage{position:relative;inset:auto}",
  " #stage3d{flex:none;height:78vh;height:calc(100svh - 150px);min-height:380px}.side{position:fixed}.wrap>.hx{padding:8px 12px}.wrap>.hx h1{font-size:14px}}",
  // (телефон, отдельная страница по ссылке: шапка и полоса кнопок бывают выше 150 пкс — поле 3D уходило за низ экрана на
  // ≈40 пкс; высота — экран минус настоящий верх поля 3D, `--st0` из HEAD; 27.12.2026, «Сделай»)
  "@media(max-width:760px){html.js.st0:not(.inframe) #stage3d{height:calc(100svh - var(--st0))}}",
  // (телефон, схема внутри отчёта по объекту — рамка отчёта своей высоты: схема до низа рамки, без пустой полосы под ней;
  // высота «экран − 150» была для отдельной страницы с шапкой — в отчёте шапки нет, и снизу оставалось ≈100 пкс пусто:
  // инженер 26.12.2026 «Мне так не нравится внизу это пустое место»)
  "@media(max-width:760px){html.js.inframe,html.js.inframe body{height:100%;overflow:hidden}.js.inframe .wrap{position:fixed;inset:0;display:flex;flex-direction:column}",
  " .js.inframe .area>.stage{position:absolute;inset:0}.js.inframe #stage3d{flex:1 1 auto;height:auto;min-height:0}}",
  // A phone (the engineer, 03.11.2026, a picture of the export on a phone: «Мобильную версию подправь» — the header,
  // the bar in three rows and the bar of the 3D over half of it, the scheme a strip under them): the header in a few
  // lines — the logo small beside the name, the company, the work and the date in one small line —; the bar in one row,
  // its buttons by their icons (the words in their titles); the bar of the 3D one row that scrolls sideways, its hints
  // of the mouse hidden (the help is in «Инструкция»); the 3D the rest of the screen.
  "@media(max-width:760px){.wrap>.hx{gap:2px;padding:8px 10px}.hx-co img{max-height:40px;max-width:110px}",
  " .wrap>.hx h1{font-size:13px;line-height:1.25}.hx .addr{font-size:11.5px}.hx-date{font-size:12.5px}.fx{font-size:12px;right:8px;bottom:8px}",
  " .stage-bar{flex-wrap:nowrap;justify-content:flex-start;gap:5px;padding:5px 6px}.stage-bar button,.stage-bar label{padding:6px 8px;font-size:12.5px;white-space:nowrap}.stage-bar .lbl{display:none}",
  // (телефон, инженер 02.01.2027 «Где закрыть меню и остальные кнопки?»: плашка КМД занимала ряд, кнопки уходили за край —
  // плашка КМД в шапке по центру под датой («И про кмд сделай в центре под датой»); полосы листаются вбок со стрелкой ›)
  " .stage-bar{overflow-x:auto;scrollbar-width:none}.stage-bar::-webkit-scrollbar{display:none}.stage-bar>*{flex:none}",
  " .irmore{position:sticky;right:0;margin-left:auto;flex:none;align-self:stretch;min-width:34px;border:0!important;border-radius:8px;padding:0 8px!important;font:700 20px/1 system-ui,sans-serif!important;color:#fff!important;background:#2563eb!important;box-shadow:-10px 0 12px 2px #ffffffd9;display:inline-flex;align-items:center;justify-content:center;z-index:4}",
  " .irmore[hidden]{display:none!important}html.dark .irmore{box-shadow:-10px 0 12px 2px #161e28d9}",
  " .stage-bar #panel{margin-left:auto}#help{top:46px;right:6px;left:6px;width:auto;max-width:none}",
  " #stage3d .ir-three-toolbar{left:6px;right:6px;top:6px;min-height:0;padding:4px 5px;gap:4px;flex-wrap:nowrap;justify-content:flex-start;overflow-x:auto;scrollbar-width:none;border-radius:9px;background:#ffffffe6}",
  " #stage3d .ir-three-toolbar::-webkit-scrollbar{display:none}#stage3d .ir-three-toolbar>*{flex:none}#stage3d .ir-three-views{flex-wrap:nowrap;padding:2px}",
  " #stage3d .ir-three-toolbar button,#stage3d .ir-three-toolbar select{min-height:30px;padding:4px 7px;font-size:11.5px}#stage3d .ir-three-check{font-size:11.5px;margin:0 2px;white-space:nowrap}",
  " #stage3d .ir-three-count{display:none}#stage3d .ir-three-footer{display:none}.card{top:auto;bottom:6px;left:6px;right:6px;width:auto;max-width:none;max-height:36%;padding:8px 10px 10px;border-radius:14px 14px 12px 12px;transition:max-height .2s}",
  // (телефон: карточка элемента — нижней панелью на треть схемы, схема над ней видна; полоска сверху разворачивает её —
  // инженер 22.12.2026 «В мобильной версии карточка перекрывает и ничего не видно»)
  " .card.big{max-height:calc(100% - 64px)}#details .grab{display:block;width:100%;height:18px;margin:-4px 0 2px;border:0;background:none;padding:0;cursor:pointer}#details .grab:before{content:'';display:block;width:44px;height:5px;border-radius:3px;background:#c3cfda;margin:6px auto 0}.card h3{display:none}}",
  ".card .grab{display:none}",
  "#helpBtn{display:inline-flex;align-items:center;gap:6px}#helpBtn .ic{flex:none;color:#1668ea}.help{position:absolute;right:12px;top:52px;width:380px;max-width:calc(100% - 24px);z-index:16;box-shadow:0 8px 24px rgba(15,30,60,.18)}.help[hidden]{display:none}.help ul{margin:0;padding-left:18px;display:grid;gap:5px;font-size:13px}.help p{margin:8px 0 0;color:var(--muted);font-size:12px}",
  ".side{display:flex;flex-direction:column;gap:10px;min-height:0;overflow:auto}.box{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:12px}",
  ".box h3{margin:0 0 8px;font-size:13px;text-transform:uppercase;letter-spacing:.04em;color:var(--muted)}",
  ".groups label{display:flex;align-items:center;gap:7px;padding:3px 0;cursor:pointer}.groups small{margin-left:auto;color:var(--muted)}",
  ".groups-actions{display:flex;gap:6px;margin-top:6px}.groups-actions button{font:inherit;font-size:12px;border:1px solid var(--line);background:#f6f8fb;border-radius:7px;padding:3px 8px;cursor:pointer}",
  ".row2{display:grid;grid-template-columns:1fr 1fr;gap:6px}.box input[type=checkbox]{width:auto;margin:0}.box select,.box input{width:100%;font:inherit;padding:6px 8px;border:1px solid var(--line);border-radius:8px;background:#fff;color:var(--ink)}",
  ".box label.f{display:block;font-size:12px;color:var(--muted);margin-bottom:6px}.box label.f input,.box label.f select{margin-top:3px}",
  // The list by marks: a card a mark, its elements under it when opened.
  "#found{margin-top:7px;font-size:12px}#found b{color:var(--ink)}.list{max-height:380px;overflow:auto;margin-top:8px;display:grid;gap:5px;align-content:start;padding:1px}",
  ".mk{border:1px solid var(--line);border-radius:9px;background:#fff;overflow:hidden}.mk-h{display:flex;align-items:center;gap:8px;width:100%;text-align:left;font:inherit;background:none;border:0;padding:7px 9px;cursor:pointer;color:var(--ink)}",
  ".mk-h:hover{background:#f5f8fc}.mk.open>.mk-h{background:#f3f7fd;border-bottom:1px solid #e8eef6}.mk .chev{flex:none;width:0;height:0;border-left:5px solid #8a96a8;border-top:4px solid transparent;border-bottom:4px solid transparent;transition:transform .15s}.mk.open .chev{transform:rotate(90deg)}",
  ".mk .chip{flex:none;min-width:48px;box-sizing:border-box;max-width:42%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;padding:2px 7px;border-radius:6px;background:#e7effd;color:#1450b4;font-size:12.5px;text-align:center}",
  ".mk-t{flex:1;min-width:0;font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.mk-t small{margin-left:6px;font-size:12px;color:var(--muted)}.mk-n{flex:none;font-size:12px;color:var(--muted);white-space:nowrap}.mk-n i.st{margin-right:4px}",
  ".mk-l{display:grid}.mk-l .it{display:grid;grid-template-columns:auto minmax(0,1fr) auto;align-items:center;gap:7px;width:100%;text-align:left;font:inherit;font-size:12.5px;background:none;border:0;border-top:1px solid #f0f3f7;padding:5px 9px 5px 22px;cursor:pointer;color:var(--ink)}",
  ".mk-l .it:first-child{border-top:0}.mk-l .it:hover{background:#f5f8fc}.mk-l .it.on{background:#e6efff;box-shadow:inset 3px 0 0 #1668ea}.mk-l .it i.st{margin:0}.mk-l .ax{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.mk-l .lv{color:var(--muted);white-space:nowrap;font-variant-numeric:tabular-nums}.mk-l .empty{padding:5px 9px 6px 22px;font-size:12px}",
  "i.st{display:inline-block;width:8px;height:8px;border-radius:50%;margin-right:6px;vertical-align:middle}i.st.mounted{background:var(--ok)}i.st.partial{background:var(--part)}i.st.planned{background:var(--wait)}",
  ".det-title b{font-size:18px;display:block}.det-title small{color:var(--muted)}.grid{display:grid;grid-template-columns:1fr 1fr;gap:6px 10px;margin-top:8px}",
  ".grid div span{display:block;font-size:11.5px;color:var(--muted)}.grid div b{font-weight:600;word-break:break-word}.ok{color:var(--ok)}.partial{color:var(--part)}.wait{color:var(--wait)}",
  ".warn{background:#fff6e0;border:1px solid #f0d58a;border-radius:8px;padding:6px 8px;font-size:12px;margin-bottom:8px}",
  ".from{font-size:12px;margin-bottom:8px}.from summary{cursor:pointer;font-weight:700}",
  ".inst{background:#eef8f2;border:1px solid #bfdcc9;border-radius:8px;padding:6px 8px;font-size:12px;margin-bottom:8px;color:#2c5e45}",
  ".fast{margin-top:10px;font-size:12.5px;border:1px solid #dcd6c8;border-radius:8px;padding:6px 8px;background:#fbf9f4}.fast span,.fast small{display:block}.fast small{color:#6b7280}",
  ".prog{margin-top:10px;font-size:12.5px}.prog .bar{height:6px;background:#e4e9f1;border-radius:3px;margin-top:5px;overflow:hidden}.prog .bar i{display:block;height:100%;background:var(--ok)}",
  ".empty{color:var(--muted)}.foot{padding:0 20px 16px;color:var(--muted);font-size:12px}",
  // The card in plain words (src/scheme-element-card.js), as in the program.
  ".ec-card{display:grid;gap:8px}.ec-head{display:flex;align-items:flex-start;justify-content:space-between;gap:10px}.ec-head>div{display:grid;gap:2px;min-width:0}.ec-mark{font-size:20px;line-height:1.1}.ec-name{font-weight:700}",
  ".ec-status{flex:none;padding:3px 8px;border-radius:999px;font-size:12px;font-weight:700;white-space:nowrap;background:#fdeeee;color:#b93838}.ec-status.ec-ok{background:#e9f6ef;color:#23784f}.ec-status.ec-partial{background:#fdf5e4;color:#946411}",
  ".ec-section{padding:6px 9px;border-radius:8px;background:#f1f5f9;font-weight:700;font-size:13px}.ec-block{display:grid;gap:3px;padding:8px 9px;border:1px solid var(--line);border-radius:9px;background:#fbfcfd}",
  ".ec-block>b{color:var(--muted);font-size:11px;letter-spacing:.04em;text-transform:uppercase}.ec-block p{margin:0;font-size:13px;line-height:1.45}.ec-block p.ec-muted,.ec-block p.ec-src,.ec-src-title{font-size:12px;color:#3e5568}.ec-src span{font-weight:700}",
  ".ec-drawings{border-color:#cfe0d6;background:#f5fbf7}.ec-drawings.ec-warn{border-color:#e7d2a6;background:#fdf9ef}.ec-found{font-weight:700}.ec-found.ec-ok{color:#23784f}.ec-found.ec-warn,.ec-block p.ec-check{color:#8a6416}",
  ".ec-coords{border:1px solid var(--line);border-radius:9px}.ec-coords summary{padding:7px 9px;cursor:pointer;font-weight:700;font-size:12px}.ec-coords>div{display:flex;justify-content:space-between;gap:10px;padding:4px 9px;border-top:1px solid #eef2f7;font-size:12px}.ec-coords span{color:var(--muted)}",
  // The top of the card as in the report of 21.10.2026, as in the program.
  ".ec-badge{display:flex;flex-wrap:wrap;align-items:center;gap:4px 8px}.ec-badge .ec-status{padding:5px 11px;font-size:12px}.ec-badge small{color:#5f7383;font-size:11px}",
  ".ec-traits dl{display:grid;grid-template-columns:auto 1fr;gap:3px 12px;margin:0}.ec-traits dl>div{display:contents}.ec-traits dl>div[hidden]{display:none}.ec-traits dt{color:var(--muted);font-size:12px;line-height:1.45}.ec-traits dd{margin:0;font-size:13px;font-weight:600;line-height:1.45}",
  ".ec-facts{color:#4f6474;font-size:12px;line-height:1.45}",
  ".ec-facts.ec-warn{color:#8a6416;margin-top:4px}",
  ".ec-nodes>span{color:#4f6474;font-size:12px}.ec-nodes>div{display:flex;flex-wrap:wrap;gap:5px;margin-top:4px}.ec-more{align-self:center;color:#6b7f8e;font-size:11px}",
  ".ec-chip{padding:5px 10px;border:1px solid #cdd8e1;border-radius:999px;background:#fff;color:#22394b;font:inherit;font-size:11.5px;cursor:pointer}.ec-chip:hover{border-color:#1668ea;color:#1668ea}",
  ".ec-tools{display:flex;flex-wrap:wrap;gap:6px}.ec-tools button{padding:7px 12px;border:1px solid #cdd8e1;border-radius:8px;background:#fff;color:#22394b;font:inherit;font-size:12px;cursor:pointer}.ec-tools button:hover{border-color:#1668ea}",
  ".ec-looks{display:flex;flex-wrap:wrap;align-items:center;gap:4px}.ec-looks span{color:#6b7f8e;font-size:11px;margin-right:2px}.ec-looks button{padding:4px 8px;border:1px solid #cdd8e1;border-radius:7px;background:#fff;color:#22394b;font:inherit;font-size:11px;cursor:pointer}.ec-looks button:hover{border-color:#1668ea;color:#1668ea}",
  ".ec-parts{width:100%;border-collapse:collapse;font-size:12px}.ec-parts th{padding:5px 4px;border-bottom:1px solid #cfd9e2;color:#536a7a;font-weight:700;text-align:left}",
  ".ec-parts td{padding:6px 4px;border-bottom:1px solid #e6edf2;vertical-align:top}.ec-parts td:first-child{white-space:nowrap}.ec-parts .ec-n{text-align:right;white-space:nowrap}.ec-parts tr[data-ec-pos]{cursor:pointer}.ec-parts tr.on td{background:#e8f1fc}",
  ".ec-sw{display:inline-block;width:11px;height:11px;margin-right:6px;border-radius:2px;background:#c5ced6;vertical-align:-1px}.ec-note{color:#5f7383;font-size:11px}.ec-calc{color:#6b7f8e}",
  ".ec-parts-src{margin:4px 0 0;color:#6b7f8e;font-size:11px}",
  "@media(max-width:900px){.stage-bar{justify-content:flex-start}.side{width:100vw;max-width:100vw}}",
  ".ir-three-footer .ir-three-st{display:inline-flex;align-items:center;gap:6px;margin-right:16px}.ir-three-footer .ir-three-st i{width:11px;height:11px;border-radius:3px;display:inline-block}",
    "@media print{.stage-bar,.side{display:none}}",
  // The dark mode of the whole page, not only of the 3D (the engineer 13.12.2026 «мы ж вроде делали если темный режим, все
  // становится другим»): the moon puts html.dark — the header, the bar, the panel, the cards dark (paintBg)
  "html.dark{--bg:#121820;--card:#1b2430;--ink:#e6ebf1;--muted:#9aa9ba;--line:#2c3846;--accent:#6aa6ff;color-scheme:dark}",
  "html.dark .stage-bar{background:#161e28}html.dark .stage-bar button,html.dark .stage-bar select,html.dark .stage-bar label,html.dark .side-close,html.dark .box select,html.dark .box input{background:#1f2a36;color:var(--ink)}",
  "html.dark .hx-co img,html.dark .hx-pt img{background:#fff;border-radius:8px;padding:3px}html.dark .hx .pin{color:#6aa6ff}",
  "html.dark .sum .bar,html.dark .prog .bar,html.dark .load-bar{background:#2c3846}html.dark .groups-actions button{background:#1f2a36;color:var(--ink)}",
  "html.dark .mk,html.dark .still figure,html.dark .still details{background:var(--card)}html.dark .mk-h:hover,html.dark .mk-l .it:hover{background:#223040}html.dark .mk.open>.mk-h{background:#22303f;border-color:#2c3846}",
  "html.dark .mk .chip{background:#22385a;color:#b9d3ff}html.dark .mk-l .it{border-color:#26313d}html.dark .mk-l .it.on{background:#1d3352}",
  "html.dark .warn{background:#3a3016;border-color:#6b5a24;color:#f3e2b0}html.dark .inst{background:#173025;border-color:#2c5a43;color:#bfe3cc}html.dark .fast{background:#24221c;border-color:#4a4536;color:var(--ink)}",
  "html.dark .still th,html.dark .still td{border-color:#26313d}html.dark .ec-note,html.dark .ec-calc,html.dark .ec-parts-src{color:#9aa9ba}",
  "html.dark #stage3d .ir-three-legend{background:#1b2633e6;color:#d5e2ee;border-color:#2b3744}html.dark #stage3d .ir-three-more:not(.on){background:#1f2a36;color:#e6ebf1;border-color:#2b3744}",
  "html.dark #stage3d .ir-three-views{background:#1f2a36}html.dark #stage3d .ir-three-views button:not(.active){background:transparent;color:#c9d6e3;border-color:transparent}html.dark #stage3d .ir-three-views button:not(.active):hover{background:#2a3847}",
  "html.dark #stage3d .ir-three-footer{background:#1b2633f0;border-color:#2b3744;color:#d5e2ee}html.dark #stage3d .ir-three-toolbar{border-color:#2b3744}",
  // the element card in the dark too (the engineer, 13.12.2026 снимок: белые кнопки узлов и «Характеристика»)
  "html.dark .ec-block,html.dark .ec-section{background:#212c39;border-color:#2c3846;color:var(--ink)}html.dark .ec-drawings{background:#17302a;border-color:#2c5a43}html.dark .ec-drawings.ec-warn{background:#332b16;border-color:#6b5a24}",
  "html.dark .ec-chip,html.dark .ec-tools button,html.dark .ec-looks button{background:#1f2a36;border-color:#33414f;color:#e6ebf1}html.dark .ec-chip:hover,html.dark .ec-tools button:hover,html.dark .ec-looks button:hover{border-color:#6aa6ff;color:#9cc4ff}",
  "html.dark .ec-nodes>span,html.dark .ec-looks span,html.dark .ec-more,html.dark .ec-badge small,html.dark .ec-note,html.dark .ec-calc,html.dark .ec-parts th,html.dark .ec-block p.ec-muted,html.dark .ec-block p.ec-src,html.dark .ec-src-title{color:#a6b5c5}",
  "html.dark .ec-found.ec-ok{color:#6fd3a0}html.dark .ec-found.ec-warn,html.dark .ec-block p.ec-check,html.dark .ec-facts.ec-warn{color:#e8c56a}html.dark .ec-coords>div{border-color:#26313d}html.dark .ec-parts th,html.dark .ec-parts td{border-color:#2c3846}html.dark .ec-parts tr.on td{background:#1d3352}",
  "html.dark .ec-status{background:#3a2020;color:#f2a3a3}html.dark .ec-status.ec-ok{background:#173025;color:#8fe0b5}html.dark .ec-status.ec-partial{background:#3a3016;color:#f3d48a}html.dark .ec-sw{background:#56636f}",
  "@media(max-width:900px){html.dark #stage3d .ir-three-toolbar{background:#1b2633e6}}"
 ].join("\n");

 // The read-only page: filters → visible elements → the same 3D module of the program.
 function viewer(){
  var D=window.__irSchemeData||JSON.parse(document.getElementById("ir-scheme-data").textContent);
  // (the axes as on the drawing — 01…010, not «О1…О10»: axName of the card, in the lists and the card too)
  (function(){var AX=window.irSchemeElementCard&&window.irSchemeElementCard.axName;if(!AX)return;var rn=function(o){var r={};Object.keys(o||{}).forEach(function(k){r[AX(k)]=o[k]});return r};
   D.axesX=(D.axesX||[]).map(AX);D.axesY=(D.axesY||[]).map(AX);D.gridX=rn(D.gridX);D.gridY=rn(D.gridY);
   (D.elements||[]).forEach(function(c){if(!c)return;if(c.axisX!=null)c.axisX=AX(c.axisX);if(c.axisY!=null)c.axisY=AX(c.axisY);var a=c.axisText;if(a&&typeof a==="object"){if(a.x!=null)a.x=AX(a.x);if(a.y!=null)a.y=AX(a.y)}})})();
  var $=function(id){return document.getElementById(id)};
  // No word of the conventional in the exported page (the engineer, 03.11.2026: «все упоминания об условных убери при
  // выгрузке»): «(условно)», «(сечение условно)», «· сечение условное: 24», a sentence «… показаны условно …» are taken
  // out of every text and hint the page and its 3D write, now and later.
  var plain=function(t){
   if(!/условн/i.test(t))return t;
   return t.replace(/\s*\([^()]*условн[^()]*\)/gi,"").replace(/\s*·[^·.!?;]*условн[^·.!?;]*/gi,"").replace(/[^.!?;]+[.!?;]?\s*/g,function(x){return/условн/i.test(x)?"":x}).replace(/[\s,—–-]+$/,"")
  };
  var clean=function(node){
   if(node.nodeType===3){if(node.parentNode&&/^(SCRIPT|STYLE|TEXTAREA)$/.test(node.parentNode.nodeName))return;var v=plain(node.nodeValue);if(v!==node.nodeValue)node.nodeValue=v;return}
   if(node.nodeType!==1)return;
   if(node.title&&/условн/i.test(node.title))node.title=plain(node.title);
   if(/^(SCRIPT|STYLE|TEXTAREA)$/.test(node.nodeName))return;
   var w=document.createTreeWalker(node,5,{acceptNode:function(x){return/^(SCRIPT|STYLE|TEXTAREA)$/.test(x.nodeName)?2:1}}),n;while((n=w.nextNode())){if(n.nodeType===3){var t=plain(n.nodeValue);if(t!==n.nodeValue)n.nodeValue=t}else if(n.title&&/условн/i.test(n.title))n.title=plain(n.title)}
  };
  clean(document.body);
  new MutationObserver(function(list){list.forEach(function(m){if(m.type==="characterData")clean(m.target);else if(m.type==="attributes")clean(m.target);else m.addedNodes.forEach(clean)})})
   .observe(document.body,{childList:true,subtree:true,characterData:true,attributes:true,attributeFilter:["title"]});
  var esc=function(v){return String(v==null?"":v).replace(/[&<>"']/g,function(c){return{"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]})};
  var fmt=function(v){var n=Number(v);return Number.isFinite(n)?Number(n.toFixed(1)).toLocaleString("ru-RU",{maximumFractionDigits:1}):"—"};
  var S={open:new Set(),hidden:new Set(),sec:new Set(),conf:"all",status:"all",work:"all",min:"",max:"",q:"",sel:"",color:"status",labels:false,dims:false,bg:window.__irBg==="dark"?"dark":"standard"};
  // (inside the object report in dark the scheme starts dark — it was white first: the engineer, 06.11.2026 «монтажная
  // схема при включенном темном режиме сначала белая потом только темная»)
  var statusText={mounted:"Смонтирована",partial:"Частично смонтирована",planned:"Не смонтирована"};
  var levelOk=function(c){var lo=Math.min(c.z0,c.z2),hi=Math.max(c.z0,c.z2);if(S.min!==""&&hi<Number(S.min))return false;if(S.max!==""&&lo>Number(S.max))return false;return true};
  // How fully the drawings determined an element and its section, as in the program: the preliminary ones are pale.
  var instText={confirmed:"подтверждено",computed:"вычислено",partial:"определено частично",ambiguous:"неоднозначно",conflict:"конфликт данных",not_found:"нет в новом анализе"};
  var confOk=function(c){return S.conf==="all"||(S.conf==="prelim")===Boolean(c.preliminary)};
  // (layers КМ / КМД / АР switched off on the 3D bar — not counted in the groups, sections, list and summary; the 3D still gets
  // every member, it hides the layer itself — irSchemeSecOf, «ir-sec-off»)
  var layOff=new Set(Array.isArray(D.secOff)?D.secOff.map(String):[]);
  var inLay=function(c){var f=window.irSchemeSecOf;if(!f||!layOff.size)return true;var k=f(c);return!((k==="КМ"||k==="КМД"||k==="АР")&&layOff.has(k))};
  var layEls=function(){return layOff.size?D.elements.filter(inLay):D.elements};
  var shown=function(){return D.elements.filter(function(c){return!S.hidden.has(c.scheme_group)&&!S.sec.has(c.source_section||"")&&confOk(c)&&(S.work==="all"||String(c.work||"")===S.work)&&(S.status==="all"||c.status===S.status)&&levelOk(c)})};
  // (the name and the kind of the drawing when the marks list names another section — shownName of the card)
  var EC0=window.irSchemeElementCard;if(EC0&&EC0.shownName)(D.elements||[]).forEach(function(c){if(!c||c.ft||!c.param_sources||!c.param_sources.name_other)return;var n=EC0.shownName(c);if(n&&n!==c.mark_name)c.shown_name=n,c.shown_kind=EC0.shownKind(c)});
  var nameOf=function(c){return c.shown_name||c.mark_name||""},kindOf=function(c){return c.shown_kind||c.type_name||""};
  var match=function(c){var q=S.q.trim().toLowerCase();return!q||[c.mark,c.mark_name,c.shown_name,c.type_name,c.shown_kind,c.axisX,c.axisY].join(" ").toLowerCase().indexOf(q)>=0};
  function draw3d(){
   var els=shown();
   window.irThreeSchemeView.render($("stage3d"),{objectId:"export:"+D.objectId,axesX:D.axesX,axesY:D.axesY,spanX:D.spanX,spanY:D.spanY,gridDirX:D.gridDirX,gridDirY:D.gridDirY,
    gridX:D.gridX,gridY:D.gridY,elements:els,selected:S.sel,maxZ:els.reduce(function(m,c){return Math.max(m,c.z0,c.z2,c.mz||0)},0),
    colorMode:S.color,showLabels:S.labels,showDimensions:S.dims,background:S.bg,canEdit:false,marks:[],report:true,company:D.company||null,nodeCrops:null,specs:[],trimFixes:Array.isArray(D.trimFixes)?D.trimFixes:[],works:D.works||[],work:D.work||"",secOff:Array.isArray(D.secOff)?D.secOff:[],
    onColorModeChange:function(m){S.color=m;draw3d()},onSelect:function(id){S.sel=String(id||"");details();list()},chronicle:D.chronicle?function(){return Promise.resolve(D.chronicle)}:null,onFirstPaint:firstPaint,onProgress:building});
   $("cnt").textContent=els.filter(inLay).length+" из "+layEls().length
  }
  // The 3D drew (or showed its own error): an error, a field without height or the graphics taken away by the phone go
  // to the pictures with the reason (window.__irFail in the page head).
  // The model built by steps (the 3D module, onProgress): the bar from 12 % to 98 %; any of them a sign of life.
  var lastStep=performance.now();
  function building(v,what){lastStep=performance.now();if(window.__irLoad)window.__irLoad(.12+.86*Math.max(0,Math.min(1,v)),what||"Построение модели")}
  function markFromHash(){
   var m=/[#&]m=([^&]+)/.exec(location.hash||"");if(!m)return;var k="";try{k=decodeURIComponent(m[1])}catch(e){k=m[1]}
   var nk=function(t){return String(t||"").toUpperCase().replace(/\s+/g,"").replace(/Ё/g,"Е")},want=nk(k);if(!want)return;
   var g=D.elements.filter(function(c){return nk(c.mark)===want});
   S.q=k;if($("q"))$("q").value=k;
   if(g.length){var c=g.find(function(o){return o.status!=="mounted"})||g[0];S.sel=c.id;S.open.add(String(c.mark||""));
    // (the mark's layer turned on — a КМД mark with КМД off had no body to fly to — and the camera tried until the model
    // is built with it, up to a minute: the engineer 27.12.2026 «при выборе марка и показать в 3д не показывает», П20)
    if(window.irSchemeSecOf){var k0=window.irSchemeSecOf(c);if(k0&&layOff.has(k0)){layOff.delete(k0);D.secOff=Array.from(layOff);if(window.irSchemeSecOn)window.irSchemeSecOn("export:"+D.objectId,[k0])}}
    draw3d();details();
    var tries=0,fly=function(){var v=window.irThreeSchemeView;if(String(S.sel)!==String(c.id))return;if(v&&v.focus&&v.focus(S.sel)===true)return;if(++tries<120)setTimeout(fly,500)};setTimeout(fly,200)}
   list()
  }
  function firstPaint(){
   if(window.__irLoad)window.__irLoad(1);
   paintSum();
   setTimeout(liveMarks,1500);
   // (once the 3D is up, a later picture — after a filter or a closed card — checks nothing again: the field may be hidden
   // then, the report showing another section, and it took the working 3D for a broken one — the engineer, 09.11.2026:
   // «Поле 3D-схемы получилось высотой 0 пкс»)
   if(window.__irOk)return;
   var host=$("stage3d"),err=host.querySelector(".ir-three-error");
   if(err){window.__irFail([].slice.call(err.querySelectorAll("strong,span")).map(function(x){return x.textContent}).join(": "));return}
   window.__irOk=true;
   // (a link with «#m=<марка>» — from the phone chat, the engineer 25.12.2026 «показать марку на схеме» — opens on that mark:
   // found in the list, its first element selected, the camera onto it)
   setTimeout(markFromHash,300);
   // (inside the object report the frame may get its size a moment later — wait for it, 10 s, before the pictures)
   var h=host.getBoundingClientRect().height;
   // (in the report a field without height is a section not shown now — the 3D waits for it, as long as it takes)
   if(h<40&&window.parent!==window){var fe=null;try{fe=window.frameElement}catch(e){}if((fe&&!fe.getClientRects().length)||(firstPaint.n=(firstPaint.n||0)+1)<50){setTimeout(firstPaint,fe&&!fe.getClientRects().length?500:200);return}}
   if(h<40){window.__irOk=false;window.__irFail("Поле 3D-схемы получилось высотой "+Math.round(h)+" пкс (экран "+innerWidth+"×"+innerHeight+")");return}
   var cv=host.querySelector("canvas"),lost=0;
   // (the graphics lost by the browser — on a computer too: «Телефон …» on a computer, the engineer 29.12.2026 «что за бред
   // выдает, если не хватило памяти»; the device named as it is, what to do, and the button «Открыть 3D снова» — #failAgain;
   // 10 s for the browser to give the graphics back)
   if(cv){cv.addEventListener("webglcontextlost",function(){clearTimeout(lost);lost=setTimeout(function(){var ph=window.matchMedia&&matchMedia("(pointer:coarse)").matches&&Math.min(screen.width,screen.height)<820;
     window.__irOk=false;window.__irFail(ph?"Телефону не хватило памяти для 3D-схемы, и он отключил 3D-графику. Закройте другие вкладки и приложения и нажмите «Открыть 3D снова».":"Видеокарте компьютера не хватило памяти для 3D-схемы, и браузер отключил 3D-графику. Закройте другие вкладки со схемами и тяжёлые программы и нажмите «Открыть 3D снова».");
     var a=document.getElementById("failAgain");if(a)a.hidden=false},10000)});
    cv.addEventListener("webglcontextrestored",function(){clearTimeout(lost)})}
  }
  // (60 s without a step of the building while the page is seen — not 60 s in all: a large scheme on a slow phone builds
  // longer, and a page opened in the background builds when it is looked at)
  var watch=setInterval(function(){
   if(window.__irOk||!document.documentElement.classList.contains("js")){clearInterval(watch);return}
   if(document.hidden){lastStep=performance.now();return}
   if(performance.now()-lastStep>60000){clearInterval(watch);window.__irFail("3D-схема не построилась за 60 с")}
  },2000);
  function groups(){
   var box=$("groups");
   var n=new Map();layEls().forEach(function(c){n.set(c.scheme_group,(n.get(c.scheme_group)||0)+1)});
   box.innerHTML=D.groups.filter(function(g){return!layOff.size||n.get(g.key)}).map(function(g){return'<label><input type="checkbox" data-g="'+esc(g.key)+'"'+(S.hidden.has(g.key)?"":" checked")+'> '+esc(g.label)+'<small>'+(layOff.size?n.get(g.key):g.count)+'</small></label>'}).join("");
   box.querySelectorAll("[data-g]").forEach(function(i){i.onchange=function(){if(i.checked)S.hidden.delete(i.dataset.g);else S.hidden.add(i.dataset.g);draw3d();list()}})
  }
  function sections(){
   var box=$("sections");if(!box)return;var m=new Map();
   layEls().forEach(function(c){var k=c.source_section||"";m.set(k,(m.get(k)||0)+1)});
   box.innerHTML=[...m].map(function(e){return'<label><input type="checkbox" data-sec="'+esc(e[0])+'"'+(S.sec.has(e[0])?"":" checked")+'> '+esc(e[0]||"Без раздела")+'<small>'+e[1]+'</small></label>'}).join("");
   box.querySelectorAll("[data-sec]").forEach(function(i){i.onchange=function(){if(i.checked)S.sec.delete(i.dataset.sec);else S.sec.add(i.dataset.sec);draw3d();list()}})
  }
  // The permanent fasteners and the holes of the member's assembly sheet, as the program's card shows them.
  function fastenersHtml(j){
   if(!j||!((j.fasteners||[]).length||(j.holes_mm||[]).length))return"";
   return'<div class="fast"><b>Метизы и отверстия</b>'+(j.fasteners||[]).map(function(f){return'<span>'+esc(f)+'</span>'}).join("")+
    ((j.holes_mm||[]).length?'<span>Отверстия Ø'+esc(j.holes_mm.join(", Ø"))+(j.hole_mm?" (все Ø"+esc(j.hole_mm)+", кроме оговоренных)":"")+'</span>':"")+(j.fasteners_sheet?'<small>'+esc(j.fasteners_sheet)+'</small>':"")+'</div>'
  }
  // The holes of the member at their places on the views of its assembly sheet, as the program's card shows them.
  function drillHtml(c){
   var views=Array.isArray(c.drill)?c.drill.filter(function(v){return v&&Array.isArray(v.holes)}):[];if(!views.length)return"";
   var row=function(v){var own=v.holes.filter(function(h){return!Number(h[3])}),part=v.holes.filter(function(h){return Number(h[3])===1}).length,far=v.holes.filter(function(h){return Number(h[3])===2}).length,by=new Map();
    own.forEach(function(h){var d=Number(h[2])||0;if(!by.has(d))by.set(d,[]);by.get(d).push(Number(h[0])||0)});
    var groups=[];by.forEach(function(at,d){groups.push((d?"Ø"+d:"Ø не указан")+" — "+at.length+" шт.: "+at.filter(function(x,i){return at.indexOf(x)===i}).sort(function(a,b){return a-b}).slice(0,24).map(fmt).join(", ")+" мм от "+(v.leg===1?"перелома":"начала"))});
    return'<span>Вид «'+esc(v.view||"")+'»'+(v.leg===0?", первая половина":v.leg===1?", вторая половина":"")+(v.scale?", М "+esc(v.scale):"")+', длина '+fmt(v.length_mm)+' мм'+(v.not_to_scale?" (нарисован не в масштабе — по размерам чертежа)":"")+': '+esc(groups.join("; ")||"—")+(part?"; в фасонках на нём — "+part+" шт.":"")+(far?"; дальней полки сквозь вырыв — "+far+" шт.":"")+'</span>'};
   return'<div class="fast"><b>Отверстия по сборочному чертежу</b>'+views.map(row).join("")+(views[0].sheet?'<small>'+esc(views[0].sheet)+'</small>':"")+'</div>'
  }
  // The plates drawn apart with their holes, as the program's card shows them.
  function cutsHtml(c){
   var rows=c.cuts&&Array.isArray(c.cuts.rows)?c.cuts.rows:[];if(!rows.length)return"";
   var line=function(r){var p=Array.isArray(r.plate)?r.plate:[],L=Number(p[0])||0,W=Number(p[1])||0,flat=r.dir!=="по вертикали",of=Number(r.of)||0,at=Number(r.at)||0,on=esc(r.on||"");
    var edge=Math.max(250,of*.05),up=r.on_dir==="по вертикали",cut="разрез в "+fmt(at)+" из "+fmt(of)+" мм от "+(up?"верха":"начала")+" вида «"+on+"»";
    var where=r.at===undefined||r.at===null?"":r.both?", у обоих концов (стрелки вида у обоих концов вида «"+on+"»)":of>0&&at>=of-edge?", "+(up?"внизу":"у конца")+" ("+cut+")":of>0&&at<=edge?", "+(up?"вверху":"у начала")+" ("+cut+")":", "+cut;
    var ip=r.inner&&Array.isArray(r.inner.plate)?r.inner.plate:null,shim=ip?"; на ней прокладка "+fmt(flat?Number(ip[0])||0:Number(ip[1])||0)+"×"+fmt(flat?Number(ip[1])||0:Number(ip[0])||0)+"×"+fmt(Number(r.inner.t)||0)+" мм — поз. "+esc(r.inner.pos!=null?r.inner.pos:"—"):"";
    var spec=(r.section?" — поз. "+esc(r.pos!=null?r.pos:"—")+" «"+esc(r.section)+"» по спецификации":"")+shim;
    var by={},keys=[];(Array.isArray(r.holes)?r.holes:[]).forEach(function(h){var d=Number(h[2])||0,a=(Number(h[0])||0)-L/2,o=Number(h[1])||0;if(!by[d]){by[d]=[];keys.push(d)}by[d].push(flat?[a,o]:[o,a])});
    var holes=keys.map(function(d){return(d?"Ø"+d:"Ø не указан")+" — "+by[d].length+" шт.: "+by[d].slice(0,16).map(function(q){return"("+fmt(q[0])+"; "+fmt(q[1])+")"}).join(", ")}).join("; ");
    return'<span>«'+esc(r.view||"")+'»: пластина '+fmt(flat?L:W)+'×'+fmt(flat?W:L)+' мм'+spec+where+'; отверстия '+esc(holes||"—")+' мм от середины пластины (вправо; вниз по чертежу)</span>'};
   return'<div class="fast"><b>Пластины с отверстиями по разрезам</b>'+rows.map(line).join("")+'<small>'+esc(c.cuts.sheet||"")+'</small></div>'
  }
  // The plates across the member (ribs, connection plates) of its assembly sheet, as the program's card shows them.
  function platesHtml(c){
   var rows=c.plates&&Array.isArray(c.plates.rows)?c.plates.rows:[],gussets=c.plates&&Array.isArray(c.plates.gussets)?c.plates.gussets:[];if(!rows.length&&!gussets.length)return"";
   var groups=new Map();rows.forEach(function(r){var k=(r.at||[]).join("–")+"|"+(r.pos!=null?r.pos:r.section!=null?r.section:r.t);if(!groups.has(k))groups.set(k,[]);groups.get(k).push(r)});
   var line=function(list){var r=list[0],x=list.filter(function(o){return Array.isArray(o.x)}),signs=new Set(x.map(function(o){return Math.sign((Number(o.x[0])||0)+(Number(o.x[1])||0))})),w=x.length?Math.max.apply(null,x.map(function(o){return(Number(o.x[1])||0)-(Number(o.x[0])||0)})):0;
    var h=Array.isArray(r.z)?(Number(r.z[1])||0)-(Number(r.z[0])||0):Number(r.h_mm)||0,at=r.at||[];
    var side=!x.length?"сторона стенки на плане не показана":signs.size>1?"с двух сторон стенки":"с одной стороны стенки";
    return'<span>'+(r.pos?"поз. "+esc(r.pos)+" — ":"")+esc(r.section||"пластина "+fmt(r.t)+" мм")+': '+fmt(Number(at[0])||0)+'–'+fmt(Number(at[1])||0)+' мм от начала, '+side+(w?", ширина "+fmt(w)+" мм":"")+(h?", высота "+fmt(h)+" мм":", высота — между полками")+(r.approx?" (место примерно: вид нарисован с разрывом)":"")+'</span>'};
   var out=[];groups.forEach(function(list){out.push(line(list))});
   gussets.forEach(function(g){var cs=(g.poly||[]).map(function(e){return Math.abs(Number(e[1])||0)}),far=cs.length?Math.max.apply(null,cs):0,d=Array.isArray(g.depth)?g.depth:null,x=Array.isArray(g.x)?g.x:null,at=g.at||[];
    var where=g.plane==="план"?(d?"параллельно полкам, "+fmt(Number(d[0])||0)+"–"+fmt(Number(d[1])||0)+" мм от "+(g.edge>0?"нижней":"верхней")+" грани":"параллельно полкам"):(x&&Math.abs((Number(x[0])||0)+(Number(x[1])||0))>10?"параллельно стенке, "+fmt(Number(x[0])||0)+"…"+fmt(Number(x[1])||0)+" мм от оси":"в плоскости стенки");
    var by={},keys=[];(Array.isArray(g.holes)?g.holes:[]).forEach(function(h){var dm=Number(h[2])||0;if(!by[dm]){by[dm]=[];keys.push(dm)}by[dm].push(Number(h[0])||0)});
    var holes=keys.map(function(dm){return(dm?"Ø"+dm:"Ø не указан")+" — "+by[dm].length+" шт. ("+by[dm].sort(function(a,b){return a-b}).map(fmt).join(", ")+" мм от начала)"}).join("; ");
    out.push('<span>'+(g.pos?"поз. "+esc(g.pos)+" — ":"")+esc(g.section||"пластина "+fmt(g.t)+" мм")+': фасонка '+fmt(Number(at[0])||0)+'–'+fmt(Number(at[1])||0)+' мм от начала, '+where+(far?", до "+fmt(far)+" мм от оси":"")+(holes?", отверстия: "+esc(holes):"")+'</span>')});
   return'<div class="fast"><b>Рёбра, пластины и фасонки по сборочному чертежу</b>'+out.join("")+'<small>'+esc(c.plates.sheet||"")+'</small></div>'
  }
  // The parts of the member by the specification of its assembly sheet, as the program's card shows them.
  function partsHtml(c){
   var rows=c.parts&&Array.isArray(c.parts.rows)?c.parts.rows:[];if(!rows.length)return"";
   return'<div class="fast"><b>Детали марки по спецификации</b>'+rows.map(function(r){return'<span>'+(r.pos?"поз. "+esc(r.pos)+" — ":"")+esc(r.section||r.name||"сечение не прочитано")+(r.length_mm?", L "+fmt(r.length_mm)+" мм":"")+(r.count?", "+fmt(r.count)+" шт.":"")+(r.note?" ("+esc(r.note)+")":"")+'</span>'}).join("")+
    '<small>'+esc(c.parts.sheet||"")+(c.parts.by?" · как "+esc(c.parts.by):"")+'</small></div>'
  }
  // The list of elements by marks (the engineer, 03.11.2026, a picture of it: «не нравится вид блока» — 5071 rows
  // «● 1 Балка / О4 − 2 280 мм / Л + 1 140 мм · низ 2 225 · верх 2 225» one under another): a row a mark — its badge, its
  // kind and section, how many and how many mounted —; opened, its elements: the place by the axes, short, and the level as
  // on the drawings (+2,225). Few found — all open; the mark of the element selected — open, the element in view.
  var plural=function(n,a,b,c){var m=n%10,h=n%100;return m===1&&h!==11?a:m>=2&&m<=4&&(h<12||h>14)?b:c};
  var lvl=function(v){v=Number(v)||0;return(v<0?"−":"+")+(Math.abs(v)/1000).toFixed(3).replace(".",",")};
  var lvls=function(c){var a=Number(c.z0)||0,b=Number(c.z2);return!Number.isFinite(b)||Math.abs(b-a)<1?lvl(a):lvl(Math.min(a,b))+" … "+lvl(Math.max(a,b))};
  var axShort=function(t){return String(t||"").replace(/\s*мм/g,"").replace(/\s+([−+–-])\s+/g," $1")};
  // The pieces of a mark: a КМД record within 2 m (by the middles) of another of its mark is the same piece (the branches
  // and lattice of a column, as the card's mass — kmdWhole); the column of the piece first. Others — a piece each.
  // The pieces of a КМД railing or stair mark (the engineer 10.12.2026 «1 марка - 1 элемент», «посмотри лестницы, там полная
  // каша»): a railing — its posts, rails, toe strip that touch in plan (150 mm) within 800 mm in height — one piece, the
  // same mark at another landing (В185 054 М1.4–М1.6 at +5,500 and +11,100) another; a flight — its two stringers 1,5 m
  // apart at most, over the same height, and each step or level end piece with the flight it lies in. Not a railing or
  // stair — null (the rule of the column's piece stays).
  function kmdGroupsOf(list){
   var c=list[0]||{},nm=String(c.mark_name||c.title||c.type_name||"")+" "+String(c.type_key||"");
   var rail=/огражд|railing|guard/i.test(nm),stair=!rail&&/лестниц|косоур|марш|stair|flight/i.test(nm);if(!rail&&!stair)return null;
   var b=list.map(function(o){var x=Number(o.x)||0,y=Number(o.y)||0,x2=o.x2!=null&&o.x2!==""?Number(o.x2):x,y2=o.y2!=null&&o.y2!==""?Number(o.y2):y;
    var zs=[o.z0,o.z1,o.z2].map(Number).filter(function(v){return isFinite(v)});if(!zs.length)zs=[0];var lo=Math.min.apply(null,zs),hi=Math.max.apply(null,zs);
    return{x0:Math.min(x,x2),x1:Math.max(x,x2),y0:Math.min(y,y2),y1:Math.max(y,y2),lo:lo,hi:hi,mx:(x+x2)/2,my:(y+y2)/2,mz:(lo+hi)/2,sl:o.geometryType!=="column"&&hi-lo>300}});
   var up=b.map(function(_,i){return i}),root=function(i){while(up[i]!==i)i=up[i]=up[up[i]];return i},join=function(i,j){up[root(i)]=root(j)};
   var touch=function(a,q,pad){return a.x0-pad<=q.x1&&q.x0-pad<=a.x1&&a.y0-pad<=q.y1&&q.y0-pad<=a.y1};
   var i,j;
   if(rail){for(i=0;i<b.length;i++)for(j=i+1;j<b.length;j++)if(touch(b[i],b[j],150)&&Math.max(b[i].lo,b[j].lo)-Math.min(b[i].hi,b[j].hi)<=800)join(i,j)}
   else{for(i=0;i<b.length;i++)if(b[i].sl)for(j=i+1;j<b.length;j++)if(b[j].sl&&touch(b[i],b[j],1500)&&Math.min(b[i].hi,b[j].hi)-Math.max(b[i].lo,b[j].lo)>0.5*Math.min(b[i].hi-b[i].lo,b[j].hi-b[j].lo))join(i,j);
    for(i=0;i<b.length;i++){if(b[i].sl)continue;var best=-1;
     for(j=0;j<b.length;j++){var s=b[j];if(!s.sl||b[i].mx<s.x0-600||b[i].mx>s.x1+600||b[i].my<s.y0-600||b[i].my>s.y1+600||b[i].mz<s.lo-200||b[i].mz>s.hi+200)continue;
      if(best<0||Math.abs(b[i].mz-s.mz)<Math.abs(b[i].mz-b[best].mz))best=j}
     if(best>=0)join(i,best)}}
   var by=new Map();b.forEach(function(_,k){var r=root(k);if(!by.has(r))by.set(r,[]);by.get(r).push(k)});
   return Array.from(by.values()).map(function(g){return g.sort(function(p,q){return(b[q].sl-b[p].sl)||(b[q].hi-b[q].lo)-(b[p].hi-b[p].lo)})})
  }
  function pieces(g){
   var mid=function(o){var x=Number(o.x)||0,y=Number(o.y)||0,x2=o.x2!=null&&o.x2!==""?Number(o.x2):x,y2=o.y2!=null&&o.y2!==""?Number(o.y2):y;return[(x+x2)/2,(y+y2)/2]};
   var out=[],kmd=[];g.forEach(function(o){if(o.kmd||o.source_section==="КМД")kmd.push(o);else out.push([o])});
   var byMark=new Map();kmd.forEach(function(o){var k=String(o.mark||"");if(!byMark.has(k))byMark.set(k,[]);byMark.get(k).push(o)});
   // (no more records than pieces by the register: each record is a piece — the clips У37 055 КМД 16 mm apart)
   var done=new Set();byMark.forEach(function(list){var nd=Math.max.apply(null,list.map(function(o){return Number(o.progress&&o.progress.total)||0}));if(nd>0&&list.length<=nd){list.forEach(function(o){done.add(o);out.push([o])});return}var grp=kmdGroupsOf(list);if(!grp)return;grp.forEach(function(gi){var q=gi.map(function(n){return list[n]});q.forEach(function(o){done.add(o)});out.push(q)})});
   kmd.forEach(function(o){if(done.has(o))return;var q=[o],i=0;done.add(o);
    while(i<q.length){var a=mid(q[i++]);kmd.forEach(function(b){if(done.has(b))return;var p=mid(b);if(Math.hypot(p[0]-a[0],p[1]-a[1])<=2000){done.add(b);q.push(b)}})}
    q.sort(function(a,b){return(b.geometryType==="column")-(a.geometryType==="column")});
    // (only a column's piece — deck sheets, railings, braces of one mark side by side stay a piece each)
    // (a cross — the two diagonals of the mark crossing at the middle, П153 — one piece)
    if(q[0].geometryType==="column")out.push(q);else{var cs=new Set();q.forEach(function(o){if(cs.has(o))return;cs.add(o);var pc=[o],a=mid(o);q.forEach(function(b){if(cs.has(b))return;var p=mid(b);if(Math.hypot(p[0]-a[0],p[1]-a[1])<=300){cs.add(b);pc.push(b)}});out.push(pc)})}});
   return out
  }
  function list(){
   var found=shown().filter(function(c){return inLay(c)&&match(c)}),by=new Map();
   found.forEach(function(c){var k=String(c.mark||"");if(!by.has(k))by.set(k,[]);by.get(k).push(c)});
   var keys=Array.from(by.keys()).sort(function(a,b){return!a?1:!b?-1:a.localeCompare(b,"ru",{numeric:true})}),auto=found.length<=40;
   $("found").innerHTML=found.length?"<b>"+found.length.toLocaleString("ru-RU")+"</b> "+plural(found.length,"элемент","элемента","элементов")+" · <b>"+keys.length.toLocaleString("ru-RU")+"</b> "+plural(keys.length,"марка","марки","марок"):"Ничего не найдено — измените поиск или фильтр";
   $("list").innerHTML=keys.slice(0,300).map(function(k){
    var g=by.get(k),c=g[0],open=auto||S.open.has(k)||g.some(function(o){return o.id===S.sel}),m=g.filter(function(o){return o.status==="mounted"}).length;
    // (a КМД mark of several records at one place — the branches and the lattice of a two-branch column, П4-1 053 КМД
    // л.1-6 — is one piece of its kind: the list gave «П4-1 разные виды 33 шт.»; the engineer 10.12.2026, a picture)
    var pcs=pieces(g),lead=pcs.map(function(q){return q[0]});c=lead[0]||c;
    var kinds=new Set(lead.map(kindOf)),profs=new Set(lead.map(function(o){return o.profile||""}));
    var kind=kinds.size===1?kindOf(c)||c.mark_name||"":"разные виды",prof=profs.size===1?c.profile||"":"";
    m=pcs.filter(function(q){return q.every(function(o){return o.status==="mounted"})}).length;var nPc=pcs.length;
    return'<div class="mk'+(open?" open":"")+'"><button type="button" class="mk-h" data-mark="'+esc(k)+'" aria-expanded="'+open+'" title="'+esc((k||"Без марки")+" — "+(nameOf(c)||kind))+'">'+
     '<i class="chev"></i><b class="chip">'+esc(k||"Без марки")+'</b><span class="mk-t">'+esc(kind)+(prof?'<small>'+esc(prof)+'</small>':"")+'</span>'+
     '<span class="mk-n" title="'+(m?"Смонтировано "+m+" из "+nPc:"Всего на схеме: "+nPc)+'">'+(m?'<i class="st mounted"></i>'+m+" из ":"")+nPc+" шт.</span></button>"+
     (open?'<div class="mk-l">'+lead.slice(0,200).map(function(o){var a=o.axisText||{};return'<button type="button" data-id="'+esc(o.id)+'" class="it'+(o.id===S.sel?" on":"")+'" title="'+esc((a.x||"")+" / "+(a.y||""))+'">'+
      '<i class="st '+esc(o.status)+'"></i><span class="ax">'+esc(axShort(a.x)+" / "+axShort(a.y))+'</span><span class="lv">'+esc(lvls(o))+"</span></button>"}).join("")+(lead.length>200?'<div class="empty">Показаны первые 200 — уточните поиск.</div>':"")+"</div>":"")+"</div>"}).join("")+
    (keys.length>300?'<div class="empty">Показаны первые 300 марок — уточните поиск.</div>':"");
   $("list").querySelectorAll("[data-mark]").forEach(function(b){b.onclick=function(){var k=b.dataset.mark;if(S.open.has(k))S.open.delete(k);else S.open.add(k);if(!S.open.has(k)&&auto)S.open.add(k);list()}});
   $("list").querySelectorAll("[data-id]").forEach(function(b){b.onclick=function(){S.sel=b.dataset.id;draw3d();window.irThreeSchemeView.focus&&window.irThreeSchemeView.focus(S.sel);details();list()}});
   var on=$("list").querySelector(".it.on");if(on&&on.scrollIntoView)on.scrollIntoView({block:"nearest"})
  }
  function details(){
   var c=D.elements.find(function(x){return x.id===S.sel}),box=$("details");
   // The card of the element: apart from the panel, shown while an element is selected.
   box.hidden=!c;if(!c){box.innerHTML="";box.classList.remove("big");return}
   var p=c.progress,a=c.axisText,cls=c.status==="mounted"?"ok":c.status==="partial"?"partial":"wait",EC=window.irSchemeElementCard,V=window.irThreeSchemeView;
   var prog=p&&p.total>0?'<div class="prog"><b>Марка '+esc(c.mark)+' по ведомости:</b> всего '+fmt(p.total)+' шт., смонтировано '+fmt(p.mounted)+', осталось '+fmt(p.left)+'<div class="bar"><i style="width:'+Math.max(0,Math.min(100,p.mounted/p.total*100))+'%"></i></div></div>':"";
   if(EC){
    var e={mark:c.mark,name:c.mark_name,type_name:/\s\/\s/.test(c.type_name||"")?"":c.type_name,type_key:c.type_key,lay:c.lay||null,group:c.scheme_group,geometry:c.geometryType,profile:c.profile,standard:c.profile_standard,section:c.section,steel:c.steel||"",joint:c.joint||null,
     status:c.status,status_label:statusText[c.status]||c.status,status_title:p&&p.total>0?"Статус по ведомости марок":"",x:c.x,y:c.y,x2:c.x2,y2:c.y2,z0:c.z0,z2:c.z2,mx:c.mx,my:c.my,mz:c.mz,r:c.r,ri:c.ri,sw:c.sw,ft:c.ft,
     doc:c.draft_doc,src_section:c.source_section,src_sheet:c.source_sheet||"",src_file:c.source_file||"",instance_status:c.instance_status,preliminary:!!c.preliminary,reasons:c.instance_reasons||[],sources:c.param_sources||null,pdf_new:c.pdf_new||null,check_note:c.check_note||"",manual:!!c.manual,confirmed:c.engineer_confirmed||null,edited:!!c.engineer_edited,
     // As in the program: the day of mounting, the sheet, the masses, the bolts, the nodes and the parts in their colours.
     status_date:c.status_date||"",status_more:c.status_more||"",delivery_more:c.delivery_more||"",sheet:c.sheet||"",mass_kmd:c.mass_kmd||null,spec:c.parts||null,
     model:V&&V.card?V.card(c.id):null,kgm:function(t){return V&&V.massPerMetre?V.massPerMetre(t,c.profile_standard):null}};
    box.innerHTML='<button type="button" class="grab" id="cardGrab" aria-label="Развернуть карточку"></button><button type="button" class="side-close" id="uncard" aria-label="Закрыть карточку">✕</button><h3>Выбранный элемент</h3><div class="ec-card">'+EC.head(e)+EC.facts(e)+EC.nodes(e)+EC.tools(e)+EC.parts(e)+EC.traits(e,{axesX:D.axesX,axesY:D.axesY,posX:D.gridX||{},posY:D.gridY||{}})+EC.drawings(e)+
     prog+fastenersHtml(c.joint)+drillHtml(c)+cutsHtml(c)+platesHtml(c)+EC.coords(e)+'</div>';
    if(EC.bind)EC.bind(box,c.id);
    $("uncard").onclick=function(){S.sel="";details();list();draw3d()};$("cardGrab").onclick=function(){box.classList.toggle("big")};return
   }
   box.innerHTML='<button type="button" class="grab" id="cardGrab" aria-label="Развернуть карточку"></button><button type="button" class="side-close" id="uncard" aria-label="Закрыть карточку">✕</button><h3>Выбранный элемент</h3>'+(c.draft?'<div class="warn">Черновое размещение из чертежей — координаты и отметки требуют проверки'+(c.draft_doc?" · "+esc(c.draft_doc):"")+'</div>':"")+
    '<div class="det-title"><b>'+esc(c.mark||"—")+'</b>'+(nameOf(c)?'<small>'+esc(nameOf(c))+'</small>':"")+'</div>'+
    (instText[c.instance_status]?'<div class="'+(c.preliminary?"warn":"inst")+'">По чертежам: '+esc(instText[c.instance_status])+(c.preliminary?" · предварительно":"")+(c.source_section?" · раздел "+esc(c.source_section):"")+
     '</div>':"")+
    (c.param_sources?'<details class="from"><summary>Откуда данные</summary>'+[["Положение","position"],["Отметки","levels"],["Наименование","name"],["Наименование на чертеже","name_other"],["Профиль","profile"],["Габарит","size"],["Другой профиль","profile_other"]].filter(function(r){return c.param_sources[r[1]]}).map(function(r){return'<div>'+esc(r[0])+': '+esc(c.param_sources[r[1]])+'</div>'}).join("")+'</details>':"")+'<div class="grid">'+
    [["Тип элемента",c.type_name],["Сечение",c.section],["Профиль",c.profile],[p&&p.total>0?"Статус по ведомости":"Статус",'<span class="'+cls+'">'+esc(statusText[c.status]||c.status)+'</span>',1],
     ["Ось "+D.axesX[0]+"–"+D.axesX[D.axesX.length-1],a.x],["Ось "+D.axesY[0]+"–"+D.axesY[D.axesY.length-1],a.y],["Коорд. X",fmt(c.x)+" мм"],["Коорд. Y",fmt(c.y)+" мм"],
     ["Низ",fmt(c.z0)+" мм"],["Верх / конец Z",fmt(c.z2)+" мм"]].concat(c.geometryType!=="column"&&c.geometryType!=="shell"&&c.geometryType!=="plate"?[["Конец X",fmt(c.x2)+" мм"],["Конец Y",fmt(c.y2)+" мм"]]:[])
     .map(function(r){return'<div><span>'+esc(r[0])+'</span><b>'+(r[2]?r[1]:esc(r[1]||"—"))+'</b></div>'}).join("")+'</div>'+
    fastenersHtml(c.joint)+drillHtml(c)+cutsHtml(c)+platesHtml(c)+partsHtml(c)+prog;
   $("uncard").onclick=function(){S.sel="";details();list();draw3d()};$("cardGrab").onclick=function(){box.classList.toggle("big")}
  }
  $("status").onchange=function(e){S.status=e.target.value;draw3d();list()};
  if($("conf"))$("conf").onchange=function(e){S.conf=e.target.value;
   if(S.conf==="prelim"&&window.irSchemeSecOf){var ks=[];D.elements.forEach(function(c){if(c.preliminary){var k=window.irSchemeSecOf(c);if(layOff.has(k)&&ks.indexOf(k)<0)ks.push(k)}});
    if(ks.length){ks.forEach(function(k){layOff.delete(k)});D.secOff=Array.from(layOff);if(window.irSchemeSecOn)window.irSchemeSecOn("export:"+D.objectId,ks)}}
   draw3d();list()};
  // All the work types together, or one of them, as in the program.
  if($("work"))$("work").onchange=function(e){S.work=e.target.value;S.sel="";details();draw3d();list()};
  $("lmin").oninput=function(e){S.min=e.target.value;draw3d();list()};
  $("lmax").oninput=function(e){S.max=e.target.value;draw3d();list()};
  $("q").oninput=function(e){S.q=e.target.value;list()};
  $("all").onclick=function(){S.hidden.clear();groups();draw3d();list()};
  $("none").onclick=function(){D.groups.forEach(function(g){S.hidden.add(g.key)});groups();draw3d();list()};
  $("labels").onchange=function(e){S.labels=e.target.checked;draw3d()};
  $("dims").onchange=function(e){S.dims=e.target.checked;draw3d()};
  // The background light or dark, one icon (the engineer, 06.11.2026: «убери цвета кроме светлого и темного.
  // Переключение где-нибудь сделай иконкой просто»): the moon — to the dark, the sun — back to the light.
  var paintBg=function(){var dark=S.bg==="dark",b=$("bgBtn");
   b.innerHTML=dark?'<svg class="ic" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="4.5"/><path d="M12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22M4.9 4.9l1.8 1.8M17.3 17.3l1.8 1.8M4.9 19.1l1.8-1.8M17.3 6.7l1.8-1.8"/></svg>':'<svg class="ic" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20.5 14.5A8.5 8.5 0 0 1 9.5 3.5a8.5 8.5 0 1 0 11 11z"/></svg>';
   document.documentElement.classList.toggle("dark",dark);b.title=dark?"Светлый фон":"Тёмный фон";b.setAttribute("aria-label",b.title);b.setAttribute("aria-pressed",String(dark))};
  paintBg();$("bgBtn").onclick=function(){S.bg=S.bg==="dark"?"standard":"dark";paintBg();draw3d()};
  // The side panel: closed until opened; a click on an element opens it on the element's card.
  var panel=function(open){$("wrap").classList.toggle("open",open);$("panel").setAttribute("aria-expanded",String(open))};
  $("panel").onclick=function(){panel(!$("wrap").classList.contains("open"))};$("close").onclick=function(){panel(false)};
  // Escape closes the card first, then the panel.
  document.addEventListener("keydown",function(e){if(e.key!=="Escape")return;if(S.sel){S.sel="";details();list();draw3d()}else if($("wrap").classList.contains("open"))panel(false)});
  // Every window closes by a click elsewhere (the engineer, 03.11.2026: «Все окна должны после открытия закрываться при
  // нажатие в другое место»): the panel of the filters, the card of an element (a click on the 3D chooses there itself),
  // the card of a node, a bolt or a crane, the help.
  document.addEventListener("pointerdown",function(e){
   var t=e.target,inside=function(sel){return t.closest&&t.closest(sel)};
   if($("wrap").classList.contains("open")&&!inside("#side")&&!inside("#panel"))panel(false);
   if(!$("help").hidden&&!inside("#help")&&!inside("#helpBtn"))$("help").hidden=true;
   var node=document.querySelector("#irThreeNode");if(node&&!node.hidden&&!inside("#irThreeNode")){var x=node.querySelector('[data-node="close"]');if(x)x.click();else node.hidden=true}
   if(S.sel&&!$("details").hidden&&!inside("#details")&&!inside("#stage3d canvas")&&!inside("#list")){S.sel="";details();list();draw3d()}
  },true);
  // «Инструкция» (was «? Помощь по 3D»; the engineer, 03.11.2026: «нормальную иконку поставь, переименуй Инструкция»): how to move through the scheme (the hints that stood under it).
  $("helpBtn").onclick=function(){$("help").hidden=!$("help").hidden};
  // (шторка — shutBtn / shutTab; после неё поле 3D сменило высоту: viewer видит это сам, телефону — новый верх поля, --st0)
  // (телефон, инженер 02.01.2027 «Там где не видно покажи как стрелку типа листай вправо»: у полосы, что уходит за край,
  // справа стрелка › — видна, пока есть что листать, нажатие листает вправо; полоса 3D перестраивается — стрелка ставится заново)
  function moreOn(bar){if(!bar)return;var m=bar.querySelector(":scope>.irmore");if(!m){m=document.createElement("button");m.type="button";m.className="irmore";m.textContent="\u203A";m.title="Листать вправо";m.setAttribute("aria-label","Листать вправо");
    m.onclick=function(e){e.stopPropagation();bar.scrollBy({left:Math.max(120,bar.clientWidth*.7),behavior:"smooth"})};bar.appendChild(m);bar.addEventListener("scroll",function(){moreSet(bar)},{passive:true})}else if(m!==bar.lastElementChild)bar.appendChild(m);moreSet(bar)}
  function moreSet(bar){var m=bar.querySelector(":scope>.irmore");if(!m)return;var w=m.hidden?0:m.offsetWidth;m.hidden=!(bar.scrollWidth-w>bar.clientWidth+2&&bar.scrollLeft+bar.clientWidth<bar.scrollWidth-w-4)}
  function moreAll(){if(!window.matchMedia||!matchMedia("(max-width:760px)").matches){[].forEach.call(document.querySelectorAll(".irmore"),function(m){m.hidden=true});return}
    moreOn(document.querySelector(".stage-bar"));moreOn(document.querySelector("#stage3d .ir-three-toolbar"))}
  setInterval(moreAll,1000);window.addEventListener("resize",moreAll);
  function shutSet(on){var w=$("wrap");if(!w)return;w.classList.toggle("shut",on);$("shutBtn").setAttribute("aria-expanded",on?"false":"true");$("shutTab").tabIndex=on?0:-1;
   setTimeout(function(){try{window.dispatchEvent(new Event("resize"))}catch(e){}},320)}
  $("shutBtn").onclick=function(){shutSet(true)};$("shutTab").onclick=function(){shutSet(false)};
  $("full").onclick=function(){var st=$("stage");if(document.fullscreenElement)document.exitFullscreen();else if(st.requestFullscreen)st.requestFullscreen()};
  function paintSum(){
   if(!$("sumMk"))return;var e=layEls(),pc=function(l){var f=window.irSchemePieces;try{return f?f(l):l.length}catch(x){return l.length}},
    st=function(k){return e.filter(function(c){return c.status===k})},f=function(n){return String(n).replace(/\B(?=(\d{3})+(?!\d))/g," ")},x=function(id,t){var n=$(id);if(n)n.textContent=t};
   var mk=new Set();e.forEach(function(c){if(c.mark)mk.add(c.work+"|"+c.mark)});
   var all=pc(e),mo=pc(st("mounted")),pa=pc(st("partial"));
   x("sumMk",f(mk.size));x("sumMkPc",f(all)+" шт.");x("sumMo",f(mo));x("sumPa",f(pa));x("sumWa",f(Math.max(0,all-mo-pa)));
   // the register of the work types whose elements are mostly in the layers shown (КМД on — the marks of the КМД)
   if(!D.reg)return;var by={},rt=0,rd=0;D.elements.forEach(function(c){var w=by[c.work]||(by[c.work]={n:0,i:0});w.n++;if(inLay(c))w.i++});
   D.reg.forEach(function(r){var w=by[r.id];if(w&&w.i*2>=w.n){rt+=r.total;rd+=r.mounted}});
   var p=rt?Math.round(rd/rt*100):0;x("sumPct",p+"%");x("sumPcs",f(rd)+" из "+f(rt)+" шт.");var bar=$("sumBar");if(bar)bar.style.width=p+"%"}
  // Живая окраска по ссылке (инженер 20.12.2026 «вот отчет … в нем одна схема», «Почему так»): страница, открытая с сервера
  // (ссылка на схему или схема в отчёте — адрес страницы отчёта), берёт там же ?live=marks — штуки по ежедневным отчётам
  // и накладным объекта сейчас — и перекрашивает марки: смонтировано = на выгрузке + (сейчас − на выгрузке), завезено по
  // накладным; при открытии, раз в 2 минуты и при возврате на вкладку. Файл, открытый с диска, не ходит никуда.
  var liveAt=0;
  function liveMarks(){
   var u;try{u=new URL(document.baseURI)}catch(e){return}if(!/^https?:$/.test(u.protocol)||!/^\/r\//.test(u.pathname)&&!/^\/[a-z0-9-]+\/(scheme|report)-[a-z0-9]{10}$/.test(u.pathname))return;
   if(Date.now()-liveAt<60e3)return;liveAt=Date.now();u.search="?live=marks";u.hash="";
   fetch(u.href,{cache:"no-store"}).then(function(r){if(!r.ok)throw 0;return r.json()}).then(function(j){
    var M=j&&j.mounted||{},L=j&&j.delivered||{},ch=0,seen={},fm=function(n){return String(Math.round(n*1000)/1000).replace(".",",").replace(/\B(?=(\d{3})+(?!\d))/g," ")};
    D.elements.forEach(function(c){
     if(c.mid!=null&&c.progress&&c.progress.total>0){var p=c.progress,t=p.total,was=p.mounted,m=Math.max(0,Math.min(t,was+(+M[c.mid]||0)-(+c.ms||0)));
      if(m!==was){var st=m>=t-1e-9?"mounted":m>0?"partial":"planned";if(!seen[c.mid]){seen[c.mid]=1;(D.reg||[]).forEach(function(r){if(String(r.id)===String(c.mw||c.work))r.mounted=Math.max(0,r.mounted+m-was)})}
       c.progress={total:t,mounted:m,left:Math.max(0,t-m),state:st};c.ms=+M[c.mid]||0;if(c.status!==st){c.status=st;c.status_date="";c.status_more=st==="partial"?fm(m)+" из "+fm(t)+" шт.":""}ch++}}
     if(c.dl){var pick=null;if(c.dl[0]&&+L[c.dl[0][0]]>0)pick=c.dl[0];else{var o=c.dl.slice(1).filter(function(x){return+L[x[0]]>0});if(o.length===1)pick=o[0]}
      var dv="",more="";if(pick){var q=+L[pick[0]],tt=+pick[1]||0,g=tt>0?Math.min(tt,q):q;dv=tt>0&&g>=tt-1e-9?"full":"part";more="Завезено "+fm(g)+(tt?" из "+fm(tt):"")+" шт."}
      if((c.dlv||"")!==dv){if(dv)c.dlv=dv;else delete c.dlv;if(more)c.delivery_more=more;else delete c.delivery_more;ch++}}
    });
    if(ch){draw3d();list();paintSum();if(S.sel)details()}
   }).catch(function(){})
  }
  setInterval(function(){if(!document.hidden)liveMarks()},120e3);document.addEventListener("visibilitychange",function(){if(!document.hidden)liveMarks()});
  function kmdNote(){var e=$("kmdNote"),f=window.irSchemeSecOf;if(!e)return;e.hidden=!(f&&!layOff.has("КМД")&&D.elements.some(function(c){return f(c)==="КМД"}))}
  window.addEventListener("ir-sec-off",function(ev){var d=ev.detail||{};if(String(d.objectId)!=="export:"+D.objectId)return;
   // (the layers switched on the 3D bar are the layers of every later picture — a closed card, a filter: they drew again
   // with the layers of the export and the whole model was built anew — the engineer 20.12.2026 «отключаю км, включаю
   // кмд … закрываю карточку, схема заново грузится вся»)
   layOff=new Set((d.off||[]).map(String));D.secOff=(d.off||[]).map(String);kmdNote();
   groups();sections();list();paintSum();var c=$("cnt");if(c)c.textContent=shown().filter(inLay).length+" из "+layEls().length});
  groups();sections();list();paintSum();details();draw3d()
 }

 // What the page shows where its scripts do not run (files, mail and messengers on the iPhone and iPad open an HTML file
 // that way): the pictures of the scheme made at export, the totals and every element by its kind. The 3D replaces it
 // as soon as it starts.
 var num=function(v){var n=Number(v);return Number.isFinite(n)?Math.round(n).toLocaleString("ru-RU"):"—"};
 function still(d){
  var st={mounted:"смонтирован",partial:"частично",planned:"не смонтирован"},byGroup=new Map();
  (d.elements||[]).forEach(function(c){var k=c.scheme_group||"";if(!byGroup.has(k))byGroup.set(k,[]);byGroup.get(k).push(c)});
  var label=function(k){var g=(d.groups||[]).find(function(x){return x.key===k});return g?g.label:k||"Без вида"};
  var rows=function(list){return list.slice().sort(function(a,b){return String(a.mark).localeCompare(String(b.mark),"ru",{numeric:true})||a.z0-b.z0}).map(function(c){
   var a=c.axisText||{},s=c.status==="mounted"?"mounted":c.status==="partial"?"partial":"planned";
   return'<tr><td><b>'+esc(c.mark||"—")+'</b></td><td>'+esc(c.title||c.type_name||"")+'<small>'+esc(c.profile||"")+'</small></td><td>'+esc([a.x,a.y].filter(Boolean).join(" / "))+'</td><td>'+num(c.z0)+'</td><td>'+num(c.z2)+'</td><td><i class="st '+s+'"></i>'+st[s]+(c.preliminary?'<small>предварительно</small>':"")+'</td></tr>'}).join("")};
  var shots=(d.shots||[]).map(function(p){return'<figure><img src="'+esc(p.src)+'" alt="'+esc(p.title)+'"><figcaption>'+esc(p.title)+'</figcaption></figure>'}).join("");
  var groups=[].concat.apply([],[...byGroup.keys()].sort(function(a,b){return byGroup.get(b).length-byGroup.get(a).length}).map(function(k){
   var list=byGroup.get(k),m=list.filter(function(c){return c.status==="mounted"}).length;
   return['<details><summary><b>'+esc(label(k))+'</b> <span>'+list.length+' шт. · смонтировано '+m+'</span></summary><div class="still-table"><table><thead><tr><th>Марка</th><th>Наименование</th><th>Оси</th><th>Низ, мм</th><th>Верх, мм</th><th>Статус</th></tr></thead><tbody>'+rows(list)+'</tbody></table></div></details>']}));
  return'<div class="still" id="still"><div class="fail" id="fail" hidden><b>3D-схема не запустилась</b><span id="failText"></span><button type="button" id="failAgain" hidden onclick="location.reload()">Открыть 3D снова</button></div><p class="still-note">Схема показана картинками: в этом окне 3D не работает. Ниже — виды схемы и все элементы по видам.</p>'+
   shots+'<h2>Элементы по видам</h2>'+groups.join("")+'</div>'
 }
 // The page head: scripts run (the class "js" — the 3D layout), and every error of the page is kept and shown. Before the 3D
 // drew, an error turns the page to the pictures with the reason; after it, the reason is a note at the bottom.
 // window.__irLoad(share 0…1, what is done now) moves the bar of loading (and shows it again for a rebuild after a filter);
 // a share of 1 or more takes it away.
 var HEAD='document.documentElement.className+=" js";try{if(window.parent!==window)document.documentElement.className+=" inframe"}catch(e){document.documentElement.className+=" inframe"}(function(){var R=document.documentElement,F=function(){var s=document.getElementById("stage3d");if(!s||R.className.indexOf("inframe")>=0)return;var t=Math.round(s.getBoundingClientRect().top+(window.scrollY||0));if(t>=0&&t<window.innerHeight*.6){R.style.setProperty("--st0",t+"px");if(!/ st0/.test(R.className))R.className+=" st0"}};document.addEventListener("DOMContentLoaded",F);window.addEventListener("resize",F);window.addEventListener("orientationchange",function(){setTimeout(F,300)})})();(function(){var E=window.__irErrors=[],W=window;'+
  'W.__irLoad=function(v,what){var b=document.getElementById("irLoad");if(!b)return;if(!(v<1)){b.hidden=true;return}b.hidden=false;var p=Math.max(2,Math.min(99,Math.round(v*100)));'+
  'b.setAttribute("aria-valuenow",p);document.getElementById("irLoadBar").style.width=p+"%";document.getElementById("irLoadPct").textContent=p+" %";if(what)document.getElementById("irLoadText").textContent=what};'+
  'W.__irFail=function(why){if(why&&E.indexOf(String(why))<0)E.push(String(why));if(W.__irOk){var n=document.getElementById("errnote");if(!n&&document.body){n=document.createElement("div");n.id="errnote";n.className="errnote";'+
  'n.innerHTML=\'<button type="button" aria-label="Закрыть">×</button><span></span>\';n.firstChild.onclick=function(){n.remove()};document.body.appendChild(n)}if(n)n.lastChild.textContent="Ошибка на странице: "+E.join("\\n");return}'+
  'document.documentElement.classList.remove("js");var f=document.getElementById("fail"),t=document.getElementById("failText");if(f&&t){f.hidden=false;t.textContent=E.join("\\n")}};'+
  'W.addEventListener("error",function(e){var m=String(e.message||"ошибка");if(/ResizeObserver loop/i.test(m))return;W.__irFail(m+(e.lineno?" (строка "+e.lineno+")":""))});'+
  'W.addEventListener("unhandledrejection",function(e){var r=e.reason;W.__irFail(String(r&&r.message||r||"ошибка"))})})()';
 // A kind of work with the code of its drawings cut to its tail («Монтаж металлоконструкций · ИР-71535.00-05.2025-01-КМ3» —
 // «… · КМ3»; the whole in the option's title): the list of the filter as wide as its field — with the whole codes it
 // opened out to the left over the scheme (the engineer, 03.11.2026: «окно кривое»).
 var workShort=function(t){var s=String(t||""),i=s.lastIndexOf(" · ");if(i<0)return s;var code=s.slice(i+3),m=/[-–.]([A-Za-zА-Яа-яЁё]{1,4}\d*(?:\.\d+)?)$/.exec(code);return m&&code.length>12?s.slice(0,i+3)+m[1]:s};
 function page(d,libs){
  var s=d.summary;
  // (the engineer, 03.11.2026: the logo at least 70 px high; the company's name where «Монтажная схема · Весь каркас»
  // stood; the pin of the address drawn, the name of the object smaller)
  var PIN='<svg class="pin" viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><path fill="currentColor" d="M12 2a7 7 0 0 0-7 7c0 5.2 7 13 7 13s7-7.8 7-13a7 7 0 0 0-7-7zm0 9.5A2.5 2.5 0 1 1 12 6.5a2.5 2.5 0 0 1 0 5z"/></svg>';
  // (the engineer, 18.11.2026: on top only the company's logo in the middle, under it the object's name, the address and
  // the date without the time in bold — the company's name, the work and «Сделано в IR Project» gone from the header; after
  // the scheme, at the very bottom, «IR Project» and the link to its page)
  var day=String(d.date||"").split(",")[0].trim();
  // (under the general contractor's flag — only the one chosen for «Монтажная схема» in the object: its logo and the company's
  // name, no row of parties and no role words; the engineer, 14.12.2026 «в монтажной схеме оставь только того кого тут
  // указали, без остальных, убери сверху заказчик, генподрядчик, субподрядчик. только название компании»)
  var coHtml=d.company.flag&&(d.company.logo||d.company.name)
   ?'<div class="hx-pt">'+(d.company.logo?'<img src="'+esc(d.company.logo)+'" alt="Логотип">':'')+(d.company.name?'<span>'+esc(d.company.name)+'</span>':'')+'</div>'
   :(d.company.logo?'<div class="hx-co"><img src="'+esc(d.company.logo)+'" alt="Логотип"></div>':"");
  var head='<header class="hx">'+coHtml+
   '<h1>'+esc(d.object.name||"Объект")+'</h1>'+(d.object.address?'<div class="addr">'+PIN+esc(d.object.address)+'</div>':"")+
   (day?'<div class="hx-date">'+esc(day)+'</div>':"")+'<span class="kmdnote" id="kmdNote" hidden>Монтажная схема по КМД на стадии разработки</span></header>';
  // (18.11.2026, later: «IR Project» itself is the link, right on the scheme at the bottom, not a strip with a second link)
  var foot='<a class="fx" href="https://a-ts.kz/ir-project/" target="_blank" rel="noopener" title="Страница IR Project">IR Project</a>';
  var pct=s.total?Math.round(s.mounted/s.total*100):0;
  // (the engineer 13.12.2026 «Элементов на схеме 2197 убери, поставь Марок сколько», «почему 49021 марка? если кмд
  // включен?»: marks — the distinct marks and their pieces as the switch «КМД» counts them, the statuses in pieces, «По
  // ведомости марок» — only of the work types of the layers switched on — paintSum; here what a page without scripts shows)
  var mk0=new Set((d.elements||[]).map(function(c){return c.work+"|"+c.mark}).filter(function(k){return!/\|$/.test(k)})).size;
  var sum='<section class="sum"><div><span>Марок на схеме</span><b id="sumMk">'+mk0+'</b> <small id="sumMkPc">'+s.placed+' шт.</small></div><div><span>Смонтировано</span><b class="ok" id="sumMo">'+s.placedMounted+'</b></div><div><span>Частично</span><b class="partial" id="sumPa">'+s.placedPartial+'</b></div>'+
   '<div><span>Не смонтировано</span><b class="wait" id="sumWa">'+(s.placed-s.placedMounted-s.placedPartial)+'</b></div>'+(s.total||d.reg?'<div class="wide"><span>По ведомости марок</span><b id="sumPct">'+pct+'%</b> <small id="sumPcs">'+s.mounted+' из '+s.total+' шт.</small><div class="bar"><i id="sumBar" style="width:'+pct+'%"></i></div></div>':"")+'</section>';
  var body='<main class="wrap" id="wrap">'+head+'<div class="area"><section class="stage" id="stage"><div class="stage-bar">'+
   // (a note while the КМД layer is shown — the engineer 20.12.2026 «в монтажной схеме в кмд в 3д допиши Монтажная схема по
   // КМД на стадии разработки», «где марки и тд»; kmdNote)
   '<label><input type="checkbox" id="labels"> Марки</label><label><input type="checkbox" id="dims"> Размеры</label>'+
   // (the background light or dark by one icon — the engineer, 06.11.2026; viewer, paintBg)
   '<button type="button" id="bgBtn" class="bgbtn" aria-pressed="false" title="Тёмный фон" aria-label="Тёмный фон"></button>'+
   '<button type="button" id="helpBtn" aria-controls="help"><svg class="ic" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20V3H6.5A2.5 2.5 0 0 0 4 5.5z"/><path d="M4 19.5A2.5 2.5 0 0 0 6.5 22H20v-5"/><path d="M9 7h7M9 11h5"/></svg><span class="lbl">Инструкция</span></button><button type="button" id="full" title="На весь экран">⛶<span class="lbl"> На весь экран</span></button><button type="button" id="panel" aria-expanded="false" aria-controls="side" title="Сведения и фильтры">☰<span class="lbl"> Сведения и фильтры</span></button><button type="button" id="shutBtn" title="Скрыть панель" aria-label="Скрыть панель" aria-expanded="true"><svg class="ic" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 15l6-6 6 6"/></svg></button></div><button type="button" class="shuttab" id="shutTab" title="Показать панель" aria-label="Показать панель" tabindex="-1"><svg class="ic" viewBox="0 0 24 24" width="14" height="14" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"/></svg>Панель</button><div id="stage3d"></div>'+foot+
   '<div class="load" id="irLoad" role="progressbar" aria-label="Загрузка 3D-схемы" aria-valuemin="0" aria-valuemax="100" aria-valuenow="2"><b>Загрузка 3D-схемы</b>'+
   '<div class="load-row"><div class="load-bar"><i id="irLoadBar"></i></div><em id="irLoadPct">2 %</em></div><span id="irLoadText">Открываем файл</span></div>'+still(d)+'</section>'+
   '<div class="box card" id="details" hidden></div>'+
   '<div class="box help" id="help" hidden><h3>Инструкция</h3><ul>'+
   '<li><b>Левая кнопка мыши</b> — вращение схемы</li><li><b>Правая кнопка или нажатое колесо</b> — сдвиг</li><li><b>Колесо</b> — приблизить или отдалить к точке под курсором</li>'+
   '<li><b>Двойной щелчок</b> — сделать точку центром вращения</li><li><b>W A S D, стрелки</b> — движение по схеме, <b>Q E</b> — вниз и вверх, <b>Shift</b> — быстрее</li>'+
   '<li><b>Щелчок по элементу</b> — его карточка; по маркеру узла — карточка узла</li><li><b>Телефон:</b> один палец — вращение, два — сдвиг и масштаб</li>'+
   '<li><b>⌃</b> справа на полосе — скрыть шапку и кнопки шторкой вверх; вернуть — язычок «Панель» сверху</li>'+
   '<li><b>☰ Сведения и фильтры</b> — сводка, виды конструкций, фильтр и список элементов</li><li>Окна закрываются щелчком в любом другом месте или клавишей Esc</li></ul>'+
   '<p>Выгружено из IR Project — только просмотр.</p></div>'+
   '<aside class="side" id="side"><div class="box"><button type="button" class="side-close" id="close" aria-label="Свернуть панель">✕</button><h3>Сводка</h3>'+sum+'</div><div class="box"><h3>Виды конструкций</h3><div class="groups" id="groups"></div><div class="groups-actions"><button type="button" id="all">Показать все</button><button type="button" id="none">Скрыть все</button></div></div>'+
   '<div class="box"><h3>Фильтр</h3>'+((d.works||[]).length>1?'<label class="f">Вид работ<select id="work"><option value="all">Все виды работ вместе</option>'+d.works.map(function(w){return'<option value="'+esc(w.id)+'" title="'+esc(w.label)+'">'+esc(workShort(w.label))+' · '+w.count+'</option>'}).join("")+'</select></label>':'')+((d.elements||[]).some(function(c){return c.preliminary})?'<label class="f" title="Предварительно — экземпляры, определённые по чертежам не полностью; показаны бледно">Достоверность<select id="conf"><option value="all">Все</option><option value="sure">Определены полностью</option><option value="prelim">Только предварительные</option></select></label>':'')+
   (new Set((d.elements||[]).map(function(c){return c.source_section||""})).size>1?'<div class="f">Разделы чертежей<div class="groups" id="sections"></div></div>':'')+'<label class="f">Статус<select id="status"><option value="all">Все</option><option value="mounted">Смонтированы</option><option value="partial">Частично</option><option value="planned">Не смонтированы</option></select></label>'+
   '<div class="row2"><label class="f">Отметка от, мм<input id="lmin" type="number" inputmode="numeric"></label><label class="f">до, мм<input id="lmax" type="number" inputmode="numeric"></label></div><div class="empty">На экране: <b id="cnt"></b></div></div>'+
   '<div class="box"><h3>Элементы</h3><input id="q" type="search" placeholder="Марка, наименование, ось" autocomplete="off"><div class="empty" id="found"></div><div class="list" id="list"></div></div>'+
   '</aside></div></main>';
  return'<!doctype html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><script>'+inline(HEAD)+'</script>'+
   '<title>'+esc((d.object.name||"Объект")+" — монтажная схема")+'</title><style>'+libs.css+'\n'+PAGE_CSS+'</style></head><body>'+body+
   (libs.packed?'<script type="application/octet-stream" id="ir-pack">'+libs.packed+'</script><script>('+inline(UNPACK.toString())+')()</script></body></html>':
   '<script type="application/json" id="ir-scheme-data">'+json(Object.assign({},d,{shots:undefined}))+'</script>'+
   '<script>window.irSchemeSections='+inline(JSON.stringify(libs.sections||[]))+';window.irSchemeFasteners='+inline(JSON.stringify(libs.fasteners||[]))+';window.irSchemeJointKb='+inline(JSON.stringify(libs.jointKb||{families:[],groups:[]}))+';</script><script>'+inline(libs.three)+'</script><script>'+inline(libs.orbit)+'</script><script>'+inline(libs.types)+'</script>'+(libs.joints?'<script>'+inline(libs.joints)+'</script>':'')+(libs.card?'<script>'+inline(libs.card)+'</script>':'')+'<script>'+inline(libs.view)+'</script>'+
   '<script>try{('+inline(viewer.toString())+')()}catch(e){window.__irFail(e&&e.message||e)}</script></body></html>')
 }
 // The data, the tables and the scripts of the 3D packed (gzip, base64) — the file is about three times lighter (5,3 MB of
 // a frame of 1600 elements were 1,9 MB; the engineer, 27.10.2026 «монтажные схемы выгруженные слишком много весят»).
 // The pictures and the list of elements stay plain: they are what a viewer without scripts shows.
 function payload(d,libs){
  return JSON.stringify({data:Object.assign({},d,{shots:undefined}),sections:libs.sections||[],fasteners:libs.fasteners||[],jointKb:libs.jointKb||{families:[],groups:[]},
   scripts:[libs.three,libs.orbit,libs.types,libs.joints||"",libs.card||"",libs.view,"try{("+viewer.toString()+")()}catch(e){window.__irFail(e&&e.message||e)}"]})
 }
 async function gzip64(text){
  if(!window.CompressionStream)return"";
  var buf=new Uint8Array(await new Response(new Blob([text]).stream().pipeThrough(new CompressionStream("gzip"))).arrayBuffer()),out="";
  for(var i=0;i<buf.length;i+=32768)out+=String.fromCharCode.apply(null,buf.subarray(i,i+32768));
  return btoa(out)
 }
 // In the page: unpacked and run in order (the 3D module after three.js), the data for the viewer in window.__irSchemeData.
 function UNPACK(){
  var W=window,el=document.getElementById("ir-pack");
  // (the scripts made here carry the nonce of this one: inside the report of the object the page runs under its rule)
  var NONCE=document.currentScript&&document.currentScript.nonce||"";
  if(!W.DecompressionStream||!W.Response||!W.Blob){W.__irFail("Этот браузер не открывает 3D-схему: откройте файл в Chrome, Edge, Яндекс Браузере, Firefox или Safari (2023 года и новее).");return}
  var say=function(v,what){if(W.__irLoad)W.__irLoad(v,what)};
  say(.03,"Распаковка данных схемы");
  var b=atob(el.textContent),u=new Uint8Array(b.length);for(var i=0;i<b.length;i++)u[i]=b.charCodeAt(i);
  // (the page of the link: the data packed by brotli in the program — src/scheme-model-pack.js lightPack, its decoder
  // window.irBrotliDecode is in the page before this block)
  var br=el.getAttribute("data-enc")==="br1";
  if(br&&typeof W.irBrotliDecode!=="function"){W.__irFail("3D-схема не распакована: нет распаковщика данных");return}
  (br?new Promise(function(ok,no){setTimeout(function(){try{var o=W.irBrotliDecode(new Int8Array(u.buffer));ok(new TextDecoder("utf-8").decode(new Uint8Array(o.buffer,o.byteOffset,o.length)))}catch(e){no(e)}},0)}):
   new Response(new Blob([u]).stream().pipeThrough(new DecompressionStream("gzip"))).text()).then(function(t){
   var P=JSON.parse(t);W.irSchemeSections=P.sections;W.irSchemeFasteners=P.fasteners;W.irSchemeJointKb=P.jointKb;W.__irSchemeData=P.data;
   // (one script a step: the bar is drawn between them; the viewer, the last, builds the model by its own steps)
   var n=P.scripts.length,k=0,next=function(){
    if(k>=n)return;var code=P.scripts[k++];
    if(code){var e=document.createElement("script");if(NONCE)e.nonce=NONCE;e.textContent=code;document.body.appendChild(e)}
    if(k<n){say(.06+.06*k/n,k<n-1?"Загрузка 3D-модуля":"Построение модели");setTimeout(next,0)}
   };
   say(.06,"Загрузка 3D-модуля");setTimeout(next,0)
  }).catch(function(e){W.__irFail("3D-схема не распакована: "+(e&&e.message||e))})
 }

 // The whole page of the exported scheme for its data — one for the «HTML» button and for the report of the object
 // (src/object-export-html.js shows this same page in its «Монтажная схема»: a change here is there too).
 async function build(d){
  // (a company given — the report of the object «под подрядчика»: without the own name and logo)
  // (under the general contractor's flag — the box of the «HTML» button, remembered for the object: the link and its
  // auto-update follow the last choice — the engineer, 19.11.2026 «в выгрузке отдельно схемы поставь Под флагом
  // генподрядчика, если галочка стоит то логотип и название генподрядчика»)
  if((!d.company||typeof d.company!=="object")&&await flagOf(d.objectId)){var gc=await contractorOf(d.objectId);if(gc&&gc.name)d.company=gc}
  if(!d.company||typeof d.company!=="object"){var company=await window.irProject.company.get().catch(function(){return{}});
   d.company={name:String(company&&company.name||""),logo:await logoOf(company)}}
  d.date=new Date().toLocaleString("ru-RU",{day:"2-digit",month:"2-digit",year:"numeric",hour:"2-digit",minute:"2-digit"});
  var libs={css:threeCss()};
  if(!Array.isArray(d.shots))try{d.shots=window.irThreeSchemeView&&window.irThreeSchemeView.snapshots?window.irThreeSchemeView.snapshots():[]}catch(_e){d.shots=[]}
  var r=await Promise.all([text(scriptUrl("vendor/three/three.min.js")),text(scriptUrl("vendor/three/OrbitControls.js")),text(scriptUrl("ai-structure-types.js")),text(scriptUrl("scheme-three-view.js")),text(scriptUrl("ai-joint-catalog.js")).catch(function(){return""}),text(scriptUrl("scheme-element-card.js")).catch(function(){return""})]);
  // (the lines of comments of the program's scripts left out — a third of the 3D module: «уменьши размер схемы выгружаемой»,
  // the engineer, 03.11.2026; the code itself unchanged)
  // (and only if the script stays whole without them: a comment /* … */ closed on a line that began with // lost its end,
  // the 3D of the link, the file and the report stood at 11 % «Загрузка 3D-модуля» from 01.01.2027 — the engineer 02.01.2027
  // «ссылка все равно висит на 11%»; then the script goes with its comments)
  var bare=function(t){var a=String(t||""),b=a.replace(/^[ \t]*\/\/.*(?:\r?\n|$)/gm,"");if(b===a)return a;try{new Function(b);return b}catch(_e){try{console.warn("IR Project: the comments of a script kept",_e&&_e.message)}catch(_e2){}return a}};
  libs.three=r[0];libs.orbit=r[1];libs.types=bare(r[2]);libs.view=bare(r[3]);libs.joints=bare(r[4]);libs.card=bare(r[5]);
  libs.sections=window.irThreeSchemeView&&window.irThreeSchemeView.sectionRows?await window.irThreeSchemeView.sectionRows().catch(function(){return[]}):[];
  libs.fasteners=window.irThreeSchemeView&&window.irThreeSchemeView.fastenerRows?await window.irThreeSchemeView.fastenerRows().catch(function(){return[]}):[];
  // The catalog of joints: the node card of the exported scheme names the type of the node as the program does.
  libs.jointKb=window.irThreeSchemeView&&window.irThreeSchemeView.jointKbRows?await window.irThreeSchemeView.jointKbRows().catch(function(){return null}):null;
  // (no «Ведомость металла» and no pictures of nodes from the sheets in the exported scheme, the link and the report —
  // the 3D there has only its bar: the engineer 27.12.2026 «убери все, кроме этого что на скриншоте. я вижу там есть
  // ведомость металла, узлы, вид и тд, убери их, не скрой, а удали, не грузи страницу», «узлы рисунки имею ввиду»)
  d=Object.assign({},d);delete d.specs;delete d.nodeCrops;
  try{libs.packed=await gzip64(payload(d,libs))}catch(_e){libs.packed=""}
  return page(d,libs)
 }
 // A picture of the file made lighter (the engineer, 12.12.2026 «Файл в ватсапе не дает открыть, только до 10 мб пишет» —
 // «а сжатие нельзя?»): a JPEG photo or view of a node written again as WebP 80 % of the same size in pixels — by eye the
 // same, a third to a half lighter; left as it was where it does not get lighter, and small pictures and PNG (logos, with
 // their transparency) not touched. memo — one picture met twice re-encoded once. Shared with the report of the object.
 function shrinkImage(url,memo){
  url=String(url||"");if(!/^data:image\/jpe?g;base64,/i.test(url)||url.length<30000||typeof document==="undefined")return Promise.resolve(url);
  if(memo&&memo.has(url))return memo.get(url);
  var p=new Promise(function(ok){var im=new Image();im.onload=function(){try{var c=document.createElement("canvas");c.width=im.naturalWidth;c.height=im.naturalHeight;c.getContext("2d").drawImage(im,0,0);
   var w=c.toDataURL("image/webp",.8);ok(/^data:image\/webp;base64,/.test(w)&&w.length<url.length*.9?w:url)}catch(_e){ok(url)}};im.onerror=function(){ok(url)};im.src=url});
  if(memo)memo.set(url,p);return p
 }
 // On whose behalf the scheme goes under the flag (src/contractor-flag.js forPart — the general contractor or the
 // subcontractor): only that one in the header, logo and name (the engineer, 14.12.2026 «только название компании»).
 async function contractorOf(id){
  try{
   var F=window.irContractorFlag;
   if(F&&F.forPart){
    var b=await F.forPart(id,"scheme");if(!b||!b.name)return null;
    return{name:b.name,logo:await logoOf({logo:b.logoPath||""}),flag:true}
   }
   var o=await window.irProject.data.objects.get(id),name=String(o&&o.general_contractor||"").trim();if(!name)return null;
   var rows=await window.irProject.data.forObject(id).section("object-meta").list().catch(function(){return[]});
   var row=(Array.isArray(rows)?rows:[]).filter(function(r){return r&&r.record_type==="general_contractor_logo"})[0];
   return{name:name,logo:await logoOf({logo:row&&row.data&&row.data.file_path||""}),flag:true}
  }catch(_e){return null}
 }
 // «Под флагом генподрядчика» — настройка объекта с выбором разделов (src/contractor-flag.js, инженер 11.12.2026 «тогда и
 // схемы и все остальное где уже стоит от генподрядчика можно убрать»): галочки перед выгрузкой больше нет, схема — и
 // кнопка «HTML», и ссылка с её обновлением — идёт под флагом, если в объекте отмечен раздел «Монтажная схема».
 async function flagOf(id){
  try{if(window.irContractorFlag)return!!(await window.irContractorFlag.forPart(id,"scheme"))}catch(_e){}
  try{return localStorage.getItem("irSchemeUnderContractor:"+String(id||""))==="1"}catch(_e){return false}
 }
 // (html given — the page already built and with its ready model, src/scheme-page.js exportSchemeHtml)
 async function save(d,ready){
  var html=typeof ready==="string"&&ready?ready:await build(d);
  return window.irProject.reportExport.html(html,safeFile((d.object.name||"Объект")+" — монтажная схема — "+d.title)+".html")
 }
 // The code of the 3D the page is built with — the same files build() takes, and this module: the scheme of the link is
// sent again when a pack of schemes brings a new 3D, not only when the members change (the hard rule of the engineer
// 27.12.2026 «СХЕМА ДОЛЖНА БЫТЬ ОДНА И ТАЖЕ!»: after a pack the link kept the 3D of the pack before).
async function codeSig(){
 var names=["vendor/three/three.min.js","vendor/three/OrbitControls.js","ai-structure-types.js","scheme-three-view.js","ai-joint-catalog.js","scheme-element-card.js","scheme-export-html.js"];
 var r=await Promise.all(names.map(function(n){return text(scriptUrl(n)).catch(function(){return"-"})}));
 var t=r.map(function(x,i){return names[i]+":"+x.length+":"+x}).join("\n");
 try{var h=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(t));return Array.from(new Uint8Array(h)).map(function(b){return b.toString(16).padStart(2,"0")}).join("").slice(0,32)}
 catch(_e){var a=0;for(var i=0;i<t.length;i++)a=(a*31+t.charCodeAt(i))|0;return t.length+":"+a}
}
window.irSchemeHtmlExport={save:save,build:build,codeSig:codeSig,page:page,viewer:viewer,payload:payload,gzip64:gzip64,unpack:UNPACK,shrinkImage:shrinkImage};
})();
