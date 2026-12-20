'use strict';
// Rerun from public .enet and .json only. This independent reference stamps the
// meter as another branch and solves afresh, including on differential probes.
// No reading, switch state or "winner" is embedded in the product solver.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const D=require('./senseq.cjs').data(),S=require('./analysis.js'),I=require('./isolation.js');
const hash=x=>crypto.createHash('sha256').update(x).digest('hex');
const read=p=>fs.readFileSync(path.join(__dirname,p));
const close=(x,y)=>assert(Number.isFinite(x)&&Number.isFinite(y)&&Math.abs(x-y)<=1e-7*Math.max(1,Math.abs(y)),x+' ≠ '+y);
const sum=a=>a.reduce((s,x)=>s+x,0),perms=xs=>xs.length?xs.flatMap(x=>perms(xs.filter(v=>v!==x)).map(rest=>[x,...rest])):[[]];
function fixture(name,base){
 const file='examples/'+name+'/'+base+'.enet',raw=JSON.parse(read(file)),config='examples/'+name+'.json';
 const {isolation:v}=JSON.parse(read(config));
 const result=S.run(raw,{isolation:v},D),c=result.analysis.circuit,t=result.preflight.isolation;
 const pins=new Map(),edges=[];
 for(const x of Object.values(raw.components)){
  const d=x.props.Designator,nn=Object.entries(x.pinInfoMap).map(([k,p])=>[d+'.'+(p.number||k),p.net]).sort();
  for(const [pin,n] of nn)pins.set(pin,n);
  if(!/^R\d+$/.test(d))continue;
  const text=x.props.Value.toLowerCase(),r=text.endsWith('k')?+text.slice(0,-1)*1000:+text;
  assert(r>0&&nn.length===2);edges.push([nn[0][1],nn[1][1],r]);
 }
 assert.equal(edges.length,t.network.edges.length);
 for(const p of t.network.points){assert.equal(pins.get(p.red),p.from);assert.equal(pins.get(p.black),p.to)}
 return {name,file,config,raw,v,c,t,edges,pins,sourceSHA256:hash(read(file)),configSHA256:hash(read(config))};
}
function oracle(edges,from,ref,src,low,p=null,meterOhm=0){
 const a=p?[...edges,[p.from,p.to,meterOhm]]:edges;
 const fixed=new Map([[from,src],[ref,0],...low.map(n=>[n,0])]);
 const nodes=[...new Set(a.flatMap(([s,d])=>[s,d]))].filter(k=>!fixed.has(k));
 const n=nodes.length,A=nodes.map(()=>Array(n+1).fill(0));
 for(const [j,k,r] of a)for(const [i,b] of [[j,k],[k,j]]){
  const row=nodes.indexOf(i);if(row<0)continue;
  A[row][row]+=1/r;
  if(fixed.has(b))A[row][n]+=fixed.get(b)/r;
  else A[row][nodes.indexOf(b)]-=1/r;
 }
 for(let k=0;k<n;k++){
  let pivot=k;
  for(let i=k+1;i<n;i++)if(Math.abs(A[i][k])>Math.abs(A[pivot][k]))pivot=i;
  [A[k],A[pivot]]=[A[pivot],A[k]];
  assert(Math.abs(A[k][k])>1e-16);
  for(let i=k+1;i<n;i++){
   const f=A[i][k]/A[k][k];for(let j=k;j<=n;j++)A[i][j]-=f*A[k][j];
  }
 }
 for(let i=n-1;i>=0;i--){
  let b=A[i][n];for(let j=i+1;j<n;j++)b-=A[i][j]*fixed.get(nodes[j]);
  fixed.set(nodes[i],b/A[i][i]);
 }
 const ua=sum(a.map(([j,k,r])=>j===from?(src-fixed.get(k))/r:k===from?(src-fixed.get(j))/r:0))*1e6;
 return {ua,mv:p?(fixed.get(p.from)-fixed.get(p.to))*1000:null};
}
const empty=()=>({lo:Infinity,hi:-Infinity}),add=(q,x)=>{q.lo=Math.min(q.lo,x);q.hi=Math.max(q.hi,x)};
const bound=(a,b)=>{close(a.lo,b.lo);close(a.hi,b.hi)};
function verifyCorners(z){
 const {c,v,edges}=z;
 const model={...v,origin:'plan'};for(const key of ['totalUA','currentErrorUA','otherUA'])delete model[key];
 const t=I.run(c,model);
 let solves=0,boxes=0;
 for(const s of t.remaining){
  const low=t.sites.filter((_,i)=>s.code[i]).map(q=>q.net);
  const amp=empty(),points=t.network.points.map(()=>empty());
  for(let mask=0;mask<2**edges.length;mask++)for(const sign of [-1,1]){
   const a=edges.map(([j,k,r],i)=>[j,k,r*(1+((mask>>i&1)?1:-1)*v.resTolerancePct/100)]);
   const voltage=v.sourceV+sign*v.sourceErrorMV/1000;
   add(amp,oracle(a,v.from,v.ref,voltage,low).ua);solves++;
   for(const p of t.network.points)for(const d of [-1,1]){
    const meter=v.meterMOhm*1e6*(1+d*v.meterTolerancePct/100);
    add(points[p.index],oracle(a,v.from,v.ref,voltage,low,p,meter).mv);solves++;
   }
  }
  bound(s.load,amp);boxes++;
  for(let i=0;i<points.length;i++){bound(s.mv[i],points[i]);boxes++}
 }
 return {states:t.count,pins:z.pins.size,points:t.network.points.length,referenceSolves:solves,intervalsMatched:boxes,engineSolves:t.solves};
}
function simulate(z,nets,mask,order){
 const {c,v,edges}=z,low=nets.filter((_,i)=>mask>>i&1),readings=[];
 const truth=new Set(low),conf={...v,origin:'scenario',readings};
 // For the twin circuit include a known synthetic offset inside the declared
 // background range. The keypad has no current reading at all.
 if(v.totalUA!==undefined)conf.totalUA=Math.round(oracle(edges,v.from,v.ref,v.sourceV,low).ua+2);
 let trial=I.run(c,conf);
 const match=s=>s.code.every((bit,i)=>bit===Number(truth.has(trial.sites[i].net)));
 const before=trial.remaining.length,plan=[],steps=()=>trial.remaining.length;
 while(steps()>1){
  const k=order?.[plan.length],p=k?trial.network.points.find(q=>q.key==='node:'+k):trial.choice.next;
  assert(p&&plan.length<nets.length,'没有可用的测点');
  const mv=+oracle(edges,v.from,v.ref,v.sourceV,low,p,v.meterMOhm*1e6).mv.toFixed(1);
  readings.push({point:p.key,mv});trial=I.run(c,conf);
  assert(trial.remaining.some(match));plan.push({point:p.key,mv,remaining:steps()});
 }
 assert.equal(steps(),1);assert(match(trial.remaining[0]));
 return {low,totalUA:conf.totalUA??null,before,plan};
}
function compare(z,nets,expert){
 const all=order=>Array.from({length:2**nets.length},(_,mask)=>simulate(z,nets,mask,order));
 const stats=results=>{
  const n=results.map(q=>q.plan.length);
  return {cases:n.length,probes:sum(n),mean:sum(n)/n.length,worst:Math.max(...n)};
 };
 const auto=all(null),sharedFirst=all(expert),orders=perms(nets).map(seq=>({seq,...stats(all(seq))}));
 return {circuit:z.name,source:z.file,sourceSHA256:z.sourceSHA256,config:z.config,configSHA256:z.configSHA256,
  crosscheck:verifyCorners(z),automatic:stats(auto),knownTestPointFirst:{seq:expert,...stats(sharedFirst)},orders,examples:auto};
}
function verifyRewires(){
 // New nets/values, a bridge, a finite shunt on one tap and real two-pin
 // measurement. Truth is withheld from I.run until an oracle reading is made.
 let solves=0,covered=0,negatives=0;
 for(let trial=0;trial<72;trial++){
  const v=2.7+trial%10*.12,a='P'+trial,b='Q'+trial,c='M'+trial;
  const base=[['S',a],[a,b],[a,c],[b,'GND'],[c,'GND'],[b,c]];
  const edges=base.map(([j,k],i)=>[j,k,200+((i+1)*3713+trial*2279)%89357]);
  const components=Object.fromEntries(edges.map(([j,k,r],i)=>['x'+i,{props:{Designator:'R'+(i+1),Value:String(r)},
   pinInfoMap:{1:{number:'1',name:'1',net:j},2:{number:'2',name:'2',net:k}}}]));
  const load=10000+100*trial;
  const conf={origin:'plan',sourceV:v,sourceErrorMV:10,resTolerancePct:2,meterMOhm:1+trial%12,meterTolerancePct:1,meterErrorMV:1,
   from:'S',ref:'GND',sites:[{net:b,loads:[{ohm:0},{ohm:load,tol:5}]},{net:c}]};
  const t=S.run({components},{isolation:conf},D).preflight.isolation;
  assert.equal(t.count,6);
  for(const state of t.remaining){
   const varied=edges.map(([j,k,r],i)=>[j,k,r*(1+Math.sin(trial+i)*.0199)]);
   if(state.code[0]===2)varied.push([b,'GND',load*(1+.05*Math.sin(trial))]);
   const low=[b,c].filter((_,i)=>state.code[i]===1);
   const inside=(x,g)=>assert(x>=g.lo-1e-6&&x<=g.hi+1e-6);
   const voltage=v+.0098*Math.cos(trial);
   inside(oracle(varied,'S','GND',voltage,low).ua,state.load);solves++;
   for(const p of t.network.points){
    const mv=oracle(varied,'S','GND',voltage,low,p,conf.meterMOhm*1e6*(1+.009*Math.cos(trial))).mv;
    inside(mv,state.mv[p.index]);solves++;if(mv<-.01)negatives++;
   }
   covered++;
  }
 }
 assert(negatives>0);
 return {bridgeNetworks:72,states:covered,interiorSolves:solves,negativeReadings:negatives};
}
function bench(){
 const keys=compare(fixture('keys','SenseQ'),['K_A','K_B','K_C'],['KEY_ADC','K_A','K_B','K_C']);
 const twin=compare(fixture('twin','SQ02'),['RET_SCL','RET_SDA'],['SCL','SDA']);
 assert(keys.orders.every(a=>a.probes===14&&a.worst===3));
 assert.equal(keys.automatic.probes,8);assert.equal(keys.knownTestPointFirst.probes,8);
 assert(twin.orders.every(a=>a.probes===2));assert.equal(twin.automatic.probes,2);
 return {type:'model-only',physicalBoards:0,operatorTimeMeasured:false,
  conditions:'Nominal, static. 0.1 mV rounding. All return combinations once, early stop with one compatible state. No state passed to the selector. Current on twin only, nearest uA including a 2 uA offset.',
  boards:[keys,twin],bridge:verifyRewires()};
}
if(require.main===module){
 const report=bench();
 if(process.argv[2])fs.writeFileSync(process.argv[2],JSON.stringify(report,null,2)+'\n',{flag:'wx'});
 for(const r of report.boards)console.log(r.circuit,r.crosscheck,'selected',r.automatic.probes,'ordered',r.orders.map(x=>x.probes),'known point',r.knownTestPointFirst.probes);
 console.log('PASS · independent meter stamping, current and voltage endpoints, every contact order, compensated loading and rewired bridges.',report.bridge);
}
module.exports={oracle,bench,fixture};
