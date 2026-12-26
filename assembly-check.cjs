'use strict';
const fs=require('node:fs'),path=require('node:path');
const A=require('./assembly.js'),T=require('./assembly-report.js'),MapData=require('./probe-map.js');
const {autoSource:source}=require('./review.cjs'),{readProject}=require('./project-reader.cjs');
const local=f=>fs.readFileSync(path.join(__dirname,f),'utf8');
const json=f=>JSON.parse(local(f).replace(/^\uFEFF/,''));
const version=require('./package.json').version;
const table=[
 ['start','电流正常，下一笔测哪里',0],
 ['swap','同样电流，分压异常',0],
 ['unknown','装了清单外的电阻',0],
 ['jumper','漏焊还是跳帽没接通',0],
 ['nominal','A 支路正常后怎么查',0],
 ['collision','两种装法读数重叠',0],
 ['twin','总线电压不足以定位',1],
 ['dynamic','动态节点能否静态反推',2],
 ['background','背景电流未知，往返对照',1]
];
function samples(){
 const layouts=json('validation/assembly-pads.json').boards;
 const boards=['assembly','twin','sync'].map((folder,i)=>{
  const {id,boardId,sch,pcb}=layouts[i],name=id+' · '+['三支路分压板','双线总线板','定时脉冲板'][i];
  const raw=json('examples/'+folder+'/'+id+'.enet'),board=A.board(raw,json('facts.json'),json('catalog.json'),pcb);
  if(!board.map.ok||board.id!==boardId)throw Error('原生焊盘快照与样例不匹配 '+id);
  return {id,name,raw,sch,pcb};
 });
 const cases=table.map(([id,label,board])=>({id,label,board,config:json('examples/assembly/'+id+'.json')}));
 return {boards,cases};
}
const safe=x=>JSON.stringify(x).replace(/[<>&\u2028\u2029]/g,s=>'\\u'+s.charCodeAt(0).toString(16).padStart(4,'0'));
function render(custom=null,library=samples()){
 const scripts=['engine','network','circuit-io','project-files','isolation-network','isolation-policy','isolation','probe-map','meter','assembly-trace','assembly-delta','assembly','assembly-report','assembly-map','scope-voltage','bench','desk-units','cold-check','first-board-ui','assembly-compare-ui','assembly-ui'];
 const pack={version,refs:json('facts.json'),store:json('catalog.json'),boards:library.boards,cases:library.cases,custom,
  traceDemo:library.cases.some(t=>t.id==='twin')?{text:local('examples/assembly/background.csv'),options:json('examples/assembly/capture.json'),manual:json('examples/assembly/background.json').comparisons[0],
   quiet:local('examples/assembly/guard-quiet.csv'),changed:local('examples/assembly/guard-change.csv'),guard:json('examples/assembly/guard.json')}:null};
 // One pass: a netlist string resembling a build token cannot inject markup.
 const sheet=local('assembly.css');
 const view=sheet.split(/\r?\n/).filter(s=>s.startsWith('#map .')||s.startsWith('#map text')).map(s=>s.replaceAll('#map',':is(#fcMap,#fcPrintMap)')).join('\n');
 const tokens={'/*STYLE*/':sheet+'\n'+view+'\n'+local('first-board.css'),'/*DATA*/':safe(pack),'/*CODE*/':scripts.map(f=>local(f+'.js')).join('\n;\n').replace(/<\/script/ig,'<\\/script'),
  '<!--LICENSE-->':local('LICENSE').replaceAll('--','—')};
 return local('assembly.html').replace(/\/\*(?:STYLE|DATA|CODE)\*\/|<!--LICENSE-->/g,k=>tokens[k]);
}
function firstPage(){
 const lib=samples(),custom={...lib.boards[0],first:true,firstLabel:'SQ01　首板检查'};
 return render(custom,lib);
}
function readConfig(f){
 const s=fs.statSync(f);if(!s.isFile()||s.size>1024*1024)throw Error('配置或记录必须是 1 MiB 以内的 JSON。');
 return JSON.parse(fs.readFileSync(f,'utf8').replace(/^\uFEFF/,''));
}
function main(args){
 if(!args.length||args.includes('--help')){
  console.log('node senseq.cjs --assembly 输入.enet 首测.html --first-check\nnode senseq.cjs --assembly --demo 新文件.html\nnode senseq.cjs --assembly 工程.eprj3 新文件.html [--config 条件或记录.json] [--page 图页UUID] [--pcb 板UUID] [--project-files]\n也可传 .enet 或 .eprj2。全在线时自动直读本地 .eprj3，不打开本地工程、不运行原生检查。半离线或离线时可通过嘉立创 EDA 读取 PCB 焊盘。--project-files 从 .eprj3 目录直读原理图，不取焊盘。输出仅写入新路径。\n在 --config 的基础上可追加 --aba-csv 同步电流.csv --aba-options 采样映射.json 做一次 A → B → A 往返对照。');
  return;
 }
 const [input,dest,...rest]=args,options={};
 if(!dest||!/[.]html$/i.test(dest)||dest.startsWith('--'))throw Error('请指定新的 .html 输出路径。');
 const demo=input==='--demo',project=/\.eprj[23]$/i.test(input);
 if(demo&&rest.length)throw Error('--demo 不接受其他参数。');
 for(let i=0;i<rest.length;i++){
  const f=rest[i];
  if(Object.hasOwn(options,f))throw Error('参数重复 '+f);
  if(f==='--project-files'||f==='--first-check')options[f]=true;
  else if(['--config','--page','--pcb','--aba-csv','--aba-options'].includes(f)&&rest[i+1]&&!rest[i+1].startsWith('--'))options[f]=rest[++i];
  else throw Error('未知参数或缺少参数值 '+f);
 }
 const direct=options['--project-files'],csv=options['--aba-csv'],mapping=options['--aba-options'];
 if((csv||mapping)&&!(csv&&mapping&&options['--config']))throw Error('导入往返记录需要同时提供 --config、--aba-csv 和 --aba-options。');
 if(direct&&(!/\.eprj3$/i.test(input)||options['--pcb'])||!project&&(options['--page']||options['--pcb']))throw Error('请核对工程类型、--project-files、--page 和 --pcb 的组合。');
 if(options['--first-check']&&options['--config'])throw Error('首测从空白记录开始，请勿带入装配推演条件。');
 const base=dest.slice(0,-5),paths=[dest,...(options['--config']?[base+'.json',base+'.txt']:[])];
 for(const f of paths)if(fs.existsSync(f))throw Error('不会覆盖已有文件 '+f);
 let custom=null,report,plain;
 if(!demo){
  const data=direct?readProject(input,options['--page']):source(input,options['--page'],false,project?{pcb:options['--pcb']}:null);
  const b=A.board(data.raw,json('facts.json'),json('catalog.json'),data.pcb);
  custom={name:path.basename(input),raw:data.raw,pcb:data.pcb||null,sch:MapData.summary(data.drc),note:data.notes?.join(' ')||'',config:null};
  if(options['--first-check']){
    const m=require('./cold-check').plan(b.c);if(!m.ok)throw Error(m.reason);
    custom.first=true;console.log('断电直测',m.probes.length,'只电阻，分压复核',m.volts.length,'组。');
   }
   console.log(b.map.ok?'PCB '+b.map.name+' · 已核对 '+b.map.matched+' 个焊盘 · PCB DRC 通过 · 飞线 0':b.map.reason);
  if(custom.sch&&!custom.sch.passed)console.warn('原理图检查未通过',custom.sch.issues);
  if(options['--config']){
   const c=readConfig(options['--config']);
   let {config,result}=c?.type==='senseq-assembly-1'?T.restore(b,c):{config:c,result:A.run(b,c)};
   if(csv){
    const stat=fs.statSync(csv);
    if(!stat.isFile()||stat.size>require('./assembly-trace.js').maxBytes)throw Error('往返 CSV 应为 16 MiB 以内的本地文件。');
    const text=new TextDecoder('utf-8',{fatal:true}).decode(fs.readFileSync(csv));
    config=A.addTrace(b,config,text,readConfig(mapping));result=A.run(b,config);
   }
   custom.config=config;
   const rec=T.record(b,config,result);
   report={...rec,sch:custom.sch,layout:b.map,version,result,...(custom.note?{readNotes:data.notes}:{})};
   plain=T.text(b,config,result,custom.name,custom.sch)+(custom.note?'\n读取方式　'+custom.note+'\n':'');
   console.log(result.caption,T.verdict(result),result.binding);
   for(const t of result.comparisons)console.log(T.deltaLine(t));
   const a=T.action(result);console.log(a.title,a.text,a.point?T.pin(a.point):'');
  }
 }
 const outputs=[render(custom)];
 if(report)outputs.push(JSON.stringify(report,null,1)+'\n',plain);
 fs.mkdirSync(path.dirname(path.resolve(dest)),{recursive:true});
 for(const [i,f] of paths.entries()){
  fs.writeFileSync(f,outputs[i],{flag:'wx'});console.log(f);
 }
}
if(require.main===module)try{main(process.argv.slice(2))}catch(e){console.error(e.message);process.exitCode=1}
module.exports={main,render,samples,firstPage};
