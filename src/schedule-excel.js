"use strict";
/*
 * «График работ» в Excel без диаграмм (инженер 01.12.2026 «сделай в экселе версию без графиков, просто монтаж и
 * изготовление сроки, количество»): один лист — шапка, раздел «Монтаж» и раздел «Изготовление» таблицей
 * (№, вид работы, организация, шифр, начало, окончание, ед., план, выполнено, остаток, %), итоги в тоннах, «Выгрузил».
 * Схема по месяцам (инженер 02.01.2027 «хотел это встроить в график сам», «в эксель если можно»): m.months
 * (src/schedule-months.js, build) — в разделе «Монтаж» строка тонн за месяц и строка картинок 3D-схемы, каждая под своим
 * месяцем календаря; календарь тогда целыми месяцами.
 * Файл .xlsx собирается здесь без пакета xlsx (оформление: шрифты, рамки, заливки, форматы дат и чисел).
 * Окну отдаётся каналом ai-settings:schedule-excel (src/ai-ipc.js) — установленный preload пропускает только такие.
 */
const zlib=require("node:zlib");

const CRC=(()=>{const t=new Int32Array(256);for(let n=0;n<256;n++){let c=n;for(let k=0;k<8;k++)c=c&1?0xEDB88320^(c>>>1):c>>>1;t[n]=c}return t})();
function crc32(buf){let c=-1;for(let i=0;i<buf.length;i++)c=CRC[(c^buf[i])&255]^(c>>>8);return(c^-1)>>>0}
function zip(files){
 const parts=[],dir=[];let off=0;
 const d=new Date(),dt=((d.getFullYear()-1980)<<9|(d.getMonth()+1)<<5|d.getDate())&0xffff,tm=(d.getHours()<<11|d.getMinutes()<<5|(d.getSeconds()>>1))&0xffff;
 for(const[name,text]of files){
  const raw=Buffer.isBuffer(text)?text:Buffer.from(text,"utf8"),body=zlib.deflateRawSync(raw),nm=Buffer.from(name,"utf8"),crc=crc32(raw);
  const h=Buffer.alloc(30);h.writeUInt32LE(0x04034b50,0);h.writeUInt16LE(20,4);h.writeUInt16LE(0x0800,6);h.writeUInt16LE(8,8);h.writeUInt16LE(tm,10);h.writeUInt16LE(dt,12);
  h.writeUInt32LE(crc,14);h.writeUInt32LE(body.length,18);h.writeUInt32LE(raw.length,22);h.writeUInt16LE(nm.length,26);h.writeUInt16LE(0,28);
  parts.push(h,nm,body);
  const c=Buffer.alloc(46);c.writeUInt32LE(0x02014b50,0);c.writeUInt16LE(20,4);c.writeUInt16LE(20,6);c.writeUInt16LE(0x0800,8);c.writeUInt16LE(8,10);c.writeUInt16LE(tm,12);c.writeUInt16LE(dt,14);
  c.writeUInt32LE(crc,16);c.writeUInt32LE(body.length,20);c.writeUInt32LE(raw.length,24);c.writeUInt16LE(nm.length,28);c.writeUInt32LE(off,42);
  dir.push(c,nm);off+=30+nm.length+body.length
 }
 const cd=Buffer.concat(dir),e=Buffer.alloc(22);e.writeUInt32LE(0x06054b50,0);e.writeUInt16LE(files.length,8);e.writeUInt16LE(files.length,10);e.writeUInt32LE(cd.length,12);e.writeUInt32LE(off,16);
 return Buffer.concat([...parts,cd,e])
}

const x=s=>String(s??"").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g,"").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");
const col=i=>{let s="";i++;while(i>0){const m=(i-1)%26;s=String.fromCharCode(65+m)+s;i=Math.floor((i-1)/26)}return s};
const num=v=>{const n=Number(v);return Number.isFinite(n)?n:null};
// ISO «2026-10-20» → номер дня Excel
const serial=iso=>{const m=/^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso||""));if(!m)return null;return Date.UTC(+m[1],+m[2]-1,+m[3])/864e5+25569};

