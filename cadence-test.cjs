'use strict';
// Interval controls. Training and held-out seeds are reported separately.
// The false leads below describe these constructed distributions only.
const assert=require('node:assert/strict'),fs=require('node:fs'),B=require('./bursts.js');
function run(seed,count,cases,mode){
 let state=seed,local=0,ranked=0,matched=0,trends=0;
 const random=()=>((state=Math.imul(state,1664525)+1013904223>>>0)/2**32);
 for(let i=0;i<cases;i++){
  const c=B.collector(2);
  let t=.1;
  const target=.04+random()*.14;
  for(let j=0;j<count;j++){
    c.add({at:t,duration:.003,max:1000,samples:4,boundary:false},3);
    const u=random();
    if(mode==='uniform')t+=.01+.18*u;
    if(mode==='exponential')t+=.01-.09*Math.log(1-u);
    if(mode==='packet')t+=j%6===5?.8+u*.1:target*(.985+.03*u);
    if(mode==='jitter')t+=target*(.985+.03*u);
    if(mode==='ramp')t+=.03+.15*(i%2?j:count-1-j)/(count-1)+.002*(u-.5);
  }
  const v=c.finish({duration:t,base:10,maxGap:.001,typical:.001,count});
  assert.equal(v.count,count);
  if(v.candidateRuns)local++;
  if(v.trend)trends++;
  if(v.periods.length)ranked++;
  if(['packet','jitter'].includes(mode)&&v.periods.some(p=>Math.abs(p.period-target)<.02*target&&p.count>=.9*count))matched++;
 }
 return {seed,count,cases,mode,local,ranked,matched,trends};
}
const out={test:'Synthetic spacing controls, no board data. Uniform and exponential are random gaps. The ramp is not a fixed timer.',data:[]};
for(const [n,cases] of [[140,500],[942,160],[3000,40]]){
 for(const mode of ['uniform','exponential','jitter','packet','ramp']){
  const r=run(580321+n,n,cases,mode);
  if(mode==='ramp'){assert.equal(r.ranked,0);assert.equal(r.trends,r.cases)}
  if(mode==='uniform'||mode==='exponential')assert(r.ranked<Math.max(2,.05*cases));
  if(mode==='jitter'||mode==='packet')assert.equal(r.matched,r.cases);
  out.data.push(r);
 }
}
if(process.argv[2])fs.writeFileSync(process.argv[2],JSON.stringify(out,null,2)+'\n',{flag:'wx'});
console.log('PASS · interval controls. [groups, distribution, trials, local runs found, ranked, known spacing recovered, trends]');
for(const t of out.data)console.log(t.count,t.mode,t.cases,t.local,t.ranked,t.matched,t.trends);
