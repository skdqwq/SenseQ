'use strict';
// Separate circuit oracle: sum currents at the sense node, and search the
// E24 grid at trial leakage levels instead of reusing the inverse formulas.
const assert=require('node:assert/strict'),fs=require('node:fs'),cp=require('node:child_process'),path=require('node:path');
const D=require('./divider.js'),R=require('./reserve.js'),B=require('./standby.js'),A=require('./analysis.js'),rev=require('./revision.js');
const app=require('./senseq.cjs').data(),cfg=require('./examples/reserve.json');
const raw=app.examples.find(x=>x.id==='poweroff').raw;
const near=(a,b,p=1e-8)=>assert(Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<=p*Math.max(1,Math.abs(a),Math.abs(b)),a+' vs '+b);
const plan=(days,st={},dc={})=>({...cfg,standbyPlans:[{...cfg.standbyPlans[0],days,...st}],dividerTrials:[{...cfg.dividerTrials[0],...dc}]});
const read=(env=cfg,o=raw)=>A.run(o,env,app).preflight;
const get=(...args)=>read(plan(...args)).standbyPlans[0].joint;
const stored=JSON.stringify(raw),p=read(),[q]=p.dividers,j=p.standbyPlans[0].joint,a=j.reserve;
assert.equal(j.count,1);assert.equal(a.count,0);assert.equal(a.state,'grid');
assert.deepEqual(a.nearest,{below:60000,above:66000});
near(a.minOhm,60188.934909);near(a.maxOhm,63366.336634);
near(j.stressMarginUA,.24634096);near(a.best.marginUA,-.25365904);
assert.equal(a.candidates[0].fits,false);assert.equal(a.candidates[0].checkLeakUA,.49268);
assert.equal(a.inverse.checkLeakUA,.96009);assert.deepEqual(a.inverse.values,[33000,33000]);
const retry=l=>get(245,{}, {leakUA:l}).reserve;
assert.equal(retry(a.inverse.checkLeakUA).state,'fit');
assert.equal(retry(.9601).count,0);
// 30, 33, 36, 39, 43 and 47 kΩ per arm. Only the first loses budget.
assert.equal(retry(a.candidates[0].checkLeakUA).count,6);
assert.equal(retry(.49269).count,5);
assert.equal(get(260).reserve.state,'conflict');assert.equal(get(260).reserve.nextCycles,null);
const normal=get(240).reserve;
const remaining=800e3/5760-35e3*.006*Math.ceil(240*86400/7)/(240*86400)-4.8e6/59400-.5;
near(normal.best.otherLimitUA,remaining);near(normal.best.marginUA,remaining-25);
assert.equal(normal.state,'fit');assert.equal(normal.count,1);assert.equal(normal.nextCycles,null);
assert.equal(get(240,{}, {stmCycles:7.5}).reserve.nextCycles,28.5);
assert.match(B.reserveText(get(240,{otherUA:null}).reserve),/未填其余/);
assert.equal(get(240,{otherUA:10000}).reserve,undefined);
assert.equal(get(240,{highV:5}).reserve,undefined);
assert.equal(get(240,{}, {maxErrorMV:null}).reserve,undefined);
assert.equal(get(240,{}, {stmCycles:null,maxSourceOhm:24000}).reserve.schedule.length,0);
assert.equal(get(240,{}, {leakUA:0}).reserve.best.additionalUA,0);
assert.equal(get(245,{}, {maxErrorMV:2}).reserve.maxBy,'error');
assert.equal(get(245,{}, {maxInputV:.01}).reserve.maxBy,'high');
const noUpper=get(240,{sourceV:.01},{sourceV:.01,maxInputV:null,maxErrorMV:150});
assert.equal(noUpper.reserve.upperChecked,false);assert.equal(noUpper.reserve.maxBy,'low');
assert.equal(noUpper.reserve.count,0);assert.equal(noUpper.count,0);
assert.equal(get(245,{}, {leakUA:200}).reserve.minOhm,null);
assert.equal(get(245,{}, {leakUA:200}).reserve.state,'conflict');
assert.equal(get(245,{}, {budgetUA:70}).reserve.minBy,'branch');
near(normal.best.sourceOhm,15150);
near(get(240).extension.maxOhm,850);
assert.equal(get(240).extension.kind,'静态误差');
const atLimit=get(240,{}, {seriesOhm:850});
near(atLimit.errorMV,40);near(atLimit.sourceOhm,16000);
assert.equal(atLimit.count,1);assert.equal(atLimit.reserve.count,1);
const excessive=get(240,{}, {seriesOhm:851});
assert.equal(excessive.count,0);assert.equal(excessive.reserve.state,'grid');
assert.equal(get(240,{}, {seriesOhm:26000}).reserve.state,'conflict');
assert.throws(()=>get(240,{}, {seriesOhm:-1}));
assert.throws(()=>get(240,{}, {seriesOhm:'1k'}));
const board={...q,pins:[{...q.pins[0],model:'STM32F103CB module'}]};
assert.match(D.compute(board,cfg.dividerTrials[0]).caution.join(''),/器件标注疑似板卡/);
const noLeak=get(240,{}, {leakUA:0,seriesOhm:2500});
assert.equal(noLeak.extension.kind,'源阻抗');near(noLeak.sourceOhm,noLeak.reserve.best.sourceOhm);
near(noLeak.extension.maxOhm-noLeak.extension.roomOhm,2500);
assert.equal(get(245,{}, {leakUA:0,maxErrorMV:1}).reserve.maxOhm,0);
const q1={...q,reference:'separate'};
const fake=(q,d=cfg.dividerTrials[0])=>B.compute(p.batteries[0],cfg.standbyPlans[0],{dividers:[q]},[d]).joint.reserve;
assert.equal(fake(q1),undefined);
assert.equal(fake(q1,{...cfg.dividerTrials[0],sameReference:true}).assumedReference,true);
assert.equal(fake({...q,capacitors:['C77']}),undefined);
assert.equal(fake({...q,series:false}),undefined);
assert.equal([...D.scaled({...q,resistors:[{value:10000},{value:10000.000001}]})].length,0);
const draft=D.draft(raw,q,j);
const comparison=rev.compare(raw,draft,cfg,app,{simulated:true});
const finding=comparison.findings.find(v=>v.kind==='divider');
assert.equal(finding.state,'remains');near(finding.loaded.afterMarginUA,a.best.marginUA);
assert.match(finding.why,/计入漏电后超出预算/);
assert.equal(JSON.stringify(raw),stored);
const different=structuredClone(draft);
const port=Object.values(different.components).find(e=>e.props.Designator==='J28');
port.pinInfoMap[1].net='DISCONNECTED_TEST';
assert(!rev.compare(raw,different,cfg,app).findings.find(v=>v.kind==='divider').loaded);
const e24='10 11 12 13 15 16 18 20 22 24 27 30 33 36 39 43 47 51 56 62 68 75 82 91'.split(' ').map(Number);
const nums=new Set();
for(let m=1;m<=1e7;m*=10)for(const v of e24)if(v*m<=1e8)nums.add(v*m);
let seed=17351;
const rand=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/2**32);
const pick=a=>a[Math.floor(rand()*a.length)];
let checks=0,grids=0,brackets=0,sinks=0,counts={fit:0,conflict:0,grid:0},leakRecoveries=0;
for(let t=0;t<1200;t++){
 const n=2+Math.floor(rand()*5),cut=1+Math.floor(rand()*(n-1));
 const rs=Array.from({length:n},()=>pick(t%2?[10,10,10,10]:[10,12,15,22,30,33,47,68])*100);
 const sum=v=>v.reduce((a,b)=>a+b,0),top=sum(rs.slice(0,cut)),bottom=sum(rs.slice(cut)),ratio=bottom/(top+bottom);
 const tap={...q,top,bottom,ratio,ohm:top+bottom,rth:top*bottom/(top+bottom),split:cut,resistors:rs.map((value,i)=>({id:'R'+i,value}))};
 const tol=pick([0,.001,.005,.01,.05,.2]),low=.2+3.2*rand(),high=low+2*rand(),L=t%11?4*rand():0;
 const r={budgetUA:20+450*rand(),activityUA:4*rand(),otherUA:7*rand()};
 r.roomUA=r.budgetUA-r.activityUA-r.otherUA;
 const d={sourceV:low,highV:high,tolerancePct:tol*100,leakUA:L,maxSourceOhm:500+rand()*135000,maxErrorMV:.2+240*rand(),
  maxInputV:t%4?high*ratio*(.975+rand()*.8):null,budgetUA:t%3?null:25+rand()*180};
 d.seriesOhm=t<600?0:rand()*15000;
 const trial=D.compute(tap,{...d,budgetUA:Math.min(r.roomUA,d.budgetUA??Infinity)}),o=R.evaluate(tap,trial,d,r);
 counts[o.state]++;
 // For the reference implementation, physically solve both arms at all
 // tolerance vertices. Keep the original conservative ADC error guarantee.
 function inspect(s,l){
  let cur=-Infinity,rt=0,unloaded=0,lowTap=Infinity,highTap=0,offset=0;
  for(const df of [1-tol,1+tol])for(const dg of [1-tol,1+tol]){
   const ua=s*(1-ratio)*df,ub=s*ratio*dg,cond=1/ua+1/ub;
   const node=(high/ua-l*1e-6)/cond;
   cur=Math.max(cur,1e6*(high-node)/ua);
   rt=Math.max(rt,1/cond);
   highTap=Math.max(highTap,(high/ua)/cond);
   lowTap=Math.min(lowTap,(low/ua)/cond);
   unloaded=Math.max(unloaded,1e6*high/(ua+ub));
   offset=Math.max(offset,Math.abs((high/ua)/cond-high*ratio)*1000);
  }
  rt+=d.seriesOhm;
  const drop=l*1e-6*rt;
  return {cur,ok:cur<=r.roomUA+1e-9&&rt<=d.maxSourceOhm+1e-9&&
    (d.budgetUA==null||unloaded<=d.budgetUA+1e-9)&&offset+1000*drop<=d.maxErrorMV+1e-9&&
    lowTap>=drop-1e-12&&(d.maxInputV==null||highTap+drop<=d.maxInputV+1e-12)};
 }
 const grid=Array.from(nums).filter(z=>rs.every(v=>Number.isInteger(v*z/rs[0])&&nums.has(v*z/rs[0])))
  .map(z=>z*sum(rs)/(rs[0]*10));
 const ok=grid.filter(s=>inspect(s,L).ok);
 assert.equal(o.count,ok.length,'grid mismatch on trial '+t);
 assert(o.count<=trial.count);assert.equal(o.candidates.length,trial.trials.length);
 for(const [i,choice] of trial.trials.entries()){
  const exact=inspect(sum(choice.values),L);near(o.candidates[i].loadedUA,exact.cur);
  assert.equal(o.candidates[i].fits,exact.ok);
  if(exact.ok){
   const cap=choice.extension.maxOhm;
   assert(cap>=d.seriesOhm-1e-6);
   const swept=k=>D.compute(tap,{...d,seriesOhm:k}).trials.some(w=>w.values.every((v,i)=>v===choice.values[i]));
   assert(swept(cap));assert(!swept(cap+Math.max(.001,cap*1e-5)),JSON.stringify({t,cap,b:choice.extension.kind,lim:d.maxInputV}));
  }
 }
 if(o.count){
  near(o.best.ohm,ok.at(-1));
  near(o.best.marginUA,r.roomUA-inspect(o.best.ohm,L).cur);
  assert.equal(o.state,'fit');
 }
 near(o.originalLoadedUA,inspect(top+bottom,L).cur);
 if(o.state!=='conflict'){
  assert(inspect(o.minOhm,L).ok);assert(inspect(o.maxOhm,L).ok);
  assert(!inspect(o.minOhm*.99999,L).ok);assert(!inspect(o.maxOhm*1.00001,L).ok);
  brackets++;
 }else assert(!ok.length&&o.minOhm>o.maxOhm);
 for(const s of [top+bottom,400+rand()*2e5,grid[Math.floor(rand()*grid.length)]]){
  assert.equal(inspect(s,L).ok,s>=o.minOhm&&s<=o.maxOhm);
  checks++;
 }
 if(o.inverse){
  const inv=o.inverse,s=inv.ohm;
  assert(inspect(s,inv.checkLeakUA).ok);assert(inspect(s,inv.maxLeakUA).ok);
  assert(!grid.some(g=>inspect(g,inv.maxLeakUA+Math.max(1e-6,inv.maxLeakUA*1e-5)).ok));
  if(!o.count)leakRecoveries++;
  const again={...d,leakUA:inv.checkLeakUA};
  const second=R.evaluate(tap,D.compute(tap,{...again,budgetUA:Math.min(r.roomUA,d.budgetUA??Infinity)}),again,r);
  assert(second.count>0);
  near(inv.checkLoadedUA,inspect(s,inv.checkLeakUA).cur);
 }else assert(!grid.some(s=>inspect(s,0).ok));
 for(let k=0;k<10;k++){
  const real=rs.map(v=>v*(1+(rand()*2-1)*tol)),a=sum(real.slice(0,cut)),b=sum(real.slice(cut));
  const v=low+(high-low)*rand(),h=(v/a-L*(rand()*2-1)*1e-6)/(1/a+1/b);
  assert(1e6*(v-h)/a<=o.originalLoadedUA+1e-9);sinks++;
 }
 grids+=grid.length;
}
assert(Object.values(counts).every(n=>n>5));assert(leakRecoveries>0);
const dir=fs.mkdtempSync(path.join((fs.mkdirSync(path.join(__dirname,'build'),{recursive:true}),path.join(__dirname,'build')),'reserve-'));
const file=path.join(dir,'case');
const x=cp.spawnSync(process.execPath,['senseq.cjs','examples/power-off/SenseQ.enet',file+'.html','--config','examples/reserve.json','--try-budget','BT22','--markdown'],{cwd:__dirname,encoding:'utf8',windowsHide:true});
assert.equal(x.status,0,x.stderr);assert.match(x.stdout,/0\.96009 µA/);
const report=JSON.parse(fs.readFileSync(file+'.json'));
assert.equal(report.triage.measured,null);assert.deepEqual(report.preflight.standbyPlans[0].joint.reserve,a);
assert.match(fs.readFileSync(file+'.md','utf8'),/0\.49268 µA/);
console.log('PASS · independent DC inversion, editor export, CLI, report and revision',JSON.stringify({trials:1200,grids,checks,brackets,sinks,counts,leakRecoveries}));
