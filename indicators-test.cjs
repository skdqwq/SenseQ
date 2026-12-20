'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const D=require('./senseq.cjs').data(),S=require('./analysis.js'),I=require('./indicators.js'),T=require('./triage.js'),B=require('./labbook.js');
const sample=JSON.parse(fs.readFileSync(path.join(__dirname,'examples/indicators/SenseQ.enet'),'utf8'));
const cfg=require('./examples/indicators.json');
const part=(id,pins,props={})=>({props:{Designator:id,...props},pinInfoMap:Object.fromEntries(pins.map(([number,name,net])=>[number,{number:String(number),name,net}]))});
const r=(id,a,b,value='2K',p={})=>part('R'+id,[[1,'1',a],[2,'2',b]],{Value:value,...p});
const lamp=(id,a,b,p={},names=['A','K'])=>part(id,[[1,names[0],a],[2,names[1],b]],p);
const make=xs=>({components:Object.fromEntries(xs.map((x,i)=>['i'+i,x]))});
const run=(xs,v={})=>S.run(Array.isArray(xs)?make(xs):xs,v,D);
const data=(xs,v)=>run(xs,v).preflight.indicators;
const close=(a,b)=>assert(Number.isFinite(a)&&Math.abs(a-b)<=Math.max(1,Math.abs(b))*1e-9,a+' ≠ '+b);
const blank=run(sample),set=run(sample,cfg),q=set.preflight.indicators;
assert.equal(q.accepted,4);assert.equal(q.seen,4);assert.equal(q.groups.length,3);
const [supply,drive,sink]=q.groups;
assert(!supply.result);assert.equal(drive.mode,'source');assert.equal(sink.mode,'sink');
assert.deepEqual(drive.high,[{pin:'U60.2',name:'A'}]);
assert.deepEqual(drive.branches.map(I.path),['STATUS_A → R62 → LED62 → GND','STATUS_A → LED63 → R63 → GND']);
assert.deepEqual(drive.branches.map(t=>[t.plus,t.minus]),[['R62.1','R62.2'],['R63.1','R63.2']]);
close(drive.result.average.lo,1.1e5*(1/1800+1/2700)/1.01);
close(drive.result.average.hi,1.6e5*(1/1800+1/2700)/.99);
close(drive.result.maxDutyPct,12000/drive.result.on.hi);assert.equal(drive.result.outcome,'border');
close(sink.result.on.lo,938e3/(4700*1.01));close(sink.result.on.hi,942e3/(4700*.99));
assert.equal(T.scope(blank,{}),T.scope(set,cfg));
assert.equal(T.run(set,cfg).measured,null);assert.deepEqual(T.run(set,cfg).queue,T.run(blank,{}).queue);
const md=B.checklist('demo',set,T.run(set,cfg),cfg);
for(const m of ['R62.1 − R62.2','R64.1 − R64.2','上限 120 µA','未合入电池端'])assert(md.includes(m),m);
const quick=[lamp('LED9','JCT','GND'),r(33,'HIGH','JCT')];
const main=data(quick).groups[0];
assert.equal(main.from,'HIGH');assert(!main.result);
for(const xs of [
 [quick[0]], [quick[0],r(33,'HIGH','JCT','0R')], [quick[0],r(33,'HIGH','JCT','n/a')],
 [lamp('LED9','VCC','GND'),r(33,'HIGH','VCC')], [lamp('LED9','JCT','K1'),quick[1],r(91,'K1','GND')],
 [lamp('LED9','JCT','JCT'),quick[1]], [quick[0],r(33,'GND','JCT')],
 [quick[0],r(33,'HIGH','JCT','2K',{DNP:'1'})], [lamp('LED9','JCT','GND',{Populate:'0'}),quick[1]],
 [quick[0],r(33,'HIGH','JCT','2K',{Resistance:'3k'})],
 [lamp('D2','JCT','GND',{Value:'SMF6.0A'}),quick[1]], [lamp('LED9','JCT','GND',{},['1','2']),quick[1]],
 [lamp('LED9','GND','JCT'),quick[1]], [lamp('LED9','JCT',''),quick[1]],
 [...quick,r(19,'HIGH','GND','0')], [...quick,r(92,'OTHER','JCT')],
 [...quick,lamp('LED10','JCT','GND')], [...quick,part('TP1',[[1,'TP','JCT']])],
 [r(5,'AA','OUT'),lamp('LED5','AA','RETURN'),lamp('LED6','OUT','BB'),r(6,'RETURN','BB')],
 [lamp('LED81','VCC','A1'),lamp('LED85','B1','GND'),r(90,'A1','B1')],
 [part('LED81',[[1,'A','N'],[2,'K','GND'],[3,'B','Z']]),r(9,'VCC','N')],
])assert.equal(data(xs).accepted,0,'unsupported '+JSON.stringify(xs));
const reverse=data([lamp('D7','VCC','C1',{SymbolName:'LED_RED'},['ANODE','CATHODE']),r(4,'OUT','C1')]).groups[0];
assert.equal(reverse.mode,'sink');assert.equal(reverse.branches[0].plus,'R4.2');assert.equal(reverse.branches[0].minus,'R4.1');
const split=data([...quick,r(34,'HIGH','D'),lamp('LED7','D','BGND'),r(36,'high','X'),lamp('LED8','X','GND')]);
assert.equal(split.groups.length,3);assert.equal(split.accepted,3);
assert.equal(data([quick[0],quick[1],r(39,'OTHER','JCT','2k',{DNP:'yes'})]).accepted,1);
const many=data(Array.from({length:33},(_,i)=>[r(100+i,'ONE','S'+i),lamp('LED'+(100+i),'S'+i,'GND')]).flat());
assert(many.groups[0].truncated);assert.equal(many.rejected.length,1);assert.throws(()=>I.compute(many.groups[0],{from:'ONE',to:'GND'}));
const [forward,drop]=cfg.indicatorPlans;
const invalid=v=>assert.throws(()=>run(sample,{indicatorPlans:[v]}));
for(const p of [{from:'A'},{to:'AGND'},{tolerancePct:'1'},{dutyPct:null},{dutyPct:101},{dutyPct:-1},{allowUA:-1},{tolerancePct:0},{driveMinV:3.4},{vfMaxV:1.5},{vfMinV:0},{vfMinV:null},{vfMinV:1/0},{origin:'entered'},{method:'no'},{errorMV:0}])invalid({...forward,...p});
for(const p of [{origin:'entered'},{readings:[]},{errorMV:-1},{dutyPct:0},{readings:null},{steady:false},{vfMinV:1}])invalid({...drop,...p});
for(const p of [{resistor:'wrong'},{plus:'R64.2'},{ohm:1000},{minus:'R61.1'},{dropMV:-.1},{dropMV:NaN},{dropMV:null},{led:'LED62'},{value:12}])invalid({...drop,readings:[{...drop.readings[0],...p}]});
const entered={...drop,origin:'entered',steady:true};
assert.equal(data(sample,{indicatorPlans:[entered]}).groups[2].result.origin,'entered');
assert.throws(()=>run(sample,{indicatorPlans:[entered],overrides:{R64:'4.7K'}}));
assert.throws(()=>run(sample,{indicatorPlans:[forward,forward]}));assert.throws(()=>run(sample,{indicatorPlans:{}}));
const zero=I.compute(drive,{...forward,dutyPct:0,allowUA:0});assert.equal(zero.outcome,'within');assert.equal(zero.maxDutyPct,0);
const dark=I.compute(drive,{...forward,driveMinV:0,driveMaxV:0});assert(dark.threshold);assert.equal(dark.on.hi,0);
const hot=I.compute(drive,{...forward,dutyPct:99});assert.equal(hot.outcome,'over');
const tooSmall=I.compute(sink,{...drop,readings:[{...drop.readings[0],dropMV:1}]});assert.equal(tooSmall.on.lo,0);
const [e0,e1]=drive.branches;
const read=(e,mv)=>({led:e.led,resistor:e.resistor,ohm:e.ohm,plus:e.plus,minus:e.minus,dropMV:mv});
const dual={...drop,from:drive.from,to:drive.to,readings:[read(e1,1000),read(e0,1300)]};
close(I.compute(drive,dual).average.hi,(1002/2700+1302/1800)*1000/.99);
invalid({...dual,readings:[dual.readings[1],dual.readings[1]]});
// Independent extrema over both ballast values, LED voltages and shared high level.
let corners=0,tests=0;
for(let i=0;i<120;i++){
 const a='OUT_'+i,b='RETURN_'+i,ra=820+17*i,rb=4700+21*i;
 const xs=[part('U80',[[1,'OUT',a],[2,'RET',b]]),r(5,'AA',a,String(ra)),lamp('LED5','AA',b),lamp('LED6',a,'BB'),r(6,b,'BB',String(rb))];
 const c=data(i%2?xs:xs.reverse()).groups[0];
 assert.equal(c.branches.length,2);assert.equal(c.branches[0].plus,'R5.2');assert.equal(c.branches[1].plus,'R6.2');
 const t={...forward,from:a,to:b,dutyPct:(i*13)%101,tolerancePct:(i*7)%15,driveMinV:1.51+i/100,driveMaxV:2.4+i/80};
 const actual=I.compute(c,t),z=t.tolerancePct/100,vals=[];
 for(const v of [t.driveMinV,t.driveMaxV])for(const l1 of [1.7,2.1])for(const l2 of [1.7,2.1])for(const p of [1-z,1+z])for(const q of [1-z,1+z]){
  const amps=Math.max(0,(v-l1)/(ra*p))+Math.max(0,(v-l2)/(rb*q));
  vals.push(amps*1e6);corners++;
 }
 close(actual.on.lo,Math.min(...vals));close(actual.on.hi,Math.max(...vals));
 close(actual.average.lo,Math.min(...vals)*t.dutyPct/100);close(actual.average.hi,Math.max(...vals)*t.dutyPct/100);
 const ceiling=+I.fmt(actual.maxDutyPct,false,4);assert(ceiling*actual.on.hi/100<=t.allowUA+1e-9);
 const m={...drop,from:a,to:b,dutyPct:1+i%100,tolerancePct:t.tolerancePct,errorMV:i/5,readings:c.branches.map((e,j)=>read(e,2+(j?12:3)*i))};
 const o=I.compute(c,m),rvals=[];
 for(const p of [1-z,1+z])for(const q of [1-z,1+z])for(const w1 of [-m.errorMV,m.errorMV])for(const w2 of [-m.errorMV,m.errorMV]){
  const amps=Math.max(0,(m.readings[0].dropMV+w1)/1000/(ra*p))+Math.max(0,(m.readings[1].dropMV+w2)/1000/(rb*q));
  rvals.push(amps*1e6*m.dutyPct/100);corners++;
 }
 close(o.average.lo,Math.min(...rvals));close(o.average.hi,Math.max(...rvals));tests++;
}
console.log('PASS ·',tests,'rewired pairs,',corners,'voltage/tolerance extrema, pin polarity, unknown states, local readings and invalid paths.');
