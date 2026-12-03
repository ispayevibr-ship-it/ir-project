// Масштаб всей программы (просьба инженера 02.12.2026: «во всей программе сделай возможность увеличить - уменьшить
// шрифт», «для каждого пользователя сохраняется на пк»). Работает в окне вкладок (tabs-shell): кнопка «Aa» на верхней
// полосе (− / проценты / +, щелчок по процентам — 100 %) и Ctrl + «+» / «−» / «0» из любой вкладки. Увеличение — как
// у браузера (масштаб страницы главного процесса через ai-settings:ui-zoom): растут шрифты, кнопки, таблицы и 3D вместе,
// раскладка не ломается. Масштаб хранится на этом ПК отдельно для каждого пользователя (почта входа, без входа — общий).
(function(){
 "use strict";
 if(window.irFontScale)return;
 const STEPS=[0.8,0.9,1,1.1,1.2,1.3,1.4,1.5];
 const userId=()=>{try{return localStorage.getItem("ir-account-id")||"local"}catch{return"local"}};
 const key=()=>"ir-font-scale:"+userId();
 const read=()=>{let v=1;try{v=Number(localStorage.getItem(key()))||1}catch{}return STEPS.includes(v)?v:1};
 let scale=read(),button=null,pop=null,label=null;
 const send=v=>{try{const ai=window.irProject?.ai;if(ai?.invoke)return ai.invoke("ai-settings:ui-zoom",v).catch(()=>{})}catch{}};
 function paint(){
  const t=Math.round(scale*100)+" %";
  if(label)label.textContent=t;
  if(button){button.title="Масштаб: "+t+" (Ctrl + / Ctrl − / Ctrl 0)";button.classList.toggle("on",scale!==1)}
 }
 function set(v,save=true){
  v=STEPS.includes(v)?v:1;scale=v;
  if(save)try{if(v===1)localStorage.removeItem(key());else localStorage.setItem(key(),String(v))}catch{}
  send(v);paint()
 }
 const step=d=>{const i=STEPS.indexOf(scale);set(STEPS[Math.max(0,Math.min(STEPS.length-1,(i<0?2:i)+d))])};
 // Ctrl + = / + / − / 0 (и на цифровой клавиатуре); вызывается из shortcuts окна вкладок для его и вкладочных нажатий
 function onKey(e){
  if(!(e.ctrlKey||e.metaKey)||e.altKey)return false;
  const k=e.key,c=e.code;
  if(k==="+"||k==="="||c==="NumpadAdd"){e.preventDefault();step(1);return true}
  if(k==="-"||k==="_"||c==="NumpadSubtract"){e.preventDefault();step(-1);return true}
  if((k==="0"||c==="Numpad0")&&!e.shiftKey){e.preventDefault();set(1);return true}
  return false
 }
 // Щелчок мимо окошка закрывает его, в том числе щелчок внутри вкладки (её страница — отдельный документ, до окна
 // вкладок нажатие не доходит; инженер 03.12.2026 «окошко шрифта не закрывается при нажатие в другое место»).
 let frameDocs=[];
 const away=()=>close();
 function unhookFrames(){for(const d of frameDocs)try{d.removeEventListener("pointerdown",away,true);d.removeEventListener("keydown",escKey,true)}catch{}frameDocs=[]}
 function hookFrames(){unhookFrames();for(const f of document.querySelectorAll("iframe"))try{const d=f.contentDocument;if(d){d.addEventListener("pointerdown",away,true);d.addEventListener("keydown",escKey,true);frameDocs.push(d)}}catch{}}
 function escKey(e){if(e.key==="Escape"&&pop&&!pop.hidden)close()}
 function close(){if(pop)pop.hidden=true;button?.setAttribute("aria-expanded","false");unhookFrames()}
 function mount(){
  const tools=document.querySelector(".tabs-tools");if(!tools||button)return;
  button=document.createElement("button");button.type="button";button.id="tabsFontScale";
  button.setAttribute("aria-label","Масштаб шрифта");button.setAttribute("aria-expanded","false");
  button.innerHTML='<span class="tabs-font-aa" aria-hidden="true">A<small>A</small></span>';
  pop=document.createElement("div");pop.className="tabs-font-pop";pop.hidden=true;
  pop.innerHTML='<button type="button" data-d="-1" aria-label="Уменьшить">−</button><button type="button" data-d="0" class="tabs-font-val" title="Вернуть 100 %"></button><button type="button" data-d="1" aria-label="Увеличить">+</button>';
  label=pop.querySelector(".tabs-font-val");
  pop.onclick=e=>{const b=e.target.closest("button[data-d]");if(!b)return;const d=Number(b.dataset.d);if(d)step(d);else set(1)};
  button.onclick=e=>{e.stopPropagation();if(!pop.hidden){close();return}pop.hidden=false;button.setAttribute("aria-expanded","true");hookFrames()};
  const wrap=document.createElement("div");wrap.className="tabs-font-wrap";wrap.append(button,pop);
  const before=document.getElementById("tabsReload");tools.insertBefore(wrap,before&&before.parentNode===tools?before:tools.firstChild);
  document.addEventListener("pointerdown",e=>{if(pop&&!pop.hidden&&!wrap.contains(e.target))close()},true);
  document.addEventListener("keydown",escKey,true);
  window.addEventListener("blur",()=>{if(pop&&!pop.hidden)setTimeout(()=>{if(!document.hasFocus())close()},0)});
  paint()
 }
 // другой пользователь вошёл / вышел (почта пишется окном входа во вкладке) — его масштаб
 let lastUser=userId();
 window.addEventListener("storage",e=>{
  if(e.key==="ir-account-id"&&userId()!==lastUser){lastUser=userId();set(read(),false);return}
  if(e.key===key())set(read(),false)
 });
 window.irFontScale={get:()=>scale,set,step,onKey,close,steps:STEPS.slice()};
 if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",mount);else mount();
 send(scale)
})();
