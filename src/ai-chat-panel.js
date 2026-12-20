/*
 * IR Project: the engineer's chat with Claude in the program window (src/ai-chat.js in the main process). A round
 * button with the sign of a chat (bottom right; the engineer drags it, and the panel by its title, anywhere in the
 * window, the places are remembered) opens the panel: the conversation, the element selected on the montage scheme that goes
 * with the message, a screenshot of the window (taken with the panel hidden), photos from the computer (button «Фото»,
 * pasted or dropped) and the text. The message goes to Claude through GitHub of the program (or the task «Чат IR
 * Project» on claude.ai by its key). Claude's answers are read every 8 seconds while the panel is open and every 30
 * seconds otherwise: a badge counts the new ones, a note over the button and a notification of Windows (when the
 * program is not in front) tell of each answer once.
 * The button and the panel stand over the montage scheme opened on the whole screen too (the engineer, 31.10.2026:
 * «когда на весь экран монтажная схема, чат также показывается»; its stage stands at z-index 2147483000).
 * A computer without Claude of its own, signed in to the company's server, writes to the administrators: the panel is
 * «Чат с администратором», their answers and Claude's answers passed on by them come here. The administrator has a tab
 * «Инженеры»: the engineers' messages with «Передать Claude» and «Ответить», and the queue of their recognition
 * (src/server-relay.js; the engineer, 10.11.2026 «чат с администратором — а дальше администратор клоду отправляет»).
 */
