"use strict";
// Elevation views of a КМД montage scheme (МС) read by geometry — sections «1-1», «2-2», a wall «в осях О3/Л-К»:
// the row of axis circles under the view, the level marks on its left, and every shipping mark of the view with the
// member line it names (the engineer, 05.12.2026: «это написано что предварительная, показывай их полностью» — the
// bare numbers of 053 КМД М1.2–М1.4 were never read, only what Claude happened to name).
//  - a mark on a shelf with a leader (the leader's far end is on the member), or a number right under a member line
//    with no shelf (121, 124, 134 under the beams of М1.2);
//  - a number with «КМ1-19» under it is a node of the КМ, not a mark; «по 11» with no КМ reference is mark 11 again
//    (the mirror side of М1.3, the engineer 05.12.2026 «это» on 11–16);
//  - «24-1», «24-2» are the tiers of one column — kept as written, placement finds П24's sheet.
// The result is in sheet points; placement turns it into millimetres by the object grid (axis names) and the levels.

const AXIS=/^(?:[OО0]\d{1,2}|\d{1,2}|[А-ЯЁA-Z])(?:\/\d{1,2})?$/u;
const LEVEL=/^([+−-]?)(\d{1,2})[,.](\d{3})$/u;
const MARK=/^(?:[А-ЯЁ][а-яё]{0,3}\s?\d{1,3}(?:\.\d)?|\d{1,3})(?:-\d{1,2})?$/u;
const KM_REF=/^КМ\d?\s*-\s*\d/u;
const len=s=>Math.hypot(s.b.x-s.a.x,s.b.y-s.a.y);
const horiz=s=>Math.abs(s.b.y-s.a.y)<0.6;
const vert=s=>Math.abs(s.b.x-s.a.x)<0.6;
const dist=(p,q)=>Math.hypot(p.x-q.x,p.y-q.y);
function segDist(p,s){const dx=s.b.x-s.a.x,dy=s.b.y-s.a.y,l2=dx*dx+dy*dy;let t=l2?((p.x-s.a.x)*dx+(p.y-s.a.y)*dy)/l2:0;t=Math.max(0,Math.min(1,t));return Math.hypot(p.x-s.a.x-t*dx,p.y-s.a.y-t*dy)}
const cx=t=>t.x+(t.width||0)/2;

// A ring of short segments around a point — the circle of an axis label.
function ringAround(segs,c,rMin=5,rMax=22){
 let n=0;for(const s of segs){if(len(s)>12)continue;const ra=dist(s.a,c),rb=dist(s.b,c);if(ra>rMin&&ra<rMax&&Math.abs(ra-rb)<1.5)n++;if(n>=6)return true}return false}

function axisRows(texts,segs){
 const cand=texts.filter(t=>!t.angle&&AXIS.test(String(t.str||"").trim()));
 const rows=[];
 for(const t of cand.sort((a,b)=>a.y-b.y)){let r=rows.find(r=>Math.abs(r.y-t.y)<4);if(!r)rows.push(r={y:t.y,list:[]});r.list.push(t)}
 const out=[];
 for(const r of rows){
  const list=r.list.filter(t=>ringAround(segs,{x:cx(t),y:t.y-(t.size||10)*0.35}));
  const names=new Set(list.map(t=>t.str.trim()));
  // (three axes are a view only under a section's title over them — 055 М1.2 «Разрез 2 - 2» К–02–03 beside 1-1)
  const xs=list.map(cx),titled=names.size===3&&texts.some(t=>/^Разрез\s*\d{1,2}\s*-\s*\d{1,2}$/u.test(String(t.str||"").trim())&&t.y<r.y&&cx(t)>Math.min(...xs)-300&&cx(t)<Math.max(...xs)+300);
  if(names.size<4&&!titled)continue;
  out.push({y:r.y,axes:list.map(t=>({name:t.str.trim().replace(/^[OО0](?=\d)/u,"0"),x:+cx(t).toFixed(1)})).sort((a,b)=>a.x-b.x)})}
 return out}

// Level marks of a view: the text on its shelf, the shelf's end drops to the level line.
function levelsIn(texts,segs,y0,y1,xMax){
 const out=[];
 for(const t of texts){const m=LEVEL.exec(String(t.str||"").trim());if(!m||t.angle||t.y<y0||t.y>y1||cx(t)>xMax)continue;
  const z=Math.round(Number((m[1]&&m[1]!=="+"?"-":"")+m[2]+"."+m[3])*1000);
  const shelf=segs.filter(s=>horiz(s)&&s.a.y>=t.y-1&&s.a.y<=t.y+6&&Math.min(s.a.x,s.b.x)<=cx(t)&&Math.max(s.a.x,s.b.x)>=cx(t)).sort((a,b)=>a.a.y-b.a.y)[0];
  let y=shelf?shelf.a.y:t.y+2;
  if(shelf){const ends=[shelf.a,shelf.b];
   const drop=segs.filter(s=>s!==shelf&&vert(s)&&ends.some(e=>dist(e,s.a)<1.2||dist(e,s.b)<1.2)&&len(s)<30)[0];
   if(drop)y=Math.abs(drop.a.y-shelf.a.y)>Math.abs(drop.b.y-shelf.a.y)?drop.a.y:drop.b.y}
  out.push({z,y:+y.toFixed(1)})}
 // a linear fit; points far off it (a level of the neighbour view) go
 const fit=list=>{const n=list.length;if(n<2)return null;const my=list.reduce((a,p)=>a+p.y,0)/n,mz=list.reduce((a,p)=>a+p.z,0)/n;
  let sxy=0,sxx=0;for(const p of list){sxy+=(p.y-my)*(p.z-mz);sxx+=(p.y-my)**2}if(!sxx)return null;const k=sxy/sxx;return{k,b:mz-k*my}};
 let list=[...new Map(out.map(p=>[p.z,p])).values()],f=fit(list);
 for(let i=0;i<3&&f;i++){const keep=list.filter(p=>Math.abs(f.k*p.y+f.b-p.z)<150);if(keep.length===list.length||keep.length<2)break;list=keep;f=fit(list)}
 return{levels:list.sort((a,b)=>b.z-a.z),fit:f,all:out}}

// The level of a point of a view: at a level mark (within 3 pt of its line) that level, between two marks by them, else by
// the fit of all. A view drawn with a break (the 055 М1.5 row В: «6500» from −0,100 to +8,400 drawn short) — its lower
// marks are off the fit and dropped by it; they count here while they keep the order of the others (higher up the sheet —
// higher): the girts У110 +8,400 and У109 +9,710 stood at +8,730 and +10,130 by the fit, 07.12.2026.
function levelPts(lv){
 const pts=[...lv.levels].sort((a,b)=>a.y-b.y);
 for(const p of (lv.all||[]).sort((a,b)=>a.y-b.y)){if(pts.some(q=>q.z===p.z||Math.abs(q.y-p.y)<2))continue;
  const up=pts.filter(q=>q.y<p.y),dn=pts.filter(q=>q.y>p.y);if(up.every(q=>q.z>p.z)&&dn.every(q=>q.z<p.z)&&up.length&&dn.length)pts.push(p)}
 return pts.sort((a,b)=>a.y-b.y).map(p=>({y:p.y,z:p.z}))}
function zAt(pts,fit,y){
 const n=(pts||[]).find(p=>Math.abs(p.y-y)<3);if(n)return n.z;
 const i=(pts||[]).findIndex(p=>p.y>y);if(i>0){const a=pts[i-1],b=pts[i];return Math.round(a.z+(b.z-a.z)*(y-a.y)/(b.y-a.y))}
 return Math.round(fit.k*y+fit.b)}

