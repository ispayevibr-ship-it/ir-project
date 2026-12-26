"use strict";
/*
 * IR Project: АР read from its sheets without AI (the engineer, 25.10.2026: «Ар чертеж вообще ничего не
 * раставляется»; «сэндвич панель (если есть цвет, то и цвет тоже), окна, все 100% должен показывать»).
 * - specifications of sandwich panels («Спецификация наружных сэндвич-панелей (RAL 7047)»): a position «ПН-1», its
 *   size from the name «ПС 8260.1190.150» (length.width.thickness), the colours from the code
 *   «…(ПЭ-RAL2008-0.5/ПЭ-RAL9003-0.5)» (outside/inside) or from the title of its table, the count;
 * - specifications of windows, doors and gates: «ОСвп-П-1160х3530» and «ДБН 2080х1280» (height×width of the
 *   block), «ВМ П Р С Г К 3600-4000» (height-width), «О-П (6000 х 3600)» (width×height);
 * - schemes of panels on the facades: a view is the field above its row of axis bubbles; every label «ПН-30» is one
 *   panel in the rectangle of its joints (the hatching inside a panel is not a joint), from the line under it to the
 *   line over it (dimension lines are not), heights by the level marks of the view, along the wall by the bubbles.
 */
const {bubbleRows,levelOf,levelOffset,fit}=require("./ai-section-extract");
const {textBox}=require("./ai-scheme-extract");

const POS=/^([А-ЯЁ]{1,3})-(\d{1,3}[а-я]?)$/u;
const PANEL_NAME=/П[СCК]\s*(\d{3,5})[.,](\d{3,4})[.,](\d{2,3})/u;
// RAL codes in a text: RAL Classic «RAL 7047», «ПЭ-RAL7047-0.5» (the coating's thickness after it) — "7047"; RAL Design
// System+ «RAL 210 50 15», «RAL 210-50-15» — "210 50 15" (hue, lightness, chroma); RAL Effect «RAL 110-M» — "110-M".
const RAL=/RAL\s*(?:D\d\s+)?(\d{3})(?:[\s-](\d{2})[\s-](\d{2})(?!\d)|-([1-6M])(?![\dA-Za-zА-Яа-я])|(\d)(?!\d))/giu;
const ralCodes=str=>[...String(str||"").matchAll(RAL)].map(m=>m[2]?m[1]+" "+m[2]+" "+m[3]:m[4]?m[1]+"-"+m[4].toUpperCase():m[1]+m[5]);
const horizontalText=t=>Math.abs(t.angle||0)<10;

// One row of a table: the texts on the line of its position, to the right of it.
const rowOf=(texts,p,span)=>texts.filter(o=>o!==p&&Math.abs(o.y-p.y)<3&&o.x>p.x&&o.x<p.x+span);
// The nearest title above a position of its table.
const titleOf=(titles,p)=>titles.filter(t=>t.y<p.y&&Math.abs(t.x-p.x)<420).sort((a,b)=>b.y-a.y)[0]||null;

