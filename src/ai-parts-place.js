"use strict";
// The positions of an assembly sheet (КМД) at their places on the views of its marks (the engineer, 28.10.2026: «ты
// деталировочные чертежи обрабатываешь процентов на 5», «это не только колонн касается, это всех деталей»). A position
// is named on a view by its number in a circle (ГОСТ 2.316: a balloon, its leader to the part ending in a dot inside it);
// the part is the outline of thick lines round the end of the leader. Its place in the scale of the view: along the
// member from the start of its view (as the holes, src/ai-holes-extract.js), across from its axis (+ down, or + left of
// an upright one), on each view it is drawn on; the view says which face of an I it shows (facesOf).
const {dedupe,gridOf,projector,facesOf,thickOf,holeSymbols}=require("./ai-holes-extract");
const {dimensionsOf}=require("./ai-scheme-extract");

const dist=(p,q)=>Math.hypot(p.x-q.x,p.y-q.y);
// (a point [x, y] within an outline [[x, y]…])
const insidePoly=(p,poly)=>{let k=false;for(let i=0,j=poly.length-1;i<poly.length;j=i++){const [x0,y0]=poly[i],[x1,y1]=poly[j];if(y0>p[1]!==y1>p[1]&&p[0]<x0+(x1-x0)*(p[1]-y0)/(y1-y0))k=!k}return k};
// (a number written with a leading zero — «03», «07» — is an axis in its ring, not a position: 053 КМД л.17-20, л.26-29)
const NUMBER=/^([1-9]\d?)([а-яё]?)$/u;

// The balloons: a number (with a letter, «7т», «8н») written upright in a ring — the ends of the ring's chords at one
// distance from the middle of the number, all round it (0.45–1.2 of the size of the number).
function balloonsOf(texts,segs){
 const near=gridOf(segs,40),out=[];
 for(const t of texts){
  const m=NUMBER.exec(String(t.str||"").trim());if(!m||Math.abs(t.angle||0)>5||!(t.size>0))continue;
  // (the ring's middle: the mean of the ends round the number, twice — the number stands a little off it)
  let c={x:t.x+(t.width||0)/2,y:t.y-t.size*0.35},pts=[];
  for(let k=0;k<3;k++){pts=[];for(const i of near(c))for(const p of [segs[i].a,segs[i].b]){const d=dist(p,c);if(d>=t.size*0.45&&d<=t.size*1.2)pts.push({p,d,a:Math.atan2(p.y-c.y,p.x-c.x)})}
   if(k<2&&pts.length)c={x:pts.reduce((a,q)=>a+q.p.x,0)/pts.length,y:pts.reduce((a,q)=>a+q.p.y,0)/pts.length}}
  let best=ringOf(pts);
  // (a middle the lines round it pull off — a dimension, the part's lines through the ring's reach —: the point near it
  // the ring's own arcs go round most, ГПЭС К26 «8» by the brackets; a ring of ends only — the ticks of a weld, the hatch
  // round a number, ГПЭС К68 «18 16» in the cut 1-1 — is none)
  const fine=(ring,o)=>round(ring)&&(ring.arcs??=arcsOf(o,ring.r,segs,near))>=0.5;
  if(!fine(best,c)){const c0={x:t.x+(t.width||0)/2,y:t.y-t.size*0.35},all=[],step=t.size*0.02,span=t.size*0.25;best=null;
   for(const i of near(c0))for(const p of [segs[i].a,segs[i].b])if(dist(p,c0)<=t.size*1.5)all.push(p);
   for(let dx=-span;dx<=span+1e-9;dx+=step)for(let dy=-span;dy<=span+1e-9;dy+=step){const o={x:c0.x+dx,y:c0.y+dy},ds=all.map(p=>dist(p,o)).filter(d=>d>=t.size*0.45&&d<=t.size*1.2).sort((a,b)=>a-b);
    let j=0,n=0;for(let i=0;i<ds.length;i++){while(ds[i]-ds[j]>1.2)j++;n=Math.max(n,i-j+1)}
    if(n<12)continue;const ring=ringOf(all.map(p=>({p,d:dist(p,o),a:Math.atan2(p.y-o.y,p.x-o.x)})).filter(q=>q.d>=t.size*0.45&&q.d<=t.size*1.2));
    if(fine(ring,o)&&(!best||ring.arcs>best.arcs+0.02||ring.arcs>best.arcs-0.02&&n>best.n)){ring.n=n;ring.c=o;best=ring}}
   if(best)c=best.c}
  if(!best||!fine(best,c))continue;
  out.push({pos:m[1],side:m[2]||"",x:c.x,y:c.y,r:best.on.reduce((a,q)=>a+q.d,0)/best.on.length,t})
 }
 // (two rings joined by an arrow from ring to ring along the line of their middles — «6 → 5» under a view: the axes and
 // the way the view looks — are the marks of axes, not positions; ГПЭС В132 л. 150.1, the axis line from the ring «6»
 // read as its leader put a plate «6» under the base. Rings joined by a plain line are positions on one leader, ГПЭС К151
 // «7 — 3».)
 const arrowAt=(tip,i0,u)=>near(tip).filter(i=>{if(i===i0)return false;const t=segs[i];
  return [[t.a,t.b],[t.b,t.a]].some(([e,f])=>{const l=dist(e,f);if(dist(e,tip)>1||l<4||l>30)return false;const c=((f.x-e.x)*u.x+(f.y-e.y)*u.y)/l;return c>=Math.cos(Math.PI/6)&&c<=Math.cos(Math.PI/60)})}).length>=2;
 const joined=(b,o)=>{const u={x:(o.x-b.x)/dist(b,o),y:(o.y-b.y)/dist(b,o)};
  return near(b).some(i=>{const s=segs[i],l=dist(s.a,s.b);if(l<4||Math.abs(((s.b.x-s.a.x)*u.x+(s.b.y-s.a.y)*u.y)/l)<0.95)return false;
   return [[s.a,s.b],[s.b,s.a]].some(([p,q])=>Math.abs(dist(p,b)-b.r)<=2.5&&Math.abs(dist(q,o)-o.r)<=2.5&&
    (arrowAt(q,i,{x:(p.x-q.x)/dist(p,q),y:(p.y-q.y)/dist(p,q)})||arrowAt(p,i,{x:(q.x-p.x)/dist(p,q),y:(q.y-p.y)/dist(p,q)})))})};
 const axes=new Set();
 for(let i=0;i<out.length;i++)for(let j=i+1;j<out.length;j++){const b=out[i],o=out[j],d=dist(b,o);
  if(d>=b.r+o.r+4&&d<=3.5*(b.r+o.r)&&joined(b,o)){axes.add(b);axes.add(o)}}
 return out.filter(b=>!axes.has(b))
}
// The share of a turn the ring's arcs draw round a middle: its chords (both ends on it, a sixth of a turn at most), joined.
function arcsOf(c,r,segs,near){const iv=[];
 for(const i of near(c)){const s=segs[i];if(Math.abs(dist(s.a,c)-r)>1.2||Math.abs(dist(s.b,c)-r)>1.2)continue;
  const a=Math.atan2(s.a.y-c.y,s.a.x-c.x);let d=Math.atan2(s.b.y-c.y,s.b.x-c.x)-a;d=Math.atan2(Math.sin(d),Math.cos(d));if(Math.abs(d)>Math.PI/3)continue;
  const lo=(Math.min(a,a+d)+4*Math.PI)%(2*Math.PI),hi=lo+Math.abs(d);iv.push([lo,hi]);if(hi>2*Math.PI)iv.push([0,hi-2*Math.PI])}
 iv.sort((x,y)=>x[0]-y[0]);let sum=0,e=0;for(const [a,b] of iv)if(b>e){sum+=b-Math.max(a,e);e=b}
 return Math.min(1,sum/(2*Math.PI))}
// The ends at one distance from the middle (within 1.2 pt), the most of them: {r, on}.
function ringOf(pts){let best=null;for(const p of pts){const on=pts.filter(q=>Math.abs(q.d-p.d)<=1.2);if(!best||on.length>best.on.length)best={r:p.d,on}}return best}
// (a ring: twelve ends at least, all round — no gap over a quarter turn)
function round(ring){if(!ring||ring.on.length<12)return false;
 const as=ring.on.map(q=>q.a).sort((x,y)=>x-y),gap=Math.max(as[0]+2*Math.PI-as[as.length-1],...as.slice(1).map((a,i)=>a-as[i]));return gap<=Math.PI/2}