// A point on a circle drawn of short chords (the ring of a node's callout — «31», «35» of М1.5 lead to the ring round a
// node, not to a member): the chain of short pieces through the point closes round a centre at one radius.
function onCircle(segs,p){
 const short=segs.filter(s=>len(s)<9&&len(s)>0.2&&Math.min(dist(s.a,p),dist(s.b,p))<60);
 const start=short.find(s=>segDist(p,s)<1.2);if(!start)return false;
 const pts=[start.a,start.b],used=new Set([start]);let ends=[start.a,start.b];
 for(let k=0;k<200;k++){let grew=false;
  for(let i=0;i<2;i++){const e=ends[i],n=short.find(s=>!used.has(s)&&(dist(s.a,e)<0.6||dist(s.b,e)<0.6));
   if(n){used.add(n);const o=dist(n.a,e)<0.6?n.b:n.a;pts.push(o);ends[i]=o;grew=true}}
  if(!grew)break}
 if(pts.length<10)return false;
 const c={x:pts.reduce((a,q)=>a+q.x,0)/pts.length,y:pts.reduce((a,q)=>a+q.y,0)/pts.length},r=pts.map(q=>dist(q,c)),rm=r.reduce((a,b)=>a+b,0)/r.length;
 return rm>6&&r.every(v=>Math.abs(v-rm)<Math.max(1.5,rm*0.08))?{x:+c.x.toFixed(1),y:+c.y.toFixed(1),r:+rm.toFixed(1)}:null}
// The members through the centre of a node's ring: placement takes the one of the kind the mark's sheet names.
function ringMembers(segs,ring){
 const out=[];
 for(const q of segs){if(len(q)<Math.max(40,ring.r*2)||(Number(q.w)||0)<0.4||segDist(ring,q)>ring.r*0.35)continue;
  const m=memberAt(segs,ring,null,q);if(!m||out.some(o=>Math.abs(o.x1-m.x1)<2&&Math.abs(o.y1-m.y1)<2&&Math.abs(o.x2-m.x2)<2&&Math.abs(o.y2-m.y2)<2))continue;out.push(m)}
 return out}

// The member a point lies on: the longest line through it, grown along its own direction over small breaks.
function memberAt(segs,p,skip,want){
 // (a member line is drawn thick, a dimension's extension line through the same point thin — the leg of 58 on М1.5)
 const cand=segs.filter(s=>s!==skip&&len(s)>=12&&segDist(p,s)<=6),wMax=Math.max(0,...cand.filter(s=>len(s)>=40).map(s=>Number(s.w)||0));
 const at=want||cand.filter(s=>(Number(s.w)||0)>=wMax*0.8).map(s=>[s,segDist(p,s)]).sort((a,b)=>a[1]-b[1]||len(b[0])-len(a[0])).map(x=>x[0]).filter((s,i,l)=>segDist(p,s)<=segDist(p,l[0])+1.5).sort((a,b)=>len(b)-len(a))[0];
 if(!at)return null;
 const ux=(at.b.x-at.a.x)/len(at),uy=(at.b.y-at.a.y)/len(at);
 let lo=0,hi=len(at);const proj=q=>(q.x-at.a.x)*ux+(q.y-at.a.y)*uy,off=q=>Math.abs(-(q.x-at.a.x)*uy+(q.y-at.a.y)*ux);
 const line=segs.filter(s=>s!==skip&&len(s)>=2&&off(s.a)<1&&off(s.b)<1).map(s=>[Math.min(proj(s.a),proj(s.b)),Math.max(proj(s.a),proj(s.b))]).sort((a,b)=>a[0]-b[0]);
 let grew=true;while(grew){grew=false;for(const [a,b] of line){if(a<lo&&b>=lo-8){lo=a;grew=true}if(b>hi&&a<=hi+8){hi=b;grew=true}}}
 return{x1:+(at.a.x+ux*lo).toFixed(1),y1:+(at.a.y+uy*lo).toFixed(1),x2:+(at.a.x+ux*hi).toFixed(1),y2:+(at.a.y+uy*hi).toFixed(1)}}

// A member line grown over the breaks of a crossing (the diagonals of 055 М1.2 2-2 drawn broken where the other passes):
// pieces on its own line up to «gap» from its ends.
function extendLine(segs,l,gap){
 const L=Math.hypot(l.x2-l.x1,l.y2-l.y1);if(!L)return l;const ux=(l.x2-l.x1)/L,uy=(l.y2-l.y1)/L;
 const proj=q=>(q.x-l.x1)*ux+(q.y-l.y1)*uy,off=q=>Math.abs(-(q.x-l.x1)*uy+(q.y-l.y1)*ux);
 const on=segs.filter(s=>len(s)>=4&&off(s.a)<1.2&&off(s.b)<1.2).map(s=>[Math.min(proj(s.a),proj(s.b)),Math.max(proj(s.a),proj(s.b))]);
 let lo=0,hi=L,grew=true;while(grew){grew=false;for(const [a,b] of on){if(a<lo&&b>=lo-gap){lo=a;grew=true}if(b>hi&&a<=hi+gap){hi=b;grew=true}}}
 return{x1:+(l.x1+ux*lo).toFixed(1),y1:+(l.y1+uy*lo).toFixed(1),x2:+(l.x1+ux*hi).toFixed(1),y2:+(l.y1+uy*hi).toFixed(1)}}

