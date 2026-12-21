'use strict';
// Read a public acquisition separately from any EDA board. It has a known
// marker trace, but no matching JLCEDA netlist in this test.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const W=require('./current.js'),L=require('./logic.js');
const repository='victorstoica114/energy-profiling',revision='0e1498d2b6c41f44d1ff37b6a3c72993699ad417';
const dir='captures_common160/rp2040/20260911T164516.965859Z_rp2040_001/';
const input={repository,revision,dir,
 csv:{name:'capture.csv',bytes:245522847,sha256:'f0c5f141b1f71c8ce1ba6128a5f5c2df33d0428325639a1fa8693f24c73badeb'},
 reference:{name:'analysis/capture.analysis.json',bytes:31127,sha256:'e23e7ec4faa47300ab4d0ee6355e9822f688bfb57d7a71a7a68e0441a6c1d14f'}};
async function confirm(file,v){
 assert.equal(fs.statSync(file).size,v.bytes);
 const h=crypto.createHash('sha256');for await(const b of fs.createReadStream(file))h.update(b);
 assert.equal(h.digest('hex'),v.sha256,'input digest differs from published capture');
}
async function check(csv,reference,out){
 if(!csv||!reference||!out||fs.existsSync(out))throw Error('node verify-sync.cjs capture.csv capture.analysis.json 新建结果.json');
 await confirm(csv,input.csv);await confirm(reference,input.reference);
 const log=await W.fromStream('capture.csv',fs.createReadStream(csv,{highWaterMark:524288}));
 const windows=[],rules=[{channel:'D0',active:'high'}];
 const stats=L.compute(log.series,log.report,rules,undefined,w=>windows.push(w));
 // Only after extracting every interval from the samples, read the oracle.
 const ref=JSON.parse(fs.readFileSync(reference,'utf8'));
 assert.equal(log.report.points,ref.sample_count);assert.equal(windows.length,ref.runs.length);
 assert.equal(windows.length,12);assert.equal(stats.channels[0].partial,0);
 const errs=windows.map((r,i)=>{
  const a=ref.runs[i];assert.equal(r.start,a.start_sample_inclusive);assert.equal(r.end,a.end_sample_exclusive);
  assert.equal(r.end-r.start,a.sample_count);
  assert(Math.abs(r.mean*1e-6-a.mean_current_A)<1e-10);
  return Math.abs(r.signed*1e-6/a.charge_C-1);
 });
 const peak=Math.max(...errs);assert(peak<1e-9);assert(!log.synthetic&&log.report.kind==='review'&&log.report.floor<0);
 const data={input,scope:'D0 high intervals on a published RP2040 measurement. No board mapping, inferred workload or physical diagnosis.',
  convention:'Right-open, signed integral of all active samples, no subtraction or guard. Last sample is the endpoint.',
  points:log.report.points,windows:windows.length,exactStartsAndEnds:windows.length,peakRelativeChargeDifference:peak,
  fullTraceQuality:log.report.kind,negativeCurrent:log.report.floor<0};
 fs.mkdirSync(path.dirname(path.resolve(out)),{recursive:true});fs.writeFileSync(out,JSON.stringify(data,null,2)+'\n',{flag:'wx'});
 console.log('PASS ·',data.points,'points,',data.windows,'D0 intervals, max. relative charge difference',peak);
}
if(require.main===module)check(...process.argv.slice(2)).catch(e=>{console.error(e.message);process.exitCode=1});
module.exports={input,check};
