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

// → {data: base64 of brotli, enc: "br1"}; the brotli of node in its own thread — the main process is not held
function pack(b64,{quality=10}={}){
 return new Promise((ok,no)=>{
  let d;try{d=dedupe(b64)}catch(e){no(e);return}
  zlib.brotliCompress(d.block,{params:{[zlib.constants.BROTLI_PARAM_QUALITY]:quality,[zlib.constants.BROTLI_PARAM_LGWIN]:24,[zlib.constants.BROTLI_PARAM_SIZE_HINT]:d.block.length}},(e,r)=>{
   if(e){no(e);return}
   ok({data:r.toString("base64"),enc:"br1",raw:d.raw,block:d.block.length,arrays:d.arrays,same:d.same})
  })
 })
}

// the reverse, as the page does it (for the tests): base64 of brotli → the same block mcPack had before gzip
function unpack(b64){
 const buf=zlib.brotliDecompressSync(Buffer.from(String(b64||""),"base64"));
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

module.exports={dedupe,pack,unpack,lightPack};
