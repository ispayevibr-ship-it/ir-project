"use strict";
/* IR Project 1.12.565: понятные пояснения ошибок (инженер 07.12.2026: «сделай нормальные пояснения для ошибок» — окно
 * обновления показывало «Error invoking remote method 'update:check': Error: getaddrinfo ENOTFOUND api.github.com»).
 * Один переводчик на всю программу: технический текст ошибки → что случилось и что делать, по-русски; сам технический
 * текст остаётся под «Подробнее» (для чата с разработчиком).
 *   irErrorExplain(err, {what}) → {text, detail, known}   what: "update" | "server" | "claude" | "github" | "mail" | "file"
 *   irErrText(err, opts)        → только понятный текст (строка) — для мест, где показывается строка
 *   irErrorBox(err, opts)       → элемент: понятный текст + раскрывающееся «Подробнее»
 *   irErrorSplit(message)       → для готовой строки «Не удалось вернуть: Error: …»: {prefix, raw} или null
 * Подключён во всех окнах (tabs-shell.html, index.html) раньше ir-dialog-guard.js: alert() переводит сообщения сам,
 * а текст ошибок, вставленный страницей прямо в окно, заменяется наблюдателем ниже.
 */
(()=>{
 if(window.irErrorExplain)return;
 const IPC=/Error invoking remote method '[^']*':\s*/g;
 const CLASS=/^(?:(?:Uncaught\s+)?(?:Error|TypeError|RangeError|SyntaxError|ReferenceError|FetchError|AbortError|SystemError|HttpError|DOMException|QuotaExceededError)\s*:\s*)+/;
 const strip=s=>String(s||"").replace(IPC,"").replace(CLASS,"").trim();
 const rawOf=err=>{
  if(err==null)return"";
  if(typeof err==="string")return err;
  const m=err.message??err.error??err.reason;
  let s=typeof m==="string"?m:(m&&typeof m.message==="string"?m.message:"");
  if(!s){try{s=String(err)}catch{s=""}}
  if(s==="[object Object]"){try{s=JSON.stringify(err)}catch{}}
  const code=err.code&&!String(s).includes(String(err.code))?" ("+err.code+")":"";
  return s+code
 };
 const hostIn=s=>(String(s).match(/(?:ENOTFOUND|EAI_AGAIN|ECONNREFUSED|ETIMEDOUT|ECONNRESET|EHOSTUNREACH|ENETUNREACH)\s+([\w.-]+\.[a-z]{2,}|\d+\.\d+\.\d+\.\d+)/i)||String(s).match(/https?:\/\/([^/\s:'"]+)/i)||[])[1]||"";
 function whereName(host,what){
  const h=String(host).toLowerCase();
  if(/github|githubusercontent/.test(h))return what==="update"?"сервер обновлений (GitHub)":"GitHub";
  if(/a-ts\.kz|212\.116\.233\.54/.test(h))return"сервер фирмы a-ts.kz";
  if(/anthropic|claude\.ai/.test(h))return"Claude";
  if(/smtp|imap|mail|yandex|gmail/.test(h))return"почтовый сервер";
  if(what==="update")return"сервер обновлений";
  if(what==="server")return"сервер фирмы a-ts.kz";
  if(what==="claude")return"Claude";
  if(what==="github")return"GitHub";
  if(what==="mail")return"почтовый сервер";
  return h?"сервер «"+h+"»":"сервер"
 }
 const http=s=>{const m=String(s).match(/\b(?:HTTP(?:\/[\d.]+)?|status(?:\s*code)?|статус|код ответа)\s*:?\s*(\d{3})\b/i)||String(s).match(/\b(\d{3})\s*(?:Unauthorized|Forbidden|Not Found|Bad Gateway|Service Unavailable|Gateway Time-?out|Internal Server Error|Too Many Requests|Bad Request|Payment Required)\b/i)||String(s).match(/^(\d{3})(?=\s*[:\-]?\s*[A-Za-z{])/);return m?Number(m[1]):0};
 // Ответ сервера по коду, когда текст сам ничего не говорит.
 function byCode(code,s,w){
  const W=whereName(hostIn(s),w),Wc=W[0].toUpperCase()+W.slice(1);
  if(code===401)return w==="server"||/a-ts\.kz|pocketbase/i.test(s)?"Сервер фирмы не принял вход: пароль изменён или сеанс устарел. Выйдите и войдите в учётную запись сервера заново.":"Ключ доступа не подходит или устарел. Откройте настройки и введите ключ заново.";
  if(code===402)return"На аккаунте Claude закончился оплаченный объём. Проверьте подписку Claude.";
  // 403 без ключа — у проверки обновлений ключа нет: это лимит GitHub на запросы без входа с одного адреса интернета (60 в час),
  // а не «права ключа» (инженер 13.12.2026, снимок «update:check: HTTP 403»).
  if(code===403&&(w==="update"||/update:(?:check|download)/.test(s)))return"GitHub временно ограничил проверки обновлений с вашего адреса интернета (не больше 60 в час). Повторите примерно через час.";
  if(code===403)return w==="server"?"На сервере фирмы у вашей роли нет права на это действие. Обратитесь к администратору.":"Доступ запрещён: у ключа нет нужных прав. Проверьте ключ в настройках.";
  if(code===404)return w==="update"?"На сервере обновлений не найден файл новой версии — выпуск ещё загружается. Повторите через несколько минут.":"Нужный файл не найден на сервере. Повторите позже; если повторяется — напишите в чат программы.";
  if(code===408)return Wc+" слишком долго не отвечает. Повторите позже.";
  if(code===413)return"Файл слишком большой для отправки. Уменьшите его (разбейте PDF на части) и повторите.";
  if(code===429)return/github/i.test(s)||w==="github"||w==="update"?"GitHub временно ограничил число запросов с этого компьютера. Повторите примерно через час.":"Исчерпан лимит запросов. Подождите и повторите позже.";
  if(code===529)return"Claude сейчас перегружен. Подождите несколько минут и повторите.";
  if(code>=500)return Wc+" временно не работает. Повторите через несколько минут.";
  return""
 }
 // Порядок важен: первое совпадение побеждает.
 const RULES=[
  [/No handler registered|не зарегистр/i,()=>"Эта функция заработает после перезапуска программы: закройте IR Project и откройте снова (обновление уже установлено)."],
  [/Object has been destroyed|WebContents.*destroyed|Render frame was disposed/i,()=>"Окно закрылось, пока выполнялось действие. Повторите его."],
  [/ENOTFOUND|EAI_AGAIN|getaddrinfo|ERR_NAME_NOT_RESOLVED|ERR_INTERNET_DISCONNECTED|ERR_NETWORK_CHANGED|ERR_NETWORK_IO_SUSPENDED|ENETUNREACH|EHOSTUNREACH|ERR_ADDRESS_UNREACHABLE|Failed to fetch|NetworkError|network error|net::ERR_CONNECTION_FAILED/i,
   (s,w)=>"Нет связи с интернетом: "+whereName(hostIn(s),w)+" недоступен. Проверьте, что компьютер подключён к интернету (откройте любой сайт в браузере), и нажмите «Повторить». Если интернет есть — возможно, сайт закрыт сетью предприятия или антивирусом."],
  [/ECONNREFUSED|ERR_CONNECTION_REFUSED/i,(s,w)=>whereName(hostIn(s),w)[0].toUpperCase()+whereName(hostIn(s),w).slice(1)+" не принимает подключение — он выключен или перезагружается. Повторите через несколько минут."],
  [/ETIMEDOUT|ESOCKETTIMEDOUT|timed?\s*out|timeout|ERR_TIMED_OUT|AbortError|aborted due to timeout|превышено время/i,(s,w)=>whereName(hostIn(s),w)[0].toUpperCase()+whereName(hostIn(s),w).slice(1)+" слишком долго не отвечает. Скорее всего, медленный или пропадающий интернет. Повторите позже."],
  [/ECONNRESET|socket hang up|EPIPE|ERR_CONNECTION_RESET|ERR_CONNECTION_CLOSED|ERR_EMPTY_RESPONSE|premature close|other side closed/i,()=>"Связь прервалась во время передачи. Проверьте интернет и повторите."],
  [/ERR_PROXY|tunneling socket|407 Proxy/i,()=>"Подключение не пропускает прокси-сервер сети. Проверьте настройки прокси или подключитесь к другой сети."],
  [/CERT_|certificate|self[- ]signed|UNABLE_TO_VERIFY|ERR_SSL|SSL routines|EPROTO/i,()=>"Не удалось проверить защищённое соединение. Проверьте, что на компьютере верные дата и время; если верные — защищённое соединение может перехватывать антивирус или сеть предприятия."],
  [/sha512|checksum|integrity|hash mismatch|контрольн/i,()=>"Файл скачался повреждённым (связь прерывалась). Нажмите «Повторить» — он скачается заново."],
  [/ENOSPC|no space left|not enough space|disk full/i,()=>"На диске не хватает места. Освободите место (удалите ненужные файлы, очистите «Загрузки» или корзину Windows) и повторите."],
  [/EBUSY|resource busy|locked|being used by another process|EEXIST.*lock/i,()=>"Файл открыт в другой программе (Excel, Word, просмотр PDF). Закройте его там и повторите."],
  [/EACCES|EPERM|access is denied|operation not permitted|permission denied|отказано в доступе/i,()=>"Нет доступа к файлу или папке: файл открыт в другой программе, папка защищена от записи или антивирус блокирует запись. Закройте файл в других программах и повторите; если не помогло — выберите другую папку (например, «Документы»)."],
  [/EROFS|read-only file system/i,()=>"Диск или папка только для чтения. Выберите другую папку для сохранения."],
  [/ENOENT|no such file|cannot find (?:the )?(?:file|path)|не найден файл/i,()=>"Файл или папка не найдены — их переместили, переименовали или удалили. Выберите файл заново."],
  [/EISDIR|ENOTDIR/i,()=>"Вместо файла выбрана папка (или наоборот). Выберите нужный файл."],
  [/ENAMETOOLONG|path too long/i,()=>"Слишком длинный путь к файлу. Сохраните в папку ближе к корню диска (например, C:\\IR) или укоротите имя."],
  [/QuotaExceeded|quota/i,()=>"Хранилище программы переполнено. Закройте лишние вкладки и повторите; если повторяется — освободите место на диске."],
  [/out of memory|Array buffer allocation failed|allocation failed|heap/i,()=>"Компьютеру не хватило памяти. Закройте лишние вкладки и программы и повторите."],
  [/overloaded_error|Overloaded/,()=>"Claude сейчас перегружен. Подождите несколько минут и повторите."],
  [/usage limit|rate[_ ]?limit|too many requests|limit reached|API rate limit/i,(s,w)=>/github/i.test(s)||w==="github"||w==="update"?"GitHub временно ограничил число запросов с этого компьютера. Повторите примерно через час.":"Исчерпан лимит запросов Claude. Подождите (лимит восстанавливается через несколько часов) и повторите."],
  [/credit balance|billing_error|payment required/i,()=>"На аккаунте Claude закончился оплаченный объём. Проверьте подписку Claude."],
  [/not logged in|please (?:run )?\/?login|invalid api key|authentication_error|x-api-key|OAuth token|войдите/i,()=>"Claude не подключён: вход в аккаунт устарел. Откройте «Настройки ИИ» и войдите в Claude заново."],
  [/Bad credentials|Unauthorized|Failed to authenticate|invalid (?:token|credentials)/i,(s,w)=>w==="server"||/a-ts\.kz|pocketbase/i.test(s)?"Сервер фирмы не принял вход: пароль изменён или сеанс устарел. Выйдите и войдите в учётную запись сервера заново.":"Ключ доступа не подходит или устарел. Откройте настройки и введите ключ заново."],
  [/Forbidden/,(s,w)=>byCode(403,s,w)],
  [/Not Found/,(s,w)=>byCode(404,s,w)],
  [/Bad Gateway|Service Unavailable|Internal Server Error|Gateway Time/i,(s,w)=>byCode(502,s,w)],
  [/Unexpected token|Unexpected end of JSON|is not valid JSON|JSON\.parse|invalid json/i,()=>"Получен испорченный ответ или файл (обычно из-за прерванной связи). Повторите."],
  [/spawn .*ENOENT|claude(?:\.exe)? .*not found|command not found/i,()=>"Не найдена нужная программа на компьютере (например, Claude Code). Проверьте, что она установлена."]
 ];
 // ENOENT при запуске программы — не «файл не найден»: правило «spawn» должно идти раньше.
 RULES.unshift(RULES.pop());
 const CYR=/[а-яё]/i;
 function explain(err,opts){
  const o=opts||{},w=o.what||"";
  const raw=rawOf(err),core=strip(raw);
  if(!core)return{text:o.fallback||"Что-то пошло не так. Повторите действие.",detail:raw,known:false};
  // Своё русское сообщение программы без технических слов — как есть (числа в нём — не коды ошибок).
  if(CYR.test(core)&&!RAW_START.test(core)&&!QUICK.test(core)&&!http(core))return{text:core,detail:raw!==core?raw:"",known:false};
  for(const [re,say] of RULES)if(re.test(core))return{text:say(core,w),detail:raw,known:true};
  const code=http(core),c=code&&byCode(code,core,w);
  if(c)return{text:c,detail:raw,known:true};
  // Своё русское сообщение программы — показываем как есть, без технической приставки.
  if(CYR.test(core))return{text:core,detail:raw!==core?raw:"",known:false};
  return{text:"Произошла непредвиденная ошибка. Повторите действие; если повторяется — напишите в чат программы и приложите текст из «Подробнее».",detail:raw,known:false}
 }
 // Где в готовой строке начинается технический текст: «Не удалось вернуть: Error invoking…».
 const RAW_START=/Error invoking remote method|(?:^|[\s(:])(?:Uncaught\s+)?(?:Error|TypeError|RangeError|SyntaxError|ReferenceError|FetchError|AbortError|DOMException):\s|getaddrinfo|\b(?:ENOTFOUND|EAI_AGAIN|ECONNREFUSED|ECONNRESET|ETIMEDOUT|ESOCKETTIMEDOUT|EACCES|EPERM|EBUSY|ENOSPC|ENOENT|EROFS|EPIPE|EHOSTUNREACH|ENETUNREACH)\b|net::ERR_|socket hang up|Failed to fetch|Bad credentials|No handler registered|Object has been destroyed|Unexpected token|Unexpected end of JSON|Request failed with status|HTTP \d{3}|status code \d{3}/;
 function split(message){
  const s=String(message??"");
  const m=RAW_START.exec(s);if(!m)return null;
  let at=m.index;if(/^[\s(:]/.test(m[0]))at+=1;
  const before=s.slice(0,at);
  // Начало предложения, в котором стоит ошибка (до двоеточия-разделителя).
  const cut=Math.max(before.lastIndexOf(": "),before.lastIndexOf(" — "));
  const prefix=(cut>=0?before.slice(0,cut):before).replace(/[\s:—(-]+$/,"").trim();
  let raw=s.slice(cut>=0?cut+(before[cut]===":"?2:3):0).trim();
  // Хвост в скобках или после точки на новой строке оставляем ошибке.
  return{prefix,raw}
 }
 const sentence=s=>{s=String(s||"").trim();return s&&!/[.!?…»)]$/.test(s)?s+".":s};
 // Готовая строка с технической частью → понятная строка; без технической части — как есть.
 function friendly(message,opts){
  const sp=split(message);if(!sp)return{text:String(message??""),detail:"",known:false,raw:false};
  const e=explain(sp.raw,opts);
  return{text:(sp.prefix?sentence(sp.prefix)+" ":"")+e.text,detail:e.detail||sp.raw,known:e.known,raw:true}
 }
 // Строка без технического начала: русская — как есть, латиница (сырой текст ошибки) — переводим.
 const textOf=(err,opts)=>{
  if(typeof err!=="string")return explain(err,opts).text;
  const f=friendly(err,opts);if(f.raw)return f.text;
  return !err.trim()||CYR.test(err)?err:explain(err,opts).text
 };
 const CSS=".ir-err-more{margin:6px 0 14px;font-size:12px;color:#6b7684}.ir-err-more summary{cursor:pointer;width:max-content;color:#5b6676;user-select:none}.ir-err-more summary:hover{color:#1769e0}.ir-err-more code{display:block;margin-top:5px;padding:7px 9px;border-radius:7px;background:#f3f5f8;color:#3c4654;font:11px/1.45 Consolas,'Cascadia Mono',monospace;white-space:pre-wrap;overflow-wrap:anywhere;user-select:text;max-height:140px;overflow:auto}html.dark .ir-err-more code,body.dark .ir-err-more code{background:#1d2633;color:#c9d3df}.ir-notice .ir-err-more{margin-bottom:0}";
 function ensureCss(doc){
  doc=doc||document;
  if(!doc.head||doc.getElementById("irErrCss"))return;
  const st=doc.createElement("style");st.id="irErrCss";st.textContent=CSS;doc.head.append(st)
 }
 // «Подробнее» с техническим текстом. Пустая строка — ничего.
 function moreBox(detail,doc){
  doc=doc||document;if(!detail)return null;ensureCss(doc);
  const d=doc.createElement("details");d.className="ir-err-more";d.dataset.irRaw="";
  const s=doc.createElement("summary");s.textContent="Подробнее";
  const c=doc.createElement("code");c.textContent=String(detail);
  d.append(s,c);return d
 }
 function box(err,opts){
  const o=opts||{},doc=o.document||document;
  const e=typeof err==="string"?friendly(err,o):explain(err,o);
  const wrap=doc.createElement("div");wrap.className="ir-err";
  const p=doc.createElement("div");p.className="ir-err-text";p.textContent=(o.prefix?sentence(o.prefix)+" ":"")+e.text;
  wrap.append(p);const more=moreBox(e.detail,doc);if(more)wrap.append(more);
  return wrap
 }
 window.irErrorExplain=explain;
 window.irErrorFriendly=friendly;
 window.irErrorSplit=split;
 window.irErrText=textOf;
 window.irErrorBox=box;
 window.irErrorMore=moreBox;
 // Страницы, которые сами вставляют текст ошибки в окно (строка состояния, карточка), — заменяем на понятный.
 // Полный технический текст остаётся во всплывающей подсказке.
 const QUICK=/Error invoking remote method|getaddrinfo|ENOTFOUND|EAI_AGAIN|ECONNREFUSED|ECONNRESET|ETIMEDOUT|net::ERR_|socket hang up|EACCES|EPERM|EBUSY|ENOSPC|Bad credentials|No handler registered|Object has been destroyed/;
 const SKIP="textarea,input,pre,code,script,style,[contenteditable],[data-ir-raw],.ir-err-more,.ai-chat-msg,.chat-msg,.team-chat-msg";
 function fixNode(t){
  const v=t.nodeValue;if(!v||!QUICK.test(v))return;
  const el=t.parentElement;if(!el||el.closest?.(SKIP))return;
  const f=friendly(v);if(!f.raw||f.text===v)return;
  t.nodeValue=f.text;
  if(f.detail&&!el.title)el.title="Подробнее: "+f.detail
 }
 function scan(node){
  if(!node)return;
  if(node.nodeType===3){fixNode(node);return}
  if(node.nodeType!==1||!QUICK.test(node.textContent||""))return;
  const tw=document.createTreeWalker(node,NodeFilter.SHOW_TEXT);let t;
  while((t=tw.nextNode()))fixNode(t)
 }
 function watch(){
  if(!window.MutationObserver||!document.body)return;
  const mo=new MutationObserver(list=>{
   for(const m of list){
    if(m.type==="characterData")fixNode(m.target);
    else for(const n of m.addedNodes)scan(n)
   }
  });
  mo.observe(document.body,{childList:true,subtree:true,characterData:true});
  scan(document.body)
 }
 if(typeof document!=="undefined"&&document.addEventListener){
  if(document.body)watch();else document.addEventListener("DOMContentLoaded",watch,{once:true})
 }
})();
