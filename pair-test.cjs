'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const app=require('./senseq.cjs').data(),I=require('./isolation.js'),S=require('./analysis.js');
const {oracle,fixture}=require('./isolation-bench.cjs');
const data=k=>JSON.parse(fs.readFileSync(path.join(__dirname,'examples',k+'.enet'),'utf8'));
const circuit=raw=>S.run(raw,{},app).analysis.circuit;
const plate=circuit(data('power-off/SenseQ')),config=require('./examples/paired.json').isolation;
const params={...config,origin:'plan'};delete params.readings;
const initial=I.run(plate,params),probe=initial.network.points.find(q=>q.key==='node:MONITOR');
const plan=initial.pairPlan[0],seed=294717;
let state=seed;
const rand=()=>((state=(Math.imul(state,1664525)+1013904223)>>>0)/4294967296);
const shift=err=>(rand()*2-1)*err;
const within=(q,x,epsilon=1e-6)=>x>=q.lo-epsilon&&(q.hi==null||x<=q.hi+epsilon);
const open=t=>t.remaining.some(x=>!x.site);
const match=(t,site,r)=>t.remaining.find(q=>q.site===site&&q.resistance.some(b=>within(b,r)));
const test=(readings,extra={})=>I.run(plate,{...config,readings,...extra});
const one=(mv,normalMV)=>({point:probe.key,mv,...(normalMV==null?{}:{normalMV})});
const nominal=test(config.readings),ordinary=test([one(1828.46)]);
assert.equal(nominal.calibrated.without,2);assert.equal(nominal.calibrated.with,1);
assert(!open(nominal)&&open(ordinary));assert(match(nominal,'MONITOR',680000));
assert.equal(plan.key,probe.key);assert.equal(plan.unpaired,initial.detection[0].below);
assert(plan.below>753520&&plan.below<753522);
assert.equal(I.run(plate,{...params,skip:[probe.key]}).pairPlan.length,0);
assert.throws(()=>test([one(1828.46,650)]),/基准/);
assert.throws(()=>test([{...one(1828.46,1848.61),point:'drop:R31'}]),/参考端/);
assert.throws(()=>test(config.readings,{model:'states'}),/参考端/);
assert.throws(()=>test(config.readings,{origin:'plan'}),/推演/);
assert.throws(()=>test([one(1828.46,'1848.61')]),/基准/);
assert.throws(()=>test([{...one(1828.46),normalConfirmed:true}]),/同板/);
const manual={origin:'entered',binding:initial.binding,confirmed:true};
assert.throws(()=>test(config.readings,manual),/同一块板/);
const entered=test([{...config.readings[0],normalConfirmed:true}],manual);
assert.deepEqual(entered.calibrated,nominal.calibrated);
assert.throws(()=>test([{...config.readings[0],normalConfirmed:true}],{...manual,meterMOhm:11}),/binding/);
assert.equal(test([one(1868,1829)]).status,'conflict');
// A real high-Z to high-Z change in supply is allowed. The two intervals
// must not be treated as repeated samples of an identical true voltage.
const reading=(top,bottom,meter,v,r)=>1000*v/(1+top*(1/bottom+1/meter+1/r));
const read=(r,v)=>reading(15000,15000,1e7,v,r);
assert(open(test([one(read(Infinity,3.695)-2,read(Infinity,3.705)+2)])));
assert(open(test([one(read(Infinity,3.705)+2,read(Infinity,3.695)-2)])));
const exact={sourceErrorMV:0,meterTolerancePct:0,meterErrorMV:0,resTolerancePct:0};
const target=[one(read(680000,3.7),read(Infinity,3.7))],precise=test(target,exact);
// The original two 1% BOM entries survive a zero tolerance floor.
assert(match(precise,'MONITOR',680000));assert(precise.network.edges.every(x=>x.tol===1));
const z=x=>1/(1/x+1e-7),expected=x=>680000*z(x)/z(7500);
const interval=precise.remaining[0].resistance[0];
assert(Math.abs(interval.hi-expected(7575))<0.1&&Math.abs(interval.lo-expected(7425))<0.1);
const ideal=data('power-off/SenseQ');
for(const x of Object.values(ideal.components))if(['R31','R32'].includes(x.props.Designator))x.props.Tolerance='0%';
const fixed=I.run(circuit(ideal),{...config,...exact,readings:target});
assert(fixed.network.edges.every(x=>!x.tol));
assert(match(fixed,'MONITOR',680000));assert(fixed.remaining[0].resistance[0].hi-fixed.remaining[0].resistance[0].lo<0.1);
assert(!JSON.stringify(precise).includes('Infinity'));
function corners(){
 let checks=0,controls=0,normal=0;
 for(const a of [14850,15150])for(const b of [14850,15150])for(const m of [9.9e6,10.1e6])
 for(const ref of [3.695,3.705])for(const run of [3.695,3.705])
 for(const sign of [-2,2])for(const off of [-2,2]){
  const baseline=reading(a,b,m,ref,Infinity)+sign;
  for(const r of [0,1,50000,plan.unpaired*.9999,plan.below*.999999,810000,5e6,Infinity]){
   const y=one(r===0?off:reading(a,b,m,run,r)+off,baseline),t=test([y]);
   if(r===Infinity){assert(open(t));controls++}
   else assert(match(t,'MONITOR',r));
   if(r<plan.below){assert(!open(t));normal++}
   checks++;
  }
 }
 return {checks,openControls:controls,belowGuarantee:normal,falseExclusions:0};
}
function sweep(){
 const bins=Array.from({length:5},(_,i)=>({minOhm:250000+i*250000,maxOhm:500000+i*250000,trials:0,before:0,after:0}));
 const results={cases:0,without:0,paired:0,openControls:0,openRejected:0,truthExcluded:0,bins};
 for(let i=0;i<1500;i++){
  const bucket=bins[i%5],r=bucket.minOhm+rand()*250000;
  const a=15000*(1+shift(.01)),b=15000*(1+shift(.01)),m=1e7*(1+shift(.01));
  const v0=3.7+shift(.005),v1=3.7+shift(.005),normal=reading(a,b,m,v0,Infinity)+shift(2);
  const mv=reading(a,b,m,v1,r)+shift(2);
  const t=test([one(mv)]),withRef=test([one(mv,normal)]);
  for(const q of [t,withRef]){
   const f=match(q,'MONITOR',r);assert(f);assert(within(f.source,v1));
   const resistance=1/(1/b+1/r);
   const actual=v1/(a+resistance)*1e6;
   assert(within(f.load,actual));assert(within(f.sourceExtraUA,actual-v1/(a+b)*1e6));
  }
  assert.equal(open(t),withRef.calibrated.unpairedOpen);
  assert.equal(open(withRef),withRef.calibrated.pairedOpen);
  if(!open(t)){assert(!open(withRef));bucket.before++;results.without++}
  if(!open(withRef)){bucket.after++;results.paired++}
  if(r<plan.below)assert(!open(withRef));
  bucket.trials++;results.cases++;
  const control=test([one(reading(a,b,m,v1,Infinity)+shift(2),normal)]);
  assert(open(control));results.openControls++;
 }
 assert(results.paired>results.without);
 return results;
}
function coupled(){
 // Random balanced and unbalanced bridges. A normal measurement on A
 // also constrains a candidate shunt on B. The forward oracle includes a
 // single meter at a time, with different supply values in the two states.
 const out={cases:0,observations:0,onlyOne:0,normalControls:0,truthExcluded:0};
 for(let i=0;i<100;i++){
  const r=()=>Math.round(1500+rand()*100000);
  const edges=[['P','A',r()],['P','B',r()],['A','G',r()],['B','G',r()],['A','B',r()]];
  const raw={components:Object.fromEntries(edges.map(([a,b,x],k)=>['r'+k,{props:{Designator:'R'+(k+1),Value:String(x)},
   pinInfoMap:{1:{number:'1',net:a},2:{number:'2',net:b}}}]))};
  const c=circuit(raw),v={...params,from:'P',ref:'G',sites:[{net:'A'},{net:'B'}],resTolerancePct:5,meterTolerancePct:3,sourceErrorMV:15};
  const points=I.run(c,v).network.points.filter(p=>p.kind==='node');
  const real=edges.map(([a,b,x])=>[a,b,x*(1+shift(.05))]),site=i%2?'A':'B',R=10**(2+6*rand());
  const loaded=real.concat([[site,'G',R]]),m=1e7*(1+shift(.03)),v0=3.7+shift(.015),v1=3.7+shift(.015);
  const observe=(a,p,u)=>oracle(a,'P','G',u,[],p,m).mv+shift(2);
  const readings=points.map(p=>({point:p.key,normalMV:observe(real,p,v0),mv:observe(loaded,p,v1)}));
  assert.equal(readings.length,2);
  const extra={origin:'scenario',totalUA:oracle(loaded,'P','G',v1,[]).ua+shift(.1),currentErrorUA:.1,otherUA:{lo:0,hi:0}};
  for(const use of [[readings[0]],readings]){
   const t=I.run(c,{...v,...extra,readings:use}),result=match(t,site,R);
   assert(result);assert(within(result.source,v1));
   if(t.remaining.length===1)out.onlyOne++;
   out.cases++;out.observations+=use.length;
  }
  const control=readings.map((q,k)=>({...q,mv:observe(real,points[k],v1)}));
  assert(open(I.run(c,{...v,origin:'scenario',readings:control})));out.normalControls++;
 }
 return out;
}
function independent(){
 const z=fixture('twin','SQ02'),cfg={...params,from:'DUT',ref:'GND',sourceV:3.3};
 const normal=I.run(z.c,cfg),load=z.edges.concat([['RET_SCL','GND',39200],['RET_SDA','GND',220000]]);
 const inputs=normal.network.points.filter(p=>['node:RET_SCL','node:RET_SDA'].includes(p.key)).map(p=>({
  point:p.key,normalMV:oracle(z.edges,'DUT','GND',3.298,[],p,1e7).mv,mv:oracle(load,'DUT','GND',3.302,[],p,1e7).mv
 }));
 const t=I.run(z.c,{...cfg,origin:'scenario',readings:inputs});
 assert.equal(t.status,'conflict');assert.equal(t.conflict.length,2);assert(t.split?.remaining.some(q=>
  q.loads.some(l=>l.site==='RET_SCL'&&l.resistance.some(r=>within(r,39200)))&&
  q.loads.some(l=>l.site==='RET_SDA'&&l.resistance.some(r=>within(r,220000)))));
 assert.equal(I.run(z.c,{...cfg,origin:'scenario',readings:inputs.slice(0,1)}).split,null);
 return {pairedReadings:inputs.length,splitCases:t.split.remaining.length};
}
const report={method:'Same-board synthetic DC tests, no physical measurements',seed,
 example:{input:'examples/power-off/SenseQ.enet',mode:'No current data',readings:config.readings,injectedOhm:680000,plan,
  result:nominal.calibrated,bounds:nominal.remaining[0].resistance},corners:corners(),sweep:sweep(),bridges:coupled(),independent:independent()};
if(process.argv[2])fs.writeFileSync(process.argv[2],JSON.stringify(report,null,2)+'\n',{flag:'wx'});
console.log('PASS · paired voltage, open controls, drift, load limits, bridge and independent returns.',JSON.stringify(report.sweep));
