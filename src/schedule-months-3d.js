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
 const CSS=".m3{width:min(1700px,98vw);max-width:98vw;height:96vh;max-height:96vh;padding:0;overflow:hidden}.m3[open]{display:flex;flex-direction:column}.m3-top,.m3-bot{display:flex;flex-wrap:wrap;align-items:center;gap:8px;padding:10px 14px}.m3-top h2{margin:0 6px 0 0;font-size:18px}.m3 button{min-height:36px;margin:0;padding:6px 12px;border:1px solid #d3dde6;border-radius:8px;background:#fff;color:#1c2833;font:600 13px/1.2 inherit;font-family:inherit;cursor:pointer}.m3 button:hover{background:#f2f6f9}.m3 button:disabled{opacity:.5;cursor:default}.m3 button.on{background:#d2600a;border-color:#d2600a;color:#fff}.m3 button.tool.on{background:#1769e0;border-color:#1769e0}.m3 button.primary{background:#1769e0;border-color:#1769e0;color:#fff}.m3-months{display:flex;flex-wrap:wrap;gap:6px;padding:0 14px 10px}.m3-months button{display:flex;flex-direction:column;gap:2px;align-items:flex-start}.m3-months small{font-weight:500;font-size:12px;font-variant-numeric:tabular-nums}.m3 select{width:auto;min-height:36px;margin:0;padding:4px 8px;font-size:13px}.m3-v{position:relative;flex:1;min-height:0;background:#fff;border-block:1px solid #dce5eb;overflow:hidden;touch-action:none;user-select:none}.m3-v canvas{display:block}.m3-v.fr{cursor:crosshair}.m3-ax{position:absolute;left:0;top:0;min-width:22px;height:22px;margin:-11px 0 0 -11px;padding:0 4px;box-sizing:border-box;border:1px solid #7b8894;border-radius:11px;background:#fff;color:#26323d;font:700 11px/20px Inter,'Segoe UI',sans-serif;text-align:center;pointer-events:none}.m3-fr{position:absolute;border:1.5px solid #1769e0;background:rgba(23,105,224,.1);pointer-events:none}.m3-fr.x{border-style:dashed;border-color:#159b65;background:rgba(21,155,101,.1)}.m3-tip{position:absolute;max-width:320px;padding:5px 9px;border-radius:7px;background:#1c2833;color:#fff;font-size:12px;line-height:1.35;pointer-events:none;white-space:pre-line}.m3-wait{position:absolute;inset:0;display:grid;place-items:center;text-align:center;font-weight:600;padding:20px;background:#fff}.m3-key{display:flex;flex-wrap:wrap;gap:4px 14px;font-size:12px;color:#566573}.m3-key i{display:inline-block;width:11px;height:11px;border-radius:3px;margin-right:5px;vertical-align:-1px}.m3-say{font-size:13px;font-weight:600}.m3-say.bad{color:#c0392b}.m3-gap{flex:1}.m3-secs{display:inline-flex;gap:4px;margin-right:8px}";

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

 /* ctx as in irScheduleMonths.prepare(), and today, canEdit */
 async function open(ctx){
  if(!document.getElementById("m3Css")){const s=document.createElement("style");s.id="m3Css";s.textContent=CSS;document.head.appendChild(s)}
  const S=M(),dlg=document.createElement("dialog");dlg.className="schedule-dialog m3";
  dlg.innerHTML='<div class="m3-top"><h2>Месяцы на схеме</h2><span class="m3-secs"></span>'+(ctx.canEdit?'<button type="button" class="tool" data-frame title="Обвести рамкой: слева направо — что целиком внутри, справа налево — и что задето. Поворот — правой кнопкой">▭ Рамка</button><button type="button" class="tool" data-off title="Щелчок и рамка снимают отметку">Снять</button><select data-kind title="Что отмечать рамкой и щелчком"><option value="">Всё</option><option value="frame">Каркас</option><option value="fahwerk">Фахверк</option><option value="outer">Лестницы, площадки, ограждения</option><option value="panel">Панели, фасонки, окна, ворота</option></select><button type="button" data-undo disabled>↶ Отменить</button><button type="button" data-clear>Очистить всё</button><button type="button" data-auto title="Разделить программой по осям и срокам">По осям и срокам…</button>':"")+'<span class="m3-gap"></span><button type="button" data-x aria-label="Закрыть">×</button></div><div class="m3-months"></div><div class="m3-v"><div class="m3-wait">Читаю монтажную схему…</div></div><div class="m3-bot"><div class="m3-key"><span><i style="background:#db660d"></i>выбранный месяц</span><span><i style="background:#758594"></i>смонтировано раньше</span><span><i style="background:#bdd1e6"></i>следующие месяцы</span><span><i style="background:#dde5eb"></i>не отмечено</span></div><span class="m3-say" role="status"></span><span class="m3-gap"></span>'+(ctx.canEdit?'<button type="button" class="primary" data-save disabled>Сохранить</button>':"")+'</div>';
  document.body.appendChild(dlg);const $=q=>dlg.querySelector(q),box=$(".m3-v"),wait=$(".m3-wait"),say=(t,bad)=>{const s=$(".m3-say");s.textContent=t||"";s.classList.toggle("bad",Boolean(bad))};
  let V=null,dirty=false,tip=null;
  const close=async()=>{if(dirty&&typeof window.irConfirm==="function"&&!await window.irConfirm("Отметки не сохранены. Закрыть без сохранения?"))return;try{V?.dispose()}catch{}try{dlg.close()}catch{}dlg.remove()};
  $("[data-x]").onclick=close;dlg.addEventListener("cancel",e=>{e.preventDefault();close()});dlg.showModal();
  let over=null,L=null,list=[],mine=new Map(),byId=new Map(),undo=[],now=S.mKey(ctx.today),off=false,lo=now,hi=now,busy=false;
  const own=new Set(),parts0=new Map();
  // the scheme of the chosen sections: read, built, shown with its months
  const load=async()=>{
   busy=true;if(!wait.isConnected)box.appendChild(wait);wait.textContent="Читаю монтажную схему…";
   try{
    const P=await S.prepare({...ctx,data:L?.P.D},null,over),q=S.months(P,ctx.today),layers=new Set(q.list.map(m=>m.layer)),key=[...layers].sort().join();
    let parts=parts0.get(key);if(!parts){parts=await S.withModel(P.D,layers,t=>{wait.textContent=t+"…"},async X=>X.monthParts({from:P.from}));if(!parts||!parts.ids.length)throw Error("3D-схема пустая");parts0.clear();parts0.set(key,parts)}
    if(!dlg.isConnected)return;try{V?.dispose()}catch{}wait.remove();
    if(!over)Object.keys(P.kept||{}).forEach(k=>own.add(k));over={show:P.show,manual:{...(P.kept||{})}};L={P,works:q.works};list=q.list;byId=new Map(list.map(m=>[m.id,m]));undo=[];
    mine=new Map();q.R.months.forEach(m=>m.ids.forEach(id=>mine.set(id,m.key)));lo=first();hi=lastM();if(now<lo)now=lo;if(now>hi)now=hi;
    const fr=V&&V.frame;V=view(box,parts,{click:id=>give([id],true),frame:ids=>give(ids,false),tip:showTip});if(fr)V.framing(true);paint();dlg.__m3={V,mine:()=>mine,list:()=>list,P}
   }catch(e){if(dlg.isConnected){wait.textContent="Не получилось: "+String(e&&e.message||e);if(!wait.isConnected)box.appendChild(wait)}}finally{busy=false}};
  const keep=()=>{for(const k of new Set(list.map(m=>m.layer)))if(own.has(k))over.manual[k]=S.packMarks(list.filter(m=>m.layer===k),mine)};
  const secs=()=>{$(".m3-secs").innerHTML=L.P.secs.map(k=>'<button type="button" class="tool'+(L.P.show.includes(k)?" on":"")+'" data-sec="'+esc(k)+'" aria-pressed="'+L.P.show.includes(k)+'" title="Показывать '+esc(k)+' на схеме и в выгрузках">'+esc(k)+'</button>').join("");
   dlg.querySelectorAll("[data-sec]").forEach(b=>b.onclick=async()=>{if(busy)return;const k=b.dataset.sec;let w=L.P.show.slice();
    // the КМ and the КМД are one and the same steel: one of the two
    if(w.includes(k)){if(w.length===1)return;w=w.filter(x=>x!==k)}else{if(k==="КМ"||k==="КМД")w=w.filter(x=>x!=="КМ"&&x!=="КМД");w.push(k)}
    keep();over={...over,show:w};dirty=true;await load()})};
  const first=()=>{const k=[...mine.values(),S.mKey(Math.min(...L.works.map(r=>r.start)))].sort()[0];return k},lastM=()=>[...mine.values(),S.mKey(Math.max(ctx.today,...L.works.map(r=>r.end)))].sort().pop();
  function showTip(id,p){if(tip){tip.remove();tip=null}const m=id&&byId.get(id);if(!m)return;tip=document.createElement("div");tip.className="m3-tip";const k=mine.get(id);tip.textContent=[[m.mark,m.name].filter(Boolean).join(" · "),m.profile,m.t>.0005?S.byText({[m.u]:m.t}):"",m.day!==null?"смонтировано"+(m.day?" "+new Date(m.day).toLocaleDateString("ru-RU",{timeZone:"UTC"}):""):k?S.mName(k):"не отмечено"].filter(Boolean).join("\n");box.appendChild(tip);tip.style.left=Math.min(p[0]+14,box.clientWidth-tip.offsetWidth-4)+"px";tip.style.top=Math.min(p[1]+14,box.clientHeight-tip.offsetHeight-4)+"px"}
  const paint=()=>{
   secs();
   V.states(id=>{if(!byId.has(id))return 4;const k=mine.get(id);return!k?0:k===now?1:k<now?2:3});
   const t=new Map(),none={};let n=0;for(const m of list){const k=mine.get(m.id);let o=none;if(k){o=t.get(k);if(!o)t.set(k,o={})}else n++;o[m.u]=(o[m.u]||0)+m.t}
   const keys=[];for(let k=lo;k<=hi&&keys.length<60;k=next(k))keys.push(k);
   $(".m3-months").innerHTML=keys.map(k=>'<button type="button" data-m="'+k+'"'+(k===now?' class="on" aria-pressed="true"':"")+'>'+esc(S.mName(k))+'<small>'+esc((Object.values(t.get(k)||{}).some(v=>v>.0005)?S.byText(t.get(k)):"—"))+'</small></button>').join("")+(ctx.canEdit?'<button type="button" data-more title="Добавить месяц">＋</button>':"");
   dlg.querySelectorAll("[data-m]").forEach(b=>b.onclick=()=>{now=b.dataset.m;say("");paint()});const mo=$("[data-more]");if(mo)mo.onclick=()=>{hi=next(hi);now=hi;paint()};
   if(n)say("Не отмечено: "+S.byText(none)+", элементов: "+n,true);else if($(".m3-say").textContent.startsWith("Не отмечено"))say("");
   if(ctx.canEdit){$("[data-undo]").disabled=!undo.length;$("[data-save]").disabled=!dirty}
  };
  function give(ids,one){
   if(!ctx.canEdit||busy)return;const kind=$("[data-kind]").value,step=[];let fixed=0;
   for(const id of ids){const m=byId.get(id);if(!m||kind&&m.kind!==kind)continue;if(m.day!==null){fixed++;continue}const was=mine.get(id);
    // a frame does not take what is already given to an earlier month; a click does; a second click takes the mark off
    let to=off||one&&was===now?undefined:now;if(!one&&!off&&was&&was<now)continue;if(!off&&now<S.mKey(ctx.today))to=was;if(was===to)continue;step.push([id,was]);if(to)mine.set(id,to);else mine.delete(id)}
   if(step.length){step.forEach(([id])=>own.add(byId.get(id).layer));undo.push(step);if(undo.length>100)undo.shift();dirty=true}paint();
   if(!step.length){if(fixed&&one)say("Уже смонтировано по отчёту — месяц не меняется");else if(!off&&now<S.mKey(ctx.today))say("Прошедший месяц — только то, что смонтировано по отчётам")}
  }
  if(ctx.canEdit){
   $("[data-frame]").onclick=e=>{V.framing(!V.frame);e.currentTarget.classList.toggle("on",V.frame)};$("[data-off]").onclick=e=>{off=!off;e.currentTarget.classList.toggle("on",off)};
   const back=()=>{const s=undo.pop();if(!s)return;s.forEach(([id,k])=>{if(k)mine.set(id,k);else mine.delete(id)});dirty=true;paint()};$("[data-undo]").onclick=back;
   dlg.addEventListener("keydown",e=>{if((e.ctrlKey||e.metaKey)&&e.code==="KeyZ"){e.preventDefault();back()}});
   $("[data-clear]").onclick=()=>{const s=[];for(const m of list)if(m.day===null&&mine.has(m.id)){s.push([m.id,mine.get(m.id)]);mine.delete(m.id)}if(s.length){s.forEach(([id])=>own.add(byId.get(id).layer));undo.push(s);dirty=true}paint()};
   $("[data-auto]").onclick=async()=>{if(busy)return;if(!await S.openParts({...ctx,data:L.P.D},over))return;own.clear();over=null;dirty=false;await load()};
   $("[data-save]").onclick=async e=>{const b=e.currentTarget;b.disabled=true;try{
    keep();const rec=arr(await ctx.metaApi.list()).find(r=>r.record_type===S.META)||null,d=rec?.data||{},manual={};own.forEach(k=>{if(over.manual[k])manual[k]=over.manual[k]});
    const data={...d,entity_type:S.META,stages:arr(d.stages),show:L.P.show,from:L.P.from,manual},payload={record_type:S.META,title:"Участки монтажа",data};
    if(rec)await ctx.metaApi.update(rec.id,payload);else await ctx.metaApi.create(payload);dirty=false;paint();if(!$(".m3-say").textContent)say("Сохранено")
   }catch(err){say("Не сохранилось: "+String(err&&err.message||err),true);b.disabled=false}}
  }
  await load()
 }
 window.irScheduleMonths3d={open}
})();
