"use strict";
// The ready model of the page of the link, made lighter without any loss (the engineer 26.12.2026 «35 сек висит на 2%
// потом строит быстро», «все сжать можно без потери качества?»): the page of the link weighed 20 MB, 12 MB over the
// network, of them the model 8,2 MB — its download is the wait at 2 %. The model the page packs (mcPack in
// scheme-three-view.js: the length of the head, the head, the text of the model, the arrays each from a place divisible
// by 8, gzip) is taken apart here in the main process: an array met again byte for byte (the same part drawn many times —
// 25 700 of 36 600 arrays on the scheme of ИР-71535) is written once, the head keeps ["=",k] — the k-th array of the
// list; the whole packed by brotli instead of gzip of the browser. On the scheme by link 26.12.2026: 9,5 → 3,7 MB.
// The page (mcUnpack with "br1") takes the arrays back, each its own copy, — the same bytes as before.
const zlib=require("node:zlib"),crypto=require("node:crypto");
const pad=n=>(8-n%8)%8;
const SIZE={Float32Array:4,Float64Array:8,Int32Array:4,Uint32Array:4,Int16Array:2,Uint16Array:2,Int8Array:1,Uint8Array:1,Uint8ClampedArray:1};

// base64 of gzip of the model as mcPack gives it → the block with the arrays met again written once (Buffer)
function dedupe(b64){
 const buf=zlib.gunzipSync(Buffer.from(String(b64||""),"base64"));
 const hl=buf.readUInt32LE(0),head=JSON.parse(buf.subarray(4,4+hl).toString("utf8"));
 let at=4+hl;const json=buf.subarray(at,at+head.j);at+=head.j;at+=pad(at);
 const seen=new Map(),list=[],out={v:head.v,n:head.n,j:head.j,b:[],e:[]};let idx=0,same=0;
 const take=d=>{
  if(!d)return 0;const w=SIZE[d[0]];if(!w)throw new Error("Неизвестный массив модели: "+d[0]);
  const bl=d[1]*w,b=buf.subarray(at,at+bl);if(b.length!==bl)throw new Error("Модель обрезана");at+=bl;at+=pad(at);
  const h=crypto.createHash("sha1").update(d[0]).update(String(d[1])).update(b).digest("hex"),k=seen.get(h),i=idx++;
  if(k!=null&&list[k].b.equals(b)){same++;return["=",k]}
  seen.set(h,i);list[i]={b};return d
 };
 head.b.forEach(d=>out.b.push(take(d)));(head.e||[]).forEach(d=>out.e.push(take(d)));
 const hb=Buffer.from(JSON.stringify(out),"utf8");
 let size=4+hb.length+json.length;size+=pad(size);
 list.forEach(x=>{if(x){size+=x.b.length;size+=pad(size)}});
 const res=Buffer.alloc(size);res.writeUInt32LE(hb.length,0);hb.copy(res,4);let p=4+hb.length;json.copy(res,p);p+=json.length;p+=pad(p);
 list.forEach(x=>{if(x){x.b.copy(res,p);p+=x.b.length;p+=pad(p)}});
 return{block:res,raw:buf.length,arrays:idx,same}
}

