"use strict";
/*
 * IR Project: материалы объекта в его «Справочнике» (инженер 23.12.2026: «где в справочнике металлопрокат, метизы,
 * сэндвич, рал и тд») — только то, что стоит в чертежах этого объекта: прокат из спецификаций КМ, панели, фасонные
 * элементы, окна, двери, ворота и цвета RAL с листов АР. Метизы берёт сама страница из «Ведомости метизов».
 * Итоги — как напечатаны в спецификации, а не сумма прочитанных строк.
 */
const flat=v=>String(v??"").replace(/\s+/gu," ").trim();
const RAL=/RAL[\s-]?(\d{4})(?!\d)/giu;
// OCR и чертёж ставят пробел перед запятой и внутри скобок
const tidy=t=>flat(t).replace(/\s+([,;:)]|\.(?!\.))/gu,"$1").replace(/\(\s+/gu,"(").replace(/,(?=[А-ЯЁа-яё])/gu,", ");
const specName=t=>tidy(t).replace(/\s*\((?:начало|продолжение|окончание)\)/giu,"");
// «Наружные фасонные элементы Сталь оцинкованная…» — только сам элемент
const elementOf=t=>tidy(t).replace(/\s+(?:Сталь|Сэндвич|Профил|Масляная|Однослойн|Водосточная).*$/u,"").replace(/^Стальные конструкции (.+)$/u,"стальные конструкции: $1");
// материалы одного листа АР — коротко: это же хранится у файлов, прочитанных самой страницей
function pageMaterials(p){
 const a=p?.ar||{},name=tidy(p?.sheet?.stamp?.block?.name||p?.sheet?.stamp?.name),out={},ral=new Map(),use=(c,w)=>{c=/\d{4}/u.exec(String(c||""))?.[0];if(!c)return;if(!ral.has(c))ral.set(c,new Set());if(w)ral.get(c).add(w)};
 if(a.panels?.length)out.panels=a.panels.map(({pos,kind,length_mm,width_mm,thickness_mm,ral,count,name,table,area_m2,mass_kg,roof})=>({pos,kind,length_mm,width_mm,thickness_mm,ral,count,name,table:specName(table),area_m2,mass_kg,...(roof?{roof}:{})}));
 if(a.panelTotals?.length)out.totals=a.panelTotals.filter(t=>t.total_m2>0||t.panels>0).map(t=>({table:specName(t.table),m2:t.total_m2,kg:t.total_kg,count:t.panels}));
 if(a.trims?.length)out.trims=a.trims.map(({pos,count,unit,sheet_t_mm,sheet_w_mm,length_mm,mass_kg,insulation})=>({pos,count,unit,sheet_t_mm,sheet_w_mm,length_mm,mass_kg,...(insulation?{insulation}:{})}));
 if(a.trimNames?.length)out.names=a.trimNames.map(({pos,name})=>({pos,name:tidy(name).replace(/[\s.,;]+$/u,"")}));
 if(a.fills?.length)out.fills=a.fills.map(({pos,kind,width_mm,height_mm,name,count,title,spec})=>({pos,kind,width_mm,height_mm,name:tidy(name),count,title:tidy(title||spec)}));
 for(const t of p?.details?.tables||[])for(const r of t.finish||[])use(r.ral,elementOf(r.element));
 for(const c of a.floorPlan?.colourLegend?.colours||[])use(c.ral,"полы"+(c.name?" — "+c.name.replace("желтый","жёлтый").replace("зеленый","зелёный"):""));
 for(const m of JSON.stringify([p?.context,p?.details]).matchAll(RAL))use(m[1],"");
 for(const x of a.panels||[])use(x.ral,"");
 if(ral.size)out.ral=[...ral].map(([code,w])=>({code,where:[...w]}));
 if(Object.keys(out).length&&name)out.sheet=name;
 return Object.keys(out).length?out:null
}
// спецификация КМ — этого объекта, если её шифр стоит в имени его файла («…-КМ3 100,89т.pdf»), и не часть другого шифра
const hasCode=(name,code)=>{const c=[...flat(code).replace(/\s/gu,"")].map(x=>x.replace(/[.*+?^${}()|[\]\\/]/gu,"\\$&"));return c.length>0&&new RegExp(c.join("\\s*")+"(?![\\dА-ЯЁA-Z])","iu").test(String(name||""))};
function materialsOf(pages,{docs=[],specs=[]}={}){
 const metal=specs.filter(s=>docs.some(d=>hasCode(d.name,s.code))).map(({volume,code,sheet,total_t,note,groups})=>({volume,code,sheet,total_t,note,groups}));
 const panels=[],totals=[],trims=[],fills=[],ral=new Map(),names=new Map();
 for(const {m,file} of pages)for(const n of m.names||[])if(!names.has(file+"|"+n.pos))names.set(file+"|"+n.pos,n.name);
 for(const {m,file,tab} of pages){
  for(const x of m.panels||[])panels.push(x);
  for(const x of m.totals||[])totals.push(x);
  // на разных листах одна позиция — разные строки спецификаций: не складываются
  for(const x of m.trims||[]){
   const name=(m.names||[]).find(n=>n.pos===x.pos)?.name||names.get(file+"|"+x.pos)||(x.insulation?"Утеплитель":x.sheet_t_mm?"Фасонный элемент":"");
   if(name)trims.push({...x,name,sheet:m.sheet||"",tab}) // строка без названия и без листа — не фасонный элемент (анкеры, сетка)
  }
  for(const x of m.fills||[]){const same=fills.find(y=>y.pos===x.pos&&y.width_mm===x.width_mm&&y.height_mm===x.height_mm&&y.name===x.name);if(!same)fills.push({...x});else if(!same.title)same.title=x.title}
  for(const r of m.ral||[]){if(!ral.has(r.code))ral.set(r.code,{where:new Set(),sheets:new Set()});const e=ral.get(r.code);r.where.forEach(w=>e.where.add(w));if(m.sheet)e.sheets.add(m.sheet)}
 }
 return{metal,panels:panels.length?{rows:panels,totals}:null,trims,fills,ral:[...ral].map(([code,e])=>({code:"RAL "+code,where:e.where.size?[...e.where]:[...e.sheets].slice(0,2)})).sort((a,b)=>a.code.localeCompare(b.code))}
}
module.exports={pageMaterials,materialsOf};
