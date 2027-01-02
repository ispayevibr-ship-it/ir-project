"use strict";
/*
 * IR Project: what a sheet says about shipping marks, read from its text layer.
 * - assembly views (КМД сборочные): view titles "Ф3", "Ф4, Ф5 (обр. Ф4)" with level marks
 *   and dimensions below them → bottom/top level and overall length of each mark;
 * - "Требуется (изготовить)" tables → required quantity and mass per mark;
 * - "Ведомость элементов" (КМ) → profile and steel per mark;
 * - stamp → document code and sheet name.
 * Tables drawn as vector strokes have no text and are left to the AI step.
 */
const {parseFastener}=require("./ai-fasteners");
// Plant numbering of shipping marks: a letter and 5–7 digits with a revision letter, «А003855-а».
const MARK=/[А-ЯЁA-Z]\d{5,7}(?:-[а-яa-z])?(?![\dа-яa-z])|(?:[А-ЯЁA-Z]{1,3}|[А-ЯЁ][а-яё]{1,2})\d{1,4}(?:[-.]\d{1,3})?[а-яa-z]?/gu;
const LEVEL=/^([+\-−±]?)(\d{1,2})[,.](\d{3})$/;
const PROFILE=/(?:ｴ|I|Двутавр|Швеллер|Гн\.?|Тр\.?|∟|L|Уголок|▢|□|—|-)\s*[\d□]|^\d{2}[БКШМП]\d?$|^\d+х\d+(?:х\d+)?$|^[∅ØФ]\s*\d{1,3}(?:\s*[хx×]\s*\d{1,2}(?:[,.]\d)?)?$/u;
// A «Сечение» cell: a rolled section or a plate from its first sign; «Сечение сложное, см. л. …» is not one.
const SIZE=/^(?:2\s*)?(?:ｴ|I|Двутавр|Швеллер|Гн\.?\s*[□▢]?|Тр\.?|∟|L|Уголок|▢|□|\[)\s*\d|^[-−—]\s*t?\s*\d{1,3}(?:\s*[хx×]\s*\d{2,4})?$|^\d{2}[БКШМП]\d?$|^\d+х\d+(?:х\d+)?$|^[∅ØФ]\s*\d{1,3}(?:\s*[хx×]\s*\d{1,2}(?:[,.]\d)?)?$/u;
const STEEL=/^[СC]\s?\d{3}(?:-\d)?$/u;
const median=a=>{if(!a.length)return 0;const s=[...a].sort((x,y)=>x-y);return s[s.length>>1]};
const levelMm=s=>{const m=LEVEL.exec(String(s).trim());if(!m)return null;const v=Number(m[2])*1000+Number(m[3]);return m[1]==="-"||m[1]==="−"?-v:v};
const number=s=>/^\d{2,5}$/.test(String(s).trim())?Number(s):null;
const horizontal=t=>Math.abs(t.angle||0)<10;

// Text items on one line, left to right.
// A word the reading boxed taller than the line (a rule under it caught: «позиции по» 18 pt high among 12, its foot 8 pt
// lower — ГПЭС К27 «Все позиции по К26» read as two lines) alone on a line of its own: on the line its top part stands on.
function rowsOf(texts,tol=4){
 const rows=[];
 for(const t of [...texts].sort((a,b)=>a.y-b.y)){
  const row=rows.find(r=>Math.abs(r.y-t.y)<=tol);
  if(row){row.items.push(t);row.y=(row.y*(row.items.length-1)+t.y)/row.items.length}else rows.push({y:t.y,items:[t]})
 }
 const sizes=texts.filter(t=>t.ocr&&t.size>0).map(t=>t.size).sort((a,b)=>a-b),z=sizes[Math.floor(sizes.length/2)];
 if(z)for(let i=rows.length-1;i>=0;i--){const r=rows[i];if(!r.items.every(t=>t.ocr&&t.size>1.3*z))continue;
  const y=r.y-(Math.min(...r.items.map(t=>t.size))-z),to=rows.find(o=>o!==r&&Math.abs(o.y-y)<=tol);if(!to)continue;
  to.items.push(...r.items);rows.splice(i,1)}
 for(const r of rows)r.items.sort((a,b)=>a.x-b.x);
 return rows
}

// A view title is a large text made only of marks: "Ф3", "К1, К2 (обратно К1)", "(обратна К1)" (ГПЭС К1).
function titleMarks(str){
 // A profile over the sketch of its section is not a mark (ГПЭС л. 113: «I50ШС2» — the welded I-beam of К101).
 if(/^[IΙ]\s?\d{2,3}\s?[БШКСДМУ]/u.test(String(str).trim()))return null;
 // Steel grades (С245, C345-3) look like marks but are not.
 const marks=(String(str).match(MARK)||[]).filter(m=>!STEEL.test(m)&&!/^Ст\d/u.test(m));
 if(!marks.length)return null;
 // (with «обр.» written out by a learned abbreviation — «П22-1, П23-1 (обратна (зеркальное исполнение марки) П22-1)»,
 // 053 КМД л.21, 22: the title was no title, the sheet had no views and П22-1/П23-1 no parts on their places, 1,3 т
 // short each; 055 КМД л.7-18 У88–У101, л.27-33 У106/У107 the same — `obrLong`)
 const rest=String(str).replace(MARK,"").replace(/зеркальн(?:ое|ая|ый|о)?\s+исполнени[ея](?:\s+марк[иа])?|обр(?:атн[оа])?\.?|зеркально|[(),;\s]/giu,"");
 return rest?null:[...new Set(marks)]
}

function stampOf(texts,w,h,med){
 const box=texts.filter(t=>t.x>w-700&&t.y>h-190&&horizontal(t));
 // Numbered notes ("13. Изменения … КМ1-1") also mention codes; the stamp code is a short line.
 const codes=box.filter(t=>/КМ/u.test(t.str)&&/\d/.test(t.str)&&!/^\d+\.\s/.test(t.str)&&t.str.length<60);
 const code=(codes.find(t=>/КМД/u.test(t.str))||codes[0])?.str||"";
 const name=box.filter(t=>t.size>=med*1.2&&!/КМД?\s*\(|ТОО|ООО|АО\s|Формат|^А\d$|изм\.?$|ГПЭС|^\d/u.test(t.str)&&t.str!==code&&t.str.length<70)
  .sort((a,b)=>a.y-b.y).map(t=>t.str);
 // A stamp written in the size of the sheet (its name no larger than the rest): the line naming the marks of the sheet
 // («Подкрановая балка Ф131») is still its name.
 if(!stampNames(name.join(" ")).length)name.push(...box.filter(t=>!/^\d+\.\s/u.test(t.str)&&t.str.length<70&&!name.includes(t.str)&&stampNames(t.str).length).sort((a,b)=>a.y-b.y).map(t=>t.str));
 const block=stampBlock(texts,w,h,code);
 // The cell of the sheet's name by the stamp's form (ГОСТ 21.101, form 3): left of the column «Стадия», below the row of
 // its value, beside the organisation — the object's name is above, the signatures left. ИР-71535: the name read «Формат
 // А1», «( КАЗ Минералз Бозшаколь )», «Сечение» on 120 of 146 sheets (13.11.2026, the check of all sheets of the set).
 const cell=nameCell(texts,w,h);
 return{code,name:cell||name.join(" · "),...(Object.keys(block).length?{block}:{})}
}
function nameCell(texts,w,h){
 // (a line set letter by letter — КМ2 л.7: «С», «х», «е», «м», «а» each its own text — glued back by the gaps first)
 const glued=[];texts.filter(t=>t.x>w-760&&t.y>h-320&&horizontal(t)).sort((a,b)=>a.y-b.y||a.x-b.x).forEach(t=>{if(glued.some(q=>q.str===String(t.str)&&Math.abs(q.x-t.x)<.5&&Math.abs(q.y-t.y)<.5))return;
  const n=String(t.str).trim().length,g=glued.find(q=>(n<=3||q.last<=3)&&Math.abs(q.y-t.y)<2&&t.x>=q.x&&t.x-q.end<Math.max(1.5,(t.size||8)*.3)&&t.x-q.end>-(t.size||8)*.5);
  const end=t.x+(t.width||String(t.str).length*(t.size||8)*.5);if(g){g.str+=(t.x-g.end>(t.size||8)*.15?" ":"")+t.str;g.end=Math.max(g.end,end);g.width=g.end-g.x;g.last=String(t.str).trim().length}else glued.push({...t,str:String(t.str),end,last:String(t.str).trim().length})});
 const box=glued,stage=box.find(t=>plainOf(t)==="Стадия");if(!stage)return"";
 const value=box.filter(t=>t!==stage&&t.y>stage.y+5&&t.y<stage.y+42&&Math.abs(centreOf(t)-centreOf(stage))<Math.max(18,(stage.width||20)*.75)&&/^[А-ЯЁA-Z]{1,4}$/u.test(String(t.str).trim())).sort((a,b)=>a.y-b.y)[0];
 const top=value?value.y+6:stage.y+16;
 // (a surname of a signature row — «Разработал Ляпунова» — is no part of the name)
 const sig=box.filter(t=>/Разраб|Провер|контр|ГИП|Утв|Нач\s?\.|Исполн|Выполн/u.test(t.str)),signed=t=>!/\s/u.test(String(t.str).trim())&&sig.some(q=>Math.abs(q.y-t.y)<5&&t.x>q.x&&t.x-q.x<150);
 const lines=box.filter(t=>{const c=centreOf(t);return!signed(t)&&c<stage.x-4&&c>stage.x-340&&t.y>top&&t.y<stage.y+100&&!/^[\d\s.,]*$/u.test(t.str)&&
  !/Копировал|Формат|^\s*ТОО|^\s*ООО|^\s*АО\s|Изм\s?\.|Разраб|Провер|Н\s?\.\s?контр|ГИП|Утв|Подп|№\s?док|Инв\s?\.|Взам/u.test(t.str)}).sort((a,b)=>a.y-b.y||a.x-b.x);
 const text=lines.map(t=>String(t.str).trim()).join(" ").replace(/\s+/gu," ").trim();
 return text.length>=8&&/[А-ЯЁа-яё]{3}/u.test(text)?text:""
}
// The cells of the stamp (ГОСТ 21.101, forms 3–6), each value under its own label: «Стадия», «Лист», «Листов»; the
// change rows above the line «Изм. Кол.уч. Лист №док. Подп. Дата» (number or «Нов.», «Зам.», document, date); the
// dates of the signatures below it. A cell left empty stays empty: the sheet number is never counted from the pages.
const SECTION=/(?:^|[^А-ЯЁа-яё])(КМД|КМ|КЖИ|КЖ|АР|АС|ТХ|ТМ|ГП|ОВ|ВК|ЭС|ЭМ|ЭО|АТХ|АК|КР|ГР)(?:\d{0,2})(?![А-ЯЁа-яё])/u;
const plainOf=t=>String(t.str).replace(/\s+/g,"");
const centreOf=t=>t.x+(t.width||String(t.str).length*(t.size||8)*0.55)/2;
const DATE=/^(?:\d{1,2}\.)?\d{2}\.(?:\d{2}|\d{4})$/;
function dateValue(s){
 const p=s.split(".").map(Number);
 const [d,m,y]=p.length===3?p:[1,...p];
 const year=y<100?2000+y:y;
 return m>=1&&m<=12&&d>=1&&d<=31&&year>=1950&&year<=2100?year*10000+m*100+d:null
}
function stampBlock(texts,w,h,code){
 const box=texts.filter(t=>t.x>w-760&&t.y>h-320&&horizontal(t));
 const out={};
 const section=(String(code).replace(/\([^)]*\)/g," ").match(SECTION)||[])[1];
 if(section)out.section=section;
 const under=(label,re)=>box.filter(t=>t!==label&&t.y>label.y+5&&t.y<label.y+42&&Math.abs(centreOf(t)-centreOf(label))<Math.max(18,(label.width||20)*0.75)&&re.test(String(t.str).trim()))
  .sort((a,b)=>a.y-b.y)[0];
 const stage=box.find(t=>plainOf(t)==="Стадия");
 if(stage){
  const v=under(stage,/^[А-ЯЁA-Z]{1,4}$/u);if(v)out.stage=v.str.trim();
  const row=box.filter(t=>Math.abs(t.y-stage.y)<6&&t.x>stage.x);
  const sheetLabel=row.find(t=>plainOf(t)==="Лист"),totalLabel=row.find(t=>plainOf(t)==="Листов");
  const sheet=sheetLabel&&under(sheetLabel,/^\d{1,3}(?:[.,]\d{1,2})?[а-я]?$/u),total=totalLabel&&under(totalLabel,/^\d{1,3}$/);
  if(sheet)out.sheet=sheet.str.trim();
  if(total)out.sheets=Number(total.str.trim())
 }
 // The line of the change table: «Изм.», «Изм.К» (glued with «Кол.уч.»), «Изм .».
 const head=box.filter(t=>/^Изм\.?(?:К|Кол|$)/u.test(plainOf(t))).sort((a,b)=>b.y-a.y)[0];
 // Where a column of that line is, also inside a glued label («Лист №док . Подпись Дата»).
 const column=re=>{
  const t=head&&box.find(o=>Math.abs(o.y-head.y)<6&&re.test(String(o.str)));
  if(!t)return null;
  const s=String(t.str),i=s.search(re),len=(s.match(re)||[""])[0].length,width=t.width||s.length*(t.size||8)*0.55;
  return t.x+width*(i+len/2)/Math.max(1,s.length)
 };
 const docX=head&&column(/№\s*док|N\s*док/u),dateX=head&&column(/Дата/u);
 if(head){
  const rows=box.filter(t=>t.y<head.y-4&&t.y>head.y-48&&centreOf(t)>head.x-4&&centreOf(t)<head.x+28&&/^(?:\d{1,2}|Нов\.?|Зам\.?|Изм\.?|Анн\.?)$/u.test(String(t.str).trim()))
   .map(t=>{
    const line=box.filter(o=>o!==t&&Math.abs(o.y-t.y)<5);
    const doc=docX!==null&&line.find(o=>Math.abs(centreOf(o)-docX)<30&&/\d/.test(o.str)&&!DATE.test(String(o.str).trim()));
    const date=line.find(o=>DATE.test(String(o.str).trim())&&dateValue(String(o.str).trim())&&(dateX===null||Math.abs(centreOf(o)-dateX)<40));
    return{change:t.str.trim(),...(doc?{doc:doc.str.trim()}:{}),...(date?{date:date.str.trim()}:{})}
   });
  // The latest change: the highest number, the row farthest from the line when there are no numbers.
  if(rows.length)out.revision=rows.reduce((a,b)=>Number(b.change)>Number(a.change)||(!Number(a.change)&&!Number(b.change))?b:a)
 }
 // The date of the sheet: the latest date of the signatures, in the column «Дата» below the change line.
 const dates=box.filter(t=>head&&t.y>head.y+4&&t.y<head.y+90&&DATE.test(String(t.str).trim())&&(dateX===null||Math.abs(centreOf(t)-dateX)<40))
  .map(t=>({s:t.str.trim(),v:dateValue(t.str.trim())})).filter(d=>d.v);
 if(dates.length)out.date=dates.reduce((a,b)=>b.v>a.v?b:a).s;
 return out
}

// The overall size of a view (rules of 24.10.2026): the dimension between the extreme extension lines of its direction —
// the outline of the part — not the largest number of the view (a reference size, a size of another view or a number of
// the table can be larger). Its dimensions keep one scale; the overall one spans all the others and the chain under it
// adds up to it. None spans them — no overall dimension is drawn: the largest number stays, as ambiguous.
// (`along`: only the dimensions along the title — a slanted view, its length along the flight, not the height of its
// posts across it, ГПЭС Ф135 «945»)
function overallOf(inside,segments,box,along=false){
 if(!segments?.length)return null;
 const {dimensionsOf}=require("./ai-scheme-extract");
 const near=segments.filter(q=>Math.max(q.a.x,q.b.x)>=box.x0&&Math.min(q.a.x,q.b.x)<=box.x1&&Math.max(q.a.y,q.b.y)>=box.y0&&Math.min(q.a.y,q.b.y)<=box.y1);
 const dims=dimensionsOf(inside,near).filter(d=>d.v>=100&&d.v<=30000);
 if(!dims.length)return null;
 const ratio=d=>d.v/(d.hi-d.lo),n=median(dims.map(ratio)),same=dims.filter(d=>Math.abs(ratio(d)-n)/n<=0.06);
 // (the length is along the member: not in a direction whose dimensions span under a third of the other's — the height
 // of a beam's section, ГПЭС К161 «200» against its run of «120 · 920 · 120» along it)
 const reachOf=f=>{const l=dims.filter(d=>d.flat===f);return l.length?Math.max(...l.map(d=>d.hi))-Math.min(...l.map(d=>d.lo)):0};
 const across=f=>!along&&reachOf(f)<0.3*reachOf(!f);
 let best=null;const dirs=along?[true]:[true,false];
 for(const flat of dirs){
  const list=same.filter(d=>d.flat===flat);if(!list.length||across(flat))continue;
  const lo=Math.min(...list.map(d=>d.lo)),hi=Math.max(...list.map(d=>d.hi)),tol=Math.max(1.5,(hi-lo)*0.01);
  const over=list.filter(d=>d.lo<=lo+tol&&d.hi>=hi-tol).sort((a,b)=>b.v-a.v)[0];
  // (and spans at least half of all the view's dimensions that way: two sizes of a plate at an end, of one scale, are no
  // overall size of a beam drawn shorter, ГПЭС К160 «130» at the end of «7480»)
  if(!over||list.length<2&&over.v<1000||over.hi-over.lo<0.5*reachOf(flat))continue;
  // The chain on another line between the same ends: its parts add up to the overall dimension.
  const chain=list.filter(d=>d!==over&&Math.abs(d.line-over.line)>1&&d.lo>=lo-tol&&d.hi<=hi+tol);
  const lines=new Map();for(const d of chain){const k=Math.round(d.line);lines.set(k,[...(lines.get(k)||[]),d])}
  const closes=[...lines.values()].some(g=>g.length>=2&&Math.abs(g.reduce((a,d)=>a+d.v,0)-over.v)<=Math.max(2,over.v*0.002));
  // One dimension alone in its direction is not confirmed by anything: kept, with the other numbers as candidates.
  if(!best||over.v>best.v)best={v:over.v,how:closes?"по крайним выносным линиям, цепочка сходится":list.length<2?"единственный размер вида — общий размер не подтверждён":"по крайним выносным линиям",...(list.length<2&&!closes?{weak:true}:{})}
 }
 // A long member drawn with a break (a railing, a beam «с разрывом»): its length is written at its true value over a
 // shortened drawing — off the scale of the view, drawn shorter than it. Spanning the extreme extension lines of its
 // direction and larger than the overall found, it is the length (a detail of a larger scale is drawn longer, not shorter).
 for(const flat of dirs){
  // (spanning the extension lines of the dimensions at the scale — a size of another view in the area, drawn shorter
  // too, runs past them: К161's «7360» over the area of К160)
  const all=dims.filter(d=>d.flat===flat);if(all.length<2)continue;const ends=same.filter(d=>d.flat===flat).length?same.filter(d=>d.flat===flat):all;
  const lo=Math.min(...ends.map(d=>d.lo)),hi=Math.max(...ends.map(d=>d.hi)),tol=Math.max(1.5,(hi-lo)*0.01);
  const broken=all.filter(d=>!same.includes(d)&&ratio(d)>n&&d.lo<=lo+tol&&d.hi>=hi-tol&&d.v>=1000).sort((a,b)=>b.v-a.v)[0];
  if(broken&&(!best||broken.v>best.v))best={v:broken.v,how:"по крайним выносным линиям, вид с разрывом"}
 }
 return best
}
// The texts of the mark columns of the «Спецификация» and «Требуется изготовить» tables (and the numbers of their rows):
// what is in a table is not a view.
function tableMarkCells(texts){
 const out=new Set();
 const take=(markH,top,right,edge=Infinity)=>{
  let last=null;
  for(const r of rowsOf(texts.filter(t=>t.y>top+4&&t.y<top+1600&&t.x>markH.x-60&&t.x<right))){
   if(last!==null&&r.y-last>80||r.items.some(t=>t.x<edge&&/^(Всего|Итого|Выборка|Ведомость)/u.test(t.str)))break;
   last=r.y;for(const t of r.items)if(Math.abs(t.x-markH.x)<60&&titleMarks(t.str)||/^\d+(?:[,.]\d+)?$/.test(String(t.str).trim()))out.add(t)
  }
 };
 for(const head of texts.filter(t=>/^Спецификац/u.test(t.str))){const {hdr,markH}=specHeader(texts,head);if(markH)take(markH,Math.max(...hdr.map(t=>t.y)),Math.max(...hdr.map(t=>t.x))+160)}
 for(const head of texts.filter(t=>reqHead(t,texts))){
  const hdr=texts.filter(t=>t.y>head.y&&t.y<head.y+70&&Math.abs(t.x-head.x)<260&&/^(Марка|Отправочная|Отп|марка|Кол(?!\.?\s*уч)|Масса|Вес|марки|[Вв]сех|шт|изготовить)/u.test(t.str));
  const markH=requiredMarkHead(hdr,head);if(markH)take(markH,Math.max(...hdr.map(t=>t.y)),markH.x+340,headerEdge(hdr))
 }
 return out
}
// A title written at a slant (a stair's railing drawn along its flight: ГПЭС Ф133 at 45°, Ф136 at −45°, its length
// «3228» under it): its view is drawn along it. The sheet is read turned so that the title reads level — only the texts
// written along it or across it (the view's own; the level texts are other views'), the segments turned with them, the
// other titles of the slant where they stand; its title and its area given back on the sheet as drawn.
const slanted=t=>{const a=Math.abs(t.angle||0)%90;return a>=10&&a<=80};
// (a text's middle on the sheet: along its own line)
const midOf=t=>{const b=-(t.angle||0)*Math.PI/180;return{x:t.x+Math.cos(b)*(t.width||0)/2,y:t.y+Math.sin(b)*(t.width||0)/2}};
function turnedSheet(title,texts,segments,titles,cells,w,h){
 const a=-(title.angle||0)*Math.PI/180,u={x:Math.cos(a),y:Math.sin(a)},dn={x:-u.y,y:u.x};
 const P=p=>({x:p.x*u.x+p.y*u.y,y:p.x*dn.x+p.y*dn.y}),back=p=>({x:p.x*u.x+p.y*dn.x,y:p.x*u.y+p.y*dn.y});
 const turn=an=>{let d=((an-(title.angle||0))%360+360)%360;return d>180?d-360:d};
 const own=t=>{const d=Math.abs(turn(t.angle||0))%90;return d<4||d>86};
 const mid=midOf,tx=texts.filter(t=>t!==title&&!cells.has(t)&&own(t)).map(t=>({...t,...P(t),angle:turn(t.angle||0)}));
 // (the other titles of the slant part it: the level ones are of views of level texts)
 const ts=titles.filter(o=>own(o.t)).map(o=>{const c=P(mid(o.t));return{...o,t:{...o.t,x:c.x-(o.t.width||0)/2,y:c.y,angle:0},page:o}});
 const sg=segments.map(q=>({...q,a:P(q.a),b:P(q.b)}));
 const corners=[{x:0,y:0},{x:w,y:0},{x:0,y:h},{x:w,y:h}].map(P);
 // (its area on the sheet: round its own texts and its title, else the turned area)
 const box=(b,inside)=>{const c=inside.length?[...inside.map(back),mid(title)]:[{x:b.x0,y:b.y0},{x:b.x1,y:b.y0},{x:b.x0,y:b.y1},{x:b.x1,y:b.y1}].map(back),xs=c.map(p=>p.x),ys=c.map(p=>p.y),pad=inside.length?30:0;
  return{x0:Math.round(Math.max(0,Math.min(...xs)-pad)),y0:Math.round(Math.max(0,Math.min(...ys)-pad)),x1:Math.round(Math.min(w,Math.max(...xs)+pad)),y1:Math.round(Math.min(h,Math.max(...ys)+pad))}};
 return{texts:tx,titles:ts,segments:sg,v:ts.find(o=>o.page.t===title),bottom:Math.max(...corners.map(p=>p.y))-40,at:mid(title),box,
  of:list=>list.filter(t=>own(t)).map(t=>({...t,...P(t),angle:turn(t.angle||0)}))}
}
// A group drawing — one view for several marks (ГПЭС К114–К118 on л. 111, К131 and К132 on л. 123) — writes the sizes
// that differ by mark on rows of their own, «для К114» at the end of the row (on its line run on, over it or under it).
// The length of a mark is its own row's: the longest of its rows — the overall size or the chain of the row added up —
// when it is as long as the member (at least 0.6 of the view's length: «305 · 305 для К131» is the place of a part).
// (a label sticks out past the edge of the view's area: К152, «для К152» 9 pt past it — `pool`, the texts round it)
// Its spans: the middle of a chain of its from end to end, the ends short — between the axes of the holes at its ends
// (К137 «300 · 6900 · 300», К140 «200 · 7100 · 200»: the holes of the drawing moved for each mark), with the ends and the
// line of the row (a view may hold two drawings, each with rows of its own). {lengths, spans} or null.
function markLengths(inside,segments,box,marks,length,pool=inside){
 const labels=pool.map(t=>{const m=/^для\s+(.+)$/u.exec(String(t.str).trim());const own=m?(titleMarks(m[1])||[]).filter(x=>marks.includes(x)):[];return own.length?{t,marks:own}:null}).filter(Boolean);
 // (a drawing of pieces joined end to end, each named over its piece — ГПЭС «Ф76, Ф77»: «Ф76» over the one of 8785,
 // «Ф77» over the one of 5195, «8785 · 5195» adding up to its «13980»)
 const pieceOf=t=>{const s=String(t.str).trim();return marks.includes(s)?s:null},pieces=labels.length?[]:pool.filter(pieceOf);
 if(!labels.length&&new Set(pieces.map(pieceOf)).size<marks.length)return null;
 const {dimensionsOf}=require("./ai-scheme-extract");
 const near=segments.filter(q=>Math.max(q.a.x,q.b.x)>=box.x0&&Math.min(q.a.x,q.b.x)<=box.x1&&Math.max(q.a.y,q.b.y)>=box.y0&&Math.min(q.a.y,q.b.y)<=box.y1);
 const rows=[];
 for(const d of dimensionsOf(inside,near)){const r=rows.find(r=>r.flat===d.flat&&Math.abs(r.c-d.line)<=1);if(r)r.dims.push(d);else rows.push({flat:d.flat,c:d.line,dims:[d]})}
 for(const r of rows){r.lo=Math.min(...r.dims.map(d=>d.lo));r.hi=Math.max(...r.dims.map(d=>d.hi));
  const chain=r.dims.slice().sort((a,b)=>a.lo-b.lo),joined=chain.every((d,k)=>!k||Math.abs(d.lo-chain[k-1].hi)<=1.5);
  r.v=Math.max(...r.dims.map(d=>d.v),joined?chain.reduce((a,d)=>a+d.v,0):0);
  const sum=chain.reduce((a,d)=>a+d.v,0),e0=chain[0].v,e1=chain[chain.length-1].v;
  if(joined&&chain.length>=3&&Math.max(e0,e1)<=sum*0.15)r.span={span:sum-e0-e1,a:e0,b:e1,c:Math.round(r.c*10)/10}}
 if(!labels.length){
  const L=Number(length)||0;
  // (the row adding up to it the closest: «8785 · 5195» to the extension lines of «13980», not «8740 · 5150» between its
  // end gaps)
  const total=r=>r.dims.reduce((a,d)=>a+d.v,0);
  for(const r of rows.slice().sort((p,q)=>Math.abs(total(p)-L)-Math.abs(total(q)-L))){const chain=r.dims.slice().sort((p,q)=>p.lo-q.lo),sum=total(r);
   if(chain.length!==marks.length||!chain.every((d,k)=>!k||Math.abs(d.lo-chain[k-1].hi)<=1.5)||!(Math.abs(sum-L)<=Math.max(2,L*0.01)))continue;
   const at=t=>r.flat?t.x+(t.width||0)/2:t.y,got={},used=new Map();
   for(const t of pieces){const k=chain.findIndex(d=>at(t)>=d.lo&&at(t)<=d.hi),m=pieceOf(t);if(k<0)continue;if(used.has(m)&&used.get(m)!==k){used.set(m,-1);continue}used.set(m,k);got[m]=chain[k].v}
   const ks=marks.map(m=>used.get(m));if(ks.every(k=>k>=0)&&new Set(ks).size===marks.length)return{lengths:got,spans:null}}
  return null}
 const out={},spans={};
 for(const l of labels){
  const b=l.t,flat=Math.abs(b.angle||0)<10,z=Number(b.size)||10,w=Number(b.width)||0;
  const [c,t0,t1]=flat?[b.y-z*0.36,b.x,b.x+w]:[b.x-z*0.36,Math.min(b.y,b.y-w*Math.sign(b.angle||1)),Math.max(b.y,b.y-w*Math.sign(b.angle||1))];
  // (the row whose line runs on to it — the shelf it is written on — before a row merely as near: «130» under the ends
  // of К151 a little nearer «для К151» than the line of «7870» drawn on under it)
  const reach=r=>t0>=r.hi-4?Math.max(...r.dims.map(d=>d.to??d.hi))>=t0-6:Math.min(...r.dims.map(d=>d.from??d.lo))<=t1+6;
  const row=rows.filter(r=>r.flat===flat&&Math.abs(r.c-c)<=z&&(t1<=r.lo+4&&r.lo-t1<=150||t0>=r.hi-4&&t0-r.hi<=150)).sort((p,q)=>reach(q)-reach(p)||Math.abs(p.c-c)-Math.abs(q.c-c))[0];
  if(row)for(const m of l.marks){out[m]=Math.max(out[m]||0,row.v);if(row.span&&row.v>=(Number(length)||0)*0.6&&!(spans[m]||[]).some(o=>o.c===row.span.c))(spans[m]=spans[m]||[]).push(row.span)}
 }
 for(const m of Object.keys(out))if(!(out[m]>=Math.max(1000,(Number(length)||0)*0.6)))delete out[m];
 return Object.keys(out).length||Object.keys(spans).length?{lengths:Object.keys(out).length?out:null,spans:Object.keys(spans).length?spans:null}:null
}
// The welded section «Св. I К1» written big under a section (055-2026 КМД л.23-26: the column's section, «К1» the type
// of the welded I-beam of the КМ) is a profile, not the title of a view of the mark К1: its data had gone to every
// member К1 of the scheme (297 on the engineer's scheme, 01.12.2026). A word of a rolled section just before it on its
// line — «Св.», «I» (in a CAD font «}»), «двутавр», «Сварной» — makes it a profile.
function profileBefore(t,texts){const sz=t.size||10;
 return texts.some(o=>o!==t&&Math.abs(o.y-t.y)<sz*0.4&&o.x<t.x&&t.x-(o.x+(o.width||0))<sz*1.2&&/^(?:Св\.?|Сб\.?|[}ｴI]|двутавр|сварной|св\.\s*двутавр\s*I?)$/iu.test(String(o.str).trim()))}
