'use strict';
// Independent numerical oracle. Stamp the voltmeter as another resistor and
// solve a fresh augmented system. Do not reuse SenseQ's Thevenin or corner code.
const assert=require('node:assert/strict');
const A=require('./assembly.js'),refs=require('./facts.json'),store=require('./catalog.json');
function solve(edges,supply,meter){
 const all=meter?edges.concat([meter]):edges;
 const names=[...new Set(all.flatMap(x=>[x.a,x.b]))].filter(x=>x!=='VCC'&&x!=='GND'),n=names.length;
 const m=names.map(()=>Array(n+1).fill(0));
 for(const {a,b,r} of all)for(const [x,y] of [[a,b],[b,a]]){
  const i=names.indexOf(x),j=names.indexOf(y);
  if(i<0)continue;
  m[i][i]+=1/r;
  if(j>=0)m[i][j]-=1/r;
  else if(y==='VCC')m[i][n]+=supply/r;
 }
 for(let i=0;i<n;i++){
  for(let j=i+1;j<n;j++)if(Math.abs(m[j][i])>Math.abs(m[i][i]))[m[j],m[i]]=[m[i],m[j]];
  for(let j=i+1;j<n;j++){
   const k=m[j][i]/m[i][i];
   for(let t=i;t<=n;t++)m[j][t]-=k*m[i][t];
  }
 }
 const v={VCC:supply,GND:0};
 for(let i=n-1;i>=0;i--){
  let a=m[i][n];
  for(let j=i+1;j<n;j++)a-=m[i][j]*v[names[j]];
  v[names[i]]=a/m[i][i];assert(Number.isFinite(v[names[i]]));
 }
 if(meter)return (v[meter.a]-v[meter.b])*1000;
 let sum=0;
 for(const {a,b,r} of all){
  if(a==='VCC')sum+=(supply-v[b])/r;if(b==='VCC')sum+=(supply-v[a])/r;
 }
 return sum*1e6;
}
function make(edges){
 const components={};
 for(const {id,a,b,r} of edges)components[id]={props:{Designator:id,Value:String(r),FootprintName:'R0603',DeviceName:'Resistor'},
  pinInfoMap:{1:{number:'1',net:a},2:{number:'2',net:b}}};
 return A.board({components},refs,store);
}
function run(count=120){
 let seed=240716;
 const rng=()=>{seed=(Math.imul(1664525,seed)+1013904223)>>>0;return seed/2**32};
 const nudge=()=>rng()*2-1;
 const totals={seed,cases:count,normal:0,swap:0,open:0,wrong:0,wrongWithNominalStillPossible:0,
  directVoltageSolves:0,negativeMV:0,continuousEnclosures:0,discreteRetained:0,uniqueCorrect:0,ambiguous:0};
 const mesh=[['VCC','A'],['A','GND'],['VCC','B'],['B','GND'],['A','B']];
 for(let t=0;t<count;t++){
  const edges=mesh.map(([x,y],i)=>{
   const [a,b]=rng()<.5?[x,y]:[y,x];
   return {a,b,id:'R'+(i+1),r:Math.floor(300+95000*rng())};
  });
  const b=make(edges),v={origin:'scenario',from:'VCC',ref:'GND',sourceV:3.3,sourceErrorMV:10,resTolerancePct:1+rng()*2,
   meterMOhm:10**(-1.7+3.4*rng()),meterTolerancePct:2,meterErrorMV:.7};
  const kind=['normal','swap','open','wrong'][t%4];totals[kind]++;
  const i=Math.floor(rng()*edges.length),j=(i+1+Math.floor(rng()*(edges.length-1)))%edges.length;
  const actual=structuredClone(edges);
  if(kind==='swap')[actual[i].r,actual[j].r]=[actual[j].r,actual[i].r];
  if(kind==='wrong')actual[i].r*=rng()<.5?.38:2.46;
  for(const x of actual)x.r*=1+v.resTolerancePct/100*nudge();
  if(kind==='open')actual.splice(i,1);
  const voltage=()=>v.sourceV+.010*nudge();
  const totalUA=solve(actual,voltage())+1+.06*nudge();
  const readings=A.path(b,v.from,v.ref).g.points.map(p=>{
   const mv=solve(actual,voltage(),{a:p.a,b:p.b,r:v.meterMOhm*1e6*(1+nudge()*.02)})+v.meterErrorMV*nudge();
   totals.directVoltageSolves++;if(mv<0)totals.negativeMV++;
   return {point:p.key,mv};
  });
  const r=A.run(b,{...v,conditions:[{low:[],totalUA,currentErrorUA:.06,otherUA:{lo:.8,hi:1.2},readings}]});
  assert.notEqual(r.status,'conflict','unexpected exclusion #'+t);
  if(kind==='wrong'){
   if(r.compatible)totals.wrongWithNominalStillPossible++;
   else{
    const u=r.inverse.estimates.find(x=>x.ref===edges[i].id),ohm=actual[i].r;
    assert(u&&u.ohm.lo<=ohm&&u.ohm.hi>=ohm,'true resistance excluded #'+t+' '+ohm);
    totals.continuousEnclosures++;
   }
  }else{
   const match=r.remaining.find(q=>q.kind===kind&&(kind==='normal'||q.edits.some(k=>k.id===edges[i].id))&&
    (kind!=='swap'||q.edits.some(k=>k.id===edges[j].id)));
   assert(match,'real injected candidate excluded #'+t);totals.discreteRetained++;
  }
  if(r.pool.length===1&&!(kind==='wrong'&&r.compatible))totals.uniqueCorrect++;
  if(r.pool.length>1)totals.ambiguous++;
 }
 return totals;
}
if(require.main===module)console.log(JSON.stringify(run(),null,2));
module.exports={run,solve,make};
