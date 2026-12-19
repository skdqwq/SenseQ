'use strict';
const path=require('node:path'),fs=require('node:fs'),cp=require('node:child_process'),crypto=require('node:crypto');
const {Manuals,readHandbook}=require('./handbooks.js'),base=require('./facts.json');
const {extract}=require('./pdftext.cjs');
const digest=buf=>crypto.createHash('sha256').update(buf).digest('hex');
async function verify(localDir,ids=Object.keys(Manuals)){
 let data=structuredClone(base);
 for(const id of ids){
   if(!Object.hasOwn(Manuals,id))throw Error('非白名单手册');
   const file=path.join(localDir,id+'.pdf'),catalog=base[id];
   if(!fs.existsSync(file)){
    fs.mkdirSync(localDir,{recursive:true});
    const r=cp.spawnSync(process.platform==='win32'?'curl.exe':'curl',
      ['-q','--proto','=https','--proto-redir','=https','--max-time','42','--max-redirs','4','--retry','1','--max-filesize','12000000','-fsSL',Manuals[id].url],
      {windowsHide:true,maxBuffer:12582912,timeout:94000});
    if(r.status!==0||!r.stdout?.length)throw Error('无法获取 '+Manuals[id].title+'。请使用已保存的指定版 PDF。');
    if(digest(r.stdout)!==catalog.sha256)throw Error(Manuals[id].title+' 原站文件与当前支持的版本不同，未采用。');
    fs.writeFileSync(file,r.stdout,{flag:'wx'});
   }
   if(!fs.statSync(file).isFile()||fs.statSync(file).size>12000000)throw Error('手册格式不正确。');
   const sha=digest(fs.readFileSync(file));
   if(sha!==catalog.sha256)throw Error(id+' 的文件摘要不符。未使用未经确认的文件。');
   const pages=await extract(file);
   const doc=readHandbook(pages,sha);
   if(JSON.stringify(doc)!==JSON.stringify(catalog))throw Error(id+' 依据与核准参数不一致。');
   console.log('已核对',doc.rev,doc.pages+' 页',Object.keys(doc.rows).length+' 组参数');
   data[id]=doc;
 }
 return data;
}
if(require.main===module)verify(path.resolve(process.argv[2]||'refs')).catch(e=>{console.error(e.message);process.exitCode=1});
module.exports={verify};
