'use strict';
function RevisionUI(api){
 const {$,h,short,btn,card,tag,text,actions,more,rows,read,pack,refresh,go,download,showError,showDialog,toast}=api;
 const sessions=new WeakMap(),engine=Revision;
 let ticket=0;
 function set(item,pair){
  if(!pair){sessions.set(item,null);return}
  if(typeof pair.name!=='string'||pair.name.length>300||!pair.raw)throw Error('缺少新版网表或文件名');
  const clean={name:pair.name,raw:pair.raw,batteryV:pair.batteryV??null};
  if(pair.simulated===true)clean.simulated=true;
  if(pair.map)clean.map=PinMap.validated(pair.map);
  if(pair.project)clean.project=ProjectFiles.validated(pair.project,pair.raw);
  if(pair.drc&&typeof pair.drc.passed==='boolean'&&Array.isArray(pair.drc.issues))clean.drc={passed:pair.drc.passed,issues:pair.drc.issues.map(()=>({}))};
  sessions.set(item,{pair:clean,filter:'all'});
 }
 function load(){
  const {item}=read();
  if(!sessions.has(item))set(item,item.revision);
  return sessions.get(item);
 }
 function solve(data){
  const {item,env}=read();
  if(!data)return null;
  if(data.env!==env||!data.report){
   const q=engine.compare(item.raw,data.pair.raw,env,pack,{batteryV:data.pair.batteryV,simulated:data.pair.simulated});
   data.report=q;data.env=env;
  }
  return data.report;
 }
 function reportPair(){
  const data=load();
  return data?{pair:data.pair,report:solve(data)}:null;
 }
 function reset(item){sessions.delete(item);ticket++}
 const stateName={raised:'新增或升高',unverified:'无法确认',reduced:'降低',remains:'仍需关注'};
 const classes={raised:'danger',unverified:'ask',reduced:'ok',remains:'risk'};
 const types={lossFloor:'电阻损耗下限',battery:'电池常接支路',divider:'分压与采样',pad:'接口上拉',voltage:'工作电压',bus:'总线',supply:'供电能力',cap:'电容标注',return:'回流引脚',led:'指示灯'};
 const demo=()=>actions(btn('rvExample','上拉改接电源','','host'),btn('rvExample','调整反馈和上拉电阻','','risk'));
 function empty(){
  const {item,result}=read(),ready=result.analysis.circuit.format==='JLCEDA'&&!result.mux&&!item.intakeId;
  return '<section class="card rv-empty"><h2>两版原理图对比</h2>'+
    text('两份网表在相同工况下重新计算。对照改动前后的引脚接线、器件参数和风险，排查因缺件或模型丢失而消失的提示。')+
    '<div class="rv-pair"><div><small>原版 A</small><b>'+short(ready?item.name:'先导入原版 .enet',60)+'</b>'+
    (ready?text('按这份网表的工况对比。'):actions(btn('open','导入原版网表','primary'),btn('folder','原版工程文件夹')))+'</div><div id="rvDrop"><small>新版 B</small><b>'+
    (ready?'拖入改版后的 .enet':'随后选择新版网表')+'</b>'+(ready?actions(btn('rvPick','选择新版网表','primary'),btn('folder','新版工程文件夹','','second')):text('需要带有位号和脚号的两份原理图。'))+
    '</div></div>'+text('两份文件只在本机处理。实测读数和波形不会带到新版。')+'</section>'+
    card('先看两个原生工程对照',text('点选一组，载入嘉立创 EDA 已导出的两份网表。')+demo());
 }
 function itemRow(t){
  let meter='';
  if(t.kind==='battery'&&Number.isFinite(t.deltaPerV)){
   const vals=[t.before,t.after].map(s=>parseFloat(s)),top=Math.max(...vals);
   if(top>0&&vals.every(Number.isFinite))meter='<div class="rv-bars" aria-hidden="true">'+vals.map(x=>'<i style="width:'+Math.max(.35,x*100/top)+'%"></i>').join('')+'</div>';
  }
  return '<article class="rv-item"><div class="between"><div><small>'+h(types[t.kind]||'其他')+'</small><b>'+short(t.ref,96)+'</b></div>'+
    tag(classes[t.state],stateName[t.state])+'</div><div class="rv-from"><span>'+h(t.before)+'</span><span aria-hidden="true">→</span><strong>'+h(t.after)+'</strong></div>'+meter+text(h(t.why))+'</article>';
 }
 function controls(d){
  return '<div class="rv-tabs">'+['all',...Object.keys(stateName)].map(k=>'<button data-act="rvFilter" data-key="'+k+'" aria-pressed="'+(d.filter===k)+'">'+
    (k==='all'?'全部':stateName[k])+' <b>'+(k==='all'?Object.values(d.report.counts).reduce((a,b)=>a+b,0):d.report.counts[k])+'</b></button>').join('')+'</div>';
 }
 function listing(d){
  const matches=d.report.findings.filter(t=>d.filter==='all'||d.filter===t.state);
  return controls(d)+(matches.map(itemRow).join('')||text('当前分类下没有列出的核对项。'));
 }
 function targets(item,d){
  if(!item.map||!d.pair.map)return [];
  const pins=m=>new Set(m.pins.flatMap(t=>[t.id,t.id+'.'+t.no]));
  const left=pins(item.map),right=pins(d.pair.map);
  return d.report.changes.filter(t=>left.has(t.part)&&right.has(t.part)).slice(0,50);
 }
 function locate(d,k){
  const {item}=read(),list=targets(item,d),current=list[+k];
  if(!current)throw Error('当前改动没有可比较的图页坐标');
  const one=(o,label,value)=>{
   const ids=o.map.pins.filter(p=>current.part===p.id||current.part===p.id+'.'+p.no).map(p=>p.id+'.'+p.no);
   return '<div><small>'+label+' · '+short(o.map.pageName,28)+'</small><b>'+short(value,70)+'</b>'+PinMap.display(o.map,ids,h,null,true)+'</div>';
  };
  showDialog('原图对照 · '+current.part+' '+current.field,'<div id="rvLocate">'+
   actions(...list.map((t,i)=>btn('rvSpot',t.part+' '+t.field,i===+k?'primary':'',i)))+
   '<div class="rv-pair">'+one(item,'原版 A',current.before)+one(d.pair,'新版 B',current.after)+'</div>'+
   text('左右分别按本版原理图的位号和脚号定位。橙圈为连接点，坐标与画面比例可不同。只列出两张图页都能定位的前 50 项。')+'</div>');
 }
 function draw(){
  const d=load();if(!d)return empty();
  const {pair}=d,{item}=read(),q=solve(d),t=q.totals;
  const title=z=>'<b>'+short(z.name,60)+'</b>'+text(z.project?h(ProjectFiles.notes(z.project).join(' ')):z.drc?'原生原理图检查 '+(z.drc.passed?'通过':'待复核')+' · '+z.drc.issues.length+' 条':'按网表复算，未运行原生检查');
  const counts=[t.wires+' 处接线',t.fields+t.names+' 处属性或脚名',t.added+' 个新增器件',t.removed+' 个移除器件',t.renamed+' 个网名'];
  const changes=q.changes.map(z=>[h(z.part),h(z.field),h(z.before),h(z.after)]);
  const wired=changes.length||q.renames.length;
  const c=q.counts,lead=c.raised?c.raised+' 项风险新增或升高':c.unverified?c.unverified+' 项变化无法确认':c.reduced?c.reduced+' 项风险或损耗降低':c.remains?c.remains+' 项仍需关注':'没有可比较的已覆盖风险';
  const canLocate=targets(item,d).length>0;
  return card('改版对比 · '+t.shared+' 个共同位号',
    '<div class="rv-lead '+(c.raised?'alert':c.unverified?'caution':'')+'">'+h(lead)+'</div>'+
    '<div class="rv-pair"><div><small>原版 A</small>'+title(item)+'</div><div id="rvDrop"><small>新版 B</small>'+title(pair)+'</div></div>'+
    '<div class="rv-count">'+counts.map(v=>'<span>'+h(v)+'</span>').join('')+'</div>'+
    actions(...(canLocate?[btn('rvSpot','对照原图','primary','0')]:[]),btn('rvPick','更换新版网表'),btn('folder','新版工程文件夹','','second'),btn('rvDownload','导出对比单'),
     d.previous?btn('rvRestore','恢复上一份网表'):btn('rvClear','移除对比','linkbtn'))+
    (q.batteryCount===1?'<div class="rv-volts"><label>电池支路对比电压 (V)<input type="number" id="rvV" step="any" placeholder="自动或按每伏" value="'+h(pair.batteryV??'')+'"></label>'+btn('rvVoltage','按此电压复算')+'</div>':'')+
    text(h(engine.summary(q)))+
    (q.batteryCount?text('对比电压只用于估算电阻支路。'):'')+
    q.notes.map(n=>'<div class="rv-warning">'+h(n)+'</div>').join(''))+
    (q.probes?card('负载检测范围','<div id="rvProbe">'+text(h(q.probes.note))+
     text('无额外负载时的输入电流　'+h(Isolation.interval(q.probes.beforeUA,'µA'))+' → '+h(Isolation.interval(q.probes.afterUA,'µA')))+
     rows(['待查端','版本','端口源阻抗','红 − 黑','可检出阻值低于'],q.probes.entries.flatMap(e=>[['A',e.before],['B',e.after]].map(([name,x])=>[h(e.site),name,h(x.impedance),h(x.probe),h(x.threshold)])))+'</div>'):'')+
    card('前后复核','<div id="rvRows">'+listing(d)+'</div>'+text('“降低”仅适用于当前条件。无法确认的项目仍要核对。实测记录只属于原版。')+
    more('本次比较范围与记录',text('覆盖电池电阻网络、分压源阻抗、开关供电能力、接口上拉、电压约束、总线和部分器件属性。器件内部状态、PCB 走线、软件行为及实际功耗需另行确认。')+
     text('缺少工作模型的器件数　'+q.coverage.before.length+' → '+q.coverage.after.length)+
     text('导出记录包含两份网表，请自行保管。')+actions(btn('export','保存双版记录')))+
    more('载入其他演示',demo()))+
    card('接线与属性变化',wired?more('查看改动明细',rows(['位置','属性','原版 A','新版 B'],changes.concat(q.renames.map(z=>[z.pins.length+' 个端点','网名',h(z.before),h(z.after)]))),changes.length+q.renames.length<=6):text('在比较的属性和端点范围内没有改动。'));
 }
 function install(item,pair){
  const restore=load();
  try{
   set(item,pair);
   if(pair.simulated&&restore)load().previous=restore.pair.simulated?restore.previous:restore;
   solve(load());refresh('revision');
  }
  catch(e){sessions.set(item,restore);throw e}
 }
 async function open(file){
  if(!file)return;
  const {item}=read(),current=++ticket;
  try{
   if(!/\.(?:enet|json)$/i.test(file.name)||file.size>16777216)throw Error('请选择 16 MiB 以内的新版 .enet 或等效网表 JSON');
   const raw=CircuitIO.parse(await file.text(),file.name);
   if(item!==read().item||current!==ticket||read().mode!=='revision')return;
   install(item,{name:file.name,raw});toast('已按两份原图重算，未带入测量数据');
  }catch(e){if(item===read().item&&current===ticket)showError(Error('未替换新版网表。'+e.message))}
 }
 function act(a,k){
  if(a==='rvPick')return $('revFile').click();
  if(a==='rvExample'){
   const match=pack.examples.find(q=>q.id===(k==='host'?'local':'nominal'));
   go(k);install(read().item,{name:match.name,raw:match.raw,drc:match.drc,map:match.map});return;
  }
  const {item}=read(),d=load();
  if(a==='rvClear'){ticket++;set(item,null);refresh('revision');return}
  if(a==='rvRestore'&&d?.previous){ticket++;sessions.set(item,d.previous);refresh('revision');return}
  if(!d)throw Error('请先导入新版网表');
  if(a==='rvSpot')return locate(d,k);
  if(a==='rvFilter'){
   d.filter=k;$('rvRows').innerHTML=listing(d);
   $('rvRows').querySelector('button[aria-pressed="true"]')?.focus({preventScroll:true});return;
  }
  if(a==='rvVoltage'){
   const el=$('rvV');
   if(el.validity.badInput)throw Error('请填写有效的电压');
   install(item,{...d.pair,batteryV:el.value.trim()===''?null:Number(el.value)});return;
  }
  if(a==='rvDownload')download('SenseQ-改版对比.md',engine.markdown(item.name,d.pair.name,solve(d)),'text/markdown');
 }
 return {draw,open,act,install,reportPair,reset,set,load,cancelRead:()=>ticket++,forItem:item=>sessions.get(item)?.pair||null};
}
