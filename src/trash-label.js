"use strict";
/*
 * IR Project: название удалённой записи в корзине (главный процесс — src/trash.js, окно — src/trash-page.js).
 * Финансы в базе зашифрованы: главный процесс видит только «finance_enc», окно с ключом расшифровывает и называет
 * запись тем же правилом.
 */
(function(root){
// Короткое имя записи для списка корзины: марка элемента, номер отчёта, заголовок; финансы — статья, кому, сумма, дата
// (просьба инженера 04.12.2026: вместо «запись 101000014353» понятное название).
const money=v=>{const n=Number(v);if(!Number.isFinite(n)||!n)return"";const[a,b]=Math.abs(n).toFixed(2).split(".");return(n<0?"−":"")+a.replace(/\B(?=(\d{3})+(?!\d))/g," ")+(b==="00"?"":","+b)+" тг"};
const dmy=v=>{const m=/^(\d{4})-(\d{2})(?:-(\d{2}))?/.exec(String(v||""));return m?(m[3]?m[3]+".":"")+m[2]+"."+m[1]:""};
const itemsSum=a=>(Array.isArray(a)?a:[]).reduce((n,x)=>n+(Number(x?.amount)||Number(x?.sum)||(Number(x?.qty)||0)*(Number(x?.price)||0)||0),0);
const join=a=>a.map(x=>String(x??"").replace(/\s+/g," ").trim()).filter(Boolean).join(" — ");
function nice(row,d){
 const t=row.record_type,title=String(row.title||"").trim();
 if(t==="finance_expense")return join([title||"Расход",d.who||d.operator,money(d.amount),dmy(d.date)||dmy(d.month)]);
 if(t==="finance_payment")return join([title||"Оплата",money(d.amount),dmy(d.date)]);
 if(t==="finance_document")return join([title||"Документ",money(itemsSum(d.items)||d.amount),dmy(d.date)]);
 if(t==="finance_rate")return join(["Цена в договоре: "+(d.work_type||title),money(d.price)]);
 if(t==="finance_sub")return join(["Договор с субподрядчиком «"+(d.name||title)+"»",d.subject,money(d.amount)]);
 if(t==="finance_sub_vol")return join([title||"Выполненный объём",money(d.amount),dmy(d.date)]);
 if(t==="finance_terms")return"Условия оплаты";
 if(t==="finance_enc"||t==="finance_check")return"";
 if(String(t).startsWith("finance"))return join([title||"Финансы",d.who||d.name,money(d.amount),dmy(d.date)]);
 if(t==="wh_move")return join([({in:"Приход",out:"Выдача",back:"Возврат",off:"Списание"})[d.op]||"Склад",d.name,(Number(d.qty)||0).toLocaleString("ru-RU")+" "+(d.unit||"шт"),d.who,dmy(d.date)]);
 if(t==="day"&&Array.isArray(d.rows))return join(["Табель",dmy(d.date),(d.rows.length)+" чел."]);
 if(t==="contract")return"Договор № "+(d.number||"—")+(d.date?" от "+dmy(d.date):"");
 if(t==="schedule_item")return join(["Срок: "+(d.work_type||title),[dmy(d.start_date),dmy(d.end_date)].filter(Boolean).join("–")]);
 if(row.section_key==="photos")return join(["Фото",d.date?"от "+dmy(d.date):"",d.original_name||d.name]);
 if(row.section_key==="work-types"&&d.work_type)return"Вид работ «"+d.work_type+"»";
 return""
}
function label(row){
 let d=row.data&&typeof row.data==="object"?row.data:{};if(!row.data)try{d=JSON.parse(row.data_json||"{}")||{}}catch{d={}}
 if(row.record_type==="scheme_grid")return"Сетка «"+(d.name||row.title||"")+"»";
 const n=nice(row,d);if(n)return n.slice(0,120);
 const v=d.mark||d.number||d.name||d.title||d.text||d.work_type||d.original_name||row.title||d.date||"";
 const s=String(v).replace(/\s+/g," ").trim().slice(0,80);
 if(row.record_type==="finance_enc"||row.section_key==="finance")return(row.record_type==="finance_enc"?"":s)||"Запись финансов";
 return s||("запись "+row.id)
}
const api={label,nice};
if(typeof module==="object"&&module.exports)module.exports=api;else root.irTrashLabel=api;
})(typeof window!=="undefined"?window:globalThis);
