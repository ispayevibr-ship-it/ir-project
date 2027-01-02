"use strict";
/*
 * The card of the selected element in plain words (the engineer, 27.10.2026: «вот это описание элемента мне вообще не
 * нравится, толком ничего не понятно. переделай на основе чертежей»): its characteristic — the kind, the section, the
 * steel, the fasteners, the axes and the levels of its bottom and top, its height or length (the engineer, 30.10.2026:
 * «убери из описаний лишние тексты… просто сделай общую характеристику») — and what the drawings say of it (the sheet,
 * where each value was taken, what to check, what a new analysis gives after an edit of the engineer). The exact
 * coordinates are folded away. The same text in the montage scheme (src/scheme-page.js) and in the exported HTML
 * (src/scheme-export-html.js).
 *
 * e: {mark, name, type_name, type_key, lay, group, geometry, profile, standard, section, steel, joint, status, status_label, x, y, x2, y2, z0, z2, mx, my,
 *     mz, r, ri, sw, ft, doc, src_section, instance_status, preliminary, reasons[], sources{}, pdf_new{}, check_note, manual}
 * grid: {axesX:[…], axesY:[…], posX:{axis: mm}, posY:{axis: mm}}
 */
(function(root){
 // How the drawings determined it (instance_status of src/ai-montage.js), in words.
 var FOUND={confirmed:["ok","Найден на чертеже"],computed:["ok","Положение и отметки вычислены по чертежам"],
  partial:["warn","По чертежам определено не всё"],ambiguous:["warn","Чертежи допускают несколько вариантов"],
  conflict:["warn","На разных листах разные значения"],not_found:["warn","Повторный анализ чертежей этот элемент не нашёл"]};
 function esc(v){return String(v==null?"":v).replace(/[&<>"']/g,function(c){return{"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]})}
 function num(v){var n=Number(v);return isFinite(n)?n:0}
 function has(v){return v!==null&&v!==undefined&&v!==""&&isFinite(Number(v))}
 function fmt(v){var n=Math.round(num(v)),s=String(Math.abs(n)).replace(/\B(?=(\d{3})+(?!\d))/g," ");return(n<0?"−":"")+s}
 // A level as on the drawings: +11,100 / ±0,000 / −0,300.
 function level(mm){var n=Math.round(num(mm));return(n>0?"+":n<0?"−":"±")+(Math.abs(n)/1000).toFixed(3).replace(".",",")}
 // The nearest axis of a coordinate and how far from it: "3", "4 (−1 540 мм)".
 function axisOf(axes,pos,v){
  var best=null;(axes||[]).forEach(function(a){var p=pos&&pos[a];if(!has(p))return;var d=num(v)-num(p);if(!best||Math.abs(d)<Math.abs(best.d))best={a:String(a),d:d}});
  if(!best)return"";return Math.abs(best.d)<5?best.a:best.a+" ("+(best.d>0?"+":"−")+fmt(Math.abs(best.d))+" мм)"
 }
 function ax(g,v){return axisOf(g.axesX,g.posX,v)}
 function ay(g,v){return axisOf(g.axesY,g.posY,v)}
 function point(g,x,y){var a=ax(g,x),b=ay(g,y);return a&&b?a+"/"+b:a||b||"("+fmt(x)+"; "+fmt(y)+")"}
 function length(e){
  if(e.geometry==="bent")return Math.hypot(num(e.mx)-num(e.x),num(e.my)-num(e.y),num(e.mz)-num(e.z0))+Math.hypot(num(e.x2)-num(e.mx),num(e.y2)-num(e.my),num(e.z2)-num(e.mz));
  return Math.hypot(num(e.x2)-num(e.x),num(e.y2)-num(e.y),num(e.z2)-num(e.z0))
 }
 var POINT={column:1,shell:1,plate:1};
 // Where it is, as rows of the characteristic: its axes, the levels of its bottom and top (of a horizontal one its level),
 // its height or length.
 function position(e,g){
  g=g||{};var out=[],kind=e.geometry||"column",z0=num(e.z0),z2=num(e.z2),flat=Math.hypot(num(e.x2)-num(e.x),num(e.y2)-num(e.y)),L=e.lay&&typeof e.lay==="object"?e.lay:null;
  var span=function(){out.push(["Низ",level(Math.min(z0,z2))]);out.push(["Верх",level(Math.max(z0,z2))]);out.push(["Высота",fmt(Math.abs(z2-z0))+" мм"])};
  if(kind==="shell"){
   out.push(["Оси","центр у осей "+point(g,e.x,e.y)]);out.push([e.sw>0&&e.sw<360?"Дуга":"Радиус",(e.sw>0&&e.sw<360?fmt(e.sw)+"°, радиус ":"")+fmt(e.r)+" мм"+(e.ri>0?" (внутри "+fmt(e.ri)+" мм)":"")]);span();return out
  }
  if(L&&L.kind==="central_ring"){
   // The central ring of a shield roof: in the middle of the roof, its own levels and the top of its shield.
   out.push(["Оси","центр крыши у осей "+point(g,e.x,e.y)]);span();
   if(L.cap&&num(L.cap.r_mm)>0&&num(L.cap.base_mm)>0)out.push(["Верх центрального щита",level(z0+num(L.cap.base_mm)+num(L.cap.rise_mm))]);return out
  }
  if(kind==="plate"){
   out.push(["Оси","центр у осей "+point(g,e.x,e.y)]);if(e.r>0)out.push(["Радиус",fmt(e.r)+" мм"+(e.ri>0?", отверстие "+fmt(e.ri)+" мм":"")]);
   out.push(["Отметка",level(z0)+(Math.abs(z2-z0)>5?" … "+level(z2):"")]);return out
  }
  if(POINT[kind]||flat<5&&kind!=="bent"){out.push(["Оси",point(g,e.x,e.y)]);span();return out}
  if(kind==="bent"){
   out.push(["Оси","от "+point(g,e.x,e.y)+" через "+point(g,e.mx,e.my)+" до "+point(g,e.x2,e.y2)]);
   out.push(["Концы",level(z0)+" и "+level(z2)]);out.push(["Конёк",level(e.mz)]);out.push(["Длина",fmt(length(e))+" мм"]);return out
  }
  var alongX=Math.abs(num(e.y2)-num(e.y))<5,alongY=!alongX&&Math.abs(num(e.x2)-num(e.x))<5;
  // (along a line of the grid: the line, then from where to where along it)
  if(alongX)out.push(["Оси",ay(g,e.y)+": от "+ax(g,e.x)+" до "+ax(g,e.x2)]);
  else if(alongY)out.push(["Оси",ax(g,e.x)+": от "+ay(g,e.y)+" до "+ay(g,e.y2)]);
  else out.push(["Оси","от "+point(g,e.x,e.y)+" до "+point(g,e.x2,e.y2)]);
  if(Math.abs(z2-z0)<=20)out.push(["Отметка",level(z0)]);
  else{out.push(["Низ",level(Math.min(z0,z2))]);out.push(["Верх",level(Math.max(z0,z2))])}
  out.push(["Длина",fmt(length(e))+" мм"]);
  return out
 }
 // The fasteners of its joints as its sheet names them (the joint of the КМ: «монтажная сварка; болты М24 кл. 8.8»), else
 // its bolt and class and the weld, else the list of its КМД; the bolts the model puts there.
 function fasteners(e){
  var j=e.joint&&typeof e.joint==="object"?e.joint:{},m=e.model||{},out=[];
  // (only what fastener and how many — by the bolts of the model: «Болт М20×140 кл. 5.8 (ГОСТ 7798-70) — 4 шт.», a line a
  // size, nuts and washers so; the description of the node goes to «Узел» — the engineer, 19.11.2026 «что за бред? Просто
  // напиши какой метиз и какое количество», «Болт 20х140 (ГОСТ) - штук»)
  var it=Array.isArray(m.bolt_items)?m.bolt_items:[];
  if(it.length){var nuts={},ws={};it.forEach(function(q){out.push("Болт М"+q.d+"×"+q.len+(q.cls?" кл. "+q.cls:"")+" ("+(q.high?"ГОСТ Р 52644-2006":"ГОСТ 7798-70")+") — "+fmt(q.n)+" шт.");
    var nk=q.d+"|"+q.high;nuts[nk]=(nuts[nk]||0)+q.nuts;ws[nk]=(ws[nk]||0)+q.washers});
   Object.keys(nuts).forEach(function(k){var d=k.split("|")[0],hi=k.split("|")[1]==="true";if(nuts[k])out.push("Гайка М"+d+" ("+(hi?"ГОСТ Р 52645-2006":"ГОСТ 5915-70")+") — "+fmt(nuts[k])+" шт.");if(ws[k])out.push("Шайба "+d+" ("+(hi?"ГОСТ Р 52646-2006":"ГОСТ 11371-78")+") — "+fmt(ws[k])+" шт.")});
   return out}
  if(j.bolt)out.push("Болт "+j.bolt+(j.cls?" кл. "+j.cls:""));if(j.weld)out.push("Монтажная сварка");
  if(!out.length&&Array.isArray(j.fasteners)&&j.fasteners.length)j.fasteners.slice(0,6).forEach(function(f){out.push(String(f))});
  return out
 }
 // What it is made of, when the reading of its sheet says (the central ring of a shield roof: its box, ribs, shield).
 function made(e){
  var L=e.lay;
  // An oval manhole of the wall (РВС-700 КМ-14): its opening, shell and flange, how it lies.
  var tank=[];
  if(L&&typeof L==="object"&&Array.isArray(L.oval_mm)&&L.oval_mm.length===2){
   var pair=function(v){return Array.isArray(v)&&v.length===2&&num(v[0])>0?fmt(v[1])+"×"+fmt(v[0]):""},sh=pair(L.shell_mm),fl=pair(L.flange_mm);
   tank.push("Овальный люк "+pair(L.oval_mm)+" мм — длинной стороной вдоль стенки"+(sh?"; обечайка снаружи "+sh:"")+(fl?", фланец и крышка "+fl:"")+"."+(sh&&fl?"":" Обечайка и фланец показаны условно — размеры по листу люка."))
  }
  // A hatch, a manhole, a nozzle of a tank by the row of the specification of hatches and nozzles (КМ-15) and its own
  // sheet (lay.nozzle) — what the 3D draws of it.
  var z=L&&typeof L==="object"&&L.nozzle&&typeof L.nozzle==="object"?L.nozzle:null;
  if(z){
   var o=[],pp=Array.isArray(z.pipe_mm)?z.pipe_mm:null,dr=Array.isArray(z.reinf_mm)?z.reinf_mm:null,kg=function(v){return String(Math.round(num(v)*100)/100).replace(".",",")};
   if(num(z.b_mm)>0)o.push("вылет B "+fmt(z.b_mm)+" мм"+(num(z.c_mm)>0?", внутрь C "+fmt(z.c_mm)+" мм":""));
   if(pp)o.push("труба "+fmt(pp[0])+"×"+fmt(pp[1]));
   var ft=z.manhole&&z.manhole.flange_mm&&num(z.manhole.flange_mm.t)>0?num(z.manhole.flange_mm.t):0;
   if(z.flange)o.push("фланец "+z.flange+(/^\d/.test(String(z.flange))?" ГОСТ 33259"+(ft?" t"+fmt(ft)+" по листу люка":" (толщина — по его массе "+kg(z.flange_kg)+" кг)"):""));
   if(num(z.cover_t_mm)>0)o.push("крышка t"+fmt(z.cover_t_mm));
   if(dr)o.push("усиливающий лист Ø"+fmt(dr[0])+" t"+fmt(dr[1])+(z.reinf_to_bottom?" до днища":""));
   if(o.length)tank.push(o.join(", ").replace(/^./,function(ch){return ch.toUpperCase()})+".");
   var h=z.hatch&&typeof z.hatch==="object"?z.hatch:null,m=z.manhole&&typeof z.manhole==="object"?z.manhole:null;
   if(h&&h.bolts)tank.push("Крышка на "+fmt(h.bolts.n)+" болтах М"+fmt(h.bolts.d_mm)+" по R"+fmt(h.bolts.circle_r_mm)+", прокладка, "+fmt(h.handles&&h.handles.n||0)+" ручк"+(num(h.handles&&h.handles.n)===1?"а":"и")+".");
   if(m&&m.flange_mm&&typeof m.flange_mm==="object")tank.push("Крышка t"+fmt(m.cover_t_mm)+" на "+fmt(m.flange_mm.n)+" болтах М"+fmt(m.bolt&&m.bolt.d_mm||num(m.flange_mm.d)-2)+(m.bolt&&m.bolt.len_mm?"×"+fmt(m.bolt.len_mm):"")+" с шайбой и гайкой, две ручки"+(m.davit?"; кронштейн Ø"+fmt(m.davit.rod_d_mm)+" в проушинах на кольце, подвеска М16 к ушку крышки":"")+".");
   if(m&&m.bolts&&!m.flange_mm)tank.push("Крышка t"+fmt(m.cover_t_mm)+" на "+fmt(m.bolts.n)+" болтах М"+fmt(m.bolts.d_mm)+" по овалу R"+fmt(m.bolts.line_r_mm)+", две ручки"+(m.plate?"; усиливающий лист шестигранный t"+fmt(m.plate.t_mm)+" "+fmt(2*num(m.plate.tip_mm))+"×"+fmt(m.plate.h_mm):"")+(m.hinge?"; петля — кронштейны, звенья t10, оси Ø"+fmt(m.hinge.pin_d_mm):"")+".");
   if(z.sheet)tank.push("По листу: "+z.sheet+".");
  }
  if(tank.length)return tank;
  if(!L||typeof L!=="object"||L.kind!=="central_ring")return[];
  var out=["Кольцо коробчатого сечения: наружная стенка Ø"+fmt(2*num(L.wall_r_mm))+" и внутренняя обечайка Ø"+fmt(2*num(L.shell_r_mm))+(num(L.shell_t_mm)>0?" t"+fmt(L.shell_t_mm):"")+" высотой "+fmt(L.height_mm)+" мм, пояса t"+fmt(L.plate_mm)+"; нижний лист до Ø"+fmt(2*num(e.r))+" — на него опираются щиты."];
  // (КМ-12, КМ-07 узел 2 of РВС-700: the ribs beside the joints with their hole, the diaphragms, the ribs and the seam of the shield)
  if(num(L.lugs)>0)out.push(fmt(L.lugs)+" рёбер t"+fmt(L.plate_mm)+" "+fmt((L.lug_mm||[])[0])+"×"+fmt((L.lug_mm||[])[1])+" мм на нижнем листе, "+(num(L.lug_off_mm)?"у стыков щитов (в "+fmt(Math.abs(num(L.lug_off_mm)))+" мм от линии стыка)":"по стыкам щитов")+
   (L.bolt?", щит крепится к ребру болтом "+L.bolt:"")+(Array.isArray(L.lug_hole_mm)&&L.lug_hole_mm.length===2?" — отверстие в "+fmt(L.lug_hole_mm[0])+" мм от конца ребра и "+fmt(L.lug_hole_mm[1])+" мм от низа":"")+".");
  if(num(L.diaphragms)>0)out.push(fmt(L.diaphragms)+" диафрагм t"+fmt(num(L.diaphragm_t_mm)||num(L.plate_mm))+" внутри коробки — между стенкой и обечайкой, посредине между рёбрами.");
  if(L.cap&&num(L.cap.r_mm)>0)out.push("Сверху центральный щит — конус Ø"+fmt(2*num(L.cap.r_mm))+" из листов t"+fmt(L.cap.t_mm)+" внахлёст, подъём "+fmt(L.cap.rise_mm)+" мм"+
   (L.cap.seam_deg!==undefined&&L.cap.seam_deg!==null&&isFinite(Number(L.cap.seam_deg))?"; два листа внахлёст по диаметру под "+fmt(L.cap.seam_deg)+"° к стыку щитов":"")+
   (Array.isArray(L.cap.ribs_mm)&&L.cap.ribs_mm.length===3?"; снизу крест из двух рёбер t"+fmt(L.cap.ribs_mm[2])+" длиной "+fmt(L.cap.ribs_mm[0])+" мм, высотой "+fmt(L.cap.ribs_mm[1])+" мм в центре":"")+".");
  return out
 }
 function section(e){
  var p=String(e.profile||"").trim(),s=String(e.section||"").trim();if(p==="—")p="";
  if(!p&&e.lay&&e.lay.kind==="central_ring")s="Коробчатое кольцо из листов"+(num(e.lay.plate_mm)>0?" t"+fmt(e.lay.plate_mm):"");
  var low=function(v){return v.toLowerCase().replace(/ё/g,"е")};
  var both=p&&s&&low(p).indexOf(low(s))<0?p+" ("+low(s)+")":p||s;
  return both+(e.standard&&both.indexOf(e.standard)<0?", "+e.standard:"")
 }
 // The top of the card as the report of 21.10.2026 has it (the engineer, 27.10.2026: «вывод информации об элементе сделай
 // такой»): the mark — its name; its state with the day it was mounted by the daily reports (e.status_date), for a mark
 // mounted in part how many and the last day (e.status_more); a line of the sheet and the masses of the КМД and of the
 // model (facts — the section and the bolts in the characteristic, traits); the nodes of the member (nodes); «Приблизить»
 // (tools); the parts
 // of the specification of its assembly sheet with their colours on the model (parts). e.model — what the 3D gives of the
 // member (irThreeSchemeView.card: mass_kg, bolts, nodes, colors, lit), e.spec — its parts (c.parts), e.kgm(section) —
 // kilograms in a metre of a section (irThreeSchemeView.massPerMetre).
 // The section of a trim drawn small with the lengths of its shelves (1.12.231, the engineer 20.11.2026 «что есть что из
 // фасонки вообще не понятно»): by the sketch of its position from the sheet (shape.legs_mm, bends_deg), else its two shelves.
 // Inline colours — the same in the program and in the exported scheme.
 function trimSketch(lay,W,H){W=W||170;H=H||100;var sh=lay&&lay.shape,legs=sh&&Array.isArray(sh.legs_mm)&&sh.legs_mm.length?sh.legs_mm.map(Number):lay&&Array.isArray(lay.legs)?lay.legs.map(function(l){return Number(l&&l[3])||0}).filter(function(v){return v>0}):[];
  if(!legs.length)return"";var bends=sh&&Array.isArray(sh.bends_deg)&&Array.isArray(sh.legs_mm)?sh.bends_deg.map(Number):legs.map(function(){return 90});
  var x=0,y=0,a=0,pts=[[0,0]],mids=[];legs.forEach(function(L,i){var r=a*Math.PI/180,nx=x+L*Math.cos(r),ny=y+L*Math.sin(r);mids.push([(x+nx)/2,(y+ny)/2,r,L]);x=nx;y=ny;pts.push([x,y]);a+=Number(bends[i])||0});
  var xs=pts.map(function(p){return p[0]}),ys=pts.map(function(p){return p[1]}),x0=Math.min.apply(null,xs),x1=Math.max.apply(null,xs),y0=Math.min.apply(null,ys),y1=Math.max.apply(null,ys),pad=16,k=Math.min((W-2*pad)/Math.max(1,x1-x0),(H-2*pad)/Math.max(1,y1-y0));
  var X=function(v){return pad+(v-x0)*k+((W-2*pad)-(x1-x0)*k)/2},Y=function(v){return H-pad-(v-y0)*k-((H-2*pad)-(y1-y0)*k)/2},big=Math.max.apply(null,legs);
  // (the longer shelves first, a label not over another — the small folds of the edges unsigned)
  var put=[],txt=mids.filter(function(m){return m[3]>=big*.15&&m[3]>=15}).sort(function(p,q){return q[3]-p[3]}).map(function(m){var ox=-Math.sin(m[2])*9,oy=Math.cos(m[2])*9,tx=X(m[0])+ox,ty=Y(m[1])-oy+3;
   if(put.some(function(q){return Math.abs(q[0]-tx)<18&&Math.abs(q[1]-ty)<11}))return"";put.push([tx,ty]);return'<text x="'+tx.toFixed(1)+'" y="'+ty.toFixed(1)+'" font-size="9" fill="currentColor" text-anchor="middle">'+Math.round(m[3])+'</text>'}).join("");
  return'<svg viewBox="0 0 '+W+' '+H+'" width="'+W+'" height="'+H+'" role="img" aria-label="Сечение фасонного элемента"><polyline fill="none" stroke="#2777c7" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round" points="'+pts.map(function(p){return X(p[0]).toFixed(1)+","+Y(p[1]).toFixed(1)}).join(" ")+'"/>'+txt+'</svg>'}
 function trimSketchBox(e){if(!e||e.ft!=="trim"||!e.lay)return"";var sv=trimSketch(e.lay);if(!sv)return"";var s=e.lay.shape||{};
  return'<div class="ec-sketch" style="margin:2px 0;padding:6px 8px;border:1px solid rgba(120,140,160,.28);border-radius:8px"><b style="display:block;font-size:12px;margin-bottom:3px">Сечение'+(s.pos?" поз. "+esc(s.pos):"")+(s.developed_mm?" · развёртка "+esc(s.developed_mm)+" мм":"")+'</b>'+sv+'</div>'}
 // The name shown (the engineer, 24.12.2026 «Добей км»): one mark of the marks list may stand for parts of several sheets —
 // «Кр1» is a stringer of КМ3 л.49 and a bracket of КМ1 л.35, «Л4» a rung Ø18 and a bracket «а» L75×6 — and the name of the
 // list of another section was shown on the part. When the list names a section the member has not, the name of the drawing.
 function secsIn(s){var x=String(s||"").replace(/\s/g,"").replace(/[хx]/g,"×").replace(/∟/g,"L").replace(/-(?=\d)/g,"−");return(x.match(/(?:гн\.)?(?:\[|I|L|□|Ø|⌀|−)\d+(?:[.,]\d+)?(?:×\d+(?:[.,]\d+)?)*[КБШПУ]?\d*/g)||[]).map(function(v){return v.replace(/⌀/,"Ø")})}
 var PLACED=/(?:^|[\s,(])(?:ряд[аыу]?|рядах|ос[ьия]|осях|отм\.?|низ|верх)\s*[«"]?(?:[+\-−]?\d|[ОO]\d|[А-НП-Я](?=[\s,–—\-«»").]|$))|\/[А-Я](?=$|[\s,])|[+−-]\d+[.,]\d{3}|за схемой/;
 function shownName(e){
  var n=String(e&&(e.name||e.mark_name||e.title)||"").trim(),ps=e&&(e.sources||e.param_sources),o=ps&&ps.name_other;if(!o||ps.name_km||e.ft)return n;
  // (and the name of one place on a member of another — every Рр was «ряд Б, отм. +2.080» of the first row of the list, 383 of
  // them, the lattice of К1 «Колонна К1 каркаса по оси 08»; and a name the list itself doubts, «Лист шаблона/элемент Лш 1
  // (лестничные площадки?)»: the name of the drawing, КМ 26.12.2026)
  var d0=String(o).replace(/\s*[—–-]\s*чертёж\s*$/,"").replace(/отм,\s*/g,"отм. ").trim();
  if(d0&&d0!==n&&(PLACED.test(n)||/проём/i.test(n)&&!/про[её]м|ворот|двер|окн/i.test(d0)||/\?\s*\)/.test(n)))return d0;
  var pf=String(e.profile||e.profile_name||"").replace(/\s/g,"").replace(/[хx]/g,"×").replace(/⌀/g,"Ø").replace(/-(?=\d)/g,"−");if(!pf)return n;
  var has=function(l){return l.some(function(v){return pf.indexOf(v)>=0||v.indexOf(pf)>=0||v[0]==="−"&&pf[0]==="−"&&pf.slice(1).split("×").every(function(q){return v.slice(1).split("×").indexOf(q)>=0})})},sn=secsIn(n);if(!sn.length||has(sn))return n;
  var d=String(o).replace(/\s*[—–-]\s*чертёж\s*$/,"").replace(/отм,\s*/g,"отм. ").trim(),so=secsIn(d);
  return d&&(!so.length||has(so))?d:n
 }
 // …and its kind: a bracket is a bracket by the name of its drawing, not «Связь» or «Ригель» by the lie of the bar.
 function shownKind(e){var t=String(e&&e.type_name||"").trim(),n=shownName(e);return/^Кронштейн\s/i.test(n)&&!/кронштейн/i.test(t)?"Кронштейн, столик":/крепление\s+«[а-я]»/i.test(n)&&/^Лестница$/i.test(t)?"Крепление лестницы":t}
 function head(e){
  var cls=e.status==="mounted"?"ec-ok":e.status==="partial"?"ec-partial":"ec-wait";
  return'<div class="ec-head"><div><b class="ec-mark">'+esc(e.mark||"—")+'</b>'+(shownName(e)?'<span class="ec-name">'+esc(shownName(e))+'</span>':"")+'</div></div>'+
   '<div class="ec-badge"><span class="ec-status '+cls+'"'+(e.status_title?' title="'+esc(e.status_title)+'"':"")+'>'+esc((e.status_label||"")+(e.status_date?" "+e.status_date:""))+'</span>'+
   (e.status_more?'<small>'+esc(e.status_more)+'</small>':"")+
   // (what came of its mark by the waybills — the engineer 08.12.2026 «выведи на схеме что по накладным пришло»)
   (e.delivery_more?'<small class="ec-dlv" style="color:#1e6bff">'+esc(e.delivery_more)+'</small>':"")+'</div>'+trimSketchBox(e)
 }
 // The note of a part of the specification with its grade of steel told apart: the grade stands in the note column of the
 // assembly sheets of the 053 КМД («отв. С355», «скос С245»), the reading took «С» for a bracket or lost it — the card
 // gave «отверстия (355», «245», «скос (245» (П4-1 053 КМД л.1-6; the engineer 10.12.2026 «C245, С355 знаешь что
 // такое?»). A grade of ГОСТ 27772 / 19281 by its number (С235…С440, 09Г2С): «сталь С355»; the rest of the note as written.
 var GRADES={235:1,245:1,255:1,275:1,285:1,325:1,345:1,355:1,375:1,390:1,440:1};
 function noteOf(r){
  var t=String(r&&r.note||"").trim(),st=r&&r.steel?String(r.steel):"";
  t=t.replace(/(^|\s)[СCсc(]?\s?(\d{3})(?=\s|$|[.,;])/g,function(all,sp,n){if(!GRADES[n])return all;if(!st)st="С"+n;return sp}).replace(/(^|\s)09\s?Г2С\b/giu,function(all,sp){if(!st)st="09Г2С";return sp});
  t=t.replace(/\s+/g," ").replace(/^[\s,;.]+|[\s,;]+$/g,"");
  return t&&st?t+" · сталь "+st:t||(st?"сталь "+st:"")
 }
 // A plate row whose leading digit and dash the reading lost under the line of a revision cloud («00х12» 1230 463 of
 // 053 КМД л.1-6 П3-1/П4-1 поз. 22 — on the sheet «−400х12 1230 1 46,3», «Изм.3»; the engineer 10.12.2026): the width by
 // the mass A×s×L, its tenth when the comma is lost too, only when it ends in the digits read; one piece when the count is
 // lost. As src/ai-sheet-extract.js reads it from the next «Анализ».
 function lostDigit(r){
  var m=/^[−-]?(0\d*)[хx×](\d{1,2})$/.exec(String(r&&r.section||"")),L=num(r&&r.length_mm),kg=num(r&&r.mass_kg);if(!(L>0)||!(kg>0))return r;
  var t=m?Number(m[2]):0,cands=m?[kg,kg/10]:[];for(var i=0;i<cands.length;i++){var w=cands[i]/(t*L*7.85e-6),W=Math.round(w/10)*10;
   if(W>=60&&W<=2500&&Math.abs(w-W)<=W*0.03&&String(W).slice(-m[1].length)===m[1])return Object.assign({},r,{section:"−"+W+"×"+t,mass_kg:Math.round(cands[i]*100)/100,count:num(r.count)>0?r.count:1})}
  // (a width with one digit wrong or lost — У101 «−14х14» 13,1 kg → −314×14, «−64х8» 1,7 kg → −84×8, as `widthDigit` of the 3D)
  var p=/^\s*([-−–])\s*(\d{2,4})\s*[хХxX×*]\s*(\d{1,2})\s*$/.exec(String(r&&r.section||""));if(m||!p)return r;
  var Wd=p[2],tt=+p[3],cn=num(r.count);if(tt<3||+Wd<tt)return r;
  var ms=function(w){return w*tt*L*7.85e-6},ok=function(w){return Math.abs(ms(w)-kg)<=kg*.04};
  // (its front digit lost and the comma of its mass too — П22-1 053 КМД л.22 поз. 11 «−30х10» 11 000 «3713», on the sheet
  // «−430х10» 371,3 kg; the engineer 11.12.2026 «Все веса должны соответствовать по сборочным чертежам»)
  if(kg>8*ms(+Wd)){var fr=[];for(d=1;d<10;d++){var wf=+(d+Wd);if(wf<=2500&&Math.abs(ms(wf)-kg/10)<=kg/10*.03)fr.push(wf)}
   if(fr.length===1)return Object.assign({},r,{section:"−"+fr[0]+"×"+tt,mass_kg:Math.round(kg)/10})}
  var qq=kg/ms(+Wd);if(qq>1.9&&qq<10.5&&Math.abs(qq-Math.round(qq))<=qq*.04)return r;
  if(kg<ms(+Wd)*1.15)return r;
  if(ok(+Wd)||Math.abs(ms(+Wd)-kg)<=kg*.12||cn>1&&Math.abs(ms(+Wd)-kg/cn)<=kg/cn*.12)return r;
  var look=function(a,b){var x=a<String(b)?a+b:b+a;return "06,08,09,17,14,23,27,38,35,56,58,68,89,69".indexOf(x)>=0};var cs=[],i,d;for(i=0;i<Wd.length;i++)for(d=0;d<10;d++){var v=Wd.slice(0,i)+d+Wd.slice(i+1);if(v!==Wd&&v[0]!=="0"&&look(Wd[i],d))cs.push(+v)}
  if(+Wd<3*tt)for(d=1;d<10;d++)cs.push(+(d+Wd));
  cs=cs.filter(function(w,j){return cs.indexOf(w)===j&&w>=2*tt&&w<=2500&&ok(w)});
  return cs.length===1?Object.assign({},r,{section:"−"+cs[0]+"×"+tt}):r
 }
 /*SPECFIX*/
 // The specifications of the КМД assembly sheets of ИР-71535 as the sheets print them, for the marks whose table the reading
 // took with empty or wrong sections, lengths or counts («б/ч ПВ510х2380» of the decks В167–В172 — empty, «Св. двутавр К1» —
 // «Связь.двутаврК1»; 054 л.19–34, 055 л.1–40, 053 л.1–32, 48, 51, 75.2): the sheets have no text layer there, the tables
 // were read from the drawing and every sum checked with the mass of the mark. The engineer 02.01.2027 «сечение не
 // прочитано» (В167), «Просечно-вытяжной лист (ПВ).». A line: marks | steel of the heading («~» — only these rows of the
 // specification that was read) | the weld, kg | rows «position;section;length;count;kg;kg of all;note;steel», «@mark» —
 // the rows of that mark first, «-position» — no such row.
 var SPECS=[
  "В167|С245|0|б/ч;ПВ510×2380;970;1;57;57;;С235",
  "В168|С245|0|б/ч;ПВ510×1250;1300;1;40.1;40;;С235",
  "В169|С245|0|б/ч;ПВ510×2400;1330;1;78.8;79;;С235",
  "В170|С245|0|б/ч;ПВ510×2400;2100;1;124.5;125;;С235",
  "В171|С245|0|б/ч;ПВ510×2400;2140;1;126.9;127;;С235",
  "В172|С245|0|б/ч;ПВ510×2400;2190;1;129.8;130;;С235",
  "В173|С245|2|1;[16П;3106;2;44.1;88|2;−220×10;120;2;2.1;4|3;L50×5;250;16;0.9;14|4;L50×5;700;16;2.6;42|5;ПВ510×210;660;8;3.4;27|6;L75×6;165;2;1.1;2|7;L75×6;900;1;6.2;6",
  "В174|С245|2|1;[16П;3505;2;49.8;100|2;L50×5;250;18;0.9;16|3;L50×5;700;18;2.6;47|4;ПВ510×210;660;9;3.4;31|5;L75×6;165;2;1.1;2|6;L75×6;900;2;6.2;12",
  "В175|С245|2|1;[16П;2799;2;39.7;80|2;L50×5;250;14;0.9;13|3;L50×5;700;14;2.6;36|4;ПВ510×210;660;7;3.4;24|5;L75×6;165;2;1.1;2|6;L75×6;900;2;6.2;12",
  "В127,В128|С245|1|1;I20Б1;3292;1;70.1;70;отв. ⌀23|2;L100×8;160;1;2;2;отв. ⌀23|3;−270×8;210;2;3.6;7;отв. ⌀19|4;−170×8;150;1;1.6;2;отв. ⌀19",
  "В129|С245|1|1;I20Б1;3292;1;70.1;70;отв. ⌀23|2;L100×8;160;1;2;2;отв. ⌀23|5;−270×8;200;2;3.6;7;отв. ⌀19|4;−170×8;150;1;1.6;2;отв. ⌀19",
  "В130|С245|1|1;I20Б1;3292;1;70.1;70;отв. ⌀23|2;L100×8;160;1;2;2;отв. ⌀23|5;−270×8;200;2;3.6;7;отв. ⌀19|4;−170×8;150;1;1.6;2;отв. ⌀19|6;−170×8;150;2;1.6;3;отв. ⌀19",
  "В131|С245|1|7;[20П;2360;1;43.4;43;отв. ⌀23, ⌀19|2;L100×8;160;1;2;2;отв. ⌀23|8;−170×8;140;2;1.5;3;отв. ⌀19",
  "В132|С245|1|7;[20П;2360;1;43.4;43;отв. ⌀23, ⌀19|2;L100×8;160;2;2;4;отв. ⌀23|8;−170×8;140;2;1.5;3;отв. ⌀19",
  "В133|С245|0|9;[20П;960;1;17.7;18;отв. ⌀23",
  "В134|С245|1|10;[20П;2595;1;47.7;48;отв. ⌀23, ⌀19|11;−300×8;175;1;3.3;3;отв. ⌀19",
  "В137,В138|С245|1|3;I20Б1;3292;1;70.1;70;отв. ⌀23|4;L100×8;160;2;2;4;отв. ⌀23|5;−160×8;150;1;1.5;2;отв. ⌀19|6;−170×8;150;1;1.6;2;отв. ⌀19|7;−610×8;190;1;7.3;7;отв. ⌀19",
  "В139|С245|1|8;[20П;2360;1;43.4;43;отв. ⌀23|4;L100×8;160;2;2;4;отв. ⌀23|9;−170×8;140;2;1.5;3;отв. ⌀19",
  "В140|С245|1|10;I20Б1;2355;1;50.2;50;отв. ⌀23, ⌀19|4;L100×8;160;2;2;4;отв. ⌀23|11;−150×8;150;1;1.5;2;отв. ⌀19|12;−160×8;160;1;1.6;2;отв. ⌀19",
  "В141|С245|0|13;[20П;1240;1;22.8;23;отв. ⌀23|14;−160×8;150;1;1.5;2;отв. ⌀19",
  "В142|С245|0|15;[20П;1310;1;24.1;24;отв. ⌀23|16;−170×8;150;1;1.5;2;отв. ⌀19",
  "В153,В154|С245|2|1;I30Ш1;8262;1;469.3;469;отв. ⌀23|2;L100×8;150;3;1.8;5;отв. ⌀23|3;−160×8;145;2;1.5;3;отв. ⌀19|4;−180×8;145;2;1.6;3;отв. ⌀19",
  "В155|С245|1|5;[20П;2360;1;43.4;43;отв. ⌀23|6;−380×8;150;1;3.6;4;отв. ⌀19|7;−280×8;240;1;4.2;4;отв. ⌀19",
  "В157|С245|1|5;[20П;2360;1;43.4;43;отв. ⌀23|8;−280×8;165;1;2.9;3;отв. ⌀19|9;−280×8;150;1;2.6;3;отв. ⌀19",
  "В163-1|С245|6|1;I30Б1;11980;1;;469|2;−400×20;576;1;36.2;36;вырез ⌀35|3;−100×10;100;4;0.8;3;отв. ⌀27|4;−120×12;250;4;2.8;11;ф.л.|5;L100×8;160;8;2;16;отв. ⌀23|6;−200×8;350;1;4.4;4;отв. ⌀19|7;−190×8;205;4;;3;отв. ⌀19|8;−50×8;50;4;0.2;1;м.с.|9;L75×6;100;4;0.7;3;м.с., отв. ⌀23",
  "В163-2,В164-2|С245|3|10;I30Б1;4500;1;255.6;256|11;−195×8;230;1;2.8;3;отв. ⌀19|5;L100×8;160;4;2;8;отв. ⌀23|12;L100×8;230;1;2.8;3;отв. ⌀23|13;−149×10;298;1;3.5;4|8;−50×8;50;4;0.2;1;м.с.|9;L75×6;100;4;0.7;3;м.с., отв. ⌀23",
  "В164-1|С245|6|1;I30Б1;11980;1;;469|2;−400×20;576;1;36.2;36;вырез ⌀35|3;−100×10;100;4;0.8;3;отв. ⌀27|4;−120×12;250;4;2.8;11;ф.л.|5;L100×8;160;8;2;16;отв. ⌀23|6;−200×8;350;1;4.4;4;отв. ⌀19|7;−190×8;205;4;;3;отв. ⌀19|14;−190×8;370;1;4.4;4;отв. ⌀19|15;−200×8;220;1;2.8;3;отв. ⌀19|8;−50×8;50;4;0.2;1;м.с.|9;L75×6;100;4;0.7;3;м.с., отв. ⌀23",
  "В165-1,В166-1|С245|6|1;I30Б1;11980;1;;469|2;−400×20;576;1;36.2;36|3;−100×10;100;4;0.8;3|4;−120×12;250;4;2.8;11|5;L100×8;160;8;2;16|6;−200×8;350;1;4.4;4|7;−190×8;205;4;;3|12;−270×8;440;1;7.5;8|8;−50×8;50;4;0.2;1|9;L75×6;100;4;0.7;3",
  "В165-2,В166-2|С245|3|10;I30Б1;4500;1;255.6;256|11;−195×8;230;1;2.8;3|5;L100×8;160;4;2;8|13;−149×10;298;1;3.5;4|8;−50×8;50;4;0.2;1|9;L75×6;100;4;0.7;3",
  "В176,В177|С235|1|1;Труба ⌀32×3;3200;1;6.9;7;скос|2;Труба ⌀32×3;100;1;0.2;1;скос|3;Труба ⌀32×3;580;3;1.2;4|4;Труба ⌀20×2;976;2;1.1;2|5;Труба ⌀20×2;569;1;0.6;1|6;−150×4;2165;1;10.2;10|7;−50×4;50;3;0.1;1|8;−32×4;32;1;0.1;1;заглушка",
  "В178,В179|С235|1|9;Труба ⌀32×3;3273;1;7;7|3;Труба ⌀32×3;580;3;1.2;4|4;Труба ⌀20×2;976;2;1.1;2|10;Труба ⌀20×2;655;1;0.7;1|5;Труба ⌀20×2;569;1;0.6;1|11;−150×4;3329;1;15.7;16|7;−50×4;50;3;0.1;1",
  "В180,В181|С235|1|12;Труба ⌀32×3;2542;1;5.5;6|3;Труба ⌀32×3;580;3;1.2;4|13;Труба ⌀20×2;676;2;0.7;1|14;Труба ⌀20×2;536;1;0.6;1|5;Труба ⌀20×2;569;1;0.6;1|15;−150×4;2611;1;12.3;12|7;−50×4;50;3;0.1;1",
  "В182,В183|С235|0|1;Труба ⌀32×3;280;1;0.6;1|2;Труба ⌀32×3;150;1;0.3;1|3;Труба ⌀32×3;1175;1;2.5;3|4;Труба ⌀20×2;252;1;0.3;1|5;Труба ⌀20×2;138;1;0.1;1|6;−150×4;265;1;1.2;1|7;−150×4;150;1;0.7;1|8;−50×4;50;1;0.1;1",
  "В184|С235|0|9;Труба ⌀32×3;296;1;0.6;1|2;Труба ⌀32×3;150;2;0.3;1|3;Труба ⌀32×3;1175;2;2.5;5|10;Труба ⌀20×2;240;1;0.3;1|5;Труба ⌀20×2;138;2;0.1;1|11;−150×4;264;1;1.2;1|7;−150×4;150;2;0.7;2|8;−50×4;50;2;0.1;1",
  "В185,В186|С235|0|12;Труба ⌀32×3;782;1;1.7;2|3;Труба ⌀32×3;1175;2;2.5;5|13;Труба ⌀20×2;254;1;0.3;1|14;Труба ⌀20×2;476;1;0.5;1|15;−150×4;766;1;3.6;4|8;−50×4;50;2;0.1;1",
  "В187|С235|0|16;Труба ⌀32×3;2395;1;5.1;5|3;Труба ⌀32×3;1175;3;2.5;8|17;Труба ⌀20×2;185;2;0.2;1|18;Труба ⌀20×2;976;2;1.1;2|19;−150×4;2395;1;11.3;11|8;−50×4;50;3;0.1;1",
  "В188|С235|0|20;Труба ⌀32×3;116;1;0.2;1|2;Труба ⌀32×3;150;1;0.3;1|3;Труба ⌀32×3;1175;1;2.5;3|21;Труба ⌀20×2;88;1;0.1;1|5;Труба ⌀20×2;138;1;0.1;1|22;−150×4;100;1;0.5;1|7;−150×4;150;1;0.7;1|8;−50×4;50;1;0.1;1",
  "В189|С235|0|23;Труба ⌀32×3;1376;1;3;3|3;Труба ⌀32×3;1175;2;2.5;5|24;Труба ⌀20×2;548;1;0.6;1|25;Труба ⌀20×2;776;1;0.8;1|26;−150×4;1360;1;6.4;6|8;−50×4;50;2;0.1;1",
  "В190|С235|0|27;Труба ⌀32×3;1144;1;2.5;3|3;Труба ⌀32×3;1175;2;2.5;5|28;Труба ⌀20×2;552;1;0.6;1|29;Труба ⌀20×2;540;1;0.6;1|30;−150×4;1128;1;5.3;5|8;−50×4;50;2;0.1;1",
  "В191|С235|1|31;Труба ⌀32×3;3630;1;7.8;8|3;Труба ⌀32×3;1175;4;2.5;10|32;Труба ⌀20×2;303;2;0.3;1|33;Труба ⌀20×2;976;3;1.1;3|34;−150×4;3630;1;17.1;17|8;−50×4;50;4;0.1;1",
  "В192,В193|С235|1|35;Труба ⌀32×3;4100;1;8.8;9|3;Труба ⌀32×3;1175;4;2.5;10|36;Труба ⌀20×2;673;1;0.7;1|33;Труба ⌀20×2;976;3;1.1;3|37;Труба ⌀20×2;403;1;0.4;1|38;−150×4;4100;1;19.3;19|8;−50×4;50;4;0.1;1",
  "В194,В195|С235|1|39;Труба ⌀32×3;4500;1;9.7;10|3;Труба ⌀32×3;1175;5;2.5;13|40;Труба ⌀20×2;573;1;0.6;1|41;Труба ⌀20×2;876;4;0.9;4|32;Труба ⌀20×2;303;1;0.3;1|42;−150×4;4500;1;21.2;21|8;−50×4;50;5;0.1;1",
  "У1,У2|С245|1|1;□100×5;3470;1;50;50|2;−130×10;190;1;1.9;2;отв. ⌀15|3;−130×10;130;1;1.5;2",
  "У3|С245|1|4;[16П;3632;2;51.6;103|5;[16П;928;2;13.2;26;отв. ⌀15",
  "У4,У5|С245|1|6;Труба ⌀32×2,8;1315;5;2.7;14;вырез|7;Труба ⌀32×2,8;3885;1;7.8;8;вырез|8;Труба ⌀32×2,8;847;4;1.7;7;вырезы|9;Труба ⌀32×2,8;200;1;0.5;1;скос, вырез|10;Труба ⌀32×2,8;198;1;0.5;1;вырезы|11;−150×4;833;4;3.9;16|12;−150×4;174;1;0.8;1|13;−150×4;198;1;0.9;1|14;−120×6;59;5;0.3;2",
  "У6|С245|0|6;Труба ⌀32×2,8;1315;2;2.7;5;вырез|15;Труба ⌀32×2,8;992;1;2;2|16;Труба ⌀32×2,8;802;1;1.6;2;вырезы|17;Труба ⌀32×2,8;77;2;0.5;1;вырез|18;−150×4;788;1;3.7;4|19;−150×4;56;2;0.5;1|20;⌀30×2;;2;0.5;1;заглушка|14;−120×6;59;2;0.3;1",
  "У80|С245|3|1;L75×8;8240;2;74.3;149;отв. ⌀23|2;L75×8;4040;2;36.4;73;отв. ⌀23|3;L75×8;4030;2;36.4;73;отв. ⌀23|4;−80×10;115;16;0.7;12;;С255|5;−440×10;440;1;15.2;15;ф.л., отв. ⌀23;С255",
  "У81|С245|3|1;L75×8;8200;2;74;148;отв. ⌀23|2;L75×8;4030;2;36.4;73;отв. ⌀23|3;L75×8;4010;2;36.2;72;отв. ⌀23|4;−80×10;115;16;0.7;12;;С255|5;−440×10;440;1;15.2;15;ф.л., отв. ⌀23;С255",
  "У83,У84-1,У127-1|С245|0|;L63×5;5860;1;28.2;28;отв. ⌀19",
  "У84-2|С245|1|1;L63×5;5860;1;28.2;28;отв. ⌀19|2;−280×10;700;1;15.6;16;ф.л., отв. ⌀19;С255",
  "У84-3,У84-4|С245|1|3;L63×5;3190;1;15.3;15;отв. ⌀19|4;−263×10;300;1;6.2;6;ф.л., отв. ⌀19;С255|5;L63×5;1460;1;7;7;отв. ⌀19",
  "У127-2|С245|1|1;L63×5;5860;1;28.2;28;отв. ⌀19|2;−290×10;560;1;12.7;13;ф.л., отв. ⌀19;С255",
  "У127-3,У127-4|С245|1|3;L63×5;3870;1;18.6;19;отв. ⌀19|4;−314×10;326;1;8.1;8;ф.л., отв. ⌀19;С255|5;L63×5;1850;1;8.9;9;отв. ⌀19",
  "У94,У95|С245|5|1;I35Б2;7740;1;383.9;384;отв. ⌀19|2;−314×14;380;1;13.1;13;отв. ⌀23;С255|3;−140×14;380;1;5.8;6;отв. ⌀23;С255|4;−84×8;328;6;1.7;10;скосы|5;−500×10;1020;2;40;80;ф.л., отв. ⌀23;С255",
  "У98,У99|С245|6|1;I35Б2;7740;1;383.9;384;отв. ⌀19|2;−314×14;380;1;13.1;13;отв. ⌀23;С255|3;−140×14;380;1;5.8;6;отв. ⌀23;С255|4;−84×8;328;6;1.7;10;скосы|5;−1000×10;1020;1;160.1;160;ф.л., отв. ⌀23;С255",
  "У106,У107|С245|5|1;I35Б2;7740;1;383.9;384;отв. ⌀19|2;−320×14;380;1;13.6;14;отв. ⌀23;С255|3;−140×14;380;1;5.8;6;отв. ⌀23;С255|4;−84×8;328;6;1.7;10;скосы|5;−480×10;610;2;23;46;ф.л., отв. ⌀23;С255",
  "У102-1|С255|47|1;Сварной двутавр К1;10950;1;3582;3582;фр. 2 т.;С345|2;−1070×50;1220;1;512.4;512;отв. ⌀60, ⌀80;С355|3;−200×50;200;8;15.7;126;отв. ⌀51;С355|4;−200×50;410;2;32.2;64;отв. ⌀51;С355|5;−100×10;240;2;1.9;4|6;−450×20;1200;2;84.8;170;ф.л., вырез R25|7;−250×20;450;4;17.7;71;ф.л., скос|8;−230×10;235;1;4.2;4;ф.л., отв. ⌀23|9;−240×10;510;1;9.6;10;ф.л., отв. ⌀23, ⌀19|10;−500×14;710;2;39;78;ов. отв. 19×40|11;−400×10;620;2;19.5;39;ф.л., скос|12;−400×10;500;2;15.7;31;ф.л., скос|13;−50×25;50;4;0.5;2;выводные планки;С345|14;L75×6;100;8;0.7;6;отв. ⌀23;С245",
  "У103-1|С255|47|@У102-1|15;L125×10;350;1;6.7;7;отв. ⌀27;С245|16;−280×10;866;1;19;19;гн., отв. ⌀27",
  "У104-1|С255|51|@У102-1|10;−500×14;710;7;39;273;ов. отв. 19×40|11;−400×10;620;10;19.5;195;ф.л., скос|12;−400×10;500;4;15.7;63;ф.л., скос",
  "У105-1|С255|51|@У104-1|15;L125×10;350;1;6.7;7;отв. ⌀27;С245|16;−280×10;866;1;19;19;гн., отв. ⌀27",
  "У102-2,У104-2|С255|40|1;Сварной двутавр К1;9613;1;3145;3145;срез, фр. 1 т., сн.ф., отв. ⌀27;С345|2;−500×20;690;1;54.2;54;отв. ⌀23|3;−260×10;510;1;10.4;10;ф.л., отв. ⌀23, ⌀19|4;−235×10;330;1;6.1;6;ф.л., скос, отв. ⌀23, ⌀19|5;−340×10;385;1;10.3;10;ф.л., скос, отв. ⌀19|6;−280×10;394;1;8.7;9;ф.л., скосы, отв. ⌀19|7;−235×10;394;1;7.3;7;скосы|8;−235×8;650;8;9.6;77;скосы;С245|9;−310×40;350;1;34.1;34;стр. 1 т.|10;−500×14;710;8;39;312;ов. отв. 19×40|11;−400×10;620;16;19.5;312;ф.л., скос|12;L75×6;100;8;0.7;6;отв. ⌀23;С245|13;−50×25;50;4;0.5;2;выводные планки;С345",
  "У103-2,У105-2|С255|40|@У102-2|10;−500×14;710;7;39;273;ов. отв. 19×40|14;−500×14;710;1;39;39;ов. отв. 19×40|15;L125×10;350;2;6.7;14;отв. ⌀27;С245|16;−280×10;866;2;19;38;гн., отв. ⌀27",
  "П1-1,П2-1,П5-1,П6-1|С345|75|1;Св. двутавр К1;13760;2;2161;4322;фрез.|2;−780×50;1080;2;330.6;662;отв., стр.;С355|3;−160×50;160;8;10;80;отв.;С355|4;−160×50;300;4;18.8;76;отв.;С355|5;−160×50;340;4;21.4;86;отв.;С355|6;−350×20;640;4;35.2;140;ф.л., стр.|7;−220×20;350;8;7;56;ф.л.|8;[30П;1230;11;39.1;430|9;L100×7;1211;2;13.1;26|10;L100×7;1340;18;14.5;261|11;−120×10;210;2;2;4;;С245|12;−140×10;520;2;5.7;11;;С245|13;−120×10;560;16;5.3;85;;С245|14;−120×10;230;2;2.2;5;;С245|15;−150×12;400;1;5.7;6;;С245|16;−190×12;894;2;16;32;;С245|17;−140×12;400;2;5.3;11;;С245|18;−1230×20;1250;1;241.4;241|19;−215×20;1250;1;42.2;42|20;−204×12;190;2;3.7;8;;С245|21;−190×32;1250;2;59.7;120|22;−400×12;1230;1;46.3;46;;С245|23;−480×30;530;1;59.9;60|24;−450×30;570;1;60.4;60;отв.|25;−360×16;530;2;24;48|26;−200×16;385;2;9.7;20|27;−360×16;1320;2;59.7;120|28;−380×16;630;2;30.1;60|29;−400×14;510;8;22.4;179;;С245|30;−200×10;400;7;3.1;22;;С245|31;−190×12;304;2;5.4;11;;С245|32;−320×20;545;2;27.4;55|33;−200×20;320;2;10;20|34;−100×10;240;6;1.9;12;;С245|35;−200×10;250;2;3.9;8;;С245",
  "П3-1,П4-1,П7-1,П8-1|С345|72|@П1-1|-25|-27|-28|26;−200×16;385;4;9.7;39|32;−320×20;545;1;27.4;27|33;−200×20;320;1;10;10",
  "П9-1,П10-1|С345|79|1;Св. двутавр К1;13740;2;2158;4316;фрез.|2;−780×50;1080;2;330.6;662;отв., стр.;С355|3;−160×50;160;8;10;80;отв.;С355|4;−160×50;300;4;18.8;76;отв.;С355|5;−160×50;340;4;21.4;86;отв.;С355|6;−350×20;640;4;35.2;140;ф.л., стр.|7;−220×20;350;8;7;56;ф.л.|8;[30П;1480;11;47.1;518|9;L100×7;1400;2;15.1;30|10;L100×7;1555;18;16.8;302|11;−140×10;250;2;2.7;6|12;−130×10;550;18;5.6;101|13;−120×10;230;2;2.2;4|14;−190×12;400;2;7.2;14;;С245|15;−400×12;1480;1;55.8;56;;С245|16;−85×25;190;2;3.2;6|17;−85×25;1480;1;24.7;25|18;−250×25;1260;2;61.8;124|19;−1250×25;1480;1;363.1;363|20;−188×12;250;4;4.4;18;;С245|21;−188×12;512;4;9.1;36;;С245|22;−188×12;405;2;7.2;14;;С245|23;−228×25;1250;4;55.9;224|24;−670×20;2040;1;214.6;215|25;−360×16;530;1;24;24|26;−450×30;570;2;60.4;120|27;−360×16;1320;1;59.7;60|28;−380×16;610;1;29.1;29|29;−320×20;545;4;27.4;110|30;−200×20;320;4;10;40|31;−100×10;240;6;1.9;12",
  "П3-2,П7-2|С345|13|1;Св. двутавр 50ШС3;5545;1;887;887|2;−480×20;2010;1;158.3;158|3;−180×8;255;4;2.9;12|4;−200×10;280;1;3.1;3;;С245|5;−300×14;350;1;11.5;12;;С245|6;−200×10;300;3;3.1;9;;С245|7;−300×14;370;3;12.2;36;;С245|8;−140×20;449;2;9.9;20|9;−394×16;538;1;26.6;27|10;−200×40;300;1;18.8;19|11;−200×40;300;1;18.8;19|12;−620×30;640;1;93.4;93|13;−50×22;50;2;0.5;1",
  "П4-2,П8-2|С345|13|@П3-2|9;−359×16;560;1;25.3;25",
  "П1-2,П2-2,П5-2,П6-2|С345|13|@П3-2|9;−413×16;504;1;26.1;26",
  "П12-2|С345|31|1;Св. двутавр К2;10545;1;2732;2732|2;−200×12;200;2;2.8;6|3;−300×12;300;2;5.7;12|4;−50×25;50;4;0.5;2|5;−480×16;570;1;34.4;34|6;−240×8;400;4;6;24;;С245|7;−570×16;800;1;57.3;57|8;−260×16;290;1;9.5;10|9;−493×16;527;1;32.6;33|10;−240×20;400;2;12.1;24|11;−200×40;300;1;18.8;19|12;−220×40;300;2;20.7;42|13;−570×30;640;1;85.9;86",
  "П21-1|С245|62|1;Св. двутавр К4;12595;1;4721.1;4721;;С345|2;−1200×50;1220;1;574.6;575;отв.;С355|3;−210×50;210;12;17.3;208;отв.;С355|4;−50×25;50;4;0.5;2;;С345|5;−430×20;1200;2;81;162;ф.л., вырез;С255|6;−250×20;430;4;16.9;68;ф.л.;С255|7;−370×20;700;1;40.7;41;ф.л., отв.;С345|8;−370×20;1600;1;92.9;93;ф.л., отв.;С345|9;−200×16;690;1;17.3;17;ф.л., отв.;С345|10;−650×14;670;3;47.9;144;ов. отв., скосы|11;−300×14;370;8;12.2;98;ов. отв.|12;−200×10;550;6;8.6;52;ф.л.|13;−200×10;300;8;2.4;19;ф.л.|14;−170×10;328;2;4.4;9;скосы|15;−300×8;650;2;12.2;24;скосы|16;L75×6;100;8;0.7;6;отв.",
  "П21-2|С245|45|4;−50×25;50;4;0.5;2;;С345|16;L75×6;100;8;0.7;5;отв.|10;−650×14;670;6;47.9;287;ов. отв., скосы|11;−300×14;370;7;12.2;85;ов. отв.|12;−200×10;550;14;8.6;121;ф.л.|13;−200×10;300;7;2.4;16;ф.л.|17;Св. двутавр К4;9278;1;3477.8;3478;срез, отв., сн.ф.;С345|18;−220×40;300;1;20.7;21;строгать;С345|19;−370×20;1430;1;83.1;83;ф.л., отв.;С345|20;−370×20;500;1;29;29;ф.л., отв.;С345|21;−230×16;400;1;11.6;12;ф.л., отв.;С255|22;−810×16;825;1;83.9;84;ф.л., отв.;С345|23;−320×16;700;1;28.1;28;отв., скосы|24;−300×16;500;1;18.8;19;отв., скосы|25;−300×16;650;5;24.5;122;скосы|26;−660×14;670;1;48.6;49;ов. отв., скосы|27;−250×10;520;1;10.2;10;отв., скосы|28;−250×10;650;1;12.8;13;скосы|29;−220×10;260;1;4.5;4;ов. отв.|30;−120×10;140;2;1.3;3;скосы|31;−120×8;220;1;1.7;2;ф.л.|32;−180×8;255;2;2.9;6;отв.",
  "П31-1|С245|59|1;Св. двутавр К5;12600;1;4500.5;4500;;С345|2;−1200×50;1240;1;584;584;отв.;С355|3;−210×50;210;12;17.3;208;отв.;С355|4;−50×25;50;4;0.5;2;;С345|5;−700×20;710;1;76.9;77;ф.л., отв., прорезь;С345|6;−500×20;1050;1;82.4;82;ф.л., отв.;С345|7;−450×20;1130;2;79.8;160;ф.л., вырез;С255|8;−240×20;450;4;17;68;ф.л.;С255|9;−300×14;370;8;12.2;98;ов. отв.|10;−200×10;300;8;2.4;19;ф.л.|11;−300×10;600;1;14.1;14;скосы|12;−220×10;600;2;10.4;21;скосы|13;−190×10;328;3;4.9;15;скосы|14;L125×10;350;2;6.7;13;отв.|15;L75×6;100;8;0.7;6;отв.",
  "П31-2|С245|29|4;−50×25;50;4;0.5;2;;С345|15;L75×6;100;8;0.7;5;отв.|9;−300×14;370;4;12.2;49;ов. отв.|10;−200×10;300;4;2.4;9;ф.л.|12;−220×10;600;4;10.4;41;скосы|14;L125×10;350;1;6.7;7;отв.|16;Св. двутавр К5;7396;1;2641.7;2642;срез, сн.ф.;С345|17;−530×20;1050;1;87.4;87;ф.л., отв.;С345|18;−450×20;550;1;38.9;39;ф.л., отв.;С345|19;−370×14;400;1;16.3;16|20;−200×10;370;1;2.9;3;ф.л.|21;L125×10;300;2;5.7;11;отв.",
  "П109|С345|38|1;L140×10;14750;2;317.1;634;;С245|2;L160×10;13900;2;343.3;686;;С245|3;L125×10;2710;4;51.8;208;;С245|4;L100×8;2740;8;33.4;267;;С245|5;I35К1;2300;2;250.9;502;вырез, отв.|6;−220×30;635;2;32.9;66;отв., стр.|7;−220×5;600;2;5.2;10;отв.|8;−515×16;645;2;41.7;84;ф.л.;С255|9;−350×16;350;2;15.4;31;ф.л., отв.;С255|10;−90×10;90;4;0.6;2;отв.|11;−510×16;880;3;56.4;169;ф.л.;С255|12;−80×14;200;6;1.8;11|13;−80×14;180;9;1.6;14|14;−280×40;300;4;26.4;106;стр.|15;−372×16;400;2;18.7;37;;С255|16;−400×30;1000;4;94.2;377;отв.|17;−342×16;500;2;21.5;43;скос;С255|18;−140×20;400;4;8.8;36;скос;С345|19;−460×16;940;2;54.3;109;ф.л.;С255|20;−105×10;140;8;1.2;10|21;−200×16;1200;2;30.1;60;вырез;С255|22;−830×16;1020;2;106.3;212;гн., отв.|23;−252×10;260;4;5.1;20;отв.;С245|24;−128×8;247;4;2;8;ф.л.;С245|25;−80×14;165;4;1.5;6|26;−80×14;140;8;1.2;10|27;−230×16;390;4;11.3;45;отв., ф.л.",
  "П110,П111,П112,П113|С345|37|1;L140×10;14750;2;317.1;634;;С245|2;L160×10;13820;2;341.4;683;;С245|3;L125×10;2700;4;51.6;208;;С245|4;L100×8;2730;8;33.3;266;;С245|5;I35К1;2300;2;250.9;502;вырез, отв.;С245|6;−220×30;635;2;32.9;66;отв., стр.|7;−220×6;620;2;6.4;13;отв.;С245|8;−465×16;625;2;36.5;73;ф.л., сн.ф.;С255|9;−385×16;400;2;19.3;38;отв., ф.л.;С255|10;−90×10;90;4;0.6;2;отв.;С245|11;−500×16;880;3;55.3;166;ф.л.;С255|12;−80×14;200;6;1.8;11;;С245|13;−80×14;180;9;1.6;14;;С245|14;−280×40;300;2;26.4;53;стр.|15;−372×16;400;2;18.7;37;;С255|16;−400×30;1090;2;102.7;206|17;−342×16;480;2;20.6;42;скос;С255|18;−140×20;400;4;8.8;36;скос|19;−460×16;940;2;54.3;108;ф.л.;С255|20;−400×30;1090;2;102.7;206;отв.|21;−200×16;1200;2;30.1;60;вырез;С255|22;−670×16;1020;2;85.8;172;отв., гн.|23;−220×10;260;2;4.5;9;отв.;С245|24;−130×8;223;2;1.8;4;ф.л.;С245|25;−80×14;165;4;1.5;6;;С245|26;−80×14;140;8;1.2;10;;С245|27;−300×16;462;2;17.4;34;отв., ф.л.;С255|28;−105×10;140;4;1.2;5;;С245|29;−300×14;446;2;14.7;30;ов. отв.|30;−200×10;336;2;5.3;10;ф.л.",
  "П101|~|2|7;L140×10;5500;2;118.2;236|8;−120×16;180;4;2.7;11",
  "П165-2,П93-2|~||55;L160×10;5730;1;141.4;141",
  "П11-2|~||7;−540×16;800;1;54.3;54",
  "В64|~||10;L250×16;150;4;9.2;37;отв.",
  "В65|~||11;L250×16;150;4;9.2;37;отв.",
  "В66|~||-4|10;L250×16;150;2;9.2;18;отв.",
  "В67|~||13;L250×16;150;4;9.2;37;отв.",
  "В71|~||4;L250×16;150;2;9.2;18;отв.",
  "В75|~||4;L250×16;150;1;9.2;9;отв.",
  "В89|~||-18",
  "У10|С245|0|1;L63×5;300;1;1.5;2;отв. ⌀15|2;L63×5;230;1;1.1;1;отв. ⌀12",
  "У11|С245|0|1;L63×5;300;1;1.5;2;отв. ⌀15|2;L63×5;230;1;1.1;1;отв. ⌀12|3;L63×5;230;1;1.1;1;ов. отв. 14×16",
  "У12|С245|0|4;L63×5;150;1;0.7;1|3;L63×5;230;1;1.1;1;ов. отв. 14×16",
  "У13|С245|0|4;L63×5;150;1;0.7;1|5;L63×5;405;1;1.9;2;ов. отв. 14×16, скос 10×10",
  "У14|С245|0|4;L63×5;150;1;0.7;1|6;L63×5;405;1;1.9;2;ов. отв. 14×16, скос 10×10",
  "У15|С245|0|7;L63×5;150;1;0.7;1;отв. ⌀15|3;L63×5;230;1;1.1;1;ов. отв. 14×16",
  "У16|С245|0|4;L63×5;150;1;0.7;1|8;L63×5;345;1;1.7;2;ов. отв. 14×16, скос 10×10",
  "У17|С245|0|4;L63×5;150;1;0.7;1|9;L63×5;345;1;1.7;2;ов. отв. 14×16, скос 10×10",
  "У18|С245|1|10;−400×10;352;1;11.1;11;ов. отв. 14×20|11;−222×8;352;1;4.9;5;ф.л.|12;−258×8;352;1;5.7;6;ф.л.",
  "У19|С245|0|13;L63×5;300;1;1.5;2|14;L63×5;315;1;1.5;2;отв. ⌀18, скос 10×10",
  "У20|С245|0|15;L63×5;550;1;2.6;3|14;L63×5;315;1;1.5;2;отв. ⌀18, скос 10×10",
  "У21|С245|0|16;L63×5;345;1;1.7;2|17;L63×5;315;1;1.5;2;отв. ⌀18, скос 10×10"
 ],specMap=null;
 function specRow(t){var q=t.split(";"),n=function(v){return v===undefined||v===""?null:Number(v)};
  return{pos:q[0]||null,section:q[1],length_mm:n(q[2]),count:n(q[3]),mass_kg:n(q[4]),all_kg:n(q[5]),note:q[6]||"",steel:q[7]||""}}
 function specPut(list,row){for(var i=0;i<list.length;i++)if(row.pos!==null&&String(list[i].pos)===String(row.pos)){list[i]=row;return}list.push(row)}
 function specMapOf(){
  if(specMap)return specMap;specMap={};
  SPECS.forEach(function(l){var p=l.split("|"),only=p[1]==="~",like=p[3]&&p[3][0]==="@",rows=[],drop=[];
   p.slice(3).forEach(function(t){if(t[0]==="@")rows=specMap[t.slice(1)].rows.slice();else if(/^-\d+$/.test(t)){if(only)drop.push(t.slice(1));else rows=rows.filter(function(r){return String(r.pos)!==t.slice(1)})}
    else if(like)specPut(rows,specRow(t));else rows.push(specRow(t))});
   p[0].split(",").forEach(function(m){specMap[m]={rows:rows,drop:drop,only:only,steel:only?"":p[1],weld:p[2]===""?null:Number(p[2])}})});
  return specMap
 }
 // The specification of the member with these rows; what the sheet was read with when the mark is not here. Only of the
 // КМД of that object — by the name of the file of its sheet.
 function specOf(e){
  var s=e&&(e.spec||e.parts),p=s&&Array.isArray(s.rows)&&s.rows.length?s:null,m=String(e&&e.mark||"").replace(/\s/g,"");if(!m)return p;
  var f=[p&&p.sheet,e.sheet,e.source_file,e.draft_doc,e.kmd_file].join(" ");if(!/05[345]-2026 КМД/.test(f))return p;
  var x=specMapOf()[m];if(!x||x.only&&!p)return p;
  if(x.only){var rows=p.rows.filter(function(r){return x.drop.indexOf(String(r.pos))<0||!!String(r.section||"").trim()});x.rows.forEach(function(r){specPut(rows,r)});return Object.assign({},p,{rows:rows},x.weld===null?{}:{weld_kg:x.weld})}
  return Object.assign({},p||{sheet:/05[345]-2026 КМД/.test(String(e.sheet||""))&&!/М\d/.test(e.sheet)?e.sheet:""},{rows:x.rows,weld_kg:x.weld,weld_pct:x.weld>0?1:0,mass_kg:num(e.mass_kmd)||num(p&&p.mass_kg)||null,steel:x.steel,fixed:true})
 }
 // The steel of the mark by that specification: of its main (first) row, else of the heading.
 function specSteel(e){var p=specOf(e);return p&&p.fixed?p.rows[0].steel||p.steel:""}
 /*SPECFIXEND*/
 // Kilograms as the report writes them: «74», «4,6».
 // (a number as the sheet writes it: whole with spaces, a fraction with its comma)
 function wr(v){var n=num(v);return n===Math.round(n)?fmt(n):String(n).replace(".",",")}
 function kgs(v){var n=num(v);return n>=100?fmt(n):String(Math.round(n*10)/10).replace(".",",")}
 // «041-2025 КМД л. 79, 80.pdf, лист 2» → «041-2025 КМД л. 79, 80, л. 2».
 function sheetName(v){return String(v||"").replace(/\.pdf\b/gi,"").replace(/\s*[·,]\s*лист\s+/g,", л. ").trim()}
 function facts(e){
  var m=e.model||{},out=[],kg=[];
  if(e.sheet)out.push(sheetName(e.sheet));
  if(num(e.mass_kmd)>0)kg.push("масса "+kgs(e.mass_kmd)+" кг (КМД)");
  // (with the «1 % на сварку» of the КМД sheet: the mass of the mark on the sheet and in the register is the parts plus
  // the weld, the model draws the parts only — П1-1 053 КМД л.1-6: parts 7 425 + 75 = 7 500 kg, the model 7 426,6 kg; the
  // engineer, 13.12.2026 «каждую марку должна соответсвовать ведомости марок весу, как по кмд»)
  var w=num(m.mass_kg)>0?m.weld_kg!==undefined?num(m.weld_kg)>0?{kg:num(m.weld_kg),pct:1}:null:weldOf(e):null;
  if(num(m.mass_kg)>0)kg.push((kg.length?"по модели ":"масса по модели ")+kgs(num(m.mass_kg)+(w?w.kg:0))+" кг"+(w?" (с "+wr(w.pct)+" % на сварку "+wr(w.kg)+" кг)":""));
  if(kg.length)out.push(kg.join(", "));
  // (no notes of the placing — how it was put, by how much moved, «проверьте…»: kept for the checks and for Claude, not
  // in the card, the export, the report — the engineer, 19.11.2026 «эти описания зачем?»)
  var wall="";
  return(out.length?'<div class="ec-facts">'+esc(out.join(" · "))+'</div>':"")+wall
 }
 function nodes(e){
  var l=e.model&&Array.isArray(e.model.nodes)?e.model.nodes:[];if(!l.length)return"";
  return'<div class="ec-nodes"><span>Узлы марки ('+l.length+'):</span><div>'+l.slice(0,14).map(function(n){
   return'<button type="button" class="ec-chip" data-ec-node="'+esc(n.id)+'">'+esc([n.id,n.name,n.axes].filter(Boolean).join(" "))+'</button>'}).join("")+(l.length>14?'<span class="ec-more">ещё '+(l.length-14)+'</span>':"")+'</div></div>'
 }
 // (no «Снять подсветку»: a lit position goes out by its row pressed again — the engineer, 30.10.2026, «убери снять подсветку»)
 // The member from several sides (the engineer, 30.10.2026: «возможно смотреть с нескольких ракурсов»): irThreeSchemeView.look.
 var LOOKS=[["top","Сверху"],["bottom","Снизу"],["front","Спереди"],["back","Сзади"],["left","Слева"],["right","Справа"],["iso","3D"]];
 function tools(){return'<div class="ec-tools"><button type="button" data-ec-zoom>Приблизить</button></div>'+
  '<div class="ec-looks"><span>Ракурс:</span>'+LOOKS.map(function(l){return'<button type="button" data-ec-look="'+l[0]+'">'+l[1]+'</button>'}).join("")+'</div>'}
 // The parts: position (its colour on the model), section with its note, length, count, kilograms — of the specification
 // where the sheet gives the mass of a part, else by the sortament (pale, with a hint).
 // The weld of the КМД sheet: its row «1 % на сварку», else the mass of the mark less its parts when that is 0,5…1,6 % of them.
 function weldOf(e,sumKg,allKg){
  var p=specOf(e);if(!p)return null;if(p.fixed&&!(num(p.weld_kg)>0))return null;
  if(sumKg===undefined){sumKg=0;allKg=true;p.rows.forEach(function(r){r=lostDigit(r);var n=num(r.count),all=num(r.all_kg),one=num(r.mass_kg),L=num(r.length_mm),per=one>0||all>0?0:(typeof e.kgm==="function"?e.kgm(r.section):0),kg=all>0?all:n>0?one>0?one*n:per>0&&L>0?per*L/1000*n:0:0;if(kg>0)sumKg+=kg;else allKg=false})}
  var wk=num(p.weld_kg);if(!(wk>0)&&allKg&&sumKg>0){var mk=num(p.mass_kg)||num(e.mass_kmd),rem=mk-sumKg;if(rem>=sumKg*.005&&rem<=sumKg*.016)wk=Math.round(rem)}
  return wk>0?{kg:wk,pct:num(p.weld_pct)||1}:null
 }
 function parts(e){
  // (without a КМД: the positions the model gives of its pieces, model.spec, with a note that they are conventional)
  var p=specOf(e)||e.model&&e.model.spec,rows=p&&Array.isArray(p.rows)?p.rows:[];if(!rows.length)return"";
  var colors=e.model&&e.model.colors||{},lit=e.model?e.model.lit:null,kgm=typeof e.kgm==="function"?e.kgm:function(){return null};
  var sumKg=0,allKg=true,body=rows.map(function(r){
   r=lostDigit(r);
   var pos=r.pos===null||r.pos===undefined?"":String(r.pos),n=num(r.count),L=num(r.length_mm),all=num(r.all_kg),one=num(r.mass_kg),per=one>0||all>0?0:kgm(r.section),kg=all>0?all:n>0?one>0?one*n:per>0&&L>0?per*L/1000*n:0:0,c=colors[pos];
   if(kg>0)sumKg+=all>0?all:kg;else allKg=false;
   return'<tr'+(pos?' data-ec-pos="'+esc(pos)+'"'+(lit===pos?' class="on"':""):"")+'><td><span class="ec-sw"'+(c?' style="background:'+esc(c)+'"':"")+'></span>'+esc(pos||"—")+'</td>'+
    '<td>'+esc(r.section||r.name||"сечение не прочитано")+(noteOf(r)?'<div class="ec-note">'+esc(noteOf(r))+'</div>':"")+'</td><td class="ec-n">'+(L>0?esc(fmt(L)):"")+'</td><td class="ec-n">'+(n>0?esc(fmt(n)):"")+'</td>'+
    '<td class="ec-n'+(kg&&!(one>0)&&!(all>0)?' ec-calc" title="По сортаменту: '+esc(kgs(per))+' кг/м':"")+'">'+(kg?esc(all>0?wr(all):kgs(kg)):"")+'</td></tr>'}).join("");
  // (the row «1 % на сварку» of the sheet's specification — the engineer 11.12.2026 «кстати почему не показываешь процент на сварку»)
  // (read before the row was read — an analysis before 11.12.2026: the mass of the mark less its parts, when that is the
  // «1 %» of the sheet, 0,5…1,6 % of the parts — П32-1 053 КМД л.26-29: 5 540 − 5 485 = 55 kg; the engineer, 11.12.2026,
  // «ГДЕ ПРОЦЕНТ НА СВАРКУ?»)
  var w=weldOf(e,sumKg,allKg);
  if(w)body+='<tr class="ec-weld"><td></td><td>'+esc(wr(w.pct))+' % на сварку</td><td class="ec-n"></td><td class="ec-n"></td><td class="ec-n">'+esc(wr(w.kg))+'</td></tr>';
  return'<div class="ec-parts-box"><table class="ec-parts"><thead><tr><th>Поз</th><th>Сечение</th><th class="ec-n">L</th><th class="ec-n">Шт</th><th class="ec-n">кг</th></tr></thead><tbody>'+body+'</tbody></table>'+
   (p.sheet?'<p class="ec-parts-src">Спецификация: '+esc(sheetName(p.sheet))+(p.by?" · как "+esc(p.by):"")+'</p>':"")+(p.note?'<p class="ec-parts-src">'+esc(p.note)+'</p>':"")+'</div>'
 }
 // The buttons and the rows of the card on the 3D (the montage scheme and the exported page alike).
 function bind(box,id){
  var V=root.irThreeSchemeView;if(!box||!V)return;
  [].forEach.call(box.querySelectorAll("[data-ec-node]"),function(b){b.onclick=function(){if(V.openNode)V.openNode(b.getAttribute("data-ec-node"))}});
  var z=box.querySelector("[data-ec-zoom]");
  if(z)z.onclick=function(){if(V.focus)V.focus(String(id))};
  [].forEach.call(box.querySelectorAll("[data-ec-look]"),function(b){b.onclick=function(){if(V.look)V.look(String(id),b.getAttribute("data-ec-look"))}});
  [].forEach.call(box.querySelectorAll("[data-ec-pos]"),function(r){r.onclick=function(){if(V.lightPart)V.lightPart(r.classList.contains("on")?null:r.getAttribute("data-ec-pos"))}})
 }
 // The characteristic, a table (the engineer, 30.10.2026: «Колонна К7 — вертикальная несущая опора каркаса… зачем такие
 // тексты? Где стоит? Просто сделай общую характеристику… металл какой используется, какие метизы используются, положение
 // (высота, низ, верх…)»): the kind, the section, the steel (of the record; else the mark card of the drawings fills it,
 // data-ec-steel), the fasteners, where it is; what a ring or a manhole is made of, by its sheet.
 function traits(e,g){
  var rows=[],t=shownKind(e),sec=section(e),f=fasteners(e),st=specSteel(e)||String(e.steel||"").trim();
  // (a brace the name calls horizontal or vertical is that one, whatever kind the placement gave it — Сгф2 «Связь
  // горизонтальная» showed «Связь вертикальная», the engineer 18.12.2026 снимок Сгф2 у 07/Б — `braceName`)
  var nm=shownName(e),hv=function(x){return /горизонт/i.test(x)?"h":/вертикал/i.test(x)?"v":""};if(/^Связь (горизонтальная|вертикальная)$/i.test(t)&&/связ/i.test(nm)&&hv(nm)&&hv(nm)!==hv(t))t=hv(nm)==="h"?"Связь горизонтальная":"Связь вертикальная";
  if(t)rows.push(["Вид",t]);if(sec)rows.push(["Сечение",e.section_cross?sec+" — крестовое, из двух":sec]);rows.push(["Сталь",st,"steel"]);if(f.length)rows.push(["Метизы",f]);var jt=e.joint&&typeof e.joint==="object"&&e.joint.text?String(e.joint.text):"";if(jt)rows.push(["Узел",jt]);
  position(e,g).forEach(function(r){rows.push(r)});made(e).forEach(function(x){rows.push(["Устройство",x])});
  return'<div class="ec-block ec-traits"><b>Характеристика</b><dl>'+rows.map(function(r){
   return'<div'+(r[2]?' data-ec-'+r[2]+(r[1]?"":" hidden"):"")+'><dt>'+esc(r[0])+'</dt><dd>'+(Array.isArray(r[1])?r[1].map(esc).join("<br>"):esc(r[1]))+'</dd></div>'}).join("")+'</dl></div>'
 }
 // What a new reading of the drawings gives for an element the engineer changed (his values stay).
 function renewed(e){
  var n=e.pdf_new;if(!n||typeof n!=="object")return"";
  var top=POINT[e.geometry]?n.z1:(n.end_z!=null?n.end_z:n.z1),d=[];
  if(n.mark&&String(n.mark).trim().toLowerCase()!==String(e.mark||"").trim().toLowerCase())d.push("марка "+n.mark);
  [["X",e.x,n.x],["Y",e.y,n.y]].forEach(function(r){if(has(r[2])&&Math.abs(num(r[1])-num(r[2]))>5)d.push(r[0]+" "+fmt(r[2])+" мм")});
  if(has(n.z0)&&Math.abs(num(e.z0)-num(n.z0))>5)d.push("низ "+level(n.z0));
  if(has(top)&&Math.abs(num(e.z2)-num(top))>5)d.push("верх "+level(top));
  return'<p>'+(e.confirmed&&!e.edited?"Вы подтвердили этот элемент":"Вы меняли этот элемент")+' — сохранены ваши значения. '+(d.length?"Повторный анализ чертежей даёт другое: "+esc(d.join(", "))+".":"Повторный анализ чертежей даёт то же самое.")+'</p>'
 }
 function drawingSheet(e){
  var doc=String(e.doc||""),pos=String(e.sources&&e.sources.position||""),drawing="",sheet=String(e.src_sheet||"").trim(),i=doc.indexOf(" · лист ");
  if(i>=0){drawing=doc.slice(0,i);if(!sheet)sheet=doc.slice(i+8)}
  else if(e.src_file)drawing=String(e.src_file);
  if(!drawing){var q=pos.match(/«([^»]+)»/);if(q)drawing=q[1].replace(/^Проверенная схема\s*·\s*/,"").replace(/:\s.*$/,"").trim()}
  if(!drawing&&doc&&!/^(база знаний|по данным Claude)$/.test(doc))drawing=doc;
  return{drawing:drawing.replace(/\.pdf$/i,"").trim(),sheet:sheet.replace(/^лист\s+/i,"")}
 }
 function drawings(e){
  // Confirmed by the engineer (a button of the card): his word, not the drawings'.
  var cf=e.confirmed&&typeof e.confirmed==="object"?e.confirmed:null,cd=cf&&cf.at?new Date(cf.at):null;
  var f=e.manual?["manual","Поставлен вручную, не из анализа чертежей"]:cf?["ok","Подтверждено инженером"+(cf.by?" ("+cf.by+")":"")+(cd&&!isNaN(cd)?", "+cd.toLocaleDateString("ru-RU"):"")+" — повторная расстановка его не меняет"]:FOUND[e.instance_status]||null,rows=[];
  // Which drawing and which sheet — no more (the engineer, 03.11.2026: «упрости, просто какой чертеж и какой лист»).
  var ds=drawingSheet(e);
  if(ds.drawing)rows.push('<p class="ec-src"><span>Чертёж</span> — '+esc(ds.drawing)+'</p>');
  if(ds.sheet)rows.push('<p class="ec-src"><span>Лист</span> — '+esc(ds.sheet)+'</p>');
  var checks=[];(e.reasons||[]).concat(e.check_note?String(e.check_note).split("; "):[]).forEach(function(r){var t=String(r).replace(/\s*—?\s*проверьте\.?/gi,"").trim();if(t&&checks.indexOf(t)<0)checks.push(t)});
  var again=renewed(e);if(again)rows.push(again);
  if(!f&&!rows.length)return"";
  var warn=e.preliminary||f&&f[0]==="warn";
  return'<div class="ec-block ec-drawings'+(warn?" ec-warn":"")+'"><b>По чертежам</b>'+(f?'<p class="ec-found ec-'+(warn?"warn":f[0])+'">'+(warn?"⚠ ":f[0]==="ok"?"✓ ":"")+esc(f[1])+(e.preliminary&&f[0]==="ok"?" · предварительно":"")+'</p>':"")+rows.join("")+'</div>'
 }
 function coords(e){
  var rows=[];
  if(POINT[e.geometry]){rows.push(["Центр / низ","X "+fmt(e.x)+", Y "+fmt(e.y)+", Z "+fmt(e.z0)]);rows.push(["Верх","Z "+fmt(e.z2)])}
  else{rows.push(["Начало","X "+fmt(e.x)+", Y "+fmt(e.y)+", Z "+fmt(e.z0)]);if(e.geometry==="bent")rows.push(["Конёк","X "+fmt(e.mx)+", Y "+fmt(e.my)+", Z "+fmt(e.mz)]);rows.push(["Конец","X "+fmt(e.x2)+", Y "+fmt(e.y2)+", Z "+fmt(e.z2)])}
  if(e.r>0)rows.push(["Радиус",fmt(e.r)+(e.ri>0?", внутри "+fmt(e.ri):"")]);
  return'<details class="ec-coords"><summary>Точные координаты, мм</summary>'+rows.map(function(r){return'<div><span>'+esc(r[0])+'</span><b>'+esc(r[1])+'</b></div>'}).join("")+'</details>'
 }
 // An axis named with a zero, as on the drawing (01…010, 01/1, 04/2), not with the Cyrillic «О» it was read as: the
 // letter О is not used for axes (ГОСТ 21.101), and on the АР and КМ of ИР-71535 the axes across are 01…010 — the
 // engineer, 17.11.2026: «03 и О3 разные вещи, ты читаешь с чертежа О3, хотя там 03». In any text: «О3/К», «О3 (−60 мм)».
 function axName(s){return String(s==null?"":s).replace(/(^|[^0-9A-Za-zА-Яа-яЁё])[ОO](?=\d)/g,"$10")}
 var api={specOf:specOf,specSteel:specSteel,trimSketch:trimSketch,shownName:shownName,shownKind:shownKind,axName:axName,drawingSheet:drawingSheet,made:made,FOUND:FOUND,esc:esc,fmt:fmt,level:level,axisOf:axisOf,position:position,fasteners:fasteners,traits:traits,section:section,head:head,facts:facts,nodes:nodes,tools:tools,parts:parts,bind:bind,kgs:kgs,sheetName:sheetName,drawings:drawings,coords:coords};
 root.irSchemeElementCard=api;
 if(typeof module==="object"&&module.exports)module.exports=api;
})(typeof window!=="undefined"?window:globalThis);
