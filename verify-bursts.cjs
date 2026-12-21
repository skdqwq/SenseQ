'use strict';
// Rerun on locally supplied CSVs. No downloads, no board measurements here.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const W=require('./current.js'),spec=require('./validation/meter-inputs.json'),prior=require('./validation/meter-results.json');
const close=(x,y)=>assert(Number.isFinite(x)&&Number.isFinite(y)&&Math.abs(x-y)<=1e-8*Math.max(1,Math.abs(y)),x+' vs '+y);
function compare(data,oracle){
 assert.equal(data.revision,spec.revision);assert.equal(oracle.source,spec.revision);assert.equal(oracle.joinMS,2);
 assert.equal(data.traces.length,spec.sources.length);assert.equal(oracle.results.length,data.traces.length);
 let n=0;
 for(const [i,t] of data.traces.entries()){
  const v=prior.traces[i],a=oracle.results[i],b=t.bursts;
  assert(t.sha256===a.sha256&&a.sha256===spec.sources[i].sha256&&v.sha256===a.sha256);
  assert.equal(b.state,'ok');assert.equal(b.joinMS,2);
  assert.equal(b.count,a.counts['2']);assert.equal(a.counts['0'],v.count);
  assert.deepEqual(Object.fromEntries(b.variations.map(x=>[x.ms,x.count])),a.counts);
  close(t.base,a.baseline);close(b.q,a.total);close(b.q,(v.mean-t.base)*v.duration);
  close(b.q,b.bins.reduce((s,q)=>s+q,0));
  close(b.top[0].q,a.largest);close(b.top[0].from,a.at);
  close(t.firstMoment,a.firstMoment);close(t.squared,a.squared);
  close(b.rest.q+b.periods.reduce((s,p)=>s+p.q,0),b.q);
  assert.equal(b.rest.count+b.periods.reduce((s,p)=>s+p.count,0),b.count);
  n+=v.points;
 }
 console.log('PASS ·',n,'samples, independent counts, charges, peak group and moments at common cutoffs.');
 return n;
}
async function run(folder,oraclePath,target){
 if(folder==='--saved'&&!target)return compare(require('./validation/bursts-2.12.0.json'),require('./validation/bursts-numpy.json'));
 if(!target||fs.existsSync(target))throw Error('node verify-bursts.cjs 原始CSV目录 NumPy结果.json 新输出.json，或 --saved');
 const traces=[];
 for(const [i,s] of spec.sources.entries()){
  const file=path.join(folder,path.basename(s.path)),hash=crypto.createHash('sha256');
  for await(const part of fs.createReadStream(file))hash.update(part);
  assert.equal(hash.digest('hex'),s.sha256);
  const a=await W.fromStream(path.basename(file),fs.createReadStream(file,{highWaterMark:524288}),null,{keysightSA:s.format==='14585A'});
  const r=a.report,b=r.bursts,old=prior.traces[i];
  for(const k of ['threshold','mean','base','points','count','shortCount','kind'])assert.equal(r[k],old[k]);
  assert.equal(r.kind,'review');
  const rows=W.groupCSV(a).trim().split('\r\n').slice(1).map(row=>row.split(','));
  assert.equal(rows.length,b.count);
  const firstMoment=rows.reduce((q,c)=>q+Number(c[2])*Number(c[8]),0),squared=rows.reduce((q,c)=>q+Number(c[8])**2,0);
  traces.push({sha256:s.sha256,base:r.base,bursts:b,firstMoment,squared});
  console.log(i+1,r.count,'→',b.count,b.periods.map(p=>(p.period*1000).toFixed(3)+' ms × '+p.count+' groups in '+p.runs+' runs, '+p.ua.toFixed(2)+' µA').join(', '));
 }
 const output={revision:spec.revision,traces};
 compare(output,JSON.parse(fs.readFileSync(oraclePath,'utf8')));
 fs.writeFileSync(target,JSON.stringify(output,null,2)+'\n',{flag:'wx'});
}
if(require.main===module)run(...process.argv.slice(2)).catch(e=>{console.error(e);process.exitCode=1});
module.exports={compare};
