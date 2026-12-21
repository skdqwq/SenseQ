'use strict';
// Optional adapter. Built-in CLI and HTML never start it or send notes to a service.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),cp=require('node:child_process');
const {createHash}=require('node:crypto'),{isDeepStrictEqual:equal}=require('node:util');
const N=require('./condition-notes.js'),cases=require('./examples/note-cases.json'),models=require('./note-models.json'),http=require('./models.cjs');
const digest=x=>createHash('sha256').update(x).digest('hex');
const tests=cases.map(c=>({...c,prompt:N.prompt(c.note)}));
const taskSHA256=digest(JSON.stringify(tests));
const grammar='root ::= "{" ws "\\"budget\\"" ws ":" ws num ws "," ws "\\"measured\\"" ws ":" ws num ws "}"\nnum ::= "0" | [1-9] [0-9]?\nws ::= [ \\t\\n]{0,3}';
const flags=['-t','5','-ngl','0','-c','4096','-n','96','--temp','0','--seed','17','--no-warmup','--no-conversation','--no-escape','--color','off','--no-perf','--no-display-prompt','--grammar',grammar];
const workload=['condition-notes.js','note-model.cjs','models.cjs','providers.json','note-models.json','examples/note-cases.json'];
const implementation=digest(JSON.stringify(workload.map(f=>[f,fs.readFileSync(path.join(__dirname,f),'utf8').replace(/\r\n/g,'\n')])));
const release='2.15.0';
// The 2.1 observations stay bound to their original code digest. They
// may be regraded against the same prompt and the stricter evidence gate.
const original=require('./validation/notes-1-source.json');
if(original.implementation!=='ab13ddc426fde26ef42a4ea5a2e477d66cfa6ab1bb1d0d91765ca2ce557db47b'||
 original.taskSHA256!==taskSHA256||original.release!=='2.1')throw Error('原始模型任务或归档信息不一致');
