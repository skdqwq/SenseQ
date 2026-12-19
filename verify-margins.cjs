'use strict';
// Only publish numerical witnesses from the third-party full example.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const D=require('./senseq.cjs').data(),S=require('./analysis.js'),I=require('./circuit-io.js');
const c=I.parse(fs.readFileSync(process.argv[2],'utf8'));
const runs=[undefined,5,8,9].map(v=>{
 const settings={rails:v==null?{}:{VCC:v},sweepRail:'VCC'};
 const r=S.run(c,settings,D),a=r.analysis,g=a.gates.find(t=>t.id==='U3 第 3 脚偏置');
 assert(g&&Math.abs(a.boundary.min-8/.99)<1e-7);
 if(v===8){assert(g.cornerOnly);assert(Math.abs(g.range.min-3.96)<1e-7)}
 return {vccV:v??null,components:a.circuit.totals.components,role:'U3.3 after D1, relative to GND',mode:a.plan.mode,nominal:v==null?null:g.nominal,min:g.range.min,max:g.range.max,status:g.status,minimumSupply:a.boundary.min,
   tolerances:a.circuit.params.filter(t=>g.path.includes(t.id)).map(t=>[t.id,t.tol,t.source]),boundaryOnly:g.cornerOnly};
});
console.log(JSON.stringify({source:require('./validation/wave-conditions.json').nativeSource,runs},null,2));