function panelSpec(texts){
 const titles=texts.filter(t=>/Спецификация.*панел/iu.test(String(t.str)));
 const out=[];
 for(const p of texts){
  const m=POS.exec(String(p.str).trim());if(!m||!horizontalText(p))continue;
  const row=rowOf(texts,p,620),nameT=row.find(o=>PANEL_NAME.test(String(o.str)));if(!nameT)continue;
  const n=PANEL_NAME.exec(String(nameT.str)),title=titleOf(titles,p);
  const count=row.filter(o=>o.x>nameT.x+20&&/^\d{1,4}$/.test(String(o.str).trim())).sort((a,b)=>a.x-b.x)[0];
  // The code is written over the row (the cell holds two lines): «ТСП-Z-150-1190-Н-П-МВ (ПЭ-RAL2008-0.5/…)».
  const code=texts.filter(o=>o.y<=p.y+1&&o.y>p.y-14&&o.x>=p.x-5&&o.x<nameT.x&&/RAL\s*\d{3}|ТСП|^\S*-\d{2,3}-\d{3,4}-/iu.test(String(o.str))).sort((a,b)=>b.y-a.y)[0];
  const rals=code?ralCodes(code.str):[],own=title?ralCodes(title.str):[];
  out.push({at:p,pos:m[1]+"-"+m[2],kind:m[1],length_mm:Number(n[1]),width_mm:Number(n[2]),thickness_mm:Number(n[3]),
   ral:rals[0]||own[0]||"",...(rals[1]?{ral_inside:rals[1]}:{}),count:count?Number(count.str):null,
   name:String(nameT.str).replace(/[-\s]+$/u,"").trim(),...(code?{code:String(code.str).trim()}:{}),table:title?String(title.str).trim():""})
 }
 return out
}
// Tables of a layout of panels by columns (ГПЭС 40 МВт «Раскладка сэндвич-панелей», ООО «Металл Престиж», 09.11.2026:
// «где мои сэндвич-панели?»): «Поз.» — a letter and the length in centimetres, no hyphen («Р380», «С704»: 3800, 7040);
// «Обозначение» «МП-СМ 150х1190 К/К (ПЭ-0,5/ПЭ-0,5)» — thickness × width; then «Тип», RAL outside, RAL inside, length,
// width, thickness, count, area — each in its own column. The lettering of such a sheet is in curves and comes from OCR:
// a letter of a position is lost («578»), a width «1190» read «119», a thickness «150» read «50», RAL «7004» read «04».
// A row is told by its length: the number of its position × 10 in that row. A position without its letter takes it from
// the rows of the same table with the same RAL outside; the label on the facade decides as well (panelViews).
const LAYOUT_POS=/^([А-ЯЁ]{1,2})?(\d{2,3})$/u;
const latin=s=>String(s).trim().replace(/C/g,"С").replace(/P/g,"Р").replace(/H/g,"Н").replace(/K/g,"К");
const WIDTHS=[1000,1150,1160,1190,1200],THICK=[40,50,60,80,100,120,150,170,200,250];
function layoutSpec(texts){
 const rows=[];
 for(const p of texts){
  if(!horizontalText(p))continue;
  const m=LAYOUT_POS.exec(latin(p.str));if(!m)continue;
  const digits=m[2],L=Number(digits)*10,row=rowOf(texts,p,620),nums=row.map(o=>({o,s:String(o.str).trim()}));
  const len=nums.find(n=>Number(n.s)===L);if(!len||row.length<4)continue;
  const after=nums.filter(n=>n.o.x>len.o.x).sort((a,b)=>a.o.x-b.o.x),before=nums.filter(n=>n.o.x<len.o.x).sort((a,b)=>a.o.x-b.o.x);
  const name=nums.find(n=>/(\d{2,3})\s*[хx×]\s*(\d{3,4})/u.test(n.s)),nm=name&&/(\d{2,3})\s*[хx×]\s*(\d{3,4})/u.exec(name.s);
  let width=0,thick=0,count=null;
  for(const n of after){
   const v=Number(n.s);if(!/^\d{2,4}$/.test(n.s)){if(/^\d+[.,]\d+$/.test(n.s))break;continue}
   if(!width&&(WIDTHS.includes(v)||WIDTHS.includes(v*10))){width=WIDTHS.includes(v)?v:v*10;continue}
   if(width&&!thick&&THICK.includes(v)){thick=v;continue}
   if(width&&thick&&count===null&&v>0&&v<1000){count=v;break}
  }
  // (the count stands just before the area, a number with a point)
  if(count===null){const i=after.findIndex(n=>/^\d+[.,]\d+$/.test(n.s)),c=i>0?after[i-1]:null;if(c&&/^\d{1,3}$/.test(c.s)&&c.o.x>len.o.x+60)count=Number(c.s)}
  if(nm){thick=Number(nm[1]);width=width||Number(nm[2])}
  const ral=before.filter(n=>/^\d{4}$/.test(n.s)).map(n=>n.s),short=before.filter(n=>/^\d{2}$/.test(n.s)).map(n=>n.s);
  rows.push({at:p,letter:m[1]||"",digits,length_mm:L,width_mm:width,thickness_mm:thick,count,ral:ral.length>=2?ral[0]:"",ral_inside:ral[ral.length-1]||"",
   short:ral.length>=2?"":short[0]||"",x:p.x,lenX:len.o.x,name:name?String(name.o.str).trim():""})
 }
 // A row whose position the OCR lost («337», «Ø0380»): told by its length in the column of the lengths of its table.
 for(const col of [...new Set(rows.map(r=>Math.round(r.lenX)))]){
  const at=rows.find(r=>Math.round(r.lenX)===col);
  for(const t of texts){
   const v=String(t.str).trim();if(!horizontalText(t)||Math.abs(t.x-col)>6||!/^\d{3,5}$/.test(v)||Number(v)%10||Number(v)<300)continue;
   if(rows.some(r=>Math.abs(r.at.y-t.y)<3&&Math.abs(r.x-at.x)<8))continue;
   const line=texts.filter(o=>o!==t&&Math.abs(o.y-t.y)<3&&o.x>at.x-10&&o.x<at.x+620);if(line.length<4)continue;
   const pos=line.filter(o=>o.x<at.x+40).sort((a,b)=>a.x-b.x)[0]||{x:at.x,y:t.y,str:""};
   const ral=line.filter(o=>o.x<t.x&&/^\d{4}$/.test(String(o.str).trim())).sort((a,b)=>a.x-b.x).map(o=>String(o.str).trim());
   const short=line.filter(o=>o.x<t.x&&o.x>at.x+150&&/^\d{2}$/.test(String(o.str).trim())).map(o=>String(o.str).trim());
   const after=line.filter(o=>o.x>t.x).sort((a,b)=>a.x-b.x).map(o=>String(o.str).trim());
   const w=after.map(Number).find(x=>WIDTHS.includes(x)||WIDTHS.includes(x*10)),th=after.map(Number).find(x=>THICK.includes(x));
   rows.push({at:{...pos,y:t.y,x:at.x},letter:"",digits:String(Number(v)/10),length_mm:Number(v),width_mm:w?(WIDTHS.includes(w)?w:w*10):0,thickness_mm:th||0,count:null,
    ral:ral.length>=2?ral[0]:"",ral_inside:ral[ral.length-1]||"",short:ral.length>=2?"":short[0]||"",x:at.x,lenX:t.x,name:"",lost:true})
  }
 }
 // (the letter and RAL of a row read short: from the rows of the same table column with the same RAL)
 const sameTable=(a,b)=>Math.abs(a.x-b.x)<8;
 for(const r of rows){
  // («04» is 7004 and 2004 alike: the RAL of the nearest such row of the table — its rows go by colour)
  if(!r.ral&&r.short)r.ral=(rows.filter(o=>o!==r&&sameTable(o,r)&&o.ral.endsWith(r.short)&&(!r.letter||o.letter===r.letter)).sort((a,b)=>Math.abs(a.at.y-r.at.y)-Math.abs(b.at.y-r.at.y))[0]||{}).ral||"";
  if(!r.letter){const votes=new Map();for(const o of rows)if(o!==r&&o.letter&&!o.lost&&sameTable(o,r)&&o.ral&&o.ral===r.ral)votes.set(o.letter,(votes.get(o.letter)||0)+1);
   r.letter=[...votes].sort((a,b)=>b[1]-a[1])[0]?.[0]||""}
 }
 // (a RAL of a table none of whose rows kept its letter, while the table has one letter not of another RAL: that one —
 // ГПЭС лист 1: «Р…» are 2004, every row of 7004 read without its «С»)
 for(const r of rows.filter(q=>!q.letter&&q.ral)){
  const kin=rows.filter(o=>sameTable(o,r)),other=new Set(kin.filter(o=>o.letter&&o.ral&&o.ral!==r.ral).map(o=>o.letter));
  const free=[...new Set(kin.map(o=>o.letter).filter(Boolean))].filter(l=>!other.has(l));if(free.length===1)r.letter=free[0]
 }
 // A table whose every row of one RAL lost its letter (ГПЭС лист 2: «825», «434», «251»): the letter of the labels of the
 // facades with that number, other than the letter a row of another RAL with that number already has.
 const onFacade=new Map(),letterCount=new Map();for(const t of texts){const m=/^([А-ЯЁ])(\d{2,3})$/u.exec(latin(t.str));if(!m||horizontalText(t)&&rowOf(texts,t,620).length>=4)continue;if(!onFacade.has(m[2]))onFacade.set(m[2],new Set());onFacade.get(m[2]).add(m[1]);letterCount.set(m[1],(letterCount.get(m[1])||0)+1)}
 for(const r of rows.filter(q=>!q.letter)){
  const taken=new Set(rows.filter(o=>o.letter&&o.digits===r.digits&&o.ral!==r.ral).map(o=>o.letter));
  const known=new Set([...rows.map(o=>o.letter).filter(Boolean),...[...letterCount].filter(x=>x[1]>=5).map(x=>x[0])]),free=[...(onFacade.get(r.digits)||[])].filter(l=>known.has(l)&&!taken.has(l));if(free.length===1)r.letter=free[0]
 }
 for(const r of rows.filter(q=>q.lost)){const kin=rows.filter(o=>!o.lost&&sameTable(o,r)&&o.letter===r.letter);if(!kin.length)continue;r.width_mm=r.width_mm||kin[0].width_mm;r.thickness_mm=r.thickness_mm||kin[0].thickness_mm;r.name=kin[0].name}
 // (a width or thickness not read: the one of the rows of its table — «90» for «1190», a name on the line above)
 const modeOf=(list,k)=>{const c=new Map();for(const o of list)if(o[k])c.set(o[k],(c.get(o[k])||0)+1);return[...c].sort((a,b)=>b[1]-a[1])[0]?.[0]||0};
 for(const r of rows){const kin=rows.filter(o=>sameTable(o,r));if(!r.width_mm)r.width_mm=modeOf(kin,"width_mm")||modeOf(rows,"width_mm");if(!r.thickness_mm)r.thickness_mm=modeOf(kin,"thickness_mm")||modeOf(rows,"thickness_mm")}
 // (a thickness read without its leading «1» — «50» in a table whose other rows read «150»)
 for(const r of rows){if(rows.some(o=>sameTable(o,r)&&o.thickness_mm===r.thickness_mm+100))r.thickness_mm+=100}
 return rows.filter(r=>r.letter).map(r=>({at:r.at,pos:r.letter+r.digits,kind:r.letter,length_mm:r.length_mm,width_mm:r.width_mm,thickness_mm:r.thickness_mm,
  ral:r.ral||"",...(r.ral_inside&&r.ral_inside!==r.ral?{ral_inside:r.ral_inside}:{}),count:r.count,name:r.name,table:"",layout:true}))
}
// Tables of panels with a sketch of each (ИР-71535 АР ч.2, ТОО «ПСК Инженерные решения»; the engineer, 10.11.2026:
// «сэндвич-панели так и не раставляет, вообще»): «Марка поз.» — «Пс-1», «Пс-7.1», «Пк-12» (a capital and small letters);
// «Обозначение» «МП-ТСП-Z-120-1000-Т-Т-МВ (ПРМ-01-5012-0,5/ ПРМ-01-5012-0,5)» — the thickness 120 and the width 1000, the
// colours outside/inside; «-//-» in a row — as the row above. The «Эскиз» gives the length: the largest number written
// along the panel without «*» (the width is written across it, sizes with «*» are the cuts). «Площадь, м2», «Кол-во,
// шт.», «Цвет по RAL (наружный)» and «(внутренний)» in their columns. A table «…кровельных сэндвич-панелей» is of the roof.
const SKETCH_POS=/^(П[А-ЯЁа-яё]{0,2})-(\d{1,3}(?:\.\d{1,2})?)$/u;
const sketchDesignation=str=>{const s=String(str||"").replace(/\s+/g,""),m=/ТСП-[A-ZА-ЯЁ]-(\d{2,3})-(\d{3,4})/u.exec(s);
 if(!m)return null;const c=[...s.matchAll(/(?:ПРМ|ПЭ|ПВДФ|PE|PVDF)?-\d{2}-(\d{4})-0[.,]\d/gu)].map(x=>x[1]);
 return{thickness_mm:Number(m[1]),width_mm:Number(m[2]),name:s.replace(/\(.*$/u,""),rals:c}};
function sketchSpec(texts){
 const out=[],num=v=>Number(String(v).replace(/\s/gu,"").replace(",","."));
 for(const head of texts.filter(t=>horizontalText(t)&&/^Эскиз$/u.test(String(t.str).trim()))){
  const hdr=texts.filter(t=>horizontalText(t)&&Math.abs(t.y-head.y)<20&&Math.abs(t.x-head.x)<900);
  const markH=hdr.filter(t=>/^Марка/u.test(String(t.str))&&t.x<head.x).sort((a,b)=>b.x-a.x)[0];
  const areaH=hdr.filter(t=>/^Площадь/u.test(String(t.str))&&t.x>head.x).sort((a,b)=>a.x-b.x)[0];
  const countH=hdr.filter(t=>/^Кол/u.test(String(t.str))&&t.x>head.x).sort((a,b)=>a.x-b.x)[0];
  const colours=hdr.filter(t=>/^Цвет/u.test(String(t.str))&&t.x>head.x).sort((a,b)=>a.x-b.x).slice(0,2);
  // («Масса ед., кг» and «Общая площадь, м2» of the row — АР ч.2 л.3 ИР-71535, инженер 16.11.2026)
  const massH=hdr.filter(t=>/^Масса/u.test(String(t.str))&&t.x>head.x).sort((a,b)=>a.x-b.x)[0];
  const totalH=hdr.filter(t=>/^Общая/u.test(String(t.str))&&t.x>head.x&&(!colours[0]||t.x<colours[0].x)).sort((a,b)=>a.x-b.x)[0];
  if(!markH||!areaH)continue;
  const title=texts.filter(t=>/Спецификация.*панел/iu.test(String(t.str))&&t.y<head.y&&head.y-t.y<90&&Math.abs(t.x-head.x)<700).sort((a,b)=>b.y-a.y)[0];
  const roof=/кровельн/iu.test(String(title?.str||""));
  const marks=texts.filter(t=>horizontalText(t)&&t.y>head.y&&Math.abs(t.x-markH.x)<30&&SKETCH_POS.test(String(t.str).trim())).sort((a,b)=>a.y-b.y);
  const lo=markH.x+(head.x-markH.x)*.45,hi=areaH.x-150;
  let prev=null;
  marks.forEach((m,i)=>{
   const y0=i?(marks[i-1].y+m.y)/2:Math.max(head.y+15,m.y-(marks[1]?(marks[1].y-m.y)/2:40)),y1=marks[i+1]?(m.y+marks[i+1].y)/2:m.y+(m.y-y0);
   const band=texts.filter(o=>o!==m&&o.y>=y0&&o.y<y1&&o.x>markH.x+20&&o.x<areaH.x+700),line=band.filter(o=>Math.abs(o.y-m.y)<4);
   const at=(x,re,tol)=>line.filter(o=>re.test(String(o.str).trim())&&Math.abs(o.x-x)<tol).sort((a,b)=>Math.abs(a.x-x)-Math.abs(b.x-x))[0];
   const area=at(areaH.x,/^\d+[.,]\d+$/,40),count=countH?at(countH.x,/^\d{1,4}$/,30):null;
   const mass=massH?at(massH.x,/^\d+[.,]\d+$/,30):null;
   // (the total area of the row as written; it should be its area × count — where not, a slip of the sheet kept beside it:
   //  АР ч.2 л.3 ИР-71535 Пс-8 11,24 × 3 «77,32», Пс-10 9,97 × 2 «19,64»; «Итого» 1078,87 is the sum of area × count)
   // (or the area is the slip: the row's total over its count is the length of its sketch × the width, its area not — АР ч.2
   //  л.4 Пс-46.1 «4,69» copied from Пс-46 at 4360 long, «13,08» for 3: the total is taken, the area flagged — area_slip)
   const whole=totalH?at(totalH.x,/^\d+[.,]\d+$/,35):null,want=area&&count?Math.round(num(area.str)*Number(count.str)*100)/100:null;
   const des=band.filter(o=>o.x<areaH.x&&sketchDesignation(o.str)).sort((a,b)=>Math.abs(a.x-markH.x)-Math.abs(b.x-markH.x))[0],d=des?sketchDesignation(des.str):prev?.d||null;
   const ral=colours.map(c=>{const own=band.filter(o=>Math.abs(o.x-c.x)<30).flatMap(o=>ralCodes(o.str));return own[0]||""});
   const rals=[ral[0]||(d&&des?d.rals[0]:"")||prev?.ral[0]||"",ral[1]||(d&&des?d.rals[1]:"")||prev?.ral[1]||""];
   const lens=band.filter(o=>horizontalText(o)&&o.x>lo&&o.x<hi&&/^\d{3,5}$/.test(String(o.str).trim())).map(o=>Number(o.str)).filter(v=>v>=300&&v<=20000);
   const width=d?.width_mm||1000,sq=area?Number(String(area.str).replace(",",".")):0;
   const length=lens.length?Math.max(...lens):sq?Math.round(sq*1e6/width/10)*10:0;
   prev={d,ral:rals};
   if(!length)return;
   const mm=SKETCH_POS.exec(String(m.str).trim());
   out.push({at:m,pos:String(m.str).trim(),kind:mm[1].toUpperCase(),length_mm:length,width_mm:width,thickness_mm:d?.thickness_mm||0,ral:rals[0]||rals[1]||"",
    ...(rals[1]&&rals[1]!==rals[0]?{ral_inside:rals[1]}:{}),count:count?Number(count.str):null,name:d?.name||"",table:String(title?.str||"").trim(),
    ...(sq?{area_m2:sq}:{}),...(mass?{mass_kg:num(mass.str)}:{}),...(whole?{total_m2:num(whole.str),...(want!==null&&Math.abs(num(whole.str)-want)>.06?((lw,per)=>Math.abs(per-lw)<=.02&&Math.abs(sq-lw)>.02?{area_slip:{area_m2:sq,by_length_m2:Math.round(per*100)/100}}:{total_slip:{area_x_count_m2:want}})(length*width/1e6,num(whole.str)/Number(count.str)):{})}:{}),
    // (the area of the row not its sketch's length × width — АР ч.2 л.5 ИР-71535 Пс-62 10250 long «10,68 · 239,45 · 42,72» —
    //  the cells of Пс-61 copied; Пс-114 2010 long «2,10»: kept as length_slip, the area of the length beside it)
    // (not where a cut of the sketch takes the difference: Пс-63.1 9540 long with a notch «600*» × «700*» — 9,12 net)
    // (only an area a little over the length — a copied or mistyped cell; an area under it is net of cuts, one far over it a
    //  length of the sketch not read: л.3 Пс-33 «1900» of a sketch of 4,27 m²)
    ...(lens.length&&sq&&sq-length*width/1e6>.02&&sq-length*width/1e6<=length*width/1e7&&!((cuts)=>cuts.some((a,i)=>cuts.some((b,j)=>j>i&&Math.abs(length*width/1e6-a*b/1e6-sq)<=.02)))(band.map(o=>/^(\d{2,5})\s?\*$/u.exec(String(o.str).trim())).filter(Boolean).map(x=>Number(x[1])))&&!(whole&&want!==null&&Math.abs(num(whole.str)-want)>.06&&Math.abs(num(whole.str)/Number(count.str)-length*width/1e6)<=.02)?{length_slip:{area_m2:sq,by_length_m2:Math.round(length*width/1e4)/100}}:{}),sketch:true,...(roof?{roof:true}:{})})
  });
  // (the mass of one panel by the area: the kg per m² of its kind the same in every row — АР ч.2 л.5 ИР-71535 Пс-63 9,54 m²
  //  «229,81» kg is 10,25 m² of the kind: mass_slip, the area that mass is of beside it)
  {const kinds=new Map();for(const r of out)if(r.mass_kg&&r.area_m2&&!r.length_slip&&!r.area_slip){const k=r.name+"|"+r.thickness_mm+"|"+r.kind;if(!kinds.has(k))kinds.set(k,[]);kinds.get(k).push(r.mass_kg/r.area_m2)}
   for(const r of out){if(!r.mass_kg||!r.area_m2||r.mass_slip)continue;const l=kinds.get(r.name+"|"+r.thickness_mm+"|"+r.kind);if(!l||l.length<3)continue;const med=[...l].sort((a,b)=>a-b)[l.length>>1],own=r.mass_kg/(r.area_slip?.by_length_m2||r.area_m2);
    if(Math.abs(own-med)/med>.015)r.mass_slip={kg_m2:Math.round(med*100)/100,row_kg_m2:Math.round(own*100)/100,mass_of_m2:Math.round(r.mass_kg/med*100)/100}}}
  // (a row whose area, mass and total are another row's — Пс-62 «10,68 · 239,45 · 42,72» of Пс-61: copied_from)
  for(const r of out)if(r.length_slip){const o=out.find(q=>q!==r&&q.area_m2===r.area_m2&&q.mass_kg===r.mass_kg&&q.count===r.count&&!q.length_slip);if(o)r.length_slip.copied_from=o.pos}
  // «Итого:» under the table — «Общая площадь панелей (м2)», «Общая проектная масса панелей … (кг.)», «108 панелей»: the totals
  // of the whole spec (a table may run over two sheets — «(окончание)»): kept to check the sum of the rows against
  // (within the table's own columns, from «Марка» to past its last head, and up to 200 pt under its last row — the rows of
  // «Итого» are 45 pt high at the end of «(окончание)», АР ч.2 л.10: 1 554,56 m², 34 853,24 kg, «215 панелей» 124…150 pt
  // under the last mark and 940 pt right of «Эскиз», read nowhere)
  const lastY=marks.length?marks[marks.length-1].y:head.y,right=Math.max(...hdr.map(t=>t.x+(t.width||0)))+150;
  const below=texts.filter(t=>horizontalText(t)&&t.y>lastY&&t.y-lastY<200&&t.x>=markH.x-20&&t.x<=right);
  const val=(re,col)=>{const lab=below.find(t=>re.test(String(t.str)));if(!lab)return null;
   const v=below.filter(t=>Math.abs(t.y-lab.y)<9&&t.x>lab.x+200&&/^\d{1,3}(?:\s?\d{3})*[.,]\d{1,3}$/u.test(String(t.str).trim())).sort((a,b)=>col?Math.abs(a.x-col.x)-Math.abs(b.x-col.x):a.x-b.x)[0];return v?num(v.str):null};
  const tA=val(/Общая\s+площадь\s+панелей/iu,totalH),tM=val(/Общая\s+(?:проектная\s+)?масса/iu,massH),tN=below.map(t=>/^(\d{1,4})\s*панел/iu.exec(String(t.str).trim())).find(Boolean);
  // (the end of a table whose start stands on the same sheet — «(начало)» and «(окончание)» side by side, АР ч.2 л.10 —:
  // its «Итого» is of both)
  if(tA||tM||tN){const tt=String(title?.str||"").trim(),start=tt.replace(/\(\s*окончание\s*\)/iu,"(начало)");
   const own=out.filter(r=>r.table===tt||(start!==tt&&r.table===start));
   out.totals=(out.totals||[]).concat([{table:tt,...(roof?{roof:true}:{}),...(own.some(r=>r.table===start&&start!==tt)?{whole:true}:{}),...(tA?{total_m2:tA}:{}),...(tM?{total_kg:tM}:{}),...(tN?{panels:Number(tN[1])}:{}),
    rows:own.length,rows_m2:Math.round(own.reduce((a,r)=>a+(r.area_slip?r.total_m2:(r.area_m2||0)*(r.count||0)),0)*100)/100,rows_written_m2:Math.round(own.reduce((a,r)=>a+(r.total_m2??(r.area_m2||0)*(r.count||0)),0)*100)/100,rows_kg:Math.round(own.reduce((a,r)=>a+(r.mass_kg||0)*(r.count||0),0)*100)/100,rows_panels:own.reduce((a,r)=>a+(r.count||0),0)}])}
 }
 return out
}
// A label of a panel on a facade of such a sheet: a position of its table, read by OCR («С704» upright or turned; «Ø380»,
// «0372», «6372» — the letter misread). A number that two positions share («С380», «Р380») is settled by the labels read
// whole in the same band of the view.
function layoutLabel(str,byPos,byDigits,turned=true){
 const s=latin(str);if(byPos.has(s))return[s];
 // (a bare number or one with a misread first sign only as a turned label: upright ones are dimensions — «2380»)
 if(!turned)return null;
 const m=/^\D?(\d{2,3})$/u.exec(s)||/^[^\d]?[0-9]?(\d{3})$/u.exec(s);if(!m)return null;
 return byDigits.get(m[1])||null
}

// «ОСвп-П-1160х3530» and «ДБН 2080х1280»: height×width; «О-П (6000 х 3600)»: width×height as drawn; gates
// «ВМ П Р С Г К 3600-4000»: height-width. A table of openings headed «Размер проема, мм. (b x h)» («ш х в», «ширина х
// высота») and a size marked «3000 х 2800( h )» — width×height (ИР-71535 АР ч.1 л.12: «В-1 10740 х 10930» is a gate
// 10740 wide; read as height×width it was found nowhere on the facades). The row is read from its label on: the
// nearest size is its own (a table beside it on the same line is another one).
const WIDTH_FIRST=/\(?\s*(?:b\s*[хx×]\s*h|ш\s*[хx×]\s*в|ширина\s*[хx×]\s*высота)\s*\)?/iu;
function fillSpec(texts){
 const out=[];
 const heads=texts.filter(t=>horizontalText(t)&&WIDTH_FIRST.test(String(t.str)));
 const widthFirst=o=>heads.some(t=>t.y<o.y&&o.y-t.y<1500&&o.x<t.x+(t.width||0)+40&&o.x+(o.width||0)>t.x-40&&
  !texts.some(q=>q!==t&&q.y>t.y+4&&q.y<o.y-4&&Math.abs(q.x-t.x)<40&&/Марка|Наименование|Обозначение/u.test(String(q.str))));
 for(const p of texts){
  // (a stained-glass wall «ВтА-1» — витраж of aluminium profiles, a window with a door: ИР-71535 ч.1 л.12, was left out)
  const str=String(p.str).trim(),m=/^(ОК|Д|В|ВР|ДВ|ВтА|Вт)-(\d{1,3}[а-я]?)$/u.exec(str);if(!m||!horizontalText(p))continue;
  const kind=m[1]==="ОК"||/^Вт/u.test(m[1])?"window":m[1]==="Д"||m[1]==="ДВ"?"door":"gate";
  // (a cell of two lines — «Окно … одинарный» over «ВАК СПО 3330 х 1960» — sits 5 points off the mark's line: the row
  // taken wider, when the strict one has no size; ОК-3 of АР ч.1 л.12 ИР-71535 was left out of the window schemes)
  const sized=list=>list.some(o=>/\d{3,5}\s*[хx×]\s*\d{3,5}/u.test(String(o.str))&&!/ГОСТ/u.test(String(o.str)));
  let row=rowOf(texts,p,480);if(!sized(row)){const wide=texts.filter(o=>o!==p&&horizontalText(o)&&Math.abs(o.y-p.y)<=8&&o.x>p.x&&o.x-p.x<=480);if(sized(wide))row=wide}
  row=row.sort((a,b)=>a.x-b.x);let w=0,h=0,name="";
  for(const o of row){
   const s=String(o.str),br=/\(\s*(\d{3,5})\s*[хx×]\s*(\d{3,5})\s*\)/u.exec(s),hw=/(\d{3,5})\s*[хx×]\s*(\d{3,5})/u.exec(s),gate=/^В[МР]\s.*?(\d{3,5})\s*-\s*(\d{3,5})$/u.exec(s);
   if(br){w=Number(br[1]);h=Number(br[2]);name=s.trim();break}
   if(gate){h=Number(gate[1]);w=Number(gate[2]);name=s.trim();break}
   if(hw&&!/ГОСТ/u.test(s)){
    const wh=/\d\s*\(\s*h\s*\)/iu.test(s)||widthFirst(o);
    if(wh){w=Number(hw[1]);h=Number(hw[2])}else{h=Number(hw[1]);w=Number(hw[2])}
    name=s.trim();break}
  }
  if(!w||!h)continue;
  const count=row.filter(o=>/^\d{1,3}$/.test(String(o.str).trim())).sort((a,b)=>a.x-b.x).find(o=>o.x>p.x+200);
  out.push({pos:str,kind,width_mm:w,height_mm:h,name,count:count?Number(count.str):null})
 }
 // (what the block is — its lines in the column «Наименование» of the specification: the kind of a gate)
 const kinds=fillKinds(texts);
 for(const f of out){const k=kinds.get(f.pos);if(k)Object.assign(f,k)}
 return out
}
// The name of a block of an opening in the specification («Спецификация к схемам расположения элементов заполнения
// проемов», ИР-71535 АР ч.1 л.12): beside its mark the first line starting with «Ворота», «Дверь», «Окно», «Блок»,
// «Противопожарные» (the nearest mark to its left on the row is its own — the table of sizes beside has its marks), the
// lines under it at the same left edge down to the next mark's. A gate's kind by it — «тканевые вертикального подъема»
// (Crawford VL3016: a curtain on its guides, the drum over it), «секционные», «откатные», «распашные» —, its wicket
// («с калиткой», «с врезной калиткой»; not «без врезной калитки»), the side a sliding one goes («сдвиг вправо»). The 3D
// draws each kind as it is made (the engineer, 11.11.2026: «Ворота прорисуй, как они сделаны посмотри»).
function fillKinds(texts){
 const out=new Map(),flat=texts.filter(t=>horizontalText(t));
 const marks=flat.filter(t=>/^(ОК|Д|В|ВР|ДВ)-\d{1,3}[а-я]?$/u.test(String(t.str).trim()));
 const firsts=flat.filter(t=>/^(Ворота|Дверь|Двери|Двер\S*|Окно|Блок|Витраж|Противопожарн\S*)\s/u.test(String(t.str).trim()));
 for(const p of marks){
  const pos=String(p.str).trim();if(out.has(pos))continue;
  // (the mark nearest to its left on its row is this one: the table of sizes beside it has its own marks)
  const first=firsts.filter(t=>t.x>p.x+20&&t.x<p.x+600&&Math.abs(t.y-p.y)<=14&&!marks.some(m=>m!==p&&m.x>p.x+5&&m.x<t.x&&Math.abs(m.y-t.y)<=40)).sort((a,b)=>Math.abs(a.y-p.y)-Math.abs(b.y-p.y))[0];if(!first)continue;
  const lines=[first];
  for(;;){const last=lines[lines.length-1],nx=flat.filter(t=>Math.abs(t.x-first.x)<=3&&t.y>last.y+2&&t.y<=last.y+(last.size||10)*1.8).sort((a,b)=>a.y-b.y)[0];
   if(!nx||firsts.includes(nx)||lines.length>12||marks.some(m=>m!==p&&Math.abs(m.x-p.x)<=30&&m.y>last.y-4&&m.y<=nx.y+8))break;lines.push(nx)}
  const text=lines.map(t=>String(t.str).trim()).join(" ").replace(/\s+/g," ").replace(/\s+,/g,","),low=text.toLowerCase(),o={spec:text,title:String(first.str).trim().replace(/\s+,/g,",").replace(/[\s,]+$/u,"")};
  if(/ворота/u.test(low)){
   const cl=/в\s+свету\s*(\d+(?:,\d+)?)\s*[хx×]\s*(\d+(?:,\d+)?)/u.exec(low);if(cl)o.clear_mm=[Math.round(parseFloat(cl[1].replace(",","."))*1000),Math.round(parseFloat(cl[2].replace(",","."))*1000)];
   o.gate=/тканев/u.test(low)?"fabric":/секцион/u.test(low)?"sectional":/откатн/u.test(low)?"sliding":/распашн/u.test(low)?"swing":/подъ[её]мн/u.test(low)?"sectional":"";
   if(!o.gate)delete o.gate;
   if(/калитк/u.test(low)&&!/без\s+(врезной\s+)?калитк/u.test(low))o.wicket=true;
   const sl=/сдвиг\s+(вправо|влево)/u.exec(low);if(sl)o.slide=sl[1]==="вправо"?"right":"left"
  }
  out.set(pos,o)
 }
 return out
}

// Positions of lines across a label; a run of four and more at one spacing is hatching, not a joint.
function uniq(list){const out=[];for(const v of list.sort((a,b)=>a-b))if(!out.length||v-out[out.length-1]>.2)out.push(v);return out}
function hatching(xs){
 const hatch=new Set();
 for(let i=0;i+3<xs.length;){
  let j=i+1;const g=xs[i+1]-xs[i];
  if(g<1.8||g>9){i++;continue}
  while(j+1<xs.length&&Math.abs(xs[j+1]-xs[j]-g)<=.4)j++;
  if(j-i>=3){for(let k=i;k<=j;k++)hatch.add(xs[k]);i=j}else i++
 }
 return hatch
}
// A dimension line has its number written on it.
function dimensionLine(h,numbers){
 return numbers.some(t=>{const b=textBox(t);return b.angle===0&&b.y1<=h.y+.5&&b.y1>=h.y-8&&b.cx>=h.x0&&b.cx<=h.x1})
}
// A panel drawn as its own rectangle: the edges under and over its label start and end together.
// A panel under a slope of a lower roof is cut along it: its lower edge slopes (its height at its middle).
function edgesAround(b,horiz,scale,slopes=[],sized=null){
 const min=250/scale,max=14000/scale,fits=h=>h.x0<=b.x0+1&&h.x1>=b.x1-1&&h.x1-h.x0>=min&&h.x1-h.x0<=max;
 const at=h=>h.ya===undefined?h:{...h,y:h.ya+(h.yb-h.ya)*((h.x0+h.x1)/2-h.x0)/(h.x1-h.x0),slope:true};
 const below=[...horiz,...slopes].map(at).filter(h=>h.y>b.y1-.3&&h.y-b.y1<max&&fits(h)).sort((p,q)=>p.y-q.y).slice(0,8);
 const above=horiz.filter(h=>h.y<b.y0+.3&&b.y0-h.y<max&&fits(h)).sort((p,q)=>q.y-p.y).slice(0,8);
 const all=[];
 for(const lo of below)for(const hi of above){
  if(Math.abs(lo.x0-hi.x0)>.6||Math.abs(lo.x1-hi.x1)>.6||lo.y-hi.y<min)continue;
  all.push({l:(lo.x0+hi.x0)/2,r:(lo.x1+hi.x1)/2,top:hi.y,bottom:lo.y,...(lo.slope?{cut:{l:lo.ya,r:lo.yb}}:{})})
 }
 // The smallest rectangle round the label, the one of the size of its specification first.
 all.sort((p,q)=>p.bottom-p.top-(q.bottom-q.top));
 return(sized&&all.find(sized))||all[0]||null
}
// A panel whose top edge is its own and its lower edge is broken (at a corner of an opening, along a slope): the
// sides that go down from the ends of the top edge end at its bottom. Cut along a slope only where both ends lie on a
// sloping line; sides of different length otherwise are the corner of a door or a window in the panel (its hole is
// cut by the block placed there), the panel goes down by its longer side.
function sidesAround(b,horiz,vert,scale,sized=null,slopes=[]){
 const min=250/scale,max=14000/scale;
 const onSlope=(x,y)=>slopes.some(s=>x>=s.x0-1&&x<=s.x1+1&&Math.abs(s.ya+(s.yb-s.ya)*(x-s.x0)/(s.x1-s.x0)-y)<=.8);
 const above=horiz.filter(h=>h.y<b.y0+.3&&b.y0-h.y<max&&h.x0<=b.x0+1&&h.x1>=b.x1-1&&h.x1-h.x0>=min&&h.x1-h.x0<=max).sort((p,q)=>q.y-p.y).slice(0,4);
 for(const hi of above){
  const side=x=>vert.filter(v=>Math.abs(v.x-x)<=.5&&Math.abs(v.y0-hi.y)<=.6&&v.y1>b.y1+.3).sort((p,q)=>q.y1-p.y1)[0];
  const sl=side(hi.x0),sr=side(hi.x1);if(!sl||!sr)continue;
  const flat=Math.abs(sl.y1-sr.y1)<=.6,sloped=!flat&&onSlope(hi.x0,sl.y1)&&onSlope(hi.x1,sr.y1);
  const rect={l:hi.x0,r:hi.x1,top:hi.y,bottom:flat||sloped?(sl.y1+sr.y1)/2:Math.max(sl.y1,sr.y1),...(sloped?{cut:{l:sl.y1,r:sr.y1}}:{})};
  if(!sized||sized(rect))return rect
 }
 return null
}
// A panel whose outline the drawing breaks — a gate or a grille cut in it, a grille drawn over its joint (ГПЭС, АР-1
// лист 9: «ПН-27» inside the grille 1000×1400 over a gate): the rectangle of the size its specification gives round its
// label. Its sides — joints, the lines where the lines along the tiers end (hatching does not end them); its ends — lines
// across it, however short the pieces of them left; of several, the one whose lines cover it most.
function sizedAround(b,vert,horiz,scale,kinds,numbers){
 const tol=40/scale,lines=horiz.filter(h=>!dimensionLine(h,numbers));
 const near=(v,reach)=>v.y1>b.cy-reach&&v.y0<b.cy+reach&&Math.abs(v.x-b.cx)<reach;
 let best=null;
 for(const q of kinds)for(const [w,h] of [[q.width_mm,q.length_mm],[q.length_mm,q.width_mm]]){
  if(!(w>0&&h>0))continue;
  const W=w/scale,H=h/scale,ends=lines.filter(l=>Math.abs(l.y-b.cy)<H+1);
  const joints=uniq(vert.filter(v=>near(v,Math.max(W,H)+1)&&ends.some(l=>(Math.abs(l.x0-v.x)<=.6||Math.abs(l.x1-v.x)<=.6)&&l.y>=v.y0-1&&l.y<=v.y1+1)).map(v=>v.x));
  for(const l of joints.filter(x=>x<b.cx))for(const r of joints.filter(x=>x>b.cx&&Math.abs(x-l-W)<=tol)){
   const across=ends.filter(e=>Math.min(e.x1,r)-Math.max(e.x0,l)>=100/scale),ys=uniq(across.map(e=>e.y));
   const cover=y=>{let s=0,need=l;for(const e of across.filter(e=>Math.abs(e.y-y)<=.3).sort((p,q)=>p.x0-q.x0)){const a=Math.max(need,e.x0),z=Math.min(r,e.x1);if(z>a)s+=z-a;need=Math.max(need,z)}return s/(r-l)};
   const side=x=>{let s=0;for(const v of vert.filter(v=>Math.abs(v.x-x)<=.3))s+=Math.max(0,Math.min(v.y1,b.cy+H)-Math.max(v.y0,b.cy-H));return s};
   for(const top of ys.filter(y=>y<b.y0))for(const bottom of ys.filter(y=>y>b.y1&&Math.abs(y-top-H)<=tol)){
    const score=Math.abs(r-l-W)+Math.abs(bottom-top-H)-(cover(top)+cover(bottom))*2-Math.min(1,(side(l)+side(r))/(2*H));
    if(!best||score<best.score)best={score,rect:{l,r,top,bottom}}
   }
  }
 }
 return best?.rect||null
}
// Panels drawn by one line along a tier: the joints left and right of the label (not its hatching), the lines under
// and over it (not dimension lines).
function jointsAround(b,vert,horiz,numbers,win){
 const xs=uniq(vert.filter(v=>v.y0<=b.cy&&v.y1>=b.cy&&Math.abs(v.x-b.cx)<win).map(v=>v.x)),hx=hatching(xs);
 const l=xs.filter(x=>!hx.has(x)&&x<b.x0-.3).at(-1),r=xs.find(x=>!hx.has(x)&&x>b.x1+.3);
 if(l===undefined||r===undefined)return null;
 const w=r-l,mid0=l+w*.3,mid1=r-w*.3;
 const ys=uniq(horiz.filter(h=>h.x0<=mid0&&h.x1>=mid1&&Math.abs(h.y-b.cy)<win*2&&!dimensionLine(h,numbers)).map(h=>h.y)),hy=hatching(ys);
 const top=ys.filter(y=>!hy.has(y)&&y<b.y0-.3).at(-1),bottom=ys.find(y=>!hy.has(y)&&y>b.y1+.3);
 return top===undefined||bottom===undefined?null:{l,r,top,bottom}
}
// Panels of a layout by columns drawn by their joints (ИР-71535 АР ч.2 «Схема раскладки стеновых панелей по ряду 08»): a
// joint runs the whole height of its panel, the lines along the wall run on past it (its tiers, the foot of the wall). The
// joints left and right of the label from its foot to its top; the nearest line along the wall over and under the label
// that runs across the whole column closes it sooner. Under the slope of a roof the top is where each joint ends (topCut).
// (gap: the longest break bridged — a dashed line is one run)
// Level lines of the sheet as drawn on in one: a joint of panels drawn in pieces — on through the outline of a hatched
// section of a wall beside it, on as the sill of a window — is one line (ИР-71535 АР ч.2 л.5: the joint +11,500 of the
// last column at the shop ММА, 327–495 and on 495–501 over the hatching; л.9 ряд Л: +11,500 up to the ribbon window
// and on as its sill — the column found no joint, two labels in it, Пс-59 and Пс-66, Пс-147 and Пс-116, each the
// whole height, one panel in the other).
// Only pieces end to end at an upright line (the edge of the hatching, of the window) — not two lines over each other,
// the bottom of a grille and the extension line of its dimension (л.9 ряд Л: Пс-117 cut at +2,900 so).
function levelRuns(horiz,vert,gap=.2){
 const runs=horiz.map(h=>({...h})),at=(x,y)=>vert.some(v=>Math.abs(v.x-x)<=.3&&v.y0<=y+.3&&v.y1>=y-.3);
 for(let more=true;more;){more=false;
  for(const p of runs)for(const q of runs){if(p===q||p.gone||q.gone||Math.abs(p.y-q.y)>.3||Math.abs(q.x0-p.x1)>gap||!at((p.x1+q.x0)/2,p.y))continue;
   p.x1=q.x1;q.gone=true;more=true}}
 return runs.filter(r=>!r.gone)
}
// Which of the two: the joints as drawn (horiz) or with the pieces joined (joins). The joined lines only where the
// column as drawn is wrong — of the length its table gives, the one nearer it by more than 20 mm; with no table on the
// sheet, only where another label of the view stands in the same column (two panels one in the other). Joined
// everywhere they cut sound panels short: ИР-71535 АР ч.2 л.8 Пс-127 at the bottom of ОВ 1050×1050 (+17,295, 3395 of
// 7850), л.6 по рядам К, Л the tops of Пс-72…79 200–400 mm low.
function columnPick(b,t,own,runs,horiz,joins,numbers,hs,scale,size,slopes,ext){
 const a=columnAround(b,runs,horiz,numbers,hs,scale,size,slopes,ext),j=columnAround(b,runs,joins,numbers,hs,scale,size,slopes,ext);
 if(!a||!j||(a.top===j.top&&a.bottom===j.bottom))return a||j;
 if(size?.length_mm){const off=r=>Math.abs((r.bottom-r.top)*scale-size.length_mm);return off(j)<off(a)-20?j:a}
 const inside=own.some(o=>{if(o===t)return false;const q=textBox(o);return q.cx>a.l&&q.cx<a.r&&q.cy>a.top&&q.cy<a.bottom&&(q.cy<j.top||q.cy>j.bottom)});
 return inside?j:a
}
function columnRuns(vert,gap=.2){
 const runs=[];
 for(const v of vert.slice().sort((a,b)=>a.x-b.x||a.y0-b.y0)){const p=runs.find(q=>Math.abs(q.x-v.x)<=.3&&v.y0<=q.y1+gap&&v.y1>=q.y0-gap);
  if(p){p.y0=Math.min(p.y0,v.y0);p.y1=Math.max(p.y1,v.y1)}else runs.push({...v})}
 return runs
}
// With the size its table gives (size: width × length, mm): a side that is the edge of an opening in it (a hole for a beam,
// a duct) gives way to the joint a panel's width off, and a panel the opening's edge would end goes on to its length where
// its joints do — the opening is a hole in it, not its end.
// The pieces of a sloped line in one line (a roof drawn between its purlins, the joint of two tiers): one line each,
// by least squares over the pieces' ends weighted by their length.
function slopeLines(slopes){
 const segs=slopes.filter(q=>q.x1-q.x0>=3).map(q=>({...q,k:(q.yb-q.ya)/(q.x1-q.x0)})).filter(q=>Math.abs(q.k)>=.03&&Math.abs(q.k)<=.3).sort((a,b)=>a.x0-b.x0),groups=[];
 const fit=g=>{let sw=0,sx=0,sy=0,sxx=0,sxy=0;for(const q of g.segs){const w=q.x1-q.x0;for(const [x,y] of [[q.x0,q.ya],[q.x1,q.yb]]){sw+=w;sx+=w*x;sy+=w*y;sxx+=w*x*x;sxy+=w*x*y}}
  const d=sw*sxx-sx*sx;g.k=d?(sw*sxy-sx*sy)/d:g.segs[0].k;g.c=(sy-g.k*sx)/sw;g.x0=Math.min(...g.segs.map(q=>q.x0));g.x1=Math.max(...g.segs.map(q=>q.x1));g.len=g.segs.reduce((m,q)=>m+q.x1-q.x0,0)};
 for(const q of segs){
  const g=groups.find(g=>Math.abs(g.k-q.k)<=.015&&q.x0-g.x1<=60&&q.x0>=g.x0-.5&&Math.abs(g.k*q.x0+g.c-q.ya)<=.6&&Math.abs(g.k*q.x1+g.c-q.yb)<=.6);
  if(g){g.segs.push(q);fit(g)}else{const n={segs:[q]};fit(n);groups.push(n)}}
 return groups.filter(g=>g.len>=15).map(g=>({k:g.k,c:g.c,x0:g.x0,x1:g.x1,len:g.len,y:x=>g.k*x+g.c}))
}
function slopeTops(panels,slopes,runs,scale,z,u){
 // (not the slash of an opening's mark — a stroke across a hole of 650, ряд А Пс-103: a line of a roof or a tier runs on
 // over panels, 1,4 m and more)
 const lines=slopeLines(slopes).filter(L=>L.len>=40);
 // (a roof drawn thick: its line where the joints under it end — the cut of the panels —, not the other stroke of it)
 for(const L of lines){const d=runs.filter(v=>v.x>=L.x0-.5&&v.x<=L.x1+.5&&Math.abs(v.y0-L.y(v.x))<=2&&v.y1-v.y0>=250/scale).map(v=>v.y0-L.y(v.x)).sort((a,b)=>a-b);
  if(d.length>=3){const m=d[d.length>>1];L.c+=m;L.y=x=>L.k*x+L.c}}if(!lines.length)return;
 const reach=700/scale;
 for(let pass=0,moved=true;moved&&pass<6;pass++){moved=false;
 for(const p of panels){const R=p.rect;if(!R)continue;const w=R.r-R.l;
  const curL=R.topCut?R.topCut.l:R.top,curR=R.topCut?R.topCut.r:R.top;
  const over=panels.filter(o=>o!==p&&o.rect&&Math.min(o.rect.r,R.r)-Math.max(o.rect.l,R.l)>w*.5&&o.rect.bottom<=Math.min(curL,curR)+1.5);
  const cands=lines.filter(L=>L.x0<=R.r-w*.3&&L.x1>=R.l+w*.3).filter(L=>{
   const yl=L.y(R.l),yr=L.y(R.r);
   // (over the top, or on it already up to 0,8 pt off — a step to straighten —, and well over the foot)
   // (or flat at the line's higher end: drawn up to where it meets the slope at its higher side — ряд Л Пс-75 at the wall
   //  flat at +7,860, ряд Ж Пс-89 by the valley flat at 14295, ряд 09 Пс-105, Пс-104 the teeth of a saw —, cut along it)
   const flatHigh=!R.topCut&&Math.abs(R.top-Math.min(yl,yr))<=1.5;
   if(Math.min(curL-yl,curR-yr)<-.8&&!flatHigh||Math.min(curL-yl,curR-yr)>reach)return false;
   if(Math.max(yl,yr)>R.bottom-250/scale)return false;
   // (nothing between: no panel over it whose foot is under the line)
   if(over.some(o=>o.rect.bottom>Math.max(L.y(o.rect.l),L.y(o.rect.r))+1.5))return false;
   const side=x=>runs.some(v=>Math.abs(v.x-x)<=.4&&v.y1>Math.max(yl,yr)&&v.y0<=L.y(x)+2&&v.y0>=L.y(x)-15);
   const stands=over.some(o=>[o.rect.l,o.rect.r].some(x=>x>=R.l-.5&&x<=R.r+.5&&Math.abs(o.rect.bottom-L.y(x))<=1.5)||o.rect.cut);
   // (or a panel beside it, joint to joint, already cut along it: the end ones at the wall — ряд Н Пс-71, О9 Пс-106 —, by
   //  a column not read as one)
   const beside=panels.some(o=>o!==p&&o.rect&&o.rect.topCut&&(Math.abs(o.rect.r-R.l)<=300/scale||Math.abs(o.rect.l-R.r)<=300/scale)&&[o.rect.l,o.rect.r].every((x,i)=>Math.abs((i?o.rect.topCut.r:o.rect.topCut.l)-L.y(x))<=1));
   return (R.column&&(side(R.l)||side(R.r)||stands))||beside});
  if(!cands.length)continue;
  // (the nearest over it)
  // (of two strokes of one line a little apart — the roof drawn thick, up to 1,5 pt —, the longer: one line for the row)
  cands.sort((a,b)=>(b.y(R.l)+b.y(R.r))-(a.y(R.l)+a.y(R.r)));
  const m=(cands[0].y(R.l)+cands[0].y(R.r))/2,L=cands.filter(c=>m-(c.y(R.l)+c.y(R.r))/2<=1.5).sort((a,b)=>b.len-a.len)[0];
  const tl=L.y(R.l),tr=L.y(R.r);
  if(Math.abs(tl-curL)<=.05&&Math.abs(tr-curR)<=.05)continue;
  R.top=Math.min(tl,tr);R.topCut={l:tl,r:tr};R.slopeLine=true;
    // (the heights at the ends in the order along the wall: a view drawn reversed runs the other way)
  p.z1=z(R.top);const a=z(tl),b=z(tr);p.top=u(R.l)<=u(R.r)?[a,b]:[b,a];
  p.slopeLine=true;moved=true}}
 // (a panel flat beside a cut one with no line of the slope over it — the slope ends short of it: the end strip past the
 //  last axis, its own length in the table — АР ч.2 л.2 ряд 08 Пс-32 6350, л.5 ряд 03 Пс-62 —: drawn so, told to the audit)
 for(const p of panels){const R=p.rect;if(!R||R.topCut)continue;const w=R.r-R.l;
  if(!panels.some(o=>o!==p&&o.rect&&o.rect.topCut&&Math.abs(o.z0-p.z0)<=60&&(Math.abs(o.rect.r-R.l)<=300/scale||Math.abs(o.rect.l-R.r)<=300/scale)))continue;
  if(!lines.some(L=>L.x0<=R.r-w*.3&&L.x1>=R.l+w*.3&&Math.abs(Math.min(L.y(R.l),L.y(R.r))-R.top)<=reach))p.flatEnd=true}
 // One joint between tiers: the foot of the upper panel on the line the lower one is cut along (ряд Ж, Пс-89 over 8730…12350
 // stood on the level line of +7,140 over the joint falling to 6690)
 for(const q of panels){const Q=q.rect;if(!Q||!Q.topCut||Q.r-Q.l<1)continue;const k=(Q.topCut.r-Q.topCut.l)/(Q.r-Q.l),L={y:x=>Q.topCut.l+k*(x-Q.l)};
  for(const p of panels){const R=p.rect;if(p===q||!R||Math.min(R.r,Q.r)-Math.max(R.l,Q.l)<(Q.r-Q.l)*.5)continue;
   const foot=Math.max(L.y(R.l),L.y(R.r));if(R.bottom>foot+.8||R.bottom<Math.min(L.y(R.l),L.y(R.r))-400/scale||R.top>=foot-250/scale)continue;
   if(Math.abs(R.bottom-foot)<=.3)continue;R.bottom=foot;p.z0=z(foot);p.footLine=true}}
}
function columnAround(b,runs,horiz,numbers,hs,scale,size=null,slopes=[],ext=null){
 // (a stepped outline drawn in a panel — the abutment of a wall cut round a jog, a thick line going up from the floor, a step
 // of up to 300 mm across and on up from there, nothing over the step on its line (teeth of an edge go on over it) —: not a joint. ИР-71535 АР ч.2 л.6 ряд 09 у оси А: the end Пс-106 560* of
 // −370…190 read −370…0 to that line, a white strip of 190 left — the engineer 16.11.2026)
 const stepped=v=>horiz.some(h=>Math.abs(h.y-v.y0)<=.5&&h.x1-h.x0<=300/hs&&h.x1-h.x0>=1&&[[h.x0,h.x1],[h.x1,h.x0]].some(([a,c])=>Math.abs(a-v.x)<=.5&&(c-v.x)*(b.cx-c)>0&&
  runs.some(q=>Math.abs(q.x-c)<=.5&&Math.abs(q.y1-h.y)<=.5&&q.y0<h.y-1)))&&!runs.some(q=>Math.abs(q.x-v.x)<=.5&&q.y1<v.y0-.5&&q.y1>v.y0-2000/scale)&&runs.some(q=>q!==v&&Math.abs(q.x-v.x)*hs<=1300&&q.y0<v.y0-500/scale&&q.y1>=b.cy&&q.y0<=b.cy);
 const cross=runs.filter(v=>v.y0<=b.cy&&v.y1>=b.cy&&!stepped(v));
 // (a label written from its joint — its box up to 0,3 pt over the line, ИР-71535 АР ч.2 л.8 ряд Б Пс-116 at 1497 pt —: that
 // joint may be its side; a vertical dimension line — «1000 920 2060» by the window there, its numbers along it — is not
 // a joint. With the width its table gives, of the readings the one nearest that width.)
 // (a long one too when two or more of its numbers stand along it — ИР-71535 АР ч.2 л.8 ряд Б: «2400», «650» on the line of
 // the opening ОК-5 by the gate В-1, run on the full height; the label with its leader in that column took it for a joint,
 // Пс-127 and Пс-137 of 540 instead of 995, a slot of 455 from the gate to the parapet — the engineer, 13.11.2026:
 // «почему тут не закрыто сэндвичем?»)
 const dimV=v=>{const on=numbers.filter(t=>{const q=textBox(t);if(q.angle===0||q.cy<v.y0||q.cy>v.y1)return false;
  // (the number stands on its line by its baseline — turned 90°, its right side; a joint 5 mm off its other side is not that line)
  if(Math.abs(q.angle-90)<1)return v.x-q.x1>=-1&&v.x-q.x1<=3.5;if(Math.abs(q.angle-270)<1||Math.abs(q.angle+90)<1)return q.x0-v.x>=-1&&q.x0-v.x<=3.5;return Math.abs(q.cx-v.x)<=7});
  // (one number on a long line with the ticks of a dimension at both its ends: «9520» of ряд Б л.8 from the window band down
  //  to the door's +1,980 by the joint of Пс-122 — the panel read 850 wide to it, a white strip of 150 beside)
  const tk=ext?.marks,ticked=tk&&[v.y0,v.y1].every(y=>tk.some(t=>{const cy=(t.a.y+t.b.y)/2;return Math.abs((t.a.x+t.b.x)/2-v.x)<=1.5&&Math.abs(cy-y)<=8&&cy>=v.y0-.5&&cy<=v.y1+.5}));
  return on.length>0&&(v.y1-v.y0<200||on.length>=2||ticked)};
 // (past a dimension line, a joint ending up to 4 pt short of the label's middle — the point of a leader at the foot of its
 // band, Пс-137 under ОК-5 at the second gate of ряд Б — is still its side)
 const near4=runs.filter(v=>v.y0<=b.cy+4&&v.y1>=b.cy-4);
 const pick=(tol,skipDim)=>{const f=list=>{const ok=skipDim?list.filter(v=>!dimV(v)):list;return ok.length?ok:list};const cr=skipDim?near4:cross;
  return[f(cr.filter(v=>v.x<b.x0-tol)).sort((p,q)=>q.x-p.x)[0],f(cr.filter(v=>v.x>b.x1+tol)).sort((p,q)=>p.x-q.x)[0]]};
 let [l,r]=pick(.3,false);
 if(size?.width_mm){const off=([a,c])=>a&&c?Math.abs((c.x-a.x)*hs-size.width_mm):Infinity;let best=[l,r];
  for(const c of [pick(-.3,false),pick(.3,true),pick(-.3,true)])if(off(c)<off(best)-40)best=c;[l,r]=best}
 // (no table on the sheet: a reading not of a panel's width, 150…1300 mm, gives way to one that is)
 else{const fits=([a,c])=>a&&c&&(c.x-a.x)*hs>=150&&(c.x-a.x)*hs<=1300;
  if(!fits([l,r])||[l,r].some(v=>v&&dimV(v))){const c=[pick(.3,true),pick(-.3,true),pick(-.3,false)].find(fits);if(c)[l,r]=c}}
 if(!l||!r)return null;
 if(size?.width_mm&&Math.abs((r.x-l.x)*hs-size.width_mm)>40){
  const reach=v=>v.y0<=b.cy+size.length_mm/scale&&v.y1>=b.cy-size.length_mm/scale;
  const r2=runs.filter(v=>reach(v)&&Math.abs(v.x-l.x-size.width_mm/hs)<=40/hs)[0],l2=runs.filter(v=>reach(v)&&Math.abs(r.x-v.x-size.width_mm/hs)<=40/hs)[0];
  if(r2&&r2.x>b.x1)r=r2;else if(l2&&l2.x<b.x0)l=l2;
 }
 const w=(r.x-l.x)*hs;if(w<150||w>1300)return null;
 // (an extension line of a dimension the joints run on through is not its end — ext, panelViews)
 // (a joined line — the joins list — is the extension line it holds when that piece alone spans the column: л.14 ряд 010,
 // the leading line of «+3,600» joined to the bottom of ОВ 300×300)
 const isExt=h=>ext.has(h)||[...ext].some(e=>Math.abs(e.y-h.y)<=.3&&e.x0>=h.x0-.5&&e.x1<=h.x1+.5&&e.x0<=l.x+1&&e.x1>=r.x-1);
 const spans=h=>h.x0<=l.x+1&&h.x1>=r.x-1&&!dimensionLine(h,numbers)&&!(ext&&isExt(h)&&[l,r].every(v=>v.y0<h.y-1&&v.y1>h.y+1));
 const over=horiz.filter(h=>h.y<b.y0-.3&&spans(h)).sort((p,q)=>q.y-p.y)[0],under=horiz.filter(h=>h.y>b.y1+.3&&spans(h)).sort((p,q)=>p.y-q.y)[0];
 // (a joint broken by small holes on it — openings for the beams of the roof drawn across it —: on through the gaps,
 // up to where the other joint goes)
 const chain=(v,lim,dirUp)=>{let y=dirUp?v.y0:v.y1;for(let k=0;k<40;k++){const n=runs.find(q=>Math.abs(q.x-v.x)<=.3&&(dirUp?q.y1<y-.1&&y-q.y1<=40&&q.y0<y:q.y0>y+.1&&q.y0-y<=40&&q.y1>y));
   if(!n||(dirUp?n.y0<lim-.5:n.y1>lim+.5))break;y=dirUp?n.y0:n.y1}return y};
 let l0=l.y0,r0=r.y0,l1=l.y1,r1=r.y1;
 if(l0>r0+.8)l0=chain(l,r0,true);else if(r0>l0+.8)r0=chain(r,l0,true);
 if(l1<r1-.8)l1=chain(l,r1,false);else if(r1<l1-.8)r1=chain(r,l1,false);
 let tl=Math.max(l0,over?over.y:-Infinity),tr=Math.max(r0,over?over.y:-Infinity),bl=Math.min(l1,under?under.y:Infinity),br=Math.min(r1,under?under.y:Infinity);
 // (under the slope of a roof: the top where the line of the roof crosses each joint — the piece over it is cut off on
 // the site, «Обрезать по месту»)
 const yAt=(s,x)=>s.ya+(s.yb-s.ya)*(x-s.x0)/(s.x1-s.x0);
 const roof=slopes.filter(s=>s.x0<=l.x+1&&s.x1>=r.x-1&&yAt(s,(l.x+r.x)/2)<b.y0&&yAt(s,(l.x+r.x)/2)>Math.min(tl,tr)-.5
  // (where a joint of the column ends on it or a little over it — up to 15 pt, the joints of a gable stepping up under its
  //  slope, л.5 ряд 03 —: not a leader of a note crossing the column, its joints running on far over it: АР ч.2 л.8 ряд Б
  //  у О8, л.9 ряд Л у О4 — the leaders to ОВ 250×250 and ОВ 350×350 cut Пс-116 at +2,375 and +990)
  &&[[l0,l.x],[r0,r.x]].some(([y,x])=>y-yAt(s,x)<=2&&y-yAt(s,x)>=-15)).sort((p,q)=>yAt(q,(l.x+r.x)/2)-yAt(p,(l.x+r.x)/2))[0];
 if(roof){tl=Math.max(tl,yAt(roof,l.x));tr=Math.max(tr,yAt(roof,r.x))}
 let bottom=Math.max(bl,br),top=Math.min(tl,tr);
 if(size?.length_mm&&Math.abs((bottom-Math.min(tl,tr))*scale-size.length_mm)>60&&Math.abs(tl-tr)<=.8){
  const L=size.length_mm/scale,tol=60/scale,up=bottom-L,down=top+L;
  // (from the top when a line meets the column at its length down and none at its length up — a panel over the step of
  // an opening, the step's line only part way across it: ИР-71535 АР ч.2 л.14 ряд 010, Пс-47 and Пс-48 by the gate at М–Н
  // stood from the ground to +4,400 instead of +2,020…+6,670)
  const lineAt=y=>horiz.some(h=>Math.abs(h.y-y)<=tol&&h.x1>l.x+.5&&h.x0<r.x-.5);
  if(lineAt(down)&&!lineAt(up)&&Math.max(l1,r1)>=down-tol){bottom=down}
  else if(Math.min(l0,r0)<=up+tol&&Math.max(l0,r0)<=bottom-L*.5){top=up;tl=tr=up}
  else if(Math.max(l1,r1)>=down-tol){bottom=down}
 }
 if((bottom-top)*scale<250)return null;
 // (a top cut only under the line of a roof or along a drawn edge from one joint's end to the other's: joints ending at different heights — one broken by a window, Пс-41 of ряд 010
 // л.4 at +4,120 under ОК-4 — are not a slope, the panel goes up to the higher one)
 const at=(x,y)=>p=>Math.abs(p.x-x)<=1.5&&Math.abs(p.y-y)<=1.5,notch=!roof&&(slopes.steep||[]).some(q=>at(l.x,tl)(q.a)&&at(r.x,tr)(q.b)||at(l.x,tl)(q.b)&&at(r.x,tr)(q.a));
 return{l:l.x,r:r.x,top,bottom,...((roof||notch)&&Math.abs(tl-tr)>.8?{topCut:{l:tl,r:tr}}:{}),column:true}
}
function along(bubbles,dims,scale){
 const left=[0];
 for(let i=1;i<bubbles.length;i++){
  const raw=(bubbles[i].pt-bubbles[i-1].pt)*scale,near=dims.filter(d=>Math.abs(d-raw)<=raw*.04).sort((a,b)=>Math.abs(a-raw)-Math.abs(b-raw))[0];
  left.push(left[i-1]+(near||Math.round(raw/50)*50))
 }
 return left
}
// A facade is drawn at one scale both ways: at the scale of its level marks most distances between its bubbles are the
// dimensions written under them (a plan with marks of floors here and there gives a scale of nothing).
function sameScale(bubbles,dims,scale){
 let n=0;for(let i=1;i<bubbles.length;i++){const raw=(bubbles[i].pt-bubbles[i-1].pt)*scale;if(dims.some(d=>Math.abs(d-raw)<=raw*.04))n++}
 return n>=Math.max(1,(bubbles.length-1)/2)
}
const LETTERS="АБВГДЕЖЗИКЛМНПРСТУФХЦЧШЩЭЮЯ";
const numbered=n=>/\d/.test(String(n));
const axisRank=n=>{const m=/(\d+)(?:\/(\d+))?/.exec(String(n));return m?Number(m[1])+(m[2]?Number(m[2])/100:0):1000+LETTERS.indexOf(String(n).toUpperCase())};
// The view a text belongs to: the nearest row of bubbles under it; of two views side by side (their rows within 100 pt
// of height), the one it stands over (a window at the end of one facade is not of the facade drawn next to it).
const ownerOf=rows=>(x,y)=>{
 const near=rows.filter(r=>r.y>y&&r.y-y<1300&&x>=r.x0-260&&x<=r.x1+260).sort((a,b)=>a.y-b.y),out=r=>Math.max(0,r.x0-x,x-r.x1)>30;
 const best=near[0]||null;if(!best||!out(best))return best;
 // (off the nearest row, between the bubbles of a row a little lower — ИР-71535 АР ч.2 л.5: «Пс-111» of «по фасаду
 // 3-1» on «3», «2В» 200 pt under it, 230 pt left of the bubbles of «по ряду К, в осях 01-03» 44 pt under it)
 return near.find(r=>r.y-best.y<100&&!out(r))||near.find(r=>r.y-best.y<300&&r.items?.length>=2&&x>=r.x0&&x<=r.x1+(r.items.at(-1).width||0))||best};
// Rows of axis bubbles only: names that do not repeat, all numbers or all letters, in their order along the row (sizes of
// windows in circles, «24 26 21 18», or marks of nodes, «54 54 54», are not axes and would take the labels above them).
const axisRows=(texts,segments)=>bubbleRows(texts,segments).filter(r=>{const n=r.items.slice().sort((a,b)=>a.x-b.x).map(t=>String(t.str).trim().toUpperCase()),k=n.map(axisRank);
 return n.length>=2&&new Set(n).size===n.length&&new Set(n.map(numbered)).size===1&&(k.every((v,i)=>!i||v>k[i-1])||k.every((v,i)=>!i||v<k[i-1]))});

// The title of a view of a layout: «Схема раскладки стеновых панелей по ряду 08» over it (the nearest above, nearest the
// middle of its bubbles), and the row it names — the axis its wall stands on: «08» → «8», «Л».
const VIEW_TITLE=/^Схем[аы]\s+раскладки\s+стенов/iu;
function viewTitle(texts,row,top){
 const mid=(row.x0+row.x1)/2,cost=t=>top-t.y+Math.abs(t.x+(t.width||0)/2-mid)*.5;
 return texts.filter(t=>horizontalText(t)&&VIEW_TITLE.test(String(t.str).trim())&&t.y<top&&top-t.y<700&&t.x+(t.width||0)>row.x0-260&&t.x<row.x1+260).sort((a,b)=>cost(a)-cost(b))[0]||null
}
const titleRow=str=>{
 const m=/по\s+ряду\s+([А-ЯЁ]|\d{1,3}(?:\/\d{1,2})?)\s*(?=[,.;]|\s+в\s|$)/iu.exec(String(str).replace(/\s+/g," ").trim());if(!m)return null;
 const n=m[1].toUpperCase();return /^\d/.test(n)?n.replace(/^0+(?=\d)/,""):n
};
// Funnels of the inner drain on the plan of the roof (ИР-71535 АР ч.1 л.11 «План кровли»: «Воронка внутреннего
// организованного водостока, см. лист ВК-2.1» — in each gutter a dashed square with two circles in it, the inner one
// Ø 2,5 pt, 180 mm at 1:200; four in each gutter of the main shop by rows Б and Л, one in each of the annex О1–О3, one in
// the gutter of the annex О8–О10 at row Г; the engineer, 16.11.2026 «чет я вижу по крайнемере 4 воронки с каждой
// стороны»): every closed circle of short strokes on the sheet — its points round one centre (within 8 % of the middle
// radius once strokes touching it are let go), in 11 of 12 directions. Points of the sheet; the scheme keeps those of the
// size of a funnel and puts them in their gutters (src/ai-montage-plan.js, src/scheme-three-view.js innerFunnels).
function roofFunnels({segments=[],texts=[]}={}){
 if(!texts.some(t=>horizontalText(t)&&/^\s*План\s+кровл/iu.test(String(t.str))))return[];
 const S=segments.filter(s=>Math.hypot(s.b.x-s.a.x,s.b.y-s.a.y)<1.5);
 const key=p=>Math.round(p.x*20)+","+Math.round(p.y*20),adj=new Map();
 S.forEach((s,i)=>{for(const k of [key(s.a),key(s.b)]){if(!adj.has(k))adj.set(k,[]);adj.get(k).push(i)}});
 const used=new Uint8Array(S.length),out=[];
 for(let i=0;i<S.length;i++){
  if(used[i])continue;const st=[i],ids=[];used[i]=1;
  while(st.length){const j=st.pop();ids.push(j);for(const k of [key(S[j].a),key(S[j].b)])for(const n of adj.get(k))if(!used[n]){used[n]=1;st.push(n)}}
  if(ids.length<12||ids.length>400)continue;
  const P=ids.flatMap(j=>[S[j].a,S[j].b]);let Q=P,cx=0,cy=0;
  for(let it=0;it<3&&Q.length>=20;it++){cx=0;cy=0;for(const q of Q){cx+=q.x;cy+=q.y}cx/=Q.length;cy/=Q.length;
   const r=Q.map(q=>Math.hypot(q.x-cx,q.y-cy)).sort((a,b)=>a-b),md=r[r.length>>1];Q=Q.filter(q=>Math.abs(Math.hypot(q.x-cx,q.y-cy)-md)<md*.08)}
  if(Q.length<20||Q.length<P.length*.6)continue;
  cx=0;cy=0;for(const q of Q){cx+=q.x;cy+=q.y}cx/=Q.length;cy/=Q.length;
  const R=Q.reduce((a,q)=>a+Math.hypot(q.x-cx,q.y-cy),0)/Q.length;if(R<.3||R>6)continue;
  if(new Set(Q.map(q=>(Math.round(Math.atan2(q.y-cy,q.x-cx)/(Math.PI/6))+12)%12)).size<11)continue;
  out.push({x:Math.round(cx*100)/100,y:Math.round(cy*100)/100,r:Math.round(R*100)/100})}
 return out
}
// Roofs of a layout by sketches (ИР-71535 АР ч.2 л.21, 22: «Схема раскладки кровельных панелей в осях 03-08 - Б-Л»): a
// plan — its numbered axes in a row under it, its lettered ones in a column at its left; the panels in columns between
// their joints and in bands between the lines across the whole roof (the eaves, the joints of the tiers — dashed —, the
// ridge); a panel's label «Пк-6» stands over the lower line of its band. Its levels: «+21,750» at the eaves,
// «~+26,800 отм. конька» at the ridge — each at the line across nearest its text. All in points of the sheet: the scheme
// puts it on the grid by its bubbles.
const ROOF_POS=/^Пк-\d{1,3}(?:\.\d{1,2})?$/u;
function roofPlans({segments=[],texts=[]}={}){
 const titles=texts.filter(t=>horizontalText(t)&&/^Схем[аы]\s+раскладки\s+кровельн/iu.test(String(t.str).trim()));
 const labels=texts.filter(t=>horizontalText(t)&&ROOF_POS.test(String(t.str).trim()));
 if(!titles.length||labels.length<4)return[];
 const name=t=>String(t.str).trim().toUpperCase(),mid=t=>t.x+(t.width||0)/2;
 const ringed=bubbleRows(texts,segments,1).flatMap(r=>r.items);
 // (rows of numbered bubbles split where a name comes again or the order turns — two plans side by side; columns of
 // lettered ones at one x)
 // A row of one numbered bubble beside a lettered one (ИР-71535 л.21 «в осях К-03 - В-К»: «К» and «03» under a roof
 // over the annex, «~10000» between them — the edge of the building beside it) is kept apart: its plan takes the place
 // from that one axis and the scale of its lettered column, and says which bubble it did not use.
 const rows=[],lone=[];
 for(const r of bubbleRows(texts,segments,1)){let cur=[];
  const nums=r.items.filter(q=>numbered(name(q)));
  if(nums.length===1){lone.push(Object.assign([nums[0]],{mixed:r.items.filter(q=>!numbered(name(q))).map(name)}));continue}
  const flush=()=>{if(cur.length>=2)rows.push(cur);cur=[]};
  for(const t of r.items.filter(q=>numbered(name(q))).sort((a,b)=>a.x-b.x)){const k=cur.map(q=>axisRank(name(q))),way=k.length>=2?Math.sign(k[1]-k[0]):0;
   if(cur.some(q=>name(q)===name(t))||way&&Math.sign(axisRank(name(t))-k[k.length-1])!==way)flush();cur.push(t)}
  flush()}
 const cols=[];for(const t of ringed.filter(q=>!numbered(name(q))).sort((a,b)=>a.y-b.y)){const g=cols.find(c=>Math.abs(mid(c[0])-mid(t))<=4&&!c.some(q=>name(q)===name(t)));if(g)g.push(t);else cols.push([t])}
 const views=[],used=new Set();
 for(const row of rows.sort((a,b)=>a[0].y-b[0].y)){
  const x0=Math.min(...row.map(mid)),x1=Math.max(...row.map(mid)),y=row[0].y;
  const col=cols.filter(c=>c.length>=2&&!used.has(c)&&mid(c[0])<x0&&Math.max(...c.map(q=>q.y))<y).sort((a,b)=>(x0-mid(a[0]))+(y-Math.max(...a.map(q=>q.y)))-((x0-mid(b[0]))+(y-Math.max(...b.map(q=>q.y)))))[0];
  if(!col)continue;used.add(col);
  const cx=mid(col[0]),y0=Math.min(...col.map(q=>q.y));
  views.push({row,col,box:{x0:cx,x1:x1+150,y0:y0-150,y1:y}})
 }
 // (a row of one bubble: after the full ones, with a column left free, under a title of a roof plan of its own)
 for(const row of lone.sort((a,b)=>a[0].y-b[0].y)){
  const x0=mid(row[0]),y=row[0].y;
  const col=cols.filter(c=>c.length>=2&&!used.has(c)&&mid(c[0])<x0&&x0-mid(c[0])<=900&&Math.max(...c.map(q=>q.y))<y).sort((a,b)=>(x0-mid(a[0]))-(x0-mid(b[0])))[0];
  if(!col)continue;
  const cx=mid(col[0]),y0=Math.min(...col.map(q=>q.y));
  if(!titles.some(t=>{const b=textBox(t);return b.cy<y0&&y0-b.cy<=400&&b.x1>=cx-50&&b.x0<=x0+150}))continue;
  used.add(col);views.push({row,col,mixed:row.mixed,box:{x0:cx,x1:x0+150,y0:y0-150,y1:y}})
 }
 if(!views.length)return[];
 // (a label in two boxes: the smaller)
 const area=b=>(b.x1-b.x0)*(b.y1-b.y0),inBox=(b,x,y)=>x>=b.x0&&x<=b.x1&&y>=b.y0&&y<=b.y1;
 const own=new Map(views.map(v=>[v,[]]));
 for(const t of labels){const b=textBox(t),v=views.filter(w=>inBox(w.box,b.cx,b.cy)).sort((p,q)=>area(p.box)-area(q.box))[0];if(v)own.get(v).push(t)}
 // Lines along both ways (dashes too) — but not the dashes of an axis (ИР-71535 л.21 «в осях 03-08 - Б-Л»: the axes К
 // and В across the slope cut the eaves panels at them, О3, О4/1, О6, О8 along it narrowed the strips by 190 mm). A
 // line drawn solid on an axis (the ridge on Е) stays.
 const ax=[...rows.flat(),...lone.flat()].map(mid),ay=cols.flat().map(q=>q.y-(q.size||8)*.36);
 const dash=(c,len,list)=>len<60&&list.some(a=>Math.abs(a-c)<=2.5);
 // (nor a dimension line — its number written along it: л.22 «08-010 - Ж-Н», the chain «2385 900 5000 900 3150» of the
 // openings across the strip Пк-13 took a third of it)
 const H=[],V=[];
 for(const s of segments){const dx=Math.abs(s.a.x-s.b.x),dy=Math.abs(s.a.y-s.b.y);
  if(dx<=.3&&dy>=.8){if(!dash((s.a.x+s.b.x)/2,dy,ax))V.push({x:(s.a.x+s.b.x)/2,y0:Math.min(s.a.y,s.b.y),y1:Math.max(s.a.y,s.b.y)})}
  else if(dy<=.3&&dx>=.8&&!dash((s.a.y+s.b.y)/2,dx,ay))H.push({y:(s.a.y+s.b.y)/2,x0:Math.min(s.a.x,s.b.x),x1:Math.max(s.a.x,s.b.x)})}
 // (the line nearest under a number, or right of an upright one, within 8 pt)
 const sized=new Set();
 for(const b of texts.filter(t=>/^\d{2,5}\*?$/.test(String(t.str).trim())).map(textBox)){
  const at=b.angle===0?H.filter(h=>h.y>=b.y1-.5&&h.y<=b.y1+8&&b.cx>=h.x0&&b.cx<=h.x1).sort((p,q)=>p.y-q.y)[0]:V.filter(v=>v.x>=b.x1-.5&&v.x<=b.x1+8&&b.cy>=v.y0&&b.cy<=v.y1).sort((p,q)=>p.x-q.x)[0];
  if(at)sized.add(at)
 }
 for(const list of [H,V])for(let i=list.length-1;i>=0;i--)if(sized.has(list[i]))list.splice(i,1);
 // Panels along the slope as drawn: columns of a plan whose panels run up and down the sheet (л.21), or — the sheet
 // turned in thought (x for y) — strips running across it (л.22: the roofs of the annexes, panels from О8 to О10, the
 // label at the end of each strip).
 const ways=[false,true].map(flip=>{
  const run=columnRuns((flip?H.map(h=>({x:h.y,y0:h.x0,y1:h.x1})):V).filter(v=>v.y1-v.y0>=4),20);
  const cross=flip?V.map(v=>({y:v.x,x0:v.y0,x1:v.y1})):H;
  return{flip,run,cross,box:t=>{const b=textBox(t);return flip?{x0:b.y0,x1:b.y1,y0:b.x0,y1:b.x1,cx:b.cy,cy:b.cx}:b}}
 });
 const out=[];
 for(const v of views){
  const list=own.get(v);if(list.length<4)continue;
  let best=null;
  for(const w of ways){
   const bs=list.map(w.box),lx0=Math.min(...bs.map(b=>b.x0))-30,lx1=Math.max(...bs.map(b=>b.x1))+30,ly0=Math.min(...bs.map(b=>b.y0))-700,ly1=Math.max(...bs.map(b=>b.y1))+700;
   // The lines across the roof: dashes and lines at one height covering most of the width of its labels.
   const byY=new Map();for(const h of w.cross){if(h.x1<lx0||h.x0>lx1||h.y<ly0||h.y>ly1)continue;const k=Math.round(h.y*2);if(!byY.has(k))byY.set(k,[]);byY.get(k).push(h)}
   const tiers=[],hidden=new Set();
   for(const [k,hs] of byY){
    const all=[...hs,...(byY.get(k-1)||[]),...(byY.get(k+1)||[])].map(h=>[Math.max(lx0,h.x0),Math.min(lx1,h.x1)]).filter(q=>q[1]>q[0]).sort((a,b)=>a[0]-b[0]);
    let cov=0,at=lx0;for(const [a,b] of all){const c=Math.max(at,a);if(b>c)cov+=b-c;at=Math.max(at,b)}
    if(cov>=(lx1-lx0)*.6&&!tiers.some(y=>Math.abs(y-k/2)<=.6)){tiers.push(k/2);
     // (a hidden line: dashes only, none a tenth as long as the roof is wide)
     if(all.length>=6&&all.every(q=>q[1]-q[0]<=(lx1-lx0)*.1))hidden.add(k/2)}
   }
   tiers.sort((a,b)=>a-b);
   // (a strip's label may stand off its start — the edge of a wall beside it, «Пк-15» 40 pt from it)
   const panels=[],tol=w.flip?50:20;let lost=0;
   for(const [i,t] of list.entries()){
    const b=bs[i];
    // (the line the label stands at, within tol of it; the band runs from it past the label to the next line)
    const near=tiers.filter(y=>y>=b.y0-tol&&y<=b.y1+tol).sort((p,q)=>Math.min(Math.abs(p-b.y0),Math.abs(p-b.y1))-Math.min(Math.abs(q-b.y0),Math.abs(q-b.y1)))[0];
    let far=near===undefined?undefined:near>=b.cy?tiers.filter(y=>y<b.y0-5).sort((p,q)=>q-p)[0]:tiers.filter(y=>y>b.y1+5).sort((p,q)=>p-q)[0],nr=near;
    // (a label standing inside its band, off both lines — ИР-71535 АР ч.2 л.11 «в осях 03-08 - Б-Л»: the first strip by
    // О3 at row Б, its end hatched «обрезать по месту», its «Пк-6» on the leader of «линия примыкания стены» 150 pt over
    // the row of the others: the strip lost, the edge of the roof 1 m inside the wall from row Б to Г — the band between
    // the lines over and under it)
    if(near===undefined){const up=tiers.filter(y=>y<b.y0-5).sort((p,q)=>q-p)[0],dn=tiers.filter(y=>y>b.y1+5).sort((p,q)=>p-q)[0];if(up!==undefined&&dn!==undefined){nr=up;far=dn}}
    if(far===undefined){lost++;continue}
    let a0=Math.min(nr,far),a1=Math.max(nr,far);
    // (the sides of the strip run along at least half its band, pieces broken at an opening counted together — not a
    // dimension line or the side of an opening in it: л.21 «3350» from an opening ОВ 700×900 across the label Пк-2
    // took 290 mm of the strip)
    const sides=w.run.filter(q=>q.y1>a0&&q.y0<a1),along=x=>{let c=0,at=a0;
     for(const [p,q] of sides.filter(q=>Math.abs(q.x-x)<=.3).map(q=>[Math.max(a0,q.y0),Math.min(a1,q.y1)]).sort((m,n)=>m[0]-n[0])){const s=Math.max(at,p);if(q>s)c+=q-s;at=Math.max(at,q)}
     return c};
    const cross=sides.filter(q=>along(q.x)>=(a1-a0)*.5);
    const l=cross.filter(q=>q.x<b.x0+.3).sort((p,q)=>q.x-p.x)[0],r=cross.filter(q=>q.x>b.x1-.3).sort((p,q)=>p.x-q.x)[0];
    if(!l||!r||r.x-l.x>120){lost++;continue}
    // (the strip runs on past the line at either end of its band to where both its sides end, at a line across it
    // within 40 pt: л.22 «08-010 - А-А/1» — the dashed line of a wall under the roof crosses the strips 300 mm before
    // their end; «08-010 - Ж-Н» — the line of a wall above, 1200 mm from the eaves, and the line short of the end)
    const reach=(y,s)=>{
     const ends=[l.x,r.x].map(x=>{const q=w.run.filter(q=>Math.abs(q.x-x)<=.3&&q.y0<=y+.5&&q.y1>=y-.5);return q.length?s>0?Math.max(...q.map(q=>q.y1)):Math.min(...q.map(q=>q.y0)):y});
     const e=s>0?Math.min(...ends):Math.max(...ends);if(Math.abs(e-y)<=1||Math.abs(e-y)>40)return y;
     let c=0,at=l.x;for(const [p,q] of w.cross.filter(h=>Math.abs(h.y-e)<=.8&&h.x1>l.x&&h.x0<r.x).map(h=>[Math.max(l.x,h.x0),Math.min(r.x,h.x1)]).sort((m,n)=>m[0]-n[0])){const g=Math.max(at,p);if(q>g)c+=q-g;at=Math.max(at,q)}
     return c>=(r.x-l.x)*.6?e:y};
    a0=reach(a0,-1);a1=reach(a1,1);
    panels.push({mark:String(t.str).trim(),a0,a1,l:l.x,r:r.x,pt:{x:Math.round(textBox(t).cx),y:Math.round(textBox(t).cy)}})
   }
   // A joint of two tiers lapped (ИР-71535 АР ч.2 л.21 «в осях 03-08 - Б-Л»: a solid line and a dashed one 7 pt — 250 mm —
   // past it, over the purlin П1 of КМ1 under the joint; the panels stopped at them, a gap of 250 mm across the whole roof,
   // each panel 250 mm shorter than its table — Пк-6 12530, Пк-1 12550): the band whose edge is the solid line runs on
   // under the next panel to the hidden line (the joint over the purlin); the band whose edge is the hidden line laps the
   // outer sheet of its panel over the next one to the solid line (lap, pt, at a0 and at a1). With no band past it (л.22
   // «08-010 - Б-Ж»: the dashed line of the wall 2,5 pt — 90 mm — short of the eaves, Пк-16 9550 by its table) the band
   // at the hidden line runs on to the solid one, the edge of the roof. Within 10 pt.
   const isHidden=y=>[...hidden].some(q=>Math.abs(q-y)<=.6),isTier=y=>tiers.some(q=>Math.abs(q-y)<=.6);
   const beyond=(p,y,s)=>panels.some(q=>q!==p&&Math.min(q.r,p.r)-Math.max(q.l,p.l)>(p.r-p.l)*.5&&(s>0?Math.abs(q.a0-y)<=.6:Math.abs(q.a1-y)<=.6));
   for(const p of panels){p.lap=[0,0];
    for(const [k,s] of [[0,-1],[1,1]]){const e=k?p.a1:p.a0;if(!isTier(e))continue;
     const past=tiers.filter(y=>(y-e)*s>.6&&(y-e)*s<=10).sort((m,n)=>Math.abs(m-e)-Math.abs(n-e));
     if(isHidden(e)){const sol=past.find(y=>!isHidden(y));if(sol===undefined)continue;
      if(beyond(p,sol,s))p.lap[k]=Math.round(Math.abs(sol-e)*10)/10;else p[k?"b1":"b0"]=sol}
     else{const hid=past.find(y=>isHidden(y));if(hid!==undefined&&beyond(p,hid,s))p[k?"b1":"b0"]=hid}}}
   for(let i=0;i<panels.length;i++){const p=panels[i],a0=p.b0??p.a0,a1=p.b1??p.a1;
    // (the band as drawn, before that: its table decides — src/ai-montage-plan.js)
    panels[i]={mark:p.mark,...(w.flip?{x0:a0,x1:a1,y0:p.l,y1:p.r,dir:"x"}:{x0:p.l,x1:p.r,y0:a0,y1:a1,dir:"y"}),pt:p.pt,...(p.lap[0]||p.lap[1]?{lap:p.lap}:{}),...(a0!==p.a0||a1!==p.a1?{drawn:[p.a0,p.a1]}:{})}}
   if(!best||panels.length>best.panels.length)best={w,tiers,panels,lost}
  }
  if(!best.panels.length)continue;
  // Levels at the line across nearest their text («~» — approximate — read as written).
  const levels=[];
  for(const t of texts){
   // (a plan of strips writes its marks upright along its edges: the line nearest the text's foot; one without its sign —
  //  «8,700» at the edge of the annex О8–О10 by Н, АР ч.2 л.12 — is above zero)
   const str=String(t.str).trim().replace(/^~\s*/,"");if(horizontalText(t)===best.w.flip||!/^[+\-−±]?\d{1,2}[,.]\d{3}$/u.test(str))continue;
   if(t.x<v.box.x0-150||t.x>v.box.x1+60||t.y<v.box.y0-100||t.y>v.box.y1)continue;
   const mm=levelOf(str),c=best.w.flip?t.x:t.y;if(mm===null)continue;
   const at=best.tiers.filter(y=>Math.abs(y-c)<=25).sort((p,q)=>Math.abs(p-c)-Math.abs(q-c))[0];if(at!==undefined){levels.push({mm,at,dir:best.w.flip?"x":"y"});continue}
   // (by an edge of the plan, no line across near it — the top of the wall at that edge: kept where it is written)
   const e0=best.w.flip?v.box.x0:v.box.y0,e1=best.w.flip?v.box.x1:v.box.y1;if(Math.min(Math.abs(c-e0),Math.abs(c-e1))<=60)levels.push({mm,at:Math.round(c*10)/10,dir:best.w.flip?"x":"y",edge:true})
  }
  const title=titles.filter(q=>q.y<v.box.y0+150&&q.x+(q.width||0)>v.box.x0-100&&q.x<v.box.x1+100).sort((p,q)=>q.y-p.y)[0];
  out.push({...(title?{title:String(title.str).replace(/\s+/g," ").trim()}:{}),xAxes:v.row.map(q=>({name:name(q),pt:Math.round(mid(q)*10)/10})),
   yAxes:v.col.map(q=>({name:name(q),pt:Math.round((q.y-(q.size||8)*.36)*10)/10})),levels,panels:best.panels,unplaced:best.lost,...(v.mixed?.length?{mixed:v.mixed}:{}),
   ...(()=>{const o=roofOpenings(segments,best.panels);return o.length?{openings:o}:{}})()})
 }
 return out
}
// Openings in a roof (ИР-71535 АР ч.2 л.21 «Отверстие ОВ 700 x 900(h)», л.22 «ОВ 900 x 600»): a rectangle of its own four
// lines among the strips — over a strip or the joint of two, the joint broken at it —, no side longer than three strips
// are wide, no label of a panel in it. Its panels are cut round it (holes), none of them is lost.
function roofOpenings(segments,panels){
 if(!panels.length)return[];
 const ws=panels.map(p=>p.dir==="x"?p.y1-p.y0:p.x1-p.x0).sort((a,b)=>a-b),w=ws[ws.length>>1],max=w*3,min=Math.max(3,w*.3);
 const x0=Math.min(...panels.map(p=>p.x0)),x1=Math.max(...panels.map(p=>p.x1)),y0=Math.min(...panels.map(p=>p.y0)),y1=Math.max(...panels.map(p=>p.y1));
 const H=[],V=[];
 for(const s of segments){const dx=Math.abs(s.a.x-s.b.x),dy=Math.abs(s.a.y-s.b.y);
  if(dx<=.3&&dy>=min&&dy<=max){const x=(s.a.x+s.b.x)/2;if(x>=x0&&x<=x1)V.push({x,y0:Math.min(s.a.y,s.b.y),y1:Math.max(s.a.y,s.b.y)})}
  else if(dy<=.3&&dx>=min&&dx<=max){const y=(s.a.y+s.b.y)/2;if(y>=y0&&y<=y1)H.push({y,x0:Math.min(s.a.x,s.b.x),x1:Math.max(s.a.x,s.b.x)})}}
 const out=[],same=(a,b)=>Math.abs(a-b)<=.6;
 for(const t of H)for(const b of H){
  if(b.y-t.y<min||b.y-t.y>max||!same(t.x0,b.x0)||!same(t.x1,b.x1))continue;
  const r={x0:(t.x0+b.x0)/2,x1:(t.x1+b.x1)/2,y0:t.y,y1:b.y},side=x=>V.some(v=>same(v.x,x)&&same(v.y0,r.y0)&&same(v.y1,r.y1));
  if(!side(r.x0)||!side(r.x1)||out.some(o=>same(o.x0,r.x0)&&same(o.x1,r.x1)&&same(o.y0,r.y0)&&same(o.y1,r.y1)))continue;
  const cx=(r.x0+r.x1)/2,cy=(r.y0+r.y1)/2;
  if(!panels.some(p=>cx>=p.x0&&cx<=p.x1&&cy>=p.y0&&cy<=p.y1))continue;
  if(panels.some(p=>p.pt.x>r.x0&&p.pt.x<r.x1&&p.pt.y>r.y0&&p.pt.y<r.y1||[p.x0-r.x0,p.x1-r.x1,p.y0-r.y0,p.y1-r.y1].every(d=>Math.abs(d)<=1.5)))continue;
  out.push(r)
 }
 return out.map(o=>({x0:Math.round(o.x0*10)/10,x1:Math.round(o.x1*10)/10,y0:Math.round(o.y0*10)/10,y1:Math.round(o.y1*10)/10}))
}
// A level mark of a layout by sketches: its text on a shelf, a stem from the end of the shelf to the line it marks (the
// arrow a filled triangle, no strokes) — down, or up («-0,250 Ур.з.», «+2,000» under «+2,020»). The mark's height is the
// end of its stem; a mark without one keeps the offset common to the sheet.
function stemLevels(levels,horiz,vert){
 const offset=levelOffset(levels,horiz);
 for(const l of levels){
  const best=[];
  for(const h of horiz){
   if(h.x0>l.x+l.w*.5||h.x1<l.x+l.w*.5||h.y-l.y<-1||h.y-l.y>4)continue;
   for(const v of vert){
    if(v.x<h.x0-.5||v.x>h.x1+.5||v.y1-v.y0>45)continue;
    const tip=Math.abs(v.y0-h.y)<=.4?v.y1:Math.abs(v.y1-h.y)<=.4?v.y0:null;
    if(tip!==null)best.push({tip,d:Math.min(Math.abs(v.x-l.x),Math.abs(v.x-l.x-l.w))})
   }
  }
  best.sort((p,q)=>p.d-q.d);
  if(best.length&&best[0].d<=l.w+20){l.y=best[0].tip;l.tip=true}else l.y+=offset
 }
 return levels
}
// A label written on a shelf with a leader from it: «Пс -106» (spaced so, as the leaders of the sheet are). The shelf
// under the text; the leader from an end of it to its point — or the shelf drawn on past the text to it.
function leaderLabels(texts,segments,isPos,taken=[]){
 const out=[],near=(p,x,y)=>Math.abs(p.x-x)<=1&&Math.abs(p.y-y)<=1;
 for(const t of texts){
  const s=String(t.str).replace(/\s+/g,"");if(!horizontalText(t)||!SKETCH_POS.test(s)||!isPos(s)||taken.includes(t))continue;
  const w=t.width||0,shelf=segments.find(q=>Math.abs(q.a.y-q.b.y)<=.3&&Math.abs(q.a.y-t.y-1.3)<=2.5&&Math.min(q.a.x,q.b.x)<=t.x+3&&Math.max(q.a.x,q.b.x)>=t.x+w-3);
  if(!shelf)continue;
  const y=shelf.a.y,x0=Math.min(shelf.a.x,shelf.b.x),x1=Math.max(shelf.a.x,shelf.b.x);
  // (on past the text one way only, ending with it the other way: a line under a label written in a panel runs on both)
  if(t.x-x0>8&&x1-t.x-w>3||x1-t.x-w>8&&t.x-x0>3)continue;
  // (the shelf drawn on past the text and a leader from that end of it — ИР-71535 АР ч.2 л.4 «Пс -34» by О10/Ж, its shelf
  // 20 pt longer than the text, the leader on up to the cut piece by the wall of the step: the point of the leader, not
  // the end of the shelf)
  const past=t.x-x0>8?{x:x0,y}:x1-t.x-w>8?{x:x1,y}:null;let at=null,lead=null;
  for(const e of past?[past]:[{x:x0,y},{x:x1,y}]){const l=segments.find(q=>q!==shelf&&(near(q.a,e.x,e.y)||near(q.b,e.x,e.y))&&Math.abs(q.a.y-q.b.y)>3&&Math.hypot(q.a.x-q.b.x,q.a.y-q.b.y)>=8);
   if(l){at=near(l.a,e.x,e.y)?l.b:l.a;const d=Math.hypot(at.x-e.x,at.y-e.y);lead={x:(at.x-e.x)/d,y:(at.y-e.y)/d};break}}
  if(!at)at=past;
  if(!at)continue;
  // (a point of the label's width, not the text — a cut piece may be narrower than it; the way the leader comes to it:
  // its dot drawn on the very line of the piece's edge — ИР-71535 АР ч.2 л.8 Пс-137 on the lower edge of its row — is
  // the piece the leader goes into)
  out.push({...t,str:s,x:at.x-.5,width:1,y:at.y+(t.size||8)*.36,leader:true,...(lead?{lead}:{})})
 }
 return out
}
// An arrow from the ring of one bubble to the ring of the other, its head at the other (two strokes back from its tip):
// the bubble it starts from and whether the axes go down along the sheet (the way of «03 → 04» drawn to the left).
function arrowWay(two,segments){
 const [a,b]=two,ya=(a.ring.y+b.ring.y)/2;
 const shaft=segments.find(s=>Math.abs(s.a.y-s.b.y)<=.6&&Math.abs((s.a.y+s.b.y)/2-ya)<=Math.max(a.ring.r,b.ring.r)*.5&&
  Math.abs(Math.min(s.a.x,s.b.x)-(a.ring.x+a.ring.r))<=2&&Math.abs(Math.max(s.a.x,s.b.x)-(b.ring.x-b.ring.r))<=2);
 if(!shaft)return null;
 const y=(shaft.a.y+shaft.b.y)/2,x0=Math.min(shaft.a.x,shaft.b.x),x1=Math.max(shaft.a.x,shaft.b.x);
 const head=x=>segments.filter(s=>{const [p,q]=Math.abs(s.a.x-x)<=.6&&Math.abs(s.a.y-y)<=.6?[s.a,s.b]:Math.abs(s.b.x-x)<=.6&&Math.abs(s.b.y-y)<=.6?[s.b,s.a]:[null,null];
  return p&&Math.abs(q.y-y)>=.4&&Math.abs(q.x-x)>=2&&Math.abs(q.x-x)<=14&&(q.x-x)*(x0+x1-2*x)>0}).length>=2;
 const toB=head(x1),toA=head(x0);if(toB===toA)return null;
 const from=toB?a:b,to=toB?b:a;
 return{from,to,reversed:Math.sign(to.pt-from.pt)*Math.sign(axisRank(to.name)-axisRank(from.name))<0}
}
// Rows of bubbles of a layout of panels by sketches (ИР-71535 АР ч.2 л.6): small views side by side at one height make
// one row of bubbles («О8 О10 О8 О10 О10 О8» — the walls along Г, К and Л, two bubbles each) — split where a name comes
// again, the kind changes or the order turns; a view may show two bubbles only. A bubble alone (a view of another
// building, «по фасаду 3-1» on «3», «2В») keeps the labels over it from the view beside it, and makes no view.
const viewRows=(texts,segments)=>{
 const out=[],name=t=>String(t.str).trim().toUpperCase();
 for(const r of bubbleRows(texts,segments,1,true)){
  if(r.items.length===1){out.push({...r,lone:true});continue}
  let cur=[];
  const flush=()=>{if(cur.length)out.push({...r,items:cur,x0:cur[0].x,x1:cur[cur.length-1].x,x:(cur[0].x+cur[cur.length-1].x)/2,...(cur.length<2?{lone:true}:{})});cur=[]};
  for(const t of r.items.slice().sort((a,b)=>a.x-b.x)){
   const k=cur.map(c=>axisRank(name(c))),way=k.length>=2?Math.sign(k[1]-k[0]):0,rk=axisRank(name(t));
   if(cur.some(c=>name(c)===name(t))||cur.length&&numbered(name(cur[0]))!==numbered(name(t))||way&&Math.sign(rk-k[k.length-1])!==way)flush();
   cur.push(t)
  }
  flush()
 }
 return out
};
// Openings of a wall of panels: what no panel covers under a panel over it, column by column between the joints of
// the panels, joined along the wall where they share their top and bottom; then cut down to its own sides, the lines
// that start at its top and go down its height (pieces of panels beside it without a label are not the opening). Under
// a panel cut along a lower roof is that roof, not an opening. One whose bottom is the foot of the wall starts there.
function openingRects(panels,vert,horiz,scale,u,z,numbers=[],texts=[],ticks=[],segments=[],ext=new Set()){
 if(panels.length<4)return[];
 const rects=panels.map(p=>p.rect),xs=[];
 for(const v of rects.flatMap(r=>[r.l,r.r]).sort((a,b)=>a-b))if(!xs.length||v-xs[xs.length-1]>.4)xs.push(v);
 const foot=Math.max(...rects.map(r=>r.bottom)),cells=[];
 for(let i=0;i+1<xs.length;i++){
  const c0=xs[i],c1=xs[i+1];if((c1-c0)*scale<150)continue;
  let y=foot;
  for(const r of rects.filter(r=>r.l<=c0+.4&&r.r>=c1-.4).sort((a,b)=>b.bottom-a.bottom)){
   if(!r.cut&&(y-r.bottom)*scale>=250)cells.push({l:c0,r:c1,top:r.bottom,bottom:y});
   y=Math.min(y,r.top)
  }
 }
 const merged=[];
 for(const c of cells.sort((a,b)=>a.top-b.top||a.l-b.l)){
  const o=merged.find(o=>Math.abs(o.r-c.l)<=.4&&Math.abs(o.top-c.top)<=.8&&Math.abs(o.bottom-c.bottom)<=.8);
  if(o)o.r=c.r;else merged.push({...c})
 }
 const out=[];
 for(const o of merged){
  // The sides of the opening start at its top (hatching of the pieces beside it runs on up past it).
  const h=o.bottom-o.top,sides=uniq(vert.filter(v=>v.x>=o.l-.5&&v.x<=o.r+.5&&Math.abs(v.y0-o.top)<=1.5&&v.y1>=o.bottom-h*.1).map(v=>v.x));
  if(sides.length>=2&&(sides[sides.length-1]-sides[0])*scale>=400)out.push({...o,l:sides[0],r:sides[sides.length-1]});
  else out.push(o)
 }
 // Openings cut in panels drawn whole — a door in the lower part of a panel, a gate in the corner of two, a grille over
 // a joint (ГПЭС, АР-1 лист 9: grilles 1000×1400 and 800×800 over the gates): a rectangle its lines close. Two sides
 // (pieces drawn end to end as one: a side broken at the joint of the tiers), its top drawn across them (a piece of
 // it may be missing, a tenth), its bottom drawn or the foot of the wall; nothing running through its top but dimension
 // lines; empty — no joint, hatching or line across through it but dimension lines; in the wall, not a strip of a panel's
 // full height; no label of its own (the label of the panel round it may stand in it). It takes the place of the gaps
 // between panels it holds.
 const x0=Math.min(...rects.map(r=>r.l))-1,x1=Math.max(...rects.map(r=>r.r))+1,y0=Math.min(...rects.map(r=>r.top))-1;
 const pieces=vert.filter(v=>v.x>=x0&&v.x<=x1&&v.y0>=y0&&v.y1<=foot+2).sort((a,b)=>a.x-b.x||a.y0-b.y0),joined=[];
 for(const v of pieces){const o=joined.find(o=>Math.abs(o.x-v.x)<=.3&&Math.abs(o.y1-v.y0)<=.3);if(o)o.y1=Math.max(o.y1,v.y1);else joined.push({...v})}
 const vs=joined.filter(v=>(v.y1-v.y0)*scale>=300).sort((a,b)=>a.x-b.x);
 // A dimension line along a side: the nearest line its number is written along (not the side of the opening behind it).
 const dims=new Set();
 for(const b of numbers.map(textBox).filter(b=>b.angle!==0)){
  const at=joined.filter(v=>v.x>=b.x1-.5&&v.x<=b.x1+8&&b.cy>=v.y0&&b.cy<=v.y1).sort((p,q)=>p.x-q.x)[0];
  if(at)for(const v of joined)if(Math.abs(v.x-at.x)<=.3&&b.cy>=v.y0&&b.cy<=v.y1)dims.add(v)
 }
 // … or a line with the ticks of a dimension at both its ends (its number may stand off it).
 const ticked=v=>[v.y0,v.y1].every(y=>ticks.some(t=>[t.a,t.b].some(p=>Math.abs(p.x-v.x)<=.3&&p.y>=v.y0-.5&&p.y<=v.y1+.5&&Math.abs(p.y-y)<=6)));
 const sized=v=>dims.has(v)||ticked(v);
 const rows=new Map();for(const h of horiz){const k=Math.round(h.y*2);if(!rows.has(k))rows.set(k,[]);rows.get(k).push(h)}
 // The length of [a, b] the pieces cover.
 const span=(list,a,b)=>{let s=0,need=a;for(const [p,q] of list.sort((x,y)=>x[0]-y[0])){const c=Math.max(need,p),d=Math.min(b,q);if(d>c)s+=d-c;need=Math.max(need,d)}return s};
 const cover=(y,l,r,skip)=>span([-1,0,1].flatMap(d=>rows.get(Math.round(y*2)+d)||[]).filter(h=>Math.abs(h.y-y)<=.6&&h.x1>l&&h.x0<r&&!(skip&&skip(h))).map(h=>[h.x0,h.x1]),l,r)/(r-l);
 // The line under a level mark («+2,650») is its shelf, not a line of the wall; one under a number, a dimension line.
 const marks=texts.filter(t=>horizontalText(t)&&/^[+\-−±]?\d{1,2}[,.]\d{3}$/u.test(String(t.str).trim())).map(textBox);
 const noted=h=>marks.some(b=>b.y1<=h.y+.5&&b.y1>=h.y-4.5&&b.cx>=h.x0&&b.cx<=h.x1);
 // An extension line of a dimension — it runs a little past the dimension line across it (ИР-71535 АР ч.2 л.8 ряд Б:
 // «3570», «3400» from the top and the bottom of an opening ОВ 900×900, 3.5 pt past, made the panel Пс-129 beside it all
 // holes) — is not a line of the wall, unless it starts at a side of the opening (its top drawn on to the dimension: л.9
 // ряд Л, «ОВ 500 х 300» and «300»).
 const from=h=>{for(const v of vert){if(h.y<v.y0-1||h.y>v.y1+1)continue;if(h.x1-v.x>=.5&&h.x1-v.x<=6)return h.x0;if(v.x-h.x0>=.5&&v.x-h.x0<=6)return h.x1}return null};
 const plain=(l,r)=>h=>{if(noted(h)||ext.has(h))return true;const f=from(h);return f!==null&&Math.abs(f-l)>1&&Math.abs(f-r)>1};
 const slants=segments.filter(q=>Math.abs(q.a.x-q.b.x)>.3&&Math.abs(q.a.y-q.b.y)>.3);
 const slashIn=(l,r,t,b)=>t<b&&slants.some(q=>[q.a,q.b].every(p=>p.x>=l-.3&&p.x<=r+.3&&p.y>=t-.3&&p.y<=b+.3)&&Math.abs(q.a.y-q.b.y)>=(b-t)*.5);
 for(let i=0;i<vs.length;i++){
  const A=vs[i];
  for(let j=i+1;j<vs.length&&vs[j].x-A.x<=6500/scale;j++){
   const B=vs[j];if(sized(A)||sized(B))continue;
   // (narrower than 380 mm only with the mark of a hole in it — a slanted line from a corner: the holes 340×630 for the
   // roof beams over each axis В–К at +14,260 on АР ч.2 л.2 ИР-71535, on the joint of two panels)
   if(B.x-A.x<380/scale&&!(B.x-A.x>=100/scale&&slashIn(A.x,B.x,Math.max(A.y0,B.y0),Math.min(A.y1,B.y1))))continue;
   const l=A.x,r=B.x,top=Math.max(A.y0,B.y0),bottom=Math.min(A.y1,B.y1);
   // (its bottom the foot of the wall, of the lowest panel or of the panels it is cut in — a wall standing lower at one end,
   // Пс-116 of ряд Б at the gate from −0,250, the door of +1,980 at −0,080)
   const onFoot=Math.abs(bottom-foot)<=1.5||rects.some(q=>Math.min(q.r,r)-Math.max(q.l,l)>(r-l)*.3&&Math.abs(q.bottom-bottom)<=1.5&&q.top<top-1);
   if((bottom-top)*scale<300||cover(top,l,r,plain(l,r))<.9||!(onFoot||cover(bottom,l,r,plain(l,r))>=.9))continue;
   // (an extension line of a dimension under the wall drawn on through it from its top — the joint of the panels over a door
   // down to the dimension row: ИР-71535 АР ч.2 л.8 ряд Б, the door of 1000 at +1,980 between О7 and О8, the joint of Пс-121
   // and Пс-122 run on through it to «1000» — the door was put on the «580» beside it — is not a line through it)
   const extThrough=v=>Math.abs(v.y0-top)<=1.5&&v.y1>bottom+3&&ticks.some(t=>[t.a,t.b].some(p=>Math.abs(p.x-v.x)<=.5&&Math.abs(p.y-v.y1)<=6));
   const within=joined.filter(v=>v.x>l+.5&&v.x<r-.5&&v.y1>top&&v.y0<bottom&&!sized(v)&&!extThrough(v));
   // (a side running on over its top — a joint of the panels — with the top line going on past it: the line the joint
   // crosses, not a corner — the extension of the door's top to its level mark «+1,980», the panel beside it no opening)
   const passes=(v,d)=>(top-v.y0)*scale>100&&horiz.some(h=>Math.abs(h.y-top)<=.6&&h.x0<=v.x-.5*d-(d<0?3:0)&&h.x1>=v.x+(d>0?3:0)&&(d>0?h.x1>v.x+3:h.x0<v.x-3)&&
    marks.some(b=>Math.abs((b.y0+b.y1)/2-top)<=15&&(d>0?b.x0-h.x1:h.x0-b.x1)>=-8&&(d>0?b.x0-h.x1:h.x0-b.x1)<=15));
   if(passes(A,-1)||passes(B,1))continue;
   // (a joint over it may run on past its top up to 100 mm — л.8 ряд Б, ОВ 1050×1050 at +19,070)
   if(within.some(v=>v.y0<top-1&&v.y1>top+Math.max(1,100/scale)))continue;
   // Lines through it drawn in pieces (a joint of the tiers panel by panel) as much as whole ones.
   const xs=uniq(within.map(v=>v.x));
   if(xs.some(x=>span(within.filter(v=>Math.abs(v.x-x)<=.3).map(v=>[v.y0,v.y1]),top,bottom)>=(bottom-top)/2))continue;
   const aside=h=>noted(h)||dimensionLine(h,numbers),ys=uniq(horiz.filter(h=>h.y>top+1&&h.y<bottom-1&&h.x1>l&&h.x0<r&&!aside(h)).map(h=>h.y));
   if(ys.some(y=>cover(y,l,r,aside)>=.5))continue;
   const over=rects.filter(q=>Math.min(q.r,r)-Math.max(q.l,l)>1&&Math.min(q.bottom,bottom)-Math.max(q.top,top)>1);
   if(!over.length||over.some(q=>q.l<=l+1&&q.r>=r-1&&(top-q.top)*scale<100&&(q.bottom-bottom)*scale<100))continue;
   const same=q=>Math.max(Math.abs(q.l-l),Math.abs(q.r-r),Math.abs(q.top-top),Math.abs(q.bottom-bottom))*scale<100;
   // (a label in it of a panel not round it: panels, not an opening — л.5 ряд 03, the gable panels Пс-67 under the slope
   // two by two between their joints)
   const round=q=>q.l<=l+1&&q.r>=r-1&&q.top<=top+1&&q.bottom>=bottom-1;
   if(panels.some(p=>p.pt.x>l&&p.pt.x<r&&p.pt.y>top&&p.pt.y<bottom&&(same(p.rect)||!round(p.rect)))||rects.some(same))continue;
   const o={l,r,top,bottom,inner:true},held=q=>q.l>=l-1&&q.r<=r+1&&q.top>=top-1&&q.bottom<=bottom+1;
   const k=out.findIndex(q=>!held(q)&&q.l<r-1&&q.r>l+1&&q.top<bottom-1&&q.bottom>top+1);
   if(k<0){for(let n=out.length-1;n>=0;n--)if(held(out[n]))out.splice(n,1);out.push(o)}
   // (over a gap under a panel read too short — its foot on a line of the door's leaf, Пс-122 at 1780 over the door of
   // +1,980 —: the closed rectangle drawn)
   else if(r-l<out[k].r-out[k].l||!out[k].inner&&o.l<out[k].l-1)out[k]=o;
   break
  }
 }
 // A gate in a niche drawn in two steps (ИР-71535 АР ч.2 л.14 ряд 010, ворота В-2, В-3 in В–Г, Д–Е, И–К, М–Н): a lower
 // rectangle 5000×2100 from the foot — the gate between two wheel bumpers «Колесоотбойники — сэндвич-панель» of the
 // facade, up to +2,020 —, over it the gate 4030 wide up to +5,490 or +4,120 (a strip and a window over that one, lines
 // right across it). The gate: between the sides of the upper part, from the foot to the lowest line across it; a
 // window between the upper lines across; the bumpers: what is left of the lower rectangle beside the gate. The panels
 // round it take their holes (holesOf); what the columns read as openings there gives way.
 const bumps=[];
 {const runs=[];for(const v of vert.slice().sort((p,q)=>p.x-q.x||p.y0-q.y0)){const o=runs.find(o=>Math.abs(o.x-v.x)<=1&&v.y0<=o.y1+.5&&v.y1>=o.y0-.5);if(o){o.y0=Math.min(o.y0,v.y0);o.y1=Math.max(o.y1,v.y1)}else runs.push({...v})}
  const hcov=(y,l,r)=>{const list=horiz.filter(h=>Math.abs(h.y-y)<=.6&&h.x1>l&&h.x0<r).map(h=>[h.x0,h.x1]).sort((p,q)=>p[0]-q[0]);let t=0,need=l;for(const [p,q] of list){const c=Math.max(need,p),d=Math.min(r,q);if(d>c)t+=d-c;need=Math.max(need,d)}return t/(r-l)};
  const X0=Math.min(...rects.map(r=>r.l))-1,X1=Math.max(...rects.map(r=>r.r))+1;
  const lows=vert.filter(v=>v.x>=X0&&v.x<=X1&&Math.abs(v.y1-foot)<=1.5&&(foot-v.y0)*scale>=1500&&(foot-v.y0)*scale<=3000);
  const shelf=texts.filter(t=>horizontalText(t)&&/^[+\-−±]?\d{1,2}[,.]\d{3}$/u.test(String(t.str).trim())).map(textBox);
  const plainLine=h=>!dimensionLine(h,numbers)&&!shelf.some(q=>q.y1<=h.y+.5&&q.y1>=h.y-4.5&&q.cx>=h.x0-2&&q.cx<=h.x1+2);
  const done=[];
  for(const A of lows)for(const B of lows){
   if(B.x-A.x<3000/scale||B.x-A.x>7000/scale||Math.abs(A.y0-B.y0)>1.5||done.some(d=>A.x<d.R-1&&B.x>d.L+1))continue;
   const low=(A.y0+B.y0)/2,L=A.x,R=B.x;
   const up=runs.filter(v=>v.x>L+50/scale&&v.x<R-50/scale&&v.y1>=low-1.5&&v.y0<low-1000/scale);
   // (its top: the foot of the panels over it — a side may run on up as a joint of the panels, Пс-37 at Г)
   const topOf=(a,b)=>{const over=rects.filter(r=>Math.min(r.r,b.x)-Math.max(r.l,a.x)>100/scale&&r.bottom<=low-1);return over.length?Math.max(...over.map(r=>r.bottom)):null};
   let pair=null;
   for(const a of up)for(const b of up){if(b.x-a.x<2500/scale||pair&&b.x-a.x<=pair.b.x-pair.a.x)continue;const top=topOf(a,b);if(top==null)continue;
    if(a.y0<=top+1.5&&b.y0<=top+1.5&&(low-top)*scale>=1000&&hcov(top,a.x,b.x)>=.9)pair={a,b,top}}
   if(!pair)continue;
   const {a,b,top}=pair;
   const lines=uniq(horiz.filter(h=>h.y>top+1&&h.y<low-1&&h.x1>a.x&&h.x0<b.x&&plainLine(h)).map(h=>h.y)).filter(y=>hcov(y,a.x,b.x)>=.9).sort((p,q)=>p-q);
   const gTop=lines.length?lines[lines.length-1]:top;
   // (the gate's sides below the lines across: their own pieces there — a jog of 1 pt, л.14 at И–К)
   const sideAt=(run,y)=>{const own=vert.filter(v=>Math.abs(v.x-run.x)<=1&&v.y0<=y+1&&v.y1>=Math.min(low,y+2)).sort((p,q)=>Math.abs(p.y0-y)-Math.abs(q.y0-y))[0];return own?own.x:run.x};
   const ga=sideAt(a,gTop),gb=sideAt(b,gTop);
   // (the bumpers' tops drawn: the lower rectangle is the gate's niche, not a pair of joints)
   if([[L,ga],[gb,R]].some(([p,q])=>(q-p)*scale>=100&&hcov(low,p,q)<.8))continue;
   done.push({L,R});
   for(let k=out.length-1;k>=0;k--){const o=out[k];if(o.l<R-1&&o.r>L+1&&o.top<foot-1&&o.bottom>top+1)out.splice(k,1)}
   out.push({l:ga,r:gb,top:gTop,bottom:foot,step:true});
   if(lines.length>=2)out.push({l:a.x,r:b.x,top,bottom:lines[lines.length-2],inner:true,step:true});
   else if(lines.length===1&&(gTop-top)*scale>=300)out.push({l:a.x,r:b.x,top,bottom:gTop,inner:true,step:true});
   for(const [p,q] of [[L,ga],[gb,R]])if((q-p)*scale>=100)bumps.push({l:p,r:q,top:low,bottom:foot});
  }}
 const res=out.map(o=>{const a=u(o.l),b=u(o.r);return{u0:Math.min(a,b),u1:Math.max(a,b),z0:z(o.bottom),z1:z(o.top),base:Math.abs(o.bottom-foot)<=1.5,...(o.inner?{inner:true}:{}),...(o.step?{step:true}:{}),at:{l:o.l,r:o.r,top:o.top,bottom:o.bottom}}}).sort((p,q)=>p.u0-q.u0||p.z0-q.z0);
 res.bumpers=bumps.map(o=>{const a=u(o.l),b=u(o.r);return{u0:Math.min(a,b),u1:Math.max(a,b),z0:z(o.bottom),z1:z(o.top),at:{l:o.l,r:o.r,top:o.top,bottom:o.bottom}}});
 return res
}
// A lower corner of a panel cut off, drawn by the foot of a niche or a passage beside it — ИР-71535 АР ч.2 л.8, л.9, the gate
// В-1: its niche is 480 wider each side up to +2,020 («480», «245» under Пс-141), and Пс-115 of ряд Л at О8 has 730×2100 off
// at the passage: a line down to the foot inside the panel, a line across from its top to the side of the panel (or to
// the edge of the opening the panel is cut by). [u0, u1, height over the foot] in the panel from its u0, mm: a candidate —
// the plan takes it when the area of the panel's specification says so (arScheme).
function footCut(p,openings,vert,horiz,scale,numbers,at_){
 const r=p.rect;if(!r||r.r-r.l<1)return null;const foot=r.bottom,mm=(p.u1-p.u0)/(r.r-r.l),flip=at_(r.l)>at_(r.r);
 // (the sides of the panel free at its foot: its own, or of the opening it is cut by)
 const own=openings.filter(o=>o.base&&o.z0<=p.z0+30&&o.z1>p.z0+3500);
 const X=v=>flip?r.r-(v-p.u0)/mm:r.l+(v-p.u0)/mm;
 let l=r.l,rr=r.r;for(const o of own){const a=Math.min(X(o.u0),X(o.u1)),b=Math.max(X(o.u0),X(o.u1));if(a<=l+1&&b>l+1&&b<rr-1)l=b;if(b>=rr-1&&a<rr-1&&a>l+1)rr=a}
 let best=null;
 for(const v of vert){if(v.x<l+80/scale||v.x>rr-80/scale||Math.abs(v.y1-foot)>1.5)continue;const h=(foot-v.y0)*scale;if(h<1000||h>3500||(foot-r.top)*scale<h+500)continue;
  for(const d of [-1,1]){const a=d<0?l:v.x,b=d<0?v.x:rr,list=horiz.filter(q=>Math.abs(q.y-v.y0)<=.8&&q.x1>a&&q.x0<b&&!dimensionLine(q,numbers)).map(q=>[Math.max(a,q.x0),Math.min(b,q.x1)]).sort((p,q)=>p[0]-q[0]);
   let t=0,need=a;for(const [c,e] of list){if(e>need){t+=e-Math.max(need,c);need=e}}if(t<(b-a)*.9)continue;
   const e0=d<0?r.l:v.x,e1=d<0?v.x:r.r,u=x=>flip?(r.r-x)*mm:(x-r.l)*mm,c=[u(e0),u(e1)].sort((p,q)=>p-q).map(Math.round);
   if(!best||h>best[2])best=[...c,Math.round(h)]}}
 return best
}
// The note of an opening with its leader to it — «Отверстие ОВ 1050 х 1050(h).» and «отм .низа +19,070» under it (ИР-71535
// АР ч.2 л.8 ряд Б: drawn with its bottom at +17,300 beside the two «ОВ 900 х 900» at +17,300) —: an opening of the note's
// size goes to the level the note writes; the level it was drawn at is kept for the warning. A level mark at its bottom
// on the view (л.9 ряд Л: «+4,800» and «4880» at «ОВ 500 х 300», the note «+3,400») — the view stays, the note is kept.
const OPENING_NOTE=/Отверсти[еяй]\s+[А-ЯA-Z]{0,3}\s*(\d{2,5})\s*[хxХX×]\s*(\d{2,5})/u,LOW=/низа\s*([+\-−±]?\d{1,2}[,.]\d{3})/u;
// (an opening smaller than the search of rectangles takes — «ОВ 300 х 300(h). отм .низа +3,600» by «ОВ 650 х 550» on
// ряд 08 Б–А of АР ч.2 л.16, two «ОВ 250 х 250» at +6,100 on ряд 9 К–Л, «ОВ 300 х 300» at axis А of АР ч.2 л.4 ИР-71535;
// inspector 16.11.2026 «а почему не все читает? допиши» —: its note's leader ends at a corner or on a side of a small
// box of the note's size; the box is the opening, at the note's level)
function boxAt(q,w,h,segments){
 const at=p=>segments.filter(s=>Math.hypot(s.a.x-p.x,s.a.y-p.y)<=1.5||Math.hypot(s.b.x-p.x,s.b.y-p.y)<=1.5).map(s=>Math.hypot(s.a.x-p.x,s.a.y-p.y)<=1.5?{p:s.a,q:s.b}:{p:s.b,q:s.a});
 const fit=(v,want)=>Math.abs(v-want)<=Math.max(1.5,want*.25);
 const corner=p=>{const e=at(p),H=e.find(o=>Math.abs(o.q.y-o.p.y)<=.5&&(fit(Math.abs(o.q.x-o.p.x),w)||fit(Math.abs(o.q.x-o.p.x),h))),V=e.find(o=>Math.abs(o.q.x-o.p.x)<=.5&&(fit(Math.abs(o.q.y-o.p.y),h)||fit(Math.abs(o.q.y-o.p.y),w)));
  return H&&V?{l:Math.min(p.x,H.q.x),r:Math.max(p.x,H.q.x),top:Math.min(p.y,V.q.y),bottom:Math.max(p.y,V.q.y)}:null};
 let box=corner(q);if(box)return box;
 // on a side: the side through the point, the box from an end of it
 for(const s of segments){
  const vert=Math.abs(s.a.x-s.b.x)<=.5,horz=Math.abs(s.a.y-s.b.y)<=.5;if(!vert&&!horz)continue;
  const on=vert?Math.abs(s.a.x-q.x)<=.6&&q.y>=Math.min(s.a.y,s.b.y)-.5&&q.y<=Math.max(s.a.y,s.b.y)+.5:Math.abs(s.a.y-q.y)<=.6&&q.x>=Math.min(s.a.x,s.b.x)-.5&&q.x<=Math.max(s.a.x,s.b.x)+.5;
  if(!on)continue;const len=Math.hypot(s.a.x-s.b.x,s.a.y-s.b.y);if(!fit(len,vert?h:w)&&!fit(len,vert?w:h))continue;
  for(const e of [s.a,s.b]){box=corner(e);if(box)return box}
 }
 return null
}
function noteLevels(openings,texts,segments,draw){
 const notes=texts.filter(t=>horizontalText(t)&&OPENING_NOTE.test(String(t.str))).map(t=>{
  const m=OPENING_NOTE.exec(String(t.str)),b=textBox(t);let low=LOW.exec(String(t.str));
  if(!low){const u=texts.filter(q=>q!==t&&horizontalText(q)&&LOW.test(String(q.str))).map(q=>({q,b:textBox(q)})).filter(o=>o.b.y0>=b.y1-2&&o.b.y0-b.y1<=18&&o.b.x1>=b.x0&&o.b.x0<=b.x1+30).sort((p,q)=>p.b.y0-q.b.y0)[0];if(u)low=LOW.exec(String(u.q.str))}
  const lv=low?levelOf(low[1]):null;return{w:Number(m[1]),h:Number(m[2]),lv,b}}).filter(n=>n.lv!==null);
 if(!notes.length)return openings;
 const marks=texts.filter(t=>horizontalText(t)&&levelOf(String(t.str).trim())!==null).map(t=>({mm:levelOf(String(t.str).trim()),b:textBox(t)}));
 const marked=o=>marks.some(m=>Math.abs(m.mm-o.z0)<=30&&m.b.x1>=o.at.l-60&&m.b.x0<=o.at.r+60&&Math.abs(m.b.y1-o.at.bottom)<=12);
 const on=(o,p)=>p.x>=o.at.l-2&&p.x<=o.at.r+2&&p.y>=o.at.top-2&&p.y<=o.at.bottom+2;
 for(const n of notes){
  // (the shelf runs on past the note up to 20 pt: «ОВ 250 х 250» of ряд 9, АР ч.2 л.16, its leader from 16 pt past)
  const near=p=>p.x>=n.b.x0-20&&p.x<=n.b.x1+20&&p.y>=n.b.y0-3&&p.y<=n.b.y1+8;
  for(const s of segments){
   const [p,q]=near(s.a)?[s.a,s.b]:near(s.b)?[s.b,s.a]:[null,null];if(!p||Math.hypot(q.x-p.x,q.y-p.y)<20)continue;
   let o=openings.find(o=>o.at&&on(o,q));
   if(!o&&draw&&draw.inView(q)){
    const bx=boxAt(q,n.w/draw.scale,n.h/draw.scale,segments);
    if(bx){const a=draw.u(bx.l),b=draw.u(bx.r);o={u0:Math.min(a,b),u1:Math.max(a,b),z0:draw.z(bx.bottom),z1:draw.z(bx.top),base:false,inner:true,by_note:true,at:bx};
     if(!openings.some(p=>p.at&&Math.abs(p.at.l-bx.l)<1&&Math.abs(p.at.top-bx.top)<1))openings.push(o);else o=null}
   }
   if(!o||Math.abs(o.u1-o.u0-n.w)>60||Math.abs(o.z1-o.z0-n.h)>60)continue;
   if(Math.abs(o.z0-n.lv)>30){if(marked(o))o.note_z0=n.lv;else{const h=o.z1-o.z0;o.drawn_z0=o.z0;o.z0=n.lv;o.z1=n.lv+h}}
   // (measured within 30 mm of the note: the note's figures — its bottom and its height —, not the drawing read off by a
   //  few mm: АР ч.2 л.8 ОВ 250×250 «отм. низа +2,600», marks +2,600 / +2,850 beside it, read 2595…2845)
   else if(o.z0!==n.lv&&Math.abs(o.z1-o.z0-n.h)<=30){o.z0=n.lv;o.z1=n.lv+n.h}
   o.noted=true;break
  }
 }
 return openings
}
// Openings inside a panel drawn whole are holes of that panel (along it from its start, and up).
function holesOf(panels,openings){
 for(const p of panels){
  const holes=openings.filter(o=>o.u0>=p.u0-20&&o.u1<=p.u1+20&&o.z0>=p.z0-20&&o.z1<=p.z1+20&&o.u1-o.u0<p.u1-p.u0-20||(o.inner||o.step)&&o.u0<p.u1-20&&o.u1>p.u0+20&&o.z0<p.z1-20&&o.z1>p.z0+20)
   .map(o=>[Math.max(0,o.u0-p.u0),Math.min(p.u1-p.u0,o.u1-p.u0),Math.max(p.z0,o.z0),Math.min(p.z1,o.z1)]);
  if(holes.length)p.holes=holes
 }
 return panels
}
// Views of panels: every row of bubbles with panel labels over it.
function panelViews({segments=[],texts=[],paint=[]}={},spec=[]){
 // The colour laid inside a rectangle of the sheet (the most of its cells), if any.
 const cells=new Map();for(const c of paint){const k=Math.floor(c.x/30)+","+Math.floor(c.y/30);if(!cells.has(k))cells.set(k,[]);cells.get(k).push(c)}
 const colourOf=rc=>{const n=new Map();for(let x=Math.floor(rc.l/30);x<=Math.floor(rc.r/30);x++)for(let y=Math.floor(rc.top/30);y<=Math.floor(rc.bottom/30);y++)for(const c of cells.get(x+","+y)||[])if(c.x>rc.l&&c.x+3<rc.r&&c.y>rc.top&&c.y+3<rc.bottom)n.set(c.c,(n.get(c.c)||0)+1);
  const b=[...n].sort((a,q)=>q[1]-a[1])[0];return b&&b[1]>=4?b[0]:""};
 // Positions of the tables are not labels of panels.
 const rowsOf=new Set(spec.map(p=>p.at));
 // Labels of panels: «ПН-30» (наружная), «ПС», «ПК», «ПП», «ПВ», «ПШ», or the positions of the panel table of the
 // sheet («ПД-3» is a sill board, not a panel).
 const kinds=new Set(spec.map(p=>p.kind));
 let labels=texts.filter(t=>{const m=horizontalText(t)&&POS.exec(String(t.str).trim());return m&&(/^П[НСКПВШ]$/u.test(m[1])||kinds.has(m[1]))&&!rowsOf.has(t)});
 // Tables with sketches: labels «Пс-1», «Пс-7.1» as the positions are written; the roof's («Пк-6») are on its own plans.
 // (a sheet of a layout without its table — the table is on the next sheet: the same labels)
 if(spec.some(p=>p.sketch)||!labels.length){const wall=new Set(spec.filter(p=>p.sketch&&!p.roof).map(p=>p.pos)),roof=new Set(spec.filter(p=>p.roof).map(p=>p.pos));
  const mixed=texts.filter(t=>{const s=String(t.str).trim(),m=horizontalText(t)&&SKETCH_POS.exec(s);return m&&!rowsOf.has(t)&&!roof.has(s)&&(wall.has(s)||/^П[НС]$/u.test(m[1].toUpperCase()))});
  // Labels on leaders («Пс -106» on a shelf under the axes of «по ряду 08, в осях Б-А», its line going up to a cut piece
  // of a panel past axis А; «Пс -84», «Пс -102.1» beside their views — ИР-71535 АР ч.2 л.6): the label at the end of its
  // leader, as if written there.
  if(spec.some(p=>p.sketch)||mixed.length>=4)labels=[...mixed,...leaderLabels(texts,segments,s=>!roof.has(s)&&(wall.has(s)||/^П[НС]-/u.test(s.replace(/^Пс/u,"ПС"))),mixed)]}
 // A layout by columns: its labels, upright or turned, as the positions of its table.
 if(spec.some(p=>p.layout)){
  // A position read whole on the facades at least twice whose row the OCR of the table lost («С704», «Р380»): its length
  // from its number, the width, thickness and RAL of the rows of its letter.
  const read=new Map();for(const t of texts){if(rowsOf.has(t))continue;const s=latin(t.str),m=/^([А-ЯЁ])(\d{2,3})$/u.exec(s);if(m&&!spec.some(p=>p.pos===s))read.set(s,(read.get(s)||0)+1)}
  for(const [pos,n] of read){const kin=spec.filter(p=>p.layout&&p.kind===pos[0]);
   // (not a cut-off label of a position of the table — «Р21» of «Р212», «Р214»)
   // (nor a misread one: «Р218» among «Р219» — a position of its letter one off)
   if(n<2||!kin.length||Number(pos.slice(1))<50||spec.some(p=>p.pos!==pos&&p.pos.startsWith(pos))||kin.some(p=>Math.abs(Number(p.pos.slice(1))-Number(pos.slice(1)))===1))continue;
   const mode=k=>{const c=new Map();for(const p of kin)c.set(p[k],(c.get(p[k])||0)+1);return[...c].sort((a,b)=>b[1]-a[1])[0][0]};
   spec.push({pos,kind:pos[0],length_mm:Number(pos.slice(1))*10,width_mm:mode("width_mm"),thickness_mm:mode("thickness_mm"),ral:mode("ral"),
    ...(mode("ral_inside")?{ral_inside:mode("ral_inside")}:{}),count:null,name:kin[0].name,table:"",layout:true,fromFacade:true})}
  const byPos=new Map(),byDigits=new Map();for(const p of spec.filter(q=>q.layout)){byPos.set(p.pos,p);const d=p.pos.replace(/^\D+/u,"");if(!byDigits.has(d))byDigits.set(d,[]);if(!byDigits.get(d).includes(p.pos))byDigits.get(d).push(p.pos)}
  const found=[];for(const t of texts){if(rowsOf.has(t)||horizontalText(t)&&rowOf(texts,t,620).length>=4)continue;const c=layoutLabel(t.str,byPos,byDigits,!horizontalText(t));if(c)found.push({t,c})}
  const band=f=>Math.round(textBox(f.t).cy/6);
  labels=found.map(f=>{let pos=f.c[0];
   if(f.c.length>1){const votes=new Map();for(const o of found)if(o.c.length===1&&f.c.includes(o.c[0])&&Math.abs(textBox(o.t).cy-textBox(f.t).cy)<6&&Math.abs(textBox(o.t).cx-textBox(f.t).cx)<900)votes.set(o.c[0],(votes.get(o.c[0])||0)+1);
    pos=[...votes].sort((a,b)=>b[1]-a[1])[0]?.[0]||pos}
   return{...f.t,str:pos,...(f.c.length>1?{cands:f.c}:{})}});void band
 }
 const sizes=new Map();for(const p of spec){if(!sizes.has(p.pos))sizes.set(p.pos,[]);sizes.get(p.pos).push(p)}
 if(labels.length<4)return[];
 const sketch=labels.some(t=>SKETCH_POS.test(String(t.str).trim())&&!POS.test(String(t.str).trim()));
 const rows=sketch?viewRows(texts,segments):axisRows(texts,segments);if(!rows.length)return[];
 const owner=ownerOf(rows);
 const vert=[],horiz=[],slopes=[],ticks=[],steep=[];
 for(const s of segments){
  const dx=Math.abs(s.a.x-s.b.x),dy=Math.abs(s.a.y-s.b.y);
  // The ticks of dimensions: short strokes at 45°.
  if(dx>.3&&dy>.3&&dy/dx>.5&&dy/dx<2&&Math.hypot(dx,dy)>.8&&Math.hypot(dx,dy)<6)ticks.push(s);
  if(dx<=.3&&dy>=4)vert.push({x:(s.a.x+s.b.x)/2,y0:Math.min(s.a.y,s.b.y),y1:Math.max(s.a.y,s.b.y)});
  else if(dy<=.3&&dx>=3)horiz.push({y:(s.a.y+s.b.y)/2,x0:Math.min(s.a.x,s.b.x),x1:Math.max(s.a.x,s.b.x)});
  else if(dx>=3&&dy/dx<.35){const [p,q]=s.a.x<s.b.x?[s.a,s.b]:[s.b,s.a];slopes.push({x0:p.x,x1:q.x,ya:p.y,yb:q.y})}
  // (steeper: the edge of a notch cut in panels — ИР-71535 АР ч.2 л.2 ряд 08 Пс-7/Пс-7.1, a «V» of 1120 between them)
  else if(dx>=3&&dy/dx<=3)steep.push(s);
 }
 slopes.steep=steep;
 const numbers=texts.filter(t=>/^\d{2,5}$/.test(String(t.str).trim()));
 const runs=sketch?columnRuns(vert):[],joins=sketch?levelRuns(horiz,vert):[];
 // (strokes neither upright nor level: the hatching of a section)
 const diag=sketch?segments.filter(q=>Math.abs(q.a.x-q.b.x)>.3&&Math.abs(q.a.y-q.b.y)>.3):[];
 // (an extension line of a dimension — from an opening to its dimension line, overshooting it by a few pt, a tick where
 // they cross — across a column whose joints run on through it: not the end of its panel; ИР-71535 АР ч.2 л.8, ряд Б: the
 // lines of ОВ 900×900 at +17,300 and +18,195 to the chain «3400 · 3570» ended the two panels Пс-127 right of it at
 // +17,300 and nothing stood over them up to +21,745 — the table of their sizes is on л.10, so the length of the position
 // did not take them on) — columnAround
 // (its tick as long as the size of the numbers wants it: 10 pt at «3400» of л.8)
 const marks=segments.filter(q=>{const dx=Math.abs(q.a.x-q.b.x),dy=Math.abs(q.a.y-q.b.y),l=Math.hypot(dx,dy);return dx>.3&&dy>.3&&dy/dx>.5&&dy/dx<2&&l>.8&&l<14});
 // (from a corner of the opening: its other end 0,3…3 pt off the end of a side no longer than an opening is high —
 // 100 pt, 3,5 m at 1:100 —, the edge of the opening at that height running from it the other way; a line of a tier
 // starts at the end of the wall)
 const extension=new Set();extension.marks=marks;
 for(const h of horiz)for(const end of [h.x1,h.x0]){const sg=end===h.x1?1:-1,start=sg>0?h.x0:h.x1;
  const v=vert.find(q=>h.y>=q.y0-1&&h.y<=q.y1+1&&(end-q.x)*sg>=.5&&(end-q.x)*sg<=6);
  if(!v||!marks.some(t=>Math.abs((t.a.x+t.b.x)/2-v.x)<=1.5&&Math.abs((t.a.y+t.b.y)/2-h.y)<=1.5))continue;
  // (or, a short line — up to 100 pt, from an opening to its dimension line beside it —, starting up to 1 pt inside that side:
  //  л.6 ряд К, the line of ОВ 450×350 at +6,400 from 0,6 pt left of the opening's edge to «350» — the first Пс-78 right of
  //  it ended there, 6480 instead of 7820, nothing over it up to the slope —, to the short dimension line of that opening;
  //  not a line to the long chain along the wall, which is the joint of tiers there too: л.9 ряд Л +11,520 by the ribbon window)
  if(vert.some(q=>(start-q.x)*sg>=(h.x1-h.x0<=100&&v.y1-v.y0<=100?-1:.3)&&(start-q.x)*sg<=3&&q.y1-q.y0<=100&&(Math.abs(q.y0-h.y)<=.6||Math.abs(q.y1-h.y)<=.6)&&
   horiz.some(e=>e!==h&&Math.abs(e.y-h.y)<=.6&&(sg>0?Math.abs(e.x1-q.x)<=.6&&e.x0<q.x-1:Math.abs(e.x0-q.x)<=.6&&e.x1>q.x+1)))){extension.add(h);break}
  // (or, short, starting inside a small opening on its edge — over the bottom of ОВ 250×250, л.8 ряд Б у О8, from 1,8 pt in
  //  to «2680»: Пс-116 ended at +2,595 there, a hole over it up to +11,515)
  const side=x=>vert.some(q=>Math.abs(q.x-x)<=.6&&q.y1-q.y0<=100&&(Math.abs(q.y0-h.y)<=.6||Math.abs(q.y1-h.y)<=.6));
  if(h.x1-h.x0<=100&&v.y1-v.y0<=100&&horiz.some(e=>e!==h&&Math.abs(e.y-h.y)<=.6&&e.x1-e.x0<=40&&start>=e.x0-.5&&start<=e.x1+.5&&(end-(sg>0?e.x1:e.x0))*sg>5&&side(e.x0)&&side(e.x1))){extension.add(h);break}}
 // (the shelf of a level mark «+3,600» or of a note «См. п.п. 12» over the panels — a short line with its text sitting on
 // it — is no joint across a column: ИР-71535 АР ч.2 л.4 ряд 010, Пс-44 and Пс-42 by ОВ 300×300 took the shelves of
 // «+3,600» and of the note for joints, lost the top cut under the slope +4,535 → +5,105, the cut stepped — the engineer,
 // 16.11.2026: «линия обреза четкая по чертежу, а у тебя кусками»)
 const shelfTexts=texts.filter(q=>horizontalText(q)&&!/^П[скр]\s*-?\s*\d/u.test(String(q.str).trim())&&(/^[+\-−±]?\d{1,2}[,.]\d{3}$/u.test(String(q.str).trim())||/[А-ЯЁа-яё]{2}/u.test(String(q.str)))).map(q=>({q,b:textBox(q)}));
 for(const h of horiz)if(shelfTexts.some(({b:q})=>q.y1<=h.y+.5&&q.y1>=h.y-4.5&&q.cx>=h.x0-2&&q.cx<=h.x1+2&&(h.x1-h.x0)<=(q.x1-q.x0)+40))extension.add(h);
 // the leading line of a level mark — from the object to the mark's tip, its end over the mark's shelf a few pt below or
 // above (ИР-71535 АР ч.2 л.14 ряд 010: the bottom of the opening ОВ 300×300 led to «+3,600» cut Пс-42 flat at 3600)
 const levelShelves=horiz.filter(h=>extension.has(h)&&shelfTexts.some(({q,b})=>/^[+\-−±]?\d{1,2}[,.]\d{3}$/u.test(String(q.str).trim())&&Math.abs(b.y1-h.y)<=4.5&&b.cx>=h.x0-2&&b.cx<=h.x1+2));
 for(const h of horiz)if(!extension.has(h)&&h.x1-h.x0<=60&&levelShelves.some(s=>{const d=Math.abs(s.y-h.y);return d>=2&&d<=16&&[h.x0,h.x1].some(x=>x>=s.x0-1&&x<=s.x1+1)}))extension.add(h);
 const views=[],found=[];
 for(const row of rows){
  if(row.lone)continue;
  const own=labels.filter(t=>{const b=textBox(t);return owner(b.cx,b.cy)===row});
  // (a layout by sketches: a view of a piece of a wall titled of its own may hold two panels — ИР-71535 АР ч.2 л.5 «по
  // ряду К, в осях 03-04», Пс-112 ×2)
  if(own.length<4&&!(sketch&&own.length&&viewTitle(texts,row,Math.min(...own.map(t=>textBox(t).y0)))))continue;
  const region=texts.filter(t=>{const b=textBox(t);return owner(b.cx,b.cy)===row});
  // (a number with a point and no sign is an area or a sum read by OCR — «37х1190= 44.030» —, not a level mark)
  const levels=region.filter(t=>horizontalText(t)&&!/^\d{1,2}\.\d{3}$/.test(String(t.str).trim())).map(t=>({mm:levelOf(t.str),y:t.y,x:t.x,w:t.width||0,s:t.size||0})).filter(l=>l.mm!==null);
  // (a layout by sketches pairs its marks — «+2,020» over the shelf and «+2,000» under it, pointing up —: each at the
  // point of its own arrow)
  if(sketch)stemLevels(levels,horiz,vert);else{const offset=levelOffset(levels,horiz);levels.forEach(l=>{l.y+=offset})}
  found.push({row,own,region,levels,f:fit(levels)})
 }
 // A level mark the view that took it does not agree with (off its scale by more than 200 mm), within reach of another
 // view whose marks it fits at that scale: that view's (ИР-71535 АР ч.2 л.5: «+4,020», «+2,120» left of «по ряду 03, в
 // осях К-Л», their shelves running on to its wall, 140 pt right of the bubbles of «по фасаду 3-1» and nearer under them).
 if(sketch)for(const v of found){if(!v.f)continue;let moved=false;
  for(const l of v.levels.slice()){if(Math.abs(v.f.a+v.f.b*l.y-l.mm)<=200)continue;
   for(const w of found){if(w===v||!(w.row.y>l.y&&w.row.y-l.y<1300&&l.x>=w.row.x0-260&&l.x<=w.row.x1+260))continue;
    const g=fit([...w.levels,l]);if(!g||g.residual>80||Math.abs(g.b-v.f.b)>Math.abs(v.f.b)*.05||Math.abs(g.a+g.b*l.y-l.mm)>60)continue;
    v.levels.splice(v.levels.indexOf(l),1);w.levels.push(l);w.f=g;moved=true;break}}
  if(moved)v.f=fit(v.levels)||v.f}
 // Marks of openings drawn under their line («+7,450» under the head of a window) can make two scales agree as well:
 // the scale of the other views of the sheet decides (a facade is drawn at one scale both ways).
 const sure=found.filter(v=>v.f).map(v=>v.f.b).sort((x,y)=>x-y);
 // (a layout by sketches draws all its views at one scale: a mark written wrong — «+15,205» over a wall the dimension
 // gives 8820 high, ИР-71535 АР ч.2 л.6, ряд 08 в осях Н-Л — does not set a scale of its own)
 if(sketch&&sure.length>=3){const m=sure[sure.length>>1];
  for(const v of found)if(v.f&&Math.abs(v.f.b-m)>Math.abs(m)*.1){
   // (at that scale, the height most marks agree on)
   const as=v.levels.map(l=>l.mm-m*l.y);let best=null;for(const a of as){const n=as.filter(x=>Math.abs(x-a)<=60).length;if(!best||n>best.n)best={a,n}}
   if(best&&best.n>=2)v.f={a:best.a,b:m}}}
 for(const v of found){
  const {row,own,region,levels}=v,f=v.f||(sure.length?fit(levels,sure[sure.length>>1]):null);if(!f)continue;
  const scale=Math.abs(f.b);
  // (and on the axis line that leaves the ring upwards, when there is one within 1,5 pt of its centre)
  const axisAt=t=>{const c=t.x+(t.width||0)/2,R=t.ring;if(!R||Math.abs(R.x-c)>(R.r||6))return c;
   const top=R.y-(R.r||6),ln=segments.filter(q=>Math.abs(q.a.x-q.b.x)<=.2&&Math.abs(q.a.x-R.x)<=1.5&&Math.min(q.a.y,q.b.y)<top-2&&Math.max(q.a.y,q.b.y)>=top-40).sort((p,q)=>Math.abs(p.a.x-R.x)-Math.abs(q.a.x-R.x))[0];
   return ln?ln.a.x:R.x};
  // (the axis at the centre of its ring, not of its letter — the width of a glyph is a guess: ИР-71535 АР ч.2 л.14 ряд 010,
  // «Н» 1,4 pt off its line, the panels at Н at 6050 instead of 6000)
  let bubbles=row.items.map(t=>({name:String(t.str).trim().toUpperCase(),pt:axisAt(t),ring:t.ring})).sort((a,b)=>a.pt-b.pt);
  if(new Set(bubbles.map(b=>b.name)).size!==bubbles.length||new Set(bubbles.map(b=>numbered(b.name))).size!==1)continue;
  // Two bubbles joined by an arrow, «03 → 04» (ИР-71535 АР ч.2 л.5, «по ряду К, в осях 03-04»): the one it starts from
  // is the axis the panels are measured from, the other only the way along the wall — drawn beside it, not at its place.
  const arrow=bubbles.length===2&&bubbles.every(b=>b.ring)?arrowWay(bubbles,segments):null;
  if(arrow)bubbles=[arrow.from];
  const dims=region.filter(t=>/^\d{3,5}$/.test(String(t.str).trim())).map(t=>Number(t.str));
  // Along the wall the scale of the dimensions between the bubbles: a facade drawn lower than its length (ГПЭС
  // «Раскладка сэндвич-панелей», ряд Ж: heights at 1:31.8, lengths at 1:35.3) is read at each scale its own way.
  const hs=(()=>{if(sameScale(bubbles,dims,scale))return scale;let best=null;
   for(let i=1;i<bubbles.length;i++)for(const d of dims){const s=d/(bubbles[i].pt-bubbles[i-1].pt);if(!(s>0))continue;
    let n=0;for(let j=1;j<bubbles.length;j++){const raw=(bubbles[j].pt-bubbles[j-1].pt)*s;if(dims.some(q=>Math.abs(q-raw)<=raw*.01))n++}
    if(!best||n>best.n)best={s,n}}
   // (not another scale altogether: dimensions of the panels, «1000 1000», fit any two bubbles at a sixth of it)
   return best&&best.n>=Math.max(2,(bubbles.length-1)/2)&&best.s>scale/1.5&&best.s<scale*1.5?best.s:scale})();
  const left=along(bubbles,dims,hs),total=left[left.length-1];
  const reversed=arrow?arrow.reversed:axisRank(bubbles[0].name)>axisRank(bubbles[bubbles.length-1].name);
  const canon=m=>arrow?(reversed?-m:m):reversed?total-m:m;
  const u=xpt=>{let k=0;for(let i=1;i<bubbles.length;i++)if(Math.abs(bubbles[i].pt-xpt)<Math.abs(bubbles[k].pt-xpt))k=i;return Math.round(canon(left[k]+(xpt-bubbles[k].pt)*hs)/5)*5};
  const z=ypt=>Math.round((f.a+f.b*ypt)/5)*5;
  const win=3000/scale,panels=[];
  // (labels in the panels first, then those on leaders: a piece is checked against the panels of its view — its floor,
  // a panel already labelled there, the length of its position)
  for(const t of [...own.filter(t=>!t.leader),...own.filter(t=>t.leader)]){
   // A rectangle of the size the specification gives the position (either way round: a panel may lie), ±40 mm.
   const kinds=sizes.get(String(t.str).trim()),sized=kinds?rc=>{const w=(rc.r-rc.l)*hs,h=(rc.bottom-rc.top)*scale;
    return kinds.some(q=>Math.abs(q.width_mm-w)<=40&&Math.abs(q.length_mm-h)<=40||Math.abs(q.length_mm-w)<=40&&Math.abs(q.width_mm-h)<=40)}:null;
   // Of the size first: drawn round it, by its sides, by its joints and the lines across it; then the nearest outline.
   // (a label on a leader: its point, not the text's height round it — the dot sits on the piece 2–3 pt over the line of
   // the floor, ИР-71535 АР ч.2 л.6 Пс-84, Пс-88: with the height of the text the floor fell inside and the piece ran
   // down to the dimension line under it)
   const b0=textBox(t),px=b0.cx+(t.lead?t.lead.x*.8:0),py=b0.cy+(t.lead?t.lead.y*.8:0);
   const b=t.leader?{...b0,x0:px,x1:px,cx:px,y0:py,y1:py,cy:py}:b0,first=edgesAround(b,horiz,scale,slopes,sized);
   let rect=(sketch&&columnPick(b,t,own,runs,horiz,joins,numbers,hs,scale,kinds?.[0]||null,slopes,extension))||(sized&&((first&&sized(first)?first:null)||sidesAround(b,horiz,vert,scale,sized,slopes)||sizedAround(b,vert,horiz,scale,kinds,numbers)))||
    first||sidesAround(b,horiz,vert,scale,null,slopes)||jointsAround(b,vert,horiz,numbers,win);
   if(!rect)continue
   // A label on a leader marks a piece cut on site: its column as drawn, not widened to the panel's width over a joint
   // or a hatched strip beside it (ИР-71535 АР ч.2 л.5: «по фасаду 3-1» Пс-110 of 320 beside the hatched section,
   // Пс-113 of 600 beside a strip of 180; «по ряду В, в осях 02-03» Пс-64, Пс-66 of 240 at the wall of the shop ММА;
   // л.4 «по ряду 010» Пс-39 of 490). Widened over nothing — an edge read on a dimension line (Пс-57 under a window, its
   // «880» drawn inside it) — it stays a panel.
   if(t.leader&&sketch&&rect.column&&kinds?.[0]){
    const narrow=columnPick(b,t,own,runs,horiz,joins,numbers,hs,scale,{length_mm:kinds[0].length_mm},slopes,extension);
    if(narrow&&(narrow.l>rect.l+.3||narrow.r<rect.r-.3)){
     const [g0,g1]=narrow.l>rect.l+.3?[rect.l,narrow.l]:[narrow.r,rect.r],y0=Math.min(rect.top,narrow.top)-1,y1=Math.max(rect.bottom,narrow.bottom)+1;
     const joint=runs.some(v=>v.x>g0+.3&&v.x<g1-.3&&v.y0<=b.cy&&v.y1>=b.cy);
     const hatched=diag.filter(q=>Math.min(q.a.x,q.b.x)>=g0-.3&&Math.max(q.a.x,q.b.x)<=g1+.3&&Math.min(q.a.y,q.b.y)>=y0&&Math.max(q.a.y,q.b.y)<=y1).length>=3;
     if(joint||hatched)rect=narrow}}
   if(t.leader&&sketch&&rect.column){
    // A piece runs down no further than the floor its view's panels stand on: one side of it an extension line going on
    // to the dimensions under the view (ИР-71535 АР ч.2 л.6 «по ряду Ж» Пс-84 down to −1,730).
    const floor=panels.reduce((m,p)=>p.leader?m:Math.max(m,p.rect.bottom),-Infinity);
    if(floor>-Infinity&&rect.bottom>floor+300/scale&&(floor-rect.top)*scale>=250)rect={...rect,bottom:floor};
    // A piece wider over a step (cut round the thicker base of the wall it meets — л.6 «по ряду К», «по ряду Л» Пс-84,
    // Пс-88 270 wide under +2,000 by the concrete, some 620 over it): one side of its column ends at the step, from
    // there a line goes off the piece to the side going on up — the piece is one, to the top of that side.
    const side=x=>runs.filter(v=>Math.abs(v.x-x)<=.3&&v.y0<=b.cy&&v.y1>=b.cy).sort((p,q)=>p.y0-q.y0)[0],L=side(rect.l),R=side(rect.r);
    const short=L&&R?(L.y0>R.y0+500/scale?L:R.y0>L.y0+500/scale?R:null):null;
    if(short){const out=short===R?1:-1,x=short.x,y=short.y0;
     const step=runs.filter(v=>(v.x-x)*out>.3&&Math.abs(v.x-x)*hs<=1300&&Math.abs(v.y1-y)<=1.5&&(y-v.y0)*scale>=500&&
      horiz.some(h=>Math.abs(h.y-y)<=1&&h.x0<=Math.min(x,v.x)+1&&h.x1>=Math.max(x,v.x)-1)).sort((p,q)=>Math.abs(p.x-x)-Math.abs(q.x-x))[0];
     const l=Math.min(rect.l,step?step.x:rect.l),r=Math.max(rect.r,step?step.x:rect.r);
     if(step&&(r-l)*hs<=1300&&(rect.bottom-step.y0)*scale>=250){const {topCut,...rest}=rect;rect={...rest,l,r,top:step.y0}}}}
   const u0=u(rect.l),u1=u(rect.r);
   // (a label on a leader: a panel or a piece of one — not wider than a panel —, not one labelled of its own)
   // (a piece cut along its length: not wider than the panel, as long as its table gives it or as the panels of its
   // position in the view are drawn — «по фасаду 3-1» Пс-110 5640 against 5800 of the table)
   // (under the slope of a roof cut on site along it — л.4 «по ряду 010» Пс-45 of 690 at А, 4785 long, 4686 at its higher
   // side under the slope —: up to 300 shorter at its higher side)
   const pieceOk=q=>{const w=(rect.r-rect.l)*hs,h=(rect.bottom-Math.min(rect.top,rect.topCut?Math.min(rect.topCut.l,rect.topCut.r):rect.top))*scale,
    long=v=>Math.abs(v-q.length_mm)<=60||rect.topCut&&v<=q.length_mm+60&&v>=q.length_mm-300||panels.some(o=>!o.leader&&o.mark===String(t.str).trim()&&Math.abs(o.z1-o.z0-v)<=60);
    return w<=q.width_mm+40&&long(h)||h<=q.width_mm+40&&long(w)};
   // (a piece on a leader in the column of a labelled panel, the column split by a dimension — ticks inside it at one x,
   // over and under each other at least half the column apart — and the leader's dot on a line across its part: the piece is that part from the line up to
   // the next line across it, the panel the other part. ИР-71535 АР ч.2 л.9 ряд Л: «Пс -156» at the gate of О4/1–О4/2,
   // 495 of the column of Пс-144 over +2,020 by the opening, «505» over it the rest of Пс-144)
   if(t.leader&&sketch&&rect.column&&!kinds){const host=panels.find(p=>!p.leader&&p.rect.column&&p.rect.l<=b.cx&&p.rect.r>=b.cx&&p.rect.top<b.cy&&p.rect.bottom>b.cy);
    if(host){const H=host.rect,tx=[...new Set(marks.filter(q=>{const x=(q.a.x+q.b.x)/2;return x>H.l+2&&x<H.r-2}).map(q=>Math.round((q.a.x+q.b.x))/2))];
     const split=tx.filter(x=>marks.filter(q=>Math.abs((q.a.x+q.b.x)/2-x)<=.6).map(q=>(q.a.y+q.b.y)/2).reduce((m,y,i,a)=>Math.max(m,...a.map(o=>Math.abs(o-y))),0)>=(H.bottom-H.top)*.5).sort((a,c)=>Math.abs(a-b.cx)-Math.abs(c-b.cx))[0];
     if(split!==undefined&&Math.abs(split-b.cx)>=.5){const [l,r]=b.cx<split?[H.l,split]:[split,H.r];
      const cov=h=>h.x0<=l+1&&h.x1>=r-1;
      const foot=horiz.filter(h=>cov(h)&&h.y>=b.cy-6&&h.y<=b.cy+4).sort((a,c)=>Math.abs(a.y-b.cy)-Math.abs(c.y-b.cy))[0];
      const head=foot&&horiz.filter(h=>cov(h)&&h.y<foot.y-250/scale&&h.y>=H.top-.5).sort((a,c)=>c.y-a.y)[0];
      if(foot&&head&&(r-l)*hs>=150){const pu0=u(l),pu1=u(r);
       panels.push({leader:true,split:true,mark:String(t.str).trim(),u0:Math.min(pu0,pu1),u1:Math.max(pu0,pu1),z0:z(foot.y),z1:z(head.y),pt:{x:Math.round(px),y:Math.round(py)},rect:{l,r,top:head.y,bottom:foot.y}});
       const hu0=u(b.cx<split?split:H.l),hu1=u(b.cx<split?H.r:split);host.u0=Math.min(hu0,hu1);host.u1=Math.max(hu0,hu1);host.rect={...H,...(b.cx<split?{l:split}:{r:split})};continue}}}}
   if(t.leader&&(Math.abs(u1-u0)>1250||kinds&&!kinds.some(pieceOk)||panels.some(p=>Math.min(p.rect.r,rect.r)-Math.max(p.rect.l,rect.l)>(rect.r-rect.l)*.5&&Math.min(p.rect.bottom,rect.bottom)-Math.max(p.rect.top,rect.top)>(rect.bottom-rect.top)*.5)))continue;
   // The cut of a panel under a slope: the heights of its lower edge at the ends, in the order along the wall.
   const cut=rect.cut?(u0<=u1?[z(rect.cut.l),z(rect.cut.r)]:[z(rect.cut.r),z(rect.cut.l)]):null;
   // (the top under a slope: its heights at the ends, in the order along the wall)
   const topCut=rect.topCut?(u0<=u1?[z(rect.topCut.l),z(rect.topCut.r)]:[z(rect.topCut.r),z(rect.topCut.l)]):null;
   // (the lines across its column between its top and its foot — a dimension's extension line too: the foot of a panel
   // standing on a concrete wall drawn on to the floor beside the opening of a gate, ИР-71535 АР ч.2 л.9 ряд Л Пс-143, Пс-144
   // over the niche of В-1 — the plan takes the one its table's length gives, src/ai-montage-plan.js)
   // (pieces of one line with breaks of up to 2 pt at the edge of the opening — 562,9 and on from 564,7 — are one)
   const coversCol=y=>{const ps=horiz.filter(h=>Math.abs(h.y-y)<=.3&&h.x1>rect.l-1&&h.x0<rect.r+1).sort((a,b)=>a.x0-b.x0);let x=rect.l+1;
    for(const h of ps){if(h.x0>x+2)return false;x=Math.max(x,h.x1);if(x>=rect.r-1)return true}return false};
   const across=rect.column?[...new Set(horiz.filter(h=>h.y>rect.top+.5&&h.y<rect.bottom-.5&&h.x1>rect.l&&h.x0<rect.r).map(h=>Math.round(h.y*10)/10))].filter(coversCol).map(z).sort((a,b)=>a-b).slice(0,8):[];
   panels.push({...(t.cands?{cands:t.cands}:{}),...(t.leader?{leader:true}:{}),...(across.length?{across}:{}),mark:String(t.str).trim(),u0:Math.min(u0,u1),u1:Math.max(u0,u1),z0:z(rect.bottom),z1:z(rect.top),...(cut?{cut}:{}),...(topCut?{top:topCut}:{}),pt:{x:Math.round(b.cx),y:Math.round(b.cy)},rect})
  }
  // One straight cut per slope (ИР-71535 АР ч.2 л.6, the engineer 16.11.2026: «Обрезаешь сэндвич не ровно»): the line of a
  // roof or of the joint of two tiers is drawn in pieces between the purlins; its pieces in one line are one line, and every
  // panel under it is cut along it — the end ones at the wall too (ряд К Пс-72 under the slope stopped at the extension
  // lines of +7,345, +7,545; ряд Н Пс-71, Пс-73, Пс-76 flat at +7,555; ряд Ж the lower tier flat at +7,345 under the joint
  // the upper Пс-89 stand on, 7765…7465; ряд К steps of 20–25 mm at 3730, 9730, 8 % instead of 10 %). A panel takes the
  // line when it lies over its top up to 700 mm, nothing between, and a joint of its column ends on it or the panel over it
  // stands on it.
  if(sketch&&panels.length)slopeTops(panels,slopes,runs,scale,z,u);
  // (a layout by sketches: a label of another view over this row — «по фасаду 3-1» beside «по ряду К, в осях 01-03»,
  // ИР-71535 АР ч.2 л.5 — lies off its axes, past the 3 m a wall runs on beyond its last axis)
  if(sketch)for(let i=panels.length-1;i>=0;i--)if(panels[i].u1<-3000||panels[i].u0>total+3000)panels.splice(i,1);
  if(!panels.length)continue;
  // A panel of a layout by columns is as long as its position says (its height on the facade): a view drawn lower than
  // its length, with a break under the wall (ГПЭС ряд Ж: «+0,300» 47 pt under the foot), keeps the top as its level mark
  // gives it and the length of its table.
  if(spec.some(p=>p.layout))for(const p of panels){const q=(sizes.get(p.mark)||[])[0];if(q&&q.length_mm&&Math.abs(p.z1-p.z0-q.length_mm)>100&&!p.cut){p.z0=p.z1-q.length_mm;p.lengthFromTable=true}}
  // A layout by columns read by OCR loses labels: a field between two joints that run the whole height of a band of its
  // labelled panels, of their width, is one of them — of the position of the nearest labelled panel of that band and of
  // its size (the engineer: «все 100% должен показывать»).
  if(spec.some(p=>p.layout)){
   // (a label two positions share, «Ø380» of «С380» and «Р380»: the one whose panels read whole are of its colour)
   for(const p of panels.filter(q=>q.cands)){const col=colourOf(p.rect);if(!col)continue;
    const hit=p.cands.filter(c=>panels.some(o=>!o.cands&&o.mark===c&&colourOf(o.rect)===col));if(hit.length===1)p.mark=hit[0]}
   const bands=new Map();for(const p of panels){const k=Math.round(p.rect.top)+":"+Math.round(p.rect.bottom);if(!bands.has(k))bands.set(k,[]);bands.get(k).push(p)}
   for(const list of bands.values()){
    const {top,bottom}=list[0].rect,h=bottom-top,mod=list.map(p=>p.rect.r-p.rect.l).sort((a,b)=>a-b)[list.length>>1];
    const full=[...new Set(vert.filter(v=>v.y0<=top+1.5&&v.y1>=bottom-1.5).map(v=>Math.round(v.x*2)/2))].sort((a,b)=>a-b);
    const lo=Math.min(...list.map(p=>p.rect.l))-mod*40,hi=Math.max(...list.map(p=>p.rect.r))+mod*40;
    // (the hatching of a coloured panel runs its whole height too: a field is two such lines a panel's width apart)
    const pairs=[];for(const l of full){const r=full.filter(x=>Math.abs(x-l-mod)<=40/hs).sort((a,b)=>Math.abs(a-l-mod)-Math.abs(b-l-mod))[0];if(r!==undefined)pairs.push([l,r])}
    for(const [l,r] of pairs){
     if(l<lo||r>hi)continue;
     if(panels.some(p=>p.rect.l<r-1&&p.rect.r>l+1&&p.rect.top<bottom-1&&p.rect.bottom>top+1))continue;
     // (its lower edge is the band's: no edge of a shorter panel just above it — «С372» beside «Р380»)
     const across=y=>horiz.some(hh=>Math.abs(hh.y-y)<1&&hh.x0<=l+(r-l)*.1&&hh.x1>=r-(r-l)*.1);
     if(!across(bottom)||!across(top)||horiz.some(hh=>hh.y<bottom-1&&hh.y>bottom-150/scale&&hh.x0<=l+(r-l)*.1&&hh.x1>=r-(r-l)*.1))continue;
     const col=colourOf({l,r,top,bottom}),same=list.filter(p=>!p.byJoints&&col&&colourOf(p.rect)===col);
     // (of another colour than the labelled panels of its band: a labelled panel of its colour and height elsewhere in the
     // view; none — not guessed)
     const other=!same.length&&col?panels.filter(p=>!p.byJoints&&Math.abs((p.rect.bottom-p.rect.top)-h)*scale<=40&&colourOf(p.rect)===col):[];
     if(col&&!same.length&&!other.length)continue;
     const near=(same.length?same:other.length?other:list.filter(p=>!p.byJoints)).slice().sort((a,b)=>Math.abs((a.rect.l+a.rect.r)/2-(l+r)/2)-Math.abs((b.rect.l+b.rect.r)/2-(l+r)/2))[0];
     const rect={l,r,top,bottom},u0=u(l),u1=u(r);
     panels.push({mark:near.mark,u0:Math.min(u0,u1),u1:Math.max(u0,u1),z0:near.lengthFromTable?near.z0:z(bottom),z1:near.lengthFromTable?near.z1:z(top),pt:{x:Math.round((l+r)/2),y:Math.round((top+bottom)/2)},rect,byJoints:true});
     list.push(panels[panels.length-1])
    }
   }
  }
  const axes=bubbles.map((bb,i)=>({name:bb.name,mm:canon(left[i])})).sort((a,b)=>a.mm-b.mm);
  // A view under a title of a section («4-4») is a cut through the building (partitions, barriers), not a facade.
  const top=Math.min(...own.map(t=>t.y)),cut=texts.filter(t=>horizontalText(t)&&/^(\d{1,2}|[А-ЯЁ])\s*[-–—]\s*\1$/u.test(String(t.str).trim())&&t.y<top&&top-t.y<220&&t.x>=row.x0-260&&t.x<=row.x1+260).sort((a,b)=>b.y-a.y)[0];
  // (its title: the row its wall stands on — «по ряду 08», «по ряду К, в осях 03-02»; «по фасаду 3-1», «в нише въезда»
  // name none)
  const title=viewTitle(texts,row,Math.min(...panels.map(p=>p.rect.top))),wallRow=title?titleRow(title.str):null;
  views.push({axes,numbered:numbered(bubbles[0].name),reversed,...(cut?{section:String(cut.str).replace(/\s+/g,"")}:{}),scaleMmPerPt:Math.round(scale*1000)/1000,
   ...(title?{title:String(title.str).replace(/\s+/g," ").trim()}:{}),...(wallRow?{row:wallRow}:{}),
   bbox:{x0:row.x0-260,x1:row.x1+260,y1:row.y},levels:[...new Set(levels.map(l=>l.mm))].sort((a,b)=>a-b),
   ...(()=>{const top0=Math.min(...panels.map(p=>p.rect.top));
    const rects=openingRects(panels,vert,horiz,scale,u,z,numbers,region,ticks,segments,extension),bumpers=(rects.bumpers||[]).map(({at,...o})=>o);
    let openings=noteLevels(rects,texts,segments,{scale,u,z,inView:q=>q.x>=row.x0-15&&q.x<=row.x1+15&&q.y>=top0-5&&q.y<=row.y+5});
    // (a layout's wall whose foot follows a slope — ГПЭС ряд Ж, +5,260 at the ends, +5,950 in the middle —: what lies under
    // its panels down to the lowest foot is the slope, not openings)
    if(spec.some(p=>p.layout)){const col=new Map();for(const p of panels){const k=Math.round(p.u0/100);col.set(k,Math.min(col.get(k)??Infinity,p.z0))}
     const feet=[...col.values()],lo=Math.min(...feet);if(feet.filter(f=>f>lo+50).length>feet.length/2){const foot=z(Math.max(...panels.map(p=>p.rect.bottom)));openings=openings.filter(o=>o.z0>foot+5)}}
    openings=openings.map(({at,...o})=>o);
    // (one opening split by a cell under 150 mm — the extension lines of «555» and «200 / 800» running up through the ribbon
    // window +11,500…+13,900 over the second gate of ряд Б, АР ч.2 л.8 у осей О6/2–О7, made «panels» 35 and 145 mm wide
    // between three openings —: neighbours at the same levels with such a gap and no panel in it are one)
    {const ok=[...openings].sort((a,b)=>a.u0-b.u0),out=[];
     for(const o of ok){const q=out.find(q=>o.u0-q.u1>=0&&o.u0-q.u1<150&&Math.abs(o.z0-q.z0)<=20&&Math.abs(o.z1-q.z1)<=20&&!!o.base===!!q.base&&!o.steps&&!q.steps&&
       !panels.some(p=>p.u1>q.u1+5&&p.u0<o.u0-5&&p.z1>Math.max(o.z0,q.z0)+5&&p.z0<Math.min(o.z1,q.z1)-5));
      if(q){q.u1=o.u1;continue}
      out.push({...o})}
     if(out.length<openings.length)openings=out}
    // (a panel beside an opening wider over it than at its height — Пс-124 of ряд Б л.8 at the window band +11,500…+13,900:
    // 1000 from 44360 over the band, 800 from 44555 at it, «200 / 800» under it — read at its band height only: a white
    // strip of 195 over the band, the band short of its edge at 44555, engineer 16.11.2026): its side at the band's height
    // drawn up to the band's top only, the panel over the band ending short of it — the panel goes on to that one's side
    // over the band, cut round the opening; the opening to the side drawn)
    const besides=[];
    for(const o of openings){if(o.base)continue;
     for(const d of [1,-1]){const edge=d>0?o.u1:o.u0;
      const q=panels.find(q=>q.rect&&Math.abs(q.z0-o.z1)<=30&&Math.abs((d>0?q.u1:q.u0)-edge)<=5);if(!q)continue;
      const p=panels.find(p=>p!==q&&p.rect&&(d>0?p.u0-edge:edge-p.u1)>=50&&(d>0?p.u0-edge:edge-p.u1)<=300&&p.z0<=o.z0+30&&p.z1>=o.z1+250&&p.z0<o.z1-250);if(!p)continue;
      const gap=d>0?[edge,p.u0]:[p.u1,edge];
      if(panels.some(r=>r!==p&&Math.min(r.u1,gap[1])-Math.max(r.u0,gap[0])>10&&r.z1>o.z1+10&&r.z0<p.z1-10))continue;
      const x=d>0?p.rect.l:p.rect.r,yt=q.rect.bottom;
      if(vert.some(v=>Math.abs(v.x-x)<=.4&&v.y0<yt-3&&v.y1>yt-3))continue;
      if(d>0){o.u1=p.u0;p.u0=q.u1;p.rect={...p.rect,l:q.rect.r}}else{o.u0=p.u1;p.u1=q.u0;p.rect={...p.rect,r:q.rect.l}}
      besides.push({u0:gap[0],u1:gap[1],z0:Math.max(o.z0,p.z0),z1:o.z1,notch:true,inner:true});p.overOpening=true}}
    // (a corner cut, not an opening: a rectangle at the top of its panel column, out to the panel's side, nothing over it —
    // ИР-71535 АР ч.2 л.14 ряд 010 у оси Ж: Пс-35 at the step of the high wall ends at +6,670 beside the 455 of Пс-34, open
    // to +7,100; it read as a window 545×430, engineer 16.11.2026 «вот здесь полностью вырез, а не рамка»): the panel is
    // cut, no window there)
    const notches=openings.filter(o=>{if(o.base)return false;const own=panels.filter(p=>Math.min(p.u1,o.u1)-Math.max(p.u0,o.u0)>10&&p.z0<o.z1-10&&p.z1>o.z0+10);
     return own.length>0&&own.every(p=>Math.abs(p.z1-o.z1)<=30&&(Math.abs(p.u1-o.u1)<=5||Math.abs(p.u0-o.u0)<=5))&&!panels.some(p=>Math.min(p.u1,o.u1)-Math.max(p.u0,o.u0)>10&&p.z0>=o.z1-30&&p.z0<=o.z1+60)});
    if(notches.length)openings=openings.filter(o=>!notches.includes(o));
    for(const p of panels){const cut=footCut(p,openings,vert,horiz,scale,numbers,u);if(cut)p.foot_cut=cut}
    return{panels:holesOf(panels.map(({rect,...p})=>p),[...openings,...besides,...notches.map(o=>({...o,notch:true})),...bumpers.map(b=>({...b,step:true}))]),openings,...(bumpers.length?{bumpers}:{})}})(),unplaced:own.length-panels.filter(p=>!p.byJoints).length})
 }
 // A piece of a wall drawn on beyond its view (row 010: «М», «Н» a little lower than «А»…«Л», ИР-71535 АР ч.2 л.4) is
 // of the view titled beside it, at the height of its bubbles, of the same kind and with axes of its own.
 for(const v of views)if(!v.title){const o=views.find(w=>w!==v&&w.title&&w.numbered===v.numbered&&Math.abs(w.bbox.y1-v.bbox.y1)<=40&&!w.axes.some(a=>v.axes.some(b=>b.name===a.name)));
  if(o){v.title=o.title;if(o.row)v.row=o.row}}
 return views
}
// Windows, doors and gates on the facades («ОК-1», «Д-7», «В-1» at each of them): every label with the rectangles
// drawn near it (a top and a bottom of one extent and the sides between them), in the frame of its view; the plan picks
// the one of the size of the block its table gives.
const FILL=/^(ОК|Д|В|ВР|ДВ)-(\d{1,3}[а-я]?)$/u;
// The rows of bubbles of facades. A facade of the extension drawn on with the end of the building beside it shows both
// in one row (ИР-71535 АР ч.1 л.15 «Фасад 01-010»: «А Е К» of the old building, then «О1 … О10»; an axis of the old one
// in between, «О1/2», out of the order): the run of numbers or of letters of four and more, in their order along the
// row without the few that break it, is a row of its own.
function facadeRows(texts,segments){
 const ok=axisRows(texts,segments),out=[...ok];
 for(const r of bubbleRows(texts,segments)){
  if(ok.includes(r))continue;
  const items=r.items.slice().sort((a,b)=>a.x-b.x),runs=[];
  for(const t of items){const k=numbered(String(t.str).trim());if(!runs.length||runs[runs.length-1].k!==k)runs.push({k,list:[]});runs[runs.length-1].list.push(t)}
  for(const run of runs){
   if(run.list.length<4)continue;
   const rank=run.list.map(t=>axisRank(String(t.str).trim().toUpperCase()));
   // the longest run in order (up or down) of the row; of two as long, the one with fewer axes «1/2» (of the old building)
   let best=[],bestW=0;const wt=rank.map(v=>Number.isInteger(v)?1:.99);
   for(const dir of [1,-1]){const len=wt.slice(),prev=rank.map(()=>-1);
    for(let i=0;i<rank.length;i++)for(let j=0;j<i;j++)if(dir*(rank[i]-rank[j])>0&&len[j]+wt[i]>len[i]+1e-9){len[i]=len[j]+wt[i];prev[i]=j}
    let i=len.indexOf(Math.max(...len));const keep=[],w=len[i];while(i>=0){keep.unshift(run.list[i]);i=prev[i]}
    if(w>bestW+1e-9){best=keep;bestW=w}}
   const names=best.map(t=>String(t.str).trim().toUpperCase());
   if(best.length<4||best.length<run.list.length*.8||new Set(names).size!==names.length)continue;
   const x0=Math.min(...best.map(t=>t.x)),x1=Math.max(...best.map(t=>t.x));
   out.push({...r,items:best,x0,x1,x:(x0+x1)/2})
  }
 }
 return out
}
function fillViews({segments=[],texts=[]}={}){
 const inTable=t=>texts.some(o=>o!==t&&Math.abs(o.y-t.y)<3&&o.x>t.x&&o.x<t.x+520&&/ГОСТ|\d{3,5}\s*[хx×-]\s*\d{3,5}/u.test(String(o.str)));
 const labels=texts.filter(t=>horizontalText(t)&&FILL.test(String(t.str).trim())&&!inTable(t));
 if(labels.length<3)return[];
 const rows=facadeRows(texts,segments);if(!rows.length)return[];
 const owner=ownerOf(rows);
 const box=labels.map(textBox),near=(x,y,d)=>box.some(b=>Math.abs(b.cx-x)<d&&Math.abs(b.cy-y)<d);
 const horiz=[],vert=[],lines=[];
 for(const s of segments){
  const dx=Math.abs(s.a.x-s.b.x),dy=Math.abs(s.a.y-s.b.y);
  if(dy<=.3&&dx>=3)lines.push({y:(s.a.y+s.b.y)/2,x0:Math.min(s.a.x,s.b.x),x1:Math.max(s.a.x,s.b.x)});
  if(dy<=.3&&dx>=8&&near((s.a.x+s.b.x)/2,s.a.y,360))horiz.push({y:(s.a.y+s.b.y)/2,x0:Math.min(s.a.x,s.b.x),x1:Math.max(s.a.x,s.b.x)});
  else if(dx<=.3&&dy>=8&&near(s.a.x,(s.a.y+s.b.y)/2,360))vert.push({x:(s.a.x+s.b.x)/2,y0:Math.min(s.a.y,s.b.y),y1:Math.max(s.a.y,s.b.y)})
 }
 const found=[];
 for(const row of rows){
  const own=labels.filter(t=>{const b=textBox(t);return owner(b.cx,b.cy)===row});
  if(!own.length)continue;
  const region=texts.filter(t=>{const b=textBox(t);return owner(b.cx,b.cy)===row});
  const levels=region.filter(horizontalText).map(t=>({mm:levelOf(t.str),y:t.y,x:t.x,w:t.width||0})).filter(l=>l.mm!==null);
  const offset=levelOffset(levels,lines);levels.forEach(l=>{l.y+=offset});
  found.push({row,own,region,levels,f:fit(levels)})
 }
 const sure=found.filter(v=>v.f).map(v=>v.f.b).sort((x,y)=>x-y),views=[];
 for(const v of found){
  const {row,own,region,levels}=v,f=v.f||(sure.length?fit(levels,sure[sure.length>>1]):null);if(!f)continue;
  const scale=Math.abs(f.b);
  const bubbles=row.items.map(t=>({name:String(t.str).trim().toUpperCase(),pt:t.x+(t.width||0)/2})).sort((a,b)=>a.pt-b.pt);
  if(new Set(bubbles.map(b=>b.name)).size!==bubbles.length||new Set(bubbles.map(b=>numbered(b.name))).size!==1)continue;
  // (a bubble «010» read as plain text is no dimension)
  const dims=region.filter(t=>/^[1-9]\d{2,4}$/.test(String(t.str).trim())).map(t=>Number(t.str));
  if(dims.length&&!sameScale(bubbles,dims,scale))continue;
  const left=along(bubbles,dims,scale),total=left[left.length-1];
  const reversed=axisRank(bubbles[0].name)>axisRank(bubbles[bubbles.length-1].name),canon=m=>reversed?total-m:m;
  const u=xpt=>{let k=0;for(let i=1;i<bubbles.length;i++)if(Math.abs(bubbles[i].pt-xpt)<Math.abs(bubbles[k].pt-xpt))k=i;return Math.round(canon(left[k]+(xpt-bubbles[k].pt)*scale)/5)*5};
  const z=ypt=>Math.round((f.a+f.b*ypt)/5)*5;
  // (a gate 10740×10930 has its label at its foot, a strip of windows 19200 long — ИР-71535 АР ч.1 л.15, 17)
  const reach=4000/scale,up=12000/scale,fills=[];
  for(const t of own){
   const b=box[labels.indexOf(t)],hs=horiz.filter(h=>Math.abs(h.y-b.cy)<up&&h.x1>b.cx-reach&&h.x0<b.cx+reach&&(h.x1-h.x0)*scale>=400&&(h.x1-h.x0)*scale<=20000);
   // A side down from the top to the bottom; a railing or a stair drawn in front may break it for a fifth of its height.
   const side=(x,top,bottom)=>{let need=top,gap=0;for(const q of vert.filter(q=>Math.abs(q.x-x)<=.6&&q.y1>top&&q.y0<bottom).sort((p,q)=>p.y0-q.y0)){if(q.y0>need+1)gap+=q.y0-need;need=Math.max(need,q.y1)}
    return gap+Math.max(0,bottom-need)<=(bottom-top)*.2};
   const rects=[];
   for(let i=0;i<hs.length;i++)for(let j=0;j<hs.length;j++){
    // The top and the bottom of one extent, or one of them a part of a longer line (a gate behind a platform stands on
    // its deck, a window under the line of a canopy).
    const a=hs[i],c=hs[j],h=(c.y-a.y)*scale;if(h<400||h>12000)continue;
    const same=Math.abs(a.x0-c.x0)<=.6&&Math.abs(a.x1-c.x1)<=.6,n=same?a:c.x0<=a.x0+.6&&c.x1>=a.x1-.6?a:a.x0<=c.x0+.6&&a.x1>=c.x1-.6?c:null;if(!n)continue;
    if(rects.some(r=>Math.abs(r.l-n.x0)<.3&&Math.abs(r.r-n.x1)<.3&&Math.abs(r.top-a.y)<.3&&Math.abs(r.bottom-c.y)<.3))continue;
    if(!side(n.x0,a.y,c.y)||!side(n.x1,a.y,c.y))continue;
    // (a rectangle round the label of another block is no block: windows one over another and the lines between them)
    if(box.some(o=>o!==b&&o.cx>n.x0+.5&&o.cx<n.x1-.5&&o.cy>a.y+.5&&o.cy<c.y-.5))continue;
    // (the label stands at an edge of its block — over a window, under a gate: the distance to the nearer of its top and
    //  bottom; a block round the label is the wall between two windows one over another — ИР-71535 АР ч.1 л.16 «ОК-4»
    //  at +8,500 over the window 7090…8290 inside 8290…11510 between the windows; tie — the larger, the outer frame)
    const dx=Math.max(0,n.x0-b.cx,b.cx-n.x1),inside=b.cy>a.y&&b.cy<c.y,dy=Math.min(Math.abs(a.y-b.cy),Math.abs(b.cy-c.y));
    rects.push({l:n.x0,r:n.x1,top:a.y,bottom:c.y,d:Math.hypot(dx,dy)+(same?0:.5)+(inside&&!dx?3:0),h:c.y-a.y})
   }
   rects.sort((p,q)=>p.d-q.d);
   const mm=r=>{const p=u(r.l),q=u(r.r);return[Math.min(p,q),Math.max(p,q),z(r.bottom),z(r.top)]};
   fills.push({mark:String(t.str).trim(),u:u(b.cx),z:z(b.cy),...(rects.length?{rect:mm(rects[0])}:{}),rects:rects.slice(0,60).map(mm)})
  }
  // (one block of a mark is one size: of the frames round each label the one whose size the other labels of the mark
  //  share most — ОК-4 ten times on АР ч.1 л.16, 4000×1200, not the strip of wall over a gate it stands on; Д-3 940×2070)
  const fit2=(r,q)=>Math.abs(r[1]-r[0]-(q[1]-q[0]))<=60&&Math.abs(r[3]-r[2]-(q[3]-q[2]))<=60;
  for(const f of fills){const mates=fills.filter(g=>g!==f&&g.mark===f.mark);if(!mates.length||!f.rects.length)continue;
   // (a tie — the size every label of the mark ranks nearest: the frames by their rank round each label, summed)
   const rank=(g,r)=>{const i=g.rects.findIndex(q=>fit2(r,q));return i<0?60:i};
   const cand=f.rects.slice(0,20).map((r,i)=>({r,n:mates.filter(g=>g.rects.some(q=>fit2(r,q))).length,k:i+mates.reduce((a,g)=>a+rank(g,r),0)}));
   const bn=Math.max(...cand.map(c=>c.n));if(bn<=0)continue;
   f.rect=cand.filter(c=>c.n===bn).sort((p,q)=>p.k-q.k)[0].r}
  views.push({axes:bubbles.map((bb,i)=>({name:bb.name,mm:canon(left[i])})).sort((a,b)=>a.mm-b.mm),numbered:numbered(bubbles[0].name),reversed,scaleMmPerPt:Math.round(scale*1000)/1000,fills})
 }
 return views
}
// Schemes of the blocks over their tables, drawn as on the facade (from outside): the block «ОК-3» is the rectangle of
// its proportions under its label. Inside it a window's fields (a pane in the frame; a sash — a second rectangle in its
// field); the joints of the leaves of a door or a gate (lines over its height); a wicket (a rectangle on the foot of a
// leaf); the glass of a door (a rectangle with the strokes of glass). The lines of a sash meet at the side it opens
// from: at its handle (turn — hinged at the other side), at the top (tilt — hinged at its foot); both — «ПОТ» (ГОСТ
// 23166: «с поворотом створки вокруг вертикальной и нижней крайних осей»). Millimetres from the lower left corner of
// the block as drawn. The engineer, 27.10.2026: «Окна и ворота сделай в 3д нормальное отображение».
// The level marks of the schemes of the blocks (ИР-71535 АР ч.1 л.12 «Схемы заполнения оконных и витражного проемов»): at the
// right of each scheme its head mark at the top of the block («+3,100», a few points under the label's line) and its sill
// mark under it on the same stem («+0,800»); a block set at several heights carries a column of them (ОК-4: «+5,480»,
// «+8,300», «+10,520», «+18,500» over «+4,280», «+7,100», «+10,320», «+17,300»). Each fill of that mark gets them —
// `levels: {top_mm, bottom_mm}`; they stuck to the nearest heading before («Поз.20», «Узел 40»). The engineer, 16.11.2026
// (через координатора): «отметки схем окон прилипают к ближайшему заголовку».
function fillLevels({texts=[]}={},fills=[]){
 const want=new Set(fills.filter(f=>f.kind==="window"||f.kind==="door"||f.kind==="gate").map(f=>f.pos));
 const labels=texts.filter(t=>horizontalText(t)&&want.has(String(t.str).trim())&&!rowOf(texts,t,480).some(o=>/ГОСТ|\d{3,5}\s*[хx×-]\s*\d{3,5}/u.test(String(o.str)))).map(t=>({t,pos:String(t.str).trim(),b:textBox(t)}));
 if(!labels.length)return;
 const marks=texts.filter(t=>horizontalText(t)&&String(t.str).trim().length<=10&&levelOf(String(t.str).trim())!==null).map(t=>({mm:levelOf(String(t.str).trim()),b:textBox(t)}));
 const heads=[];
 for(const m of marks){
  const own=labels.filter(l=>l.b.cx<m.b.x0&&m.b.cy-l.b.cy>=-20&&m.b.cy-l.b.cy<=60&&m.b.x0-l.b.cx<=700).sort((p,q)=>(m.b.x0-p.b.cx)-(m.b.x0-q.b.cx))[0];
  if(own)heads.push({...m,own})
 }
 const by=new Map();for(const h of heads){if(!by.has(h.own))by.set(h.own,{top:[],bottom:[]});by.get(h.own).top.push(h)}
 for(const m of marks){if(heads.includes(m)||heads.some(h=>h.b===m.b))continue;
  const h=heads.filter(h=>m.b.cy>h.b.cy+20&&m.b.cy-h.b.cy<=420&&Math.abs(m.b.cx-h.b.cx)<=90).sort((p,q)=>(m.b.cy-p.b.cy)+Math.abs(m.b.cx-p.b.cx)-((m.b.cy-q.b.cy)+Math.abs(m.b.cx-q.b.cx)))[0];
  if(h)by.get(h.own).bottom.push(m)}
 for(const [l,v] of by){const top=[...new Set(v.top.map(m=>m.mm))].sort((a,b)=>a-b),bottom=[...new Set(v.bottom.map(m=>m.mm))].sort((a,b)=>a-b);
  for(const f of fills)if(f.pos===l.pos)f.levels={top_mm:top,bottom_mm:bottom}}
}
function fillSketches({segments=[],texts=[]}={},fills=[]){
 const want=new Map(fills.filter(f=>f.width_mm&&f.height_mm).map(f=>[f.pos,f]));
 const labels=texts.filter(t=>horizontalText(t)&&want.has(String(t.str).trim())&&!rowOf(texts,t,480).some(o=>/ГОСТ|\d{3,5}\s*[хx×-]\s*\d{3,5}/u.test(String(o.str))));
 if(!labels.length)return;
 const H=[],V=[],D=[];
 for(const s of segments){
  const dx=Math.abs(s.a.x-s.b.x),dy=Math.abs(s.a.y-s.b.y);
  if(dy<=.3&&dx>=2)H.push({y:(s.a.y+s.b.y)/2,x0:Math.min(s.a.x,s.b.x),x1:Math.max(s.a.x,s.b.x)});
  else if(dx<=.3&&dy>=2)V.push({x:(s.a.x+s.b.x)/2,y0:Math.min(s.a.y,s.b.y),y1:Math.max(s.a.y,s.b.y)});
  else if(dx>.4&&dy>.4)D.push(s)
 }
 // Rectangles: two upright lines and the outermost lines across both of them, each side one unbroken line; the glass of
 // a door — from a corner for 80 % of it at least (a handle drawn over a leaf breaks its lines).
 const cover=(list,a,b,part)=>{
  const runs=[];for(const q of list.slice().sort((p,q)=>p[0]-q[0])){const r=runs[runs.length-1];if(r&&q[0]<=r[1]+.8)r[1]=Math.max(r[1],q[1]);else runs.push(q.slice())}
  let best=0;for(const r of runs){if(r[0]>a+.8&&r[1]<b-.8)continue;if(!part&&(r[0]>a+.8||r[1]<b-.8))continue;const lo=Math.max(a,r[0]),hi=Math.min(b,r[1]);if(hi>lo)best=Math.max(best,(hi-lo)/(b-a))}
  return part?best:best>=.99?1:0
 };
 const rectsIn=(x0,x1,y0,y1,part=false)=>{
  const vs=V.filter(v=>v.x>=x0&&v.x<=x1&&v.y1>=y0&&v.y0<=y1&&v.y1-v.y0>=4),ys=new Map(),xs=new Map(),key=v=>Math.round(v*3)/3,out=[];
  for(const v of vs){const k=key(v.x);if(!xs.has(k))xs.set(k,[]);xs.get(k).push([v.y0,v.y1])}
  for(const h of H)if(h.y>=y0&&h.y<=y1&&h.x1>=x0&&h.x0<=x1){const k=key(h.y);if(!ys.has(k))ys.set(k,[]);ys.get(k).push([h.x0,h.x1])}
  for(const a of vs)for(const b of vs){
   if(b.x-a.x<3||Math.min(a.y1,b.y1)-Math.max(a.y0,b.y0)<4)continue;
   const lo=Math.min(a.y0,b.y0)-.8,hi=Math.max(a.y1,b.y1)+.8,across=[...ys.keys()].filter(y=>y>=lo&&y<=hi&&cover(ys.get(y),a.x,b.x,part)>=.8);if(across.length<2)continue;
   const t=Math.min(...across),u=Math.max(...across);if(u-t<4)continue;
   if(cover(xs.get(key(a.x)),t,u,part)<.8||cover(xs.get(key(b.x)),t,u,part)<.8)continue;
   if(!out.some(r=>Math.abs(r.l-a.x)<.3&&Math.abs(r.r-b.x)<.3&&Math.abs(r.t-t)<.3&&Math.abs(r.b-u)<.3))out.push({l:a.x,r:b.x,t,b:u})
  }
  return out
 };
 const inside=(r,q,e=.4)=>r!==q&&r.l>=q.l-e&&r.r<=q.r+e&&r.t>=q.t-e&&r.b<=q.b+e;
 // The strokes along a line from p to q: their length over its length.
 const along=(p,q,box)=>{
  const L=Math.hypot(q.x-p.x,q.y-p.y),ux=(q.x-p.x)/L,uy=(q.y-p.y)/L,tol=Math.max(.8,.04*Math.min(box.r-box.l,box.b-box.t));let sum=0;
  for(const s of D){
   const off=[s.a,s.b].map(e=>Math.abs((e.x-p.x)*uy-(e.y-p.y)*ux)),at=[s.a,s.b].map(e=>((e.x-p.x)*ux+(e.y-p.y)*uy)/L);
   if(off[0]<=tol&&off[1]<=tol&&Math.min(...at)>=-.05&&Math.max(...at)<=1.05)sum+=Math.hypot(s.a.x-s.b.x,s.a.y-s.b.y)
  }
  return sum/L
 };
 for(const t of labels){
  const f=want.get(String(t.str).trim());if(f.sketch)continue;
  const b=textBox(t),aspect=f.width_mm/f.height_mm;
  const all=rectsIn(b.cx-420,b.cx+420,b.cy-4,b.cy+520);
  const blocks=all.filter(r=>r.t>b.cy&&r.t-b.cy<(r.b-r.t)*.9+90&&b.cx>=r.l-10&&b.cx<=r.r+10&&Math.abs((r.r-r.l)/(r.b-r.t)/aspect-1)<=.04)
   .sort((p,q)=>Math.abs((p.r-p.l)/(p.b-p.t)/aspect-1)-Math.abs((q.r-q.l)/(q.b-q.t)/aspect-1)||(q.r-q.l)*(q.b-q.t)-(p.r-p.l)*(p.b-p.t));
  const B=blocks[0];if(!B)continue;
  const w=B.r-B.l,h=B.b-B.t,mmU=x=>Math.round((x-B.l)/w*f.width_mm/5)*5,mmZ=y=>Math.round((B.b-y)/h*f.height_mm/5)*5;
  const box=r=>[mmU(r.l),mmU(r.r),mmZ(r.b),mmZ(r.t)];
  const own=all.filter(r=>inside(r,B)&&!(r.r-r.l>=.95*w&&r.b-r.t>=.9*h));
  const sketch={};
  if(f.kind==="window"){
   let fields=own.filter(r=>r.r-r.l>=.08*w&&r.b-r.t>=.2*h);fields=fields.filter(r=>!fields.some(q=>inside(r,q)));
   // A transom: a pair of lines across the whole field.
   fields=fields.flatMap(r=>{
    const cut=H.filter(l=>l.x0<=r.l+.03*(r.r-r.l)&&l.x1>=r.r-.03*(r.r-r.l)&&l.y>r.t+.08*(r.b-r.t)&&l.y<r.b-.08*(r.b-r.t)).map(l=>l.y).sort((p,q)=>p-q);
    if(!cut.length)return[r];const out=[];let top=r.t;
    for(let i=0;i<cut.length;){let j=i;while(j+1<cut.length&&cut[j+1]-cut[j]<6)j++;out.push({l:r.l,r:r.r,t:top,b:cut[i]});top=cut[j];i=j+1}
    out.push({l:r.l,r:r.r,t:top,b:r.b});return out.filter(q=>q.b-q.t>=4)
   });
   fields=fields.filter(r=>!fields.some(q=>q!==r&&inside(q,r,.3)));
   // Fields over each other are not read (the lines of a frame behind a glazing drawn over it).
   if(!fields.length||fields.some(r=>fields.some(q=>q!==r&&Math.min(r.r,q.r)-Math.max(r.l,q.l)>1&&Math.min(r.b,q.b)-Math.max(r.t,q.t)>1)))continue;
   sketch.fields=fields.sort((p,q)=>p.l-q.l||q.t-p.t).map(r=>{
    const inner=own.filter(q=>inside(q,r)&&q.r-q.l>=.6*(r.r-r.l)).sort((p,q)=>(p.r-p.l)-(q.r-q.l))[0]||r,g=inner;
    const mid={x:(g.l+g.r)/2,y:(g.t+g.b)/2},meets=(p1,p2,q)=>along(p1,q,g)>=.25&&along(p2,q,g)>=.25;
    const right=meets({x:g.l,y:g.t},{x:g.l,y:g.b},{x:g.r,y:mid.y}),left=meets({x:g.r,y:g.t},{x:g.r,y:g.b},{x:g.l,y:mid.y});
    const top=meets({x:g.l,y:g.b},{x:g.r,y:g.b},{x:mid.x,y:g.t}),foot=meets({x:g.l,y:g.t},{x:g.r,y:g.t},{x:mid.x,y:g.b});
    const turn=right?"right":left?"left":"",open=turn&&top?"ПОТ":turn?"ПР":top?"ОТ":foot?"П":"";
    const [u0,u1,z0,z1]=box(r);
    return{u:[u0,u1],z:[z0,z1],sash:Boolean(open)||inner!==r&&inner.l-r.l>=.5&&r.r-inner.r>=.5&&inner.t-r.t>=.5&&r.b-inner.b>=.5,...(open?{open,handle:turn||(top?"top":"bottom")}:{})}
   })
  }
  else{
   const joints=[];
   for(const v of V.filter(v=>v.x>B.l+.08*w&&v.x<B.r-.08*w&&v.y0<=B.t+.15*h&&v.y1>=B.b-.15*h&&v.y1-v.y0>=.8*h).sort((p,q)=>p.x-q.x)){
    const last=joints[joints.length-1];if(last&&v.x-last.x1<=3)last.x1=v.x;else joints.push({x0:v.x,x1:v.x})
   }
   if(joints.length)sketch.joints=joints.map(j=>mmU((j.x0+j.x1)/2));
   const wicket=f.kind==="gate"&&own.filter(r=>r.b-r.t>=.3*h&&r.b-r.t<=.85*h&&r.r-r.l>=.12*w&&r.r-r.l<=.45*w&&B.b-r.b<=.08*h).sort((p,q)=>(q.r-q.l)*(q.b-q.t)-(p.r-p.l)*(p.b-p.t))[0];
   if(wicket)sketch.wicket=box(wicket);
   // Glass: a rectangle with the strokes of glass inside it (short parallel strokes, not across it).
   const loose=rectsIn(B.l-1,B.r+1,B.t-1,B.b+1,true).filter(r=>inside(r,B)&&!(r.r-r.l>=.95*w&&r.b-r.t>=.9*h));
   // Glass: a rectangle with its mark inside — two or three short strokes side by side (not the dashes of one line).
   const strokes=r=>D.filter(s=>Math.min(s.a.x,s.b.x)>=r.l-.5&&Math.max(s.a.x,s.b.x)<=r.r+.5&&Math.min(s.a.y,s.b.y)>=r.t-.5&&Math.max(s.a.y,s.b.y)<=r.b+.5&&Math.hypot(s.a.x-s.b.x,s.a.y-s.b.y)>=2&&Math.hypot(s.a.x-s.b.x,s.a.y-s.b.y)<.6*Math.max(r.r-r.l,r.b-r.t));
   const marked=r=>{const list=strokes(r);return list.some((s,i)=>list.some((q,k)=>{if(k<=i)return false;
    const L1=Math.hypot(s.b.x-s.a.x,s.b.y-s.a.y),L2=Math.hypot(q.b.x-q.a.x,q.b.y-q.a.y),ux=(s.b.x-s.a.x)/L1,uy=(s.b.y-s.a.y)/L1;
    if(Math.abs(ux*(q.b.y-q.a.y)-uy*(q.b.x-q.a.x))/L2>.09||Math.min(L1,L2)/Math.max(L1,L2)<.4)return false;
    const off=Math.abs((q.a.x-s.a.x)*uy-(q.a.y-s.a.y)*ux),c=((q.a.x+q.b.x)/2-s.a.x)*ux+((q.a.y+q.b.y)/2-s.a.y)*uy;
    return off>=.8&&off<=5&&c>-.2*L1&&c<1.2*L1}))};
   const glass=loose.filter(r=>r!==wicket&&r.r-r.l>=.1*w&&r.b-r.t>=.1*h&&marked(r));
   const panes=glass.filter(r=>!glass.some(q=>inside(q,r)));
   if(panes.length)sketch.panes=panes.sort((p,q)=>p.l-q.l||q.b-p.b).map(box)
  }
  f.sketch=sketch
 }
}
// The finish of the facade («Ведомость отделки фасада»): the colour of window profiles («Окна | Профиль ПВХ | Белый»),
// of gates and doors («Ворота, двери | Стальные с полимерным покрытием | RAL 7047»).
const COLOUR_WORD=/^(бел|сер|черн|чёрн|коричн|графит|антрацит|серебр)[а-яё]*$/iu;
function facadeFinish(texts){
 const titles=texts.filter(t=>/Ведомость отделки фасада/iu.test(String(t.str)));if(!titles.length)return[];
 const out=[];
 for(const p of texts){
  const s=String(p.str).trim();if(!horizontalText(p)||!/^(окна|окон|витраж|ворота|двер)/iu.test(s)||s.length>40)continue;
  if(!titles.some(t=>t.y<p.y&&p.y-t.y<500&&p.x>=t.x-220&&p.x<t.x+500))continue;
  const what=[...(/окн|окон|витраж/iu.test(s)?["window"]:[]),...(/ворот/iu.test(s)?["gate"]:[]),...(/двер/iu.test(s)?["door"]:[])];
  const row=texts.filter(o=>o!==p&&Math.abs(o.y-p.y)<9&&o.x>p.x&&o.x<p.x+450).sort((a,b)=>a.x-b.x);
  const ral=row.flatMap(o=>ralCodes(o.str))[0],word=row.map(o=>String(o.str).trim()).find(x=>COLOUR_WORD.test(x));
  if(ral||word)out.push({what,...(ral?{ral}:{colour:word.toLowerCase()})})
 }
 return out
}
// The sills under the windows («Спецификация отливов»: «Отлив из оцинкованной стали … (RAL9003)») and the window
// boards («ПД-1 | ГОСТ 30673-2015 | 7 | 250х1820»: its depth and length).
function sillSpec(texts){
 const out={},title=texts.find(t=>/Спецификация отливов/iu.test(String(t.str)));
 if(title){const own=texts.filter(t=>t.y>title.y&&t.y<title.y+200&&Math.abs(t.x-title.x)<300&&/отлив|RAL/iu.test(String(t.str)));
  const ral=own.flatMap(t=>ralCodes(t.str))[0];if(ral)out.sill_ral=ral}
 const boards=[];
 for(const p of texts){
  if(!/^ПД-\d{1,3}$/u.test(String(p.str).trim())||!horizontalText(p))continue;
  const m=rowOf(texts,p,520).map(o=>/^(\d{2,3})\s*[хx×]\s*(\d{3,5})$/u.exec(String(o.str).trim())).find(Boolean);
  if(m)boards.push({pos:String(p.str).trim(),depth_mm:Number(m[1]),length_mm:Number(m[2])})
 }
 if(boards.length)out.boards=boards;
 return out
}
// The axes of a plan of the АР, both ways: rows of bubbles (their places along the sheet — the axes across it) and
// columns (their heights). A plan may show beside the new grid the axes of a building it adjoins (ИР-71535 АР ч.1 л.10:
// the shop ММА, «1»…«3» in a column at the left edge across our «01»…«010», «А»…«К/1» in the row of ours): src/ai-montage-
// plan.js puts them on the grid by the axes of the grid on the same plan. A name twice in a line is no axis of it.
function planAxes({segments=[],texts=[]}={}){
 if(!texts.some(t=>horizontalText(t)&&/^\s*Планы?\s/u.test(String(t.str))))return null;
 // (the bubbles of the axes are written larger than the numbers of the rooms in circles — 12.9 against 10.7 pt on л.10)
 // (the largest size three bubbles share: a mark of a section in a larger circle — «6» of 17.2 pt on the plan of the roof ч.1
 // л.5 — is not the size of the axes)
 const all=bubbleRows(texts,segments,1,true).flatMap(r=>r.items).filter(t=>t.ring),sizes=all.map(t=>t.size||0).sort((a,b)=>b-a),
  big=sizes.find(s=>sizes.filter(o=>Math.abs(o-s)<=s*.03).length>=3)||sizes[0]||0;
 const items=all.filter(t=>(t.size||0)>=big*.92);
 const lines=key=>{const out=[];for(const t of items.slice().sort((a,b)=>a.ring[key]-b.ring[key])){const l=out.find(o=>Math.abs(o.at-t.ring[key])<=3);if(l)l.items.push(t);else out.push({at:t.ring[key],items:[t]})}
  return out.map(l=>{const n=new Map();for(const t of l.items)n.set(t.str,(n.get(t.str)||0)+1);
   const own=l.items.filter(t=>n.get(t.str)===1);return{at:Math.round(l.at*10)/10,items:own.map(t=>({name:String(t.str).trim().toUpperCase(),pt:Math.round((key==="y"?t.ring.x:t.ring.y)*10)/10}))}}).filter(l=>l.items.length>=4)};
 const rows=lines("y"),cols=lines("x");
 return rows.length&&cols.length?{rows,cols}:null
}
// A building beside the new one on a plan (ИР-71535 АР ч.1 л.5 «План кровли»: «Существующее здание цеха ММА» west of «01»,
// its roof drawn with breaks — «72000» twice in 190 pt): the label, the level marks of its roofs («+12,000», «15,850»,
// «+20,080», «+24,200» — the eaves at its outer rows, the ridge on the middle one) and the chains of dimensions under the
// plan (the ticks — short strokes at 45° on one line — and the numbers between them): src/ai-montage-plan.js puts the
// building on the grid by its axes, the lengths through the breaks by the numbers, as one block (the engineer, 11.11.2026:
// «существующее здание показать одним элементом на схеме»).
function existingPlan({segments=[],texts=[]}={}){
 // (its roofs on the plan of the roof only: the plan of the floor names it too — ч.1 л.4, marks of floors there)
 if(!texts.some(t=>horizontalText(t)&&/^\s*План\s+кровл/iu.test(String(t.str))))return null;
 const label=texts.find(t=>horizontalText(t)&&/существующ\S*\s+здани/iu.test(String(t.str)));if(!label)return null;
 const levels=texts.filter(t=>horizontalText(t)&&/^\s*[+−-]?\d{1,2},\d{3}\s*$/u.test(String(t.str))).map(t=>{const s=String(t.str).trim(),v=Math.round(Number(s.replace(/[+−-]/u,"").replace(",","."))*1000);
  return{v:/^[−-]/u.test(s)?-v:v,x0:Math.round(t.x*10)/10,x1:Math.round((t.x+(t.width||0))*10)/10,y:Math.round(t.y*10)/10}});
 const ticks=[];for(const s of segments){const dx=s.b.x-s.a.x,dy=s.b.y-s.a.y,L=Math.hypot(dx,dy);if(L<4||L>20||Math.abs(Math.abs(dx)-Math.abs(dy))>L*.15)continue;
  ticks.push({x:(s.a.x+s.b.x)/2,y:(s.a.y+s.b.y)/2})}
 const rows=[];for(const k of ticks.sort((a,b)=>a.y-b.y)){const r=rows.find(o=>Math.abs(o.y-k.y)<=1);if(r)r.xs.push(k.x);else rows.push({y:k.y,xs:[k.x]})}
 const nums=texts.filter(t=>horizontalText(t)&&/^\s*\d{3,6}\s*$/.test(String(t.str)));
 const chains=rows.map(r=>{const xs=[...new Set(r.xs.map(x=>Math.round(x*10)/10))].sort((a,b)=>a-b).filter((x,i,a)=>!i||x-a[i-1]>1.5);
  const dims=nums.filter(t=>t.y<=r.y+1&&t.y>=r.y-14).map(t=>({v:Number(String(t.str).trim()),x:Math.round((t.x+(t.width||0)/2)*10)/10}));
  return{y:Math.round(r.y*10)/10,ticks:xs,dims}}).filter(c=>c.ticks.length>=2&&c.dims.length);
 return{label:{str:String(label.str).trim(),x:Math.round(label.x),y:Math.round(label.y)},levels,chains}
}
// Doors, gates and windows of the plan (ИР-71535 АР ч.1 л.10 «План на отм. 0,000»: Д-1…Д-7, В-4, В-5, В-7, ОК-3 in the
// partitions, shown on no facade): each label «Д-4» with its point, the way it is written (along its wall) and the gaps
// in the wall lines beside it — the openings — on that side: the line of the wall (its faces, pt across) and the gaps
// along it. The plan places them by its axes (src/ai-montage-plan.js). Only within the axes of the plan (planAxes): the
// small plans beside it and the tables are not it.
function planOpenings({segments=[],texts=[]}={},axes){
 if(!axes)return[];
 const xs=axes.rows.flatMap(r=>r.items.map(i=>i.pt)),ys=axes.cols.flatMap(c=>c.items.map(i=>i.pt));
 const box={x0:Math.min(...xs)-20,x1:Math.max(...xs)+20,y0:Math.min(...ys)-20,y1:Math.max(...ys)+20};
 const H=[],V=[];
 for(const g of segments){const dx=Math.abs(g.a.x-g.b.x),dy=Math.abs(g.a.y-g.b.y);
  if(dy<=.3&&dx>=1.5)H.push({at:(g.a.y+g.b.y)/2,lo:Math.min(g.a.x,g.b.x),hi:Math.max(g.a.x,g.b.x)});
  else if(dx<=.3&&dy>=1.5)V.push({at:(g.a.x+g.b.x)/2,lo:Math.min(g.a.y,g.b.y),hi:Math.max(g.a.y,g.b.y)})}
 const out=[],frags=[];
 for(const t of texts){const m=/^\s*(Д|В|ОК|ВтА)\s*-\s*(\d{1,2}[а-я]?)\s*$/u.exec(String(t.str));if(!m)continue;
  const b=textBox(t);
  // (a mark outside the axes of the plan — on a fragment drawn beside it at its own scale, ИР-71535 ч.1 л.10 «Фрагмент
  // плана на отм. −0,050» with Д-5 and two Д-1 of the washrooms: brought onto the plan below — fragmentMap)
  if(b.cx<box.x0||b.cx>box.x1||b.cy<box.y0||b.cy>box.y1){if(b.cx<box.x0-60||b.cx>box.x1+60||b.cy<box.y0-60||b.cy>box.y1+60)frags.push({mark:m[1]+"-"+m[2],b});continue}
  seat(m[1]+"-"+m[2],b)}
 // (the fragment: the same doors are drawn on the plan without their marks, at its scale — the fragment is laid on the
 // plan by an axis it shares with it, its scale against the plan's by the dimensions, and the place along by its own lines
 // on the plan's; the mark then stands there and finds its wall and its gap as on the plan. Not laid — said, not placed)
 if(frags.length){const map=fragmentMap({segments,texts},axes,box,frags.map(f=>f.b));
  for(const f of frags){if(!map){out.push({mark:f.mark,x:Math.round(f.b.cx*10)/10,y:Math.round(f.b.cy*10)/10,fragment:true});continue}
   const q=map(f.b.cx,f.b.cy);seat(f.mark,{...f.b,cx:q.x,cy:q.y},{fragment:[Math.round(f.b.cx*10)/10,Math.round(f.b.cy*10)/10]})}}
 return out;
 function seat(mark,b,extra){
  const along=b.angle===0,lines=along?H:V,c=along?b.cx:b.cy,q=along?b.cy:b.cx;
  // (the wall: the nearest line along the label within 14 pt across, running within 40 pt of it along; its other face
  // 1…8 pt off — 100…400 mm at 1:50)
  // (a mark brought from a fragment stands only near its wall, not by it as written: the nearest line with a gap of a door
  // — 8…60 pt between its pieces, 600 mm and more at 1:200 — within 40 pt; ИР-71535 л.10 the lower Д-1 of the washrooms by the corner strokes of the
  // outer wall)
  const cand=lines.filter(l=>Math.abs(l.at-q)<=14&&l.lo<=c+40&&l.hi>=c-40&&l.hi-l.lo>=3).sort((p,r)=>Math.abs(p.at-q)-Math.abs(r.at-q));
  const gapped=l=>{const ps=lines.filter(o=>Math.abs(o.at-l.at)<=.4&&o.hi>=c-80&&o.lo<=c+80).sort((p,r)=>p.lo-r.lo);let end=null;
   for(const o of ps){if(end!==null&&o.lo-end>=8&&o.lo-end<=60&&o.lo>=c-40&&end<=c+40)return true;end=end===null?o.hi:Math.max(end,o.hi)}return false};
  const near=(extra&&extra.fragment?cand.find(gapped):null)||cand[0];
  if(!near){out.push({mark,x:Math.round(b.cx*10)/10,y:Math.round(b.cy*10)/10,along:along?"x":"y",...(extra||{})});return}
  const twin=lines.filter(l=>l!==near&&Math.abs(l.at-near.at)>=1&&Math.abs(l.at-near.at)<=8&&l.lo<=c+40&&l.hi>=c-40&&l.hi-l.lo>=3).sort((p,r)=>Math.abs(Math.abs(p.at-near.at)-3)-Math.abs(Math.abs(r.at-near.at)-3))[0];
  // (the gaps of that face within 60 pt of the label: between its pieces)
  const ps=lines.filter(l=>Math.abs(l.at-near.at)<=.4&&l.hi>=c-80&&l.lo<=c+80).sort((p,r)=>p.lo-r.lo),gaps=[];
  let end=null;for(const l of ps){if(end!==null&&l.lo-end>=3)gaps.push([Math.round(end*10)/10,Math.round(l.lo*10)/10]);end=end===null?l.hi:Math.max(end,l.hi)}
  // (the faces of the wall itself: its long lines — 25 pt and more — within 10 pt of the nearest of them; a door frame or
  // a leaf drawn beside is short. ИР-71535 ч.1 л.10 the partition П-1 of 280 at «Д-1»: 2080,3 · 2084,8 · 2088,2 — the
  // frame line 2076,8 was taken for a face)
  const longs=lines.filter(l=>Math.abs(l.at-q)<=20&&l.hi-l.lo>=25&&l.lo<=c+60&&l.hi>=c-60).sort((p,r)=>Math.abs(p.at-q)-Math.abs(r.at-q));
  const body=longs.length?longs.filter(l=>Math.abs(l.at-longs[0].at)<=10).map(l=>l.at):[];
  // (how far that wall runs: the pieces of its face in one line with the nearest, joined over breaks of up to 4 pt and over
  // the gap of this opening — the wall the door stands in, to draw it: the engineer, 12.11.2026 «тут тоже какие-то двери
  // и перегородки» — inner doors stood alone on the floor)
  const runOf=at=>{const face=lines.filter(l=>Math.abs(l.at-at)<=.4&&l.hi-l.lo>=3).sort((p,r)=>p.lo-r.lo),runs=[];
   for(const l of face){const r=runs[runs.length-1];if(r&&l.lo-r[1]<=4)r[1]=Math.max(r[1],l.hi);else runs.push([l.lo,l.hi])}
   const side=runs.filter(r=>r[1]>=c-70&&r[0]<=c+70),run=side.length?[Math.round(Math.min(...side.map(r=>r[0]))*10)/10,Math.round(Math.max(...side.map(r=>r[1]))*10)/10]:null;
   return run&&run[1]-run[0]>=20?run:null};
  // (the nearest line a short stroke of the door frame — the nearest of the long lines of the wall's body)
  const run=runOf(near.at)||(body.length?runOf(body.reduce((b,v)=>Math.abs(v-near.at)<Math.abs(b-near.at)?v:b)):null);
  out.push({mark,x:Math.round(b.cx*10)/10,y:Math.round(b.cy*10)/10,along:along?"x":"y",...(extra||{}),
   wall:[Math.round(near.at*10)/10,...(twin?[Math.round(twin.at*10)/10]:[])],...(body.length>1&&Math.max(...body)-Math.min(...body)>=2?{body:[Math.round(Math.min(...body)*10)/10,Math.round(Math.max(...body)*10)/10]}:{}),gaps:gaps.filter(g=>g[1]>=c-60&&g[0]<=c+60),...(run?{run}:{})})}
}
// The scale of a drawing by its dimensions (millimetres in a point): of the dimension lines within it — the ticks, short
// strokes at 45° on one line, and a number between two of them — the ratio of the number to their span, the commonest
// half-millimetre and the mean of its ratios (ИР-71535 АР ч.1 л.10: the plan 35,3 — 1:100, its fragment 17,6 — 1:50).
function dimScale(segments,texts,inside){const ticks=[];for(const s of segments){const dx=s.b.x-s.a.x,dy=s.b.y-s.a.y,L=Math.hypot(dx,dy);if(L<3||L>20||Math.abs(Math.abs(dx)-Math.abs(dy))>L*.15)continue;
   const x=(s.a.x+s.b.x)/2,y=(s.a.y+s.b.y)/2;if(inside(x,y))ticks.push({x,y})}
  const rows=[];for(const k of ticks.sort((a,b)=>a.y-b.y)){const r=rows.find(o=>Math.abs(o.y-k.y)<=1);if(r)r.xs.push(k.x);else rows.push({y:k.y,xs:[k.x]})}
  const nums=texts.filter(t=>horizontalText(t)&&/^\s*\d{2,6}\s*$/.test(String(t.str))&&inside(t.x,t.y)),votes=new Map();
  for(const r of rows){const xs=[...new Set(r.xs.map(x=>Math.round(x*10)/10))].sort((a,b)=>a-b);
   for(let i=1;i<xs.length;i++){const d=xs[i]-xs[i-1],c=(xs[i]+xs[i-1])/2;if(d<4)continue;
    const n=nums.find(t=>Math.abs(t.x+(t.width||0)/2-c)<d/2&&t.y<=r.y+1&&t.y>=r.y-10);if(!n)continue;
    const q=Number(String(n.str).trim())/d,v=Math.round(q*2)/2;if(v>=5){if(!votes.has(v))votes.set(v,[]);votes.get(v).push(q)}}}
  // (and the upright chains — the numbers written along them, to the left: a small plan with its sizes up the side,
  // «План перекрытия помещений на отм. +3,500» of л.10)
  const cols=[];for(const k of ticks.slice().sort((a,b)=>a.x-b.x)){const r=cols.find(o=>Math.abs(o.x-k.x)<=1);if(r)r.ys.push(k.y);else cols.push({x:k.x,ys:[k.y]})}
  const up=texts.filter(t=>!horizontalText(t)&&/^\s*\d{2,6}\s*$/.test(String(t.str))&&inside(t.x,t.y)).map(t=>({t,b:textBox(t)}));
  for(const r of cols){const ys=[...new Set(r.ys.map(y=>Math.round(y*10)/10))].sort((a,b)=>a-b);
   for(let i=1;i<ys.length;i++){const d=ys[i]-ys[i-1],c=(ys[i]+ys[i-1])/2;if(d<4)continue;
    const n=up.find(o=>Math.abs(o.b.cy-c)<d/2&&o.b.cx<=r.x+1&&o.b.cx>=r.x-10);if(!n)continue;
    const q=Number(String(n.t.str).trim())/d,v=Math.round(q*2)/2;if(v>=5){if(!votes.has(v))votes.set(v,[]);votes.get(v).push(q)}}}
  // (the commonest half-millimetre, then the mean of its ratios — 35,3 on л.10, not 35,5)
  const best=[...votes].sort((a,b)=>b[1].length-a[1].length)[0];return best&&best[1].length>=3?best[1].reduce((a,b)=>a+b,0)/best[1].length:null
}
// Sanitary fixtures of a plan (ИР-71535 АР ч.1 л.10 «Фрагмент плана на отм. −0,050»: the washroom by О8 — 3 washbasins on
// its wall, 4 urinals, 4 toilets in their cubicles, a sink; the general data: «4 унитаза, 4 писсуара и 3 умывальника»; the
// engineer, 13.11.2026 «Унитазы, раковины … что-то из этого есть?»): each is drawn as an outline of curves — arcs broken
// into strokes of a few points — with the straight edges of its back. Taken: the thin strokes up to 35 pt joined end to
// end into one outline of 12 strokes and more, 250…1000 mm across and 220 mm and more the other way, not a circle (the
// bubbles of the nodes and the rooms, a mark of a text in them), the outlines lying over one another — one fixture. Its
// back — a line of a wall (1,5 m and more, or 600 mm and more and 0,7 pt thick) along its side within 400 mm (a toilet stands off it by its cistern); its depth — off that wall, its width —
// along. A toilet deeper than wide by a tenth (449 × 307), a washbasin a third wider than deep (601 × 400), an urinal wider
// a little (377 × 322), a square one a sink (398 × 398). k — the millimetres in a point of that drawing.
function fixtureShapes(segments,texts,inside,k){
 if(!k)return[];
 const S=segments.filter(g=>{const L=Math.hypot(g.b.x-g.a.x,g.b.y-g.a.y);return L>.05&&L<35&&(g.w||0)<.6&&inside((g.a.x+g.b.x)/2,(g.a.y+g.b.y)/2)});
 const key=q=>Math.round(q.x*5)+","+Math.round(q.y*5),adj=new Map();
 S.forEach((g,i)=>{for(const q of [g.a,g.b]){const kk=key(q);if(!adj.has(kk))adj.set(kk,[]);adj.get(kk).push(i)}});
 const seen=new Set(),shapes=[];
 for(let i=0;i<S.length;i++){if(seen.has(i))continue;const st=[i],ch=[];seen.add(i);
  while(st.length){const j=st.pop();ch.push(j);for(const q of [S[j].a,S[j].b])for(const n of adj.get(key(q))||[])if(!seen.has(n)){seen.add(n);st.push(n)}}
  const pts=ch.flatMap(j=>[S[j].a,S[j].b]),xs=pts.map(q=>q.x),ys=pts.map(q=>q.y);
  const x0=Math.min(...xs),x1=Math.max(...xs),y0=Math.min(...ys),y1=Math.max(...ys),w=(x1-x0)*k,h=(y1-y0)*k;
  shapes.push({n:ch.length,x0,x1,y0,y1,w,h,pts,box:ch.length>=4&&ch.every(j=>Math.abs(S[j].a.x-S[j].b.x)<=.3||Math.abs(S[j].a.y-S[j].b.y)<=.3)})}
 // (a circle or an arc of one — a bubble, its part cut by a line, the swing of a door: all its points within 4 % of the
 // circle fitted to them — least squares)
 const circle=c=>{const P=c.pts,n=P.length;let sx=0,sy=0;for(const q of P){sx+=q.x;sy+=q.y}const mx=sx/n,my=sy/n;
  let suu=0,svv=0,suv=0,suuu=0,svvv=0,suvv=0,svuu=0;for(const q of P){const u=q.x-mx,v=q.y-my;suu+=u*u;svv+=v*v;suv+=u*v;suuu+=u*u*u;svvv+=v*v*v;suvv+=u*v*v;svuu+=v*u*u}
  const det=suu*svv-suv*suv;if(Math.abs(det)<1e-9)return false;const a=(suuu+suvv)/2,b=(svvv+svuu)/2,uc=(a*svv-b*suv)/det,vc=(b*suu-a*suv)/det;
  const R=Math.sqrt(uc*uc+vc*vc+(suu+svv)/n);if(!(R>0&&P.every(q=>Math.abs(Math.hypot(q.x-mx-uc,q.y-my-vc)-R)<=R*.04)))return false;
  // (a whole circle, or an arc whose centre is at its edge or beyond — a half of a bubble, a quarter of a swing; an urinal
  // drawn as more than a half of a circle against its wall keeps its centre inside)
  const X=mx+uc,Y=my+vc,W=c.x1-c.x0,H=c.y1-c.y0;return Math.abs(W-H)<=Math.max(W,H)*.04||X<c.x0+W*.1||X>c.x1-W*.1||Y<c.y0+H*.1||Y>c.y1-H*.1};
 const seeds=shapes.filter(c=>c.n>=12&&Math.max(c.w,c.h)>=250&&Math.max(c.w,c.h)<=1000&&Math.min(c.w,c.h)>=220&&!circle(c));
 const parts=shapes.filter(c=>Math.min(c.w,c.h)>=100&&Math.max(c.w,c.h)<=1000&&Math.max(c.w,c.h)<=Math.min(c.w,c.h)*3&&!circle(c));
 const over=(a,b)=>Math.min(a.x1,b.x1)-Math.max(a.x0,b.x0)>0&&Math.min(a.y1,b.y1)-Math.max(a.y0,b.y0)>0;
 const groups=[];
 for(const c of seeds.sort((a,b)=>b.w*b.h-a.w*a.h)){const g=groups.find(o=>over(o,c));if(g){g.x0=Math.min(g.x0,c.x0);g.x1=Math.max(g.x1,c.x1);g.y0=Math.min(g.y0,c.y0);g.y1=Math.max(g.y1,c.y1);g.pts.push(...c.pts)}else groups.push({x0:c.x0,x1:c.x1,y0:c.y0,y1:c.y1,pts:c.pts.slice()})}
 // (a part of it — mostly within it: a leaf of a cubicle door swinging over a toilet is not)
 const within=(g,c)=>(Math.min(c.x1,g.x1)-Math.max(c.x0,g.x0))*(Math.min(c.y1,g.y1)-Math.max(c.y0,g.y0))>=(c.x1-c.x0)*(c.y1-c.y0)*.6;
 for(const g of groups)for(const c of parts)if(over(g,c)&&within(g,c)&&(c.x1-c.x0)*(c.y1-c.y0)<=(g.x1-g.x0)*(g.y1-g.y0)*1.2){g.x0=Math.min(g.x0,c.x0);g.x1=Math.max(g.x1,c.x1);g.y0=Math.min(g.y0,c.y0);g.y1=Math.max(g.y1,c.y1)}
 // (the cistern of a toilet drawn apart beside its bowl — a box of straight strokes within 100 mm of the outline, beside it on half of its side)
 for(const g of groups)for(const c of parts){if(!c.box||over(g,c))continue;const gx=Math.max(c.x0-g.x1,g.x0-c.x1),gy=Math.max(c.y0-g.y1,g.y0-c.y1),lim=100/k;
  const sideX=gx>=0&&gx<=lim&&Math.min(c.y1,g.y1)-Math.max(c.y0,g.y0)>=(c.y1-c.y0)*.5,sideY=gy>=0&&gy<=lim&&Math.min(c.x1,g.x1)-Math.max(c.x0,g.x0)>=(c.x1-c.x0)*.5;
  if((sideX||sideY)&&(c.x1-c.x0)*(c.y1-c.y0)<=(g.x1-g.x0)*(g.y1-g.y0)*.8){g.x0=Math.min(g.x0,c.x0);g.x1=Math.max(g.x1,c.x1);g.y0=Math.min(g.y0,c.y0);g.y1=Math.max(g.y1,c.y1)}}
 // (a mark of text inside — a bubble, a stamp; not a fixture)
 const named=g=>texts.some(t=>{const b=textBox(t);return b.cx>g.x0&&b.cx<g.x1&&b.cy>g.y0&&b.cy<g.y1&&/[0-9A-Za-zА-Яа-я]/u.test(String(t.str))});
 const walls=segments.filter(g=>((g.w||0)>=.7&&Math.hypot(g.b.x-g.a.x,g.b.y-g.a.y)*k>=600||Math.hypot(g.b.x-g.a.x,g.b.y-g.a.y)*k>=1500)&&(Math.abs(g.a.x-g.b.x)<=.3||Math.abs(g.a.y-g.b.y)<=.3));
 const out=[];

 // (crossed by a line of a wall — a bubble on a corner; a slanted straight stroke in it of 40 % of its size — the leaf of a
 // door with its swing)
 const crossed=g=>{const ix0=g.x0+(g.x1-g.x0)*.15,ix1=g.x1-(g.x1-g.x0)*.15,iy0=g.y0+(g.y1-g.y0)*.15,iy1=g.y1-(g.y1-g.y0)*.15;
  return walls.some(l=>Math.abs(l.a.y-l.b.y)<=.3?l.a.y>iy0&&l.a.y<iy1&&Math.min(l.a.x,l.b.x)<ix1&&Math.max(l.a.x,l.b.x)>ix0:l.a.x>ix0&&l.a.x<ix1&&Math.min(l.a.y,l.b.y)<iy1&&Math.max(l.a.y,l.b.y)>iy0)};
 const leaf=g=>{const m=Math.max(g.x1-g.x0,g.y1-g.y0)*.4;return segments.some(l=>{const dx=Math.abs(l.b.x-l.a.x),dy=Math.abs(l.b.y-l.a.y);
  return dx>.3&&dy>.3&&Math.hypot(dx,dy)>=m&&Math.min(l.a.x,l.b.x)>=g.x0-.5&&Math.max(l.a.x,l.b.x)<=g.x1+.5&&Math.min(l.a.y,l.b.y)>=g.y0-.5&&Math.max(l.a.y,l.b.y)<=g.y1+.5})};
 for(const g of groups){if(named(g)||circle(g)||crossed(g)||leaf(g))continue;const tol=400/k;
  const dist=n=>{const o=n[0]==="y"?"h":"v",at=n==="y-"?g.y0:n==="y+"?g.y1:n==="x-"?g.x0:g.x1;
   const d=walls.filter(l=>o==="h"?Math.abs(l.a.y-l.b.y)<=.3&&Math.min(Math.max(l.a.x,l.b.x),g.x1)-Math.max(Math.min(l.a.x,l.b.x),g.x0)>=(g.x1-g.x0)*.5:Math.abs(l.a.x-l.b.x)<=.3&&Math.min(Math.max(l.a.y,l.b.y),g.y1)-Math.max(Math.min(l.a.y,l.b.y),g.y0)>=(g.y1-g.y0)*.5)
    .map(l=>o==="h"?(n==="y-"?at-l.a.y:l.a.y-at):(n==="x-"?at-l.a.x:l.a.x-at)).filter(v=>v>=-1&&v<=tol);
   return d.length?Math.min(...d):Infinity};
  // (its own straight back — the cistern of a toilet, the back of a washbasin: the side of the outline with straight strokes
  // along it on 40 % of it and more; an outline longer one way by a fifth — at one of its short ends (a toilet); else the
  // side nearest a wall. A wall within 400 mm of the back always — a fixture stands at a wall)
  const on=(n)=>{const h=n[0]==="y",at=n==="y-"?g.y0:n==="y+"?g.y1:n==="x-"?g.x0:g.x1,len=h?g.x1-g.x0:g.y1-g.y0;
   return segments.filter(l=>(l.w||0)<.6&&(h?Math.abs(l.a.y-l.b.y)<=.3&&Math.abs(l.a.y-at)<=1&&Math.min(l.a.x,l.b.x)>=g.x0-.5&&Math.max(l.a.x,l.b.x)<=g.x1+.5:Math.abs(l.a.x-l.b.x)<=.3&&Math.abs(l.a.x-at)<=1&&Math.min(l.a.y,l.b.y)>=g.y0-.5&&Math.max(l.a.y,l.b.y)<=g.y1+.5))
    .reduce((t,l)=>t+Math.hypot(l.b.x-l.a.x,l.b.y-l.a.y),0)/len};
  const W=g.x1-g.x0,Hh=g.y1-g.y0,all=["y-","y+","x-","x+"].map(n=>({n,f:on(n),d:dist(n)}));
  const straight=all.slice().sort((p,q)=>q.f-p.f)[0];
  let side=null;
  if(straight.f>=.4)side=straight;
  else if(Math.max(W,Hh)>=Math.min(W,Hh)*1.2){const ends=all.filter(o=>W>Hh?o.n[0]==="x":o.n[0]==="y").sort((p,q)=>p.d-q.d);side=ends[0]}
  else side=all.slice().sort((p,q)=>p.d-q.d)[0];
  if(!side||side.d===Infinity)continue;
  const across=side.n[0]==="x",depth=(across?g.x1-g.x0:g.y1-g.y0)*k,width=(across?g.y1-g.y0:g.x1-g.x0)*k;
  const kind=depth>=width*1.1?"toilet":width>=depth*1.3?"washbasin":width>=depth*1.05?"urinal":"sink";
  out.push({kind,x:Math.round((g.x0+g.x1)/2*10)/10,y:Math.round((g.y0+g.y1)/2*10)/10,back:side.n,width_mm:Math.round(width),depth_mm:Math.round(depth)})}
 return out
}
// The covering of the floor by colours on the plan of the floors (ИР-71535 АР ч.2 л.29 «План типов полов и внутренней
// отделки стен и перегородок»; the engineer, 13.11.2026: «он не в км должен быть, а в АР»): the coloured areas of the
// sheet (geometry.fills, src/ai-scheme-geometry.js) within the axes of the plan, each by the line of «Условные
// обозначения …» whose sample has its colour — «RAL 3020 - красный, площадь покрытия 651,63 м2» → 3020, «бесцветный» →
// grey; an area of a colour the legend lacks is not a covering. Points of the plan; null — no such plan or no legend.
function planFloor({fills=[],texts=[]}={},axes){
 if(!axes||!fills.length||!texts.some(t=>/^\s*План\s+(?:типов\s+)?пол(?:ов|а)(?:\s|$)/iu.test(String(t.str))))return null;
 const xs=axes.rows.flatMap(r=>r.items.map(i=>i.pt)),ys=axes.cols.flatMap(c=>c.items.map(i=>i.pt));if(xs.length<2||ys.length<2)return null;
 const box={x0:Math.min(...xs)-60,x1:Math.max(...xs)+60,y0:Math.min(...ys)-60,y1:Math.max(...ys)+60};
 const inP=f=>f.box[0]>=box.x0&&f.box[2]<=box.x1&&f.box[1]>=box.y0&&f.box[3]<=box.y1;
 const keys=new Map(),legend=[];
 for(const t of texts){const s=String(t.str);if(!/площадь\s+покрытия|^\s*-?\s*бесцветн/iu.test(s))continue;
  const k=(ralCodes(s)[0]||"").replace(/\D/g,"")||(/бесцветн/iu.test(s)?"grey":"");if(!k)continue;
  const sw=fills.filter(f=>!inP(f)&&f.box[2]<=t.x+2&&f.box[2]>=t.x-90&&t.y>=f.box[1]-3&&t.y<=f.box[3]+6&&f.box[2]-f.box[0]<=120&&f.box[3]-f.box[1]<=80).sort((a,b)=>b.box[2]-a.box[2])[0];
  if(!sw)continue;if(!keys.has(sw.c))keys.set(sw.c,k);
  const a=/площадь\s+покрытия\s+(\d+(?:[,.]\d+)?)/iu.exec(s);legend.push({key:k,text:s.replace(/^\s*-\s*/u,"").replace(/\s+/g," ").trim().slice(0,120),...(a?{area_m2:Number(a[1].replace(",","."))}:{})})}
 if(!keys.size)return null;
 const areas=fills.filter(f=>inP(f)&&keys.has(f.c)).map(f=>({key:keys.get(f.c),rings:f.rings}));
 return areas.length?{areas,legend}:null
}
// The coloured areas of a plan in cells (planFloor on the grid — src/ai-montage-plan.js): polys [{key, q: [[x, y]…]}], mm;
// a cell of C mm is of the area its middle lies in, a later area over an earlier; the cells of one colour of a row in
// runs, equal runs of the rows after merged — [key, x0, y0, x1, y1], mm.
function floorZones(polys,C=150){
 if(!polys.length)return[];
 const X0=Math.floor(Math.min(...polys.flatMap(o=>o.q.map(v=>v[0])))/C),Y0=Math.floor(Math.min(...polys.flatMap(o=>o.q.map(v=>v[1])))/C),X1=Math.ceil(Math.max(...polys.flatMap(o=>o.q.map(v=>v[0])))/C),Y1=Math.ceil(Math.max(...polys.flatMap(o=>o.q.map(v=>v[1])))/C);
 const W=X1-X0,H=Y1-Y0;if(W<=0||H<=0||W*H>4e6)return[];
 const keys=[...new Set(polys.map(o=>o.key))],cell=new Uint8Array(W*H);
 for(const o of polys){const k=keys.indexOf(o.key)+1,ys=o.q.map(v=>v[1]),j0=Math.max(0,Math.floor(Math.min(...ys)/C)-Y0),j1=Math.min(H-1,Math.ceil(Math.max(...ys)/C)-Y0);
  for(let j=j0;j<=j1;j++){const y=(j+Y0+.5)*C,xs=[];
   for(let i=0;i<o.q.length;i++){const a=o.q[i],b=o.q[(i+1)%o.q.length];if(a[1]<=y!==b[1]<=y)xs.push(a[0]+(y-a[1])*(b[0]-a[0])/(b[1]-a[1]))}
   xs.sort((a,b)=>a-b);
   for(let n=0;n+1<xs.length;n+=2)for(let i=Math.max(0,Math.ceil(xs[n]/C-.5)-X0);i<W&&(i+X0+.5)*C<xs[n+1];i++)cell[j*W+i]=k}}
 const zones=[],open=new Map();
 for(let j=0;j<=H;j++){const now=new Map();
  if(j<H)for(let i=0;i<W;){const k=cell[j*W+i];if(!k){i++;continue}let e=i;while(e<W&&cell[j*W+e]===k)e++;const id=k+":"+i+":"+e;now.set(id,open.get(id)||{k,i,e,j});i=e}
  for(const [id,z] of open)if(!now.has(id))zones.push([keys[z.k-1],(z.i+X0)*C,(z.j+Y0)*C,(z.e+X0)*C,(j+Y0)*C]);
  open.clear();for(const [id,z] of now)open.set(id,z)}
 return zones
}
// The fixtures of the plan (fixtureShapes) — those of the plan itself and of a fragment beside it laid on the plan
// (fragmentMap: the fragment's in place of the plan's own where it lies, drawn larger there). Points of the plan.
function planFixtures({segments=[],texts=[]}={},axes){
 if(!axes)return[];
 const xs=axes.rows.flatMap(r=>r.items.map(i=>i.pt)),ys=axes.cols.flatMap(c=>c.items.map(i=>i.pt));
 const box={x0:Math.min(...xs)-20,x1:Math.max(...xs)+20,y0:Math.min(...ys)-20,y1:Math.max(...ys)+20};
 const inP=(x,y)=>x>=box.x0&&x<=box.x1&&y>=box.y0&&y<=box.y1;
 let own=fixtureShapes(segments,texts,inP,dimScale(segments,texts,inP));
 // (a fragment: under its title «Фрагмент плана …» outside the plan, not the stamp — 600 pt down, 300 pt each way)
 const H=Math.max(...segments.map(g=>Math.max(g.a.y,g.b.y)),0);
 for(const t of texts){if(!horizontalText(t)||!/^\s*Фрагмент\s+плана/iu.test(String(t.str)))continue;const b=textBox(t);if(inP(b.cx,b.cy)||b.cy>H-150)continue;
  const inF=(x,y)=>!inP(x,y)&&x>=b.cx-300&&x<=b.cx+300&&y>=b.cy&&y<=b.cy+600;
  const f=fixtureShapes(segments,texts,inF,dimScale(segments,texts,inF));if(!f.length)continue;
  const map=fragmentMap({segments,texts},axes,box,f.map(o=>({cx:o.x,cy:o.y})));if(!map)continue;
  const m=f.map(o=>{const q=map(o.x,o.y);return{...o,x:Math.round(q.x*10)/10,y:Math.round(q.y*10)/10,fragment:[o.x,o.y]}});
  const lo={x:Math.min(...m.map(o=>o.x))-15,X:Math.max(...m.map(o=>o.x))+15,y:Math.min(...m.map(o=>o.y))-15,Y:Math.max(...m.map(o=>o.y))+15};
  own=own.filter(o=>o.x<lo.x||o.x>lo.X||o.y<lo.y||o.y>lo.Y).concat(m)}
 return own
}
// The slabs over rooms (ИР-71535 АР ч.1 л.10 «План перекрытия помещений на отм. +3,500» — the washroom by О8 between
// «Б» and «В», «… +4,250» — rooms by the цех ММА; «Плита перекрытия см. листы КМ 3-25, КЖ»): under each such title the mark
// of its level in a box («+3,500»), the room it covers — the faces of its walls nearest the mark on the four sides (lines
// 40 pt and longer, 0,8 pt thick and thicker — the dashed lines of the slab's parts are not), laid on the plan by
// fragmentMap (an axis both name, the lines on the plan's). {level_mm, rect:[x0,y0,x1,y1] — points of the plan}.
function planSlabs({segments=[],texts=[]}={},axes){
 if(!axes)return[];
 const xs=axes.rows.flatMap(r=>r.items.map(i=>i.pt)),ys=axes.cols.flatMap(c=>c.items.map(i=>i.pt));
 const box={x0:Math.min(...xs)-20,x1:Math.max(...xs)+20,y0:Math.min(...ys)-20,y1:Math.max(...ys)+20};
 const inP=(x,y)=>x>=box.x0&&x<=box.x1&&y>=box.y0&&y<=box.y1,out=[];
 for(const t of texts){if(!horizontalText(t))continue;const m=/^\s*План\s+перекрытия\s+помещений\s+на\s+отм\s*\.?\s*([+−-]?\d+,\d{3})/iu.exec(String(t.str));if(!m)continue;
  const tb=textBox(t);if(inP(tb.cx,tb.cy))continue;const lv=m[1].replace(/[+−-]/u,"").replace(/\s/g,"");
  const lab=texts.filter(q=>String(q.str).replace(/\s/g,"").replace(/^\+/,"")===lv).map(q=>textBox(q)).filter(q=>q.cy>tb.cy&&q.cy<tb.cy+450&&Math.abs(q.cx-tb.cx)<400).sort((a,b)=>Math.hypot(a.cx-tb.cx,a.cy-tb.cy)-Math.hypot(b.cx-tb.cx,b.cy-tb.cy))[0];
  if(!lab)continue;const cx=lab.cx,cy=lab.cy;
  const thick=segments.filter(g=>(g.w||0)>=.8);
  const vs=thick.filter(g=>Math.abs(g.a.x-g.b.x)<=.3&&Math.abs(g.a.y-g.b.y)>=40&&Math.min(g.a.y,g.b.y)<cy&&Math.max(g.a.y,g.b.y)>cy).map(g=>g.a.x);
  const hs=thick.filter(g=>Math.abs(g.a.y-g.b.y)<=.3&&Math.abs(g.a.x-g.b.x)>=40&&Math.min(g.a.x,g.b.x)<cx&&Math.max(g.a.x,g.b.x)>cx).map(g=>g.a.y);
  const hs2=x=>thick.filter(g=>Math.abs(g.a.y-g.b.y)<=.3&&Math.abs(g.a.x-g.b.x)>=40&&Math.min(g.a.x,g.b.x)<x&&Math.max(g.a.x,g.b.x)>x).map(g=>g.a.y);
  const l=Math.max(...vs.filter(x=>x<cx-5)),r=Math.min(...vs.filter(x=>x>cx+5)),u=Math.max(...hs.filter(y=>y<cy-3)),d=Math.min(...hs.filter(y=>y>cy+3));
  if(![l,r,u,d].every(Number.isFinite)||r-l>400||d-u>400)continue;
  const map=fragmentMap({segments,texts},axes,box,[{cx,cy},{cx:l,cy:u},{cx:r,cy:d}]);if(!map)continue;
  // (the slab goes on past a side of that rectangle where no wall is drawn on a part of the side 30 pt and wider — an L
  // on the plan: +4,250 along «03» between «К» and «Л», 2,4 × 5,8 m, where the ladder Л5 КМ3 л.28 lies on it with its
  // upper brackets; +4,250 by «01»–«02» between «Ж» and «К», 5,1 × 7,9 m, on the beams Б1 of КМ3 л.27 —: the arm of that width to the next wall over it)
  const arms=[];for(const [y,dir] of [[u,-1],[d,1]]){
   const cov=thick.filter(g=>Math.abs(g.a.y-g.b.y)<=.3&&Math.abs(g.a.y-y)<=1.5).map(g=>[Math.min(g.a.x,g.b.x),Math.max(g.a.x,g.b.x)]).sort((p,q)=>p[0]-q[0]);let at=l;const open=[];
   for(const [p,q] of cov){if(Math.min(p,r)-at>=30)open.push([at,Math.min(p,r)]);at=Math.max(at,q)}if(r-at>=30)open.push([at,r]);
   for(const [p,q] of open){const m=(p+q)/2,far=hs2(m).filter(v=>(v-y)*dir>10).sort((v,w)=>(v-w)*dir)[0];if(!Number.isFinite(far)||Math.abs(far-y)>400)continue;arms.push([p,Math.min(y,far),q,Math.max(y,far)])}}
  const a=map(l,u),b=map(r,d),level=Math.round(Number(lv.replace(",","."))*1000)*(/^\s*[−-]/u.test(m[1])?-1:1);
  out.push({level_mm:level,rect:[Math.round(Math.min(a.x,b.x)*10)/10,Math.round(Math.min(a.y,b.y)*10)/10,Math.round(Math.max(a.x,b.x)*10)/10,Math.round(Math.max(a.y,b.y)*10)/10],plan:[Math.round(l*10)/10,Math.round(u*10)/10,Math.round(r*10)/10,Math.round(d*10)/10]});
  for(const q of arms){const e=map(q[0],q[1]),f=map(q[2],q[3]),R=v=>Math.round(v*10)/10;out.push({level_mm:level,arm:true,rect:[R(Math.min(e.x,f.x)),R(Math.min(e.y,f.y)),R(Math.max(e.x,f.x)),R(Math.max(e.y,f.y))],plan:q.map(R)})}}
 return out
}
// A fragment of a plan drawn beside it at its own scale (ИР-71535 АР ч.1 л.10 «Фрагмент плана на отм. −0,050», 1:50, beside
// the plan of 1:100): the way from its points to the plan's — x' = X + (x − x0)·k. k — the plan's millimetres in a point
// against the fragment's, each the commonest ratio of a dimension number to the span of its ticks; the axis both name
// (a bubble of the fragment, «08» = «О8») — one coordinate; the other — where the fragment's long lines, so scaled, lie on
// the plan's own most (the same partitions drawn there without marks): on л.10 167 of 345 lines. null — no shared axis,
// no scale, or fewer than a fifth of its lines found.
function fragmentMap({segments=[],texts=[]}={},axes,box,points){
 if(!axes||!points.length)return null;
 const fx0=Math.min(...points.map(p=>p.cx))-120,fx1=Math.max(...points.map(p=>p.cx))+120,fy0=Math.min(...points.map(p=>p.cy))-120,fy1=Math.max(...points.map(p=>p.cy))+120;
 const inF=(x,y)=>x>=fx0&&x<=fx1&&y>=fy0&&y<=fy1,inP=(x,y)=>x>=box.x0&&x<=box.x1&&y>=box.y0&&y<=box.y1;
 const sF=dimScale(segments,texts,inF),sP=dimScale(segments,texts,inP);if(!sP)return null;const k=(sF||sP)/sP;// (no sizes of its own — the plan's scale; kept only when its lines lie on the plan's)

 // (the shared axis: a bubble of the fragment — the size of the plan's — named as an axis of the plan)
 // (the size of the plan's bubbles: the texts of its axes at their places — the numbers of the rooms in circles, 10,7 pt
 // against 12,9, are not axes: «3» of a room on the fragment)
 const sizes=[];for(const r of axes.rows)for(const i of r.items){const t=texts.find(t=>String(t.str).trim().toUpperCase()===i.name&&Math.abs(textBox(t).cx-i.pt)<=6&&Math.abs(textBox(t).cy-r.at)<=12);if(t&&t.size)sizes.push(t.size)}
 for(const c of axes.cols)for(const i of c.items){const t=texts.find(t=>String(t.str).trim().toUpperCase()===i.name&&Math.abs(textBox(t).cy-i.pt)<=6&&Math.abs(textBox(t).cx-c.at)<=12);if(t&&t.size)sizes.push(t.size)}
 sizes.sort((a,b)=>a-b);const size=sizes.length?sizes[sizes.length>>1]:0;
 const name=s=>String(s).trim().toUpperCase().replace(/^0(?=\d)/,"О");
 const rowsBy=new Map(axes.rows.flatMap(r=>r.items).map(i=>[i.name,i.pt])),colsBy=new Map(axes.cols.flatMap(c=>c.items).map(i=>[i.name,i.pt]));
 // (every bubble beside the fragment, not the plan's own — 100 pt about its axes — named as an axis of the plan; the one
 // whose lay finds the most lines wins: a mark of a node in a circle of the same size, «Б», may share a name)
 const anchors=[];
 for(const t of texts){if(!horizontalText(t)||size&&(t.size||0)<size*.92)continue;const b=textBox(t);
  if(b.cx>=box.x0-100&&b.cx<=box.x1+100&&b.cy>=box.y0-100&&b.cy<=box.y1+100)continue;if(b.cx<fx0-60||b.cx>fx1+60||b.cy<fy0-60||b.cy>fy1+100)continue;
  const n=name(t.str);let an=null;if(rowsBy.has(n)&&!colsBy.has(n))an={key:"x",f:b.cx,p:rowsBy.get(n)};else if(colsBy.has(n)&&!rowsBy.has(n))an={key:"y",f:b.cy,p:colsBy.get(n)};if(!an)continue;
  // (the axis line itself under the bubble: the long dashes within 3 pt of its centre)
  const ax=segments.filter(s=>an.key==="x"?Math.abs(s.a.x-s.b.x)<=.3&&Math.abs((s.a.x+s.b.x)/2-an.f)<=3&&Math.abs(s.a.y-s.b.y)>=8:Math.abs(s.a.y-s.b.y)<=.3&&Math.abs((s.a.y+s.b.y)/2-an.f)<=3&&Math.abs(s.a.x-s.b.x)>=8);
  if(ax.length){const v=ax.map(s=>an.key==="x"?(s.a.x+s.b.x)/2:(s.a.y+s.b.y)/2).sort((a,b)=>a-b);an.f=v[v.length>>1]}
  if(!anchors.some(o=>o.key===an.key&&Math.abs(o.f-an.f)<1&&o.p===an.p))anchors.push(an)}
 if(!anchors.length)return null;
 const H=[],V=[];
 for(const s of segments){const dx=Math.abs(s.a.x-s.b.x),dy=Math.abs(s.a.y-s.b.y),mx=(s.a.x+s.b.x)/2,my=(s.a.y+s.b.y)/2;
  if(dy<=.3&&dx>=8)H.push({at:my,lo:Math.min(s.a.x,s.b.x),hi:Math.max(s.a.x,s.b.x),f:inF(mx,my),p:inP(mx,my)});
  else if(dx<=.3&&dy>=8)V.push({at:mx,lo:Math.min(s.a.y,s.b.y),hi:Math.max(s.a.y,s.b.y),f:inF(mx,my),p:inP(mx,my)})}
 const fH=H.filter(l=>l.f),fV=V.filter(l=>l.f),pH=H.filter(l=>l.p),pV=V.filter(l=>l.p);if(fH.length+fV.length<10)return null;
 const idx=ls=>{const m=new Map();for(const l of ls){const key=Math.round(l.at);for(const q of [key-1,key,key+1]){if(!m.has(q))m.set(q,[]);m.get(q).push(l)}}return m};
 const iH=idx(pH),iV=idx(pV);
 const hit=(ix,at,lo,hi)=>(ix.get(Math.round(at))||[]).some(m=>Math.abs(m.at-at)<=.5&&Math.min(m.hi,hi)-Math.max(m.lo,lo)>=(hi-lo)*.5);
 const fx=points[0].cx,fy=points[0].cy;
 const score=(X,Y)=>{let n=0;const tx=x=>X+(x-fx)*k,ty=y=>Y+(y-fy)*k;
  for(const l of fH)if(hit(iH,ty(l.at),tx(l.lo),tx(l.hi)))n++;for(const l of fV)if(hit(iV,tx(l.at),ty(l.lo),ty(l.hi)))n++;return n};
 // (the free coordinate over the plan's span, the fixed one ±6 pt; then finer)
 let best={n:-1};
 for(const anchor of anchors){const fixed=anchor.p+(anchor.key==="x"?(fx-anchor.f):(fy-anchor.f))*k;
  const [lo,hi]=anchor.key==="x"?[box.y0,box.y1]:[box.x0,box.x1];let b0={n:-1};
  for(let v=lo;v<=hi;v+=2)for(let d=-6;d<=6;d+=2){const X=anchor.key==="x"?fixed+d:v,Y=anchor.key==="x"?v:fixed+d,n=score(X,Y);if(n>b0.n)b0={n,X,Y}}
  if(b0.n>best.n)best=b0}
 // (then by the point about the best, then a quarter)
 {const c0={...best};for(let a=-2;a<=2;a+=1)for(let c=-2;c<=2;c+=1){const X=c0.X+a,Y=c0.Y+c,n=score(X,Y);if(n>best.n)best={n,X,Y}}}
 for(let a=-1;a<=1;a+=.25)for(let c=-1;c<=1;c+=.25){const X=best.X+a,Y=best.Y+c,n=score(X,Y);if(n>best.n)best={n,X,Y}}
 if(best.n<(fH.length+fV.length)/5)return null;
 return(x,y)=>({x:best.X+(x-fx)*k,y:best.Y+(y-fy)*k})
}
// The walls and partitions of the plan themselves (ИР-71535 АР ч.1 л.10 «План на отм. 0,000»; the engineer, 13.11.2026 «почему
// перегородки условно не пойму? если по АР точно показаны» — only pieces by the doors were drawn): a wall on a plan is a
// band between two long lines along it, 1,5…12 pt apart (50…420 mm at 1:100 … 1:50), filled with its hatching — the
// strokes across or at a slant inside it (brick, gas blocks, sandwich panels, concrete); a dimension line, a beam, a channel
// in the floor (its band wider) are not hatched. The hatched part of the band is the wall; one band of the faces of a wall
// split by an inner line counts once (the outer faces). Only within the axes of the plan; the small plans beside it — out.
function planWalls({segments=[]}={},axes){
 if(!axes)return[];
 const xs=axes.rows.flatMap(r=>r.items.map(i=>i.pt)),ys=axes.cols.flatMap(c=>c.items.map(i=>i.pt));
 const box={x0:Math.min(...xs)-20,x1:Math.max(...xs)+20,y0:Math.min(...ys)-20,y1:Math.max(...ys)+20};
 const H=[],V=[],D=[];
 for(const g of segments){const dx=Math.abs(g.a.x-g.b.x),dy=Math.abs(g.a.y-g.b.y),L=Math.hypot(dx,dy);
  if(dy<=.3&&dx>=1.5)H.push({at:(g.a.y+g.b.y)/2,lo:Math.min(g.a.x,g.b.x),hi:Math.max(g.a.x,g.b.x)});
  else if(dx<=.3&&dy>=1.5)V.push({at:(g.a.x+g.b.x)/2,lo:Math.min(g.a.y,g.b.y),hi:Math.max(g.a.y,g.b.y)});
  else if(L>=.8&&L<=16&&dx>=.25*L&&dy>=.25*L){const mx=(g.a.x+g.b.x)/2,my=(g.a.y+g.b.y)/2;
   if(mx>=box.x0&&mx<=box.x1&&my>=box.y0&&my<=box.y1)D.push({mx,my,x0:Math.min(g.a.x,g.b.x),x1:Math.max(g.a.x,g.b.x),y0:Math.min(g.a.y,g.b.y),y1:Math.max(g.a.y,g.b.y)})}}
 if(!D.length)return[];
 const C=4,cell=new Map();for(const d of D){const k=Math.floor(d.mx/C)+","+Math.floor(d.my/C);if(!cell.has(k))cell.set(k,[]);cell.get(k).push(d)}
 const inside=(x0,x1,y0,y1)=>{const o=[];for(let i=Math.floor(x0/C);i<=Math.floor(x1/C);i++)for(let j=Math.floor(y0/C);j<=Math.floor(y1/C);j++)for(const d of cell.get(i+","+j)||[])if(d.mx>=x0&&d.mx<=x1&&d.my>=y0&&d.my<=y1)o.push(d);return o};
 const out=[];
 for(const [L,X] of [[H,true],[V,false]]){
  // (the lines of one place joined over breaks of up to 1 pt — a face drawn in pieces —, 15 pt and longer, within the box)
  const by=new Map();for(const l of L){const k=Math.round(l.at*5)/5;if(!by.has(k))by.set(k,[]);by.get(k).push(l)}
  const R=[];for(const [k,ls] of by){ls.sort((a,b)=>a.lo-b.lo);let r=null;for(const l of ls){if(r&&l.lo-r.hi<=1)r.hi=Math.max(r.hi,l.hi);else{r={at:k,lo:l.lo,hi:l.hi};R.push(r)}}}
  const runs=R.filter(r=>r.hi-r.lo>=15&&(X?r.at>box.y0&&r.at<box.y1&&r.hi>box.x0&&r.lo<box.x1:r.at>box.x0&&r.at<box.x1&&r.hi>box.y0&&r.lo<box.y1)).sort((a,b)=>a.at-b.at);
  const bands=[];
  for(let i=0;i<runs.length;i++)for(let j=i+1;j<runs.length;j++){const a=runs[i],b=runs[j],d=b.at-a.at;if(d<1.5)continue;if(d>12)break;
   const lo=Math.max(a.lo,b.lo),hi=Math.min(a.hi,b.hi);if(hi-lo<15)continue;
   const ds=X?inside(lo,hi,a.at+.3,b.at-.3):inside(a.at+.3,b.at-.3,lo,hi),iv=ds.map(q=>X?[q.x0,q.x1]:[q.y0,q.y1]).sort((p,q)=>p[0]-q[0]),pc=[];
   for(const v of iv){const r=pc[pc.length-1];if(r&&v[0]-r[1]<=3)r[1]=Math.max(r[1],v[1]);else pc.push([v[0],v[1]])}
   for(const r of pc)if(r[1]-r[0]>=12)bands.push({a:a.at,b:b.at,lo:Math.max(lo,r[0]),hi:Math.min(hi,r[1])})}
  // (bands of one wall — its faces and a line inside — one, by the outer faces)
  const W=[];for(const q of bands.sort((p,r)=>p.lo-r.lo)){
   const m=W.find(w=>q.a<=w.b+.3&&q.b>=w.a-.3&&Math.max(w.b,q.b)-Math.min(w.a,q.a)<=12&&q.lo<=w.hi+3&&q.hi>=w.lo-3);
   if(m){m.a=Math.min(m.a,q.a);m.b=Math.max(m.b,q.b);m.lo=Math.min(m.lo,q.lo);m.hi=Math.max(m.hi,q.hi)}else W.push({...q})}
  for(const w of W)out.push({along:X?"x":"y",wall:[Math.round(w.a*10)/10,Math.round(w.b*10)/10],run:[Math.round(w.lo*10)/10,Math.round(w.hi*10)/10]})}
 return out
}
// The nodes of the trims (ИР-71535 АР ч.2 л.14–18): the number of a node large in a bubble with the sheet it is called
// on under it; the «Поз. N» written at the node and the words of what stands in it (окно, ворота, железобетонная стена,
// кровельная панель, парапет, водосток, два уклона — the ridge) — which position goes to which place of the building.
// A label is of a node only when that node is clearly the nearest over it (0,7 of the way to the next one).
function trimNodes(texts){
 const flat=(texts||[]).filter(t=>Math.abs(t.angle||0)<10),num=t=>/^\d{1,2}$/u.test(String(t.str).trim());
 const big=flat.filter(t=>num(t)&&t.size>=14),nodes=[];
 for(const b of big){const s=big.find(q=>q!==b&&Math.abs(q.x-b.x)<8&&q.y-b.y>10&&q.y-b.y<24&&Math.abs(q.size-b.size)<1);if(s)nodes.push({node:String(b.str).trim(),on:String(s.str).trim(),x:b.x,y:b.y,pos:[],words:[]})}
 if(!nodes.length)return[];
 // (the sketches of the positions with «Поз. N» as large as the bubbles — the legend beside the table, no node)
 const legend=Math.min(...flat.filter(t=>/^Поз/u.test(String(t.str).trim())&&t.size>=14).map(t=>t.x),Infinity);
 const own=t=>{const c=nodes.filter(n=>n.y<t.y+25).map(n=>({n,d:Math.hypot(t.x+(t.width||0)/2-n.x,t.y-n.y)})).sort((p,q)=>p.d-q.d);
  return c.length&&(c.length<2||c[0].d<.7*c[1].d)?c[0].n:null};
 for(const t of flat){const s=String(t.str).trim();if(t.size>=14||t.x>=legend-40)continue;
  const m=/^Поз\s*\.?\s*(\d{1,3})\s*([а-яa]?)(?![\d])/u.exec(s),n=own(t);if(!n)continue;
  if(m){let pos=m[1]+m[2];const tail=/^Поз\s*\.?\s*\d{1,3}\s+(а)(?:\s|$)/u.exec(s);if(tail&&!m[2])pos+=tail[1];
   // («Поз .4 1» — поз. 41 read with a gap between its digits: ИР-71535 АР ч.2 л.18 узлы 31, 32, 34 had «поз. 4»)
   const two=/^Поз\s*\.?\s*(\d)\s(\d)(?:\s|$)/u.exec(s);if(two&&!m[2])pos=two[1]+two[2];if(!n.pos.includes(pos))n.pos.push(pos)}
  else n.words.push(s)}
 return nodes.filter(n=>n.pos.length).map(({x,y,words,...n})=>{const w=words.join(" | ").toLowerCase(),c=[];
  if(/оконн|окна(?![а-яё])/u.test(w))c.push("window");if(/ворот/u.test(w))c.push("gate");if(/железобетонн|фундамент|отмостк|бортов/u.test(w))c.push("concrete");
  if(/кровельная\s+сэндвич|прогон/u.test(w))c.push("roof");if(/стеновая\s+сэндвич|стеновой|колонна/u.test(w))c.push("wall");if(/парапет/u.test(w))c.push("parapet");
  if(/водосток|ж[её]лоб/u.test(w))c.push("eave");if(/существующ/u.test(w))c.push("existing");
  if((w.match(/\d+,\d\s*%/gu)||[]).length>1)c.push("two_slopes");
  return{...n,ctx:c}})}
// The trims of the cladding (нащельники, фасонные элементы — ИР-71535 АР ч.2 л.14–18, ч.1 л.12–14): the table
// «Спецификация к схемам расположения элементов» (поз., the sheet «БТ-ПН-О-0,5 х 500 х 2000» they are bent of, the
// number of pieces) and the labels «Поз. 32 Угловой элемент из оцинкованной кровельной стали» of the nodes — the name
// of a position, on whichever sheet its node is drawn. The kind by the name: corner, отлив, накрывка, откос, joint
// (нащельник, стыковочный элемент), gutter.
function trimKind(name){const s=String(name||"").toLowerCase();
 return/желоб|ж[её]лоб/u.test(s)?(/обрамлени/u.test(s)?"gutter_trim":"gutter"):/углов/u.test(s)?"corner":/накрывк/u.test(s)?(/парапет|парпет/u.test(s)?"parapet":"cap"):
  /откос/u.test(s)?"reveal":/отлив/u.test(s)?"sill":/стыковоч/u.test(s)?"joint":/нащельник|фасонн/u.test(s)?"joint":/костыл|опорн\S*\s+элемент/u.test(s)?"support":/^уголок\s+l\s*\d/u.test(s)?"angle":null}
const UNIT_RE=/^(?:шт|п\.?\s*м|м\s?2|м\s?3|м²|м³|кг|т)\.?$/u;
const unitOf=v=>{v=String(v).replace(/\s|\./gu,"");return/^шт/u.test(v)?"шт":/^п/u.test(v)?"п.м":/^м(2|²)/u.test(v)?"м2":/^м(3|³)/u.test(v)?"м3":v};
function trimSpec(texts){
 const flat=texts.filter(t=>Math.abs(t.angle||0)<10),names=[];
 for(const t of flat){const m=/^Поз\s*\.?\s*(\d{1,3})\s*([а-яa]?)(?![\d])\s*(.*)$/u.exec(String(t.str).trim());if(!m)continue;
  let rest=m[3].replace(/^[,\s]+/,"").trim(),pos=m[1]+m[2];
  // (its name a text of its own on the line right after it: «Поз . 4» · «1 Нащельник…»)
  if(!rest){const nx=flat.find(q=>q!==t&&Math.abs(q.y-t.y)<2&&q.x>=t.x+(t.width||0)-1&&q.x-t.x-(t.width||0)<8);if(nx)rest=String(nx.str).trim()}
  // («Поз . 4» with «1 Нащельник…», «Поз . 5» with «а Угловой…»: the number read apart from its last sign)
  const tail=/^(\d|а)(?:\s+(?=[А-ЯЁ,(])|$)/u.exec(rest);if(tail&&!m[2]){pos+=tail[1];rest=rest.slice(tail[0].length).replace(/^[,\s]+/,"")}
  // (or a line under it reaching across it, longer to the left — «Поз .31» over «Нащельник из оцинкованной кровельной
  // стали» of узел 23: ИР-71535 поз. 31, 48, 49 had no name, so no place)
  if(!/[а-яё]{3}/iu.test(rest)){const nx=flat.filter(q=>q!==t&&q.y>t.y&&q.y-t.y<16&&!/^Поз/u.test(String(q.str).trim())&&(q.x>=t.x-60&&q.x<=t.x+(t.width||40)||q.x<=t.x+(t.width||0)+10&&q.x+(q.width||0)>=t.x-10)).sort((p,q)=>p.y-q.y)[0];rest=nx?String(nx.str).replace(/^[,\s]+/,"").trim():""}
  // (insulation laid with it — «( по периметру желоба ) ППС 35» — is no trim)
  // (a rolled angle of the nodes — «Поз. 43, L 75 х 5» along the foot of a partition of panels, узел 34)
  const ang=/^L\s*(\d{2,3})\s*[хx]\s*(\d{1,2})(?![\d,.])/u.exec(m[3].replace(/^[,\s]+/,""));if(ang){names.push({pos,name:"Уголок L"+ang[1]+"×"+ang[2]});continue}
  if(/ППС|утеплител|минеральн|вата/iu.test(rest)||/^\(/u.test(rest))continue;
  if(/[а-яё]{3}/iu.test(rest)&&trimKind(rest))names.push({pos,name:rest.replace(/\s+/g," ").replace(/\s*,\s*$/,"").slice(0,120)})}
 const out=[],title=flat.find(t=>/Спецификация\s+к\s+схемам\s+расположения\s+элементов/iu.test(String(t.str)));
 if(title){// (from its first column «Марка, поз.» — the notes of a node beside the table on the line of a row, «Металлическая кровельная»
  // · «58», hid its position: ИР-71535 АР ч.1 л.7 поз. 58, л.8 поз. 63)
  const first=flat.filter(t=>/^Марка/u.test(String(t.str).trim())&&t.x>title.x-300&&t.x<title.x+60&&t.y>title.y&&t.y<title.y+80).sort((p,q)=>p.y-q.y)[0];
  const T=flat.filter(t=>t.x>(first?first.x-8:title.x-300)&&t.x<title.x+700&&t.y>title.y&&t.y<title.y+700).sort((p,q)=>p.y-q.y||p.x-q.x);
  const rows=[];for(const t of T){let r=rows.find(r=>Math.abs(r.y-t.y)<3.5);if(!r)rows.push(r={y:t.y,c:[]});r.c.push(t)}
  rows.forEach(r=>r.c.sort((p,q)=>p.x-q.x));
  const kol=T.find(t=>/^Кол\.?$/u.test(String(t.str).trim()));
  // (a row of two lines: its quantities a line over and under its position, apart — «1023,8 м2» over and «61,42 м3» under
  //  «2 … Утеплитель ППС 35 …», АР ч.2 л.14 —: given to the nearest row with a position and no unit of its own, up to 16 pt — «63,6 · 0,561 · п.м» of the mesh
  //  поз. 45 of three lines, л.18)
  const isPos=r=>/^\d{1,3}[а-яa]?$/u.test(String(r.c[0]?.str||"").trim());
  for(const r of rows){if(isPos(r))continue;const rc=r.c.map(t=>String(t.str).trim()),k=rc.findIndex(v=>UNIT_RE.test(v));if(k<1)continue;const nums=rc.slice(0,k).map(v=>Number(v.replace(/\s/gu,"").replace(",","."))).filter(v=>v>0);if(!nums.length)continue;const n=nums[0],mass=nums.length>1?nums[1]:null;
   const host=rows.filter(o=>isPos(o)&&Math.abs(o.y-r.y)<=16&&!o.c.some(t=>UNIT_RE.test(String(t.str).trim()))).sort((a,b)=>Math.abs(a.y-r.y)-Math.abs(b.y-r.y))[0];if(host)(host.extra||(host.extra=[])).push({count:n,unit:unitOf(rc[k]),...(mass?{mass}:{}),d:Math.abs(host.y-r.y)})}
  for(let i=0;i<rows.length;i++){const c=rows[i].c.map(t=>String(t.str).trim());if(!/^\d{1,3}[а-яa]?$/u.test(c[0]||""))continue;
   const u=c.findIndex(v=>UNIT_RE.test(v));
   if(u<1&&rows[i].extra){const ex=rows[i].extra.sort((a,b)=>a.d-b.d),q={pos:c[0],count:ex[0].count,unit:ex[0].unit,...(ex[0].mass?{mass_kg:ex[0].mass}:{})};for(const m of ex){if(m.unit==="м2")q.area_m2=m.count;if(m.unit==="м3")q.volume_m3=m.count}
    if(/ППС|утеплител/iu.test(c.join(" ")))q.insulation=true;out.push(q);continue}
   if(u<1)continue;
   // (the number in the column «Кол.», not the mass of a piece after it: «277,0 · 3,06 · п.м.»)
   const cells=rows[i].c.slice(1,u).filter(t=>Number(String(t.str).trim().replace(",","."))>0),at=kol?cells.sort((p,q)=>Math.abs(p.x-kol.x)-Math.abs(q.x-kol.x))[0]:cells.at(-1);
   // (or the number at the end of the name before the unit, read as one text with it: «… ГОСТ 15588-2014 61,42» · «м3»)
   const tailNum=!at?/\s(\d{1,5}[,.]\d{1,3})$/u.exec(String(rows[i].c[u-1]?.str||"").trim()):null;
   const num=at?Number(String(at.str).trim().replace(",",".")):tailNum?Number(tailNum[1].replace(",",".")):0;if(!(num>0))continue;
   // (the sheet it is bent of on the row over its number: «БТ-ПН-О-0,5 х 500 х 2000 ГОСТ 19904-90»)
   const above=rows.slice(Math.max(0,i-2),i).flatMap(r=>r.c).map(t=>String(t.str)).join(" "),sh=/(\d+[,.]\d+)\s*[хx]\s*(\d{2,4})\s*[хx]\s*(\d{3,5})/u.exec(above);
   // (the mass of one after the number, before the unit: «123,0 · 40,0 · шт.» — бортовой камень БР 100.20.8, АР ч.2 л.14)
   const mass=at&&rows[i].c.slice(1,u).filter(t=>t!==at&&t.x>at.x&&Number(String(t.str).trim().replace(",","."))>0)[0];
   // (a second quantity of the row written a line over or under it, number and unit apart from its position: «1023,8 м2»
   //  over «61,42 м3» of the insulation ППС 35 of поз. 2 — area and volume)
   const more=[];for(const r of rows){if(r===rows[i]||Math.abs(r.y-rows[i].y)>12)continue;const rc=r.c.map(t=>String(t.str).trim());if(/^\d{1,3}[а-яa]?$/u.test(rc[0]||"")&&rows.some(o=>o!==r&&Math.abs(o.y-r.y)<Math.abs(rows[i].y-r.y)))continue;
    const k=rc.findIndex(v=>UNIT_RE.test(v));if(k<1||/^\d{1,3}[а-яa]?$/u.test(rc[0]||"")&&k>1)continue;const n=Number(rc[k-1].replace(/\s/gu,"").replace(",","."));if(n>0)more.push({count:n,unit:unitOf(rc[k])})}
   const unit=unitOf(c[u]),q={pos:c[0],count:num,unit,...(mass?{mass_kg:Number(String(mass.str).trim().replace(",","."))}:{}),...(sh?{sheet_t_mm:Number(sh[1].replace(",",".")),sheet_w_mm:Number(sh[2]),length_mm:Number(sh[3])}:{})};
   for(const m of [{count:num,unit},...more]){if(m.unit==="м2")q.area_m2=m.count;if(m.unit==="м3")q.volume_m3=m.count}
   const name=rows[i].c.slice(1,u).map(t=>String(t.str)).join(" ");if(/ППС|утеплител/iu.test(name))q.insulation=true;
   out.push(q)}}
 return{trims:out,names}
}
// The niches of gates («Ниши ворот В 1 по рядам Б , Л ( вид в плане )», «Ниши ворот В 2, В 3 по ряду 010»; ИР-71535 АР
// ч.2 л.18, л.19): the gate stands in the depth of its niche, at the face of the steel over it, the sides and the
// «потолок» of the niche lined with panels («Примыкание сэндвич панелей "потолка" ниши») — the gates of these marks in
// these rows. A mark «В 1» is «В-1»; a row «010» — «О10» read without its letter.
function nicheSpec(texts){
 const out=[],seen=new Set();
 for(const t of texts){
  const s=String(t.str||"").replace(/\s+/g," ");const m=/Ниш[аи]\s+(?:ворот|въезда)\s+(.+?)\s+по\s+ряд(?:у|ам)\s+(.+?)(?:\(|\.|$)/iu.exec(s);if(!m)continue;
  const marks=[...m[1].matchAll(/([ВBД])\s*-?\s*(\d+[а-я]?)/giu)].map(x=>x[1].toUpperCase().replace("B","В")+"-"+x[2]);
  const rows=m[2].split(/[,;и\s]+/u).map(x=>x.trim()).filter(x=>/^[А-ЯЁA-Z]?\d*(?:\/\d+)?$/u.test(x)&&x).map(x=>x.toUpperCase());
  const key=marks.join()+"|"+rows.join();if(!marks.length||!rows.length||seen.has(key))continue;seen.add(key);out.push({marks,rows})
 }
 return out
}
// Several marks of panels in one item of text («Пс-112 Пс-112» — two labels typed as one line over two columns of a
// layout: ИР-71535 АР ч.2 л.5 ряд О3, л.4 Пс-46.1, л.6 Пс-102 — the columns under it stayed without a mark, 2+2 panels of
// the specification not placed): each mark its own item, at its share of the width.
const JOINED_POS=/^П[А-ЯЁа-яё]{0,2}-\d{1,3}(?:\.\d{1,2})?(?:\s+П[А-ЯЁа-яё]{0,2}-\d{1,3}(?:\.\d{1,2})?)+$/u;
function splitJoinedMarks(texts){
 const out=[];
 for(const t of texts){const s=String(t?.str??"").trim();
  if(!JOINED_POS.test(s)||Math.abs(Number(t.angle)||0)>1||!(Number(t.width)>0)){out.push(t);continue}
  const parts=s.split(/\s+/u),per=Number(t.width)/s.length;let at=0;
  // (half a letter in from each end of its share — the share is a guess by the number of letters: л.14 ряд 010, the
  // second Пс-46.1 of «Пс-46.1 Пс-46.1» began 0,5 pt left of its joint and took the column beside it too, 1865 wide)
  for(const q of parts){const i=s.indexOf(q,at);out.push({...t,str:q,x:t.x+(i+.5)*per,width:Math.max(per,(q.length-1)*per)});at=i+q.length}}
 return out;
}
// The views of a gate niche (ИР-71535 АР ч.2 л.8 «Ниши ворот В 1 по рядам Б, Л (вид в плане)» and its sections 1-1…6-6;
// инженер 16.11.2026 «Дальше» — лист читается весь): the plan under its title — its sizes (740 the side wall, 1000, 640…)
// and the marks of the cuts on it («1», «3», «4», «5» the views reader takes for nodes); the sections of those cuts and the
// sections that name the niche («вид на "потолок" ниши снизу») — their levels (+2,060 the top of the concrete walls under
// the panels, +7,100 / +7,120 the «потолок», +10,710 the top) and sizes (5040, 3570, 570…). Kept with the niche.
function nicheViews(geometry,niches){
 const texts=geometry?.texts||[];if(!niches.length)return;
 const {viewsOf,frameOf}=require("./ai-sheet-details");
 const views=viewsOf(texts.map(frameOf).filter(t=>t.str),geometry.segments,Number(geometry.widthPt)||0,Number(geometry.heightPt)||0);
 const mm=s=>{const v=Number(String(s).replace(/[~≈]/gu,"").replace(/[−–]/gu,"-").replace(",","."));return Number.isFinite(v)?Math.round(v*1000):null};
 for(const n of niches){
  // (the title over the plan — of several such texts (the name of the sheet in the stamp too) the one with the cuts under it)
  const heads=texts.filter(t=>{const m=/Ниш[аи]\s+(?:ворот|въезда)\s+(.+?)\s+по\s+ряд/iu.exec(String(t.str||"").replace(/\s+/g," "));return m&&n.marks.some(k=>m[1].replace(/\s+/g,"").replace("B","В").includes(k.replace("-","")))});
  const under=h=>views.filter(v=>/^Узел\s/u.test(v.title)&&v.at.y>h.y&&v.at.y-h.y<450&&Math.abs(v.at.x-h.x)<700);
  const head=heads.sort((a,b)=>under(b).length-under(a).length)[0];if(!head)continue;
  const plan=under(head);
  const cuts=new Set(plan.map(v=>v.title.replace(/^Узел\s+/u,"")));
  const secs=views.filter(v=>{const m=/^Разрез\s+(\S+?)-\S+$/u.exec(v.title);return m&&(cuts.has(m[1])||(v.text||[]).some(x=>/ниш/iu.test(x)))});
  // (a section signed only «3-3 (для В 3)» — not a view title for viewsOf: its piece of the sheet under the sign, levels in it)
  const lvRe=/^[~≈]?[+\-−]\d+,\d{3}$/u;
  for(const t of texts){const m=/^(\d+)\s*-\s*\1\s*\(\s*для\s+([ВB])\s*-?\s*(\d+)\s*\)$/u.exec(String(t.str||"").trim());if(!m||!n.marks.includes("В-"+m[3])||secs.some(v=>v.title.startsWith("Разрез "+m[1]+"-"+m[1]+" ")))continue;
   const box={x0:Math.round(t.x-40),y0:Math.round(t.y-10),x1:Math.round(t.x+180),y1:Math.round(t.y+330)};
   const inB=x=>{const c=textBox(x);const cx=(c.x0+c.x1)/2,cy=(c.y0+c.y1)/2;return cx>=box.x0&&cx<=box.x1&&cy>=box.y0&&cy<=box.y1};
   secs.push({title:"Разрез "+m[1]+"-"+m[1]+" (для В-"+m[3]+")",box,levels:texts.filter(x=>inB(x)&&lvRe.test(String(x.str).trim())).map(x=>String(x.str).trim()),dims:texts.filter(x=>inB(x)&&/^\d{2,5}$/u.test(String(x.str).trim())).map(x=>Number(String(x.str).trim()))})}
  // (a section whose frame took only its title — «1-1» of В-1, л.8: no size, no level —: the piece under its title up to the
  // next view right of it, as for «для В 3»; its 730 / 640 / 20, 2140 and +2,060 / −0,080 / −0,250)
  for(const v of secs){if((v.dims||[]).length||(v.levels||[]).length||!v.at)continue;
   const nx=Math.min(v.at.x+200,...views.filter(o=>o!==v&&o.box&&o.box.x0>v.at.x+20&&o.box.y0<v.at.y+240&&o.box.y1>v.at.y).map(o=>o.box.x0-5));
   const box={x0:Math.round(v.at.x-90),y0:Math.round(v.at.y-10),x1:Math.round(nx),y1:Math.round(v.at.y+230)};
   const inB=x=>{const c=textBox(x);const cx=(c.x0+c.x1)/2,cy=(c.y0+c.y1)/2;return cx>=box.x0&&cx<=box.x1&&cy>=box.y0&&cy<=box.y1};
   const lv=texts.filter(x=>inB(x)&&lvRe.test(String(x.str).trim())).map(x=>String(x.str).trim()),dm=texts.filter(x=>inB(x)&&/^\d{2,5}$/u.test(String(x.str).trim())).map(x=>Number(String(x.str).trim()));
   if(lv.length||dm.length){v.box=box;v.levels=lv;v.dims=dm}}
  if(!plan.length&&!secs.length)continue;
  const dims=v=>[...new Set((v.dims||[]).map(Number).filter(x=>x>0))],levels=v=>[...new Set((v.levels||[]).map(mm).filter(x=>x!==null))];
  // (the plan as one view: the piece of the sheet under its title its cuts stand in)
  const pb=plan.length?{x0:Math.round(Math.min(head.x-60,...plan.map(v=>v.box.x0))-40),y0:Math.round(head.y),x1:Math.round(Math.max(...plan.map(v=>v.box.x1))+60),y1:Math.round(Math.max(...plan.map(v=>v.box.y1))+40)}:null;
  const pd=pb?[...new Set(texts.filter(t=>{const c=textBox(t);const x=(c.x0+c.x1)/2,y=(c.y0+c.y1)/2;return x>=pb.x0&&x<=pb.x1&&y>=pb.y0&&y<=pb.y1&&/^\d{2,5}$/u.test(String(t.str).trim())}).map(t=>Number(String(t.str).trim())))]:[];
  n.views=[...(pb?[{view:"план",box:pb,dims_mm:pd}]:[]),...secs.map(v=>({view:v.title.replace(/^Разрез\s+/u,""),box:v.box,...(levels(v).length?{levels_mm:levels(v)}:{}),dims_mm:dims(v)}))];
  const own=secs.filter(v=>/\(для /u.test(v.title)),lv=[...new Set((own.length&&n.marks.length===1?own:secs).flatMap(levels))].filter(x=>x>500).sort((a,b)=>a-b);
  if(lv.length){n.wall_top_mm=lv[0];n.top_mm=lv[lv.length-1];const c=lv.filter((x,i)=>i&&x-lv[i-1]<=50);if(c.length){const hi=c[0],lo=lv[lv.indexOf(hi)-1];n.ceiling_mm=[lo,hi]}}
 }
}

// A level written with a space after its sign «+ 7,840» (АР ч.2 л.5 ИР-71535, фасад 3-1) — the level «+7,840».
const SPACED_LEVEL=/^([+\-−±])\s+(\d{1,2}[,.]\d{3})$/u;
// The panels of the sheet's layouts against its own specification, mark by mark (АР ч.2 л.5 ИР-71535 Пс-113: 4 on the
// facade 3-1, 5 in the table): only where the sheet has both and the marks of the table stand on its layouts.
function layoutCheck(spec,views){
 const want=new Map();for(const r of spec)if(r.count)want.set(r.pos,(want.get(r.pos)||0)+r.count);
 const have=new Map();for(const v of views||[])for(const q of v.panels||[])have.set(q.mark,(have.get(q.mark)||0)+1);
 if(!want.size||!have.size||[...want.keys()].filter(k=>have.has(k)).length<want.size/2)return null;
 const diff=[...new Set([...want.keys(),...have.keys()])].filter(k=>want.get(k)!==have.get(k)).map(k=>({mark:k,layout:have.get(k)||0,spec:want.get(k)||0}));
 return{marks:want.size,same:want.size-diff.filter(d=>want.has(d.mark)).length,...(diff.length?{diff}:{})}
}
function extractArchitecture(geometry){
 if(geometry&&Array.isArray(geometry.texts)&&geometry.texts.some(t=>SPACED_LEVEL.test(String(t?.str??"").trim())))geometry={...geometry,texts:geometry.texts.map(t=>{const m=SPACED_LEVEL.exec(String(t?.str??"").trim());return m?{...t,str:m[1]+m[2]}:t})};
 if(geometry&&Array.isArray(geometry.texts)&&geometry.texts.some(t=>JOINED_POS.test(String(t?.str??"").trim())))geometry={...geometry,texts:splitJoinedMarks(geometry.texts)};
 const texts=geometry?.texts||[];
 const spec=(()=>{const a=panelSpec(texts);if(a.length)return a;const s=sketchSpec(texts);return s.length?s:layoutSpec(texts)})(),fills=fillSpec(texts),views=panelViews(geometry||{},spec),facades=fillViews(geometry||{});
 if(fills.length)fillSketches(geometry||{},fills);
 if(fills.length)fillLevels(geometry||{},fills);
 const finish=facadeFinish(texts),sills=sillSpec(texts);
 const axes=planAxes(geometry||{});
 const tr=trimSpec(texts),trNodes=trimNodes(texts),niches=nicheSpec(texts),_nv=nicheViews(geometry||{},niches),planFills=planOpenings(geometry||{},axes),planFix=planFills.length?planFixtures(geometry||{},axes):[],planSl=planFills.length?planSlabs(geometry||{},axes):[],planBands=planFills.length?planWalls(geometry||{},axes):[];
 const floor=axes?planFloor(geometry||{},axes):null;
 // (the floor plan of АР whole — its tables, signs, rooms, levels: src/ai-floor-plan.js, АР ч.2 л.19 ИР-71535)
 let floorSheet=null;try{floorSheet=require("./ai-floor-plan").floorPlan(geometry||{},axes)}catch{}
 const existing=axes?existingPlan(geometry||{}):null,funnels=axes?roofFunnels(geometry||{}):[];
 const roofs=roofPlans(geometry||{}),panels=spec.map(({at,...p})=>p),lc=layoutCheck(spec,views),extra={...(spec.totals?{panelTotals:spec.totals}:{}),...(lc?{layoutCheck:lc}:{}),...(facades.length?{facades}:{}),...(finish.length?{finish}:{}),...(Object.keys(sills).length?{sills}:{}),...(roofs.length?{roofs}:{}),...(axes?{axes}:{}),...(tr.trims.length?{trims:tr.trims}:{}),...(tr.names.length?{trimNames:tr.names}:{}),...(trNodes.length?{trimNodes:trNodes}:{}),...(niches.length?{niches}:{}),...(planFills.length?{planFills}:{}),...(planFix.length?{planFixtures:planFix}:{}),...(planSl.length?{planSlabs:planSl}:{}),...(planBands.length?{planWalls:planBands}:{}),...(existing?{existing}:{}),...(funnels.length?{roofFunnels:funnels}:{}),...(floor?{planFloor:floor}:{}),...(floorSheet?{floorPlan:floorSheet}:{})};
 return panels.length||fills.length||views.length||Object.keys(extra).length?{panels,fills,views,...extra}:null
}
module.exports={layoutCheck,planFloor,floorZones,existingPlan,roofFunnels,planWalls,planFixtures,planSlabs,fixtureShapes,dimScale,fragmentMap,fillKinds,splitJoinedMarks,planOpenings,nicheSpec,trimSpec,trimNodes,trimKind,planAxes,facadeRows,arrowWay,leaderLabels,extractArchitecture,roofPlans,roofOpenings,openingRects,noteLevels,stemLevels,titleRow,viewRows,panelSpec,sketchSpec,layoutSpec,layoutLabel,fillSpec,panelViews,fillViews,fillSketches,facadeFinish,sillSpec,ralCodes};
