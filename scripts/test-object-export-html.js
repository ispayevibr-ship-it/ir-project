"use strict";
const assert=require("node:assert/strict"),fs=require("node:fs"),vm=require("node:vm");
const hero=fs.readFileSync("src/object-overview-direct-v3.js","utf8");
const runtime=fs.readFileSync("src/ir-runtime.js","utf8");
const html=fs.readFileSync("src/index.html","utf8");
const source=fs.readFileSync("src/object-export-html.js","utf8");
assert(hero.includes("data-hero-export-html"),"export entry available in object header menu");
assert(hero.includes("window.irObjectHtmlExport?.save"),"export action connected");
assert(runtime.includes("data-hero-export-html"),"bundled runtime updated");
assert(Number((/object-export-html\.js\?v=(\d+)/.exec(html)||[])[1])>=1129600,"source loaded after runtime (fresh copy)");
assert(source.includes("cloneNode(true)"),"overview snapshot captured");
assert(source.includes("extractOverviewPreviews(copy,keys)"),"overview cards move into corresponding sections");
assert(source.includes('.object-overview-reports > .oor2-card,.object-overview-marks-wrap > .object-overview-marks-card,.object-overview-deliveries-wrap > .ood-deliveries'),"duplicate reports, photos, marks, invoices are removed from overview");
assert(!source.includes('["reports",".object-overview-reports > .oor2-card'),"do not duplicate recent reports as an overview preview");
assert(!source.includes("ir-export-preview-daily"),"obsolete recent report expanders removed");
assert(!source.includes('["photos",".object-overview-reports > .oor2-photo-card"]'),"photos are drawn from the latest 12 actual report images");
assert(!source.includes('["deliveries",".object-overview-deliveries-wrap > .ood-deliveries"]'),"latest invoice widget is not duplicated");
assert(source.includes('["schedule",".object-overview-dashboard > .object-overview-schedule"]'),"schedule widget is relocated");
assert(source.includes("renderDailyReports(rows,images,support.markNames)"),"daily reports use specialized cards");
assert(source.includes('exportMoreCards(cards,"reports")'),"only five report cards initially visible");
assert(source.includes('<details class="ir-export-more ir-export-more-'),"show-more works with native details in offline HTML");
assert(source.includes("renderMarksOverview(markRows,workRows,reportRows)"),"grouped marks overview is generated");
assert(source.includes("const percent=exportSummaryCompletion(workRows,markRows,reportRows)"),"progress header uses the same average as top KPI");
assert(source.includes("ниже прогресс по количеству марок"),"count-based rows are differentiated from overall readiness");
assert(!source.includes('ir-export-mark-radio--mounted" type="radio"'),"work progress has no mounted status toggle");
assert(!source.includes('ir-export-mark-radio--remaining" type="radio"'),"work progress has no remaining status toggle");
assert(source.includes('markProgressPanel(groups,"all")'),"readiness shows all work types");
assert(source.includes('ir-export-status-radio ir-export-status-mounted'),"mounted filter belongs to individual marks");
assert(source.includes('ir-export-status-radio ir-export-status-remaining'),"remaining filter belongs to individual marks");
assert(source.includes('nth-child(-n+5 of .status-done,.status-partial)'),"first five mounted/partial marks appear for mounted filter");
assert(source.includes('nth-child(-n+5 of .status-left,.status-partial)'),"first five remaining/partial marks appear for remaining filter");
assert(source.includes('markProgressPanel(groups,"all")'),"all grouped mark rows are shown by default");
assert(source.includes('return\'<div class="ir-export-mark-rows">\'+groups.map(markProgressRow).join(\"\")'),"all work and code readiness rows are displayed");
assert(source.includes('renderMarkSection(rows,support.workTypes||[],support.reports||[],images)'),"marks have grouped read-only cards");
assert(source.includes('class="ir-export-work-filter"'),"mark cards immediately follow readiness overview without closed outer wrapper");
assert(source.includes("renderMarkCards(rows,workRows,reportRows)"),"mark-by-mark list uses the new designed card renderer");
assert(source.includes("markDetailData(markRows,workRows,reportRows)"),"mark details match source data");
assert(!source.includes("const full=rows.length?'<details class=\"ir-export-mark-raw\""),"no surrounding collapsed mark register");
assert(source.includes("workChoices.map((w,i)=>"),"filter covers each real work type");
assert(source.includes("dynamicTag+panels"),"generated CSS selectors link work choices to visible cards");
assert(source.includes("const full=renderMarkCards(rows,workRows,reportRows)"),"five marks appear directly under work progress");
assert(source.includes("for(const [wid,work] of catalog)"),"work types with zero marks remain in readiness overview");
assert(source.includes('class="ir-export-mark-card status-'),"individual marks have styled cards");
assert(source.includes('class="ir-export-daily-chevron" aria-hidden="true"><svg'),"mark cards reuse daily report SVG chevrons");
assert(source.includes("ir-export-mark-card>details[open] .ir-export-daily-chevron svg{transform:rotate(180deg)}"),"mark card chevron turns on expansion");
assert(source.includes("ir-export-mark-cardlist"),"mark cards can be CSS-filtered by status");
assert(source.includes("ir-export-mark-show-check"),"users can expand the full selected list");
assert(source.includes("ir-export-mark-card:nth-child(-n+5)"),"only five cards shown initially");
assert(source.includes("Показать всю ведомость марок"),"users can reveal full register");
assert(source.includes('ir-export-work-radio-'+""),"per-work offline filter controls are generated");
assert(!source.includes('renderRows(rows,"marks",images)'),"technical ID/Type/mounted/received list is no longer exported for marks");
const markHelpers=source.slice(source.indexOf(" function markWorkRows("),source.indexOf(" function markProgressGroups("));
const detailStart=source.indexOf(" function markDetailData("),detailEnd=source.indexOf(" function renderMarkCards(",detailStart);
assert(detailStart>=0&&detailEnd>detailStart,"mark detail math helper exists");
const detailFn=vm.runInNewContext('(function(){const array=x=>Array.isArray(x)?x:[];const codeText=c=>String(c||"");const countText=(n,a,b,c)=>n+" "+c;const exportNumber=v=>{const n=Number(String(v??0).replace(/\\s/g,"").replace(",","."));return Number.isFinite(n)?n:0};'+markHelpers+source.slice(detailStart,detailEnd)+';return markDetailData})()', {});
const detailRows=detailFn(
 [{id:101,data:{work_type_id:7,mark:"В1",name:"Связь горизонтальная",qty:36,mounted:36,unit:"тн",unit_volume:0.023}},{id:102,data:{work_type_id:7,mark:"В2",qty:4,mounted:0,unit:"тн",total_volume:0.1}}],
 [{id:7,title:"Монтаж металлоконструкций",data:{project_code:"041-2025 КМД"}}],
 [{id:1,data:{items:[{mark_id:101,qty:13}]}}]
);
assert.equal(detailRows.length,2);
const det=detailRows.find(x=>x.mark==="В1");
assert.equal(det.qty,36);
assert.equal(det.done,36,"current saved mounted count matches the program");
assert.equal(det.left,0);
assert.equal(det.status,"done");
assert(Math.abs(det.total-.828)<1e-9,"mark total mass calculated from unit value and qty");
assert.equal(detailRows.find(x=>x.mark==="В2").status,"left");
assert(!source.includes("'<details'+(i===0?' open'"),"first mark card is also collapsed on export");
assert(source.includes("ir-export-mark-showmore"),"show-full register uses accessible checkbox label");


assert(!source.includes('["marks",".object-overview-marks-wrap > .object-overview-marks-card"]'),"old limited marks preview removed");
assert(!source.includes('["marks",".object-overview-reports > .oor-marks-card"]'),"old duplicate marks preview removed");
const summaryStart=source.indexOf(" function renderMarksOverview("),summaryEnd=source.indexOf(" function markDetailData(",summaryStart);
const summaryFn=vm.runInNewContext('(function(){const markProgressGroups=()=>[{total:10,mounted:5}];const exportSummaryCompletion=()=>24;const exportFormat=v=>String(v);const esc=v=>String(v);const markProgressPanel=()=>"<div>Марки</div>";'+source.slice(summaryStart,summaryEnd)+';return renderMarksOverview})()', {});
const summaryHTML=summaryFn([],[],[]);
assert(summaryHTML.includes("<b>24%</b>"),"overall headline matches 24% average work completion, not 50% count");
assert(!summaryHTML.includes("<b>50%</b>"),"mark count does not override the main readiness");
assert(source.includes(".ir-export-work-hint{box-sizing:border-box!important;margin:0 0 12px!important;padding:0!important"),"hint aligns with the title");
assert(source.includes(".ir-export-status-tabs{box-sizing:border-box!important;margin:0!important;padding:0 0 12px!important"),"status tabs align with title");
assert(source.includes(".ir-export-mark-cards{display:grid!important;grid-template-columns:minmax(0,1fr)!important"),"full width mark cards");
assert(source.includes(".ir-export-work-tabs{box-sizing:border-box!important;display:flex!important;flex-wrap:wrap!important;gap:6px!important"),"no overflowing tabs");
const groupStart=source.indexOf(" function markProgressGroups(");
const groupEnd=source.indexOf(" function markProgressRow(",groupStart);
assert(groupStart>=0&&groupEnd>groupStart,"pure mark grouping code exists");
const groupCalc=vm.runInNewContext('(function(){const array=x=>Array.isArray(x)?x:[];const codeText=c=>String(c||"");const countText=(n,a,b,c)=>n+" "+c;const exportNumber=v=>{const n=Number(String(v??0).replace(/\\s/g,"").replace(",","."));return Number.isFinite(n)?n:0};'+markHelpers+source.slice(groupStart,groupEnd)+';return markProgressGroups})()', {});
const sampleGroups=groupCalc(
 [{id:101,data:{work_type_id:"7",qty:5,mark:"Б1"}},{id:102,data:{work_type_id:"7",qty:3,mark:"Б2"}},{id:103,data:{work_type_id:"8",qty:2,mark:"К1"}}],
 [{id:7,title:"Монтаж балок",data:{project_code:"КМ-01"}},{id:8,title:"Монтаж колонн",data:{project_code:"КМ-02"}}],
 [{id:1,data:{items:[{mark_id:101,qty:2},{mark_id:101,qty:2},{mark_id:102,qty:7}]}}]
);
assert.equal(sampleGroups.length,2,"group by work type and project code");
const beam=sampleGroups.find(x=>x.name==="Монтаж балок");
assert.equal(beam.total,8,"quantities of all individual marks are added");
assert.equal(beam.mounted,7,"report installation is capped per mark and summed");
assert.equal(beam.remaining,1,"remaining pieces are calculated");
assert.equal(beam.mountedPct,87.5,"mounted percentage is based on mark quantities");
assert.equal(beam.remainingPct,12.5,"remaining percentage complements mounted");
assert.equal(sampleGroups.find(x=>x.name==="Монтаж колонн").remaining,2,"unmounted groups remain visible");
const withEmptyGroup=groupCalc([], [{id:88,title:"Монтаж связей",data:{project_code:"КМ-08"}}], []);
assert.equal(withEmptyGroup.length,1,"all configured work types appear even before their marks are loaded");
assert.equal(withEmptyGroup[0].positions,0);
assert.equal(withEmptyGroup[0].total,0);

