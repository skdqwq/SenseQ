'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process'),os=require('node:os');
const A=require('./assembly.js'),T=require('./assembly-report.js'),M=require('./probe-map.js'),engine=require('./assembly-check.cjs');
const refs=require('./facts.json'),store=require('./catalog.json'),library=engine.samples();
const {run:oracle,make}=require('./assembly-bench.cjs');
const read=(raw,pcb)=>A.board(raw,refs,store,pcb),config=id=>structuredClone(library.cases.find(v=>v.id===id).config);
const build=k=>read(library.boards[k].raw,library.boards[k].pcb),b=build(0),b2=build(1);
const run=(x,extra={},board=b)=>A.run(board,{...config(x),...extra});
const plan={...config('start'),origin:'plan',conditions:[{low:['RET_A']}]};
const one=run('start');
assert.equal(one.count,76);assert.equal(one.remaining.length,38);assert.equal(one.history[0].consistent,true);
const n=one.choice.next;
assert.equal(n.red,'TP3.1');assert.equal(n.black,'TP2.1');assert.equal(n.point,'node:TAP_A');assert.equal(n.worst,37);
assert.deepEqual([M.locate(b.map,n).red.x,M.locate(b.map,n).red.y],[920,995]);
assert(one.choice.blockedPairs>0);
const a=run('swap'),swap=a.remaining[0];assert.equal(a.status,'suspect');assert(!a.compatible);
assert.equal(swap.kind,'swap');assert.deepEqual(swap.edits.map(t=>[t.id,t.ohm]),[['R2',3900],['R3',7500]]);
assert.deepEqual(a.pool,[swap.id]);assert.equal(a.inverse.estimates.length,0);
assert.deepEqual(a.history.map(k=>[k.after,k.consistent]),[[38,true],[1,false]]);
assert.equal(a.choice.verify.point,'drop:R2');
assert.equal(T.restoreList(a).length,2);
const close=(x,y,tol=1e-6)=>assert(Math.abs(x-y)<=tol,x+' vs '+y);
const exact=A.run(b,{...plan,meterMOhm:1,resTolerancePct:0,meterTolerancePct:0,meterErrorMV:0,sourceErrorMV:0});
const swapped=exact.remaining.find(x=>x.id===swap.id);
for(const [row,high,low] of [[exact.normal,7500,3900],[swapped,3900,7500]]){
 close(row.loads[0].lo,10+3300000/(high+low));
 close(row.loads[0].lo,row.loads[0].hi);
 const i=exact.points.find(t=>t.point==='node:TAP_A').index;
 close(row.openMV[i].lo,3300*low/(high+low));
 const shunt=low*1e6/(low+1e6);close(row.mv[i].hi,3300*shunt/(high+shunt));
 const j=exact.points.find(t=>t.point==='drop:R2').index;
 const top=high*1e6/(high+1e6);close(row.mv[j].lo,3300*top/(top+low));
}
const offList=run('unknown'),e=offList.inverse.estimates;
assert.equal(offList.status,'suspect');assert.equal(offList.remaining.length,0);
assert.equal(e.length,1);assert.equal(e[0].ref,'R3');assert(e[0].ohm.lo<6800&&e[0].ohm.hi>6800&&e[0].ohm.hi-e[0].ohm.lo<220);
assert.equal(run('unknown',{infer:false}).status,'conflict');
const explicit=run('unknown',{extraOhm:[6800]});assert.equal(explicit.remaining[0].kind,'extra');assert.equal(explicit.pool.length,1);
assert.equal(run('unknown',{tests:[],extraOhm:[6800]}).status,'suspect');
const high=run('jumper');
assert.equal(high.status,'ambiguous');assert.deepEqual(T.pool(high).map(z=>z.kind),['open','contact','unknown']);
assert.equal(high.choice.next.red,'JP1.1');assert.equal(high.inverse.estimates[0].highLimit,true);
for(const [mv,count] of [[3296,1],[0,2]]){
 const c=config('jumper');c.conditions[0].readings.push({point:'node:RET_A',mv});
 const s=A.run(b,c);assert.equal(s.pool.length,count);
 if(count===1)assert.equal(s.remaining[0].contact,'RET_A');
}
const fault=config('start');fault.conditions[0].totalUA=10;
const low=A.run(b,fault);assert.equal(low.choice.next.red,'TP3.1');
assert(low.remaining.some(t=>t.label==='R2 开路')&&low.remaining.some(t=>t.label==='R3 开路'));
const suspended=A.run(b,{...plan,conditions:[{low:[]}]});
const open=suspended.remaining.find(t=>t.label==='R2 开路');
assert.equal(open.mv[n.index],null);assert(suspended.floating.includes(n.key));
const ok=run('nominal');assert.equal(ok.pool.length,37);assert(ok.compatible);
assert.equal(ok.choice.change.id,'JP2');assert.equal(ok.choice.change.red,'TP4.1');
const multi=config('nominal');multi.conditions.push({low:['RET_B']});
const step=A.run(b,multi);assert.equal(step.choice.next.red,'TP4.1');assert.equal(step.choice.next.condition,1);
multi.conditions[1]={low:['RET_B'],totalUA:70,currentErrorUA:1,otherUA:{lo:0,hi:0},readings:[{point:'node:TAP_B',mv:1320}]};
const pass=A.run(b,multi);assert.equal(pass.choice.change.id,'JP3');assert(pass.compatible);
const skipped=config('start');skipped.conditions[0].skip=['node:TAP_A'];
assert.notEqual(A.run(b,skipped).choice.next.red,n.red);
const conflict=config('swap');conflict.conditions[0].readings[0].mv=1987;
const cx=A.run(b,conflict);assert.equal(cx.status,'conflict');assert.equal(cx.pool.length,0);
assert(cx.catalogConflict.length);assert(!cx.choice.next);
const twin=run('twin',{},b2);assert.equal(twin.pool.length,3);assert(twin.choice.current.gapUA>200);
assert(!twin.choice.next);assert(twin.devices.some(z=>z.startsWith('U1.6 ')));
const dynamic=run('dynamic',{},build(2));assert(dynamic.devices.length>=3);assert.match(T.verdict(dynamic),/高阻/);
const tie=config('twin');Object.assign(tie.conditions[0],{totalUA:303,currentErrorUA:1,otherUA:{lo:0,hi:4}});
assert.equal(A.run(b2,tie).pool.length,1);
const incompatible=config('start');incompatible.conditions[0].otherUA={lo:50,hi:51};
assert(!A.run(b,incompatible).compatible);
const consistent={...config('swap'),origin:'entered',binding:a.binding,confirmed:true};
const hand=A.run(b,consistent);assert.equal(hand.origin,'entered');assert.deepEqual(hand.pool,a.pool);
for(const extra of [{binding:'bad'},{confirmed:false},{sourceV:3.4},{meterTolerancePct:0},{scope:['R2','R3']},{infer:false},
 {conditions:[{low:['RET_B']}]}])assert.throws(()=>A.run(b,{...consistent,...extra}),/手录/);
