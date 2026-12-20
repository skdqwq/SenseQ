'use strict';
const assert=require('node:assert/strict'),S=require('./analysis.js'),P=require('./power-off.js'),T=require('./triage.js'),N=require('./network.js'),pack=require('./senseq.cjs').data();
const demo=pack.examples.find(t=>t.id==='poweroff'),{raw,env}=demo,v=env.powerOffChecks[0];
const read=(o=raw,config={})=>S.run(o,config,pack);
const byId=o=>Object.fromEntries(Object.values(o.components).map(c=>[c.props.Designator,c]));
const change=f=>{const o=structuredClone(raw);f(byId(o));return o};
const close=(a,b)=>assert(Math.abs(a-b)<=Math.max(1,Math.abs(a),Math.abs(b))*1e-8,a+' vs '+b);
const contains=(interval,x)=>assert(interval.lo<=x+1e-7&&x<=interval.hi+1e-7,x+' outside '+JSON.stringify(interval));
const r=read(raw,env),pf=r.preflight,[q]=pf.powerOffPaths,[t]=pf.powerOffChecks;
assert.equal(r.analysis.circuit.totals.components,8);
assert.equal(q.pin,'U55.11');assert.equal(q.name,'PA1');assert.equal(q.targets.length,1);
assert.deepEqual(q.targets[0].load,['U55.24','U55.23']);assert.deepEqual(q.targets[0].contact,['S30.1','S30.2']);
assert.deepEqual(q.via,['R31','R32']);assert.deepEqual(q.other,['J28.1']);
assert.equal(t.first.status,'positive');assert.equal(t.first.limit,'over');assert.equal(t.after.status,'overlap');assert.equal(t.after.limit,'within');
assert.equal(t.pairState,'positive');assert.equal(t.origin,'scenario');assert.match(P.describe(q),/S30/);assert.match(P.summary(t),/前减后/);
assert(t.points.every(a=>a.red&&a.black));assert.equal(t.points.find(a=>a.key==='tapV').black,'U55.23');
close(t.first.external.nom,46.50166666666667);close(t.first.burden.nom,.165);
close(t.first.predicted.nom,2*10e6/(10e6+7500));
close(t.deltaUA.nom,t.first.external.nom-t.after.external.nom);close(t.deltaUA.lo,45.24829596194914);
assert(t.deltaUA.lo>t.first.external.lo-t.after.external.hi);assert(t.deltaUA.hi<t.first.external.hi-t.after.external.lo);
assert.equal(T.run(r,env).measured,null);assert.equal(T.scope(r,env),T.scope(read(raw),{}));
const split=change(c=>{for(const x of [8,23])c.U55.pinInfoMap[x].net='LOCAL_GND'});
const detached=read(split).preflight.powerOffPaths[0];assert(!detached.grounds.some(g=>g.common));
assert(!detached.targets.length);
const {after,change:note,sameSetup,...a}=v;
const unknown=P.compute(detached,{...a,railV:0});
assert.equal(unknown.first.open,null);assert.equal(unknown.first.external,null);assert.equal(unknown.first.relativeToBattery.nom,2);
assert.equal(unknown.first.threshold.nom,-2);assert.match(P.next(detached,unknown),/高于 -2 V/);
const shifted=P.compute(detached,{...a,returnV:-.4,railV:.3});
close(shifted.first.open.nom,1.6);close(shifted.first.gap.nom,1.3);assert.equal(shifted.first.status,'negative');
assert.equal(shifted.first.diffState,'positive');
const noTap=P.compute(q,{...a,tapV:null,railV:0});
assert.equal(noTap.first.external,null);assert.equal(noTap.first.gapState,'positive');assert.match(P.next(q,noTap),/允许输入条件/);
const free=P.compute(q,{...a,tapV:t.first.predicted.nom,railV:2.5,meterTolerancePct:0,tolerancePct:0,errorMV:0});
close(free.first.external.nom,0);assert.equal(free.first.status,'overlap');assert.equal(free.first.limit,'within');
assert.equal(P.compute(q,{...a,limitUA:45}).first.limit,'boundary');
assert.equal(P.compute(q,{...a,railV:1.65}).first.diffState,'overlap');
assert.equal(P.compute(q,{...a,tapV:2.3}).first.status,'negative');
for(const k of ['errorMV','meterTolerancePct','tolerancePct']){
 const f=P.compute(q,{...a,[k]:null});assert.equal(f.first.status,'nominal');assert.equal(f.first.limit,'missing');assert(!f.ready);
}
assert.equal(P.compute(q,{...a,meterTolerancePct:null,meterMOhm:null}).first.external,null);
assert.equal(P.compute(q,{...v,tapV:v.after.tapV}).pairState,'overlap');
assert.equal(P.compute(q,{...v,tapV:2.5}).pairState,'negative');
for(const o of [{sameSetup:false},{change:' '},{change:'a'.repeat(161)},{sourceV:null},{sourceV:0},{railV:-1},{origin:'verified'},
 {errorMV:-1},{meterMOhm:0},{meterMOhm:null},{meterTolerancePct:-1},{tolerancePct:51},{groundPin:'BT22.2'},{railPin:'U55.8'},
 {railV:null},{tapV:null},{returnV:.1},{errorMV:Infinity},{after:{...v.after,railV:null}},{after:{...v.after,tapV:null}}]){
 assert.throws(()=>P.compute(q,{...v,...o}),JSON.stringify(o));
}
assert.throws(()=>P.compute(detached,{...a,origin:'entered'}));
assert.throws(()=>P.compute(q,{...a,origin:'entered',tapV:null}));
assert.throws(()=>read(raw,{powerOffChecks:[{...a,origin:'entered'}],overrides:{R31:'27K'}}),/原始阻值/);
for(const checks of [1,[v,v],[{...v,pin:'U55.X'}],[null],Array(17).fill(v)])assert.throws(()=>read(raw,{powerOffChecks:checks}));
for(const f of [
 c=>c.U55.props.DNP=1,c=>c.R32.props.DNP='yes',c=>c.BT22.props.DNP='yes',
 c=>c.R31.pinInfoMap[1].net='SWITCHED',c=>c.U55.pinInfoMap[11].net='OTHER',
 c=>{c.U55.pinInfoMap[23].net='';c.U55.pinInfoMap[8].net=''}
]){
 const x=change(f);assert.throws(()=>read(x,env));assert.equal(read(x).preflight.powerOffPaths.length,0);
}
const noSwitch=read(change(c=>c.S30.props.DNP=1)).preflight.powerOffPaths[0];
assert(!noSwitch.targets.length);assert(noSwitch.pin);
const short=change(c=>c.U55.pinInfoMap[24].net='GND');
assert.throws(()=>read(short,env),/同网或零欧/);
const miswire=change(c=>c.U55.pinInfoMap[23].net='MONITOR');
assert.throws(()=>read(miswire,env));
const input=structuredClone(raw);const target=byId(input).U55.pinInfoMap[23];
target.net='AGND';
const link={props:{Designator:'R81',Value:'0R'},pinInfoMap:{1:{net:'AGND',number:'1'},2:{net:'GND',number:'2'}}};
input.components.X=link;assert(read(input,env).preflight.powerOffPaths[0].grounds.find(g=>g.pin==='U55.23').common);
link.props.DNP=1;assert.throws(()=>read(input,env));
const resistor=(id,a,b,value)=>({id,type:'R',a,b,value});
let count=0,solves=0;
// Generate readings by nodal analysis. The reverse calculation is unaware
// of the external load and its actual resistance. Vary the reference, meter,
// resistor skew and independent reading errors, including their end points.
for(let i=0;i<80;i++){
 const top=121+(i*701)%170000,bottom=13+(i*4283)%88000,src=2.2+(i%31)*.12,offset=(i%19-6)*.013;
 const baseMeter=[.25,1,10,50][i%4],probe={...detached,top,bottom,ratio:bottom/(top+bottom),rth:top*bottom/(top+bottom)};
 for(let mask=0;mask<8;mask++){
  const ra=top*(mask&1?1.01:.99),rb=bottom*(mask&2?1.01:.99),rm=baseMeter*1e6*(mask&4?1.02:.98);
  const solve=(s,d,load,bias)=>{
   const z=N.solve({nodes:['S','T','R','X','G'],ground:'G',rails:{S:s+d,R:d,X:bias},
     elements:[resistor('High','S','T',ra),resistor('Low','T','R',rb),resistor('Meter','T','G',rm),resistor('Load','T','X',load)]});
   assert(!z.errors.length);solves++;return {tap:z.volts.T,current:z.currents.Load.i*1e6};
  };
  const A=solve(src,offset,9000+i*300,i%2?0:src+.3),B=solve(src-.04,offset+.01,300000+i*4,0);
  const sign=(i%2?1:-1)*.002;
  const trial=P.compute(probe,{...v,sourceV:src+sign,tapV:A.tap-sign,returnV:offset+sign,meterMOhm:baseMeter,
   after:{sourceV:src-.04-sign,returnV:offset+.01-sign,railV:2,tapV:B.tap+sign}});
  contains(trial.first.external,A.current);contains(trial.after.external,B.current);
  contains(trial.deltaUA,A.current-B.current);count++;
 }
}
assert.equal(count,640);assert.equal(solves,1280);
console.log('PASS · paired power-down KCL, reference offsets, loading, uncertainty, missing evidence, 640 pairs from 1280 independent nodal solves.');
