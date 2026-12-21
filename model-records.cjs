'use strict';
const fs=require('node:fs'),path=require('node:path');
const M=require('./note-model.cjs');
// Only bundle named, versioned records from our public test suite. Never import a user's out/ directory.
function records(legacy=false){
 return ['qwen','mistral','tiny','deepseek'].map(name=>JSON.parse(fs.readFileSync(path.join(__dirname,'validation',legacy?'models':'notes-2.15',name+'.json'),'utf8')));
}
function panel(){
 const raw=records(),data=M.summarize(raw);
 return {...data,cases:M.tests.map(({id,note,expected})=>({id,note,expected})),
  results:data.results.map((e,i)=>({...e,answers:raw[i].runs.map(v=>v.response)}))};
}
module.exports={records,panel};