// The normals of the faces not kept where three.js gives them back itself byte for byte (the engineer 01.01.2027 «А сжать
// можешь еще?», «Без потери качества и быстроты загрузки»): a normal array of a geometry, the same bytes as
// computeVertexNormals of three.js makes from its points (and its index), used nowhere else, — ["N", length, the number
// of the points' array, of the index' or -1] in the head, the page makes it with the same three.js (mcUnpack, enc "br2").
// Each array checked here by the same three.js file the page has; one not the same — kept as it is. On the scheme of
// ИР-71535 by link: 2 226 arrays, 8,1 MB of the block, the model 4,38 → 3,17 MB.
let THREE0;
function three(){
 if(THREE0===undefined){try{THREE0=require(require("node:path").join(__dirname,"vendor","three","three.min.js"))||globalThis.THREE||null}catch(e){THREE0=null}}
 return THREE0
}
function normalsOf(T,pos,ix){
 const g=new T.BufferGeometry();g.setAttribute("position",new T.BufferAttribute(pos,3));if(ix)g.setIndex(new T.BufferAttribute(ix,1));
 g.computeVertexNormals();return g.getAttribute("normal").array
}
// (computeVertexNormals of three.js r186 step for step, without its objects — the page makes the normals with it a few
// times faster; dropNormals keeps out only an array both this and three.js give back byte for byte)
function irNormals(p,ix){var n=new Float32Array(Math.floor(p.length/3)*3),i,a,b,c,x,y,z,ux,uy,uz,vx,vy,vz,L;
 var tri=function(a,b,c){ux=p[c*3]-p[b*3];uy=p[c*3+1]-p[b*3+1];uz=p[c*3+2]-p[b*3+2];vx=p[a*3]-p[b*3];vy=p[a*3+1]-p[b*3+1];vz=p[a*3+2]-p[b*3+2];
  x=uy*vz-uz*vy;y=uz*vx-ux*vz;z=ux*vy-uy*vx};
 if(ix){for(i=0;i<ix.length;i+=3){a=ix[i];b=ix[i+1];c=ix[i+2];tri(a,b,c);
   var ax=n[a*3]+x,ay=n[a*3+1]+y,az=n[a*3+2]+z,bx=n[b*3]+x,by=n[b*3+1]+y,bz=n[b*3+2]+z,cx=n[c*3]+x,cy=n[c*3+1]+y,cz=n[c*3+2]+z;
   n[a*3]=ax;n[a*3+1]=ay;n[a*3+2]=az;n[b*3]=bx;n[b*3+1]=by;n[b*3+2]=bz;n[c*3]=cx;n[c*3+1]=cy;n[c*3+2]=cz}}
 else for(i=0;i+2<n.length/3;i+=3){tri(i,i+1,i+2);for(a=i;a<i+3;a++){n[a*3]=x;n[a*3+1]=y;n[a*3+2]=z}}
 for(i=0;i<n.length;i+=3){x=n[i];y=n[i+1];z=n[i+2];L=1/(Math.sqrt(x*x+y*y+z*z)||1);n[i]=x*L;n[i+1]=y*L;n[i+2]=z*L}
 return n}
function dropNormals(block){
 const T=three();if(!T||typeof T.BufferGeometry!=="function")return{block,normals:0,bytes:0};
 const hl=block.readUInt32LE(0),head=JSON.parse(block.subarray(4,4+hl).toString("utf8"));
 let at=4+hl;const json=block.subarray(at,at+head.j);at+=head.j;at+=pad(at);
 const all=head.b.concat(head.e||[]),raw=[];
 all.forEach((d,i)=>{if(!d||d[0]==="=")return;const bl=d[1]*SIZE[d[0]],b=block.subarray(at,at+bl);raw[i]={at,b};at+=bl;at+=pad(at)});
 // (the text of the model names an array by its place in the list of all; ["=",k] — the k-th of the arrays that are there,
 // the empty places not counted)
 const l2s=[];all.forEach((d,i)=>{if(d)l2s.push(i)});const s2l=new Map();l2s.forEach((i,k)=>s2l.set(i,k));
 const root=i=>{let k=0;while(all[i]&&all[i][0]==="="&&k++<1e6)i=l2s[all[i][1]];return i};
 const view=i=>{const r=root(i),d=all[r],x=raw[r];if(!d||!x)return null;const C=globalThis[d[0]];return new C(x.b.buffer.slice(x.b.byteOffset,x.b.byteOffset+x.b.length))};
 let J;try{J=JSON.parse(json.toString("utf8"))}catch(e){return{block,normals:0,bytes:0}}
 // (every use of an array in the text of the model: a normal dropped only where all its uses are the normals checked)
 const uses=new Map(),walk=o=>{if(Array.isArray(o))o.forEach(walk);else if(o&&typeof o==="object"){if(typeof o.b==="number"&&typeof o.T==="string"){const r=root(o.b);uses.set(r,(uses.get(r)||0)+1)}for(const k in o)walk(o[k])}};walk(J);
 const ok=new Map(),bad=new Set(),nu=new Map();
 (Array.isArray(J.geos)?J.geos:[]).forEach(g=>{
  const P=g&&g.a&&g.a.position,N=g&&g.a&&g.a.normal;if(!N||!N[0]||typeof N[0].b!=="number")return;
  const r=root(N[0].b);nu.set(r,(nu.get(r)||0)+1);
  try{
   if(!P||!P[0]||P[1]!==3||N[1]!==3||N[2]||P[2]||all[r][0]!=="Float32Array"||all[root(P[0].b)][0]!=="Float32Array"){bad.add(r);return}
   const pos=view(P[0].b),ix=g.i&&typeof g.i.b==="number"?view(g.i.b):null;if(!pos||g.i&&!ix){bad.add(r);return}
   const a=normalsOf(T,pos,ix),a2=irNormals(pos,ix),x=raw[r],same=y=>y.length*4===x.b.length&&Buffer.from(y.buffer,y.byteOffset,y.byteLength).equals(x.b);
   if(!x||!same(a)||!same(a2)){bad.add(r);return}
   if(!ok.has(r))ok.set(r,[root(P[0].b),ix?root(g.i.b):-1])
  }catch(e){bad.add(r)}
 });
 const drop=new Map();ok.forEach((v,r)=>{if(!bad.has(r)&&uses.get(r)===nu.get(r)&&v[0]!==r&&v[1]!==r)drop.set(r,v)});
 if(!drop.size)return{block,normals:0,bytes:0};
 const nb=head.b.length,ent=(d,i)=>drop.has(i)?["N",d[1],s2l.get(drop.get(i)[0]),drop.get(i)[1]<0?-1:s2l.get(drop.get(i)[1])]:d;
 const out={v:head.v,n:head.n,j:head.j,b:head.b.map((d,i)=>ent(d,i)),e:(head.e||[]).map((d,i)=>ent(d,nb+i))};
 const hb=Buffer.from(JSON.stringify(out),"utf8");
 let size=4+hb.length+json.length,bytes=0;size+=pad(size);
 raw.forEach((x,i)=>{if(!x)return;if(drop.has(i)){bytes+=x.b.length;return}size+=x.b.length;size+=pad(size)});
 const res=Buffer.alloc(size);res.writeUInt32LE(hb.length,0);hb.copy(res,4);let p=4+hb.length;json.copy(res,p);p+=json.length;p+=pad(p);
 raw.forEach((x,i)=>{if(!x||drop.has(i))return;x.b.copy(res,p);p+=x.b.length;p+=pad(p)});
 return{block:res,normals:drop.size,bytes}
}

