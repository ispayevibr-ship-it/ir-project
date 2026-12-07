"use strict";
/*
 * IR Project: levels of shipping marks read from the drawing itself, without AI.
 * - sections ("1-1", "Разрез 2-2"): level marks (+4,500, 0,000) give the vertical scale of the
 *   view; a horizontal member's level is the line under its label, a post spans the vertical
 *   line next to its label. Results snap to the written levels when they are close;
 * - notes inside a scheme: "низ на отм. +0,050", "верх +4,100", "отм. верха +4,506".
 */
const {textBox,textFrame,memberLine,buildLineIndex,buildIndex,leaderTarget,notMark,aMarksOn,dimensionsOf}=require("./ai-scheme-extract");
const {levelMm}=require("./ai-sheet-extract");
const {sectionLines}=require("./ai-section-lines");
const MARK=/^([А-ЯЁA-Z]{1,3}|[А-ЯЁ][а-яё]{1,2})(\d{1,4})(?:[-.]\d{1,3})?[а-я]?$/u;
const NOT_MARK=/^(?:М\d|Л\d|ПК|[СC]\d{3}|КМД?\d|КЖ\d|АР\d|Ст\d)/u;
const skipMark=(mark,aMarks)=>NOT_MARK.test(mark)||notMark(mark,aMarks)&&/^А\d/u.test(mark);
// "1-1", "Разрез 2-2", "4 - 4 (М1.15)": the sheet reference in brackets is allowed.
const SECTION=/^(?:Разрез\s+)?(\d{1,2}(?:\.\d)?|[А-ЯЁA-Zа-яёa-z])\s*[-–—]\s*(\d{1,2}(?:\.\d)?|[А-ЯЁA-Zа-яёa-z])(?:\s*\([^)]{1,20}\))?$/u;
// A level mark may carry a note: "+4,875 ось", "-0,400 низ оп.пл.", "+9,595 низ прогона".
const LEVEL_MARK=/^([+\-−±]?\d{1,2}[,.]\d{3})(?:\s*[а-яё][а-яё.\s]{0,30})?$/iu;
// (a level without its comma «+3600» beside «+4,685», «+1,980» of the column — АР ч.1 л.16 ИР-71535: +3,600, the bottom
//  of ОВ 300×300 noted «отм. низа +3,600»; read as mm, flagged as a slip of the sheet)
const LEVEL_NOCOMMA=/^\+(\d{4,5})$/u;
const levelOf=str=>{const t=String(str).trim(),m=LEVEL_MARK.exec(t);if(m)return levelMm(m[1].replace("−","-").replace("±",""));const n=LEVEL_NOCOMMA.exec(t);return n?Number(n[1]):null};
const LEVEL_IN=/([+\-−]?\d{1,2}[,.]\d{3})/u;
const SNAP=150,ROUND=10,GIRT_SNAP=260;

// Least squares mm = a + b·y over the level marks of one view.
function lsq(points){
 const n=points.length,my=points.reduce((s,p)=>s+p.y,0)/n,mv=points.reduce((s,p)=>s+p.mm,0)/n;
 let sxy=0,sxx=0;for(const p of points){sxy+=(p.y-my)*(p.mm-mv);sxx+=(p.y-my)**2}
 if(!sxx)return null;
 const b=sxy/sxx,a=mv-b*my;
 return{a,b,residual:Math.max(...points.map(p=>Math.abs(a+b*p.y-p.mm)))}
}
// Some level marks are notes on a leader, not at their height: keep the largest consistent set.
// With only two marks agreeing either way, the vertical scale of the other views decides.
function candidates(points){
 const out=[];
 for(let i=0;i<points.length;i++)for(let j=i+1;j<points.length;j++){
  const p=points[i],q=points[j];if(p.mm===q.mm||Math.abs(p.y-q.y)<5)continue;
  const b=(q.mm-p.mm)/(q.y-p.y),a=p.mm-b*p.y;if(b>=0)continue;
  const inliers=points.filter(r=>Math.abs(a+b*r.y-r.mm)<=120);
  if(new Set(inliers.map(r=>r.mm)).size>=2)out.push({b,inliers})
 }
 return out
}
function fit(points,scale){
 const list=candidates(points);if(!list.length)return null;
 const most=Math.max(...list.map(c=>c.inliers.length));
 const top=list.filter(c=>c.inliers.length===most);
 // Without another view to compare with, the lowest and highest marks are the ones drawn at their height.
 const lo=Math.min(...points.map(p=>p.mm)),hi=Math.max(...points.map(p=>p.mm));
 const extremes=top.filter(c=>c.inliers.some(p=>p.mm===lo)&&c.inliers.some(p=>p.mm===hi));
 // Many pairs of one consistent set give slopes a little apart (-27.9 … -28.7): still one answer (ГПЭС М1.19, ряд Л).
 const same=top.every(c=>c.inliers.length===top[0].inliers.length&&c.inliers.every(p=>top[0].inliers.includes(p)));
 const pick=scale?top.sort((x,y)=>Math.abs(x.b-scale)-Math.abs(y.b-scale))[0]:top.length===1||same||new Set(top.map(c=>Math.round(c.b))).size===1?top[0]:extremes.length===1?extremes[0]:null;
 return pick?lsq(pick.inliers):null
}
// The level mark's arrow lies a fixed distance under its text; the most common long line there tells it.
function levelOffset(levels,horiz){
 const votes=new Map();
 for(const l of levels){
  const seen=new Set();
  for(const h of horiz){const d=Math.round((h.y-l.y)*2)/2;if(d<8||d>25||h.x1<l.x-5||h.x0>l.x+l.w+5)continue;seen.add(d)}
  for(const d of seen)votes.set(d,(votes.get(d)||0)+1)
 }
 let best=0,count=0;for(const [d,n] of votes)if(n>count){best=d;count=n}
 return count>=2?best:0
}

// The mark's own arrow (ГОСТ 21.101): a stem from the shelf beside the text to a point between two short slants. That
// point is the height, whichever way the mark looks: «+3,800» written under its shelf points up to its member (ГПЭС
// М1.19, ряд Л), and the offset common to the sheet would put it 30 cm too low. Marks without such an arrow keep the
// common offset.
function placeLevels(levels,horiz,segments=[]){
 const offset=levelOffset(levels,horiz);
 const slants=segments.filter(s=>{const dx=Math.abs(s.a.x-s.b.x),dy=Math.abs(s.a.y-s.b.y),n=Math.hypot(dx,dy);return n>=2.5&&n<=15&&dx>=n*.4&&dy>=n*.4});
 const stems=segments.filter(s=>Math.abs(s.a.x-s.b.x)<=.3&&Math.abs(s.a.y-s.b.y)>=4);
 const near=(p,q)=>Math.hypot(p.x-q.x,p.y-q.y)<=.8;
 for(const l of levels){
  // The shelf may run on past the text: its stem a size and a half beyond it (ГПЭС М1.25: «+4,500»).
  const size=l.s||12,reach=Math.max(15,size*1.5);let best=null;
  for(const s of stems){
   if(s.a.x<l.x-reach||s.a.x>l.x+l.w+reach)continue;
   for(const [e,tip] of [[s.a,s.b],[s.b,s.a]]){
    if(e.y<l.y-size-4||e.y>l.y+6||Math.abs(tip.y-l.y)>45)continue;
    const arms=slants.map(q=>near(q.a,tip)?q.b:near(q.b,tip)?q.a:null).filter(o=>o&&(o.y-tip.y)*(e.y-tip.y)>0);
    if(!arms.some(o=>o.x<tip.x-1)||!arms.some(o=>o.x>tip.x+1))continue;
    const d=Math.min(Math.abs(s.a.x-l.x),Math.abs(s.a.x-l.x-l.w));
    if(!best||d<best.d)best={d,y:tip.y,x:tip.x}
   }
  }
  // (a mark without the triangle — a tick across the stem at the height, the shelf with the text at the stem's other end:
  //  АР ч.1 л.13 ИР-71535 4-4, «+6,820» with its shelf above the tick, «+5,900» on the left with it below; one offset for
  //  all put them 400 mm apart and the section's heights off by it)
  if(!best)for(const s of stems){
   if(s.a.x<l.x-reach||s.a.x>l.x+l.w+reach||Math.abs(s.a.y-s.b.y)>45)continue;
   for(const [e,tip] of [[s.a,s.b],[s.b,s.a]]){
    if(Math.abs(e.y-l.y)>4)continue;
    const shelf=horiz.some(h=>Math.abs(h.y-e.y)<=.5&&h.x0<=e.x+.5&&h.x1>=e.x-.5&&h.x1-h.x0>=l.w*.6&&h.x0<=l.x+l.w&&h.x1>=l.x);
    const tick=horiz.some(h=>Math.abs(h.y-tip.y)<=.5&&h.x0<tip.x-3&&h.x1>tip.x+3&&h.x1-h.x0<=60);
    if(!shelf||!tick)continue;const d=Math.min(Math.abs(s.a.x-l.x),Math.abs(s.a.x-l.x-l.w));
    if(!best||d<best.d)best={d,y:tip.y,x:tip.x}
   }
  }
  if(best){l.y=best.y;l.tip=true;l.tx=best.x}else l.y+=offset
 }
 return levels
}

function sectionsOf(texts){
 return texts.filter(t=>Math.abs(t.angle||0)<10).map(t=>({t,m:SECTION.exec(String(t.str).trim())}))
  .filter(x=>x.m&&x.m[1].toLowerCase()===x.m[2].toLowerCase()).map(x=>({name:x.m[1]+"-"+x.m[2],x:x.t.x+x.t.width/2,y:x.t.y}))
}
// The view a text belongs to: the closest title above it, the nearer one on a shared row.
function ownerOf(titles,x,y){
 let best=null;
 for(const s of titles){
  if(s.y>=y||Math.abs(s.x-x)>900)continue;
  if(!best||s.y>best.y+30||Math.abs(s.y-best.y)<=30&&Math.abs(s.x-x)<Math.abs(best.x-x))best=s
 }
 return best
}

