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
 const stack=a=>'<div class="stack">'+a.map(([label,v],i)=>'<div><i>'+(i+1)+'</i><div><h3>'+label+'</h3><p>'+v+'</p></div></div>').join('')+'</div>';
 const more=(k,v,opened=false)=>'<details'+(opened?' open':'')+'><summary>'+k+'</summary>'+v+'</details>';
 const ext=(url,t)=>/^https:\/\//i.test(url)?'<a target="_blank" rel="noreferrer noopener" href="'+h(url)+'">'+h(t)+' ↗</a>':h(t);
 const field=(id,name,v='',placeholder='',kind='number')=>'<label>'+h(name)+'<input type="'+kind+'" '+(kind==='number'?'step="any" ':'')+'id="'+id+'" value="'+h(v)+'" placeholder="'+h(placeholder)+'"></label>';
 const fields=(...vs)=>'<div class="fields">'+vs.join('')+'</div>';
 const option=(v,s,which)=>'<option value="'+h(v)+'"'+(String(v)===String(which)?' selected':'')+'>'+h(s)+'</option>';
 const pick=(id,name,arr,sel)=>'<label>'+h(name)+'<select id="'+id+'">'+arr.map(t=>option(t[0],t[1],sel)).join('')+'</select></label>';
 const number=id=>{if(!$(id))return null;if($(id).validity.badInput)throw Error('请核对数字格式');const v=$(id).value.trim();if(v==='')return null;if(!isnum(+v))throw Error('需要数值');return +v};
 const tsv=ob=>JSON.stringify(ob,null,2);
 let item,env,result,baseline,mode='diagnose',experiment={},draftTrace=0,sim=false,fieldMode=false,compareNote='',timer,ready=false;
 let imported=pack.imported||null,cache=new Map();
 const tabs={diagnose:'排障工作台',review:'工作余量',coverage:'依据与范围',models:'模型验证'};
 function clicked(k){return pack.examples.find(q=>q.id===k)||imported}
 function showError(e){
   const el=$('panel').open?$('derror'):$('error');el.textContent=e.message||String(e);el.hidden=false;el.scrollIntoView({block:'nearest'});
 }
 const clear=()=>{$('error').hidden=$('derror').hidden=true};
 function toast(msg){const t=$('toast');t.textContent=msg;t.hidden=false;clearTimeout(timer);timer=setTimeout(()=>{t.hidden=true},3300)}
 function go(k,same=false){
   const next=clicked(k);if(!next)return;
   const copy=cl(next.env),stored=same?null:cache.get(k);
   const base=Sense.run(next.raw,copy,pack),proposal=stored?.env||copy;
   const report=stored?Sense.run(next.raw,proposal,pack):base;
   item=next;env=proposal;baseline=base;result=report;
   mode=['risk','nominal','bias','filter'].includes(item.id)?'review':'diagnose';
   experiment=stored?.experiment||{};draftTrace=0;sim=!!stored?.sim;fieldMode=!!stored?.fieldMode;compareNote='';
   if(same)cache.delete(k);
   render();window.scrollTo(0,0);
 }
 function remember(){cache.set(item.id,cl({env,experiment,sim,fieldMode}))}
 function update(next,note='已按新条件复算',keep=false){
   const r=Sense.run(item.raw,next,pack);result=r;env=next;compareNote=note;
   if(!keep){experiment={};fieldMode=false;sim=false;draftTrace=0}
   remember();if($('panel').open)$('panel').close();render();if(note)toast(note);
 }
 function showDialog(title,html){
  clear();$('dtitle').textContent=title;$('dbody').innerHTML=html;
  if(!$('panel').open)$('panel').showModal();$('panel').scrollTop=0;
 }
 function menu(){
   const a=[...(imported?[imported]:[]),...pack.examples];
   $('scenes').innerHTML=a.map((e,i)=>(e.id==='risk'?'<div class="divider">扩展复核</div>':'')+'<button data-act="go" data-key="'+e.id+'" class="'+(e.id===item.id?'chosen':'')+'" aria-pressed="'+(e.id===item.id)+'"><span>'+(e.id==='input'?'◎':('0'+(pack.examples.indexOf(e)+1)).slice(-2))+'</span>'+short(e.name,34)+'</button>').join('');
   $('picker').innerHTML=a.map(e=>option(e.id,e.name,item.id)).join('');
   $('tabs').innerHTML=Object.entries(tabs).map(([k,n])=>btn('tab',n,(mode===k?'chosen':''),k)).join('');
 }
 function render(){
   clear();menu();
   const a=result.analysis,c=a.circuit,k=item.drc;
   const ids=c.format==='SPICE'?'SPICE':item.raw?.format==='EAGLE-projection'?'EAGLE 连接摘录':item.id==='input'?'本地输入':'';
   $('title').innerHTML='<div class="between"><div><div class="eyebrow">'+h(item.caption)+'</div><h1>'+short(item.name,82)+'</h1><div class="row"><span class="help">'+c.totals.components+' 个元件 · '+c.nodes.length+' 个网络'+(ids?' · '+h(ids):'')+'</span>'+(k?tag(k.passed?'ok':'ask','原生原理图检查 '+k.issues.length+' 条'):'')+(tsv(env)!==tsv(item.env)?tag('ask','已调整条件'):'')+'</div></div>'+actions(btn('reset','重置'),btn('config',result.mux?'组合条件':'设置工况','primary'))+'</div>';
   const content=mode==='models'?models():mode==='coverage'?coverage():mode==='review'?review():desk();
   $('main').innerHTML=content;
   if(mode==='diagnose'&&$('measureResult'))feedback();
   ready=true;
 }

 function desk(){
   const {analysis:a,power:p,trace:t,mux:m}=result,local=item.id==='local';
   if(m)return muxView(m);
   let out='';
   if(t.candidates.length)out+=traceView(t);
   if(p.pads.length||local)out+=domainView(p);
   if(p.passive.branches.length||['standby','feather'].includes(item.id)||item.id==='input'&&Object.keys(p.rails).length>1)out+=currentView(p.passive);
   if(!out)out=hero('输入条件','先选一条实际供电的网络',text('工具不从 3V3 等网名推定实际电压。指定测量边界和电压后，才能追踪电阻直流通路。')+actions(btn('config','设置工况'),btn('tab','查看工作余量','alt','review')));
   if(item.id==='input')out+=card('本次自动检查',metrics([['收发路径',t.candidates.length+' 条'],['跨域引脚',p.pads.length+' 个'],['已算电阻分区',p.passive.branches.length+' 项'],['无工作点模型',a.circuit.unknown.length+' 个']])+text('没有命中时请检查网表类型、I/O 电源、引脚名和参考地。此处不推断整板是否合格。')+actions(btn('tab','电压与容差','','review'),btn('tab','看未覆盖项','','coverage')));
   return out;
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
    (fieldMode?box('<b>已载入公开报告，非本机实测</b><br>报告称 '+h(w.rail)+' 约 2.3 V，整体关机策略修改前后电流约 1160 和 1 µA。报告未提供可核实的复测电压，保留为空。'+text(ext(item.field,'排障说明')+' · '+ext(item.pr,'合并记录')),'ask'):'')+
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
   $('measureResult').innerHTML=box('<b>下一步</b><p>'+h(r.text)+'</p>'+(isnum(r.delta)?'<p>记录的电流下降量为 '+UA(r.delta)+'。'+(!q.oneChange?'多项操作混在一起时，不能单独归因。':'')+'</p>':''),r.state==='supports'?'ok':'ask');
 }
 function capture(){
  if(!$('measureResult'))return;
  const v=traceNow(),x={oneChange:$('one').checked};
  for(const n of ['u0','u1','i0','i1','dv','di'])x[n]=number(n);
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
     fields(field('beforeUA','调整前 (µA)',p.measured),field('afterUA','调整后 (µA)',p.test),field('toleranceUA','变化容差 (µA)',p.error),field('budgetUA','目标 (µA)',p.budget))+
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
 function models(){
   return card('同一任务，逐家记录',text('已定义 10 家调用方式。这里只做离线答案核对，随包没有真实厂商通过记录。网页不接收 API 密钥。')+
   '<div class="row stack">'+pack.providers.map(p=>tag('',p.name)).join('')+'</div>'+
    actions(btn('task','下载公开测试题','primary'),btn('copytask','复制题目'))+
    more('查看标准任务 · '+h(ModelEval.version),'<pre>'+h(ModelEval.task)+'</pre>')+
    text('任务只含公开演示数据。粘贴模型原始回复后可检查数值、单位、判断和位号。正式验证另需保留实际调用记录。')+
    '<textarea id="code" placeholder="在此粘贴模型返回的 JSON" aria-label="待核对的模型输出"></textarea>'+actions(btn('score','核对回复','primary'))+'<div id="score"></div>')+
    card('命令行验证',text('在源码目录运行以下命令。实时调用需要你提供相应模型服务的账号配置，并可能计费。')+'<pre>node models.cjs --list\nnode models.cjs --prompt out/task.txt\nnode models.cjs --score out/reply.json</pre>');
 }

 let settingsNets=[],verifiedAtLoad=false;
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
 function guide(){
   showDialog('怎样用自己的板子验证',stack([
    ['从单板开始','在嘉立创 EDA 专业版导出 JLCEDA 格式的原理图网表 .enet，再点“导入网表”。可直接拖入文件。不会修改原工程。'],
    ['只补充真实工况','先看自动识别到的引脚和路径。填入独立电源的常态与休眠电压、测量电源、GPIO 偏置。电源高阻时不能当成 0 V。'],
    ['用读数筛掉错误猜测','保持供电和测量时段一致，单独改变允许的一个条件并复测。先看电压，再比较电流差额。所有数字都可以留空。'],
    ['导出本次证据','导出记录包含位号、网络、设置和读数。分享前检查敏感信息。各案例的修改只留在当前页面，刷新会丢失。']
   ])+
   '<h3>直接读取 .eprj3</h3>'+text('在源码包中执行，需已连接嘉立创 EDA 专业版 CLI。本程序仅在副本中打开工程。网页不能单独读取 .eprj3 入口文件。')+
   '<pre>node senseq.cjs examples/domain-host/SenseQ/SenseQ.eprj3 out/board.html --config examples/domain.json</pre>'+
   text('支持 .cir、.sp、.ckt 等线性网表子集。选择“工作余量”可检查电压、公差、功率和可用的小信号响应。')+actions(btn('open','选择本地网表','primary'),btn('viewConfig','查看条件示例')));
 }
 function download(filename,content,type='application/json'){
   const url=URL.createObjectURL(new Blob([content],{type:type+';charset=utf-8'})),a=document.createElement('a');a.href=url;a.download=filename;
   document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);
 }
 async function openFile(file){
   if(!file)return;
   if(/\.eprj[23]$/i.test(file.name)){guide();return}
   if(file.size>16777216)throw Error('请选择不超过 16 MiB 的文件');
   const raw=CircuitIO.parse(await file.text(),file.name);
   if(raw?.version==='SenseQ 2.0'&&raw.settings)throw Error('这是导出的分析记录，请导入原始网表。');
   const incoming={id:'input',name:file.name,raw,env:{},drc:null,caption:'本地文件 · 未指定外部工况'};
   Sense.run(raw,{},pack);
   imported=incoming;go('input',true);toast('已载入网表。请核对自动发现的信号与电源。');
 }
 function currentAction(act,x){
   const p=result.power.passive,next=cl(env);
   if(act==='cleanUA'){edits(next);sim=false}
   else if(act==='branch'){
    next.branchTest=x;delete next.repeatUA;
   }else if(act==='simulate'){
    sim=true;next.branchTest=p.branches[0].key;
    next.measuredUA=320;next.repeatUA=319;next.errorUA=2;
   }else{
    next.measuredUA=number('beforeUA');next.repeatUA=number('afterUA');next.errorUA=number('toleranceUA');next.budgetUA=number('budgetUA');next.branchTest=$('branchKey').value;
    if(act==='appendUA'){
      if(next.measuredUA==null||next.repeatUA==null)throw Error('先输入两次读数。');
      const now=Sense.run(item.raw,next,pack).power.passive;
      (next.experiments??=[]).push({branch:next.branchTest,before:next.measuredUA,after:next.repeatUA,error:now.error,source:sim?'simulation':'entered'});
      next.branchTest=now.next||next.branchTest;delete next.repeatUA;
    }
   }
   update(next,act==='simulate'?'已填入教学样本，未使用实物读数':'已更新复测',true);
   $('branchKey')?.scrollIntoView({block:'center'});
 }

 async function action(act,x){
   clear();
   const d=()=>{$('panel').close()},form=$('panel').open;
   if(act==='close'){d();return}
   if(act==='open'){if(form)d();$('load').click();return}
   if(act==='guide'){guide();return}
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
   if(act==='go'){go(x);return}
   if(act==='reset'){go(item.id,true);return}
   if(act==='tab'){capture();mode=x;render();window.scrollTo(0,0);return}
   if(act==='jumpMeasure'){$('record').scrollIntoView({block:'center'});$('u0').focus({preventScroll:true});return}
   if(act==='evidence'){$('chain').open=true;$('chain').scrollIntoView({block:'center'});return}
   if(act==='field'||act==='clearfield'){
    if(act==='field'){draftTrace=0;experiment[traceNow().key]={u0:2.3,i0:1160,i1:1,oneChange:false};fieldMode=true}
    else{delete experiment[traceNow().key];fieldMode=false}
    remember();render();$('record').scrollIntoView({block:'center'});return;
   }
   if(act==='assess'){capture();$('measureResult').scrollIntoView({block:'nearest'});return}
   if(['branch','simulate','appendUA','cleanUA','checkUA'].includes(act)){currentAction(act,x);return}
   if(act==='export'){
    capture();
    const readings=Object.fromEntries(Object.entries(experiment).map(([k,v])=>[k,{...v,assessment:Pathfinder.assess(result.trace.candidates.find(t=>t.key===k),v)}]));
    const data={...Sense.summary(result),case:item.name,origin:item.caption,settings:env,drc:item.drc,records:readings,recordType:sim?'simulation':fieldMode?'reported or edited':'entered or blank',publicSource:item.field,caseNote:item.raw?.note,imported:!!(item.id==='input')};
    download('SenseQ-'+item.id+'-record.json',tsv(data));return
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
 document.addEventListener('click',e=>{const b=e.target.closest('button[data-act]');if(b)action(b.dataset.act,b.dataset.key||'').catch(showError)});
 document.addEventListener('change',e=>{
   const t=e.target;
   try{
    if(t.id==='picker')go(t.value);
    if(t.id==='load'){openFile(t.files[0]).catch(showError);t.value=''}
    if(t.id==='powerMode'){
     const sleep=t.value==='unknown'?{}:{VHOST:3.3,VSENS:t.value==='float'?null:t.value==='track'?3.3:0};
     update({...edits(cl(env)),sleep});
    }
    if(t.id==='whichTrace'){capture();draftTrace=+t.value;fieldMode=false;render()}
    if(t.id==='branchKey')currentAction('branch',t.value);
   }catch(e){showError(e)}
 });
 document.addEventListener('dragover',e=>e.preventDefault());
 document.addEventListener('drop',e=>{e.preventDefault();if(e.dataTransfer?.files?.[0])openFile(e.dataTransfer.files[0]).catch(showError)});
 try{go(imported?'input':'core')}catch(e){showError(e)}
})();