const manual={...tie,origin:'entered',binding:twin.binding,confirmed:true};
assert.throws(()=>A.run(b2,manual),/不驱动/);assert.equal(A.run(b2,{...manual,passiveConfirmed:true}).status,'suspect');
assert.throws(()=>A.run(read(library.boards[0].raw),consistent),/手录/);
const rec=T.record(b,consistent,hand);rec.result={status:'forged'};assert.equal(T.restore(b,rec).result.status,'suspect');
assert.throws(()=>T.restore(b2,rec),/不符/);assert.throws(()=>T.restore(b,{...rec,origin:'scenario'}),/不符/);
for(const extra of [{tests:['open','open']},{tests:null},{origin:'unknown'},{alien:1},{extraOhm:[0]},{scope:['R99']},
 {ref:'DUT'},{sourceErrorMV:3300},{meterMOhm:0},{origin:'plan'},{confirmed:true},{conditions:[]},{conditions:[{low:['RET_A','RET_A']}]},
 {conditions:[{low:[]},{low:[]}]},{conditions:[{low:['DUT']}]},{conditions:[{low:[],totalUA:0,currentErrorUA:.1}]},
 {conditions:[{low:[],readings:[{point:'node:TAP_A',mv:0}],skip:['node:TAP_A']}]},
 {conditions:[{low:[],readings:[{point:'node:TAP_A',mv:'0'}]}]}])assert.throws(()=>run('start',extra));

