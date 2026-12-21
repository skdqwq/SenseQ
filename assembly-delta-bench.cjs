'use strict';
// Deterministic injections from a second forward solver. The circuit stamp,
// actual values, source and independent meter loads are set before inversion.
const assert=require('node:assert/strict');
const A=require('./assembly.js'),{solve,make}=require('./assembly-bench.cjs');
const T=require('./assembly-report.js');
function run(count=480){
 const initialSeed=1470921;
 let seed=initialSeed;
 const rnd=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296};
 const noise=()=>rnd()*2-1;
 const totals={seed:initialSeed,trials:count,retained:0,normalInconclusive:0,unknownIncluded:0,unique:0,ambiguous:0,
  directions:[0,0],cases:{},deltaCorrect:0,otherEnvelopeCorrect:0,excludedByWidening:0};
 const mesh=[['VCC','A'],['A','GND'],['VCC','B'],['B','GND'],['A','B'],['VCC','GND']];
 for(let t=0;t<count;t++){
  const edges=mesh.map(([x,y],i)=>{
   const [a,b]=rnd()<.5?[x,y]:[y,x];
   return {a,b,id:'R'+(i+1),r:i===5?Math.round(500+30000*rnd()):Math.round(1500+88500*rnd())};
  });
  const b=make(edges),sourceErrorMV=1+15*rnd(),tol=.2+1.8*rnd();
  const kind=['normal','swap','wrong','open','contact'][t%5];
  totals.cases[kind]=(totals.cases[kind]||0)+1;
  const i=Math.floor(5*rnd()),j=(i+1+Math.floor(4*rnd()))%5;
  const real=structuredClone(edges);
  if(kind==='swap')[real[i].r,real[j].r]=[real[j].r,real[i].r];
  if(kind==='wrong')real[i].r*=rnd()<.5?.33:2.5;
  for(const e of real)e.r*=1+noise()*tol/100;
  if(kind==='open')real.splice(i,1);
  const pulled=kind==='contact'?real:real.map(e=>({...e,a:e.a==='B'?'GND':e.a,b:e.b==='B'?'GND':e.b})).filter(e=>e.a!==e.b);
  const voltage=()=>3.3+sourceErrorMV*.001*noise();
  const direction=t%2;totals.directions[direction]++;
  const paths=[real,pulled],errorUA=.03+rnd()*.6,driftUA=rnd()*3,baseUA=5+5000*rnd();
  const loads=[direction,1-direction,direction].map(k=>solve(paths[k],voltage()));
  const other=loads.map(()=>baseUA+driftUA*rnd());
  const [beforeUA,duringUA,afterUA]=loads.map((x,i)=>x+other[i]+noise()*errorUA);
  const reading=(id,a,b,low)=>({point:id,mv:solve(paths[low],voltage(),{a,b,r:1e7*(1+.01*noise())})+.4*noise()});
  const cfg={origin:'scenario',from:'VCC',ref:'GND',sourceV:3.3,sourceErrorMV,resTolerancePct:tol,
   meterMOhm:10,meterTolerancePct:1,meterErrorMV:.4,conditions:[
    {low:[],readings:[reading('node:A','A','GND',0),reading('node:B','B','GND',0)]},
    {low:['B'],readings:[reading('node:A','A','GND',1)]}],
   comparisons:[{a:direction,b:1-direction,errorUA,driftUA,beforeUA,duringUA,afterUA}]};
  const result=A.run(b,cfg);
  let match;
  if(kind==='wrong'){
   if(result.compatible){totals.normalInconclusive++;continue}
   match=result.inverse.estimates.find(s=>s.ref===edges[i].id&&s.ohm.lo<=real[i].r&&s.ohm.hi>=real[i].r);
   if(match)totals.unknownIncluded++;
  }else match=result.remaining.find(s=>s.kind===kind&&(kind==='normal'||kind==='contact'||s.edits.some(e=>e.id===edges[i].id))&&
   (kind!=='swap'||s.edits.some(e=>e.id===edges[j].id)));
  assert(match,'actual candidate missing #'+t);
  totals.retained++;
  const evidence=result.comparisons[0],entry=evidence.matches.find(s=>s.id===match.id);
  assert(entry?.ok,'missing comparison #'+t);
  const contains=(band,x)=>x>=band.lo-1e-6&&x<=band.hi+1e-6;
  assert(contains(entry.physical,loads[1]-loads[0])&&contains(entry.physical,loads[1]-loads[2]),'current envelope #'+t);
  totals.deltaCorrect++;
  assert(other.every(x=>contains(entry.background,x)),'background envelope #'+t);
  totals.otherEnvelopeCorrect++;
  if(result.pool.length===1)totals.unique++;else totals.ambiguous++;
  if(t%13===1){
   cfg.comparisons[0].driftUA+=3000;
   const wide=A.run(b,cfg);
   if(!wide.compatible&&!T.pool(wide).some(x=>x.id===match.id))totals.excludedByWidening++;
  }
 }
 assert.equal(totals.retained+totals.normalInconclusive,count);
 assert.equal(totals.excludedByWidening,0);return totals;
}
if(require.main===module)console.log(run(Number(process.argv[2]||480)));
module.exports={run};
