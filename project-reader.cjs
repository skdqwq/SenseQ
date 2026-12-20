'use strict';
const fs=require('node:fs'),path=require('node:path'),P=require('./project-files.js');
function readProject(file,page){
 const index=path.resolve(file),root=path.dirname(index);
 if(path.extname(index).toLowerCase()!=='.eprj3')throw Error('--project-files 需要 .eprj3 工程入口。');
 function regular(p,dir=false){
  if(!fs.existsSync(p))throw Error('工程缺少 '+path.basename(p)+'，请保留完整的 sch 目录。');
  const s=fs.lstatSync(p);
  if(s.isSymbolicLink()||!(dir?s.isDirectory():s.isFile()))throw Error('仅支持普通工程文件和目录，不读取链接。');
  return s;
 }
 regular(root,true);
 if(regular(index).size>P.limits.index)throw Error('工程索引超过 2 MiB。');
 const g=P.select(P.manifest(P.decode(fs.readFileSync(index))),page);
 const sch=path.join(root,'sch'),dir=path.join(sch,g.name);
 regular(sch,true);regular(dir,true);
 const r=P.reader(g,fs.readdirSync(dir,{withFileTypes:true}).some(d=>d.isFile()&&/\.evar$/i.test(d.name)&&regular(path.join(dir,d.name)).size>0));
 let total=0;
 for(const p of g.pages){
  const f=path.join(root,p.file),size=regular(f).size;
  if(size>P.limits.page||(total+=size)>P.limits.total)throw Error('图页限每份 24 MiB、共 64 MiB。');
  r.append(fs.readFileSync(f));
 }
 return r.finish();
}
module.exports={readProject};
