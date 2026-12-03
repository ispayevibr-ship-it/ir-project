"use strict";
/*
 * QR-код без пакетов (QR-подпись исходящих писем, инженер 03.12.2026 «qr кодом можем подписывать письма?» — «давай 1
 * способ»): текст → матрица модулей. Байтовый режим (UTF-8), коррекция M (до 15 % повреждения), версии 1–10 (до 213
 * байт — ссылке на страницу проверки хватает версии 3). Код по ISO/IEC 18004: Рида — Соломона GF(256) 0x11D,
 * чередование блоков, маска с наименьшим штрафом. matrix(text) → [[bool]], svg(m) → строка SVG.
 */
(function(root){
 // Версия: [всего кодовых слов, кодовых слов коррекции в блоке, [данных в блоке …]] для уровня M.
 const VER=[null,[26,10,[16]],[44,16,[28]],[70,26,[44]],[100,18,[32,32]],[134,24,[43,43]],[172,16,[27,27,27,27]],[196,18,[31,31,31,31]],
  [242,22,[38,38,39,39]],[292,22,[36,36,36,37,37]],[346,26,[43,43,43,43,44]]];
 const ALIGN=[null,[],[6,18],[6,22],[6,26],[6,30],[6,34],[6,22,38],[6,24,42],[6,26,46],[6,28,50]];
 const EXP=new Uint8Array(512),LOG=new Uint8Array(256);
 {let x=1;for(let i=0;i<255;i++){EXP[i]=x;LOG[x]=i;x<<=1;if(x&256)x^=0x11d}for(let i=255;i<512;i++)EXP[i]=EXP[i-255]}
 const mul=(a,b)=>a&&b?EXP[LOG[a]+LOG[b]]:0;
 function rsGen(n){let g=[1];for(let i=0;i<n;i++){const r=new Array(g.length+1).fill(0);for(let j=0;j<g.length;j++){r[j]^=g[j];r[j+1]^=mul(g[j],EXP[i])}g=r}return g}
 function rsRem(data,n){const g=rsGen(n),r=new Array(n).fill(0);
  for(const d of data){const f=d^r[0];r.shift();r.push(0);if(f)for(let j=0;j<n;j++)r[j]^=mul(g[j+1],f)}return r}
 const utf8=s=>typeof TextEncoder!=="undefined"?[...new TextEncoder().encode(s)]:[...Buffer.from(String(s),"utf8")];
 function codewords(bytes,v){
  const [total,ec,blocks]=VER[v],cap=blocks.reduce((s,x)=>s+x,0),bits=[];
  const put=(val,n)=>{for(let i=n-1;i>=0;i--)bits.push((val>>>i)&1)};
  put(4,4);put(bytes.length,v<10?8:16);for(const b of bytes)put(b,8);
  for(let i=0;i<4&&bits.length<cap*8;i++)bits.push(0);while(bits.length%8)bits.push(0);
  const data=[];for(let i=0;i<bits.length;i+=8)data.push(bits.slice(i,i+8).reduce((a,b)=>a*2+b,0));
  for(let p=0;data.length<cap;p++)data.push(p%2?0x11:0xec);
  const dBlocks=[],eBlocks=[];let k=0;for(const n of blocks){const b=data.slice(k,k+n);k+=n;dBlocks.push(b);eBlocks.push(rsRem(b,ec))}
  const out=[],maxD=Math.max(...blocks);
  for(let i=0;i<maxD;i++)for(const b of dBlocks)if(i<b.length)out.push(b[i]);
  for(let i=0;i<ec;i++)for(const b of eBlocks)out.push(b[i]);
  if(out.length!==total)throw Error("QR: codewords "+out.length+" ≠ "+total);
  return out
 }
 const MASK=[(x,y)=>(x+y)%2===0,(x,y)=>y%2===0,(x,y)=>x%3===0,(x,y)=>(x+y)%3===0,(x,y)=>(Math.floor(x/3)+Math.floor(y/2))%2===0,
  (x,y)=>x*y%2+x*y%3===0,(x,y)=>(x*y%2+x*y%3)%2===0,(x,y)=>((x+y)%2+x*y%3)%2===0];
 function build(v,cw,mask){
  const n=17+4*v,m=Array.from({length:n},()=>new Array(n).fill(false)),fn=Array.from({length:n},()=>new Array(n).fill(false));
  const set=(x,y,on)=>{m[y][x]=on;fn[y][x]=true};
  for(let i=0;i<n;i++){set(6,i,i%2===0);set(i,6,i%2===0)}
  const finder=(cx,cy)=>{for(let dy=-4;dy<=4;dy++)for(let dx=-4;dx<=4;dx++){const x=cx+dx,y=cy+dy;if(x<0||y<0||x>=n||y>=n)continue;const d=Math.max(Math.abs(dx),Math.abs(dy));set(x,y,d!==2&&d!==4)}};
  finder(3,3);finder(n-4,3);finder(3,n-4);
  const al=ALIGN[v];for(const ay of al)for(const ax of al){if((ax===6&&ay===6)||(ax===6&&ay===al[al.length-1])||(ax===al[al.length-1]&&ay===6))continue;
   for(let dy=-2;dy<=2;dy++)for(let dx=-2;dx<=2;dx++)set(ax+dx,ay+dy,Math.max(Math.abs(dx),Math.abs(dy))!==1)}
  // формат: M = 00, маска
  const data=mask;let rem=data;for(let i=0;i<10;i++)rem=(rem<<1)^((rem>>>9)*0x537);const fb=((data<<10)|rem)^0x5412,bit=i=>((fb>>>i)&1)===1;
  for(let i=0;i<=5;i++)set(8,i,bit(i));set(8,7,bit(6));set(8,8,bit(7));set(7,8,bit(8));for(let i=9;i<15;i++)set(14-i,8,bit(i));
  for(let i=0;i<8;i++)set(n-1-i,8,bit(i));for(let i=8;i<15;i++)set(8,n-15+i,bit(i));set(8,n-8,true);
  if(v>=7){let r=v;for(let i=0;i<12;i++)r=(r<<1)^((r>>>11)*0x1f25);const vb=(v<<12)|r;
   for(let i=0;i<18;i++){const on=((vb>>>i)&1)===1,a=n-11+i%3,b=Math.floor(i/3);set(a,b,on);set(b,a,on)}}
  let i=0;
  for(let right=n-1;right>=1;right-=2){if(right===6)right=5;
   for(let vert=0;vert<n;vert++)for(let j=0;j<2;j++){const x=right-j,up=((right+1)&2)===0,y=up?n-1-vert:vert;
    if(fn[y][x])continue;let on=i<cw.length*8?((cw[i>>>3]>>>(7-(i&7)))&1)===1:false;i++;if(MASK[mask](x,y))on=!on;m[y][x]=on}}
  return m
 }
 function penalty(m){
  const n=m.length;let p=0;
  const runs=line=>{let s=0,run=1;for(let i=1;i<=n;i++){if(i<n&&line[i]===line[i-1])run++;else{if(run>=5)s+=3+run-5;run=1}}return s};
  const pat=line=>{let s=0;const a=[1,0,1,1,1,0,1];for(let i=0;i+7<=n;i++){if(!a.every((b,k)=>line[i+k]===!!b))continue;
    const before=i>=4&&[1,2,3,4].every(k=>!line[i-k]),after=i+11<=n&&[7,8,9,10].every(k=>!line[i+k]);if(before||after)s+=40}return s};
  for(let y=0;y<n;y++){const row=m[y],col=m.map(r=>r[y]);p+=runs(row)+runs(col)+pat(row)+pat(col)}
  for(let y=0;y+1<n;y++)for(let x=0;x+1<n;x++){const c=m[y][x];if(c===m[y][x+1]&&c===m[y+1][x]&&c===m[y+1][x+1])p+=3}
  let dark=0;for(const r of m)for(const c of r)if(c)dark++;p+=Math.floor(Math.abs(dark*20-n*n*10)/(n*n))*10;
  return p
 }
 function matrix(text){
  const bytes=utf8(String(text??""));
  let v=1;while(v<=10&&VER[v][2].reduce((s,x)=>s+x,0)<bytes.length+(v<10?2:3))v++;
  if(v>10)throw Error("QR: слишком длинный текст ("+bytes.length+" байт)");
  const cw=codewords(bytes,v);let best=null,bp=Infinity;
  for(let k=0;k<8;k++){const m=build(v,cw,k),p=penalty(m);if(p<bp){bp=p;best=m}}
  return best
 }
 // SVG: тёмные модули одним путём, поле 4 модуля (как требует стандарт).
 function svg(m,{border=4,dark="#000",light="#fff"}={}){
  const n=m.length,s=n+2*border;let d="";
  for(let y=0;y<n;y++)for(let x=0;x<n;x++)if(m[y][x])d+=`M${x+border} ${y+border}h1v1h-1z`;
  return`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${s} ${s}" shape-rendering="crispEdges"><rect width="${s}" height="${s}" fill="${light}"/><path d="${d}" fill="${dark}"/></svg>`
 }
 const api={matrix,svg};
 root.irQr=api;
 if(typeof module==="object"&&module.exports)module.exports=api;
})(typeof window!=="undefined"?window:globalThis);
