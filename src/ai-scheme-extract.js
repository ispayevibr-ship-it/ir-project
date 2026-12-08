"use strict";
/*
 * IR Project: deterministic montage-scheme extraction from vector PDF geometry.
 * No neural network. Input is the page's line segments and text items in
 * top-down PDF points; output is the axis grid in millimetres and element
 * placements in the ir-project-scheme-placements-v1 coordinate convention
 * (X from the leftmost axis to the right, Y from the lowest axis upwards).
 * Every placement keeps its source point on the sheet and a confidence note.
 */
// Axis names: "12", "4а", "Б", "Л/1", "О3", "О6/2" (an extension of the building numbered after axis О).
const AXIS_LABEL=/^(?:[А-ЯЁA-Z]{0,2}\d{1,3}[а-яa-z]?|[А-ЯЁA-Z]{1,2})(?:\/\d{1,2})?$/u;
// "O4" typed with a Latin O and "04" typed with a zero are the same axis "О4".
// (a Latin letter that looks Cyrillic in an axis name — «I», «I1» of the axes И, И1 of the existing building on АР ч.1 л.5
// ИР-71535, «B», «K» exported from CAD —: the Cyrillic axis; «I» is И, «J» is Й (between И2 and К on the plan АР ч.1 л.10,
// as ISO 9 writes them): there is no Latin axis on a Russian drawing)
const AXIS_LOOK={A:"А",B:"В",C:"С",E:"Е",H:"Н",I:"И",J:"Й",K:"К",M:"М",O:"О",P:"Р",T:"Т",X:"Х"};
const {roofPlan}=require("./ai-roof-plan");
const axisName=str=>String(str).trim().replace(/^[OО0](?=\d)/u,"О");
// (only on a sheet whose axes are Cyrillic: a grid of Latin axes «A», «B», «C» stays Latin)
const cyrAxis=s=>String(s).replace(/^[ABCEHIJKMOPTX]{1,2}(?=\d|\/|$)/u,m=>[...m].map(c=>AXIS_LOOK[c]).join(""));
// Upper-case codes ("СВ3") and mixed-case ones ("Сгф3", "Фс1").
const MARK_LABEL=/^([А-ЯЁA-Z]{1,3}|[А-ЯЁA-Z][а-яё]{1,2})(\d{1,4})(?:[-.]\d{1,3})?[а-я]?$/u;
// Sheet references (М1.4) and section names are not shipping marks.
// Sheet references ("КМ1-21", "КМД-3"), sheet sizes and the like are not shipping marks.
// Column bases ("Бк1") are drawn at the column and are not members of the scheme. A radius («R400», the Latin R) is a size.
const NOT_MARK=/^(?:М\d|Л\d|ПК|КМД?\d|КЖ\d|АР\d|Бк\d|R\d{2,4}$)/u,BASE_LABEL=/^Бк\d{1,2}$/u;
// A mark with a hyphen of КМ «Рс-1», «Сг-10», «Св-3», «Ф-1» (written «Рс -1» too) is a mark like «Рс1»; the hyphen stays
// in its name (the marks list has it so). Not on a sheet of АР: there «Пс-12», «Пк-3», «Д-2», «ОК-4» are panels and
// openings its own reader takes (allowed there, they became members of a scheme). Codes of documents and gates, doors, windows «В-6», «Д-2» of the АР
// shown on a plan of КМ are no marks.
const MARK_HYPHEN=/^([А-ЯЁ]{1,3}|[А-ЯЁ][а-яё]{1,2})\s*-\s*(\d{1,3}(?:\.\d{1,2})?[а-я]?)$/u,HYPHEN_DOC=/^(?:АР|КМД?|КЖ|ТХ|ОВ|ВК|ЭМ|ЭО|ГП|АС|КР|ПЗ|ИР|СП|СН|ТУ|В|Д|ОК|П|Пс|Пк|ВтА)$/u;
const arSheetOf=texts=>texts.some(t=>{const s=String(t.str||"").trim();return/-АР\d?$/u.test(s)||/^(?:Пс|Пк|ОК|ВтА)\s*-\s*\d/u.test(s)});
// "А1", "А20" are marks in sets that use this letter for their elements: many different such labels on the sheet.
// Alone, "А3" is a sheet format; А240…А1000 are rebar classes.
const REBAR=/^А(?:240|300|400|500|600|800|1000)[СC]?$/u;
function aMarksOn(texts){
 const seen=new Set();
 for(const t of texts){const s=String(t.str||"").trim();if(/^А\d{1,3}(?:[-.]\d{1,3})?$/u.test(s)&&!REBAR.test(s))seen.add(s)}
 return seen.size>=5
}
// «Все цифровые обозначения отправочных элементов, замаркированные на данной монтажной схеме, имеют буквенный индекс
// "Т"» (355-11 «Площадки»): the scheme writes its marks as bare numbers on leader shelves; the letter is in the notes.
function markIndexOf(texts){
 const all=texts.map(t=>String(t.str||"")).join(" ").replace(/\s+/g," ");
 const m=/цифров\S*\s+(?:обозначени|марк)\S*.{0,160}?буквенн\S*\s+индекс\S*\s*[«"“„]?\s*([А-ЯЁA-Z]{1,3})\s*[»"”]?/iu.exec(all);
 return m?m[1].toUpperCase():null
}
// The letter of the shipping marks of a КМД mounting scheme named after it (053-2026 КМД М1.1 «Монтажная схема "П"»: the
// parts «1-1», «21-2» on it are П1-1, П21-2 of the assembly sheets «Колонна П1-1, П2-1»).
function partIndexOf(texts){
 const all=texts.map(t=>String(t.str||"")).join(" ").replace(/\s+/g," ");
 const m=/монтажн\S*\s+схем\S*\s*[«"“„]\s*([А-ЯЁA-Z]{1,3})\s*[»"”]/iu.exec(all);
 return m?m[1].toUpperCase():null
}
const notMark=(mark,aMarks)=>/^А\d/u.test(mark)?!aMarks||REBAR.test(mark):NOT_MARK.test(mark);
// Prefix of a shipping mark → element kind, by ГОСТ 26047 and КМД practice (src/ai-kmd-rules.js).
const {KIND_BY_CODE,schemeTitleKind,markCode}=require("./ai-kmd-rules");
const {extractFootprints,footprintPlacements,outlineOf}=require("./ai-footprint-extract");
const DEFAULT_KINDS=KIND_BY_CODE;
const KIND_NAMES={column:"Колонна/стойка",brace:"Связь",beam:"Балка/ригель/прогон"};

const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
const median=a=>{if(!a.length)return NaN;const s=[...a].sort((x,y)=>x-y),m=s.length>>1;return s.length%2?s[m]:(s[m-1]+s[m])/2};

function textBox(t){
 // Text baseline-left point in top-down space; italic drafting fonts lean
 // right, the glyph body is about 0.7 of the font size above the baseline.
 const angle=Math.round(t.angle||0);
 if(Math.abs(angle)<10)return{x0:t.x,x1:t.x+t.width,y0:t.y-t.size*0.75,y1:t.y,cx:t.x+t.width/2,cy:t.y-t.size*0.36,angle:0};
 // Rotated (vertical) text: width runs along -Y in top-down coordinates.
 const up=angle>0;
 return{x0:t.x-t.size*0.75,x1:t.x,y0:up?t.y-t.width:t.y,y1:up?t.y:t.y+t.width,
  cx:t.x-t.size*0.36,cy:up?t.y-t.width/2:t.y+t.width/2,angle:up?90:-90};
}

function buildIndex(segments){
 const cell=24,grid=new Map();
 const key=(x,y)=>Math.floor(x/cell)+":"+Math.floor(y/cell);
 segments.forEach((s,i)=>{
  for(const p of [s.a,s.b]){const k=key(p.x,p.y);if(!grid.has(k))grid.set(k,[]);grid.get(k).push(i)}
 });
 return{near(p,r){
  const out=new Set();
  for(let gx=Math.floor((p.x-r)/cell);gx<=Math.floor((p.x+r)/cell);gx++)
   for(let gy=Math.floor((p.y-r)/cell);gy<=Math.floor((p.y+r)/cell);gy++)
    for(const i of grid.get(gx+":"+gy)||[])out.add(i);
  return[...out]
 }}
}

// An axis bubble is a circle drawn around its label; KOMPAS and AutoCAD export
// it as a polygon of short segments, so detect it by endpoints on a ring.
function findBubble(text,segments,index){
 const box=textBox(text);if(box.angle!==0)return null;
 const c0={x:box.cx,y:box.cy};
 const pts=[];
 for(const i of index.near(c0,26)){
  const s=segments[i];
  if(dist(s.a,s.b)>9)continue;
  for(const p of [s.a,s.b]){const d=dist(p,c0);if(d>3&&d<24)pts.push(p)}
 }
 const unique=[...new Map(pts.map(p=>[p.x.toFixed(1)+","+p.y.toFixed(1),p])).values()];
 if(unique.length<10)return null;
 // The label centre is only approximate: search nearby centres for the one
 // with the most endpoints at a common radius.
 let best=null;
 for(let dx=-6;dx<=6;dx+=0.5)for(let dy=-6;dy<=6;dy+=0.5){
  const c={x:c0.x+dx,y:c0.y+dy},ds=unique.map(p=>dist(p,c));
  for(let r=4;r<=20;r+=0.5){
   const n=ds.filter(d=>Math.abs(d-r)<0.6).length;
   if(!best||n>best.n)best={n,c,r}
  }
 }
 if(best.n<10)return null;
 const center=best.c,r=best.r;
 const ring=unique.filter(p=>Math.abs(dist(p,center)-r)<0.6);
 const octants=new Set(ring.map(p=>Math.floor(((Math.atan2(p.y-center.y,p.x-center.x)+Math.PI)/(2*Math.PI))*8)%8));
 if(r<4||r>20||ring.length<10||octants.size<7)return null;
 // The label must sit inside the ring.
 if(dist(c0,center)>r*0.7)return null;
 return{name:axisName(text.str),x:center.x,y:center.y,r}
}

// Collinear runs of horizontal or vertical segments (dash-dot axis lines are
// many short dashes). Returns merged intervals along the line.
function runsAt(segments,orient,pos,tol=0.8,gap=14){
 const iv=[];
 for(const s of segments){
  if(orient==="V"){
   if(Math.abs(s.a.x-s.b.x)>0.3||Math.abs((s.a.x+s.b.x)/2-pos)>tol)continue;
   iv.push([Math.min(s.a.y,s.b.y),Math.max(s.a.y,s.b.y)])
  }else{
   if(Math.abs(s.a.y-s.b.y)>0.3||Math.abs((s.a.y+s.b.y)/2-pos)>tol)continue;
   iv.push([Math.min(s.a.x,s.b.x),Math.max(s.a.x,s.b.x)])
  }
 }
 iv.sort((a,b)=>a[0]-b[0]);
 const out=[];
 for(const [a,b] of iv){
  const last=out[out.length-1];
  if(last&&a<=last[1]+gap){last[1]=Math.max(last[1],b);last.n++}else out.push(Object.assign([a,b],{n:1}))
 }
 return out
}

function axisFromBubble(b,segments){
 let best=null;
 for(const orient of ["V","H"]){
  const centre=orient==="V"?b.x:b.y,along=orient==="V"?b.y:b.x;
  // The ring centre is found to about a point; the axis line may pass a little aside of it. Farther aside (two
  // bubbles 800 mm apart push each other: 355-10, Б 3.2 pt off its line) only when nothing is nearer: a longer line
  // there is a wall or another axis (a КМ set: М and a line 2.2 pt from it).
  const near=new Set([centre]),aside=new Set();
  for(const s of segments){
   const p=orient==="V"?s.a.x:s.a.y,q=orient==="V"?s.b.x:s.b.y,off=Math.abs(p-centre);
   if(Math.abs(p-q)<=0.3&&off>0.6&&off<=Math.min(4,b.r*0.4))(off<=Math.min(3,b.r*0.3)?near:aside).add(Math.round(p*10)/10)
  }
  // Dash-dot patterns differ between CAD programs: a gap up to about two bubble radii is still one axis.
  let any=false;
  const consider=(pos,list)=>{for(const run of runsAt(list,orient,pos,0.8,Math.max(20,b.r*3.5))){
   const len=run[1]-run[0];
   const touch=Math.min(Math.abs(run[0]-along),Math.abs(run[1]-along));
   // The line starts at the bubble edge and does not pass through the label.
   if(touch>b.r+8||(run[0]<along-b.r&&run[1]>along+b.r))continue;
   // Dash-dot axes are drawn as many dashes; a single long solid line is a
   // dimension or outline, not an axis.
   if(len<Math.max(60,b.r*8)||run.n<3)continue;
   any=true;if(!best||len>best.len)best={orient,pos,span:[run[0],run[1]],len}
  }};
  for(const pos of near)consider(pos,segments);
  if(!any)for(const pos of aside)consider(pos,segments);
  for(const pos of aside)near.add(pos);
  // A stroke just past the bubble (the heavy line of a section mark drawn on the axis) joins the axis across the
  // bubble: each side of the bubble is taken alone.
  if(!best||best.orient!==orient)for(const pos of near)for(const side of [-1,1])consider(pos,segments.filter(s=>{
   const p=orient==="V"?[s.a.y,s.b.y]:[s.a.x,s.b.x];return side<0?Math.max(...p)<=along-b.r*0.5:Math.min(...p)>=along+b.r*0.5}));
 }
 return best?{name:b.name,orient:best.orient,pos:best.pos,span:best.span,bubbles:[b]}:null
}

// The place of an axis name in its row: numbers by value («О4/1» after О4), letters by the alphabet of axes
// (ГОСТ 21.101: no Ё, З, Й, О, Х, Ц, Ч, Щ, Ъ, Ы, Ь), a fraction just after its letter or number.
const AXIS_SEQ="АБВГДЕЖИКЛМНПРСТУФШЭЮЯ";
function axisRank(name){
 // (a letter's fraction «А/1» is the letter's, not a number with the prefix «А/»: Б between А/1 and В, АР ч.1 л.5 ИР-71535)
 const l=/^([А-ЯЁA-Z])(?:\/(\d{1,2}))?$/u.exec(name),k=l?AXIS_SEQ.indexOf(l[1]):-1;
 const n=k<0&&/^(\D*?)(\d+)(?:\/(\d{1,2}))?$/u.exec(name);if(n)return{p:n[1],v:Number(n[2])+(n[3]?Number(n[3])/100:0)};
 return k>=0?{p:"#",v:k+(l[2]?Number(l[2])/100:0)}:null
}

function mergeAxes(axes){
 const out=[];
 for(const a of axes){
  // Side-by-side plans repeat axis names at the same height; only bubbles
  // at both ends of one continuous line belong to the same axis.
  const same=out.find(o=>o.orient===a.orient&&o.name===a.name&&Math.abs(o.pos-a.pos)<1.5&&
   a.span[0]<=o.span[1]+20&&a.span[1]>=o.span[0]-20);
  if(same){same.span=[Math.min(same.span[0],a.span[0]),Math.max(same.span[1],a.span[1])];same.bubbles.push(...a.bubbles)}
  else out.push({...a,bubbles:[...a.bubbles]})
 }
 return out
}

// One grid line labelled differently at its two ends (old and new numbering, "3" on the left, "В" on the right):
// the name of the kind most lines of that direction use (letters or numbers) is kept.
function oneName(list){
 const digit=a=>/^\d/.test(a.name),digits=list.filter(digit).length,preferDigits=digits*2>list.length;
 const out=[];
 for(const a of [...list].sort((x,y)=>(digit(x)===preferDigits?0:1)-(digit(y)===preferDigits?0:1))){
  const same=out.find(o=>Math.abs(o.pos-a.pos)<3);
  if(same){if(same.name!==a.name)same.alias=a.name;continue}
  out.push({...a})
 }
 return out
}

function groupSchemes(axes){
 const parent=axes.map((_,i)=>i);
 const find=i=>parent[i]===i?i:(parent[i]=find(parent[i]));
 // A dash-dot line may start with a gap of up to a dash before the line it meets.
 const crosses=(v,h)=>v.pos>=h.span[0]-15&&v.pos<=h.span[1]+15&&h.pos>=v.span[0]-15&&h.pos<=v.span[1]+15;
 axes.forEach((a,i)=>axes.forEach((b,j)=>{
  if(j<=i||a.orient===b.orient)return;
  const [v,h]=a.orient==="V"?[a,b]:[b,a];
  if(crosses(v,h))parent[find(i)]=find(j)
 }));
 const groups=new Map();
 axes.forEach((a,i)=>{const k=find(i);if(!groups.has(k))groups.set(k,[]);groups.get(k).push(a)});
 // Sections and details carry one or two bubbles; a plan has a grid. A small plan of a porch or a platform may be tied
 // to one or two axes each way (О7 and Б crossing): kept as «local», a scheme only with its title and dimensions (below).
 return[...groups.values()].filter(g=>g.some(a=>a.orient==="V")&&g.some(a=>a.orient==="H"))
  .filter(g=>{const nv=g.filter(a=>a.orient==="V").length,nh=g.filter(a=>a.orient==="H").length;if(nv>=2&&nh>=2)return true;
   // A plan along one row of the grid (КМ1 л.35: «Схема расположения элементов крепления … по оси Л» — О3…О8 crossing Л,
   // К and М bubbles only marking the way): a strip of the main grid, its axes named — read like a plan.
   if(nv>=3&&nh===1){g.strip=true;return true}
   // A long run of axes with one crossing line is a wall elevation or a detail of the main grid, not a small structure.
   g.local=true;return nv<=2&&nh<=2})
}

// Drawings are made at standard scales: millimetres per point of 1:N is N·25.4/72.
const SCALES=[1,2,2.5,4,5,10,15,20,25,40,50,75,100,150,200,250,300,400,500,800,1000];
// The scale of a view tied to one axis each way, from its dimensions: the dimension line just under a horizontal
// number (or beside a vertical one) and the extension lines crossing it nearest to the number on each side.
function dimensionsOf(texts,segments){
 const H=[],V=[],ticks=[],short=[],stubH=[],stubV=[];
 for(const q of segments){
  const dx=Math.abs(q.a.x-q.b.x),dy=Math.abs(q.a.y-q.b.y);
  // (a stub of a dimension line between two ticks of a short size — 5…6 pt, ИР-71535 АР ч.1 л.5 «370», «400» —: no line
  // of its own, it joins the pieces either side into one)
  if(dy<0.3&&dx>=3&&dx<8)stubH.push({c:(q.a.y+q.b.y)/2,lo:Math.min(q.a.x,q.b.x),hi:Math.max(q.a.x,q.b.x)});
  else if(dx<0.3&&dy>=3&&dy<4)stubV.push({c:(q.a.x+q.b.x)/2,lo:Math.min(q.a.y,q.b.y),hi:Math.max(q.a.y,q.b.y)});
  if(dy<0.3&&dx>=8)H.push({c:(q.a.y+q.b.y)/2,lo:Math.min(q.a.x,q.b.x),hi:Math.max(q.a.x,q.b.x)});
  else if(dx<0.3&&dy>=4)V.push({c:(q.a.x+q.b.x)/2,lo:Math.min(q.a.y,q.b.y),hi:Math.max(q.a.y,q.b.y)});
  // The ticks of the ends of dimensions: short strokes at 45° across the dimension line.
  else{const l=Math.hypot(dx,dy);if(l>=0.5&&l<=14&&dx>=l*0.5&&dy>=l*0.5){const k={x:(q.a.x+q.b.x)/2,y:(q.a.y+q.b.y)/2,l,s:Math.sign((q.b.x-q.a.x)*(q.b.y-q.a.y)),a:q.a,b:q.b};short.push(k);if(l>=2)ticks.push(k)}}
 }
 // (a diamond on a dimension line — the dot under a short size written past its span, ГПЭС л. 81 «60 для К158» —: a side of a
 // closed rhombus of short strokes, each end joined to a stroke the other way, their far ends joined by one this way — no
 // tick; its «60» took the end and the dot for its span. Not the strokes of a zigzag of hatching: open)
 const cell=new Map(),ck=(x,y)=>Math.round(x*2)+","+Math.round(y*2);
 for(const k of short)for(const e of [k.a,k.b]){const c=ck(e.x,e.y);if(!cell.has(c))cell.set(c,[]);cell.get(c).push(k)}
 const at=(e,s,not)=>{const out=[],X=Math.round(e.x*2),Y=Math.round(e.y*2);for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++)for(const o of cell.get((X+i)+","+(Y+j))||[]){
  if(o===not||o.s!==s||out.includes(o))continue;const f=Math.hypot(o.a.x-e.x,o.a.y-e.y)<=0.3?o.b:Math.hypot(o.b.x-e.x,o.b.y-e.y)<=0.3?o.a:null;if(f)out.push({o,f})}return out};
 const dot=k=>at(k.a,-k.s,k).some(p=>at(k.b,-k.s,k).some(q=>q.o!==p.o&&at(p.f,k.s,p.o).some(r=>r.o!==k&&(Math.hypot(r.f.x-q.f.x,r.f.y-q.f.y)<=0.3))));
 const dots=ticks.filter(dot);
 if(dots.length)ticks.splice(0,ticks.length,...ticks.filter(k=>!dots.includes(k)));
 // A line drawn in pieces end to end is one line (ГПЭС К36: the line of «7350» in three pieces, its number over the
 // middle one).
 const joined=list=>{const out=[];for(const l of list.sort((a,b)=>a.c-b.c||a.lo-b.lo)){const p=out[out.length-1];
  if(p&&Math.abs(p.c-l.c)<0.05&&l.lo<=p.hi+0.5){p.hi=Math.max(p.hi,l.hi)}else out.push({...l})}return out};
 H.splice(0,H.length,...joined(H.concat(stubH)).filter(l=>l.hi-l.lo>=8));V.splice(0,V.length,...joined(V.concat(stubV)).filter(l=>l.hi-l.lo>=4));
 const out=[];
 for(const t of texts){
  const v=numberValue(t.str);if(!(v>=50))continue;
  const b=textBox(t),flat=b.angle===0;
  // Along: the direction of the dimension; the line lies 0.3–4 pt off the text's baseline.
  const at=flat?b.cx:b.cy,base=flat?b.y1:b.x1,along=flat?H:V,across=flat?V:H;
  // A large number stands a little farther off its line (ГПЭС М1.25: up to 5.4 pt at 15 pt); the longest line under
  // it is the size's. A short size is written past the end of its line, over its end.
  const band=along.filter(l=>l.c>=base+0.3&&l.c<=base+Math.max(4,(Number(t.size)||0)*0.4)),[u0,u1]=flat?[b.x0,b.x1]:[b.y0,b.y1];
  const longest=list=>list.reduce((p,l)=>!p||l.hi-l.lo>p.hi-p.lo?l:p,null);
  let line=longest(band.filter(l=>l.lo<=at&&l.hi>=at))||longest(band.filter(l=>l.lo<=u1&&l.hi>=u0)),shelf=0;
  // A dimension line broken where its number is — in the break of a view drawn with the middle left out (ГПЭС К36:
  // «7350» in a gap of 300 pt of its line): the two pieces on one line either side of it, the nearest.
  if(!line){
   const z=Number(t.size)||10,left=band.filter(l=>l.hi<=u0+2&&u0-l.hi<=z*15).sort((a,b)=>b.hi-a.hi);
   // (not a piece that carries a number of its own — the shelf of the next short size, АР ч.1 л.5: «370 370» over the
   // ends of two short sizes either side, the first took both shelves for one line of 5630)
   const owned=l=>texts.some(q=>q!==t&&numberValue(q.str)>=10&&(()=>{const qb=textBox(q);if(qb.angle!==b.angle)return false;const qa=flat?qb.cx:qb.cy,qs=flat?qb.y1:qb.x1;return qa>=l.lo&&qa<=l.hi&&l.c>=qs+0.3&&l.c<=qs+Math.max(4,(Number(q.size)||0)*0.4)})());
   for(const l of left){if(owned(l))continue;const r=band.filter(q=>Math.abs(q.c-l.c)<=0.3&&q.lo>=u1-2&&q.lo-u1<=z*15&&!owned(q)).sort((a,b)=>a.lo-b.lo)[0];if(r){line={c:l.c,lo:l.lo,hi:r.hi};break}}
   // (a short size written a little past the end of its shelf — the shelf ends 1…1.5 of the number's height before it, АР
   // ч.1 л.5 «370» over the gutter —: that shelf is its line, the size beyond its far end)
   if(!line){const l=band.filter(l=>l.hi<=u0+0.5&&u0-l.hi<=z*1.5&&!owned(l)).sort((a,b)=>b.hi-a.hi)[0],r=band.filter(q=>q.lo>=u1-0.5&&q.lo-u1<=z*1.5&&!owned(q)).sort((a,b)=>a.lo-b.lo)[0];
    const p=l&&(!r||u0-l.hi<=r.lo-u1)?l:r;if(p){line=p;shelf=p===l?1:-1}}
  }
  if(!line)continue;
  const ext=across.filter(e=>e.lo<=line.c+3&&e.hi>=line.c-3&&e.c>=line.lo-1&&e.c<=line.hi+1).map(e=>e.c);
  // A dimension's own extension lines never cross its number: one that does (the middle tick of the chain above,
  // run down through the overall dimension «2430» under «1215 1215») is passed over.
  const [t0,t1]=flat?[b.x0,b.x1]:[b.y0,b.y1],m=(t1-t0)*0.2,cross=ext.some(c=>c>t0+m&&c<t1-m);
  let lo=Math.max(...ext.filter(c=>cross?c<=t0+m:c<at)),hi=Math.min(...ext.filter(c=>cross?c>=t1-m:c>at));
  // A short size written past its extension lines (ГПЭС М1.25: «100» beside its 8.6 pt): the two lines on its side,
  // the number starting right at the nearer one (a number 10 pt off is another size's).
  // (or farther off, when its dimension line runs on from that extension line out under the number — the shelf it is
  // written on, ГПЭС К8 «2 - 2»: «45» 16 pt past the end of the line of «4215», the line drawn on under it — and ending
  // there, within 0.6 of its height (К8 «60»: 6 pt): a line running on past the number is a longer size whose far
  // extension line is out of reach, ГПЭС В38 «300»: 32 pt)
  // (The words written with it on the shelf, aligned with it, «50» over «для К85» under it, ГПЭС «Вид Е», are on it too.)
  const gap=Math.max(4,(Number(t.size)||0)*0.3),tm=(t0+t1)/2,end=Math.max(4,(Number(t.size)||0)*0.6);let past=0;
  const label=dir=>{let e=dir>0?t1:t0;for(const q of texts){if(q===t)continue;const qb=textBox(q);if(qb.angle!==b.angle)continue;
   const [q0,q1]=flat?[qb.x0,qb.x1]:[qb.y0,qb.y1];if(Math.abs((flat?qb.y0+qb.y1:qb.x0+qb.x1)/2-line.c)>(Number(t.size)||10)*1.5)continue;
   if(Math.abs(q0-t0)<=2||Math.abs(q1-t1)<=2)e=dir>0?Math.max(e,q1):Math.min(e,q0)}return e};
  // (a dot on its line under it — the shelf run on past it to its label, «60 для К158» —: a size written past its span)
  const dot=dots.some(k=>Math.abs((flat?k.y:k.x)-line.c)<=1.5&&(flat?k.x:k.y)>=t0-2&&(flat?k.x:k.y)<=t1+2);
  if(shelf>0&&!Number.isFinite(hi)||shelf<0&&!Number.isFinite(lo)){const e=[...new Set(ext.filter(c=>shelf>0?c<at:c>at).map(c=>Math.round(c*10)/10))].sort((a,b)=>shelf>0?b-a:a-b);if(e.length>=2){lo=Math.min(e[0],e[1]);hi=Math.max(e[0],e[1]);past=shelf}}
  else if(!Number.isFinite(hi)){const below=[...new Set(ext.filter(c=>c<at).map(c=>Math.round(c*10)/10))].sort((a,b)=>b-a);if(below.length>=2&&(t0-below[0]<=gap||line.lo<=below[0]+0.5&&(dot||line.hi>=tm&&(line.hi<=t1+end||line.hi<=label(1)+end)))){hi=below[0];lo=below[1];past=1}}
  else if(!Number.isFinite(lo)){const above=[...new Set(ext.filter(c=>c>at).map(c=>Math.round(c*10)/10))].sort((a,b)=>a-b);if(above.length>=2&&(above[0]-t1<=gap||line.hi>=above[0]-0.5&&(dot||line.lo<=tm&&(line.lo>=t0-end||line.lo>=label(-1)-end)))){lo=above[0];hi=above[1];past=-1}}
  // The ticks on the line mark the ends of its dimensions: an extension line of another dimension crossing an overall
  // one has none there (ГПЭС К17а: «4320» over «60 4215 45» took the extension lines of the chain for its ends).
  const marks=[...new Set(ticks.filter(k=>Math.abs((flat?k.y:k.x)-line.c)<=1.2&&(flat?k.x:k.y)>=line.lo-1&&(flat?k.x:k.y)<=line.hi+1).map(k=>Math.round((flat?k.x:k.y)*10)/10))];
  if(marks.length>=2){
   const tlo=Math.max(...marks.filter(c=>cross?c<=t0+m:c<at)),thi=Math.min(...marks.filter(c=>cross?c>=t1-m:c>at));
   if(Number.isFinite(tlo)&&Number.isFinite(thi)&&thi-tlo>=4){lo=tlo;hi=thi}
   // (a size written past its span: the two ticks next to it on its side — a line crossing there with no tick is no end
   // of it, ГПЭС К37а «90»: the axis of the joint between its ends)
   const side=past?marks.filter(c=>past<0?c>at:c<at).sort((a,b)=>past<0?a-b:b-a):[];
   if(side.length>=2&&Math.abs(side[1]-side[0])>=4){lo=Math.min(side[0],side[1]);hi=Math.max(side[0],side[1])}
  }
  if(!(Number.isFinite(lo)&&Number.isFinite(hi)&&hi-lo>=4))continue;
  // (a number standing at an end of its span, far off its middle, beside a span beyond that end too short to hold it:
  // maybe that short size written on past it, over the next one's line — see below)
  const ends=[...new Set(ext.concat(marks))],w=t1-t0,z=Number(t.size)||10;let alt=null;
  if(hi-lo>w*4&&t0-lo>=-1&&t0-lo<=z&&(at-lo)<(hi-lo)*0.25){const p=Math.max(...ends.filter(c=>c<lo-0.5));if(lo-p<w)alt=[p,lo]}
  else if(hi-lo>w*4&&hi-t1>=-1&&hi-t1<=z&&(hi-at)<(hi-lo)*0.25){const p=Math.min(...ends.filter(c=>c>hi+0.5));if(p-hi<w)alt=[hi,p]}
  out.push({v,lo,hi,flat,line:line.c,from:line.lo,to:line.hi,text:t,...(alt?{alt}:{})})
 }
 // Two numbers over one span: the one off its middle is the short size beyond its end, written on past its own two
 // extension lines (ГПЭС К17 «3 - 3»: «60 !» over the start of «4215»).
 const mid=d=>{const b=textBox(d.text);return Math.abs((d.flat?b.cx:b.cy)-(d.lo+d.hi)/2)};
 for(const d of out)if(d.alt&&out.some(o=>o!==d&&o.flat===d.flat&&Math.abs(o.line-d.line)<0.5&&Math.abs(o.lo-d.lo)<0.5&&Math.abs(o.hi-d.hi)<0.5&&mid(o)<mid(d))){d.lo=d.alt[0];d.hi=d.alt[1]}
 for(const d of out)delete d.alt;
 return out
}
function dimensionScale(texts,segments,measured){
 const dims=dimensionsOf(texts,segments);
 // Details of a larger scale may stand beside the plan («5-5», 1:10): of the standard scales that at least three
 // dimensions agree with, the one of the overall dimension (the largest number) is the plan's.
 let best=null;
 for(const k of SCALES){
  const n=k*25.4/72,agree=dims.filter(d=>Math.abs(d.v/(d.hi-d.lo)-n)/n<=0.04);
  if(agree.length<3)continue;
  const top=Math.max(...agree.map(d=>d.v));
  if(!best||top>best.top)best={n,top}
 }
 if(best||!measured)return best?best.n:NaN;
 // A sheet printed at another size (ГПЭС М1.27: 14.7 mm a point, of no scale of the list): the ratio that at least three
 // dimensions agree on within 3 %, two of every three found (asked for local views by their axes; a frame read so
 // would take in elevations). A view drawn out of scale (ГПЭС М1.25: the plan of a stair, its sizes 11…14 mm a point)
 // is not read so. Sizes of another scale altogether (a node beside it at 2.4 mm a point) are of another view, not
 // against it.
 const r=dims.map(d=>({k:d.v/(d.hi-d.lo),v:d.v}));let most=null;
 for(const m of r){const agree=r.filter(x=>Math.abs(x.k-m.k)/m.k<=0.03),near=r.filter(x=>Math.abs(x.k-m.k)/m.k<=0.25);if(agree.length<3||agree.length*3<near.length*2)continue;
  const top=Math.max(...agree.map(x=>x.v));if(!most||agree.length>most.agree.length||agree.length===most.agree.length&&top>most.top)most={agree,top}}
 if(!most)return NaN;
 const ks=most.agree.map(x=>x.k).sort((a,b)=>a-b),k=ks[Math.floor(ks.length/2)];
 // Measured round a view (its neighbours' sizes taken in): two sizes of the view itself agree too — node details beside
 // a plan (М1.1: «50», «78» by the purlin chains of the plan) are not read by the plan's sizes.
 if(Array.isArray(measured)&&dimensionsOf(measured,segments).filter(d=>Math.abs(d.v/(d.hi-d.lo)-k)/k<=0.03).length<2)return NaN;
 return k
}

