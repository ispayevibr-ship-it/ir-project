"use strict";
/*
 * Пароль на PDF (инженер 02.12.2026: «когда выгружаешь ставишь пароль в пдф и html»).
 * Стандартная защита PDF 2.0, AES-256 (V5/R6): без пароля файл не открывается ни в одной читалке, пароль — любыми
 * буквами, и русскими (UTF-8). PDF печатает программа (Chromium: объекты подряд, прямой /Length, обычная таблица xref) —
 * файл разбирается по объектам, каждая строка и каждый поток шифруются, таблица и трейлер пишутся заново.
 */
const crypto=require("node:crypto");

function hash6(pw,salt,udata){
 let K=crypto.createHash("sha256").update(Buffer.concat([pw,salt,udata])).digest(),E=null;
 for(let i=0;i<64||E[E.length-1]>i-32;i++){
  const K1=Buffer.concat(Array(64).fill(Buffer.concat([pw,K,udata])));
  const c=crypto.createCipheriv("aes-128-cbc",K.subarray(0,16),K.subarray(16,32));c.setAutoPadding(false);
  E=Buffer.concat([c.update(K1),c.final()]);
  let s=0;for(let j=0;j<16;j++)s+=E[j];
  K=crypto.createHash(["sha256","sha384","sha512"][s%3]).update(E).digest();
 }
 return K.subarray(0,32);
}
const aesNoPad=(key,data,ecb)=>{const c=ecb?crypto.createCipheriv("aes-256-ecb",key,null):crypto.createCipheriv("aes-256-cbc",key,Buffer.alloc(16));c.setAutoPadding(false);return Buffer.concat([c.update(data),c.final()])};
const pwBytes=p=>Buffer.from(String(p||"").normalize("NFKC"),"utf8").subarray(0,127);

function securityDict(password,P){
 const fk=crypto.randomBytes(32),up=pwBytes(password),op=crypto.randomBytes(32);
 const uv=crypto.randomBytes(8),uk=crypto.randomBytes(8),U=Buffer.concat([hash6(up,uv,Buffer.alloc(0)),uv,uk]);
 const UE=aesNoPad(hash6(up,uk,Buffer.alloc(0)),fk);
 const ov=crypto.randomBytes(8),ok=crypto.randomBytes(8),O=Buffer.concat([hash6(op,ov,U),ov,ok]);
 const OE=aesNoPad(hash6(op,ok,U),fk);
 const perms=Buffer.alloc(16);perms.writeInt32LE(P,0);perms.writeUInt32LE(0xffffffff,4);perms.write("Tadb",8,"latin1");crypto.randomBytes(4).copy(perms,12);
 const h=b=>"<"+b.toString("hex")+">";
 return{fk,dict:`<</Filter/Standard/V 5/R 6/Length 256/CF<</StdCF<</AuthEvent/DocOpen/CFM/AESV3/Length 32>>>>/StmF/StdCF/StrF/StdCF/O ${h(O)}/U ${h(U)}/OE ${h(OE)}/UE ${h(UE)}/Perms ${h(aesNoPad(fk,perms,true))}/P ${P}/EncryptMetadata true>>`}
}
const enc=(fk,data)=>{const iv=crypto.randomBytes(16),c=crypto.createCipheriv("aes-256-cbc",fk,iv);return Buffer.concat([iv,c.update(data),c.final()])};

// Строки в словаре объекта: (литеральные) и <шестнадцатеричные> → <зашифрованные>.
function encStrings(s,fk){
 let out="",i=0;const n=s.length;
 while(i<n){const ch=s[i];
  if(ch==="("){let depth=1,j=i+1;const bytes=[];
   while(j<n&&depth){const c=s[j];
    if(c==="\\"){const d=s[j+1];const map={n:10,r:13,t:9,b:8,f:12,"(":40,")":41,"\\":92};
     if(d in map){bytes.push(map[d]);j+=2}
     else if(/[0-7]/.test(d)){let k=j+1,o="";while(k<n&&o.length<3&&/[0-7]/.test(s[k]))o+=s[k++];bytes.push(parseInt(o,8)&255);j=k}
     else if(d==="\r"){j+=s[j+2]==="\n"?3:2}else if(d==="\n"){j+=2}else{j+=2;if(d!==undefined)bytes.push(d.charCodeAt(0))}
     continue}
    if(c==="(")depth++;else if(c===")"){depth--;if(!depth){j++;break}}
    bytes.push(c.charCodeAt(0)&255);j++}
   out+="<"+enc(fk,Buffer.from(bytes)).toString("hex")+">";i=j;continue}
  if(ch==="<"&&s[i+1]!=="<"&&(i===0||s[i-1]!=="<")){const j=s.indexOf(">",i);let hx=s.slice(i+1,j).replace(/\s+/g,"");if(hx.length%2)hx+="0";
   out+="<"+enc(fk,Buffer.from(hx,"hex")).toString("hex")+">";i=j+1;continue}
  if(ch==="<"&&s[i+1]==="<"){out+="<<";i+=2;continue}
  out+=ch;i++}
 return out
}