for(const change of [
 x=>x.pads[0].net='WRONG',x=>x.pads.pop(),x=>x.pads[0].layer=0,x=>x.pads[0].x=NaN,x=>x.pads.push(x.pads[0]),
 x=>x.parts.push(x.parts[0]),x=>x.drc.state='incomplete',x=>x.ratlines=1
]){
 const layout=structuredClone(library.boards[0].pcb);change(layout);
 const map=M.compare(b.c,layout);assert(!map.ok&&!map.pads);assert.equal(M.locate(map,n),null);
}
const move=structuredClone(library.boards[0]);move.pcb.pads[0].x++;
assert.throws(()=>T.restore(read(move.raw,move.pcb),rec),/不符/);
for(const mode of ['missing','mismatch','dnp']){
 const raw=structuredClone(library.boards[0].raw),p=Object.values(raw.components).find(t=>t.props.Designator==='R3').props;
 if(mode==='dnp')p.DNP='YES';else p.FootprintName=mode==='missing'?'':'R_1206';
 const board=read(raw);
 assert.throws(()=>A.run(board,{...plan,conditions:[{low:[]}],scope:['R2','R3'],tests:['swap']}),mode==='dnp'?/位号/:/候选/);
 assert.throws(()=>A.run(board,consistent),mode==='dnp'?/已知低态/:/手录/);
}
const large=make(Array.from({length:30},(_,i)=>({id:'R'+i,a:'VCC',b:'GND',r:1000+i*51})));
assert.throws(()=>A.run(large,{...plan,from:'VCC',conditions:[{low:[]}]}),/256/);
const sub=A.run(large,{...plan,from:'VCC',conditions:[{low:[]}],scope:['R1','R2'],tests:['swap']});
assert.equal(sub.count,2);assert(!sub.choice.next&&!sub.choice.current);

const collision=run('collision'),manualCollision={...config('collision'),origin:'entered',binding:collision.binding,confirmed:true};
assert.equal(collision.pool.length,2);assert.equal(collision.choice.change.id,'JP1');
assert.equal(collision.choice.change.kind,'voltage');
assert.throws(()=>A.appendCondition(b,manualCollision),/确认/);
const extra=A.appendCondition(b,manualCollision,true);
assert.equal(extra.origin,'entered');assert.notEqual(extra.binding,manualCollision.binding);
assert.deepEqual(extra.conditions[0],manualCollision.conditions[0]);
assert.deepEqual(extra.conditions[1].low,['RET_B','RET_C']);
extra.conditions[1].readings=[{point:'node:TAP_A',mv:3194.6}];
assert.deepEqual(A.run(b,extra).sameParts,['R1','R2']);
extra.conditions[1].readings[0].mv=3297.5;
assert.deepEqual(A.run(b,extra).sameParts,['R3']);
// With all three returns low, noisy current bands overlap until JP1 opens.
// A repeat at the same precision identifies R1, not a unique failure mode.
const closeBands=config('collision');
Object.assign(closeBands.conditions[0],{totalUA:368.69,readings:[
 {point:'node:TAP_C',mv:1634.6},{point:'node:TAP_B',mv:1310.2},{point:'node:TAP_A',mv:1124}]});
