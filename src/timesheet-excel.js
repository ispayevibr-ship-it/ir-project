"use strict";
/*
 * «Табель» объекта в Excel (инженер 25.12.2026 «сделай в программе выгрузить табель в пдф и эксель»): один лист на месяц —
 * шапка, работник × числа месяца (ИТР сверху), «Дни» и «Часы», строка «Итого» по каждому дню и в целом, обозначения.
 * Модель собирает окно (src/timesheet-page.js, sheetModel); канал ai-settings:timesheet-excel (src/ai-ipc.js).
 * Файл .xlsx без пакета xlsx — упаковка из src/schedule-excel.js.
 */
const {zip}=require("./schedule-excel");
const x=s=>String(s??"").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g,"").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");
const col=i=>{let s="";i++;while(i>0){const m=(i-1)%26;s=String.fromCharCode(65+m)+s;i=Math.floor((i-1)/26)}return s};
// стили: 0 обычный, 1 заголовок, 2 подзаголовок, 3 шапка таблицы, 4 ФИО, 5 клетка, 6 клетка выходного дня, 7 работал,
// 8 неявка/больничный, 9 итог строки, 10 «Итого», 11 итог «Итого», 12 подпись, 13 шапка выходного
const S={title:1,sub:2,head:3,name:4,cell:5,we:6,work:7,miss:8,tot:9,sumL:10,sumN:11,note:12,headWe:13};
const B='<border><left style="thin"><color rgb="FFC9D3DB"/></left><right style="thin"><color rgb="FFC9D3DB"/></right><top style="thin"><color rgb="FFC9D3DB"/></top><bottom style="thin"><color rgb="FFC9D3DB"/></bottom><diagonal/></border>';
const STYLES='<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'+
 '<numFmts count="1"><numFmt numFmtId="164" formatCode="0.#"/></numFmts>'+
 '<fonts count="6"><font><sz val="9"/><name val="Arial"/></font><font><b/><sz val="13"/><name val="Arial"/></font><font><sz val="9"/><color rgb="FF5B6B78"/><name val="Arial"/></font><font><b/><sz val="9"/><name val="Arial"/></font><font><b/><sz val="9"/><color rgb="FF16794C"/><name val="Arial"/></font><font><b/><sz val="9"/><color rgb="FFB42318"/><name val="Arial"/></font></fonts>'+
 '<fills count="7"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFEEF3F7"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFF7F2EA"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFE9F6EF"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFFDEEEE"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFDCE8F1"/></patternFill></fill></fills>'+
 '<borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border>'+B+'</borders>'+
 '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="14">'+
 '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>'+
 '<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/>'+
 '<xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/>'+
 '<xf numFmtId="0" fontId="3" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>'+
 '<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>'+
 '<xf numFmtId="164" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>'+
 '<xf numFmtId="164" fontId="2" fillId="3" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>'+
 '<xf numFmtId="164" fontId="4" fillId="4" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>'+
 '<xf numFmtId="0" fontId="5" fillId="5" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>'+
 '<xf numFmtId="164" fontId="3" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>'+
 '<xf numFmtId="0" fontId="3" fillId="6" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center"/></xf>'+
 '<xf numFmtId="164" fontId="3" fillId="6" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>'+
 '<xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/>'+
 '<xf numFmtId="0" fontId="3" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>'+
 '</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';