// A mark on the shelf of a leader — a thin line under it as long as it, a line from an end of that going off aside —
// names a member the leader points at, it is no title of a view: «П3-1» under the main view of 053 КМД л.17.1 (the
// lower part drawn under П3-2) took «Вид Б» for a view of П3-1 and its parts with it (08.12.2026).
function onLeaderShelf(t,segments){const sz=t.size||10,x0=t.x,x1=t.x+(t.width||0);
 const shelves=segments.filter(q=>Math.abs(q.a.y-q.b.y)<0.5&&(q.w||0)<1&&Math.min(q.a.y,q.b.y)>=t.y-1&&Math.min(q.a.y,q.b.y)<=t.y+sz*0.5&&
  Math.min(Math.max(q.a.x,q.b.x),x1)-Math.max(Math.min(q.a.x,q.b.x),x0)>=0.8*(x1-x0)&&Math.abs(q.a.x-q.b.x)<=(x1-x0)*1.8+sz);
 return shelves.some(h=>segments.some(q=>q!==h&&Math.abs(q.a.y-q.b.y)>=sz*0.5&&Math.abs(q.a.x-q.b.x)>=sz*0.3&&Math.hypot(q.a.x-q.b.x,q.a.y-q.b.y)>=sz&&
  [h.a,h.b].some(e=>[q.a,q.b].some(p=>Math.hypot(p.x-e.x,p.y-e.y)<1.5))))}
function assemblyViews(texts,w,h,med,segments=[]){
 // A mark in a table («Требуется изготовить», a «Спецификация») is a cell, not a view's title (ГПЭС Ф126: a sheet of
 // tables only gave a «view» with the mass of 1000 washers «16,361» for its level and the total «28884» for its length).
 const cells=tableMarkCells(texts);
 const all=texts.filter(t=>(horizontal(t)||slanted(t))&&t.size>=med*1.3&&!(t.x>w-700&&t.y>h-190)&&!cells.has(t))
  .map(t=>({t,marks:titleMarks(t.str)})).filter(x=>x.marks&&!profileBefore(x.t,texts)&&!onLeaderShelf(x.t,segments));
 // (a slanted title parts the sheet where its middle stands)
 const page={texts,segments,titles:all.map(o=>slanted(o.t)?{...o,t:{...o.t,x:midOf(o.t).x-(o.t.width||0)/2,y:midOf(o.t).y}}:o),h};
 const views=[];
 for(const v0 of all){
  // (a slanted title: the sheet turned to it)
  const f=slanted(v0.t)?turnedSheet(v0.t,page.texts,page.segments,all,cells,w,page.h):null;
  const v=f?f.v:v0,texts=f?f.texts:page.texts,segments=f?f.segments:page.segments,titles=f?f.titles:page.titles,h=f?f.bottom+40:page.h;
  const cx=v.t.x+v.t.width/2;
  // The view spans to halfway towards the neighbouring titles on the same band of the sheet.
  // (A title a little higher or lower and well aside — views drawn in steps, Ф15 and Ф16 — parts the sheet across too.)
  // (on the sheet as drawn, only when the higher view's drawing runs down past the lower title — a line of it, between its title and halfway,
  // crosses that height from well above it, not a leader by the title; a view ended above the lower title is above it,
  // not beside it: ГПЭС Ф137 over Ф140, whose «250» at its left end fell in Ф137's half)
  const ocx=o=>o.t.x+o.t.width/2,runsPast=(hi,lo)=>{const x0=Math.min(ocx(hi),(ocx(hi)+ocx(lo))/2),x1=Math.max(ocx(hi),(ocx(hi)+ocx(lo))/2),y=lo.t.y;
   return !segments.length||segments.some(q=>Math.min(q.a.y,q.b.y)<y-30&&Math.max(q.a.y,q.b.y)>y&&Math.max(q.a.x,q.b.x)>=x0&&Math.min(q.a.x,q.b.x)<=x1)};
  const aside=o=>Math.abs(o.t.y-v.t.y)<600&&Math.abs(ocx(o)-cx)>200&&(f||Math.abs(o.t.y-v.t.y)<120||(o.t.y<v.t.y?runsPast(o,v):runsPast(v,o)));
  const row=titles.filter(o=>o!==v&&(Math.abs(o.t.y-v.t.y)<120||aside(o)));
  // (a slanted view, of its own texts only: as far as a flight is long)
  const reach=f?800:420;
  let left=Math.max(cx-reach,...row.map(ocx).filter(x=>x<cx).map(x=>(x+cx)/2)),right=Math.min(cx+reach,...row.map(ocx).filter(x=>x>cx).map(x=>(x+cx)/2));
  const bottomOf=()=>{const below=titles.filter(o=>o.t.y>v.t.y+120&&!aside(o)&&ocx(o)>left&&ocx(o)<right).map(o=>o.t.y);
   // (A table under the view — «Требуется изготовить», «Выборка металла», a «Ведомость» — ends it: its «Итого» is not a size.)
   // (not one beside the drawing of the view: its lines run down past the table's head under the title — ГПЭС К176, the
   // column drawn the whole height of the sheet, «Требуется» and «Выборка металла» to the right of it ended it at a fifth)
   const past=t=>segments.some(q=>Math.abs(q.a.x-q.b.x)<1&&Math.abs((q.a.x+q.b.x)/2-cx)<=100&&Math.min(q.a.y,q.b.y)<t.y-40&&Math.max(q.a.y,q.b.y)>t.y+40);
   const tables=texts.filter(t=>t.y>v.t.y+60&&t.x+(t.width||0)>left&&t.x<right&&/^(Тре[бдв]уется|Выборка|Ведомость|Спецификац)/u.test(String(t.str))&&!past(t)).map(t=>t.y-(t.size||10)*1.5);
   return Math.min(h-40,...below,...tables)};
  let bottom=bottomOf();
  // (a view drawn wider than that — a beam of 5500 drawn 1700 pt long under its title, ГПЭС Ф48: its long level lines
  // under its title, not under a title beside it, run on to its ends — past halfway to that title when it stands far off
  // its own drawing, В174 by В177)
  // (again over the area so ended: the lines of a view under a title that ends it are not its, Ф74 under Ф72)
  // (not a column drawn upright between its levels: its level lines run on across the other views of the sheet, ГПЭС К62)
  const upright=new Set(texts.filter(t=>t.x>=left&&t.x<=right&&t.y>v.t.y&&t.y<bottom&&levelMm(t.str)!==null).map(t=>levelMm(t.str))).size>=2;
  if(!f&&!upright){const l0=left,r0=right,xs=row.map(ocx),g0=Math.max(-Infinity,...xs.filter(x=>x<cx)),g1=Math.min(Infinity,...xs.filter(x=>x>cx));
   for(let i=0;i<2;i++){const long=segments.filter(q=>Math.abs(q.a.y-q.b.y)<0.5&&Math.abs(q.a.x-q.b.x)>=200&&q.a.y>v.t.y&&q.a.y<bottom&&Math.min(q.a.x,q.b.x)<cx&&Math.max(q.a.x,q.b.x)>cx&&!xs.some(x=>Math.min(q.a.x,q.b.x)<x&&Math.max(q.a.x,q.b.x)>x)&&!(q.a.y>h-190&&Math.min(q.a.x,q.b.x)>w-700));
    left=Math.max(g0,Math.min(l0,...long.map(q=>Math.min(q.a.x,q.b.x)-30)));right=Math.min(g1,Math.max(r0,...long.map(q=>Math.max(q.a.x,q.b.x)+30)));bottom=Math.min(bottom,bottomOf())}}
  // (a slanted view: its own texts packed under its title — the next drawing of the slant lies past a gap of 300 pt,
  // ГПЭС Ф135 over Ф134 and Ф133)
  if(f){let last=v.t.y;for(const y of texts.filter(t=>t.x>=left&&t.x<=right&&t.y>v.t.y&&t.y<bottom).map(t=>t.y).sort((a,b)=>a-b)){if(y-last>300){bottom=y;break}last=y}}
  const inside=texts.filter(t=>t.x>=left&&t.x<=right&&t.y>v.t.y&&t.y<bottom&&!cells.has(t));
  // A level without its sign among other numbers of its line is a cell of a table: «17,156» — the mass of 1000 washers in
  // the «Ведомость метизов» under the view («+9,705» among the dimensions is a level).
  const tableNumber=t=>/^\d/.test(String(t.str).trim())&&levelMm(t.str)!==0&&texts.some(o=>o!==t&&Math.abs(o.y-t.y)<Math.max(3,(t.size||8)*0.4)&&Math.abs(o.x-t.x)<220&&
   /^\d+(?:[,.]\d+)?$/.test(String(o.str).trim())&&levelMm(o.str)===null);
  const levels=[...new Set(inside.filter(t=>levelMm(t.str)!==null&&!tableNumber(t)).map(t=>levelMm(t.str)))].sort((a,b)=>a-b);
  const dims=inside.map(t=>number(t.str)).filter(v=>v&&v>=300&&v<=30000);
  // (the turned sheet runs below naught)
  const box={x0:Math.round(left),y0:Math.round(f?v.t.y-30:Math.max(0,v.t.y-30)),x1:Math.round(right),y1:Math.round(bottom)};
  // A level title over a drawing at a slant (a brace drawn along its line, ГПЭС К114–К118 at 41°: its sizes written
  // along it, the level ones and the upright ones are its run and its rise): its sizes are read with the sheet turned to
  // them — its length is along it.
  let g=null,slope=0;
  if(!f){const sl=inside.filter(t=>slanted(t)&&number(t.str)),lv=inside.filter(t=>!slanted(t)&&number(t.str));
   if(sl.length>=4&&sl.length>lv.length){const n=new Map(),m=new Map();for(const t of sl){const a=Math.round((((t.angle||0)%90)+90)%90),r=Math.round(t.angle||0);n.set(a,(n.get(a)||0)+1);m.set(r,(m.get(r)||0)+1)}
    // (turned exactly by its lines: a dimension line is level to a hundredth of a degree, a text's angle is not)
    const a0=[...n.entries()].sort((p,q)=>q[1]-p[1])[0][0],lines=[];
    for(const q of segments){const dx=q.b.x-q.a.x,dy=q.b.y-q.a.y,l=Math.hypot(dx,dy);if(l<30||Math.min(q.a.x,q.b.x)<box.x0||Math.max(q.a.x,q.b.x)>box.x1||Math.min(q.a.y,q.b.y)<box.y0||Math.max(q.a.y,q.b.y)>box.y1)continue;
     const t=((-Math.atan2(dy,dx)*180/Math.PI)%90+90)%90;if(Math.abs(t-a0)<=3)lines.push([t,l])}
    lines.sort((p,q)=>p[0]-q[0]);let half=lines.reduce((s,x)=>s+x[1],0)/2,a=a0;for(const [t,l] of lines){half-=l;if(half<=0){a=t;break}}
    // (as its numbers read: along them, not across)
    const ref=[...m.entries()].sort((p,q)=>q[1]-p[1])[0][0];a+=90*Math.round((ref-a)/90);
    slope=Math.round(a*10)/10;g=turnedSheet({...v0.t,angle:a},page.texts,page.segments,all,cells,w,page.h)}}
  // (its lines run on along it past its texts, out of the level area: К192's «6440» to its top end over its title)
  const gin=g?g.of(inside):null,gbox=gin?.length?{x0:Math.min(...gin.map(t=>t.x))-600,y0:Math.min(...gin.map(t=>t.y))-40,x1:Math.max(...gin.map(t=>t.x+(t.width||0)))+600,y1:Math.max(...gin.map(t=>t.y))+40}:null;
  const [rin,rseg,rbox]=gbox?[gin,g.segments,gbox]:[inside,segments,box];
  const rdims=gbox?gin.map(t=>number(t.str)).filter(v=>v&&v>=300&&v<=30000):dims;
  const over=rdims.length?overallOf(rin,rseg,rbox,Boolean(f||gbox)):null;
  const length=over?over.v:rdims.length?Math.max(...rdims):null;
  const wide=t=>t.x+(t.width||0)>=rbox.x0-160&&t.x<=rbox.x1+160&&t.y>=rbox.y0-40&&t.y<=rbox.y1+40;
  const ml=v.marks.length>1?markLengths(rin,rseg,rbox,v.marks,length,(gbox?g.of(page.texts):texts).filter(t=>!cells.has(t)&&wide(t))):null,lengths=ml?.lengths;
  // (the rows of its marks over its title — a view of the holes drawn over it, its own rows over that: «60 · 7755 · 55
  // для К151», «50 · 7220 · 50 для К154» over «К151, К154» of ГПЭС л. 81 —: the spans of a mark none of its rows under
  // the title give, by a label naming it)
  let spans=ml?.spans;
  if(v.marks.length>1&&!f&&!gbox&&v.marks.some(m=>!spans?.[m])){
   const ub={x0:box.x0,y0:Math.max(0,v.t.y-250),x1:box.x1,y1:Math.round(v.t.y)},uin=texts.filter(t=>t.x>=left&&t.x<=right&&t.y>=ub.y0&&t.y<v.t.y&&!cells.has(t));
   const up=uin.length?markLengths(uin,segments,ub,v.marks,length,texts.filter(t=>!cells.has(t)&&t.x+(t.width||0)>=ub.x0-160&&t.x<=ub.x1+160&&t.y>=ub.y0&&t.y<v.t.y)):null;
   for(const m of v.marks)if(!spans?.[m]&&up?.spans?.[m])spans={...(spans||{}),[m]:up.spans[m]}}
  const others=[...new Set(rdims)].filter(x=>x!==length).sort((a,b)=>b-a);
  const how=over?over.how:length?"наибольшее число вида — общий размер не найден":"";
  let z0=levels.length>=2?levels[0]:null,z1=levels.length>=2?levels[levels.length-1]:null;
  // Only the top levels sit in the view (the bottom one is drawn by another view): the bottom is the level
  // written elsewhere on the sheet that matches the top minus the overall length.
  if(levels.length&&length>=2000&&(z0===null||z1-z0<length*0.5)){
   const top=levels[levels.length-1],est=top-length;
   const match=texts.map(t=>levelMm(t.str)).filter(v=>v!==null&&Math.abs(v-est)<=150).sort((a,b)=>Math.abs(a-est)-Math.abs(b-est))[0];
   if(match!==undefined){z0=match;z1=top}
   // (one level only, at the foot of the view — the bottom of a column standing on a beam, ГПЭС К176 «+5,830» —: its top
   // that much higher by the overall length, 5270 — +11,100 as the sections М1.5 «2-2» and М1.8 «11-11» draw it)
   else if(levels.length===1&&z0===null&&length<=30000){const lt=inside.filter(t=>levelMm(t.str)===top&&!tableNumber(t)),ys=inside.map(t=>t.y);
    if(lt.length&&lt.every(t=>t.y>=Math.min(...ys)+(Math.max(...ys)-Math.min(...ys))*0.75)){z0=top;z1=top+length}}
  }
  // (the bottom level of the view a detail over the member's foot — the table of a crane girder: 053 КМД л.22 П22-2
  // levels +13,630…+18,860 with «6830», its foot +12,030 = 18 860 − 6 830 written on the sheet (the top of П22-1); it
  // stood from +13,630 — or wholly lost —): the bottom is the top less the length when that level is written exactly)
  if(z0!==null&&z1!==null&&length>=2000&&z1-z0<length-300&&z1-z0>=length*0.5){const est=z1-length;
   if(texts.some(t=>levelMm(t.str)===est))z0=est}
  // (the top level of the view a detail over the member's end — a gusset, the bottom of a girt: 053 КМД л.29 П42 levels
  // +11,220…+18,940 with «7640» overall, its top +18,860 = 11 220 + 7 640 written among them; it stood to +18,980): the
  // top is the bottom plus the overall length when that sum is one of the view's levels)
  if(z0!==null&&z1!==null&&over&&length>=2000&&z1-z0>length+20&&z1-z0-length<=Math.max(300,length*0.05)&&levels.some(l=>Math.abs(l-(z0+length))<=5))z1=z0+length;
  // Its area on the sheet (points): the mark card shows this piece of the drawing.
  // The member's own section labelled in its view («□140х4» on the leader of the post Ф15): when it is the one rolled
  // section there.
  // (not a note's sentence that names one — «Поясные швы двутавров варить автоматом…», ГПЭС л. 115)
  const rolled=[...new Set(inside.filter(t=>{const v=String(t.str).trim();return v.length<=45&&v.split(/\s+/).length<=5&&ROLLED.test(profileWords(cyr(v)))&&!/^(уголок|L|∟)/iu.test(profileWords(cyr(v)))}).map(t=>normProfile(t.str)))];
  const at=f?f.at:{x:cx,y:v.t.y};
  views.push({marks:v.marks,title:v.t.str,title_at:{x:Math.round(at.x*10)/10,y:Math.round(at.y*10)/10},levels,z0_mm:z0,z1_mm:z1,length_mm:length,...(lengths?{lengths}:{}),...(spans?{spans}:{}),...(rolled.length===1?{profile:rolled[0]}:{}),...(how?{length_how:how}:{}),...(gbox?{slope}:{}),...((!over||over.weak)&&others.length?{length_candidates:[length,...others.slice(0,2)]}:{}),box:f?f.box(box,inside):box,...(f?{angle:Math.round(v0.t.angle)}:{})})
 }
 return views
}

// "Требуется / изготовить": Марка | Кол. | Масса марки | всех.
// The marks' column of «Требуется изготовить»: the «Отправочная (марка)» / «Марка» header nearest the title — the
// «Марка» of a «Спецификация» beside it is within reach too (К77); «Отправочная» lost by OCR leaves «марка».
// The right edge of a table's header: an «Итого» right of it is of the table beside (ГПЭС л. 123: «Итого:» of «Выборка
// металла» on the row of К140 ended the marks table there, and К140–К142 were lost).
// The title of the table of the marks to make: «Требуется изготовить», «Таблица отправочных марок» (OCR: «Тадлаца
// отправочных», «отпрабочных»), or the one word «Таблица» / «Гадлица» of it the reading left, over the header «Отпр.
// марка» (053 КМД л.44, л.45).
const reqHead=(t,texts)=>/^Тре[бдв]уется|^изготовить$|^Та[бдв]л[а-яё]{2,4}\s+отпра[бвд]очных|^отпра[бв]очных(?:\s+марок)?$/u.test(t.str)
 ||!!t.ocr&&/^[ТГ]а[бдв]л[а-яё]{2,4}$/u.test(String(t.str).trim())&&texts.some(o=>/^Отп/u.test(o.str)&&o.y>t.y&&o.y<t.y+70&&Math.abs(o.x-t.x)<120);
const headerEdge=hdr=>Math.max(...hdr.map(t=>t.x+(t.width||0)))+40;
function requiredMarkHead(hdr,head){
 const near=re=>hdr.filter(t=>re.test(t.str)).sort((a,b)=>Math.abs(a.x-head.x)-Math.abs(b.x-head.x))[0];
 return near(/^Марка|^Отправочная|^Отп/u)||near(/^марка$/u)
}
function requiredTable(texts){
 const out=[];
 // OCR of a pasted table often loses one of the two title words.
 // («Тредуется» — OCR of «б».)
 for(const head of texts.filter(t=>reqHead(t,texts)).filter((t,i,all)=>!all.slice(0,i).some(o=>Math.abs(o.y-t.y)<12&&Math.abs(o.x-t.x)<200))){
  // Only header words, so the first data row is not mistaken for part of the header.
  // («Кол.уч.» of the stamp next to it is not the count.)
  const hdr=texts.filter(t=>t.y>head.y&&t.y<head.y+70&&Math.abs(t.x-head.x)<260&&/^(Марка|Отправочная|Отп|марка|Кол(?!\.?\s*уч)|Масса|Вес|марки|[Вв]сех|шт|изготовить)/u.test(t.str));
  const markH=requiredMarkHead(hdr,head),qtyH=hdr.find(t=>/^Кол/u.test(t.str));
  if(!markH)continue;
  const massH=hdr.find(t=>/^марки/u.test(t.str)),allH=hdr.find(t=>/^[Вв]сех/u.test(t.str));
  const top=Math.max(...hdr.map(t=>t.y)),usedMarks=new Set();
  for(const row of rowsOf(texts.filter(t=>t.y>top+4&&t.y<top+900&&t.x>markH.x-60&&t.x<(qtyH?qtyH.x:markH.x+80)+260))){
   if(row.items.some(t=>t.x<headerEdge(hdr)&&/^(Всего|Итого)/u.test(t.str)))break;
   // A mark read by OCR in a taller box than the numbers of its row sits a few points off it.
   const markCell=row.items.find(t=>Math.abs(t.x-markH.x)<60&&titleMarks(t.str))||texts.filter(t=>!row.items.includes(t)&&!usedMarks.has(t)&&Math.abs(t.x-markH.x)<60&&Math.abs(t.y-row.y)<Math.max(6,(t.size||8)*0.5)&&titleMarks(t.str)).sort((a,b)=>Math.abs(a.y-row.y)-Math.abs(b.y-row.y))[0];
   // Without the "Кол." header (lost by OCR) the quantity is the first whole number right of the mark.
   const qty=qtyH?row.items.find(t=>Math.abs(t.x-qtyH.x)<40&&/^\d{1,4}$/.test(t.str))
    // (only when the mass follows it, so that a lone mass is not taken for a quantity).
    :markCell&&(n=>n.length>=2&&/^\d{1,2}$/.test(n[0].str)&&Number(n[1].str.replace(",","."))>=Number(n[0].str)?n[0]:null)(row.items.filter(t=>t.x>markCell.x+markCell.width&&t.x<markCell.x+200&&/^\d+(?:[,.]\d+)?$/.test(t.str)).sort((a,b)=>a.x-b.x));
   // A row whose mark OCR lost: its count still belongs to the mark of a one-mark sheet.
   if(!markCell&&qty&&qtyH){out.unnamed=(out.unnamed||0)+1;out.unnamedCount=Number(qty.str)}
   if(!markCell||!qty)continue;
   usedMarks.add(markCell);
   // The mass column is right of the quantity column; never take the quantity again.
   const number=t=>t!==qty&&t.x>qty.x+10&&/^\d+(?:[,.]\d+)?$/.test(t.str);
   const mass=massH?row.items.find(t=>number(t)&&Math.abs(t.x-massH.x)<30):qtyH?null:row.items.filter(number).sort((a,b)=>a.x-b.x)[0];
   // Only the mass of all pieces filled in («Вес, кг: марки | всех»): the mark weighs that over the count.
   const all=!mass&&allH&&row.items.find(t=>number(t)&&Math.abs(t.x-allH.x)<30);
   const count=Number(qty.str),kg=mass?Number(mass.str.replace(",",".")):all&&count?Math.round(Number(all.str.replace(",","."))/count*10)/10:null;
   // Where the row stands on the sheet (points): the window «Итог расстановки» shows it cut from the sheet, ringed.
   const rowEnd=Math.max(markCell.x+(markCell.width||0),...row.items.map(t=>t.x+(t.width||0))),hgt=Math.max(markCell.size||8,8);
   const at={x0:Math.round(markCell.x-4),y0:Math.round(Math.min(row.y,markCell.y)-hgt-2),x1:Math.round(rowEnd+4),y1:Math.round(Math.max(row.y,markCell.y)+4)};
   for(const mark of titleMarks(markCell.str))out.push({mark,count,mass_kg:kg,at,...(markCell.ocr?{ocr:true}:{})})
  }
 }
 return out
}