// → {data: base64 of brotli, enc: "br1"}; the brotli of node in its own thread — the main process is not held; with
// normals:true (the page of the link reads "br2") — the normals three.js gives back not kept, enc "br2"
function pack(b64,{quality=10,normals=false}={}){
 return new Promise((ok,no)=>{
  let d,n={normals:0,bytes:0};try{d=dedupe(b64);if(normals){n=dropNormals(d.block);d.block=n.block}}catch(e){no(e);return}
  zlib.brotliCompress(d.block,{params:{[zlib.constants.BROTLI_PARAM_QUALITY]:quality,[zlib.constants.BROTLI_PARAM_LGWIN]:24,[zlib.constants.BROTLI_PARAM_SIZE_HINT]:d.block.length}},(e,r)=>{
   if(e){no(e);return}
   ok({data:r.toString("base64"),enc:n.normals?"br2":"br1",raw:d.raw,block:d.block.length,arrays:d.arrays,same:d.same,normals:n.normals,normalBytes:n.bytes})
  })
 })
}

// the reverse, as the page does it (for the tests): base64 of brotli → the same block mcPack had before gzip
function unpack(b64){
 const buf=zlib.brotliDecompressSync(Buffer.from(String(b64||""),"base64"));
 if(/"N",/.test(buf.subarray(4,4+buf.readUInt32LE(0)).toString("utf8")))return unpackN(buf);
 const hl=buf.readUInt32LE(0),head=JSON.parse(buf.subarray(4,4+hl).toString("utf8"));
 let at=4+hl;const json=buf.subarray(at,at+head.j);at+=head.j;at+=pad(at);
 const got=[],put=d=>{
  if(!d)return 0;
  if(d[0]==="="){const x=got[d[1]];got.push(x);return[x.T,x.n]}
  const bl=d[1]*SIZE[d[0]],b=buf.subarray(at,at+bl);at+=bl;at+=pad(at);got.push({T:d[0],n:d[1],b});return d
 };
 const H={v:head.v,n:head.n,j:head.j,b:head.b.map(put),e:(head.e||[]).map(put)};
 const hb=Buffer.from(JSON.stringify(H),"utf8");
 let size=4+hb.length+json.length;size+=pad(size);got.forEach(x=>{if(x){size+=x.b.length;size+=pad(size)}});
 const res=Buffer.alloc(size);res.writeUInt32LE(hb.length,0);hb.copy(res,4);let p=4+hb.length;json.copy(res,p);p+=json.length;p+=pad(p);
 got.forEach(x=>{if(x){x.b.copy(res,p);p+=x.b.length;p+=pad(p)}});
 return res
}

