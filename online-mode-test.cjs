'use strict';
// Exercise the real process wrapper and callers, without an editor. The
// double refuses all commands other than queries and records attempted opens.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process');
const {source,autoSource}=require('./review.cjs'),{isolated}=require('./cli.cjs');
const {readProject}=require('./project-reader.cjs');
const root=path.join(__dirname,'examples/twin/SQ02'),project=path.join(root,'SQ02.eprj3');
const original=cp.spawnSync,create=fs.mkdtempSync,warning=console.warn;
const calls=[],messages=[];let modes=['ONLINE'],copies=0,connected=true;
const defaultData=readProject(project);
try{
 console.warn=text=>messages.push(text);
 fs.mkdtempSync=(...args)=>{copies++;return create(...args)};
 cp.spawnSync=(_,args)=>{
  calls.push(args.join(' '));
  if(args[0]==='doctor')return answer({connected,versionMatch:true,bridgeVersion:'test'});
  if(args.join(' ')==='mode query')return answer({mode:modes.length>1?modes.shift():modes[0]});
  throw Error('unexpected native command '+args[0]);
 };
 function answer(value){return {status:0,stdout:JSON.stringify({ok:true,value})}}
 const data=autoSource(project);
 assert.deepEqual(data.project,defaultData.project);assert.deepEqual(data.raw,defaultData.raw);
 assert.equal(data.drc,null);assert(!data.pcb&&!data.map);assert.match(data.modeNotice,/ONLINE/);
 assert.equal(messages.length,1);assert.equal(copies,0);
 assert.throws(()=>autoSource(project,undefined,true),/ONLINE/);
 assert.throws(()=>autoSource(project,undefined,false,{pcb:'explicit'}),/ONLINE/);
 assert.throws(()=>source(project),/ONLINE/);
 assert.throws(()=>isolated(project,()=>{}),/ONLINE/);
 assert.throws(()=>isolated('old.eprj2',()=>{}),/ONLINE/);
 assert.equal(copies,0);
 const before=calls.length;assert(autoSource(root+'.enet').raw);assert.equal(calls.length,before);
 modes=['UNKNOWN'];assert.throws(()=>autoSource(project),/未确认/);
 connected=false;assert.throws(()=>autoSource(project),/未连接/);connected=true;
 assert.equal(copies,0);
 for(const mode of ['HALF_OFFLINE','OFFLINE']){
  modes=[mode,'ONLINE'];
  assert.deepEqual(autoSource(project).raw,defaultData.raw);
 }
 assert.equal(copies,2);
 assert(calls.every(s=>['doctor','mode query'].includes(s)));
}finally{cp.spawnSync=original;fs.mkdtempSync=create;console.warn=warning}
console.log('PASS preserve ONLINE · no open or switch, no staging when already online, check again after staging, exact file reader, native-only operations blocked');
