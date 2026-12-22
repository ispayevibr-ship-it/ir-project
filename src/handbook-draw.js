"use strict";
// Чертежи «Справочника» (инженер 23.12.2026 «справочник не хуже автокада»): карточка хранит чертёж простыми частями
// (прямоугольник, многоугольник, болт, шов, размер, выноска), здесь они превращаются в SVG — линии чёткие при любом
// приближении, цвета слоёв и толщина линий — в handbook-page.css (чёрный и белый фон).
(root=>{
 const esc=v=>String(v??"").replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
 const r1=v=>Math.round(v*10)/10;
 // границы чертежа — по всем его точкам, с местом под номера и размеры
 function bounds(draw){let x0=1e9,y0=1e9,x1=-1e9,y1=-1e9;const p=(x,y,m=0)=>{x0=Math.min(x0,x-m);y0=Math.min(y0,y-m);x1=Math.max(x1,x+m);y1=Math.max(y1,y+m)};
  for(const d of draw||[]){const k=d[0];
   if(k==="r"){p(d[1],d[2]);p(d[1]+d[3],d[2]+d[4])}
   else if(k==="g")for(let i=0;i<d[1].length;i+=2)p(d[1][i],d[1][i+1]);
   else if(k==="l"||k==="w"){p(d[1],d[2]);p(d[3],d[4])}
   else if(k==="b"||k==="o")p(d[1],d[2],d[3]||6);
   else if(k==="p")for(let i=0;i<d[1].length;i+=2)p(d[1][i],d[1][i+1]);
   else if(k==="br"||k==="an"||k==="sc"){p(d[1],d[2],9);p(d[3],d[4],9)}
   else if(k==="bv"){p(d[1],d[2],12);p(d[1],d[3],12)}
   else if(k==="bh"){p(d[2],d[1],12);p(d[3],d[1],12)}
   else if(k==="n"){p(d[2],d[3]);p(d[4],d[5],10)}
   else if(k==="nt"){p(d[1],d[2]);p(d[3]+String(d[5]).length*4.4,d[4]-9)}
   else if(k==="t"){p(d[1],d[2]-8);p(d[1]+String(d[3]).length*5.4,d[2]+3)}
   else if(k==="d"){const q=dim(d);p(q.a[0],q.a[1],3);p(q.b[0],q.b[1],3);p(q.t[0],q.t[1],9);if(q.tw){p(q.t[0]-q.tw/2,q.t[1]);p(q.t[0]+q.tw/2,q.t[1])}}
   else if(k==="v")p(d[1],d[2],20)}
  if(x0>x1)return[0,0,360,220];
  return[x0-8,y0-8,x1-x0+16,y1-y0+16].map(r1)}
 // размер: ["d",x1,y1,x2,y2,отступ,"текст"] — линия параллельно точкам, отступ вбок
 function dim(d){const[,x1,y1,x2,y2,o]=d,L=Math.hypot(x2-x1,y2-y1)||1,ux=(x2-x1)/L,uy=(y2-y1)/L,nx=-uy,ny=ux;
  const a=[x1+nx*o,y1+ny*o],b=[x2+nx*o,y2+ny*o],s=o<0?-1:1,h=s*5;let ang=Math.atan2(uy,ux)*180/Math.PI;if(ang>90.01||ang<=-90)ang+=180;
  const up=Math.cos(ang*Math.PI/180)>=0?-1:1;const rx=Math.sin(ang*Math.PI/180),ry=-Math.cos(ang*Math.PI/180);
  // размер короче своей надписи — надпись рядом: у вертикального сбоку ровно, у прочих за концом линии
  const tw=String(d[6]).length*4.3;if(tw>L+1){const m=[(a[0]+b[0])/2,(a[1]+b[1])/2];
   if(Math.abs(uy)>.9)return{a,b,ux,uy,nx,ny,h,ang:0,L,up,tw,t:[m[0]+(nx*o<0?-1:1)*(tw/2+5),m[1]+2.7]};
   return{a,b,ux,uy,nx,ny,h,ang,L,up,tw,t:[b[0]+ux*(tw/2+5)+rx*3.2,b[1]+uy*(tw/2+5)+ry*3.2]}}
  return{a,b,ux,uy,nx,ny,h,ang,tw:0,t:[(a[0]+b[0])/2+rx*3.2,(a[1]+b[1])/2+ry*3.2],L,up}}
 function svg(draw,opt={}){const[x,y,w,h]=bounds(draw),o=[],id="hb"+(opt.id||Math.random().toString(36).slice(2,8));const pts=a=>{const s=[];for(let i=0;i<a.length;i+=2)s.push(a[i]+","+a[i+1]);return s.join(" ")};
  const fill=c=>c==="c"?` style="fill:url(#${id}c)"`:c==="g"?` style="fill:url(#${id}g)"`:c==="s"?` style="fill:url(#${id}s)"`:"";
  const later=[];
  for(const d of draw||[]){const k=d[0];
   if(k==="r")o.push(`<rect class="k ${d[5]}" x="${d[1]}" y="${d[2]}" width="${d[3]}" height="${d[4]}"${fill(d[5])}/>`);
   else if(k==="g")o.push(`<polygon class="k ${d[2]}" points="${pts(d[1])}"${fill(d[2])}/>`);
   else if(k==="l")o.push(`<line class="${d[5]}" x1="${d[1]}" y1="${d[2]}" x2="${d[3]}" y2="${d[4]}"/>`);
   else if(k==="o")o.push(`<circle class="k ${d[4]||"p"}" cx="${d[1]}" cy="${d[2]}" r="${d[3]}"/>`);
   else if(k==="b"){const q=[];for(let i=0;i<6;i++){const a=Math.PI/3*i;q.push(r1(d[1]+4.6*Math.cos(a)),r1(d[2]+4.6*Math.sin(a)))}o.push(`<polygon class="bo" points="${pts(q)}"/><path class="bx" d="M${d[1]-7} ${d[2]}h14M${d[1]} ${d[2]-7}v14"/>`)}
   else if(k==="bv"||k==="bh"||k==="br"||k==="an"||k==="sc"){const[A,Bq]=k==="bv"?[[d[1],d[2]],[d[1],d[3]]]:k==="bh"?[[d[2],d[1]],[d[3],d[1]]]:[[d[1],d[2]],[d[3],d[4]]];
    // болт, анкер, саморез: от грани A (головка снаружи) до грани Bq (гайка снаружи; у самореза — остриё)
    const L=Math.hypot(Bq[0]-A[0],Bq[1]-A[1])||1,ang=r1(Math.atan2(Bq[1]-A[1],Bq[0]-A[0])*180/Math.PI),R=(x,y,w,h)=>`<rect class="bo" x="${r1(x)}" y="${y}" width="${r1(w)}" height="${h}"/>`;
    const body=k==="sc"?`<path class="bo" d="M0 -1.5H${r1(L-4)}L${r1(L)} 0L${r1(L-4)} 1.5H0Z"/>${R(-1.2,-5,1.2,10)}${R(-4.2,-3.2,3,6.4)}`:k==="an"?`<path class="bo" d="M-9 -2.2H${r1(L)}V2.2H-9Z"/>${R(-1.6,-7,1.6,14)}${R(-6.4,-5,4.8,10)}${R(L,-7,3,14)}`:`<path class="bo" d="M0 -2.2H${r1(L+9)}V2.2H0Z"/>${R(-4,-5,4,10)}${R(L,-6,1.6,12)}${R(L+1.6,-5,4.4,10)}`;
    o.push(`<g transform="translate(${r1(A[0])} ${r1(A[1])}) rotate(${ang})">${body}<path class="bx" d="M-12 0H${r1(L+12)}"/></g>`)}
   else if(k==="p")o.push(`<polyline class="pl ${d[2]||"t"}" points="${pts(d[1])}"/>`);
   else if(k==="w"){const[,a,b,c,e]=d,L=Math.hypot(c-a,e-b);if(L<1)continue;const ux=(c-a)/L,uy=(e-b)/L,n=Math.max(2,Math.round(L/3.4));let p="";for(let i=0;i<=n;i++){const X=a+ux*L*i/n,Y=b+uy*L*i/n;p+=`M${r1(X+uy*2.3)} ${r1(Y-ux*2.3)}L${r1(X-uy*2.3)} ${r1(Y+ux*2.3)}`}o.push(`<path class="we" d="M${a} ${b}L${c} ${e}${p}"/>`)}
   else if(k==="f")o.push(`<polygon class="wf" points="${d[1]},${d[2]} ${d[1]+d[3]},${d[2]} ${d[1]},${d[2]+d[4]}"/>`);
   else if(k==="d"){const q=dim(d),s=q.h;const T=(p,m)=>`M${r1(p[0]-q.ux*2.6-q.nx*2.6)} ${r1(p[1]-q.uy*2.6-q.ny*2.6)}L${r1(p[0]+q.ux*2.6+q.nx*2.6)} ${r1(p[1]+q.uy*2.6+q.ny*2.6)}`;
    later.push(`<path class="di" d="M${r1(d[1]+q.nx*Math.sign(d[5])*2)} ${r1(d[2]+q.ny*Math.sign(d[5])*2)}L${r1(q.a[0]+q.nx*Math.sign(s)*3)} ${r1(q.a[1]+q.ny*Math.sign(s)*3)}M${r1(d[3]+q.nx*Math.sign(d[5])*2)} ${r1(d[4]+q.ny*Math.sign(d[5])*2)}L${r1(q.b[0]+q.nx*Math.sign(s)*3)} ${r1(q.b[1]+q.ny*Math.sign(s)*3)}M${r1(q.a[0])} ${r1(q.a[1])}L${r1(q.b[0])} ${r1(q.b[1])}${T(q.a)}${T(q.b)}"/><text class="dt" x="${r1(q.t[0])}" y="${r1(q.t[1])}" transform="rotate(${r1(q.ang)} ${r1(q.t[0])} ${r1(q.t[1])})">${esc(d[6])}</text>`)}
   else if(k==="v")later.push(`<path class="di" d="M${d[1]} ${d[2]}l-3.5 -5h7zM${d[1]-9} ${d[2]}h18M${d[1]} ${d[2]-5}v-6h28"/><text class="dl" x="${d[1]+3}" y="${d[2]-13}">${esc(d[3])}</text>`);
   else if(k==="nt"){const e=d[3]+String(d[5]).length*4.2;later.push(`<path class="nl" d="M${r1(d[1])} ${r1(d[2])}L${r1(d[3])} ${r1(d[4])}H${r1(e)}"/><circle class="np" cx="${r1(d[1])}" cy="${r1(d[2])}" r="1.4"/><text class="dl nx" x="${r1(d[3])}" y="${r1(d[4]-2.5)}">${esc(d[5])}</text>`)}
   else if(k==="t")later.push(`<text class="dl" x="${d[1]}" y="${d[2]}">${esc(d[3])}</text>`);
   else if(k==="n"){const[,n,a,b,c,e]=d,L=Math.hypot(c-a,e-b)||1;later.push(`<path class="nl" d="M${a} ${b}L${r1(c-(c-a)/L*8)} ${r1(e-(e-b)/L*8)}"/><circle class="np" cx="${a}" cy="${b}" r="1.6"/><circle class="nc" cx="${c}" cy="${e}" r="8"/><text class="nt" x="${c}" y="${e+3.4}">${esc(n)}</text>`)}}
  return`<svg class="hbd" xmlns="http://www.w3.org/2000/svg" viewBox="${x} ${y} ${w} ${h}" preserveAspectRatio="xMidYMid meet"><defs><pattern id="${id}c" width="9" height="9" patternUnits="userSpaceOnUse"><rect width="9" height="9" class="hf"/><path class="hh" d="M0 9L9 0M2 3h.8M6 7h.8"/></pattern><pattern id="${id}g" width="4" height="4" patternUnits="userSpaceOnUse"><rect width="4" height="4" class="hf"/><path class="hh" d="M1 1h.8M3 3h.8"/></pattern><pattern id="${id}s" width="6" height="6" patternUnits="userSpaceOnUse"><rect width="6" height="6" class="hf"/><path class="hh" d="M0 0L6 6M6 0L0 6"/></pattern></defs>${o.join("")}${later.join("")}</svg>`}
 const api={svg,bounds,dim};
 if(typeof module!=="undefined"&&module.exports)module.exports=api;else root.irHandbookDraw=api;
})(typeof window!=="undefined"?window:globalThis);
