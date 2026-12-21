'use strict';
const fs=require('node:fs'),assert=require('node:assert/strict');
const L=require('./logic.js'),W=require('./current.js'),M=require('./meter.js'),T=require('./triage.js'),Book=require('./labbook.js');
const pack=require('./senseq.cjs').data(),demo=pack.examples.find(v=>v.id==='sync'),{rules,csv}=demo.syncDemo;
const model=require('./analysis.js').run(demo.raw,demo.env,pack),c=model.analysis.circuit;
const close=(x,y,eps=1e-8)=>assert(Number.isFinite(x)&&Number.isFinite(y)&&Math.abs(x-y)<eps*Math.max(1,Math.abs(y)),x+' vs '+y);
function run(log,rules,guard){const result=L.attach(log,c,rules,guard);assert.equal(L.check(log,c),result);return result}
const w=W.fromText('demo.csv',csv);
assert(w.synthetic&&w.series.dense&&w.series.digitalMask===255&&w.series.bits.length===6*1214+1);
for(let j=0;j<w.series.length;j++){
 const t=j%1214;
 close(w.series.t[j],j*.000693);
 assert.equal(w.series.u[j],t>=550&&t<657?3310:t>=915&&t<937?1110:10);
 assert.equal(w.series.bits[j],t>=550&&t<657?9:6);
}
const sync=run(w,rules),s=sync.stats,b=L.totals(s);
assert.deepEqual(sync.mapping.map(m=>m.net),['GATE','LOAD']);assert.deepEqual(sync.mapping[0].peers,['JP1.2','Q1.1','R5.2']);
assert.equal(sync.mapping[0].linked[0].tap,'R6.1');
close(s.edgeUS,693);assert.equal(s.channels.length,2);close(s.channels[0].signed,3310*6*107*.000693);
close(w.report.mean,10+3300*107/1214+1100*22/1214);
close(b.alone.q,0);close(b.shared.q,6*105*3300*.000693);close(b.outside.q,6*22*1100*.000693);close(b.edge.q,6*2*3300*.000693);
close(s.outside.from,.634095);close(s.outside.to,.649341);
assert.equal(L.rows(w,rules).trim().split('\r\n').length,13);assert.equal(s.channels[0].partial,0);
const snap=JSON.parse(JSON.stringify(Book.log(w)));assert(!snap.series);assert(L.check(snap,c));
const plan=T.run(model,demo.env,{log:snap,...demo.book});
assert(plan.simulation);assert.equal(plan.queue[0].kind,'sync');assert.deepEqual(plan.queue[0].points,['JP1.2','Q1.1','Q1.3','R6.1']);
const single=L.totals(run(w,rules.slice(0,1)).stats);close(single.alone.q,b.shared.q);close(single.outside.q,b.outside.q);
const zero=L.totals(run(w,rules,0).stats);close(zero.shared.q,b.shared.q+b.edge.q);close(zero.edge.q,0);
const wide=run(w,rules,6e6);close(wide.stats.edge.seconds,w.report.duration);assert(L.describe(w).reason);
assert(!L.describe(snap).sensitive);
for(const q of [[rules[0],rules[0]],[{...rules[0],pin:'X99.8'}],[rules[0],{...rules[1],pin:'Q1.1'}],
 [{...rules[0],active:'auto'}],[{...rules[0],channel:'D8'}],[]])assert.throws(()=>run(w,q));
for(const q of ['2',NaN,Infinity,-.1,60000001])assert.throws(()=>run(w,rules,q));
for(const change of [
 t=>t.mapping[0].pin='U1.5',t=>t.mapping[0].net='LOAD',t=>t.stats.states[0].q=-1,t=>t.stats.unknown.seconds=1,
 t=>t.stats.channels[0].band='<b>',t=>t.stats.states[0].mask=200,t=>t.ground='OTHER',t=>t.stats.edge.signed=0
]){
 const copy=structuredClone(snap);change(copy.sync);assert.throws(()=>L.check(copy,c));
}
const modified=structuredClone(c);modified.parts.find(p=>p.id==='JP1').pins[1].net='DUT';assert.throws(()=>L.check(snap,modified));
const mixed='time_ms,current_uA,D0-D7,D0,D1\n0,10,01------,0,1\n1,1000,0X------,0,X\n2,200,-1------,-,1\n3,10,10------,1,0\n4,10,10------,1,0\n';
for(const str of [mixed.replace('01------','00------'),mixed.replace('01------','1------'),mixed.replace('01------','01------0'),
 mixed.replace('D0,D1','D1,D1'),mixed.replace('D0,D1','D0-D7,D1'),mixed.replace('0,X','0,?'),mixed.replace('0,X','0,')])assert.throws(()=>M.parse(str));