// стили (номера — порядок cellXfs ниже)
// главный шифр жирным, доп. шифр под ним обычным (инженер 01.12.2026 «главный шифр жирным выдели»)
const codeRuns=c=>{c=String(c||"");if(!c)return"—";const i=c.indexOf("\n");return i<0?[{t:c,b:1}]:[{t:c.slice(0,i),b:1},{t:c.slice(i),b:0}]};
const S={dayHead:14,dayWeekend:15,dayToday:16,dEmpty:17,dPlan:18,dGood:19,dWarn:20,dBad:21,dTodayCol:22,month:23,title:1,sub:2,head:3,text:4,number:5,date:6,pct:7,section:8,totalLabel:9,totalNum:10,center:11,sign:12,signName:13};
const STYLES='<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'+
 '<numFmts count="3"><numFmt numFmtId="164" formatCode="#,##0.00"/><numFmt numFmtId="165" formatCode="dd.mm.yyyy"/><numFmt numFmtId="166" formatCode="0.0&quot;%&quot;"/></numFmts>'+
 '<fonts count="8"><font><sz val="10"/><name val="Calibri"/><family val="2"/></font><font><b/><sz val="14"/><color rgb="FF18364B"/><name val="Calibri"/><family val="2"/></font>'+
 '<font><i/><sz val="10"/><color rgb="FF5D7282"/><name val="Calibri"/><family val="2"/></font><font><b/><sz val="10"/><color rgb="FF18364B"/><name val="Calibri"/><family val="2"/></font>'+
 '<font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/><family val="2"/></font><font><b/><sz val="10"/><name val="Calibri"/><family val="2"/></font><font><sz val="8"/><color rgb="FF5D7282"/><name val="Calibri"/><family val="2"/></font><font><b/><sz val="8"/><color rgb="FFFFFFFF"/><name val="Calibri"/><family val="2"/></font></fonts>'+
 '<fills count="12"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>'+
 '<fill><patternFill patternType="solid"><fgColor rgb="FFE8F0F7"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FF2C5F8A"/></patternFill></fill>'+
 '<fill><patternFill patternType="solid"><fgColor rgb="FFF4F7FA"/></patternFill></fill>'+
 '<fill><patternFill patternType="solid"><fgColor rgb="FFC9DCF0"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FF43A047"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFF0A030"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFE05545"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFFFE1E1"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFE9EDF1"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFD64545"/></patternFill></fill></fills>'+
 '<borders count="4"><border><left/><right/><top/><bottom/><diagonal/></border>'+
 '<border><left style="thin"><color rgb="FFC9D6E2"/></left><right style="thin"><color rgb="FFC9D6E2"/></right><top style="thin"><color rgb="FFC9D6E2"/></top><bottom style="thin"><color rgb="FFC9D6E2"/></bottom><diagonal/></border>'+
 '<border><left/><right/><top/><bottom style="thin"><color rgb="FF5D7282"/></bottom><diagonal/></border><border><left style="thin"><color rgb="FFE1E7ED"/></left><right style="thin"><color rgb="FFE1E7ED"/></right><top style="thin"><color rgb="FFE1E7ED"/></top><bottom style="thin"><color rgb="FFE1E7ED"/></bottom><diagonal/></border></borders>'+
 '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="24">'+
 '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>'+
 '<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/>'+
 '<xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/>'+
 '<xf numFmtId="0" fontId="3" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>'+
 '<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>'+
 '<xf numFmtId="164" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment vertical="center"/></xf>'+
 '<xf numFmtId="165" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>'+
 '<xf numFmtId="166" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>'+
 '<xf numFmtId="0" fontId="4" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center"/></xf>'+
 '<xf numFmtId="0" fontId="5" fillId="4" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>'+
 '<xf numFmtId="164" fontId="5" fillId="4" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1"/>'+
 '<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>'+
 '<xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/>'+
 '<xf numFmtId="0" fontId="5" fillId="0" borderId="2" xfId="0" applyFont="1" applyBorder="1"/>'+
 ''+
 '<xf numFmtId="0" fontId="6" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf><xf numFmtId="0" fontId="6" fillId="10" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf><xf numFmtId="0" fontId="7" fillId="11" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf><xf numFmtId="0" fontId="0" fillId="0" borderId="3" xfId="0" applyFont="1" applyFill="1" applyBorder="1"></xf><xf numFmtId="0" fontId="0" fillId="5" borderId="3" xfId="0" applyFont="1" applyFill="1" applyBorder="1"></xf><xf numFmtId="0" fontId="0" fillId="6" borderId="3" xfId="0" applyFont="1" applyFill="1" applyBorder="1"></xf><xf numFmtId="0" fontId="0" fillId="7" borderId="3" xfId="0" applyFont="1" applyFill="1" applyBorder="1"></xf><xf numFmtId="0" fontId="0" fillId="8" borderId="3" xfId="0" applyFont="1" applyFill="1" applyBorder="1"></xf><xf numFmtId="0" fontId="0" fillId="9" borderId="3" xfId="0" applyFont="1" applyFill="1" applyBorder="1"></xf><xf numFmtId="0" fontId="3" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';

