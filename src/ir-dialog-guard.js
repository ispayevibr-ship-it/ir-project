"use strict";
/* IR Project 1.7.101: non-blocking alerts in the tab shell and every iframe; 1.9.71: the keyboard back after a native
 * window.
 * Native window.alert() freezes the Electron window and can leave text inputs
 * without focus after closing the native message.  Existing synchronous
 * confirmations are deliberately left unchanged.
 */
(()=>{
 if(window.__irAlertGuardInstalled)return;
 window.__irAlertGuardInstalled=true;
 const css=document.createElement("style");
 css.textContent=[
  ".ir-notice-stack{position:fixed!important;top:58px!important;right:18px!important;left:auto!important;z-index:2147483647!important;display:grid!important;gap:9px!important;width:min(360px,calc(100vw - 24px))!important;max-height:calc(100vh - 80px)!important;overflow:auto!important;pointer-events:none!important;box-sizing:border-box!important}",
  ".ir-notice{display:flex!important;align-items:flex-start!important;gap:10px!important;border:1px solid #f0c6bf!important;border-left:4px solid #c05248!important;border-radius:10px!important;background:#fffaf8!important;color:#623833!important;box-shadow:0 9px 28px #21364925!important;padding:10px 12px!important;pointer-events:auto!important;box-sizing:border-box!important;font:12px/1.55 system-ui,'Segoe UI',sans-serif!important;white-space:normal!important}",
  ".ir-notice-content{display:grid!important;min-width:0!important;gap:5px!important;flex:1 1 auto!important}",
  ".ir-notice-content strong{font-weight:750!important;color:#99443f!important;font-size:12px!important}",
  ".ir-notice-content span{white-space:pre-wrap!important;overflow-wrap:anywhere!important;user-select:text!important}",
  ".ir-notice-close{flex:0 0 27px!important;display:grid!important;place-items:center!important;width:27px!important;height:27px!important;min-height:27px!important;padding:0!important;border:1px solid #efd2cb!important;border-radius:7px!important;background:#fff!important;color:#a45b53!important;cursor:pointer!important;font:20px/1 system-ui,sans-serif!important}",
  ".ir-notice-close:hover{background:#ffebea!important}",
  ".ir-notice-close:focus-visible{outline:2px solid #428bcd!important;outline-offset:2px!important}",
  ".ir-notice--success{background:#effbf3!important;border-color:#bae7cc!important;border-left-color:#27a96a!important;color:#176b42!important}",
  ".ir-notice--success .ir-notice-content strong{color:#087844!important}",
  ".ir-notice--success .ir-notice-close{border-color:#b7e3c8!important;color:#15844d!important}",
  ".ir-notice--success .ir-notice-close:hover{background:#dff5e7!important}",
  "dialog[open]>.ir-notice-stack{top:12px!important;right:12px!important}",
  "dialog.ir-confirm{width:440px!important;max-width:calc(100vw - 32px)!important;box-sizing:border-box!important;border:0!important;border-radius:14px!important;padding:22px 22px 18px!important;background:#fff!important;color:#18202b!important;box-shadow:0 24px 80px #0004!important;font:13px/1.55 Inter,'Segoe UI',Arial,sans-serif!important}",
  "dialog.ir-confirm::backdrop{background:#0d141e85;backdrop-filter:blur(2px)}",
  "dialog.ir-confirm p{margin:0 0 18px!important;white-space:pre-wrap!important;overflow-wrap:anywhere!important;font-size:13px!important;color:#25303d!important}",
  ".ir-confirm-actions{display:flex!important;justify-content:flex-end!important;gap:8px!important}",
  ".ir-confirm-actions button{min-height:34px!important;padding:0 14px!important;border-radius:8px!important;border:1px solid #dce1e8!important;background:#fff!important;color:#3c4654!important;font:600 11px/1 Inter,'Segoe UI',Arial,sans-serif!important;cursor:pointer!important;box-shadow:none!important}",
  ".ir-confirm-actions button:hover{background:#f5f7fa!important;border-color:#cbd2dc!important}",
  ".ir-confirm-actions button.primary{background:#1769e0!important;border-color:#1769e0!important;color:#fff!important}",
  ".ir-confirm-actions button.primary:hover{background:#1259c3!important}",
  ".ir-confirm-actions button.danger{background:#fff7f6!important;border-color:#f0c7c3!important;color:#b42318!important}",
  ".ir-confirm-actions button.danger:hover{background:#ffebe9!important}",
  ".ir-confirm-actions button:focus-visible{outline:2px solid #77a8ec!important;outline-offset:2px!important}"
 ].join("\n");
 document.head.append(css);
 const rootForNotice=()=>{
  const opened=[...document.querySelectorAll("dialog[open]")].filter(d=>d.isConnected);
  return opened.at(-1)||document.body||document.documentElement
 };
 // 1.12.630: a window of the program opened in the top document (the users window «Доступ», …) covers the tab below
 // it, so a question or a message made by the tab stayed under it (the engineer, 13.12.2026 «нажал убрать и окошко
 // появляется за окошком»). While the top document has an open window, the tab asks the top document to show it.
 const upper=name=>{try{const t=window.top;if(!t||t===window||typeof t[name]!=="function")return null;
  return[...t.document.querySelectorAll("dialog[open]")].some(x=>x.isConnected)?t[name]:null}catch{return null}};
 function showMessage(message,type="error"){
  const up=upper("irProjectNotice");if(up)return up(message,type);
  const tone=["success","error","warning","info"].includes(type)?type:"error";
  // 1.12.565: технический текст ошибки → понятное пояснение, сам текст — под «Подробнее» (src/ir-errors.js).
  const plain=String(message??""),f=typeof window.irErrorFriendly==="function"?window.irErrorFriendly(plain):null;
  const value=f?.raw?f.text:plain;
  const focused=document.activeElement;
  // Reuse the same message area instead of creating an invisible modal.
  const root=rootForNotice();
  let stack=[...root.children].find(x=>x.classList?.contains("ir-notice-stack"));
  if(!stack){stack=document.createElement("div");stack.className="ir-notice-stack";root.append(stack)}
  const note=document.createElement("section");
  note.className="ir-notice ir-notice--"+tone;
  note.setAttribute("role",tone==="error"?"alert":"status");
  const content=document.createElement("div");content.className="ir-notice-content";
  const title=document.createElement("strong");title.textContent=tone==="success"?"✓ Успешно":tone==="warning"?"Внимание":"Сообщение IR Project";
  const text=document.createElement("span");text.textContent=value;
  const close=document.createElement("button");close.type="button";close.className="ir-notice-close";
  close.textContent="×";close.setAttribute("aria-label","Закрыть сообщение");close.title="Закрыть";
  const dismiss=()=>{
   note.remove();
   if(!stack.childElementCount)stack.remove();
   if(focused?.isConnected&&typeof focused.focus==="function"&&document.activeElement===close){
    try{focused.focus({preventScroll:true})}catch{}
   }
  };
  close.addEventListener("click",dismiss);
  content.append(title,text);
  const more=f?.raw&&f.detail&&typeof window.irErrorMore==="function"?window.irErrorMore(f.detail):null;
  if(more)content.append(more);
  note.append(content,close);stack.append(note);
  while(stack.childElementCount>3)stack.firstElementChild?.remove();
  if(tone==="success")window.setTimeout(dismiss,6500);
  // Do not call focus() here: the user must retain focus in the edited field.
  return undefined
 }
 // 1.11.72: every message that reports a done action (saved, exported, sent, deleted…) came through alert() and was
 // shown red as an error. alert() now picks the colour by the text: a success without any failure words is green.
 const FAIL=/не\s+удал|не\s+(сохран|загруж|выгруж|отправ|добав|найд|подтвержд|открыл|подключ|создан|принят|скопир)|ошиб|сбой|нельзя|невозможн|недоступн|запрещ|отклон|прерван|превыш|заблокирован|неверн|нечего/i;
 const DONE=/(сохранен|сохранён|выгружен|загружен|отправлен|добавлен|удален|удалён|создан|скопирован|обновлен|обновлён|подтвержден|подтверждён|импортирован|принят)(а|о|ы)?(?![а-яё])|заверш[её]н|успешно|готово|установлена последняя/i;
 function alertTone(message){
  const text=String(message??"").replace(/ошибок:\s*0(?![0-9])/gi,"");
  return !FAIL.test(text)&&DONE.test(text)?"success":"error"
 }
 window.alert=message=>showMessage(message,alertTone(message));
 window.irProjectAlertTone=alertTone;
 window.irProjectNotice=showMessage
 // Windows: after a native window (a question of confirm(), a file dialog, an error) the program took no keys until it
 // was minimized and opened again. The main process gives the window its keyboard back (ai-settings:refocus in
 // src/ai-ipc.js): after every confirm(), and on a click while the page has no focus; then the field gets it again.
 const program=()=>{try{return window.irProject||window.parent?.irProject||window.opener?.irProject||null}catch{return null}};
 const topFocused=()=>{try{return window.top.document.hasFocus()}catch{return document.hasFocus()}};
 let asked=0;
 function refocus(field,force){
  const now=Date.now();if(!force&&now-asked<500)return;asked=now;
  const invoke=program()?.ai?.invoke;if(typeof invoke!=="function")return;
  Promise.resolve(invoke("ai-settings:refocus",{force:force===true})).then(()=>{
   if(field?.isConnected&&typeof field.focus==="function")try{field.focus({preventScroll:true})}catch{}
  },()=>{})
 }
 // 1.12.478: a question «Удалить …?» is the program's own window (buttons of the program), not the system one (the
 // engineer, 03.12.2026 «кнопки во всей программе сделай»). irConfirm(text) → Promise<boolean>; pages await it.
 const VERB=/^(Удалить|Убрать|Восстановить|Вернуть|Выйти|Заменить|Перенести|Обновить|Закрыть|Отправить|Снять|Выдать|Обработать|Открыть)(?![а-яё])/i;
 function irConfirm(message,opts){
  const up=upper("irConfirm");if(up)return Promise.resolve(up(message,opts));
  return new Promise(resolve=>{
   const text=String(message??"").trim(),o=opts||{};
   const verb=o.ok||(text.match(VERB)?.[1])||(/Продолжить\?\s*$/.test(text)?"Продолжить":"Да");
   const danger=o.danger??/^(Удалить|Убрать|Выйти|Заменить|Снять)/i.test(verb);
   const d=document.createElement("dialog");d.className="ir-confirm";d.setAttribute("data-keep-open","");
   const p=document.createElement("p");p.textContent=text;
   const bar=document.createElement("div");bar.className="ir-confirm-actions";
   const no=document.createElement("button");no.type="button";no.className="secondary";no.textContent=o.cancel||"Отмена";no.dataset.no="";
   const ok=document.createElement("button");ok.type="button";ok.className=danger?"danger":"primary";ok.textContent=verb;ok.dataset.ok="";
   bar.append(no,ok);d.append(p,bar);
   const field=document.activeElement;let done=false;
   const finish=v=>{if(done)return;done=true;try{d.close()}catch{}d.remove();
    if(field?.isConnected&&typeof field.focus==="function")try{field.focus({preventScroll:true})}catch{}resolve(v)};
   ok.onclick=()=>finish(true);no.onclick=()=>finish(false);
   d.addEventListener("cancel",e=>{e.preventDefault();finish(false)});
   d.addEventListener("pointerdown",e=>{if(e.target!==d)return;const r=d.getBoundingClientRect();
    if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)finish(false)});
   (document.body||document.documentElement).append(d);
   try{d.showModal()}catch{d.setAttribute("open","")}
   ok.focus({preventScroll:true});
  })
 }
 window.irConfirm=irConfirm;
 const nativeConfirm=window.confirm;
 if(typeof nativeConfirm==="function")window.confirm=function(message){
  const field=document.activeElement,answer=nativeConfirm.call(window,message);
  refocus(field,true);
  return answer
 };
 // A click past an open window closes it (the engineer, 09.11.2026 «все выпадающие окна и открывающиеся окна
 // закрывались после нажатия в другое место»). A window: the click on its dark background outside the frame — it closes
 // as by Esc (the page's own «cancel» runs first); with typed fields it asks first. A window marked data-keep-open stays.
 // A dropdown in the tab bar: a click inside a tab is told to the tab bar as «ir-outside-click» (clicks do not cross frames).
 const typed=new WeakSet();
 document.addEventListener?.("input",e=>{const d=e.target?.closest?.("dialog[open]");if(d)typed.add(d)},true);
 document.addEventListener?.("close",e=>{if(e.target?.tagName==="DIALOG")typed.delete(e.target)},true);
 document.addEventListener?.("pointerdown",event=>{
  const d=event.target;
  if(d?.tagName==="DIALOG"&&d.open&&!d.hasAttribute("data-keep-open")&&event.button===0){
   const r=d.getBoundingClientRect();
   const out=event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom;
   if(out){
    event.preventDefault();
    const shut=()=>{const cancel=new Event("cancel",{cancelable:true});d.dispatchEvent(cancel);
     if(!cancel.defaultPrevented&&d.open)d.close()};
    if(typed.has(d)){irConfirm("Закрыть окно? Введённое не сохранится.").then(yes=>{if(yes)shut()});return}
    shut();
    return
   }
  }
  try{if(window.parent!==window)window.parent.document.dispatchEvent(new CustomEvent("ir-outside-click"))}catch{}
 },true);
 document.addEventListener?.("pointerdown",event=>{
  if(topFocused())return;
  refocus(event.target?.closest?.("input,textarea,select,[contenteditable]")||null,false)
 },true);
 // 1.12.101 coloured the strip under the buttons of the window with the shade of an open window — the engineer did not
 // like it (12.11.2026: «не нравится это затемнение скрыть закрыть на все, сделай как было»): the buttons keep their own
 // colour, only a leftover colour of 1.12.101 is taken back once. The windows stay under the bar (tabs-shell.css).
 if(window.top===window){try{const p=window.irProject?.ai?.invoke?.("ai-settings:window-overlay",{reset:true});p?.catch?.(()=>{})}catch{}}
})();
