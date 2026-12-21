'use strict';
// Rebuild the video examples with the CLI. No stored result is an input.
const path=require('node:path'),fs=require('node:fs'),assert=require('node:assert/strict'),cp=require('node:child_process'),{createHash}=require('node:crypto');
const L=require('./logic.js'),P=__dirname,native=process.argv[2]==='--native';
if(process.argv.length!==(native?3:2))throw Error('用法为 node reproduce-guide.cjs [--native]');
const read=f=>JSON.parse(fs.readFileSync(f,'utf8')),sha=f=>createHash('sha256').update(fs.readFileSync(f)).digest('hex');
const rel=f=>path.relative(P,f).split(path.sep).join('/');
const near=(a,b)=>assert(Number.isFinite(a)&&Math.abs(a-b)<1e-7*Math.max(1,Math.abs(b)),a+' vs '+b);
const root=path.join(P,'build');fs.mkdirSync(root,{recursive:true});
const dest=fs.mkdtempSync(path.join(root,'guide-'));
console.log('Reports in',rel(dest));
const refs=['sync/SQ03','power-off/SenseQ'];
const files=()=>[...refs.flatMap(k=>fs.readdirSync(path.join(P,'examples',k),{recursive:true,withFileTypes:true})
 .filter(f=>f.isFile()).map(f=>rel(path.join(f.parentPath,f.name)))),
 ...['sync/SQ03.enet','sync/SQ03-synthetic.csv','sync.json','power-off/SenseQ.enet','reserve.json','divider.json','timed.json','timed.cir','frequency-synthetic.csv','charge-synthetic.csv'].map(x=>'examples/'+x)].sort();
const sources=()=>Object.fromEntries(files().map(f=>[f,sha(path.join(P,f))]));
const start=sources(),cases=[];
function run(id,file,config,options=[],editor=false){
 const where=rel(path.join(dest,id));
 const args=['senseq.cjs',file,where+'.html','--config',config,'--markdown',...options];
 if(editor)args.push(native?'--locate':'--project-files');
 const p=cp.spawnSync(process.execPath,args,{cwd:P,encoding:'utf8',windowsHide:true,timeout:240000});
 assert.equal(p.status,0,p.error?.message||p.stderr||p.stdout);
 const report=read(path.join(P,where+'.json'));
 assert.equal(report.buildVersion,require('./package.json').version);
 if(editor&&native)assert(report.drc?.passed&&report.session.map?.pins?.length);
 if(editor&&!native)assert(report.session.project?.pages?.length&&!report.drc?.passed);
 const hash=Object.fromEntries(['json','md','html'].map(ext=>[ext,sha(path.join(P,where+'.'+ext))]));
 cases.push({id,command:['node',...args].join(' '),hash});
 console.log('PASS',id,report.coverage.components,'components',report.coverage.nets,'nets');
 return report;
}
function sync(id,csv,editor){
 const file=editor?'examples/sync/SQ03/SQ03.eprj3':'examples/sync/SQ03.enet';
 const d=run(id,file,'examples/sync.json',['--current',csv,'--logic','D0','JP1.2','low','--logic','D1','R6.1','high','--gates-csv','--use-current'],editor);
 const w=d.currentLog,b=L.totals(w.sync.stats);
 assert(w.synthetic&&d.triage.simulation);
 assert(w.sync.mapping[0].peers.includes('Q1.1')&&w.sync.mapping[1].peers.includes('Q1.3'));
 assert.equal(fs.readFileSync(path.join(dest,id+'-gates.csv'),'utf8').trim().split('\n').length,13);
 return {mean:w.report.mean,shared:b.shared.q/w.report.duration,outside:b.outside.q/w.report.duration,edge:b.edge.q/w.report.duration,
  window:w.sync.stats.outside,first:d.triage.items[0].title};
}
const file='examples/sync/SQ03-synthetic.csv',text=fs.readFileSync(path.join(P,file),'utf8');
const old=sync('gates',file,true);
near(old.mean,10+(107*3300+22*1100)/1214);near(old.outside,22*1100/1214);
near(old.window.from,.634095);near(old.window.to,.649341);
let changes=0;
// Counterfactual on the generated worksheet only. Leave signal levels,
// sample count, boundaries and all other currents untouched.
const after=text.replace('# SQ03, ideal contacts and a separate pulse load on DUT. Not instrument readings.',
 '# SQ03, ideal contacts only. Matched synthetic control. Not instrument readings.')
 .replace(/^(\d+(?:\.\d+)?,)1110(,10------\r?)$/gm,(_,a,b)=>{changes++;return a+'10'+b});