// Sizes read from a picture a digit off (ГПЭС М1.9: «1175» and «125» for the «1125» of the chain, the italic 2 taken
// for 7, the first of two 1s lost): a size its drawn length at the plan's scale disagrees with by over 2 % takes the
// number one digit away from it (one changed, added or dropped) that agrees within 1.5 %, one the sheet has more of
// first. Sizes of the text layer are as drawn.
function fixReadSizes(texts,segments,scale){
 const fixed=new Map(),dims=dimensionsOf(texts.filter(t=>t.ocr),segments),times=new Map();
 for(const d of dims)times.set(d.v,(times.get(d.v)||0)+1);
 for(const d of dims){
  const L=(d.hi-d.lo)*scale,v=d.v;if(Math.abs(v-L)<=Math.max(v*0.02,15))continue;
  const s=String(v),near=[];
  for(let i=0;i<=s.length;i++)for(const c of "0123456789"){
   if(i<s.length)near.push(s.slice(0,i)+c+s.slice(i+1));
   near.push(s.slice(0,i)+c+s.slice(i))
  }
  for(let i=0;i<s.length;i++)near.push(s.slice(0,i)+s.slice(i+1));
  // A size the sheet has more of goes first («1175» drawn 1140 long is the 1125 of its chain, not 1145).
  const best=near.filter(x=>/^[1-9]/.test(x)).map(Number).filter(x=>Math.abs(x-L)<=L*0.015).sort((a,b)=>(times.get(b)||0)-(times.get(a)||0)||Math.abs(a-L)-Math.abs(b-L))[0];
  if(best)fixed.set(d.text,{...d.text,str:String(best),read:d.text.str})
 }
 return fixed.size?texts.map(t=>fixed.get(t)||t):texts
}
// A view drawn out of scale (the plan of a stair, ГПЭС М1.25: 1305, 1938 and 1110 drawn at 11.8, 10.5 and 14.1 mm a
// point): a point is read by the chain of sizes along its direction, each piece by its own size. The chain through the
// axis (a node of it or standing in one of its pieces) gives millimetres from the axis, growing with the sheet point;
// past its ends the end piece goes on. Null without a chain of two pieces through the axis.
function chainMap(dims,flat,axis){
 const nodes=[],node=p=>{let n=nodes.find(n=>Math.abs(n.pt-p)<=1.5);if(!n)nodes.push(n={pt:p,mm:null,edges:[]});return n};
 for(const d of dims.filter(d=>d.flat===flat)){const a=node(d.lo),b=node(d.hi);if(a===b)continue;a.edges.push({to:b,v:d.v});b.edges.push({to:a,v:-d.v})}
 let best=null;
 for(const start of nodes){
  if(start.mm!==null)continue;
  const part=[start];start.mm=0;
  for(let i=0;i<part.length;i++)for(const e of part[i].edges)if(e.to.mm===null){e.to.mm=part[i].mm+e.v;part.push(e.to)}
  const lo=Math.min(...part.map(n=>n.pt)),hi=Math.max(...part.map(n=>n.pt));
  if(part.length>=3&&axis>=lo-2&&axis<=hi+2&&(!best||part.length>best.length))best=part
 }
 if(!best)return null;
 // Overall sizes over the pieces may disagree with their sum by a rounding: each node keeps its first reading. The
 // millimetres must grow with the point.
 const pts=[...best].sort((a,b)=>a.pt-b.pt);
 if(pts.some((n,i)=>i&&n.mm-pts[i-1].mm<=0))return null;
 const u=pt=>{let i=pts.findIndex(n=>n.pt>=pt);if(i<0)i=pts.length-1;else if(i===0)i=1;
  const a=pts[i-1],b=pts[i];return a.mm+(pt-a.pt)*(b.mm-a.mm)/(b.pt-a.pt)};
 const at=u(axis),k=(pts[pts.length-1].mm-pts[0].mm)/(pts[pts.length-1].pt-pts[0].pt);
 return{mm:pt=>u(pt)-at,nodes:pts.map(n=>Math.round(n.mm-at)),k}
}

// A plan drawn without axes («Схема расположения балок на отм. +5,500; +11,100» of a platform standing on its own): the
// view under its title is framed by its overall dimensions — the longest one each way, between its extension lines.
// The frame takes the place of the axes (named ▯1, ▯2 and ▯А, ▯Б, which no grid shares); the plan of the set puts it
// on the outline of the same size on the location plan.
// Levels named in a title: «на отм. +5,500; +11,100» → [5500, 11100].
function titleLevels(title){
 const m=/отм\s*\.?\s*(.*)$/iu.exec(String(title||""));if(!m)return[];
 return[...m[1].matchAll(/([+−-]?\d{1,2})[,.](\d{3})/gu)].map(x=>Math.round(Number((x[1]+"."+x[2]).replace("−","-"))*1000))
}
// What a framed plan covers: its frame and every member drawn beside it (the stair of a platform), in plan mm.
function extentOf(placements,f){
 const xs=[0,f.w_mm],ys=[0,f.h_mm];
 for(const p of placements){for(const k of ["x_mm","x2_mm"])if(Number.isFinite(p[k]))xs.push(p[k]);for(const k of ["y_mm","y2_mm"])if(Number.isFinite(p[k]))ys.push(p[k])}
 // A flight's width lies across its run.
 for(const p of placements.filter(p=>p.fitting_type==="flight")){const h=(p.diameter_mm||0)/2;if(p.x_mm===p.x2_mm)xs.push(p.x_mm-h,p.x_mm+h);else ys.push(p.y_mm-h,p.y_mm+h)}
 // The parts it occupies: the frame and each flight.
 const shapes=[{x0:0,x1:f.w_mm,y0:0,y1:f.h_mm},...placements.filter(p=>p.fitting_type==="flight").map(p=>{const h=(p.diameter_mm||0)/2;
  return p.x_mm===p.x2_mm?{x0:p.x_mm-h,x1:p.x_mm+h,y0:Math.min(p.y_mm,p.y2_mm),y1:Math.max(p.y_mm,p.y2_mm)}:{x0:Math.min(p.x_mm,p.x2_mm),x1:Math.max(p.x_mm,p.x2_mm),y0:p.y_mm-h,y1:p.y_mm+h}})];
 return{x0:Math.min(...xs),x1:Math.max(...xs),y0:Math.min(...ys),y1:Math.max(...ys),shapes}
}
function framedGroups(titles,texts,segments,claimed){
 const out=[];
 for(const t of titles){
  if(claimed.has(t))continue;
  // (a layout of wall panels or a facade is drawn on its own row of axes, read by the АР reader — no plan without axes:
  // «Схема раскладки стеновых панелей по ряду 08» on АР ч.2 л.2 ИР-71535 made a scheme «▯1», «▯2» of a 28 pt frame)
  if(/раскладк|стенов\S*\s+панел|сэндвич|фасад|развертк|развёртк/iu.test(String(t.str||"")))continue;
  const b=textBox(t);
  const row=titles.filter(o=>o!==t&&Math.abs(textBox(o).cy-b.cy)<60).map(o=>textBox(o).cx);
  const left=Math.max(b.cx-320,...row.filter(x=>x<b.cx).map(x=>(x+b.cx)/2)),right=Math.min(b.cx+320,...row.filter(x=>x>b.cx).map(x=>(x+b.cx)/2));
  const below=titles.filter(o=>o!==t&&textBox(o).cy>b.cy+60&&Math.abs(textBox(o).cx-b.cx)<220).map(o=>textBox(o).cy-20);
  const top=b.cy+(t.size||10)*1.6,bottom=Math.min(b.cy+800,...below);
  const zone=texts.filter(u=>{const c=textBox(u);return c.cx>left&&c.cx<right&&c.cy>top&&c.cy<bottom});
  const dims=dimensionsOf(zone,segments.filter(q=>Math.max(q.a.x,q.b.x)>left&&Math.min(q.a.x,q.b.x)<right&&Math.max(q.a.y,q.b.y)>top&&Math.min(q.a.y,q.b.y)<bottom));
  const scale=dimensionScale(zone,segments.filter(q=>Math.max(q.a.x,q.b.x)>left&&Math.min(q.a.x,q.b.x)<right&&Math.max(q.a.y,q.b.y)>top&&Math.min(q.a.y,q.b.y)<bottom));
  if(!Number.isFinite(scale))continue;
  const fits=d=>Math.abs(d.v/(d.hi-d.lo)-scale)/scale<=0.04&&d.v>=500;
  // An overall dimension whose far extension line was not found (it stops short of the line, or a tick of the chain
  // above was taken for it): measured to scale from the end that was found, when its dimension line reaches there.
  const repaired=d=>{
   if(fits(d)||d.v<500)return d;const n=d.v/scale;
   for(const [lo,hi] of [[d.hi-n,d.hi],[d.lo,d.lo+n]])if(lo>=d.from-1&&hi<=d.to+1&&(lo<d.lo-2||hi>d.hi+2))return{...d,lo,hi};
   return d
  };
  const sized=dims.map(repaired).filter(fits);
  const W=sized.filter(d=>d.flat).sort((a,b)=>b.v-a.v)[0],H=sized.filter(d=>!d.flat).sort((a,b)=>b.v-a.v)[0];
  if(!W||!H)continue;
  const g=[{orient:"V",pos:W.lo,span:[H.lo,H.hi],name:"▯1"},{orient:"V",pos:W.hi,span:[H.lo,H.hi],name:"▯2"},
   {orient:"H",pos:H.hi,span:[W.lo,W.hi],name:"▯А"},{orient:"H",pos:H.lo,span:[W.lo,W.hi],name:"▯Б"}];
  g.local=true;g.framed={scale,w_mm:W.v,h_mm:H.v,title:t};
  out.push(g)
 }
 return out
}

function bboxOf(axes){
 const xs=[],ys=[];
 for(const a of axes){
  if(a.orient==="V"){xs.push(a.pos);ys.push(...a.span)}else{ys.push(a.pos);xs.push(...a.span)}
 }
 return{x0:Math.min(...xs),x1:Math.max(...xs),y0:Math.min(...ys),y1:Math.max(...ys)}
}

// (a size marked «*» — for reference, ГОСТ 2.307 — or «!» is a size all the same: ГПЭС К17 «60 !», «45 !»)
const numberValue=s=>{const m=/^(\d{2,6})\s*[*!]?$/.exec(String(s).trim());return m?Number(m[1]):NaN};

// Dimension texts between neighbouring axes give millimetres per point.
function detectScale(xs,ys,texts){
 const ratios=[];
 const scan=(lines,orient)=>{
  for(let i=0;i+1<lines.length;i++){
   const a=lines[i],b=lines[i+1],d=Math.abs(b-a);if(d<5)continue;
   for(const t of texts){
    const v=numberValue(t.str);if(!(v>=50))continue;
    const box=textBox(t);
    if(orient==="V"&&box.angle===0&&box.cx>Math.min(a,b)&&box.cx<Math.max(a,b))ratios.push({r:v/d,v,d});
    if(orient==="H"&&box.angle!==0&&box.cy>Math.min(a,b)&&box.cy<Math.max(a,b))ratios.push({r:v/d,v,d})
   }
  }
 };
 scan(xs,"V");scan(ys,"H");
 let best=null;
 // The same size written again in the same bay («1175» four times — the pitch of purlins between two axes, 054-2026 КМД
 // М1.1) is one size, not three that agree: counted once per value and bay.
 const one=list=>[...new Map(list.map(m=>[m.v+"|"+m.d.toFixed(1),m])).values()];
 for(const c of ratios){
  const members=one(ratios.filter(o=>Math.abs(o.r-c.r)/c.r<0.015));
  const span=new Set(members.map(m=>m.d.toFixed(1))).size;
  if(!best||span>best.span||span===best.span&&members.length>best.members.length)best={span,members}
 }
 // A plan of one bay each way (054-2026 КМД М1.1–М1.3, in the axes 01–03, rows Ж–Л) seldom writes the bay itself: «7050»
 // between 02 and 03 alone, or a chain «350 5650» across Ж–И, «150 1950» across 01–02. A single size or the sum of a run of
 // a chain (on one line, around the bay) that falls on a scale of the standard row (1:50 — 17.64 mm per point) within
 // 0.3 % gives it — a bay written whole before a run of a chain («1175 1175 1000…» of purlins may add up to a bay at
 // another scale), then the scale found in both directions and in more bays. It also replaces a scale found by sizes of
 // members inside the bays agreeing by chance («1950», «5600» of posts gave 16.4 for 17.64 on М1.2 «Схема расположения
 // стоек»), when it holds both ways and that one is no standard scale.
 const onStd=r=>STD_SCALES.find(n=>Math.abs(r/(n*PT_MM)-1)<=0.003);
 const runs=[];
 const chains=(lines,orient)=>{
  for(let i=0;i+1<lines.length;i++){
   const a=Math.min(lines[i],lines[i+1]),b=Math.max(lines[i],lines[i+1]),d=b-a;if(d<5)continue;
   const list=texts.map(t=>{const v=numberValue(t.str),box=textBox(t);if(!(v>=50))return null;
    const ok=orient==="V"?box.angle===0:box.angle!==0;if(!ok)return null;
    const along=orient==="V"?box.cx:box.cy,across=orient==="V"?box.cy:box.cx;
    return along>a-d*0.25&&along<b+d*0.25?{v,along,across}:null}).filter(Boolean);
   const rows=[];for(const t of list){const r=rows.find(r=>Math.abs(r[0].across-t.across)<3);if(r)r.push(t);else rows.push([t])}
   for(const r of rows){r.sort((p,q)=>p.along-q.along);
    for(let j=0;j<r.length;j++){let sum=0;for(let k=j;k<Math.min(r.length,j+4);k++){sum+=r[k].v;
     // the run lies over the bay: its middle inside it
     const mid=(r[j].along+r[k].along)/2;if(mid<a||mid>b||sum<1000)continue;
     const n=onStd(sum/d);if(n)runs.push({n,orient,bay:orient+i,v:sum,whole:k===j})}}}
  }
 };
 chains(xs,"V");chains(ys,"H");
 const byScale=new Map();for(const c of runs){const e=byScale.get(c.n)||{n:c.n,bays:new Set(),dirs:new Set(),whole:new Set(),v:0};e.bays.add(c.bay);if(c.whole)e.whole.add(c.bay);e.dirs.add(c.orient);e.v=Math.max(e.v,c.v);byScale.set(c.n,e)}
 const std=[...byScale.values()].sort((p,q)=>q.whole.size-p.whole.size||q.dirs.size-p.dirs.size||q.bays.size-p.bays.size||q.v-p.v)[0];
 // One matching dimension could be a coincidence; require it to repeat.
 if(best&&(best.span>=2||best.members.length>=3)){const r=median(best.members.map(m=>m.r));
  return std&&std.dirs.size>=2&&!onStd(r)&&Math.abs(r/(std.n*PT_MM)-1)>0.015?std.n*PT_MM:r}
 return std?std.n*PT_MM:NaN
}
// Scales of drawings (ГОСТ 2.302) and a point of a PDF in millimetres.
const STD_SCALES=[10,20,25,40,50,75,100,150,200,250,300,400,500,800,1000],PT_MM=25.4/72;

function spansFor(lines,orient,texts,scale){
 const spans=[],notes=[],rows=[];
 // A size written in the bay: along the bay (its middle between the axes) and across it (the line of its chain).
 const sizes=(a,b)=>texts.map(t=>{const v=numberValue(t.str),box=textBox(t);
  const inside=orient==="V"?box.angle===0&&box.cx>Math.min(a,b)&&box.cx<Math.max(a,b):box.angle!==0&&box.cy>Math.min(a,b)&&box.cy<Math.max(a,b);
  return v>=50&&inside?{v,along:orient==="V"?box.cx:box.cy,across:orient==="V"?box.cy:box.cx}:null}).filter(Boolean);
 const exacts=[];
 for(let i=0;i+1<lines.length;i++){
  const a=lines[i],b=lines[i+1],d=Math.abs(b-a),geo=d*scale;
  let exact=null;
  const inBay=sizes(a,b);
  for(const c of inBay)if(Math.abs(c.v-geo)/geo<0.02&&(!exact||Math.abs(c.v-geo)<Math.abs(exact.v-geo)))exact=c;
  exacts.push(exact);if(exact)rows.push(exact.across)
 }
 // A chain splitting the bay («500 5500» from an axis to a wall line and on; the small size often written outside):
 // its sizes on the line of the other bays' sizes add up to the bay. Only that line: an inner chain of a bay drawn
 // out of scale may add up to the drawing (a КМ set: «11050» of the bay, a chain of 15000 inside it).
 const chainRows=[...rows];
 for(let i=0;i+1<lines.length;i++){
  if(exacts[i])continue;
  const a=lines[i],b=lines[i+1],d=Math.abs(b-a),geo=d*scale,inBay=sizes(a,b).filter(c=>chainRows.some(r=>Math.abs(c.across-r)<3));
  const near=sizes(Math.min(a,b)-d*0.5,Math.max(a,b)+d*0.5);
  for(const c of inBay){const line=near.filter(o=>o!==c&&Math.abs(o.across-c.across)<3),inSum=inBay.filter(o=>Math.abs(o.across-c.across)<3).reduce((n,o)=>n+o.v,0);
   const pair=line.find(o=>Math.abs(c.v+o.v-geo)/geo<0.02);
   if(inSum!==c.v&&Math.abs(inSum-geo)/geo<0.02){exacts[i]={v:inSum,along:c.along,across:c.across};break}
   if(pair&&!inBay.some(o=>o!==c&&o.v===pair.v&&o.along===pair.along)){exacts[i]={v:c.v+pair.v,along:c.along,across:c.across};break}}
  // A small bay (355-10: «800» between Б and В, two bubbles apart): its size stands beside it on the line of the
  // others' sizes, and the drawing is out by a part of a point — a large part of so short a bay.
  if(!exacts[i]&&d<40){const mid=(a+b)/2,used=exacts.filter(Boolean);
   const c=sizes(mid-d/2-30,mid+d/2+30).filter(c=>chainRows.some(r=>Math.abs(c.across-r)<3)&&Math.abs(c.along-mid)<=d/2+20&&Math.abs(c.v-geo)<=Math.max(geo*0.02,scale*0.8)&&
    !used.some(u=>u.v===c.v&&u.along===c.along)).sort((p,q)=>Math.abs(p.along-mid)-Math.abs(q.along-mid))[0];
   if(c)exacts[i]=c}
 }
 for(let i=0;i+1<lines.length;i++){
  const a=lines[i],b=lines[i+1],d=Math.abs(b-a),geo=d*scale;
  // A drawing not to scale (a run of equal bays drawn shorter, «6000» under each): the written size of the bay wins —
  // the one on the line of the other bays' sizes, or, of the sizes alone on their lines within the bay, the largest:
  // the overall «24000» beside the chain «750 22500 750» (the small sizes of a chain stand outside it).
  let written=null;
  if(!exacts[i]){
   // A size of several bays written over their middle (a КМ set: «15000» from О4 to О5 over the bay О4/1–О4/2 between
   // them) is not the size of the one bay under it.
   const ofRun=c=>{for(let j=0;j<=i;j++)for(let k=Math.max(i+1,j+2);k<lines.length;k++){const lo=Math.min(lines[j],lines[k]),hi=Math.max(lines[j],lines[k]);
    if(Math.abs((hi-lo)*scale-c.v)<=c.v*0.02&&Math.abs(c.along-(lo+hi)/2)<=(hi-lo)*0.1)return true}return false};
   // Drawn shorter, never longer: a smaller size in the bay is of something in it (a КМ set, sheet 44: «2750» in the bay
   // О1–К/1 of 5030).
   const all=sizes(a,b).filter(c=>c.v>geo*1.02&&c.v<=geo*2.5&&Math.abs(c.along-(a+b)/2)<=d*0.3&&!ofRun(c));
   const onRow=all.filter(c=>rows.some(r=>Math.abs(c.across-r)<3));
   if(onRow.length===1)written=onRow[0].v;
   // (not a bay that at a standard scale lands on a 50 mm step: that drawing is to scale, the size alone is of a member
   // in it — 054-2026 КМД М1.2 «3020» of the deck in 01–02 of 2100 at 1:50)
   else if(!rows.length&&!(STD_SCALES.some(n=>Math.abs(scale/(n*PT_MM)-1)<=0.003)&&Math.abs(geo-Math.round(geo/50)*50)<=Math.max(5,geo*0.002))){
    const inBay=sizes(a,b),alone=all.filter(c=>inBay.filter(o=>Math.abs(o.across-c.across)<3).length===1);
    if(alone.length)written=Math.max(...alone.map(c=>c.v))
   }
  }
  // Without a dimension text, grids are almost always laid out in 50 mm steps.
  const step50=Math.round(geo/50)*50;
  if(exacts[i])spans.push(exacts[i].v);else if(written)spans.push(written);else{spans.push(Math.abs(geo-step50)<=Math.max(15,geo*0.002)?step50:Math.round(geo/10)*10);notes.push(i)}
 }
 return{spans,notes}
}

// Unlabelled dash-dot lines inside a scheme (e.g. "оси стоек бокса").
function secondaryLines(segments,bbox,orient,labelled){
 const found=new Map();
 for(const s of segments){
  const vertical=Math.abs(s.a.x-s.b.x)<=0.3,horizontal=Math.abs(s.a.y-s.b.y)<=0.3;
  if(orient==="V"&&!vertical||orient==="H"&&!horizontal)continue;
  const pos=orient==="V"?s.a.x:s.a.y;
  if(orient==="V"&&(pos<bbox.x0-2||pos>bbox.x1+2)||orient==="H"&&(pos<bbox.y0-2||pos>bbox.y1+2))continue;
  const k=Math.round(pos*2)/2;found.set(k,(found.get(k)||0)+1)
 }
 const full=orient==="V"?bbox.y1-bbox.y0:bbox.x1-bbox.x0,out=[];
 for(const [k,n] of found){
  if(n<4||labelled.some(p=>Math.abs(p-k)<2)||out.some(p=>Math.abs(p-k)<2))continue;
  const runs=runsAt(segments,orient,k,0.6,14).filter(r=>r.n>=4);
  const len=runs.reduce((s,r)=>s+(r[1]-r[0]),0);
  if(len>=full*0.25)out.push(k)
 }
 return out.sort((a,b)=>a-b)
}

