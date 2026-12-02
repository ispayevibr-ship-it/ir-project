"use strict";
// Общие данные компании (02.12.2026): налоговый режим и ставки, работники с удостоверениями — в company-data.json
// компьютера (src/company-data.js), на сервер их отдаёт администратор (src/server-sync.js). Окна читают через канал.
window.irCompanyData=(()=>{
 const call=m=>window.irProject?.ai?.invoke?irProject.ai.invoke("ai-settings:company-data",m).catch(e=>{if(/no handler/i.test(String(e?.message||e)))throw Error("Закройте и снова откройте программу — после обновления");throw e}):Promise.reject(Error("Нет связи с программой"));
 const cache={};
 async function get(key,fresh){if(!fresh&&key in cache)return cache[key];const r=await call({op:"get",key});cache[key]=r?.value??null;return cache[key]}
 async function set(key,value){const r=await call({op:"set",key,value});cache[key]=r?.value??null;try{localStorage.setItem("ir-company-data-updated",String(Date.now()))}catch{}window.dispatchEvent(new Event("ir-company-data-changed"));return cache[key]}
 window.addEventListener?.("storage",e=>{if(e.key==="ir-company-data-updated"){for(const k in cache)delete cache[k];window.dispatchEvent(new Event("ir-company-data-changed"))}});
 return{get,set}
})();
// Налоги (просьба инженера 02.12.2026 «подсчет налогов делай автоматически»; режим — «ОУР с НДС»). Ставки по
// Налоговому кодексу РК 2026 года; меняются в «Профиль компании → Налоги». Расчёт: НДС с закрытых АВР и накладных
// минус НДС в расходах; с зарплаты — ОПВ, ВОСМС, ИПН (удерживаются из начисленного), ОПВР, СО, ООСМС, соцналог
// (сверху, за счёт работодателя); КПН с прибыли; упрощённая декларация — процент с дохода без КПН и НДС.
window.irFinanceTax=(()=>{
 const REGIMES={our_vat:"Общеустановленный режим, плательщик НДС",our:"Общеустановленный режим, без НДС",simple:"Упрощённая декларация"};
 const DEFAULTS={regime:"our_vat",prices_with_vat:true,vat:16,cit:20,simple:4,ipn:10,ipn_high:15,ipn_year_mrp:8500,deduction_mrp:30,opv:10,vosms:2,opvr:3.5,so:5,oosms:3,sn:6,mrp:4325,mzp:85000,opv_cap_mzp:50,vosms_cap_mzp:20,oosms_cap_mzp:40,so_min_mzp:1,so_max_mzp:7};
 const FIELDS=[["vat","НДС, %"],["cit","КПН, %"],["simple","Упрощённая декларация, % с дохода"],["ipn","ИПН, %"],["ipn_high","ИПН свыше порога, %"],["ipn_year_mrp","Порог ИПН в год, МРП"],["deduction_mrp","Вычет ИПН в месяц, МРП"],["opv","ОПВ работника, %"],["vosms","ВОСМС работника, %"],["opvr","ОПВР работодателя, %"],["so","Соц. отчисления (СО), %"],["oosms","ООСМС работодателя, %"],["sn","Социальный налог, %"],["mrp","МРП, тг"],["mzp","МЗП, тг"]];
 const n=v=>{const x=Number(String(v??"").replace(/\s/g,"").replace(",","."));return Number.isFinite(x)?x:0};
 const norm=t=>{const o={...DEFAULTS,...(t&&typeof t==="object"?t:{})};for(const k in DEFAULTS)if(typeof DEFAULTS[k]==="number")o[k]=n(o[k]);if(!REGIMES[o.regime])o.regime=DEFAULTS.regime;o.prices_with_vat=o.prices_with_vat!==false;return o};
 async function load(){try{return norm(await window.irCompanyData.get("tax"))}catch{return norm(null)}}
 const vatOn=t=>t.regime==="our_vat";
 // документ расхода: vat — с НДС (НДС и КПН в зачёт), our — ИП на ОУР без НДС (КПН в зачёт), simple — ИП на упрощёнке, none — без документов (не в зачёт КПН)
 const DOCS={vat:"С НДС — счёт-фактура (НДС и КПН в зачёт)",our:"ИП на общеустановленном, без НДС (в зачёт КПН)",simple:"ИП на упрощёнке (не в зачёт КПН)",none:"Без документов (не в зачёт КПН)"};
 const docOf=e=>DOCS[e?.doc]?e.doc:e?.with_vat?"vat":"our";
 // НДС внутри суммы (сумма с НДС) или сверху (сумма без НДС)
 const vatIn=(amount,t,withVat=true)=>vatOn(t)&&withVat?amount*t.vat/(100+t.vat):0;
 // зарплата за месяц одного работника: начислено → удержания, на руки, налоги работодателя
 function salary(gross,t,o={}){
  const g=Math.max(0,n(gross)),mzp=t.mzp,mrp=t.mrp,p=x=>x/100;
  const opv=Math.min(g,t.opv_cap_mzp*mzp)*p(t.opv),vosms=Math.min(g,t.vosms_cap_mzp*mzp)*p(t.vosms);
  const ded=o.noDeduct?0:t.deduction_mrp*mrp,base=Math.max(0,g-opv-vosms-ded),thr=t.ipn_year_mrp*mrp/12;
  const ipn=Math.min(base,thr)*p(t.ipn)+Math.max(0,base-thr)*p(t.ipn_high);
  const opvr=Math.min(g,t.opv_cap_mzp*mzp)*p(t.opvr),so=g>0?Math.min(Math.max(g-opv,t.so_min_mzp*mzp),t.so_max_mzp*mzp)*p(t.so):0;
  const oosms=Math.min(g,t.oosms_cap_mzp*mzp)*p(t.oosms),sn=t.regime==="simple"?0:Math.max(0,g-opv-vosms)*p(t.sn);
  const held=opv+vosms+ipn,employer=opvr+so+oosms+sn;
  return{gross:g,ded,opv,vosms,ipn,held,net:g-held,opvr,so,oosms,sn,employer,cost:g+employer}
 }
 // начислено по сумме на руки (налоги сверху)
 function grossOf(net,t,o={}){const want=Math.max(0,n(net));if(!want)return 0;let lo=want,hi=want*2+1e6;while(salary(hi,t,o).net<want)hi*=2;for(let i=0;i<60;i++){const mid=(lo+hi)/2;if(salary(mid,t,o).net<want)lo=mid;else hi=mid}return Math.round(hi*100)/100}
 // запись зарплаты: entered — введено, on_hand — это на руки, unofficial — часть неофициально, official — из них официально (так же на руки или начислено)
 function salaryParts(e,t){const ent=n(e.entered??e.amount),hand=!!e.on_hand,un=!!e.unofficial,off=un?Math.min(n(e.official),ent):ent;
  const o={noDeduct:e.no_deduct===true},gross=hand?grossOf(off,t,o):off,cash=Math.max(0,ent-off),s=salary(gross,t,o);return{gross,cash,net:s.net+cash,paid:gross+cash,s}}
 // итог объекта: docs — закрывающие документы [{date,amount}], exps — расходы [{month,category,amount,with_vat,worker}]
 function totals(docs,exps,t){
  const months={},m=k=>months[k]||(months[k]={month:k,revenue:0,vat_out:0,expenses:0,vat_in:0,salary:0,held:0,employer:0,nodeduct:0,by:{}});
  for(const d of docs){const k=String(d.date||"").slice(0,7)||"—",r=m(k),a=n(d.amount);const v=vatOn(t)?(t.prices_with_vat?a*t.vat/(100+t.vat):a*t.vat/100):0;r.revenue+=t.prices_with_vat||!vatOn(t)?a:a+v;r.vat_out+=v}
  const pay={},ded={};
  for(const e of exps){const k=String(e.month||"").slice(0,7)||"—",r=m(k),a=n(e.amount);r.by[e.category]=(r.by[e.category]||0)+a;
   if(e.category==="salary"){const w=k+"|"+(e.worker_id||e.worker||e.id),sp=e.entered!=null?salaryParts(e,t):{gross:a,cash:0,paid:a};pay[w]=(pay[w]||0)+sp.gross;if(e.no_deduct!==true)ded[w]=1;r.salary+=sp.paid;r.cash=(r.cash||0)+sp.cash;r.nodeduct+=sp.cash}
   else{const dk=docOf(e),v=vatIn(a,t,dk==="vat");r.expenses+=a;r.vat_in+=v;if(dk==="simple"||dk==="none")r.nodeduct+=a}}
  for(const w in pay){const s=salary(pay[w],t,{noDeduct:!ded[w]}),r=m(w.split("|")[0]);r.held+=s.held;r.employer+=s.employer}
  const list=Object.values(months).sort((a,b)=>a.month.localeCompare(b.month));
  const sum=k=>list.reduce((s,r)=>s+r[k],0);
  const revenue=sum("revenue"),vat_out=sum("vat_out"),vat_in=sum("vat_in"),expenses=sum("expenses"),sal=sum("salary"),held=sum("held"),employer=sum("employer"),nodeduct=sum("nodeduct"),cash=list.reduce((s,r)=>s+(r.cash||0),0);
  const netRevenue=revenue-vat_out,netExp=expenses-vat_in,vat_pay=Math.max(0,vat_out-vat_in);
  const before=netRevenue-netExp-sal-employer;
  const cit_base=before+nodeduct;
 const income_tax=t.regime==="simple"?netRevenue*t.simple/100:Math.max(0,cit_base)*t.cit/100;
  for(const r of list){r.vat_pay=r.vat_out-r.vat_in}
  return{months:list,revenue,vat_out,vat_in,vat_pay,expenses,salary:sal,held,employer,netRevenue,before,nodeduct,cit_base,income_tax,cash,profit:before-income_tax,taxes:vat_pay+held+employer+income_tax,spent:expenses+sal+employer}
 }
 // Аванс и гарантийные удержания (просьба инженера 02.12.2026 «предоплата, гарантийные удержания?»): аванс — % от суммы
 // договора или суммой; из каждого закрывающего документа по порядку дат зачитывается % аванса (по умолчанию — тот же %,
 // что аванс от договора), пока не зачтён весь полученный аванс (пока аванс не внесён — по условиям); гарантийное
 // удержание — % от каждого документа, к возврату по сроку условий. Оплаты заказчика — аванс, по документам, возврат удержания.
 function settle(docs,terms,payments,contract){
  const n=v=>{const x=Number(String(v??"").replace(/\s/g,"").replace(",","."));return Number.isFinite(x)?x:0};
  const t=terms||{},pays=payments||[],sum=k=>pays.filter(p=>p.kind===k).reduce((s,p)=>s+n(p.amount),0);
  // аванс «суммой» до 100 при пустом % — это проценты (инженер вписал 10 и получил «аванс 10 тг», 02.12.2026)
  const amt=n(t.advance_amount),pctAmt=amt>0&&amt<=100&&!(n(t.advance_pct)>0);
  const advance=amt>0&&!pctAmt?amt:contract*(pctAmt?amt:n(t.advance_pct))/100;
  const offPct=n(t.offset_pct)>0?n(t.offset_pct):n(t.advance_pct)>0?n(t.advance_pct):contract>0?advance/contract*100:0;
  const advPaid=sum("advance"),base=advPaid>0?advPaid:advance,retPct=n(t.retention_pct);
  let left=base;const rows=[...docs].sort((a,b)=>String(a.date||"").localeCompare(String(b.date||""))).map(d=>{const a=n(d.amount),off=Math.max(0,Math.min(left,a*offPct/100));left-=off;const ret=a*retPct/100;return{...d,amount:a,offset:off,retention:ret,pay:a-off-ret}});
  const tot=k=>rows.reduce((s,r)=>s+r[k],0),actPaid=sum("act"),retBack=sum("retention");
  return{advance,offset_pct:offPct,retention_pct:retPct,adv_paid:advPaid,adv_left:Math.max(0,advance-advPaid),offset:tot("offset"),adv_open:Math.max(0,base-tot("offset")),closed:tot("amount"),retention:tot("retention"),due:tot("pay"),act_paid:actPaid,debt:tot("pay")-actPaid,ret_back:retBack,ret_left:tot("retention")-retBack,paid:advPaid+actPaid+retBack,rows}
 }
 return{REGIMES,DEFAULTS,FIELDS,DOCS,docOf,norm,load,salary,grossOf,salaryParts,totals,vatOn,settle}
})();
// Шифрование финансов (просьба инженера 02.12.2026 «финансы надо зашифровать чтобы при утечке базы ничего не понятно
// было»): строка раздела «finance» в базе и на сервере — record_type "finance_enc", пустое название и data {v,iv,ct}:
// AES-256-GCM от {record_type,title,data}. Ключ — из пароля финансов (PBKDF2-SHA256, 600 000 повторов); пароль задаёт
// администратор, каждый с правом «Финансы» вводит его один раз на своём компьютере, ключ хранится вне базы, защищённым
// Windows (src/finance-key.js). Строка "finance_check" в каждом объекте — проверка пароля. Без ключа — ни одной цифры.
window.irFinanceCrypto=(()=>{
 const ENC="finance_enc",CHECK="finance_check",OK="ir-project-finance-ok",SALT="IR Project · финансы · v1",ROUNDS=600000;
 const te=new TextEncoder(),td=new TextDecoder();
 const b64=buf=>{const u=new Uint8Array(buf);let s="";for(let i=0;i<u.length;i+=0x8000)s+=String.fromCharCode.apply(null,u.subarray(i,i+0x8000));return btoa(s)};
 const unb64=s=>Uint8Array.from(atob(String(s||"")),c=>c.charCodeAt(0));
 // (канал главного процесса появляется после перезапуска программы — до него понятная просьба, а не «No handler»)
 const invoke=m=>window.irProject?.ai?.invoke?irProject.ai.invoke("ai-settings:finance-key",m).catch(e=>{if(/no handler/i.test(String(e?.message||e)))throw Error("Закройте и снова откройте программу — после обновления");throw e}):Promise.reject(Error("Нет связи с программой"));
 let key=null;
 const importKey=raw=>crypto.subtle.importKey("raw",unb64(raw),{name:"AES-GCM"},false,["encrypt","decrypt"]);
 async function derive(password){
  const base=await crypto.subtle.importKey("raw",te.encode(String(password)),"PBKDF2",false,["deriveBits"]);
  return b64(await crypto.subtle.deriveBits({name:"PBKDF2",hash:"SHA-256",salt:te.encode(SALT),iterations:ROUNDS},base,256))
 }
 async function encryptWith(k,value){const iv=crypto.getRandomValues(new Uint8Array(12));
  return{v:1,iv:b64(iv),ct:b64(await crypto.subtle.encrypt({name:"AES-GCM",iv},k,te.encode(JSON.stringify(value))))}}
 async function decryptWith(k,d){return JSON.parse(td.decode(await crypto.subtle.decrypt({name:"AES-GCM",iv:unb64(d.iv)},k,unb64(d.ct))))}
 async function load(){if(key)return key;try{const r=await invoke({op:"get"});if(r?.key)key=await importKey(r.key)}catch{}return key}
 const isCheck=r=>r?.record_type===CHECK,isEnc=r=>r?.record_type===ENC;
 // проверочная строка пароля из любого объекта (пароль один на всю компанию)
 async function anyCheck(){
  const objs=await irProject.data.objects.list().catch(()=>[]);
  for(const o of objs||[]){const rows=await irProject.data.forObject(String(o.id)).section("finance").list().catch(()=>[]);const c=(rows||[]).find(isCheck);if(c)return c}
  return null
 }
 // пароль → ключ; первый раз (проверки нет нигде) — пароль задаётся, иначе сверяется
 async function unlock(password,again){
  const pw=String(password||"");if(pw.length<8)throw Error("Пароль финансов — не короче 8 знаков");
  const check=await anyCheck(),raw=await derive(pw),k=await importKey(raw);
  if(check){let ok=false;try{ok=(await decryptWith(k,check.data||{}))===OK}catch{}if(!ok)throw Error("Неверный пароль финансов")}
  else{if(window.irAccess?.role&&window.irAccess.role()!=="admin")throw Error("Пароль финансов ещё не задан — его задаёт администратор");if(again!==pw)throw Error("Пароли не совпадают")}
  await invoke({op:"set",key:raw});key=k;return{first:!check}
 }
 async function forget(){key=null;await invoke({op:"clear"}).catch(()=>{})}
 const checkRecord=async()=>({record_type:CHECK,title:"",data:await encryptWith(await load(),OK)});
 const seal=async payload=>({record_type:ENC,title:"",data:await encryptWith(await load(),{record_type:payload.record_type||"",title:payload.title||"",data:payload.data||{}})});
 // строки из базы → как раньше {id, record_type, title, data}; проверка пропускается; не расшифрованные считаются
 async function open(rows){
  const k=await load(),out=[];let bad=0;
  for(const r of rows||[]){if(isCheck(r))continue;
   if(isEnc(r)){if(!k){bad++;continue}try{const v=await decryptWith(k,r.data||{});out.push({...r,record_type:v.record_type,title:v.title,data:v.data||{}})}catch{bad++}}
   else out.push({...r,plain:true})}
  out.bad=bad;return out
 }
 // все объекты сразу: старые открытые строки — в шифр, проверка пароля — в каждый объект с финансами (у кого право изменять)
 async function sealAll(){
  if(!await load()||!(window.irAccess?.canEdit?.("finance")))return 0;let n=0;
  const objs=await irProject.data.objects.list().catch(()=>[]);
  for(const o of objs||[]){const api=irProject.data.forObject(String(o.id)).section("finance");const rows=await api.list().catch(()=>[]);if(!rows?.length)continue;
   for(const r of rows)if(["finance_rate","finance_document"].includes(r.record_type)){await api.update(r.id,await seal(r));n++}
   if(!rows.some(isCheck))await api.create(await checkRecord())}
  return n
 }
 return{load,unlock,forget,open,seal,sealAll,checkRecord,anyCheck,isCheck,ENC,CHECK}
})();
window.irFinancePage=async function(objectId){
 const oid=String(objectId||"");if(!oid)return;
 // без права «Финансы» по роли — ни одной строки финансов из базы (просьба инженера 02.12.2026)
 if(window.irAccess?.canView&&!window.irAccess.canView("finance")){location.hash=`/objects/object/${oid}`;return}
 const app=document.getElementById("app"),root=irProject.data.forObject(oid),api=root.section("finance"),wtApi=root.section("work-types"),marksApi=root.section("marks"),object=await irProject.data.objects.get(oid);
 if(!object){location.hash="/objects";return}
 const canEdit=()=>window.irAccess?window.irAccess.canEdit("finance"):false;
 const arr=v=>Array.isArray(v)?v:[];
 const esc=v=>String(v??"").replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
 const num=v=>{const n=Number(String(v??"").trim().replace(/\s/g,"").replace(",","."));return Number.isFinite(n)?n:0};
 const fmt=v=>{const n=num(v);return Number.isInteger(n)?n.toLocaleString("ru-RU"):Number(n.toFixed(4)).toLocaleString("ru-RU",{maximumFractionDigits:4})};
 const money=v=>Math.round(num(v)).toLocaleString("ru-RU")+" тг";
 const dmy=v=>{const s=String(v||"").slice(0,10);if(!/^\d{4}-\d{2}-\d{2}$/.test(s))return s||"—";const[y,m,d]=s.split("-");return d+"."+m+"."+y};
 const norm=v=>String(v??"").trim().toLowerCase().replace(/\s+/g," ");
 const markTotal=x=>{const d=x?.data||x||{},raw=d.total_value??d.total_volume;if(raw!==undefined&&raw!==null&&String(raw).trim()!=="")return num(raw);return num(d.qty??d.count)*num(d.unit_volume??d.volume_one)};
 const docTypeText=t=>t==="invoice"?"Накладная":"АВР";
 // суммы в полях — с пробелами между разрядами, «23 307 478,51» (инженер 02.12.2026 «вот так суммы не ставь, разделяй»);
 // num() пробелы и запятую понимает
 const grp=v=>{let t=String(v??"").replace(/[\s ]/g,"").replace(".",",");if(!t)return"";const neg=t[0]==="-"?"-":"",m=/^-?(\d*)(,?)(\d*)/.exec(t)||[];const i=(m[1]||"").replace(/^0+(?=\d)/,""),g=i.replace(/\B(?=(\d{3})+(?!\d))/g," ");return neg+g+(m[2]||"")+(m[3]||"").slice(0,4)};
 const grpNum=v=>v===""||v===null||v===undefined?"":grp(Number(Math.round(num(v)*100)/100));
 const fmtAll=(root=document)=>root.querySelectorAll('input[inputmode="decimal"]').forEach(i=>{if(i.value)i.value=grp(i.value)});
 if(!window.__irGrpBound){window.__irGrpBound=true;document.addEventListener("input",e=>{const i=e.target;if(!(i instanceof HTMLInputElement)||i.inputMode!=="decimal"||!i.closest(".finance-page,.finance-dialog"))return;const pos=i.selectionStart??i.value.length,before=i.value.slice(0,pos).replace(/[\s ]/g,"").length,v=grp(i.value);if(v===i.value)return;i.value=v;let n=0,p=0;while(p<v.length&&n<before){if(!/\s/.test(v[p]))n++;p++}try{i.setSelectionRange(p,p)}catch{}},true)}
 // (проверка ключа — после объявлений выше: экран пароля пользуется esc и object; 1.12.373 падал на esc)
 const fc=window.irFinanceCrypto;
 if(!await fc.load())return lockScreen();
 let [rawRows,workRows,markRows]=await Promise.all([api.list().catch(()=>[]),wtApi.list().catch(()=>[]),marksApi.list().catch(()=>[])]);
 const contractsOf=await root.section("object-meta").list().then(r=>{const c=(r||[]).filter(x=>x.record_type==="contract"&&(!Array.isArray(x.data?.show_in)||x.data.show_in.includes("finance")));return id=>c.filter(x=>(x.data?.work_type_ids||[]).map(String).includes(String(id))).map(x=>{const d=x.data||{},m=String(d.date||"").match(/^(\d{4})-(\d{2})-(\d{2})/);return"Договор № "+(d.number||"—")+(m?` от ${m[3]}.${m[2]}.${m[1]}`:"")})}).catch(()=>()=>[]);
 let financeRows=await fc.open(rawRows);
 let tax=await window.irFinanceTax.load(),workersData=await window.irCompanyData.get("workers").catch(()=>null);
 const reload=async()=>{financeRows=await fc.open(await api.list().catch(()=>[]))};
 const save=async(id,payload)=>{const sealed=await fc.seal(payload);if(id)await api.update(id,sealed);else await api.create(sealed)};
 // проверка пароля в этом объекте и старые открытые строки — в шифр (только у кого право изменять)
 if(canEdit()){try{
  if(!rawRows.some(fc.isCheck))await api.create(await fc.checkRecord());
  if(financeRows.some(r=>r.plain)&&await fc.sealAll())await reload()
 }catch(e){console.warn("Finance encryption:",e)}}
 const rec=r=>({id:r.id,record_type:r.record_type||"",title:r.title||"",...(r.data||{})});
 const finance=()=>financeRows.map(rec);
 const rateRows=()=>finance().filter(x=>x.record_type==="finance_rate");
 const documents=()=>finance().filter(x=>x.record_type==="finance_document").sort((a,b)=>String(b.date||"").localeCompare(String(a.date||""))||Number(b.id)-Number(a.id));
 // ---- Расходы и налоги (просьба инженера 02.12.2026: зарплаты по месяцам, субподрядчики, техника и крановщики…) ----
 const CATS={salary:"Зарплата",subcontract:"Субподрядчики",equipment:"Техника и крановщики",materials:"Материалы и расходники",travel:"Командировочные",transport:"Доставка и транспорт",rent:"Аренда",fuel:"ГСМ",ppe:"СИЗ и спецодежда",certs:"Квалификационные удостоверения",other:"Прочие"};
 const WHO={salary:"Работник",subcontract:"Организация",equipment:"Техника",materials:"Поставщик",travel:"Кому",transport:"Перевозчик",rent:"Что арендовано",fuel:"Поставщик",ppe:"Поставщик",certs:"Учебный центр",other:"Кому / за что"};
 const MONTHS=["январь","февраль","март","апрель","май","июнь","июль","август","сентябрь","октябрь","ноябрь","декабрь"];
 const monthText=k=>{const m=/^(\d{4})-(\d{2})$/.exec(String(k||""));return m?MONTHS[Number(m[2])-1]+" "+m[1]:"—"};
 const expenses=()=>finance().filter(x=>x.record_type==="finance_expense").map(x=>({...x,month:x.category==="salary"?String(x.month||"").slice(0,7):String(x.date||x.month||"").slice(0,7)})).sort((a,b)=>String(b.category==="salary"?b.month:b.date||"").localeCompare(String(a.category==="salary"?a.month:a.date||""))||Number(b.id)-Number(a.id));
 let expFilter="all";
 const T=window.irFinanceTax;
 const calc=()=>T.totals(documents().map(d=>({date:d.date,amount:totalDoc(d)})),expenses(),tax);
 // «Расчёты с субподрядчиками» (инженер 02.12.2026 «кому сколько за что оплатили и сколько осталось»): запись
 // finance_sub {name, contract:{number,date}, items:[{work_type_id,price,volume}], amount}; инженер 02.12.2026: цена за 1 ед.
 // по виду работ, сумма считается сама, предмета нет, договор — если есть; оплаты — расходы статьи «Субподрядчики» с той же организацией
 const subs=()=>finance().filter(x=>x.record_type==="finance_sub").sort((a,b)=>String(a.name||"").localeCompare(String(b.name||""),"ru"));
 const orgKey=v=>String(v||"").toLowerCase().replace(/[«»"'`]/g,"").replace(/\s+/g," ").trim();
 const subPays=name=>expenses().filter(e=>e.category==="subcontract"&&orgKey(e.who)===orgKey(name)).sort((a,b)=>String(a.date||"").localeCompare(String(b.date||"")));
 let openExp=null;
 const subItems=r=>arr(r?.items).filter(x=>num(x.price)>0);
 const subAmount=r=>subItems(r).length?subItems(r).reduce((s,x)=>s+num(x.price)*num(x.volume),0):num(r?.amount);
 function subsCard(allWorks){
  const recs=subs(),known=new Set(recs.map(r=>orgKey(r.name))),loose=[...new Map(expenses().filter(e=>e.category==="subcontract"&&e.who&&!known.has(orgKey(e.who))).map(e=>[orgKey(e.who),e.who])).values()];
  const wName=id=>{const w=allWorks.find(x=>String(x.id)===String(id));return w?w.name+(w.code?" · "+w.code:""):""};
  const list=[...recs.map(r=>({rec:r,name:r.name})),...loose.map(n=>({rec:null,name:n}))];
  let tc=0,tp=0;
  const rows=list.map(({rec,name})=>{const pays=subPays(name),paid=pays.reduce((s,e)=>s+num(e.amount),0),amount=subAmount(rec),left=amount-paid;tc+=amount;tp+=paid;
   const unitOf=id=>allWorks.find(x=>String(x.id)===String(id))?.unit||"";
   const wOf=id=>allWorks.find(x=>String(x.id)===String(id)),items=subItems(rec);
   const what=items.length?[]:[rec?.subject,...arr(rec?.work_type_ids).map(wName)].filter(Boolean);
   const tbl=items.length?`<div class="finance-sub-wt"><div class="finance-sub-wthead"><span>Вид работ</span><span>Шифр</span><span>Объём</span><span>Цена за 1 ед.</span><span>Сумма</span></div>${items.map((x,i)=>{const w=wOf(x.work_type_id),nm=w?.name||"Вид работы",same=i>0&&(wOf(items[i-1].work_type_id)?.name||"Вид работы")===nm;return`<div class="finance-sub-wtrow${same?" same":""}"><b>${same?"":esc(nm)}</b><span>${esc(w?.code||"—")}</span><span>${fmt(x.volume)} ${esc(unitOf(x.work_type_id))}</span><span>${money(x.price)}</span><b>${money(num(x.volume)*num(x.price))}</b></div>`}).join("")}</div>`:"";
   const ctr=rec?.contract?.number?`Договор № ${rec.contract.number}${rec.contract.date?" от "+dmy(rec.contract.date):""}`:"";
   return`<div class="finance-sub-row"><div><span>Субподрядчик</span><b>${esc(name)}</b>${rec&&T.DOCS[rec.doc]?`<small>${esc(SUB_DOCS[rec.doc])}</small>`:""}${ctr?`<small>${esc(ctr)}</small>`:""}${what.length?what.map(t=>`<small>${esc(t)}</small>`).join(""):rec?"":"<small>Цены не внесены</small>"}</div><div><span>Сумма договора</span><b>${amount?money(amount):"—"}</b></div><div><span>Оплачено</span><b>${money(paid)}</b>${pays.length?`<small class="finance-sub-pays">${pays.map(e=>`${dmy(e.date)} — ${money(e.amount)}${e.note?" · "+esc(e.note):""}`).join("<br>")}</small>`:"<small>оплат нет</small>"}</div><div><span>Осталось</span><b class="${amount&&left<-0.5?"neg":""}">${amount?money(Math.max(0,left)):"—"}</b>${amount&&left<-0.5?`<small class="neg">переплата ${money(-left)}</small>`:amount&&left<=0.5?"<small>оплачено полностью</small>":""}</div>${canEdit()?`<div class="finance-acts">${rec?'<i class="finance-lock-ico" title="Сохранено — изменить можно только кнопкой «Редактировать»"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg></i>':""}<button type="button" data-sub-pay="${esc(name)}">＋ Оплата</button><button type="button" data-sub-edit="${rec?rec.id:""}" data-sub-name="${esc(name)}">${rec?"Редактировать":"Внести цены"}</button>${rec?`<button type="button" class="danger" data-sub-delete="${rec.id}">Удалить</button>`:""}</div>`:"<div></div>"}${tbl}</div>`}).join("");
  return`<section class="finance-card finance-subs"><div class="finance-card-head"><div><h2>Расчёты с субподрядчиками</h2><p>Кому, за что, сколько по договору, сколько оплачено и сколько осталось. Оплаты — расходы статьи «Субподрядчики»</p></div>${canEdit()?'<button type="button" id="financeAddSub">＋ Субподрядчик</button>':""}</div><div class="finance-sub-head"><span>Субподрядчик</span><span>Сумма договора</span><span>Оплачено</span><span>Осталось</span><span></span></div><div class="finance-sub-list">${rows||'<div class="finance-empty">Субподрядчики пока не добавлены</div>'}</div>${list.length>1?`<div class="finance-sub-total"><span>Итого</span><b>${money(tc)}</b><b>${money(tp)}</b><b>${money(Math.max(0,tc-tp))}</b></div>`:""}${canEdit()?`<dialog id="financeSubDialog" class="finance-dialog"><form id="financeSubForm" novalidate><input type="hidden" name="id"><div class="finance-form-head"><div><h2 id="financeSubTitle">Субподрядчик</h2><p>Договор с субподрядчиком</p></div><button type="button" class="finance-x" id="financeSubX">×</button></div><div class="finance-rate-grid"><label class="finance-rate-work">Организация<input name="name" placeholder="ТОО «…»"></label><label>Договор №<input name="ctr_number" placeholder="если есть"></label><label>Дата договора<input type="date" name="ctr_date"></label><label class="finance-rate-work">Режим налогообложения субподрядчика<select name="doc">${Object.entries(T.DOCS).map(([k,v])=>`<option value="${k}">${esc(v)}</option>`).join("")}</select></label></div><div class="finance-sub-items"><div class="finance-sub-ihead"><span>Вид работы</span><span>Цена за 1 ед., тг</span><span>Объём</span><span>Сумма</span></div>${allWorks.map(w=>`<div class="finance-sub-item" data-wid="${esc(w.id)}"><div><b>${esc(w.name)}</b><small>${esc(w.code||"")}</small></div><input name="price" inputmode="decimal" placeholder="0"><span class="finance-unit-in"><input name="volume" inputmode="decimal" placeholder="${esc(fmt(vol(w)))}"><em>${esc(w.unit||"")}</em></span><b data-sum>—</b></div>`).join("")}<div class="finance-sub-itotal"><span>Сумма договора</span><b id="financeSubSum">0 тг</b></div></div><div class="finance-form-error" id="financeSubError" hidden></div><div class="actions"><button type="button" id="financeSubCancel">Отмена</button><button type="submit" class="primary">Сохранить</button></div></form></dialog>`:""}</section>`
 }
 const SUB_DOCS={vat:"С НДС (ТОО / ИП на ОУР с НДС)",our:"ОУР без НДС",simple:"ИП на упрощёнке",none:"Без документов"};
 function bindSubs(){
  if(!canEdit())return;
  const dlg=document.getElementById("financeSubDialog"),f=document.getElementById("financeSubForm"),err=document.getElementById("financeSubError");
  const rowsEl=()=>[...f.querySelectorAll(".finance-sub-item")];
  const recalc=()=>{let t=0;for(const r of rowsEl()){const pr=num(r.querySelector('[name="price"]').value),v=String(r.querySelector('[name="volume"]').value||"").trim(),vv=v===""?num(r.querySelector('[name="volume"]').placeholder):num(v),sm=pr*vv;t+=sm;r.querySelector("[data-sum]").textContent=pr>0?money(sm):"—";r.classList.toggle("on",pr>0)}document.getElementById("financeSubSum").textContent=money(t)};
  f.querySelectorAll('.finance-sub-item input').forEach(i=>i.oninput=recalc);
  const open=(rec,name)=>{f.reset();err.hidden=true;f.elements.id.value=rec?.id||"";f.elements.name.value=rec?.name||name||"";f.elements.ctr_number.value=rec?.contract?.number||"";f.elements.ctr_date.value=rec?.contract?.date||"";f.elements.doc.value=T.DOCS[rec?.doc]?rec.doc:(T.vatOn(tax)?"vat":"our");const items=arr(rec?.items);for(const r of rowsEl()){const it=items.find(x=>String(x.work_type_id)===r.dataset.wid);r.querySelector('[name="price"]').value=it&&num(it.price)>0?grpNum(it.price):"";r.querySelector('[name="volume"]').value=it&&num(it.price)>0?grpNum(it.volume):""}recalc();document.getElementById("financeSubTitle").textContent=rec?"Изменить договор субподрядчика":"Субподрядчик";dlg.showModal();fmtAll(dlg)};
  document.getElementById("financeAddSub").onclick=()=>open(null,"");
  document.querySelectorAll("[data-sub-edit]").forEach(b=>b.onclick=()=>open(subs().find(x=>String(x.id)===b.dataset.subEdit)||null,b.dataset.subName));
  document.querySelectorAll("[data-sub-pay]").forEach(b=>b.onclick=()=>openExp&&openExp(null,{category:"subcontract",who:b.dataset.subPay}));
  document.querySelectorAll("[data-sub-delete]").forEach(b=>b.onclick=async()=>{const x=subs().find(r=>String(r.id)===b.dataset.subDelete);if(!x||!confirm(`Удалить договор с «${x.name}»? Оплаты в расходах останутся.`))return;await api.remove(x.id);await reload();draw()});
  document.getElementById("financeSubX").onclick=document.getElementById("financeSubCancel").onclick=()=>dlg.close();
  f.onsubmit=async e=>{e.preventDefault();const name=String(f.elements.name.value||"").trim();if(!name){err.textContent="Укажите организацию.";err.hidden=false;return}
   const id=f.elements.id.value;if(subs().some(x=>String(x.id)!==String(id)&&orgKey(x.name)===orgKey(name))){err.textContent="Такой субподрядчик уже есть.";err.hidden=false;return}
   const items=rowsEl().map(r=>{const pr=num(r.querySelector('[name="price"]').value),vi=r.querySelector('[name="volume"]'),v=String(vi.value||"").trim();return{work_type_id:r.dataset.wid,price:pr,volume:v===""?num(vi.placeholder):num(v)}}).filter(x=>x.price>0);
   const number=String(f.elements.ctr_number.value||"").trim(),data={name,items,doc:f.elements.doc.value,amount:items.reduce((s,x)=>s+x.price*x.volume,0)};if(number)data.contract={number,date:f.elements.ctr_date.value||""};
   await save(id,{record_type:"finance_sub",title:name,data});await reload();dlg.close();draw()};
 }
 const workerList=()=>Array.isArray(workersData?.list)?workersData.list:[];
 function expensesTable(){
  const all=expenses(),list=expFilter==="all"?all:all.filter(x=>x.category===expFilter),by={};for(const e of all)by[e.category]=(by[e.category]||0)+num(e.amount);
  const chips=`<div class="finance-chips"><button type="button" data-exp-filter="all" class="${expFilter==="all"?"on":""}">Все · ${money(all.reduce((s,e)=>s+num(e.amount),0))}</button>${Object.keys(CATS).filter(k=>by[k]).map(k=>`<button type="button" data-exp-filter="${k}" class="${expFilter===k?"on":""}">${CATS[k]} · ${money(by[k])}</button>`).join("")}</div>`;
  const rows=list.map(e=>{const sal=e.category==="salary",sp=sal?T.salaryParts(e,tax):null,s=sp?sp.s:null,eq=e.category==="equipment";
   const what=[esc(e.who||e.worker||"—"),eq&&e.operator?"крановщик: "+esc(e.operator):"",eq&&num(e.qty)?fmt(e.qty)+" ч × "+money(e.rate):"",(()=>{const l=[...arr(e.ppe),...arr(e.certs)];if(!l.length)return"";const n=new Set(l.map(x=>x.worker).filter(Boolean)).size,q=l.reduce((t,x)=>t+(num(x.qty)||1),0);return(n?n+" чел. · ":"")+(e.category==="certs"?q+" удостов.":q+" шт.")})(),e.note?esc(e.note):""].filter(Boolean);
   return`<div class="finance-exp-row"><div><span>Дата</span><b>${sal?monthText(e.month):dmy(e.date)}</b></div><div><span>Статья</span><b>${CATS[e.category]||"Прочие"}</b></div><div><span>Кому / что</span><b>${what[0]}</b>${what.length>1?`<small>${what.slice(1).join(" · ")}</small>`:""}</div><div><span>Сумма</span><b>${money(e.amount)}</b>${sal?`<small>${sp.cash>0?`официально ${money(sp.gross)} · неофициально ${money(sp.cash)} · `:""}на руки ${money(sp.net)} · налоги +${money(s.employer+s.held)}</small>`:`<small>${T.vatOn(tax)&&T.docOf(e)==="vat"?`в т.ч. НДС ${money(num(e.amount)*tax.vat/(100+tax.vat))} · `:""}${{vat:"с НДС",our:"ИП на ОУР",simple:"ИП упрощёнка — не в зачёт КПН",none:"без документов — не в зачёт КПН"}[T.docOf(e)]}</small>`}</div>${canEdit()?`<div class="finance-acts"><i class="finance-lock-ico" title="Сохранено — изменить можно только кнопкой «Редактировать»"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg></i><button type="button" data-exp-edit="${e.id}">Редактировать</button><button type="button" class="danger" data-exp-delete="${e.id}">Удалить</button></div>`:"<div></div>"}</div>`}).join("");
  return`<section class="finance-card finance-expenses"><div class="finance-card-head"><div><h2>Расходы</h2><p>Зарплата по месяцам, субподрядчики, техника и крановщики, материалы и прочее</p></div>${canEdit()?'<button type="button" id="financeAddExp">＋ Добавить расход</button>':""}</div>${all.length?chips:""}<div class="finance-exp-head"><span>Дата / месяц</span><span>Статья</span><span>Кому / что</span><span>Сумма</span><span></span></div><div class="finance-exp-list">${rows||'<div class="finance-empty">Расходы пока не добавлены</div>'}</div></section>`
 }
 function taxCard(t){
  const vat=T.vatOn(tax);
  const rows=t.months.map(r=>`<div class="finance-tax-row"><div><span>Месяц</span><b>${monthText(r.month)}</b></div><div><span>Закрыто</span><b>${money(r.revenue)}</b></div><div><span>Расходы</span><b>${money(r.expenses+r.salary)}</b></div>${vat?`<div><span>НДС к уплате</span><b class="${r.vat_pay<0?"neg":""}">${money(r.vat_pay)}</b><small>${money(r.vat_out)} − ${money(r.vat_in)}</small></div>`:""}<div><span>С зарплаты</span><b>${money(r.held+r.employer)}</b><small>удержано ${money(r.held)} · работодатель ${money(r.employer)}</small></div></div>`).join("");
  return`<section class="finance-card finance-taxes"><div class="finance-card-head"><div><h2>Налоги</h2><p>${esc(T.REGIMES[tax.regime])}. Считаются сами; ставки — «Профиль компании → Налоги»</p></div></div><div class="finance-tax-head ${vat?"":"novat"}"><span>Месяц</span><span>Закрыто</span><span>Расходы</span>${vat?"<span>НДС к уплате</span>":""}<span>С зарплаты</span></div><div class="finance-tax-list ${vat?"":"novat"}">${rows||'<div class="finance-empty">Нет закрытых документов и расходов</div>'}</div><div class="finance-tax-total">${vat?`<div><span>НДС ${fmt(tax.vat)}% к уплате</span><b>${money(t.vat_pay)}</b><small>начислено ${money(t.vat_out)} − в зачёт ${money(t.vat_in)}</small></div>`:""}<div><span>С зарплаты</span><b>${money(t.held+t.employer)}</b><small>ИПН, ОПВ, ВОСМС ${money(t.held)} · ОПВР, СО, ООСМС, соцналог ${money(t.employer)}${t.cash>0?` · неофициально выплачено ${money(t.cash)} — без налогов`:""}</small></div><div><span>${tax.regime==="simple"?"Упрощённая декларация "+fmt(tax.simple)+"%":"КПН "+fmt(tax.cit)+"% (оценка)"}</span><b>${money(t.income_tax)}</b><small>${tax.regime==="simple"?"с дохода":`с базы ${money(Math.max(0,t.cit_base))}`+(t.nodeduct>0?` (+${money(t.nodeduct)} не в зачёт)`:"")}</small></div><div class="all"><span>Всего налогов</span><b>${money(t.taxes)}</b></div></div></section>`
 }
 function expDialog(){if(!canEdit())return"";return`<dialog id="financeExpDialog" class="finance-dialog finance-exp-dialog"><form id="financeExpForm" novalidate><input type="hidden" name="id"><div class="finance-form-head"><div><h2 id="financeExpTitle">Добавить расход</h2><p>Выберите статью расхода</p></div><button type="button" class="finance-x" id="financeExpX">×</button></div><datalist id="financeWorkers"></datalist><datalist id="financeSubs"></datalist><datalist id="financePast"></datalist><div class="finance-rate-grid"><label>Статья<select name="category">${Object.entries(CATS).map(([k,v])=>`<option value="${k}">${v}</option>`).join("")}</select></label><label data-f="date">Дата<input type="date" name="date"></label><label data-f="month">Месяц<span class="finance-month"><select data-mm>${MONTHS.map((m,i)=>`<option value="${String(i+1).padStart(2,"0")}">${m[0].toUpperCase()+m.slice(1)}</option>`).join("")}</select><select data-yy>${Array.from({length:9},(_,i)=>new Date().getFullYear()-5+i).map(y=>`<option value="${y}">${y}</option>`).join("")}</select></span><input type="hidden" name="month"></label><label data-f="workerpick" class="finance-rate-work">Работник<select name="workerpick"></select></label><label data-f="subpick" class="finance-rate-work">Субподрядчик<select name="subpick" id="financeExpSub"></select><small class="finance-sub-info" id="financeExpSubInfo"></small></label><label data-f="who" class="finance-rate-work"><em id="financeExpWho">Кому</em><input name="who" list="" placeholder=""></label><label data-f="operator">Крановщик<input name="operator" list="financeWorkers" placeholder="ФИО"></label><label data-f="qty">Часов (смен)<input name="qty" inputmode="decimal" placeholder="0"></label><label data-f="rate">Ставка за час, тг<input name="rate" inputmode="decimal" placeholder="0"></label><div data-f="ppe" class="finance-rate-work finance-ppe"><div id="financePpeList"></div><div class="finance-ppe-bar"><button type="button" id="financePpeAddW">＋ Работник</button><label id="financePpeUntilL">Действует до<input type="date" id="financePpeUntil"></label><span class="finance-ppe-grand">Итого <b id="financePpeGrand">—</b></span></div><datalist id="financePpeItems"></datalist></div><div data-f="salflags" class="finance-rate-work finance-checks"><label class="finance-check"><input type="checkbox" name="on_hand"> Сумма на руки — налоги сверху</label><label class="finance-check"><input type="checkbox" name="unofficial"> Часть неофициально</label><label class="finance-check"><input type="checkbox" name="deduct" checked> Вычет ${fmt(tax.deduction_mrp)} МРП</label></div><label><em id="financeExpAmountL">Сумма, тг</em><input name="amount" inputmode="decimal" placeholder="0"></label><label data-f="official"><em id="financeExpOffL">Из них официально, тг</em><input name="official" inputmode="decimal" placeholder="0"></label><label data-f="vat" class="finance-rate-work">Документы<select name="doc">${Object.entries(T.DOCS).map(([k,v])=>`<option value="${k}">${v}</option>`).join("")}</select></label><label data-f="note" class="finance-rate-work">Примечание<input name="note" placeholder="Договор, счёт, что именно"></label><div class="finance-rate-sum" id="financeExpCalc"></div></div><div class="finance-form-error" id="financeExpError" hidden></div><div class="actions"><button type="button" id="financeExpCancel">Отмена</button><button type="submit" class="primary">Сохранить</button></div></form></dialog>`}
 function bindExpenses(){
  document.querySelectorAll("[data-exp-filter]").forEach(b=>b.onclick=()=>{expFilter=b.dataset.expFilter;draw()});
  if(!canEdit())return;
  const dlg=document.getElementById("financeExpDialog"),f=document.getElementById("financeExpForm"),err=document.getElementById("financeExpError"),E=f.elements;
  document.getElementById("financeSubs").innerHTML=subs().map(r=>`<option value="${esc(r.name)}">${esc(r.subject||"")}</option>`).join("");document.getElementById("financeWorkers").innerHTML=workerList().map(w=>`<option value="${esc(w.name)}">${esc(w.position||"")}</option>`).join("");
  const show=()=>{const c=E.category.value,sal=c==="salary",eq=c==="equipment",pick=c==="subcontract"&&subs().length>0,wp=sal&&workerList().length>0,vis={workerpick:wp,subpick:pick,date:!sal,month:sal,who:wp?E.workerpick.value==="":!pick||E.subpick.value==="",operator:eq,qty:eq,rate:eq,vat:!sal,note:!sal,ppe:c==="ppe"||c==="certs",salflags:sal,official:sal&&E.unofficial.checked};
   f.querySelectorAll("[data-f]").forEach(l=>l.hidden=!vis[l.dataset.f]);document.getElementById("financeExpWho").textContent=WHO[c]||"Кому";E.who.setAttribute("list","");pastFill();E.who.placeholder=sal?"ФИО — из списка «Работники» или вручную":eq?"Например: автокран 25 т":"";
   document.getElementById("financeExpAmountL").textContent=sal?(E.on_hand.checked?"На руки за месяц, тг":"Начислено за месяц, тг"):"Сумма, тг";document.getElementById("financeExpOffL").textContent=E.on_hand.checked?"Из них официально на руки, тг":"Из них официально начислено, тг";E.amount.readOnly=eq;calcShow()};
  const calcShow=()=>{const c=E.category.value,box=document.getElementById("financeExpCalc");if(c==="equipment")E.amount.value=grpNum(num(E.qty.value)*num(E.rate.value)||"");
   if(c==="salary"){const sp=T.salaryParts({entered:num(E.amount.value),on_hand:E.on_hand.checked,unofficial:E.unofficial.checked,official:num(E.official.value),no_deduct:!E.deduct.checked},tax),s=sp.s;box.innerHTML=`<span>${sp.cash>0?`Официально начислено ${money(sp.gross)} · неофициально ${money(sp.cash)} — без налогов, в КПН не идёт<br>`:E.on_hand.checked?`Начислено ${money(sp.gross)}<br>`:""}${sp.cash>0?"Официально на руки":"На руки"} ${money(s.net)} · удержано ${money(s.held)} (ИПН ${money(s.ipn)}${s.ded?` с вычетом ${money(s.ded)}`:" без вычета"}, ОПВ ${money(s.opv)}, ВОСМС ${money(s.vosms)})<br>Сверху работодатель ${money(s.employer)} (ОПВР ${money(s.opvr)}, СО ${money(s.so)}, ООСМС ${money(s.oosms)}, соцналог ${money(s.sn)})</span><b>${money(s.cost+sp.cash)}</b>`}
   else box.innerHTML=`<span>${E.doc.value==="vat"&&T.vatOn(tax)?"в т.ч. НДС "+money(num(E.amount.value)*tax.vat/(100+tax.vat)):"Сумма расхода"}</span><b>${money(E.amount.value)}</b>`};
  // при статье «Субподрядчики» — выбор из «Расчётов с субподрядчиками» и сразу договор, сумма, оплачено, осталось (инженер 02.12.2026)
  const subInfo=()=>{const r=subs().find(x=>String(x.id)===E.subpick.value),box=document.getElementById("financeExpSubInfo");if(!r){box.textContent="";return}
   const paid=subPays(r.name).filter(e=>String(e.id)!==String(E.id.value)).reduce((s,e)=>s+num(e.amount),0),amt=subAmount(r);
   box.textContent=[r.contract?.number?`Договор № ${r.contract.number}${r.contract.date?" от "+dmy(r.contract.date):""}`:"",amt?`по договору ${money(amt)}`:"",`оплачено ${money(paid)}`,amt?`осталось ${money(Math.max(0,amt-paid))}`:""].filter(Boolean).join(" · ")};
  const subSel=who=>{E.subpick.innerHTML=subs().map(r=>`<option value="${esc(r.id)}">${esc(r.name)}</option>`).join("")+'<option value="">Другая организация — вписать</option>';const r=subs().find(x=>orgKey(x.name)===orgKey(who));E.subpick.value=r?String(r.id):who?"":(subs()[0]?String(subs()[0].id):"");if(r||!who)E.who.value=r?r.name:(subs()[0]?.name||"");const rr=r||(!who?subs()[0]:null);if(rr&&T.DOCS[rr.doc]&&!E.id.value)E.doc.value=rr.doc;subInfo()};
  E.subpick.onchange=()=>{const r=subs().find(x=>String(x.id)===E.subpick.value);E.who.value=r?r.name:"";if(r&&T.DOCS[r.doc])E.doc.value=r.doc;subInfo();show();if(!r)E.who.focus()};
  const mm=f.querySelector("[data-mm]"),yy=f.querySelector("[data-yy]");
  const monthPut=()=>{const m=/^(\d{4})-(\d{2})/.exec(E.month.value||"");if(!m)return;if(![...yy.options].some(o=>o.value===m[1]))yy.insertAdjacentHTML("beforeend",`<option value="${m[1]}">${m[1]}</option>`);yy.value=m[1];mm.value=m[2]};
  const workerSel=who=>{const list=workerList();E.workerpick.innerHTML=list.map(w=>`<option value="${esc(w.name)}">${esc(w.name)}${w.position?" — "+esc(w.position):""}</option>`).join("")+'<option value="">Другой — вписать</option>';const hit=list.find(w=>String(w.name||"").trim().toLowerCase()===String(who||"").trim().toLowerCase());E.workerpick.value=hit?hit.name:who?"":(list[0]?.name||"");if(hit||!who)E.who.value=E.workerpick.value};
  E.workerpick.onchange=()=>{E.who.value=E.workerpick.value;show();if(!E.workerpick.value)E.who.focus()};
  mm.onchange=yy.onchange=()=>{E.month.value=yy.value+"-"+mm.value};
  const PPE=["Костюм рабочий","Куртка утеплённая","Брюки рабочие","Комбинезон","Жилет сигнальный","Каска","Подшлемник","Перчатки","Рукавицы","Ботинки","Сапоги","Очки защитные","Щиток сварщика","Костюм сварщика","Пояс страховочный","Привязь страховочная","Респиратор","Беруши"];
  const CERT_KINDS=["Электросварщик (НАКС)","Стропальщик","Монтажник стальных конструкций","Машинист крана (крановщик)","Газорезчик","Работы на высоте","Электробезопасность","Пожарно-технический минимум","Охрана труда","Промышленная безопасность","Водитель погрузчика"];
  let ppeExtra={who:[],items:[]};const $=id=>document.getElementById(id);
  const ppeWorkers=()=>{const own=workerList().filter(w=>arr(w.objects).map(String).includes(oid)),ws=own.length?own:workerList();return[...ws.map(w=>({value:w.name,label:w.name+(w.position?" — "+w.position:"")})),...ppeExtra.who.filter(n=>!ws.some(w=>w.name===n)).map(n=>({value:n,label:n}))]};
  const ppeBase=()=>{const cert=E.category.value==="certs",key=cert?"certs":"ppe";const base=cert?[...CERT_KINDS,...arr(workersData?.kinds).map(String),...workerList().flatMap(w=>arr(w.certs).map(c=>String(c.kind||"").trim()))]:[...PPE,...arr(workersData?.ppe_items).map(String),...workerList().flatMap(w=>arr(w.ppe).map(x=>String(x.item||"").trim()))];
   return[...new Set([...base,...[...expenses(),...(past||[])].flatMap(e=>arr(e[key]).map(x=>String(x.item||"").trim())),...ppeExtra.items].filter(v=>v&&v!=="Квалификационное удостоверение"))]};
  const ppeChecked=id=>new Set([...$(id).querySelectorAll("input:checked")].map(i=>i.value));
  const chips=(id,vals,sel,empty)=>{$(id).innerHTML=vals.map(v=>`<label class="finance-chip"><input type="checkbox" value="${esc(v.value)}"${sel.has(v.value)?" checked":""}><span>${esc(v.label)}</span></label>`).join("")||`<span class="finance-chips-empty">${empty}</span>`};
  const lastPrice=it=>{const key=E.category.value==="certs"?"certs":"ppe";let best=null;for(const e of [...expenses(),...(past||[])])for(const x of arr(e[key]))if(x.item===it&&num(x.price)>0&&(!best||String(e.date||"")>best.d))best={d:String(e.date||""),p:num(x.price)};return best?.p||num((workersData||{})[key==="certs"?"cert_prices":"ppe_prices"]?.[it])||""};
  let ppeG=[];const ppeEmpty=()=>({item:"",qty:"",price:""});
  const ppeFree=()=>{const used=new Set(ppeG.map(g=>g.w).filter(Boolean));return ppeWorkers().find(w=>!used.has(w.value))?.value||""};
  const ppeTotal=()=>{const cert=E.category.value==="certs";let t=0,any=false;
   $("financePpeList").querySelectorAll(".finance-ppe-g").forEach(el=>{const g=ppeG[+el.dataset.g];let gt=0;el.querySelectorAll(".finance-ppe-price").forEach(r=>{const x=g.rows[+r.dataset.r],p=num(x.price),q=cert?1:num(x.qty)||1,sub=p*q;if(p>0)any=true;gt+=sub;r.querySelector("b").textContent=p>0?money(sub):"—"});t+=gt;el.querySelector(".finance-ppe-gh b").textContent=gt>0?money(gt):"—"});
   $("financePpeGrand").textContent=any?money(t):"—";if(any){E.amount.value=grpNum(t);calcShow()}};
  const ppeRender=()=>{const cert=E.category.value==="certs",ws=ppeWorkers(),what=cert?"Удостоверение":"Что выдано";
   $("financePpeUntilL").hidden=!cert;$("financePpeAddW").textContent="＋ Работник";
   $("financePpeItems").innerHTML=ppeBase().map(v=>`<option value="${esc(v)}"></option>`).join("");
   $("financePpeList").innerHTML=ppeG.map((g,gi)=>{const opts=[...ws,...(g.w&&!ws.some(w=>w.value===g.w)?[{value:g.w,label:g.w}]:[])];
    return`<div class="finance-ppe-g" data-g="${gi}"><div class="finance-ppe-gh"><select data-w><option value="">— выберите работника —</option>${opts.map(w=>`<option value="${esc(w.value)}"${w.value===g.w?" selected":""}>${esc(w.label)}</option>`).join("")}</select><b>—</b><button type="button" class="finance-ppe-del" data-delg title="Убрать работника">×</button></div>
    <div class="finance-ppe-phead${cert?" cert":""}"><span>${what}</span>${cert?"":"<span>Кол-во</span>"}<span>Цена за 1 шт.</span><span>Сумма</span><span></span></div>`+g.rows.map((x,ri)=>`<div class="finance-ppe-price${cert?" cert":""}" data-r="${ri}"><input data-item list="financePpeItems" placeholder="Выберите или впишите" value="${esc(x.item)}">${cert?"":`<input data-qty inputmode="decimal" placeholder="1" value="${esc(x.qty)}">`}<input data-price inputmode="decimal" placeholder="0" value="${esc(x.price)}"><b>—</b><button type="button" class="finance-ppe-del" data-delr title="Убрать строку">×</button></div>`).join("")+
    `<div class="finance-ppe-gf"><button type="button" data-addr>＋ ${cert?"Удостоверение":"Вещь"}</button>${gi>0?'<button type="button" data-copy>Как у предыдущего</button>':""}</div></div>`}).join("")||`<div class="finance-chips-empty">Нажмите «＋ Работник» и выберите человека</div>`;
   ppeTotal()};
  const ppeAt=e=>{const g=e.target.closest(".finance-ppe-g"),r=e.target.closest(".finance-ppe-price");return{g:g?ppeG[+g.dataset.g]:null,gi:g?+g.dataset.g:-1,x:g&&r?ppeG[+g.dataset.g].rows[+r.dataset.r]:null,ri:r?+r.dataset.r:-1}};
  $("financePpeList").oninput=e=>{const {x}=ppeAt(e);if(!x)return;const t=e.target;if(t.matches("[data-item]"))x.item=t.value;else if(t.matches("[data-qty]"))x.qty=t.value;else if(t.matches("[data-price]"))x.price=t.value;else return;ppeTotal()};
  $("financePpeList").onchange=e=>{const {g,x}=ppeAt(e),t=e.target;if(t.matches("[data-w]")&&g){g.w=t.value;return}
   if(t.matches("[data-item]")&&x){x.item=String(t.value||"").trim();if(!num(x.price)){const lp=lastPrice(x.item);if(lp){x.price=grpNum(lp);t.closest(".finance-ppe-price").querySelector("[data-price]").value=x.price}}ppeTotal()}};
  $("financePpeList").onclick=e=>{const {g,gi,ri}=ppeAt(e),t=e.target.closest("button");if(!t||!g)return;
   if(t.matches("[data-delg]"))ppeG.splice(gi,1);else if(t.matches("[data-delr]")){g.rows.splice(ri,1);if(!g.rows.length)g.rows.push(ppeEmpty())}
   else if(t.matches("[data-addr]"))g.rows.push(ppeEmpty());else if(t.matches("[data-copy]"))g.rows=ppeG[gi-1].rows.filter(x=>x.item).map(x=>({...x}));else return;
   ppeRender();if(t.matches("[data-addr]")){const l=$("financePpeList").querySelectorAll(`.finance-ppe-g[data-g="${gi}"] [data-item]`);l[l.length-1]?.focus()}};
  $("financePpeAddW").onclick=()=>{ppeG.push({w:ppeFree(),rows:[ppeEmpty()]});ppeRender()};
  const ppeItems=()=>ppeRender();
  const ppeSet=list=>{const l=arr(list);ppeG=[];for(const x of l){const w=String(x.worker||"");let g=ppeG.find(g=>g.w===w);if(!g)ppeG.push(g={w,rows:[]});g.rows.push({item:String(x.item||""),qty:num(x.qty)>1?grpNum(x.qty):"",price:num(x.price)>0?grpNum(x.price):""})}
   if(!ppeG.length)ppeG.push({w:ppeFree(),rows:[ppeEmpty()]});$("financePpeUntil").value=l[0]?.until||"";ppeRender()};
  const ppeGet=()=>{const cert=E.category.value==="certs",until=cert?$("financePpeUntil").value||"":"";
   return ppeG.flatMap(g=>g.rows.filter(x=>String(x.item||"").trim()).map(x=>({worker:g.w,item:String(x.item).trim(),qty:cert?1:num(x.qty)||1,until,price:num(x.price)})))};
  let past=null;
  const pastLoad=async()=>{if(past)return past;const out=[];const objs=await irProject.data.objects.list().catch(()=>[]);
   for(const o of objs||[]){if(String(o.id)===String(oid))continue;const rows=await irProject.data.forObject(String(o.id)).section("finance").list().catch(()=>[]);if(!rows?.length)continue;
    for(const r of await window.irFinanceKey.open(rows).catch(()=>[]))if(r.record_type==="finance_expense"&&r.data?.who)out.push({...r.data,id:r.id})}
   past=out;return past};
  const pastFor=c=>{const map=new Map();for(const e of [...expenses(),...(past||[])]){if(e.category!==c||c==="salary")continue;const k=String(e.who||"").trim();if(!k)continue;const key=k.toLowerCase(),m=map.get(key)||{name:k,n:0,doc:T.docOf(e)};m.n++;map.set(key,m)}return[...map.values()].sort((a,b)=>b.n-a.n||a.name.localeCompare(b.name,"ru"))};
  const pastFill=()=>{const c=E.category.value,dl=document.getElementById("financePast"),list=pastFor(c);dl.innerHTML=list.map(x=>`<option value="${esc(x.name)}"></option>`).join("");
   if(c!=="salary"&&c!=="subcontract"||c==="subcontract"&&!subs().length)E.who.setAttribute("list",list.length?"financePast":"")};
  E.who.addEventListener("change",()=>{const c=E.category.value;if(c==="salary"||E.id.value)return;const hit=pastFor(c).find(x=>x.name.toLowerCase()===String(E.who.value||"").trim().toLowerCase());if(hit&&E.doc.querySelector(`option[value="${hit.doc}"]`)){E.doc.value=hit.doc;calcShow()}});
  ["amount","qty","rate","official"].forEach(k=>E[k].oninput=calcShow);E.on_hand.onchange=E.unofficial.onchange=show;E.deduct.onchange=calcShow;E.doc.onchange=calcShow;const docDef=c=>T.vatOn(tax)&&["subcontract","equipment","materials","fuel","rent","ppe","transport"].includes(c)?"vat":"our";E.category.onchange=()=>{if(!E.id.value)E.doc.value=docDef(E.category.value);if(E.category.value==="subcontract")subSel(E.who.value);if(E.category.value==="salary")workerSel(E.who.value);if(["ppe","certs"].includes(E.category.value))ppeItems();show()};
  const open=(x,pre)=>{f.reset();err.hidden=true;E.id.value=x?.id||"";E.category.value=x?.category||pre?.category||(expFilter!=="all"?expFilter:"salary");const today=new Date().toISOString();E.date.value=x?.date||today.slice(0,10);E.month.value=x?.month||today.slice(0,7);monthPut();E.who.value=x?.who||pre?.who||"";E.operator.value=x?.operator||"";E.qty.value=x?.qty??"";E.rate.value=x?.rate??"";E.amount.value=x?.entered??x?.amount??"";E.on_hand.checked=!!x?.on_hand;E.unofficial.checked=!!x?.unofficial;E.deduct.checked=x?.no_deduct!==true;E.official.value=x?.official??"";E.note.value=x?.note||"";ppeSet(x?.category==="certs"?x?.certs:x?.ppe);E.doc.value=x?T.docOf(x):docDef(E.category.value);if(E.category.value==="subcontract")subSel(E.who.value);if(E.category.value==="salary")workerSel(E.who.value);document.getElementById("financeExpTitle").textContent=x?"Изменить расход":"Добавить расход";show();pastLoad().then(()=>{if(dlg.open)pastFill()}).catch(()=>{});(dlg.showModal(),fmtAll(dlg))};
  openExp=open;document.getElementById("financeAddExp").onclick=()=>open(null);
  document.querySelectorAll("[data-exp-edit]").forEach(b=>b.onclick=()=>open(expenses().find(x=>String(x.id)===String(b.dataset.expEdit))));
  document.querySelectorAll("[data-exp-delete]").forEach(b=>b.onclick=async()=>{const x=expenses().find(e=>String(e.id)===String(b.dataset.expDelete));if(!x||!confirm(`Удалить расход «${CATS[x.category]||""}» на ${money(x.amount)}?`))return;await api.remove(x.id);if(x.cert_key)try{const v=await window.irCompanyData.get("workers",true),list=arr(v?.list);let ch=false;for(const w of list){const n0=arr(w.certs).length+arr(w.ppe).length;w.certs=arr(w.certs).filter(c=>c.exp!==x.cert_key);w.ppe=arr(w.ppe).filter(c=>c.exp!==x.cert_key);if(w.certs.length+w.ppe.length!==n0)ch=true}if(ch){await window.irCompanyData.set("workers",{...v,list,at:new Date().toISOString()});workersData=await window.irCompanyData.get("workers").catch(()=>workersData)}}catch{}await reload();draw()});
  document.getElementById("financeExpX").onclick=document.getElementById("financeExpCancel").onclick=()=>dlg.close();
  f.onsubmit=async e=>{e.preventDefault();err.hidden=true;const c=E.category.value,sal=c==="salary",amount=num(E.amount.value),who=String(E.who.value||"").trim();
   const bad=t=>{err.textContent=t;err.hidden=false};
   if(sal&&!/^\d{4}-\d{2}$/.test(E.month.value))return bad("Укажите месяц.");if(!sal&&!E.date.value)return bad("Укажите дату.");if(!who)return bad(`Укажите: ${WHO[c]||"кому"}.`);if(amount<=0)return bad(c==="equipment"?"Укажите часы и ставку.":"Укажите сумму больше 0.");
   if(sal&&E.unofficial.checked&&num(E.official.value)>amount)return bad("Официальная часть больше всей суммы.");
   const w=sal?workerList().find(x=>String(x.name||"").trim().toLowerCase()===who.toLowerCase()):null;
   const data={category:c,who,amount,with_vat:!sal&&T.vatOn(tax)&&E.doc.value==="vat"};if(!sal)data.doc=E.doc.value;
   if(sal){const sp=T.salaryParts({entered:amount,on_hand:E.on_hand.checked,unofficial:E.unofficial.checked,official:num(E.official.value),no_deduct:!E.deduct.checked},tax);Object.assign(data,{no_deduct:!E.deduct.checked,entered:amount,on_hand:E.on_hand.checked,unofficial:E.unofficial.checked,official:E.unofficial.checked?num(E.official.value):amount,official_gross:sp.gross,cash:sp.cash,amount:sp.paid});data.month=E.month.value;data.worker_id=w?.id||"";data.position=w?.position||""}else{data.date=E.date.value;data.note=String(E.note.value||"").trim()}
   if(c==="ppe")data.ppe=ppeGet();if(c==="certs")data.certs=ppeGet();if(c==="ppe"||c==="certs"){data.cert_key=String(expenses().find(x=>String(x.id)===String(E.id.value))?.cert_key||("exp-"+Date.now().toString(36)+Math.random().toString(36).slice(2,6)))}if(c==="equipment"){data.operator=String(E.operator.value||"").trim();data.qty=num(E.qty.value);data.rate=num(E.rate.value)}
   await save(E.id.value,{record_type:"finance_expense",title:CATS[c],data});
   // оплаченные удостоверения — сразу в карточку работника («Работники»), правка расхода заменяет их же (инженер 02.12.2026 «в работники сразу будет уходить?»)
   if(c==="certs"||c==="ppe")try{const v=await window.irCompanyData.get("workers",true)||{},fld=c==="certs"?"kinds":"ppe_items",base=c==="certs"?CERT_KINDS:PPE,have=arr(v[fld]).map(String),add=[...new Set(data[c].map(x=>x.item))].filter(x=>x&&!base.includes(x)&&!have.includes(x));
    const pf=c==="certs"?"cert_prices":"ppe_prices",prices={...(v[pf]||{})};let pch=false;for(const x of data[c])if(num(x.price)>0&&prices[x.item]!==num(x.price)){prices[x.item]=num(x.price);pch=true}
    if(add.length||pch){await window.irCompanyData.set("workers",{...v,[fld]:[...have,...add],[pf]:prices});workersData=await window.irCompanyData.get("workers").catch(()=>workersData)}}catch{}
   if(c==="certs"||c==="ppe"||E.id.value){try{const v=await window.irCompanyData.get("workers",true),list=arr(v?.list),key=data.cert_key||String(expenses().find(x=>String(x.id)===String(E.id.value))?.cert_key||"");
    if(key&&list.length){let ch=false;for(const w of list){const before=arr(w.certs).length+arr(w.ppe).length;w.certs=arr(w.certs).filter(x=>x.exp!==key);w.ppe=arr(w.ppe).filter(x=>x.exp!==key);if(w.certs.length+w.ppe.length!==before)ch=true}
     if(c==="certs")for(const r of data.certs){const w=list.find(x=>String(x.name||"").trim().toLowerCase()===String(r.worker||"").trim().toLowerCase());if(!w)continue;w.certs=[...arr(w.certs),{id:"c"+Date.now().toString(36)+Math.random().toString(36).slice(2,6),kind:r.item,number:"",issuer:who,issued:data.date||"",until:r.until||"",exp:key}];ch=true}
     if(c==="ppe")for(const r of data.ppe){const w=list.find(x=>String(x.name||"").trim().toLowerCase()===String(r.worker||"").trim().toLowerCase());if(!w)continue;w.ppe=[...arr(w.ppe),{id:"p"+Date.now().toString(36)+Math.random().toString(36).slice(2,6),item:r.item,qty:r.qty||1,date:data.date||"",exp:key}];ch=true}
     if(ch){await window.irCompanyData.set("workers",{...v,list,at:new Date().toISOString()});workersData=await window.irCompanyData.get("workers").catch(()=>workersData)}}}catch{}}
   await reload();dlg.close();draw()};
 }
 const workTypes=()=>workRows.map(r=>{const d=r.data||{},id=String(r.id),unit=d.accounting_type==="service"||norm(d.unit)==="услуга"?"услуга":String(d.unit||""),service=unit==="услуга",marked=!service&&(d.has_marks===true||["installation","fabrication"].includes(d.work_category)||(!d.work_category&&d.has_marks!==false&&arr(markRows).some(m=>String(m.data?.work_type_id||"")===id))),workPlan=num(d.planned_volume??d.plan_volume),marksPlan=markRows.filter(m=>String(m.data?.work_type_id||"")===id).reduce((s,m)=>s+markTotal(m),0),plan=service?1:Math.max(workPlan,marksPlan);return{id,name:d.work_type||r.title||"Без названия",code:[d.project_code,d.project_code_2].map(x=>String(x||"").trim()).filter(Boolean).join(" / "),unit,service,marked,workPlan,marksPlan,plan}});
 const rateFor=id=>rateRows().find(r=>String(r.work_type_id||"")===String(id));
 const vol=w=>{const r=rateFor(w.id),v=num(r?.volume);return v>0?v:w.plan};
 const docItems=(excludeId="")=>documents().filter(d=>String(d.id)!==String(excludeId)).flatMap(d=>arr(d.items));
 const closedQty=(wid,excludeId="")=>docItems(excludeId).filter(x=>String(x.work_type_id||"")===String(wid)).reduce((s,x)=>s+num(x.qty),0);
 const closedAmount=wid=>documents().flatMap(d=>arr(d.items)).filter(x=>String(x.work_type_id||"")===String(wid)).reduce((s,x)=>s+num(x.amount??num(x.qty)*num(x.price)),0);
 const totalDoc=d=>arr(d.items).reduce((s,x)=>s+num(x.amount??num(x.qty)*num(x.price)),0);
 function rateDialog(){if(!canEdit())return"";return`<dialog id="financeRateDialog" class="finance-dialog finance-rate-dialog"><form id="financeRateForm" novalidate><input type="hidden" name="id"><div class="finance-form-head"><div><h2>Вид работы по договору</h2><p id="financeRateWork">Выберите вид работы, цену за 1 ед. и объём по договору</p></div><button type="button" class="finance-x" id="financeRateX">×</button></div><div class="finance-rate-grid"><label class="finance-rate-work">Вид работы<select name="work_type_id" required></select></label><label>Цена за 1 ед., тг<input name="price" inputmode="decimal" required placeholder="Например: 240 000"></label><label>Общий объём по договору<span class="finance-unit-in"><input name="volume" inputmode="decimal" required placeholder="0"><i id="financeRateUnit"></i></span></label><div class="finance-rate-sum"><span>Стоимость по договору</span><b id="financeRateSum">0 тг</b></div><label>Закрывается документом<select name="closing_type"><option value="avr">Акт выполненных работ (АВР)</option><option value="invoice">Накладная</option></select></label></div><div class="finance-form-error" id="financeRateError" hidden></div><div class="actions"><button type="button" class="danger" id="financeRateDelete" hidden>Убрать из договора</button><button type="button" id="financeRateCancel">Отмена</button><button type="submit" class="primary">Сохранить</button></div></form></dialog>`}
 function docDialog(){if(!canEdit())return"";return`<dialog id="financeDocDialog" class="finance-dialog finance-doc-dialog"><form id="financeDocForm" novalidate><input type="hidden" name="id"><div class="finance-form-head"><div><h2 id="financeDocTitle">Добавить закрывающий документ</h2><p>АВР или накладная по договорным расценкам</p></div><button type="button" class="finance-x" id="financeDocX">×</button></div><div class="finance-doc-meta"><label>Тип документа<select name="doc_type"><option value="avr">Акт выполненных работ (АВР)</option><option value="invoice">Накладная</option></select></label><label>№ документа<input name="number" required placeholder="Например: 5"></label><label>Дата<input type="date" name="date" required></label></div><div class="finance-doc-items-head"><div><b>Позиции документа</b><span>Объём × договорная цена = сумма</span></div><button type="button" id="financeAddItem">＋ Добавить позицию</button></div><div id="financeDocItems" class="finance-doc-items"></div><div class="finance-doc-total"><span>Итого по документу</span><b id="financeDocTotal">0 тг</b></div><div class="finance-form-error" id="financeDocError" hidden></div><div class="actions"><button type="button" id="financeDocCancel">Отмена</button><button type="submit" class="primary">Сохранить документ</button></div></form></dialog>`}
 // верх страницы — просьба инженера 02.12.2026: договоры, расходы, расходы с документами, закрыто, удержания, НДС, КПН
 function summary(allWorks){
  const t=calc(),vat=T.vatOn(tax),simple=tax.regime==="simple",contract=contractSum(allWorks),closed=documents().reduce((s,d)=>s+totalDoc(d),0),pct=contract?Math.max(0,Math.min(100,closed/contract*100)):0,st=settled(allWorks),withDocs=t.expenses-t.nodeduct,noDocs=expenses().filter(e=>e.category!=="salary"&&T.docOf(e)==="none").reduce((s,e)=>s+num(e.amount),0),simpleDocs=t.nodeduct-noDocs;
  const card=(l,v,sm,cls="")=>`<div class="${cls}"><span>${l}</span><b>${money(v)}</b><small>${sm}</small></div>`,vatDiff=t.vat_out-t.vat_in,adv=st.advance>0||st.adv_paid>0;
  return`<div class="finance-summary finance-summary-top">${card("Сумма по договорам",contract,"Все договоры объекта")}${card("Расходы — все",t.spent,"Все статьи + налоги с зарплаты")}${card("Расходы с документами",withDocs,"ОУР с НДС и ИП на ОУР")}${card("Расходы без документов",noDocs,simpleDocs>0.5?`не в зачёт КПН · ещё ИП упрощёнка ${money(simpleDocs)}`:"не в зачёт КПН")}${card("Закрыто АВР",closed,contract?`${fmt(Math.round(pct))}% от договоров`:"АВР + накладные")}${card("Гарантийные удержания",st.retention,st.ret_back>0?`возвращено ${money(st.ret_back)}`:"всего удержано")}${card("Авансовые удержания",st.offset,!adv?"аванса нет":st.adv_open>0.5?`осталось удержать ${money(st.adv_open)} из ${money(st.adv_paid||st.advance)}`:"аванс погашен — больше не удерживается")}${vat?card("НДС к уплате",vatDiff,`начислено ${money(t.vat_out)} − в зачёт ${money(t.vat_in)}${vatDiff<-0.5?" · остаток в зачёт":""}`,vatDiff>0.5?"bad":vatDiff<-0.5?"good":""):""}${card(simple?"Налог по упрощёнке":"КПН к уплате",t.income_tax,simple?`${fmt(tax.simple)}% с дохода`:t.income_tax>0?`${fmt(tax.cit)}% с прибыли`:"Прибыли нет — КПН не платится",t.income_tax>0.5?"bad":!simple&&t.cit_base<-0.5?"good":"")}</div>`
 }
 function workTable(allWorks){
  const rows=allWorks.filter(w=>rateFor(w.id)).map(w=>{const rate=rateFor(w.id),price=rate?num(rate.price):0,v=vol(w),cost=price*v,closed=closedAmount(w.id),left=Math.max(0,cost-closed),pct=cost?Math.min(100,closed/cost*100):0,closing=rate?docTypeText(rate.closing_type):"—";return`<div class="finance-work-row"><div><span>Вид работы</span><b>${esc(w.name)}</b><small>${esc(w.code||"Без шифра")}</small>${contractsOf(w.id).map(t=>`<small>${esc(t)}</small>`).join("")}</div><div><span>Объём по договору</span><b>${v>0?fmt(v)+" "+esc(w.unit):"—"}</b><small>${num(rate.volume)>0?(w.plan>0&&Math.abs(w.plan-v)>1e-9?"По проекту "+fmt(w.plan)+" "+esc(w.unit):"По договору"):w.service?"Услуга":v>0?"Не задан — по проекту":"Не задан"}</small></div><div><span>Цена за 1 ед.</span><b>${rate?money(price):"Не задана"}</b></div><div><span>Стоимость</span><b>${v>0?money(cost):"—"}</b></div><div><span>Закрыто</span><b>${money(closed)}</b><small>${cost?Math.round(pct)+"%":"—"}</small></div><div><span>Остаток</span><b>${v>0?money(left):"—"}</b></div>${canEdit()?`<div class="finance-acts"><i class="finance-lock-ico" title="Сохранено — изменить можно только кнопкой «Редактировать»"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg></i><button type="button" data-rate="${w.id}">Редактировать</button><button type="button" class="danger" data-rate-delete="${rate.id}">Удалить</button></div>`:"<div></div>"}</div>`}).join("");
  return`<section class="finance-card finance-contract"><div class="finance-card-head"><div><h2>Стоимость по видам работ</h2><p>Вид работы, цена за 1 ед. и общий объём по договору</p></div>${canEdit()&&allWorks.some(w=>!rateFor(w.id))?'<button type="button" id="financeAddRate">＋ Добавить вид работы</button>':""}</div><div class="finance-work-head"><span>Вид работы</span><span>Объём по договору</span><span>Цена за 1 ед.</span><span>Стоимость</span><span>Закрыто</span><span>Остаток</span><span></span></div><div class="finance-work-list">${rows||`<div class="finance-empty">${allWorks.length?"Добавьте вид работы по договору — кнопка «＋ Добавить вид работы»":"Сначала добавьте виды работ объекта"}</div>`}</div></section>`
 }
 function docsTable(){
  const docs=documents(),rows=docs.map(d=>{const total=totalDoc(d);return`<div class="finance-doc-row"><div><span>Документ</span><b><i class="finance-doc-badge ${d.doc_type==="invoice"?"invoice":"avr"}">${docTypeText(d.doc_type)}</i> № ${esc(d.number||"—")}</b></div><div><span>Дата</span><b>${dmy(d.date)}</b></div><div><span>Позиций</span><b>${arr(d.items).length}</b></div><div><span>Сумма</span><b>${money(total)}</b></div>${canEdit()?`<div class="finance-acts"><i class="finance-lock-ico" title="Сохранено — изменить можно только кнопкой «Редактировать»"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg></i><button type="button" data-doc-edit="${d.id}">Редактировать</button><button type="button" class="danger" data-doc-delete="${d.id}">Удалить</button></div>`:"<div></div>"}</div>`}).join("");
  return`<section class="finance-card finance-documents"><div class="finance-card-head"><div><h2>Закрывающие документы</h2><p>Акты выполненных работ и накладные</p></div>${canEdit()?'<button type="button" id="financeAddDoc">＋ Добавить документ</button>':""}</div><div class="finance-doc-head"><span>Документ</span><span>Дата</span><span>Позиций</span><span>Сумма</span><span></span></div><div class="finance-doc-list">${rows||'<div class="finance-empty">Закрывающие документы пока не добавлены</div>'}</div></section>`
 }
 // ---- Аванс, гарантийные удержания и оплаты заказчика ----
 const PAY={advance:"Аванс (предоплата)",act:"Оплата по АВР / накладной",retention:"Возврат гарантийного удержания"};
 const termsRec=()=>finance().find(x=>x.record_type==="finance_terms")||null;
 const payments=()=>finance().filter(x=>x.record_type==="finance_payment").sort((a,b)=>String(b.date||"").localeCompare(String(a.date||""))||Number(b.id)-Number(a.id));
 const contractSum=works=>works.reduce((s,w)=>{const r=rateFor(w.id);return s+(r&&vol(w)>0?num(r.price)*vol(w):0)},0);
 const settled=works=>T.settle(documents().map(d=>({id:d.id,number:d.number,doc_type:d.doc_type,date:d.date,amount:totalDoc(d)})),termsRec(),payments(),contractSum(works));
 function settleCard(works){
  const t=termsRec()||{},r=settled(works),has=r.advance>0||r.retention_pct>0;
  const terms=has?[r.advance>0?`аванс ${n2(t.advance_amount)>100?money(r.advance):fmt(n2(t.advance_pct)>0?t.advance_pct:t.advance_amount)+"% — "+money(r.advance)}, зачёт ${fmt(Math.round(r.offset_pct*100)/100)}% из каждого АВР`:"без аванса",r.retention_pct>0?`гарантийное удержание ${fmt(r.retention_pct)}%${t.retention_return?" — возврат "+esc(t.retention_return):""}`:"без гарантийного удержания"].join(" · "):"Аванс и гарантийное удержание не заданы";
  const rows=r.rows.slice().reverse().map(d=>`<div class="finance-set-row"><div><span>Документ</span><b>${docTypeText(d.doc_type)} № ${esc(d.number||"—")}</b><small>${dmy(d.date)}</small></div><div><span>Сумма</span><b>${money(d.amount)}</b></div><div><span>Авансовое удержание</span><b>${d.offset?"− "+money(d.offset):"—"}</b></div><div><span>Гарантийное удержание</span><b>${d.retention?"− "+money(d.retention):"—"}</b></div><div><span>К оплате</span><b>${money(d.pay)}</b></div></div>`).join("");
  const pays=payments().map(p=>`<div class="finance-pay-row"><div><span>Дата</span><b>${dmy(p.date)}</b></div><div><span>Вид</span><b>${PAY[p.kind]||"Оплата"}</b>${p.note?`<small>${esc(p.note)}</small>`:""}</div><div><span>Сумма</span><b>${money(p.amount)}</b></div>${canEdit()?`<div class="finance-acts"><i class="finance-lock-ico" title="Сохранено — изменить можно только кнопкой «Редактировать»"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg></i><button type="button" data-pay-edit="${p.id}">Редактировать</button><button type="button" class="danger" data-pay-delete="${p.id}">Удалить</button></div>`:"<div></div>"}</div>`).join("");
  return`<section class="finance-card finance-settle"><div class="finance-card-head"><div><h2>Аванс, гарантийные удержания и оплаты</h2><p>${terms}</p></div><div class="finance-head-btns">${canEdit()?'<button type="button" id="financeTerms">Условия оплаты</button><button type="button" id="financeAddPay">＋ Оплата заказчика</button>':""}</div></div>
  <div class="finance-summary finance-summary-set"><div><span>Аванс</span><b>${money(r.adv_paid)}</b><small>${r.advance>0?"по договору "+money(r.advance)+(r.adv_left>0?" · не получено "+money(r.adv_left):""):"получено"}</small></div><div><span>Авансовые удержания</span><b>${money(r.offset)}</b><small>незачтённый остаток ${money(r.adv_open)}</small></div><div><span>Долг заказчика по АВР</span><b class="${r.debt>0.5?"neg":""}">${money(r.debt)}</b><small>к оплате ${money(r.due)} − оплачено ${money(r.act_paid)}</small></div><div><span>Гарантийные удержания</span><b>${money(r.ret_left)}</b><small>удержано ${money(r.retention)} − возвращено ${money(r.ret_back)}${t.retention_return?" · возврат "+esc(t.retention_return):""}</small></div></div>
  <div class="finance-set-block"><div class="finance-set-title"><b>Расчёт по АВР</b><small>сумма акта − авансовое удержание − гарантийное удержание = к оплате</small></div>${rows?`<div class="finance-set-head"><span>Документ</span><span>Сумма</span><span>Авансовое удержание</span><span>Гарантийное удержание</span><span>К оплате</span></div><div class="finance-set-list">${rows}</div>`:'<div class="finance-empty">Закрывающих документов пока нет</div>'}</div>
  <div class="finance-set-block"><div class="finance-set-title"><b>Оплаты заказчика</b><small>всего ${money(r.paid)}</small></div>${pays?`<div class="finance-pay-head"><span>Дата</span><span>Вид оплаты</span><span>Сумма</span><span></span></div>`:""}<div class="finance-pay-list">${pays||'<div class="finance-empty">Оплаты пока не внесены</div>'}</div></div></section>`
 }
 const n2=num;
 // Выгрузка отчёта под паролем (инженер 02.12.2026): PDF или HTML, пароль обязателен; расчёты с субподрядчиками,
 // налоги и расходы по умолчанию не выгружаются — в итогах сверху без них нет и их плиток.
 const REP=[["summary","Итоги",1],["contract","Договоры — виды работ",1],["documents","АВР и накладные",1],["settle","Аванс, удержания и оплаты",1],["subs","Расчёты с субподрядчиками",0],["expenses","Расходы",0],["taxes","Налоги",0]];
 function reportDialog(){return`<dialog id="financeRepDialog" class="finance-dialog finance-rep-dialog"><form id="financeRepForm" novalidate><div class="finance-form-head"><div><h2>Выгрузить отчёт</h2><p>Что войдёт в отчёт, формат и пароль на файл</p></div><button type="button" class="finance-x" id="financeRepX">×</button></div>
  <div class="finance-rep-sec">${REP.map(([k,t,on])=>`<label class="finance-check"><input type="checkbox" name="sec" value="${k}"${on?" checked":""}><span>${t}</span></label>`).join("")}</div>
  <div class="finance-rep-fmt"><label class="finance-check"><input type="radio" name="fmt" value="pdf" checked><span>PDF</span></label><label class="finance-check"><input type="radio" name="fmt" value="html"><span>HTML</span></label></div>
  <div class="finance-rate-grid"><label>Пароль на файл<input type="password" name="pw" autocomplete="new-password" required></label><label>Повторите пароль<input type="password" name="pw2" autocomplete="new-password" required></label></div>
  <div class="finance-form-error" id="financeRepError" hidden></div><div class="actions"><button type="button" id="financeRepCancel">Отмена</button><button type="submit" class="primary">Выгрузить</button></div></form></dialog>`}
 const b64=u8=>{let s="";for(let i=0;i<u8.length;i+=32768)s+=String.fromCharCode.apply(null,u8.subarray(i,i+32768));return btoa(s)};
 async function sealHtml(html,pw,title){
  const salt=crypto.getRandomValues(new Uint8Array(16)),iv=crypto.getRandomValues(new Uint8Array(12)),it=310000;
  const base=await crypto.subtle.importKey("raw",new TextEncoder().encode(pw),"PBKDF2",false,["deriveKey"]);
  const key=await crypto.subtle.deriveKey({name:"PBKDF2",salt,iterations:it,hash:"SHA-256"},base,{name:"AES-GCM",length:256},false,["encrypt"]);
  const data=new Uint8Array(await crypto.subtle.encrypt({name:"AES-GCM",iv},key,new TextEncoder().encode(html)));
  return`<!doctype html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title><style>body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#f3f6f8;font-family:"Segoe UI",Arial,sans-serif;color:#17364d}form{width:min(340px,calc(100vw - 32px));padding:22px;border:1px solid #dfe7ed;border-radius:12px;background:#fff;box-shadow:0 10px 30px rgba(23,54,77,.08)}h1{margin:0 0 4px;font-size:17px}p{margin:0 0 14px;color:#81909c;font-size:12px}input{box-sizing:border-box;width:100%;height:40px;padding:0 11px;border:1px solid #d5dee5;border-radius:8px;font-size:14px}button{margin-top:10px;width:100%;height:40px;border:0;border-radius:8px;background:#1769e0;color:#fff;font-size:14px;font-weight:700;cursor:pointer}#e{color:#b42318;font-size:12px;margin-top:8px;min-height:14px}</style></head><body><form id="f"><h1>${esc(title)}</h1><p>Файл защищён паролем</p><input type="password" id="p" placeholder="Пароль" autofocus><button>Открыть</button><div id="e"></div></form>
<script>const D={s:"${b64(salt)}",i:"${b64(iv)}",n:${it},d:"${b64(data)}"};const u=b=>Uint8Array.from(atob(b),c=>c.charCodeAt(0));
document.getElementById("f").onsubmit=async ev=>{ev.preventDefault();const e=document.getElementById("e");e.textContent="";try{const b=await crypto.subtle.importKey("raw",new TextEncoder().encode(document.getElementById("p").value),"PBKDF2",false,["deriveKey"]);const k=await crypto.subtle.deriveKey({name:"PBKDF2",salt:u(D.s),iterations:D.n,hash:"SHA-256"},b,{name:"AES-GCM",length:256},false,["decrypt"]);const h=new TextDecoder().decode(await crypto.subtle.decrypt({name:"AES-GCM",iv:u(D.i)},k,u(D.d)));document.open();document.write(h);document.close()}catch(x){e.textContent="Неверный пароль"}};<\/script></body></html>`}
 // Отчёт оформлен как выгрузка графика работ (инженер 02.12.2026 «посмотри как график выгружается красиво»): шапка с
 // логотипом, объектом, адресом и датой, плитки итогов, обычные таблицы вместо строк страницы, тёмная тема, печать A4.
 async function repCompany(){try{const pr=await irProject.company?.get?.(),path=String(pr?.logo||"");let logo="";if(path){const src=/^data:image\//.test(path)?path:await irProject.images.read(path).catch(()=>"");if(/^data:image\//.test(src))logo=src}return{logo,name:String(pr?.name||"")}}catch{return{logo:"",name:""}}}
 const REP_CSS=[":root{--bg:#eef3f8;--card:#fff;--line:#dae5ee;--soft:#f4f8fb;--ink:#183b56;--muted:#6b8399;--good:#2e9d5b;--bad:#d24a3c;--accent:#236da6}",
  "html.ir-dark{--bg:#111417;--card:#1a1f25;--line:#313a44;--soft:#20262d;--ink:#e7edf3;--muted:#9aabb9;--accent:#6fb2ea;color-scheme:dark}",
  "*{box-sizing:border-box}html,body{margin:0;padding:0;background:var(--bg);color:var(--ink);font:400 13px/1.4 Inter,'Segoe UI',Arial,sans-serif}",
  ".sx-top{position:sticky;top:0;z-index:20;background:var(--card);border-bottom:1px solid var(--line);box-shadow:0 4px 16px rgba(29,60,82,.075)}.sx-top-in{display:flex;align-items:center;gap:14px;max-width:1280px;margin:0 auto;padding:9px 18px;min-width:0}",
  ".sx-logo{display:block;flex:none;max-height:36px;max-width:150px;object-fit:contain}.sx-name{display:flex;flex-direction:column;gap:2px;flex:1 1 auto;min-width:0}.sx-name b{font-weight:800;font-size:14px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.sx-name span{color:var(--muted);font-weight:600;font-size:11.5px;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}",
  ".sx-date{display:inline-flex;flex:none;align-items:center;gap:7px;padding:7px 14px;border-radius:999px;background:#e3f0fb;border:1px solid #b9d7f0;color:#145f97;font-weight:800;white-space:nowrap}html.ir-dark .sx-date{background:#163b5c;border-color:#2f6c9f;color:#d4ebff}",
  ".sx-btn{flex:none;display:grid;place-items:center;width:38px;height:38px;border:1px solid var(--line);border-radius:10px;background:var(--card);color:var(--ink);cursor:pointer;font-size:17px}.sx-btn:hover{background:var(--soft)}",
  "main{max-width:1280px;margin:0 auto;padding:18px 20px 10px}h1{margin:0 0 4px;padding-left:16px;font-size:22px;font-weight:800}.sx-sub{margin:0 0 14px;padding-left:16px;color:var(--muted);font-size:12.5px}",
  ".sx-card{background:var(--card);border:1px solid var(--line);border-radius:13px;box-shadow:0 5px 18px rgba(24,62,89,.055);padding:16px;margin-bottom:16px}.sx-card h2{margin:0 0 2px;font-size:15px;font-weight:800}.sx-card>p{margin:0 0 12px;color:var(--muted);font-size:11.5px}",
  ".sx-card h3{margin:14px 0 6px;font-size:13px;font-weight:800}.sx-card h3 small{margin-left:8px;color:var(--muted);font-size:11px;font-weight:600}",
  ".sx-sum{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:10px;margin-bottom:16px}.sx-card .sx-sum{margin:0 0 6px}.sx-card .sx-tw+.sx-sum,.sx-card .sx-empty+.sx-sum{margin-top:14px}.sx-card .sx-sum+.sx-tw,.sx-card .sx-sum+h3{margin-top:14px}",
  ".sx-m{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:11px 13px;display:flex;flex-direction:column;gap:3px}.sx-card .sx-m{background:var(--soft)}.sx-m span{color:var(--muted);font-size:11.5px;font-weight:600}.sx-m b{font-size:18px;font-weight:800}.sx-m small{color:var(--muted);font-size:11px}.sx-m.bad b{color:var(--bad)}",
  ".sx-tw{overflow-x:auto}table{width:100%;border-collapse:collapse;font-size:12px}th,td{padding:7px 8px;border-bottom:1px solid var(--line);text-align:left;vertical-align:top}th{color:var(--muted);font-size:11px;font-weight:700;background:var(--soft);white-space:nowrap}",
  "td.n,th.n{text-align:right;white-space:nowrap}td b{font-weight:700}td small{display:block;color:var(--muted);font-size:11px;margin-top:2px}td .neg,td b.neg{color:var(--bad)}tr.nest>td{padding:0 0 10px 18px;background:transparent}tr.nest table{font-size:11.5px}tr.nest th{background:transparent}tr.nest tbody>tr:last-child>td,tbody>tr.nest:last-child>td{border-bottom:0}tr.has-nest>td{border-bottom:0}",
  ".sx-empty{padding:22px;text-align:center;color:var(--muted)}.sx-foot{max-width:1280px;margin:0 auto;padding:0 20px 24px;color:var(--muted);font-size:11px;text-align:right}",
  "@media(max-width:820px){.sx-sum{grid-template-columns:repeat(2,minmax(0,1fr))}main{padding:12px 8px}.sx-card{padding:10px}.sx-top-in{flex-wrap:wrap;gap:9px;padding:7px 10px}.sx-name{flex-basis:calc(100% - 140px)}.sx-date{order:3}}",
  "@page{size:A4 landscape;margin:8mm}@media print{.sx-sum{grid-template-columns:repeat(auto-fit,minmax(150px,1fr))!important}.sx-top-in{flex-wrap:nowrap!important}.sx-date{order:0!important}html,body,html.ir-dark,html.ir-dark body{background:#fff!important}.sx-top{position:static;box-shadow:none}.sx-btn{display:none!important}main{max-width:none;padding:12px 0 0}.sx-card,.sx-m{box-shadow:none}.sx-m{break-inside:avoid}.sx-tw{overflow:visible}tr{break-inside:avoid}*{-webkit-print-color-adjust:exact;print-color-adjust:exact}}"].join("\n");
 function repTables(root){
  let out="",head=null,rows=[];const tok=el=>String(el.className||"").split(/\s+/);
  const isHead=el=>tok(el).some(c=>/^finance-.*head$/.test(c)&&!/^finance-(card|form)-head$/.test(c));
  const isRow=el=>tok(el).some(c=>/^finance-.*row$/.test(c));
  const numCell=t=>!/^\d{2}\.\d{2}\.\d{4}/.test(t.trim())&&(/(тг|тн|т|%|шт\.?|м²|м)$/.test(t.trim())||/^[−\-–]?\s?[\d\s.,]+$/.test(t.trim()));
  const cellOf=c=>{if(c.tagName!=="DIV")return{h:esc(c.textContent.trim())?`<${c.tagName==="B"?"b":"span"}>${esc(c.textContent.trim())}</${c.tagName==="B"?"b":"span"}>`:"",t:c.textContent};const k=c.cloneNode(true);const l=k.querySelector(":scope>span");if(l)l.remove();return{h:k.innerHTML.trim(),t:(k.querySelector("b")?.textContent||k.textContent)}};
  const flush=()=>{if(!rows.length){head=null;return}let hs=head?head.slice():[];while(hs.length&&!hs[hs.length-1])hs.pop();const n=Math.max(hs.length,...rows.map(r=>r.cells.length));
   const numCol=[...Array(n)].map((_,i)=>rows.filter(r=>r.cells[i]).every(r=>!r.cells[i].t.trim()||numCell(r.cells[i].t))&&rows.some(r=>r.cells[i]?.t.trim()));
   out+=`<div class="sx-tw"><table>${hs.length?`<thead><tr>${[...Array(n)].map((_,i)=>`<th${numCol[i]?' class="n"':""}>${esc(hs[i]||"")}</th>`).join("")}</tr></thead>`:""}<tbody>${rows.map(r=>`<tr${r.nest?' class="has-nest"':""}>${[...Array(n)].map((_,i)=>`<td${numCol[i]?' class="n"':""}>${r.cells[i]?.h||""}</td>`).join("")}</tr>${r.nest?`<tr class="nest"><td colspan="${n}">${r.nest}</td></tr>`:""}`).join("")}</tbody></table></div>`;head=null;rows=[]};
  const walk=node=>{for(const el of node.children){const c=tok(el);
   if(c.includes("finance-card-head")){flush();out+=`<h2>${esc(el.querySelector("h2")?.textContent||"")}</h2>${el.querySelector("p")?.textContent?`<p>${esc(el.querySelector("p").textContent)}</p>`:""}`;continue}
   if(c.includes("finance-summary")||c.includes("finance-tax-total")){flush();out+=`<div class="sx-sum">${[...el.children].map(d=>{const b=d.querySelector("b");return`<div class="sx-m${b?.classList.contains("neg")||d.classList.contains("bad")?" bad":""}"><span>${esc(d.querySelector("span")?.textContent||"")}</span><b>${esc(b?.textContent||"")}</b>${d.querySelector("small")?`<small>${esc(d.querySelector("small").textContent)}</small>`:""}</div>`}).join("")}</div>`;continue}
   if(c.includes("finance-set-title")||c.includes("finance-sub-title")){flush();out+=`<h3>${esc(el.querySelector("b")?.textContent||el.textContent)}${el.querySelector("small")?`<small>${esc(el.querySelector("small").textContent)}</small>`:""}</h3>`;continue}
   if(c.includes("finance-empty")){flush();out+=`<div class="sx-empty">${esc(el.textContent.trim().replace(/\s*[—-]\s*кнопк[аи].*$/i,""))}</div>`;continue}
   if(c.includes("finance-chips"))continue;
   if(isHead(el)){flush();head=[...el.children].map(x=>x.textContent.trim());continue}
   if(isRow(el)){const cells=[],nests=[];for(const ch of el.children){if(ch.matches(".finance-acts"))continue;if(ch.tagName==="DIV"&&ch.querySelector('[class*="head"],[class*="row"]')){nests.push(repTables(ch));continue}cells.push(cellOf(ch))}
    if(!head&&!rows.length)head=[...el.children].filter(ch=>ch.tagName==="DIV"&&!ch.matches(".finance-acts")&&!ch.querySelector('[class*="row"]')).map(ch=>ch.querySelector(":scope>span")?.textContent.trim()||"");
    rows.push({cells,nest:nests.join("")});continue}
   walk(el)}};
  walk(root);flush();return out}
 async function reportHtml(secs,title){
  const page=document.querySelector(".finance-page"),on=new Set(secs),parts=[],co=await repCompany(),today=new Date().toLocaleDateString("ru-RU");
  const drop=new Set([...(on.has("expenses")?[]:["Расходы — все","Расходы с документами","Расходы без документов"]),...(on.has("taxes")?[]:["НДС к уплате","КПН к уплате","Налог по упрощёнке"])]);
  for(const [k] of REP){if(!on.has(k))continue;const el=page.querySelector(k==="summary"?".finance-summary-top":".finance-"+k);if(!el)continue;const c=el.cloneNode(true);
   c.querySelectorAll("button,dialog,input,select,.finance-acts,.finance-work-actions,.finance-doc-actions,.finance-head-btns,.finance-lock-ico,.finance-chips").forEach(x=>x.remove());
   if(k==="summary"){[...c.children].forEach(d=>{if(drop.has(d.querySelector("span")?.textContent.trim()))d.remove()});const w=document.createElement("div");w.appendChild(c);parts.push(repTables(w))}
   else parts.push(`<section class="sx-card">${repTables(c)}</section>`)}
  const addr=String(object.address||"").trim();
  const bar=`<header class="sx-top"><div class="sx-top-in">${co.logo?`<img class="sx-logo" src="${esc(co.logo)}" alt="">`:""}<div class="sx-name"><b>${esc(object.name||"Объект")}</b><span>${esc(addr||co.name||"Финансы")}</span></div><span class="sx-date">Финансы на ${esc(today)}г.</span><button type="button" class="sx-btn" id="repTheme" title="Тёмная тема">☾</button></div></header>`;
  const js=`<script>(function(){var b=document.getElementById("repTheme"),k="ir-project.object-export-theme";function p(d){document.documentElement.classList.toggle("ir-dark",d);b.textContent=d?"☀":"☾";b.title=d?"Светлая тема":"Тёмная тема"}var d=false;try{d=localStorage.getItem(k)==="dark"}catch(e){}p(d);b.onclick=function(){d=!d;p(d);try{localStorage.setItem(k,d?"dark":"light")}catch(e){}};addEventListener("beforeprint",function(){document.documentElement.classList.remove("ir-dark")});addEventListener("afterprint",function(){if(d)document.documentElement.classList.add("ir-dark")})})();<\/script>`;
  return`<!doctype html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title><style>${REP_CSS}</style></head><body>${bar}<main><h1>Финансы</h1><p class="sx-sub">${co.name?esc(co.name)+" · ":""}Договоры, закрытие, расчёты с заказчиком на ${esc(today)}г.</p>${parts.join("")}</main><div class="sx-foot">Выгружено из IR Project · ${esc(new Date().toLocaleString("ru-RU"))} · Только для просмотра</div>${js}</body></html>`}
 function bindReport(){
  const dlg=document.getElementById("financeRepDialog"),f=document.getElementById("financeRepForm"),err=document.getElementById("financeRepError");
  const close=()=>dlg.close();document.getElementById("financeRepX").onclick=close;document.getElementById("financeRepCancel").onclick=close;
  document.getElementById("financeReport").onclick=()=>{err.hidden=true;f.elements.pw.value=f.elements.pw2.value="";dlg.showModal()};
  f.onsubmit=async e=>{e.preventDefault();const show=t=>{err.textContent=t;err.hidden=false};
   const secs=[...f.querySelectorAll("[name=sec]:checked")].map(i=>i.value),fmt=f.querySelector("[name=fmt]:checked").value,pw=f.elements.pw.value;
   if(!secs.length)return show("Отметьте, что выгрузить");if(pw.length<4)return show("Пароль — не короче 4 знаков");if(pw!==f.elements.pw2.value)return show("Пароли не совпадают");
   const btn=f.querySelector(".primary");btn.disabled=true;
   try{const title=`Финансы — ${object.name||""} — ${new Date().toLocaleDateString("ru-RU")}`,html=await reportHtml(secs,title);
    const r=await irProject.ai.invoke("ai-documents:exec-export-secure",{format:fmt,name:title,html:fmt==="html"?await sealHtml(html,pw,title):html,password:pw});
    if(r)close()}
   catch(x){show(/No handler|not registered|ai-documents:exec-export-secure/i.test(String(x?.message||x))?"Перезапустите программу — выгрузка с паролем включится после перезапуска":"Не удалось выгрузить: "+(x?.message||x))}
   finally{btn.disabled=false}};
 }
 function settleDialogs(){if(!canEdit())return"";return`<dialog id="financeTermsDialog" class="finance-dialog finance-terms-dialog"><form id="financeTermsForm" novalidate><div class="finance-form-head"><div><h2>Условия оплаты по договору</h2><p>Аванс, его зачёт в актах и гарантийное удержание</p></div><button type="button" class="finance-x" id="financeTermsX">×</button></div><div class="finance-rate-grid"><label>Аванс, % от суммы договора<input name="advance_pct" inputmode="decimal" placeholder="Например: 30"></label><label>или аванс суммой, тг<input name="advance_amount" inputmode="decimal" placeholder="Если задан — главнее %"></label><label>Авансовое удержание из каждого АВР, %<input name="offset_pct" inputmode="decimal" placeholder="Пусто — как % аванса"></label><label>Гарантийное удержание, %<input name="retention_pct" inputmode="decimal" placeholder="Например: 5"></label><label class="finance-rate-work">Возврат удержания<input name="retention_return" placeholder="Например: через 12 месяцев после ввода объекта"></label></div><div class="actions"><button type="button" id="financeTermsCancel">Отмена</button><button type="submit" class="primary">Сохранить</button></div></form></dialog>
 <dialog id="financePayDialog" class="finance-dialog finance-pay-dialog"><form id="financePayForm" novalidate><input type="hidden" name="id"><div class="finance-form-head"><div><h2 id="financePayTitle">Оплата заказчика</h2><p>Аванс, оплата по документу или возврат гарантийного удержания</p></div><button type="button" class="finance-x" id="financePayX">×</button></div><div class="finance-rate-grid"><label>Вид оплаты<select name="kind">${Object.entries(PAY).map(([k,v])=>`<option value="${k}">${v}</option>`).join("")}</select></label><label>Дата<input type="date" name="date" required></label><label>Сумма, тг<input name="amount" inputmode="decimal" required placeholder="0"></label><label>Примечание<input name="note" placeholder="№ платёжки, за какой АВР"></label></div><div class="finance-form-error" id="financePayError" hidden></div><div class="actions"><button type="button" id="financePayCancel">Отмена</button><button type="submit" class="primary">Сохранить</button></div></form></dialog>`}
 function bindSettle(){
  if(!canEdit())return;
  const td=document.getElementById("financeTermsDialog"),tf=document.getElementById("financeTermsForm"),pd=document.getElementById("financePayDialog"),pf=document.getElementById("financePayForm"),perr=document.getElementById("financePayError");
  const K=["advance_pct","advance_amount","offset_pct","retention_pct","retention_return"];
  document.getElementById("financeTerms").onclick=()=>{const t=termsRec()||{};for(const k of K)tf.elements[k].value=t[k]??"";(td.showModal(),fmtAll(td))};
  document.getElementById("financeTermsX").onclick=document.getElementById("financeTermsCancel").onclick=()=>td.close();
  tf.onsubmit=async e=>{e.preventDefault();const data={};for(const k of K)data[k]=k==="retention_return"?String(tf.elements[k].value||"").trim():(String(tf.elements[k].value||"").trim()===""?"":num(tf.elements[k].value));await save(termsRec()?.id||"",{record_type:"finance_terms",title:"Условия оплаты",data});await reload();td.close();draw()};
  const openPay=p=>{pf.reset();perr.hidden=true;pf.elements.id.value=p?.id||"";pf.elements.kind.value=p?.kind||(settled(workTypes()).adv_paid>0?"act":"advance");pf.elements.date.value=p?.date||new Date().toISOString().slice(0,10);pf.elements.amount.value=p?.amount??"";pf.elements.note.value=p?.note||"";document.getElementById("financePayTitle").textContent=p?"Изменить оплату":"Оплата заказчика";(pd.showModal(),fmtAll(pd))};
  document.getElementById("financeAddPay").onclick=()=>openPay(null);
  document.querySelectorAll("[data-pay-edit]").forEach(b=>b.onclick=()=>openPay(payments().find(x=>String(x.id)===String(b.dataset.payEdit))));
  document.querySelectorAll("[data-pay-delete]").forEach(b=>b.onclick=async()=>{const x=payments().find(p=>String(p.id)===String(b.dataset.payDelete));if(!x||!confirm(`Удалить оплату ${money(x.amount)} от ${dmy(x.date)}?`))return;await api.remove(x.id);await reload();draw()});
  document.getElementById("financePayX").onclick=document.getElementById("financePayCancel").onclick=()=>pd.close();
  pf.onsubmit=async e=>{e.preventDefault();perr.hidden=true;const amount=num(pf.elements.amount.value);if(!pf.elements.date.value||!(amount>0)){perr.textContent="Укажите дату и сумму.";perr.hidden=false;return}
   await save(pf.elements.id.value,{record_type:"finance_payment",title:PAY[pf.elements.kind.value],data:{kind:pf.elements.kind.value,date:pf.elements.date.value,amount,note:String(pf.elements.note.value||"").trim()}});await reload();pd.close();draw()};
 }
 function draw(){
  const works=workTypes();
  app.innerHTML=`<div class="finance-page"><div class="finance-head"><button class="back" id="financeBack">← Назад</button><div><h1>Финансы</h1><p>${esc(object.name||"")}</p></div><button type="button" id="financeReport" class="finance-report-btn">Выгрузить отчёт</button></div>${financeRows.bad?`<div class="finance-form-error">Не расшифровано записей: ${financeRows.bad} — другой пароль финансов</div>`:""}${summary(works)}${workTable(works)}${docsTable()}${settleCard(works)}${subsCard(works)}${expensesTable()}${taxCard(calc())}${rateDialog()}${docDialog()}${expDialog()}${settleDialogs()}${reportDialog()}</div>`;
  document.getElementById("financeBack").onclick=()=>location.hash=`/objects/object/${oid}`;bindReport();
  if(canEdit())bind(works);
  bindExpenses();bindSettle();bindSubs();
 }
 function bind(works){
  const rateDialogEl=document.getElementById("financeRateDialog"),rateForm=document.getElementById("financeRateForm"),rateErr=document.getElementById("financeRateError");
  const rateSel=rateForm.elements.work_type_id,rateDel=document.getElementById("financeRateDelete");
  const rateSum=()=>{const w=works.find(x=>x.id===String(rateSel.value));document.getElementById("financeRateUnit").textContent=w?w.unit:"";document.getElementById("financeRateSum").textContent=money(num(rateForm.elements.price.value)*num(rateForm.elements.volume.value))};
  const openRate=(wid="")=>{const r=wid?rateFor(wid):null,list=works.filter(w=>String(w.id)===String(wid)||!rateFor(w.id));if(!list.length)return;rateForm.reset();rateErr.hidden=true;rateForm.elements.id.value=r?.id||"";rateSel.innerHTML=(wid?"":'<option value="">Выберите вид работы</option>')+list.map(w=>`<option value="${w.id}">${esc(w.name)}${w.code?" · "+esc(w.code):""} · ${esc(w.unit)}</option>`).join("");rateSel.value=wid?String(wid):"";rateSel.disabled=!!wid;const w=works.find(x=>x.id===String(wid));rateForm.elements.price.value=r?.price??"";rateForm.elements.volume.value=w?(num(r?.volume)>0?r.volume:(w.plan||"")):"";rateForm.elements.closing_type.value=r?.closing_type||"avr";rateDel.hidden=!r;rateSum();(rateDialogEl.showModal(),fmtAll(rateDialogEl))};
  rateSel.onchange=()=>{const w=works.find(x=>x.id===String(rateSel.value));if(w&&!rateForm.elements.volume.value)rateForm.elements.volume.value=w.plan||"";rateSum()};
  rateForm.elements.price.oninput=rateSum;rateForm.elements.volume.oninput=rateSum;
  const addRate=document.getElementById("financeAddRate");if(addRate)addRate.onclick=()=>openRate();
  rateDel.onclick=async()=>{const id=rateForm.elements.id.value,wid=String(rateSel.value);if(!id)return;if(closedQty(wid)>0){rateErr.textContent="По этой работе уже есть закрывающие документы — сначала удалите их позиции.";rateErr.hidden=false;return}if(!confirm("Убрать этот вид работы из договора?"))return;await api.remove(id);await reload();rateDialogEl.close();draw()};
  document.querySelectorAll("[data-rate]").forEach(b=>b.onclick=()=>openRate(b.dataset.rate));
  document.querySelectorAll("[data-rate-delete]").forEach(b=>b.onclick=async()=>{const r=rateRows().find(x=>String(x.id)===b.dataset.rateDelete);if(!r||!confirm("Удалить цену и объём этого вида работы из договора? Закрывающие документы останутся."))return;await api.remove(r.id);await reload();draw()});
  document.querySelectorAll("[data-row-rate]").forEach(r=>r.onclick=e=>{if(!e.target.closest("button"))openRate(r.dataset.rowRate)});
  document.getElementById("financeRateX").onclick=()=>rateDialogEl.close();document.getElementById("financeRateCancel").onclick=()=>rateDialogEl.close();
  rateForm.onsubmit=async e=>{e.preventDefault();rateErr.hidden=true;const fd=new FormData(rateForm),id=String(fd.get("id")||""),wid=String(rateSel.value||""),price=num(fd.get("price")),volume=num(fd.get("volume")),closing=String(fd.get("closing_type")||"avr"),w=works.find(x=>x.id===wid);if(!w){rateErr.textContent="Выберите вид работы.";rateErr.hidden=false;return}if(price<=0){rateErr.textContent="Укажите цену за 1 ед. больше 0.";rateErr.hidden=false;return}if(volume<=0){rateErr.textContent="Укажите общий объём по договору больше 0.";rateErr.hidden=false;return}const done=closedQty(wid);if(volume+1e-9<done){rateErr.textContent=`Уже закрыто документами ${fmt(done)} ${w.unit} — объём по договору не может быть меньше.`;rateErr.hidden=false;return}const payload={record_type:"finance_rate",title:w.name,data:{work_type_id:w.id,work_type:w.name,unit:w.unit,price,volume,closing_type:closing}};await save(id,payload);await reload();rateDialogEl.close();draw()};

  const dialog=document.getElementById("financeDocDialog"),form=document.getElementById("financeDocForm"),itemsBox=document.getElementById("financeDocItems"),err=document.getElementById("financeDocError"),docType=form.elements.doc_type;
  const eligible=type=>works.filter(w=>{const r=rateFor(w.id);return r&&r.closing_type===type&&vol(w)>0});
  const rowOptions=(type,selected="")=>'<option value="">Выберите вид работы</option>'+eligible(type).map(w=>`<option value="${w.id}" ${String(selected)===w.id?"selected":""}>${esc(w.name)}${w.code?" · "+esc(w.code):""} · ${esc(w.unit)}</option>`).join("");
  const rowHtml=(item={},excludeId="")=>`<div class="finance-doc-item"><label>Вид работы<select name="item_work_type">${rowOptions(docType.value,item.work_type_id||"")}</select></label><label>Объём<input name="item_qty" inputmode="decimal" value="${item.qty??""}" placeholder="0"></label><div class="finance-item-price"><span>Цена</span><b data-item-price>—</b></div><div class="finance-item-amount"><span>Сумма</span><b data-item-amount>0 тг</b><small data-item-left></small></div><button type="button" class="finance-item-remove" title="Удалить позицию">×</button></div>`;
  const refreshTotal=()=>{let total=0;itemsBox.querySelectorAll(".finance-doc-item").forEach(row=>{const wid=String(row.querySelector('[name="item_work_type"]').value||""),qty=num(row.querySelector('[name="item_qty"]').value),r=rateFor(wid),amount=qty*num(r?.price);total+=amount;row.querySelector("[data-item-price]").textContent=r?money(r.price):"—";row.querySelector("[data-item-amount]").textContent=money(amount);const w=works.find(x=>x.id===wid),docId=form.elements.id.value,available=w?Math.max(0,vol(w)-closedQty(wid,docId)):0;row.querySelector("[data-item-left]").textContent=w?`Доступно: ${fmt(available)} ${w.unit}`:""}) ;document.getElementById("financeDocTotal").textContent=money(total)};
  const bindItem=row=>{const sel=row.querySelector('[name="item_work_type"]'),qty=row.querySelector('[name="item_qty"]');sel.onchange=refreshTotal;qty.oninput=refreshTotal;row.querySelector(".finance-item-remove").onclick=()=>{row.remove();refreshTotal()};refreshTotal()};
  const addItem=item=>{itemsBox.insertAdjacentHTML("beforeend",rowHtml(item,form.elements.id.value));bindItem(itemsBox.lastElementChild)};
  const refillOptions=()=>{itemsBox.querySelectorAll(".finance-doc-item").forEach(row=>{const s=row.querySelector('[name="item_work_type"]'),old=s.value;s.innerHTML=rowOptions(docType.value,old);if(![...s.options].some(o=>o.value===old))s.value="";s._irSelectUI?.refresh?.()});refreshTotal()};
  const openDoc=d=>{form.reset();itemsBox.innerHTML="";err.hidden=true;form.elements.id.value=d?.id||"";docType.value=d?.doc_type||"avr";form.elements.number.value=d?.number||"";form.elements.date.value=d?.date||new Date().toISOString().slice(0,10);document.getElementById("financeDocTitle").textContent=d?"Редактировать закрывающий документ":"Добавить закрывающий документ";arr(d?.items).forEach(addItem);if(!d?.items?.length)addItem({});(dialog.showModal(),fmtAll(dialog));docType._irSelectUI?.refresh?.();refreshTotal()};
  document.getElementById("financeAddDoc").onclick=()=>openDoc(null);document.querySelectorAll("[data-doc-edit]").forEach(b=>b.onclick=()=>openDoc(documents().find(x=>String(x.id)===String(b.dataset.docEdit))));
  document.querySelectorAll("[data-doc-delete]").forEach(b=>b.onclick=async()=>{const d=documents().find(x=>String(x.id)===String(b.dataset.docDelete));if(!d||!confirm(`Удалить ${docTypeText(d.doc_type)} № ${d.number||"—"} на сумму ${money(totalDoc(d))}?`))return;await api.remove(d.id);await reload();draw()});
  document.getElementById("financeDocX").onclick=()=>dialog.close();document.getElementById("financeDocCancel").onclick=()=>dialog.close();document.getElementById("financeAddItem").onclick=()=>addItem({});docType.onchange=refillOptions;
  form.onsubmit=async e=>{e.preventDefault();err.hidden=true;const fd=new FormData(form),id=String(fd.get("id")||""),type=String(fd.get("doc_type")||"avr"),number=String(fd.get("number")||"").trim(),date=String(fd.get("date")||"");if(!number||!date){err.textContent="Укажите номер и дату документа.";err.hidden=false;return}const items=[];for(const row of itemsBox.querySelectorAll(".finance-doc-item")){const wid=String(row.querySelector('[name="item_work_type"]').value||""),qty=num(row.querySelector('[name="item_qty"]').value),w=works.find(x=>x.id===wid),r=rateFor(wid);if(!wid&&!qty)continue;if(!w||!r||r.closing_type!==type||qty<=0){err.textContent="Проверьте вид работы и объём в позициях документа.";err.hidden=false;return}const available=Math.max(0,vol(w)-closedQty(wid,id));if(qty>available+1e-9){err.textContent=`По работе «${w.name}» доступно к закрытию ${fmt(available)} ${w.unit}, указано ${fmt(qty)}.`;err.hidden=false;return}items.push({work_type_id:w.id,work_type:w.name,unit:w.unit,qty,price:num(r.price),amount:qty*num(r.price)})}if(!items.length){err.textContent="Добавьте хотя бы одну позицию.";err.hidden=false;return}const payload={record_type:"finance_document",title:`${docTypeText(type)} № ${number}`,data:{doc_type:type,number,date,items}};await save(id,payload);await reload();dialog.close();draw()};
 }
 function lockScreen(){
  fc.anyCheck().catch(()=>null).then(check=>{
   const first=!check;
   app.innerHTML=`<div class="finance-page"><div class="finance-head"><button class="back" id="financeBack">← Назад</button><div><h1>Финансы</h1><p>${esc(object.name||"")}</p></div></div><section class="finance-card finance-lock"><form id="financeLock" novalidate><h2>${first?"Задайте пароль финансов":"Пароль финансов"}</h2><label>Пароль<input type="password" name="pw" autocomplete="off" required></label>${first?'<label>Повторите<input type="password" name="again" autocomplete="off" required></label>':""}<div class="finance-form-error" id="financeLockError" hidden></div><div class="actions"><button type="submit" class="primary">Открыть</button></div></form></section></div>`;
   document.getElementById("financeBack").onclick=()=>location.hash=`/objects/object/${oid}`;
   const f=document.getElementById("financeLock"),err=document.getElementById("financeLockError");f.elements.pw.focus();
   f.onsubmit=async e=>{e.preventDefault();err.hidden=true;const b=f.querySelector("button[type=submit]");b.disabled=true;
    try{await fc.unlock(f.elements.pw.value,f.elements.again?.value);await fc.sealAll().catch(e=>console.warn("Finance encryption:",e));window.irFinancePage(oid)}
    catch(x){err.textContent=String(x?.message||x);err.hidden=false;b.disabled=false}}
  })
 }
 draw();
};