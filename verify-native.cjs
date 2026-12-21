'use strict';
// Run on a machine with a matching editor, never as a web or model request.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),child=require('node:child_process'),assert=require('node:assert/strict');
const hash=v=>crypto.createHash('sha256').update(v).digest('hex');
const root=__dirname,tmp=fs.mkdtempSync(path.join((fs.mkdirSync(path.join(root,'build'),{recursive:true}),path.join(root,'build')),'native-'));
const fileHash=file=>hash(fs.readFileSync(file));
const tree=dir=>Object.fromEntries(fs.readdirSync(dir,{recursive:true,withFileTypes:true}).filter(x=>x.isFile()).map(q=>path.join(q.parentPath,q.name)).sort().map(p=>[path.relative(dir,p).replaceAll('\\','/'),fileHash(p)]));
function endpoints(raw){
 return Object.fromEntries(Object.values(raw.components).flatMap(q=>Object.entries(q.pinInfoMap).map(([k,v])=>[q.props.Designator+'.'+String(v.number||k),v.net])));
}
const reports=[],pairs=[];
console.log('run',path.basename(tmp));
for(const name of ['keys','twin','domain-host','domain-local','risk','nominal','power-off','indicators','rails','sync']){
 const id=name==='twin'?'SQ02':name==='sync'?'SQ03':'SenseQ',folder=path.join(root,'examples',name,id),first=tree(folder);
 const prefix=path.join(tmp,name),domain=name.startsWith('domain');
 const command=['senseq.cjs','examples/'+name+'/'+id+'/'+id+'.eprj3',path.relative(root,prefix).replaceAll('\\','/')+'.html',...(name==='rails'?[]:['--config','examples/'+(domain?'domain':['power-off','indicators','keys','twin','sync'].includes(name)?name:'conditions')+'.json']),'--locate','--markdown'];
 if(name==='sync')command.push('--current','examples/sync/SQ03-synthetic.csv','--logic','D0','JP1.2','low','--logic','D1','R6.1','high','--gates-csv','--use-current');
 const run=child.spawnSync(process.execPath,command,{cwd:root,encoding:'utf8',windowsHide:true,timeout:230000});
 assert.deepEqual(tree(folder),first,'原目录有变化');
 assert.equal(run.status,0,run.stderr||run.error?.message);
 const d=JSON.parse(fs.readFileSync(prefix+'.json','utf8')),map=d.session.map;
 assert(map?.pins?.length,d.importNotes?.join(',')||'缺少图页引脚');
 const actual=endpoints(d.session.raw),expected=endpoints(JSON.parse(fs.readFileSync(path.join(root,'examples',name,id+'.enet'),'utf8')));
 assert.deepEqual(actual,expected);
 const local=require('./project-reader.cjs').readProject(path.join(folder,id+'.eprj3'));
 const fields=raw=>require('./engine.js').itemList(raw).map(t=>({...t,pins:t.pins.sort((a,b)=>a.no.localeCompare(b.no))})).sort((a,b)=>a.id.localeCompare(b.id));
 assert.deepEqual(fields(local.raw),fields(d.session.raw));
 assert.deepEqual(endpoints(local.raw),actual);
 const coords=Object.fromEntries(local.project.pages[0].parts.flatMap(t=>t.pins.map(p=>[t.ref+'.'+p.no,[p.x,p.y]])));
 assert.deepEqual(coords,Object.fromEntries(map.pins.map(p=>[p.id+'.'+p.no,[p.x,p.y]])));
 const offline=require('./analysis.js').run(local.raw,d.settings,require('./senseq.cjs').data());
 const plan=require('./triage.js').run(offline,d.settings,{...d.session.book,log:d.session.log});
 assert.deepEqual(plan.queue.map(t=>t.key),d.triage.queue);
 assert.deepEqual(tree(folder),first);
 const marks=map.pins.map(t=>t.id+'.'+t.no);
 assert.deepEqual(marks.sort(),Object.keys(expected).sort());
 const png=Buffer.from(map.png,'base64');
 assert(png.toString('ascii',1,4)==='PNG');
 const width=png.readUInt32BE(16),height=png.readUInt32BE(20);
 const r=map.region;assert(Math.abs(width*(r.maxY-r.minY)/(r.maxX-r.minX)-height)<2);
 assert(map.pins.every(t=>t.x>r.minX&&t.x<r.maxX&&t.y>r.minY&&t.y<r.maxY));
 if(domain){
  assert(d.drc.passed&&!d.drc.issues.length);
  pairs.push(actual);assert.equal(d.power.pads.length,name==='domain-host'?2:0);
  assert.equal(d.triage.items[0].kind,name==='domain-host'?'pad':'setup');
 }
 if(name==='risk')assert.equal(d.triage.items[0].kind,'limit');
 if(name==='keys'||name==='twin'){
  const t=d.preflight.isolation,p=t.choice.next;
  assert.deepEqual(t,offline.preflight.isolation);
  assert.equal(t.count,name==='keys'?8:16);assert.equal(t.remaining.length,name==='keys'?8:2);
  assert.equal(p.red,name==='keys'?'TP80.1':'TP3.1');assert.equal(t.choice.depth,1);
  assert(t.network.points.every(q=>marks.includes(q.red)&&marks.includes(q.black)));
  assert.equal(d.triage.measured,null);
 }
 assert(d.drc.passed&&!d.drc.issues.length);
 if(name==='rails'){
  assert.equal(marks.length,22);const [g]=d.preflight.railNames;
  assert.equal(g.groups,2);assert.deepEqual(g.links,[]);assert.deepEqual(g.common.map(x=>x.via),[['R70']]);
  const sorted=g=>g.members.map(t=>t.pins.map(x=>x.pin).sort());
  assert.deepEqual(sorted(offline.preflight.railNames[0]),sorted(g));
  assert.equal(d.preflight.indicators.accepted,2);assert.equal(d.triage.measured,null);
 }
 if(name==='indicators'){
  assert.equal(marks.length,22);const data=d.preflight.indicators;
  assert.deepEqual(offline.preflight.indicators,data);
  assert.equal(data.accepted,4);assert.equal(data.groups.length,3);
  const drive=data.groups.find(g=>g.from==='STATUS_A');
  assert.equal(drive.result.outcome,'border');assert.equal(drive.branches.length,2);
  for(const g of data.groups)for(const e of g.branches)assert([e.plus,e.minus,e.anode,e.cathode].every(k=>marks.includes(k)));
 }
 if(name==='power-off'){
  const [q]=d.preflight.powerOffPaths,[t]=d.preflight.powerOffChecks;
  assert.equal(marks.length,20);assert.equal(q.pin,'U55.11');assert.deepEqual(q.other,['J28.1']);
  assert.deepEqual(q.targets[0].parts,['BT22','S30','U45','U55']);
  assert.equal(t.first.limit,'over');assert.equal(t.after.limit,'within');assert.equal(t.pairState,'positive');
  assert.equal(d.triage.measured,null);assert.equal(t.origin,'scenario');
  assert(t.points.every(p=>marks.includes(p.red)&&marks.includes(p.black)));
 }
 fs.writeFileSync(prefix+'.map.json',JSON.stringify(map)+'\n',{flag:'wx'});
 const report={case:name,command:['node',...command.map(t=>t.endsWith('.html')?'out/'+name+'.html':t)].join(' '),sourceSHA256:first,unchanged:true,version:d.drc.cli.version,mode:d.drc.cli.mode,pass:d.drc.passed,drcItems:d.drc.issues.length,pins:marks.length,
  page:map.pageName,width,height,alignedByPin:true,first:d.triage.items.find(t=>t.key===d.triage.queue[0]).title,focus:d.triage.items.find(t=>t.key===d.triage.queue[0]).points,rawMapSHA256:fileHash(prefix+'.map.json')};
 if(name==='sync'){
  const logic=require('./logic.js'),W=require('./current.js'),expectedLog=d.currentLog;
  const project=require('./senseq.cjs').data(),demo=project.examples.find(q=>q.id===name);
  for(const raw of [local.raw,demo.raw,d.session.raw]){
    const c=require('./analysis.js').run(raw,d.settings,project).analysis.circuit;
    const log=W.fromText('SQ03-synthetic.csv',demo.syncDemo.csv);
    assert.deepEqual(logic.attach(log,c,demo.syncDemo.rules),expectedLog.sync);
  }
  const t=logic.describe(expectedLog);
  assert.equal(report.pins,42);assert(report.focus.every(p=>marks.includes(p)));assert.equal(t.title,report.first);
  assert.equal(d.triage.simulation,true);assert(expectedLog.synthetic);
  assert(Math.abs(t.t-1100*22/1214)<1e-7);
  report.synchronized={input:'examples/sync/SQ03-synthetic.csv',origin:'synthetic',rawNetFolderMatch:true,
   channels:expectedLog.sync.mapping,stats:expectedLog.sync.stats,outsideUA:t.t};
 }
 report.folderRead={pages:local.project.pages.length,componentProfilesMatch:true,pinCoordinatesMatch:true,netsMatch:true,queueKeysMatch:true};
 if(d.preflight.isolation){
  const t=d.preflight.isolation,p=t.choice.next;
  report.isolation={origin:t.origin,binding:t.binding,count:t.count,remaining:t.remaining.length,
   pins:[p.red,p.black],worst:p.worst,folderAnalysisMatch:true,allMeasurementPinsLocated:true};
 }
 if(name==='power-off'){
  const engine=require('./analysis.js'),app=require('./senseq.cjs').data(),config=require('./examples/reserve.json');
  const exported=JSON.parse(fs.readFileSync(path.join(root,'examples',name,id+'.enet'),'utf8'));
  const analyse=raw=>engine.run(raw,config,app).preflight.standbyPlans[0].joint;
  const j=analyse(d.session.raw),a=j.reserve;
  assert.deepEqual(j,analyse(exported));assert.deepEqual(j,analyse(local.raw));
  assert.equal(j.pin,'U55.11');assert(marks.includes(j.pin));
  assert.equal(j.count,1);assert.equal(a.state,'grid');assert.equal(a.count,0);
  assert.deepEqual(j.values,[30000,30000]);assert(a.candidates[0].marginUA<0&&j.stressMarginUA>0);
  assert(j.ids.every(t=>marks.includes(t+'.1')&&marks.includes(t+'.2')));
  const withSeries=(raw,ohm)=>{
   const cfg=structuredClone(config);cfg.dividerTrials[0].seriesOhm=ohm;
   return engine.run(raw,cfg,app).preflight.standbyPlans[0].joint.count;
  };
  for(const raw of [d.session.raw,exported,local.raw])assert.deepEqual([withSeries(raw,850),withSeries(raw,851)],[1,0]);
  assert(Math.abs(j.extension.maxOhm-850)<1e-6);
  report.reserve={seriesBoundOhm:j.extension.maxOhm,checkOhm:[850,851],counts:[1,0],input:'examples/reserve.json',designOnly:true,pin:j.pin,parts:j.ids,values:j.values,
   state:a.state,unloadedMarginUA:j.stressMarginUA,continuousMarginUA:a.candidates[0].marginUA,
   minOhm:a.minOhm,maxOhm:a.maxOhm,maxLeakUA:a.inverse.maxLeakUA,rawNetFolderMatch:true};
 }
 if(['twin','power-off','domain-host'].includes(name)){
  const boundary={twin:['DUT','GND',3.3],'power-off':['CELL_IN','GND',3.7],'domain-host':['VHOST','GND',3.3]}[name];
  const [from,ref,sourceV]=boundary,config={isolation:{origin:'plan',model:'single',from,ref,sourceV,
   sourceErrorMV:5,resTolerancePct:1,meterMOhm:10,meterTolerancePct:1,meterErrorMV:2}};
  const engine=require('./analysis.js'),app=require('./senseq.cjs').data();
  const bySource=raw=>engine.run(raw,config,app).preflight.isolation;
  const byEditor=bySource(d.session.raw),byFolder=bySource(local.raw);
  assert.deepEqual(byEditor,byFolder);
  const input=JSON.parse(fs.readFileSync(path.join(root,'examples',name,id+'.enet'),'utf8'));
  assert.deepEqual(byEditor,bySource(input));
  assert(byEditor.detection.every(t=>marks.includes(t.red)&&marks.includes(t.black)));
  assert.equal(byEditor.detection.length,name==='twin'?4:name==='power-off'?1:2);
  report.loadPlan={origin:'plan',boundary,binding:byEditor.binding,rawNetFolderMatch:true,allPinsOnPage:true,
    paired:byEditor.pairPlan.map(({site,key,red,black,unpaired,below})=>({site,key,red,black,singleBelowOhm:unpaired,pairedBelowOhm:below})),
    points:byEditor.detection.map(({site,key,red,black,below})=>({site,key,red,black,belowOhm:below}))};
  for(const p of report.loadPlan.paired)assert(marks.includes(p.red)&&marks.includes(p.black));
  if(name==='power-off'){
   const exercise=require('./examples/paired.json'),recalc=raw=>engine.run(raw,exercise,app).preflight.isolation;
   const t=recalc(d.session.raw);
   assert.deepEqual(t,recalc(input));assert.deepEqual(t,recalc(local.raw));
   assert.equal(t.calibrated.without,2);assert.equal(t.calibrated.with,1);
   report.highImpedanceComparison={origin:t.origin,conditions:'examples/paired.json',rawNetFolderMatch:true,
    comparison:t.calibrated,remaining:t.remaining.map(x=>x.label)};
  }
 }
 reports.push(report);
 console.log(name,run.stdout.trim().split('\n').filter(t=>t.includes('原生检查')||t.includes('原理图定位')),report.first);
}
const diff=Object.keys(pairs[0]).filter(k=>pairs[0][k]!==pairs[1][k]).sort();
assert.deepEqual(diff,['R3.1','R4.1']);
const tests=[];
for(const [a,b,n] of [['domain-host','domain-local',2],['risk','nominal',4]]){
 const load=name=>JSON.parse(fs.readFileSync(path.join(tmp,name+'.json'),'utf8'));
 const x=load(a),y=load(b);
 const result=require('./revision.js').compare(x.session.raw,y.session.raw,x.settings,require('./senseq.cjs').data());
 assert.equal(result.counts.reduced,n);assert.equal(result.counts.raised,0);
 for(const t of result.changes){
  for(const r of [x,y])assert(r.session.map.pins.some(p=>p.id===t.part||p.id+'.'+p.no===t.part));
 }
 tests.push({a,b,changes:result.changes,findings:result.findings,counts:result.counts});
}
const out={tool:'SenseQ '+require('./package.json').version,generated:new Date().toISOString(),test:'native schematic reading & endpoint comparison, no physical measurements',reports,diff,tests};
fs.writeFileSync(path.join(tmp,'native-'+require('./package.json').version+'.json'),JSON.stringify(out,null,2)+'\n',{flag:'wx'});
console.log('PASS',diff,'full original directories unchanged. Evidence in',tmp);
