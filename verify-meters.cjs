'use strict';
// Independent instrument regressions. Only --download fetches public files.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const {pipeline}=require('node:stream/promises'),{Readable}=require('node:stream');
const specs=require('./validation/meter-inputs.json'),W=require('./current.js');
const sha=async file=>{
 const hash=crypto.createHash('sha256');
 for await(const b of fs.createReadStream(file))hash.update(b);
 return hash.digest('hex');
};
const equal=(x,y,t=1e-10)=>assert(Number.isFinite(x)&&Number.isFinite(y)&&Math.abs(x-y)<=t*Math.max(1,Math.abs(y)),x+' != '+y);
async function input(s,folder,download){
 const name=path.basename(s.path),file=path.join(folder,name);
 if(!fs.existsSync(file)&&download){
   fs.mkdirSync(folder,{recursive:true});
   const url='https://raw.githubusercontent.com/'+specs.repository+'/'+specs.revision+'/'+s.path.split('/').map(encodeURIComponent).join('/');
   const r=await fetch(url,{redirect:'error',signal:AbortSignal.timeout(360000)});
   if(!r.ok||!r.body)throw Error('下载失败 '+name+' HTTP '+r.status);
   const sub=fs.mkdtempSync(path.join(folder,'download-')),part=path.join(sub,'data.csv');
   await pipeline(Readable.fromWeb(r.body),fs.createWriteStream(part,{flags:'wx'}));
   if(fs.statSync(part).size!==s.bytes||await sha(part)!==s.sha256)throw Error('上游内容与清单不一致');
   fs.copyFileSync(part,file,fs.constants.COPYFILE_EXCL);fs.unlinkSync(part);fs.rmdirSync(sub);
 }
 if(!fs.existsSync(file))throw Error('缺少 '+name+'，先按 METER_DATA.md 下载公开原始文件');
 assert.equal(fs.statSync(file).size,s.bytes);assert.equal(await sha(file),s.sha256);
 return file;
}
function checkValues(report,ref,width){
 assert.equal(report.points,ref.points);
 for(const k of ['mean','duration','chargeUAh','peak','floor'])equal(report[k],ref[k]);
 equal(report.windows.width,width);
 equal(report.windows.top[0].from,ref.maxWindowIndex*width);
 equal(report.windows.top[0].mean,ref.maxWindowMean,1e-8);
}
function slim(q){
 const r=q.report;
 const data={format:q.info.format,assumption:q.info.assumption,windows:r.windows,kind:r.kind,warnings:r.warnings,
   envelope:r.bucket.map(t=>[t.min,t.max])};
 for(const k of ['mean','duration','points','peak','floor','chargeUAh','median','base','threshold','count','edge','shortCount','shortShare'])data[k]=r[k];
 return data;
}
function verify(data,oracle){
 assert.equal(data.revision,specs.revision);assert.equal(oracle.source,specs.revision);assert.equal(data.traces.length,specs.sources.length);
 data.traces.forEach((r,i)=>{
    const expected=oracle.results[i],s=specs.sources[i];
    assert(r.sha256===s.sha256&&expected.sha256===r.sha256&&r.points===s.points);
    checkValues(r,expected,oracle.width);
    assert(r.envelope.length===600&&r.envelope.every(x=>x.every(Number.isFinite)&&x[0]<=x[1]));
    equal(Math.max(...r.envelope.map(x=>x[1])),r.peak);
    equal(Math.min(...r.envelope.map(x=>x[0])),r.floor);
    if(s.format==='14585A')assert(r.assumption);
    assert(r.shortCount>0&&r.kind==='review');
 });
 return data.traces.reduce((s,v)=>s+v.points,0);
}
async function main(args){
 const [mode,folder,out]=args;
 if(mode==='--download'&&folder&&!out){
   for(const s of specs.sources){await input(s,folder,true);console.log('OK',path.basename(s.path))}
   return;
 }
 if(mode==='--check'&&folder&&out&&!fs.existsSync(out)){
   const ref=require('./validation/meter-numpy.json'),data={revision:specs.revision,traces:[]};
   for(const [i,s] of specs.sources.entries()){
     const file=await input(s,folder,false);
     const log=await W.fromStream(path.basename(file),fs.createReadStream(file,{highWaterMark:524288}),null,{keysightSA:s.format==='14585A'});
     assert(!log.synthetic&&log.series.dense);
     const d={sha256:s.sha256,...slim(log)};
     checkValues(d,ref.results[i],ref.width);
     const window=d.windows.top[0],selected=W.analyze(W.windowed(log.series,window.from,window.to));
     equal(selected.mean,window.mean,1e-8);
     console.log('PASS',path.basename(file),d.points,d.mean.toFixed(6),'µA',window.from.toFixed(1)+'–'+window.to.toFixed(1)+' s',d.shortCount+' short segments');
     data.traces.push(d);
   }
   const total=verify(data,ref);
   fs.mkdirSync(path.dirname(path.resolve(out)),{recursive:true});
   const compact={...data,traces:data.traces.map(r=>JSON.stringify(r))};
   fs.writeFileSync(out,'{\n  "revision": '+JSON.stringify(compact.revision)+',\n  "traces": [\n    '+compact.traces.join(',\n    ')+'\n  ]\n}\n',{flag:'wx'});
   console.log('Matched',total,'points including independent NumPy means and highest 100 ms windows.');return;
 }
 if(mode==='--saved'){
  const total=verify(require('./validation/meter-results.json'),require('./validation/meter-numpy.json'));
  console.log('PASS · saved summaries vs NumPy for '+total+' points. No raw files read.');return;
 }
 if(mode&&mode!=='--help')throw Error('参数不完整或输出文件已存在');
 console.log('node verify-meters.cjs --saved\nnode verify-meters.cjs --download refs/meters\nnode verify-meters.cjs --check refs/meters out/meters.json');
}
if(require.main===module)main(process.argv.slice(2)).catch(e=>{console.error(e.stack);process.exitCode=1});
module.exports={verify};
