'use strict';
const fs=require('node:fs'),assert=require('node:assert/strict'),os=require('node:os'),path=require('node:path'),cp=require('node:child_process');
const A=require('./assembly.js'),T=require('./assembly-report.js'),L=require('./assembly-check.cjs').samples();
const D=require('./assembly-delta.js'),Trace=require('./assembly-trace.js'),{make}=require('./assembly-bench.cjs');
const read=n=>fs.readFileSync(path.join(__dirname,'examples/assembly',n),'utf8');
const config=id=>structuredClone(L.cases.find(x=>x.id===id).config),z=config('twin'),x=config('background');
const [sq,b]=L.boards.map(t=>A.board(t.raw,require('./facts.json'),require('./catalog.json'),t.pcb));
const before=A.run(b,z),pair=before.choice.delta,post=A.run(b,x);
const options=JSON.parse(read('capture.json')),csv=read('background.csv'),tr=options.trace;
const closeto=(a,b,t=1e-6)=>assert(Math.abs(a-b)<=t,a+' != '+b);
const copy=(t,obj)=>({...structuredClone(t),...obj});
const sample=extra=>({...x,comparisons:[copy(x.comparisons[0],extra)]});
const rerun=extra=>A.run(b,sample(extra));
assert.equal(before.pool.length,3);assert.equal(pair.device,'JP1');
assert.equal(pair.worst,1);assert(pair.radiusBelowUA>108&&pair.radiusBelowUA<109);
assert.deepEqual(A.addComparison(b,z,pair,x.comparisons[0]),x);
assert.equal(post.status,'suspect');assert.deepEqual(post.sameParts,['R2','R3']);
const evidence=post.comparisons[0],audit=evidence.audit;
assert.deepEqual([audit.before,audit.after],[3,1]);closeto(evidence.value,292.1);
assert(evidence.matches[0].background.lo<640&&evidence.matches[0].background.hi>640.6);
assert.equal(audit.entries.find(s=>s.id==='unknown:R2').driftFloorUA,null);
const threshold=audit.entries.find(s=>s.id==='unknown:R3').driftFloorUA;
assert(threshold>218&&threshold<219);
const wide=rerun({driftUA:220});assert.equal(wide.pool.length,2);
assert.deepEqual(rerun({driftUA:threshold}).pool,post.pool);
assert.deepEqual(rerun({duringUA:721}).pool,['unknown:R3']);
assert.deepEqual(rerun({duringUA:1856}).pool,['unknown:R2']);
// Fixed offset invariance, both polarities, inconsistency, nonnegative background.
assert.deepEqual(rerun({beforeUA:50650,duringUA:50942.4,afterUA:50650.6}).pool,post.pool);
const rev={a:0,b:1,beforeUA:942.4,duringUA:650.2,afterUA:942.6,errorUA:1,driftUA:2};
const inverted=A.run(b,A.addComparison(b,z,{...pair,a:0,b:1},rev));
assert.deepEqual(inverted.pool,post.pool);assert(inverted.comparisons[0].value<0);
assert.equal(rerun({beforeUA:0,duringUA:292.1,afterUA:0,errorUA:.1}).status,'conflict');
assert.throws(()=>rerun({afterUA:664}),/恢复 A/);
assert.equal(rerun({duringUA:876}).status,'conflict');
assert.match(T.text(b,x,post,'SQ02'),/解释数 3 → 1/);
assert.match(T.text(b,sample({duringUA:876}),rerun({duringUA:876}),'SQ02'),/往返对照.*µA/);
for(const q of [{a:0},{b:1},{a:-1},{b:2},{a:'1'},{a:.1},{errorUA:-1},{driftUA:null},{driftUA:NaN},
 {afterUA:Infinity},{duringUA:-1},{beforeUA:null},{confirmed:true},{alien:1}])assert.throws(()=>rerun(q));
assert.throws(()=>A.run(b,{...x,comparisons:[...x.comparisons,rev]}),/一组/);
assert.throws(()=>A.run(b,{...x,comparisons:null}),/数组/);
assert.throws(()=>A.run(b,{...x,origin:'plan',conditions:x.conditions.map(({low})=>({low}))}),/推演/);
assert.throws(()=>A.run(b,{...x,conditions:[{low:['RET_SCL']},{low:['RET_SDA']}]}),/相差一个/);
assert.throws(()=>A.addComparison(b,z,{...pair,site:'other'},x.comparisons[0]),/重新选择/);
const entered={...z,origin:'entered',binding:before.binding,confirmed:true,passiveConfirmed:true};
assert.throws(()=>A.addComparison(b,entered,pair,x.comparisons[0]),/手录/);
const real=A.addComparison(b,entered,pair,{...x.comparisons[0],confirmed:true});
assert.deepEqual(A.run(b,real).pool,post.pool);
assert.notEqual(real.binding,entered.binding);
assert.throws(()=>A.run(b,{...real,binding:entered.binding}),/手录/);
const rec=T.record(b,real,A.run(b,real));assert.deepEqual(T.restore(b,rec).result.pool,post.pool);
assert.throws(()=>T.restore(sq,rec),/不符/);
// The unrelated 5%-tolerance branch could mask this delta if its value
// were reselected independently for every observation.
const big=make([{id:'R1',a:'VCC',b:'GND',r:330},{id:'R2',a:'VCC',b:'X',r:33000}]);
const cfg={...z,from:'VCC',scope:['R2'],tests:['open'],infer:false,resTolerancePct:5,sourceErrorMV:0,
 conditions:[{low:[]},{low:['X']}],comparisons:[{a:0,b:1,beforeUA:10400,duringUA:10500,afterUA:10400,errorUA:.5,driftUA:1}]};
