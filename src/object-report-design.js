"use strict";
/*
 * IR Project: the exported object report (HTML) — the page itself (the engineer, 18.12.2026 «варианты оформления отчета
 * выгруженного объекта, в html. светлый и темный. запускай в работу. только наши встроенные функции не теряй», two
 * samples light and dark). Cards on a grey page: the head with the object's numbers and the time line of the works, the
 * parties, the strip of sections, the summary, then the sections chosen at export. src/object-export-html.js gathers the
 * data and keeps everything of before around this page: the choice of sections, the link, PDF, РУС/ҚАЗ, the theme, the
 * 3D scheme in its frame, the flag of the general contractor. Colours only by classes and variables — light and dark are
 * two sets of variables (html.ir-dark), nothing is turned by the report's dark converter.
 */
(function(){
 const MONTHS=["янв","фев","мар","апр","май","июн","июл","авг","сен","окт","ноя","дек"];
 const CSS=String.raw`
html body.ir-object-route.ir-object-overview{min-width:0!important;margin:0!important;padding:0!important;background:var(--rp-bg)!important}
html body.ir-object-route.ir-object-overview #app{box-sizing:border-box!important;width:100%!important;max-width:none!important;margin:0!important;padding:0 0 30px!important;background:transparent!important;border:0!important;box-shadow:none!important;border-radius:0!important;overflow:visible!important}
html{--rp-bg:#f2f3f5;--rp-card:#fff;--rp-ink:#15171c;--rp-muted:#6b7280;--rp-line:#e6e8ec;--rp-soft:#f6f7f9;--rp-soft2:#eceef1;--rp-acc:#f5a300;--rp-acc-bg:#fff4dc;--rp-acc-ink:#8a5a00;--rp-mnt:#e0531f;--rp-dlv:#1f72d6;--rp-ok:#15925a;--rp-ok-bg:#e4f6ec;--rp-bad:#d1372b;--rp-bad-bg:#fde9e7;--rp-warn:#b7791f;--rp-warn-bg:#fdf1dc;--rp-c0:#2f6fe0;--rp-c1:#13a06b;--rp-c2:#8a4fe0;--rp-c3:#e0721f;--rp-c4:#0e9fb3;--rp-c5:#c23b8b;--rp-shadow:0 1px 2px rgba(16,24,40,.04)}
html.ir-dark{--rp-bg:#0c0f14;--rp-card:#151922;--rp-ink:#eef1f5;--rp-muted:#97a0ae;--rp-line:#252b36;--rp-soft:#1b202a;--rp-soft2:#222834;--rp-acc:#ffb020;--rp-acc-bg:#3a2c0d;--rp-acc-ink:#ffcf6e;--rp-mnt:#ff7a3d;--rp-dlv:#4d9bff;--rp-ok:#3ccf8e;--rp-ok-bg:#12301f;--rp-bad:#ff6b5e;--rp-bad-bg:#3a1714;--rp-warn:#ffbf55;--rp-warn-bg:#382a10;--rp-c0:#5b93ff;--rp-c1:#38c98f;--rp-c2:#a97cff;--rp-c3:#ff9a4d;--rp-c4:#38c5d8;--rp-c5:#ec6ab5;--rp-shadow:none}
html.ir-dark,html.ir-dark body.ir-object-route.ir-object-overview{background:var(--rp-bg)!important;color-scheme:dark}
#rp,#app>.rp-top{font-family:"Onest","Inter","Segoe UI",system-ui,-apple-system,Arial,sans-serif;color:var(--rp-ink);font-size:14px;line-height:1.45}
#rp *,#app>.rp-top *{box-sizing:border-box}
#rp{max-width:1180px;margin:0 auto;padding:18px 20px 0;display:flex;flex-direction:column;gap:18px}
#app #rp h1,#app #rp h2,#app #rp h3{margin:0;color:var(--rp-ink);letter-spacing:0;text-transform:none}
#app #rp p{margin:0}
#rp a{color:inherit}
#rp table{border-collapse:collapse;width:100%}
#rp .rp-card{background:var(--rp-card);border:1px solid var(--rp-line);border-radius:14px;padding:18px 20px;box-shadow:var(--rp-shadow);min-width:0}
#rp .rp-lbl{font-size:11px;font-weight:650;letter-spacing:.06em;text-transform:uppercase;color:var(--rp-muted)}
#rp .rp-muted{color:var(--rp-muted)}
#rp .rp-num{font-variant-numeric:tabular-nums}
#rp .rp-empty{padding:14px 0;color:var(--rp-muted)}
/* top bar */
#app>.rp-top{position:sticky;top:0;z-index:30;background:color-mix(in srgb,var(--rp-card) 92%,transparent);backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px);border-bottom:1px solid var(--rp-line)}
#app>.rp-top .rp-top-in{max-width:1180px;margin:0 auto;padding:8px 20px 0;display:grid;grid-template-columns:auto minmax(0,1fr) auto;align-items:center;gap:4px 14px}
#app>.rp-top .rp-brand{display:flex;align-items:center;min-width:0;text-decoration:none}
#app>.rp-top .rp-brand img{display:block;max-height:32px;max-width:120px;object-fit:contain}
#app>.rp-top .rp-tt{display:flex;flex-direction:column;min-width:0;line-height:1.25}
#app>.rp-top .rp-tt b{font-size:14px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:var(--rp-ink)}
#app>.rp-top .rp-tt span{font-size:12px;color:var(--rp-muted)}
#app>.rp-top .rp-btns{display:flex;gap:6px;align-items:center}
#app>.rp-top .rp-btns .ir-export-theme{display:grid!important;place-items:center!important;width:36px!important;height:36px!important;margin:0!important;padding:0!important;border:1px solid var(--rp-line)!important;border-radius:10px!important;background:var(--rp-card)!important;color:var(--rp-ink)!important;font:700 12px/1 inherit!important;cursor:pointer!important;box-shadow:none!important}
#app>.rp-top .rp-btns .ir-export-theme:hover{background:var(--rp-soft)!important}
#app>.rp-top .rp-btns .ir-export-theme svg{width:18px;height:18px}
#app>.rp-top .rp-nav{grid-column:1/-1;display:flex;gap:6px;overflow-x:auto;scrollbar-width:none;padding:6px 0 8px;margin:0 -2px}
#app>.rp-top .rp-nav::-webkit-scrollbar{display:none}
#app>.rp-top .rp-chip{flex:none;display:inline-flex;align-items:center;gap:6px;height:30px;padding:0 12px;border:1px solid var(--rp-line);border-radius:999px;background:var(--rp-card);color:var(--rp-ink);font-size:12.5px;font-weight:600;text-decoration:none;white-space:nowrap}
#app>.rp-top .rp-chip:hover{background:var(--rp-soft)}
#app>.rp-top .rp-chip small{font-size:11px;font-weight:600;color:var(--rp-muted)}
#app>.rp-top .rp-chip.active{background:var(--rp-ink);border-color:var(--rp-ink);color:var(--rp-card)}
#app>.rp-top .rp-chip.active small{color:inherit;opacity:.7}
#app>.rp-top .rp-chip.rp-chip-3d{border-color:var(--rp-acc);}
html body:has(#section-scheme:target) #app>.rp-top .rp-chip-3d{background:var(--rp-acc);color:#1b1400;border-color:var(--rp-acc)}
/* hero */
#rp .rp-hero{display:grid;grid-template-columns:minmax(0,1fr) 340px;gap:18px 26px;padding:24px 26px}
#rp .rp-hero.rp-nopic{grid-template-columns:minmax(0,1fr)}
#rp .rp-kick{font-size:11.5px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:var(--rp-acc)}
#rp .rp-badges{display:flex;flex-wrap:wrap;gap:6px;margin:12px 0 10px}
#rp .rp-badge{display:inline-flex;align-items:center;height:24px;padding:0 10px;border-radius:7px;background:var(--rp-soft2);font-size:11px;font-weight:700;letter-spacing:.04em;text-transform:uppercase;color:var(--rp-ink)}
#rp .rp-badge.acc{background:var(--rp-acc);color:#1b1400}
#app #rp .rp-hero h1{font-size:30px;line-height:1.15;font-weight:750}
#rp .rp-lead{margin-top:10px!important;max-width:680px;color:var(--rp-muted);font-size:14.5px}
#rp .rp-hnums{display:flex;flex-wrap:wrap;gap:12px 34px;margin-top:20px}
#rp .rp-hnum b{display:block;font-size:30px;line-height:1.1;font-weight:750;font-variant-numeric:tabular-nums}
#rp .rp-hnum b small{font-size:15px;font-weight:650;margin-left:3px}
#rp .rp-hnum span{font-size:12px;color:var(--rp-muted)}
#rp .rp-hnum.mnt b{color:var(--rp-mnt)}#rp .rp-hnum.dlv b{color:var(--rp-dlv)}
#rp .rp-hero-pic{border-radius:12px;overflow:hidden;background:var(--rp-soft);min-height:190px;align-self:stretch}
#rp .rp-hero-pic img{display:block;width:100%;height:100%;object-fit:cover}
#rp .rp-tl{grid-column:1/-1}
#rp .rp-tl-bar{position:relative;height:8px;border-radius:99px;background:var(--rp-soft2);margin:22px 0 8px}
#rp .rp-tl-bar i{position:absolute;left:0;top:0;bottom:0;border-radius:99px;background:var(--rp-acc)}
#rp .rp-tl-bar em{position:absolute;top:-21px;transform:translateX(-50%);font-style:normal;font-size:10px;font-weight:750;letter-spacing:.06em;color:var(--rp-acc-ink);background:var(--rp-acc-bg);padding:1px 6px;border-radius:5px;white-space:nowrap}
#rp .rp-tl-bar em::after{content:"";position:absolute;left:50%;top:100%;width:2px;height:12px;margin-left:-1px;background:var(--rp-acc)}
#rp .rp-tl-row{display:flex;justify-content:space-between;gap:10px;font-size:12px;color:var(--rp-muted)}
#rp .rp-tl-row b{color:var(--rp-ink);font-weight:650}
/* parties */
#rp .rp-parties{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:12px}
#rp .rp-party{display:flex;align-items:center;gap:14px;padding:14px 16px}
#rp .rp-party-logo{flex:none;display:grid;place-items:center;width:64px;height:44px;border-radius:9px;background:#fff;border:1px solid var(--rp-line);overflow:hidden}
#rp .rp-party-logo img{max-width:56px;max-height:36px;object-fit:contain}
#rp .rp-party-logo span{font-size:9px;color:#9aa1ab;text-align:center;line-height:1.1}
#rp .rp-party b{display:block;font-size:14px;font-weight:650;line-height:1.3;word-break:break-word}
/* section heads */
#rp .rp-sec{display:flex;flex-direction:column;gap:12px;scroll-margin-top:110px;min-width:0}
#rp .rp-sh{display:flex;align-items:baseline;justify-content:space-between;gap:12px;padding:6px 2px 0}
#app #rp .rp-sh h2{font-size:20px;font-weight:750;line-height:1.2}
#rp .rp-sh span{font-size:12.5px;color:var(--rp-muted)}
#rp .rp-div{height:1px;background:var(--rp-line);margin:2px 0}
/* grids, tiles, bars, badges */
#rp .rp-g2{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}
#rp .rp-g3{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px}
#rp .rp-g4{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px}
#rp .rp-tiles{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:12px}
#rp .rp-tile{padding:14px 16px}
#rp .rp-tile b{display:block;margin-top:6px;font-size:22px;font-weight:750;line-height:1.15;font-variant-numeric:tabular-nums}
#rp .rp-tile b small{font-size:13px;font-weight:600;margin-left:2px;color:var(--rp-muted)}
#rp .rp-tile em{display:block;margin-top:3px;font-style:normal;font-size:12px;color:var(--rp-muted)}
#rp .rp-bar{position:relative;height:8px;border-radius:99px;background:var(--rp-soft2);overflow:hidden}
#rp .rp-bar i{position:absolute;left:0;top:0;bottom:0;border-radius:99px}
#rp .rp-bar i.d{background:var(--rp-dlv);opacity:.35}
#rp .rp-bar i.m{background:var(--rp-mnt)}
#rp .rp-bar i.c{background:var(--c,var(--rp-c0))}
#rp .rp-bar i.p{background:var(--rp-muted);opacity:.35}
#rp .rp-pill{display:inline-flex;align-items:center;height:22px;padding:0 8px;border-radius:6px;font-size:11.5px;font-weight:700;white-space:nowrap;background:var(--rp-soft2);color:var(--rp-ink)}
#rp .rp-pill.ok{background:var(--rp-ok-bg);color:var(--rp-ok)}#rp .rp-pill.bad{background:var(--rp-bad-bg);color:var(--rp-bad)}#rp .rp-pill.warn{background:var(--rp-warn-bg);color:var(--rp-warn)}
#rp .rp-code{display:inline-flex;align-items:center;gap:6px;font-weight:700;color:var(--c,var(--rp-ink))}
#rp .rp-code::before{content:"";width:8px;height:8px;border-radius:3px;background:var(--c,var(--rp-muted))}
#rp .rp-c0{--c:var(--rp-c0)}#rp .rp-c1{--c:var(--rp-c1)}#rp .rp-c2{--c:var(--rp-c2)}#rp .rp-c3{--c:var(--rp-c3)}#rp .rp-c4{--c:var(--rp-c4)}#rp .rp-c5{--c:var(--rp-c5)}
#rp .rp-dot{display:inline-block;width:8px;height:8px;border-radius:50%;background:var(--c,var(--rp-muted));margin-right:7px}
#rp .rp-dot.mnt{background:var(--rp-mnt)}#rp .rp-dot.dlv{background:var(--rp-dlv)}#rp .rp-dot.pl{background:var(--rp-soft2);box-shadow:inset 0 0 0 1px var(--rp-muted)}
/* tables */
#rp .rp-tw{overflow-x:auto;border:1px solid var(--rp-line);border-radius:12px;background:var(--rp-card)}
#rp .rp-t{font-size:13px}
#rp .rp-t th{position:sticky;top:0;text-align:left;font-size:11px;font-weight:650;letter-spacing:.05em;text-transform:uppercase;color:var(--rp-muted);background:var(--rp-soft);padding:9px 12px;border-bottom:1px solid var(--rp-line);white-space:nowrap}
#rp .rp-t td{padding:9px 12px;border-bottom:1px solid var(--rp-line);vertical-align:top;color:var(--rp-ink)}
#rp .rp-t tr:last-child td{border-bottom:0}
#rp .rp-t td.r,#rp .rp-t th.r{text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums}
#rp .rp-t tfoot td{font-weight:700;background:var(--rp-soft)}
#rp .rp-t small,#rp .rp-t .ir-export-work-mark-name{display:block;font-size:11.5px;color:var(--rp-muted)}
#rp details.rp-more>summary{list-style:none;cursor:pointer;display:flex;justify-content:center;margin-top:10px;padding:9px;border:1px dashed var(--rp-line);border-radius:10px;font-size:13px;font-weight:600;color:var(--rp-muted)}
#rp details.rp-more>summary::-webkit-details-marker{display:none}
#rp details.rp-more[open]>summary .s,#rp details.rp-more:not([open])>summary .h{display:none}
/* dashboard */
#rp .rp-dash{display:grid;grid-template-columns:300px minmax(0,1fr);gap:12px}
#rp .rp-donut{display:flex;flex-direction:column;align-items:center;gap:14px}
#rp .rp-ring{--p:0;position:relative;width:168px;height:168px;border-radius:50%;background:conic-gradient(var(--rp-dlv) calc(var(--p)*1%),var(--rp-soft2) 0)}
#rp .rp-ring::after{content:"";position:absolute;inset:16px;border-radius:50%;background:var(--rp-card)}
#rp .rp-ring div{position:absolute;inset:0;z-index:1;display:flex;flex-direction:column;align-items:center;justify-content:center}
#rp .rp-ring b{font-size:32px;font-weight:750;line-height:1}
#rp .rp-ring span{font-size:12px;color:var(--rp-muted);margin-top:4px}
#rp .rp-legend{width:100%;display:flex;flex-direction:column;gap:6px;font-size:13px}
#rp .rp-legend div{display:flex;justify-content:space-between;gap:10px}
#rp .rp-legend b{font-variant-numeric:tabular-nums}
#rp .rp-pace{display:flex;flex-direction:column;gap:14px}
#rp .rp-pace-row{display:grid;grid-template-columns:150px minmax(0,1fr) 84px;gap:12px;align-items:center}
#rp .rp-pace-row .n{min-width:0;font-size:13px}
#rp .rp-pace-row .n small{display:block;color:var(--rp-muted);font-size:11.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#rp .rp-pace-bars{display:flex;flex-direction:column;gap:5px;font-size:11.5px;color:var(--rp-muted)}
#rp .rp-pace-bars div{display:grid;grid-template-columns:72px minmax(0,1fr) 44px;gap:8px;align-items:center}
#rp .rp-pace-bars div span:last-child{text-align:right;color:var(--rp-ink);font-weight:650}
#rp .rp-res{display:flex;flex-direction:column;gap:7px;margin-top:10px;font-size:13px}
#rp .rp-res div{display:flex;justify-content:space-between;gap:10px}
#rp .rp-res b{font-variant-numeric:tabular-nums}
#rp .rp-big{font-size:28px;font-weight:750;line-height:1.1;margin-top:6px}
#rp .rp-big small{font-size:13px;font-weight:600;color:var(--rp-muted);margin-left:4px}
#rp .rp-strip{display:flex;gap:6px;align-items:flex-end;margin-top:12px;height:56px}
#rp .rp-strip div{flex:1;display:flex;flex-direction:column;align-items:center;gap:4px;font-size:10px;color:var(--rp-muted);min-width:0}
#rp .rp-strip i{display:block;width:100%;max-width:26px;border-radius:5px 5px 2px 2px;background:var(--rp-acc);min-height:3px}
#rp .rp-wx{display:flex;align-items:center;gap:12px;margin-top:8px}
#rp .rp-wx-i{font-size:34px;line-height:1}
#rp .rp-wx b{font-size:28px;font-weight:750}
#rp .rp-wx span{display:block;font-size:12.5px;color:var(--rp-muted)}
#rp .rp-wdays{display:flex;gap:6px;margin-top:12px}
#rp .rp-wdays div{flex:1;min-width:0;text-align:center;padding:6px 2px;border-radius:8px;background:var(--rp-soft);font-size:10.5px;color:var(--rp-muted)}
#rp .rp-wdays b{display:block;font-size:12.5px;color:var(--rp-ink)}
/* daily reports */
#rp .rp-reps{display:flex;flex-direction:column;gap:8px}
#rp details.rp-rep{background:var(--rp-card);border:1px solid var(--rp-line);border-radius:14px;overflow:hidden}
#rp details.rp-rep>summary{list-style:none;cursor:pointer;display:grid;grid-template-columns:112px 150px 86px 86px 130px minmax(0,1fr) 20px;gap:12px;align-items:center;padding:13px 18px}
#rp details.rp-rep>summary::-webkit-details-marker{display:none}
#rp details.rp-rep>summary:hover{background:var(--rp-soft)}
#rp .rp-rs{min-width:0;font-size:13px}
#rp .rp-rs small{display:block;font-size:11px;color:var(--rp-muted);white-space:nowrap}
#rp .rp-rs b{display:block;font-weight:650;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#rp .rp-rs.w b{font-weight:500;color:var(--rp-muted);white-space:normal;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical}
#rp .rp-chev{width:18px;height:18px;color:var(--rp-muted);transition:transform .15s}
#rp details.rp-rep[open] .rp-chev{transform:rotate(180deg)}
#rp .rp-rep-body{display:grid;grid-template-columns:minmax(0,1fr) 280px;gap:16px;padding:4px 18px 18px;border-top:1px solid var(--rp-line)}
#rp .rp-rep-main{display:flex;flex-direction:column;gap:12px;padding-top:14px;min-width:0}
#rp .rp-rep-side{display:flex;flex-direction:column;gap:12px;padding-top:14px}
#rp .rp-box{background:var(--rp-soft);border-radius:12px;padding:12px 14px}
#rp .rp-box h3{font-size:11px!important;font-weight:650!important;letter-spacing:.06em!important;text-transform:uppercase!important;color:var(--rp-muted)!important;margin-bottom:8px!important}
#rp .rp-kv{display:flex;flex-direction:column;gap:5px;font-size:13px}
#rp .rp-kv div{display:flex;justify-content:space-between;gap:10px}
#rp .rp-kv b{text-align:right}
#rp .rp-list{margin:0;padding-left:18px;font-size:13px}
#rp .rp-list li{margin:3px 0}
#rp .rp-thumbs{display:grid;grid-template-columns:repeat(auto-fill,minmax(96px,1fr));gap:6px}
#rp .rp-thumbs img{display:block;width:100%;aspect-ratio:4/3;object-fit:cover;border-radius:8px}
#rp .rp-rep .ir-export-daily-additional h3{font-size:11px;font-weight:650;letter-spacing:.06em;text-transform:uppercase;color:var(--rp-muted);margin-bottom:8px}
#rp .rp-rep .ir-export-daily-additional table{font-size:13px}
#rp .rp-rep .ir-export-daily-additional th{text-align:left;font-size:11px;color:var(--rp-muted);padding:6px 8px;border-bottom:1px solid var(--rp-line)}
#rp .rp-rep .ir-export-daily-additional td{padding:6px 8px;border-bottom:1px solid var(--rp-line)}
/* montage cards */
#rp .rp-wcards{display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:12px}
#rp .rp-wc{display:flex;flex-direction:column;gap:12px;border-top:3px solid var(--c,var(--rp-line))}
#rp .rp-wc-h{display:flex;justify-content:space-between;gap:10px;align-items:flex-start}
#rp .rp-wc-h h3{font-size:15px!important;font-weight:650!important;line-height:1.3!important}
#rp .rp-wc-h small{display:block;margin-top:3px;font-size:12px;color:var(--rp-muted)}
#rp .rp-wc-pct{font-size:26px;font-weight:750;line-height:1;white-space:nowrap}
#rp .rp-wc-pct small{display:block;font-size:11px;font-weight:600;color:var(--rp-muted);text-align:right;margin-top:3px}
#rp .rp-wc-n{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;font-size:12px;color:var(--rp-muted)}
#rp .rp-wc-n b{display:block;font-size:14px;color:var(--rp-ink);font-variant-numeric:tabular-nums}
#rp .rp-wc-f{display:flex;justify-content:space-between;gap:8px;align-items:center;font-size:12px;color:var(--rp-muted);padding-top:10px;border-top:1px solid var(--rp-line)}
/* gantt */
#rp .rp-gantt{position:relative;padding-top:24px}
#rp .rp-gm{position:absolute;left:180px;right:0;top:0;height:20px;font-size:10.5px;color:var(--rp-muted)}
#rp .rp-gm span{position:absolute;top:0;padding-left:4px;border-left:1px solid var(--rp-line);height:100%;white-space:nowrap;text-transform:uppercase;letter-spacing:.04em}
#rp .rp-gr{display:grid;grid-template-columns:168px minmax(0,1fr);gap:12px;align-items:center;margin:10px 0}
#rp .rp-gr .n{font-size:13px;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#rp .rp-gt{position:relative;height:22px;border-radius:7px;background:var(--rp-soft)}
#rp .rp-gt i{position:absolute;top:0;bottom:0;border-radius:7px;background:var(--c,var(--rp-c0));opacity:.25}
#rp .rp-gt i.f{opacity:1}
#rp .rp-gt em{position:absolute;top:0;bottom:0;display:flex;align-items:center;padding:0 7px;font-style:normal;font-size:11px;font-weight:700;color:var(--rp-ink);white-space:nowrap}
#rp .rp-today{position:absolute;top:18px;bottom:-6px;width:2px;background:var(--rp-acc);z-index:2}
#rp .rp-today span{position:absolute;top:-16px;left:50%;transform:translateX(-50%);font-size:9.5px;font-weight:750;letter-spacing:.06em;color:var(--rp-acc-ink);background:var(--rp-acc-bg);padding:0 5px;border-radius:4px;white-space:nowrap}
/* plan */
#rp .rp-plan{display:grid;grid-template-columns:minmax(0,1fr) 250px;gap:12px}
#rp .rp-plan-svg{display:block;width:100%;height:auto;max-height:560px}
#rp .rp-plan-svg .ax{stroke:var(--rp-line);stroke-width:1;stroke-dasharray:6 5;vector-effect:non-scaling-stroke}
#rp .rp-plan-svg .axt{fill:var(--rp-muted);font-weight:650}
#rp .rp-plan-svg .axc{fill:var(--rp-card);stroke:var(--rp-line);vector-effect:non-scaling-stroke}
#rp .rp-plan-svg .el{fill:none;stroke-linecap:round;vector-effect:non-scaling-stroke}
#rp .rp-plan-svg .el.pl{stroke:var(--rp-muted);opacity:.45;stroke-width:1.4}
#rp .rp-plan-svg .el.dl{stroke:var(--rp-dlv);stroke-width:1.8}
#rp .rp-plan-svg .el.pt{stroke:var(--rp-mnt);opacity:.6;stroke-width:1.8}
#rp .rp-plan-svg .el.mn{stroke:var(--rp-mnt);stroke-width:2}
#rp .rp-plan-svg .el.dot{stroke-width:7;stroke-linecap:square}
#rp .rp-plan-side{display:flex;flex-direction:column;gap:12px}
#rp .rp-btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;height:40px;padding:0 16px;border-radius:10px;background:var(--rp-ink);color:var(--rp-card);font-weight:650;font-size:13.5px;text-decoration:none}
#rp .rp-btn:hover{opacity:.9}
/* chronicle, photos */
#rp .rp-chron{display:flex;gap:10px;overflow-x:auto;padding:4px 2px 8px;scrollbar-width:thin}
#rp .rp-chron a{flex:0 0 150px;display:flex;flex-direction:column;gap:3px;padding:12px 14px;border:1px solid var(--rp-line);border-radius:12px;background:var(--rp-card);text-decoration:none;font-size:12px;color:var(--rp-muted);position:relative}
#rp .rp-chron a::before{content:"";position:absolute;left:14px;top:-5px;width:9px;height:9px;border-radius:50%;background:var(--rp-acc)}
#rp .rp-chron a b{font-size:14px;color:var(--rp-ink)}
#rp .rp-chron a:hover{border-color:var(--rp-acc)}
#rp .rp-photos{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:8px}
#rp .rp-photos a{display:block;text-decoration:none;color:var(--rp-muted);font-size:11px}
#rp .rp-photos img{display:block;width:100%;aspect-ratio:1/1;object-fit:cover;border-radius:10px;margin-bottom:5px;background:var(--rp-soft)}
#rp .rp-lb{display:none;position:fixed;inset:0;z-index:60;background:rgba(5,8,12,.86);align-items:center;justify-content:center;padding:24px}
#rp .rp-lb:target{display:flex}
#rp .rp-lb>a.x{position:absolute;inset:0}
#rp .rp-lb figure{position:relative;margin:0;max-width:min(1100px,94vw);display:flex;flex-direction:column;gap:8px;z-index:1}
#rp .rp-lb img{max-width:100%;max-height:82vh;border-radius:10px;object-fit:contain}
#rp .rp-lb figcaption{display:flex;justify-content:space-between;color:#e9edf2;font-size:13px}
#rp .rp-lb figcaption a{color:#ffcf6e;text-decoration:none;font-weight:650}
/* people */
#rp .rp-people{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px}
#rp .rp-person{display:flex;flex-direction:column;gap:8px;padding:14px 16px}
#rp .rp-person b{font-size:14px;font-weight:650}
#rp .rp-person small{font-size:12px;color:var(--rp-muted)}
#rp .rp-person div{display:flex;flex-wrap:wrap;gap:5px}
/* legacy blocks kept as they were inside a card */
#rp .rp-legacy{padding:6px;overflow:hidden}
#rp .rp-legacy .ir-export-group,#rp .rp-legacy .ir-export-section{border:0!important;background:transparent!important}
/* footer */
#rp .rp-foot{display:flex;justify-content:space-between;flex-wrap:wrap;gap:10px 20px;padding:18px 4px 6px;border-top:1px solid var(--rp-line);font-size:12px;color:var(--rp-muted)}
#rp .rp-foot a{color:var(--rp-ink);font-weight:650;text-decoration:none}
/* the 3D scheme page: the top bar stays, the report goes */
html body.ir-object-overview:has(#section-scheme:target) #app>#rp{display:none!important}
@media(max-width:1020px){#rp .rp-dash{grid-template-columns:minmax(0,1fr)}#rp .rp-people{grid-template-columns:repeat(2,minmax(0,1fr))}#rp .rp-photos{grid-template-columns:repeat(4,minmax(0,1fr))}#rp .rp-plan{grid-template-columns:minmax(0,1fr)}#rp .rp-g4{grid-template-columns:repeat(2,minmax(0,1fr))}#rp details.rp-rep>summary{grid-template-columns:104px 140px 76px 76px minmax(0,1fr) 20px}#rp details.rp-rep>summary .rp-rs.w{display:none}}
@media(max-width:760px){#rp{padding:12px 10px 0;gap:14px}#app>.rp-top .rp-top-in{padding:6px 10px 0}#rp .rp-card{padding:14px}#rp .rp-hero{grid-template-columns:minmax(0,1fr);padding:18px 16px}#rp .rp-hero-pic{min-height:170px;order:-1}#app #rp .rp-hero h1{font-size:23px}#rp .rp-hnum b{font-size:24px}#rp .rp-g2,#rp .rp-g3{grid-template-columns:minmax(0,1fr)}#rp .rp-rep-body{grid-template-columns:minmax(0,1fr);padding:4px 12px 14px}#rp details.rp-rep>summary{grid-template-columns:minmax(0,1fr) minmax(0,1fr) 20px;padding:12px 14px}#rp details.rp-rep>summary .rp-rs.e,#rp details.rp-rep>summary .rp-rs.v,#rp details.rp-rep>summary .rp-rs.p{display:none}#rp .rp-pace-row{grid-template-columns:minmax(0,1fr) 70px}#rp .rp-pace-row .rp-pace-bars{grid-column:1/-1;order:3}#rp .rp-photos{grid-template-columns:repeat(3,minmax(0,1fr))}#rp .rp-people{grid-template-columns:minmax(0,1fr)}#rp .rp-gr{grid-template-columns:96px minmax(0,1fr)}#rp .rp-gm{left:108px}#app>.rp-top .rp-tt span{display:none}}
@media print{#app>.rp-top{position:static!important}#rp .rp-card,#rp details.rp-rep,#rp .rp-tile,#rp tr{break-inside:avoid}html body.ir-object-route.ir-object-overview{background:#fff!important}}
`;

 function build(ctx){
  const H=ctx.H,esc=H.esc,array=H.array,num=H.exportNumber,fmt=H.exportFormat,dmy=H.exportDate;
  const keys=ctx.keys||[],rows=ctx.rows||{},works=ctx.workTypes||[],reports=ctx.reports||[],marks=ctx.marks||[],photos=ctx.photos||new Map();
  const today=ctx.today||new Date().toISOString().slice(0,10);
  const iso=v=>{const s=String(v||"").slice(0,10);return /^\d{4}-\d{2}-\d{2}$/.test(s)?s:""};
  const days=(a,b)=>Math.round((Date.parse(b+"T00:00:00Z")-Date.parse(a+"T00:00:00Z"))/864e5);
  const tOf=(v,u)=>{u=String(u||"").trim().toLowerCase().replace(/\.$/,"");return /^(т|тн|тонн?|t)$/.test(u)?num(v):/^кг$/.test(u)?num(v)/1000:null};
  const t3=v=>fmt(Math.round(num(v)*1000)/1000);
  const t1=v=>fmt(Math.round(num(v)*10)/10);
  const pct=(a,b)=>b>0?Math.max(0,Math.min(100,a/b*100)):0;
  const p0=v=>Math.round(v)+"%";
  const card=(body,cls="")=>'<div class="rp-card'+(cls?" "+cls:"")+'">'+body+'</div>';
  const tile=(label,value,unit="",sub="")=>card('<div class="rp-lbl">'+esc(label)+'</div><b>'+value+(unit?'<small>'+esc(unit)+'</small>':"")+'</b>'+(sub?'<em>'+sub+'</em>':""),"rp-tile");
  const head=(title,sub="")=>'<header class="rp-sh"><h2>'+esc(title)+'</h2>'+(sub?'<span>'+esc(sub)+'</span>':"")+'</header>';
  const section=(key,title,sub,body)=>'<section class="rp-sec" id="section-'+esc(key)+'">'+head(title,sub)+body+'</section>';
  const more=(items,first,word)=>{if(items.length<=first)return items.join("");return items.slice(0,first).join("")+'<details class="rp-more"><summary><span class="s">Показать ещё '+(items.length-first)+' '+esc(word)+'</span><span class="h">Свернуть</span></summary>'+items.slice(first).join("")+'</details>'};
  const tableMore=(headRow,bodyRows,first,word,foot="")=>{
   const t=list=>'<div class="rp-tw"><table class="rp-t"><thead>'+headRow+'</thead><tbody>'+list.join("")+'</tbody>'+foot+'</table></div>';
   if(bodyRows.length<=first)return t(bodyRows);
   return t(bodyRows.slice(0,first))+'<details class="rp-more"><summary><span class="s">Показать ещё '+(bodyRows.length-first)+' '+esc(word)+'</span><span class="h">Свернуть</span></summary>'+t(bodyRows.slice(first))+'</details>'
  };
  const chev='<svg class="rp-chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>';
  const dateLong=d=>{d=iso(d);return d?(+d.slice(8,10))+" "+MONTHS[+d.slice(5,7)-1]+" "+d.slice(0,4):"—"};

  // ── work types: mass by the marks register, mounted by the reports, delivered by the waybills, dates by the schedule ──
  const md=H.markDetailData(marks,works,reports);
  const codes=[];const codeCls=c=>{c=String(c||"").trim();if(!c)return"";let i=codes.indexOf(c);if(i<0){codes.push(c);i=codes.length-1}return"rp-c"+(i%6)};
  const stats=new Map();
  for(const w of works){const d=w.data||{};stats.set(String(w.id),{id:String(w.id),name:String(H.workLabel?H.workLabel(d.work_type||w.title||"Вид работ","mount"):(d.work_type||w.title||"Вид работ")),code:String(d.project_code||d.code||"").trim(),code2:String(d.project_code_2||"").trim(),unit:String(d.unit||"").trim(),service:d.accounting_type==="service"||/^услуг/i.test(String(d.unit||"")),total:0,done:0,pcs:0,pcsDone:0,pos:0,mass:true,hasMarks:false,start:"",end:"",dlv:0})}
  for(const m of md){
   let s=stats.get(m.workId);if(!s){s={id:m.workId,name:m.work,code:m.code,code2:m.code2,unit:m.unit,service:false,total:0,done:0,pcs:0,pcsDone:0,pos:0,mass:true,hasMarks:false,start:"",end:"",dlv:0};stats.set(m.workId,s)}
   s.hasMarks=true;s.pos++;s.pcs+=m.qty;s.pcsDone+=m.done;
   const t=tOf(m.total,m.unit);if(t==null)s.mass=false;else{s.total+=t;s.done+=m.qty?t*m.done/m.qty:0}
  }
  for(const r of array(ctx.scheduleRows)){const d=r.data||r||{},s=stats.get(String(d.work_type_id||""));if(!s)continue;const a=iso(d.start_date),b=iso(d.end_date);if(a&&(!s.start||a<s.start))s.start=a;if(b&&(!s.end||b>s.end))s.end=b}
  const ev=array(ctx.supplyModel?.events);
  const dlvBy=new Map();for(const e of ev){if(e.kind!=="delivered")continue;const t=tOf(e.value,e.unit);if(t==null)continue;const k=String(e.code||"").trim();dlvBy.set(k,(dlvBy.get(k)||0)+t)}
  const list=[...stats.values()].filter(s=>s.hasMarks);
  for(const s of list){if(!s.mass){s.total=s.pcs;s.done=s.pcsDone}s.u=s.mass?"т":"шт.";s.dlv=s.mass?(dlvBy.get(s.code)||0):0;s.cls=codeCls(s.code);s.label=[s.code,s.code2].filter(Boolean).join(" / ")}
  const massList=list.filter(s=>s.mass);
  const T={total:massList.reduce((a,s)=>a+s.total,0),done:massList.reduce((a,s)=>a+s.done,0),dlv:massList.reduce((a,s)=>a+Math.min(s.dlv,s.total||s.dlv),0)};
  const dlvAll=[...dlvBy.values()].reduce((a,b)=>a+b,0);
  const planToday=s=>{if(!s.start||!s.end)return null;const all=Math.max(1,days(s.start,s.end)+1),gone=Math.max(0,Math.min(all,days(s.start,today)+1));return gone/all*100};
  const devPill=d=>d==null?"":'<span class="rp-pill '+(d>=-0.5?"ok":d>-10?"warn":"bad")+'">'+(d>=0?"+":"−")+Math.abs(Math.round(d))+'%</span>';

  // reports in order: number by creation, newest first
  const wtById=new Map(array(works).map(r=>[String(r.id),r.data||{}]));
  const numbers=new Map([...reports].sort((a,b)=>(Number(a.id)||0)-(Number(b.id)||0)).map((r,i)=>[String(r.id),i+1]));
  const repDate=r=>iso(r.data?.date||r.data?.report_date);
  const ordered=[...reports].sort((a,b)=>repDate(b).localeCompare(repDate(a))||(Number(b.id)||0)-(Number(a.id)||0));
  const last=ordered[0]||null;

  // period: the schedule's dates, else the reports'
  const period=(()=>{const s=list.map(x=>x.start).filter(Boolean).sort(),e=list.map(x=>x.end).filter(Boolean).sort(),sch=array(ctx.scheduleRows).map(r=>r.data||r||{});
   const a=s[0]||sch.map(d=>iso(d.start_date)).filter(Boolean).sort()[0]||"",b=e.at(-1)||sch.map(d=>iso(d.end_date)).filter(Boolean).sort().at(-1)||"";return a&&b&&b>=a?{a,b}:null})();

  // ── top bar ──
  const counts={reports:reports.length,marks:md.length,deliveries:array(rows.deliveries).length,photos:null,workers:array(rows.workers).length,"work-types":list.length||array(rows["work-types"]).length,"acted-days":array(rows["acted-days"]).length,penalties:array(rows.penalties).length,letters:array(rows.letters).length};
  const navKeys=keys.filter(k=>k!=="overview");
  const navLabel=k=>k==="work-types"?"Монтаж":k==="scheme"?(ctx.scheme3d?"3D-схема":"Монтажная схема"):(H.labels[k]||k);
  const nav='<nav class="rp-nav" aria-label="Разделы отчёта"><a class="rp-chip" href="#overview">Обзор</a>'+navKeys.map(k=>{
   const href=k==="scheme"&&ctx.scheme3d?"#section-scheme":"#section-"+k;
   const n=counts[k];return'<a class="rp-chip'+(k==="scheme"&&ctx.scheme3d?" rp-chip-3d":"")+'" href="'+esc(href)+'">'+esc(navLabel(k))+(n?'<small>'+n+'</small>':"")+'</a>'}).join("")+'</nav>';
  const top='<div class="rp-top"><div class="rp-top-in">'+(ctx.brand?.logo?'<a class="rp-brand" href="#overview" title="'+esc(ctx.brand.name||"")+'"><img src="'+esc(ctx.brand.logo)+'" alt="Логотип"></a>':'<span></span>')+
   '<div class="rp-tt"><b>'+esc(ctx.object.name||ctx.object.short_name||"Объект")+'</b><span>Отчёт от '+esc(ctx.exportedDate)+'</span></div><div class="rp-btns">'+(ctx.langButton||"")+(ctx.themeButton||"")+'</div>'+nav+'</div></div>';

  // ── hero ──
  const lastNo=last?numbers.get(String(last.id)):0;
  const res=ctx.resources||{};
  const lead=(()=>{const p=[];
   if(T.total>0)p.push("Смонтировано "+t3(T.done)+" т из "+t3(T.total)+" т ("+p0(pct(T.done,T.total))+").");
   if(dlvAll>0)p.push("Завезено на площадку "+t3(dlvAll)+" т.");
   if(last){const r=last.data||{};p.push("Последний отчёт за "+dmy(repDate(last))+": "+fmt(H.reportCountPeople(r))+" чел., "+fmt(H.reportCountEquipment(r))+" ед. техники.")}
   return p.join(" ")})();
  let tl="";
  if(period){const all=Math.max(1,days(period.a,period.b)),gone=days(period.a,today),pc=Math.max(0,Math.min(100,gone/all*100)),left=days(today,period.b);
   tl='<div class="rp-tl"><div class="rp-tl-bar"><i style="width:'+pc.toFixed(1)+'%"></i>'+(gone>=0&&left>=0?'<em style="left:'+pc.toFixed(1)+'%">СЕГОДНЯ</em>':"")+'</div><div class="rp-tl-row"><span>Начало <b>'+esc(dmy(period.a))+'</b></span><span>'+(gone<0?"Начало через "+(-gone)+" дн.":left<0?"Срок прошёл "+(-left)+" дн. назад":"Срок: день "+(gone+1)+" из "+(all+1)+" · осталось "+left+" дн.")+'</span><span>Окончание <b>'+esc(dmy(period.b))+'</b></span></div></div>'}
  const nums=[];
  if(T.total>0)nums.push('<div class="rp-hnum mnt"><b>'+t3(T.done)+'<small>т</small></b><span>смонтировано · '+p0(pct(T.done,T.total))+'</span></div>');
  if(dlvAll>0)nums.push('<div class="rp-hnum dlv"><b>'+t3(dlvAll)+'<small>т</small></b><span>завезено на площадку</span></div>');
  if(period){const left=days(today,period.b);nums.push('<div class="rp-hnum"><b>'+Math.max(0,left)+'<small>дн.</small></b><span>'+(left>=0?"до окончания работ":"срок прошёл")+'</span></div>')}
  const hero='<header class="rp-card rp-hero'+(ctx.heroImg?"":" rp-nopic")+'" id="overview"><div class="rp-hero-main"><div class="rp-kick">Отчёт о ходе работ'+(ctx.address?" · "+esc(ctx.address):"")+'</div><div class="rp-badges">'+(lastNo?'<span class="rp-badge">Отчёт № '+lastNo+'</span>':"")+'<span class="rp-badge acc">'+esc(ctx.exportedDate)+'</span></div><h1>'+esc(ctx.object.name||ctx.object.short_name||"Объект")+'</h1>'+(lead?'<p class="rp-lead">'+esc(lead)+'</p>':"")+(nums.length?'<div class="rp-hnums">'+nums.join("")+'</div>':"")+'</div>'+(ctx.heroImg?'<div class="rp-hero-pic"><img src="'+esc(ctx.heroImg)+'" alt="Объект"></div>':"")+tl+'</header>';
  const parties=array(ctx.parties).length?'<section class="rp-parties" aria-label="Участники строительства">'+ctx.parties.map(p=>card('<div class="rp-party-logo">'+(p.logo?'<img src="'+esc(p.logo)+'" alt="Логотип: '+esc(p.role)+'">':'<span>Логотип не указан</span>')+'</div><div><div class="rp-lbl">'+esc(p.role)+'</div><b>'+esc(p.name||"Не указано")+'</b></div>',"rp-party")).join("")+'</section>':"";

  // ── summary (overview) ──
  let dash="";
  if(ctx.overview){
   const share=T.total>0?pct(dlvAll>0?T.dlv:T.done,T.total):0;
   const donut=T.total>0?card('<div class="rp-lbl" style="align-self:flex-start">Готовность по массе</div><div class="rp-ring" style="--p:'+share.toFixed(1)+'"><div><b>'+p0(share)+'</b><span>'+(dlvAll>0?"на месте":"смонтировано")+'</span></div></div><div class="rp-legend"><div><span><i class="rp-dot"></i>Всего по ведомости</span><b>'+t3(T.total)+' т</b></div>'+(dlvAll>0?'<div><span><i class="rp-dot dlv"></i>Поставлено</span><b>'+t3(dlvAll)+' т</b></div>':"")+'<div><span><i class="rp-dot mnt"></i>Смонтировано</span><b>'+t3(T.done)+' т</b></div></div>',"rp-donut"):"";
   const paceRows=list.map(s=>{const plan=planToday(s),fact=pct(s.done,s.total);return'<div class="rp-pace-row '+s.cls+'"><div class="n"><span class="rp-code">'+esc(s.label||"—")+'</span><small>'+esc(s.name)+'</small></div><div class="rp-pace-bars">'+(plan!=null?'<div><span>план</span><div class="rp-bar"><i class="p" style="width:'+plan.toFixed(1)+'%"></i></div><span>'+p0(plan)+'</span></div>':"")+'<div><span>факт</span><div class="rp-bar"><i class="c" style="width:'+fact.toFixed(1)+'%"></i></div><span>'+p0(fact)+'</span></div></div><div style="text-align:right">'+(plan!=null?devPill(fact-plan):'<span class="rp-pill">без графика</span>')+'</div></div>'}).join("");
   const pace=list.length?card('<div class="rp-lbl">Темп по графику</div><div class="rp-pace" style="margin-top:12px">'+paceRows+'</div>'):"";
   const lastRows=ordered.slice(0,7).reverse();
   const peopleList=array(res.workers).concat(array(res.responsible).map(x=>({role:x.role||"Ответственный",name:x.name,count:1})));
   const peopleTotal=last?H.reportCountPeople(last.data||{}):0;
   const peopleCard=card('<div class="rp-lbl">На объекте'+(res.date?" · "+esc(dmy(res.date)):"")+'</div><div class="rp-big">'+fmt(peopleTotal)+'<small>чел.</small></div><div class="rp-res">'+(peopleList.length?peopleList.slice(0,7).map(x=>'<div><span><i class="rp-dot mnt"></i>'+esc(x.role||x.name||"—")+'</span><b>'+esc(x.count!=null?fmt(x.count):x.name||"")+'</b></div>').join(""):'<span class="rp-muted">Нет данных</span>')+'</div>');
   const eqNow=array(res.equipment);const eqMax=Math.max(1,...lastRows.map(r=>H.reportCountEquipment(r.data||{})));
   const eqCard=card('<div class="rp-lbl">Техника</div><div class="rp-big">'+fmt(last?H.reportCountEquipment(last.data||{}):0)+'<small>ед.</small></div><div class="rp-res">'+(eqNow.length?eqNow.slice(0,4).map(x=>'<div><span>'+esc(x.name||x.type||x.role||"Техника")+'</span><b>'+fmt(x.count??x.qty)+'</b></div>').join(""):'<span class="rp-muted">Нет данных</span>')+'</div>'+(lastRows.length>1?'<div class="rp-strip" title="Техника по последним отчётам">'+lastRows.map(r=>{const n=H.reportCountEquipment(r.data||{});return'<div><i style="height:'+Math.max(3,n/eqMax*34).toFixed(0)+'px"></i>'+esc(dmy(repDate(r)).slice(0,5))+'</div>'}).join("")+'</div>':""));
   const W=ctx.weather;
   const wxCard=card('<div class="rp-lbl">Погода'+(W?.place?" · "+esc(W.place):"")+'</div>'+(W&&W.temp?'<div class="rp-wx">'+(W.icon?'<span class="rp-wx-i">'+esc(W.icon)+'</span>':"")+'<div><b>'+esc(W.temp)+'</b><span>'+esc([W.text,W.wind?"ветер "+W.wind:"",W.rain?"осадки "+W.rain:""].filter(Boolean).join(" · "))+'</span></div></div>':'<div class="rp-big rp-muted" style="font-size:16px">'+(last?esc(H.reportWeather(last.data||{})+(H.reportTemp(last.data||{})?" · "+H.reportTemp(last.data||{}):"")):"Нет данных")+'</div>')+(lastRows.length?'<div class="rp-wdays">'+lastRows.map(r=>{const d=r.data||{};return'<div><b>'+esc(H.reportTemp(d)||"—")+'</b>'+esc(dmy(repDate(r)).slice(0,5))+'</div>'}).join("")+'</div>':""));
   const right='<div style="display:flex;flex-direction:column;gap:12px;min-width:0">'+pace+'<div class="rp-g3">'+peopleCard+eqCard+wxCard+'</div></div>';
   dash='<section class="rp-sec" aria-label="Сводка">'+head("Сводка",dmy(today))+(donut?'<div class="rp-dash">'+donut+right+'</div>':right)+'</section>'
  }

  // ── sections ──
  const out=[];
  const legacyCard=key=>{let html=String(ctx.legacy(key)||"");if(!html)return"";html=html.replace(/\sid="section-[^"]*"/,"").replace(/<header class="ir-export-section-head">[\s\S]*?<\/header>/,"");return card(html,"rp-legacy")};
  for(const key of keys){
   if(key==="overview")continue;
   if(key==="reports"){
    if(!ordered.length){out.push(section(key,"Ежедневные отчёты","",card('<div class="rp-empty">Ежедневных отчётов пока нет</div>')));continue}
    const items=ordered.map((rec,i)=>{
     const r=rec.data||{},no=numbers.get(String(rec.id))||i+1,w=H.reportWorks(r),vol=H.reportTotals(r),temp=H.reportTemp(r),wind=r.wind??r.wind_speed??r.windSpeed??r.weather?.wind??"";
     const names=[...new Set(w.map(x=>String(x.mark||x.name||H.workLabel(x.work_type||x.type||"","mount")||"").trim()).filter(Boolean))];
     const sum='<summary><div class="rp-rs"><small>№ '+no+'</small><b>'+esc(dmy(repDate(rec)))+'</b></div><div class="rp-rs"><small>Погода</small><b>'+esc(H.reportWeather(r)+(temp?" · "+temp:""))+'</b></div><div class="rp-rs p"><small>Люди</small><b>'+fmt(H.reportCountPeople(r))+' чел.</b></div><div class="rp-rs e"><small>Техника</small><b>'+fmt(H.reportCountEquipment(r))+' ед.</b></div><div class="rp-rs v"><small>Выполнено</small><b>'+esc(vol.length?vol.join(" · "):w.length?w.length+" работ":"—")+'</b></div><div class="rp-rs w"><small>Работы</small><b>'+esc(names.length?names.slice(0,6).join(", ")+(names.length>6?" и ещё "+(names.length-6):""):H.noWork())+'</b></div>'+chev+'</summary>';
     const table=w.length?'<div class="rp-tw"><table class="rp-t"><thead><tr><th>Шифр</th><th>Марка / наименование</th><th class="r">Кол-во</th><th class="r">Выполнено</th></tr></thead><tbody>'+w.map(x=>{const svc=H.reportService(x),st=svc?(x.completed===true||x.service_completed===true||x.status==="done"?"Выполнено":"Не выполнено"):fmt(H.reportVolume(x))+" "+String(x.unit||"");const wd=wtById.get(String(x.work_type_id??""))||{},c=String(x.project_code||x.code||wd.project_code||"").trim();return'<tr><td><span class="rp-code '+codeCls(c)+'">'+esc([c,x.project_code_2||H.code2(x.work_type_id)].map(v=>String(v||"").trim()).filter(Boolean).join(" / ")||"—")+'</span><small>'+esc(H.workLabel(x.work_type||x.type||wd.work_type||"Работа","mount"))+'</small></td><td>'+H.reportMarkLabel(x,ctx.markNames)+'</td><td class="r">'+esc(x.qty??x.count??x.quantity??"—")+'</td><td class="r"><b>'+esc(st)+'</b></td></tr>'}).join("")+'</tbody>'+(vol.length?'<tfoot><tr><td colspan="3">Итого</td><td class="r">'+esc(vol.join(" · "))+'</td></tr></tfoot>':"")+'</table></div>':'<p class="rp-muted">'+esc(H.noWork())+'</p>';
     const lines=H.reportSummaryLines(r),add=H.reportAdditionalWorks(r),note=[r.note,r.extra].map(v=>String(v||"").trim()).filter(Boolean);
     const pics=H.reportPhotos(r).map(p=>{const k=H.photoPath(p),src=/^data:image\//.test(k)?k:photos.get(k);return src?'<img src="'+esc(src)+'" loading="lazy" alt="Фото отчёта">':""}).filter(Boolean);
     const kv=(title,items,val)=>items.length?'<div class="rp-box"><h3>'+esc(title)+'</h3><div class="rp-kv">'+items.map(x=>'<div><span>'+esc(x.role||x.name||x.type||"—")+'</span><b>'+esc(val(x))+'</b></div>').join("")+'</div></div>':"";
     const people=H.reportPeople(r),resp=H.reportResponsible(r),eq=array(r.equipment);
     const side=kv("Работники",people,x=>fmt(x.count??x.qty)+" чел.")+kv("Ответственные",resp,x=>x.name||"—")+kv("Техника",eq,x=>fmt(x.count??x.qty)+" ед.")+(wind?'<div class="rp-box"><h3>Погода</h3><div class="rp-kv"><div><span>'+esc(H.reportWeather(r))+'</span><b>'+esc(temp||"")+'</b></div><div><span>Ветер</span><b>'+esc(wind)+'</b></div></div></div>':"");
     const main=(lines.length?'<div class="rp-box"><h3>Сводка за день</h3><ul class="rp-list">'+lines.map(x=>'<li>'+esc(x)+'</li>').join("")+'</ul></div>':"")+table+(add?'<div class="rp-box">'+add+'</div>':"")+(note.length?'<div class="rp-box"><h3>Примечание</h3>'+note.map(x=>'<p>'+esc(x)+'</p>').join("")+'</div>':"")+(pics.length?'<div class="rp-box"><h3>Фото · '+pics.length+'</h3><div class="rp-thumbs">'+pics.join("")+'</div></div>':"");
     return'<details class="rp-rep" id="rp-rep-'+esc(rec.id)+'"'+(i===0?" open":"")+'>'+sum+'<div class="rp-rep-body"><div class="rp-rep-main">'+main+'</div><div class="rp-rep-side">'+(side||'<div class="rp-box rp-muted">Люди и техника не указаны</div>')+'</div></div></details>'
    });
    out.push(section(key,"Ежедневные отчёты",H.countText(ordered.length,"отчёт","отчёта","отчётов"),'<div class="rp-reps">'+more(items,10,"отчётов")+'</div>'));
    // the chronicle of the reports — a strip, each a link to its report
    if(ordered.length>1)out.push('<section class="rp-sec" aria-label="Хроника">'+head("Хроника",dateLong(repDate(ordered.at(-1)))+" — "+dateLong(repDate(ordered[0])))+'<div class="rp-chron">'+ordered.slice(0,60).map(rec=>{const r=rec.data||{},vol=H.reportTotals(r);return'<a href="#rp-rep-'+esc(rec.id)+'"><span>№ '+numbers.get(String(rec.id))+'</span><b>'+esc(dmy(repDate(rec)))+'</b><span>'+esc(vol.length?vol.join(" · "):"—")+'</span><span>'+fmt(H.reportCountPeople(r))+' чел. · '+fmt(H.reportCountEquipment(r))+' ед.</span></a>'}).join("")+'</div></section>');
    continue
   }
   if(key==="work-types"){
    if(!list.length){out.push(section(key,"Виды работ","",legacyCard(key)));continue}
    const cardsHtml=list.map(s=>{const f=pct(s.done,s.total),dl=s.mass&&s.dlv>0?pct(Math.min(s.dlv,s.total),s.total):null,plan=planToday(s);
     const pace=s.start&&s.done>0?s.done/Math.max(1,days(s.start,today)+1):0;
     return card('<div class="rp-wc-h"><div><span class="rp-code">'+esc(s.label||"—")+'</span><h3>'+esc(s.name)+'</h3></div><div class="rp-wc-pct">'+p0(f)+'<small>смонтировано</small></div></div>'+
      '<div class="rp-bar">'+(dl!=null?'<i class="d" style="width:'+dl.toFixed(1)+'%"></i>':"")+'<i class="m" style="width:'+f.toFixed(1)+'%"></i></div>'+
      '<div class="rp-wc-n"><div>'+(s.mass?"Масса":"Всего")+'<b>'+(s.mass?t3(s.total)+" т":fmt(s.total)+" шт.")+'</b></div><div>'+(s.mass?'Завезено<b>'+(s.dlv>0?t3(s.dlv)+" т":"—")+'</b>':'Смонтировано<b>'+fmt(s.done)+' шт.</b>')+'</div><div>Марок<b>'+fmt(s.pcsDone)+" / "+fmt(s.pcs)+'</b></div></div>'+
      '<div class="rp-wc-f"><span>'+(s.start||s.end?esc(dmy(s.start))+" — "+esc(dmy(s.end)):"Сроки не заданы")+(pace?" · "+t1(pace)+" "+esc(s.u)+"/день":"")+'</span>'+(plan!=null?devPill(f-plan):"")+'</div>',"rp-wc "+s.cls)}).join("");
    const others=array(rows["work-types"]).filter(w=>!list.some(s=>s.id===String(w.id)));
    out.push(section(key,"Монтаж и виды работ",H.countText(list.length+others.length,"вид","вида","видов"),'<div class="rp-wcards">'+cardsHtml+'</div>'+(others.length?'<div class="rp-tw"><table class="rp-t"><thead><tr><th>Другие виды работ</th><th>Шифр</th><th>Ед.</th></tr></thead><tbody>'+others.map(w=>{const d=w.data||{};return'<tr><td>'+esc(H.workLabel(d.work_type||w.title||"Вид работ","mount"))+'</td><td>'+esc([d.project_code,d.project_code_2].filter(Boolean).join(" / ")||"—")+'</td><td>'+esc(d.unit||"—")+'</td></tr>'}).join("")+'</tbody></table></div>':"")));
    continue
   }
   if(key==="schedule"){
    const sch=list.filter(s=>s.start&&s.end);
    if(!sch.length){out.push(section(key,"График работ","",legacyCard(key)||card('<div class="rp-empty">Сроки работ не заданы</div>')));continue}
    const a=sch.map(s=>s.start).sort()[0],b=sch.map(s=>s.end).sort().at(-1),span=Math.max(1,days(a,b)+1),x=d=>Math.max(0,Math.min(100,days(a,d)/span*100));
    const months=[];{let y=+a.slice(0,4),m=+a.slice(5,7);for(let k=0;k<40;k++){const d=y+"-"+String(m).padStart(2,"0")+"-01";if(d>b)break;if(d>=a)months.push(d);m++;if(m>12){m=1;y++}}}
    const tx=today>=a&&today<=b?x(today):null;
    const gantt='<div class="rp-gantt"><div class="rp-gm">'+(months.length?months:[a]).map(d=>'<span style="left:'+x(d).toFixed(2)+'%">'+MONTHS[+d.slice(5,7)-1]+(d.slice(5,7)==="01"||d===months[0]?" "+d.slice(2,4):"")+'</span>').join("")+'</div>'+
     sch.map(s=>{const l=x(s.start),w=Math.max(1,x(s.end)+100/span-l),f=pct(s.done,s.total);return'<div class="rp-gr '+s.cls+'"><div class="n"><span class="rp-code">'+esc(s.label||"—")+'</span></div><div class="rp-gt"><i style="left:'+l.toFixed(2)+'%;width:'+w.toFixed(2)+'%"></i><i class="f" style="left:'+l.toFixed(2)+'%;width:'+(w*f/100).toFixed(2)+'%"></i><em style="left:'+l.toFixed(2)+'%">'+p0(f)+'</em></div></div>'}).join("")+
     (tx!=null?'<div class="rp-today" style="left:calc(180px + (100% - 180px) * '+(tx/100).toFixed(4)+')"><span>СЕГОДНЯ</span></div>':"")+'</div>';
    let sp=0,sd=0,spt=0;
    const trs=sch.map(s=>{const all=Math.max(1,days(s.start,s.end)+1),gone=Math.max(0,Math.min(all,days(s.start,today)+1)),leftDays=Math.max(0,days(today,s.end)),left=Math.max(0,s.total-s.done),avg=gone?s.done/gone:0,need=leftDays?left/leftDays:left,planT=s.total*gone/all,dev=s.done-planT;
     const fc=avg>0?new Date(Date.parse(today+"T00:00:00Z")+Math.ceil(left/avg)*864e5).toISOString().slice(0,10):"";if(s.mass){sp+=s.total;sd+=s.done;spt+=planT}
     const u=s.mass?"т":"шт.",v=s.mass?t1:fmt;
     return'<tr class="'+s.cls+'"><td><span class="rp-code">'+esc(s.label||"—")+'</span><small>'+esc(s.name)+'</small></td><td class="r">'+v(s.total)+' '+u+'</td><td class="r">'+v(s.done)+'</td><td class="r">'+v(left)+'</td><td class="r">'+t1(avg)+'</td><td class="r">'+t1(need)+'</td><td class="r">'+leftDays+'</td><td class="r">'+v(planT)+'</td><td class="r">'+'<span class="rp-pill '+(dev>=-1e-9?"ok":dev>-0.1*s.total?"warn":"bad")+'">'+(dev>=0?"+":"−")+v(Math.abs(dev))+'</span></td><td class="r">'+(left<=1e-9?"выполнено":fc?esc(dmy(fc)):"—")+'</td></tr>'});
    const fc=sd>0&&a<=today?(()=>{const avg=sd/Math.max(1,days(a,today)+1);return avg>0?new Date(Date.parse(today+"T00:00:00Z")+Math.ceil(Math.max(0,sp-sd)/avg)*864e5).toISOString().slice(0,10):""})():"";
    const tiles=sp>0?'<div class="rp-tiles">'+tile("План всего",t3(sp),"т")+tile("Выполнено",t3(sd),"т",p0(pct(sd,sp)))+tile("Отклонение от плана",(sd-spt>=0?"+":"−")+t1(Math.abs(sd-spt)),"т","план на сегодня "+t1(spt)+" т")+tile("Прогноз окончания",fc?esc(dmy(fc)):"—","","срок "+esc(dmy(b)))+'</div>':"";
    out.push(section(key,"График работ",dmy(a)+" — "+dmy(b),tiles+card(gantt)+'<div class="rp-tw"><table class="rp-t"><thead><tr><th>Шифр</th><th class="r">План</th><th class="r">Выполнено</th><th class="r">Осталось</th><th class="r">Среднее / день</th><th class="r">Нужно / день</th><th class="r">Дней осталось</th><th class="r">План на сегодня</th><th class="r">Отклонение</th><th class="r">Прогноз</th></tr></thead><tbody>'+trs.join("")+'</tbody></table></div>'+(ctx.trendHtml?card(ctx.trendHtml,"rp-legacy"):"")));
    continue
   }
   if(key==="scheme"){
    const plan=planSvg(ctx.schemeData);
    const els=array(ctx.schemeData?.elements),mounted=els.filter(e=>e.status==="mounted").length;
    const gx=Object.keys(ctx.schemeData?.gridX||{}),gy=Object.keys(ctx.schemeData?.gridY||{});
    const span=(g)=>{const v=Object.values(g||{}).map(Number).filter(Number.isFinite);return v.length>1?(Math.max(...v)-Math.min(...v))/1000:0};
    const side='<div class="rp-plan-side">'+card('<div class="rp-kv">'+(gx.length||gy.length?'<div><span>Оси</span><b>'+esc([gx[0]&&gx.at(-1)?gx[0]+"–"+gx.at(-1):"",gy[0]&&gy.at(-1)?gy[0]+"–"+gy.at(-1):""].filter(Boolean).join(" / "))+'</b></div>':"")+(span(ctx.schemeData?.gridX)?'<div><span>Размер в осях</span><b>'+t1(span(ctx.schemeData.gridX))+" × "+t1(span(ctx.schemeData.gridY))+' м</b></div>':"")+'<div><span>Элементов</span><b>'+fmt(els.length)+'</b></div><div><span>Смонтировано</span><b>'+fmt(mounted)+' · '+p0(pct(mounted,els.length))+'</b></div></div>')+
     card('<div class="rp-lbl">Обозначения</div><div class="rp-res"><div><span><i class="rp-dot mnt"></i>Смонтировано</span></div><div><span><i class="rp-dot mnt" style="opacity:.55"></i>Частично</span></div><div><span><i class="rp-dot dlv"></i>Завезено</span></div><div><span><i class="rp-dot pl"></i>Не смонтировано</span></div></div>')+
     (ctx.scheme3d?'<a class="rp-btn" href="#section-scheme">Открыть 3D-схему</a>':"")+'</div>';
    const body=plan?'<div class="rp-plan">'+card(plan)+side+'</div>':ctx.scheme3d?card('<p class="rp-muted" style="margin-bottom:12px">Схема в 3D — с узлами, болтами и карточками элементов.</p><a class="rp-btn" href="#section-scheme">Открыть 3D-схему</a>'):legacyCard(key);
    const fallback=!ctx.scheme3d&&plan?legacyCard(key):"";
    out.push('<section class="rp-sec" id="'+(ctx.scheme3d?"section-scheme-plan":"section-scheme")+'">'+head("Монтажная схема","план в осях")+body+fallback+'</section>');
    continue
   }
   if(key==="deliveries"){
    const chart=ctx.supplyModel&&ctx.supplyChartHtml?card(ctx.supplyChartHtml,"rp-legacy"):"";
    const reg=ctx.legacy(key,"register");
    out.push(section(key,"Поставки",H.countText(array(rows.deliveries).length,"накладная","накладные","накладных"),
     (dlvBy.size?'<div class="rp-tiles">'+[...dlvBy.entries()].filter(([,v])=>v>0).map(([c,v])=>tile(c?"Завезено · "+c:"Завезено",t3(v),"т")).join("")+'</div>':"")+chart+(reg?card('<div class="rp-lbl" style="margin:6px 8px 10px">Накладные</div>'+reg,"rp-legacy"):"")));
    continue
   }
   if(key==="photos"){
    const ups=new Map();for(const r of array(rows.photos))if(r&&r.record_type==="upload"&&r.data?.file_path){const day=String(r.data.taken||r.created_at||"").slice(0,10);if(!ups.has(day))ups.set(day,{id:0,data:{date:day,photos:[]}});ups.get(day).data.photos.push(r.data.file_path)}
    const src=[...reports,...ups.values()].sort((a,b)=>String(b.data?.date||b.data?.report_date||"").localeCompare(String(a.data?.date||a.data?.report_date||""))||(Number(b.id)||0)-(Number(a.id)||0)),sel=[];
    for(const r of src){const d=r.data||{};for(const p of H.reportPhotos(d)){const k=H.photoPath(p),s=/^data:image\//.test(k)?k:photos.get(k);if(s&&sel.length<24)sel.push({s,d:dmy(d.date||d.report_date)})}if(sel.length>=24)break}
    out.push(section(key,"Фотографии объекта",sel.length?H.countText(sel.length,"последнее фото","последних фото","последних фото"):"",sel.length?card('<div class="rp-photos">'+sel.map((p,i)=>'<a href="#rp-ph-'+i+'"><img src="'+esc(p.s)+'" loading="lazy" alt="Фото '+(i+1)+'">'+esc(p.d)+' · фото '+(i+1)+'</a>').join("")+'</div>')+sel.map((p,i)=>'<div class="rp-lb" id="rp-ph-'+i+'"><a class="x" href="#section-photos" aria-label="Закрыть"></a><figure><img src="'+esc(p.s)+'" alt="Фото '+(i+1)+'"><figcaption><span>'+esc(p.d)+' · фото '+(i+1)+'</span><a href="#section-photos">✕ Закрыть</a></figcaption></figure></div>').join(""):card('<div class="rp-empty">Фотографий пока нет</div>')));
    continue
   }
   if(key==="marks"){
    const all=md,byCode=new Map();for(const m of all){const k=[m.code,m.code2].filter(Boolean).join(" / ")||"—";if(!byCode.has(k))byCode.set(k,{n:0,q:0,d:0,t:0,cls:codeCls(m.code)});const g=byCode.get(k);g.n++;g.q+=m.qty;g.d+=m.done;const t=tOf(m.total,m.unit);if(t!=null)g.t+=t}
    const sq=all.reduce((a,m)=>a+m.qty,0),sdn=all.reduce((a,m)=>a+m.done,0);
    const tiles='<div class="rp-tiles">'+tile("Всего",fmt(all.length),"поз.",fmt(sq)+" шт. · смонтировано "+p0(pct(sdn,sq)))+[...byCode.entries()].map(([k,g])=>card('<div class="rp-lbl"><span class="rp-code '+g.cls+'">'+esc(k)+'</span></div><b>'+fmt(g.n)+'<small>поз.</small></b><em>'+fmt(g.q)+' шт.'+(g.t?" · "+t3(g.t)+" т":"")+' · '+p0(pct(g.d,g.q))+'</em>',"rp-tile")).join("")+'</div>';
    const st=m=>m.status==="done"?'<span class="rp-pill ok">Смонтировано</span>':m.status==="partial"?'<span class="rp-pill warn">Частично</span>':'<span class="rp-pill">Не начато</span>';
    const trs=all.map(m=>'<tr><td class="r">'+m.index+'</td><td><b>'+esc(m.mark)+'</b>'+(m.name?'<small>'+esc(m.name)+'</small>':"")+'</td><td><span class="rp-code '+codeCls(m.code)+'">'+esc([m.code,m.code2].filter(Boolean).join(" / ")||"—")+'</span><small>'+esc(H.workLabel(m.work,"mount"))+'</small></td><td class="r">'+fmt(m.qty)+'</td><td class="r">'+fmt(m.done)+'</td><td class="r">'+fmt(m.left)+'</td><td class="r">'+(m.total?fmt(m.total)+" "+esc(m.unit):"—")+'</td><td>'+st(m)+'</td></tr>');
    out.push(section(key,"Ведомость марок",H.countText(all.length,"позиция","позиции","позиций"),tiles+(all.length?tableMore('<tr><th class="r">№</th><th>Марка</th><th>Шифр</th><th class="r">Кол-во</th><th class="r">Смонт.</th><th class="r">Осталось</th><th class="r">Масса</th><th>Статус</th></tr>',trs,10,"позиций"):card('<div class="rp-empty">Марок нет</div>'))));
    continue
   }
   if(key==="fasteners"&&ctx.fastenersAcc&&array(ctx.fastenersAcc.rows).length){
    const A=ctx.fastenersAcc,t=A.totals||{},kg=v=>v?" · "+t1(v)+" кг":"";
    const tiles='<div class="rp-tiles">'+tile("Всего",fmt(t.total||0),"шт.",kg(t.total_kg).replace(/^ · /,""))+tile("Поставлено в узлы",fmt(t.used||0),"шт.",kg(t.used_kg).replace(/^ · /,""))+tile("Осталось",fmt(t.left||0),"шт.",kg(t.left_kg).replace(/^ · /,""))+'</div>';
    const trs=array(A.rows).map(r=>'<tr><td><b>'+esc(r.text||r.item||"—")+'</b>'+(r.montage?'<small>'+esc(r.montage)+'</small>':"")+'</td><td class="r">'+fmt(r.total||0)+'</td><td class="r">'+fmt(r.used||0)+'</td><td class="r">'+fmt(r.left||0)+'</td><td class="r">'+(r.total_kg?t1(r.total_kg)+" кг":"—")+'</td></tr>');
    out.push(section(key,"Ведомость метизов",H.countText(trs.length,"позиция","позиции","позиций"),tiles+tableMore('<tr><th>Метиз</th><th class="r">Всего, шт.</th><th class="r">Поставлено</th><th class="r">Осталось</th><th class="r">Масса</th></tr>',trs,12,"позиций")));
    continue
   }
   if(key==="workers"){
    const ws=array(rows.workers);
    const certs=w=>array(w.certs).map(c=>{const u=iso(c.until),left=u?days(today,u):null,cls=left==null?"":left<0?"bad":left<=30?"warn":"ok";return'<span class="rp-pill '+cls+'" title="'+esc([c.kind,c.number?"№ "+c.number:"",c.issued?"выдано "+dmy(c.issued):""].filter(Boolean).join(" · "))+'">'+esc((c.kind||"Удостоверение")+(u?" до "+dmy(u):""))+'</span>'}).join("");
    out.push(section(key,"Персонал и допуски",H.countText(ws.length,"человек","человека","человек"),ws.length?'<div class="rp-people">'+ws.map(w=>card('<b>'+esc(w.name||"—")+'</b><small>'+esc([w.position,array(w.certs).length?array(w.certs).length+" уд.":""].filter(Boolean).join(" · ")||"—")+'</small>'+(array(w.certs).length?'<div>'+certs(w)+'</div>':""),"rp-person")).join("")+'</div>':card('<div class="rp-empty">Работники не назначены</div>')));
    continue
   }
   if(key==="acted-days"){
    const R=[["wind","Ветер"],["power","Отключение электроэнергии"],["readiness","Отсутствие стройготовности"],["low_temp","Низкая температура"],["high_temp","Повышенная температура"],["precipitation","Сильные осадки"]];
    const rs=array(rows[key]).map(r=>({id:r.id,...(r.data||{})})).sort((a,b)=>String(b.date||"").localeCompare(String(a.date||"")));
    const dur=(a,b)=>{const m=x=>{const p=String(x||"").match(/^(\d{1,2}):(\d{2})/);return p?+p[1]*60+ +p[2]:null};const x=m(a),y=m(b);return x==null||y==null?0:((y-x+1440)%1440)/60};
    const why=r=>r.reason==="other"?(String(r.reason_other||"").trim()||"Другая причина"):(R.find(x=>x[0]===r.reason)?.[1]||r.reason||"—");
    const hours=rs.reduce((a,r)=>a+dur(r.time_from,r.time_to),0);
    out.push(section(key,"Актированные дни","",'<div class="rp-tiles">'+tile("Актированных дней",fmt(new Set(rs.map(r=>r.date).filter(Boolean)).size))+tile("Часов простоя",t1(hours),"ч")+tile("Последний",rs[0]?esc(dmy(rs[0].date)):"—")+'</div>'+(rs.length?tableMore('<tr><th>Дата</th><th>Причина</th><th>Показатель</th><th>Время</th><th class="r">Часов</th></tr>',rs.map(r=>'<tr><td>'+esc(dmy(r.date))+'</td><td>'+esc(why(r))+'</td><td>'+esc(r.indicator||"—")+'</td><td>'+esc((r.time_from||"—")+" — "+(r.time_to||"—"))+'</td><td class="r">'+t1(dur(r.time_from,r.time_to))+'</td></tr>'),12,"записей"):card('<div class="rp-empty">Актированных дней нет</div>'))));
    continue
   }
   if(key==="penalties"){
    const rs=array(rows[key]).map(r=>({id:r.id,...(r.data||{})})).sort((a,b)=>String(b.date||"").localeCompare(String(a.date||"")));
    const sum=rs.reduce((a,r)=>a+num(r.amount),0),money=v=>fmt(Math.round(num(v)*100)/100)+" ₸";
    out.push(section(key,"Штрафы","",'<div class="rp-tiles">'+tile("Штрафов",fmt(rs.length))+tile("Сумма",money(sum))+tile("Ответственных",fmt(new Set(rs.map(r=>String(r.responsible||"").trim()).filter(Boolean)).size))+'</div>'+(rs.length?tableMore('<tr><th>Дата</th><th>Ответственный</th><th>Причина</th><th class="r">Сумма</th></tr>',rs.map(r=>'<tr><td>'+esc(dmy(r.date))+'</td><td>'+esc(r.responsible||"—")+'</td><td>'+esc(r.reason||"—")+'</td><td class="r">'+money(r.amount)+'</td></tr>'),12,"записей"):card('<div class="rp-empty">Штрафов нет</div>'))));
    continue
   }
   // the other sections as the report showed them, inside a card of the page
   const body=legacyCard(key);
   out.push(section(key,H.labels[key]||key,"",body||card('<div class="rp-empty">Данные в этом разделе отсутствуют</div>')))
  }

  const foot='<footer class="rp-foot"><span>'+array(ctx.parties).map(p=>esc(p.role)+": "+esc(p.name||"—")).join(" · ")+'</span><span><a href="https://a-ts.kz/ir-project/">IR Project</a> · отчёт от '+esc(ctx.exportedDate)+'</span></footer>';
  return{top,body:'<div id="rp" class="rp">'+hero+parties+dash+out.join("")+foot+'</div>'}
 }

 // the plan of the scheme in the axes: members as lines (columns as points), coloured by their state
 function planSvg(data){
  const els=(data&&Array.isArray(data.elements)?data.elements:[]).filter(e=>[e.x,e.y].every(v=>Number.isFinite(Number(v))));
  if(!els.length)return"";
  const gx=Object.entries(data.gridX||{}).map(([k,v])=>[k,Number(v)]).filter(x=>Number.isFinite(x[1])),gy=Object.entries(data.gridY||{}).map(([k,v])=>[k,Number(v)]).filter(x=>Number.isFinite(x[1]));
  const xs=[],ys=[];for(const e of els){xs.push(+e.x,Number.isFinite(+e.x2)?+e.x2:+e.x);ys.push(+e.y,Number.isFinite(+e.y2)?+e.y2:+e.y)}
  for(const [,v] of gx)xs.push(v);for(const [,v] of gy)ys.push(v);
  const q=a=>{const s=[...a].sort((x,y)=>x-y);return[s[Math.floor(s.length*.002)],s[Math.ceil(s.length*.998)-1]]};
  let [x0,x1]=q(xs),[y0,y1]=q(ys);if(gx.length){x0=Math.min(x0,...gx.map(g=>g[1]));x1=Math.max(x1,...gx.map(g=>g[1]))}if(gy.length){y0=Math.min(y0,...gy.map(g=>g[1]));y1=Math.max(y1,...gy.map(g=>g[1]))}
  const w=Math.max(1,x1-x0),h=Math.max(1,y1-y0),pad=Math.max(w,h)*.07,S=1000/Math.max(w,h);
  const X=v=>((v-x0+pad)*S).toFixed(1),Y=v=>((y1-v+pad)*S).toFixed(1);
  const vbW=((w+pad*2)*S).toFixed(0),vbH=((h+pad*2)*S).toFixed(0);
  const paths={pl:[],dl:[],pt:[],mn:[]},dots={pl:[],dl:[],pt:[],mn:[]};
  for(const e of els){const c=e.status==="mounted"?"mn":e.status==="partial"?"pt":e.dlv?"dl":"pl";const xa=+e.x,ya=+e.y,xb=Number.isFinite(+e.x2)?+e.x2:xa,yb=Number.isFinite(+e.y2)?+e.y2:ya;
   if(xa<x0-pad||xa>x1+pad||ya<y0-pad||ya>y1+pad)continue;if(Math.abs(xb-xa)+Math.abs(yb-ya)<1)dots[c].push("M"+X(xa)+" "+Y(ya)+"h.01");else paths[c].push("M"+X(xa)+" "+Y(ya)+"L"+X(xb)+" "+Y(yb))}
  const r=Math.max(9,Math.min(16,Number(vbW)/70)),fs=(r*1.05).toFixed(1);
  const axes=gx.map(([k,v])=>'<line class="ax" x1="'+X(v)+'" y1="'+(r*2.4).toFixed(1)+'" x2="'+X(v)+'" y2="'+vbH+'"/><circle class="axc" cx="'+X(v)+'" cy="'+(r*1.2).toFixed(1)+'" r="'+r.toFixed(1)+'"/><text class="axt" x="'+X(v)+'" y="'+(r*1.2).toFixed(1)+'" font-size="'+fs+'" text-anchor="middle" dominant-baseline="central">'+esc(k)+'</text>').join("")+
   gy.map(([k,v])=>'<line class="ax" x1="'+(r*2.4).toFixed(1)+'" y1="'+Y(v)+'" x2="'+vbW+'" y2="'+Y(v)+'"/><circle class="axc" cx="'+(r*1.2).toFixed(1)+'" cy="'+Y(v)+'" r="'+r.toFixed(1)+'"/><text class="axt" x="'+(r*1.2).toFixed(1)+'" y="'+Y(v)+'" font-size="'+fs+'" text-anchor="middle" dominant-baseline="central">'+esc(k)+'</text>').join("");
  return'<svg class="rp-plan-svg" viewBox="0 0 '+vbW+' '+vbH+'" role="img" aria-label="План монтажной схемы">'+axes+["pl","dl","pt","mn"].map(c=>(paths[c].length?'<path class="el '+c+'" d="'+paths[c].join("")+'"/>':"")+(dots[c].length?'<path class="el dot '+c+'" d="'+dots[c].join("")+'"/>':"")).join("")+'</svg>'
 }
 function esc(v){return String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]))}

 window.irReportDesign={css:CSS,build,planSvg};
})();
