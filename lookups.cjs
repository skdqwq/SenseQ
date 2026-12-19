'use strict';
const {isolated}=require('./cli.cjs'),fs=require('node:fs');
function query(codes) {
 const safe=[...new Set(codes.map(k=>String(k).trim().toUpperCase()))].filter(s=>/^C[1-9]\d{1,10}$/.test(s));
 if(!safe.length)return [];
 const result=isolated(null,run=>{
  let all=[];
  for(let i=0;i<safe.length;i+=14){
   const list=run('lookup.js',{codes:safe.slice(i,i+14)});
   if(!Array.isArray(list))throw Error('系统库响应不完整');
   all.push(...list);
  }
  return all;
 });
 return result;
}
if(require.main===module){
 const [dest,...terms]=process.argv.slice(2);
 if(!dest||!terms.length)throw Error('node lookups.cjs catalog.json C92489 C2877852');
 const records=query(terms);fs.writeFileSync(dest,JSON.stringify(records,null,2)+'\n');
 console.table(records.map(({code,mpn,pkg,datasheet,state})=>({code,mpn,pkg,state,url:!!datasheet})));
}
module.exports={query};
