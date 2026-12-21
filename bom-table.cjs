'use strict';
// Offline readers for the two native JLCEDA Pro BOM exports. XLSX support
// intentionally accepts a single, literal-valued sheet, not Excel formulas.
const fs=require('node:fs'),path=require('node:path'),z=require('node:zlib');
const MiB=1024*1024;
function ensure(ok,message){if(!ok)throw Error(message)}
function fileBytes(file,max=12*MiB){
 const s=fs.lstatSync(file);
 ensure(s.isFile()&&!s.isSymbolicLink()&&s.size>0&&s.size<=max,'请使用非空普通文件，大小不超过 '+max/MiB+' MiB。');
 const bytes=fs.readFileSync(file);
 ensure(bytes.length===s.size,'文件在读取过程中发生变化。');
 return bytes;
}
function decode(b){
 const enc=b[0]===255&&b[1]===254?'utf-16le':b[0]===254&&b[1]===255?'utf-16be':'utf-8';
 const t=new TextDecoder(enc,{fatal:true}).decode(b);
 ensure(!t.includes('\0'),'请提供 UTF-8 或带有字节序标记的 UTF-16 表格。');
 return t;
}
function csv(text){
 const sep=text.split(/\r?\n/,1)[0].includes('\t')?'\t':',';
 const rows=[];let row=[],value='',quoted=false,end=false;
 for(let i=0;i<=text.length;i++){
  const c=i===text.length?'\n':text[i];
  if(quoted){
   if(c==='"'){
    if(text[i+1]==='"'){value+='"';i++}
    else {quoted=false;end=true}
   }else value+=c;
  }else if(c===sep||c==='\r'||c==='\n'){
   ensure(row.length<64,'列数超过 64。');row.push(value.trim());value='';end=false;
   if(c!==sep){
    if(c==='\r'&&text[i+1]==='\n')i++;
    if(row.some(Boolean))rows.push(row);
    row=[];ensure(rows.length<=10001,'数据行超过 10000。');
   }
  }else if(c==='"'&&!value&&!end)quoted=true;
  else {ensure(!end&&c!=='"','表格引号不配对。');value+=c}
  ensure(value.length<=65536,'单元格过长。');
 }
 ensure(!quoted,'表格缺少结束引号。');return rows;
}
const invalid='仅支持嘉立创直接导出的单页值表。请重新导出原生 CSV 或 XLSX。';
function check(ok){ensure(ok,invalid)}
// Read only the four XML members in memory. Never extract paths, follow
// relationships outside the package, or evaluate macros and formulas.
function xmlFiles(buf){
 const n=buf.length-22;
 check(n>=0&&buf.readUInt32LE(n)===0x06054b50&&!buf.readUInt16LE(n+20)&&!buf.readUInt32LE(n+4));
 const count=buf.readUInt16LE(n+10),begin=buf.readUInt32LE(n+16);
 check(count>0&&count<=128&&count===buf.readUInt16LE(n+8)&&begin+buf.readUInt32LE(n+12)===n);
 const files=new Map();let pos=begin,total=0;
 for(let i=0;i<count;i++){
  check(pos+46<=n&&buf.readUInt32LE(pos)===0x02014b50);
  const u=k=>buf.readUInt16LE(pos+k),v=k=>buf.readUInt32LE(pos+k);
  const at=v(42),len=u(28),packed=v(20),size=v(24),crc=v(16),method=u(10);
  const next=pos+46+len+u(30)+u(32);
  check(next<=n&&at+30<=begin&&(method===0||method===8)&&!(u(8)&1)&&!u(34));
  const name=buf.toString('utf8',pos+46,pos+46+len);
  check(!files.has(name)&&!/(?:vbaProject|externalLinks|\.bin$)/i.test(name));
  check(buf.readUInt32LE(at)===0x04034b50&&buf.readUInt16LE(at+8)===method&&buf.readUInt16LE(at+6)===u(8));
  const nameLen=buf.readUInt16LE(at+26),offset=at+30+nameLen+buf.readUInt16LE(at+28);
  check(offset+packed<=begin&&buf.toString('utf8',at+30,at+30+nameLen)===name);
  total+=size;check(total<=32*MiB&&size<=20*MiB);
  files.set(name,{offset,packed,size,method,crc});pos=next;
 }
 check(pos===n);
 return name=>{
  const r=files.get(name);check(r&&r.size);
  const slice=buf.subarray(r.offset,r.offset+r.packed);
  const data=r.method===8?z.inflateRawSync(slice,{maxOutputLength:r.size}):slice;
  check(data.length===r.size&&z.crc32(data)===r.crc);
  const doc=decode(data);check(!/<!|<f(?:\s|\/|>)/i.test(doc));return doc;
 };
}
function unescapeXML(t){
 check(t.length<=65536&&!/[<>]/.test(t)&&!t.replace(/&(?:amp|lt|gt|apos|quot|#x[0-9a-fA-F]+|#[0-9]+);/g,'').includes('&'));
 return t.replace(/&([^;]+);/g,(_,s)=>s[0]==='#'?String.fromCodePoint(Number(s[1]==='x'?'0'+s.slice(1):s.slice(1))):({amp:'&',lt:'<',gt:'>',apos:"'",quot:'"'})[s]);
}
function attribute(attrs,key){
 const m=attrs.match(new RegExp('(?:^|\\s)'+key+'="([^"]*)"'));return m?.[1];
}
function blocks(text,re,handle){
 let prev=0;
 for(const m of text.matchAll(re)){
  check(!text.slice(prev,m.index).trim());handle(m);prev=m.index+m[0].length;
 }
 check(!text.slice(prev).trim());
}
function xlsx(buf){
 const extract=xmlFiles(buf);
 const sheets=extract('xl/workbook.xml').match(/<sheet\s[^>]*>/g)||[];
 check(sheets.length===1&&!/hidden/i.test(sheets[0]));
 const rel=extract('xl/_rels/workbook.xml.rels').match(/<Relationship\s[^>]*>/g)||[];
 const id=attribute(sheets[0],'r:id'),links=rel.filter(t=>attribute(t,'Id')===id);
 check(id&&links.length===1&&attribute(links[0],'Target')==='worksheets/sheet1.xml');
 const strings=[],shared=extract('xl/sharedStrings.xml').match(/<sst\b[^>]*>([\s\S]*)<\/sst>/);
 check(shared);
 blocks(shared[1],/<si>([\s\S]*?)<\/si>/g,([,v])=>{
  const q=v.match(/^<t(?:\s+xml:space="preserve")?>([^<]*)<\/t>$/);
  check((q||v==='<t/>')&&strings.length<200000);strings.push(unescapeXML(q?q[1]:'').trim());
 });
 const doc=extract('xl/worksheets/sheet1.xml'),body=doc.match(/<sheetData>([\s\S]*)<\/sheetData>/);
 check(body&&!/<mergeCells\b|hidden="(?:1|true)"|<sheetData>[\s\S]*?<sheetData>/.test(doc));
 const rows=[];let last=0;
 blocks(body[1],/<row\b([^>]*)>([\s\S]*?)<\/row>/g,([,attrs,cells])=>{
  const rowNumber=Number(attribute(attrs,'r'));check(Number.isInteger(rowNumber)&&rowNumber>last&&rowNumber<=10003);
  last=rowNumber;const row=[];
  blocks(cells,/<c\b([^>]*)><v>([^<]*)<\/v><\/c>/g,([,head,val])=>{
   const ref=attribute(head,'r')?.match(/^([A-Z]{1,2})([1-9]\d*)$/);
   check(ref&&Number(ref[2])===rowNumber);
   const col=[...ref[1]].reduce((a,c)=>a*26+c.charCodeAt(0)-64,0)-1;
   check(col>=row.length&&col<64);while(row.length<col)row.push('');
   const type=attribute(head,'t')||'n';
   if(type==='s'){check(/^\d+$/.test(val)&&Number(val)<strings.length);row.push(strings[Number(val)])}
   else {check(type==='n'&&/^\d+(?:\.\d+)?$/.test(val));row.push(val)}
  });
  if(row.some(Boolean))rows.push(row);
 });
 for(const r of rows)while(r.length<rows[0].length)r.push('');
 return rows;
}
function table(file){
 const ext=path.extname(file).toLowerCase();
 ensure(['.csv','.tsv','.xlsx'].includes(ext),'表格仅支持 .csv、.tsv 及嘉立创原生 .xlsx。');
 const b=fileBytes(file),lines=ext==='.xlsx'?xlsx(b):csv(decode(b));
 ensure(lines.length>=2&&lines.length<=10001&&lines.every(r=>r.length===lines[0].length),'表格缺少数据或每行列数不一致。');
 ensure(!lines.some(r=>r.some(s=>/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(s))),'单元格含控制字符。');
 return lines;
}
module.exports={fileBytes,table,csv,xlsx};
