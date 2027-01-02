"use strict";
/*
 * «Месяцы на схеме» — the engineer marks on the 3D scheme himself what is mounted in which month (02.01.2027, on the
 * pictures divided by the program: «не правильно», «ты можешь сделать чтобы я визуально показывало?», «в программе»).
 * The page «График работ» → the button «Месяцы на схеме»: the months over the scheme, a click or a frame gives the members to
 * the chosen month; «Снять» takes them back; what is in no month is named apart. Mounted by the daily reports stays in its
 * month. Kept in object-meta «schedule_stages», field manual (src/schedule-months.js, packMarks) — the pictures of the HTML,
 * the PDF, the Excel and the report are made from the same marks. First opened — with the division by the parts and terms.
 * The steel is one piece of geometry of the program's own model (monthParts of scheme-three-view.js), coloured by a byte of
 * state at each point; what is under the pointer is read from a picture where each member has its own colour.
 */
(()=>{
 const M=()=>window.irScheduleMonths,esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
 const arr=v=>Array.isArray(v)?v:[],axName=n=>String(n).replace(/^[ОO](?=\d)/,"0"),next=k=>{const y=+k.slice(0,4),m=+k.slice(5,7);return m===12?(y+1)+"-01":y+"-"+String(m+1).padStart(2,"0")};
 const CSS=`.m3.m3{width:calc(100vw - 24px);max-width:1900px;height:calc(100vh - 24px);max-height:none;margin:auto;padding:0;overflow:hidden;border-radius:16px;color:#1c2833;font:500 13px/1.35 Inter,'Segoe UI',Arial,sans-serif}
.m3.m3[open]{display:grid;grid-template:56px minmax(0,1fr)/236px minmax(0,1fr)}
.m3.m3 button{box-sizing:border-box;width:auto;min-width:0;min-height:0;height:32px;margin:0;padding:0 12px;border:0;border-radius:8px;background:transparent;box-shadow:none;color:#3c4a57;font:600 13px/1 Inter,'Segoe UI',Arial,sans-serif;letter-spacing:0;white-space:nowrap;cursor:pointer;transition:background .12s,color .12s}
.m3.m3 button:hover{background:#eef2f6}.m3.m3 button:focus-visible{outline:2px solid #1769e0;outline-offset:1px}.m3.m3 button:disabled{opacity:.4;cursor:default;background:transparent}
.m3-head{grid-column:1/-1;display:flex;align-items:center;gap:16px;padding:0 12px 0 18px;border-bottom:1px solid #e3e9ee;background:#fff}
.m3.m3 .m3-head h2{margin:0;font:700 16px/1.2 Inter,'Segoe UI',Arial,sans-serif;white-space:nowrap}
.m3-secs{display:flex;align-items:center;gap:8px;color:#6b7885;white-space:nowrap}
.m3-seg{display:inline-flex;gap:2px;padding:3px;border-radius:10px;background:#eef2f6}
.m3.m3 .m3-seg button{height:28px;padding:0 13px;border-radius:7px}.m3.m3 .m3-seg button:hover{background:#dfe6ec}
.m3.m3 .m3-seg button.on{background:#1769e0;color:#fff}.m3.m3 .m3-seg button:disabled{background:transparent}
.m3-gap{flex:1}.m3.m3 .m3-save{height:36px;padding:0 20px;background:#1769e0;color:#fff}.m3.m3 .m3-save:hover{background:#1259c2}.m3.m3 .m3-save:disabled{background:#e3e9ee;color:#8a97a3;opacity:1}
.m3.m3 .m3-x{width:36px;height:36px;padding:0;font-size:20px;font-weight:400;color:#6b7885}
.m3-side{display:flex;flex-direction:column;min-height:0;border-right:1px solid #e3e9ee;background:#fff}
.m3-months{flex:1;min-height:0;overflow-y:auto;padding:10px;display:flex;flex-direction:column;gap:2px}
.m3.m3 .m3-months button{flex:none;display:grid;grid-template-columns:10px 1fr;gap:3px 10px;align-items:center;width:100%;height:auto;min-height:46px;padding:7px 10px;text-align:left;border-radius:10px;font-size:13.5px;line-height:1.25}
.m3-months button>i{width:10px;height:10px;border-radius:3px}.m3-months small{grid-column:2;font-weight:500;font-size:12px;line-height:1.3;color:#6b7885;white-space:normal;font-variant-numeric:tabular-nums}
.m3.m3 .m3-months button.on{background:#fdf0e6;color:#b04f06}.m3-months button.on small{color:#b04f06}
.m3.m3 .m3-months button.m3-more{display:block;min-height:34px;padding:0 10px 0 30px;color:#1769e0;font-size:13px}
.m3-none{margin:0 10px 10px;padding:9px 12px;border-radius:10px;background:#f3f6f8;color:#566573;font-size:12px;line-height:1.4}.m3-none b{display:block;color:#1c2833;font-size:13px;font-variant-numeric:tabular-nums}.m3-none.bad{background:#fdeeec}.m3-none.bad b{color:#c0392b}
.m3-more2{display:flex;flex-direction:column;padding:6px 10px 10px;border-top:1px solid #e3e9ee}.m3.m3 .m3-more2 button{text-align:left;padding:0 10px}
.m3-v{position:relative;min-width:0;min-height:0;background:#fff;overflow:hidden;touch-action:none;user-select:none}.m3-v canvas{display:block}.m3-v.fr{cursor:crosshair}
.m3-bar{position:absolute;z-index:3;left:12px;right:12px;top:12px;display:flex;flex-wrap:wrap;gap:8px;pointer-events:none}.m3-bar>*{pointer-events:auto;background:#fff!important;box-shadow:0 1px 2px rgba(20,35,50,.1),0 4px 14px rgba(20,35,50,.1)}
.m3.m3 .m3-bar .m3-seg button.on[data-off="1"]{background:#c0392b}
.m3-key{position:absolute;z-index:2;left:12px;bottom:10px;display:flex;flex-wrap:wrap;gap:4px 14px;padding:5px 10px;border-radius:8px;background:rgba(255,255,255,.9);font-size:12px;color:#566573;pointer-events:none}.m3-key i{display:inline-block;width:10px;height:10px;border-radius:3px;margin-right:6px}
.m3-say{position:absolute;z-index:4;left:50%;bottom:44px;transform:translateX(-50%);max-width:80%;padding:9px 16px;border-radius:10px;background:#1c2833;color:#fff;font-weight:600;pointer-events:none}.m3-say:empty{display:none}.m3-say.bad{background:#c0392b}
.m3-ax{position:absolute;left:0;top:0;min-width:22px;height:22px;margin:-11px 0 0 -11px;padding:0 4px;box-sizing:border-box;border:1px solid #9aa6b1;border-radius:11px;background:#fff;color:#26323d;font:700 11px/20px Inter,'Segoe UI',sans-serif;text-align:center;pointer-events:none}
.m3-fr{position:absolute;border:1.5px solid #1769e0;background:rgba(23,105,224,.1);pointer-events:none}.m3-fr.x{border-style:dashed;border-color:#159b65;background:rgba(21,155,101,.1)}
.m3-tip{position:absolute;z-index:5;max-width:300px;padding:8px 11px;border-radius:9px;background:#1c2833;color:#fff;font-size:12px;line-height:1.4;pointer-events:none;white-space:pre-line}
.m3-wait{position:absolute;z-index:6;inset:0;display:grid;place-content:center;justify-items:center;gap:14px;text-align:center;font-weight:600;padding:20px;background:#fff}.m3-wait i{display:block;width:240px;height:5px;border-radius:3px;background:#e3e9ee;overflow:hidden}.m3-wait i b{display:block;height:100%;width:0;border-radius:3px;background:#1769e0;transition:width .3s}`;

 // ── the scheme in its own small 3D: pick under the pointer, members in a frame, the states
 function view(box,P,on){
  const T=window.THREE,n=P.pos.length/3,st=new Uint8Array(n*4),num=new Map(),names=[""],by=new Map();
  P.ids.forEach((id,i)=>{if(!num.has(id)){num.set(id,names.length);names.push(id);by.set(id,[])}const k=num.get(id),[a,b]=P.spans[i];by.get(id).push(P.spans[i]);for(let q=a;q<b;q++){st[q*4]=k&255;st[q*4+1]=k>>8&255;st[q*4+2]=k>>16&255}});
  const g=new T.BufferGeometry(),sa=new T.BufferAttribute(st,4,true);g.setAttribute("position",new T.BufferAttribute(P.pos,3));g.setAttribute("st",sa);g.setIndex(new T.BufferAttribute(P.idx,1));g.computeBoundingBox();
  // state: 0 — not marked, 1 — the chosen month, 2 — before it, 3 — after it, 4 — not of these works; pale ones are drawn first, the rest over them
  const mat=pick=>new T.ShaderMaterial({side:T.DoubleSide,uniforms:{pass:{value:0},hot:{value:0}},
   vertexShader:"attribute vec4 st;varying vec3 vId;varying float vS;varying vec3 vP;void main(){vId=st.xyz;vS=floor(st.w*255.+.5);vec4 p=modelViewMatrix*vec4(position,1.);vP=p.xyz;gl_Position=projectionMatrix*p;}",
   fragmentShader:"uniform float pass;uniform float hot;varying vec3 vId;varying float vS;varying vec3 vP;void main(){bool pale=vS<.5||vS>2.5;if((pass<.5)!=pale)discard;"+(pick?"if(vS>3.5)discard;gl_FragColor=vec4(vId,1.);}":"vec3 N=normalize(cross(dFdx(vP),dFdy(vP)));float l=.62+.38*abs(dot(N,normalize(vec3(.35,.6,.75))));vec3 c=vS<.5?vec3(.80,.85,.89):vS<1.5?vec3(.86,.40,.05):vS<2.5?vec3(.46,.52,.58):vS<3.5?vec3(.74,.82,.90):vec3(.92,.94,.95);float id=floor(vId.x*255.+.5)+256.*floor(vId.y*255.+.5)+65536.*floor(vId.z*255.+.5);if(hot>.5&&abs(id-hot)<.5)c=vec3(.09,.41,.88);gl_FragColor=vec4(c*l,1.);}")});
  const mDraw=mat(false),mPick=mat(true),mesh=new T.Mesh(g,mDraw);mesh.frustumCulled=false;
  const sc=new T.Scene();sc.add(mesh);const lg=new T.BufferGeometry(),lp=[];P.axes.forEach(a=>lp.push(...a.a,...a.b));lg.setAttribute("position",new T.Float32BufferAttribute(lp,3));const lm=new T.LineBasicMaterial({color:0xdde3e8,toneMapped:false}),lines=new T.LineSegments(lg,lm),ls=new T.Scene();ls.add(lines);
  const r=new T.WebGLRenderer({antialias:true,powerPreference:"high-performance"});r.setPixelRatio(Math.min(2,window.devicePixelRatio||1));r.setClearColor(0xffffff,1);r.autoClear=false;box.appendChild(r.domElement);
  const cam=new T.PerspectiveCamera(26,1,.5,2000),ctl=new T.OrbitControls(cam,r.domElement),c0=g.boundingBox.getCenter(new T.Vector3()),size=g.boundingBox.getSize(new T.Vector3()).length();
  ctl.target.copy(c0);cam.position.copy(c0).addScaledVector(new T.Vector3(...P.dir),size*1.75);ctl.enableDamping=false;ctl.minDistance=1;ctl.maxDistance=size*5;if("zoomToCursor"in ctl)ctl.zoomToCursor=true;ctl.update();
  const tags=P.axes.map(a=>{const d=document.createElement("div");d.className="m3-ax";d.textContent=axName(a.name);box.appendChild(d);return{d,p:new T.Vector3(...a.a),main:!/\//.test(a.name)}}).sort((a,b)=>b.main-a.main);
  const rt=new T.WebGLRenderTarget(1,1),v=new T.Vector3();let W=1,H=1,raf=0,dead=false;
  const two=m=>{mesh.material=m;m.uniforms.pass.value=0;r.render(sc,cam);r.clearDepth();m.uniforms.pass.value=1;r.render(sc,cam)};
  const scr=p=>{v.set(p[0],p[1],p[2]).project(cam);return[(v.x*.5+.5)*W,(-v.y*.5+.5)*H,v.z]};
  const draw=()=>{raf=0;if(dead)return;r.setRenderTarget(null);r.clear();r.render(ls,cam);r.clearDepth();two(mDraw);
   const taken=[];tags.forEach(t=>{const q=scr(t.p.toArray()),ok=q[2]<1&&!taken.some(z=>Math.hypot(z[0]-q[0],z[1]-q[1])<25);t.d.style.display=ok?"":"none";if(ok){taken.push(q);t.d.style.transform="translate("+q[0].toFixed(1)+"px,"+q[1].toFixed(1)+"px)"}})};
  const ask=()=>{if(!raf&&!dead)raf=requestAnimationFrame(draw)};ctl.addEventListener("change",ask);
  const size0=()=>{W=Math.max(1,box.clientWidth);H=Math.max(1,box.clientHeight);r.setSize(W,H);cam.aspect=W/H;cam.updateProjectionMatrix();ask()},ro=new ResizeObserver(size0);ro.observe(box);size0();
  const pick=(x,y)=>{cam.setViewOffset(W,H,x,y,1,1);r.setRenderTarget(rt);r.setClearColor(0,0);r.clear();const b=new Uint8Array(4);try{two(mPick);r.readRenderTargetPixels(rt,0,0,1,1,b)}finally{r.setRenderTarget(null);r.setClearColor(0xffffff,1);cam.clearViewOffset()}return names[b[0]+256*b[1]+65536*b[2]]||""};
  // whole:true — both ends inside the frame (drawn to the right), else what it crosses too (drawn to the left), as in AutoCAD
  const inFrame=(x0,y0,x1,y1,whole)=>{const out=[],ins=p=>p[0]>=x0&&p[0]<=x1&&p[1]>=y0&&p[1]<=y1,cut=(p,q)=>{let a=0,b=1;const dx=q[0]-p[0],dy=q[1]-p[1];for(const[s,d]of[[-dx,p[0]-x0],[dx,x1-p[0]],[-dy,p[1]-y0],[dy,y1-p[1]]]){if(s===0){if(d<0)return false;continue}const t=d/s;if(s<0){if(t>b)return false;if(t>a)a=t}else{if(t<a)return false;if(t<b)b=t}}return true};
   for(const id of by.keys()){const e=P.ends[id],p=scr(e[0]),q=scr(e[1]);if(p[2]>=1||q[2]>=1)continue;if(whole?ins(p)&&ins(q):cut(p,q))out.push(id)}return out};
  const el=r.domElement;let dn=null,fr=null,last=0;const pt=e=>{const b=el.getBoundingClientRect();return[e.clientX-b.left,e.clientY-b.top]};
  const framing=f=>{ctl.mouseButtons={LEFT:f?null:T.MOUSE.ROTATE,MIDDLE:T.MOUSE.PAN,RIGHT:f?T.MOUSE.ROTATE:T.MOUSE.PAN};box.classList.toggle("fr",f);api.frame=f};
  const hot=id=>{const k=id?num.get(id)||0:0;if(mDraw.uniforms.hot.value!==k){mDraw.uniforms.hot.value=k;ask()}};
  el.addEventListener("pointerdown",e=>{dn=[...pt(e),e.button];if(api.frame&&e.button===0){fr=document.createElement("div");fr.className="m3-fr";box.appendChild(fr);el.setPointerCapture(e.pointerId)}on.tip(null)});
  el.addEventListener("pointermove",e=>{const p=pt(e);if(fr){const a=dn;fr.classList.toggle("x",p[0]<a[0]);Object.assign(fr.style,{left:Math.min(a[0],p[0])+"px",top:Math.min(a[1],p[1])+"px",width:Math.abs(p[0]-a[0])+"px",height:Math.abs(p[1]-a[1])+"px"});return}
   if(e.buttons||e.pointerType==="touch"||Date.now()-last<70)return;last=Date.now();const id=pick(...p);hot(id);on.tip(id,p)});
  el.addEventListener("pointerup",e=>{const p=pt(e),a=dn;dn=null;if(fr){fr.remove();fr=null}if(!a||a[2]!==0)return;if(Math.hypot(p[0]-a[0],p[1]-a[1])<5){const id=pick(...p);if(id)on.click(id)}else if(api.frame)on.frame(inFrame(Math.min(a[0],p[0]),Math.min(a[1],p[1]),Math.max(a[0],p[0]),Math.max(a[1],p[1]),p[0]>=a[0]))});
  el.addEventListener("pointercancel",()=>{dn=null;if(fr){fr.remove();fr=null}});el.addEventListener("pointerleave",()=>{hot("");on.tip(null)});
  const api={frame:false,framing,has:id=>by.has(id),scr:id=>P.ends[id].map(scr),pick,
   states(f){by.forEach((l,id)=>{const s=f(id);for(const[a,b]of l){if(st[a*4+3]===s)continue;for(let q=a;q<b;q++)st[q*4+3]=s}});sa.needsUpdate=true;ask()},
   dispose(){dead=true;if(raf)cancelAnimationFrame(raf);ro.disconnect();ctl.dispose();g.dispose();lg.dispose();lm.dispose();mDraw.dispose();mPick.dispose();rt.dispose();r.dispose();r.forceContextLoss?.();el.remove();tags.forEach(t=>t.d.remove())}};
  framing(false);return api
 }

 // the parts of several sections as one; each model may have its own beginning of coordinates — put together by the first axis
 function join(l){
  if(l.length<2)return l[0];const A=l[0],pos=new Float32Array(l.reduce((a,p)=>a+p.pos.length,0)),idx=new Uint32Array(l.reduce((a,p)=>a+p.idx.length,0)),out={pos,idx,ids:[],spans:[],ends:{},axes:A.axes,dir:A.dir};let v=0,n=0;
  for(const p of l){
   const b=p.axes.find(x=>x.name===A.axes[0]?.name&&x.x===A.axes[0].x),d=b?A.axes[0].a.map((c,i)=>c-b.a[i]):[0,0,0],mv=e=>[e[0]+d[0],e[1]+d[1],e[2]+d[2]],base=v/3;
   if(d.some(c=>Math.abs(c)>1e-6))for(let i=0;i<p.pos.length;i++)pos[v+i]=p.pos[i]+d[i%3];else pos.set(p.pos,v);
   for(let i=0;i<p.idx.length;i++)idx[n+i]=p.idx[i]+base;p.ids.forEach((id,i)=>{out.ids.push(id);out.spans.push([p.spans[i][0]+base,p.spans[i][1]+base])});
   for(const id in p.ends)out.ends[id]=[mv(p.ends[id][0]),mv(p.ends[id][1])];v+=p.pos.length;n+=p.idx.length}
  return out
 }

 /* ctx as in irScheduleMonths.prepare(), and today, canEdit */
 async function open(ctx){
  if(!document.getElementById("m3Css")){const s=document.createElement("style");s.id="m3Css";s.textContent=CSS;document.head.appendChild(s)}
  const S=M(),dlg=document.createElement("dialog");dlg.className="schedule-dialog m3";
  const seg=(name,l)=>'<div class="m3-seg" role="group" aria-label="'+name+'">'+l.map(x=>'<button type="button" '+x[0]+' title="'+esc(x[2])+'">'+x[1]+'</button>').join("")+'</div>';
  dlg.innerHTML='<div class="m3-head"><h2>Месяцы на схеме</h2><div class="m3-secs"><span>Показывать</span><div class="m3-seg" data-steel><button type="button" disabled>КМ</button><button type="button" disabled>КМД</button></div><div class="m3-seg" data-ar><button type="button" disabled>АР</button></div></div><span class="m3-gap"></span>'+(ctx.canEdit?'<button type="button" data-undo disabled title="Ctrl+Z">↶ Отменить</button><button type="button" class="m3-save" data-save disabled>Сохранить</button>':"")+'<button type="button" class="m3-x" data-x aria-label="Закрыть" title="Закрыть">×</button></div>'+
   '<aside class="m3-side"><div class="m3-months"></div><div class="m3-none" hidden></div>'+(ctx.canEdit?'<div class="m3-more2"><button type="button" data-auto title="Разделить программой по осям и срокам">По осям и срокам…</button><button type="button" data-clear title="Снять все отметки, кроме смонтированного">Очистить всё</button></div>':"")+'</aside>'+
   '<div class="m3-v">'+(ctx.canEdit?'<div class="m3-bar">'+seg("Действие",[['data-off="0"',"Отметить","Отнести к выбранному месяцу"],['data-off="1"',"Снять","Снять отметку месяца"]])+seg("Способ",[['data-frame="0"',"Щелчком","По одному элементу. Поворот — левой кнопкой"],['data-frame="1"',"Рамкой","Слева направо — что целиком внутри, справа налево — и что задето. Поворот — правой кнопкой"]])+'<div class="m3-seg" role="group" aria-label="Что отмечать" data-kinds></div></div>':"")+
   '<div class="m3-key"><span><i style="background:#db660d"></i>выбранный месяц</span><span><i style="background:#758594"></i>раньше</span><span><i style="background:#bdd1e6"></i>позже</span><span><i style="background:#dde5eb"></i>не отмечено</span></div><div class="m3-say" role="status"></div><div class="m3-wait"><span></span><i><b></b></i></div></div>';
  document.body.appendChild(dlg);const $=q=>dlg.querySelector(q),box=$(".m3-v"),wait=$(".m3-wait"),say=(t,bad)=>{const s=$(".m3-say");clearTimeout(say.t);s.textContent=t||"";s.classList.toggle("bad",Boolean(bad));if(t&&!bad)say.t=setTimeout(()=>{s.textContent=""},3500)},waiting=t=>{wait.firstChild.textContent=t;const q=/(\d+) %/.exec(t),bar=wait.querySelector("i");bar.style.visibility=q?"":"hidden";if(q)bar.firstChild.style.width=q[1]+"%"};
  let V=null,dirty=false,tip=null;
  const close=async()=>{if(dirty&&typeof window.irConfirm==="function"&&!await window.irConfirm("Отметки не сохранены. Закрыть без сохранения?"))return;try{V?.dispose()}catch{}try{dlg.close()}catch{}dlg.remove()};
  $("[data-x]").onclick=close;dlg.addEventListener("cancel",e=>{e.preventDefault();close()});dlg.showModal();
  let over=null,L=null,list=[],mine=new Map(),byId=new Map(),undo=[],now=S.mKey(ctx.today),off=false,kind="",lo=now,hi=now,busy=false;
  const own=new Set(),parts0=new Map();
  // the scheme of the chosen sections: read, built, shown with its months
  const load=async()=>{
   busy=true;if(!wait.isConnected)box.appendChild(wait);waiting("Читаю монтажную схему…");
   try{
    const P=await S.prepare({...ctx,data:L?.P.D},null,over),q=S.months(P,ctx.today),layers=[...new Set(q.list.map(m=>m.layer))].sort(),got=[];
    // each section is built once and kept while the window is open: a switch back is at once, steel with the АР — two quick builds
    for(const[i,k]of layers.entries()){let one=parts0.get(k);if(!one){one=await S.withModel(P.D,new Set([k]),t=>waiting((layers.length>1?k+" ("+(i+1)+" из "+layers.length+"). ":"")+t+"…"),async X=>X.monthParts({from:P.from}));if(!one||!one.ids.length)throw Error("3D-схема пустая: "+k);parts0.set(k,one)}if(!dlg.isConnected)return;got.push(one)}
    const parts=join(got);
    if(!dlg.isConnected)return;try{V?.dispose()}catch{}wait.remove();
    if(!over)Object.keys(P.kept||{}).forEach(k=>own.add(k));over={show:P.show,manual:{...(P.kept||{})}};L={P,works:q.works};list=q.list;byId=new Map(list.map(m=>[m.id,m]));undo=[];
    mine=new Map();q.R.months.forEach(m=>m.ids.forEach(id=>mine.set(id,m.key)));lo=first();hi=lastM();if(now<lo)now=lo;if(now>hi)now=hi;
    const fr=V&&V.frame;V=view(box,parts,{click:id=>give([id],true),frame:ids=>give(ids,false),tip:showTip});if(fr)V.framing(true);paint();dlg.__m3={V,mine:()=>mine,list:()=>list,P}
   }catch(e){if(dlg.isConnected){waiting("Не получилось: "+String(e&&e.message||e));if(!wait.isConnected)box.appendChild(wait)}}finally{busy=false}};
  const keep=()=>{for(const k of new Set(list.map(m=>m.layer)))if(own.has(k))over.manual[k]=S.packMarks(list.filter(m=>m.layer===k),mine)};
  const secs=()=>{
   const btn=(k,t)=>{const has=L.P.secs.includes(k),on=L.P.show.includes(k);return'<button type="button" data-sec="'+esc(k)+'"'+(on?' class="on"':"")+' aria-pressed="'+on+'"'+(has?"":" disabled")+' title="'+(has?t:"На монтажной схеме этого раздела нет")+'">'+esc(k)+'</button>'};
   $("[data-steel]").innerHTML=btn("КМ","Металл по КМ — на схеме, в графике и выгрузках")+btn("КМД","Металл по КМД — на схеме, в графике и выгрузках");$("[data-ar]").innerHTML=btn("АР","Панели, фасонки, окна, ворота — отдельно или вместе с металлом");
   dlg.querySelectorAll("[data-sec]").forEach(b=>b.onclick=async()=>{if(busy)return;const k=b.dataset.sec;let w=L.P.show.slice();
    // the КМ and the КМД are one and the same steel: one of the two
    if(w.includes(k)){if(w.length===1){say("Должен быть выбран хотя бы один раздел");return}w=w.filter(x=>x!==k)}else{if(k==="КМ"||k==="КМД")w=w.filter(x=>x!=="КМ"&&x!=="КМД");w.push(k)}
    keep();over={...over,show:w};dirty=true;await load()});
   const box2=$("[data-kinds]");if(box2){const have=new Set(list.map(m=>m.kind)),l=[["","Всё"],["frame","Каркас"],["fahwerk","Фахверк"],["outer","Лестницы, площадки"],["panel","Панели, окна"]].filter(x=>!x[0]||have.has(x[0]));if(kind&&!have.has(kind))kind="";box2.hidden=l.length<3;box2.style.display=l.length<3?"none":"";
    box2.innerHTML=l.map(x=>'<button type="button" data-kind="'+x[0]+'"'+(x[0]===kind?' class="on"':"")+'>'+x[1]+'</button>').join("");box2.querySelectorAll("button").forEach(b=>b.onclick=()=>{kind=b.dataset.kind;secs()})}
   dlg.querySelectorAll("[data-off]").forEach(b=>b.classList.toggle("on",(b.dataset.off==="1")===off));dlg.querySelectorAll("[data-frame]").forEach(b=>b.classList.toggle("on",(b.dataset.frame==="1")===Boolean(V&&V.frame)))};
  const first=()=>{const k=[...mine.values(),S.mKey(Math.min(...L.works.map(r=>r.start)))].sort()[0];return k},lastM=()=>[...mine.values(),S.mKey(Math.max(ctx.today,...L.works.map(r=>r.end)))].sort().pop();
  function showTip(id,p){if(tip){tip.remove();tip=null}const m=id&&byId.get(id);if(!m)return;tip=document.createElement("div");tip.className="m3-tip";const k=mine.get(id);tip.textContent=[[m.mark,m.name].filter(Boolean).join(" · "),m.profile,m.t>.0005?S.byText({[m.u]:m.t}):"",m.day!==null?"смонтировано"+(m.day?" "+new Date(m.day).toLocaleDateString("ru-RU",{timeZone:"UTC"}):""):k?S.mName(k):"не отмечено"].filter(Boolean).join("\n");box.appendChild(tip);tip.style.left=Math.min(p[0]+14,box.clientWidth-tip.offsetWidth-4)+"px";tip.style.top=Math.min(p[1]+14,box.clientHeight-tip.offsetHeight-4)+"px"}
  const paint=()=>{
   secs();
   V.states(id=>{if(!byId.has(id))return 4;const k=mine.get(id);return!k?0:k===now?1:k<now?2:3});
   const t=new Map(),none={};let n=0;for(const m of list){const k=mine.get(m.id);let o=none;if(k){o=t.get(k);if(!o)t.set(k,o={})}else n++;o[m.u]=(o[m.u]||0)+m.t}
   const keys=[];for(let k=lo;k<=hi&&keys.length<60;k=next(k))keys.push(k);
   const sc=$(".m3-months"),top=sc.scrollTop;
   sc.innerHTML=keys.map(k=>'<button type="button" data-m="'+k+'"'+(k===now?' class="on" aria-pressed="true"':"")+'><i style="background:'+(k===now?"#db660d":k<now?"#758594":"#bdd1e6")+'"></i><span>'+esc(S.mName(k))+'</span><small>'+esc((Object.values(t.get(k)||{}).some(v=>v>.0005)?S.byText(t.get(k)):"—"))+'</small></button>').join("")+(ctx.canEdit?'<button type="button" class="m3-more" data-more>+ Добавить месяц</button>':"");sc.scrollTop=top;
   dlg.querySelectorAll("[data-m]").forEach(b=>b.onclick=()=>{now=b.dataset.m;say("");paint()});const mo=$("[data-more]");if(mo)mo.onclick=()=>{hi=next(hi);now=hi;paint()};
   const no=$(".m3-none");no.hidden=!list.length;no.classList.toggle("bad",n>0);no.innerHTML=n?'Не отмечено<b>'+esc(S.byText(none))+'</b>элементов: '+n:"Отмечено всё";
   if(ctx.canEdit){$("[data-undo]").disabled=!undo.length;$("[data-save]").disabled=!dirty}
  };
  function give(ids,one){
   if(!ctx.canEdit||busy)return;const step=[];let fixed=0;
   for(const id of ids){const m=byId.get(id);if(!m||kind&&m.kind!==kind)continue;if(m.day!==null){fixed++;continue}const was=mine.get(id);
    // a frame does not take what is already given to an earlier month; a click does; a second click takes the mark off
    let to=off||one&&was===now?undefined:now;if(!one&&!off&&was&&was<now)continue;if(!off&&now<S.mKey(ctx.today))to=was;if(was===to)continue;step.push([id,was]);if(to)mine.set(id,to);else mine.delete(id)}
   if(step.length){step.forEach(([id])=>own.add(byId.get(id).layer));undo.push(step);if(undo.length>100)undo.shift();dirty=true}paint();
   if(!step.length){if(fixed&&one)say("Уже смонтировано по отчёту — месяц не меняется");else if(!off&&now<S.mKey(ctx.today))say("Прошедший месяц — только то, что смонтировано по отчётам")}
  }
  if(ctx.canEdit){
   dlg.querySelectorAll("[data-frame]").forEach(b=>b.onclick=()=>{if(!V)return;V.framing(b.dataset.frame==="1");secs()});dlg.querySelectorAll("[data-off]").forEach(b=>b.onclick=()=>{off=b.dataset.off==="1";if(L)secs()});
   const back=()=>{const s=undo.pop();if(!s)return;s.forEach(([id,k])=>{if(k)mine.set(id,k);else mine.delete(id)});dirty=true;paint()};$("[data-undo]").onclick=back;
   dlg.addEventListener("keydown",e=>{if((e.ctrlKey||e.metaKey)&&e.code==="KeyZ"){e.preventDefault();back()}});
   $("[data-clear]").onclick=()=>{if(busy)return;const s=[];for(const m of list)if(m.day===null&&mine.has(m.id)){s.push([m.id,mine.get(m.id)]);mine.delete(m.id)}if(s.length){s.forEach(([id])=>own.add(byId.get(id).layer));undo.push(s);dirty=true}paint()};
   $("[data-auto]").onclick=async()=>{if(busy)return;if(!await S.openParts({...ctx,data:L.P.D},over))return;own.clear();over=null;dirty=false;await load()};
   $("[data-save]").onclick=async e=>{const b=e.currentTarget;b.disabled=true;try{
    keep();const rec=arr(await ctx.metaApi.list()).find(r=>r.record_type===S.META)||null,d=rec?.data||{},manual={};own.forEach(k=>{if(over.manual[k])manual[k]=over.manual[k]});
    const data={...d,entity_type:S.META,stages:arr(d.stages),show:L.P.show,from:L.P.from,manual},payload={record_type:S.META,title:"Участки монтажа",data};
    if(rec)await ctx.metaApi.update(rec.id,payload);else await ctx.metaApi.create(payload);dirty=false;paint();say("Сохранено")
   }catch(err){say("Не сохранилось: "+String(err&&err.message||err),true);b.disabled=false}}
  }
  await load()
 }
 window.irScheduleMonths3d={open}
})();
