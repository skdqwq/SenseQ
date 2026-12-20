'use strict';
// Replay the public cases used in the 2.7 demonstration, without a browser or keys.
const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process');
const assert=require('node:assert/strict'),{createHash}=require('node:crypto');
const root=__dirname,rel=f=>path.relative(root,f).replaceAll('\\','/');
const read=f=>JSON.parse(fs.readFileSync(f,'utf8').replace(/^\uFEFF/,''));
const sha=f=>createHash('sha256').update(fs.readFileSync(f)).digest('hex');
const native=process.argv[2]==='--native';
if(process.argv.length!==(native?3:2))throw Error('用法为 node reproduce-demo.cjs [--native]');
const ex='examples/',board=k=>ex+k+'/SenseQ/SenseQ.eprj3',sample=board('power-off');
const sources=['divider.json','domain.json','power-off.json','timed.cir','timed.json','timer-simulated.cpp','pulse-simulated.csv','post-simulated.csv','power-off/SenseQ.enet'].map(x=>ex+x);
for(const name of ['power-off','domain-host','domain-local']){
 const dir=path.join(root,ex,name,'SenseQ');
 for(const entry of fs.readdirSync(dir,{recursive:true,withFileTypes:true})){
  if(entry.isFile())sources.push(rel(path.join(entry.parentPath,entry.name)));
 }
}
const hashes=()=>Object.fromEntries(sources.sort().map(f=>[f,sha(path.join(root,f))]));
const inputs=hashes(),log=[];
const base=path.join(root,'build');fs.mkdirSync(base,{recursive:true});
const dir=fs.mkdtempSync(path.join(base,'demo-replay-'));
console.log('本次目录',rel(dir));
const cli=(name,args)=>{
 const q=cp.spawnSync(process.execPath,[name,...args],{cwd:root,encoding:'utf8',windowsHide:true,timeout:native?300000:45000});
 if(q.error)throw q.error;
 if(q.status!==0)throw Error(q.stderr||q.stdout||name+' 运行失败');
 return q.stdout;
};
const close=(x,y,err=.00001)=>assert.ok(Number.isFinite(x)&&Math.abs(x-y)<err,JSON.stringify({actual:x,expected:y}));
function run(id,title,src,config,args,verify){
 const target=path.join(dir,id),params=[src,rel(target+'.html'),'--config',config,...args,'--markdown'];
 cli('senseq.cjs',params);
 const report=read(target+'.json');
 for(const ext of ['html','json','md'])assert(fs.statSync(target+'.'+ext).size>0);
 const result=verify(report);
 log.push({id,title,params,result});
 console.log('通过',id,title,result);
}
const check=JSON.parse(cli('project-check.cjs',[sample,'--netlist',ex+'power-off/SenseQ.enet']));
assert.equal(check.match,true);assert.equal(check.pins,20);assert.equal(check.nets,5);assert.equal(check.parts,8);
const standby=ex+'divider.json',direct=['--project-files'],mode=native?['--locate']:direct;
run('budget','待机预算',sample,standby,direct,r=>{
 const b=r.preflight.standbyPlans[0];assert.equal(r.triage.measured,null);assert(!r.drc);
 assert.deepEqual(b.active,['R31','R32']);assert.equal(b.ohm,30000);close(b.branchUA,4e6/30000);
 close(b.budgetUA,800000/(240*24));close(b.sharePct,96);close(b.stressMarginUA,-77.727276);
 const [q]=b.joint.choices;assert.equal(b.joint.count,1);assert.deepEqual(q.values,[30000,30000]);
 close(q.stressMarginUA,3.080805);close(q.errorMarginMV,.85);
 return '240 天，分压占 96%，高压工况超出 77.73 µA';
});
const custom=read(path.join(root,standby));custom.dividerTrials[0].stmCycles=7.5;
const fast=path.join(dir,'fast-config.json');fs.writeFileSync(fast,JSON.stringify(custom,null,2)+'\n',{flag:'wx'});
run('fast','缩短采样时间',sample,rel(fast),direct,r=>{
 const q=r.preflight.standbyPlans[0].joint;
 assert.equal(q.count,0);assert.deepEqual(q.choices,[]);
 assert.equal(q.sampling.find(x=>x.cycles===28.5).count,1);
 return '7.5 周期无等比候选，28.5 周期有 1 组';
});
run('candidate','内存副本试算',sample,standby,[...direct,'--try-budget','BT22'],r=>{
 assert(r.session.revision.simulated);assert.equal(r.revision.totals.fields,2);assert.equal(r.revision.totals.wires,0);
 const q=r.revision.findings.find(v=>v.kind==='battery');close(q.deltaUA,-4e6/60000);
 close(q.standby.afterMarginUA,3.080805);assert.equal(q.standby.afterDays,245);
 return '4 V 时支路电流减半，4.8 V 工况余下 3.08 µA';
});
function checkMode(r,pins){
 if(!native){assert(!r.drc);return}
 assert(r.drc.passed);assert.equal(r.drc.issues.length,0);assert.equal(r.map.pins.length,pins);
}
run('off','两组假设电位',sample,ex+'power-off.json',mode,r=>{
 checkMode(native?{drc:r.drc,map:r.session.map}:r,20);
 const q=r.preflight.powerOffChecks[0];assert.equal(q.origin,'scenario');assert.equal(q.pairState,'positive');
 close(q.deltaUA.lo,45.248296);close(q.deltaUA.hi,47.780077);
 return '外部净电流前减后，向外取整为 45.248 至 47.781 µA';
});
run('change','两版传感器接线',board('domain-host'),ex+'domain.json',[...mode,'--compare-design',board('domain-local')],r=>{
 checkMode(native?{drc:r.drc,map:r.session.map}:r,27);checkMode(r.session.revision,27);
 assert.equal(r.revision.totals.wires,2);assert.equal(r.revision.counts.reduced,2);
 assert.deepEqual(r.revision.changes.map(t=>[t.part,t.before,t.after]),[['R3.1','VHOST','VSENS'],['R4.1','VHOST','VSENS']]);
 return 'R3.1 和 R4.1 由 VHOST 改接 VSENS'+(native?'，两版原生检查均为 0 条':'，直读未运行原生检查');
});
const signal=['--current',ex+'pulse-simulated.csv','--firmware',ex+'timer-simulated.cpp','--use-current'];
run('wave','合成波形与定时设置',ex+'timed.cir',ex+'timed.json',signal,r=>{
 const x=r.session.log;assert(x.synthetic&&r.session.book.lab);
 close(x.report.mean,300);close(x.report.period,5);assert.equal(x.report.count,4);
 assert.equal(r.triage.items[0].matches[0].line,4);
 return '平均 300 µA，4 段活动，周期 5 s，固件线索在第 4 行';
});
run('after','合成复测',ex+'timed.cir',ex+'timed.json',[...signal,'--compare-current',ex+'post-simulated.csv'],r=>{
 const s=r.session;assert(s.log.synthetic&&s.book.after.synthetic);close(s.book.after.report.mean,10);
 close(s.log.report.mean-s.book.after.report.mean,290);assert(!s.book.sameBoundary&&!s.book.oneChange);
 return '对照均值 10 µA，只比较差值，不推断因果';
});
assert.deepEqual(hashes(),inputs);
const summary={tool:require('./package.json').version,mode:native?'native + direct':'direct',check,inputs,unchanged:true,cases:log};
fs.writeFileSync(path.join(dir,'summary.json'),JSON.stringify(summary,null,2)+'\n',{flag:'wx'});
console.log('已复核',log.length,'项，输入文件未改变。报告目录',rel(dir));
