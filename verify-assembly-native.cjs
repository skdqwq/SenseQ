'use strict';
// Separate from the offline tests. Only opens program-owned copies.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const crypto=require('node:crypto'),M=require('./probe-map.js'),A=require('./assembly.js');
const {source}=require('./review.cjs'),{readProject}=require('./project-reader.cjs');
const examples=[['assembly','SQ01'],['twin','SQ02'],['sync','SQ03']];
const file=path.join(__dirname,'validation/assembly-pads.json');
function tree(folder){
 return fs.readdirSync(folder,{recursive:true,withFileTypes:true}).filter(x=>x.isFile()).map(x=>path.join(x.parentPath,x.name)).sort()
  .map(f=>[path.relative(folder,f),crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex')]);
}
function capture(id,data){
 const {pcb,raw,drc}=data,sch=M.summary(drc);
 assert(sch.version&&sch.passed&&sch.pages===1&&!sch.issues.length&&sch.overlaps===0);
 const read=raw=>A.board(raw,require('./facts.json'),require('./catalog.json'),pcb);
 const b=read(raw);assert(b.map.ok,b.map.reason);
 const {name,parts,pads,ratlines,drc:check}=b.map;
 return {id,boardId:b.id,sch,pcb:{name,parts,pads:pads.map(({key,...p})=>p),drc:check,ratlines}};
}
function verify(args){
 if(args.length&&(args.length!==2||args[0]!=='--capture'||!args[1].endsWith('.json')))throw Error('node verify-assembly-native.cjs [--capture 新路径.json]');
 if(args[1]&&fs.existsSync(args[1]))throw Error('不会覆盖已有记录。');
 const boards=[];
 for(const [folder,id] of examples){
  const root=path.join(__dirname,'examples',folder,id),f=path.join(root,id+'.eprj3');
  const before=tree(root);
  const data=source(f,undefined,false,{}),sample=capture(id,data);
  for(const raw of [readProject(f).raw,source(root+'.enet').raw]){
   const b=A.board(raw,require('./facts.json'),require('./catalog.json'),sample.pcb);
   assert(b.map.ok,b.map.reason);assert.equal(b.id,sample.boardId);
  }
  assert.deepEqual(tree(root),before,'source files changed');
  boards.push(sample);
  console.log('PASS',id,sample.sch.version,sample.pcb.parts.length,'components',sample.pcb.pads.length,'connected pads, PCB DRC passed, 0 ratlines, 3 inputs agree, original unchanged');
 }
 const obj={schema:1,boards};
 if(args.length)fs.writeFileSync(args[1],JSON.stringify(obj,null,1)+'\n',{flag:'wx'});
 else{
  const expected=JSON.parse(fs.readFileSync(file,'utf8'));
  for(const q of expected.boards)q.sch.version=boards.find(v=>v.id===q.id).sch.version;
  assert.deepEqual(obj,expected);
  console.log('PASS native layout matches bundled coordinates');
 }
}
if(require.main===module)verify(process.argv.slice(2));
module.exports={capture,examples};
