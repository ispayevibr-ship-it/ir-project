"use strict";
/*
 * Исходящие письма объекта: текст из редактора программы (HTML окна) → абзацы с жирным, курсивом, подчёркиванием,
 * списками и выравниванием → письмо на бланке в Word (.docx, без пакетов — ZIP из executive-docs.js) или HTML для PDF
 * (печатает главный процесс). Бланк: логотип и название компании, реквизиты; исходящий номер и дата, адресат справа,
 * заголовок, текст, подпись (должность — ФИО), исполнитель.
 */
(function(root){
 const ENT={amp:"&",lt:"<",gt:">",quot:'"',apos:"'",nbsp:"\u00a0",laquo:"«",raquo:"»",mdash:"—",ndash:"–",hellip:"…",bull:"•",deg:"°",times:"×",laquo2:"«"};
 const decode=s=>String(s).replace(/&(#x[0-9a-f]+|#\d+|[a-z0-9]+);/gi,(m,k)=>k[0]==="#"?String.fromCodePoint(k[1]==="x"||k[1]==="X"?parseInt(k.slice(2),16):Number(k.slice(1))):ENT[k.toLowerCase()]??m);
 const BLOCK=new Set(["p","div","li","h1","h2","h3","h4","h5","h6","blockquote","pre","tr","table"]);
 const attr=(a,name)=>{const m=new RegExp(name+'\\s*=\\s*("([^"]*)"|\'([^\']*)\'|([^\\s>]+))',"i").exec(a||"");return m?decode(m[2]??m[3]??m[4]??""):""};
 const styleOf=a=>{const s=attr(a,"style").toLowerCase(),o={};
  const al=/text-align\s*:\s*(left|center|right|justify|start|end)/.exec(s)?.[1]||attr(a,"align").toLowerCase();
  if(al)o.align=al==="justify"?"both":al==="start"?"left":al==="end"?"right":al;
  if(/font-weight\s*:\s*(bold|[6-9]00)/.test(s))o.b=true;else if(/font-weight\s*:\s*(normal|[1-4]00)/.test(s))o.b=false;
  if(/font-style\s*:\s*italic/.test(s))o.i=true;
  if(/text-decoration[^;]*underline/.test(s))o.u=true;
  const va=/vertical-align\s*:\s*(top|middle|bottom)/.exec(s)?.[1]||attr(a,"valign").toLowerCase();
  if(va==="top"||va==="middle"||va==="bottom")o.valign=va;
  return o};
 // Ширины столбцов таблицы в процентах (инженер 03.12.2026 «уменьшать столбцы в ширине»): <col style="width:N%">.
 const colPct=a=>{const w=/width\s*:\s*([\d.]+)\s*%/.exec(attr(a,"style").toLowerCase())?.[1]||/^([\d.]+)%$/.exec(attr(a,"width").trim())?.[1];const v=Number(w);return v>0&&v<=100?v:0};
 // Ширины по числу столбцов: сумма 100, без ширины — поровну, не уже 3 %.
 function colWidths(b){
  const n=Math.max(1,...b.rows.map(r=>r.length)),c=(b.cols||[]).slice(0,n);
  if(c.length<n||c.some(v=>!(v>0)))return Array(n).fill(100/n);
  const sum=c.reduce((x,y)=>x+y,0),w=c.map(v=>Math.max(3,v*100/sum)),s2=w.reduce((x,y)=>x+y,0);
  return w.map(v=>Math.round(v*100/s2*100)/100)}
 // HTML редактора → [{align, list:"ul"|"ol"|null, num, level, runs:[{text,b,i,u}|{br:true}]}].
 // Таблица (инженер 03.12.2026 «в исх письма таблицы надо добавить») — блок {table:true, rows:[[{align,runs}]]}.
 const tblBlock=t=>{const rows=t.rows.filter(r=>r.length),b={table:true,rows,runs:[],list:null,align:""},n=Math.max(1,...rows.map(r=>r.length));
  if(t.cols.length>=n&&t.cols.slice(0,n).every(v=>v>0))b.cols=colWidths({rows,cols:t.cols});return b};
 function blocksFromHtml(html){
  const blocks=[],stack=[],lists=[];let cur=null,tbl=null;
  const fmt=()=>{const f={b:false,i:false,u:false};for(const s of stack){if(s.b!=null)f.b=s.b;if(s.i)f.i=true;if(s.u)f.u=true}return f};
  const alignNow=()=>{for(let k=stack.length-1;k>=0;k--)if(stack[k].align)return stack[k].align;return""};
  const close=()=>{if(cur){blocks.push(cur);cur=null}};
  const open=(extra={})=>{close();const l=lists[lists.length-1];cur={align:alignNow(),list:null,runs:[],...extra};if(extra.li&&l){cur.list=l.type;cur.num=++l.n;cur.level=lists.length-1}delete cur.li};
  const re=/<!--[\s\S]*?-->|<\/?([a-zA-Z][a-zA-Z0-9]*)([^>]*)>|([^<]+)/g;let m;
  while((m=re.exec(String(html||"")))){
   if(m[3]!=null){const t=decode(m[3]).replace(/[\r\n\t]+/g," ");if(!t)continue;
    if(tbl){if(tbl.cell){const f=fmt();if(tbl.cell.th)f.b=true;tbl.cell.runs.push({text:t,...f})}continue}
    if(!cur){if(!t.trim())continue;open()}cur.runs.push({text:t,...fmt()});continue}
   if(!m[1])continue;
   const tag=m[1].toLowerCase(),end=m[0][1]==="/",a=m[2]||"";
   if(tag==="style"||tag==="script"){if(!end){const stop=new RegExp("</"+tag+"\\s*>","i");stop.lastIndex=re.lastIndex;const rest=String(html).slice(re.lastIndex),k=rest.search(stop);re.lastIndex+=k<0?rest.length:k}continue}
   if(tbl){
    if(tag==="table"){if(end){if(--tbl.depth<=0){blocks.push(tblBlock(tbl));tbl=null}}else tbl.depth++;continue}
    if(tbl.depth>1)continue;
    if(tag==="col"){if(!end)tbl.cols.push(colPct(a));continue}
    if(tag==="colgroup")continue;
    if(tag==="tr"){if(!end)tbl.rows.push([]);tbl.cell=null;continue}
    if(tag==="td"||tag==="th"){if(end){tbl.cell=null;continue}if(!tbl.rows.length)tbl.rows.push([]);{const st=styleOf(a);tbl.cell={align:st.align||"",runs:[],th:tag==="th"};if(st.valign&&st.valign!=="top")tbl.cell.valign=st.valign}tbl.rows[tbl.rows.length-1].push(tbl.cell);continue}
    if(!tbl.cell)continue;
    if(tag==="br"){tbl.cell.runs.push({br:true});continue}
    if(!end&&BLOCK.has(tag)&&tbl.cell.runs.length)tbl.cell.runs.push({br:true});
   }
   if(tag==="table"&&!end&&!tbl){close();tbl={rows:[],cols:[],cell:null,depth:1};continue}
   if(tag==="br"){if(!cur)open();cur.runs.push({br:true});continue}
   if(tag==="ul"||tag==="ol"){if(end){lists.pop();close()}else{close();lists.push({type:tag,n:0})}continue}
   if(end){
    for(let k=stack.length-1;k>=0;k--)if(stack[k].tag===tag){stack.splice(k);break}
    if(BLOCK.has(tag)&&!tbl)close();continue}
   if(/\/\s*$/.test(a))continue;
   const st=styleOf(a),fx={tag,...st};
   if(tag==="b"||tag==="strong"||/^h\d$/.test(tag))fx.b=true;if(tag==="i"||tag==="em")fx.i=true;if(tag==="u"||tag==="ins")fx.u=true;
   stack.push(fx);
   if(BLOCK.has(tag)&&!tbl&&tag!=="table"&&tag!=="tr")open({li:tag==="li"});
  }
  if(tbl)blocks.push(tblBlock(tbl));
  close();
  // Ячейка таблицы: те же правила, что у абзаца (без лишних переводов строки, соседние куски слиты).
  const cells=blocks.filter(b=>b.table).flatMap(b=>b.rows.flat());
  for(const c of cells){delete c.th;while(c.runs.length&&c.runs[0].br)c.runs.shift()}
  // Пустые строки редактора (<div><br></div>) — пустые абзацы; перевод строки в конце абзаца лишний.
  for(const b of [...blocks.filter(b=>!b.table),...cells]){while(b.runs.length&&b.runs[b.runs.length-1].br&&b.runs.some(r=>!r.br))b.runs.pop();if(b.runs.every(r=>r.br||!r.text.trim()))b.runs=[]}
  // Слить соседние куски одного вида.
  for(const b of [...blocks.filter(b=>!b.table),...cells]){const out=[];for(const r of b.runs){const p=out[out.length-1];if(p&&!p.br&&!r.br&&p.b===r.b&&p.i===r.i&&p.u===r.u)p.text+=r.text;else out.push({...r})}b.runs=out}
  // Пустые строки в начале и в конце не нужны.
  while(blocks.length&&!blocks[0].runs.length&&!blocks[0].list&&!blocks[0].table)blocks.shift();while(blocks.length&&!blocks[blocks.length-1].runs.length&&!blocks[blocks.length-1].list&&!blocks[blocks.length-1].table)blocks.pop();
  return blocks
 }
 const cellText=c=>c.runs.map(r=>r.br?" ":r.text).join("").trim();
 const plain=blocks=>blocks.map(b=>b.table?b.rows.map(r=>r.map(cellText).join(" | ")).join("\n"):(b.list?(b.list==="ol"?b.num+". ":"• "):"")+b.runs.map(r=>r.br?"\n":r.text).join("")).join("\n");
 const textToBlocks=text=>String(text||"").split(/\r?\n/).map(l=>({align:"",list:null,runs:l.trim()?[{text:l,b:false,i:false,u:false}]:[]}));
 const ruDate=d=>{const m=/^(\d{4})-(\d{2})-(\d{2})/.exec(String(d||""));return m?`${m[3]}.${m[2]}.${m[1]}`:String(d||"")};
 const numberText=L=>{const n=String(L.number||"").trim();return"№ "+(n||"____")+" от "+(L.date?ruDate(L.date)+" г.":"«___» ________ 20__ г.")};
 // «С уважением,» перед подписью — если текст письма сам им не кончается.
 const needClosing=L=>(L.sign_position||L.sign_name)&&!/уважением/i.test((L.blocks||[]).slice(-3).map(b=>b.runs.map(r=>r.text||"").join("")).join(" "));
 const replyText=L=>L.reply_number||L.reply_date?"На № "+(L.reply_number||"____")+(L.reply_date?" от "+ruDate(L.reply_date)+" г.":""):"";
 const lines=v=>String(v||"").split(/\r?\n/).map(s=>s.trim()).filter(Boolean);
 // Адресат — строки как в поле «Кому», пустая строка тоже остаётся (инженер 03.12.2026 «отступ оставить … чтобы на след строке было»).
 const toLines=v=>{const a=String(v||"").split(/\r?\n/).map(s=>s.trim());while(a.length&&!a[0])a.shift();while(a.length&&!a[a.length-1])a.pop();return a};
 // Строки шапки: пустая строка внутри — отступ (как в бланке компании).
 const blockLines=v=>{const a=String(v||"").split(/\r?\n/).map(s=>s.trim());while(a.length&&!a[0])a.shift();while(a.length&&!a[a.length-1])a.pop();return a};
 // Реквизиты бланка в две колонки (с трёх строк): слева адрес и связь, справа банк и коды.
 // Должность подписанта с фирмой-отправителем: «Директор ТОО «А-Темир Строй»» (инженер 03.12.2026 «в бланке»);
 // фирма — компания в профиле программы, не дописывается, если в должности уже есть.
 const firmKey=v=>String(v||"").toLowerCase().replace(/[«»"'\s]+/g," ").replace(/^\s*(тоо|ао|ип|ооо)\s+/,"").trim();
 const signLines=(L,head)=>{const a=lines(L.sign_position),f=String(head?.sender||"").trim().replace(/"([^"]*)"/g,"«$1»");
  if(!a.length||!f)return a;const k=firmKey(f);if(k&&a.some(l=>firmKey(l).includes(k)))return a;a[a.length-1]+=" "+f;return a};
 // Объект и договор письма: строки под номером.
 const aboutLines=L=>[L.object_name?["Объект:",L.object_name]:null,L.contract?["Договор:",L.contract]:null].filter(Boolean);

 // QR-подпись (инженер 03.12.2026): код текста — SHA-256 этого текста письма; на письме и на странице проверки —
 // первые 12 знаков группами «AB12-CD34-EF56». Меняется номер, дата, адресат, тема, текст или подписант — меняется код.
 const canonText=d=>["Исх. "+String(d.number||"").trim(),String(d.date||""),"На "+String(d.reply_number||"").trim()+" "+String(d.reply_date||""),lines(d.to).join(" / "),
  String(d.object_name||"").trim(),String(d.contract||"").trim(),String(d.title||"").trim(),plain(d.blocks||blocksFromHtml(d.html||"")).replace(/[ \t\u00a0]+/g," ").trim(),
  lines(d.sign_position).join(" / "),String(d.sign_name||"").trim()].join("\n");
 // SHA-256 без пакетов (crypto.subtle есть не на каждой странице окна).
 function sha256(text){
  const K=[0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2];
  const bytes=typeof TextEncoder!=="undefined"?[...new TextEncoder().encode(String(text))]:[...Buffer.from(String(text),"utf8")],len=bytes.length;
  bytes.push(0x80);while(bytes.length%64!==56)bytes.push(0);const bits=len*8;for(let i=7;i>=0;i--)bytes.push(i>=4?Math.floor(bits/2**(8*i))&255:(bits>>>(8*i))&255);
  const H=[0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19],W=new Array(64),r=(x,n)=>(x>>>n)|(x<<(32-n));
  for(let o=0;o<bytes.length;o+=64){
   for(let i=0;i<16;i++)W[i]=(bytes[o+4*i]<<24)|(bytes[o+4*i+1]<<16)|(bytes[o+4*i+2]<<8)|bytes[o+4*i+3];
   for(let i=16;i<64;i++){const a=W[i-15],b=W[i-2];W[i]=(W[i-16]+(r(a,7)^r(a,18)^(a>>>3))+W[i-7]+(r(b,17)^r(b,19)^(b>>>10)))|0}
   let [a,b,c,d,e,f,g,h]=H;
   for(let i=0;i<64;i++){const t1=(h+(r(e,6)^r(e,11)^r(e,25))+((e&f)^(~e&g))+K[i]+W[i])|0,t2=((r(a,2)^r(a,13)^r(a,22))+((a&b)^(a&c)^(b&c)))|0;h=g;g=f;f=e;e=(d+t1)|0;d=c;c=b;b=a;a=(t1+t2)|0}
   H[0]=(H[0]+a)|0;H[1]=(H[1]+b)|0;H[2]=(H[2]+c)|0;H[3]=(H[3]+d)|0;H[4]=(H[4]+e)|0;H[5]=(H[5]+f)|0;H[6]=(H[6]+g)|0;H[7]=(H[7]+h)|0}
  return H.map(x=>(x>>>0).toString(16).padStart(8,"0")).join("")
 }
 const textCode=h=>String(h||"").slice(0,12).toUpperCase().replace(/(.{4})(?=.)/g,"$1-");
  // Адрес проверки без «https://» и без переноса по дефису: «r.a-ts.kz/p/» и код — каждая часть неразрывно (инженер 04.12.2026: перенос «r.a-» / «ts.kz» терял дефис).
  const qrAddr=u=>{const s=String(u||"").replace(/^https?:\/\//,"");const i=s.lastIndexOf("/")+1;return i>0&&i<s.length?[s.slice(0,i),s.slice(i)]:[s]};
 const qrSvg=q=>q?.matrix?(root.irQr||(typeof require==="function"?require("./qr-code"):null))?.svg(q.matrix,{border:2}):"";

 // ---- HTML для PDF ----
 const esc=v=>String(v??"").replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
 const ALIGN={left:"left",center:"center",right:"right",both:"justify"};
 // Почта и сайт в тексте письма — настоящие ссылки: «a-ts.kz» без https просмотрщик PDF открывал как файл рядом (инженер 03.12.2026).
 const LINK_RE=/([\w.+-]+@[\w-]+(?:\.[\w-]+)+)|((?:https?:\/\/)?(?:www\.)?(?:[a-zа-яё0-9-]+\.)+(?:kz|ru|com|org|net|рф|қаз)(?:\/[^\s<>"]*)?)(?![\w@])/gi;
 function linkText(v){const s=String(v??"");let out="",i=0;s.replace(LINK_RE,(m,mail,url,at)=>{out+=esc(s.slice(i,at));i=at+m.length;const t=m.replace(/[.,;:)]+$/,""),tail=m.slice(t.length);
  const href=mail?"mailto:"+t:/^https?:/i.test(t)?t:"https://"+t;out+=`<a href="${esc(href)}">${esc(t)}</a>`+esc(tail);return m});return out+esc(s.slice(i))}
 function blocksHtml(blocks){
  const out=[];let list=null;
  const runs=b=>b.runs.map(r=>{if(r.br)return"<br>";let t=linkText(r.text);if(r.u)t="<u>"+t+"</u>";if(r.i)t="<i>"+t+"</i>";if(r.b)t="<b>"+t+"</b>";return t}).join("")||"&nbsp;";
  for(const b of blocks){
   if(b.table){if(list){out.push(`</${list}>`);list=null}
    const cg=b.cols?`<colgroup>${colWidths(b).map(w=>`<col style="width:${w}%">`).join("")}</colgroup>`:"";
    out.push(`<table class="lt">${cg}${b.rows.map(r=>`<tr>${r.map(c=>`<td style="text-align:${ALIGN[c.align]||"left"}${c.valign?";vertical-align:"+c.valign:""}">${runs(c)}</td>`).join("")}</tr>`).join("")}</table>`);continue}
   if(b.list){if(list!==b.list){if(list)out.push(`</${list}>`);out.push(`<${b.list}>`);list=b.list}out.push(`<li style="text-align:${ALIGN[b.align]||"justify"}">${runs(b)}</li>`);continue}
   if(list){out.push(`</${list}>`);list=null}
   out.push(`<p style="text-align:${ALIGN[b.align]||"justify"}">${runs(b)}</p>`)}
  if(list)out.push(`</${list}>`);
  return out.join("")
 }
 function toHtml(L,head={}){
  const logo=head.logo?.url?`<img class="logo" src="${esc(head.logo.url)}" alt="">`:"";
  // Шапка бланка как у писем компании: слева по-русски, по центру логотип, справа по-казахски; черта; реквизиты.
  const left=blockLines(head.org),right=blockLines(head.orgKz),details=lines(head.details);
  const side=(list,cls)=>`<div class="${cls}">${list.map(l=>`<div>${l?esc(l):"&nbsp;"}</div>`).join("")}</div>`;
  const blank=left.length||right.length||details.length||logo?`<div class="blank"><div class="hd">${side(left,"sl")}<div class="lg">${logo}</div>${side(right,"sr")}</div>${details.length?`<div class="det">${details.map(linkText).join("<br>")}</div>`:""}</div>`:"";
  const about=aboutLines(L);
  const sign=L.sign_position||L.sign_name?`<table class="sign"><tr><td>${signLines(L,head).map(esc).join("<br>")}</td><td class="r">${esc(L.sign_name||"")}</td></tr></table>`:"";
  const ex=lines(L.executor);
  // QR-подпись — вверху первой страницы слева от адресата, на свободном месте: всегда на первом листе и не уходит на второй
  // (инженер 04.12.2026 «qr код … чтобы был всегда», «а не на второй если места не хватает», выбрал пример 2).
  const qr=L.qr?.url?`<div class="qr"><div class="qi">${qrSvg(L.qr)}</div><div class="qt"><b>QR-подпись</b>Проверка:<br>${qrAddr(L.qr.url).map(x=>`<span class="qu">${esc(x)}</span>`).join("<wbr>")}<br>Код текста: <b class="qc">${esc(textCode(L.qr.hash))}</b></div></div>`:"";
  return`<!doctype html><html lang="ru"><head><meta charset="utf-8"><title>${esc(L.title||"Письмо")}</title><style>
@page{size:A4;margin:15mm 15mm 18mm 25mm}
body{margin:0;font:12pt/1.4 "Times New Roman",Times,serif;color:#000}
.blank{margin-bottom:9mm}
.hd{display:grid;grid-template-columns:1fr auto 1fr;align-items:center;gap:6mm;padding-bottom:2mm;border-bottom:1.5px solid #000}
.sl,.sr{font-size:10.5pt;line-height:1.25;font-weight:bold}.sr{text-align:right}
.lg{text-align:center}.blank .logo{display:block;max-height:27mm;max-width:50mm;object-fit:contain}
.det{margin-top:1.5mm;text-align:center;font-size:10pt;line-height:1.3}
.top{margin-bottom:16px}
.num{font-size:11pt;margin-top:5mm}.num .no{font-weight:bold;text-decoration:underline}.closing{margin-top:22px;font-weight:bold;text-indent:0}.sign td{font-weight:bold}.num .ab{margin-top:2mm;font-size:10pt}.to{margin-left:auto;max-width:105mm;text-align:right;white-space:pre-line}
h1{font-size:12pt;text-align:center;margin:6px 0 12px}
a{color:inherit;text-decoration:none}p{margin:0 0 4px;text-indent:12.5mm}table.lt{width:100%;table-layout:fixed;border-collapse:collapse;margin:4px 0 8px;page-break-inside:auto}table.lt td{border:1px solid #000;padding:2px 5px;vertical-align:top;overflow-wrap:break-word;text-indent:0;font-size:11pt}table.lt tr{page-break-inside:avoid}li p,li{text-indent:0}ul,ol{margin:0 0 4px;padding-left:12.5mm}
.sign{width:100%;margin-top:8px;border-collapse:collapse}.sign td{vertical-align:bottom;padding:0}.sign .r{text-align:right;white-space:nowrap}
.ex{margin-top:30px;font-size:9pt;line-height:1.3}
.tq{position:relative;min-height:21mm}.qr{position:absolute;left:0;top:0;width:62mm;display:flex;gap:2.5mm;align-items:flex-start}.qi{flex:none;width:20mm;height:20mm}.qi svg{display:block;width:100%;height:100%}.qt{font-size:7.5pt;line-height:1.3;color:#222}.qu{white-space:nowrap}.qt>b{display:block;font-size:8pt}.qc{font-family:Consolas,monospace;letter-spacing:.04em}
</style></head><body>${blank}<div class="top">${qr?`<div class="tq">${qr}`:""}<div class="to">${toLines(L.to).map(x=>x?esc(x):"&nbsp;").join("\n")}</div>${qr?"</div>":""}<div class="num"><span class="no">${esc(numberText(L))}</span>${replyText(L)?"<br>"+esc(replyText(L)):""}${about.length?`<div class="ab">${about.map(([k,v])=>"<b>"+esc(k)+"</b> "+esc(v)).join("<br>")}</div>`:""}</div></div>
${L.title?`<h1>${esc(L.title)}</h1>`:""}${blocksHtml(L.blocks||[])}${needClosing(L)?'<p class="closing">С уважением,</p>':""}${sign}${ex.length?`<div class="ex">${ex.map((x,i)=>(i?"":"Исполнитель: ")+esc(x)).join("<br>")}</div>`:""}</body></html>`
 }

 // ---- Word ----
 const xml=v=>String(v??"").replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c])).replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g,"");
 const run=(text,o={})=>`<w:r><w:rPr>${o.font?`<w:rFonts w:ascii="${o.font}" w:hAnsi="${o.font}" w:cs="${o.font}"/>`:""}${o.b?"<w:b/>":""}${o.i?"<w:i/>":""}${o.u?'<w:u w:val="single"/>':""}${o.color?`<w:color w:val="${o.color}"/>`:""}${o.sz?`<w:sz w:val="${o.sz}"/><w:szCs w:val="${o.sz}"/>`:""}</w:rPr><w:t xml:space="preserve">${xml(text)}</w:t></w:r>`;
 const brRun='<w:r><w:br/></w:r>';
 const para=(inner,o={})=>`<w:p><w:pPr>${o.keep?"<w:keepNext/>":""}<w:spacing w:before="${o.before||0}" w:after="${o.after??60}"/>${o.ind?`<w:ind ${o.ind}/>`:""}<w:jc w:val="${o.jc||"both"}"/></w:pPr>${inner}</w:p>`;
 const cell=(inner,w,o={})=>`<w:tc><w:tcPr><w:tcW w:w="${w}" w:type="dxa"/>${o.v?`<w:vAlign w:val="${o.v}"/>`:""}</w:tcPr>${inner||"<w:p/>"}</w:tc>`;
 const table=(cols,rows,o={})=>`<w:tbl><w:tblPr><w:tblW w:w="${cols.reduce((s,x)=>s+x,0)}" w:type="dxa"/><w:tblLayout w:type="fixed"/><w:tblBorders>${["top","left","right","insideH","insideV"].map(k=>`<w:${k} w:val="nil"/>`).join("")}<w:bottom w:val="${o.line?"single":"nil"}" w:sz="12" w:space="0" w:color="000000"/></w:tblBorders><w:tblCellMar><w:left w:w="0" w:type="dxa"/><w:right w:w="0" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid>${cols.map(w=>`<w:gridCol w:w="${w}"/>`).join("")}</w:tblGrid>${rows.map(r=>`<w:tr>${r.map((c,i)=>cell(c,cols[i],o)).join("")}</w:tr>`).join("")}</w:tbl>`;
 const WIDTH=9638;// A4 без полей 25 + 15 мм, в twips
 function pictureXml(logo,media,hMm=22,wMm=45,label="Логотип",base="logo"){
  const n=media.length+1,id="rIdImg"+n,ext=logo.type==="image/jpeg"?"jpeg":"png",h=Math.round(hMm/25.4*914400),w=Math.round(h/Math.max(.1,logo.ratio||1));
  const cx=Math.min(w,Math.round(wMm/25.4*914400)),cy=Math.round(cx*(logo.ratio||1));
  media.push({id,name:`${base}${n}.${ext}`,data:logo.data});
  return`<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${n}" name="${label}"/><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="${n}" name="${base}${n}.${ext}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${id}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`
 }
 const JC={left:"left",center:"center",right:"right",both:"both"};
 // Таблица письма в Word: сетка в одну линию, столбцы по ширинам редактора (без них — поровну) на ширину текста.
 const VALIGN={middle:"center",bottom:"bottom"};
 function gridTable(b){
  const pc=colWidths(b),n=pc.length,ws=pc.map(p=>Math.floor(WIDTH*p/100)),line='w:val="single" w:sz="4" w:space="0" w:color="000000"';
  const tr=r=>{const cs=[...r];while(cs.length<n)cs.push({runs:[],align:""});
   return`<w:tr><w:trPr><w:cantSplit/></w:trPr>${cs.map((c,i)=>`<w:tc><w:tcPr><w:tcW w:w="${ws[i]}" w:type="dxa"/>${VALIGN[c.valign]?`<w:vAlign w:val="${VALIGN[c.valign]}"/>`:""}</w:tcPr>${para(c.runs.map(x=>x.br?brRun:run(x.text,{...x,sz:22})).join(""),{jc:JC[c.align]||"left",after:0})}</w:tc>`).join("")}</w:tr>`};
  return`<w:tbl><w:tblPr><w:tblW w:w="${ws.reduce((x,y)=>x+y,0)}" w:type="dxa"/><w:tblLayout w:type="fixed"/><w:tblBorders>${["top","left","bottom","right","insideH","insideV"].map(k=>`<w:${k} ${line}/>`).join("")}</w:tblBorders><w:tblCellMar><w:left w:w="85" w:type="dxa"/><w:right w:w="85" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid>${ws.map(w=>`<w:gridCol w:w="${w}"/>`).join("")}</w:tblGrid>${b.rows.map(tr).join("")}</w:tbl>`
 }
 function documentXml(L,head={},media=[]){
  const body=[];
  const left=blockLines(head.org),right=blockLines(head.orgKz),details=lines(head.details),logo=head.logo?.data?.length?head.logo:null;
  if(left.length||right.length||details.length||logo){
   // Шапка: слева по-русски, по центру логотип, справа по-казахски; снизу черта; под ней реквизиты по центру.
   const sideW=3700,midW=WIDTH-2*sideW;
   const side=(list,jc)=>list.map(l=>l?para(run(l,{b:true,sz:21}),{jc,after:0}):para("",{jc,after:0})).join("")||"<w:p/>";
   // Логотип не шире средней колонки (было до 50 мм при колонке ~39 мм — налезал на казахский текст и обрезался в Word, инженер 03.12.2026 «в ворде криво шапка»).
   const mid=logo?para(pictureXml(logo,media,27,midW/1440*25.4-2),{jc:"center",after:0}):"<w:p/>";
   body.push(table([sideW,midW,sideW],[[side(left,"left"),mid,side(right,"right")]],{line:true,v:"center"}));
   for(const l of details)body.push(para(run(l,{sz:20}),{jc:"center",after:0,before:l===details[0]?60:0}));
   body.push(para("",{after:240}))}
  const reply=replyText(L);
  // Сверху справа — кому (инженер, 30.11.2026: как в письмах компании), под ним номер, «на №», объект и договор.
  const qrOn=L.qr?.url&&L.qr.png?.length,toPs=toLines(L.to).map(l=>para(l?run(l):"",{jc:"right",after:0}));
  // QR-подпись — слева от адресата, всегда на первой странице (инженер 04.12.2026, пример 2).
  if(qrOn){const img=para(pictureXml({data:L.qr.png,type:"image/png",ratio:1},media,20,20,"QR-подпись","qr"),{jc:"left",after:0});
   const txt=para(run("QR-подпись",{b:true,sz:16}),{jc:"left",after:20})+para(run("Проверка:",{sz:15}),{jc:"left",after:0})+qrAddr(L.qr.url).map((x,i,a)=>para(run(x,{sz:15}),{jc:"left",after:i===a.length-1?20:0})).join("")+para(run("Код текста: ",{sz:15})+run(textCode(L.qr.hash),{sz:16,b:true,font:"Consolas"}),{jc:"left",after:0});
   body.push(table([1300,2300,WIDTH-3600],[[img,txt,toPs.join("")||"<w:p/>"]],{v:"top"}))}
  else body.push(...toPs);
  body.push(para(run(numberText(L),{sz:22,b:true,u:true}),{jc:"left",after:0,before:toLines(L.to).length?280:0}));
  if(reply)body.push(para(run(reply,{sz:22}),{jc:"left",after:0}));
  aboutLines(L).forEach(([k,v],i)=>body.push(para(run(k+" ",{sz:20,b:true})+run(v,{sz:20}),{jc:"left",after:0,before:i?0:100})));
  body.push(para("",{after:200}));
  if(L.title)body.push(para(run(L.title,{b:true}),{jc:"center",after:200}));
  for(const b of L.blocks||[]){
   if(b.table){body.push(gridTable(b));body.push(para("",{after:60}));continue}
   const inner=b.runs.map(r=>r.br?brRun:run(r.text,r)).join("");
   if(b.list){const mark=b.list==="ol"?b.num+".":"•",left=709+360*(b.level||0);
    body.push(para(run(mark+"\t")+inner,{jc:JC[b.align]||"both",ind:`w:left="${left}" w:hanging="360"`}))}
   else body.push(para(inner,{jc:JC[b.align]||"both",ind:'w:firstLine="709"'}))}
  if(L.sign_position||L.sign_name){
   body.push(para("",{after:300}));
   if(needClosing(L))body.push(para(run("С уважением,",{b:true}),{jc:"left",after:60}));
   body.push(table([5600,WIDTH-5600],[[signLines(L,head).map(l=>para(run(l,{b:true}),{jc:"left",after:0})).join("")||"<w:p/>",para(run(L.sign_name||"",{b:true}),{jc:"right",after:0})]],{v:"bottom"}))}
  const ex=lines(L.executor);if(ex.length){body.push(para("",{after:480}));ex.forEach((l,i)=>body.push(para(run((i?"":"Исполнитель: ")+l,{sz:18}),{jc:"left",after:0})))}
  return`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><w:body>${body.join("")}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="850" w:right="850" w:bottom="1020" w:left="1418" w:header="567" w:footer="567" w:gutter="0"/></w:sectPr></w:body></w:document>`
 }
 const STYLES='<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:cs="Times New Roman" w:eastAsia="Times New Roman"/><w:sz w:val="24"/><w:szCs w:val="24"/><w:lang w:val="ru-RU"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="60" w:line="276" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style></w:styles>';
 function docxFiles(L,head={}){
  const media=[],doc=documentXml(L,head,media);
  return[
   ["[Content_Types].xml",'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Default Extension="jpeg" ContentType="image/jpeg"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>'],
   ["_rels/.rels",'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>'],
   ["docProps/core.xml",`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>${xml(L.title||"Письмо")}</dc:title><dc:creator>IR Project</dc:creator></cp:coreProperties>`],
   ["word/_rels/document.xml.rels",'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>'+media.map(m=>`<Relationship Id="${m.id}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/${m.name}"/>`).join("")+'</Relationships>'],
   ["word/styles.xml",STYLES],
   ["word/document.xml",doc],...media.map(m=>["word/media/"+m.name,m.data])]
 }
 const zipper=()=>root.irExecDocs?.zip||(typeof require==="function"?require("./executive-docs").zip:null);
 const toDocx=(L,head)=>zipper()(docxFiles(L,head));
 // Имя файла: «Исх. 15 от 02.11.2026 — О поставке металла».
 const firmOf=L=>{const ls=String(L.to||"").split(/\r?\n/).map(x=>x.trim().replace(/"([^"]*)"/g,"«$1»")).filter(Boolean);const i=ls.findIndex(x=>/(^|[\s"«])(ТОО|АО|АҚ|ЖШС|ИП|ЖК|ГКП|РГП|КГП|ГУ|ООО|ПАО|ЗАО|LLP|JSC|Ltd)([\s"«]|$)/.test(x)||/«/.test(x));if(i<0)return"";let f=ls[i];for(let j=i+1;j<ls.length&&(f.split("«").length>f.split("»").length);j++)f+=" "+ls[j];f=f.replace(/^.*?((ТОО|АО|АҚ|ЖШС|ИП|ЖК|ГКП|РГП|КГП|ГУ|ООО|ПАО|ЗАО|LLP|JSC|Ltd)\s*[«"].*)$/,"$1");const m=f.match(/^(.*?»)/);return(m&&m[1].includes("«")?m[1]:f).replace(/[,;.]+$/,"").trim()};
 // Имя файла — фирма-отправитель (компания в профиле программы, просьба инженера 03.12.2026): «Исх. АТ-Б-1 от 03.12.2026г - ТОО «…» - Тема»
 // (инженер 03.12.2026). Кавычки " в имени файла Windows нельзя — ёлочками.
 const fileName=(L,sender)=>{const firm=String(sender||"").trim().replace(/"([^"]*)"/g,"«$1»");return("Исх. "+(String(L.number||"").trim()||"б-н")+(L.date?" от "+ruDate(L.date)+"г":"")+(firm?" - "+firm:"")+(L.title?" - "+L.title:"")).replace(/[<>:"/\\|?*\x00-\x1F]/g,"_").replace(/\s+/g," ").trim().slice(0,140)};
 // Следующий номер: наибольший номер писем (с тем же началом) + 1. «АТС-14» → «АТС-15».
 // Следующий номер. «Начало номера» из бланка — буквы («АТ-») или первый номер («АТ-1»): номер идёт за наибольшим
 // номером писем с тем же началом, но не меньше заданного. Без начала берётся начало последнего письма.
 // ["АТ-1"] → «АТ-2»; начало «АТ-1» и ["АТ-1","2"] → «АТ-2»; начало «АТ-» и ["АТ-14","АТ-9","15"] → «АТ-15».
 const splitNo=v=>{const m=/^(.*?)(\d+)\s*$/.exec(String(v||"").trim());return m?{base:m[1],n:Number(m[2])}:{base:String(v||"").trim(),n:null}};
 const baseKey=v=>String(v||"").trim().toLowerCase().replace(/\s+/g,"");
 function nextNumber(numbers,prefix=""){
  const list=(numbers||[]).map(x=>String(x||"").trim()).filter(Boolean),p=splitNo(prefix);
  const base=String(prefix||"").trim()?p.base:list.length?splitNo(list[0]).base:"",start=p.n!=null?p.n:1;
  let max=0;for(const s of list){const x=splitNo(s);if(x.n!=null&&baseKey(x.base)===baseKey(base))max=Math.max(max,x.n)}
  return base+Math.max(max+1,start)
 }
 // Номер копии письма: то же начало, что у исходного номера, наибольший номер этого ряда во всех объектах + 1.
 // «АТ-1» и ["АТ-1","АТ-Б-1"] → «АТ-2»; «АТ-1» и ["АТ-1","АТ-2"] → «АТ-3». Без номера — null (берётся обычный следующий).
 function nextAfter(numbers,num){
  const src=splitNo(num);if(src.n==null)return null;
  let max=src.n;for(const s of numbers||[]){const x=splitNo(s);if(x.n!=null&&baseKey(x.base)===baseKey(src.base))max=Math.max(max,x.n)}
  return src.base+(max+1)
 }

 const api={canonText,textCode,linkText,sha256,blocksFromHtml,colWidths,plain,textToBlocks,toHtml,blocksHtml,toDocx,documentXml,docxFiles,fileName,firmOf,nextNumber,nextAfter,ruDate,numberText};
 root.irLetters=api;
 if(typeof module==="object"&&module.exports)module.exports=api;
})(typeof window!=="undefined"?window:globalThis);
