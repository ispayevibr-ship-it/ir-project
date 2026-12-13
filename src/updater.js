"use strict";
const {app}=require("electron");
const fs=require("fs"),path=require("path"),https=require("https"),crypto=require("crypto");
const {EventEmitter}=require("events");
const OWNER="ispayevibr-ship-it",REPO="ir-project";
// Preview builds take hot updates from their own branch (irHotBranch, set by the build); releases from main.
const BRANCH=(()=>{try{const b=require(path.join(app.getAppPath(),"package.json")).irHotBranch;return typeof b==="string"&&/^[A-Za-z0-9._\/-]{1,100}$/.test(b)&&!b.includes("..")?b:"main"}catch{return"main"}})();
const events=new EventEmitter();let available=null;
const root=()=>path.join(app.getPath("userData"),"app-updates");
const current=()=>path.join(root(),"current");
const stage=()=>path.join(root(),"staging");
const previous=()=>path.join(root(),"previous");
function safeRelative(file){const name=String(file||"").replace(/\\/g,"/");if(name.startsWith("/")||name.split("/").some(part=>!part||part==="."||part===".."))throw new Error("Недопустимый путь обновления: "+name);return name}
const manifestFile=dir=>path.join(dir,"hot-manifest.json");
function compare(a,b){const A=String(a||"0").split(".").map(Number),B=String(b||"0").split(".").map(Number);for(let i=0;i<Math.max(A.length,B.length);i++){const d=(A[i]||0)-(B[i]||0);if(d)return d>0?1:-1}return 0}
function hash(data){return crypto.createHash("sha256").update(data).digest("hex")}
function request(url,json=false){return new Promise((resolve,reject)=>{const go=u=>https.get(u,{headers:{"User-Agent":"IR-Project-Updater","Cache-Control":"no-cache","Accept":json?"application/vnd.github+json":"*/*"}},res=>{if(res.statusCode>=300&&res.statusCode<400&&res.headers.location){res.resume();return go(res.headers.location)}if(res.statusCode!==200){res.resume();return reject(new Error(`HTTP ${res.statusCode}`))}const chunks=[];res.on("data",c=>chunks.push(c));res.on("end",()=>{const b=Buffer.concat(chunks);if(!json)return resolve(b);try{resolve(JSON.parse(b.toString("utf8")))}catch(e){reject(e)}})}).on("error",reject);go(url)})}
function readManifest(dir=current()){try{return JSON.parse(fs.readFileSync(manifestFile(dir),"utf8"))}catch{return null}}
function verifyRuntime(dir=current()){try{const m=readManifest(dir);if(!m?.version||!Array.isArray(m.files))return null;for(const f of m.files){const p=path.join(dir,safeRelative(f.target));if(!fs.existsSync(p))return null;const b=fs.readFileSync(p);if(!b.length)return null;if(f.sha256&&hash(b)!==f.sha256)return null}return m}catch{return null}}
// The active hot update checked once, not at every file the window asks for: verifyRuntime reads and hashes all its files
// (222 files, ~12 MB) — at each of the ~30 files of every tab it held the main process, and the database with it, for
// seconds (the engineer, 07.11.2026 «Сам хром быстрее работает»). Checked again when the update folder changes.
let activeKnown=false,activeCache=null;
function forgetActive(){activeKnown=false;activeCache=null}
function activeRuntime(){if(activeKnown)return activeCache;const m=verifyRuntime();activeCache=m&&compare(m.version,app.getVersion())>0?m:null;activeKnown=true;return activeCache}
function recoverInterruptedUpdate(){forgetActive();if(verifyRuntime(current()))return;const m=verifyRuntime(previous());if(!m||compare(m.version,app.getVersion())<=0)return;fs.rmSync(current(),{recursive:true,force:true});fs.renameSync(previous(),current())}
function promoteRuntime(){forgetActive();if(!verifyRuntime(stage()))throw new Error("Hot-update повреждён");const hadCurrent=fs.existsSync(current());if(hadCurrent){fs.rmSync(previous(),{recursive:true,force:true});fs.renameSync(current(),previous())}try{fs.renameSync(stage(),current());if(!verifyRuntime(current()))throw new Error("Hot-update повреждён при переключении")}catch(error){fs.rmSync(current(),{recursive:true,force:true});if(hadCurrent)fs.renameSync(previous(),current());throw error}}
function cleanupStaleRuntime(){forgetActive();recoverInterruptedUpdate();const m=readManifest();if(m&&compare(m.version,app.getVersion())<=0){try{fs.rmSync(current(),{recursive:true,force:true})}catch{}}try{fs.rmSync(stage(),{recursive:true,force:true})}catch{}}
function installedVersion(){const m=activeRuntime();return m?m.version:app.getVersion()}
function resolveFile(rel){const safe=safeRelative(rel),m=activeRuntime();if(m){const p=path.join(current(),safe);if(fs.existsSync(p))return p}return path.join(app.getAppPath(),safe)}
// Commit and manifest without api.github.com (the engineer 13.12.2026: «Не удалось обновить программу … update:check:
// HTTP 403»): the API answers 60 requests an hour to an internet address without a key, and an address shared by many
// (the provider's) runs out of them — the check failed with 403. The branch head comes from the git refs of github.com,
// the manifest from raw.githubusercontent.com at that commit (neither counts against that limit); the API only when
// both fail.
function refsCommit(){return request(`https://github.com/${OWNER}/${REPO}.git/info/refs?service=git-upload-pack`).then(b=>{const t=b.toString("latin1"),want="refs/heads/"+BRANCH;for(const line of t.split("\n")){const m=/([0-9a-f]{40}) (refs\/heads\/[^\s\0]+)/.exec(line);if(m&&m[2]===want)return m[1]}return""})}
async function headCommit(){try{const c=await refsCommit();if(c)return c}catch(_e){}
 try{const c=await request(`https://api.github.com/repos/${OWNER}/${REPO}/commits/${encodeURIComponent(BRANCH)}?t=${Date.now()}`,true);if(/^[0-9a-f]{40}$/.test(c?.sha||""))return c.sha}catch(_e){}return""}