function marksIn(texts,segs,box,levelTexts){
 const out=[];
 const fam=new Map();for(const t of texts){if(t.y<box.y0||t.y>box.y1||cx(t)<box.x0||cx(t)>box.x1)continue;for(const x of String(t.str||"").split(/,\s*/u)){const m=/^([А-ЯЁ]{1,2}\d{2,3})-(\d{1,2})$/u.exec(x.trim());if(m){if(!fam.has(m[1]))fam.set(m[1],new Set());fam.get(m[1]).add(m[2])}}}
 const family=s=>{const m=/^([А-ЯЁ]{1,2}\d{2,3})-\d/u.exec(s);return m&&fam.has(m[1])?fam.get(m[1]).size:0};
 // (a «КМ1-xx» reference belongs to the number right over it: «16» of 053 МС л.1.2 1-1, a mark on its shelf beside the
 // node «10» with «КМ1-18» under it, was taken for a node and not read, the engineer 08.12.2026 «П47 проходит сквозь П13?»)
 const isRef=t=>texts.some(u=>{if(u===t||!KM_REF.test(String(u.str||"").trim())||!(u.y>t.y&&u.y-t.y<26&&Math.abs(cx(u)-cx(t))<40))return false;
  const d=o=>Math.hypot(cx(o)-cx(u),o.y-u.y);return !texts.some(o=>o!==t&&o!==u&&/^\d{1,3}$/u.test(String(o.str||"").trim())&&o.y<u.y&&u.y-o.y<26&&Math.abs(cx(o)-cx(u))<40&&d(o)<d(t))});
 for(const t of texts){
  let s=String(t.str||"").trim(),again=false;
  if(t.y<box.y0||t.y>box.y1||cx(t)<box.x0||cx(t)>box.x1||levelTexts.has(t))continue;
  // A mark written along its member (055 М1.2 2-2: «У80» on the diagonal of its cross at 47°, «У102-1» up the column):
  // the long line of the text's direction by it, the text's middle over the line.
  // (not the parts of an assembled truss — «У124-1»…«У124-8» of 1-1 along its chords and diagonals: a family of five
  // and more parts in the view)
  if(t.angle){if(!/^[А-ЯЁ]{1,2}\d{2,3}(?:-\d{1,2})?$/u.test(s)||family(s)>=5)continue;
   const a=t.angle*Math.PI/180,d={x:Math.cos(a),y:-Math.sin(a)},h=t.size||10,w=t.width||s.length*h*0.5;
   const c={x:t.x+d.x*w/2+d.y*h*0.35,y:t.y+d.y*w/2-d.x*h*0.35};
   const q=segs.filter(q=>len(q)>=Math.max(w,30)&&Math.abs(((q.b.x-q.a.x)*d.x+(q.b.y-q.a.y)*d.y)/len(q))>0.995&&segDist(c,q)<=h*1.3&&(()=>{const k=((c.x-q.a.x)*(q.b.x-q.a.x)+(c.y-q.a.y)*(q.b.y-q.a.y))/len(q)**2;return k>0&&k<1})())
    .sort((u,v)=>(Number(v.w)||0)-(Number(u.w)||0)||segDist(c,u)-segDist(c,v))[0];
   if(!q)continue;const k=((c.x-q.a.x)*(q.b.x-q.a.x)+(c.y-q.a.y)*(q.b.y-q.a.y))/len(q)**2,p={x:q.a.x+(q.b.x-q.a.x)*k,y:q.a.y+(q.b.y-q.a.y)*k};
   let line=memberAt(segs,p,null,q);const slant=line&&Math.abs(line.x2-line.x1)>3&&Math.abs(line.y2-line.y1)>3;
   if(slant)line=extendLine(segs,line,30);
   out.push({mark:s,again,how:"along",tx:+c.x.toFixed(1),ty:+c.y.toFixed(1),at:{x:+p.x.toFixed(1),y:+p.y.toFixed(1)},...(line?{line}:{})});
   // (the other diagonal of its cross, no label of its own — one label a cross on 2-2: the same mark)
   if(slant){const sl=(line.y2-line.y1)/(line.x2-line.x1),L=Math.hypot(line.x2-line.x1,line.y2-line.y1);
    const o=segs.filter(z=>len(z)>=20&&Math.abs(z.b.x-z.a.x)>3&&(z.b.y-z.a.y)/(z.b.x-z.a.x)*sl<0).map(z=>extendLine(segs,{x1:z.a.x,y1:z.a.y,x2:z.b.x,y2:z.b.y},30))
     .find(m=>{const M=Math.hypot(m.x2-m.x1,m.y2-m.y1);if(M<L*0.8||M>L*1.25)return false;const mx=(m.x1+m.x2)/2,my=(m.y1+m.y2)/2,cx0=(line.x1+line.x2)/2,cy0=(line.y1+line.y2)/2;return Math.hypot(mx-cx0,my-cy0)<L*0.15});
    if(o)out.push({mark:s,again:true,how:"cross",tx:+c.x.toFixed(1),ty:+c.y.toFixed(1),at:{x:+((o.x1+o.x2)/2).toFixed(1),y:+((o.y1+o.y2)/2).toFixed(1)},line:o})}
   continue}
  const po=/^по\s+(.+)$/u.exec(s);if(po){s=po[1].trim();again=true}
  if(!MARK.test(s)||/^\d{4,}$/u.test(s))continue;
  if(isRef(t))continue;
  const w=t.width||s.length*(t.size||10)*0.5,h=t.size||10;
  // on a shelf: a horizontal line just under the text about its width, a leader from one of its ends
  let shelf=null;
  {const hy=segs.filter(q=>horiz(q)&&q.a.y>=t.y-0.5&&q.a.y<=t.y+5&&Math.max(q.a.x,q.b.x)>=t.x-4&&Math.min(q.a.x,q.b.x)<=t.x+w+4);
   for(const y of [...new Set(hy.map(q=>Math.round(q.a.y*2)/2))].sort((a,b)=>a-b)){
    // the shelf drawn in pieces: one run of horizontal pieces on that height, end to end
    const same=segs.filter(q=>horiz(q)&&Math.abs(q.a.y-y)<0.6).map(q=>[Math.min(q.a.x,q.b.x),Math.max(q.a.x,q.b.x)]).sort((a,b)=>a[0]-b[0]);
    let lo=null,hi=null;for(const [x0,x1] of same){if(x1<t.x-4&&hi===null)continue;if(lo===null){if(x0>t.x+w+4)break;lo=x0;hi=x1;continue}if(x0<=hi+1.5)hi=Math.max(hi,x1);else break}
    // (the run grown back over pieces before the text — the left end of «13» of 053 МС л.1.2 1-1 a short piece of its own)
    if(lo!==null)for(let k=same.length-1;k>=0;k--){const [x0,x1]=same[k];if(x0<lo&&x1>=lo-1.5)lo=x0}
    if(lo!==null&&lo<=t.x+w*0.3&&hi>=t.x+w*0.7&&hi-lo<w*4+40){shelf={a:{x:lo,y},b:{x:hi,y}};break}}}
  if(shelf){
   // (one shelf with two leaders — «141» of М1.2 to both diagonals of its cross: each leader names a member)
   const leads=[],shelfW=Math.max(0,...segs.filter(q=>horiz(q)&&Math.abs(q.a.y-shelf.a.y)<0.6&&Math.min(q.a.x,q.b.x)>=shelf.a.x-0.5&&Math.max(q.a.x,q.b.x)<=shelf.b.x+0.5).map(q=>Number(q.w)||0));
   for(const e of [shelf.a,shelf.b])for(const q of segs){if(q===shelf||horiz(q)||len(q)<4)continue;
    // (a leader is a thin line: a member through the end of the shelf — the diagonal by «35» of М1.5 — is not one)
    if((Number(q.w)||0)>shelfW+0.15)continue;
    let near=dist(e,q.a)<1.5?q.b:dist(e,q.b)<1.5?q.a:null;if(!near)continue;
    // (a leader drawn in pieces — 11…16 of М1.3: its pieces one after another in one direction to the member)
    let from=dist(e,q.a)<1.5?q.a:q.b,last=q;
    for(let k=0;k<20;k++){const ux=(near.x-from.x)/(dist(near,from)||1),uy=(near.y-from.y)/(dist(near,from)||1);
     const n=segs.find(o=>o!==last&&(Number(o.w)||0)<=shelfW+0.15&&len(o)>=1&&(dist(o.a,near)<0.8||dist(o.b,near)<0.8)&&(()=>{const f=dist(o.a,near)<0.8?o.b:o.a,l=dist(f,near);return l>0.5&&Math.abs((f.x-near.x)/l*ux+(f.y-near.y)/l*uy)>0.985&&(f.x-near.x)*ux+(f.y-near.y)*uy>0})());
     if(!n)break;const f=dist(n.a,near)<0.8?n.b:n.a;last=n;near=f}
    leads.push({q,end:near,dir:{x:(near.x-from.x)/(dist(near,from)||1),y:(near.y-from.y)/(dist(near,from)||1)}})}
   if(leads.length){const seen=[];
    for(const {q,end,dir} of leads.sort((a,b)=>len(b.q)-len(a.q))){const ring=!/-\d/u.test(s)&&onCircle(segs,end);
     if(ring){out.push({mark:s,again,how:"ring",tx:+cx(t).toFixed(1),ty:+t.y.toFixed(1),at:{x:ring.x,y:ring.y},ring,through:ringMembers(segs,ring)});continue}
     // (a leader stopping short of a thick member line — «13» of 053 МС л.1.2 1-1, both its leaders 6,3 pt from the
     // diagonals of the cross 05–06: the line a few points further along the leader)
     let line=memberAt(segs,end,q);
     for(const k of [4,8])if(!line&&dir){const f={x:end.x+dir.x*k,y:end.y+dir.y*k},l=memberAt(segs,f,q);if(l&&segDist(f,{a:{x:l.x1,y:l.y1},b:{x:l.x2,y:l.y2}})<=3)line=l}
     if(line&&seen.some(l=>Math.abs(l.x1-line.x1)<2&&Math.abs(l.y1-line.y1)<2&&Math.abs(l.x2-line.x2)<2&&Math.abs(l.y2-line.y2)<2))continue;
     if(!line&&seen.length)continue;if(line)seen.push(line);
     out.push({mark:s,again,how:"shelf",tx:+cx(t).toFixed(1),ty:+t.y.toFixed(1),at:{x:+end.x.toFixed(1),y:+end.y.toFixed(1)},...(line?{line}:{})})}
    continue}}
  // inside a cross of braces with no leader (56, 57 of М1.5 by the crossing): two long diagonals of opposite slope
  // close to the number, crossing next to it — the mark of both
  if(/^\d{1,3}$/u.test(s)){const c={x:cx(t),y:t.y-h*0.35},diag=q=>len(q)>=Math.max(3*w,30)&&Math.abs(q.b.y-q.a.y)>3&&Math.abs(q.b.x-q.a.x)>3;
   const near=segs.filter(q=>diag(q)&&segDist(c,q)<=h*1.6).sort((a,b)=>segDist(c,a)-segDist(c,b));
   const sl=q=>(q.b.y-q.a.y)/(q.b.x-q.a.x);let pair=null;
   for(const a of near){const b=near.find(o=>o!==a&&sl(o)*sl(a)<0);if(b){pair=[a,b];break}}
   if(pair){const [a,b]=pair,k1=sl(a),k2=sl(b),x=(b.a.y-a.a.y+k1*a.a.x-k2*b.a.x)/(k1-k2),p={x,y:a.a.y+k1*(x-a.a.x)};
    // (a crossing inside both lines, not the apex of a V where two struts end — 55 of М1.5 over its V)
    const inside=q=>{const t=((p.x-q.a.x)*(q.b.x-q.a.x)+(p.y-q.a.y)*(q.b.y-q.a.y))/len(q)**2;return t>0.1&&t<0.9};
    if(dist(p,c)<=h*2.6&&[a,b].every(q=>{const m=memberAt(segs,p,null,q);if(!m)return false;return inside({a:{x:m.x1,y:m.y1},b:{x:m.x2,y:m.y2}})})){const l1=memberAt(segs,p,null,a),l2=memberAt(segs,p,null,b);
     if(l1&&l2){for(const line of [l1,l2])out.push({mark:s,again,how:"cross",tx:+cx(t).toFixed(1),ty:+t.y.toFixed(1),at:{x:+p.x.toFixed(1),y:+p.y.toFixed(1)},line});continue}}}}
  // right under a member line: a long line just above the text, past it on both sides
  const over=segs.filter(q=>len(q)>Math.max(3*w,40)&&Math.abs(q.b.y-q.a.y)<len(q)*0.3&&Math.min(q.a.x,q.b.x)<t.x-5&&Math.max(q.a.x,q.b.x)>t.x+w+5)
   .map(q=>({q,y:q.a.y+(q.b.y-q.a.y)*((cx(t)-q.a.x)/((q.b.x-q.a.x)||1))})).filter(o=>o.y<t.y-h*0.6&&o.y>t.y-h-12).sort((a,b)=>b.y-a.y)[0];
  // (a label standing on its own line — the line just under the text past it both ways — is on it, not under the line
  // above: 54 of М1.5 3-3 at И–К +22,310 under the thin extension line of the level +23,580 drawn from И to the chain of
  // levels went to +23,580, 08.12.2026)
  const thick=Math.max(0,...segs.filter(q=>len(q)>=40).map(q=>Number(q.w)||0));
  const onLine=segs.filter(q=>len(q)>Math.max(3*w,40)&&horiz(q)&&(Number(q.w)||0)>=thick*0.7&&q.a.y>=t.y-1&&q.a.y<=t.y+h&&Math.min(q.a.x,q.b.x)<t.x-w&&Math.max(q.a.x,q.b.x)>t.x+2*w).sort((a,b)=>a.a.y-b.a.y)[0];
  // (a whole mark «У83» on a line only on a member line of its own length: not a dimension's piece by a small scheme)
  const longAt=y=>{const l=memberAt(segs,{x:cx(t),y});return l&&Math.hypot(l.x2-l.x1,l.y2-l.y1)>=4*w};
  const lineMark=/^\d{1,3}(?:-\d)?$/u.test(s)||/^[А-ЯЁ]\d{2,3}(?:-\d)?$/u.test(s)&&(over&&longAt(over.y)||onLine&&longAt(onLine.a.y));
  if(over&&onLine&&lineMark&&over.y<onLine.a.y-h){const p={x:cx(t),y:onLine.a.y};const line=memberAt(segs,p);
   out.push({mark:s,again,how:"on",tx:+cx(t).toFixed(1),ty:+t.y.toFixed(1),at:{x:+p.x.toFixed(1),y:+p.y.toFixed(1)},...(line?{line}:{})});continue}
  // (a whole mark standing on its strut with nothing over it — «У83» of 2-2 over the struts at +5,935, +11,935)
  if(!over&&onLine&&/^[А-ЯЁ]\d{2,3}(?:-\d)?$/u.test(s)){const p={x:cx(t),y:onLine.a.y};const line=memberAt(segs,p);
   if(line&&Math.hypot(line.x2-line.x1,line.y2-line.y1)>=4*w)out.push({mark:s,again,how:"on",tx:+cx(t).toFixed(1),ty:+t.y.toFixed(1),at:{x:+p.x.toFixed(1),y:+p.y.toFixed(1)},...(line?{line}:{})});continue}
  if(over&&lineMark){const p={x:cx(t),y:over.y};const line=memberAt(segs,p);
   out.push({mark:s,again,how:"under",tx:+cx(t).toFixed(1),ty:+t.y.toFixed(1),at:{x:+p.x.toFixed(1),y:+p.y.toFixed(1)},...(line?{line}:{})});continue}
  // on the member: the number stands on a long line (48 on the struts of 4-4) or the line runs through it (45, 46 in
  // the break of the diagonals)
  if(/^\d{1,3}(?:-\d)?$/u.test(s)){const c={x:cx(t),y:t.y-h*0.35};
   const on=segs.filter(q=>len(q)>Math.max(3*w,40)&&(()=>{const d=segDist({x:cx(t),y:t.y+2},q);return d<=5})()&&Math.min(q.a.x,q.b.x)<t.x-w&&Math.max(q.a.x,q.b.x)>t.x+2*w).sort((a,b)=>len(a)-len(b))[0]
    ||segs.filter(q=>len(q)>Math.max(4*w,50)&&segDist(c,q)<=h*0.5&&Math.abs(q.b.y-q.a.y)>3).sort((a,b)=>segDist(c,a)-segDist(c,b))[0];
   if(on){const p={x:c.x,y:on.a.y+(on.b.y-on.a.y)*((c.x-on.a.x)/((on.b.x-on.a.x)||1))};if(!horiz(on)&&vert(on))p.x=on.a.x;const line=memberAt(segs,p);
    out.push({mark:s,again,how:"on",tx:+cx(t).toFixed(1),ty:+t.y.toFixed(1),at:{x:+p.x.toFixed(1),y:+p.y.toFixed(1)},...(line?{line}:{})});continue}
   // inside a circle (47 at the crossing of 4-4): the mark of the part at its centre
   const ring=segs.filter(q=>len(q)<12&&dist(q.a,c)<24).map(q=>q.a);
   if(ring.length>=8){const m={x:ring.reduce((a,q)=>a+q.x,0)/ring.length,y:ring.reduce((a,q)=>a+q.y,0)/ring.length},r=ring.map(q=>dist(q,m));
    const rm=r.reduce((a,b)=>a+b,0)/r.length;if(rm>8&&r.every(v=>Math.abs(v-rm)<4)){out.push({mark:s,again,how:"ring",tx:+cx(t).toFixed(1),ty:+t.y.toFixed(1),at:{x:+m.x.toFixed(1),y:+m.y.toFixed(1)}});continue}}}
  // beside a member with a short tick (45, 46 at the diagonals of 4-4, the engineer 05.12.2026): a short line from
  // the text's box to a member line
  const bx={x0:t.x-4,x1:t.x+w+4,y0:t.y-h-4,y1:t.y+5},inB=q=>q.x>=bx.x0&&q.x<=bx.x1&&q.y>=bx.y0&&q.y<=bx.y1;
  let tick=null,tEnd=null;
  for(const q of segs){const l=len(q);if(l<4||l>40||horiz(q)&&l>w*0.7)continue;const a=inB(q.a),b=inB(q.b);if(a===b)continue;
   const far=a?q.b:q.a;if(segs.some(o=>o!==q&&len(o)>=25&&segDist(far,o)<=2.5)&&(!tick||l<len(tick))){tick=q;tEnd=far}}
  if(tick&&/^\d{1,3}(?:-\d)?$/u.test(s)){const line=memberAt(segs,tEnd,tick);
   out.push({mark:s,again,how:"tick",tx:+cx(t).toFixed(1),ty:+t.y.toFixed(1),at:{x:+tEnd.x.toFixed(1),y:+tEnd.y.toFixed(1)},...(line?{line}:{})})}}
 return out}

