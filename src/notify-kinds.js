"use strict";
/*
 * Уведомления и напоминания по ролям (инженер 18.12.2026 «напоминалки (уведомления), только чтобы в программе можно было
 * по ролям выставлять и какие уведомления и где», «время уведомления, текст уведомления»). Виды и их настройка по
 * умолчанию — тот же список, что на сервере (server/pb_hooks/ir_notify_lib.js KINDS в закрытом хранилище); настройку
 * администратора программа пишет в meta notify_config, сервер рассылает: phone — на телефон (чат a-ts.kz/m),
 * app — в программу (окно Windows).
 */
const ALL=v=>({admin:{...v},pto:{...v},foreman:{...v},guest:{...v}});
const WORK=[1,2,3,4,5,6];
const KINDS=[
 {key:"answers",name:"Ответ Claude на сообщение",hint:"Человеку, чьё сообщение в чате объекта разобрал Claude.",fields:["объект","итог","текст"],
  def:{roles:ALL({phone:true,app:false}),title:"{объект}: {итог}",text:"На ваше сообщение: «{текст}»"}},
 {key:"chat",name:"Новое сообщение в чате объекта",hint:"Всем с доступом к объекту, кроме автора.",fields:["объект","кто","текст"],
  def:{roles:{admin:{phone:true,app:false}},title:"{объект} · {кто}",text:"{текст}"}},
 {key:"report",name:"Новый отчёт за день",hint:"Тем, кто видит «Отчёты» объекта, кроме автора.",fields:["объект","дата","кто"],
  def:{roles:ALL({phone:true,app:false}),title:"{объект}",text:"Новый отчёт за {дата} · {кто}"}},
 {key:"delivery",name:"Новая поставка (накладная)",hint:"Тем, кто видит «Поставки» объекта, кроме автора.",fields:["объект","номер","дата","кто"],
  def:{roles:ALL({phone:true,app:false}),title:"{объект}",text:"Поставка: накладная № {номер} от {дата}"}},
 {key:"noreport",name:"Отчёт за день не сдан",hint:"В указанное время, если за сегодня нет отчёта по объекту «В работе».",fields:["объект","дата"],scheduled:true,
  def:{roles:{admin:{phone:true,app:false},foreman:{phone:true,app:false}},time:"18:00",days:WORK,title:"{объект}",text:"Отчёт за {дата} ещё не сдан. Сдайте его в чате объекта."}},
 {key:"idle",name:"Нет отчётов несколько дней",hint:"По объекту «В работе» нет отчётов N дней подряд.",fields:["объект","дней","дата"],scheduled:true,n:"Дней без отчётов",
  def:{roles:{admin:{phone:true,app:false}},time:"10:00",days:WORK,n:3,title:"{объект}",text:"Нет отчётов {дней} дн. — последний за {дата}."}},
 {key:"summary",name:"Сводка за день",hint:"Сколько отчётов и поставок за день по объектам человека.",fields:["дата","сводка"],scheduled:true,
  def:{roles:{admin:{phone:true,app:true}},time:"20:00",days:WORK,title:"Сводка за {дата}",text:"{сводка}"}},
 {key:"certs",name:"Срок удостоверения кончается",hint:"За N дней, за неделю, за день и в день окончания удостоверения работника.",fields:["кто","удостоверение","номер","дата","дней"],scheduled:true,n:"За сколько дней",
  def:{roles:{admin:{phone:true,app:true},pto:{phone:true,app:true}},time:"09:00",days:[1,2,3,4,5],n:30,title:"Удостоверение: {кто}",text:"{удостоверение}{номер} — до {дата}, осталось {дней} дн."}},
];
const FIELDS={"объект":"название объекта","дата":"дата","номер":"номер накладной","кто":"кто прислал / работник","дней":"число дней","итог":"«Claude ответил» или «не смог разобрать»","текст":"текст сообщения","сводка":"отчёты и поставки по объектам","удостоверение":"вид удостоверения"};
const DAYS=[[1,"Пн"],[2,"Вт"],[3,"Ср"],[4,"Чт"],[5,"Пт"],[6,"Сб"],[7,"Вс"]];
// настройка вида с умолчаниями (как conf() на сервере)
function kindConf(cfg,key){const k=KINDS.find(x=>x.key===key);if(!k)return null;const own=(cfg?.kinds||{})[key]||{};
 const out={...JSON.parse(JSON.stringify(k.def)),...own};if(!own.title)out.title=k.def.title;if(!own.text)out.text=k.def.text;return out}
// проверка настройки перед записью на сервер: только известные виды, роли, время ЧЧ:ММ, дни 1–7, n 1–365, текст до 300
function cleanConfig(cfg,roleIds){
 const out={kinds:{}},ids=new Set(roleIds||[]);
 for(const k of KINDS){const v=(cfg?.kinds||{})[k.key];if(!v||typeof v!=="object")continue;const o={};
  if(v.roles&&typeof v.roles==="object"){o.roles={};for(const[id,c]of Object.entries(v.roles))if(!ids.size||ids.has(id))o.roles[id]={phone:Boolean(c?.phone),app:Boolean(c?.app)}}
  if(k.scheduled){const t=String(v.time||"");if(t){if(!/^([01]\d|2[0-3]):[0-5]\d$/.test(t))throw Error("«"+k.name+"»: время ЧЧ:ММ, например 18:00");o.time=t}
   if(Array.isArray(v.days)){o.days=[...new Set(v.days.map(Number).filter(d=>d>=1&&d<=7))].sort();if(!o.days.length)throw Error("«"+k.name+"»: отметьте хотя бы один день недели")}}
  if(k.n&&v.n!==undefined){const n=Math.round(Number(v.n));if(!(n>=1&&n<=365))throw Error("«"+k.name+"»: "+k.n.toLowerCase()+" — от 1 до 365");o.n=n}
  for(const f of["title","text"])if(v[f]!==undefined){const s=String(v[f]).replace(/\s+/g," ").trim().slice(0,300);if(s&&s!==k.def[f])o[f]=s}
  if(Object.keys(o).length)out.kinds[k.key]=o}
 return out}
module.exports={KINDS,FIELDS,DAYS,kindConf,cleanConfig};
