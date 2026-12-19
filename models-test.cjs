'use strict';
const assert=require('node:assert/strict'),{providers,send,summary,request,rev}=require('./models.cjs'),{task,score,expected}=require('./model-eval.js');
const key='test-only-XXXXXXXXXXXXXXXX',idmodel='synthetic-test-v1';
(async()=>{
 const list=[];assert.equal(new Set(providers.map(p=>p.id)).size,10);
 for(const p of providers){
  let called=0;
  const test=await send(p.id,idmodel,key,{workspace:'example',fetchImpl:async(url,opts)=>{
   called++;const body=JSON.parse(opts.body);assert.equal(opts.headers.Authorization,'Bearer '+key);assert.equal(opts.redirect,'error');
   assert.equal(opts.method,'POST');assert(url.startsWith('https://'));assert(!url.includes(key));assert.equal(body.model,idmodel);
   assert.equal(body.messages?.[0]?.content||body.input,task);
   if(p.protocol==='responses')assert.equal(body.store,false);
   if(p.protocol==='messages')assert(opts.headers['anthropic-version']);
   assert(!opts.body.includes(key));
   const t=JSON.stringify(expected),b=p.protocol==='responses'?{output:[{type:'message',content:[{type:'output_text',text:t}]}]}:p.protocol==='messages'?{content:[{type:'text',text:t}]}:{choices:[{message:{content:t}}]};
   return new Response(JSON.stringify({...b,model:idmodel}),{status:200});
  }});
  assert.equal(called,1);assert(test.grade.pass);assert(!JSON.stringify(test).includes(key));assert.equal(test.mode,'fixture');
  list.push(test);assert.throws(()=>request(p.id,idmodel,null));assert.throws(()=>request(p.id,'',key));
  await assert.rejects(send(p.id,idmodel,key,{workspace:'example',fetchImpl:async()=>new Response('denied',{status:403})}));
  console.log(p.id+' · 模拟接口正常，未联网');
 }
 assert.equal(summary(list).sameTaskLiveVendors,0);
 for(let [group,k,v] of [['A','value',3.3],['B','evidence',['R3','R4','R5']],['C','value',4],['D','value',3.3],['A','unit','mV'],['D','status','ok']]){
  const t=structuredClone(expected);t[group][k]=v;assert(!score(t).pass)
 }
 assert(!score('invalid JSON').pass);assert(!score([]).pass);assert(!score(null).pass);assert(!score({}).pass);
 const fake={...list[0],mode:'live'};assert.equal(summary([fake,fake,{...fake,provider:'google',taskSHA256:'wrong'}]).sameTaskLiveVendors,1);
 assert.throws(()=>request('qwen','dummy',key,'a.invalid'));assert.throws(()=>request('fake','demo',key));
 console.log('任务摘要',rev);console.log('PASS 10 家适配的本地模拟测试。没有外部 API 实测，未计入实测厂商。');
})().catch(e=>{console.error(e);process.exitCode=1});
