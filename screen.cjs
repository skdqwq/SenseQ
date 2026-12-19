'use strict';
// Fixed before inspecting the issue comments or their resolution.
// One assumed 3.3 V rail, no GPIO states and no hints about failing components.
const S=require('./analysis.js'),D=require('./senseq.cjs').data(),fs=require('node:fs'),path=require('node:path');
const root=process.argv[2]||'build';
const inputs=require('./validation/screen-inputs.json');
const output=inputs.map(t=>{
 const input=JSON.parse(fs.readFileSync(path.join(root,t.id+'.enet'),'utf8'));
 const settings={rails:{[t.rail]:3.3},meterNet:t.rail};
 const a=S.run(input,settings,D);
 const traces=a.trace.candidates.filter(q=>q.state!=='inactive');
 const ranked=[
   ...traces.filter(q=>['loop','control'].includes(q.state)).map(q=>[q.state,q.key,q.rail,q.best?.enable.net]),
   ...a.power.pads.map(q=>['io',q.key,...q.src,q.io]),
   ...traces.filter(q=>q.state==='bridge').map(q=>[q.state,q.key,q.rail]),
   ...a.power.passive.branches.filter(q=>q.rail===t.rail).map(q=>['passive',q.via,q.ua])];
 return {...t,sourceSHA256:input.sourceSHA256,settings,coverage:a.analysis.circuit.totals,candidates:ranked.length,top:ranked.slice(0,3)};
});
console.log(JSON.stringify({method:'conditional 3.3V; rank control loop > control > input > serial > passive by current; no real measurements; no automatic diagnoses',output},null,2));