(function(){
 "use strict";
 if(window.irChatPanel)return;
 const ai=()=>window.irProject&&window.irProject.ai;
 const invoke=(ch,arg)=>ai()&&ai().invoke?ai().invoke(ch,arg):Promise.reject(Error("Чат появится после обновления программы"));
 const esc=v=>String(v??"").replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
 // Claude's answer: paragraphs, **bold**, `code`, lists; links shown as text (the window does not open pages).
 const md=t=>esc(t).replace(/`([^`\n]+)`/g,"<code>$1</code>").replace(/\*\*([^*\n]+)\*\*/g,"<b>$1</b>").replace(/\[([^\]\n]+)\]\((https?:[^)\s]+)\)/g,'$1 <small>($2)</small>')
  .split(/\n{2,}/).map(p=>/^\s*[-*•] /m.test(p)?"<ul>"+p.split(/\n/).map(l=>"<li>"+l.replace(/^\s*[-*•] /,"")+"</li>").join("")+"</ul>":"<p>"+p.replace(/\n/g,"<br>")+"</p>").join("");
 const time=t=>{const d=new Date(t);return isNaN(d)?"":d.toLocaleString("ru-RU",{day:"2-digit",month:"2-digit",hour:"2-digit",minute:"2-digit"})};
 const css=`
 .irc-fab{position:fixed;right:18px;bottom:18px;z-index:2147483100;width:54px;height:54px;border-radius:50%;border:0;background:#1d4ed8;color:#fff;font:600 13px/1 system-ui,sans-serif;box-shadow:0 6px 18px rgba(15,35,80,.28);cursor:pointer;display:flex;align-items:center;justify-content:center;padding:0;touch-action:none}
 .irc-fab svg{width:27px;height:27px;pointer-events:none}.irc-fab.irc-moving{cursor:grabbing;box-shadow:0 10px 26px rgba(15,35,80,.38)}
 .irc-fab:hover{background:#1e40af}.irc-fab b{position:absolute;top:-4px;right:-4px;min-width:20px;height:20px;border-radius:10px;background:#e8590c;color:#fff;font-size:11px;line-height:20px;padding:0 5px}
 .irc-panel{position:fixed;right:18px;bottom:84px;z-index:2147483101;width:min(420px,calc(100vw - 36px));height:min(640px,calc(100vh - 110px));display:flex;flex-direction:column;background:#fff;color:#1f2933;border:1px solid #d5dde6;border-radius:12px;box-shadow:0 14px 40px rgba(15,35,80,.25);font:14px/1.45 system-ui,"Segoe UI",sans-serif}
 .irc-panel[hidden]{display:none}
 .irc-head{display:flex;align-items:center;gap:8px;padding:12px 14px;border-bottom:1px solid #e3e8ee;cursor:grab;user-select:none;touch-action:none}.irc-panel.irc-moving .irc-head{cursor:grabbing}.irc-head h3{margin:0;font-size:15px;flex:1}.irc-head small{display:block;color:#6b7785;font-weight:400;font-size:12px}
 .irc-head button{border:0;background:none;font-size:20px;cursor:pointer;color:#6b7785}
 .irc-note{margin:8px 12px 0;padding:8px 10px;border-radius:8px;background:#fff4e5;color:#7a4b00;font-size:12.5px}.irc-note:empty{display:none}
 .irc-list{flex:1;overflow:auto;padding:10px 12px;display:flex;flex-direction:column;gap:8px;background:#f6f8fb}
 .irc-empty{color:#6b7785;font-size:13px;text-align:center;margin:auto 10px}
 .irc-msg{max-width:88%;padding:8px 10px;border-radius:10px;background:#fff;border:1px solid #e1e7ee;word-wrap:break-word}
 .irc-msg.user{align-self:flex-end;background:#e8f0fe;border-color:#c9daf8}
 .irc-msg p{margin:0 0 6px}.irc-msg p:last-child{margin:0}.irc-msg ul{margin:0 0 6px;padding-left:18px}.irc-msg code{background:#eef1f5;padding:0 3px;border-radius:3px}
 .irc-meta{font-size:11.5px;color:#6b7785;margin-top:4px;display:flex;gap:8px;flex-wrap:wrap}.irc-meta .err{color:#b42318}
 .irc-meta button{border:0;background:none;color:#1d4ed8;cursor:pointer;padding:0;font-size:11.5px}
 .irc-ctxline{font-size:12px;color:#44515e;margin-top:4px}
 /* The question an answer is to, above the answer in another colour (the engineer, 27.10.2026); a click shows it in the list. */
 .irc-q{margin:0 0 8px;padding:6px 8px;border-left:3px solid #d97706;border-radius:6px;background:#fff7e6;color:#7a4b00;font-size:12.5px;cursor:pointer}
 .irc-q b{display:block;font-size:11px;letter-spacing:.03em;text-transform:uppercase;color:#b45309;margin-bottom:2px}.irc-q small{display:block;margin-top:2px;color:#92400e}
 .irc-msg.irc-flash{box-shadow:0 0 0 2px #f59e0b}
 .irc-msg.irc-new{border-color:#16a34a;box-shadow:0 0 0 1px #16a34a}
 /* A button of an answer (31.10.2026: «если его нет удали»): the program does it on the montage scheme when pressed. */
 .irc-acts{display:flex;flex-direction:column;gap:4px;margin-top:6px}
 .irc-acts button{align-self:flex-start;border:1px solid #b91c1c;background:#fff;color:#b91c1c;border-radius:6px;padding:4px 10px;font:inherit;font-size:12.5px;cursor:pointer}
 .irc-acts button:disabled{opacity:.6;cursor:default}.irc-acts small{color:#44515e;font-size:12px}
 .irc-shot{display:block;margin-top:6px;max-width:100%;border-radius:6px;border:1px solid #d5dde6;cursor:zoom-in}
 .irc-form{border-top:1px solid #e3e8ee;padding:10px 12px;display:flex;flex-direction:column;gap:6px}
 .irc-ctx{display:flex;gap:6px;align-items:center;font-size:12.5px;background:#eef4ff;border-radius:6px;padding:4px 8px;color:#1f3a68}.irc-ctx[hidden]{display:none}
 .irc-ctx span{flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.irc-ctx button{border:0;background:none;cursor:pointer;color:#44515e}
 .irc-form textarea{resize:vertical;min-height:64px;max-height:220px;padding:8px;border:1px solid #cfd8e3;border-radius:8px;font:inherit}
 .irc-row{display:flex;align-items:center;gap:8px}.irc-row label{flex:1;font-size:12.5px;color:#44515e;display:flex;gap:7px;align-items:center;cursor:pointer;user-select:none;margin:0}
 /* The page styles every input as a field: the box of «Приложить снимок экрана» is a plain checkbox again. */
 .irc-row label input[type=checkbox]{appearance:auto!important;-webkit-appearance:checkbox!important;width:16px!important;height:16px!important;min-width:16px!important;min-height:0!important;margin:0!important;padding:0!important;border:0!important;box-shadow:none!important;flex:0 0 16px;accent-color:#1d4ed8;cursor:pointer}
 .irc-row button{border:0;border-radius:8px;background:#1d4ed8;color:#fff;padding:7px 14px;font-weight:600;cursor:pointer}.irc-row button:disabled{opacity:.55;cursor:default}
 .irc-row .irc-attach{background:#fff;color:#1d4ed8;border:1px solid #9db7ef;padding:6px 10px;font-weight:600;display:inline-flex;align-items:center;gap:6px}.irc-attach svg{width:17px;height:17px;flex:0 0 17px}.irc-row .irc-attach{white-space:nowrap}.irc-row .irc-attach:hover{background:#eef4ff}
 .irc-photos{display:flex;flex-direction:column;gap:6px;max-height:42vh;overflow:auto}.irc-photos[hidden]{display:none}
 .irc-photos>b{font-size:12px;color:#44515e;font-weight:600}
 .irc-photos .irc-pic{display:flex;gap:8px;align-items:flex-start}
 .irc-photos .irc-pic textarea{width:100%;box-sizing:border-box;min-height:56px;height:56px;font-size:12.5px;padding:5px 7px;resize:vertical}
 .irc-photos .irc-pic small{display:block;color:#5b6b7b;font-size:11px;margin-top:2px}
 .irc-photos span{position:relative;flex:0 0 72px;width:72px;height:56px;border-radius:6px;overflow:hidden;border:1px solid #cfd8e3;background:#f6f8fb;cursor:zoom-in}
 .irc-photos img{width:100%;height:100%;object-fit:cover;display:block}
 .irc-photos i{position:absolute;left:2px;bottom:2px;background:rgba(15,35,80,.75);color:#fff;font:600 10px/14px system-ui;padding:0 4px;border-radius:4px;font-style:normal}
 .irc-photos button{position:absolute;top:2px;right:2px;width:18px;height:18px;border-radius:9px;border:0;background:rgba(15,35,80,.7);color:#fff;font-size:12px;line-height:18px;padding:0;cursor:pointer}
 .irc-panel.irc-drop{outline:3px dashed #1d4ed8;outline-offset:-6px}
 .irc-toast{position:fixed;right:18px;bottom:84px;z-index:2147483102;width:min(340px,calc(100vw - 36px));background:#fff;border:1px solid #e3eaef;border-left:4px solid #1769e0;border-radius:12px;box-shadow:0 18px 50px rgba(20,40,58,.22);padding:10px 12px;font:13px/1.45 Inter,"Segoe UI",Arial,sans-serif;color:#263f50;display:flex;flex-direction:column;gap:8px}
 .irc-toast[hidden]{display:none}.irc-toast b{font-size:13.5px}.irc-toast span{color:#44515e;overflow:hidden;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical}
 .irc-toast div{display:flex;gap:8px;justify-content:flex-end}.irc-toast button{height:34px;min-height:34px;padding:0 14px;border:1px solid #1769e0;border-radius:8px;background:#1769e0;color:#fff;font:600 13px/1 Inter,"Segoe UI",Arial,sans-serif;cursor:pointer}.irc-toast button:hover{background:#1259c4}.irc-toast button.alt{background:#fff;color:#3c4654;border-color:#d8e1e7}.irc-toast button.alt:hover{background:#f6f8fa}
 .irc-link{margin:8px 12px 0;padding:10px;border-radius:8px;background:#eef4ff;color:#1f3a68;font-size:12.5px;display:flex;flex-direction:column;gap:6px}.irc-link[hidden]{display:none}
 .irc-link ol{margin:0;padding-left:18px}.irc-link input{padding:6px 8px;border:1px solid #cfd8e3;border-radius:6px;font:12.5px monospace}
 .irc-link details small{display:block;margin:4px 0;color:#44515e}.irc-link summary{cursor:pointer;color:#1d4ed8}
 .irc-link div{display:flex;gap:6px;flex-wrap:wrap}.irc-link button{border:0;border-radius:6px;background:#1d4ed8;color:#fff;padding:6px 12px;font-weight:600;cursor:pointer}.irc-link button.alt{background:#fff;color:#1d4ed8;border:1px solid #9db7ef}
 .irc-head .irc-relink{font-size:11.5px;color:#1d4ed8;border:0;background:none;padding:0;cursor:pointer}
 .irc-zoom{position:fixed;inset:0;z-index:2147483105;background:rgba(10,20,35,.82);display:flex;align-items:center;justify-content:center;cursor:zoom-out}.irc-zoom img{max-width:94vw;max-height:92vh;border-radius:6px}
 .irc-tabs{display:flex;gap:4px;padding:8px 12px 0}.irc-tabs[hidden]{display:none}
 .irc-tabs button{flex:1;border:1px solid #cfd8e3;background:#fff;color:#44515e;border-radius:7px;padding:5px 8px;font:600 12.5px system-ui,sans-serif;cursor:pointer;position:relative}
 .irc-tabs button.on{background:#1d4ed8;border-color:#1d4ed8;color:#fff}.irc-tabs button b{display:inline-block;min-width:18px;margin-left:4px;border-radius:9px;background:#e8590c;color:#fff;font-size:11px;line-height:18px;padding:0 4px}.irc-tabs button b:empty{display:none}
 .irc-inbox{flex:1;overflow:auto;padding:10px 12px;display:flex;flex-direction:column;gap:8px;background:#f6f8fb}.irc-inbox[hidden],.irc-list[hidden],.irc-form[hidden]{display:none}
 .irc-jobs{font-size:12px;color:#1f3a68;background:#eef4ff;border-radius:8px;padding:7px 9px;display:flex;flex-direction:column;gap:4px}
 .irc-jobs label{display:flex;gap:6px;align-items:center;cursor:pointer;margin:0}.irc-jobs input[type=checkbox]{appearance:auto!important;-webkit-appearance:checkbox!important;width:15px!important;height:15px!important;min-height:0!important;margin:0!important;padding:0!important;flex:0 0 15px}
 .irc-in{background:#fff;border:1px solid #e1e7ee;border-radius:10px;padding:8px 10px}.irc-in.new{border-color:#f59e0b;box-shadow:0 0 0 1px #f59e0b}
 .irc-in-head{font-size:12px;color:#6b7785;margin-bottom:4px}.irc-in-head b{color:#1f2933}.irc-in p{margin:0 0 6px;white-space:pre-wrap;word-wrap:break-word}
 .irc-ans{margin-top:6px;padding:6px 8px;border-left:3px solid #1d4ed8;background:#f3f6fb;border-radius:6px;font-size:13px}.irc-ans.claude{border-left-color:#7c3aed}.irc-ans>b{display:block;font-size:11px;color:#44515e}
 .irc-in-acts{display:flex;gap:6px;margin-top:8px;flex-wrap:wrap}.irc-in-acts button,.irc-in-reply button{border:0;border-radius:7px;background:#1d4ed8;color:#fff;padding:5px 11px;font:600 12.5px system-ui,sans-serif;cursor:pointer}
 .irc-in-acts button.alt{background:#fff;color:#1d4ed8;border:1px solid #9db7ef}.irc-in-acts button:disabled,.irc-in-reply button:disabled{opacity:.55;cursor:default}
 .irc-in-reply{display:flex;flex-direction:column;gap:6px;margin-top:6px}.irc-in-reply[hidden]{display:none}.irc-in-reply textarea{min-height:56px;padding:6px 8px;border:1px solid #cfd8e3;border-radius:7px;font:inherit;resize:vertical}.irc-in-reply button{align-self:flex-end}
 .irc-in-err{color:#b42318;font-size:12px}
 .irc-fab[hidden]{display:none}.irc-hide .irc-fab,.irc-hide .irc-panel,.irc-hide .irc-toast{display:none!important}
 @media print{.irc-fab,.irc-panel,.irc-toast{display:none!important}}`;
 const style=document.createElement("style");style.textContent=css;document.head.appendChild(style);
 const fab=document.createElement("button");fab.type="button";fab.className="irc-fab";fab.title="Чат с Claude: замечания по монтажной схеме. Значок можно перетащить в любое место";fab.setAttribute("aria-label","Чат с Claude");
 fab.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 6.5A2.5 2.5 0 0 1 6.5 4h11A2.5 2.5 0 0 1 20 6.5v8a2.5 2.5 0 0 1-2.5 2.5H11l-4.5 3.5V17A2.5 2.5 0 0 1 4 14.5z"/><path d="M8.5 9h7M8.5 12.5h4.5"/></svg><b hidden></b>';
 const panel=document.createElement("aside");panel.className="irc-panel";panel.hidden=true;
 panel.innerHTML=`<div class="irc-head" title="Окно чата можно перетащить за заголовок; двойной щелчок — вернуть к значку"><h3><span data-title>Чат с Claude</span><small><span data-sub>Сообщение сразу уходит Claude — ответ и отчёт придут сюда</span> <button type="button" class="irc-relink" data-relink hidden>ключ claude.ai</button></small></h3><button type="button" data-close title="Закрыть">×</button></div>
 <div class="irc-link" hidden><b>Чат пока не может отправлять</b><span>Войдите в программу (профиль вверху справа → «Войти») — тогда сообщения пойдут администратору, он ответит сам или передаст Claude. Или администратор один раз вставляет ключ GitHub в настройках ИИ, раздел «Отправка обучения в репозиторий». После этого всё, что ждёт, уйдёт само.</span>
 <details><summary>Ключ задачи claude.ai (необязательно)</summary><small>Если у вас есть ключ задачи «Чат IR Project» (начинается с sk-ant-) и её адрес Fire URL — вставьте их, сообщения пойдут туда.</small>
 <input type="password" placeholder="sk-ant-…" autocomplete="off" spellcheck="false" data-key>
 <input placeholder="https://api.anthropic.com/v1/claude_code/routines/trig_…/fire" autocomplete="off" spellcheck="false" data-url><div><button type="button" data-link>Подключить</button></div></details></div>
 <div class="irc-tabs" hidden><button type="button" data-tab="claude" class="on">Claude</button><button type="button" data-tab="inbox">Инженеры<b></b></button></div>
 <div class="irc-note"></div><div class="irc-list"></div><div class="irc-inbox" hidden></div>
 <form class="irc-form"><div class="irc-ctx" hidden><span></span><button type="button" title="Не прикладывать элемент">×</button></div>
 <textarea placeholder="Что не так или что сделать? Например: «у колонны К7 нет базы». Несколько мест: напишите про первое и нажмите «＋ Снимок», поверните схему, напишите про следующее и снова «＋ Снимок» — потом «Отправить», всё уйдёт одним сообщением. Фото можно вставить сюда (Ctrl+V) или перетащить."></textarea>
 <div class="irc-photos" hidden></div>
 <div class="irc-row"><label><input type="checkbox" checked> Приложить снимок экрана</label><button type="button" class="irc-attach" data-snap title="Снять схему сейчас и положить снимок в сообщение с текстом из поля как комментарием. Можно собрать до 12 снимков, потом «Отправить» — всё уйдёт одним сообщением">＋ Снимок</button><button type="button" class="irc-attach" data-photo title="Приложить фото или картинку с компьютера"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4.5" width="18" height="15" rx="2.5"/><circle cx="8.8" cy="10" r="1.7"/><path d="M21 15.5l-4.8-4.8L7.5 19.5"/></svg>Фото</button><input type="file" accept="image/*" multiple hidden><button type="submit">Отправить</button></div></form>`;
 const toast=document.createElement("div");toast.className="irc-toast";toast.hidden=true;toast.setAttribute("role","status");
 toast.innerHTML='<b>Ответ в чате</b><span></span><div><button type="button" class="alt" data-later>Позже</button><button type="button" data-open>Открыть чат</button></div>';
 document.body.append(fab,panel,toast);
 const list=panel.querySelector(".irc-list"),note=panel.querySelector(".irc-note"),form=panel.querySelector("form"),area=form.querySelector("textarea"),withShot=form.querySelector("input[type=checkbox]"),sendBtn=form.querySelector("[type=submit]"),ctxBox=form.querySelector(".irc-ctx");
 const photoBox=form.querySelector(".irc-photos"),photoInput=form.querySelector("input[type=file]");
 // The pictures of the next message — screenshots collected with «＋ Снимок» (each with its comment and the element
 // selected then) and photos from the computer: kept by the main process at once, shown here until sent, the list kept
 // in the window's storage (a closed panel, another tab or a restart of the program do not lose it).
 const DRAFT="irc-draft",MAX_PICS=12;
 let photos=(()=>{try{const v=JSON.parse(localStorage.getItem(DRAFT)||"[]");return Array.isArray(v)?v.filter(p=>p&&/^s[a-z0-9]+$/i.test(String(p.id))).slice(0,MAX_PICS).map(p=>({id:String(p.id),note:String(p.note||""),kind:p.kind==="shot"?"shot":"photo",el:p.el&&typeof p.el==="object"?p.el:null,url:""})):[]}catch(_e){return[]}})();
 const keepDraft=()=>{try{photos.length?localStorage.setItem(DRAFT,JSON.stringify(photos.map(({url,...p})=>p))):localStorage.removeItem(DRAFT)}catch(_e){}};
 let state={messages:[],unread:0,link:null},dropElement=false,busy=false,timer=null,relink=false;
 const acted=new Map();
 const linkBox=panel.querySelector(".irc-link"),keyInput=linkBox.querySelector("[data-key]"),urlInput=linkBox.querySelector("[data-url]");
 const shots=new Map();
 // ---- The button and the panel go where the engineer drags them (the button by itself, the panel by its title), the
 // places kept in the window's storage (shared by the tabs). A panel never dragged, and the note of an answer, open by
 // the button; a double click on the title brings the panel back to it.
 const PLACE="irc-place";
 const spot=(()=>{try{const v=JSON.parse(localStorage.getItem(PLACE)||"{}");return v&&typeof v==="object"?v:{}}catch(_e){return{}}})();
 const keep=()=>{try{localStorage.setItem(PLACE,JSON.stringify(spot))}catch(_e){}};
 const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
 const FAB_EDGE=18;
 // (the window without its scroll bars: counted by innerWidth, a button at the right side stood half under the bar of the
 // page — the engineer's picture, 13.11.2026 «иконка чата криво показывается»)
 const viewW=()=>Math.min(innerWidth,document.documentElement.clientWidth||innerWidth),viewH=()=>Math.min(innerHeight,document.documentElement.clientHeight||innerHeight);
 function put(box,x,y){
  if(!innerWidth||!innerHeight||!Number.isFinite(x)||!Number.isFinite(y))return;
  // (the button not closer than 18 points to a side of the window — the engineer, 13.11.2026: «сделай отступ для кнопки
  // чата снизу и справа»; the panel and the note — 4)
  const e=box===fab?FAB_EDGE:4;
  box.style.left=clamp(x,e,viewW()-box.offsetWidth-e)+"px";box.style.top=clamp(y,e,viewH()-box.offsetHeight-e)+"px";box.style.right=box.style.bottom="auto"
 }
 // A dragged place is kept from the nearest sides of the window (the engineer, 13.11.2026: «чат кнопка … чтобы всегда
 // был в одном месте даже при малом окне»): kept from the left top corner, a button put at the right bottom of a large
 // window stood somewhere else in a small one and at the corner again only by the clamp. `r`, `b` — from the right and
 // the bottom side; a place of an older version (x, y only) is read as before.
 function putAt(box,p){put(box,p.r!==undefined?viewW()-box.offsetWidth-p.r:p.x,p.b!==undefined?viewH()-box.offsetHeight-p.b:p.y)}
 function spotOf(box){
  const r=box.getBoundingClientRect(),o={x:r.left,y:r.top};
  if(r.left+r.width/2>viewW()/2)o.r=Math.max(4,viewW()-r.right);if(r.top+r.height/2>viewH()/2)o.b=Math.max(4,viewH()-r.bottom);o.v=3;return o
 }
 // Above the button, or below it, on the side of the window the button is on; beside it when neither has room.
 function byButton(box){
  if(fab.hidden){box.style.left=box.style.top=box.style.right=box.style.bottom="";return}
  const f=fab.getBoundingClientRect(),w=box.offsetWidth,h=box.offsetHeight,left=f.left+f.width/2<innerWidth/2;
  if(f.top-12-h>=4)put(box,left?f.left:f.right-w,f.top-12-h);
  else if(f.bottom+12+h<=innerHeight-4)put(box,left?f.left:f.right-w,f.bottom+12);
  else put(box,left?f.right+12:f.left-12-w,f.top+f.height/2-h/2)
 }
 function follow(){if(!panel.hidden&&!spot.panel)byButton(panel);if(!toast.hidden)byButton(toast)}
 function arrange(){
  if(spot.fab&&!fab.hidden){putAt(fab,spot.fab);if(!(spot.fab.v>=3)){spot.fab=spotOf(fab);keep()}}
  if(spot.panel&&!panel.hidden)putAt(panel,spot.panel);
  follow()
 }
 let draggedAt=0;
 function drag(handle,box,name){
  handle.addEventListener("pointerdown",ev=>{
   if(ev.button!==0||handle!==box&&ev.target.closest("button,input,a"))return;
   const r=box.getBoundingClientRect(),dx=ev.clientX-r.left,dy=ev.clientY-r.top,x0=ev.clientX,y0=ev.clientY;let moved=false;
   const move=e=>{
    if(!moved&&Math.hypot(e.clientX-x0,e.clientY-y0)<6)return;
    moved=true;box.classList.add("irc-moving");put(box,e.clientX-dx,e.clientY-dy);if(box===fab)follow()
   };
   const up=()=>{
    handle.removeEventListener("pointermove",move);handle.removeEventListener("pointerup",up);handle.removeEventListener("pointercancel",up);
    box.classList.remove("irc-moving");if(!moved)return;
    draggedAt=Date.now();spot[name]=spotOf(box);keep()
   };
   try{handle.setPointerCapture(ev.pointerId)}catch(_e){}
   handle.addEventListener("pointermove",move);handle.addEventListener("pointerup",up);handle.addEventListener("pointercancel",up)
  })
 }
 drag(fab,fab,"fab");drag(panel.querySelector(".irc-head"),panel,"panel");
 panel.querySelector(".irc-head").addEventListener("dblclick",ev=>{if(ev.target.closest("button"))return;delete spot.panel;keep();follow()});
 window.addEventListener("resize",arrange);
 // What goes with the message: the page's own context (the montage scheme gives its selected element) and the window.
 function context(){
  let c=null;try{c=typeof window.irChatContext==="function"?window.irChatContext():null}catch(_e){c=null}
  c=c&&typeof c==="object"?{...c}:{};
  if(!c.page)c.page=(document.querySelector("h1,h2")?.textContent||document.title||"").trim().slice(0,120);
  c.route=location.hash||"";
  // Who writes: the profile of the program (Администратор, Инженер ПТО, Гость).
  try{const r=window.irAccess&&window.irAccess.role&&window.irAccess.role();if(r)c.user=(window.irAccess.perms&&window.irAccess.perms()?.name)||{admin:"Администратор",engineer:"Инженер ПТО",guest:"Гость"}[r]||r}catch(_e){}
  if(dropElement)delete c.element;
  return c
 }
 function paintContext(){
  const e=context().element;ctxBox.hidden=!e;
  if(e)ctxBox.querySelector("span").textContent="Элемент: "+[e.mark,e.name].filter(Boolean).join(" · ")
 }
 function warn(){
  const l=state.link;
  if(state.error)return state.error;
  return""
 }
 // ---- The administrator: the tab «Инженеры» — their messages, «Передать Claude», «Ответить», the queue of recognition.
 const tabs=panel.querySelector(".irc-tabs"),inboxBox=panel.querySelector(".irc-inbox");
 let tab="claude";const drafts=new Map(),replying=new Set(),inErr=new Map(),inBusy=new Set(),inImgs=new Map();
 function paintInbox(){
  const ib=state.inbox||{items:[]},j=ib.jobs||{};
  // a reply being typed is not lost when the list is drawn again
  inboxBox.querySelectorAll("textarea[data-draft]").forEach(t=>drafts.set(t.dataset.draft,t.value));
  const jobs=!j.admin?"":'<div class="irc-jobs"><span><b>Распознавание для инженеров без Claude</b> — '+(!j.claude?"на этом компьютере Claude не подключён, листы обработает администратор с Claude":
   j.on?"листы инженеров обрабатывает эта программа вашим Claude":"на этом компьютере выключено")+(j.waiting?" · в очереди: "+j.waiting:"")+'</span>'+
   (j.current?'<span>Сейчас: '+esc(j.current.author||"инженер")+" — "+esc(j.current.title||"листы")+'</span>':"")+
   (j.claude?'<label><input type="checkbox" data-jobs'+(j.on?" checked":"")+'> Обрабатывать на этом компьютере (пока программа открыта)</label>':"")+'</div>';
  const items=(ib.items||[]).slice().reverse();
  inboxBox.innerHTML=jobs+(ib.error?'<div class="irc-in-err">'+esc(ib.error)+"</div>":"")+(items.length?items.map(m=>{
   const e=m.context&&m.context.element,open=replying.has(m.id),busy=inBusy.has(m.id),err=inErr.get(m.id);
   return'<div class="irc-in'+(m.answers.length?"":" new")+'"><div class="irc-in-head"><b>'+esc(m.name)+"</b>"+(m.computer?" · "+esc(m.computer):"")+" · "+time(m.at)+"</div><p>"+esc(m.text)+"</p>"+
    (e?'<div class="irc-ctxline">Элемент: '+esc([e.mark,e.name].filter(Boolean).join(" · "))+"</div>":"")+(m.context&&m.context.object?'<div class="irc-ctxline">Объект: '+esc(m.context.object)+"</div>":"")+
    m.images.map(n=>{const k=m.id+"|"+n;return'<img class="irc-shot" data-inimg="'+esc(k)+'" alt="снимок"'+(inImgs.get(k)?' src="'+inImgs.get(k)+'"':"")+">"}).join("")+
    m.answers.map(a=>'<div class="irc-ans '+(a.from==="claude"?"claude":"")+'"><b>'+(a.from==="claude"?"Claude":"Администратор"+(a.by?" · "+esc(a.by):""))+" · "+time(a.at)+"</b>"+(a.from==="claude"?md(a.text):esc(a.text).replace(/\n/g,"<br>"))+"</div>").join("")+
    '<div class="irc-in-acts"><button type="button" data-fwd="'+esc(m.id)+'"'+(m.forwarded||busy?" disabled":"")+">"+(m.forwarded?"Передано Claude":"Передать Claude")+'</button><button type="button" class="alt" data-reply="'+esc(m.id)+'">Ответить</button></div>'+
    (err?'<div class="irc-in-err">'+esc(err)+"</div>":"")+
    '<div class="irc-in-reply"'+(open?"":" hidden")+'><textarea data-draft="'+esc(m.id)+'" placeholder="Ваш ответ инженеру">'+esc(drafts.get(m.id)||"")+'</textarea><button type="button" data-answer="'+esc(m.id)+'"'+(busy?" disabled":"")+">Отправить ответ</button></div></div>"
  }).join(""):'<div class="irc-empty">Сообщений от инженеров пока нет. Сюда пишут те, у кого в программе не подключён Claude: вы отвечаете сами или передаёте сообщение Claude — его ответ вернётся инженеру сам.</div>');
  inboxBox.querySelectorAll("img[data-inimg]").forEach(img=>{if(img.src)return;const k=img.dataset.inimg,cut=k.indexOf("|");
   invoke("ai-montage:chat-inbox-image",{id:k.slice(0,cut),name:k.slice(cut+1)}).then(u=>{if(u){inImgs.set(k,u);img.src=u}}).catch(()=>{})})
 }
 function setTab(t){
  tab=t;tabs.querySelectorAll("[data-tab]").forEach(b=>b.classList.toggle("on",b.dataset.tab===tab));
  if(tab==="inbox"&&state.inbox&&state.inbox.unread)invoke("ai-montage:chat-inbox-seen").then(i=>{if(i)state.inbox=i;paint()}).catch(()=>{});
  paint()
 }
 tabs.addEventListener("click",ev=>{const b=ev.target.closest("[data-tab]");if(b)setTab(b.dataset.tab)});
 inboxBox.addEventListener("change",async ev=>{const c=ev.target.closest("[data-jobs]");if(!c)return;
  try{const j=await invoke("ai-montage:chat-jobs",{on:c.checked});if(state.inbox)state.inbox.jobs=j}catch(e){alert(e.message||e)}paint()});
 inboxBox.addEventListener("input",ev=>{const t=ev.target.closest("textarea[data-draft]");if(t)drafts.set(t.dataset.draft,t.value)});
 inboxBox.addEventListener("click",async ev=>{
  const img=ev.target.closest("img[data-inimg]");if(img&&img.src){const z=document.createElement("div");z.className="irc-zoom";z.innerHTML='<img alt="">';z.querySelector("img").src=img.src;z.onclick=()=>z.remove();document.body.appendChild(z);return}
  const r=ev.target.closest("[data-reply]");if(r){const id=r.dataset.reply;replying.has(id)?replying.delete(id):replying.add(id);paint();const t=inboxBox.querySelector('textarea[data-draft="'+CSS.escape(id)+'"]');if(t)t.focus();return}
  const f=ev.target.closest("[data-fwd]"),a=ev.target.closest("[data-answer]");if(!f&&!a)return;
  const id=(f||a).dataset.fwd||(f||a).dataset.answer;inBusy.add(id);inErr.delete(id);paint();
  try{
   if(f){const v=await invoke("ai-montage:chat-inbox-forward",{id});take(v)}
   else{const text=String(drafts.get(id)||"").trim();if(!text)throw Error("Напишите ответ");const i=await invoke("ai-montage:chat-inbox-answer",{id,text});if(i)state.inbox=i;drafts.delete(id);replying.delete(id)}
  }catch(e){inErr.set(id,(f?"Не передано: ":"Не отправлено: ")+(typeof irErrText==="function"?irErrText(e.message||e):String(e.message||e)))}
  finally{inBusy.delete(id);paint()}
 });
 function paint(){
  const va=Boolean(state.link&&state.link.viaAdmin);
  panel.querySelector("[data-title]").textContent=va?"Чат с администратором":"Чат с Claude";
  panel.querySelector("[data-sub]").textContent=va?"Claude на этом компьютере не подключён: сообщение уходит администратору — он ответит сам или передаст Claude":"Сообщение сразу уходит Claude — ответ и отчёт придут сюда";
  fab.title=(va?"Чат с администратором":"Чат с Claude")+": замечания по монтажной схеме. Значок можно перетащить в любое место";
  const ib=state.inbox,inUnread=ib&&ib.unread||0;tabs.hidden=!ib;if(!ib&&tab==="inbox")tab="claude";
  tabs.querySelector("[data-tab=inbox] b").textContent=inUnread?String(inUnread):"";
  const onInbox=tab==="inbox"&&Boolean(ib);inboxBox.hidden=!onInbox;list.hidden=onInbox;form.hidden=onInbox;
  note.textContent=warn();
  const l=state.link;linkBox.hidden=!(l&&(!l.connected||relink));if(relink)linkBox.querySelector("details").open=true;const rl=panel.querySelector("[data-relink]");rl.hidden=!l||relink||va;rl.textContent=l&&l.hasKey?"сменить ключ claude.ai":"ключ claude.ai";
  const all=(state.unread||0)+inUnread,b=fab.querySelector("b");b.hidden=!(all>0)||!panel.hidden;b.textContent=all>9?"9+":String(all||"");
  if(panel.hidden)return;
  if(onInbox){linkBox.hidden=true;paintInbox();return}
  const atEnd=list.scrollHeight-list.scrollTop-list.clientHeight<40;
  // (an answer stands under its own question — ai-chat.js merged —, a new one outlined until seen)
  const news=new Set(Array.isArray(state.news)?state.news:[]);
  list.innerHTML=state.messages.length?state.messages.map(m=>{
   const e=m.context&&m.context.element,asked=m.from!=="user"&&m.reply_to?state.messages.find(x=>x.from==="user"&&x.id===m.reply_to):null,ae=asked&&asked.context&&asked.context.element,said=asked?String(asked.text||"").replace(/\s+/g," ").trim():"";
   const meta=m.from==="user"?(m.answered?"<span>Есть ответ</span>":m.state==="error"?'<span class="err">Не отправлено: '+esc(m.error||"")+'</span><button type="button" data-retry="'+esc(m.id)+'">Повторить</button>':
    m.state==="waiting"?"<span>Ждёт отправки — уйдёт само</span>":m.state==="sending"?"<span>Отправляется…</span>":"<span>"+(m.answered?"Отправлено · есть ответ":m.via==="admin"?"Доставлено администратору · ждёт ответа":"Доставлено Claude · ждёт ответа")+"</span>"):
    m.from==="admin"?"<span>Администратор"+(m.author?" · "+esc(m.author):"")+"</span>":
    "<span>Claude"+(m.via==="admin"?" (передал администратор)":"")+(m.version?" · обновление "+esc(m.version):"")+"</span>";
   return'<div class="irc-msg '+(m.from==="user"?"user":"claude")+(news.has(m.id)?" irc-new":"")+'" data-mid="'+esc(m.id)+'">'+(asked?'<div class="irc-q" data-goto="'+esc(asked.id)+'" title="Показать вопрос в чате"><b>Вопрос</b>'+esc(said.length>280?said.slice(0,280)+"…":said)+(ae?"<small>Элемент: "+esc([ae.mark,ae.name].filter(Boolean).join(" · "))+"</small>":"")+"</div>":"")+(m.from==="user"?"<p>"+esc(m.text).replace(/\n/g,"<br>")+"</p>":md(m.text))+
    (e?'<div class="irc-ctxline">Элемент: '+esc([e.mark,e.name].filter(Boolean).join(" · "))+'</div>':"")+
    (m.from!=="user"&&Array.isArray(m.actions)&&m.actions.length?'<div class="irc-acts">'+m.actions.map((a,i)=>{const k=m.id+"|"+i,st=acted.get(k);
     return'<button type="button" data-act="'+esc(k)+'"'+(st&&st.busy?" disabled":"")+'>'+esc(a.label||"Удалить со схемы")+"</button>"+(st&&st.text?"<small>"+esc(st.text)+"</small>":"")}).join("")+"</div>":"")+
    [m.shot,...(m.photos||[])].filter(Boolean).map((id,i)=>'<img class="irc-shot" data-shot="'+esc(id)+'" alt="'+(i||!m.shot?"фото":"снимок экрана")+'"'+(shots.get(id)?' src="'+shots.get(id)+'"':"")+'>').join("")+
    '<div class="irc-meta">'+meta+"<span>"+time(m.at)+"</span></div></div>"
  }).join(""):'<div class="irc-empty">'+(va?"Напишите, что не так на схеме или в программе. К сообщению приложится снимок экрана и выбранный на схеме элемент. Сообщение получит администратор: он ответит сам или передаст Claude, ответ придёт сюда.":"Напишите, что не так на схеме или в программе. К сообщению приложится снимок экрана и выбранный на схеме элемент; Claude исправит и пришлёт сюда отчёт.")+'</div>';
  const stick=atEnd||busy;
  list.querySelectorAll("img[data-shot]").forEach(img=>{img.onload=()=>{if(stick)list.scrollTop=list.scrollHeight};if(img.src)return;const id=img.dataset.shot;invoke("ai-montage:chat-shot",{id}).then(u=>{if(u){shots.set(id,u);img.src=u}}).catch(()=>{})});
  if(stick)list.scrollTop=list.scrollHeight;
  // (a new answer under an earlier question: shown, not left above the end of the list)
  const first=!busy&&news.size?list.querySelector(".irc-new"):null;if(first&&!panel.hidden&&first!==list.lastElementChild)first.scrollIntoView({block:"nearest"})
 }
 // (an answer without the engineers' messages — the send of the chat — keeps those already shown)
 const take=v=>{if(v&&Array.isArray(v.messages)){state=!("inbox" in v)&&state.inbox?{...v,inbox:state.inbox}:v;paint()}return v};
 // ---- A new answer of Claude: a note over the button and, with the program not in front, a notification of Windows.
 // Every tab runs this panel: only the tab on the screen tells, and each answer is told once (remembered in the
 // window's storage, shared by the tabs).
 const TOLD="irc-told";
 const onScreen=()=>{try{const f=window.frameElement;return!f||f.classList.contains("active")}catch(_e){return true}};
 const inFront=()=>{try{return window.top.document.hasFocus()}catch(_e){return document.hasFocus()}};
 const told=()=>{try{return new Set(JSON.parse(localStorage.getItem(TOLD)||"[]"))}catch(_e){return new Set()}};
 const plain=t=>String(t||"").replace(/\*\*|`/g,"").replace(/\[([^\]]+)\]\([^)]*\)/g,"$1").replace(/\s+/g," ").trim();
 let toldRoute="",toastTimer=null;
 function announce(){
  if(!onScreen()||!panel.hidden&&inFront())return;
  const done=told();
  // the administrator: a new message of an engineer
  const fresh=state.inbox&&state.inbox.unread?(state.inbox.items||[]).filter(m=>!m.answers.length&&!done.has("in-"+m.id)).slice(-state.inbox.unread):[];
  if(fresh.length){
   fresh.forEach(m=>done.add("in-"+m.id));try{localStorage.setItem(TOLD,JSON.stringify([...done].slice(-300)))}catch(_e){}
   const m=fresh[fresh.length-1];toldRoute="";tab="inbox";
   toast.querySelector("b").textContent="Сообщение от инженера «"+m.name+"»"+(fresh.length>1?" (+"+(fresh.length-1)+")":"");
   toast.querySelector("span").textContent=plain(m.text).slice(0,220);toast.hidden=false;arrange();
   clearTimeout(toastTimer);toastTimer=setTimeout(()=>{toast.hidden=true},60000);
   if(!inFront())invoke("ai-montage:chat-notify",{title:toast.querySelector("b").textContent+" · IR Project",body:plain(m.text).slice(0,220),route:""}).catch(()=>{});
   return
  }
  if(!state.unread)return;
  const ids=Array.isArray(state.news)?state.news:null;
  const news=(ids?ids.map(id=>state.messages.find(m=>m.id===id)).filter(Boolean):state.messages.filter(m=>m.from!=="user").slice(-state.unread)).filter(m=>!done.has(m.id));
  if(!news.length)return;
  news.forEach(m=>done.add(m.id));try{localStorage.setItem(TOLD,JSON.stringify([...done].slice(-300)))}catch(_e){}
  const last=news[news.length-1],asked=state.messages.find(m=>m.id===last.reply_to),route=String(asked?.context?.route||"");
  toldRoute=/^#\/objects\/object\/\d+\/scheme/.test(route)?route:"";
  const body=plain(last.text).slice(0,220);
  const who=last.from==="admin"?"Администратор ответил в чате":"Claude ответил в чате";
  toast.querySelector("b").textContent=news.length>1?who+" ("+news.length+")":who;
  toast.querySelector("span").textContent=body;toast.hidden=false;arrange();
  clearTimeout(toastTimer);toastTimer=setTimeout(()=>{toast.hidden=true},60000);
  if(!inFront())invoke("ai-montage:chat-notify",{title:toast.querySelector("b").textContent+" · IR Project",body,route:toldRoute}).catch(()=>{});
 }
 // The chat is on the montage scheme: from another page the answer opens the scheme of the message it answers.
 function showChat(route){
  toast.hidden=true;
  if(onScheme()){open(true);return}
  if(route){location.hash=route;setTimeout(()=>{if(onScheme())open(true)},500);return}
  alert("Чат открывается на странице «Монтажная схема» объекта.")
 }
 toast.querySelector("[data-open]").onclick=()=>showChat(toldRoute);
 toast.querySelector("[data-later]").onclick=()=>{toast.hidden=true};
 try{ai()?.on?.("ai-montage:chat-open",d=>{if(onScreen())showChat(String(d?.route||""))})}catch(_e){}
 async function sync(){
  try{const v=await invoke("ai-montage:chat-sync");take(v);announce();if(!panel.hidden&&state.unread)take(await invoke("ai-montage:chat-seen"))}catch(e){state.error=(typeof irErrText==="function"?irErrText(e):String(e.message||e));paint()}
 }
 function schedule(){clearInterval(timer);timer=setInterval(sync,panel.hidden?30000:8000)}
 function open(show){
  panel.hidden=!show;schedule();paintContext();paint();arrange();
  if(show){toast.hidden=true;area.focus();sync()}
 }
 // ---- Photos from the computer: any picture the window can read becomes a JPEG of at most 2000 px.
 const elText=e=>e?[e.mark,e.name].filter(Boolean).join(" · ")+(e.axes?" · оси "+e.axes:""):"";
 function paintPhotos(){
  photoBox.hidden=!photos.length;keepDraft();
  photoBox.innerHTML=photos.length?'<b>В сообщении '+photos.length+' из '+MAX_PICS+' — уйдёт по «Отправить»</b>'+photos.map((p,i)=>'<div class="irc-pic"><span data-zoom="'+i+'"><img alt="снимок '+(i+1)+'"'+(p.url?' src="'+esc(p.url)+'"':"")+'><i>'+(i+1)+'</i><button type="button" data-unphoto="'+i+'" title="Убрать из сообщения">×</button></span><div style="flex:1"><textarea data-note="'+i+'" placeholder="Комментарий к снимку '+(i+1)+'">'+esc(p.note)+'</textarea>'+(p.el?"<small>Элемент: "+esc(elText(p.el))+"</small>":"")+'</div></div>').join(""):"";
  photos.forEach((p,i)=>{if(p.url)return;invoke("ai-montage:chat-shot",{id:p.id}).then(u=>{if(u){p.url=u;const img=photoBox.querySelector('[data-zoom="'+i+'"] img');if(img)img.src=u}}).catch(()=>{})})
 }
 async function addPhotos(files){
  const images=[...files||[]].filter(f=>/^image\//.test(f.type));
  if(!images.length)return;
  if(photos.length+images.length>MAX_PICS)alert("К одному сообщению — до "+MAX_PICS+" снимков и фото.");
  for(const f of images.slice(0,Math.max(0,MAX_PICS-photos.length))){
   try{
    const bmp=await createImageBitmap(f),k=Math.min(1,2000/Math.max(bmp.width,bmp.height)),c=document.createElement("canvas");
    c.width=Math.max(1,Math.round(bmp.width*k));c.height=Math.max(1,Math.round(bmp.height*k));
    const g=c.getContext("2d");g.fillStyle="#fff";g.fillRect(0,0,c.width,c.height);g.drawImage(bmp,0,0,c.width,c.height);bmp.close?.();
    const blob=await new Promise((ok,no)=>c.toBlob(b=>b?ok(b):no(Error("не удалось сжать")),"image/jpeg",0.85));
    const r=await invoke("ai-montage:chat-photo",{data:new Uint8Array(await blob.arrayBuffer())});
    if(r?.photoId)photos.push({id:r.photoId,url:URL.createObjectURL(blob),note:"",kind:"photo",el:null})
   }catch(e){alert("Фото «"+f.name+"» не добавлено: "+(e.message||e))}
  }
  paintPhotos()
 }
 const unurl=p=>{if(p&&/^blob:/.test(p.url))URL.revokeObjectURL(p.url)};
 const dropPhotos=()=>{photos.forEach(unurl);photos=[];paintPhotos()};
 form.querySelector("[data-photo]").onclick=()=>photoInput.click();
 // «＋ Снимок»: the scheme as it is now goes into the message with the text of the field as its comment; the field is
 // emptied for the next place. Nothing is sent until «Отправить».
 const snapBtn=form.querySelector("[data-snap]");
 snapBtn.onclick=async()=>{
  if(busy)return;if(photos.length>=MAX_PICS){alert("К одному сообщению — до "+MAX_PICS+" снимков. Отправьте это сообщение и начните следующее.");return}
  snapBtn.disabled=true;
  try{
   const el=context().element||null;let id="";
   document.documentElement.classList.add("irc-hide");await frames(3);
   try{id=(await invoke("ai-montage:chat-shot-take",{rect:shotRect()})).shotId||""}finally{document.documentElement.classList.remove("irc-hide")}
   if(!id)throw Error("снимок не получился");
   photos.push({id,url:"",note:area.value.trim(),kind:"shot",el:el?{mark:el.mark,name:el.name,axes:el.axes,z:el.z,x:el.x,y:el.y,id:el.id}:null});area.value="";paintPhotos();
   photoBox.scrollTop=photoBox.scrollHeight;area.focus()
  }catch(e){alert("Снимок не добавлен: "+(e.message||e))}finally{snapBtn.disabled=false}
 };
 photoBox.addEventListener("input",ev=>{const t=ev.target.closest("[data-note]");if(t&&photos[Number(t.dataset.note)]){photos[Number(t.dataset.note)].note=t.value;keepDraft()}});
 photoBox.addEventListener("click",ev=>{if(ev.target.closest("[data-unphoto]"))return;const z=ev.target.closest("[data-zoom] img");if(z&&z.src){const d=document.createElement("div");d.className="irc-zoom";d.innerHTML='<img alt="">';d.querySelector("img").src=z.src;d.onclick=()=>d.remove();document.body.appendChild(d)}});
 photoInput.onchange=()=>{addPhotos(photoInput.files);photoInput.value=""};
 photoBox.addEventListener("click",ev=>{const b=ev.target.closest("[data-unphoto]");if(!b)return;const [p]=photos.splice(Number(b.dataset.unphoto),1);unurl(p);paintPhotos()});
 if(photos.length)paintPhotos();
 area.addEventListener("paste",ev=>{const files=[...(ev.clipboardData?.files||[])].filter(f=>/^image\//.test(f.type));if(files.length){ev.preventDefault();addPhotos(files)}});
 panel.addEventListener("dragover",ev=>{if([...(ev.dataTransfer?.types||[])].includes("Files")){ev.preventDefault();panel.classList.add("irc-drop")}});
 panel.addEventListener("dragleave",ev=>{if(!panel.contains(ev.relatedTarget))panel.classList.remove("irc-drop")});
 panel.addEventListener("drop",ev=>{panel.classList.remove("irc-drop");if(ev.dataTransfer?.files?.length){ev.preventDefault();addPhotos(ev.dataTransfer.files)}});
 fab.onclick=()=>{if(Date.now()-draggedAt>400)open(panel.hidden)};
 // The chat is for the montage scheme only (the engineer's wish): its button is there and nowhere else.
 const onScheme=()=>/^#\/objects\/object\/\d+\/scheme(?:$|[/?])/.test(location.hash);
 function place(){const on=onScheme();fab.hidden=!on;if(!on&&!panel.hidden)open(false);arrange()}
 window.addEventListener("hashchange",place);place();
 panel.querySelector("[data-close]").onclick=()=>open(false);
 ctxBox.querySelector("button").onclick=()=>{dropElement=true;paintContext()};
 panel.querySelector("[data-relink]").onclick=()=>{relink=true;paint();keyInput.focus()};
 
 linkBox.querySelector("[data-link]").onclick=async ev=>{
  const b=ev.currentTarget;b.disabled=true;
  try{take(await invoke("ai-montage:chat-link",{key:keyInput.value,url:urlInput.value}));keyInput.value="";urlInput.value="";relink=false;paint()}catch(e){alert("Чат не подключён: "+(e.message||e))}finally{b.disabled=false}
 };
 list.addEventListener("click",async ev=>{
  const r=ev.target.closest("[data-retry]");if(r){r.disabled=true;take(await invoke("ai-montage:chat-retry",{id:r.dataset.retry}).catch(e=>{alert(e.message);return null}));return}
  const q=ev.target.closest("[data-goto]");if(q){const t=[...list.querySelectorAll("[data-mid]")].find(x=>x.dataset.mid===q.dataset.goto);if(t){t.scrollIntoView({block:"center",behavior:"smooth"});t.classList.add("irc-flash");setTimeout(()=>t.classList.remove("irc-flash"),1600)}return}
  // A button of an answer: the page on the screen does it (the montage scheme of its object), else says where to go.
  const act=ev.target.closest("[data-act]");if(act){
   const k=act.dataset.act,cut=k.lastIndexOf("|"),m=state.messages.find(x=>x.id===k.slice(0,cut)),a=m&&m.actions&&m.actions[Number(k.slice(cut+1))];if(!a)return;
   acted.set(k,{busy:true,text:""});paint();let text=null;
   try{text=typeof window.irChatAction==="function"?await window.irChatAction(a):null}catch(e){text="Не удалось: "+(typeof irErrText==="function"?irErrText(e&&e.message||e):String(e&&e.message||e))}
   acted.set(k,{busy:false,text:text==null?"Откройте монтажную схему объекта "+(a.object?"«"+a.object+"»":"(id "+a.object_id+")")+" и нажмите кнопку там":String(text)});paint();return}
  const img=ev.target.closest("img[data-shot]");if(img&&img.src){const z=document.createElement("div");z.className="irc-zoom";z.innerHTML='<img alt="">';z.querySelector("img").src=img.src;z.onclick=()=>z.remove();document.body.appendChild(z)}
 });
 area.addEventListener("keydown",ev=>{if(ev.key==="Enter"&&(ev.ctrlKey||ev.metaKey)){ev.preventDefault();form.requestSubmit()}});
 const shotRect=()=>{
  const el=document.getElementById("schemePreviewStage")||document.querySelector(".ir-three-root");if(!el)return null;
  const b=el.getBoundingClientRect(),x=Math.max(0,b.left),y=Math.max(0,b.top),r=Math.min(window.innerWidth,b.right),d=Math.min(window.innerHeight,b.bottom);
  return r-x>=200&&d-y>=150?{x:Math.round(x),y:Math.round(y),width:Math.round(r-x),height:Math.round(d-y)}:null
 };
 const frames=n=>new Promise(r=>{const f=()=>--n<=0?setTimeout(r,120):requestAnimationFrame(f);requestAnimationFrame(f)});
 form.addEventListener("submit",async ev=>{
  ev.preventDefault();
  // The collected pictures: one message — the common comment, then «Снимок N — comment (element)» of each.
  const drafted=photos.some(p=>p.kind==="shot"||p.note);
  const general=area.value.trim();
  const text=drafted?[general,...photos.map((p,i)=>"Снимок "+(i+1)+(p.kind==="photo"?" (фото с компьютера)":p.kind==="node"?" (узел из 3D)":"")+" — "+(p.note.trim()||"без комментария")+(p.el?" [Элемент: "+[elText(p.el),p.el.z?"отм. "+p.el.z:"",p.el.x!==undefined&&p.el.x!==""?"X "+p.el.x+" Y "+p.el.y:"",p.el.id?"id "+p.el.id:""].filter(Boolean).join(" · ")+"]":""))].filter(Boolean).join("\n\n"):general||(photos.length?"Фото с компьютера":"");
  if(!text||busy)return;
  busy=true;sendBtn.disabled=true;
  try{
   const ctx=context();let shotId="";
   // (with collected screenshots no other one is taken: the engineer chose what to show)
   // The panel and the button leave the window for the screenshot (hidden by visibility, the button «Отправить» still
   // came out on it). Only the montage scheme is taken, not the whole program (the engineer, 25.10.2026): the stage of
   // the scheme with its picture and bar, within the window; without it on the page — the whole window.
   if(withShot.checked&&!drafted){document.documentElement.classList.add("irc-hide");await frames(3);
    try{shotId=(await invoke("ai-montage:chat-shot-take",{rect:shotRect()})).shotId||""}catch(_e){shotId=""}finally{document.documentElement.classList.remove("irc-hide")}}
   state.messages=state.messages.concat([{id:"local",from:"user",text,at:new Date().toISOString(),state:"sending",context:ctx}]);paint();area.value="";
   take(await invoke("ai-montage:chat-send",{text,context:ctx,shotId,photoIds:photos.map(p=>p.id),draft:drafted}));dropElement=false;dropPhotos();paintContext()
  }catch(e){alert("Сообщение не отправлено: "+(e.message||e));area.value=area.value||general||(drafted?"":text)}
  finally{busy=false;sendBtn.disabled=false;paint()}
 });
 // The selected element follows the scheme while the panel is open.
 document.addEventListener("click",()=>{if(!panel.hidden)setTimeout(paintContext,50)},true);
 invoke("ai-montage:chat-list").then(take).catch(()=>{});schedule();setTimeout(sync,4000);
 // A comment to a node of the montage scheme (the engineer, 13.11.2026: «добавь к узлу комментарий от тех, у кого есть право
 // изменять … приходит ко мне в чат … я отправляю в Клод»): the scheme gives the node — what it is, where, its picture
 // from the 3D —; the picture goes into the message with the node as its note, the field asks for the comment. It goes the
 // way of every message: Claude of this computer, or the administrator when it has none («Передать Claude»).
 async function about(o){
  o=o||{};open(true);
  if(o.image&&photos.length<MAX_PICS){try{
   const blob=await (await fetch(o.image)).blob(),r=await invoke("ai-montage:chat-photo",{data:new Uint8Array(await blob.arrayBuffer())});
   if(r?.photoId){photos.push({id:r.photoId,url:URL.createObjectURL(blob),note:String(o.note||o.title||""),kind:"node",el:null});paintPhotos()}
  }catch(e){alert("Снимок узла не добавлен: "+(e.message||e))}}
  if(o.text&&!area.value.trim())area.value=String(o.text);
  area.focus();try{area.setSelectionRange(area.value.length,area.value.length)}catch(_e){}
 }
 window.irChatPanel={open:()=>open(true),sync,about};
})();