function encryptPdf(input,password,{P=-1852}={}){
 const buf=Buffer.from(input),s=buf.toString("latin1");
 if(!password)return buf;
 if(/\/Encrypt\b/.test(s))throw Error("PDF уже зашифрован");
 const {fk,dict}=securityDict(password,P);
 const objs=[],re=/(\d+)\s+(\d+)\s+obj\b/g;let m,maxNum=0;
 while((m=re.exec(s))){
  const num=+m[1],gen=+m[2];let pos=m.index+m[0].length;
  const st=s.indexOf("stream",pos),eo=s.indexOf("endobj",pos);if(eo<0)break;
  let body,stream=null;
  if(st>=0&&st<eo){
   body=s.slice(pos,st);const len=+((body.match(/\/Length\s+(\d+)(?!\s+\d+\s+R)/)||[])[1]);
   let start=st+6;if(s[start]==="\r")start++;if(s[start]==="\n")start++;
   if(!(len>=0))throw Error("PDF: поток без длины в объекте "+num);
   stream=buf.subarray(start,start+len);
   const end=s.indexOf("endobj",start+len);re.lastIndex=end+6;
  }else{body=s.slice(pos,eo);re.lastIndex=eo+6}
  objs.push({num,gen,body,stream});if(num>maxNum)maxNum=num;
 }
 const tm=s.slice(s.lastIndexOf("trailer")).match(/trailer\s*<<([\s\S]*?)>>\s*startxref/);if(!tm)throw Error("PDF: нет трейлера");
 const root=(tm[1].match(/\/Root\s+(\d+\s+\d+\s+R)/)||[])[1],info=(tm[1].match(/\/Info\s+(\d+\s+\d+\s+R)/)||[])[1];
 const encNum=maxNum+1,id=crypto.randomBytes(16).toString("hex");
 const parts=[Buffer.from("%PDF-1.7\n%\xe2\xe3\xcf\xd3\n","latin1")],off={};let size=parts[0].length;
 const push=b=>{parts.push(b);size+=b.length};
 for(const o of objs){off[o.num]=size;
  let body=encStrings(o.body,fk);
  if(o.stream){const e=enc(fk,o.stream);body=body.replace(/\/Length\s+\d+(?!\s+\d+\s+R)/,"/Length "+e.length);
   push(Buffer.from(`${o.num} ${o.gen} obj${body}stream\n`,"latin1"));push(e);push(Buffer.from("\nendstream\nendobj\n","latin1"))}
  else push(Buffer.from(`${o.num} ${o.gen} obj${body}endobj\n`,"latin1"))}
 off[encNum]=size;push(Buffer.from(`${encNum} 0 obj\n${dict}\nendobj\n`,"latin1"));
 const xref=size,total=encNum+1;let x=`xref\n0 ${total}\n0000000000 65535 f \n`;
 for(let i=1;i<total;i++)x+=off[i]!=null?String(off[i]).padStart(10,"0")+" 00000 n \n":"0000000000 65535 f \n";
 x+=`trailer\n<</Size ${total}${root?"/Root "+root:""}${info?"/Info "+info:""}/Encrypt ${encNum} 0 R/ID[<${id}><${id}>]>>\nstartxref\n${xref}\n%%EOF\n`;
 push(Buffer.from(x,"latin1"));
 return Buffer.concat(parts)
}
module.exports={encryptPdf};