// Segments listed in every cell they cross, so that long member lines are found near a label.
// Strokes shorter than minLength are kept apart (nearShort): a member's line is followed across them only where it goes
// on behind them (growLine).
function buildLineIndex(segments,minLength=6){
 const cell=24,grid=new Map(),small=new Map();
 segments.forEach((s,i)=>{
  const l=dist(s.a,s.b),g=l<minLength?small:grid;if(l<1&&g===small)return;
  const x0=Math.floor(Math.min(s.a.x,s.b.x)/cell),x1=Math.floor(Math.max(s.a.x,s.b.x)/cell),
   y0=Math.floor(Math.min(s.a.y,s.b.y)/cell),y1=Math.floor(Math.max(s.a.y,s.b.y)/cell);
  if((x1-x0+1)*(y1-y0+1)>400)return;
  for(let gx=x0;gx<=x1;gx++)for(let gy=y0;gy<=y1;gy++){const k=gx+":"+gy;if(!g.has(k))g.set(k,[]);g.get(k).push(i)}
 });
 const near=g=>(p,r)=>{
  const out=new Set();
  for(let gx=Math.floor((p.x-r)/cell);gx<=Math.floor((p.x+r)/cell);gx++)
   for(let gy=Math.floor((p.y-r)/cell);gy<=Math.floor((p.y+r)/cell);gy++)
    for(const i of g.get(gx+":"+gy)||[])out.add(i);
  return[...out]
 };
 return{near:near(grid),nearShort:near(small)}
}
// Label centre and reading direction for text at any angle (top-down space, +90° reads upwards).
function textFrame(t){
 const a=(Number(t.angle)||0)*Math.PI/180,dir={x:Math.cos(a),y:-Math.sin(a)},up={x:dir.y,y:-dir.x};
 const w=Number(t.width)||0,h=Number(t.size)||8;
 return{dir,up,w,h,c:{x:t.x+dir.x*w/2+up.x*h*.36,y:t.y+dir.y*w/2+up.y*h*.36}}
}
const cross=(a,b)=>a.x*b.y-a.y*b.x;
// The whole drawn line of a member: collinear pieces joined across small gaps (joints, breaks).
function growLine(seed,segments,lines,skip){
 const a0=seed.a,len=dist(seed.a,seed.b),u={x:(seed.b.x-a0.x)/len,y:(seed.b.y-a0.y)/len};
 let tA=0,tB=len;
 const at=t=>({x:a0.x+u.x*t,y:a0.y+u.y*t});
 // A thick member line does not go on into a thin line of half its width or less on the same line — an extension line
 // to a dimension chain (КМ1 л.34: Бл2 of the outer bays, a channel 2900 long drawn thick, the thin extension line from
 // its end up to the chain over the sheet — read as 6000 from row to row).
 const sw0=Number(seed.w)||0;
 const piece=i=>{
  const s=segments[i],l=dist(s.a,s.b);if(l<1)return null;
  if(sw0>=.9&&(Number(s.w)||0)>0&&(Number(s.w)||0)<=sw0*.5)return null;
  const v={x:(s.b.x-s.a.x)/l,y:(s.b.y-s.a.y)/l};
  const t1=(s.a.x-a0.x)*u.x+(s.a.y-a0.y)*u.y,t2=(s.b.x-a0.x)*u.x+(s.b.y-a0.y)*u.y;
  // (a line of dashes followed from a dash 8 pt long: its direction is known to a degree or so — far along, the line
  //  is a point or more off it; КМ2 л.7, the diagonals of Сг-9 stopped half-way)
  if(Math.abs(cross(u,v))>.02||Math.abs(cross(u,{x:s.a.x-a0.x,y:s.a.y-a0.y}))>Math.max(.8,dash&&len<30?Math.max(Math.abs(t1),Math.abs(t2))*.012:0))return null;
  return{l,lo:Math.min(t1,t2),hi:Math.max(t1,t2)}
 };
 // A member drawn dash-dot (struts and bracing on a scheme): a short dash, and another of about its length at most
 // its own length further on. The line is followed across such gaps from dash to dash; a long stroke still joins
 // only across a small gap. A member drawn in two lines is no dash (ГПЭС М1.9: «В4», pieces of purlin 27 pt long between
 // the double lines of the rafters, the next piece 6 pt on).
 let dash=0;
 if(len<30&&!twinOf(seed,segments,lines,skip))for(const i of lines.near(at(len/2),len+30)){
  if(skip.has(i))continue;const p=piece(i);if(!p||p.l>=30||Math.abs(p.l-len)>len*0.5)continue;
  // (the reach by the gap of the pattern: a dash-dot member broken at each truss it passes — КМ1 л.11, Рпф1, gaps of
  //  5 pt along, 24 pt through a truss — stops at the truss)
  const gap=p.lo>len?p.lo-len:-p.hi;if(gap>3&&gap<=Math.max(8,len*0.9)){dash=Math.max(8,Math.min(len*0.9,gap*3+3));break}
 }
 // A dash-dot line of long dashes (КМ1 л.8: the chord of Свк1/Рпк1 — dashes 24…45 pt, dots 9 pt, gaps of 9 pt, the leader
 // ending on a long one): from the seed a piece across an even gap of 3…12 pt, then another across the same gap.
 if(!dash&&len<80&&!twinOf(seed,segments,lines,skip)){
  const ps=[];for(const i of lines.near(at(len/2),len/2+40)){if(skip.has(i))continue;const p=piece(i);if(p&&p.l<=60)ps.push(p)}
  for(const dir of [1,-1]){const gapTo=(t,p)=>dir>0?p.lo-t:t-p.hi,farOf=p=>dir>0?p.hi:p.lo;
   const p1=ps.filter(p=>{const g=gapTo(dir>0?len:0,p);return g>=3&&g<=12}).sort((a,b)=>gapTo(dir>0?len:0,a)-gapTo(dir>0?len:0,b))[0];if(!p1)continue;
   const g1=gapTo(dir>0?len:0,p1),p2=ps.find(p=>p!==p1&&Math.abs(gapTo(farOf(p1),p)-g1)<2);
   if(p2){dash=13;break}}
 }
 const grow=()=>{for(let pass=0;pass<(dash?400:80);pass++){
  let grown=false;
  for(const end of [at(tA),at(tB)])for(const i of lines.near(end,dash?dash+4:8)){
   if(skip.has(i))continue;
   const p=piece(i);if(!p)continue;
   const {lo,hi}=p,reach=dash&&p.l<40?dash:3;
   if(hi<tA-reach||lo>tB+reach)continue;
   if(lo<tA-.01){tA=lo;grown=true}
   if(hi>tB+.01){tB=hi;grown=true}
  }
  if(!grown)break
 }};
 // A short stroke on the line (the bottom of a small sign standing on a beam's edge — ГПЭС М1.2: «В112», its top edge
 // broken by a 4 pt piece at the sign by the ridge) joins the line when the line goes on behind it and the other edge of
 // the member runs on unbroken by it (a long line 1.2–12 pt off, no dash). A joint between beams in a row — a short
 // thin stroke between their edges, the other edges broken there too (ГПЭС М1.19, ряд Л: «В169») — stays a break.
 const across=(t0,t1)=>lines.near(at((t0+t1)/2),(t1-t0)/2+12).some(i=>{
  if(skip.has(i))return false;const s=segments[i],l=dist(s.a,s.b);if(l<30)return false;
  const v={x:(s.b.x-s.a.x)/l,y:(s.b.y-s.a.y)/l};if(Math.abs(cross(u,v))>.02)return false;
  const off=Math.abs(cross(u,{x:s.a.x-a0.x,y:s.a.y-a0.y}));if(off<1.2||off>12)return false;
  const p1=(s.a.x-a0.x)*u.x+(s.a.y-a0.y)*u.y,p2=(s.b.x-a0.x)*u.x+(s.b.y-a0.y)*u.y;
  return Math.min(p1,p2)<=t0-.5&&Math.max(p1,p2)>=t1+.5&&!dashOf(i,segments,lines)});
 const bridge=dir=>{
  if(!lines.nearShort)return null;
  const t0=dir>0?tB:tA;let t=t0;
  for(let k=0;k<6;k++){
   let next=null;
   for(const i of lines.nearShort(at(t),4)){
    if(skip.has(i))continue;const p=piece(i);if(!p)continue;
    const gap=dir>0?p.lo-t:t-p.hi,far=dir>0?p.hi:p.lo;
    if(gap<=3&&(dir>0?far>t+.01:far<t-.01)&&(next===null||(dir>0?far>next:far<next)))next=far
   }
   if(next===null)return null;t=next;
   if(lines.near(at(t),8).some(i=>{if(skip.has(i))return false;const p=piece(i);if(!p||p.l<6)return false;const gap=dir>0?p.lo-t:t-p.hi;return gap<=3&&(dir>0?p.hi>t+3:p.lo<t-3)}))
    return across(Math.min(t0,t),Math.max(t0,t))?t:null
  }
  return null
 };
 grow();
 for(let n=0;n<12&&!dash;n++){
  const b=bridge(1),a=bridge(-1);if(b===null&&a===null)break;
  if(b!==null)tB=b;if(a!==null)tA=a;grow()
 }
 // A slanted brace of a cross drawn under the other: broken where the other diagonal crosses it, a gap of up to 20 pt
 // with the crossing slanted line through its middle part, the brace going on beyond on its line (КМ1 л.11: Сгф1, Свф —
 // the second diagonal of each bay was read from the node to the crossing only). Lines along the sheet stay broken there:
 // a beam ending on a crossing beam is its own member.
 const slanted=Math.abs(u.x)>.17&&Math.abs(u.y)>.17;
 const overCross=dir=>{
  const t0=dir>0?tB:tA;let best=null;
  for(const i of lines.near(at(t0+dir*8),12)){
   if(skip.has(i))continue;const p=piece(i);if(!p||p.l<12)continue;
   const gap=dir>0?p.lo-t0:t0-p.hi;if(gap<2||gap>20)continue;
   const far=dir>0?p.hi:p.lo;if(best===null||(dir>0?far>best.far:far<best.far))best={far,gap}
  }
  if(!best)return null;
  const g0=dir>0?t0:t0-best.gap,g1=g0+best.gap,P=at(g0),Q=at(g1);
  const hit=lines.near(at((g0+g1)/2),best.gap/2+30).some(i=>{
   if(skip.has(i))return false;const s=segments[i],l=dist(s.a,s.b);if(l<24)return false;
   const v={x:(s.b.x-s.a.x)/l,y:(s.b.y-s.a.y)/l};if(Math.abs(v.x)<.17||Math.abs(v.y)<.17||Math.abs(cross(u,v))<.34)return false;
   const den=cross(u,v),w={x:s.a.x-P.x,y:s.a.y-P.y},k=cross(w,v)/den,m=cross(w,u)/den;
   return k>=best.gap*.25&&k<=best.gap*.75&&m>4&&m<l-4});
  return hit?best.far:null
 };
 for(let n=0;n<4&&slanted&&!dash;n++){
  const b=overCross(1),a=overCross(-1);if(b===null&&a===null)break;
  if(b!==null)tB=b;if(a!==null)tA=a;grow()
 }
 // The same for a cross drawn dashed (КМ2 л.7: Сг-9 by the purlins — the dash of the other diagonal takes the middle,
 // a gap of about two dashes): a dash of the same length beyond, and a slanted dash of the other diagonal across the gap.
 const dashCross=dir=>{
  const t0=dir>0?tB:tA;let best=null;
  for(const i of lines.near(at(t0+dir*dash),dash+4)){
   if(skip.has(i))continue;const p=piece(i);if(!p||Math.abs(p.l-len)>len*.5)continue;
   const gap=dir>0?p.lo-t0:t0-p.hi;if(gap<=dash||gap>dash*2.8)continue;
   const far=dir>0?p.hi:p.lo;if(best===null||gap<best.gap)best={far,gap}
  }
  if(!best)return null;
  const g0=dir>0?t0:t0-best.gap,P=at(g0);
  const hit=lines.near(at(g0+best.gap/2),best.gap/2+len).some(i=>{
   if(skip.has(i))return false;const s=segments[i],l=dist(s.a,s.b);if(l<3)return false;
   const v={x:(s.b.x-s.a.x)/l,y:(s.b.y-s.a.y)/l};if(Math.abs(v.x)<.17||Math.abs(v.y)<.17||Math.abs(cross(u,v))<.34)return false;
   const den=cross(u,v),w={x:s.a.x-P.x,y:s.a.y-P.y},k=cross(w,v)/den,m=cross(w,u)/den;
   return k>=best.gap*.2&&k<=best.gap*.8&&m>=-.5&&m<=l+.5});
  return hit?best.far:null
 };
 for(let n=0;n<4&&slanted&&dash;n++){
  const b=dashCross(1),a=dashCross(-1);if(b===null&&a===null)break;
  if(b!==null)tB=b;if(a!==null)tA=a;grow()
 }
 return{a:at(tA),b:at(tB)}
}
// A member drawn as a line on the plan: its label lies along it, or a leader points onto it.
// A stroke with strokes of about its length on its line on both sides, across gaps: a dash of a dash-dot line.
function dashOf(i,segments,lines){
 const s=segments[i],len=dist(s.a,s.b);if(len<4)return false;
 const u={x:(s.b.x-s.a.x)/len,y:(s.b.y-s.a.y)/len};
 const side=dir=>{const end=dir>0?s.b:s.a;
  return lines.near(end,len*0.9+4).some(j=>{if(j===i)return false;const q=segments[j],l=dist(q.a,q.b);if(Math.abs(l-len)>len*0.3)return false;
   const v={x:(q.b.x-q.a.x)/l,y:(q.b.y-q.a.y)/l};if(Math.abs(cross(u,v))>.02||Math.abs(cross(u,{x:q.a.x-s.a.x,y:q.a.y-s.a.y}))>.8)return false;
   const t1=(q.a.x-s.a.x)*u.x+(q.a.y-s.a.y)*u.y,t2=(q.b.x-s.a.x)*u.x+(q.b.y-s.a.y)*u.y;
   const gap=dir>0?Math.min(t1,t2)-len:-Math.max(t1,t2);return gap>=2&&gap<=len*0.8})};
 return side(1)&&side(-1)
}

// The other edge of a member drawn in two lines: a line of about its length beside it 1.2–8 pt off, along at least
// 80 % of it. A dash of an axis drawn inside a wide beam has the beam's long edges beside it, and a dash of another
// dash-dot line beside the axis has the axis's dashes (ГПЭС М1.2: «К146»): no twin. The strokes of the axes (skip) are
// no edges.
function twinOf(line,segments,lines,skip){
 const l=dist(line.a,line.b),u={x:(line.b.x-line.a.x)/l,y:(line.b.y-line.a.y)/l},mid={x:(line.a.x+line.b.x)/2,y:(line.a.y+line.b.y)/2};
 return lines.near(mid,l/2+8).some(i=>{
  if(skip?.has(i))return false;
  const s=segments[i],m=dist(s.a,s.b);if(m<l*0.7||m>l*1.3+3)return false;
  const v={x:(s.b.x-s.a.x)/m,y:(s.b.y-s.a.y)/m};if(Math.abs(cross(u,v))>.02)return false;
  const off=Math.abs(cross(u,{x:s.a.x-line.a.x,y:s.a.y-line.a.y}));if(off<1.2||off>8)return false;
  const t1=(s.a.x-line.a.x)*u.x+(s.a.y-line.a.y)*u.y,t2=(s.b.x-line.a.x)*u.x+(s.b.y-line.a.y)*u.y;
  return Math.min(l,Math.max(t1,t2))-Math.max(0,Math.min(t1,t2))>=l*0.8
 })
}
// A brace drawn slanting across a bay with its mark beside it, no member along the label (ГПЭС М1.3: «К57» upright by
// each diagonal of the roof bracing): the slanted lines (20°–70° to the label, 10°–80° on the sheet) the label stands
// beside — not over — at their middle part, nearest first.
function slantedNear(t,segments,lines,skip){
 const f=textFrame(t),out=[];
 for(const i of lines.near(f.c,f.w/2+f.h*2.2)){
  if(skip.has(i))continue;
  const s=segments[i],l=dist(s.a,s.b);if(l<24)continue;
  const v={x:(s.b.x-s.a.x)/l,y:(s.b.y-s.a.y)/l},sl=Math.abs(cross(v,f.dir));
  if(sl<.34||sl>.94||Math.abs(v.x)<.17||Math.abs(v.y)<.17)continue;
  const w={x:f.c.x-s.a.x,y:f.c.y-s.a.y},along=w.x*v.x+w.y*v.y,off=Math.abs(cross(v,w));
  if(off<f.h*.5||off>f.h*2||along<l*.15||along>l*.85)continue;
  out.push({i,off})
 }
 return out.sort((a,b)=>a.off-b.off)
}
// The nearest member line along the label (as memberLine looks for it without a leader): its distance, or null.
function parallelNear(t,segments,lines,skip){
 const f=textFrame(t);let best=null;
 for(const i of lines.near(f.c,f.w/2+f.h*2.2)){
  if(skip.has(i))continue;
  const s=segments[i],l=dist(s.a,s.b);if(l<Math.max(24,f.w*2.2))continue;
  const v={x:(s.b.x-s.a.x)/l,y:(s.b.y-s.a.y)/l};if(Math.abs(cross(v,f.dir))>.07)continue;
  const w={x:f.c.x-s.a.x,y:f.c.y-s.a.y},along=w.x*v.x+w.y*v.y,off=Math.abs(cross(v,w));
  if(off>f.h*1.7||along<-f.w/2-f.h||along>l+f.w/2+f.h)continue;
  if(best===null||off<best)best=off
 }
 return best
}
// slant: the mark is one of slanted braces (most of its labels stand by a slanted line only) — its slanted line goes
// before a line along the label.
function memberLine(t,target,segments,lines,skip,slant=false){
 const f=textFrame(t);
 const found=[];
 const consider=(i,score)=>found.push({i,score});
 // A straight stroke taken for the leader of a slanted brace's label is a tick of the drawing (ГПЭС М1.3: the end of a
 // purlin by «К57»): its slanted line beside it goes first.
 const slanted=slantedNear(t,segments,lines,skip);
 if(target.leader&&!(slant&&slanted.length&&!target.diagonal)){
  // The leader ends on the member: the longest line through that point.
  // A turned label's "leader" running along it may be its member itself (a КМ set: «Б2» turned along a short beam
  // ending on another).
  const ls0=Number.isInteger(target.segment)?segments[target.segment]:null;
  const own=ls0&&Math.abs(Number(t.angle)||0)>5&&Math.abs(cross({x:(ls0.b.x-ls0.a.x)/(dist(ls0.a,ls0.b)||1),y:(ls0.b.y-ls0.a.y)/(dist(ls0.a,ls0.b)||1)},f.dir))<=.07;
  for(const i of lines.near(target,6)){
   if(skip.has(i)||i===target.segment&&!own)continue;
   const s=segments[i],l=dist(s.a,s.b);if(l<12)continue;
   const v={x:(s.b.x-s.a.x)/l,y:(s.b.y-s.a.y)/l},w={x:target.x-s.a.x,y:target.y-s.a.y},tt=w.x*v.x+w.y*v.y;
   if(tt<-1||tt>l+1||Math.abs(cross(v,w))>2.5)continue;
   // A label turned along a member is read along it first; its "leader" is usually a junction of lines.
   consider(i,(Math.abs(Number(t.angle)||0)>5?1e6:-1e6)-l)
  }
  // A member drawn thick at the end of the leader goes before longer thin lines through the same point — a diagonal of
  // bracing, an extension line to a dimension chain (КМ1 л.34: Бл2 of the upper tier, the leader ending on the channel
  // drawn thick 2900 long, a brace and an extension line through it taken instead).
  {const wOf=c=>Number(segments[c.i].w)||0,ws=found.map(wOf).filter(w=>w>0);
   if(ws.length>1){const thin=Math.min(...ws);for(const c of found)if(wOf(c)>=.9&&wOf(c)>=thin*1.8)c.score-=1e5}}
  // An arrow drawn filled stops a few points short of the member: the leader carried on hits it.
  const ls=Number.isInteger(target.segment)?segments[target.segment]:null;
  if(!found.length&&ls){
   const from=dist(ls.a,target)<dist(ls.b,target)?ls.b:ls.a,ll=dist(from,target)||1,r={x:(target.x-from.x)/ll,y:(target.y-from.y)/ll};
   for(const i of lines.near(target,10)){
    if(skip.has(i)||i===target.segment)continue;
    const s=segments[i],l=dist(s.a,s.b);if(l<24)continue;
    const v={x:(s.b.x-s.a.x)/l,y:(s.b.y-s.a.y)/l},den=cross(r,v);if(Math.abs(den)<0.2)continue;
    const w={x:s.a.x-target.x,y:s.a.y-target.y},k=cross(w,v)/den,u=cross(w,r)/den;
    if(k<0||k>8||u<-1||u>l+1)continue;
    consider(i,-1e6-l)
   }
  }
 }
 // Without a leader, or when the "leader" is a stroke of the drawing, the member runs along the label.
 {
  for(const i of lines.near(f.c,f.w/2+f.h*2.2)){
   if(skip.has(i))continue;
   // (a dash of a dashed member is short: КМ2 л.7, «Сг-10» along its diagonal of dashes 8.5 pt long)
   const s=segments[i],l=dist(s.a,s.b);if(l<10&&!(l>=5&&dashOf(i,segments,lines)))continue;
   const v={x:(s.b.x-s.a.x)/l,y:(s.b.y-s.a.y)/l};
   // (a label turned a few degrees off its long diagonal — 055 КМД М1.4 «У88»…«У93» written at 40,8° on the diagonals
   // 6 000 × 6 050 at 45,3° — up to 7°, after the lines along it: the cross of the bottom chord lay at a point)
   const skew=Math.abs(cross(v,f.dir));if(skew>.12||skew>.07&&l<f.w*3)continue;
   const w={x:f.c.x-s.a.x,y:f.c.y-s.a.y},along=w.x*v.x+w.y*v.y,off=Math.abs(cross(v,w))*(skew>.07?.5:1);
   if(off>f.h*1.7||along<-f.w/2-f.h||along>l+f.w/2+f.h)continue;
   // A line passing under the label goes before one that only starts beside it (029-2025: «53» over its beam, the
   // frame of a level mark beside it, nearer).
   consider(i,off+(along<-f.w/2||along>l+f.w/2?f.h*2:0)+(slant?f.h*3:0)+(skew>.07?f.h*2:0))
  }
  // A slanted brace beside the label: after a line along it, unless the mark is one of slanted braces.
  for(const c of slanted)consider(c.i,c.off+(slant?0:f.h))
 }
 // Nearest first; short strokes next to the label (ticks, hatching) are passed over.
 found.sort((a,b)=>a.score-b.score);
 let pick=null;
 for(const c of found.slice(0,8)){
  const line=growLine(segments[c.i],segments,lines,skip),l=dist(line.a,line.b);
  // A leader shelf is about as long as its label; a member is clearly longer — or drawn in two lines, its edges (ГПЭС
  // М1.9: «В58», a beam of 1 m between two purlins, as long as two of its labels).
  // (a label of several marks «Свк 1, Рпк 1» — as long as one of them)
  if(l<Math.max(24,f.w/(String(t.str||"").split(",").length)*2.2)&&!(l>=12&&twinOf(line,segments,lines,skip)))continue;
  // A run of equal beams with joints between them looks like dashes too; a beam drawn with both edges is no dash (ГПЭС
  // М1.19, ряд Л: «В169» over each half-bay, the dimension line above taken for it).
  if(!pick){pick={c,line,l};if(c.score<0||!dashOf(c.i,segments,lines)||twinOf(line,segments,lines,skip))break;continue}
  // A dash of a dash-dot line along the label and a far longer line about as near: the dashes are an axis drawn beside
  // the member (a КМ set: «П1» between its purlin and the axis it stands on).
  if(c.score>pick.c.score+2.5)break;
  if(l>pick.l*1.5){pick={c,line,l};break}
 }
 return pick?.line||null
}

// Stair flights on a small plan: five or more equal parallel strokes (treads) at an even step of 180–320 mm, each
// 500–1600 mm long; a gap of a landing between two runs on one line makes two flights. Returned in the order of the
// climb — from the end lowest on the sheet (the south of the plan) — which is a reading, to be checked.
function flightsOf(segments,bbox,scale){
 const pad=2500/scale,out=[];
 for(const flat of [true,false]){
  const by=new Map();
  for(const q of segments){
   const along=flat?Math.abs(q.a.y-q.b.y)<0.3:Math.abs(q.a.x-q.b.x)<0.3;if(!along)continue;
   const lo=flat?Math.min(q.a.x,q.b.x):Math.min(q.a.y,q.b.y),hi=flat?Math.max(q.a.x,q.b.x):Math.max(q.a.y,q.b.y),at=flat?q.a.y:q.a.x;
   const len=(hi-lo)*scale;if(len<500||len>1600)continue;
   if((flat?at:lo)<bbox.y0-pad||(flat?at:hi)>bbox.y1+pad||(flat?lo:at)<bbox.x0-pad||(flat?hi:at)>bbox.x1+pad)continue;
   const k=Math.round(lo*2)+":"+Math.round(hi*2);(by.get(k)||by.set(k,[]).get(k)).push({at,lo,hi})
  }
  for(const list of by.values()){
   const ats=[...new Set(list.map(l=>Math.round(l.at*10)/10))].sort((a,b)=>a-b);if(ats.length<5)continue;
   const steps=ats.slice(1).map((v,i)=>v-ats[i]),step=median(steps);
   if(step*scale<180||step*scale>320)continue;
   // Runs of treads at the step; a gap of a landing (1 m and more) parts two flights, a shorter one is the break
   // line drawn across a flight cut by the plan.
   let run=[ats[0]];const runs=[];
   for(let i=1;i<ats.length;i++){const d=ats[i]-ats[i-1];if(d<step*0.6)continue;if(d<=step*1.4||d*scale<1000)run.push(ats[i]);else{runs.push(run);run=[ats[i]]}}
   runs.push(run);
   const {lo,hi}=list[0];
   for(const r of runs.filter(r=>r.length>=4)){
    // The flight runs from the step before its first tread to the step after its last.
    const a=r[0]-step,b=r[r.length-1]+step;
    out.push({flat,lo,hi,a,b,mid:(lo+hi)/2,step})
   }
  }
 }
 // Lowest on the sheet first (largest y), then the next along the climb.
 return out.sort((p,q)=>(q.flat?q.b:(q.hi))-(p.flat?p.b:(p.hi)))
}

// The climb of a flight: its line along the middle ends in an arrowhead (a small filled triangle, read as a glyph box
// lying along the line beyond its end) — +1 when it points to larger sheet coordinates, −1 to smaller, 0 when none.
function climbOf(f,segments,glyphs){
 const lo=Math.min(f.a,f.b)-12,hi=Math.max(f.a,f.b)+12,w=(f.hi-f.lo)*0.15;
 const lines=segments.filter(q=>f.flat?Math.abs(q.a.x-q.b.x)<0.3&&Math.abs(q.a.x-f.mid)<=w&&Math.abs(q.a.y-q.b.y)>=8:Math.abs(q.a.y-q.b.y)<0.3&&Math.abs(q.a.y-f.mid)<=w&&Math.abs(q.a.x-q.b.x)>=8)
  .map(q=>f.flat?{c:q.a.x,lo:Math.min(q.a.y,q.b.y),hi:Math.max(q.a.y,q.b.y)}:{c:q.a.y,lo:Math.min(q.a.x,q.b.x),hi:Math.max(q.a.x,q.b.x)}).filter(l=>l.hi>lo&&l.lo<hi);
 let vote=0;
 for(const g of glyphs||[]){
  const [g0,g1,a0,a1]=f.flat?[g.y0,g.y1,g.x0,g.x1]:[g.x0,g.x1,g.y0,g.y1],len=g1-g0,wid=a1-a0;
  if(!(len>=4&&len<=18&&wid>=1&&wid<=len*0.7)||g1<lo||g0>hi)continue;
  // The line the head sits on is the longest touching it (a leader may run on past the tip).
  let best=null;
  for(const l of lines){
   if(Math.abs(l.c-(a0+a1)/2)>1)continue;
   const c=Math.abs(l.hi-g0)<=1.5&&l.lo<g0-4?1:Math.abs(l.lo-g1)<=1.5&&l.hi>g1+4?-1:0;
   if(c&&(!best||l.hi-l.lo>best.len))best={c,len:l.hi-l.lo}
  }
  if(best)vote+=best.c
 }
 return Math.sign(vote)
}
// Level marks («+4,500», «-0,100») in and around a small plan: single ones and stacks (one mark per tier, read top
// down); nearest(p) — the values of the mark closest to a point (a landing), ascending.
function levelMarksNear(texts,bbox){
 const LEVEL=/^([+\-−±]?)\s*(\d{1,2})[,.](\d{3})$/u,pad=40;
 const found=texts.map(t=>{const m=LEVEL.exec(String(t.str||"").trim());if(!m||!m[1]&&m[2]!=="0")return null;const b=textBox(t);
  const v=(Number(m[2])*1000+Number(m[3]))*(/[−-]/u.test(m[1])?-1:1);return{v,cx:b.cx,cy:b.cy,x0:b.x0}})
  .filter(t=>t&&t.cx>bbox.x0-pad&&t.cx<bbox.x1+pad&&t.cy>bbox.y0-120&&t.cy<bbox.y1+160);
 const stacks=[];
 for(const t of [...found].sort((a,b)=>a.cy-b.cy)){const s=stacks.find(s=>Math.abs(s.x0-t.x0)<=4&&t.cy-s.last<=20);if(s){s.v.push(t.v);s.last=t.cy;s.cy1=t.cy}else stacks.push({x0:t.x0,cx:t.cx,cy:t.cy,cy1:t.cy,last:t.cy,v:[t.v]})}
 return{list:stacks,nearest:p=>{
  let best=null,d=Infinity;
  for(const s of stacks){const dy=p.y<s.cy?s.cy-p.y:p.y>s.cy1?p.y-s.cy1:0,e=Math.hypot(s.cx-p.x,dy);if(e<d){d=e;best=s}}
  return best?{stack:best,d,v:[...best.v].sort((a,b)=>a-b)}:null
 }}
}

