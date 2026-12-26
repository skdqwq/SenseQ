'use strict';
(()=>{
 const pack=JSON.parse(document.getElementById('bundle').textContent);
 const $=id=>document.getElementById(id),h=x=>String(x??'').replace(/[&<>"']/g,t=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[t]));
 const short=(x,k=75)=>{const z=String(x??'');return h(z.length>k?z.slice(0,k)+'…':z)};
 const num=(v,d=3)=>Number.isFinite(v)?String(+v.toFixed(d)):'—',u=(v,unit,d=3)=>Number.isFinite(v)?num(v,d)+' '+unit:'—';
 const V=v=>u(v,'V',4),UA=v=>u(v,'µA',2),ohm=v=>v>=1000?u(v/1000,'kΩ',3):u(v,'Ω',2);
 const isnum=Number.isFinite,cl=x=>JSON.parse(JSON.stringify(x));
 const tag=(status,label)=>'<span class="tag '+h(status)+'">'+h(label||({ok:'条件内',ask:'待核实',risk:'有风险',danger:'越过绝对上限'})[status]||status)+'</span>';
 const arrow=a=>a.filter(x=>x!=null&&x!=='').map(h).join(' → ');
 const btn=(act,v,css='',x='')=>'<button class="'+css+'" data-act="'+act+'" data-key="'+h(x)+'">'+h(v)+'</button>';
 const text=(a,b='')=>'<p class="help">'+a+'</p>'+b;
 const box=(a,t='')=>'<div class="callout '+t+'">'+a+'</div>';
 const card=(title,b,right='')=>'<section class="card">'+(title?'<div class="between"><h2>'+title+'</h2>'+right+'</div>':'')+b+'</section>';
 const actions=(...b)=>'<div class="actions">'+b.join('')+'</div>';
 const flow=items=>'<div class="flow">'+items.map(([a,b,c])=>'<div class="step '+(c||'')+'"><small>'+h(a)+'</small><b>'+h(b)+'</b></div>').join('<span class="arr">→</span>')+'</div>';
 const metrics=items=>'<div class="metrics">'+items.map(([label,v,tip,css])=>'<div class="metric"><small>'+h(label)+'</small><b class="'+(css||'')+'">'+h(v)+'</b>'+(tip?'<small>'+h(tip)+'</small>':'')+'</div>').join('')+'</div>';
 const rows=(ths,trs)=>'<div class="table"><table><thead><tr>'+ths.map(x=>'<th>'+x+'</th>').join('')+'</tr></thead><tbody>'+trs.map(t=>'<tr>'+t.map(y=>'<td>'+y+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
 const hero=(k,t,b)=>'<section class="hero"><div class="eyebrow">'+k+'</div><h2>'+t+'</h2>'+b+'</section>';
 const stack=a=>'<div class="stack">'+a.map(([label,v],i)=>'<div><i>'+String(i+1).padStart(2,'0')+'</i><div><h3>'+label+'</h3><p>'+v+'</p></div></div>').join('')+'</div>';
 const more=(k,v,opened=false)=>'<details'+(opened?' open':'')+'><summary>'+k+'</summary>'+v+'</details>';
 const ext=(url,t)=>/^https:\/\//i.test(url)?'<a target="_blank" rel="noreferrer noopener" href="'+h(url)+'">'+h(t)+' ↗</a>':h(t);
 const field=(id,name,v='',placeholder='',kind='number')=>{
  const unit=kind==='number'&&DeskUnits.kind(id);
  return '<label>'+h(name)+'<input '+(unit?'type="text" data-unit="'+unit+'" autocomplete="off" spellcheck="false" inputmode="decimal" ':'type="'+kind+'" '+(kind==='number'?'step="any" ':''))+'id="'+id+'" value="'+h(v)+'" placeholder="'+h(placeholder)+'"></label>';
 };
 const fields=(...vs)=>'<div class="fields">'+vs.join('')+'</div>';
 const option=(v,s,which)=>'<option value="'+h(v)+'"'+(String(v)===String(which)?' selected':'')+'>'+h(s)+'</option>';
 const pick=(id,name,arr,sel)=>'<label>'+h(name)+'<select id="'+id+'">'+arr.map(t=>option(t[0],t[1],sel)).join('')+'</select></label>';
 const number=id=>{if(!$(id))return null;if($(id).validity.badInput)throw Error('请核对数字格式');const v=$(id).value.trim();if(v==='')return null;
   const unit=$(id).dataset.unit;
   if(unit)return DeskUnits.parse(v,unit,$(id).labels?.[0]?.firstChild?.textContent?.trim()||'数值');
   if(!isnum(+v))throw Error('需要数值');return +v};
 const tsv=ob=>JSON.stringify(ob,null,2);
 let item,env,result,baseline,mode='diagnose',experiment={},draftTrace=0,sim=false,fieldMode=false,compareNote='',timer,ready=false;
 let imported=pack.imported||null,cache=new Map();
 const logs=new Map(),files=new Map();
 const tabs={plan:'排查清单',connections:'引脚与网络',revision:'改版对比',diagnose:'电路分析',wave:'电流波形',review:'工作余量',coverage:'依据与范围',models:'模型验证'};
 const explorer=ProjectUI({$,h,short,btn,card,tag,text,actions,rows,more,option,download,read:()=>({item,result,mode})});
 let pending=null,projectTicket=0;
 const logicUI=LogicUI({$,h,u,num,UA,text,card,box,btn,pick,rows,more,field,actions,number,download,showDialog});
 const burstUI=BurstsUI({num,u,UA,h,card,text,box,more,rows,btn,fields,field,actions});
 const scope=ScopeUI(num);
 const workspace=PlannerUI({scope,burstUI,$,h,short,num,V,UA,ohm,isnum,cl,tag,btn,text,box,card,actions,metrics,rows,more,ext,field,fields,pick,number,showDialog,toast,download,
    read:()=>({item,env,result,sim,log:logs.get(item.id),fw:files.get(item.id),mode}),
    setLog:x=>logs.set(item.id,x||null),
    setFW:x=>files.set(item.id,x||null),
    compareDraft:(next,raw,name,batteryV)=>{
     update(next,'已保存试算条件，原工程未改动',true);
     revisions.install(item,{name,raw,batteryV,simulated:true});window.scrollTo(0,0);
    },
    redirect:(next,top=true)=>{if($('panel').open)$('panel').close();mode=next||mode;render();if(top)window.scrollTo(0,0)},
    refresh:()=>render(),config:()=>config(),jump:id=>go(id),change:(next,reset=false,manual=false)=>{if(reset)next=edits(next);update(next,'已按当前工况复算',!reset&&!manual)}
 });
 const revisions=RevisionUI({$,h,short,btn,card,tag,text,actions,more,rows,pack,go,download,showError,showDialog,toast,read:()=>({item,result,env,mode}),refresh:next=>{mode=next;render()}});

 // One prior import is kept only for this tab's lifetime. Keep the
 // measurement book, comparison and raw input together when switching.
 let prior=null;
 function park(reset=false){
   if(!imported)return null;
   const active=imported===item;
   if(active&&mode==='diagnose')capture();
   return {item:imported,reset,view:active?mode:'plan',trace:active?draftTrace:0,
    state:active?cl({env,experiment,sim,fieldMode}):cache.get('input'),
    log:logs.get('input'),fw:files.get('input'),book:workspace.snapshot('input'),
    revision:revisions.forItem(imported)};
 }
 function replaceInput(source){
   prior=park();
   imported=source;
 }
 function swap(){
   if(!prior)throw Error('本页没有可恢复的上一份工程。');
   const next=prior;prior=park();imported=next.item;
   if(next.state)cache.set('input',next.state);else cache.delete('input');
   for(const [dict,data] of [[logs,next.log],[files,next.fw]]){
    if(data===undefined)dict.delete('input');else dict.set('input',data);
   }
   workspace.restore('input',next.book);
   revisions.set(imported,next.revision);
   if($('panel').open)$('panel').close();
   go('input');mode=next.view;draftTrace=next.trace;
   render();toast('已切回 '+imported.name+'，按这份工程的条件复算');
 }
 const wb=Workbench({$,h,short,btn,pack,read:()=>({item,imported,prior,mode,result}),
   showDialog,go,swap,openFile,openProject,revision:f=>/\.eprj[23]$/i.test(f.name)?projectHelp(f,true):revisions.open(f),loadWave,showError,
   ticket:()=>{const id=++projectTicket;revisions.cancelRead();return {current:()=>id===projectTicket}}});
 function clicked(k){return pack.examples.find(q=>q.id===k)||imported}
 function showError(e){
   const el=$('panel').open?$('derror'):$('error');el.textContent=e.message||String(e);el.hidden=false;el.scrollIntoView({block:'nearest'});
 }
 const clear=()=>{$('error').hidden=$('derror').hidden=true};
 function toast(msg){const t=$('toast');t.textContent=msg;t.hidden=false;clearTimeout(timer);timer=setTimeout(()=>{t.hidden=true},3300)}
 function go(k,same=false){
   const next=clicked(k);if(!next)return;
   wb.invalidate();if(ready)wb.leaving();
   pending=null;projectTicket++;revisions.cancelRead();
   LogFile.stop();
   clearTimeout(timer);$('toast').hidden=true;
   const copy=cl(next.env),stored=same?null:cache.get(k);
   const base=Sense.run(next.raw,copy,pack),proposal=stored?.env||copy;
   const report=stored?Sense.run(next.raw,proposal,pack):base;
   item=next;env=proposal;baseline=base;result=report;
   mode=item.revision?'revision':['risk','nominal','bias','filter'].includes(item.id)?'review':item.id==='mux'?'diagnose':'plan';
   experiment=stored?.experiment||{};draftTrace=0;sim=!!stored?.sim;fieldMode=!!stored?.fieldMode;compareNote='';
   if(same){revisions.reset(item);cache.delete(k);logs.delete(k);files.delete(k)}
   if(item.fw&&!files.has(k))files.set(k,item.fw);
   if(item.syncDemo&&!logs.has(k)){
     const log=CurrentLog.fromText('SQ03-synthetic.csv',item.syncDemo.csv);
     SyncTrace.attach(log,report.analysis.circuit,item.syncDemo.rules);
     logs.set(k,log);
   }
   if(item.log&&!logs.has(k))logs.set(k,k==='timed'?CurrentLog.fromText(item.log.title,CurrentLog.sample()):item.log);
   workspace.enter(same);
   render();window.scrollTo(0,0);
 }
 function remember(){cache.set(item.id,cl({env,experiment,sim,fieldMode}))}
 function update(next,note='已按新条件复算',keep=false){
   if(ResistorTrial.changed(env,next)){
    delete next.resistorTrial;
    note='工况改变，已移除旧的阻值对照并复算。';
   }
   const r=Sense.run(item.raw,next,pack);workspace.beforeUpdate(r,next);result=r;env=next;compareNote=note;
   if(!keep){experiment={};fieldMode=false;sim=false;draftTrace=0}
   remember();if($('panel').open)$('panel').close();render();if(note)toast(note);
 }
 function showDialog(title,html){
  clear();$('dtitle').textContent=title;$('dbody').innerHTML=html;
  if(!$('panel').open)$('panel').showModal();$('panel').scrollTop=0;
 }
 function menu(){
   wb.menu();
   $('picker').innerHTML=wb.picker(item,imported,option);
   if(mode==='connections'&&!explorer.enabled())mode='plan';
   $('tabs').innerHTML=Object.entries(tabs).filter(([k])=>k!=='connections'||explorer.enabled()).map(([k,n])=>btn('tab',n,(mode===k?'chosen':''),k)).join('');
 }
 function render(){
   clear();menu();
   const a=result.analysis,c=a.circuit,k=item.drc;
   const ids=c.format==='SPICE'?'SPICE':item.raw?.format==='EAGLE-projection'?'EAGLE 连接摘录':'';
   const changed=tsv(env)!==tsv(item.env);
   const caption=item.caption==='本地网表'&&c.format==='JLCEDA'?'嘉立创 EDA 网表':item.caption;
   const meta=[caption,c.totals.components+' 个元件',c.nodes.length+' 个网络',ids].filter(Boolean);
   $('title').innerHTML='<div class="between"><div><div class="wb-name"><h1>'+short(item.name,82)+'</h1></div>'+
    '<div class="row wb-meta">'+meta.map(t=>'<span class="help">'+h(t)+'</span>').join('')+
    (k?tag(k.passed?'ok':'ask','原生原理图检查 '+k.issues.length+' 条'):'')+(changed?tag('ask','已调整条件'):'')+'</div></div>'+
    actions(btn('reset','重置'),btn('config',result.mux?'组合条件':'设置工况','primary'))+'</div>';
   if(item.project)$('title').innerHTML+=explorer.notice();
   const content=mode==='connections'?explorer.draw():mode==='revision'?revisions.draw():mode==='plan'?workspace.draw():mode==='models'?models():mode==='wave'?waveView():mode==='coverage'?coverage():mode==='review'?review():desk();
   $('main').innerHTML=content;
   wb.finish();
   if(mode==='diagnose'&&$('measureResult'))feedback();
   ready=true;
 }

 function desk(){
   const {analysis:a,power:p,trace:t,mux:m}=result,local=item.id==='local';
   if(m)return muxView(m);
   let out='';
   if(t.modes.pins.length||t.modes.controls.length)out+=modeView(t.modes);
   if(t.candidates.length)out+=traceView(t);
   if(p.pads.length||local)out+=domainView(p);
   if(p.passive.branches.length||['standby','feather'].includes(item.id)||item.id==='input'&&Object.keys(p.rails).length>1)out+=currentView(p.passive);
   if(!out)out=hero('输入条件','先选一条实际供电的网络',text('工具不从 3V3 等网名推定实际电压。指定测量边界和电压后，才能追踪电阻直流通路。')+actions(btn('config','设置工况'),btn('tab','查看工作余量','alt','review')));
   if(item.id==='input')out+=card('本次自动检查',metrics([['收发路径',t.candidates.length+' 条'],['跨域引脚',p.pads.length+' 个'],['已算电阻分区',p.passive.branches.length+' 项'],['无工作点模型',a.circuit.unknown.length+' 个']])+text('没有命中时请检查网表类型、I/O 电源、引脚名和参考地。此处不推断整板是否合格。')+actions(btn('tab','电压与容差','','review'),btn('tab','看未覆盖项','','coverage')));
   if(item.id==='input'||item.id==='okapi'||item.id==='core')out+=firmwarePanel();
   return out;
 }
 function modeView(m){
  const z=m.pins.find(t=>t.profile==='PAC1934'),details=files.get(item.id),was=item.id==='okapi';
  let out='';
  if(z){
    const label=z.slowLevel==='high'?'直接连接到电源':z.slowLevel==='pull-up'?'找到上拉，需核实外部驱动':z.slowLevel==='low'?'直接接地':'未确认高电平';
    const f=PowerModes.ref;
    out=hero('外设模式 · 需要和固件交叉核对','先核对 '+h(z.id)+' 的采样模式',
     text(h(z.chip)+' 的 '+h(z.label)+' 与供电 '+h(z.net)+' 直连。只要供电维持，该引脚不能独立拉低。还需确认低速模式脚和寄存器配置。')+
     flow([['关断脚',z.id+' · '+z.label],['供电网',z.net],['低速控制网',z.modeNet,'stop'],['相邻引脚',z.neighbors.join(' · ')||'未知']])+
     text('SLOW 端　'+h(label)+'。'+(details?.paired?'在给出的文本中找到了单次转换与刷新的相邻写入，需核对是否成功执行。':'尚未证实实际模式。'))+
     actions(btn('fwLoad','核对本地 C / C++ 源码'),btn('tab','对照电流波形','alt','wave')));
    out+=card('同一外设，不同工作模式',metrics([['默认 1024 次/秒',UA(f.typicalUA.active)],['低速 8 次/秒',UA(f.typicalUA.slow)],['休眠状态',UA(f.typicalUA.sleep)],['硬件关断',UA(f.typicalUA.powerDown)]])+
     text('以上是 '+ext(f.url+'#page=4','Microchip DS20005850E 表 1-2')+' 的芯片 VDD 典型电流。测试条件包括 VDD 与 VDD IO 均为 3.3 V。未计 I/O、转换活动、外部电路和稳压损耗，不代表整板电流。')+
     stack([['检查 SLOW/ALERT 的真实电平','核对 '+h(z.modeNet)+' 的上下拉、外部驱动以及脚位复用。未见上拉不代表电平一定为低。'],
       ['确认寄存器值和刷新','检查复位之后是否再次进入目标模式，核对实际写入与返回值。'+ext(f.url+'#page=35','控制寄存器')],
       ['对照同一供电边界','保持其他条件一致，分别记录配置前后的稳态电流。单次转换和持续休眠不同，需同时观察转换频率。']])+
     (was?box('事后补测　首轮只找到串口候选，遗漏了此项。根据 '+ext('https://github.com/NorthernWidget/Project-Okapi/issues/37','设计讨论')+' 补充规则后复跑。'+ext('https://github.com/NorthernWidget/Okapi_Library/blob/9b4df75abf556b5423e5c41ba8758f6439104ce3/src/Okapi.cpp#L364-L377','项目库中的单次采样配置')+' 已存在，不能据默认数值断言整板超标。'+text(ext(item.raw.source,'NorthernWidget 原理图')+' · 由 EAGLE 提取逻辑端点，'+ext(item.raw.license,'CC BY-SA 4.0')),'ask'):''));
  }
  if(!z||m.pins.length>1||m.controls.length){
    out+=card('电源与控制脚',text('只列需要核对的设计条件。有意常开、内部上下拉、器件复用和器件手册都可能改变判断。')+
    (m.pins.length?more('使能或关断脚直接连供电　'+m.pins.length+' 项',rows(['位号','控制端','电源网络','核实'],m.pins.slice(0,40).map(q=>[h(q.id),h(q.label),h(q.net),h(q.caution)]))):'')+
    (m.controls.length?more('控制逻辑输入未见直接外部偏置　'+m.controls.length+' 项',rows(['逻辑输入','连接对象','输出','影响'],m.controls.slice(0,30).map(q=>[h(q.id+' · '+q.net),h(q.from.join('、')),h(q.output),h(q.to.join('、'))]))+text('请确认复位和启动期间输出端是否高阻，以及芯片内部是否已有上下拉。连接线索不代表已经发生异常。')):''));
  }
  return out;
 }
 function firmwarePanel(){
  const f=files.get(item.id);
  return '<div id="fwPanel">'+card('对照休眠固件',text('选择一份本地 .c、.cpp、.h 或 .ino 文件。只分析配置线索，不编译、不执行，记录只包含类别和行号。')+
   actions(btn('fwLoad','选择源文件'),...(f?[btn('fwClear','移除结果')]:[]))+
   (f?box(h(f.name)+' · '+f.hits.length+' 条文本线索。'+h(f.limit),'ask')+
   (f.hits.length?rows(['行号','需要确认的操作'],f.hits.slice(0,40).map(q=>[num(q.line,0),h(q.label)])):text('未命中已支持的单行写法。不能据此断言配置缺失。')):''))+'</div>';
 }
 const traceNow=()=>result.trace.candidates[draftTrace]||result.trace.candidates[0];
 function traceView(t){
   const w=traceNow(),b=w.best,core=item.id==='core',key=w.key,ref=core?ext(item.raw.source,'原厂图'):'';const x=experiment[key]||{};
   let top=hero(w.state==='loop'?'优先测点 · 发现供电控制回路':'待核实 · 信号跨电源域','先测 '+short(w.rail)+' 在断开外部供电后是否仍有电压',
    text('从发送端 '+h(w.tx.id+'.'+w.tx.no)+' 追到 '+h(w.rx.id+'.'+w.rx.no)+'。对端供电若被抬高，'+(b?'可能影响 '+h(b.enable.net)+' 的使能状态。':'需要进一步确认断电输入容忍性。'))+
    flow([['01  发送引脚',w.tx.net],['02  接收路径',[...w.path.map(e=>e.id),w.rx.net].join(' → ')],['03  待测电源',w.rail,'stop'],['04  '+(b?'受影响使能':'对端供电'),b?.enable.net||w.sink]])+
    text('芯片内部回流路径尚未证实。上图为排查顺序，控制端之间没有假设直流导通。')+
    actions(btn('jumpMeasure','记录一次测量'),...(core?[btn('field','载入公开记录','alt')]:[]),btn('evidence','展开连接依据','alt')));
   const choices=t.candidates.length>1?fields(pick('whichTrace','待排查的连接',t.candidates.map((v,i)=>[i,(i+1)+' · '+v.key+'    '+v.hint]),draftTrace)):'';
   const body=choices+stack([
    ['确认发送端的休眠状态',h(w.tx.id+' · '+w.tx.name+' → '+w.rx.id+' · '+w.rx.name)+'。核对输出是否维持高电平，以及接收芯片能否容忍掉电输入。'],
    ['记录原始电压和整板电流','保持同一供电边界，移除会给板子供电的调试连接。在目标状态下测 '+h(w.rail)+'，记录稳定读数与时间窗。'],
    ['只改变一个条件再测','在符合硬件设计和固件约束时，释放 '+h(w.tx.net)+' 的驱动并复测。'+(b?'同时观察 '+h(b.enable.net)+' 是否改变。':'确认不会产生总线争用。')]
   ])+more('逐段查看原理图依据',traceDetail(w),false).replace('<details','<details id="chain"');
   const lead=core?text('此例按公开图手工重建了部分连接。用于检验路径搜索，已知结果的复盘不能代替陌生实板验证。 '+ref+' · '+ext(item.field,'问题记录')):'';
   const mf=fields(field('u0','改变前电压 (V)',x.u0??'','待测'),field('u1','改变后电压 (V)',x.u1??'','待测'),field('i0','改变前电流 (µA)',x.i0??'','待测'),field('i1','改变后电流 (µA)',x.i1??'','待测'));
   const measures='<div id="record">'+text('测量节点 <b>'+h(w.rail)+'</b>，参考地 '+h(result.analysis.circuit.ground)+'。1 mA = 1000 µA，未测项留空。')+
    (core&&['reported','adapted'].includes(x.origin)?box('<b>'+(x.origin==='adapted'?'基于公开数据编辑的情景':'已载入公开报告，非本机实测')+'</b><br>报告称 '+h(w.rail)+' 约 2.3 V，整体关机策略修改前后电流约 1160 和 1 µA。报告未提供可核实的复测电压。'+text(ext(item.field,'排障说明')+' · '+ext(item.pr,'合并记录')),'ask'):'')+
    mf+'<label class="tick"><input type="checkbox" id="one" '+(x.oneChange?'checked':'')+'>已核对供电、负载和时间窗，只改了发送端状态</label>'+
    more('设置可分辨的变化量',fields(field('dv','电压阈值 (V)',x.dv??.1),field('di','电流阈值 (µA)',x.di??2))+text('默认阈值用于演示，请按测量噪声和重复性调整。'))+
    actions(btn('assess','判断下一步','primary'),btn('clearfield','清空读数'))+'<div id="measureResult" aria-live="polite"></div></div>';
   return top+card('怎样缩小范围',lead+body,tag('ask',w.state==='loop'?'控制回路待验证':'待复核'))+card('复测记录',measures);
 }
 function traceDetail(w){
  const b=w.best,path=(start,list)=>arrow([start,...list.flatMap(z=>[z.id,z.to])]);
  const arr=[['收发连接',path(w.tx.net,w.path),h(w.tx.name+' → '+w.rx.name)],['内部未知',h(w.rx.id+' · '+w.rx.net+' ⇢ '+w.sink+' ⇢ '+w.rail),'芯片内部未建模，必须测量']];
  if(b)arr.push(['控制路径',path(b.rail,b.path),h(b.enable.id+'.'+b.enable.no+' '+b.enable.name)]);
  if(b?.feedback.length)arr.push(['供电关系',path(b.enable.net,b.feedback),'可能维持原发送端供电']);
  const detail=b?rows(['元件','作用','从','至'],b.path.concat(b.feedback).map(e=>[h(e.id),h(e.kind==='R'?ohm(e.detail):e.detail),h(e.from),h(e.to)])):'';
  return rows(['类型','逻辑顺序','说明'],arr)+detail+text(h(w.assumption)+' 此处不计算保护结构的电流、MOS 导通门限或稳压器瞬态。');
 }
 function feedback(){
   const v=traceNow(),q=experiment[v.key]||{},r=Pathfinder.assess(v,q);
   const label=({reported:'公开报告，未独立复现',adapted:'公开记录的修改情景，不单独归因',entered:'用户填入，未自动核验'})[q.origin]||'未填写';
   $('measureResult').innerHTML=box('<b>下一步</b><p>'+h(r.text)+'</p>'+(isnum(r.delta)?'<p>记录的电流下降量为 '+UA(r.delta)+'。'+(!q.oneChange?'多项操作混在一起时，不能单独归因。':'')+'</p>':'')+'<p class="hint">读数来源　'+label+'</p>',r.state==='supports'?'ok':'ask');
 }
 function capture(){
  if(!$('measureResult'))return;
  const v=traceNow(),x={oneChange:$('one').checked};
  for(const n of ['u0','u1','i0','i1','dv','di'])x[n]=number(n);
  const old=experiment[v.key]?.origin;
  const fromReport=item.id==='core'&&draftTrace===0&&(old==='reported'||old==='adapted');
  if(fromReport)x.origin=x.u0===2.3&&x.u1===null&&x.i0===1160&&x.i1===1&&!x.oneChange?'reported':'adapted';
  else x.origin='entered';
  if(x.origin==='adapted'){x.oneChange=false;$('one').checked=false}
  Pathfinder.assess(v,x);
  experiment[v.key]=x;remember();feedback()
 }

 function domainView(p){
   const local=item.id==='local',fixture=local||item.id==='host',r=p.pads.find(k=>k.status==='risk')||p.pads[0],problem=p.pads.filter(t=>t.status==='risk').length;
   const heading=problem?'发现 '+problem+' 个接口的外部上拉可能过高':!r?'上拉与接口电源同步断开':p.pads.some(t=>t.status==='ask')?'两路电源会分别关断吗？':'当前条件下，跨域上拉未超过接口上限';
   const headline=hero('关断工况 · 由引脚和电阻连接推导',heading,
     text(r?'先核实 '+h(r.src.join('、'))+' 和 '+h(r.io)+' 在外设断电时的状态。':'两条上拉和 VDDIO 已接在同一电源上。仍需确认没有外部上拉和主机主动输出。')+
     (r?flow([['上拉电源',r.src.join(' / ')],['电阻',r.parts.join(' · ')||'直连'],['接口',r.key+' '+r.net,'stop'],['相对电源',r.io]]):'')+
     (fixture?actions(btn('go',local?'切换到常电上拉版':'对照另一份原生工程','',''+(local?'host':'local')),btn('config','修改休眠工况','alt')):actions(btn('config','补充电压与状态'))));
   const desc=fixture?card('只改变供电状态',text('两版均由嘉立创 EDA 专业版读回网表，原生检查均为 0 条。27 个引脚中只有 R3.1、R4.1 的网络不同。')+
    fields(pick('powerMode','传感器电源状态',[['unknown','尚不确定'],['sleep','关断且被拉到 0 V'],['track','两路均为 3.3 V'],['float','断开后电源浮空']],!Object.hasOwn(env.sleep||{},'VSENS')?'unknown':env.sleep.VSENS===0?'sleep':env.sleep.VSENS===null?'float':'track'))+
    text('默认演示主机高阻、VHOST 仍为 3.3 V。只有确认电源有放电路径，才能把断电端设成 0 V。浮空或外部驱动不确定时应先测量。')):'';
   const detail=r?card('逐引脚复核',rows(['目标引脚','上拉路径','无钳位电位','相对电源推得的上限','状态'],p.pads.map(t=>[h(t.key+' '+t.name),h(t.routes.map(s=>[s.rail,...s.via.slice().reverse(),t.net].join(' → ')).join(' / ')),V(t.open),V(t.ceiling),tag(t.status)]))+
    p.pads.slice(0,12).map(t=>more(h(t.key+' · '+t.reason),text(h(t.io)+' = '+V(t.ioV)+'，允许上偏 '+V(t.extra)+'。'+(isnum(t.boundaryUA)?'假设把引脚电压固定在文档上限，外部支路合计能提供 '+UA(t.boundaryUA)+'。这不是实测反灌电流。':'不估算实际反灌电流。'))+text(t.basis==='bme280.abs'?manual(t.basis):h(t.basis)))).join('')+
    box('先在实际休眠条件下测 VDDIO 和数据、时钟引脚，再核实上拉、驱动和电源关断方式。禁止用计算值推断芯片实际钳位电压或损坏。','ask')):
    card('如何验证',text('在主机高阻且总线没有其他上拉时，两线随 VSENS 同步下降。进一步实测 U2.6 和 U2.3、U2.4 的波形。对照版只排除了这两个电阻引出的高电平来源。'));
   return headline+desc+detail;
 }
 function currentView(p){
   const v=p.branches.filter(t=>t.rail===p.meter),test=v.find(t=>t.key===p.predictedFor),next=v.find(t=>t.key===p.next);
   const synth=item.id==='standby',feather=item.id==='feather';
   const labels={consistent:'变化与假设相符',unchanged:'未见预期下降',different:'与预测不符',pending:'等待复测',uncertain:'读数不足以区分'};
   const headline=v.length?(p.ua>p.budget&&p.budget!=null?'仅已估算支路就超出目标 '+UA(p.ua-p.budget):'已识别 '+v.length+' 条电阻耗电路径'):'这一路没有识别到可计算的直流电阻通路';
   let s=hero('单路电源 · '+h(p.meter||'等待指定测量电源'),headline,
    text(v.length?'优先核实 '+h(v[0].via.join(' → '))+'，模型电流 '+UA(v[0].ua)+'。'+(p.mode==='normal'?'当前按常态电压估算。':''):'仍可能有芯片静态电流、信号灌电、外围负载和其他未建模耗电。')+
    actions(btn('config','设置电源与偏置'),...(synth?[btn('simulate','填入模拟复测','alt')]:[]),btn('tab','查看覆盖范围','alt','coverage')));
   s+=card('电流账单',metrics([['单路无源估算',v.length?UA(p.ua):'未识别','不含芯片自身电流'],['设计目标',UA(p.budget),'与测量点对应'],['整板记录',UA(p.measured),sim?'演练数据':'用户输入'],['测量减去估算',v.length?UA(p.balance):'—','供进一步核对']])+
   (v.length?rows(['从大到小','支路与端点','估算电流','查看依据'],v.slice(0,100).map((b,i)=>[String(i+1),arrow([b.rail,...b.via,...b.sinks])+'<small>'+h(b.taps.map(t=>t.net+' '+V(t.voltage)).join(' / '))+(b.bias.length?' · 指定偏置':'')+'</small>',UA(b.ua)+'<div class="bar"><div style="width:'+Math.round(100*b.ua/v[0].ua)+'%"></div></div>',btn('branch','选中','linkbtn',b.key)])):'')+
   (feather?text('该摘录取自 '+ext('https://github.com/adafruit/Adafruit-HUZZAH32-ESP32-Feather-PCB/tree/e23514c6f9e124a60f9d1de6567c791561b43e73','Adafruit HUZZAH32')+'。按电池输入 4.2 V、两颗 100 kΩ 与采样端高阻估算，10 µA 是示例目标。'):'')+
   (synth?text('这是教学网表。45 kΩ 和 10 kΩ 的 GPIO 偏置均为假设，实际值需按具体芯片和固件填写。'):'')+
   text('同一供电边界内的独立电阻分区才合计。IC、LED、MOS 漏电和动态负载不计入本项。'+(v.some(t=>t.affected.length)?'有未知端口，以高阻作条件估算。':''))+
   (result.power.notes.map(t=>box(h(t),'ask')).join('')));
   if(test){
    const single=test.exclusive;
    const detail=test.flows.map(f=>[h(f.id),h(f.from)+' → '+h(f.to),ohm(f.ohms),V(f.drop),UA(f.ua)]);
    s+=card('选一条路径复测',fields(pick('branchKey','待验证支路',v.map(b=>[b.key,b.via.join(' → ')+'  /  '+UA(b.ua)]),test.key))+
     rows(['位号','方向','电阻','压降','电流'],detail)+
     box((single?'如果只消除这条独立路径，同时保持其他负载不变，预计下降约 '+UA(test.ua)+'。':'这个分区有多个供电端，不能单独指定电流变化。')+(test.bias.length?'先核对 '+h(test.bias.join('、'))+'，使用允许的状态切换做对照。':'优先通过已有测试点测量电阻两端压降，以压降除以阻值复算。'))+
     (sim?box('下面是本地模拟读数。导出的记录也会标注为演练。','risk'):'')+
     fields(field('beforeUA','调整前 (µA)',p.measured),field('afterUA','调整后 (µA)',p.test),field('toleranceUA','单次绝对误差 (µA)',p.error),field('budgetUA','目标 (µA)',p.budget))+
     text('比较前后两次电流时，误差上限相加。本次变化量容差为 ±'+UA(p.changeError)+'。')+
     actions(btn('checkUA','判断当前假设','primary'),btn('appendUA','记下结果并查下一条'),btn('cleanUA','清空记录'))+
     box('<b>'+labels[p.decision]+'</b>　'+(isnum(p.delta)?'下降 '+UA(p.delta)+'，预期 '+UA(p.expected)+'。':'给出前后读数后，工具会比较实测变化和估算。')+(p.decision==='unchanged'?'若能确认已隔离该支路，暂时降低它的优先级。':'')+(next&&next.key!==test.key?'下一条建议核对 '+h(next.via.join(' → '))+'。':'')+(p.decision==='consistent'?'还需恢复原状态复测，排除同时变化的其他负载。':''),p.decision==='consistent'?'ok':'ask')+
     (p.history.length?rows(['支路','电流差','判定'],p.history.map(t=>[h(t.branch),UA(t.delta),labels[t.decision]])):''));
   }
   return s;
 }

 function muxView(m){
  const p=m.p,a=result.analysis.lines[0],i=m.idle[0];
  const scheme=q=>q?'保留 '+q.mainOn+' 组主上拉，称重板上拉'+(q.scale?'接通':'断开'):'这组开关组合无解';
  const row=(label,x)=>[label,ohm(x.r),u(x.ma,'mA'),u(x.maWorst,'mA'),u(x.nsWorst,'ns',1),tag(x.status,x.title)];
  const options=m.candidates.filter(t=>t.pass);
  return hero('可选场景 · 需要用户指定组合','加装模块后，还能否拉低总线？',text('单板网表无法说明现场连接了几块。这里假设多路复用器的主总线并联，每次选通指定数量的下游通道，通道以零电阻近似。')+
    actions(btn('muxDefaults','恢复四板场景'),btn('muxOne','只留一组主上拉','alt'),btn('muxNoScale','关闭称重板上拉','alt')))+
   card('组合条件',fields(...[['count','复用板数量'],['mainOn','主上拉保留组数'],['active','选通通道总数'],['channel','各板通道号 0–7'],['host','主机上拉 (Ω，0 忽略)'],['cap','每线电容 (pF)'],['sink','允许灌电流 (mA)'],['v','电源 (V)'],['vol','低电平 (V)'],['tol','电阻公差 (%)'],['railTol','电源偏差 (%)'],['capTol','电容偏差 (%)']].map(([k,s])=>field('mx'+k,s,p[k])),pick('mxkhz','速率',[[100,'100 kHz'],[400,'400 kHz']],p.khz),pick('mxscale','称重板上拉',[[1,'保留'],[0,'关闭']],p.scale?1:0))+
    actions(btn('muxRun','重新计算','primary'))+text('上拉组按一对 SDA、SCL 计算。电容按两种状态下相同总量作情景试算。请另行确认实际电容、硬件版本、从机地址和低电平能力。'))+
   card('同时检查选通与全关',rows(['每条信号线','等效电阻','标称灌电流','最大灌电流','最长上升时间','模型判断'],[...(m.before?[row('少一块，选通',m.before)]:[]),row('当前，选通',a),row('当前，全关',i)])+
    box('<b>'+scheme(m.best)+'</b><p>在当前假设下，有 '+options.length+' 组配置同时满足两种状态的电流和上升时间约束。仅在列出的组合内比较，改动计数按已选通的称重板计算，未统计未列出的其他模块。</p>',m.best?'ok':'risk')+
    (m.best?actions(btn('muxBest','在模型里试用这组条件','primary')):'')+
    more('全部保留组数与状态',rows(['主上拉组数','称重板','选通','全关'],m.candidates.map(t=>[t.mainOn,t.scale?'开':'关',tag(t.on.status,t.on.title),tag(t.idle.status,t.idle.title)])))+
    text('根据 '+ext(pack.mux.source,'SparkFun Qwiic Mux')+' 和 '+ext(pack.mux.scale.source,'Qwiic Scale')+' 的焊桥与阻值重建，硬件资料 '+ext(pack.mux.license,'CC BY-SA 4.0')+'。'+ext(pack.mux.field,'用户排障记录')+' 仅作为场景来源，实物配置未经确认。'));
 }
 function manual(k){
   const [id,section]=String(k).split('.'),d=pack.facts[id],page=d?.rows[section]?.page;
   if(!page||!Manuals[id])return h(k);
   return ext(Manuals[id].url+'#page='+page,Manuals[id].title+' · p.'+page);
 }
 function witness(a,g){
   const k=g.at,p=a.witnesses[k]||[],related=p.filter(q=>q.type==='rail'||g.path.includes(q.id));
   return text('计算分区元件　'+h(g.path.join('、')||'直接网络条件')+(g.pathSize>g.path.length?' 等 '+g.pathSize+' 项':'')+'。')+
    text('依据　'+manual(g.basis)+'　'+(g.invalid?g.invalid+' 次工况无法得出结论。':'')+(g.affects.length?'有未建模端口 '+h(g.affects.join('、'))+'。':''))+
    (related.length?rows(['工况 '+k,'取值 (SI)','相对标称'],related.slice(0,45).map(t=>[h(t.id),num(t.value,7),num(t.pct,3)+'%'])):text('最小余量对应标称条件，或本项没有可用的非标称样本。'));
 }
 function lineBox(t){
   return card(h(t.net)+' / '+h(t.line),metrics([['等效上拉',ohm(t.r)],['灌电流上界',u(t.maWorst,'mA'), '预算 '+u(t.sink,'mA')],['上升时间上界',u(t.nsWorst,'ns',1),'允许 '+u(t.tmax,'ns',0)],['允许电容上界',u(t.capMax,'pF',2)]] )+
    text('已有上拉　'+h(t.branches.map(q=>q.id+' '+ohm(q.r)).join('、')||'未识别')+'。'+(t.issues.length?h(t.issues.join('，')):'') )+
    (isnum(t.minR)&&isnum(t.maxR)&&!t.issues.length?box('在给定工况下的实际等效电阻范围为 '+ohm(t.minR)+' 至 '+ohm(t.maxR)+'。'+(t.continuous?'这两条约束无法同时满足。':t.replacements.length?'若用一颗 ±1% 的上拉替代整个网络，E24 试算值为 '+t.replacements.map(x=>ohm(x)).join('、')+'。':'当前没有满足条件的 E24 候选。')):'')+
    more('计算依据与假设',text('按无源上拉估算 I = (V − VOL) / R，30% 到 70% 上升时间约为 0.8473 RC。' +manual('slva689.rc'))+text('上界为给定的阻值、电容和所评估电源取值组合，混合电源或未知支路不直接给出整线结论。')),tag(t.status,t.title))
 }
 function acPlot(ac){
   const samples=ac.data.filter(t=>isnum(t.db));
   if(!samples.length)return card('小信号频率扫描',box(h(ac.errors.join('、')||'无可绘制结果'),'ask'));
   const lo=Math.floor(Math.min(...samples.map(x=>x.db))/10)*10,hi=Math.max(lo+10,Math.ceil(Math.max(...samples.map(x=>x.db))/10)*10);
   const X=t=>58+630*Math.log(t/ac.from)/Math.log(ac.to/ac.from),Y=v=>24+190*(hi-v)/(hi-lo);
   let graph='<svg class="bode" viewBox="0 0 734 258" role="img" aria-label="幅频曲线"><g fill="#51696b" font-size="12">';
   for(let i=0;i<=4;i++){
    let f=ac.from*(ac.to/ac.from)**(i/4),g=lo+i*(hi-lo)/4;
    graph+='<path stroke="#dce7e5" d="M58 '+Y(g)+' H688 M'+X(f)+' 24V214"/><text x="47" y="'+(Y(g)+4)+'" text-anchor="end">'+num(g,1)+'</text><text x="'+X(f)+'" y="235" text-anchor="middle">'+(f>=1000?num(f/1000,2)+'k':num(f,1))+'</text>'
   }
   graph+='<text x="9" y="13">dB</text><text x="704" y="235">Hz</text></g><path d="'+samples.map((t,i)=>(i?'L':'M')+X(t.hz)+' '+Y(t.db)).join(' ')+'" fill="none" stroke="#08715d" stroke-width="3"/></svg>';
   return card('频率响应 · '+h(ac.output)+' / '+h(ac.input),text('对数频率轴，'+samples.length+' 个有效频点。线性交流响应只包含已建模元件，忽略器件带宽、寄生和布局。')+'<div class="graph">'+graph+'</div>'+ac.errors.map(q=>box(h(q),'risk')).join('')+more('频点与相位','<div class="scrollarea">'+rows(['频率 Hz','增益 dB','相位 °'],samples.map(t=>[num(t.hz),num(t.db),num(t.phase)]))+'</div>'));
 }

 function review(){
   const r=result,a=r.analysis,c=a.circuit,b=a.boundary;
   const m=({sample:'按预算抽样',corners:'独立公差端点组合',nominal:'仅标称'})[a.plan.mode];
   const prev=baseline.analysis,changed=tsv(item.env)!==tsv(env);
   let s=card('工作余量',text('覆盖 '+c.totals.nets+' 个网络，'+a.plan.variables+' 项变量，'+m+'，含标称共 '+a.plan.scenarios+' 个工况。数值界限针对本次模型与工况。')+
      metrics([['绝对上限或短接',r.totals.danger,'项','danger'],['风险',r.totals.risk,'项','risk'],['待确认',r.totals.ask,'项'],['在条件内',r.totals.ok,'项','ok']])+
      (a.plan.mode==='sample'?box('变量或分区较大，本次为可复现抽样。未命中超限不能证明所有组合安全。','risk'):'')+
      (changed?box('与本页初始条件相比，风险及越界条目从 '+(baseline.totals.risk+baseline.totals.danger)+' 项变为 '+(r.totals.risk+r.totals.danger)+' 项。未确认项从 '+baseline.totals.ask+' 变为 '+r.totals.ask+'。','ask'):'')+
      (r.power.pads.length?box('跨域接口还有 '+r.power.pads.length+' 个引脚的休眠工况，详见排障工作台。'):'')+
      (item.id==='risk'||item.id==='nominal'?actions(btn('rfix','仅试改反馈 R1'),btn('rall','再调整两颗上拉','primary'),btn('reset','恢复原网表')):'')+
      (item.id==='bias'?actions(btn('vnom','仅标称 8 V'),btn('v1','8 V 与 ±1%','primary'),btn('v9','改为 9 V'),btn('vnone','移除供电假设')):'')+
      (!r.mux?more('按位号试改元件值',overrideUI(c)):''));
   if(r.ac)s+=acPlot(r.ac);
   if(b&&b.active)s+=card('反推 '+h(b.rail)+' 的约束',
    b.infeasible?box('已有不依赖该电源的越界项，或电压条件互相矛盾。只调这路供电无法满足所有已纳入条件。','risk'):
    metrics([['标称下界',V(b.min),b.loBy||'未限定'],['标称上界',V(b.max),b.hiBy||'未限定']])+
    text('对 '+b.active+' 项可线性反推的电压约束取交集。'+b.partial+' 项因信息不足未纳入。不含电流、热、掉电状态及未描述的器件限制，不可直接当作实际供电建议。'));
   if(a.gates.length)s+=card('电压约束与触发条件','<div class="scrollarea">'+rows(['检查点','工作范围 (V)','标称 (V)','本次范围 (V)','最小余量','结果'],a.gates.slice(0,300).map(q=>{
    const was=prev.gates.find(t=>t.id===q.id&&t.net===q.net);
    return [h(q.id)+'<small>'+h(q.net)+' − '+h(q.ref)+'</small>',(q.min==null?'—':num(q.min))+' 至 '+num(q.max)+(q.abs!=null?'<small>绝对上限 '+num(q.abs)+'</small>':''),num(q.nominal,5)+(changed&&was&&was.nominal!==q.nominal?'<small>原 '+num(was.nominal,5)+'</small>':''),num(q.range.min,5)+' 至 '+num(q.range.max,5),V(q.margin),tag(q.status)+(q.cornerOnly?'<small>标称正常，加入偏差后越界</small>':'')]}))+'</div>'+
    a.gates.slice(0,28).map(q=>more(h(q.id)+' · 查看依据与工况',witness(a,q),q.cornerOnly)).join('')+text('数值表显示本次估算。条件不成立时，理想方程的设定值不能当作实际工作点。'));
   s+=a.lines.slice(0,30).map(lineBox).join('');
   if(r.power.specialized.length)s+=card('连接与器件条件',r.power.specialized.map(q=>box('<b>'+h(q.title)+'</b>　'+tag(q.status)+text(h(q.body))+text(h(q.fix)),q.status)).join(''));
   if(a.issues.length)s+=card('需要人工复核',a.issues.slice(0,30).map(t=>box('<b>'+h(t.id)+'</b>　'+h(t.why)+(t.links?.length?text(h(t.links.join(' · '))):''),t.status)).join(''));
   s+=card('节点电压与支路功率',text('功率正值表示吸收，负值表示送出。未建立可用直流工作点的网络以横线表示。')+more('节点电压 (V)','<div class="scrollarea">'+rows(['网络','标称','最小','最大'],c.nodes.slice(0,500).map(n=>[h(n),num(a.nominal.volts[n],5),num(a.voltageRanges[n].min,5),num(a.voltageRanges[n].max,5)]))+'</div>')+more('支路标称电流及最大耗散','<div class="scrollarea">'+rows(['元件','方向','电流 (mA)','功率上界 (mW)'],c.elements.slice(0,500).map(t=>[h(t.id),arrow([t.a,t.b]),num(a.nominal.currents[t.id]?.i*1000,5),num((a.componentRanges[t.id].p.max??NaN)*1000,5)]))+'</div>')+text('节点和支路表各显示前 500 条，完整数值见导出的 JSON。'));
   return s;
 }
 function overrideUI(c){
  const ids=c.elements.filter(e=>['R','L','C'].includes(e.type)&&c.parts.some(t=>t.id===e.id&&!t.dnp)).slice(0,2000);
  if(!ids.length)return text('本例没有可直接改值的元件。');
  return fields(pick('partNumber','元件',ids.map(e=>[e.id,e.id+'    '+e.value+' (SI)']),ids[0].id),field('partValue','新值','','例如 4.7k','text'))+
   text(c.format==='SPICE'?'SPICE 使用 M 表示毫，MEG 表示兆。':'电阻可填 4k7 或 4700，电容需写单位，如 100nF。')+actions(btn('tryvalue','试算改值','primary'),btn('clearvalue','移除试改值'));
 }
 function coverage(){
  const a=result.analysis,c=a.circuit,k=item.drc;
  return card('已覆盖和未覆盖的部分',text('能读到器件型号，不代表知道其内部耗电或所有工作约束。未识别的芯片、开关与半导体不参与直流求解，相关路径的计算必须复核。')+
   metrics([['元件',c.parts.length],['可解分区',a.nominal.groups.filter(x=>x.solved).length+' / '+a.nominal.groups.length],['专用或指定模型',c.models.length],['电位未知',a.nominal.unknown.length]])+
   (k?box('嘉立创 EDA 专业版 '+h(k.cli?.version)+'，原生原理图检查 '+k.issues.length+' 条，重叠 '+(k.overlaps?.length??'未提供')+' 处。'+(k.format?.info?'独立格式校验另有 '+k.format.info+' 条信息，见工程检查记录。':''),k.passed?'ok':'ask'):'')+
   (c.unknown.length?more('未建模元件 · '+c.unknown.length+' 个','<div class="scrollarea">'+rows(['位号','型号或值','处理'],c.unknown.slice(0,250).map(x=>[h(x.id),h(x.name),h(x.why)]))+'</div>',true):'')+
   (c.models.length?rows(['位号','模型','适用范围'],c.models.map(q=>[h(q.id),h(q.type),h(q.summary)])):'')+
   (a.nominal.unknown.length?box('电位未解出　'+h(a.nominal.unknown.slice(0,36).join('、')),'ask'):'')+
   [...c.notes,...result.trace.notes,...(item.notes||[])].slice(0,32).map(n=>text(h(n))).join('')+
   more('当前输入条件','<pre>'+h(tsv(env))+'</pre>')+
   more('器件与立创编号快照','<div class="scrollarea">'+rows(['位号','型号或值','编号','识别'],c.parts.slice(0,500).map(v=>[h(v.id),h(v.value||v.mpn),h(v.sku||'—'),h(v.dnp?'不装':v.profile||v.kind)]))+'</div>'))+
   card('原厂资料',text('以下为预先核对过的规则资料。在线链接由你点击后打开。具体工程只使用已匹配的规则。')+rows(['手册','修订版','已取证页'],Object.entries(pack.facts).map(([k,v])=>[ext(Manuals[k].url,Manuals[k].title),h(v.rev),h([...new Set(Object.values(v.rows).map(z=>z.page))].join('、'))]))+
    more('原始案例与许可',text(ext('https://docs.m5stack.com/en/core/coreink','M5Stack CoreInk')+' · '+ext(pack.examples[0].raw.source,'公开原理图')+' · '+ext(pack.examples[0].field,'问题与测量报告')+' · '+ext(pack.examples[0].pr,'固件改动'))+
    text(ext(pack.examples.find(q=>q.id==='feather').raw.source,'Adafruit HUZZAH32')+' · 电池采样连接摘录，'+ext('https://creativecommons.org/licenses/by-sa/3.0/','CC BY-SA 3.0'))+
    text(ext(pack.mux.source,'SparkFun Qwiic Mux')+' · '+ext(pack.mux.scale.source,'Qwiic Scale')+' · 跳线与上拉事实摘录，'+ext(pack.mux.license,'CC BY-SA 4.0'))))+
    card('不能由此得出的结论',text('供电环路候选来自引脚功能和可达性。不会模拟芯片内部反灌电流、上电时序、热行为、睡眠固件、所有器件的动态功耗或 PCB 寄生。抽样无报警不代表整板可靠。'));
 }
 async function loadWave(f){
  if(!f)return;
  const target=item,log=await LogFile.read(f);
  if(log&&item===target){workspace.replaceLog(log);mode='wave';render()}
 }
 function handleWave(act){
  const key=item.id,old=logs.get(key);
  if(act==='waveLoad'){$('logFile').click();return}
  if(act==='waveExample'){
    workspace.replaceLog(CurrentLog.fromText('合成演练 · 20 秒',CurrentLog.sample()));
  }
  if(act==='waveClear'){LogFile.stop();workspace.replaceLog(null)}
  if(act==='waveDownload'){download('SenseQ-simulated.csv',CurrentLog.sample(),'text/csv');return}
  if(['waveWire','waveGates','wavePins','waveUnwire'].includes(act)){
    if(logicUI.act(act,old,result.analysis.circuit,item))return;
    mode='wave';render();$('sqSync')?.scrollIntoView({block:'start'});return;
  }
  if(act==='waveFocus'||act==='waveOutside'){
    if(!old?.series)throw Error('需要原始 CSV。');
    const r=old.report,g=r.bursts,focus=act==='waveOutside'?{...old.sync.stats.outside,count:1}:BurstCharge.lead(g);
    if(!focus)throw Error('请先分析高电流段。');
    const offset=old.window?.from||0;
    const pad=Math.max(r.typical*5,(focus.to-focus.from)*.12);
    const start=Math.max(0,focus.from-pad),end=Math.min(r.duration,focus.to+pad);
    const slice=CurrentLog.windowed(old.series,offset+start,offset+end);
    const view=CurrentLog.analyze(slice,r.threshold,g.joinMS);
    showDialog('原始波形局部放大','<div id="burstZoom">'+text((old.synthetic?'合成演练　':'本地采样　')+h(old.title)+'<br>下图横轴从原记录 '+u(offset+start,'s',7)+' 开始，右端对应 '+u(offset+end,'s',7)+'。保留原分段阈值。')+
      plotWave({...view,windows:null})+metrics([['起点偏移',u(focus.from-start,'s',7)],['选中组数',focus.count],['局部样本点',view.points],['局部峰值',UA(view.peak)]])+
      text('关注原文件 '+u(offset+focus.from,'s',7)+' 至 '+u(offset+focus.to,'s',7)+'，额外电量 '+u(focus.q,'µC',5)+'。图上保留相邻上下文，不更改排查清单与取样范围。')+'</div>');
    return;
  }
  if(act==='waveGroupCSV'){download('SenseQ-bursts.csv',CurrentLog.groupCSV(old),'text/csv');return}
  if(act==='waveGroup'&&old?.series){
    const ms=number('sqJoinMS');
    if(ms==null)throw Error('请填写合并间隔，0 表示不合并。');
    workspace.recalculate(old.report.threshold,BurstCharge.gap(ms));
    mode='wave';render();$('sqJoinMS')?.scrollIntoView({block:'center'});toast('已重新分组，请复核比较条件');return;
  }
  if(act==='waveThreshold'&&old?.series)workspace.recalculate(number('waveCut'));
  if(act==='waveAuto'&&old?.series)workspace.recalculate(null);
  if(act==='waveDesk'){mode='plan';render();window.scrollTo(0,0);return}
  mode='wave';render()
 }
 function plotWave(r){return scope.render(r,null,'detail')}
 function rankedWindows(r,offset=0,editable=false){
   const z=r.windows;if(!z?.top?.length)return '';
   const table=rows(['距记录起点 (s)','段内均值','电量 (µAh)','占全段电量',...(editable?['查看']:[])],z.top.map((v,i)=>[
    (i===0?'<b>':'')+num(offset+v.from,8)+' – '+num(offset+v.to,8)+(i===0?'</b>':''),UA(v.mean),num(v.chargeUAh,7),u(v.share,'%',2),...(editable?[btn('plPeak','放大','linkbtn',i)]:[])]));
   const explanation='按 '+num(z.width*1000,6)+' ms 等长分为 '+z.full+' 个完整时窗，按带符号电量排序。橙色三角标出首项。'+(z.tail>1e-8?'末尾不足一窗的部分仅参与总积分。':'')+(r.floor<0?'存在负电流，隐藏电量占比。':'');
   const quality=r.shortCount?'有 '+r.shortCount+' 段活动不足 3 个采样间隔，'+(isnum(r.shortShare)?'这些点记录的电量占总量 '+u(r.shortShare,'%',3)+'。':'')+'短脉冲的峰值和持续时间仍需复核。':'';
   return '<h3>哪段时间耗电最多</h3>'+text(h(explanation))+table+(quality?text(h(quality)):'');
 }
 function captures(number=5){
   const d=pack.meterData,ref=d.sources[number],r=d.traces[number];
   const labels=['ESP32 · experimental','ESP32 · GPIO working','nRF5340 · sweep','ESP32-H2 · 120 B','nRF52840 · 120 B','nRF5340 DK · 120 B','nRF5340 DK · 40 B'];
   const name=i=>d.sources[i].format+'　/　'+labels[i];
   const address='https://github.com/'+d.repository+'/tree/'+d.revision;
   showDialog('公开实测波形', '<div id="meterGallery">'+
    pick('meterChoice','OpenThread 低功耗终端实测 · 7 份原始采样',d.sources.map((_,i)=>[i,name(i)]),number)+
    text('独立查看公开记录的统计和包络，不会把这些读数应用到当前板。'+(r.assumption?h(r.assumption)+'。':''))+
    metrics([['时间加权均值',UA(r.mean)],['采样点',r.points.toLocaleString('zh-CN')],['采样时长',u(r.duration,'s',5)],['总电量',u(r.chargeUAh,'µAh',5)]])+
    plotWave({...r,bucket:r.envelope.map(([min,max])=>({min,max}))})+rankedWindows(r)+burstUI.view(r,0,false,true)+
    (r.floor<0?box('含负电流，已保留符号。请核对表计方向与零偏。','ask'):'')+
    text('数据来源　'+ext(address,'xaver-zak / OpenThread 实测数据')+' · CC BY-SA 4.0。SenseQ 按原采样时间积分并生成分段包络，结果不代表故障根因或盲测成绩。')+
    more('原始记录与复现','<pre>'+h(ref.path)+'\nSHA256  '+h(ref.sha256)+'</pre>'+text('使用源码包 METER_DATA.md 中的命令复核。页面只内嵌统计摘要，重新分段需要原始文件。'))+'</div>');
 }
 function waveView(){
  const log=logs.get(item.id),r=log?.report;
  const lead=card('先区分持续耗电和周期活动',text('导入电流表或功耗分析仪导出的时间序列。波形按当前案例保存，不会当成该板的实测证据。')+
   actions(btn('waveLoad','导入电流 CSV','primary'),btn('captures','查看 7 份公开实测波形'),btn('waveExample','试算 300 µA 演练'),btn('waveDownload','下载演练 CSV'),...(r?[btn('waveClear','移除波形')]:[]))+
   more('支持的文件格式与算法',text('CSV 单份上限 256 MiB、800 万个采样间隔。需要严格递增的时间和一列带单位电流。支持 time_ms,current_uA 和 PPK2 的 Timestamp(ms),Current(uA)。14585A 单通道 Current Avg 需确认时间为秒，电流为安培。时间支持 s、ms、us，电流支持 A、mA、uA、nA。数字通道可用 D0-D7 合并列或独立 D0 到 D7，值为 0、1、X 或 -。允许额外列，逗号、制表符或分号分隔。')+
   '<pre>time_ms,current_uA\n0,10\n10,12\n20,11</pre>'+text('每个读数保持到下一时间点，最后一个采样点用于界定结束时间。平均电流按实际时长积分。默认阈值由加权中位数、低分位噪声和幅度估算。连续越阈合并为一段。至少 4 段完整活动且间隔均在平均周期的 ±10% 内才标记周期性。波形只提示排查顺序，不能识别具体的唤醒源。')));
  if(!r)return lead+box('保持相同供电点和工作阶段再比较。若同时接着 USB 调试器，先核实它是否改变板子供电。','ask')+workspace.wave();
  const messages={
   periodic:['先查周期活动','先把高电流段与唤醒定时器、通信和采样日志对齐，然后仅改变一个允许的唤醒条件复测。不能单凭波形判定 MCU 被唤醒。'],
   pulse:['先查高电流段','高电流段贡献较大。先比对时间点与外设活动，核实采样窗口是否覆盖完整周期。'],
   steady:['先查持续负载','这段记录没有显示高电流活动占主导。检查电源使能、上拉偏置、常供电支路及芯片实际休眠模式。'],
   review:['先复核采样条件','当前记录可能受采样空缺、量程、符号或分段阈值影响。优先改善采样后再归因。']
  }[r.kind];
  const out=hero(log.synthetic?'合成演练 · 不代表任何实物读数':(log.series?'本地 CSV · ':'已恢复的汇总 · ')+short(log.title),messages[0],text(messages[1])+
    (r.kind==='review'&&r.windows?.top?.length?text('可先回看电量最大的完整时窗。当前均值为采样积分，质量告警未解除，暂不写入休眠预算。'):'')+
    actions(btn('waveDesk','回到排障工作台'),btn('captures','查看公开采样对照'),...(item.id==='timed'&&log.synthetic&&!log.info?.declaredSynthetic?[btn('plCostPair','演练同均值对照')]:[])));
  const detail=card('电流随时间的变化',metrics([['时间加权均值',UA(r.mean)],['低电流段均值',UA(r.base)],['高电流段额外占比',u(r.share,'%',1)],['稳定间隔',u(r.period,'s',4)]])+
   plotWave(r)+text('时长 '+u(r.duration,'s',4)+'，'+r.points+' 个采样点，电量积分 '+u(r.chargeUAh,'µAh',5)+'。青色为分段包络，橙色虚线标出图内的分段阈值。')+
   metrics([['高电流段',r.count+' 次'],['时间占比',u(100*r.highFraction,'%',2)],['峰值',UA(r.peak)],['相对基线增加',UA(r.excess)]])+
   text('额外占比用高电流段相对低电流段均值的增加量计算。低电流段不必然等于深睡。')+
   (log.window?box('已截取原始记录的 '+num(log.window.from,8)+' 至 '+num(log.window.to??log.window.from+r.duration,8)+' s。图上时间从当前窗口起点开始。'+btn('plRangeAll','恢复全段','linkbtn')):'')+
   rankedWindows(r,log.window?.from||0,!!log.series&&!workspace.paired())+
   (log.series?fields(field('waveCut','分段阈值 (µA)',num(r.threshold,6)))+actions(btn('waveThreshold','重新分段','primary'),btn('waveAuto','使用自动阈值')):box('记录保存的是统计结果和波形包络。重新导入原始 CSV 后可以修改阈值。','ask'))+
   r.warnings.map(t=>box(h(t),'risk')).join('')+
   (r.bouts.length?more('前 60 个高电流段',rows(['开始 (s)','持续时间 (ms)','峰值 (µA)','间隔数'],r.bouts.map(b=>[num(b.at,5),num(b.duration*1000,4),num(b.max,3),num(b.samples,0)]))):''));
  const breakdown=logicUI.view(log,result.analysis.circuit)+burstUI.view(r,log.window?.from||0,!!log.series);
  return out+(log.info?.assumption?box(h(log.info.assumption),'ask'):'')+(workspace.paired()?workspace.wave()+breakdown+detail:breakdown+detail+workspace.wave())+lead;
 }
 function modelProof(){
   const p=pack.proof;
   if(!p)return card('工况提取',text('未找到与当前代码一致的实测记录。运行 node note-model.cjs --verify 检查。'));
   const details=p.cases.map((c,i)=>more(['工作与休眠','单位不同','缺少整板读数'][i]+' · '+h(c.id),
    '<pre>'+h(ConditionNotes.prompt(c.note))+'</pre>'+text('预期行号与换算结果　'+h(JSON.stringify(c.expected)))+
    rows(['本地模型','回复原文','本地复核'],p.results.map(r=>[h(r.reportedModel),'<code>'+h(r.answers[i])+'</code>',
      r.rows[i].pass?tag('ok','通过'):tag('risk','未通过')+' '+h(r.rows[i].error)])))).join('');
   return card('从测试记录提取工况',text('模型只选证据行，程序读取原文并换算单位。若记录只有单颗传感器的电流，整板实测一栏应留空。')+
    metrics([['同题通过',p.distinctPassingProviders+' 家','同一提供方去重'],['实际运行',p.results.length+' 个模型','本地 GGUF 权重'],['公开样例',p.cases.length+' 组','小样本功能验证']])+
    rows(['模型及版本','权重来源','结果','逐题核对'],p.results.map(r=>[h(r.reportedModel),r.source==='publisher'?'原厂发布':'社区量化',
     tag(r.pass?'ok':'risk',r.passed+' / '+r.total),r.rows.map(t=>t.pass?'通过':'未通过').join('　')]))+
    text('SenseQ '+h(p.release)+' · 下方可查每题输入和各模型的原始回复。网页不联网。通过结果仅限于这组输入。')+details+
    more('怎样使用自己的测试记录',text('打开“排查清单 → 填写读数 → 从测试记录提取目标与实测”。可以直接粘贴、读入 TXT，或选择本地模型生成的 JSON。逐行核对原文、供电位置和休眠阶段后再保存。')+
     '<pre>node note-model.cjs --scan examples/sleep-note.txt\nnode note-model.cjs --verify\nnode note-model.cjs --extract qwen Qwen3-1.7B-Q8_0.gguf out/note.json examples/sleep-note.txt</pre>'+
     text('运行器安装和公开样例见源码包 MODEL_TEST.md。任务摘要 '+h(p.taskSHA256)+ '。')));
 }
 function models(){
   return modelProof()+card('扩展任务 · 电路计算复核',text('另有 10 家云端接口的适配代码。以下手工核对只检查回复内容，不能证明接入了某一厂商。')+
   '<div class="row stack">'+pack.providers.map(p=>tag('',p.name)).join('')+'</div>'+
    actions(btn('task','下载公开测试题','primary'),btn('copytask','复制题目'))+
    more('查看标准任务 · '+h(ModelEval.version),'<pre>'+h(ModelEval.task)+'</pre>')+
    text('任务只含公开演示数据。粘贴模型原始回复后可检查数值、单位、判断和位号。正式验证另需保留实际调用记录。')+
    '<textarea id="code" placeholder="在此粘贴模型返回的 JSON" aria-label="待核对的模型输出"></textarea>'+actions(btn('score','核对回复','primary'))+'<div id="score"></div>')+
    card('命令行验证',text('在源码目录运行以下命令。实时调用需要你提供相应模型服务的账号配置，并可能计费。')+'<pre>node models.cjs --list\nnode models.cjs --prompt out/task.txt\nnode models.cjs --score out/reply.json</pre>');
 }

 let settingsNets=[];
 function config(){
   if(result.mux){ mode='diagnose'; render();$('mxcount')?.focus();return }
   const c=result.analysis.circuit;
   const special=[...new Set([...Object.keys(env.rails||{}),...Object.keys(env.sleep||{}),...result.power.pads.flatMap(q=>[q.io,...q.src]),...result.trace.candidates.flatMap(q=>[q.source,q.rail]),...Object.keys(result.power.rails)])].filter(n=>n!==c.ground&&c.nodes.includes(n));
   settingsNets=special.slice(0,14);
   let body=text('只填写确认的条件。常态是该网络的实际供电电压。休眠留空表示未指定，0 仅用于确定已拉低的网络，高阻请填 Z。')+
   (settingsNets.length?rows(['候选网络','常态 (V)','休眠 (V 或 Z)'],settingsNets.map((n,i)=>[h(n),'<input type="number" step="any" aria-label="常态 '+h(n)+'" id="r'+i+'" value="'+h(env.rails?.[n])+'">','<input aria-label="休眠 '+h(n)+'" id="s'+i+'" value="'+h(env.sleep?.[n]===null?'Z':env.sleep?.[n])+'">'])):'')+
    fields(pick('addNet','增加一个供电网络',[['','请选择'],...c.nodes.filter(n=>n!==c.ground&&!settingsNets.includes(n)).slice(0,5000).map(n=>[n,n])],''),field('railValue','常态值 (V)','','留空不添加'),field('sleepValue','休眠值 (V 或 Z)','','可留空','text'))+
    text('仅将独立的电源设为常态约束。已由稳压器生成或 SPICE 电压源驱动的节点请勿重复设置。')+
    fields(pick('meter','测量电源',[['','自动选择'],...c.nodes.filter(n=>n!==c.ground).slice(0,5000).map(n=>[n,n])],env.meterNet||''),field('bg','目标电流 (µA)',env.budgetUA),field('tolR','缺省电阻公差 (%)',env.resTol),field('tolV','缺省电源偏差 (%)',env.supplyTol))+
    fields(pick('sweep','反推标称电源',[['','不反推'],...c.nodes.filter(n=>n!==c.ground).slice(0,5000).map(n=>[n,n])],env.sweepRail||''),field('cap','总线电容 (pF)',env.cap),field('khz','速率 (kHz)',env.khz),field('sink','低电平预算 (mA)',env.sink),field('vol','低电平 (V)',env.vol))+
    actions(btn('apply','按上表复算','primary'),btn('advanced','改用 JSON 高级设置'),btn('savecfg','导出当前条件'));
   showDialog('设置工况',body);
 }
 function edits(next){
  // Electrical or timing edits invalidate previous measurements.
  if(next.lossFloor){delete next.lossFloor.wholeInput;delete next.lossFloor.pins}
  for(const k of ['branchTest','experiments','measuredUA','repeatUA'])delete next[k];
  return next;
 }
 function readConfig(){
   const next=cl(env);next.rails=next.rails||{};next.sleep=next.sleep||{};
   const set=(k,n,v)=>v===''||v===undefined?delete k[n]:Object.defineProperty(k,n,{value:v,writable:true,configurable:true,enumerable:true});
   const one=(n,rv,sv)=>{
    set(next.rails,n,rv===null?'':rv);sv=sv.trim();
    if(sv&&!/^Z$/i.test(sv)&&!isnum(+sv))throw Error(n+' 的休眠值应为电压或 Z');
    set(next.sleep,n,/^Z$/i.test(sv)?null:sv===''?'':+sv);
   };
   settingsNets.forEach((n,i)=>one(n,number('r'+i),$('s'+i).value));
   if($('addNet').value)one($('addNet').value,number('railValue'),$('sleepValue').value);
   for(const [k,id] of [['meterNet','meter'],['sweepRail','sweep'],['budgetUA','bg'],['resTol','tolR'],['supplyTol','tolV'],['cap','cap'],['khz','khz'],['sink','sink'],['vol','vol']]){
     const val=$(id).tagName==='SELECT'?$(id).value:number(id);if(val==null||val==='')delete next[k];else next[k]=val;
   }
   if(next.meterNet&&!Object.hasOwn(next.rails,next.meterNet)&&!Object.hasOwn(next.sleep,next.meterNet)&&!Object.hasOwn(result.power.rails,next.meterNet))throw Error('请先指定所选测量电源的电压');
   return edits(next);
 }
 function assemblyPage(first=false){
  const page=JSON.parse($('assemblyPage').textContent),marker='<script id="transfer" type="application/json">null</script>';
  const current=item?.raw?.components?{name:item.name,raw:item.raw,...(item.benchMap?{pcb:item.benchMap}:{}),...(first?{first:true}:{})}:null;
  if(!page.includes(marker))throw Error('未找到装配反查页面。');
  const body=current?page.replace(marker,()=>marker.replace('null',()=>JSON.stringify(current).replace(/[<>&\u2028\u2029]/g,s=>'\\u'+s.charCodeAt(0).toString(16).padStart(4,'0')))):page;
  const url=URL.createObjectURL(new Blob([body],{type:'text/html;charset=utf-8'}));
  showDialog(first?'万用表首测':'装配反查 · 单板读数定位',text(first?'按网表匹配散件与位号。断电后逐只测阻值，再与分压记录交叉复核。':'从同一组电流和电压读数排查电阻互换、拿错阻值、开路和跳帽未接通。')+
   box(current?'带入当前原始网表 '+h(item.name)+'。将重新确认仪表和边界，临时改值和已有读数不会带入。':'当前案例没有嘉立创网表，将从 SQ01 演练开始。')+
   text('只在本机计算。独立页也支持导入 .enet 和工程文件夹。需要实际 PCB 坐标时可在源码目录执行 <code>node senseq.cjs --assembly 工程.eprj3 装配反查.html</code>。')+
   '<div class="actions"><a id="benchOpen" target="_blank" rel="noopener" href="'+h(url)+'">'+(first?'打开首测页':'打开反查页')+' ↗</a><a id="benchSave" download="SenseQ-Assembly.html" href="'+h(url)+'">保存离线 HTML</a></div>');
  $('panel').addEventListener('close',()=>setTimeout(()=>URL.revokeObjectURL(url),1500),{once:true});
 }
 function projectHelp(file,second=false){
   const old=/\.eprj2$/i.test(file.name);
   const plain=old?'当前仅直读专业版 .eprj3 文件夹。这份旧版工程可在嘉立创 EDA 中导出 .enet 原理图网表，再选择网表。':
    '单独选择 .eprj3 只能读到目录。请返回上一级，选择同时含入口文件和 sch 子目录的工程文件夹。';
   const diagram=old?'':'<div class="wb-path"><b>选择这一层 · 工程文件夹</b>\n├─ '+short(file.name,64)+'\n└─ sch / 原理图 / 图页.esch2</div>';
   showDialog(old?'请导出原理图网表':'还需要原理图文件夹','<div class="wb-help">'+text(plain)+diagram+
     actions(old?'':btn('folder',second?'打开新版工程文件夹':'打开工程文件夹','primary',second?'second':''),btn(second?'wbRevisionFile':'open',second?'选择新版 .enet':'选择 .enet 网表',old?'primary':''))+
     text('原来的排查记录仍在。本页只在本机计算。浏览器的文件选择提示不会把工程发送到服务器。')+'</div>');
 }
 function guide(){
   showDialog('使用说明',(!imported?actions(btn('wbTry','试用 SQ02 工程','primary'),btn('resume','恢复排查记录')):'')+stack([
    ['从单板开始','在嘉立创 EDA 专业版导出 JLCEDA 格式的原理图网表 .enet，再点“导入网表”。可直接拖入文件。也可拖入 SenseQ 交样页生成的原始 ZIP，同时加载网表和工况。不会修改原工程。'],
    ['先核对供电和待机目标','核对正端和参考端，再填目标与端间电压。支持 0.15 mA、3300 mV 等写法。有电池和常接支路时，也可选“按待机天数”。试算后点确认应用，导出记录只含已应用的条件。'],
    ['查找测点','点击引脚或电阻位号，核对网络和同网端点。回到排查清单后填写同一工况的电位。不要把未知或高阻的引脚当成 0 V。'],
    ['用读数筛掉错误猜测','保持供电和测量时段一致，单独改变允许的一个条件并复测。先看电压，再比较电流差额。所有数字都可以留空。'],
    ['导出并恢复本次排障','导出记录带有工况、原始网表和读数。下次直接拖入 JSON 记录即可恢复并重新计算。未导出的修改只留在当前页。分享前请删除敏感信息。']
   ])+
   '<h3>直接读取 .eprj3</h3>'+text('单个入口文件没有完整连线。请先保存工程，再选直接含 .eprj3 和 sch 子目录的工程文件夹。浏览器可能提示“上传”，本页仅在本机读取索引和所选原理图的 .esch2。不会读取 PCB、程序和附件内容。')+
   actions(btn('folder','打开工程文件夹','primary'))+
   text('读取所选原理图的所有图页，只分析基础装配。多单元器件、层次模块、总线或冲突网名请改用原生网表。文件夹直读不含原生 DRC。')+
   '<h3>需要原生检查或图纸截图时</h3>'+text('在源码包中执行以下命令，需已连接嘉立创 EDA 专业版 CLI。本程序仅在副本中打开工程。加 --locate 可在报告中标记所选页的引脚，此时报告含原图，分享前请核对。')+
   '<pre>node senseq.cjs examples/domain-host/SenseQ/SenseQ.eprj3 out/board.html --config examples/domain.json --locate --markdown</pre>'+
   text('支持 .cir、.sp、.ckt 等线性网表子集。选择“工作余量”可检查电压、公差、功率和可用的小信号响应。')+actions(btn('open','选择本地网表','primary'),btn('viewConfig','查看条件示例'))+
   more('开源许可与第三方资料',pack.notices.map(([name,body])=>more(h(name),'<pre>'+h(body)+'</pre>')).join('')));
 }
 function download(filename,content,type='application/json'){
   const url=URL.createObjectURL(new Blob([content],{type:type+';charset=utf-8'})),a=document.createElement('a');a.href=url;a.download=filename;
   document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);
 }
 async function openProject(files,second,teaching=false){
   const ticket=++projectTicket,target=item;
   revisions.cancelRead();
   let folder;
   try{folder=await ProjectFiles.folder(files)}catch(e){if(ticket===projectTicket&&target===item)throw e;return}
   if(ticket!==projectTicket||target!==item)return;
   const data={folder,ticket,target,second,teaching};
   if(folder.list.length>1){
    pending=data;
    showDialog('选择要复核的原理图',text('每次只读取一份原理图，同一份原理图的图页合并分析。')+
      '<label>原理图<select id="pfSelect">'+folder.list.map((g,i)=>option(i,g.name+' · '+g.pages.length+' 页',0)).join('')+'</select></label>'+
      actions(btn('chooseProject','读取所选原理图','primary')));
   }else await useProject(data,0);
 }
 async function useProject({folder,ticket,target,second,teaching},i){
   let page;
   try{page=await folder.read(folder.list[i])}catch(e){if(ticket===projectTicket&&target===item&&(!second||mode==='revision'))throw e;return}
   const {raw,project,notes}=page;
   if(ticket!==projectTicket||target!==item||(second&&mode!=='revision'))return;
   const name=folder.name;
   if(second){
    revisions.install(item,{name,raw,project});toast('已对比新版基础原理图，未运行原生 DRC');return;
   }
   const env=teaching?{budgetUA:150,lossFloor:{from:'DUT',ref:'GND',sourceV:3.3}}:{};
   Sense.run(raw,env,pack);
   replaceInput({id:'input',name,raw,project,env,drc:null,notes,teaching,
    caption:teaching?'工程直读 · 假设工况，未运行原生 DRC':'文件夹直读 · 未运行原生 DRC'});
   go('input',true);
   toast(teaching?'已从 SQ02 工程复算，请试填引脚电位。':'已读取 '+project.pages.length+' 页原理图。请核对工况与引脚。');
 }
 $('panel').addEventListener('close',()=>{if(!$('panel').open)pending=null});
 async function openFile(file){
   if(!file)return;
   const active=++projectTicket;pending=null;
   wb.invalidate();revisions.cancelRead();
   const readFile=async method=>{
    try{return await file[method]()}catch(e){if(active===projectTicket)throw Error('文件无法读取，请确认仍在原位置后重选。')}
   };
   if(/\.(csv|tsv)$/i.test(file.name)){await loadWave(file);return}
   if(/\.eprj[23]$/i.test(file.name)){projectHelp(file);return}
   if(/\.zip$/i.test(file.name)){
    if(file.size>Intake.maxZip)throw Error('交样 ZIP 超出 19 MiB');
    const buf=await readFile('arrayBuffer');if(active!==projectTicket)return;
    const take=Intake.open(new Uint8Array(buf));
    const base=Sense.run(take.raw,take.env,pack);
    const book=Labbook.read();
    Triage.run(base,take.env,book);
    replaceInput({id:'input',name:take.id+'.zip',intakeId:take.id,raw:take.raw,env:take.env,drc:null,book,
      caption:(take.practice?'交样演练':'首轮交样')+' · 网表与工况，实物来源待核对'});
    go('input',true);
    toast(take.flags.length?'已载入。请复核名称是否包含私密信息或答案。':'已载入精简网表、读数和电源工况。');return;
   }
   const large=file.size>16777216;
   if(large&&(!/\.json$/i.test(file.name)||file.size>67108864))throw Error('网表限 16 MiB，可恢复记录限 64 MiB');
   const contents=await readFile('text');if(active!==projectTicket)return;
   const raw=large?JSON.parse(contents.replace(/^\uFEFF/,'')):CircuitIO.parse(contents,file.name);
   if(large&&!(raw?.session?.schema===2&&raw?.settings&&Sense.supports(raw.version)))throw Error('普通网表限 16 MiB');
   if(Sense.supports(raw?.version)&&raw.settings){
    if(!raw.session||![1,2].includes(raw.session.schema))throw Error('该文件是只读结果。请使用工作台导出的可恢复记录或导入原网表。');
    const v=raw.session,ref=pack.examples.find(t=>t.id===v.id);
    const source=ref||{id:'input',intakeId:raw.intakeId,raw:v.raw,name:String(v.name||file.name),env:{},teaching:v.teaching===true,drc:null,caption:v.teaching===true?'从演练记录恢复 · 条件为假设':'从本地记录恢复 · 未重新运行原生检查'};
    if(!ref&&(!v.raw||v.id!=='input'||raw.settings.mux))throw Error('缺少可恢复的原网表');
    if(!ref&&v.initial&&typeof v.initial==='object'&&!v.initial.mux)source.env=v.initial;
    const checked=Sense.run(source.raw,raw.settings,pack);Sense.run(source.raw,source.env,pack);
    const readings=Object.create(null);
    for(const path of checked.trace.candidates){
      const q=raw.records?.[path.key];if(!q)continue;
      const b={oneChange:q.oneChange===true,origin:'entered'};
      for(const k of ['u0','u1','i0','i1','dv','di'])b[k]=q[k]??null;
      if(ref?.id==='core'&&['reported','adapted'].includes(q.origin)){
       b.origin=b.u0===2.3&&b.u1==null&&b.i0===1160&&b.i1===1?'reported':'adapted';b.oneChange=false;
      }
      Pathfinder.assess(path,b);readings[path.key]=b;
    }
    if(!ref&&v.map)source.map=PinMap.validated(v.map);
    if(!ref&&v.benchMap){
      const checkedMap=ProbeMap.compare(checked.analysis.circuit,v.benchMap);
      if(!checkedMap.ok)throw Error(checkedMap.reason);
      source.benchMap=checkedMap;
    }
    if(!ref&&v.project){source.project=ProjectFiles.validated(v.project,v.raw);source.notes=ProjectFiles.notes(source.project)}
    const restoreBook=Labbook.read(v.book||{}),restoreLog=Labbook.log(v.log),restoreFW=Labbook.firmware(raw.firmware);
    Triage.run(checked,raw.settings,{...restoreBook,log:restoreLog,fw:restoreFW});
    if(v.revision){
     if(source.intakeId||raw.settings.mux)throw Error('交样或组合模式不支持改版记录');
     Revision.compare(source.raw,v.revision.raw,raw.settings,pack,{batteryV:v.revision.batteryV});
    }
    revisions.set(source,v.revision);
    if(!ref)replaceInput(source);
    cache.set(source.id,{env:raw.settings,experiment:readings,sim:v.sim===true,fieldMode:false});
    logs.set(source.id,restoreLog);files.set(source.id,restoreFW);
    workspace.restore(source.id,restoreBook);
    go(source.id);
    draftTrace=Math.max(0,checked.trace.candidates.findIndex(q=>q.key===v.trace));
    mode=Object.hasOwn(tabs,v.view)&&v.view!=='models'?v.view:'diagnose';
    render();toast('已从本地记录恢复并复算。未核验读数来源。');return;
   }
   const incoming={id:'input',name:file.name,raw,env:{},drc:null,caption:'本地网表'};
   Sense.run(raw,{},pack);
   replaceInput(incoming);go('input',true);toast('已载入网表，请核对供电端');
 }
 function currentAction(act,x){
   const p=result.power.passive,next=cl(env);
   if(act==='cleanUA'){edits(next);sim=false}
   else if(act==='branch'){
    next.branchTest=x;delete next.repeatUA;
   }else if(act==='simulate'){
    if(next.lossFloor)delete next.lossFloor.wholeInput;
    sim=true;next.branchTest=p.branches[0].key;
    next.measuredUA=320;next.repeatUA=319;next.errorUA=2;
   }else{
    if(next.lossFloor)delete next.lossFloor.wholeInput;
    next.measuredUA=number('beforeUA');next.repeatUA=number('afterUA');next.errorUA=number('toleranceUA');next.budgetUA=number('budgetUA');next.branchTest=$('branchKey').value;
    if(act==='appendUA'){
      if(next.measuredUA==null||next.repeatUA==null)throw Error('先输入两次读数。');
      const now=Sense.run(item.raw,next,pack).power.passive;
      (next.experiments??=[]).push({branch:next.branchTest,before:next.measuredUA,after:next.repeatUA,error:now.changeError,source:sim?'simulation':'entered'});
      next.branchTest=now.next||next.branchTest;delete next.repeatUA;
    }
   }
   update(next,act==='simulate'?'已填入教学样本，未使用实物读数':'已更新复测',true);
   $('branchKey')?.scrollIntoView({block:'center'});
 }

 async function action(act,x,trigger){
   clear();
   const d=()=>{$('panel').close()},form=$('panel').open;
   if(act==='close'){d();return}
   if(act==='wbRevisionFile'){d();$('revFile').click();return}
   if(act==='wbApplyExport'||act==='wbSavedExport'){
    d();
    if(act==='wbApplyExport'&&!workspace.commit())return;
    return action(x,'confirmed-only');
   }
   if(act.startsWith('wb'))return wb.act(act,x);
   if(form&&$('dbody').querySelector('.wb-tools')&&['print','export'].includes(act))d();
   if(x!=='confirmed-only'&&['export','print','plMarkdown'].includes(act)&&workspace.pending()){
    const verb=act==='print'?'打印':'导出';
    return showDialog('有一组数值还在试算',text('这次输入还没有应用。可以把它加入排查清单，或只'+verb+'上一次确认的结果。')+
     actions(btn('wbApplyExport','应用并'+verb,'primary',act),btn('wbSavedExport','只'+verb+'已确认的结果','',act)));
   }
   if(act==='folder'){
    if(!('webkitdirectory' in $('projectDirectory')))throw Error('本浏览器不支持目录选择，请用新版 Edge 或 Chrome，或直接导入 .enet。');
    if(form)d();
    $('projectDirectory').dataset.role=x;$('projectDirectory').click();return;
   }
   if(act==='chooseProject'&&pending){const p=pending,i=+$('pfSelect').value;pending=null;d();await useProject(p,i);return}
   if(act==='pfLocate'){explorer.locate(x);if(trigger?.closest('#lfReport'))wb.pinFrom();if(form)d();capture();mode='connections';render();window.scrollTo(0,0);return}
   if(act.startsWith('pf'))return explorer.act(act,x);
   if(act.startsWith('rv'))return revisions.act(act,x);
   if(act.startsWith('pl')){await workspace.act(act,x);return}
   if(act.startsWith('wave')){handleWave(act);return}
   if(act==='fwLoad'){$('fwFile').click();return}
   if(act==='fwClear'){files.set(item.id,null);render();return}
   if(act==='open'||act==='resume'){if(form)d();$(act==='open'?'load':'recordFile').click();return}
   if(act==='assembly'||act==='firstCheck'){assemblyPage(act==='firstCheck');return}
   if(act==='guide'){guide();return}
   if(act==='captures'){captures();return}
   if(act==='config'){config();return}
   if(act==='apply'){update(readConfig());return}
   if(act==='advanced'||act==='viewConfig'){
     const n=act==='advanced'?readConfig():cl(pack.examples.find(q=>q.id==='host').env);
     showDialog('高级配置 JSON',text('sleep 值为 null 表示休眠电位未知。bias 数组可设定休眠时 GPIO 等效上下拉。不要复制和当前工程不符的位号。')+
      '<textarea id="dconfig" spellcheck="false" aria-label="工况 JSON">'+h(tsv(n))+'</textarea>'+
      (act==='advanced'?actions(btn('applyJson','应用 JSON','primary'),btn('config','返回')):actions(btn('guide','返回说明')))+
      more('偏置与未支持芯片的引脚示例','<pre>'+h(tsv({bias:[{id:'MCU_PULL',net:'IRQ',ref:'GND',ohms:45000}],pads:[{id:'U6',ioPin:8,pin:4,extra:0.3}],limits:[{id:'实测设计条件',net:'OUT',min:3.2,max:3.4}]}))+'</pre>'+text('这里只是填写格式，数值均为假设。')));
     return;
   }
   if(act==='applyJson'){const obj=JSON.parse($('dconfig').value);if(!obj||typeof obj!=='object'||Array.isArray(obj)||obj.mux)throw Error('需要当前工程的工况对象');update(obj);return}
   if(act==='savecfg'){download('SenseQ-conditions.json',tsv(env));return}
   if(act==='go'){if(form)d();go(x);return}
   if(act==='reset'){
    if(item===imported){
     prior=park(true);
     imported={...item};
    }
    go(item.id,true);
    if(item===imported)toast('已重置，在「我的工程」中可撤销');
    return;
   }
   if(act==='tab'){const previous=mode;wb.hide();capture();mode=x;render();if(!wb.pinBack(previous,x))window.scrollTo(0,0);return}
   if(act==='jumpMeasure'){$('record').scrollIntoView({block:'center'});$('u0').focus({preventScroll:true});return}
   if(act==='evidence'){$('chain').open=true;$('chain').scrollIntoView({block:'center'});return}
   if(act==='field'||act==='clearfield'){
    if(act==='field'){draftTrace=0;experiment[traceNow().key]={u0:2.3,i0:1160,i1:1,oneChange:false,origin:'reported'};fieldMode=true}
    else{delete experiment[traceNow().key];fieldMode=false}
    remember();render();$('record').scrollIntoView({block:'center'});return;
   }
   if(act==='assess'){capture();$('measureResult').scrollIntoView({block:'nearest'});return}
   if(['branch','simulate','appendUA','cleanUA','checkUA'].includes(act)){currentAction(act,x);return}
   if(act==='export'){
    capture();
    const readings=Object.fromEntries(Object.entries(experiment).map(([k,v])=>[k,{...v,assessment:Pathfinder.assess(result.trace.candidates.find(t=>t.key===k),v)}]));
    const log=logs.get(item.id);
    const pair=revisions.reportPair();
    const session={schema:2,teaching:item.teaching||undefined,revision:pair?.pair,log:CurrentLog.portable(log),book:workspace.snapshot(),benchMap:item.id==='input'?item.benchMap:undefined,project:item.id==='input'?item.project:undefined,map:item.id==='input'?item.map:undefined,view:mode,id:item.id,trace:traceNow()?.key,sim,name:item.name,raw:item.id==='input'?item.raw:undefined,initial:item.id==='input'?item.env:undefined};
    const data={...Sense.summary(result),revision:pair?.report,intakeId:item.intakeId,firmware:files.get(item.id),case:item.name,origin:item.caption,settings:env,drc:item.drc,records:readings,recordType:sim?'simulation':Object.values(readings).some(t=>['reported','adapted'].includes(t.origin))?'reported or edited':'entered or blank',publicSource:item.field,caseNote:item.raw?.note,imported:!!(item.id==='input'),session};
    data.triage=Triage.summary(workspace.plan());
    if(data.triage.simulation)data.recordType='simulation';
    let record=tsv(data);
    if(new Blob([record]).size>67108864)record=JSON.stringify(data);
    if(new Blob([record]).size>67108864)throw Error('记录超过 64 MiB，请移除对比网表或拆分原理图后再导出。');
    download('SenseQ-'+item.id+'-record.json',record);return
   }
   if(act==='print'){capture();window.print();return}
   if(act==='rfix'||act==='rall'){
    const a=act==='rfix'?{R1:'49.9k'}:{R1:'49.9k',R3:'3.3k',R4:'3.3k'};
    update({...edits(cl(env)),overrides:a});return;
   }
   if(['vnom','v1','v9','vnone'].includes(act)){
    update({sweepRail:'VCC',rails:act==='vnone'?{}:{VCC:act==='v9'?9:8},resTol:act==='vnom'?0:1});return;
   }
   if(act==='tryvalue'||act==='clearvalue'){
    let o={...env.overrides};
    if(act==='tryvalue'){const v=$('partValue').value.trim();if(!v)throw Error('请填元件新值');o={...o,[$('partNumber').value]:v}}
    else o={};
    update({...edits(cl(env)),overrides:o});return;
   }
   if(act.startsWith('mux')){
    const p={...result.mux.p};
    if(act==='muxBest'){p.mainOn=result.mux.best.mainOn;p.scale=result.mux.best.scale}
    if(act==='muxOne')p.mainOn=1;
    if(act==='muxDefaults')Object.assign(p,MuxCase.defaults);
    if(act==='muxNoScale')p.scale=false;
    if(act==='muxRun')for(const k of Object.keys(p))p[k]=k==='scale'?$('mxscale').value==='1':number('mx'+k);
    update({mux:p});return;
   }
   if(act==='task'){download(ModelEval.version+'.txt',ModelEval.task,'text/plain');return}
   if(act==='copytask'){
    try{await navigator.clipboard.writeText(ModelEval.task);toast('已复制')}
    catch{download(ModelEval.version+'.txt',ModelEval.task,'text/plain')}return;
   }
   if(act==='score'){
    const d=ModelEval.score($('code').value);
    $('score').innerHTML=box((d.pass?'题目通过':'题目未通过')+'　'+h(d.message)+'。这里不核验模型身份。',d.pass?'ok':'risk')+rows(['组','结果','需核对'],d.rows.map(t=>[h(t.id),tag(t.pass?'ok':'risk',t.pass?'通过':'未通过'),h(t.issues.join('、')||'—')]));return
   }
 }
 document.addEventListener('click',e=>{const b=e.target.closest('button[data-act]');if(b)action(b.dataset.act,b.dataset.key||'',b).catch(showError)});
 document.addEventListener('change',e=>{
   const t=e.target;
   try{
    if(t.id==='picker')go(t.value);
    if(t.id==='meterChoice')captures(+t.value);
    if(t.id==='fwFile'){
     const f=t.files[0],target=item;t.value='';
     if(f){if(f.size>3145728)throw Error('源码限 3 MiB');f.text().then(code=>{if(item!==target)return;files.set(item.id,{name:f.name,synthetic:code.trim().replace(/\r/g,'')===Timing.sample().trim(),...PowerModes.firmware(code)});render();$('fwPanel')?.scrollIntoView({block:'center'});toast('已读取固件线索，仅用于对照')}).catch(showError)}
     return;
    }
    if(t.id==='logFile'){loadWave(t.files[0]).catch(showError);t.value='';return}
    if(t.id==='plEvidence'){clear();workspace.loadNote(t.files[0],t).catch(showError);t.value='';return}
    if(t.id==='afterFile'){workspace.importAfter(t.files[0]).catch(showError);t.value='';return}
    if(t.id==='projectDirectory'){
     const files=Array.from(t.files);t.value='';if(!files.length)return;
     clear();openProject(files,t.dataset.role==='second').catch(showError);return;
    }
    if(t.id==='revFile'){clear();projectTicket++;revisions.open(t.files[0]);t.value='';return}
    if(t.id==='load'||t.id==='recordFile'){openFile(t.files[0]).catch(showError);t.value=''}
    if(t.id==='powerMode'){
     const sleep=t.value==='unknown'?{}:{VHOST:3.3,VSENS:t.value==='float'?null:t.value==='track'?3.3:0};
     update({...edits(cl(env)),sleep});
    }
    if(t.id==='whichTrace'){capture();draftTrace=+t.value;fieldMode=false;render()}
    if(t.id==='branchKey')currentAction('branch',t.value);
   }catch(e){showError(e)}
 });

 try{go(imported?'input':'timed')}catch(e){showError(e)}
})();