const exact=A.run(big,cfg);
assert.equal(exact.status,'nominal');closeto(exact.comparisons[0].normal.physical.lo,100/1.05);
closeto(exact.comparisons[0].normal.physical.hi,100/.95);
const variable=A.run(big,{...cfg,sourceErrorMV:20});assert.equal(variable.status,'ambiguous');
const limits={sourceV:3,sourceErrorMV:0},one={lo:100,hi:100},two={lo:200,hi:200};
const test={a:0,b:1,group:0,site:'X',increase:true,beforeUA:104,duringUA:201,afterUA:106,errorUA:1,driftUA:3,radius:5};
const row={loads:[one,two],blocks:[[one],[two]]};
assert(D.fit(test,row,limits).ok);assert(!D.fit({...test,driftUA:2.99},row,limits).ok);
assert(!D.fit({...test,beforeUA:99.5,duringUA:198.9,afterUA:100},row,limits).ok);
// Meter parsing, unaligned endpoints, unit conversion, digital direction.
const trace=(s,opts=tr,origin='scenario')=>Trace.extract(s,opts,origin,'RET_SCL');
const sampleTrace=trace(csv),withTrace=A.addTrace(b,z,csv,options),logged=A.run(b,withTrace);
assert.deepEqual(logged.pool,post.pool);
assert.equal(sampleTrace.capture.synthetic,true);
assert.deepEqual(sampleTrace.capture.windows.map(w=>w.last-w.first+1),[8,8,8]);
for(const k of ['beforeUA','duringUA','afterUA'])closeto(sampleTrace[k],x.comparisons[0][k]);
const header='time_ms,current_uA,D0';
const irregular=csv.replace(header,'Time (s),Current (mA),D0-D7').replace(/^(\d+),([\d.]+),([01])$/gm,
 (_,t,u,d)=>[+t/1e3,+u/1e3,'00'+(d==='1'?0:1)+'00000'].join(','));
const packed=trace(irregular,{...tr,channel:'D2',bLevel:0});
closeto(packed.duringUA,sampleTrace.duringUA);
const partial=trace(csv.replace('15,942.2,1','15.15,942.2,1'),{...tr,trimMS:2.5});
closeto(partial.duringUA,942.4+.15*.4/7);
assert.throws(()=>trace(csv,tr,'entered'),/合成/);
assert.throws(()=>trace(csv.replace('# SenseQ: synthetic','')+'\n# SenseQ: synthetic',tr,'entered'),/合成/);
assert.throws(()=>trace(csv,{...tr,channel:'D1'}),/缺少/);
assert.throws(()=>trace(csv,{...tr,bLevel:0}),/首段/);
for(const [a,d,msg] of [
 ['7,649.8,0\n','',/间隔超限/],['7,649.8,0','7,649.8,1',/额外切换/],
 ['7,649.8,0','7,650.7,0',/峰峰值/],['7,649.8,0','7,649.8,X',/未知/],
 ['7,649.8,0','7,-3.2,0',/负电流/],[header,'time,current,D0',/单位/],
 ['7,649.8,0','6,649.8,0',/严格递增/]
])assert.throws(()=>trace(csv.replace(a,d)),msg);
for(const change of [{trimMS:6},{trimMS:5},{maxGapMS:.9},{maxGapMS:0},{maxSpanUA:.1},{maxSpanUA:-1},{channel:'D8'},{bLevel:null}])
 assert.throws(()=>trace(csv,{...tr,...change}));