// m: {title, object, month, company, days:[{n, we}], rows:[{n, worker, position, cells:[число|"В"|"Б"…|""], d, h, miss}],
//     sum:{people:[], hours:[], d, h}, legend:[[буква, название]], by}
function sheetXml(m){
 const days=m.days||[],N=days.length,C0=3,CD=C0+N,rows=[],merges=[];let r=0;
 const cell=(c,v,s)=>{const ref=col(c)+(r+1);if(v==null||v==="")return'<c r="'+ref+'" s="'+(s||0)+'"/>';
  return typeof v==="number"&&Number.isFinite(v)?'<c r="'+ref+'" s="'+(s||0)+'"><v>'+v+'</v></c>':'<c r="'+ref+'" s="'+(s||0)+'" t="inlineStr"><is><t xml:space="preserve">'+x(v)+'</t></is></c>'};
 const row=(cells,ht)=>{rows.push('<row r="'+(r+1)+'"'+(ht?' ht="'+ht+'" customHeight="1"':"")+'>'+cells.join("")+'</row>');r++};
 row([cell(0,m.title||"Табель учёта рабочего времени",S.title)],20);
 row([cell(0,[m.object,m.month].filter(Boolean).join(" · "),S.sub)]);
 if(m.company)row([cell(0,m.company,S.sub)]);
 r++;
 row([cell(0,"№",S.head),cell(1,"Работник",S.head),cell(2,"Должность",S.head),...days.map((d,i)=>cell(C0+i,d.n,d.we?S.headWe:S.head)),cell(CD,"Дни",S.head),cell(CD+1,"Часы",S.head)],22);
 const top=r;
 for(const w of m.rows||[])row([cell(0,w.n,S.cell),cell(1,w.worker,S.name),cell(2,w.position||"",S.name),
  ...days.map((d,i)=>{const v=w.cells[i];return cell(C0+i,v,typeof v==="number"?S.work:v&&v!=="В"?S.miss:d.we?S.we:S.cell)}),
  cell(CD,w.d,S.tot),cell(CD+1,w.h,S.tot)],w.miss?28:18);
 const s=m.sum||{};
 merges.push("A"+(r+1)+":C"+(r+1));
 row([cell(0,"Итого, человек",S.sumL),cell(1,"",S.sumL),cell(2,"",S.sumL),...days.map((d,i)=>cell(C0+i,s.people?.[i]||"",S.sumN)),cell(CD,s.d,S.sumN),cell(CD+1,"",S.sumN)],18);
 merges.push("A"+(r+1)+":C"+(r+1));
 row([cell(0,"Итого, часов",S.sumL),cell(1,"",S.sumL),cell(2,"",S.sumL),...days.map((d,i)=>cell(C0+i,s.hours?.[i]||"",S.sumN)),cell(CD,"",S.sumN),cell(CD+1,s.h,S.sumN)],18);
 r++;
 row([cell(1,"Обозначения: "+(m.legend||[]).map(([t,n])=>t+" — "+n).join(", ")+"; число — отработано часов.",S.note)]);
 if(m.by)row([cell(1,m.by,S.note)]);
 return'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'+
  '<sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><sheetViews><sheetView workbookViewId="0" zoomScale="100"><pane xSplit="3" ySplit="'+top+'" topLeftCell="D'+(top+1)+'" activePane="bottomRight" state="frozen"/></sheetView></sheetViews><sheetFormatPr defaultRowHeight="15"/>'+
  '<cols><col min="1" max="1" width="4" customWidth="1"/><col min="2" max="2" width="30" customWidth="1"/><col min="3" max="3" width="18" customWidth="1"/>'+(N?'<col min="4" max="'+(C0+N)+'" width="4.2" customWidth="1"/>':"")+'<col min="'+(CD+1)+'" max="'+(CD+2)+'" width="7" customWidth="1"/></cols>'+
  '<sheetData>'+rows.join("")+'</sheetData><mergeCells count="'+merges.length+'">'+merges.map(a=>'<mergeCell ref="'+a+'"/>').join("")+'</mergeCells>'+
  '<pageMargins left="0.3" right="0.3" top="0.4" bottom="0.4" header="0.2" footer="0.2"/><pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="0"/></worksheet>'
}
function build(m){
 const sheet=String(m.sheet||"Табель").replace(/[\\/?*[\]:]/g," ").slice(0,31);
 return zip([
  ["[Content_Types].xml",'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>'],
  ["_rels/.rels",'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'],
  ["xl/workbook.xml",'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="'+x(sheet)+'" sheetId="1" r:id="rId1"/></sheets></workbook>'],
  ["xl/_rels/workbook.xml.rels",'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>'],
  ["xl/styles.xml",STYLES],
  ["xl/worksheets/sheet1.xml",sheetXml(m)]
 ])
}
async function save(dialog,win,m){
 const name=String(m&&m.fileName||"Табель").replace(/[\\/:*?"<>|\u0000-\u001f]+/g," ").trim()||"Табель";
 const r=await dialog.showSaveDialog(win,{defaultPath:name.replace(/\.xlsx$/i,"")+".xlsx",filters:[{name:"Excel",extensions:["xlsx"]}]});
 if(r.canceled||!r.filePath)return false;
 try{require("node:fs").writeFileSync(r.filePath,build(m))}catch(err){if(["EBUSY","EPERM","EACCES"].includes(err?.code))throw new Error("Файл с таким именем уже открыт. Закройте его или выберите другое имя.");throw err}
 return r.filePath
}
module.exports={build,save,sheetXml};
