'use strict';
const fs=require('node:fs'),path=require('node:path');
const Review=require('./engine.js'),{render}=require('./build.cjs'),{isolated,preflightLocal}=require('./cli.cjs'),{query}=require('./lookups.cjs');
const {Manuals}=require('./handbooks.js');
const isFileSize=(p,n)=>fs.statSync(p).isFile()&&fs.statSync(p).size<=n*1048576;
function json(p){
 if(!isFileSize(p,16))throw Error('需要 16 MiB 以内的 JSON 文件或 .enet 网表。');
 return JSON.parse(fs.readFileSync(p,'utf8').replace(/^\uFEFF/,''));
}
function source(file,page,locate=false,layout=null){
 const suffix=path.extname(file).toLowerCase();
 if(suffix==='.enet'||suffix==='.json')return {raw:json(file),drc:null};
 if(!['.eprj3','.eprj2'].includes(suffix))throw Error('支持 .enet、同结构 .json、.eprj3、.eprj2。');
 if(fs.lstatSync(file).isSymbolicLink()||!isFileSize(file,300))throw Error('仅支持本机常规工程文件。');
 preflightLocal();
 const srcDir=path.dirname(file),isV3=suffix==='.eprj3';
 const work=fs.realpathSync(__dirname),temp=fs.mkdtempSync(path.join(work,'review-run-'));
 const target=path.join(temp,'project'),copy=path.join(target,path.basename(file));
 try{
  fs.mkdirSync(target);fs.copyFileSync(file,copy,fs.constants.COPYFILE_EXCL);
  if(isV3){
   if(!fs.existsSync(path.join(srcDir,'sch')))throw Error('原工程的 sch 子目录缺失。请完整保留 .eprj3 工程目录。');
   for(const sub of ['sch','pcb','panel','blob','cbb','sim','res','resources','lib','cfg']){
    const dir=path.join(srcDir,sub);if(!fs.existsSync(dir))continue;
    fs.cpSync(dir,path.join(target,sub),{recursive:true,filter:p=>{const q=fs.lstatSync(p);if(q.isSymbolicLink()||(!q.isFile()&&!q.isDirectory()))throw Error('不复制含链接或特殊文件的工程。');return true;}});
   }
  }
  return isolated(copy,(run,cli)=>{
   const {netlist,issues,passed,pages,overlaps,map,mapNotice}=run('snapshot.js',{page,locate});
   const pcb=layout?run('pad-snapshot.js',{pcb:layout.pcb}):undefined;
   return {raw:netlist,drc:{cli,issues,passed,pages,overlaps:overlaps.overlaps},map,mapNotice,...(layout?{pcb}:{})};
  });
 }finally{
  const resolved=fs.realpathSync(temp);
  if(path.dirname(resolved)===work&&/^review-run-[a-zA-Z0-9]{6}$/.test(path.basename(resolved))&&!fs.lstatSync(temp).isSymbolicLink()){
    try{fs.rmSync(resolved,{recursive:true,force:false,maxRetries:6,retryDelay:250})}
    catch(e){console.warn('后台已请求关闭，但临时工程仍被占用。请在客户端释放文件后移除该副本。',resolved,e.code)}
  }else console.error('未移除路径异常的临时目录。');
 }
}
// User-facing entry points may use the local schematic reader. Explicit
// native verification never accepts a substitution for DRC or coordinates.
function autoSource(file,page,locate=false,layout=null){
 try{return source(file,page,locate,layout)}
 catch(error){
  if(error.code!=='SENSEQ_ONLINE'||locate||layout?.pcb!==undefined||!/\.eprj3$/i.test(file))throw error;
  const data=require('./project-reader.cjs').readProject(file,page);
  const notice='已保持嘉立创 EDA 全在线模式（ONLINE）。从工程目录读取基础原理图，本次未运行原生 DRC、飞线检查或 PCB 焊盘定位。';
  console.warn(notice);
  return {...data,modeNotice:notice,notes:[notice,...data.notes]};
 }
}
function conditions(file){
 const c=file?json(file):{};
 if(!c||typeof c!=='object'||Array.isArray(c))throw Error('条件需要 JSON 对象');
 if(c.rails&&(!Object.keys(c.rails).every(n=>n&&Number(c.rails[n])>0)||Array.isArray(c.rails)))throw Error('rails 需要外部输入网络名及其正电压');
 if(c.buses&&(!Array.isArray(c.buses)||c.buses.some(b=>!['SDA','SCL'].includes(b?.line)||!b.net)||new Set(c.buses.map(b=>b.line)).size!==c.buses.length||new Set(c.buses.map(b=>b.net)).size!==c.buses.length))throw Error('额外总线最多为一对不同网络的 SDA 与 SCL');
 return c;
}
async function main(args){
 if(args.length<2||args.includes('--help')){
   console.log('node review.cjs 输入.enet 输出.html [--config 条件.json] [--lcsc] [--manuals] [--page 页面UUID]\n工程模式也可指定 .eprj3 或 .eprj2。输出名称需未占用，同时产生 .json。');return;
 }
 const [src,dest,...rest]=args,opts={};
 for(let i=0;i<rest.length;i++){
   const flag=rest[i];if(flag==='--config'||flag==='--page'){
    if(!rest[i+1]||rest[i+1].startsWith('--'))throw Error('参数缺失 '+flag);
    opts[flag.slice(2)]=rest[++i];
   }else if(flag==='--lcsc'||flag==='--manuals')opts[flag.slice(2)]=true;
   else throw Error('未知选项 '+flag);
 }
 if(!/\.html$/i.test(dest))throw Error('请将输出文件名设为 .html');
 const report=dest.replace(/\.html$/i,'.json');
 if(fs.existsSync(dest)||fs.existsSync(report))throw Error('为保护已有文件，请选用新的输出名称。');
 const c=conditions(opts.config),{raw,drc,notes:readNotes=[]}=autoSource(path.resolve(src),opts.page);
 const notes=[...readNotes],preset=require('./catalog.json');
 let catalog=[...preset],codes=[];
 if(opts.lcsc){
   codes=[...new Set(Review.itemList(raw).map(q=>q.sku).filter(s=>/^C[1-9]\d{1,10}$/.test(s)))];
   if(codes.length>256)throw Error('一次在线查询限 256 个不同编号。可先离线复核。');
   const fresh=query(codes);
   catalog=[...catalog.filter(q=>!codes.includes(q.code)),...fresh];
   notes.push('已向 EDA 系统库查询 '+codes.length+' 个立创编号，唯一命中 '+fresh.filter(v=>v.state==='exact').length+' 个。');
 }else notes.push('未实时查询器件库，仅用网表及本地编号快照。');
 let facts=require('./facts.json');
 if(opts.manuals){
   const ids=[...new Set(Review.itemList(raw,catalog).map(c=>c.profile).filter(Boolean))];
   if(ids.includes('bme280')||c.buses?.length)ids.push('slva689');
   if(ids.length){
    facts=await require('./manuals.cjs').verify(path.join(__dirname,'refs'),ids);
    notes.push('已重新读取并核对 '+ids.length+' 份匹配的原厂 PDF。');
   }else notes.push('当前网表未匹配可重读的专用规则。');
 }else notes.push('手册依据来自本地已核对参数。');
 if(drc?.pages>1)notes.push('工程包含 '+drc.pages+' 页，范围以所选原理图实际导出的网表为准。');
 const r=Review.audit(raw,c,facts,catalog);
 for(const n of [...Object.keys(c.rails||{}),c.targetNet,...(c.buses||[]).map(b=>b.net)].filter(Boolean))if(!r.nets.includes(n))throw Error('条件中指定的网络不在网表中 '+n);
 const imported={name:path.basename(src),raw,drc,conditions:c,notes};
 const summary={source:imported.name,drc,conditions:c,notes,counts:r.counts,coverage:{total:r.ics.length,matched:r.covered,devices:r.ics.map(({id,mpn,sku,pack,source,profile,collision,mismatch})=>({id,mpn,sku,pack,source,profile,collision,mismatch}))},reports:r.reports,outputs:r.outputs,biases:r.biases,lanes:r.lanes,manuals:facts,links:Manuals,online:catalog.filter(q=>codes.includes(q.code))};
 const html=render({imported,catalog,facts});
 fs.mkdirSync(path.dirname(path.resolve(dest)),{recursive:true});
 fs.writeFileSync(dest,html,{flag:'wx'});fs.writeFileSync(report,JSON.stringify(summary,null,2)+'\n',{flag:'wx'});
 console.log(imported.name, r.items.length+' 个器件，专项覆盖 '+r.covered+'/'+r.ics.length+' 颗芯片',r.counts);
 if(drc)console.log('原生检查',drc.passed?'通过':'未通过',drc.issues.length+' 条记录');
 for(const line of notes)console.log(line);
 for(const m of r.reports.filter(t=>t.status!=='ok').slice(0,10))console.log('['+m.status+']',m.title);
 console.log('已导出',dest,report);
}
if(require.main===module)main(process.argv.slice(2)).catch(e=>{console.error(e.message);process.exitCode=1});
module.exports={source,autoSource,conditions,main};
