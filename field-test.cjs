'use strict';
// All inputs and human decisions below are fixtures. They do not count as board data.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),cp=require('node:child_process');
const F=require('./field.js'),H=require('./field.cjs');
const init=()=>{fs.mkdirSync(path.join(__dirname,'build'),{recursive:true});return fs.mkdtempSync(path.join(__dirname,'build','field-'))};
const read=x=>JSON.parse(fs.readFileSync(x,'utf8'));
const call=(args,ok=true)=>{
 const p=cp.spawnSync(process.execPath,args,{encoding:'utf8',windowsHide:true,cwd:__dirname,timeout:60000});
 if(ok)assert.equal(p.status,0,p.stderr);else assert.notEqual(p.status,0);
 return p;
};
const testEntry=seal=>({
 format:F.format,sha256:seal.sha256,id:seal.frozen.id,minutes:7.5,afterUA:19,afterErrorUA:2,functional:'pass',reviewedAt:new Date().toISOString(),
 ...Object.fromEntries(Object.keys(F.assertions).map(k=>[k,true])),...Object.fromEntries(Object.keys(F.labels).map(k=>[k,'构造输入，仅测试记录器'])),
 steps:[{action:'R4',reading:'1.055 V',single:true},{action:'R3',reading:'0.6 V',single:false}],
 decisions:seal.frozen.top.map((t,i)=>({rank:t.rank,rating:['falseAlarm','hit','other'][i],reason:'模拟判定 '+i}))
});
function run(){
 const tmp=init(),out=path.join(tmp,'practice');
 call(['field.cjs','--practice',out]);
 const seal=read(path.join(out,'first.json')),raw=fs.readFileSync(path.join(out,'input.json'));
 assert(seal.frozen.practice&&H.checkSeal(raw,seal));
 assert.equal(seal.frozen.top.length,3);assert.equal(seal.frozen.top[0].points[0],'R4.1');
 const entry=testEntry(seal),result=path.join(tmp,'practice-result.json');
 const decimals=structuredClone(seal);
 Object.assign(decimals.frozen,{beforeUA:.4,errorUA:.1,targetUA:.3});
 const edge=F.evaluate(decimals,{...entry,afterUA:.1,afterErrorUA:.2});
 assert(edge.belowBudget);assert.match(edge.conclusion,/未超过/);
 assert(!F.evaluate(seal,entry).eligible);assert.equal(F.summarize([{seal,entry}]).top3Rate,null);
 assert.equal(F.evaluate(seal,entry).rank,2);assert.equal(F.evaluate(seal,entry).multiChange,1);
 assert.throws(()=>F.evaluate(seal,{...entry,minutes:0}));assert.throws(()=>F.evaluate(seal,{...entry,draft:true}));
 assert.throws(()=>F.evaluate(seal,{...entry,afterUA:null}));assert.throws(()=>F.evaluate(seal,{...entry,steps:[]}));
 fs.writeFileSync(result,JSON.stringify(entry));
 assert.match(call(['field.cjs','--score',out,result]).stdout,/不计算命中率/);
 call(['field.cjs','--score',out,result,out,result],false);
 call(['field.cjs','--practice',out],false);
 const swap=structuredClone(seal);swap.frozen.top.reverse();assert.throws(()=>H.checkSeal(raw,swap));
 assert.throws(()=>H.checkSeal(Buffer.concat([raw,Buffer.from(' ')]),seal));
 const changed=JSON.parse(raw);changed.triage.queue.reverse();
 assert.throws(()=>H.planFrom(Buffer.from(JSON.stringify(changed)),'Example',seal.frozen.at));
 const history=JSON.parse(raw);history.session.book.records=[{}];
 assert.throws(()=>H.planFrom(Buffer.from(JSON.stringify(history)),'Example',seal.frozen.at));
 // Simulate a separate unseen topology to exercise the statistics path in memory.
 const simulated=structuredClone(seal);simulated.frozen.practice=false;simulated.frozen.targetUA=20;
 const rows=[{seal:simulated,entry}];
 const test=F.summarize(rows);
 assert.equal(test.top3Rate,1);assert.equal(test.falseAlarms,1);assert.equal(test.first,0);
 assert(!test.rows[0].belowBudget);assert(!F.evaluate(simulated,{...entry,comparable:false}).eligible);
 for(const k of Object.keys(F.assertions))assert(!F.evaluate(simulated,{...entry,[k]:false}).eligible);
 const unknown=structuredClone(entry);unknown.decisions[1].rating='unresolved';assert(!F.evaluate(simulated,unknown).eligible);
 unknown.decisions[1].rating='other';assert.equal(F.summarize([{seal:simulated,entry:unknown}]).top3Rate,0);
 // No matter how many attestation boxes are checked, a saved exercise cannot enter real results.
 const conf=path.join(tmp,'test.json'),report=path.join(tmp,'from-cli.html');
 fs.writeFileSync(conf,JSON.stringify({...require('./examples/standby.json'),measuredUA:320}));
 call(['senseq.cjs','examples/standby.cir',report,'--config',conf]);
 const j=report.replace('.html','.json');
 call(['field.cjs','--freeze',j,'Case_1',path.join(tmp,'kit')]);
 assert(read(path.join(tmp,'kit','first.json')).frozen.practice);
 const f2=path.join(tmp,'timing.html');
 call(['senseq.cjs','examples/timed.cir',f2,'--config','examples/timed.json','--current','examples/pulse-simulated.csv','--firmware','examples/timer-simulated.cpp','--use-current']);
 const fromLog=H.planFrom(fs.readFileSync(f2.replace('.html','.json')),'Case_2',seal.frozen.at);
 assert(fromLog.frozen.practice);assert.equal(fromLog.frozen.top[0].kind,'wave');
 console.log('PASS · freeze, recheck, deduplication, missing evidence and exercise isolation. No physical results.');
}
if(require.main===module)run();
module.exports={init,testEntry};
