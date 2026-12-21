'use strict';
// All codes below are artificial test labels. No catalogue or live order is used.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const z=require('node:zlib'),{spawnSync}=require('node:child_process');
const {audit,checkBoard,human}=require('./bom-check.cjs'),{csv,xlsx,table}=require('./bom-table.cjs');
function part(id,value,code,mpn,pos,neg,fp='TEST P2'){
 return {props:{Designator:id,Value:value,Manufacturer:'TEST','Manufacturer Part':mpn,'Supplier Part':code,FootprintName:fp},
  pinInfoMap:{1:{number:'1',net:pos},2:{number:'2',net:neg}}};
}
const raw={components:{
 a:part('R1','10k','C900011','TEST-10K','VIN','A'),
 b:part('R2','20k','C900022','TEST-20K','A','GND'),
 c:part('C1','100nF','C900033','TEST-100N','VIN','GND','TEST P1'),
 d:part('C2','0.1uF','C900033','TEST-100N','A','GND','TEST P1'),
 e:part('R9','2k','C900099','TEST-DNP','VIN','GND'),
 f:part('R10','1M','C900010','TEST-EXCLUDED','VIN','GND')
}};
raw.components.e.props.DNP='yes';raw.components.f.props['Add into BOM']='no';
// Keep the analytical fixture independent from the separate exclusion check.
raw.components.f.props.DNP='yes';
const hdr=['Quantity','Designator','Footprint','Value','Manufacturer Part','Manufacturer','Supplier Part'];
const rows=[hdr,
 ['1','R1','TEST P2','10KΩ','TEST-10K','TEST','C900011'],
 ['1','R2','TEST P2','20000','TEST-20K','TEST','C900022'],
 ['2','C1,C2','TEST P1','100nF','TEST-100N','TEST','C900033']];
const cfg={rails:{VIN:3.3},ground:'GND',sleep:{VIN:3.3},meterNet:'VIN'};
const swap=structuredClone(rows);swap[1][1]='R2';swap[2][1]='R1';
const approx=(x,y)=>assert(Math.abs(x-y)<1e-7,x+' != '+y);
const asCSV=arr=>arr.map(r=>r.map(s=>'"'+s.replaceAll('"','""')+'"').join(',')).join('\r\n');
const asTab=arr=>Buffer.from('\ufeff'+arr.map(r=>r.join('\t')).join('\r\n'),'utf16le');
const env=v=>checkBoard(raw,v,cfg),base=env(rows);
assert.equal(base.expected,4);assert.equal(base.excluded,2);assert.deepEqual(base.issues,[]);
const omitted=structuredClone(raw);delete omitted.components.f.props.DNP;
assert.equal(checkBoard(omitted,rows).excluded,2);
const change=env(swap);
assert.deepEqual(change.issues.filter(v=>v.kind==='阻值').map(v=>v.ref),['R1','R2']);
approx(change.impact.beforeUA,110);approx(change.impact.afterUA,110);
const r1=change.impact.drops.find(t=>t.ref==='R1');approx(r1.beforeV,1.1);approx(r1.afterV,2.2);
const what=(i,j,v)=>{const q=structuredClone(rows);q[i][j]=v;return env(q)};
assert.equal(what(1,2,'P3').issues[0].kind,'板上封装');
assert(what(1,6,'C900022').issues.some(v=>v.kind==='立创编号'));
assert(what(1,4,'XX').issues.some(v=>v.kind==='订货型号'));
assert(what(3,3,'0.1µF').issues.length===0);
assert(what(3,3,'1µF').issues.filter(q=>q.kind==='容值').length===2);
assert(what(1,3,'?').issues.some(t=>t.kind==='阻值待核'));
assert(what(1,3,'0R').impact.unavailable);
approx(what(1,3,'100k').impact.afterUA,27.5);
assert.equal(what(3,0,'1').issues[0].kind,'行数量');
assert.throws(()=>what(2,0,'1.5'));
assert.throws(()=>what(3,1,'C1-C2'));
assert.throws(()=>env(rows.map(t=>[...t,t[6]])),/多列/);
const duplicate=env([...swap,rows[1]]);assert(duplicate.issues.some(v=>v.kind==='重复位号'));assert(duplicate.impact.unavailable);
assert(what(1,1,'R9').issues.some(v=>v.kind==='不装或不入表'));
assert(what(1,1,'R888').issues.some(v=>v.kind==='多余位号'));
assert(env(rows.slice(0,3)).issues.filter(v=>v.kind==='漏位号').length===2);
assert(what(1,6,'').issues.some(t=>t.kind==='立创编号'));
assert(what(1,5,'').issues.some(t=>t.kind==='品牌待核'));
assert(checkBoard(raw,swap,{...cfg,overrides:{R1:'1'}}).impact.unavailable);
assert(checkBoard(raw,swap,{}).impact.unavailable);
assert(checkBoard(raw,swap).impact===null);
assert(env(rows.map((r,i)=>r.concat(!i?'Comment':i===1?'4K7':''))).issues.some(t=>t.kind==='阻值待核'));
assert.deepEqual(csv(asCSV(rows)),rows);
assert.deepEqual(csv('a,b\r\n"X,""Y""",2\r\n'),[['a','b'],['X,"Y"','2']]);
assert.throws(()=>csv('a,b\n"bad,123'));assert.throws(()=>csv('a,b\n"x"bad,2'));

