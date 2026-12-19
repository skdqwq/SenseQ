'use strict';
// No distribution of the vendor example. Supply the original project or its exported .enet.
const fs=require('node:fs'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const {source}=require('./review.cjs'),{audit}=require('./engine.js'),facts=require('./facts.json'),catalog=require('./catalog.json');
const file=process.argv[2],output=process.argv[3];
if(!file||!output)throw Error('node verify-wave.cjs 示例工程_快速入门.eprj2 out/wave.json');
const initial=crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const {raw,drc}=source(require('node:path').resolve(file)),verify=rails=>audit(raw,{rails},facts,catalog);
const observations=[];
for(const volts of [null,5,9]){
 const a=verify(volts?{VCC:volts}:{}),b=a.biases.find(q=>q.id==='U3'&&q.pin===3);
 assert.equal(a.items.length,33);assert(b);assert.equal(b.top,'R4');assert.equal(b.bottom,'R6');assert.equal(b.ratio,.5);assert.equal(b.required,8);
 for(const id of [b.top,b.bottom])assert.equal(a.items.find(i=>i.id===id).ohm,47000);
 assert.equal(b.bias,volts===null?null:volts/2);
 const pin=a.reports.find(v=>v.id==='U3-bias-3'),rail=a.reports.find(v=>v.id==='U3-op-rail');
 assert.equal(pin.status,!volts?'ask':volts===5?'risk':'ok');assert.equal(rail.status,!volts?'ask':'ok');
 assert.equal(a.items.find(v=>v.id==='U1').kind,'other');
 const legacy=a.ics.find(c=>c.id==='U4');assert(legacy.conflictPackage);
 observations.push({volts,reference:'VCC at U3.8, after D1. Not VCC_IN.',components:a.items.length,bias:b,result:pin.status,supplyResult:rail.status,counts:a.counts});
}
const after=crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');assert.equal(after,initial);
const out={scope:'只改变内部电压假设，没有改动原图或测量实物。不同客户端版本可能包含不同示例。',input:require('node:path').extname(file),initial,after,native:drc?{version:drc.cli.version,passed:drc.passed,issues:drc.issues.map(r=>r.rule)}:null,observations};
fs.mkdirSync(require('node:path').dirname(output),{recursive:true});fs.writeFileSync(output,JSON.stringify(out,null,2)+'\n',{flag:'wx'});console.log('PASS',observations.map(x=>[x.volts,x.supplyResult,x.result,x.bias.bias]));