// The leaders of a balloon: a thin line from its ring outward (radial), run on through its pieces in line; its end.
function leadersOf(b,segs,thick,near,turned){
 const out=[];
 for(const i of near(b)){
  const s=segs[i];if(thick&&thick(s))continue;
  for(const [p,q] of [[s.a,s.b],[s.b,s.a]]){
   const dp=dist(p,b),dq=dist(q,b);if(Math.abs(dp-b.r)>2.5||dq<b.r+4)continue;
   const u={x:(q.x-p.x)/s.l,y:(q.y-p.y)/s.l},rad={x:(p.x-b.x)/dp,y:(p.y-b.y)/dp};if(u.x*rad.x+u.y*rad.y<0.8)continue;
   let end=q;
   for(let k=0;k<6;k++){const next=near(end).map(j=>segs[j]).find(o=>o!==s&&!(thick&&thick(o))&&o.l>=2&&[[o.a,o.b],[o.b,o.a]].some(([e,f])=>dist(e,end)<=0.8&&((f.x-e.x)*u.x+(f.y-e.y)*u.y)/o.l>=0.97));
    if(!next)break;end=dist(next.a,end)<=0.8?next.b:next.a}
   // (a level shelf from the balloon — a note on it, «19 / 4 отв» of «4» under «1 - 1» of 053 КМД л.29 — and the leader
   // turned at its end, the only line on from there: on along that one, straight — `alt`, tried in a cut only when the
   // shelf's end finds no part there; as the end of every leader it lost the washer «3» of П31-1 053 КМД л.26 at the foot)
   let alt=null;
   if(turned&&Math.abs(u.y)<0.05){const turn=near(end).map(j=>segs[j]).filter(o=>o!==s&&!(thick&&thick(o))&&o.l>=10&&[o.a,o.b].some(e=>dist(e,end)<=0.8)).map(o=>{const [e,f]=dist(o.a,end)<=0.8?[o.a,o.b]:[o.b,o.a];return{o,f,w:{x:(f.x-e.x)/o.l,y:(f.y-e.y)/o.l}}})
     .filter(t=>Math.abs(t.w.x*u.x+t.w.y*u.y)<0.97&&Math.abs(t.w.y)>0.15&&Math.abs(t.w.x)>0.15);
    if(turn.length===1){let e2=turn[0].f;const w=turn[0].w;
     for(let k=0;k<6;k++){const next=near(e2).map(j=>segs[j]).find(o=>o!==turn[0].o&&!(thick&&thick(o))&&o.l>=2&&[[o.a,o.b],[o.b,o.a]].some(([e,f])=>dist(e,e2)<=0.8&&((f.x-e.x)*w.x+(f.y-e.y)*w.y)/o.l>=0.97));
      if(!next)break;e2=dist(next.a,e2)<=0.8?next.b:next.a}
     alt=e2}}
   if(!out.some(e=>dist(e,end)<=1))out.push(alt?{x:end.x,y:end.y,alt}:end)
  }
 }
 return out
}
// The outline round a point of a member's view: the region of the view the thick lines close round it, filled on a
// raster of the view (two cells to a point) — any shape (a rib cut slant, a gusset, an angle's L); its box along and
// across the member and its corners (the hull of its edge). A dot at the leader's end is a region of its own too small
// to be the part: the region nearest round it. A region open to the
// edge of the raster or larger than a fifth of it ran out of the part through a gap: the nearest lines round the point (raysAt).
function rasterOf(f){
 if(f.raster)return f.raster;
 const g=f.g,k=g.sc.n,w=g.hi-g.lo,far=Math.max(400*k,f.reach||0),side=Math.max(w,far),R=2;
 const s0=g.s0-far,o0=g.lo-side,W=Math.ceil((g.s1+far-s0)*R)+1,H=Math.ceil((g.hi+side-o0)*R)+1;
 if(W*H>12e6)return f.raster={none:true};
 const cells=new Uint8Array(W*H),put=(x,y)=>{if(x>=0&&y>=0&&x<W&&y<H)cells[y*W+x]=1};
 for(const q of f.P){const x0=(q.a-s0)*R,y0=(q.c-o0)*R,x1=(q.b-s0)*R,y1=(q.d-o0)*R,n=Math.ceil(Math.max(Math.abs(x1-x0),Math.abs(y1-y0)))+1;
  for(let i=0;i<=n;i++){const x=Math.round(x0+(x1-x0)*i/n),y=Math.round(y0+(y1-y0)*i/n);put(x,y);put(x+1,y);put(x,y+1)}}
 return f.raster={cells,W,H,s0,o0,R}
}
function regionAt(E,f){
 const g=f.g,r=rasterOf(f);if(r.none)return null;
 const {cells,W,H,s0,o0,R}=r,s=E.x*g.u.x+E.y*g.u.y,o=E.x*g.n.x+E.y*g.n.y,cap=Math.floor(W*H/5);
 const fill=(x,y)=>{if(x<0||y<0||x>=W||y>=H||cells[y*W+x])return null;
  const seen=new Set([y*W+x]),queue=[y*W+x];let open=false,x0=x,x1=x,y0=y,y1=y;
  while(queue.length){const i=queue.pop(),cx=i%W,cy=(i-cx)/W;if(cx<x0)x0=cx;if(cx>x1)x1=cx;if(cy<y0)y0=cy;if(cy>y1)y1=cy;
   if(cx===0||cy===0||cx===W-1||cy===H-1)open=true;if(open||seen.size>cap)return{open:true};
   for(const j of [i-1,i+1,i-W,i+W])if(!seen.has(j)&&!cells[j]){seen.add(j);queue.push(j)}}
  return{seen,x0,x1,y0,y1,n:seen.size}};
 const at=(ds,dо)=>fill(Math.round((s+ds-s0)*R),Math.round((o+dо-o0)*R));
 let best=at(0,0);
 // (at a line, a thin part drawn by two lines just over it: that one — the dot of a leader has no room in it, ГПЭС К120
 // «11» a rib 10 mm thick at 1:10 beside a plate)
 const ok=x=>x&&!x.open&&x.n>=(3*R)*(3*R),thin=[[1,0],[-1,0],[0,1],[0,-1]].map(([a,b])=>at(a,b)).filter(x=>ok(x)&&Math.min(x.x1-x.x0,x.y1-x.y0)<3*R&&
  !(best&&best.x0===x.x0&&best.y0===x.y0&&best.x1===x.x1&&best.y1===x.y1)).sort((a,b)=>a.n-b.n)[0];
 if(thin&&!(ok(best)&&Math.min(best.x1-best.x0,best.y1-best.y0)<3*R))best=thin;
 if(!best||!best.open&&best.n<(3*R)*(3*R)){
  // (the nearest: 1, 2, 3 points off; there the most of the eight ways, the smallest of a tie — on a line between two
  // parts, the thin one: ГПЭС К120 «11», a rib drawn by two lines 10 mm apart beside a plate)
  for(const d of [1,2,3]){const e=d*0.7071;
   const tries=[[d,0],[-d,0],[0,d],[0,-d],[e,e],[-e,e],[e,-e],[-e,-e]].map(([a,b])=>at(a,b)).filter(ok);
   const votes=new Map();for(const t of tries){const key=t.x0+","+t.y0+","+t.x1+","+t.y1;const v=votes.get(key);if(v)v.k++;else votes.set(key,{t,k:1})}
   best=[...votes.values()].sort((a,b)=>b.k-a.k||a.t.n-b.t.n)[0]?.t||null;if(best)break}}
 if(!best||best.open)return raysAt(r,s,o);
 // (its corners: the hull of the cells on its edge)
 const pts=[];for(const i of best.seen){const cx=i%W,cy=(i-cx)/W;if(!best.seen.has(i-1)||!best.seen.has(i+1)||!best.seen.has(i-W)||!best.seen.has(i+W))pts.push([cx,cy])}
 const hull=hullOf(pts).map(([x,y])=>[x/R+s0,y/R+o0]);
 return{a0:best.x0/R+s0,a1:(best.x1+1)/R+s0,c0:best.y0/R+o0,c1:(best.y1+1)/R+o0,s,o,hull}
}
// A region open through a gap (a long part broken off, ГПЭС К26 «9» the tube on top): the nearest thick lines round the
// point (or a point just off it, at a dot) — across it both ways (none: no part), along it both ways (none past the edge).
function raysAt({cells,W,H,s0,o0,R},s,o){
 const free=[[0,0],[3,0],[-3,0],[0,3],[0,-3]].map(([a,b])=>[Math.round((s+a-s0)*R),Math.round((o+b-o0)*R)]).find(([x,y])=>x>=0&&y>=0&&x<W&&y<H&&!cells[y*W+x]);
 if(!free)return null;
 const [x,y]=free,run=(dx,dy)=>{for(let cx=x,cy=y;cx>=0&&cy>=0&&cx<W&&cy<H;cx+=dx,cy+=dy)if(cells[cy*W+cx])return dx?cx:cy;return null};
 const c0=run(0,-1),c1=run(0,1);if(c0===null||c1===null)return null;
 const a0=run(-1,0),a1=run(1,0);
 return{a0:a0===null?null:(a0+1)/R+s0,a1:a1===null?null:a1/R+s0,c0:(c0+1)/R+o0,c1:c1/R+o0,s,o,hull:null}
}
function hullOf(pts){
 const p=pts.slice().sort((a,b)=>a[0]-b[0]||a[1]-b[1]);if(p.length<3)return p;
 const x=(o,a,b)=>(a[0]-o[0])*(b[1]-o[1])-(a[1]-o[1])*(b[0]-o[0]),lo=[],hi=[];
 for(const e of p){while(lo.length>=2&&x(lo[lo.length-2],lo[lo.length-1],e)<=0)lo.pop();lo.push(e)}
 for(const e of p.slice().reverse()){while(hi.length>=2&&x(hi[hi.length-2],hi[hi.length-1],e)<=0)hi.pop();hi.push(e)}
 return lo.slice(0,-1).concat(hi.slice(0,-1))
}
// The positions on the views of the members of a sheet: [{mark, rows:[{pos, side, view, face, at_mm:[a0, a1],
// off_mm:[o0, o1]}]}] — `seeded`: the views of the members (sheetHoles with `seed` and `withMembers`).
function sheetParts(geo={},{seeded=null,views=[],allMm=null}={}){
 if(!seeded||!seeded.members)return[];
 const segs=dedupe(geo.segments||[]),thick=thickOf(segs);if(!thick)return[];
 const near=gridOf(segs,40),bold=segs.filter(thick),balloons=balloonsOf(geo.texts||[],segs),byMark=new Map();
 // (each row with the frames it is measured on: along — the view's reference frame, across — its own)
 const framed=new WeakMap(),tag=(row,along,f)=>{framed.set(row,{along,f});return row};
 // (a band of a view under 40 mm wide by a wider one of the same view, touching it, along the same stretch — the double
 // line of a flange read as a member of its own, 053 КМД л.17.1 by П3-2: the ribs «6» beside the flange went to it, 250 mm
 // into the column —: no frame; its parts are of the wide one)
 const sliver=({g,view},i,all)=>(g.hi-g.lo)/g.sc.n<40&&all.some((o,j)=>j!==i&&(o.view===view||o.view?.title===view?.title)&&(o.g.hi-o.g.lo)>(g.hi-g.lo)*3&&Math.abs(o.g.u.x*g.u.y-o.g.u.y*g.u.x)<0.003&&
  Math.max(0,o.g.lo-g.hi,g.lo-o.g.hi)<=12&&Math.min(o.g.s1,g.s1)-Math.max(o.g.s0,g.s0)>=0.8*(g.s1-g.s0));
 const frames=seeded.members.filter((m,i,all)=>!sliver(m,i,all)).map(({g,view})=>{const proj=projector(g),P=bold.map(q=>({...proj(q),l:q.l})),f=facesOf(g,segs,P);
  return{g,view,P,face:f.top!==undefined&&f.bot!==undefined?"web":f.web?"flange":null,marks:g.who.named||g.who.view?.marks||view.marks||[]}});
 // The places along a view beside the main one, in line with it (a view «Вид А» of a column drawn by it, its levels on
 // the same lines): by the main view's dimensions — a stretch drawn shorter is measured there (ГПЭС К26: the tube
 // «1690» broken off in both, its chain written by the main one only).
 for(const f of frames){const g=f.g;f.ref=f;
  const main=frames.filter(o=>o!==f&&o.g.who.main&&o.marks.some(m=>f.marks.includes(m))&&Math.abs(o.g.u.x*g.u.y-o.g.u.y*g.u.x)<0.003&&o.g.u.x*g.u.x+o.g.u.y*g.u.y>0&&
   Math.min(o.g.s1,g.s1)-Math.max(o.g.s0,g.s0)>=0.8*(g.s1-g.s0)&&o.g.sc.k===g.sc.k).sort((a,b)=>(b.g.s1-b.g.s0)-(a.g.s1-a.g.s0))[0];
  if(main&&!g.who.main)f.ref=main}
 // A note «Только для К27» by a part — a line from it, its far end by the leader's end of a balloon (within 60 pt) —: that
 // part is of those marks only (ГПЭС К26, К27: the bracket at «3 - 3» on the right of К26, on the left of К27).
 const only=new Map(),ends=new Map(balloons.map(b=>[b,leadersOf(b,segs,thick,near)]));
 for(const t of geo.texts||[]){const m=/^только\s+для\s+(.+)$/iu.exec(String(t.str||"").trim()),marks=m&&m[1].match(MARKS);if(!marks)continue;
  const x0=t.x-15,x1=t.x+(t.width||0)+15,y0=t.y-(t.size||10)-6,y1=t.y+6,inBox=p=>p.x>=x0&&p.x<=x1&&p.y>=y0&&p.y<=y1;
  const far=[];for(const i of new Set([x0,(x0+x1)/2,x1].flatMap(x=>near({x,y:t.y}))))for(const [p,q] of [[segs[i].a,segs[i].b],[segs[i].b,segs[i].a]])if(!thick(segs[i])&&inBox(p)&&!inBox(q))far.push(q);
  let best=null;for(const [b,list] of ends)for(const E of list)for(const F of far){const d=dist(E,F);if(d<=60&&(!best||d<best.d))best={b,d}}
  if(best)only.set(best.b,marks)}
 const taken=new Set(),drawnAt=[];
 for(const b of balloons)for(const E of ends.get(b)){
  // (the view the end of the leader is in, or beside it — out of it by its width, 400 mm at least; past its ends by
  // 400 mm: a plate on an end, К120 «12»)
  let best=null;
  for(const f of frames){const g=f.g,s=E.x*g.u.x+E.y*g.u.y,o=E.x*g.n.x+E.y*g.n.y,w=g.hi-g.lo,far=400*g.sc.n,out=Math.max(0,g.lo-o,o-g.hi,g.s0-s,s-g.s1);
   if(s<g.s0-far||s>g.s1+far||out>Math.max(w,far))continue;if(!best||out<best.out)best={f,out}}
  // (none so near: a part run on past the end of a member's view, its outline from that end — the splice plate «2» of
  // 053 КМД л.17.1 «Вид А», −460×20 2010 long, 1330 of it under the bottom of П3-2 —: the view whose band it is in, its
  // outline starting at the view's end or its main view's, to 2 m on)
  let runOn=null;
  if(!best)for(const f of frames){const g=f.g,r=f.ref.g,s=E.x*g.u.x+E.y*g.u.y,o=E.x*g.n.x+E.y*g.n.y,w=g.hi-g.lo,end=Math.max(g.s1,r===g?g.s1:r.s1);
   if(s<=end||s>end+2000*g.sc.n||o<g.lo-w||o>g.hi+w)continue;
   const fr={g,P:f.P,reach:2100*g.sc.n},bx=regionAt(E,fr);
   if(!bx||[bx.a0,bx.a1,bx.c0,bx.c1].some(v=>v===null)||bx.a0>end+3||bx.a1<=end+10*g.sc.n||bx.c1<g.lo-2||bx.c0>g.hi+2)continue;
   if(!best||Math.abs(o-(g.lo+g.hi)/2)<best.out){best={f,out:Math.abs(o-(g.lo+g.hi)/2)};runOn=bx}}
  if(!best)continue;taken.add(E);
  const {f}=best,g=f.g,k=g.sc.n,axis=(g.lo+g.hi)/2,mm=c=>c===null?null:Math.round((c-axis)/k),r=f.ref.g;
  const box=runOn||regionAt(E,f)||{s:E.x*g.u.x+E.y*g.u.y,o:E.x*g.n.x+E.y*g.n.y,a0:null,a1:null,c0:null,c1:null,hull:null};
  // (an outline wholly past an end of the view and wholly aside of it across, by its width more — a view of its own drawn
  // there, ГПЭС К176 «Вид Б»: the cap «11» seen from above, over the top of «Вид А» —: not a part on it)
  const wd=g.hi-g.lo;if(box.a0!==null&&box.a1!==null&&box.c0!==null&&box.c1!==null&&(Math.max(box.a0,box.a1)<g.s0||Math.min(box.a0,box.a1)>g.s1)&&
   (Math.min(box.c0,box.c1)>g.hi+wd||Math.max(box.c0,box.c1)<g.lo-wd))continue;
  // (past an end of the view at its scale from the end: plates on an end are drawn at it, a chain there may be another's
  // — ГПЭС К120 «12», 215 long, read 873 by a «736» of the holes)
  // (a leg of a bent member — the halves of a ridge beam, ГПЭС В112 —: along the whole from its start, the second leg on
  // from the kink; `kink_mm` there)
  const k0=r.bent?.leg?r.bent.kink_mm:0;
  const along=p=>p===null?null:k0+(p<r.s0?r.alongMm(r.s0)-Math.round((r.s0-p)/r.sc.n):p>r.s1?r.alongMm(r.s1)+Math.round((p-r.s1)/r.sc.n):r.alongMm(p));
  const at=[along(box.a0),along(box.a1)];
  // (a view «Вид А» of the member by its arrow on the main view: the side it looks from, + left as across the main view —
  // the near face; the splice plate «2» of 053 КМД л.17.1 drawn on «Вид А», its arrow on the left of П3-2 — `near`)
  const arrows=f!==f.ref&&g.who.arrows||[],ao=arrows.map(p=>p.x*r.n.x+p.y*r.n.y-(r.lo+r.hi)/2),near=ao.length&&ao.every(v=>Math.abs(v)>(r.hi-r.lo)/2&&Math.sign(v)===Math.sign(ao[0]))?Math.sign(ao[0]):0;
  for(const mark of f.marks){if(only.has(b)&&!only.get(b).includes(mark))continue;if(!byMark.has(mark))byMark.set(mark,[]);
   // (a view drawn sloped — a roof beam, ГПЭС К109 rising 3 % to the right —: `rise` +1 rising along it, −1 falling; a
   // mark «обр.» of it, К110, falls the other way in the plan, its parts from the other end)
   byMark.get(mark).push(tag({pos:b.pos,...(b.side?{side:b.side}:{}),view:f.view.title,...(g.who.main?{main:true}:{}),...(f.face?{face:f.face}:{}),dir:f.view.dir,of_mm:r.bent?r.bent.all_mm:r.length,
    ...(r.bent?{kink_mm:r.bent.kink_mm,leg:r.bent.leg}:Math.abs(r.u.x)>0.9&&Math.abs(r.u.y)>=0.008?{rise:r.u.y<0?1:-1}:{}),
    at_mm:at,off_mm:[mm(box.c0),mm(box.c1)],end_mm:[along(box.s),mm(box.o)],...(near?{near}:{}),
    // (its outline, when it is not a box: [along, across] mm)
    ...(box.hull&&box.hull.length>4&&box.hull.length<=24?{poly:box.hull.map(([a,c])=>[along(a),mm(c)])}:{})},r,f));
   if(box.hull&&box.a0!==null&&box.a1!==null&&box.c0!==null&&box.c1!==null)drawnAt.push({row:byMark.get(mark).at(-1),f,box,along})}
 }
 // (the parts the cuts across the members show — their places across both ways —, each at its level along)
 cutParts({texts:geo.texts||[],segs,thick,bold,balloons,near,frames,byMark,tag,allMm});
 // (the parts a cut along a level member shows — a plan through its web, no view of its own —, at its level)
 const cutLevels=new Map();planParts({texts:geo.texts||[],segments:geo.segments||[],segs,thick,near,bold,balloons,frames,byMark,tag,taken,ends,allMm,cutLevels});
 // A part of its own frame beside the body on the view, welded to its side (ГПЭС В132, л. 150.1: the tube □160×5 from
 // +4,100 to +6,800 by the flange of the I 35Ш2 that ends at +5,027, 20 mm off it): its places across from the body's
 // axis — `axis_mm`, the axis of its frame off the body's (a longer frame of the mark beside it along a quarter of it,
 // 40 mm off at most) —, the face of the body's view. An upright view whose frames go from the bottom level of its mark
 // to its top at the sheet's scale: the level of the start (the top) of the view of each row (`top_mm`) — the frames of
 // a column and of a part on it start at different levels.
 const bodyOf=f=>{const g=f.g;let best=null;
  for(const o of frames){const h=o.g;
   if(o===f||!o.marks.some(m=>f.marks.includes(m))||Math.abs(h.u.x*g.u.y-h.u.y*g.u.x)>0.003||h.u.x*g.u.x+h.u.y*g.u.y<=0||Math.abs(h.sc.n-g.sc.n)>g.sc.n*0.02)continue;
   if(h.s1-h.s0<=g.s1-g.s0+1||Math.min(h.s1,g.s1)-Math.max(h.s0,g.s0)<0.25*(g.s1-g.s0)||Math.max(0,h.lo-g.hi,g.lo-h.hi)>40*g.sc.n)continue;
   if(!best||h.s1-h.s0>best.g.s1-best.g.s0)best=o}
  return best};
 copiesOf({drawnAt,byMark,tag,framed});
 const levelOf=levelsOf(seeded,views);
 for(const [mark,rows] of byMark)for(const row of rows){const t=framed.get(row);if(!t)continue;
  const b=bodyOf(t.f),g=t.f.g;
  if(b){row.axis_mm=Math.round(((g.lo+g.hi)/2-(b.g.lo+b.g.hi)/2)/g.sc.n);if(!row.face&&b.face)row.face=b.face}
  const z=levelOf.get(mark);if(z&&t.along.u.y>0.99)row.top_mm=z(t.along.s0)}
 // (the levels of the plans with views of their own and the way they look, by title: the flange whose holes they show)
 return Object.defineProperty([...byMark].map(([mark,rows])=>({mark,rows})),"cutLevels",{value:cutLevels})
}
// The levels of the upright views of each mark — its frames from its bottom level to its top at the sheet's scale (the
// view's levels, z0_mm…z1_mm): mark → (y on the sheet ↦ level, mm). The holes and plates of a view are measured from its
// start, a view of the body of a column with a part beside it higher up starts lower (ГПЭС В132: the I from +5,001, the
// tube from +6,800): its `top_mm`.
function levelsOf(seeded,views=[]){
 const out=new Map(),frames=(seeded?.members||[]).map(({g,view})=>({g,marks:g.who.named||g.who.view?.marks||view?.marks||[]}));
 for(const mark of new Set(frames.flatMap(f=>f.marks))){
  const up=frames.filter(f=>f.marks.includes(mark)&&f.g.u.y>0.99),n=up[0]?.g.sc.n;if(!up.length||up.some(f=>Math.abs(f.g.sc.n-n)>n*0.02))continue;
  const v=views.find(v=>(v.marks||[]).includes(mark)&&Number.isFinite(v.z0_mm)&&Number.isFinite(v.z1_mm)&&v.z1_mm>v.z0_mm);if(!v)continue;
  const top=Math.min(...up.map(f=>f.g.s0)),bot=Math.max(...up.map(f=>f.g.s1)),span=v.z1_mm-v.z0_mm;
  if(Math.abs((bot-top)/n-span)<=Math.max(40,span*0.01))out.set(mark,y=>Math.round(v.z1_mm-(y-top)/n))
 }
 return out
}
const CUT=/^(\d{1,2}[а-я]?|[А-ЯЁ])\s*[-–—]\s*\1(?=\s|$|\()/u,MARKS=/[А-ЯЁA-Z]{1,3}\d{1,4}(?:[-.]\d{1,3})?[а-я]?/gu;
// The cuts across the upright members of a sheet («4 - 4» of a column, looking down it; ГПЭС К26: the angles «6», «7т»,
// «7н» of its brackets drawn across the column only there — «4 - 4» at four levels, «3 - 3 для К26», «2 - 2»). A cut by its
// title: the marks it names («для К26»), else of the view its arrows are on; its levels — the thick strokes of its arrows
// («4», «по 4») across that view; the member's section in it — the rectangle of thick lines as wide as that view at the
// level (the tube on top of К26 in «6 - 6»), as deep as a view of its side there (or from half to twice as wide); its
// scale by its own dimensions. Each balloon in it: the outline round its leader's end across the main view (+ left, as
// there) and into it (`depth_mm`, + away from its viewer). Its along: of the row of the position on a view of the mark
// next under the level (the side view draws the angle «7т» of the bracket, the main one the rib «8» under it); of a part
// no view draws («7н» on the far side) as far under it as the others of the cut are. Such a row takes the place of the
// view's; a part on the main view the cut does not show, its outline touching one placed so (a rib under the angle), is
// in the middle of that one's depth.
function cutParts({texts,segs,thick,bold,balloons,near,frames,byMark,tag=r=>r,allMm=null}){
 let signs=null;
 const mains=frames.filter(f=>f.g.who.main&&Math.max(Math.abs(f.g.u.x),Math.abs(f.g.u.y))>0.99);if(!mains.length)return;
 const dims=dimensionsOf(texts,segs),cuts=[];
 const centre=t=>({x:t.x+(t.width||0)/2,y:t.y-(t.size||10)*0.35});
 // (a view at a place along: its outermost long thick lines along it crossing there — its width, and its middle off the
 // view's axis, mm + left: the tube on top of К26 flush with the front flange)
 // (a level at the kink of a bent member — a cut there of a ridge beam, ГПЭС В112 «4 - 4», its legs' lines ending there —:
 // the width a little inside the leg; not at an end of a straight one — the gussets on the ends of К44 in its plan «1 - 1»
 // run on from there: the section off by 48)
 const spanAt=(f,s)=>{const g=f.g,e=Math.min(30*g.sc.n,(g.s1-g.s0)/10),sa=g.bent?Math.max(g.s0+e,Math.min(g.s1-e,s)):s,tol=Math.max(1.5,5*g.sc.n);
  const at=f.P.filter(q=>Math.abs(q.c-q.d)<=0.4&&Math.abs(q.a-q.b)>=200*g.sc.n&&Math.min(q.a,q.b)<=sa&&Math.max(q.a,q.b)>=sa&&q.c>=g.lo-1-0.1*(g.hi-g.lo)&&q.c<=g.hi+1+0.1*(g.hi-g.lo)).map(q=>q.c);
  // (lines out past an edge of the view and up to neither: a pair of them up to 20 mm apart not at an edge is a plate edge
  // on — ГПЭС В111 «5 - 5», its flanges not drawn by the plates at its middle, the width read 306 for 440 on a plate 150
  // down and one under the bottom flange; the tube on top of К26, its lines single, as it is)
  const lo=Math.min(...at),hi=Math.max(...at),edge=v=>Math.abs(v-g.lo)<=tol||Math.abs(v-g.hi)<=tol,out=(lo<g.lo-tol||hi>g.hi+tol)&&!edge(lo)&&!edge(hi);
  const c=out?at.filter(v=>edge(v)||!at.some(w=>Math.abs(w-v)>=0.5&&Math.abs(w-v)<=20*g.sc.n)):at;
  // (a section narrower than a third of the view: its web — the view's band)
  return c.length>=2&&Math.max(...c)-Math.min(...c)>=(g.hi-g.lo)/3?{w:(Math.max(...c)-Math.min(...c))/g.sc.n,mid:Math.round(((Math.max(...c)+Math.min(...c))/2-(g.lo+g.hi)/2)/g.sc.n)}:{w:(g.hi-g.lo)/g.sc.n,mid:0}};
 const widthAt=(f,sa)=>spanAt(f,sa).w;
 for(const t of texts){
  const m=CUT.exec(String(t.str||"").trim());if(!m||Math.abs(t.angle||0)>5)continue;
  const z=t.size||10,label=m[1],at=centre(t);
  const under=texts.filter(o=>o!==t&&/^для\s/iu.test(String(o.str).trim())&&o.y>t.y&&o.y-t.y<=2.5*z&&o.x+(o.width||0)>=t.x-z&&o.x<=t.x+(t.width||0)+z).map(o=>String(o.str)).join(" ");
  const named=[...new Set(((String(t.str)+" "+under).match(MARKS)||[]))].filter(k=>frames.some(f=>f.marks.includes(k)));
  // (its arrows: «4», «по 4» as large as the title or smaller to 0.6 of it — 053 КМД л.17.1: «1» 22 pt by the title «1 - 1» of
  // 31 pt, no cut of the sheet had a level —, each by a short thick stroke across a main view of its marks — level
  // or upright, across the member —; the way it looks: its arrow, a thin line along the member from out to the stroke)
  const re=new RegExp("^(?:по\\s*)?"+label+"$","u"),levels=[];
  for(const a of texts){if(a===t||!re.test(String(a.str||"").trim())||(a.size||0)>z*1.2||(a.size||0)<z*0.6)continue;const c=centre(a);
   // (the stroke off the box of the label by its size and a half at most: under «по 4», 27 pt under its line)
   // (level or upright within 4° — square to a view a little sloped, the strokes of В112 by its halves 1.7° up)
   const za=a.size||z,bx={x0:a.x,x1:a.x+(a.width||0),y0:a.y-za,y1:a.y},flat=q=>Math.abs(q.a.y-q.b.y)<=Math.max(1,0.07*q.l),mid=q=>({x:(q.a.x+q.b.x)/2,y:(q.a.y+q.b.y)/2});
   // (of the strokes in reach, the one whose arrow runs out to the label — its shaft from the stroke ending by the label,
   // within its size —, the nearer such end first, however near another stroke — ГПЭС В112 «4» under the main view
   // between the strokes of «4» and «7»; the lower «6» nearer the stroke of «7» by it than its own, «7» on the right
   // nearer that of «8»: the ribs of «6 - 6», «7 - 7» put 200 mm off)
   const off=q=>Math.hypot(Math.max(0,bx.x0-Math.max(q.a.x,q.b.x),Math.min(q.a.x,q.b.x)-bx.x1),Math.max(0,bx.y0-Math.max(q.a.y,q.b.y),Math.min(q.a.y,q.b.y)-bx.y1));
   const shaft=q=>{const m=mid(q),w={x:(q.b.x-q.a.x)/q.l,y:(q.b.y-q.a.y)/q.l};let best=Infinity;
    for(const s of near(m).map(i=>segs[i]))if(!thick(s)&&s.l>=10&&s.l<=80&&Math.abs((s.b.x-s.a.x)*w.x+(s.b.y-s.a.y)*w.y)/s.l<0.1)
     for(const [e,o] of [[s.a,s.b],[s.b,s.a]])if(Math.abs((e.x-m.x)*w.x+(e.y-m.y)*w.y)<=q.l/2+2&&Math.abs((e.x-m.x)*w.y-(e.y-m.y)*w.x)<=2.5&&(o.x-e.x)*(c.x-e.x)+(o.y-e.y)*(c.y-e.y)>0)best=Math.min(best,off({a:o,b:o}));
    return best<=za?best:null};
   const st=bold.filter(q=>(flat(q)||Math.abs(q.a.x-q.b.x)<=Math.max(1,0.07*q.l))&&q.l>=10&&q.l<=80&&off(q)<=1.5*za)
    .map(q=>({q,d:flat(q)?Math.abs(mid(q).y-c.y):Math.abs(mid(q).x-c.x),s:shaft(q)})).sort((p,q)=>(p.s===null)!==(q.s===null)?(p.s===null?1:-1):p.s!==null?p.s-q.s:p.d-q.d)[0]?.q;if(!st)continue;
   const {x,y}=mid(st),v={x:(st.b.x-st.a.x)/st.l,y:(st.b.y-st.a.y)/st.l};
   for(const f of mains){const g=f.g,sa=x*g.u.x+y*g.u.y,o=x*g.n.x+y*g.n.y,w=g.hi-g.lo;
    if(Math.abs(v.x*g.u.x+v.y*g.u.y)>0.1||named.length&&!f.marks.some(k=>named.includes(k))||sa<g.s0-300*g.sc.n||sa>g.s1+300*g.sc.n||Math.abs(o-(g.lo+g.hi)/2)>3*w)continue;
    const arrow=near({x,y}).map(i=>segs[i]).filter(q=>!thick(q)&&q.l>=10&&q.l<=80&&Math.abs((q.b.x-q.a.x)*g.u.x+(q.b.y-q.a.y)*g.u.y)/q.l>0.97).map(q=>{
     const on=p=>Math.abs((p.x-x)*g.u.x+(p.y-y)*g.u.y)<=2.5&&Math.abs((p.x-x)*v.x+(p.y-y)*v.y)<=st.l/2+2;
     return on(q.a)&&!on(q.b)?Math.sign((q.a.x-q.b.x)*g.u.x+(q.a.y-q.b.y)*g.u.y):on(q.b)&&!on(q.a)?Math.sign((q.b.x-q.a.x)*g.u.x+(q.b.y-q.a.y)*g.u.y):0}).find(s=>s);
    if(!levels.some(l=>l.f===f&&Math.abs(l.sa-sa)<=3))levels.push({f,sa,at:(g.bent?.leg?g.bent.kink_mm:0)+g.alongMm(sa),look:arrow||0})}}
  if(!levels.length)continue;
  // (looking on along the member where its arrows do not say: down an upright one, on from the start of a level one)
  const f=levels[0].f,marks=named.length?named:f.marks,look=Math.sign(levels.reduce((a,l)=>a+l.look,0))||1,up=Math.abs(f.g.u.y)>Math.abs(f.g.u.x);
  // (its scale: of its dimensions under the title, agreeing — two at least, the nearest such first: a cut is drawn to
  // its own scale, ГПЭС К68 «5 - 5» at 1:12 by its views at 1:10 —, else the view's; the section by each, the best)
  const win={x0:at.x-300,x1:at.x+350,y0:t.y,y1:t.y+350},inWin=(x,y)=>x>=win.x0&&x<=win.x1&&y>=win.y0&&y<=win.y1;
  const ks=dims.map(d=>({d,x:d.flat?(d.lo+d.hi)/2:d.line,y:d.flat?d.line:(d.lo+d.hi)/2})).filter(o=>o.d.v>=10&&inWin(o.x,o.y)).map(o=>({k:(o.d.hi-o.d.lo)/o.d.v,far:Math.hypot(o.x-at.x,o.y-at.y)})).sort((a,b)=>a.k-b.k);
  const groups=[];for(const o of ks){const g=groups[groups.length-1];if(g&&o.k-g[0].k<=g[0].k*0.04)g.push(o);else groups.push([o])}
  const scales=groups.filter(g=>g.length>=2).sort((a,b)=>Math.min(...a.map(o=>o.far))-Math.min(...b.map(o=>o.far))).map(g=>g[Math.floor(g.length/2)].k);
  if(!scales.some(v=>Math.abs(v-f.g.sc.n)<=v*0.02))scales.push(f.g.sc.n);
  // (the section: as wide as the view at its first level — the outer faces of the flanges of an I, its sides open; a box's
  // two sides —, as deep as a view of its side there, else from half to twice as wide)
  const side=frames.find(o=>o!==f&&o.ref===f),Wmm=widthAt(f,levels[0].sa),Hmm=side?widthAt(side,levels[0].sa):null;
  // (in the cut: p across the member as on the main view — along the sheet for an upright one —, q into it)
  const P=up?q=>q.x:q=>q.y,Q=up?q=>q.y:q=>q.x,runs={p:[],q:[]};
  for(const s of bold){const along=Math.abs(Q(s.a)-Q(s.b))<=0.4?"p":Math.abs(P(s.a)-P(s.b))<=0.4?"q":null;if(!along)continue;
   const [L,C]=along==="p"?[P,Q]:[Q,P],c=(C(s.a)+C(s.b))/2,lo=Math.min(L(s.a),L(s.b)),hi=Math.max(L(s.a),L(s.b));if(hi-lo<4)continue;
   const m=up?{x:along==="p"?(lo+hi)/2:c,y:along==="p"?c:(lo+hi)/2}:{x:along==="p"?c:(lo+hi)/2,y:along==="p"?(lo+hi)/2:c};if(!inWin(m.x,m.y))continue;
   const list=runs[along],r=list.find(r=>Math.abs(r.c-c)<=0.3&&lo<=r.hi+1&&hi>=r.lo-1);if(r){r.lo=Math.min(r.lo,lo);r.hi=Math.max(r.hi,hi)}else list.push({c,lo,hi})}
  const covers=(l,a,b)=>Math.min(l.hi,b)-Math.max(l.lo,a)>=0.9*(b-a);
  const rectAt=k=>{const W=Wmm*k,H=Hmm?Hmm*k:null;let rect=null;
   for(const free of H?[false,true]:[true]){
    // (two lines across as wide as the view, as far apart as the view of its side is wide — the flanges of an I seen on
    // their faces —; or two lines into it as long as that, as far apart as the view is wide — its flanges edge on)
    for(const [along,len,gap] of [["p",W,free?null:H],["q",free?null:H,W]])for(const a of runs[along]){const l=a.hi-a.lo;if(len?Math.abs(l-len)>len*0.07:l<0.5*W||l>2*W)continue;
     for(const b of runs[along]){if(b===a||!covers(b,a.lo,a.hi)||!len&&Math.abs(b.hi-b.lo-l)>l*0.07)continue;const c0=Math.min(a.c,b.c),c1=Math.max(a.c,b.c),h=c1-c0;
      if(gap?Math.abs(h-gap)>gap*0.1:h<0.5*W||h>2*W)continue;
      const [p0,p1,q0,q1]=along==="p"?[a.lo,a.hi,c0,c1]:[c0,c1,a.lo,a.hi],x0=up?p0:q0,x1=up?p1:q1,y0=up?q0:p0,y1=up?q1:p1;
      // (the nearest under the title as deep as the other view — or, not known, as wide —; of two such round one section,
      // the inner lines of a flange, the larger)
      // (the one that fits better, of two fitting alike the larger: not a plate 25 past the flanges round them, ГПЭС В112
      // «4 - 4» «5» 490 on 440, nor its edge with the inner face of a flange)
      const dv=Math.abs(h/(gap||W)-1),d=dv+Math.hypot((x0+x1)/2-at.x,y0-at.y)/(10*W),ov=(a0,a1,b0,b1)=>Math.min(a1,b1)-Math.max(a0,b0)>=0.75*Math.min(a1-a0,b1-b0);
      const same=rect&&(Math.abs(rect.x0-x0)<=1.5&&Math.abs(rect.x1-x1)<=1.5&&ov(rect.y0,rect.y1,y0,y1)||Math.abs(rect.y0-y0)<=1.5&&Math.abs(rect.y1-y1)<=1.5&&ov(rect.x0,rect.x1,x0,x1));
      if(!rect||(same?dv<rect.dv-0.005||Math.abs(dv-rect.dv)<=0.005&&(x1-x0)*(y1-y0)>(rect.x1-rect.x0)*(rect.y1-rect.y0):d<rect.d-0.05))rect={x0,x1,y0,y1,d,dv}}}
    if(rect)break}
   return rect};
  let rect=null,k=null;for(const v of scales){const r=rectAt(v);if(r&&(!rect||r.d<rect.d-0.05)){rect=r;k=v}}
  // (no section drawn in thick lines: the cut a plan of a plate on the member's end — 053 КМД л.17.1 «6 - 6 для П3-2», the
  // cap «12» 620×640 over the column, the column dashed under it —: the thick rectangle under the title as wide as the view
  // or wider, to three times, as deep as its side or deeper, the nearest; the section in its middle, the plate its part)
  if(!rect)for(const v of scales){const W=Wmm*v,H=(Hmm||Wmm)*v,X=up?q=>q.x:q=>q.y;let best=null;
   for(const a of runs.p)for(const b of runs.p){if(b.c<=a.c||Math.abs(a.lo-b.lo)>2||Math.abs(a.hi-b.hi)>2)continue;const w=a.hi-a.lo,h=b.c-a.c;
    if(w<0.95*W||w>3*W||h<0.95*H||h>3*H)continue;
    if(![a.lo,a.hi].every(e=>runs.q.some(q=>Math.abs(q.c-e)<=1.5&&q.lo<=a.c+2&&q.hi>=b.c-2)))continue;
    const [x0,x1,y0,y1]=up?[a.lo,a.hi,a.c,b.c]:[a.c,b.c,a.lo,a.hi],d=Math.hypot((x0+x1)/2-at.x,y0-at.y);
    if(!best||d<best.d)best={x0,x1,y0,y1,d}}
   if(best){const cx=(best.x0+best.x1)/2,cy=(best.y0+best.y1)/2,[hx,hy]=up?[W/2,H/2]:[H/2,W/2];rect={x0:cx-hx,x1:cx+hx,y0:cy-hy,y1:cy+hy,d:best.d,dv:0,plate:best};k=v;break}}
  if(!rect)continue;
  // (the section's middle off the member's axis: across as the main view, into it as the view of its side — + left there,
  // its arrow on the right of the main one)
  // (one cut drawn for the views of several marks, its arrows on each — ГПЭС В5, В7, В8 «2 - 2» at their ends —: each
  // mark at the levels on its own view, looking as its own arrows do)
  const views=[...new Set(levels.map(l=>l.f))].map(fr=>{const ls=levels.filter(l=>l.f===fr);return{f:fr,levels:ls,marks:named.length?named.filter(k=>fr.marks.includes(k)):fr.marks,look:Math.sign(ls.reduce((a,l)=>a+l.look,0))||1}});
  cuts.push({title:String(t.str).trim()+(under?" "+under.trim():""),marks,levels,k,rect,f,look,up,off0:spanAt(f,levels[0].sa).mid,depth0:side?-spanAt(side,levels[0].sa).mid:0,views})
 }
 if(!cuts.length)return;
 // Each balloon's leader end in a cut (by its section — its own outline round it, as far again as the section is wide).
 for(const b of balloons)for(const E0 of leadersOf(b,segs,thick,near,true))for(const E of E0.alt?[E0,E0.alt]:[E0]){
  const c=cuts.map(c=>{const r=c.rect,w=r.x1-r.x0,h=r.y1-r.y0;return{c,out:Math.max(0,r.x0-E.x,E.x-r.x1,r.y0-E.y,E.y-r.y1),lim:Math.max(w,h)}}).filter(o=>o.out<=2*o.lim).sort((p,q)=>p.out-q.out)[0]?.c;
  if(!c)continue;const r=c.rect,g={u:{x:1,y:0},n:{x:0,y:1},s0:r.x0,s1:r.x1,lo:r.y0,hi:r.y1,sc:{n:c.k}};
  if(!c.frame)c.frame={g,reach:2*Math.max(r.x1-r.x0,r.y1-r.y0)+10,P:bold.map(q=>({a:q.a.x,b:q.b.x,c:q.a.y,d:q.b.y,l:q.l}))};
  // (a part of the cut is on its section or in it: a leader from another view by it is not)
  // (a leader ended on the shelf of a note by the part — «19x40 4 ов. отв.» under «2 - 2» of 053 КМД л.29, the plate «2»
  // below the section —, in no outline: the outline beside the section nearest it)
  let box=regionAt(E,c.frame);
  if(!box||box.a0===null||box.a1===null){const cx=(r.x0+r.x1)/2,cy=(r.y0+r.y1)/2,dd=q=>Math.hypot(Math.max(0,q.a0-E.x,E.x-q.a1),Math.max(0,q.c0-E.y,E.y-q.c1));
   box=[{x:cx,y:r.y1+2},{x:cx,y:r.y0-2},{x:r.x0-2,y:cy},{x:r.x1+2,y:cy}].map(p=>regionAt(p,c.frame)).filter(q=>q&&q.hull&&q.a0!==null&&q.a1!==null&&
    Math.min(Math.abs(q.c0-r.y1),Math.abs(q.c1-r.y0),Math.abs(q.a0-r.x1),Math.abs(q.a1-r.x0))<=2&&(q.a1-q.a0)*(q.c1-q.c0)<=9*(r.x1-r.x0)*(r.y1-r.y0)&&dd(q)<=Math.max(r.x1-r.x0,r.y1-r.y0))
    .sort((p,q)=>dd(p)-dd(q))[0]||box}
    // (touching the section, or off it by a plate on its face — 053 КМД л.17.1 «2 - 2», the console «5» on the plate on the
    // flange, 5 px off the I —: to 30 mm)
    {const tol=Math.max(2,30*c.k);if(!box||box.a0===null||box.a1===null||box.a1<r.x0-tol||box.a0>r.x1+tol||box.c1<r.y0-tol||box.c0>r.y1+tol)continue}
  // (across: + left as on an upright main view looking down it — mirrored looking up —, + down as on a level one; into
  // it: + up the sheet looking down an upright one, + toward the start looking on along a level one — its viewer on the
  // left —, mirrored looking back)
  const cx=(r.x0+r.x1)/2,cy=(r.y0+r.y1)/2,mm=v=>Math.round(v/c.k),lin=(lo,hi,sg,o,z)=>(sg>0?[lo-o,hi-o]:[o-hi,o-lo]).map(v=>mm(v)+z);
  // (its outline cut to a shape — ГПЭС В112 «5» at the ridge, its corners off on the side out past the flange —: the
  // outline [across, into it] as the box)
  const pt=(v,sg,o,z)=>(sg>0?mm(v-o):mm(o-v))+z,hull=box.hull&&box.hull.length>4&&box.hull.length<=24?box.hull:null,at=([a,o])=>c.up?[pt(a,-c.look,cx,c.off0),pt(o,-1,cy,c.depth0)]:[pt(o,1,cy,c.off0),pt(a,-c.look,cx,c.depth0)];
  // (and its holes: the signs within that outline — the two Ø23 of «5» by the gusset «10» for the braces —: [across, into
  // it, Ø by «Все отверстия Ø23»])
  if(hull&&!signs)signs=holeSymbols(segs,texts);const holes=hull?signs.filter(h=>insidePoly([h.x,h.y],hull)):[];
  (c.parts=c.parts||[]).push({pos:b.pos,side:b.side,off:c.up?lin(box.a0,box.a1,-c.look,cx,c.off0):lin(box.c0,box.c1,1,cy,c.off0),depth:c.up?lin(box.c0,box.c1,-1,cy,c.depth0):lin(box.a0,box.a1,-c.look,cx,c.depth0),
   ...(hull?{poly:hull.map(at)}:{}),...(holes.length?{holes:holes.map(h=>[...at([h.x,h.y]),allMm])}:{})});
  break
 }
 // (each cut as used on each view its arrows are on: its parts as drawn, its levels, marks and look of that view)
 const uses=cuts.flatMap(c=>c.views.map(u=>({...c,f:u.f,levels:u.levels,marks:u.marks,look:u.look})));
 const overlap=(p,q)=>p&&q&&p[0]!==null&&p[1]!==null&&q[0]!==null&&q[1]!==null?Math.min(Math.max(...p),Math.max(...q))-Math.max(Math.min(...p),Math.min(...q)):-Infinity;
 const med=a=>a.slice().sort((x,y)=>x-y)[Math.floor(a.length/2)];
 for(const mark of new Set(uses.flatMap(c=>c.parts?.length?c.marks:[]))){
  const rows=byMark.get(mark)||[];if(!byMark.has(mark))byMark.set(mark,rows);
  const mine=uses.filter(c=>c.parts?.length&&c.marks.includes(mark)),made=[],used=new Set(),shift=[];
  // (and under no other level of the mark's cuts nearer: the bracket under «3 - 3» is not one under «4 - 4» over it)
  // (under: on the way the cut looks — down an upright member; its near end the one toward the level)
  const all=uses.filter(o=>o.marks.includes(mark)).flatMap(o=>o.levels.map(l=>({at:l.at,s:o.look}))),next=(a,s)=>all.filter(l=>l.s===s&&s*(l.at-a)<=150).sort((x,y)=>s*(y.at-x.at))[0]?.at;
  const end=(r,s)=>s>0?r.at_mm[0]:r.at_mm[1];
  // (the row of the position under the level: on the main view across as the cut; on a view of its side the near side,
  // else the one there)
  const rowOf=(p,lv,s)=>{const list=rows.filter(r=>!used.has(r)&&!r.cut&&String(r.pos)===p.pos&&r.at_mm[0]!==null&&r.at_mm[1]!==null&&s*(end(r,s)-lv.at)>=-150&&s*(end(r,s)-lv.at)<=700&&next(end(r,s),s)===lv.at&&
    (!r.main||overlap(r.off_mm,p.off)>0)).sort((a,b)=>Math.abs(end(a,s)-lv.at)-Math.abs(end(b,s)-lv.at));
   return list.find(r=>r.main||overlap(r.off_mm,p.depth)>0||overlap(r.off_mm,p.depth.map(v=>-v))>0)||list.find(r=>!r.main)};
  for(const c of mine)for(const lv of c.levels)for(const p of c.parts){const r=rowOf(p,lv,c.look);if(!r)continue;used.add(r);shift.push({c,pos:p.pos,d0:r.at_mm[0]-lv.at,d1:r.at_mm[1]-lv.at});made.push({c,p,lv,at:r.at_mm})}
  // (a part no view draws there: as far under the level as the position is under the others, as long — of this cut, else
  // any)
  for(const c of mine)for(const lv of c.levels)for(const p of c.parts){if(made.some(x=>x.p===p&&x.lv===lv))continue;
   const s=[shift.filter(x=>x.c===c&&x.pos===p.pos),shift.filter(x=>x.pos===p.pos)].find(l=>l.length);
   if(s){made.push({c,p,lv,at:[lv.at+med(s.map(x=>x.d0)),lv.at+med(s.map(x=>x.d1))]});continue}
   // (a plate the cut shows out from the section where a view of the side draws a part of another position under the
   // level, as far out — the table «2» −300×14 of 053 КМД л.29 «2 - 2» on the rib «3» of «Вид А» 200 under +15,600 —: on
   // that part's near end, its thickness toward the level — `on_top`, fitCuts)
   {const sg=c.look,o=rows.filter(r=>!r.cut&&!r.main&&String(r.pos)!==p.pos&&r.at_mm[0]!==null&&r.at_mm[1]!==null&&r.off_mm[0]!==null&&r.off_mm[1]!==null&&
     sg*(end(r,sg)-lv.at)>=0&&sg*(end(r,sg)-lv.at)<=700&&[p.depth,p.depth.map(v=>-v)].some(d=>overlap(r.off_mm,d)>=0.5*Math.min(Math.abs(r.off_mm[1]-r.off_mm[0]),Math.abs(d[1]-d[0]))))
     .sort((a,b)=>sg*(end(a,sg)-end(b,sg)))[0];
    if(o){const a=end(o,sg);made.push({c,p,lv,at:[a,a],onTop:sg,under:{pos:String(o.pos),at:o.at_mm.slice()}});continue}}
   // (of a position no view balloons there: where the main view draws it edge on — the nearest line across it past the
   // level as wide as the part, ГПЭС К26 «12» under the tube at its joint, К68 «15» at the top —; else at the level)
   const g=c.f.g,mid=(g.lo+g.hi)/2,c0=mid+Math.min(...p.off)*g.sc.n,c1=mid+Math.max(...p.off)*g.sc.n,tol=0.1*(c1-c0)+1;
   // (a view a little sloped: a line plumb on the sheet across it too, where it crosses the part's middle — ГПЭС В112 «5»
   // at the ridge between the halves)
   const sl=Math.min(Math.abs(g.u.x),Math.abs(g.u.y)),cm=(c0+c1)/2,ax=q=>Math.abs(q.c-q.d)>0.4?q.a+(q.b-q.a)*(cm-q.c)/(q.d-q.c):(q.a+q.b)/2;
   // (or, the first thing seen past the level, its pieces at one place across it, 25 mm apart at most — a rib split by a
   // gusset through it, ГПЭС В112 «8», «9» over and under the gusset «10»: «7» behind them in «7 - 7» was put at the rib
   // of «6 - 6», 200 mm off; not pieces farther on — the end of В156 in «4 - 4», 750 mm past the stub under the stroke)
   const cand=c.f.P.filter(q=>Math.abs(q.a-q.b)<=0.4+(sl<=0.1?Math.abs(q.c-q.d)*sl*1.1:0)&&Math.min(q.c,q.d)<=c1&&Math.max(q.c,q.d)>=c0&&c.look*(ax(q)-lv.sa)>=-1&&c.look*(ax(q)-lv.sa)<=1500*g.sc.n)
    .sort((x,y)=>c.look*(ax(x)-ax(y)));
   const covers=q=>{const at=ax(q),ps=cand.filter(o=>Math.abs(ax(o)-at)<=0.6).map(o=>[Math.min(o.c,o.d),Math.max(o.c,o.d)]).sort((x,y)=>x[0]-y[0]);let e=c0+tol;
    if(ps[0][0]>e)return false;for(const [lo,hi] of ps){if(lo>e+25*g.sc.n)return false;e=Math.max(e,hi)}return e>=c1-tol};
   const edge=cand[0]&&covers(cand[0])?cand[0]:cand.find(q=>Math.min(q.c,q.d)<=c0+tol&&Math.max(q.c,q.d)>=c1-tol);
   const k0=g.bent?.leg?g.bent.kink_mm:0,a=edge?k0+g.alongMm(ax(edge)):Math.max(k0,Math.min(k0+g.length,lv.at));made.push({c,p,lv,at:[a,a]})}
  // (one part of a cut seen at levels a few mm apart — the two arrows of «4 - 4» of В112 each side of its ridge, on
  // both halves —: one, at their middle)
  {const same=(x,y)=>x.c.title===y.c.title&&x.p===y.p&&Math.abs(x.at[0]-y.at[0])<=60&&Math.abs(x.at[1]-y.at[1])<=60,gone=new Set();
   for(const x of made){if(gone.has(x))continue;const g=made.filter(y=>y!==x&&!gone.has(y)&&same(x,y));if(!g.length)continue;
    const all=[x,...g];x.at=[0,1].map(i=>Math.round(all.reduce((a,y)=>a+y.at[i],0)/all.length));for(const y of g)gone.add(y)}
   for(const y of gone)made.splice(made.indexOf(y),1)}
  for(const r of used)rows.splice(rows.indexOf(r),1);
  for(const x of made){const f=x.c.f;rows.push(tag({pos:x.p.pos,...(x.p.side?{side:x.p.side}:{}),view:f.view.title,main:true,...(f.face?{face:f.face}:{}),dir:f.view.dir,of_mm:f.g.bent?f.g.bent.all_mm:f.g.length,...(f.g.bent?{kink_mm:f.g.bent.kink_mm,leg:f.g.bent.leg}:{}),
   at_mm:x.at,...(x.onTop?{on_top:x.onTop,on_top_of:x.under}:{}),off_mm:x.p.off,depth_mm:x.p.depth,...(x.p.poly?{cut_poly:x.p.poly}:{}),...(x.p.holes?{cut_holes:x.p.holes}:{}),cut:x.c.title},f.g,f))}
  // (a part of the main view the section of a cut is — the tube on top —: as deep as there; one beside a part so placed,
  // half of it within that one both ways — a rib under the angle —: in the middle of its depth)
  for(const r of rows){if(r.cut||!r.main||r.depth_mm||r.at_mm[0]===null||r.at_mm[1]===null||r.off_mm[0]===null||r.off_mm[1]===null)continue;
   const c=mine.find(c=>c.levels.some(l=>l.at>=Math.min(...r.at_mm)&&l.at<=Math.max(...r.at_mm))&&Math.abs(Math.abs(r.off_mm[1]-r.off_mm[0])-(c.rect.x1-c.rect.x0)/c.k)<=0.1*(c.rect.x1-c.rect.x0)/c.k);
   if(c&&c.depth0){const h=(c.rect.y1-c.rect.y0)/c.k/2;r.depth_mm=[Math.round(c.depth0-h),Math.round(c.depth0+h)];continue}
   const o=rows.find(q=>q.cut&&overlap(q.off_mm,r.off_mm)>=0.5*Math.abs(r.off_mm[1]-r.off_mm[0])&&overlap(q.at_mm,r.at_mm)>=0.5*Math.abs(r.at_mm[1]-r.at_mm[0]));
   if(o){const d=Math.round((o.depth_mm[0]+o.depth_mm[1])/2);r.depth_mm=[d,d]}}
 }
}
// The parts a cut along a level member shows — a plan through its web, its strokes along the member past its ends, its
// arrows down (ГПЭС В112 «2 - 2» 150 under the top of the ridge beam: the gussets «10т», «10н» −360×10 440 for the braces,
// each side of the ridge between the rib «7» and the flange «5», out 360 from the web, two holes each; the engineer,
// 31.10.2026, about В111 and В112) — drawn under its title by the web cut only, the flanges not drawn (no view of its own,
// unlike «1 - 1», «3 - 3» on the flanges): the web two long lines along each half as its main view, as close as a web is
// thick, the nearest under the title. A balloon whose leader ends by it (no view took it): the outline round the end —
// along as on the main view (the plan drawn in line with it along), across from the web (+ down, as on «1 - 1»); its
// level (`level_mm`, its top and bottom off the axis + down, as across the main view): its two lines edge on there over
// its length as close as a plate is thick nearest the strokes, else the strokes'. Its holes — the signs of holes within
// its outline (`holes_mm` [along, across, Ø — «Все отверстия Ø23», else none]): no view of the member has them.
function planParts({texts,segments,segs,thick,near,bold,balloons,frames,byMark,tag,taken,ends,allMm=null,cutLevels=new Map()}){
 const mains=frames.filter(f=>f.g.who.main&&Math.abs(f.g.u.x)>0.99);if(!mains.length)return;let signs=null;
 const cAt=(q,s)=>Math.abs(q.b-q.a)<1e-6?(q.c+q.d)/2:q.c+(q.d-q.c)*(s-q.a)/(q.b-q.a);
 const inside=insidePoly;
 for(const t of texts){
  const m=CUT.exec(String(t.str||"").trim());if(!m||Math.abs(t.angle||0)>5)continue;
  const title=String(t.str).trim(),z=t.size||10,re=new RegExp("^(?:по\\s*)?"+m[1]+"$","u");
  // (its strokes: by its labels as large as the title, along a main view, wholly past an end of it — 800 mm at most —,
  // within its height or as far off it as half of it — «1 - 1» of В112 over its top —; of the strokes by a label the one
  // whose arrow runs out to it, ending within its size, the nearest else — «3» of В112 under the stroke of «2»; the level
  // off its axis, mm + down; the way it looks — its arrow, a thin line across from out to the stroke: + down the sheet)
  const levels=[];
  for(const a of texts){if(a===t||!re.test(String(a.str||"").trim())||Math.abs((a.size||0)-z)>z*0.2)continue;
   const za=a.size||z,bx={x0:a.x,x1:a.x+(a.width||0),y0:a.y-za,y1:a.y},off=(p,q)=>Math.hypot(Math.max(0,bx.x0-Math.max(p.x,q.x),Math.min(p.x,q.x)-bx.x1),Math.max(0,bx.y0-Math.max(p.y,q.y),Math.min(p.y,q.y)-bx.y1));
   const cand=[];
   for(const q of bold){if(q.l<10||q.l>80||off(q.a,q.b)>1.5*za)continue;
    const v={x:(q.b.x-q.a.x)/q.l,y:(q.b.y-q.a.y)/q.l},x=(q.a.x+q.b.x)/2,y=(q.a.y+q.b.y)/2;
    for(const f of mains){const g=f.g,sa=x*g.u.x+y*g.u.y,o=x*g.n.x+y*g.n.y,past=sa<g.s0?g.s0-sa:sa-g.s1,w=g.hi-g.lo;
     if(Math.abs(v.x*g.u.x+v.y*g.u.y)<0.99||o<g.lo-w/2||o>g.hi+w/2||past<q.l/2||past>800*g.sc.n)continue;
     const on=p=>Math.abs((p.x-x)*g.n.x+(p.y-y)*g.n.y)<=2.5&&Math.abs((p.x-x)*g.u.x+(p.y-y)*g.u.y)<=q.l/2+2;
     let look=0,shaft=null;
     for(const s of near({x,y}).map(i=>segs[i]))if(!thick(s)&&s.l>=10&&s.l<=80&&Math.abs((s.b.x-s.a.x)*g.n.x+(s.b.y-s.a.y)*g.n.y)/s.l>0.97)
      for(const [e,r] of [[s.a,s.b],[s.b,s.a]])if(on(e)&&!on(r)){if(!look)look=Math.sign((e.x-r.x)*g.n.x+(e.y-r.y)*g.n.y);const d=off(r,r);if(d<=za&&(shaft===null||d<shaft))shaft=d}
     cand.push({f,q,mm:(o-(g.lo+g.hi)/2)/g.sc.n,look,shaft,d:off(q.a,q.b)})}}
   const best=cand.sort((p,q)=>(p.shaft===null)!==(q.shaft===null)?(p.shaft===null?1:-1):p.shaft!==null?p.shaft-q.shaft:p.d-q.d)[0];
   for(const c of cand)if(best&&c.q===best.q)levels.push({f:c.f,mm:c.mm,look:c.look})}
  if(!levels.length)continue;
  const lv=levels.reduce((s,l)=>s+l.mm,0)/levels.length,marks=new Set(levels.flatMap(l=>l.f.marks));
  // (a plan with a view of its own — «1 - 1», «3 - 3» of В112 on its flanges —: its level and the way it looks kept for its
  // holes, the flange it shows; its parts its frame's)
  if(frames.some(f=>!f.g.who.main&&String(f.view.title||"").trim()===title)){
   cutLevels.set(title,{level_mm:Math.round(lv),look:Math.sign(levels.reduce((s,l)=>s+l.look,0))||0});continue}
  // (the title over the member; the web under it on each main view of its marks — not on a view of its own)
  const mine=mains.filter(f=>f.marks.some(k=>marks.has(k)));
  if(!mine.some(({g})=>{const s=t.x*g.u.x+t.y*g.u.y;return s>=g.s0-0.1*(g.s1-g.s0)&&s<=g.s1+0.1*(g.s1-g.s0)}))continue;
  const webs=[];
  for(const f of mine){const g=f.g,L=g.s1-g.s0,ot=t.x*g.n.x+t.y*g.n.y,lim=1000*g.sc.n;
   const own=frames.filter(o=>o!==f&&Math.abs(o.g.u.x*g.u.y-o.g.u.y*g.u.x)<0.003).map(o=>o.g),inOwn=c=>own.some(h=>c>=h.lo-1&&c<=h.hi+1);
   // (drawn apart, a little turned off the main view: 0.1° — ГПЭС В112 «2 - 2», 1.1 pt over a half)
   const lines=f.P.filter(q=>Math.abs(q.c-q.d)<=Math.max(0.4,0.002*Math.abs(q.a-q.b))&&Math.min(Math.max(q.a,q.b),g.s1)-Math.max(Math.min(q.a,q.b),g.s0)>=0.4*L).map(q=>({q,c:(q.c+q.d)/2,a0:Math.min(q.a,q.b),a1:Math.max(q.a,q.b)}))
    .filter(q=>q.c>ot&&q.c-ot<=lim&&!inOwn(q.c)&&(q.c<g.lo-1||q.c>g.hi+1));
   let best=null;
   for(const p of lines)for(const q of lines){const d=q.c-p.c;if(d<0.5||d>25*g.sc.n||Math.min(p.a1,q.a1)-Math.max(p.a0,q.a0)<0.8*Math.min(p.a1-p.a0,q.a1-q.a0))continue;
    if(!best||p.c<best.lo)best={lo:p.c,hi:q.c,p:p.q,q:q.q}}
   if(best)webs.push({f,ow:(best.lo+best.hi)/2,pair:[best.p,best.q]})}
  if(!webs.length)continue;
  for(const b of balloons)for(const E of ends.get(b)||[]){if(taken.has(E))continue;
   let pick=null;
   for(const w of webs){const g=w.f.g,s=E.x*g.u.x+E.y*g.u.y,o=E.x*g.n.x+E.y*g.n.y,far=400*g.sc.n,out=Math.max(0,g.s0-s,s-g.s1);
    if(out>far||Math.abs(o-w.ow)>Math.max(g.hi-g.lo,far))continue;if(!pick||out<pick.out)pick={w,out}}
   if(!pick)continue;
   const {f,ow:o0,pair}=pick.w,g=f.g,k=g.sc.n,half=(g.hi-g.lo)/2;
   pick.w.fr=pick.w.fr||{g:{...g,lo:o0-half,hi:o0+half},P:f.P};
   const box=regionAt(E,pick.w.fr);if(!box||[box.a0,box.a1,box.c0,box.c1].some(v=>v===null))continue;
   // (across from the web, along from the axis of the main view, both where the part is: the lines a little turned off
   // the view's way — ГПЭС В112 its first half, its flanges 1.2 pt over its length: the level read 5 mm high)
   const a0=Math.min(box.a0,box.a1),a1=Math.max(box.a0,box.a1),sm=(a0+a1)/2,ow=(cAt(pair[0],sm)+cAt(pair[1],sm))/2,mm=c=>Math.round((c-ow)/k);
   const rim=f.P.filter(q=>Math.abs(q.a-q.b)>=0.5*(g.s1-g.s0)&&Math.min(q.a,q.b)<=sm&&Math.max(q.a,q.b)>=sm).map(q=>cAt(q,sm)),top=rim.filter(c=>Math.abs(c-g.lo)<=2),bot=rim.filter(c=>Math.abs(c-g.hi)<=2);
   const axis=top.length&&bot.length?(Math.min(...top)+Math.max(...bot))/2:(g.lo+g.hi)/2;
   // (its level: the pair of lines along it on the main view over its length, as close as a plate is thick, nearest the
   // strokes' level — within 60 mm)
   const lc=axis+lv*k,at=f.P.filter(q=>Math.abs(q.c-q.d)<=0.4&&Math.min(Math.max(q.a,q.b),a1)-Math.max(Math.min(q.a,q.b),a0)>=0.6*(a1-a0)&&Math.abs(q.a-q.b)<=1.5*(a1-a0)+2&&
    cAt(q,sm)>g.lo+1&&cAt(q,sm)<g.hi-1).map(q=>cAt(q,sm));
   let lev=null;for(const p of at)for(const q of at){const d=q-p;if(d<0.5||d>25*k)continue;const dd=Math.abs((p+q)/2-lc);if(dd<=60*k&&(!lev||dd<lev.d))lev={lo:p,hi:q,d:dd}}
   const level=lev?[lev.lo,lev.hi].map(c=>Math.round((c-axis)/k)):[Math.round(lv),Math.round(lv)];
   const k0=g.bent?.leg?g.bent.kink_mm:0,along=p=>k0+(p<g.s0?g.alongMm(g.s0)-Math.round((g.s0-p)/k):p>g.s1?g.alongMm(g.s1)+Math.round((p-g.s1)/k):g.alongMm(p));
   const hull=box.hull&&box.hull.length>4&&box.hull.length<=24?box.hull:null,out=box.hull&&box.hull.length>=3?box.hull:[[a0,box.c0],[a1,box.c0],[a1,box.c1],[a0,box.c1]];
   const holes=(signs=signs||holeSymbols(segments,texts)).map(h=>[h.x*g.u.x+h.y*g.u.y,h.x*g.n.x+h.y*g.n.y]).filter(p=>inside(p,out));
   for(const mark of f.marks){if(!marks.has(mark))continue;if(!byMark.has(mark))byMark.set(mark,[]);
    byMark.get(mark).push(tag({pos:b.pos,...(b.side?{side:b.side}:{}),view:title,face:"flange",dir:f.view.dir,of_mm:g.bent?g.bent.all_mm:g.length,
     ...(g.bent?{kink_mm:g.bent.kink_mm,leg:g.bent.leg}:Math.abs(g.u.y)>=0.008?{rise:g.u.y<0?1:-1}:{}),
     at_mm:[along(a0),along(a1)],off_mm:[mm(box.c0),mm(box.c1)],end_mm:[along(box.s),mm(box.o)],level_mm:level,
     ...(hull?{poly:hull.map(([a,c])=>[along(a),mm(c)])}:{}),...(holes.length?{holes_mm:holes.map(([a,c])=>[Math.round(along(a)),mm(c),allMm])}:{})},g,f))}
   taken.add(E)}
 }
}
// The ends of the members cut aslant on their main views drawn along the sheet (a tube cut over its seat — ГПЭС К14,
// К16: from its top 100 mm in down to 20 mm over its bottom at the end, «100», «120»; the cap welded in 110 from the
// end, «110»): [{mark, view, rows:[{end, from, run_mm, drop_mm, drop, cap_mm}]}] — end 0 at the start of the view (its
// left), from the edge it is cut from (top, bottom), run along it, drop across from it — drop_mm by the dimension of its
// span, drop the part of the width drawn (a view drawn to another scale across); cap_mm — the dimension from the end a
// little past the cut (up to 60 mm): a plate across inside.
function sheetBevels(geo={},{seeded=null}={}){
 if(!seeded||!seeded.members)return[];
 const segs=dedupe(geo.segments||[]),thick=thickOf(segs);if(!thick)return[];
 const bold=segs.filter(thick),dims=dimensionsOf(geo.texts||[],geo.segments||[]),out=[];
 for(const {g,view} of seeded.members){
  if(!g.who?.main||!(g.length>0)||Math.abs(g.u.x)<0.99)continue;
  const proj=projector(g),w=g.hi-g.lo,L=g.s1-g.s0,rows=[];
  for(const q of bold){const p=proj(q);
   if(Math.abs(p.a-p.b)<1||Math.abs(p.c-p.d)<w*0.3||Math.min(p.c,p.d)<g.lo-1.5||Math.max(p.c,p.d)>g.hi+1.5)continue;
   for(const end of [0,1]){
    const e=end?g.s1:g.s0,[near,far]=Math.abs(p.a-e)<=Math.abs(p.b-e)?[[p.a,p.c],[p.b,p.d]]:[[p.b,p.d],[p.a,p.c]];
    if(Math.abs(near[0]-e)>1.5||Math.abs(far[0]-e)>0.3*L||rows.some(r=>r.end===end))continue;
    const from=Math.abs(far[1]-g.lo)<=1.5?"top":Math.abs(far[1]-g.hi)<=1.5?"bottom":null;if(!from)continue;
    // (its run by the dimension from its end when there is one: the chains from the start of a view drawn for two marks
    // of two lengths do not reach the other end's — ГПЭС «К151, К154» л. 81, «120» at the right end read 509)
    const xs=[far[0],e].map(v=>v*Math.sign(g.u.x)).sort((a,b)=>a-b);
    const by=dims.filter(d=>d.flat&&Math.abs(d.lo-xs[0])<=1.5&&Math.abs(d.hi-xs[1])<=1.5&&d.line>g.lo-150&&d.line<g.hi+150).sort((x,y)=>Math.min(Math.abs(x.line-g.lo),Math.abs(x.line-g.hi))-Math.min(Math.abs(y.line-g.lo),Math.abs(y.line-g.hi)))[0];
    const run=by?Math.round(by.v):Math.round(Math.abs(g.alongMm(far[0])-g.alongMm(e))),lo=Math.min(near[1],far[1]),hi=Math.max(near[1],far[1]);if(!(run>0))continue;
    const across=dims.filter(d=>!d.flat&&Math.abs(d.lo-lo)<=1.5&&Math.abs(d.hi-hi)<=1.5&&Math.abs(d.line-e)<=150).sort((x,y)=>Math.abs(x.line-e)-Math.abs(y.line-e))[0];
    const cap=dims.filter(d=>d.flat&&(end?Math.abs(d.hi-e)<=1.5:Math.abs(d.lo-e)<=1.5)&&d.v>run&&d.v<=run+60&&d.line>g.lo-150&&d.line<g.hi+150).sort((x,y)=>x.v-y.v)[0];
    rows.push({end,from,run_mm:run,drop_mm:across?across.v:null,drop:Math.round((hi-lo)/w*100)/100,...(cap?{cap_mm:cap.v}:{})})
   }
  }
  if(rows.length)for(const mark of g.who.named||g.who.view?.marks||view.marks||[])out.push({mark,view:view.title,rows:rows.sort((x,y)=>x.end-y.end)})
 }
 return out
}
// The outline a cut gives a part against the sizes of its row of the specification: one none of whose two sizes is any
// of the part's (a plate's width, thickness, length; an angle's legs, length — within a fifth, 15 mm at least) is a piece
// of it the lines inside cut off, not its place (ГПЭС К68 «1 - 1»: the base plate −500×40 of 900 closed 244 × 238 by the
// ribs round the leader's end) — its place across is left open.
// The same part drawn again along its view with no balloon of its own (053 КМД л.29 П42 «Вид А»: the bracket «3» −200×10
// balloned at +15,400, the same triangle and its plate «2» at +11,320, +13,900, +16,900, +18,400 — five by the
// specification —; the engineer 08.12.2026 «на схеме почти пустая колонна, хотя в чертже все показано»): the outline of
// a balloned part — its thick lines within its box — found again shifted along the view's axis, at the same place
// across, four in five of its lines there; a copy of its row there (`copy`), and of the rows of the other positions at
// its place along (within 300 mm — the plate «2» of a cut over the rib) the same way. Copies past the count of the
// specification go (fitCuts).
function copiesOf({drawnAt,byMark,tag,framed}){
 const made=[];
 for(const d of drawnAt){const {f,box,row}=d,g=f.g,tol=0.6,m=2.5;
  if(made.some(x=>x.src===row))continue;
  const T=f.P.filter(q=>Math.min(q.a,q.b)>=box.a0-m&&Math.max(q.a,q.b)<=box.a1+m&&Math.min(q.c,q.d)>=box.c0-m&&Math.max(q.c,q.d)<=box.c1+m&&Math.hypot(q.a-q.b,q.c-q.d)>=1);
  if(T.length<3)continue;
  const key=T.slice().sort((p,q)=>Math.hypot(q.a-q.b,q.c-q.d)-Math.hypot(p.a-p.b,p.c-p.d))[0],len=box.a1-box.a0;
  // (a line of it along the member's own line may be one with that line there: covered by a line on it. Mirrored along
  // too, s −1 — the bracket at +11,320 of 053 КМД л.29 «Вид А» by the foot of П42, its rib over the table)
  const hit=(t,D,sg)=>{const ta=sg*t.a+D,tb=sg*t.b+D;return f.P.some(p=>Math.abs(p.c-t.c)<=tol&&Math.abs(p.d-t.d)<=tol&&Math.abs(p.a-ta)<=tol&&Math.abs(p.b-tb)<=tol||
   Math.abs(p.d-t.c)<=tol&&Math.abs(p.c-t.d)<=tol&&Math.abs(p.b-ta)<=tol&&Math.abs(p.a-tb)<=tol||
   Math.abs(t.c-t.d)<=0.4&&Math.abs(p.c-p.d)<=0.4&&Math.abs(p.c-t.c)<=tol&&Math.min(p.a,p.b)<=Math.min(ta,tb)+tol&&Math.max(p.a,p.b)>=Math.max(ta,tb)-tol)};
  const shifts=[];
  for(const sg of [1,-1])for(const p of f.P)for(const [pa,pb,pc,pd] of [[p.a,p.b,p.c,p.d],[p.b,p.a,p.d,p.c]]){
   if(Math.abs(pc-key.c)>tol||Math.abs(pd-key.d)>tol)continue;const D=pa-sg*key.a;if(Math.abs(pb-sg*key.b-D)>tol)continue;
   const lo=sg>0?box.a0+D:D-box.a1,hi=sg>0?box.a1+D:D-box.a0;if(hi>box.a0-1&&lo<box.a1+1)continue;
   if(lo<g.s0-2||hi>g.s1+2||shifts.some(x=>x.sg===sg&&Math.abs(x.D-D)<=1))continue;
   if(T.filter(t=>hit(t,D,sg)).length>=0.8*T.length)shifts.push({sg,D})}
  if(!shifts.length)continue;
  // (to mm: a' = sg·a + C)
  const C=x=>x.sg>0?d.along(box.a0+x.D)-d.along(box.a0):d.along(0)+d.along(x.D);
  made.push({src:row,mark:null,shifts:shifts.map(x=>({sg:x.sg,C:C(x)}))});
  for(const [mark,rows] of byMark)if(rows.includes(row))made.at(-1).mark=mark}
 for(const x of made){const rows=byMark.get(x.mark);if(!rows)continue;const r0=x.src,a0=Math.min(...r0.at_mm),a1=Math.max(...r0.at_mm);
  const group=rows.filter(r=>!r.copy&&(r===r0||String(r.pos)!==String(r0.pos)&&Array.isArray(r.at_mm)&&r.at_mm[0]!==null&&r.at_mm[1]!==null&&
   Math.min(...r.at_mm)>=a0-300&&Math.max(...r.at_mm)<=a1+300));
  // (only what lies inside the repeated place — the member's own long row over it is not copied: 053 КМД л.19 П104 поз. 1
  // went four times 1 m apart; a copy onto a row of that position already there is not another)
  for(const {sg,C} of x.shifts)for(const r of group){const sh=v=>v===null||v===undefined?v:sg*v+C,two=v=>sg>0?v.map(sh):[sh(v[1]),sh(v[0])],t=framed.get(r);
   const c={...r,at_mm:two(r.at_mm),...(Array.isArray(r.end_mm)?{end_mm:[sh(r.end_mm[0]),r.end_mm[1]]}:{}),...(Array.isArray(r.poly)?{poly:r.poly.map(([a,o])=>[sh(a),o])}:{}),
    ...(r.on_top?{on_top:sg*r.on_top}:{}),...(r.on_top_of?{on_top_of:{...r.on_top_of,at:two(r.on_top_of.at)}}:{}),copy:true,...(sg<0?{mirror:true}:{})};
   if(c.at_mm.some(v=>!Number.isFinite(v))||rows.some(q=>String(q.pos)===String(c.pos)&&Array.isArray(q.at_mm)&&Math.abs(Math.min(...q.at_mm)-Math.min(...c.at_mm))<=20&&
    Math.abs(Math.max(...q.at_mm)-Math.max(...c.at_mm))<=20))continue;
   if(c.cut)c.cut=c.cut+" (повтор)";rows.push(t?tag(c,t.along,t.f):c)}}
}
function fitCuts(place,spec){
 // (a plate on top of another part: its thickness from there toward the level)
 for(const m of place){const sp=(spec||[]).find(s=>s.mark===m.mark);for(const r of m.rows){if(!r.on_top)continue;
  const p=sp?.parts?.find(p=>String(p.pos)===String(r.pos)),pl=/^[−–-]\s*(\d+(?:[,.]\d)?)\s*[хx×]\s*(\d+(?:[,.]\d)?)$/u.exec(p?.section||"");
  const t=pl?Math.min(Number(pl[1].replace(",",".")),Number(pl[2].replace(",","."))):0;
  // (the part under it as long as the spec has it, about its drawn middle — the rib «3» −200×10 drawn 189: its end 5 mm on;
  // an angle by its leg — «8» L125×10 drawn 111 under the cap plates «6» of П42, 3D drew it 125 and «6» 5 mm in it)
  let a=r.at_mm[0];const u=r.on_top_of,up=u&&sp?.parts?.find(q=>String(q.pos)===u.pos),ud=/^(?:[−–-]|L)\s*(\d+(?:[,.]\d)?)\s*[хx×]\s*(\d+(?:[,.]\d)?)$/u.exec(up?.section||"");
  if(ud&&u.at.every(Number.isFinite)){const lo=Math.min(...u.at),hi=Math.max(...u.at),dr=hi-lo,L=[ud[1],ud[2]].map(v=>Number(v.replace(",","."))).sort((x,y)=>Math.abs(x-dr)-Math.abs(y-dr))[0];
   if(Math.abs(L-dr)<=0.15*L){const mid=(lo+hi)/2;if(Math.abs(a-lo)<=1)a=mid-L/2;else if(Math.abs(a-hi)<=1)a=mid+L/2}}
  if(t>0){r.at_mm=r.on_top>0?[a-t,a]:[a,a+t]}}}
 // (two rows of a position at one place across the axis as wide as two plates side by side — the cover plates «5»
 // −180×8 of 053 КМД л.29 П42 at +13,630 each side of the web, one outline over both —: one each side)
 for(const m of place){const sp=(spec||[]).find(s=>s.mark===m.mark);for(let i=0;i<m.rows.length;i++){const r=m.rows[i];
  if(!Array.isArray(r.off_mm)||r.off_mm.some(v=>!Number.isFinite(v))||r.off_mm[0]*r.off_mm[1]>=0)continue;
  const o=m.rows.find((q,j)=>j>i&&String(q.pos)===String(r.pos)&&Array.isArray(q.off_mm)&&q.off_mm[0]===r.off_mm[0]&&q.off_mm[1]===r.off_mm[1]&&
   Array.isArray(q.at_mm)&&q.at_mm[0]===r.at_mm[0]&&q.at_mm[1]===r.at_mm[1]);if(!o)continue;
  const p=sp?.parts?.find(p=>String(p.pos)===String(r.pos)),pl=/^[−–-]\s*(\d+(?:[,.]\d)?)\s*[хx×]\s*(\d+(?:[,.]\d)?)$/u.exec(p?.section||"");if(!pl)continue;
  const b=Math.max(Number(pl[1].replace(",",".")),Number(pl[2].replace(",","."))),lo=Math.min(...r.off_mm),hi=Math.max(...r.off_mm),w=hi-lo;
  if(w<2*b||w>2*b+40)continue;r.off_mm=[lo,lo+b];o.off_mm=[hi-b,hi];r.pair_split=true;o.pair_split=true}}
 // (a position of two pieces drawn once on a view of the web, no other row of it — the angles «8» L125×10 of 053 КМД л.29
 // П42 under the cap plates «6», one each side of the web, both in its plane before —: by the web, the other mirrored through
 // it in 3D, `web_side`)
 for(const m of place){const sp=(spec||[]).find(s=>s.mark===m.mark);if(!sp?.parts)continue;
  for(const p of sp.parts){if(Number(p.count)!==2||p.mirror_count)continue;const all=m.rows.filter(r=>String(r.pos)===String(p.pos));
   if(all.length!==1)continue;const r=all[0];if(r.main||r.cut||r.face!=="web"||r.copy||!Array.isArray(r.at_mm)||r.at_mm.some(v=>!Number.isFinite(v)))continue;
   r.web_side=1}}
 // (the same row twice — one position read again in a cut, 053 КМД л.5-4 П33-1 «03» in 2-2 and 3-3 —: once)
 for(const m of place){const seen=new Set();m.rows=m.rows.filter(r=>{const k=[r.pos,r.cut||"",r.web_side||"",...(r.at_mm||[]),...(r.off_mm||[])].join("|");if(seen.has(k))return false;seen.add(k);return true})}
 // (copies past the count of the position: not)
 for(const m of place){const sp=(spec||[]).find(s=>s.mark===m.mark);if(!m.rows.some(r=>r.copy))continue;
  for(const pos of new Set(m.rows.filter(r=>r.copy).map(r=>String(r.pos)))){const p=sp?.parts?.find(p=>String(p.pos)===pos),n=Number(p?.count);
   const all=m.rows.filter(r=>String(r.pos)===pos),extra=all.length-(n>0?n:all.filter(r=>!r.copy).length);
   if(extra>0)for(const r of all.filter(r=>r.copy).slice(-extra))m.rows.splice(m.rows.indexOf(r),1)}}
 for(const m of place){const sp=(spec||[]).find(s=>s.mark===m.mark);if(!sp||!sp.parts)continue;
  for(const r of m.rows){if(!r.cut||!Array.isArray(r.depth_mm)||!Array.isArray(r.off_mm)||r.off_mm.some(v=>v===null)||r.depth_mm.some(v=>v===null))continue;
   const p=sp.parts.find(p=>String(p.pos)===String(r.pos));if(!p)continue;
   const pl=/^[−–-]\s*(\d+(?:[,.]\d)?)\s*[хx×]\s*(\d+(?:[,.]\d)?)$/u.exec(p.section||""),an=/^L\s*(\d+)\s*[хx×]\s*(\d+)(?:\s*[хx×]\s*(\d+))?$/u.exec(p.section||"");
   const dims=[...(pl?[pl[1],pl[2]]:an?(an[3]?[an[1],an[2]]:[an[1]]):[]),p.length_mm].map(v=>Number(String(v??"").replace(",","."))).filter(v=>v>0);if(!pl&&!an||!dims.length)continue;
   const spans=[r.off_mm,r.depth_mm].map(v=>Math.abs(v[1]-v[0]));
   if(!spans.some(e=>dims.some(d=>Math.abs(e-d)<=Math.max(15,d*0.2)))){r.outline_mm=spans;r.off_mm=[null,null];r.depth_mm=null}}}
 return place
}
module.exports={sheetParts,sheetBevels,fitCuts,balloonsOf,leadersOf,regionAt,levelsOf};