// The rows of «Требуется изготовить» as rows, whatever their marks read as: a table pasted as a picture in a CAD italic
// loses its marks to OCR («У83» read «583», «У84-3» «98-3», two rows of five with no mark at all) and its «Кол.» header
// (written upright) — ИР-71535 055-2026 КМД л.10, 04.12.2026 (the engineer: «ты должен полностью весь кмд прогнать»).
// Each row: the text in the marks' column (or none), its count (the first column of small whole numbers right of the
// marks), its mass (the next number), where it stands. Taken (requiredByOrder) only where the specification of the same
// sheet lists as many marks, in order.
function requiredRows(texts){
 // («Требуется» itself lost by OCR leaves «изготовить»: 053-2026 КМД л.2)
 const head=texts.find(t=>/^Тре[бдв]уется|^Та[бдв]л[а-яё]{2,4}\s+отпра[бвд]очных/u.test(t.str))||texts.find(t=>/^изготовить$/u.test(t.str))||texts.find(t=>reqHead(t,texts)&&/^[ТГ]а/u.test(t.str))
  // («Таблица» of «Таблица отправочных марок» lost by OCR leaves «отправочных», read «отпрабочных»: 053 КМД л.46)
  ||texts.find(t=>/^отпра[бв]очных(?:\s+марок)?$/u.test(t.str));if(!head)return[];
 const hdr=texts.filter(t=>t.y>head.y&&t.y<head.y+70&&Math.abs(t.x-head.x)<260&&/^(Марка|Отправочная|Отп|марка|Кол(?!\.?\s*уч)|Масса|Вес|марки|[Вв]сех)/u.test(t.str));
 const markH=requiredMarkHead(hdr,head);if(!markH)return[];
 const top=Math.max(...hdr.map(t=>t.y)),edge=headerEdge(hdr);
 const endT=texts.filter(t=>t.y>top&&t.y<top+900&&t.x>markH.x-60&&t.x<edge&&/^(Всего|Итого)/u.test(t.str)).sort((a,b)=>a.y-b.y)[0],bottom=endT?endT.y-4:top+400;
 const rows=rowsOf(texts.filter(t=>t.y>top+4&&t.y<bottom&&t.x>markH.x-60&&t.x<edge));
 const num=t=>/^\d+(?:[,.]\d+)?°?$/u.test(String(t.str).trim()),val=t=>t?Number(String(t.str).replace(",",".").replace("°","")):null;
 // The columns by their headers: «Кол.», the mass of a mark («марки», OCR's second «марка»), of all («Всех»); the count
 // without its header (written upright, lost) is the column of numbers between the marks and the mass of a mark.
 const qtyH=hdr.find(t=>/^Кол/u.test(t.str)),massH=hdr.filter(t=>/^марк[иа]$/u.test(t.str)&&t.x>markH.x+40).sort((a,b)=>a.x-b.x)[0],allH=hdr.find(t=>/^[Вв]сех/u.test(t.str));
 const at=(r,x)=>r.items.find(t=>num(t)&&Math.abs(t.x-x)<24);
 const cols=[];for(const r of rows)for(const t of r.items)if(num(t)&&t.x>markH.x+40&&(!massH||t.x<massH.x-15)){const c=cols.find(c=>Math.abs(c.x-t.x)<22);if(c)c.n++;else cols.push({x:t.x,n:1})}
 const qx=qtyH?qtyH.x:cols.sort((a,b)=>b.n-a.n)[0]?.x;
 return rows.map(r=>{const used=new Set([qx,massH?.x,allH?.x].filter(v=>v!==undefined).map(x=>at(r,x)).filter(Boolean));
   const mark=r.items.find(t=>Math.abs(t.x-markH.x)<60&&!used.has(t)),q=qx!==undefined?at(r,qx):null,m=massH?at(r,massH.x):null,all=allH?at(r,allH.x):null;
   let count=q&&/^\d{1,3}$/.test(String(q.str).trim())?Number(q.str):null;
   // the count lost: the mass of all over the mass of a mark, when it comes out whole
   if(count===null&&val(m)>0&&val(all)>0){const k=val(all)/val(m);if(Math.abs(k-Math.round(k))<0.02&&Math.round(k)>=1&&Math.round(k)<=200)count=Math.round(k)}
   const x1=Math.max(...r.items.map(t=>t.x+(t.width||0))),h=Math.max(...r.items.map(t=>t.size||8));
   return{text:mark?String(mark.str):"",count,mass_kg:val(m),at:{x0:Math.round(markH.x-30),y0:Math.round(r.y-h-2),x1:Math.round(x1+4),y1:Math.round(r.y+4)}}}).filter(r=>r.count!==null||r.mass_kg!==null)
}
// The rows of «Требуется» whose marks OCR lost or misread get their marks: in order from the specification of the same
// sheet (as many marks as rows), where what OCR made of a mark does not say another; else each row by itself — the one
// mark the sheet names elsewhere (its stamp «П120-П145», its views) whose digits are those read («1121» — П121: the П
// read as «1»).
function requiredByOrder(texts,required,spec,known=new Set(),titled=[]){
 const rows=requiredRows(texts);if(!rows.length||required.length>=rows.length)return required;
 // (the stamp's title in order — «Колонна П1-1, П2-1» — where the specification is not read)
 const fromSpec=[...new Set(spec.map(e=>e.mark).filter(Boolean))],marks=fromSpec.length===rows.length||!titled.length?fromSpec:[...new Set(titled)];
 const digits=v=>String(v).replace(/\D/g,"");
 const tail=v=>(/-(\d{1,3})$/u.exec(String(v).trim())||[])[1];
 const fits=(r,m)=>!r.text||!digits(r.text)||(tail(r.text)?tail(r.text)===tail(m):digits(m).endsWith(digits(r.text).slice(1))||digits(r.text).endsWith(digits(m).slice(-2)));
 const make=(r,mark,how)=>required.find(x=>x.mark===mark)||{mark,count:r.count,mass_kg:r.mass_kg,at:r.at,ocr:true,[how]:true,...(r.text?{read_as:r.text}:{})};
 if(marks.length===rows.length&&rows.every((r,i)=>fits(r,marks[i])))return rows.map((r,i)=>r.count===null?null:make(r,marks[i],"by_order")).filter(Boolean);
 const pool=[...new Set([...marks,...known])].filter(m=>/^[А-ЯЁ]{1,3}\d/u.test(m)),taken=new Set(required.map(x=>x.mark)),got=rows.map(()=>null);
 rows.forEach((r,i)=>{const d=digits(r.text);if(!d)return;
  const hit=pool.filter(m=>!taken.has(m)&&(digits(m)===d.slice(1)||digits(m)===d)&&(!tail(r.text)||tail(r.text)===tail(m)));
  if(hit.length===1){got[i]=hit[0];taken.add(hit[0])}});
 // Rows between two marks of one run («П123» … «П126» with two rows between): the marks between, where the sheet names
 // them — numbered marks are listed in order (053-2026 КМД л.31: П124, П125 lost or read «25»).
 const run=m=>{const x=/^([А-ЯЁ]{1,3})(\d{1,4})$/u.exec(m||"");return x?{p:x[1],n:+x[2]}:null};
 for(let i=0;i<rows.length;i++){if(!got[i])continue;let j=i+1;while(j<rows.length&&!got[j])j++;if(j>=rows.length||j===i+1)continue;
  const a=run(got[i]),b=run(got[j]);if(!a||!b||a.p!==b.p||b.n-a.n!==j-i)continue;
  const between=Array.from({length:j-i-1},(_,t)=>a.p+(a.n+t+1));
  if(between.every((m,t)=>pool.includes(m)&&!taken.has(m)&&fits(rows[i+1+t],m)))between.forEach((m,t)=>{got[i+1+t]=m;taken.add(m)})}
 const out=[...required];rows.forEach((r,i)=>{if(got[i]&&r.count!==null)out.push(make(r,got[i],"by_digits"))});
 // Rows still without a mark (their cell read as nothing or as letters — «ПУ» of П71) against the marks of the
 // specification no row has: the one mark of that very mass; else the one row and the one mark left, their masses not
 // saying otherwise. 053 КМД л.44: П71 — 2 of 111 kg.
 {const named=new Set(out.map(x=>x.mark)),own=r=>out.some(x=>x.at&&r.at&&Math.abs(x.at.y0-r.at.y0)<3||x.mark===r.text);
  const free=rows.filter((r,i)=>!got[i]&&r.count!==null&&!own(r)&&!titleMarks(markDigits(r.text||""))),left=spec.filter(e=>e.mark&&!named.has(e.mark)&&/^[А-ЯЁ]{1,3}\d/u.test(e.mark));
  const kg=e=>Math.round(e.mass_kg||0);
  for(const r of free){const hit=left.filter(e=>!named.has(e.mark)&&kg(e)>0&&kg(e)===Math.round(r.mass_kg||0));
   if(hit.length===1&&free.filter(o=>Math.round(o.mass_kg||0)===kg(hit[0])).length===1){out.push(make(r,hit[0].mark,"by_mass"));named.add(hit[0].mark);r.done=true}}
  const f2=free.filter(r=>!r.done),l2=left.filter(e=>!named.has(e.mark));
  if(f2.length===1&&l2.length===1&&(!kg(l2[0])||!f2[0].mass_kg||Math.abs(kg(l2[0])-f2[0].mass_kg)<=Math.max(2,f2[0].mass_kg*0.02)))out.push(make(f2[0],l2[0].mark,"by_rest"))}
 return out.length>required.length?out:required
}

// КМ "Ведомость элементов": the first cell holds the mark, the row the profile and steel.
function elementTable(texts){
 const title=texts.find(t=>/^Ведомость элементов/u.test(t.str));
 if(!title)return[];
 // The table sits beside a drawing: only what is right of its «Марка» column and below its title is the table.
 const head=texts.filter(t=>/^Марка$/u.test(t.str.trim())&&t.y>title.y&&t.y<title.y+120&&Math.abs(t.x-title.x)<600).sort((a,b)=>a.y-b.y)[0];
 const area=head?texts.filter(t=>t.x>=head.x-40&&t.y>title.y):texts;
 const out=[];
 for(const row of rowsOf(area)){
  const first=row.items[0];if(!first)continue;
  // A mark without a number («Рр», «Рн» — rails of a wall) in the «Марка» column is a mark too.
  const word=head&&Math.abs(first.x-head.x)<60&&/^[А-ЯЁ][а-яё]{1,2}$/u.test(first.str.trim())&&!/^(?:Поз|Лист|Вид|Узел|Ось|См)$/u.test(first.str.trim());
  const marks=titleMarks(first.str)||(word?[first.str.trim()]:null);if(!marks)continue;
  const cells=row.items.slice(1).filter(horizontal);
  // Profiles are often split into a symbol and a size: "ｴ" + "50Ш2".
  const joined=cells.map(t=>t.str);let profile="";
  for(let i=0;i<joined.length&&!profile;i++){
   const pair=(joined[i]+" "+(joined[i+1]||"")).trim();
   if(/^(?:ｴ|I)\s*\d{2}[БКШМ]\d?$/u.test(pair))profile=pair.replace(/^ｴ/u,"I").replace(/\s+/g,"");
   else if(SIZE.test(joined[i]))profile=joined[i].replace(/^ｴ/u,"I").replace(/^[-−—]\s*t?\s*/u,"−").replace(/\s*([хx×])\s*/gu,"$1")
  }
  const steel=(joined.find(s=>STEEL.test(s))||"").replace(/\s+/g,"");
  if(profile||steel)for(const mark of marks)out.push({mark,profile,steel,y:first.y,x:first.x})
 }
 // A mark of several parts is written one part per line round the mark's row, each with its position number:
 // «1 −t20 х 380», «2 −t25 х 290». The parts from position 1 on are one group; the group goes to the mark whose row
 // is inside it. A rolled section among them is the profile (a beam with plates), plates alone a welded section.
 const cell=t=>horizontal(t)&&SIZE.test(t.str.trim())&&(!head||t.x>head.x+120);
 const parts=area.filter(cell).sort((a,b)=>a.y-b.y).map(t=>({t,pos:area.find(p=>/^\d$/.test(p.str.trim())&&Math.abs(p.y-t.y)<5&&p.x<t.x&&t.x-p.x<70)?.str.trim()||""}));
 const groups=[];
 for(const p of parts){const g=groups[groups.length-1];if(g&&p.pos&&p.pos!=="1"&&p.t.y-g.y1<40){g.items.push(p.t);g.y1=p.t.y}else groups.push({y0:p.t.y,y1:p.t.y,items:[p.t]})}
 const size=t=>t.str.trim().replace(/^ｴ/u,"I").replace(/^[-−—]\s*t?\s*/u,"−").replace(/\s*[хx×]\s*/gu,"×");
 for(const g of groups){
  if(g.items.length<2)continue;
  const r=out.filter(r=>r.y>=g.y0-6&&r.y<=g.y1+6).sort((a,b)=>Math.abs(a.y-(g.y0+g.y1)/2)-Math.abs(b.y-(g.y0+g.y1)/2))[0];if(!r)continue;
  const list=g.items.map(size),rolled=list.find(x=>!/^−/u.test(x));
  r.profile=rolled||"Сварной "+list.join(", ")
 }
 return out.map(({y,x,...r})=>r)
}

// "Спецификация на отправочный элемент": per mark the main profile (the longest rolled section of its group)
// and the mass of the mark. Groups end with "1% на сварку"; "обратно К1" takes the profile of К1.
// The I-beam sign comes from a symbol font as "}" or "ｴ": "} 30Ш2" is I30Ш2; the channel sign of the same fonts as «~»:
// «~ 12» is [12, the angle sign as «{»: «{ 50х5» is L50х5.
// (an expanded sheet «ПВ510х2380» — the decks В167–В172 054 КМД л.19–34: the section of the row was left empty, the card
// said «сечение не прочитано» — the engineer, 02.01.2027)
const ROLLED=/двутавр|швеллер|уголок|труба|^Тр\s*\.|^Гн|[□▢]\s*\d|^∟|^L\s*\d|^\[|^~\s*\d{1,2}(?:[УПАЭЛС]|\s|$)|^\{\s*\d{2,3}\s*[хx×]\s*\d|^I\s*\d|ｴ|^[}]?\s*\d{2}[БКШМП]\d?$|^Св\.?\s*I?\s*\d{2}\s*[БКШ]|^ПВ\s*\d{3}(?!\d)/iu;
const LOOK={T:"Т",p:"р",P:"Р",x:"х",X:"Х",H:"Н",K:"К",M:"М",a:"а",e:"е",o:"о",c:"с",B:"В",C:"С",y:"у"};
const cyr=str=>String(str).replace(/(^|[^A-Za-z])([A-Za-z]{1,3})(?=[\d.\s]|$)/g,(m,pre,w)=>pre+(w==="L"||w==="I"?w:[...w].map(c=>LOOK[c]||c).join("")));
// OCR digits of the italic in a size: «&» is 4, «О» 0, «б» 6, «З» 3 («Тр.1&0х&» is Тр.140х4); «Сварной двутавр 50ШС2»,
// «Двутавр сварной 50Ш2», «Св. двутавр 40КС2» (and the reading «орнойдвутавр») are welded I-beams «Св.I…».
const ocrDigits=d=>d.replace(/&/g,"4").replace(/[Оо]/g,"0").replace(/б/g,"6").replace(/З/g,"3");
const sizeDigits=v=>v.replace(/[0-9&ОобЗ]{1,4}(?:[хx×][0-9&ОобЗ]{1,4}){1,2}/gu,m=>/\d/.test(m)?ocrDigits(m):m)
 .replace(/(^|[\s.I])([0-9&ОобЗ]{2})(?=[БКШМ]С?\d)/u,(m,a,d)=>/[\d&ЗО]/.test(d)?a+ocrDigits(d):m);
// OCR of an italic CAD font reads «в» as «б» and the «дв» of «двутавр» as «Об»: «Обутавр 35Ш2», «шбеллер 20», «уголак 160х14».
// («тавр» alone is a T-section and stays.) A box sign of a font read as a letter: «Тр.r140х4», «Тр.з160х5» are «Тр.□…»;
// «Тр.3120х5» is «Тр.□120х5» (a «3» before three digits: no tube is 3120 across, it was drawn through the walls);
// «Трубаr140х4» is «Тр.□140х4» too — a square tube 140×140×4 (ГПЭС К96, the engineer, 27.10.2026: «это профильная труба 140х140х4»).
// A monorail beam «балка 24М» is the I-beam 24М (ГОСТ 19425). A welded I-beam «Св I50 ШС2» is «Св.I50ШС2»; OCR digits of a designation: «IЗОК1» is I30К1, its italic «1» read as
// «Т» («Сборной двутавр &5ШСТ» is Св.I45ШС1); «Дбутодр» is «двутавр».
const PROFILE_WORDS=[[/^(?:С[вб]арно[йо]?|[Сс][вбё]\.)\s*К([\dбБ]{1,2})$/u,(m,a)=>"Св.двутавр К"+a.replace(/[бБ]/gu,"6")],[/^(?:\S*рной\s*|[СсCc6][вбёВ]?\.?\s*)?[дДО0оа][вбё]\s?ут[ао][вбёд]р\s*\.?\s*(К\d{1,2})$/iu,"Св.двутавр $1"],[/^(?:\S*рной\s*[дО0о]?[вбё]\s?ут[ао][вбёд]р|двутавр\s*сварной|(?:С[вбё]|6)\.?\s*[дДО0оа]?[вбё]\s?ут[ао][вбёд]р)\s*(?=[0-9&ОЗ])/iu,"Св.I"],[/^Св\.?\s*I?\s*([0-9&ОЗ]{2})\s*([БКШ]С?)([\dТЗ])(?:\s+\d)?$/iu,(m,a,b,c)=>"Св.I"+ocrDigits(a)+b+(c==="Т"?"1":c==="З"?"3":c)],[/^I\s*([0-9ЗОо]{2,3})\s*([БКШМ]С?)([\dТ])$/u,(m,a,b,c)=>"I"+a.replace(/З/g,"3").replace(/[Оо]/g,"0")+b+(c==="Т"?"1":c)],[/^[дО0оа][вбё]\s?ут[ао][вбёд]р/iu,"двутавр"],[/^[бБ6]ал[кх][аи]\s*(?=\d{2}\s*М)/u,"двутавр "],[/^ш[вб]ел+ер/iu,"швеллер"],[/^(?:[ПГLШ∟]?\s*угол[оа]к|Чгол[оа]к)/iu,"уголок"],[/^Труба\s*(?:профильная\s*)?(?:[rгзо0□▢](?=\s*\d{2,3}\s*[хx×])|3(?=\d{3}\s*[хx×]))/iu,"Тр.□"],[/^(Тр\.?|Гн\.?)\s*(?:[rгзо0](?=\s*\d{2,3}\s*[хx×])|3(?=\d{3}\s*[хx×]))/u,"$1□"]];
const profileWords=str=>{const v=PROFILE_WORDS.reduce((v,[re,w])=>v.replace(re,w),String(str).trim());return/^(?:Тр|Гн|I|L|\[|[−–—-]|Св\.I)|двутавр|швеллер|уголок|труба/iu.test(v)?sizeDigits(v):v};
function normProfile(str){
 let s=profileWords(cyr(str)).replace(/\s*(?:\([^)]*\)?|С\d{3}(?:-\d)?\))\s*$/u,"").replace(/^Сб\.?\s*/iu,"").trim();
 s=s.replace(/^двутавр\s*/iu,"I").replace(/^[ｴ}]\s*/u,"I").replace(/^~\s*(?=\d)/u,"[").replace(/^\{\s*(?=\d)/u,"L").replace(/^(\d{2}[БКШМП]\d?)$/u,"I$1").replace(/^швеллер\s*/iu,"[").replace(/^уголок\s*/iu,"L").replace(/^∟\s*/u,"L");
 return s.replace(/\s+/g,"").replace(/^(I|Св\.I)(\d{2,3}[БКШМ]С?)Т$/u,"$1$21")
}
// A text of the «Сечение» column that is a section: a rolled profile, a plate «−220х10», a sheet, a bar (its size: the
// steel «(С255)» after it is not one — «двутавр С255» is a name whose size OCR lost). A bare size has two digits before
// its «х» («2х4» is what is left of «□120х4», not a section).
const sectionLike=str=>{const t=profileWords(cyr(String(str||"")));return/\d/.test(t.replace(/\(?\s*С\d{3}(?:-\d)?\s*\)?/gu,""))&&(ROLLED.test(t)||/^[−–—-]\s*t?\s*\d{1,4}\s*[хx×]\s*\d|^\d{2,4}\s*[хx×]\s*\d|лист|круг|^[Øø∅]|полоса|квадрат|арматур|профнастил|рифл/iu.test(t))};
// The row «1% на сварку» that closes the parts of a mark (OCR: «сборку», «но сборку», «на сборки.», the «1%» alone or
// «19%»).
const WELD_ROW=/н[ао]\s+с[вб][ао]р[кх][уи]|^\d{1,2}\s*%/iu;
// The groups of rows of a specification, one a mark: up to and including each «1% на сварку» (left of the length column:
// «29%» in the masses is a «294» read badly); a row «Все позиции по …» («Все детали по В60»), «обратно …», «позиции 2, 3 по Ф17» opens the
// group of the next mark even without the weld row before it, and a row that is a whole mark («Ф85 | подобна Ф78, все
// позиции по Ф78 | 317») is a group of its own.
function specGroups(rows,{lenX=Infinity,whole=()=>false,single=()=>false}={}){
 const groups=[];let cur=[];
 for(const r of rows){
  const one=whole(r)||single(r);
  // (On the line: «позиции» and «6,7 по Ф60», «1 | на | сборку» may be read apart.)
  const line=r.items.slice().sort((a,b)=>a.x-b.x).map(t=>t.str).join(" "),left=r.items.filter(t=>t.x<lenX).sort((a,b)=>a.x-b.x).map(t=>t.str).join(" ");
  if(cur.length&&(one||/(?:позиции|детали)\s+по|обратн[ао]|по\s+марке|по[дб]о[дб]н|позиции\s+[\d,\s-]+\s+по/iu.test(line))){groups.push(cur);cur=[]}
  cur.push(r);if(one||r.items.some(t=>t.x<lenX&&WELD_ROW.test(t.str))||WELD_ROW.test(left)){groups.push(cur);cur=[]}
 }
 if(cur.length)groups.push(cur);
 return groups
}
// A row that is a whole mark: «подобна …» (OCR: «пободна», «побобна»), or «все позиции по …» with the mark in the row itself or
// after «обратна» (its mark lost by the reading: «обратна Ф60, все позиции по Ф60 | 546» of Ф61), without «кроме».
// The positions a mark made like another does not have: «все поз. по В2 кроме дет. поз. 8, 9» of В3 054 КМД л.1 — the
// parts of В2 without its gusset «8» and angle «9» (531 кг and 5 of the welds, В2 538). Before, В3 stood with both, the
// angle «9» in the cleat of the beam at its flange (26.12.2026) — `exceptOf`, `partsBut`, `parts_except`.
const exceptOf=line=>{const m=/кроме\s+(?:дет(?:\.|алей|али)?\s*)?(?:поз(?:\.|иций|иции|ицию)?\s*)?((?:\d{1,2}\s*(?:[,;-]|и)\s*)*\d{1,2})(?![\d,.]*\d)/iu.exec(String(line||"")),out=[];if(!m)return out;
 for(const x of m[1].split(/[,;]|и/u)){const r=/^\s*(\d{1,2})(?:\s*-\s*(\d{1,2}))?\s*$/.exec(x);if(r)for(let k=Number(r[1]);k<=Number(r[2]||r[1])&&out.length<60;k++)out.push(k)}return out};
const partsBut=(parts,e)=>parts.filter(p=>!(e.parts_except&&p.pos!=null&&e.parts_except.includes(Number(p.pos)))).map(p=>({...p}));
const wholeRow=(r,isLabel)=>{const line=r.items.map(t=>t.str).join(" ");return!/кроме/iu.test(line)&&(/по[дб]о[дб]н/iu.test(line)||/(?:позиции|детали)\s+по/iu.test(line)&&(r.items.some(isLabel)||/обратн/iu.test(line)))};
// A length of the «Длина» column, its italic digits as OCR reads them («&130» is 4130).
const lenText=(r,lenH)=>{const t=r.items.find(t=>Math.abs(t.x-lenH.x)<40&&/^[\d&ОобЗ]{2,5}$/u.test(t.str)&&/\d[^\d]*\d|\d{2}/.test(t.str));return t&&{...t,str:ocrDigits(t.str)}};
// A section the reading left as a bare size «140х4» (its box sign lost): what its mass per metre says it is — a square
// tube A×A×s (about 4s(A−s) mm² of steel), an angle A×A×s (s(2A−s)) or a plate A×s — within 12 %.
function bareSection(sec,kgPerM){
 const m=/^(\d{2,3})\s*[хx×]\s*(\d{1,2}(?:[,.]\d)?)$/u.exec(String(sec).trim());if(!m||!(kgPerM>0))return null;
 const a=Number(m[1]),t=Number(m[2].replace(",","."));if(t*2>=a)return null;
 // (Rolled angles are no thinner than a twentieth of their leg, tubes than a fiftieth of their side: «250х6» is a plate.)
 const k=.00785,kinds=[["□",4*t*(a-t)*k],["L",t*(2*a-t)*k]].filter(([sign])=>a/t<=(sign==="L"?20:50));
 const best=kinds.map(([sign,w])=>({sign,d:Math.abs(w-kgPerM)/kgPerM})).sort((x,y)=>x.d-y.d)[0];
 return best&&best.d<=.12?best.sign+m[1]+"х"+m[2]:null
}
// A tube «Тр.180х5» whose box sign the reading lost (055 КМД л.30 У112): a square tube when the mass of one part by its
// length is that of a square tube A×A×s, within 6 %, and not that of a round one.
function tubeBox(sec,kg,len){
 const m=/^(Тр\.?\s*)(\d{2,3})\s*[хx×]\s*(\d{1,2}(?:[,.]\d)?)$/u.exec(String(sec).trim());if(!m||!(kg>0)||!(len>0))return sec;
 const a=Number(m[2]),t=Number(m[3].replace(",",".")),per=kg/len*1000,sq=4*t*(a-t)*.00785,rd=Math.PI*(a-t)*t*.00785;
 return Math.abs(per-sq)<=sq*.06&&Math.abs(per-rd)>rd*.1?"Тр.□"+m[2]+"х"+m[3]:sec}