// Node symbols of a small plan (a post or a joint drawn as a small box of 3–8 pt): the chained short strokes of each,
// grouped by their ends.
function nodeBoxes(segments,bbox){
 const pad=40,short=segments.filter(q=>dist(q.a,q.b)<7&&q.a.x>bbox.x0-pad&&q.a.x<bbox.x1+pad&&q.a.y>bbox.y0-pad&&q.a.y<bbox.y1+pad);
 const cell=4,grid=new Map(),key=(x,y)=>Math.floor(x/cell)+":"+Math.floor(y/cell);
 short.forEach((q,i)=>{for(const p of [q.a,q.b]){const k=key(p.x,p.y);(grid.get(k)||grid.set(k,[]).get(k)).push(i)}});
 const parent=short.map((_,i)=>i),find=i=>parent[i]===i?i:(parent[i]=find(parent[i]));
 short.forEach((q,i)=>{for(const p of [q.a,q.b]){const gx=Math.floor(p.x/cell),gy=Math.floor(p.y/cell);
  for(let dx=-1;dx<=1;dx++)for(let dy=-1;dy<=1;dy++)for(const j of grid.get((gx+dx)+":"+(gy+dy))||[])if(j!==i&&[short[j].a,short[j].b].some(r=>dist(r,p)<0.15))parent[find(i)]=find(j)}});
 const groups=new Map();short.forEach((q,i)=>{const k=find(i);(groups.get(k)||groups.set(k,[]).get(k)).push(q)});
 const out=[];
 for(const g of groups.values()){
  if(g.length<4)continue;
  const xs=g.flatMap(q=>[q.a.x,q.b.x]),ys=g.flatMap(q=>[q.a.y,q.b.y]),w=Math.max(...xs)-Math.min(...xs),h=Math.max(...ys)-Math.min(...ys);
  // Closed: every end meets another stroke.
  const ends=g.flatMap(q=>[q.a,q.b]),open=ends.filter(p=>ends.filter(r=>dist(r,p)<0.15).length<2).length;
  if(w>=3&&w<=9&&h>=3&&h<=9&&Math.abs(w-h)<=2.5&&open===0)out.push({x:(Math.max(...xs)+Math.min(...xs))/2,y:(Math.max(...ys)+Math.min(...ys))/2})
 }
 // A thick outline is drawn twice (inner and outer stroke): one node.
 return out.filter((n,i)=>!out.slice(0,i).some(m=>dist(m,n)<2))
}
function clipToNodes(line,nodes){
 const l=dist(line.a,line.b);if(l<1)return line;
 const v={x:(line.b.x-line.a.x)/l,y:(line.b.y-line.a.y)/l};
 const on=nodes.map(n=>{const w={x:n.x-line.a.x,y:n.y-line.a.y};return{t:w.x*v.x+w.y*v.y,off:Math.abs(cross(v,w))}}).filter(n=>n.off<=2&&n.t>=-8&&n.t<=l+8).map(n=>n.t);
 if(on.length<2)return line;
 const t0=Math.min(...on),t1=Math.max(...on);
 return{...line,a:{x:line.a.x+v.x*t0,y:line.a.y+v.y*t0},b:{x:line.a.x+v.x*t1,y:line.a.y+v.y*t1}}
}

// A column on a plan is drawn as a small closed section symbol (an "I" of a few pt) at the leader end.
function columnSymbol(target,segments,index,outline){
 const box=(reach,few,within)=>{
  const near=p=>Math.abs(p.x-target.x)<=reach&&Math.abs(p.y-target.y)<=reach;
  const parts=[...new Set(index.near(target,reach+4))].map(i=>segments[i])
   // Straight strokes only: arrow heads and brace ends are slanted.
   .filter(s=>near(s.a)&&near(s.b)&&dist(s.a,s.b)<10&&(Math.abs(s.a.x-s.b.x)<.3||Math.abs(s.a.y-s.b.y)<.3));
  const across=parts.filter(s=>Math.abs(s.a.y-s.b.y)<.3).length;
  if(parts.length<6&&!(few&&parts.length>=4&&across>=2&&parts.length-across>=2))return null;
  const xs=parts.flatMap(s=>[s.a.x,s.b.x]),ys=parts.flatMap(s=>[s.a.y,s.b.y]);
  const x0=Math.min(...xs),x1=Math.max(...xs),y0=Math.min(...ys),y1=Math.max(...ys),w=x1-x0,h=y1-y0;
  const off=Math.hypot(Math.max(0,x0-target.x,target.x-x1),Math.max(0,y0-target.y,target.y-y1));
  return w>=3&&h>=3&&w<=14&&h<=14&&off<=within?{x:(x0+x1)/2,y:(y0+y1)/2}:null
 };
 // The arrow of the leader may stop short of the symbol, at a corner (355-11: a square of 6.6 pt, the tip up to 5 pt
 // from it, drawn by four strokes): looked for farther when nothing is at the tip.
 // A square standing on the outline of a partition (ГПЭС АБК: 3.7 pt, the dashed double line through it): its own
 // strokes, joined at their ends, apart from the lines beside it. Only when asked (outline): a leader of a mark whose
 // letters tell no kind; a number of the index ends at junctions of members drawn the same way (029-2025: «41»).
 // A post on its base plate (ГПЭС М1.25: the arrow at the corner of the plate of 25 pt, the post's square of 8.7 pt in
 // its middle): the middle of the plate, not the corner (100 mm off the axis is 8.5 pt there).
 if(outline==="closed")return plate()||closed();
 return plate()||box(9,false,Infinity)||box(12,true,7)||(outline?closed():null)
 function plate(){
  // Its sides are often cut where the ribs meet them: strokes of one line touching end to end are joined first.
  const runs=new Map(),joined=[];
  for(const q of new Set(index.near(target,45))){const s=segments[q],flat=Math.abs(s.a.y-s.b.y)<0.3;if(!flat&&Math.abs(s.a.x-s.b.x)>=0.3)continue;
   const c=flat?s.a.y:s.a.x,k=(flat?"H":"V")+Math.round(c*2),u0=flat?Math.min(s.a.x,s.b.x):Math.min(s.a.y,s.b.y),u1=flat?Math.max(s.a.x,s.b.x):Math.max(s.a.y,s.b.y);
   if(!runs.has(k))runs.set(k,[]);runs.get(k).push({flat,c,u0,u1})}
  for(const list of runs.values()){list.sort((a,b)=>a.u0-b.u0);let cur=null;
   for(const r of [...list,null]){if(r&&cur&&r.u0<=cur.u1+0.5){cur.u1=Math.max(cur.u1,r.u1);continue}
    if(cur)joined.push(cur.flat?{a:{x:cur.u0,y:cur.c},b:{x:cur.u1,y:cur.c}}:{a:{x:cur.c,y:cur.u0},b:{x:cur.c,y:cur.u1}});cur=r&&{...r}}}
  // The plate is the box with the post's square in its middle (the ribs cut it into quarters with none).
  let post=null;
  const o=outlineOf(joined,target,30,b=>{const w=b.x1-b.x0,h=b.y1-b.y0;if(w<10||h<10||w>40||h>40||Math.max(w,h)>Math.min(w,h)*1.5)return false;
   // The post is well inside it (a box of its own size is the plate itself, or another square by it: 029-2025).
   const c={x:(b.x0+b.x1)/2,y:(b.y0+b.y1)/2},p=closed(c,0,Math.min(w,h)*0.6);return Boolean(p&&Math.hypot(p.x-c.x,p.y-c.y)<=Math.min(w,h)*0.1&&(post=p))})[0];
  return o?post&&closed({x:(o.x0+o.x1)/2,y:(o.y0+o.y1)/2},0,Math.min(o.x1-o.x0,o.y1-o.y0)*0.6):null
 }
 function closed(at=target,within=5,most=14.5){
  const parts=[...new Set(index.near(at,12))].map(i=>segments[i]).filter(s=>dist(s.a,s.b)>=2.5&&dist(s.a,s.b)<=most&&
   [s.a,s.b].every(p=>Math.abs(p.x-at.x)<=12&&Math.abs(p.y-at.y)<=12));
  const flat=parts.filter(s=>Math.abs(s.a.y-s.b.y)<.3).map(s=>({y:s.a.y,x0:Math.min(s.a.x,s.b.x),x1:Math.max(s.a.x,s.b.x)}));
  const up=parts.filter(s=>Math.abs(s.a.x-s.b.x)<.3).map(s=>({x:s.a.x,y0:Math.min(s.a.y,s.b.y),y1:Math.max(s.a.y,s.b.y)}));
  const side=(x,y0,y1)=>up.some(v=>Math.abs(v.x-x)<0.6&&Math.abs(v.y0-y0)<0.6&&Math.abs(v.y1-y1)<0.6);
  let best=null;
  for(const a of flat)for(const b of flat){
   if(b.y-a.y<2.5||b.y-a.y>most||Math.abs(a.x0-b.x0)>0.6||Math.abs(a.x1-b.x1)>0.6)continue;
   const w=a.x1-a.x0,h=b.y-a.y;if(Math.max(w,h)>Math.min(w,h)*3||!side(a.x0,a.y,b.y)||!side(a.x1,a.y,b.y))continue;
   const off=Math.hypot(Math.max(0,a.x0-at.x,at.x-a.x1),Math.max(0,a.y-at.y,at.y-b.y));
   if(off<=within&&(!best||off<best.off))best={off,x:(a.x0+a.x1)/2,y:(a.y+b.y)/2}
  }
  return best?{x:best.x,y:best.y}:null
 }
}

// The section symbols of the columns of a plan, each with its turn (the engineer, 07.12.2026, 055-2026 КМД М1.3: «а вот
// такие моменты распознает программа?» — the columns drawn as small I's, some with the web along the row, some across it,
// one as a cross of two I's by the ladder at axis Е; the program took only the place, the middle of the web): an I —
// two equal parallel flanges (3…30 pt) centred on each other, 4…45 pt apart, a web square to them from the middle of
// one to the middle of the other —, its web along x or y of the sheet (`web`); a cross — two I's on one middle with
// their webs square to each other (`cross`). Strokes or thin outlined rectangles (each part of the symbol drawn as a
// box 0,3…0,5 pt thick: its two long sides are one stroke along its middle).
function planSymbols(segments,box){
 const inBox=p=>!box||p.x>=box.x0-60&&p.x<=box.x1+60&&p.y>=box.y0-60&&p.y<=box.y1+60;
 const raw=[];
 for(const s of segments){
  const dx=Math.abs(s.a.x-s.b.x),dy=Math.abs(s.a.y-s.b.y);if(dx>0.3&&dy>0.3)continue;
  const v=dx<=0.3,len=v?dy:dx;if(len<1.5||len>46||!inBox(s.a))continue;
  raw.push({v,c:v?(s.a.x+s.b.x)/2:(s.a.y+s.b.y)/2,lo:v?Math.min(s.a.y,s.b.y):Math.min(s.a.x,s.b.x),hi:v?Math.max(s.a.y,s.b.y):Math.max(s.a.x,s.b.x)});
  if(raw.length>60000)break;
 }
 // (the long sides of a thin box — one bar along its middle)
 const buckets=new Map();
 for(const r of raw){const k=(r.v?"V":"H")+Math.round(r.lo)+":"+Math.round(r.hi);if(!buckets.has(k))buckets.set(k,[]);buckets.get(k).push(r)}
 const bars=[];
 for(const list of buckets.values()){list.sort((a,b)=>a.c-b.c);
  for(let i=0;i<list.length;i++){const r=list[i],n=list[i+1];
   if(n&&n.c-r.c<=1.2&&Math.abs(n.lo-r.lo)<=0.4&&Math.abs(n.hi-r.hi)<=0.4){bars.push({v:r.v,c:(r.c+n.c)/2,lo:(r.lo+n.lo)/2,hi:(r.hi+n.hi)/2});i++}
   else bars.push(r)}}
 const cell=24,grid=new Map(),key=(x,y)=>Math.floor(x/cell)+":"+Math.floor(y/cell);
 const midOf=b=>b.v?{x:b.c,y:(b.lo+b.hi)/2}:{x:(b.lo+b.hi)/2,y:b.c};
 bars.forEach((b,i)=>{const m=midOf(b),k=key(m.x,m.y);if(!grid.has(k))grid.set(k,[]);grid.get(k).push(i)});
 const near=(p,r)=>{const out=[];for(let gx=Math.floor((p.x-r)/cell);gx<=Math.floor((p.x+r)/cell);gx++)for(let gy=Math.floor((p.y-r)/cell);gy<=Math.floor((p.y+r)/cell);gy++)for(const i of grid.get(gx+":"+gy)||[])out.push(i);return out};
 const found=[];
 bars.forEach((f,i)=>{
  const L=f.hi-f.lo;if(L<3||L>30)return;const fm=(f.lo+f.hi)/2;
  for(const j of near(midOf(f),46)){
   if(j<=i)continue;const g=bars[j];if(g.v!==f.v)continue;
   const gL=g.hi-g.lo,gap=Math.abs(g.c-f.c);if(Math.abs(gL-L)>1.5||gap<4||gap>45||Math.abs((g.lo+g.hi)/2-fm)>1.5)continue;
   const m=(fm+(g.lo+g.hi)/2)/2,c0=Math.min(f.c,g.c),c1=Math.max(f.c,g.c);
   // (the web: across them on their middle line, from one to the other)
   const at=f.v?{x:(c0+c1)/2,y:m}:{x:m,y:(c0+c1)/2};
   // (in pieces too: the web of the other I of a cross breaks it at the middle)
   const ws=near(at,30).map(k=>bars[k]).filter(w=>w.v!==f.v&&Math.abs(w.c-m)<=1&&w.lo>=c0-2&&w.hi<=c1+2).sort((a,b)=>a.lo-b.lo);
   let reach=c0+2;for(const w of ws)if(w.lo<=reach+1)reach=Math.max(reach,w.hi);
   if(!ws.length||ws[0].lo>c0+2||reach<c1-2)continue;
   // (the tips of the flanges free: a plate with its ribs on a plan of the bases — the sides of the plate meeting the
   // tips — is no symbol)
   const tips=[f,g].flatMap(q=>q.v?[{x:q.c,y:q.lo},{x:q.c,y:q.hi}]:[{x:q.lo,y:q.c},{x:q.hi,y:q.c}]);
   const touches=p=>near(p,24).some(k=>{const w=bars[k];if(w.v===f.v)return false;
    const a=w.v?{x:w.c,y:w.lo}:{x:w.lo,y:w.c},b=w.v?{x:w.c,y:w.hi}:{x:w.hi,y:w.c};
    return w.v?Math.abs(w.c-p.x)<=0.8&&p.y>=w.lo-0.8&&p.y<=w.hi+0.8:Math.abs(w.c-p.y)<=0.8&&p.x>=w.lo-0.8&&p.x<=w.hi+0.8});
   if(tips.some(touches))continue;
   // flanges upright (along y) — the web along x, and the other way round
   found.push({x:at.x,y:at.y,web:f.v?"x":"y",depth:gap,width:L});
  }
 });
 // (one symbol found once; two on one middle with their webs square — a cross)
 const out=[];
 for(const s of found.sort((a,b)=>b.depth-a.depth)){
  const o=out.find(q=>Math.hypot(q.x-s.x,q.y-s.y)<=2);
  if(!o){out.push({...s});continue}
  if(o.web!==s.web&&!o.cross){o.cross=true;o.depth2=s.depth;o.width2=s.width}
 }
 return out.map(s=>({x:Math.round(s.x*10)/10,y:Math.round(s.y*10)/10,web:s.web,depth_pt:Math.round(s.depth*10)/10,width_pt:Math.round(s.width*10)/10,...(s.cross?{cross:true}:{})}))
}

// An I section symbol of a column: two equal parallel flanges with a web between their middles, one of them under the
// end of the leader. Returns the middle of the web.
function iSymbol(target,strokes){
 const len=q=>Math.hypot(q.a.x-q.b.x,q.a.y-q.b.y),vert=q=>Math.abs(q.a.x-q.b.x)<=0.3,mid=q=>({x:(q.a.x+q.b.x)/2,y:(q.a.y+q.b.y)/2});
 const toSeg=(p,q)=>{const vx=q.b.x-q.a.x,vy=q.b.y-q.a.y,l2=vx*vx+vy*vy||1,t=Math.max(0,Math.min(1,((p.x-q.a.x)*vx+(p.y-q.a.y)*vy)/l2));return Math.hypot(q.a.x+vx*t-p.x,q.a.y+vy*t-p.y)};
 const fl=strokes.filter(q=>len(q)>=4&&len(q)<=26);
 for(const f of fl){
  if(toSeg(target,f)>5)continue;
  for(const g of fl){
   if(g===f||vert(g)!==vert(f)||Math.abs(len(g)-len(f))>1.5)continue;
   const a=mid(f),b=mid(g),gap=vert(f)?Math.abs(a.x-b.x):Math.abs(a.y-b.y),shift=vert(f)?Math.abs(a.y-b.y):Math.abs(a.x-b.x);
   if(gap<4||gap>26||shift>1.5)continue;
   const web=strokes.find(w=>vert(w)!==vert(f)&&toSeg(mid(w),{a,b})<1.5&&Math.abs(len(w)-gap)<=2);
   if(web)return{x:(a.x+b.x)/2,y:(a.y+b.y)/2}
  }
 }
 return null
}

function leaderTarget(text,segments,index,axisSegs,lines){
 const box=textBox(text);
 // The shelf sits just under the label; the leader leaves from its ends. A large label's shelf runs on farther past it
 // (ГПЭС М1.25: «Ф127» at 17.6 pt, its shelf 10 pt past the end): its shelf, the leaders from the shelf's ends and
 // slanted ones are looked for that far; a straight stroke with no shelf drawn only as near as of any label (ГПЭС М1.1:
 // a line of the panels under «Ф170-20» is no leader).
 const pad=8,wide=Math.max(pad,(Number(text.size)||0)*0.6);
 const zone={x0:box.x0-pad,x1:box.x1+pad,y0:box.y1-3,y1:box.y1+12};
 const inZone=p=>p.x>=zone.x0&&p.x<=zone.x1&&p.y>=zone.y0&&p.y<=zone.y1,inWide=p=>p.x>=box.x0-wide&&p.x<=box.x1+wide&&p.y>=zone.y0&&p.y<=zone.y1;
 const near=[...new Set(index.near({x:box.cx,y:box.y1+4},40))].filter(i=>!axisSegs.has(i));
 // A member drawn under its label (К143 over the beam of axis А): its line, in pieces broken at the joints, runs on
 // well past the label. Its pieces are no shelf, and the braces meeting it there are no leaders.
 const flat=Math.abs(Number(text.angle)||0)<=5,w0=box.x1-box.x0;
 const rails=[];
 // Lines passing under the label with their ends far off are found by the index of whole lines.
 const along=lines?[...new Set([...near,...lines.near({x:box.cx,y:box.y1+4},Math.max(40,w0))])].filter(i=>!axisSegs.has(i)):near;
 if(flat)for(const i of along){
  const s=segments[i];if(Math.abs(s.a.y-s.b.y)>=0.6||!(s.a.y>=zone.y0&&s.a.y<=zone.y1))continue;
  const y=(s.a.y+s.b.y)/2;let lo=Math.min(s.a.x,s.b.x),hi=Math.max(s.a.x,s.b.x);
  if(Math.min(hi,box.x1)-Math.max(lo,box.x0)<w0*0.3&&hi-lo<w0)continue;
  for(let grown=true,k=0;grown&&k<40;k++){grown=false;
   for(const j of [...new Set([...index.near({x:lo,y},4),...index.near({x:hi,y},4)])]){const q=segments[j];if(Math.abs(q.a.y-y)>0.6||Math.abs(q.b.y-y)>0.6)continue;
    const a=Math.min(q.a.x,q.b.x),b=Math.max(q.a.x,q.b.x);if(b<lo-3||a>hi+3)continue;if(a<lo-0.01){lo=a;grown=true}if(b>hi+0.01){hi=b;grown=true}}}
  // It runs on past both ends of the label: a line leaving from under the label's start (a КМ set: «Бл2» at the
  // start of a long leader running across its beams) is the label's leader, not its member.
  // A short beam drawn in two lines is a member too (ГПЭС М1.9: «В58» over its 37 pt beam; the extension line of the
  // size «2120» starting on it is no leader).
  const m=Math.max(3,w0*0.2);
  if((hi-lo>=Math.max(24,w0*2.2)||lines&&hi-lo>=12&&twinOf({a:{x:lo,y},b:{x:hi,y}},segments,lines,axisSegs))&&Math.min(hi,box.x1)-Math.max(lo,box.x0)>=w0*0.5&&lo<=box.x0-m&&hi>=box.x1+m)rails.push({y,lo,hi,i})
 }
 // The member's other edge (a beam drawn with two lines) belongs to it too.
 const onRail=p=>rails.some(r=>Math.abs(p.y-r.y)<5&&p.x>=r.lo-1.5&&p.x<=r.hi+1.5);
 const railSeg=new Set([...rails.map(r=>r.i),...along.filter(i=>{const q=segments[i];return Math.abs(q.a.y-q.b.y)<0.6&&onRail(q.a)&&onRail(q.b)})]);
 // When the shelf is drawn, the leader leaves from one of its ends: a member line passing the zone is not a leader.
 const ends=!flat?[]:near.filter(i=>!railSeg.has(i)&&!onRail(segments[i].a)).map(i=>segments[i]).filter(s=>inWide(s.a)&&inWide(s.b)&&Math.abs(s.a.y-s.b.y)<1.5&&dist(s.a,s.b)>=(box.x1-box.x0)*0.6).flatMap(s=>[s.a,s.b]);
 const fromShelf=p=>!ends.length||ends.some(e=>dist(e,p)<4);
 let best=null;const leaders=[];
 for(const i of near){
  const s=segments[i],len=dist(s.a,s.b);if(len<6)continue;
  const diagonal=Math.abs(s.a.x-s.b.x)>1&&Math.abs(s.a.y-s.b.y)>1;
  for(const [p,q] of [[s.a,s.b],[s.b,s.a]]){
   const In=diagonal||ends.length?inWide:inZone;
   // A leader leaves the label's zone: a stroke along the shelf (flat) even its wide one.
   if(!In(p)||(Math.abs(s.a.y-s.b.y)<1.5?In(q):inZone(q))||!fromShelf(p)||!ends.length&&onRail(p))continue;
   const score=(diagonal?100:0)+len;
   if(diagonal)leaders.push({from:p,to:q,segment:i});
   if(!best||score>best.score)best={score,from:p,to:q,diagonal,segment:i}
  }
 }
 // One label, several slanted leaders from the same end of its shelf: the same mark at each of their ends (355-11:
 // «23» with two leaders to two posts). Pieces of one leader (the same way, ends together) are one.
 const way=l=>Math.atan2(l.to.y-l.from.y,l.to.x-l.from.x);
 const more=best?.diagonal?leaders.filter(l=>l.segment!==best.segment&&dist(l.from,best.from)<3&&dist(l.to,best.to)>8).filter((l,k,list)=>
  Math.acos(Math.max(-1,Math.min(1,Math.cos(way(l)-way(best)))))>0.17&&!list.slice(0,k).some(o=>dist(o.to,l.to)<=8)).map(l=>({x:l.to.x,y:l.to.y,segment:l.segment})):[];
 // The "leader" found is the shelf itself running on past the label: the leader leaves its far end.
 if(best&&!best.diagonal&&Math.abs(best.from.y-best.to.y)<1.5&&Math.abs(Number(text.angle)||0)<=5){
  let next=null;
  for(const i of index.near(best.to,4)){
   if(axisSegs.has(i)||i===best.segment)continue;const q=segments[i],len=dist(q.a,q.b);if(len<10||Math.abs(q.a.y-q.b.y)<=1)continue;
   for(const [p,r] of [[q.a,q.b],[q.b,q.a]])if(dist(p,best.to)<3&&(!next||len>next.score))next={score:len,from:p,to:r,diagonal:Math.abs(q.a.x-q.b.x)>1,segment:i}
  }
  if(next)best=next
 }
 // A shelf drawn much longer than the label («К 8» over a long shelf, «с отм. +11,220» under it): the leader leaves a
 // far end of the shelf with a slanted line (dimension ticks are short).
 if(!best&&Math.abs(Number(text.angle)||0)<=5){
  const w=box.x1-box.x0;
  const shelves=near.map(i=>segments[i]).concat([...new Set(index.near({x:box.cx,y:box.y1+4},Math.min(200,w*8)))].map(i=>segments[i]))
   .filter(q=>Math.abs(q.a.y-q.b.y)<0.5&&q.a.y>=box.y1-3&&q.a.y<=box.y1+12&&Math.min(Math.max(q.a.x,q.b.x),box.x1)-Math.max(Math.min(q.a.x,q.b.x),box.x0)>=w*0.8&&dist(q.a,q.b)<=Math.min(220,w*9)&&
    !rails.some(r=>r.hi-r.lo>Math.min(220,w*9)&&Math.abs(q.a.y-r.y)<5&&Math.min(q.a.x,q.b.x)>=r.lo-1.5&&Math.max(q.a.x,q.b.x)<=r.hi+1.5)&&
    // A shelf is one line: one drawn in two is a member (ГПЭС М1.9: «В3» over its piece of purlin, the rafter's edge
    // leaving its end).
    !(lines&&twinOf(q,segments,lines,axisSegs)));
  // A shelf may come in pieces: carried on along its line to its real ends.
  const extend=(e,dir)=>{let p=e;for(let k=0;k<20;k++){const nx=index.near(p,3).map(i=>segments[i]).find(q=>Math.abs(q.a.y-q.b.y)<0.5&&Math.abs(q.a.y-p.y)<0.5&&
   [q.a,q.b].some(r=>dist(r,p)<1)&&[q.a,q.b].some(r=>(r.x-p.x)*dir>0.5));if(!nx)break;p=[nx.a,nx.b].sort((u,v)=>(v.x-u.x)*dir)[0]}return p};
  for(const sh of shelves)for(const e of [sh.a,sh.b].map(e=>extend(e,e===(sh.a.x<sh.b.x?sh.a:sh.b)?-1:1)))for(const i of index.near(e,4)){
   const q=segments[i];if(axisSegs.has(i)||q===sh)continue;
   const len=dist(q.a,q.b);if(len<10||Math.abs(q.a.y-q.b.y)<=1)continue;
   for(const [p,r] of [[q.a,q.b],[q.b,q.a]])if(dist(p,e)<3&&(!best||len>best.score))best={score:len,from:p,to:r,diagonal:Math.abs(q.a.x-q.b.x)>1,segment:i,shelf:true}
  }
 }
 // One label, a fan of straight leaders laid one over another from the end of its shelf, each to the next member along
 // the way (КМ1 л.13: «П1» under the plan, a vertical leader to every purlin of the bay, 9 strokes from one point up to
 // 9 purlins): the mark at each end — at least three such strokes.
 let fanSkip=null;
 if(best&&best.from&&!best.diagonal&&!more.length){const u=way(best),fan=[];
  for(const i of index.near(best.from,3)){if(i===best.segment||axisSegs.has(i))continue;const q=segments[i];if(dist(q.a,q.b)<10)continue;
   for(const [p,r] of [[q.a,q.b],[q.b,q.a]])if(dist(p,best.from)<1.5&&Math.cos(way({from:p,to:r})-u)>.9995&&dist(r,best.to)>8&&!fan.some(o=>dist(o,r)<=8))fan.push({x:r.x,y:r.y,segment:i})}
  // (the strokes of the fan are the leader, not a member at its ends: «Т1» on the row of ties, its leader along it)
  // (two strokes are a fan too when the shorter ends on a member drawn thick across it — КМ1 л.34: «Бл2» by the row Е, one
  //  leader to Бл2 at О3, another over it to Бл2 at О8; the one at О3 was not placed)
  const thickAt=r=>lines&&[...lines.near(r,3)].some(i=>{const q=segments[i];if((Number(q.w)||0)<.9||dist(q.a,q.b)<24)return false;
   const l=dist(q.a,q.b),v={x:(q.b.x-q.a.x)/l,y:(q.b.y-q.a.y)/l},w={x:r.x-q.a.x,y:r.y-q.a.y},t=w.x*v.x+w.y*v.y;
   return Math.abs(Math.cos(Math.atan2(v.y,v.x)-u))<.2&&t>2&&t<l-2&&Math.abs(w.x*v.y-w.y*v.x)<2.5});
  if(fan.length>=2||fan.length===1&&thickAt(fan[0])&&thickAt(best.to)){more.push(...fan);fanSkip=[best.segment,...fan.map(f=>f.segment)]}}
 // shelf: the label stands on a shelf of its own (a leader label), not over a line passing by.
 // rail: no leader, the label is written over its member line.
 // slant: the longest slanted leader when a straight stroke from the label was taken (an extension line of a size
 // passing the label's end); it may end at the post the label names.
 const slant=best&&!best.diagonal&&leaders.length?leaders.reduce((a,l)=>dist(l.from,l.to)>dist(a.from,a.to)?l:a):null;
 return best?{x:best.to.x,y:best.to.y,leader:true,diagonal:best.diagonal,segment:best.segment,shelf:Boolean(best.shelf||ends.length),...(more.length?{more}:{}),...(fanSkip?{skip:fanSkip}:{}),...(slant?{slant:{x:slant.to.x,y:slant.to.y,segment:slant.segment}}:{})}:{x:box.cx,y:box.y1+6,leader:false,...(rails.length?{rail:true}:{})}
}

