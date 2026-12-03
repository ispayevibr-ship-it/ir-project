"use strict";
(async()=>{try{const v=await irProject.updater.version(),el=document.getElementById("titlebarVersion");if(el)el.textContent="("+v+")"}catch{}})();
const updateBtn=document.getElementById("titlebarUpdate");if(updateBtn)updateBtn.onclick=async()=>{
 const b=document.getElementById("checkUpdate");if(b){b.click();return}
 const dialog=document.getElementById("updateDialog");if(dialog&&typeof showUpdate==="function"){showUpdate();return}
 updateBtn.disabled=true;
 try{
  const r=await irProject.updater.check(),remote=r&&r.updateInfo&&r.updateInfo.version,current=await irProject.updater.version();
  if(!remote||remote===current){alert("У вас установлена последняя версия IR Project "+current+".");return}
  if(!await irConfirm("Доступна версия "+remote+". Обновить IR Project?"))return;
  await irProject.updater.download();await irProject.updater.install();
 }catch(e){alert("Не удалось проверить обновление: "+(e&&e.message?e.message:e))}
 finally{updateBtn.disabled=false}
};