for(const action of [
 q=>q.afterUA+=1,q=>q.capture.synthetic=false,q=>q.capture.windows[1].toMS+=1,q=>q.capture.site='RET_SDA',
 q=>q.capture.options.trimMS=3,q=>q.capture.windows[2].first=0,q=>q.capture.options.maxGapMS=2,q=>q.capture.stamp='wrong'
]){
 const frame=structuredClone(withTrace);action(frame.comparisons[0]);assert.throws(()=>A.run(b,frame));
}
assert.throws(()=>A.addTrace(b,entered,csv,{...options,confirmed:true}),/合成/);
const unmarked=csv.replace('# SenseQ: synthetic',''); // constructs an input without a declaration; still a simulation
const manual=A.addTrace(b,entered,unmarked,{...options,confirmed:true});
assert.deepEqual(A.run(b,manual).pool,post.pool);
const report=T.text(b,withTrace,logged,'test');assert.match(report,/合成波形/);
assert.match(report,/均值 942\.4 µA/);assert(!report.includes(header));
// Both traces have identical current. Only D1 differs. It changes during
// the discarded transition, so an average-current or plateau check misses it.
const quiet=read('guard-quiet.csv'),busy=read('guard-change.csv'),spec=JSON.parse(read('guard.json'));
const stripped=s=>s.trim().split('\n').map(t=>t.split(',').slice(0,3).join(','));
assert.deepEqual(stripped(quiet),stripped(busy));
const checked=A.addTrace(b,z,quiet,spec),measured=A.run(b,checked);
const guard=measured.comparisons[0].capture.guardPins[0];
assert.deepEqual([guard.channel,guard.pin,guard.net,guard.level,guard.pad.x,guard.pad.y],['D1','U1.5','SDA',1,630,610]);
assert.deepEqual(measured.pool,post.pool);
assert.throws(()=>A.addTrace(b,z,busy,spec),/D1.*U1\.5.*SDA.*12 ms/);
assert.throws(()=>A.addTrace(b,z,csv,spec),/缺少静默通道/);
assert.throws(()=>A.addTrace(b,z,quiet.replace('12,1260.0,1,1','12,1260.0,1,X'),spec),/应始终为 1/);
assert.throws(()=>A.addTrace(b,z,quiet.replace('12,1260.0,1,1','12,1260.0,1,0'),spec),/12 ms/);
for(const pin of ['U1.8','U1.7','U1.1','U1.404','JP1.1','']){
 const opts=structuredClone(spec);opts.trace.guards[0].pin=pin;
 assert.throws(()=>A.addTrace(b,z,quiet,opts));
}
for(const field of [{channel:'D0'},{channel:'D1'}, {channel:'D2',pin:'TP4.1'},{channel:'D8'},{level:2}]){
 const opt=structuredClone(spec);opt.trace.guards.push({...opt.trace.guards[0],...field});
 assert.throws(()=>A.addTrace(b,z,quiet,opt));
}
const warning=A.run(b,A.addTrace(b,z,busy,options));
assert.deepEqual(warning.comparisons[0].capture.otherChanges,['D1']);
assert.match(T.verdict(warning),/先核对 D1/);assert.deepEqual(T.restoreList(warning),[]);
assert.equal(T.action(warning).kind,'unverified');
assert(warning.notes.some(x=>x.includes('未核实的数字通道')));
const tampered=structuredClone(checked);tampered.comparisons[0].capture.guardPins[0].net='SCL';
assert.throws(()=>A.run(b,tampered),/焊盘/);
// Files passed to the CLI. Reuse a clean project folder and never overwrite.
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'senseq-return-'));
try{
 const flags=['--config','examples/assembly/twin.json','--aba-csv','examples/assembly/background.csv','--aba-options','examples/assembly/capture.json'];
 const run=(name,argv,fail=false,project=false)=>{
  const dest=path.join(tmp,name+'.html');
  const cmd=cp.spawnSync(process.execPath,['senseq.cjs','--assembly',project?'examples/twin/SQ02/SQ02.eprj3':'examples/twin/SQ02.enet',
    dest,...argv],{cwd:__dirname,encoding:'utf8',windowsHide:true,timeout:60000});
  if(fail){assert.notEqual(cmd.status,0);return cmd.stderr}
  assert.equal(cmd.status,0,cmd.stderr);
  const result=JSON.parse(fs.readFileSync(dest.replace(/[.]html$/,'.json'),'utf8'));
  assert.deepEqual(result.result.pool,post.pool);
  const text=fs.readFileSync(dest.replace(/[.]html$/,'.txt'),'utf8');
  assert.match(text,/合成波形/);assert.match(text,/292\.1 µA/);
  assert(!JSON.stringify(result.config).includes('D0 marks condition B'));assert(!text.includes('D0 marks condition B'));
  return result;
 };
 const a=run('direct',flags);
 assert.deepEqual(run('project',[...flags,'--project-files'],false,true).result.comparisons,a.result.comparisons);
 assert.match(run('direct',flags,true),/覆盖/);
 const second=run('replay',['--config',path.join(tmp,'direct.json')]);assert.deepEqual(second.result,a.result);
 for(const remove of [0,2,4])assert.match(run('bad',flags.filter((_,i)=>i<remove||i>remove+1),true),/同时提供/);
 assert(!fs.existsSync(path.join(tmp,'bad.html')));
}finally{
 const local=path.resolve(tmp);
 if(path.dirname(local)===path.resolve(os.tmpdir())&&path.basename(local).startsWith('senseq-return-')){
  for(const name of fs.readdirSync(local))if(/^(?:replay|direct|bad|project)\.(?:html|json|txt)$/.test(name))fs.unlinkSync(path.join(local,name));
  fs.rmdirSync(local);
 }
}
console.log('PASS A/B/A · variable background, offset and source drift, correlated tolerance, inverse, missing and noisy windows, synthetic flags, hand confirmation, CLI, restore and no overwrite');