// картинки месяцев: только jpeg/png из data:; ширина ячейки дня 2,6 — 16 точек
const DAY_PX=16,EMU=9525;
const picsOf=m=>((m&&m.months&&m.months.months)||[]).map(q=>{const p=/^data:image\/(jpeg|png);base64,(.+)$/.exec(String(q.img||""));return p&&/^\d{4}-\d\d$/.test(String(q.key||""))?{key:q.key,name:q.name,t:q.t,text:q.text,pct:q.pct,ext:p[1]==="png"?"png":"jpeg",buf:Buffer.from(p[2],"base64")}:null}).filter(Boolean);

const HEAD=["№","Вид работы","Организация","Шифр, договор","Дата начала","Дата окончания","Дней","Ед.","План","Выполнено","Остаток","Выполнено, %"];
const WIDTH=[5,34,30,26,12,14,7,6,11,11,11,12];

// model: {title, subtitle, sections:[{title, rows:[{n,name,org,code,start,end,unit,plan,fact,remain,pct,status}]}], signer:{fio,position}}
function sheetXml(m,places){
 const pics=picsOf(m),ratio=num(m.months&&m.months.h)>0&&num(m.months.w)>0?m.months.h/m.months.w:.577;
 const rows=[],merges=[];let r=0;
 const cell=(c,v,s)=>{const ref=col(c)+(r+1);if(v==null||v==="")return s?'<c r="'+ref+'" s="'+s+'"/>':"";
  if(Array.isArray(v))return'<c r="'+ref+'" s="'+(s||0)+'" t="inlineStr"><is>'+v.map(q=>'<r><rPr>'+(q.b?'<b/>':'')+'<sz val="10"/><color rgb="FF18364B"/><rFont val="Calibri"/><family val="2"/></rPr><t xml:space="preserve">'+x(q.t)+'</t></r>').join("")+'</is></c>';
  return typeof v==="number"?'<c r="'+ref+'" s="'+(s||0)+'"><v>'+v+'</v></c>':'<c r="'+ref+'" s="'+(s||0)+'" t="inlineStr"><is><t xml:space="preserve">'+x(v)+'</t></is></c>'};
 const row=(cells,h)=>{rows.push('<row r="'+(r+1)+'"'+(h?' ht="'+h+'" customHeight="1"':"")+'>'+cells.join("")+'</row>');r++};
 const span=(a,b)=>merges.push(col(a)+(r+1)+":"+col(b)+(r+1));
 // сетка по дням справа от таблицы (инженер 01.12.2026 «в экселе график построить в клетках, прям по дням»)
 const all=(m.sections||[]).flatMap(sc=>sc.rows||[]),ss=all.map(it=>serial(it.start)).filter(v=>v!=null),ee=all.map(it=>serial(it.end)).filter(v=>v!=null);
 const d0=ss.length?Math.min(...ss):null,d1=ee.length?Math.max(...ee):null,today=null; // текущая неделя не выделяется (инженер 01.12.2026 «везде красный … не показывай сегодня»)
  // столбцы по неделям месяца: 1–7, 8–15, 16–23, 24–конец (инженер 01.12.2026 «по неделям 1-7, 8-15 … а то длинная слишком»)
 // со схемой по месяцам календарь — целыми месяцами: под каждым полная картинка
 const mon0=k=>Date.UTC(+k.slice(0,4),+k.slice(5,7)-1,1)/864e5+25569,mon1=v=>{const d=new Date((v-25569)*864e5);return Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,0)/864e5+25569};
 const c0=pics.length&&d0!=null?Math.min(mon0(new Date((d0-25569)*864e5).toISOString().slice(0,7)),...pics.map(q=>mon0(q.key))):d0,c1=pics.length&&d1!=null?Math.max(mon1(d1),...pics.map(q=>mon1(mon0(q.key)))):d1;
 const days=[];if(d0!=null&&d1!=null&&d1>=d0&&c1-c0<=3700){let v=c0;while(v<=c1){const d=new Date((v-25569)*864e5),y=d.getUTCFullYear(),mo=d.getUTCMonth(),dd=d.getUTCDate(),dim=new Date(Date.UTC(y,mo+1,0)).getUTCDate();
  const lo=dd<=7?1:dd<=15?8:dd<=23?16:24,hi=lo===1?7:lo===8?15:lo===16?23:dim,a=v-(dd-lo),b=a+(hi-lo);days.push({a,b,label:lo+"–"+hi});v=b+1}}
 // внутри недели — узкие ячейки по дням (инженер 01.12.2026 «отрезки 1,2,3,4,5,6,7 небольшие ячейки»)
 const cols=[];if(days.length)for(let v=days[0].a;v<=days[days.length-1].b;v++)cols.push(v);
 const C0=12,last=C0+cols.length-1;
 const dayOf=v=>new Date((v-25569)*864e5),MON=["Январь","Февраль","Март","Апрель","Май","Июнь","Июль","Август","Сентябрь","Октябрь","Ноябрь","Декабрь"];
 const toneSt={good:S.dGood,warn:S.dWarn,bad:S.dBad};
 span(0,11);row([cell(0,m.title,S.title)],22);
 if(m.subtitle){span(0,11);row([cell(0,m.subtitle,S.sub)])}
 r++;
 for(const sec of m.sections||[]){
  const L=cols.length?last:11;span(0,L);row([cell(0,sec.title,S.section),...Array.from({length:L},(_,i)=>cell(i+1,"",S.section))],20);
  if(!days.length)row(HEAD.map((h,i)=>cell(i,h,S.head)),30);
  else{
   HEAD.forEach((_,i)=>merges.push(col(i)+(r+1)+":"+col(i)+(r+3)));
   const mon=[];for(let i=0;i<cols.length;i++){const d=dayOf(cols[i]),k=d.getUTCFullYear()*12+d.getUTCMonth();if(!mon.length||mon[mon.length-1].k!==k)mon.push({k,a:i,b:i,t:MON[d.getUTCMonth()]+" "+d.getUTCFullYear()});else mon[mon.length-1].b=i}
   mon.forEach(q=>{if(q.b>q.a)merges.push(col(C0+q.a)+(r+1)+":"+col(C0+q.b)+(r+1))});
   row([...HEAD.map((h,i)=>cell(i,h,S.head)),...cols.map((v,i)=>{const q=mon.find(z=>z.a===i);return cell(C0+i,q?(q.b-q.a>=6?q.t:MON[dayOf(v).getUTCMonth()].slice(0,3)+"."):"",S.month)})],18);
   days.forEach(w=>{if(w.b>w.a)merges.push(col(C0+w.a-cols[0])+(r+1)+":"+col(C0+w.b-cols[0])+(r+1))});
   row([...HEAD.map((_,i)=>cell(i,"",S.head)),...cols.map((v,i)=>{const w=days.find(z=>z.a===v);return cell(C0+i,w?w.label:"",S.dayHead)})],16);
   row([...HEAD.map((_,i)=>cell(i,"",S.head)),...cols.map((v,i)=>cell(C0+i,dayOf(v).getUTCDate(),S.dayHead))],14);
  }
  const tons={plan:0,fact:0,remain:0,n:0},spanOf=it=>{const a=serial(it.start),b=serial(it.end);return a!=null&&b!=null&&b>=a?b-a+1:null};
  // клетки строки: плановые дни — голубые, выполненная доля от начала — цветом состояния, сегодня — розовый столбец
  const grid=it=>{if(!days.length)return[];const a=serial(it.start),b=serial(it.end),service=it.unit==="услуга";
   const len=a!=null&&b!=null&&b>=a?b-a+1:0,p=service?(it.status==="Выполнено"?100:0):Math.max(0,Math.min(100,num(it.pct)||0)),done=len?Math.round(p/100*len):0;
   const st=toneSt[it.tone]||(p>0?S.dGood:S.dPlan);
   // неделя в сроке, если пересекается с ним; выполнена, если больше её половины в пределах выполненных дней
   return cols.map((v,i)=>cell(C0+i,"",len&&v>=a&&v<=b?(v<a+done?st:S.dPlan):S.dEmpty))};
  for(const it of sec.rows||[]){
   const service=it.unit==="услуга";
   row([cell(0,it.n,S.center),cell(1,it.name,S.text),cell(2,it.org,S.text),cell(3,codeRuns(it.code),S.center),
    cell(4,serial(it.start)??"—",serial(it.start)==null?S.center:S.date),cell(5,serial(it.end)??"—",serial(it.end)==null?S.center:S.date),cell(6,spanOf(it)??"—",S.center),cell(7,it.unit,S.center),
    service?cell(8,"",S.number):cell(8,num(it.plan),S.number),service?cell(9,"",S.number):cell(9,num(it.fact),S.number),service?cell(10,"",S.number):cell(10,num(it.remain),S.number),
    service?cell(11,it.status||"",S.center):cell(11,num(it.pct),S.pct),...grid(it)]);
   if(!service&&/^(т|тн|тонн[аы]?)\.?$/i.test(String(it.unit||"").trim())){tons.plan+=num(it.plan)||0;tons.fact+=num(it.fact)||0;tons.remain+=num(it.remain)||0;tons.n++}
  }
  // общее количество дней раздела — от самого раннего начала до самого позднего окончания (инженер 04.12.2026
  // «в графике работ в экселе добавь общее количество дней»)
  const sa=(sec.rows||[]).map(it=>serial(it.start)).filter(v=>v!=null),sb=(sec.rows||[]).map(it=>serial(it.end)).filter(v=>v!=null);
  const secDays=sa.length&&sb.length&&Math.max(...sb)>=Math.min(...sa)?Math.max(...sb)-Math.min(...sa)+1:null;
  if(tons.n||secDays){const round=v=>Math.round(v*100)/100;span(0,5);
   row([cell(0,tons.n?"Итого, т":"Итого",S.totalLabel),...[1,2,3,4,5].map(i=>cell(i,"",S.totalLabel)),cell(6,secDays,S.totalLabel),cell(7,"",S.totalLabel),
    cell(8,tons.n?round(tons.plan):null,S.totalNum),cell(9,tons.n?round(tons.fact):null,S.totalNum),cell(10,tons.n?round(tons.remain):null,S.totalNum),
    cell(11,tons.n&&tons.plan>0?Math.round(tons.fact/tons.plan*1000)/10:null,S.pct)])}
  if(pics.length&&days.length&&sec===(m.sections||[]).find(q=>q.title==="Монтаж")){
   const at=pics.map(q=>{const a=mon0(q.key);return{q,c:C0+a-cols[0],n:mon1(a)-a+1}}),t3=v=>{const [a,b]=(Math.round(num(v)*1000)/1000).toFixed(3).split(".");return a.replace(/\B(?=(\d{3})+(?!\d))/g," ")+","+b+" т"};
   const line=(label,st,text,h)=>{span(0,11);at.forEach(z=>merges.push(col(z.c)+(r+1)+":"+col(z.c+z.n-1)+(r+1)));row([cell(0,label,S.totalLabel),...Array.from({length:11},(_,i)=>cell(i+1,"",S.totalLabel)),...cols.map((v,i)=>{const z=at.find(y=>y.c===C0+i);return cell(C0+i,z?text(z.q):"",st)})],h)};
   line("Монтаж за месяц"+(m.months.show&&m.months.show.length?" · "+m.months.show.join(", "):"")+(m.months.noneText||num(m.months.none)>.0005?" (не отмечено: "+(m.months.noneText||t3(m.months.none))+")":""),S.month,q=>(q.text||t3(q.t))+" · всего "+String(q.pct).replace(".",",")+"%",18);
   const H=Math.ceil(31*DAY_PX*ratio)+8;
   at.forEach(z=>{if(places)places.push({col:z.c,row:r,w:z.n*DAY_PX-4,h:Math.round((z.n*DAY_PX-4)*ratio),name:z.q.name,ext:z.q.ext,buf:z.q.buf})});
   line("Схема: оранжевым — монтаж месяца, тёмным — смонтировано ранее, бледным — ещё не смонтировано",S.center,()=>"",Math.min(409,H*.75))
  }
  r++
 }
 if((m.sections||[]).length>1&&d0!=null&&d1!=null&&d1>=d0){span(0,5);row([cell(0,"Общий срок графика, дней",S.totalLabel),...[1,2,3,4,5].map(i=>cell(i,"",S.totalLabel)),cell(6,d1-d0+1,S.totalLabel)])}
 if(days.length){r++;row([cell(1,"Обозначения:",S.sign),cell(C0,"",S.dPlan),cell(C0+1,"плановый срок",S.sign)]);row([cell(C0,"",S.dGood),cell(C0+1,"выполнено — по графику или раньше",S.sign)]);
  row([cell(C0,"",S.dWarn),cell(C0+1,"есть риск",S.sign)]);row([cell(C0,"",S.dBad),cell(C0+1,"отставание / срок истёк",S.sign)]);if(today!=null&&today>=d0&&today<=d1)row([cell(C0,"",S.dayToday),cell(C0+1,"текущая неделя",S.sign)])}
 const s=m.signer||{};
 if(s.fio||s.position){r++;row([cell(1,"Выгрузил:",S.sign)]);row([cell(1,s.position||"",S.signName),cell(2,"",S.signName),cell(3,s.fio||"",S.signName),cell(4,"",S.signName),cell(5,"",S.signName)]);
  merges.push("D"+r+":F"+r);row([cell(1,"должность",S.sign),cell(2,"подпись",S.sign),cell(3,"ФИО",S.sign)])}
 return'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'+
  (days.length?'<sheetViews><sheetView workbookViewId="0" zoomScale="90"><pane xSplit="2" topLeftCell="C1" activePane="topRight" state="frozen"/></sheetView></sheetViews>':'<sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><sheetViews><sheetView workbookViewId="0" zoomScale="100"/></sheetViews>')+'<sheetFormatPr defaultRowHeight="15"/>'+
  '<cols>'+WIDTH.map((w,i)=>'<col min="'+(i+1)+'" max="'+(i+1)+'" width="'+w+'" customWidth="1"/>').join("")+(days.length?'<col min="'+(C0+1)+'" max="'+(last+1)+'" width="2.6" customWidth="1"/>':"")+'</cols>'+
  '<sheetData>'+rows.join("")+'</sheetData>'+(merges.length?'<mergeCells count="'+merges.length+'">'+merges.map(a=>'<mergeCell ref="'+a+'"/>').join("")+'</mergeCells>':"")+
  '<pageMargins left="0.4" right="0.4" top="0.5" bottom="0.5" header="0.3" footer="0.3"/><pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="0"/>'+(places&&places.length?'<drawing r:id="rId1"/>':"")+'</worksheet>'
}

