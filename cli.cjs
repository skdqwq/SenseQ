'use strict';
const path=require('node:path'),fs=require('node:fs'),cp=require('node:child_process');
const exe=process.env.JLCEDA_BIN||'lceda-pro.exe';
const posix=p=>path.resolve(p).replaceAll('\\','/');
function call(...args){
 const r=cp.spawnSync(exe,args,{encoding:'utf8',windowsHide:true,timeout:150000,maxBuffer:128*1024*1024});
 if(r.error)throw r.error;
 let x;try{x=JSON.parse(r.stdout)}catch{throw Error('未读到嘉立创 EDA CLI 响应 '+(r.stderr||r.stdout||'').slice(0,130));}
 if(r.status!==0||!x.ok)throw Error('嘉立创 EDA 命令失败 '+JSON.stringify(x.error).slice(0,380));
 return x.value;
}
// Some clients implicitly leave ONLINE when asked to open a disk project.
// Never use an open command to detect the mode or to change it.
function requireLocalMode(mode){
 if(mode==='OFFLINE'||mode==='HALF_OFFLINE')return;
 if(mode==='ONLINE'){
  const error=Error('嘉立创 EDA 为全在线模式。为保持 ONLINE，未打开本地工程。可直读 .eprj3（去掉 --locate、--pcb）或使用导出的 .enet。未运行原生检查。');
  error.code='SENSEQ_ONLINE';throw error;
 }
 throw Error('未确认客户端允许本地工程，已停止打开。可使用 --project-files 直读或导入 .enet。');
}
// Check before staging large project files. Recheck immediately before
// opening a copy as the operator may have switched modes meanwhile.
function preflightLocal(){
 const d=call('doctor');
 if(!d.connected||!d.versionMatch)throw Error('未连接匹配的嘉立创客户端，可用 --project-files 直接读取 .eprj3。');
 requireLocalMode(call('mode','query').mode);
}
function isolated(file,act){
 const d=call('doctor'),mode=call('mode','query').mode;
 if(!d.connected||!d.versionMatch)throw Error('请先打开并核对本机嘉立创 EDA 专业版');
 if(file)requireLocalMode(mode);
 if(!file&&mode==='OFFLINE')throw Error('全离线模式没有可用的在线系统库');
 const args=file?['--path',posix(file)]:[];
 const s=call('open',...args,'--headless','true');
 if(!s?.sessionId||!s.headless)throw Error('未获得专用后台会话');
 try{
  if(file&&posix(s.path).toLowerCase()!==posix(file).toLowerCase())throw Error('打开文件与要求不符');
  function run(script,params={}){
   return call('invoke','--session',s.sessionId,'--timeout','120000','--code-file',posix(path.join(__dirname,script)),'--args',JSON.stringify(params));
  }
  return act(run,{version:d.bridgeVersion,mode});
 }finally{
  const close=call('session','close','--session',s.sessionId,'--destroy');
  if(close.status!=='closed')throw Error('需核实本工具创建的后台会话已关闭');
 }
}
module.exports={isolated,posix,call,preflightLocal};
