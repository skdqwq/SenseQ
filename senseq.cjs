'use strict';
const fs=require('node:fs'),path=require('node:path');
const Sense=require('./analysis.js'),read=require('./circuit-io.js'),{autoSource:source}=require('./review.cjs');
const W=require('./current.js'),M=require('./power-modes.js'),Timing=require('./timing.js'),Triage=require('./triage.js'),Labbook=require('./labbook.js');
const local=f=>fs.readFileSync(path.join(__dirname,f),'utf8');
const json=f=>JSON.parse(local(f));
function builtins(){
  const ref='https://github.com/3DJupp/3310-eink/';
  const sensor=()=>({...json('examples/conditions.json'),resTol:1,sweepRail:'VIN5'});
  const snapshots=json('validation/assembly-pads.json').boards;
  const f=(id,name,file,env,caption,drcFile=null,kwargs={})=>{
   const known=snapshots.find(t=>file===drcFile+'/'+t.id+'.enet');
   if(known)kwargs.benchMap=known.pcb;
   const mapPath=drcFile?'examples/'+drcFile+'/pin-map.json':'';
   const map=mapPath&&fs.existsSync(path.join(__dirname,mapPath))?json(mapPath):undefined;
   return {id,name,raw:file?read.parse(local('examples/'+file),file):null,env,caption,map,drc:drcFile?json('examples/'+drcFile+'/check.json'):null,...kwargs};
  };
  return [
   f('timed','周期唤醒排查','timed.cir',json('examples/timed.json'),'合成演练 · 20 秒电流记录与示例固件',null,{
    log:W.portable(W.fromText('pulse-simulated.csv',W.sample())),fw:{name:'timer-simulated.cpp',synthetic:true,...M.firmware(Timing.sample())},
    book:{lab:true,waveBound:true}}),
   f('sync','控制窗口外的耗电','sync/SQ03.enet',json('examples/sync.json'),'嘉立创 SQ03 · 双通道与独立负载，波形为合成演练','sync',{
    syncDemo:{csv:local('examples/sync/SQ03-synthetic.csv'),rules:[{channel:'D0',pin:'JP1.2',active:'low'},{channel:'D1',pin:'R6.1',active:'high'}]},
    book:{lab:true,waveBound:true}}),
   f('twin','同一电流，两条支路','twin/SQ02.enet',json('examples/twin.json'),'嘉立创 SQ02 · 总电流为假设输入，触点与总线状态未知','twin',{unknown:json('examples/unknown-load.json').isolation}),
   f('keys','三按键共用采样点','keys/SenseQ.enet',json('examples/keys.json'),'嘉立创原生教学工程 · 仅按电阻和仪表条件规划测点','keys'),
   f('paired','同板高阻对照','power-off/SenseQ.enet',json('examples/paired.json'),'与关机采样共用原图 · 一组独立的 3.7 V 假设读数','power-off'),
   f('core','关机后仍耗电','coreink.enet',{},'M5Stack CoreInk · 公开图连接摘录 · 事后复盘',null,{field:ref+'issues/14#issuecomment-6675917707',pr:ref+'pull/16'}),
   f('okapi','外设的默认功耗','okapi.enet',{rails:{'3V3_CORE':3.3}},'NorthernWidget Okapi · 完整 EAGLE 逻辑连接 · 事后回归'),
   f('host','传感器断电','domain-host/SenseQ.enet',json('examples/domain.json'),'嘉立创原生对照 A · 上拉接常电域','domain-host'),
   f('local','上拉随电源关断','domain-local/SenseQ.enet',json('examples/domain.json'),'嘉立创原生对照 B · 只改 R3、R4 电源端','domain-local'),
   f('standby','休眠电流分解','standby.cir',json('examples/standby.json'),'合成网表 · 测试 GPIO 偏置和复测排除'),
   f('feather','电池采样支路','feather.enet',json('examples/feather.json'),'Adafruit HUZZAH32 · 公开工程的采样支路摘录'),
   f('supply','开关供电余量','supply.enet',json('examples/supply.json'),'简化教学网表 · 两种电池电压与假设效率 · 无实测'),
   f('divider','分压与 ADC 采样','divider.enet',json('examples/divider.json'),'简化教学网表 · 14 MHz 采样与分压误差 · 全部条件为假设'),
   f('poweroff','关机后的采样电位','power-off/SenseQ.enet',json('examples/power-off.json'),'嘉立创原生教学工程 · 选取部分 MCU 引脚 · 两组电位为演练假设','power-off'),
   f('rails','同电压的两路供电','rails/SenseQ.enet',{},'嘉立创原生教学工程 · 共用输入与两个输出网名 · 未预设电压','rails'),
   f('indicators','指示灯分组','indicators/SenseQ.enet',json('examples/indicators.json'),'嘉立创原生教学工程 · 同脚双灯与低电平驱动 · 所有数值为条件假设','indicators'),
   f('risk','稳压与传感器','risk/SenseQ.enet',sensor(),'嘉立创原生待审版 · TLV758P 与 BME280','risk'),
   f('nominal','稳压对照版','nominal/SenseQ.enet',sensor(),'嘉立创原生对照版 · 连接相同，3 个阻值不同','nominal'),
   f('bias','运放偏置公差','bias.enet',{rails:{VCC:8},resTol:1,sweepRail:'VCC'},'嘉立创《波形变换电路》局部重建 · 8 V 为假设'),
   f('mux','多板总线上拉',null,{mux:{...require('./muxcase.js').defaults}},'可选组合推演 · SparkFun Mux 与 Scale 开源电路'),
   f('filter','滤波与扫频','filter.cir',json('examples/filter.json'),'SPICE 子集 · 受控源与 RLC 负载')
  ];
}
function data(pack={}){
 const notices=['LICENSE','THIRD_PARTY.md','licenses/Adafruit-HUZZAH32-README.txt','licenses/Adafruit-HUZZAH32-license.txt','licenses/SparkFun.md','licenses/CC-BY-SA-4.0.txt','licenses/easyeda-eprj3-skill.txt'].map(f=>[f,local(f)]);
 let proof=null;
 try{proof=require('./model-records.cjs').panel()}catch{ /* The electrical checks still work without optional run records. */ }
 const burstData=json('validation/bursts-2.12.0.json');
 const meterData={...json('validation/meter-inputs.json'),traces:json('validation/meter-results.json').traces.map((r,i)=>{
  const t=burstData.traces[i];
  if(t.sha256!==r.sha256)throw Error('公开测量分组与原始采样指纹不匹配');
  return {...r,bursts:t.bursts};
 })};
 // Public, file-backed walkthrough. Do not embed its computed network,
  // probe order or conclusions here. Browser import goes through ProjectFiles.
  const tutorial=['SQ02.eprj3','sch/Schematic1/P1.esch2'].map(f=>({path:'SQ02/'+f,text:local('examples/twin/SQ02/'+f)}));
  return {examples:builtins(),tutorial,facts:json('facts.json'),catalog:json('catalog.json'),mux:json('mux.json'),providers:json('providers.json'),notices,proof,meterData,...pack};
}
const safe=x=>JSON.stringify(x).replace(/[<>&\u2028\u2029]/g,s=>'\\u'+s.charCodeAt(0).toString(16).padStart(4,'0'));
function render(pack=data()){
 const scripts=['engine.js','project-files.js','project-ui.js','reading-bounds.js','intake.js','handbooks.js','network.js','circuit-io.js','margin.js','power.js','pathfinder.js','timing.js','power-modes.js','muxcase.js','supply.js','divider.js','reserve.js','standby.js','rail-names.js','indicators.js','power-off.js','isolation-network.js','isolation-policy.js','isolation-split.js','isolation-pair.js','isolation-load.js','isolation.js','loss-solver.js','loss-floor.js','resistor-trial.js','preflight.js','analysis.js','revision.js','meter.js','bursts.js','bursts-ui.js','current.js','logic.js','logic-ui.js','log-file.js','probe.js','scope-voltage.js','bench.js','cold-check.js','probe-map.js','assembly-map.js','triage.js','labbook.js','pin-map.js','model-eval.js','condition-notes.js','supply-ui.js','power-off-ui.js','divider-ui.js','standby-ui.js','indicators-ui.js','isolation-ui.js','revision-ui.js','quick-plan.js','quick-ui.js','resistor-ui.js','loss-ui.js','scope-ui.js','bench-ui.js','planner-ui.js','desk-drop.js','desk-units.js','workbench.js','desk.js'];
 const padStyle=local('assembly.css').split(/\r?\n/).filter(s=>s.startsWith('#map .')||s.startsWith('#map text')||s.startsWith('.mark ' )||s.startsWith('.mark.')).map(s=>s.startsWith('#map')?s.replaceAll('#map','#plPadCanvas'):'#plPadCanvas '+s).join('\n');
 const replacements={
  '<!-- RELEASE -->':require('./package.json').version,
  '/* ASSEMBLY */':safe(require('./assembly-check.cjs').render()),
  '/* STYLE */':local('desk.css')+'\n'+local('planner.css')+'\n'+local('revision.css')+'\n'+local('project.css')+'\n'+local('standby.css')+'\n'+local('indicators.css')+'\n'+local('isolation.css')+'\n'+local('bursts.css')+'\n'+local('logic.css')+'\n'+local('loss.css')+'\n'+local('workbench.css')+'\n'+local('quick.css')+'\n'+local('bench.css')+'\n'+padStyle,
  '/* DATA */':safe(pack),
  '/* CODE */':scripts.map(f=>f==='analysis.js'?local(f).replace('__SENSEQ_BUNDLE_VERSION__',require('./package.json').version):local(f)).join('\n;\n').replace(/<\/script/ig,'<\\/script')
 };
 return local('desk.html').replace(/<!-- RELEASE -->|\/\* (?:ASSEMBLY|STYLE|DATA|CODE) \*\//g,k=>replacements[k]);
}
function out(filename,body){
 fs.mkdirSync(path.dirname(path.resolve(filename)),{recursive:true});fs.writeFileSync(filename,body,{flag:'wx'});
}
async function main(args){
 if(args[0]==='--procurement')return require('./procurement.cjs').main(args.slice(1));
 if(args[0]==='--assembly')return require('./assembly-check.cjs').main(args.slice(1));
 if(!args.length||args.includes('--help')){
  console.log(require('./loss-flags.cjs').help);
  console.log(require('./bench-flags.cjs').help);
  console.log('node senseq.cjs --procurement --list 合购表.csv --replay 商城快照.json [--cart 购物车核对.csv]  或  --procurement --help');
  console.log('node senseq.cjs --assembly 工程.eprj3 反查.html [--config 条件.json]  或  --assembly --demo 演练.html\n可追加 --aba-csv 同步电流.csv --aba-options 采样映射.json 对照背景电流未知的两种工况');
  console.log('node senseq.cjs 输入.enet 报告.html --find-load 正端 参考端 电压V [--trial-current 总电流µA 误差µA 其他下限µA 其他上限µA] [--trial-voltage 测点键 电压mV] [--trial-pair 节点键 高阻基准mV 待查mV] [--markdown]\n--find-load 按单一未知电阻推演，电源 ±5 mV，电阻公差至少 1%，表计 10 MΩ ±1%、读数 ±2 mV。--trial-* 仅作假设读数。');
  console.log('node senseq.cjs --demo 文件.html\nnode senseq.cjs 交样.zip 报告.html --freeze --markdown\nnode senseq.cjs 输入.enet 输出.html [--config 条件.json] [--compare-design 新版.enet | --try-divider 采样引脚 | --try-budget 电池位号 [--budget-choice 1|2|3]] [--compare-page 新版页面UUID] [--battery-voltage 电压V] [--current 记录.csv] [--logic D0 位号.脚号 high|low] [--edge-us 数值] [--gates-csv] [--join-ms 2] [--bursts-csv] [--firmware 源文件.cpp] [--page 页面UUID] [--locate | --project-files] [--lcsc] [--manuals]\n[--compare-current 复测.csv] [--keysight-s-a] [--use-current] [--same-boundary] [--single-change] [--observations 记录.json] [--markdown]\n也支持交样页生成的 .zip、.eprj3、.eprj2、.cir、.sp、.ckt。默认离线，输出可交互 HTML 和可恢复 JSON。\n客户端全在线时，普通 .eprj3 自动走文件直读，显式 --locate 会在打开工程前停止。\n--project-files 从 .eprj3 所在目录直读基础原理图，跳过原生 DRC，不能和 --locate 合用。多份原理图请用 --page 指定其中一页。\n--logic 将原文件数字通道绑定到当前工程引脚，可重复。只分析前段。--edge-us 为边沿两侧保留微秒数，默认一个典型采样间隔。--gates-csv 单独导出各路整窗积分。\n--join-ms 指定短间隔合并上限，0 表示不合并。--bursts-csv 导出每组超出低段均值的电量。两项均需 --current。\n--keysight-s-a 确认无单位的 14585A 单通道导出采用秒和安培。\n--use-current 确认当前波形和目标电流属于同一工况。--same-boundary 和 --single-change 分别确认前后同边界且仅改一项。');return;
 }
 const [input,dest,...rest]=args,opt={};
 if(!dest||!/[.]html$/i.test(dest))throw Error('请指定新的输出文件名，扩展名为 .html');
 const report=dest.replace(/\.html$/i,'.json'),md=dest.replace(/\.html$/i,'.md');
 if(fs.existsSync(dest)||input!=='--demo'&&fs.existsSync(report))throw Error('不会覆盖已有文件，请指定新的输出路径');
 for(let i=0;i<rest.length;i++){
   const q=rest[i],last=require('./loss-flags.cjs').consume(rest,i,opt)??require('./bench-flags.cjs').consume(rest,i,opt);
   if(last!==null){i=last;continue}
   if(q==='--logic'){
    const [channel,pin,active]=rest.slice(i+1,i+4);
    if(!/^D[0-7]$/.test(channel||'')||!pin||!['high','low'].includes(active))throw Error('--logic 需要通道、位号.脚号和 high 或 low。');
    (opt.logic??=[]).push({channel,pin,active});i+=3;continue;
   }
   if(['--find-load','--trial-current','--trial-voltage','--trial-pair'].includes(q)){
    const count=q==='--trial-current'?4:q==='--trial-voltage'?2:3,key=q.slice(2),values=rest.slice(i+1,i+count+1);
    if(values.length!==count||values.some(s=>!s.trim()||s.startsWith('--')))throw Error(q+' 需要 '+count+' 项条件。');
    if(q==='--trial-voltage'||q==='--trial-pair')(opt['trial-voltage']??=[]).push(values);
    else if(opt[key])throw Error(q+' 不能重复');else opt[key]=values;
    i+=count;continue;
   }
   if(['--page','--config','--edge-us','--join-ms','--current','--firmware','--compare-current','--compare-design','--compare-page','--battery-voltage','--try-divider','--try-budget','--budget-choice','--observations'].includes(q)){
   if(!rest[i+1]||rest[i+1].startsWith('--'))throw Error(q+' 缺少取值');opt[q.slice(2)]=rest[++i]
  }else if(['--lcsc','--manuals','--gates-csv','--bursts-csv','--keysight-s-a','--use-current','--same-boundary','--single-change','--markdown','--locate','--freeze','--project-files'].includes(q))opt[q.slice(2)]=true;
  else throw Error('未知选项 '+q);
 }
 if(opt.markdown&&fs.existsSync(md))throw Error('不会覆盖已有的排查单，请指定新的输出路径');
 const join=opt['join-ms'],artifacts=[];
 const edge=opt['edge-us'],gatesFile=dest.replace(/\.html$/i,'-gates.csv');
 if((edge!==undefined||opt['gates-csv'])&&!opt.logic)throw Error('请先用 --logic 指明通道、测点与有效电平。');
 if(edge!==undefined&&(!/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(edge)||+edge>60000000))throw Error('边沿保护时间为 0～60000000 µs。');
 if(opt.logic&&!opt.current)throw Error('--logic 需要 --current 同步 CSV。');
 if(opt.logic&&opt.freeze)throw Error('交样首轮不接收外加同步记录。');
 if(opt['gates-csv']&&fs.existsSync(gatesFile))throw Error('不会覆盖现有的同步记录表。');
 if(join!==undefined&&!/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(join))throw Error('请用毫秒数设置 --join-ms。');
 const joinMS=require('./bursts.js').gap(join===undefined?undefined:Number(join));
 if(!opt.current&&(opt['bursts-csv']||join!==undefined||opt['compare-current']||opt['use-current']||opt['keysight-s-a']))throw Error('请提供 --current 原始记录.csv');
 if(!opt['compare-current']&&(opt['single-change']||opt['same-boundary']))throw Error('比较开关需要 --compare-current 复测.csv');
 if(!opt['compare-design']&&(opt['compare-page']||opt['battery-voltage']))throw Error('请配合 --compare-design 使用对比选项');
 if(opt['compare-design']&&(!/\.(?:enet|json|eprj2|eprj3)$/i.test(input)||opt.freeze))throw Error('仅支持两份嘉立创网表或原理图工程的设计对比，不能与交样封存合用');
 if(opt['compare-page']&&!/\.eprj[23]$/i.test(opt['compare-design']))throw Error('--compare-page 仅用于新版原生工程');
 if(opt['try-budget']&&(!opt.config||opt['try-divider']||opt['compare-design']||opt.freeze||!/\.(?:enet|json|eprj2|eprj3)$/i.test(input)))
  throw Error('--try-budget 需要工程与 --config 中的待机和分压条件，不能与其他对比或交样封存合用');
 if(opt['budget-choice']&&(!opt['try-budget']||!/^[123]$/.test(opt['budget-choice'])))
  throw Error('--budget-choice 需要配合 --try-budget 选择第 1、2 或 3 组');
 if(opt['try-divider']&&(opt['compare-design']||opt.freeze||!opt.config||!/\.(?:enet|json|eprj2|eprj3)$/i.test(input)))
  throw Error('--try-divider 需要原理图与 --config 中的分压条件，不能与另一版网表或交样封存合用');
 const pack=data();
 if(input==='--demo'){
  if(rest.length)throw Error('--demo 不读取额外参数');
  for(const a of pack.examples)Triage.run(Sense.run(a.raw,a.env,pack),a.env,{...a.book,log:a.log,fw:a.fw});
  out(dest,render(pack));console.log('已检查并内嵌 '+pack.examples.length+' 个可交互案例。');return;
 }
 const fileJSON=(f,max=16)=>{if(fs.statSync(f).size>max*1048576)throw Error('文件过大，请缩小至 '+max+' MiB 内');return JSON.parse(fs.readFileSync(f,'utf8').replace(/^\uFEFF/,''))};
 let intake;
 if(/\.zip$/i.test(input)){
   if(opt.config||opt.page||opt.locate||opt.lcsc||opt.manuals)throw Error('交样 ZIP 已包含工况，不能同时指定工况、图页或在线查询');
   const reader=require('./intake.js');
   if(fs.statSync(input).size>reader.maxZip)throw Error('交样 ZIP 超出 19 MiB');
   intake=reader.open(fs.readFileSync(input));
 }
 if(opt.freeze&&(!intake||opt.observations||opt['compare-current']))throw Error('--freeze 只接受交样 ZIP 的首轮输入，不能含有复测或历史记录');
 const conf=intake?intake.env:opt.config?fileJSON(opt.config,2):{};
 if(!conf||typeof conf!=='object'||Array.isArray(conf))throw Error('工况需要 JSON 对象');
 require('./loss-flags.cjs').apply(conf,opt.floor,intake);
 require('./loss-flags.cjs').trial(conf,opt,intake);
 if(opt['use-current']&&conf.lossFloor?.wholeInput)throw Error('波形均值不能作为恒定输入的整板读数。请撤销 --use-current 或 --whole-input。');
 if(!opt['find-load']&&(opt['trial-current']||opt['trial-voltage']))throw Error('假设读数需要配合 --find-load。');
 if(opt['find-load']){
  if(intake||conf.isolation!==undefined||opt.freeze)throw Error('--find-load 不能与交样包、首轮封存或已有 isolation 条件混用。');
  const [from,ref,V]=opt['find-load'],amp=opt['trial-current'],volts=opt['trial-voltage'];
  const numeric=x=>{
   if(!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(x)||!Number.isFinite(+x))throw Error('试算条件需填写十进制数。');
   return +x;
  };
  conf.isolation={origin:amp||volts?'scenario':'plan',model:'single',from,ref,sourceV:numeric(V),
   sourceErrorMV:5,resTolerancePct:1,meterMOhm:10,meterTolerancePct:1,meterErrorMV:2};
  if(amp){
   const [totalUA,currentErrorUA,lo,hi]=amp.map(numeric);
   Object.assign(conf.isolation,{totalUA,currentErrorUA,otherUA:{lo,hi}});
  }
  if(volts)conf.isolation.readings=volts.map(([point,a,b])=>b===undefined?{point,mv:numeric(a)}:{point,normalMV:numeric(a),mv:numeric(b)});
 }
 if(conf.mux)throw Error('组合案例请在演示页使用。外部工程模式只读取提供的网表。');
 let raw,drc=null,map,mapNotice,project,modeNotice;
 const direct=opt['project-files'];
 if(direct&&(!/\.eprj3$/i.test(input)||opt.locate||/\.eprj2$/i.test(opt['compare-design']||'')))throw Error('--project-files 需要 .eprj3 入口，不能配合 --locate 或 .eprj2');
 const readSource=(file,page,locate)=>direct&&/\.eprj3$/i.test(file)?require('./project-reader.cjs').readProject(file,page):source(path.resolve(file),page,locate);
 if(opt.locate&&!/\.eprj[23]$/i.test(input))throw Error('--locate 需提供带原理图的 .eprj3 或 .eprj2 工程');
 if(intake)raw=intake.raw;
 else if(/\.(?:cir|sp|spice|ckt|net)$/i.test(input)){
   if(fs.statSync(input).size>8*1024*1024)throw Error('SPICE 超出 8 MiB');
   raw=read.parse(fs.readFileSync(input,'utf8'),input);
 }else({raw,drc,map,mapNotice,project,modeNotice}=readSource(input,opt.page,!!opt.locate));
 const notes=project?require('./project-files.js').notes(project):[];
 if(modeNotice)notes.unshift(modeNotice);
 if(mapNotice)notes.push('原理图预览不可用。'+mapNotice);
 if(opt.lcsc){
   if(raw.format==='SPICE')throw Error('SPICE 文本没有立创编号');
   const ids=[...new Set(require('./engine.js').itemList(raw).map(q=>q.sku).filter(s=>/^C[1-9]\d{1,10}$/.test(s)))];
   if(ids.length>256)throw Error('在线查询单次限 256 个不同编号');
   const fresh=ids.length?require('./lookups.cjs').query(ids):[];
   pack.catalog=[...pack.catalog.filter(x=>!ids.includes(x.code)),...fresh];
   notes.push('系统库请求 '+ids.length+' 项，唯一命中 '+fresh.filter(q=>q.state==='exact').length+' 项。');
 }
 if(opt.manuals){
   const ids=Object.keys(pack.facts);
   const snapshots=await require('./manuals.cjs').verify(path.resolve(__dirname,'refs'),ids);
   pack.facts={...pack.facts,...snapshots};notes.push('已重新核对 '+Object.keys(snapshots).length+' 份原厂资料。');
 }
 if(intake?.flags.length)notes.push('请复核交样包中的名称是否含有答案或私密信息。');
 require('./bench-flags.cjs').configure(opt,conf,intake,raw,pack);
 const sample={id:'input',name:intake?intake.id+'.zip':path.basename(input),intakeId:intake?.id,raw,drc,map,project,env:conf,
   caption:intake?(intake.practice?'交样演练':'首轮交样')+' · 网表与工况，实物来源待核对':(project?'文件夹直读 · 未运行原生 DRC':drc?'原生 CLI 读取的副本':'本地网表'),notes};
 const book=sample.book=Labbook.read();
 if(opt.observations){
    const mem=fileJSON(opt.observations);
    const recs=Array.isArray(mem)?mem:mem.session?.book?.records||mem.observations;
    if(!Array.isArray(recs))throw Error('请使用工作台导出记录或包含 scope 的测量数组');
    book.records=Labbook.read({records:recs}).records;book.lab=mem.session?.book?.lab===true;
 }
 let primaryLog;
 if(opt.current){
  const readLog=async f=>{
    if(fs.statSync(f).size>W.maxBytes)throw Error('CSV 不能超过 256 MiB');
    const x=await W.fromStream(path.basename(f),fs.createReadStream(f,{highWaterMark:524288}),conf.thresholdUA??null,{keysightSA:!!opt['keysight-s-a'],joinMS});
    if(x.info.assumption){notes.push(x.title+' · '+x.info.assumption);console.log('表头单位',x.info.assumption)}
    return x;
  };
  const first=await readLog(opt.current);
  if(opt.logic)primaryLog=first;
  const saveGroups=(log,suffix)=>{
    if(!opt['bursts-csv'])return;
    const file=dest.replace(/\.html$/i,suffix+'.csv');
    if(fs.existsSync(file))throw Error('不会覆盖已有的电流分组表，请换一个输出文件名。');
    if(log.report.bursts.state==='empty'){notes.push(log.title+' 没有可分组的活动，未输出分组表。');return}
    artifacts.push([file,W.groupCSV(log)]);
  };
  if(opt['compare-current']){
    const second=await readLog(opt['compare-current']);
    const pair=W.pair(first.series,second.series,{threshold:conf.thresholdUA,joinMS});
    first.report=pair.first;second.report=pair.second;
    saveGroups(second,'-after-bursts');
    book.after=W.portable(second);
    book.oneChange=!!opt['single-change'];book.sameBoundary=!!opt['same-boundary'];
  }
  saveGroups(first,'-bursts');
  sample.log=W.portable(first);book.waveBound=!!opt['use-current'];book.lab=first.synthetic;
 }
 if(opt.firmware){
  if(fs.statSync(opt.firmware).size>3145728)throw Error('固件源文件限 3 MiB');
  const code=fs.readFileSync(opt.firmware,'utf8');
  sample.fw={name:path.basename(opt.firmware),synthetic:code.trim().replace(/\r/g,'')===Timing.sample().trim(),...M.firmware(code)};
 }
 pack.imported=sample;
 const result=Sense.run(raw,conf,pack);
 if(opt['pad-snapshot']){
   sample.benchMap=require('./bench-flags.cjs').layout(opt['pad-snapshot'],result.analysis.circuit);
   notes.push('测点位置来自指定的 PCB 快照，已逐脚对齐 '+sample.benchMap.matched+' 个连接焊盘。请确认硬件版本与方向。');
  }
  if(opt.logic){
   const sync=require('./logic.js');
   sync.attach(primaryLog,result.analysis.circuit,opt.logic,edge===undefined?undefined:Number(edge));
   sample.log=W.portable(primaryLog);
   if(opt['gates-csv'])artifacts.push([gatesFile,sync.rows(primaryLog,opt.logic)]);
   primaryLog=null;
 }
 let revision,appendix='';
 if(opt['compare-design']){
  const file=opt['compare-design'],other=readSource(file,opt['compare-page'],!!opt.locate&&/\.eprj[23]$/i.test(file));
  if(other.notes)notes.push(...other.notes.map(t=>'新版 B · '+t));
  if(other.mapNotice)notes.push('新版原理图预览不可用。'+other.mapNotice);
  sample.revision={name:path.basename(file),raw:other.raw,map:other.map,project:other.project,drc:other.drc,batteryV:opt['battery-voltage']!=null?Number(opt['battery-voltage']):null};
 }
 if(opt['try-divider']){
  const pf=result.preflight,matched=pf.dividers.filter(q=>q.pin===opt['try-divider']&&q.index!=null);
  if(matched.length!==1||Object.keys(conf.overrides||{}).length)throw Error('需唯一匹配已配置的分压引脚，并移除临时改值');
  const q=matched[0],t=pf.dividerTrials[q.index],x=t.trials[0];
  if(!x)throw Error('没有可对比的等比例试算候选。请先在不带 --try-divider 的报告中查看限制。');
  const copy=require('./divider.js').draft(raw,q,x);
  sample.revision={name:'试算副本 · '+q.pin+' · E24',raw:copy,batteryV:pf.batteries.length===1?t.limits.sourceV:null,simulated:true};
 }
 if(opt['try-budget']){
  const pf=result.preflight,t=pf.standbyPlans.find(q=>q.source===opt['try-budget']);
  if(!t||Object.keys(conf.overrides||{}).length)throw Error('需匹配已配置的待机预算，并移除临时改值');
  const j=t.joint,q=pf.dividers.find(q=>q.pin===j.pin&&q.id===t.source);
  const selected=Number(opt['budget-choice']||1),choice=j.choices?.[selected-1];
  if(!q||!choice||choice.unchanged)throw Error(j.reason||'所选候选不存在或与原值相同');
  sample.revision={name:'待机预算试算 · '+t.days+' 天 · '+q.pin+' · 第 '+selected+' 组',raw:require('./divider.js').draft(raw,q,choice),
    batteryV:pf.batteries.length===1?t.sourceV:null,simulated:true};
 }
 if(sample.revision){
  const compare=require('./revision.js'),pair=sample.revision;
  revision=compare.compare(raw,pair.raw,conf,pack,{batteryV:pair.batteryV,simulated:pair.simulated});
  appendix='\n'+compare.markdown(sample.name,pair.name,revision);
  console.log('改版对比',sample.name,'→',pair.name,revision.totals.wires,'处接线变化',revision.counts);
 }
 const {analysis:a,power:p,trace:d}=result;
 require('./bench-flags.cjs').capture(opt,result,conf,book);
 const plan=Triage.run(result,conf,{...book,log:sample.log,fw:sample.fw});
 if(conf.resistorTrial!==undefined){
  if(!result.preflight.resistorTrial||plan.restricted||plan.lossCheck?.state==='conflict')throw Error('请先核对端口、测量读数和输入限制，再单独试改阻值。');
  for(const line of require('./resistor-trial.js').lines(result.preflight.resistorTrial))console.log('阻值对照试算',line);
 }
 const payload={revision,file:sample.name,intakeId:intake?.id,settings:conf,drc,importNotes:notes,currentLog:sample.log,firmware:sample.fw,...Sense.summary(result),triage:Triage.summary(plan),
  session:{schema:2,revision:sample.revision,id:'input',name:sample.name,view:revision?'revision':'plan',book,raw,map,project,initial:conf,log:sample.log}};
 let serialized=JSON.stringify(payload,null,2)+'\n';
 if(Buffer.byteLength(serialized)>67108864)serialized=JSON.stringify(payload)+'\n';
 if(Buffer.byteLength(serialized)>67108864)throw Error('可恢复记录超过 64 MiB，请先分开复核或减小输入');
 const rendered=render(pack);
 if(opt.freeze)require('./field.cjs').writeKit(Buffer.from(serialized),intake.id,dest.replace(/\.html$/i,'-first'));
 out(dest,rendered);out(report,serialized);
 for(const [target,csv] of artifacts)out(target,csv);
 if(opt.markdown)out(md,Labbook.checklist(sample.name,result,plan,conf,sample)+appendix);
 if(project)for(const note of notes)console.log(note);
 if(result.preflight.isolation){
  const probe=require('./isolation.js'),t=result.preflight.isolation,p=t.choice.next;
  console.log('测点筛选',probe.describe(t));
  if(t.model==='single'){
   const m=t.limits;
   console.log('假设仅有一处未知到参考端的电阻。',m.sourceV,'V ±'+m.sourceErrorMV+' mV，电阻公差至少 ±'+m.resTolerancePct+'%，电压表 '+m.meterMOhm+' MΩ ±'+m.meterTolerancePct+'%，读数 ±'+m.meterErrorMV+' mV。');
   console.log('无额外负载的输入电流',probe.interval(t.baseline.load,'µA'));
   for(const s of t.remaining)if(s.site)console.log(s.label,'· 供电端增量',probe.interval(s.sourceExtraUA,'µA'),'· 负载支路',probe.interval(s.tapUA,'µA'));
   if(t.remaining.some(q=>!q.site))for(const q of t.detection)console.log('相对无额外负载',probe.detection(q));
   if(t.calibrated){
    const paired=require('./isolation-pair.js');
    console.log('同板高阻对照 · 仅待查值与加基准的候选数',t.calibrated.without,'→',t.calibrated.with);
    for(const r of t.calibrated.points)console.log(paired.describe(r,probe.interval));
    console.log(paired.guidance());
   }else if(t.origin==='plan'){
    for(const r of t.pairPlan)if(r.below>r.unpaired)console.log('同板基准',probe.comparison(r));
   }
   if(t.verify)console.log('交叉复核',probe.verify(t.verify),'·',t.verify.key);
   const optional=t.choice.optional||t.split?.choice?.optional;
   if(optional)console.log(probe.optional(optional),'·',optional.key);
   if(t.split){
    const z=t.split;
    console.log('独立支路复核',require('./isolation-split.js').describe(z));
    console.log(z.note);
    for(const b of z.choice?.next?.bands.slice(0,12)||[])console.log('  ',probe.interval(b),'·',b.states.slice(0,3).map(k=>z.remaining.find(s=>s.id===k).label).join(' / '));
   }
  }
  if(p)for(const b of p.bands.slice(0,12))console.log('  ',probe.interval(b),'·',b.states.slice(0,8).map(k=>t.remaining.find(s=>s.id===k).label).join(' / '),b.states.length>8?'等 '+b.states.length+' 种':'');
  if(p?.bands.length>12)console.log('  另有',p.bands.length-12,'段读数范围，见完整报告。');
  if(t.choice.blockedPairs&&t.model!=='single')console.log(probe.precision(t));
  for(const s of t.notes)if(s.startsWith('参考端'))console.log('请核对',s);
  console.log('条件编号',t.binding,'· 完整区间见 JSON 的 preflight.isolation');
  console.log('以下是独立的整板排查，未套用测点筛选的模型与读数。');
 }
 if(result.preflight.lossFloor)for(const line of require('./loss-floor.js').lines(result.preflight.lossFloor,plan.lossCheck))console.log('电阻损耗下限',line);
 console.log(plan.simulation?'演练排查':'本次排查',plan.meter||'待确认测量电源',plan.queue.length,'项');
 if(opt['scope-csv'])console.log('双通道电压',plan.history.at(-1).assessment?.message);
  for(const [i,t] of plan.queue.entries())console.log('  '+(i+1)+'. '+t.title,t.points.slice(0,6).join(' · '));
 if(plan.comparison)console.log('均值前减后',+plan.comparison.delta.toFixed(4)||0,'µA',plan.comparison.verdict,plan.comparison.problems.join('。'));
 console.log(sample.name,a.circuit.totals,'可疑收发路径',d.candidates.filter(v=>v.state!=='inactive').length,'外部上拉待复核',p.pads.filter(v=>v.status!=='ok').length);
 for(const u of d.modes.pins.filter(q=>q.profile))console.log('外设模式待核实',u.id,u.chip,u.label,u.net);
 if(sample.fw)console.log('固件文本线索',sample.fw.hits.length,'条，尚未验证实际运行状态。');
 if(sample.log?.sync)for(const line of require('./logic.js').lines(sample.log))console.log(line);
 if(sample.log?.report?.bursts?.state==='ok'){
   const w=sample.log.report,z=w.bursts,k=z.periods[0];
   console.log('越阈分组',w.count,'段 →',z.count,'组，合并上限',z.joinMS,'ms，每组额外电量',+z.per.toFixed(5),'µC。');
   if(k)console.log('重复间隔线索',+(k.period*1000).toFixed(4),'ms，',k.runs,'串 /',k.count,'组，折合',+k.ua.toFixed(4),'µA。不能单凭间隔认定唤醒源。');
   const d=plan.comparison?.bursts;
   if(d)console.log('电流差分解（前减后）　组频率',+d.frequency.toFixed(4),'µA，单组电量',+d.charge.toFixed(4),'µA。仅作算术分解。');
 }
 if(sample.log)console.log(sample.log.synthetic?'合成演练':'本地采样','平均电流',+sample.log.report.mean.toFixed(4),'µA',sample.log.report.kind);
 for(const b of result.preflight.batteries)console.log('电池端复核',require('./preflight.js').describe(b));
 for(const q of result.preflight.dividers)console.log('分压节点',require('./divider.js').describe(q));
 for(const t of result.preflight.dividerTrials)console.log('分压试算',require('./divider.js').constraints(t),require('./divider.js').summary(t),...t.caution);
 const labels=require('./rail-names.js');
 for(const g of result.preflight.railNames){
  console.log('同电压标注',labels.describe(g).join('\n  '));
  for(const m of g.members)for(const hint of m.hints)console.log('  '+hint.label,hint.url);
 }
 const lights=require('./indicators.js');
 for(const g of result.preflight.indicators.groups)console.log('指示灯分组',lights.describe(g),g.branches.map(e=>e.led+' / '+e.resistor+' '+e.plus+' − '+e.minus).join('，'));
 if(result.preflight.indicators.seen>result.preflight.indicators.accepted)console.log('另有',result.preflight.indicators.seen-result.preflight.indicators.accepted,'只指示灯需人工核对。');
 const standby=require('./standby.js');
 for(const t of result.preflight.standbyPlans)console.log('待机预算',standby.summary(t),standby.proposal(t.joint),standby.reserveText(t.joint.reserve));
 const off=require('./power-off.js');
 for(const q of result.preflight.powerOffPaths){
  const t=result.preflight.powerOffChecks[q.index];
  console.log('关机复核',off.describe(q));
  if(t)console.log(off.summary(t),off.next(q,t),...t.notes);
 }
 for(const q of result.preflight.supplyPaths)if(q.index==null)console.log('供电候选',require('./supply.js').describe(q));
 for(const q of result.preflight.checks.slice(0,12)){
  console.log('投板前复核',q.text);
  if(q.batteryTrial)console.log('电阻估算',require('./supply.js').resistorText(q));
 }
 if(drc)console.log('原生检查',drc.passed,drc.issues.length);
 if(map)console.log('原理图定位',map.pageName,map.pins.length,'个引脚',map.found,'/',map.total,'个器件');
 if(mapNotice)console.warn('原图预览',mapNotice);
 console.log('结果仅在已建模范围与给定工况下有效。已输出',dest,report);
}
module.exports={data,render,main,builtins};
if(require.main===module)main(process.argv.slice(2)).catch(e=>{console.error(e.message);process.exitCode=1});