const foo=W.fromText('joined',mixed,100),unknown=L.totals(run(foo,rules,0).stats);close(unknown.unknown.seconds,.002);close(unknown.unknown.q,1.18);
const miss=log('time_us,current_uA,D0\n0,0,1\n10,4,0\n20,1000,1\n300,2,0\n310,0,1\n320,0,1');
function log(body){return W.fromText('log.csv',body,100)}
assert.throws(()=>run(miss,rules,0));
const delay=log('time_ms,current_uA,D0\n0,10,1\n1,10,0\n2,120,0\n3,120,1\n4,10,1\n5,10,1');
run(delay,[rules[0]],600);close(delay.sync.stats.withoutGuard,.11);close(delay.sync.stats.doubleGuard,0);
close(L.totals(delay.sync.stats).outside.q,.044);assert(L.describe(delay).sensitive);
const hole=run(miss,[rules[0]],0);close(hole.stats.gap.seconds,.00028);
const flat=log('time_ms,current_uA,D0\n0,0,0\n1,120,0\n2,0,0\n3,0,0');run(flat,[rules[0]]);assert(L.describe(flat).reason);
assert.equal(flat.sync.stats.channels[0].partial,1);
const all=log('time_ms,current_uA,D0\n0,500,0\n1,300,0\n2,500,1');run(all,[rules[0]]);assert(!all.sync.stats.extraKnown);assert(L.describe(all).reason);
const clipped=W.windowed(foo.series,.0004,.0028);assert.equal(clipped.bits.length,4);assert.deepEqual(Array.from(clipped.bits),[9,13,8,8]);
const noChannel=log('time_s,current_uA,foo\n0,0,0\n1,5,1\n2,10,1');assert(!noChannel.info.digitalMask);assert.throws(()=>run(noChannel,rules));
const compact=log('time_ms,current_uA,D0\n'+Array.from({length:75000},(_,i)=>i+','+(i%10?10:1000)+','+(i%2)).join('\n'));
assert.equal(compact.series.bits.length,75000);assert.equal(run(compact,[rules[0]],0).stats.channels[0].count,37500);
for(const channel of [0,1,2,3,4,5,6,7]){
 const a=Array(8).fill('-');a[channel]='1';
 const p=M.parse('time_s,current_uA,D0-D7\n0,0,'+a.join('')+'\n1,0,--------\n');
 assert.equal(p.series.bits[0],2<<(2*channel));
}
// Independent, sample-by-sample oracle with a direct cut around every
// level change. Neither normalized units nor rounded timestamps are shared.
let state=71529,checked=0;
const rnd=()=>((state=Math.imul(state,1664525)+1013904223>>>0)/2**32);
for(let trial=0;trial<320;trial++){
 const samples=[];let now=100;
 for(let i=0;i<=75;i++){
  const code=()=>rnd()<.04?(rnd()<.5?'X':'-'):(rnd()<.5?'1':'0');
  const prior=samples.at(-1),d=i&&rnd()<.65?prior.d:code()+code();
  samples.push({t:now,y:i===0?10:i===1?650:Math.floor(rnd()*800)-40,d});now+=50+Math.floor(rnd()*36);
 }
 const lines=samples.map(x=>[x.t,x.y,x.d[1],x.d[0]].join(','));
 const body=log('time_us,current_uA,D1,D0\n'+lines.join('\n'));
 const guard=[0,6,27,50,85,210][trial%6],v=run(body,rules,guard).stats;
 const account=L.totals(v),ref={};
 const transitions=samples.filter((x,i)=>!i||i===75||x.d!==samples[i-1].d).map(x=>x.t);
 const low=samples.slice(0,-1).map((x,i)=>x.y<=100?samples[i+1].t-x.t:0);
 const base=low.reduce((s,d,i)=>s+d*samples[i].y,0)/low.reduce((s,d)=>s+d,0);
 for(let j=0;j<75;j++){
  const {t,d,y}=samples[j];
  for(let us=t;us<samples[j+1].t;us++){
    const status=/[X-]/.test(d)?'unknown':transitions.some(e=>Math.abs(e-us-.5)<guard)?'edge':
      d==='01'?'shared':d==='10'?'outside':'alone';
    const rec=ref[status]??={sec:0,area:0,extra:0};
    rec.sec++;rec.area+=y;if(y>100)rec.extra+=y-base;
    checked++;
  }
 }
 for(const [k,z] of Object.entries(account)){
  const row=ref[k]||{sec:0,area:0,extra:0};
  close(z.seconds,row.sec*1e-6);close(z.signed,row.area*1e-6);close(z.q,row.extra*1e-6);
 }
}
console.log('PASS · SQ03, overlapping windows, unknown, guard, sparse, pin changes, 320 independent traces, '+checked+' microsecond cells.');