// The header of a «Спецификация» table under its title: the words of its columns, «Марка», «Сечение», «Длина».
// The title stands over the middle of the table, so «Марка» may be some 300 left of it (К76: 124); the marks' column is
// the «Марка» nearest left of «Сечение» (another table's header farther left is not it; «Марка стали» is right of it).
// Header words only: the first data row sits right under them («т», «н» of «Кол-во» alone: «Тр.160х5» is a row).
// (The words of a table beside it, «Требуется изготовить», are left of its «Марка» and not its header.)
// (The italic «Марка» of a sheet in curves read by OCR with its last letter wrong, «Маркс», «Марко»: the header all the same.)
const markRead=t=>!!t.ocr&&/^Марк[сеоo]$/u.test(String(t.str).trim());
// (The «Сечение» of such a sheet cut by the edge of the picture OCR read it from: «Сече.», «Сечен» — the header too.)
const secRead=t=>/^Сечение/u.test(t.str)||!!t.ocr&&/^Сеч[а-яё]{1,4}\.?$/u.test(String(t.str).trim());
function specHeader(texts,head){
 // (not the words of the title's own line right of it — «Спецификация стали углеродистой марки С245»: its «марки» is
 // no header of the mass of a mark; 053 КМД л.43)
 const words=texts.filter(t=>t.y>head.y-2&&t.y<head.y+80&&t.x>head.x-320&&t.x<head.x+900&&!(t!==head&&t.x>head.x&&Math.abs(t.y-head.y)<0.6*(head.size||12))&&
  (/^(Марка|Поз|№|Сечение|Длина|Кол|Масса|шт|общ|элем|марки|мм|стали|Примечание|дет|всех)|^[тн]\.?$/iu.test(t.str)||markRead(t)||secRead(t)));
 const secH=words.filter(secRead).sort((a,b)=>Math.abs(a.x-head.x)-Math.abs(b.x-head.x))[0];
 const markH=secH&&words.filter(t=>(/^Марка$/u.test(t.str)||markRead(t))&&t.x<secH.x&&secH.x-t.x<260).sort((a,b)=>b.x-a.x)[0];
 const lenH=secH&&words.filter(t=>/^Длина/u.test(t.str)&&t.x>secH.x).sort((a,b)=>a.x-b.x)[0];
 // (The header is the lines of «Сечение» up to its «Примечание»: words of a table beside it are not.)
 const noteH=lenH&&words.filter(t=>/^Примечание/u.test(t.str)&&t.x>lenH.x).sort((a,b)=>a.x-b.x)[0];
 const x1=noteH?noteH.x+(noteH.width||60)+40:Infinity;
 return markH&&lenH?{hdr:words.filter(t=>t.x>markH.x-30&&t.x<x1&&t.y<secH.y+2.5*(secH.size||12)),markH,secH,lenH,noteH}:{hdr:words}
}
// A specification ends where the next table under it begins: «Требуется изготовить» (its «изготовить» alone when OCR lost
// the first word), «Выборка металла», «Ведомость …» — under the width of the table (its header), not only its first
// columns; a table beside it is not.
const tableEnd=(texts,top,markH,hdr)=>Math.min(top+1600,...texts.filter(t=>t.y>top+4&&t.y<top+1600&&t.x>markH.x-60&&t.x<Math.max(...hdr.map(h=>h.x))+60&&(t.specEnd||/^(Тре[бдв]уется|Выборка|Ведомость)|^изготовить$/u.test(t.str))).map(t=>t.y-(t.size||10)));
// The cells of the «Сечение» column the reading left empty or unreadable, in rows that have a length: OCR reads them
// again one by one (a pasted table in a CAD italic: «Тр.□160х5» doubted as a whole by Tesseract and dropped).
function specCells(texts){
 const out=[];
 for(const head of texts.filter(t=>/^Спецификац/u.test(t.str))){
  const {hdr,markH,secH,lenH}=specHeader(texts,head);
  if(!markH)continue;
  const top=Math.max(...hdr.map(t=>t.y)),rows=[];
  const end=tableEnd(texts,top,markH,hdr);
  for(const r of rowsOf(texts.filter(t=>t.y>top+4&&t.y<end&&t.x>markH.x-60&&t.x<lenH.x+60))){if(rows.length&&r.y-rows[rows.length-1].y>80)break;rows.push(r)}
  // The column: from the right of the position numbers to the length column.
  const pos=rows.flatMap(r=>r.items).filter(t=>/^\d{1,2}$/.test(t.str)&&t.x<secH.x-15&&t.x>markH.x+20),w=t=>t.width||String(t.str).length*(t.size||8)*0.55;
  const x0=pos.length?Math.max(...pos.map(t=>t.x+w(t)))+3:secH.x-Math.max(20,lenH.x-secH.x-w(secH)),x1=lenH.x-3;
  for(const r of rows){
   const len=lenText(r,lenH);if(!len)continue;
   const sec=r.items.filter(t=>t.x>=x0-5&&t.x<x1).map(t=>t.str).join(" ");if(sectionLike(sec))continue;
   // One line high: a length the reading took with the row under it is taller than its font.
   const s=Math.min(len.size||10,median(r.items.map(t=>t.size||10))*1.15);out.push({kind:"section",x:x0,y:r.y-s*1.15,w:x1-x0,h:s*1.45})
  }
  // A row of numbers right of the length (the count, the masses) with neither its section nor its length read: both read
  // again («1 | 198,5 | 199» of «двутавр 25Ш1 4502»).
  const kol=hdr.filter(t=>/^(т|Кол)/u.test(t.str)&&t.x>lenH.x).sort((a,b)=>a.x-b.x)[0],lx1=kol?kol.x-6:lenH.x+(lenH.width||30)+20;
  for(const r of rowsOf(texts.filter(t=>t.y>top+4&&t.y<(rows.length?rows[rows.length-1].y+4:top)&&t.x>markH.x-60&&t.x<lenH.x+260))){
   const nums=r.items.filter(t=>t.x>lx1-4&&/^\d+(?:[,.]\d+)?$/.test(t.str));
   if(nums.length<2||lenText(r,lenH)||r.items.some(t=>t.x<lx1&&(t.x>=x0-5&&sectionLike(t.str)||/позиц|детали\s+по|обратн|по[дб]о[дб]н|н[ао]\s+с[вб]|%/iu.test(t.str))))continue;
   const s=median(nums.map(t=>t.size||10));
   out.push({kind:"section",x:x0,y:r.y-s*1.15,w:x1-x0,h:s*1.45},{kind:"length",x:x1,y:r.y-s*1.15,w:lx1-x1,h:s*1.45})
  }
  // A group of rows (up to its «1% на сварку») without its mark: the mark column read again across the middle of the group
  // (a row «подобна Ф106, все позиции по Ф106» is a group too).
  const isLabel=t=>Math.abs(t.x-markH.x)<45&&titleMarks(t.str);
  const groups=specGroups(rows,{lenX:lenH.x-10,whole:r=>wholeRow(r,isLabel)});
  const mx1=pos.length?Math.min(...pos.map(t=>t.x))-3:secH.x-40;
  for(const g of groups){
   if(g.length<2&&!(g.length===1&&wholeRow(g[0],()=>true))||g.some(r=>r.items.some(isLabel)))continue;
   const s=Math.max(...g.flatMap(r=>r.items).map(t=>t.size||10)),mid=(g[0].y+g[g.length-1].y)/2;
   out.push({kind:"mark",x:markH.x-25,y:mid-s*1.3,w:mx1-(markH.x-25),h:s*2.2})
  }
 }
 // A row of «Требуется изготовить» with its numbers and without its mark.
 for(const head of texts.filter(t=>reqHead(t,texts))){
  const hdr=texts.filter(t=>t.y>head.y&&t.y<head.y+70&&Math.abs(t.x-head.x)<260&&/^(Марка|Отправочная|Отп|марка)/u.test(t.str));
  const markH=requiredMarkHead(hdr,head);if(!markH)continue;
  const top=Math.max(...hdr.map(t=>t.y));
  for(const row of rowsOf(texts.filter(t=>t.y>top+4&&t.y<top+900&&t.x>markH.x-60&&t.x<markH.x+340))){
   if(row.items.some(t=>/^(Всего|Итого)/u.test(t.str)))break;
   const nums=row.items.filter(t=>t.x>markH.x+40&&/^\d+(?:[,.]\d+)?$/.test(t.str));
   if(nums.length<2||texts.some(t=>Math.abs(t.x-markH.x)<60&&Math.abs(t.y-row.y)<8&&titleMarks(t.str)))continue;
   const s=nums[0].size||10,x1=Math.min(...nums.map(t=>t.x))-4;
   out.push({kind:"mark",x:markH.x-30,y:row.y-s*1.3,w:x1-(markH.x-30),h:s*1.7})
  }
 }
 return out
}
// A cell read again holds what its column holds: a section, or a mark of one shipping element (OCR digits of the
// italic: «Вб6» is В66, «КЗ» К3, «ФО» Ф0). Returns the text taken, or null.
// (The italic capital of a mark read as a small letter: «в7» in the mark column is В7.)
const markDigits=str=>String(str).replace(/\s+/g,"").replace(/^([А-ЯЁа-яё][А-ЯЁ]{0,2})([0-9бЗОо]{1,4})$/u,(m,a,b)=>a.toUpperCase()+b.replace(/б/g,"6").replace(/З/g,"3").replace(/[Оо]/g,"0"));
// A box or angle sign read as a letter before a bare size («а 140х4», «В 120х4»): the size, its kind by its mass.
const cellAccept={length:str=>{const v=ocrDigits(String(str).replace(/\s+/g,""));return/^\d{2,5}$/.test(v)?v:null},section:str=>{const bare=/^\S\s+(\d{2,3}\s*[хx×]\s*\d{1,2})$/u.exec(String(str).trim());return bare&&!sectionLike(str)?bare[1]:sectionLike(str)?str:null},// (The cell of a mark of «Требуется» that took the count beside it, its number not read on the page: «П82 4» is П82 —
 // a mark of two digits or more; «пб 7» is П67, its letter and digit set apart.)
 mark:str=>{const one=/^(\S+\d\d)\s+\d{1,3}$/u.exec(String(str).trim()),v=markDigits(one&&titleMarks(markDigits(one[1]))?one[1]:str),m=titleMarks(v);return m&&m.length===1?v:null}};
// A specification pasted as a picture (its header read by OCR): the area of the table, from its title to its last row,
// for the rules of its cells (specGrid).
function specPictures(texts){
 const out=[],w=t=>t.width||String(t.str).length*(t.size||8)*0.55;
 for(const head of texts.filter(t=>/^Спецификац/u.test(t.str))){
  const h=specHeader(texts,head);if(!h.markH||!(h.secH.ocr||h.lenH.ocr))continue;
  const top=Math.max(...h.hdr.map(t=>t.y)),right=h.noteH?h.noteH.x+w(h.noteH)+50:Math.max(...h.hdr.map(t=>t.x+w(t)))+60,rows=[];
  for(const r of rowsOf(texts.filter(t=>t.y>top+4&&t.y<top+1600&&t.x>h.markH.x-60&&t.x<right))){if(rows.length&&r.y-rows[rows.length-1].y>80)break;rows.push(r)}
  const end=Math.min(tableEnd(texts,top,h.markH,h.hdr),(rows.length?rows[rows.length-1].y:top)+40),x0=h.markH.x-70,y0=head.y-4;
  out.push({...h,top,rect:{x:x0,y:y0,w:right-x0,h:end-y0}})
 }
 return out
}
// Kilograms in a metre of a section of a specification: a plate «−65х6» by its sizes, a rolled one by the sortament
// (the global base); null when it is not known.
function kgPerMetre(section){
 const p=/^[−–—-]\s*(\d{1,4}(?:[,.]\d)?)\s*[хx×]\s*(\d{1,4}(?:[,.]\d)?)$/u.exec(section);
 if(p)return Number(p[1].replace(",","."))*Number(p[2].replace(",","."))*7.85e-3;
 if(!globalKb){try{globalKb=require("./ai-global-kb").createGlobalKnowledge()}catch{return null}}
 const r=globalKb.findProfile(section,{});return r&&r.mass_kg_m>0?r.mass_kg_m:null
}
// What a cell of numbers holds as the italic is read: «&» 4, «О» 0, «б» 6, «З» 3, «!» 1, and a cell «Ш» or «И» alone
// is «11» (two slanted ones, ГПЭС К26: the count 11 of поз. 6, поз. 11).
// (The italic «4» alone in its cell read as the letter «А» — «А», «А.» under «Кол.», «№ поз.», «всех»: 053 КМД л.47.)
const cellDigits=s=>{const v=ocrDigits(String(s||"").replace(/\s+/g,"")).replace(/!/g,"1");return/^[ШИ]$/u.test(v)?"11":/^[АA][.,]?$/u.test(v)?"4":v};
// A length: whole millimetres — a gap of the italic read as a sign between its digits («14:0», «14-0», «14.0» of 140) is
// none.
const cellLength=s=>{const v=cellDigits(s).replace(/[)\]|.,:;]+$/u,""),j=/^(\d{1,3})[.,:-](\d{1,3})$/u.exec(v);
 return j&&(j[1]+j[2]).length<=5?Number(j[1]+j[2]):/^\d{2,5}$/.test(v)?Number(v):null};
// The masses a cell may be: as read, or with the comma it lost when it has none («403» of 40,3; «03» of 0,3); unit is
// the last digit's, for the rounding.
// (A mass with the number of the next cell read into it, its comma lost — «28,7 575» of 28,7 and 57,5 — is the first.)
const cellMasses=s0=>{const two=/^(\d+[.,]\d{1,2})\s+\d{2,4}$/u.exec(String(s0||"").trim()),s=two?two[1]:s0,v=cellDigits(s).replace(/[)\]|]+$/u,"").replace(/^(\d+)[.,]$/u,"$1");
 if(/^\d+[,.]\d+$/.test(v))return[{v:Number(v.replace(",",".")),unit:10**-v.split(/[,.]/)[1].length}];
 if(!/^\d+$/.test(v))return[];
 const lost=v.length>=2?[{v:Number(v)/10,unit:0.1,comma:true}]:[];return v.length>=2&&v[0]==="0"?lost:[{v:Number(v),unit:1},...lost]};
// The sections a cell may be: as read, its angle sign read as «1» («1125х10» is ∟125×10), a bare size without its dash
// (a plate) or an angle; each with its kilograms in a metre.
function cellSections(s){
 // (The steel after a size, its bracket or its letter lost: «50х22 С255)», «190х10 0255)», «500х40 35-3)».)
 const t=profileWords(cyr(String(s||"").trim().replace(/(\d{2,4}\s*[хx×]\s*\d{1,3})\s+\(?\s*[СC0О]?\s*\d{2,3}(?:\s*-\s*\d)?\s*\)?$/u,"$1")));if(!/\d/.test(t))return[];
 // (the italic «4» of a plate's size read «&»: «-&60х16» is −460×16, 053 КМД л.46)
 const n=ROLLED.test(t)?normProfile(t):t.replace(/\s*\([^)]*\)?\s*$/u,"").replace(/^[—–-]\s*/u,"−").replace(/\s+/g,"").replace(/^(−?)([\d&]{2,4})(?=[хx×]\d)/u,(m,a,b)=>a+b.replace(/&/g,"4"));
 // (and «\» for the italic «4»: «250х1\» is −250×14)
 const out=[n],bare=/^(1?)(\d{2,4}[хx×]\d{1,3}(?:[хx×]\d{1,2})?)$/u.exec(cellDigits(n).replace(/(\d)\\/g,"$14"));
 if(bare){if(bare[1]&&/^\d{2,3}[хx×]/u.test(bare[2]))out.push("L"+bare[2]);out.push("−"+bare[1]+bare[2],"L"+bare[1]+bare[2])}
 // (the letter of an I read as «0»: «Дбутавр 2502» is I25Б2, I25Ш2 or I25К2 — its mass says which)
 const ib=/^I(\d{2})[0О](\d)$/u.exec(n);if(ib)for(const k of "БШК")out.push("I"+ib[1]+k+ib[2]);
 return[...new Set(out)].filter(sectionLike).map((section,i)=>({section,kgm:kgPerMetre(section),alt:i>0}))
}
// The section a note cuts the part from («из ∟125х10 отб.», its sign read as «1», «[»): kilograms in its metre.
const sourceKgm=note=>{const m=/из\s*\S?\s*(\d{2,3})\s*[хx×]\s*(\d{1,2})(?:\s*[хx×]\s*(\d{1,2}))?(?!\d)/u.exec(String(note||"").replace(/&/g,"4"));
 return m?kgPerMetre("L"+m[1]+"х"+m[2]+(m[3]?"х"+m[3]:"")):null};
// The readings of one row of the grid that agree: the mass of one part (as read or with its comma) is its section's
// kilograms in a metre × its length, within 4 % and the rounding of the mass (by the section the note cuts it from, if
// any). Of those that agree the nearest, then the surest. None — a length one digit off what was read that alone agrees
// within 3 % (the mass of the row repairs it: by_mass); else in each cell the value most readings give (a known
// section before one the base does not know). The count: as read, else the mass of all over that of one.
// The numbers one digit off a number as read: each digit put in, changed or dropped in turn.
function digitEdits(str){const vs=new Set();
 for(let i=0;i<=str.length;i++)for(const d of [..."0123456789",""])for(const v of [str.slice(0,i)+d+str.slice(i),str.slice(0,i)+d+str.slice(i+1)])if(/^[1-9]\d{0,4}$/.test(v)&&v!==str)vs.add(v);
 return vs}
