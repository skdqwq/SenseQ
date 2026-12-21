'use strict';
const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const dir=fs.mkdtempSync(path.join((fs.mkdirSync(path.join(__dirname,'build'),{recursive:true}),path.join(__dirname,'build')),'test-'));
const digest=v=>crypto.createHash('sha256').update(v).digest('hex');
const call=(program,args,fail=false)=>{
 const r=cp.spawnSync(process.execPath,[program,...args],{encoding:'utf8',windowsHide:true,cwd:__dirname,timeout:100000,maxBuffer:10*1024*1024});
 if(r.error)throw r.error;
 if(!fail)assert.equal(r.status,0,r.stderr||r.stdout);else assert.notEqual(r.status,0);
 return r;
};
let scenarioCount=0;
function example(id,file,config,extra=[]){
 scenarioCount++;
 const prefix=path.join(dir,id);
 const args=[file,prefix+'.html',...(config?['--config','examples/'+config+'.json']:[]),'--markdown',...extra];
 const w=call('senseq.cjs',args);
 const j=JSON.parse(fs.readFileSync(prefix+'.json','utf8'));
 assert.equal(j.session.schema,2);assert(j.session.raw);
 assert(j.triage.queue.length<=3);
 const body=fs.readFileSync(prefix+'.html','utf8');
 assert.equal(j.buildVersion,require('./package.json').version);
 assert.equal(j.version,'SenseQ '+j.buildVersion.split('.').slice(0,2).join('.'));
 assert(body.includes('<footer>SenseQ '+j.buildVersion+' ·'));assert(body.includes('connect-src \'none\''));
 assert(fs.readFileSync(prefix+'.md','utf8').includes('单板低功耗排查单'));
 const repeated=call('senseq.cjs',args,true);assert.match(repeated.stderr,/不会覆盖/);
 assert.equal(fs.readFileSync(prefix+'.html','utf8'),body);
 console.log('PASS',id,w.stdout.trim().split('\n')[1]);
 return j;
}
for(const name of ['test.cjs','bom-check-test.cjs','procurement-test.cjs','preflight-test.cjs','indicators-test.cjs','isolation-test.cjs','isolation-bench.cjs','load-test.cjs','pair-test.cjs','rail-names-test.cjs','supply-test.cjs','divider-test.cjs','reserve-test.cjs','power-off-test.cjs','revision-test.cjs','advanced-test.cjs','timing-test.cjs','bursts-test.cjs','cadence-test.cjs','logic-test.cjs','triage-test.cjs','models-test.cjs','notes-test.cjs','records-test.cjs','field-test.cjs','intake-test.cjs','verify-practice.cjs','meter-test.cjs']){
 const r=call(name,[]);fs.writeFileSync(path.join(dir,name+'.txt'),r.stdout);
 console.log(name,r.stdout.trim().split('\n').at(-1));
}
const a=example('constant','examples/domain-host/SenseQ.enet','domain'),b=example('switched','examples/domain-local/SenseQ.enet','domain');
const loadNet='examples/twin/SQ02.enet',inversion=['--find-load','DUT','GND','3.3'];
const load=example('load',loadNet,'unknown-load'),trial=example('load-cli',loadNet,null,[...inversion,'--trial-current','77.35','0.5','1.5','2.5']);
assert.deepEqual(load.preflight.isolation,trial.preflight.isolation);
const multiple=example('two-loads',loadNet,null,[...inversion,'--trial-current','91.61','0.5','1.5','2.5',
 '--trial-voltage','node:RET_SCL','2559.34','--trial-voltage','drop:R4','129.72','--trial-voltage','node:RET_SDA','3135.41']);
