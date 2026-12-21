'use strict';
// Controlled comparison on SQ02. Same terminals, one SCL voltage and the
// same total-current readings. The baseline is told a broad absolute range;
// the alternative is told a bound on background variation. No physical data.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {samples}=require('./assembly-check.cjs'),A=require('./assembly.js');
const {run:mesh}=require('./assembly-delta-bench.cjs');
function panel(count=300,baseline=A){
 const {boards,cases}=samples(),data=boards[1],source=cases.find(s=>s.id==='twin').config;
 const board=engine=>engine.board(data.raw,require('./facts.json'),require('./catalog.json'),data.pcb);
 const b=board(A),prev=board(baseline),branch=A.path(b,'DUT','GND').resistors;
 const actual=id=>branch.find(t=>t.id===id).ohm;
 const r1=actual('R1'),upper=actual('R2'),lower=actual('R3'),meter=source.meterMOhm*1e6;
 const shunt=(a,b)=>a*b/(a+b),target=shunt(upper,meter)/lower;
 // Three installations with the same loaded divider ratio at nominal.
 const variants=[
  {name:'swap',r2:lower,r3:upper},
  {name:'R2',r2:shunt(lower,meter)/target,r3:lower},
  {name:'R3',r2:upper,r3:1/(1/(target*upper)-1/meter)}
 ];
 const seed=1262417;let state=seed;
 const rand=()=>{state=(Math.imul(state,1664525)+1013904223)>>>0;return state/4294967296};
 const pm=()=>2*rand()-1;
 const bins=Object.fromEntries(variants.map(t=>[t.name,{count:0,voltageOnly:0,broadRange:0,paired:0,improved:0,tied:0,worse:0}]));
 const inputs=[];
 const expected=(s,name)=>name==='swap'?s.kind==='swap'&&s.edits.map(t=>t.id).sort().join(',')==='R2,R3':s.ref===name;
 const membership=(r,name,actual)=>{
  const all=r.remaining.concat(r.inverse.estimates).filter(s=>r.pool.includes(s.id));
  const real=all.find(s=>expected(s,name));assert(real,'excluded '+name);
  if(name!=='swap')assert(real.ohm.lo<=actual&&real.ohm.hi>=actual);
  return all;
 };
 const src=()=>source.sourceV+source.sourceErrorMV/1000*pm(),component=ohm=>ohm*(1+source.resTolerancePct/100*pm());
 for(let j=0;j<count;j++){
  const v=variants[j%variants.length],stat=bins[v.name];stat.count++;
  const upper=component(v.r2),lower=component(v.r3),common=component(r1),actual=v.name==='R2'?upper:lower;
  const bottom=shunt(lower,meter*(1+source.meterTolerancePct/100*pm()));
  const mv=1000*src()*bottom/(bottom+upper)+source.meterErrorMV*pm();
  const base=rand()*5000,measure=on=>src()*1e6*(1/common+(on?1/(upper+lower):0))+base+rand()*2+pm();
  const beforeUA=measure(false),duringUA=measure(true),afterUA=measure(false);
  const config=structuredClone(source);config.conditions[0].readings[0].mv=mv;
  config.conditions.push({low:[]});
  const alone=membership(baseline.run(prev,config),v.name,actual);
  const total=val=>({totalUA:val,currentErrorUA:1,otherUA:{lo:0,hi:5002}});
  const old=t=>{
   const q=structuredClone(config);
   Object.assign(q.conditions[0],total(duringUA));Object.assign(q.conditions[1],total(t));
   return membership(baseline.run(prev,q),v.name,actual);
  };
  // Give the old independent model both A readings in two runs, keeping
  // common IDs and overlapping inferred resistance intervals at that ID.
  const first=old(beforeUA),last=old(afterUA);
  const survivors=first.filter(p=>last.some(q=>p.id===q.id&&(p.kind!=='unknown'||p.ohm.lo<=q.ohm.hi&&p.ohm.hi>=q.ohm.lo)));
  assert(survivors.some(x=>expected(x,v.name)));
  const record={a:1,b:0,beforeUA,duringUA,afterUA,errorUA:1,driftUA:2};
  config.comparisons=[record];
  const paired=membership(A.run(b,config),v.name,actual);
  for(const [field,all] of [['voltageOnly',alone],['broadRange',survivors],['paired',paired]])if(all.length===1)stat[field]++;
  stat[paired.length<survivors.length?'improved':paired.length===survivors.length?'tied':'worse']++;
  if(j<3)inputs.push({kind:v.name,mv,...record,baseline:survivors.map(x=>x.label),compared:paired.map(x=>x.label)});
 }
 const sums=Object.fromEntries(Object.keys(bins.swap).map(k=>[k,Object.values(bins).reduce((sum,row)=>sum+row[k],0)]));
 return {seed,variants,bins,sums,inputs};
}
function main(args){
 if(args.length&&(args.length!==2||args[0]!=='--capture'||!args[1].endsWith('.json')))throw Error('node verify-delta.cjs [--capture 新路径.json]');
 if(args.length&&fs.existsSync(args[1]))throw Error('不覆盖旧记录。');
 const result={format:'senseq-delta-1',method:'Synthetic SQ02 panel and independent bridge currents. No physical readings. See DIFFERENTIAL.md.',
  bridges:mesh(1000),sameVoltage:panel(300)};
 if(args.length)fs.writeFileSync(args[1],JSON.stringify(result,null,1)+'\n',{flag:'wx'});
 else assert.deepEqual(result,JSON.parse(fs.readFileSync(path.join(__dirname,'validation/delta-2.17.0.json'),'utf8')));
 console.log('PASS independent cases',result.bridges);
 console.log('PASS SQ02 controlled comparison',result.sameVoltage.sums);
}
if(require.main===module)main(process.argv.slice(2));
module.exports={panel};
