// «Справочник» (инженер 23.12.2026: «создай в программе справочник, в который будешь все записывать, полностью, узлы,
// стыки, сварки, метизы, нащельники, фасонки, обрезки…», «с картинками», «к утру я должен видеть справочник не хуже
// автокада»). Одна страница для всей компании: #/handbook. В объекте — «Узлы объекта»: только
// узлы его КМ, КМД, АР (инженер 23.12.2026 «если ты делаешь на объект, то делай только те которые идут в кмд и км и ар»). Данные — src/handbook.js (главный
// процесс), чертежи карточек рисует src/handbook-draw.js. Чертёж смотрят как в чертёжной программе: колесо — ближе и
// дальше к курсору, перетаскивание, чёрный или белый фон, слои, линейка по листу. Только просмотр.
(()=>{
 const esc=v=>String(v??"").replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
 const ask=(part,more)=>irProject.ai.invoke("ai-settings:handbook",{part,...more});
 const num=(v,n=2)=>v==null||v===""?"—":Number.isFinite(Number(v))?Number(v).toLocaleString("ru-RU",{maximumFractionDigits:n}):esc(v);
 const cache={};const load=part=>cache[part]||(cache[part]=ask(part).then(d=>{if(!d)throw Error("Нет данных справочника");return d}).catch(e=>{delete cache[part];throw e}));
 const BLACK="ir-handbook-black";let black=false;try{black=localStorage.getItem(BLACK)==="1"}catch{}
 let root=null,oid="",search="",timer=0;
 const base=()=>"/handbook";
 const href=q=>"#"+base()+(q?"?"+q:"");
 const query=()=>new URLSearchParams((location.hash.split("?")[1]||""));
 const TABLES=[["metal","Металлопрокат"],["steel","Марки стали"],["fast","Метизы: болты, гайки, шайбы"],["deck","Профлист"],["panels","Сэндвич-панели"],["ral","Цвета RAL"]];
 const LISTS=[["nodes","Узлы и листы серий"],["albums","Альбомы серий"],["norms","Нормы РК"],["joints","Перечень узлов"],["rules","Правила"]];

 // ---------- просмотр чертежа ----------
 const TOOL=(k,t,p)=>`<button type="button" data-k="${k}" title="${t}" aria-label="${t}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg></button>`;
 const LAYERS=[["dims","Размеры"],["nums","Номера"],["bolts","Болты"],["welds","Сварка"],["hatch","Штриховка"]];
 // el — место; o.svg — чертёж карточки, o.image — обещание картинки листа; o.prev/o.next — соседний чертёж
 function cad(el,o){
  const off=new Set();let s=1,x=0,y=0,W=1,H=1,B=[0,0,100,100],fitS=1,ruler=null,mm=0;
  el.className="hb-cad"+(black?" hb-black":"");
  el.innerHTML=`<div class="hb-tools">${TOOL("in","Ближе",'<circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5 21 21M7.5 10.5h6M10.5 7.5v6"/>')}${TOOL("out","Дальше",'<circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5 21 21M7.5 10.5h6"/>')}${TOOL("fit","Показать целиком",'<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>')}${TOOL("bg","Чёрный или белый фон",'<circle cx="12" cy="12" r="8.5"/><path d="M12 3.5a8.5 8.5 0 0 1 0 17z" fill="currentColor"/>')}${o.image?TOOL("rule","Линейка: сначала отметьте известный размер",'<path d="m3 16 13-13 5 5L8 21zM7 12l2 2M10 9l2 2M13 6l2 2"/>'):""}${TOOL("full","Во весь экран",'<path d="M14 4h6v6M20 4l-7 7M10 20H4v-6M4 20l7-7"/>')}</div>${o.svg?`<div class="hb-layers">${LAYERS.map(([k,n])=>`<label><input type="checkbox" data-l="${k}" checked>${n}</label>`).join("")}</div>`:""}<div class="hb-stage">${o.svg||'<div class="hb-wait">Загрузка листа…</div>'}<svg class="hb-over"></svg></div>${o.prev?'<button type="button" class="hb-prev" aria-label="Предыдущий">‹</button>':""}${o.next?'<button type="button" class="hb-next" aria-label="Следующий">›</button>':""}<div class="hb-state"><span class="hb-zoom"></span><span class="hb-msg"></span></div>`;
  const stage=el.querySelector(".hb-stage"),over=el.querySelector(".hb-over"),msg=t=>el.querySelector(".hb-msg").textContent=t||"";
  let pic=stage.querySelector(".hbd"),img=null;
  const size=()=>{W=stage.clientWidth||1;H=stage.clientHeight||1};
  const paint=()=>{
   if(img)img.style.transform=`translate(${x}px,${y}px) scale(${s})`;
   else if(pic)pic.setAttribute("viewBox",[-x/s,-y/s,W/s,H/s].join(" "));
   el.querySelector(".hb-zoom").textContent=Math.round(s/fitS*100)+" %";drawRuler()};
  const fit=()=>{size();const m=img?8:18;s=Math.min((W-2*m)/B[2],(H-2*m)/B[3]);fitS=s;x=(W-B[2]*s)/2-B[0]*s;y=(H-B[3]*s)/2-B[1]*s;paint()};
  const zoom=(k,cx=W/2,cy=H/2)=>{const n=Math.max(fitS*.4,Math.min(fitS*60,s*k));x=cx-(cx-x)*n/s;y=cy-(cy-y)*n/s;s=n;paint()};
  // линейка: первый отрезок — известный размер листа (сколько в нём мм), следующие меряются по нему
  const P=e=>{const r=stage.getBoundingClientRect();return[e.clientX-r.left,e.clientY-r.top]},W2=p=>[(p[0]-x)/s,(p[1]-y)/s];
  function drawRuler(){
   if(!ruler){over.innerHTML="";return}
   const S=p=>[p[0]*s+x,p[1]*s+y];
   over.innerHTML=ruler.map(r=>{const a=S(r.a),b=S(r.b),d=Math.hypot(r.b[0]-r.a[0],r.b[1]-r.a[1]),t=mm?num(d*mm,d*mm<100?1:0)+" мм":"";return`<path d="M${a}L${b}"/><circle cx="${a[0]}" cy="${a[1]}" r="3.5"/><circle cx="${b[0]}" cy="${b[1]}" r="3.5"/>${t?`<text x="${(a[0]+b[0])/2}" y="${(a[1]+b[1])/2-8}">${t}</text>`:""}`}).join("")}
  const askMm=r=>{const f=document.createElement("form");f.className="hb-mm";f.innerHTML='<label>Сколько здесь мм?<input type="number" min="0.1" step="any" required></label><button class="primary">Готово</button>';el.append(f);const i=f.querySelector("input");i.focus();
   f.onsubmit=e=>{e.preventDefault();const v=Number(i.value);if(v>0){mm=v/Math.hypot(r.b[0]-r.a[0],r.b[1]-r.a[1]);f.remove();msg("Масштаб взят. Меряйте дальше — примерно, по скану");drawRuler()}}};
  let drag=null,cur=null;const down=new Map();let pinch=0;
  stage.addEventListener("wheel",e=>{e.preventDefault();const p=P(e);zoom(Math.exp(-Math.max(-200,Math.min(200,e.deltaY*(e.deltaMode?30:1)))*.002),p[0],p[1])},{passive:false});
  stage.addEventListener("pointerdown",e=>{if(e.button===2)return;stage.setPointerCapture?.(e.pointerId);down.set(e.pointerId,P(e));
   if(ruler&&e.button===0){if(el.querySelector(".hb-mm"))return;const p=W2(P(e));cur={a:p,b:p};ruler.push(cur);return}
   drag=[e.clientX-x,e.clientY-y];stage.classList.add("grab")});
  stage.addEventListener("pointermove",e=>{if(!down.has(e.pointerId))return;down.set(e.pointerId,P(e));
   if(down.size===2){const[a,b]=[...down.values()],d=Math.hypot(a[0]-b[0],a[1]-b[1]);if(pinch)zoom(d/pinch,(a[0]+b[0])/2,(a[1]+b[1])/2);pinch=d;drag=null;return}
   if(cur){let p=W2(P(e));if(e.shiftKey)p=Math.abs(p[0]-cur.a[0])>Math.abs(p[1]-cur.a[1])?[p[0],cur.a[1]]:[cur.a[0],p[1]];cur.b=p;drawRuler();return}
   if(drag){x=e.clientX-drag[0];y=e.clientY-drag[1];paint()}});
  const up=e=>{down.delete(e.pointerId);pinch=0;drag=null;stage.classList.remove("grab");if(cur){const r=cur;cur=null;if(Math.hypot(r.b[0]-r.a[0],r.b[1]-r.a[1])*s<6){ruler.pop();drawRuler()}else if(!mm)askMm(r)}};
  stage.addEventListener("pointerup",up);stage.addEventListener("pointercancel",up);
  stage.addEventListener("dblclick",e=>{if(!ruler)fit()});
  const full=on=>{el.classList.toggle("full",on);document.documentElement.classList.toggle("hb-full",on);requestAnimationFrame(fit)};
  const act={in:()=>zoom(1.35),out:()=>zoom(1/1.35),fit,full:()=>full(!el.classList.contains("full")),
   bg:()=>{black=!black;try{localStorage.setItem(BLACK,black?"1":"0")}catch{}el.classList.toggle("hb-black",black)},
   rule:b=>{ruler=ruler?null:[];el.querySelector(".hb-mm")?.remove();b.classList.toggle("on",!!ruler);stage.classList.toggle("ruler",!!ruler);msg(ruler?mm?"Меряйте":"Проведите по известному размеру листа":"");drawRuler()}};
  el.querySelector(".hb-tools").onclick=e=>{const b=e.target.closest("[data-k]");if(b)act[b.dataset.k](b)};
  el.querySelector(".hb-layers")?.addEventListener("change",e=>{const k=e.target.dataset.l;off[e.target.checked?"delete":"add"](k);for(const[l]of LAYERS)pic.classList.toggle("no-"+l,off.has(l))});
  if(o.prev)el.querySelector(".hb-prev").onclick=o.prev;if(o.next)el.querySelector(".hb-next").onclick=o.next;
  const key=e=>{if(!el.isConnected)return document.removeEventListener("keydown",key);if(/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName))return;
   if(e.key==="Escape"&&el.classList.contains("full")){e.preventDefault();full(false)}
   else if(e.key==="ArrowLeft"&&o.prev)o.prev();else if(e.key==="ArrowRight"&&o.next)o.next();
   else if(e.key==="+"||e.key==="=")zoom(1.35);else if(e.key==="-")zoom(1/1.35);else if(e.key==="Home")fit()};
  document.addEventListener("keydown",key);
  if(pic){B=pic.getAttribute("viewBox").split(" ").map(Number);requestAnimationFrame(fit)}
  const show=p=>p.then(u=>new Promise((ok,no)=>{const im=new Image();im.onload=()=>ok(im);im.onerror=()=>no(Error("Лист не открылся"));im.src=u})).then(im=>{if(!el.isConnected)return;stage.querySelector(".hb-wait")?.remove();im.className="hb-sheet";im.draggable=false;if(img)img.replaceWith(im);else stage.prepend(im);img=im;B=[0,0,im.naturalWidth,im.naturalHeight];fit()}).catch(e=>{const w=stage.querySelector(".hb-wait");if(w)w.textContent=e?.message?String(e.message).replace(/^.*Error:\s*/,""):"Лист не загрузился"});
  if(o.image)show(o.image);
  if(typeof ResizeObserver!=="undefined"){let was="";new ResizeObserver(()=>{const k=stage.clientWidth+"x"+stage.clientHeight;if(was&&k!==was)fit();was=k}).observe(stage)}
  return{full}
 }

 // ---------- сечение проката по размерам сортамента ----------
 // углы многоугольника скруглены: v — [x,y,радиус]
 function round(v){const out=[];const n=v.length;
  for(let i=0;i<n;i++){const[a,b,r]=v[i],p=v[(i+n-1)%n],q=v[(i+1)%n];if(!r){out.push(a,b);continue}
   const l1=Math.hypot(p[0]-a,p[1]-b),l2=Math.hypot(q[0]-a,q[1]-b),u=[(p[0]-a)/l1,(p[1]-b)/l1],w=[(q[0]-a)/l2,(q[1]-b)/l2];
   const c=Math.max(-1,Math.min(1,u[0]*w[0]+u[1]*w[1])),h=Math.acos(c)/2,d=Math.min(r/Math.tan(h),l1*.49,l2*.49),R=d*Math.tan(h);
   const m=[u[0]+w[0],u[1]+w[1]],ml=Math.hypot(...m)||1,k=R/Math.sin(h),C=[a+m[0]/ml*k,b+m[1]/ml*k];
   const A=[a+u[0]*d-C[0],b+u[1]*d-C[1]],Z=[a+w[0]*d-C[0],b+w[1]*d-C[1]];let t0=Math.atan2(A[1],A[0]),t1=Math.atan2(Z[1],Z[0]);while(t1-t0>Math.PI)t1-=2*Math.PI;while(t1-t0<-Math.PI)t1+=2*Math.PI;
   for(let j=0;j<=6;j++){const t=t0+(t1-t0)*j/6;out.push(C[0]+R*Math.cos(t),C[1]+R*Math.sin(t))}}
  return out}
 // рельс крановый: высота, головка и подошва — по ГОСТ, шейка и скругления — условно
 function railDraw(r){const h=+r.h_mm,b=+r.b_mm,b1=+(r.b1_mm||b),f=+r.b2_mm;if(!h||!b||!f)return null;
  const k=130/h,c=f/2,w=f*.13,hd=h*.3,x=v=>(c+v)*k,y=v=>v*k;
  const half=[[b/2-b*.04,0],[b/2,b*.04],[b1/2,hd],[w+h*.05,hd+h*.09],[w,hd+h*.17],[w,h*.72],[w+h*.06,h*.8],[f/2,h*.9],[f/2,h]];
  const pts=[...half,...half.slice().reverse().map(q=>[-q[0],q[1]])].flatMap(q=>[x(q[0]),y(q[1])]);
  return[["g",pts,"a"],["d",x(-b/2),0,x(b/2),0,-16,num(b,1)],["d",0,0,0,y(h),18,num(h,1)],["d",0,y(h),x(f/2),y(h),16,num(f,1)]]}
 function section(r){
  if(r.shape==="R")return railDraw(r);
  const h=+(r.shape==="L"?r.B_mm||r.b_mm:r.h_mm),b=+r.b_mm,t=+r.t_mm,s=+(r.s_mm||t),R=+(r.R_mm||0),q=+(r.r_mm||0);if(!h||!b||!t)return null;
  const wide=r.shape==="H"?b+2*(r.a_mm||0):r.shape==="Z"?2*b-s:b,k=130/Math.max(h,wide);
  const D=(x1,y1,x2,y2,o,v)=>["d",x1*k,y1*k,x2*k,y2*k,o,typeof v==="number"?num(v,1):v];
  const note=(txt,x,y,x2,y2)=>["nt",x,y,x2,y2,txt];let v=[],d=[],hole=null;
  if(r.shape==="I"){const g=r.flange_slope?.12*(b-s)/4:0,f=r.flange_slope?R:(q||R),l=(b-s)/2,rr=b-l,e=r.flange_slope?q:0;
   v=[[0,0],[b,0],[b,t-g,e],[rr,t+g,f],[rr,h-t-g,f],[b,h-t+g,e],[b,h],[0,h],[0,h-t+g,e],[l,h-t-g,f],[l,t+g,f],[0,t-g,e]];
   d=[D(0,0,b,0,-16,b),D(0,0,0,h,18,h),D(l,h*.5,rr,h*.5,0,""),D(b,h-t,b,h,-14,"t "+num(t,1))].filter(z=>z[6]);d.push(note("s "+num(s,1),rr*k,h*.42*k,(b*.86)*k,h*.42*k))}
  else if(r.shape==="C"){const g=r.flange_slope?.1*(b-s)/2:0,e=r.flange_slope?q:0;v=[[0,0],[b,0],[b,t-g,e],[s,t+g,R],[s,h-t-g,R],[b,h-t+g,e],[b,h],[0,h]];
   d=[D(0,0,b,0,-16,b),D(0,0,0,h,18,h),D(b,h-t,b,h,-14,"t "+num(t,1)),note("s "+num(s,1),s*k,h*.42*k,b*.8*k,h*.42*k)]}
  else if(r.shape==="U"){const b1=+(r.b1_mm||b),o=R+t;v=[[0,0,o],[b,0],[b,t],[t,t,R],[t,h-t,R],[b1,h-t],[b1,h],[0,h,o]];d=[D(0,0,b,0,-16,b),D(0,0,0,h,18,h),note("s "+num(s,1),t*k,h*.42*k,b*.8*k,h*.42*k)];if(b1!==b)d.push(D(0,h,b1,h,16,b1))}
  else if(r.shape==="L"){const bent=/гнут/.test(r.designation);v=[[0,0],[t,0,bent?0:q],[t,h-t,R],[b,h-t,bent?0:q],[b,h],[0,h,bent?R+t:0]];d=[D(0,0,0,h,18,h),D(0,h,b,h,16,b),note("t "+num(t,1),t*k,h*.3*k,b*.6*k,h*.3*k)]}
  else if(r.shape==="O"){const o=R||2*t;v=[[0,0,o],[b,0,o],[b,h,o],[0,h,o]];hole=[[t,t,Math.max(0,o-t)],[b-t,t,Math.max(0,o-t)],[b-t,h-t,Math.max(0,o-t)],[t,h-t,Math.max(0,o-t)]];d=[D(0,0,b,0,-16,b),D(0,0,0,h,18,h),note("t "+num(t,1),(b-t/2)*k,h*.42*k,b*.72*k,h*.42*k)]}
  else if(r.shape==="CL"){const a=+r.a_mm,o=R+t;v=[[0,0,o],[b,0,o],[b,a],[b-t,a],[b-t,t,R],[t,t,R],[t,h-t,R],[b-t,h-t,R],[b-t,h-a],[b,h-a],[b,h,o],[0,h,o]];d=[D(0,0,b,0,-16,b),D(0,0,0,h,18,h),D(b,0,b,a,-14,a),note("s "+num(s,1),t*k,h*.42*k,b*.72*k,h*.42*k)]}
  else if(r.shape==="Z"){const o=R+t;v=[[0,0],[b,0,o],[b,h-t,R],[2*b-t,h-t],[2*b-t,h],[b-t,h,o],[b-t,t,R],[0,t]];d=[D(0,0,b,0,-16,b),D(0,0,0,h,18,h),note("s "+num(s,1),b*k,h*.42*k,(b*1.5)*k,h*.42*k)]}
  else if(r.shape==="H"){const a=+r.a_mm,o=R+t,w=b+2*a-2*t;v=[[0,h-t],[a-t,h-t,R],[a-t,0,o],[a+b-t,0,o],[a+b-t,h-t,R],[w,h-t],[w,h],[a+b-2*t,h,o],[a+b-2*t,t,R],[a,t,R],[a,h,o],[0,h]];d=[D(a-t,0,a+b-t,0,-16,b),D(0,0,0,h,18,h),D(0,h,a,h,16,a)]}
  if(!v.length)return null;
  const draw=[["g",round(v.map(p=>[p[0]*k,p[1]*k,(p[2]||0)*k])),"a"]];if(hole)draw.push(["g",round(hole.map(p=>[p[0]*k,p[1]*k,p[2]*k])),"hole"]);
  return draw.concat(d)}
 function deckDraw(r){const h=+r.h_mm,w=parseFloat(r.width_mm)||1000,n=h>=100?3:h>=40?4:6,k=300/w,st=w*k/n,H=Math.max(9,h*k*1.6),p=[];for(let i=0;i<n;i++){const x=i*st,q=Math.min(st*.12,H*.4);p.push(x,H,x+st*.22,H,x+st*.22+q,0,x+st*.72,0,x+st*.72+q,H)}p.push(n*st,H);
  return[["p",p,"t"],["d",0,H,n*st,H,22,num(w,0)],["d",0,0,0,H,14,num(h,0)]]}
 function boltDraw(b){const d=+b.d_mm,S=+b.S_mm,k=+b.k_mm,L=d*4.2,z=150/(L+k);const c=S*z/2,y=v=>v*z;
  return[["r",0,0,k*z,S*z,"a"],["l",0,c-S*z*.25,k*z,c-S*z*.25,"l"],["l",0,c+S*z*.25,k*z,c+S*z*.25,"l"],["r",k*z,c-y(d)/2,L*z,y(d),"a"],["l",(k+L*.55)*z,c-y(d)*.4,(k+L)*z,c-y(d)*.4,"h"],["l",(k+L*.55)*z,c+y(d)*.4,(k+L)*z,c+y(d)*.4,"h"],["l",-12,c,(k+L)*z+12,c,"x"],["d",0,0,0,S*z,14,"S "+num(S,1)],["d",0,S*z,k*z,S*z,14,"k "+num(k,1)],["d",(k+L)*z,c-y(d)/2,(k+L)*z,c+y(d)/2,-14,"d "+num(d,1)]]}

 // ---------- страница ----------
 const mark=r=>(r.sources||[]).includes("engineer")?'<em class="hb-st eng">правило инженера</em>':r.status==="confirmed"?'<em class="hb-st ok">по источнику</em>':'<em class="hb-st chk">требует проверки</em>';
 const hit=(t,q)=>q.split(/\s+/).every(w=>t.includes(w));
 // слово в карточке — в любом падеже: «фланец» находит «фланцы», «на фланцах»
 const said=(t,q)=>q.split(/\s+/).every(w=>t.includes(/^[а-я]{6,}$/.test(w)?w.slice(0,-2):w));
 const norm=v=>String(v??"").toLowerCase().replace(/ё/g,"е").replace(/[х×*]/g,"x");
 const textOf=c=>c._t||(c._t=norm([c.name,c.what,c.group,...(c.parts||[]),...(c.how||[]),...(c.errors||[]),c.read,...(c.table?.rows||[]).flat()].join(" ")));
 const tile=c=>`<a class="hb-tile" href="${href("t="+c.section+"&c="+c.id)}"><span class="hb-pic${black?" hb-black":""}">${c.draw?irHandbookDraw.svg(c.draw):'<i class="hb-tab-ico"></i>'}</span><i class="hb-gr">${esc(c.group)}</i><b>${esc(c.name)}</b><small>${esc(c.what||"")}</small></a>`;
 const table=(head,rows,o={})=>`<div class="hb-tablebox${o.cls?" "+o.cls:""}"><table class="hb-table"><thead><tr>${head.map(h=>`<th>${esc(h)}</th>`).join("")}</tr></thead><tbody>${rows.map((r,i)=>`<tr${o.pick?` data-i="${i}" tabindex="0"`:""}>${r.map(c=>`<td>${c}</td>`).join("")}</tr>`).join("")}</tbody></table>${rows.length?"":'<p class="hb-empty">Ничего не найдено</p>'}</div>`;
 const chips=(list,on,key)=>`<div class="hb-chips">${list.map((n,i)=>`<button type="button" data-chip="${key}" data-v="${esc(n)}" class="${n===on?"on":""}">${esc(n)}</button>`).join("")}</div>`;
 const std=r=>esc(r.standard)+(r.kz_note?`<small class="hb-now">${esc(r.kz_note)}</small>`:"");
 const pick={metal:"Двутавры",nodes:"Узлы",norms:"СН, СП, НТП РК",std:"",fast:"Болты",panels:"Стеновые",joints:"",weld:""};

 async function page(){
  oid="";const app=document.getElementById("app");if(!app)return;
  root=document.createElement("div");root.className="hb-page alone";app.replaceChildren(root);
  root.innerHTML='<p class="hb-empty">Загрузка…</p>';const me=root;
  let d;try{d=await load("")}catch(e){me.innerHTML=`<header class="hb-head"><h1>Справочник</h1></header><p class="hb-empty">Справочник не открылся. Перезапустите программу — обновление ещё не включилось.</p>`;return}
  if(root!==me)return;
  const count=k=>d.cards.filter(c=>c.section===k).length;
  const item=(k,n,c)=>`<a data-t="${k}" href="${href("t="+k)}"><span>${esc(n)}</span>${c?`<em>${c}</em>`:""}</a>`;
  me.innerHTML=`<header class="hb-head"><button type="button" class="back" id="handbookBack">← Назад</button><h1>Справочник</h1><input type="search" class="hb-search" placeholder="Найти: фланец, катет, 20Б1…" value="${esc(search)}" aria-label="Поиск"></header><div class="hb-body"><nav class="hb-nav"><h2>Материалы</h2>${TABLES.map(x=>item(...x)).join("")}<h2>Узлы и работы</h2>${d.sections.map(s=>item(s.key,s.name,count(s.key))).join("")}<h2>Чертежи и перечни</h2>${LISTS.map(([k,n])=>item(k,n,k==="albums"?d.albums.length:k==="nodes"?d.sheetCount:0)).join("")}</nav><main class="hb-main"></main></div>`;
  const back=me.querySelector("#handbookBack");if(back)back.onclick=()=>history.length>1?history.back():location.hash="/objects";
  me.querySelector(".hb-search").oninput=e=>{clearTimeout(timer);const was=location.hash;timer=setTimeout(()=>{search=e.target.value.trim();if(location.hash!==was)return;if(query().get("c")||query().get("a"))history.replaceState(null,"",href("t="+(query().get("t")||"uzly")));show(d)},180)};
  await show(d)
 }
 async function show(d){
  const me=root,q=query(),t=q.get("t")||"uzly",main=me.querySelector(".hb-main");if(!main)return;
  document.documentElement.classList.remove("hb-full");
  me.querySelectorAll(".hb-nav a").forEach(a=>a.classList.toggle("on",a.dataset.t===t));
  const s=norm(search);main.className="hb-main";main.scrollTop=0;
  try{
   if(q.get("c"))return cardView(d,main,q.get("c"));
   if(t==="albums"&&q.get("a"))return albumView(d,main,q.get("a"),Number(q.get("p"))||0);
   if(t==="albums")return albums(d,main,s,q.get("g"));
   if(t==="nodes")return await nodes(d,main,s);if(t==="norms")return await norms(main,s);if(t==="metal")return await metal(main,s);if(t==="deck")return await deck(main,s);if(t==="fast")return await fast(main,s);if(t==="steel")return await steel(main,s);if(t==="ral")return await ral(main,s);if(t==="panels")return await panels(main,s);
   if(t==="joints")return await joints(d,main,s);if(t==="rules")return await rules(main,s);
   if(s)await list(d);cards(d,main,t,s)
  }catch(e){main.innerHTML=`<p class="hb-empty">${esc(window.irErrText?irErrText(e):"Не удалось открыть")}</p>`}
 }
 function cards(d,main,t,s){
  if(s){const list=d.cards.filter(c=>said(textOf(c),s)),al=d.albums.filter(a=>hit(norm(a.code+" "+a.title+" "+a.group),s));
   const nd=(d.nodes||[]).filter(n=>said(n.x,s));
   main.innerHTML=`<h2 class="hb-g">Найдено: ${num(list.length+al.length+nd.length)}</h2><div class="hb-grid">${list.map(tile).join("")}</div>${al.length?`<h2 class="hb-g">Альбомы</h2><div class="hb-grid">${al.map(albumTile).join("")}</div>`:""}${nd.length?`<h2 class="hb-g">Узлы и листы серий: ${num(nd.length)}</h2><div class="hb-more"></div>`:""}${list.length+al.length+nd.length?"":'<p class="hb-empty">Ничего не найдено</p>'}`;thumbs(main);if(nd.length)nodeGrid(main.querySelector(".hb-more"),nd);return}
  const list=d.cards.filter(c=>c.section===t);main.innerHTML=list.length?`<div class="hb-grid">${list.map(tile).join("")}</div>`:'<p class="hb-empty">Пока пусто</p>'}
 function cardView(d,main,id){
  const c=d.cards.find(x=>x.id===id);if(!c){main.innerHTML='<p class="hb-empty">Такой записи нет</p>';return}
  const same=d.cards.filter(x=>x.section===c.section),i=same.indexOf(c),go=n=>()=>location.hash=href("t="+c.section+"&c="+same[n].id).slice(1);
  const ul=(h,l,cls="")=>l?.length?`<h3>${h}</h3><${cls==="num"?"ol":"ul"} class="${cls}">${l.map(x=>`<li>${esc(x)}</li>`).join("")}</${cls==="num"?"ol":"ul"}>`:"";
  const link=d.links[c.section+"/"+c.group]||d.links[c.section],gi=[...new Set(d.albums.map(a=>a.group))].indexOf(link);
  const src=(c.sources||[]).filter(k=>k!=="engineer"&&d.sources[k]).map(k=>esc(d.sources[k].title)+(/^(sp16|idea-sp16|ideastatica-sp16|studfile-sp16)/.test(k)?" (РФ, справочно)":"")).join("; ");
  main.className="hb-main one";
  main.innerHTML=`<div class="hb-crumb"><a href="${href("t="+c.section)}">← ${esc(d.sections.find(x=>x.key===c.section)?.name||"")}</a>${mark(c)}</div><div class="hb-card${c.draw?"":" text"}">${c.draw?'<div class="hb-view"></div>':""}<div class="hb-info"><h2>${esc(c.name)}</h2><p>${esc(c.what||"")}</p>${ul("Детали",c.parts,"num")}${ul("Как собрано",c.how)}${ul("Ошибка, если",c.errors,"bad")}${c.read?`<h3>Как узнать на чертеже</h3><p>${esc(c.read)}</p>`:""}${c.table?table(c.table.head,c.table.rows.map(r=>r.map(esc))):""}${gi>=0?`<a class="hb-link" href="${href("t=albums&g="+gi)}">Листы серий: ${esc(link)}</a>`:""}${src?`<small class="hb-src">Источник: ${src}</small>`:""}${/РФ, справочно/.test(src)?'<small class="hb-src">Расчёт в Казахстане: СП РК EN 1993-1-1, 1993-1-8 и НТП РК 03-01-1.1, 03-01-8.1</small>':""}</div></div>`;
  if(c.draw)cad(main.querySelector(".hb-view"),{svg:irHandbookDraw.svg(c.draw),prev:i>0?go(i-1):null,next:i<same.length-1?go(i+1):null})}

 // ---------- узлы и листы серий ----------
 // d.nodes — строки содержания альбомов: c — обозначение, n — название, p — лист (0 — не найден), q — лист примерно
 const isNode=/узел|узл|стык|крепл|опиран|опорн|сопряж|примык|детал|соедин|баз[аы]|оголов/i;
 async function list(d){
  if(d.nodes)return d.nodes;
  const m=await load("sheets"),out=[];
  for(const a of d.albums)for(const[c,n,p,q]of m[a.id]||[])out.push({a,c,n,p,q,k:isNode.test(n),x:norm(n+" "+c+" "+a.title+" "+a.code+" "+a.group)});
  // сначала узлы, затем остальные листы; внутри — сначала те, у которых известен лист
  const w=n=>(n.k?0:2)+(n.p?0:1);
  return d.nodes=out.sort((a,b)=>w(a)-w(b))}
 const nodeTile=n=>`<a class="hb-tile" href="${href("t=albums&a="+n.a.id+"&p="+(n.p||n.a.first))}"><span class="hb-pic sheet" data-thumb="${n.a.id}/${n.p||n.a.first}"></span><i class="hb-gr">${esc(n.a.group)}</i><b>${esc(n.n)}</b><small>${esc(n.a.code)} · ${n.p?"лист "+(n.q?"≈ ":"")+n.p:"лист не указан"} · ${esc(n.a.title)}</small></a>`;
 function nodeGrid(box,rows){let at=0;box.innerHTML='<div class="hb-grid"></div><button type="button" class="hb-add">Показать ещё</button>';
  const grid=box.querySelector(".hb-grid"),b=box.querySelector(".hb-add"),add=()=>{const part=document.createElement("template");part.innerHTML=rows.slice(at,at+60).map(nodeTile).join("");const f=part.content;thumbs(f);grid.append(f);at+=60;b.hidden=at>=rows.length};b.onclick=add;add()}
 async function nodes(d,main,s){
  const all=await list(d),names=["Узлы","Все листы",...new Set(all.map(n=>n.a.group))],rows=all.filter(n=>(s||pick.nodes==="Все листы"||(pick.nodes==="Узлы"?n.k:n.a.group===pick.nodes))&&(!s||said(n.x,s)));
  main.innerHTML=chips(names,s?"":pick.nodes,"nodes")+`<h2 class="hb-g">${s?"Найдено":esc(pick.nodes)}: ${num(rows.length)}</h2>`+(rows.length?'<div class="hb-more"></div>':'<p class="hb-empty">Ничего не найдено</p>');
  onChips(main,()=>nodes(d,main,norm(search)));if(rows.length)nodeGrid(main.querySelector(".hb-more"),rows)}
 // ---------- нормы РК ----------
 const NORMS=[["norm","СН, СП, НТП РК"],["structure","Конструкции"],["fastener","Метизы"],["welding","Сварка"],["rolled","Прокат"],["pipe","Трубы"],["drawing","Чертежи"],["protection","Защита"]];
 const KZ={in_force:["действует","ok"],replaced:["заменён","bad"],cancelled:["отменён","bad"],adopted_not_introduced:["принят, не введён","chk"],not_applicable:["в РК не применяется","bad"]};
 async function norms(main,s){
  const all=await load("norms"),k=NORMS.find(x=>x[1]===pick.norms)?.[0]||"norm",rank=r=>r.kz==="in_force"?0:/РК/.test(r.name)?1:2;
  const rows=all.filter(r=>s?hit(norm(r.name+" "+r.title+" "+r.now),s):r.group===k).sort((a,b)=>rank(a)-rank(b));
  main.innerHTML=chips(NORMS.map(x=>x[1]),s?"":pick.norms,"norms")+table(["Норма","Название","В Казахстане","Действует вместо"],rows.map(r=>{const[n,c]=KZ[r.kz]||["не подтверждено","chk"];return[`<b>${esc(r.name)}</b>`,esc(r.title),`<em class="hb-kz ${c}">${n}</em>`,esc(r.now)]}),{cls:"wrap"});
  onChips(main,()=>norms(main,norm(search)))}

 // ---------- альбомы ----------
 const albumTile=a=>`<a class="hb-tile" href="${href("t=albums&a="+a.id+"&p="+a.first)}"><span class="hb-pic sheet" data-thumb="${a.id}/${Math.min(a.first+Math.min(12,a.pages-1),a.first+a.pages-1)}"></span><b>${esc(a.title)}</b><small>${esc(a.code)} · листов: ${a.pages}</small></a>`;
 const sheets=new Map();const sheet=(album,page,thumb)=>{const k=album+"/"+page+(thumb?"t":"");if(!sheets.has(k)){sheets.set(k,ask("sheet",{album,page,thumb}).catch(e=>{sheets.delete(k);throw e}));if(!thumb)for(const o of[...sheets.keys()].filter(x=>!x.endsWith("t")).slice(0,-8))sheets.delete(o)}return sheets.get(k)};
 function thumbs(box,rootEl=null){const io=new IntersectionObserver(list=>{for(const e of list)if(e.isIntersecting){io.unobserve(e.target);const el=e.target,[a,p]=el.dataset.thumb.split("/");sheet(a,Number(p),true).then(u=>{el.innerHTML=`<img src="${u}" alt="">`}).catch(()=>{el.textContent="нет связи"})}},{root:rootEl,rootMargin:"300px"});box.querySelectorAll("[data-thumb]").forEach(x=>io.observe(x))}
 function albums(d,main,s,g){
  const names=[...new Set(d.albums.map(a=>a.group))],only=g!=null&&names[g];
  const list=d.albums.filter(a=>(!only||a.group===only)&&(!s||hit(norm(a.code+" "+a.title+" "+a.group),s)));
  main.innerHTML=`<div class="hb-chips"><a class="${only?"":"on"}" href="${href("t=albums")}">Все</a>${names.map((n,i)=>`<a class="${n===only?"on":""}" href="${href("t=albums&g="+i)}">${esc(n)}</a>`).join("")}</div>`+names.filter(n=>list.some(a=>a.group===n)).map(n=>`<h2 class="hb-g">${esc(n)}</h2><div class="hb-grid">${list.filter(a=>a.group===n).map(albumTile).join("")}</div>`).join("")+(list.length?"":'<p class="hb-empty">Ничего не найдено</p>');thumbs(main)}
 const NOTE="Справочный чертёж. В проекте РК ссылаются только на действующую серию (СН РК 1.02-03-2022, п. 5.17), расчёт — по СП РК EN 1993.";
 function albumView(d,main,id,p){
  const a=d.albums.find(x=>x.id===id);if(!a){main.innerHTML='<p class="hb-empty">Такого альбома нет</p>';return}
  const last=a.first+a.pages-1;p=Math.max(a.first,Math.min(last,p||a.first));
  main.className="hb-main one";
  main.innerHTML=`<div class="hb-crumb"><a href="${href("t=albums")}">← Альбомы</a><b>${esc(a.title)}</b><span>${esc(a.code)}</span><label class="hb-goto">Лист<input type="number" min="${a.first}" max="${last}" value="${p}"> из ${last}</label></div><p class="hb-note">${NOTE}</p><div class="hb-album"><div class="hb-strip">${Array.from({length:a.pages},(_,i)=>`<button type="button" data-p="${a.first+i}"><span data-thumb="${a.id}/${a.first+i}"></span>${a.first+i}<small></small></button>`).join("")}</div><div class="hb-view"></div></div>`;
  const strip=main.querySelector(".hb-strip"),view=main.querySelector(".hb-view"),input=main.querySelector(".hb-goto input");
  let now=view;
  const open=n=>{const full=now.classList.contains("full");n=Math.max(a.first,Math.min(last,n||a.first));input.value=n;history.replaceState(null,"",href("t=albums&a="+a.id+"&p="+n));
   strip.querySelectorAll("button").forEach(b=>b.classList.toggle("on",Number(b.dataset.p)===n));strip.querySelector("button.on")?.scrollIntoView({block:"nearest"});
   const box=document.createElement("div");now.replaceWith(box);now=box;const c=cad(box,{image:sheet(a.id,n),prev:n>a.first?()=>open(n-1):null,next:n<last?()=>open(n+1):null});if(full)c.full(true);if(n<last)sheet(a.id,n+1).catch(()=>{})};
  strip.onclick=e=>{const b=e.target.closest("[data-p]");if(b)open(Number(b.dataset.p))};input.onchange=()=>open(Number(input.value));
  thumbs(strip,strip);open(p);
  list(d).then(all=>{for(const n of all)if(n.a===a&&n.p){const b=strip.querySelector(`[data-p="${n.p}"]`);if(b){const t=b.querySelector("small");t.textContent=(t.textContent?t.textContent+"; ":"")+n.n;b.title=t.textContent}}}).catch(()=>{})}

 // ---------- таблицы ----------
 const onChips=(main,again)=>main.querySelectorAll("[data-chip]").forEach(b=>b.onclick=()=>{pick[b.dataset.chip]=b.dataset.v;if(b.dataset.chip==="metal")pick.std="";again()});
 async function metal(main,s){
  const d=await load("metal"),names=[...new Set([...d.rows.map(r=>r.group),...d.sizes.map(r=>r.group)])];
  let rows=d.rows.filter(r=>s?hit(norm(r.designation+" "+r.standard),s):r.group===pick.metal);
  const stds=[...new Set(rows.map(r=>r.standard))];if(pick.std&&!stds.includes(pick.std))pick.std="";
  if(pick.std)rows=rows.filter(r=>r.standard===pick.std);
  const again=()=>metal(main,norm(search)),top=chips(names,s?"":pick.metal,"metal");
  const size=!s&&d.sizes.filter(r=>r.group===pick.metal);
  if(size&&size.length){main.innerHTML=top+size.map(g=>{const m=v=>g.mass==="t"?num(7.85*v)+" кг/м²":g.mass==="o"?num(.00616538*v*v,3)+" кг/м":g.mass==="q"?num(.00785*v*v,3)+" кг/м":"";return`<h2 class="hb-g">${esc(g.standard)} · ${esc(g.title.replace(/\.?\s*Сортамент\.?$/,""))}</h2><p class="hb-unit">${esc(g.unit)}</p><div class="hb-sizes">${g.sizes.map(v=>`<span><b>${num(v,2)}</b>${m(v)?`<small>${m(v)}</small>`:""}</span>`).join("")}</div>`}).join("");onChips(main,again);return}
  const N=600,shown=rows.slice(0,N);let at=0;
  main.className="hb-main one";
  main.innerHTML=top+(stds.length>1?chips(["Все ГОСТ",...stds],pick.std||"Все ГОСТ","std"):"")+`<div class="hb-split">${table(["Профиль","h","b","s","t","кг/м","см²","ГОСТ"],shown.map(r=>[`<b>${esc(r.designation)}</b>`,num(r.h_mm||r.B_mm||r.b_mm,1),num(r.b_mm,1),num(r.s_mm,1),num(r.t_mm,1),num(r.mass_kg_m),num(r.A_cm2),std(r)]),{pick:true})}<div class="hb-side"></div></div>${rows.length>N?`<p class="hb-empty">Показано ${N} из ${rows.length} — уточните поиск</p>`:""}`;
  onChips(main,()=>{if(pick.std==="Все ГОСТ")pick.std="";again()});
  const side=main.querySelector(".hb-side"),trs=main.querySelectorAll("tr[data-i]");
  const sel=i=>{at=i;const r=shown[i];trs.forEach((t,j)=>t.classList.toggle("on",i===j));if(!r){side.innerHTML="";return}const dr=section(r);
   side.innerHTML=`<h2>${esc(r.designation)}</h2><small>${esc(r.standard)}${r.shape==="R"?" · шейка условно":""}${r.status==="confirmed"?"":" · требует проверки"}</small>${dr?'<div class="hb-view"></div>':""}<dl>${[["Высота h",r.h_mm||r.B_mm],["Ширина b",r.b_mm],[r.shape==="R"?"Головка b₁":"Полка b₁",r.b1_mm],["Подошва b₂",r.b2_mm],["Отгиб a",r.a_mm],["Стенка s",r.s_mm],[r.shape==="O"?"Стенка t":"Полка t",r.t_mm],["Радиус R",r.R_mm],["Радиус r",r.r_mm]].filter(x=>x[1]).map(x=>`<dt>${x[0]}</dt><dd>${num(x[1],1)} мм</dd>`).join("")}<dt>Масса 1 м</dt><dd>${num(r.mass_kg_m,3)} кг</dd></dl><label class="hb-len">Длина, м<input type="number" min="0" step="any" value="6"><output></output></label>`;
   if(dr)cad(side.querySelector(".hb-view"),{svg:irHandbookDraw.svg(dr)});const i2=side.querySelector(".hb-len input"),o=side.querySelector(".hb-len output"),f=()=>o.textContent=i2.value>0?num(r.mass_kg_m*i2.value,1)+" кг":"";i2.oninput=f;f()};
  main.querySelector("tbody").onclick=e=>{const t=e.target.closest("tr[data-i]");if(t)sel(Number(t.dataset.i))};
  main.querySelector("tbody").onkeydown=e=>{const n=e.key==="ArrowDown"?at+1:e.key==="ArrowUp"?at-1:-1;if(n>=0&&n<shown.length){e.preventDefault();sel(n);trs[n].focus()}};
  sel(0)}
 async function deck(main,s){
  const d=await load("deck"),f=r=>!s||hit(norm(r.designation),s),g=d.gost.filter(f),m=d.market.filter(f);
  const all=[...g,...m];main.className="hb-main one";
  main.innerHTML=`<div class="hb-split">${table(["Профиль","высота","ширина","t","заготовка","кг/м²","кг/м",""],all.map(r=>[`<b>${esc(r.designation)}</b>`,num(r.h_mm),num(r.width_mm,0),r.t_mm?num(r.t_mm):r.t_range_mm?r.t_range_mm.map(v=>num(v)).join("–"):"—",num(r.blank_width_mm,0),num(r.mass_kg_m2),num(r.mass_kg_m),r.standard?std(r):"прайс, требует проверки"]),{pick:true})}<div class="hb-side"></div></div>`;
  const side=main.querySelector(".hb-side"),trs=main.querySelectorAll("tr[data-i]"),sel=i=>{const r=all[i];trs.forEach((t,j)=>t.classList.toggle("on",i===j));if(!r)return;side.innerHTML=`<h2>${esc(r.designation)}</h2><small>Схема: число волн условно</small><div class="hb-view"></div>`;cad(side.querySelector(".hb-view"),{svg:irHandbookDraw.svg(deckDraw(r)).replace('class="hbd','class="hbd wide')})};
  main.querySelector("tbody").onclick=e=>{const t=e.target.closest("tr[data-i]");if(t)sel(Number(t.dataset.i))};sel(0)}
 async function fast(main,s){
  const d=await load("fasteners"),K={"Болты":"bolt","Гайки":"nut","Шайбы":"washer","Классы прочности":"strength_class","Обозначения":"designation"},k=K[pick.fast]||"bolt",ok=r=>!s||hit(norm(JSON.stringify(r)),s);
  const top=chips(Object.keys(K),pick.fast,"fast"),l=d.filter(r=>r.kind===k&&ok(r));let html="";
  if(k==="bolt")html=`<div class="hb-split">${table(["Болт","ключ S","головка k","шайба не меньше","ГОСТ"],l.map(r=>["<b>М"+num(r.d_mm)+"</b>",num(r.S_mm,1),num(r.k_mm,1),num(r.dw_min_mm,1),std(r)]),{pick:true})}<div class="hb-side"></div></div>`;
  else if(k==="nut")html=table(["Гайка","ключ S","высота","1000 шт., кг","ГОСТ"],l.map(r=>["<b>М"+num(r.d_mm)+"</b>",num(r.S_mm,1),num(r.m_mm,1),num(r.mass_kg_1000,1),std(r)]));
  else if(k==="washer")html=table(["Шайба под","отверстие","наружный Ø","толщина","1000 шт., кг","ГОСТ"],l.map(r=>["<b>М"+num(r.d_mm)+"</b>",num(r.d1_C_mm??r.d1_A_mm??r.d1_mm,1),num(r.d2_mm,1),num(r.s_mm,1),num(r.mass_kg_1000_C??r.mass_kg_1000_A??r.mass_kg_1000,1),std(r)]));
  else if(k==="strength_class")html=table(["Класс болта","прочность, МПа","текучесть, МПа"],l.map(r=>[`<b>${esc(r.class)}</b>`,num(r.Rm_MPa,0),num(r.yield_MPa,0)]));
  else html=l.map(r=>`<h2 class="hb-g">${esc(r.title)} · ${esc(r.standard)}</h2><ul class="hb-ex">${(r.examples||[]).map(x=>`<li>${esc(x)}</li>`).join("")}</ul>`).join("");
  main.className="hb-main"+(k==="bolt"?" one":"");main.innerHTML=top+html;onChips(main,()=>fast(main,norm(search)));
  if(k==="bolt"){const side=main.querySelector(".hb-side"),trs=main.querySelectorAll("tr[data-i]"),sel=i=>{const r=l[i];trs.forEach((t,j)=>t.classList.toggle("on",i===j));if(!r)return;side.innerHTML=`<h2>Болт М${num(r.d_mm)}</h2><small>${esc(r.standard)}</small><div class="hb-view"></div><label class="hb-len">Длина, мм<input type="number" min="0" step="5" value="80"><output></output></label><small>Масса по формуле ГОСТ, без гайки и шайбы</small>`;cad(side.querySelector(".hb-view"),{svg:irHandbookDraw.svg(boltDraw(r))});const a=side.querySelector(".hb-len input"),o=side.querySelector(".hb-len output"),f=()=>o.textContent=a.value>0?num(7.85e-6*(Math.PI*r.d_mm**2/4*a.value+(/22353|52644/.test(r.standard)?.78:.88)*.866*r.S_mm**2*r.k_mm),3)+" кг":"";a.oninput=f;f()};main.querySelector("tbody").onclick=e=>{const t=e.target.closest("tr[data-i]");if(t)sel(Number(t.dataset.i))};sel(Math.min(l.length-1,Math.max(0,l.findIndex(r=>r.d_mm===20))))}}
 async function steel(main,s){
  const d=(await load("metal")).steel.filter(r=>!s||hit(norm(r.grade+" "+r.standard+" "+r.product_name),s));
  main.innerHTML=table(["Сталь","прокат","толщина, мм","текучесть, МПа","прочность, МПа","ГОСТ",""],d.map(r=>[`<b>${esc(r.grade)}</b>`,esc(r.product_name),(r.t_from==="свыше"?"свыше ":"")+num(r.t_from_mm,1)+"–"+num(r.t_to_mm,1),num(r.sigma_y_min_mpa,0),num(r.sigma_u_min_mpa,0),esc(r.standard),r.status==="confirmed"?"":"требует проверки"]))}
 async function panels(main,s){
  const d=await load("panels"),K={"Стеновые":"wall","Кровельные":"roof"},k=K[pick.panels]||"wall",l=d.rows.filter(r=>r.kind===k&&(!s||hit(norm(r.kind_name+" "+r.thickness_mm+" сэндвич панель"),s))),wall=k==="wall";
  main.innerHTML=chips(Object.keys(K),pick.panels,"panels")+table(["Толщина, мм","ширина, мм","длина, мм","1 м², кг (вата 105)","1 м², кг (вата 95)","опора не меньше, мм",...(wall?["нагрузка, кгс/м², 1 класс","2 класс"]:["нагрузка, кгс/м²"])],l.map(r=>[`<b>${r.thickness_mm}</b>`,esc(r.width_mm),esc(r.length_mm),num(r.kg_m2_105),num(r.kg_m2_95),num(r.support_mm,0),num(r.load_kgf_m2,0),...(wall?[num(r.load2_kgf_m2,0)]:[])]))+`<h2 class="hb-g">Требования</h2>${table(["Показатель","требование"],d.facts.map(([a,b])=>[`<b>${esc(a)}</b>`,esc(b)]))}<p class="hb-note">${esc(d.note)}</p>`;
  onChips(main,()=>panels(main,norm(search)))}
 const ralGrid=l=>`<div class="hb-ral">${l.map(r=>`<span><i style="background:${esc(r.hex)}"></i><b>${esc(r.code)}</b><small>${esc(r.name)}</small></span>`).join("")}</div>`;
 async function ral(main,s){
  const d=(await load("ral")).filter(r=>!s||hit(norm(r.code+" "+r.name+" "+r.group),s));
  main.innerHTML=`${ralGrid(d)}${d.length?"":'<p class="hb-empty">Ничего не найдено</p>'}`}
 async function joints(d,main,s){
  const j=await load("joints"),g=j.groups.find(x=>x.name===pick.joints)||j.groups[0],rows=j.records.filter(r=>s?hit(norm(r.name+" "+r.code),s):r.group===g.code),M={bolted:"болты",welded:"сварка",anchor:"анкеры",flange:"фланец",temporary:"временное",milled:"фрезерованный торец",hsb:"высокопрочные болты",screws:"саморезы",pin:"палец",bearing:"опирание",threaded:"резьба",clamp:"зажим"},Bh={pinned:"шарнир",rigid:"жёсткий",sliding:"подвижный","semi-rigid":"полужёсткий",temporary:"на время монтажа"};
  main.innerHTML=`<select class="hb-sel" aria-label="Группа">${j.groups.map(x=>`<option${x===g?" selected":""} value="${esc(x.name)}">${esc(x.name)} (${x.count})</option>`).join("")}</select>`+table(["№","Узел","соединение","работа"],rows.slice(0,400).map(r=>[esc(r.code),esc(r.name),esc(M[r.method]||"—"),esc(Bh[r.behaviour]||"—")]),{cls:"wrap"});
  main.querySelector("select").onchange=e=>{pick.joints=e.target.value;search="";root.querySelector(".hb-search").value="";joints(d,main,"")}}
 async function rules(main,s){
  const d=(await load("rules")).filter(r=>!s||hit(norm(r.title+" "+r.text),s));
  main.innerHTML=`<div class="hb-rules">${d.map(r=>`<details${s?" open":""}><summary>${esc(r.title)}</summary><p>${esc(r.text)}</p></details>`).join("")}</div>${d.length?"":'<p class="hb-empty">Ничего не найдено</p>'}`}

 // ---------- узлы объекта ----------
 // вырезы с листов этого объекта из последнего анализа (src/object-nodes.js); f — вкладка (КМ1, КМД 053, АР ч.2), n — узел
 const own={data:null,search:"",tab:"",pics:new Map()};
 const cut=(id,o={})=>{const k=id+(o.thumb?"t":o.whole?"w":"");if(!own.pics.has(k)){own.pics.set(k,ask("objectNode",{objectId:Number(oid),id,...o}).catch(e=>{own.pics.delete(k);throw e}));if(!o.thumb)for(const x of[...own.pics.keys()].filter(x=>!x.endsWith("t")).slice(0,-8))own.pics.delete(x)}return own.pics.get(k)};
 const ownHref=q=>"#/objects/object/"+oid+"/handbook"+(q?"?"+q:"");
 const sheetName=h=>(h.sheet?"Лист "+h.sheet:/КМД/i.test(h.file)?h.file.replace(/\.pdf$/i,"")+", стр. "+h.page:"Стр. "+h.page)+(h.name?" · "+h.name:"");
 async function ownPage(id){
  if(oid!==id){own.search="";own.tab="";own.pics.clear()}oid=id;
  const app=document.getElementById("app");if(!app)return;root=document.createElement("div");root.className="hb-page own";app.replaceChildren(root);const me=root;
  me.innerHTML=`<header class="hb-head"><h1>Справочник</h1><input type="search" class="hb-search" placeholder="Найти: узел 5, К1, М24…" value="${esc(own.search)}" aria-label="Поиск"></header><main class="hb-main"><p class="hb-empty">Загрузка…</p></main>`;
  let d;try{d=await ask("objectNodes",{objectId:Number(id)});if(!d)throw 0}catch{if(root===me)me.querySelector(".hb-main").innerHTML='<p class="hb-empty">Узлы не открылись. Перезапустите программу — обновление ещё не включилось.</p>';return}
  if(root!==me)return;own.data=d;own.wait=false;own.fast=null;ownFast(me,id);
  me.querySelector(".hb-search").oninput=e=>{clearTimeout(timer);const was=location.hash;timer=setTimeout(()=>{own.search=e.target.value.trim();if(location.hash!==was||root!==me)return;if(query().get("n"))history.replaceState(null,"",ownHref(""));ownShow()},180)};
  ownShow();ownMore(me,id)}
 // файлы, которых нет в анализе (у АР сняты листы), читаются здесь сами, по одному; открытый узел не сбивается
 async function ownMore(me,id){
  for(;;){
   if(root!==me||!me.isConnected||!own.data.unread?.some(u=>!u.failed))return;
   let r=null;try{r=await ask("objectMore",{objectId:Number(id)})}catch{}
   if(root!==me||!me.isConnected||!r)return;
   if(r.waiting){own.wait=true;ownLine();await new Promise(ok=>setTimeout(ok,15000));own.wait=false;continue}
   let d=null;try{d=await ask("objectNodes",{objectId:Number(id)})}catch{}
   if(root!==me||!d)return;own.data=d;
   if(query().get("n")){ownLine();continue}
   const y=window.scrollY;ownShow();window.scrollTo(0,y);if(r.done)return}}
 // метизы объекта — из его «Ведомости метизов»: КМД главнее КМ, как там
 async function ownFast(me,id){
  if(!window.irFasteners?.load||window.irAccess&&!irAccess.canView("fasteners"))return;
  try{const a=irFasteners.account(await irFasteners.load(Number(id)));if(root!==me||!me.isConnected||!a?.rows?.length)return;own.fast=a;if(query().get("n"))return;const y=window.scrollY;ownShow();window.scrollTo(0,y)}catch{}}
 const t3=v=>Number(v).toLocaleString("ru-RU",{minimumFractionDigits:3,maximumFractionDigits:3})+" т",mm=v=>v?num(v,0):"—",sum=(l,f)=>l.reduce((a,x)=>a+(Number(f(x))||0),0),plus=l=>l.filter(Boolean).join(" · ");
 // разделы объекта: [ключ, название, есть ли данные, вывод]
 const OWN=[["metal","Металлопрокат",m=>m.metal?.length,ownMetal],["bolts","Метизы",()=>own.fast,ownBolts],["panels","Сэндвич-панели",m=>m.panels,ownPanels],["trims","Фасонные элементы",m=>m.trims?.length,ownTrims],["fills","Окна, двери, ворота",m=>m.fills?.length,ownFills],["ral","Цвета RAL",m=>m.ral?.length,ownRal]];
 const some=(l,f,s)=>s?l.filter(x=>hit(norm(f(x)),s)):l,none='<p class="hb-empty">Ничего не найдено</p>';
 function ownMetal(main,s,m){
  const html=m.metal.map(v=>{const g=v.groups.map(g=>({...g,rows:some(g.rows,r=>r.key+" "+r.steel+" "+g.name,s)})).filter(g=>g.rows.length);if(!g.length)return"";
   return`<h2 class="hb-g">${esc(v.volume)} — ${t3(v.total_t)}<small>спецификация, ${esc(v.sheet)}</small></h2>${v.note?`<p class="hb-note">${esc(v.note)}</p>`:""}`+table(["Профиль","сталь","масса"],g.flatMap(x=>x.rows.map(r=>[`<b>${esc(r.key)}</b>`,esc(r.steel),t3(r.t)])))}).join("");main.innerHTML+=html||none}
 function ownBolts(main,s){
  const a=own.fast,l=some(a.rows,r=>r.text+" "+(r.standard||""),s);
  main.innerHTML+=`<h2 class="hb-g">${num(a.totals.total,0)} шт. · ${num(a.totals.total_kg,1)} кг<small><a href="#/objects/object/${oid}/fasteners">Ведомость метизов →</a></small></h2>`+(l.length?table(["Метиз","ГОСТ","шт.","кг"],l.map(r=>[`<b>${esc(r.text)}</b>`,esc(r.standard),num(r.total,0),num(r.total_kg,1)])):none)}
 function ownPanels(main,s,m){
  const p=m.panels,l=some(p.rows,r=>[r.pos,r.name,r.thickness_mm,"ral "+r.ral,r.table].join(" "),s),by=new Map();for(const r of l){if(!by.has(r.table))by.set(r.table,[]);by.get(r.table).push(r)}
  const t=p.totals;main.innerHTML+=(t.length?`<h2 class="hb-g">Всего ${num(sum(t,x=>x.m2),2)} м² · ${t3(sum(t,x=>x.kg)/1000)} · ${num(sum(t,x=>x.count),0)} шт.<small>по итогам спецификаций АР</small></h2>`:"")+([...by].map(([n,rows])=>{const x=t.filter(y=>y.table===n);
   return`<h2 class="hb-g">${esc(n||"Сэндвич-панели")}${x.length===1?`<small>${num(x[0].m2)} м² · ${t3(x[0].kg/1000)} · ${num(x[0].count,0)} шт.</small>`:""}</h2>`+table(["Марка","панель","толщина","длина","ширина","цвет","шт.","1 шт., м²","1 шт., кг"],rows.map(r=>[`<b>${esc(r.pos)}</b>`,esc(r.name),mm(r.thickness_mm),mm(r.length_mm),mm(r.width_mm),r.ral?"RAL "+esc(r.ral):"—",num(r.count,0),num(r.area_m2),num(r.mass_kg)]))}).join("")||none)}
 function ownTrims(main,s,m){
  const l=some(m.trims,r=>[r.pos,r.name,r.sheet].join(" "),s),by=new Map();for(const r of l){const k=plus([r.tab,r.sheet]);if(!by.has(k))by.set(k,[]);by.get(k).push(r)}
  main.innerHTML+=[...by].map(([k,rows])=>`<h2 class="hb-g">${esc(k)}</h2>`+table(["Поз.","элемент","лист","длина, мм","количество"],rows.map(r=>[`<b>${esc(r.pos)}</b>`,esc(r.name),r.sheet_t_mm?num(r.sheet_t_mm)+"×"+num(r.sheet_w_mm,0):"—",mm(r.length_mm),num(r.count)+" "+esc(r.unit==="м3"?"м³":r.unit==="шт"?"шт.":r.unit)]))).join("")||none}
 function ownFills(main,s,m){
  const K={window:"Окна и витражи",door:"Двери",gate:"Ворота"},l=some(m.fills,r=>[r.pos,r.name,r.title,K[r.kind]].join(" "),s);
  main.innerHTML+=Object.keys(K).map(k=>{const rows=l.filter(r=>r.kind===k);return rows.length?`<h2 class="hb-g">${K[k]}</h2>`+table(["Марка","ширина × высота, мм","что это","шт."],rows.map(r=>[`<b>${esc(r.pos)}</b>`,num(r.width_mm,0)+" × "+num(r.height_mm,0),esc(r.title||(/[a-zа-я]{2}/i.test(r.name)?r.name:"размер проёма")),r.count?num(r.count,0):"—"])):""}).join("")||none}
 async function ownRal(main,s,m){
  const all=await load("ral").catch(()=>[]),l=some(m.ral.map(r=>({hex:"#ccc",name:"",...all.find(x=>x.code===r.code),...r})),r=>[r.code,r.name,...r.where].join(" "),s);
  main.innerHTML+=l.length?`<div class="hb-ral own">${l.map(r=>`<span><i style="background:${esc(r.hex)}"></i><b>${esc(r.code)}</b><small>${esc(r.name)}</small><p>${r.where.map(esc).join("<br>")}</p></span>`).join("")}</div>`:none}
 function ownLine(){
  const u=own.data.unread||[],now=u.filter(x=>!x.failed).map(x=>x.name),bad=u.filter(x=>x.failed).map(x=>x.name);
  const t=[now.length?(own.wait?"После анализа чертежей прочитаю: ":"Читаю чертежи: ")+now.join(", "):"",bad.length?"Не прочитались: "+bad.join(", "):""].filter(Boolean).join(" · ");
  let el=root.querySelector(".hb-reading");if(!t)return el?.remove();
  if(!el){el=document.createElement("p");el.className="hb-reading";root.querySelector(".hb-head").after(el)}el.textContent=t}
 function ownShow(){
  ownLine();
  const main=root.querySelector(".hb-main"),tabs=own.data.tabs,s=norm(own.search),q=query(),all=tabs.flatMap(t=>t.sheets.flatMap(h=>h.nodes.map(n=>({t,h,n}))));
  document.documentElement.classList.remove("hb-full");
  const m=own.data.materials||{},secs=OWN.filter(x=>x[2](m)),sec=!q.get("n")&&secs.find(x=>x[0]===q.get("s"));
  const top=secs.length?`<nav class="hb-secs"><a class="${sec?"":"on"}" href="${ownHref("")}">Узлы</a>${secs.map(x=>`<a class="${x===sec?"on":""}" href="${ownHref("s="+x[0])}">${x[1]}</a>`).join("")}</nav>`:"";
  if(sec){main.className="hb-main";main.innerHTML=top;return sec[3](main,s,m)}
  if(!all.length){main.innerHTML=top+`<p class="hb-empty">${own.data.unread?.some(u=>!u.failed)?"Узлы появятся, когда чертежи прочитаются.":own.data.analysis?"В прочитанных чертежах узлов не найдено.":"Чертежи объекта ещё не прочитаны. Загрузите КМ, КМД или АР в «ИИ-распознавание» и нажмите «Анализ» — узлы появятся здесь."}</p>`;return}
  const at=q.get("n")&&all.find(x=>x.n.id===q.get("n"));if(at)return ownView(main,at,all);
  if(tabs.some(t=>t.name===q.get("f")))own.tab=q.get("f");
  const tab=tabs.find(t=>t.name===own.tab)||tabs[0],find=x=>said(norm(x.n.x+" "+x.h.name+" "+x.t.name),s)&&(!/^(узел|разрез) \S+$/.test(s)||norm(x.n.title)===s);
  const rows=all.filter(x=>s?find(x):x.t===tab),by=new Map();for(const x of rows){if(!by.has(x.h))by.set(x.h,[]);by.get(x.h).push(x)}
  main.className="hb-main";
  main.innerHTML=top+`<div class="hb-chips">${tabs.map(t=>`<a class="${!s&&t===tab?"on":""}" href="${ownHref("f="+encodeURIComponent(t.name))}">${esc(t.name)} <em>${t.sheets.reduce((a,h)=>a+h.nodes.length,0)}</em></a>`).join("")}</div>`+(rows.length?[...by].map(([h,l])=>`<h2 class="hb-g">${s?esc(l[0].t.name)+" · ":""}${esc(sheetName(h))}</h2><div class="hb-grid">${l.map(x=>`<a class="hb-tile" href="${ownHref("n="+x.n.id)}"><span class="hb-pic sheet cut" data-cut="${x.n.id}"></span><b>${esc(x.n.title)}</b><small>${esc(x.n.note)}</small></a>`).join("")}</div>`).join(""):'<p class="hb-empty">Ничего не найдено</p>');
  main.querySelectorAll(".hb-chips a").forEach(a=>a.onclick=()=>{own.search="";root.querySelector(".hb-search").value="";if(a.getAttribute("href")===location.hash)ownShow()});
  const io=new IntersectionObserver(l=>{for(const e of l){const el=e.target;clearTimeout(el._w);if(!e.isIntersecting)continue;
   // быстро пролистанная плитка лист не рисует
   el._w=setTimeout(()=>{io.unobserve(el);cut(el.dataset.cut,{thumb:true}).then(u=>{el.innerHTML=`<img src="${u}" alt="">`}).catch(()=>{el.textContent="лист не открылся"})},150)}},{rootMargin:"200px"});
  // назад — к той же плитке
  if(own.back)main.querySelector(`[data-cut="${own.back}"]`)?.scrollIntoView({block:"center"});own.back="";
  main.querySelectorAll("[data-cut]").forEach(x=>io.observe(x))}
 function ownView(main,x,all){
  own.back=x.n.id;
  const list=all.filter(y=>y.t===x.t),i=list.indexOf(x),go=n=>()=>{const full=!!root.querySelector(".hb-cad.full");history.replaceState(null,"",ownHref("n="+list[n].n.id));ownView(main,list[n],all);if(full)now.full(true)};let now=null;
  own.tab=x.t.name;main.className="hb-main one";
  main.innerHTML=`<div class="hb-crumb"><a href="${ownHref("f="+encodeURIComponent(x.t.name))}">← ${esc(x.t.name)}</a><b>${esc(x.n.title)}</b><span>${esc(sheetName(x.h))}</span><button type="button" class="hb-whole">Весь лист</button></div>${x.n.note?`<p class="hb-note">${esc(x.n.note)}</p>`:""}<div class="hb-view"></div>`;
  let box=main.querySelector(".hb-view");const b=main.querySelector(".hb-whole"),draw=whole=>{const el=document.createElement("div");box.replaceWith(el);box=el;now=cad(el,{image:cut(x.n.id,whole?{whole:true}:{}),prev:i>0?go(i-1):null,next:i<list.length-1?go(i+1):null});b.textContent=whole?"Только узел":"Весь лист";b.onclick=()=>draw(!whole)};
  draw(false)}
 window.addEventListener("hashchange",()=>{if(root?.classList.contains("own")&&root.isConnected&&own.data&&location.hash.split("?")[0]===ownHref(""))ownShow()});

 window.irHandbookPage=async id=>{
  if(id){if(root?.isConnected&&root.classList.contains("own")&&oid===id&&own.data)return;return ownPage(id)}
  if(root&&root.isConnected&&!oid&&cache[""])return show(await load(""));return page()};
})();