// Without readable titles (drawn as lines) a section is the area above its row of axis bubbles.
const LOOK_AXIS={A:"А",B:"В",C:"С",E:"Е",H:"Н",K:"К",M:"М",O:"О",P:"Р",T:"Т",X:"Х"};
// (axes of the building beside typed in Latin among Cyrillic ones — «I», «I1», «I2», «J» of the workshop ММА on АР ч.1
// л.15, л.17 ИР-71535 between «Е» and «К»: И, И1, И2 and Й by their order (Latin I/J for И/Й, as ISO 9 writes them))
const otherAxisName=str=>String(str).trim().replace(/\s+/g,"").replace(/^[ABCEHIJKMPTX](?=\d|\/|$)/u,c=>({I:"И",J:"Й"})[c]||LOOK_AXIS[c]);
// «08», «O8» and «О8» are one axis (the plans read them so too).
const cyrAxis=str=>String(str).trim().replace(/\s+/g,"").replace(/[ABCEHKMOPTX]/g,c=>LOOK_AXIS[c]).replace(/^[О0](?=\d)/u,"О");
// min: the fewest bubbles of a row (3; the small views of a layout of panels show two — «О8 О10» of a wall along К).
// wide: also the axes of an existing building, «2В», «1А» (a letter after the number) and «К/1» (a letter with a number
// under it) — ИР-71535 АР ч.1 л.10, the plan with the axes of the shop ММА beside the new grid, ч.2 л.5 «по фасаду 3-1».
function bubbleRows(texts,segments,min=3,wide=false){
 // Only labels drawn in a circle are axis bubbles; dimension numbers nearby are not.
 const short=segments.filter(s=>Math.hypot(s.a.x-s.b.x,s.a.y-s.b.y)<=9);
 // The ring round the label: its centre and radius (from its strokes' ends), or null. A bubble's ring holds its label
 // (its radius 0.6–1.0 of the label's size on КМД and АР sheets); a smaller one, 0.40–0.46, is a letter «О» of the title
 // block written nearby (ГПЭС М1.27).
 const ringed=t=>{
  const c={x:t.x+(t.width||0)/2,y:t.y-(t.size||8)*.36},ends=[];
  for(const s of short){
   const d1=Math.hypot(s.a.x-c.x,s.a.y-c.y),d2=Math.hypot(s.b.x-c.x,s.b.y-c.y);
   if(d1>4&&d1<22&&d2>4&&d2<22&&Math.abs(d1-d2)<2.5)ends.push(s.a,s.b)
  }
  if(ends.length<16)return null;
  const x=ends.reduce((v,p)=>v+p.x,0)/ends.length,y=ends.reduce((v,p)=>v+p.y,0)/ends.length,r=ends.reduce((v,p)=>v+Math.hypot(p.x-x,p.y-y),0)/ends.length;
  return r>=(t.size||8)*.48?{x,y,r}:null
 };
 const rows=[];
 for(let t of texts){
  const ring=Math.abs(t.angle||0)<10&&(/^(?:[А-ЯЁ]?\s*\d{1,2}(?:\s*\/\s*\d{1,2})?|[А-ЯЁ])$/u.test(cyrAxis(t.str))||wide&&/^(?:\d{1,2}[А-ЯЁ]|[А-ЯЁ]\s*\/\s*\d{1,2})$/u.test(cyrAxis(t.str)))?ringed(t):null;if(!ring)continue;
  // Latin lookalikes in CAD exports («O3» for «О3») name the same axis as on the plans.
  t={...t,str:cyrAxis(t.str)};
  t={...t,ring};
  const row=rows.find(r=>Math.abs(r.y-t.y)<=4);
  // One ring, one label: digits stacked in one place (a date of the title block, ГПЭС М1.5) are no row of axes.
  if(row?.items.some(u=>Math.hypot(u.ring.x-ring.x,u.ring.y-ring.y)<Math.min(u.ring.r,ring.r)))continue;
  if(row){row.items.push(t);row.x0=Math.min(row.x0,t.x);row.x1=Math.max(row.x1,t.x)}else rows.push({y:t.y,x0:t.x,x1:t.x,items:[t]})
 }
 // A bubble drawn a little off the line of its row, in the row's order where it stands, is the row's (ГПЭС М1.19:
 // «6» 5 pt under «1»…«5»; М1.5: «5», «3» between «6», «4», «2», «1»): while their circles overlap mostly.
 for(const r of rows){
  if(r.items.length<3||new Set(r.items.map(t=>t.str)).size<r.items.length)continue;
  for(const o of rows){
   if(o===r||o.items.length>=3)continue;
   for(const t of [...o.items]){
    if(Math.abs(t.y-r.y)>Math.max(4,t.ring.r*.5)||r.items.some(u=>u.str===t.str))continue;
    // In its place by x the order goes on through it, a step of one or two (letters skip З, Й, О…).
    const list=[...r.items,t].sort((a,b)=>a.x-b.x),rk=a=>axisRank(a.str),k=list.indexOf(t),way=Math.sign(rk(list.at(-1))-rk(list[0]));
    const fits=(a,b)=>{const d=(rk(b)-rk(a))*way;return d>=1&&d<=2};
    if(!way||k>0&&!fits(list[k-1],t)||k<list.length-1&&!fits(t,list[k+1]))continue;
    r.items.push(t);r.x0=Math.min(r.x0,t.x);r.x1=Math.max(r.x1,t.x);o.items.splice(o.items.indexOf(t),1)
   }
  }
 }
 return rows.filter(r=>r.items.length>=min).map((r,i)=>({name:"по осям "+r.items.sort((a,b)=>a.x-b.x).map(t=>t.str).slice(0,1)+"–"+r.items.at(-1).str+" №"+(i+1),
  x:(r.x0+r.x1)/2,y:r.y,x0:r.x0,x1:r.x1,items:r.items,below:true}))
}
// (byGap: a row under the text across first — the levels «+8,140», «+6,820» right of «О10» of 5-5 on АР ч.1 л.14, the
// row «А», «Б» of 6-6 beside it 35 pt higher and 250 pt off — then the nearest down)
function ownerBelow(rows,x,y,byGap=false){
 let best=null;const gap=r=>x<r.x0?r.x0-x:x>r.x1?x-r.x1:0;
 for(const r of rows)if(r.y>y&&r.y-y<1300&&x>=r.x0-260&&x<=r.x1+260&&(!best||(byGap&&gap(r)!==gap(best)?gap(r)<gap(best):r.y<best.y)))best=r;
 return best
}
// sink (optional): sink.profiles gets the levels written along each row of axes (see below).
function extractSections({segments=[],texts=[]}={},sink=null){
 const aMarks=aMarksOn(texts);
 const titles=sectionsOf(texts),rows=bubbleRows(texts,segments);
 if(!titles.length&&!rows.length)return[];
 // A row of bubbles belongs to the title just above it; rows without a readable title are views of their own.
 for(const r of rows){
  const above=titles.filter(t=>t.y<r.y&&r.y-t.y<900&&t.x>=r.x0&&t.x<=r.x1&&!rows.some(o=>o!==r&&o.y>t.y&&o.y<r.y&&o.x0<=t.x+200&&o.x1>=t.x-200));
  r.view=above.sort((a,b)=>b.y-a.y)[0]||r;
  // (two sections side by side over one row of bubbles read as one — КМ1 л.35 «1-1» and «2-2», each with its «А Б В»:
  //  a text goes to the nearer of the titles on that line)
  if(r.view!==r)r.views=above.filter(t=>Math.abs(t.y-r.view.y)<=30)
 }
 const keys=[...titles,...rows.filter(r=>r.view===r)];
 const views=new Map(keys.map(s=>[s,{levels:[],marks:[]}]));
 for(const t of texts){
  const str=String(t.str).trim(),box=textBox(t);
  const row=ownerBelow(rows,box.cx,box.cy),owner=row?(row.views?.length>1?row.views.reduce((p,q)=>Math.abs(q.x-box.cx)<Math.abs(p.x-box.cx)?q:p):row.view):ownerOf(titles,box.cx,box.cy);if(!owner)continue;
  const mm=Math.abs(t.angle||0)<10?levelOf(str):null;
  // «+9,175 ось» is the level of the members' axis; «-0,400 низ оп.пл.», «+9,595 низ прогона» are of something else.
  const note=mm!==null?str.replace(/^[+\-−±]?\d{1,2}[,.]\d{3}\s*/u,""):"";
  if(mm!==null)views.get(owner).levels.push({mm,y:t.y,x:t.x,w:t.width||0,s:t.size,...(note?{note:/^ось/iu.test(note)?"ось":"другое"}:{})});
  else if(MARK.test(str)&&!skipMark(str,aMarks))views.get(owner).marks.push({mark:str,t,box})
 }
 const horiz=[],vert=[],all=[],slope=[];
 for(const s of segments){
  const dx=Math.abs(s.a.x-s.b.x),dy=Math.abs(s.a.y-s.b.y);
  if(dy>0.3&&dx>=15&&dy/dx<0.3){const [p,q]=s.a.x<s.b.x?[s.a,s.b]:[s.b,s.a];slope.push({p,q})}
  if(dy<=0.3&&dx>=3)all.push({y:s.a.y,x0:Math.min(s.a.x,s.b.x),x1:Math.max(s.a.x,s.b.x)});
  if(dy<=0.3&&dx>=20)horiz.push({y:s.a.y,x0:Math.min(s.a.x,s.b.x),x1:Math.max(s.a.x,s.b.x)});
  else if(dx<=0.3&&dy>=8)vert.push({x:s.a.x,y0:Math.min(s.a.y,s.b.y),y1:Math.max(s.a.y,s.b.y)})
 }
 // Dimension lines: a horizontal line with a size written just over it. Their extension lines run down from them to
 // the members (the chain «2250 2250 …» over the purlins of a roof): such a line beside a label is not a post.
 const sizes=texts.filter(t=>Math.abs(t.angle||0)<10&&/^\d{2,6}$/.test(String(t.str).trim())).map(textBox);
 const dimLines=horiz.filter(h=>sizes.some(z=>z.cx>=h.x0-2&&z.cx<=h.x1+2&&h.y-z.y1>=-0.5&&h.y-z.y1<=5));
 const extension=v=>dimLines.some(h=>v.y0>=h.y-8&&v.y0<=h.y+2&&v.x>=h.x0-6&&v.x<=h.x1+6);
 placeLevels([...views.values()].flatMap(v=>v.levels),all,segments);const out=[];
 // Vertical scale of the sheet from views whose level marks agree unambiguously.
 const sure=[...views.values()].map(v=>fit(v.levels)).filter(f=>f).map(f=>f.b).sort((x,y)=>x-y);
 const scale=sure.length?sure[sure.length>>1]:null;
 for(const [title,view] of views){
  const values=[...new Set(view.levels.map(l=>l.mm))];
  if(values.length<2)continue;
  const f=fit(view.levels,scale);
  if(!f)continue;
  const ys=view.levels.map(l=>l.y),top=Math.min(...ys)-100,bottom=Math.max(...ys)+60;
  const left=Math.min(...view.levels.map(l=>l.x))-60;
  const lo=Math.min(...values)-1000,hi=Math.max(...values)+1500;
  const toMm=y=>{const v=f.a+f.b*y,near=values.reduce((p,c)=>Math.abs(c-v)<Math.abs(p-v)?c:p);
   return Math.abs(near-v)<=SNAP?near:Math.round(v/ROUND)*ROUND};
  for(const m of view.marks){
   const b=m.box;if(b.cy<top||b.cy>bottom||b.cx<left)continue;
   // Horizontal member: the nearest long line just under the label, or just over it.
   let beam=null;
   for(const h of horiz){
    if(h.x1<b.x0-10||h.x0>b.x1+10)continue;
    const below=h.y-b.y1,above=b.y0-h.y;
    const d=below>=-1&&below<=14?Math.max(below,0):above>=-1&&above<=8?Math.max(above,0)+0.5:null;
    if(d!==null&&(!beam||d<beam.d))beam={d,y:h.y,h}
   }
   // The line under the label is the shelf of its leader (as long as the label): the member is where the leader
   // from the shelf's end goes up to.
   if(beam&&beam.h.x1-beam.h.x0<=b.x1-b.x0+16&&beam.h.x0>=b.x0-6){
    const ends=[{x:beam.h.x0,y:beam.h.y},{x:beam.h.x1,y:beam.h.y}];
    let up=null,down=null;
    for(const sg of segments)for(const [p,q] of [[sg.a,sg.b],[sg.b,sg.a]]){
     if(!ends.some(e=>Math.hypot(e.x-p.x,e.y-p.y)<=3))continue;
     // A label over its member (the purlins of a roof section, «К46» on a shelf above the rafter): the leader goes down
     // from the shelf to the member's symbol, whose top is the member's level.
     if(q.y>p.y+5&&Math.abs(q.x-p.x)<=(q.y-p.y)*1.5&&!extension({x:q.x,y0:p.y})&&(!down||q.y<down.y))down=q;
     if(q.y>p.y-5)continue;
     // A leader may break once at the shelf end: follow one more piece going on up.
     let far=q;
     for(const sg2 of segments)for(const [p2,q2] of [[sg2.a,sg2.b],[sg2.b,sg2.a]])if(sg2!==sg&&Math.hypot(p2.x-far.x,p2.y-far.y)<=1&&q2.y<far.y-3&&Math.abs(q2.y-p2.y)>Math.abs(q2.x-p2.x)*0.3)far=q2;
     if(!up||far.y<up.y)up=far
    }
    // (a leader ending at a small symbol on the member — the clip of a bracket on the wall, КМ1 л.35 «Кр1», 7 pt under
    //  its line at +5,400 — takes the written level within 10 pt, not the symbol)
    if(up){const on=horiz.find(h=>Math.abs(h.y-up.y)<=4&&h.x0<=up.x+3&&h.x1>=up.x-3);
     const lv=on?null:view.levels.filter(l=>!l.note&&Math.abs(l.y-up.y)<=10&&l.x<up.x).sort((p,q)=>Math.abs(p.y-up.y)-Math.abs(q.y-up.y))[0];
     beam={d:0,y:on?on.y:lv?lv.y:up.y}}
    else if(down)beam={d:0,y:down.y}
   }
   // A pitched member (a beam broken at the ridge): sloped lines just over or under the label, nearer than a level one.
   const yAt=(l,x)=>l.p.y+(l.q.y-l.p.y)*(x-l.p.x)/(l.q.x-l.p.x);
   let pitched=null;
   for(const l of slope){
    if(l.q.x<b.x0||l.p.x>b.x1)continue;
    const x=Math.max(l.p.x,Math.min(l.q.x,b.cx)),y=yAt(l,x),below=y-b.y1,above=b.y0-y;
    const d=below>=-1&&below<=14?Math.max(below,0):above>=-1&&above<=8?Math.max(above,0)+0.5:null;
    if(d!==null&&(!pitched||d<pitched.d))pitched={d,l}
   }
   if(pitched&&(!beam||pitched.d<beam.d)){
    // Follow the line both ways through joints (gaps at columns); the ridge is where the slope changes sign.
    const chain=[pitched.l],sign=l=>Math.sign(l.q.y-l.p.y);
    for(let grown=true;grown;){grown=false;
     const first=chain[0],last=chain[chain.length-1];
     const left=slope.find(l=>!chain.includes(l)&&Math.abs(l.q.x-first.p.x)<=6&&Math.abs(l.q.y-first.p.y)<=1.2&&l.q.x<=first.p.x+0.5);
     if(left){chain.unshift(left);grown=true}
     const right=slope.find(l=>!chain.includes(l)&&Math.abs(l.p.x-last.q.x)<=6&&Math.abs(l.p.y-last.q.y)<=1.2&&l.p.x>=last.q.x-0.5);
     if(right){chain.push(right);grown=true}
    }
    const pts=[chain[0].p,...chain.map(l=>l.q)],top=pts.reduce((a,c)=>c.y<a.y?c:a),a=pts[0],z=pts[pts.length-1];
    const rises=chain.some(l=>sign(l)<0&&l.q.x<=top.x+0.5),falls=chain.some(l=>sign(l)>0&&l.p.x>=top.x-0.5);
    if(rises&&falls&&top.x>a.x+20&&top.x<z.x-20){
     const end=toMm((a.y+z.y)/2),drawn=Math.round((end+f.b*(top.y-(a.y+z.y)/2))/ROUND)*ROUND;
     // The level written at the ridge wins over the measured rise ("+10,000" over a ridge drawn 120 mm up).
     const mark=view.levels.filter(l=>Math.abs(l.x+l.w/2-top.x)<=70&&l.mm>end&&l.mm<=end+1000).sort((p,q)=>Math.abs(p.x+p.w/2-top.x)-Math.abs(q.x+q.w/2-top.x))[0];
     const ridge=mark?mark.mm:drawn;
     if(end>=lo&&end<=hi&&ridge>end){beam=null;Object.assign(m,{ridge:{end,ridge,t:Math.round((top.x-a.x)/(z.x-a.x)*100)/100,len:Math.round(Math.abs(f.b)*(z.x-a.x)/10)*10}})}
    }
   }
   // Post: the vertical line next to the label, followed up and down through joints.
   let post=null;
   for(const v of vert){
    const d=Math.min(Math.abs(v.x-b.x0),Math.abs(v.x-b.x1));
    if(d>16||v.y1<b.y0||v.y0>b.y1||extension(v))continue;
    if(!post||d<post.d||d===post.d&&v.y1-v.y0>post.y1-post.y0)post={d,x:v.x,y0:v.y0,y1:v.y1}
   }
   // A column label written under the column's foot, its leader slanting down to it: the longest line ending just
   // above the label, beside it.
   if(!post)for(const v of vert){
    if(v.y1>b.y0+2||v.y1<b.y0-30||v.x<b.x0-26||v.x>b.x1+26||v.y1-v.y0<60)continue;
    if(!post||v.y1-v.y0>post.y1-post.y0)post={d:0,x:v.x,y0:v.y0,y1:v.y1}
   }
   if(post){
    let grown=true;
    while(grown){grown=false;
     for(const v of vert)if(Math.abs(v.x-post.x)<=0.5&&v.y0<=post.y1+4&&v.y1>=post.y0-4&&(v.y0<post.y0||v.y1>post.y1)){post.y0=Math.min(post.y0,v.y0);post.y1=Math.max(post.y1,v.y1);grown=true}}
   }
   const rec={mark:m.mark,section:title.name};
   if(beam){const z=toMm(beam.y);if(z>=lo&&z<=hi)rec.beam_mm=z}
   if(m.ridge){rec.beam_mm=m.ridge.end;rec.ridge_mm=m.ridge.ridge;rec.ridge_t=m.ridge.t;rec.ridge_len_mm=m.ridge.len;delete m.ridge}
   if(post){
    const z1=toMm(post.y0),z0=toMm(post.y1);
    // A post outline that runs on into the foundation gets the bottom of the other posts.
    if(z1<=hi&&z1-z0>=500){rec.z0_mm=z0>=lo?z0:null;rec.z1_mm=z1}
   }
   // (The levels read for the view's marks, for its profile below.)
   if(rec.beam_mm!==undefined)(view.read=view.read||[]).push([m.mark,rec.beam_mm],...(rec.ridge_mm!==undefined?[[m.mark,rec.ridge_mm]]:[]));
   // The lowest and highest levels of the view: a ladder drawn in it stands between them (ГПЭС М1.27 «4-4»: +0,210 …
   // +7,890).
   if(rec.beam_mm!==undefined||rec.z1_mm!==undefined)out.push({...rec,span_mm:[Math.min(...values),Math.max(...values)]})
  }
 }
 // The levels written along a row of axes (a section across a pitched roof, ГПЭС М1.5 «3-3»: «+9,325» at the eaves,
 // «+9,595», «+9,865» at the next axes, «+10,000» at the ridge, «+9,175 ось» under them), each with its place among the
 // axes: the plan builds the slope of the roof from them (src/ai-montage-plan.js roofProfiles) — one mark of a roof beam
 // is used all along the slope, and its reading above gives it one level only. A level's arrow stands beside its axis:
 // within a quarter of the bay it is at the axis; farther (the ridge between two axes) it is where its arrow points.
 if(sink){
  sink.profiles=[];
  for(const r of rows){
   const view=views.get(r.view);if(!view)continue;
   const axes=r.items.map(t=>({label:t.str,x:t.ring.x})).sort((a,b)=>a.x-b.x);
   if(axes.length<3||new Set(axes.map(a=>a.label)).size<axes.length)continue;
   const at=x=>{
    let k=0;for(let i=1;i<axes.length;i++)if(Math.abs(axes[i].x-x)<Math.abs(axes[k].x-x))k=i;
    const n=k>0?axes[k-1]:axes[k+1],bay=Math.min(...[axes[k-1],axes[k+1]].filter(Boolean).map(o=>Math.abs(o.x-axes[k].x)));
    if(Math.abs(x-axes[k].x)<=bay/4)return[axes[k].label,n.label,0];
    let i=0;while(i<axes.length-2&&x>axes[i+1].x)i++;
    return[axes[i].label,axes[i+1].label,Math.round((x-axes[i].x)/(axes[i+1].x-axes[i].x)*1000)/1000]
   };
   const levels=view.levels.filter(l=>l.note!=="другое").map(l=>({mm:l.mm,...(l.note?{axis:true}:{}),at:at(l.tip?l.tx:l.x+l.w/2)}));
   // The marks of the view with the levels read for them above (a mark without one: null): the plan takes the levels
   // near those of its own members only — not those of another roof or of the wall girts in the same section.
   const read=new Map();for(const [mark,z] of view.read||[])(read.get(mark)||read.set(mark,[]).get(mark)).push(z);
   const marks=[...new Set(view.marks.map(m=>m.mark))].slice(0,80).map(mark=>[mark,...(read.get(mark)||[null])]);
   if(levels.length>=2)sink.profiles.push({section:r.view.name,axes:axes.map(a=>a.label),levels,marks})
  }
 }
 const bottoms=new Map();
 for(const r of out)if(r.z0_mm!==null&&r.z0_mm!==undefined)bottoms.set(r.z0_mm,(bottoms.get(r.z0_mm)||0)+1);
 const common=[...bottoms].sort((a,b)=>b[1]-a[1])[0]?.[0];
 for(const r of out)if(r.z0_mm===null){if(common!==undefined&&common<r.z1_mm-500){r.z0_mm=common;r.bottom_guess=true}else{delete r.z0_mm;delete r.z1_mm}}
 return out.filter(r=>r.beam_mm!==undefined||r.z1_mm!==undefined)
}