function wrap(template,p){
 if(template==='qwen')return '<|im_start|>user\n'+p+'<|im_end|>\n<|im_start|>assistant\n<think>\n\n</think>\n\n';
 if(template==='mistral')return '[INST]'+p+'[/INST]';
 if(template==='deepseek')return '<｜User｜>'+p+'<｜Assistant｜><think>\n\n</think>\n\n';
 throw Error('未支持此对话格式');
}
async function fileDigest(f){
 const h=createHash('sha256');
 for await(const chunk of fs.createReadStream(f))h.update(chunk);
 return h.digest('hex');
}
function config(id){
 if(!Object.hasOwn(models,id))throw Error('未知本地模型，请先查看 --list');
 return models[id];
}
function run(bin,argv){
 const r=cp.spawnSync(bin,argv,{encoding:'utf8',windowsHide:true,timeout:240000,maxBuffer:12*1024*1024});
 if(r.error||r.status!==0)throw Error('无法完成本地推理，请检查 LLAMA_COMPLETION、模型和内存。退出状态 '+String(r.status));
 return r;
}
async function local(id,modelPath){
 const m=config(id),model=path.resolve(modelPath||m.filename);
 if(!fs.existsSync(model)||fs.statSync(model).size!==m.bytes||await fileDigest(model)!==m.sha256)throw Error('权重文件未找到或与 note-models.json 校验值不符');
 const bin=process.env.LLAMA_COMPLETION||'llama-completion';
 const v=run(bin,['--version']),version=(v.stderr+'\n'+v.stdout).match(/^version:\s*([^\r\n]+)/mi)?.[1];
 if(!version)throw Error('缺少推理程序版本');
 const info={mode:'local-gguf',id,provider:m.provider,reportedModel:m.name,weights:m,runtime:{name:'llama-completion',version,flags,template:wrap(m.template,'{USER_INPUT}')}};
 const infer=p=>{
  // Keep private notes out of process command lines and shell history.
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'senseq-prompt-')),f=path.join(dir,'input.txt');
  try{
   fs.writeFileSync(f,wrap(m.template,p),{flag:'wx',mode:0o600});
   const result=run(bin,['-m',model,...flags,'-f',f]);
   return result.stdout.replace(/<think>[\s\S]*?(?:<\/think>|$)/gi,'').replace(/\s*\[end of text\]\s*$/i,'').trim();
  }finally{if(fs.existsSync(f))fs.unlinkSync(f);fs.rmdirSync(dir)}
 };
 return {info,infer};
}
function remote(id,model){
 const p=http.providers.find(v=>v.id===id);
 if(!p)throw Error('未知模型服务');
 const info={mode:'provider-api',id,provider:id,requestedModel:model,reportedModel:'',protocol:p.protocol};
 return {info,infer:async task=>{
  const r=await http.send(id,model,process.env[p.env],{task,workspace:process.env.DASHSCOPE_WORKSPACE});
  if(!r.reportedModel||info.reportedModel&&info.reportedModel!==r.reportedModel)throw Error('服务未报告一致的模型版本');
  info.reportedModel=r.reportedModel;
  return r.response;
 }};
}
function gradeRecord(rec){
 const exact=rec?.release===release&&rec.implementation===implementation;
 const historical=rec?.release===original.release&&rec.implementation===original.implementation;
 if(!rec||(!exact&&!historical)||rec.version!==N.version||rec.taskSHA256!==taskSHA256||!Array.isArray(rec.runs)||rec.runs.length!==tests.length)throw Error('作品、任务、代码或样本数量不一致');
 const {mode,id,provider,reportedModel,runtime}=rec;
 if(typeof reportedModel!=='string'||!reportedModel.trim()||!Number.isFinite(Date.parse(rec.measuredAt)))throw Error('缺少模型版本或实测时间');
 if(mode==='local-gguf'){
  const m=config(id);
  if(m.name!==reportedModel||m.provider!==provider||!equal(rec.weights,m)||runtime?.name!=='llama-completion'||!runtime.version||!equal(runtime.flags,flags)||runtime.template!==wrap(m.template,'{USER_INPUT}'))throw Error('模型权重、模板或参数记录不匹配');
 }else if(mode!=='provider-api'||id!==provider||!rec.requestedModel||!http.providers.some(p=>p.id===provider&&p.protocol===rec.protocol))throw Error('缺少可核对的调用说明');
 const rows=tests.map((item,i)=>{
  const r=rec.runs[i];
  if(!r||r.id!==item.id||r.input!==item.note||!equal(r.expected,item.expected)||r.prompt!==item.prompt||typeof r.response!=='string'||!Number.isInteger(r.elapsedMs)||r.elapsedMs<0)throw Error('样例、提示或预期结果不一致');
  const g=N.grade(item,r.response);
  if(!equal(g,r.grade))throw Error('保存分数与回复重新计算结果不一致');
  return {id:r.id,...g};
 });
 return {id,release:rec.release,implementation:rec.implementation,mode,provider,reportedModel,source:rec.weights?.source||'provider-api',passed:rows.filter(r=>r.pass).length,total:rows.length,pass:rows.every(r=>r.pass),rows};
}
function summarize(recs){
 const results=recs.map(gradeRecord);
 const distinct=list=>new Set(list.filter(t=>t.pass).map(t=>t.provider)).size;
 const releases=new Set(recs.map(r=>r.release)),single=releases.size===1;
 return {release:single?recs[0].release:'mixed',version:N.version,taskSHA256,
  implementation:single?recs[0].implementation:null,distinctPassingProviders:distinct(results),publisherOrAPIPassed:distinct(results.filter(t=>t.source!=='community-quantization')),results};
}
function ensureNew(out){if(!out||fs.existsSync(out))throw Error('请指定新的结果文件名，已有文件不会被覆盖')}
function save(out,data){
 ensureNew(out);fs.mkdirSync(path.dirname(path.resolve(out)),{recursive:true});
 fs.writeFileSync(out,JSON.stringify(data,null,2)+'\n',{flag:'wx'});
}
async function bench(adapter,out){
 const {info,infer}=adapter,measuredAt=new Date().toISOString(),runs=[];
 for(const c of tests){
  const start=Date.now(),response=await infer(c.prompt),elapsedMs=Date.now()-start;
  const grade=N.grade(c,response);
  runs.push({id:c.id,input:c.note,prompt:c.prompt,expected:c.expected,response,elapsedMs,grade});
  console.log(c.id,grade.pass?'PASS':'FAIL',elapsedMs+' ms',grade.error||'');
 }
 const record={release,version:N.version,implementation,taskSHA256,measuredAt,...info,runs};
 const result=gradeRecord(record);
 save(out,record);console.log(result.provider,result.reportedModel,result.passed+'/'+result.total);
 if(!result.pass)process.exitCode=2;
}
const read=f=>JSON.parse(fs.readFileSync(f,'utf8').replace(/^\uFEFF/,''));
async function main(args){
 const [action,id,weights,out,file]=args;
 if(action==='--scan'){
  if(args.length!==2||!id||fs.statSync(id).size>12000)throw Error('请提供一份本地 UTF-8 测试记录');
  const note=fs.readFileSync(id,'utf8'),r=N.review(note);
  const cases=r.pairs.map(v=>({group:v.group,state:v.state,targetLine:v.budget.line,readingLine:v.measured.line,
   budgetUA:v.budget.valueUA,measuredUA:v.measured.valueUA,gapUA:v.gapUA}));
  const blocked=r.pending.map(({group,state,lines,reason})=>({group,state,lines,reason}));
  console.log(JSON.stringify({version:N.version,source:'local-rules',cases,blocked,ignored:r.ignored,synthetic:r.synthetic},null,2));return;
 }
 if(action==='--list')return console.table(Object.entries(models).map(([id,m])=>({id,model:m.name,source:m.source,filename:m.filename})));
 if(action==='--verify'){
  const inputs=args.slice(1);
  if(!inputs.length){
   const dir=path.join(__dirname,'validation','notes-2.15');
   inputs.push(...fs.readdirSync(dir).filter(n=>n.endsWith('.json')).sort().map(n=>path.join(dir,n)));
  }
  if(!inputs.length)throw Error('没有可复核记录');
  const s=summarize(inputs.map(read));
  console.log('作品版本',s.release);
  for(const row of s.results)console.log(row.provider,row.reportedModel,row.passed+'/'+row.total,row.pass?'PASS':'FAIL',row.source);
  console.log('通过的不同模型提供方',s.distinctPassingProviders,'其中官方权重或服务',s.publisherOrAPIPassed);
  console.log('任务 SHA256',s.taskSHA256);return;
 }
 if(action==='--bench'){
  ensureNew(out);return bench(await local(id,weights),out);
 }
 if(action==='--api-bench'){
  if(file!=='--send-public-cases')throw Error('仅可用 --send-public-cases 显式发送三个公开样例，可能发生费用');
  ensureNew(out);return bench(remote(id,weights),out);
 }
 if(action==='--extract'){
  ensureNew(out);
  if(!file||fs.statSync(file).size>12000)throw Error('请提供本地 UTF-8 测试记录');
  const note=fs.readFileSync(file,'utf8'),p=N.prompt(note),engine=await local(id,weights);
  const response=engine.infer(p),result=N.inspect(note,response);
  save(out,{type:'senseq-evidence',version:N.version,source:engine.info.reportedModel,note,response,result});
  console.log(result.ready?'候选已生成。请在离线页面“填写读数”内导入并逐项复核。':'证据不全，仅保存原文与候选，不能自动写入读数。');
  for(const f of Object.values(result.fields))if(f)console.log(f.role,'第'+f.line+'行',f.valueUA,'µA');
  return;
 }
 console.log(['node note-model.cjs --list','node note-model.cjs --scan 测试笔记.txt','node note-model.cjs --bench 模型ID 文件.gguf 新结果.json','node note-model.cjs --verify [记录.json ...]','node note-model.cjs --extract 模型ID 文件.gguf 新候选.json 记录.txt','node note-model.cjs --api-bench 厂商ID 模型版本 新结果.json --send-public-cases','只有 --api-bench 联网，它可能产生费用。'].join('\n'));
}
if(require.main===module)main(process.argv.slice(2)).catch(e=>{console.error(e.message);process.exitCode=1});
module.exports={gradeRecord,summarize,tests,wrap,local,taskSHA256,implementation};
