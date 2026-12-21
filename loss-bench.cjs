'use strict';
// Independent dense elimination and active-set enumeration. This code does
// not use the workbench nodal solver, its reduction or its optimizer.
const assert=require('node:assert/strict'),S=require('./loss-solver.js');
function invert(a,b){
 const n=a.length;for(let i=0;i<n;i++){
  if(Math.abs(a[i][i])<1e-16)throw Error('singular independent example');
  const d=a[i][i];b[i]/=d;
  for(let j=i;j<n;j++)a[i][j]/=d;
  for(let k=0;k<n;k++)if(k!==i){
   const t=a[k][i];b[k]-=t*b[i];for(let j=i;j<n;j++)a[k][j]-=t*a[i][j];
  }
 }
 return b;
}
function potentials(edges,known,scale){
 const ids=[...new Set(edges.flatMap(e=>[e.a,e.b]))].filter(k=>!known.has(k)),n=ids.length;
 const a=Array.from({length:n},()=>new Array(n).fill(0)),b=new Array(n).fill(0);
 for(const e of edges)for(const [p,q] of [[e.a,e.b],[e.b,e.a]]){
  const i=ids.indexOf(p),j=ids.indexOf(q);
  if(i<0)continue;
  const g=1e6/scale(e);
  a[i][i]+=g;
  if(j<0)b[i]+=g*known.get(q);else a[i][j]-=g;
 }
 const result=new Map(known),x=invert(a,b);ids.forEach((id,i)=>result.set(id,x[i]));return result;
}
const peak=e=>e.ohms*(1+e.pct/100);
const actual=(edges,volts,u,resistance)=>edges.reduce((s,e)=>s+(volts.get(e.a)-volts.get(e.b))**2*1e6/resistance(e),0)/u;
function exact(edges,input,records){
 // On each face the free potentials are affine in the source voltage.
 // Evaluate at two voltages and find the minimum of a*U+b+c/U on that
 // face. The minimum over the 3^m face assignments is the global one.
 let best=Infinity,faces=0;
 for(let mode=0;mode<3**records.length;mode++){
  const fixed=new Map([['N',0],['P',0]]);let flags=mode;
  for(const t of records){
   const digit=flags%3;flags=Math.floor(flags/3);if(digit)fixed.set(t.net,digit===1?t.lo:t.hi);
  }
  const o=potentials(edges,fixed,peak);fixed.set('P',1);
  const h=potentials(edges,fixed,peak);
  const slope=id=>h.get(id)-o.get(id);
  let a=0,c=0;
  for(const e of edges){
   a+=(slope(e.a)-slope(e.b))**2/peak(e);c+=(o.get(e.a)-o.get(e.b))**2/peak(e);
  }
  const u=Math.max(input.lo,Math.min(input.hi,Math.sqrt(c/a)));
  const v=new Map([...o].map(([n,t])=>[n,t+u*slope(n)]));
  if(records.some(t=>v.get(t.net)<t.lo-1e-9||v.get(t.net)>t.hi+1e-9))continue;
  best=Math.min(best,actual(edges,v,u,peak));faces++;
 }
 assert(faces&&Number.isFinite(best));return best;
}
function run(trials=1200){
 const initialSeed=129871;
 let seed=initialSeed;
 const rand=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296};
 const draw=(lo,hi)=>Math.floor(rand()*(hi+1-lo))+lo,shuffle=xs=>{
  const a=xs.slice();for(let n=a.length-1;n>0;n--){const i=draw(0,n);[a[i],a[n]]=[a[n],a[i]]}return a;
 };
 const stats={seed:initialSeed,trials,graphs:{series:0,parallel:0,bridge:0,mesh:0},referenceSolves:0,held:0,windowChecks:0,
  refinedChecks:0,tighter:0,certified:0,lessRestrictive:0,close:0,loose:0,scaleChecks:0,singleEditChecks:0};
 const pinNames=['A','B','C','D'],types=Object.keys(stats.graphs);
 for(let trial=0;trial<trials;trial++){
  const kind=types[trial%4];stats.graphs[kind]++;
  const selected=shuffle(pinNames);
  const active=selected.slice(0,trial%5===0?0:draw(1,3));
  const pairs=kind==='series'?[...'PABCD'].map((k,i)=>[k,'ABCDN'[i]]):
   kind==='parallel'?[['P','A'],['A','B'],['B','N'],['P','C'],['C','D'],['D','N'],['P','N']]:
   [['P','A'],['A','B'],['B','N'],['P','C'],['C','D'],['D','N'],['A','C'],['B','D'],['A','D']];
  if(kind==='mesh')for(let j=0;j<draw(2,8);j++)pairs.push(shuffle([...'PABCDN']).slice(0,2));
  const edges=pairs.map(([a,b],i)=>{
   if(rand()<.5)[a,b]=[b,a];
   const pct=[.1,.5,1,2,5,10][draw(0,5)],ohms=draw(1,8000)*[1,10,100][draw(0,2)];
   const real=ohms*(1+pct/100*(rand()*2-1));
   return {a,b,ohms,pct,real,id:'R'+(i+1)};
  });
  const ue=draw(0,50),uv=draw(500,7700),u=(uv+(rand()*2-1)*ue)/1000;
  const drive=new Map([['P',u],['N',0]]);
  for(const n of shuffle(pinNames).slice(0,draw(0,4)))drive.set(n,u*(1.5*rand()-.25));
  const trueV=potentials(edges,drive,e=>e.real),real=actual(edges,trueV,u,e=>e.real);
  const input={lo:(uv-ue)/1000,hi:(uv+ue)/1000};
  const obs=active.map(net=>{
   const err=draw(1,30),v=trueV.get(net)+(2*rand()-1)*err/1000;
   return {net,v,err,lo:v-err/1000,hi:v+err/1000};
  });
  const main=S.single('P','N',uv/1000,ue);
  const bound=[main[0],...obs.map(t=>({net:t.net,...S.limits(t.v,t.err)})),main[1]];
  const linked=edges.map(S.edge),z=S.solve(linked,bound);
  const oracle=exact(edges,input,obs);
  stats.referenceSolves++;
  const allowed=Math.max(1,oracle)*1e-8;
  assert(z.ua<=oracle+allowed,'bound exceeded independent optimum '+trial);
  assert(oracle<=z.upper+allowed,'reference is larger than a feasible solution '+trial);
  assert(z.ua<=real+Math.max(1,real)*1e-8,'bound exceeded known circuit '+trial);
  stats.held++;
  if(oracle-z.ua<=Math.max(1e-6,oracle*1e-6))stats.close++;else stats.loose++;
  // Independently solve two modified boards. Replacing one arbitrary
  // resistor with a very different value must never undercut the limit
  // from ignoring that part's heat entirely. Doubling any subset must
  // never undercut the uniform doubled-value certificate.
  const which=Math.floor(trial/4)%edges.length;
  const changed=edges.map((e,i)=>i!==which?e:{...e,ohms:e.ohms*(trial%3===0?0.1:100)});
  const removed=S.solve(linked.filter((e,i)=>i!==which),bound);
  const other=exact(changed,input,obs);
  assert(removed.ua<=other+Math.max(1,other)*1e-8,'removing heat excluded an achievable change '+trial);
  stats.singleEditChecks++;stats.referenceSolves++;
  const factor=S.scaleBound(z,oracle/3),scaled=edges.map((e,i)=>({...e,ohms:e.ohms*(i%3!==0||trial%2?2:1)}));
  const doubled=exact(scaled,input,obs);
  assert(factor.twiceUA<=doubled+Math.max(1,doubled)*1e-8,'unjustified scale bound '+trial);
  assert(factor.minFactor===null||factor.minFactor<=3.000001);
  stats.scaleChecks++;stats.referenceSolves++;
  // Independently recompute the graph inequality on the actual circuit.
  const residual=new Map(),add=(k,v)=>residual.set(k,(residual.get(k)||0n)+v);
  let penalty=0;
  for(const [e,q] of z.q){add(e.a,q);add(e.b,-q);penalty+=peak(e)*(Number(q)/1e9)**2*1e-6}
  let floor=0;
  for(const [k,v] of residual){
   if(k==='N')continue;
   if(!active.includes(k)&&k!=='P')assert.equal(v,0n);
   const weight=Number(v)*2/1e9-(k==='P'?penalty:0),range=k==='P'?input:obs.find(t=>t.net===k);
   if(weight)floor+=weight*(weight>0?range.lo:range.hi);
  }
  assert(Math.abs(Math.max(0,floor)-z.ua)<Math.max(1e-6,1e-8*oracle));stats.certified++;
  const easier=S.solve(linked,bound.map(t=>t.net==='N'?t:{...t,lo:t.lo-1000000000n,hi:t.hi+1000000000n}));
  assert(easier.ua<=oracle+allowed);stats.lessRestrictive++;
  const target=real*(1+rand()*.32)+.001;
  const win=S.windows(z,target);
  assert.equal(win.size,pinNames.length-active.length);
  for(const [net,range] of win){
   const v=trueV.get(net);
   assert(v>=range.lo-1e-7&&v<=range.hi+1e-7,'path interval lost witness '+trial);stats.windowChecks++;
   const narrow=S.refine(z,target,net,range);
   assert(v>=narrow.lo-1e-7&&v<=narrow.hi+1e-7,'joint interval lost witness '+trial);
   assert(narrow.lo>=range.lo-1e-7&&narrow.hi<=range.hi+1e-7);
   if(narrow.lo-range.lo>0.001||range.hi-narrow.hi>0.001)stats.tighter++;
   if(trial%25===0){
    for(const v of [narrow.lo-.0001,narrow.hi+.0001]){
     const check=exact(edges,input,[...obs,{net,lo:v,hi:v}]);stats.referenceSolves++;
     assert(check>target-Math.max(1e-8,target*1e-9),'improper cutoff '+trial);
    }
   }
   stats.refinedChecks++;
  }
 }
 return stats;
}
if(require.main===module)console.log(run());
module.exports={run,exact};
