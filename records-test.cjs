'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),{records,panel}=require('./model-records.cjs');
const {gradeRecord,summarize,tests}=require('./note-model.cjs');
const result=panel(),runs=records();
assert.equal(result.distinctPassingProviders,2);
assert.equal(result.publisherOrAPIPassed,2);
assert.deepEqual(result.results.map(t=>t.passed),[3,3,2,0]);
assert.equal(summarize([runs[0],runs[0],runs[2]]).distinctPassingProviders,1);
assert.equal(summarize(runs.slice(-2)).distinctPassingProviders,0);
assert.equal(fs.readFileSync('examples/sleep-note.txt','utf8').replaceAll('\r','').trim(),tests[0].note);
for(const mutate of [r=>r.version='other',r=>r.release='2.0',r=>r.implementation='other',r=>r.provider='fake',r=>r.weights.sha256='other',
 r=>r.runtime.flags[0]='changed',r=>r.runs[0].response='{}',r=>r.runs[0].grade.pass=false,r=>r.runs.pop(),r=>r.runs.reverse(),r=>r.runs[1].prompt+='hint',r=>r.runs[2].expected.measured=2]){
 const t=structuredClone(runs[0]);mutate(t);
 assert.throws(()=>gradeRecord(t));
}
const history=records(true),old=summarize(history),src=require('./validation/notes-1-source.json');
assert.equal(old.release,'2.1');assert.equal(result.release,'2.15.0');
assert.equal(old.implementation,src.implementation);
assert.notEqual(result.implementation,old.implementation);
assert.equal(old.taskSHA256,result.taskSHA256);
assert.deepEqual(old.results.map(t=>t.passed),[3,3,2,0]);
assert.deepEqual(runs.map(r=>r.runs.map(x=>x.prompt)),history.map(r=>r.runs.map(x=>x.prompt)));
const mixed=summarize([...history,...runs]);
assert.equal(mixed.release,'mixed');assert.equal(mixed.implementation,null);
assert.equal(mixed.distinctPassingProviders,2);
for(const [a,b] of [[history[0],runs[0]],[runs[0],history[0]]]){
 for(const key of ['release','implementation','taskSHA256']){
  const x=structuredClone(a);x[key]=key==='taskSHA256'?'bad':b[key];assert.throws(()=>gradeRecord(x));
 }
}
console.log('PASS · eight saved inference runs regraded across two code versions, two passing model providers. No new inference or web calls.');