const revisit=A.run(b,closeBands);
assert.equal(revisit.choice.change.kind,'current');assert.equal(revisit.choice.change.id,'JP1');
assert(!revisit.choice.change.needsTighter);assert.deepEqual(revisit.sameParts,[]);
const isolated=A.appendCondition(b,closeBands);
assert.equal(A.run(b,isolated).choice.current.condition,1);
Object.assign(isolated.conditions[1],{totalUA:77.53,currentErrorUA:1,otherUA:{lo:0,hi:0}});
const localized=A.run(b,isolated);
assert.deepEqual(localized.sameParts,['R1']);assert.equal(localized.status,'ambiguous');
const onePin=config('jumper');
onePin.conditions[0].readings.push({point:'node:RET_A',mv:0});
const multipleCauses=A.run(b,onePin);
assert.equal(multipleCauses.status,'ambiguous');assert.deepEqual(multipleCauses.sameParts,['R3']);
// Synthetic isolated battery and logic returns. Distinct names must
// not cause a resistance path to disappear or invent a common ground.
const part=(id,a,b,value='')=>({props:{Designator:id,Value:value,FootprintName:'local'},
 pinInfoMap:{1:{number:'1',net:a},2:{number:'2',net:b}}});
const split={components:{
 BT4:part('BT4','VBAT','AGND'),R41:part('R41','VBAT','M','3k'),R42:part('R42','M','AGND','7k'),
 R19:part('R19','VCC','GND','10k'),J3:part('J3','M','AGND')}};
const sr=read(split),test={...plan,from:'VBAT',ref:'GND',conditions:[{low:[]}]};
assert.deepEqual(sr.recommended,{from:'VBAT',ref:'AGND'});
assert.throws(()=>A.run(sr,test),/R41.*R42.*AGND/);
const correct=A.run(sr,{...test,...sr.recommended});close(correct.boundary.series.ua,330);
assert.equal(correct.boundary.battery.pa,'BT4.1');
assert.equal(correct.boundary.battery.pb,'BT4.2');
const joined=structuredClone(split);joined.components.R0=part('R0','GND','AGND','0R');
const linked=A.run(read(joined),test);close(linked.boundary.series.ua,330);assert(!linked.boundary.other);
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'senseq-assembly-'));
try{
 function check(file,base,extra=[],fail=false){
  const out=path.join(tmp,base+'.html');
  const cmd=cp.spawnSync(process.execPath,['senseq.cjs','--assembly',file,out,...extra],{cwd:__dirname,encoding:'utf8',windowsHide:true,timeout:45000});
  if(fail){assert.notEqual(cmd.status,0);return cmd.stderr}
  assert.equal(cmd.status,0,cmd.stderr);
  const body=fs.readFileSync(out,'utf8');assert(body.includes("connect-src 'none'"));
  return body;
 }
 const file='examples/assembly/SQ01.enet',prj='examples/assembly/SQ01/SQ01.eprj3',conf=['--config','examples/assembly/swap.json'];
 const body=check(file,'trial',conf);
 assert.equal(JSON.parse(fs.readFileSync(path.join(tmp,'trial.json'))).result.status,'suspect');
 assert.match(fs.readFileSync(path.join(tmp,'trial.txt'),'utf8'),/R2 ↔ R3/);
 assert.match(check(file,'trial',conf,true),/不会覆盖/);assert.equal(fs.readFileSync(path.join(tmp,'trial.html'),'utf8'),body);
 check(file,'restore',['--config',path.join(tmp,'trial.json')]);
 check(prj,'direct',['--project-files',...conf]);
 assert.deepEqual(JSON.parse(fs.readFileSync(path.join(tmp,'direct.json'))).result.pool,a.pool);
 check('--demo','bench');assert.equal(fs.readFileSync(path.join(tmp,'bench.html'),'utf8'),engine.render());
 assert.match(check(file,'error',['--page','bad'],true),/组合/);
 const raw=structuredClone(library.boards[0].raw);
 raw.components[Object.keys(raw.components)[0]].props.Description='</script><script>window.BAD=1</script>/*CODE*/';
 const poison=engine.render({name:'/*CODE*/',raw});assert(!poison.includes('<script>window.BAD'));
}finally{
 for(const f of fs.readdirSync(tmp))fs.unlinkSync(path.join(tmp,f));fs.rmdirSync(tmp);
}
const check=oracle();
assert.equal(check.discreteRetained,90);assert.equal(check.continuousEnclosures+check.wrongWithNominalStillPossible,30);
console.log('PASS assembly · discrete and continuous inversions, JP contact, meter loading, floating, multi-condition, restore, PCB consistency, CLI and',check.cases,'independent bridge trials');
