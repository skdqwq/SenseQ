'use strict';
const assert=require('node:assert/strict'),W=require('./current.js'),M=require('./meter.js');
const close=(a,b,eps=1e-8)=>assert(Math.abs(a-b)<=eps*Math.max(1,Math.abs(b)),a+' vs '+b);
const {verify}=require('./verify-meters.cjs');
async function* chunks(s){
 const b=Buffer.from(s);
 for(let i=0;i<b.length;i+=5)yield b.subarray(i,i+5);
}
async function main(){
 const n=verify(require('./validation/meter-results.json'),require('./validation/meter-numpy.json'));
 assert.equal(n,23275976);
 const raw='\uFEFFTimestamp(ms),Current(µA),pin\r\n0,100.0,1\r\n1,2,0\r\n2,0,1';
 const streamed=await W.fromStream('ppk.csv',chunks(raw));
 assert.deepEqual(streamed.report,W.fromText('ppk.csv',raw).report);close(streamed.report.mean,51);
 assert.equal(streamed.synthetic,false);
 const marked='\uFEFF# SenseQ: synthetic\r\n'+raw.slice(1)+'\r\n# SenseQ: real';
 const generated=await W.fromStream('arbitrary.csv',chunks(marked));
 assert.equal(generated.synthetic,true);assert.equal(generated.info.declaredSynthetic,true);
 assert.deepEqual(generated.report,streamed.report);
 assert.equal(W.fromText('other.csv',marked).synthetic,true);
 const saved=JSON.parse(JSON.stringify(W.portable(generated)));
 assert.deepEqual(JSON.parse(JSON.stringify(require('./labbook.js').log(saved))),saved);
 assert(require('./labbook.js').log({...saved,synthetic:false}).synthetic);
 assert(!W.fromText('synthetic.csv','# A note about synthetic data\n'+raw.slice(1)).synthetic);
 assert(W.fromText('x.csv',raw+'\n#SENSEQ: SYNTHETIC\n').synthetic);
 const source='14585A Exported Waveform\r\nSampling Period:2.048E-05\r\nDate:Fri\r\nTime,File1 Instrument A Channel 2 Current Avg\r\n0,1e-5\r\n2.048E-05,0.000030\r\n4.096E-05,5e-9\r\n';
 assert.throws(()=>W.fromText('k.csv',source),/--keysight-s-a/);
 const ks=await W.fromStream('k.csv',chunks(source),null,{keysightSA:true});
 close(ks.report.mean,20);assert(ks.info.assumption);assert.equal(W.portable(ks).info.stepSeconds,.00002048);
 for(const t of [source.replace('Time,','Time,V,'),source.replace('Current Avg','Voltage Avg'),source.replace('4.096E-05','4E-05'),source.replace('Sampling Period:2','Sampling Period:0'),source.replace('Date:','Seconds:')])
  assert.throws(()=>W.fromText('k.csv',t,null,{keysightSA:true}));
 assert.throws(()=>W.fromText('k.csv','Time,Current\n0,1\n1,2',null,{keysightSA:true}));
 assert.throws(()=>W.parse('Time_s,I_MA\n0,1\n1,1'));
 assert.throws(()=>W.parse('time_s,current_uA\n0,"12"\n1,0x2020'));
 assert.throws(()=>M.reader().push('A'.repeat(65537)));
 let seed=201241;
 const random=()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296);
 // Independent small-array oracle with object sorting and overlap integrals.
 for(let k=0;k<160;k++){
   const xs=[];let now=random()*10;
   for(let i=0;i<90+k;i++){
     xs.push({t:now,u:Math.round(random()*(k%2?14:300))+10});
     now+=.01*(1+5*random());
   }
   const r=W.analyze(xs),sorted=xs.slice(0,-1).map(({t,u},i)=>({u,d:xs[i+1].t-t})).sort((a,b)=>a.u-b.u);
   for(const [label,p] of [['p10',.1],['median',.5],['p90',.9]]){
    let a=0;const q=sorted.find(e=>(a+=e.d)>=r.duration*(p-1e-12));close(r[label],q.u);
   }
   const z=r.windows;assert(z&&z.top.length===3);const means=[];
   for(let i=0;i<z.full;i++){
    const a=xs[0].t+z.width*i,b=a+z.width;
    let v=0;
    for(let j=0;j<xs.length-1;j++)v+=xs[j].u*Math.max(0,Math.min(xs[j+1].t,b)-Math.max(xs[j].t,a));
    means.push(v/z.width);
   }
   close(z.top[0].mean,Math.max(...means));
   for(const hi of z.top)close(W.analyze(W.windowed(xs,hi.from,hi.to)).mean,hi.mean);
 }
 const compact=W.parse('time_ms,current_uA\n'+Array.from({length:90001},(_,i)=>i+','+(i%3000<10?12:2)).join('\n'));
 assert(compact.dense);const v=W.analyze(compact);
 close(v.mean,2+10/300);close(v.chargeUAh,v.mean*90/3600);
 const clip=W.windowed(compact,.0005,.0125);close(W.analyze(clip).mean,(12*.0095+2*.0025)/.012);
 close(W.pair(compact,compact,{from:.5,to:80.5}).comparison.delta,0);
 const h=W.analyze(W.parse('time_ms,current_uA\n'+Array.from({length:101},(_,i)=>i+','+(i===40?2000:10)).join('\n')));
 assert.equal(h.kind,'review');assert.equal(h.shortCount,1);assert(h.shortShare>50);close(h.mean,29.9);
 assert.equal(W.analyze(W.parse(W.sample())).windows.top[0].from,1);
 console.log('PASS · 160 independent time-window/quantile checks, large-file clipping and seven saved public traces. No download.');
}
main().catch(e=>{console.error(e);process.exitCode=1});