// (used by msViews at the reading and by msSchemes at the placement — a stored analysis gets it without a new «Анализ»,
// the engineer 08.12.2026 «ты меня постоянно заставляешь делать анализы по 15 минут»)
function columnTops(members,lv){
 const cs=members.filter(e=>e.geometry==="column"&&/-\d+$/u.test(e.mark)),done=new Set();
 for(const e of cs){if(done.has(e))continue;const bs=e.mark.replace(/-\d+$/u,""),g=cs.filter(o=>o.mark.replace(/-\d+$/u,"")===bs&&Math.abs(o.u0-e.u0)<=400&&Math.abs(o.z0-e.z0)<300&&o.z1-o.z0>(e.z1-e.z0)*.6&&e.z1-e.z0>(o.z1-o.z0)*.6);
  let zt=Math.min(...g.map(o=>o.z1));const lo=Math.min(...g.map(o=>o.z0));
  if(!lv.some(L=>Math.abs(L-zt)<60)){const b=lv.filter(L=>L<zt&&zt-L<1300&&L>(lo+zt)/2).sort((x,y)=>y-x)[0];if(b!=null)zt=b}
  for(const o of g){o.z1=zt;done.add(o)}}
 return members}

function extractMsElevations(geometry){
 const texts=(geometry?.texts||[]).filter(t=>String(t.str||"").trim()),segs=geometry?.segments||[];
 const rows=axisRows(texts,segs).sort((a,b)=>a.y-b.y);
 const views=[];
 rows.forEach((r,i)=>{
  const x0=r.axes[0].x,x1=r.axes[r.axes.length-1].x;
  // (the view over a row is up to the row above it in the same columns — 1-1 and 2-2 of 055 М1.2 stand side by side)
  const above=rows.slice(0,i).filter(o=>o.axes[0].x<x1+150&&o.axes[o.axes.length-1].x>x0-150).pop(),top=above?above.y+20:0;
  const levelTexts=new Set(texts.filter(t=>LEVEL.test(String(t.str||"").trim())));
  // (the levels of the view beside it on the same height are not its own: 1-1 and 2-2 of 055 М1.2 — up to half way
  // to the neighbour row)
  const side=rows.filter(o=>o!==r&&Math.abs(o.y-r.y)<120),xl=Math.max(-1e9,...side.filter(o=>o.axes[o.axes.length-1].x<x0).map(o=>(o.axes[o.axes.length-1].x+x0)/2)),xr=Math.min(1e9,...side.filter(o=>o.axes[0].x>x1).map(o=>(o.axes[0].x+x1)/2));
  const own=texts.filter(t=>cx(t)>xl&&cx(t)<xr);
  const lv=levelsIn(own,segs,top,r.y,x0+(x1-x0)*0.05);
  const lvR=lv.levels.length>=2?lv:levelsIn(own,segs,top,r.y,1e9);
  if(!lvR.fit||lvR.levels.length<2)return;
  const zMin=Math.min(...lvR.levels.map(l=>l.z)),z0=y=>lvR.fit.k*y+lvR.fit.b;
  // (a dimension under the lowest level — «350», «870» of М1.3 — and «000» are not marks)
  let marks=marksIn(texts,segs,{y0:top,y1:r.y-10,x0:Math.max(x0-160,xl),x1:Math.min(x1+160,xr)},levelTexts).filter(m=>!/^0/u.test(m.mark)&&z0(m.at.y)>zMin-450);
  // (a view whose marks are written whole — «У80», «У102-1» of 055 — has its bare numbers for nodes: «4», «по 5» of 2-2
  // are the nodes 1–7 of the sheet's title, not columns)
  if(marks.filter(m=>/^[А-ЯЁ]\d{2,3}(?:-\d{1,2})?$/u.test(m.mark)).length>=2)marks=marks.filter(m=>!/^\d{1,3}$/u.test(m.mark));
  if(!marks.length)return;
  const pts=levelPts(lvR),z=y=>zAt(pts,lvR.fit,y);
  views.push({axisY:r.y,top,axes:r.axes,levels:lvR.levels,pts,zOf:{k:+lvR.fit.k.toFixed(4),b:Math.round(lvR.fit.b)},
   marks:marks.map(m=>({...m,z_at:z(m.at.y),...(m.line?{z1:z(m.line.y1),z2:z(m.line.y2)}:{})}))})});
 return views}

