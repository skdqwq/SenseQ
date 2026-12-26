'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),cp=require('node:child_process');
const S=require('./analysis'),P=require('./triage'),B=require('./bench'),C=require('./cold-check'),V=require('./scope-voltage');
const A=require('./assembly'),D=require('./senseq.cjs').data(),L=require('./labbook'),samples=require('./assembly-check.cjs').samples().boards;
const load=(i=2)=>structuredClone(samples[i].raw),cfg={...require('./examples/sync.json'),measuredUA:320.79077429983556};
const setup=(raw,env=cfg,extra={})=>P.run(S.run(raw,env,D),env,extra);
const close=(x,y,k=1e-7)=>assert(Math.abs(x-y)<k,x+' != '+y);
const component=(r,id)=>Object.values(r.components).find(q=>q.props.Designator===id);
const subset=raw=>setup(raw).items.filter(t=>t.kind==='path');
const csv=fs.readFileSync(path.join(__dirname,'examples/sync/dual-synthetic.csv'),'utf8');
const board=i=>A.board(load(i),D.facts,D.catalog,samples[i].pcb);
const ohm=(id,ohms)=>({kind:'ohm',id,ohms,errPct:.5,errOhm:2,tol:1,isolated:true});
const volt=(id,mv)=>({kind:'voltage',id,mv,sourceV:3.3,meterMOhm:10,meterTolerancePct:1,sourceErrorMV:5,meterErrorMV:2,tol:1,confirmed:true});
let count=0;
const test=(s,fn)=>{fn();console.log('ok',++count,s)};
test('同一电流读数，先明确接表处，不能凭名称把输入与下游合并',()=>{
 for(let i=0;i<3;i++){
   const env={budgetUA:20,measuredUA:12},raw=load(i),r=S.run(raw,env,D);
   const p=P.run(r,env),m=p.station.links[0];
   assert.equal(p.queue[0].kind,'boundary');assert.equal(p.meter,'');assert(p.within&&!p.settled);
   assert.deepEqual([m.from,m.to,m.input,m.output,m.point,m.ref],['VIN','DUT','J2.1','J2.2','TP1.1','TP2.1']);
   if(i===2)assert.deepEqual(m.upstream,['U1.8']);
   const e=B.atMeter(r.analysis.circuit,env,'J2.2',3.27);
   assert.deepEqual(e.sleep,{DUT:3.27});assert(!env.meterNet);
   assert.throws(()=>B.atMeter(r.analysis.circuit,env,'J1.1',3.3));
   assert.throws(()=>B.atMeter(r.analysis.circuit,env,'J2.2',0));
 }
});
test('无方向、未装、旁路和不同域的测流口不作确定接线',()=>{
 for(const patch of [q=>q.props.DNP='DNP',q=>q.pinInfoMap['2'].name='Y',q=>q.pinInfoMap['2'].net='VIN']){
   const raw=load();patch(component(raw,'J2'));
   assert.equal(setup(raw,{}).station.links.length,0);
 }
 const a=load();component(a,'R1').pinInfoMap['2'].net='VIN';
 const z=S.run(a,{},D);assert.deepEqual(B.links(z.analysis.circuit)[0].parallel,['R1']);
 assert.throws(()=>B.atMeter(z.analysis.circuit,{},'J2.2',3.3),/旁路/);
 assert(!setup(load(),{...cfg,meterNet:'VIN'}).items.some(t=>t.kind==='path'));
 assert.throws(()=>setup(load(),{...cfg,instrument:'other'}),/仪器/);
});
test('只给均值，优先查可解释量级的开关负载，保留常接电阻',()=>{
 const p=setup(load()),t=p.queue[0],m=t.model;
 assert.equal(t.kind,'path');assert.equal(m.type,'high');assert.equal(m.ohms,1000);
 assert.deepEqual(t.path,['DUT','Q1','R6','GND']);assert.deepEqual(t.points,['R6.1','TP2.1','JP1.2']);
 close(m.fullUA,3300);close(m.neededV,.30079077429983556);close(p.queue[1].estimateUA,10);
 assert.equal(t.estimateUA,undefined);assert(!p.latest);
 for(const [id,word] of [['dmm','直流电压档'],['scope','示波器'],['logic','逻辑通道'],['power','电流 CSV']]){
   const k=setup(load(),{...cfg,instrument:id});assert(k.queue[0].test.includes(word));assert.equal(k.scope,p.scope);
 }
 const e=load();component(e,'R6').props.Value='1M';
 const v=setup(e);assert.equal(v.queue[0].kind,'branch');assert.match(v.queue[1].why,/不足/);
});
test('互换网络名与位号、管脚顺序、源电压和阻值后重建回路',()=>{
 for(let i=1;i<=24;i++){
   const raw=load(),hi='PWR_'+i,n='N'+i,k='CTL'+i,ohms=350+i*80;
   const e={sleep:{[hi]:2.8+i/100},meterNet:hi,budgetUA:15,measuredUA:150,resTol:2};
   for(const u of Object.values(raw.components))for(const p of Object.values(u.pinInfoMap))p.net=({DUT:hi,GATE:k,LOAD:n})[p.net]||p.net;
   const fet=component(raw,'Q1'),r=component(raw,'R6');
   fet.props.Designator='Q'+(700+i);r.props.Designator='R'+(100+i);r.props.Value=String(ohms);
   const map=fet.pinInfoMap;
   [map[1].name,map[2].name]=[map[2].name,map[1].name];
   [map[1].net,map[2].net]=[map[2].net,map[1].net];
   const m=setup(raw,e).queue[0].model;
   assert.equal(m.id,'R'+(100+i));assert.equal(m.device,fet.props.Designator);
   assert.equal(m.gateNet,k);assert.equal(m.rail,hi);close(m.fullUA,e.sleep[hi]*1e6/ohms);
 }
});
test('关断、引脚不明、未装电阻、低侧接法和并联负载',()=>{
 for(const patch of [r=>component(r,'Q1').props.DNP='DNP',r=>component(r,'R6').props.DNP='DNP',
   r=>component(r,'Q1').pinInfoMap[1].name='1',r=>component(r,'Q1').pinInfoMap[2].net='VIN',r=>component(r,'R6').pinInfoMap[2].net='VIN']){
   const r=load();patch(r);assert.equal(subset(r).length,0);
 }
 assert(!setup(load(),{...cfg,sleep:{DUT:0}}).items.some(t=>t.kind==='path'));
 const lo=load();component(lo,'Q1').pinInfoMap[2].net='GND';component(lo,'R6').pinInfoMap[2].net='DUT';
 const other=subset(lo)[0];assert.equal(other.model.type,'low');assert(!other.model.grounded);assert(!other.test.includes('地夹'));
 const x=load();component(x,'R1').pinInfoMap[1].net='LOAD';assert(subset(x).every(t=>t.model.parallel));
});
test('跳帽只是可能回路。总线两支路等值，未把其中一条判成故障',()=>{
 const a=subset(load(0)),b=subset(load(1));assert.equal(a.length,3);assert.equal(b.length,2);
 assert.equal(a[0].model.control,'RET_A');assert.match(a[0].expected,/1\.1289/);
 assert.deepEqual(b.map(t=>t.model.sense),['TP3.1','TP4.1']);
 close(b[0].model.fullUA,b[1].model.fullUA);assert.match(b[0].expected,/U1/);
 const raw=load(1);component(raw,'JP1').props.DNP='DNP';assert.equal(subset(raw).length,1);
 component(raw,'R3').props.DNP='DNP';assert(subset(raw).some(t=>t.model.type==='pullup'));
});
test('供电警报、冲突及既有采样质量警报不被改序覆盖',()=>{
 const raw=load();const r=S.run(raw,cfg,D);
 r.analysis.gates.push({id:'example',status:'danger',net:'DUT',ref:'GND',nominal:3.3,abs:2.8,path:[]});
 assert.deepEqual(P.run(r,cfg).queue.map(t=>t.kind),['limit']);
 const w=require('./current.js').fromText('short.csv','time_s,current_uA\n0,10\n1,11\n2,11\n');
 assert.equal(setup(raw,cfg,{log:w}).queue[0].kind,'quality');
});