function pickRow(row){
 const all=col=>[...(row.old[col]?[row.old[col]]:[]),...(row.reads[col]||[]).filter(Boolean)];
 const secs=all("section").flatMap(c=>cellSections(c.str).map(v=>({...v,conf:c.confidence})));
 const lens=all("length").map(c=>({v:cellLength(c.str),conf:c.confidence,str:cellDigits(c.str).replace(/[^\d]/g,"")})).filter(c=>c.v!==null);
 const parts=all("part").flatMap(c=>cellMasses(c.str).map(m=>({...m,conf:c.confidence-(m.comma?3:0)})));
 const src=all("note").map(c=>sourceKgm(c.str)).find(Boolean)||null,kgmOf=s=>src&&/^L/.test(s.section)?src:s.kgm;
 const off=(kgm,L,m,share)=>Math.abs(kgm*L/1000-m.v)/(m.v*share+m.unit/2);
 // (Each value by the readings that give it, the best first; then by prefer.)
 const vote=(list,key,prefer=()=>0)=>{const m=new Map();for(const c of list){const k=key(c),e=m.get(k)||{c,score:0};e.score+=Math.max(1,c.conf);m.set(k,e)}
  return[...m.values()].sort((a,b)=>b.score-a.score||prefer(b.c)-prefer(a.c)).map(e=>e.c)};
 const out={pos:null,count:null,count2:null,all:null};
 // (A position changed by a revision: «13 изм.»; none is 0 — an empty cell's «О» read in it, ГПЭС В1–В4.)
 for(const col of ["pos","count","count2"]){const b=vote(all(col).map(c=>({v:cellDigits(String(c.str).replace(/\s*изм\.?$/u,"")),conf:c.confidence})).filter(c=>/^[1-9]\d{0,2}$/.test(c.v)),c=>c.v)[0];if(b)out[col]=Number(b.v)}
 {const b=vote(all("all").flatMap(c=>cellMasses(c.str).filter(m=>!m.comma).map(m=>({...m,conf:c.confidence}))),c=>c.v)[0];if(b)out.all=b}
 const totals=all("all").flatMap(c=>cellMasses(c.str));
 const counted=m=>{if(out.count!==null||!m)return out;
  const ks=totals.map(t=>{const n=t.v/m.v-(out.count2||0),k=Math.round(n);return{k,e:Math.abs(n-k)/Math.max(1,k)}}).filter(x=>x.k>=1&&x.e<=0.06).sort((a,b)=>a.e-b.e);
  return ks.length?{...out,count:ks[0].k,count_by_mass:true}:out};
 // (A shaped sheet — «ф.л.» in its note — weighs less than its outline: its mass says neither its length nor its
 // size. −460×16 of 470 at 20,8 kg came out 370 long, −405×16 of 470 at 20 kg — 410.)
 const shaped=all("note").some(c=>/(?:^|[\s,;])ф\.?\s*л\.?(?:$|[\s,;])/iu.test(String(c.str)));
 let best=null;
 for(const s of secs){const kgm=kgmOf(s);if(!kgm||shaped&&/^−/u.test(s.section))continue;
  for(const l of lens)for(const m of parts){const e=off(kgm,l.v,m,0.04);if(e>1)continue;
   const score=-e*100+s.conf+l.conf+m.conf-(s.alt?5:0);if(!best||score>best.score)best={score,s,l,m}}}
 // (A rolled section weighs its metre times its length to the last digit written: of two readings of the length that
 // differ, neither giving that mass — «2765» and «2185» of an ∟90×8 of 30,4 kg —, the length one digit off one of them
 // that gives it — 2785 —, when one alone does, or the one more readings come to. 053 КМД л.47 П84.)
 if(best&&!/^−/u.test(best.s.section)&&lens.length>=2&&!lens.some(c=>lens.some(o=>o!==c&&o.v===c.v))){const kgm=kgmOf(best.s),m=best.m,exact=L=>Math.abs(kgm*L/1000-m.v)<=m.unit/2+m.v*0.0012;
  if(!lens.some(c=>exact(c.v))){const by=new Map();
   lens.forEach((c,k)=>{for(const v of new Set(digitEdits(c.str)))if(/^[1-9]\d{1,4}$/.test(v)&&v.length===c.str.length&&exact(Number(v))){const f=by.get(v)||new Set();f.add(k);by.set(v,f)}});
   const r=[...by].map(([v,f])=>({v:Number(v),n:f.size})).sort((a,b)=>b.n-a.n);
   if(r.length&&(r.length===1||r[0].n>r[1].n))return{...counted(m),section:best.s.section,length:r[0].v,part:m,sure:true,by_mass:true,length_by_mass:true}}}
 // (The mass of one rolled part a digit off what its metre and length give — «33,6» of an ∟90×8 of 3095, 33,8 —, the
 // mass of all its pieces saying which: 68 is two of 33,8, not of 33,6. 053 КМД л.43 П70.)
 if(best&&!/^−/u.test(best.s.section)&&out.count&&out.all&&best.m.unit<=0.1){const m=best.m,u=m.unit,n=out.count+(out.count2||0),ex=Math.round(kgmOf(best.s)*best.l.v/1000/u)*u,fmt=v=>v.toFixed(u<1?Math.round(-Math.log10(u)):0);
  const a=fmt(m.v),b=fmt(ex),one=a.length===b.length&&[...a].filter((ch,i)=>ch!==b[i]).length===1,allOf=v=>Math.abs(Math.round(v*n/out.all.unit)*out.all.unit-out.all.v)<out.all.unit/2;
  if(one&&allOf(ex)&&!allOf(m.v))best={...best,m:{...m,v:Number(b),read:m.v,by_all:true}}}
 if(best)return{...counted(best.m),section:best.s.section,length:best.l.v,part:best.m,sure:true,...(best.m.by_all?{part_by_all:true}:{})};
 // (The mass of one part: one that the count makes the mass of all, when both are read — «80» of «8,0» for 1 and 8.)
 const fit=out.count!==null&&out.all?parts.filter(m=>Math.abs(m.v*(out.count+(out.count2||0))-out.all.v)<=out.all.v*0.06+out.all.unit/2):[];
 const s=vote(secs,c=>c.section,c=>(kgmOf(c)?2:0)+(c.alt?0:1))[0]||null,l=vote(lens,c=>c.v)[0]||null,m=vote(fit.length?fit:parts,c=>c.v,c=>c.comma?0:1)[0]||null;
 // (One digit off: each one put in, changed or dropped in turn, by each known section the cell may be.)
 // (Only once its cells were read again at both slants, by a section read surely, and when no two readings of the length
 // agree surely — «900» read so four times stays, its mass «113» of 141,3 is what is off; of two lengths that fit, the one
 // more readings come to — «140» from «150» and «10» over «1450» with the mass «27» from «150» alone.)
 // (A plate whose outline is lighter than the part — «−70х16» of 540 is 4,7 kg, the part 22,6 — lost the first digits of
 // its width, the thin italic «4» with its dash: a fuller reading of the cell that ends in the digits read, of the same
 // thickness, whose outline is not lighter than the part, is it — «−470х16» read once among «70х16», 053 КМД л.46.)
 const plateOf=x=>/^−(\d{1,4})[хx×](\d{1,3})$/u.exec(x&&x.section||""),heavy=(a,L,mv)=>a[1]*a[2]*L*7.85e-6>=mv.v*0.97-mv.unit/2;
 let light=false;
 if(s&&l&&m){const a=plateOf(s);
  if(a&&!(fit.length?fit:parts).some(p=>heavy(a,l.v,p))){const full=vote(secs.filter(c=>{const b=plateOf(c);return b&&b[2]===a[2]&&b[1].length>a[1].length&&b[1].endsWith(a[1])&&heavy(b,l.v,m)}),c=>c.section)[0];
   if(full)return{...counted(m),section:full.section,length:l.v,part:m,sure:false,section_fuller:true};light=true}}
 // (such a plate with no fuller reading is `light` — its section is read again —, unless one digit put into its size
 // gives its mass below; its length is not bent to the mass of the outline read)
 const fits=new Map();
 if(!light&&!shaped&&(row.reads["length"]||[]).length>=2&&!lens.some(c=>c.conf>=90&&lens.some(o=>o!==c&&o.conf>=90&&o.v===c.v)))lens.forEach((c,k)=>{const vs=new Set();
  for(let i=0;i<=c.str.length;i++)for(const d of [..."0123456789",""])for(const v of [c.str.slice(0,i)+d+c.str.slice(i),c.str.slice(0,i)+d+c.str.slice(i+1)])if(/^[1-9]\d{1,4}$/.test(v))vs.add(v);
  for(const v of vs)for(const sv of secs.filter(x=>kgmOf(x)&&x.conf>=50))for(const mv of parts)if(off(kgmOf(sv),Number(v),mv,0.03)<=1){
   const key=v+"|"+mv.v;if(!fits.has(key))fits.set(key,{len:Number(v),m:mv,secs:[],by:new Map()});const f=fits.get(key);f.secs.push(sv);f.by.set(k,Math.max(1,c.conf))}});
 const ranked=[...fits.values()].map(f=>({...f,score:[...f.by.values()].reduce((a,b)=>a+b,0)})).sort((a,b)=>b.score-a.score);
 if(ranked.length&&(ranked.length===1||ranked[0].score>ranked[1].score)){const f=ranked[0],sec=vote(f.secs,c=>c.section,c=>c.alt?0:1)[0];
  return{...counted(f.m),section:sec.section,length:f.len,part:f.m,sure:true,by_mass:true}}
 // (A plate's size one digit off — «−10х20» of −140×20, its «4» lost in the italic, read doubted each time —: each digit
 // put in, changed or dropped in turn in its width or its thickness, by the length every reading gives and a mass of one
 // part the count makes that of all; taken when one alone agrees within 3 %. A section read surely stays — «−500х40» with
 // its mass «113» of 141,3.)
 if(!shaped&&(row.reads.section||[]).length>=2&&!all("section").some(c=>c.confidence>=50)&&lens.length>=2&&lens.every(c=>c.v===lens[0].v)){
  const L=lens[0].v,got=new Map(),ms=fit.length?fit:out.count!==null&&out.all?[]:parts;
  for(const c of all("section")){const p=/^[−–—-]?\s*(\d{1,4})\s*[хx×]\s*(\d{1,3})(?!\d)/u.exec(cellDigits(String(c.str).trim()));if(!p)continue;
   for(const k of [1,2])for(const v of digitEdits(p[k])){const sec="−"+(k===1?v:p[1])+"х"+(k===2?v:p[2]);
    for(const mv of ms)if(off(kgPerMetre(sec),L,mv,0.03)<=1){const key=sec+"|"+mv.v,f=got.get(key)||{sec,m:mv,score:0};f.score+=Math.max(1,c.confidence);got.set(key,f)}}}
  // (the width before the thickness, as a plate is written: «−10х280» is not it)
  const r=[...got.values()].filter(f=>{const [w,t]=f.sec.slice(1).split("х").map(Number);return w>=t});
  if(r.length===1)return{...counted(r[0].m),section:r[0].sec,length:L,part:r[0].m,sure:true,by_mass:true,section_by_mass:true}}
 // (Of the masses the cell may be, the one near its section × its length when the other is far off: «28» of 2,8 for a
 // −50×22 of 350 — 3,0 by its sizes, a chamfer off.)
 let mass=m;
 if(!fit.length&&s&&l&&kgmOf(s)&&m){const w=kgmOf(s)*l.v/1000,near=parts.filter(p=>Math.abs(p.v/w-1)<=0.15).sort((a,b)=>Math.abs(a.v/w-1)-Math.abs(b.v/w-1));
  if(near.length&&Math.abs(m.v/w-1)>1)mass=near[0]}
 // (A section whose metre the base does not know — «Ст.лист −2..20» — cannot be checked: read with its length, it is taken.)
 if(light)return{...counted(m),section:s.section,length:l.v,part:m,sure:false,light:true};
 return{...counted(mass),section:s?s.section:null,length:l?l.v:null,part:mass,sure:Boolean(s&&l&&!secs.some(kgmOf)&&!/\d{2,4}\s*[хx×]\s*\d/u.test(s.section))}
}
// The rules of a table drawn in lines (a sheet in curves, not a pasted picture) that its picture did not give: a vertical
// line of the sheet between the first and the last rule found, as long as the lines of the rules found are (0,6 of their
// median — a rule broken by the rows that join its columns: «Поз. 1, 2, 4 по марке П78», «На сварку 1 %») and 6 pt or
// more from each of them. 053 КМД л.46 (П78–П81): the rule between «Длина» and «Масса поз.» was not found — the length
// took the mass of one part into its column («1001» of 100 and 1, «47020» of 470 and 20).
function vectorRules(rules,segments,rect){
 const xs=rules&&rules.xs||[];if(xs.length<3||!segments||!segments.length)return rules;
 const y0=rect.y,y1=rect.y+rect.h,groups=[];
 for(const s of segments){if(!s||!s.a||!s.b||Math.abs(s.a.x-s.b.x)>0.6)continue;const x=(s.a.x+s.b.x)/2;if(x<xs[0]-2||x>xs[xs.length-1]+2)continue;
  const a=Math.max(y0,Math.min(s.a.y,s.b.y)),b=Math.min(y1,Math.max(s.a.y,s.b.y));if(b-a<3)continue;
  let g=groups.find(g=>Math.abs(g.x-x)<=1.5);if(!g)groups.push(g={x,runs:[]});g.runs.push([a,b])}
 for(const g of groups){let sum=0,end=-Infinity;for(const [a,b] of g.runs.sort((p,q)=>p[0]-q[0]))if(b>end){sum+=b-Math.max(a,end);end=b}g.len=sum}
 const found=groups.filter(g=>xs.some(x=>Math.abs(x-g.x)<=2.5)).map(g=>g.len).sort((a,b)=>a-b);if(found.length<3)return rules;
 const ref=found[Math.floor(found.length/2)],add=groups.filter(g=>g.len>=ref*0.6&&g.len>=40&&xs.every(x=>Math.abs(x-g.x)>=6)).sort((a,b)=>b.len-a.len),out=xs.slice();
 for(const g of add)if(out.every(x=>Math.abs(x-g.x)>=6))out.push(Math.round(g.x));
 return out.length===xs.length?rules:{...rules,xs:out.sort((a,b)=>a-b),added:out.length-xs.length}
}
// The cells of a specification pasted as a picture, by the rules of its table (tableRules of ai-ocr): its columns named
// by the words of its header — the position left of «Сечение», «Длина», the counts «т», «н» (under «Кол-во»), the
// masses of one part and of all (under «Масса»), the note — and its rows between the rules under the header, each cell
// with what the reading of the whole picture put in it. need: the cells of the rows whose readings do not agree, to be
// read again one by one (reads, then pickRow).
function specGrid(table,{xs,rowsIn},texts){
 const {hdr,markH,secH,lenH,top,rect}=table,w=t=>t.width||String(t.str).length*(t.size||8)*0.55,mid=t=>t.x+w(t)/2;
 const cols=[];for(let i=0;i+1<xs.length;i++)if(xs[i+1]-xs[i]>=8)cols.push({x0:xs[i],x1:xs[i+1],role:null});
 const colAt=x=>cols.find(c=>x>=c.x0&&x<c.x1),sec=colAt(mid(secH)),len=colAt(mid(lenH));
 if(!sec||!len||sec===len)return null;
 sec.role="section";len.role="length";
 for(const t of hdr){const c=colAt(mid(t));if(!c||c.role)continue;
  if(t===markH)c.role="mark";
  else if(c.x1<=sec.x0+1&&/^(№|[Пп]оз|дет)/u.test(t.str))c.role="pos";
  else if(c.x0>=len.x1-1)c.role=/^т\.?$/u.test(t.str)?"count":/^н\.?$/u.test(t.str)?"count2":/^дет/u.test(t.str)?"part":/^(всех|общ)/iu.test(t.str)?"all":/^(марки|элем)/u.test(t.str)?"markMass":/^Примечание/u.test(t.str)?"note":null}
 // (Columns under «Кол-во» and «Масса» whose own words the reading lost: in their order.)
 for(const [re,roles] of [[/^Кол/u,["count","count2"]],[/^Масса/u,["part","all","markMass"]]]){const h=hdr.find(t=>re.test(t.str));if(!h)continue;
  const under=cols.filter(c=>c.x0>=len.x1-1&&c.x1>h.x-20&&c.x0<h.x+w(h)+20);for(const r of roles)if(!under.some(c=>c.role===r)){const c=under.find(c=>!c.role);if(c)c.role=r}}
 // (The counts left of «Сечение» — «Марка | № поз. | Кол. т | н | Сечение | Длина | Масса поз. | всех | марки» of a КМД
 // sheet, 053 КМД л.46 — when no column right of the length took them: the columns under «Кол.» there, in their order;
 // the letters «т», «н» under it are small and the reading of a sheet in curves loses them.)
 let leftCount=false;
 if(!cols.some(c=>c.role==="count")){const h=hdr.find(t=>/^Кол/u.test(t.str)&&mid(t)<sec.x0);
  if(h){const under=cols.filter(c=>!c.role&&c.x1<=sec.x0+1&&c.x1>h.x+4&&c.x0<h.x+w(h)-4).slice(0,2);under.forEach((c,i)=>{c.role=i?"count2":"count"});leftCount=under.length>0}}
 {const i=cols.indexOf(sec);if(i>0&&!cols[i-1].role&&!cols.some(c=>c.role==="pos"))cols[i-1].role="pos"}
 // (The positions' column whose «№ поз.» the reading lost, the counts left of «Сечение»: the one left of the counts —
 // 053 КМД л.45.)
 if(leftCount&&!cols.some(c=>c.role==="pos")){const i=cols.findIndex(c=>c.role==="count");if(i>0&&!cols[i-1].role)cols[i-1].role="pos"}
 const ys=rowsIn(sec.x0,sec.x1),rows=[];
 for(let i=0;i+1<ys.length;i++){const y0=ys[i],y1=ys[i+1];if(y0<top-3||y1-y0<8||y1>rect.y+rect.h+8)continue;
  const inRow=texts.filter(t=>!t.angle&&t.y-(t.size||8)*0.375>=y0&&t.y-(t.size||8)*0.375<y1&&mid(t)>cols[0].x0&&mid(t)<cols[cols.length-1].x1);
  const old={},cells={};
  for(const c of cols.filter(c=>c.role&&c.role!=="mark"&&c.role!=="markMass")){
   const at=inRow.filter(t=>mid(t)>=c.x0&&mid(t)<c.x1).sort((a,b)=>a.x-b.x);
   if(at.length)old[c.role]={str:at.map(t=>t.str).join(" "),confidence:Math.min(...at.map(t=>t.ocr?t.confidence??60:100)),texts:at};
   cells[c.role]={x:c.x0+2,y:y0+1.5,w:c.x1-c.x0-4,h:y1-y0-3,col:c}}
  const ty=inRow.filter(t=>t.size<=(y1-y0)*0.8).map(t=>t.y);
  const own=inRow.filter(t=>{const c=colAt(mid(t));return!c||c.role!=="mark"&&c.role!=="markMass"});
  rows.push({y0,y1,y:ty.length?median(ty):y1-(y1-y0)*0.28,cells,old,reads:{},texts:own})
 }
 const grid={cols,rows,...(leftCount?{head:{y:top,hdr,size:Math.min(...hdr.map(t=>t.size||12))}}:{})};regrid(grid);
 // The table ends where its rows do: under its last row «На сварку» the first row of another height (a third off the
 // usual) is not of the table — the stamp stands right under it with rules of its own (053 КМД л.45: «053-2026 КМД»,
 // «Лист №док Подпись» were read as parts of П77).
 {const k=rows.map(r=>r.weld).lastIndexOf(true),hs=rows.map(r=>r.y1-r.y0).sort((a,b)=>a-b),h=hs[Math.floor(hs.length/2)];
  const j=k<0?-1:rows.findIndex((r,i)=>i>k&&Math.abs(r.y1-r.y0-h)>h*0.33);
  if(j>k&&k>=0){grid.bottom=rows[j].y0;rows.length=j;regrid(grid)}}
 return grid
}
// The picks of the rows again (after reads): a part row (a section or a length) whose readings do not agree needs its
// section, length and mass of one part read, one without its count its count; the positions by their order — a run of
// part rows without one (or with one out of order) between two that have theirs takes the numbers between them.
function regrid(grid){
 // (The row «На сварку 1%»: by its words in the section cell as read or read again, or by their start alone — «На»,
 // «На с!» — where the edge of the picture OCR read cut them: 053 КМД л.43.)
 for(const r of grid.rows){r.pick=pickRow(r);const p=r.pick;
  r.weld=!r.ref&&([r.old.section,...(r.reads.section||[])].some(c=>c&&WELD_ROW.test(c.str))||!r.old.pos&&!r.old.length&&/^Н[ао](?:\s+с\S{0,5})?$/u.test(String(r.old.section?.str||"").trim()));
  r.part=Boolean(p.section||p.length)&&!r.weld&&!r.ref}
 // (A row between two part rows with neither its section nor its length read is a part row the reading lost — ГПЭС К26
 // «8 | −65х6 | 110 | 13» with only its note read.)
 const at=grid.rows.map((r,i)=>r.part?i:-1).filter(i=>i>=0);
 // (not an empty row — nothing read in it: the free row under the parts of each mark, ГПЭС В1–В8)
 for(let i=at[0]+1;i<at[at.length-1];i++){const r=grid.rows[i];if(!r.part&&Object.keys(r.old).length&&!cellSections(r.old.section?.str).length&&cellLength(r.old.length?.str)===null&&!r.weld&&!r.ref)r.part=true}
 // (A row with its position number and something in its section read, neither a section nor a length — «14 | 5 | -60 16 |
 // | 1» of −80×16 100, the last row of a mark — is a part row to be read again: 053 КМД л.43 П70.)
 for(const r of grid.rows)if(!r.part&&!r.ref&&/^[1-9]\d?$/.test(cellDigits(r.old.pos?.str||""))&&/^[−–—-]\s*\d|^[LlЛ]\s*\d/u.test(String(r.old.section?.str||"").trim())&&!r.weld)r.part=true;
 // (Read again: of a row whose readings do not agree, the cells not yet read the same twice surely — 90 and over: «200»
 // at 90 and «13» at 95 of 900 and 141,3 — and the note of an angle, which may name the section it is cut from; a count
 // not read.)
 const parses={section:v=>cellSections(v).length>0,length:v=>cellLength(v)!==null,part:v=>cellMasses(v).length>0,count:v=>/^\d{1,3}$/.test(cellDigits(v))};
 const settled=(r,col)=>{const sure=[r.old[col],...(r.reads[col]||[])].filter(c=>c&&c.confidence>=90&&parses[col](c.str)).map(c=>String(c.str).replace(/\s+/g,""));return sure.some((v,i)=>sure.indexOf(v)!==i)};
 for(const r of grid.rows){const p=r.pick;
  r.need=r.weld?(r.cells.all&&!r.old.all&&!(r.reads.all||[]).length?["all"]:[]):!r.part?[]:[...(p.sure?[]:["section","length","part"].filter(c=>!settled(r,c))),...(!p.sure&&/^L/.test(p.section||"")?["note"]:[]),...((p.count===null||p.count_by_mass)&&!settled(r,"count")&&!(r.reads.count||[]).length?["count"]:[]),
   // (the mass of all not read — «74» lost, «35,2 70,5» read as one in the cell of the mass of one part)
   ...(p.all===null&&!(r.reads.all||[]).length?["all"]:[])].filter(c=>r.cells[c])}
 // (Positions go one by one: a position that fits another within three rows of it is sure; the rows between two sure
 // ones as many apart as their numbers take the numbers between, read otherwise or not — «В», «1» of 13 and 14 between
 // 12 and 15 — and the rows before the first sure one count down to 1 when it is their number.)
 const parts=grid.rows.filter(r=>r.part),pos=k=>parts[k].pick.pos;
 const sure=parts.map((r,k)=>pos(k)!==null&&parts.some((o,j)=>j!==k&&Math.abs(j-k)<=3&&pos(j)!==null&&pos(k)-pos(j)===k-j)?k:-1).filter(k=>k>=0);
 const readsOf=r=>[r.old.pos,...(r.reads.pos||[])].filter(Boolean).map(c=>cellDigits(String(c.str).replace(/\s*изм\.?$/u,""))).filter(v=>/^[1-9]\d{0,2}$/.test(v)).map(Number);
 // (not a row that reads another number when the number between is another part of the table — another length: «7» of
 // −470×16 570 between «2» and «4» used again from the mark above, whose «3» is −460×16 470; 053 КМД л.46 П81)
 const other=(k,n)=>{const own=readsOf(parts[k]);return own.length&&!own.includes(n)&&parts[k].pick.length!==null&&parts.some((o,j)=>j!==k&&o.pick.pos===n&&o.pick.length!==null&&o.pick.length!==parts[k].pick.length)};
 for(let i=0;i+1<sure.length;i++){const a=sure[i],b=sure[i+1];if(pos(b)-pos(a)===b-a)for(let k=a+1;k<b;k++)if(!other(k,pos(a)+(k-a)))parts[k].pick.pos=pos(a)+(k-a)}
 // (a row read otherwise keeps its number: ГПЭС В7 «4» over «2», «3» — the positions of В5 used again)
 if(sure.length&&pos(sure[0])===sure[0]+1)for(let k=0;k<sure[0];k++)if(pos(k)===null||readsOf(parts[k]).includes(k+1))parts[k].pick.pos=k+1;
 // (After the last sure one: a row one of whose readings is the next number in order takes it, and the rows between take
 // theirs — ГПЭС К68 «16» read twice, «18» once, under 16 and a row whose position was lost: 17, 18.)
 if(sure.length)for(let z=sure[sure.length-1],k=z+1;k<parts.length;k++)if(readsOf(parts[k]).includes(pos(z)+(k-z))){for(let j=z+1;j<=k;j++)parts[j].pick.pos=pos(z)+(j-z);z=k}
 if(sure.length){const z=sure[sure.length-1];for(let k=z+1;k<parts.length;k++)if(pos(k)!==null&&pos(k)!==pos(z)+(k-z)&&!parts.slice(k+1).some((o,j)=>o.pick.pos===pos(k)+j+1))parts[k].pick.pos=null}
 for(const r of parts)if(r.pick.pos===null&&r.cells.pos&&!r.need.includes("pos"))r.need.push("pos");
 // (One position of one sheet is one part: of three or more rows with one number and one length, the one whose section
 // differs from that of all the others takes theirs when its mass allows — «−60х16» of −80×16 100, 1 kg, «4» of each mark
 // of 053 КМД л.47.)
 {const by=new Map();for(const r of parts)if(r.pick.pos!==null&&r.pick.length!==null&&r.pick.section){const k=r.pick.pos+"|"+r.pick.length;if(!by.has(k))by.set(k,[]);by.get(k).push(r)}
  for(const g of by.values()){const n=new Map();for(const r of g)n.set(r.pick.section,(n.get(r.pick.section)||0)+1);const top=[...n].sort((a,b)=>b[1]-a[1]);
   if(top.length!==2||top[0][1]<2||top[1][1]!==1)continue;
   const odd=g.find(r=>r.pick.section===top[1][0]),kgm=kgPerMetre(top[0][0]),m=odd.pick.part;
   if(kgm&&(!m||Math.abs(kgm*odd.pick.length/1000-m.v)<=m.v*0.04+m.unit/2)){odd.pick.section_read=odd.pick.section;odd.pick.section=top[0][0];odd.pick.section_by_pos=true}}}
 return grid
}
// The rows of the grid that may be one cell across their columns — «Поз. 1, 2, 4 по марке П78 | 101», read cell by cell
// as «1, 2 по ма» and «ке П78»: nothing of a part made out in them, no position and no count, a mass of all or the word
// «Поз.» read. Each with the cell to read as one line (from its position to the mass of one part). What is read there
// is the row's `ref` when it names positions of a mark: the row is then no part row.
const REF_ROW=/поз(?:\.|иции)?\s*(?:\d{1,2}\s*[,;-]\s*)*\d{1,2}\s+по\s+(?:марке\s+)?[А-ЯЁA-Z]{1,3}\s?\d{1,4}(?:[-.]\d{1,3})?/iu;
function joinedRows(grid){const out=[];
 for(const r of grid.rows){if(r.ref!==undefined)continue;const p=r.pick||{},o=r.old;
  if(p.section||p.length||o.pos||o.count||WELD_ROW.test(o.section?.str||"")||!(o.all||/^Поз/iu.test(o.section?.str||"")))continue;
  const cs=["pos","count","count2","section","length","part"].map(c=>r.cells[c]).filter(Boolean);if(cs.length<3)continue;
  const x0=Math.min(...cs.map(c=>c.x)),x1=Math.max(...cs.map(c=>c.x+c.w)),c=r.cells.section||cs[0];
  out.push({row:r,cell:{x:x0,y:c.y,w:x1-x0,h:c.h}})}
 return out}
// The marks and the masses of the marks of a grid, group by group (the rows down to «На сварку»): a mark stands in the
// one tall cell of its group beside its first rows, its mass in the middle of its own — big italics the reading of the
// whole picture often loses («П71», «П72» not read, «П74» read «174», «112» read «12»: 053 КМД л.43–45). Per group
// without a mark read: the windows to read it in (its first two rows, the next two, the first three, its middle); per
// group whose mass is not read or is not the sum of its rows: the cell to read it in, with what it should come to.
function groupCells(grid,texts){
 const mc=grid.cols.find(c=>c.role==="mark"),mm=grid.cols.find(c=>c.role==="markMass"),out=[];if(!mc&&!mm)return out;
 const groups=[];let cur=[];
 for(const r of grid.rows){cur.push(r);if(r.weld){groups.push(cur);cur=[]}}
 if(cur.some(r=>r.part||r.ref))groups.push(cur);
 const w=t=>t.width||String(t.str).length*(t.size||8)*0.55,mid=t=>t.x+w(t)/2,num=v=>v&&v.v!==undefined?v.v:null;
 for(const g of groups){if(!g.some(r=>r.part||r.ref))continue;
  const y0=g[0].y0,y1=g[g.length-1].y1,inG=c=>texts.filter(t=>!t.angle&&mid(t)>=c.x0&&mid(t)<c.x1&&t.y-(t.size||8)*0.375>=y0&&t.y-(t.size||8)*0.375<y1),e={y0,y1};
  if(mc){const at=inG(mc);
   if(!at.some(t=>cellAccept.mark(t.str))){const win=(a,b)=>a<g.length?{x:mc.x0+1,y:g[a].y0+1,w:mc.x1-mc.x0-2,h:g[Math.min(b,g.length)-1].y1-g[a].y0-2,kind:"mark"}:null,m=Math.floor((g.length-1)/2);
    // (first the line of what the page read there and did not make a mark of — «182» of П82 —, one line high)
    const tight=at.filter(t=>/\d/.test(t.str)).map(t=>{const s=t.size||10;return{x:mc.x0+1,y:t.y-s*1.3,w:mc.x1-mc.x0-2,h:s*1.7,kind:"mark"}});
    e.mark=[...tight,win(0,2),win(1,3),win(0,3),win(m,m+2)].filter((c,i,all)=>c&&all.findIndex(o=>o&&o.y===c.y&&o.h===c.h)===i);e.markTexts=at;
    // (a number the page read there — «182» of П82, «1186» of П86, «5108» of У108 — is the label less its letter: a
    // reading of a window is the label only with those digits, the letter's «1», «11» or one other sign before them
    // gone; «В0» read over «5108» is not it — the number stays for the mark the stamp names)
    const olds=at.map(t=>String(t.str).replace(/\D/g,"")).filter(d=>d.length>=2);
    e.markAgrees=v=>{const d=String(v).replace(/\D/g,"");return!olds.length||olds.some(o=>o===d||d.length>=2&&o.endsWith(d)&&(o.length-d.length<=1||o.slice(0,o.length-d.length)==="11"))}}}
  if(mm){const at=inG(mm),alls=g.filter(r=>r.part||r.ref||r.weld).map(r=>r.ref?num(cellMasses(r.old.all?.str)[0]):r.weld?num(r.pick.all)??num(cellMasses((r.reads.all||[]).filter(Boolean)[0]?.str)[0]):num(r.pick.all)??(r.pick.part&&r.pick.count?r.pick.part.v*r.pick.count:null));
   const sum=alls.every(v=>v>0)&&g.some(r=>r.weld)?alls.reduce((a,b)=>a+b,0):null,read=at.map(t=>cellDigits(t.str)).find(v=>/^\d{2,5}$/.test(v));
   const fits=v=>sum===null||Math.abs(Number(v)-sum)<=Math.max(1.5,sum*0.02);
   if(!read||!fits(read)){const h=g[0].y1-g[0].y0,c=(y0+y1)/2;e.mass={cell:{x:mm.x0+2,y:c-h,w:mm.x1-mm.x0-4,h:2*h},sum,read:read||null,texts:at,fits}}}
  if(e.mark||e.mass)out.push(e)}
 // The letters of the marks the table names: of the labels read in its column and of the rows «Поз. … по марке П82».
 const pre=v=>(/^[А-ЯЁ]{1,3}(?=\d)/u.exec(String(v||""))||[])[0];
 out.letters=[...new Set([...(mc?texts.filter(t=>!t.angle&&mid(t)>=mc.x0&&mid(t)<mc.x1&&t.y>grid.rows[0].y0&&t.y<grid.rows[grid.rows.length-1].y1).map(t=>pre(cellAccept.mark(t.str))):[]),
  ...grid.rows.filter(r=>r.ref).map(r=>pre((/марк[еи]\s*([А-ЯЁ]{1,3}\s?\d[\d-]*)/u.exec(String(r.ref===true?r.old.section?.str||"":r.ref))||[])[1]?.replace(/\s/g,"")))].filter(Boolean))];
 return out}
// The mass of a mark of such a group out of what its cell read again: the reading that is the sum of the rows; else the
// one read before when it is that sum without its first digit («12» of 112); else, with nothing to check by, a number.
function groupMass(m,reads){
 const vs=reads.map(s=>cellDigits(s)).filter(v=>/^\d{2,5}$/.test(v)),ok=vs.find(m.fits);
 if(m.sum===null)return m.read?null:vs[0]||null;
 if(ok)return ok;
 const full=String(Math.round(m.sum));
 for(const v of [m.read,...vs])if(v&&full.length>v.length&&full.endsWith(v))return full;
 return null}
