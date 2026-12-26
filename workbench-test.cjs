'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const U=require('./desk-units.js'),Q=require('./quick-plan.js'),D=require('./desk-drop.js'),P=require('./project-files.js');
const A=require('./analysis.js'),S=require('./loss-solver.js'),F=require('./loss-floor.js'),flags=require('./loss-flags.cjs');
const data={facts:require('./facts.json'),catalog:require('./catalog.json')};
const file=n=>path.resolve(__dirname,'examples',n);
const read=n=>JSON.parse(fs.readFileSync(file(n),'utf8').replace(/^\uFEFF/,''));
const run=(raw,env={})=>A.run(raw,env,data);
const close=(a,b)=>assert(Math.abs(a-b)<.000001,a+' vs '+b);
function units(){
 const accepted=[
  ['uA',150,'150','150 µA','150 μA','150uA',' ０．１５ mA ','150微安','1.5e5nA','0.15毫安','0.00015 A'],
  ['V',.642,'0.642','642mV','642毫伏','642000 µV','642e-3 V'],
  ['mV',-2,'−2','-0.002 V','-2000uV'],['mAh',600,'0.6 Ah','600 毫安时','600mAh'],
  ['days',180,'１８０ 天','180d','180 days'],['pct',80,'80％','80','8e1%'],
  ['V',0,'0V','0','0e-9999V']
 ];
 let good=0,bad=0;
 for(const [unit,value,...items] of accepted)for(const t of items){assert.equal(U.parse(t,unit),value);good++}
 for(const [unit,items] of Object.entries({
  uA:['1V','3V3','4mAh','8MA','1 A/V','1kA','100 ± 1','0x20','1,200','1.3.1','12 34','1e-999nA','1e999A','1e12345','3A\n4','NaN','Infinity','1'.repeat(81),'','8 min'],
  V:['0.15mA','1MV','2Vpp','10k','3.3 V / 5 V'],pct:['1.5V','0.8x'],days:['6个月','180s'],mAh:['2mA','6Wh']
 })){
  for(const t of items){assert.throws(()=>U.parse(t,unit));bad++}
 }
 assert.throws(()=>U.parse('1','__proto__'));
 assert.equal(U.kind('lfValue11'),'V');assert.equal(U.kind('lfErr11'),'mV');assert.equal(U.kind('lfPin11'),'');
 const cli={};
 flags.apply(cli,{'--source-v':'3300mV','--target-ua':'0.15mA','--measured-ua':'300微安','--source-error-mv':'.005V','--pin-error-mv':'2000uV',
  '--current-error-ua':'2000nA','--port-nets':['DUT','GND'],'--pin-v':[['TP3.1','642mV']],'--r-tol-pct':'1%'});
 assert.deepEqual(cli,{budgetUA:150,measuredUA:300,errorUA:2,lossFloor:{sourceV:3.3,sourceErrorMV:5,pinErrorMV:2,from:'DUT',ref:'GND',pins:[{pin:'TP3.1',v:.642}],tolerancePct:1}});
 assert.throws(()=>flags.apply({},{'--source-v':'150mA'}),/单位/);
 return {good,bad};
}
function checkProbe(raw){
 const a=run(raw),c=a.analysis.circuit,p=a.preflight;
 const z=Q.detect(c,{},p);
 assert.equal(z.explicit,false);assert.equal(z.sourceV,null);assert.equal(z.port.pa,'TP1.1');assert.equal(z.port.pb,'TP2.1');
 assert.equal(p.lossFloor,null);assert.equal(Q.battery(z,p,{}),null);
 const alt={...c,candidates:[...c.candidates,{net:'SCL'}]};
 assert.equal(Q.detect(alt,{},p),null);
 const {result:t,next}=Q.preview(c,{},p,z,{goal:150,sourceV:3.3});
 assert.deepEqual(t,run(raw,next).preflight.lossFloor);
 assert.equal(t.probes[0].net,'SCL');assert.equal(t.probes[0].pin,'TP3.1');
 const keep=JSON.stringify(next);
 for(const pin of ['TP3.1',...t.probes[0].peers]){
  const risk=Q.preview(c,next,p,t,{probe:true,pin,v:.642});
  close(risk.result.floorUA,241.946513599);
  assert.deepEqual(risk.result,run(raw,risk.next).preflight.lossFloor);
  assert.equal(risk.result.toleranceReview.over,true);
  assert.deepEqual(risk.result.edits.excluded.map(t=>t.id),['R1']);
  assert.match(Q.decision(risk.result),/仍超标/);
 }
 const edge=Q.preview(c,next,p,t,{probe:true,pin:'TP3.1',v:1.21});
 assert.equal(edge.result.state,'over');assert.equal(edge.result.toleranceReview.over,false);
 assert.match(Q.decision(edge.result),/先查实装/);assert.match(F.headline(edge.result),/先核对/);
 assert.throws(()=>Q.preview(c,next,p,t,{probe:true,pin:'TP4.1',v:1}),/测点已变化/);
 assert.throws(()=>Q.preview(c,next,p,t,{probe:true,pin:'TP3.1',v:642}),/100/);
 const bound={...next,measuredUA:300,lossFloor:{...next.lossFloor,wholeInput:true}};
 const changed=Q.preview(c,bound,p,t,{probe:true,pin:'TP3.1',v:.642});
 assert.equal(changed.result.wholeInput,false);
 assert.equal(F.assess(changed.result,300,2).state,'unbound');
 assert.equal(JSON.stringify(next),keep);
 assert.throws(()=>Q.preview(c,{},p,z,{life:true}),/电池/);
 assert.throws(()=>Q.preview(c,{},p,z,{}),/至少/);
 assert.throws(()=>Q.preview(c,{},p,z,{sourceV:0}),/电压/);
 return t.floorUA;
}
function life(){
 const raw=read('power-off/SenseQ.enet'),r=run(raw),c=r.analysis.circuit,p=r.preflight,z=Q.detect(c,{},p);
 const spec={life:true,capacityMAh:600,usablePct:80,days:180,sourceV:4};
 const q=Q.preview(c,{},p,z,spec);
 assert.deepEqual(q.next.lossFloor,{source:'BT22'});
 assert.equal(q.next.budgetUA,undefined);
 const actual=run(raw,q.next).preflight.lossFloor;
 assert.deepEqual(q.result,actual);
 assert.deepEqual(actual.horizon,{days:180,capacityMAh:600,usablePct:80,allocatedMAh:480,minMAh:569.584,daysMax:151.69,over:true,shortMAh:89.584});
 assert.match(F.lines(actual).join('\n'),/151.69 天/);
 assert.doesNotMatch(F.lines(actual,{state:'conflict',detail:'test'}).join('\n'),/151.69 天/);
 const changed=structuredClone(q.next);
 changed.standbyPlans[0].sourceV=3;
 changed.standbyPlans[0].days=90;
 const r2=run(raw,changed).preflight.lossFloor;
 assert.equal(r2.sourceV,3);close(r2.targetUA,480000/2160);assert(!r2.horizon.over);
 assert.equal(run(raw,{...changed,budgetUA:78}).preflight.lossFloor.horizon,null);
 changed.lossFloor.sourceV=4;
 assert.equal(run(raw,changed).preflight.lossFloor.horizon,null);
 for(const bad of [{usablePct:0},{days:0},{days:1.5},{sourceV:-1},{capacityMAh:0},{usablePct:110}]){
  assert.throws(()=>Q.preview(c,{},p,z,{...spec,...bad}));
 }
 assert.throws(()=>Q.preview(c,q.next,p,z,spec));
 // A brief tap reading must never be extrapolated across the target days.
 const b=p.batteries[0],tap=b.taps[0];
 const net=tap.net||tap.node,pin=F.contacts(c).byNet.get(net)?.[0]?.name;
 assert(pin,'missing battery tap');
 const measured=run(raw,{...q.next,lossFloor:{source:'BT22',sourceV:4,pins:[{pin,v:0}]}}).preflight.lossFloor;
 assert(measured.floorUA>actual.floorUA);assert.deepEqual(measured.horizon,actual.horizon);
 return actual.horizon;
}
function rounding(){
 let count=0;
 for(const lo of [1n,5000000n,999999999n,1000000000n,100000000001n,350000000001n,2500000000000n,1333333333333n])
 for(const capacity of [1,250,600,2103,10000])
 for(const pct of [1,33,60,75,80,99,100])
 for(const days of [1,30,90,180,365,1000,36500]){
  const spec={capacityMAh:capacity,usablePct:pct,days},t=S.horizon({lower:lo},spec);
  const required=Number(lo)/1e9*days*24/1000,available=capacity*pct/100;
  if(!t){assert(required<.001);continue}
  const d=available*1e12/(Number(lo)*24),diff=required-available;
  assert(t.minMAh<=required+1e-8&&t.minMAh>required-.00100001);
  if(t.daysMax!=null)assert(t.daysMax>=d-1e-7&&t.daysMax<=d+.0100001);
  assert(t.shortMAh<=Math.max(0,diff)+1e-8&&t.shortMAh>=diff-.00100001);
  assert.equal(t.over,lo*BigInt(24*days)>BigInt(capacity*pct)*10000000000n);
  count++;
 }
 return count;
}
async function drop(){
 const reads=[],opened=[];
 const dir=(name,...batches)=>({isDirectory:true,name,createReader(){
  let i=0;opened.push(name);return {readEntries(ok){queueMicrotask(()=>ok(batches[i++]||[]))}};
 }});
 const entry=sub=>({name:path.basename(sub),isFile:true,file(ok){
  const content=fs.readFileSync(file('twin/SQ02/'+sub));
  ok({name:this.name,size:content.length,arrayBuffer:async()=>{reads.push(sub);return Uint8Array.from(content).buffer}});
 }});
 const skip={name:'ignored.txt',isFile:true,file(){throw Error('unrelated file was opened')}};
 const page='sch/Schematic1/P1.esch2',idx='SQ02.eprj3';
 const root=dir('SQ02',[dir('pcb',[skip]),skip],[entry(idx)],[dir('sch',[dir('Schematic1',[skip],[entry(page),entry('sch/Schematic1/Schematic1.evar')])])]);
 const list=await D.directory(root);
 assert.deepEqual(opened,['SQ02','sch','Schematic1']);assert.deepEqual(reads,[]);
 const selected=await P.folder(list);
 assert.deepEqual(reads,[idx]);
 const {raw}=await selected.read(selected.list[0]);
 assert.deepEqual(reads,[idx,page]);
 assert.equal(await D.directory(root,()=>false).then(x=>x.length),0);
 await assert.rejects(D.directory(root,()=>true,2),/目录过大/);
 await assert.rejects(D.directory(dir('bad',[dir('..')])),/目录名/);
 await assert.rejects(D.directory(dir('no-project',[skip])),/没有找到/);
 await assert.rejects(D.directory(dir('bad',[{name:'a.eprj3',isFile:true,file(ok){ok({name:'b.eprj3'})}}])),/变化/);
 const fileOne={name:'a.enet'};
 assert.equal(D.pick({files:[fileOne]}).file,fileOne);
 assert.equal(D.pick({files:[],items:[{kind:'file',webkitGetAsEntry:()=>root}]}).root,root);
 assert.throws(()=>D.pick({files:[{},{}]}),/一次/);
 assert.throws(()=>D.pick({files:[]}),/未取得/);
 return raw;
}
(async()=>{
 const inputs=units(),checked=rounding(),bound=life();
 const a=checkProbe(read('twin/SQ02.enet')),b=checkProbe(await drop());
 assert.equal(a,b);
 console.log('PASS local workbench · units, battery, lower bounds, multi-batch folder, .enet and .eprj3',JSON.stringify({inputs,checked,bound}));
})().catch(e=>{console.error(e);process.exitCode=1});
