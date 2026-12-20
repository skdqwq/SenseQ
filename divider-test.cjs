'use strict';
const assert=require('node:assert/strict'),app=require('./senseq.cjs'),S=require('./analysis.js'),D=require('./divider.js'),R=require('./revision.js');
const pack=app.data(),demo=pack.examples.find(t=>t.id==='divider'),raw=demo.raw,v=demo.env.dividerTrials[0];
const run=(o=raw,cfg={})=>S.run(o,cfg,pack).preflight,first=o=>run(o).dividers[0];
const variant=f=>{const o=structuredClone(raw);f(o.components);return o};
const close=(a,b)=>assert(Math.abs(a-b)<=1e-8*Math.max(1,Math.abs(a),Math.abs(b)),a+' vs '+b);
const part=(key,u,l,x)=>({props:{Designator:key,Value:String(x)},pinInfoMap:{1:{number:'1',net:u},2:{number:'2',net:l}}});
const q=first(raw),t=run(raw,demo.env).dividerTrials[0];
assert.equal(q.adc,true);assert.equal(q.stm,true);assert.equal(q.pin,'U55.11');assert.equal(q.reference,'common');assert.equal(q.exampleCycles,13.5);
close(q.rth,7500);close(q.ratio,.5);
assert.deepEqual(t.original.misses,['支路电流']);assert.equal(t.count,2);
assert.deepEqual(t.trials.map(x=>x.values),[[30000,30000],[27000,27000]]);
close(t.trials[0].errorMV,39.15);close(t.trials[0].rthMax,15150);close(t.trials[0].minV,1.96485);
close(t.trials[0].highUA,4.8e6/60000/.99);close(t.trials[0].mah30,48);
assert.deepEqual(t.sampling.map(z=>z.values?.[0]||null),[null,null,null,30000,30000,30000]);
assert.deepEqual(D.ref.samples.map(([k,r])=>D.cycles(r)),[1.5,7.5,13.5,28.5,41.5,55.5]);
assert.equal(D.cycles(50001),null);
assert.match(D.describe(q),/7.5 kΩ/);assert.match(D.summary(t),/39.15 mV/);
const open=D.compute(q,{sourceV:3});
assert.equal(open.trials.length,0);assert.equal(open.original.errorMV,null);assert.equal(open.original.leakMV,null);
assert.equal(D.compute(q,{sourceV:4,maxSourceOhm:10000}).trials.length,0);
assert.equal(D.compute(q,{...v,leakUA:0,tolerancePct:0}).original.errorMV,0);
assert.equal(D.compute(q,{...v,maxErrorMV:12}).trials.length,0);
assert.equal(D.compute(q,{...v,maxInputV:2}).trials.length,0);
assert.equal(D.compute(q,{...v,stmCycles:7.5}).trials.length,0);
assert.equal(D.compute(q,{...v,stmCycles:1.5,budgetUA:null}).trials[0].values[0],750);
assert.equal(D.compute(q,{...v,stmCycles:7.5,budgetUA:null}).trials[0].values[0],11000);
assert.equal(D.compute(q,{...v,stmCycles:13.5,budgetUA:null}).trials[0].values[0],22000);
for(const bad of [{sourceV:0},{sourceV:101},{sourceV:'4'},{sourceV:1e-323},{highV:3},{tolerancePct:100},{leakUA:-.01},{leakUA:null},
 {maxErrorMV:-.1},{maxSourceOhm:3},{budgetUA:NaN},{stmCycles:71.5},{stmCycles:0},{sameReference:'true'}]){
 assert.throws(()=>D.compute(q,{...v,...bad}),JSON.stringify(bad));
}
for(const bad of [true,[v,v],[{...v,source:'BTX'}],[{...v,pin:'U55.9'}],Array(17).fill({})])assert.throws(()=>run(raw,{dividerTrials:bad}));
const isolated=variant(c=>c.U55.pinInfoMap[8].net='AGND');
const a=first(isolated);
assert.equal(a.reference,'separate');assert.equal(D.compute(a,v).trials.length,0);
assert(D.compute(a,{...v,sameReference:true}).trials.length);
assert.equal(first(isolated).reference,'separate');
const link=structuredClone(isolated);link.components.R80=part('R80','AGND','GND',0);
assert.equal(first(link).reference,'common');assert(first(link).series);
link.components.R80.props.DNP=1;assert.equal(first(link).reference,'separate');
const noRef=first(variant(c=>delete c.U55.pinInfoMap[8]));assert.equal(noRef.reference,'unknown');
const diff=first(variant(c=>c.U55.props['Manufacturer Part']='STM32F103C6T6'));
assert(!diff.stm);assert.throws(()=>D.compute(diff,v));assert(D.compute(diff,{...v,stmCycles:null,maxSourceOhm:26000}).trials.length);
assert(!first(variant(c=>c.U55.pinInfoMap[11].name='PC12')).stm);
assert.equal(first(variant(c=>c.R31.props.DNP=1)),undefined);
const cap=first(variant(c=>c.C70=part('C70','MONITOR','GND','470pF')));
assert.equal(D.compute(cap,v).trials.length,0);assert.deepEqual(cap.capacitors,['C70']);
const parallel=first(variant(c=>c.R70=part('R70','MONITOR','GND','15k')));
close(parallel.rth,5000);close(parallel.ratio,1/3);assert(!parallel.series);assert.throws(()=>D.compute(parallel,v));
const extra=first(variant(c=>c.R71=part('R71','CELL_IN','GND','47k')));
assert(!extra.series);close(extra.rth,q.rth);
const missing=first(variant(c=>c.R72=part('R72','MONITOR','GND','TBD')));
assert(missing.unknownR.includes('R72'));assert(!missing.series);
const nested=variant(c=>{
 c.R31.pinInfoMap[2].net='MIDPOINT';c.R65=part('R65','MIDPOINT','MONITOR','15k');
 c.C77=part('C77','MIDPOINT','GND','10nF');
});
assert.equal(D.compute(first(nested),v).trials.length,0);
delete nested.components.C77;
assert.equal(first(nested).split,2);close(first(nested).rth,10000);close(first(nested).ratio,1/3);
const newRaw=D.draft(raw,q,t.trials[0]);
assert.equal(newRaw.components.R31.props.Value,'30000');assert.equal(raw.components.R31.props.Value,'15K');
assert.throws(()=>D.draft(newRaw,q,t.trials[0]));close(first(newRaw).rth,15000);
const compare=(other,settings=demo.env)=>R.compare(raw,other,settings,pack,{simulated:true});
const d=compare(newRaw);assert.equal(d.counts.reduced,2);assert.match(R.markdown('A','B',d),/试算副本/);
const tooHigh=variant(c=>c.R31.props.Value=c.R32.props.Value='82k');
const extremes=compare(tooHigh),div=r=>r.findings.find(x=>x.kind==='divider');
assert.equal(extremes.findings.find(t=>t.kind==='battery').state,'reduced');
assert.equal(div(extremes).state,'raised');assert.deepEqual(div(extremes).missesAfter,['源阻抗','静态误差']);
for(const raw2 of [isolated,nested,variant(c=>c.U55.props['Manufacturer Part']='NEW'),variant(c=>c.R32.props.Tolerance='5%'),
 variant(c=>c.U55.pinInfoMap[11].net='OPEN'),variant(c=>c.C44=part('C44','MONITOR','GND','10nF'))])assert.equal(div(compare(raw2)).state,'unverified');
assert.equal(div(compare(newRaw,{})).state,'unverified');
for(let i=0;i<120;i++){
 const x=100+(i*347)%50000,y=50+(i*1567)%90000,h=2.8+(i%25)/10,leak=(i%10)*.1;
 const r=first(variant(c=>{c.R31.props.Value=String(x);c.R32.props.Value=String(y)}));
 const o=D.compute(r,{sourceV:h,highV:h,tolerancePct:2,leakUA:leak}).original;
 close(r.rth,x*y/(x+y));close(r.ratio,y/(x+y));close(o.nominalUA,h*1e6/(x+y));
 for(const i of [.98,1.02])for(const j of [.98,1.02])for(const sign of [-1,1]){
  const a=x*i,b=y*j,nom=h*y/(x+y),volts=(h/a+sign*leak*1e-6)/(1/a+1/b);
  assert(volts>=o.minV-1e-10&&volts<=o.maxV+1e-10);
  assert(Math.abs(volts-nom)*1000<=o.errorMV+1e-7);
 }
}
console.log('PASS · divider matching, references, leakage, E24, time selection, failed targets, A/B checks, 120 networks and 960 error corners.');