function nearestLine(lines,v,tol){
 let best=null;
 for(const l of lines){const d=Math.abs(l.pt-v);if(d<=tol&&(!best||d<best.d))best={...l,d}}
 return best
}

// Latin letters that look like Cyrillic are common in drawings exported from CAD.
const LOOKALIKE={A:"А",B:"В",C:"С",E:"Е",H:"Н",K:"К",M:"М",O:"О",P:"Р",T:"Т",X:"Х"};
function markKind(mark,kinds){
 const m=MARK_LABEL.exec(mark);if(!m)return null;
 // Mixed-case codes keep their case ("Бк" is not "БК").
 if(kinds===DEFAULT_KINDS&&/[а-яё]/u.test(m[1])){const code=markCode(mark);if(code)return code.kind}
 const prefix=[...m[1].toUpperCase()].map(c=>LOOKALIKE[c]||c).join("");
 // The longest known prefix: "СВ" is a brace although "С" is a post.
 for(let n=prefix.length;n>0;n--)if(kinds[prefix.slice(0,n)])return kinds[prefix.slice(0,n)];
 return null
}

// A word written under a mark on its shelf names it: «огр.» (ограждение) under «Ф133» of a stair's plan. Under is across
// the text's own line, whichever way it is turned.
function nameUnder(t,texts){
 const a=(Number(t.angle)||0)*Math.PI/180,size=Number(t.size)||10,down={x:Math.sin(a),y:Math.cos(a)},along={x:Math.cos(a),y:-Math.sin(a)};
 const u=texts.find(u=>u!==t&&/^огр\.?$/iu.test(String(u.str||"").trim())&&Math.abs((Number(u.angle)||0)-(Number(t.angle)||0))<3&&(()=>{
  const dx=u.x-t.x,dy=u.y-t.y,p=dx*down.x+dy*down.y,q=dx*along.x+dy*along.y;return p>=size*0.3&&p<=size*1.6&&q>=-size&&q<=size*2})());
 return u?"Ограждение":null
}