// «низ на отм. +0,050 / верх +4,100» written on the small views drawn beside a plan (its side views «А», «Б», «В» under
// it, ГПЭС М1.1 «Схема расположения стоек фахверка боксов»: four such pairs 110–240 pt under the plan, none within
// it): when every pair there is the same, they are the levels of the scheme's members. A pair inside another scheme or
// nearer to another scheme is not this one's; pairs that disagree say nothing for the whole scheme.
function nearbySchemeNotes(texts,schemes,reach=300){
 const gap=(b,c)=>Math.hypot(Math.max(b.x0-c.x,0,c.x-b.x1),Math.max(b.y0-c.y,0,c.y-b.y1));
 for(const s of schemes){
  if(s.error||!s.bbox||s.levelNotes)continue;
  const near=[];
  for(const t of texts){const b=textBox(t),c={x:b.cx,y:b.cy},d=gap(s.bbox,c);
   if(d<=90||d>reach)continue;
   if(schemes.some(o=>o!==s&&!o.error&&o.bbox&&gap(o.bbox,c)<=d))continue;
   if(/низ|верх/iu.test(String(t.str))&&LEVEL_IN.test(String(t.str)))near.push(t)}
  if(near.length<2)continue;
  const got=schemeNotes(near,{x0:-1e9,x1:1e9,y0:-1e9,y1:1e9}).notes.filter(n=>n.z0_mm!==null&&n.z1_mm!==null);
  if(got.length<2||got.some(n=>n.z0_mm!==got[0].z0_mm||n.z1_mm!==got[0].z1_mm)||!(got[0].z1_mm>got[0].z0_mm))continue;
  s.levelNotes={notes:[],z0_mm:got[0].z0_mm,z1_mm:got[0].z1_mm,beside:got.length}
 }
 return schemes
}
// "низ на отм. +0,050" / "верх +4,100" near the elements of one scheme, paired when written together.
function schemeNotes(texts,bbox,title=""){
 const pad=90,notes=[];
 const read=(str,x,y)=>{
  const s=String(str);const low=/низ/iu.exec(s),up=/верх/iu.exec(s);if(!low&&!up)return;
  const value=LEVEL_IN.exec(s);if(!value)return;
  const mm=levelMm(value[1].replace("−","-"));if(mm===null)return;
  notes.push({kind:up&&(!low||up.index<low.index)?"top":"bottom",mm,x,y})
 };
 for(const t of texts){
  const b=textBox(t);
  if(b.cx<bbox.x0-pad||b.cx>bbox.x1+pad||b.cy<bbox.y0-pad||b.cy>bbox.y1+pad)continue;
  read(t.str,b.cx,b.cy)
 }
 // "(верх балок на отм. +4,500)" in the title is valid for the whole scheme.
 const whole=[];
 for(const m of String(title).matchAll(/(низ|верх)[^+\-−\d]{0,30}([+\-−]?\d{1,2}[,.]\d{3})/giu)){
  const mm=levelMm(m[2].replace("−","-"));if(mm!==null)whole.push({kind:/верх/iu.test(m[1])?"top":"bottom",mm})
 }
 // «Схема расположения элементов покрытия на отм. +13,150»: the level of the members of that plan.
 if(!whole.length){const m=/на\s+отм\s*\.?\s*([+\-−]?\d{1,2}[,.]\d{3})/iu.exec(String(title));if(m){const mm=levelMm(m[1].replace("−","-"));if(mm!==null)whole.push({kind:"top",mm})}}
 const pairs=[],used=new Set();
 for(const n of notes){
  if(used.has(n))continue;used.add(n);
  const other=notes.find(o=>!used.has(o)&&o.kind!==n.kind&&Math.abs(o.y-n.y)<=40&&Math.abs(o.x-n.x)<=200);
  if(other)used.add(other);
  const low=n.kind==="bottom"?n:other,up=n.kind==="top"?n:other;
  pairs.push({x:n.x,y:n.y,z0_mm:low?.mm??null,z1_mm:up?.mm??null})
 }
 const t0=whole.find(w=>w.kind==="bottom")?.mm??null,t1=whole.find(w=>w.kind==="top")?.mm??null;
 return{notes:pairs,z0_mm:t0,z1_mm:t1}
}

