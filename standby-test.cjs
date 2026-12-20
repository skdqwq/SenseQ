'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process');
const app=require('./senseq.cjs'),S=require('./analysis.js'),D=require('./divider.js'),B=require('./standby.js'),Rev=require('./revision.js'),T=require('./triage.js');
const pack=app.data(),demo=pack.examples.find(t=>t.id==='divider'),{raw,env}=demo,spec=env.standbyPlans[0];
const run=(o=raw,cfg=env)=>S.run(o,cfg,pack);
const base=run(),pf=base.preflight,b=pf.batteries[0],[t]=pf.standbyPlans;
const compute=change=>B.compute(b,{...spec,...change},pf,env.dividerTrials);
const near=(a,b)=>assert(Math.abs(a-b)<=1e-9*Math.max(1,Math.abs(a),Math.abs(b)),a+' vs '+b);
near(t.allocatedMAh,800);near(t.budgetUA,800000/5760);
near(t.branchUA,4e6/30000);near(t.stressUA,4.8e6/29700);near(t.branchMAh,768);
near(t.events[0].steadyUA,30);near(t.events[0].maxMAh,Math.ceil(240*86400/7)*.006*35/3600);
near(t.activityUA,t.events[0].maxMAh*1000/(24*240));near(t.roomUA,t.budgetUA-25-t.activityUA);
near(t.marginUA,t.roomUA-4e6/30000);
assert.equal(t.daysCovered,176);assert.equal(t.stressDaysCovered,153);
assert.equal(t.state,'over');assert.equal(t.events[0].minPeriodS,null);
assert.equal(t.joint.count,1);assert.deepEqual(t.joint.values,[30000,30000]);
assert.deepEqual(t.joint.sampling.map(q=>q.count),[0,0,0,1,1,1]);
near(t.joint.errorMarginMV,.85);
assert.equal(compute({days:120}).joint.choices.length,2);
assert.deepEqual(compute({days:120}).joint.choices[1].values,[27000,27000]);
near(t.joint.errorMV,39.15);near(t.joint.savedMAh,384);
assert.equal(t.curve.length,5);assert.equal(t.curve.at(-1).state,'over');
assert.equal(compute({days:1}).state,'room');
assert.equal(compute({days:160}).state,'stress');
assert.equal(compute({otherUA:10000}).minOhm,null);
assert.equal(compute({otherUA:10000}).joint.values,undefined);
assert.equal(compute({otherUA:null}).otherUA,null);
assert.equal(compute({days:365,tolerancePct:0}).curve.length,4);
assert.equal(compute({usablePct:100,capacityMAh:1e8}).daysCovered,36500);
assert.equal(compute({capacityMAh:1}).daysCovered,0);
assert.equal(compute({tolerancePct:null}).joint.values,undefined);
assert.equal(compute({sourceV:3}).joint.values,undefined);
assert.equal(compute({highV:5}).joint.values,undefined);
assert.equal(compute({days:260}).joint.values,undefined);
const slow=compute({days:120,events:[{name:'burst',durationMS:10,periodS:1,deltaMA:40}]});
assert(slow.events[0].minPeriodS>1);assert(slow.stressMarginUA<0);
const next=compute({days:120,events:[{name:'burst',durationMS:10,periodS:slow.events[0].minPeriodS,deltaMA:40}]});
assert(next.stressMarginUA>=-1e-9);
const two=compute({days:90,events:[...spec.events,{name:'other',durationMS:100,periodS:100,deltaMA:20}]});
near(two.steadyUA,50);near(two.activityUA,two.events.reduce((s,e)=>s+e.maxUA,0));
for(const change of [{days:0},{days:1.25},{days:36501},{capacityMAh:0},{usablePct:0},{usablePct:101},{tolerancePct:51},{highV:3},{sourceV:-1},{otherUA:-1},
 {otherUA:'90'},{measuredUA:10},{events:[...spec.events,...spec.events]},{events:Array(9).fill(spec.events[0])},
 {events:[{name:'a',deltaMA:1,durationMS:1001,periodS:1}]},{events:[{name:'b',deltaMA:1,durationMS:.0015,periodS:1}]},{events:1}]){
 assert.throws(()=>compute(change));
}
assert.throws(()=>B.scan([spec,spec],pf,env.dividerTrials));
assert.throws(()=>B.compute({...b,short:true},spec));
assert.throws(()=>B.compute({...b,uncertain:true},spec));
assert.throws(()=>B.compute({...b,uaPerV:0},spec));
const edit=D.draft(raw,pf.dividers[0],t.joint),after=run(edit).preflight.standbyPlans[0];
near(after.stressMarginUA,t.joint.stressMarginUA);near(after.branchUA,t.joint.nominalUA);
assert.equal(after.stressDaysCovered,245);assert.equal(after.joint.unchanged,true);
const compare=Rev.compare(raw,edit,env,pack,{simulated:true});
const budget=compare.findings.find(f=>f.kind==='battery').standby;
near(budget.afterMarginUA,after.stressMarginUA);assert.equal(budget.afterDays,245);
assert.equal(run(raw,{}).preflight.standbyPlans.length,0);
assert.equal(T.scope(base,env),T.scope(run(raw,{}),{}));
assert.equal(T.run(base,env,{}).measured,null);
const missing=structuredClone(edit);delete missing.components.R31;
const lost=Rev.compare(raw,missing,env,pack).findings.find(f=>f.kind==='battery');
assert.equal(lost.state,'unverified');assert.equal(lost.standby,undefined);
const parallel=structuredClone(raw);
parallel.components.R77={props:{Designator:'R77',Value:'30k'},pinInfoMap:{1:{net:'CELL_IN',number:'1'},2:{net:'GND',number:'2'}}};
const alt=run(parallel,{standbyPlans:[spec]}).preflight.standbyPlans[0];
near(alt.branchUA,2*t.branchUA);assert(!alt.joint.values);
// Independent, integer-time enumeration of all alignments and all possible
// periods on small horizons. Also detects a missed partial last pulse.
let windows=0,inversions=0;
for(let span=1;span<=32;span++)for(let on=1;on<=14;on++){
 const samples=[];
 for(let period=on;period<=Math.max(span,20,on);period++){
  const counts=[];
  for(let phase=0;phase<period;phase++){
   let count=0;for(let t=0;t<span;t++)if((phase+t)%period<on)count++;
   counts.push(count);
  }
  const expected={min:Math.min(...counts),max:Math.max(...counts)};
  assert.deepEqual(B.activity(span,on,period),expected);
  samples.push({period,...expected});windows++;
 }
 for(let limit=0;limit<=span;limit++){
  const answer=samples.find(q=>q.max<=limit);
  const actual=B.spacing({deltaMA:.001,on},span,(limit+.1)/span);
  assert.equal(actual,answer?answer.period/1e6:null);
  inversions++;
 }
}

