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
 const g=N.inspect('板子待机要求 ≤ '+s+'\n整机待机电流读数 0 uA',reply);
 assert.equal(g.budgetUA,v);assert.equal(g.measuredUA,0);
}
assert.throws(()=>N.lines('\n'));assert.throws(()=>N.lines('a\n'.repeat(50)));assert.throws(()=>N.lines('x'.repeat(241)));
console.log('PASS · 3 fixed notes, source lines, current units, unknowns, invalid and conflicting evidence.');
