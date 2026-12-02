"use strict";
/*
 * IR Project: ключ шифрования финансов на этом компьютере (просьба инженера 02.12.2026 «финансы надо зашифровать чтобы
 * при утечке базы ничего не понятно было»). Ключ выводит окно из пароля финансов (src/finance-page.js,
 * irFinanceCrypto); здесь он только хранится — зашифрованным средствами Windows (safeStorage, привязан к учётной записи
 * Windows), в userData/finance-key.json, вне базы ir-project.db. В базе и на сервере — только зашифрованные строки.
 */
const fs=require("node:fs");
const path=require("node:path");
function createFinanceKey({getUserDataPath,safeStorage}){
 const file=()=>path.join(getUserDataPath(),"finance-key.json");
 const can=()=>Boolean(safeStorage?.isEncryptionAvailable?.());
 function get(){
  try{const d=JSON.parse(fs.readFileSync(file(),"utf8"));if(!d?.enc||!can())return"";
   const k=safeStorage.decryptString(Buffer.from(String(d.enc),"base64"));return /^[A-Za-z0-9+/=]{40,64}$/.test(k)?k:""}catch{return""}
 }
 function set(key){
  const k=String(key||"");if(!/^[A-Za-z0-9+/=]{40,64}$/.test(k))throw Error("Неверный ключ");
  if(!can())throw Error("Windows не даёт защитить ключ на этом компьютере");
  fs.mkdirSync(path.dirname(file()),{recursive:true});
  fs.writeFileSync(file(),JSON.stringify({v:1,enc:safeStorage.encryptString(k).toString("base64")}),"utf8");return true
 }
 function clear(){try{fs.rmSync(file(),{force:true})}catch{}return true}
 return{call:({op,key}={})=>op==="set"?set(key):op==="clear"?clear():{key:get()}}
}
module.exports={createFinanceKey};
