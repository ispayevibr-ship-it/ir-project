// Выпадающие списки одного вида во всей программе (инженер 02.12.2026: «нормальные выпадающие списки сделай как везде»,
// «везде выпадающего»): вместо системного списка Windows у <select> и подсказок <input list> — свой список в стиле
// программы. Значение и события change/input — как у обычного поля; клавиатура у <select> своя, системная.
// Отключить у поля: data-native.
(()=>{
 if(window.irSelect)return;
 const css=`.irs-pop{position:fixed;z-index:2147483000;box-sizing:border-box;max-height:300px;overflow:auto;padding:5px;background:#fff;border:1px solid #d8e1e7;border-radius:10px;box-shadow:0 12px 32px rgba(23,54,77,.18);font:inherit;font-size:13px;color:#17364d}
.irs-pop[hidden]{display:none}.irs-it{display:block;width:100%;box-sizing:border-box;padding:8px 11px;border:0;border-radius:7px;background:none;color:inherit;font:inherit;font-weight:500;text-align:left;cursor:pointer;white-space:normal;line-height:1.3}
.irs-it:hover,.irs-it.on{background:#eef4ff}.irs-it.cur{color:#1769e0;font-weight:700}.irs-it[disabled]{color:#a3b0ba;cursor:default;background:none}.irs-gr{padding:8px 11px 4px;color:#81909c;font-size:11px;font-weight:700}.irs-empty{padding:8px 11px;color:#81909c}
body.dark .irs-pop,html.dark .irs-pop,[data-theme=dark] .irs-pop{background:#1f2428;border-color:#3a4148;color:#e6edf2}body.dark .irs-it:hover,body.dark .irs-it.on,html.dark .irs-it:hover,html.dark .irs-it.on,[data-theme=dark] .irs-it:hover,[data-theme=dark] .irs-it.on{background:#2b3540}`;
 const st=document.createElement("style");st.textContent=css;(document.head||document.documentElement).appendChild(st);
 const pop=document.createElement("div");pop.className="irs-pop";pop.hidden=true;pop.setAttribute("role","listbox");
 let field=null,items=[],hi=-1;
 const esc=s=>String(s??"").replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
 const fire=el=>{el.dispatchEvent(new Event("input",{bubbles:true}));el.dispatchEvent(new Event("change",{bubbles:true}))};
 const close=()=>{pop.hidden=true;field=null;items=[];hi=-1};
 const place=()=>{if(!field)return;const host=field.closest("dialog[open]")||document.body;if(pop.parentNode!==host)host.appendChild(pop);
  const r=field.getBoundingClientRect(),vh=window.innerHeight,vw=window.innerWidth;pop.style.minWidth=r.width+"px";pop.style.maxWidth=Math.max(r.width,Math.min(480,vw-16))+"px";
  pop.style.left="0px";pop.style.top="0px";pop.hidden=false;
  // fixed внутри элемента с transform считается от него — поправка по самому окну
  const o=pop.getBoundingClientRect(),dx=o.left,dy=o.top,h=pop.offsetHeight,below=vh-r.bottom-8,up=r.top-8;
  const top=below>=Math.min(h,200)||below>=up?r.bottom+4:r.top-4-Math.min(h,up);
  pop.style.maxHeight=Math.max(120,Math.min(300,top>r.top?below:up))+"px";
  pop.style.left=Math.max(8,Math.min(r.left,vw-pop.offsetWidth-8))-dx+"px";pop.style.top=top-dy+"px"};
 const mark=i=>{hi=i;pop.querySelectorAll(".irs-it").forEach((b,k)=>b.classList.toggle("on",k===i));const b=pop.querySelectorAll(".irs-it")[i];b?.scrollIntoView({block:"nearest"})};
 const draw=(list,cur)=>{items=list;let html="",k=0,last=null;
  for(const it of list){if(it.group!==last&&it.group){html+=`<div class="irs-gr">${esc(it.group)}</div>`}last=it.group;
   html+=`<button type="button" class="irs-it${it.value===cur?" cur":""}" data-i="${k++}"${it.disabled?" disabled":""}>${esc(it.label)}</button>`}
  pop.innerHTML=html||'<div class="irs-empty">Нет вариантов</div>';place();const ci=list.findIndex(x=>x.value===cur);mark(ci);
  if(ci>=0)pop.querySelectorAll(".irs-it")[ci]?.scrollIntoView({block:"center"})};
 const pick=i=>{const it=items[i],el=field;if(!it||it.disabled||!el)return;close();
  if(el.tagName==="SELECT"){if(el.value!==it.value){el.value=it.value;fire(el)}el.focus()}
  else{el.value=it.value;fire(el);el.focus()}};
 // <select>
 const openSelect=el=>{field=el;const list=[];for(const o of el.options){if(o.hidden)continue;list.push({value:o.value,label:o.textContent.trim()||" ",disabled:o.disabled,group:o.parentElement.tagName==="OPTGROUP"?o.parentElement.label:""})}draw(list,el.value)};
 // <input list>
 const listOf=el=>{const a=el.getAttribute("list");if(a!==null){if(a)el.dataset.irsList=a;else delete el.dataset.irsList;el.removeAttribute("list")}return el.dataset.irsList?document.getElementById(el.dataset.irsList):null};
 const openList=(el,all)=>{const dl=listOf(el);if(!dl){if(field===el)close();return}field=el;const q=String(el.value||"").trim().toLowerCase(),seen=new Set(),list=[];
  for(const o of dl.querySelectorAll("option")){const v=o.value||o.textContent;if(!v||seen.has(v))continue;seen.add(v);const lab=o.label&&o.label!==v?`${v} — ${o.label}`:v;list.push({value:v,label:lab})}
  const exact=list.some(x=>x.value.toLowerCase()===q),shown=all||!q?list:exact?[]:list.filter(x=>x.label.toLowerCase().includes(q));
  if(!shown.length){pop.hidden=true;return}draw(shown,el.value)};
 const skip=el=>!el||el.disabled||el.readOnly&&el.tagName!=="SELECT"||el.hasAttribute("data-native")||el.closest("[data-native]");
 document.addEventListener("mousedown",e=>{
  if(pop.contains(e.target)){e.preventDefault();const b=e.target.closest(".irs-it");if(b)pick(+b.dataset.i);return}
  const s=e.target.closest&&e.target.closest("select");
  if(s&&e.button===0&&!s.multiple&&!(s.size>1)&&!skip(s)){e.preventDefault();if(field===s){close();return}s.focus();openSelect(s);return}
  const i=e.target.closest&&e.target.closest("input");if(i&&(i.hasAttribute("list")||i.dataset.irsList)&&!skip(i)){if(field===i){close();return}setTimeout(()=>openList(i,true));return}
  close()},true);
 document.addEventListener("focusin",e=>{const i=e.target;if(i?.tagName==="INPUT"&&(i.hasAttribute("list")||i.dataset.irsList)&&!skip(i))listOf(i)},true);
 document.addEventListener("input",e=>{const i=e.target;if(i?.tagName==="INPUT"&&i.dataset.irsList!==undefined&&!skip(i)&&e.isTrusted)openList(i,false)},true);
 document.addEventListener("focusout",e=>{if(e.target===field)setTimeout(()=>{if(field&&document.activeElement!==field&&!pop.contains(document.activeElement))close()},120)},true);
 document.addEventListener("keydown",e=>{
  if(!field||pop.hidden){if(e.target?.tagName==="INPUT"&&e.target.dataset.irsList&&(e.key==="ArrowDown"||e.altKey&&e.key==="ArrowDown")){openList(e.target,true);e.preventDefault()}return}
  if(e.target!==field)return;const n=items.length;
  if(e.key==="Escape"){close();e.preventDefault();e.stopPropagation()}
  else if(e.key==="ArrowDown"){mark(Math.min(n-1,hi+1));e.preventDefault()}
  else if(e.key==="ArrowUp"){mark(Math.max(0,hi-1));e.preventDefault()}
  else if(e.key==="Enter"&&hi>=0){pick(hi);e.preventDefault()}
  else if(e.key==="Tab")close()},true);
 window.addEventListener("resize",close);document.addEventListener("scroll",e=>{if(field&&!pop.contains(e.target))close()},true);
 window.irSelect={close};
})();
