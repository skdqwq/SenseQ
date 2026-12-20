'use strict';
// Supply a trusted, clean checkout of d0a1782 as the first argument.
// No remote access. Both releases see the exact same exported circuit.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),crypto=require('node:crypto');
if(!process.argv[2])throw Error('请指定可信任的 SenseQ 2.8.0 源代码目录。');
const read=f=>fs.readFileSync(path.join(__dirname,f));
const ident=data=>crypto.createHash('sha256').update(data).digest('hex');
const file='examples/twin/SQ02.enet',net=read(file);
const parameters={ground:'GND',rails:{DUT:3.3,VIN:3.3},sleep:{DUT:3.3,VIN:3.3},meterNet:'DUT',measuredUA:302,budgetUA:20,resTol:1};
function analyze(root){
 const use=f=>require(path.resolve(root,f)),S=use('analysis.js'),T=use('triage.js'),D=use('senseq.cjs').data();
 const compute=x=>S.run(JSON.parse(net),x,D);
 const r=compute(structuredClone(parameters)),q=T.run(r,parameters);
 const report={version:r.buildVersion,passiveUA:r.power.passive.ua,defaultQueue:q.queue.map(t=>t.title)};
 // The comparison above uses a synthetic reading for both old interfaces.
 // Feed it separately here, with explicit topology and uncertainty settings.
 if(fs.existsSync(path.resolve(root,'isolation.js'))){
  const v=JSON.parse(read('examples/twin.json'));
  const t=compute(v).preflight.isolation,p=t.choice.next;
  const probes=[];
  for(const mv of [642,3297,1600]){
   const tr=compute({isolation:{...v.isolation,readings:[{point:p.key,mv}]}}).preflight.isolation;
   probes.push({mv,status:tr.status,candidates:tr.remaining.map(s=>s.label)});
  }
  report.selection={conditions:'examples/twin.json',positions:[p.red,p.black],combinations:t.count,remaining:t.remaining.length,probes};
 }
 return report;
}
const old=analyze(process.argv[2]),current=analyze(__dirname);
assert.equal(old.version,'2.8.0');assert.equal(old.passiveUA,10);assert.match(old.defaultQueue[0],/R1 /);assert(!old.selection);
assert.deepEqual(old.defaultQueue,current.defaultQueue);assert.equal(current.passiveUA,10);
assert.equal(current.selection.remaining,2);assert.deepEqual(current.selection.positions,['TP3.1','TP2.1']);
assert.match(current.selection.probes[0].candidates[0],/RET_SCL/);
assert.match(current.selection.probes[1].candidates[0],/RET_SDA/);
assert.equal(current.selection.probes[2].status,'conflict');
const out={input:file,sha256:ident(net),source:'synthetic example, no measured data',parameters,old,current};
console.log(JSON.stringify(out,null,2));
if(process.argv[3])fs.writeFileSync(process.argv[3],JSON.stringify(out,null,2)+'\n',{flag:'wx'});