// Elevations "Схема расположения элементов фахверка по оси "1"" / "по ряду А": a vertical plane on one grid line.
// Positions along the plane come from the axis bubbles and the spans between them, heights from the level marks,
// members from the lines next to their marks. Returned in the scheme format with the members' own heights.
const LETTERS="АБВГДЕЖЗИКЛМНПРСТУФХЦЧШЩЭЮЯ";
// Numbered axes may carry a letter prefix or a fraction: «О3», «04/1» are numbered, «Б» is lettered.
const numbered=n=>/\d/.test(String(n));
const axisRank=n=>{const m=/(\d+)(?:\/(\d+))?/.exec(String(n));return m?Number(m[1])+(m[2]?Number(m[2])/100:0):1000+LETTERS.indexOf(String(n).toUpperCase())};
function elevationTitles(texts){
 const out=[];
 for(const t of texts){
  let m=/по\s+(оси|ряду)\s*"?([0-9А-ЯЁ]{0,3})"?\s*$/iu.exec(String(t.str).trim());
  // «… в рядах "К-В" по оси "02-03"» (055 КМД М1.5: the gable framing on the truss У125 between the axes, 03 − 1 050): a
  // view between two axes — read on the second, its own line found at placement (kmdBetweenAxes)
  let range=null;if(!m){const r=/по\s+оси\s*["«]?\s*([0-9]{1,2}|[А-ЯЁ])\s*[-–]\s*([0-9]{1,2}|[А-ЯЁ])\s*["»]?\s*$/iu.exec(String(t.str).trim());if(r){m=[r[0],"оси",r[2]];range=[r[1],r[2]]}}
  // «… в осях Б / О3-О8», «… в осях О3/Л-К, О3/В-Б»: one axis, then the range along it.
  const across=!m&&/в\s+осях\s+([А-ЯЁ]\s*\d{0,2}(?:\s*\/\s*\d)?|\d{1,3})\s*\/\s*[0-9А-ЯЁ]/iu.exec(String(t.str).trim());
  if(across&&!/[-–]/.test(across[1]))m=[across[0],"",across[1].replace(/\s+/g,"")];
  if(!m||Math.abs(t.angle||0)>=10)continue;
  let name=m[2];
  if(!name){
   const next=texts.find(o=>o!==t&&Math.abs(o.y-t.y)<=2&&o.x>=t.x+t.width*.6&&o.x<=t.x+t.width+60&&/^["«]?[0-9А-ЯЁ]{1,3}["»]?$/u.test(String(o.str).trim()));
   if(next)name=String(next.str).replace(/["«»]/g,"").trim()
  }
  if(name)out.push({str:String(t.str).trim()+" «"+name+"»",name:cyrAxis(name.toUpperCase()),x:t.x+t.width/2,y:t.y,...(range?{between:range.map(n=>cyrAxis(n.toUpperCase()))}:{})})
 }
 return out
}
// Members named by the leaders of one label that make one frame — two rails and the posts standing from one to the other
// (a window frame): the whole frame, with the posts no leader names. Returned along the elevation (u, mm) with its
// members from its start and bottom; null when the members stand apart (one mark on two separate posts or girts).
// A line with another parallel to it 1.2-8 pt off along at least half of it: one edge of a member drawn in two lines.
function edgeOf(i,segments,lines){
 const s=segments[i];if(!s)return false;
 const l=Math.hypot(s.b.x-s.a.x,s.b.y-s.a.y);if(!l)return false;
 const u={x:(s.b.x-s.a.x)/l,y:(s.b.y-s.a.y)/l},mid={x:(s.a.x+s.b.x)/2,y:(s.a.y+s.b.y)/2};
 return lines.near(mid,l/2+8).some(j=>{
  if(j===i)return false;const q=segments[j],m=Math.hypot(q.b.x-q.a.x,q.b.y-q.a.y);if(m<l*.3)return false;
  if(Math.abs(u.x*(q.b.y-q.a.y)/m-u.y*(q.b.x-q.a.x)/m)>.02)return false;
  const off=Math.abs(u.x*(q.a.y-s.a.y)-u.y*(q.a.x-s.a.x));if(off<1.2||off>8)return false;
  const t1=(q.a.x-s.a.x)*u.x+(q.a.y-s.a.y)*u.y,t2=(q.b.x-s.a.x)*u.x+(q.b.y-s.a.y)*u.y;
  return Math.min(l,Math.max(t1,t2))-Math.max(0,Math.min(t1,t2))>=l*.5
 })
}
function frameOf(found,segments,along,toZ){
 // along: the place on the elevation of a point, mm, not drawn to the axes (a post 200 mm off an axis stays there).
 const rails=found.filter(f=>f.flat);if(rails.length<2||found.some(f=>!f.flat&&!f.vertical))return null;
 const y0=Math.min(...rails.map(f=>f.line.a.y)),y1=Math.max(...rails.map(f=>f.line.a.y));if(y1-y0<3)return null;
 const span=f=>[Math.min(f.line.a.x,f.line.b.x),Math.max(f.line.a.x,f.line.b.x)];
 const xa=Math.max(...rails.map(f=>span(f)[0])),xb=Math.min(...rails.map(f=>span(f)[1]));if(xb-xa<3)return null;
 // A rail drawn in two lines meets its posts at its inner edge, a few points off the edge the leader found.
 const ends=(lo,hi)=>lo>=y0-8&&lo<=y0+8&&hi>=y1-8&&hi<=y1+8;
 const posts=[];
 // A post a leader names spans from rail to rail; its line may run on a little past one (joined to a stroke beyond).
 for(const f of found)if(f.vertical){const lo=Math.min(f.line.a.y,f.line.b.y),hi=Math.max(f.line.a.y,f.line.b.y);
  if(lo>y0+8||hi<y1-8||lo<y0-30||hi>y1+30||f.line.a.x<xa-8||f.line.a.x>xb+8)return null;posts.push(f.line.a.x)}
 // Rails between the top and the bottom one meet the posts too.
 if(!posts.length&&!segments.some(q=>Math.abs(q.a.x-q.b.x)<=.3&&q.a.x>=xa-1&&q.a.x<=xb+1&&ends(Math.min(q.a.y,q.b.y),Math.max(q.a.y,q.b.y))))return null;
 const u0=Math.min(...found.flatMap(f=>[f.a.u,f.b.u])),u1=Math.max(...found.flatMap(f=>[f.a.u,f.b.u])),zb=toZ(y1),zt=toZ(y0);
 // Posts between the rails within the frame's bay: a vertical line from one to the other, a post drawn in two lines
 // taken once. A column running on past the rails (the wall's post the frame is fixed to) is no part of it.
 const vert=segments.filter(q=>Math.abs(q.a.x-q.b.x)<=.3);
 const beyond=q=>vert.some(o=>{if(Math.abs(o.a.x-q.a.x)>.3||(Number(o.w)||1)<(Number(q.w)||1)*.8)return false;
  const lo=Math.min(o.a.y,o.b.y),hi=Math.max(o.a.y,o.b.y);return lo<y0-10&&hi>=y0-10||hi>y1+10&&lo<=y1+10});
 // A post is drawn as heavily as the rails (a thinner line there is an end plate, a gusset, a column of another set).
 const heavy=Math.min(...rails.map(f=>Number(segments.find(q=>Math.abs(q.a.y-f.line.a.y)<.3&&Math.abs(q.a.y-q.b.y)<.3&&Math.min(q.a.x,q.b.x)<=Math.max(f.line.a.x,f.line.b.x)&&Math.max(q.a.x,q.b.x)>=Math.min(f.line.a.x,f.line.b.x))?.w)||0));
 for(const q of vert){
  if(posts.some(x=>Math.abs(x-q.a.x)<.3)||heavy>0&&(Number(q.w)||heavy)<heavy*.8)continue;
  const u=along(q.a.x);if(u<u0-50||u>u1+50)continue;
  if(ends(Math.min(q.a.y,q.b.y),Math.max(q.a.y,q.b.y))&&!beyond(q))posts.push(q.a.x)
 }
 // The two lines of one post (its edges, a profile's width apart) are one post at their middle.
 posts.sort((p,q)=>p-q);
 for(let i=posts.length-1;i>0;i--)if(Math.abs(along(posts[i])-along(posts[i-1]))<=250){posts[i-1]=(posts[i-1]+posts[i])/2;posts.splice(i,1)}
 if(!posts.length||rails.some(f=>f.line.a.y>y0+1&&f.line.a.y<y1-1&&!posts.some(x=>x>=span(f)[0]-8&&x<=span(f)[1]+8)))return null;
 const r=v=>Math.round(v);
 const members=[...rails.map(f=>[r(Math.min(f.a.u,f.b.u)-u0),r(f.a.z-zb),r(Math.max(f.a.u,f.b.u)-u0),r(f.b.z-zb),f.line.a.y<=y0+1?"top":f.line.a.y>=y1-1?"bottom":"mid",""]),
  ...posts.map(x=>{const u=Math.max(0,Math.min(u1-u0,along(x)-u0));return[r(u),0,r(u),r(zt-zb),"post",""]})];
 return{u0,u1,z0:zb,z1:zt,members}
}
// A welded frame of two posts and crossbars (ГПЭС М1.18: «К100», the door frame Тр.□100×4 of л. 82 — posts 2210 and the
// crossbar 920 between them — standing from the girt К161 to К159; л. 168–190: «элементы из стоек фахверка» В182…В245):
// its label lies on a crossbar or along a post (В212, В234 turned up a post), the other post carries no label of its own,
// the posts run from a member to a member (or stand on the floor) and no farther. The label names the whole frame.
// `f` — the member found by the label; `labelled(x, y0, y1)` — a mark written along a post there; `flatLabelled(y, x0,
// x1)` — a mark of another member written along a crossbar there.
function postsFrameOf(f,segments,along,toZ,labelled,cx,flatLabelled){
 const flat=segments.filter(q=>Math.abs(q.a.y-q.b.y)<=.3),vertAll=segments.filter(q=>Math.abs(q.a.x-q.b.x)<=.3);
 const w=q=>Number(q.w)||0,mm=(x0,x1)=>Math.abs(along(x1)-along(x0));
 // The lines of a post at x: on it or out of it (`out` ±1, 0 — either way), its edges 250 mm apart at most, across y.
 let heavy=0;
 const postAt=(x,out,ys)=>{const lines=vert.filter(q=>{const d=(q.a.x-x)*(out||1);return(out?d>=-1.5:true)&&mm(x,q.a.x)<=250&&ys.every(y=>Math.min(q.a.y,q.b.y)<y-8&&Math.max(q.a.y,q.b.y)>y+8)});
  if(!lines.length)return null;
  return{x:lines.reduce((a,q)=>a+q.a.x,0)/lines.length,lo:Math.min(...lines.map(q=>Math.min(q.a.y,q.b.y))),hi:Math.max(...lines.map(q=>Math.max(q.a.y,q.b.y))),xs:lines.map(q=>q.a.x)}};
 let vert=[],L=null,R=null;
 if(f.flat){
  const y=f.line.a.y;
  // The crossbar as drawn heavily: the line found may run on into a thin extension line of a dimension beside it
  // (М1.18, ось 1: «910» by the crossbar of К100).
  const on=flat.filter(q=>Math.abs(q.a.y-y)<.3&&Math.min(q.a.x,q.b.x)<=Math.max(f.line.a.x,f.line.b.x)+1&&Math.max(q.a.x,q.b.x)>=Math.min(f.line.a.x,f.line.b.x)-1);
  heavy=Math.max(0,...on.map(w));
  const runs=[];for(const q of on.filter(q=>!heavy||(w(q)||heavy)>=heavy*.8).map(q=>[Math.min(q.a.x,q.b.x),Math.max(q.a.x,q.b.x)]).sort((p,q)=>p[0]-q[0])){
   const r=runs[runs.length-1];if(r&&q[0]<=r[1]+3)r[1]=Math.max(r[1],q[1]);else runs.push(q.slice())}
  const run=runs.sort((p,q)=>Math.max(0,p[0]-cx,cx-p[1])-Math.max(0,q[0]-cx,cx-q[1]))[0];if(!run)return null;
  const [xa,xb]=run;if(xb-xa<6)return null;
  vert=vertAll.filter(q=>!heavy||(w(q)||heavy)>=heavy*.8);
  L=postAt(xa,-1,[y]);R=postAt(xb,1,[y])
 }else if(f.vertical){
  // A label along a post: the crossbars leaving it to one side only, all ending at one other post.
  const x=f.line.a.x,lo=Math.min(f.line.a.y,f.line.b.y),hi=Math.max(f.line.a.y,f.line.b.y);
  heavy=Math.max(0,...vertAll.filter(q=>Math.abs(q.a.x-x)<.3&&Math.min(q.a.y,q.b.y)<=hi&&Math.max(q.a.y,q.b.y)>=lo).map(w));
  vert=vertAll.filter(q=>!heavy||(w(q)||heavy)>=heavy*.8);
  const S=postAt(x,0,[(lo+hi)/2]);if(!S)return null;
  const sides=[-1,1].map(out=>{const edge=out>0?Math.max(...S.xs):Math.min(...S.xs);
   const bars=flat.filter(q=>(!heavy||(w(q)||heavy)>=heavy*.8)&&q.a.y>S.lo+8&&q.a.y<S.hi-8&&[[q.a,q.b],[q.b,q.a]].some(([p,o])=>Math.abs(p.x-edge)<=1.5&&(o.x-p.x)*out>3));
   if(!bars.length)return null;
   const far=bars.map(q=>out>0?Math.max(q.a.x,q.b.x):Math.min(q.a.x,q.b.x));if(Math.max(...far)-Math.min(...far)>1.5)return null;
   const P=postAt(far[0],out,bars.map(q=>q.a.y));return P?{P,out}:null}).filter(Boolean);
  if(sides.length!==1)return null;
  [L,R]=sides[0].out>0?[S,sides[0].P]:[sides[0].P,S]
 }
 if(!L||!R||R.x-L.x<3)return null;
 if(Math.abs(L.lo-R.lo)>8||Math.abs(L.hi-R.hi)>8)return null;
 const yt=Math.min(L.lo,R.lo),yb=Math.max(L.hi,R.hi),li=Math.max(...L.xs),ri=Math.min(...R.xs);
 // An end of a post on another member (a girt drawn across it) — one at least: a door frame stands on the floor (В207) —,
 // the post going no farther (a column runs on).
 const onMember=(P,yy)=>flat.some(q=>Math.abs(q.a.y-yy)<=3&&Math.min(q.a.x,q.b.x)<=Math.min(...P.xs)+1&&Math.max(q.a.x,q.b.x)>=Math.max(...P.xs)-1&&Math.abs(q.b.x-q.a.x)>=ri-li);
 const beyond=P=>vert.some(o=>{const lo=Math.min(o.a.y,o.b.y),hi=Math.max(o.a.y,o.b.y);return P.xs.some(x=>Math.abs(o.a.x-x)<=.3)&&hi>=yt-3&&lo<=yb+3&&(lo<yt-10||hi>yb+10)});
 for(const P of [L,R])if(!onMember(P,P.lo)&&!onMember(P,P.hi)||beyond(P)||labelled(P.x,yt,yb))return null;
 // Nothing stands between the posts: short posts under a crossbar there are of another member (М1.18: the post В243, the
 // crossbar of В242 to the door post with its two short posts under it).
 if(vert.some(q=>q.a.x>li+1.5&&q.a.x<ri-1.5&&Math.min(q.a.y,q.b.y)<yb-3&&Math.max(q.a.y,q.b.y)>yt+3&&Math.abs(q.b.y-q.a.y)>3))return null;
 // The crossbars: heavy lines from post to post between their ends, each by its middle (its two edges a tube's width
 // apart), no other mark written along one.
 const edges=flat.filter(q=>(!heavy||(w(q)||heavy)>=heavy*.8)&&q.a.y>yt+3&&q.a.y<yb-3&&Math.min(q.a.x,q.b.x)<=li+2&&Math.max(q.a.x,q.b.x)>=ri-2&&Math.abs(q.b.x-q.a.x)<=ri-li+4).map(q=>q.a.y).sort((a,b)=>a-b);
 if(!edges.length)return null;
 // (a tube's edges 200 mm apart at most, by the scale of the posts: a level mark near both would draw them together)
 const k=Math.abs(toZ(yt)-toZ(yb))/Math.max(1,yb-yt),bars=[];
 for(const y of edges){const g=bars[bars.length-1];if(g&&(y-g[0])*k<=200)g.push(y);else bars.push([y])}
 const ys=bars.map(g=>(g[0]+g[g.length-1])/2);
 if(ys.some(y=>flatLabelled(y,li,ri)))return null;
 const u0=Math.min(along(L.x),along(R.x)),u1=Math.max(along(L.x),along(R.x)),zb=toZ(yb),zt=toZ(yt),r=v=>Math.round(v);
 if(u1-u0<200||zt-zb<300)return null;
 const span=r(u1-u0),H=r(zt-zb);
 return{u0:r(u0),u1:r(u1),z0:zb,z1:zt,members:[[0,0,0,H,"post",""],[span,0,span,H,"post",""],...ys.map(y=>{const z=r(H*(yb-y)/(yb-yt));return[0,z,span,z,"mid",""]})]}
}
// Wall girts and the like are often marked without a number («Рр», «Рн», «Рст»): such a word repeated on the sheet
// (three times or more) is a mark of the elevation; ordinary short words are not.
const NOT_WORD_MARK=/^(?:Поз|Вид|Ось|Оси|Узел|Лист|См|Гр|Кол|Отм|Шаг|Изм|Нет|Тип|Ряд|Для|Под|Над|Низ|Верх|Все|При|Или|Шт|Мм|Кг|Сеч|Ст)$/u;
// A post on an elevation as far as it is drawn in its own weight: past its end a thin line on its line (0.3 pt at most,
// half its weight or less) is the extension line of a dimension under it, not the post (ГПЭС М1.19, ось «Ж»: «К97»
// between the rails at +7,380 and +8,720 read from +6,800 by the line of «1200» under the window; the engineer,
// 31.10.2026: «также в воздухе вместе с метизами висит»).
function thickEnds(line,segments,lines){
 const len=Math.hypot(line.b.x-line.a.x,line.b.y-line.a.y);if(!(len>1)||!lines?.near)return line;
 const u={x:(line.b.x-line.a.x)/len,y:(line.b.y-line.a.y)/len},at=t=>({x:line.a.x+u.x*t,y:line.a.y+u.y*t});
 const thick=[],thin=[];
 for(const i of lines.near(at(len/2),len/2+4)){
  const s=segments[i],l=Math.hypot(s.b.x-s.a.x,s.b.y-s.a.y);if(l<1)continue;
  const v={x:(s.b.x-s.a.x)/l,y:(s.b.y-s.a.y)/l};if(Math.abs(u.x*v.y-u.y*v.x)>.02||Math.abs(u.x*(s.a.y-line.a.y)-u.y*(s.a.x-line.a.x))>.8)continue;
  const t1=(s.a.x-line.a.x)*u.x+(s.a.y-line.a.y)*u.y,t2=(s.b.x-line.a.x)*u.x+(s.b.y-line.a.y)*u.y,w=Number(s.w);
  (w>0&&w<=.3?thin:thick).push({lo:Math.min(t1,t2),hi:Math.max(t1,t2),w})}
 const wt=Math.max(0,...thick.map(p=>p.w).filter(w=>w>0));if(!thick.length||!thin.length||!(wt>=.45))return line;
 const lo=Math.min(...thick.map(p=>p.lo)),hi=Math.max(...thick.map(p=>p.hi));
 const past=(a,b)=>thin.some(p=>p.hi>a+.5&&p.lo<b-.5)&&thin.every(p=>p.w*1.8<=wt);
 const t0=lo>.5&&past(0,lo)?Math.max(0,lo):0,t1=hi<len-.5&&past(hi,len)?Math.min(len,hi):len;
 return t1-t0>=len-.01?line:{a:at(t0),b:at(t1)}
}
function extractElevations({segments=[],texts=[]}={},page=1){
 const aMarks=aMarksOn(texts);
 const counts=new Map();for(const t of texts){const s=String(t.str).trim();if(/^[А-ЯЁ][а-яё]{1,2}$/u.test(s)&&!NOT_WORD_MARK.test(s))counts.set(s,(counts.get(s)||0)+1)}
 const wordMarks=new Set([...counts].filter(([,n])=>n>=3).map(([s])=>s));
 const titles=elevationTitles(texts);if(!titles.length)return[];
 // (two bubbles make a row only when they are the ends the title names — «в осях Б-А по оси 8» of КМ2 л.14 ИР-71535)
 const rows=bubbleRows(texts,segments,2);if(!rows.length)return[];
 const spanOf=t=>{const m=/в\s+осях\s+["«]?([0-9А-ЯЁA-Z]{1,3})\s*[-–]\s*([0-9А-ЯЁA-Z]{1,3})/iu.exec(t.str);return m?[m[1],m[2]].map(n=>cyrAxis(n.toUpperCase())):null};
 // (views side by side under titles on one line — eleven girt elevations on КМ2 л.14 ИР-71535 — share their rows of
 //  bubbles at one height: each view takes the part of the row between the middles to the titles beside it)
 const sideOf=title=>{const sib=titles.filter(o=>Math.abs(o.y-title.y)<=40).sort((a,b)=>a.x-b.x),k=sib.indexOf(title);
  return{lo:k>0?(sib[k-1].x+title.x)/2:-Infinity,hi:k<sib.length-1?(sib[k+1].x+title.x)/2:Infinity}};
 const lines=buildLineIndex(segments),schemes=[];
 const horiz=segments.filter(s=>Math.abs(s.a.y-s.b.y)<=.3&&Math.abs(s.a.x-s.b.x)>=3).map(s=>({y:s.a.y,x0:Math.min(s.a.x,s.b.x),x1:Math.max(s.a.x,s.b.x)}));
 // A view without a single level mark (КМ2 л.14 ИР-71535 «по оси А»: only the chain 2180 / 830 / 1100 from the floor)
 // is read after the others: the scale of its bubbles over the dimensions under them, the floor its posts stand on at the
 // level most of the views beside it start from.
 const queue=titles.map(title=>({title})),floors=[],scales=[];
 // Labels of the elevation: shipping marks, word marks, «Ст1» / «Ст 1» of the posts (a steel grade is never written
 // alone on a member), and one lowercase letter — «а» of the short posts — when the sheet writes it on members often.
 const lowerCount=new Map();for(const t of texts){const s=String(t.str).trim();if(/^[а-я]$/u.test(s))lowerCount.set(s,(lowerCount.get(s)||0)+1)}
 const postMark=s=>/^Ст\s?\d{1,2}$/u.test(s)?s.replace(/\s+/g,""):null;
 const floorFit=(title,row,region)=>{
  if(!floors.length)return null;
  const mid=a=>{const b=[...a].sort((x,y)=>x-y);return b[b.length>>1]};
  const vote=new Map();for(const v of floors)vote.set(v,(vote.get(v)||0)+1);
  const floor=[...vote].sort((a,b)=>b[1]-a[1]||a[0]-b[0])[0][0];
  const pts=row.items.map(t=>t.x+(t.width||0)/2).sort((a,b)=>a-b),guess=mid(scales);
  const dims=region.filter(t=>Math.abs(t.angle||0)<10&&/^\d{3,5}$/.test(String(t.str).trim())).map(t=>Number(t.str));
  const got=[];for(let i=1;i<pts.length;i++){const d=pts[i]-pts[i-1],m=dims.filter(v=>Math.abs(v-d*guess)<=d*guess*.06);if(m.length)got.push(m[0]/d)}
  const scale=got.length?mid(got):guess,x0=pts[0]-20,x1=pts[pts.length-1]+20;
  // the floor: the long line under the view where most of its posts end
  let best=null;
  for(const h of horiz){if(h.y<=title.y||h.y>=row.y||h.x1-h.x0<(x1-x0)*.5||h.x1<x0||h.x0>x1)continue;
   const n=segments.filter(v=>Math.abs(v.a.x-v.b.x)<=.3&&v.a.x>=x0&&v.a.x<=x1&&Math.abs(v.a.y-v.b.y)>=15&&Math.abs(Math.max(v.a.y,v.b.y)-h.y)<=1.5).length;
   if(n>=3&&(!best||n>best.n||n===best.n&&h.y>best.y))best={y:h.y,n}}
  return best?{a:floor+scale*best.y,b:-scale,floor,y:best.y}:null};
 for(let qi=0;qi<queue.length;qi++){
  const {title,fixed}=queue[qi];
  const side=sideOf(title),span=spanOf(title);
  const part=r=>{const items=r.items.filter(t=>t.x>=side.lo&&t.x<=side.hi);if(!items.length)return null;
   // (055-2026 КМД М1.5 «в осях "03-К" по ряду "К"» over the bubbles 02, 03 only: one end the title names is enough)
   const ok=items.length>=3||items.length===2&&span&&items[0].str!==items[1].str&&(items.every(t=>span.includes(t.str))||items.some(t=>span.includes(t.str))&&span.some(n=>/^[А-ЯЁ]$/u.test(n)));
   return ok?{...r,items,x0:Math.min(...items.map(t=>t.x)),x1:Math.max(...items.map(t=>t.x)),whole:r}:null};
  const row=rows.filter(r=>r.y>title.y&&r.y-title.y<1300).map(part).filter(r=>r&&title.x>=r.x0-300&&title.x<=r.x1+300||r&&r.x0>=side.lo&&r.x1<=side.hi&&side.hi<Infinity).sort((a,b)=>a.y-b.y)[0];
  if(!row)continue;
  const region=texts.filter(t=>{const b=textBox(t);return ownerBelow(rows,b.cx,b.cy)===row.whole&&b.cy>title.y&&b.cx>=side.lo&&b.cx<=side.hi});
  const levelsIn=list=>{const l=list.filter(t=>Math.abs(t.angle||0)<10).map(t=>({mm:levelOf(t.str),y:t.y,x:t.x,w:t.width||0,s:t.size})).filter(l=>l.mm!==null);placeLevels(l,horiz,segments);return l};
  let levels=levelsIn(region),f=fit(levels);
  // (the levels written past the middle to the next view, by the side of the row — ось Н of КМ2 л.14, its levels at the
  //  right beside the view «по оси 09»)
  if(!f){const wide=texts.filter(t=>{const b=textBox(t);return b.cy>title.y&&b.cy<row.y&&b.cx>=row.x0-260&&b.cx<=row.x1+260});
   levels=levelsIn(wide);f=fit(levels);for(const t of wide)if(!region.includes(t)&&levelOf(t.str)!==null)region.push(t)}
  if(!f&&!fixed){queue.push({title,fixed:true});continue}
  if(!f){f=floorFit(title,row,region);if(!f)continue;levels=[{mm:f.floor,y:f.y}]}
  else{floors.push(Math.min(...levels.map(l=>l.mm)));scales.push(Math.abs(f.b))}
  const scale=Math.abs(f.b),values=[...new Set(levels.map(l=>l.mm))];
  // (at a level mark's line — within 3 pt — that level; between two marks drawn in order, by them: a view drawn with a break,
  //  055 КМД М1.5 row В «6500» from −0,100 to +8,400 drawn short, put the girts У110 +8,400 and У109 +9,710 at +8,640 and
  //  +10,040 by the fit, 07.12.2026)
  // (the marks in order — down the sheet, lower —, the longest such run: a mark placed on another line, «+19,780» of row В
  //  dropped to the floor, is not one of them)
  const byY=(()=>{const l=[...new Map(levels.filter(l=>Number.isFinite(l.y)).map(l=>[l.mm,l])).values()].sort((p,q)=>p.y-q.y),n=l.map(()=>1),pr=l.map(()=>-1);
   for(let i=0;i<l.length;i++)for(let j=0;j<i;j++)if(l[j].mm>l[i].mm&&l[i].y-l[j].y>2&&n[j]+1>n[i]){n[i]=n[j]+1;pr[i]=j}
   let k=n.indexOf(Math.max(0,...n)),out=[];while(k>=0){out.unshift(l[k]);k=pr[k]}return out})(),inOrder=byY.length>=Math.max(3,levels.length-2);
  const toZ=y=>{const at=byY.find(l=>Math.abs(l.y-y)<3);if(at)return at.mm;
   if(inOrder&&byY.length>=3){const i=byY.findIndex(l=>l.y>y);if(i>0){const p=byY[i-1],q=byY[i],v=p.mm+(q.mm-p.mm)*(y-p.y)/(q.y-p.y),lin=f.a+f.b*y;if(Math.abs(v-lin)>SNAP)return Math.round(v/ROUND)*ROUND}}
   const v=f.a+f.b*y,near=values.reduce((p,c)=>Math.abs(c-v)<Math.abs(p-v)?c:p);if(Math.abs(near-v)<=SNAP)return near;
   // (a girt drawn by its top line, its level mark by the bottom — 055 КМД М1.5: the line of У110 +8,400 a girt's height
   //  over the arrow — that level, when no other mark is nearer)
   if(near<v&&v-near<=GIRT_SNAP)return near;return Math.round(v/ROUND)*ROUND};
  // Axis positions: bubble centres, spans corrected to the dimensions written under them.
  let bubbles=row.items.map(t=>({name:String(t.str).trim().toUpperCase(),pt:t.x+(t.width||0)/2})).sort((a,b)=>a.pt-b.pt),alien=[];
  // (a facade: its own axes — of the family of the ends of its title, between them; the rest of the row is the building
  // beside: «A», «E», «I», «I1», «I2», «J», «К», «К/1» of the shop ММА by «О1»…«О10» on АР ч.1 л.15)
  if(title.facade){const fam=n=>{const m=/^([^0-9]*)(\d+)(?:\/(\d+))?$/.exec(String(n).replace(/^0(?=\d)/,"О").replace(/^O/,"О").toUpperCase());return m?{p:m[1],v:Number(m[2])+(m[3]?Number(m[3])/100:0)}:null};
   const e0=fam(title.facade[0]),e1=fam(title.facade[1]);
   if(e0&&e1&&e0.p===e1.p){const lo=Math.min(e0.v,e1.v),hi=Math.max(e0.v,e1.v)+.99,own=b=>{const f=fam(b.name);return f&&f.p===e0.p&&f.v>=lo&&f.v<=hi};
    alien=bubbles.filter(b=>!own(b));bubbles=bubbles.filter(own)}}
  // (a bubble of the same name far past the end of the row is another view's — 055-2026 КМД М1.5: «К» of the truss
  //  detail at the right beyond «К 02 03» of the girts by row В)
  while(bubbles.length>2&&new Set(bubbles.map(b=>b.name)).size!==bubbles.length){
   const gaps=bubbles.slice(1).map((b,i)=>b.pt-bubbles[i].pt),inner=[...gaps].sort((a,b)=>a-b)[gaps.length>>1];
   const dup=n=>bubbles.filter(b=>b.name===n).length>1;
   if(gaps[gaps.length-1]>inner*2&&dup(bubbles[bubbles.length-1].name))bubbles.pop();
   else if(gaps[0]>inner*2&&dup(bubbles[0].name))bubbles.shift();else break}
  if(bubbles.length<2||new Set(bubbles.map(b=>b.name)).size!==bubbles.length)continue;
  // Along a lettered row the axes are numbered, and the other way round: a row of mixed or same-kind bubbles is a
  // detail view («… фонтанчику в осях Б / О4»), not the elevation of that row.
  // (unless the title names the ends of the row and they are its bubbles — «в осях 03-К по оси 1» of КМ2 л.16 ИР-71535,
  //  the wall of the annex from axis 03 to row К)
  if(bubbles.some(b=>numbered(b.name)===numbered(title.name))&&!(span&&span.every(n=>bubbles.some(b=>b.name===n))))continue;
  const dims=region.filter(t=>Math.abs(t.angle||0)<10&&/^\d{3,5}$/.test(String(t.str).trim())).map(t=>Number(t.str));
  const left=[0];
  for(let i=1;i<bubbles.length;i++){
   const raw=(bubbles[i].pt-bubbles[i-1].pt)*scale,near=dims.filter(d=>Math.abs(d-raw)<=raw*.06).sort((a,b)=>Math.abs(a-raw)-Math.abs(b-raw))[0];
   left.push(left[i-1]+(near||Math.round(raw/50)*50))
  }
  const total=left[left.length-1],reversed=axisRank(bubbles[0].name)>axisRank(bubbles[bubbles.length-1].name);
  const canon=m=>reversed?total-m:m;
  const axes=bubbles.map((b,i)=>({name:b.name,mm:canon(left[i])})).sort((a,b)=>a.mm-b.mm);
  const raw=xpt=>{let k=0;for(let i=1;i<bubbles.length;i++)if(Math.abs(bubbles[i].pt-xpt)<Math.abs(bubbles[k].pt-xpt))k=i;return canon(left[k]+(xpt-bubbles[k].pt)*scale)};
  const along=xpt=>{
   const c=raw(xpt),near=axes.reduce((p,a)=>Math.abs(a.mm-c)<Math.abs(p.mm-c)?a:p);
   return Math.abs(near.mm-c)<=300?near.mm:Math.round(c/10)*10
  };
  const axisNames=new Set(bubbles.map(b=>b.name));
  // Grid lines through the bubbles are not members. The axis is the line that runs down into its bubble: a digit is not
  // always centred in it, and a post standing on the axis has its edges a few points off (ГПЭС М1.19, ряд Л: «В210»
  // on axis 6, its axis taken for it).
  const skip=new Set(),vertical=segments.map((s,i)=>[s,i]).filter(([s])=>Math.abs(s.a.x-s.b.x)<=.3);
  for(const b of bubbles){
   const size=row.items.find(t=>String(t.str).trim().toUpperCase()===b.name)?.size||12;
   const axis=vertical.filter(([s])=>Math.abs(s.a.x-b.pt)<=3&&Math.max(s.a.y,s.b.y)>=row.y-size*2.5&&Math.max(s.a.y,s.b.y)<=row.y+2).sort(([p],[q])=>Math.abs(p.a.x-b.pt)-Math.abs(q.a.x-b.pt))[0];
   for(const [s,i] of vertical)if(axis?Math.abs(s.a.x-axis[0].a.x)<=.3:Math.abs(b.pt-s.a.x)<1.2)skip.add(i)
  }
  const lo=Math.min(...values)-1000,hi=fixed?f.a+f.b*title.y:Math.max(...values)+1500,placements=[],index=buildIndex(segments);
  for(const t of region){
   const str=String(t.str).trim(),mark=postMark(str)||str;
   if(!postMark(str)&&!(/^[а-я]$/u.test(mark)&&lowerCount.get(mark)>=5)&&(!(MARK.test(mark)||wordMarks.has(mark))||skipMark(mark,aMarks)||axisNames.has(cyrAxis(mark))))continue;
   // A label on a shelf with a slanted leader names the member at the leader's end — at each end, when it has several
   // (ГПЭС М1.19, ось А: «К21» on the post of axis 2, «К3» on both rails of a window). Others lie along their member.
   // A leader is one line: a slanted line with another along it a few points off is an edge of a brace drawn behind the
   // member the label stands on (ГПЭС М1.18, ось 1: «К100» on its crossbar between two posts, the brace behind it).
   const tg=Math.abs(Number(t.angle)||0)<5?leaderTarget(t,segments,index,skip,lines):null;
   const led=tg&&tg.leader&&tg.diagonal&&tg.shelf&&!edgeOf(tg.segment,segments,lines),found=[];
   // A post's label without a leader stands beside its post, not along a girt: «Ст 1», «а» of КМ2 л.14 ИР-71535 —
   // the nearest upright line at the height of the label.
   const post=!led&&(postMark(str)||/^[а-я]$/u.test(mark))?(()=>{const f=textFrame(t),h=Number(t.size)||8;let best=null;
    // (a dimension line beside the post, drawn thinner, is not it — «2500» by «Ст 1» of the door in «по оси А»)
    const cand=[];for(const i of lines.near(f.c,f.w/2+h*2.5)){if(skip.has(i))continue;const q=segments[i];if(Math.abs(q.a.x-q.b.x)>.3)continue;
     const y0=Math.min(q.a.y,q.b.y),y1=Math.max(q.a.y,q.b.y);if(y1-y0<h*.7||f.c.y<y0-h*.3||f.c.y>y1+h*.3)continue;
     // (a column running through the whole view is not the short post beside it — «а» of «по оси Ж»)
     if(y1-y0>(row.y-title.y)*.6)continue;
     const gap=Math.max(0,Math.abs(q.a.x-f.c.x)-f.w/2);if(gap<=h*2.5)cand.push({gap,i,x:q.a.x,y0,y1,w:Number(q.w)||0})}
    const wMax=Math.max(0,...cand.map(c=>c.w));
    // A label between two posts, a short bar across from one to the other at its height (the crossbar «а» of the door
    // frames on «по оси Б», «по оси Л» of КМ2 л.14 ИР-71535 — «а» left, between and right of the pair): the bar.
    {const lft=cand.filter(c=>c.x<f.c.x-f.w/2).sort((p,q)=>q.x-p.x)[0],rgt=cand.filter(c=>c.x>f.c.x+f.w/2).sort((p,q)=>p.x-q.x)[0];
     if(lft&&rgt&&rgt.x-lft.x<=f.w+h*4){let bar=null;
      for(const i of lines.near(f.c,h*2.5)){if(skip.has(i))continue;const q=segments[i];if(Math.abs(q.a.y-q.b.y)>.3||Math.abs(q.a.y-f.c.y)>h*1.6)continue;
       const x0=Math.min(q.a.x,q.b.x),x1=Math.max(q.a.x,q.b.x);if(Math.abs(x0-lft.x)>2||Math.abs(x1-rgt.x)>2)continue;
       if(!bar||Math.abs(q.a.y-f.c.y)<Math.abs(bar.y-f.c.y))bar={y:q.a.y}}
      if(bar)return{leader:true,x:f.c.x,y:bar.y,segment:-1,bar:true,line:{a:{x:lft.x,y:bar.y},b:{x:rgt.x,y:bar.y}}}}}
    for(const c of cand)if(!(c.w<wMax*.8)&&(!best||c.gap<best.gap))best=c;
    if(!best)return null;
    // (the post itself, not the longest line through it: the lines of the posts of the tier below run on under the girt —
    //  «а» of «по оси Ж» taken from the floor to the top; a post drawn by both its edges stands on the middle of them, so
    //  its labels on either side name one post)
    const twin=cand.filter(c=>c!==best&&Math.abs(c.x-best.x)>=.8&&Math.abs(c.x-best.x)<=h*.45&&Math.min(c.y1,best.y1)-Math.max(c.y0,best.y0)>=(best.y1-best.y0)*.6&&!(c.w<wMax*.8)).sort((p,q)=>Math.abs(p.x-best.x)-Math.abs(q.x-best.x))[0];
    const x=twin?(best.x+twin.x)/2:best.x;
    return{leader:true,x,y:f.c.y,segment:-1,line:{a:{x,y:best.y0},b:{x,y:best.y1}}}})():null;
   for(const target of led?[tg,...(tg.more||[]).filter(m=>!edgeOf(m.segment,segments,lines)).map(m=>({...tg,...m}))]:post?[post]:postMark(str)||/^[а-я]$/u.test(mark)?[]:[{leader:false}]){
    const line0=target.line||memberLine(t,target,segments,lines,skip);if(!line0)continue;
    const line=Math.abs(line0.a.x-line0.b.x)<1.5?thickEnds(line0,segments,lines):line0;
    const a={u:along(line.a.x),z:toZ(line.a.y)},b={u:along(line.b.x),z:toZ(line.b.y)};
    // A rail drawn as one continuous line spans only the bay of its mark.
    if(Math.abs(line.a.y-line.b.y)<1.5){
     const c=along(target.leader?target.x:textFrame(t).c.x),lowAxis=axes.filter(x=>x.mm<=c).at(-1),highAxis=axes.find(x=>x.mm>c);
     const [s0,s1]=a.u<=b.u?[a,b]:[b,a];
     if(lowAxis&&s0.u<lowAxis.mm)s0.u=lowAxis.mm;
     if(highAxis&&s1.u>highAxis.mm)s1.u=highAxis.mm
    }
    if(fixed)for(const e of [a,b])if(e.z<f.floor&&e.z>f.floor-400)e.z=f.floor;
    // (a member wholly past the end axes is not of this wall: the table of marks with their sections beside the last view
    //  — «Рр», «Ро», «Рн»… of КМ2 л.14 ИР-71535 read as girts 18…36 m along the wall of 12 m)
    if(Math.min(a.u,b.u)>axes[axes.length-1].mm+1500||Math.max(a.u,b.u)<axes[0].mm-1500)continue;
    if([a.z,b.z].some(z=>z<lo||z>hi))continue;
    const vertical=Math.abs(line.a.x-line.b.x)<1.5,flat=Math.abs(line.a.y-line.b.y)<1.5;
    if(vertical&&Math.abs(a.z-b.z)<300||!vertical&&Math.abs(a.u-b.u)<200&&Math.abs(a.z-b.z)<200)continue;
    if(!found.some(f=>f.line.a.x===line.a.x&&f.line.a.y===line.a.y&&f.line.b.x===line.b.x&&f.line.b.y===line.b.y))found.push({line,a,b,vertical,flat})
   }
   // A girt under a gentle slope (1:10 or so) with its label over it, level: the line under the label (Ро, Ро1 of the
   // sloped tops of the walls on КМ2 л.14 ИР-71535 — too steep to be read along the label, too flat for a brace).
   // The member is drawn thick: the thin line over it (the edge of the panel) and the thin lines between are not it — the
   // nearest thick line under the label is its top, as of the level girts. A line taken along the label that is thin, or
   // a level one farther down than a thick sloped one, gives way to it (Рст of «по оси Ж», Ро1 of «по оси Г»).
   // One label on its line names the whole line; the labels of several girts on one line — each its bay.
   if(!post&&!postMark(str)&&!/^[а-я]$/u.test(mark)&&!led&&Math.abs(Number(t.angle)||0)<5&&found.length<=1&&!(found[0]&&found[0].vertical)){
    const fr=textFrame(t),h=Number(t.size)||8,cand=[];
    const offOf=(q,pt)=>{const l=Math.hypot(q.b.x-q.a.x,q.b.y-q.a.y)||1,v={x:(q.b.x-q.a.x)/l,y:(q.b.y-q.a.y)/l},w={x:pt.x-q.a.x,y:pt.y-q.a.y},al=w.x*v.x+w.y*v.y;return{al,l,off:(v.x>0?1:-1)*(v.x*w.y-v.y*w.x),sl:Math.abs(v.y)}};
    for(const i of lines.near(fr.c,fr.w/2+h*2.6)){if(skip.has(i))continue;const q=segments[i];const o=offOf(q,fr.c);if(o.l<h*4||o.sl>.34)continue;
     if(o.al<0||o.al>o.l||o.off>=0||-o.off>h*2.2)continue;cand.push({off:-o.off,q,w:Number(q.w)||0,sl:o.sl})}
    const wMax=Math.max(0,...cand.map(c=>c.w));let best=null;
    for(const c of cand)if(!(c.w<wMax*.8)&&(!best||c.off<best.off))best=c;
    // (the level marks at the ends of a sloped girt name its line: «+4,786» and «+4,170» of Ро «по оси 8» — the lower of
    //  its two thick pairs; a thick line the marks of its ends agree with goes first)
    if(best&&best.sl>=.06){const marks=region.map(o=>({o,m:/^[+-−]?\s?(\d{1,2}),(\d{3})$/u.exec(String(o.str).trim())})).filter(x=>x.m).map(({o,m})=>({x:textFrame(o).c.x,y:Number(o.y),mm:(/^[-−]/u.test(String(o.str).trim())?-1:1)*(Number(m[1])*1000+Number(m[2]))}));
     const agree=c=>{let n=0;for(const e of [c.q.a,c.q.b])if(marks.some(k=>Math.abs(k.x-e.x)<=h*9&&Math.abs(k.y-e.y)<=h*1.5&&Math.abs(toZ(e.y)-k.mm)<=60))n++;return n};
     let top=agree(best);for(const c of cand)if(!(c.w<wMax*.8)&&c.sl>=.06&&c.off<=h*2.2){const n=agree(c);if(n>top){top=n;best=c}}}
    let use=false;
    if(best&&wMax>0){
     if(!found.length)use=best.sl>=.06&&best.off<=h*1.7;
     else{const fl=found[0].line,o=offOf({a:fl.a,b:fl.b},fr.c),yl=fl.a.y+(fl.b.y-fl.a.y)*(fr.c.x-fl.a.x)/((fl.b.x-fl.a.x)||1);
      // (the width of the line along the label: of the strokes on it under the label)
      let wl=0;for(const i of lines.near({x:fr.c.x,y:yl},2)){const q=segments[i],r=offOf(q,{x:fr.c.x,y:yl});if(r.al>=-.5&&r.al<=r.l+.5&&Math.abs(r.off)<.4&&Math.abs(offOf(q,fl.a).off)<.6)wl=Math.max(wl,Number(q.w)||0)}
      // (a thin line over the label — the outline of the panels over the girt, not it)
      if(wl<wMax*.8&&(o.off>0||best.sl>=.06))use=true;
      else if(found[0].flat&&best.sl>=.06&&best.off<Math.abs(o.off)-.4)use=true;
      // (a level line over the label that another label of the mark stands on — «Рр1» of the girt above at +5,500 «по
      //  оси Л»: this label names the thick line under it, +4,370, the girts' labels all written over their lines)
      else if(found[0].flat&&o.off>0&&best.off<=h*1.7&&region.some(r=>r!==t&&String(r.str).trim()===str&&Math.abs(Number(r.angle)||0)<5&&(()=>{const c2=textFrame(r).c,r2=offOf({a:fl.a,b:fl.b},c2);return r2.al>=0&&r2.al<=r2.l&&r2.off<0&&-r2.off<=h*2.2})()))use=true}}
    if(use){const q=best.q,[p0,p1]=q.a.x<=q.b.x?[q.a,q.b]:[q.b,q.a],yAt=x=>p0.y+(p1.y-p0.y)*(x-p0.x)/((p1.x-p0.x)||1);
     const c=along(fr.c.x),lowAxis=axes.filter(x=>x.mm<=c).at(-1),highAxis=axes.find(x=>x.mm>c);
     const xOf=mm=>{let lo=p0.x,hi=p1.x;for(let k=0;k<40;k++){const m=(lo+hi)/2;if((raw(m)-mm)*(raw(p1.x)-raw(p0.x))<0)lo=m;else hi=m}return(lo+hi)/2};
     let x0=p0.x,x1=p1.x;
     const shared=best.sl<.003||region.some(o=>o!==t&&String(o.str).trim()===str&&Math.abs(Number(o.angle)||0)<5&&(()=>{const c2=textFrame(o).c,r=offOf(q,c2);return r.al>=0&&r.al<=r.l&&r.off<0&&-r.off<=h*2.2})());
     if(shared){
      if(lowAxis){const xa=xOf(lowAxis.mm);if(xa>x0&&xa<x1)(raw(p1.x)>raw(p0.x)?(x0=xa):(x1=xa))}
      if(highAxis){const xb=xOf(highAxis.mm);if(xb>x0&&xb<x1)(raw(p1.x)>raw(p0.x)?(x1=xb):(x0=xb))}}
     const flat=Math.abs(yAt(x0)-yAt(x1))<1.5,line={a:{x:x0,y:flat?yAt(fr.c.x):yAt(x0)},b:{x:x1,y:flat?yAt(fr.c.x):yAt(x1)}},a={u:along(line.a.x),z:toZ(line.a.y)},b={u:along(line.b.x),z:toZ(line.b.y)};
     if(fixed)for(const e of [a,b])if(e.z<f.floor&&e.z>f.floor-400)e.z=f.floor;
     if(Math.abs(a.u-b.u)>=200&&[a.z,b.z].every(z=>z>=lo&&z<=Math.max(hi,fixed?hi:toZ(title.y)))&&!(Math.min(a.u,b.u)>axes[axes.length-1].mm+1500||Math.max(a.u,b.u)<axes[0].mm-1500)){found.length=0;found.push({line,a,b,vertical:false,flat})}}
   }
   const at=u=>numbered(title.name)?{x:0,y:u}:{x:u,y:0};
   const base={mark,page,sheet_point_pt:{x:Math.round(t.x),y:Math.round(t.y)},axis_x:numbered(title.name)?title.name:"",axis_y:numbered(title.name)?"":title.name,confidence:"medium"};
   // The leaders of one label ending on members joined to one another (rails and the post between them): one welded
   // frame (ГПЭС М1.19, ось А: «К3» — the window frame of л. 1, two rails and two posts), not a piece at each leader.
   // (a label on its crossbar, no leader: the posts at its ends with it, when they carry no label of their own)
   const labelled=(x,y0,y1)=>region.some(o=>o!==t&&(MARK.test(String(o.str).trim())&&Math.abs(Math.abs(Number(o.angle)||0)-90)<5&&(()=>{const c=textFrame(o).c,h=Number(o.size)||8;return Math.abs(c.x-x)<=h*1.7&&c.y>=y0&&c.y<=y1})()||
    postMark(String(o.str).trim())&&Math.abs(Number(o.angle)||0)<5&&(()=>{const fr=textFrame(o),h=Number(o.size)||8;return Math.max(0,Math.abs(fr.c.x-x)-fr.w/2)<=h*2.5&&fr.c.y>=y0&&fr.c.y<=y1})()));
   const flatLabelled=(y,x0,x1)=>region.some(o=>o!==t&&MARK.test(String(o.str).trim())&&Math.abs(Number(o.angle)||0)<5&&(()=>{const c=textFrame(o).c,h=Number(o.size)||8;return Math.abs(c.y-y)<=h*1.7&&c.x>=x0&&c.x<=x1})());
   const frame=found.length>=2?frameOf(found,segments,raw,toZ):found.length===1&&!led&&!post&&(found[0].flat||found[0].vertical)?postsFrameOf(found[0],segments,raw,toZ,labelled,textFrame(t).c.x,flatLabelled):null;
   if(frame){
    const p0=at(frame.u0),p1=at(frame.u1);
    placements.push({...base,geometry_type:"beam",kind_label:"Рама",x_mm:p0.x,y_mm:p0.y,x2_mm:p1.x,y2_mm:p1.y,z0_mm:frame.z0,z1_mm:frame.z0,
     truss:{kind:"frame",span_mm:frame.u1-frame.u0,base_mm:frame.z0,members:frame.members},
     notes:["Развёртка по оси "+title.name+": рама "+frame.members.length+" эл., "+(frame.u1-frame.u0)+"×"+(frame.z1-frame.z0)+" мм, положение и отметки с чертежа"]});
    continue
   }
   for(const {line,a,b,vertical,flat} of found){
    // (two labels of one post — «а» on each side of it — one post)
    if(post&&placements.some(o=>o.mark===mark&&o.geometry_type==="column"&&o.x_mm===at(a.u).x&&o.y_mm===at(a.u).y&&o.z0_mm===Math.min(a.z,b.z)))continue;
    const geometry=vertical?"column":flat?"beam":"brace";
    const p0=at(a.u),p1=at(b.u);
    placements.push({...base,geometry_type:geometry,kind_label:geometry==="column"?"Колонна/стойка":geometry==="brace"?"Связь":"Балка/ригель/прогон",
     x_mm:p0.x,y_mm:p0.y,...(vertical?{}:{x2_mm:p1.x,y2_mm:p1.y}),
     z0_mm:vertical?Math.min(a.z,b.z):a.z,z1_mm:vertical?Math.max(a.z,b.z):b.z,
     notes:["Развёртка по оси "+title.name+": положение и отметки с чертежа"],...(vertical?{}:{_u:[a.u,b.u],_z:[a.z,b.z],_lu:along(textFrame(t).c.x)})})
   }
  }
  // A column of the building beside named on the view — «Колонна сущ. цеха ММА» by its axis «К» at the end of the rows К
  // and В of 055 КМД М1.5 ИР-71535 (the engineer 07.12.2026: «колонну существующего цеха покажи, но как бетонную, только
  // в кмд, в расчет нигде не берешь, она только визуально»): the outline of two long lines round that axis — its width,
  // from the floor of the view to their top. Placed as the building beside (not metal, no mark of the register, out of
  // the weights and checks), drawn as concrete.
  for(const t of region){const s0=String(t.str).trim();if(!/^колонн\S*\s+сущ/iu.test(s0)||Math.abs(Number(t.angle)||0)>=10)continue;
   const b=bubbles.reduce((p,q)=>Math.abs(q.pt-t.x)<Math.abs(p.pt-t.x)?q:p);if(Math.abs(b.pt-t.x)>200)continue;
   const tall=Math.abs(row.y-title.y)*.4,vl=segments.filter(q=>Math.abs(q.a.x-q.b.x)<=.3&&Math.abs(q.a.x-b.pt)>1.5&&Math.abs(q.a.x-b.pt)<=30&&Math.abs(q.a.y-q.b.y)>=tall);
   const L=vl.filter(q=>q.a.x<b.pt),R=vl.filter(q=>q.a.x>b.pt);if(!L.length||!R.length)continue;
   const xl=Math.min(...L.map(q=>q.a.x)),xr=Math.max(...R.map(q=>q.a.x)),top=Math.min(...vl.map(q=>Math.min(q.a.y,q.b.y)));
   const w=Math.max(200,Math.round((xr-xl)*scale/50)*50),u=along((xl+xr)/2),z0=Math.min(...values),z1=Math.round(toZ(top)/10)*10;if(z1-z0<1000)continue;
   const next=region.find(o=>o!==t&&Math.abs(o.x-t.x)<3&&o.y>t.y&&o.y-t.y<(Number(t.size)||10)*1.6),name=(s0+" "+String(next?.str||"").trim()).trim().replace(/\s+/gu," ");
   const bld=(/[А-ЯЁA-Z]{2,}\S*$/u.exec(name)||[])[0]||"",p0=numbered(title.name)?{x:0,y:u}:{x:u,y:0};
   if(placements.some(o=>o.type_key==="existing_column"&&o.x_mm===p0.x&&o.y_mm===p0.y))continue;
   placements.push({mark:"Колонна"+(bld?" "+bld:""),name:name.replace(/сущ\./iu,"существующего")+" (условно, бетон)",type_key:"existing_column",fitting_type:"building",geometry_type:"column",
    page,sheet_point_pt:{x:Math.round(t.x),y:Math.round(t.y)},axis_x:numbered(title.name)?title.name:b.name,axis_y:numbered(title.name)?b.name:title.name,confidence:"medium",
    x_mm:p0.x,y_mm:p0.y,z0_mm:z0,z1_mm:z1,layout:{column:{w_mm:w,d_mm:w}},
    notes:["Развёртка по оси "+title.name+": колонна соседнего здания по оси "+b.name+", "+w+" мм, "+z0+"…"+z1+" — условно, бетон, не металл, вне веса и проверок"]})}
  // A girt drawn as one line through the posts of the view, a label in every bay (the gable «по оси "02-03"» of 055
  // М1.5 ИР-71535: У133 under each of ten bays, У134 in the two at the ridge): the member is the bay of its label, from
  // post to post — not the whole slope once for every label. (only the posts the view itself reads)
  {const posts=placements.filter(o=>o.geometry_type==="column").map(o=>numbered(title.name)?o.y_mm:o.x_mm).sort((p,q)=>p-q),seen=new Set();
   for(let i=placements.length-1;i>=0;i--){const o=placements[i];if(!o._u)continue;const [u0,u1]=o._u,lu=o._lu,lo=Math.min(u0,u1),hi=Math.max(u0,u1);
    const inner=posts.filter(u=>u>lo+100&&u<hi-100);
    if(inner.length&&Number.isFinite(lu)){const c0=Math.max(lo,...posts.filter(u=>u<=lu)),c1=Math.min(hi,...posts.filter(u=>u>lu));
     if(c1-c0>=200&&(c0>lo+100||c1<hi-100)){const zAt=u=>Math.round(o._z[0]+(o._z[1]-o._z[0])*(u-u0)/((u1-u0)||1)),[a,b]=u0<=u1?[c0,c1]:[c1,c0];
      const p0=numbered(title.name)?{x:0,y:a}:{x:a,y:0},p1=numbered(title.name)?{x:0,y:b}:{x:b,y:0};
      Object.assign(o,{x_mm:p0.x,y_mm:p0.y,x2_mm:p1.x,y2_mm:p1.y,z0_mm:zAt(a),z1_mm:zAt(b)});o.notes=[...o.notes,"Ригель одной линией через стойки — пролёт своей надписи"]}}
    const key=[o.mark,o.x_mm,o.y_mm,o.x2_mm,o.y2_mm,o.z0_mm,o.z1_mm].join("|");
    delete o._u;delete o._z;delete o._lu;if(seen.has(key))placements.splice(i,1);else seen.add(key)}}
  if(!placements.length)continue;
  const names=axes.map(a=>a.name),spans=axes.slice(1).map((a,i)=>a.mm-axes[i].mm),byX=numbered(title.name);
  schemes.push({kind:"elevation",title:title.str,bbox:{x0:Math.max(row.x0-260,side.lo),x1:Math.min(row.x1+260,side.hi),y0:title.y,y1:row.y},scaleMmPerPt:Math.round(scale*1000)/1000,
   axesX:byX?[title.name]:names,axesY:byX?names:[title.name],spansX:byX?[]:spans,spansY:byX?spans:[],
   sizeX:byX?0:axes[axes.length-1].mm,sizeY:byX?axes[axes.length-1].mm:0,placements,warnings:[]})
 }
 return schemes
}
// A section across the building titled «Разрез 1-1» (ИР-71535 АР ч.1 л.12): no row of its own in the title — the cut is on
// the plans —, its bubbles under it (the numbered axes О2…О10 and the row of the next building, «К»), its level marks at
// the heights of the floors, roofs, crane rails, openings. Read as a view of its own: the axes with their positions (spans
// by the dimensions written under them) and every level with where it stands along them — its heights reach the scheme
// with the sheet (`kind: "section"`, no members: it places nothing, the plans do). The engineer, 16.11.2026 (через
// координатора): «разрез 1-1 не превращён в схему: 14 осей и все отметки ни к чему не привязаны».
function sectionTitles(texts){
 const out=[];
 for(const t of texts){const m=/^Разрез\s+(\d{1,2}|[А-ЯЁ])\s*[-–]\s*(\d{1,2}|[А-ЯЁ])\s*$/u.exec(String(t.str).trim());
  if(!m||m[1]!==m[2]||Math.abs(t.angle||0)>=10)continue;
  out.push({str:String(t.str).trim(),name:m[1]+"-"+m[2],x:t.x+(t.width||0)/2,y:t.y})}
 // A facade drawn as a view with its row of axes and its level marks — «Фасад 01-010 пристроенный к существующему
 // зданию ММА в осях А-К,1» of АР ч.1 л.15 ИР-71535 — is read the way a section is: its ends name the axes of the row
 // that are its own; the bubbles of the building beside it in that row go to `otherAxes`. (the title over the view only:
 // the large one, the copy in the stamp has no row under it)
 for(const t of texts){const m=/^Фасад\s+([0-9OОА-ЯЁA-Z][0-9/]*)\s*[-–]\s*([0-9OОА-ЯЁA-Z][0-9/]*)(\s|$)/u.exec(String(t.str).trim());
  if(!m||m[1]===m[2]||Math.abs(t.angle||0)>=10)continue;
  out.push({str:String(t.str).trim(),name:m[1]+"-"+m[2],facade:[m[1],m[2]],x:t.x+(t.width||0)/2,y:t.y})}
 return out
}
function extractSectionViews({segments=[],texts=[]}={},page=1,taken=[]){
 const titles=sectionTitles(texts);if(!titles.length)return[];
 // (the bubbles of the next building drawn in the same row — «К/1», a Latin «J» of its grid — are read with ours)
 // (a section across a narrow annex has two bubbles only — 6-6 of АР ч.1 л.14 ИР-71535 «А», «Б» under it: rows of two are
 // taken when the size between them is written there, checked below)
 const rows=bubbleRows(texts,segments,2,true);if(!rows.length)return[];
 for(const r of rows){const ring=r.items[0]?.ring;if(!ring)continue;
  for(const t of texts){const str=String(t.str).trim();if(!/^[A-Z]\d?$/.test(str)||Math.abs(t.y-r.y)>4||t.x<r.x0-600||t.x>r.x1+600||r.items.some(u=>u.str===str||Math.abs(u.x-t.x)<3))continue;
   const cx=t.x+(t.width||0)/2,cy=t.y-(t.size||8)*.36,round=segments.filter(s=>{const d1=Math.hypot(s.a.x-cx,s.a.y-cy),d2=Math.hypot(s.b.x-cx,s.b.y-cy);return Math.abs(d1-ring.r)<2.5&&Math.abs(d2-ring.r)<2.5}).length;
   if(round>=8){r.items.push({...t,str,ring:{x:cx,y:cy,r:ring.r}});r.x0=Math.min(r.x0,t.x);r.x1=Math.max(r.x1,t.x)}}}
 const horiz=segments.filter(s=>Math.abs(s.a.y-s.b.y)<=.3&&Math.abs(s.a.x-s.b.x)>=3).map(s=>({y:s.a.y,x0:Math.min(s.a.x,s.b.x),x1:Math.max(s.a.x,s.b.x)}));
 const out=[],used=new Set();
 for(const title of titles){
  // (the row under the title nearest to it across first, then down: two sections side by side — 3-3 and 4-4 of АР ч.1
  // л.13 ИР-71535 — each takes its own row, a row is a section's once; was the first row below for both)
  const gap=r=>{const c=title.x+(title.width||0)/2;return c<r.x0?r.x0-c:c>r.x1?c-r.x1:0};
  // (a row drawn inside the section above its own, within the span of it — the axes «1В», «2», «2А», «2В» of the shop ММА
  // in 7-7 of АР ч.1 л.14 over «Н»…«А» — is the building beside, not the section's row)
  let cand=rows.filter(r=>r.y>title.y&&r.y-title.y<1300&&r.items.length>=2&&title.x>=r.x0-600&&title.x<=r.x1+600&&!used.has(r));
  const inside=(r,q)=>q!==r&&q.items.length>r.items.length&&q.y>r.y&&q.y-r.y<200&&r.x0>=q.x0-5&&r.x1<=q.x1+5;
  const row=cand.filter(r=>!cand.some(q=>inside(r,q))).sort((a,b)=>gap(a)-gap(b)||a.y-b.y)[0];
  if(!row||taken.some(s=>s.bbox&&Math.abs((s.bbox.y1||0)-row.y)<2))continue;
  used.add(row);
  // (the texts over the row beside — its sizes «6050», the levels of its rooms — are the section's too)
  const beside=rows.filter(r=>inside(r,row));for(const r of beside)used.add(r);
  const region=texts.filter(t=>{const b=textBox(t),o=ownerBelow(rows,b.cx,b.cy,true);return (o===row||beside.includes(o))&&b.cy>title.y-20&&b.cx>=row.x0-700&&b.cx<=row.x1+700});
  const levels=region.filter(t=>Math.abs(t.angle||0)<10).map(t=>({mm:levelOf(t.str),y:t.y,x:t.x,w:t.width||0,s:t.size,str:String(t.str).trim()})).filter(l=>l.mm!==null);
  if(levels.length<2)continue;
  placeLevels(levels,horiz,segments);
  const f=fit(levels);
  let bubbles=row.items.map(t=>({name:String(t.str).trim().toUpperCase(),pt:t.x+(t.width||0)/2})).sort((a,b)=>a.pt-b.pt),alien=[];
  // (a facade: its own axes — of the family of the ends of its title, between them; the rest of the row is the building
  // beside: «A», «E», «I», «I1», «I2», «J», «К», «К/1» of the shop ММА by «О1»…«О10» on АР ч.1 л.15)
  if(title.facade){const fam=n=>{const m=/^([^0-9]*)(\d+)(?:\/(\d+))?$/.exec(String(n).replace(/^0(?=\d)/,"О").replace(/^O/,"О").toUpperCase());return m?{p:m[1],v:Number(m[2])+(m[3]?Number(m[3])/100:0)}:null};
   const e0=fam(title.facade[0]),e1=fam(title.facade[1]);
   if(e0&&e1&&e0.p===e1.p){const lo=Math.min(e0.v,e1.v),hi=Math.max(e0.v,e1.v)+.99,own=b=>{const f=fam(b.name);return f&&f.p===e0.p&&f.v>=lo&&f.v<=hi};
    alien=bubbles.filter(b=>!own(b));bubbles=bubbles.filter(own)}}
  if(bubbles.length<2||new Set(bubbles.map(b=>b.name)).size!==bubbles.length)continue;
  const dims=region.filter(t=>Math.abs(t.angle||0)<10&&/^\d{3,5}$/.test(String(t.str).trim())).map(t=>Number(t.str));
  // The scale: the levels' fit when there is one, else the commonest ratio of a span between bubbles to a written size.
  let scale=f?Math.abs(f.b):0;
  if(!scale){const r=[];for(let i=1;i<bubbles.length;i++){const d=bubbles[i].pt-bubbles[i-1].pt;for(const v of dims)r.push(v/d)}
   r.sort((a,b)=>a-b);let best=0,n=0;for(const v of r){const k=r.filter(o=>Math.abs(o/v-1)<=.03).length;if(k>n){n=k;best=v}}scale=best}
  if(!scale)continue;
  if(bubbles.length===2&&!(f&&dims.some(v=>Math.abs((bubbles[1].pt-bubbles[0].pt)*scale-v)<=v*.03)))continue;
  const left=[0];
  for(let i=1;i<bubbles.length;i++){const raw=(bubbles[i].pt-bubbles[i-1].pt)*scale,near=dims.filter(d=>Math.abs(d-raw)<=raw*.06).sort((a,b)=>Math.abs(a-raw)-Math.abs(b-raw))[0];
   left.push(left[i-1]+(near||Math.round(raw/50)*50))}
  const nb=bubbles.filter(b=>numbered(b.name)).length>=2?bubbles.filter(b=>numbered(b.name)):bubbles,reversed=axisRank(nb[0].name)>axisRank(nb[nb.length-1].name),total=left[left.length-1],canon=m=>reversed?total-m:m;
  const axes=bubbles.map((b,i)=>({name:b.name,mm:canon(left[i])})).sort((a,b)=>a.mm-b.mm);
  const along=xpt=>{let k=0;for(let i=1;i<bubbles.length;i++)if(Math.abs(bubbles[i].pt-xpt)<Math.abs(bubbles[k].pt-xpt))k=i;return Math.round(canon(left[k]+(xpt-bubbles[k].pt)*scale)/10)*10};
  const byAxis=xpt=>bubbles.reduce((p,b)=>Math.abs(b.pt-xpt)<Math.abs(p.pt-xpt)?b:p).name;
  const lv=levels.map(l=>({z_mm:l.mm,...(LEVEL_NOCOMMA.test(l.str||"")?{sheet_slip:"без запятой"}:{}),text:l.str,u_mm:along(l.x+l.w/2),axis:byAxis(l.x+l.w/2),pt:{x:Math.round(l.x),y:Math.round(l.y)}})).sort((a,b)=>a.z_mm-b.z_mm||a.u_mm-b.u_mm);
  const names=axes.map(a=>a.name),spans=axes.slice(1).map((a,i)=>a.mm-axes[i].mm);
  const xs=region.map(t=>textBox(t)),y0=Math.min(title.y-20,...xs.map(b=>b.y0));
  // (the sizes of the section — of the panels, the parapet, the gutter, drawn and written: a size whose line measures it at
  // the section's scale is kept with its place — up by the levels, along by the axes —; АР ч.1 л.13 ИР-71535 «3600»,
  // «2400», «1255», «885» of the wall on 4-4, «5930», «1845» on 3-3 were left unbound)
  const inRegion=new Set(region);let sizes=[];
  // (up by the levels' fit, or — a section with marks too few to fit — by the scale from the median of the marks)
  const fz=f||(()=>{const a=levels.map(l=>l.mm+scale*l.y).sort((p,q)=>p-q);return{a:a[Math.floor(a.length/2)],b:-scale}})();
  try{sizes=dimensionsOf(texts,segments).filter(d=>inRegion.has(d.text)||region.some(t=>t.str===d.text&&Math.abs(t.x-(d.flat?(d.lo+d.hi)/2:d.line))<60&&Math.abs(t.y-(d.flat?d.line:(d.lo+d.hi)/2))<60))
   // (a size along longer than its line, outside the outer axes — the ramp «23000» past А on 2-2, drawn with a break —
   // is kept as broken: what lies beyond the section, shortened on the sheet)
   .map(d=>{const len=(d.hi-d.lo)*scale,b0=bubbles[0].pt,b1=bubbles[bubbles.length-1].pt;
    if(len>0&&Math.abs(len-d.v)<=Math.max(30,d.v*.05))return d;
    if(d.flat&&len>0&&len<d.v*.8&&(d.hi>b1+2||d.lo<b0-2))return{...d,broken:true};
    // (a size up written off its line, both ends on level marks of the section — «3600» of 5-5 on АР ч.1 л.14 between
    // «+5,350» and «−0,250»: 5600 by the marks and by the line — a slip of the sheet: kept as written, with what it measures)
    if(!d.flat&&len>0){const zA=fz.a+fz.b*d.hi,zB=fz.a+fz.b*d.lo,lv=z=>levels.filter(l=>Math.abs(l.mm-z)<=160);
     let best=null;for(const A of lv(zA))for(const B of lv(zB)){const e=Math.abs(Math.abs(B.mm-A.mm)-len);if(A!==B&&(!best||e<best.e))best={e,A,B}}
     if(best&&best.e<=Math.max(30,len*.02))return{...d,typo:Math.abs(best.B.mm-best.A.mm),zs:[best.A.mm,best.B.mm].sort((p,q)=>p-q)}}
    return null}).filter(Boolean)
   .map(d=>d.flat?{mm:d.v,u0_mm:along(d.lo),u1_mm:along(d.hi),...(d.broken?{broken:true}:{})}:{mm:d.v,z0_mm:d.zs?d.zs[0]:Math.round((fz.a+fz.b*d.hi)/10)*10,z1_mm:d.zs?d.zs[1]:Math.round((fz.a+fz.b*d.lo)/10)*10,...(d.typo?{sheet_slip:true,measured_mm:d.typo}:{})})}catch{sizes=[]}
  const slips=sizes.filter(d=>d.sheet_slip).map(d=>"Размер «"+d.mm+"» на листе между отметками "+d.z0_mm+" и "+d.z1_mm+" — по отметкам и по линии "+d.measured_mm+" (опечатка листа)");
  const bbox={x0:Math.min(row.x0,...levels.map(l=>l.x))-60,x1:Math.max(row.x1,...levels.map(l=>l.x+l.w))+60,y0,y1:row.y+20};
  // (the drawing of the section itself — panels cut and seen, callouts, the downpipe, openings, circles of nodes —
  // `ai-section-lines.js`; АР ч.1 л.13 ИР-71535, 16.11.2026)
  let lines={};try{lines=sectionLines({segments,texts},{box:bbox,scale,along,zAt:y=>Math.round((fz.a+fz.b*y)/10)*10,zRange:[Math.min(...levels.map(l=>l.mm)),Math.max(...levels.map(l=>l.mm))],facade:!!title.facade,uRange:[Math.min(...axes.map(a=>a.mm))-1000,Math.max(...axes.map(a=>a.mm))+1000]})}catch{lines={}}
  out.push({kind:"section",title:title.str,section:title.name,page,bbox,
   scaleMmPerPt:Math.round(scale*1000)/1000,axesX:names,axesY:[],spansX:spans,spansY:[],sizeX:axes[axes.length-1].mm,sizeY:0,
   levels:lv,dims:sizes,...(beside.length||alien.length?{otherAxes:[...beside.map(r=>{const cyr=r.items.some(t=>/[А-ЯЁ]/u.test(t.str));return r.items.map(t=>({name:cyr?otherAxisName(t.str):String(t.str).trim(),u_mm:along(t.x+(t.width||0)/2)}))}),...(alien.length?[alien.map(b=>({name:alien.some(o=>/[А-ЯЁ]/u.test(o.name))?otherAxisName(b.name):b.name,u_mm:along(b.pt)}))]:[])]}:{}),...(title.facade?{facade:title.name}:{}),...(Object.values(lines).some(v=>v&&v.length)?{lines}:{}),placements:[],warnings:[(title.facade?"Фасад":"Разрез")+" без элементов: оси и отметки — для высот, расстановка по планам",...slips]})
 }
 return out
}
module.exports={extractSections,extractElevations,extractSectionViews,sectionTitles,schemeNotes,nearbySchemeNotes,elevationTitles,bubbleRows,levelOf,levelOffset,placeLevels,fit,thickEnds};