assert.equal(changes,132);assert(after.includes('# SenseQ: synthetic'));
const twin=path.join(dest,'contact-only-synthetic.csv');
fs.writeFileSync(twin,after,{flag:'wx'});
const control=sync('control',rel(twin),false);
near(control.outside,0);near(control.shared,old.shared);near(control.edge,old.edge);
near(old.mean-control.mean,old.outside);assert.notEqual(control.first,old.first);
const charge=run('equal-mean','examples/timed.cir','examples/timed.json',
 ['--current','examples/frequency-synthetic.csv','--compare-current','examples/charge-synthetic.csv','--use-current','--same-boundary','--single-change','--join-ms','2','--bursts-csv']);
assert(charge.currentLog.synthetic&&charge.triage.comparison.offset);
near(charge.currentLog.report.mean,110);assert(charge.session.book.after.synthetic);
near(charge.session.book.after.report.mean,110);
near(charge.triage.comparison.bursts.frequency,75);near(charge.triage.comparison.bursts.charge,-75);
near(charge.triage.comparison.bursts.net,0);
const trial=run('reserve','examples/power-off/SenseQ/SenseQ.eprj3','examples/reserve.json',['--try-budget','BT22'],true);
const b=trial.preflight.standbyPlans[0].joint,a=b.reserve;
assert.equal(a.state,'grid');assert.equal(b.count,1);assert.equal(a.count,0);
near(b.stressMarginUA-a.best.marginUA,.5);assert(b.stressMarginUA>0&&a.best.marginUA<0);
const changed=trial.revision.findings.find(t=>t.kind==='divider');
near(changed.loaded.afterMarginUA,a.best.marginUA);assert.equal(trial.revision.totals.wires,0);
const limits=[];
for(const seriesOhm of [850,851]){
 const cfg=read(path.join(P,'examples/divider.json'));
 cfg.dividerTrials[0].seriesOhm=seriesOhm;
 const conf=path.join(dest,'series-'+seriesOhm+'-settings.json');
 fs.writeFileSync(conf,JSON.stringify(cfg,null,2)+'\n',{flag:'wx'});
 const r=run('series-'+seriesOhm,'examples/power-off/SenseQ.enet',rel(conf));
 const t=r.preflight.standbyPlans[0].joint;
 limits.push({seriesOhm,groups:t.reserve.count,state:t.reserve.state});
}
assert.deepEqual(limits.map(t=>t.groups),[1,0]);
assert.deepEqual(sources(),start);
const summary={version:require('./package.json').version,mode:native?'native':'project-files',unchanged:true,
 evidence:'Self-designed schematics. Synthetic waveforms and conditional design calculations. No physical fault test.',sourceHashes:start,cases,
 current:{old,control,changes},equalMean:charge.triage.comparison,
 budget:{pureMarginUA:b.stressMarginUA,loadedMarginUA:a.best.marginUA,lowOhm:a.minOhm,highOhm:a.maxOhm,limitUA:a.inverse.maxLeakUA,limits}};
fs.writeFileSync(path.join(dest,'summary.json'),JSON.stringify(summary,null,2)+'\n',{flag:'wx'});
console.log('PASS',cases.length,'reports, source hashes unchanged, outside contribution',old.outside,'→',control.outside,'µA');
