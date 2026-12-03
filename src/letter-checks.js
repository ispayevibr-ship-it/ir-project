"use strict";
/*
 * QR-подпись исходящих писем (инженер 03.12.2026 «qr кодом можем подписывать письма?» — «давай 1 способ»): сведения
 * письма и код его текста (SHA-256) — на сервер компании, коллекция letter_checks
 * (server/pb_migrations/1764800000_ir_letter_checks.js). QR на письме ведёт на https://r.a-ts.kz/p/<code>
 * (server/pb_hooks/ir_letter_checks_lib.js): получатель видит номер, дату, компанию, подписанта и сверяет код текста.
 * Одна запись на письмо (объект + номер строки письма): изменённый текст — та же ссылка, новый код и версия.
 */
const crypto=require("node:crypto");
const {reportHost}=require("./report-links");
const short=(v,n)=>String(v==null?"":v).slice(0,n);
const CODE="abcdefghijkmnpqrstuvwxyz23456789";
const codeMake=()=>[...crypto.randomBytes(12)].map(b=>CODE[b&31]).join("");
const q=s=>encodeURIComponent(s);
function createLetterChecks({account}){
 const acc=()=>typeof account==="function"?account():account;
 const me=()=>{const i=acc().info();if(!i.signedIn||!i.user)throw Error("Для QR-подписи войдите в программу (профиль → «Войти»): письмо регистрируется на сервере компании");if(i.user.role==="guest")throw Error("Гость не подписывает письма");return i.user};
 const urlOf=code=>{const host=reportHost(acc().info().server),m=/^https?:\/\/([^/:]+)/.exec(host),local=m&&/^(localhost|127\.|\d+\.\d+\.\d+\.\d+$)/.test(m[1]);return host+(local?"/r/p/":"/p/")+code};
 async function sign(v={}){
  const u=me(),oid=Number(v.objectId),lid=Number(v.letterId),hash=String(v.hash||"").toLowerCase();
  if(!Number.isInteger(oid)||oid<=0||!Number.isInteger(lid)||lid<=0)throw Error("Неверное письмо");
  if(!/^[0-9a-f]{64}$/.test(hash))throw Error("Нет кода текста письма");
  const fields={company:short(v.company,300),object_name:short(v.objectName,500),number:short(v.number,80),date:short(v.date,20),to_text:short(v.to,600),
   title:short(v.title,300),contract:short(v.contract,300),signer:short(v.signer,300),hash,author_name:short(u.name||u.email,200),revoked:false};
  let old=null;
  try{old=(await acc().api(`/api/collections/letter_checks/records?perPage=1&sort=-updated&filter=${q(`object_rid=${oid} && letter_rid=${lid}`)}`))?.items?.[0]||null}
  catch(e){if(e?.status===404||/letter_checks/.test(String(e?.message)))throw Error("Сервер компании ещё не обновлён для QR-подписи писем — скажите администратору");throw e}
  let r;
  if(old){r=old.hash===hash&&Object.keys(fields).every(k=>k==="author_name"||String(old[k]??"")===String(fields[k]))?old:
   await acc().api(`/api/collections/letter_checks/records/${old.id}`,{method:"PATCH",body:{...fields,version:old.hash===hash?(old.version||1):(old.version||1)+1}})}
  else try{r=await acc().api("/api/collections/letter_checks/records",{method:"POST",body:{...fields,author:u.id,object_rid:oid,letter_rid:lid,code:codeMake(),version:1,views:0}})}
   catch(e){if(e?.status===400||e?.status===403)throw Error("Сервер не принял письмо: у вас нет доступа к этому объекту на сервере компании (доступ даёт администратор)");throw e}
  return{code:r.code,url:urlOf(r.code),hash:r.hash,version:r.version||1}
 }
 return{sign}
}
module.exports={createLetterChecks};
