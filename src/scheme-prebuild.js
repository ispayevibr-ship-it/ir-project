"use strict";
// The montage scheme built beforehand (the engineer 01.01.2027 «Еще как можем ускорить? Без потери качества» — «Всё по
// очереди», first «Строить заранее в фоне»). After a new pack of schemes (or rules placed again, or a new version of the
// program) the first opening of a scheme built the whole model anew: 2–3 minutes. Now the program does it itself while
// nobody uses the computer: the scheme of the objects opened last is opened in a window out of sight, its 3D builds and
// keeps the model on the disk (mcSave in scheme-three-view.js, the same store as the scheme window), and the window goes.
// The engineer then opens the scheme from the disk, in seconds.
// - only when the computer has been left alone 2 minutes, no analysis or placement running, the rules of the pack placed;
// - never while the engineer's own window of that scheme is open (two models in memory at once);
// - the engineer opening that very scheme while it builds gets this window, with the building going on (adopt);
// - the window is never shown by itself and goes with the last window of the program (it never keeps the program alive).
const fs=require("node:fs"),path=require("node:path");

const ROUTE=/^\/objects\/object\/\d+\/scheme$/;
const KEEP=2,TIMEOUT=90*60e3,POLL=3e3;

// What the page of the scheme tells of its model (data-model of the 3D): built and kept, taken from the disk, or not
// to be kept — the model is where it will stay; "built" alone — still being written.
function modelDone(m){
 m=String(m||"");
 if(!m||m==="built")return false;
 return /kept|^disk|^link|^built:/.test(m)
}
// The script run in the window: data-model of the 3D in the page or in the frames of its tabs, and its data-prebuild —
// «more» while the page builds the other sets of sections the engineer switched to (КМ → КМ+КМД, the engineer 02.01.2027
// «Перестроение ускорить можем без потери качества? Если на кмд например переключаюсь … с км»): "<data-model>|more".
const LOOK="(function(){var out='';function look(d){try{var e=d.querySelector('[data-model]');if(e)var pb=e.getAttribute('data-prebuild');out=(e.getAttribute('data-model')||'')+(pb==='more'?'|more':pb==='stopped'?'|stopped':'');var f=d.querySelectorAll('iframe');for(var i=0;i<f.length&&!out;i++)look(f[i].contentDocument)}catch(e){}}look(document);return out})()";
// Told to the page of the window the engineer takes: it builds no more and goes back to his own sections.
const ADOPT="(function(){try{window.top.__irAdopted=true}catch(e){}function tell(d){try{d.defaultView.dispatchEvent(new d.defaultView.Event('ir-prebuild-adopt'));var f=d.querySelectorAll('iframe');for(var i=0;i<f.length;i++)tell(f[i].contentDocument)}catch(e){}}tell(document);return true})()";
// Told to the page when the computer is used again, or the link or a placement wants the computer: the set of sections
// being built is finished and kept, no other begun («|stopped»); the rest at the next quiet time (the engineer 02.01.2027
// «вот идет загрузка ссылки и обновление, в итоге висит и то, и это»).
const STOP="(function(){try{window.top.__irPreStop=true}catch(e){}function tell(d){try{d.defaultView.dispatchEvent(new d.defaultView.Event('ir-prebuild-stop'));var f=d.querySelectorAll('iframe');for(var i=0;i<f.length;i++)tell(f[i].contentDocument)}catch(e){}}tell(document);return true})()";
// The window is done: its model kept (modelDone) and no other set of sections left to build.
function windowDone(v){v=String(v||"");return!/\|more$/.test(v)&&modelDone(v.replace(/\|stopped$/,""))}

function createPrebuild({getUserDataPath,electron,token,ready,isOpen,exists,url,windowOptions,log=()=>{}}){
 const file=()=>path.join(getUserDataPath(),"scheme-prebuild.json");
 const read=()=>{try{return JSON.parse(fs.readFileSync(file(),"utf8"))||{}}catch{return{}}};
 const write=o=>{const f=file(),text=JSON.stringify(o);try{fs.writeFileSync(f+".tmp",text);fs.renameSync(f+".tmp",f)}catch{try{fs.writeFileSync(f,text)}catch{}}};
 let win=null,route="",running=false,held=false;
 function hold(){if(!win||win.isDestroyed()||held)return;held=true;try{win.webContents.executeJavaScript(STOP).catch(()=>{})}catch{}}
 // A scheme the engineer opened: the newest first, the two last kept.
 function seen(r){
  r=String(r||"").split("?")[0];if(!ROUTE.test(r))return;
  const s=read(),list=(Array.isArray(s.routes)?s.routes:[]).filter(x=>x&&x.route!==r);
  list.unshift({route:r,at:new Date().toISOString()});write({...s,routes:list.slice(0,KEEP)})
 }
 // The engineer opens the scheme this window is building: the window is his, the building goes on.
 function adopt(r){
  r=String(r||"");
  if(!win||win.isDestroyed()||r!==route)return null;
  const w=win;win=null;route="";
  try{w.webContents.executeJavaScript(ADOPT).catch(()=>{})}catch{}
  try{w.show();w.focus()}catch{}
  return w
 }
 const others=w=>electron.BrowserWindow.getAllWindows().filter(x=>x!==w&&!x.isDestroyed()&&x.isVisible()).length;
 async function one(r){
  const w=new electron.BrowserWindow(windowOptions());
  win=w;route=r;held=false;
  try{
   w.loadURL(url(r)).catch(()=>{});
   const t0=Date.now();
   while(Date.now()-t0<TIMEOUT){
    await new Promise(ok=>setTimeout(ok,POLL));
    if(w.isDestroyed())return"closed";
    if(win!==w)return"adopted";
    if(!others(w))return"program closed";
    if(ready&&!ready())hold();
    let m="";try{m=await w.webContents.executeJavaScript(LOOK)}catch{}
    if(win!==w)return"adopted";
    if(windowDone(m)){log("scheme prebuilt",r,m);return/\|stopped$/.test(m)?"held":"done"}
   }
   return"timeout"
  }finally{if(win===w){win=null;route="";try{if(!w.isDestroyed())w.destroy()}catch{}}}
 }
 // Once a minute: whatever scheme opened last is not yet built for what runs now — built, one at a time.
 async function tick(){
  if(running)return null;
  const t=token();if(!t)return null;
  const s=read(),todo=(Array.isArray(s.routes)?s.routes:[]).map(x=>x&&x.route).filter(r=>ROUTE.test(String(r||""))&&(s.done||{})[r]!==t);
  if(!todo.length)return null;
  running=true;
  try{
   for(const r of todo){
    if(!ready()||token()!==t)return"later";
    if(exists&&!exists(r)){const s2=read();write({...s2,routes:(s2.routes||[]).filter(x=>x&&x.route!==r)});continue}
    if(isOpen(r))continue;
    const how=await one(r);
    if(how==="done"||how==="timeout"){const s2=read();write({...s2,done:{...(s2.done||{}),[r]:t}})}
    if(how!=="done"&&how!=="timeout")return how
   }
   return"done"
  }catch(e){log("scheme prebuild",e&&e.message);return"error"}
  finally{running=false}
 }
 return{seen,adopt,tick,read,hold,busy:()=>running,modelDone}
}
module.exports={createPrebuild,modelDone,windowDone,STOP,ROUTE};