async function readLatest(commit){let err=null;
 try{return JSON.parse((await request(`https://raw.githubusercontent.com/${OWNER}/${REPO}/${commit||encodeURIComponent(BRANCH)}/hot/latest.json?t=${Date.now()}`)).toString("utf8"))}catch(e){err=e}
 try{const meta=await request(`https://api.github.com/repos/${OWNER}/${REPO}/contents/hot/latest.json?ref=${encodeURIComponent(commit||BRANCH)}&t=${Date.now()}`,true);if(!meta?.content)throw new Error("Manifest обновления не получен");return JSON.parse(Buffer.from(meta.content.replace(/\s/g,""),"base64").toString("utf8"))}catch(e){throw err||e}}
async function check(){available=null;
// One commit for the manifest and every file: raw.githubusercontent.com caches a branch for minutes, a commit never changes.
const commit=await headCommit();const m=await readLatest(commit);if(!m?.version||!Array.isArray(m.files))throw new Error("Manifest обновления имеет неверный формат");const local=installedVersion(),info={baseVersion:app.getVersion(),installedVersion:local,remoteVersion:m.version};if(compare(m.version,local)>0){available={...m,commit};events.emit("update-available",{...info,version:m.version,size:m.files.reduce((s,f)=>s+(Number(f.size)||0),0)});return{updateInfo:{version:m.version},diagnostics:info}}events.emit("update-not-available",{...info,version:local});return{updateInfo:{version:local},diagnostics:info}}
async function downloadUpdate(){if(!available){await check();if(!available)throw new Error("Обновление не найдено")}const dir=stage();fs.rmSync(dir,{recursive:true,force:true});fs.mkdirSync(dir,{recursive:true});const verified=[];let done=0;const previous=activeRuntime();if(previous){for(const f of previous.files){const target=safeRelative(f.target),src=path.join(current(),target),dest=path.join(dir,target);if(fs.existsSync(src)){fs.mkdirSync(path.dirname(dest),{recursive:true});fs.copyFileSync(src,dest)}}}for(const f of available.files){const source=safeRelative(f.source),target=safeRelative(f.target);const b=await request(`https://raw.githubusercontent.com/${OWNER}/${REPO}/${available.commit||BRANCH}/${source}?t=${Date.now()}`);if(!b.length)throw new Error(`Пустой файл: ${target}`);if(Number.isFinite(Number(f.size))&&Number(f.size)>0&&b.length!==Number(f.size))throw new Error(`Размер файла обновления не совпадает: ${target}`);if(f.sha256&&hash(b)!==f.sha256)throw new Error(`Контрольная сумма файла обновления не совпадает: ${target}`);const dest=path.join(dir,target);fs.mkdirSync(path.dirname(dest),{recursive:true});fs.writeFileSync(dest,b);verified.push({source:f.source,target:f.target,size:b.length,sha256:hash(b)});done+=b.length;events.emit("download-progress",{percent:Math.round((verified.length/available.files.length)*100),transferred:done,total:done,bytesPerSecond:0})}fs.writeFileSync(manifestFile(dir),JSON.stringify({version:available.version,installedAt:new Date().toISOString(),files:verified},null,2));if(!verifyRuntime(dir))throw new Error("Hot-update повреждён");promoteRuntime();events.emit("update-downloaded",{version:available.version});return[current()]}
function install(){app.relaunch();app.exit(0)}
cleanupStaleRuntime();
module.exports={branch:()=>BRANCH,check,download:downloadUpdate,install,updater:events,currentDir:current,installedVersion,verifyRuntime,resolveFile,cleanupStaleRuntime};
