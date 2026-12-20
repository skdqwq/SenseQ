'use strict';
const fs=require('node:fs'),assert=require('node:assert/strict');
const I=require('./isolation.js'),S=require('./analysis.js'),D=require('./senseq.cjs').data();
const {fixture,oracle}=require('./isolation-bench.cjs');
const z=fixture('twin','SQ02'),config=require('./examples/unknown-load.json').isolation;
const solve=(v,c=z.c)=>I.run(c,v);
const initial=(v=config)=>{const q={...v,origin:'plan'};for(const k of ['totalUA','currentErrorUA','otherUA','readings'])delete q[k];return q};
const read=(point,mv)=>({point,mv});
const covers=(q,x,eps=1e-6)=>q.lo<=x+eps&&(q.hi==null||q.hi>=x-eps);
const match=(t,n,x)=>t.remaining.find(s=>s.site===n&&s.resistance.some(q=>covers(q,x)));
const close=(a,b)=>assert(Math.abs(a-b)<=1e-6*Math.max(1,Math.abs(b)),a+' ≠ '+b);
const part=(a,b,ohm,i)=>({props:{Designator:'R'+(i+1),Value:String(ohm)},pinInfoMap:{1:{number:'1',net:a},2:{number:'2',net:b}}});
const make=edges=>({components:Object.fromEntries(edges.map(([a,b,r],i)=>['i'+i,part(a,b,r,i)]))});
const actual=obs=>solve({...config,...obs});
const trial=actual({});
assert.equal(trial.count,5);assert.equal(trial.remaining.length,4);
assert.equal(trial.choice.next.key,'node:RET_SCL');assert.equal(trial.choice.depth,2);
const first=actual({readings:[read('node:RET_SCL',2559.3)]});
assert.equal(first.status,'compatible');assert(match(first,'RET_SCL',39200));assert.equal(first.verify.key,'drop:R4');
assert(!actual({readings:[read('node:RET_SCL',2559.3),read(first.verify.key,0)]}).verify);
assert.equal(actual({readings:[read('node:RET_SCL',2559.3),read(first.verify.key,130)]}).status,'conflict');
const loose=actual({otherUA:{lo:0,hi:80}});
assert(loose.remaining.some(x=>!x.site));
assert(loose.remaining.some(x=>x.resistance?.some(b=>b.hi===null)));
assert.equal(solve({...initial(),skip:trial.network.points.map(p=>p.key)}).detection.length,0);
assert.throws(()=>actual({sites:[{net:'SCL',loads:[{ohm:10000,tol:1}]}]}),/loads/);
assert.throws(()=>actual({model:'unknown'}),/model/);
assert.throws(()=>actual({origin:'entered',confirmed:true,binding:z.t.binding}),/binding/);
assert.equal(actual({origin:'entered',confirmed:true,binding:trial.binding}).remaining.length,4);
assert(!JSON.stringify(first).includes('Infinity'));
const exact={...initial(),sourceErrorMV:0,resTolerancePct:0,meterErrorMV:0,meterTolerancePct:0,sites:[{net:'ADC'}]};
const adc=S.run(make([['DUT','ADC',1e5],['ADC','GND',1e5]]),{},D).analysis.circuit;
const m=solve({...exact,origin:'scenario',totalUA:22,currentErrorUA:0,otherUA:{lo:0,hi:0}},adc);
const f=match(m,'ADC',100000);assert(f);close(f.tapUA.lo,11);close(f.sourceExtraUA.lo,5.5);close(m.baseline.load.hi,16.5);
const byMeter=solve({...exact,origin:'scenario',readings:[read('node:ADC',1100/(1+1/300))]},adc);
assert(match(byMeter,'ADC',1e5));
assert(match(solve({...exact,origin:'scenario',readings:[read('node:ADC',0)]},adc),'ADC',0));
const two=solve({...exact,origin:'scenario',totalUA:16.5,currentErrorUA:0,otherUA:{lo:0,hi:0}},adc);
assert(two.remaining.some(q=>q.id==='open'));
assert.equal(solve({...exact,origin:'scenario',readings:[read('node:ADC',3000)]},adc).status,'conflict');
assert.equal(solve({...exact,origin:'scenario',readings:[read('node:ADC',1200),read('drop:R1',1800)]},adc).conflict.length,2);
// Compare predicted "most weakly detectable" thresholds to forward interval
// injection just to each side, including a differential probe.
let boundaries=0;
for(const [c,v] of [[z.c,initial()],[adc,{...initial(),sites:[{net:'ADC'}]}]]){
 const t=solve(v,c);
 for(const d of t.detection){
  const p=t.network.points.find(t=>t.key===d.key);
  assert(d.below>0);
  for(const factor of [.999,1.001]){
   const tc=solve({...v,model:'states',sites:[{net:d.site,loads:[{ohm:d.below*factor,tol:0}]}]},c);
   const [a,b]=tc.remaining.map(s=>s.display[p.index]);
   assert.equal(a.hi<b.lo||b.hi<a.lo,factor<1);boundaries++;
  }
 }
}
// A measurement on one branch suggests the wrong single location. Another
// independent branch refutes it. Sources are evaluated without a voltage
// meter; each measured voltage includes exactly one shunting instrument.
function twoLoads(){
 const injected=[...z.edges,['RET_SCL','GND',39200],['RET_SDA','GND',220000]];
 const sample=p=>oracle(injected,'DUT','GND',3.3,[],p,1e7);
 const v={...config,totalUA:+(sample().ua+2).toFixed(2),readings:[]};
 const log=[];
 for(let i=0;i<4;i++){
  const q=solve(v),p=q.choice.next||q.network.points.find(p=>p.key===q.verify?.key)||q.split?.choice?.next;
  log.push({voltageCount:v.readings.length,oneStatus:q.status,one:q.remaining.map(s=>s.label),
   split:q.split?.remaining.map(s=>s.label),conflict:q.conflict.map(x=>x.key),next:p?.key});
  if(i===1){assert.equal(q.remaining[0].site,'SCL');assert.equal(q.verify.key,'drop:R4')}
  if(i===2){assert.equal(q.status,'conflict');assert.equal(q.split.groups.length,2);assert.equal(q.split.remaining.length,2)}
  if(i===3){
   assert.equal(q.split.remaining.length,1);
   const [a,b]=q.split.remaining[0].loads;
   assert(a.site==='RET_SCL'&&covers(a.resistance[0],39200));
   assert(b.site==='RET_SDA'&&covers(b.resistance[0],220000));
  }else v.readings.push(read(p.key,+sample(p).mv.toFixed(2)));
 }
 assert(!solve({...v,readings:[v.readings[0],read('drop:R3',1600)]}).split);
 const noTotal=solve({...initial(v),origin:'scenario',readings:v.readings});assert(noTotal.split.remaining.length>=1);
 const impossible=solve({...v,totalUA:20000});assert.equal(impossible.split.status,'unresolved');
 return {injectedOhm:[39200,220000],totalUA:v.totalUA,readings:v.readings,log};
}
// Draw test values without using the inverse model, including transformed
// bridges whose probe voltages can change sign. Never give true R to solve().
const seed=731727;
let state=seed;
const rng=()=>{state=(Math.imul(state,1664525)+1013904223)>>>0;return state/4294967296};
const jitter=x=>x*(2*rng()-1);
function randomBridge(){
 const runs=144;let points=0,negative=0,openPossible=0,located=0;
 for(let i=0;i<runs;i++){
  const from='DUT',ref='GND',A='A'+i,B='B'+i,C='C'+i;
  const nets=[A,B,C],site=nets[i%3];
  const edges=[[from,A],[from,B],[A,B],[B,C],[A,C],[C,ref],[B,ref],[from,ref]].map(([s,t],j)=>{
   const pair=(i+j)%2?[s,t]:[t,s];return [...pair,Math.round(1e3+8e4*rng())];
  });
  const c=S.run(make(edges),{},D).analysis.circuit;
  const v={...initial(),meterMOhm:[.1,1,10,100][i%4],sites:nets.map(net=>({net}))};
  const voltage=3.3+.001*jitter(5),meter=v.meterMOhm*1e6*(1+jitter(.01));
  const real=edges.map(([s,t,r])=>[s,t,r*(1+jitter(.01))]);
  const R=10**(1+7*rng()),added=[...real,[site,ref,R]];
  const truth=p=>oracle(added,from,ref,voltage,[],p,meter);
  const total=truth().ua,base=oracle(real,from,ref,voltage,[]).ua;
  const obs={...v,origin:'scenario',readings:[]};
  if(i%3!==1)Object.assign(obs,{totalUA:total+2+jitter(.9),currentErrorUA:.5,otherUA:{lo:1.5,hi:2.5}});
  const plan=solve(v,c);
  for(const k of [(3*i+1)%plan.network.points.length,(3*i+3)%plan.network.points.length]){
   const probe=plan.network.points[k];
   obs.readings.push(read(probe.key,truth(probe).mv+jitter(2)));
  }
  const t=solve(obs,c),s=match(t,site,R);
  assert(s,'真值未覆盖 '+JSON.stringify({i,site,R,obs,results:t.remaining.map(q=>q.label)}));
  assert(covers(s.source,voltage));assert(covers(s.load,total));assert(covers(s.sourceExtraUA,total-base));
  if(t.remaining.some(q=>!q.site))openPossible++;
  if(t.remaining.length===1)located++;
  for(const p of plan.network.points){
   const x=truth(p).mv;assert(covers(s.mv[p.index],x));points++;if(x<-.01)negative++;
  }
 }
 return {runs,points,negative,located,openPossible,truthExcluded:0};
}
function blindSequence(){
 const counts={cases:0,oneSite:0,ambiguous:0,unloadedPossible:0,truthExcluded:0,probes:0,histogram:{}};
 const follow=counts.optional={tried:0,reduced:0,oneAdditional:0,afterOneRemaining:0,afterAllRemaining:0,extraProbes:0};
 for(let i=0;i<400;i++){
  const site=['RET_SCL','RET_SDA','SCL','SDA'][i%4],R=10**(2+5.3*rng()),src=3.3+jitter(.005),meter=1e7*(1+jitter(.01));
  const actual=z.edges.map(([a,b,r])=>[a,b,r*(1+jitter(.01))]);actual.push([site,'GND',R]);
  const sample=p=>oracle(actual,'DUT','GND',src,[],p,meter);
  const v={...config,totalUA:sample().ua+2+jitter(.5)+jitter(.5),readings:[]};
  let t=solve(v);
  assert(match(t,site,R));
  while(t.choice.next){
   const p=t.choice.next;v.readings.push(read(p.key,sample(p).mv+jitter(2)));
   assert(v.readings.length<=8);
   t=solve(v);assert(match(t,site,R));
  }
  counts.cases++;counts.probes+=v.readings.length;
  const k=String(v.readings.length);counts.histogram[k]=(counts.histogram[k]||0)+1;
  if(t.remaining.length===1)counts.oneSite++;else counts.ambiguous++;
  if(t.remaining.some(q=>!q.site))counts.unloadedPossible++;
  if(t.remaining.length>1){
   const saved=state,start=t.remaining.length;let n=0;
   while(t.choice.next||t.choice.optional){
    const p=t.choice.next||t.choice.optional;
    v.readings.push(read(p.key,sample(p).mv+jitter(2)));
    assert(v.readings.length<=8);t=solve(v);assert(match(t,site,R));
    if(!n){
     follow.tried++;if(t.remaining.length<start)follow.reduced++;
     if(t.remaining.length===1)follow.oneAdditional++;
    }
    n++;
   }
   if(t.remaining.length>1)follow.afterAllRemaining++;
   follow.extraProbes+=n;
   state=saved;
  }
 }
 follow.afterOneRemaining=counts.ambiguous-follow.oneAdditional;
 return counts;
}
function doubleSweep(){
 const out={cases:0,separate:0,multiplePairs:0,oneModelNotRejected:0,wrongSingleCompatible:0,truthExcludedAfterSplit:0,oneMore:0,stillAmbiguous:0};
 for(let i=0;i<160;i++){
  const real=z.edges.map(([a,b,r])=>[a,b,r*(1+jitter(.01))]),src=3.3+jitter(.005),meter=1e7*(1+jitter(.01));
  const load=[['SCL','RET_SCL'][i%2],['SDA','RET_SDA'][(i>>1)%2]].map(k=>[k,'GND',10**(3+3*rng())]);
  const sample=p=>oracle(real.concat(load),'DUT','GND',src,[],p,meter);
  const v={...config,totalUA:sample().ua+2+jitter(.5)+jitter(.5),readings:[]};
  for(const key of ['node:RET_SCL','node:RET_SDA']){
   const p=trial.network.points.find(p=>p.key===key);v.readings.push(read(key,sample(p).mv+jitter(2)));
  }
  const t=solve(v);out.cases++;
  if(!t.split){
   if(t.remaining.length){out.oneModelNotRejected++;if(t.remaining.length===1)out.wrongSingleCompatible++}
   continue;
  }
  const keep=t.split.remaining.find(s=>load.every(([n,,ohm])=>s.loads.some(q=>q.site===n&&q.resistance.some(b=>covers(b,ohm)))));
  assert(keep,'分支反推未覆盖 '+JSON.stringify({i,load,v,split:t.split.reason}));
  if(t.split.remaining.length>1)out.multiplePairs++;else out.separate++;
  if(t.split.remaining.length>1){
   const p=t.split.choice.next||t.split.choice.optional,saved=state;
   if(!p){out.stillAmbiguous++;continue}
   v.readings.push(read(p.key,sample(p).mv+jitter(2)));state=saved;
   const follow=solve(v).split;
   assert(follow.remaining.some(s=>load.every(([n,,ohm])=>s.loads.some(q=>q.site===n&&q.resistance.some(b=>covers(b,ohm))))));
   if(follow.remaining.length===1)out.oneMore++;else out.stillAmbiguous++;
  }
 }
 return out;
}
const report={method:'synthetic inverse-model software tests, no physical inputs',seed,thresholdChecks:boundaries,
 doubleExample:twoLoads(),bridge:randomBridge(),singleSweep:blindSequence(),doubleSweep:doubleSweep()};