const tmp=fs.mkdtempSync(path.join((fs.mkdirSync(path.join(__dirname,'build'),{recursive:true}),path.join(__dirname,'build')),'standby-'));
const cli=(name,args,success=true)=>{
 const file=path.join(tmp,name+'.html');
 const q=cp.spawnSync(process.execPath,['senseq.cjs','examples/divider.enet',file,'--config','examples/divider.json','--markdown',...args],{cwd:__dirname,encoding:'utf8',windowsHide:true});
 assert.equal(q.status,success?0:1,q.stderr);
 if(!success){assert(!fs.existsSync(file));return}
 const d=JSON.parse(fs.readFileSync(path.join(tmp,name+'.json'),'utf8'));
 const md=fs.readFileSync(path.join(tmp,name+'.md'),'utf8');
 assert.match(md,/待机预算/);assert.match(md,/周期唤醒/);assert.equal(d.triage.measured,null);return d;
};
const output=cli('case',['--try-budget','BT22']);assert(output.session.revision.simulated);
near(output.revision.findings.find(q=>q.kind==='battery').standby.afterMarginUA,t.joint.stressMarginUA);
cli('bad',['--try-budget','missing'],false);
cli('both',['--try-budget','BT22','--try-divider','U55.11'],false);
cli('missing-option',['--try-budget','BT22','--budget-choice','2'],false);
cli('wrong-index',['--budget-choice','3'],false);
const other=path.join(tmp,'second.json');
fs.writeFileSync(other,JSON.stringify({...env,standbyPlans:[{...spec,days:120}]}));
const tryTwo=cli('other',['--config',other,'--try-budget','BT22','--budget-choice','2']);
assert.equal(tryTwo.session.revision.raw.components.R31.props.Value,'27000');
console.log('PASS · standby, charge budget, partial pulses, E24, revision isolation, CLI, '+windows+' enumerated timing cases, '+inversions+' inverse spacing checks.');