function build(m){
 const sheet=String(m.sheet||"График работ").replace(/[\\/?*[\]:]/g," ").slice(0,31);
 const places=[],xml=sheetXml(m,places),types=[...new Set(places.map(p=>p.ext))];
 return zip([
  ["[Content_Types].xml",'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>'+types.map(t=>'<Default Extension="'+t+'" ContentType="image/'+t+'"/>').join("")+(places.length?'<Override PartName="/xl/drawings/drawing1.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/>':"")+'<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>'],
  ["_rels/.rels",'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'],
  ["xl/workbook.xml",'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="'+x(sheet)+'" sheetId="1" r:id="rId1"/></sheets></workbook>'],
  ["xl/_rels/workbook.xml.rels",'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>'],
  ["xl/styles.xml",STYLES],
  ["xl/worksheets/sheet1.xml",xml],
  ...(places.length?[
   ["xl/worksheets/_rels/sheet1.xml.rels",'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/drawing" Target="../drawings/drawing1.xml"/></Relationships>'],
   ["xl/drawings/drawing1.xml",'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">'+places.map((p,i)=>'<xdr:oneCellAnchor><xdr:from><xdr:col>'+p.col+'</xdr:col><xdr:colOff>'+2*EMU+'</xdr:colOff><xdr:row>'+p.row+'</xdr:row><xdr:rowOff>'+4*EMU+'</xdr:rowOff></xdr:from><xdr:ext cx="'+p.w*EMU+'" cy="'+p.h*EMU+'"/><xdr:pic><xdr:nvPicPr><xdr:cNvPr id="'+(i+2)+'" name="'+x(p.name)+'"/><xdr:cNvPicPr><a:picLocks noChangeAspect="1"/></xdr:cNvPicPr></xdr:nvPicPr><xdr:blipFill><a:blip xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" r:embed="rId'+(i+1)+'"/><a:stretch><a:fillRect/></a:stretch></xdr:blipFill><xdr:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="'+p.w*EMU+'" cy="'+p.h*EMU+'"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></xdr:spPr></xdr:pic><xdr:clientData/></xdr:oneCellAnchor>').join("")+'</xdr:wsDr>'],
   ["xl/drawings/_rels/drawing1.xml.rels",'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'+places.map((p,i)=>'<Relationship Id="rId'+(i+1)+'" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/image'+(i+1)+'.'+p.ext+'"/>').join("")+'</Relationships>'],
   ...places.map((p,i)=>["xl/media/image"+(i+1)+"."+p.ext,p.buf])]:[])
 ])
}

async function save(dialog,win,m){
 const name=String(m&&m.fileName||"График работ").replace(/[\\/:*?"<>|\u0000-\u001f]+/g," ").trim()||"График работ";
 const r=await dialog.showSaveDialog(win,{defaultPath:name.replace(/\.xlsx$/i,"")+".xlsx",filters:[{name:"Excel",extensions:["xlsx"]}]});
 if(r.canceled||!r.filePath)return false;
 try{require("node:fs").writeFileSync(r.filePath,build(m))}catch(err){if(["EBUSY","EPERM","EACCES"].includes(err?.code))throw new Error("Файл с таким именем уже открыт. Закройте его или выберите другое имя.");throw err}
 return r.filePath
}
module.exports={build,save,sheetXml,zip};