const Rev=require('./revision.js'),net=structuredClone(z.raw);
for(const r of Object.values(net.components))if(r.props.Designator==='R2')r.props.Value='19.1K';
const cmp=Rev.compare(z.raw,net,{isolation:{...config,readings:[read('node:RET_SCL',2559.3)]}},D);
assert(cmp.probes);assert.equal(cmp.probes.settings.origin,'plan');assert(!cmp.probes.settings.readings);
assert(!cmp.probes.settings.otherUA&&!cmp.probes.settings.currentErrorUA&&!cmp.probes.settings.totalUA);
const ret=cmp.probes.entries.find(t=>t.site==='RET_SCL');assert(ret.before.belowOhm!==ret.after.belowOhm);
assert.match(Rev.markdown('A','B',cmp),/负载检测范围/);
const renamed=structuredClone(net);
for(const t of Object.values(renamed.components))for(const p of Object.values(t.pinInfoMap))if(p.net==='DUT')p.net='NEW';
const changed=Rev.compare(z.raw,renamed,{isolation:config},D);assert(!changed.probes);
assert(changed.notes.some(n=>n.includes('测量边界')));
if(process.argv[2])fs.writeFileSync(process.argv[2],JSON.stringify(report,null,2)+'\n',{flag:'wx'});
console.log(JSON.stringify({bridge:report.bridge,single:report.singleSweep,double:report.doubleSweep}));
console.log('PASS · continuous shunt inference, power attribution, resolution thresholds, single and separate branch input, weak effects, bridges and two-path counterexample.');