assert.equal(multiple.preflight.isolation.split.remaining.length,1);assert.equal(multiple.triage.measured,null);
assert.match(fs.readFileSync(path.join(dir,'two-loads.md'),'utf8'),/独立支路分别复核/);
const design=example('load-plan','examples/feather.enet',null,['--find-load','VBAT','GND','3.7']);
const meterInput='examples/power-off/SenseQ.enet',pairFlags=['--find-load','CELL_IN','GND','3.7'];
const paired=example('high-z-reference',meterInput,'paired'),pairCLI=example('pair-cli',meterInput,null,[...pairFlags,'--trial-pair','node:MONITOR','1848.61','1828.46']);
assert.deepEqual(pairCLI.preflight.isolation,paired.preflight.isolation);
assert.equal(pairCLI.preflight.isolation.calibrated.without,2);
assert.equal(pairCLI.preflight.isolation.calibrated.with,1);
assert.equal(pairCLI.triage.measured,null);
assert.match(fs.readFileSync(path.join(dir,'high-z-reference.md'),'utf8'),/加入高阻基准后余 1 种/);
assert.equal(design.preflight.isolation.detection.length,1);assert.equal(design.preflight.isolation.origin,'plan');
for(const args of [['--find-load','DUT','GND'],[...inversion,'--trial-current','10','0','0'],
 ['--trial-pair','node:SCL','3297','2559'],[...inversion,'--trial-pair','node:SCL','3297'],
 [...inversion,'--trial-pair','drop:R4','0','1'],[...inversion,'--trial-pair','node:SCL','4550','1'],
 [...inversion,'--trial-voltage','node:SCL','2559','--trial-pair','node:SCL','3297','2559'],
 ['--trial-voltage','drop:R1','1'],[...inversion,'--config','examples/twin.json'],
 [...inversion,'--trial-voltage','node:SCL','N/A'],[...inversion,'--trial-current','12','1','3','1']]){
 const dest=path.join(dir,'bad-load.html');call('senseq.cjs',[loadNet,dest,...args],true);assert(!fs.existsSync(dest));
}
for(const [name,base,n] of [['keys','SenseQ',8],['twin','SQ02',2]]){
 const report=example(name,'examples/'+name+'/'+base+'.enet',name);
 const t=report.preflight.isolation;
 assert.equal(t.remaining.length,n);assert.equal(t.choice.depth,1);assert.equal(report.triage.measured,null);
 const doc=fs.readFileSync(path.join(dir,name+'.md'),'utf8');
 assert(doc.includes(t.binding)&&doc.includes(t.choice.next.red)&&doc.includes(t.caption));
}
assert.deepEqual(a.power.pads.map(q=>q.key),['U2.3','U2.4']);assert(!b.power.pads.length);
const change=example('compare','examples/domain-host/SenseQ.enet','domain',['--compare-design','examples/domain-local/SenseQ.enet']);
assert.deepEqual(change.revision.changes.map(t=>t.part),['R3.1','R4.1']);
assert.equal(change.revision.counts.reduced,2);assert(change.session.revision.raw);
assert(fs.readFileSync(path.join(dir,'compare.md'),'utf8').includes('改版对比'));
for(const invalid of [['--battery-voltage','3.3'],['--compare-design','examples/standby.cir'],['--compare-page','P1']]){
 call('senseq.cjs',['examples/supply.enet',path.join(dir,'invalid-revision.html'),...invalid],true);
 assert(!fs.existsSync(path.join(dir,'invalid-revision.html')));
}
const syncOpts=['--current','examples/sync/SQ03-synthetic.csv','--logic','D0','JP1.2','low','--logic','D1','R6.1','high','--use-current','--gates-csv'];
const wired=example('gates','examples/sync/SQ03.enet','sync',syncOpts);
assert(wired.triage.simulation);assert(wired.currentLog.sync.stats.channels.every(q=>q.count===6));
assert(!wired.currentLog.series);assert.match(fs.readFileSync(path.join(dir,'gates.md'),'utf8'),/19.9341/);
assert.equal(fs.readFileSync(path.join(dir,'gates-gates.csv'),'utf8').trim().split('\n').length,13);
for(const flags of [['--logic','D0','JP1.2','low'],['--current','examples/pulse-simulated.csv','--logic','D0','JP1.2','low'],
  [...syncOpts,'--logic','D2','Q1.1','high'],[...syncOpts,'--edge-us','-1'],[...syncOpts,'--logic','D3','NO.3','high'],
  ['--gates-csv'],['--edge-us','7']]){
 const dest=path.join(dir,'invalid-gate.html');
 call('senseq.cjs',['examples/sync/SQ03.enet',dest,...flags],true);assert(!fs.existsSync(dest));
}
const costOptions=['--current','examples/frequency-synthetic.csv','--compare-current','examples/charge-synthetic.csv','--use-current','--same-boundary','--single-change','--bursts-csv','--join-ms','2'];
const diffCost=example('cost','examples/timed.cir','timed',costOptions);
assert(diffCost.triage.comparison.offset&&diffCost.triage.comparison.synthetic);
assert.equal(diffCost.triage.items.find(t=>t.key===diffCost.triage.queue[0]).state,'uncertain');
assert.match(fs.readFileSync(path.join(dir,'cost.md'),'utf8'),/单组电量变化 -75 µA/);
for(const [name,n] of [['cost-bursts.csv',10],['cost-after-bursts.csv',5]]){
 const rows=fs.readFileSync(path.join(dir,name),'utf8').trim().split('\n');
 assert.equal(rows.length,n+1);assert(rows.slice(1).every(s=>s.startsWith('synthetic,')));
}
const protectedCSV=path.join(dir,'preserve-after-bursts.csv');
fs.writeFileSync(protectedCSV,'keep');
for(const flags of [['--bursts-csv'],['--join-ms','1'],['--current','examples/charge-synthetic.csv','--join-ms','-1'],costOptions]){
 const dest=path.join(dir,'preserve.html');
 call('senseq.cjs',['examples/timed.cir',dest,...flags],true);assert(!fs.existsSync(dest));assert(!fs.existsSync(path.join(dir,'preserve-bursts.csv')));
 assert.equal(fs.readFileSync(protectedCSV,'utf8'),'keep');
}
const c=example('cycle','examples/timed.cir','timed',['--current','examples/pulse-simulated.csv','--firmware','examples/timer-simulated.cpp','--use-current']);
assert.equal(c.triage.items[0].matches[0].line,4);assert(Math.abs(c.triage.gap-280)<1e-6);
const v=example('paired','examples/timed.cir','timed',['--current','examples/pulse-simulated.csv','--compare-current','examples/post-simulated.csv','--use-current','--single-change','--same-boundary']);
assert(v.triage.comparison.used&&v.triage.comparison.synthetic&&v.triage.settled);
assert(Math.abs(v.triage.comparison.activity-290)<1e-5);
const declared=path.join(dir,'generated.csv'),plain=path.join(dir,'local.csv');
const csv='time_ms,current_uA\n'+Array.from({length:201},(_,i)=>i+','+(i%40>=11&&i%40<16?1500:25)).join('\n');
fs.writeFileSync(declared,'# SenseQ: synthetic\n'+csv);fs.writeFileSync(plain,csv);
const mixed=example('declared','examples/timed.cir','timed',['--current',declared,'--compare-current',plain,'--same-boundary','--single-change','--use-current']);
assert(mixed.currentLog.synthetic&&mixed.session.log.info.declaredSynthetic&&mixed.triage.lab&&mixed.triage.simulation);
assert(!mixed.triage.comparison.used&&mixed.triage.comparison.problems.includes('演练与本地记录混用'));
assert.match(fs.readFileSync(path.join(dir,'declared.md'),'utf8'),/合成演练/);
const d=example('loop','examples/coreink.enet');assert.equal(d.triage.items[0].target,'U2.7');
const div=example('divider','examples/divider.enet','divider');
assert.equal(div.preflight.dividerTrials[0].trials[0].values[0],30000);
assert.match(fs.readFileSync(path.join(dir,'divider.md'),'utf8'),/DS5319/);
const dv=example('draft','examples/divider.enet','divider',['--try-divider','U55.11']);
assert.equal(dv.session.revision.simulated,true);assert.equal(dv.revision.counts.reduced,2);
assert.equal(dv.session.raw.components.R31.props.Value,'15K');assert.equal(dv.session.revision.raw.components.R31.props.Value,'30000');
for(const args of [[],['--config','examples/divider.json','--compare-design','examples/supply.enet'],['--config','examples/domain.json']]){
 const target=path.join(dir,'bad-draft.html');
 call('senseq.cjs',['examples/divider.enet',target,'--try-divider','U55.11',...args],true);
 assert(!fs.existsSync(target));
}
const rails=example('rails','examples/rails/SenseQ.enet');
assert.equal(rails.preflight.railNames[0].groups,2);
assert.deepEqual(rails.preflight.railNames[0].common[0].via,['R70']);
assert.match(fs.readFileSync(path.join(dir,'rails.md'),'utf8'),/同电压标注/);
const lamps=example('indicators','examples/indicators/SenseQ.enet','indicators');
assert.equal(lamps.preflight.indicators.accepted,4);assert.equal(lamps.preflight.indicators.groups.length,3);
assert.equal(lamps.preflight.indicators.groups.find(g=>g.from==='STATUS_A').result.outcome,'border');
assert.match(fs.readFileSync(path.join(dir,'indicators.md'),'utf8'),/R63\.1 − R63\.2/);
const off=example('power-off','examples/power-off/SenseQ.enet','power-off');
assert.equal(off.preflight.powerOffChecks[0].pairState,'positive');
assert.equal(off.triage.measured,null);
assert.match(fs.readFileSync(path.join(dir,'power-off.md'),'utf8'),/外部净电流/);
const z=example('external','examples/okapi.enet');assert.equal(z.triage.items[0].profile,'PAC1934');
const p=example('passive','examples/standby.cir','standby');
const r={scope:p.triage.scope,key:p.triage.queue[0],origin:'simulation',sameBoundary:true,oneChange:true,i0:320,i1:319};
p.session.book.records=[r];p.session.book.lab=true;
const obs=path.join(dir,'trial.json');fs.writeFileSync(obs,JSON.stringify(p));
const observed=example('followup','examples/standby.cir','standby',['--observations',obs]);
assert.equal(observed.triage.done.length,1);assert.equal(observed.triage.items.find(t=>t.key===observed.triage.queue[0]).probe.id,'R3');
const image=require('./pin-map.js');
for(const k of ['domain-host','domain-local','risk','nominal','power-off','indicators','rails','keys','twin','sync']){
 const m=image.validated(require('./examples/'+k+'/pin-map.json')),s=image.project(m);
 assert.equal(s.pins.length,k.startsWith('domain')?27:k==='power-off'?20:k==='keys'?17:k==='twin'?32:k==='sync'?42:['indicators','rails'].includes(k)?22:34);
 assert(s.pins.every(p=>p.x>=0&&p.x<=s.width&&p.y>=0&&p.y<=s.height));
 assert.throws(()=>image.validated({...m,png:'invalid'}));
}
const demo=path.join(dir,'demo.html');
call('senseq.cjs',['--demo',demo]);
assert.equal(digest(fs.readFileSync(demo)),digest(require('./senseq.cjs').render()));
console.log('PASS · '+scenarioCount+' CLI scenarios, no-overwrite checks, map validation and deterministic demo. Artifacts:',dir);