const refText=str=>{const m=REF_ROW.exec(String(str||"").replace(/\s+/g," "));return m?m[0].replace(/^поз\.?/iu,"Поз.").replace(/([А-ЯЁA-Z]{1,3})\s(\d)/u,"$1$2"):""};
// The texts of the sheet with the cells of the grid as picked: each cell whose pick differs from the reading of the whole
// picture is one text in its middle on the row's line (the texts it had go); a length or a section the mass repaired is
// by_mass. The other texts of a part row are put on its line too (a word read lower — «360» under «−190х12» — is not a
// row of its own).
function gridTexts(texts,grid){
 const drop=new Set(),add=[],line=new Map();
 // (what stands under the table where its rows end is not of it: tableEnd stops there)
 if(grid.bottom!==undefined){const x0=grid.cols[0].x0,x1=grid.cols[grid.cols.length-1].x1;
  texts=texts.map(t=>!t.angle&&t.y-(t.size||8)*0.375>=grid.bottom&&t.x>=x0-2&&t.x<x1?{...t,specEnd:true}:t)}
 for(const r of grid.rows){
  // (a row that names positions of another mark: one text over its cells, what was read in them cell by cell goes)
  if(r.ref){const cs=["pos","count","count2","section","length","part"],size=Math.min((r.y1-r.y0)*0.5,12),c=r.cells.section||r.cells.pos;
   for(const col of cs)for(const t of r.old[col]?.texts||[])drop.add(t);
   if(c)add.push({str:r.ref,x:c.x+4,y:r.y,width:r.ref.length*size*0.5,size,angle:0,ocr:true,grid:true,confidence:60});continue}
  // (the weld row whose words the reading cut: the words whole, and its mass of all as read again)
  if(r.weld){const c=r.cells.section,size=Math.min((r.y1-r.y0)*0.5,12),o=r.old.section,all=cellMasses((r.reads.all||[]).filter(Boolean).sort((a,b)=>b.confidence-a.confidence)[0]?.str)[0];
   if(c&&!(o&&WELD_ROW.test(o.str))){for(const t of o?.texts||[])drop.add(t);add.push({str:"На сварку 1%",x:c.x+4,y:r.y,width:12*size*0.5,size,angle:0,ocr:true,grid:true,confidence:60})}
   if(all!==undefined&&!r.old.all&&r.cells.all){const a=r.cells.all,str=String(all.v??all).replace(".",","),width=str.length*size*0.5;add.push({str,x:a.x+a.w/2-width/2,y:r.y,width,size,angle:0,ocr:true,grid:true,confidence:60})}
   continue}
  if(!r.part)continue;const p=r.pick,size=Math.min((r.y1-r.y0)*0.5,...Object.values(r.old).flatMap(o=>o.texts.map(t=>t.size||12)));
  const vals={pos:p.pos,section:p.section,length:p.length,count:p.count,part:p.part?String(p.part.v).replace(".",","):null,all:p.all&&(r.reads.all||r.old.all&&!/\d/.test(r.old.all.str))?String(p.all.v).replace(".",","):null};
  for(const [col,v] of Object.entries(vals)){const c=r.cells[col];if(v===null||v===undefined||!c)continue;const str=String(v),o=r.old[col];
   if(o&&o.str===str)continue;if(o)for(const t of o.texts)drop.add(t);
   // (a scrap read in the cell that no row took — a tall «с» over «L90х8» whose top is in the row above — goes too)
   else for(const t of texts)if(t.ocr&&!t.grid&&t.y>r.y0+2&&t.y<=r.y1+1&&t.x+(t.width||0)/2>=c.x&&t.x+(t.width||0)/2<=c.x+c.w&&String(t.str).trim().length<=2)drop.add(t);
   const width=str.length*size*0.5;add.push({str,x:c.x+c.w/2-width/2,y:r.y,width,size,angle:0,ocr:true,grid:true,...(col==="length"&&p.by_mass||col==="section"&&p.section_by_mass?{by_mass:true}:{}),confidence:p.sure?90:40})}
  for(const t of r.texts||[])if(!drop.has(t)&&t.y!==r.y)line.set(t,r.y)}
 // (The words of the header over the columns the grid named by their place — the counts left of «Сечение», the masses
 // of all and of the mark — that the reading lost: «т», «н», «всех», «марки», for the table to be read by them.)
 if(grid.head){const {y,hdr,size}=grid.head,has=re=>hdr.some(t=>re.test(String(t.str).trim()));
  for(const [role,str,re] of [["count","т",/^т\.?$/u],["count2","н",/^н\.?$/u],["part","дет.",/^дет\.?$/u],["all","всех",/^всех$/iu],["markMass","марки",/^(марки|элем)\.?$/u]]){
   const c=grid.cols.find(c=>c.role===role);if(!c||has(re))continue;
   const width=Math.min(c.x1-c.x0-4,str.length*size*0.5);add.push({str,x:(c.x0+c.x1)/2-width/2,y,width,size,angle:0,ocr:true,grid:true,confidence:40})}}
 return[...texts.filter(t=>!drop.has(t)).map(t=>line.has(t)?{...t,y:line.get(t)}:t),...add]
}
// Marks of the groups as OCR read them, put right where the italic digits were read wrong: a mark «Требуется» does not
// list whose one digit read otherwise («Ф62» — 6 for 8 — , «Ф688» with a digit twice, «В13а» with a letter of the
// frame after it) gives the one listed mark not
// taken by another group; else the one that fits between the marks of the groups before and after it («Ф60» between Ф79
// and Ф81 is Ф80).
const MISREAD={"0":"86","1":"7","3":"8","5":"6","6":"85","7":"1","9":"8","8":"630"};
function markVariants(mark){
 const m=/^(\D+)(\d+)(.*)$/u.exec(mark);if(!m)return[];const [,a0,d0,rest]=m,out=new Set();
 // (The italic «1» read «Т» after the letter: «ВТ702» is В1702 — and so В170.)
 for(const [a,d] of a0.length>1&&/[ТT]$/u.test(a0)?[[a0,d0],[a0.slice(0,-1),"1"+d0]]:[[a0,d0]]){
  if(a!==a0)out.add(a+d+rest);
  for(let i=0;i<d.length;i++){
   for(const c of MISREAD[d[i]]||"")out.add(a+d.slice(0,i)+c+d.slice(i+1)+rest);
   if(d.length>=3)out.add(a+d.slice(0,i)+d.slice(i+1)+rest)
  }
 }
 const a=a0,d=d0;
 if(rest)out.add(a+d);
 // («11» of the italic read as one letter: «ФИ3» is Ф113.)
 if(a.length>1&&/[ИНПШ]$/u.test(a))out.add(a.slice(0,-1)+"11"+d+rest);
 // (A digit read as the letter like it after the letter of the mark: «ВА5» is В45.)
 if(a.length>1&&/[АЧЗОБб]$/u.test(a))out.add(a.slice(0,-1)+{А:"4",Ч:"4",З:"3",О:"0",Б:"6",б:"6"}[a.at(-1)]+d+rest);
 out.delete(mark);return[...out]
}
function markNames(groups,order){
 if(!order.length)return groups;
 const listed=new Set(order),taken=new Set(groups.flat().map(x=>x.mark).filter(m=>listed.has(m)));
 const first=groups.map(g=>g.map(x=>{
  if(listed.has(x.mark))return x;
  // (A tier read whole is not its column: «П22-1» of the sheet «Колонна П22, П23» stays П22-1 — named П22 it lost the
  // parts and the places of its details, 053 КМД л.22, 08.12.2026.)
  if(/-\d{1,2}$/u.test(x.mark)&&listed.has(x.mark.replace(/-\d{1,2}$/u,"")))return x;
  const hit=markVariants(x.mark).filter(v=>listed.has(v)&&!taken.has(v));
  if(hit.length!==1)return x;taken.add(hit[0]);return{...x,mark:hit[0],fixed:x.mark}
 }));
 const num=s=>{const m=/^(\D+)(\d+)$/u.exec(s||"");return m&&{a:m[1],n:Number(m[2])}};
 const second=first.map((g,i)=>g.map(x=>{
  if(listed.has(x.mark)||x.fixed)return x;
  const prev=num(first.slice(0,i).reverse().find(g=>g.length)?.at(-1).mark),next=num(first.slice(i+1).find(g=>g.length)?.[0].mark);
  if(!prev||!next)return x;
  const hit=markVariants(x.mark).filter(v=>{const c=num(v);return c&&c.a===prev.a&&c.a===next.a&&c.n===prev.n+1&&next.n===c.n+1});
  if(hit.length===1)return{...x,mark:hit[0],fixed:x.mark};
  // (Or the one reading between them: «ВА3» between В42 and В45 is В43, «В0» between В9 and В12 is В10 — its thin
  // italic «1» lost; a label of a number there is left as read.)
  const own=num(x.mark),inside=c=>c&&c.a===prev.a&&c.a===next.a&&c.n>prev.n&&c.n<next.n;
  const d=(/\d+/u.exec(x.mark)||[""])[0],ones=own?Array.from({length:d.length+1},(_,k)=>own.a+d.slice(0,k)+"1"+d.slice(k)):[];
  const among=inside(own)?[]:[...new Set([...markVariants(x.mark),...ones])].filter(v=>inside(num(v)));
  if(among.length===1)return{...x,mark:among[0],fixed:x.mark};
  // (One number left between the marks round it, a label of the same letter read beyond repair — «ВТ2» between В170
  // and В172 — is that number.)
  return prev.a===next.a&&next.n===prev.n+2&&x.mark[0]===prev.a[0]?{...x,mark:prev.a+(prev.n+1),fixed:x.mark}:x
 }));
 // Groups of one label each read beyond repair, between listed marks (or the ends of the table), as many as the marks
 // the list has there not taken: those, in order, when the letters agree — «В21», «В213» round В242 of «В241, В242,
 // В243». (A group without a label among them is left to the rows: no guessing which is which.)
 const ok=g=>g.length&&g.every(x=>listed.has(x.mark)||x.fixed),used=new Set(second.flat().filter(x=>listed.has(x.mark)).map(x=>x.mark));
 for(let i=0;i<second.length;){
  if(ok(second[i])){i++;continue}
  let j=i;while(j<second.length&&!ok(second[j]))j++;
  const run=second.slice(i,j),before=i>0?order.indexOf(second[i-1].at(-1).mark):-1,after=j<second.length?order.indexOf(second[j][0].mark):order.length;
  const slots=before>=-1&&after>before?order.slice(before+1,after).filter(m=>!used.has(m)):[];
  if((i===0||before>=0)&&after>=0&&run.every(g=>g.length===1)&&slots.length===run.length&&run.every((g,k)=>g[0].mark[0]===slots[k][0]))
   run.forEach((g,k)=>{second[i+k]=[{...g[0],mark:slots[k],fixed:g[0].mark}];used.add(slots[k])});
  i=j
 }
 return second
}
function specTable(texts,order=[]){
 const out=[];
 for(const head of texts.filter(t=>/^Спецификац/u.test(t.str))){
  const {hdr,markH,secH,lenH,noteH}=specHeader(texts,head);
  if(!markH)continue;
  // «Марка дет.» left of «Сечение»: the table lists the parts of one shipping mark, not marks.
  // «№ дет.» (positions, a column of its own right of «Марка») is not that.
  const mid=t=>t.x+(t.width||String(t.str).length*(t.size||8)*0.55)/2;
  if(hdr.some(t=>/^дет\.?$/u.test(t.str)&&t.x<secH.x&&t.y>markH.y&&Math.abs(mid(t)-mid(markH))<(markH.width||30)*0.6+6&&
   !texts.some(n=>/^№$/u.test(n.str.trim())&&Math.abs(n.y-t.y)<6&&n.x<t.x&&t.x-n.x<30)))continue;
  const massH=hdr.find(t=>/^(элем|марки)\.?$/u.test(t.str));
  // Without the "марки" header (lost by OCR) the mass of the mark is the column between "всех" and "Марка стали".
  const allH=hdr.find(t=>/^всех$/iu.test(t.str)),steelH=allH&&hdr.filter(t=>/^Марка$/u.test(t.str)&&t.x>allH.x).sort((a,b)=>a.x-b.x)[0];
  const massAt=t=>massH?Math.abs(t.x-massH.x)<16:Boolean(allH&&steelH&&t.x>allH.x+allH.width+4&&t.x<steelH.x-4);
  const top=Math.max(...hdr.map(t=>t.y)),right=Math.max(...hdr.map(t=>t.x))+160;
  const all=rowsOf(texts.filter(t=>t.y>top+4&&t.y<tableEnd(texts,top,markH,hdr)&&t.x>markH.x-60&&t.x<right));
  // The table ends where its rows stop or where the next table ("Требуется", "Выборка") begins.
  const rows=[];for(const r of all){if(rows.length&&r.y-rows[rows.length-1].y>80)break;rows.push(r)}
  // (a mark of the stamp whose letter the reading took for a «1» — «13-2» of П3-2, 053 КМД л.17.2 —: that mark, when the
  // stamp or «Требуется» lists it)
  // (the italic «У» read as a «5» — 055 КМД л.27-33 «5112» of У112, «5114» of У114: that mark too)
  const lostLetter=(str,ocr)=>{const m=/^[1Il|І5](\d{1,3}(?:-\d{1,3})?)$/u.exec(String(str).trim());if(!m)return null;
   const hit=order.filter(o=>o.replace(/^[А-ЯЁA-Z]{1,3}/u,"")===m[1]);if(hit.length===1)return hit;
   // (Neither the stamp nor «Требуется» read: the letter of the other labels of the column, when they have one, with the
   // digits read — or those without a second «1» of the «П» —, a number next to theirs: «182», «184» by П85, П86 are
   // П82, П84; «1186» is П86. 053 КМД л.47.)
   if(hit.length||!ocr||!/^\d+$/.test(m[1]))return null;
   const sib=all.flatMap(r=>r.items).filter(t=>Math.abs(t.x-markH.x)<45).flatMap(t=>titleMarks(t.str)||[]).map(x=>/^([А-ЯЁ]{1,3})(\d{1,4})$/u.exec(x)).filter(Boolean),ps=new Set(sib.map(x=>x[1]));
   if(ps.size!==1)return null;
   const near=n=>sib.some(x=>Number(x[2])!==n&&Math.abs(Number(x[2])-n)<=6),c=[m[1],/^1\d{2,3}$/.test(m[1])?m[1].slice(1):null].filter(d=>d&&near(Number(d)));
   return c.length===1?[[...ps][0]+c[0]]:null};
  // A label read off a sheet in curves whose letters no mark of «Требуется» or the stamp has is the side stamp of the page
  // frame beside the column («РЧ0» by «Взам. инв. №» of 055 КМД л.30 — the table took it for its only label and named
  // none of У112…У114), not a mark.
  // (its first letter only: «ВА5» is В45 read badly)
  const letters=new Set(order.map(o=>/^[А-ЯЁA-Z]/u.exec(o)?.[0]).filter(Boolean));
  const labelMarks=t=>{const ms=titleMarks(t.str);if(ms&&t.ocr&&letters.size&&!ms.some(m=>letters.has(m[0])))return lostLetter(t.str,t.ocr);return ms||lostLetter(t.str,t.ocr)};
  const isLabel=t=>Math.abs(t.x-markH.x)<45&&labelMarks(t);
  const byMark=new Map(),seq=[];let previous=null;
  // A bare size the table types by the mass of one of its rows is that section in the rows whose length or mass the
  // reading lost.
  // CAD fonts mix Latin lookalikes into Cyrillic profile names ("Tp.140x4"); the position number left of the section
  // column is not part of it.
  const secOf=r=>profileWords(cyr(r.items.filter(t=>t.x>=secH.x-60&&t.x<lenH.x-10&&!(/^\d{1,2}$/.test(t.str)&&t.x<secH.x-15)).map(t=>t.str).join(" ").trim()));
  const lenOf=r=>lenText(r,lenH);
  const numsOf=r=>r.items.filter(t=>t.x>lenH.x+15&&t.x<lenH.x+260&&/^\d+(?:[,.]\d+)?$/.test(t.str)).sort((a,b)=>a.x-b.x);
  // The mass of one part: the number under «дет.» of «Масса» (not the second number of the row: a count or a mass the
  // reading lost moves the others — «2 | 9» of «−250х6 380 2 4,5 9»); without that header, the second number.
  const partH=hdr.filter(t=>/^дет\.?$/u.test(t.str)&&t.x>lenH.x).sort((a,b)=>a.x-b.x)[0];
  const partOf=r=>{const nums=numsOf(r);if(!partH)return nums.length>=2?nums[1]:null;
   const c=partH.x+(partH.width||20)/2;return nums.filter(t=>Math.abs(t.x+(t.width||String(t.str).length*(t.size||8)*0.55)/2-c)<28).sort((a,b)=>Math.abs(a.x-c)-Math.abs(b.x-c))[0]||null};
  // The mass of all the parts of a row (under «всех» of «Масса»), as the sheet writes it with its own rounding: 053 КМД
  // л.17.2 П3-2 поз. 13 −50×22 L50 «0,5 | 1» — the card gave 0,6 by the count × the mass of one (the engineer 11.12.2026
  // «если в кмд есть округление, ты тоже округляешь»); and of the row «1 % на сварку» (13 kg of П3-2, «кстати почему не
  // показываешь процент на сварку»).
  const allOf=r=>{if(!allH)return null;const c=allH.x+(allH.width||20)/2;const t=r.items.filter(t=>t.x>lenH.x+15&&/^\d+(?:[,.]\d+)?$/.test(t.str)&&!massAt(t)&&Math.abs(t.x+(t.width||String(t.str).length*(t.size||8)*0.55)/2-c)<28).sort((a,b)=>Math.abs(a.x-c)-Math.abs(b.x-c))[0];return t?Number(t.str.replace(",",".")):null};
  const typed=new Map(),known=[];
  for(const r of rows){
   const sec=secOf(r),len=lenOf(r),k=sec.replace(/\s+/g,"");
   if(len&&ROLLED.test(sec))known.push({sec,len:Number(len.str),nums:numsOf(r)});
   if(!len||!/^\d{2,3}[хx×]\d{1,2}$/u.test(k)||typed.has(k))continue;
   const part=partOf(r),one=part?Number(part.str.replace(",",".")):null,per=one/Number(len.str)*1000;
   const as=one&&(bareSection(k,per)||!/[,.]/.test(part.str)&&bareSection(k,per/10));if(as)typed.set(k,as)
  }
  // A row whose section the reading lost is the part of another row of the table with the same mass of one part (three
  // digits or more, in the same column) and its length within 1 % («Двутавр 25Ш2 6140 330,3» of В7 for the unread row
  // «6160 330,3» of В5).
  const twinOf=r=>{const len=lenOf(r);if(!len)return null;const L=Number(len.str),nums=numsOf(r).filter(t=>t.str.replace(/\D/g,"").length>=3);
   const k=known.find(k=>Math.abs(k.len-L)<=L*0.01&&k.nums.some(a=>nums.some(b=>a.str.replace(",",".")===b.str.replace(",",".")&&Math.abs(a.x-b.x)<15)));
   return k?k.sec:null};
  // Each row a part of the mark (ГПЭС В46: «2 | −181х10 | 222 | 1 | 3,2 | 3 | скосы, отв. Ø19»): its position (the number
  // left of «Сечение»), section, length, count (under «т» of «Кол-во», right of the length or left of «Сечение» — ГПЭС К32:
  // «Поз. | т | н | Сечение»; else the first number after the length) and note (right of «Марка стали»: not «С255»).
  const kolH=hdr.filter(t=>/^т\.?$/u.test(t.str)).sort((a,b)=>a.x-b.x)[0],steelCol=hdr.filter(t=>/^Марка$/u.test(t.str)&&t.x>lenH.x).sort((a,b)=>a.x-b.x)[0];
  const mmH=hdr.filter(t=>/^марки$/u.test(t.str)&&t.x>lenH.x).sort((a,b)=>b.x-a.x)[0];
  const partRow=(r,sec,len)=>{
   const pos=r.items.slice().sort((a,b)=>a.x-b.x).find(t=>/^\d{1,2}$/.test(t.str)&&t.x<secH.x-15&&t.x>markH.x+20&&!(kolH&&Math.abs(t.x-kolH.x)<20)),nums=numsOf(r);
   const kol=kolH?r.items.find(t=>Math.abs(t.x-kolH.x)<20&&/^\d{1,3}$/.test(t.str)):nums.find(t=>/^\d{1,3}$/.test(t.str));
   // (the mirrored count under «н» right of «т» — 053 КМД л.29 П42 поз. 6 «1 | 1»: one plain and one mirrored, two parts)
   const nH=kolH&&hdr.filter(t=>/^н\.?$/u.test(t.str)&&t.x>kolH.x&&t.x-kolH.x<70).sort((a,b)=>a.x-b.x)[0],kolN=nH?r.items.find(t=>Math.abs(t.x-nH.x)<16&&/^\d{1,3}$/.test(t.str))
    // («н» lost by the reading: a bare count between «т» and the mass of one part «дет.»)
    :kolH&&partH&&partH.x-kolH.x>45?r.items.find(t=>t.x>kolH.x+22&&t.x<partH.x-15&&/^\d{1,2}$/.test(t.str)):null;
   // (the note within its column: «Требуется изготовить» may stand right beside the table)
   // (nor the mass of the mark, in its column left of the notes: «602» of П67 was the note of its поз. 3)
   const n0=Math.max(noteH?noteH.x-50:0,mmH?Math.min(mmH.x+(mmH.width||30)+2,noteH?noteH.x-4:Infinity):0,steelCol?steelCol.x+(steelCol.width||String(steelCol.str).length*(steelCol.size||8)*0.55)+2:0);
   const note=noteH?r.items.filter(t=>t.x>=n0&&t.x<noteH.x+(noteH.width||60)+40).sort((a,b)=>a.x-b.x).map(t=>t.str).join(" ").replace(/\s+/g," ").trim():"";
   let section=sec&&ROLLED.test(sec)?normProfile(sec):String(sec||"").replace(/^[—–-]\s*/u,"−").replace(/\s+/g,"");
   // A bare size whose dash the reading lost («80х10»): a plate when the mass of one part is that of a plate A×s, within 12 %.
   {const m=/^(\d{2,4})[хx×](\d{1,2})$/u.exec(section),one=Number(partOf(r)?.str.replace(",","."));
    if(m&&len&&one>0){const w=Number(m[1])*Number(m[2])*Number(len.str)*7.85e-6;if(Math.abs(w-one)<=one*0.12||Math.abs(w-one/10)<=one*0.012)section="−"+section}}
   // (the mass of one part, only under «дет.» of «Масса»: without that header the second number may be the mark's)
   let kg=partH?Number(partOf(r)?.str.replace(",",".")):0;
   // (a plate's mass of one part with its comma lost by the reading — 053 КМД л.29 П42 поз. 6 −220×8 327 «35» for 3,5:
   // tenfold the plate A×s×L and its tenth within a third of it)
   {const m=/^−(\d{2,4})[хx×](\d{1,2})$/u.exec(section);if(m&&len&&kg>0){const w=Number(m[1])*Number(m[2])*Number(len.str)*7.85e-6;if(kg>4*w&&Math.abs(kg/10-w)<=w*0.35)kg=kg/10}}
   // A plate whose leading digit and dash the reading lost under the line of a revision cloud («Изм.3» round the rows
   // 22–24 of 053 КМД л.1-6 П3-1/П4-1: «− 400х12 1230 1 46,3» read «00х12» 463 — the card gave a part of 463 kg): the
   // width by the mass of one part A×s×L, its tenth when the comma is lost too, kept only when it ends in the digits read
   // («00» of «400») — the engineer 10.12.2026 снимок облака изменений.
   {const m=/^[−-]?(0\d*)[хx×](\d{1,2})$/u.exec(section);if(m&&len&&kg>0){const t=Number(m[2]),L=Number(len.str),tail=m[1];
    for(const k of [kg,kg/10]){const w=k/(t*L*7.85e-6),W=Math.round(w/10)*10;if(W>=60&&W<=2500&&Math.abs(w-W)<=W*0.03&&String(W).endsWith(tail)){section="−"+W+"х"+t;kg=Math.round(k*100)/100;break}}}}
   const nM=kolN?Number(kolN.str):0,ak=allOf(r);
   return{pos:pos?Number(pos.str):null,section,length_mm:len?Number(len.str):null,count:kol?Number(kol.str)+nM:(nM||null),...(nM?{mirror_count:nM}:{}),...(kg>0?{mass_kg:kg}:{}),...(ak>0&&(!(kg>0)||ak>=kg*0.9)?{all_kg:ak}:{}),...(note?{note}:{})}};
  // A row that is a whole mark by itself: its mass of the mark (the «марки» column) on the row and that the mass of its
  // only part × its count (053 КМД л.30.2: П48…П54 one angle each, one row each, above П55 of two rows and «1 % на
  // сварку» — without this all of them were one group and every mark of it took all nine parts).
  const single=r=>{const m=r.items.find(t=>massAt(t)&&/^\d+(?:[,.]\d+)?$/.test(t.str));if(!m)return false;
   const sec=secOf(r),len=lenOf(r);if(!len||!sectionLike(sec))return false;const p=partRow(r,sec,len),M=Number(m.str.replace(",","."));
   const all=(p.count||1)*(p.mass_kg||0);return all>0&&Math.abs(M-all)<=Math.max(1,M*0.02)};
  const groups=specGroups(rows,{lenX:lenH.x-10,whole:r=>wholeRow(r,isLabel),single});
  // (The row «1 % на сварку» by its words, or a bare «1%» left of the lengths: «12%» in the masses of a part row is «124»
  // read badly — 053 КМД л.1-6 П9-1, П10-1 поз. 18 −250×25 1260 ×2 61,8 / 124 was taken for the weld row and lost.)
  const weldRow=r=>r.items.some(t=>WELD_ROW.test(t.str)&&(t.x<lenH.x-10||!/^\d{1,2}\s*%$/u.test(String(t.str).trim())));
  const names=markNames(groups.map(g=>g.flatMap(r=>r.items).filter(isLabel).flatMap(l=>labelMarks(l).map(mark=>({mark,l})))),order);
  // A label the reading lost a digit of («П6» where every listed mark of its letter has two — 053 КМД л.30.2 П46), or one a
  // group above already has («П56» under П57 for П58): no name — the group is named by its place among the others below.
  const seen=new Set(),shortOf=m=>{const a=/^(\D+)(\d+)$/u.exec(m);if(!a||!order.length)return false;
   const same=order.map(o=>/^(\D+)(\d+)$/u.exec(o)).filter(o=>o&&o[1]===a[1]);return same.length>=3&&same.every(o=>o[2].length>a[2].length)};
  names.forEach((ls,i)=>{names[i]=ls.filter(x=>!shortOf(x.mark)&&!seen.has(x.mark));names[i].forEach(x=>seen.add(x.mark))});
  groups.forEach((g,gi)=>{
   const labels=names[gi];
   let best=null,mass=null,back="",derived=false,except=false,exceptPos=null,word=false,mirror=false,weld=null,some=null;const parts=[];
   for(const r of g){
    let sec=secOf(r);const len=lenOf(r);
    // A bare size: the mass of one part (the number after the count, right of the length) by its length; its comma may
    // be lost by the reading («595» for 59,5).
    if(typed.has(sec.replace(/\s+/g,"")))sec=typed.get(sec.replace(/\s+/g,""));
    else if(len&&/^\d{2,3}\s*[хx×]\s*\d/u.test(sec)){
     const part=partOf(r),one=part?Number(part.str.replace(",",".")):null,per=one/Number(len.str)*1000;
     const as=one&&(bareSection(sec,per)||!/[,.]/.test(part.str)&&bareSection(sec,per/10));
     if(as)sec=as
    }
    if(!(sec&&ROLLED.test(sec))&&!sectionLike(sec))sec=twinOf(r)||sec;
    if(len&&/^Тр\.?\s*\d/u.test(sec))sec=tubeBox(sec,Number(partOf(r)?.str.replace(",",".")),Number(len.str));
    // (A member's word whose size the reading lost: «абутавр С253» of «Сб. двутавр 40КС2 (С255)».)
    if(/ут[ао][вбёд]р|швел|труба|^Св\.I/iu.test(sec)&&!sectionLike(sec))word=true;
    const line=r.items.map(t=>t.str).join(" "),ref=/(?:обратн[ао]|(?:позиции|детали)\s+по|по)\s+(?:марке\s+)?([А-ЯЁA-Z]{1,3}\d{1,4}(?:[-.]\d{1,3})?)/iu.exec(line);
    if(ref&&/обратн|позици|детали\s+по|поз\.|по\s+марке/iu.test(line))back=ref[1];
    // («Поз. 1, 2, 4 по марке П78» over the rows of the mark's own parts: those positions as in that mark, with its own —
    // 053 КМД л.46 П79, П80.)
    {const sm=ref&&/поз(?:\.|иции)?\s*((?:\d{1,2}\s*[,;-]\s*)*\d{1,2})\s+по\s+(?:марке\s+)?[А-ЯЁA-Z]{1,3}\d/iu.exec(line);
     if(sm){const ps=[];for(const x of sm[1].split(/[,;]/)){const m=/^\s*(\d{1,2})(?:\s*-\s*(\d{1,2}))?\s*$/.exec(x);if(m)for(let k=Number(m[1]);k<=Number(m[2]||m[1])&&ps.length<60;k++)ps.push(k)}
      if(ps.length)some={mark:ref[1],pos:ps,kg:allOf(r)||null}}}
    // («П7-2 обратна П3-2» — the mirror of that mark, its parts the same: 053 КМД л.17.2)
    if(ref&&/обратн/iu.test(line))mirror=true;
    // («Обратна В108» whose word the reading lost: a mark alone in «Сечение» of a row without a length is that mark.)
    else if(!lenOf(r)){const alone=r.items.find(t=>t.x>=secH.x-60&&t.x<lenH.x-10&&titleMarks(t.str)?.length===1&&!isLabel(t));if(alone){back=titleMarks(alone.str)[0];derived=true}}
    // "Все позиции по Ф3, кроме …", "обратно Ф4", «Обратна марке К105»: the mark is made like another; its own rows are
    // only changes. («Поз. 1, 2, 9-14 по марке К105» — some parts as there: a group without a member of its own takes it.)
    if(r.items.some(t=>/(?:все\s+)?(?:позиции|детали)\s+по|обратн[ао]/iu.test(t.str)&&!/позиции\s+\d/iu.test(t.str)))derived=true;
    if(/кроме/iu.test(line)){except=true;const p=exceptOf(line);if(p.length)exceptPos=p}
    {const m=r.items.find(t=>massAt(t)&&/^\d+(?:[,.]\d+)?$/.test(t.str));if(m)mass=Number(m.str.replace(",","."))}
    if(weldRow(r)){const w=allOf(r),pc=/(\d{1,2}(?:[,.]\d)?)\s*%/u.exec(r.items.map(t=>t.str).join(" "));weld={kg:w>0?w:null,pct:pc?Number(pc[1].replace(",",".")):1}}
    // (each row with a section or a length a part of the mark)
    if((sectionLike(sec)||len)&&!weldRow(r))parts.push(partRow(r,sectionLike(sec)?sec:"",len));
    // The member itself: an I-beam, channel or tube before angles and plates, then the longest; a length the
    // OCR lost does not disqualify it.
    if(sec&&ROLLED.test(sec)&&sectionLike(sec)){
     // (Of two as long, the larger: «∟50х5 1970» over «∟25х3 1970».)
     const c={sec,len:len?Number(len.str):0,main:/^(уголок|L|∟)/iu.test(sec)?0:1,size:Number((/\d{2,3}/.exec(sec)||[0])[0])};
     if(!best||c.main>best.main||c.main===best.main&&(c.len>best.len||c.len===best.len&&c.size>best.size))best=c
    }
   }
   // An I-beam, channel or tube named without its size is the member: an angle of the group is not taken for it.
   if(word&&best&&!best.main)best=null;
   // The mark it refers to; when OCR lost that name, the group above (such tables list the base mark first). «Все позиции
   // по Ф78, кроме поз. 1» with a member of its own in the group is that member.
   const like=derived&&!(except&&best&&best.main),base=like?(back&&byMark.get(back))||previous:!best&&back?byMark.get(back)||null:null;
   // (Like a mark whose name the reading lost: the group above is a guess the mass of one mark may correct below.)
   const guessed=like&&!back;
   // A group whose mark the reading lost: named after the table «Требуется» (the one mark it lists between the groups
   // round it that this table has not).
   // (A group whose name was lost is still the mark the next «все позиции по …» rows above it refer to.)
   // A group whose member row the reading could not make out (a length or masses, no section): the sheet's «Выборка
   // металла» may still name it.
   const lost=!best&&!base&&g.some(r=>(lenOf(r)||numsOf(r).length>=2)&&!sectionLike(secOf(r))&&!r.items.some(t=>WELD_ROW.test(t.str)||/позиц|детали\s+по|обратн|по[дб]о[дб]н/iu.test(t.str)));
   // («Обратна» whose mark the reading lost, 055 КМД л.30 У113 under У112, л.29 У111 under У110: the mark of the group above —
   // named after the table is read —, its parts too, mirrored.)
   const guessParts=guessed&&!except&&!parts.some(p=>p.section),obr=guessParts&&g.some(r=>r.items.some(t=>/обратн/iu.test(t.str)));
   if(!labels.length){if(best||base||lost||g.some(r=>lenOf(r)))seq.push({best,base,mass,back,like:like&&back,lost,guessed,guessParts,obr,mirror,weld,parts:derived?null:parts,partsBy:derived&&back&&!except&&!parts.some(p=>p.section)?back:"",exceptPos:back&&!parts.some(p=>p.section)?exceptPos:null});if(base||best)previous=base||{profile:normProfile(best.sec),length_mm:best.len||null};return}
   seq.push({marks:labels.map(x=>x.mark),back});
   for(const {mark,l,fixed} of labels)if(!byMark.get(mark)?.profile){
    const e=base?{mark,profile:base.profile,length_mm:base.length_mm,mass_kg:mass,same:back,ocr:Boolean(l.ocr)}
     :{mark,profile:best?normProfile(best.sec):"",length_mm:best?.len||null,mass_kg:mass,same:back,ocr:Boolean(l.ocr)};
    if(fixed){e.read=fixed;e.by_order=true}
    if(weld)e.weld=weld;
    // (its own parts; a mark made like another lists only its changes — «все позиции по К32», «обратно К1» without
    // «кроме» has the parts of that mark)
    if(!derived&&parts.length)e.parts=parts;else if(derived&&back&&!except&&!parts.some(p=>p.section))e.parts_by=back;
    if(some&&!derived&&parts.length)e.parts_some=some;
    if(exceptPos&&back&&!parts.some(p=>p.section))e.parts_except=exceptPos;
    if(like&&back)e.like=back;
    if(lost)e.lost=true;
    if(guessed)e.guessed=true;
    if(mirror)e.mirror=true;
    byMark.set(mark,e);previous=e
   }
  });
  // Groups without a name between two named ones take the marks «Требуется» lists between those, in order, when there
  // are as many of them (a mark lost in both tables does not shift the names onto the wrong groups).
  const named=new Set(byMark.keys());
  seq.forEach((u,i)=>{
   if(u.marks||!(u.best||u.base||u.lost))return;
   let bi=i-1;while(bi>=0&&!seq[bi].marks)bi--;let ai=i+1;while(ai<seq.length&&!seq[ai].marks)ai++;
   const before=bi>=0?seq[bi].marks.at(-1):undefined,after=ai<seq.length?seq[ai].marks[0]:undefined;
   // (Between the last mark before it and the first after it that «Требуется» lists: «Ф8-1» it does not list is passed.)
   const a=Math.max(-1,...seq.slice(0,bi+1).flatMap(x=>x.marks||[]).map(m=>order.indexOf(m)));
   const b=Math.min(order.length,...seq.slice(ai).flatMap(x=>x.marks||[]).map(m=>order.indexOf(m)).filter(k=>k>=0));
   const free=b<=a?[]:order.slice(a+1,b).filter(m=>!named.has(m));
   // (Or the numbers between those of the marks round them, as many as the groups: В10, В11 between В9 and В12.)
   const num=v=>{const m=/^(\D+)(\d+)$/u.exec(v||"");return m&&{a:m[1],n:Number(m[2])}},p=num(before),q=num(after);
   // (At an end of the table, the numbers next to the one mark round them, when «Требуется» lists them all: П45…П49 above
   // П50, П58 after П57.)
   const n=ai-bi-1,lists=ms=>ms.every(m=>order.includes(m)&&!named.has(m));
   const gap=p&&q&&p.a===q.a&&q.n-p.n-1===n?Array.from({length:n},(_,k)=>p.a+(p.n+k+1)).filter(m=>!named.has(m))
    :!p&&q&&bi<0&&q.n-n>0&&lists(Array.from({length:n},(_,k)=>q.a+(q.n-n+k)))?Array.from({length:n},(_,k)=>q.a+(q.n-n+k))
    :p&&!q&&ai>=seq.length&&lists(Array.from({length:n},(_,k)=>p.a+(p.n+k+1)))?Array.from({length:n},(_,k)=>p.a+(p.n+k+1)):[];
   // (Or the mark the group right after it refers to, «позиции 4, 7 по П32-1», when no group has that name: the first group
   // of 053 КМД л.27, its label and its row of «Требуется» lost by the reading — П32-1 had no parts, 08.12.2026.)
   const ref=ai===i+1&&seq[ai]?.back&&!named.has(seq[ai].back)&&!seq.some(x=>x.marks?.includes(seq[ai].back))?seq[ai].back:null;
   // (Or no label read in the whole table and fewer groups than «Требуется» lists: the first marks, in order — the base
   // mark comes first, the mirrored one «обратна» after it — 053 КМД л.17.4 П4-2, П8-2, both labels lost by the reading.)
   const none=bi<0&&ai>=seq.length&&!seq.some(x=>x.marks)&&free.length>n?free.slice(0,n):[];
   const mark=free.length===ai-bi-1?free[i-bi-1]:gap.length===ai-bi-1?gap[i-bi-1]:none.length?none[i-bi-1]:ref&&bi<i-1?null:ref;if(!mark)return;if(mark===ref)named.add(mark);
   const e=u.base?{mark,profile:u.base.profile,length_mm:u.base.length_mm,mass_kg:u.mass,same:u.back,ocr:true,by_order:true}
    :{mark,profile:u.best?normProfile(u.best.sec):"",length_mm:u.best?.len||null,mass_kg:u.mass,same:u.back,ocr:true,by_order:true,lost:u.lost};
   if(u.like)e.like=u.like;
   if(u.guessed)e.guessed=true;
   if(u.parts?.length)e.parts=u.parts;else if(u.partsBy)e.parts_by=u.partsBy;
   if(u.exceptPos)e.parts_except=u.exceptPos;
   if(u.mirror)e.mirror=true;
   if(u.weld)e.weld=u.weld;
   byMark.set(mark,e);u.named=mark
  });
  seq.forEach((u,i)=>{if(!u.guessParts||!u.named)return;const e=byMark.get(u.named);if(!e||e.parts?.length||e.parts_by)return;
   let k=i-1;while(k>=0&&!(seq[k].marks?.length||seq[k].named))k--;const up=k>=0?(seq[k].marks?.at(-1)||seq[k].named):"";
   if(up&&up!==u.named){e.parts_by=up;e.like=e.like||up;if(u.obr)e.mirror=true}});
  for(const e of byMark.values()){const b=e.parts_by&&byMark.get(e.parts_by);if(b?.parts)e.parts=partsBut(b.parts,e)}
  // (some positions of another mark before the mark's own: copies of those rows, each named by the mark it is from)
  for(const e of byMark.values()){const q=e.parts_some,b=q&&q.mark!==e.mark&&byMark.get(q.mark);if(!b?.parts||!e.parts)continue;
   const own=new Set(e.parts.map(p=>p.pos)),take=b.parts.filter(p=>q.pos.includes(p.pos)&&!own.has(p.pos)&&!p.from);
   // (The row's mass says a position the reading lost — «Поз. 1, 2, 4 по марке П78 | 101» read «Поз. 1, 2»: 74 and 23 of
   // 101 leave the 4 kg of the one other part of that mark, «4».)
   const kg=p=>p.all_kg>0?p.all_kg:p.mass_kg>0&&p.count>0?p.mass_kg*p.count:0,rest=q.kg>0?q.kg-take.reduce((v,p)=>v+kg(p),0):0;
   if(rest>0.6){const more=b.parts.filter(p=>!take.includes(p)&&!own.has(p.pos)&&!p.from&&Math.abs(kg(p)-rest)<=0.6);if(more.length===1){take.push(more[0]);take.sort((x,y)=>b.parts.indexOf(x)-b.parts.indexOf(y));q.pos=[...q.pos,more[0].pos].sort((x,y)=>x-y);q.by_mass=true}}
   if(take.length)e.parts=[...take.map(p=>({...p,from:q.mark})),...e.parts]}
  // The row «1 % на сварку» of a mark (the engineer 11.12.2026 «кстати почему не показываешь процент на сварку»): its mass
  // as the sheet writes it when near that per cent of the mark; the reading lost it — that per cent of the parts, the
  // mark's mass being the parts and the weld (П3-2 053 КМД л.17.2: 1 309 / 1,01 → 13; the number under «всех» was read «В»),
  // rounded as the sheet rounds «всех» (whole kg from 1 kg). A group whose parts outweigh its mark by far (rows of several marks
  // in one group, 053 КМД л.29) — none.
  for(const e of byMark.values()){const W=e.weld;delete e.weld;if(!W)continue;const pct=W.pct>0&&W.pct<=5?W.pct:1;
   const sum=(e.parts||[]).reduce((q,p)=>q+(p.all_kg>0?p.all_kg:p.mass_kg>0&&p.count>0?p.mass_kg*p.count:0),0);
   // (The mass of the mark with its first digit lost — «22» of 122, the thin «1» at the rule — is the parts and the weld
   // when they end in what was read: 121 and 1,2 are 122. 053 КМД л.46 П81.)
   if(e.mass_kg>0&&sum>e.mass_kg*2&&e.parts?.every(p=>p.all_kg>0||p.mass_kg>0&&p.count>0)){const full=Math.round(sum*(100+pct)/100),a=String(full),b=String(e.mass_kg);
    if(/^\d+$/.test(b)&&a.length>b.length&&a.endsWith(b)){e.mass_read=e.mass_kg;e.mass_kg=full;e.mass_by_parts=true}}
   // (The mass of the mark not read at all — the cell at the rule, the reading gave letters —: every part of two or more
   // with its mass and the row of the weld there, the parts and the weld. 053 КМД л.44 П73 116, л.47 П86 103.)
   if(!(e.mass_kg>0)&&e.ocr!==false&&(e.parts||[]).length>=2&&e.parts.every(p=>p.all_kg>0||p.mass_kg>0&&p.count>0)){e.mass_kg=Math.round(sum*(100+pct)/100);e.mass_by_parts=true}
   const by=e.mass_kg>0?e.mass_kg*pct/(100+pct):sum*pct/100;if(!(by>0))continue;
   const read=W.kg>0&&Math.abs(W.kg-by)<=Math.max(1,by*0.3);if(!read&&e.mass_kg>0&&sum>0&&Math.abs(e.mass_kg-by-sum)>Math.max(3,e.mass_kg*0.05))continue;
   const w=read?W.kg:by>=1?Math.round(by):Math.round(by*10)/10;
   if(w>0){e.weld_kg=w;e.weld_pct=pct;if(w!==W.kg)e.weld_calc=true}}
  // «Все позиции по Ф6» takes Ф6 as named in the end (a group named by «Требуется» after it was read).
  for(let k=0;k<2;k++)for(const e of byMark.values()){const b=e.like&&byMark.get(e.like);if(b&&b!==e&&b.profile){e.profile=b.profile;e.length_mm=b.length_mm}}
  // A mark with only its mass left («307» of Ф91 whose «подобна Ф86» the reading lost), or made like a mark whose name
  // was lost: the marks of the table with the same mass of one mark (three digits or more) are what it is like, when
  // they are all of one section (and one length, for the length).
  for(const e of byMark.values()){
   if(e.profile&&!e.guessed||!(Number(e.mass_kg)>=100))continue;
   const mates=[...byMark.values()].filter(o=>o!==e&&o.profile&&!o.guessed&&o.mass_kg===e.mass_kg),profiles=new Set(mates.map(o=>o.profile)),lengths=new Set(mates.map(o=>o.length_mm||0));
   if(profiles.size!==1)continue;
   e.profile=mates[0].profile;if(lengths.size===1)e.length_mm=mates[0].length_mm||e.length_mm;else if(e.guessed)e.length_mm=null;e.by_mass=mates[0].mark
  }
  for(const e of byMark.values()){
   if(!e.profile&&e.same&&byMark.get(e.same))e.profile=byMark.get(e.same).profile;
   out.push({mark:e.mark,profile:e.profile,mass_kg:e.mass_kg,length_mm:e.length_mm,...(e.ocr?{ocr:true}:{}),...(e.by_order?{by_order:true}:{}),...(e.read?{read:e.read}:{}),...(e.by_mass?{by_mass:e.by_mass}:{}),...(e.lost&&!e.profile?{lost:true}:{}),...(e.parts?{parts:e.parts,...(e.parts_by?{parts_by:e.parts_by}:{})}:{}),...(e.parts_except?{parts_except:e.parts_except}:{}),...(e.same?{same:e.same}:{}),...(e.mirror?{mirror:true}:{}),...(e.weld_kg>0?{weld_kg:e.weld_kg,weld_pct:e.weld_pct,...(e.weld_calc?{weld_calc:true}:{})}:{})})
  }
 }
 return out
}
// Fasteners (метизы) in any table of the sheet: «Болт М20-6gх60.58 ГОСТ 7798-70», «Гайка М20.5», «Шайба 20».
// The designation is the run of close items from the item word; the next column (count, mass) is apart by a gap.
// The count is read under a «Кол.» header, or left of the «Масса» columns when OCR lost that header.
const CLASS_NOTE=/кл(?:асс)?\.?\s*(?:пр(?:оч[а-яё]*)?\.?)?\s*(\d{1,2}\.\d)\b/iu;
// Holes of an assembly sheet as its notes give them: «Все отверстия Ø23, кроме оговоренных» («Неоговоренные отверстия
// ф23мм»), «отв. Ø27», «отверстия под
// болты М24-∅27 выполнять сверлением» — the diameters, the one for all first.
function holeNotes(texts){
 const all=[],other=[],said=[];
 // A note written in pieces of one line («2. Все отверстия» «Ç» «23 мм, кроме оговоренных.» — «Ç» is the sign Ø of a
 // CAD font without it): the pieces close together are read as one.
 const runs=[];
 for(const r of rowsOf(texts.filter(t=>Math.abs(Math.round(t.angle||0))<10),3)){let run=null;
  for(const t of r.items){const z=t.size||10;if(run&&t.x-run.end<=z*1.2){run.str+=" "+t.str;run.end=t.x+(t.width||String(t.str).length*z*0.55)}else{run={str:String(t.str),end:t.x+(t.width||String(t.str).length*z*0.55)};runs.push(run)}}}
 for(const t of [...texts,...runs]){const s=String(t.str||"").replace(/\s+/g," ");let m;
  if((m=/(?:вс[еи]|неоговоренн\S*)\s+отверсти\S*\s*(?:—|-|–)?\s*[ØøФ∅Ç⌀]\s*(\d{1,2}(?:[.,]\d)?)/iu.exec(s))){all.push(+m[1].replace(",","."));said.push(s.trim())}
  else if((m=/(?:отв\.?|отверсти\S*)\s*(?:под\s+болты\s+М\s*\d{2}\s*[-–—]\s*)?[ØøФ∅Ç⌀]\s*(\d{1,2}(?:[.,]\d)?)/iu.exec(s))){other.push(+m[1].replace(",","."));if(/под\s+болт/iu.test(s))said.push(s.trim())}}
 const d=[...new Set([...all,...other])];
 return d.length?{all_mm:all[0]||null,diameters_mm:d,notes:[...new Set(said)].slice(0,4)}:null
}
const FASTENER_WORD=/^(?:фундаментн\S*\s+)?(?:Болт|Гайк|Шайб|Шпильк|Анкер|Саморез|Винт|Заклеп|Заклёп)/iu;
function fastenerTable(texts){
 // The count column: «Кол.», or «шт» of a «Кол-во, шт» header split in two; of several (the mass per piece is also
 // «шт.»), the first one right of the designation.
 const out=[],heads=texts.filter(t=>/^(?:Кол(?:-во|ичество|\.)?\.?|шт\.?)$/iu.test(t.str.trim()));
 // «Ведомость временных (монтажных) метизов» — bolts of the erection only; «постоянных» stay in the structure.
 const titles=texts.filter(t=>/метиз|болт/iu.test(t.str)&&/ведомост|временн|монтажн|постоянн/iu.test(t.str));
 for(const row of rowsOf(texts)){
  const at=row.items.findIndex(t=>FASTENER_WORD.test(t.str));if(at<0)continue;
  const run=[row.items[at]];
  for(const t of row.items.slice(at+1)){
   const prev=run[run.length-1],gap=t.x-(prev.x+(prev.width||prev.str.length*(prev.size||8)*0.55));
   if(gap>Math.max(8,(prev.size||8)*1.5))break;
   // A bare number after the standard is the next column (the thickness of the package, the count), however close.
   if(/^\d{1,4}$/.test(t.str.trim())&&/(?:ГОСТ|ISO|DIN|EN|СТ\s*РК|ОСТ)\s*[\d.-]*\d[-.]\d{2,4}\*?$/iu.test(run.map(r=>r.str).join(" ").trim()))break;
   run.push(t)
  }
  const text=run.map(t=>t.str).join(" ").replace(/\s+/g," ").trim(),f=parseFastener(text);
  if(!f)continue;
  // Only a header over this table: right of the designation, not the «Кол-во» of a specification beside it.
  const end=run[run.length-1],near=heads.filter(h=>h.y<row.y&&row.y-h.y<1600&&h.x>row.items[at].x&&h.x-row.items[at].x<900);
  const top=Math.max(...near.map(h=>h.y)),head0=near.filter(h=>top-h.y<40&&h.x>end.x-10).sort((a,b)=>a.x-b.x)[0]||near.sort((a,b)=>b.y-a.y)[0];
  // Without the «Кол.» header (lost by OCR of a pasted table) the count is the whole number just left of the «Масса»
  // columns («Масса, кг» over «1 шт.|общ.» or «1000шт|общ.»): the thickness of the package is left of it. A «Кол.» right
  // of this table's «Масса» is of the table beside it (ГПЭС л. 122, В112: the specification right of the fasteners, its
  // «1» of the row at that height read as 1 bolt, 1 nut, 1 washer — the sheet gives 12, 24, 24).
  const mass0=texts.filter(h=>/^(?:Масса|Вес|1000\s*шт|1\s*шт)/iu.test(h.str.trim())&&h.y<row.y&&row.y-h.y<400&&h.x>end.x).sort((a,b)=>a.x-b.x)[0];
  const head=head0&&mass0&&head0.x>mass0.x+5?null:head0,mass=!head&&mass0;
  const qty=head?row.items.find(t=>t.x>end.x&&Math.abs(t.x-head.x)<30&&/^\d{1,5}$/.test(t.str)):
   mass?row.items.filter(t=>t.x>end.x&&t.x<mass.x-2&&/^\d{1,5}$/.test(t.str)).sort((a,b)=>b.x-a.x)[0]:null;
  const title=titles.filter(t=>t.y<row.y&&row.y-t.y<400&&Math.abs(t.x-row.items[at].x)<400).sort((a,b)=>b.y-a.y)[0];
  // The class written apart, in the «Примечание» column of the row («кл. пр. 8.8», «оцинк.» under it).
  // «-//-» there (and the standard «-//-») repeats the row above.
  const size=row.items[at].size||8,beside=texts.filter(t=>t.x>end.x&&Math.abs(t.y-row.y)<=size*1.3);
  const note=f.strength_class?null:beside.map(t=>CLASS_NOTE.exec(t.str)).find(Boolean),above=out[out.length-1];
  const ditto=!note&&!f.strength_class&&above&&above.item===f.item&&beside.some(t=>/^[-–—]?\s*[\/|]{2}\s*[-–—]?$/u.test(t.str.trim()));
  out.push({text,item:f.item,d_mm:f.d_mm,length_mm:f.length_mm,strength_class:f.strength_class||(note?note[1]:ditto?above.strength_class:null),tensile_MPa:f.tensile_MPa,
   standard:f.standard,standard_note:f.standard_note,high_strength:f.high_strength,steel:f.steel,count:qty?Number(qty.str):null,...(title&&/временн|монтажн/iu.test(title.str)?{temporary:true}:{})})
 }
 return out
}
// Standards the sheet cites («ГОСТ 26020-83», «ГОСТ 27772-2015», «DIN 933») with what the registry says: a replaced or
// cancelled edition gets a note for the engineer.
// The same pattern as the global base: ГОСТ, СТ РК, СП/СН/НТП РК, СТО АСЧМ, DIN, ISO.
const STD_CITED=new RegExp(require("./ai-global-kb").STD_SOURCE,"giu");
let globalKb=null;
function standardsCited(texts){
 if(!globalKb){try{globalKb=require("./ai-global-kb").createGlobalKnowledge()}catch{return[]}}
 const seen=new Map();
 for(const row of rowsOf(texts))for(const m of row.items.map(t=>t.str).join(" ").matchAll(STD_CITED)){
  const k=m[0].replace(/\s+/g," ").trim();if(seen.has(k))continue;
  const s=globalKb.standardOf(k);
  seen.set(k,{designation:k,known:Boolean(s?.known),group:s?.group||null,current:s?.current?.designation||null,kz_current:s?.kz_current?.designation||null,note:s?.note||""})
 }
 return[...seen.values()]
}
// Sheet number, document code and name from the stamp, for choosing sheets before the analysis.
function sheetStamp({texts=[],widthPt=0,heightPt=0}={}){
 const med=median(texts.map(t=>t.size))||10,stamp=stampOf(texts,widthPt,heightPt,med);
 return{code:stamp.code,name:stamp.name}
}
const assemblyTextOf=texts=>texts.some(t=>/^Спецификация\s+на\s+отправочн|^Тре[бдв]уется|^изготовить$|^Отправочная/u.test(t.str));
// Shipping marks named by the stamp of an assembly sheet («Сегмент 9 · А003855-а»).
// The marks of a stamp in its order, ranges opened: «Ф106-Ф117, Ф154-Ф157».
// «Колонна П1-2, П2-2» (053-2026 КМД л.7): parts of the tier 2, not the range П1…П2 — the range made the marks П1 and
// П2 of the stamp, the specification of the sheet went to the mark П1 and on to every purlin П1 of the КМ (89 on the
// engineer's scheme, 01.12.2026). «Xn-k» with no letter after the dash is a part when k is not above n, or when another
// mark of the line ends with the same «-k».
function partMarks(str){const toks=[...String(str||"").matchAll(/([А-ЯЁA-Z]{1,3})(\d{1,4})\s*[-–]\s*(\d{1,4})(?!\d)/gu)];
 const by=new Map();for(const m of toks)by.set(m[3],(by.get(m[3])||0)+1);
 return new Set(toks.filter(m=>+m[3]<=+m[2]||by.get(m[3])>1).map(m=>m[1]+m[2]+"-"+m[3]))}
