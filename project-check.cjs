'use strict';
// Compare two independent readings. By default reports contain aggregate counts
// only. Missing pins, mislabeled pins and split/merged wire groups are distinct.
const fs=require('node:fs'),path=require('node:path');
const {isDeepStrictEqual:equal}=require('node:util');
const P=require('./project-files.js'),R=require('./engine.js'),{readProject}=require('./project-reader.cjs');
const key=(ref,no)=>JSON.stringify([ref,String(no)]);
function describe(raw){
 const devices=new Map(),pins=new Map(),members=new Map();
 for(const item of R.itemList(raw)){
  const {id,pins:list,...profile}=item;
  devices.set(id,profile);
  for(const pin of list){
   const k=key(id,pin.no);
   pins.set(k,pin);
   if(!pin.net)continue;
   // Use the lexicographically first endpoint as the representative.
   const former=members.get(pin.net);
   if(!former||k<former)members.set(pin.net,k);
  }
 }
 return {devices,pins,members};
}
function compare(local,ref,maps=[],details=false){
 const a=describe(local.raw),b=describe(ref),notes=[],errors={devices:0,profiles:0,pins:0,names:0,nets:0,positions:0};
 const flag=(kind,id)=>{errors[kind]++;if(details&&notes.length<60)notes.push({kind,at:id})};
 for(const id of new Set([...a.devices.keys(),...b.devices.keys()])){
  if(!a.devices.has(id)||!b.devices.has(id))flag('devices',id);
  else if(!equal(a.devices.get(id),b.devices.get(id)))flag('profiles',id);
 }
 let autoEndpoints=0;
 for(const k of new Set([...a.pins.keys(),...b.pins.keys()])){
  const x=a.pins.get(k),y=b.pins.get(k);
  if(!x||!y){flag('pins',JSON.parse(k));continue}
  if(x.name!==y.name)flag('names',JSON.parse(k));
  const automatic=/^SQ_AUTO_\d+$/.test(x.net)&&/^\$\d+N\d+$/.test(y.net);
  if(automatic)autoEndpoints++;
  if(automatic?a.members.get(x.net)!==b.members.get(y.net):x.net!==y.net)flag('nets',JSON.parse(k));
 }
 let coordinates=0;
 if(maps.length){
  const byPage=new Map();
  for(const map of maps){
   if(!map?.pageName||byPage.has(map.pageName))throw Error('原生坐标页缺失或重复');
   const rows=new Map();
   for(const pin of map.pins){
    const k=key(pin.id,pin.no);
    if(rows.has(k))flag('positions',JSON.parse(k));
    rows.set(k,pin);
   }
   byPage.set(map.pageName,rows);
  }
  for(const page of local.project.pages){
   const rows=byPage.get(page.name)||new Map();
   for(const c of page.parts)for(const pin of c.pins){
    const k=key(c.ref,pin.no),p=rows.get(k);
    if(!p||!Number.isFinite(p.x)||!Number.isFinite(p.y)||Math.abs(p.x-pin.x)>1e-6||Math.abs(p.y-pin.y)>1e-6)flag('positions',JSON.parse(k));
    else coordinates++;
    rows.delete(k);
   }
   if(!byPage.has(page.name))flag('positions','missing-page');
  }
  for(const rows of byPage.values())for(const k of rows.keys())flag('positions',JSON.parse(k));
 }
 const match=Object.values(errors).every(n=>n===0);
 return {match,pages:local.project.pages.length,parts:a.devices.size,pins:a.pins.size,nets:a.members.size,autoEndpoints,coordinates:maps.length?coordinates:null,errors,...(details?{notes}:{})};
}
function main(args){
 if(!args.length||args.includes('--help')){
  console.log('node project-check.cjs 入口.eprj3 [--netlist 客户端导出.enet] [--page 图页UUID] [--details]\n带 --netlist 时仅比较基础网表，不需客户端。不提供网表时，在工程副本中逐页获取原生网表和坐标。--details 输出最多 60 项差异所在的位号或脚号。');
  return;
 }
 const [file,...flags]=args,opts={};
 for(let i=0;i<flags.length;i++){
  const f=flags[i];
  if(f==='--details')opts.details=true;
  else if(['--netlist','--page'].includes(f)&&flags[i+1]&&!flags[i+1].startsWith('--'))opts[f.slice(2)]=flags[++i];
  else throw Error('未知选项或缺少参数 '+f);
 }
 const entry=path.resolve(file),local=readProject(entry,opts.page),source=require('./review.cjs').source;
 let result;
 if(opts.netlist){
  if(!/\.(?:enet|json)$/i.test(opts.netlist))throw Error('请提供原生 JLCEDA 格式 .enet 或网表 JSON');
  result=compare(local,source(path.resolve(opts.netlist)).raw,[],opts.details);
 }else{
  const group=P.select(P.manifest(P.decode(fs.readFileSync(entry))),opts.page),maps=[];
  let ref=null,version;
  for(const p of group.pages){
   const {raw,map,drc}=source(entry,p.id,true);
   if(!map||map.pageName!==p.name)throw Error('该图页无法获取完整坐标。可改用 --netlist 单独比较网表。');
   if(ref&&!equal(describe(raw),describe(ref)))throw Error('不同图页的原生网表结果不一致，请先核对工程状态');
   ref=raw;maps.push(map);version=drc.cli.version;
  }
  result={...compare(local,ref,maps,opts.details),cliVersion:version};
 }
 console.log(JSON.stringify(result,null,2));
 if(!result.match)process.exitCode=2;
}
if(require.main===module)try{main(process.argv.slice(2))}catch(e){console.error(e.message);process.exitCode=1}
module.exports={describe,compare};
