'use strict';
const fs=require('node:fs'),assert=require('node:assert/strict'),W=require('./current.js'),B=require('./bursts.js'),L=require('./labbook.js');
const close=(x,y,eps=1e-8)=>assert(Number.isFinite(x)&&Number.isFinite(y)&&Math.abs(x-y)<=eps*Math.max(1,Math.abs(y)),x+' vs '+y);
const log=(data,ms)=>W.fromText('test.csv',data,100,{joinMS:ms});
const roundTrip=x=>assert.deepEqual(JSON.parse(JSON.stringify(L.log(x))),JSON.parse(JSON.stringify(W.portable(x))));
for(const key of [false,true])assert.equal(fs.readFileSync('examples/'+(key?'charge':'frequency')+'-synthetic.csv','utf8').replace(/\r\n/g,'\n'),W.equalMean(key));
const a=log(W.equalMean()),b=log(W.equalMean(true)),opts={sameBoundary:true,oneChange:true};
const r=W.compare(a.report,b.report,opts);
assert.equal(r.verdict,'same');assert(r.offset);close(r.bursts.frequency,75);close(r.bursts.charge,-75);
close(r.bursts.net,0);assert.equal(a.report.bursts.count,10);assert.equal(b.report.bursts.count,5);roundTrip(a);roundTrip(b);
const y=W.compare(b.report,a.report,opts);close(y.bursts.frequency,-75);close(y.bursts.charge,75);
assert(!W.compare(a.report,b.report).offset);
assert(!W.compare(a.report,b.report,{...opts,errorUA:40}).offset);
assert.equal(W.compare(a.report,{...b.report,threshold:101},opts).bursts,null);
assert.equal(W.compare(a.report,log(W.equalMean(true),0).report,opts).bursts,null);
for(const gap of [NaN,Infinity,-.1,null,'2',60000.01])assert.throws(()=>B.gap(gap));
const lines=log('time_ms,current_uA\n10,10\n11,110\n12,99\n13,110\n14,50\n16,110\n17,10\n18,10\n');
const z=lines.report.bursts;
assert.deepEqual(z.variations.map(x=>x.count),[3,2,1,1]);
assert.equal(z.stable,false);close(z.per,.003*(110-(10+99+100+10)/5));close(z.top[0].high,.003);close(z.top[0].to-z.top[0].from,.006);
const out=W.groupCSV(lines).trim().split('\r\n');
assert.equal(out.length,2);assert.equal(out[1].split(',')[0],'input');roundTrip(lines);
for(const change of [g=>g.q++,g=>g.top[0].q='1',g=>g.count++,g=>g.top=[],g=>g.variations[1].count=33,g=>g.bins[0]=Infinity,g=>g.periods[0].example.from=-1,g=>g.rest.q=100,g=>g.periods[0].ua=0,g=>g.periods[0].count=1,g=>g.joinMS='2',g=>g.stable=false,g=>g.top[0].rank='bad']){
 const t=structuredClone(W.portable(a));change(t.report.bursts);
 assert.throws(()=>L.log(t),/分组/);
}
const original=W.portable(a),old=structuredClone(original);delete old.report.bursts;
assert(L.log(old));assert.throws(()=>W.groupCSV(old));
assert.equal(W.analyze([{t:0,u:0},{t:5,u:0}],1).bursts.state,'empty');
assert.equal(W.analyze([{t:0,u:2},{t:5,u:2}],1).bursts.state,'empty');
const noisy=W.analyze(Array.from({length:100020},(_,i)=>({t:i/1e4,u:i%2?10:0})),2);
assert.equal(noisy.bursts.state,'dense');close(noisy.mean,10*50009/100019);assert(B.valid(noisy));
// Exact train assignments including full and partial sequences, interruptions
// and different frequencies. Edges and short or sparse segments may not vote.
function make(pulses,N=5600){
 const ary=Array.from({length:N+1},(_,i)=>({t:i/1000,u:10}));
 for(const [at,width,level] of pulses)for(let k=0;k<width;k++)ary[at+k].u=level;
 return ary;
}
const regular=(n,d,x,h=510)=>Array.from({length:n},(_,i)=>[x+d*i,6,h]);
const mix=[...regular(6,100,200),...regular(6,100,1300),...regular(8,170,3200,2010),[4815,1,1010],[5521,5,410]];
const mixed=W.analyze(make(mix),100);
assert.deepEqual(mixed.bursts.periods.map(p=>[p.count,p.runs]),[[8,1],[12,2]]);
assert.equal(mixed.bursts.rest.count,2);close(mixed.bursts.rest.q,3);assert.equal(mixed.kind,'review');assert(B.valid(mixed));
const half=W.analyze(make(regular(4,100,0)),100);assert(!half.bursts.periods.length&&half.edge);
const short=W.analyze(make(regular(5,100,50).map(([i])=>[i,2,1200])),100);
assert.equal(short.bursts.periods.length,0);
const sparse=W.analyze(make(mix).filter(x=>x.t<1||x.t>1.2),100);
assert(sparse.bursts.blocked&&!sparse.bursts.periods.length);
const bad=W.analyze(make([[100,6,120],[200,6,120],[300,6,120],[470,6,120]]),100);
assert.equal(bad.bursts.periods.length,0);
let seed=804108;
function rnd(){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/2**32}
function trial(n){
 let us=1000;
 const series=Array.from({length:Math.floor(rnd()*240)+120},(_,i)=>{
   us+=Math.floor(100+rnd()*2200);
   return {t:us/1e6,u:rnd()<.38?1000+rnd()*9000:rnd()*130-22,us};
 });
 const join=[0,.25,1,2,4,10,60000][n%7];
 const s=n%2?series:{dense:true,length:series.length,t:Float64Array.from(series,x=>x.t),u:Float64Array.from(series,x=>x.u)};
 const r=W.analyze(s,300,join);assert(B.valid(r));
 const high=[],low=[];
 for(let k=0;k<series.length-1;k++){
  const x={a:series[k].us,b:series[k+1].us,i:series[k].u};
  (x.i>300?high:low).push(x);
 }
 const sum=(v,f)=>v.reduce((s,q)=>s+f(q),0);
 const base=sum(low,x=>x.i*(x.b-x.a))/sum(low,x=>x.b-x.a);
 const groups=[];
 for(const x of high){
  if(!groups.length||x.a-groups.at(-1).b>1000*join)groups.push({a:x.a,b:0,q:0});
  const g=groups.at(-1);
  g.q+=(x.i-base)*(x.b-x.a)/1e6;g.b=x.b;
 }
 close(base,r.base);
 const rows=W.groupCSV({series:s,report:r,synthetic:true}).trim().split('\r\n').slice(1).map(x=>x.split(','));
 assert.equal(r.bursts.count,groups.length);assert.equal(rows.length,groups.length);
 for(let i=0;i<rows.length;i++){
  const x=rows[i],g=groups[i];assert.equal(x[0],'synthetic');
  close(+x[2],(g.a-series[0].us)*1e-6);close(+x[3],(g.b-series[0].us)*1e-6);close(+x[8],g.q);
 }
 close(sum(groups,x=>x.q),r.bursts.q);close(sum(groups,x=>x.q)/r.duration,r.excess);
 const b=W.analyze(series.map(x=>({t:x.t,u:x.u*1.1})),300,join),parts=B.compare(r,b);
 close(parts.net,parts.baseline+parts.frequency+parts.charge);
}
for(let i=0;i<500;i++)trial(i);
require('./verify-bursts.cjs').compare(require('./validation/bursts-2.12.0.json'),require('./validation/bursts-numpy.json'));
console.log('PASS · 500 independent group integrations, run separation, sparse/edge controls, recovery, paired accounting, 7 instrument summaries.');