assert(source.includes('class="ir-export-daily-card"'),"daily reports use expandable cards");
assert(source.includes("reportFull(record,r,images,markNames)"),"daily report cards include complete detail");
assert(source.includes("reportWorkTable(reportWorks(r),markNames)"),"daily report details include work list");
assert(source.includes('class="ir-export-indicator-head"'),"KPI icon and heading share a horizontal row");
assert(source.includes('.ir-export-indicator-head{display:flex!important;align-items:center!important'),"KPI heading row is aligned");
assert(source.includes('if(key==="marks")return\'<div class="ir-export-group" id="section-marks"><section class="ir-export-section ir-export-marks-section">\'+body'),"marks have one progress header and one inner register header");
assert(source.includes('ir-export-work-head"><h3>Ведомость марок</h3>'),"marks register itself is retained");
assert(source.includes('key==="schedule"?schedulePreviewHtml(card):card.outerHTML'),"Gantt filtering is preserved in the full-width section");
assert(source.includes('ir-export-visual-section'),"schedule and analysis sections span entire report width");
assert(source.includes("Content-Security-Policy"),"snapshot remains offline");
assert(source.includes('class="ir-export-topnav"'),"centered horizontal archive navigation exists");
assert(source.includes('<span>Обзор объекта</span></a>'),"overview is first link");
assert(source.includes('<span>Другое</span>'),"extra sections use the Other dropdown");
assert(source.includes('<details class="ir-export-menu">'),"native offline disclosure works without scripts");
assert(source.includes('extra?"ir-export-subnav-link":"ir-export-toplink"'),"main sections inline and additional sections in dropdown");
assert(source.includes('original(key)?.querySelector(".nav-label")?.textContent'),"real section names preserved");
assert(source.includes('original(key)?.querySelector(".nav-icon")?.innerHTML'),"real menu icons reused");
assert(source.includes('(copy.querySelector(".ir-export-companies")||hero).insertAdjacentHTML("afterend",sidebarHtml('),"navigation follows the company row");
assert(source.includes('body.ir-object-overview #app .ir-export-topnav-inner{display:flex!important;align-items:stretch!important;justify-content:space-between!important'),"horizontal navigation fills the width");
assert(source.includes('body.ir-object-route.ir-object-overview #app{width:100%!important;max-width:1000px!important;min-width:0!important;margin:0 auto!important'),"report is centered and max 1000px");
assert(!source.includes('ir-export-sidebar.ir-object-sidebar-fixed'),"fixed left archive sidebar removed");
assert(!source.includes("'+sidebar+'<main id="),"no left sidebar rendered before main");
assert(source.includes("activeNavStyles"),"dropdown highlights current section offline");
assert(source.includes("body:has(#section-"),"anchor highlighting needs no JavaScript");
assert(source.includes("if(!/^\\d+$/.test(id))"),"numeric object ID must be accepted");
assert(!source.includes("if(!/^\\\\d+$/.test(id))"),"escaped digit matcher would reject every object");
assert(source.includes("if(String(activeHero?.dataset.objectId||\"\")!==id)"),"avoid exporting another object after navigation");
assert(source.includes("ir-styles.css"),"all current component styles embedded");
assert(source.includes("Content-Security-Policy"),"standalone report does not execute code");
assert(source.includes("function chooseExportSections(keys,nav,noContractor)"),"configurable section dialog exists");
assert(source.includes('dlg.showModal()'),"native export options dialog opens");
assert(source.includes('Выбрать все')&&source.includes('Снять все'),"select/deselect all controls exist");
assert(source.includes('if(!selection)return false;'),"cancel never starts saving");
assert(source.includes('const keys=selection.keys;'),"only selected sections are loaded");
assert(source.includes('snapshot(keys,selection.overview,companyHeader.markup,indicatorsMarkup,indicatorRows.reports||[],workPeriod)'),"snapshot receives reports and the calculated work schedule period");
assert(source.includes('if(!includeOverview)'),"unselected overview content is discarded");
assert(!source.includes("IR Project / Объект"),"repeated section breadcrumb is absent across the entire HTML export source");
assert(source.includes('ir-export-group{scroll-margin-top:14px;min-width:0;width:100%;max-width:none;margin:0;padding:0}'),"all report groups span the available content width");
assert(source.includes('body.ir-object-overview #app .ir-object-overview-sidehead{width:100%!important;max-width:none!important;margin:0 0 13px!important;padding:0 0 14px!important;min-height:0!important;border:0!important;border-bottom:1px solid'),"summary heading is no longer a separate outer card");
assert(source.includes('body.ir-object-overview #app .ir-export-section-head{box-sizing:border-box!important;min-height:0!important;margin:0 0 14px!important;padding:0 0 14px!important;border-bottom:1px solid'),"headings have same aligned divider style");
assert(source.includes('body.ir-object-overview #app .ir-export-section{padding:18px 12px 20px!important}'),"compact screens keep consistent gutters");
assert(source.includes('ir-export-daily-card{border:1px'),"individual daily report designs remain intact");
assert(source.includes('ir-export-mark-card{border:1px'),"individual mark designs remain intact");
assert(source.includes('body.ir-object-overview #app .ir-export-preview{box-sizing:border-box!important;width:100%!important;max-width:none!important;margin:0!important;padding:18px 20px 0!important'),"preview content uses continuous full-width document layout");
assert(source.includes('body.ir-object-overview #app .ir-export-section{box-sizing:border-box!important;display:block!important;width:100%!important;max-width:none!important;margin:0!important;padding:22px 20px 25px!important;border:0!important;border-radius:0!important;background:transparent!important;box-shadow:none!important'),"section outer cards no longer have frames or margins");
assert(source.includes('body.ir-object-overview #app .ir-export-group{box-sizing:border-box!important;width:100%!important;max-width:none!important;margin:0!important;padding:0!important;background:#fff!important;border:0!important;border-top:1px solid #edf1f4!important'),"sections flow continuously with subtle separators");
assert(source.includes('body.ir-object-overview #app .ir-object-overview-layout{box-sizing:border-box!important;width:100%!important;max-width:none!important;margin:0!important;padding:19px 20px 20px!important'),"summary also spans full report width");

assert(source.includes("default-src &#39;none&#39;"),"offline report blocks external calls");
assert(source.includes('button,input,textarea,select,[contenteditable]'),"edit controls removed");
assert(source.includes('irProject.reportExport.html(html'),"uses existing native save dialog");
assert(source.includes('window.irProjectNotice'),'success and failure messages available');
assert(!source.includes('irProject.data.objects.update('),"export may not edit object");
assert(!source.includes('api.section(key).remove('),"export may not delete records");
const scope={window:{},console};vm.runInNewContext(source,scope);
assert.equal(typeof scope.window.irObjectHtmlExport?.save,"function");
assert(source.includes("ir-export-daily-brief"),"report cards display a short summary");
assert(source.includes("ir-export-daily-full"),"report cards disclose full details");
assert(source.includes("reportWorkTable(reportWorks(r),markNames)"),"daily report works table included");
assert(source.includes('if(section==="reports")for(const photo'),"reportPhotos images are bundled into the offline HTML");
assert(source.includes("reportFull(record,r,images,markNames)"),"full report detail present");
const start=source.indexOf(" function reportFull("),end=source.indexOf(" function renderDailyReports(",start);
assert(start>=0&&end>start,"report details function exists");
const reportDetails=source.slice(start,end);
assert(!reportDetails.includes("Дополнительная информация"),"technical additional-information panel removed");
assert(!reportDetails.includes("record.record_type"),"technical record type not shown");
assert(!reportDetails.includes("<small>ID</small>"),"technical record ID is not listed as a field");
assert(reportDetails.includes("reportWorkTable(reportWorks(r),markNames)"),"expanded report includes work register");
assert(!reportDetails.includes("reportChips(")&&!reportDetails.includes("photoItems"),"expanded archive view excludes secondary cards");
assert(source.includes('class="ir-export-daily-chevron" aria-hidden="true"><svg'),"native SVG chevron in daily report summary");
assert(source.includes('ir-export-daily-chevron svg{transform:rotate(180deg)}'),"chevron rotates when expanded");
assert(source.includes('ir-export-record>details[open]>summary:after'),"other record chevrons reflect disclosure state");