const stampOrder=str=>{const parts=partMarks(str);return[...new Set([...String(str||"").matchAll(/([А-ЯЁ]{1,3})(\d{1,4})(?:\s*[-–]\s*(?:\1\s?)?(\d{1,4})(?!\d))?/gu)]
 .flatMap(m=>m[3]&&parts.has(m[1]+m[2]+"-"+m[3])?[m[1]+m[2]+"-"+m[3]]:m[3]&&+m[3]>+m[2]&&+m[3]-+m[2]<=60?Array.from({length:+m[3]-+m[2]+1},(_,i)=>m[1]+(+m[2]+i)):[m[1]+m[2]]))].filter(m=>!STEEL.test(m))};
const stampMarks=stamp=>[...new Set(String(stamp?.name||"").split(" · ").flatMap(part=>titleMarks(part.trim())||[]))];
// Element names with their marks in the stamp of an assembly sheet: «Колонна Ф52, Ф53», «Распорка Ф76-Ф81, · связь
// горизонтальная Ф82, Ф83», «Ригель фахверка · Ф101-Ф106». A range is every number between its ends. The name is the
// words before the marks — from the last capitalised word (the object and building come first in the stamp), or all
// the words after the previous marks. [{mark, name}].
const STAMP_MARK=/^([А-ЯЁA-Z]{1,3})(\d{1,4})$/u;
function stampNames(str){
 // (a mark written with a space after its letters — «Стропильная ферма П 91-1, П92-1» of 053 КМД л.49.2 — is one mark: the
 // stamp gave П92-1 only, and the specification of П91-1 was taken for a slip and named П92-1, 11.12.2026)
 str=String(str||"").replace(/(^|[\s,(])(?!КМД?\s|АР\s|КЖ\s)([А-ЯЁ]{1,3})\s+(?=\d{1,4}\s*[-–]\s*\d{1,2}(?!\d))/gu,"$1$2");
 const words=String(str||"").replace(/[·,;]/gu," ").replace(/\s*[-–—]\s*(?=[А-ЯЁA-Z]{1,3}\d|\d)/gu,"-").split(/\s+/u).filter(Boolean);
 const out=[],parts=partMarks(str);let run=[],afterMarks=false;
 for(let w of words){
  if(parts.has(w.replace(/\.+$/u,"")))w=w.replace(/\.+$/u,"");
  const part=parts.has(w),range=part?null:/^([А-ЯЁA-Z]{1,3})(\d{1,4})-(?:([А-ЯЁA-Z]{1,3}))?(\d{1,4})$/u.exec(w),one=part||STAMP_MARK.exec(w);
  if(!range&&!one){if(afterMarks){run=[];afterMarks=false}run.push(w);continue}
  if(STEEL.test(w))continue;
  const start=run.findLastIndex(x=>/^[А-ЯЁ][а-яё]/u.test(x)),name=(afterMarks||start<0?run:run.slice(start)).join(" ");
  if(!/^[А-ЯЁа-яё][а-яё]+/u.test(name)){afterMarks=true;continue}
  const marks=[];
  if(range&&(!range[3]||range[3]===range[1])&&Number(range[4])>Number(range[2])&&Number(range[4])-Number(range[2])<=60)for(let n=Number(range[2]);n<=Number(range[4]);n++)marks.push(range[1]+n);
  else if(one)marks.push(w);
  for(const mark of marks)if(!out.some(o=>o.mark===mark))out.push({mark,name:name[0].toUpperCase()+name.slice(1)});
  // The marks of one name go on until the next words.
  if(!afterMarks){run=name.split(" ");afterMarks=true}
 }
 return out
}
// Marks read by OCR from a pasted table («ВИ3», «В1390», «В0» for В143, В139, В40) are checked against the marks the
// sheet's text layer names (view titles, notes): a mark it does not know is the one mark of the sheet left over when
// only one is left (or the known mark it begins with); otherwise it is not taken, and the sheet keeps what was not read.
function checkOcrMarks(list,known,unread,table,prefer=[]){
 if(!known.size)return list;
 const ok=list.filter(e=>!e.ocr||known.has(e.mark)),bad=list.filter(e=>e.ocr&&!known.has(e.mark));
 const left=[...known].filter(m=>!ok.some(e=>e.mark===m));
 for(const e of bad){
  // (a mark the stamp names itself is that mark, not a shorter known one it starts with: «П1-2» of «Требуется» 053 КМД
  // л.7.2 cut to «П1» of the notes — the specification of the sheet then lost both its marks)
  if(prefer.includes(e.mark)&&!ok.some(o=>o.mark===e.mark)){ok.push(e);if(left.includes(e.mark))left.splice(left.indexOf(e.mark),1);continue}
  // (the one mark of the stamp left unread when other marks of the notes are left too: «Т0» of П9-2, 053 КМД л.7-9)
  const mine=left.filter(m=>prefer.includes(m));
  // (digits read as letters, «ПЗ1-1» of П31-1 — the tier of the stamp's П31, 053 КМД л.26-29)
  const fx=String(e.mark).replace(/^([А-ЯЁA-Z]{1,3}?)([\dЗзОоOoIl|][\dЗзОоOoIl|\-\/]*)$/u,(m,a,b)=>a+b.replace(/[Зз]/gu,"3").replace(/[ОOоo]/gu,"0").replace(/[Il|]/gu,"1"));
  if(fx!==e.mark&&(known.has(fx)||prefer.some(m=>fx.startsWith(m+"-")))&&!ok.some(o=>o.mark===fx)){ok.push({...e,mark:fx,read_as:e.mark});if(left.includes(fx))left.splice(left.indexOf(fx),1);continue}
  const to=left.find(m=>e.mark.startsWith(m))||(bad.length===1&&left.length===1?left[0]:bad.length===1&&mine.length===1?mine[0]:null);
  if(to){ok.push({...e,mark:to,read_as:e.mark});left.splice(left.indexOf(to),1)}else unread.push({table,text:e.mark})
 }
 return ok
}
// The letter of an I-beam in a CAD italic is lost by OCR: «двутавр 35Ш2» read «3512», «3502». The sheet says the letter
// elsewhere (the «Выборка металла», a section's label «35Ш2»): taken from there when one letter fits; otherwise the
// profile stays unread rather than made up.
function ibeamLetters(list,texts,unread){
 return list.map(e=>{
  const m=/^(I|Св\.I)(\d{2})([106])(\d)$/u.exec(e.profile||"");if(!m||!e.ocr)return e;m.splice(3,1);const six=/^(?:I|Св\.I)\d{2}6/u.test(e.profile);
  const re=new RegExp("(?:^|[^\\d])"+m[2]+"\\s*(ДБ|ДШ|[БШКМ])(С?)\\s*"+m[3]+"(?!\\d)","u");
  // (its digits as OCR reads them too: «дбутоёр З5Ш2»)
  const found=[...new Set(texts.map(t=>re.exec(cyr(String(t.str)))||re.exec(profileWords(cyr(String(t.str))))).filter(Boolean).map(x=>x[1]+x[2]))];
  if(found.length===1)return{...e,profile:m[1]+m[2]+found[0]+m[3],read_as:e.profile};
  // (a «Б» read as «6» — «I3562» of П121…П135, 053 КМД л.30-32: no I-beam has a 6 there)
  if(six&&!found.length)return{...e,profile:m[1]+m[2]+"Б"+m[3],read_as:e.profile};
  unread.push({table:"Спецификация",text:e.mark+": "+e.profile});return{...e,profile:"",profile_read:e.profile}
 })
}
// The box sign of a tube drawn as a small square of lines just before a bare size («□140х4» on a leader: the text
// layer holds «140х4» alone).
function boxSigns(texts,segments){
 const bare=texts.filter(t=>!t.ocr&&/^\d{2,3}\s*[хx×]\s*\d{1,2}(?:[.,]\d)?$/u.test(String(t.str).trim()));if(!bare.length)return texts;
 const short=segments.filter(g=>{const l=Math.hypot(g.a.x-g.b.x,g.a.y-g.b.y);return l>=3&&l<=20});
 const vert=short.filter(g=>Math.abs(g.a.x-g.b.x)<0.3),hor=short.filter(g=>Math.abs(g.a.y-g.b.y)<0.3);
 const has=(list,f)=>list.some(f),near=(a,b,d=1.2)=>Math.abs(a-b)<=d;
 const boxed=new Set(bare.filter(t=>{const z=t.size||10;
  return vert.some(v=>{const x=v.a.x,y0=Math.min(v.a.y,v.b.y),y1=Math.max(v.a.y,v.b.y),L=y1-y0;
   if(x>t.x+1||x<t.x-6||L<z*0.35||L>z*1.1||Math.abs(y1-t.y)>z*0.35)return false;
   return has(vert,u=>near(u.a.x,x-L,1.5)&&near(Math.min(u.a.y,u.b.y),y0)&&near(Math.max(u.a.y,u.b.y),y1))&&
    [y0,y1].every(y=>has(hor,h=>near(h.a.y,y)&&near(Math.min(h.a.x,h.b.x),x-L,1.5)&&near(Math.max(h.a.x,h.b.x),x,1.5)))})}));
 return boxed.size?texts.map(t=>boxed.has(t)?{...t,str:"□"+String(t.str).trim()}:t):texts
}
// The rolled sections the sheet's «Выборка металла» lists (I-beams, channels, tubes; not angles and sheets).
function metalProfiles(texts){
 const out=new Set();
 for(const head of texts.filter(t=>/^Выборка/u.test(String(t.str)))){
  const end=Math.min(head.y+700,...texts.filter(t=>t.y>head.y&&t.y<head.y+700&&Math.abs(t.x-head.x)<300&&/^(Итого|Всего|Масса\s+стали)/u.test(String(t.str))).map(t=>t.y));
  for(const t of texts)if(t.y>head.y&&t.y<end&&t.x>head.x-200&&t.x<head.x+300){const v=profileWords(cyr(String(t.str)));
   if(ROLLED.test(v)&&!/^(уголок|L|∟|\{)/iu.test(v)&&sectionLike(t.str))out.add(normProfile(t.str));
   // (an I-beam's size alone, its zero and three read as letters — «5ОШСЗ» of «Св. двутавр 50Ш3», 053 КМД л.17.2)
   else{const m=/^(\d{2,3})(Ш|Б|К)[СC]?(\d)$/u.exec(String(t.str).trim().replace(/[ОOоo]/gu,"0").replace(/[Зз]/gu,"3"));if(m)out.add(m[1]+m[2]+m[3])}}
 }
 return[...out]
}
function extractSheet({texts=[],widthPt=0,heightPt=0,segments=[]}={}){
 texts=boxSigns(texts,segments);
 const med=median(texts.map(t=>t.size))||10;
 const stamp=stampOf(texts,widthPt,heightPt,med),own=stampMarks(stamp).filter(m=>/\d{5}/.test(m));
 // A sheet of one shipping mark in plant numbering: other numbers in view titles are its parts.
 const views=assemblyViews(texts,widthPt,heightPt,med,segments).filter(v=>v.levels.length>=2||v.length_mm)
  .filter(v=>!own.length||v.marks.some(m=>own.includes(m)));
 // (ranges of the stamp and the notes, «Ф26-Ф28», «В1 - В4», and the sheet's title «Колонна К77» count too)
 const range=str=>[...String(str).matchAll(/([А-ЯЁ]{1,3})(\d{1,4})\s*[-–]\s*\1?(\d{1,4})(?!\d)/gu)].flatMap(m=>+m[3]>+m[2]&&+m[3]-+m[2]<=60?Array.from({length:+m[3]-+m[2]+1},(_,i)=>m[1]+(+m[2]+i)):[]);
 const known=new Set(texts.filter(t=>!t.ocr).flatMap(t=>[...(titleMarks(t.str)||titleMarks(String(t.str).replace(/^[А-ЯЁ][а-яё]{3,}\s+/u,""))||[]),...range(t.str)]).filter(m=>!/^[A-Z]\d$/.test(m))),unread=[];
 const table=requiredTable(texts),required=checkOcrMarks([...table],known,unread,"Требуется",stampOrder(stamp?.name)),elements=elementTable(texts);
 // The groups of the specification go in the order of the stamp («Ф106-Ф117, Ф154-Ф157») when it names every mark of
 // «Требуется»: the marks made on the sheet that «Требуется» does not list (needed on another scheme) are places too.
 // «Требуется» copied from another sheet without its marks changed: 053 КМД л.80 «Колонна П6-3, П5-3» — the table
 // under «Спецификация» of П6-3/П5-3 says П1-3, П2-3 (of л.69). The stamp names as many marks and the table none of
 // them: the stamp's (engineer 09.12.2026 «П1-3» — the sheet of П6-3 had made a second П1-3 without П6-3).
 {const ttl=stampOrder(stamp?.name);if(ttl.length&&required.length===ttl.length&&!required.some(r=>ttl.includes(r.mark))&&required.every(r=>/-\d/u.test(r.mark)===/-\d/u.test(ttl[0])))
  required.forEach((r,i)=>Object.assign(r,{read_as:r.mark,mark:ttl[i],sheet_slip:"Требуется"}))}
 const need=required.map(r=>r.mark),titled=stampOrder(stamp?.name),order=titled.length&&need.every(m=>titled.includes(m))?titled:need;
 const spec=ibeamLetters(checkOcrMarks(specTable(texts,order),known,unread,"Спецификация",titled),texts,unread);
 {const whole=requiredByOrder(texts,required,spec,known,titled);if(whole!==required)required.splice(0,required.length,...whole)}
 // A mark of a table the reading made into something no mark of the stamp is («R50», a radius beside the table; «Т0»
 // of П9-2, 053 КМД л.7-9, л.10-16), when the stamp's marks the table lacks follow in its order: the first of them.
 for(const list of [spec,required])if(titled.length){const pre=new Set(titled.map(m=>m.replace(/\d.*$/u,"")));
  const odd=list.filter(e=>!titled.includes(e.mark)&&!pre.has(String(e.mark).replace(/\d.*$/u,""))),miss=titled.filter(m=>!list.some(e=>e.mark===m));
  const fx=m=>String(m).replace(/^([А-ЯЁA-Z]{1,3}?)([\dЗзОоOoIl|][\dЗзОоOoIl|\-\/]*)$/u,(x,a,b)=>a+b.replace(/[Зз]/gu,"3").replace(/[ОOоo]/gu,"0").replace(/[Il|]/gu,"1"));
  for(const e of odd){const f=fx(e.mark);if(f!==e.mark&&(titled.includes(f)||titled.some(m=>f.startsWith(m+"-")))&&!list.some(o=>o.mark===f)){Object.assign(e,{read_as:e.mark,mark:f});odd.splice(odd.indexOf(e),1);break}}
  if(odd.length===1&&miss.length){unread.push({table:list===spec?"Спецификация":"Требуется",text:odd[0].mark});Object.assign(odd[0],{read_as:odd[0].mark,mark:miss[0]})}}
 // The one mark whose member row the reading could not make out takes the one rolled section of the «Выборка металла»
 // no other row of the sheet has (В146: «Тр.□140х4» beside the «Двутавр 25Ш1» of В142).
 {const lost=spec.filter(e=>e.lost&&!e.profile),free=metalProfiles(texts).filter(p=>!spec.some(e=>e.profile===p));
  if(lost.length===1&&free.length===1)Object.assign(lost[0],{profile:free[0],from_sheet:"Выборка металла"});
  // (a member row of a word without its size — «СВ. Двутавр 5545» of П3-2 —: the one I-beam, channel or tube of the
  // «Выборка металла» no other row has; the marks «обратна» that mark take it too)
  const bare=spec.filter(e=>!e.profile&&!e.same&&(e.parts||[]).some(p=>!p.section&&p.length_mm));
  if(!lost.length&&bare.length===1&&free.length===1)Object.assign(bare[0],{profile:free[0],from_sheet:"Выборка металла"});
  for(const e of spec)if(e.from_sheet==="Выборка металла"){const p=(e.parts||[]).filter(p=>!p.section&&p.length_mm).sort((a,b)=>b.length_mm-a.length_mm)[0];
   if(p){p.section=e.profile;e.length_mm=e.length_mm||p.length_mm}
   for(const o of spec)if(o.same===e.mark&&!o.profile)Object.assign(o,{profile:e.profile,length_mm:o.length_mm||e.length_mm})}
  // A pair of marks on a sheet that says «обратна» where only the first has its rows (the second mark's label lost by
  // the reading, «П2-1 обратна П1-1» of 053 КМД л.1-6): the second is that mark mirrored.
  // (a row of no position and no section is not a part: «12» of «1 % на сборку» under the label «12-2» of П2-2, 053 КМД
  // л.7.2 — the twin П2-2 took that row for its parts and not those of П1-2)
  {const has=e=>(e?.parts||[]).some(p=>p.section||p.pos!=null),two=spec.filter(e=>!e.same);
   // («Все позиции по …», «Все | по» without «обратна» — the same parts, not mirrored: П4-1 of П3-1, 053 КМД л.1-6)
   const flip=texts.some(t=>/обратн/iu.test(String(t.str))),mass=m=>required.find(r=>r.mark===m)?.mass_kg,
    // (or the two marks of «Требуется» weigh the same: П6-2 of П5-2, 1308 кг each, 053 КМД л.7-9)
    twin=two.length===2&&mass(two[0].mark)>0&&mass(two[0].mark)===mass(two[1].mark),like=flip||twin||texts.some(t=>/^(?:Все|все)(?:\s+(?:позиции|детали))?(?:\s+по)?$/u.test(String(t.str).trim()));
   if(two.length===2&&like&&has(two[0])!==has(two[1])){const[a,b]=has(two[0])?two:[two[1],two[0]];
    Object.assign(b,{same:a.mark,...(flip?{mirror:true}:{}),parts_by:a.mark,profile:b.profile||a.profile,length_mm:b.length_mm||a.length_mm})}
   // (a mark read «по» another without rows of its own — П10-2 «все позиции по П9-2» — has that mark's parts)
   for(const e of spec)if(e.same&&!has(e)&&!e.parts_by){const a=spec.find(o=>o.mark===e.same);if(has(a))Object.assign(e,{parts_by:a.mark,...(flip&&spec.length===2?{mirror:true}:{})})}
   // (the second mark of the stamp not read in the table at all, the first with its rows: П8-2 «обратна П4-2»)
   const miss=titled.filter(m=>!spec.some(e=>e.mark===m));
   if(spec.length===1&&titled.length===2&&miss.length===1&&has(spec[0])&&(flip||mass(titled[0])>0&&mass(titled[0])===mass(titled[1])))
    spec.push({mark:miss[0],profile:spec[0].profile,mass_kg:mass(miss[0])||spec[0].mass_kg,length_mm:spec[0].length_mm,ocr:true,same:spec[0].mark,parts_by:spec[0].mark,...(flip?{mirror:true}:{})})}
  for(const o of spec)if(o.parts_by){const b=spec.find(e=>e.mark===o.parts_by);if(b?.parts)o.parts=partsBut(b.parts,o)}}
 // A mark the specification gives no section (its rows on another sheet, or not read) takes the one rolled section
 // labelled in its own view.
 for(const v of views)if(v.profile)for(const mark of v.marks){
  const e=spec.find(r=>r.mark===mark);
  if(e&&!e.profile)Object.assign(e,{profile:v.profile,from_view:true});
  else if(!e&&(required.some(r=>r.mark===mark)||!required.length))spec.push({mark,profile:v.profile,mass_kg:null,length_mm:v.length_mm||null,from_view:true})
 }
 const levels=texts.map(t=>levelMm(t.str)).filter(v=>v!==null);
 const assemblyText=assemblyTextOf(texts);
 // I-beams «30Ш2» of ГОСТ 26020-83 and of ГОСТ Р 57837-2017 differ (40Б1: 48,1 and 56,6 кг/м): the standard the
 // sheet cites goes with each such section; a sheet citing both or neither leaves it open.
 const standards=standardsCited(texts);
 const ib=[...new Set(standards.map(x=>/26020/.test(x.designation)?"ГОСТ 26020-83":/57837/.test(x.designation)?x.designation:"").filter(Boolean))];
 if(ib.length===1)for(const r of [...elements,...spec])if(/^I?\d{2,3}(?:ДБ|ДШ|[БШК])\d/u.test(r.profile||""))r.profile_standard=ib[0];
 // A sheet of one shipping mark: its single «Требуется» row is that mark even when the row names another
 // (a table copied from another sheet); the engineer sees the difference.
 if(own.length===1&&required.length===1&&required[0].mark!==own[0]){
  const norm=m=>m.replace(/A/g,"А").toLowerCase();
  // The table writes the revision letter the stamp left out («А003727» — «А003727-а»): the table's mark is fuller.
  if(norm(required[0].mark).startsWith(norm(own[0])+"-"));
  else if(norm(required[0].mark)!==norm(own[0]))required[0]={...required[0],mark:own[0],table_mark:required[0].mark,warning:"в таблице «Требуется» указана марка "+required[0].mark+", в штампе — "+own[0]};
  else required[0]={...required[0],mark:own[0]}
 }
 // The stamp alone names the mark when the table was not read: one piece is not assumed, the count stays open.
 if(own.length===1&&!required.length&&assemblyTextOf(texts))required.push({mark:own[0],count:table.unnamed===1?table.unnamedCount:null,mass_kg:null,from:"stamp"});
 // The holes of each member at their places on its views (src/ai-holes-extract.js): «Все отверстия Ø23» names those no
 // callout does.
 const holes=holeNotes(texts),drill=views.length&&segments.length<=80000?require("./ai-holes-extract").sheetHoles({texts,segments,widthPt,heightPt},{views,allMm:holes?.all_mm||null}):null;
 // The plates across each member (ribs, connection plates) at their places on its views.
 // (the views of all members, holes or none: the plates on them, the place of a cut of a plate drawn apart on them)
 const seeded=views.length&&segments.length<=80000?require("./ai-holes-extract").sheetHoles({texts,segments,widthPt,heightPt},{views,allMm:holes?.all_mm||null,seed:true,withMembers:true}):null;
 const plates=seeded?require("./ai-holes-extract").sheetPlates({texts,segments,widthPt,heightPt},{views,allMm:holes?.all_mm||null,seeded}).filter(m=>m.plates.length||m.gussets):[];
 // The positions of the specification at their places on the views (a number in a circle, its leader to the part).
 // (a cut's outline none of whose sizes is the part's: a piece of it, its place across left open)
 const place=seeded?require("./ai-parts-place").fitCuts(require("./ai-parts-place").sheetParts({texts,segments,widthPt,heightPt},{seeded,views,allMm:holes?.all_mm||null}),spec):[];
 // (a plan of a member with a view of its own — «1 - 1», «3 - 3» of a beam —: the level of its cut off the axis, + down, and
 // the way it looks, + down the sheet: the flange its holes are in)
 // (such a plan through the web — «3 - 3» of В112 over its bottom flange, the web's lines between its holes, lost to the
 // holes' own search —: its view as the parts' search finds it)
 const plans=[];
 if(place.cutLevels?.size)for(const v of seeded.views||[]){const c=place.cutLevels.get(String(v.title||"").trim());
  if(!c||v.main||!v.holes.some(h=>!h.part)||(drill?.views||[]).some(w=>String(w.title).trim()===String(v.title).trim()&&String(w.marks)===String(v.marks)&&Math.abs(w.length_mm-v.length_mm)<=5&&w.leg===v.leg))continue;
  plans.push(v)}
 const drilled=[...(drill?.views||[]),...plans];
 if(place.cutLevels?.size)for(const v of drilled){const c=place.cutLevels.get(String(v.title||"").trim());if(c&&!v.main){v.cut_level_mm=c.level_mm;if(c.look)v.look=c.look}}
 // The ends cut aslant on the main views (a tube cut over its seat, the cap inside).
 const bevels=seeded?require("./ai-parts-place").sheetBevels({texts,segments,widthPt,heightPt},{seeded}):[];
 // The plates drawn apart with their holes (a base plate «1 - 1», an end plate «2 - 2»), at their cuts.
 const sections=seeded?.sections||[];if(drill)delete drill.sections;
 // The level of the start of an upright view of the holes, of the plates (a column's body with a part beside it higher
 // up starts lower: ГПЭС В132 — the I's holes from +4,812 under its cap, the tube's from +6,800).
 const lv=seeded?require("./ai-parts-place").levelsOf(seeded,views):null;
 if(lv?.size)for(const v of [...drilled,...plates]){const f=v.frame,z=f&&f.u.y>0.99&&[...(v.marks||[]),v.mark].map(m=>lv.get(m)).find(Boolean);if(z)v.top_mm=z(f.s0)}
 // The mass of a mark in the specification with digits the reading lost or misread where «Требуется» gives it whole:
 // «59» / «5159» of У105-1, «1076» / «4076» of У105-2, «586» / «5860» of П32-2 (053, 055 КМД, the tables are pictures)
 // — the mass of «Требуется» (its digits contain the other's, or differ only in the first).
 for(const e of spec){const r=required.find(x=>x.mark===e.mark),a=String(Math.round(e.mass_kg||0)),b=String(Math.round(r?.mass_kg||0));
  if(!r||!e.mass_kg||!r.mass_kg||a===b||!e.ocr)continue;
  if(b.length>a.length&&a.length>=2&&(b.endsWith(a)||b.startsWith(a))||b.length===a.length&&b.length>=3&&a.slice(1)===b.slice(1))Object.assign(e,{mass_read:e.mass_kg,mass_kg:r.mass_kg})}
 return{stamp,views,required,elements,spec,fasteners:fastenerTable(texts),holes,...(drilled.length?{drill:{...(drill||{}),views:drilled}}:{}),...(plates.length?{plates}:{}),...(place.length?{place}:{}),...(bevels.length?{bevels}:{}),...(sections.length?{sections}:{}),standards,levelCount:levels.length,assemblyText,...(unread.length?{unread}:{})}
}
module.exports={extractSheet,exceptOf,requiredRows,requiredByOrder,sheetStamp,stampNames,partMarks,profileBefore,titleMarks,levelMm,rowsOf,specTable,specCells,cellAccept,specPictures,specGrid,vectorRules,regrid,joinedRows,refText,gridTexts,groupCells,groupMass,pickRow,sectionLike,normProfile,fastenerTable,standardsCited};