test('共享时基的电压按真实时间积分，调换列、单位、探头仍等价',()=>{
 const a=V.parse(csv);assert.equal(a.n,1001);close(a.meanV,.318);close(a.cyclicV,.318);
 close(a.seconds,1.6);assert.equal(a.cycles,4);assert.equal(a.edges,10);assert(a.synthetic);
 assert.equal(a.levels[1].meanV,0);close(a.levels[0].meanV,3.18);
 const reverse=csv.trim().split('\n').slice(2).map(line=>{
   const [t,x,y]=line.split(',').map(Number);return [x*1000,(t-10)*1000,y/1000].join(';');
 });
 const b=V.parse('CH2;Time;CH1\nmV;µs;V\n'+reverse.join('\n'),'CH2','trace.csv');
 assert(b.synthetic);close(b.meanV,a.meanV);close(b.seconds,1.6);
 assert(!V.describe(b,.02,{voltage:3.3}).alerts.length);
 const c=V.parse('Time[s],CH1[V],CH2[V]\n-2,0,0\n-1,0,2\n2,1,2');
 close(c.meanV,1.75);assert.equal(c.cycles,0);assert(V.describe(c,.02,{voltage:3.3}).alerts.length);
});
test('不猜单位、缺值、断帧、削顶标记或采样顺序，拒绝伪造的波形摘要',()=>{
 for(const x of ['TIME,CH1,CH2\n0,0,0\n1,0,1\n2,1,1',csv.replace('Time(ms)','Index'),csv.replace('CH1(V)','CH1(A)'),
  csv.replace('\n2,','\n0,'),csv.replace('0,3.26','0,***'),csv.replace('\n2,3.26,0','\n2,,0'),csv.replace('CH1(V)','CH2(V)')])assert.throws(()=>V.parse(x));
 for(const patch of [{duration:0},{step:-1},{levels:[]},{n:Infinity},{preview:[[1,4.4,5,1,3]]},{cyclicV:-10}]){
   assert.throws(()=>V.check({...V.parse(csv),...patch}));
 }
 const trimmed=csv.split('\n').slice(0,656).join('\n');
 assert(V.describe(V.parse(trimmed),.001,{voltage:3.3}).alerts.length);
 const sparse=csv.split('\n').filter((x,i)=>i<2||i%8===0).join('\n');
 assert(V.describe(V.parse(sparse),.02,{voltage:3.3}).alerts.some(s=>s.includes('短平台')));
});
test('同一读数若不代表稳态、不在同一工况或公差未知，不缩小差额',()=>{
 const p=setup(load()),t=p.queue[0],make=(u0,data={})=>P.makeRecord(p,t,{u0,i0:p.measured,sameBoundary:true,pathSample:{method:'dmm',representative:true},...data});
 const run=(r,env=cfg)=>setup(load(),env,{records:[r]});
 assert.throws(()=>make(0,{u0:undefined}));assert.throws(()=>make(-.04,{dv:-1}));
 const x=run(make(.02));assert(x.history[0].assessment.detail.insufficient);assert.equal(x.queue[0].kind,'branch');
 assert.equal(x.latest,null);close(x.gap,300.79077429983556);
 const same=run(make(.318));assert.match(same.history[0].assessment.message,/可能覆盖/);assert(!same.settled);
 assert.equal(run(make(.43)).queue[0].state,'warning');
 assert.equal(run(make(.02,{sameBoundary:false})).history[0].assessment.detail.insufficient,false);
 assert.equal(run(make(.02),{...cfg,measuredUA:120}).history[0].assessment.detail.matching,false);
 assert.equal(run(make(.02),{...cfg,sleep:{DUT:3.28}}).history[0].current,false);
 assert.equal(run(make(.02,{pathSample:{method:'dmm',representative:false}})).history[0].assessment.state,'uncertain');
 assert.equal(run(make(.02),{...cfg,instrument:'logic'}).history[0].current,true);
 const env={...cfg,resTol:undefined},q=setup(load(),env);
 const v=P.makeRecord(q,q.queue[0],{u0:.02,i0:q.measured,sameBoundary:true,pathSample:{method:'dmm',representative:true}});
 assert.match(run(v,env).history[0].assessment.message,/公差/);
 assert.equal(run(v,env).history[0].assessment.detail.insufficient,false);
});
test('演练波形不可作为实测，恢复后保留测点和包络，但不产生整板改善值',()=>{
 const p=setup(load()),t=p.queue[0],capture=V.parse(csv),pathSample={method:'scope',representative:true,capture};
 assert.throws(()=>P.makeRecord(p,t,{u0:capture.meanV,pathSample}));
 assert.throws(()=>P.makeRecord(p,t,{u0:.1,origin:'simulation',pathSample}));
 const r=P.makeRecord(p,t,{u0:capture.meanV,origin:'simulation',pathSample});
 const b=L.read(JSON.parse(JSON.stringify({records:[r],lab:true})));
 const q=setup(load(),cfg,b);assert(q.lab);assert.equal(q.measured,null);
 assert.equal(q.history[0].active,true);close(q.history[0].assessment.detail.meanUA,318);
 assert(!setup(load(),cfg,{...b,lab:false}).history[0].active);
 assert.equal(q.latest,null);assert.equal(q.queue[0].kind,'path');
 const md=L.checklist('测试',S.run(load(),cfg,D),q,cfg);assert.match(md,/CH1 控制端 JP1\.2/);assert.match(md,/CH2 负载端 R6\.1/);
});
test('断电单测按网表查并联通路、未装器件和同阻值位置',()=>{
 const b=board(0),m=C.plan(b.c);assert.equal(m.probes.length,7);assert.equal(m.volts.length,3);
 assert.deepEqual(C.match(m,1e5,.5,2,1).values,['R6','R7']);
 assert.deepEqual(m.probes.map(t=>t.red+' / '+t.black).slice(0,3),['TP1.1 / TP2.1','TP1.1 / TP3.1','TP3.1 / JP1.1']);
 for(const i of [1,2])assert(!C.plan(board(i).c).ok);
 const raw=load(0),r=component(raw,'R4');r.pinInfoMap[2].net='TAP_A';
 const no=C.plan(A.board(raw,D.facts,D.catalog).c);assert.deepEqual(no.blocked.sort(),['R2','R4']);
 assert.throws(()=>C.resistance(no,ohm('R2',7500)));
 assert.throws(()=>C.resistance(m,{...ohm('R1',330e3),isolated:false}));
 assert.equal(C.resistance(m,ohm('R2',7500)).state,'inside');
 assert.equal(C.resistance(m,ohm('R2',7575)).state,'border');
 assert.equal(C.resistance(m,ohm('R2','OL')).state,'range');
 assert.equal(C.resistance(m,ohm('R2',0)).state,'different');
});
test('同一分压存在三种解释。断电阻值把互换和未知错值分开',()=>{
 const b=board(0),v=volt('JP1',2171),z=C.summarize(b,[v]);
 assert.equal(z.all[0].candidates.length,3);assert.deepEqual(z.compare,[]);
 const db=[v,ohm('R2',3900),ohm('R3',7500)],r=C.summarize(b,db);
 assert.deepEqual(r.compare[0].labels,['R2 ↔ R3 对调']);assert.deepEqual(r.swaps,[['R2','R3']]);
 const other=C.summarize(b,[v,ohm('R2',2020),ohm('R3',3900)]);
 assert.deepEqual(other.compare[0].labels,['R2 实际阻值存疑']);
 assert.deepEqual(C.summarize(b,[v,ohm('R2',7500),ohm('R3',3900)]).compare[0].labels,[]);
 assert.equal(C.voltage(b,z.model,volt('JP1',1129)).state,'compatible');
 const exportData=C.record(b,db);assert.deepEqual(C.restore(b,exportData),db);
 assert.throws(()=>C.restore(board(1),exportData));assert.throws(()=>C.restore(b,{...exportData,rows:[{...v,confirmed:false}]}));
});
test('明确指定同网备用控制点，逐脚核对焊盘快照，不接受错板或错网',()=>{
 const raw=load(),p=setup(raw),t=p.queue[0],c=S.run(raw,cfg,D).analysis.circuit;
 assert.deepEqual(t.model.alternatives,['R5.2']);
 const pathToMap=path.resolve(__dirname,'validation/assembly-pads.json'),f=require('./bench-flags.cjs');
 const pad=f.layout([pathToMap,'SQ03'],c);assert.equal(pad.matched,42);assert.throws(()=>f.layout([pathToMap,'SQ02'],c));
 const opt={'scope-csv':[path.join(__dirname,'examples/sync/dual-synthetic.csv'),'R5.2','R6.1']};
 const book=L.read();
 f.capture(opt,S.run(raw,cfg,D),cfg,book);assert.equal(book.records[0].pathSample.gatePoint,'R5.2');
 const wrong=structuredClone(book);wrong.records[0].pathSample.gatePoint='TP3.1';
 assert.throws(()=>setup(raw,cfg,wrong),/控制网络/);
});
test('真实工程文件夹直读结果与导出网表一致，不调用客户端',()=>{
 for(const [i,name] of ['assembly/SQ01','twin/SQ02','sync/SQ03'].entries()){
   const pro=require('./project-reader.cjs').readProject(path.join(__dirname,'examples',name,samples[i].id+'.eprj3'));
   const x=setup(pro.raw),y=setup(load(i));
   assert.deepEqual(x.station,y.station);
   assert.deepEqual(x.items.filter(t=>t.kind==='path').map(t=>t.model),y.items.filter(t=>t.kind==='path').map(t=>t.model));
 }
});
test('命令行可重放双通道，拒绝错误脚号、错误边界和覆盖输出',()=>{
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'senseq-bench-'));
 const run=(file,...args)=>cp.spawnSync(process.execPath,['senseq.cjs',file,path.join(tmp,'result.html'),...args],{cwd:__dirname,encoding:'utf8'});
 try{
   const file='examples/sync/SQ03.enet',a=['--bench-at','J2.2','3.3','--instrument','scope','--config','examples/sync.json','--scope-csv','examples/sync/dual-synthetic.csv'];
   assert.notEqual(run(file,...a,'TP3.1','R6.1').status,0);
   assert.notEqual(run(file,...a,'JP1.2','Q1.1').status,0);
   assert.notEqual(run(file,...a,'JP1.2','R6.1','--instrument','dmm').status,0);
   assert.notEqual(run(file,'--bench-at','J2.2','5','--config','examples/sync.json').status,0);
   assert.notEqual(run(file,'--scope-representative').status,0);
   const good=run(file,...a,'JP1.2','R6.1','--markdown');
   assert.equal(good.status,0,good.stderr);assert.match(good.stdout,/318 µA/);
   const j=JSON.parse(fs.readFileSync(path.join(tmp,'result.json'),'utf8'));assert(j.triage.simulation);assert.equal(j.triage.measured,null);
   assert.match(fs.readFileSync(path.join(tmp,'result.md'),'utf8'),/JP1\.2/);
   assert.notEqual(run(file,...a,'JP1.2','R6.1').status,0);
 }finally{fs.rmSync(tmp,{recursive:true,force:true})}
});
console.log('PASS',count,'组。所有读数均为软件构造，未使用实板结果。');
