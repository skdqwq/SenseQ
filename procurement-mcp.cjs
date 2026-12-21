'use strict';
// Optional local Codex app-server bridge. No model turn or MCP credentials.
// All catalogue requests use the two explicit read-only operations below.
const cp=require('node:child_process'),os=require('node:os'),rl=require('node:readline');
const SERVER='lcsc-agent';
function query(tool,args){
 const list=tool==='get_component_details_list',codes=list?args?.product_codes:[args?.product_code];
 if(!(list||tool==='get_more_channels')||!Array.isArray(codes)||!codes.length||codes.length>10||
   codes.some(c=>typeof c!=='string'||!/^C[1-9]\d{0,13}$/.test(c))||new Set(codes).size!==codes.length)
  throw Error('商城只读请求无效。');
 return {server:SERVER,tool,arguments:list?{product_codes:codes.slice()}:{product_code:codes[0],limit:30}};
}
function unpack(reply){
 if(!reply||reply.isError)throw Error('商城工具调用失败，请核对本机 MCP 连接与授权。');
 let value=reply.structuredContent??reply.content?.find(v=>v?.type==='text')?.text;
 if(typeof value==='string'){
  try{value=JSON.parse(value)}catch{throw Error('商城工具没有返回 JSON。')}
 }
 if(value?.ok!==true||value.code!==200||!value.result)throw Error('商城未返回有效结果。');
 return value.result;
}
async function withClient(fn){
 const cwd=os.tmpdir(),binary=process.platform==='win32'?'codex.exe':'codex';
 const app=cp.spawn(binary,['app-server','--stdio'],{cwd,windowsHide:true,stdio:['pipe','pipe','ignore'],shell:false});
 let seq=0,threadId=null,closed=false;
 const wait=new Map();
 const fail=()=>{
  closed=true;
  for(const v of wait.values())v.reject(Error('本机 Codex app-server 未就绪，请检查命令路径、版本与立创商城 MCP 配置。'));
  wait.clear();
 };
 app.once('error',fail);app.once('exit',fail);app.stdin.on('error',fail);
 const lines=rl.createInterface({input:app.stdout});
 function send(v){app.stdin.write(JSON.stringify(v)+'\n')}
 lines.on('line',line=>{
  let r;try{r=JSON.parse(line)}catch{return}
  if(r.method){
   if(r.id!=null)send({id:r.id,error:{code:-32601,message:'Interactive requests are not supported'}});
   return;
  }
  const target=wait.get(r.id);if(!target)return;
  wait.delete(r.id);
  if(r.error)target.reject(Error('无法完成 '+target.method+'，请核对 Codex CLI 版本、商城 MCP 和本地授权。'));
  else target.resolve(r.result);
 });
 function rpc(method,params,timeout=45000){
  if(closed)throw Error('本机 Codex 会话已结束。');
  return new Promise((resolve,reject)=>{
   const id=++seq,clock=setTimeout(()=>{wait.delete(id);reject(Error('商城查询超时 '+method))},timeout);
   wait.set(id,{method,resolve:v=>{clearTimeout(clock);resolve(v)},reject:e=>{clearTimeout(clock);reject(e)}});
   send({id,method,params});
  });
 }
 try{
  await rpc('initialize',{clientInfo:{name:'senseq_parts',version:'1'},capabilities:{experimentalApi:true,requestAttestation:false,explicitGatewayOauth:true}});
  send({method:'initialized'});
  const started=await rpc('thread/start',{cwd,ephemeral:true,sandbox:'read-only'});
  threadId=started?.thread?.id;
  if(!threadId)throw Error('未能取得一次性 MCP 调用上下文。');
  const inventory=await rpc('mcpServerStatus/list',{serverName:SERVER,detail:'full'});
  const selected=inventory?.data?.find(v=>v.name===SERVER);
  if(!selected?.tools?.get_component_details_list)throw Error('未找到 lcsc-agent 的批量查询工具。请在本机先检查 MCP。');
  const request=async(name,args)=>{
   const allowed=query(name,args);
   if(!selected.tools[name])throw Error('缺少渠道查询工具。');
   return unpack(await rpc('mcpServer/tool/call',{threadId,...allowed}));
  };
  return await fn(request);
 }finally{
  if(!closed&&threadId)try{await rpc('thread/unsubscribe',{threadId},3000)}catch{}
  lines.close();app.stdin.end();
  if(!closed)setTimeout(()=>{if(!closed)app.kill()},3500).unref();
 }
}
module.exports={query,unpack,withClient};