// The axis names as the object's grid has them: «03», «O3» → «О3», «04/1» → «О4/1».
const axName=n=>/^[0OО]\d/u.test(n)?"О"+n.slice(1):n;
const SECTION=/^(?:Разрез\s*)?(\d{1,2})\s*-\s*(\d{1,2})$/u,IN_AXES=/в\s*осях\s*["«]?\s*([OО0]\s*\d{1,2}(?:\/\d)?|[А-ЯЁ](?:\/\d)?)\s*\//u,BY_AXIS=/по\s+(?:оси|ряду)\s*["«]?\s*([OО0]?\s*\d{1,2}|[А-ЯЁ])\s*["»]?/u;
// The views of a МС sheet in millimetres along their own axes, every bare shipping mark with its member: a column, a
// beam (strut, girt) or a brace; its fixed axis from the title («в осях О3/Л-К») or — a section «1-1» — from the cut
// on the plan of the set (resolved at placement, msCuts).
function msViews(geometry){
 const texts=(geometry?.texts||[]).filter(t=>String(t.str||"").trim());
 const views=extractMsElevations(geometry),out=[];
 views.forEach((v,i)=>{
  const sc=Math.abs(v.zOf.k),a0=v.axes[0].x;if(!(sc>0))return;
  // (a view whose levels do not reach the ground — two levels of the top of a wall of the 055 М1.5, three walls one over
  // the other — has no scale of its own to trust: left to the reading of the walls)
  if(Math.min(...v.levels.map(l=>l.z))>1000)return;
  const axes=v.axes.map(a=>({name:axName(a.name),x:a.x,mm:Math.round((a.x-a0)*sc/5)*5}));
  // (axes under 1,2 m apart on the average by the levels' scale — a small scheme of an assembly sheet, «Схема стеновых
  // ригелей» of 055 л.30 with its levels of girts — are no view of the building)
  if(axes.length>=3&&(axes[axes.length-1].mm-axes[0].mm)/(axes.length-1)<1200)return;
  const u=x=>{const n=axes.reduce((b,a)=>Math.abs(a.x-x)<Math.abs(b.x-x)?a:b);return Math.round(n.mm+(x-n.x)*sc)};
  const top=v.top,x0=axes[0].x-200,x1=axes[axes.length-1].x+200,zMax=Math.max(...v.levels.map(l=>l.z)),zMin=Math.min(...v.levels.map(l=>l.z));
  const yTop=Math.min(...v.levels.map(l=>l.y));
  const region=texts.filter(t=>t.y>top&&t.y<v.axisY&&cx(t)>x0&&cx(t)<x1&&!t.angle);
  let cut=null,fixed=null,title="";
  const sec=region.filter(t=>{const m=SECTION.exec(String(t.str).trim());return m&&m[1]===m[2]&&(t.size||0)>=16&&t.y<yTop-5}).sort((a,b)=>a.y-b.y)[0];
  if(sec){const m=SECTION.exec(String(sec.str).trim());cut=m[1]+"-"+m[2];title="Разрез "+cut}
  // (the title of a wall's scheme may stand anywhere on the sheet: one view of a sheet takes the sheet's title)
  const named=texts.find(t=>IN_AXES.test(String(t.str).replace(/\s+(?=\d)/gu,"")))||region.find(t=>BY_AXIS.test(String(t.str)));
  if(!cut&&named){const s=String(named.str).replace(/\s+(?=\d)/gu,""),m=IN_AXES.exec(s)||BY_AXIS.exec(s);fixed=axName(m[1].replace(/\s+/gu,"").replace(/^O/u,"О"));title=String(named.str).trim()}
  if(!cut&&!fixed)return;
  const z=y=>zAt(v.pts,v.zOf,y),members=[];
  const kind=l=>Math.abs(l.x1-l.x2)<1.2?"column":Math.abs(l.y1-l.y2)<1.2?"beam":"brace";
  const asMember=l=>{const g=kind(l);let a={u:u(l.x1),z:z(l.y1)},b={u:u(l.x2),z:z(l.y2)};
   if(g==="column"){const lo=Math.min(a.z,b.z),hi=Math.max(a.z,b.z);return{geometry:g,u0:a.u,u1:a.u,z0:lo<zMin-300?zMin:lo,z1:hi>zMax+300?zMax:hi}}
   if(a.u>b.u)[a,b]=[b,a];return{geometry:g,u0:a.u,u1:b.u,z0:g==="beam"?Math.round((a.z+b.z)/2):a.z,z1:g==="beam"?Math.round((a.z+b.z)/2):b.z}};
  // (the marks of 055 are written whole — «У96», «У124-1» — those of 053 bare — «16», «24-1»)
  for(const m of v.marks){if(!/^(?:[А-ЯЁ]{1,2})?\d{1,3}(?:-\d{1,2})?$/u.test(m.mark))continue;
   const base={mark:m.mark,again:!!m.again,how:m.how,at_u:u(m.at.x),at_z:z(m.at.y)};
   if(m.how==="ring"){members.push({...base,geometry:"node",through:(m.through||[]).map(l=>({...asMember(l),d:+segDist(m.ring,{a:{x:l.x1,y:l.y1},b:{x:l.x2,y:l.y2}}).toFixed(1)}))});continue}
   if(!m.line){members.push({...base,geometry:null});continue}
   const e={...base,...asMember(m.line)};
   // (one line, one mark, two labels in two bays — 54 of М1.5 3-3 at Д–Е and Е–Ж on the girt line through the column at Е —
   // are two members: the line is split into the bays of its labels below; only a label read twice is one, the engineer
   // 08.12.2026 «между осями Е и Ж какая распорка лежит? на чертеже 54»)
   if(members.some(o=>o.mark===e.mark&&o.geometry===e.geometry&&Math.abs(o.u0-e.u0)<60&&Math.abs(o.u1-e.u1)<60&&Math.abs(o.z0-e.z0)<60&&Math.abs(o.z1-e.z1)<60&&(e.geometry!=="beam"||Math.abs(o.at_u-e.at_u)<1500)))continue;
   members.push(e)}
  // A column drawn by its two outlines, its tiers «40-1», «40-2» on one each (053 МС л.1.5 3-3, axis 08): one line runs on
  // past the top into the girt over it (П40-1 to +23,363, П30 to +22,093) — the column's top is the lower of its lines,
  // and a top off every level of the view with a level under it within a step of the chain — that level (+22,520,
  // +21,250 by the marks of the view; the engineer 08.12.2026 «тут что не понятно?»)
  columnTops(members,v.levels.map(l=>l.z));
  // A girt drawn as one line through the columns of the wall (53, 54 of М1.5 — a label in every bay): the member is the
  // bay of its label, from column to column (the columns of the view, else the axes).
  const cols=members.filter(e=>e.geometry==="column"&&/-\d/u.test(e.mark)).map(e=>e.u0);
  // (a column off every axis — У103 of 2-2 at 1050 before 03 — is a post too)
  const posts=[...new Set([...axes.map(a=>{const c=cols.filter(u=>Math.abs(u-a.mm)<=600).sort((x,y)=>Math.abs(x-a.mm)-Math.abs(y-a.mm))[0];return c??a.mm}),...cols.filter(u=>axes.every(a=>Math.abs(u-a.mm)>600))])].sort((a,b)=>a-b);
  for(const e of members){if(e.geometry!=="beam")continue;
   const inner=posts.filter(p=>p>e.u0+150&&p<e.u1-150);if(!inner.length)continue;
   const lo=[e.u0,...posts.filter(p=>p<=e.at_u-150&&p>e.u0+150)].pop(),hi=[...posts.filter(p=>p>=e.at_u+150&&p<e.u1-150),e.u1][0];
   // (a column standing there by its axis — its own line — over the axis 300 mm off)
   e.u0=lo;e.u1=hi;e.clipped=true}
  // A column line labelled with a tier («21-1») and with other numbers by it: those are the members cut by the section
  // there (136, 49 at Б of 4-4 — the members along the row seen end-on), not columns.
  const tiered=members.filter(e=>e.geometry==="column"&&/-\d/u.test(e.mark));
  const kept=members.filter(e=>!(e.geometry==="column"&&!/-\d/u.test(e.mark)&&tiered.some(o=>Math.abs(o.u0-e.u0)<400)));
  // (the same bay twice — two labels of one member, 124 of М1.2 1-1 on its 11 m beam — once: the first)
  kept.forEach((e,i)=>{if(e.geometry==="beam"&&kept.slice(0,i).some(o=>!o.dup&&o.mark===e.mark&&o.geometry==="beam"&&Math.abs(o.u0-e.u0)<60&&Math.abs(o.u1-e.u1)<60&&Math.abs(o.z0-e.z0)<60))e.dup=true});
  out.push({title,cut,fixed,axes:axes.map(a=>({name:a.name,mm:a.mm})),levels:v.levels.map(l=>l.z),members:kept.filter(e=>!e.dup).map(({clipped,dup,...e})=>e),cut_off:members.length-kept.length})});
 return out}

// The cuts of the sections on a plan of the set: the end strokes of the cut line with its number by them (053 МС л.1.1:
// «1 … 1» across the rows at the bottom, «4 … 4» along the axes at the left), the axes around the line, the axes of the
// sheet's title («в осях О3-О8/Б-Л») — the frame the cut looks at.
function axisCols(texts,segs){
 const cand=texts.filter(t=>!t.angle&&/^[А-ЯЁ](?:\/\d)?$/u.test(String(t.str||"").trim()));
 const cols=[];for(const t of cand){let c=cols.find(c=>Math.abs(c.x-cx(t))<4);if(!c)cols.push(c={x:cx(t),list:[]});c.list.push(t)}
 const out=[];
 for(const c of cols){const list=c.list.filter(t=>ringAround(segs,{x:cx(t),y:t.y-(t.size||10)*0.35}));if(new Set(list.map(t=>t.str.trim())).size<4)continue;
  out.push({x:c.x,axes:list.map(t=>({name:t.str.trim(),y:+(t.y-(t.size||10)*0.35).toFixed(1)})).sort((a,b)=>a.y-b.y)})}
 return out}
function msCuts(geometry){
 const texts=(geometry?.texts||[]).filter(t=>String(t.str||"").trim()),segs=geometry?.segments||[];
 const rows=axisRows(texts,segs),cols=axisCols(texts,segs);if(!rows.length||!cols.length)return[];
 const row=rows.sort((a,b)=>b.axes.length-a.axes.length)[0],col=cols.sort((a,b)=>b.axes.length-a.axes.length)[0];
 // (the frame of the title: «в осях О 3- О 8/ Б -Л»)
 let rangeN=null,rangeL=null;
 for(const t of texts){const s=String(t.str).replace(/\s+/gu,""),m=/восях([OО0]\d{1,2})-([OО0]\d{1,2})\/([А-ЯЁ])-([А-ЯЁ])/u.exec(s);if(m){rangeN=[axName(m[1]),axName(m[2])];rangeL=[m[3],m[4]];break}}
 const names=row.axes.map(a=>axName(a.name)),letters=col.axes.map(a=>a.name);
 const inRange=(list,n,r)=>{if(!r)return true;const i=list.indexOf(n),a=list.indexOf(r[0]),b=list.indexOf(r[1]);return a<0||b<0||i>=Math.min(a,b)&&i<=Math.max(a,b)};
 const strokes=segs.filter(q=>(Number(q.w)||0)>=0.6&&len(q)>=15&&len(q)<=40&&(horiz(q)||vert(q)));
 const digits=texts.filter(t=>/^\d{1,2}$/u.test(String(t.str).trim())&&!t.angle&&(t.size||0)>=11);
 const ends=[];
 for(const q of strokes){const m={x:(q.a.x+q.b.x)/2,y:(q.a.y+q.b.y)/2};
  const d=digits.map(t=>({t,d:dist({x:cx(t),y:t.y-(t.size||10)*0.35},m)})).filter(o=>o.d<=(len(q)>32?45:26)).sort((a,b)=>a.d-b.d)[0];
  if(d){ends.push({name:String(d.t.str).trim(),across:vert(q)?"row":"axis",c:vert(q)?m.y:m.x,along:vert(q)?m.x:m.y});
   // (the strokes may lie along the cut, the arrows across — 055 М1.1: «1» at the two ends of a vertical line of strokes
   // looks at an axis, «2» at the ends of a horizontal one at a row)
   ends.push({name:String(d.t.str).trim(),across:vert(q)?"axis":"row",c:vert(q)?m.x:m.y,along:vert(q)?m.y:m.x,inline:true})}}
 const out=[];
 for(const n of [...new Set(ends.map(e=>e.name))]){const e=ends.filter(o=>o.name===n);
  const pair=e.find((a,i)=>e.some((b,j)=>j>i&&b.across===a.across&&Math.abs(b.c-a.c)<2&&Math.abs(b.along-a.along)>200));if(!pair)continue;
  // a cut along x (strokes up and down at its ends) is at a height between the rows: it looks at a row; along y — at an axis
  const near=pair.across==="row"?col.axes.filter(a=>inRange(letters,a.name,rangeL)).map(a=>({name:a.name,d:+Math.abs(a.y-pair.c).toFixed(1)}))
   :row.axes.map(a=>({name:axName(a.name),x:a.x})).filter(a=>inRange(names,a.name,rangeN)).map(a=>({name:a.name,d:+Math.abs(a.x-pair.c).toFixed(1)}));
  out.push({name:n+"-"+n,fixed:pair.across==="row"?"row":"axis",near:near.sort((a,b)=>a.d-b.d).slice(0,2)})}
 return out}


// Sections of a КМД montage scheme drawn with no axis circles, only their levels — a tower of stairs (054-2026 КМД М1.6
// «Разрезы. Узлы.»: «7 - 7», «8 - 8», «9 - 9» across the tower, 2400 wide, «6 - 6» along it with the cuts 7, 8, 9 on it and
// 8600 / 3630 between them; columns «161-1»…«166-2» up the column lines, parted at «+12,000 м.с.», a beam's number over
// its level line, a cross's number in its bay along a diagonal). Neither the program nor Claude read the sheet: the
// columns and braces of the tower were never placed, В120 hung in the air (the engineer 09.12.2026 «где остальное»).
// Each view: its title's number (the cut), its levels (text → line), the outer column lines, the cuts drawn on it, and
// every bare number on it — a column (upright text by a column line: its side, its tier), a beam (flat text over a
// level line: that level, between the lines around it), a brace (sloped text in a bay: the bay; in its middle with no
// other number there — a cross, else one diagonal by the slope of the text). In sheet points turned to mm of the view
// (from its left line, up from ±0); placement puts it on the frame of the plan (claudeLocal in src/ai-montage-plan.js).
// The lines drawn in a bay of a plane view (x a…b, y a…b of the page): sloped strokes, dashes of one line joined.
function bayLines(segs,xa,xb,ya,yb){
 const pad=3,S=segs.filter(s=>(s.w||0)>=0.9&&Math.abs(s.b.x-s.a.x)>2&&Math.abs(s.b.y-s.a.y)>2&&Math.min(s.a.x,s.b.x)>=xa-pad&&Math.max(s.a.x,s.b.x)<=xb+pad&&Math.min(s.a.y,s.b.y)>=ya-pad&&Math.max(s.a.y,s.b.y)<=yb+pad);
 const groups=[];
 for(const s of S){const ang=Math.atan2(s.b.y-s.a.y,s.b.x-s.a.x),d0=((ang%Math.PI)+Math.PI)%Math.PI,nx=-Math.sin(d0),ny=Math.cos(d0),off=s.a.x*nx+s.a.y*ny;
  let g=groups.find(g=>Math.abs(g.d-d0)<0.035&&Math.abs(g.off-off)<1.5);if(!g)groups.push(g={d:d0,off,ts:[]});
  const ux=Math.cos(d0),uy=Math.sin(d0);g.ts.push([s.a.x*ux+s.a.y*uy,s.b.x*ux+s.b.y*uy].sort((p,q)=>p-q))}
 const out=[];
 for(const g of groups){const ux=Math.cos(g.d),uy=Math.sin(g.d),nx=-uy,ny=ux;g.ts.sort((p,q)=>p[0]-q[0]);
  let cur=null;const runs=[];for(const t of g.ts){if(cur&&t[0]<=cur[1]+15)cur[1]=Math.max(cur[1],t[1]);else runs.push(cur=[...t])}
  for(const r of runs){const len=r[1]-r[0];if(len<Math.hypot(xb-xa,yb-ya)*0.2)continue;
   const P=t=>({x:t*ux+g.off*nx,y:t*uy+g.off*ny});out.push({a:P(r[0]),b:P(r[1]),len})}}
 return out.sort((p,q)=>q.len-p.len)
}
function planeViews(g){
 const seen=new Set(),texts=(g.texts||[]).map(t=>({...t,s:String(t.str||"").trim(),angle:Math.abs(t.angle||0)<3?0:t.angle})).filter(t=>{const k=t.s+"|"+Math.round(t.x)+"|"+Math.round(t.y);if(!t.s||seen.has(k))return false;seen.add(k);return true}),segs=g.segments||[];
 const TITLE=/^(\d{1,2})\s*-\s*(\d{1,2})$/u,LV=/^([+−-]?)(\d{1,2})[,.](\d{3})$/u;
 const titles=texts.filter(t=>!t.angle&&TITLE.test(t.s)&&TITLE.exec(t.s)[1]===TITLE.exec(t.s)[2]);if(titles.length<2)return[];
 const lvz=t=>{const m=LV.exec(t.s);return m?(m[1]&&m[1]!=="+"?-1:1)*(Number(m[2])*1000+Number(m[3])):null};
 // the joint of tiers: a level with «м.с.» beside it
 const isJoint=t=>texts.some(o=>/^м\.?\s*с\.?$/u.test(o.s)&&Math.abs(o.y-t.y)<25&&o.x>t.x-40&&o.x<t.x+80);
 const lv=texts.filter(t=>!t.angle&&LV.test(t.s));
 const cols=[];for(const t of lv.filter(t=>!isJoint(t)).sort((a,b)=>a.x-b.x)){let c=cols.find(c=>Math.abs(c.x-t.x)<15);if(!c)cols.push(c={x:t.x,list:[]});c.list.push(t)}
 const views=[];
 for(const c of cols){if(c.list.length<3)continue;
  const ti=titles.filter(t=>t.x>c.x-60&&t.x<c.x+500&&t.y<Math.min(...c.list.map(q=>q.y))).sort((a,b)=>a.x-b.x)[0];if(!ti)continue;
  const L=[...new Map(c.list.map(t=>[lvz(t),t])).values()].sort((a,b)=>a.y-b.y);
  // (the scale by the levels: mm → pt)
  const zs=L.map(lvz),ys=L.map(t=>t.y),n=zs.length,mz=zs.reduce((a,b)=>a+b)/n,my=ys.reduce((a,b)=>a+b)/n;
  const k=-zs.reduce((a,z,i)=>a+(z-mz)*(ys[i]-my),0)/zs.reduce((a,z)=>a+(z-mz)**2,0);if(!(k>0.005&&k<1))continue;
  views.push({title:ti.s.replace(/\s+/gu," "),cut:TITLE.exec(ti.s)[1],lx:c.x,levels:L.map(t=>({z:lvz(t),ty:t.y})),k,top:Math.min(...ys),bot:Math.max(...ys)})}
 if(views.length<2)return[];
 views.sort((a,b)=>a.lx-b.lx);
 const out=[];
 views.forEach((v,i)=>{
  const xEnd=i+1<views.length?views[i+1].lx-20:(g.widthPt||1e9);
  // the level lines: a horizontal stroke just under each level's text (the shelf), the same distance for all
  const dl=[];for(const l of v.levels){const s=segs.filter(s=>horiz(s)&&s.a.y>l.ty-1&&s.a.y<l.ty+16&&Math.min(s.a.x,s.b.x)<v.lx+60&&Math.max(s.a.x,s.b.x)>v.lx+40).map(s=>s.a.y-l.ty).sort((a,b)=>a-b);if(s.length)dl.push(s[0])}
  const d=dl.length?dl.sort((a,b)=>a-b)[dl.length>>1]:8,lines=v.levels.map(l=>({z:l.z,y:l.ty+d})).sort((a,b)=>a.y-b.y);
  const y0=lines[0].y,y1=lines[lines.length-1].y,H=y1-y0;
  // the outer column lines: long uprights in the view
  const up=segs.filter(s=>vert(s)&&s.a.x>v.lx+40&&s.a.x<xEnd&&Math.abs(s.b.y-s.a.y)>H*0.25&&Math.min(s.a.y,s.b.y)<y1+5&&Math.max(s.a.y,s.b.y)>y0-5&&(s.w||0)>=0.4);
  const xsU=[...new Set(up.map(s=>Math.round(s.a.x)))].sort((a,b)=>a-b);if(xsU.length<2)return;
  // (the lines with the most height drawn: the columns, not a dimension's extension)
  const cover=x=>up.filter(s=>Math.abs(s.a.x-x)<1.5).reduce((a,s)=>a+Math.abs(s.b.y-s.a.y),0);
  // (not a dimension line: a number written upright just beside it)
  const dimLine=x=>texts.some(t=>Math.abs(Math.abs(t.angle)-90)<3&&/^\d{3,5}$/u.test(t.s)&&x-t.x>=0&&x-t.x<=10&&t.y>y0-40&&t.y<y1+40);
  const strong=xsU.filter(x=>cover(x)>H*0.6&&!dimLine(x));if(strong.length<2)return;
  // (the column lines: with an upright tier mark beside them; else the outer strong lines)
  const colL=strong.filter(x=>texts.some(t=>Math.abs(Math.abs(t.angle)-90)<3&&/^\d{2,3}-\d{1,2}$/u.test(t.s)&&Math.abs(t.x-x)<30&&t.y>y0-40&&t.y<y1+40));
  const xs2=colL.length>=2?colL:strong,x0=xs2[0],x1=xs2[xs2.length-1];
  const zAt=y=>{for(let j=0;j+1<lines.length;j++){const a=lines[j],b=lines[j+1];if(y>=a.y-0.5&&y<=b.y+0.5)return a.z+(b.z-a.z)*(y-a.y)/(b.y-a.y)}return y<y0?lines[0].z+(y0-y)/v.k:lines[lines.length-1].z-(y-y1)/v.k};
  const mm=x=>Math.round((x-x0)/v.k);
  const joints=lv.filter(t=>isJoint(t)&&t.x>v.lx+40&&t.x<xEnd+60&&t.y>y0-30&&t.y<y1+30).map(lvz);
  // the cuts drawn on the view: the numbers of the other views at its top and bottom
  const others=new Set(views.filter(o=>o!==v).map(o=>o.cut));
  const cutT=texts.filter(t=>!t.angle&&others.has(t.s)&&t.x>v.lx-30&&t.x<xEnd&&(t.y<y0-5||t.y>y1+5));
  const cuts=[];for(const t of cutT){const c=cuts.find(c=>c.name===t.s);const x=cx(t);if(c)c.xs.push(x);else cuts.push({name:t.s,xs:[x]})}
  // (a cut's line: the column line nearest its numbers)
  const cutsMm=cuts.filter(c=>c.xs.length>=2).map(c=>{const m=c.xs.reduce((a,b)=>a+b)/c.xs.length,x=strong.reduce((b,q)=>Math.abs(q-m)<Math.abs(b-m)?q:b,strong[0]);return{name:c.name,u:mm(Math.abs(x-m)<80?x:m)}}).sort((a,b)=>a.u-b.u);
  const frames=cutsMm.length>=2?cutsMm.map(c=>c.u):[0,mm(x1)];
  const between=u=>{for(let j=0;j+1<frames.length;j++)if(u>=frames[j]-50&&u<=frames[j+1]+50)return[frames[j],frames[j+1]];return null};
  const members=[];
  const cand=texts.filter(t=>/^\d{3}(?:-\d{1,2})?$/u.test(t.s)&&t.x>v.lx+30&&t.x<xEnd&&t.y>y0-40&&t.y<y1+40),sz={};for(const t of cand)sz[Math.round((t.size||0)*2)]=(sz[Math.round((t.size||0)*2)]||0)+1;
  const msz=Number(Object.entries(sz).sort((a,b)=>b[1]-a[1])[0]?.[0]||0)/2;
  const marks=cand.filter(t=>Math.abs((t.size||0)-msz)<1&&/^\d{2,3}(?:-\d{1,2})?$/u.test(t.s)&&!others.has(t.s)&&t.x>v.lx+30&&t.x<xEnd&&t.y>y0-40&&t.y<y1+40&&!ringAround(segs,{x:cx(t),y:t.y-(t.size||10)*0.35},4,14));
  const ctr=t=>{const a=(t.angle||0)*Math.PI/180,w=t.width||0,h=(t.size||8)*0.35;return{x:t.x+w/2*Math.cos(a)+h*Math.sin(a),y:t.y-w/2*Math.sin(a)-h*Math.cos(a)}};
  const braces=marks.filter(t=>t.angle&&Math.abs(Math.abs(t.angle)-90)>10);
  for(const t of marks){const c=ctr(t),u=mm(c.x),a=t.angle||0;
   if(Math.abs(Math.abs(a)-90)<=10){const side=strong.reduce((b,q)=>Math.abs(q-c.x)<Math.abs(b-c.x)?q:b,strong[0]);if(Math.abs(side-c.x)>30)continue;
    const tier=/-(\d+)$/u.exec(t.s);members.push({mark:t.s,kind:"column",u:mm(side),zAt:Math.round(zAt(c.y)),tier:tier?Number(tier[1]):0});continue}
   const span=between(u);if(!span)continue;
   if(!a){// a beam: the level line just under its number
    const ln=lines.filter(l=>l.y>=c.y-2&&l.y<=c.y+22).sort((p,q)=>p.y-q.y)[0]||lines.reduce((b,l)=>Math.abs(l.y-c.y)<Math.abs(b.y-c.y)?l:b,lines[0]);
    members.push({mark:t.s,kind:"beam",u0:span[0],u1:span[1],z:ln.z});continue}
   // a brace: the bay between the level lines around it, its members as drawn there (a cross, one diagonal, a knee)
   let lo=null,hi=null,ya=0,yb=0;for(let j=0;j+1<lines.length;j++)if(c.y>=lines[j].y&&c.y<=lines[j+1].y){hi=lines[j].z;lo=lines[j+1].z;ya=lines[j].y;yb=lines[j+1].y}if(lo===null)continue;
   const xa=x0+span[0]*v.k,xb=x0+span[1]*v.k,bay=braces.filter(o=>{const q=ctr(o);return q.y>=ya&&q.y<=yb&&between(mm(q.x))?.[0]===span[0]});
   const ln=bayLines(segs,xa,xb,ya,yb),rise=l=>(l.b.y-l.a.y)/(l.b.x-l.a.x)<0,diag=Math.hypot(xb-xa,yb-ya);// (y down: rising to the right)
   // (each slope by its longest stroke, drawn to the edges of the bay, its ends on a column, the middle or a level)
   const sw=span[1]-span[0],snapU=u=>[span[0],span[1],(span[0]+span[1])/2].reduce((b,q)=>Math.abs(q-u)<Math.abs(b-u)?q:b),snapZ=z=>[lo,hi,(lo+hi)/2].reduce((b,q)=>Math.abs(q-z)<Math.abs(b-z)?q:b);
   const lineOf=up=>{const l=ln.find(l=>rise(l)===up);if(!l)return null;const p=pt0(l.a),q=pt0(l.b),du=q.u-p.u,dz=q.z-p.z;if(!du||!dz)return null;
    const at=z=>p.u+du*(z-p.z)/dz,zu=u=>p.z+dz*(u-p.u)/du;
    const ends=[[at(lo),lo],[at(hi),hi],[span[0],zu(span[0])],[span[1],zu(span[1])]].filter(([u,z])=>u>=span[0]-1&&u<=span[1]+1&&z>=lo-1&&z<=hi+1).map(([u,z])=>[Math.round(Math.abs(snapU(u)-u)<sw*0.18?snapU(u):u),Math.round(Math.abs(snapZ(z)-z)<(hi-lo)*0.15?snapZ(z):z)]);
    if(ends.length<2)return null;ends.sort((p,q)=>p[1]-q[1]);const A=ends[0],B=ends[ends.length-1];return{u0:A[0],z0:A[1],u1:B[0],z1:B[1]}};
   const pt0=P=>({u:mm(P.x),z:zAt(P.y)});
   const tot=up=>ln.filter(l=>rise(l)===up).reduce((a,l)=>a+l.len,0);
   const mine=a>0,both=bay.length<2&&tot(true)>=diag*0.25&&tot(false)>=diag*0.25;
   const segsMm=(both?[mine,!mine]:[mine]).map(lineOf).filter(m=>m&&Math.hypot(m.u1-m.u0,m.z1-m.z0)>300);
   if(!segsMm.length)segsMm.push(mine?{u0:span[0],z0:lo,u1:span[1],z1:hi}:{u0:span[1],z0:lo,u1:span[0],z1:hi});
   members.push({mark:t.s,kind:"brace",u0:span[0],u1:span[1],z0:lo,z1:hi,lines:segsMm,...(both?{cross:true}:{})})}
  out.push({title:v.title,cut:v.cut,levels:lines.map(l=>l.z).sort((a,b)=>a-b),joints,width_mm:mm(x1),cuts:cutsMm,members})});
 return out}

module.exports={planeViews,columnTops,extractMsElevations,msViews,msCuts,axisRows,axisCols,memberAt,axName};
