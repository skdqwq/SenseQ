'use strict';
// Run the CLI with ordinary files. Only the independent forward calculation
// sees the injected resistors. Validate the reports, not console messages.
const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process');
const assert=require('node:assert/strict'),{createHash}=require('node:crypto');
const root=__dirname,{fixture,oracle}=require('./isolation-bench.cjs');
const native=process.argv[2]==='--native';
if(process.argv.length!==(native?3:2))throw Error('用法为 node reproduce-load.cjs [--native]');
const z=fixture('twin','SQ02'),power='examples/power-off/SenseQ.enet',okapi='examples/okapi.enet';
const proj=f=>f.replace(/\/([^/]+)\.enet$/,'/$1/$1.eprj3');
const abs=f=>path.join(root,f),rel=f=>path.relative(root,f).split(path.sep).join('/');
const inputs=[z.file,z.config,power,okapi];
for(const f of [z.file,power]){
 const dir=path.dirname(abs(proj(f)));
 for(const d of fs.readdirSync(dir,{withFileTypes:true,recursive:true})){
  if(d.isFile())inputs.push(rel(path.join(d.parentPath,d.name)));
 }
}
const hashes=()=>Object.fromEntries(inputs.slice().sort().map(f=>[f,createHash('sha256').update(fs.readFileSync(abs(f))).digest('hex')]));
const before=hashes(),runs=[];
fs.mkdirSync(abs('build'),{recursive:true});
const output=fs.mkdtempSync(abs('build/load-replay-'));
const readout=(id,input,extra)=>{
 const stem=path.join(output,id),args=[input,rel(stem+'.html'),...extra.map(String),'--markdown'];
 if(input.endsWith('.eprj3'))args.push('--locate');
 cp.execFileSync(process.execPath,['senseq.cjs',...args],{cwd:root,encoding:'utf8',windowsHide:true,timeout:180000,stdio:['ignore','pipe','inherit']});
 for(const ext of ['html','json','md'])assert(fs.statSync(stem+'.'+ext).size>0);
 const q=JSON.parse(fs.readFileSync(stem+'.json','utf8')),t=q.preflight.isolation;
 assert(['scenario','plan'].includes(t.origin));
 if(input.endsWith('.eprj3')){
  assert(q.drc?.passed);const pins=q.session.map?.pins;
  assert(pins?.length);
  for(const probe of t.network.points)for(const point of [probe.red,probe.black])
   assert(pins.some(p=>p.id+'.'+p.no===point),'missing mapped pin '+point);
 }
 const r={id,args,origin:t.origin,components:q.coverage.components,from:t.network.from,ref:t.network.ref,count:t.count,
  after:t.remaining.length,split:t.split?.remaining.length,next:t.choice.next?.key||t.verify?.key||t.split?.choice?.next?.key,
  result:t.remaining.length===1?t.remaining[0].label:t.split?.remaining.length===1?t.split.remaining[0].label:undefined};
 runs.push(r);
 console.log(id,r.count+' → '+r.after+(r.split!=null?'，分支假设 '+r.split:''),r.result||r.next||t.status);
 return t;
};
const contains=(q,site,r)=>q.site===site&&q.resistance.some(b=>b.lo<=r&&(b.hi===null||b.hi>=r));
function simulate(second){
 const tag=second?'two':'one';
 const edges=z.edges.concat([['RET_SCL','GND',39200]]);
 if(second)edges.push(['RET_SDA','GND',220000]);
 const sense=probe=>oracle(edges,'DUT','GND',3.3,[],probe,1e7);
 // Fixed 2 µA unrelated background. Give the CLI only its enclosing interval.
 const total=+(sense().ua+2).toFixed(2),args=['--find-load','DUT','GND','3.3','--trial-current',total,0.5,1.5,2.5];
 const stop=second?3:2;
 for(let i=0;i<=stop;i++){
  const t=readout(tag+'-'+i,z.file,args);
  assert.equal(t.count,5);assert.equal(t.origin,'scenario');
  if(i===0)assert.equal(t.remaining.length,4);
  if(i===1){assert.equal(t.remaining.length,1);assert.equal(t.remaining[0].site,second?'SCL':'RET_SCL');assert(t.verify)}
  if(i===2&&second){assert.equal(t.status,'conflict');assert.equal(t.split.remaining.length,2)}
  if(i===stop){
   const loads=second?t.split.remaining[0].loads:t.remaining;
   assert.equal(second?t.split.remaining.length:t.remaining.length,1);
   assert(loads.some(r=>contains(r,'RET_SCL',39200)));
   if(second)assert(loads.some(r=>contains(r,'RET_SDA',220000)));
   if(native&&second)assert.deepEqual(readout('native-two',proj(z.file),args),t);
   return;
  }
  const p=t.choice.next||t.network.points.find(q=>q.key===t.verify?.key)||t.split?.choice?.next;
  assert(p);assert.equal(z.pins.get(p.red),p.from);assert.equal(z.pins.get(p.black),p.to);
  args.push('--trial-voltage',p.key,+sense(p).mv.toFixed(2));
 }
}
simulate(false);simulate(true);
const config=['--find-load','CELL_IN','GND','3.7'];
const plan=readout('power',power,config);
assert.equal(plan.origin,'plan');assert.equal(plan.history.length,0);
const d=plan.detection.find(t=>t.site==='MONITOR');
assert.equal(d.red,'J28.1');assert.equal(d.black,'J28.2');assert(d.below>297100&&d.below<297110);
if(native)assert.deepEqual(readout('native-power',proj(power),config),plan);
const external=readout('okapi',okapi,['--find-load','3V3_CORE','GND','3.3','--trial-current',35,1,4,6]);
assert.equal(external.count,16);assert.equal(external.remaining.length,11);
assert.equal(external.choice.next.key,'node:!LED_EN');
assert.deepEqual(hashes(),before);
const result={version:require('./package.json').version,method:'Design and generated readings only. No bench observations.',
 native,sourceSHA256:before,inputsUnchanged:true,runs};
fs.writeFileSync(path.join(output,'replay.json'),JSON.stringify(result,null,2)+'\n',{flag:'wx'});
fs.writeFileSync(path.join(output,'README.md'),['# SenseQ 反推复现','','全部为设计推演或合成输入。无实物测量。','',
 '单处样例和两处反例均由正向计算产生读数。只有复算脚本知道注入位置和阻值。先看 one-0，再看 two-1 的错误单解如何被下一步推翻。power 没有读数。okapi 只验证能保留多个候选。','',
 ...runs.map(q=>'- ['+q.id+']('+q.id+'.html)　'+q.count+' → '+q.after+(q.split!=null?'，分支假设余 '+q.split+' 组':'')+'　'+(q.result||q.next||'')),'',
 '各步所用输入、完整命令参数和源文件摘要见 [replay.json](replay.json)。'].join('\n'),{flag:'wx'});
console.log('PASS ·',runs.length,'reports. Design or synthetic values only.',rel(output));