// A mark written in two pieces, its letters and «-9» after them on one baseline (КМ2 л.7 ИР-71535: «Сг» «-9» along the
// diagonals of the cross, three of the six labels): one label.
function joinSplitMarks(texts){
 const out=texts.slice(),gone=new Set();
 for(const a of texts){
  if(gone.has(a)||!/^[А-ЯЁ][а-яё]{0,3}$/u.test(String(a.str||"").trim()))continue;
  const fa=textFrame(a),h=fa.h;
  for(const b of texts){
   if(b===a||gone.has(b)||!/^-\s?\d{1,3}$/.test(String(b.str||"").trim()))continue;
   if(Math.abs((Number(a.angle)||0)-(Number(b.angle)||0))>3||Math.abs((Number(b.size)||0)-h)>h*.15)continue;
   const w={x:b.x-a.x,y:b.y-a.y},al=w.x*fa.dir.x+w.y*fa.dir.y,off=Math.abs(w.x*fa.dir.y-w.y*fa.dir.x);
   if(al<fa.w-h*.2||al>fa.w+h*.9||off>h*.35)continue;
   gone.add(a);gone.add(b);
   out[out.indexOf(a)]={...a,str:String(a.str).trim()+String(b.str).trim().replace(/\s+/g,""),width:al+(Number(b.width)||0)};
   out.splice(out.indexOf(b),1);break
  }
 }
 // A label in two lines over and under its shelf, the first ending in a comma (КМ1 л.8: «Св 1,» over the shelf, «Рп1»
 // under it — the brace and the strut on one line along axis О3): one label of two marks at the place of the first.
 const MK=/^[А-ЯЁ][а-яёА-ЯЁ]{0,2}\s?\d{1,3}(?:[-.]\d{1,2})?$/u;
 for(const a of out.slice()){const sa=String(a.str||"").trim();if(!/,$/.test(sa)||!MK.test(sa.slice(0,-1).trim())||Math.abs(Number(a.angle)||0)>3)continue;
  const h=Number(a.size)||8,b=out.find(o=>o!==a&&Math.abs(Number(o.angle)||0)<=3&&MK.test(String(o.str||"").trim())&&o.y>a.y+h*.6&&o.y<=a.y+h*1.6&&Math.abs(o.x-a.x)<=h*.8&&Math.abs((Number(o.size)||0)-h)<=h*.15);
  if(!b)continue;out[out.indexOf(a)]={...a,str:sa+" "+String(b.str).trim(),width:Math.max(Number(a.width)||0,Number(b.width)||0)};out.splice(out.indexOf(b),1)}
 return out
}
// Flags of sections on a plan (КМ1 л.34: «1», «2» by beams Бл2): a thick stroke filled (pieces of 1…2 pt across, 6…40 pt
// along), a filled arrow at one end of it across, a digit or a letter by the arrow. The stroke lies along the cut — the
// member next to it in the direction the arrow looks is the one cut. → [{name, vert, c, from, to, look}] in points.
function sectionFlags(glyphs,texts){
 const thin=(glyphs||[]).filter(b=>{const w=b.x1-b.x0,h=b.y1-b.y0;return Math.min(w,h)>=.8&&Math.min(w,h)<=2.2&&Math.max(w,h)>=2.5});
 const strokes=[];
 for(const b of thin){const vert=b.y1-b.y0>b.x1-b.x0;
  const s=strokes.find(o=>o.vert===vert&&(vert?Math.abs(o.x0-b.x0)<.3&&Math.abs(o.x1-b.x1)<.3&&b.y0<=o.y1+.3&&b.y1>=o.y0-.3:Math.abs(o.y0-b.y0)<.3&&Math.abs(o.y1-b.y1)<.3&&b.x0<=o.x1+.3&&b.x1>=o.x0-.3));
  if(s){s.x0=Math.min(s.x0,b.x0);s.y0=Math.min(s.y0,b.y0);s.x1=Math.max(s.x1,b.x1);s.y1=Math.max(s.y1,b.y1)}else strokes.push({x0:b.x0,y0:b.y0,x1:b.x1,y1:b.y1,vert})}
 const arrows=(glyphs||[]).filter(b=>{const w=b.x1-b.x0,h=b.y1-b.y0,L=Math.max(w,h),S=Math.min(w,h);return L>=8&&L<=22&&S>=2.5&&S<=7});
 const out=[];
 for(const s of strokes){const len=s.vert?s.y1-s.y0:s.x1-s.x0;if(len<6||len>40)continue;
  const ar=arrows.find(a=>s.vert?a.x1-a.x0>a.y1-a.y0&&(Math.abs(a.x0-s.x1)<1.2||Math.abs(a.x1-s.x0)<1.2)&&a.y1>=s.y0-1&&a.y0<=s.y1+1
   :a.y1-a.y0>a.x1-a.x0&&(Math.abs(a.y0-s.y1)<1.2||Math.abs(a.y1-s.y0)<1.2)&&a.x1>=s.x0-1&&a.x0<=s.x1+1);
  if(!ar)continue;
  const cx=(ar.x0+ar.x1)/2,cy=(ar.y0+ar.y1)/2;
  // («по 1» — the same as the section 1-1)
  const d=(texts||[]).filter(t=>/^\s*(?:по\s*)?(?:\d{1,2}|[А-ЯЁа-яё])\s*$/u.test(String(t.str))&&!Number(t.angle)).map(t=>({t,d:Math.hypot(t.x+(t.width||0)/2-cx,t.y-(t.size||10)*.36-cy)})).filter(o=>o.d<=30).sort((a,b)=>a.d-b.d)[0];
  if(!d)continue;
  out.push({name:String(d.t.str).trim().replace(/^по\s*/u,""),vert:s.vert,c:s.vert?(s.x0+s.x1)/2:(s.y0+s.y1)/2,from:s.vert?s.y0:s.x0,to:s.vert?s.y1:s.x1,
   look:s.vert?(ar.x0>=s.x1-1.2?-1:1):(ar.y0>=s.y1-1.2?-1:1)})}
 return out
}
// The section a member of the plan is drawn in: the member by each flag (along its stroke, on the side its arrow looks,
// up to 30 pt off) takes «Разрез N-N»; the members of its mark lying the same way in the same band (between the same
// lines across) take it too; the rest of the mark — the section most of its flagged members have (КМ1 л.34: «2» by the
// outer tier of Бл2 at Б and Л and by those over the row Е — 2-2 on an angle L140×10; «1» by the others — 1-1).
function flagSections(placements,flags,toX,toY,scale){
 if(!flags.length)return;
 // (a member standing at a point — a bracket at a shaft, КМ1 л.35 «Кр 4, Кр 5» — is cut by a flag either way)
 const pnt=q=>!Number.isFinite(q.x2_mm)||!Number.isFinite(q.y2_mm);
 const along=q=>pnt(q)?"p":Math.abs(q.x2_mm-q.x_mm)<Math.abs(q.y2_mm-q.y_mm)?"v":"h",tol=30*scale,named=new Map();
 const ends=q=>pnt(q)?[q.x_mm,q.x_mm,q.y_mm,q.y_mm]:[q.x_mm,q.x2_mm,q.y_mm,q.y2_mm];
 for(const f of flags){
  const at=f.vert?toX(f.c):toY(f.c),a=f.vert?toY(f.from):toX(f.from),b=f.vert?toY(f.to):toX(f.to),lo=Math.min(a,b),hi=Math.max(a,b);
  // (the arrow looks −x on the sheet: the member is at smaller x; −y on the sheet is up — larger y in mm)
  const way=f.vert?f.look:-f.look;
  let best=null;
  for(const q of placements){if(along(q)!=="p"&&along(q)!==(f.vert?"v":"h"))continue;
   const half=(Number(q.box_mm)||0)/2,pos=f.vert?q.x_mm:q.y_mm,off=(pos-at)*way;if(off<-2*scale||off>15*scale+half)continue;
   const [x0,x1,y0,y1]=ends(q);
   // (the stroke is an end of the cut: the member it cuts lies along it beside the stroke, before or after it along the
   //  cut — КМ1 л.34, «2» 25 pt under the outer tier of Бл2 at Б and at Л)
   const q0=f.vert?Math.min(y0,y1):Math.min(x0,x1),q1=f.vert?Math.max(y0,y1):Math.max(x0,x1);
   const gap=hi<q0?q0-hi:lo>q1?lo-q1:0;if(gap>tol*1.5)continue;
   const sc=gap+Math.abs(off-half)*.1;if(!best||sc<best.sc)best={q,sc}}
  // (one label of several marks «Кр 1, Кр 2, Кр 3» by its leader — КМ1 л.35 — is one place: all of them)
  if(best){const pt=best.q.sheet_point_pt;for(const q of placements)if(q===best.q||pt&&q.sheet_point_pt&&Math.abs(q.sheet_point_pt.x-pt.x)<.5&&Math.abs(q.sheet_point_pt.y-pt.y)<.5&&along(q)===along(best.q))named.set(q,"Разрез "+f.name+"-"+f.name)}}
 const band=q=>{const [x0,x1,y0,y1]=ends(q),v=along(q)==="v"?[y0,y1]:[x0,x1];return along(q)+"|"+Math.round(Math.min(...v)/200)+"|"+Math.round(Math.max(...v)/200)};
 const byBand=new Map();for(const [q,v] of named)byBand.set(q.mark+"|"+band(q),v);
 const most=new Map();for(const q of placements){const v=named.get(q)||byBand.get(q.mark+"|"+band(q));if(!v)continue;const m=most.get(q.mark)||new Map();m.set(v,(m.get(v)||0)+1);most.set(q.mark,m)}
 for(const q of placements){const v=named.get(q)||byBand.get(q.mark+"|"+band(q))||(()=>{const m=most.get(q.mark);if(!m)return null;
   const r=[...m].sort((x,y)=>y[1]-x[1]);return r.length===1||r[0][1]>r[1][1]?r[0][0]:null})();
  if(v)q.section_view=v}
}
function extractScheme({segments=[],texts=[],glyphs=[],page=1,kinds=DEFAULT_KINDS}={}){
 texts=joinSplitMarks(texts);
 const aMarks=aMarksOn(texts),partIndex=partIndexOf(texts),markIndex=markIndexOf(texts)||partIndex;
 const hyMarks=!arSheetOf(texts),core=m=>{if(!hyMarks)return m;const h=MARK_HYPHEN.exec(m);return h&&!HYPHEN_DOC.test(h[1])?h[1]+h[2]:m};
 const hyName=m=>{if(!hyMarks)return m;const h=MARK_HYPHEN.exec(m);return h&&!HYPHEN_DOC.test(h[1])?h[1]+"-"+h[2]:m};
 // The height of the sizes of the sheet (four and five digits are sizes).
 const dimSize=median(texts.filter(t=>/^\d{4,5}$/.test(String(t.str).trim())).map(t=>Number(t.size)||0));
 segments=segments.filter(s=>s&&Number.isFinite(s.a?.x)&&Number.isFinite(s.b?.y)&&dist(s.a,s.b)>0.05);
 const index=buildIndex(segments),lines=buildLineIndex(segments);
 const bubbles=[];
 for(const t of texts){
  if(!AXIS_LABEL.test(String(t.str||"").trim()))continue;
  const b=findBubble(t,segments,index);if(b)bubbles.push({...b,text:t})
 }
 const found=bubbles.map(b=>axisFromBubble(b,segments));
 // A bubble in a row of axis bubbles whose own line is not drawn (axis 6 beside 7, 500 mm apart: only a tick under the
 // bubble): an axis at the bubble, as long as the lines of its row.
 bubbles.forEach((b,i)=>{
  if(found[i])return;
  const row=bubbles.map((o,j)=>({o,a:found[j]})).filter(({o,a})=>a&&o!==b&&Math.abs(o.r-b.r)<=1&&(a.orient==="V"?Math.abs(o.y-b.y)<=1.5:Math.abs(o.x-b.x)<=1.5));
  if(row.length<2||new Set(row.map(r=>r.a.orient)).size>1)return;
  const orient=row[0].a.orient,spans=row.map(r=>r.a.span);
  // Its name falls in order between its neighbours of the row (6 between 5 and 7): a fraction bubble standing off its
  // place (a КМ set: «О1/1» between О2 and О3, its line elsewhere) is not an axis there.
  const at=o=>orient==="V"?o.x:o.y,me=axisRank(b.name),prev=row.filter(r=>at(r.o)<at(b)).sort((p,q)=>at(q.o)-at(p.o))[0],next=row.filter(r=>at(r.o)>at(b)).sort((p,q)=>at(p.o)-at(q.o))[0];
  const lo=prev&&axisRank(prev.o.name),hi=next&&axisRank(next.o.name);
  if(!me||!lo||!hi||lo.p!==me.p||hi.p!==me.p||!((lo.v<me.v&&me.v<hi.v)||(lo.v>me.v&&me.v>hi.v)))return;
  // Only a bubble with the tick of its axis at its edge (355-11: a stroke of 4 pt under «6»): a bubble with no stroke
  // of its own is of another view or stands off its place (a КМ set, sheet 44: «О2» 180 mm off, its line 38 pt away).
  const c=orient==="V"?b.x:b.y,along=orient==="V"?b.y:b.x;
  // (or a bubble crowded against its neighbour of the row — Б 1000 mm from А/1 on АР ч.1 л.5 ИР-71535 at 1:200, the two rings
  // pushed apart by 22 pt, no line or tick of Б drawn at all —: CAD leaves out the line of an axis too near another; its
  // place is by the written sizes of its bays, below)
  const crowded=row.some(r=>Math.hypot(r.o.x-b.x,r.o.y-b.y)<=b.r*2.2);
  if(!crowded&&!segments.some(s=>{const [p,q,u,v]=orient==="V"?[s.a.x,s.b.x,s.a.y,s.b.y]:[s.a.y,s.b.y,s.a.x,s.b.x];
   const d=[Math.abs(u-along),Math.abs(v-along)];return Math.abs(p-q)<=0.3&&Math.abs(p-c)<=1.5&&Math.min(...d)>=b.r-1&&Math.min(...d)<=b.r+5&&Math.abs(u-v)>=1.5}))return;
  found[i]={name:b.name,orient,pos:orient==="V"?b.x:b.y,span:[Math.max(...spans.map(x=>x[0])),Math.min(...spans.map(x=>x[1]))],bubbles:[b],drawn:false}
 });
 const axes=mergeAxes(found.filter(Boolean));
 const usedTexts=new Set(bubbles.map(b=>b.text));
 // A title in two lines («Схема расположения элементов покрытия» / «на отм. +2,200»): the second line starts in lower
 // case and lies under the first, within two heights of the smaller lettering (ГПЭС М1.9: the title read off a picture
 // stands taller than written; «по 9 (М1.8)» of a node 3 cm under it is no part of it).
 // The end of a line may come as a text of its own: «… в осях» «1-6, Ж-Л» (ГПЭС М1.2). A cut's sign under the title
 // («по5(М1.6)», a reference to a sheet in brackets) is no second line.
 const sheetRef=/^[а-яё]{0,3}\s*\d{0,3}[а-я]?\s*\(\s*[А-ЯЁA-Z]?\s*\d+(?:\.\d+)?\s*\)$/u;
 const titles=texts.filter(t=>/^Схема\s/u.test(String(t.str||"").trim())).map(t=>{
  for(let k=0;k<3;k++){
   const end=t.x+(t.width||0),h=t.size||10;
   const tail=texts.find(u=>u!==t&&Math.abs(Number(u.angle)||0)<2&&Math.abs(u.y-t.y)<=h*.3&&u.x>=end-2&&u.x-end<=h*1.5&&Math.abs((u.size||h)-h)<=h*.25&&!/^Схема\s/u.test(String(u.str||"").trim()));
   if(!tail)break;t={...t,str:String(t.str).trim()+" "+String(tail.str).trim(),width:tail.x+(tail.width||0)-t.x}
  }
  const next=texts.find(u=>u!==t&&Math.abs(Number(u.angle)||0)<2&&u.y>t.y+1&&u.y-t.y<=Math.min(t.size||10,u.size||t.size||10)*2&&u.x<t.x+(t.width||0)&&u.x+(u.width||0)>t.x&&/^[а-яё(]/u.test(String(u.str||"").trim())&&!sheetRef.test(String(u.str||"").trim()));
  return next?{...t,str:String(t.str).trim()+" "+String(next.str).trim()}:t
 });
 const schemes=[];
 const axisGroups=groupSchemes(axes);
 // Titles already over a plan with axes.
 const claimed=new Set(axisGroups.map(g=>{const bb=bboxOf(g),name=titleFor(titles,bb);return titles.find(t=>String(t.str).trim()===name)}).filter(Boolean));
 for(const group of [...axisGroups,...framedGroups(titles,texts,segments,claimed)]){
  const bbox=bboxOf(group),warnings=[];
  const vAxes=oneName(group.filter(a=>a.orient==="V")).sort((a,b)=>a.pos-b.pos);
  // Y in millimetres grows upwards, so the lowest line on the sheet is first.
  const hAxes=oneName(group.filter(a=>a.orient==="H")).sort((a,b)=>b.pos-a.pos);
  // One grid names each direction one way: numbers, letters or numbers with a prefix («О1»…«О10»). Axes of another family
  // across the same lines are of another grid — the existing building beside (АР ч.1 л.5 ИР-71535: «И», «И1» of the
  // workshop ММА among «О1»…«О10»; they gave the first two bays 3725 and 24150 and moved О1 off zero). They are kept as
  // the other grid of the sheet (otherAxes, below), not as bays of this one. An unknown name never splits.
  if(bubbles.some(b=>/[А-ЯЁ]/u.test(b.name)))for(const a of [...vAxes,...hAxes]){const n=cyrAxis(a.name);if(n!==a.name){a.name=n}}
  const apart=[];
  for(const list of [vAxes,hAxes]){
   const fam=a=>{const r=axisRank(a.name);if(!r)return null;return r.p==="#"||(r.p.length===1&&r.p!=="О"&&AXIS_SEQ.includes(r.p))?"letter":r.p===""?"num":"p"+r.p};
   const c=new Map();for(const a of list){const f=fam(a);if(f)c.set(f,(c.get(f)||0)+1)}
   const [top,n]=[...c].sort((p,q)=>q[1]-p[1])[0]||[];
   if(!(n>=3))continue;
   for(let i=list.length-1;i>=0;i--){const f=fam(list[i]);if(f&&f!==top&&c.get(f)*2<=n)apart.push(...list.splice(i,1))}
  }
  for(const list of [vAxes,hAxes]){
   const names=list.map(a=>a.name);
   if(new Set(names).size!==names.length)warnings.push("Повторяющиеся названия осей: "+names.join(", "))
  }
  const pad=90,local=texts.filter(t=>{const b=textBox(t);return b.cx>bbox.x0-pad&&b.cx<bbox.x1+pad&&b.cy>bbox.y0-pad&&b.cy<bbox.y1+pad});
  if(group.local&&/^Схема без названия/u.test(titleFor(titles,bbox)))continue;
  const local1=group.local?texts.filter(t=>{const b=textBox(t);return b.cx>bbox.x0-pad*3&&b.cx<bbox.x1+pad*3&&b.cy>bbox.y0-pad*3&&b.cy<bbox.y1+pad*3}):null;
  // A word read alone on a leader's shelf is a label, not a size (355-11 М1.3: «64», «104» all over the plan).
  let sized=local.filter(t=>!t.shelf);
  let scale=group.framed?group.framed.scale:group.local?dimensionScale(local1.filter(t=>!t.shelf),segments,local.filter(t=>!t.shelf)):detectScale(vAxes.map(a=>a.pos),hAxes.map(a=>a.pos),sized);
  // A stair's plan drawn out of scale: read by its chains of sizes, both ways through its axes.
  let chain=null;
  if(group.local&&!Number.isFinite(scale)&&vAxes.length===1&&hAxes.length===1&&/лестниц|марш/iu.test(titleFor(titles,bbox))){
   const dims=dimensionsOf(local.filter(t=>!t.shelf),segments),cx=chainMap(dims,true,vAxes[0].pos),cy=chainMap(dims,false,hAxes[0].pos);
   if(cx&&cy){chain={x:cx,y:cy};scale=(cx.k+cy.k)/2}
  }
  if(group.local&&!Number.isFinite(scale))continue;
  if(!Number.isFinite(scale)){
   schemes.push({title:titleFor(titles,bbox),bbox,error:"Не удалось определить масштаб: нет размеров между осями",
    axesX:vAxes.map(a=>a.name),axesY:hAxes.map(a=>a.name),placements:[],warnings});
   continue
  }
  if(!chain)sized=fixReadSizes(sized,segments,scale);
  const sx=spansFor(vAxes.map(a=>a.pos),"V",sized,scale),sy=spansFor(hAxes.map(a=>a.pos),"H",sized,scale);
  // An axis known by its bubble alone is drawn where the bubble fits, not to scale: of its two bays one has a written
  // size, the other is the rest of the two together as drawn (6 between 5 and 7: «5500», and 500 to 7).
  for(const [list,res] of [[vAxes,sx],[hAxes,sy]])list.forEach((ax,k)=>{
   if(ax.drawn!==false||k===0||k===list.length-1)return;
   const both=Math.round(Math.abs(list[k+1].pos-list[k-1].pos)*scale/50)*50,gi=res.notes.includes(k-1),gj=res.notes.includes(k);
   if(gi===gj||Math.abs(res.spans[k-1]+res.spans[k]-both)<=both*0.02)return;
   const rest=both-res.spans[gi?k:k-1];if(rest>0)res.spans[gi?k-1:k]=rest
  });
  if(sx.notes.length||sy.notes.length)warnings.push("Часть пролётов определена по геометрии, без размерной надписи — проверьте сетку");
  const cum=a=>a.reduce((acc,v)=>{acc.push(acc[acc.length-1]+v);return acc},[0]);
  const xMm=cum(sx.spans),yMm=cum(sy.spans);
  // The error of the calibration (journal of the sheet): each span between axes as drawn, by the scale, against the span
  // as written.
  const calib=[];
  for(const [axes,spans] of [[vAxes,sx.spans],[hAxes,sy.spans]])for(let i=1;i<axes.length;i++){const w=spans[i-1];if(w>0)calib.push({d:Math.abs(Math.abs(axes[i].pos-axes[i-1].pos)*scale-w),w})}
  const calibration=calib.length?{spans:calib.length,max_mm:Math.round(Math.max(...calib.map(c=>c.d))),max_pct:Math.round(Math.max(...calib.map(c=>c.d/c.w))*1000)/10}:null;
  // Millimetre position of any sheet point, measured from the nearest
  // labelled axis so that rounding never accumulates across the grid.
  // A bay drawn out of scale (its written size differs from the drawn one by more than 5 %) is measured by its own
  // scale: the point keeps its share of the bay.
  const local1d=(axes,mm,pt,sign)=>{
   for(let k=0;k+1<axes.length;k++){const a=axes[k].pos,b=axes[k+1].pos,w=mm[k+1]-mm[k];
    if(pt>=Math.min(a,b)&&pt<=Math.max(a,b)&&Math.abs(Math.abs(b-a)*scale-Math.abs(w))>Math.abs(w)*0.05)return mm[k]+Math.round(w*(pt-a)/(b-a)/10)*10}
   return null
  };
  const toX=chain?pt=>Math.round(chain.x.mm(pt)/10)*10:pt=>{const o=local1d(vAxes,xMm,pt);if(o!==null)return o;let i=0;for(let k=0;k<vAxes.length;k++)if(Math.abs(vAxes[k].pos-pt)<Math.abs(vAxes[i].pos-pt))i=k;return xMm[i]+Math.round((pt-vAxes[i].pos)*scale/10)*10};
  const toY=chain?pt=>-Math.round(chain.y.mm(pt)/10)*10:pt=>{const o=local1d(hAxes,yMm,pt);if(o!==null)return o;let i=0;for(let k=0;k<hAxes.length;k++)if(Math.abs(hAxes[k].pos-pt)<Math.abs(hAxes[i].pos-pt))i=k;return yMm[i]+Math.round((hAxes[i].pos-pt)*scale/10)*10};
  // Exact positions offered by the drawing: labelled axes plus or minus any
  // dimension value written along that direction ("4340", "2375"...).
  const dimsX=sized.filter(t=>textBox(t).angle===0).map(t=>numberValue(t.str)).filter(v=>v>=50);
  const dimsY=sized.filter(t=>textBox(t).angle!==0).map(t=>numberValue(t.str)).filter(v=>v>=50);
  const candidates=(axisMm,dims)=>[...new Set(axisMm.flatMap(a=>[a,...dims.flatMap(v=>[a+v,a-v])]))];
  // The ticks of a dimension chain tied to an axis (ГПЭС М1.9: «1125» after «1125» from axis 1 — the purlins of the bay
  // stand on them): each a position summed from the axis along the chain. A size that its drawn length disagrees with
  // by over 3 % (misread: «125») breaks the chain there; the next axis ties the rest. The sizes are tied the most
  // repeated first, then the best drawn: one closing a loop already tied is passed over (a «1135» read for the first
  // 1125 of a bay drawn a point long, beside the seven other 1125 and the 9000 over them). A part tied to two axes that
  // disagree with it gives nothing.
  const ticks=(flat,axes,mm)=>{
   if(chain)return[];
   const nodes=[],node=p=>{let n=nodes.find(n=>Math.abs(n.pt-p)<=1.5);if(!n)nodes.push(n={pt:p,up:null,off:0});return n};
   // mm(n) = mm(n.up) + n.off.
   const root=n=>{let o=0,r=n;while(r.up){o+=r.off;r=r.up}return{r,o}};
   const sizes=dimensionsOf(sized,segments).filter(d=>d.flat===flat).map(d=>({d,err:Math.abs(d.v-(d.hi-d.lo)*scale)/d.v})).filter(x=>x.err<=0.03);
   const times=new Map();for(const {d} of sizes)times.set(d.v,(times.get(d.v)||0)+1);
   sizes.sort((p,q)=>times.get(q.d.v)-times.get(p.d.v)||p.err-q.err);
   for(const {d} of sizes){
    const a=node(d.lo),b=node(d.hi);if(a===b)continue;
    const A=root(a),B=root(b);if(A.r===B.r)continue;
    B.r.up=A.r;B.r.off=A.o+(flat?d.v:-d.v)-B.o
   }
   const parts=new Map();
   for(const n of nodes){const {r,o}=root(n);if(!parts.has(r))parts.set(r,[]);parts.get(r).push({n,o})}
   const out=[];
   for(const list of parts.values()){
    const at=list.map(({n,o})=>{const k=axes.findIndex(a=>Math.abs(a.pos-n.pt)<=1.5);return k>=0?{pt:n.pt,base:mm[k]-o}:null}).filter(Boolean);
    if(!at.length||at.some(v=>Math.abs(v.base-at[0].base)>20))continue;
    // Each tick from its nearest axis (a size read 10 off between them stays between them).
    out.push(...list.map(({n,o})=>at.reduce((p,q)=>Math.abs(q.pt-n.pt)<Math.abs(p.pt-n.pt)?q:p).base+o))
   }
   return out
  };
  const tickX=ticks(true,vAxes,xMm),tickY=ticks(false,hAxes,yMm);
  const candX=[...candidates(xMm,dimsX),...(chain?chain.x.nodes:[]),...tickX],candY=[...candidates(yMm,dimsY),...(chain?chain.y.nodes.map(v=>-v):[]),...tickY];
  const snapDim=(mm,cand,tol)=>{let best=null;for(const c of cand){const d=Math.abs(c-mm);if(d<=tol&&(!best||d<best.d))best={mm:c,d}}return best};
  const lineTol=Math.max(40,scale*1.2);
  const exactLines=(orient,labelled,toMm,cand)=>secondaryLines(segments,bbox,orient,labelled)
   .map(pt=>({pt,hit:snapDim(toMm(pt),cand,lineTol)})).filter(l=>l.hit).map(l=>({pt:l.pt,mm:l.hit.mm,name:null}));
  const linesX=[...vAxes.map((a,i)=>({pt:a.pos,mm:xMm[i],name:a.name})),
   ...exactLines("V",vAxes.map(a=>a.pos),toX,candX)].sort((a,b)=>a.pt-b.pt);
  const linesY=[...hAxes.map((a,i)=>({pt:a.pos,mm:yMm[i],name:a.name})),
   ...exactLines("H",hAxes.map(a=>a.pos),toY,candY)].sort((a,b)=>b.pt-a.pt);
  // Segments that belong to grid lines are never leaders.
  const axisSegs=new Set();
  // On a local view the members themselves lie on the dimensioned lines: only the axes are skipped there.
  // A framed view has no axes at all: its frame lines are members.
  const gridX=group.framed?[]:group.local?linesX.filter(l=>l.name):linesX,gridY=group.framed?[]:group.local?linesY.filter(l=>l.name):linesY;
  // A member drawn on a line known only from the dimensions (a beam in the middle of a bay) is still a member: only the
  // strokes of the named axes are kept out of member lines.
  const namedSegs=new Set();
  segments.forEach((s,i)=>{
   if(Math.abs(s.a.x-s.b.x)<=0.3){const l=gridX.find(l=>Math.abs(l.pt-s.a.x)<0.8);if(l)axisSegs.add(i);if(l&&(l.name||gridX.some(n=>n.name&&Math.abs(n.pt-s.a.x)<0.8)))namedSegs.add(i)}
   if(Math.abs(s.a.y-s.b.y)<=0.3){const l=gridY.find(l=>Math.abs(l.pt-s.a.y)<0.8);if(l)axisSegs.add(i);if(l&&(l.name||gridY.some(n=>n.name&&Math.abs(n.pt-s.a.y)<0.8)))namedSegs.add(i)}
  });
  // A member drawn on a named axis (КМ2 л.7: the outer purlins П1 on the axes К and В — a solid line 0.84 pt over the
  // dash-dot of the axis, 0.48 pt): a long stroke there clearly thicker than the axis's own dashes is the member's, not
  // the axis's.
  {const by=new Map();
   for(const i of namedSegs){const s=segments[i],k=(Math.abs(s.a.x-s.b.x)<=0.3?"x":"y")+Math.round(Math.abs(s.a.x-s.b.x)<=0.3?s.a.x:s.a.y);if(!by.has(k))by.set(k,[]);by.get(k).push(i)}
   for(const list of by.values()){
    const ws=list.map(i=>segments[i]).filter(s=>{const n=dist(s.a,s.b);return n>=8&&n<60}).map(s=>Number(s.w)||0).sort((a,b)=>a-b);if(ws.length<4)continue;
    // (the axis's own width: the thinner quarter — a member drawn dash-dot over the axis, Рпф1 of КМ1 л.11 on the row
    //  axes, is as many strokes as the axis)
    const axisW=ws[Math.floor(ws.length/4)];
    const thick=list.filter(i=>{const s=segments[i];return dist(s.a,s.b)>=4&&(Number(s.w)||0)>=Math.max(.6,axisW*1.6)});
    for(const i of thick){const s=segments[i];if(dist(s.a,s.b)>=60||thick.length>=3)namedSegs.delete(i)}
   }}
  const snap=Math.max(6,250/scale);
  let title=group.framed?String(group.framed.title.str).trim():titleFor(titles,bbox);const titleKind=sheetKind(title);
  // A ladder's own plan («Схема расположения элементов пожарной лестницы в осях И/6», a view by two axes).
  const ladderPlan=group.local&&/стремянк|(?:пожарн|внутренн|вертикальн|наружн)\S*\s+лестниц/iu.test(title||"");
  // A point not on a grid line is placed at the nearest dimensioned position.
  // A local view (a porch at 1:50) is drawn exactly: a point snaps only to a position within a few points of it.
  const freeTol=group.local?Math.max(30,scale*3):200;
  const freeX=pt=>{const g=toX(pt),h=snapDim(g,candX,freeTol);return h?{mm:h.mm,dim:true}:{mm:g,dim:false}};
  const freeY=pt=>{const g=toY(pt),h=snapDim(g,candY,freeTol);return h?{mm:h.mm,dim:true}:{mm:g,dim:false}};
  // Ends of a member lying on one grid line between its two neighbouring lines.
  const spanAlong=(target,lx,ly)=>{
   if(lx&&(!ly||lx.d<=ly.d)){
    const below=linesY.filter(l=>l.pt>=target.y).sort((a,b)=>a.pt-b.pt)[0],above=linesY.filter(l=>l.pt<target.y).sort((a,b)=>b.pt-a.pt)[0];
    return below&&above?{x_mm:lx.mm,y_mm:below.mm,x2_mm:lx.mm,y2_mm:above.mm,axis_x:lx.name||nearestName(linesX,target.x),line_pt:{a:{x:lx.pt,y:below.pt},b:{x:lx.pt,y:above.pt}}}:null
   }
   if(ly){
    const left=linesX.filter(l=>l.pt<=target.x).sort((a,b)=>b.pt-a.pt)[0],right=linesX.filter(l=>l.pt>target.x).sort((a,b)=>a.pt-b.pt)[0];
    return left&&right?{x_mm:left.mm,y_mm:ly.mm,x2_mm:right.mm,y2_mm:ly.mm,axis_y:ly.name||nearestName(linesY,target.y),line_pt:{a:{x:left.pt,y:ly.pt},b:{x:right.pt,y:ly.pt}}}:null
   }
   return null
  };
  // Ends of a drawn member: on a grid line when close, otherwise at a dimensioned position.
  const endTol=group.local?freeTol:600;
  // Secondary beams and bracing often meet the middle of a bay that has no dimension of its own.
  const mids=pos=>pos.slice(1).map((v,i)=>(v+pos[i])/2);
  const memberX=[...candX,...mids(xMm)],memberY=[...candY,...mids(yMm)];
  const snapMm=(v,lines2,cand,tol=endTol)=>{
   let best=null;for(const l of lines2){const d=Math.abs(l.mm-v);if(d<=tol&&(!best||d<best.d))best={mm:l.mm,d,named:Boolean(l.name)}}
   // A tick of a dimension chain within 3 pt goes before the sums of other sizes nearer and before a line of another
   // member (КМ1 л.34: Бл2 drawn at 6572 — the chain ticks it at 6500, a sum of sizes at 6550 was taken; 29946 → 29900,
   // not the line of the beam of the other tier at 30050).
   const tk=cand===memberX?tickX:cand===memberY?tickY:null;let bt=null;
   if(tk)for(const m of tk){const d=Math.abs(m-v);if(d<=Math.min(tol,3*scale)&&(!bt||d<bt.d))bt={mm:m,d}}
   if(best&&(best.named||!bt||best.d<=bt.d))return{mm:best.mm,exact:true};
   if(bt)return{mm:bt.mm,exact:true};
   const h=snapDim(v,cand,tol);return h?{mm:h.mm,exact:true}:{mm:Math.round(v/10)*10,exact:false}
  };
  // Across a straight member its line is where it is drawn, give or take its edge: an end may stop short of an axis by
  // a column's width, the member itself is not moved onto an axis a size away (ГПЭС М1.9: «В58» 530 below И).
  const acrossTol=Math.min(endTol,Math.max(150,6*scale));
  // (short: a short member — its ends snap no farther than across a line, 600 mm would fold it upright)
  const memberEnds=(line,short)=>{
   const flat=Math.abs(line.a.y-line.b.y)<1.5,upright=Math.abs(line.a.x-line.b.x)<1.5;
   return[line.a,line.b].map(p=>{
    const x=snapMm(toX(p.x),linesX,memberX,upright||short?acrossTol:endTol),y=snapMm(toY(p.y),linesY,memberY,flat||short?acrossTol:endTol);
    return{x:x.mm,y:y.mm,exact:x.exact&&y.exact}
   })
  };
  // bare: placed from a label without a leader (written on the thing it names: a flight, a landing).
  const placements=[],bases=[],drawn=new Map(),bare=new Set(),tips=new Map();
  // Marks of the index written in a size of their own (three and more on shelves with slanted leaders): a number on a
  // shelf in the height of the sizes is then a size too.
  // The height of a word read from a picture is known to a quarter, of a text item exactly.
  let own=null;
  const sizeOfDims=t=>Math.abs((Number(t.size)||0)-dimSize)<=dimSize*(t.ocr?0.25:0.1);
  const ownSize=()=>own??(own=local.filter(t=>/^\d{1,3}$/.test(String(t.str).trim())&&!sizeOfDims(t)&&Math.abs(Number(t.angle)||0)<5)
   .filter(t=>{const tg=leaderTarget(t,segments,index,axisSegs,lines);return tg.leader&&tg.diagonal&&tg.shelf}).length>=3);
  // Where a label names its member line: the end of its leader, or the label itself when written along the member (a
  // turned label's "leader" is usually a junction of lines).
  const labelOn=(t,target,line)=>{const frame=textFrame(t),angle=Number(t.angle)||0,led=target.leader&&Math.abs(angle)<5;
   return{line,at:led?{x:target.x,y:target.y}:frame.c,half:led?0:frame.w/2,h:frame.h,angle,along:!(led&&target.diagonal)}};
  const nodes=group.local?nodeBoxes(segments,bbox):null;
  // One label may name two marks on one line: «Бкр 1, Р 1» — a crane beam and its rail. Each mark is placed by the
  // same leader and line.
  const MULTI=/^(?:[А-ЯЁA-Z][а-яёА-ЯЁA-Z]{0,2}\s*\d{1,3}(?:[-.]\d{1,2})?\s*,\s*)+[А-ЯЁA-Z][а-яёА-ЯЁA-Z]{0,2}\s*\d{1,3}(?:[-.]\d{1,2})?$/u;
  const split=local.flatMap(t=>MULTI.test(String(t.str||"").trim())&&!usedTexts.has(t)?String(t.str).split(",").map(p=>({...t,str:p.trim()})):[t]);
  // A label with several leaders names a member at the end of each: a copy of the label for each further leader.
  const further=new Map();
  const labels=split.flatMap(t=>{
   const str=String(t.str||"").trim().replace(/\s+/gu,"");
   if(usedTexts.has(t)||Math.abs(Number(t.angle)||0)>=5||!MARK_LABEL.test(core(str))&&!(markIndex&&/^\d{1,3}(?:\.\d{1,2})?$/u.test(str)))return[t];
   const more=leaderTarget(t,segments,index,axisSegs,lines).more||[];
   return[t,...more.map(m=>{const c={...t};further.set(c,m);return c})]
  });
  // A bare number of the index written over the shelf of a level mark (029-2025: «41» over «отм. +3,100», whose leader
  // goes to the post of that level) is no leader label: it names the member it is written along, the shelf left out.
  const levels=local.filter(t=>/^отм\.?\s*[+\-−±]?\s*\d/iu.test(String(t.str||"").trim()));
  const levelShelf=(t,tg)=>{
   if(!markIndex||!tg.leader||!Number.isInteger(tg.segment)||!/^\d{1,3}(?:\.\d{1,2})?$/u.test(String(t.str||"").trim())||Math.abs(Number(t.angle)||0)>=5)return null;
   const b=textBox(t),h=b.y1-b.y0;
   const l=levels.map(textBox).find(c=>c.y0>=b.y1-2&&c.y0<=b.y1+h*1.5&&Math.min(c.x1,b.x1)-Math.max(c.x0,b.x0)>0);if(!l)return null;
   const skip=new Set([...index.near({x:b.cx,y:b.y1+2},Math.max(40,l.x1-l.x0))].filter(i=>{const q=segments[i];
    return Math.abs(q.a.y-q.b.y)<0.6&&q.a.y>=b.y1-3&&q.a.y<=l.y0+3&&Math.min(Math.max(q.a.x,q.b.x),l.x1)-Math.max(Math.min(q.a.x,q.b.x),l.x0)>=(l.x1-l.x0)*0.3}));
   // Its leader leaves an end of that shelf.
   const ld=segments[tg.segment];
   if(![...skip].some(i=>{const q=segments[i];return[q.a,q.b].some(e=>[ld.a,ld.b].some(p=>dist(p,e)<3))}))return null;
   skip.add(tg.segment);
   return skip
  };
  const targetOf=t=>{const tg=leaderTarget(t,segments,index,axisSegs,lines),m=further.get(t);if(m)return{...tg,x:m.x,y:m.y,segment:m.segment};
   const sk=levelShelf(t,tg);if(!sk)return tg;
   // Only when a member line runs along it (029-2025: «100» over «отм. +2,840» in open space names the landing at the
   // level's leader).
   const b=textBox(t),on={x:b.cx,y:b.y1+6,leader:false,rail:true,skip:sk},line=memberLine(t,on,segments,lines,new Set([...namedSegs,...sk]));
   return line&&dist(line.a,line.b)>=Math.max(24,(b.x1-b.x0)*2.5)?on:tg};
  // Marks of slanted braces: two and more of their labels, and at least half of them, stand nearer a slanted line than
  // any member line along them (ГПЭС М1.3: «К56» upright in a narrow bay between its diagonal and a rafter a little
  // farther; «К40» by the same diagonal is nearer its rafter and stays a rafter).
  const slantMarks=new Set();{
   const n=new Map(),all=new Map(),key=t=>String(t.str||"").trim().replace(/\s+/gu,"");
   for(const t of labels){
    if(!MARK_LABEL.test(core(key(t))))continue;
    all.set(key(t),(all.get(key(t))||0)+1);
    const sn=slantedNear(t,segments,lines,namedSegs);if(!sn.length)continue;
    const par=parallelNear(t,segments,lines,namedSegs);if(par!==null&&par<=sn[0].off)continue;
    n.set(key(t),(n.get(key(t))||0)+1)
   }
   for(const [k,c] of n)if(c>=2&&c*2>=all.get(k))slantMarks.add(k)
  }
  // Parts of the columns of a КМД set in tiers on its mounting scheme (053-2026 КМД М1.1 «Монтажная схема "П"»: «1-1»
  // over «1-2» over «1-3» on shelves, one leader to the column at 05/Б; the engineer, 28.11.2026, «Привязка по МС»): the
  // place of each shipping mark П1-1, П1-2, П1-3 — the axes its leader ends at. No members of the scheme (the КМ ones are
  // placed): the places of the assembly sheets of those marks (src/ai-montage-plan.js kmdByPlace).
  const parts=[];if(partIndex){
   const TIER=/^(\d{1,3})-(\d{1,2})$/u,key=t=>String(t.str||"").trim().replace(/\s+/gu,"");
   const boxes=local.filter(t=>!usedTexts.has(t)&&Math.abs(Number(t.angle)||0)<5&&TIER.test(key(t))).map(t=>({t,b:textBox(t),s:key(t),h:Math.max(1,Number(t.size)||2)}));
   // (a stack: one over another, starting within one and a half heights, the next line within 2.6 heights)
   const seen=new Set(),stacks=[];
   for(const o of boxes){if(seen.has(o))continue;const st=[o];seen.add(o);
    for(let grown=true;grown;){grown=false;for(const q of boxes){if(seen.has(q))continue;
     if(st.some(p=>Math.abs(p.b.x0-q.b.x0)<=p.h*1.6&&Math.abs(p.b.y1-q.b.y1)<=p.h*2.6)){st.push(q);seen.add(q);grown=true}}}
    stacks.push(st)}
   const named=(ls,v)=>ls.filter(l=>l.name).sort((a,b)=>Math.abs(a.pt-v)-Math.abs(b.pt-v))[0],reach=Math.max(snap,1500/scale);
   for(const st of stacks){
    // (the leader leaves the shelf of one of the stack and ends at the column; the strokes between the lines of the stack
    // end at the stack itself: the end farthest from the stack, near a line of the grid both ways)
    const cx=st.reduce((a,o)=>a+o.b.cx,0)/st.length,cy=st.reduce((a,o)=>a+o.b.cy,0)/st.length;
    // (an axis first — not the edge of the sheet's sizes 500 off it —, a line of the sizes near, an axis within 1.5 m)
    const pick=(ls,v)=>nearestLine(ls.filter(l=>l.name),v,snap)||nearestLine(ls,v,snap)||nearestLine(ls.filter(l=>l.name),v,reach);
    let tg=null,lx=null,ly=null;
    for(const g of st.map(o=>targetOf(o.t)).filter(g=>g.leader).sort((a,b)=>Math.hypot(b.x-cx,b.y-cy)-Math.hypot(a.x-cx,a.y-cy))){
     const X=pick(linesX,g.x),Y=pick(linesY,g.y);if(X&&Y){tg=g;lx=X;ly=Y;break}}
    if(!tg)continue;
    const ax=named(linesX,lx.pt),ay=named(linesY,ly.pt);if(!ax||!ay)continue;
    for(const o of st){usedTexts.add(o.t);
     parts.push({mark:partIndex+o.s,tier:Number(TIER.exec(o.s)[2]),x_mm:lx.mm,y_mm:ly.mm,axis_x:ax.name,axis_y:ay.name,dx_mm:lx.mm-ax.mm,dy_mm:ly.mm-ay.mm,at_mm:[Math.round(toX(tg.x)),Math.round(toY(tg.y))],page,
      sheet_point_pt:{x:Math.round(tg.x*10)/10,y:Math.round(tg.y*10)/10}})}
   }
  }
  const letterCount=new Map();for(const t of labels){const k=String(t.str||"").trim();if(/^[а-я]$/u.test(k)&&!usedTexts.has(t))letterCount.set(k,(letterCount.get(k)||0)+1)}
  for(const t of labels){
   // "К 1" is written with a space on some sheets.
   let mark=hyName(String(t.str||"").trim().replace(/^([А-ЯЁA-Z]{1,3}|[А-ЯЁA-Z][а-яё]{1,2})\s+(\d)/u,"$1$2")),byIndex=false;
   // A bare number is a mark of the index of the notes when it stands on a shelf with a slanted leader (a dimension
   // stands on its dimension line, a level on its sign).
   // So is one whose leader ends at a post drawn as a small square, written larger or smaller than the sizes (their
   // extension lines end at posts too).
   let postAt=null;
   if(markIndex&&/^\d{1,3}(?:\.\d{1,2})?$/u.test(mark)&&!usedTexts.has(t)&&Math.abs(Number(t.angle)||0)<5){const tg=targetOf(t);
    postAt=tg.leader&&!(tg.diagonal&&tg.shelf)&&!sizeOfDims(t)?columnSymbol(tg,segments,index):null;
    // A number written over its member line, larger or smaller than the sizes (029-2025: «50» over its beam), is one too.
    if(tg.leader&&tg.diagonal&&tg.shelf&&!(ownSize()&&sizeOfDims(t))||postAt||tg.rail&&!sizeOfDims(t)){mark=markIndex+mark;byIndex=true}}
   // A bare number by a slanted brace whose mark with a letter is one of the slanted braces of this sheet (only one such):
   // the letter was dropped (ГПЭС М1.3: «56» by four diagonals of the bracing marked «К56» elsewhere).
   const lettered=!byIndex&&/^\d{1,3}$/u.test(mark)&&!usedTexts.has(t)?[...slantMarks].filter(k=>MARK_LABEL.exec(k)?.[2]===mark&&!/[-.а-я]$/u.test(k)):[];
   if(lettered.length===1){
    const sn=slantedNear(t,segments,lines,namedSegs),par=sn.length?parallelNear(t,segments,lines,namedSegs):null;
    if(sn.length&&(par===null||par>sn[0].off))mark=lettered[0]}
   // A column base («Бк 4») is not a member: its leader points at the base symbol, which stands at a column. Its place
   // goes with the scheme (from the nearest named axes), for the base details of that column.
   if(BASE_LABEL.test(mark)&&!usedTexts.has(t)){
    const box=textBox(t);
    if(box.cx<bbox.x0-40||box.cx>bbox.x1+40||box.cy<bbox.y0-40||box.cy>bbox.y1+40)continue;
    const target=targetOf(t);if(!target.leader)continue;
    const reach=Math.max(snap,800/scale),lx=nearestLine(linesX,target.x,reach),ly=nearestLine(linesY,target.y,reach);
    const fx=lx?lx.mm:freeX(target.x).mm,fy=ly?ly.mm:freeY(target.y).mm;
    const named=(lines2,v)=>lines2.filter(l=>l.name).sort((a,b)=>Math.abs(a.pt-v)-Math.abs(b.pt-v))[0];
    const ax=named(linesX,target.x),ay=named(linesY,target.y);if(!ax||!ay)continue;
    // (the plate of the base as drawn round its column on the plan — the outermost closed rectangle round the point, up to
    //  2 m: КМ1 л.4 ИР-71535, «540» from the axis to the edge of the plate 1080 of Бк1, «335» of Бк3 — its sizes tie there)
    const plate=(()=>{const cx=lx?lx.pt:target.x,cy=ly?ly.pt:target.y,R=2000/Math.max(1,scale),hz=[],vt=[];
     for(const q of segments){const dx=Math.abs(q.a.x-q.b.x),dy=Math.abs(q.a.y-q.b.y);
      if(dy<.3&&dx>2&&Math.abs(q.a.y-cy)<=R&&Math.min(q.a.x,q.b.x)<=cx&&Math.max(q.a.x,q.b.x)>=cx)hz.push({y:q.a.y,x0:Math.min(q.a.x,q.b.x),x1:Math.max(q.a.x,q.b.x)});
      else if(dx<.3&&dy>2&&Math.abs(q.a.x-cx)<=R)vt.push({x:q.a.x,y0:Math.min(q.a.y,q.b.y),y1:Math.max(q.a.y,q.b.y)})}
     let best=null;for(const t of hz.filter(h=>h.y<cy))for(const u of hz.filter(h=>h.y>cy)){if(Math.abs(t.x0-u.x0)>1||Math.abs(t.x1-u.x1)>1||t.x1-t.x0>2*R||u.y-t.y>2*R)continue;
      const side=x=>vt.some(v=>Math.abs(v.x-x)<=1&&v.y0<=t.y+1&&v.y1>=u.y-1);if(!side(t.x0)||!side(t.x1))continue;
      const area=(t.x1-t.x0)*(u.y-t.y);if(!best||area>best.area)best={area,x0:Math.min(t.x0,u.x0),x1:Math.max(t.x1,u.x1),y0:t.y,y1:u.y}}
     if(!best||best.x1-best.x0<3||best.y1-best.y0<3)return null;
     return{x0_mm:toX(best.x0),x1_mm:toX(best.x1),y0_mm:toY(best.y1),y1_mm:toY(best.y0)}})();
    bases.push({mark,x_mm:fx,y_mm:fy,axis_x:ax.name,axis_y:ay.name,dx_mm:fx-ax.mm,dy_mm:fy-ay.mm,page,...(plate?{plate_mm:plate}:{}),
     sheet_point_pt:{x:Math.round(target.x*10)/10,y:Math.round(target.y*10)/10}});
    continue
   }
   // A lone lowercase letter («а») repeated on the plan is the mark of short members given by the scheme's table
   // (КМ1 л.11 ИР-71535: short struts «а» at the trusses by rows Л and Б): placed by their line, up to 3,5 m long.
   const letter=/^[а-я]$/u.test(mark)&&(letterCount.get(mark)||0)>=5;
   if(usedTexts.has(t)||!MARK_LABEL.test(core(mark))&&!letter||!letter&&notMark(core(mark),aMarks))continue;
   const box=textBox(t);
   if(box.cx<bbox.x0-40||box.cx>bbox.x1+40||box.cy<bbox.y0-40||box.cy>bbox.y1+40)continue;
   let target=targetOf(t);
   const under=nameUnder(t,local);
   let ruledKind=markKind(core(mark),kinds);
   // «Ф» is a truss in ГОСТ 26047, a post on many КМД sets and on some the index of every mark (Ф1…Ф145 of 355-10:
   // columns, beams, struts, bracing alike). On a scheme of beams or bracing its letter tells nothing: the marks there
   // are members, placed by their lines.
   if(ruledKind==="column"&&kinds===DEFAULT_KINDS&&markCode(core(mark))?.loose&&(titleKind==="beam"||titleKind==="brace"))ruledKind="beam";
   // The index the notes give every mark («ФП» of 355-10 internal structures, «Т» of 355-11) is the project's own: its
   // letters are not a kind of ГОСТ 26047 (ФП is no truss there). The scheme's title decides, else the drawing.
   const indexed=Boolean(markIndex)&&kinds===DEFAULT_KINDS&&mark.startsWith(markIndex)&&/^\d/u.test(mark.slice(markIndex.length));
   if(indexed)ruledKind=titleKind==="beam"||titleKind==="brace"?"beam":titleKind==="column"?"column":null;
   // The leader of a column mark points at its section symbol, often drawn on a beam line: it stays a column.
   // Only a slanted leader from a level label: line junctions next to a label look like a symbol too.
   // So does the leader of a mark whose letters tell no kind to a post drawn as a small square (ГПЭС АБК: «В152» at a
   // post of a partition, its square on the dashed outline of the partition).
   // (the frame of a bracket is divided across by its members: the smallest box at the leader is one cell of it; the
   //  frame runs on as far as both its sides do — the longest common run of the two side lines through the cell)
   const frameBox=o=>{if(!o)return null;const run=(vert,c,a,b)=>{const segs=segments.filter(q=>vert?Math.abs(q.a.x-c)<1.2&&Math.abs(q.b.x-c)<1.2:Math.abs(q.a.y-c)<1.2&&Math.abs(q.b.y-c)<1.2)
      .map(q=>vert?[Math.min(q.a.y,q.b.y),Math.max(q.a.y,q.b.y)]:[Math.min(q.a.x,q.b.x),Math.max(q.a.x,q.b.x)]).sort((p,q)=>p[0]-q[0]);
     let lo=a,hi=b,grown=true;while(grown){grown=false;for(const [p,q] of segs){if(p<=hi+1.5&&q>hi){hi=q;grown=true}if(q>=lo-1.5&&p<lo){lo=p;grown=true}}}return[lo,hi]};
    const [v0,v1]=run(true,o.x0,o.y0,o.y1),[u0,u1]=run(true,o.x1,o.y0,o.y1),[h0,h1]=run(false,o.y0,o.x0,o.x1),[g0,g1]=run(false,o.y1,o.x0,o.x1);
    const ys=[Math.max(v0,u0),Math.min(v1,u1)],xs=[Math.max(h0,g0),Math.min(h1,g1)];
    return ys[1]-ys[0]-(o.y1-o.y0)>=xs[1]-xs[0]-(o.x1-o.x0)?{x0:o.x0,x1:o.x1,y0:ys[0],y1:ys[1]}:{x0:xs[0],x1:xs[1],y0:o.y0,y1:o.y1}};
   // A bracket of a duct (КМ1 л.35 «Кр 1, Кр 2, Кр 3», «Кр 4, Кр 5») drawn on the plan as the box of its frame round the
   // shaft, the leader ending at a corner or a side of the box: the bracket is the middle line of the box along its
   // longer side, full length (the console from the wall out past the shaft), its place the nearest written size
   // within half the box (the chain «1150», «850», «2360» to the axis of the shaft), not the side the leader touches.
   // («Кр» on a scheme of the fastening of ducts or of brackets only: a porch «Кр 4» or a stringer «Кр1» has its own box.)
   if(target.leader&&/^Кр[вк]?\d/u.test(mark)&&/воздуховод|кронштейн/iu.test(title||"")&&!indexed){const o=frameBox(outlineOf(segments,target,60,b=>Math.min(b.x1-b.x0,b.y1-b.y0)*scale>=300)[0]);
    const w=o&&(o.x1-o.x0)*scale,h=o&&(o.y1-o.y0)*scale;
    if(o&&Math.min(w,h)>=300&&Math.max(w,h)<=4000&&Math.max(w,h)>=Math.min(w,h)*1.15){const vert=h>w,cx=(o.x0+o.x1)/2,cy=(o.y0+o.y1)/2;
     const mid=vert?(()=>{const g=toX(cx),hit=snapDim(g,candX,w/2);return hit?hit.mm:g})():(()=>{const g=toY(cy),hit=snapDim(g,candY,h/2);return hit?hit.mm:g})();
     const a0=vert?toY(o.y1):toX(o.x0),a1=vert?toY(o.y0):toX(o.x1);
     placements.push({mark,...(under?{name:under}:{}),geometry_type:"beam",kind_label:KIND_NAMES.beam,box_mm:Math.round(Math.min(w,h)/10)*10,
      sheet_point_pt:{x:Math.round(textFrame(t).c.x*10)/10,y:Math.round(textFrame(t).c.y*10)/10},page,
      ...(vert?{x_mm:mid,y_mm:a0,x2_mm:mid,y2_mm:a1}:{x_mm:a0,y_mm:mid,x2_mm:a1,y2_mm:mid}),
      axis_x:nearestName(linesX,cx),axis_y:nearestName(linesY,cy),confidence:"medium",
      notes:["Кронштейн по контуру рамки у шахты: середина рамки, место по размеру цепочки"]});
     tips.set(placements[placements.length-1],{x:target.x,y:target.y});continue}
   }
   let symbol=postAt&&ruledKind!=="beam"?postAt:target.leader&&target.diagonal&&Math.abs(Number(t.angle)||0)<5&&(ruledKind==="column"||!ruledKind)&&columnSymbol(target,segments,index,ruledKind||indexed?false:"closed");
   // A slanted leader beside a straight stroke from the label (an extension line of a size) ending at such a square.
   if(!symbol&&!postAt&&target.slant&&Math.abs(Number(t.angle)||0)<5&&(ruledKind==="column"||!ruledKind&&!indexed)){const at=columnSymbol(target.slant,segments,index,ruledKind?false:"closed");
    if(at){symbol=at;target={...target,...target.slant,diagonal:true}}}
   // On a ladder's own plan its mark (letters of no kind: «В124») is the whole ladder, standing upright in the outline
   // its leader touches; its height comes from its section.
   let ladder=null;
   if(!symbol&&ladderPlan&&!ruledKind&&!indexed&&target.leader){const o=outlineOf(segments,target,60)[0];
    ladder=o?{x:(o.x0+o.x1)/2,y:(o.y0+o.y1)/2,w:Math.min(o.x1-o.x0,o.y1-o.y0)}:{x:target.x,y:target.y,w:0};symbol={x:ladder.x,y:ladder.y}}
   if(symbol&&!ruledKind)ruledKind="column";
   if(symbol)target={...target,...symbol};
   // Beams, purlins and bracing on a plan are drawn lines: the ends come from the drawing itself.
   if(!symbol&&(titleKind!=="column"||ruledKind==="beam"||ruledKind==="brace")){
    let line=memberLine(t,target,segments,lines,target.skip?new Set([...namedSegs,...target.skip]):namedSegs,slantMarks.has(mark));
    // On a local view the frame line runs on past the posts and into the extension lines: the member is between the
    // outermost node symbols on it.
    if(line&&nodes)line=clipToNodes(line,nodes);
    // A framed view: nothing of it lies outside its overall dimensions (the lines run on into the dimension chains).
    if(line&&group.framed){const c=(v,a,b)=>Math.max(Math.min(a,b)-1,Math.min(Math.max(a,b)+1,v));const x0=vAxes[0].pos,x1=vAxes[vAxes.length-1].pos,y0=hAxes[hAxes.length-1].pos,y1=hAxes[0].pos;
     line={...line,a:{x:c(line.a.x,x0,x1),y:c(line.a.y,y0,y1)},b:{x:c(line.b.x,x0,x1),y:c(line.b.y,y0,y1)}}}
    const ends=line&&memberEnds(line,letter);
    if(letter&&(!target.leader||!line||!ends||Math.hypot(ends[1].x-ends[0].x,ends[1].y-ends[0].y)>3500))continue;
    if(ends&&Math.hypot(ends[1].x-ends[0].x,ends[1].y-ends[0].y)>=300){
     const straight=Math.abs(line.a.x-line.b.x)<1.5||Math.abs(line.a.y-line.b.y)<1.5;
     const geometry=ruledKind==="brace"||!straight?"brace":"beam",frame=textFrame(t),mid=frame.c;
     const placed={mark,...(under?{name:under}:{}),...(byIndex?{by_index:markIndex}:{}),...(indexed?{mark_index:markIndex}:{}),geometry_type:geometry,kind_label:KIND_NAMES[geometry],
      sheet_point_pt:{x:Math.round(mid.x*10)/10,y:Math.round(mid.y*10)/10},page,
      x_mm:ends[0].x,y_mm:ends[0].y,x2_mm:ends[1].x,y2_mm:ends[1].y,
      axis_x:nearestName(linesX,(line.a.x+line.b.x)/2),axis_y:nearestName(linesY,(line.a.y+line.b.y)/2),
      confidence:ends.every(e=>e.exact)?"medium":"low",
      notes:["Концы по линии элемента на схеме"+(ends.every(e=>e.exact)?"":" — часть концов не на оси, проверьте")]};
     placements.push(placed);drawn.set(placed,labelOn(t,target,line));if(!target.leader)bare.add(placed);else tips.set(placed,{x:target.x,y:target.y});
     continue
    }
   }
   if(letter)continue;
   // A frame column mark written beside its column without a leader: the nearest crossing of grid lines (within
   // about two text heights of the label), not the label itself. Wind posts stand between axes and are left alone.
   if(!target.leader&&!symbol&&ruledKind==="column"&&markCode(core(mark))?.group==="columns"&&titleKind!=="beam"){
    const c=textBox(t),reach=Math.max(30,t.size*4);let best=null;
    for(const x of linesX.filter(l=>l.name))for(const y of linesY.filter(l=>l.name)){
     const d=Math.hypot(x.pt-c.cx,y.pt-c.cy);if(d<=reach&&(!best||d<best.d))best={d,x:x.pt,y:y.pt}
    }
    if(best)target={...target,x:best.x,y:best.y,near:true}
   }
   let lx=nearestLine(linesX,target.x,snap),ly=nearestLine(linesY,target.y,snap);
   // A member label turned along a grid line it stands beside (a beam drawn on an axis, its label written along it):
   // the member lies on that line.
   if(ruledKind!=="column"&&!lx&&!ly){const a=Math.abs(Number(t.angle)||0),c=textFrame(t).c,reach=(Number(t.size)||8)*1.7;
    if(Math.abs(a-90)<5)lx=nearestLine(linesX,c.x,reach);else if(a<5)ly=nearestLine(linesY,c.y,reach)}
   // A frame column whose leader ends short of its symbol (the label stands just past the row, by an outer axis
   // А or М drawn 500 off): the named grid crossing next to it, not the outer line or a dimension tick.
   if((!lx||!ly||!lx.name||!ly.name)&&!symbol&&ruledKind==="column"&&markCode(core(mark))?.group==="columns"&&titleKind!=="beam"){
    const reach=Math.max(30,t.size*4);let best=null;
    for(const x of linesX.filter(l=>l.name))for(const y of linesY.filter(l=>l.name)){
     const d=Math.hypot(x.pt-target.x,y.pt-target.y);if(d<=reach&&(!best||d<best.d))best={d,x,y}
    }
    // A side tied by its own dimension (К1 drawn 1050 off axis 03) keeps that dimension: only a side resting on an
    // unnamed line or on nothing measured is moved to the crossing.
    if(best){if(lx||!freeX(target.x).dim)lx=best.x;if(ly||!freeY(target.y).dim)ly=best.y}
   }
   // A column symbol drawn centred on a named axis (both flanges of a branch pair at equal distances from it), with
   // the leader ending at its outer edge: the column is on that axis, whatever dimension happens to fit the edge.
   if(ruledKind==="column"&&markCode(core(mark))?.group==="columns"&&titleKind!=="beam"){
    // Offsets from the line of the strokes of the symbol around the leader's end: strokes along the line by their
    // position, strokes across it by their ends (an I drawn across a lettered axis: its flanges end at equal distances).
    const reach=Math.max(snap,14),box=q=>Math.max(q.a.x,q.b.x)>target.x-reach&&Math.min(q.a.x,q.b.x)<target.x+reach&&Math.max(q.a.y,q.b.y)>target.y-reach&&Math.min(q.a.y,q.b.y)<target.y+reach;
    const strokes=segments.filter(q=>box(q)&&Math.hypot(q.a.x-q.b.x,q.a.y-q.b.y)<=2.5*reach&&(Math.abs(q.a.x-q.b.x)<=0.3||Math.abs(q.a.y-q.b.y)<=0.3));
    const offsets=(pos,vertical)=>strokes.flatMap(q=>{const along=vertical?Math.abs(q.a.x-q.b.x)<=0.3:Math.abs(q.a.y-q.b.y)<=0.3;
     return along?[(vertical?q.a.x:q.a.y)-pos]:[(vertical?q.a.x:q.a.y)-pos,(vertical?q.b.x:q.b.y)-pos]}).filter(o=>Math.abs(o)>1&&Math.abs(o)<=reach);
    const centred=(lines,v,vertical)=>lines.filter(l=>l.name&&Math.abs(l.pt-v)<=reach).find(l=>{
     const offs=offsets(l.pt,vertical);
     return offs.some(o=>offs.some(r=>Math.abs(o+r)<0.8))&&Math.max(...offs.map(Math.abs))>=Math.abs(v-l.pt)-3
    });
    // The column is where its I symbol is (the middle of its web), not at the flange tip the leader ends on; the
    // nearest dimensioned position is taken from there (К4 drawn 1000 off axis О8, К6 170 off О3). A branch of a
    // two-branch column centred on an axis is not the column: the axis is.
    const I=iSymbol(target,segments.filter(q=>Math.max(q.a.x,q.b.x)>target.x-30&&Math.min(q.a.x,q.b.x)<target.x+30&&Math.max(q.a.y,q.b.y)>target.y-30&&Math.min(q.a.y,q.b.y)<target.y+30&&(Math.abs(q.a.x-q.b.x)<=0.3||Math.abs(q.a.y-q.b.y)<=0.3)));
    const cx=centred(linesX,target.x,true),cy=centred(linesY,target.y,false);
    const nx=I&&nearestLine(linesX,I.x,2),ny=I&&nearestLine(linesY,I.y,2);
    if(!lx?.name){if(I&&!(cx&&Math.abs(I.x-cx.pt)>10)){lx=nx?.name?nx:null;target={...target,x:I.x}}else if(cx)lx=cx}
    if(!ly?.name){if(I&&!(cy&&Math.abs(I.y-cy.pt)>10)){ly=ny?.name?ny:null;target={...target,y:I.y}}else if(cy)ly=cy}
   }
   const notes=[];
   if(!target.leader)notes.push(target.near?"Без выноски — у ближайшего пересечения осей":"Выноска не найдена — положение по надписи");
   const ruled=ruledKind;
   let geometry=ruled;
   if(!ruled||ruled==="brace"){
    // Unknown or ambiguous prefix: decide by the sheet and the element position.
    geometry=lx&&ly&&titleKind!=="beam"?"column":ruled||titleKind||"column";
    notes.push("Тип элемента определён по листу и положению — проверьте")
   }
   // A bare number read as a mark by the index (a small dimension on a shelf looks the same): the plan checks it
   // against the marks of the assembly sheets.
   const base={mark,...(under?{name:under}:{}),...(byIndex?{by_index:markIndex}:{}),...(indexed?{mark_index:markIndex}:{}),geometry_type:geometry,kind_label:KIND_NAMES[geometry],
    sheet_point_pt:{x:Math.round(target.x*10)/10,y:Math.round(target.y*10)/10},page};
   if(geometry==="column"){
    const fx=lx?{mm:lx.mm,dim:true}:freeX(target.x),fy=ly?{mm:ly.mm,dim:true}:freeY(target.y);
    if(!lx||!ly)notes.push(fx.dim&&fy.dim?"Не на оси — привязано к ближайшему размеру":"Не на оси — координата по геометрии листа");
    const confidence=ladder||!target.leader||!fx.dim||!fy.dim?"low":lx&&ly&&ruled==="column"?"high":"medium";
    if(ladder)Object.assign(base,{fitting_type:"ladder",...(ladder.w*scale>=400?{diameter_mm:Math.round(ladder.w*scale/10)*10}:{})}),notes.unshift("Стремянка по своей схеме: стоит вертикально в контуре, на который указывает выноска; высота — по разрезу");
    // Kept for the AI step, which may decide the sheet shows beams, not posts.
    const line=lx&&ly?null:spanAlong(target,lx,ly);
    placements.push({...base,x_mm:fx.mm,y_mm:fy.mm,axis_x:lx?.name||nearestName(linesX,target.x),axis_y:ly?.name||nearestName(linesY,target.y),
     confidence,notes,...(line?{line:{x_mm:line.x_mm,y_mm:line.y_mm,x2_mm:line.x2_mm,y2_mm:line.y2_mm}}:{})});
    if(!target.leader)bare.add(placements[placements.length-1]);
    continue
   }
   // Linear members lie on one grid line between two neighbouring lines.
   const span=spanAlong(target,lx,ly);
   if(!span){
    notes.push(lx||ly?"Не найдены соседние оси для концов элемента":"Линейный элемент не привязан к оси — требуется ручная проверка");
    placements.push({...base,x_mm:toX(target.x),y_mm:toY(target.y),x2_mm:toX(target.x),y2_mm:toY(target.y),confidence:"low",notes});
    continue
   }
   const spanned={...base,...span,confidence:target.leader&&ruled?"medium":"low",notes};delete spanned.line_pt;
   placements.push(spanned);if(target.leader)tips.set(spanned,{x:target.x,y:target.y});
   drawn.set(spanned,labelOn(t,target,span.line_pt))
  }
  // Several labels along one member line or one span (struts in a row, crane beams bay after bay drawn as one continuous
  // line, two beams on one axis between two rows): each names the piece of it between the named grid lines on either
  // side; a label the grid line runs through, the two bays around that line. Labels written along a line with no named
  // grid line inside part it half-way between them (the joint is not on the plan: to be checked). A line with all its
  // labels in one bay stays whole.
  const lineOf=d=>{const l=d.line,flat=Math.abs(l.a.y-l.b.y)<1.5;if(!flat&&Math.abs(l.a.x-l.b.x)>=1.5)return null;
   const c=flat?"x":"y",lo=Math.min(l.a[c],l.b[c]),hi=Math.max(l.a[c],l.b[c]);
   // A line drawn a little past an axis (to the face of the steel) is not cut there.
   const end=Math.max(2,600/scale);
   return{l,flat,c,lo,hi,cuts:[lo,...(flat?linesX:linesY).filter(g=>g.name&&g.pt>lo+end&&g.pt<hi-end).map(g=>g.pt).sort((a,b)=>a-b),hi]}};
  const bayOf=(d,{c,cuts})=>{const s=d.at[c];let k=cuts.findIndex((v,i)=>i<cuts.length-1&&s<=cuts[i+1]);if(k<0)k=cuts.length-2;
   let a=k,b=k+1;if(a>0&&s-cuts[a]<d.half)a--;else if(b<cuts.length-1&&cuts[b]-s<d.half)b++;return[cuts[a],cuts[b]]};
  // Written along the line: turned as the line runs, and not a label with a slanted leader.
  const along=(d,flat)=>{const a=Math.abs(d.angle)%180;return d.along&&(flat?Math.min(a,180-a)<5:Math.abs(a-90)<5)};
  const cutTo=(p,L,[a,b],halfway)=>{
   const ends=memberEnds(L.flat?{a:{x:a,y:L.l.a.y},b:{x:b,y:L.l.a.y}}:{a:{x:L.l.a.x,y:a},b:{x:L.l.a.x,y:b}});
   Object.assign(p,{x_mm:ends[0].x,y_mm:ends[0].y,x2_mm:ends[1].x,y2_mm:ends[1].y,confidence:!halfway&&ends.every(e=>e.exact)?"medium":"low",
    ...(L.flat?{axis_x:nearestName(linesX,(a+b)/2)}:{axis_y:nearestName(linesY,(a+b)/2)}),
    notes:[halfway?"Несколько марок на одной линии без оси между ними — граница посередине между надписями, проверьте":
     "Линия общая с соседними марками — участок между осями у надписи"+(ends.every(e=>e.exact)?"":", часть концов не на оси, проверьте")]});
   drawn.get(p).cut=true
  };
  // Members across a line: pairs of lines across it (a truss drawn by both edges, 2…12 pt apart) — their middles.
  const crossPairs=(L,from,to)=>{const c=L.c,o=L.flat?"y":"x",at=L.l.a[o],cross=[];
   for(const q of segments){if(Math.abs(q.a[c]-q.b[c])>.3)continue;const v=q.a[c];if(v<=from||v>=to)continue;
    const q0=Math.min(q.a[o],q.b[o]),q1=Math.max(q.a[o],q.b[o]);if(q0>at+3||q1<at-3)continue;cross.push({v,q0,q1})}
   const pairs=[];cross.sort((a,b)=>a.v-b.v);
   for(let i=0;i<cross.length;i++)for(let j=i+1;j<cross.length&&cross[j].v-cross[i].v<=12;j++){const a=cross[i],b=cross[j];
    if(b.v-a.v>=2&&Math.abs(a.q0-b.q0)<3&&Math.abs(a.q1-b.q1)<3){const m=(a.v+b.v)/2;if(!pairs.some(x=>Math.abs(x-m)<4))pairs.push(m)}}
   return pairs};
  const rows=new Map();
  for(const [p,d] of drawn){if(!lineOf(d))continue;const k=[d.line.a.x,d.line.a.y,d.line.b.x,d.line.b.y].map(Math.round).join();(rows.get(k)||rows.set(k,[]).get(k)).push(p)}
  for(const list of rows.values()){
   if(list.length<2)continue;
   const L=lineOf(drawn.get(list[0])),{c,lo,hi}=L;
   let pieces,halfway=false;
   if(L.cuts.length>2){pieces=list.map(p=>bayOf(drawn.get(p),L));
   // Two labels in one bay between named axes, the line crossing members off the named axes
   // (КМ1 л.13: the purlins П1 from truss to truss every 5000, the axes О4/1, О4/2 11 050 apart): cut at those members.
   if(pieces&&new Set(pieces.map(String)).size<pieces.length){const end=Math.max(2,600/scale);
    // The members it crosses: a pair of lines across it (a truss drawn by both edges, 2…12 pt apart), the joint between
    // them.
    const pairs=crossPairs(L,lo+end,hi-end);
    const tries=[pairs];
    for(const t of tries){if(t.length<2)continue;const all={...L,cuts:[lo,...t.sort((a,b)=>a-b),hi]};
     const finer=list.map(p=>bayOf(drawn.get(p),all));if(new Set(finer.map(String)).size>new Set(pieces.map(String)).size){pieces=finer;break}}}}
   else{
    const written=list.filter(p=>along(drawn.get(p),L.flat)).sort((p,q)=>drawn.get(p).at[c]-drawn.get(q).at[c]),gap=Math.max(0,...written.map(p=>drawn.get(p).h))*3;
    const stops=[];for(let i=1;i<written.length;i++){const u=drawn.get(written[i-1]).at[c],v=drawn.get(written[i]).at[c];if(v-u>gap)stops.push((u+v)/2)}
    if(!stops.length)continue;
    const bounds=[lo,...stops,hi];halfway=true;
    pieces=list.map(p=>{const d=drawn.get(p);if(!along(d,L.flat))return[lo,hi];const k=Math.max(0,bounds.findIndex((v,i)=>i<bounds.length-1&&d.at[c]<=bounds[i+1]));return[bounds[k],bounds[Math.min(k+1,bounds.length-1)]]})
   }
   if(new Set(pieces.map(String)).size<2)continue;
   list.forEach((p,i)=>{if(pieces[i][0]!==lo||pieces[i][1]!==hi)cutTo(p,L,pieces[i],halfway)})
  }
  // A mark found a bay long elsewhere on the scheme is as long here: a label alone on a line through several bays names
  // the bay it stands in.
  const shortest=new Map();
  // (a label with no leader and no line of its own, its piece by the grid lines next to it, is not a measure: one «П1» beside the purlins of
  //  КМ2 л.7 ИР-71535 between the axis К/1 and the truss cut all of them from truss to truss down to that piece)
  for(const p of placements){if(drawn.has(p)&&!tips.has(p)&&!bare.has(p)&&!drawn.get(p).cut)continue;const n=Math.hypot((p.x2_mm??p.x_mm)-p.x_mm,(p.y2_mm??p.y_mm)-p.y_mm);if(n>0&&!(shortest.get(p.mark)<=n))shortest.set(p.mark,n)}
  for(const [p,d] of drawn){
   const L=!d.cut&&lineOf(d);if(!L||L.cuts.length<3)continue;
   if(!(shortest.get(p.mark)<Math.hypot(p.x2_mm-p.x_mm,p.y2_mm-p.y_mm)*0.6))continue;
   // (a line drawn from member to member, broken at each — the struts Рпф1 of КМ1 л.11 between the trusses, a gap of 24 pt
   //  through each truss — is its own bay whatever axis it passes)
   {const pr=crossPairs(L,L.lo-16,L.hi+16);if(pr.some(m=>Math.abs(m-L.lo)<=16)&&pr.some(m=>Math.abs(m-L.hi)<=16)&&!pr.some(m=>m>L.lo+16&&m<L.hi-16))continue}
   cutTo(p,L,bayOf(d,L),false)
  }
  // A lattice drawn on the line of its mark (КМ1 л.9: the brake trusses between Бкр1 and Тб1 — one «Сгк1» on the thin
  // line along the row, the diagonals zigzag across it bay after bay, unlabelled): a bracing mark placed by a straight
  // line is each of the slanted strokes crossing that line at their middle part, of one length (±12 %), in turn up and
  // down, an even step apart, run on from the label's piece while the step holds. The strokes no other label took.
  const taken=[...drawn.values()].map(d=>d.line).filter(Boolean);
  const takenBy=q=>taken.some(l=>{const n=dist(l.a,l.b);if(n<1)return false;const u={x:(l.b.x-l.a.x)/n,y:(l.b.y-l.a.y)/n},m={x:(q.a.x+q.b.x)/2-l.a.x,y:(q.a.y+q.b.y)/2-l.a.y},t=m.x*u.x+m.y*u.y;
   return t>-2&&t<n+2&&Math.abs(cross(u,m))<1.5&&Math.abs(cross(u,{x:(q.b.x-q.a.x)/dist(q.a,q.b),y:(q.b.y-q.a.y)/dist(q.a,q.b)}))<.05});
  const latticeOn=(flat,at,lo,hi)=>{
   const c=flat?"x":"y",o=flat?"y":"x";
   // The line itself drawn under the crossing (the lattice's line, not another member passing by).
   const onLine=v=>segments.some(q=>Math.abs(q.a[o]-at)<1&&Math.abs(q.b[o]-at)<1&&Math.min(q.a[c],q.b[c])<=v+.5&&Math.max(q.a[c],q.b[c])>=v-.5);
   const xs=[];
   for(const q of segments){
    const n=dist(q.a,q.b);if(n<12||n>400)continue;const da=q.a[o]-at,db=q.b[o]-at;if(da*db>=0)continue;
    const k=da/(da-db);if(k<.12||k>.88)continue;const dc=Math.abs(q.b[c]-q.a[c]),dd=Math.abs(q.b[o]-q.a[o]);if(dc<n*.17||dd<n*.17)continue;
    const v=q.a[c]+(q.b[c]-q.a[c])*k;if(!onLine(v)||takenBy(q))continue;
    xs.push({q,v,n,dc,sign:Math.sign((q.b[c]-q.a[c])*(q.b[o]-q.a[o]))})
   }
   xs.sort((a,b)=>a.v-b.v);if(xs.length<4)return null;
   // The run: from the stroke nearest the label's piece both ways, of one length, alternating, the step even.
   const near=xs.reduce((m,x)=>{const g=x.v<lo?lo-x.v:x.v>hi?x.v-hi:0;return!m||g<m.g?{x,g}:m},null);if(near.g>near.x.dc*4)return null;
   const i0=xs.indexOf(near.x),run=[near.x];
   // The line need not run through the middle of the lattice: the gaps go short and long in turn, every other one even.
   for(const dir of [1,-1]){const seq=[near.x];let period=null;
    for(let i=i0+dir;i>=0&&i<xs.length;i+=dir){const x=xs[i],prev=seq[seq.length-1],gap=Math.abs(x.v-prev.v);
     if(gap<prev.dc*.4)continue;if(Math.abs(x.n-near.x.n)>near.x.n*.12||x.sign===prev.sign||gap>prev.dc*3)break;
     if(seq.length>=2){const two=Math.abs(x.v-seq[seq.length-2].v);period=period??two;if(Math.abs(two-period)>period*.15)break}
     seq.push(x);dir>0?run.push(x):run.unshift(x)}}
   return run.length>=4?run:null
  };
  for(const [p,d] of [...drawn]){
   if(p.geometry_type!=="brace"&&markKind(core(p.mark),kinds)!=="brace")continue;
   const l=d.line;if(!l)continue;const flat=Math.abs(l.a.y-l.b.y)<1.5;if(!flat&&Math.abs(l.a.x-l.b.x)>=1.5)continue;
   const c=flat?"x":"y",o=flat?"y":"x";
   let run=latticeOn(flat,l.a[o],Math.min(l.a[c],l.b[c]),Math.max(l.a[c],l.b[c]));
   // A label standing on its lattice's line as on a shelf, a line of the drawing nearer its letters taken for its member
   // (КМ1 л.9, ряд Л: «Сгк1» over the thin line, the dashes of the rail above): the lines along the label close by.
   if(!run&&d.at&&d.h){const seen=new Set();
    for(const q of segments){const n=dist(q.a,q.b);if(n<d.h*4||Math.abs(q.a[o]-q.b[o])>.3||Math.abs(q.a[o]-d.at[o])>d.h*3)continue;
     const k=Math.round(q.a[o]*2);if(seen.has(k))continue;const q0=Math.min(q.a[c],q.b[c]),q1=Math.max(q.a[c],q.b[c]);
     if(q1<d.at[c]-(d.half||0)-d.h*2||q0>d.at[c]+(d.half||0)+d.h*2)continue;seen.add(k);
     run=latticeOn(flat,q.a[o],q0,q1);if(run)break}}
   if(!run)continue;
   const i=placements.indexOf(p);if(i<0)continue;placements.splice(i,1);drawn.delete(p);
   for(const x of run){
    const line={a:x.q.a,b:x.q.b},ends=[line.a,line.b].map(e=>({x:Math.round(toX(e.x)/10)*10,y:Math.round(toY(e.y)/10)*10}));
    const one={...p,x_mm:ends[0].x,y_mm:ends[0].y,x2_mm:ends[1].x,y2_mm:ends[1].y,geometry_type:"brace",kind_label:KIND_NAMES.brace,
     axis_x:nearestName(linesX,(line.a.x+line.b.x)/2),axis_y:nearestName(linesY,(line.a.y+line.b.y)/2),confidence:"medium",
     notes:["Решётка на линии марки: раскос по линии на схеме, марка одна на ряд"]};
    placements.push(one);drawn.set(one,{...d,line,cut:true});taken.push(line)
   }
  }
  // A cross of bracing under one label (КМ2 л.7: «Сг-9», «Сг-10» — one mark per bay, the second diagonal unlabelled,
  // dashed): a slanted brace placed by its line is also the other diagonal of the same box — a slanted line through its
  // middle (±10 %), of its length (±15 %), its ends at the other two corners of the box (±8 %), no other label's line.
  for(const [p,d] of [...drawn]){
   // (a bracing mark only: the cross on a panel of decking «Н2» is the sign of the panel, its diagonal drawn once)
   // (or a mark of no kind by its letters — the shipping marks «У88»…«У93» of a КМД — on a scheme of bracing: 055 КМД М1.4
   // «…горизонтальных связей по нижнему поясу ферм», one label per cross)
   {const mk=markKind(core(p.mark),kinds);if(p.geometry_type!=="brace"||!(mk==="brace"||!mk&&/связ/iu.test(String(title||""))))continue}const l=d.line;if(!l)continue;
   const n=dist(l.a,l.b);if(n<30)continue;const u={x:(l.b.x-l.a.x)/n,y:(l.b.y-l.a.y)/n};if(Math.abs(u.x)<.17||Math.abs(u.y)<.17)continue;
   const m={x:(l.a.x+l.b.x)/2,y:(l.a.y+l.b.y)/2},want=[{x:l.a.x,y:l.b.y},{x:l.b.x,y:l.a.y}];let twin=null;
   for(const i of lines.near(m,n*.55)){
    const q=segments[i],k=dist(q.a,q.b);if(k<4)continue;const v={x:(q.b.x-q.a.x)/k,y:(q.b.y-q.a.y)/k};
    if(Math.abs(v.x)<.17||Math.abs(v.y)<.17||Math.abs(cross(u,v))<.34)continue;
    if(Math.abs(cross(v,{x:m.x-q.a.x,y:m.y-q.a.y}))>Math.max(2,n*.03))continue;
    const g=growLine(q,segments,lines,namedSegs),gn=dist(g.a,g.b);if(Math.abs(gn-n)>n*.15)continue;
    if(dist({x:(g.a.x+g.b.x)/2,y:(g.a.y+g.b.y)/2},m)>n*.1)continue;
    const fit=(e,w)=>dist(e,w)<=n*.08;if(!((fit(g.a,want[0])&&fit(g.b,want[1]))||(fit(g.a,want[1])&&fit(g.b,want[0]))))continue;
    if(takenBy(g))continue;twin=g;break
   }
   if(!twin)continue;
   const line={a:twin.a,b:twin.b},ends=memberEnds(line);
   const one={...p,x_mm:ends[0].x,y_mm:ends[0].y,x2_mm:ends[1].x,y2_mm:ends[1].y,
    axis_x:nearestName(linesX,(line.a.x+line.b.x)/2),axis_y:nearestName(linesY,(line.a.y+line.b.y)/2),
    notes:["Вторая диагональ креста связей: марка одна на крест"]};
   placements.push(one);drawn.set(one,{...d,line,cut:true});taken.push(line)
  }
  // Stair flights drawn by their treads on a small plan (the stair of a platform).
  if(group.local){
   const flights=flightsOf(segments,bbox,scale);
   // A run of treads well outside the plan belongs to a section or a view beside it; one beside the plan (the stair of
   // a platform) lies along it: at least half of its run within the plan's extent that way.
   const near=f=>{
    const m=1600/scale,[r0,r1]=f.flat?[bbox.y0,bbox.y1]:[bbox.x0,bbox.x1],[c0,c1]=f.flat?[bbox.x0,bbox.x1]:[bbox.y0,bbox.y1];
    const lo=Math.min(f.a,f.b),hi=Math.max(f.a,f.b),inside=Math.max(0,Math.min(hi,r1)-Math.max(lo,r0));
    return inside*2>=hi-lo&&f.mid>c0-m&&f.mid<c1+m
   };
   flights.splice(0,flights.length,...flights.filter(near));
   const marks=levelMarksNear(texts,bbox);
   // A stair's own plan (ГПЭС М1.25 «Схема расположения металлической лестницы в осях А/6»): a flight is named by the
   // mark written on its treads without a leader (that label is no post); on a plan drawn out of scale its ends rest on
   // the ends of the sizes along its run within a step and a half (to scale they are as drawn: ПК-05 КМ1, the ladder
   // of the series 240 mm past the size of the upper flight). Two flights side by side whose ends meet on one line make a dog-leg stair: the
   // one lower on the sheet climbs from the ground to the landing at that line, the other from the landing on up (a
   // reading, to be checked by the section). The landing spans both flights, from that line to the end of the size
   // beyond it, named by the mark written in it. A railing («огр.») is put by the end of its leader: along a flight
   // (sloped with it), on a side of the landing, or past the free ends (at the top the stair arrives at).
   const stairPlan=/лестниц|марш/iu.test(title||"");
   const runDims=stairPlan?dimensionsOf(sized,segments):[];
   const span=f=>[Math.min(f.a,f.b),Math.max(f.a,f.b)];
   const inFlight=(f,p,pad=0)=>{const u=f.flat?p.y:p.x,v=f.flat?p.x:p.y,[a,b]=span(f);return u>=a-pad&&u<=b+pad&&v>=f.lo-pad&&v<=f.hi+pad};
   // The mark written on it (its leader, if any, not slanted off to something else; no «огр.» under it): what was placed
   // of that mark there goes.
   const takeName=inside=>{
    const t=local.find(t=>{const m=String(t.str||"").trim();if(usedTexts.has(t)||!MARK_LABEL.test(m)||notMark(m,aMarks)||nameUnder(t,local))return false;
     const b=textBox(t);return inside({x:b.cx,y:b.cy},0)&&!targetOf(t).diagonal});
    if(!t)return null;
    const mark=String(t.str).trim().replace(/^([А-ЯЁA-Z]{1,3}|[А-ЯЁA-Z][а-яё]{1,2})\s+(\d)/u,"$1$2");
    for(const p of placements.filter(p=>p.mark===mark&&p.sheet_point_pt&&inside(p.sheet_point_pt,Math.max(...flights.map(f=>f.step)))))placements.splice(placements.indexOf(p),1);
    return mark};
   if(stairPlan&&chain)for(const f of flights){const ends=runDims.filter(d=>d.flat===!f.flat).flatMap(d=>[d.lo,d.hi]);
    for(const k of ["a","b"]){const e=ends.reduce((m,v)=>Math.abs(v-f[k])<Math.abs(m-f[k])?v:m,Infinity);if(Math.abs(e-f[k])<=f.step*1.5)f[k]=e}}
   // The dog-leg: the line where the ends of the two flights meet, and the side of the landing beyond it.
   let leg=null;
   if(stairPlan&&flights.length===2&&flights[0].flat===flights[1].flat){
    const [f0,f1]=flights,[a0,b0]=span(f0),[a1,b1]=span(f1),tol=Math.max(f0.step,f1.step);
    const gap=Math.max(f0.lo,f1.lo)-Math.min(f0.hi,f1.hi),lo=Math.min(f0.lo,f1.lo),hi=Math.max(f0.hi,f1.hi);
    // Flights of one run meet on both sides: the landing is where the far edge spans both of them (the top the stair
    // arrives at, beyond the other ends, spans the upper one only).
    const cover=u=>{const iv=segments.filter(q=>flights[0].flat?Math.abs(q.a.y-q.b.y)<0.3&&Math.abs(q.a.y-u)<=1.5:Math.abs(q.a.x-q.b.x)<0.3&&Math.abs(q.a.x-u)<=1.5)
      .map(q=>flights[0].flat?[Math.min(q.a.x,q.b.x),Math.max(q.a.x,q.b.x)]:[Math.min(q.a.y,q.b.y),Math.max(q.a.y,q.b.y)]).map(([a,b])=>[Math.max(a,lo),Math.min(b,hi)]).filter(([a,b])=>b>a).sort((p,q)=>p[0]-q[0]);
     let sum=0,end=lo;for(const [a,b] of iv){if(b>end){sum+=b-Math.max(a,end);end=b}}return sum/(hi-lo)};
    const sides=[Math.abs(b0-b1)<=tol?{e:(b0+b1)/2,dir:1}:null,Math.abs(a0-a1)<=tol?{e:(a0+a1)/2,dir:-1}:null].filter(Boolean).map(at=>{
     const d=runDims.filter(d=>d.flat===!f0.flat).map(d=>({o:at.dir>0?d.lo:d.hi,far:at.dir>0?d.hi:d.lo})).filter(x=>Math.abs(x.o-at.e)<=tol).sort((p,q)=>Math.abs(p.o-at.e)-Math.abs(q.o-at.e))[0];
     return d?{...at,e:d.o,far:d.far,cover:cover(d.far)}:null}).filter(Boolean).sort((p,q)=>q.cover-p.cover);
    const at=sides[0];
    if(at&&at.cover>=0.8&&gap<=Math.max(f0.hi-f0.lo,f1.hi-f1.lo)){
     for(const f of flights)f[at.dir>0?(f.a>f.b?"a":"b"):(f.a<f.b?"a":"b")]=at.e;
     leg={e:at.e,far:at.far,dir:at.dir,lo,hi,free:at.dir>0?Math.min(a0,a1):Math.max(b0,b1)}
    }
   }
   const slope=stairPlan&&texts.map(t=>/^(\d{2})\s*°$/u.exec(String(t.str||"").trim())).find(m=>m&&+m[1]>=30&&+m[1]<=75);
   flights.forEach((f,i)=>{
    // Along the run: the way the arrow on its line points (ГОСТ 21.201: the climb), else from the sheet-lower end up.
    // A dog-leg's flights climb to their landing and away from it.
    const arrow=climbOf(f,segments,glyphs),dir=leg?(i===0?leg.dir:-leg.dir):arrow,up=dir||-1,[s0,s1]=up<0?[f.b,f.a]:[f.a,f.b];
    const [p,q]=f.flat?[{x:f.mid,y:s0},{x:f.mid,y:s1}]:[{x:s0,y:f.mid},{x:s1,y:f.mid}];
    // The levels of its ends: the marks of the landings it starts and ends at (a stack of marks — one per tier).
    // One mark nearest to both ends names the landing at the nearer one; the other end is the next level.
    let from=marks.nearest(p),to=marks.nearest(q);
    if(from&&to&&from.stack===to.stack){if(from.d<to.d)to=null;else from=null}
    from=from&&from.v;to=to&&to.v;
    const named=stairPlan?takeName((pt,m)=>inFlight(f,pt,m)):null,x0=toX(p.x),y0=toY(p.y),x1=toX(q.x),y1=toY(q.y);
    placements.push({mark:named||"Марш",name:"Марш лестницы",geometry_type:"beam",kind_label:"Марш",page,fitting_type:"flight",diameter_mm:Math.round((f.hi-f.lo)*scale/10)*10,
     scheme_group:"stairs",flight:{order:i,of:flights.length,...(arrow?{arrow:true}:{}),...(from?{from_mm:from}:{}),...(to?{to_mm:to}:{}),
      ...(leg?{stair:"dog-leg",run_mm:Math.round(Math.hypot(x1-x0,y1-y0)),...(slope?{slope_deg:+slope[1]}:{})}:{})},x_mm:x0,y_mm:y0,x2_mm:x1,y2_mm:y1,confidence:"low",
     notes:[leg?"Марш двухмаршевой лестницы по ступеням на схеме: "+(i===0?"нижний (ниже по листу) — с земли на площадку":"верхний — с площадки наверх")+", проверьте по разрезу":
      dir?"Марш по ступеням на схеме, подъём по стрелке":"Марш по ступеням на схеме; направление подъёма — с нижнего по листу конца, проверьте"]})
   });
   if(leg){
    const pad=Math.max(...flights.map(f=>f.step)),flat=flights[0].flat;
    // In sheet points: u along the run, v across it.
    const pt=(u,v)=>flat?{x:v,y:u}:{x:u,y:v},uv=p=>flat?{u:p.y,v:p.x}:{u:p.x,v:p.y};
    const [u0,u1]=[Math.min(leg.e,leg.far),Math.max(leg.e,leg.far)],inLanding=(p,m=0)=>{const {u,v}=uv(p);return u>=u0-m&&u<=u1+m&&v>=leg.lo-m&&v<=leg.hi+m};
    const named=takeName((p,m)=>inLanding(p,m));
    const A=pt(u0,(leg.lo+leg.hi)/2),B=pt(u1,(leg.lo+leg.hi)/2),C=pt(u0,leg.lo),D=pt(u0,leg.hi);
    const [x0,y0,x1,y1]=[toX(A.x),toY(A.y),toX(B.x),toY(B.y)],across=Math.round(Math.hypot(toX(D.x)-toX(C.x),toY(D.y)-toY(C.y)));
    const long=across>Math.hypot(x1-x0,y1-y0);
    placements.push({mark:named||"Площадка",name:"Площадка лестницы",geometry_type:"beam",kind_label:"Площадка",page,fitting_type:"deck",scheme_group:"platforms",
     ...(long?{x_mm:Math.round((x0+x1)/2),y_mm:toY(C.y),x2_mm:Math.round((x0+x1)/2),y2_mm:toY(D.y),diameter_mm:Math.round(Math.hypot(x1-x0,y1-y0))}:{x_mm:x0,y_mm:y0,x2_mm:x1,y2_mm:y1,diameter_mm:across}),
     ...(flat?{x_mm:toX(C.x),y_mm:Math.round((y0+y1)/2),x2_mm:toX(D.x),y2_mm:Math.round((y0+y1)/2)}:{}),
     stair:"landing",confidence:"low",notes:["Промежуточная площадка двухмаршевой лестницы: между маршами, до конца размера за ними; высота — по маршам, проверьте по разрезу"]});
    // Railings by the ends of their leaders.
    for(const r of placements.filter(p=>p.name==="Ограждение"&&tips.has(p)&&p.x2_mm!==undefined)){
     const tip=tips.get(r),{u,v}=uv(tip);
     const dist=f=>{const [a,b]=span(f);return Math.max(0,a-u,u-b)*4+Math.max(0,f.lo-v,v-f.hi)};
     const f=flights.slice().sort((p,q)=>dist(p)-dist(q))[0],flatR=Math.abs(r.y_mm-r.y2_mm)<1,alongRun=flat?!flatR:flatR;
     const setU=(a,b)=>{const pa=pt(a,v),pb=pt(b,v);if(flat){r.y_mm=toY(pa.y);r.y2_mm=toY(pb.y)}else{r.x_mm=toX(pa.x);r.x2_mm=toX(pb.x)}};
     // Across the run: on the edge of the landing nearer its leader, the whole width (the leader of a turned label may
     // end at its shelf, a little off the edge).
     if(alongRun?inLanding(tip,pad):u>=u0-pad*2.5&&u<=u1+pad*2.5&&v>=leg.lo-pad&&v<=leg.hi+pad){r.stair="landing";if(alongRun)setU(u0,u1);else{const e=Math.abs(u-u0)<Math.abs(u-u1)?u0:u1,a=pt(e,leg.lo),b=pt(e,leg.hi);
      if(flat){r.x_mm=toX(a.x);r.x2_mm=toX(b.x);r.y_mm=r.y2_mm=toY(a.y)}else{r.y_mm=toY(a.y);r.y2_mm=toY(b.y);r.x_mm=r.x2_mm=toX(a.x)}}}
     else if(alongRun&&f&&inFlight(f,tip,pad)){const i=flights.indexOf(f),[a,b]=span(f),cl=i===0?leg.dir:-leg.dir;r.stair="flight";r.stair_flight=i;cl>0?setU(a,b):setU(b,a)}
     else if(alongRun&&(leg.dir>0?u<leg.free:u>leg.free)){
      // Past the free ends: on the top the stair arrives at, as far as the size beyond them.
      const d=runDims.filter(d=>d.flat===!flat).find(d=>Math.abs((leg.dir>0?d.hi:d.lo)-leg.free)<=pad&&(leg.dir>0?d.lo<=u+pad:d.hi>=u-pad));
      r.stair="top";if(d)setU(leg.dir>0?leg.free:d.hi,leg.dir>0?d.lo:leg.free)}
     if(r.stair)Object.assign(r,{fitting_type:"railing",diameter_mm:1000,scheme_group:"guards"});
     if(r.stair)r.notes=[...(r.notes||[]),"Ограждение лестницы: "+(r.stair==="flight"?"вдоль марша, по его уклону":r.stair==="landing"?"на промежуточной площадке":"наверху, у выхода с лестницы")+", проверьте по разрезу"]
    }
   }
  }
  // One plan for several tiers («балок на отм. +5,500; +11,100»): its members at each of them.
  const tiers=titleLevels(title);
  const onTier=(v,k)=>v.length===tiers.length?[v[k]]:v.length===1?[v[0]+tiers[k]-tiers[0]]:v;
  if(group.local&&tiers.length>=2){const one=placements.splice(0);tiers.forEach((z,k)=>{for(const p of one)placements.push(p.geometry_type==="column"?{...p}:{...p,z0_mm:z,z1_mm:z,levels_from:"отметка в названии схемы",...(p.flight?{flight:{...p.flight,tier:z,
   // A stack of marks at a landing names it on each tier, in the order of the title's levels.
   // A single mark is written for the first tier: the others are as far apart as the tiers.
   ...(p.flight.from_mm?{from_mm:onTier(p.flight.from_mm,k)}:{}),...(p.flight.to_mm?{to_mm:onTier(p.flight.to_mm,k)}:{})}}:{})})})}
  // A location plan of platforms, stairs and porches: the hatched outline of each structure with its level.
  const footprints=!group.local&&/расположения\s+(?:площад|лестниц|крыл)/iu.test(title||"")?extractFootprints({texts,segments,bbox,toX,toY,target:t=>leaderTarget(t,segments,index,axisSegs,lines)}):[];
  // A structure found by its outline is placed by it: the mark read as a member line beside it is dropped.
  if(footprints.length){const drawn=new Set(footprints.map(f=>f.mark).filter(Boolean));for(let i=placements.length-1;i>=0;i--)if(drawn.has(placements[i].mark))placements.splice(i,1);
   placements.push(...footprintPlacements(footprints,page))}
  // The other grid of the sheet: axes in bubbles inside the plan that are not this grid's — another family split off above,
  // a grid too small to be a plan, a bubble with no line of its own (the existing workshop ММА beside ИР-71535 on АР ч.1
  // л.5: «А», «Е», «И», «И1», «К» along, «1», «2», «3» across — dropped before, one grid a sheet). Each at its place in
  // this grid's millimetres, with the label of the existing building when the plan names one: the АР reader ties the
  // neighbour's plan to ours by them (planAxes), the sheet check counts them as read.
  const mine=new Set([...vAxes,...hAxes].flatMap(a=>[a.name,a.alias].filter(Boolean)));
  const others=[];
  const inPlan=p=>p.x>=bbox.x0-150&&p.x<=bbox.x1+150&&p.y>=bbox.y0-150&&p.y<=bbox.y1+150;
  // (a bubble outside the plan's box in line with a bubble of the grid or of the other grid — «А» of ММА far left on the row of
  // О1…О10, «1», «2», «3» at the rows К, Е, В — is the other grid's too)
  const near1=[...vAxes,...hAxes].flatMap(a=>a.bubbles||[]).filter(Boolean);
  const lined=b=>near1.some(o=>Math.abs(o.y-b.y)<=4||Math.abs(o.x-b.x)<=4);
  for(const b of bubbles){
   if(!inPlan(b)&&!lined(b))continue;
   if((mine.has(b.name)||mine.has(cyrAxis(b.name)))&&[...vAxes,...hAxes].some(a=>(a.bubbles||[]).some(o=>Math.hypot(o.x-b.x,o.y-b.y)<2)))continue;
   const ax=axes.find(a=>(a.bubbles||[]).some(o=>Math.hypot(o.x-b.x,o.y-b.y)<2));
   let orient=ax?.orient;
   if(!orient){const col=bubbles.filter(o=>o!==b&&Math.abs(o.x-b.x)<=2).length,row=bubbles.filter(o=>o!==b&&Math.abs(o.y-b.y)<=2).length;if(!col&&!row)continue;orient=row>=col?"V":"H"}
   const pt=ax?ax.pos:orient==="V"?b.x:b.y;
   if(others.some(o=>(o.name===b.name||o.name===cyrAxis(b.name))&&o.orient===orient&&Math.abs(o.pt-pt)<3))continue;
   others.push({name:bubbles.some(o=>/[А-ЯЁ]/u.test(o.name))?cyrAxis(b.name):b.name,orient,pt,mm:orient==="V"?toX(pt):toY(pt),...(ax?{}:{bubble_only:true})});
  }
  const neighbour=texts.find(u=>/Существующ\S*\s+здани/iu.test(String(u.str||""))&&inPlan(u));
  const otherAxes=others.length?{...(neighbour?{of:String(neighbour.str).trim()}:{}),axes:others.map(({pt,...o})=>o)}:null;
  // A plan of an АР roof: its title «План кровли» over the grid (no «Схема …» title), and all of the plan besides the grid —
  // tables, openings, slopes, elements by leaders, levels (src/ai-roof-plan.js).
  const planTitle=/^Схема без названия/u.test(title||"")?texts.find(u=>/^План\s+кровли/iu.test(String(u.str||"").trim())&&u.x>=bbox.x0-40&&u.x<=bbox.x1&&u.y>=bbox.y0-120&&u.y<=bbox.y1):null;
  if(planTitle)title=String(planTitle.str).trim();
  let roof=null;
  if(!group.local&&/^План\s+кровли/iu.test(title||"")){try{roof=roofPlan({texts,segments,bbox,toX,toY,target:t=>leaderTarget(t,segments,index,axisSegs,lines)})}catch(e){warnings.push("План кровли: "+e.message)}}
  try{flagSections(placements,sectionFlags(glyphs,local),toX,toY,scale)}catch(e){warnings.push("Знаки разрезов: "+e.message)}
  // The turn of a column by its section symbol on the plan (planSymbols): its web along x or y of the scheme (`web_dir`),
  // a cross of two I's — the cross section (`section_cross`); the symbols with no mark of their own (the columns of
  // another set drawn for reference) go with the scheme (`column_symbols`) for the columns standing there.
  let columnSymbols=[];
  try{
   const syms=planSymbols(segments,bbox),used=new Set();
   for(const p of placements){if(p.geometry_type!=="column"||!p.sheet_point_pt||p.fitting_type)continue;
    let best=null;for(const q of syms){const d=Math.hypot(q.x-p.sheet_point_pt.x,q.y-p.sheet_point_pt.y);if(d<=Math.max(8,q.depth_pt*0.6)&&(!best||d<best.d))best={d,q}}
    if(!best)continue;used.add(best.q);p.web_dir=best.q.web;if(best.q.cross)p.section_cross=true}
   columnSymbols=syms.filter(q=>!used.has(q)&&q.x>=bbox.x0-2&&q.x<=bbox.x1+2&&q.y>=bbox.y0-2&&q.y<=bbox.y1+2).slice(0,600)
    .map(q=>({x_mm:Math.round(toX(q.x)),y_mm:Math.round(toY(q.y)),web:q.web,...(q.cross?{cross:true}:{}),sheet_point_pt:{x:q.x,y:q.y}}))
  }catch(e){warnings.push("Значки колонн: "+e.message)}
  schemes.push({...(columnSymbols.length?{column_symbols:columnSymbols}:{}),title,bbox,scaleMmPerPt:Math.round(scale*1000)/1000,...(calibration?{calibration}:{}),...(otherAxes?{otherAxes}:{}),...(roof?{roof}:{}),
   axesX:vAxes.map(a=>a.name),axesY:hAxes.map(a=>a.name),spansX:sx.spans,spansY:sy.spans,
   sizeX:xMm[xMm.length-1],sizeY:yMm[yMm.length-1],
   secondaryX:linesX.filter(l=>!l.name).map(l=>l.mm),secondaryY:linesY.filter(l=>!l.name).map(l=>l.mm),
   placements,...(bases.length?{bases}:{}),...(parts.length?{parts}:{}),...(footprints.length?{footprints}:{}),...(group.local?{local:true}:{}),...(group.strip?{strip:true}:{}),...(group.framed?{framed:{w_mm:group.framed.w_mm,h_mm:group.framed.h_mm,levels_mm:titleLevels(title),extent:extentOf(placements,group.framed)}}:{}),warnings})
 }
 schemes.sort((a,b)=>a.bbox.x0-b.bbox.x0);
 return{page,schemes}
}

function sheetKind(title){return schemeTitleKind(title)}

function nearestName(lines,v){
 let best=null;for(const l of lines)if(l.name&&(!best||Math.abs(l.pt-v)<Math.abs(best.pt-v)))best=l;
 return best?.name||""
}

function titleFor(titles,bbox){
 let best=null;
 for(const t of titles){
  const b=textBox(t);
  if(b.cy>bbox.y0+20||b.cx<bbox.x0-200||b.cx>bbox.x1+200)continue;
  const d=Math.abs(bbox.y0-b.cy)+Math.abs((bbox.x0+bbox.x1)/2-b.cx)*0.3;
  if(!best||d<best.d)best={d,str:String(t.str).trim()}
 }
 return best?.str||"Схема без названия"
}

module.exports={detectScale,extractScheme,planSymbols,partIndexOf,joinSplitMarks,fixReadSizes,leaderTarget,buildIndex,findBubble,markIndexOf,axisFromBubble,dimensionScale,dimensionsOf,flightsOf,climbOf,levelMarksNear,nodeBoxes,titleLevels,columnSymbol,textBox,textFrame,memberLine,buildLineIndex,DEFAULT_KINDS,KIND_NAMES,notMark,aMarksOn};
