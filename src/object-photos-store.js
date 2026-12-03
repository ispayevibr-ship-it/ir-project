"use strict";
/*
 * Фото объекта, загруженные отдельно от ежедневных отчётов (кнопка «Загрузить фото» на странице «Фотографии объекта»,
 * src/photos-page.js; просьба инженера 03.12.2026 «дай отдельно ещё грузить фото, прям сразу штук по 10»).
 * pick — окно выбора сразу нескольких файлов; дата съёмки берётся из EXIF снимка (DateTimeOriginal), если она есть.
 * save — окно уже уменьшило снимок (с поворотом по EXIF, его делает браузер) и прислало JPEG; файл ложится в
 * userData/images/photos/…, оттуда его забирает синхронизация с сервером (src/server-sync.js, IMAGE_RE).
 */
const fs=require("node:fs");
const path=require("node:path");
const crypto=require("node:crypto");
const EXT=["jpg","jpeg","png","webp"];
const MAX_BYTES=25*1024*1024;

// DateTimeOriginal (0x9003) или DateTime (0x0132) из EXIF JPEG → "YYYY-MM-DD" ("" если нет).
function exifDate(buf){
 try{
  if(!buf||buf.length<12||buf[0]!==0xFF||buf[1]!==0xD8)return"";
  let p=2;
  while(p+4<buf.length){
   if(buf[p]!==0xFF)return"";
   const marker=buf[p+1],len=buf.readUInt16BE(p+2);
   if(marker===0xE1&&buf.toString("latin1",p+4,p+10)==="Exif\0\0"){
    const t=p+10,le=buf.toString("latin1",t,t+2)==="II";
    const u16=o=>le?buf.readUInt16LE(t+o):buf.readUInt16BE(t+o),u32=o=>le?buf.readUInt32LE(t+o):buf.readUInt32BE(t+o);
    const tags=(ifd,want)=>{const out={};if(t+ifd+2>buf.length)return out;const n=u16(ifd);
     for(let i=0;i<n;i++){const e=ifd+2+i*12;if(t+e+12>buf.length)break;const tag=u16(e);if(want.includes(tag))out[tag]={type:u16(e+2),count:u32(e+4),value:u32(e+8)}}return out};
    const str=x=>x&&x.type===2&&x.count>=19&&t+x.value+19<=buf.length?buf.toString("latin1",t+x.value,t+x.value+19):"";
    const ifd0=tags(u32(4),[0x0132,0x8769]);
    const sub=ifd0[0x8769]?tags(ifd0[0x8769].value,[0x9003]):{};
    const m=/^(\d{4}):(\d{2}):(\d{2})/.exec(str(sub[0x9003])||str(ifd0[0x0132]));
    return m&&m[1]>"1990"?`${m[1]}-${m[2]}-${m[3]}`:"";
   }
   if(marker===0xDA)return"";
   p+=2+len;
  }
 }catch{}
 return"";
}

function createObjectPhotos({getUserDataPath}){
 const root=()=>{const dir=path.join(getUserDataPath(),"images","photos");fs.mkdirSync(dir,{recursive:true});return dir};
 async function pick(dialog,win){
  const r=await dialog.showOpenDialog(win,{title:"Загрузить фото объекта",properties:["openFile","multiSelections"],
   filters:[{name:"Фото",extensions:EXT}]});
  if(r.canceled||!Array.isArray(r.filePaths))return[];
  return r.filePaths.filter(f=>EXT.includes(path.extname(f).slice(1).toLowerCase())).map(f=>{
   let taken="";
   try{const fd=fs.openSync(f,"r");const head=Buffer.alloc(256*1024);const n=fs.readSync(fd,head,0,head.length,0);fs.closeSync(fd);taken=exifDate(head.subarray(0,n))}catch{}
   return{path:f,name:path.basename(f),taken};
  });
 }
 // data — байты JPEG, присланные окном
 function save({data}={}){
  const buf=Buffer.from(data instanceof Uint8Array?data:Array.isArray(data)?data:[]);
  if(buf.length<4||buf.length>MAX_BYTES||buf[0]!==0xFF||buf[1]!==0xD8)throw Error("Снимок не прочитан");
  const dest=path.join(root(),Date.now()+"-"+crypto.randomBytes(6).toString("hex")+".jpg");
  fs.writeFileSync(dest,buf);
  return dest;
 }
 return{pick,save};
}
module.exports={createObjectPhotos,exifDate};
