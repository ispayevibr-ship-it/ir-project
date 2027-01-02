"use strict";
/*
 * IR Project: turn a PDF scheme draft (+ optional Claude decisions) into one montage plan.
 * Pure functions, no I/O. Coordinates always come from the PDF geometry; the AI may only
 * choose which schemes/elements to place, element kinds and heights.
 */
const {markCode}=require("./ai-kmd-rules");
const ST=require("./ai-structure-types");
const {stampNames}=require("./ai-sheet-extract");
const {ralCodes,floorZones}=require("./ai-ar-extract");
// Groups of the montage scheme: the catalog of structure types (src/ai-structure-types.js).
const GROUPS=Object.fromEntries(ST.GROUPS.map(g=>[g.key,g.label]));
const FITTING_TYPE={deck:"platform",weld:"weld",bolt:"bolt",manhole:"manhole",hatch:"roof_hatch",valve:"valve",foam:"foam",sensor:"instrument",rod:"lightning",nozzle:"nozzle",ring:"tank_ring",railing:"railing",flight:"stair_flight",ladder:"ladder",panel:"sandwich",trim:"trim"};
// What an element is: the engineer's word on this exact mark of this set; the kind the reading gave (a fitting, a
// tank part); the words of its name from the set's own schedule and sheets; only then what was learned of marks
// elsewhere and the letters of the mark (ГОСТ 26047) — a mark means different things in different sets. A type whose
// geometry contradicts the drawing (a "beam" mark drawn as a post) gives way to the drawing.
// A brace whose name says which («Горизонтальная связь по верхним поясам Сгф2») is that one, whatever kind Claude chose:
// Сгф2 КМ1 л.11 had «Связь вертикальная» in its card, the engineer 18.12.2026 снимок Сгф2 у 07/Б — `braceName`.
function braceName(own,t){return Boolean(own&&t&&own.key!==t&&/^brace_(horizontal|vertical)$/u.test(own.key)&&/^brace_(horizontal|vertical)$/u.test(String(t)))}
function typeFor(pl,geometry,learned){
 const taught=learned?.(pl.mark);if(taught&&!pl.fitting_type&&geometry!=="shell")return taught;
 const given=pl.type_key&&ST.byKey.get(pl.type_key),named=given&&ST.typeByName(pl.name);if(given)return braceName(named,given.key)?named:given;
 if(pl.fitting_type)return ST.byKey.get(FITTING_TYPE[pl.fitting_type]||"nozzle");
 if(geometry==="shell")return ST.byKey.get(pl.scheme_group==="guards"?"railing":"tank_wall");
 // The index the notes give every mark («ФП», «Т») is the project's own: no kind by its letters.
 const byName=ST.typeByName(pl.name),t=byName||learned?.loose?.(pl.mark)||(pl.mark_index?null:ST.typeByMark(pl.mark));if(!t)return null;
 const fits={column:["column"],beam:["beam","brace"],bent:["beam"],brace:["brace","beam"],plate:["plate"]}[geometry]||[geometry];
 return fits.includes(t.geometry)||byName===t?t:null
}
// The mounting joints a sheet's notes give: «…монтажной сварки, болтов М24 класса точности В по ГОСТ 7798-70* класса
// прочности 8.8», «Все болты М16 класса прочности 5.8», «Все неоговоренные болты М20» (with the class said before it).
// {bolt:"М24", cls:"8.8", weld, text} of the first bolts named; null where the sheet names none.
function jointNote(text){
 const t=String(text||"").replace(/\s+/g," ");const found=[];let m;
 const re=/болт\S*\s*((?:М\s*\d{2}(?:\s*,\s*)?)+)[^.]{0,160}?класс\S*\s+прочности\s*(\d+\.\d)/giu;
 while((m=re.exec(t)))found.push({bolts:m[1].match(/\d{2}/g).map(d=>"М"+d),cls:m[2]});
 const rest=/прочности\s*(\d+\.\d)[^М]{0,160}?неоговоренные\s+болты\s*М\s*(\d{2})/u.exec(t);
 if(rest)found.push({bolts:["М"+rest[2]],cls:rest[1],rest:true});
 // The thickness of the gussets, as the general notes give it: «Толщину фасонок принять 10 мм», «фасонки t = 8 мм»,
 // «Фасонки толщиной 12 мм», «толщина всех фасонок — 10 мм» (6–40 mm; a number further than two words is not taken).
 const g=/толщин\S*\s+(?:всех\s+)?фасон\S*(?:\s+[а-яё]+){0,2}?\s*[—–-]?\s*(\d{1,2})\s*мм/iu.exec(t)||
  /фасон\S*(?:\s+[а-яё]+){0,2}?\s*(?:толщин\S*|t\s*=|δ\s*=?)\s*(\d{1,2})(?:[,.]\d)?\s*мм/iu.exec(t);
 const gusset=g&&+g[1]>=6&&+g[1]<=40?+g[1]:null;
 if(!found.length&&!gusset)return null;
 const weld=/монтажн\S*\s+сварк|на\s+болтах\s+и\s+сварке/iu.test(t);
 const words=[...new Set(found.map(f=>(f.rest?"неоговоренные ":"")+"болты "+f.bolts.join(", ")+" кл. "+f.cls))];
 if(gusset)words.push("фасонки t = "+gusset+" мм");
 return{bolt:found[0]?.bolts[0]||null,cls:found[0]?.cls||null,weld,...(gusset?{gusset_mm:gusset}:{}),text:(weld?"монтажная сварка; ":"")+words.join("; ")}
}
// The joint of a member with the fasteners of its assembly sheet: the montage sheet's bolt stays; without one, the most
// numerous permanent bolt of the sheet is drawn (its class, else none). The list and the holes go to the card.
function withFasteners(joint,f){
 if(!f||!f.bolts?.length&&!f.holes)return joint||undefined;
 const main=[...f.bolts].sort((a,b)=>(b.count||0)-(a.count||0)||b.d_mm-a.d_mm)[0];
 // (the set of the bolt drawn: nuts and washers of the list for each bolt of its diameter)
 const jd=Number((/(\d{2})/.exec(String(joint?.bolt||""))||[])[1])||main?.d_mm,kit=f.bolts.find(b=>b.d_mm===jd&&(b.nuts||b.washers));
 const list=f.bolts.map(b=>b.text+(b.cls&&!b.text.includes(b.cls)?" кл. "+b.cls:"")+(b.high&&!/высокопр/iu.test(b.text)?" (высокопрочный)":"")+(b.count?" — "+b.count+" шт.":"")),holes=f.holes?.diameters_mm?.length?"отверстия Ø"+f.holes.diameters_mm.join(", Ø")+(f.holes.all_mm?" (все Ø"+f.holes.all_mm+", кроме оговоренных)":""):"";
 const own={fasteners:list,...(f.holes?{holes_mm:f.holes.diameters_mm,...(f.holes.all_mm?{hole_mm:f.holes.all_mm}:{})}:{}),fasteners_sheet:f.sheet,
  ...(kit?{set:{nuts:kit.nuts||null,washers:kit.washers||null}}:{})};
 if(joint?.bolt)return{...joint,...own};
 return{...(joint||{}),bolt:main?"М"+main.d_mm:null,cls:main?.cls||joint?.cls||null,weld:Boolean(joint?.weld),
  text:[joint?.text,list.length?"постоянные метизы: "+list.join("; "):"",holes].filter(Boolean).join("; "),sheet:joint?.sheet||f.sheet,...own}
}
const LOOKALIKE={a:"а",b:"в",c:"с",e:"е",h:"н",k:"к",m:"м",o:"о",p:"р",t:"т",x:"х",y:"у"};
// (remembered: called millions of times by a placement — 3,3 s of 15 on the engineer's base 09.12.2026)
const normSeen=new Map();
const normMark=v=>{const t=String(v||"");let r=normSeen.get(t);if(r!==undefined)return r;r=[...t.trim().toLowerCase().replace(/ё/g,"е").replace(/\s+/g,"")].map(c=>LOOKALIKE[c]||c).join("");if(normSeen.size>200000)normSeen.clear();normSeen.set(t,r);return r};
const cumulative=spans=>spans.reduce((acc,v)=>{acc.push(acc[acc.length-1]+Number(v));return acc},[0]);

// Group by geometry first, then by the letter code of the mark (ГОСТ 26047, src/ai-kmd-rules.js).
function groupFor(mark,geometry){
 const prefix=normMark(mark).replace(/[^а-яa-z].*$/,""),code=markCode(mark);
 if(geometry==="brace")return"ties";
 const fits=geometry==="column"?["columns","fahwerk","posts"]:["beams","girders","purlins","spacers","fahwerk"];
 if(code?.group&&fits.includes(code.group))return code.group;
 if(geometry==="beam")return prefix.startsWith("п")?"purlins":prefix.startsWith("р")?"girders":"beams";
 if(prefix.startsWith("ф"))return"fahwerk";
 if(prefix.startsWith("с")&&!prefix.startsWith("св"))return"posts";
 return"columns"
}

// A point of a scheme in the common frame: its offset, and for a turned scheme the swap and the reversed direction.
const frameOf=(o,x,y)=>{const u=o.swap?y:x,v=o.swap?x:y;return[(o.fx||1)*u+o.dx,(o.fy||1)*v+o.dy]};
// A column whose section symbol on the plan has its web along x of the common frame (the scheme turned — its x is y):
// turned a quarter (unturned, the 3D stands a column's web along y) — planSymbols, the engineer 07.12.2026.
const symbolTurn=(web,o)=>web==="x"||web==="y"?((o&&o.swap)?(web==="x"?"y":"x"):web)==="x":false;
// Axis positions of every scheme are local (first axis = 0). Shared axis names put
// all schemes into one frame; a scheme without a shared axis cannot be aligned.
function mergeGrids(schemes){
 // The base: of the schemes with nearly the most grid lines (strays of the other kind not counted), the larger drawing —
 // a small-scale location plan of the whole site reads its spans less exactly (1970 for 1950); its outer axes join
 // the frame through the axes it shares.
 const own=s=>{const c=names=>{const n=(names||[]).filter(x=>/\d/.test(String(x).split("/")[0])).length;return Math.max(n,(names||[]).length-n)};return c(s.axesX)+c(s.axesY)};
 const most=Math.max(...schemes.map(own)),scale=s=>Number(s.scaleMmPerPt)||Infinity;
 const base=[...schemes].sort((a,b)=>(own(b)>=most*0.6)-(own(a)>=most*0.6)||(own(a)>=most*0.6&&scale(a)!==scale(b)?scale(a)-scale(b):own(b)-own(a)))[0];
 const X=new Map(base.axesX.map((n,i)=>[n,cumulative(base.spansX)[i]]));
 const Y=new Map(base.axesY.map((n,i)=>[n,cumulative(base.spansY)[i]]));
 const offsets=new Map([[base,{dx:0,dy:0}]]),rejected=[];
 // Numbered ("1", "О3", "12/1") or lettered ("Б", "Л"): grids number one direction and letter the other.
 // «К/1» is a row between К and Л (a letter), «О4/1» an axis between О4 and О5 (a number).
 const isNumber=n=>/\d/.test(String(n).split("/")[0]);
 const prefixOf=n=>(/^([^\d]*)\d/u.exec(n)||[])[1]??null;
 const prefixFits=(n,map)=>{
  const p=prefixOf(n);if(p===null)return true;
  const list=[...map.keys()].map(prefixOf).filter(x=>x!==null);if(list.length<3)return true;
  const common=list.filter(x=>x&&x===list[0]).length;
  return!(list[0]&&common>=list.length*0.8&&p!==list[0])
 };
 const numbered=names=>names.filter(isNumber).length*2>names.length;
 let numberedX=numbered(base.axesX),numberedY=numbered(base.axesY);
 // One direction is numbered, the other lettered: when the base reads both the same, the direction nearer half and half
 // (the annex's own «К», «К/1» among «О2», «О3») takes the other kind.
 if(numberedX===numberedY){const lean=n=>Math.abs((n||[]).filter(isNumber).length/Math.max(1,(n||[]).length)-0.5);
  if(lean(base.axesX)<lean(base.axesY))numberedX=!numberedX;else numberedY=!numberedY}
 const kindFits=(names,num,map)=>{if(numbered(names)===num)return true;
  const known=names.filter(n=>map.has(n));
  return known.length>=1&&known.every(n=>isNumber(n)===num)&&known.length*3>=names.length};
 // A stray bubble of the other kind on the base scheme itself (a row letter «К» at the end of a numbered row of axes)
 // is not a grid line either.
 for(const [map,num] of [[X,numberedX],[Y,numberedY]])for(const n of [...map.keys()])if(isNumber(n)!==num&&map.size>2)map.delete(n);
 const shift=(own,global)=>{
  const shared=own.filter(([n])=>global.has(n));
  if(!shared.length)return null;
  const deltas=shared.map(([n,v])=>global.get(n)-v);
  if(Math.max(...deltas)-Math.min(...deltas)<=50)return deltas[0];
  // Four and more shared axes off by a dimension read 100 mm short here and there (055-2026 КМД М1.4: «5900», «18100»
  // between Л, К, Е, В, Б of the 6000 / 18000 grid) are still that grid: placed by the middle one.
  if(shared.length>=4&&Math.max(...deltas)-Math.min(...deltas)<=150){const m=[...deltas].sort((a,b)=>a-b);return m[m.length>>1]}
  // An elevation draws the axes of the next building at its ends without their true span (a break, «О8 О9» side by
  // side): it fits when most of its shared axes agree; the odd ones out are left alone.
  // Claude's own grid of a set read with a checked scheme of another set (ИР-71535 КМД over the checked КМ1–КМ3,
  // 12.12.2026): its outer rows «А», «М» are the КМД lines 500 mm beyond Б and Л, the checked grid's А and М are the
  // annexes' rows 6200 and 3000 away — ten rows agree, the two odd ones are left alone; it was rejected whole.
  if(!elevation&&!(loose&&shared.length>=6))return null;
  const best=deltas.map(d=>deltas.filter(o=>Math.abs(o-d)<=50)).sort((a,b)=>b.length-a.length)[0];
  return best.length>=2&&best.length*3>=deltas.length*2?best[0]:null
 };
 let elevation=false,loose=false;
 // Add schemes that share axes with the frame, repeating until nothing changes.
 let pending=schemes.filter(s=>s!==base),progress=true;
 // A scheme drawn as it is, or turned by 90° on its sheet (lettered axes across, numbered up — annexes of a long
 // building drawn on a portrait sheet): turned, its axes swap and one direction reverses (a turn, never a mirror).
 const VARIANTS=[{swap:false,fx:1,fy:1},{swap:true,fx:-1,fy:1},{swap:true,fx:1,fy:-1}];
 while(pending.length&&progress){
  progress=false;
  // Plans first: an elevation only finds its place in the frame they make.
  for(const s of [...pending].sort((a,b)=>(a.kind==="elevation")-(b.kind==="elevation"))){
   let fit=null;elevation=s.kind==="elevation";loose=s.kind==="claude";
   // An elevation of a wall is drawn as seen from outside or inside: its axes may run either way (055-2026 КМД М1.5 «по ряду
   // "К"»: О3 at the left, О2 at the right — the main grid has О2 left of О3). A plan is never mirrored.
   for(const v of elevation?[...VARIANTS,{swap:false,fx:-1,fy:1}]:VARIANTS){
    const ax=v.swap?s.axesY:s.axesX,ay=v.swap?s.axesX:s.axesY,sx=v.swap?s.spansY:s.spansX,sy=v.swap?s.spansX:s.spansY;
    // Half letters, half numbers («О3 К/1 О2 К» — К and К/1 are the annex's own axes, not rows): the kind of the
    // direction is the one of the axes the frame already has (Бозшаколь «Промежут. монт. схема (по КМ2)» л.3–4).
    if(!kindFits(ax,numberedX,X)||!kindFits(ay,numberedY,Y))continue;
    const ownX=ax.map((n,i)=>[n,v.fx*cumulative(sx)[i]]),ownY=ay.map((n,i)=>[n,v.fy*cumulative(sy)[i]]);
    const dx=shift(ownX,X),dy=shift(ownY,Y);
    if(dx!==null&&dy!==null){fit={...v,dx,dy,ownX,ownY};break}
   }
   if(!fit)continue;
   // A stray bubble of the other kind (a row letter among numbered axes) does not become a grid line, nor a bare
   // number among axes that all carry a letter («12» among О1…О10: a misread, a dimension or a node number).
   // An elevation adds no axes of its own: its end bubbles are not to scale.
   if(!elevation){
    for(const [n,v] of fit.ownX)if(!X.has(n)&&isNumber(n)===numberedX&&prefixFits(n,X))X.set(n,v+fit.dx);
    for(const [n,v] of fit.ownY)if(!Y.has(n)&&isNumber(n)===numberedY&&prefixFits(n,Y))Y.set(n,v+fit.dy)
   }
   offsets.set(s,{dx:fit.dx,dy:fit.dy,swap:fit.swap,fx:fit.fx,fy:fit.fy});pending=pending.filter(x=>x!==s);progress=true
  }
 }
 rejected.push(...pending);
 // Normalise so that the lowest axis is at 0 in both directions.
 const finish=map=>{
  const list=[...map].sort((a,b)=>a[1]-b[1]),min=list[0][1];
  return{names:list.map(x=>x[0]),pos:list.map(x=>Math.round(x[1]-min)),min}
 };
 const gx=finish(X),gy=finish(Y);
 for(const [s,o] of offsets)offsets.set(s,{...o,dx:o.dx-gx.min,dy:o.dy-gy.min});
 const spans=pos=>pos.slice(1).map((v,i)=>v-pos[i]);
 return{grid:{axes_x:gx.names,axes_y:gy.names,x_spans_mm:spans(gx.pos),y_spans_mm:spans(gy.pos),
  span_x_mm:gx.pos[gx.pos.length-1],span_y_mm:gy.pos[gy.pos.length-1],x_direction:"ltr",y_direction:"btt"},
  posX:new Map(gx.names.map((n,i)=>[n,gx.pos[i]])),posY:new Map(gy.names.map((n,i)=>[n,gy.pos[i]])),offsets,rejected}
}

// A plan drawn without axes and with no location plan of its own set (054-2026 КМД М1.4–М1.6: the tower of the crane platform
// +2,700…+16,100, «разработан на основании чертежа …КМ3 л.20-л.24»): put on the frame of the КМ columns of the sheets its
// note names (opts.kmFrames — from the montage scheme of the object, by axis and offset), of the same size ±6 % — as
// drawn or turned a quarter —, centre to centre. Without sheets in the note, the frames of its КМ volume, then all.
const sheetNums=t=>{const out=new Set();for(const m of String(t||"").matchAll(/л\.?\s*(\d{1,3})(?:\s*[-–]\s*(?:л\.?\s*)?(\d{1,3}))?/gu)){const a=+m[1],b=m[2]?+m[2]:a;for(let k=a;k<=Math.min(b,a+40);k++)out.add(k)}return out};
function seatOnKm(merged,placed,draft,frames){
 if(!Array.isArray(frames)||!frames.length)return;
 const at=(pos,r)=>r&&pos.has(r.ax)?pos.get(r.ax)+r.off:null;
 // the shift from the scheme's grid to the merged one, by the axes both have (the middle one)
 // (each coordinate from the nearest axis both grids have — the way the placed members go back to the scheme's grid)
 const nearMap=(list,pos)=>{const pr=(list||[]).filter(([n])=>pos.has(n));if(!pr.length)return null;
  return v=>{let b=pr[0];for(const q of pr)if(Math.abs(q[1]-v)<Math.abs(b[1]-v))b=q;return pos.get(b[0])+(v-b[1])}};
 // (by the frame's own place, each coordinate from its nearest axis both grids have, as the placed members go back: the
 // КМД grid has no row Н and Б 4 550 off — one median shift put 054 М1.3 platforms 1 350 past the КМ3 columns, guards in the air)
 const boxes=frames.map(f=>{let x0=at(merged.posX,f.x0),x1=at(merged.posX,f.x1),y0=at(merged.posY,f.y0),y1=at(merged.posY,f.y1);
  if(f.abs&&f.grid){const X=nearMap(f.grid.x,merged.posX),Y=nearMap(f.grid.y,merged.posY);
   if(X&&Y){x0=X(f.abs.x0);x1=X(f.abs.x1);y0=Y(f.abs.y0);y1=Y(f.abs.y1);
    // (a frame keeps its own size: when its two sides go from different axes whose spacing differs in the two grids — the
    // КМД grid has row Б 4 550 off from the scheme's, row А the same —, the 9 000 frame of the south 054 М1.3 platform came
    // out 4 450 and no plan fitted it, the mirrored platform was never placed: then the side nearer its axis holds and
    // the other is that plus the frame's own size)
    const keep=(list,pos,a0,a1,b0,b1)=>{const L=a1-a0;if(Math.abs((b1-b0)-L)<=Math.max(300,Math.abs(L)*0.06))return[b0,b1,null];
     // (of the two ways, the one that comes back onto the frame: a member goes back by its nearest axis of the merged grid)
     const pr=(list||[]).filter(([n])=>pos.has(n)),back=v=>{let b=pr[0];for(const q of pr)if(Math.abs(pos.get(q[0])-v)<Math.abs(pos.get(b[0])-v))b=q;return b[1]+(v-pos.get(b[0]))};
     // (and its members go back by that side's axis, all of them: by their own nearest axis the 9 000 came back 13 550)
     const ax=v=>{let b=pr[0];for(const q of pr)if(Math.abs(q[1]-v)<Math.abs(b[1]-v))b=q;return b[0]};
     const err=([u0,u1])=>Math.abs(back(u0)-a0)+Math.abs(back(u1)-a1),w0=[b0,b0+L,ax(a0)],w1=[b1-L,b1,ax(a1)];
     return err(w0)<=err(w1)?w0:w1};
    let tx,ty;[x0,x1,tx]=keep(f.grid.x,merged.posX,f.abs.x0,f.abs.x1,x0,x1);[y0,y1,ty]=keep(f.grid.y,merged.posY,f.abs.y0,f.abs.y1,y0,y1);
    if(tx||ty)f={...f,tie:{...(tx?{x:tx,x2:tx}:{}),...(ty?{y:ty,y2:ty}:{})}}}}
  return[x0,x1,y0,y1].some(v=>v===null)?null:{...f,nums:sheetNums(f.sheet),vol:(/КМ\s*(\d)/u.exec(String(f.sheet))||[])[1]||"",x0,x1,y0,y1}}).filter(Boolean);
 if(!boxes.length)return;
 const added=[],taken=new Set();
 // (Claude's structures first: a plan of the sheets of the same structure — its column bases with one mark read — is
 // not put on a frame Claude's whole structure already stands on)
 for(const c of [...placed].sort((a,b)=>Boolean(b.scheme.framed?.cols)-Boolean(a.scheme.framed?.cols))){
  const f=c.scheme.framed;if(!f||!merged.rejected.includes(c.scheme))continue;
  if(f.cols){seatCols(merged,placed,c,boxes,added,taken);continue}
  const p=(draft.pages||[]).find(q=>q.page===c.info?.page),note=p?[...(p.details?.notes||[]).map(x=>x.text),p.context?.text||""].join(" "):"";
  const ref=/основании\s+чертеж\S*\s+(?:шифра\s+)?\S*?КМ\s*(\d)((?:[\s,]*л\.?\s*\d{1,3}(?:\s*[-–]\s*(?:л\.?\s*)?\d{1,3})?)*)/u.exec(note);
  const vol=ref?ref[1]:"",nums=ref?sheetNums(ref[2]):new Set();
  const e=f.extent||{x0:0,x1:f.w_mm,y0:0,y1:f.h_mm},W=e.x1-e.x0,H=e.y1-e.y0;if(!(W>0&&H>0))continue;
  const tol=v=>Math.max(300,v*0.06);
  const fits=(list)=>{let best=null;for(const b of list){const w=b.x1-b.x0,h=b.y1-b.y0;
   for(const turn of [false,true]){const [ww,hh]=turn?[H,W]:[W,H];if(Math.abs(w-ww)>tol(w)||Math.abs(h-hh)>tol(h))continue;
    const err=Math.abs(w-ww)+Math.abs(h-hh);if(!best||err<best.err)best={b,turn,err}}}return best};
  const named=boxes.filter(b=>vol&&b.vol===vol&&(!nums.size||[...b.nums].some(n=>nums.has(n))));
  const best=fits(named)||(vol?fits(boxes.filter(b=>b.vol===vol)):null)||fits(boxes);
  if(!best||taken.has(best.b))continue;
  const cx=(best.b.x0+best.b.x1)/2,cy=(best.b.y0+best.b.y1)/2,mx=(e.x0+e.x1)/2,my=(e.y0+e.y1)/2;
  // turned: x' = −y + dx, y' = x + dy (frameOf with swap, fx −1)
  const off=best.turn?{swap:true,fx:-1,fy:1,dx:Math.round(cx+my),dy:Math.round(cy-mx)}:{dx:Math.round(cx-mx),dy:Math.round(cy-my)};
  merged.rejected.splice(merged.rejected.indexOf(c.scheme),1);merged.offsets.set(c.scheme,off);
  c.framedOn={name:best.b.sheet,level:null,rects:[{x0:best.b.x0,x1:best.b.x1,y0:best.b.y0,y1:best.b.y1}],...best.b,byKm:true}
 }
 placed.push(...added)
}
// A structure Claude gave in the mm of its own frame (claudeLocal): its columns' frame on a КМ frame of the same size
// (±6 %, as drawn or turned), the way round that brings what stands beside the columns (the stair) where the КМ sheet
// has it (`ext` — how far the КМ members of that sheet reach past its columns: КМ3 л.12–15 one platform has its stair
// on the west, the other on the east — mirrored); and the same on every frame of that sheet of the same size.
function seatCols(merged,placed,c,boxes,added,taken){
 const f=c.scheme.framed,W=f.cols.x1-f.cols.x0,H=f.cols.y1-f.cols.y0,e=f.extent;
 const tol=v=>Math.max(300,v*0.06);
 const ways=[];for(const swap of [false,true])for(const fx of [1,-1])for(const fy of [1,-1])ways.push({swap,fx,fy});
 const offOf=(b,w)=>{const corners=[[0,0],[W,H]].map(([x,y])=>{const u=w.swap?y:x,v=w.swap?x:y;return[w.fx*u,w.fy*v]});
  return{...(w.swap?{swap:true}:{}),fx:w.fx,fy:w.fy,dx:Math.round(b.x0-Math.min(corners[0][0],corners[1][0])),dy:Math.round(b.y0-Math.min(corners[0][1],corners[1][1]))}};
 const fit=b=>{const w=b.x1-b.x0,h=b.y1-b.y0;let best=null;
  for(const way of ways){const [ww,hh]=way.swap?[H,W]:[W,H];if(Math.abs(w-ww)>tol(w)||Math.abs(h-hh)>tol(h))continue;
   const off=offOf(b,way),pts=[[e.x0,e.y0],[e.x1,e.y1]].map(([x,y])=>frameOf(off,x,y));
   const m={l:b.x0-Math.min(pts[0][0],pts[1][0]),r:Math.max(pts[0][0],pts[1][0])-b.x1,b:b.y0-Math.min(pts[0][1],pts[1][1]),t:Math.max(pts[0][1],pts[1][1])-b.y1};
   // (and its columns on the КМ columns: the tower's 0 / 8600 / 12230 the right way up)
   const cols=(f.pts||[]).reduce((a,[x,y])=>{const [X,Y]=frameOf(off,x,y);return a+((b.cols||[]).length?Math.min(2000,...b.cols.map(([u,v])=>Math.hypot(b.x0+u-X,b.y0+v-Y))):0)},0);
   const x=b.ext||{l:0,r:0,b:0,t:0},err=Math.abs(w-ww)+Math.abs(h-hh)+cols+["l","r","b","t"].reduce((a,k)=>a+Math.abs(Math.max(0,m[k])-x[k]),0)+(way.fx<0)+(way.fy<0)+(way.swap?1:0);
   if(!best||err<best.err)best={b,off,err}}return best};
 const all=boxes.map(fit).filter(Boolean).sort((a,b)=>a.err-b.err);if(!all.length)return;
 const best=all[0],same=all.filter(a=>a.b.sheet===best.b.sheet);
 same.forEach((a,k)=>{const scheme=k?{...c.scheme}:c.scheme;taken.add(a.b);
  if(!k)merged.rejected.splice(merged.rejected.indexOf(c.scheme),1);merged.offsets.set(scheme,a.off);
  const on={name:a.b.sheet,level:null,rects:[{x0:a.b.x0,x1:a.b.x1,y0:a.b.y0,y1:a.b.y1}],...a.b,byKm:true};
  if(!k)c.framedOn=on;else added.push({...c,scheme,info:{...c.info,index:c.info.index+"·"+(k+1)},framedOn:on})})
}

// A plan drawn without axes (a platform standing on its own: «Схема расположения балок на отм. +5,500; +11,100») goes
// on the outline of the same size on the location plan («Схема расположения площадок, лестниц, крылец»), centre to
// centre; of outlines of about the same size the one whose level the plan names first, then the closest in size.
function seatFramed(merged,placed,draft){
 const outlines=[];
 for(const p of draft.pages||[])for(const s of p.schemes||[]){
  const off=merged.offsets.get(s);if(!off||!(s.footprints||[]).length)continue;
  for(const f of s.footprints){
   const rects=f.rects.map(r=>{const [ax,ay]=frameOf(off,r.x0_mm,r.y0_mm),[bx,by]=frameOf(off,r.x1_mm,r.y1_mm);return{x0:Math.min(ax,bx),x1:Math.max(ax,bx),y0:Math.min(ay,by),y1:Math.max(ay,by)}});
   outlines.push({name:f.mark||f.name,level:f.level_mm,rects,x0:Math.min(...rects.map(r=>r.x0)),x1:Math.max(...rects.map(r=>r.x1)),y0:Math.min(...rects.map(r=>r.y0)),y1:Math.max(...rects.map(r=>r.y1))})
  }
 }
 if(!outlines.length)return;
 const added=[];
 const cover=(o,x,y,w,h)=>o.rects.reduce((a,r)=>a+Math.max(0,Math.min(r.x1,x+w)-Math.max(r.x0,x))*Math.max(0,Math.min(r.y1,y+h)-Math.max(r.y0,y)),0);
 for(const c of placed){
  const f=c.scheme.framed;if(!f||!merged.rejected.includes(c.scheme))continue;
  // The plan with what is drawn beside it (its stair) is matched against the outline, as drawn or mirrored (a twin
  // platform has its stair on the other side).
  const e=f.extent||{x0:0,x1:f.w_mm,y0:0,y1:f.h_mm},W=e.x1-e.x0,H=e.y1-e.y0,tol=v=>Math.max(400,v*0.12);
  // The outline may hold more than the plan (a stair drawn with its platform in one hatch): the plan goes where it
  // covers the hatch best — centred, or to a side or a corner of the outline.
  // The box found is where the extent lies: as drawn x' = x + dx, mirrored x' = −x + dx.
  const placeOf=b=>({dx:Math.round(b.fx>0?b.x-e.x0:b.x+e.x1),dy:Math.round(b.fy>0?b.y-e.y0:b.y+e.y1),...(b.fx<0?{fx:-1}:{}),...(b.fy<0?{fy:-1}:{})});
  const seat=list=>{let best=null;
  for(const o of list){
   const w=o.x1-o.x0,h=o.y1-o.y0;
   if(W>w+tol(W)||H>h+tol(H)||W<w*0.6||H<h*0.6)continue;
   const exact=Math.abs(w-W)<=tol(W)&&Math.abs(h-H)<=tol(H);
   // A smaller plan in a larger outline must still fill most of its hatch (a stair of 2200×2500 is not the stair tower).
   const area=o.rects.reduce((a,r)=>a+(r.x1-r.x0)*(r.y1-r.y0),0);
   if(!exact&&W*H<area*0.6)continue;
   for(const fx of [1,-1])for(const fy of [1,-1])for(const x of [(o.x0+o.x1-W)/2,o.x0,o.x1-W])for(const y of [(o.y0+o.y1-H)/2,o.y0,o.y1-H]){
    const share=cover(o,x,y,W,H)/(W*H);if(share<0.7)continue;
    // How well the parts of the plan (frame, flights) and the hatch fill each other.
    const at=placeOf({x,y,fx,fy}),parts=(e.shapes||[{x0:e.x0,x1:e.x1,y0:e.y0,y1:e.y1}]).map(r=>{const [a,b]=[at.fx||1,at.fy||1];const xs=[a*r.x0+at.dx,a*r.x1+at.dx],ys=[b*r.y0+at.dy,b*r.y1+at.dy];return{x0:Math.min(...xs),x1:Math.max(...xs),y0:Math.min(...ys),y1:Math.max(...ys)}});
    const both=parts.reduce((a,r)=>a+cover(o,r.x0,r.y0,r.x1-r.x0,r.y1-r.y0),0),own=parts.reduce((a,r)=>a+(r.x1-r.x0)*(r.y1-r.y0),0);
    const fill=both/own+both/area;
    const score=[(f.levels_mm||[]).includes(o.level)?0:1,exact?0:1,-Math.round(fill*50),Math.abs(w-W)+Math.abs(h-H),(fx<0)+(fy<0)];
    const k=best?score.findIndex((v,i)=>v!==best.score[i]):-1;
    if(!best||k>=0&&score[k]<best.score[k])best={score,o,x,y,fx,fy}
   }
  }
  return best};
  const place=placeOf;
  const best=seat(outlines);
  if(!best)continue;
  merged.rejected.splice(merged.rejected.indexOf(c.scheme),1);
  merged.offsets.set(c.scheme,place(best));
  c.framedOn=best.o;
  // The same structure built twice (two platforms of one name on the location plan): the plan on each of them.
  const twins=outlines.filter(o=>o!==best.o&&o.name&&o.name===best.o.name);
  twins.forEach((o,k)=>{const b=seat([o]);if(!b)return;
   const scheme={...c.scheme},twin={...c,scheme,info:{...c.info,index:c.info.index+"·"+(k+2)},framedOn:o};
   merged.offsets.set(scheme,place(b));added.push(twin)})
 }
 placed.push(...added);
 // A structure whose plans name no level («Схема расположения балок» of a platform): the highest level mark on the
 // sheets of the plans put on the same outline (the section beside them: «+4,700»).
 const groups=new Map();
 for(const c of placed)if(c.framedOn){(groups.get(c.framedOn)||groups.set(c.framedOn,[]).get(c.framedOn)).push(c)}
 for(const list of groups.values()){
  const pages=new Set(list.map(c=>c.info?.page));
  // Also the levels the other plans of the structure name (a base plan of the platform: its columns up to +16,100).
  const marks=[...(draft.pages||[]).filter(p=>pages.has(p.page)).flatMap(p=>p.levelMarks||[]),...list.flatMap(c=>c.scheme.framed.levels_mm||[])].filter(z=>z>0);
  if(!marks.length)continue;
  const top=Math.max(...marks),levels=[...new Set([0,...marks])].sort((a,b)=>a-b);
  for(const c of list){c.structureLevels=levels;if(!(c.scheme.framed.levels_mm||[]).length&&!Number.isFinite(c.scheme.levelNotes?.z1_mm))c.structureLevel=top}
 }
}

/*
 * draft: stored ai-scheme-draft data ({pages:[{page,schemes}]}); ai: Claude result or null;
 * heights: {"page:index":{z0_mm,z1_mm}} entered by the engineer (override AI).
 */
/*
 * Everything known about each shipping mark across the set: levels and length from assembly
 * views, quantity and mass from "Требуется" tables, profile from КМ lists, then what Claude
 * read from tables drawn without text. Values found in the PDF text win over the AI.
 */
// КМ and КМД number marks independently, so the same text is two different marks.
// Several КМ volumes in one set (КМ1 — the main shop, КМ2 — the annexes) number their marks each from 1: «К1» of
// КМ1 and «К1» of КМ2 are different columns. With more than one volume a КМ mark is kept per volume.
const scopeOf=(docType,volume="")=>docType==="КМ"?volume||"КМ":"КМД";
const volumeOf=p=>{const m=/КМ\s*(\d{1,2})(?!\d)/u.exec(String(p?.sheet?.stamp?.code||""))||/КМ\s*(\d{1,2})(?![\dД])/u.exec(String(p?.sourceName||""));return m?"КМ"+m[1]:""};
const markKey=(scope,mark)=>scope+"|"+normMark(mark);
// The plates of a member's views with the rows of its specification: a row of a plate «−b×t» (the less of the two is
// the thickness) fits a plate as thick (±1,5 mm) whose width and height seen fit its width and length (±6 mm); the rows
// with pieces left first. → [{at, t, z, x, pos?, section?, h_mm? (its height by the row, seen in plan only), from,
// approx?}], mm.
function platesBySpec(plates,rows){
 const PLATE=/^[-−–]\s*(\d+(?:[.,]\d+)?)\s*[хx×*]\s*(\d+(?:[.,]\d+)?)/iu,num=v=>Number(String(v).replace(",","."));
 const list=rows.map(r=>{const m=PLATE.exec(String(r.section||"").trim());if(!m)return null;const a=num(m[1]),b=num(m[2]);return{r,t:Math.min(a,b),b:Math.max(a,b),L:Number(r.length_mm)||0,left:Number(r.count)||0}}).filter(Boolean);
 const near=(a,b)=>b>0&&Math.abs(a-b)<=6;
 return plates.map(p=>{
  const w=p.x_mm?p.x_mm[1]-p.x_mm[0]:null,h=p.z_mm?p.z_mm[1]-p.z_mm[0]:null;
  const fit=list.filter(o=>Math.abs(o.t-p.t_mm)<=1.5&&(w===null||h===null?[w??h].every(v=>near(v,o.b)||near(v,o.L)):near(w,o.b)&&near(h,o.L)||near(w,o.L)&&near(h,o.b)));
  const o=fit.sort((a,b)=>(b.left>0)-(a.left>0))[0];if(o)o.left--;
  const hSpec=o&&h===null&&w!==null?(near(w,o.b)?o.L:o.b):null;
  return{at:p.at_mm,t:p.t_mm,z:p.z_mm||null,x:p.x_mm||null,...(o?{pos:o.r.pos??null,section:o.r.section}:{}),...(hSpec?{h_mm:hSpec}:{}),from:p.from,...(p.approx?{approx:true}:{})}
 })
}
// The gussets of a mark's sheet (src/ai-holes-extract.js sheetPlates — an outline in one view, two lines in the other)
// with the plates of its specification: as thick (±1,5 mm), the outline's sides as the plate's width and length (±8 mm or
// 4 %: its corners cut inside them). When the specification lists plates and none is as thick, the outline is not a
// gusset (an angle's leg, a part of another kind); one as thick of other sizes (a size read wrong) leaves it unnamed.
function gussetsBySpec(gussets,rows){
 const PLATE=/^[-−–]\s*(\d+(?:[.,]\d+)?)\s*[хx×*]\s*(\d+(?:[.,]\d+)?)/iu,num=v=>Number(String(v).replace(",","."));
 const list=rows.map(r=>{const m=PLATE.exec(String(r.section||"").trim());if(!m)return null;const a=num(m[1]),b=num(m[2]);return{r,t:Math.min(a,b),b:Math.max(a,b),L:Number(r.length_mm)||0}}).filter(Boolean);
 const near=(a,b)=>b>0&&Math.abs(a-b)<=Math.max(8,b*0.04);
 return gussets.map(q=>{
  const A=q.at_mm[1]-q.at_mm[0],cs=q.poly.map(e=>e[1]),C=Math.max(...cs)-Math.min(...cs);
  const o=list.find(o=>Math.abs(o.t-q.t_mm)<=1.5&&(near(A,o.L)&&near(C,o.b)||near(A,o.b)&&near(C,o.L)));
  if(list.length&&!o&&!list.some(o=>Math.abs(o.t-q.t_mm)<=1.5))return null;
  return{at:q.at_mm,plane:q.plane,poly:q.poly,t:q.t_mm,...(q.plane==="план"?{edge:q.edge,depth:q.depth_mm}:{x:q.x_mm}),...(o?{pos:o.r.pos??null,section:o.r.section}:{}),...(q.view?{view:q.view}:{})}
 }).filter(Boolean)
}
// The holes of a gusset: the signs in a part on the member (drill views, 1 in the fourth place) of the view its outline
// is drawn in (its title, as long), inside the outline (2 mm on its line) — [along, across, Ø] as the member's holes.
function gussetHoles(gussets,drill){
 const inside=(poly,x,y)=>{let w=false;for(let i=0,j=poly.length-1;i<poly.length;j=i++){const [ax,ay]=poly[i],[bx,by]=poly[j];if(ay>y!==by>y&&x<(bx-ax)*(y-ay)/(by-ay)+ax)w=!w}
  if(w)return true;
  for(let i=0,j=poly.length-1;i<poly.length;j=i++){const [ax,ay]=poly[j],[bx,by]=poly[i],dx=bx-ax,dy=by-ay,l2=dx*dx+dy*dy,t=l2?Math.max(0,Math.min(1,((x-ax)*dx+(y-ay)*dy)/l2)):0;if(Math.hypot(ax+t*dx-x,ay+t*dy-y)<=2)return true}
  return false};
 for(const g of gussets){if(!g.view||!Array.isArray(g.poly)||g.poly.length<3)continue;const len=g.length_mm;
  const holes=(drill||[]).filter(v=>v.view===g.view&&(!(len>0)||Math.abs((v.length_mm||0)-len)<=Math.max(10,len*0.01))).flatMap(v=>v.holes).filter(h=>h[3]&&inside(g.poly,h[0],h[1]));
  const own=[];for(const h of holes)if(!own.some(o=>Math.abs(o[0]-h[0])<=1&&Math.abs(o[1]-h[1])<=1))own.push([h[0],h[1],h[2]]);
  delete g.length_mm;if(own.length)g.holes=own.slice(0,40)}
 return gussets
}
// A group drawing's holes for each of its marks (src/ai-sheet-extract.js markLengths, the view's spans): the drawing is
// of the mark whose span between the holes at its ends is the drawn one; another mark's holes at the far end move by the
// difference of the spans, its member as much longer; its middle off the middle between its axes by half the difference
// of its ends (ГПЭС К138 «240 · 5560 · 200» under К137 «300 · 6900 · 300»: the holes at 70 from its plates, the plates
// 170 and 130 off its axes). Holes in the middle of it (a node) — the view kept as drawn.
function groupDrill(v,mark,views){
 // (the spans of its own view, else of the view of the same marks — another view of the group, ГПЭС «Вид Е» of
 // «К85, К87»: the holes of the drawn one's span, К85 4620; К87's 250 nearer)
 const sv=(views||[]).find(x=>x.title===v.title&&x.spans)||(views||[]).find(x=>x.spans?.[mark]&&(v.marks||[]).length>1&&(v.marks||[]).every(m=>(x.marks||[]).includes(m))),own=sv?.spans?.[mark];if(!own?.length||!v.holes?.length)return null;
 const L=Number(v.length_mm)||0,at=v.holes.map(h=>h.at_mm);if(!(L>0)||at.some(a=>a>L*0.25&&a<L*0.75))return null;
 const start=at.filter(a=>a<=L/2),end=at.filter(a=>a>L/2);if(!start.length||!end.length)return null;
 const outer=Math.max(...end)-Math.min(...start),inner=Math.min(...end)-Math.max(...start),all=Object.values(sv.spans).flat();
 const base=all.find(o=>Math.abs(o.span-outer)<=2)||all.find(o=>Math.abs(o.span-inner)<=2);
 // (no span drawn as the view measures it — its places from the rows of two marks, «К151, К154» of ГПЭС л. 81: 60 from
 // the start by К151's row, its length К154's —: a mark whose row adds up to its own length, the holes at each end in
 // one place along, at its row's ends; K154 «50 · 7220 · 50» of 7320 — at 50 and 7270)
 if(!base){const len=Number(sv.lengths?.[mark])||0,one=a=>Math.max(...a)-Math.min(...a)<=3,r=own.find(o=>len>0&&Math.abs(o.a+o.span+o.b-len)<=2);
  if(!r||!one(start)||!one(end))return null;
  return{length_mm:len,holes:v.holes.map(h=>({...h,at_mm:h.at_mm>L/2?r.a+r.span:r.a}))}}
 const m=own.slice().sort((p,q)=>Math.abs(p.c-base.c)-Math.abs(q.c-base.c))[0],d=m.span-base.span,center=(m.a-m.b)/2;
 // (rows from end to end — the outer holes drawn at the first size of the drawn mark's row from the start, ГПЭС «К152,
 // К157, К158» л. 81: «60 · 7590 · 70», the holes 60 from the end —: each mark's outer holes at its own row's inner ends,
 // its length the row's; К157 «50 · 7220 · 50» — at 50 and 7270 of 7320. Rows from the axes, the holes off them — as below)
 if(Math.abs(Math.min(...start)-base.a)<=2){const s0=Math.min(...start),e1=Math.max(...end);
  return{length_mm:m.a+m.span+m.b,holes:v.holes.map(h=>({...h,at_mm:h.at_mm>L/2?m.a+m.span+(h.at_mm-e1):m.a+(h.at_mm-s0)}))}}
 if(!d&&!center)return null;
 return{length_mm:L+d,holes:v.holes.map(h=>({...h,at_mm:h.at_mm>L/2?h.at_mm+d:h.at_mm})),...(center?{center_mm:center}:{})}
}
// The sections of the members of a welded frame read off an elevation (src/ai-section-extract.js: posts and crossbars):
// each the part of its assembly sheet as long as it (within 18 %: a crossbar's part is cut between the posts' faces) —
// ГПЭС В245: posts Тр.□160×5 2062, the crossbar Тр.□100×4 1020 —, else the mark's section.
function frameProfiles(members,cat){
 const rows=(cat?.parts?.rows||[]).filter(r=>r.section&&r.length_mm>0&&!/^[-−–]|^(?:уголок|∟|L)\s*\d/iu.test(String(r.section).trim()));
 return members.map(m=>{if(m[5])return m;const len=Math.hypot(m[2]-m[0],m[3]-m[1]);
  const best=rows.map(r=>({r,d:Math.abs(r.length_mm-len)/Math.max(len,1)})).filter(x=>x.d<=.18).sort((a,b)=>a.d-b.d)[0];
  return[...m.slice(0,5),best?best.r.section:cat?.profile||""]})
}
// «Требуется» of an assembly sheet copied from another sheet with its marks (053 КМД л.80 «Колонна П6-3, П5-3» says
// П1-3, П2-3 of л.69 under it; an analysis before the rule of ai-sheet-extract named the specification by it — П1-3 twice,
// no П6-3, П5-3): the marks of the stamp, in order, the second of a pair of one mass with the parts of the first
// (mirrored, «обратна») — the engineer 09.12.2026 «П1-3»
function stampSlip(p){const sh=p?.sheet;if(p?.docType!=="КМД сборочные"||!sh?.spec?.length)return p;
 const ttl=stampNames(sh.stamp?.name).map(r=>r.mark);if(ttl.length<1||sh.spec.length!==ttl.length||sh.spec.some(r=>ttl.includes(r.mark)))return p;
 if(!sh.spec.every(r=>/-\d/u.test(r.mark)===/-\d/u.test(ttl[0])))return p;
 const spec=sh.spec.map((r,i)=>({...r,mark:ttl[i],read_as:r.mark,sheet_slip:"Требуется"}));
 for(const r of spec)if(!(r.parts||[]).length){const o=spec.find(x=>x!==r&&(x.parts||[]).length&&(r.same&&x.mark===r.same||Number(x.mass_kg)>0&&Number(x.mass_kg)===Number(r.mass_kg)));if(o)Object.assign(r,{parts:o.parts.map(x=>({...x})),parts_by:o.mark,mirror:true,profile:r.profile||o.profile,mass_kg:r.mass_kg||o.mass_kg,length_mm:r.length_mm||o.length_mm})}
 const req=(sh.required||[]).length===ttl.length&&!(sh.required||[]).some(r=>ttl.includes(r.mark))?sh.required.map((r,i)=>({...r,mark:ttl[i],read_as:r.mark})):sh.required;
 return{...p,sheet:{...sh,spec,required:req}}}
// The views of an assembly sheet titled with the marks of another sheet (055 КМД л.17 «Прогон покрытия У98, У99» —
// its main view titled «У96, У97 (Обр. У96)», the title of л.16 copied): the places, plates and holes of its views went
// to У96, which л.16 had given already, and У98, У99 stood without a part of the sheet — 384 of 579 кг. The marks of
// the stamp when none of the views' marks is of the stamp and every one of them is the stamp of another sheet of the
// draft (the engineer 13.12.2026 «иди по маркам»).
function viewSlip(p,elsewhere){const sh=p?.sheet;if(p?.docType!=="КМД сборочные"||!sh)return p;
 const ttl=stampNames(sh.stamp?.name).map(r=>r.mark);if(!ttl.length)return p;
 const vm=[...new Set([...(sh.views||[]).flatMap(v=>v.marks||[]),...(sh.place||[]).map(m=>m.mark),...(sh.plates||[]).map(m=>m.mark)].filter(Boolean))];
 if(!vm.length||vm.some(m=>ttl.includes(m))||!vm.every(m=>elsewhere.has(m)))return p;
 const to=m=>{const i=vm.indexOf(m);return i>=0?ttl[Math.min(i,ttl.length-1)]:m};
 const ren=a=>Array.isArray(a)?a.map(m=>({...m,mark:to(m.mark),read_as:m.mark,sheet_slip:"вид"})):a;
 const views=(sh.views||[]).map(v=>({...v,marks:(v.marks||[]).map(to),read_as:v.marks}));
 const drill=sh.drill&&Array.isArray(sh.drill.views)?{...sh.drill,views:sh.drill.views.map(v=>({...v,marks:(v.marks||[]).map(to)}))}:sh.drill;
 return{...p,sheet:{...sh,views,place:ren(sh.place),plates:ren(sh.plates),drill,view_slip:vm}}}
// The marks of one assembly sheet that share their parts (the engineer 11.12.2026 «Добей веса которых не хватает по
// каждой марке»): (1) a mark of «Требуется» the specification has no rows for and another mark of the same mass has —
// its twin, mirrored: П92-1 of П91-1, 053 КМД л.49.2, 2 278 кг each; (2) a mark «по» another with a few rows of its own —
// those rows instead of the other's rows of their section and nearest length, the rest the other's: П89-1 «по П87-1»
// with поз. 47–49 for поз. 30, 29, 9 (2 316 = 2 320 − 3,5 кг), it had the 3 rows only; П90-1 «по П89-1» the same.
// The mass of a row of a specification: its own, else a plate −W×t or an angle L A×(B×)t by its size (kg, all pieces).
const rowKg=r=>{const n=Number(r.count)||1,L=Number(r.length_mm)||0,s=String(r.section||"").replace(/[×xх*]/gu,"x").replace(/\s+/gu,"");
 if(Number(r.mass_kg)>0)return r.mass_kg*n;let m;
 if((m=/^[−–—-](\d+)x(\d+(?:[.,]\d+)?)$/u.exec(s))&&L>0)return +m[1]*parseFloat(m[2].replace(",","."))*L*7.85e-6*n;
 if((m=/^[LL∟](\d+)x(?:(\d+)x)?(\d+(?:[.,]\d+)?)$/u.exec(s))&&L>0){const a=+m[1],b=+(m[2]||m[1]),t=parseFloat(m[3].replace(",","."));return(a+b-t)*t*L*7.85e-6*n}
 return null};
const secKey=x=>String(x||"").toLowerCase().replace(/[×xх*]/gu,"x").replace(/[−–—-]/gu,"-").replace(/\s+/gu,"");
function sheetTwins(p){const sh=p?.sheet;if(p?.docType!=="КМД сборочные"||!sh?.spec?.length)return p;
 const has=e=>(e?.parts||[]).some(r=>r.section||r.pos!=null);let spec=sh.spec,ch=false;
 // A mark of a family the stamp names that the reading cut to the family on a sheet of tiered marks: its tier as read.
 // And the family's other tiers, twins of the tiers of the mark it is made by on that sheet. (053 КМД л.22 «Колонна П22,
 // П23»: «П23-1» read and cut to «П23» — no placed column takes the rows of «П23», П23-1 stood with the body only, 2 282
 // of 3 096 кг; П23-2 is not in the table read — the twin of П22-2 1 289 кг, as the register gives it, 12.12.2026)
 {const tier=m=>(/-(\d+)$/u.exec(String(m||""))||[])[1]||"",fam=m=>String(m||"").replace(/-\d+$/u,"");
  const named=new Set(stampNames(sh.stamp?.name).map(r=>r.mark));
  if(spec.some(e=>tier(e.mark))&&spec.some(e=>!tier(e.mark))){const cut=[];
   spec=spec.map(e=>{const by=e.parts_by||e.same;if(tier(e.mark)||!named.has(e.mark)||fam(e.read_as)!==e.mark||!tier(e.read_as)||!by||fam(by)===e.mark||spec.some(o=>o.mark===e.read_as))return e;
    ch=true;cut.push({mark:e.read_as,by});return{...e,mark:e.read_as,read_as:e.mark,tier_restored:true}});
   for(const c of cut)for(const o of spec){const t=tier(o.mark),m=fam(c.mark)+"-"+t;
    if(!t||fam(o.mark)!==fam(c.by)||o.mark===c.by||!has(o)||!(Number(o.mass_kg)>0)||spec.some(x=>x.mark===m))continue;
    spec=[...spec,{mark:m,profile:o.profile,mass_kg:Number(o.mass_kg),length_mm:o.length_mm,parts:o.parts.map(x=>({...x})),parts_by:o.mark,same:o.mark,mirror:true,twin_of_tier:c.mark}];ch=true}}}
 const own=spec.filter(e=>e.same&&!e.parts_by&&has(e)).map(e=>{const b=spec.find(o=>o.mark===e.same&&o!==e);
  if(!b||!has(b)||b.parts_by===e.mark||e.parts.length*2>b.parts.length)return e;
  const rows=b.parts.map(r=>({...r})),used=new Set();let dm=0;
  // (a plate takes the place of a plate of its thickness and nearest size: П80 −405×16 for П78 поз. 3 −460×16, 053 КМД л.46)
  const pl=x=>{const m=/^-(\d+)x(\d+(?:[.,]\d+)?)$/u.exec(secKey(x));return m?{w:+m[1],t:m[2]}:null};
  for(const r of e.parts){const k=secKey(r.section),pr=pl(r.section);let best=-1,d=Infinity;
   rows.forEach((x,i)=>{if(used.has(i)||!k||!(x.length_mm>0&&r.length_mm>0))return;const px=pl(x.section);
    const dd=pr&&px?(px.t===pr.t?Math.abs(px.w-pr.w)/pr.w+Math.abs(x.length_mm-r.length_mm)/r.length_mm:Infinity):secKey(x.section)===k?Math.abs(x.length_mm-r.length_mm)/r.length_mm:Infinity;
    if(dd<=.35&&dd<d){d=dd;best=i}});
   dm+=(rowKg(r)??NaN)-(best>=0?rowKg(rows[best])??NaN:0);
   if(best>=0){rows[best]={...r};used.add(best)}else rows.push({...r})}
  // (only when the masses of «Требуется» agree — П22-2 053 КМД л.21 «по П22-1» with its own 7 rows is 1 289 кг, not
  // the 3 096 of П22-1 with them: its rows are its own)
  const mb=Number(b.mass_kg)||0,me=Number(e.mass_kg)||0;if(!(mb>0&&me>0&&Math.abs(mb+dm-me)<=Math.max(.03*me,4)))return e;
  ch=true;return{...e,parts:rows,parts_merged:b.mark,own_rows:e.parts.map(r=>r.pos)}});
 if(ch){const by=new Map(own.map(e=>[e.mark,e]));spec=spec.map(e=>by.get(e.mark)||e).map(e=>e.parts_by&&by.get(e.parts_by)?.parts_merged?{...e,parts:by.get(e.parts_by).parts.map(r=>({...r}))}:e)}
 const req=sh.required||[],mass=m=>Number(req.find(r=>r.mark===m)?.mass_kg)||0;
 // (a sheet of a few marks only: on 053 КМД л.30-32 of 41 marks one mass is not one mark)
 if(req.length<=4)for(const r of req){if(spec.some(e=>e.mark===r.mark)||!(mass(r.mark)>0))continue;
  const o=spec.filter(e=>has(e)&&!e.parts_by&&(mass(e.mark)||Number(e.mass_kg))===mass(r.mark));
  if(o.length!==1)continue;
  spec=[...spec,{mark:r.mark,profile:o[0].profile,mass_kg:mass(r.mark),length_mm:o[0].length_mm,parts:o[0].parts.map(x=>({...x})),parts_by:o[0].mark,same:o[0].mark,mirror:true,twin_of_required:true}];ch=true}
 return ch?{...p,sheet:{...sh,spec}}:p}
function buildCatalog(draft,ai=null){
 if((draft.pages||[]).some(p=>stampSlip(p)!==p))draft={...draft,pages:draft.pages.map(stampSlip)};
 {const st=new Map();for(const p of draft.pages||[])if(p?.docType==="КМД сборочные")for(const r of stampNames(p.sheet?.stamp?.name))st.set(r.mark,(st.get(r.mark)||0)+1);
  const vs=p=>{const own=new Set(stampNames(p?.sheet?.stamp?.name).map(r=>r.mark));return viewSlip(p,new Set([...st.keys()].filter(m=>!own.has(m))))};
  if((draft.pages||[]).some(p=>vs(p)!==p))draft={...draft,pages:draft.pages.map(vs)}}
 if((draft.pages||[]).some(p=>sheetTwins(p)!==p))draft={...draft,pages:draft.pages.map(sheetTwins)};
 const map=new Map();
 const volumes=new Set((draft.pages||[]).filter(p=>p.docType==="КМ").map(volumeOf).filter(Boolean));
 map.multi=volumes.size>1;
 const scopeAt=p=>scopeOf(p.docType,map.multi?volumeOf(p):"");
 let scope="КМД";
 const entry=mark=>{const k=markKey(scope,mark);if(!map.has(k))map.set(k,{mark,doc:scope,z0_mm:null,z1_mm:null,length_mm:null,profile:"",steel:"",count:null,mass_kg:null,levelsFrom:"",sources:[]});return map.get(k)};
 const where=p=>(p.sourceName||"PDF")+", лист "+(p.pdfPage||p.page);
 for(const p of draft.pages||[]){
  const sheet=p.sheet||{};scope=scopeAt(p);
  for(const v of sheet.views||[])for(const mark of v.marks){
   const e=entry(mark);
   if(v.z0_mm!==null&&v.z1_mm!==null&&v.z1_mm>v.z0_mm&&e.z0_mm===null){e.z0_mm=v.z0_mm;e.z1_mm=v.z1_mm;e.levelsFrom="PDF";
    // (the overall size drawn, apart from the levels: a check of them — the length of a levelled view is their difference)
    if(v.length_mm>1000&&!/^наибольшее/u.test(v.length_how||""))e.drawn_length_mm=v.length_mm}
   // A single level on a member's view is the level of that member.
   if(v.levels?.length===1&&e.view_level_mm===undefined)e.view_level_mm=v.levels[0];
   // A column's length is the distance between its levels; otherwise the largest dimension of the view — of a group
   // drawing, the mark's own row «для К114» (src/ai-sheet-extract.js markLengths).
   // (a length that is only the largest number of a view gives way to a sure one of another view of the mark: ГПЭС К140,
   // «4047» of a view of its own under the «7500 для К140» of its group drawing)
   const own=v.lengths?.[mark],levelled=v.z1_mm!==null&&v.z0_mm!==null&&v.z1_mm>v.z0_mm,weak=!levelled&&!own&&/^наибольшее/u.test(v.length_how||"");
   if(e.length_mm===null||e.lengthWeak&&!weak&&(levelled||own||v.length_mm>0)){e.length_mm=levelled?v.z1_mm-v.z0_mm:own||v.length_mm;delete e.length_ambiguous;
    if(e.length_mm!==null&&e.length_mm!==undefined){e.lengthFrom=where(p)+" · вид «"+v.title+"»"+(levelled?" (между отметками)":own?" (размер «для "+mark+"»)":v.length_how?" ("+v.length_how+")":"");if(weak)e.lengthWeak=true;else delete e.lengthWeak}
    // No overall dimension drawn: the largest number of the view, the others kept — the size is ambiguous.
    if(!levelled&&!own&&v.length_candidates?.length>1)e.length_ambiguous=v.length_candidates.slice(0,4)}
   e.sources.push(where(p)+" · вид «"+v.title+"»")
  }
  // Geometric scheme of a truss: its lattice, for drawing it as a truss and seating it on its supports.
  for(const t of p.trusses||[]){const e=entry(t.mark);if(!e.truss&&t.members?.length){e.truss={span_mm:t.span_mm,kind:t.kind,left:t.left,right:t.right,height_left_mm:t.height_left_mm,height_right_mm:t.height_right_mm,
   members:t.members.map(m=>[m.x0,m.z0,m.x1,m.z1,m.role==="верхний пояс"?"top":m.role==="нижний пояс"?"bottom":m.role==="стойка"?"post":"diag",m.profile||""])};e.sources.push(where(p)+" · геометрическая схема фермы")}}
  // Column base details: anchor bolts and the hole in the base plate, as the base sheet writes them.
  for(const b of p.baseDetails||[]){const e=entry(b.mark);if(!e.base_detail){e.base_detail={...b,source:where(p)};e.sources.push(where(p)+" · база колонны")}}
  // Wall rails off the axis: the chain from the outer face of the rail to the axis in a node section.
  for(const r of p.railOffsets||[]){const e=entry(r.mark);(e.rail_offsets=e.rail_offsets||[]);if(!e.rail_offsets.some(x=>x.axis===r.axis)){e.rail_offsets.push({...r,source:where(p)});e.sources.push(where(p)+" · привязка ригеля к оси "+r.axis)}}
  // A two-branch column: branches, lattice and upper part, as its sheet draws them.
  for(const c of p.columnDetails||[]){const e=entry(c.mark);if(!e.column_detail){e.column_detail={...c,source:where(p)};e.sources.push(where(p)+" · двухветвевая колонна")}}
  // The stamp of an assembly sheet says what its marks are («Колонна Ф52, Ф53», «Распорка Ф76-Ф81»): on sets where one
  // letter indexes every mark, the only word on the kind of each.
  if(!/схема|план\s|разрез|узл/iu.test(sheet.stamp?.name||""))for(const r of stampNames(sheet.stamp?.name)){const e=entry(r.mark);if(!e.name){e.name=r.name;e.nameFrom=where(p)+" · штамп";e.sources.push(e.nameFrom)}}
  for(const r of sheet.required||[]){const e=entry(r.mark);if(e.count===null)e.count=r.count;if(e.mass_kg===null&&r.mass_kg)e.mass_kg=r.mass_kg;e.sources.push(where(p)+" · «Требуется»")}
  for(const r of sheet.elements||[]){const e=entry(r.mark);if(!e.profile&&r.profile){e.profile=r.profile;e.profileFrom=where(p)+" · ведомость элементов";if(r.profile_standard)e.profile_standard=r.profile_standard}if(!e.steel&&r.steel)e.steel=r.steel;e.sources.push(where(p)+" · ведомость элементов")}
  // Specification of an assembly drawing: the main profile and the mass of the mark.
  // The profile of a shipping mark is the assembly sheet's (rules of 24.10.2026: each parameter from the section where it
  // is the main one): its specification takes the place of a list read before, the other reading is kept beside.
  // (a mark whose own rows are only some parts — «Дет. поз. 1, 2, 4, 5 по У115» of 055 КМД л.31 У116, the reading kept
  // only its angles поз. 6–9, 29,4 кг of 294: 3D drew an angle L63×5 on the strut Рс-5 through two columns, the engineer
  // 09.12.2026 «аж сквозь две колонны» — the parts the mark lacks from the mark above it on the sheet, those that make
  // up its mass, and its member from them — `borrowParts`)
  for(const r0 of borrowParts(sheet.spec||[])){const e=entry(r0.mark);
   // A member row whose section the reading lost, its mark's profile then taken from a short part of the group (053 КМД
   // л.29 П42: поз. 1 «— 7630 433,4» unread, «L125х10 130» of поз. 8 taken for the column — 3D drew an angle 7,6 m off
   // К8 I30Ш1): a rolled row under 0,4 of a part of no section is not the member.
   const lostRow=(r0.parts||[]).filter(x=>!x.section&&x.length_mm>0).sort((a,b)=>b.length_mm-a.length_mm)[0];
   const r=r0.profile&&r0.length_mm>0&&lostRow&&r0.length_mm<0.4*lostRow.length_mm?{...r0,profile:"",profile_read:r0.profile,length_mm:lostRow.length_mm,member_lost:true}:r0;
   if(r.profile&&e.profile&&e.profile!==r.profile&&/ведомость элементов/.test(e.profileFrom||"")&&p.docType==="КМД сборочные"){e.profile_other={value:e.profile,from:e.profileFrom};e.profile="";delete e.profile_standard}
   if(!e.profile&&r.profile){e.profile=r.profile;e.profileFrom=where(p)+" · спецификация"+(r.by_mass?" (сечение — по массе, как "+r.by_mass+")":"");if(r.profile_standard)e.profile_standard=r.profile_standard}if(e.mass_kg===null&&r.mass_kg)e.mass_kg=r.mass_kg;e.sources.push(where(p)+" · спецификация");
   if(!r.profile&&r.profile_read&&!e.profile_read)e.profile_read={value:r.profile_read,from:where(p)+" · спецификация"};
   // Its parts as the specification of its assembly sheet lists them (position, section, length, count, note): the first
   // sheet that lists them («все позиции по К32» — those of К32).
   // (with the mass of all of a row as the sheet writes it and the row «1 % на сварку» — the card shows them as the sheet;
   // up to 80 rows — П87-1 053 КМД л.48.2 has 46, поз. 41–46 with the chord L160×10 5 775 were cut at 40, 11.12.2026)
   if(p.docType==="КМД сборочные"&&r.parts?.length&&!e.parts)e.parts={sheet:where(p),...(r.parts_by?{by:r.parts_by}:{}),...(r.weld_kg>0?{weld_kg:r.weld_kg,weld_pct:r.weld_pct||1}:{}),...(r.mass_kg>0?{mass_kg:r.mass_kg}:{}),
    rows:r.parts.slice(0,80).map(x=>({pos:x.pos??null,section:x.section||"",length_mm:x.length_mm??null,count:x.count??null,...(x.mass_kg>0?{mass_kg:x.mass_kg}:{}),...(x.all_kg>0?{all_kg:x.all_kg}:{}),...(x.note?{note:x.note}:{})}))}}
 }
 // An I-beam whose letter OCR lost on its sheet («двутавр 3512» for 35Ш2) and that sheet does not write elsewhere: the
 // letter the other sheets of the set give that number, when they give one.
 for(const e of map.values()){
  const m=!e.profile&&/^(I|Св\.I)(\d{2})[10](\d)$/u.exec(e.profile_read?.value||"");if(!m)continue;
  const re=new RegExp("^(?:I|Св\\.I)"+m[2]+"(ДБ|ДШ|[БШКМ]С?)"+m[3]+"$","u");
  const letters=[...new Set([...map.values()].map(o=>re.exec(o.profile||"")).filter(Boolean).map(x=>x[1]))];
  if(letters.length===1){e.profile=m[1]+m[2]+letters[0]+m[3];e.profileFrom=e.profile_read.from+" (буква двутавра — по другим листам комплекта, прочитано «"+e.profile_read.value+"»)"}
 }
 // The permanent fasteners and the holes of an assembly sheet («Ведомость постоянных метизов», «Все отверстия Ø23»): the
 // sheet's own, for every mark it makes; the first assembly sheet of a mark gives them.
 for(const p of draft.pages||[]){
  const sheet=p.sheet||{},bolts=(sheet.fasteners||[]).filter(f=>f.item==="bolt"&&!f.temporary&&f.d_mm>0);
  if(p.docType!=="КМД сборочные"||!bolts.length&&!sheet.holes)continue;scope=scopeAt(p);
  const marks=new Set([...(sheet.spec||[]).map(r=>r.mark),...(sheet.required||[]).map(r=>r.mark)]);
  // (the nuts and the flat washers of the list for each bolt of a diameter — not the spring washers, ГОСТ 6402: the set
  // the 3D draws)
  const per=(f,item)=>{const n=(sheet.fasteners||[]).filter(o=>o.item===item&&!o.temporary&&o.d_mm===f.d_mm&&!/6402/.test(o.standard||"")).reduce((a,o)=>a+(o.count||0),0),
   b=bolts.filter(o=>o.d_mm===f.d_mm).reduce((a,o)=>a+(o.count||0),0);return n>0&&b>0?Math.round(n/b*10)/10:null};
  for(const mark of marks){const e=entry(mark);if(!e.fasteners)e.fasteners={bolts:bolts.map(f=>({text:f.text,d_mm:f.d_mm,length_mm:f.length_mm,cls:f.strength_class||null,high:Boolean(f.high_strength),count:f.count,nuts:per(f,"nut"),washers:per(f,"washer")})),holes:sheet.holes||null,sheet:where(p)}}
 }
 // The holes of each mark at their places on its views (sheet.drill, src/ai-holes-extract.js): the views of the first
 // assembly sheet that has them, up to four; a hole is [along from the start, across from the axis, Ø (0 — not named),
 // 1 — in a part on the member (a gusset), 2 — in the far face, seen through a cutaway, mm]; a half of a bent member: its
 // leg and kink (`leg`, `kink_mm`, `of_mm`); a plan with a cut of its own: its level and the way it looks (`cut_level_mm`, `look`).
 for(const p of draft.pages||[]){
  const sheet=p.sheet||{};if(p.docType!=="КМД сборочные"||!sheet.drill?.views?.length)continue;scope=scopeAt(p);
  for(const v of sheet.drill.views)for(const mark of v.marks||[]){const e=entry(mark);
   if(e.drillFrom&&e.drillFrom!==where(p)||(e.drill||[]).length>=4)continue;e.drillFrom=where(p);const fit=groupDrill(v,mark,sheet.views);
   (e.drill=e.drill||[]).push({view:v.title,sheet:where(p),scale:v.scale,length_mm:fit?fit.length_mm:v.length_mm,band_mm:v.band_mm,dir:v.dir,...(v.main?{main:true}:{}),...(Number.isInteger(v.leg)?{leg:v.leg,kink_mm:v.kink_mm,of_mm:v.of_mm}:{}),...(Number.isFinite(v.cut_level_mm)?{cut_level_mm:v.cut_level_mm,...(v.look?{look:v.look}:{})}:{}),...(v.not_to_scale?{not_to_scale:true}:{}),...(fit?.center_mm?{center_mm:fit.center_mm}:{}),...(!fit&&Number.isFinite(v.top_mm)?{top_mm:v.top_mm}:{}),
    holes:(fit?fit.holes:v.holes).slice(0,80).map(h=>[h.at_mm,h.off_mm,h.d_mm||0,h.part?1:h.far?2:0])})}
 }
 // The plates across each mark (ribs, connection plates; sheet.plates, src/ai-holes-extract.js sheetPlates) of the first
 // assembly sheet that has them, each with its row of the sheet's specification when one fits it (a plate «−80×10»
 // 222 long: as thick, as wide and as high) — its position and section; the height of one seen only in plan from it.
 for(const p of draft.pages||[]){
  const sheet=p.sheet||{};if(p.docType!=="КМД сборочные"||!sheet.plates?.length)continue;scope=scopeAt(p);
  for(const m of sheet.plates){const e=entry(m.mark);if(e.plates)continue;
   const gussets=gussetHoles(gussetsBySpec(m.gussets||[],e.parts?.rows||[]).slice(0,40).map(g=>({...g,length_mm:m.length_mm})),e.drillFrom===where(p)?e.drill:null);
   e.plates={sheet:where(p),views:m.views,length_mm:m.length_mm,dir:m.dir,...(Number.isFinite(m.top_mm)?{top_mm:m.top_mm}:{}),rows:platesBySpec(m.plates,e.parts?.rows||[]).slice(0,40),...(gussets.length?{gussets}:{})}}
 }
 // The positions of each mark at their places on its views (sheet.place, src/ai-parts-place.js: the number in a circle,
 // its leader to the part, the outline round it) of the assembly sheet its specification is read from — the numbers
 // are that table's (the engineer, 28.10.2026: «где все детали?»).
 // (up to 200 rows of a mark: ГПЭС К25 has 97 with its cuts)
 // A sheet of the views whose specification is on the next sheet of the same file (ГПЭС л. 150.1 and 150.2, «Работать
 // совместно с л. 150.2»: В127–В132 — the views and the numbers on one, the table on the other) gives them too, when it
 // has no specification of the mark of its own and the sheet of the specification gave none.
 const fileOf=w=>String(w||"").replace(/, лист [^,]*$/u,"");
 for(const pass of [0,1])for(const p of draft.pages||[]){
  const sheet=p.sheet||{};if(p.docType!=="КМД сборочные"||!sheet.place?.length)continue;scope=scopeAt(p);
  for(const m of sheet.place){const e=entry(m.mark);if(e.place)continue;
   if(pass===0?e.parts&&e.parts.sheet!==where(p):!e.parts||fileOf(e.parts.sheet)!==fileOf(where(p))||(sheet.spec||[]).some(r=>r.mark===m.mark&&(r.parts||[]).length))continue;
   e.place={sheet:where(p),rows:m.rows.slice(0,200)};if(pass===1)e.place.rows=onTopFit(e.place.rows,e.parts.rows)}
 }
 // The ends of each mark cut aslant on its main view (sheet.bevels, src/ai-parts-place.js sheetBevels: a tube cut over
 // its seat, the cap inside) of the assembly sheet its specification is read from.
 for(const p of draft.pages||[]){
  const sheet=p.sheet||{};if(p.docType!=="КМД сборочные"||!sheet.bevels?.length)continue;scope=scopeAt(p);
  for(const m of sheet.bevels){const e=entry(m.mark);if(e.bevels||e.parts&&e.parts.sheet!==where(p))continue;e.bevels={sheet:where(p),view:m.view,rows:m.rows.slice(0,2)}}
 }
 // The plates drawn apart with their holes (sheet.sections, src/ai-holes-extract.js sheetHoles: a base plate «1 - 1», an
 // end plate «2 - 2» seen from the end of a beam) of the first assembly sheet that has them: their size, their holes from
 // the start of the plate's view and its axis, the place of the cut along the mark's view («8-8» 3436 of 3594 — by the
 // foot of the post Ф15).
 for(const p of draft.pages||[]){
  const sheet=p.sheet||{};if(p.docType!=="КМД сборочные"||!sheet.sections?.length)continue;scope=scopeAt(p);
  for(const s of sheet.sections)for(const mark of s.marks||[]){const e=entry(mark);if(e.cuts&&e.cuts.sheet!==where(p)||(e.cuts?.rows||[]).length>=8)continue;
   // (its row of the specification: a plate «−20×320» 320 long — its thickness and position)
   const spec=(e.parts?.rows||[]).map(r=>{const m=/^[-−–]\s*(\d+(?:[.,]\d+)?)\s*[хx×*]\s*(\d+(?:[.,]\d+)?)/iu.exec(String(r.section||"").trim());if(!m)return null;const a=Number(m[1].replace(",",".")),b=Number(m[2].replace(",","."));return{r,t:Math.min(a,b),b:Math.max(a,b),L:Number(r.length_mm)||0}}).filter(Boolean);
   const near=(a,b)=>b>0&&Math.abs(a-b)<=6,of=([P,Q])=>spec.find(o=>near(P,o.b)&&near(Q,o.L)||near(P,o.L)&&near(Q,o.b)),o=of(s.plate_mm);
   // (a shim drawn inside it — ГПЭС В112 «Вид А»: «4» −250×6 340 on the rib «3» —: with its row's thickness, else not at all;
   // a view seen at both ends of the mark — its arrows at both)
   const io=s.inner_mm?of(s.inner_mm):null;
   (e.cuts=e.cuts||{sheet:where(p),rows:[]}).rows.push({view:s.title,plate:s.plate_mm,dir:s.dir,...(s.at_mm!==undefined?{at:s.at_mm,of:s.of_mm,on:s.cut_on,on_dir:s.cut_dir,...(s.both_ends?{both:true}:{})}:{}),
    ...(o?{t:o.t,pos:o.r.pos??null,section:o.r.section}:{}),...(io?{inner:{plate:s.inner_mm,at:s.inner_at_mm,t:io.t,pos:io.r.pos??null}}:{}),holes:s.holes.slice(0,40).map(h=>[h.at_mm,h.off_mm,h.d_mm||0])})}
 }
 // Sections of the mounting drawings: the most frequent reading of each mark wins.
 const votes=new Map();
 for(const p of draft.pages||[]){
  if(p.docType!=="КМД монтажные"&&p.docType!=="КМ")continue;
  scope=scopeAt(p);
  for(const r of p.sections||[]){
   const k=markKey(scope,r.mark);if(!votes.has(k))votes.set(k,{scope,mark:r.mark,beam:new Map(),post:new Map(),ridge:new Map(),span:new Map(),where:new Set()});
   const v=votes.get(k),add=(map,key)=>map.set(key,(map.get(key)||0)+1);
   if(Number.isFinite(r.beam_mm))add(v.beam,r.beam_mm);
   // (one section showing the mark at several levels of the same place — КМ1 л.35 1-1: Кр2 at +8,400, +11,250, +16,750
   //  of the shaft — stands at each of them)
   if(Number.isFinite(r.beam_mm)){const sk=where(p)+"|"+r.section;(v.stack||(v.stack=new Map())).set(sk,[...(v.stack.get(sk)||[]),r.beam_mm])}
   if(Number.isFinite(r.ridge_mm))add(v.ridge,[r.beam_mm,r.ridge_mm,r.ridge_t,r.ridge_len_mm].join("|"));
   if(Number.isFinite(r.z0_mm)&&Number.isFinite(r.z1_mm))add(v.post,r.z0_mm+"|"+r.z1_mm);
   if(Array.isArray(r.span_mm)&&r.span_mm[1]-r.span_mm[0]>=1000)add(v.span,r.span_mm.join("|"));
   v.where.add(where(p)+" · разрез "+r.section)
  }
 }
 const mode=map=>[...map].sort((a,b)=>b[1]-a[1])[0]?.[0];
 for(const v of votes.values()){
  scope=v.scope;const e=entry(v.mark);
  // A node detail ("Разрез 3-3" of a column top) shows only a piece of the post high above the ground:
  // it must not set the levels of a column whose drawing is much longer.
  for(const key of [...v.post.keys()]){const [z0,z1]=key.split("|").map(Number);if(z0>1000&&e.length_mm>0&&z1-z0<e.length_mm*0.6)v.post.delete(key)}
  const beam=mode(v.beam),post=mode(v.post);
  if(beam!==undefined)e.section_beam_mm=beam;
  {const st=[...(v.stack?.values()||[])].map(l=>[...new Set(l)].sort((a,b)=>a-b)).filter(l=>l.length>=2&&l.every((z,i)=>!i||z-l[i-1]>=500)).sort((a,b)=>b.length-a.length)[0];
   if(st)e.section_stack_mm=st}
  // A beam broken at the ridge: ends, ridge level, ridge position along it and its length in the section.
  const ridge=mode(v.ridge);
  if(ridge!==undefined&&v.ridge.get(ridge)>=(v.beam.get(beam)||0)/2){const [end,z,t,len]=ridge.split("|").map(Number);e.section_beam_mm=end;e.section_ridge={z,t,len}}
  if(post!==undefined){const [z0,z1]=post.split("|").map(Number);e.section_z0_mm=z0;e.section_z1_mm=z1}
  const span=mode(v.span);if(span!==undefined)e.section_span_mm=span.split("|").map(Number);
  e.sources.push(...[...v.where].slice(0,3))
 }
 for(const m of ai?.marks||[]){
  if(!m?.mark)continue;
  scope=m.doc==="КМ"?"КМ":"КМД";const e=entry(m.mark);
  if(!e.profile&&m.profile){e.profile=m.profile;e.profileFrom="Claude"+(m.sheet?" · "+m.sheet:"")}
  if(e.length_mm===null&&m.length_mm>0){e.length_mm=m.length_mm;e.lengthFrom="Claude"+(m.sheet?" · "+m.sheet:"")}
  if(e.count===null&&m.count>0)e.count=m.count;
  if(e.mass_kg===null&&m.mass_kg>0)e.mass_kg=m.mass_kg;
  if(e.z0_mm===null&&m.has_levels&&m.z1_mm>m.z0_mm){e.z0_mm=m.z0_mm;e.z1_mm=m.z1_mm;e.levelsFrom="Claude"}
  e.sources.push("Claude"+(m.sheet?" · "+m.sheet:""))
 }
 // A whole truss of the КМД shipped in parts — У124 055 КМД л.34-36: «У124-1…-8», each with its specification on the
 // sheets of one file, the whole with none —: the whole's parts are the rows of all its parts, each marked with its part,
 // the mass their sum; the whole truss on the scheme grew its gussets by the rows of one part (У124-4, 1 354 kg) and weighed
 // 6 077 kg at 6 812 by the register (the engineer 13.12.2026 «каждую марку должна соответсвовать ведомости марок весу,
 // как по кмд») — `wholeParts`. Only a truss: the tiers «П31-1», «П31-2» of a column are pieces of their own.
 for(const [k,e] of map){if(e.parts||/-\d+$/u.test(k))continue;
  const own=[...map].filter(([kk,x])=>kk.startsWith(k+"-")&&/^-\d+$/u.test(kk.slice(k.length))&&x.parts?.rows?.length).sort((a,b)=>+a[0].slice(k.length+1)-+b[0].slice(k.length+1)).map(x=>x[1]);
  if(own.length<2||!own.every(x=>/ферм/iu.test(String(x.name||""))))continue;
  const file=s=>String(s||"").replace(/,\s*лист\s*\d+\s*$/u,"");if(new Set(own.map(x=>file(x.parts.sheet))).size!==1)continue;
  const all=[...map].filter(([kk])=>kk.startsWith(k+"-")&&/^-\d+$/u.test(kk.slice(k.length))).map(x=>x[1]),kg=all.reduce((a,x)=>a+(Number(x.mass_kg)||Number(x.parts?.mass_kg)||0),0),wk=own.reduce((a,x)=>a+(Number(x.parts.weld_kg)||0),0);
  e.parts={sheet:own[0].parts.sheet,whole_of:own.map(x=>x.mark),...(wk>0?{weld_kg:Math.round(wk*10)/10,weld_pct:own[0].parts.weld_pct||1}:{}),...(kg>0?{mass_kg:Math.round(kg*10)/10}:{}),
   rows:own.flatMap(x=>x.parts.rows.map(r=>({...r,note:(r.note?r.note+" · ":"")+x.mark,of:x.mark}))).slice(0,120)};
  e.sources.push(own[0].parts.sheet+" · спецификации частей "+own.map(x=>x.mark).join(", "))
 }
 for(const e of map.values())e.sources=[...new Set(e.sources)].slice(0,8);
 return map
}

// Levels of one element found in the drawings: the mark's assembly view, sections, notes on the scheme.
function drawingLevels(geometry,cat,notes,point){
 // A plan titled with its level («… покрытия на отм. +13,150») places its members there when a section of the same
 // mark gives a level far from it (one mark used at several levels in one volume); a section near it is more exact.
 if(geometry==="beam"&&Number.isFinite(notes?.z1_mm)&&!(notes.notes||[]).length){
  const sec=Number.isFinite(cat?.section_beam_mm)?cat.section_beam_mm:Number.isFinite(cat?.view_level_mm)?cat.view_level_mm:null;
  if(sec===null||Math.abs(sec-notes.z1_mm)>1500)return{z0:notes.z1_mm,z1:notes.z1_mm,from:notes.beside?"надпись на видах у схемы":"отметка в названии схемы"}
 }
 if(geometry==="beam"&&Number.isFinite(cat?.section_beam_mm)&&cat.section_ridge)return{z0:cat.section_beam_mm,z1:cat.section_beam_mm,ridge:cat.section_ridge,from:"разрез"};
 if(geometry!=="beam"&&cat?.z0_mm!==null&&cat?.z0_mm!==undefined)return{z0:cat.z0_mm,z1:cat.z1_mm,from:"чертёж марки ("+cat.levelsFrom+")"};
 if(geometry==="beam"&&Number.isFinite(cat?.section_beam_mm))return{z0:cat.section_beam_mm,z1:cat.section_beam_mm,from:"разрез"};
 if(geometry==="beam"&&Number.isFinite(cat?.view_level_mm))return{z0:cat.view_level_mm,z1:cat.view_level_mm,from:"чертёж марки (PDF)"};
 if(geometry!=="beam"&&Number.isFinite(cat?.section_z0_mm))return{z0:cat.section_z0_mm,z1:cat.section_z1_mm,from:"разрез"};
 if(!notes)return null;
 // The note written closest to the element, then the levels in the scheme title.
 let near=null;
 for(const n of notes.notes||[]){const d=point?Math.hypot(n.x-point.x,n.y-point.y):0;if(!near||d<near.d)near={...n,d}}
 let z0=near?.z0_mm??notes.z0_mm??null,z1=near?.z1_mm??notes.z1_mm??null;
 if(geometry==="beam")return Number.isFinite(z1)?{z0:z1,z1,from:"надпись на схеме"}:null;
 // A post with its bottom written on the scheme and its length on the assembly drawing.
 if(Number.isFinite(z0)&&!Number.isFinite(z1)&&cat?.length_mm>0)z1=z0+cat.length_mm;
 return Number.isFinite(z0)&&Number.isFinite(z1)&&z1>z0?{z0,z1,from:notes.beside&&!near?"надпись на видах у схемы":"надпись на схеме"}:null
}

// Claude's answer about a tank as one more tank "page": its numbers fill what the sheets did not give locally.
// A set of several different tanks: one group of pages per tank (ai.tanks holds the ones after the first).
function claudeTankPage(ai){
 const others=Array.isArray(ai?.tanks)?ai.tanks.filter(t=>t?.is_tank&&t.diameter_mm>0):[];
 if(!others.length)return claudeTankPageOf(ai,ai?.tank);
 return [ai?.tank,...others].flatMap((t,k)=>claudeTankPageOf(ai,t).map(p=>({...p,tankGroup:k})))
}
function claudeTankPageOf(ai,t){
 if(!t?.is_tank||!(t.diameter_mm>0))return[];
 const rows=(t.items||[]).filter(i=>Number.isFinite(i.bearing_deg)).map((i,k)=>({pos:i.pos>0?i.pos:900+k,name:i.name||"",du:i.du>0?i.du:null,size:null,
  ...(i.mark?{mark:String(i.mark)}:{}),...(Array.isArray(i.shell_mm)?{shell_mm:i.shell_mm}:{}),...(Array.isArray(i.flange_mm)?{flange_mm:i.flange_mm}:{}),
  // (the columns of the specification beyond α and A — B, C, the pipe, the flange, the cover, the reinforcing sheet —, and
  // the sizes of the item's own sheet (a hatch): spec, as the 3D draws the item; B the length out of the wall or the roof)
  ...(i.spec&&typeof i.spec==="object"?{spec:i.spec,...(i.spec.b_mm>0?{b:Number(i.spec.b_mm)}:{})}:{}),bearing:Math.round(i.bearing_deg*10)/10,a:i.on_roof?(i.radius_mm>0?i.radius_mm:null):(i.height_mm>0?i.height_mm:null),roof:Boolean(i.on_roof),from:ai.fromKnowledge||ai.checkedTank?"база знаний":"Claude"}));
 const levels=[t.ladder_foot_mm,t.ladder_top_mm].filter(v=>Number.isFinite(v)&&v!==0);
 return[{page:0,pdfPage:0,docType:"КМ",sourceName:ai.fromKnowledge||ai.checkedTank?"База знаний":"Claude",tank:{fromClaude:true,diameters:[Math.round(t.diameter_mm)],
  facade:t.wall_height_mm>0?{height:Math.round(t.wall_height_mm),rise:t.roof_rise_mm>0?Math.round(t.roof_rise_mm):null,items:[],levels,...(t.beside_mm>0?{beside:Math.round(t.beside_mm)}:{})}:null,
  nozzleTable:rows.length?rows:null,ladder:t.ladder_bearing_deg>=0&&t.ladder_kind!=="none"?{bearing:t.ladder_bearing_deg,kind:t.ladder_kind==="ring"||t.ladder_kind==="single"?t.ladder_kind:"shaft",name:t.ladder_kind==="ring"?"Кольцевая лестница":t.ladder_kind==="single"?"Лестница":"Шахтная лестница",fromBase:Boolean(ai.fromKnowledge||ai.checkedTank),
   ...(t.ladder_top_mm>0?{top:Math.round(t.ladder_top_mm)}:{}),...(Number.isFinite(t.ladder_foot_mm)&&t.ladder_foot_mm!==0?{foot:Math.round(t.ladder_foot_mm)}:{}),
   ...(t.ladder_depth_mm>0?{depth:Math.round(t.ladder_depth_mm)}:{}),...(t.ladder_width_mm>0?{width:Math.round(t.ladder_width_mm)}:{}),...(t.ladder_gap_mm>0?{gap:Math.round(t.ladder_gap_mm)}:{}),...(t.ladder_axis_mm>0?{axis:Math.round(t.ladder_axis_mm)}:{}),
   ...(t.ladder_tie_deg>0?{tieDeg:Number(t.ladder_tie_deg)}:{}),...(t.ladder_profiles&&typeof t.ladder_profiles==="object"?{profiles:t.ladder_profiles}:{}),
   // (the bridge Б3 onto the roof as the stair's sheets give it — BRIDGE_SH1 of src/ai-tank-extract.js; РВС-700 КМ-18, КМ-20)
   ...(t.ladder_bridge&&typeof t.ladder_bridge==="object"?{bridge:t.ladder_bridge}:{})}:null,
  platforms:t.platform_level_mm>0?{exact:true,levels:[Math.round(t.platform_level_mm)],width:t.platform_width_mm>0?Math.round(t.platform_width_mm):null,rail:t.railing_height_mm>0?Math.round(t.railing_height_mm):null,post:t.railing_post_step_mm>0?Math.round(t.railing_post_step_mm):null,
   ...(t.platform_offset_mm>0?{offset:Math.round(t.platform_offset_mm)}:{}),...(t.platform_frame&&typeof t.platform_frame==="object"?{frame:t.platform_frame}:{})}:null,
  parts:t.bottom?{bottom:{name:"Днище"}}:null,
  // What a checked entry of the knowledge base keeps beyond Claude's answer (courses, shields, the central ring,
  // anchors, bottom sheet, walkway offset): the same things the sheets give when read.
  ...(Array.isArray(t.courses_mm)&&t.courses_mm.length>1?{courses:[t.courses_mm.map(Number)]}:{}),
  ...(t.roof_sectors>0||t.central_ring_outer_mm>0?{roof:{sectors:t.roof_sectors>0?Number(t.roof_sectors):null,kinds:Array.isArray(t.roof_shield_kinds)?t.roof_shield_kinds:[],
   // The central ring as its sheet draws it: box height, inner shell, plate, ribs for the shields and their bolt, the
   // central shield over it (diameter, sheet, rise).
   ring:t.central_ring_outer_mm>0?{outer:Number(t.central_ring_outer_mm),inner:t.central_ring_inner_mm>0?Number(t.central_ring_inner_mm):null,
    ...(t.central_ring_height_mm>0?{height:Number(t.central_ring_height_mm)}:{}),...(t.central_ring_shell_mm>0?{shell:Number(t.central_ring_shell_mm)}:{}),
    ...(t.central_ring_plate_mm>0?{plate:Number(t.central_ring_plate_mm)}:{}),...(t.central_ring_lugs>0?{lugs:Number(t.central_ring_lugs)}:{}),
    ...(Array.isArray(t.central_ring_lug_mm)&&t.central_ring_lug_mm.length===2?{lug:t.central_ring_lug_mm.map(Number)}:{}),...(t.central_ring_bolt?{bolt:String(t.central_ring_bolt)}:{}),
    // (КМ-12 разрезы 1-1, 2-2, 3-3 and КМ-07 узел 2 of РВС-700, 04.11.2026: the inner shell's sheet, the rib beside the
    // joint of the shields and its hole, the diaphragms in the box, the ribs under the central shield and its one seam)
    ...(t.central_ring_shell_t_mm>0?{shellT:Number(t.central_ring_shell_t_mm)}:{}),...(Number.isFinite(Number(t.central_ring_lug_offset_mm))&&t.central_ring_lug_offset_mm!==null&&t.central_ring_lug_offset_mm!==undefined?{lugOff:Number(t.central_ring_lug_offset_mm)}:{}),
    ...(Array.isArray(t.central_ring_lug_hole_mm)&&t.central_ring_lug_hole_mm.length===2?{lugHole:t.central_ring_lug_hole_mm.map(Number)}:{}),
    ...(t.central_ring_diaphragms>0?{diaphragms:Number(t.central_ring_diaphragms),...(t.central_ring_diaphragm_t_mm>0?{diaphragmT:Number(t.central_ring_diaphragm_t_mm)}:{})}:{}),
    ...(t.central_cap_mm>0?{cap:Number(t.central_cap_mm),...(t.central_cap_rise_mm>0?{capRise:Number(t.central_cap_rise_mm)}:{}),...(t.central_cap_t_mm>0?{capT:Number(t.central_cap_t_mm)}:{}),
     ...(Array.isArray(t.central_cap_ribs_mm)&&t.central_cap_ribs_mm.length===3?{capRibs:t.central_cap_ribs_mm.map(Number)}:{}),...(Number.isFinite(Number(t.central_cap_seam_deg))&&t.central_cap_seam_deg!==null&&t.central_cap_seam_deg!==undefined?{capSeam:Number(t.central_cap_seam_deg)}:{})}:{})}:null,
   ...(t.central_ring_mark==="ЦК1"?{ck:true}:{})}}:{}),
  ...(Array.isArray(t.anchors_deg)&&t.anchors_deg.length?{anchors:{bearings:t.anchors_deg.map(Number),ratio:t.anchors_ratio>0?Number(t.anchors_ratio):1.01}}:{}),
  // The bottom: its thickness and its kind (annular plates or one thickness, rolled or sheet by sheet, the slope).
  ...((()=>{const kind={...(t.bottom_kind==="annular"?{kind:"annular"}:{}),...(t.bottom_assembly==="rolled"||t.bottom_assembly==="sheet"?{assembly:t.bottom_assembly}:{}),
   ...(t.bottom_slope>=20?{slope:Number(t.bottom_slope),toCentre:Boolean(t.bottom_to_centre)}:{}),...(t.annular_width_mm>0?{annular_width_mm:Number(t.annular_width_mm)}:{}),
   ...(t.bottom_joint==="lap"||t.bottom_joint==="butt"?{joint:t.bottom_joint}:{})};
   // A checked entry may carry the layout of the bottom sheets (rows from the top of its sheet: height, joints from the
   // centre, positions), their cutting, the diameter of the bottom and the leg of the corner weld (РВС-700, КМ-05).
   const rows=Array.isArray(t.bottom_rows_mm)&&t.bottom_rows_mm.length>=2&&t.bottom_rows_mm.every(r=>r.h>0&&Array.isArray(r.joints))?t.bottom_rows_mm:null;
   const extra={...(t.bottom_diameter_mm>0?{diameter:Number(t.bottom_diameter_mm)}:{}),...(rows?{rowsMm:rows}:{}),...(Array.isArray(t.bottom_cutting)&&t.bottom_cutting.length?{cutting:t.bottom_cutting}:{}),
    ...(t.corner_weld_mm>0?{cornerWeld:Number(t.corner_weld_mm)}:{})};
   return t.bottom_thickness_mm>0||Object.keys(kind).length||Object.keys(extra).length?{bottom:{diameters:[],...(t.bottom_thickness_mm>0?{thickness:Number(t.bottom_thickness_mm)}:{}),...(Object.keys(kind).length?{kind}:{}),...extra}}:{}})()),
  // The dispatch list, the sheets, several tanks of the set (centres in mm, the bearing of each one's stair) and the
  // transition platform between them.
  ...(Array.isArray(t.ship_list)&&t.ship_list.length?{ship:t.ship_list.filter(r=>r&&r.name).map(r=>({mark:r.mark||null,name:String(r.name),qty:r.qty>0?Number(r.qty):null,...(r.du>0?{du:Number(r.du)}:{})}))}:{}),
  ...(t.wall_sheet_mm||t.bottom_sheet_mm?{sheets:{...(t.wall_sheet_mm?{wall:{width:Number(t.wall_sheet_mm[0])||1500,length:Number(t.wall_sheet_mm[1])||6000,fromDevelopment:true}}:{}),...(t.bottom_sheet_mm?{bottom:{width:Number(t.bottom_sheet_mm[0])||1500,length:Number(t.bottom_sheet_mm[1])||6000}}:{})}}:{}),
  ...(Array.isArray(t.layout_mm)&&t.layout_mm.length>1?{layout:t.layout_mm.map(l=>({x:Number(l.dx)||0,y:-(Number(l.dy)||0),r:t.diameter_mm/2,...(Number.isFinite(l.stair_deg)?{outside:Number(l.stair_deg)}:{}),
   spanDims:{pt:Math.hypot((t.layout_mm[1].dx||0)-(t.layout_mm[0].dx||0),(t.layout_mm[1].dy||0)-(t.layout_mm[0].dy||0)),mm:[Math.hypot((t.layout_mm[1].dx||0)-(t.layout_mm[0].dx||0),(t.layout_mm[1].dy||0)-(t.layout_mm[0].dy||0))]}}))}:{}),
  ...(t.bridge?{bridge:true}:{}),...(t.title?{label:String(t.title)}:{}),
  // A bottom on beams, a wall in rolls, the outer ring platform (its level and overall diameter).
  ...(t.bottom_beams?{bottomBeams:{...(t.bottom_beams_step_mm>0?{step:Number(t.bottom_beams_step_mm)}:{}),...(t.bottom_beams_height_mm>0?{height:Number(t.bottom_beams_height_mm)}:{}),...(t.bottom_beams_count>0?{count:Number(t.bottom_beams_count)}:{})}}:{}),
  ...(t.rolled_wall?{rolled:true}:{}),
  ...(t.outer_platform_level_mm>0||t.outer_platform_diameter_mm>0?{outerPlatform:{...(t.outer_platform_level_mm>0?{level:Number(t.outer_platform_level_mm)}:{}),...(t.outer_platform_diameter_mm>0?{diameter:Number(t.outer_platform_diameter_mm)}:{}),...(t.outer_platform_railing_mm>0?{rail:Number(t.outer_platform_railing_mm)}:{})}}:{})}}]
}
// A field of sandwich panels: the wall one stands on its lower edge (both ends at its bottom, its height up), the roof
// one lies on the slope (its width across). {fit, z0, z1, note}.
function panelOf(key,z0,z1,width){
 if(key==="sandwich_wall"){const lo=Math.min(z0,z1),h=Math.abs(z1-z0);
  return{fit:{fitting_type:"panel",diameter_mm:h>=300?Math.round(h):1000,layout:{panel:"wall"}},z0:lo,z1:lo,note:h>=300?"":"высота поля панелей не найдена, показана условно 1000 — проверьте"}}
 return{fit:{fitting_type:"panel",diameter_mm:width>=300?Math.round(width):1000,layout:{panel:"roof"}},z0,z1,note:width>=300?"":"ширина поля панелей не найдена, показана условно 1000 — проверьте"}
}
// Elements Claude listed by axes and offsets: placed on Claude's grid. A mark the geometry already placed is left to it.
// Members Claude gave on a plan of its own with no axes of the building — the frame of the plan, «▯1», «▯А» (054-2026 КМД
// М1.3: the platform +4,700 of 4600 × 9000 with its stair, no axes on the sheet; М1.4, М1.5: the tower 2400 × 12230 of
// the crane platform) were dropped — their axes are on no grid (09.12.2026: of the 37 marks В1–В37 of the two platforms
// none was placed right). One scheme per structure, in the mm of its frame (the sheets of one frame together); seatOnKm
// puts it on the frame of the КМ columns of the same size, on each of them (КМ3 л.12–15: the two platforms).
// The sections of the structure the program read on its sheet (msPlanes — 054 КМД М1.6 «6-6»…«9-9», the tower of the crane
// platform: Claude gave none of М1.6, the columns В161–В166, beams В112–В124, braces В121–В153 were missing — the engineer
// 09.12.2026 «В120 висит в воздухе», «где остальное»): each member in the mm of Claude's frame of the structure (W × H, its
// columns pts). The long view (with the cuts of the others on it) runs along the frame by its cuts on the columns' rows;
// its face is the side where Claude put the marks of that view (В129, В137 at x 2400), else x W; a section stands in the
// plane of its cut, its column seen also in the long view on that face. A cross — two diagonals, the second one half of
// the same piece (`v_half`); a mark Claude placed there already is not added again.
// The sheet of a page of sections for the note and the card: its stamp's sheet, else by its place in the file's range of
// sheets — «054-2026 КМД (М1.4-М1.6).pdf», page 3 → «М1.6» (the stamp of М1.6 has no sheet number read; the sections
// were noted «[object Object]»).
function planeSheet(p){
 const s=p?.sheet;if(typeof s==="string"&&s.trim())return s.trim();
 const own=String(s?.stamp?.sheet||s?.sheet||"").trim();if(own)return own;
 const m=/([МM]\s*)(\d+)\.(\d+)\s*[-–]\s*(?:[МM]\s*)?(\d+)\.(\d+)/u.exec(String(p?.sourceName||p?.file||""));const n=Number(p?.pdfPage||p?.page)||0;
 if(m&&n>0&&m[2]===m[4]){const a=Number(m[3]),b=Number(m[5]);if(b>=a&&a+n-1<=b)return"М"+m[2]+"."+(a+n-1)}
 return""
}
function planeMembers(pages,W,H,pts,have){
 const out=[];
 for(const p of pages||[]){const views=p.msPlanes||[];if(views.length<2)continue;
  const long=views.find(v=>(v.cuts||[]).length>=2);if(!long)continue;const secs=views.filter(v=>v!==long);
  const rowsOf=vs=>{const out=[];for(const v of [...vs].sort((a,b)=>a-b))if(!out.length||v-out[out.length-1]>150)out.push(v);return out.map(Math.round)},rowsY=rowsOf(pts.map(q=>q[1])),rowsX=rowsOf(pts.map(q=>q[0]));
  // (the long view along y or x: its cuts as many as the rows and spaced alike, as drawn or turned)
  const fitAxis=rows=>{const cu=long.cuts.map(c=>c.u);if(cu.length!==rows.length||rows.length<2)return null;
   const span=cu[cu.length-1]-cu[0],R=rows[rows.length-1]-rows[0];if(!(span>0&&R>0)||Math.abs(span-R)>R*0.08)return null;
   const err=list=>cu.reduce((a,u,i)=>a+Math.abs((u-cu[0])/span-(list[i]-list[0])/(list[list.length-1]-list[0])),0);
   const rev=[...rows].reverse(),e1=err(rows),e2=err(rev);return{rows:e2<e1?rev:rows,err:Math.min(e1,e2)}};
  const ay=fitAxis(rowsY),ax=fitAxis(rowsX),along=ay&&(!ax||ay.err<=ax.err)?"y":ax?"x":null;if(!along)continue;
  const rows=(along==="y"?ay:ax).rows,across=along==="y"?W:H,cu=long.cuts.map(c=>c.u);
  if(secs.some(v=>Math.abs((v.width_mm||0)-across)>across*0.08))continue;
  const at=u=>{for(let i=0;i+1<cu.length;i++)if(u<=cu[i+1]+1||i+2===cu.length)return Math.round(rows[i]+(rows[i+1]-rows[i])*(u-cu[i])/(cu[i+1]-cu[i]));return rows[0]};
  // (the mark as the stamp gives it: the letter of Claude's marks of the structure — «В»)
  const pre={};for(const q of have){const m=/^([^\d\s-]+)\d/u.exec(String(q.mark||""));if(m)pre[m[1]]=(pre[m[1]]||0)+1}
  const L=Object.entries(pre).sort((a,b)=>b[1]-a[1])[0]?.[0]||"",mk=m=>/^\d/u.test(m)?L+m:m;
  const longMarks=new Set(long.members.map(m=>mk(m.mark).replace(/-\d+$/u,"")));
  const ac=q=>along==="y"?[(q.x_mm+(q.x2_mm??q.x_mm))/2]:[(q.y_mm+(q.y2_mm??q.y_mm))/2];
  const votes=have.filter(q=>longMarks.has(String(q.mark).replace(/-\d+$/u,""))).map(q=>ac(q)[0]),F=votes.length?(votes.reduce((a,b)=>a+b)/votes.length<across/2?0:across):across;
  const xy=(a,b)=>along==="y"?[a,b]:[b,a];// (a across, b along)
  const lv=[...long.levels].sort((a,b)=>a-b),zBot=lv[0],zTop=lv[lv.length-1],joint=(long.joints||[])[0];
  const colZ=t=>t===1&&joint?[zBot,joint]:t===2&&joint?[joint,zTop]:[zBot,zTop];
  const kinds={column:ST.byKey.get("column"),beam:ST.byKey.get("beam"),brace:ST.byKey.get("brace_vertical")};
  const add=(m,view,g,extra={})=>{const type=kinds[m.kind],mark=mk(m.mark);
   const mid=[(g.x+(g.x2??g.x))/2,(g.y+(g.y2??g.y))/2,(g.z0+g.z1)/2];
   if(!extra.v_half&&have.concat(out).some(q=>String(q.mark)===mark&&Math.hypot((q.x_mm+(q.x2_mm??q.x_mm))/2-mid[0],(q.y_mm+(q.y2_mm??q.y_mm))/2-mid[1])<400&&Math.abs((q.z0_mm+q.z1_mm)/2-mid[2])<400))return;
   out.push({mark,name:type?.name||"",type_key:type?.key||"",...(type?{scheme_group:type.group}:{}),geometry_type:m.kind,x_mm:g.x,y_mm:g.y,...(m.kind==="column"?{}:{x2_mm:g.x2,y2_mm:g.y2}),
    z0_mm:g.z0,z1_mm:g.z1,levels_from:"разрез "+view.title.replace(/\s+/gu,"")+" КМД",confidence:"medium",axis_x:"▯1",axis_y:"▯А",sheet:planeSheet(p)||undefined,...extra,
    notes:["Разрез "+view.title.replace(/\s+/gu,"")+(p.file?" · "+p.file:"")+" · по колоннам КМ того же размера"]})};
  const place=(view,toA,toB)=>{// toA: u → across (or along for the long view)
   for(const m of view.members){
    if(m.kind==="column"){const [a,b]=toA(m.u),[z0,z1]=colZ(m.tier);const [x,y]=xy(a,b);add(m,view,{x,y,z0,z1});continue}
    if(m.kind==="beam"){const [a0,b0]=toA(m.u0),[a1,b1]=toA(m.u1),[x,y]=xy(a0,b0),[x2,y2]=xy(a1,b1);add(m,view,{x,y,x2,y2,z0:m.z,z1:m.z});continue}
    (m.lines||[]).forEach((l,i)=>{const [a0,b0]=toA(l.u0),[a1,b1]=toA(l.u1),[x,y]=xy(a0,b0),[x2,y2]=xy(a1,b1);
     add(m,view,{x,y,x2,y2,z0:l.z0,z1:l.z1},i?{v_half:true,split_from:"X "+normMark(mk(m.mark))}:{})})}};
  place(long,u=>[F,at(u)]);
  for(const v of secs){const c=long.cuts.find(c=>c.name===v.cut);if(!c)continue;const b=at(c.u),w=v.width_mm||across;
   // (the side of the section on the long view's face: its column that the long view shows too)
   const cols=v.members.filter(m=>m.kind==="column"),onF=cols.find(m=>longMarks.has(mk(m.mark).replace(/-\d+$/u,"")));
   const uF=onF?(onF.u>w/2?w:0):w;
   place(v,u=>{const r=Math.max(0,Math.min(1,uF?u/w:1-u/w));return[Math.round(F===across?r*across:(1-r)*across),b]})}
 }
 return out
}
const LOCAL_AX=/^▯/u;
// Elements Claude gave on a conventional grid of its own, not on the axes of the building: a plan drawn without axes
// (054 КМД М1.3–М1.5 of ИР-71535: the stair tower «Т1»/«ТА», the platforms «П1»/«ПА», the sections of the tower on a
// grid «1, 2, 3»/«А, Б» of another answer — 25.12.2026; an earlier run named them «▯1»/«▯А» after the frame of the sheet,
// and only that name was taken: 114 marks, 368 pieces of the 054 «ждут монтажную схему» with their places in the answer).
// Such an element — both names of its one pair of axes unknown to the building, or its axes of the grid of its own
// answer that shares no name with the building in a direction — is rewritten into the mm of that frame from «▯1»/«▯А»
// (`claudeLocal` then puts the frame on the columns of the КМ of the same size). `parts` — the answers of the batches
// (each with its own grid), `pages` — the sheets with the schemes the program read (their axes are the building's).
function claudeFrames(ai,pages=[],parts=[]){
 const els=ai?.elements;if(!Array.isArray(els)||!els.length)return ai;
 const nm=n=>String(n??"").trim().replace(/\s+/gu,"").replace(/^[0OoО](?=\d)/u,"О");
 const known=new Set([...(ai.grid?.axes_x||[]),...(ai.grid?.axes_y||[])].map(nm));
 for(const p of pages||[])for(const sc of p?.schemes||[])if(sc&&sc.kind!=="claude")for(const n of [...(sc.axesX||[]),...(sc.axesY||[])])if(!LOCAL_AX.test(String(n)))known.add(nm(n));
 known.delete("");
 const key=e=>[e.mark,e.type,e.axis_x,e.axis_y,e.dx_mm,e.dy_mm,e.axis_x2,e.axis_y2,e.z0_mm,e.z1_mm].join("|")+(e.mark?"":"|"+e.name);
 const ok=(sp,n)=>(sp||[]).length===n-1&&sp.every(v=>Number(v)>0),gridOf=new Map();
 (parts||[]).forEach((p,i)=>{const g=p?.grid;let f=null;
  if(g&&(g.axes_x||[]).length>=2&&(g.axes_y||[]).length>=2&&ok(g.spans_x_mm,g.axes_x.length)&&ok(g.spans_y_mm,g.axes_y.length)){
   const ax=g.axes_x.map(nm),ay=g.axes_y.map(nm);
   if(!ax.some(n=>known.has(n))||!ay.some(n=>known.has(n))){const cx=cumulative(g.spans_x_mm.map(Number)),cy=cumulative(g.spans_y_mm.map(Number));
    f={id:"g"+(i+1),px:new Map(ax.map((n,j)=>[n,cx[j]])),py:new Map(ay.map((n,j)=>[n,cy[j]]))}}}
  for(const e of p?.elements||[]){const k=key(e);if(!gridOf.has(k))gridOf.set(k,f)}});
 let count=0;
 const out=els.map(e=>{
  // (the КМД only: the same tower written off the КМ3 on a grid «1у»/«Ау» is the КМ — the checked scheme of the КМ holds
  // it, and it never goes into the layer of the КМД)
  if(!e||!/КМД/u.test(String(e.doc||""))||!["column","beam","brace"].includes(e.geometry_type)||LOCAL_AX.test(String(e.axis_x||""))||LOCAL_AX.test(String(e.axis_y||"")))return e;
  const col=e.geometry_type==="column",a=[nm(e.axis_x),nm(e.axis_y),col?nm(e.axis_x):nm(e.axis_x2||e.axis_x),col?nm(e.axis_y):nm(e.axis_y2||e.axis_y)];
  if(!a[0]||!a[1])return e;
  const d=[Number(e.dx_mm)||0,Number(e.dy_mm)||0,col?Number(e.dx_mm)||0:Number(e.dx2_mm)||0,col?Number(e.dy_mm)||0:Number(e.dy2_mm)||0];
  const f=gridOf.get(key(e));let at=null,frame="";
  if(f&&f.px.has(a[0])&&f.py.has(a[1])&&f.px.has(a[2])&&f.py.has(a[3])){at=[f.px.get(a[0])+d[0],f.py.get(a[1])+d[1],f.px.get(a[2])+d[2],f.py.get(a[3])+d[3]];frame=f.id}
  // (a letter axis given as X and a digit one as Y: swapped, as `claudeScheme` reads them)
  else if(f&&f.py.has(a[0])&&f.px.has(a[1])&&f.py.has(a[2])&&f.px.has(a[3])){at=[f.px.get(a[1])+d[1],f.py.get(a[0])+d[0],f.px.get(a[3])+d[3],f.py.get(a[2])+d[2]];frame=f.id}
  else if(a[0]===a[2]&&a[1]===a[3]&&!known.has(a[0])&&!known.has(a[1])){at=d;frame="o"+a[0]+"/"+a[1]}
  if(!at)return e;
  count++;
  return{...e,axis_x:"▯1",axis_y:"▯А",axis_x2:"▯1",axis_y2:"▯А",dx_mm:Math.round(at[0]),dy_mm:Math.round(at[1]),dx2_mm:Math.round(at[2]),dy2_mm:Math.round(at[3]),frame,
   note:[e.note,"условная сетка Claude «"+String(e.axis_x).trim()+"»/«"+String(e.axis_y).trim()+"»"].filter(Boolean).join("; ")}
 });
 return count?{...ai,elements:out,claudeFrames:count}:ai
}
function claudeLocal(ai,pages=[]){
 const at=n=>/^▯[1АA]$/u.test(String(n||"").trim())?0:null;
 // (a column Claude gave without its mark — «Колонна лестничной башни» of М1.4 — frames the structure, it is not placed)
 const list=(ai?.elements||[]).filter(e=>e&&(e.mark||e.geometry_type==="column")&&["column","beam","brace"].includes(e.geometry_type)&&LOCAL_AX.test(String(e.axis_x||""))&&LOCAL_AX.test(String(e.axis_y||"")));
 const bySheet=new Map();
 for(const e of list){
  const column=e.geometry_type==="column";
  const ax=[at(e.axis_x),at(e.axis_y),column?0:at(e.axis_x2??e.axis_x),column?0:at(e.axis_y2??e.axis_y)];if(ax.includes(null))continue;
  const z0=Number(e.z0_mm),z1=Number(e.z1_mm);if(!Number.isFinite(z0)||!Number.isFinite(z1))continue;
  const x=Math.round(Number(e.dx_mm)||0),y=Math.round(Number(e.dy_mm)||0),x2=column?x:Math.round(Number(e.dx2_mm)||0),y2=column?y:Math.round(Number(e.dy2_mm)||0);
  const own=ST.typeByName(e.name),type=own?.user||braceName(own,e.type)?own:ST.byKey.get(e.type);
  const stair=type?.key==="stair_flight"?{fitting_type:"flight",diameter_mm:e.width_mm>=400?Math.round(e.width_mm):800}:type?.key==="ladder"?{fitting_type:"ladder",diameter_mm:e.width_mm>=400?Math.round(e.width_mm):600}:{};
  // (the elements of one conventional grid of Claude — `claudeFrames` — are one structure, whatever sheets and nodes
  // of it they are written from)
  const k=e.frame?"\u0001"+e.frame:String(e.sheet||"");(bySheet.get(k)||bySheet.set(k,[]).get(k)).push({...stair,mark:String(e.mark).trim(),name:e.name||type?.name||"",type_key:type?.key||"",
   ...(type&&!["shell","plate","fitting"].includes(type.geometry)?{scheme_group:type.group}:{}),geometry_type:e.geometry_type,x_mm:x,y_mm:y,...(column?{}:{x2_mm:x2,y2_mm:y2}),
   z0_mm:column?Math.min(z0,z1):z0,z1_mm:column?Math.max(z0,z1):z1,levels_from:"Claude",confidence:"low",axis_x:"▯1",axis_y:"▯А",...(e.sheet?{sheet:String(e.sheet)}:{}),
   notes:["Определено Claude"+(e.sheet?" · "+e.sheet:"")+" · план без осей здания — по колоннам КМ того же размера"+(e.note?" · "+e.note:"")]})
 }
 const boxOf=pls=>{const xs=pls.flatMap(p=>[p.x_mm,p.x2_mm??p.x_mm]),ys=pls.flatMap(p=>[p.y_mm,p.y2_mm??p.y_mm]);return{x0:Math.min(...xs),x1:Math.max(...xs),y0:Math.min(...ys),y1:Math.max(...ys)}};
 const groups=[];
 for(const [k,pls] of bySheet){const cols=pls.filter(p=>p.geometry_type==="column"&&p.z1_mm-p.z0_mm>=1500);
  const sheets=k.startsWith("\u0001")?[...new Set(pls.map(p=>String(p.sheet||"").split(/\s+(?=разрез|узел|узлы|уч\.|вид)/iu)[0].replace(/,$/u,"")).filter(Boolean))]:[k];
  groups.push({sheets,pls,cols:cols.length>=3?boxOf(cols):null,pts:cols.map(p=>[p.x_mm,p.y_mm])})}
 // A sheet with no columns (the beams of the landings, М1.5) goes with the structure whose columns frame it.
 for(const g of groups.filter(g=>!g.cols)){const e=boxOf(g.pls);
  const host=groups.find(h=>h.cols&&e.x0>=h.cols.x0-300&&e.x1<=h.cols.x1+300&&e.y0>=h.cols.y0-300&&e.y1<=h.cols.y1+300);
  if(host){host.sheets.push(...g.sheets);host.pls.push(...g.pls);g.pls=[]}}
 return groups.filter(g=>g.cols&&g.pls.some(p=>p.mark)).map(g=>{const c=g.cols,W=c.x1-c.x0,H=c.y1-c.y0;if(!(W>=500&&H>=500))return null;
  const pls=g.pls.filter(p=>p.mark).map(p=>({...p,x_mm:p.x_mm-c.x0,y_mm:p.y_mm-c.y0,...(p.x2_mm!==undefined?{x2_mm:p.x2_mm-c.x0,y2_mm:p.y2_mm-c.y0}:{})}));
  const fromPlanes=planeMembers(pages,W,H,g.pts.map(p=>[p[0]-c.x0,p[1]-c.y0]),pls);
  // (a beam of Claude beside a beam of the sections — within 600 mm, the same level, along it — is that beam read wrong:
  // В167 «Площадка лестницы» 500 mm off the beams В112/В116 of 8-8, 9-9 took their place)
  const beside=(q,b)=>{if(q.geometry_type!=="beam"||b.geometry_type!=="beam"||q.mark===b.mark||Math.abs(q.z0_mm-b.z0_mm)>300)return false;
   const dx=b.x2_mm-b.x_mm,dy=b.y2_mm-b.y_mm,L=Math.hypot(dx,dy);if(L<500)return false;const ux=dx/L,uy=dy/L;
   const t=(x,y)=>(x-b.x_mm)*ux+(y-b.y_mm)*uy,n=(x,y)=>Math.abs(-(x-b.x_mm)*uy+(y-b.y_mm)*ux);
   const t0=t(q.x_mm,q.y_mm),t1=t(q.x2_mm,q.y2_mm),ov=Math.min(L,Math.max(t0,t1))-Math.max(0,Math.min(t0,t1));
   return n(q.x_mm,q.y_mm)<=600&&n(q.x2_mm,q.y2_mm)<=600&&ov>=Math.abs(t1-t0)*0.6};
  if(fromPlanes.length)for(let i=pls.length-1;i>=0;i--)if(fromPlanes.some(b=>beside(pls[i],b)))pls.splice(i,1);
  pls.push(...fromPlanes);
  const e=boxOf(pls),levels=[...new Set(pls.flatMap(p=>[p.z0_mm,p.z1_mm]).filter(z=>z>0))].sort((a,b)=>a-b);
  const sheets=g.sheets.filter(Boolean).join(", ");
  return{kind:"claude",local:true,title:"Элементы по данным Claude"+(sheets?" · "+sheets:"")+" (план без осей)",docType:"КМД монтажные",
   axesX:["▯1","▯2"],spansX:[W],axesY:["▯А","▯Б"],spansY:[H],sizeX:W,sizeY:H,
   framed:{w_mm:W,h_mm:H,cols:{x0:0,x1:W,y0:0,y1:H},pts:g.pts.map(p=>[p[0]-c.x0,p[1]-c.y0]),extent:e,levels_mm:levels,claude:true},placements:pls,warnings:[]}}).filter(Boolean)
}
function claudeScheme(ai,candidates,{wallPanels=true}={}){
 const list=(ai?.elements||[]).filter(e=>e?.mark&&["column","beam","brace"].includes(e.geometry_type)&&(wallPanels||e.type!=="sandwich_wall"));
 const g=ai?.grid;if(!list.length||!g||(g.axes_x||[]).length<2||(g.axes_y||[]).length<2)return null;
 // The names of the axes as the sheets of the set write them (ИР-71535: the digit axes «О3»…«О8» — Claude wrote «03» in
 // its grid and «О3», «02» in its elements, and a letter axis as X of some: «В / 02»): the whole scheme of Claude — 232
 // elements of the КМД 053/055 — did not fit the main grid and was not placed (04.12.2026, «почему только 12?»).
 const sheetAxes=candidates.flatMap(c=>[...(c.scheme.axesX||[]),...(c.scheme.axesY||[])].map(String)),oForm=sheetAxes.some(n=>/^О\d/u.test(n));
 const axName=n=>{const t=String(n??"").trim().replace(/\s+/gu,"");return oForm?t.replace(/^[0OoО](?=\d)/u,"О"):t};
 let ax=g.axes_x.map(axName),ay=g.axes_y.map(axName);
 let sx=(g.spans_x_mm||[]).length===ax.length-1&&g.spans_x_mm.every(v=>v>0)?g.spans_x_mm.map(Number):null;
 let sy=(g.spans_y_mm||[]).length===ay.length-1&&g.spans_y_mm.every(v=>v>0)?g.spans_y_mm.map(Number):null;
 // A grid of Claude with spans it did not read (ИР-71535, 25.12.2026: one answer of 63 gave the axes 01…010 with the
 // spans 1950, 0, 0…; the merged grid was that one, and all 2162 elements of Claude — 1562 of the КМД — were dropped,
 // «новых 93» after a whole run): the axes of that direction and their spans from the scheme of the sheets that shares
 // the most axis names with Claude's grid and elements (`gridBySheets`).
 const bySheets=(names,keys,key,spanKey)=>{const want=new Set([...names,...list.flatMap(e=>keys.map(k=>axName(e[k])))].filter(Boolean));let best=null;
  for(const c of candidates){if(c.scheme.kind==="claude"||c.scheme.framed)continue;const n=(c.scheme[key]||[]).map(axName),sp=(c.scheme[spanKey]||[]).map(Number);
   if(n.length<2||sp.length!==n.length-1||!sp.every(v=>v>0))continue;const hit=n.filter(a=>want.has(a)).length;
   if(hit>=2&&(!best||hit>best.hit||hit===best.hit&&n.length>best.n.length))best={n,sp,hit}}
  return best};
 let gridBySheets=0;
 if(!sx){const b=bySheets(ax,["axis_x","axis_x2","axis_y","axis_y2"],"axesX","spansX");if(b){ax=b.n;sx=b.sp;gridBySheets++}}
 if(!sy){const b=bySheets(ay,["axis_x","axis_x2","axis_y","axis_y2"],"axesY","spansY");if(b){ay=b.n;sy=b.sp;gridBySheets++}}
 if(!sx||!sy)return null;
 const px=new Map(ax.map((n,i)=>[n,cumulative(sx)[i]])),py=new Map(ay.map((n,i)=>[n,cumulative(sy)[i]]));
 // An axis of an element that Claude's grid lacks (О1, О2 of the КМД 055 beside the grid О3…О8 of the 053): its place by a
 // scheme of the sheets that has it and an axis of Claude's grid (the scheme's spans from that axis).
 const extend=(pos,key,spanKey)=>{for(const c of candidates){const names=(c.scheme[key]||[]).map(axName),sp=c.scheme[spanKey]||[];if(names.length<2||sp.length!==names.length-1)continue;
  const at=cumulative(sp),ref=names.findIndex(n=>pos.has(n));if(ref<0)continue;const o=pos.get(names[ref])-at[ref];
  names.forEach((n,i)=>{if(!pos.has(n))pos.set(n,o+at[i])})}};
 extend(px,"axesX","spansX");extend(py,"axesY","spansY");
 const known=new Set(candidates.filter(c=>c.scheme.kind!=="claude").flatMap(c=>(c.scheme.placements||[]).map(pl=>normMark(pl.mark))));
 const placements=[],docs={};
 for(const e00 of list){
  // (a letter axis given as X and a digit one as Y: swapped)
  let e={...e00,axis_x:axName(e00.axis_x),axis_y:axName(e00.axis_y),axis_x2:axName(e00.axis_x2),axis_y2:axName(e00.axis_y2)};
  if(!px.has(e.axis_x)&&py.has(e.axis_x)&&px.has(e.axis_y))e={...e,axis_x:e.axis_y,axis_y:e.axis_x,dx_mm:e.dy_mm,dy_mm:e.dx_mm,axis_x2:e.axis_y2,axis_y2:e.axis_x2,dx2_mm:e.dy2_mm,dy2_mm:e.dx2_mm};
  // A mark the geometry placed is held back: kept only when every element the sheets made of it has no levels of its
  // own (054 КМД М1.2: «94» read once from «Схема расположения стоек», 0…18,815 «условно», while Claude listed the 33
  // posts −0,100…+0,700 — the 33 were never placed; В91–В93 at +19,472 instead of +4,050). Decided after the levels
  // (`heldByClaude`).
  const held=known.has(normMark(e.mark));
  const x=px.get(String(e.axis_x)),y=py.get(String(e.axis_y));if(x===undefined||y===undefined)continue;
  const column=e.geometry_type==="column";
  const x2=column?undefined:px.get(String(e.axis_x2)),y2=column?undefined:py.get(String(e.axis_y2));
  if(!column&&(x2===undefined||y2===undefined))continue;
  const z0=Number(e.z0_mm),z1=Number(e.z1_mm);if(!Number.isFinite(z0)||!Number.isFinite(z1))continue;
  docs[e.doc]=(docs[e.doc]||0)+1;
  // A kind the engineer added (its words in the name) wins over the nearest one Claude had to choose.
  const own=ST.typeByName(e.name),type=own?.user||braceName(own,e.type)?own:ST.byKey.get(e.type);
  // A flight or a ladder is drawn as one (stringers, treads, handrails; strings, rungs, hoops) at its width.
  const stair=type?.key==="stair_flight"?{fitting_type:"flight",diameter_mm:e.width_mm>=400?Math.round(e.width_mm):800}:type?.key==="ladder"?{fitting_type:"ladder",diameter_mm:e.width_mm>=400?Math.round(e.width_mm):600}:{};
  // A field of sandwich panels of АР: a wall one along its lower edge (z0 its bottom, z1 its top — the height of the
  // field), a roof one from the eave (z0) to the ridge (z1), its width across; a trim along its line. What the sheets
  // do not give is shown conventionally and marked.
  const panel=type?.fitting==="panel"&&!column?panelOf(type.key,z0,z1,e.width_mm):null,trim=type?.fitting==="trim"?{fitting_type:"trim",diameter_mm:e.width_mm>0?Math.round(e.width_mm):0}:null;
  // Its colour, when its name or note gives a RAL («Стеновая сэндвич-панель 150 мм, RAL 9006»): drawn in it.
  const ral=panel||trim?ralCodes((e.name||"")+" "+(e.note||""))[0]:"";if(ral)(panel?panel.fit:trim).layout={...((panel?panel.fit:trim).layout||{}),ral};
  placements.push({...stair,...(panel?.fit||trim||{}),mark:String(e.mark).trim(),name:e.name||type?.name||"",type_key:type?.key||"",...(type&&!["shell","plate","fitting"].includes(type.geometry)?{scheme_group:type.group}:{}),geometry_type:e.geometry_type,x_mm:Math.round(x+(Number(e.dx_mm)||0)),y_mm:Math.round(y+(Number(e.dy_mm)||0)),
   ...(column?{}:{x2_mm:Math.round(x2+(Number(e.dx2_mm)||0)),y2_mm:Math.round(y2+(Number(e.dy2_mm)||0))}),
   z0_mm:panel?panel.z0:column?Math.min(z0,z1):z0,z1_mm:panel?panel.z1:column?Math.max(z0,z1):z1,levels_from:"Claude",confidence:"low",axis_x:String(e.axis_x),axis_y:String(e.axis_y),...(e.sheet?{sheet:String(e.sheet)}:{}),
   ...(/^(?:АР|ТХ)$/u.test(e.doc||"")?{section:e.doc}:{}),
   notes:["Определено Claude"+(e.sheet?" · "+e.sheet:"")+(e.note?" · "+e.note:""),...(panel?.note?[panel.note]:[])],...(held?{held:true}:{})})
 }
 // The same element written again from another view of the sheets (П42 30Ш1 four times — the plan, two sections and the
 // assembly sheet): once — the same mark, both ends within 300 mm, the levels within 300 mm.
 const kept=[],eq=(a,b)=>Math.abs(a-b)<=300;
 for(const q of placements){const k=normMark(q.mark);
  if(kept.some(o=>normMark(o.mark)===k&&eq(o.x_mm,q.x_mm)&&eq(o.y_mm,q.y_mm)&&eq(o.x2_mm??o.x_mm,q.x2_mm??q.x_mm)&&eq(o.y2_mm??o.y_mm,q.y2_mm??q.y_mm)&&eq(o.z0_mm,q.z0_mm)&&eq(o.z1_mm,q.z1_mm)))continue;kept.push(q)}
 placements.length=0;placements.push(...kept);
 // The same girt from three sheets with different ends (ИР-71535 КМД 055: У109 of the row В from the plan О2–О3, from a
 // section 1575…11545 and from a section seen from the other side 8630…−300 — three tubes in one another, thousands of
 // clashes): one — the same mark, the same line (both ends of the shorter within 300 mm of the other's line, parallel),
 // the levels within 150 mm, overlapping by half the shorter; kept the one whose ends are nearest to the axes. And the
 // same element with no levels (0 / 0) beside one with them (П18 written from the plan without levels): the one with.
 const onAxes=[...px.values()],onAyes=[...py.values()],near=(v,a)=>Math.min(...a.map(t=>Math.abs(t-v))),
  score=q=>{const dx=Math.abs((q.x2_mm??q.x_mm)-q.x_mm),dy=Math.abs((q.y2_mm??q.y_mm)-q.y_mm);
   return dx>=dy?near(q.x_mm,onAxes)+near(q.x2_mm??q.x_mm,onAxes):near(q.y_mm,onAyes)+near(q.y2_mm??q.y_mm,onAyes)},
  noLevels=q=>!q.z0_mm&&!q.z1_mm,
  line=q=>{const a=[q.x_mm,q.y_mm],b=[q.x2_mm??q.x_mm,q.y2_mm??q.y_mm],L=Math.hypot(b[0]-a[0],b[1]-a[1]);return L<300?null:{a,b,L,u:[(b[0]-a[0])/L,(b[1]-a[1])/L]}},
  dup=(o,q)=>{if(normMark(o.mark)!==normMark(q.mark)||o.geometry_type==="column"||q.geometry_type==="column")return false;
   const lo=line(o),lq=line(q);if(!lo||!lq||Math.abs(lo.u[0]*lq.u[1]-lo.u[1]*lq.u[0])>.09)return false;
   const off=p=>Math.abs((p[0]-lo.a[0])*lo.u[1]-(p[1]-lo.a[1])*lo.u[0]),t=p=>(p[0]-lo.a[0])*lo.u[0]+(p[1]-lo.a[1])*lo.u[1];
   if(off(lq.a)>300||off(lq.b)>300)return false;
   const t0=Math.min(t(lq.a),t(lq.b)),t1=Math.max(t(lq.a),t(lq.b));if(Math.min(lo.L,t1)-Math.max(0,t0)<.5*Math.min(lo.L,lq.L))return false;
   if(noLevels(o)!==noLevels(q))return true;
   // (a cross of braces: the second diagonal runs the other way — its levels compared end to end)
   const back=lo.u[0]*lq.u[0]+lo.u[1]*lq.u[1]<0,qz0=back?q.z1_mm:q.z0_mm,qz1=back?q.z0_mm:q.z1_mm;
   return Math.abs(o.z0_mm-qz0)<=150&&Math.abs(o.z1_mm-qz1)<=150};
 const once=[];
 for(const q of placements){const j=once.findIndex(o=>dup(o,q));if(j<0){once.push(q);continue}
  const o=once[j];if(noLevels(o)&&!noLevels(q)||noLevels(o)===noLevels(q)&&score(q)<score(o))once[j]=q}
 placements.length=0;placements.push(...once);
 if(!placements.length)return null;
 const doc=Object.entries(docs).sort((a,b)=>b[1]-a[1])[0]?.[0]||"КМД";
 return{kind:"claude",title:"Элементы по данным Claude",docType:doc==="КМ"?"КМ":"КМД монтажные",axesX:ax,axesY:ay,spansX:sx,spansY:sy,
  sizeX:cumulative(sx).at(-1),sizeY:cumulative(sy).at(-1),placements,warnings:[],...(gridBySheets?{gridBySheets}:{})}
}

// АР read from its sheets (src/ai-ar-extract.js), without Claude: every panel of the facade layouts on its wall, of
// the size and colour its specification gives. A view titled with its row («Схема раскладки стеновых панелей по ряду
// 08») stands on that axis, its panels outside it (the 3D moves the wall on out of the frame); one without: a facade
// seen with its axes rising to the right is the wall on the first axis across (1-6 — the wall on А, А-Л — on 6, 6-1 — on
// Л, Л-А — on 1); the wall stands where the facades across it end at its height (its outer face; a wall over a lower
// part stands back, where the higher part ends). opts.grid: the grid of the scheme checked for the frame (the axes of
// the views go on it; ИР-71535: the КМ checked, its АР read anew).
// The order of an axis along its grid: «О4/1» after «О4», «А/1» after «А».
const AXIS_LETTERS="АБВГДЕЖЗИКЛМНПРСТУФХЦЧШЩЭЮЯ";
const axisOrder=n=>{const s=String(n).toUpperCase(),m=/(\d+)(?:\/(\d+))?/.exec(s),sub=/\/(\d+)/.exec(s);
 return /^[^\d]*\d/.test(s.split("/")[0])&&m?Number(m[1])+(m[2]?Number(m[2])/100:0):1000+AXIS_LETTERS.indexOf(s.charAt(0))+(sub?Number(sub[1])/100:0)};
// The drawing an element comes from: its scheme's sheet, or — a scheme put together from several drawings (the АР: the
// layouts of ч.2, the facades of ч.1) — the sheet of its own (`source_page`), so that it goes to the work type of that
// drawing (ИР-71535, the engineer 10.11.2026: «сэндвич-панели почему-то ушли в км1 вместо монтаж сэндвич-панелей»).
function fromDrawing(c,pl){
 if(c.info.page||!(Number(pl?.source_page)>0))return{page:c.info.page,file:c.info.file,sheet:c.info.sheet};
 return{page:Number(pl.source_page),file:pl.source_file||"",sheet:String(pl.sheet||pl.source_page)}
}
// The hatched wall of the plan (src/ai-ar-extract.js planWalls) an inner door, gate of the plan stands in, when the line
// next to its label is not that wall's (a dimension line, the leaf of a sliding gate drawn beside it): an end of the wall
// within 450 mm of an end of the opening [a, b], its line within 1 m of the one taken — the nearest; null if none.
// What the size of a panel on its layout says beside the one of its specification: smaller — a panel cut on the site (the
// table gives the whole one: Пс-90 270 wide of 1000); up to 300 longer — the two sheets differ, the layout with its levels is
// what stands (Пс-97 of row А −0,080…+4,535 = 4615, the table 4460); of the length of another mark — the slip is in one of
// the two and the place by the levels is right (Пс-99 4615 at the gate, the table 2950). None of these is a doubt of the
// place: 41 panels stood pale for it. Longer than that — the 3D shows the one of the table from the same top (Пс-144 read to the foot of the niche)
function sizeTail(w,h,q){
 const W=q.width_mm,L=q.length_mm,[a,b]=Math.abs(w-W)<=Math.abs(w-L)?[w,h]:[h,w];
 if(a<=W+40&&b<=L+40)return" — обрезать по месту";
 if(a<=W+40&&b-L<=2000)return" — длина по отметкам раскладки, в спецификации короче на "+Math.round(b-L)+" мм: расхождение листов, уточнить до заказа";
 if(a<=W+40)return" — показана по спецификации, верх на месте";
 return" — проверьте";
}
function snapBand(bands,alongX,fa,fc,line,a,b){
 let best=null;
 for(const w of bands||[]){if((w.along==="x")!==alongX||!Array.isArray(w.wall)||!Array.isArray(w.run))continue;
  const w1=w.wall.length>1?w.wall[1]:w.wall[0],bl=fc.a+fc.b*(w.wall[0]+w1)/2,bt=Math.abs(w1-w.wall[0])*Math.abs(fc.b),dl=Math.abs(bl-line);
  if(dl>1000||bt<60)continue;
  const r0=fa.a+fa.b*w.run[0],r1=fa.a+fa.b*w.run[1],lo=Math.min(r0,r1),hi=Math.max(r0,r1);
  if(lo<a+100&&hi>b-100)continue;
  if(Math.min(Math.abs(lo-b),Math.abs(hi-a))>450)continue;
  if(!best||dl<best.dl)best={dl,line:Math.round(bl),t:Math.round(bt)}}
 return best&&best.dl>=40?best:null
}
// The run a wall of panels leaves open under it over an opening (the panels whose foot is at its head): on their line,
// the opening centred in that run when it is as long as the opening (−300…+600 mm); null otherwise.
function overRun(over,placements,alongX,a,b,w){
 // (all the panels of those lines whose foot is at the head of those over it — the run is longer than the opening's span)
 const byLine=new Map(),lines=new Map();for(const q of over){const l=alongX?q.y_mm:q.x_mm;lines.set(l,Math.min(lines.get(l)??Infinity,q.z0_mm))}
 for(const q of placements||[]){if(q.type_key!=="sandwich_wall"||(alongX?q.y_mm!==q.y2_mm:q.x_mm!==q.x2_mm))continue;const l=alongX?q.y_mm:q.x_mm;if(!lines.has(l)||Math.abs(q.z0_mm-lines.get(l))>150)continue;(byLine.get(l)||byLine.set(l,[]).get(l)).push(q)}
 let best=null;
 for(const [l,qs] of byLine){const iv=qs.map(q=>{const u=alongX?[q.x_mm,q.x2_mm]:[q.y_mm,q.y2_mm];return[Math.min(...u),Math.max(...u)]}).sort((p,r)=>p[0]-r[0]),runs=[];
  for(const v of iv){const r=runs[runs.length-1];if(r&&v[0]-r[1]<=60)r[1]=Math.max(r[1],v[1]);else runs.push([v[0],v[1]])}
  for(const r of runs){const len=r[1]-r[0];if(len<w-300||len>w+600||r[1]<a-1500||r[0]>b+1500)continue;
   const c=(r[0]+r[1])/2,d=Math.abs(c-(a+b)/2);if(!best||d<best.d)best={d,line:l,a:Math.round(c-w/2),t:Number(qs[0].layout&&qs[0].layout.thickness_mm)||120}}}
 return best
}
function arScheme(pages,opts={}){
 const ar=pages.filter(p=>p.docType==="АР"&&p.ar);if(!ar.length)return null;
 const spec=new Map();for(const p of ar)for(const s of p.ar.panels||[]){if(!spec.has(s.pos))spec.set(s.pos,[]);spec.get(s.pos).push(s)}
 const all=ar.flatMap(p=>(p.ar.views||[]).map(v=>({...v,page:p.page,sheet:p.pdfPage||p.page,file:p.sourceName||""})));
 const views=all.filter(v=>!v.section&&v.panels.length);
 // An opening its note puts at another level than the layout draws it, and a facade of the АР draws and labels it at the
 // drawn level (ИР-71535 ОВ 1050×1050: АР ч.2 л.8 ряд Б — выноска «+19,070», нарисовано на +17,300; фасад 01-010 АР ч.1
 // л.15 — «отм. низа +17,300», рядом 900×900 на +17,300): two of three say the drawn level — the hole is cut there.
 const facadeHoles=pages.filter(p=>p.docType==="АР").flatMap(p=>(p.schemes||[]).filter(s=>s.facade).map(s=>({s,sheet:p.pdfPage||p.page,list:s.lines?.openings||[]})));
 for(const v of views)for(const o of v.openings||[]){if(o.drawn_z0==null)continue;const w=o.u1-o.u0,h=o.z1-o.z0;
  const same=z=>facadeHoles.find(f=>f.list.some(q=>Math.abs(q.w_mm-w)<=60&&Math.abs(q.h_mm-h)<=60&&Math.abs(q.bottom_mm-z)<=30));
  const f=same(o.drawn_z0);if(!f||same(o.z0))continue;
  const z0=o.z0,z1=o.z1,d=o.drawn_z0-z0;
  // (the panels' holes of the view are cut at the note's level: moved with the opening)
  for(const pn of v.panels)if(pn.holes?.length)pn.holes=pn.holes.map(q=>Math.abs(q[2]-z0)<=5&&Math.abs(q[3]-z1)<=5&&Math.min(pn.u0,pn.u1)+q[1]>o.u0-5&&Math.min(pn.u0,pn.u1)+q[0]<o.u1+5?[q[0],q[1],q[2]+d,q[3]+d,...q.slice(4)]:q);
  o.note_z0=z0;o.z0=o.drawn_z0;o.z1=z1+d;o.by_facade="Фасад "+f.s.facade+" (лист "+f.sheet+")";delete o.drawn_z0}
 // The grid: the checked one, else the view with the most axes of each kind; the others joined on by an axis they share.
 const px=new Map(),py=new Map(),g=opts.grid;
 if(g?.axesX?.length>=2&&g?.axesY?.length>=2){g.axesX.forEach((n,i)=>px.set(String(n),cumulative(g.spansX)[i]));g.axesY.forEach((n,i)=>py.set(String(n),cumulative(g.spansY)[i]))}
 const join=(map,list)=>{
  if(!map.size){const v=list.slice().sort((a,b)=>b.axes.length-a.axes.length)[0];if(v)for(const a of v.axes)map.set(a.name,a.mm)}
  for(let more=true;more;){more=false;
   for(const v of list){const own=v.axes.filter(a=>map.has(a.name));if(!own.length)continue;const d=map.get(own[0].name)-own[0].mm;
    if(own.some(a=>Math.abs(map.get(a.name)-a.mm-d)>50))continue;
    for(const a of v.axes)if(!map.has(a.name)){map.set(a.name,a.mm+d);more=true}}}
  const min=Math.min(...map.values());for(const [k,v] of map)map.set(k,v-min)
 };
 join(px,views.filter(v=>v.numbered));join(py,views.filter(v=>!v.numbered));if(px.size<2||py.size<2)return null;
 const sorted=map=>[...map].sort((a,b)=>a[1]-b[1]);
 const spans=map=>sorted(map).slice(1).map((a,i,l)=>a[1]-sorted(map)[i][1]);
 const ax=sorted(px).map(a=>a[0]),ay=sorted(py).map(a=>a[0]),sx=spans(px),sy=spans(py);
 // A view's own distances from its first axis, on the grid of the scheme (by an axis of it the grid knows).
 const shift=v=>{const map=v.numbered?px:py,a=v.axes.find(q=>map.has(q.name));return a?map.get(a.name)-a.mm:null};
 // The row of a view's title on the grid: «8» is «О8» where the axes carry a letter.
 const rowAxis=v=>{if(!v.row)return null;const map=v.numbered?py:px,num=/\d/.test(v.row);if(num===v.numbered)return null;if(map.has(v.row))return v.row;
  if(num)for(const n of map.keys())if((/\d+(?:\/\d+)?/.exec(n)||[])[0]===v.row)return n;return null};
 const sizeOf=(mark,w,h)=>{const list=spec.get(mark)||[];
  return list.find(q=>Math.abs(q.width_mm-w)<=40&&Math.abs(q.length_mm-h)<=40||Math.abs(q.length_mm-w)<=40&&Math.abs(q.width_mm-h)<=40)||list[0]||null};
 const placements=[],warnings=[],named=views.some(v=>v.row),grownSet=new WeakSet();
 for(const v of views){
  // One place of a layout labelled twice (ИР-71535 АР ч.2 л.9 ряд Л, the jamb of the gate В-1: «Пс-141» at the top of the
  // panel, 11580 long by its table, «Пс-151» in its lower part — a panel of 7850 with a cut 900×525 of the upper row): the
  // label whose table gives the size drawn there is the panel, the other a slip of the sheet — not a second panel in it.
  const fits=p=>{const q=(spec.get(p.mark)||[]).find(q=>Math.abs(q.length_mm-(p.z1-p.z0))<=60);return Boolean(q)},size=p=>(p.u1-p.u0)*(p.z1-p.z0);
  for(let i=v.panels.length-1;i>=0;i--){const p=v.panels[i];if(!spec.has(p.mark)||fits(p))continue;
   const o=v.panels.find(o=>o!==p&&o.mark!==p.mark&&fits(o)&&Math.max(0,Math.min(o.u1,p.u1)-Math.max(o.u0,p.u0))*Math.max(0,Math.min(o.z1,p.z1)-Math.max(o.z0,p.z0))>=size(p)*.8);if(!o)continue;
   v.panels.splice(i,1);warnings.push(p.mark+" (лист "+v.sheet+"): подпись на месте панели "+o.mark+" ("+Math.round(o.z1-o.z0)+" мм по спецификации) — описка листа, вторая панель не ставится")}
 }
 const footCuts=new Map();
 // Axes of a building beside the new one on the plans of the АР that show both (ИР-71535 АР ч.1 л.10: the shop ММА, its
 // «1»…«3» in a column at the left edge, «А»…«К/1» in the row of our «01»…«010» — src/ai-ar-extract.js planAxes): their
 // places on the grid from the axes of the grid on the same plan (a line fitted through them, the bubbles off it by more
 // than 150 mm left out — «02» crowded by «01» and «К»), both ways at one scale. A line of them that does not agree with
 // one met before (a small plan beside at another place) is not taken.
 const foreign={x:new Map(),y:new Map(),sheet:{}},planFit=new Map();
 const robust=q=>{q=q.slice();for(;;){if(q.length<3)return null;const n=q.length,mx=q.reduce((t,a)=>t+a[0],0)/n,my=q.reduce((t,a)=>t+a[1],0)/n,sxx=q.reduce((t,a)=>t+(a[0]-mx)**2,0);if(!sxx)return null;
  const b=q.reduce((t,a)=>t+(a[0]-mx)*(a[1]-my),0)/sxx,a0=my-b*mx,off=q.map(a=>Math.abs(a0+b*a[0]-a[1])),k=off.indexOf(Math.max(...off));if(off[k]<=150)return{a:a0,b,lo:Math.min(...q.map(a=>a[0])),hi:Math.max(...q.map(a=>a[0]))};q.splice(k,1)}};
 for(const p of ar){const A=p.ar.axes;if(!A)continue;
  const best=(lines,map)=>lines.map(l=>({l,f:robust(l.items.filter(i=>map.has(i.name)).map(i=>[i.pt,map.get(i.name)]))})).filter(o=>o.f).sort((a,b)=>(b.f.hi-b.f.lo)-(a.f.hi-a.f.lo))[0]||null;
  const fx=best(A.rows,px),fy=best(A.cols,py);if(!fx||!fy||Math.abs(Math.abs(fx.f.b)-Math.abs(fy.f.b))>Math.abs(fx.f.b)*.03)continue;
  planFit.set(p,{fx:fx.f,fy:fy.f});
  // (within the plan: a column of them between the ends of the row of the grid with its other bubbles — the axes of the
  // building beside run on along it —, 300 pt beyond; a row — so along the column)
  const ext=o=>({lo:Math.min(...o.l.items.map(i=>i.pt))-300,hi:Math.max(...o.l.items.map(i=>i.pt))+300});
  for(const [lines,map,f,cross,key] of [[A.rows,px,fx.f,ext(fy),"x"],[A.cols,py,fy.f,ext(fx),"y"]]){
   for(const l of lines.slice().sort((a,b)=>b.items.length-a.items.length)){
    if(l.at<cross.lo||l.at>cross.hi)continue;
    const got=l.items.filter(i=>!map.has(i.name)).map(i=>[i.name,Math.round(f.a+f.b*i.pt)]);if(!got.length)continue;
    if(got.some(([n,v])=>foreign[key].has(n)&&Math.abs(foreign[key].get(n)-v)>300))continue;
    for(const [n,v] of got)if(!foreign[key].has(n)){foreign[key].set(n,v);foreign.sheet[key+n]=p.pdfPage||p.page}
   }
  }
 }
 // A view whose bubbles are all axes of that building (no row of ours in its title — «по фасаду 3-1» on «3», «2В»): a wall
 // of that building, placed after the walls of ours (where they end against it).
 const alien=v=>{if(v.row||!v.axes.length)return null;for(const k of ["y","x"])if(v.axes.every(a=>foreign[k].has(a.name)&&!(k==="x"?px:py).has(a.name)))return k;return null};
 const later=[],partDoors=new Map(),partViews=new Set();
 for(const v of views){
  const name=v.title?"«"+v.title+"» (лист "+v.sheet+")":"Фасад на листе "+v.sheet;
  if(alien(v)){later.push(v);continue}
  // (a view titled without a row — «по фасаду 3-1», «в нише въезда … см. лист АР-16» — among views of rows: its wall is
  // not named)
  if(named&&v.title&&!v.row){warnings.push(name+": ряд стены в названии не указан — не поставлена");continue}
  const off=shift(v);if(off===null){warnings.push(name+": оси не совпадают с осями других фасадов — не поставлен");continue}
  const low=v.numbered!==v.reversed,first=(v.numbered?ay:ax)[0],last=(v.numbered?ay:ax).at(-1),pos=v.numbered?py:px,row=rowAxis(v);
  if(v.row&&!row)warnings.push(name+": ряда "+v.row+" нет в сетке осей — стена поставлена по фасадам поперёк");
  let face=row?pos.get(row):null;
  if(face===null){
   // The middle height of the wall, and the facades across it there.
   const zs=v.panels.map(p=>(p.z0+p.z1)/2).sort((a,b)=>a-b),zm=zs[zs.length>>1];
   const across=views.filter(w=>w.numbered!==v.numbered).flatMap(w=>{const o=shift(w);return o===null?[]:w.panels.filter(p=>p.z0<=zm&&p.z1>=zm).map(p=>({u0:p.u0+o,u1:p.u1+o}))});
   face=across.length?(low?Math.min(...across.map(p=>p.u0)):Math.max(...across.map(p=>p.u1))):null;
   if(face===null){face=pos.get(low?first:last);warnings.push(name+": положение стены по фасадам поперёк не найдено — поставлен по оси "+(low?first:last))}
  }
  // A partition titled by the row it runs along, standing off that axis (ИР-71535 АР ч.2 л.5 «по ряду К, в осях 01–03» and
  // «по ряду 03, в осях К–Л» with Пс-112 — the partitions П-1 of the room in the shop, 3,4 m off «К» and 1,9 m off «03» by
  // the plan ч.1 л.10; on the axes they stood in the beams Б1 and in the wall of the corner, two panels lost): the view has
  // a door gap at the floor, and a door of the plan (planOpenings) stands in that gap along it, in a wall 0,3…5 m off the
  // axis — the wall goes on that line of the plan, the door of the plan with it.
  let part=null;
  if(row&&face!==null&&v.panels.length){
   const fl=Math.min(...v.panels.map(p=>p.z0)),cols=v.panels.filter(p=>p.z0<=fl+300).map(p=>[p.u0+off,p.u1+off]).sort((a,b)=>a[0]-b[0]),gaps=[];
   for(let i=1;i<cols.length;i++){const g=cols[i][0]-cols[i-1][1];if(g>=700&&g<=1600)gaps.push([cols[i-1][1],cols[i][0]])}
   if(gaps.length)for(const p of ar){const fit=planFit.get(p);if(!fit)continue;
    for(const o of p.ar.planFills||[]){if(!o.wall||!/^Д/u.test(o.mark)||(o.along==="x")!==!!v.numbered)continue;
     const alongX=o.along==="x",fa=alongX?fit.fx:fit.fy,fc=alongX?fit.fy:fit.fx,c=alongX?o.x:o.y;
     const mid=o.body?(o.body[0]+o.body[1])/2:o.wall.length>1?(o.wall[0]+o.wall[1])/2:o.wall[0],line=Math.round(fc.a+fc.b*mid),d=Math.abs(line-face);if(d<300||d>5000)continue;
     const hit=[c,...(o.gaps||[]).map(g=>(g[0]+g[1])/2)].map(q=>fa.a+fa.b*q).map(u=>gaps.find(g=>u>=g[0]-150&&u<=g[1]+150)).find(Boolean);
     if(hit&&(!part||d<part.d)){const um=(hit[0]+hit[1])/2,over=v.panels.filter(q=>q.z0>fl+1000&&q.u0+off<=um&&q.u1+off>=um).sort((a,b)=>a.z0-b.z0)[0];
      part={line,d,o,uc:um,floor:fl,top:over?over.z0:null,sheet:p.pdfPage||p.page}}}}
   if(part){partDoors.set(part.o,part);partViews.add(v);warnings.push(name+": перегородка — по плану АР (лист "+part.sheet+") стоит в "+part.d+" мм от оси "+row+", у двери "+part.o.mark+" — поставлена по плану")}
  }
  const axis=row?[row,face]:[...pos].reduce((b,a)=>Math.abs(a[1]-face)<Math.abs(b[1]-face)?a:b);
  for(let p of v.panels){
   // With tables of panels in the set, a label they do not know is not a panel.
   if(spec.size&&!spec.has(p.mark)){warnings.push(p.mark+" (лист "+v.sheet+"): нет в спецификациях панелей — не поставлена");continue}
   let w=p.u1-p.u0,h=p.z1-p.z0,q=sizeOf(p.mark,w,h),t=q?.thickness_mm||150,footAt=null;
   // A column drawn longer than its table's length with a line across it where that length ends (ИР-71535 АР ч.2 л.9
   // ряд Л: Пс-143, Пс-144 of 9480 by the gates В-1 drawn from +11,500 down to the floor — the line +2,020 the top of the
   // concrete wall of the niche, the extension line of «2100»): its foot on that line, the top as drawn.
   // (Пс-144 itself: its column split by a second label the tables do not know — «Пс-156» 495 beside its 505, л.10 has it
   // 1000×9480 with a cut of 505 for the niche —: both parts are the one panel)
   if(q&&!p.leader&&!p.cut&&!p.top&&Array.isArray(p.across)&&w<q.width_mm-40&&h>q.length_mm+300&&spec.size){
    const o=v.panels.find(o=>o!==p&&!spec.has(o.mark)&&(Math.abs(o.u0-p.u1)<=20||Math.abs(o.u1-p.u0)<=20)&&Math.abs(o.u1-o.u0+w-q.width_mm)<=40);
    if(o&&p.across.some(y=>Math.abs(p.z1-y-q.length_mm)<=60)){p={...p,u0:Math.min(p.u0,o.u0),u1:Math.max(p.u1,o.u1)};w=p.u1-p.u0}}
   if(q&&!p.leader&&!p.cut&&!p.top&&Array.isArray(p.across)&&Math.abs(q.width_mm-w)<=40&&h>q.length_mm+300){
    const z=p.across.find(y=>Math.abs(p.z1-y-q.length_mm)<=60);if(z!==undefined){p={...p,z0:z};h=p.z1-p.z0;footAt=z}}
   // A column cut short by an opening over it (ИР-71535 АР ч.2 л.8 ряд Б Пс-116 at 44345 drawn −0,080…+2,375 under a window,
   // л.9 ряд Л two of them up to +3,105 and +0,990 — the table on another sheet, 11580): the panel goes on to its table's
   // length where its neighbours of that position end, the opening a hole in it (the facade cuts it — cutHoles).
   let grown=false;
   const mate=q&&!p.leader&&!p.cut&&w<=q.width_mm+40&&q.length_mm>h+300?v.panels.find(o=>o!==p&&o.mark===p.mark&&Math.abs(o.z0-p.z0)<=60&&Math.abs(o.z1-p.z0-q.length_mm)<=60):null;
   if(mate){const {top:_t,...rest}=p;p={...rest,z1:mate.z1};h=p.z1-p.z0;grown=true}
   // The same from below: a column drawn from a line over a door in it (ИР-71535 АР ч.2 л.8 ряд Б Пс-122 by «Д-3» — foot
   // read at +1,780 by the mark «+1,980», the table 10,60 m² = the whole 11580 less the door corner): its table's length
   // down from its top ends where the column beside it stands with the same top — the panel goes down to there, the door
   // a hole in it (cutHoles); the «holes» read at the false foot are not its.
   let grownDown=false;
   if(!mate&&q&&!p.leader&&!p.cut&&!p.top&&w<=q.width_mm+40&&q.length_mm>h+300){
    const z=p.z1-q.length_mm,side=v.panels.find(o=>o!==p&&Math.abs(o.z1-p.z1)<=60&&Math.abs(o.z0-z)<=60&&(Math.abs(o.u1-p.u0)<=60||Math.abs(o.u0-p.u1)<=60));
    if(side){const f0=p.z0,{holes:hs,...rest}=p,keep=(hs||[]).filter(o=>!(o[2]>=f0-60&&o[3]<=f0+300));p={...rest,z0:side.z0,...(keep.length?{holes:keep}:{})};h=p.z1-p.z0;grownDown=true}}
   // A column read from the level of its label up (ИР-71535 АР ч.2 л.4 ряд О10, Пс-37 by the gates В-2, В-3: the label at
   // the top of the gate, +5,490, beside the labels of the row over the gate — the column stood +5,490…+12,670, 5,5 m
   // over the wall, a hole of 1,0×5,5 m by the gate): a column of its table's length whose top is a metre and more over
   // the column beside it, that one of the same length from its foot — it stands where that one does.
   let movedDown=false;
   if(!mate&&!grownDown&&q&&!p.leader&&!p.cut&&!p.top&&w<=q.width_mm+40&&Math.abs(h-q.length_mm)<=60){
    const side=v.panels.find(o=>o!==p&&o.z1<=p.z1-1000&&o.z0<=p.z0-1000&&Math.abs(o.z1-o.z0-q.length_mm)<=120&&(Math.abs(o.u1-p.u0)<=60||Math.abs(o.u0-p.u1)<=60));
    if(side){const {holes:_h,...rest}=p;p={...rest,z0:side.z1-q.length_mm,z1:side.z1};h=p.z1-p.z0;movedDown=true}}
   // (the same the other way — Пс-48.1 by the gate В-3 of row О10, read −0,250…+4,400 under a wall of +6,670 with its
   // pair Пс-47 across the gate +2,020…+6,670 over the concrete wall of the niche: a hole of 0,84×2,1 m by the gate —:
   // the top of the column beside a metre and more over it, its table's length down from there is where another column
   // of the view with that top stands)
   let movedUp=false;
   if(!mate&&!grownDown&&!movedDown&&q&&!p.leader&&!p.cut&&!p.top&&w<=q.width_mm+40&&Math.abs(h-q.length_mm)<=60){
    const side=v.panels.find(o=>o!==p&&o.z1>=p.z1+1000&&(Math.abs(o.u1-p.u0)<=60||Math.abs(o.u0-p.u1)<=60)&&v.panels.some(m=>m!==p&&m!==o&&Math.abs(m.z1-o.z1)<=60&&Math.abs(m.z0-(o.z1-q.length_mm))<=60));
    if(side){const {holes:_h,...rest}=p;p={...rest,z0:side.z1-q.length_mm,z1:side.z1};h=p.z1-p.z0;movedUp=true}}
   // The foot of a column read at the ground line (ИР-71535 АР ч.2 л.4, 8: «−0,250» — the ground — under the foot of the
   // wall «−0,080»; Пс-36 of row О10 stood −0,250…+6,930, a slit of 170 mm under the window over it, Пс-116 of row Б
   // 11765 for its table's 11580): the column beside stands 100…300 mm higher — with its table's length from there the
   // column ends where that one does (moved up), or its top stays and the foot comes up to it.
   let footUp=0;
   if(!mate&&!grownDown&&!movedDown&&!movedUp&&q&&!p.leader&&!p.cut&&w<=q.width_mm+40){
    const side=v.panels.find(o=>o!==p&&o.z0-p.z0>=100&&o.z0-p.z0<=300&&(Math.abs(o.u1-p.u0)<=60||Math.abs(o.u0-p.u1)<=60));
    if(side){const d=side.z0-p.z0,lift=hs=>(hs||[]).map(o=>[o[0],o[1],Math.max(0,o[2]-d),o[3]-d]).filter(o=>o[3]-o[2]>=10);
     if(!p.top&&Math.abs(h-q.length_mm)<=60&&Math.abs(side.z1-p.z1-d)<=60){p={...p,z0:p.z0+d,z1:p.z1+d};footUp=d}
     else if(Math.abs(h-d-q.length_mm)<=60){const hs=lift(p.holes),{holes:_h,...rest}=p;p={...rest,z0:p.z0+d,...(hs.length?{holes:hs}:{})};h=p.z1-p.z0;footUp=d}}}
   // (a label on a leader — src/ai-ar-extract.js leaderLabels — takes a piece of its panel, cut on site: not larger than
   // the panel its table gives; a column of the wall between joints longer than that is not it)
   if(p.leader&&q&&!(w<=q.width_mm+40&&h<=q.length_mm+60||h<=q.width_mm+40&&w<=q.length_mm+60)){warnings.push(p.mark+" (лист "+v.sheet+"): по выноске — контур "+Math.round(w)+"×"+Math.round(h)+" больше панели "+q.width_mm+"×"+q.length_mm+" — не поставлена");continue}
   // The panel's middle plane: half its thickness inside the outer face; on the axis of its row — outside it (the side
   // the view is seen from).
   const across0=part?part.line:Math.round(row?face+(low?-t/2:t/2):face+(low?t/2:-t/2)),a=p.u0+off,b=p.u1+off;
   const differs=q&&!(Math.abs(q.width_mm-w)<=40&&Math.abs(q.length_mm-h)<=40||Math.abs(q.length_mm-w)<=40&&Math.abs(q.width_mm-h)<=40||(p.cut||p.top)&&Math.abs(q.width_mm-w)<=40&&h<=q.length_mm+40);
   placements.push({mark:p.mark,name:"Сэндвич-панель стеновая"+(q?.name?" "+q.name:""),type_key:"sandwich_wall",scheme_group:"cladding",geometry_type:"beam",
    fitting_type:"panel",diameter_mm:Math.max(1,Math.round(h)),
    layout:{panel:"wall",thickness_mm:t,...(q?.ral?{ral:q.ral}:{}),...(q?.ral_inside?{ral_inside:q.ral_inside}:{}),...(p.cut?{cut:p.cut}:{}),...(p.top?{top:p.top}:{}),...(q?.code?{code:q.code}:{}),width_mm:Math.round(w),
     // The openings the layout draws in it (a grille, a gate in its corner): its holes, along it from its start and up from its foot.
     ...(p.holes?.length?{holes:p.holes.map(o=>[Math.round(o[0]),Math.round(o[1]),Math.round(o[2]-p.z0),Math.round(o[3]-p.z0)])}:{})},
    ...(v.numbered?{x_mm:a,y_mm:across0,x2_mm:b,y2_mm:across0}:{x_mm:across0,y_mm:a,x2_mm:across0,y2_mm:b}),
    z0_mm:p.z0,z1_mm:p.z0,levels_from:"раскладка панелей АР",confidence:q&&!differs?"high":"medium",section:"АР",view:v,line:across0,side:low?-1:1,...(part?{partition:true}:{}),source_page:v.page,source_file:v.file,
    axis_x:v.numbered?"":axis[0],axis_y:v.numbered?axis[0]:"",sheet:String(v.sheet),sheet_point_pt:p.pt,
    notes:["Раскладка панелей АР, лист "+v.sheet+(q?" · "+q.name+(q.ral?" · RAL "+q.ral+(q.ral_inside?"/"+q.ral_inside:""):""):" · позиции нет в спецификации панелей"),
     ...(footAt!==null?["Низ на линии "+(footAt<0?"−":"+")+(Math.abs(footAt)/1000).toFixed(3).replace(".",",")+" — по длине спецификации "+q.length_mm+" (на виде контур до низа стены)"]:[]),
     ...(grown?["Столбец на виде обрезан проёмом — панель на всю длину спецификации "+q.length_mm+", проём вырезается"]:[]),
     ...(footUp?["Низ столбца на виде — по линии земли; панель по длине спецификации "+q.length_mm+" мм — от низа соседнего столбца, на "+footUp+" мм выше"]:[]),
     ...(movedUp?["Подпись столбца на виде — ниже панели; панель по длине спецификации "+q.length_mm+" мм — под верхом соседнего столбца, над бетонной стенкой"]:[]),
     ...(movedDown?["Подпись столбца на виде — у верха проёма рядом; панель по длине спецификации "+q.length_mm+" мм — на высоте соседнего столбца"]:[]),
     ...(grownDown?["Низ столбца на виде — по линии над дверью; панель на всю длину спецификации "+q.length_mm+", до низа соседней, проём вырезается"]:[]),
     ...(p.cut?["Низ панели по скату кровли: "+p.cut.join(" → ")]:[]),...(p.top?["Верх по скату кровли (обрезать по месту): "+p.top.join(" → ")]:[]),...(differs?["Размер по чертежу "+Math.round(w)+"×"+Math.round(h)+", по спецификации "+q.width_mm+"×"+q.length_mm+sizeTail(w,h,q)]:[])]})
   if(grown)grownSet.add(placements[placements.length-1]);
   if(p.foot_cut)footCuts.set(placements[placements.length-1],{a:a+p.foot_cut[0],b:a+p.foot_cut[1],h:p.foot_cut[2],mark:p.mark});
  }
  // Wheel bumpers beside a gate in two steps (ИР-71535 АР ч.2 л.14 ряд 010, М–Н, gate В-2: «Колесоотбойники —
  // сэндвич-панель RAL 5012, см. ТХ» of the facade, поз. 11 — the lower part of the opening 5000×2100 beside the gate
  // 4030 wide; the panels Пс-47, Пс-48 stand on them): a piece of sandwich panel in the plane of the wall, its size as drawn.
  for(const o of v.bumpers||[]){
   const t=sizeOf(v.panels[0]?.mark,0,0)?.thickness_mm||150,across0=part?part.line:Math.round(row?face+(low?-t/2:t/2):face+(low?t/2:-t/2)),a=o.u0+off,b=o.u1+off;
   placements.push({mark:"Колесоотбойник",name:"Колесоотбойник — сэндвич-панель",type_key:"sandwich_wall",scheme_group:"cladding",geometry_type:"beam",
    fitting_type:"panel",diameter_mm:Math.max(1,o.z1-o.z0),layout:{panel:"wall",thickness_mm:t,ral:"5012",width_mm:o.u1-o.u0,bumper:true},
    ...(v.numbered?{x_mm:a,y_mm:across0,x2_mm:b,y2_mm:across0}:{x_mm:across0,y_mm:a,x2_mm:across0,y2_mm:b}),
    z0_mm:o.z0,z1_mm:o.z0,levels_from:"раскладка панелей АР",confidence:"medium",section:"АР",view:v,line:across0,side:low?-1:1,source_page:v.page,source_file:v.file,
    axis_x:v.numbered?"":axis[0],axis_y:v.numbered?axis[0]:"",sheet:String(v.sheet),
    notes:["Колесоотбойник у ворот по раскладке АР, лист "+v.sheet+": "+(o.u1-o.u0)+"×"+(o.z1-o.z0)+" — нижняя часть проёма рядом с воротами; сэндвич-панель RAL 5012 по ведомости отделки фасада (поз. 11, «см. ТХ» — раздела ТХ нет, размер по раскладке)"]});
  }
 }
 // The wall of the building beside (ИР-71535 АР ч.2 л.5 «по фасаду 3-1»: Пс-110, Пс-111, Пс-113 on the shop ММА, where its
 // old panels come off up to +8,000 — АР ч.1 л.9; the engineer 11.11.2026: «Ставить на стену ММА»): along its axes as the
 // plans put them on the grid; across, on the line of its axes of the other way outside the grid nearest to it (its row
 // «К» west of «01»), its outer face where the walls of ours across it end against it (their pieces of 240 at the
 // hatched wall of the shop), else on that axis. Its steel is not in the КМ of the set: said in the note.
 for(const v of later){
  const name="«"+v.title+"» (лист "+v.sheet+")",k=alien(v),along=foreign[k],acrossMap=k==="y"?foreign.x:foreign.y,grid=k==="y"?px:py;
  const a1=v.axes[0],a2=v.axes[v.axes.length-1],s=v.axes.length>=2?(along.get(a2.name)-along.get(a1.name))/(a2.mm-a1.mm):1;
  if(!(Math.abs(Math.abs(s)-1)<=.03)){warnings.push(name+": оси здания рядом по плану ("+v.axes.map(a=>a.name+" "+along.get(a.name)).join(", ")+") не сходятся с размерами вида — не поставлена");continue}
  const dir=Math.sign(s),pos=u=>along.get(a1.name)+dir*(u-a1.mm);
  const lo=Math.min(...grid.values()),hi=Math.max(...grid.values());
  const out=[...acrossMap].filter(([,v])=>v<lo-100||v>hi+100).sort((p,q)=>Math.min(Math.abs(p[1]-lo),Math.abs(p[1]-hi))-Math.min(Math.abs(q[1]-lo),Math.abs(q[1]-hi)))[0];
  if(!out){warnings.push(name+": оси здания рядом поперёк стены на планах не найдены — не поставлена");continue}
  const west=out[1]<lo,span=v.panels.map(p=>[pos(p.u0),pos(p.u1)]).flat(),y0=Math.min(...span)-1500,y1=Math.max(...span)+1500;
  // (the ends of the walls of ours across it, toward it, between its axis and 1,5 m inside the grid)
  const ends=placements.filter(p=>p.type_key==="sandwich_wall"&&p.view&&!later.includes(p.view)&&(k==="y"?p.y_mm===p.y2_mm&&p.y_mm>=y0&&p.y_mm<=y1:p.x_mm===p.x2_mm&&p.x_mm>=y0&&p.x_mm<=y1))
   .map(p=>{const e=k==="y"?[p.x_mm,p.x2_mm]:[p.y_mm,p.y2_mm];return west?Math.min(...e):Math.max(...e)}).filter(e=>west?e>=out[1]-50&&e<=lo+1500:e<=out[1]+50&&e>=hi-1500);
  const face=ends.length?(west?Math.min(...ends):Math.max(...ends)):out[1],side=west?-1:1;
  const near=[...grid].reduce((b,a)=>Math.abs(a[1]-face)<Math.abs(b[1]-face)?a:b)[0],where=(k==="y"?"по ряду ":"по оси ")+out[0]+" здания рядом";
  for(const p of v.panels){
   if(spec.size&&!spec.has(p.mark)){warnings.push(p.mark+" (лист "+v.sheet+"): нет в спецификациях панелей — не поставлена");continue}
   const w=p.u1-p.u0,h=p.z1-p.z0,q=sizeOf(p.mark,w,h),t=q?.thickness_mm||150;
   if(p.leader&&q&&!(w<=q.width_mm+40&&h<=q.length_mm+60||h<=q.width_mm+40&&w<=q.length_mm+60)){warnings.push(p.mark+" (лист "+v.sheet+"): по выноске — контур "+Math.round(w)+"×"+Math.round(h)+" больше панели "+q.width_mm+"×"+q.length_mm+" — не поставлена");continue}
   const line=Math.round(face+side*t/2),e0=Math.round(Math.min(pos(p.u0),pos(p.u1))),e1=Math.round(Math.max(pos(p.u0),pos(p.u1)));
   const differs=q&&!(Math.abs(q.width_mm-w)<=40&&Math.abs(q.length_mm-h)<=40||Math.abs(q.length_mm-w)<=40&&Math.abs(q.width_mm-h)<=40);
   placements.push({mark:p.mark,name:"Сэндвич-панель стеновая"+(q?.name?" "+q.name:""),type_key:"sandwich_wall",scheme_group:"cladding",geometry_type:"beam",
    fitting_type:"panel",diameter_mm:Math.max(1,Math.round(h)),
    layout:{panel:"wall",thickness_mm:t,...(q?.ral?{ral:q.ral}:{}),...(q?.ral_inside?{ral_inside:q.ral_inside}:{}),...(q?.code?{code:q.code}:{}),width_mm:Math.round(w),existing:true},
    ...(k==="y"?{x_mm:line,y_mm:e0,x2_mm:line,y2_mm:e1}:{x_mm:e0,y_mm:line,x2_mm:e1,y2_mm:line}),
    z0_mm:p.z0,z1_mm:p.z0,levels_from:"раскладка панелей АР",confidence:"medium",section:"АР",view:v,line,source_page:v.page,source_file:v.file,
    axis_x:k==="y"?near:"",axis_y:k==="y"?"":near,sheet:String(v.sheet),sheet_point_pt:p.pt,
    notes:["Раскладка панелей АР, лист "+v.sheet+(q?" · "+q.name+(q.ral?" · RAL "+q.ral+(q.ral_inside?"/"+q.ral_inside:""):""):" · позиции нет в спецификации панелей"),
     "На стене существующего здания рядом: "+where+"; оси "+v.axes.map(a=>a.name).join(", ")+" — по плану АР, лист "+foreign.sheet[k+a1.name]+(ends.length?"; наружная грань — где к ней примыкают наши стены":"; по оси здания — примыкания наших стен не найдено, проверьте"),
     "Ригели здания рядом, на которых держится панель, в КМ комплекта не показаны",
     ...(differs?["Размер по чертежу "+Math.round(w)+"×"+Math.round(h)+", по спецификации "+q.width_mm+"×"+q.length_mm+sizeTail(w,h,q)]:[])]})
  }
 }
 // The building beside itself (ИР-71535 АР ч.1 л.5 «План кровли»: «Существующее здание цеха ММА» west of «01» — the
 // engineer 11.11.2026, again 12.11: «существующее здание показать одним элементом на схеме»; src/ai-ar-extract.js
 // existingPlan): one block, not steel. Along — from its axis next to the grid (the tick of the chain of dimensions under the
 // plan nearest the grid on its side, «К» 850 from «01») out, by the numbers of the chain where it is broken («72000» in 190
 // pt), by the scale elsewhere; across — between its axes of the other way placed by the plans (rows «3»…«1»). Its roofs by
 // the marks over them: each group of marks a part — the eaves the lowest, the ridge the highest, on the line of the ridge
 // mark; parts meet at the tick of the chain next to the nearer group («И1»: +20,080/+24,200 from «К» to «И1», +12,000/
 // +15,850 on to «А»). One element for the set.
 for(const p of ar){
  const ex=p.ar.existing,fit=planFit.get(p);if(!ex||!fit||placements.some(q=>q.type_key==="existing_building"))continue;
  const sheet=p.pdfPage||p.page,lab=ex.label;
  for(const k of ["x","y"]){
   const fa=k==="x"?fit.fx:fit.fy,fc=k==="x"?fit.fy:fit.fx,grid=k==="x"?px:py,across=k==="x"?foreign.y:foreign.x;
   const pt=mm=>(mm-fa.a)/fa.b,e0=pt(Math.min(...grid.values())),e1=pt(Math.max(...grid.values())),lo=Math.min(e0,e1),hi=Math.max(e0,e1),lp=k==="x"?lab.x:lab.y;
   if(lp>=lo&&lp<=hi)continue;
   const out=lp<lo?-1:1,beyond=v=>out<0?v<lo-1:v>hi+1;
   // (a chain along this way — horizontal for x —: the one with the most ticks beyond the grid on the building's side)
   const chains=(ex.chains||[]).filter(c=>(k==="x")===!c.vertical).map(c=>({c,n:c.ticks.filter(beyond).length})).filter(o=>o.n>=2).sort((a,b)=>b.n-a.n);
   if(!chains.length){warnings.push("«"+lab.str+"» (лист "+sheet+"): цепочки размеров здания на плане нет — не показано");break}
   const ch=chains[0].c,ts=ch.ticks.filter(beyond).sort((a,b)=>out<0?b-a:a-b),sc=Math.abs(fa.b);
   const mmAt=new Map([[ts[0],Math.round(fa.a+fa.b*ts[0])]]);
   // (a number between the ticks — not shorter than drawn: a break shortens the drawing, never lengthens it; «850» written
   // left of its 12 pt over «И1»…«К» of 330 pt is not it)
   for(let i=1;i<ts.length;i++){const a=Math.min(ts[i-1],ts[i]),b=Math.max(ts[i-1],ts[i]),raw=(b-a)*sc,d=ch.dims.filter(o=>o.x>a&&o.x<b&&o.v>=raw*.9).sort((p,q)=>Math.abs(p.x-(a+b)/2)-Math.abs(q.x-(a+b)/2));
    const len=d.length?d[0].v:Math.round(raw/5)*5;mmAt.set(ts[i],mmAt.get(ts[i-1])+out*(fa.b>0?1:-1)*len)}
   // (across: between its axes of the other way on the plans, else between the marks)
   // (an axis «А/1» of the grid's own — between «А» and «Б», not in the grid — is not the building's)
   const acr=[...across].filter(([n])=>!(k==="x"?py:px).has(String(n).split("/")[0])).map(([,v])=>v);
   const lv=(ex.levels||[]).filter(l=>out<0?l.x1<ts[0]:l.x0>ts[0]).filter(l=>out<0?l.x0>ts[ts.length-1]-40:l.x1<ts[ts.length-1]+40);
   if(acr.length<2||!lv.length){warnings.push("«"+lab.str+"» (лист "+sheet+"): "+(acr.length<2?"оси здания поперёк на планах не найдены":"отметок его кровли на плане нет")+" — не показано");break}
   const c0=Math.min(...acr),c1=Math.max(...acr);
   const groups0=[];for(const l of lv.slice().sort((a,b)=>out<0?b.x0-a.x0:a.x0-b.x0)){const m=(l.x0+l.x1)/2,g=groups0[groups0.length-1];if(g&&Math.abs(m-g.m)<=60){g.list.push(l);g.m=(g.m*(g.list.length-1)+m)/g.list.length}else groups0.push({m,list:[l]})}
   // (a roof is marked at its eaves and its ridge: a lone mark beside — «+20,410» of the roof of ours crowded over the axis
   // «К» — is not a part of it)
   const groups=groups0.length>1?groups0.filter(g=>g.list.length>=2):groups0;if(!groups.length)break;
   const parts=[];let from=ts[0];
   groups.forEach((g,i)=>{const nx=groups[i+1];let to=ts[ts.length-1];
    if(nx){const mid=ts.filter(x=>out<0?x<g.m&&x>nx.m:x>g.m&&x<nx.m);to=mid.length?mid[0]:ts.find(x=>out<0?x<g.m:x>g.m)||to}
    const vs=g.list.map(l=>l.v),eaves=Math.min(...vs),ridge=Math.max(...vs),top=g.list.filter(l=>l.v===ridge),ry=top.reduce((s,l)=>s+l.y,0)/top.length;
    // (on its axis of that way the plans place — «2», the text a little over its line)
    let at=Math.round(fc.a+fc.b*ry);const ax=acr.filter(v=>Math.abs(v-at)<=1500).sort((p,q)=>Math.abs(p-at)-Math.abs(q-at))[0];if(ax!==undefined)at=ax;
    parts.push({a0:mmAt.get(from),a1:mmAt.get(to),eaves,ridge,...(ridge>eaves?{ridge_at:Math.max(c0,Math.min(c1,at))}:{})});from=to});
   const ok=parts.filter(q=>q.a0!==undefined&&q.a1!==undefined&&Math.abs(q.a1-q.a0)>=1000);if(!ok.length)break;
   // (its wall toward the grid where the panels of the АР on it are — «по фасаду 3-1», Пс-110…Пс-113 at x 160…280: the shop's
   // wall outside its axis «К», its roof on the plan up to «01» —, the inner face of those panels; within 2,5 m of the axis)
   const skin=placements.filter(q=>q.layout?.existing&&(k==="x"?q.x_mm===q.x2_mm:q.y_mm===q.y2_mm)).map(q=>(k==="x"?q.x_mm:q.y_mm)+out*(q.layout.thickness_mm||0)/2)
    .filter(v=>(v-ok[0].a0)*-out>=0&&(v-ok[0].a0)*-out<=2500);
   if(skin.length)ok[0].a0=Math.round(out<0?Math.min(...skin):Math.max(...skin));
   const far=ok[ok.length-1].a1,near=ok[0].a0,mid=Math.round((c0+c1)/2),name=(/[А-ЯЁA-Z]{2,}[^\s]*$/u.exec(lab.str)||[])[0]||"Здание рядом";
   const fmt=v=>"+"+(v/1000).toFixed(3).replace(".",",");
   placements.push({mark:name,name:lab.str+" (существующее, условно)",type_key:"existing_building",scheme_group:"cladding",geometry_type:"beam",fitting_type:"building",
    diameter_mm:Math.max(...ok.map(q=>q.ridge)),layout:{building:{along:k,parts:ok,across:[Math.round(c0),Math.round(c1)]}},
    ...(k==="x"?{x_mm:far,y_mm:mid,x2_mm:near,y2_mm:mid}:{x_mm:mid,y_mm:far,x2_mm:mid,y2_mm:near}),z0_mm:0,z1_mm:0,
    levels_from:"план кровли АР",confidence:"medium",section:"АР",axis_x:"",axis_y:"",sheet:String(sheet),source_page:p.page,source_file:p.sourceName||"",
    notes:["Существующее здание рядом — одним блоком, условно (не металл, в монтаж не входит); план АР, лист "+sheet,
     "Части: "+ok.map(q=>"от "+q.a0+" до "+q.a1+" мм по "+(k==="x"?"X":"Y")+" — карниз "+fmt(q.eaves)+(q.ridge>q.eaves?", конёк "+fmt(q.ridge):"")).join("; "),
     "Поперёк — между осями здания по планам ("+Math.round(c0)+"…"+Math.round(c1)+" мм)"]});
   break
  }
 }
 // Funnels of the inner drain from the plan of the roof (src/ai-ar-extract.js roofFunnels: ИР-71535 АР ч.1 л.11 — the inner
 // circle of the sign, Ø 180 mm; the engineer, 16.11.2026 «чет я вижу по крайнемере 4 воронки с каждой стороны»): each a
 // point of the plan on the grid; the circles of that size only — 160…220 mm across (the pipes of the outer drain, Ø 150, and
 // the bubbles are not). Placed at the level of the roof by the 3D in their gutters (src/scheme-three-view.js
 // innerFunnels). Not steel, not mounted.
 {let made=0;const seen=[];
  for(const p of ar){const fit=planFit.get(p);if(!fit||!(p.ar.roofFunnels||[]).length)continue;const sc=(Math.abs(fit.fx.b)+Math.abs(fit.fy.b))/2;
   for(const o of p.ar.roofFunnels){const d=2*o.r*sc;if(d<160||d>220)continue;
    const X=Math.round(fit.fx.a+fit.fx.b*o.x),Y=Math.round(fit.fy.a+fit.fy.b*o.y);if(seen.some(q=>Math.hypot(q[0]-X,q[1]-Y)<300))continue;seen.push([X,Y]);
    placements.push({mark:"Воронка",name:"Воронка внутреннего водостока по плану кровли АР",type_key:"roof_funnel",scheme_group:"cladding",geometry_type:"beam",fitting_type:"funnel",
     diameter_mm:Math.round(d),layout:{funnel:{d_mm:Math.round(d)}},x_mm:X,y_mm:Y,x2_mm:X,y2_mm:Y,z0_mm:0,z1_mm:0,
     levels_from:"план кровли АР",confidence:"medium",section:"АР",axis_x:"",axis_y:"",sheet:String(p.pdfPage||p.page),source_page:p.page,source_file:p.sourceName||"",
     notes:["Воронка внутреннего организованного водостока по плану кровли АР, лист "+(p.pdfPage||p.page)+" (ВК — по разделу ВК); в 3D — в своём желобе","Не металл, в монтаж металлоконструкций не входит"]});made++}}
  if(made)warnings.push("Воронки внутреннего водостока по плану кровли АР: "+made)}
 // The same panels drawn in two views of one wall (ИР-71535 АР ч.2 л.5: «по ряду К, в осях 01-03» draws on two Пс-112
 // past 03 that «по ряду К, в осях 03-04» draws too — placed 75 mm apart, one in the other): of the two the panel of
 // the view whose title's axes it stands between; the other is left out, said.
 {const named=v=>{const m=/в\s+осях\s+([0-9А-ЯЁA-Z]+(?:\/\d+)?)\s*[-–—]\s*([0-9А-ЯЁA-Z]+(?:\/\d+)?)/iu.exec(v.title||"");if(!m)return null;
   const map=v.numbered?px:py,at=n=>{n=n.toUpperCase();if(map.has(n))return map.get(n);if(/^\d/.test(n)){n=n.replace(/^0+(?=\d)/,"");for(const [k,mm] of map)if((/\d+(?:\/\d+)?/.exec(k)||[])[0]===n)return mm}return null};
   const a=at(m[1]),b=at(m[2]);return a===null||b===null?null:[Math.min(a,b),Math.max(a,b)]};
  const inside=p=>{const r=named(p.view);if(!r)return null;const m=((p.view.numbered?p.x_mm+p.x2_mm:p.y_mm+p.y2_mm))/2;return m>=r[0]-100&&m<=r[1]+100};
  const walls=placements.filter(p=>p.type_key==="sandwich_wall"&&p.view&&!later.includes(p.view)),gone=new Set();
  for(const p of walls)for(const q of walls){
   if(p===q||p.view===q.view||gone.has(p)||gone.has(q)||p.view.numbered!==q.view.numbered||Math.abs(p.line-q.line)>100)continue;
   const lo=e=>p.view.numbered?Math.min(e.x_mm,e.x2_mm):Math.min(e.y_mm,e.y2_mm),hi=e=>p.view.numbered?Math.max(e.x_mm,e.x2_mm):Math.max(e.y_mm,e.y2_mm);
   const ou=Math.min(hi(p),hi(q))-Math.max(lo(p),lo(q)),oz=Math.min(p.z0_mm+p.diameter_mm,q.z0_mm+q.diameter_mm)-Math.max(p.z0_mm,q.z0_mm);
   if(ou<Math.min(hi(p)-lo(p),hi(q)-lo(q))*.5||oz<Math.min(p.diameter_mm,q.diameter_mm)*.5)continue;
   if(inside(p)===false&&inside(q)===true){gone.add(p);warnings.push(p.mark+" (лист "+p.sheet+", «"+p.view.title+"»): за осями вида, то же место — на виде «"+q.view.title+"» — не поставлена второй раз")}}
  if(gone.size)for(let i=placements.length-1;i>=0;i--)if(gone.has(placements[i]))placements.splice(i,1)}
 // The panels of a layout stand edge to edge (the lock of a sandwich panel): a gap of up to 100 mm between a panel and
 // the next one along the wall or over it is a misreading of the sheet (ПН-2 of 7070 read 6995 high under ПН-30 — a slit
 // of 70 mm seen through, the engineer 27.10.2026 «там не должно быть просветов»): the panel is drawn up to its neighbour.
 // A wider gap is left (an opening, a column between the fields).
 for(const v of views){
  const list=placements.filter(p=>p.view===v),lo=p=>v.numbered?p.x_mm:p.y_mm,hi=p=>v.numbered?p.x2_mm:p.y2_mm,top=p=>p.z0_mm+p.diameter_mm;
  for(const p of list){
   // (a column grown over its opening — its top where its neighbours end: not up to a panel of the next band beside the opening)
   const up=grownSet.has(p)?[]:list.filter(q=>q!==p&&Math.min(hi(q),hi(p))-Math.max(lo(q),lo(p))>=100&&q.z0_mm-top(p)>0&&q.z0_mm-top(p)<=100).map(q=>q.z0_mm-top(p));
   if(up.length){const g=Math.min(...up);p.diameter_mm+=g;p.notes.push("Верх поднят на "+g+" мм до панели над ней (шов без зазора)")}
   const next=list.filter(q=>q!==p&&Math.min(top(q),top(p))-Math.max(q.z0_mm,p.z0_mm)>=100&&lo(q)-hi(p)>0&&lo(q)-hi(p)<=100).map(q=>lo(q)-hi(p));
   if(next.length){const g=Math.min(...next);if(v.numbered)p.x2_mm+=g;else p.y2_mm+=g;p.layout.width_mm+=g;p.notes.push("Край продлён на "+g+" мм до соседней панели (шов без зазора)")}
  }
 }
 // A panel of the upper tier over one whose top is cut along a slope (ИР-71535 АР ч.2 л.6 ряд Ж: Пс-79…Пс-83 up to
 // +7,445…+6,745 by the slope, Пс-89 over them drawn from a flat line inside that slope — 30 mm of one in the other): its
 // foot follows that top — the joint of the tiers is the sloped line, the upper panel cut along it.
 for(const v of views){
  const list=placements.filter(p=>p.view===v),lo=p=>v.numbered?Math.min(p.x_mm,p.x2_mm):Math.min(p.y_mm,p.y2_mm),hi=p=>v.numbered?Math.max(p.x_mm,p.x2_mm):Math.max(p.y_mm,p.y2_mm);
  for(const p of list){if(p.layout.cut||p.layout.top&&Math.abs(p.layout.top[0]-p.layout.top[1])<1)continue;
   const q=list.find(q=>q!==p&&Array.isArray(q.layout.top)&&Math.abs(q.layout.top[0]-q.layout.top[1])>=20&&Math.min(hi(p),hi(q))-Math.max(lo(p),lo(q))>=(hi(p)-lo(p))*.8&&
    p.z0_mm>=Math.min(...q.layout.top)-150&&p.z0_mm<=Math.max(...q.layout.top)+150&&q.z0_mm<p.z0_mm);
   if(!q)continue;const top=p.z0_mm+p.diameter_mm,z0=Math.min(...q.layout.top);
   p.layout.cut=q.layout.top.slice();p.z0_mm=p.z1_mm=z0;p.diameter_mm=Math.max(1,top-z0);
   p.notes.push("Низ по скошенному верху панели под ней ("+q.mark+"): "+q.layout.top.join(" → "))}
 }
 // (an opening its note puts at another level than the view draws it — src/ai-ar-extract.js noteLevels)
 const lv=mm=>(mm<0?"−":"+")+(Math.abs(mm)/1000).toFixed(3).replace(".",",");
 for(const v of views)for(const o of v.openings||[]){const at=(v.title||"схема раскладки")+" (лист "+v.sheet+"), отверстие "+(o.u1-o.u0)+"×"+(o.z1-o.z0);
  if(o.drawn_z0!=null)warnings.push(at+": по выноске отм. низа "+lv(o.z0)+", на виде нарисовано на "+lv(o.drawn_z0)+" — вырезано по выноске, проверьте");
  if(o.note_z0!=null)warnings.push(at+": на виде отметка низа "+lv(o.z0)+", в выноске "+lv(o.note_z0)+" — вырезано по виду"+(o.by_facade?" (так же на "+o.by_facade+")":", проверьте"))}
 // Windows, doors and gates in the openings of the walls: the block of its table whose size fits the opening (a window
 // block is 40 smaller than its opening, a door 40 narrower; one at the foot of the wall stands on ±0,000). Outer doors
 // («ДБН», «ДСН») first; each position as many times as its table counts, then again with a note.
 const fills=ar.flatMap(p=>p.ar.fills||[]),used=new Map();
 // The block as its scheme in the АР draws it (from outside), turned to the direction of its record (along the axes): a
 // facade whose axes fall to the right shows it mirrored. Outside — the side of the facade. Its colour from the finish
 // of the facade (window profiles, gates and doors); a window's sill and its board (the length 40 over the block).
 const finish=ar.flatMap(p=>p.ar.finish||[]),sills=Object.assign({},...ar.map(p=>p.ar.sills||{})),boards=sills.boards||[];
 // (its name: the line of the specification when there is one — «Ворота тканевые вертикального подъема 10740 х 10930»)
 const fillName=f=>(f.title&&f.title.length>6?f.title:{window:"Окно",door:"Дверь",gate:"Ворота"}[f.kind])+" "+f.name;
 const fillLayout=(f,numbered,reversed,t)=>{
  const W=f.width_mm,low=numbered!==reversed,sk=f.sketch||{},flip=u=>reversed?W-u:u,box=r=>reversed?[W-r[1],W-r[0],r[2],r[3]]:r;
  const lay={opening:f.kind,thickness_mm:t,width_mm:W,outside:numbered?[0,low?-1:1]:[low?-1:1,0]};
  const end=h=>h==="left"?(reversed?"end":"start"):h==="right"?(reversed?"start":"end"):h;
  if(sk.fields)lay.fields=sk.fields.map(x=>({u:reversed?[W-x.u[1],W-x.u[0]]:x.u,z:x.z,sash:x.sash,...(x.open?{open:x.open,handle:end(x.handle)}:{})})).sort((a,b)=>a.u[0]-b.u[0]||a.z[0]-b.z[0]);
  if(sk.joints)lay.joints=sk.joints.map(flip).sort((a,b)=>a-b);
  if(sk.wicket)lay.wicket=box(sk.wicket);
  if(sk.panes)lay.panes=sk.panes.map(box);
  // (the kind of a gate by its specification — src/ai-ar-extract.js fillKinds: «тканевые вертикального подъема»,
  // «секционные», «откатные», «распашные»; its wicket, the side it slides to, the clear opening of a curtain)
  if(f.kind==="gate"){if(f.gate)lay.gate=f.gate;if(f.wicket&&!lay.wicket)lay.wicket_spec=true;if(f.slide)lay.slide=reversed?(f.slide==="right"?"left":"right"):f.slide;if(Array.isArray(f.clear_mm))lay.clear_mm=f.clear_mm}
  const c=finish.find(x=>x.what.includes(f.kind));if(c?.ral)lay.ral=c.ral;else if(c?.colour)lay.colour=c.colour;
  if(f.kind==="window"){if(sills.sill_ral)lay.sill_ral=sills.sill_ral;const bd=boards.find(q=>Math.abs(q.length_mm-W-40)<=15);if(bd)lay.board_mm=bd.depth_mm}
  return lay
 };
 const fitOf=(o,h,floor)=>{
  let best=null;
  for(const f of fills){
   const shapes=f.kind==="window"?[[40,40]]:f.kind==="door"?[[40,20],[40,40]]:[[0,0],[40,20]];
   for(const [dw,dh] of shapes){
    const ew=f.width_mm+dw,eh=f.height_mm+dh,dwid=o.u1-o.u0-ew,ow=Math.abs(dwid),oh=h-eh;
    // A door or a gate may stand under a panel higher than it (a transom, a louvre over it), and in a gap between the
    // joints of the panels wider than it (the pieces of panels beside it drawn without their labels).
    const wide=f.kind!=="window"&&o.base&&dwid>0&&dwid<=260;
    if(ow>60&&!wide||!(Math.abs(oh)<=60||f.kind!=="window"&&o.base&&oh>0&&oh<=900))continue;
    const outer=f.kind!=="door"||/^Д[БС]?Н/u.test(f.name),left=(f.count||1)-(used.get(f.pos)||0);
    const score=ow*(wide?.5:1)+Math.abs(oh)*(oh>0&&f.kind!=="window"?.2:1)+(outer?0:200)+(left>0?0:500);
    if(!best||score<best.score)best={f,score,dh}
   }
  }
  return best
 };
let loose=0;
 // The facades show every window, door and gate by its label («ОК-1», «Д-7», «В-1») at its block: the block of the size
 // its table gives, in the rectangle of that size (or of its opening: a window 40 larger, a door 40 wider and 20 higher)
 // nearest the label, in the wall of that side whose panels are round it (a facade shows a lower wall in front and a
 // higher one behind it). The panels the block crosses get its hole. Without facade sheets — the openings of the layouts.
 const blocks=new Map();for(const f of fills)if(!blocks.has(f.pos))blocks.set(f.pos,f);
 const facades=ar.flatMap(p=>(p.ar.facades||[]).map(v=>({...v,sheet:p.pdfPage||p.page,page:p.page,file:p.sourceName||""})));
 const walls=views.map(v=>({v,off:shift(v),list:placements.filter(p=>p.view===v)})).filter(w=>w.off!==null&&w.list.length);
 const fillOf=(f,numbered,reversed,a,b,z,wall,src,notes,over)=>{const sheet=src.sheet;
  const line=wall.line,t=wall.layout?.thickness_mm||150;
  placements.push({mark:f.pos,name:fillName(f),type_key:f.kind,scheme_group:"openings",geometry_type:"beam",
   fitting_type:f.kind,diameter_mm:f.height_mm,layout:{...fillLayout(f,numbered,reversed,t),...(wall.plan?{plan:true}:{})},
   ...(numbered?{x_mm:Math.round(a),y_mm:line,x2_mm:Math.round(b),y2_mm:line}:{x_mm:line,y_mm:Math.round(a),x2_mm:line,y2_mm:Math.round(b)}),
   z0_mm:z,z1_mm:z,levels_from:"фасады АР",confidence:over?"low":"high",section:"АР",axis_x:wall.axis_x,axis_y:wall.axis_y,sheet:String(sheet),source_page:src.page,source_file:src.file,
   notes:[...notes,...(over?["Таких по спецификации "+(f.count||1)+" — этот сверх, проверьте"]:[])]})
 };
 // A block whose edge goes a little into a panel of its wall (ИР-71535 АР ч.1 л.15–17: ОК-5 by the middle of its
 // rectangle on the facade at +11,490 — the panels of the layout end under it at +11,500, 10 mm of the window in Пс-137
 // along all its 19,2 m; ОК-4 13 mm in the panel beside it): moved, up to 60 mm, into the opening the panels leave —
 // the layout draws the opening it is mounted in —, when that puts it in no other panel; else the panels get its hole.
 // A window at the end of its wall's run — ИР-71535 ОК-4 of row О10 at +7,100 by Ж, 4000 at 32268…36268 while the
 // panels over it end at 36230 (beyond, the step wall and the lower roof): 38 mm and its reveal in the air — the
 // engineer, 13.11.2026: «откос вообще стоит где попало» —: no further than the panels over its head, up to 100 mm;
 // the panel at its other end gets its hole.
 // The opening the columns of panels leave beside it, of its width (40 mm either way), up to 150 mm off — the layout
 // draws the opening it is mounted in, the facade is drawn looser: ИР-71535 АР ч.1 л.16 row О10, the doors Д-3 at
 // 34280, 38293, 49300 and the gates В-2, В-3, ОК-4 over В-3 70…115 mm along the wall from the openings of the layout
 // АР ч.2 л.4, л.14 — a slit of 70…100 mm from the floor to the head on one side, the door in the panel on the other
 // (the engineer, 17.11.2026 export, «дожми до 0»): moved into that opening — to its middle, a gate of 4000 in 4030
 // with 15 mm a side under its reveals —, before the rest.
 const intoGap=(numbered,a,b,z,H,list)=>{
  const c=(a+b)/2,w=b-a;let L=-Infinity,R=Infinity;
  for(const p of list){if(p.layout.cut||p.layout.top)continue;const p0=numbered?p.x_mm:p.y_mm,p1=numbered?p.x2_mm:p.y2_mm,lo=Math.min(p0,p1),hi=Math.max(p0,p1);
   const oz=Math.min(z+H,p.z0_mm+p.diameter_mm)-Math.max(z,p.z0_mm);if(oz<Math.min(H/2,300))continue;
   if((lo+hi)/2<c){if(hi<c)L=Math.max(L,hi)}else if(lo>c)R=Math.min(R,lo)}
  if(!isFinite(L)||!isFinite(R)||Math.abs(R-L-w)>40)return 0;
  const u=R-L>=w?(L+R)/2-c:(Math.abs(L-a)<=Math.abs(R-b)?L-a:R-b);
  return Math.abs(u)>5&&Math.abs(u)<=150?Math.round(u):0
 };
 const seatBlock=(numbered,a,b,z,H,list,floor=false)=>{
  const g=intoGap(numbered,a,b,z,H,list);
  if(g){const r=seatBlock1(numbered,a+g,b+g,z,H,list,floor);return{a:r.a,b:r.b,z:r.z,moved:[g+(r.moved?r.moved[0]:0),r.moved?r.moved[1]:0]}}
  return seatBlock1(numbered,a,b,z,H,list,floor)
 };
 const seatBlock1=(numbered,a,b,z,H,list,floor=false)=>{
  const res=seatBlock0(numbered,a,b,z,H,list,floor);if(floor)return res;
  const head=list.filter(p=>!p.layout.cut).map(p=>{const p0=numbered?p.x_mm:p.y_mm,p1=numbered?p.x2_mm:p.y2_mm;return{lo:Math.min(p0,p1),hi:Math.max(p0,p1),z0:p.z0_mm}})
   .filter(q=>Math.abs(q.z0-(res.z+H))<=60&&Math.min(res.b,q.hi)-Math.max(res.a,q.lo)>1);
  if(!head.length)return res;
  const lo=Math.min(...head.map(q=>q.lo)),hi=Math.max(...head.map(q=>q.hi)),over=res.b-hi,under=lo-res.a;
  const u=over>1&&over<=100&&under<=1?-over:under>1&&under<=100&&over<=1?under:0;if(!u)return res;
  const mv=res.moved?[res.moved[0]+u,res.moved[1]]:[u,0];return{a:res.a+u,b:res.b+u,z:res.z,moved:mv}
 };
 const seatBlock0=(numbered,a,b,z,H,list,floor=false)=>{
  const bs=list.filter(p=>!p.layout.cut&&!p.layout.top).map(p=>{const p0=numbered?p.x_mm:p.y_mm,p1=numbered?p.x2_mm:p.y2_mm;return{lo:Math.min(p0,p1),hi:Math.max(p0,p1),z0:p.z0_mm,z1:p.z0_mm+p.diameter_mm}});
  // (the panels it goes into: thin — less than 60 mm one way —, deep — the hole of a panel it stands in, cut round it)
  const into=(a,b,z0,z1)=>{let thin=0,deep=0;for(const q of bs){const ou=Math.min(b,q.hi)-Math.max(a,q.lo),oz=Math.min(z1,q.z1)-Math.max(z0,q.z0);if(ou>1&&oz>1){if(ou<60||oz<60)thin++;else deep++}}return{thin,deep}};
  const now=into(a,b,z,z+H);if(!now.thin)return{a,b,z};
  let up=0,down=0,right=0,left=0;
  for(const q of bs){const ou=Math.min(b,q.hi)-Math.max(a,q.lo),oz=Math.min(z+H,q.z1)-Math.max(z,q.z0);if(ou<=1||oz<=1)continue;
   if(ou>=20&&oz<60){if(q.z0<z)up=Math.max(up,q.z1-z);else down=Math.max(down,z+H-q.z0)}
   else if(oz>=20&&ou<60){if(q.lo<a)right=Math.max(right,q.hi-a);else left=Math.max(left,b-q.lo)}}
  // (a door or a gate on the floor stays on it: the panel over it is cut)
  const dz=floor?0:up&&!down?up:down&&!up?-down:0,du=right&&!left?right:left&&!right?-left:0;
  let best=null;
  for(const [u,w] of [[du,dz],[0,dz],[du,0]]){if(!u&&!w)continue;const o=into(a+u,b+u,z+w,z+w+H);if(o.deep>now.deep)continue;if(!o.thin)return{a:a+u,b:b+u,z:z+w,moved:[u,w]};
   if(!best||o.thin<best.thin)best={thin:o.thin,u,w}}
  // (none clear of every panel: the move that leaves it in the fewest — ОК-5 of ряд Б 7 mm into the 20 panels under it and
  // 53 mm into Пс-124 at its end: up the 7 mm, the panel at the end gets its hole)
  // (a door on the floor a little wider than the opening the panels leave — ИР-71535 Д-3 of row О10, 1000 in an opening
  // of 995: it stood 55 mm in the panel on one side and 50 mm short of the panel on the other, a slit from the floor to
  // its head — the engineer, 12.11.2026: «щели смотри везде» —: to the edge of that opening, the panel on the other side cut by the 5 mm left)
  if(floor&&du){let e=0;for(const q of bs){const ou=Math.min(b+du,q.hi)-Math.max(a+du,q.lo),oz=Math.min(z+H,q.z1)-Math.max(z,q.z0);if(ou>1&&ou<60&&oz>=20)e=Math.max(e,ou)}
   if(e<=10&&Math.abs(du)<=60&&into(a+du,b+du,z,z+H).deep<=now.deep)return{a:a+du,b:b+du,z,moved:[du,0]}}
  if(best&&best.thin<now.thin)return{a:a+best.u,b:b+best.u,z:z+best.w,moved:[best.u,best.w]};
  return{a,b,z}
 };
 // The height of a window by the opening its wall's layout leaves, where that is lower than the size its table names — the
 // opening «5000 х 1200» of ОК-2, ИР-71535 АР ч.2 л.5 row К: 1160 on the layout, from +0,800 to +1,960, its block 1160 too
 // («ОП В2 1160 х 1960», ч.1 л.12) — by its middle it went 17…23 mm into the panels under and over it, each with a hole for it.
 // And at the ground floor, where the block stands deeper than the panels (blockReveals): in the opening of the steel frame,
 // between the girts under and over it, when they leave that very height up to 60 mm lower or higher — КМ2 л.15 row К:
 // Рп to +0,780, Рн from +1,940, 1160 between them, 20 mm lower than on the АР; the block stood in the thickness of the
 // panels, its head in the girt. The panels over it go down to it, those under it get its hole. (24.12.2026)
 const windowHeight=(numbered,a,b,z,H,list)=>{
  let L=-Infinity,R=Infinity;const over=[];
  for(const p of list){if(p.layout.cut||p.layout.top)continue;const p0=numbered?p.x_mm:p.y_mm,p1=numbered?p.x2_mm:p.y2_mm,ou=Math.min(b,Math.max(p0,p1))-Math.max(a,Math.min(p0,p1));if(ou<100)continue;
   const t=p.z0_mm+p.diameter_mm;if(Math.abs(t-z)<=60)L=Math.max(L,t);else if(Math.abs(p.z0_mm-z-H)<=60){R=Math.min(R,p.z0_mm);over.push(p)}}
  if(!isFinite(L)||!isFinite(R)||R-L>H-5||R-L<H-60)return{z,H,notes:[]};
  const n={z:L,H:R-L,notes:["Высота "+(R-L)+" — по проёму раскладки панелей"]};if(L>1500||over.some(p=>p.z0_mm!==R))return n;
  const line=list[0].line;let lo=-Infinity,hi=Infinity;
  for(const e of opts.grid?.placements||[]){const v=k=>Number(e[k]),x1=v("x_mm"),y1=v("y_mm"),x2=e.x2_mm!=null?v("x2_mm"):x1,y2=e.y2_mm!=null?v("y2_mm"):y1,z1=v("z0_mm"),z2=e.z1_mm!=null?v("z1_mm"):z1,h=/[□\[]\s*(\d{2,3})/.exec(String(e.profile||""));
   if(!h||Math.abs(z1-z2)>5||(numbered?Math.abs(y1-y2):Math.abs(x1-x2))>30||Math.abs((numbered?y1:x1)-line)>1000)continue;
   const u0=numbered?Math.min(x1,x2):Math.min(y1,y2),u1=numbered?Math.max(x1,x2):Math.max(y1,y2);if(u0>a+100||u1<b-100)continue;
   const top=z1+h[1]/2,bot=z1-h[1]/2;if(Math.abs(top-n.z)<=60)lo=Math.max(lo,top);else if(Math.abs(bot-n.z-n.H)<=60)hi=Math.min(hi,bot)}
  const d=hi-n.z-n.H;if(!isFinite(lo)||!isFinite(hi)||Math.abs(hi-lo-n.H)>5||Math.abs(d)<2)return n;
  for(const p of over){p.z0_mm+=d;if(p.z1_mm!=null)p.z1_mm+=d;p.diameter_mm-=d;(p.layout.holes||[]).forEach(o=>{o[2]=Math.max(0,o[2]-d);o[3]-=d});p.notes=[...(p.notes||[]),"Низ "+(d<0?"ниже":"выше")+" на "+Math.abs(d)+" мм — до блока окна между ригелями КМ"]}
  return{z:n.z+d,H:n.H,notes:[...n.notes,"Блок между ригелями КМ, на "+Math.abs(d)+" мм "+(d<0?"ниже":"выше")+" раскладки"]}
 };
 const cutHoles=(numbered,a,b,z0,z1,list)=>{
  for(const p of list){
   if(p.layout.cut)continue;
   const p0=numbered?p.x_mm:p.y_mm,p1=numbered?p.x2_mm:p.y2_mm,lo=Math.min(p0,p1),hi=Math.max(p0,p1),pz0=p.z0_mm,pz1=p.z0_mm+p.diameter_mm;
   const h0=Math.max(a,lo),h1=Math.min(b,hi),v0=Math.max(z0,pz0),v1=Math.min(z1,pz1);
   // (a door on the floor 10 mm into the panel over it — Д-3 of О10 up to +1,990, the panels from +1,980 —: that panel's hole too)
   // (… 5 mm into the panel beside it — the door of 1000 in an opening of 995 —: that panel's too)
   if(h1-h0<2||v1-v0<2)continue;
   const hl=[Math.round(h0-lo),Math.round(h1-lo),Math.round(v0-pz0),Math.round(v1-pz0)],hs=p.layout.holes||(p.layout.holes=[]);if(!hs.some(o=>o.every((v,i)=>v===hl[i])))hs.push(hl)
  }
 };
 if(facades.length){
  const lost=[],unknown=new Map(),taken=new Set();
  for(const fv of facades){
   const off=shift(fv);
   for(const x of fv.fills){
    const f=blocks.get(x.mark);if(!f){unknown.set(x.mark,(unknown.get(x.mark)||0)+1);continue}
    if(off===null){lost.push(x.mark+" (лист "+fv.sheet+")");continue}
    const shapes=[[0,0],...(f.kind==="window"?[[40,40]]:f.kind==="door"?[[40,20],[40,40]]:[[40,20]])];
    // Of the rectangles of its size, the nearest to the label not taken by another label. A gate is drawn by its leaf on
    // the floor: up to 300 narrower and 700 lower than the opening its table gives for mounting (ИР-71535 АР ч.1 л.16:
    // В-2 «4000 х 5570» drawn 3760×5210, В-3 «4000 х 4200» — 3770×3940).
    let best=null;
    for(const r of x.rects){const w=r[1]-r[0],h=r[3]-r[2];if(taken.has(Math.round((r[0]+r[1])/2/100)+"|"+Math.round((r[2]+r[3])/2/100)+"|"+fv.numbered+fv.reversed))continue;
     // (not one far from its label: the label stands at its block, over it or under it)
     const far=Math.hypot(Math.max(0,r[0]-x.u,x.u-r[1]),Math.max(0,r[2]-x.z,x.z-r[3]));if(far>2500)continue;
     for(const [dw,dh] of shapes){const ew=Math.abs(w-f.width_mm-dw),eh=Math.abs(h-f.height_mm-dh);if(ew>60||eh>60)continue;
      const score=far+ew+eh+(dw||dh?10:0);if(!best||score<best.score)best={r,score}}
     // (a door by its block: 1000×2100 drawn 935×2065 — л.15, 17)
     if(f.kind!=="window"&&Math.abs(r[2])<=300){const lw=f.width_mm-w,lh=f.height_mm-h,gate=f.kind==="gate";
      if(lw>=-60&&lw<=(gate?300:120)&&lh>=-60&&lh<=(gate?700:150)){const score=far+Math.abs(lw)+Math.abs(lh)*.5+100;if(!best||score<best.score)best={r,score}}}}

    // A door or a gate whose foot a stair or a platform in front hides: by its width and its head.
    let byHead=null;
    if(!best&&f.kind!=="window")for(const r of x.rects){const ew=Math.abs(r[1]-r[0]-f.width_mm),ew2=Math.abs(r[1]-r[0]-f.width_mm-40);
     if(Math.min(ew,ew2)<=60&&r[3]-r[2]>=f.height_mm-60){byHead={r};break}}
    if(!best&&!byHead){lost.push(x.mark+" (лист "+fv.sheet+")");continue}
    {const q=(best||byHead).r;taken.add(Math.round((q[0]+q[1])/2/100)+"|"+Math.round((q[2]+q[3])/2/100)+"|"+fv.numbered+fv.reversed)}
    const r=(best||byHead).r,uc=(r[0]+r[1])/2+off;let a=Math.round(uc-f.width_mm/2),b=a+f.width_mm;
    let z=byHead?Math.round(r[3]-f.height_mm-(Math.abs(r[1]-r[0]-f.width_mm-40)<Math.abs(r[1]-r[0]-f.width_mm)?20:0)):f.kind==="window"?Math.round((r[2]+r[3]-f.height_mm)/2):r[2];if(Math.abs(z)<=30)z=0;
    // (the wall whose panels come nearest the block: a gate 10,7 m high has them over it and beside it, not at its middle;
    // of two as near — an extension in front of the building — the front one, the wall the facade looks at: ИР-71535
    // АР ч.1 л.16 «Фасад А-Н» shows the windows of the wall on О10 under those of the gable on О8 behind it)
    let wall=null,wd=Infinity;const near=[];
    // (a partition inside — put by the plan off its axis — is not a wall a facade shows: ИР-71535 the gate В-3 of the brick
    // extension, л.15, went into the partition П-1 of 4,1 m behind it, in the beams Б1 over it)
    for(const w of walls){if(w.v.numbered!==fv.numbered||w.v.reversed!==fv.reversed||partViews.has(w.v))continue;let dw=Infinity;
     for(const p of w.v.panels){const d=Math.hypot(Math.max(0,p.u0+w.off-b,a-(p.u1+w.off)),Math.max(0,p.z0-z-f.height_mm,z-p.z1));if(d<dw)dw=d}
     near.push({w,d:dw});if(dw<wd){wd=dw;wall=w}}
    {const low=fv.numbered!==fv.reversed,front=w=>(low?-1:1)*(w.list[0].line||0);
     const tie=near.filter(q=>q.d<=wd+300&&q.w.list[0].line!=null).sort((p,q)=>front(q.w)-front(p.w))[0];if(tie){wall=tie.w;wd=tie.d}}
    if(!wall||wd>3000){lost.push(x.mark+" (лист "+fv.sheet+", стены этой стороны нет в раскладке)");continue}
    // (off the end of the nearest wall of panels, its mark on the plan in a wall of its own — the gate В-3 of the brick
    // extension 2,2 m beyond the wall of row Б: left to the plan below, not hung in the air on that wall's line)
    if(wd>600&&ar.some(p=>planFit.get(p)&&(p.ar.planFills||[]).some(o=>o.mark===f.pos&&o.wall)))continue;
    used.set(f.pos,(used.get(f.pos)||0)+1);
    const seat=seatBlock(fv.numbered,a,b,z,f.height_mm,wall.list,f.kind!=="window"&&z<=300);({a,b,z}=seat);
    let wh=f.height_mm,whNotes=[];if(f.kind==="window"){const w=windowHeight(fv.numbered,a,b,z,wh,wall.list);z=w.z;wh=w.H;whNotes=w.notes}
    // (a table of openings without the number of each — «Ведомость проемов» — counts nothing: as many as the facades show)
    fillOf(wh===f.height_mm?f:{...f,height_mm:wh},fv.numbered,fv.reversed,a,b,z,wall.list[0],fv,["Фасад АР, лист "+fv.sheet+": "+f.pos+" "+f.width_mm+"×"+f.height_mm+" ("+f.name+")",...(byHead?["Низ закрыт на фасаде лестницей или площадкой — поставлен по верху, проверьте"]:[]),
     ...(seat.moved?["Сдвинут в проём раскладки панелей"+(seat.moved[1]?" на "+Math.abs(seat.moved[1])+" мм "+(seat.moved[1]>0?"вверх":"вниз"):"")+(seat.moved[0]?(seat.moved[1]?" и":"")+" на "+Math.abs(seat.moved[0])+" мм вдоль стены":"")]:[]),...whNotes],f.count!=null&&(used.get(f.pos)||0)>f.count);
    cutHoles(fv.numbered,a,b,z,z+wh,wall.list)
   }
  }
  if(lost.length)warnings.push("Окна, двери, ворота на фасадах без контура своего размера — не поставлены: "+lost.join(", "));
  if(unknown.size)warnings.push("На фасадах есть позиции, которых нет в спецификациях окон, дверей и ворот: "+[...unknown].map(([k,n])=>k+(n>1?" ×"+n:"")).join(", "));
  // What the tables count and the facades do not show: inner doors and gates (in the partitions), or not found.
  const fewer=[],inner=[];
  for(const f of blocks.values()){const n=used.get(f.pos)||0,k=f.count||1;if(n>=k||f.count==null&&n)continue;(n?fewer:inner).push(f.pos+(n?" "+n+" из "+k:f.count==null?"":" ×"+k))}
  if(fewer.length)warnings.push("На фасадах меньше, чем по спецификации: "+fewer.join(", "));
  // The inner ones by the plan (ИР-71535 АР ч.1 л.10, src/ai-ar-extract.js planOpenings): at its label, in the line of the
  // wall it is written along (the middle of its faces), in the gap of that wall of its width nearest the label — else at
  // the label; a door, a gate on the floor, a window at 900 (not on the plan — said). As many as the table counts (a table
  // without the number of each — «Ведомость проемов» — as many as the plan shows).
  const byPlan=[],still=[],planWalls=[];
  // (a mark the facades placed fewer of than its table counts: the rest by the plan too, where none of that mark stands
  // within 2,5 m — the door of a partition, a gate of a wall without a layout of panels)
  const placedAt=pos=>placements.filter(q=>q.mark===pos&&/^(?:window|door|gate)$/.test(q.type_key)).map(q=>[(q.x_mm+q.x2_mm)/2,(q.y_mm+q.y2_mm)/2]);
  for(const f of blocks.values()){const had=used.get(f.pos)||0;let n=0;const k=(f.count||Infinity)-had,there=had?placedAt(f.pos):[];
   for(const p of ar){const fit=planFit.get(p);if(!fit)continue;
    for(const o of p.ar.planFills||[]){if(o.mark!==f.pos||n>=k||!o.wall)continue;
     const alongX=o.along==="x",fa=alongX?fit.fx:fit.fy,fc=alongX?fit.fy:fit.fx,sc=Math.abs(fa.b);
     if(had&&!partDoors.has(o)){const pu=fa.a+fa.b*(alongX?o.x:o.y),pl=fc.a+fc.b*o.wall[0],pt=alongX?[pu,pl]:[pl,pu];if(there.some(q=>Math.hypot(q[0]-pt[0],q[1]-pt[1])<=2500))continue;there.push(pt)}
     const mid=o.wall.length>1?(o.wall[0]+o.wall[1])/2:o.wall[0];let t=o.wall.length>1?Math.max(80,Math.round(Math.abs(o.wall[0]-o.wall[1])*Math.abs(fc.b))):120;
     // (a window of the plan: its foot from its scheme on the sheet of windows — ОК-3 +0,800…+2,000, АР ч.1 л.12)
     const lv=f.levels,sill=f.kind==="window"&&lv?.bottom_mm?.length===1&&lv.top_mm?.length===1&&Math.abs(lv.top_mm[0]-lv.bottom_mm[0]-f.height_mm)<=20?lv.bottom_mm[0]:null;
     const c=alongX?o.x:o.y,gap=(o.gaps||[]).map(g=>({g,w:(g[1]-g[0])*sc})).filter(q=>q.w>=f.width_mm-150&&q.w<=f.width_mm+400).sort((p,q)=>Math.abs((p.g[0]+p.g[1])/2-c)-Math.abs((q.g[0]+q.g[1])/2-c))[0];
     const pd=partDoors.get(o),uc=pd?pd.uc:fa.a+fa.b*(gap?(gap.g[0]+gap.g[1])/2:c);let placed="",a=Math.round(uc-f.width_mm/2),line=pd?pd.line:Math.round(fc.a+fc.b*mid),z=pd?(pd.top!==null?Math.min(pd.top-f.height_mm,pd.floor+60):pd.floor):f.kind==="window"&&!/^Вт/u.test(f.pos||"")?sill??900:0;
     // (its head at the foot of the wall panels over it starting a little under it — ВтА-1 of 2980 under Пс-97 from +2,900,
     // the floor there −0,080: its head reveal went 80 mm into them)
     {const hd=placements.filter(q=>q.type_key==="sandwich_wall"&&(alongX?q.y_mm===q.y2_mm:q.x_mm===q.x2_mm)&&Math.abs((alongX?q.y_mm:q.x_mm)-line)<=200&&
       Math.min(Math.max(alongX?q.x_mm:q.y_mm,alongX?q.x2_mm:q.y2_mm),a+f.width_mm)-Math.max(Math.min(alongX?q.x_mm:q.y_mm,alongX?q.x2_mm:q.y2_mm),a)>=20&&q.z0_mm>z+300&&q.z0_mm<z+f.height_mm&&q.z0_mm>=z+f.height_mm-150).map(q=>q.z0_mm);
      if(hd.length)z=Math.min(...hd)-f.height_mm;
      // (and clear of a panel of that wall standing whole beside it — ВтА-1 read 674 mm into Пс-96 by its label: along to its edge, up to 1 m)
      if(hd.length){const span=q=>{const u=alongX?[q.x_mm,q.x2_mm]:[q.y_mm,q.y2_mm];return[Math.min(...u),Math.max(...u)]};
       const whole=placements.filter(q=>q.type_key==="sandwich_wall"&&(alongX?q.y_mm===q.y2_mm:q.x_mm===q.x2_mm)&&Math.abs((alongX?q.y_mm:q.x_mm)-line)<=200&&q.z0_mm<=z+100&&q.z0_mm+q.diameter_mm>=z+f.height_mm-100).map(span);
       for(const [lo,hi] of whole){const b=a+f.width_mm;if(lo<b&&hi>b&&lo>a&&b-lo<=1000)a=lo-f.width_mm;else if(hi>a&&lo<a&&hi<b&&hi-a<=1000)a=hi}
       // (between the panels cut for it on their layout — footCuts: Пс-95 and Пс-96 of О9, 48699…53995, the plan writes
       // 5300 there: ВтА-1 of 5260 in the middle of it, not 110 aside with a slit of its size beside it)
       {const cuts=[...footCuts].filter(([q,c])=>(alongX?q.y_mm===q.y2_mm:q.x_mm===q.x2_mm)&&Math.abs((alongX?q.y_mm:q.x_mm)-line)<=200&&Math.abs(q.z0_mm+c.h-z-f.height_mm)<=100).map(([q,c])=>({s:span(q),a:Math.min(c.a,c.b),b:Math.max(c.a,c.b)}));
        for(const l of cuts)for(const r of cuts){if(l.s[1]-l.b>5||r.a-r.s[0]>5||l===r)continue;const w=r.b-l.a;
         if(w>=f.width_mm-20&&w<=f.width_mm+150&&Math.abs((l.a+r.b)/2-a-f.width_mm/2)<=500){a=Math.round((l.a+r.b)/2-f.width_mm/2);placed="по проёму раскладки панелей";
          cutHoles(alongX,Math.round(l.a),Math.round(r.b),z,z+f.height_mm,placements.filter(q=>q.type_key==="sandwich_wall"&&(alongX?q.y_mm===q.y2_mm:q.x_mm===q.x2_mm)&&Math.abs((alongX?q.y_mm:q.x_mm)-line)<=200&&Math.min(span(q)[1],r.b)-Math.max(span(q)[0],l.a)>=5&&q.z0_mm<z+f.height_mm))}}}
       // (the panels of that wall over the opening and beside it — their holes for it, as in a wall of a facade)
       const mine=placements.filter(q=>q.type_key==="sandwich_wall"&&(alongX?q.y_mm===q.y2_mm:q.x_mm===q.x2_mm)&&Math.abs((alongX?q.y_mm:q.x_mm)-line)<=200&&(()=>{const [lo,hi]=span(q);return Math.min(hi,a+f.width_mm)-Math.max(lo,a)>=5})()&&q.z0_mm<z+f.height_mm);
       if(mine.length)cutHoles(alongX,a,a+f.width_mm,z,z+f.height_mm,mine)}}
     // (the hatched wall of the plan whose end meets the gap — ИР-71535 АР ч.1 л.10 В-5 by a dimension line 0,7 m off the wall,
     // В-7 by its sliding leaf drawn beside the wall 0,2 m off; the engineer, 13.11.2026 «двери чуть вперед вытащить надо»,
     // «здесь явно тоже не правильно стоит»: the line nearest the label is not always the wall's. The opening goes on the
     // line of that wall, its thickness, when an end of the wall comes within 450 mm of an end of the opening and its line
     // within 1 m — the nearest such; `snapBand`)
     if(!pd){const sb=snapBand(p.ar.planWalls,alongX,fa,fc,line,a,a+f.width_mm);if(sb){line=sb.line;t=sb.t}}
     // (between the ends of the hatched walls of the plan on that line — Д-7 1200 from К, ОК-3 1200 from the axis: the
     // place is the sheet's own, to the millimetre — ОК-3 stood 52 mm aside, both pale «проём на плане не найден»)
     if(!pd&&!gap&&!placed){const at=q=>{const u=[fa.a+fa.b*q.run[0],fa.a+fa.b*q.run[1]];return[Math.min(...u),Math.max(...u)]},pos=q=>fc.a+fc.b*q.wall.reduce((m,v)=>m+v,0)/q.wall.length,near=(p.ar.planWalls||[]).filter(q=>q.wall?.length&&q.along===o.along&&Math.abs(pos(q)-line)<=t/2+300);
      // the walls across that end the opening — a pier of the wall drawn by its other hatch
      const jambs=(p.ar.planWalls||[]).filter(q=>q.wall?.length>1&&q.along!==o.along).filter(q=>{const u=[fc.a+fc.b*q.run[0],fc.a+fc.b*q.run[1]];return Math.min(...u)<=line+t/2+60&&Math.max(...u)>=line-t/2-60}).map(q=>{const u=q.wall.map(v=>fa.a+fa.b*v);return[Math.min(...u),Math.max(...u),1]});
      let best=null;for(const base of near){const on=near.filter(q=>Math.abs(pos(q)-pos(base))<=70).map(at).concat(jambs).sort((u,v)=>u[0]-v[0]);let hi=null,hx=0;
       for(const [u0,u1,x] of on){const w=u0-hi,c=(u0+hi)/2;
        if(hi!==null&&w>=f.width_mm-60&&w<=f.width_mm+400&&Math.abs(c-a-f.width_mm/2)<=500){
         // (a pier of 200…350 at the wall across, not read as a wall, leaves the opening at the other end of the gap — В-7, Д-2)
         const d=Math.abs(c-a-f.width_mm/2)+Math.abs(w-f.width_mm),wide=w>f.width_mm+150&&!!hx!==!!x;
         if(!best||d<best.d)best={d,c:!wide?c:hx?u0-f.width_mm/2:hi+f.width_mm/2}}
        if(hi===null||u1>hi){hi=u1;hx=x||0}}}
      if(best){a=Math.round(best.c-f.width_mm/2);placed="по проёму стены на плане"}}
     // (a door of the plan in a wall of panels the facades do not show — ИР-71535 Д-3, Д-1 in the wall on О8 between the
     // shop and the extension, panels Пс-70, Пс-1: on the line of those panels, its hole cut in them — it stood through them)
     let inWall=null,levelOf=null;
     if(!pd){const own=placements.filter(q=>q.type_key==="sandwich_wall"&&(alongX?q.y_mm===q.y2_mm:q.x_mm===q.x2_mm)&&Math.abs((alongX?q.y_mm:q.x_mm)-line)<=400&&
       Math.min(Math.max(alongX?q.x_mm:q.y_mm,alongX?q.x2_mm:q.y2_mm),a+f.width_mm)-Math.max(Math.min(alongX?q.x_mm:q.y_mm,alongX?q.x2_mm:q.y2_mm),a)>=20&&q.z0_mm<=z+f.height_mm-200&&q.z0_mm+q.diameter_mm>=z+200);
      if(own.length){inWall=own;line=alongX?own[0].y_mm:own[0].x_mm;const foot=Math.min(...own.map(q=>q.z0_mm));
       // (a door of the same mark on a facade round the corner, on the same porch, gives its level — ИР-71535 Д-3 in the wall
       // on О8 beyond Л: the plan has no level and it stood on 0,000, its head 20 mm in the girt Рц1 (+2,080 by the foot);
       // its neighbour Д-3 of the row Л, 3,5 m off, is on −0,110 by the facade)
       const mate=f.kind==="door"&&placements.filter(q=>q.type_key==="door"&&q.mark===f.pos&&!q.layout?.plan&&(alongX?q.y_mm===q.y2_mm:q.x_mm===q.x2_mm)===false&&q.z0_mm<z&&z-q.z0_mm<=200)
        .map(q=>({q,d:Math.hypot((q.x_mm+q.x2_mm)/2-(alongX?a+f.width_mm/2:line),(q.y_mm+q.y2_mm)/2-(alongX?line:a+f.width_mm/2))})).filter(o=>o.d<=5000).sort((u,v)=>u.d-v.d)[0];
       if(mate){z=mate.q.z0_mm;levelOf=mate.q}
       if(z<foot&&foot-z<=150&&!mate)z=foot;
       // (its head at the foot of the panels over it when they start a little under it — ВтА-1 of 2980 under Пс-97 from
       // +2,900 on the floor of −0,080 by О9: its head reveal went 80 mm into them)
       {const ab=own.filter(q=>q.z0_mm>z+300&&q.z0_mm<z+f.height_mm&&q.z0_mm>=z+f.height_mm-150).map(q=>q.z0_mm);if(ab.length&&Math.min(...ab)-f.height_mm>=foot-150)z=Math.min(...ab)-f.height_mm}
       cutHoles(alongX,a,a+f.width_mm,z,z+f.height_mm,own)}}
     // (under panels that start a little under its head — Д-1 of 2100 in the masonry under Пс-1 from +2,020 on О8: the
     // floor there is under 0,000, the door down so that its head is at their foot; the panels within 0,9 m across —
     // the 3D moves them onto their girts)
     if(!pd&&!inWall){const over=placements.filter(q=>q.type_key==="sandwich_wall"&&(alongX?q.y_mm===q.y2_mm:q.x_mm===q.x2_mm)&&Math.abs((alongX?q.y_mm:q.x_mm)-line)<=900&&
       Math.min(Math.max(alongX?q.x_mm:q.y_mm,alongX?q.x2_mm:q.y2_mm),a+f.width_mm)-Math.max(Math.min(alongX?q.x_mm:q.y_mm,alongX?q.x2_mm:q.y2_mm),a)>=20&&q.z0_mm<z+f.height_mm&&q.z0_mm>=z+f.height_mm-150);
      if(over.length){z=Math.min(...over.map(q=>q.z0_mm))-f.height_mm;
       // (and in that wall: on the line of those panels, along in the run they leave open under them — ИР-71535 В-4 of
       // 3600 under Пс-113 from +3,585 in the wall of panels on О1: it stood 0,6 m off that wall, 1,4 m along, at its label,
       // alone on the floor; the engineer, 13.11.2026 «ворота явно не в той позиции»)
       const on=overRun(over,placements,alongX,a,a+f.width_mm,f.width_mm);if(on){line=on.line;a=on.a;t=Math.max(80,on.t);placed="между панелями под их нижним краем"}}}
     // (the door of a partition put by its view: in the wall of panels like a door of a facade — not «plan»)
     fillOf(f,alongX,false,a,a+f.width_mm,z,{line,layout:{thickness_mm:pd?120:inWall?(inWall[0].layout.thickness_mm||120):t},axis_x:"",axis_y:"",...(pd||inWall?{}:{plan:true})},{sheet:p.pdfPage||p.page,page:p.page,file:p.sourceName||""},
      ["План АР, лист "+(p.pdfPage||p.page)+": "+f.pos+" "+f.width_mm+"×"+f.height_mm+" ("+f.name+") — внутренний, в перегородке"+(pd?", по развёртке перегородки":gap?", по проёму стены":placed?", "+placed:", у надписи — проём на плане не найден, проверьте"),
       ...(levelOf?["Уровень "+(levelOf.z0_mm/1000).toFixed(3).replace("-","−").replace(".",",")+" — по двери "+f.pos+" на том же крыльце с фасада"]:[]),
       ...(f.kind==="window"&&!/^Вт/u.test(f.pos||"")?[sill!==null?"Низ окна по схеме окна на листе заполнения проёмов":"Низ окна на +0,900 — на плане отметки нет, проверьте"]:/^Вт/u.test(f.pos||"")?["Витраж с дверью — от пола (ведомость заполнения проёмов АР)"]:[])],false);
     // (the wall of the plan it stands in — planOpenings `run` —, where no panels of ours stand on that line)
     if(!pd&&!inWall&&o.run){const r0=fa.a+fa.b*o.run[0],r1=fa.a+fa.b*o.run[1];
      planWalls.push({alongX,line,a:Math.round(Math.min(r0,r1,a)),b:Math.round(Math.max(r0,r1,a+f.width_mm)),t:Math.min(400,Math.max(100,t)),hole:[a,a+f.width_mm,z,z+f.height_mm],mark:f.pos,sheet:p.pdfPage||p.page,page:p.page,file:p.sourceName||""})}
     n++}}
   if(n){used.set(f.pos,had+n);byPlan.push(f.pos+(n<k&&k<Infinity?" "+n+" из "+k:n>1?" ×"+n:""))}
   else if(inner.some(x=>x.startsWith(f.pos+" ")||x===f.pos))still.push(f.pos)}
  if(byPlan.length)warnings.push("Внутренние двери, ворота, окна поставлены по плану: "+byPlan.join(", "));
  // The walls and partitions of the plan those doors stand in (ИР-71535 АР ч.1 л.10: the partition П-1 of gas blocks, the
  // existing walls of the shop by the doors Д-2, Д-6, the gates В-4, В-5, В-7 — the doors stood alone on the floor): the
  // run of the wall's face on the plan, its thickness between its faces, 3 m high for want of a section (said), under
  // the panels of ours over it; the doors of one wall cut their holes in it. Not where panels of ours stand along that
  // line within 0,9 m (the 3D draws the concrete under them itself). Conditional, no metal, not in the works.
  // The walls and partitions of the plan whole (src/ai-ar-extract.js planWalls — the hatched bands of the plan; the
  // engineer, 13.11.2026 «почему перегородки условно не пойму? если по АР точно показаны», «что за дверь без стены?»): each
  // on the grid by the fit of the plan, within the grid (1 m beyond its outer axes — the building beside: its own block);
  // a piece no longer than three of its thickness and shorter than 900 mm — a column, a step — is no wall. The doors of
  // the plan join the wall they stand in (the same line, within 150 mm).
  {const gx=[...px.values()],gy=[...py.values()],gb={x0:Math.min(...gx)-1000,x1:Math.max(...gx)+1000,y0:Math.min(...gy)-1000,y1:Math.max(...gy)+1000};
   for(const p of ar){const fit=planFit.get(p);if(!fit)continue;
    for(const o of p.ar.planWalls||[]){const alongX=o.along==="x",fa=alongX?fit.fx:fit.fy,fc=alongX?fit.fy:fit.fx;
     const t=Math.round(Math.abs(o.wall[1]-o.wall[0])*Math.abs(fc.b)),line=Math.round(fc.a+fc.b*(o.wall[0]+o.wall[1])/2),r0=fa.a+fa.b*o.run[0],r1=fa.a+fa.b*o.run[1];
     const a=Math.round(Math.min(r0,r1)),b=Math.round(Math.max(r0,r1));if(b-a<900&&b-a<3*t||b-a<400)continue;
     const [x0,x1,y0,y1]=alongX?[a,b,line,line]:[line,line,a,b];if(x1<gb.x0||x0>gb.x1||y1<gb.y0||y0>gb.y1)continue;
     planWalls.push({alongX,line,a,b,t:Math.min(420,Math.max(60,t)),hole:null,mark:null,whole:true,sheet:p.pdfPage||p.page,page:p.page,file:p.sourceName||""})}}}
  // The slabs over rooms (src/ai-ar-extract.js planSlabs: ИР-71535 АР ч.1 л.10 «План перекрытия помещений на отм. +3,500»
  // over the washroom by О8, «+4,250» over the rooms by О1 — «Плита перекрытия см. листы КМ 3-25, КЖ»): a concrete slab of
  // 200 mm (its thickness is in the КЖ) with its top at the level, over the room on the grid; the walls of the plan under it
  // go up to its underside (the engineer, 13.11.2026 «перегородки … щели есть» — 3 m by default under a slab of +3,5…4,25).
  const slabs=[];
  for(const p of ar){const fit=planFit.get(p);if(!fit)continue;
   for(const o of p.ar.planSlabs||[]){const xa=fit.fx.a+fit.fx.b*o.rect[0],xb=fit.fx.a+fit.fx.b*o.rect[2],ya=fit.fy.a+fit.fy.b*o.rect[1],yb=fit.fy.a+fit.fy.b*o.rect[3];
    const sl={x0:Math.round(Math.min(xa,xb)),x1:Math.round(Math.max(xa,xb)),y0:Math.round(Math.min(ya,yb)),y1:Math.round(Math.max(ya,yb)),level:o.level_mm,t:200};slabs.push(sl);
    placements.push({mark:"Плита",name:"Плита перекрытия по плану АР",type_key:"floor_slab",scheme_group:"cladding",geometry_type:"beam",fitting_type:"slab",diameter_mm:sl.y1-sl.y0,
     layout:{slab:{thickness_mm:sl.t,width_mm:sl.y1-sl.y0}},x_mm:sl.x0,y_mm:Math.round((sl.y0+sl.y1)/2),x2_mm:sl.x1,y2_mm:Math.round((sl.y0+sl.y1)/2),z0_mm:sl.level,z1_mm:sl.level,
     levels_from:"план АР",confidence:"medium",section:"АР",axis_x:"",axis_y:"",sheet:String(p.pdfPage||p.page),source_page:p.page,source_file:p.sourceName||"",
     notes:["Плита перекрытия по плану АР, верх +"+(sl.level/1000).toFixed(3).replace(".",",")+"; толщина 200 мм условно (по КЖ); не металл, в монтаж не входит","В плане "+(sl.x1-sl.x0)+" × "+(sl.y1-sl.y0)+" мм"]})}}
  // The floor by the plan of the floors of the АР (src/ai-ar-extract.js planFloor: ИР-71535 АР ч.2 л.29; the engineer,
  // 13.11.2026 «он не в км должен быть, а в АР»): one element of the АР — the coloured areas of the sheet on the grid, in
  // cells of 150 mm (a cell is of the area its middle lies in, a later area over an earlier), the cells of one colour
  // merged into rectangles — layout.floor.zones [colour, x0, y0, x1, y1], mm. Not steel, not mounted.
  for(const p of ar){const fit=planFit.get(p),fl=p.ar.planFloor;if(!fit||!fl||placements.some(q=>q.type_key==="floor_finish"))continue;
   const C=150,keys=[...new Set(fl.areas.map(a=>a.key))],polys=fl.areas.flatMap(a=>a.rings.map(r=>{const q=[];for(let i=0;i+1<r.length;i+=2)q.push([fit.fx.a+fit.fx.b*r[i],fit.fy.a+fit.fy.b*r[i+1]]);return{key:a.key,q}})).filter(o=>o.q.length>=3);
   if(!polys.length)continue;
   const zones=floorZones(polys,C);
   if(!zones.length)continue;
   const x0=Math.min(...zones.map(z=>z[1])),x1=Math.max(...zones.map(z=>z[3])),y0=Math.min(...zones.map(z=>z[2])),y1=Math.max(...zones.map(z=>z[4])),area={};
   zones.forEach(z=>{area[z[0]]=(area[z[0]]||0)+(z[3]-z[1])*(z[4]-z[2])/1e6});
   const colors=Object.fromEntries(keys.map(k=>[k,k==="grey"?"бесцветное покрытие":"RAL "+k]));
   placements.push({mark:"Пол",name:"Пол по плану полов АР (покрытие по цветам)",type_key:"floor_finish",scheme_group:"cladding",geometry_type:"beam",fitting_type:"floor",diameter_mm:y1-y0,
    layout:{floor:{level_mm:0,thickness_mm:200,cell_mm:C,colors,zones}},x_mm:x0,y_mm:Math.round((y0+y1)/2),x2_mm:x1,y2_mm:Math.round((y0+y1)/2),z0_mm:0,z1_mm:0,
    levels_from:"план полов АР",confidence:"medium",section:"АР",axis_x:"",axis_y:"",sheet:String(p.pdfPage||p.page),source_page:p.page,source_file:p.sourceName||"",
    notes:["Покрытие пола по цветам условных обозначений плана полов АР, клетками 150 мм; верх ±0,000; не металл, в монтаж не входит","Площади, м²: "+keys.filter(k=>area[k]).map(k=>(k==="grey"?"бесцветное":k)+" — "+Math.round(area[k])).join(", ")]});
   warnings.push("Пол по плану полов АР: "+zones.length+" зон покрытия по цветам")}
  if(slabs.length)warnings.push("Перекрытия помещений по плану АР: "+slabs.map(q=>"+"+(q.level/1000).toFixed(3).replace(".",",")).join(", "));
  const slabOver=(X,line,a,b)=>slabs.find(q=>{const [l0,l1,s0,s1]=X?[q.y0,q.y1,q.x0,q.x1]:[q.x0,q.x1,q.y0,q.y1],m=(a+b)/2;return line>=l0-300&&line<=l1+300&&m>=s0-300&&m<=s1+300});
  {const W=[];
   for(const w of planWalls.sort((p,q)=>p.a-q.a)){if(!w.whole&&w.b-w.a>40000)continue;
    const m=W.find(q=>q.alongX===w.alongX&&Math.abs(q.line-w.line)<=150&&w.a<=q.b+300&&w.b>=q.a-300);
    if(m){m.a=Math.min(m.a,w.a);m.b=Math.max(m.b,w.b);if(w.whole&&!m.whole){m.line=w.line;m.t=w.t;m.whole=true}else if(!w.whole&&!m.whole)m.t=Math.max(m.t,w.t);if(w.hole){m.holes.push(w.hole);m.marks.push(w.mark)}}
    else W.push({...w,holes:w.hole?[w.hole]:[],marks:w.mark?[w.mark]:[]})}
   let made=0,whole=0;
   const span=(q,X)=>[Math.min(X?q.x_mm:q.y_mm,X?q.x2_mm:q.y2_mm),Math.max(X?q.x_mm:q.y_mm,X?q.x2_mm:q.y2_mm)];
   for(const w0 of W){const X=w0.alongX;
    // (the panels of ours along that line take their part of it — the 3D draws the concrete under them itself; the rest of
    // the wall stays: a wall of the plan running on past the end of a wall of panels — Д-2 by О8/Г)
    const onLine=placements.filter(q=>q.type_key==="sandwich_wall"&&(X?q.y_mm===q.y2_mm:q.x_mm===q.x2_mm)&&Math.abs((X?q.y_mm:q.x_mm)-w0.line)<=(w0.whole?600:900));
    // (panels from high up — Пс-6 on О8 from +3,520 over the concrete wall of the plan with Д-2 — leave the wall under them,
    // up to their foot; panels from up to +2,6 have the concrete under them drawn by the 3D itself — plinthWalls)
    const cover=onLine.filter(q=>!w0.whole||q.z0_mm<=2600).map(q=>span(q,X)).sort((p,q)=>p[0]-q[0]),high=w0.whole?onLine.filter(q=>q.z0_mm>2600).map(q=>[...span(q,X),q.z0_mm]):[];
    let pieces=[[w0.a,w0.b]];for(const c of cover)pieces=pieces.flatMap(r=>c[1]<=r[0]+100||c[0]>=r[1]-100?[r]:[[r[0],c[0]],[c[1],r[1]]].filter(q=>q[1]-q[0]>=200));
    // (a whole wall: the doors, gates, windows put on its line cut their holes — those put by the facades or by the
    // views of the partitions too)
    const opens=w0.whole?placements.filter(q=>/^(?:door|gate|window)$/.test(q.type_key)&&(X?q.y_mm===q.y2_mm:q.x_mm===q.x2_mm)&&Math.abs((X?q.y_mm:q.x_mm)-w0.line)<=Math.max(150,w0.t/2+100))
     .map(q=>{const r=span(q,X);return[r[0],r[1],q.z0_mm,q.z0_mm+(Number(q.diameter_mm)||2100)]}):[];
    if(high.length)pieces=pieces.flatMap(([a,b])=>{const cuts=[a,b,...high.flatMap(h=>[h[0],h[1]]).filter(v=>v>a+200&&v<b-200)].sort((p,q)=>p-q),out=[];
     for(let i=0;i+1<cuts.length;i++){const lo=cuts[i],hi=cuts[i+1];if(hi-lo<1)continue;const c=high.filter(h=>Math.min(h[1],hi)-Math.max(h[0],lo)>=1).map(h=>h[2]),cap=c.length?Math.min(...c):null,r=out[out.length-1];
      if(r&&r[2]===cap)r[1]=hi;else out.push([lo,hi,cap])}
     return out});
    for(const [a,b,pcap] of pieces){
     const holes=[...w0.holes,...opens].filter(h=>h[1]>a+20&&h[0]<b-20).filter((h,k,l)=>l.findIndex(o=>Math.abs(o[0]-h[0])<50&&Math.abs(o[1]-h[1])<50)===k);
     // (a run no longer than its openings is no wall found — the gate В-3 of the brick extension the 3D walls itself)
     if(b-a-holes.reduce((t,h)=>t+Math.min(b,h[1])-Math.max(a,h[0]),0)<500)continue;
     if(!w0.whole&&cover.some(c=>Math.min(c[1],b)-Math.max(c[0],a)>=200))continue;
     const z0=holes.length?Math.min(0,...holes.map(h=>h[2])):0,slab=slabOver(X,w0.line,a,b),cap=pcap!=null?[pcap]:slab?[slab.level-slab.t]:[],top=cap.length?Math.max(z0+500,Math.min(...cap)):Math.max(z0+3000,...holes.map(h=>h[3]+300));
     const marks=[...new Set([...w0.marks,...placements.filter(q=>/^(?:door|gate|window)$/.test(q.type_key)&&opens.length).filter(q=>{const r=span(q,X);return Math.abs((X?q.y_mm:q.x_mm)-w0.line)<=Math.max(150,w0.t/2+100)&&r[1]>a+20&&r[0]<b-20}).map(q=>q.mark)])];
     placements.push({mark:"Стена",name:"Стена, перегородка по плану АР",type_key:"partition_wall",scheme_group:"cladding",geometry_type:"beam",fitting_type:"partition",diameter_mm:top-z0,
      layout:{partition:{thickness_mm:w0.t,holes:holes.map(h=>[Math.max(0,h[0]-a),Math.min(b,h[1])-a,h[2]-z0,Math.min(top,h[3])-z0])}},
      ...(X?{x_mm:a,y_mm:w0.line,x2_mm:b,y2_mm:w0.line}:{x_mm:w0.line,y_mm:a,x2_mm:w0.line,y2_mm:b}),z0_mm:z0,z1_mm:z0,
      levels_from:"план АР",confidence:w0.whole?"medium":"low",section:"АР",axis_x:"",axis_y:"",sheet:String(w0.sheet),source_page:w0.page,source_file:w0.file,
      notes:["Стена, перегородка по плану АР, лист "+w0.sheet+(w0.whole?" — по линиям и штриховке плана целиком":" — у двери")+"; не металл, в монтаж не входит"+(marks.length?"; в ней "+marks.join(", "):""),
       "Длина по линии стены на плане "+(b-a)+" мм, толщина "+w0.t+" мм; "+(cap.length?(slab&&pcap==null?"верх под плитой перекрытия, +":"верх под панелями стены, +")+(top/1000).toFixed(3).replace(".",","):"высота 3 м условно — разреза по ней нет")]});made++;if(w0.whole)whole++}}
   if(made)warnings.push("Стены и перегородки по плану АР: "+made+(whole?", по линиям плана целиком — "+whole:"")+" (высота 3 м — разреза нет)")}
  // Sanitary fixtures of the plan (src/ai-ar-extract.js planFixtures: ИР-71535 АР ч.1 л.10, the washroom by О8 from its
  // fragment — 3 washbasins, 4 urinals, 4 toilets; the engineer, 13.11.2026 «Унитазы, раковины … что-то из этого есть?»):
  // each a line from its front to its back at the wall, its width across; on the floor. Not steel, not mounted.
  {const FIXTURES_PLACED=false,names={toilet:"Унитаз",urinal:"Писсуар",washbasin:"Умывальник",sink:"Мойка"},count=new Map();
   for(const p of ar){const fit=planFit.get(p);if(!fit)continue;
    // (not placed — the engineer, 13.11.2026: «убери унитазы, кабинки, раковины и тд, только стены, сэндвич, нащельники,
    // двери, окна, перегородки»; read off the sheet as before, FIXTURES_PLACED)
    for(const o of FIXTURES_PLACED?p.ar.planFixtures||[]:[]){const X=fit.fx.a+fit.fx.b*o.x,Y=fit.fy.a+fit.fy.b*o.y,ax=o.back[0]==="x";
     const sg=(o.back[1]==="+"?1:-1)*Math.sign(ax?fit.fx.b:fit.fy.b),hd=o.depth_mm/2;
     let f=ax?[X-sg*hd,Y]:[X,Y-sg*hd],b=ax?[X+sg*hd,Y]:[X,Y+sg*hd];
     // (not into the wall behind it: the wall of the plan drawn there — a partition along its back within 400 mm, its face
     // on this side; a fixture of the fragment came 100 mm into П-3 of the washroom)
     {const k=ax?0:1,wl=placements.filter(q=>q.type_key==="partition_wall"&&(ax?q.x_mm===q.x2_mm:q.y_mm===q.y2_mm)&&Math.abs((ax?q.x_mm:q.y_mm)-b[k])<=400&&
       Math.min(ax?q.y_mm:q.x_mm,ax?q.y2_mm:q.x2_mm)<=(ax?Y:X)&&Math.max(ax?q.y_mm:q.x_mm,ax?q.y2_mm:q.x2_mm)>=(ax?Y:X))
       .map(q=>(ax?q.x_mm:q.y_mm)-sg*((q.layout?.partition?.thickness_mm)||120)/2).filter(fc=>sg*(b[k]-fc)>0&&sg*(fc-f[k])>0).sort((p,q)=>sg*(p-q))[0];
      if(wl!=null){const d=wl-b[k];f[k]+=d;b[k]+=d}}
     const name=names[o.kind]||"Санитарный прибор";count.set(name,(count.get(name)||0)+1);
     placements.push({mark:name,name:name+" по плану АР",type_key:"sanitary_fixture",scheme_group:"cladding",geometry_type:"beam",fitting_type:"fixture",
      diameter_mm:o.width_mm,layout:{fixture:{kind:o.kind,width_mm:o.width_mm,depth_mm:o.depth_mm}},
      x_mm:Math.round(f[0]),y_mm:Math.round(f[1]),x2_mm:Math.round(b[0]),y2_mm:Math.round(b[1]),z0_mm:0,z1_mm:0,
      levels_from:"план АР",confidence:"medium",section:"АР",axis_x:"",axis_y:"",sheet:String(p.pdfPage||p.page),source_page:p.page,source_file:p.sourceName||"",
      notes:[name+" по плану АР"+(o.fragment?" (фрагмент плана, перенесён на план по оси и линиям)":"")+"; не металл, в монтаж не входит","Ширина "+o.width_mm+" мм, вылет от стены "+o.depth_mm+" мм"]})}}
   if(count.size)warnings.push("Санитарные приборы по плану АР: "+[...count].map(([m,n])=>m+" ×"+n).join(", "))}
  // (marks on a fragment of the plan beside it, outside its axes, that could not be laid on the plan — planOpenings
  // `fragment` without its wall: counted, said, not placed; laid ones stand above as the plan's own)
  const frag=new Map();for(const p of ar)for(const o of p.ar.planFills||[])if(o.fragment&&!o.wall&&blocks.has(o.mark))frag.set(o.mark,(frag.get(o.mark)||0)+1);
  if(frag.size){warnings.push("На фрагменте плана АР (отдельный чертёж рядом с планом, вне его осей) — не поставлены: "+[...frag].map(([m,n])=>m+(n>1?" ×"+n:"")).join(", ")+"; фрагмент к осям здания не привязан");
   for(const m of frag.keys()){const i=still.indexOf(m);if(i>=0)still.splice(i,1)}}
  if(inner.length&&still.length)warnings.push("Нет на фасадах и на плане (внутренние) — не поставлены: "+still.join(", "));
  else if(inner.length&&!byPlan.length)warnings.push("Нет на фасадах (внутренние, в перегородках) — пока не поставлены: "+inner.join(", "));
 }
 else for(const v of views){
  const off=shift(v);if(off===null)continue;
  const wall=placements.find(p=>p.sheet===String(v.sheet)&&p.view===v);
  for(const o of v.openings||[]){
   const floor=o.base&&o.z0<=600?0:o.z0,h=o.z1-floor,fit=fitOf(o,h,floor);
   if(!fit){loose++;continue}
   const f=fit.f;used.set(f.pos,(used.get(f.pos)||0)+1);
   const w=o.u1-o.u0,t=wall?.layout?.thickness_mm||150,a=o.u0+off+(w-f.width_mm)/2,b=a+f.width_mm;
   const z=f.kind==="window"?Math.round(o.z0+(o.z1-o.z0-f.height_mm)/2):floor,line=wall?.line;
   if(!line)continue;
   const over=(used.get(f.pos)||0)>(f.count||1);
   placements.push({mark:f.pos,name:fillName(f),type_key:f.kind,scheme_group:"openings",geometry_type:"beam",
    fitting_type:f.kind,diameter_mm:f.height_mm,layout:fillLayout(f,v.numbered,v.reversed,t),
    ...(v.numbered?{x_mm:Math.round(a),y_mm:line,x2_mm:Math.round(b),y2_mm:line}:{x_mm:line,y_mm:Math.round(a),x2_mm:line,y2_mm:Math.round(b)}),
    z0_mm:z,z1_mm:z,levels_from:"проём в раскладке панелей АР",confidence:over?"low":"medium",section:"АР",axis_x:wall.axis_x,axis_y:wall.axis_y,sheet:String(v.sheet),source_page:v.page,source_file:v.file,
    notes:["Проём "+Math.round(w)+"×"+Math.round(h)+" в раскладке панелей АР, лист "+v.sheet+"; "+f.pos+" по размеру ("+f.width_mm+"×"+f.height_mm+")"+(fit.dh&&h-f.height_mm>80?"; над ним панель или решётка — проверьте":""),
     ...(over?["Таких по спецификации "+(f.count||1)+" — этот сверх, проверьте"]:[])]})
  }
 }
 if(loose)warnings.push("Проёмов без подходящего окна, двери или ворот в спецификациях: "+loose+" (вентрешётки, проёмы под оборудование) — не заполнены");
 // A panel over (or under) an opening stands in the same columns as the panels below it (ИР-71535 АР ч.2 л.2, О8: over
 // the windows ОК-4 Пс-24, Пс-24, Пс-20, Пс-20 — four full columns as Пс-33 under the window; read 860, 835, 785 wide —
 // slits of 140…215 mm over the windows, steel seen through): an edge of a panel short of the edge of the column below or
 // above it by up to 300 mm, with nothing of its own band in between, is drawn to that column's edge.
 const holes=placements.filter(o=>/^(window|door|gate)$/.test(o.type_key||"")&&o.diameter_mm>0);
 for(const v of views){
  const list=placements.filter(p=>p.view===v),lo=p=>v.numbered?p.x_mm:p.y_mm,hi=p=>v.numbered?p.x2_mm:p.y2_mm,top=p=>p.z0_mm+p.diameter_mm;
  for(const p of list){
   const w=hi(p)-lo(p);if(w<200)continue;
   const col=list.filter(q=>q!==p&&(top(q)<=p.z0_mm+60||q.z0_mm>=top(p)-60)&&Math.min(hi(q),hi(p))-Math.max(lo(q),lo(p))>=w*.5)
    .sort((a,b)=>Math.min(Math.abs(p.z0_mm-top(a)),Math.abs(a.z0_mm-top(p)))-Math.min(Math.abs(p.z0_mm-top(b)),Math.abs(b.z0_mm-top(p))))[0];
   if(!col)continue;
   const band=q=>q!==p&&Math.min(top(q),top(p))-Math.max(q.z0_mm,p.z0_mm)>=100;
   // (nor into a window, a door, a gate of that wall — Пс-124 of row Б at the end of the band of windows ОК-5)
   const shut=(u0,u1)=>holes.some(o=>Math.abs((v.numbered?o.y_mm:o.x_mm)-p.line)<=300&&Math.min(o.z0_mm+o.diameter_mm,top(p))-Math.max(o.z0_mm,p.z0_mm)>=50&&
    Math.min(u1,Math.max(v.numbered?o.x_mm:o.y_mm,v.numbered?o.x2_mm:o.y2_mm))-Math.max(u0,Math.min(v.numbered?o.x_mm:o.y_mm,v.numbered?o.x2_mm:o.y2_mm))>2);
   // (nor up to a panel with the hole of a door or a gate (from the floor) by that edge — its jamb is the opening's: ряд Б Пс-116 at the door by О8)
   const jamb=(u,side)=>list.some(q=>band(q)&&Math.abs((side>0?lo(q):hi(q))-u)<=10&&(q.layout?.holes||[]).some(h=>h[2]<=300&&(side>0?h[0]<=300:h[1]>=(q.layout.width_mm||hi(q)-lo(q))-300)));
   const gh=hi(col)-hi(p),gl=lo(p)-lo(col);
   if(gh>5&&gh<=300&&!shut(hi(p),hi(col))&&!jamb(hi(col),1)&&!list.some(q=>band(q)&&lo(q)<hi(col)-5&&hi(q)>hi(p)+5)){if(v.numbered)p.x2_mm+=gh;else p.y2_mm+=gh;p.layout.width_mm+=gh;p.notes.push("Край продлён на "+gh+" мм — по столбцу панелей "+(col.z0_mm<p.z0_mm?"под":"над")+" ней")}
   if(gl>5&&gl<=300&&!shut(lo(col),lo(p))&&!jamb(lo(col),-1)&&!list.some(q=>band(q)&&hi(q)>lo(col)+5&&lo(q)<lo(p)-5)){if(v.numbered)p.x_mm-=gl;else p.y_mm-=gl;p.layout.width_mm+=gl;p.notes.push("Край продлён на "+gl+" мм — по столбцу панелей "+(col.z0_mm<p.z0_mm?"под":"над")+" ней")}
   // (now of the size of its specification — the «проверьте» of the size read off the sheet goes)
   if(gh>5||gl>5)p.notes=p.notes.filter(n=>{const m=/^Размер по чертежу (\d+)×(\d+), по спецификации (\d+)×(\d+)/.exec(n);
    return!m||!(Math.abs(p.layout.width_mm-m[3])<=40&&Math.abs(m[2]-m[4])<=40||Math.abs(p.layout.width_mm-m[4])<=40&&Math.abs(m[2]-m[3])<=40)});
  }
 }
 // A lower corner of a panel cut off (footCut of src/ai-ar-extract.js: the niche of the gate В-1 is 480 wider each side up
 // to +2,020 — Пс-119, Пс-120, Пс-140, Пс-141; Пс-115 at О8) — taken when the area of the panel in its table is the one
 // with that corner off, the gate's own hole in it counted.
 {const net=(p,extra)=>{const w=Math.abs(p.x2_mm-p.x_mm)+Math.abs(p.y2_mm-p.y_mm),n=200,hs=[...(p.layout.holes||[]),...extra];let t=0;
   for(let i=0;i<n;i++){const u=(i+.5)*w/n;let g=[[0,p.diameter_mm]];for(const o of hs)if(u>o[0]&&u<o[1])g=g.flatMap(([a,b])=>[[a,Math.min(b,o[2])],[Math.max(a,o[3]),b]].filter(r=>r[1]>r[0]));t+=g.reduce((q,r)=>q+r[1]-r[0],0)}
   return t*w/n/1e6};
  for(const [p,c] of footCuts){const along=p.y_mm===p.y2_mm,lo=along?Math.min(p.x_mm,p.x2_mm):Math.min(p.y_mm,p.y2_mm),w=Math.abs(p.x2_mm-p.x_mm)+Math.abs(p.y2_mm-p.y_mm);
   const cut=[Math.round(Math.max(0,c.a-lo)),Math.round(Math.min(w,c.b-lo)),0,Math.round(c.h)];if(cut[1]-cut[0]<50)continue;
   const was=net(p,[]),now=net(p,[cut]),q=(spec.get(c.mark)||[]).map(q=>q.area_m2).filter(a=>a>0&&Math.abs(now-a)<=a*.08&&Math.abs(now-a)<Math.abs(was-a)-.15);if(!q.length)continue;
   p.layout.holes=[...(p.layout.holes||[]),cut];p.notes.push("Нижний угол "+(cut[1]-cut[0])+"×"+cut[3]+" вырезан — по раскладке и площади спецификации "+String(q[0]).replace(".",",")+" м²")}}
 // The gates in niches (src/ai-ar-extract.js nicheSpec, «Ниши ворот В 1 по рядам Б , Л»): of those marks, in the wall of
 // those rows — layout.niche; the 3D sets the gate in the depth of the niche at the face of the steel over it, the sides and
 // the «потолок» of the niche lined with panels (scheme-three-view.js gateNiches).
 {const rowAt=(n,map)=>{n=String(n).toUpperCase();if(map.has(n))return map.get(n);const d=(/\d+(?:\/\d+)?/.exec(n)||[])[0];if(!d)return null;const k=d.replace(/^0+(?=\d)/,"");
   for(const [a,mm] of map){const ad=(/\d+(?:\/\d+)?/.exec(a)||[])[0];if(ad&&ad.replace(/^0+(?=\d)/,"")===k&&a.replace(/[\d\/]/g,"").length<=1&&(n.replace(/[\d\/]/g,"")===""||a.startsWith(n.replace(/[\d\/]/g,""))))return mm}return null};
  for(const p of ar)for(const n of p.ar.niches||[])for(const g of placements){
   if(g.type_key!=="gate"||!n.marks.includes(g.mark)||g.layout?.niche)continue;const along=g.y_mm===g.y2_mm,line=along?g.y_mm:g.x_mm;
   const row=n.rows.find(r=>{const mm=rowAt(r,along?py:px);return mm!==null&&Math.abs(mm-line)<=1500});if(!row)continue;
   g.layout.niche=true;g.notes.push("В нише ворот по ряду "+row+" (АР, лист "+(p.pdfPage||p.page)+"): в глубине ниши, откосы и «потолок» ниши из панелей")}}
 // Roofs of the layouts (roofPlans of src/ai-ar-extract.js): on the grid by their bubbles (an axis the grid lacks —
 // «О1/1» — at the scale of the other way, in its order), each panel along the slope over its band, its ends at the
 // heights the marks of the eaves and the ridge give there (between them along the slope).
 const near=(map,v)=>[...map].reduce((b,a)=>Math.abs(a[1]-v)<Math.abs(b[1]-v)?a:b)[0];
 const roofs=ar.flatMap(p=>(p.ar.roofs||[]).map(q=>({...q,sheet:p.pdfPage||p.page,page:p.page,file:p.sourceName||""})));
 // (the way the axes run on the sheet — numbers to the right, letters up — as most plans of the set show them: for a
 // plan with one bubble of a way)
 const way=k=>{const s=roofs.map(r=>r[k].slice().sort((p,q)=>p.pt-q.pt)).filter(l=>l.length>=2).map(l=>Math.sign(axisOrder(l[l.length-1].name)-axisOrder(l[0].name))).reduce((t,v)=>t+v,0);
  return s?Math.sign(s):k==="xAxes"?1:-1};
 const ways={xAxes:way("xAxes"),yAxes:way("yAxes")};
 // The lines «Линия примыкания стены (парапета) выше кровли» of the roof plans: the wall there rises over the roof — whatever
 // it is built of (ИР-71535 л.21, the annex 01–01/1: walls of concrete by rows А, 01/1 and В, no panels over А and the
 // part А–Б of 01/1, so row А had the trim of a free edge and no parapet). Each label — of the roof nearest to it, of its
 // nearest edge that runs past the label; a label past the ends of its nearest edge — of the edge left without one.
 const roofEdges=[];
 {const box=r=>r.panels.reduce((b,q)=>[Math.min(b[0],q.x0),Math.min(b[1],q.y0),Math.max(b[2],q.x1),Math.max(b[3],q.y1)],[1/0,1/0,-1/0,-1/0]);
  for(const p of ar){const list=roofs.filter(r=>r.sheet===(p.pdfPage||p.page)&&r.page===p.page&&r.panels.length).map(r=>({r,b:box(r),used:{}}));if(!list.length)continue;const late=[];
   const edgeD=(b,k,x,y)=>k==="x0"?Math.abs(x-b[0]):k==="x1"?Math.abs(x-b[2]):k==="y0"?Math.abs(y-b[1]):Math.abs(y-b[3]);
   for(const n of p.details?.notes||[]){const m=/примыкани\S*\s+(стен|парапет)\S*\s+(выше\s+кровл|снизу)/iu.exec(n.text||"");if(!m||!n.at)continue;const {x,y}=n.at;
    const d=q=>Math.hypot(Math.max(q.b[0]-x,0,x-q.b[2]),Math.max(q.b[1]-y,0,y-q.b[3])),q=list.slice().sort((s,t)=>d(s)-d(t))[0];if(d(q)>110)continue;
    const k=["x0","x1","y0","y1"].sort((s,t)=>edgeD(q.b,s,x,y)-edgeD(q.b,t,x,y)),v={over:/выше/iu.test(m[2])};
    const inside=k=>k[0]==="x"?y>=q.b[1]&&y<=q.b[3]:x>=q.b[0]&&x<=q.b[2],e=k.find(k=>inside(k)&&edgeD(q.b,k,x,y)<=110);
    if(e&&!q.used[e])q.used[e]=v;else late.push({q,k,v,x,y})}
   for(const l of late){const e=l.k.find(k=>!l.q.used[k]&&edgeD(l.q.b,k,l.x,l.y)<=110);if(e)l.q.used[e]=l.v}
   for(const q of list)for(const [k,v] of Object.entries(q.used))if(v.over)roofEdges.push({r:q.r,k,b:q.b,sheet:q.r.sheet})}}
 for(const r of roofs){
  const name="Кровля «"+(r.title||"схема раскладки кровельных панелей")+"» (лист "+r.sheet+")";
  if(!r.panels.length){if(r.unplaced)warnings.push(name+": оси плана не прочитаны — панелей не поставлено "+r.unplaced);continue}
  const fitLine=(list,map)=>{const q=list.filter(a=>map.has(a.name)).map(a=>[a.pt,map.get(a.name)]);if(q.length<2)return null;
   const n=q.length,mx=q.reduce((t,a)=>t+a[0],0)/n,my=q.reduce((t,a)=>t+a[1],0)/n,sxx=q.reduce((t,a)=>t+(a[0]-mx)**2,0);if(!sxx)return null;
   const b=q.reduce((t,a)=>t+(a[0]-mx)*(a[1]-my),0)/sxx,a0=my-b*mx;
   return q.some(a=>Math.abs(a0+b*a[0]-a[1])>150)?null:{a:a0,b}};
  const one=(list,map,scale,dflt)=>{const k=list.find(a=>map.has(a.name));if(!k||!scale)return null;
   const s=list.slice().sort((p,q)=>p.pt-q.pt),up=list.length<2?dflt:axisOrder(s[s.length-1].name)>axisOrder(s[0].name)?1:-1;return{a:map.get(k.name)-up*scale*k.pt,b:up*scale}};
  let fx=fitLine(r.xAxes,px),fy=fitLine(r.yAxes,py);
  if(!fx&&fy)fx=one(r.xAxes,px,Math.abs(fy.b),ways.xAxes);if(!fy&&fx)fy=one(r.yAxes,py,Math.abs(fx.b),ways.yAxes);
  // (a lettered bubble in the row of numbers — the edge of a building beside it — is not an axis of the grid)
  if(r.mixed?.length&&fx&&fy)warnings.push(name+": в ряду цифровых осей буквенная "+r.mixed.join(", ")+" — по ней не ставится, место по оси "+r.xAxes.map(a=>a.name).join(", ")+" и масштабу листа, проверьте");
  if(!fx||!fy){warnings.push(name+": оси плана не совпадают с сеткой — панелей не поставлено "+r.panels.length);continue}
  const X=v=>fx.a+fx.b*v,Y=v=>fy.a+fy.b*v;
  for(const e of roofEdges)if(e.r===r){const q=e.k[0]==="x",f=q?X:Y,g=q?Y:X,b=e.b,u=q?[g(b[1]),g(b[3])]:[g(b[0]),g(b[2])];
   Object.assign(e,{x:!q,line:f(e.k==="x0"?b[0]:e.k==="x1"?b[2]:e.k==="y0"?b[1]:b[3]),a:Math.min(...u),b_:Math.max(...u),mid:f(q?(b[0]+b[2])/2:(b[1]+b[3])/2)})}
  // (a level at the edge of the plan, off the lines of its tiers, is the top of the wall there — «8,700» at О8 by Н, АР ч.2
  // л.12: the slope goes by the levels of the tiers when they give it)
  const onTier=r.levels.filter(l=>!l.edge);
  const marks=(onTier.length>=2?onTier:r.levels).map(l=>({at:l.dir==="x"?X(l.at):Y(l.at),mm:l.mm})).sort((p,q)=>p.at-q.at).filter((m,i,l)=>!i||Math.abs(m.at-l[i-1].at)>50||Math.abs(m.mm-l[i-1].mm)>30);
  if(!marks.length||marks.some((m,i)=>i&&Math.abs(m.at-marks[i-1].at)<=50)){warnings.push(name+": "+(marks.length?"отметки ската противоречат друг другу":"отметки ската не прочитаны")+" — панелей не поставлено "+r.panels.length);continue}
  const zAt=v=>{if(marks.length===1)return marks[0].mm;let i=marks.findIndex(m=>m.at>=v);if(i<=0)i=i<0?marks.length-1:1;const a=marks[i-1],b=marks[i];return a.mm+(b.mm-a.mm)*(v-a.at)/(b.at-a.at)};
  for(const e of roofEdges)if(e.r===r)e.top=Math.max(...marks.map(m=>m.mm))+(r.panels.map(p=>(spec.get(p.mark)||[])[0]?.thickness_mm).find(Boolean)||150);
  for(let p of r.panels){
   const q=(spec.get(p.mark)||[])[0];
   if(spec.size&&!q){warnings.push(p.mark+" (лист "+r.sheet+"): нет в спецификациях панелей — не поставлена");continue}
   // (a band run on at a lapped joint — roofPlans —: as drawn when its table gives the length it had so; ИР-71535 л.21
   // Пк-9, Пк-10 12210 at the openings of the eaves stop at the solid line, Пк-6 12530 beside them run on to the dashed one)
   const along=p.dir!=="x",len=(a,b)=>{const u=along?Math.abs(Y(b)-Y(a)):Math.abs(X(b)-X(a)),z=Math.abs(zAt(along?Y(b):X(b))-zAt(along?Y(a):X(a)));return Math.hypot(u,z)};
   if(p.drawn&&q?.length_mm){const now=along?len(p.y0,p.y1):len(p.x0,p.x1),was=len(p.drawn[0],p.drawn[1]);
    if(Math.abs(was-q.length_mm)+100<Math.abs(now-q.length_mm))p=along?{...p,y0:p.drawn[0],y1:p.drawn[1]}:{...p,x0:p.drawn[0],x1:p.drawn[1]}}
   const xa=X(p.x0),xb=X(p.x1),ya=Y(p.y0),yb=Y(p.y1),alongY=p.dir!=="x";
   const st=alongY?[(xa+xb)/2,Math.min(ya,yb)]:[Math.min(xa,xb),(ya+yb)/2],en=alongY?[(xa+xb)/2,Math.max(ya,yb)]:[Math.max(xa,xb),(ya+yb)/2],w=alongY?Math.abs(xb-xa):Math.abs(yb-ya);
   const za=zAt(alongY?st[1]:st[0]),zb=zAt(alongY?en[1]:en[0]),L=Math.hypot(en[0]-st[0],en[1]-st[1],zb-za),t=q?.thickness_mm||150;
   // (the openings of the plan in it — roofOpenings —: its holes along it from its start, on the slope, and across from
   // its middle line, + to the left looking from its start, mm)
   const pl=Math.hypot(en[0]-st[0],en[1]-st[1])||1,ex=(en[0]-st[0])/pl,ey=(en[1]-st[1])/pl;
   // (a lapped joint — roofPlans —: the outer sheet of the panel on past its end over the next one, mm on the slope, at
   // its start and its end)
   const lapMm=(k,at)=>p.lap&&p.lap[k]>0?Math.round(Math.abs(alongY?Y(at)-Y(at+(k?1:-1)*p.lap[k]):X(at)-X(at+(k?1:-1)*p.lap[k]))*L/pl):0;
   const la=alongY?[lapMm(0,p.y0),lapMm(1,p.y1)]:[lapMm(0,p.x0),lapMm(1,p.x1)],first=alongY?ya<=yb:xa<=xb,lap=first?la:[la[1],la[0]];
   const off=q&&Math.abs(L+lap[0]+lap[1]-q.length_mm)>450;
   const holes=(r.openings||[]).map(o=>{const a0=Math.max(o.x0,p.x0),a1=Math.min(o.x1,p.x1),b0=Math.max(o.y0,p.y0),b1=Math.min(o.y1,p.y1);if(a1-a0<.3||b1-b0<.3)return null;
    const c=[[a0,b0],[a1,b0],[a0,b1],[a1,b1]].map(([x,y])=>{const dx=X(x)-st[0],dy=Y(y)-st[1];return[(dx*ex+dy*ey)*L/pl,-dx*ey+dy*ex]}),u=c.map(v=>v[0]),v=c.map(v=>v[1]);
    return[Math.round(Math.max(0,Math.min(...u))),Math.round(Math.min(L,Math.max(...u))),Math.round(Math.max(-w/2,Math.min(...v))),Math.round(Math.min(w/2,Math.max(...v)))]}).filter(h=>h&&h[1]-h[0]>=50&&h[3]-h[2]>=50);
   placements.push({mark:p.mark,name:"Сэндвич-панель кровельная"+(q?.name?" "+q.name:""),type_key:"sandwich_roof",scheme_group:"cladding",geometry_type:"beam",
    fitting_type:"panel",diameter_mm:Math.max(1,Math.round(w)),
    layout:{panel:"roof",thickness_mm:t,...(q?.ral?{ral:q.ral}:{}),...(q?.ral_inside?{ral_inside:q.ral_inside}:{}),width_mm:Math.round(w),...(holes.length?{holes}:{}),...(lap[0]||lap[1]?{lap}:{})},
    x_mm:Math.round(st[0]),y_mm:Math.round(st[1]),x2_mm:Math.round(en[0]),y2_mm:Math.round(en[1]),z0_mm:Math.round(za),z1_mm:Math.round(zb),
    levels_from:"раскладка кровельных панелей АР",confidence:q&&!off?"high":"medium",section:"АР",source_page:r.page,source_file:r.file,axis_x:near(px,(st[0]+en[0])/2),axis_y:near(py,(st[1]+en[1])/2),sheet:String(r.sheet),sheet_point_pt:p.pt,
    notes:["Раскладка кровельных панелей АР, лист "+r.sheet+(q?" · "+q.name+(q.ral?" · RAL "+q.ral:""):" · позиции нет в спецификации панелей"),"Скат по отметкам листа: "+Math.round(za)+" → "+Math.round(zb),
     ...(lap[0]||lap[1]?["Нахлёст наружного листа на соседнюю панель "+(lap[0]||lap[1])+" мм: стык над прогоном — штриховая линия плана, край листа — сплошная; длина панели с нахлёстом "+Math.round(L+lap[0]+lap[1])]:[]),
     ...(off?["Длина по чертежу "+Math.round(L+lap[0]+lap[1])+", по спецификации "+q.length_mm+" — проверьте"]:[]),
     ...holes.map(h=>"Отверстие в панели по плану: "+(h[1]-h[0])+" × "+(h[3]-h[2])+" мм, в "+h[0]+" мм от начала")]})
  }
  if(r.unplaced)warnings.push(name+": контур не найден у панелей "+r.unplaced)
 }
 // The trims where the panels meet (нащельники — arTrims), named by the positions of the АР that fit their kind.
 const trimSpecs=new Map(),trimNames=new Map(),trimNodes=[];
 for(const p of ar){for(const t of p.ar.trims||[])if(!t.insulation&&!trimSpecs.has(t.pos))trimSpecs.set(t.pos,{...t,sheet:p.pdfPage||p.page,file:p.sourceName||p.documentId||""});for(const n of p.ar.trimNames||[])if(!trimNames.has(n.pos))trimNames.set(n.pos,n.name);
  for(const n of p.ar.trimNodes||[])trimNodes.push({...n,sheet:p.sheet?.block?.sheet||null,page:p.pdfPage||p.page})}
 // (the sketches of the flashings «Схемы фасонных элементов поз. N» — their legs and bends by the outline and its dimensions,
 // src/ai-sheet-details.js — go with the trims of their positions)
 const sketches=new Map();for(const p of pages||[])for(const t of p.details?.trims||[])if(t.legs_mm&&!sketches.has(String(t.pos)))sketches.set(String(t.pos),{pos:String(t.pos),legs_mm:t.legs_mm,bends_deg:t.bends_deg,developed_mm:t.developed_mm,...(t.ral?{ral:t.ral}:{}),sheet:p.pdfPage||p.page});
 const tr=arTrims(placements,[...trimSpecs.values()].map(t=>({...t,name:trimNames.get(t.pos)||""})),trimNodes,sketches,opts.grid?.placements||[],{list:roofEdges.filter(e=>e.line!=null),parapet:concreteCap(pages)});
 placements.push(...tr.placements);warnings.push(...tr.warnings);
 for(const p of placements){delete p.view;delete p.line;delete p.side}
 const cuts=all.filter(v=>v.section).map(v=>v.section);
 if(cuts.length)warnings.push("Перегородки по разрезам "+[...new Set(cuts)].join(", ")+": место разреза на плане не читается — пока не поставлены");
 if(!placements.length)return null;
 return{kind:"ar",title:"АР: стены и кровля из сэндвич-панелей, окна, двери, ворота",docType:"АР",axesX:ax,axesY:ay,spansX:sx,spansY:sy,sizeX:cumulative(sx).at(-1),sizeY:cumulative(sy).at(-1),placements,warnings}
}

// Trims of the cladding where its panels meet (нащельники, фасонные элементы of the АР — the engineer 11.11.2026:
// «нащельники если есть, раставь»): by the panels placed, as the nodes of the АР draw them (ИР-71535 АР ч.2 л.14–18):
// a corner of two walls — an angle on their outer faces (узел 24: «Поз. 32 Угловой элемент», внутренний «Поз. 6»), the
// foot of a wall — an отлив (узлы 1–4: «Поз. 1, 4 Отлив»), an opening — откосы on its sides and head, a window — its
// отлив under it (узлы 20–22: «Поз. 28 Отлив», «Поз. 30 Откос»), the ridge of a roof — a joint over both slopes (узел 28:
// «Поз. 35, 36 Стыковочный элемент»), the free edge of a roof — over its edge and its end, the edge against a wall rising
// over it — an angle up the wall and on the roof (узел 30: «Поз. 39 Угловой нащельник»). Each a thin bent strip, its
// shelves (layout.legs: [dx, dy, dz, mm] from its line, scheme axes) on the faces it covers, 2 mm off them. The positions
// of the specifications of the АР that fit its kind by name and their pieces of 2 m — in its notes; the length placed
// against them — in the warnings (the nodes of the АР are not tied to the places on the views yet).
// The parapet of a concrete wall by its node (ИР-71535 АР ч.2 л.26 узел 18: «Накрывка из оцинкованной кровельной стали» поз.
// 25, 26 over «Железобетонная стена», +8,300 the top of the concrete, +8,360 of the insulation on it): the level the
// накрывка lies on, null where no such node is read.
// (2026-12-25: the notes of the node are read with the sketch «Поз 25» beside it — its text counts for the node 18 that names
// the position.)
function concreteCap(pages){let z=null;const posOf=v=>(/^поз\S*\s*\.?\s*(\d+)/iu.exec(v.title||"")||[])[1]||null;
 for(const p of pages||[]){const vs=p.details?.views||[];for(const v of vs){const own=posOf(v),pos=(v.positions||[]).map(String),
   t=[v,...(own?[]:vs.filter(o=>posOf(o)&&pos.includes(posOf(o))))].map(o=>(o.text||[]).join(" ")).join(" ");
  if(!/накрывк/iu.test((v.text||[]).join(" "))||!/железобетонн\S*\s+стен/iu.test(t))continue;
  for(const l of v.levels||[]){const mm=Math.round(parseFloat(String(l).replace(",","."))*1000);if(mm>0&&(z===null||mm>z.mm))z={mm,pos:own||pos.slice().sort((a,b)=>a-b)[0]||null}}}}
 return z}
function arTrims(placements,spec=[],nodes=[],sketches=new Map(),steel=[],over={list:[],parapet:null}){
 const out=[],warnings=[],R=Math.round,num=v=>Number(v)||0;
 const KIND={corner:["trim_corner","Нащельник угловой"],corner_in:["trim_corner","Угловой элемент внутренний"],plinth:["trim_plinth","Отлив цокольный"],reveal:["trim_opening","Откос проёма"],sill:["trim_sill","Отлив оконный"],
  foot:["trim_start","Уголок низа перегородки"],ridge:["trim_ridge","Коньковый элемент"],gable:["trim_gable","Торцевая планка кровли"],abutment:["trim_abutment","Примыкание кровли к стене"],
  tier:["trim_joint","Нащельник стыка ярусов стены"],eave:["trim_eaves","Карнизный стыковочный элемент"],cap:["trim_parapet","Накрывка парапета"],support:["trim_sill","Опорный элемент окна"],
  existing:["trim_abutment","Примыкание к существующему зданию"],gutter:["trim_parapet","Накрывка парапета у внутреннего желоба"],stone:["trim_joint","Фасонный элемент железобетонной стены"]};
 // (the positions of the АР of a kind by their names: «Угловой элемент», «Отлив», «Откос», «Стыковочный элемент», «Нащельник»)
 const {trimKind}=require("./ai-ar-extract");
 const posOf=kinds=>spec.filter(t=>t.unit==="шт"&&kinds.includes(trimKind(t.name)));
 // The nodes of the АР (trimNodes: the positions written at a node and what stands in it) name the positions of a place:
 // the corner of walls — a corner element of a node with wall panels only (no gate, concrete, roof); the plinth — an
 // отлив of a node with a concrete wall; under a window — an отлив of a node with a window and no concrete; the ridge —
 // a joint element of a node of roof panels with two slopes; the gable edge — a corner trim of a node of roof and wall
 // panels; the roof against a wall — the node with a parapet, an existing building or concrete. Two positions next to
 // each other with one count (поз. 35 and 36, 31 шт. each) are one set of one node. Without nodes — by the name alone.
 const NN=nodes.map(n=>({...n,pos:[...n.pos]})),specOf=p=>spec.find(t=>t.pos===p);
 for(const n of NN)for(const p of [...n.pos]){const t=specOf(p);if(!t||t.unit!=="шт")continue;
  for(const q of spec)if(q.unit==="шт"&&q.count===t.count&&q.sheet===t.sheet&&Math.abs(parseInt(q.pos)-parseInt(p))===1&&trimKind(q.name)===trimKind(t.name)&&!n.pos.includes(q.pos))n.pos.push(q.pos)}
 const has=(n,...c)=>c.every(k=>n.ctx.includes(k)),none=(n,...c)=>!c.some(k=>n.ctx.includes(k)),tied={},nodeOf={};
 const pick=(k,kinds,ok,bad)=>{const l=posOf(kinds);if(!NN.length)return l;
  const at=t=>NN.filter(n=>n.pos.includes(t.pos)),hit=l.filter(t=>at(t).some(ok)),clean=bad?hit.filter(t=>!at(t).some(bad)):hit,r=clean.length?clean:hit;
  if(!r.length)return l;tied[k]=true;for(const t of r)nodeOf[k+":"+t.pos]=at(t).filter(ok);return r};
 const rev=posOf(["reveal"]);
 const POS={corner:pick("corner",["corner"],n=>has(n,"wall")&&none(n,"gate","concrete","window","roof","existing"),n=>!none(n,"gate","concrete","roof")),
  plinth:pick("plinth",["sill"],n=>has(n,"concrete")&&none(n,"roof","gate"),n=>has(n,"roof")),
  reveal:rev.length?rev:pick("reveal",["corner"],n=>has(n,"window")),
  sill:pick("sill",["sill"],n=>has(n,"window")&&none(n,"concrete"),n=>has(n,"concrete")),
  ridge:pick("ridge",["joint"],n=>has(n,"roof","two_slopes")),
  foot:spec.filter(t=>trimKind(t.name)==="angle"),
  gable:NN.length?pick("gable",["corner"],n=>has(n,"roof","wall")&&none(n,"parapet","eave","two_slopes","existing","concrete")):posOf(["corner","joint","cap"]),
  abutment:NN.length?pick("abutment",["corner","parapet","joint"],n=>has(n,"roof")&&!none(n,"parapet","existing","concrete")):posOf(["corner"]),
  // (the horizontal joint of two panels one over another — узел 23 «Срез стеновой панели», поз. 31 нащельник; the eave
  // of a roof over a wall with an outer gutter — узел 26, поз. 33, 34; the top of a wall rising over its roof — узел 30,
  // поз. 38 накрывка парапета; our wall or roof against the panels of the existing building — узлы 31, 32, поз. 41, 42,
  // 46; under and over a window on the girt — узлы 20, 21, поз. 29 опорный элемент, a strip −1000×230×5 by the metre)
  tier:pick("tier",["joint"],n=>has(n,"wall")&&none(n,"roof","eave","window","existing","concrete","gate")),
  eave:pick("eave",["joint"],n=>has(n,"eave")&&none(n,"two_slopes"),n=>has(n,"concrete")),
  cap:pick("cap",["parapet"],n=>has(n,"parapet")),
  existing:pick("existing",["joint","cap","corner"],n=>has(n,"existing")),
  support:spec.filter(t=>trimKind(t.name)==="support"&&/окн/u.test(t.name)),
  // (the eave of the high roof behind the low parapet of its wall — узел 41 АР ч.1 л.7: накрывка парапета, отлив, the
  // inner gutter and its frame, поз. 58–61, of the sheet of the gutters)
// (of the sheet of that node alone — the one with the most of them: ИР-71535 узел 41 лист 7 поз. 58–61, 54 шт. each; the
  // gutter under a wall going on up, узел 40 лист 8 поз. 62–64, is another; the cap of the parapet first — its sketch is
  // the shape, поз. 58, not поз. 59 «Отлив» with its drip into the gutter)
  gutter:(()=>{const g=spec.filter(t=>/^gutter/.test(trimKind(t.name)||"")&&t.unit==="шт"),key=t=>(t.file||"")+"|"+t.sheet,n=new Map();for(const t of g)n.set(key(t),(n.get(key(t))||0)+t.count);
   const best=[...n].sort((p,q)=>q[1]-p[1])[0]?.[0];if(!best)return[];const on=spec.filter(t=>key(t)===best),cap=on.filter(t=>trimKind(t.name)==="parapet");if(cap.length)tied.gutter=true;
   return[...cap,...on.filter(t=>trimKind(t.name)==="sill"),...g.filter(t=>key(t)===best)]})(),
  stone:[]};// (the trims at the concrete walls — stoneTrims, each with its own positions)
 // (the node of roof and wall panels with the most pieces is the free edge of the roof — the others of them are the roof
 // against a wall going on up: ИР-71535 поз. 37, 83 шт., узел 29 and поз. 40, 21 шт., узел 30)
 if(tied.gable&&POS.gable.length>1){const top=[...POS.gable].sort((p,q)=>q.count-p.count)[0],rest=POS.gable.filter(t=>t!==top);POS.gable=[top];
  for(const t of rest)if(!POS.abutment.includes(t)){POS.abutment.push(t);nodeOf["abutment:"+t.pos]=nodeOf["gable:"+t.pos];tied.abutment=true}}
 // (the inside of an outer corner — узел 24 АР ч.2 л.17: поз. 32 on the outer faces, поз. 6 «Угловой элемент» 50×50 in the
 // corner of the inner faces; two corner positions of the node — the one of smaller shelves by its sketch is the inner,
 // ИР-71535 поз. 6 was not drawn at all; the engineer, 14.11.2026 «Дальше что?» — «угловые нащельники»)
 {const sz=t=>{const k=sketches.get(String(t.pos));return k?Math.max(...k.legs_mm):0},c0=(POS.corner||[]).map(t=>t.pos),cn=NN.filter(n=>n.pos.some(p=>c0.includes(p))),l=[...(POS.corner||[]),...spec.filter(t=>!c0.includes(t.pos)&&t.unit==="шт"&&trimKind(t.name)==="corner"&&cn.some(n=>n.pos.includes(t.pos)))].filter(t=>sz(t)>0);
  if(l.length>=2){const inn=[...l].sort((p,q)=>sz(p)-sz(q))[0];if(sz(inn)<sz([...l].sort((p,q)=>sz(q)-sz(p))[0])){POS.corner_in=[inn];POS.corner=POS.corner.filter(t=>t!==inn);tied.corner_in=true;nodeOf["corner_in:"+inn.pos]=cn.filter(n=>n.pos.includes(inn.pos))}}
  if(!POS.corner_in)POS.corner_in=[]}
 const posNote=k=>{const l=POS[k];if(k==="foot"||k==="support"&&l.length&&l[0].unit!=="шт"){const t=l[0],n=NN.filter(n=>n.pos.includes(t.pos));return"По спецификации АР — поз. "+t.pos+" «"+t.name+"» "+String(t.count).replace(".",",")+" "+(t.unit==="шт"?"шт.":"п.м")+(n.length?" (уз"+(n.length>1?"лы ":"ел ")+n.map(n=>n.node).join(", ")+")":"")}if(!l.length)return"Позиции нащельников в спецификациях АР не найдены — показан по стыку панелей";
  const nd=t=>{const a=nodeOf[k+":"+t.pos]||[];return a.length?" (уз"+(a.length>1?"лы ":"ел ")+[...new Set(a.map(n=>n.node))].join(", ")+(a[0].sheet?", лист "+[...new Set(a.map(n=>n.sheet))].join(", "):"")+")":""};
  return(tied[k]?"По узлам АР — ":"По спецификациям АР — ")+l.map(t=>"поз. "+t.pos+(t.name?" «"+t.name.replace(/\s+из\s+оцинкован\S*\s+кровельн\S*\s+стали\s*\.?/u,"")+"»":"")+nd(t)+" "+t.count+" шт. по "+R((t.length_mm||2000)/1000)+" м").join(", ")+(tied[k]||k==="reveal"&&rev.length?"":"; узел АР для этого места не найден — проверьте позицию")};
 // (the sketch of the first position of its kind that has one: legs and bends of the flashing as drawn)
 // (of several positions of a kind — the sketch of the one of a node without a concrete wall, the trims here are on walls of
 // panels, and not the position another kind has alone: ИР-71535 the roof against a wall took поз. 22 of the node of the
 // concrete building with a profiled sheet, not поз. 39 of узел 30; поз. 38 there is the cap of the parapet)
 const shapeOf=k=>{const alone=new Set(Object.entries(POS).filter(([q,l])=>q!==k&&l.length===1).map(([,l])=>l[0].pos));
  const rank=t=>((nodeOf[k+":"+t.pos]||[]).some(n=>n.ctx.includes("concrete"))?2:0)+(alone.has(t.pos)?1:0);
  for(const t of [...(POS[k]||[])].sort((p,q)=>rank(p)-rank(q))){const sk=sketches.get(String(t.pos));if(sk)return sk}return null};
 const shapeNote=k=>{const sk=shapeOf(k);return sk?["Эскиз поз. "+sk.pos+" (лист "+sk.sheet+"): полки "+sk.legs_mm.join(" / ")+" мм, гибы "+sk.bends_deg.map(d=>Math.abs(d)+"°").join(", ")+", развёртка "+sk.developed_mm+" мм"]:[]};
 const add=(kind,ral,a,b,legs,note,extra={})=>{const [type,name]=KIND[kind];const lng=Math.hypot(b[0]-a[0],b[1]-a[1],b[2]-a[2]);if(lng<100)return;
  out.push({mark:"Нщ",name,type_key:type,scheme_group:"trims",geometry_type:"beam",fitting_type:"trim",diameter_mm:R(Math.max(...legs.map(l=>l[3]))),
   layout:{trim:kind,legs:legs.map(l=>{const n=Math.hypot(l[0],l[1],l[2])||1;return[+(l[0]/n).toFixed(4),+(l[1]/n).toFixed(4),+(l[2]/n).toFixed(4),R(l[3]),...(l.length>4?[R(l[4]),R(l[5]),R(l[6])]:[])]}),...(ral?{ral}:{}),length_mm:R(lng)},
   x_mm:R(a[0]),y_mm:R(a[1]),x2_mm:R(b[0]),y2_mm:R(b[1]),z0_mm:R(a[2]),z1_mm:R(b[2]),end_z_mm:R(b[2]),levels_from:"стыки сэндвич-панелей АР",confidence:"medium",section:"АР",
   notes:[note,posNote(kind),...shapeNote(kind)],...extra});
  // (the pieces of the position: «…х 2000» of the specification, laid with a lap of 100 — the 3D marks their joints)
  {const t=(POS[kind]||[])[0],pc=t&&num(t.length_mm)||2000,p=out[out.length-1];if(t){p.layout.piece_mm=pc;if(lng>pc)p.notes.push("Кусками по "+R(pc)+" мм с нахлёстом 100 мм — "+Math.ceil((lng-100)/(pc-100))+" шт.")}}
  const sk=shapeOf(kind);if(sk){out[out.length-1].layout.shape={pos:sk.pos,legs_mm:sk.legs_mm,bends_deg:sk.bends_deg,developed_mm:sk.developed_mm};
   // (the colour written at the sketch of the position — «RAL 5002» with an arrow to its face: the cap of a parapet is of the roof's)
   if(sk.ral)out[out.length-1].layout.ral=sk.ral}
  return lng};
 // Walls: runs of panels on one line, one side.
 const walls=placements.filter(p=>p.type_key==="sandwich_wall"&&p.side&&!p.layout?.existing).map(p=>{const x=p.y_mm===p.y2_mm;
  return{p,x,line:x?p.y_mm:p.x_mm,a:Math.min(x?p.x_mm:p.y_mm,x?p.x2_mm:p.y2_mm),b:Math.max(x?p.x_mm:p.y_mm,x?p.x2_mm:p.y2_mm),z0:num(p.z0_mm),z1:num(p.z0_mm)+num(p.diameter_mm),t:num(p.layout?.thickness_mm)||150,side:p.side,ral:p.layout?.ral||""}});
 // (the panels on the walls of the existing building beside — their own layouts, «по фасаду 3-1»)
 const EW=placements.filter(p=>p.type_key==="sandwich_wall"&&p.layout?.existing).map(p=>{const x=p.y_mm===p.y2_mm;
  return{x,line:x?p.y_mm:p.x_mm,a:Math.min(x?p.x_mm:p.y_mm,x?p.x2_mm:p.y2_mm),b:Math.max(x?p.x_mm:p.y_mm,x?p.x2_mm:p.y2_mm),z0:num(p.z0_mm),z1:num(p.z0_mm)+num(p.diameter_mm),t:num(p.layout?.thickness_mm)||120,existing:true}});
 const groups=new Map();for(const w of walls){const k=(w.x?"x":"y")+R(w.line/10)+":"+w.side;if(!groups.has(k))groups.set(k,[]);groups.get(k).push(w)}
 const runs=[];
 for(const list of groups.values()){list.sort((p,q)=>p.a-q.a);let cur=null;
  for(const w of list){if(cur&&w.a-cur.b<=80){cur.b=Math.max(cur.b,w.b);cur.panels.push(w)}else runs.push(cur={x:w.x,line:w.line,side:w.side,t:w.t,a:w.a,b:w.b,panels:[w],ends:[null,null]})}}
 const face=r=>r.line+r.side*(r.t/2+2);
 // Corners: an end of a run along X at the line of a run along Y, and an end of that one at the line of this one.
 const seen=new Set();let corners=0,cornersIn=0;
 for(const A of runs.filter(r=>r.x))for(const B of runs.filter(r=>!r.x))for(const [ea,dA] of [[A.a,1],[A.b,-1]])for(const [eb,dB] of [[B.a,1],[B.b,-1]]){
  // (a wall runs on past the line of the other to its outer face and beyond — the corner of the layouts, узел 24 — or
  // stops at its inner face: from 600 short of the other's line to 1200 past it)
  const oA=(B.line-ea)*dA,oB=(A.line-eb)*dB;if(oA<-600||oA>1200||oB<-600||oB>1200)continue;
  const outer=A.side===-dB&&B.side===-dA,inner=A.side===dB&&B.side===dA;if(!outer&&!inner)continue;
  const nearA=A.panels.filter(w=>Math.min(Math.abs(w.a-ea),Math.abs(w.b-ea))<=1200),nearB=B.panels.filter(w=>Math.min(Math.abs(w.a-eb),Math.abs(w.b-eb))<=1200);
  const zlo=Math.max(Math.min(...nearA.map(w=>w.z0)),Math.min(...nearB.map(w=>w.z0))),zhi=Math.min(Math.max(...nearA.map(w=>w.z1)),Math.max(...nearB.map(w=>w.z1)));
  if(!(zhi-zlo>=300))continue;
  // (where the outer faces meet: the 3D runs one wall on to the outer face of the other and stops that one at its inner
  // face — panelCorners —, whatever the layouts overshoot)
  const P=[face(B),face(A)],key=R(P[0]/50)+":"+R(P[1]/50)+":"+R(zlo/100);if(seen.has(key))continue;seen.add(key);
  A.ends[dA>0?0:1]=P[0];B.ends[dB>0?0:1]=P[1]}
 // The corner trims — by the height (the engineer, 12.11.2026 «нащельники ещё все перепроверь»: ИР-71535 the corners of the
 // shop at О8 over the roofs of the annex had none — the walls of rows Б and Л go on below into the annex, their lines
 // do not end there): the walls taken band by band between the feet and tops of the panels, the runs of a band, their
 // ends meeting as above; the bands of one corner one over another are one trim.
 // (a window, a door, a gate in the wall is no end of it)
 {const zs=[...new Set(walls.flatMap(w=>[w.z0,w.z1]))].sort((p,q)=>p-q),found=new Map();
  const fills=placements.filter(p=>["window","door","gate"].includes(p.fitting_type)&&(p.y_mm===p.y2_mm||p.x_mm===p.x2_mm)).map(p=>{const x=p.y_mm===p.y2_mm;
   return{x,line:x?p.y_mm:p.x_mm,a:Math.min(x?p.x_mm:p.y_mm,x?p.x2_mm:p.y2_mm),b:Math.max(x?p.x_mm:p.y_mm,x?p.x2_mm:p.y2_mm),z0:num(p.z0_mm),z1:num(p.z0_mm)+num(p.diameter_mm),fill:true}});
  for(let i=1;i<zs.length;i++){const lo=zs[i-1],hi=zs[i];if(hi-lo<5)continue;const h=(lo+hi)/2,rb=[],all=[];
   for(const list of groups.values()){let cur=null;const L0=list[0],row=[...list,...fills.filter(f=>f.x===L0.x&&Math.abs(f.line-L0.line)<=200)].filter(w=>w.z0<=h&&w.z1>=h).sort((p,q)=>p.a-q.a);
    for(const w of row){if(cur&&w.a-cur.b<=80){cur.b=Math.max(cur.b,w.b);if(!w.fill&&!cur.wall)Object.assign(cur,{wall:true,side:w.side,t:w.t,ral:w.ral})}
     else all.push(cur={x:L0.x,line:L0.line,side:w.side,t:w.t,a:w.a,b:w.b,ral:w.ral,wall:!w.fill})}}
   rb.push(...all.filter(o=>o.wall));
   for(const A0 of rb)if(A0.x)for(const B0 of rb)if(!B0.x)for(const [ea,dA] of [[A0.a,1],[A0.b,-1]])for(const [eb,dB] of [[B0.a,1],[B0.b,-1]]){
    let A=A0,B=B0;const oA=(B.line-ea)*dA,oB=(A.line-eb)*dB;if(oA<-600||oA>1350||oB<-600||oB>1350)continue;
    // (the layout of a wall over a lower roof drawn from inside: its side is the other one. The wall across goes on past it
    // only below — under that lower roof —, its face is the outer face of the building: the corner is an outer one. ИР-71535
    // row Ж by 010, +6,85…+14,48 over the roof of Ж–Н, had no corner trim; the engineer, 25.12.2026 «на всю высоту угловой
    // нащельник поставь»)
    const under=(W,e,d)=>walls.some(w=>w.x===W.x&&Math.abs(w.line-W.line)<=200&&w.z1<=lo+200&&(d>0?w.a<e-1000:w.b>e+1000));
    if(A.side===dB&&B.side===-dA&&under(B,eb,dB)&&!under(A,ea,dA))A={...A,side:-dB,of:A0};
    else if(B.side===dA&&A.side===-dB&&under(A,ea,dA)&&!under(B,eb,dB))B={...B,side:-dA,of:B0};
    const outer=A.side===-dB&&B.side===-dA,inner=A.side===dB&&B.side===dA;if(!outer&&!inner)continue;
    // (the wall going on 1,5 m and less past that end — a hole in it, a panel not read, not its end)
    const on=(W,e,d)=>all.some(o=>o!==(W.of||W)&&o.x===W.x&&Math.abs(o.line-W.line)<=200&&(d>0?o.b<=e&&e-o.b<=1500:o.a>=e&&o.a-e<=1500));if(on(A,ea,dA)||on(B,eb,dB))continue;
    const P=[face(B),face(A)],key=R(P[0]/50)+":"+R(P[1]/50)+":"+dA+":"+dB;let l=found.get(key);if(!l)found.set(key,l=[]);
    const last=l[l.length-1];if(last&&lo-last.hi<=150)last.hi=hi;else l.push({lo,hi,P,dA,dB,outer,tA:A.t,tB:B.t,ral:A.ral||B.ral})}}
  for(const l of found.values())for(const c of l){if(c.hi-c.lo<300)continue;
   if(add("corner",c.ral,[c.P[0],c.P[1],c.lo],[c.P[0],c.P[1],c.hi],[[c.dA,0,0,100],[0,c.dB,0,100]],
    (c.outer?"Наружный":"Внутренний")+" угол стен — по раскладкам панелей АР; угловой элемент на наружных гранях обеих стен"))corners++;
   // (inside the outer corner: the angle in the corner of the inner faces, the shelves along them — узел 24)
   if(c.outer&&POS.corner_in.length){const Q=[c.P[0]+c.dA*((c.tB||120)+4),c.P[1]+c.dB*((c.tA||120)+4)],w=Math.max(...(shapeOf("corner_in")?.legs_mm||[50]));
    if(add("corner_in",c.ral,[Q[0],Q[1],c.lo],[Q[0],Q[1],c.hi],[[c.dA,0,0,w],[0,c.dB,0,w]],"Наружный угол стен изнутри — угловой элемент в углу внутренних граней, по узлу 24 АР",{inner:true}))cornersIn++}}}
 // The wall of panels running out from the outer face of another wall going on past it — узел 27 АР ч.2 л.17 (the wall of
 // an annex, a step against the wall of the shop): поз. 6 «Угловой элемент» in both corners of the T, its shelves along the
 // face of the wall going on and along the wall running out; by the height of both at the junction.
 if(POS.corner_in.length){const w=Math.max(...(shapeOf("corner_in")?.legs_mm||[50])),seenT=new Set();
  for(const A of runs)for(const B of runs){if(A.x===B.x)continue;const fB=face(B);
   for(const [ea,dA] of [[A.a,1],[A.b,-1]]){if(dA!==B.side)continue;const o=(ea-B.line)*B.side;if(o<-B.t-100||o>B.t/2+600)continue;
    if(A.line<B.a+200||A.line>B.b-200)continue;
    const nA=A.panels.filter(p=>Math.min(Math.abs(p.a-ea),Math.abs(p.b-ea))<=1200),nB=B.panels.filter(p=>p.a<=A.line+200&&p.b>=A.line-200);if(!nA.length||!nB.length)continue;
    const lo=Math.max(Math.min(...nA.map(p=>p.z0)),Math.min(...nB.map(p=>p.z0))),hi=Math.min(Math.max(...nA.map(p=>p.z1)),Math.max(...nB.map(p=>p.z1)));if(hi-lo<300)continue;
    const key=R(fB/50)+":"+R(A.line/50)+":"+R(lo/100);if(seenT.has(key))continue;seenT.add(key);
    for(const sg of [-1,1]){const u=A.line+sg*(A.t/2+4),P=B.x?[u,fB]:[fB,u],legs=B.x?[[sg,0,0,w],[0,B.side,0,w]]:[[0,sg,0,w],[B.side,0,0,w]];
     if(add("corner_in",A.ral||B.ral||(A.panels[0]&&A.panels[0].ral),[P[0],P[1],lo],[P[0],P[1],hi],legs,"Примыкание стены к наружной грани стены — угловой элемент в углу, по узлу 27 АР",{tee:true}))cornersIn++}}}}
 // The foot of the walls standing on the ground (not over a lower roof — under +0,700): an отлив along it, on to the corner.
 // (the отлив of the foot is put only if the specification of the АР has it for that length: ИР-71535 поз. 1 «Отлив» is
 // 5 pieces of 2 m — the отлив under the windows over the concrete wall, узел 4 ч.2 л.14 —, the foot of the panels in the
 // nodes has no отлив; the plan put 26 of them, some 400 m, round the whole building. Under a third of the length — none.)
 let plinth=0,foot=0;const plq=[];
 for(const r of runs){const list=r.panels.filter(w=>w.z0<=700).sort((p,q)=>p.a-q.a);let seg=null;const segs=[];
  for(const w of list){if(seg&&w.a-seg.b<=80&&Math.abs(w.z0-seg.z)<=40)seg.b=Math.max(seg.b,w.b);else segs.push(seg={a:w.a,b:w.b,z:w.z0,ral:w.ral})}
  // (at a corner: to the corner trim — the outer face of the wall across, short of the layout's overshoot past it or on to it)
  // (a wall of panels inside the building — walls of ours along it on both sides —: by the pieces of the segment, the wall
  // of a row going on from the shop into the annex is outside before it and inside in it)
  const beside=(u,d)=>runs.some(o=>o!==r&&o.x===r.x&&(o.line-r.line)*d>1000&&o.a-100<=u&&o.b+100>=u&&o.panels.some(w=>w.z0<=700)),inside=u=>beside(u,1)&&beside(u,-1);
  for(const s0 of [...segs]){const cuts=[...new Set(runs.filter(o=>o!==r&&o.x===r.x).flatMap(o=>[o.a,o.b]).filter(u=>u>s0.a+500&&u<s0.b-500))].sort((p,q)=>p-q);if(!cuts.length){s0.inner=inside((s0.a+s0.b)/2);continue}
   const pts=[s0.a,...cuts,s0.b],parts=[];for(let i=1;i<pts.length;i++){const inn=inside((pts[i-1]+pts[i])/2),last=parts[parts.length-1];if(last&&last.inner===inn)last.b=pts[i];else parts.push({...s0,a:pts[i-1],b:pts[i],inner:inn})}
   segs.splice(segs.indexOf(s0),1,...parts)}
  for(const s of segs){const a=Math.abs(s.a-r.a)<=1&&r.ends[0]!=null?r.ends[0]:s.a,b=Math.abs(s.b-r.b)<=1&&r.ends[1]!=null?r.ends[1]:s.b,f=face(r);
   const P=r.x?[[a,f,s.z],[b,f,s.z]]:[[f,a,s.z],[f,b,s.z]],n=r.x?[0,r.side,0]:[r.side,0,0];
   // (a partition of panels inside stands on the floor on a rolled angle bolted to it — узел 34: no отлив there)
   // (so does a wall of panels inside the building: ИР-71535 the walls of rows Г, Ж, К inside the annex О8–О10 had the
   // plinth отлив of an outer wall)
   const prt=r.panels.some(w=>w.p.partition)||s.inner;
   // (at a door of the partition the angle stops 100 short of the gap — the door post stands there)
   if(prt){const gap=(o,e)=>[o.a,o.b].some(v=>Math.abs(v-e)>=600&&Math.abs(v-e)<=1700)&&!(o.a<e&&o.b>e),door=e=>segs.some(o=>o!==s&&gap(o,e))||runs.some(o=>o!==r&&o.x===r.x&&Math.abs(o.line-r.line)<=20&&gap(o,e));
    for(const k of [0,1]){const e=k?s.b:s.a;if(Math.abs(e-(k?b:a))<=1&&door(e))P[k][r.x?0:1]+=k?-100:100}
    if(POS.foot.length){const L=Number(/L(\d+)/u.exec(POS.foot[0].name)?.[1])||75;foot+=add("foot","",P[0],P[1],[[0,0,1,L],[...n,L]],"Низ перегородки из панелей на "+s.z+" — уголок к полу на анкерных болтах, по узлу АР")||0}continue}
   plq.push([s.ral,P[0],P[1],[[0,0,1,100],[...n,50]],"Низ стены на "+s.z+" — по раскладке панелей АР"])}}
 {const need=plq.reduce((t,q)=>t+Math.hypot(q[2][0]-q[1][0],q[2][1]-q[1][1]),0),
  // (an отлив every node of which is at a window — over the top of the cladding of a concrete wall under the frame, узлы 1,
  // 2, 3 of ИР-71535 АР ч.2 л.14, поз. 1 and 4 — is no flashing of the foot of a wall: not in the length to place by;
  // with поз. 4, 35 pieces, the 26 flashings of the foot stayed after 1.12.153)
  footPos=POS.plinth.filter(q=>{const nd=nodeOf["plinth:"+q.pos]||[];return!nd.length||nd.some(n=>!n.ctx.includes("window"))}),have=footPos.reduce((t,q)=>t+num(q.count)*(q.length_mm||2000),0);
  if(POS.plinth.length&&need>have*3)warnings.push("Цокольный отлив по низу стен из панелей не поставлен: низ стен — "+(need/1000).toFixed(0)+" м, отлива по спецификации АР — "+(have/1000).toFixed(0)+" м (поз. "+(footPos.map(t=>t.pos).join(", ")||"нет")+"); в узлах АР этот отлив стоит не по низу панелей");
  else for(const q of plq)plinth+=add("plinth",...q)||0}
 // Openings in the walls of panels: откосы on the sides and over the head, an отлив under a window.
 let reveal=0,sills=0;
 // (a window by its nodes — ИР-71535 АР ч.2 л.17 узлы 20, 21, 22: the «отлив» поз. 28 runs round the window outside on all
 // four sides — from the frame out and 100 on the face of the panels, under the window down the face —, the «откос»
 // поз. 30 lines the head and the sides inside, 180 along the girt and the post; told by the count: the отлив of the
 // specification covers the perimeter of the windows — 167 pieces of 2 m with a lap of 100 for 317 m there —, not their
 // sills alone; the engineer, 14.11.2026 «Рисовка как стало почти везде не правильно», «Сравнивай с ар чертежами бозшаколя».
 // Without such a count — as before: a reveal of the thickness of the wall with a shelf of 60 on the face, an отлив under)
 const winRun=o=>{const x=o.y_mm===o.y2_mm,line=x?o.y_mm:o.x_mm,a=Math.min(x?o.x_mm:o.y_mm,x?o.x2_mm:o.y2_mm),b=Math.max(x?o.x_mm:o.y_mm,x?o.x2_mm:o.y2_mm);return num(o.diameter_mm)>=300&&runs.some(r=>r.x===x&&Math.abs(r.line-line)<=5&&a>=r.a-100&&b<=r.b+100)?2*(b-a)+2*num(o.diameter_mm):0};
 const winPer=placements.filter(p=>p.type_key==="window").reduce((t,o)=>t+winRun(o),0),sillHave=POS.sill.reduce((t,q)=>t+num(q.count)*(q.length_mm||2000),0);
 const around=winPer>0&&rev.length>0&&POS.sill.length>0&&sillHave>=winPer*.85;
 const asSill=()=>{const p=out[out.length-1];p.layout.trim="reveal"};
 for(const o of placements.filter(p=>/^(?:window|door|gate)$/.test(p.type_key))){const x=o.y_mm===o.y2_mm,line=x?o.y_mm:o.x_mm,a=Math.min(x?o.x_mm:o.y_mm,x?o.x2_mm:o.y2_mm),b=Math.max(x?o.x_mm:o.y_mm,x?o.x2_mm:o.y2_mm);
  const r=runs.find(r=>r.x===x&&Math.abs(r.line-line)<=5&&a>=r.a-100&&b<=r.b+100);if(!r)continue;
  const f=face(r),n=x?[0,r.side,0]:[r.side,0,0],inn=n.map(v=>-v),z=num(o.z0_mm),h=num(o.diameter_mm),ral=r.panels[0].ral;if(h<300)continue;
  const at=(u,zz)=>x?[u,f,zz]:[f,u,zz],al=x?[1,0,0]:[0,1,0],what=o.type_key==="window"?"окна":o.type_key==="door"?"двери":"ворот";
  // (a gate in a niche has no откос: the edges of its niche are closed by the angles of the niche — поз. 5, 5а, 6, 7 of
  // узел 4 АР ч.2 л.14, drawn with the niche in the 3D; told by the count too: the откос поз. 30, 160 pieces, is the heads
  // and sides of the windows, the doors and the gates without a niche — 308 m; with the four gates В-1 in niches the plan
  // had 130 m more)
  if(o.type_key==="gate"&&o.layout?.niche)continue;
  if(around&&o.type_key==="door"){const f2=f-r.side*(r.t+4),in2=(u,zz)=>x?[u,f2,zz]:[f2,u,zz],la=al.map(v=>-v),ex={opening:o.mark};
   // (a door in a wall of panels — «Оконный блок (дверной блок)» of узлы 20–22 л.17: the откос поз. 30 inside as at a
   // window, 180 along the post and the girt, and outside, from the frame out and 55 on the face; no отлив — the count of
   // поз. 28 is the windows' alone; told by the count of поз. 30: 160 pieces of 2 m with a lap — 304 m — are the откосы of
   // the windows inside (181 m), of the doors on both sides (2 × 58 m) and of the gates without a niche (8 m))
   for(const [P,Q,lg,w] of [[at(a,z),at(a,z+h),la,"Откос"],[at(b,z),at(b,z+h),al,"Откос"],[at(a,z+h),at(b,z+h),[0,0,1],"Верхний откос"]])reveal+=add("reveal",ral,P,Q,[[...inn,45],[...lg,55]],w+" двери "+o.mark+" снаружи — по узлам 21, 22 АР (дверной блок)",ex)||0;
   // (inside — across the jamb from the inner face out to the frame, not 180 into the room: a door has no girt or post
   // round it to line, the fins stood free in the room; the engineer, 14.11.2026 «после где двери ерунда какая то, ты не
   // перепутал угол»)
   const dj=Math.max(30,r.t-45);
   reveal+=(add("reveal",ral,in2(a,z),in2(a,z+h),[[...n,dj],[...la,55]],"Откос двери "+o.mark+" изнутри — по узлу 22 АР (дверной блок), от внутренней грани до коробки",{...ex,inner:true})||0)+
    (add("reveal",ral,in2(b,z),in2(b,z+h),[[...n,dj],[...al,55]],"Откос двери "+o.mark+" изнутри — по узлу 22 АР (дверной блок), от внутренней грани до коробки",{...ex,inner:true})||0)+
    (add("reveal",ral,in2(a,z+h),in2(b,z+h),[[...n,dj],[0,0,1,55]],"Верхний откос двери "+o.mark+" изнутри — по узлу 21 АР (дверной блок), от внутренней грани до коробки",{...ex,inner:true})||0);continue}
  if(around&&o.type_key==="window"){const f2=f-r.side*(r.t+4),in2=(u,zz)=>x?[u,f2,zz]:[f2,u,zz],la=al.map(v=>-v),ex={opening:o.mark};
   // (outside: the strips of the отлив at the sides and over the head — drawn as a frame of the opening, mitred with the отлив under)
   for(const [P,Q,lg,w] of [[at(a,z),at(a,z+h),la,"сбоку"],[at(b,z),at(b,z+h),al,"сбоку"],[at(a,z+h),at(b,z+h),[0,0,1],"над окном"]]){const l=add("sill",ral,P,Q,[[...inn,45],[...lg,100]],"Отлив "+w+" окна "+o.mark+" снаружи, полоса 100 на грани панели — по узлам 21, 22 АР",ex);if(l){asSill();sills+=l}}
   sills+=add("sill",ral,at(a,z),at(b,z),[[...inn,45],[...n,30],[0,0,-1,100]],"Отлив под окном "+o.mark+" — из-под рамы по срезу панели и вниз по грани, по узлу 20 АР",ex)||0;
   // (inside: the откос along the girt over the head and the posts at the sides, 180 — where the КМ has that steel there:
   // a post by the side of the window, a girt at its head, up to 1 m off the line of the panels of the sheet (the 3D
   // moves the wall on to the face of its girts — wallLines); where it has none — the ends of the ribbons ОК-5 of rows Б
   // and Л between the columns, ОК-3, ВтА-1 — across the jamb from the inner face out to the frame, as at a door: the fin
   // of 180 stood free in the room; the engineer, 14.11.2026 «ты не перепутал угол», «Так обрамление двери не должно быть»)
   const sx=e=>[num(e.x_mm),num(e.y_mm),num(e.x2_mm??e.x_mm)||num(e.x_mm),num(e.y2_mm??e.y_mm)||num(e.y_mm),num(e.z0_mm),num(e.z1_mm??e.z0_mm)||num(e.z0_mm)];
   const post=u=>steel.some(e=>{const [X1,Y1,X2,Y2,Z0,Z1]=sx(e);if(Math.abs(X1-X2)>30||Math.abs(Y1-Y2)>30)return false;const l=x?Y1:X1,v=x?X1:Y1;return Math.abs(l-line)<=1000&&Math.abs(v-u)<=250&&Math.min(Z0,Z1)<=z+h-200&&Math.max(Z0,Z1)>=z+200});
   const girt=()=>steel.some(e=>{const [X1,Y1,X2,Y2,Z0,Z1]=sx(e);if(x?Math.abs(Y1-Y2)>30||Math.abs(X1-X2)<300:Math.abs(X1-X2)>30||Math.abs(Y1-Y2)<300)return false;if(Math.abs(Z0-Z1)>100)return false;const l=x?Y1:X1,u0=Math.min(x?X1:Y1,x?X2:Y2),u1=Math.max(x?X1:Y1,x?X2:Y2);return Math.abs(l-line)<=1000&&u1>=a+100&&u0<=b-100&&Math.abs((Z0+Z1)/2-(z+h))<=400});
   const dj=Math.max(30,r.t-45),jl="изнутри — по торцу проёма от внутренней грани до рамы (у проёма нет стойки, ригеля)";
   const ins=(P,Q,lg,steelHere,w,node)=>add("reveal",ral,P,Q,steelHere?[[...inn,180],[...lg,55]]:[[...n,dj],[...lg,55]],w+" окна "+o.mark+(steelHere?" изнутри — по узлу "+node+" АР, по стойке и ригелю":" "+jl),{...ex,inner:true,...(steelHere?{}:{jamb:true})})||0;
   reveal+=ins(in2(a,z),in2(a,z+h),la,post(a),"Откос",22)+ins(in2(b,z),in2(b,z+h),al,post(b),"Откос",22)+ins(in2(a,z+h),in2(b,z+h),[0,0,1],girt(),"Верхний откос",21);continue}
  reveal+=(add("reveal",ral,at(a,z),at(a,z+h),[[...inn,r.t],[...al.map(v=>-v),60]],"Откос "+what+" "+o.mark+" — по проёму в раскладке АР",{opening:o.mark})||0)+
   (add("reveal",ral,at(b,z),at(b,z+h),[[...inn,r.t],[...al,60]],"Откос "+what+" "+o.mark+" — по проёму в раскладке АР",{opening:o.mark})||0)+
   (add("reveal",ral,at(a,z+h),at(b,z+h),[[...inn,r.t],[0,0,1,60]],"Верхний откос "+what+" "+o.mark+" — по проёму в раскладке АР",{opening:o.mark})||0);
  if(o.type_key==="window")sills+=add("sill",ral,at(a,z),at(b,z),[[...inn,r.t],[...n,60]],"Отлив под окном "+o.mark+" — по проёму в раскладке АР",{opening:o.mark})||0}
 // Roofs: the ridge where two slopes meet at their high ends, the free long edges of a field.
 const roofs=placements.filter(p=>p.type_key==="sandwich_roof").map(p=>{const S=[num(p.x_mm),num(p.y_mm),num(p.z0_mm)],E=[num(p.x2_mm),num(p.y2_mm),num(p.z1_mm)];
  const [H,L]=E[2]>=S[2]?[E,S]:[S,E],hl=Math.hypot(L[0]-H[0],L[1]-H[1])||1,d=[(L[0]-H[0])/hl,(L[1]-H[1])/hl];
  return{p,H,L,d,u:[-d[1],d[0]],dz:(L[2]-H[2])/hl,w:num(p.layout?.width_mm)||num(p.diameter_mm)||1000,t:num(p.layout?.thickness_mm)||150,ral:p.layout?.ral||""}});
 // (the edges of the roofs where the plan of the roof writes a wall over the roof — roofEdges of arScheme)
 // (only an edge with a wall of the plan by it, brick or concrete, at least half its length: an edge at walls of panels is
 // read by the panels themselves — walls above)
 const stoneWalls=placements.filter(p=>p.fitting_type==="partition"&&p.layout?.partition).map(p=>{const x=Math.abs(num(p.y_mm)-num(p.y2_mm))<1;return{x,line:num(x?p.y_mm:p.x_mm),t:Math.max(80,num(p.layout.partition.thickness_mm)),a:Math.min(num(x?p.x_mm:p.y_mm),num(x?p.x2_mm:p.y2_mm)),b:Math.max(num(x?p.x_mm:p.y_mm),num(x?p.x2_mm:p.y2_mm))}});
 const stoneBy=e=>{const s=Math.sign(e.line-e.mid)||1,l=stoneWalls.filter(w=>w.x===e.x&&(w.line-e.line)*s>-w.t/2&&Math.abs(w.line-e.line)<=700&&Math.min(w.b,e.b_)-Math.max(w.a,e.a)>500);
  return l.some(w=>Math.min(w.b,e.b_)-Math.max(w.a,e.a)>=.5*(e.b_-e.a))||l.reduce((t,w)=>t+Math.min(w.b,e.b_)-Math.max(w.a,e.a),0)>=.8*(e.b_-e.a)?l:[]};
 const labelled=(x,line,a,b)=>over.list.find(e=>e.x===x&&stoneBy(e).length&&Math.abs(e.line-line)<=200&&Math.min(b,e.b_)-Math.max(a,e.a)>=.5*(b-a));
 const stoneOf=k=>spec.filter(t=>t.unit==="шт"&&NN.some(n=>n.pos.includes(t.pos)&&has(n,"concrete")&&(k==="cap"?n.pos.includes(over.parapet?.pos):has(n,"roof")&&none(n,"wall","eave"))&&trimKind(t.name)===(k==="cap"?"cap":"sill")));
 // (a trim at a concrete wall: its positions and sketch — of the nodes of the concrete walls)
 const stone=(k,extra)=>{const p=out[out.length-1],l=stoneOf(k);if(!l.length)return;const n=NN.filter(n=>n.pos.includes(l[0].pos)&&has(n,"concrete"))[0],sk=sketches.get(String(l[0].pos));
  p.notes=[p.notes[0],"По узлу "+n.node+" АР"+(n.sheet?", лист "+n.sheet:"")+" — "+l.map(t=>"поз. "+t.pos+(t.name?" «"+t.name.replace(/\s+из\s+оцинкован\S*\s+кровельн\S*\s+стали\s*\.?/u,"")+"»":"")+" "+t.count+" шт. по "+R((t.length_mm||2000)/1000)+" м").join(", "),
   ...(sk?["Эскиз поз. "+sk.pos+" (лист "+sk.sheet+"): полки "+sk.legs_mm.join(" / ")+" мм, развёртка "+sk.developed_mm+" мм"]:[]),...p.notes.filter(t=>/^Кусками/.test(t))];
  p.layout.positions=l.map(t=>t.pos);const wr=walls.find(w=>w.ral)?.ral;if(wr)p.layout.ral=wr;if(sk)p.layout.shape={pos:sk.pos,legs_mm:sk.legs_mm,bends_deg:sk.bends_deg,developed_mm:sk.developed_mm};Object.assign(p.layout,extra||{})};
 // The trims of the concrete walls clad with a profiled sheet — the annex 01–01/1 of ИР-71535, АР ч.2 л.25, 26 (the
 // engineer, 24.12.2026 «км и ар добей тогда»; they were in the specification and not in the scheme): by their nodes,
 // the positions of a node taken by the name and what stands at it
 // (as written at the node — `nodes`: NN ties two positions of one count, поз. 10 and 11 are of two nodes).
 //  узел 8 — поз. 10, an outer corner of the cladding; узел 15 — поз. 11, the cladding against another wall;
 //  узлы 9, 10 — поз. 12 over the gate, поз. 13 up its sides; узел 11 — поз. 15, the drip under the cladding;
 //  узел 16 — поз. 22 over the joint of the concrete and the panels on it, поз. 23 under it at the roof; узел 17 —
 //  поз. 24, the roof along the wall; узел 19 — поз. 27, the eave; узлы 12, 13 — поз. 17, 18 up the sides and поз. 19
 //  over a swing gate or a door in one wall with it.
 // A leg of seven numbers — [dx, dy, dz, mm, ox, oy, oz] — starts off the line of the trim: a bent sheet leaf by leaf.
 // layout.follow — the wall the trim lies on (its normal): the 3D moves it with that wall only; layout.follow_end — the
 // end of the trim comes up to a wall of that normal.
 const tidyName=t=>"поз. "+t.pos+(t.name?" «"+t.name.replace(/\s+из\s+оцинкован\S*\s+кровельн\S*\s+стали\s*\.?/u,"")+"»":"");
 const byNode=(kinds,ok,bad,legs)=>spec.filter(t=>t.unit==="шт"&&kinds.includes(trimKind(t.name))&&nodes.some(n=>n.pos.includes(t.pos)&&ok(n))&&!(bad&&nodes.some(n=>n.pos.includes(t.pos)&&bad(n)))&&(!legs||legs((sketches.get(String(t.pos))||{}).legs_mm||[])));
 // (at: the node of that very place, where one position stands in several; depth: the shelf as deep as the place — a sketch
 // read with another one is not named)
 const setPos=(p,l,note,name,{at,depth,...extra}={})=>{const t=l[0],n=at&&(nodes.find(n=>n.node===at)||{node:at})||nodes.find(n=>n.pos.includes(t.pos)),s0=sketches.get(String(t.pos)),sk=s0&&depth&&Math.abs(Math.max(...s0.legs_mm)-depth)>60?null:s0,pc=num(t.length_mm)||2000,lng=p.layout.length_mm,wr=walls.find(w=>w.ral)?.ral;
  if(name)p.name=name;p.layout.positions=l.map(t=>t.pos);p.layout.piece_mm=pc;if(wr)p.layout.ral=wr;
  p.notes=[note||p.notes[0],(n?"По узлу "+n.node+" АР"+(n.sheet?", лист "+n.sheet:""):"По спецификации АР")+" — "+l.map(t=>tidyName(t)+" "+t.count+" шт. по "+R(pc/1000)+" м").join(", "),
   ...(sk?["Эскиз поз. "+sk.pos+" (лист "+sk.sheet+"): полки "+sk.legs_mm.join(" / ")+" мм, развёртка "+sk.developed_mm+" мм"]:[]),...(lng>pc?["Кусками по "+R(pc)+" мм с нахлёстом 100 мм — "+Math.ceil((lng-100)/(pc-100))+" шт."]:[])];
  Object.assign(p.layout,extra);return p};
 function stoneTrims(){let total=0;if(!over.parapet||!stoneSides.length)return 0;
  const sx=stoneSides.find(q=>q.e.x),sy=stoneSides.find(q=>!q.e.x);if(!sx||!sy)return 0;
  const box={x0:sx.e.a,x1:sx.e.b_,y0:sy.e.a,y1:sy.e.b_},zp=over.parapet.mm,foot=-80,top=zp-130;
  // (the shelves of a sketch without the hems of 5…15 mm at its edges — поз. 10 «150, 150, 10», ИР-71535 АР ч.2 л.25)
  const shelves=l=>(l||[]).map(num).filter(v=>v>15);
  const only=(...c)=>n=>has(n,...c)&&n.ctx.length===c.length,eq=q=>{const l=shelves(q);return l.length===2&&l[0]===l[1]};
  const P={out:byNode(["corner"],only("concrete"),n=>n.ctx.length>1,eq),in:byNode(["corner"],only("concrete","existing"),null,eq),drip:byNode(["sill"],only("concrete"),n=>n.ctx.length>1),
   gate:byNode(["corner"],only("concrete"),n=>n.ctx.length>1,l=>!eq(l)),joint:spec.filter(t=>t.unit==="шт"&&/нащельник/iu.test(t.name||"")&&nodes.some(n=>n.pos.includes(t.pos)&&only("concrete","roof","wall")(n))),
   under:byNode(["sill"],only("concrete","roof","wall")),eave:byNode(["joint"],n=>has(n,"concrete","eave"))};
  const put=(l,type,name,a,b,legs,note,extra)=>{if(!l.length)return;const n0=out.length,k=add("stone","",a,b,legs,note);if(out.length===n0)return;total+=k;const p=setPos(out[out.length-1],l,note,name,extra);p.type_key=type;p.layout.sketch_pos=l[0].pos;return p};
  // the outer faces of the cladding: at the two parapets, and at the eave of the roof by the walls of the plan there
  const fx=sx.o,sX=sx.s,fy=sy.o,sY=sy.s,near=fy>(box.x0+box.x1)/2?box.x0:box.x1,sE=-sY;
  const ew=stoneWalls.filter(w=>!w.x&&Math.abs(w.line-near)<=700&&Math.min(w.b,box.y1)-Math.max(w.a,box.y0)>=.5*(box.y1-box.y0));
  const fe=ew.length?(sE<0?Math.min(...ew.map(w=>w.line-w.t/2)):Math.max(...ew.map(w=>w.line+w.t/2))):null;
  const up=[0,0,1],cx=v=>[v,0,0],cy=v=>[0,v,0];
  // the outer corners
  put(P.out,"trim_corner","Угловой элемент",[fy+2*sY,fx+2*sX,foot],[fy+2*sY,fx+2*sX,top],[[...cx(-sY),150],[...cy(-sX),150]],"Наружный угол облицовки железобетонных стен профлистом");
  if(fe!=null)put(P.out,"trim_corner","Угловой элемент",[fe+2*sE,fx+2*sX,foot],[fe+2*sE,fx+2*sX,top],[[...cx(-sE),150],[...cy(-sX),150]],"Наружный угол облицовки железобетонных стен профлистом");
  // the wall of panels of the main building the cladding runs up to, and the existing building
  const pw=runs.find(q=>q.x&&q.side===sX&&Math.min(...q.panels.map(w=>w.z0))<1000&&q.line>box.y0&&q.line<box.y1&&(sY>0?q.b>fy+1000&&q.a<fy:q.a<fy-1000&&q.b>fy));
  const yb=pw?face(pw):null;
  if(yb!=null)put(P.in,"trim_corner","Угловой элемент примыкания",[fy+2*sY,yb,foot],[fy+2*sY,yb,top],[[...cy(sX),150],[...cx(sY),150]],"Облицовка железобетонной стены у стены из сэндвич-панелей",{follow:[0,1]});
  const eb=placements.filter(p=>p.type_key==="existing_building"&&p.layout?.building?.along==="x").map(p=>{const c=p.layout.building.across.map(num),w=p.layout.building.parts.flatMap(q=>[num(q.a0),num(q.a1)]);return{y:sX<0?Math.min(...c):Math.max(...c),a:Math.min(...w),b:Math.max(...w)}}).find(q=>fe!=null&&q.a<fe&&q.b>fe-3000&&Math.abs(q.y-(sX<0?box.y1:box.y0))<=1500);
  const low=roofs.filter(r=>r.p.mark&&r.L[0]>=box.x0-50&&r.L[0]<=box.x1+50&&r.L[1]>=box.y0-50&&r.L[1]<=box.y1+50&&Math.abs(r.L[0]-near)<=50);
  const zl=low.length?Math.min(...low.map(r=>r.L[2])):null,ye=sX<0?box.y1-26:box.y0+26;
  if(fe!=null&&eb&&zl!=null)put(P.in,"trim_corner","Угловой элемент примыкания",[fe+2*sE,ye-2*-sX,foot],[fe+2*sE,ye-2*-sX,zl-60],[[...cy(sX),150],[...cx(sE),150]],"Облицовка железобетонной стены у существующего здания");
  // the gate of the plan in the clad wall: its head and sides
  const g=placements.find(p=>p.type_key==="gate"&&p.layout?.plan&&Math.abs(num(p.y_mm)-num(p.y2_mm))<1&&Math.abs(num(p.y_mm)-fx)<=700&&num(p.x_mm)>box.x0&&num(p.x2_mm)<box.x1);
  const g0=g?Math.min(num(g.x_mm),num(g.x2_mm)):0,g1=g?Math.max(num(g.x_mm),num(g.x2_mm)):0,Z=P.gate.filter(t=>shelves(sketches.get(t.pos)?.legs_mm).length===3),J=P.gate.filter(t=>shelves(sketches.get(t.pos)?.legs_mm).length===2);
  if(g){const d=Math.max(40,Math.abs(fx-num(g.y_mm))-num(g.layout.thickness_mm)/2-4),zh=num(g.z0_mm)+4000-2,y=fx+2*sX,k=" (на чертеже 170 — до коробки ворот)";
   put(Z,"trim_opening","Угловой элемент над воротами",[g0,y,zh],[g1,y,zh],[[...up,170],[...cy(-sX),d],[0,0,-1,100,0,-sX*d,0]],"Верх проёма ворот "+g.mark+" в облицованной стене"+(d<165?k:""));
   for(const [x,o] of [[g0,-1],[g1,1]])put(J,"trim_opening","Угловой элемент у ворот",[x,y,foot],[x,y,zh],[[...cx(o),150],[...cy(-sX),d]],"Бок проёма ворот "+g.mark+" в облицованной стене, на костылях из полосы 40×60×80 через 500 мм",{at:"10"});
   // (узел 10, поз. 14 «Костыль … полоса 40х60х80, шаг 500 мм, крепить к стене дюбелями»: the long shelf on the outer face
   // of the concrete under the insulation, the short one out behind the angle of the jamb — one record at a side, its strips
   // in layout.strips [first, step, width] from its foot, drawn one by one by the 3D)
   // (the face of the concrete — of the wall of the plan at the gate that stands in from the cladding; the plan has the wall
   // and its insulation as two walls one in the other)
   const K=spec.filter(t=>t.unit==="шт"&&/костыл/iu.test(t.name||"")),kl=K.length?(sketches.get(String(K[0].pos))?.legs_mm||[]).map(num).filter(v=>v>0).sort((q,w)=>q-w):[];
   const cf=stoneWalls.filter(w=>w.x&&Math.abs(w.line-num(g.y_mm))<=300&&w.a<g0+300&&w.b>g1-300).map(w=>w.line+sX*w.t/2).filter(y=>(fx-y)*sX>40&&(fx-y)*sX<400).sort((q,w)=>(w-q)*sX)[0];
   if(K.length&&J.length&&cf!=null){const [k0,k1]=kl.length===2?kl:[60,80],yk=cf+2*sX,zk=foot+180;
    for(const [x,o] of [[g0,-1],[g1,1]]){const p=put(K,"trim_opening","Костыли у ворот",[x+2*o,yk,zk],[x+2*o,yk,zk+Math.floor((zh-60-zk)/500)*500+40],[[...cx(o),k1],[...cy(sX),k0]],"Костыли из оцинкованной полосы 40×"+k0+"×"+k1+" мм через 500 мм — на железобетонной стене дюбелями, на них уголок у ворот "+g.mark,{at:"10",strips:[0,500,40]});
     if(p){delete p.layout.ral;delete p.layout.shape;delete p.layout.piece_mm;const n=Math.floor((p.layout.length_mm-40)/500)+1;p.notes=p.notes.filter(q=>!/^Кусками по/.test(q)&&!(kl.length<2&&/^Эскиз/.test(q))).map(q=>q.replace(/ \d+ шт\. по [\d,.]+ м$/,""));p.notes.push("Костылей — "+n+" шт.")}}}}
  // the drip under the cladding, round its free sides
  const dl=(n)=>{const v=(h,z)=>n[0]?[h*n[0],0,z]:[0,h*n[1],z];return[[...v(58,-15),60],[...v(3,-10),11,...v(58,-15)]]},drip=(a,b,n,e)=>put(P.drip,"trim_plinth","Отлив под облицовкой",a,b,dl(n),"Низ облицовки профлистом над отмосткой",e);
  const xa=Math.min(fy,fe??box.x0),xb=Math.max(fy,fe??box.x0),yd=fx-46*sX;
  for(const [a,b] of g?[[xa,g0],[g1,xb]]:[[xa,xb]])drip([a,yd,foot-2],[b,yd,foot-2],[0,sX]);
  if(yb!=null)drip([fy-46*sY,fx,foot-2],[fy-46*sY,yb,foot-2],[sY,0],{follow_end:[0,1]});
  if(fe!=null)drip([fe-46*sE,fx,foot-2],[fe-46*sE,ye,foot-2],[sE,0]);
  // the panels standing on the concrete over the roof: the joint on their outer face
  const on=runs.map(q=>{const l=q.panels.filter(w=>w.z0>zp-600&&w.z0<zp+300);return l.length?{x:q.x,line:q.line,side:q.side,t:q.t,panels:l,a:Math.min(...l.map(w=>w.a)),b:Math.max(...l.map(w=>w.b))}:null}).filter(q=>q&&(q.x?q.line>box.y0-1500&&q.line<box.y1+1500&&Math.min(q.b,box.x1)-Math.max(q.a,box.x0)>1000:q.line>box.x0-1500&&q.line<box.x1+1500&&Math.min(q.b,box.y1)-Math.max(q.a,box.y0)>1000));
  for(const q of on){const f=face(q),c=on.find(w=>w.x!==q.x&&Math.min(Math.abs(w.line-q.a),Math.abs(w.line-q.b))<=1300),z=Math.min(...q.panels.map(w=>w.z0))-100;
   let a=q.a,b=q.b,fe2;if(c){const e=face(c);if(Math.abs(c.line-q.b)<=Math.abs(c.line-q.a)){b=e;fe2=1}else{a=e;fe2=0}}
   if(fe2!==0)a+=70;else b-=70;if(!q.x&&c==null)b=Math.min(b,box.y1);
   const A=fe2===0?b:a,B=fe2===0?a:b;
   put(P.joint,"trim_joint","Нащельник стыка панелей и железобетонной стены",q.x?[A,f,z]:[f,A,z],q.x?[B,f,z]:[f,B,z],[[...up,200]],"Стык сэндвич-панелей и облицовки железобетонной стены под ними",{follow:q.x?[0,1]:[1,0],...(c?{follow_end:q.x?[1,0]:[0,1]}:{})});
   // (the concrete of the plan under those panels — the wall the joint is on — goes up to their foot: row В of the annex
   // 01–03, 303 mm, was the conditional 3 m, the brackets of the water pipes of КМ2 л.18 nodes 2, 3 hung over it)
   const foot=Math.min(...q.panels.map(w=>w.z0));
   for(const w of placements){if(w.fitting_type!=="partition"||!w.layout?.partition)continue;const wx=Math.abs(num(w.y_mm)-num(w.y2_mm))<1;if(wx!==q.x||Math.abs(num(wx?w.y_mm:w.x_mm)-q.line)>900)continue;
    const u=[num(wx?w.x_mm:w.y_mm),num(wx?w.x2_mm:w.y2_mm)].sort((m,n)=>m-n),z0=num(w.z0_mm);if(Math.min(u[1],q.b)-Math.max(u[0],q.a)<.9*(u[1]-u[0]))continue;
    if(z0+num(w.diameter_mm)<foot)w.diameter_mm=Math.round(foot-z0)}}
  // the roof against those walls: under the panels standing near its edge — узел 16, elsewhere — узел 17
  for(const p of out){if(p.layout.trim!=="abutment")continue;const x=Math.abs(num(p.y_mm)-num(p.y2_mm))<1,l=x?num(p.y_mm):num(p.x_mm),m=[(num(p.x_mm)+num(p.x2_mm))/2,(num(p.y_mm)+num(p.y2_mm))/2];
   if(m[0]<box.x0-50||m[0]>box.x1+50||m[1]<box.y0-50||m[1]>box.y1+50)continue;
   const h=on.some(q=>q.x===x&&Math.abs(face(q)-l)<=700),L=h?P.under:stoneOf("abut");if(!L.length)continue;const sk=sketches.get(String(L[0].pos));
   setPos(p,L,"Примыкание кровли к железобетонной стене"+(h?" под сэндвич-панелями":""),"",sk?{shape:{pos:sk.pos,legs_mm:sk.legs_mm,bends_deg:sk.bends_deg,developed_mm:sk.developed_mm}}:{})}
  // the eave
  if(low.length){const r=low[0],s=Math.hypot(1,r.dz),u=[-r.dz/s*sE,0,1/s],w=[sE/s,0,r.dz/s],T=r.t,x=near+3*sE;
   put(P.eave,"trim_eaves","Стыковочный элемент карниза",[x,box.y0+2,zl],[x,box.y1-27,zl],[[u[0],0,u[2],T],[...w,70,u[0]*T,0,u[2]*T],[-w[0],0,-w[2],14]],"Карниз кровли на железобетонной стене")}
  return total}
 // A swing gate and a door in one wall with it (узлы 12, 13): the reveals of the plan by the positions of those nodes.
 function swingReveals(){const jam=byNode(["corner"],n=>has(n,"gate","concrete")&&none(n,"wall")),sh=jam[0]?.sheet;if(!jam.length)return;
  const q=spec.filter(t=>t.unit==="шт"&&t.sheet===sh&&trimKind(t.name)==="corner"&&!jam.includes(t)&&!nodes.some(n=>n.pos.includes(t.pos))),lg=t=>sketches.get(String(t.pos))?.legs_mm||[];
  const head=q.find(t=>Math.max(...lg(t),0)>=200),side=q.find(t=>lg(t).length&&Math.max(...lg(t))<100);if(!head||!side)return;
  const sw=placements.filter(p=>p.type_key==="gate"&&p.layout?.gate==="swing"&&!p.layout.plan);
  for(const g of sw){const x=Math.abs(num(g.y_mm)-num(g.y2_mm))<1,l=num(x?g.y_mm:g.x_mm),o=g.layout.outside||[0,-1],th=num(g.layout.thickness_mm)||120;
   for(const d of placements.filter(p=>(p===g||p.type_key==="door"&&!p.layout?.plan)&&Math.abs(num(p.y_mm)-num(p.y2_mm))<1===x&&Math.abs(num(x?p.y_mm:p.x_mm)-l)<=5)){
    const a=Math.min(num(x?d.x_mm:d.y_mm),num(x?d.x2_mm:d.y2_mm)),b=Math.max(num(x?d.x_mm:d.y_mm),num(x?d.x2_mm:d.y2_mm)),z0=num(d.z0_mm),z1=z0+num(d.diameter_mm);
    const mine=out.filter(p=>p.layout.trim==="reveal"&&p.opening===d.mark&&(x?Math.min(num(p.x_mm),num(p.x2_mm))>=a-20&&Math.max(num(p.x_mm),num(p.x2_mm))<=b+20:Math.min(num(p.y_mm),num(p.y2_mm))>=a-20&&Math.max(num(p.y_mm),num(p.y2_mm))<=b+20)&&Math.abs(num(x?p.y_mm:p.x_mm)-l)<=th);if(!mine.length)continue;
    const n=[-o[0],-o[1]],sg=x?n[1]:n[0],v=(u,w,z=0)=>x?[u,w*sg,z]:[w*sg,u,z];
    const f=l-sg*(th/2+2),pt=(u,z,w=0)=>x?[u,f+sg*w,z]:[f+sg*w,u,z];for(const p of mine)out.splice(out.indexOf(p),1);
    const zt=Math.max(...mine.map(p=>num(p.z1_mm)));
    const mk=(t,A,B,legs,note,name)=>{const n0=out.length;add("reveal","",A,B,legs,note,{opening:d.mark});if(out.length===n0)return;const p=setPos(out[out.length-1],[t],note,name);delete p.layout.shape;p.layout.sketch_pos=t.pos;if(!nodes.some(n=>n.pos.includes(t.pos))){const nn=nodes.find(n=>n.pos.includes(jam[0].pos));p.notes[1]="По узл"+(t===head?"у 13":"у "+nn.node)+" АР — "+tidyName(t)+" "+t.count+" шт. по 2 м"}};
    const what=d.type_key==="gate"?"ворот ":"двери ";
    mk(head,pt(a,zt),pt(b,zt),[[...v(0,1),th+4],[0,0,1,55],[...v(0,1),160,...v(0,th+4)],[0,0,1,40,...v(0,th+164)]],"Верх проёма "+what+d.mark+" — под панелью и ригелем","Угловой элемент над проёмом");
    for(const [u,k] of [[a,-1],[b,1]]){
     mk(side,pt(u,z0),pt(u,zt),[[...v(0,1),52],[...v(k,0),60]],"Бок проёма "+what+d.mark+" — наружный угол панели","Угловой элемент у проёма");
     mk(jam[0],pt(u-k*50,z0,th+4),pt(u-k*50,zt,th+4),[[...v(k,0),50],[...v(0,-1),43,...v(k*50,0)],[...v(0,1),370],[...v(k,0),110,...v(0,370)]],"Бок проёма "+what+d.mark+" — по утеплителю железобетонной стены за стойкой","Угловой элемент у проёма")}}}}
 // The windows and the doors of the ground floor in the outer walls of panels — узлы 1, 2, 3 АР ч.2 л.14 («Узел 2» at the
 // window ОК-2 of the section, «По узлу 3» at the doors Д-3 of the plan ч.1 л.10): behind the panels 120 an air gap of 90,
 // foam of 60 and a concrete wall of 200 up to +2,000, the block on the concrete — 270 mm in from the face of the panels.
 // The sides and the head of the opening lined from the block to that face by поз. 4 (30 / 20 / 40 on the face, a shelf of
 // 280, 30 on the block), under a window поз. 1 (a shelf of 280, 120 down the face, 30 up behind the block). Not the откосы
 // of узлы 20–22: those are of the openings in the panels alone. Which openings — by the nodes: an отлив at a window or a
 // door block with concrete, of a wide shelf; the door blocks of a swing gate have their own (swingReveals).
 // The wall itself behind the panels of the outer walls standing from the floor (layout.backing, drawn by backWalls of the
 // 3D): the plan ч.1 л.10 — the same layers along the outer walls, 470 over all, «Железобетонная стена до отм. +2,000, см.
 // КЖ-28…36». Along the panels only: at a gate or a door there is none.
 const BLOCK_IN=270,BACKING={gap_mm:90,insulation_mm:60,concrete_mm:200,top_mm:2000};let liningLen=0;
 function backing(){
  // (an outer wall: outside of it no other wall of the same side stands on the floor — the partitions of the plan between
  // two rooms are panels 120 alone, no concrete behind them)
  const low=w=>num(w.p.z0_mm)<1000&&num(w.p.z0_mm)>-600,rooms=(r,m)=>runs.some(q=>q!==r&&q.x===r.x&&q.side===r.side&&(q.line-r.line)*r.side>500&&q.a<=m&&q.b>=m&&q.panels.some(low));
  for(const r of runs){if(!r.side||r.panels.some(w=>w.p.partition))continue;
   for(const w of r.panels)if(low(w)&&!w.p.layout?.bumper&&w.p.layout?.panel==="wall"&&!rooms(r,(w.a+w.b)/2))w.p.layout={...w.p.layout,backing:{...BACKING,outside:r.x?[0,r.side]:[r.side,0]}}}}
 function blockReveals(){const wide=t=>Math.max(...((sketches.get(String(t.pos))||{}).legs_mm||[0]))>=250,at=(t,ok)=>nodes.some(n=>n.pos.includes(t.pos)&&ok(n));
  const L=spec.filter(t=>t.unit==="шт"&&trimKind(t.name)==="sill"&&wide(t)&&at(t,n=>has(n,"window","concrete")&&none(n,"roof","gate")));
  const side=L.find(t=>at(t,n=>has(n,"window","wall")))||null,sill=L.find(t=>t!==side&&!at(t,n=>has(n,"window","wall")));if(!side)return;backing();
  for(const d of placements.filter(p=>/^(?:window|door)$/.test(p.type_key)&&!p.layout?.plan&&/^(?:ОК|Д)\s*-/u.test(p.mark)&&num(p.z0_mm)<=1000)){
   const x=Math.abs(num(d.y_mm)-num(d.y2_mm))<1,l=num(x?d.y_mm:d.x_mm),a=Math.min(num(x?d.x_mm:d.y_mm),num(x?d.x2_mm:d.y2_mm)),b=Math.max(num(x?d.x_mm:d.y_mm),num(x?d.x2_mm:d.y2_mm)),z0=num(d.z0_mm),z1=z0+num(d.diameter_mm);
   const r=runs.find(r=>r.x===x&&Math.abs(r.line-l)<=5&&a>=r.a-100&&b<=r.b+100);if(!r||r.panels.some(w=>w.p.partition))continue;
   const mine=out.filter(p=>/^(?:reveal|sill)$/.test(p.layout.trim)&&p.opening===d.mark&&Math.abs(num(x?p.y_mm:p.x_mm)-l)<=r.t+10&&Math.min(num(x?p.x_mm:p.y_mm),num(x?p.x2_mm:p.y2_mm))>=a-20&&Math.max(num(x?p.x_mm:p.y_mm),num(x?p.x2_mm:p.y2_mm))<=b+20&&num(p.z0_mm)>=z0-20&&num(p.z0_mm)<=z1+20);
   if(!mine.length||mine.some(p=>p.layout.sketch_pos))continue;for(const p of mine)out.splice(out.indexOf(p),1);
   const f=face(r),v=(u,w,z=0)=>x?[u,-w*r.side,z]:[-w*r.side,u,z],pt=(u,z)=>x?[u,f,z]:[f,u,z],ral=r.panels[0].ral,D=BLOCK_IN+2,what=(d.type_key==="window"?"окна ":"двери ")+d.mark;
   const mk=(t,A,B,legs,note,name)=>{const n0=out.length;const m=add("reveal",ral,A,B,legs,note,{opening:d.mark});if(out.length===n0)return;const p=setPos(out[out.length-1],[t],note,name,{lining_mm:BLOCK_IN,depth:BLOCK_IN,...(t===side?{at:d.type_key==="window"?"2":"3"}:{})});delete p.layout.shape;p.layout.sketch_pos=t.pos;liningLen+=m||0};
   const how=" — от блока до наружной грани панелей, блок в "+BLOCK_IN+" мм от неё (панель, зазор 90, утеплитель 60, железобетонная стена)";
   mk(side,pt(a,z1),pt(b,z1),[[...v(0,1),D],[0,0,1,84],[0,0,-1,30,...v(0,D-1)]],"Верх "+what+how,"Отлив проёма");
   for(const [u,k] of [[a,-1],[b,1]])mk(side,pt(u,z0),pt(u,z1),[[...v(0,1),D],[...v(k,0),84],[...v(-k,0),30,...v(0,D-4)]],"Бок "+what+how,"Отлив проёма");
   if(d.type_key==="window"&&sill)mk(sill,pt(a,z0+1),pt(b,z0+1),[[...v(0,1),D],[0,0,-1,120],[0,0,1,30,...v(0,D-7)]],"Под "+what.replace(/^окна/,"окном")+how,"Отлив окна");
   d.layout={...(d.layout||{}),block_in_mm:BLOCK_IN,outside:x?[0,r.side]:[r.side,0]};
   d.notes=[...(d.notes||[]),"Блок по узл"+(d.type_key==="window"?"ам 1, 2":"у 3")+" АР — в "+BLOCK_IN+" мм от наружной грани панелей"]}}
 const merge=new Map();let ridge=0,gable=0,abut=0,exist=0;
 const keep=(kind,key,dir,from,to,z,legs,ral,note)=>{if(!merge.has(key))merge.set(key,{kind,dir,list:[],z,legs,ral,note});merge.get(key).list.push([from,to])};
 for(let i=0;i<roofs.length;i++){const p=roofs[i];
  for(let j=i+1;j<roofs.length;j++){const q=roofs[j];
   if(p.d[0]*q.d[0]+p.d[1]*q.d[1]>-.9||Math.hypot(p.H[0]-q.H[0],p.H[1]-q.H[1])>500||Math.abs(p.H[2]-q.H[2])>150)continue;
   // (along the ridge one way for all its pairs: u with x ≥ 0; its line at the offset off along the normal n; one ridge
   // by its height too — ИР-71535: the ridge of the annex О1–О3 at +24,210 and the high one at +26,800 on one line «Е»
   // merged into one cap at +26,920 over both, 2,6 m in the air over the annex)
   const C=[(p.H[0]+q.H[0])/2,(p.H[1]+q.H[1])/2],z=Math.max(p.H[2],q.H[2])+Math.max(p.t,q.t),u=p.u[0]<-1e-6||Math.abs(p.u[0])<=1e-6&&p.u[1]<0?[-p.u[0],-p.u[1]]:p.u,n=[-u[1],u[0]];
   const along=C[0]*u[0]+C[1]*u[1],off=C[0]*n[0]+C[1]*n[1],key="r"+R(Math.atan2(u[1],u[0])*100)+":"+R(off/100)+":"+R(z/200);
   keep("ridge",key,u,along-p.w/2,along+p.w/2,z,[[p.d[0],p.d[1],p.dz,250],[q.d[0],q.d[1],q.dz,250]],p.ral||q.ral,"Конёк двух скатов — по раскладкам кровельных панелей АР");merge.get(key).off=off}
  // (the long edges of a panel with no panel beside it: the end of the roof — or a wall rising over it there)
  for(const s of [1,-1]){
   const mid=[(p.H[0]+p.L[0])/2,(p.H[1]+p.L[1])/2];
   const beside=roofs.some(q=>q!==p&&p.d[0]*q.d[0]+p.d[1]*q.d[1]>.98&&(()=>{const qm=[(q.H[0]+q.L[0])/2,(q.H[1]+q.L[1])/2],o=(qm[0]-mid[0])*p.u[0]+(qm[1]-mid[1])*p.u[1],a=(qm[0]-mid[0])*p.d[0]+(qm[1]-mid[1])*p.d[1];
    // (one roof by its height too: the annex О1–О3 beside the high roof at О3 is 2,5 m lower — a step, not a neighbour)
    return o*s>0&&Math.abs(Math.abs(o)-(p.w+q.w)/2)<=150&&Math.abs(a)<Math.hypot(p.L[0]-p.H[0],p.L[1]-p.H[1])&&Math.abs((q.H[2]+q.L[2])/2-(p.H[2]+p.L[2])/2)<=600})());
   if(beside)continue;
   const e=[mid[0]+p.u[0]*s*p.w/2,mid[1]+p.u[1]*s*p.w/2],hl=Math.hypot(p.L[0]-p.H[0],p.L[1]-p.H[1]);
   // a wall along the edge rising over the roof there: the roof abuts it
   const zm=(p.H[2]+p.L[2])/2+p.t,wall=[...walls,...EW].find(w=>{const along=w.x?[1,0]:[0,1];if(Math.abs(along[0]*p.d[0]+along[1]*p.d[1])<.98)return false;
    const off=w.x?e[1]:e[0];if(Math.abs(w.line-off)>w.t/2+1300)return false;const u=w.x?e[0]:e[1];const top=Array.isArray(w.p?.layout?.top)?Math.max(...w.p.layout.top.map(num)):w.z1;if(!(w.a<=u+hl/2&&w.b>=u-hl/2))return false;
    // (the roof's own height at the panel of the wall, not its middle: the gable of the high roof under its slope is no wall over it)
    const mid=Math.max(w.a,Math.min(w.b,u)),hc=w.x?p.H[0]:p.H[1],da=w.x?p.d[0]:p.d[1],at=Math.max(0,Math.min(hl,(((w.a+w.b)/2)-hc)*da)),zr=p.H[2]+p.dz*at+p.t;
    return mid!=null&&top>zr+200&&w.z0<zr+800});
   // (a wall over the roof only from its top up — the step at О3 over the annex: its panels stand on the roof)
   const lx=Math.abs(p.d[0])>.98,lab=!wall&&(lx||Math.abs(p.d[1])>.98)&&labelled(lx,lx?e[1]:e[0],(lx?e[0]:e[1])-hl/2,(lx?e[0]:e[1])+hl/2);
   const off=e[0]*p.u[0]+e[1]*p.u[1],kind=lab?"abutment":wall?(wall.existing&&POS.existing.length?"existing":"abutment"):"gable",key=kind+R(Math.atan2(Math.abs(p.d[1]),Math.abs(p.d[0]))*100)+":"+R(off/50)+":"+s;
   const legs=wall||lab?[[0,0,1,150],[-p.u[0]*s,-p.u[1]*s,0,120]]:[[0,0,-1,150],[-p.u[0]*s,-p.u[1]*s,0,120]];
   const a0=p.H[0]*p.d[0]+p.H[1]*p.d[1],a1=p.L[0]*p.d[0]+p.L[1]*p.d[1];
   keep(kind,key,p.d,Math.min(a0,a1),Math.max(a0,a1),null,legs,p.ral,kind==="existing"?"Край кровли у стены существующего здания — по раскладкам АР":lab?"Край кровли у железобетонной стены выше неё — «Линия примыкания стены выше кровли», лист "+lab.sheet:wall?"Край кровли у стены, поднимающейся над ней — по раскладкам панелей АР":"Свободный край кровли — по раскладке кровельных панелей АР");
   const m=merge.get(key);if(lab)m.lab=lab;(m.ends||(m.ends=[])).push({p,s,e,off})}}
 for(const m of merge.values()){m.list.sort((a,b)=>a[0]-b[0]);const segs=[];for(const [a,b] of m.list){const l=segs.at(-1);if(l&&a-l[1]<=100)l[1]=Math.max(l[1],b);else segs.push([a,b])}
  for(const [a,b] of segs){
   if(m.kind==="ridge"){const u=m.dir,c=[-u[1]*m.off,u[0]*m.off];
    ridge+=add("ridge",m.ral,[c[0]+u[0]*a,c[1]+u[1]*a,m.z],[c[0]+u[0]*b,c[1]+u[1]*b,m.z],m.legs,m.note)||0}
   else{const pe=m.ends.filter(x=>{const a0=x.p.H[0]*x.p.d[0]+x.p.H[1]*x.p.d[1],a1=x.p.L[0]*x.p.d[0]+x.p.L[1]*x.p.d[1];return Math.min(a0,a1)>=a-1&&Math.max(a0,a1)<=b+1});
    for(const x of pe){const p=x.p,lift=p.t+2,A=[p.H[0]+p.u[0]*x.s*p.w/2,p.H[1]+p.u[1]*x.s*p.w/2,p.H[2]+lift],B=[p.L[0]+p.u[0]*x.s*p.w/2,p.L[1]+p.u[1]*x.s*p.w/2,p.L[2]+lift];
     const l=add(m.kind,m.ral,A,B,m.legs,m.note)||0;if(l&&m.lab)stone("abutment");if(m.kind==="gable")gable+=l;else if(m.kind==="existing")exist+=l;else abut+=l}}}}
 // (the 2D extras of the walls and roofs: where a point of the plan lies on a roof and how high its top is there)
 const roofAt=(x,y,pad)=>{let z=null;for(const r of roofs){const v=[x-r.H[0],y-r.H[1]],a=v[0]*r.d[0]+v[1]*r.d[1],o=v[0]*r.u[0]+v[1]*r.u[1],hl=Math.hypot(r.L[0]-r.H[0],r.L[1]-r.H[1]);
  if(a<-pad||a>hl+pad||Math.abs(o)>r.w/2+pad)continue;const zz=r.H[2]+r.dz*Math.max(0,Math.min(hl,a))+r.t;if(z==null||zz>z)z=zz}return z};
 const flat=w=>!w.p.layout?.top&&!w.p.layout?.cut;
 // Tiers: a panel standing on the top of another in the same column — a нащельник along the joint on the outer face.
 let tier=0;
 if(POS.tier.length){const segs=new Map();
  for(const w of walls){if(!flat(w))continue;const up=walls.find(q=>q!==w&&q.x===w.x&&q.side===w.side&&Math.abs(q.line-w.line)<=30&&Math.abs(q.z0-w.z1)<=80&&Math.min(q.b,w.b)-Math.max(q.a,w.a)>=.5*Math.min(q.b-q.a,w.b-w.a));if(!up)continue;
   const k=(w.x?"x":"y")+R(w.line/20)+":"+w.side+":"+R(w.z1/40);if(!segs.has(k))segs.set(k,{w,z:w.z1,list:[]});segs.get(k).list.push([Math.max(w.a,up.a),Math.min(w.b,up.b)])}
  for(const g of segs.values()){g.list.sort((p,q)=>p[0]-q[0]);const m=[];for(const [a,b] of g.list){const l=m.at(-1);if(l&&a-l[1]<=80)l[1]=Math.max(l[1],b);else m.push([a,b])}
   const w=g.w,f=w.line+w.side*(w.t/2+2),n=w.x?[0,w.side,0]:[w.side,0,0];
   for(const [a,b] of m)tier+=add("tier",w.ral,w.x?[a,f,g.z]:[f,a,g.z],w.x?[b,f,g.z]:[f,b,g.z],[[0,0,1,140],[...n,30]],"Стык ярусов стеновых панелей на "+R(g.z)+" — по раскладке АР")||0}}
 // Eaves and roof ends: the low end of a roof over a wall stopping under it — the eave; an end of a roof at a wall rising
 // over it — the roof against the wall (узлы 30, 36), at the panels of the existing building — its junction.
 let eave=0,gut=0;const ewalls=EW;
 {const ends=new Map();
  for(const r of roofs){const hl=Math.hypot(r.L[0]-r.H[0],r.L[1]-r.H[1]);if(Math.abs(r.d[0])>.2&&Math.abs(r.d[1])>.2)continue;
   for(const [E,sg] of [[r.H,-1],[r.L,1]]){const ez=E[2],along=Math.abs(r.d[0])>.5?"y":"x";
    // (the walls across the slope: along X when the roof falls along Y)
    const cand=[...walls,...ewalls].filter(w=>(w.x?"x":"y")===along).map(w=>{const ec=w.x?E[1]:E[0],uc=w.x?E[0]:E[1],past=(ec-w.line)*sg*(Math.abs(r.d[0])>.5?Math.sign(r.d[0]):Math.sign(r.d[1]));
     return{w,past,cov:Math.min(w.b,uc+r.w/2)-Math.max(w.a,uc-r.w/2)}}).filter(c=>c.cov>=.5*r.w&&c.past>=-(c.w.t/2+1000)&&c.past<=900);
    const hi=cand.filter(c=>c.w.z1>ez+r.t+300&&c.w.z0<ez+r.t+800&&c.past<=c.w.t/2+1000).sort((p,q)=>Math.abs(p.past)-Math.abs(q.past))[0];
    const lo=sg>0&&!hi?cand.filter(c=>c.w.z1<=ez+200&&c.w.z1>=ez-900&&!c.w.existing).sort((p,q)=>Math.abs(p.past)-Math.abs(q.past))[0]:null;
    const c=hi||lo;if(!c)continue;const kind=hi?(c.w.existing?"existing":"abutment"):c.w.z1>=ez-200&&ez>10000?"gutter":"eave";if(!POS[kind].length&&kind!=="abutment")continue;
    if(kind==="gutter"){const key="g:"+(c.w.x?"x":"y")+R(c.w.line/100)+":"+R(ez/500);if(!ends.has(key))ends.set(key,{kind,z:c.w.z1+2,E:c.w.x?[0,c.w.line]:[c.w.line,0],r,w:c.w,list:[]});
     const C=c.w.x?E[0]:E[1];ends.get(key).list.push([C-r.w/2,C+r.w/2]);continue}
    const lift=kind==="eave"?0:r.t+2,dirIn=[-r.d[0]*sg,-r.d[1]*sg],uc=Math.abs(r.u[0])>.5?0:1,key=kind+":"+(c.w.x?"x":"y")+R(c.w.line/20)+":"+R((ez+lift)/40)+":"+sg;
    if(!ends.has(key))ends.set(key,{kind,z:ez+lift,E,r,sg,dirIn,list:[]});const C=E[uc];ends.get(key).list.push([C-r.w/2,C+r.w/2])}}
  // (an end of the roof the plan writes a wall over, no panels there: the abutment runs on along it)
  for(const r of roofs){if(Math.abs(r.d[0])>.2&&Math.abs(r.d[1])>.2)continue;for(const [E,sg] of [[r.H,-1],[r.L,1]]){const y=Math.abs(r.d[0])>.5,uc=y?1:0,C=E[uc];
   if([...ends.values()].some(g=>!g.w&&g.sg===sg&&Math.abs(g.E[1-uc]-E[1-uc])<=60&&g.list.some(l=>C>l[0]&&C<l[1])))continue;
   const lab=labelled(!y,E[1-uc],C-r.w/2,C+r.w/2);if(!lab)continue;const z=E[2]+r.t+2;
   const g=[...ends.values()].find(g=>g.kind==="abutment"&&g.sg===sg&&Math.abs(g.E[1-uc]-E[1-uc])<=60&&Math.abs(g.z-z)<=60);
   if(g)g.list.push([C-r.w/2,C+r.w/2]);else{const key="lab:"+y+R(E[1-uc]/60)+":"+sg;if(!ends.has(key))ends.set(key,{kind:"abutment",z,E,r,sg,dirIn:[-r.d[0]*sg,-r.d[1]*sg],list:[]});ends.get(key).list.push([C-r.w/2,C+r.w/2])}}}
  for(const g of ends.values()){g.list.sort((p,q)=>p[0]-q[0]);const m=[];for(const [a,b] of g.list){const l=m.at(-1);if(l&&a-l[1]<=150)l[1]=Math.max(l[1],b);else m.push([a,b])}
   const uc=g.w?(g.w.x?0:1):Math.abs(g.r.u[0])>.5?0:1,P=(v)=>uc===0?[v,g.E[1],g.z]:[g.E[0],v,g.z];
   if(g.kind==="gutter"){const w=g.w,lg=w.x?[[0,1,0,w.t/2+60],[0,-1,0,w.t/2+60]]:[[1,0,0,w.t/2+60],[-1,0,0,w.t/2+60]];
    for(const [a,b] of m)gut+=add("gutter",w.ral,P(a),P(b),lg,"Карниз высокой кровли за парапетом стены — внутренний желоб по узлу 41 АР (желоб в 3D — по стене и концу кровли)")||0;continue}
   const legs=g.kind==="eave"?[[0,0,-1,100],[-g.dirIn[0],-g.dirIn[1],0,100]]:[[0,0,1,150],[g.dirIn[0],g.dirIn[1],0,150]];
   const note=g.kind==="eave"?"Карниз кровли над стеной — по раскладкам панелей АР, узел с наружным водостоком":g.kind==="existing"?"Конец кровли у стены существующего здания — по раскладкам АР":"Конец кровли у стены, поднимающейся над ней — по раскладкам панелей АР";
   for(const [a,b] of m){const l=add(g.kind,g.r.ral,P(a),P(b),legs,note)||0;if(g.kind==="eave")eave+=l;else if(g.kind==="existing")exist+=l;else abut+=l}}}
 // Our wall ending at the panels of the existing building (узел 31) — a нащельник up the joint.
 if(POS.existing.length)for(const r of runs)for(const [e,k] of [[r.a,0],[r.b,1]]){if(r.ends[k]!=null)continue;
  const ex=ewalls.find(w=>w.x!==r.x&&Math.abs(w.line-e)<=w.t/2+400&&w.a-200<=r.line&&w.b+200>=r.line);if(!ex)continue;
  const near=r.panels.filter(w=>Math.min(Math.abs(w.a-e),Math.abs(w.b-e))<=1200),z0=Math.min(...near.map(w=>w.z0)),z1=Math.max(...near.map(w=>w.z1)),f=face(r);
  const at=z=>r.x?[e,f,z]:[f,e,z],al=r.x?[k?1:-1,0,0]:[0,k?1:-1,0],n=r.x?[0,r.side,0]:[r.side,0,0];
  exist+=add("existing",r.panels[0].ral,at(z0),at(z1),[[...n,30],[...al,160]],"Конец стены у панелей существующего здания — по раскладкам АР")||0}
 // The free top of a wall — no panel over it, no roof over it: the накрывка (парапет).
 let cap=0;
 if(POS.cap.length){const segs=new Map();
  for(const w of walls){if(!flat(w))continue;if(walls.some(q=>q!==w&&q.x===w.x&&Math.abs(q.line-w.line)<=30&&Math.abs(q.z0-w.z1)<=150&&Math.min(q.b,w.b)-Math.max(q.a,w.a)>100))continue;
   const m=(w.a+w.b)/2,pt=w.x?[m,w.line]:[w.line,m],rz=roofAt(pt[0],pt[1],w.t+300);if(rz!=null&&rz>=w.z1-400)continue;
   // (and no roof running up to it on either side lower down: a wall over nothing is a fence, not a parapet)
   const side=s=>{const q=w.x?[m,w.line+s*600]:[w.line+s*600,m],z=roofAt(q[0],q[1],50);return z!=null&&z<w.z1&&z>w.z1-3000};if(!side(1)&&!side(-1))continue;
   const k=(w.x?"x":"y")+R(w.line/20)+":"+R(w.z1/40);if(!segs.has(k))segs.set(k,{w,list:[]});segs.get(k).list.push([w.a,w.b])}
  for(const g of segs.values()){g.list.sort((p,q)=>p[0]-q[0]);const m=[];for(const [a,b] of g.list){const l=m.at(-1);if(l&&a-l[1]<=80)l[1]=Math.max(l[1],b);else m.push([a,b])}
   const w=g.w,z=w.z1+2;for(const [a,b] of m)cap+=add("cap",w.ral,w.x?[a,w.line,z]:[w.line,a,z],w.x?[b,w.line,z]:[w.line,b,z],(w.x?[[0,1,0,w.t/2+40],[0,-1,0,w.t/2+40]]:[[1,0,0,w.t/2+40],[-1,0,0,w.t/2+40]]),"Верх стены над кровлей — накрывка парапета по узлу АР")||0}}
 // The parapet of a concrete wall over a roof (узел 18): where the plan of the roof writes a wall over its edge and no panels
 // stand on that wall — from the wall of the plan across at one end to the one at the other, level, over the whole
 // thickness of the wall with its cladding (the walls of the plan by the edge, up to the edge). The 3D takes the masonry
 // up to it — layout.parapet_mm (scheme-three-view.js masonryWalls).
 // (the free sides of such walls — stoneTrims)
 const stoneSides=[];
 if(over.parapet&&over.list.length){const pw=stoneWalls,zp=over.parapet.mm;
  const list=[];for(const e of over.list){const s=Math.sign(e.line-e.mid)||1,zr=num(e.top)||-1/0;
   if(!isFinite(zr)||zp<zr-50||zp>zr+1000)continue;
   const own=stoneBy(e);if(!own.length)continue;
   const o=s>0?Math.max(...own.map(w=>w.line+w.t/2)):Math.min(...own.map(w=>w.line-w.t/2));
   if(walls.filter(w=>w.x===e.x&&w.z1>zp+100&&w.z0<zp+300&&Math.abs(w.line-e.line)<=1300).reduce((t,w)=>t+Math.max(0,Math.min(w.b,e.b_)-Math.max(w.a,e.a)),0)<.8*(e.b_-e.a))stoneSides.push({e,s,o});
   let a=Math.min(...own.map(w=>w.a)),b=Math.max(...own.map(w=>w.b));for(const w of pw)if(w.x!==e.x&&w.a<=e.line+300&&w.b>=e.line-300){if(Math.abs(w.line-a)<=300)a=Math.min(a,w.line-w.t/2);if(Math.abs(w.line-b)<=300)b=Math.max(b,w.line+w.t/2)}
   a=Math.max(a,e.a-700);b=Math.min(b,e.b_+700);const free=[[a,b]];// (a wall of panels stands on the concrete there — узел 16, no cap; the stub left past its end is the wall of the next building)
   for(const w of walls)if(w.x===e.x&&w.z1>zp+100&&w.z0<zp+300&&Math.min(Math.abs(w.line-e.line),Math.abs(w.line-o))<=1000)for(let i=free.length-1;i>=0;i--){const [p,q]=free[i];if(w.b<=p||w.a>=q)continue;free.splice(i,1,...[[p,w.a-5],[w.b+5,q]].filter(v=>v[1]-v[0]>2000))}
   // (its side to the roof — the end of the roof itself where the line of the plan is within 10 mm of it)
   const ed=out.filter(t=>t.layout&&t.layout.trim==="abutment"&&Math.abs(num(e.x?t.y0_mm:t.x0_mm)-num(e.x?t.y1_mm:t.x1_mm))<1).map(t=>num(e.x?t.y0_mm:t.x0_mm)).find(v=>Math.abs(v-e.line)<=10);
   for(const [p,q] of free)list.push({e,s,in:ed==null?e.line:ed,o,a:p,b:q})}
  // (two of them at a corner: the longer runs through, the other stops at its side)
  list.sort((p,q)=>(q.b-q.a)-(p.b-p.a));list.forEach((g,i)=>{for(const h of list.slice(0,i))if(h.e.x!==g.e.x){const u0=Math.min(h.in,h.o)-24,u1=Math.max(h.in,h.o)+24,v=(g.in+g.o)/2;if(v<h.a-50||v>h.b+50)continue;if(g.a<u1&&g.b>u1&&g.a>u0-600)g.a=u1;else if(g.b>u0&&g.a<u0&&g.b<u1+600)g.b=u0}
   if(g.b-g.a<300)return;const m=(g.in+g.o)/2,hw=Math.abs(g.o-g.in)/2+32,z=zp+2,x=g.e.x,ral=roofs.find(r=>r.ral)?.ral||"";
   const wr=walls.find(w=>w.ral)?.ral||ral,l=add("cap",wr,x?[g.a,m,z]:[m,g.a,z],x?[g.b,m,z]:[m,g.b,z],x?[[0,1,0,hw],[0,-1,0,hw]]:[[1,0,0,hw],[-1,0,0,hw]],"Парапет железобетонной стены над кровлей на "+(zp/1000).toFixed(3).replace(".",",")+" — «Линия примыкания стены выше кровли», лист "+g.e.sheet)||0;
   if(l){cap+=l;stone("cap",{parapet_mm:zp})}})}
 // The walls of the plan along the outline of an existing block with a flat slab (the rooms of the ММА shop, КМ3 л.30, slab
 // +4,250) are its walls and go up to its top: the wall by К/1, 345 mm, stood 3,1 m high by its gate, the water pipe of
 // КМ2 л.18 runs along it at +3,670 on brackets with an anchor in the wall.
 for(const e of [...steel,...placements]){const bd=e.type_key==="existing_building"&&e.layout?.building,pt=bd?.parts;if(!pt||pt.length!==1||!(num(pt[0].eaves)>0)||num(pt[0].eaves)!==num(pt[0].ridge))continue;
  const X=[num(pt[0].a0),num(pt[0].a1)].sort((m,n)=>m-n),Y=bd.across.map(num).sort((m,n)=>m-n),[bx,by]=bd.along==="x"?[X,Y]:[Y,X],top=num(pt[0].eaves);
  for(const w of placements){if(w.fitting_type!=="partition"||!w.layout?.partition)continue;const wx=Math.abs(num(w.y_mm)-num(w.y2_mm))<1,l=num(wx?w.y_mm:w.x_mm),u=[num(wx?w.x_mm:w.y_mm),num(wx?w.x2_mm:w.y2_mm)].sort((m,n)=>m-n),[edge,along]=wx?[by,bx]:[bx,by];
   if(!edge.some(v=>Math.abs(v-l)<=num(w.layout.partition.thickness_mm)/2)||Math.min(u[1],along[1])-Math.max(u[0],along[0])<.6*(along[1]-along[0]))continue;
   const z0=num(w.z0_mm);if(z0+num(w.diameter_mm)<top)w.diameter_mm=Math.round(top-z0)}}
 const stoneLen=stoneTrims();
 // The strip under and over a window on the girt (поз. 29 — п.м).
 // (drawn as a note of the отлив of its window: a strip 5 mm in the wall under the frame, inside the girt — not apart in 3D)
 swingReveals();blockReveals();
 let support=0;const supNote=POS.support.length?" и опорный элемент поз. "+POS.support[0].pos+" — полоса "+(/[−-]\s*\d+\s*[хx×]\s*\d+\s*[хx×]\s*\d+/u.exec(POS.support[0].name||"")||["−1000×230×5"])[0]+" по низу и верху окна, к ригелю":"";
 for(const p of out)if(p.layout.trim==="sill"&&p.opening&&supNote&&Math.abs(num(p.z0_mm)-num(p.z1_mm))<1){p.notes.push("По узлам 20, 21 АР"+supNote);support+=2*p.layout.length_mm}
 if(false)for(const o of placements.filter(p=>p.type_key==="window")){const x=o.y_mm===o.y2_mm,line=x?o.y_mm:o.x_mm,a=Math.min(x?o.x_mm:o.y_mm,x?o.x2_mm:o.y2_mm),b=Math.max(x?o.x_mm:o.y_mm,x?o.x2_mm:o.y2_mm);
  const r=runs.find(r=>r.x===x&&Math.abs(r.line-line)<=5&&a>=r.a-100&&b<=r.b+100)||runs.find(r=>r.x===x&&Math.abs(r.line-line)<=300&&Math.min(r.b,b)-Math.max(r.a,a)>0);if(!r)continue;// (inside the inner face of the panels, on the girt: the panels under and over the window come up to it)
  const n=x?[0,-r.side,0]:[-r.side,0,0],z=num(o.z0_mm),h=num(o.diameter_mm),f=r.line-r.side*(r.t/2+2);
  const at=(u,zz)=>x?[u,f,zz]:[f,u,zz];
  for(const zz of [z,z+h])support+=add("support","",at(a,zz),at(b,zz),[[...n,230],[0,0,zz>z?-1:1,5]],"Опорный элемент окна "+o.mark+" — полоса к ригелю, по узлам АР",{opening:o.mark})||0}
 const sum=(k,v)=>v?KIND[k][1]+" "+(v/1000).toFixed(1)+" м":"";
 const placed={corner:out.filter(p=>p.type_key==="trim_corner"&&p.layout.trim!=="stone").reduce((t,p)=>t+p.layout.length_mm,0),plinth,foot,reveal,sill:sills,ridge,gable,abutment:abut,tier,eave,cap,existing:exist,support,gutter:gut,stone:stoneLen};
 if(out.length){const specM=k=>POS[k].reduce((t,q)=>t+q.count*(q.length_mm||2000),0);
  warnings.push("Нащельники по стыкам панелей АР: "+Object.entries(placed).map(([k,v])=>sum(k,v)).filter(Boolean).join(", ")+
   (spec.length?"; по спецификациям АР угловых "+(specM("corner")/1000).toFixed(0)+" м, отливов "+(specM("sill")/1000).toFixed(0)+" м, откосов "+(POS.reveal.filter(t=>trimKind(t.name)==="reveal").reduce((t,q)=>t+q.count*(q.length_mm||2000),0)/1000).toFixed(0)+" м, стыковочных и нащельников "+(specM("ridge")/1000).toFixed(0)+" м (по 2 м с нахлёстом)":"")+(NN.length?" — позиции по узлам АР, где узел найден":" — узлы АР к местам на видах пока не привязаны, проверьте"))}
 return{placements:out,warnings}
}
// Architecture and technology drawings are reference for the frame: their schemes are off unless ticked.
const reference=p=>p.docType==="АР"||p.docType==="ТХ";
// Roof sheeting and decking are not frame members; such schemes are off unless ticked.
const SHEETING=/лист[аы]?\s+покрыти|настил|профлист|профнастил/iu;
const {buildTanks:buildTank,tankGap}=require("./ai-tank-extract");
const {buildVessel,vesselFromSheets}=require("./ai-vessel");
// The checked scheme as one scheme of the plan: its grid and its elements in mm, levels as they were checked.
function verifiedScheme(ai){
 const v=ai?.verified;if(!v?.elements?.length)return null;
 const g=v.grid||{},ax=(g.axes_x||[]).map(String),ay=(g.axes_y||[]).map(String);
 const sx=(g.x_spans_mm||g.spans_x_mm||[]).map(Number),sy=(g.y_spans_mm||g.spans_y_mm||[]).map(Number);
 const fx=Math.max(1000,...v.elements.map(e=>Math.max(e.x_mm||0,e.x2_mm||0)+(e.radius_mm||0))),fy=Math.max(1000,...v.elements.map(e=>Math.max(e.y_mm||0,e.y2_mm||0)+(e.radius_mm||0)));
 const ok=ax.length>=2&&ay.length>=2&&sx.length===ax.length-1&&sy.length===ay.length-1,secOf=sectionOfSet(v);
 return{kind:"verified",title:"Проверенная схема"+(v.title?" · "+v.title:""),at:v.at,files:v.files||[],axesX:ok?ax:["1","2"],axesY:ok?ay:["А","Б"],spansX:ok?sx:[fx],spansY:ok?sy:[fy],
  // Joints are kept once per sheet (verified.joints) and named by the elements.
  placements:withNodes(v,v.elements.map(e=>({...e,...(typeof e.joint==="string"?{joint:v.joints?.[e.joint]||undefined}:{}),...(e.section?{}:secOf(e)),levels_from:"проверено инженером",confidence:"high",notes:["Как в проверенной инженером схеме"]}))),warnings:[]}
}
// The section of the drawings of an element of a checked scheme — by its sheet («КМ1 л.8» is КМ, not КМД: the layers of
// the 3D showed the whole КМ of ИР-71535 as «КМД 5445», the engineer 11.11.2026 «почему кмд? если чертежи были км»); one
// without a sheet — the section of most of the set.
function sheetSection(s){const t=String(s||"").trim();return/^АР/u.test(t)?"АР":/^ТХ/u.test(t)?"ТХ":/^КМД/u.test(t)?"КМД":/^КМ\d*(?![\dД])/u.test(t)?"КМ":""}
function sectionOfSet(v){
 const n=new Map();for(const e of v.elements){const s=sheetSection(e.sheet);if(s)n.set(s,(n.get(s)||0)+1)}
 const most=[...n].sort((a,b)=>b[1]-a[1])[0]?.[0]||"";
 return e=>{const s=sheetSection(e.sheet)||most;return s?{section:s}:{}}
}
// The nodes of the drawings checked for this set (verified.nodes / node_rules), each element its own.
function withNodes(v,list){require("./ai-node-specs").attachNodes(list,v.nodes,v.node_rules);return list}
// The nodes a sheet names («Узел 2. Крепление связей к колонне») with the joints of the catalog their words fit
// (src/ai-joint-catalog.js, ТЗ «1000 монтажных узлов») — a hint the 3D card shows, never a confirmation.
let jointCatalog=null;
function sheetNodes(text){
 if(!jointCatalog){try{jointCatalog=require("./ai-joint-catalog").load()}catch{jointCatalog={sheetNodes:()=>[]}}}
 return jointCatalog.sheetNodes(text).filter(n=>n.joints.length).slice(0,12).map(n=>({label:n.label,title:n.title,group:n.group,joints:n.joints.slice(0,2)}))
}
// A bare number Claude read off a mounting scheme of a КМД set («31-2», «54», «123» on the plan and the sections of 053-2026
// КМД МС л.1.1–1.6) is the shipping mark with the letter of that scheme — П31-2 of the assembly sheet «Колонна П31-2»: the
// letter is in the scheme's title in its stamp («Монтажная схема "П"») or in its notes («буквенный индекс "Т"»). Without
// it the mark matched no row of the register and the element was not placed (ИР-71535, 04.12.2026: of 691 elements of
// the КМД 107 had a bare number; the engineer: «на этих кмд идет марка без подписи 31-2, это П31-2»). The letter of the
// sheet named by the element («МС л.1.5 разрез 3-3» — the sheet М1.5); else the only letter whose mark an assembly sheet
// of the set has.
const BARE_MARK=/^\d{1,4}(?:-\d{1,2})?(?:\/\d{1,4}(?:-\d{1,2})?)*$/u;
function bareLetters(pages){
 // (the letter is said on one sheet of a file or of a set — «Монтажная схема "П"» on М1.1, М1.2 —, the others of the set
 // «Разрез по каркасу 3-3» say none: the letter of the file, else the only one of its set code «053-2026»)
 const stamps=new Set(),title=/монтажн\S*\s+схем\S*\s*[«"“„]\s*([А-ЯЁA-Z]{1,3})\s*[»"”]/iu,note=/цифров\S*\s+(?:обозначени|марк)\S*.{0,160}?буквенн\S*\s+индекс\S*\s*[«"“„]?\s*([А-ЯЁA-Z]{1,3})\s*[»"”]?/iu;
 const code=p=>(/^\s*(\d{2,4}-\d{4})/u.exec(String(p.sourceName||""))||[])[1]||String(p.sourceName||"");
 const byFile=new Map(),byCode=new Map(),mont=[];
 for(const p of pages||[]){if(!/КМД/u.test(String(p.docType||"")))continue;
  if(p.docType==="КМД сборочные"){for(const m of stampMarks(p.sheet?.stamp?.name))stamps.add(normMark(m));continue}
  mont.push(p);const t=String(p.sheet?.stamp?.name||"")+" "+String(p.context?.text||"").slice(0,4000),m=title.exec(t)||note.exec(t);
  const L=m?m[1].toUpperCase():(/^([А-ЯЁA-Z]{1,3})\d/u.exec(String((p.schemes||[]).flatMap(s=>s.parts||[])[0]?.mark||""))||[])[1];
  if(!L)continue;const f=String(p.sourceName||"");(byFile.get(f)||byFile.set(f,new Set()).get(f)).add(L);(byCode.get(code(p))||byCode.set(code(p),new Set()).get(code(p))).add(L)}
 const one=v=>v&&v.size===1?[...v][0]:null,bySheet=new Map(),clash=new Set();
 for(const p of mont){const L=one(byFile.get(String(p.sourceName||"")))||one(byCode.get(code(p)));if(!L)continue;
  const sh=(/(\d{1,2}[.,]\d{1,2})\s*$/u.exec(String(p.sheet?.stamp?.block?.sheet||""))||/(?:^|[^\d])(\d{1,2}[.,]\d{1,2})(?:[^\d]|$)/u.exec(String(p.sourceName||"").replace(/\.pdf$/iu,""))||[])[1];
  // (a sheet number two sets share with other letters — 053 МС л.1.2 «П», 055 М1.2 «У»: by it no letter)
  if(sh){const k=sh.replace(",",".");if(bySheet.has(k)&&bySheet.get(k)!==L)clash.add(k);bySheet.set(k,L)}}
 for(const k of clash)bySheet.delete(k);
 // (the letter of a set code: the sheets of two sets share numbers — 053 МС л.1.2 «П», 055 М1.2 «У»)
 const byCodeOne=new Map([...byCode].filter(([,v])=>v.size===1).map(([k,v])=>[k,[...v][0]]));
 return{bySheet,stamps,byCode:byCodeOne}
}
function bareMarkOf(mark,sheet,letters){
 const m=String(mark||"").trim();if(!BARE_MARK.test(m))return m;
 const sh=((/(\d{1,2}[.,]\d{1,2})/u.exec(String(sheet||""))||[])[1]||"").replace(",","."),L=sh&&letters.bySheet.get(sh),all=l=>m.split("/").map(x=>l+x).join("/");if(L)return all(L);
 const own=[...new Set([...letters.bySheet.values()])].filter(l=>letters.stamps.has(normMark(l+m)));
 return own.length===1?all(own[0]):m
}
function withBareMarks(ai,pages){
 if(!ai||!(ai.elements||ai.marks))return ai;const letters=bareLetters(pages);if(!letters.bySheet.size)return ai;
 const fix=list=>Array.isArray(list)?list.map(e=>e&&e.mark&&BARE_MARK.test(String(e.mark).trim())&&(!e.doc||/КМД/u.test(e.doc))?{...e,mark:bareMarkOf(e.mark,e.sheet,letters),mark_read:e.mark}:e):list;
 return{...ai,elements:fix(ai.elements),marks:fix(ai.marks)}
}
// The views of the КМД mounting schemes (МС) — sections «Разрез 1-1» and the schemes of walls «в осях О3/Л-К» —
// read by src/ai-ms-elevation.js (page fields msViews, msCuts): every bare shipping mark there on its member, placed by
// the axes and the levels of its view. The fixed axis of a section is the axis (row) nearest its cut on a plan of the
// same set; two near alike — the one at which the columns of the view stand in the other views. An end axis drawn closer
// than half the next span (a break of the view) is no grid axis: members by it are measured from the next one. Tiers of one column
// drawn on one line («25-1», «25-2» of 3-3) are parted by the length of the lower tier's assembly sheet. A number on a
// ring (a node of members) takes the member through the ring of the kind its sheet names. A member seen in two views
// (a column of 1-1 and of 4-4) once. (ИР-71535 053 КМД МС л.1.2–1.5: the sections were not read at all — the engineer
// 07.12.2026: «металл в воздухе висеть не может, где-то на монтажной схеме пропуск», «эт что?» of П141, «тут ферм нет?»)
const MS_LETTERS="АБВГДЕЖИКЛМНПРСТУФХЦШЭЮЯ";
const msOrd=n=>{const m=/^[^\d]*(\d+)(?:\/(\d+))?/u.exec(n);if(m&&/\d/u.test(n.split("/")[0]))return Number(m[1])+(Number(m[2])||0)/10;const [a,b]=n.split("/");return MS_LETTERS.indexOf(a)+(Number(b)||0)/10};
function msSchemes(pages,catalog,skipped){
 const out=new Map(),letters=bareLetters(pages),code=p=>(/^\s*(\d{2,4}-\d{4})/u.exec(String(p.sourceName||""))||[])[1]||String(p.sourceName||"");
 const ms=(pages||[]).filter(p=>p.docType==="КМД монтажные"&&((p.msViews||[]).length||(p.msCuts||[]).length));if(!ms.some(p=>(p.msViews||[]).length))return out;
 const catOf=(p,m)=>catalog.get(markKey(scopeOf(p.docType,catalog.multi?volumeOf(p):""),m));
 const sheetOf=p=>String(p.sheet?.stamp?.block?.sheet||"")||String(p.sourceName||"");
 const isNum=n=>/\d/u.test(String(n).split("/")[0]);
 // Every view: its axes in the grid's order, its marks with the letter of the set.
 const views=[];
 for(const p of ms)(p.msViews||[]).forEach((v,vi)=>{
  if(!(v.axes||[]).length)return;
  let axes=v.axes.map(a=>({...a})),flip=null;
  // (an axis of the other kind in the row — «К» of the ММА shop before 02, 03 of 055 М1.2 2-2 — is no axis of the
  // grid's row: it turned the view over by the order of its letter, the members mirrored about 03)
  {const num=axes.filter(a=>isNum(a.name)),let_=axes.filter(a=>!isNum(a.name));if(num.length>=2&&let_.length&&let_.length<num.length)axes=num;else if(let_.length>=2&&num.length&&num.length<let_.length)axes=let_}
  if(msOrd(axes[0].name)>msOrd(axes[axes.length-1].name)){const top=axes[axes.length-1].mm;flip=u=>top-u;axes=axes.map(a=>({...a,mm:top-a.mm})).reverse()}
  const f=u=>flip?flip(u):u;
  const L=letters.byCode?.get(code(p));
  const members=(v.members||[]).map(e=>{const mark=L&&/^\d/u.test(e.mark)?e.mark.split("/").map(x=>L+x).join("/"):bareMarkOf(e.mark,sheetOf(p),letters);
   const g=e.geometry,ends=o=>{const a=f(o.u0),b=f(o.u1);return a<=b?{u0:a,u1:b,z0:o.z0,z1:o.z1}:{u0:b,u1:a,z0:o.z1,z1:o.z0}};
   return{...e,mark,read:e.mark,...(g&&g!=="node"?ends(e):{}),at_u:f(e.at_u),through:(e.through||[]).map(t=>({...t,...ends(t)}))}});
  if(Array.isArray(v.levels))require("./ai-ms-elevation").columnTops(members,v.levels.map(Number).filter(Number.isFinite));
  views.push({p,vi,v,axes,members,fixed:v.fixed||null})});
 // The fixed axis of a section by its cut on a plan of the set.
 const cutsOf=new Map();
 for(const p of ms)for(const c of p.msCuts||[]){const k=code(p)+"|"+c.name;if(!cutsOf.has(k))cutsOf.set(k,c)}
 const nearAxis=(axes,u)=>axes.reduce((b,a)=>!b||Math.abs(a.mm-u)<Math.abs(b.mm-u)?a:b,null);
 const pending=[];
 for(const w of views){if(w.fixed||!w.v.cut)continue;const c=cutsOf.get(code(w.p)+"|"+w.v.cut);
  if(!c||!c.near?.length){skipped.push({mark:"—",page:w.p.page,reason:"МС: место разреза "+w.v.cut+" на плане не найдено"});continue}
  w.choices=c.near;if(c.near.length<2||c.near[1].d>c.near[0].d*1.3)w.fixed=c.near[0].name;else pending.push(w)}
 // (two axes near the cut alike: where the columns of this view stand in the views already placed)
 for(const w of pending){const score=new Map(w.choices.map(c=>[c.name,0]));
  for(const e of w.members){if(e.geometry!=="column")continue;const across=nearAxis(w.axes,e.u0)?.name;
   for(const o of views){if(o===w||!o.fixed)continue;for(const q of o.members)if(q.geometry==="column"&&q.mark===e.mark&&o.fixed===across){const at=nearAxis(o.axes,q.u0);if(at&&Math.abs(at.mm-q.u0)<=600&&score.has(at.name))score.set(at.name,score.get(at.name)+1)}}}
  const best=[...score].sort((a,b)=>b[1]-a[1]);w.fixed=best[0][1]>best[1]?.[1]||!best[1]?best[0][0]:w.choices[0].name}
 const seen=[];
 for(const w of views){
  if(!w.fixed){skipped.push({mark:"—",page:w.p.page,reason:"МС: у вида «"+(w.v.title||"")+"» не найдена ось"});continue}
  // (end axes of a break: closer than half the next span)
  let axes=w.axes;const dropped=[];
  for(let k=0;k<2&&axes.length>=4;k++){const a=axes,s0=a[1].mm-a[0].mm,s1=a[2].mm-a[1].mm,e0=a[a.length-1].mm-a[a.length-2].mm,e1=a[a.length-2].mm-a[a.length-3].mm;
   if(s0<s1*0.5){dropped.push(a[0]);axes=a.slice(1);continue}if(e0<e1*0.5){dropped.push(a[a.length-1]);axes=a.slice(0,-1);continue}break}
  // (the view is to scale along it: a member by such an axis is measured from the next one)
  const near=u=>nearAxis(axes,u);
  const o0=axes[0].mm,numbered=isNum(w.fixed),title=(w.v.title||"")+" · "+(String(w.p.sourceName||"").replace(/\.pdf$/iu,""));
  const placements=[];
  // (a column of the view with no assembly sheet in the set — the columns П24–П30, П34–П41 of the axis 08 on the 053 МС
  // л.1.5 3-3, their sheets not issued —: its place kept, the column of the КМ there goes into the КМД «по КМ, ждёт
  // сборочный лист», the struts and braces of the view not left in the air; the engineer 08.12.2026 «вроде в схеме все
  // четко показано, почему не ставится?»)
  const waitOf=(m,marks)=>m.geometry!=="column"?undefined:{marks,axis_x:numbered?w.fixed:near(m.u0).name,axis_y:numbered?near(m.u0).name:w.fixed,z0:Math.round(Math.min(m.z0,m.z1)),z1:Math.round(Math.max(m.z0,m.z1)),off:Math.round(Math.abs(m.u0-near(m.u0).mm)),fixed:numbered?"x":"y",file:w.p.sourceName||"",sheet:String(sheetOf(w.p)||"")};
  const add=(e,m,half)=>{const cat=catOf(w.p,e.mark);
   if(e.noTier){const t=w.members.filter(o=>o.noTier&&o.geometry==="column"&&o.mark.replace(/-\d+$/u,"")===e.mark.replace(/-\d+$/u,"")&&Math.abs(o.u0-e.u0)<=400).map(o=>o.mark).sort();
    skipped.push({mark:e.mark,page:w.p.page,reason:"МС «"+title+"»: ярусы колонны нарисованы одной линией, сборочных листов ярусов в комплекте нет — граница ярусов неизвестна",wait:t[0]===e.mark?waitOf(m,[...new Set(t)]):undefined});return}
   // (a mark known only from the views of the scheme itself — no name, profile, length, count: the КМ column «К2» written on
   // the section 2-2 of the 053 МС л.1.2 for reference — is not a member of the КМД)
   if(!cat||!(cat.name||cat.length_mm>0||cat.profile||cat.count>0||cat.mass_kg>0)){skipped.push({mark:e.mark,page:w.p.page,reason:"МС «"+title+"»: марки нет на сборочных листах комплекта",wait:/^\d/u.test(String(e.read||""))?waitOf(m,[e.mark]):undefined});return}
   const col=m.geometry==="column",a=m.u0-o0,b=m.u1-o0;
   // (a member seen end-on — a brace in the plane across the view, two short strokes beside a column: П15 «Вертикальная
   // связь» 7970 of the 053 МС л.1.3 at the top of the column on the axis 03, drawn 600 high — is placed by another view)
   const drawnL=Math.hypot(m.u1-m.u0,m.z1-m.z0);
   // (and a column line marked with a beam, a purlin, a brace — У94 «Прогон» of the 055 М1.2 cut across by the section)
   const colName=/колонн|стойк|ветв/iu.test(String(cat.name||""))||col&&!cat.name;
   if(cat.length_mm>1500&&!colName&&(drawnL<cat.length_mm*0.25||col)){skipped.push({mark:e.mark,page:w.p.page,reason:"МС «"+title+"»: элемент виден с торца ("+Math.round(drawnL)+" мм при длине "+cat.length_mm+" мм по сборочному листу) — место по другому виду"});return}
   // (a line by the leader much longer or shorter than the mark — the chord of a truss under the leader of a purlin
   // У96 I35Б2 6000 of the 055 М1.2, 19,4 m on the line — is not that mark's member)
   // (a purlin runs along the building: in a section it is seen end-on, a sloped line by its leader is a chord)
   if(!col&&m.geometry==="brace"&&/прогон/iu.test(String(cat.name||""))){skipped.push({mark:e.mark,page:w.p.page,reason:"МС «"+title+"»: прогон в разрезе виден с торца — место по плану прогонов"});return}
   // (a line twice the mark: two pieces of it end to end — П124 5525 in a bay of 11 m, the halves of a cross П140 2775 —
   // both halves; another mark on that line — the half of the leader)
   if(!col&&!half&&cat.length_mm>1000&&drawnL>=cat.length_mm*1.6&&drawnL<=cat.length_mm*2.7){
    const mid={u:(m.u0+m.u1)/2,z:(m.z0+m.z1)/2},h1={...m,u1:mid.u,z1:mid.z},h2={...m,u0:mid.u,z0:mid.z};
    const other=w.members.some(o=>o!==e&&o.mark!==e.mark&&o.geometry===m.geometry&&Math.abs(o.u0-m.u0)<60&&Math.abs(o.u1-m.u1)<60&&Math.abs(o.z0-m.z0)<60&&Math.abs(o.z1-m.z1)<60);
    if(other)add(e,e.at_u<=mid.u?h1:h2,true);else{add(e,h1,true);add(e,h2,true)}return}
   // (a tier of a column whose assembly sheet gives its own levels — «Колонна П12-2» +13,210…+23,785, «П32-2»
   // +12,430…+26,382 — stands at those levels, whatever the view's line: 053 МС л.1.2 put П12-2 from the top by its
   // length at +15,145…+26,380 (1,9 m in the air over П12-1), л.1.4 put П32-2 at +7,288…+21,240 over П32-1 (the
   // engineer 08.12.2026 «здесь четко показано что колонна 32-1 и сверху 32-2»))
   if(col&&!e.parted&&/-\d+$/u.test(e.mark)){const z0=Number(cat.z0_mm),z1=Number(cat.z1_mm),lo=Math.min(m.z0,m.z1),hi=Math.max(m.z0,m.z1);
    // (the levels checked by a length drawn apart from them — the plate list, the overall size: 053 КМД л.22 П22-1
    // read +0,600…+2,080 by the program of the engineer (the size 12 630) stood 2,7 m high, П22-2 lost)
    const Ld=Number(cat.plates?.length_mm)>1000?Number(cat.plates.length_mm):Number(cat.drawn_length_mm)>1000?Number(cat.drawn_length_mm):0;
    if(cat.z0_mm!=null&&cat.z1_mm!=null&&Number.isFinite(z0)&&Number.isFinite(z1)&&z1-z0>1500&&(!(cat.length_mm>0)||Math.abs(z1-z0-cat.length_mm)<=Math.max(300,cat.length_mm*.08))&&(!Ld||Math.abs(z1-z0-Ld)<=Math.max(300,Ld*.08))&&Math.min(hi,z1)-Math.max(lo,z0)>0){
     // (and over the tier under it, under the tier over it, as their sheets give them — a level misread on a sheet
     // («П21-2» +5,000…+21,100 over П21-1 up to +12,045) is not taken)
     const t=Number(/-(\d+)$/u.exec(e.mark)[1]),bs=e.mark.replace(/-\d+$/u,""),nb=k=>catOf(w.p,bs+"-"+k),lv=(c,f)=>c&&c[f]!=null&&Number.isFinite(Number(c[f]))?Number(c[f]):null;
     const below=lv(nb(t-1),"z1_mm"),above=lv(nb(t+1),"z0_mm");
     if((below===null||z0>=below-300)&&(above===null||z1<=above+300)){m={...m,z0,z1};e={...e,parted:true}}}}
   // (a tier of a column alone on the column's line — «21-1» on the whole line of 1-1: the lower tier from the base by its
   // length, an upper one from the top)
   if(col&&!e.parted&&cat.length_mm>1500&&drawnL>cat.length_mm*1.3&&/-\d+$/u.test(e.mark)){const lo=Math.min(m.z0,m.z1),hi=Math.max(m.z0,m.z1);
    // (an upper one not below the top of the tier under it by that tier's sheet: «П21-2» read 16 100 long went from
    // +5,140 through П21-1 −0,600…+12,045)
    const t=Number(/-(\d+)$/u.exec(e.mark)[1]),under=t>1?catOf(w.p,e.mark.replace(/-\d+$/u,"")+"-"+(t-1)):null,uz=under&&under.z1_mm!=null&&Number.isFinite(Number(under.z1_mm))?Number(under.z1_mm):null;
    m=t===1?{...m,z0:lo,z1:lo+cat.length_mm}:{...m,z0:uz!==null&&hi-cat.length_mm<uz-300&&hi-uz>1500?uz:hi-cat.length_mm,z1:hi};e={...e,parted:true}}
   if(cat.length_mm>1500&&!e.parted&&(drawnL>cat.length_mm*1.6||drawnL<cat.length_mm*0.5)){skipped.push({mark:e.mark,page:w.p.page,reason:"МС «"+title+"»: линия у выноски длиной "+Math.round(drawnL)+" мм, а марка по сборочному листу "+cat.length_mm+" мм — элемент не определён"});return}
   const pl={mark:e.mark,page:w.p.page,geometry_type:m.geometry,...(numbered?{x_mm:0,y_mm:a,...(col?{}:{x2_mm:0,y2_mm:b})}:{x_mm:a,y_mm:0,...(col?{}:{x2_mm:b,y2_mm:0})}),
    z0_mm:col?Math.min(m.z0,m.z1):m.z0,z1_mm:col?Math.max(m.z0,m.z1):m.z1,levels_from:"монтажная схема — "+(w.v.title||"вид"),
    axis_x:numbered?w.fixed:near(m.u0).name,axis_y:numbered?near(m.u0).name:w.fixed,confidence:"medium",ms_view:true,
    // (every end by the axis of the view it is measured from: the engineer's grid may part those axes otherwise)
    tie:numbered?{y:near(m.u0).name,...(col?{}:{y2:near(m.u1).name})}:{x:near(m.u0).name,...(col?{}:{x2:near(m.u1).name})},
    notes:["Монтажная схема КМД: "+title+(e.read!==e.mark?" · на листе «"+e.read+"»":"")]};
   // (seen in another view: once — a column by the pair of its axes, the rest by their ends and levels)
   const key=col?[w.fixed,near(m.u0).name].sort().join("|"):null,eq=(x,y)=>Math.abs(x-y)<=300;
   // (a column tier of two sections — У102-1 at 02/В of 055 М1.2 1-1 from −0,873 and 2-2 from −0,100 — once: by most
   // of its height)
   const ov=(a0,a1,b0,b1)=>Math.min(a1,b1)-Math.max(a0,b0)>0.5*Math.min(a1-a0,b1-b0);
   if(seen.some(s=>s.mark===pl.mark&&(col?s.key===key&&(eq(s.z0,pl.z0_mm)&&eq(s.z1,pl.z1_mm)||ov(s.z0,s.z1,pl.z0_mm,pl.z1_mm)):s.fixed===w.fixed&&eq(s.u0,m.u0)&&eq(s.u1,m.u1)&&eq(s.z0,pl.z0_mm)&&eq(s.z1,pl.z1_mm))))return;
   seen.push({mark:pl.mark,key,fixed:w.fixed,u0:m.u0,u1:m.u1,z0:pl.z0_mm,z1:pl.z1_mm});placements.push(pl)};
  // tiers of one column on one line: parted by the lower tier's length (the line from the base to the top with all the
  // tiers, «24-1», «24-2»; or the upper part of a column with its two upper tiers — «1-2», «1-3» on 053 МС л.1.2 1-1)
  const cols=w.members.filter(e=>e.geometry==="column"&&/-\d+$/u.test(e.mark));
  for(const e of cols){if(e.parted)continue;const base=e.mark.replace(/-\d+$/u,"");
   const tier=cols.filter(o=>!o.parted&&o.mark.replace(/-\d+$/u,"")===base&&Math.abs(o.u0-e.u0)<=400&&Math.abs(o.z0-e.z0)<=60&&Math.abs(o.z1-e.z1)<=60).sort((a,b)=>Number(/-(\d+)$/u.exec(a.mark)[1])-Number(/-(\d+)$/u.exec(b.mark)[1]));
   if(tier.length<2||new Set(tier.map(o=>o.mark)).size<2)continue;const lo=Math.min(...tier.map(o=>o.z0)),hi=Math.max(...tier.map(o=>o.z1));
   const len=tier.map(o=>catOf(w.p,o.mark)?.length_mm),cuts=[];let z=lo;
   // (no sheet of either tier: where one ends is not known — not placed, said)
   if(!len.some(L=>L>300)){for(const o of tier){o.noTier=true;o.parted=true}continue}
   for(let k=0;k<tier.length-1;k++){const L=len[k],L2=len[k+1];z=L>300&&z+L<hi-300?z+L:L2>300&&hi-L2>z+300&&k===tier.length-2?hi-L2:Math.round((tier[k].at_z+tier[k+1].at_z)/2);cuts.push(Math.round(z))}
   tier.forEach((o,k)=>{o.z0=k?cuts[k-1]:lo;o.z1=k<cuts.length?cuts[k]:hi;o.parted=true})}
  for(const e of w.members){
   // (a bare number in a ring of a section whose column is in tiers — «31», «32» on the 053 МС л.1.5 3-3 at several
   // heights of the axis О8, the sheets «П31-1/П31-2», «П32-1/П32-2» — is a node callout, not the column: it stood whole
   // at О8/Г…И −0,600…+24,640, П32-2 went there from 03/Е)
   if(e.geometry==="node"&&!/-\d+$/u.test(e.mark)&&catOf(w.p,e.mark+"-1")){skipped.push({mark:e.mark,page:w.p.page,reason:"МС «"+title+"»: номер в кружке узла — колонна в ярусах «"+e.mark+"-1…», место по видам с марками ярусов"});continue}
   if(e.geometry==="node"){const cat=catOf(w.p,e.mark),n=String(cat?.name||""),want=/связ/iu.test(n)?"brace":/распор|балк|прогон|ригел|ферм/iu.test(n)?"beam":/колонн|стойк/iu.test(n)?"column":null;
    // (a beam may lie on the slope — the rafter of a gable, 16 of 053 МС л.1.3: a line under 35°)
    const sloped=t=>t.geometry==="brace"&&Math.abs(t.z1-t.z0)<Math.abs(t.u1-t.u0)*0.7;
    // (a ring round the joint of a column — a column through it — is the callout of that node, when the mark's sheet is
    // not of a column: 11–16 of 053 МС л.1.3 at the columns К, Л of the wall 03 are the nodes the rings of л.1.2 call
    // «13 КМ1-19»; П13 by its sheet is the cross 6000×7300 of 1-1 at 05–06, it stood at 03 through the П47 —
    // the engineer 08.12.2026 «П47 проходит сквозь П13?»; 47 of 4-4 in its ring at the crossing has no column through)
    if(want&&want!=="column"&&(e.through||[]).some(t=>t.geometry==="column"&&Number(t.d)<=8)){skipped.push({mark:e.mark,page:w.p.page,reason:"МС «"+title+"»: номер в кружке у колонны — узел, а не марка (марка «"+e.mark+"» по своему листу — "+(n||"не колонна")+")"});continue}
    const t0=want?(e.through||[]).filter(t=>t.geometry===want||want==="beam"&&sloped(t)).sort((a,b)=>a.d-b.d)[0]:null,t=t0&&want==="beam"&&t0.geometry==="brace"?{...t0,geometry:"beam"}:t0;
    if(!t){skipped.push({mark:e.mark,page:w.p.page,reason:"МС «"+title+"»: номер в кружке узла — элемент не определён"+(cat?"":", марки нет на сборочных листах")});continue}
    add(e,t);continue}
   if(!e.geometry){skipped.push({mark:e.mark,page:w.p.page,reason:"МС «"+title+"»: линия элемента у выноски не найдена"});continue}
   // (a mark of a brace or a strut by its sheet whose leader ends on a column: not that column — «15» of 053 МС л.1.3 at
   // the top of the column К of the wall 03, П15 is the cross 6,700…13,240 of 1-1 at 05–06 on л.1.2)
   if(e.geometry==="column"){const n=String(catOf(w.p,e.mark)?.name||"");if(/связ|распор/iu.test(n)&&!/колонн|стойк/iu.test(n)){skipped.push({mark:e.mark,page:w.p.page,reason:"МС «"+title+"»: выноска марки «"+e.mark+"» ("+n+" по своему листу) кончается на колонне — место не здесь"});continue}}
   add(e,e)}
  if(!placements.length)continue;
  const ax=axes.map(a=>a.name),sp=axes.slice(1).map((a,i)=>a.mm-axes[i].mm);
  const s={kind:"elevation",ms:true,title:"МС: "+title,axesX:numbered?[w.fixed]:ax,axesY:numbered?ax:[w.fixed],spansX:numbered?[]:sp,spansY:numbered?sp:[],sizeX:numbered?0:axes[axes.length-1].mm-o0,sizeY:numbered?axes[axes.length-1].mm-o0:0,placements,warnings:[]};
  (out.get(w.p)||out.set(w.p,[]).get(w.p)).push(s)}
 return out
}
function buildPlan(draft,ai=null,heights={},opts={}){
 ai=withBareMarks(ai,draft.pages);
 const catalog=buildCatalog(draft,ai);
 // КМ and КМД number their marks differently: with КМД mounting schemes in the set, КМ plans are reference only.
 const kmdMounting=(draft.pages||[]).some(p=>p.docType==="КМД монтажные"&&(p.schemes||[]).some(s=>!s.error));
 // Joints of a scheme: its own sheet's notes, else the notes of the volume («все неоговоренные болты М20»).
 const sheetJoint=new Map(),fileJoint=new Map();
 // (the notes of a sheet whole — src/ai-sheet-details.js, 13.11.2026 «чтобы все брал по листам всем» —: «все неоговоренные
 // болты М20» further than the first 2500 characters of a large sheet was not read; the titles of its views as well)
 const notesOf=p=>{const n=(p.details?.notes||[]).map(x=>(x.n?x.n+". ":"")+x.text).join(" ");return(n?n+" ":"")+(p.context?.text||"")};
 const titlesOf=p=>(p.details?.views||[]).map(v=>v.title).join(". ");
 // The views of nodes of every sheet — «Узел 16» of КМ1 л.19 with its plates, profiles, bolts, welds, steel (details) —:
 // a scheme that calls a node out «16 (л.19)» gives its members what that node is made of.
 const nodeViews=new Map();
 for(const p of draft.pages||[]){const sh=String(p.sheet?.stamp?.block?.sheet||"").trim();if(!sh)continue;
  for(const v of p.details?.views||[]){if(!/^Узел|^Разрез/u.test(v.title)||!(v.plates||v.profiles||v.bolts||v.welds))continue;
   nodeViews.set((p.sourceName||"")+"|"+sh+"|"+v.title,{title:v.title,sheet:(p.sourceName||"").replace(/\.pdf$/iu,"")+" л."+sh,
    ...Object.fromEntries(["plates","profiles","steel","bolts","welds"].filter(k=>v[k]).map(k=>[k,v[k].slice(0,12)]))})}}
 const calledOut=p=>{const out=[];for(const r of p.audit?.nodes||[]){if(r.title)continue;const sh=(/(\d{1,3})(?!.*\d)/u.exec(String(r.sheet||""))||[])[1];
  const v=sh&&nodeViews.get((p.sourceName||"")+"|"+sh+"|Узел "+r.node);if(v&&!out.includes(v))out.push(v)}return out.slice(0,8)};
 for(const p of draft.pages||[]){const j=jointNote(notesOf(p)),named=sheetNodes([p.context?.text||"",titlesOf(p)].join(" ")),views=calledOut(p);if(!j&&!named.length&&!views.length)continue;
  sheetJoint.set(p.page,{...(j||{bolt:null,cls:null,weld:false,text:""}),...(named.length?{named}:{}),...(views.length?{node_views:views}:{}),sheet:(p.sourceName||"")+" стр. "+(p.pdfPage||p.page)});
  if(j&&/неоговоренные/.test(j.text)&&!fileJoint.has(p.sourceName))fileJoint.set(p.sourceName,{...j,sheet:sheetJoint.get(p.page).sheet})}
 // The sections of a scheme drawn on its own sheet («Разрез 1-1», «Разрез 2-2» by a plan of beams) naming a mark: each
 // member of that mark takes the one whose length is its own (КМ1 л.34: Бл2 3000 between purlins — 1-1, plates on both
 // sides; Бл2 2900 of the outer bays — 2-2, on an angle L140×10), or the only one naming it. The flags of the sections
 // on the plan stand at one member each; the length says which the others are.
 const ownCuts=new Map();
 for(const p of draft.pages||[]){const sh=String(p.sheet?.stamp?.block?.sheet||"").trim();if(!sh)continue;
  const list=(p.details?.views||[]).filter(v=>/^Разрез/u.test(v.title)&&(v.marks||[]).length).map(v=>({marks:v.marks.map(m=>String(m).replace(/\s+/gu,"")),
   dims:(v.dims||[]).map(Number).filter(n=>n>=300),view:nodeViews.get((p.sourceName||"")+"|"+sh+"|"+v.title)||{title:v.title,sheet:(p.sourceName||"").replace(/\.pdf$/iu,"")+" л."+sh}}));
  if(list.length)ownCuts.set(p.page,list)}
 // (a member the plan puts in a section by its flag — section_view of src/ai-scheme-extract.js flagSections — takes that)
 const cutFor=(page,mark,len,flag)=>{const l=ownCuts.get(page);if(!l)return null;const m=String(mark||"").replace(/\s+/gu,""),named=l.filter(c=>c.marks.includes(m));
  const fl=flag&&l.find(c=>c.view.title===flag);if(fl)return fl.view;
  if(!named.length)return null;const fit=named.filter(c=>len>0&&c.dims.some(d=>Math.abs(d-len)<=Math.max(30,len*.01)));
  return fit.length===1?fit[0].view:named.length===1?named[0].view:null};
 const withCut=(j,page,mark,len,flag)=>{const v=cutFor(page,mark,len,flag);if(!v)return j;const base=j||{bolt:null,cls:null,weld:false,text:""};
  return{...base,node_views:[v,...(base.node_views||[]).filter(o=>o.title!==v.title||o.sheet!==v.sheet)].slice(0,8)}};
 // A sheet that names its nodes but not its bolts takes the bolts of the volume's notes.
 const joints=info=>{if(!info)return null;const s=sheetJoint.get(info.page),f=fileJoint.get(info.file);return s&&!s.text&&f?{...f,named:s.named}:s||f||null};
 const decisions=new Map((ai?.schemes||[]).map(s=>[s.page+":"+s.index,s]));
 const candidates=[],skipped=[],schemeInfo=[];
 const docTypes=new Set((draft.pages||[]).map(p=>p.docType).filter(Boolean));
 // A scheme the engineer checked for these very drawings («Схема проверена»): placed as it was checked, nothing
 // is read again over it.
 const ver=verifiedScheme(ai);
 if(ver){
  const key="verified";
  const info={key,page:0,index:"verified",title:ver.title,file:"База знаний",sheet:"",count:ver.placements.length,
   place:typeof heights[key]?.place==="boolean"?heights[key].place:true,reason:"Проверено инженером"+(ver.at?" "+String(ver.at).slice(0,10):""),docType:"КМД монтажные",manual:false,z0_mm:null,z1_mm:null};
  schemeInfo.push(info);if(info.place)candidates.push({scheme:ver,info,decision:null})
 }
 // Assembly drawings never provide placements, even if a detail looks like a grid.
 // (a view of a mounting scheme read by msSchemes replaces the old reading of that sheet as a developed wall: it took the
 // labels of the КМ on the 053 МС л.1.3 — Рр, Рц1 — for marks of the КМД)
 // The checked scheme holds only its own files: the other drawings of the same analysis are read as always (КМ1–КМ3
 // checked, КМД 053/054/055 ticked with them «в анализ» 12.12.2026 — the КМД was dropped whole, none of it placed).
 const verSha=new Set(ver?.files||[]),docSha=new Map((draft.source?.documents||[]).map(d=>[d.documentId,d.sha256]));
 const rest=ver?(draft.pages||[]).filter(p=>verSha.size?!verSha.has(docSha.get(p.documentId)):p.docType!=="КМ"):(draft.pages||[]);
 const restOn=!ver||rest.length>0,kmChecked=Boolean(ver)&&restOn&&!rest.some(p=>p.docType==="КМ");
 const fromMs=restOn?msSchemes(rest,catalog,skipped):new Map();
 if(restOn)for(const p of rest)if(p.docType!=="КМД сборочные")[...(p.schemes||[]).filter(s=>!(fromMs.get(p)||[]).length||s.kind!=="elevation"),...(fromMs.get(p)||[])].forEach((s,index)=>{
  const key=p.page+":"+index,decision=decisions.get(key);
  const manual=Number.isFinite(Number(heights[key]?.z0_mm))&&Number.isFinite(Number(heights[key]?.z1_mm))&&heights[key].z0_mm!==""&&heights[key].z1_mm!=="";
  const info={key,page:p.page,index,title:s.title,file:p.sourceName||"",volume:volumeOf(p),sheet:p.pdfPage||p.page,count:(s.placements||[]).length,
   place:!s.error&&(s.placements||[]).length>0&&!reference(p)&&(decision?decision.place!==false:!(kmdMounting&&p.docType==="КМ")&&!SHEETING.test(s.title||"")),
   reason:s.error||(reference(p)?p.docType+" — справочно: монтажные элементы из него добавляет Claude (можно включить)":"")||decision?.reason||(kmdMounting&&p.docType==="КМ"?"КМ — справочно, расстановка по КМД":SHEETING.test(s.title||"")?"Настил, листы — не каркас (можно включить)":""),docType:p.docType||"",
   manual,z0_mm:manual?Number(heights[key].z0_mm):decision?Number(decision.z0_mm):null,
   z1_mm:manual?Number(heights[key].z1_mm):decision?Number(decision.z1_mm):null};
  // The engineer's checkbox overrides the AI decision.
  if(typeof heights[key]?.place==="boolean"&&!s.error&&(s.placements||[]).length)info.place=heights[key].place;
  schemeInfo.push(info);
  if(info.place)candidates.push({scheme:s,info,decision})
 });
 // A tank set: one tank built from its plan and facade sheets (src/ai-tank-extract.js).
 // A checked entry of the knowledge base goes before the reading of the sheets; Claude's fresh answer after it.
 // (not from the АР: a round plan of a building there — «Пояс 1-3» of a plan of floors — is no tank)
 const kmPages=(draft.pages||[]).filter(p=>p.docType!=="АР");
 const tank=ver?null:buildTank(ai?.fromKnowledge||ai?.checkedTank?[...claudeTankPage(ai),...kmPages]:[...kmPages,...claudeTankPage(ai)]);
 if(tank){
  const key="tank",decision=decisions.get(key),s=tank.scheme;
  const info={key,page:tank.page,index:"tank",title:s.title,file:tank.sourceName||"",sheet:tank.pdfPage||tank.page,count:s.placements.length,
   place:typeof heights[key]?.place==="boolean"?heights[key].place:decision?decision.place!==false:true,reason:(s.warnings||[]).join("; "),docType:tank.docType||"",manual:false,z0_mm:null,z1_mm:null};
  schemeInfo.push(info);if(info.place)candidates.push({scheme:s,info,decision})
 }
 // A vessel on supports (чан, ёмкость с конусом) with no mounting scheme: built round its centre from Claude's answer
 // (or a checked set), else from its assembly sheets (src/ai-vessel.js). Never when a tank or a scheme was found.
 if(!tank&&!candidates.length){
  const v=ai?.vessel?.is_vessel&&((ai.vessel.parts||[]).length||ai.vessel.diameter_mm>0)?ai.vessel:vesselFromSheets(draft.pages,mark=>catalog.get(markKey("КМД",mark)));
  const built=v&&buildVessel(v);
  if(built){
   const key="vessel",s=built.scheme;
   const info={key,page:0,index:"vessel",title:s.title,file:built.sourceName,sheet:"",count:s.placements.length,
    place:typeof heights[key]?.place==="boolean"?heights[key].place:true,reason:(s.warnings||[]).join("; "),docType:built.docType,manual:false,z0_mm:null,z1_mm:null};
   schemeInfo.push(info);if(info.place)candidates.push({scheme:s,info,decision:null})
  }
 }
 // АР read from its sheets: the panels of the facades on their walls — beside a scheme checked for the frame too, on its
 // grid (ИР-71535: the КМ checked, the АР of the walls added later — «сэндвич-панели так и не расставляет»), unless the
 // checked scheme holds the walls itself.
 const fromAr=ver&&ver.placements.some(p=>p.fitting_type==="panel")?null:arScheme(draft.pages||[],ver?{grid:ver}:{});
 if(fromAr){
  const key="ar",s=fromAr;
  const info={key,page:0,index:"ar",title:s.title,file:"",sheet:"",count:s.placements.length,
   place:typeof heights[key]?.place==="boolean"?heights[key].place:true,reason:(s.warnings||[]).join("; "),docType:"АР",manual:false,z0_mm:null,z1_mm:null};
  schemeInfo.push(info);if(info.place)candidates.push({scheme:s,info,decision:null})
 }
 // Members Claude found that the geometry did not: a scheme of their own, on Claude's grid (merged by axis names).
 // Walls of panels the АР sheets placed are not taken from Claude again.
 const localClaude=restOn?claudeLocal(ai,rest):[];
 localClaude.forEach((s,i)=>{const key="claude-local-"+(i+1);
  const info={key,page:0,index:key,title:s.title,file:"",sheet:"",count:s.placements.length,
   place:typeof heights[key]?.place==="boolean"?heights[key].place:true,reason:"Определено Claude по листу без осей здания — на колоннах КМ того же размера, проверьте",docType:s.docType,manual:false,z0_mm:null,z1_mm:null};
  schemeInfo.push(info);if(info.place)candidates.push({scheme:s,info,decision:null})});
 const fromClaude=restOn?claudeScheme(ai,candidates,{wallPanels:!fromAr}):null;
 if(fromClaude){
  const key="claude",s=fromClaude;
  const info={key,page:0,index:"claude",title:s.title,file:"",sheet:"",count:s.placements.length,
   place:typeof heights[key]?.place==="boolean"?heights[key].place:true,reason:"Определено Claude по листам — проверьте положение",docType:s.docType,manual:false,z0_mm:null,z1_mm:null};
  schemeInfo.push(info);if(info.place)candidates.push({scheme:s,info,decision:null})
 }
 const placed=candidates.filter(c=>c.scheme.kind==="tank"||c.scheme.kind==="verified"||c.scheme.kind==="elevation"&&(c.scheme.axesX?.length||0)+(c.scheme.axesY?.length||0)>=3||c.scheme.axesX?.length>=2&&c.scheme.axesY?.length>=2||c.scheme.local&&c.scheme.axesX?.length>=1&&c.scheme.axesY?.length>=1
  // A strip of the main grid along one row (КМ1 л.35: brackets of the ducts at row Л), its axes named.
  ||c.scheme.strip&&c.scheme.axesX?.length+c.scheme.axesY?.length>=4&&Math.min(c.scheme.axesX?.length||0,c.scheme.axesY?.length||0)===1);
 // Sheets of a tank that gave none say what they lack (a scan of a montage scheme without the diameter).
 const gap=!tank&&!ver?tankGap(draft.pages||[]):null;
 if(!placed.length)return{grid:null,elements:[],skipped,schemes:schemeInfo,ready:false,problems:["Нет схем для расстановки",...(gap?[gap]:[])],catalog};
 const merged=mergeGrids(placed.map(c=>c.scheme));
 // The spans the drawings themselves give: neighbouring axes of one plan read from a sheet. Claude's grid (its spans a
 // guess from the text: «500» of an edge for А–Б) and an elevation (its end axes not to scale) give none — the engineer's
 // grid is not said to differ from them (04.12.2026 «перепроверь»: «А–Б: по PDF 500 мм, в схеме 6200 мм»).
 const measured=new Set();
 for(const c of placed){if(c.info?.key==="claude"||c.scheme.kind==="elevation")continue;
  for(const ax of [c.scheme.axesX,c.scheme.axesY])(ax||[]).forEach((n,i)=>{measured.add(n);if(i){measured.add(ax[i-1]+"|"+n);measured.add(n+"|"+ax[i-1])}})}
 seatFramed(merged,placed,draft);
 seatOnKm(merged,placed,draft,opts.kmFrames);
 // Marks placed as columns on plans (not elevations).
 const planColumns=new Set(placed.filter(c=>c.scheme.kind!=="elevation").flatMap(c=>(c.scheme.placements||[]).filter(p=>p.geometry_type==="column").map(p=>p.mark)));
 // How many marks of an index («ФП1»…) the sheets of the set know.
 const indexCount=new Map(),indexed=prefix=>{if(!indexCount.has(prefix)){let n=0;for(const e of catalog.values())if(String(e.mark).startsWith(prefix)&&/^\d/u.test(String(e.mark).slice(prefix.length)))n++;indexCount.set(prefix,n)}return indexCount.get(prefix)};
 const problems=[],elements=[],later=[];
// Without such elements: beams and bracing at the top of the columns, columns from 0 up to the beams.
 const usual=kind=>{
  const med=v=>v.sort((a,b)=>a-b)[v.length>>1];
  const of=k=>elements.filter(e=>k==="beam"?e.geometry_type==="beam"||e.geometry_type==="bent":e.geometry_type===k).map(e=>[e.z0_mm,e.z1_mm]);
  const same=of(kind);
  if(same.length)return{z0:med(same.map(v=>v[0])),z1:med(same.map(v=>v[1]))};
  if(kind==="beam"){const c=of("column");if(c.length){const z=med(c.map(v=>v[1]));return{z0:z,z1:z}}}
  if(kind==="column"){const b=of("beam");if(b.length){const z=med(b.map(v=>v[1]));if(z>0)return{z0:0,z1:z}}}
  return null
 };
 const push=(c,q,z0,z1,levels,note)=>{
  const type=typeFor(q.pl,q.geometry,opts.typeOfMark),group=q.pl.scheme_group&&GROUPS[q.pl.scheme_group]?q.pl.scheme_group:type?type.group:groupFor(q.pl.mark,q.geometry);
  elements.push({key:"p"+c.info.page+"s"+c.info.index+"e"+q.i,mark:q.pl.mark,name:q.pl.name||type?.name||markCode(q.pl.mark)?.name||"",type_key:type?.key||"",type_name:type?.name||"",geometry_type:q.geometry,x_mm:q.x,y_mm:q.y,
   x2_mm:q.geometry==="column"?undefined:q.x2,y2_mm:q.geometry==="column"?undefined:q.y2,
   z0_mm:z0,z1_mm:z1,group,group_label:GROUPS[group],profile:q.cat?.profile||"",profile_standard:q.cat?.profile_standard||"",...(q.cat?.steel?{steel:q.cat.steel}:{}),doc:scopeOf(c.info.docType,catalog.multi?c.info.volume:""),length_mm:q.cat?.length_mm??null,
   ...(()=>{const j=withCut(q.pl.joint||joints(c.info),c.info.page,q.pl.mark,q.geometry==="column"?0:Math.hypot(q.x2-q.x,q.y2-q.y),q.pl.section_view);return j||q.cat?.fasteners?{joint:withFasteners(j,q.cat?.fasteners)}:{}})(),
   levels,...fromDrawing(c,q.pl),scheme:c.info.title,confidence:"low",
   note:[...(q.pl.notes||[]),note,q.change?.note,...(q.guess||[])].filter(Boolean).join("; ")})
 };
 // A dog-leg stair read from its own plan (ГПЭС М1.25): the lower flight from the ground to the landing, the upper one
 // from it to the top. Each rises its length by its mark's sheets times the sine of the slope written on the sheet (else
 // 45°), or its run on the plan times the tangent; the top is the level of the sheet nearest their sum (within a
 // quarter of it), the landing parts the rise as the flights do.
 const legs=new Map();
 const stairLevels=c=>{
  if(legs.has(c.scheme))return legs.get(c.scheme);
  const fl=c.scheme.placements.filter(p=>p.flight?.stair==="dog-leg").sort((a,b)=>a.flight.order-b.flight.order);
  let out=null;
  if(fl.length===2){
   const deg=fl[0].flight.slope_deg||45,a=deg*Math.PI/180;
   const rise=fl.map(p=>{const run=p.flight.run_mm||0,len=catalog.get(markKey(scopeOf(c.info.docType,catalog.multi?c.info.volume:""),p.mark))?.length_mm;
    return len>0&&len*Math.cos(a)>=run*0.7&&len*Math.cos(a)<=run*1.6?{v:len*Math.sin(a),by:"length"}:{v:run*Math.tan(a),by:"run"}});
   const sum=rise[0].v+rise[1].v,page=(draft.pages||[]).find(p=>p.page===c.info.page);
   const L=[...new Set([...(c.structureLevels||[]),...(page?.levelMarks||[])])].filter(v=>Number.isFinite(v)&&v>0);
   const near=L.reduce((m,v)=>m===null||Math.abs(v-sum)<Math.abs(m-sum)?v:m,null);
   if(sum>0){const top=near!==null&&Math.abs(near-sum)<=sum*0.25?near:Math.round(sum/10)*10;
    out={base:0,top,landing:Math.round(top*rise[0].v/sum/10)*10,
     from:"двухмаршевая лестница: уклон "+deg+"°"+(fl[0].flight.slope_deg?" (по листу)":" (принят)")+", подъём маршей по "+(rise.every(r=>r.by==="length")?"длине марок":"заложению на плане")+(near===top?", верх — отметка листа":", верх по маршам")}}
  }
  legs.set(c.scheme,out);return out
 };
 for(const c of placed){
  if(merged.rejected.includes(c.scheme)){
   c.info.place=false;c.info.reason="Оси схемы не совпадают с основной сеткой";continue
  }
  // Beams sit at one level, so equal marks are valid; columns are checked per element.
  const schemeLevels=Number.isFinite(c.info.z0_mm)&&Number.isFinite(c.info.z1_mm)&&c.info.z1_mm>=c.info.z0_mm;
  let missing=0;
  const off=merged.offsets.get(c.scheme),changes=new Map((c.decision?.changes||[]).map(x=>[x.i,x]));
  const pending=[],first=elements.length;
  // A beam of a plan without levels of its own whose section shows it at several levels of the same place (the brackets
  // of a duct shaft, КМ1 л.35: Кр2 at +8,400, +11,250, +16,750) is one element at each of them.
  const stackOf=pl=>{if(pl.geometry_type!=="beam"||Number.isFinite(pl.z0_mm)||c.scheme.kind==="verified"||c.scheme.kind==="ar"||Number.isFinite(c.scheme.levelNotes?.z1_mm))return null;
   const st=catalog.get(markKey(scopeOf(c.info.docType,catalog.multi?c.info.volume:""),pl.mark))?.section_stack_mm;return st?.length>=2?st:null};
  // A bracket placed by the frame of its plan (one frame for «Кр 1, Кр 2, Кр 3»): as long as the view of its own mark
  // («Элемент Кр1» 1260 of the frame 2460), from the end at the wall — the end nearer its row of axes.
  const boxLen=pl=>{if(!(pl.box_mm>0)||!Number.isFinite(pl.x2_mm))return pl;const L=catalog.get(markKey(scopeOf(c.info.docType,catalog.multi?c.info.volume:""),pl.mark))?.length_mm;
   const run=Math.hypot(pl.x2_mm-pl.x_mm,pl.y2_mm-pl.y_mm);if(!(L>300&&L<run-50))return pl;
   const vert=Math.abs(pl.x2_mm-pl.x_mm)<Math.abs(pl.y2_mm-pl.y_mm),rows=cumulative(vert?c.scheme.spansY||[]:c.scheme.spansX||[]);
   const gap=v=>Math.min(...(rows.length?rows:[0]).map(r=>Math.abs(r-v))),a=vert?pl.y_mm:pl.x_mm,b=vert?pl.y2_mm:pl.x2_mm;
   const [n,f]=gap(a)<=gap(b)?[a,b]:[b,a],e=Math.round(n+Math.sign(f-n)*L);
   return vert?{...pl,y_mm:n,y2_mm:e}:{...pl,x_mm:n,x2_mm:e}};
  c.scheme.placements.map(boxLen).flatMap(pl=>{const st=stackOf(pl);return st?st.map(z=>({...pl,z0_mm:z,z1_mm:z,levels_from:"разрез (одна из отметок марки)"})):[pl]}).forEach((pl,i)=>{
   const change=changes.get(i);
   if(change&&change.keep===false){skipped.push({mark:pl.mark,page:c.info.page,reason:change.note||"Исключено ИИ"});return}
   // A member whose place is given by another section (a platform standing on the concrete of АР): not placed
   // until that section is in the set — listed as not placed with the reason, never hung in the air.
   if(pl.needs_doc&&!docTypes.has(pl.needs_doc)){skipped.push({mark:pl.mark,page:c.info.page,reason:"Нужен раздел "+pl.needs_doc+(pl.needs_note?" — "+pl.needs_note:"")});return}
   // Element change first, then the scheme-wide kind chosen by the AI, then the PDF guess.
   const kinds=["column","beam","brace"];
   const geometry=kinds.includes(change?.geometry_type)?change.geometry_type:kinds.includes(c.decision?.geometry_type)?c.decision.geometry_type:pl.geometry_type;
   // A point found in the PDF becomes a member only if its ends were found too.
   // A column, a tank wall and a round plate (bottom, ring platform) stand at one point (the wall at its centre).
   const point=geometry==="column"||geometry==="shell"||geometry==="plate";
   let ends=!point&&pl.x2_mm===undefined?pl.line:null;
   // Everything read is placed: a member whose ends were not found is drawn from its point along the grid, as long as
   // its mark (or 1 m), and marked to be checked.
   const guess=pl.needs_doc?["Место — по разделу "+pl.needs_doc+", проверьте"]:[];
   if(!point&&pl.x2_mm===undefined&&!ends){
    const cat0=catalog.get(markKey(scopeOf(c.info.docType,catalog.multi?c.info.volume:""),pl.mark)),L=cat0?.length_mm>300?cat0.length_mm:1000;
    ends={x_mm:pl.x_mm,y_mm:pl.y_mm,x2_mm:(pl.x_mm||0)+L,y2_mm:pl.y_mm};guess.push("Концы не найдены — поставлен условно от надписи, проверьте")
   }
   // Heights: AI per element, then the mark's assembly drawing, then the scheme (typed or AI).
   const cat=catalog.get(markKey(scopeOf(c.info.docType,catalog.multi?c.info.volume:""),pl.mark));
   // The name the mark's own sheet gives it (kept on the scheme's copy only).
   if(!pl.name&&cat?.name)pl={...pl,name:cat.name};
   // (a tier «П31-1» with no name of its own: the name of its mark «П31» on its assembly sheet — «Колонна», not the
   // ГОСТ letter's «Прогон»: the letter П of the 053 КМД is the set's own (штамп «Монтажная схема "П"»), and a column
   // named «Прогон» was dropped as a purlin off the frame — П31-1/П31-2 053 МС л.1.4 at К5 03/К)
   if(!pl.name&&/-\d{1,2}$/u.test(String(pl.mark||""))){const bc=catalog.get(markKey(scopeOf(c.info.docType,catalog.multi?c.info.volume:""),String(pl.mark).replace(/-\d{1,2}$/u,"")));if(bc?.name)pl={...pl,name:bc.name}}
   // A bare number read as a mark by the index of the notes that no sheet of the set knows, while the set's sheets
   // know marks of that index (a small size on a shelf looks the same): not placed, listed with the reason.
   if(pl.by_index&&!cat&&indexed(pl.by_index)>=5){skipped.push({mark:pl.mark,page:c.info.page,reason:"Марки нет на листах комплекта — вероятно, это размер, проверьте"});return}
   // A column labelled under its line on the elevation of a wall (the girts' scheme) is read as a member along the wall;
   // the plan of columns places it.
   const named=pl.name?ST.typeByName(pl.name):null;
   if(c.scheme.kind==="elevation"&&named?.geometry==="column"&&geometry!=="column"&&planColumns.has(pl.mark)){skipped.push({mark:pl.mark,page:c.info.page,reason:"Колонна на развёртке стены — поставлена по схеме колонн"});return}
   // A tie, a purlin or a spacer of a roof plan read at a point (its label by a column symbol, its line not found) is
   // not a post standing from the ground up into the roof: listed as not placed, to be put in by hand.
   if(geometry==="column"&&!c.scheme.kind&&ROOF.test(String(c.info.title||""))&&named&&named.geometry!=="column"&&["ties","purlins","spacers","braces"].includes(named.group)){skipped.push({mark:pl.mark,page:c.info.page,reason:"На схеме покрытия найдено точкой, а по названию это «"+pl.name+"» — линия не найдена, поставьте вручную"});return}
   // The name the sheets give and the drawing disagree (a «Балка площадки» labelled at a small square): placed as
   // drawn, said.
   if(named&&!c.scheme.kind&&(named.geometry==="column")!==(geometry==="column")&&["column","beam"].includes(named.geometry))guess.push("По названию «"+pl.name+"» — "+(named.geometry==="column"?"колонна/стойка":"балка")+", на схеме найдено "+(geometry==="column"?"точкой":"линией")+" — проверьте");
   const own=change&&!c.info.manual&&Number.isFinite(change.z0_mm)&&Number.isFinite(change.z1_mm);
   // An elevation gives every member its own heights.
   let drawn=!own&&Number.isFinite(pl.z0_mm)&&Number.isFinite(pl.z1_mm)?{z0:pl.z0_mm,z1:pl.z1_mm,from:pl.levels_from||"развёртка"}:null;
   // (a column Claude placed from its foot to a top of its own, the assembly sheet of the mark giving that foot and
   // another top: the sheet's — 053 МС л.1.1 П42 Claude +11,220…+18,980, its sheet 053 КМД л.29 +11,220…+18,860)
   if(drawn&&c.info.key==="claude"&&geometry==="column"&&cat?.levelsFrom==="PDF"&&Number.isFinite(cat.z0_mm)&&Number.isFinite(cat.z1_mm)&&cat.z1_mm-cat.z0_mm>1000){
    const lo=Math.min(drawn.z0,drawn.z1),hi=Math.max(drawn.z0,drawn.z1);
    if(Math.abs(lo-cat.z0_mm)<=50&&hi!==cat.z1_mm&&Math.abs(hi-cat.z1_mm)<=Math.max(300,(cat.z1_mm-cat.z0_mm)*.05))drawn={z0:cat.z0_mm,z1:cat.z1_mm,from:"сборочный лист марки"}}
   // Bracing drawn on a plan lies in the plane of the beams: its height is a beam level.
   const levelKind=geometry==="brace"&&c.scheme.kind!=="elevation"?"beam":geometry;
   // A structure on its own sheets: the level of its sheets, not that of the same mark elsewhere in the volume.
   const sheetLevel=!own&&!drawn&&Number.isFinite(c.structureLevel)?(geometry==="column"?{z0:0,z1:c.structureLevel,from:"отметки листов конструкции",zeroBase:true}:{z0:c.structureLevel,z1:c.structureLevel,from:"отметки листов конструкции"}):null;
   // A stair flight climbs from its tier to the next level of the structure (or, on the top plan, arrives there from
   // the level below); flights without a tier follow one another up the levels of the structure's sheets.
   let flightLevel=null;
   // A dog-leg stair read from its own plan: its flights, landing and railings at the stair's levels.
   const leg=!own&&(pl.flight?.stair==="dog-leg"||pl.stair)?stairLevels(c):null;
   if(leg){const k=pl.flight?.stair==="dog-leg"?pl.flight.order:pl.stair==="flight"?pl.stair_flight:null;
    flightLevel=k===0?{z0:leg.base,z1:leg.landing}:k===1?{z0:leg.landing,z1:leg.top}:pl.stair==="landing"?{z0:leg.landing,z1:leg.landing}:pl.stair==="top"?{z0:leg.top,z1:leg.top}:null;
    if(flightLevel)flightLevel.from=leg.from}
   if(pl.flight&&!own&&!flightLevel){
    const L=c.structureLevels||[0,...[c.structureLevel,c.scheme.levelNotes?.z1_mm].filter(Number.isFinite)];
    const f=pl.flight,t=f.tier,above=z=>L.find(v=>v>z),below=z=>[...L].reverse().find(v=>v<z);
    const pick=v=>!Array.isArray(v)||!v.length?null:Number.isFinite(t)?v.reduce((a,b)=>Math.abs(b-t)<Math.abs(a-t)?b:a):v[0];
    // The marks of the landings at its ends. A flight going up from its landing toward a lower mark is cut by the plan:
    // that mark is of the landing below, seen under the cut, and the flight climbs to the next level of the structure.
    const a=pick(f.from_mm),b=pick(f.to_mm);
    if(a!==null&&b!==null&&b>a)flightLevel={z0:a,z1:b};
    else if(a!==null){
     const up=above(a);
     if(up!==undefined)flightLevel={z0:a,z1:up};
     else if(L.length>=2&&b!==null){skipped.push({mark:pl.mark,page:c.info.page,reason:"Марш выше верхней отметки конструкции ("+a+") — не ставится, проверьте по разрезу"});return}
    }
    else if(b!==null){const down=below(b);if(down!==undefined)flightLevel={z0:down,z1:b}}
    if(flightLevel)flightLevel.from="отметки площадок на схеме";
    else{
     // Without marks: from its tier to the next level (or, on the top plan, from the level below to it); the plan of
     // one level is reached from the level below; flights without either follow one another up the levels.
     const T=c.scheme.framed?.levels_mm||[];
     if(Number.isFinite(t)){const up=above(t),down=below(t);flightLevel=up!==undefined?{z0:t,z1:up}:down!==undefined?{z0:down,z1:t}:null}
     else if(T.length===1&&below(T[0])!==undefined)flightLevel={z0:below(T[0]),z1:T[0]};
     else if(L.length>=2){const i=Math.min(f.order,L.length-2);flightLevel={z0:L[i],z1:L[i+1]}}
     if(flightLevel)flightLevel.from="уровни листов конструкции"
    }
   }
   // A ladder (стремянка) stands from the lowest to the highest level of its section (ГПЭС М1.27 «4-4»: +0,210 … +7,890).
   const ladder=!own&&!drawn&&(pl.fitting_type==="ladder"||named?.key==="ladder")&&Array.isArray(cat?.section_span_mm)?{z0:cat.section_span_mm[0],z1:cat.section_span_mm[1],from:"разрез (низ и верх стремянки)"}:null;
   let local=own?null:flightLevel||drawn||ladder||sheetLevel||drawingLevels(levelKind,cat,c.scheme.levelNotes,pl.sheet_point_pt);
   // A roof is never at the ground: a beam of a roof plan read under +1,000 (a size of the section taken for its level)
   // takes its level from its neighbours instead. Not the panels of the АР («стены и кровля»): a wall panel stands from
   // its foot drawn on the layout, below ±0,000 too (ИР-71535 Пс-115 from −0,250 lost its height and foot).
   if(local&&levelKind!=="column"&&c.scheme.kind!=="ar"&&ROOF.test(String(c.info.title||""))&&Math.max(local.z0,local.z1)<1000&&!flightLevel)local=null;
   let z0=own?change.z0_mm:local?local.z0:c.info.z0_mm,z1=own?change.z1_mm:local?local.z1:c.info.z1_mm;
   const src=ends||pl;let [x,y]=frameOf(off,src.x_mm,src.y_mm),[x2,y2]=frameOf(off,src.x2_mm??src.x_mm,src.y2_mm??src.y_mm);
   if(!(Number.isFinite(z0)&&Number.isFinite(z1))||(!own&&!local&&!schemeLevels)){
    // Without levels of its own a member takes them from its neighbours (below): it is still placed, to be checked.
    pending.push({pl,i,geometry,cat,change,x,y,x2,y2,guess});
    return
   }
   const inside=v=>v>=-1&&v<=merged.grid.span_x_mm+1,insideY=v=>v>=-1&&v<=merged.grid.span_y_mm+1;
   // A verified scheme also holds what stands beyond the outer axes (canopies, stairs, platforms).
   if(c.scheme.kind!=="verified"&&c.scheme.kind!=="tank"&&c.scheme.kind!=="ar"&&(!inside(x)||!insideY(y)||!point&&(!inside(x2)||!insideY(y2))))guess.push("За крайними осями — проверьте");
   // A size taken from the view where several numbers could be it: the element is «неоднозначно».
   const vague=cat?.length_mm>300&&cat.length_ambiguous?" (размер вида неоднозначен: "+cat.length_ambiguous.join(" или ")+")":"";
   // (a trim of the АР standing up a corner or the side of an opening — arTrims: plumb, its ends one over the other)
   // (nor a plumb member of a verified scheme — the 143 upright brackets Крв of the pipes, КМ1 л.37 and КМ2 л.18, lay aslant
   // 1 m aside, through the beams Бп1 and the columns К7 — pack №662 on the engineer's own data, 02.01.2027)
   // (nor a funnel of the plan of the roof: a point of it — eleven stood pale «Концы совпали — поставлен условно»)
   if(!point&&pl.fitting_type==="funnel"&&Math.hypot(x2-x,y2-y)<1)x2=x+Math.max(100,Number(pl.diameter_mm)||150);
   if(!point&&Math.hypot(x2-x,y2-y)<1&&!(pl.fitting_type==="trim"&&Math.abs(z1-z0)>=100)&&!(c.scheme.kind==="verified"&&Math.abs(z1-z0)>=50)){x2=x+(cat?.length_mm>300?cat.length_mm:1000);guess.push("Концы совпали — поставлен условно"+vague+", проверьте")}
   if(point&&z1<=z0){z1=z0+(cat?.length_mm>300?cat.length_mm:3000);guess.push("Верх не выше низа — высота условная"+vague+", проверьте")}
   const type=typeFor(pl,geometry,opts.typeOfMark);
   const group=pl.scheme_group&&GROUPS[pl.scheme_group]?pl.scheme_group:type?type.group:geometry==="shell"?"tanks":groupFor(pl.mark,geometry);
   // The ridge applies when the member in the section is as long as on the plan (not a beam cut across).
   const plan=Math.hypot(x2-x,y2-y),rg=geometry==="beam"&&local?.ridge&&Math.abs(local.ridge.len-plan)<=plan*0.25?local.ridge:null;
   const ridge=rg?{mid_x_mm:Math.round(x+(x2-x)*rg.t),mid_y_mm:Math.round(y+(y2-y)*rg.t),mid_z_mm:rg.z}:{};
   // (an element of the checked КМ keeps to its own sheets: the parts, holes and fasteners of an assembly sheet of the КМД
   // are of the КМД mark spelled alike — the crane stop У1 of КМ1 л.28 took the parts of the beam У1 of 055 КМД л.1-2, 8
   // places on the engineer's scheme of 25.12.2026)
   const sht=c.scheme.kind==="verified"&&pl.section!=="КМД"?null:cat;
   elements.push({...(pl.held?{claude_held:true}:{}),key:"p"+c.info.page+"s"+c.info.index+"e"+i,mark:pl.mark,name:pl.name||type?.name||markCode(pl.mark)?.name||"",type_key:type?.key||"",type_name:type?.name||"",geometry_type:rg?"bent":geometry,...ridge,
    x_mm:x,y_mm:y,x2_mm:point?undefined:x2,y2_mm:point?undefined:y2,...(geometry==="shell"||geometry==="plate"?{radius_mm:pl.radius_mm,inner_radius_mm:pl.inner_radius_mm,shell_open:pl.shell_open,...(pl.cone_rise_mm?{cone_rise_mm:pl.cone_rise_mm}:{}),...(pl.sector_deg>0?{sector_start_deg:pl.sector_start_deg,sector_deg:pl.sector_deg}:{})}:{}),...(pl.fitting_type?{fitting_type:pl.fitting_type,diameter_mm:pl.diameter_mm}:{}),...(pl.layout&&typeof pl.layout==="object"?{layout:pl.layout}:{}),
    z0_mm:geometry==="beam"&&!drawn&&!flightLevel?z1:z0,z1_mm:z1,group,group_label:GROUPS[group],
    // A verified scheme carries its own profiles and truss lattices.
    profile:pl.profile||cat?.profile||"",profile_standard:pl.profile?"":cat?.profile_standard||"",...(pl.steel||cat?.steel?{steel:pl.steel||cat.steel}:{}),...(pl.truss?{truss:pl.truss.kind==="frame"&&(cat?.profile||cat?.parts?.rows?.length)?{...pl.truss,members:frameProfiles(pl.truss.members,cat)}:pl.truss}:{}),...(pl.nodes?{nodes:pl.nodes}:{}),...(pl.base&&typeof pl.base==="object"?{base:pl.base}:{}),...(Number(pl.rotation_deg)?{rotation_deg:Number(pl.rotation_deg)}:geometry==="column"&&symbolTurn(pl.web_dir,off)?{rotation_deg:90}:{}),...(geometry==="column"&&pl.section_cross?{section_cross:true}:{}),...(pl.flat?{flat:true}:{}),...(pl.register_add?{register_add:String(pl.register_add).slice(0,300)}:{}),...(pl.register_kg>0?{register_kg:Number(pl.register_kg)}:{}),...(pl.deck?{deck:String(pl.deck).slice(0,80)}:{}),...(pl.tie?{tie:pl.tie}:c.framedOn?.tie?{tie:c.framedOn.tie}:{}),...(pl.ms_view?{ms_view:true}:{}),...(pl.v_half?{v_half:true,split_from:String(pl.split_from||"X "+normMark(pl.mark))}:{}),...(()=>{const j=withCut(pl.joint||joints(c.info),c.info.page,pl.mark,point?0:Math.hypot(x2-x,y2-y),pl.section_view);return j||sht?.fasteners?{joint:withFasteners(j,sht?.fasteners)}:{}})(),...(sht?.drill?{drill:sht.drill}:{}),...(sht?.cuts?{cuts:sht.cuts}:{}),...(sht?.parts?{parts:sht.parts}:{}),...(sht?.plates?{plates:sht.plates}:{}),...(sht?.place?{place:sht.place}:{}),...(sht?.bevels?{bevels:sht.bevels}:{}),doc:scopeOf(c.info.docType,catalog.multi?c.info.volume:""),length_mm:cat?.length_mm??null,levels:own?"Claude":local?local.from:"схема",...(!own&&local?.zeroBase?{z0_assumed:true}:{}),
    ...fromDrawing(c,pl),...(!c.info.page&&pl.sheet?{source_sheet:String(pl.sheet)}:{}),...(pl.section?{section:pl.section}:{}),scheme:c.info.title,confidence:pl.confidence,note:[...(pl.notes||[]),change?.note,...guess].filter(Boolean).join("; ")})
  });
  // Bracing and secondary members meet the beams of the same plan: their ends take those beams' levels.
  const beams=elements.slice(first).filter(e=>e.geometry_type!=="column");
  const levelAt=(x,y)=>{
   let best=null;
   for(const b of beams){
    const vx=b.x2_mm-b.x_mm,vy=b.y2_mm-b.y_mm,l2=vx*vx+vy*vy||1,t=Math.max(0,Math.min(1,((x-b.x_mm)*vx+(y-b.y_mm)*vy)/l2));
    const d=Math.hypot(b.x_mm+vx*t-x,b.y_mm+vy*t-y);
    if(d<=400&&(!best||d<best.d))best={d,z:b.z0_mm+(b.z1_mm-b.z0_mm)*t}
   }
   return best?Math.round(best.z/10)*10:null
  };
  // Columns: a column of the same plan with levels (columns of one frame share base and top). Marks numbered next
  // to it (К184 for К185) come first, then columns on the same grid line, then the nearest.
  const columns=elements.slice(first).filter(e=>e.geometry_type==="column");
  const family=m=>{const r=/^(\D+)(\d+)/u.exec(normMark(m)||"");return r?{p:r[1],n:Number(r[2])}:null};
  const columnAt=(x,y,mark)=>{
   const f=family(mark);let best=null;
   for(const e of columns){
    const d=Math.hypot(e.x_mm-x,e.y_mm-y);if(d>24000)continue;
    const g=family(e.mark),near=f&&g&&f.p===g.p&&Math.abs(f.n-g.n)<=3,line=Math.abs(e.x_mm-x)<1||Math.abs(e.y_mm-y)<1;
    const score=d+(near?0:1e5)+(line?0:3e4);
    if(!best||score<best.score)best={score,z0:e.z0_mm,z1:e.z1_mm}
   }
   return best
  };
  const schemeMode=geometry=>{
   const col=geometry==="column",same=elements.slice(first).filter(e=>(e.geometry_type==="column")===col&&!e.fitting_type&&e.levels!=="схема"&&!WEAK_LEVELS.test(String(e.levels||"")));
   if(same.length<3)return null;
   const count=new Map();for(const e of same){const k=col?e.z0_mm+"|"+e.z1_mm:String(e.z1_mm);count.set(k,(count.get(k)||0)+1)}
   const [k,n]=[...count].sort((a,b)=>b[1]-a[1])[0];
   if(n<3||n<same.length*0.4)return null;
   const [a,b]=k.split("|").map(Number);return col?{z0:a,z1:b}:{z0:a,z1:a}
  };
  // Last resort: the usual levels of that kind on the whole set, so that the element is in the scheme to be corrected.
  const inside=v=>v>=-1&&v<=merged.grid.span_x_mm+1,insideY=v=>v>=-1&&v<=merged.grid.span_y_mm+1;
  for(const q of pending){
   if(c.scheme.kind!=="tank"&&(!inside(q.x)||!insideY(q.y)||q.geometry!=="column"&&(!inside(q.x2)||!insideY(q.y2))))q.guess=[...(q.guess||[]),"За крайними осями — проверьте"];
   let z0=null,z1=null,levels="",note="";
   // A bracket or support table without its own level is not a post: the height of the column it is fixed to
   // would draw it as one. It goes to the list of what was not placed, to be put in by hand.
   const kind=typeFor(q.pl,q.geometry,opts.typeOfMark);
   if(q.geometry==="column"&&kind?.group==="brackets"){q.guess=[...(q.guess||[]),"Кронштейн без своей отметки — высота условная, проверьте"];missing++;later.push({c,q});continue}
   // A post of a small structure is not the building column next to it.
   if(q.geometry==="column"&&!c.scheme.local){const n=columnAt(q.x,q.y,q.pl.mark);if(n){z0=n.z0;z1=n.z1;levels="по соседним колоннам";note="Отметки по ближайшей колонне схемы"}}
   else if(c.scheme.kind!=="elevation"){z0=levelAt(q.x,q.y);z1=levelAt(q.x2,q.y2);levels="по соседним балкам";note="Отметки по балкам, к которым примыкает"}
   // The posts of a small structure (a porch: «Схема расположения стоек» beside «… балок на отм. +2,100» on one sheet)
   // stand from ±0.000 up to the beams of the same sheet.
   // Its purlins («Схема расположения прогонов покрытия» beside «… элементов покрытия на отм. +2,200») lie at the level
   // of the cover plan of the same sheet.
   if((z0===null||z1===null)&&c.scheme.local&&!Number.isFinite(c.scheme.levelNotes?.z1_mm)){
    const top=((draft.pages||[]).find(p=>p.page===c.info.page)?.schemes||[]).filter(o=>o!==c.scheme&&o.local&&Number.isFinite(o.levelNotes?.z1_mm)).map(o=>o.levelNotes.z1_mm).sort((a,b)=>q.geometry==="column"?a-b:b-a)[0];
    if(Number.isFinite(top)&&top>0){
     if(q.geometry==="column"){z0=0;z1=top;levels="по балкам листа";note="Низ ±0,000, верх — отметка балок этого листа, проверьте"}
     else{z0=z1=top;levels="по схеме того же листа";note="Отметка — по схеме того же листа, проверьте"}
    }
   }
   // The level most members of the same scheme have from the drawings (the beams of a box roof at +4,510): a member
   // without its own takes it before the typical level of the whole set.
   if(z0===null||z1===null){const m=schemeMode(q.geometry);if(m){z0=m.z0;z1=m.z1;levels="как у большинства в схеме";note="Отметки — как у большинства "+(q.geometry==="column"?"колонн":"балок")+" этой схемы, проверьте"}}
   if(z0===null||z1===null){
    // Typical levels are taken once every scheme has been read (below), whatever the order of the sheets.
    missing++;later.push({c,q});continue
   }
   push(c,q,z0,z1,levels,note)
  }
 }
 // Several passes: columns placed with typical levels give the beams theirs, and the other way round.
 for(let pass=0,left=later;pass<3&&left.length;pass++){
  const next=[];
  for(const item of left){
   const {c,q}=item,u=usual(q.geometry==="brace"?"beam":q.geometry);
   if(!u){next.push(item);continue}
   push(c,q,q.geometry==="column"?u.z0:u.z1,u.z1,"нет отметок","Отметок нет — поставлены типовые для такого элемента, укажите низ и верх")
  }
  if(next.length===left.length||pass===2){for(const {c,q} of next)push(c,q,q.geometry==="column"?0:3000,3000,"нет отметок","Отметок нет ни у схемы, ни у таких элементов — поставлен условно (0…3000), укажите низ и верх");break}
  left=next
 }
 // A truss with its geometric scheme is seated by it: the end over the column named at the left of the scheme (К1 of
 // «К1 … К2») is its left end, and the bottom chord there rests on the top of that column (or on the bottom chord of a
 // supporting truss). Trusses of the same direction whose ends name no column take the direction of their neighbours.
 msMirror(elements,catalog);
 heldByClaude(elements);
 seatTrusses(elements,catalog);
 seatOnChords(elements);
 sectionOutliers(elements);
 roofProfiles(elements,draft,merged);
 roofOnColumns(elements);
 purlinsOnBeams(elements);
 hangTracks(elements);
 relevelNeighbours(elements);
 oneLadder(elements,skipped);
 // What is still without levels of its own after all that, per scheme: to be checked.
 const unlevelled=new Map();
 for(const e of elements){if(e.levels!=="нет отметок")continue;const k=(e.file?e.file+", лист "+e.sheet:"Лист "+e.page)+" · "+e.scheme;unlevelled.set(k,(unlevelled.get(k)||0)+1)}
 for(const [k,n] of unlevelled)problems.push(k+": "+n+" эл. без своих отметок — поставлены типовые, проверьте низ и верх");
 // A deck from the location plan without a level lies on the members drawn inside its outline (a porch roof, the
 // beams of a platform read from its own sheet): at the top most of them share.
 for(const e of elements){
  if(e.fitting_type!=="deck"||!/Отметка не найдена/.test(e.note||""))continue;
  const half=(Number(e.diameter_mm)||0)/2,x0=Math.min(e.x_mm,e.x2_mm)-(e.x_mm===e.x2_mm?half:0)-200,x1=Math.max(e.x_mm,e.x2_mm)+(e.x_mm===e.x2_mm?half:0)+200;
  const y0=Math.min(e.y_mm,e.y2_mm)-(e.y_mm===e.y2_mm?half:0)-200,y1=Math.max(e.y_mm,e.y2_mm)+(e.y_mm===e.y2_mm?half:0)+200;
  const inside=elements.filter(o=>o!==e&&o.fitting_type!=="deck"&&[[o.x_mm,o.y_mm],[o.x2_mm??o.x_mm,o.y2_mm??o.y_mm]].every(([x,y])=>x>=x0&&x<=x1&&y>=y0&&y<=y1));
  if(inside.length<2)continue;
  // The level most members inside share: a wall column passing the outline does not lift a porch roof.
  const count=new Map();for(const o of inside){const z=Math.max(o.z0_mm,o.z1_mm);count.set(z,(count.get(z)||0)+1)}
  const [top,many]=[...count].sort((a,b)=>b[1]-a[1]||a[0]-b[0])[0];
  if(!(top>0)||many<3)continue;
  e.z0_mm=e.z1_mm=top;e.levels="по конструкциям под ним";
  e.note=e.note.replace(/Отметка не найдена на схеме — поставлено на ±0,000, проверьте/,"Отметка — верх конструкций в контуре ("+(top/1000).toFixed(3).replace(".",",")+")")
 }
 raiseVerticalBraces(elements);
 trimGuardPosts(elements);
 // Purlins rest on the frames of their sheet: a purlin running more than a metre past the outer column line of the
 // same volume (around it) has been traced into an axis or a dimension line beyond it, and is cut back to that column line.
 for(const e of elements){
  if(e.group!=="purlins"||e.geometry_type!=="beam"||e.levels==="проверено инженером")continue;
  const along=Math.abs(e.x2_mm-e.x_mm)>=Math.abs(e.y2_mm-e.y_mm)?["x_mm","x2_mm"]:["y_mm","y2_mm"],k=along[0];
  const [a,b]=along,flip=e[a]>e[b],s0=flip?b:a,s1=flip?a:b,kk=k==="x_mm"?"y_mm":"x_mm";
  const near=elements.filter(c=>c.geometry_type==="column"&&c.doc===e.doc&&c[k]>=e[s0]-3000&&c[k]<=e[s1]+3000);
  if(!near.length||e[kk]<Math.min(...near.map(c=>c[kk]))-6500||e[kk]>Math.max(...near.map(c=>c[kk]))+6500)continue;
  const lines=[...new Set(near.map(c=>Math.round(c[k])))];
  if(lines.length<2)continue;
  const lo=Math.min(...lines),hi=Math.max(...lines);
  if(e[s1]<lo||e[s0]>hi)continue;
  const cut=[];if(e[s0]<lo-1000){e[s0]=lo;cut.push("начало")}if(e[s1]>hi+1000){e[s1]=hi;cut.push("конец")}
  if(cut.length)e.note=[e.note,"Обрезан по крайней колонне листа ("+cut.join(", ")+") — проверьте"].filter(Boolean).join("; ")
 }
 // The same element is often drawn on two sheets. Shields of a roof share the centre: their sectors tell them apart.
 // (by both levels: the two halves of a cross meet at the same point in plan and at its middle level — П140 053 МС 1.2)
 const unique=[],seen=new Set();
 for(const e of elements){
  const k=[normMark(e.mark),e.geometry_type,Math.round(e.x_mm/100),Math.round(e.y_mm/100),Math.round((e.x2_mm??0)/100),Math.round((e.y2_mm??0)/100),Math.round(e.z0_mm/100),Math.round((e.z1_mm??e.z0_mm)/100),Math.round((e.radius_mm||0)/100),e.sector_deg>0?Math.round(e.sector_start_deg):""].join("|");
  // A verified scheme is one drawing: its close members (lattice of a two-branch column, rails) are all real.
  // (and it is no repeat for the other drawings of the analysis either: the КМД read with it is its own layer)
  if(e.levels==="проверено инженером"){unique.push(e);continue}
  if(seen.has(k)){skipped.push({mark:e.mark,page:e.page,reason:"Повтор на другом листе"});continue}
  seen.add(k);unique.push(e)
 }
 // A flight is drawn on two plans (going up from one, arriving at the next): one of them.
 const flights=unique.filter(e=>e.fitting_type==="flight"),again=new Set();
 flights.forEach((e,i)=>{if(flights.slice(0,i).some(o=>!again.has(o)&&o.z0_mm===e.z0_mm&&o.z1_mm===e.z1_mm&&Math.hypot(o.x_mm-e.x_mm,o.y_mm-e.y_mm)<=400&&Math.hypot(o.x2_mm-e.x2_mm,o.y2_mm-e.y2_mm)<=400)){again.add(e);skipped.push({mark:e.mark,page:e.page,reason:"Марш показан и на соседнем плане"})}});
 if(again.size)unique.splice(0,unique.length,...unique.filter(e=>!again.has(e)));
 // A column drawn on two sheets can land a little apart (a sheet tied to the grid less exactly): of two columns of one
 // mark from different sheets closer than 2.5 m at one level, the one farther from an axis crossing is the repeat
 // (closer than 0.3 m they are one column whatever the crossing).
 const xs=[...merged.posX.values()].map(Number),ys=[...merged.posY.values()].map(Number);
 const off=e=>Math.hypot(Math.min(...xs.map(v=>Math.abs(v-e.x_mm))),Math.min(...ys.map(v=>Math.abs(v-e.y_mm))));
 const cols=unique.filter(e=>e.geometry_type==="column"&&xs.length&&ys.length),drop=new Set();
 for(const a of cols)for(const b of cols){
  if(a===b||drop.has(a)||drop.has(b)||a.page===b.page&&a.file===b.file||normMark(a.mark)!==normMark(b.mark)||a.doc!==b.doc)continue;
  if(Math.hypot(a.x_mm-b.x_mm,a.y_mm-b.y_mm)>=2500||Math.abs(a.z0_mm-b.z0_mm)>100)continue;
  // (a member of the checked scheme is no repeat of a column read off another drawing of the analysis, nor that one of
  // it: the КМД reading has its own layer — Ст1 of the stair wall on 03 КМ2 л.14 gave way to the Ст1 of the «Промежут.
  // монт. схема (по КМ2)» 1 m off, four of the fourteen were gone once the КМД was read with the checked КМ, 12.12.2026)
  if(a.levels==="проверено инженером"||b.levels==="проверено инженером")continue;
  const [oa,ob]=[off(a),off(b)];if(Math.abs(oa-ob)<200&&Math.hypot(a.x_mm-b.x_mm,a.y_mm-b.y_mm)>=300)continue;
  const worse=oa>ob?a:b;drop.add(worse);skipped.push({mark:worse.mark,page:worse.page,reason:"Повтор на другом листе (смещён от осей)"})
 }
 if(drop.size)unique.splice(0,unique.length,...unique.filter(e=>!drop.has(e)));
 // Sandwich panels and the trims are placed by АР only (the engineer: «сэндвич-панели не показывай без ар»): without АР
 // in the set they are listed as not placed, with the reason.
 if(!docTypes.has("АР")){const off=new Set(unique.filter(e=>ST.byKey.get(e.type_key)?.needs==="АР"));
  for(const e of off)skipped.push({mark:e.mark,page:e.page,reason:"Нужен раздел АР — сэндвич-панели и доборные элементы ставятся по АР"});
  if(off.size)unique.splice(0,unique.length,...unique.filter(e=>!off.has(e)))}
 {const tm=tierParts(draft).marks;
  if(tm.size){const kmCols=unique.filter(e=>e.geometry_type==="column"&&!tm.has(normMark(e.mark)));
   const gone=new Set(unique.filter(e=>e.geometry_type==="column"&&tm.has(normMark(e.mark))&&kmCols.some(c=>Math.hypot(c.x_mm-e.x_mm,c.y_mm-e.y_mm)<=1600)));
   for(const e of gone)skipped.push({mark:e.mark,page:e.page,reason:"Ярусы колонны КМ на этом месте — листы КМД ярусов на колонне КМ"});
   if(gone.size)unique.splice(0,unique.length,...unique.filter(e=>!gone.has(e)))}}
 // A column of the plan standing on a section symbol of another plan of the set with no mark (the columns drawn for
 // reference — 055-2026 КМД М1.3, the I's along the rows and the cross by the ladder at Е): turned and of the cross section
 // as the symbol is drawn, unless its own sheet or the engineer gave it a turn (planSymbols, the engineer 07.12.2026).
 {const syms=[];for(const c of placed){if(c.scheme.kind==="verified")continue;const off=merged.offsets.get(c.scheme);if(!off)continue;
   for(const q of c.scheme.column_symbols||[]){const [x,y]=frameOf(off,q.x_mm,q.y_mm);syms.push({x,y,turn:symbolTurn(q.web,off),cross:Boolean(q.cross)})}}
  const ver=new Set(placed.filter(c=>c.scheme.kind==="verified").map(c=>"p"+c.info.page+"s"+c.info.index+"e"));
  if(syms.length)for(const e of unique){
   if(e.geometry_type!=="column"||e.fitting_type||e.column||Number(e.rotation_deg)||e.section_cross||[...ver].some(k=>String(e.key||"").startsWith(k)))continue;
   let best=null;for(const q of syms){const d=Math.hypot(q.x-e.x_mm,q.y-e.y_mm);if(d<=250&&(!best||d<best.d))best={d,q}}
   if(!best)continue;if(best.q.turn)e.rotation_deg=90;if(best.q.cross)e.section_cross=true}}
 // The columns of the building beside drawn on a plan of the set with no mark — the I's on the axes of that building
 // («К», «К/1», «12») or on its rows («1», «2», «3»): 055-2026 КМД М1.1 ИР-71535, the shop ММА at «Й»/«К» rows 1…3 and
 // «К/1» rows 1Б…2Б (the engineer 09.12.2026 «это колонны сущ цеха»). Each — a column of that building (existing_column:
 // not metal, out of the weights, marks and checks, drawn as concrete under the roof of the building it stands in), one
 // per place, not where a marked column of the set or such a column already stands.
 {const ex=unique.filter(e=>e.type_key==="existing_column"),proto=ex[0],add=[];
  for(const c of placed){if(c.scheme.kind==="verified"||!(c.scheme.column_symbols||[]).length)continue;const off=merged.offsets.get(c.scheme);if(!off)continue;
   const oa=c.scheme.otherAxes?.axes||[],V=oa.filter(a=>a.orient==="V"),H=oa.filter(a=>a.orient==="H");if(!oa.length)continue;
   for(const q of c.scheme.column_symbols){const v=V.find(a=>Math.abs(a.mm-q.x_mm)<=60),h=H.find(a=>Math.abs(a.mm-q.y_mm)<=60);if(!v&&!h)continue;
    const [x,y]=frameOf(off,q.x_mm,q.y_mm);
    if(unique.some(e=>e.geometry_type==="column"&&Math.hypot(e.x_mm-x,e.y_mm-y)<=600)||add.some(e=>Math.hypot(e.x_mm-x,e.y_mm-y)<=300))continue;
    const z0=proto?Number(proto.z0_mm)||0:-100,z1=proto?Math.max(...ex.map(e=>Number(e.z1_mm)||0)):6000;
    add.push({mark:proto?.mark||"Колонна сущ.",name:proto?.name||"Колонна существующего здания (условно, бетон)",type_key:"existing_column",fitting_type:"building",geometry_type:"column",
     page:c.info.page,source_page:c.info.page,...(()=>{const pg=(draft.pages||[]).find(o=>o.page===c.info.page);return pg?{file:pg.sourceName||"",source_file:pg.sourceName||"",sheet:String(pg.pdfPage||pg.page)}:{}})(),sheet_point_pt:q.sheet_point_pt,x_mm:Math.round(x),y_mm:Math.round(y),z0_mm:z0,z1_mm:z1,
     axis_x:v?.name||"",axis_y:h?.name||"",confidence:"medium",layout:{column:{w_mm:400,d_mm:400}},key:"exsym:"+c.info.page+":"+Math.round(x)+":"+Math.round(y),
     notes:["План КМД: колонна соседнего здания без марки"+(v?" по оси «"+v.name+"»":"")+(h?" в ряду «"+h.name+"»":"")+" — условно, бетон, до кровли своего здания, не металл, вне веса и проверок"]})}}
  if(add.length)unique.push(...add)}
 // The engineer, 19.12.2026 «убери колонны сущ цеха в кмд»: the columns of the building beside are not placed at all — none
 // of the plan of the КМД, none of its views (`exGone`).
 for(let i=unique.length-1;i>=0;i--)if(unique[i]&&unique[i].type_key==="existing_column")unique.splice(i,1);
 // (the КМ only as the checked scheme, the КМД read with it: the КМД goes onto the members of the КМ by place after the
 // placement as when it is read alone — the two-branch columns with their lattice, the columns «ждёт сборочный лист»)
 const byPlace=kmChecked?undefined:kmdByPlace(unique,draft,merged);
 // КМ и КМД — два отдельных слоя схемы (решение инженера 05.12.2026: «разделим и сделаем отдельно КМ и КМД», «не только
 // в ведомости, а всю схему саму», «отключаю АР и КМ, показывается только КМД»): лист КМД, найденный по месту на элементе
 // КМ (его ярус, его длина), не ложится на этот элемент — элемент КМ остаётся как в КМ, а рядом свой элемент КМД той же
 // геометрии со своей маркой, листом и деталями (`kmdApart`), в строке своей марки КМД ведомости; ярусы колонны КМ —
 // элементы КМД, колонна КМ целая.
 kmdApart(unique,byPlace);
 seatBases(unique,draft,merged,catalog);
 seatColumnLattices(unique,merged,catalog);
 seatWallRails(unique,merged,catalog);
 deckFrames(unique,kmChecked?e=>e.levels==="проверено инженером"||e.fitting_type==="deck"&&!e.kmd_copy:null);
 for(const e of unique){const st=instanceStatus(e);e.instance_status=st.status;if(st.reasons.length)e.instance_reasons=st.reasons}
 // What the notes of the set require (steel, bolts, welding, welds, coating, fire, corrosion, loads, norms), each value with
 // the sheets it is written on — src/ai-sheet-details.js
 const requirements={};
 for(const p of draft.pages||[])for(const [k,list] of Object.entries(p.details?.requirements||{})){const to=requirements[k]||(requirements[k]=[]);
  for(const x of list){const sheet=(p.sourceName||"").replace(/\.pdf$/iu,"")+" стр. "+(p.pdfPage||p.page);let r=to.find(y=>y.value===x.value);if(!r){r={value:x.value,text:(x.text||[])[0]||"",sheets:[]};to.push(r)}if(r.sheets.length<6&&!r.sheets.includes(sheet))r.sheets.push(sheet)}}
 return{grid:merged.grid,posX:merged.posX,posY:merged.posY,measured,elements:unique,skipped,schemes:schemeInfo,problems,ready:unique.length>0,catalog,requirements,kmChecked}
}
// The status of a placed element (ТЗ монтажных схем п. 24). «Подтверждено» — the engineer checked it; «вычислено» —
// its place and levels come from the drawings (scheme, section, the mark's sheet, notes, Claude reading the sheet);
// «частично» — something of it is assumed: levels of its neighbours or typical ones, a bottom at ±0,000 nobody wrote,
// ends cut or guessed (the notes «… проверьте»). An element beyond the outer axes is not assumed for that alone.
const WEAK_LEVELS=/^(по соседним|по балкам листа|по схеме того же листа|нет отметок|по конструкциям под ним|как у большинства в схеме)/u;
const SET_BY_HAND=new Set(["проверено инженером","Claude"]);
// Plans of a roof: «Схема расположения элементов покрытия…», «… на уровне верха прогонов», кровля, ригели.
const ROOF=/покрыти|кровл|прогон|ригел|стропил/iu;
const mmText=z=>(z<0?"−":"+")+(Math.abs(z)/1000).toFixed(3).replace(".",",");
// The depth of a section (mm) from the sortament of the general base (ГОСТ tables): null when the profile is unknown.
let sortament=null;
// A welded copy of a rolled I is as deep as the rolled one: «Св.I45ШС1» (written «СВ 145ШС1», its «I» as «1») — 45Ш1.
const WELDED_I=/^(?:Св\.?|Сварной)(?:I|І|1(?=\d{2}(?:ДБ|ДШ|[БШК]))|двутавр)?(\d{2,3}(?:ДБ|ДШ|[БШК]))[СC]?(\d+)$/iu;
function depthOf(e){
 if(!e?.profile)return null;
 const w=WELDED_I.exec(String(e.profile).replace(/\s+/g,"")),name=w?w[1].toUpperCase()+w[2]:String(e.profile);
 try{sortament=sortament||require("./ai-global-kb").createGlobalKnowledge()}catch{return sectionHeight(name)||null}
 const r=sortament.findProfile?.(name,{standard:e.profile_standard||""});
 return r&&r.h_mm>0?Number(r.h_mm):sectionHeight(name)||null
}
// The level of a member at a point of its plan line (a beam broken at the ridge — through its ridge).
function levelAlong(e,x,y){
 const ax=e.x_mm,ay=e.y_mm,bx=e.x2_mm??e.x_mm,by=e.y2_mm??e.y_mm,vx=bx-ax,vy=by-ay,L2=vx*vx+vy*vy||1;
 const t=Math.max(0,Math.min(1,((x-ax)*vx+(y-ay)*vy)/L2));
 if(Number.isFinite(e.mid_z_mm)&&Number.isFinite(e.mid_x_mm)){
  const tm=Math.max(0.01,Math.min(0.99,((e.mid_x_mm-ax)*vx+(e.mid_y_mm-ay)*vy)/L2));
  return t<=tm?e.z0_mm+(e.mid_z_mm-e.z0_mm)*t/tm:e.mid_z_mm+(e.z1_mm-e.mid_z_mm)*(t-tm)/(1-tm)
 }
 return e.z0_mm+(e.z1_mm-e.z0_mm)*t
}
// Where two members cross in plan: the share along each (0…1, a little past the ends allowed), or null when they
// run alongside (less than 45° between them) or miss each other.
function crossing(p,s,reach=300){
 const px=p.x2_mm-p.x_mm,py=p.y2_mm-p.y_mm,sx=s.x2_mm-s.x_mm,sy=s.y2_mm-s.y_mm,Lp=Math.hypot(px,py),Ls=Math.hypot(sx,sy);
 if(Lp<300||Ls<300)return null;
 const den=px*sy-py*sx;if(Math.abs(den)/(Lp*Ls)<Math.SQRT1_2)return null;
 const rx=s.x_mm-p.x_mm,ry=s.y_mm-p.y_mm,t=(rx*sy-ry*sx)/den,u=(rx*py-ry*px)/den;
 if(t<-reach/Lp||t>1+reach/Lp||u<-reach/Ls||u>1+reach/Ls)return null;
 return{t,u,x:p.x_mm+px*t,y:p.y_mm+py*t}
}
const firmLevels=e=>e.levels!=="схема"&&!WEAK_LEVELS.test(String(e.levels||""));
const beamLike=e=>(e.geometry_type==="beam"||e.geometry_type==="bent")&&!e.fitting_type&&Number.isFinite(e.x2_mm);
// A plan of one level (the roof of the boxes at +4,510): a beam whose level read from a section is far from the level
// nearly all the beams of the plan share has been read off another view of the sheet (a box beam drawn in the section
// of the hall under its roof, «+8,800»). It takes the plan's level, said.
function sectionOutliers(elements){
 const byScheme=new Map();
 for(const e of elements){if(!beamLike(e)||!firmLevels(e))continue;const k=e.page+"|"+e.scheme;(byScheme.get(k)||byScheme.set(k,[]).get(k)).push(e)}
 for(const list of byScheme.values()){
  if(list.length<8)continue;
  const count=new Map();for(const e of list){const z=Math.round(e.z1_mm/10)*10;count.set(z,(count.get(z)||0)+1)}
  const mode=[...count].sort((a,b)=>b[1]-a[1])[0][0],near=list.filter(e=>Math.abs(e.z0_mm-mode)<=400&&Math.abs(e.z1_mm-mode)<=400).length;
  if(near<list.length*0.6)continue;
  for(const e of list){
   if(e.levels!=="разрез"||Math.abs(e.z0_mm-mode)<=1500&&Math.abs(e.z1_mm-mode)<=1500)continue;
   e.note=[e.note,"В разрезе прочитано "+mmText(e.z1_mm)+" — выбивается из схемы (у большинства балок "+mmText(mode)+"), поставлено "+mmText(mode)+", проверьте"].filter(Boolean).join("; ");
   e.z0_mm=e.z1_mm=mode;e.levels="как у большинства в схеме"
  }
 }
}
// The line of a pitched roof through the levels written along a row of axes ({u, z}): one slope (z = c + s·u) or two
// meeting at the ridge (the lower of two lines, one rising, one falling) — the one most levels lie on, within 30 mm;
// a slip of the pen («+9,695» for +9,595, ГПЭС М1.5) falls off it. The two slopes of a ridge are alike and the ridge is
// over the middle of the levels: a ridge otherwise must hold two levels more (two slips on one side line up into a
// slope of their own, «+9,695», «+9,965» at 3 % moving the ridge 1,7 m). Null when the levels lie on no slope (a flat
// roof, a step): the readings of the sections stand.
function roofLine(points){
 const n=points.length;if(n<3)return null;
 const lines=new Map();
 for(let i=0;i<n;i++)for(let j=i+1;j<n;j++){
  const p=points[i],q=points[j];if(Math.abs(q.u-p.u)<1000)continue;
  const s=(q.z-p.z)/(q.u-p.u);if(Math.abs(s)<0.005||Math.abs(s)>0.3)continue;
  const c=p.z-s*p.u;lines.set(Math.round(s*1e4)+"|"+Math.round(c/5),{s,c})
 }
 const list=[...lines.values()],lo=Math.min(...points.map(p=>p.u)),hi=Math.max(...points.map(p=>p.u));
 const score=f=>{let k=0,r=0;for(const p of points){const d=Math.abs(f(p.u)-p.z);if(d<=30){k++;r+=d}}return{k,r}};
 let best=null;
 const take=(m,sc)=>{if(!best||sc.k>best.k||sc.k===best.k&&(m.parts<best.parts||m.parts===best.parts&&sc.r<best.r))best={...m,...sc}};
 for(const a of list)take({f:u=>a.c+a.s*u,parts:1,slope:a.s},score(u=>a.c+a.s*u));
 for(const a of list)for(const b of list){
  if(a.s<=0||b.s>=0)continue;
  const ur=(b.c-a.c)/(a.s-b.s);if(ur<=lo+500||ur>=hi-500)continue;
  const f=u=>Math.min(a.c+a.s*u,b.c+b.s*u),side=p=>Math.abs(f(p.u)-p.z)<=30;
  // Each slope stands on a level of its own at least, four in all.
  if(points.filter(p=>p.u<ur-500&&side(p)).length<1||points.filter(p=>p.u>ur+500&&side(p)).length<1||points.filter(side).length<4)continue;
  const sc=score(f),odd=Math.abs(a.s+b.s)>0.001||Math.abs(ur-(lo+hi)/2)>Math.max(600,(hi-lo)*0.02);
  take({f,parts:2,ridge:ur,slope:a.s},odd?{...sc,k:sc.k-1.5,real:sc.k}:sc)
 }
 if(best&&best.real!==undefined){best.k=best.real;delete best.real}
 return best&&best.k>=3&&best.k>=n*0.6?best:null
}
// A pitched roof by its sections. A section across a roof plan («3-3» along the axes 1…6 of ГПЭС М1.2) writes the
// levels of its beams at the axes (src/ai-section-extract.js, sink.profiles); one mark of a roof beam is used up and
// down the slope, and the reading of a section gives it one level only («К130» on the axes 2…5 read at 9,4…9,9, «К144»
// from +8,900 to +9,325 — the engineer, 27.10.2026: «почему висит? изучи все балки покрытия, криво все стоят»). The
// sections of a plan are those naming its marks; their levels within 0,4 m of those read there for its members (not
// those of the wall girts or of another roof drawn in the same section) and inside its axes give the line of the roof
// across one direction of the grid (the other direction stays level: the ridge runs along it). Each end of the plan's
// beams then takes its level from that line: the top of the beam on the written tops (its centre half its depth under),
// or the axis of the beams («+9,175 ось») when its profile is not known. A beam over the ridge is broken there.
function roofProfiles(elements,draft,merged){
 const profiles=(draft?.pages||[]).filter(p=>(p.docType==="КМД монтажные"||p.docType==="КМ")&&p.sectionProfiles?.length);
 if(!profiles.length||!merged?.posX)return;
 const groups=new Map();
 for(const e of elements){
  if(!ROOF.test(String(e.scheme||""))||/прогон/iu.test(String(e.scheme||""))||e.group==="purlins"||SET_BY_HAND.has(e.levels)||e.levels==="развёртка"||!Number.isFinite(e.x2_mm))continue;
  if(!beamLike(e)&&!(e.geometry_type==="brace"&&!e.fitting_type))continue;
  const k=e.page+"|"+e.scheme;(groups.get(k)||groups.set(k,[]).get(k)).push(e)
 }
 const median=v=>{v=[...v].sort((a,b)=>a-b);return v[v.length>>1]};
 for(const list of groups.values()){
  const beams=list.filter(beamLike);if(beams.length<4)continue;
  const marks=new Set(list.map(e=>normMark(e.mark)));
  const doc=beams[0].doc,found=[];
  for(const [dir,pos,a,b] of [["x",merged.posX,"x_mm","x2_mm"],["y",merged.posY,"y_mm","y2_mm"]]){
   const from=Math.min(...list.map(e=>Math.min(e[a],e[b]))),to=Math.max(...list.map(e=>Math.max(e[a],e[b])));
   const pts=[],names=new Set();
   for(const p of profiles){
    if((doc==="КМД")!==(p.docType==="КМД монтажные"))continue;
    for(const pr of p.sectionProfiles){
     const own=pr.marks.filter(m=>marks.has(normMark(m[0]))),read=own.flatMap(m=>m.slice(1)).filter(Number.isFinite);
     if(own.length<2||!read.length||pr.axes.filter(x=>pos.has(x)).length<3)continue;
     let used=false;
     for(const l of pr.levels){
      const [la,lb,t]=l.at||[];if(!pos.has(la)||!pos.has(lb))continue;
      const u=pos.get(la)+t*(pos.get(lb)-pos.get(la));
      if(u<from-1000||u>to+1000||!read.some(z=>Math.abs(l.mm-z)<=400))continue;
      pts.push({u,z:l.mm,axis:!!l.axis});used=true
     }
     if(used)names.add(pr.section)
    }
   }
   // The line by the axis levels when they give one (no slip among them), else by the tops; the tops over the axis
   // line give the depth between them.
   const axis=pts.filter(p=>p.axis),tops=pts.filter(p=>!p.axis),la=roofLine(axis),lt=roofLine(tops);
   const ratio=(l,v)=>l?l.k/v.length:0,useAxis=la&&ratio(la,axis)>=ratio(lt,tops);
   const line=useAxis?la:lt;if(!line)continue;
   const other=useAxis?tops:axis,off=other.length?median(other.map(p=>useAxis?p.z-line.f(p.u):line.f(p.u)-p.z)):null;
   found.push({dir,a,b,line,useAxis,off,names:[...names]})
  }
  // A roof sloping both ways (a hipped one) is not of this rule.
  if(found.length!==1)continue;
  const {dir,a,b,line,useAxis,off,names}=found[0];
  const top=u=>useAxis?(off!==null?line.f(u)+off:null):line.f(u),axisAt=u=>useAxis?line.f(u):off!==null?line.f(u)-off:line.f(u);
  const hb=median(beams.map(depthOf).filter(h=>h>0))||null;
  const fmt=z=>mmText(Math.round(z/5)*5);
  for(const e of list){
   const h=beamLike(e)?depthOf(e):hb;
   const zAt=u=>{const t=top(u);return Math.round((h>0&&t!==null?t-h/2:axisAt(u))/5)*5};
   // (profile not known: on the axis of the beams, its top as far over it as the section writes the tops over the axes —
   // a purlin on it rests on that top, not on the axis: ГПЭС М1.3, «К37а» at 4/Б sank 150 into «К112», the engineer,
   // 02.11.2026: «перепроверь прогон, будто ниже чем должно быть»)
   if(!(h>0)&&off!==null&&off>0)e.top_over_axis_mm=Math.round(off);else delete e.top_over_axis_mm;
   const u0=e[a],u1=e[b];
   e.z0_mm=zAt(u0);e.z1_mm=zAt(u1);
   delete e.mid_x_mm;delete e.mid_y_mm;delete e.mid_z_mm;if(e.geometry_type==="bent")e.geometry_type="beam";
   if(line.ridge!==undefined&&Math.min(u0,u1)<line.ridge-100&&Math.max(u0,u1)>line.ridge+100&&beamLike(e)){
    const t=(line.ridge-u0)/(u1-u0);
    e.mid_x_mm=Math.round(e.x_mm+(e.x2_mm-e.x_mm)*t);e.mid_y_mm=Math.round(e.y_mm+(e.y2_mm-e.y_mm)*t);e.mid_z_mm=zAt(line.ridge);e.geometry_type="bent"
   }
   e.levels="по скату кровли";
   const tops=[u0,u1].map(top).filter(z=>z!==null);
   e.note=[...String(e.note||"").split("; ").filter(x=>x&&!/^(В разрезе прочитано|Отметки по балкам|Концы на колоннах|Отметки —|Отметок нет)/u.test(x)),
    "Отметки концов — по скату кровли из разрезов "+names.join(", ")+(tops.length&&beamLike(e)?" (верх "+[...new Set(tops.map(fmt))].join(" … ")+")":useAxis||off!==null?" (по оси балок)":"")].join("; ")
  }
  // A column under these beams, drawn in the section up to the roof line (its top read there at the beam's top, or a
  // slip of the pen over it: «+9,695»), would stand through the roof: it ends under the beam (the view seats it on the
  // beam's bottom with its cap plate). A post rising on past the roof (more than 0,4 m over it — a wall post to the
  // upper level) is not under the roof.
  for(const c of elements){
   if(c.geometry_type!=="column"||c.fitting_type||c.doc!==doc||SET_BY_HAND.has(c.levels)||!Number.isFinite(c.z1_mm))continue;
   let under=null;
   for(const e of beams){
    const vx=e.x2_mm-e.x_mm,vy=e.y2_mm-e.y_mm,L=Math.hypot(vx,vy);if(L<300)continue;
    const along=((c.x_mm-e.x_mm)*vx+(c.y_mm-e.y_mm)*vy)/L,off=Math.abs((c.x_mm-e.x_mm)*vy-(c.y_mm-e.y_mm)*vx)/L;
    if(off>400||along<-400||along>L+400)continue;
    const z=levelAlong(e,c.x_mm,c.y_mm),h=depthOf(e)||0;
    if(!under||z-h/2<under.bottom)under={mark:e.mark,top:z+h/2,bottom:z-h/2}
   }
   if(!under||c.z1_mm<=under.bottom||c.z1_mm>under.top+400)continue;
   c.z1_mm=Math.round(under.bottom/5)*5;
   c.note=[String(c.note||"").trim(),"Верх — под балкой покрытия "+under.mark+" (в разрезе колонна доведена до кровли), проверьте по узлу"].filter(Boolean).join("; ")
  }
 }
}
// Roof beams by the tops of the columns under their ends: the rafter of a frame is fixed flush with the column cap, so
// where a column of the set stands under the end of a beam of a roof plan and reaches its level (not more than 150 mm
// under it — a beam lying on a shorter post keeps its level; not more than 800 mm over — a wall post rising past the
// roof is not its support), the end takes the column top. A section cut across a pitched roof gives one level per
// mark; the columns give each end its own, so the roof keeps its slope.
function roofOnColumns(elements){
 const cols=elements.filter(e=>e.geometry_type==="column"&&!e.fitting_type&&Number.isFinite(e.z1_mm)&&firmLevels(e));
 for(const e of elements){
  if(!beamLike(e)&&!(e.geometry_type==="brace"&&Number.isFinite(e.x2_mm))||SET_BY_HAND.has(e.levels)||e.levels==="по скату кровли"||!ROOF.test(String(e.scheme||""))||e.group==="purlins"||/прогон/iu.test(String(e.scheme||""))||/стенов/iu.test(String(e.scheme||""))||e.levels==="развёртка")continue;
  // (a wall's girt read off its elevation — its level by the mark of the sheet — is not a roof beam: У109 +9,710 of the 055
  // КМД М1.5 row В took the top +10,130 of the column У102-1 at one end and sloped, 07.12.2026)
  const on=[];
  for(const [k,x,y] of [["z0_mm",e.x_mm,e.y_mm],["z1_mm",e.x2_mm,e.y2_mm]]){
   const z=e[k];let best=null;
   for(const c of cols){const d=Math.hypot(c.x_mm-x,c.y_mm-y);if(d>400||c.doc!==e.doc||c.z1_mm<z-150||c.z1_mm>z+800)continue;if(!best||d<best.d)best={d,c}}
   if(best){on.push(best.c.mark);if(best.c.z1_mm!==z)e[k]=best.c.z1_mm}
  }
  if(!on.length)continue;
  if(on.length===2&&!firmLevels(e))e.levels="по верху колонн";
  if(Number.isFinite(e.mid_z_mm)&&e.mid_z_mm<Math.max(e.z0_mm,e.z1_mm)){delete e.mid_x_mm;delete e.mid_y_mm;delete e.mid_z_mm;e.geometry_type="beam"}
  e.note=[e.note,"Концы на колоннах "+[...new Set(on)].join(", ")+" — отметки по верху колонн"].filter(Boolean).join("; ")
 }
}
// Purlins lie on the beams under them: each end at the top of the beam it rests on (with the depths of both sections,
// the members being drawn by their centre lines), so the purlins follow the slope of the roof. One mark of a purlin is
// used up and down the slope, and a section gives it one level only — the beams under it give each its own.
function purlinsOnBeams(elements){
 const lying=e=>beamLike(e)&&!SET_BY_HAND.has(e.levels)&&(e.group==="purlins"||/прогон/iu.test(String(e.scheme||""))&&(e.group==="beams"||e.group==="roof"));
 // A welded frame of a wall (a window's rails and posts) and the rails of a guard carry no purlins.
 const beams=elements.filter(e=>beamLike(e)&&!lying(e)&&e.truss?.kind!=="frame"&&!/огражд/iu.test(String(e.scheme||""))&&!["ties","guards","stairs","purlins","crane"].includes(e.group));
 // Where a beam of a roof plan lies under a purlin of a roof plan, the purlin lies on it (on one with its levels from
 // the neighbours too, when the purlin has none of its own); the members of a wall's elevation crossing it there on the
 // plan are not under it (ГПЭС М1.3: «К38» over row А taken down onto the girt «К1» at +4,140, the roof beams «К143»,
 // «К101» at +9,4…9,5). A wall's top beam where the roof plan has none is.
 const roofPlan=e=>ROOF.test(String(e.scheme||""))&&e.levels!=="развёртка";
 const supports=beams.filter(e=>firmLevels(e)||roofPlan(e)&&e.levels!=="нет отметок");
 // The tier of a plan: the middle of the levels its sections give its members. A beam under a purlin metres off it is
 // of another tier (ГПЭС М1.3, the roof at +9,2…9,9: the roof of the boxes inside, «Ф83» at +4,510, under «К38»).
 const tiers=new Map();
 for(const e of elements){if(!lying(e)||!firmLevels(e)||e.levels==="развёртка")continue;const k=e.page+"|"+e.scheme;(tiers.get(k)||tiers.set(k,[]).get(k)).push((e.z0_mm+e.z1_mm)/2)}
 for(const [k,v] of tiers){v.sort((a,b)=>a-b);tiers.set(k,v[v.length>>1])}
 for(const p of elements){
  if(!lying(p))continue;
  const hp=depthOf(p);let points=[];
  for(const s of supports){
   if(s.doc!==p.doc)continue;
   const x=crossing(p,s);if(!x)continue;
   // (a beam of no known profile on the axis of the beams: its depth twice its top over that axis, roofProfiles)
   const hs=depthOf(s)||(s.top_over_axis_mm>0?2*s.top_over_axis_mm:0),z=levelAlong(s,x.x,x.y)+((hs||0)+(hp||0))/2;
   points.push({t:x.t,z,mark:s.mark,roof:roofPlan(s),weak:!firmLevels(s)})
  }
  // A roof beam with its levels from the neighbours does not overrule a purlin's own levels from a section.
  if(firmLevels(p))points=points.filter(q=>!q.weak);
  const tier=tiers.get(p.page+"|"+p.scheme);if(Number.isFinite(tier))points=points.filter(q=>Math.abs(q.z-tier)<=1500);
  if(roofPlan(p)){const at=points.filter(q=>q.roof).map(q=>q.t);points=points.filter(q=>q.roof||!at.some(t=>Math.abs(t-q.t)<=.05))}
  if(!points.length)continue;
  // Several members under one place (the rafter over the eaves and the low beam of a box or an annex beside it): of
  // those at its two ends, the pair that keeps the purlin level — a purlin runs across the slope — and of equal
  // pairs the higher one, the top of the roof.
  const buckets=new Map();for(const q of points){const k=Math.round(q.t*20);(buckets.get(k)||buckets.set(k,[]).get(k)).push(q)}
  const keys=[...buckets.keys()].sort((x,y)=>x-y),A=buckets.get(keys[0]),B=buckets.get(keys[keys.length-1]);
  let a=null,b=null,score=Infinity;
  for(const qa of A)for(const qb of B){const sc=Math.abs(qa.z-qb.z)-(qa.z+qb.z)*1e-4;if(sc<score){score=sc;a=qa;b=qb}}
  const pts=[a,b].filter((q,k,l)=>l.indexOf(q)===k);
  const zAt=t=>Math.round((b.t-a.t>0.2?a.z+(b.z-a.z)*(t-a.t)/(b.t-a.t):(a.z+b.z)/2)/5)*5;
  p.z0_mm=zAt(0);p.z1_mm=zAt(1);p.levels="на балках под ним";
  p.note=[String(p.note||"").replace(/Отметок нет[^;]*(;\s*)?/u,""),"Лежит на "+[...new Set(pts.map(q=>q.mark))].join(", ")+" — отметки по верху балок под ним"].filter(Boolean).join("; ")
 }
}
// A suspended track (монорельс of a «Схема расположения путей подвесного транспорта») hangs under the beams it crosses:
// its top at their bottom. Only a track without levels of its own read from the sheets.
function hangTracks(elements){
 const supports=elements.filter(e=>beamLike(e)&&firmLevels(e)&&e.group!=="crane");
 for(const p of elements){
  if(!beamLike(p)||SET_BY_HAND.has(p.levels)||firmLevels(p)||!(/подвесн/iu.test(String(p.scheme||""))||p.type_key==="monorail"))continue;
  const hp=depthOf(p),under=[];
  for(const s of supports){
   if(s.doc!==p.doc||s.scheme===p.scheme)continue;
   const x=crossing(p,s,150);if(!x)continue;
   const z=levelAlong(s,x.x,x.y)-((depthOf(s)||0)+(hp||0))/2;
   if(z>2000)under.push({z:Math.round(z/5)*5,mark:s.mark,t:x.t})
  }
  if(!under.length)continue;
  // At each crossing the lowest beam over it; the track is level — the level most of them give.
  const at=new Map();for(const q of under){const k=Math.round(q.t*20);if(!at.has(k)||q.z<at.get(k).z)at.set(k,q)}
  const count=new Map();for(const q of at.values())count.set(q.z,(count.get(q.z)||0)+1);
  const z=[...count].sort((a,b)=>b[1]-a[1]||a[0]-b[0])[0][0];
  p.z0_mm=p.z1_mm=z;p.levels="подвешен к балкам";
  p.note=[String(p.note||"").replace(/Отметок нет[^;]*(;\s*)?/u,""),"Подвешен к "+[...new Set([...at.values()].map(q=>q.mark))].slice(0,6).join(", ")+" — верх пути под низом балок ("+mmText(z)+")"].filter(Boolean).join("; ")
 }
}
// Members that took their levels from the beams they meet («по соседним балкам») follow those beams once these have
// been moved (onto the column tops, onto the beams under them).
// Members still without levels (their neighbours had none while the scheme was read) take them now, as do those of
// «как у большинства в схеме» where a beam of their own scheme meets them.
const LEVELLED_LATER=new Set(["по соседним балкам","нет отметок","как у большинства в схеме"]);
// A ladder drawn on the plan of the building and again on its own plan (ГПЭС: В124 by the column И/6 on the partitions'
// plan and on «Схема … пожарной лестницы в осях И/6») is one ladder: the surer place is kept, the other listed.
function oneLadder(elements,skipped){
 const rank={high:3,medium:2,low:1},ladders=elements.filter(e=>e.geometry_type==="column"&&(e.type_key==="ladder"||e.fitting_type==="ladder"));
 const gone=new Set();
 for(const e of ladders){
  if(gone.has(e))continue;
  const same=ladders.filter(o=>o!==e&&!gone.has(o)&&o.mark===e.mark&&Math.hypot(o.x_mm-e.x_mm,o.y_mm-e.y_mm)<=2500);
  for(const o of same){
   const keep=(rank[o.confidence]||0)>(rank[e.confidence]||0)?o:e,drop=keep===e?o:e;gone.add(drop);
   skipped.push({mark:drop.mark,page:drop.page,reason:"Та же стремянка есть на схеме «"+keep.scheme+"» — поставлена один раз"});
   if(drop===e)break
  }
 }
 if(gone.size)for(let i=elements.length-1;i>=0;i--)if(gone.has(elements[i]))elements.splice(i,1)
}
function relevelNeighbours(elements){
 const bySheet=new Map();
 for(const e of elements){if(!beamLike(e))continue;const k=e.page+"|"+e.scheme;(bySheet.get(k)||bySheet.set(k,[]).get(k)).push(e)}
 for(const e of elements){
  if(!LEVELLED_LATER.has(e.levels)||!Number.isFinite(e.x2_mm)||e.fitting_type)continue;
  const beams=(bySheet.get(e.page+"|"+e.scheme)||[]).filter(b=>b!==e&&!LEVELLED_LATER.has(b.levels));
  const at=(x,y)=>{let best=null;for(const b of beams){const vx=b.x2_mm-b.x_mm,vy=b.y2_mm-b.y_mm,l2=vx*vx+vy*vy||1,t=Math.max(0,Math.min(1,((x-b.x_mm)*vx+(y-b.y_mm)*vy)/l2)),d=Math.hypot(b.x_mm+vx*t-x,b.y_mm+vy*t-y);if(d<=400&&(!best||d<best.d))best={d,z:levelAlong(b,x,y)}}return best?Math.round(best.z/10)*10:null};
  const z0=at(e.x_mm,e.y_mm),z1=at(e.x2_mm,e.y2_mm);
  if(z0===null&&z1===null)continue;
  e.z0_mm=z0??z1;e.z1_mm=z1??z0;
  if(e.levels!=="по соседним балкам"){e.levels="по соседним балкам";e.note=[String(e.note||"").replace(/Отметк[^;]*(;\s*)?/u,""),"Отметки по балкам, к которым примыкает"].filter(Boolean).join("; ")}
 }
}
// A section of a mounting scheme drawn along one row, whose marks the plan puts on another row too («13, 14, 15» by the
// rows Б and Л of the 053 МС л.1.1, «17» by both rows of л.1.6; the section 1-1 of л.1.2 is drawn by the row Б only):
// where Claude's answer puts a mark of that section on a parallel row (held — the sheets placed the mark), the section is
// repeated there for every mark of it whose «Требуется» is at least twice what the section shows (П13–П17, П124, П134 —
// 2, 8 by the sheets; the columns of a row have their own marks, the section 2-2 marks by the row Е — 1 — stay). Row Л
// had none of them: 8 t of braces and brake beams, the engineer 11.12.2026 «Все веса должны соответствовать по
// сборочным чертежам» (`msMirror`).
function msMirror(elements,catalog){
 // (a column of the view — a point: П42 К8 of the 1-1 by the row Б stands by the row Л too)
 const P=e=>e.geometry_type==="column"?[e.x_mm,e.y_mm,e.x_mm,e.y_mm]:[e.x_mm,e.y_mm,e.x2_mm,e.y2_mm];
 const views=new Map();
 for(const e of elements){if(!e.ms_view||e.claude_held||e.mirrored||!P(e).every(Number.isFinite))continue;
  (views.get(e.scheme)||views.set(e.scheme,[]).get(e.scheme)).push(e)}
 const held=elements.filter(e=>e.claude_held&&P(e).every(Number.isFinite));
 let added=0;const extra=[];
 for(const list of views.values()){
  // (the line of the view: one Y for a section along a lettered row, one X along a numbered one)
  const alongX=list.every(e=>{const p=P(e);return Math.abs(p[3]-p[1])<50&&Math.abs(p[1]-P(list[0])[1])<100}),alongY=!alongX&&list.every(e=>{const p=P(e);return Math.abs(p[2]-p[0])<50&&Math.abs(p[0]-P(list[0])[0])<100});
  if(!alongX&&!alongY)continue;
  const c0=alongX?P(list[0])[1]:P(list[0])[0],u=e=>{const p=P(e);return alongX?[Math.min(p[0],p[2]),Math.max(p[0],p[2])]:[Math.min(p[1],p[3]),Math.max(p[1],p[3])]};
  // (stretches meet: half their shorter one in common; a column with a column or a stretch — within 300 mm)
  const meet=(a,b,c,d)=>b-a<1||d-c<1?Math.min(b,d)-Math.max(a,c)>=-300:Math.min(b,d)-Math.max(a,c)>=.5*Math.min(b-a,d-c);
  const marks=new Set(list.map(e=>normMark(e.mark))),offs=new Set();
  for(const h of held){const k=normMark(h.mark);if(!marks.has(k))continue;const ph=P(h);
   const par=alongX?Math.abs(ph[3]-ph[1])<50:Math.abs(ph[2]-ph[0])<50;if(!par)continue;
   const off=Math.round(((alongX?ph[1]:ph[0])-c0)/10)*10;if(Math.abs(off)<2000)continue;
   const [a,b]=u(h);if(list.some(e=>{if(normMark(e.mark)!==k||(e.geometry_type==="column")!==(h.geometry_type==="column"))return false;const [c,d]=u(e);return meet(a,b,c,d)}))offs.add(off)}
  if(!offs.size)continue;
  const byMark=new Map();for(const e of list){const k=normMark(e.mark);(byMark.get(k)||byMark.set(k,[]).get(k)).push(e)}
  for(const [k,es] of byMark){const cat=catalog?.get?.(markKey(es[0].doc||"КМД",k)),need=Number(cat?.count);if(!(need>=2))continue;
   // (pieces in the view: records over about the same stretch — the two diagonals of a cross — are one)
   const groups=[];for(const e of es){const [a,b]=u(e),g=groups.find(g=>meet(a,b,g[0],g[1])&&(b-a>=1||Math.abs(a-g[0])<=300));if(!g)groups.push([a,b])}
   // (and pieces end to end — the halves of a V or of a cross П100, П136, П19, two halves of one mark split by the leader
   // П144 — one)
   groups.sort((a,b)=>a[0]-b[0]);for(let i=groups.length-1;i>0;i--)if(groups[i][1]-groups[i][0]>=1&&groups[i-1][1]-groups[i-1][0]>=1&&Math.abs(groups[i][0]-groups[i-1][1])<=150){groups[i-1][1]=Math.max(groups[i-1][1],groups[i][1]);groups.splice(i,1)}
   let have=groups.length;if(have*2>need)continue;
   for(const off of [...offs].sort((x,y)=>Math.abs(x)-Math.abs(y))){if(have+groups.length>need)break;have+=groups.length;
    es.forEach(e=>{extra.push({...e,key:e.key+"m"+off,...(alongX?{y_mm:e.y_mm+off,...(Number.isFinite(e.y2_mm)?{y2_mm:e.y2_mm+off}:{})}:{x_mm:e.x_mm+off,...(Number.isFinite(e.x2_mm)?{x2_mm:e.x2_mm+off}:{})}),mirrored:true,
     note:[e.note,"тот же разрез по параллельному ряду — марка на плане и там, «Требуется» "+need+" шт."].filter(Boolean).join("; ")});added++})}}}
 elements.push(...extra);
 return added
}
// Claude's elements of a mark the sheets placed too (`claudeScheme` held): when every element the sheets made of that
// mark stands without levels of its own («нет отметок» — typical, conditional), Claude's take its place; otherwise
// Claude's are dropped, as before.
function heldByClaude(elements){
 const fromSheets=new Map(),held=new Set();
 for(const e of elements){const k=normMark(e.mark);if(e.claude_held){held.add(k);continue}
  if(/^Элементы по данным Claude/u.test(String(e.scheme||"")))continue;(fromSheets.get(k)||fromSheets.set(k,[]).get(k)).push(e)}
 const swap=new Set([...held].filter(k=>{const g=fromSheets.get(k)||[];return g.length&&g.every(e=>e.levels==="нет отметок")}));
 for(let i=elements.length-1;i>=0;i--){const e=elements[i],k=normMark(e.mark);
  if(e.claude_held){if(swap.has(k))delete e.claude_held;else elements.splice(i,1)}
  else if(swap.has(k)&&!/^Элементы по данным Claude/u.test(String(e.scheme||"")))elements.splice(i,1)}
 // A mark Claude's plan without axes places whole (claudeLocal: В2, В3 of the platforms +4,700) — what the sheets made of
 // it with no levels of their own goes (054 М1.1 read «2», «3» by the index as columns В2, В3 0…18,815 at 01/Ж–Л).
 const local=new Set(elements.filter(e=>/\(план без осей\)/u.test(String(e.scheme||""))).map(e=>normMark(e.mark)));
 for(let i=elements.length-1;i>=0;i--){const e=elements[i];
  if(local.has(normMark(e.mark))&&!/^Элементы по данным Claude/u.test(String(e.scheme||""))&&WEAK_LEVELS.test(String(e.levels||"")))elements.splice(i,1)}
 return swap.size
}
function instanceStatus(e){
 if(e.levels==="проверено инженером")return{status:"confirmed",reasons:[]};
 const reasons=[];
 if(WEAK_LEVELS.test(String(e.levels||"")))reasons.push(e.levels==="нет отметок"?"отметок нет на листах — поставлены условно":"отметки "+e.levels);
 if(e.z0_assumed)reasons.push("низ не найден на чертежах — показан на ±0,000 условно");
 for(const n of String(e.note||"").split("; "))if(/проверьте/iu.test(n)&&!/^За крайними осями/u.test(n))reasons.push(n);
 return{status:reasons.some(r=>/размер вида неоднозначен/u.test(r))?"ambiguous":reasons.length?"partial":"computed",reasons:[...new Set(reasons)].slice(0,4)}
}
// Column bases: a base drawn on a base scheme («Бк 4» with its leader) belongs to the column standing at that place (within
// 1.5 m: a base of two branches is drawn at one branch) of the same volume. Its anchors come from the base sheet.
// The assembly sheets of a КМД set go to the members standing where its mounting scheme puts their marks (053-2026 КМД
// М1.1: «1-1» at 05/Б — the sheet «Колонна П1-1, П2-1» — src/ai-scheme-extract.js `parts`; the engineer, 28.11.2026,
// «Привязка по МС»). By the mark of the КМ alone the data of one sheet went to every member of that mark: «Колонна П1-1»
// of the column at 05/Б to all 8 К1 of rows Б and Л (and its «Св. двутавр К1» read as the mark К1). A column of the КМ
// standing at the place of a stack of parts takes the sheet of the part of its length (the tier: П1-1 13 880 for a
// branch 13 840 of the lower part; the upper part 7 960 has two sheets, П1-2 5 575 and П1-3 2 434 — none of its length:
// left by the КМ); a member with the data of a sheet of such marks not at its place loses it.
// "parts" (the specification of the assembly sheet, src/ai-parts-place.js) goes with the place: without it the КМД copy
// of a column drew none of the details its place rows put (58 columns on the engineer's scheme 08.12.2026, П1-2…П12-2)
const KMD_KEYS=["drill","cuts","plates","place","bevels","parts"];
// A plate on top of another part on a sheet of views whose table is on the next sheet of the file (053 КМД л.17-20:
// П4-2 — the views on sheet 3, the table on sheet 4): the sheet gave it no thickness (src/ai-parts-place.js fitCuts reads
// it from the sheet's own table), at_mm a point, and the 3D drew no cap plate «12» −620×30 at +18,815 (the engineer
// 09.12.2026, the sheet П1-2/П2-2 beside the bare column): its thickness from the table's row of its position, toward the
// level, the part under it as long as the table has it about its drawn middle — as fitCuts. Rows with a thickness stay.
function onTopFit(rows,parts){
 const dims=s=>{const m=/^(?:[−–-]|L)\s*(\d+(?:[,.]\d)?)\s*[хx×]\s*(\d+(?:[,.]\d)?)$/u.exec(String(s||"").trim());return m?[m[1],m[2]].map(v=>Number(v.replace(",","."))):null};
 return (rows||[]).map(r=>{if(!r||!r.on_top||!Array.isArray(r.at_mm)||r.at_mm[0]!==r.at_mm[1]||!Number.isFinite(r.at_mm[0]))return r;
  const p=(parts||[]).find(q=>String(q.pos)===String(r.pos)),pl=/^[−–-]/u.test(String(p?.section||"").trim())?dims(p.section):null,t=pl?Math.min(...pl):0;if(!(t>0))return r;
  let a=r.at_mm[0];const u=r.on_top_of,up=u&&(parts||[]).find(q=>String(q.pos)===String(u.pos)),ud=dims(up?.section);
  if(ud&&Array.isArray(u.at)&&u.at.every(Number.isFinite)){const lo=Math.min(...u.at),hi=Math.max(...u.at),dr=hi-lo,L=ud.slice().sort((x,y)=>Math.abs(x-dr)-Math.abs(y-dr))[0];
   if(Math.abs(L-dr)<=0.15*L){const mid=(lo+hi)/2;if(Math.abs(a-lo)<=1)a=mid-L/2;else if(Math.abs(a-hi)<=1)a=mid+L/2}}
  return {...r,at_mm:r.on_top>0?[a-t,a]:[a,a+t]}})
}
function stampMarks(name){
 const out=new Set(),str=String(name||"").replace(/[–—]/gu,"-");
 for(const m of str.matchAll(/([А-ЯЁA-Z]{1,3})(\d{1,4})\s*-\s*(?:([А-ЯЁA-Z]{1,3})(\d{1,4})|(\d{1,2}))/gu)){
  if(m[3]&&m[3]===m[1]&&Number(m[4])>Number(m[2])&&Number(m[4])-Number(m[2])<=60){for(let n=Number(m[2]);n<=Number(m[4]);n++)out.add(m[1]+n)}
  else if(m[5]!==undefined)out.add(m[1]+m[2]+"-"+m[5])}
 for(const m of str.matchAll(/(?<![А-ЯЁA-Zа-яё\d-])([А-ЯЁA-Z]{1,3})(\d{1,4})(?![\d-])/gu))out.add(m[1]+m[2]);
 return out
}
// A column of a КМД mounting scheme drawn under its mark alone whose assembly sheets are of its tiers only (055-2026 КМД,
// «Промежут. монт. схема (по КМ2)» л.1: «У102» at 02/В — the sheets «Колонна У102-1» −0,100…+10,400 and «Колонна
// У102-2» above, the elevation л.2): it is the column of the КМ standing there (К1 of the КМ2) in tiers — parts «-1»,
// «-2» at its place, as the parts of an МС (the engineer, 02.12.2026). The marks so read are not elements of their own.
function tierParts(draft){
 const pages=draft.pages||[],marks=new Set(),parts=[],sheetMarks=new Set();
 for(const p of pages)if(p.docType==="КМД сборочные")for(const m of stampMarks(p.sheet?.stamp?.name))sheetMarks.add(normMark(m));
 for(const p of pages){if(p.docType!=="КМД монтажные")continue;
  for(const s of p.schemes||[]){
   const posOf=(names,spans,name)=>{const i=(names||[]).indexOf(name);if(i<0)return null;let v=0;for(let k=0;k<i;k++)v+=Number(spans?.[k])||0;return v};
   for(const pl of s.placements||[]){if(pl.geometry_type!=="column")continue;const M=normMark(pl.mark);if(!M||sheetMarks.has(M))continue;
    const tiers=[];for(let n=1;n<=6;n++)if(sheetMarks.has(M+"-"+n))tiers.push(n);if(!tiers.length)continue;
    const X=posOf(s.axesX,s.spansX,pl.axis_x),Y=posOf(s.axesY,s.spansY,pl.axis_y);if(X===null||Y===null)continue;
    marks.add(M);for(const n of tiers)parts.push({mark:String(pl.mark)+"-"+n,tier:n,axis_x:pl.axis_x,axis_y:pl.axis_y,dx_mm:Number(pl.x_mm)-X,dy_mm:Number(pl.y_mm)-Y,page:pl.page,from:"tiers"})}}}
 return{marks,parts}
}
function kmdApart(unique,byPlace){
 const copies=[];
 const copyOf=(e,kmd,z0,z1)=>{const c={...e,mark:kmd.mark,kmd_mark:kmd.mark,kmd_copy:true,km_mark:e.mark,section:"КМД",key:(e.key||e.mark)+"|КМД|"+kmd.mark};
  delete c.tier_mm;if(z0!==undefined){c.z0_mm=z0;if(c.z1_mm!==undefined)c.z1_mm=z1;if(c.end_z_mm!==undefined)c.end_z_mm=z1}
  for(const k of KMD_KEYS){if(kmd[k])c[k]=kmd[k];else delete c[k]}return c};
 for(const e of unique){if(!e.kmd_mark)continue;
  const kmd={mark:e.kmd_mark};for(const k of KMD_KEYS)if(e[k])kmd[k]=e[k];
  copies.push(e.tier_mm?copyOf(e,kmd,e.tier_mm[0],e.tier_mm[1]):copyOf(e,kmd));
  for(const k of KMD_KEYS)delete e[k];delete e.kmd_mark;delete e.tier_mm}
 for(const sp of byPlace?.splits||[])copies.push(copyOf(sp.of,sp.kmd,sp.z0_mm,sp.z1_mm));
 unique.push(...copies);return copies.length
}
function kmdByPlace(elements,draft,merged){
 const pages=draft.pages||[],parts=[];
 for(const p of pages)for(const s of p.schemes||[])for(const q of s.parts||[])parts.push(q);
 parts.push(...tierParts(draft).parts);
 if(!parts.length||!merged?.posX)return;
 const where=p=>(p.sourceName||"PDF")+", лист "+(p.pdfPage||p.page);
 // the assembly sheets by the marks of their stamps (a sheet «Колонна П21» is that of the parts П21-1, П21-2 too)
 const sheets=pages.filter(p=>p.docType==="КМД сборочные").map(p=>({p,w:where(p),marks:stampMarks(p.sheet?.stamp?.name)}));
 const partSet=new Set(parts.map(q=>normMark(q.mark))),base=m=>String(m).replace(/-\d{1,2}$/u,"");
 const placedSheet=new Set(sheets.filter(o=>[...o.marks].some(m=>partSet.has(normMark(m))||[...partSet].some(q=>base(q)===normMark(m)))).map(o=>o.w));
 if(!placedSheet.size)return;
 // stacks: the parts at one place
 const pos=(map,name)=>{const v=map.get(String(name));return Number.isFinite(Number(v))?Number(v):null};
 const stacks=new Map();
 for(const q of parts){const X=pos(merged.posX,q.axis_x),Y=pos(merged.posY,q.axis_y);if(X===null||Y===null)continue;
  const rx=Array.isArray(q.at_mm)?q.at_mm[0]-(q.x_mm-(q.dx_mm||0)):(q.dx_mm||0),ry=Array.isArray(q.at_mm)?q.at_mm[1]-(q.y_mm-(q.dy_mm||0)):(q.dy_mm||0);
  // (by the place, not by the number: at 05/Л the scheme says П5-1, П6-2, П5-3 one over another — the sheet «П5-2, П6-2»
  // of the tier 2 is of that column too; keyed by the number, П6-2 made a stack of its own at the same point and the
  // column went to the first, «П5», with no tier 2)
  const k=q.axis_x+"|"+q.axis_y+"|"+Math.round(rx/100)+"|"+Math.round(ry/100);if(!stacks.has(k))stacks.set(k,{x:X+rx,y:Y+ry,marks:new Set()});stacks.get(k).marks.add(q.mark)}
 const sub=new Map(),bundle=mark=>{
  if(sub.has(mark))return sub.get(mark);
  const own=sheets.filter(o=>o.marks.has(mark)||o.marks.has(base(mark)));let b=null;
  if(own.length){const cat=buildCatalog({pages:own.map(o=>o.p)}),list=[...cat.values()],me=list.find(e=>normMark(e.mark)===normMark(mark))||null;
   b={mark,sheets:own.map(o=>o.w)};for(const k of KMD_KEYS){const e=me?.[k]?me:k==="parts"?null:list.find(x=>x[k]);if(e)b[k]=e[k]}
   const L=[me?.plates?.length_mm,...(me?.place?.rows||[]).map(r=>r.of_mm),me?.length_mm,...list.map(x=>x.plates?.length_mm)].map(Number).find(v=>v>0);b.length_mm=L||null;
   // (the levels the sheet itself gives — the КМД first, `kmdByPlace` splits by them)
   if(me&&me.levelsFrom==="PDF"&&Number.isFinite(Number(me.z0_mm))&&Number.isFinite(Number(me.z1_mm))){b.z0_mm=Number(me.z0_mm);b.z1_mm=Number(me.z1_mm)}}
  sub.set(mark,b);return b};
 const near=(l,L)=>l>0&&Math.abs(l-L)<=Math.max(200,l*.08);
 // each column of the КМ to its nearest stack (a branch of a two-branch column stands 625 mm off the axis, the label at
 // its middle: up to 1.6 m; stacks 1 m apart — П24 at 08−1000 and П25 at 08 — split by the nearest)
 // (not a column read off a view of the МС itself — it is of the КМД already)
 const cols=elements.filter(e=>e.geometry_type==="column"&&!e.ms_view&&Number.isFinite(e.x_mm)&&Number.isFinite(e.y_mm));
 // a column is its members of one mark within 1.6 m of each other (two branches 1 250 apart and the upper part); the
 // leader of a stack ends at one branch or between them — the column goes to the stack nearest to any of its members
 const grp=new Map(cols.map(e=>[e,e])),root=e=>{while(grp.get(e)!==e)e=grp.get(e);return e};
 for(let i=0;i<cols.length;i++)for(let j=i+1;j<cols.length;j++){const a=cols[i],b=cols[j];
  if(normMark(a.mark)===normMark(b.mark)&&Math.hypot(a.x_mm-b.x_mm,a.y_mm-b.y_mm)<=1600)grp.set(root(a),root(b))}
 const groups=new Map();for(const e of cols){const r=root(e);if(!groups.has(r))groups.set(r,[]);groups.get(r).push(e)}
 // A stack is of the column nearest to it, not of every column within reach (ИР-71535 03/В: the column К1 of the КМ2
 // extension 505 mm beside К5 of the КМ1 took the sheet «П31–П33» of К5; the engineer, 02.12.2026)
 // — and of a column as tall as its parts at least by half: the posts of a guard 600 mm at 02/В stood nearer the stack
 // У102-1/У102-2 (11 000 + 9 613) than the column К1 of the КМ2 under them
 const span=g=>Math.max(...g.map(e=>Math.abs((e.z1_mm||0)-(e.z0_mm||0))));
 const stackLen=st=>{if(st.len===undefined)st.len=Math.max(0,...[...st.marks].map(m=>Number(bundle(m)?.length_mm)||0));return st.len};
 // (a column of the КМД by Claude only to a stack of marks of its own letters — 055 «У105-2» Claude put at 03/К took the
 // sheet of П31-2 there and stood as П31-2 +10,400…+20,015 over the column, its lower tier П31-1 cut to +10,400…+12,050
 // on the scheme of the engineer; П5-1 Claude put at the place of П7-1 is П7-1)
 const lettersOf=m=>(/^\D+/u.exec(normMark(m))||[""])[0];
 const fits=(g,st)=>(g[0].doc!=="КМД"||[...st.marks].every(m=>lettersOf(m)===lettersOf(g[0].mark)))&&(!(stackLen(st)>0)||span(g)>=stackLen(st)*.5);
 const at=new Map(),gd=(g,st)=>Math.min(...g.map(e=>Math.hypot(st.x-e.x_mm,st.y-e.y_mm))),gl=[...groups.values()];
 const nearest=new Map([...stacks.values()].map(st=>[st,Math.min(Infinity,...gl.filter(g=>fits(g,st)).map(g=>gd(g,st)))]));
 for(const g of gl){let best=null;
  for(const st of stacks.values()){if(!fits(g,st))continue;const d=gd(g,st);if(d<=1600&&d<=nearest.get(st)+150&&(!best||d<best.d))best={st,d}}
  if(best)for(const e of g){at.set(e,best.st);(best.st.cols=best.st.cols||[]).push(e)}}
 // the tier of a part is the level of the member at its place counted from the bottom: «-1» the lowest (both branches
 // of the lower part), «-2» the next; the upper part 13 240…21 200 is the tiers 2 and 3 of the КМД in one member —
 // the sheet of tier 2 (5 575) is not of its length and it keeps the КМ
 const levelOf=(st,e)=>{const zs=[...new Set(st.cols.map(c=>Math.round(Math.min(c.z0_mm||0,c.z1_mm||0)/200)))].sort((a,b)=>a-b);
  return zs.indexOf(Math.round(Math.min(e.z0_mm||0,e.z1_mm||0)/200))+1};
 let given=0,dropped=0;const splits=[];
 for(const e of [...elements]){
  const has=KMD_KEYS.some(k=>e[k]);
  let pick=null;const st=at.get(e);
  if(st){const L=Math.abs((e.z1_mm||0)-(e.z0_mm||0)),lv=levelOf(st,e);
   for(const m of [...st.marks].sort()){const t=Number((/-(\d{1,2})$/u.exec(m)||[])[1]);if(t&&t!==lv)continue;
    const b=bundle(m);if(b&&near(b.length_mm,L)&&KMD_KEYS.some(k=>b[k])){pick=b;break}}
   // one member of the КМ for all the tiers of the КМД at its place (К1 of the КМ2 −0,100…+19,915 at 02/В, the sheets
   // У102-1 10 500 and У102-2 9 515): split by the tiers — the member keeps the lowest, each tier above is a member of
   // its own (`splits`), each counted in its row of the register (the engineer, 02.12.2026: «В строку КМД (П1-1)»)
   if(!pick&&new Set(st.cols.map(c=>Math.round(Math.min(c.z0_mm||0,c.z1_mm||0)/200))).size===1){
    const tl=[...st.marks].map(m=>({m,t:Number((/-(\d{1,2})$/u.exec(m)||[])[1]),b:bundle(m)})).filter(o=>o.t>=lv&&o.b&&Number(o.b.length_mm)>0&&KMD_KEYS.some(k=>o.b[k])).sort((u,v)=>u.t-v.t);
    const byT=new Map();for(const o of tl)if(!byT.has(o.t))byT.set(o.t,o);const seq=[...byT.values()];
    const sum=seq.reduce((a,o)=>a+Number(o.b.length_mm),0);
    if(seq.length>=2&&seq.every((o,i)=>o.t===lv+i)&&Math.abs(sum-L)<=Math.max(300,L*.08)){
     let z=Math.min(e.z0_mm||0,e.z1_mm||0);const top0=Math.max(e.z0_mm||0,e.z1_mm||0);
     // (the КМД first: the levels of the tiers' own sheets, when each is of its length, they follow one another and the
     // foot and the top are within 1 m of the member of the КМ — 055 У102-1 −0,600…+10,400, У102-2 +10,400…+20,015 on the
     // К1 of the КМ2 −0,100…+19,915, it stood −0,100…+10,900 / +10,900…+19,915)
     const lvOf=o=>{const a=Number(o.b.z0_mm),b=Number(o.b.z1_mm),Lo=Number(o.b.length_mm);return Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(Math.abs(b-a)-Lo)<=Math.max(300,Lo*.05)?[Math.min(a,b),Math.max(a,b)]:null};
     const sl=seq.map(lvOf),bySheet=sl.every(Boolean)&&sl.every((v,i)=>!i||Math.abs(v[0]-sl[i-1][1])<=50)&&Math.abs(sl[0][0]-z)<=1000&&Math.abs(sl[sl.length-1][1]-top0)<=1000;
     if(bySheet)z=sl[0][0];const top=bySheet?sl[sl.length-1][1]:top0;
     seq.forEach((o,i)=>{const z1=bySheet?sl[i][1]:i===seq.length-1?top:z+Number(o.b.length_mm),piece={...o.b,span:[z,z1],tier_mm:[z,z1]};
      if(i===0)pick=piece;else splits.push({of:e,z0_mm:z,z1_mm:z1,kmd:piece});z=z1})}}
   // a sheet shorter than the member, of its tier: the lower piece of a member of several tiers (the upper part
   // 13 240…21 200 of a column — the sheet «Колонна П1-2» 13 240…18 815, the tier 3 not drawn yet): it stays on its
   // piece, from the bottom of the member up by its own length, the levels of its views by that piece (top_mm) —
   // `span_mm` on each part of its data; the 3D keeps it by the length of the piece (scheme-three-view.js kmdPrune)
   if(!pick){for(const m of [...st.marks].sort()){const t=Number((/-(\d{1,2})$/u.exec(m)||[])[1]);if(t!==lv)continue;
    const b=bundle(m),l=Number(b?.length_mm);if(!(l>0)||!(l<L-200)||!KMD_KEYS.some(k=>b[k]))continue;
    const z0=Math.min(e.z0_mm||0,e.z1_mm||0),top=z0+l,span=[z0,top],has=v=>v.top_mm!==null&&v.top_mm!==undefined&&Number.isFinite(Number(v.top_mm));
    const tag=v=>!v||typeof v!=="object"?v:Array.isArray(v)?v.map(x=>x&&typeof x==="object"?{...x,span_mm:span}:x):{...v,span_mm:span};
    pick={...b,span};for(const k of KMD_KEYS)if(b[k])pick[k]=tag(b[k]);
    if(pick.plates&&!has(pick.plates))pick.plates.top_mm=top;
    if(pick.place?.rows)pick.place.rows=pick.place.rows.map(r=>r&&!has(r)?{...r,top_mm:top}:r);
    if(Array.isArray(pick.drill))pick.drill=pick.drill.map(v=>v&&!has(v)&&Math.abs(Number(v.length_mm)-l)<=Math.max(200,l*.08)?{...v,top_mm:top}:v);break}}
  }
  if(pick){for(const k of KMD_KEYS){if(pick[k])e[k]=pick[k];else delete e[k]}e.kmd_mark=pick.mark;if(pick.tier_mm)e.tier_mm=pick.tier_mm;given++;continue}
  // (a piece of the КМД under its own mark keeps the data of its own sheet away from any stack too: Claude put П1-3 of
  // 053 МС л.1.1 4,3 m off its place, 05/Б, and the sheet «Колонна П1-3, П2-3» was cut off it — the copy on the К1 of the
  // КМ stood a bare I50Ш3 +18,815…+21,200, the engineer 09.12.2026 «П1-3»; the cut is for members of the КМ the sheet
  // reached by a mark of the КМ — К1 of the КМ2, КМ3)
  if(!has||e.doc==="КМД"&&KMD_KEYS.some(k=>{const v=e[k],sh=v&&(Array.isArray(v)?v[0]?.sheet:v.sheet);return sh&&(sub.get(e.mark)||bundle(e.mark))?.sheets?.includes(sh)}))continue;
  let cut=false;for(const k of KMD_KEYS){const v=e[k];if(!v)continue;const sh=Array.isArray(v)?v[0]?.sheet:v.sheet;if(placedSheet.has(sh)){delete e[k];cut=true}}
  if(cut)dropped++
 }
 return{given,dropped,splits}
}
function seatBases(elements,draft,merged,catalog){
 const points=[];
 for(const p of draft.pages||[]){
  if(p.docType!=="КМ"&&p.docType!=="КМД монтажные")continue;
  const scope=scopeOf(p.docType,catalog.multi?volumeOf(p):"");
  for(const s of p.schemes||[])for(const b of s.bases||[]){
   const ax=merged.posX.get(b.axis_x),ay=merged.posY.get(b.axis_y);
   if(ax===undefined||ay===undefined)continue;
   points.push({mark:b.mark,scope,x:ax+b.dx_mm,y:ay+b.dy_mm,where:(p.sourceName||"PDF")+", лист "+(p.pdfPage||p.page)})
  }
 }
 if(!points.length)return;
 for(const e of elements){
  // A post on a plate of its own (a roof guard of a verified set) keeps it; so does a column with the base or the step its
  // sheet draws (plate_mm, step: a two-branch column of a verified set).
  if(e.geometry_type!=="column"||e.base?.plate||e.base?.plate_mm||e.base?.step)continue;
  let best=null;
  for(const b of points){if(b.scope!==e.doc)continue;const d=Math.hypot(b.x-e.x_mm,b.y-e.y_mm);if(d<=1500&&(!best||d<best.d))best={d,b}}
  if(!best)continue;
  const detail=catalog.get(markKey(e.doc,best.b.mark))?.base_detail||null;
  e.base={mark:best.b.mark,scheme:best.b.where,...(detail?{anchors:detail.anchors,plate_hole_mm:detail.plate_hole_mm,sheet:detail.source,...(detail.note?{note:detail.note}:{})}:{})}
 }
}
// A two-branch column stands on its axis point as one element; its branches, lattice and upper part are drawn from its
// sheet. The branches spread across the axis named under the view (Б — across the lettered axes); of two unequal
// offsets the shorter one is the outer branch, turned to the nearer edge of the grid (the crane branch inwards), so a
// column on the other edge («Л — зеркально») is mirrored. Members: [along, z0, along, z1, role, profile, across] in mm
// from the column's point and its base level.
function seatColumnLattices(elements,merged,catalog){
 for(const e of elements){
  if(e.geometry_type!=="column"||e.levels==="проверено инженером")continue;
  const d=catalog.get(markKey(e.doc,e.mark))?.column_detail;if(!d?.two_branch)continue;
  const tb=d.two_branch,alongY=tb.axis?merged.posY.has(tb.axis)||!merged.posX.has(tb.axis):true;
  const pos=alongY?e.y_mm:e.x_mm,span=alongY?merged.grid.span_y_mm:merged.grid.span_x_mm;
  const sign=tb.a_mm<tb.b_mm&&pos>span/2?-1:1;
  // The sheet's whole height wins over a level read elsewhere (a crane level taken for the top).
  if(d.height_mm>d.lower_mm&&Math.abs(e.z1_mm-e.z0_mm-d.height_mm)>300){
   e.note=[e.note,"Верх по листу колонны: "+(e.z0_mm+d.height_mm)+" (было "+e.z1_mm+")"].filter(Boolean).join("; ");e.z1_mm=e.z0_mm+d.height_mm
  }
  const H=e.z1_mm-e.z0_mm,low=Math.min(d.lower_mm,H);if(!(low>1000))continue;
  const A=-tb.a_mm,B=tb.b_mm,faces=tb.flange_mm>0?[-tb.flange_mm/2,tb.flange_mm/2]:[0],members=[];
  const p=d.parts||{};
  members.push([A,0,A,low,"branch",p.branch||e.profile||"",0],[B,0,B,low,"branch",p.branch||e.profile||"",0]);
  if(H>low+100)members.push([tb.a_mm<tb.b_mm?A:0,low,tb.a_mm<tb.b_mm?A:0,H,"upper",p.upper||"",0]);
  const nodes=(d.lattice?.nodes_mm||[]).filter(z=>z<low);
  for(const w of faces)nodes.forEach((z,i)=>{
   members.push([A,z,B,z,"strut",p.strut||"",w]);
   const nz=nodes[i+1];if(nz!==undefined)members.push(i%2?[B,z,A,nz,"diag",p.diagonal||"",w]:[A,z,B,nz,"diag",p.diagonal||"",w])
  });
  e.column={dir:alongY?[0,sign]:[sign,0],members,lower_mm:low,parts:p,sheet:d.source};
  e.note=[e.note,"Двухветвевая колонна по листу "+d.source+": ветви "+tb.a_mm+" и "+tb.b_mm+" мм от оси, решётка "+(d.lattice?.count||0)+"×"+(d.lattice?.step_mm||0)].filter(Boolean).join("; ")
 }
}
// Wall rails (girders) on an outer line of the grid stand off it, outside the building: their centre is the chain of the
// node section («870» from the outer face to the axis) less half the width of their section («□180х5» — 90). The
// section of the same axis first, otherwise of any axis.
function seatWallRails(elements,merged,catalog){
 const cx=merged.grid.span_x_mm/2,cy=merged.grid.span_y_mm/2,lettered=n=>/^[А-ЯЁA-Z]$/u.test(n);
 for(const e of elements){
  if(e.group!=="girders"||e.geometry_type==="column"||e.x2_mm===undefined||e.levels==="проверено инженером")continue;
  const cat=catalog.get(markKey(e.doc,e.mark)),list=cat?.rail_offsets;if(!list?.length)continue;
  const alongX=Math.abs(e.y_mm-e.y2_mm)<50,alongY=Math.abs(e.x_mm-e.x2_mm)<50;if(!alongX&&!alongY)continue;
  const v=alongX?(e.y_mm+e.y2_mm)/2:(e.x_mm+e.x2_mm)/2,pos=alongX?merged.posY:merged.posX;
  const name=[...pos].find(([,p])=>Math.abs(p-v)<60)?.[0];if(!name)continue;
  // The section of this axis, otherwise of an axis of the same kind (Б for Л, О8 for О3).
  const r=list.find(x=>x.axis===name)||list.find(x=>lettered(x.axis)===lettered(name));if(!r)continue;
  const w=Number(/(\d{2,3})/.exec(String(e.profile||cat.profile||""))?.[1])||0,d=Math.round(r.edge_mm-w/2);if(!(d>0))continue;
  const out=v<(alongX?cy:cx)?-1:1;
  if(alongX){e.y_mm+=out*d;e.y2_mm+=out*d}else{e.x_mm+=out*d;e.x2_mm+=out*d}
  e.note=[e.note,"Снаружи от оси "+name+" на "+d+" мм (узел: "+r.edge_mm+" до наружной грани"+(w?", сечение "+w:"")+"; "+r.source+")"].filter(Boolean).join("; ")
 }
}
// Members of a plan «… по нижним поясам ферм» (bracing, struts) lie on the bottom chords of the seated trusses, and those
// of «… по верхним поясам», purlins and their ties on the top chords: each end takes the chord level of the truss
// under it (a chord of a pitched truss slopes, so do they). An end with no truss under it keeps its level.
// Height of a section from its designation, mm (I25Б1 → 250, [16П → 160, □180х5 → 180, Тр.140х4 → 140); 0 when unknown.
function sectionHeight(profile){
 // A pair «2L75×6», «2[16П» stands as tall as one of it.
 const t=String(profile||"").replace(/\s+/g,"").replace(/^2(?=[L∟\[])/,"");let m;
 if((m=/^(?:I|І|Дв\.?)?(\d{2,3})(?:ДБ|ДШ|[БШКбшк])\d/.exec(t)))return +m[1]*10;
 // An I-beam М of ГОСТ 19425 for a monorail: «24М».
 if((m=/^(?:I|І|Дв\.?)?(\d{2})[МM]$/.exec(t)))return +m[1]*10;
 if((m=/^(?:I|І|\[|Шв\.?|Дв\.?)(\d{2})(?:[УПуп]|$)/.exec(t)))return +m[1]*10;
 // A tube, a box, an angle, a bent channel «[160×60×4» — the first size; a solid bar «Ø18», «□20» — its size.
 if((m=/^(?:□|Гн\.?□?|Тр\.?|Ø|∅|L|∟|\[)(\d{2,3})[xх×]/.exec(t)))return +m[1];
 if((m=/^(?:Ø|∅|□)(\d{1,3})$/.exec(t)))return +m[1];
 return 0
}
// A platform or a stair landing drawn as a frame of beams carries a grating deck (настил): every cell of one level
// closed by beams on its four sides gets one, on the top of the beams; neighbouring cells are joined into rectangles.
// A cell a flight passes through (going on above the level) is the stair opening and stays open. A deck the drawings
// already gave over the cell is not repeated. Members of buildings (roofs, floors) are left alone: only the beams of
// platforms, landings, porches, raised floors and walkways (not the frame of an annex filed with the platforms).
const DECKED=/площадк|крыльц|фальшпол|мостик|настил/i;
function deckFrames(elements,only){
 // (only the members of the КМ when the КМД is read with its checked scheme: the beams of the КМД tower 054 М1.4–М1.6 cut
 // the cells of the crane platform КМ3 л.20–24 otherwise, its deck ПВ 510 moved through the guard Ог2 — 9 clashes,
 // 12.12.2026; the КМД lays its own deck — kmdDeck)
 const all=elements;if(only)elements=elements.filter(only);
 const own=e=>e.geometry_type==="beam"&&!e.fitting_type&&Math.abs(e.z0_mm-e.z1_mm)<=20&&!/каркас/i.test(e.name||"")&&(e.group==="platforms"||DECKED.test(e.name||"")&&e.group!=="guards"||e.type_key==="stair_landing"||e.type_key==="platform_beam");
 // A flight: a flight element, a sloped stair beam, or a stringer (косоур, тетива) of a platform's stair.
 const beams=elements.filter(own),decks=elements.filter(e=>e.fitting_type==="deck"),flights=elements.filter(e=>e.x2_mm!=null&&Math.abs(e.z1_mm-e.z0_mm)>300&&(e.fitting_type==="flight"||e.group==="stairs"&&e.geometry_type==="beam"||/косоур|тетив/i.test(e.name||"")));
 // Members that may lie on a frame (purlins, ridge beams): beams with two ends, level or at a roof's pitch (not a brace
 // going up through a platform), not flights, guards or decks.
 const roofs=elements.filter(e=>e.geometry_type==="beam"&&!e.fitting_type&&e.x2_mm!=null&&e.group!=="guards"&&!/огражден|поручн/i.test(e.name||"")&&!flights.includes(e)&&
  Math.abs(e.z1_mm-e.z0_mm)<=.25*Math.hypot(e.x2_mm-e.x_mm,e.y2_mm-e.y_mm));
 const levels=new Map();
 for(const b of beams){
  const dx=Math.abs(b.x2_mm-b.x_mm),dy=Math.abs(b.y2_mm-b.y_mm);if(Math.max(dx,dy)<300||Math.min(dx,dy)>30)continue;
  // (the top of the beam by its real depth where the number of the profile is more than 5 mm off: 35Ш1 is 334 mm, not 350 —
  // the grating of the platform +9,500 КМ3 л.25 lay 8 mm over its beams, 01.01.2027)
  const hn=sectionHeight(b.profile),hr=depthOf(b)||hn,top=b.z0_mm+(Math.abs(hr-hn)>10?hr:hn)/2,k=Math.round(top/20)*20;
  if(!levels.has(k))levels.set(k,{top,beams:[]});levels.get(k).beams.push({b,alongX:dx>dy})
 }
 const snap=(v,list)=>{for(const x of list)if(Math.abs(x-v)<=40)return x;list.push(v);return v};
 const added=[];
 for(const [,L] of levels){
  if(L.beams.length<4)continue;
  const xs=[],ys=[],vert=[],hor=[];
  for(const {b,alongX} of L.beams){
   if(alongX){const y=snap((b.y_mm+b.y2_mm)/2,ys);hor.push({at:y,lo:Math.min(b.x_mm,b.x2_mm),hi:Math.max(b.x_mm,b.x2_mm),b})}
   else{const x=snap((b.x_mm+b.x2_mm)/2,xs);vert.push({at:x,lo:Math.min(b.y_mm,b.y2_mm),hi:Math.max(b.y_mm,b.y2_mm),b})}
  }
  // A beam stopping up to 300 mm short of a beam across it on the same level reaches it for the deck (КМ3 л.25: Б1 of the
  // leg at 010 along row Е placed to the brace Кс1, 1000, not 1000 + 245 to the outer Б1 — the leg got no deck;
  // the engineer, 20.12.2026, «где настил?»).
  const reachTo=(segs,cross)=>{for(const s of segs){const c=cross.filter(q=>q.lo<=s.at+60&&q.hi>=s.at-60);
   const up=c.filter(q=>q.at>s.hi+60&&q.at<=s.hi+300).sort((p,q)=>p.at-q.at)[0],dn=c.filter(q=>q.at<s.lo-60&&q.at>=s.lo-300).sort((p,q)=>q.at-p.at)[0];
   if(up)s.hi=up.at;if(dn)s.lo=dn.at}};
  reachTo(hor,vert);reachTo(vert,hor);
  xs.sort((a,b)=>a-b);ys.sort((a,b)=>a-b);if(xs.length<2||ys.length<2||xs.length*ys.length>40000)continue;
  // A side is closed when the beams on its line cover it end to end (a beam may run past it, several may meet on it).
  const closed=(lines,at,lo,hi)=>{const segs=lines.filter(l=>l.at===at&&l.hi>=lo-60&&l.lo<=hi+60).sort((p,q)=>p.lo-q.lo);let reach=lo;
   for(const s of segs){if(s.lo>reach+60)return null;reach=Math.max(reach,s.hi);if(reach>=hi-60)return segs}return null};
  // Cells between neighbouring lines, joined across every side no beam closes: a deck is a region closed by beams all
  // round. A line of the level that stops short (the middle beam of a stair bay next to a platform) splits nothing
  // beyond its own reach. A region open to the outside or with a cell over 12 m is not a deck.
  const nx=xs.length-1,ny=ys.length-1,par=[],find=a=>{while(par[a]!==a)a=par[a]=par[par[a]];return a},leak=new Set(),sideOf=[];
  const most=(segs,lo,hi)=>segs&&segs.reduce((a,q)=>Math.min(hi,q.hi)-Math.max(lo,q.lo)>Math.min(hi,a.hi)-Math.max(lo,a.lo)?q:a).b;
  for(let k=0;k<nx*ny;k++)par[k]=k;
  for(let i=0;i<nx;i++)for(let j=0;j<ny;j++){
   const k=i*ny+j,x0=xs[i],x1=xs[i+1],y0=ys[j],y1=ys[j+1];
   const sides=[closed(vert,x0,y0,y1),closed(vert,x1,y0,y1),closed(hor,y0,x0,x1),closed(hor,y1,x0,x1)];
   sideOf[k]=[most(sides[0],y0,y1),most(sides[1],y0,y1),most(sides[2],x0,x1),most(sides[3],x0,x1)];
   if(x1-x0>12000||y1-y0>12000||!sides[0]&&i===0||!sides[1]&&i===nx-1||!sides[2]&&j===0||!sides[3]&&j===ny-1)leak.add(k);
   if(!sides[1]&&i<nx-1)par[find(k)]=find(k+ny);
   if(!sides[3]&&j<ny-1)par[find(k)]=find(k+1);
  }
  // A strip under 300 is decked only as a part of a wider region (not the gap between two beams side by side).
  const open=new Set([...leak].map(find)),beamOf=new Map(),wide=new Set(),thin=(i,j)=>xs[i+1]-xs[i]<300||ys[j+1]-ys[j]<300;
  // The region is named after the structure most of its sides belong to (a landing framed against a platform beam).
  const byName=new Map(),pre=b=>String(b.name||"").replace(/\s+—.*$/,"");
  for(let k=0;k<nx*ny;k++){const r=find(k);if(!thin(Math.floor(k/ny),k%ny))wide.add(r);
   for(const b of sideOf[k])if(b){if(!byName.has(r))byName.set(r,new Map());const m=byName.get(r),n=pre(b);m.set(n,[(m.get(n)?.[0]||0)+1,m.get(n)?.[1]||b])}}
  for(const [r,m] of byName)beamOf.set(r,[...m.values()].sort((a,b)=>b[0]-a[0])[0][1]);
  // A roof on the frame (the canopy of a porch: purlins from the eaves to a ridge beam laid on its beams, КМ3 л.45 разрез
  // 1-1): its covering lies on the purlins, a flat deck on the frame would have them pass through it. A member lies on the
  // region when a point of it is over one of its cells (clear of the beams closing the cell, not of a line another
  // structure of the level splits it by) at most 600 over the top of the frame.
  const roofed=new Set();
  for(let i=0;i<nx;i++)for(let j=0;j<ny;j++){
   const x0=xs[i],x1=xs[i+1],y0=ys[j],y1=ys[j+1],k=i*ny+j,sd=sideOf[k],m=q=>sd[q]?100:0;
   if(roofs.some(e=>{const h=sectionHeight(e.profile)/2;for(let n=0;n<=8;n++){const t=n/8,x=e.x_mm+(e.x2_mm-e.x_mm)*t,y=e.y_mm+(e.y2_mm-e.y_mm)*t;
    if(x>x0+m(0)&&x<x1-m(1)&&y>y0+m(2)&&y<y1-m(3)){const z=e.z0_mm+(e.z1_mm-e.z0_mm)*t-h;if(z>=L.top-30&&z<=L.top+600)return true}}return false}))roofed.add(find(k))
  }
  const cell=new Map();
  for(let i=0;i<nx;i++)for(let j=0;j<ny;j++){
   const x0=xs[i],x1=xs[i+1],y0=ys[j],y1=ys[j+1],k=i*ny+j,r=find(k);
   if(open.has(r)||!beamOf.has(r)||!wide.has(r))continue;
   const cx=(x0+x1)/2,cy=(y0+y1)/2;
   if(decks.some(d=>{const h=(Number(d.diameter_mm)||0)/2,ax=d.x_mm===d.x2_mm;return Math.abs(d.z0_mm-L.top)<=300&&cx>=Math.min(d.x_mm,d.x2_mm)-(ax?h:0)&&cx<=Math.max(d.x_mm,d.x2_mm)+(ax?h:0)&&cy>=Math.min(d.y_mm,d.y2_mm)-(ax?0:h)&&cy<=Math.max(d.y_mm,d.y2_mm)+(ax?0:h)}))continue;
   // The stair opening: a flight crossing the cell at this level, not ending at it; a flight arriving at this level from
   // below through the cell (under a deck there it would have no headroom); a flight going up from this level over the
   // cell from its edge (the deck stops where the flight starts: a stair tower of a crane platform — настил
   // площадок лестничной клетки только в пролётах 1000, под маршами связи без настила). A flight starting inside the cell
   // keeps the deck (a stair going up from the floor of a platform).
   const inside=(f,z)=>{const t=(z-f.z0_mm)/((f.z1_mm-f.z0_mm)||1),x=f.x_mm+(f.x2_mm-f.x_mm)*t,y=f.y_mm+(f.y2_mm-f.y_mm)*t;return x>x0+100&&x<x1-100&&y>y0+100&&y<y1-100};
   const over=(f,a,b)=>{for(let k=0;k<=8;k++)if(inside(f,a+(b-a)*k/8))return true;return false};
   const through=flights.some(f=>{const lo=Math.min(f.z0_mm,f.z1_mm),hi=Math.max(f.z0_mm,f.z1_mm);
    if(lo<L.top-300&&hi>L.top+300)return inside(f,L.top);
    if(Math.abs(hi-L.top)<=300&&lo<L.top-300)return over(f,Math.max(lo,L.top-2100),L.top-300);
    if(Math.abs(lo-L.top)<=300&&hi>L.top+300)return !inside(f,lo)&&over(f,L.top+300,Math.min(hi,L.top+2100));
    return false});
   if(through||roofed.has(r))continue;
   const b=beamOf.get(r);cell.set(i+":"+j,{i,j,x0,x1,y0,y1,b,r:pre(b)})
  }
  // Cells of a row joined while they follow one another on one structure (over its inner beams, not from a stair landing
  // onto the platform beside it), then rows of the same span joined.
  const rows=[];
  for(let j=0;j+1<ys.length;j++)for(let i=0;i+1<xs.length;i++){const c=cell.get(i+":"+j);if(!c)continue;
   const last=rows[rows.length-1];if(last&&last.j===j&&last.i1===i-1&&last.r===c.r){last.x1=c.x1;last.i1=i}else rows.push({j,i0:i,i1:i,x0:c.x0,x1:c.x1,y0:c.y0,y1:c.y1,r:c.r,b:c.b})}
  const rects=[];
  for(const r of rows){const up=rects.find(q=>q.x0===r.x0&&q.x1===r.x1&&q.j1===r.j-1&&q.r===r.r);if(up){up.y1=r.y1;up.j1=r.j}else rects.push({...r,j1:r.j})}
  // The deck's material by the drawing: the deck its beams name («deck» — the ведомость элементов of the platform, КМ3
  // л.24, л.25 «Н2 ПВ 510» of the crane platforms +16,100 and +9,500), else the deck of the same structure (its treads:
  // «…, марш — ступень С1 — ПВ 510»); without either — a grating, as before (the engineer 16.11.2026 «решётчатый
  // настил … ты этот считал?»: the crane platforms were drawn and weighed as grating, 1,37 t of 3,28).
  const strucOf=e=>String(e.name||"").split(/\s+—\s+|,\s/)[0].trim(),deckOf=new Map();
  for(const d of decks)if(d.profile&&!deckOf.has(strucOf(d)))deckOf.set(strucOf(d),d.profile);
  for(const r of rects){
   // (the edge of the deck stops at the leg of an angle standing on the same beam — Кс1 L75×6 of the stringers at the
   // platform +16,100, КМ3 л.24: the grating ran 3 mm into it)
   for(const e of elements){const q=/^L\s*(\d+)/u.exec(String(e.profile||""));if(!q||e.fitting_type||e.x2_mm==null||Math.abs(e.z0_mm-e.z1_mm)>5)continue;const s=Number(q[1])/2;if(!(e.z0_mm-s<L.top&&e.z0_mm+s>L.top))continue;
    const ax=Math.abs(e.y_mm-e.y2_mm)<=5?["x_mm","x2_mm","y_mm","x0","x1","y0","y1"]:Math.abs(e.x_mm-e.x2_mm)<=5?["y_mm","y2_mm","x_mm","y0","y1","x0","x1"]:null;if(!ax)continue;
    if(Math.max(e[ax[0]],e[ax[1]])<=r[ax[3]]||Math.min(e[ax[0]],e[ax[1]])>=r[ax[4]])continue;const c=e[ax[2]];
    if(c>r[ax[6]]&&c-s<r[ax[6]]&&c-s>r[ax[6]]-10)r[ax[6]]=Math.floor(c-s)-1;else if(c<r[ax[5]]&&c+s>r[ax[5]]&&c+s<r[ax[5]]+10)r[ax[5]]=Math.ceil(c+s)+1}
   const w=r.x1-r.x0,h=r.y1-r.y0,alongX=w>=h,src=r.b,group=src.group==="stairs"?"stairs":"platforms",dp=String(src.deck||deckOf.get(strucOf(src))||"");
   const name=String(src.name||"Площадка").replace(/\s+—.*$/,"").replace(/,\s*площадка$/,"")+(group==="stairs"?", площадка — настил":" — настил");
   added.push({...src,key:(src.key||"deck")+"-n"+added.length,mark:"Настил",name,type_key:group==="stairs"?"stair_landing":"platform",type_name:group==="stairs"?"Площадка лестницы":"Площадка",
    geometry_type:"beam",fitting_type:"deck",group,group_label:group==="stairs"?"Лестницы":"Площадки",profile:dp,profile_standard:"",
    x_mm:alongX?r.x0:(r.x0+r.x1)/2,y_mm:alongX?(r.y0+r.y1)/2:r.y0,x2_mm:alongX?r.x1:(r.x0+r.x1)/2,y2_mm:alongX?(r.y0+r.y1)/2:r.y1,diameter_mm:Math.round(alongX?h:w),
    z0_mm:Math.round(L.top),z1_mm:Math.round(L.top),length_mm:Math.round(Math.max(w,h)),confidence:"low",
    note:dp?"Настил "+dp+" по раме балок площадки (на верх балок) — по ведомости элементов площадки или её ступеням":"Настил по раме балок площадки (на верх балок) — марка настила по чертежу не прочитана, проверьте"})
  }
 }
 all.push(...added);
 return added
}
// Distance from the heel of an angle of a chord to its axis, mm, by the areas of its legs («∟140×10» — 38.7; the first
// size is the upright leg): the truss is given by the axes of its members, the purlins lie on the top of its top chord.
function angleAxisOf(profile){
 const m=/^2?(?:L|∟|Уголок|Уг\.?)?(\d{2,3})[xх×](\d{1,3}(?:[.,]\d+)?)(?:[xх×](\d{1,2}(?:[.,]\d+)?))?$/u.exec(String(profile||"").replace(/\s+/g,""));
 if(!m)return 0;
 const h=+m[1],b=m[3]?+m[2]:h,t=+String(m[3]||m[2]).replace(",",".");
 return h>0&&b>0&&t>0&&t<b?(h*h+(b-t)*t)/(2*(h+b-t)):0
}
function seatOnChords(elements){
 // A welded frame of a wall (a window's rails and posts) carries no purlins.
 const trusses=elements.filter(e=>e.truss?.members?.length&&e.truss.kind!=="frame");if(!trusses.length)return;
 let chordProfile="";
 const zAt=(t,x,role)=>{const m=t.members.filter(q=>q[4]===role).sort((p,q)=>Math.max(0,p[0]-x,x-p[2])-Math.max(0,q[0]-x,x-q[2]))[0];
  if(m)chordProfile=String(m[5]||"");
  return m?m[1]+(m[3]-m[1])*(Math.max(m[0],Math.min(m[2],x))-m[0])/Math.max(1,m[2]-m[0]):null};
 let purlin=null;
 const chordAt=(x,y,role,self)=>{
  let best=null;
  for(const t of trusses){
   if(t===self)continue;
   const a=t.truss.flip?{x:t.x2_mm,y:t.y2_mm}:{x:t.x_mm,y:t.y_mm},b=t.truss.flip?{x:t.x_mm,y:t.y_mm}:{x:t.x2_mm,y:t.y2_mm};
   const L=Math.hypot(b.x-a.x,b.y-a.y);if(L<1000)continue;
   const ux=(b.x-a.x)/L,uy=(b.y-a.y)/L,along=(x-a.x)*ux+(y-a.y)*uy,off=Math.abs((x-a.x)*uy-(y-a.y)*ux);
   if(off>400||along<-300||along>L+300)continue;
   const z=zAt(t.truss,Math.max(0,Math.min(L,along))*t.truss.span_mm/L,role);
   if(z!==null&&(!best||off<best.off))best={off,z:Math.round(t.truss.base_mm+z),profile:chordProfile}
  }
  // A purlin lies on the top chord: its centre over the chord's axis by the chord's angle to its top and half its own
  // height (КМ: прогон на верхнем поясе фермы); at the axis it went half through the chord.
  if(best&&purlin)best.z=Math.round(best.z+angleAxisOf(best.profile)+sectionHeight(purlin.profile)/2);
  return best?.z??null
 };
 for(const e of elements){
  if(e.truss||e.geometry_type==="column"||e.x2_mm===undefined||["Claude","развёртка","проверено инженером"].includes(e.levels))continue;
  const title=String(e.scheme||"");
  const role=/по\s+нижним\s+поясам/iu.test(title)?"bottom":/по\s+верхним\s+поясам/iu.test(title)||e.group==="purlins"?"top":null;
  if(!role)continue;
  purlin=e.group==="purlins"&&role==="top"&&e.geometry_type==="beam"?e:null;
  const z0=chordAt(e.x_mm,e.y_mm,role),z1=chordAt(e.x2_mm,e.y2_mm,role);
  if(z0===null&&z1===null)continue;
  e.z0_mm=z0??z1;e.z1_mm=z1??z0;e.levels=role==="bottom"?"по нижнему поясу фермы":"по верхнему поясу фермы";
  e.note=[e.note,purlin?"Прогон на верхнем поясе фермы под ним: низ прогона — верх пояса":"Отметки по "+(role==="bottom"?"нижнему":"верхнему")+" поясу фермы под элементом"].filter(Boolean).join("; ")
 }
}
// A post of a railing (ограждение лестницы, площадки) is about a metre tall: one of several metres is a level taken from
// another tier (a stair tower of repeated flights: the top moved up with the tier, the foot left on the first one —
// posts of 5–17 m under the handrail, the engineer 25.10.2026: «труба в никуда выходит?»). Its top stays (it is at the
// handrail), the foot comes up by the height of the posts of the same railing (else 1000 mm). Not the rows checked by the
// engineer.
function trimGuardPosts(elements){
 const post=e=>e.group==="guards"&&e.geometry_type==="column"&&/стойк/iu.test(e.name||"");
 const usual=new Map();
 for(const e of elements){const h=e.z1_mm-e.z0_mm;if(post(e)&&h>=600&&h<=1500){const k=String(e.name).replace(/\s+\S*\d[\d,.]*$/u,"");usual.set(k,Math.max(usual.get(k)||0,h))}}
 for(const e of elements){
  if(!post(e)||e.levels==="проверено инженером"||e.z1_mm-e.z0_mm<=2500)continue;
  const h=usual.get(String(e.name).replace(/\s+\S*\d[\d,.]*$/u,""))||1000,was=e.z0_mm;
  e.z0_mm=e.z1_mm-h;e.note=[e.note,"Стойка ограждения была высотой "+(e.z1_mm-was)+" мм — низ поднят на высоту стоек этого ограждения ("+h+" мм), проверьте"].filter(Boolean).join("; ")
 }
}
// A vertical brace is drawn on a plan as a line between two columns (or trusses), with one level from a section. In the
// structure it is a cross in the vertical plane through that line, from the level below to the level above: column
// bases and tops, struts and beams along the same line, the crane beams beside it, the chords of the trusses at its ends.
// The tier holding the drawn level is taken (a level equal to a node level starts the tier above it).
function raiseVerticalBraces(elements){
 const cols=elements.filter(e=>e.geometry_type==="column");
 const trusses=elements.filter(e=>e.truss?.members?.length&&e.truss.kind!=="frame");
 const zAt=(t,x,role)=>{const m=t.members.filter(q=>q[4]===role).sort((p,q)=>Math.max(0,p[0]-x,x-p[2])-Math.max(0,q[0]-x,x-q[2]))[0];
  return m?m[1]+(m[3]-m[1])*(Math.max(m[0],Math.min(m[2],x))-m[0])/Math.max(1,m[2]-m[0]):null};
 const VERTICAL=/^(?:Св|Свк|Вс|СВ|ВС)(?!ф)/u;
 for(const e of elements){
  if(e.geometry_type==="column"||e.truss||e.x2_mm===undefined||!(e.type_key==="brace_vertical"||VERTICAL.test(String(e.mark||"").replace(/\s+/g,"")))||/^Свф/u.test(e.mark))continue;
  if(["Claude","развёртка","проверено инженером"].includes(e.levels)||/поясу фермы|^монтажная схема|^разрез \S+ КМД/u.test(e.levels||""))continue;
  const L=Math.hypot(e.x2_mm-e.x_mm,e.y2_mm-e.y_mm);if(L<1000)continue;
  const ux=(e.x2_mm-e.x_mm)/L,uy=(e.y2_mm-e.y_mm)/L,z=(e.z0_mm+e.z1_mm)/2,levels=[];
  const ends=[{x:e.x_mm,y:e.y_mm},{x:e.x2_mm,y:e.y2_mm}];
  for(const c of cols)if(ends.some(p=>Math.hypot(c.x_mm-p.x,c.y_mm-p.y)<=700))levels.push(c.z0_mm,c.z1_mm);
  for(const h of elements){
   if(h===e||h.geometry_type==="column"||h.x2_mm===undefined)continue;
   if(h.truss){
    const a=h.truss.flip?{x:h.x2_mm,y:h.y2_mm}:{x:h.x_mm,y:h.y_mm},b=h.truss.flip?{x:h.x_mm,y:h.y_mm}:{x:h.x2_mm,y:h.y2_mm},M=Math.hypot(b.x-a.x,b.y-a.y);if(M<1000)continue;
    const vx=(b.x-a.x)/M,vy=(b.y-a.y)/M;
    for(const p of ends){const along=(p.x-a.x)*vx+(p.y-a.y)*vy,off=Math.abs((p.x-a.x)*vy-(p.y-a.y)*vx);
     if(off<=700&&along>=-300&&along<=M+300)for(const role of ["bottom","top"]){const zz=zAt(h.truss,Math.max(0,Math.min(M,along))*h.truss.span_mm/M,role);if(zz!==null)levels.push(Math.round(h.truss.base_mm+zz))}}
    continue
   }
   if(Math.abs(h.z0_mm-h.z1_mm)>50)continue;
   const M=Math.hypot(h.x2_mm-h.x_mm,h.y2_mm-h.y_mm);if(M<500)continue;
   const vx=(h.x2_mm-h.x_mm)/M,vy=(h.y2_mm-h.y_mm)/M;if(Math.abs(ux*vy-uy*vx)>0.1)continue;
   const off=Math.abs((e.x_mm-h.x_mm)*vy-(e.y_mm-h.y_mm)*vx);if(off>1200)continue;
   const t0=(e.x_mm-h.x_mm)*vx+(e.y_mm-h.y_mm)*vy,t1=(e.x2_mm-h.x_mm)*vx+(e.y2_mm-h.y_mm)*vy;
   if(Math.max(t0,t1)<300||Math.min(t0,t1)>M-300)continue;
   levels.push(h.z0_mm)
  }
  const list=[...new Set(levels.filter(Number.isFinite).map(v=>Math.round(v)))].sort((a,b)=>a-b);
  const below=list.filter(v=>v<=z+50),lo=below.length?below[below.length-1]:null;
  const hi=lo===null?null:list.find(v=>v>=lo+500&&v>z+50)??null;
  if(lo===null||hi===null)continue;
  e.z0_mm=lo;e.z1_mm=hi;e.cross=true;e.levels="между узлами по вертикали";
  e.note=[e.note,"Вертикальная связь — крест от "+lo+" до "+hi+" (по колоннам, распоркам и фермам на её линии) — проверьте"].filter(Boolean).join("; ")
 }
}
function seatTrusses(elements,catalog){
 const trusses=elements.map(e=>({e,t:e.geometry_type==="beam"&&!e.truss?catalog.get(markKey(e.doc,e.mark))?.truss:null})).filter(x=>x.t);
 if(!trusses.length)return;
 const cols=elements.filter(c=>c.geometry_type==="column");
 const near=(x,y,list)=>list.filter(c=>Math.hypot(c.x_mm-x,c.y_mm-y)<=1200);
 const seated=new Map();
 const top=t=>Math.max(...t.members.flatMap(m=>[m[1],m[3]]));
 // Level of a chord at a place along the span (the chord nearest to it: the drawn lines stop short of the supports).
 const zAt=(t,x,role)=>{const m=t.members.filter(q=>q[4]===role).sort((p,q)=>Math.max(0,p[0]-x,x-p[2])-Math.max(0,q[0]-x,x-q[2]))[0];
  return m?m[1]+(m[3]-m[1])*(Math.max(m[0],Math.min(m[2],x))-m[0])/Math.max(1,m[2]-m[0]):null};
 const support=(x,y,name,done)=>{
  const c=near(x,y,cols).sort((a,b)=>(normMark(b.mark)===normMark(name))-(normMark(a.mark)===normMark(name))||Math.hypot(a.x_mm-x,a.y_mm-y)-Math.hypot(b.x_mm-x,b.y_mm-y))[0];
  if(c&&(!name||normMark(c.mark)===normMark(name)))return{z:c.z1_mm,named:Boolean(name),by:c.mark};
  // A truss resting on another truss: on its bottom chord at the crossing.
  for(const [o,s] of done){
   if(normMark(o.mark)!==normMark(name))continue;
   const ax=o.x2_mm-o.x_mm,ay=o.y2_mm-o.y_mm,L=Math.hypot(ax,ay);if(L<1)continue;
   const u=((x-o.x_mm)*ax+(y-o.y_mm)*ay)/(L*L),d=Math.abs((x-o.x_mm)*ay-(y-o.y_mm)*ax)/L;
   if(u<-0.05||u>1.05||d>1200)continue;
   const along=(s.flip?1-u:u)*s.t.span_mm,z=zAt(s.t,along,"bottom");
   if(z!==null)return{z:s.base+z,named:true,by:o.mark}
  }
  return c?{z:c.z1_mm,named:false,by:c.mark}:null
 };
 for(let pass=0;pass<3;pass++)for(const {e,t} of trusses){
  if(seated.has(e))continue;
  const L=Math.hypot(e.x2_mm-e.x_mm,e.y2_mm-e.y_mm);if(Math.abs(L-t.span_mm)>Math.max(1500,t.span_mm*0.25))continue;
  const a=support(e.x_mm,e.y_mm,t.left,seated),b=support(e.x2_mm,e.y2_mm,t.left,seated);
  let flip=null,base=null;
  // Only one end over the named support tells the direction (both ends on Фп1 do not).
  if(!t.left&&!t.right&&(a||b)){flip=false;base=(a||b).z}
  else if(a?.named&&!b?.named){flip=false;base=a.z}
  else if(b?.named&&!a?.named){flip=true;base=b.z}
  if(flip===null&&pass<2)continue;
  if(flip===null){
   // The direction of the nearest seated truss along the same line.
   const dir=[e.x2_mm-e.x_mm,e.y2_mm-e.y_mm],other=[...seated.entries()].filter(([o])=>{const v=[o.x2_mm-o.x_mm,o.y2_mm-o.y_mm];return Math.abs(dir[0]*v[1]-dir[1]*v[0])<=0.1*Math.hypot(...dir)*Math.hypot(...v)})
    .sort((p,q)=>Math.hypot(p[0].x_mm-e.x_mm,p[0].y_mm-e.y_mm)-Math.hypot(q[0].x_mm-e.x_mm,q[0].y_mm-e.y_mm))[0];
   if(!other)continue;
   const [o,s]=other,v=s.flip?[o.x_mm-o.x2_mm,o.y_mm-o.y2_mm]:[o.x2_mm-o.x_mm,o.y2_mm-o.y_mm];
   flip=dir[0]*v[0]+dir[1]*v[1]<0;
   const end=flip?support(e.x2_mm,e.y2_mm,t.left,seated):support(e.x_mm,e.y_mm,t.left,seated);
   base=end?end.z:null
  }
  if(base===null||!Number.isFinite(base))base=e.z1_mm-top(t);
  seated.set(e,{t,flip,base});
 }
 // Trusses of one mark rest at one level: one seated on a column that runs past its chord (an end-wall column going up
 // to the roof) or on a lower column of another frame takes the level of most of its mark.
 const byMark=new Map();for(const [e,s] of seated){const k=normMark(e.mark);if(!byMark.has(k))byMark.set(k,[]);byMark.get(k).push(s)}
 for(const list of byMark.values()){
  if(list.length<3)continue;
  const count=new Map();for(const s of list){const k=Math.round(s.base/100);count.set(k,(count.get(k)||0)+1)}
  const [k,n]=[...count].sort((a,b)=>b[1]-a[1])[0];if(n<list.length/2)continue;
  for(const s of list)if(Math.abs(s.base-k*100)>500){s.base=list.find(x=>Math.round(x.base/100)===k).base;s.moved=true}
 }
 // Families of one direction: a mark of its own (Фс2 at the end walls) takes the level of the trusses beside it.
 const all=[...seated];
 for(const [e,s] of all){
  const others=all.filter(([o,q])=>o!==e&&normMark(o.mark)!==normMark(e.mark)&&q.t.span_mm===s.t.span_mm&&Math.abs((e.x2_mm-e.x_mm)*(o.y2_mm-o.y_mm)-(e.y2_mm-e.y_mm)*(o.x2_mm-o.x_mm))<=0.1*Math.hypot(e.x2_mm-e.x_mm,e.y2_mm-e.y_mm)*Math.hypot(o.x2_mm-o.x_mm,o.y2_mm-o.y_mm));
  if(others.length<3)continue;
  const lv=others.map(([,q])=>q.base).sort((a,b)=>a-b),med=lv[Math.floor(lv.length/2)];
  if(lv.filter(v=>Math.abs(v-med)<=200).length>=others.length*0.7&&Math.abs(s.base-med)>500){s.base=med;s.moved=true}
 }
 for(const [e,{t,flip,base,moved}] of seated){
  const zl=zAt(t,0,"bottom")??0,zr=zAt(t,t.span_mm,"bottom")??0;
  e.truss={span_mm:t.span_mm,flip,base_mm:Math.round(base),members:t.members};
  e.z0_mm=Math.round(base+(flip?zr:zl));e.z1_mm=Math.round(base+(flip?zl:zr));
  e.levels="геометрическая схема фермы";
  e.note=[e.note,"Ферма по геометрической схеме"+(moved?", отметка низа — как у соседних ферм":"")+" — проверьте"].filter(Boolean).join("; ")
 }
}
function borrowParts(spec){
 const kg=x=>(Number(x.count)||1)*(Number(x.mass_kg)||0),main=t=>/□|труб|двутавр|^I|швел|^\[/iu.test(String(t||""));
 return spec.map((r,i)=>{const own=r.parts||[],mass=Number(r.mass_kg);if(!own.length||!(mass>0)||main(r.profile))return r;
  const pos=new Set(own.map(x=>Number(x.pos)).filter(Number.isFinite)),have=own.reduce((a,x)=>a+kg(x),0);if(pos.has(1)||!(have<0.6*mass))return r;
  for(let j=i-1;j>=0;j--){const o=spec[j],m1=(o.parts||[]).find(x=>Number(x.pos)===1&&main(x.section));if(!m1)continue;
   const cand=o.parts.filter(x=>Number.isFinite(Number(x.pos))&&!pos.has(Number(x.pos))&&x!==m1).slice(0,10),need=mass/1.01-have;let best=null;
   for(let b=0;b<1<<cand.length;b++){const set=[m1,...cand.filter((x,k)=>b>>k&1)],sum=set.reduce((a,x)=>a+kg(x),0),d=Math.abs(sum-need);if(!best||d<best.d)best={d,set}}
   if(!best||best.d>0.1*need)return r;
   const sec=String(m1.section).replace(/^Тр(?:уба)?\.?\s*квадратн[а-яё]*\s*/iu,"□").replace(/(\d)\s*[хx]\s*(\d)/gu,"$1×$2");
   return{...r,profile:sec,length_mm:m1.length_mm||r.length_mm,parts:[],parts_by:o.mark,borrowed:true,borrowed_parts:[...best.set.map(x=>x.pos),...own.map(x=>x.pos)]}}
  return r})}
module.exports={claudeFrames,claudeScheme,msMirror,stampSlip,viewSlip,sheetTwins,borrowParts,onTopFit,claudeLocal,seatOnKm,sheetNums,msSchemes,symbolTurn,kmdApart,bareMarkOf,bareLetters,withBareMarks,kmdByPlace,tierParts,stampMarks,arScheme,snapBand,overRun,arTrims,frameProfiles,depthOf,instanceStatus,sheetNodes,jointNote,platesBySpec,gussetsBySpec,gussetHoles,typeFor,deckFrames,sectionHeight,seatFramed,seatColumnLattices,seatWallRails,buildPlan,buildCatalog,markKey,scopeOf,volumeOf,mergeGrids,groupFor,normMark,GROUPS,cumulative,seatBases,seatOnChords,raiseVerticalBraces,trimGuardPosts,sectionOutliers,roofProfiles,roofLine,roofOnColumns,purlinsOnBeams,hangTracks,relevelNeighbours,oneLadder};