// The data of the page of the link (the block «ir-pack»: gzip, base64) made lighter (the engineer 26.12.2026 «да» to
// «картинки узлов … подгрузятся с сервера», «данные элементов новым сжатием»): the views of nodes cut from the sheets
// (66 pictures, 2,3 MB on his scheme, pictures press badly) leave the page — each keeps only its place on the server
// «images/nodes/….jpg», the page asks the server for it when the node is shown (scheme-three-view.js cropsNext); the
// rest packed by brotli (1,9 → 1,25 MB). A view without its place on the server stays in the page as it was.
function lightPack(b64,{quality=10,keepCrops=false}={}){
 return new Promise((ok,no)=>{
  let P,crops=0,kept=0;
  try{
   P=JSON.parse(zlib.gunzipSync(Buffer.from(String(b64||""),"base64")).toString("utf8"));
   const nc=P&&P.data&&P.data.nodeCrops;
   if(nc&&typeof nc==="object"&&!keepCrops)for(const k of Object.keys(nc)){const v=nc[k];
    if(v&&v.url&&typeof v.p==="string"&&/^images\/nodes\/[A-Za-z0-9_.-]+\.(?:jpe?g|png|webp)$/i.test(v.p)){const o=Object.assign({},v);delete o.url;nc[k]=o;crops++}else if(v&&v.url)kept++}
  }catch(e){no(e);return}
  const raw=Buffer.from(JSON.stringify(P),"utf8");
  zlib.brotliCompress(raw,{params:{[zlib.constants.BROTLI_PARAM_QUALITY]:quality,[zlib.constants.BROTLI_PARAM_LGWIN]:24,[zlib.constants.BROTLI_PARAM_SIZE_HINT]:raw.length}},(e,r)=>{
   if(e){no(e);return}
   ok({data:r.toString("base64"),enc:"br1",crops,kept,before:String(b64||"").length})
  })
 })
}

// (the block with ["N",…]: the normals made as the page does (irNormals), then the same block as before)
function unpackN(buf){
 const hl=buf.readUInt32LE(0),head=JSON.parse(buf.subarray(4,4+hl).toString("utf8"));
 let at=4+hl;const json=buf.subarray(at,at+head.j);at+=head.j;at+=pad(at);
 const all=head.b.concat(head.e||[]),got=[],l2s=[];all.forEach((d,i)=>{if(d)l2s.push(i)});
 all.forEach((d,i)=>{if(!d||d[0]==="="||d[0]==="N")return;const bl=d[1]*SIZE[d[0]],b=buf.subarray(at,at+bl);at+=bl;at+=pad(at);got[i]={T:d[0],n:d[1],b}});
 const get=i=>{if(got[i])return got[i];const d=all[i];let x;
  if(d[0]==="="){const y=get(l2s[d[1]]);x={T:y.T,n:y.n,b:y.b}}
  else{const v=k=>{const y=get(l2s[k]);const C=globalThis[y.T];return new C(y.b.buffer.slice(y.b.byteOffset,y.b.byteOffset+y.b.length))};const a=irNormals(v(d[2]),d[3]>=0?v(d[3]):null);if(a.length!==d[1])throw new Error("normals");x={T:"Float32Array",n:d[1],b:Buffer.from(a.buffer,a.byteOffset,a.byteLength)}}
  got[i]=x;return x};
 const nb=head.b.length,ent=(d,i)=>{if(!d)return 0;if(d[0]==="="||d[0]==="N"){const x=get(i);return[x.T,x.n]}get(i);return d};
 const H={v:head.v,n:head.n,j:head.j,b:head.b.map((d,i)=>ent(d,i)),e:(head.e||[]).map((d,i)=>ent(d,nb+i))};
 const hb=Buffer.from(JSON.stringify(H),"utf8");
 let size=4+hb.length+json.length;size+=pad(size);all.forEach((d,i)=>{if(d){size+=got[i].b.length;size+=pad(size)}});
 const res=Buffer.alloc(size);res.writeUInt32LE(hb.length,0);hb.copy(res,4);let p=4+hb.length;json.copy(res,p);p+=json.length;p+=pad(p);
 all.forEach((d,i)=>{if(d){got[i].b.copy(res,p);p+=got[i].b.length;p+=pad(p)}});
 return res
}

module.exports={irNormals,dedupe,dropNormals,pack,unpack,lightPack};
