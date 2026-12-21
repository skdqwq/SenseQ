'use strict';
// Compare the local gate on identical wording and proposed line numbers.
// These are deliberately constructed edge cases, not model output or a field study.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const current=require('./condition-notes.js'),manifest=require('./validation/notes-1-source.json');
const hash=t=>crypto.createHash('sha256').update(t).digest('hex');
const root=process.argv[2];
if(!root)throw Error('请提供可信的 2.14.0 源码目录，详见 MODEL_TEST.md');
const inputs=Object.entries(manifest.files).map(([file,digest])=>{
 const body=fs.readFileSync(path.resolve(root,file),'utf8').replace(/\r\n/g,'\n');
 assert.equal(hash(body),digest,file);return [file,body];
});
assert.equal(hash(JSON.stringify(inputs)),manifest.implementation);
const older=require(path.resolve(root,'condition-notes.js'));
const b='整板休眠目标 20 µA',m='整板休眠实测 0.30 mA';
const rows=[
 ['未实测',b,'整板休眠未实测 300 uA'],
 ['上界',b,'整板休眠实测上限 300 uA'],
 ['下界',b,'整板休眠实测下限 300 uA'],
 ['仿真',b,'整板休眠仿真实测 300 uA'],
 ['约数',b,'整板休眠实测约 300 uA'],
 ['假设',b,'假设整板休眠实测 300 uA'],
 ['阶段',b,'整板待机实测 300 uA'],
 ['范围',b,'整机休眠实测 300 uA'],
 ['测量点',b,'供电：USB',m],
 ['批次',b,'',m],
 ['样板',b,'【样板二】',m],
 ['固件',b,'固件版本：B',m],
 ['待测',b,'样机尚未实测',m],
 ['演练',b,'# SenseQ: synthetic',m],
 ['局部',b,'传感器休眠实测 300 uA'],
 ['缺单位',b,'整板休眠实测 300'],
 ['峰值',b,'整板休眠实测峰值 300 uA'],
 ['冲突',b,m,'整板休眠实测 320 µA']
];
function propose(parser,note,budget,measured){
 try{return parser.inspect(note,JSON.stringify({budget,measured})).ready}
 catch{return false}
}
const rejected=rows.map(([reason,...lines])=>{
 const note=lines.join('\n'),pick=[1,lines.length];
 const before=propose(older,note,...pick),now=propose(current,note,...pick);
 assert(!now,reason);assert.equal(current.review(note).pairs.length,0);
 return {reason,note,pick,before,now};
});
const control=require('./examples/note-cases.json').map(c=>{
 const {budget,measured}=c.expected,msg=JSON.stringify({budget,measured});
 assert(current.grade(c,msg).pass);assert(older.grade(c,msg).pass);
 return c.id;
});
const batch='【A】\n'+b+'\n'+m+'\n\n【B】\n'+b+'\n整板休眠实测 8000 nA';
const choices=[[2,3],[6,7]],matches=gate=>choices.filter(p=>propose(gate,batch,...p)).length;
assert.equal(matches(older),0);assert.equal(matches(current),2);
assert.deepEqual(current.review(batch).pairs.map(q=>q.gapUA),[280,-12]);
assert(!propose(current,batch,2,7));
const summary={baseline:manifest.commit,task:'fixed source lines, candidate eligibility before mandatory human review',
 invalid:rejected.length,allowedBefore:rejected.filter(x=>x.before).length,allowedNow:rejected.filter(x=>x.now).length,
 control,batch:{note:batch,choices,before:matches(older),now:matches(current),deltaUA:[280,-12]},rejected};
process.stdout.write(JSON.stringify(summary,null,2)+'\n');
