'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs');
const S=require('./analysis.js'),pack=require('./senseq.cjs').data(),I=require('./isolation.js'),T=require('./triage.js');
const P=require('./isolation-policy.js'),N=require('./isolation-network.js'),Rev=require('./revision.js');
const sample=id=>pack.examples.find(t=>t.id===id),keys=sample('keys'),twin=sample('twin');
const input=keys.env.isolation,base=twin.env.isolation,net=twin.raw;
const check=(raw,v,extra={})=>S.run(raw,{...extra,isolation:v},pack).preflight.isolation;
const id=x=>x.remaining.map(s=>s.id);
const run=x=>check(net,{...base,...x});
const close=(a,b,tol=1e-8)=>assert(Number.isFinite(a)&&Math.abs(a-b)<tol*Math.max(1,Math.abs(b)),a+' != '+b);
const read=(p,mv)=>({point:'node:'+p,mv});
const part=(name,net,other,v,p={})=>({props:{Designator:name,Value:String(v),...p},pinInfoMap:Object.fromEntries([net,other].map((n,k)=>[k+1,{number:String(k+1),name:String(k+1),net:n}]))});
const raw=(...xs)=>({components:Object.fromEntries(xs.map((t,i)=>['i'+i,t]))});
const r=(n,...a)=>part('R'+n,...a),tap=(n,...a)=>part('JP'+n,...a,'CONTACT');
const old=S.run(net,{},pack),normal=S.run(net,twin.env,pack),t=normal.preflight.isolation;
assert.equal(t.count,16);assert.deepEqual(id(t),['0.1.0.0','1.0.0.0']);assert.equal(t.choice.depth,1);
assert.equal(t.choice.next.red,'TP3.1');assert.equal(t.choice.next.black,'TP2.1');
assert.deepEqual(t.history.map(q=>[q.before,q.after]),[[16,2]]);
assert.equal(T.run(normal,twin.env).measured,null);
assert.equal(T.scope(normal,twin.env),T.scope(old,{}));
assert.deepEqual(id(run({readings:[read('SCL',642)]})),['1.0.0.0']);
assert.deepEqual(id(run({readings:[read('SCL',3297)]})),['0.1.0.0']);
assert.deepEqual(id(run({skip:['node:SCL'],readings:[read('SDA',3297)]})),['1.0.0.0']);
assert.equal(run({skip:['node:SCL']}).choice.next.red,'TP4.1');
assert.equal(run({skip:t.network.points.map(p=>p.key)}).status,'ambiguous');
assert.deepEqual(run({readings:[read('SCL',642),read('SDA',642)]}).conflict.map(q=>q.key),['total','node:SCL','node:SDA']);
assert.equal(run({readings:[read('SCL',1600)]}).conflict[0].key,'node:SCL');
assert.equal(run({readings:[read('SCL',1600)]}).conflict.length,1);
assert.equal(run({totalUA:594}).remaining.length,1);
assert.equal(run({totalUA:10}).remaining[0].id,'0.0.0.0');
assert.equal(run({otherUA:{lo:0,hi:340}}).remaining.length,3);
assert.equal(run({meterErrorMV:2000}).choice.blockedPairs,1);
assert.equal(run({meterErrorMV:2000}).choice.next,null);
assert.equal(run({meterErrorMV:2000}).choice.method,'overlap');
const valid={...base,origin:'entered',confirmed:true,binding:t.binding,readings:[read('SCL',642)]};
assert.equal(check(net,valid).remaining.length,1);
for(const patch of [{origin:'wrong'},{origin:'plan'},{sourceV:0},{sourceErrorMV:3300},{meterMOhm:'10'},{resTolerancePct:100},{meterTolerancePct:80},
 {meterErrorMV:null},{otherUA:null},{otherUA:{lo:4,hi:3}},{currentErrorUA:undefined},{otherUA:{}},{totalUA:NaN},{totalUA:-1},{totalUA:undefined},
 {sites:[]},{sites:[{net:'GND'}]},{sites:[{net:'DUT'}]},{sites:[{net:'RET_SCL'},{net:'RET_SCL'}]},{from:'VIN'},{ref:'DUT'},{from:'SCL/O'},
 {sites:[{net:'SDA',loads:[{ohm:40000}]}]},{skip:['node:SDA','node:SDA']},{skip:['node:SDA'],readings:[read('SDA',4)]},{skip:['node:N']},
 {readings:[read('SDA',0),read('SDA',0)]},{readings:[read('SCL',null)]},{readings:[read('SDA',NaN)]},{stale:true},{binding:t.binding}]){
 assert.throws(()=>run(patch),undefined,JSON.stringify(patch));
}
for(const patch of [{confirmed:false},{meterMOhm:1},{sourceV:3.29},{meterErrorMV:1},{sites:[{net:'SDA'}]},{binding:undefined}]){
 assert.throws(()=>check(net,{...valid,...patch}),/binding/);
}
assert.throws(()=>check(net,valid,{overrides:{R1:'350k'}}),/临时改值/);
assert.throws(()=>check(net,base,{rails:{SCL:3.3}}),/另有供电/);
assert.throws(()=>check(sample('timed').raw,input),/嘉立创/);
assert.equal(t.binding,run({readings:[read('SDA',642)]}).binding);
const edit=structuredClone(net);
Object.values(edit.components).find(x=>x.props.Designator==='R2').props.Value='19.1K';
assert.deepEqual(Rev.compare(net,edit,{isolation:valid},pack),Rev.compare(net,edit,{},pack));
assert.notEqual(check(edit,base).binding,t.binding);assert.throws(()=>check(edit,valid),/binding/);
assert.equal(check(edit,base).remaining.length,1);
const common=check(keys.raw,input);assert.equal(common.remaining.length,8);assert.equal(common.choice.depth,1);
assert.equal(common.choice.next.key,'node:KEY_ADC');assert.equal(common.choice.next.bands.length,8);
assert(common.maxResidual<1e-12);
const exact={...input,sourceErrorMV:0,meterTolerancePct:0,resTolerancePct:0,meterErrorMV:0};
const chain=raw(r(1,'VS','A',100000),r(2,'A','GND',100000),tap(1,'A','GND'));
const finite={...exact,sites:[{net:'A',loads:[{ohm:0},{ohm:100000,tol:0}]}]};
const f=check(chain,finite);assert.equal(f.remaining.length,3);
const [a,b,c]=f.remaining;
close(a.load.lo,16.5);close(c.load.lo,22);close(b.load.lo,33);close(a.openMV[0].lo,1650);close(a.mv[0].lo,1650/1.005);close(c.mv[0].lo,1100/(1+1/300));
assert.equal(f.choice.depth,1);
const dx={...finite,origin:'scenario',readings:[read('A',a.mv[0].lo)]};
assert.equal(check(chain,dx).remaining[0].id,'0');
assert.equal(check(chain,{...dx,readings:[read('A',1650)]}).status,'conflict');
const zero=raw(r(1,'VS','A','100K'),r(2,'B','GND',1e5),r(3,'A','B','0R'),r(4,'A','GND','5K',{DNP:'DNP'}),tap(1,'B','GND'));
const z=check(zero,finite);assert.deepEqual(z.network.aliases,['R3']);close(z.remaining[0].mv[0].lo,a.mv[0].lo);
assert.throws(()=>check(zero,{...exact,sites:[{net:'A'},{net:'B'}]}),/重复/);
assert.throws(()=>check(raw(r(1,'VS','GND',0),r(2,'VS','A',500),tap(1,'A','GND')),exact),/零欧/);
assert.throws(()=>check(raw(r(1,'VS','A',1000),r(2,'A','GND','TBD'),tap(1,'A','GND')),exact),/R2/);
const large=Array.from({length:22},(_,i)=>r(i+2,'VS','A',1e5+i));
assert.throws(()=>check(raw(...large,tap(1,'A','GND')),input),/计算上限/);
const many=raw(...Array.from({length:9},(_,i)=>[r(i,'VS','A'+i,1e5+i),tap(i,'A'+i,'GND')]).flat());
assert.throws(()=>check(many,input),/8 项/);
assert.throws(()=>check(many,{...input,sites:Array.from({length:6},(_,i)=>({net:'A'+i,loads:[{ohm:0},{ohm:200,tol:2}]}))}),/256/);
const split=raw(...Array.from({length:30},(_,i)=>r(i+2,'VS','GND',1e5+i)),r(1,'VS','A',1000),tap(1,'A','GND'));
assert.equal(check(split,input).solves,64);
// Different voltage readings within independent bands can still require
// mutually incompatible source voltages.
const separate=raw(r(1,'VS','A',10000),r(2,'VS','B',10000),tap(1,'A','GND'),tap(2,'B','GND'));
const uncertain={...exact,origin:'scenario',sourceErrorMV:200};
const both=check(separate,{...uncertain,readings:[read('A',3120),read('B',3470)]});
assert.equal(both.status,'conflict');assert.equal(both.conflict.length,2);
const once=check(separate,{...uncertain,readings:[read('A',3120)]});
assert.equal(once.choice.depth,1);close(once.remaining[0].source.lo,3.12312);
assert.equal(check(separate,input).choice.depth,2);
assert.equal(check(separate,{...input,skip:['node:A','drop:R1']}).choice.blockedPairs,2);
// Reference names and nominal voltage do not join disconnected nets.
const refs=raw(r(1,'VS','3V3',75000),r(2,'3.3V','GND',1000),tap(1,'3V3','BGND'));
const ref=check(refs,{...input,ref:'BGND'});
assert(ref.notes.some(x=>x.includes('不同网')));assert.equal(ref.network.edges.length,1);
const nominal=check(chain,{...input,sites:[{net:'A',loads:[{ohm:0},{ohm:1e8,tol:1}]}]});
assert.equal(nominal.choice.blockedPairs,1);assert.equal(nominal.choice.accuracy.belowMV,0);
const touching=[{lo:0,hi:1},{lo:1,hi:2},{lo:2,hi:3}];
assert.deepEqual(P.children([0,1,2],touching)[0],[0,1]);
assert(P.overlaps(touching[0],touching[1]));
// Compare the decision tree to a small, exhaustive, independently enumerated
// discrete instrument. Every integer endpoint is reachable.
let seed=317;const next=()=>{seed=(Math.imul(1664525,seed)+1013904223)>>>0;return seed};
function brute(states,points){
 if(states.length<=1)return 0;
 let depth=Infinity;
 for(const p of points){
  let cost=1;
  for(let v=0;v<=8;v++){
   const matching=states.filter(s=>s.display[p.index].lo<=v&&s.display[p.index].hi>=v);
   if(matching.length===states.length){cost=Infinity;break}
   if(matching.length>1)cost=Math.max(cost,1+brute(matching,points.filter(q=>q!==p)));
  }
  depth=Math.min(depth,cost);
 }
 return depth;
}
for(let i=0;i<144;i++){
 const points=Array.from({length:3+next()%2},(_,index)=>({key:'P'+index,index,red:'R1',black:'TP1'}));
 const states=Array.from({length:3+next()%5},(_,id)=>{
  const display=points.map(()=>{const lo=next()%7;return {lo,hi:lo+next()%3}});
  return {id,display,mv:display,openMV:display};
 });
 const t=P.inspect(states,points,new Set()),d=brute(states,points);
 if(d===Infinity)assert(t.blockedPairs>0&&t.depth===null);
 else assert.equal(t.depth,d);
}
console.log('PASS · unknown and simultaneous states, common source, meter loading, inclusive conflicts, aliases, 144 exhaustive policy comparisons, invalid/stale input and solver limits.');
