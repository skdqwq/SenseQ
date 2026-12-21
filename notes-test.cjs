'use strict';
const assert=require('node:assert/strict'),N=require('./condition-notes.js'),cases=require('./examples/note-cases.json');
for(const c of cases){
 const {budget,measured}=c.expected,expected=JSON.stringify({budget,measured});
 for(const msg of [expected,'```json\n'+expected+'\n```',JSON.stringify({measured,budget})]){
  const r=N.inspect(c.note,msg);
  assert.equal(r.ready,!!(budget&&measured));
  assert.equal(r.budgetUA,c.expected.budgetUA);assert.equal(r.measuredUA,c.expected.measuredUA);
  assert(N.grade(c,msg).pass);
  assert.equal(r.fields.budget.quote,c.note.split('\n')[budget-1]);
 }
 assert(!N.grade(c,'{"budget":0,"measured":0}').pass);
 assert(N.prompt(c.note).includes('[1] '));
}
for(const s of ['{"budget":1,"measured":2}','{"budget":3,"measured":3}','{"budget":2,"measured":3}','{"budget":3,"measured":99}','{"budget":0,"budget":3,"measured":2}','{"budget":3,"measured":"2"}','{"budgetUA":15000,"measuredUA":88}','{"budget":3,"measured":2,"ok":true}','[]','not json',{},null])
 assert.throws(()=>N.inspect(cases[0].note,s));
const reply='{"budget":1,"measured":2}';
for(const s of ['整板工作电流 15 mA','传感器休眠目标 1 uA','整板休眠目标 8 ~ 12 uA','整板休眠目标 3 uA 与 2 uA','整板休眠预算 8','整板休眠预算 -1 uA','整板休眠预算 - 2 uA','整板休眠预算 1,000 uA','整板休眠预算 1e-3 mA','整板休眠预算 8 mAh','整板休眠目标 3 mA/V','整板休眠目标 3 uA ± 1','整板休眠预算 50 MA','整板休眠目标 2 uA？','整板关机目标 2 uA','整板休眠目标 1 uA\n整板休眠目标 2 uA'])
 assert.throws(()=>N.inspect(s+'\n整板休眠实测电流 88 uA',reply),undefined,s);
assert.throws(()=>N.inspect('整板待机目标 20 uA\n板子待机实测 230 uA\n板子待机实测 200 uA',reply));
for(const [s,v] of [['0.1 mA',100],['1 μA',1],['10 µA',10],['0.002 A',2000],['1000 nA',1],['0 毫安',0],['300 纳安',0.3],['9微安',9]]){
 const g=N.inspect('整机待机要求 ≤ '+s+'\n整机待机电流读数 0 uA',reply);
 assert.equal(g.budgetUA,v);assert.equal(g.measuredUA,0);
}
assert.throws(()=>N.lines('\n'));assert.throws(()=>N.lines('a\n'.repeat(50)));assert.throws(()=>N.lines('x'.repeat(241)));
console.log('PASS · 3 fixed notes, source lines, current units, unknowns, invalid and conflicting evidence.');
const budget='整板休眠目标 20 µA',measured='整板休眠实测 0.30 mA';
const pair=(s1,s2)=>s1+'\n'+s2;
const deny=note=>{
 const r=N.review(note);
 assert.equal(r.pairs.length,0,note);
 assert.throws(()=>N.inspect(note,JSON.stringify({budget:note.split('\n').findIndex(t=>/目标|预算/.test(t))+1,
  measured:note.split('\n').findLastIndex(t=>/实测/.test(t))+1})),undefined,note);
};
const traps=[
 '未实测 300 uA','实测约 300 uA','实测上限 300 uA','实测不超过 300 uA','实测 ≤ 300 uA','实测 >= 300 uA',
 '实测 0.3 mAh','实测电流 20 ~ 300 uA','实测 300 uA / 3.7V','实测 2e-5 A','实测 .3 mA','实测 -1 uA',
 '仿真实测 300 uA','尚未实测 300 uA','实测待确认 300 uA','实测 300 uA？','预计实测 300 uA',
 '峰值实测 300 uA','实测 13.5mA、0.3mA','实测 1 000 uA','上次实测 300 uA','单颗传感器实测 300 uA',
 '实测平均电流为 300 UA','要求实测 300 uA','理论实测 300 uA','推荐实测 300 uA','实测 30 μA/s',
 '尚无实测值 300 uA','实测值 0x10 uA','非实测值 100 uA','实测值 1,234 mA','实测值 300μA （假定）',
 '待机实测 300 uA','实测 123µA/天','实测值 0.3 A ± 1','实测 0.3ｍＡ','实测大约 25 nA','实测为测试数据 333 µA'
];
for(const t of traps)deny(pair(budget,'整板休眠'+t));
for(const t of ['【仿真】','【未打板】\n【固件 A】','模拟数据\n','未实测\n【样机 1】','整板尚未测量。',
 '说明：这组记录作废。','# SenseQ: synthetic\n[板子A]','供电：仿真\n测点：电池端',
 '这些是估计值','实测前','测试条件：非实测','【未投板】','以下为预期结果'])deny(t+'\n'+pair(budget,measured));
for(const t of ['整板待机实测 300 uA','整板深度休眠实测 300 uA','整机休眠实测 300 uA',
 '\n'+measured,'【第二块】\n'+measured,'[B]\n'+measured,'USB 断开\n'+measured,
 '固件版本：2.0\n'+measured,'新的测量位置\n'+measured,'测试板B\n'+measured,
 measured+'\n'+measured, budget+'\n'+measured])deny(pair(budget,t));
let generated=0;
for(const state of ['关机','休眠','深度睡眠','待机','深睡','睡眠'])
 for(const scope of ['整机','板卡','整板','整块电路板'])
  for(const term of ['电流读数','实测电流','测得','量到','表显','平均电流实测值'])
   for(const val of ['0.3 mA','300 μA','300000 nA','0.00030 A','300 微安']){
    const prefix=scope+state,note=pair(prefix+'电流预算 ≤ 20 uA。',prefix+term+'为 '+val);
    const v=N.review(note).pairs;
    assert.equal(v.length,1,note);assert.equal(v[0].gapUA,280,note);
    assert.equal(N.inspect(note,reply).measuredUA,300);generated++;
   }
const report='【A】\r\n'+budget+'\r\n'+measured+'\r\n\r\n[B]\r\n'+budget+'\r\n整板休眠实测 8000 nA\n';
assert.deepEqual(N.review(report).pairs.map(e=>[e.context,e.state,e.gapUA,e.choice]),[
 ['【A】','休眠',280,{budget:2,measured:3}],['[B]','休眠',-12,{budget:6,measured:7}]]);
assert.throws(()=>N.inspect(report,'{"budget":2,"measured":7}'),/不同工况/);
assert.equal(N.inspect(report,'{"budget":6,"measured":7}').measuredUA,8);
assert.equal(N.review(budget+'\n'+measured+'\n整板休眠实测 310 µA').pending.length,1);
assert.equal(N.review(pair(budget,'整板休眠实测 0 nA')).pairs[0].gapUA,-20);
console.log('PASS · '+generated+' controlled unit and wording combinations, '+traps.length+' invalid reading forms, group, device, state, duplicate, synthetic and cross-line checks.');