// A minimal in-memory package for literal cell, relationship and CRC tests.
function tiny(entries,method=8){
 const loc=[],dir=[];let offset=0;
 for(const [name,data]of Object.entries(entries)){
  const file=Buffer.from(name),plain=Buffer.from(data),b=method?z.deflateRawSync(plain):plain;
  const h=Buffer.alloc(30),d=Buffer.alloc(46);
  h.writeUInt32LE(0x04034b50);h.writeUInt16LE(20,4);h.writeUInt16LE(method,8);h.writeUInt32LE(z.crc32(plain),14);h.writeUInt32LE(b.length,18);h.writeUInt32LE(plain.length,22);h.writeUInt16LE(file.length,26);
  d.writeUInt32LE(0x02014b50);h.copy(d,6,4);d.writeUInt32LE(offset,42);
  loc.push(h,file,b);dir.push(d,file);offset+=30+file.length+b.length;
 }
 const end=Buffer.alloc(22),count=Object.keys(entries).length;
 end.writeUInt32LE(0x06054b50);end.writeUInt16LE(count,8);end.writeUInt16LE(count,10);end.writeUInt32LE(Buffer.concat(dir).length,12);end.writeUInt32LE(offset,16);
 return Buffer.concat([...loc,...dir,end]);
}
const sheet='xl/worksheets/sheet1.xml',wb='xl/workbook.xml';
const pack={
 [wb]:'<workbook><sheets><sheet name="one" r:id="rId4"/></sheets></workbook>',
 'xl/_rels/workbook.xml.rels':'<Relationships><Relationship Id="rId4" Target="worksheets/sheet1.xml"/></Relationships>',
 'xl/sharedStrings.xml':'<sst><si><t>商品编号</t></si><si><t>数量</t></si><si><t>C900011</t></si><si><t>A&amp;B</t></si></sst>',
 [sheet]:'<worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c></row><row r="2"><c r="A2" t="s"><v>2</v></c><c r="B2"><v>1</v></c></row></sheetData></worksheet>'
};
for(const method of [0,8])assert.deepEqual(xlsx(tiny(pack,method)),[['商品编号','数量'],['C900011','1']]);
const broken=tiny(pack,0);broken[broken.indexOf('one')]=86;assert.throws(()=>xlsx(broken));
assert.throws(()=>xlsx(tiny({...pack,[sheet]:pack[sheet].replace('<v>1','<f>1</f><v>1')})));
assert.throws(()=>xlsx(tiny({...pack,[wb]:pack[wb].replace('</sheets>','<sheet name="two" r:id="rId5"/></sheets>')})));
assert.throws(()=>xlsx(tiny({...pack,[sheet]:pack[sheet].replace('B2','A2')})));
assert.throws(()=>xlsx(tiny({...pack,[sheet]:pack[sheet].replace('<v>2','<v>999')})));
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'senseq-order-'));
try{
 function file(name,text){const f=path.join(tmp,name);fs.writeFileSync(f,text,{flag:'wx'});return f}
 const design=file('t.enet',JSON.stringify(raw)),bom=file('t.csv',asTab(rows)),bad=file('swap.csv',asCSV(swap));
 const cond=file('cfg.json',JSON.stringify(cfg)),two=[design,bom,'--copies','2','--board',design,bom,'--extra','C900044','4'];
 assert.deepEqual(table(bom),rows);
 const cart=[['商品编号','数量'],['C900011','3'],['C900022','3'],['C900033','6'],['C900044','4']];
 const order=file('order.csv',asCSV(cart));
 const a=audit([...two,'--order',order]);assert(a.match);assert.equal(a.cart.units,16);
 assert.equal(audit([...two,'--order',file('short.csv',asCSV(cart.slice(0,-1)))]).cart.issues[0].kind,'少配');
 assert(audit([...two,'--order',file('repeat.csv',asCSV([...cart,cart[3]]))]).cart.issues.some(v=>v.kind==='合购表重复料号'));
 const high=structuredClone(cart);high[3][1]='10';
 assert.equal(audit([...two,'--order',file('more.csv',asCSV(high))]).cart.issues[0].kind,'多配');
 const wrong=audit([design,bad,'--config',cond,'--order',file('single.csv',asCSV([cart[0],...rows.slice(1).map(r=>[r[6],r[0]])]))]);
 assert(!wrong.match&&wrong.cart.issues.length===0&&human(wrong).includes('压降'));
 if(process.argv.includes('--show'))console.log('以下为合成数据，仅用于验证位号互换。\n'+human(wrong));
 const ambiguous=structuredClone(raw);ambiguous.components.a.props.Value='20k';
 const diff=file('alt.enet',JSON.stringify(ambiguous));
 const alt=structuredClone(rows);alt[1][3]='20k';
 assert(audit([design,bom,'--board',diff,file('alt.csv',asCSV(alt))]).cart.issues.some(v=>v.kind.includes('电气值')));
 assert.throws(()=>audit([design,bom,'--copies','0']));assert.throws(()=>audit([design,bom,'--invalid']));
 const cli=(...args)=>spawnSync(process.execPath,[path.join(__dirname,'bom-check.cjs'),...args],{encoding:'utf8',windowsHide:true,timeout:20000});
 assert.equal(cli(...two,'--order',order).status,0);assert.equal(cli(design,bad,'--config',cond).status,2);
 assert.equal(cli(design,order).status,1);assert.equal(JSON.parse(cli(design,bom,'--json').stdout).match,true);
}finally{
 for(const f of fs.readdirSync(tmp))fs.unlinkSync(path.join(tmp,f));
 fs.rmdirSync(tmp);
}
console.log('PASS BOM and order reconciliation, two resistor counterfactuals, grouped counts, alternate assemblies, XLSX/CSV and exit codes.');