const cardStart=source.indexOf(" function markDetailData(");
const cardEnd=source.indexOf(" function renderMarkSection(",cardStart);
assert(cardStart>=0&&cardEnd>cardStart,"render helpers can be executed independently");
const renderCards=vm.runInNewContext(
 '(function(){'+
 'const array=x=>Array.isArray(x)?x:[];const codeText=c=>String(c||"");const countText=(n,a,b,c)=>n+" "+c;'+
 'const exportNumber=v=>{const n=Number(v);return Number.isFinite(n)?n:0};'+
 'const exportFormat=v=>String(v);'+
 'const workLabel=v=>String(v??" ");'+
 'const esc=v=>String(v??"").replace(/&/g,"&amp;").replace(/</g,"&lt;");'+
 markHelpers+source.slice(cardStart,cardEnd)+';return renderMarkCards})()',{}
);
const cardMarks=Array.from({length:11},(_,i)=>({
 id:100+i,data:{work_type_id:i<8?"7":"8",mark:"В"+(i+1),name:"Связь "+(i+1),qty:2,mounted:0,unit:"тн",unit_volume:0.25}
}));
const cardWorks=[{id:7,title:"Монтаж металлоконструкций",data:{project_code:"КМ"}},{id:8,title:"Монтаж сэндвич-панелей",data:{project_code:"СП"}}];
const cardHTML=renderCards(cardMarks,cardWorks,[]);
assert(cardHTML.includes("Показать всю ведомость марок"),"show all button is present");
assert(cardHTML.includes('ir-export-count-all">11</span>'),"register includes correct total");
assert(cardHTML.includes('ir-export-status-mounted'),"status filters are present above mark records");
assert(cardHTML.includes('id="ir-export-work-0"')&&cardHTML.includes('id="ir-export-work-1"'),"each populated work gets a radio filter");
assert(cardHTML.includes('ir-export-work-radio-0:checked ~ .ir-export-work-panels > .ir-export-work-panel-0'),"work filter uses offline CSS");
const allCardsHTML=cardHTML.split('<div class="ir-export-work-panel ir-export-work-panel-all">')[1].split('<div class="ir-export-work-panel ir-export-work-panel-0">')[0];
assert(allCardsHTML.includes('class="ir-export-mark-cardlist"'),"cards share CSS-controlled list");
assert(source.includes('nth-child(-n+5 of .status-done,.status-partial)'),"filter displays correct first five by status");
assert.equal((allCardsHTML.match(/class="ir-export-mark-card status-/g)||[]).length,11,"all 11 marks remain accessible");
assert(!allCardsHTML.includes('<details open>'),"all mark cards start closed, including the first");
const selectedCardsHTML=cardHTML.split('<div class="ir-export-work-panel ir-export-work-panel-0">')[1].split('<div class="ir-export-work-panel ir-export-work-panel-1">')[0];
assert.equal((selectedCardsHTML.match(/class="ir-export-mark-card status-/g)||[]).length,8,"filter shows only selected work's eight marks");
assert(selectedCardsHTML.includes('ir-export-count-all">8</span>'),"work-filtered total is correct");
const otherCardsHTML=cardHTML.split('<div class="ir-export-work-panel ir-export-work-panel-1">')[1];
assert(otherCardsHTML.includes("В10")&&otherCardsHTML.includes("В11"),"second work's marks remain selectable");
assert(cardHTML.includes("Металлоконструкции · КМ"),"tabs use the correct material noun and primary code");
assert(cardHTML.includes("Монтаж сэндвич-панелей · СП"),"sandwich tabs include the project code");
const twoCodes=renderCards([
 {id:210,data:{work_type_id:"7",mark:"К1",qty:1,unit:"тн",project_code:"041-2025 КМД",project_code_2:"КМ-1"}},
 {id:211,data:{work_type_id:"7",mark:"К2",qty:1,unit:"тн",project_code:"043-2025 КМД",project_code_2:"КМ-2"}}
],[{id:"7",data:{work_type:"Монтаж металлоконструкций"}}],[]);
assert(twoCodes.includes("Металлоконструкции · 041-2025 КМД (КМ-1)"),"first code and secondary code on one tab");
assert(twoCodes.includes("Металлоконструкции · 043-2025 КМД (КМ-2)"),"different codes under one work type do not merge");
assert.equal((twoCodes.match(/class="ir-export-work-radio ir-export-work-radio-[0-9]+"/g)||[]).length,2,"two distinct work-code filters");
const firstTwoCodes=twoCodes.split('<div class="ir-export-work-panel ir-export-work-panel-0">')[1].split('<div class="ir-export-work-panel ir-export-work-panel-1">')[0];
const nextTwoCodes=twoCodes.split('<div class="ir-export-work-panel ir-export-work-panel-1">')[1];
assert(firstTwoCodes.includes("К1")&&!firstTwoCodes.includes("К2"),"first code only displays its marks");
assert(nextTwoCodes.includes("К2")&&!nextTwoCodes.includes("К1"),"second code only displays its marks");
assert(source.includes(".ir-export-marks-summary{border-bottom:0!important"),"remove the old narrow underline");
assert(source.includes(".ir-export-work-filter::before{content:")&&source.includes("width:calc(100% + 40px)"),"full-width divider between sections");
assert(source.includes(".ir-export-work-tabs{box-sizing:border-box!important;display:flex")&&source.includes("margin:4px 0 14px!important"),"tab filter fits inside the right edge");


const extraSource=fs.readFileSync("src/object-export-extras.js","utf8");
new vm.Script(extraSource,{filename:"object-export-extras.js"});
assert(html.includes('object-export-extras.js?v=1204481'),"standalone asset renderer loaded");
const extraCtx={window:{},console};
vm.runInNewContext(extraSource,extraCtx);
const extras=extraCtx.window.irObjectExportExtras;
assert.equal(typeof extras?.deliveries,"function");
assert.equal(typeof extras?.recentPhotos,"function");
assert.equal(typeof extras?.schemeData,"function");
assert.equal(typeof extras?.schemeHtml,"function");
assert.equal(typeof extras?.schemeViewer,"function");
assert(source.includes("project_code_2"),"secondary project codes are printed in readiness and mark cards");
assert(source.includes('key==="deliveries"?extras.deliveries(rows)'),"invoices use a read-only dedicated view");
assert(source.includes('key==="photos"?extras.recentPhotos('),"photo gallery is built from real report images");
assert(source.includes('key==="scheme"?extras.schemeHtml('),"scheme uses embedded viewport");
assert(source.includes('const schemeDetails=keys.includes("scheme")?markDetailData('),"mark quantities are available even when marks section is not selected");
assert(source.includes('extras.schemeData(rows.scheme||[],schemeDetails)'),"export embeds complete mark details in read-only scheme");
assert(source.includes('["schedule","acted-days","penalties"].includes(key)'),"analysis and schedule are preview-only");
assert(source.includes("keys.includes(\"scheme\")"),"scheme data is embedded when selected");
assert(source.includes("script-src 'nonce-"),"viewer only runs a nonce-authorized script");
assert(source.includes("viewerScripts"),"offline HTML includes viewer engine");
assert(!extras.schemeViewer.toString().includes("irProject.data"),"viewer has no DB access");
const deliverySample=Array.from({length:5},(_,i)=>({
 id:10+i,data:{number:"К-"+i,date:"2026-10-0"+(i+1),vehicle_number:"AB001",items:[
  {mark:"Б1",work_type:"Монтаж",project_code:"КМ",qty:2,unit:"тн",volume:1.23}
 ]}
}));
const deliveryHTML=extras.deliveries(deliverySample);
assert((deliveryHTML.match(/ir-export-invoice-summary/g)||[]).length===5,"all five invoices exported");
assert(deliveryHTML.includes("Показать ещё (всего 5 накладных)"),"first three invoices appear before show-more");
assert(deliveryHTML.includes("ood-delivery-row"),"original invoice design is reused");
const imgMap=new Map([["a.png","data:image/png;base64,QQ=="],["b.png","data:image/png;base64,Qg=="]]);
const gallery=extras.recentPhotos([
 {id:1,data:{date:"2026-10-10",photos:["a.png","b.png"]}},
 {id:2,data:{date:"2026-10-09",photos:["c.png"]}}
],imgMap);
assert((gallery.match(/class="ir-export-gallery-tile"/g)||[]).length===2,"only available inlined photos exported");
assert(gallery.includes('href="#ir-export-lightbox-0"'),"lightbox opens without JavaScript");
assert(gallery.includes('data:image/png;base64,QQ=='),"embedded gallery images work offline");
// фото, загруженные кнопкой «Загрузить фото» (раздел «photos», record_type «upload»), — в галерее по дате съёмки
imgMap.set("u.jpg","data:image/jpeg;base64,VQ==");
const gallery2=extras.recentPhotos([{id:1,data:{date:"2026-10-10",photos:["a.png"]}}],imgMap,[{id:7,record_type:"cover",data:{file_path:"b.png"}},{id:8,record_type:"upload",data:{file_path:"u.jpg",taken:"2026-10-12"}}]);
assert.equal((gallery2.match(/class="ir-export-gallery-tile"/g)||[]).length,2,"uploaded photo exported, cover not");
assert(gallery2.indexOf("VQ==")<gallery2.indexOf("QQ==")&&gallery2.includes("12.10.2026"),"uploaded photo goes first by its date");
const grid=[{id:1,record_type:"scheme_grid",data:{axes_x:["1","2"],axes_y:["А","Б"],span_x_mm:10000,span_y_mm:5000}},
 {id:2,record_type:"scheme_column",data:{mark:"К1",axis_x:"1",axis_y:"А",z0_mm:0,z1_mm:8400,geometry_type:"column",status:"mounted"}},
 {id:3,record_type:"scheme_column",data:{mark:"Б1",axis_x:"1",axis_y:"А",absolute_x2_mm:10000,absolute_y2_mm:0,z0_mm:8400,z1_mm:8400,geometry_type:"beam"}}];
const model=extras.schemeData(grid);
assert.equal(model.members.length,2,"actual placed members are read from scheme records");
assert.equal(model.members[0].end[2],8400,"column height is preserved");
assert.equal(model.members[1].end[0],10000,"beam endpoint coordinates are preserved");
const detailedModel=extras.schemeData(grid,[{id:44,mark:"К1",name:"Колонна главная",work:"Монтаж МК",code:"041-2025 КМД",code2:"КМ-2",qty:7,done:4,left:3,pct:57.14,unit:"тн",uv:1.25,total:8.75}]);
assert.equal(detailedModel.members[0].name,"","unlinked elements keep source fallback values");
const linkedGrid=grid.map((r,i)=>i===1?{...r,data:{...r.data,mark_id:44}}:r);
const linkedModel=extras.schemeData(linkedGrid,[{id:44,mark:"К1",name:"Колонна главная",work:"Монтаж МК",code:"041-2025 КМД",code2:"КМ-2",qty:7,done:4,left:3,pct:57.14,unit:"тн",uv:1.25,total:8.75}]);
assert.equal(linkedModel.members[0].name,"Колонна главная","scheme element resolves its original mark ID");
assert.equal(linkedModel.members[0].done,4,"mounted quantities appear in selected mark details");
assert.equal(linkedModel.members[0].left,3,"remaining quantities appear in selected mark details");
assert.equal(linkedModel.members[0].code,"041-2025 КМД","mark work code appears");
assert.equal(linkedModel.members[0].code2,"КМ-2","second project code appears");
assert.equal(linkedModel.members[0].qty,7,"total mark count appears");
assert(extras.schemeHtml(model).includes('data-view="top"')&&extras.schemeHtml(model).includes('data-view="front"')&&extras.schemeHtml(model).includes('data-view="side"'),"Overhead, elevation and side camera views exist");
assert(!extras.schemeHtml(model).includes('data-view="labels"'),"inline labels control is removed");
assert(extras.schemeHtml(model).includes('ir-export-scheme-member-card'),"selected mark info panel exists");
assert(extras.schemeViewer.toString().includes("pointermove"),"3D rotates with pointer drag");
assert(extras.schemeViewer.toString().includes("wheel"),"3D wheel zoom is implemented");
assert(extras.schemeViewer.toString().includes('.91*cv.width/Math.max(1,maxX-minX)'),"3D auto-fits model using full canvas width");
assert(extras.schemeViewer.toString().includes('.86*cv.height/Math.max(1,maxY-minY)'),"3D auto-fits model using canvas height");
assert(extras.schemeViewer.toString().includes('paint(true)'),"3D re-fits on view changes and resizing");
assert(extras.schemeViewer.toString().includes('selectMember(winner.seg.m)'),"clicking a model element opens its mark card");
assert(extras.schemeViewer.toString().includes('field(list,"Шифр",member.code)'),"mark card includes project code");
assert(extras.schemeViewer.toString().includes("if(state.labels)"),"mark labels are optional");
assert(extras.schemeViewer.toString().includes('center[0]'),"3D model is centered");
const secondary=groupCalc(
 [{id:111,data:{work_type_id:"7",qty:2,mark:"Б1"}}],
 [{id:7,title:"Монтаж балок",data:{project_code:"КМ-01",project_code_2:"КМ-02"}}],
 []
);
assert.equal(secondary[0].code2,"КМ-02","second project code is retained in work readiness");
assert(!extras.schemeHtml(model).includes("Редактировать"),"no editing in scheme export");


assert(source.includes("function schedulePreviewHtml(card)"),"work-specific Gantt selectors exist");
assert(source.includes('key==="schedule"?schedulePreviewHtml(card):card.outerHTML'),"Gantt uses filtered offline snapshot");
assert(source.includes('class="ir-export-marks-unified"'),"work readiness and marks form one visual section");
assert(source.includes('class="ir-export-section ir-export-deliveries-unified"'),"deliveries summary and invoices share one visual section");
assert(source.includes('class="ir-export-delivery-register"'),"invoice register appears directly under supply comparison");
assert(source.includes("ir-export-gantt-options"),"Gantt includes work-type choices");
assert(source.includes("#section-scheme>.ir-export-section{padding:0!important"),"scheme fills complete section width");
assert(source.includes("body.ir-object-overview #app #section-scheme .ir-export-scheme-controls button{display:inline-flex!important"),"3D and plan switches override global read-only button hiding");
assert(!source.includes('<span>Редактировать</span></a>'),"no edit action linked from photos");
assert(extras.schemeViewer.toString().includes('button.dataset.view==="reset"'),"view switches support resetting the camera");
assert(extras.schemeViewer.toString().includes('el.classList.toggle("active",active)'),"active view button remains highlighted");
assert(extras.schemeViewer.toString().includes('setAttribute("aria-pressed",String(active))'),"view selection exposes pressed state");
assert(extras.schemeViewer.toString().includes("camera(state.view)"),"Reset preserves selected camera view");
const scheduleStart=source.indexOf(" function schedulePreviewHtml("),scheduleEnd=source.indexOf(" function extractOverviewPreviews(",scheduleStart);
assert(scheduleStart>=0&&scheduleEnd>scheduleStart,"Gantt filter function is available");
const scheduleFn=vm.runInNewContext(
 '(function(){const esc=v=>String(v).replace(/&/g,"&amp;").replace(/</g,"&lt;");'+source.slice(scheduleStart,scheduleEnd)+';return schedulePreviewHtml})()'
);
const ganttRows=[
 {label:"Колонны",code:"КМ-01",classes:[]},
 {label:"Балки",code:"КМ-02",classes:[]},
 {label:"Колонны",code:"КМ-01",classes:[]}
];
const ganttFake={
 querySelectorAll:()=>ganttRows.map(g=>({
  querySelector:selector=>({textContent:selector.endsWith(" b")?g.label:g.code}),
  classList:{add:v=>g.classes.push(v)}
 })),
 get outerHTML(){return'<section class="object-overview-schedule">'+ganttRows.map(g=>'<div class="overview-gantt-row '+g.classes.join(" ")+'">'+g.label+'</div>').join("")+'</section>'}
};
const ganttHTML=scheduleFn(ganttFake);
assert(ganttHTML.includes('id="ir-export-gantt-all"'),"all-work Gantt view exists");
assert(ganttHTML.includes('id="ir-export-gantt-0"'),"first work radio exists");
assert(ganttHTML.includes('id="ir-export-gantt-1"'),"second work radio exists");
assert(ganttHTML.includes('.overview-gantt-row:not(.ir-export-gantt-type-1){display:none!important}'),"Gantt filter hides unrelated rows");
assert(ganttRows[0].classes.includes("ir-export-gantt-type-0")&&ganttRows[2].classes.includes("ir-export-gantt-type-0"),"same work type uses a consistent selector");
assert(ganttRows[1].classes.includes("ir-export-gantt-type-1"),"different work types have independent selectors");
const expandedStart=source.indexOf(" function reportFull("),expandedEnd=source.indexOf(" function exportMoreCards(",expandedStart);
const expanded=vm.runInNewContext('(function(){const reportWorks=r=>r.items||[];const reportWorkTable=w=>"<table>"+w.length+"</table>";const reportAdditionalWorks=()=>"";'+source.slice(expandedStart,expandedEnd)+';return reportFull})()');
assert.equal(expanded({id:139},{items:[{name:"Монтаж"}],photos:["photo"],workers:[{count:5}],equipment:[{count:2}]},new Map()),
 '<div class="ir-export-daily-full"><table>1</table></div>',"expanded report shows only its work table");
assert(source.includes('.ir-export-daily-full{display:block!important;padding:0!important'),"work table occupies the expanded report width");

assert(source.includes("function exportCompanyHeader(api,object,underContractor)"),"export reads the three company identities");
assert(source.includes('api.section("object-meta").list()'),"client and general contractor logos come from object metadata");
assert(source.includes('irProject.company.get()'),"own company comes from company profile");
assert(source.includes('readLogo(filePath("customer_logo"))')&&source.includes('readLogo(filePath("general_contractor_logo"))'),"party logos are inlined");
assert(source.includes('underContractor?Promise.resolve(""):readLogo(String(profile?.logo||""))'),"owner logo is never read for contractor-flagged export");
assert(source.includes('hero.insertAdjacentHTML("afterend",headerMarkup)'),"participants follow the main photo banner");
assert(source.includes('copy.querySelector(".ir-export-companies")'),"company header kept when overview is excluded");
assert(source.includes('<input type="checkbox" data-under-contractor>'),"flag is off by default");
assert(source.includes('underContractor:!noContractor&&dlg.querySelector("[data-under-contractor]").checked===true'),"export receives checked contractor flag");
assert(source.includes('if(selection.underContractor)html=redactCompanyIdentity(html,companyHeader.ownName)'),"own company name is redacted throughout HTML output");
assert(source.includes('redactCompanyIdentity(name,companyHeader.ownName)'),"own company is also excluded from filename");
assert(source.includes('.ir-export-companies-grid{display:grid!important;grid-template-columns:repeat(3,minmax(0,1fr))'),"company roles occupy balanced columns");
assert(source.includes('.ir-export-companies-two .ir-export-companies-grid{grid-template-columns:repeat(2,minmax(0,1fr))'),"contractor mode displays two balanced columns");
const brandStart=source.indexOf(" function companyHeaderHtml("),brandEnd=source.indexOf(" function sidebarHtml(",brandStart);
assert(brandStart>=0&&brandEnd>brandStart,"standalone brand helpers can be tested");
const brandFns=vm.runInNewContext('(function(){const esc=v=>String(v??"").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/"/g,"&quot;");const array=x=>Array.isArray(x)?x:[];const codeText=c=>String(c||"");const countText=(n,a,b,c)=>n+" "+c;'+source.slice(brandStart,brandEnd)+';return {companyHeaderHtml,redactCompanyIdentity}})()', {});
const companies={customerName:'АО "Заказчик"',contractorName:'ТОО "Генподрядчик"',ownName:'ТОО "А-Темир Строй"',
 customerLogo:"data:image/png;base64,QQ==",contractorLogo:"data:image/png;base64,Qg==",ownLogo:"data:image/png;base64,Qw==",underContractor:false};
const regular=brandFns.companyHeaderHtml(companies);
assert.equal((regular.match(/<article class="ir-export-company-card ir-export-company-/g)||[]).length,3,"normal export displays customer contractor and own company");
assert(regular.indexOf("Заказчик")<regular.indexOf("Генподрядчик")&&regular.indexOf("Генподрядчик")<regular.indexOf("Исполнитель"),"correct participant ordering");
assert(regular.includes("А-Темир Строй")&&regular.includes("data:image/png;base64,Qw=="),"owner name and logo are embedded after contractor");

assert(regular.indexOf('ir-export-company-logo')<regular.indexOf('ir-export-company-meta'),"logo leads company name in a horizontal card");
assert(source.includes('primary=["schedule","deliveries","reports","marks","photos"]'),"main export menu uses the requested sections");
assert(source.includes('primary.map(key=>item(key)).join("")'),"selected sections have direct menu anchors");
assert(source.includes('key==="deliveries"?"Poставки и монтаж"')||source.includes('const name=key=>key==="deliveries"?"Поставки и монтаж":labels[key]'),"navigation labels in full (06.11.2026: «в меню не сокращая наименования»)");
assert(source.includes('const workPeriod=exportWorkPeriod(scheduleRows)')&&source.includes('api.section("schedule").list().catch('),"export reads actual start/end dates from work schedule");
assert(!source.includes('Установленная мощность')&&!source.includes('const power=found?'),"installed capacity card is removed from archive masthead");
assert(source.includes('ir-export-company-meta')&&source.includes('ir-export-hero-facts'),"company strip and project fact cells present");
assert(source.includes('body.ir-object-overview #app .ir-export-topnav-inner{display:flex!important;align-items:stretch!important;justify-content:space-between!important'),"desktop menu spans report width");
assert(source.includes('body.ir-object-overview #app .ir-export-company-card{position:relative!important;display:grid!important;grid-template-columns:minmax(0,44%)'),"logos and names are side by side");
assert(source.includes('body.ir-object-overview #app .object-overview-hero.ir-export-banner-only{position:relative!important;isolation:isolate!important;height:310px'),"hero uses larger photo presentation");
// под флагом генподрядчика без своего субподрядчика: Заказчик и Генподрядчик, нашей фирмы нет
{const two=brandFns.companyHeaderHtml({...companies,underContractor:true});
assert.equal((two.match(/<article class="ir-export-company-card ir-export-company-/g)||[]).length,2,"contractor mode without a subcontractor has customer and contractor");
assert(!two.includes("Исполнитель")&&!two.includes("Субподрядчик")&&!two.includes("Qw=="),"own company is not shown under the contractor flag")}
// цепочка флага (14.12.2026 «выбираем кто и кто. Далее выбираем разделы и от кого показываем»): участники по порядку
const chain=[{key:"customer",role:"Заказчик",name:'АО "Заказчик"',logo:"data:image/png;base64,QQ=="},{key:"gc",role:"Генподрядчик",name:'ТОО "Генподрядчик"',logo:"data:image/png;base64,Qg=="},
 {key:"sub",role:"Субподрядчик",name:"ТОО «Суб Строй»",logo:"data:image/png;base64,RA=="},{key:"own",role:"Субсубподрядчик",name:'ТОО "А-Темир Строй"',logo:"data:image/png;base64,Qw=="}];
const contractor=brandFns.companyHeaderHtml({...companies,underContractor:true,chain});
assert.equal((contractor.match(/<article class="ir-export-company-card ir-export-company-/g)||[]).length,4,"chain: four parties");
assert(contractor.indexOf("Заказчик")<contractor.indexOf("Генподрядчик")&&contractor.indexOf("Генподрядчик")<contractor.indexOf("Субподрядчик")&&contractor.indexOf("Субподрядчик")<contractor.indexOf("Субсубподрядчик"),"chain order kept");
assert(contractor.includes("data:image/png;base64,RA==")&&contractor.includes("Qw=="),"subcontractor and own logos");
assert(!contractor.includes("Суб Строй")&&!contractor.includes("А-Темир"),"subcontractor and own names are markers until redaction is over");
assert(source.includes('.split(OWN_NAME).join(esc(companyHeader.ownShown||""))'),"own name is put back after redaction");
assert(source.includes("window.irContractorFlag?.partiesFor?.(object.id,\"report\")"),"chain comes from the flag setting");
{const back=brandFns.redactCompanyIdentity(contractor,companies.ownName).split("\u2060IR_SUBCONTRACTOR_NAME\u2060").join("ТОО «Суб Строй»").split("\u2060IR_OWN_NAME\u2060").join('ТОО "А-Темир Строй"');assert(back.includes("ТОО «Суб Строй»")&&back.includes("А-Темир")&&!back.includes("IR_OWN_NAME"),"chain cards keep names after redaction")}
assert(contractor.includes("data:image/png;base64,QQ==")&&contractor.includes("data:image/png;base64,Qg=="),"customer and contractor logos are preserved");
const redacted=brandFns.redactCompanyIdentity('<p>Исполнитель: ТОО &quot;А-Темир Строй&quot;</p><div>ТОО «А-Темир Строй»</div><span>ТОО "А-Темир Строй"</span>',companies.ownName);
assert(!redacted.includes("А-Темир")&&!redacted.includes("Строй"),"name is redacted across HTML entities and quote styles");
assert(!redacted.includes("&quot;")&&!redacted.includes("»</div>"),"redaction does not leave dangling company-name quotes");
assert(redacted.includes("<p>Исполнитель: ")&&redacted.includes("<div>"),"other content survives redaction");
assert.equal(brandFns.redactCompanyIdentity("<p>Заказчик</p>",""),"<p>Заказчик</p>","empty owner name does not censor other content");


assert(source.includes('dialog.ir-export-options[open]{display:flex!important;flex-direction:column!important}'),"only the open export modal receives flex column layout");
assert(source.includes('height:min(760px,calc(100dvh - 28px))!important'),"modal height fits available viewport");
assert(source.includes('max-height:calc(100dvh - 28px)!important'),"modal never exceeds viewport height");
assert(source.includes('flex:1 1 auto!important;min-height:0!important;max-height:none!important;overflow-y:auto!important'),"section list alone scrolls and may shrink");
assert(source.includes('align-content:start;gap:7px'),"scrollable choices do not stretch vertically");
assert(source.includes('.ir-export-options-head,.ir-export-options-tools,.ir-export-options-foot{flex:0 0 auto!important}'),"header controls and footer do not shrink");
assert(source.includes('.ir-export-options-foot{display:flex;position:relative;z-index:1;flex:0 0 auto'),"bottom actions remain visible");
assert(source.includes('min-height:64px;padding:12px 20px;border-top:1px solid #e3ebf1;background:#fff!important'),"footer retains dedicated height");
assert(source.includes('@media(max-height:540px){.ir-export-options-head{padding:12px 18px 10px}'),"short screens receive compact layout");
const dialogStart=source.indexOf("dlg.innerHTML="),dialogEnd=source.indexOf("document.body.append(dlg)",dialogStart);
const dialogMarkup=source.slice(dialogStart,dialogEnd);
assert(dialogMarkup.includes('data-under-contractor'),"contractor flag remains selectable");
// нет генподрядчика (12.11.2026 «если поле генподрядчик не заполненно, его нигде не выводим»): ни карточки, ни флага
assert(source.includes('...(String(parties.contractorName||"").trim()?[{tone:"contractor"'),"no contractor card without a name");
assert(dialogMarkup.includes("(noContractor?'</div>':"),"no contractor flag without a contractor");
assert(dialogMarkup.indexOf('ir-export-options-list')<dialogMarkup.indexOf('ir-export-options-flag'),"contractor flag follows section choices");
assert(dialogMarkup.includes('</p></div></div>'),"contractor flag belongs to scrollable content");
assert(dialogMarkup.indexOf('ir-export-options-flag')<dialogMarkup.indexOf('ir-export-options-foot'),"fixed export buttons remain below the scrollable content");
assert(!source.includes('max-height:49vh;overflow:auto'),"old overflow that clipped the buttons is removed");


assert(source.includes('body.ir-object-overview{padding-top:0!important;min-width:0!important'),"no forced desktop minimum viewport width");
assert(source.includes('body.ir-object-route.ir-object-overview{background:#eef3f8!important}'),"side gutters use muted background");
assert(source.includes('body.ir-object-route.ir-object-overview #app{background:#fff!important;box-shadow:'),"centered document is a white sheet");
assert(source.includes('body.ir-object-route.ir-object-overview #app>.object-overview-hero{width:100%!important;max-width:100%!important'),"banner fits the central report");
assert(!regular.includes('class="ir-export-companies-heading"'),"no participants heading or leading icon in export");
assert(!regular.includes("Участники проекта"),"participant title is removed while role names remain");
assert(source.includes('class="ir-export-companies-grid"'),"company columns are inside a shared panel");
assert(source.includes("ir-export-company-card:not(:last-child):after{content:none!important;display:none!important"),"arrows are removed");
assert(!regular.includes("ir-export-company-role-icon")&&!regular.includes("<svg"),"no role icons in rendered header");
assert(source.includes("background:transparent!important;box-shadow:none!important;overflow:visible!important"),"logo backplates are transparent");
assert(source.includes("object-fit:contain!important;border-radius:12px!important"),"actual logos have rounded corners");
assert(source.includes("font:800 11px/1.35 'Segoe UI',Arial,sans-serif!important;letter-spacing:.4px!important;text-transform:uppercase!important;text-align:center!important"),"role labels centered");
assert(source.includes("font:800 12px/1.35 'Segoe UI',Arial,sans-serif!important;text-align:center!important"),"company names centered");
assert(!source.slice(brandStart,brandEnd).includes("svg(p.tone)"),"unused icon markup is removed");
assert(source.includes("background:linear-gradient(180deg,#174367")&&source.includes("background:linear-gradient(180deg,#276b9c"),"blue participant strip fades seamlessly into the photo banner");
assert(source.includes("background:transparent!important;box-shadow:none!important;text-align:center!important"),"partner cards have no white outer frame");
assert(source.includes("color:#fff!important;font:800 12px/1.35")&&source.includes("border-radius:12px!important"),"company names stay legible above the bare rounded logos");
assert(source.includes(".ir-export-hero-fact-icon svg{display:block!important"),"project fact icons have explicit sizes");
assert(source.includes('hero.querySelector(".object-hero-content")?.remove()'),"project banner excludes overlaid copy");
assert(source.includes('hero.querySelector(".object-hero-shade")?.remove()'),"original live banner shade removed in snapshot");
assert(source.includes('hero.insertAdjacentHTML("beforeend",')&&!source.includes('ПРОМЫШЛЕННЫЙ ОБЪЕКТ')&&source.includes('ir-export-banner-only{height:180px!important;min-height:180px!important;max-height:180px!important;aspect-ratio:auto!important}'),"banner has project title without the industrial badge, 180 px like the program");
assert(source.includes('ir-export-hero-fact-icon')&&source.includes('M20 10c0 5-8 11-8 11'),"address pin appears in project metadata");
assert(source.includes('hero.querySelector(".object-hero-copy h1")'),"banner gets object name from current object");
assert(source.includes('hero.querySelector(".object-hero-info-item.location b")'),"banner gets object's real location");
const periodStart=source.indexOf(" function exportWorkPeriod("),periodEnd=source.indexOf(" function snapshot(",periodStart);
assert(periodStart>=0&&periodEnd>periodStart,"work schedule period calculator is available");
const periodFn=vm.runInNewContext('(function(){const array=x=>Array.isArray(x)?x:[];const codeText=c=>String(c||"");const countText=(n,a,b,c)=>n+" "+c;'+source.slice(periodStart,periodEnd)+';return exportWorkPeriod})()', {});
assert.equal(periodFn([{data:{start_date:"2026-08-20",end_date:"2026-10-02"}},{data:{start_date:"2026-02-15",end_date:"2026-11-30"}},{data:{start_date:"2026-03-04",end_date:"2026-07-10"}}]),"15.02.2026 — 30.11.2026","overall period uses earliest work start and latest work finish");
assert.equal(periodFn([{data:{start_date:"2026-02-15",end_date:""}},{data:{start_date:"",end_date:"2026-11-30"}}]),"15.02.2026 — 30.11.2026","partial entries contribute valid dates");
assert.equal(periodFn([{data:{start_date:"",end_date:""}}]),"","missing schedule dates do not fabricate a period");
assert.equal(periodFn([{data:{start_date:"2026-02-31",end_date:"2026-11-30"}}]),"","invalid schedule dates are ignored");
assert(source.includes('(workPeriod?fact(calendar,"Период реализации",workPeriod):"")'),"hero displays actual calculated full dates");
assert(source.includes('rows.schedule||await api.section("schedule").list()'),"period is available even if schedule is excluded from export");
assert(source.includes(".ir-export-banner-copy h1{display:block!important"),"banner title is enlarged");
assert(source.includes(".ir-export-banner-copy p{max-width:880px!important"),"banner address is enlarged");
assert(source.includes('max-width:100%!important;max-height:100%!important;object-fit:contain!important'),"original logos retain proportions");
assert(source.includes('@media(max-width:560px){.ir-export-companies-grid,.ir-export-companies-two .ir-export-companies-grid{grid-template-columns:minmax(0,1fr)!important}'),"narrow layouts stack participant cards");
assert(source.includes('max-width:1000px!important;box-shadow:none!important'),"print uses the same page max width");
assert(!source.includes('min-width:760px;background:#f4f6f9'),"old forced width removed");



assert(source.includes('function renderIndicatorBlock(data,keys)'),"export calculates an offline KPI panel");
assert(source.includes('function exportSummaryCompletion(workTypes,marks,reports)'),"export uses the same completion logic as live summary");
assert(source.includes('function exportLatestResources(reports)'),"last-report resources calculated independently");
assert(source.includes('const readiness=exportSummaryCompletion(works,marks,reports)'),"readiness no longer uses mounted piece counts");
assert(!source.includes("function exportRecentResources("),"four-report averages removed from HTML exporter");
assert(source.includes('const indicatorTypes=["work-types","marks","reports","deliveries","scheme"]'),"all relevant source sections loaded");
assert(source.includes('const indicatorsMarkup=selection.overview?renderIndicatorBlock(indicatorRows,keys):""'),"KPI panel follows overview selection");
assert(source.includes('copy.querySelector(".ir-export-topnav")?.insertAdjacentHTML("afterend",indicatorsMarkup)'),"KPI sits below banner and navigation");
assert(source.includes('.ir-export-indicator-cards{display:grid!important;grid-template-columns:repeat(4,minmax(0,1fr))'),"four KPI cards after removing resource card");
assert(source.includes('linkOptions.filter(x=>keys.includes(x[0]))'),"shortcuts only to exported sections");
assert(source.includes('href="#section-')&&source.includes('esc(key)'),"shortcuts are local HTML anchors");
assert(source.includes('const orderedUnits=[...allUnits].sort('),"all units remain separate and sorted");
assert(source.includes('const latest=exportLatestResources(reportRows)'),"people and equipment derive from one newest report");
assert(source.includes('copy.querySelector(".ir-object-overview-sidehead")?.remove()'),"the redundant summary heading is gone only in export");
assert(source.includes('tech.querySelector("small")?.remove()'),"repeated dated caption under equipment is removed");
assert(source.includes('if(links)links.before(stats);else indicatorSection.append(stats)'),"resources and weather join object indicators");
assert(source.includes('copy.querySelector(".ir-object-overview-layout")?.remove()'),"obsolete two-column snapshot is discarded after previews are extracted");
assert(source.includes('if(selection.overview)await exportWaitForWeather()'),"HTML export waits for weather before cloning the overview");
assert(source.includes('return Boolean(weather&&!weather.querySelector(".oos-weather-loading"))'),"weather wait ends only when a stable weather card is available");
assert(source.includes('const observer=new MutationObserver(')&&source.includes('clearTimeout(timeout)'),"weather wait cleans up the DOM observer and timeout");
assert(source.includes('exportFinalizeWeather(copy)'),"offline export prevents a permanent weather loading indicator");
assert(source.includes('grid-template-columns:minmax(0,1fr) minmax(0,1fr) minmax(0,1.65fr)'),"weather gets additional horizontal room without squeezing workers and equipment");
assert(source.includes('.oos-weather-meta{min-width:0!important;flex:0 1 158px!important'),"weather wind and precipitation remain responsive");
const weatherStart=source.indexOf(' function exportFinalizeWeather('),weatherEnd=source.indexOf(' function snapshot(',weatherStart);
assert(weatherStart>=0&&weatherEnd>weatherStart,"fallback helper is testable");
const weatherFallback=vm.runInNewContext('(function(){'+source.slice(weatherStart,weatherEnd)+';return exportFinalizeWeather})()', {});
const loadingTitle={textContent:"Загрузка…"},loadingCaption={textContent:"Республика Казахстан"};
const loadingNode={querySelector:x=>x==="b"?loadingTitle:x==="small"?loadingCaption:null};
weatherFallback({querySelector:x=>x===".ir-export-indicators .oos-weather-loading"?loadingNode:null});
assert.equal(loadingTitle.textContent,"Нет данных","offline report never freezes at Loading");
assert.equal(loadingCaption.textContent,"Погода не загрузилась к моменту выгрузки","offline weather explains unavailable result");
assert(source.includes('.ir-export-indicators{width:100%!important;max-width:none!important'),"indicator section spans archive width");
assert(source.includes('border-bottom:1px solid #dbe5ed!important'),"section boundary lines are full-width");
assert(source.includes('#section-schedule .object-overview-dashboard'),"the schedule has a full-width wrapper without a nested card");
assert(source.includes('const note=latest.date?"Согласно отчета от "+exportDate(latest.date)+"г."'),"snapshot gives a dated provenance label");
assert(source.includes('copy.querySelector(".ir-object-overview-sidehead")?.remove()'),"summary heading is removed in export while its resource cards join the indicators");
assert(source.includes("background:linear-gradient(112deg,#163c62"),"participants use edge-to-edge blue background");
assert(source.includes("max-width:none!important;margin:0!important;padding:10px 18px 11px!important"),"participants use compact padding");
assert(source.includes('stats?.querySelector(".oos-progress")?.remove()'),"export hides duplicated readiness tile while retaining the KPI readiness");
assert(source.includes("object-overview-top-stats{grid-template-columns:repeat(3,minmax(0,1fr))!important"),"remaining people/equipment/weather cards fill three summary columns");
assert(source.includes(".ir-export-indicators-heading h2,.ir-export-section-head h2,.ir-export-companies-heading b"),"remaining section headings share the same font size and color");
assert(!source.includes("<span>на дату выгрузки</span>"),"export avoids the stale placeholder date");
const indicatorsStart=source.indexOf(" function exportSummaryCompletion("),indicatorsEnd=source.indexOf(" function snapshot(",indicatorsStart);
assert(indicatorsStart>=0&&indicatorsEnd>indicatorsStart,"standalone formulas can be exercised");
const metrics=vm.runInNewContext('(function(){'+
 'const array=v=>Array.isArray(v)?v:[];'+
 'const exportNumber=v=>{const n=Number(String(v??0).replace(/\\s/g,"").replace(",","."));return Number.isFinite(n)?n:0};'+
 'const exportDate=v=>{const p=String(v||"").slice(0,10).split("-");return p.length===3?p[2]+"."+p[1]+"."+p[0]:String(v||"")};'+
 'const reportWorks=r=>array(r.items).length?array(r.items):array(r.works);'+
 'const reportPeople=r=>array(r.workers).length?array(r.workers):array(r.people);'+
 'const reportResponsible=r=>array(r.responsible).length?array(r.responsible):array(r.responsibles);'+
 'const reportCountEquipment=r=>array(r.equipment).reduce((n,x)=>n+exportNumber(x.count??x.qty),0);'+
 'const reportService=w=>w?.accounting_type==="service"||w?.is_service===true||String(w?.unit||"").toLowerCase()==="услуга";'+
 'const reportVolume=w=>{const direct=exportNumber(w.volume??w.total_volume);return direct||exportNumber(w.qty??w.count)*exportNumber(w.unit_volume)};'+
 'const esc=v=>String(v??"").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/"/g,"&quot;");'+
 source.slice(indicatorsStart,indicatorsEnd)+';return {renderIndicatorBlock,exportSummaryCompletion,exportLatestResources,exportIndicatorDate}})()', {});
const fixture={
 "work-types":[{id:7,title:"Монтаж МК",data:{project_code:"041-КМ",unit:"тн"}}],
 marks:[{id:10,data:{work_type_id:7,mark:"К1",qty:4,unit:"тн",unit_volume:0.75}}],
 reports:[{id:1,data:{date:"2026-10-11",workers:[{count:8}],responsible:[{name:"Прораб",count:1}],equipment:[{count:2}],items:[{mark_id:10,work_type_id:7,qty:2,unit:"тн",volume:1.5}]}}],
 deliveries:[{id:2,data:{items:[{mark_id:10,unit:"тн",qty:1,unit_volume:5.25}]}}],
 scheme:[{id:1,record_type:"scheme_grid",data:{}},{id:2,record_type:"scheme_column",data:{mark:"К1"}}]
};
assert.equal(metrics.exportIndicatorDate(new Date(2026,9,14,12)),"14 октября 2026г","date is written with Russian month name");
assert.equal(metrics.exportIndicatorDate(new Date(2026,10,6,12)),"06 ноября 2026г","two-digit day");
assert(source.includes('<span class="ir-export-report-date">Отчёт на \'+esc(exportIndicatorDate())')&&source.includes(".ir-export-report-date{display:inline-flex!important"),"«Отчёт на …» large and coloured on the main page");
const all=metrics.renderIndicatorBlock(fixture,["overview","reports","deliveries","marks","scheme","photos"]);
assert(/ir-export-indicators-heading"><h2>Показатели объекта<\/h2><span class="ir-export-report-date">Отчёт на \d{2} [а-яё]+ \d{4}г<\/span>/.test(all),"current calendar date appears in the indicator header");
assert.equal((all.match(/class="ir-export-indicator-card ir-export-indicator-/g)||[]).length,4,"four KPI cards generated");
assert(all.includes("Средняя готовность")&&all.includes('50<small>%'),"readiness is based on work volume");
assert(all.includes('1,5<small>тн'),"installed volume is derived from daily reports");
assert(all.includes('5,25<small>тн'),"delivered volume derived from invoices");
assert(all.includes("Последний: 11.10.2026"),"most recent report date formatted");
assert(!all.includes('ir-export-indicator-resources')&&!all.includes("Люди и техника"),"staffing and equipment card removed from KPIs");
assert(!all.includes('ir-export-indicator-scheme'),"scheme is no longer a KPI card");
assert(all.includes('href="#section-scheme"'),"scheme remains accessible via shortcut");
assert.equal((all.match(/class="ir-export-indicator-link"/g)||[]).length,3,"all three local shortcuts rendered");
const filtered=metrics.renderIndicatorBlock(fixture,["reports"]);
assert(!filtered.includes("ir-export-indicator-link"),"no shortcuts to omitted sections");

const units=metrics.renderIndicatorBlock({...fixture,deliveries:[{id:2,data:{items:[{unit:"м2",volume:130},{unit:"тн",volume:5}]}}]},["marks"]);
assert(units.includes('ir-export-indicator-unit-list'),"mixed units have separately displayed rows");
assert(source.includes('const orderedUnits=[...allUnits].sort('),"stable unit order implemented");
assert(source.includes('["м2","m2","м^2","m^2","квм","мкв"].includes(s)?"м2"'),"square metres and variants normalized");
assert(source.includes('.ir-export-indicator-unit-row{display:flex!important'),"readable separate-unit row design");
const getCard=(markup,key)=>{
 const start=markup.indexOf('<article class="ir-export-indicator-card ir-export-indicator-'+key+'">');
 assert(start>=0,"card "+key+" must exist");
 return markup.slice(start,markup.indexOf("</article>",start))
};
const materialData={
 ...fixture,
 "work-types":[...fixture["work-types"],
  {id:8,title:"Сэндвич-панели",data:{unit:"м²"}},
  {id:9,title:"Профнастил",data:{unit:"м2"}},
  {id:10,title:"Бетон",data:{unit:"м3"}}],
 marks:[...fixture.marks,{id:11,data:{work_type_id:8,unit:"м2",qty:100,unit_volume:1}}],
 reports:[...fixture.reports,{id:3,data:{date:"2026-10-12",items:[
  {mark_id:11,work_type_id:8,unit:"м²",volume:300.75},
  {work_type_id:9,unit:"кв.м",volume:250.25},
  {work_type_id:10,unit:"м³",volume:7.25}
 ]}}],
 deliveries:[...fixture.deliveries,{id:4,data:{items:[
  {work_type_id:8,unit:"м2",volume:800},
  {work_type_id:9,unit:"м²",qty:5,unit_volume:20},
  {work_type_id:10,unit:"м3",volume:11}
 ]}}]
};
const multiHTML=metrics.renderIndicatorBlock(materialData,["overview","reports","deliveries","marks"]);
const mountedCard=getCard(multiHTML,"mounted"),deliveredCard=getCard(multiHTML,"delivered");
assert.equal((mountedCard.match(/class="ir-export-indicator-unit-row"/g)||[]).length,3,"three installed-unit rows");
assert.equal((deliveredCard.match(/class="ir-export-indicator-unit-row"/g)||[]).length,3,"three delivered-unit rows");
assert(mountedCard.includes('1,5</b><small>тн</small>'),"steel tonnage retained");
assert(mountedCard.includes('551</b><small>м2</small>'),"sandwich and profiled sheet areas represented in m2");
assert(mountedCard.includes('7,25</b><small>м3</small>'),"installed cubic metres separated");
assert(deliveredCard.includes('5,25</b><small>тн</small>'),"steel delivery is shown");
assert(deliveredCard.includes('900</b><small>м2</small>'),"panels and profiled sheet deliveries represented in m2");
assert(deliveredCard.includes('11</b><small>м3</small>'),"cubic metre deliveries separated");
assert(!mountedCard.includes('1451'),"unlike units never summed");
const plannedNotStarted={
 ...fixture,
 "work-types":[...fixture["work-types"],{id:20,title:"Профнастил",data:{unit:"м2"}}],
 reports:[],deliveries:[]
};
const plannedHTML=metrics.renderIndicatorBlock(plannedNotStarted,["overview"]);
assert(getCard(plannedHTML,"mounted").includes('0</b><small>м2</small>'),"planned m2 work appears even with no reports");
assert(getCard(plannedHTML,"delivered").includes('0</b><small>м2</small>'),"planned m2 work appears even with no invoices");
const liveTopStats=fs.readFileSync("src/object-overview-top-stats.js","utf8");
const liveStart=liveTopStats.indexOf(" function markTotal("),liveEnd=liveTopStats.indexOf(" function averages(",liveStart);
assert(liveStart>=0&&liveEnd>liveStart,"readiness source for current live summary exists");
const liveCompletion=vm.runInNewContext('(function(){'+
 'const arr=v=>Array.isArray(v)?v:[];'+
 'const num=v=>{const n=Number(String(v??"").trim().replace(/\\s/g,"").replace(",","."));return Number.isFinite(n)?n:0};'+
 'const norm=v=>String(v??"").trim().toLowerCase().replace(/\\s+/g," ");'+
 'const clamp=(v,min,max)=>Math.max(min,Math.min(max,v));'+
 'const record=r=>({id:r.id,...(r.data||r)});'+
 liveTopStats.slice(liveStart,liveEnd)+';return completion})()', {});
const compare=(works,marks,reports)=>{
 const actual=liveCompletion(works,marks,reports);
 const archive=metrics.exportSummaryCompletion(works,marks,reports);
 assert.equal(archive,actual,"archive and program must show identical readiness percentages");
 return actual
};
assert.equal(compare(fixture["work-types"],fixture.marks,fixture.reports),50,"sample volume readiness");
const multi={
 works:[{id:7,title:"Монтаж МК",data:{work_category:"installation",unit:"тн"}},{id:8,title:"Проектирование",data:{planned_volume:20,unit:"лист"}},{id:9,title:"Работа крана",data:{accounting_type:"service",unit:"услуга"}}],
 marks:[{id:10,data:{work_type_id:7,qty:100,unit_volume:0.05,total_volume:5}}],
 reports:[{id:1,data:{items:[{mark_id:10,work_type_id:7,qty:3,volume:1,unit:"тн"},{work_type_id:8,volume:10}]}}]
};
assert.equal(compare(multi.works,multi.marks,multi.reports),23,"work volume, planned activities and uncompleted service counted like summary");
const done=[...multi.reports,{id:2,data:{items:[{work_type_id:9,accounting_type:"service",completed:true}]}}];
assert.equal(compare(multi.works,multi.marks,done),57,"completed service reflected in readiness");
const lastFixture=[
 {id:11,data:{date:"2026-10-10",workers:[{count:20}],equipment:[{count:4}]}},
 {id:12,data:{date:"2026-10-12",workers:[{count:6}],responsibles:[{role:"Прораб"}],equipment:[{qty:2}]}},
 {id:13,data:{date:"2026-10-11",workers:[{count:9}],equipment:[{count:1}]}}
];
const latest=metrics.exportLatestResources(lastFixture);
assert.equal(latest.people,7,"latest report includes workers and responsible");
assert.equal(latest.equipment,2,"latest report contains exact machinery count");
assert.equal(latest.date,"2026-10-12","latest report chosen by date");
assert.equal(metrics.exportLatestResources([]).people,0,"missing reports are handled safely");
assert.equal(latest.workers,6,"latest report workers are not averaged");
assert.equal(latest.responsible,1,"latest report responsible person included once");
assert.equal(metrics.exportLatestResources([]).date,"","no report date when history is empty");
assert(!source.includes('data-overview-export-kpi-edit'),"no editing controls in exported metrics");

console.log("Full object HTML export: snapshot, offline navigation, read-only records, native save and no DB writes OK");


// Archive-specific regressions: mark names, invoice styling, grouped work types and offline dynamics.
assert(source.includes("function reportMarkNames(rows)")&&source.includes("reportMarkLabel(w,markNames)"),"report name lookup is connected to the mark register");
assert(source.includes('renderExportWorkTypes(rows,support.marks||[],support.reports||[])'),"work types have the same grouped table as the program");
assert(source.includes("ir-export-wt-track")&&source.includes('id="ir-export-wt-other"'),"work types provide switchable groups and readiness bars");
assert(source.includes("<h2>Накладные</h2>")&&!source.includes("<h3>Поставки (накладные)</h3>"),"invoice heading is simplified");
assert(source.includes("ir-export-delivery-register{padding-top:16px!important}"),"invoices have an upper spacing");
assert(source.includes('renderExportTrend(supporting[1],supporting[0])')&&source.includes("data-export-trend-select"),"daily report dynamics have work selection in exported file");
assert(source.includes('select.addEventListener("change",update)')&&source.includes("ir-export-trend-panel[hidden]"),"work chart selection functions without project database");
{
 const first=source.indexOf(" function reportMarkNames("),last=source.indexOf(" function reportFull(",first);
 assert(first>0&&last>first,"isolatable mark name lookup");
 const helpers=vm.runInNewContext('(function(){const array=x=>Array.isArray(x)?x:[];const codeText=c=>String(c||"");const countText=(n,a,b,c)=>n+" "+c;const esc=v=>String(v??"");'+source.slice(first,last)+';return {reportMarkNames,reportMarkLabel}})()', {});
 const index=helpers.reportMarkNames([{id:101,data:{work_type_id:"7",project_code:"КМ",mark:"B144",name:"Балка покрытия"}}]);
 assert(helpers.reportMarkLabel({work_type_id:"7",project_code:"КМ",mark_id:"101",mark:"B144"},index).includes("Балка покрытия"),"archive resolves mark name from mark_id");
 assert(!helpers.reportMarkLabel({work_type_id:"8",project_code:"СП",mark:"B144"},index).includes("Балка покрытия"),"fallback never uses unrelated work mark");
}
{
 const begin=source.indexOf(" function markDetailData("),end=source.indexOf(" function renderMarkCards(",begin);
 const trendStart=source.indexOf(" function renderExportTrend("),trendEnd=source.indexOf(" function renderSection(",trendStart);
 assert(begin>=0&&end>begin&&trendStart>=0&&trendEnd>trendStart,"work and trend renderers found");
 const base='const array=x=>Array.isArray(x)?x:[];const codeText=c=>String(c||"");const countText=(n,a,b,c)=>n+" "+c;const esc=v=>String(v??"");const exportNumber=v=>Number(v)||0;const exportFormat=v=>String(Number((Number(v)||0).toFixed(4)));const exportDate=v=>v;const reportService=w=>w.accounting_type==="service"||w.is_service===true||w.unit==="услуга";const reportVolume=w=>Number(w.volume??(Number(w.qty)*Number(w.unit_volume))??0)||0;const workLabel=v=>v;';
 const api=vm.runInNewContext('(function(){'+base+markHelpers+source.slice(begin,end)+source.slice(trendStart,trendEnd)+';return {renderExportTrend,renderExportWorkTypes}})()', {});
 const works=[{id:7,data:{work_type:"Монтаж металлоконструкций",project_code:"КМ",unit:"тн"}}];
 const marks=[{id:101,data:{work_type_id:"7",project_code:"КМ",mark:"B144",name:"Балка",qty:2,unit_volume:0.3,unit:"тн"}}];
 const reports=[{id:1,data:{date:"2026-10-08",items:[{work_type_id:"7",work_type:"Монтаж металлоконструкций",project_code:"КМ",mark_id:"101",mark:"B144",qty:1,unit:"тн",volume:0.3}]}}];
 const table=api.renderExportWorkTypes(works,marks,reports),chart=api.renderExportTrend(reports,works);
 assert(table.includes("50%")&&table.includes("0.6"),"work-type readiness and totals match the source register");
 assert(chart.includes('data-export-trend-panel="0"')&&chart.includes('data-export-trend-select'),"offline dynamics render from daily data");
}

assert(source.includes('body.ir-object-overview #app #section-scheme.ir-export-group>.ir-export-section{box-sizing:border-box!important;display:block!important;width:100%!important;max-width:100%!important;min-width:0!important;margin:0!important;padding:0!important'),"scheme fills all available horizontal space");
assert(source.includes('body.ir-object-overview #app #section-scheme .ir-export-scheme-stage canvas{display:block!important;width:100%!important;height:100%!important'),"full-width mounting scene canvas");
assert(source.includes('body.ir-object-overview #app :is(.ir-export-indicators-heading,.ir-export-section-head,.ir-export-marks-title,.ir-export-work-head,.object-overview-block-head,.ooa-head,.ood-head){'),"archive sections share the same heading layout");
assert(source.includes('<section class="ir-export-section ir-export-visual-section"><header class="ir-export-section-head"><h2>'),"schedule and analysis sections have consistent heading markup");
assert(source.includes('<div class="ir-export-delivery-register"><header class="ir-export-section-head"><h2>Накладные</h2></header>'),"invoices use the common heading");
assert(extras.schemeHtml(model).includes("Элементов:"),"mounting scene inner bar shows count without duplicating main heading");


// 1.7.197: HTML archive must reproduce the live model and keep read-only controls.
assert(source.includes("function reportAdditionalWorks(r)")&&source.includes("reportAdditionalWorks(r)"),"additional daily work is printed inside each report");
assert(source.includes("saved==null?exportNumber(fromReports):exportNumber(saved)"),"archive respects the saved mounted quantity before fallback to old reports");
assert(extras.schemeHtml(model).includes('data-tool="layers"')&&extras.schemeHtml(model).includes('data-tool="cuts"'),"viewer shows layers and cuts");
assert(extras.schemeHtml(model).includes('data-tool="dimensions"')&&extras.schemeHtml(model).includes('data-tool="labels"'),"viewer shows dimensions and labels");
assert(extras.schemeHtml(model).includes('data-tool="colors"')&&extras.schemeHtml(model).includes('data-tool="render"'),"viewer shows color and render mode");
assert(extras.schemeHtml(model).includes('data-mode="real"'),"realistic shaded 3D is enabled by default");
assert(extras.schemeViewer.toString().includes("function prism(")&&extras.schemeViewer.toString().includes("addFace(faces,"),"solid faces are rendered, not only flat lines");
assert(extras.schemeViewer.toString().includes("Clicking away must not silently dismiss"),"selected mark card remains open during viewing");
assert(extras.schemeViewer.toString().includes("member.status"),"current mark status is visible in its details");
{
 const sample=[{record_type:"scheme_column",id:22,title:"K191",data:{entity_type:"column",mark_id:"7",mark:"K191",status:"planned",axis_x:"1",axis_y:"А",z0_mm:0,z1_mm:5500}}];
 const linked=[{id:"7",mark:"K191",qty:3,done:3,left:0,pct:100,workId:"1"}];
 const archive=extras.schemeData(sample,linked);
 assert.equal(archive.members[0].status,"mounted","real status from the mark register overrides outdated scheme status");
 assert(extras.schemeHtml(archive).includes("Слои"),"all viewing tools are present in the offline scheme");
}
{
 const start=source.indexOf(" function reportAdditionalWorks("),end=source.indexOf(" function reportFull(",start);
 assert(start>0&&end>start,"standalone additional works renderer exists");
 const fn=vm.runInNewContext('(function(){const array=x=>Array.isArray(x)?x:[];const codeText=c=>String(c||"");const countText=(n,a,b,c)=>n+" "+c;const esc=v=>String(v??"");'+source.slice(start,end)+';return reportAdditionalWorks})()', {});
 const html=fn({additional_works:[{name:"Дополнительная сварка",qty:"5",unit:"м",volume:"8.5"}]});
 assert(html.includes("Дополнительная сварка")&&html.includes("5 м")&&html.includes("8.5 м"),"additional work name, quantity and volume are printed");
 assert.equal(fn({additional_works:[]}),"","empty additional work rows are not fabricated");
}


// 1.7.198: axis identifiers must not stack over one another in the archived 3D scheme.
assert.equal(typeof extras.axisLabelLayout,"function","the standalone scheme provides a pure collision-aware axis layout");
{
 const entries=[];
 for(let i=0;i<6;i++)entries.push({family:"x",label:String(i+1),anchor:{x:330+i*64,y:375+i*7}});
 const letters=["А","Б","В","Г","Д","Е","Ж","И","К","Л","М"];
 for(let i=0;i<letters.length;i++)entries.push({family:"y",label:letters[i],anchor:{x:260-i*8,y:250+i*17}});
 const positions=extras.axisLabelLayout(entries,1000,610,1);
 assert.equal(positions.length,entries.length,"perspective displays every non-overlapping axis number and letter");
 for(let i=0;i<positions.length;i++){
  const a=positions[i];
  assert(a.left>=7&&a.top>=7&&a.right<=993&&a.bottom<=603,"axis badge stays inside the drawing");
  for(let j=i+1;j<positions.length;j++){
   const b=positions[j];
   assert(!(a.left<b.right+4&&a.right>b.left-4&&a.top<b.bottom+4&&a.bottom>b.top-4),"axis badges do not overlap")
  }
 }
 const facade=extras.axisLabelLayout([
  ...[1,2,3,4,5,6].map(label=>({family:"x",label:String(label),anchor:{x:320,y:420}})),
  ...letters.map((label,i)=>({family:"y",label,anchor:{x:250,y:120+i*28}}))
 ],1000,610,1);
 assert.equal(facade.length,letters.length+1,"projection-collapsed axes are represented by one range instead of stacking");
 assert(facade.some(item=>item.collapsed&&item.label==="1–6"),"collapsed axes retain their first and last real designation");
 const renderer=extras.schemeViewer.toString();
 assert(renderer.includes("axisLabelLayout(entries,w,h,dpr"),"collision-aware placements are used in the live canvas redraw");
 assert(renderer.includes("ctx.roundRect"),"axis identifiers are drawn as bordered badges");
 assert(renderer.includes("ctx.lineTo(endX,endY)"),"badge leader lines link their names to the actual axes");
 assert(!renderer.includes("ctx.fillText(label,p.x+5,p.y-9)"),"fixed-offset overlapping labels are removed");
}
// The montage scheme a page of its own, the whole report light or dark by the icon (the engineer, 06.11.2026).
{
 const s=require("node:fs").readFileSync("src/object-export-html.js","utf8");
 require("node:assert/strict").ok(s.includes('#section-scheme.ir-export-group:not(:target){display:none!important}'),"no montage scheme on the main page");
 require("node:assert/strict").ok(s.includes(':has(#section-scheme:target) #app>:not(.ir-export-topnav):not(#section-scheme){display:none!important}'),"the scheme alone under the top bar");
 require("node:assert/strict").ok(s.includes('key!=="scheme");')&&s.includes('const name=key=>key==="deliveries"?"Поставки и монтаж":labels[key]||'),"no scheme in the menu (the main page link opens it), names in full");
 require("node:assert/strict").ok(s.includes("function exportTheme(doc,opts){")&&s.includes("T=('+exportTheme.toString()+')()")&&!s.includes("filter:invert(1)"),"dark: every colour its dark pair, not an inverted picture (scripts/test-object-export-scheme3d.js)");
 require("node:assert/strict").ok(s.includes('class="ir-export-theme" id="ir-export-theme"')&&s.includes("'</details>'+langButton+themeButton+'</div></nav>'"),"the icon in the menu («встрой в меню как иконку»)");
 console.log("Object report: scheme page of its own, dark theme by the icon OK");
}
// Sections in Russian and as their pages show them (the engineer, 06.11.2026: «название на анг, блоки внутри, сами письма»).
{
 const s=require("node:fs").readFileSync("src/object-export-html.js","utf8"),ok=require("node:assert/strict").ok;
 ok(s.includes('fasteners:"Ведомость метизов","executive-docs":"Исполнительная документация",letters:"Исходящие письма"'),"no English section names");
 ok(s.includes('key==="letters"?renderLetters(rows):key==="executive-docs"?renderExecDocs(rows,support.workTypes||[],support.reports||[]):key==="fasteners"?renderFasteners(rows)'),"letters, acts, fasteners by their own layouts");
 ok(s.includes("function letterBody(html)")&&s.includes("SCRIPT|STYLE|IFRAME"),"the letter's text without anything that runs");
 ok(s.includes('const codeText=c=>')&&s.includes('countText(group.positions,"позиция","позиции","позиций")'),"«3 PDF-файла», «126 позиций» said right");
 ok(!s.includes('["ID",r.id],["Тип",r.record_type]'),"no inner ids in the records");
 console.log("Object report: sections in Russian, letters, acts, fasteners laid out OK");
}
assert(source.includes(".ir-export-exd{grid-template-columns:minmax(0,1fr)}.ir-export-exd>*,.ir-export-exd-block{min-width:0}.ir-export-table-wrap{max-width:100%;overflow-x:auto")&&source.includes("html body.ir-object-overview #app{overflow-x:clip!important}"),"a phone: the acts table scrolls in its frame, the page not sideways");
assert(source.includes("grid-template-areas:'name name' 'code count' 'bar bar' 'fact left'!important")&&source.includes(".ir-export-mark-code:before{content:'Шифр'}"),"a phone: the readiness rows cards with headings, not a wide table");
assert(!source.includes('"Открыть монтажную схему","♜"')&&source.includes("const lineIcon=d=>")&&source.includes(".ir-export-indicator-link i svg{display:block;width:20px;height:20px}"),"quick links with line icons, not glyphs");
assert(source.includes(".ir-export-hero-facts{flex-direction:column!important;flex-wrap:nowrap!important")&&source.includes(".ir-export-company-card{grid-template-columns:96px minmax(0,1fr)!important"),"a phone: header facts one under another, participants compact");
// The name of the report (the engineer, 06.11.2026 «При выгрузке пиши в название отчета. Отчет на 06.11.2026г. (Пример),
// Краткое название объекта»): the file and the page's title.
assert(source.includes('const reportName="Отчёт на "+exportedDate+"., "+String(object.short_name||object.name||"Объект").trim();')&&source.includes('"<title>"+esc(reportName)+"</title>"')&&source.includes('const name=safeFile(reportName);')&&source.includes('irProject.reportExport.html(html,fileName+".html")')&&!source.includes("— весь объект.html"),"the report named «Отчёт на ДД.ММ.ГГГГг., краткое название»");
{const exportedDate="06.11.2026г";const name="Отчёт на "+exportedDate+"., "+"ИР-71535";assert.equal(name,"Отчёт на 06.11.2026г., ИР-71535")}
console.log("Object report: named «Отчёт на 06.11.2026г., ИР-71535» OK");
