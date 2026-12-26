'use strict';
(()=>{
 const $=id=>document.getElementById(id),pack=JSON.parse($('pack').textContent);
 const A=Assembly,T=AssemblyReport,clone=x=>structuredClone(x);
 const h=x=>String(x??'').replace(/[<>&"']/g,c=>({'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;',"'":'&#39;'}[c]));
 const btn=(act,label,key='',css='')=>'<button type="button" data-act="'+act+'" data-key="'+h(key)+'" class="'+css+'">'+h(label)+'</button>';
 const option=(key,label,selected)=>'<option value="'+h(key)+'"'+(selected?' selected':'')+'>'+h(label)+'</option>';
 const unit=(id,name,x='',u='',required=true)=>'<label class="field"><span>'+h(name)+'</span><span class="numeric"><input id="'+id+'" type="number" inputmode="decimal" step="any" value="'+h(x)+'"'+(required?' required':'')+' autocomplete="off"><small>'+h(u)+'</small></span></label>';
 const num=id=>{const n=$(id).valueAsNumber;if(!Number.isFinite(n))throw Error('请填写完整的数值。');return n};
 const check=(name,key,label,on=false)=>'<label class="tick"><input type="checkbox" name="'+name+'" value="'+h(key)+'"'+(on?' checked':'')+'>'+h(label)+'</label>';
 const ticks=name=>Array.from(document.querySelectorAll('#form input[name="'+name+'"]:checked'),x=>x.value);
 const set=(id,s)=>{$(id).innerHTML=s};
 const origin={plan:'仅推演',scenario:'演练 · 假设读数',entered:'手录 · 待独立核对'};
 const delta=createAssemblyComparisonUI({h,$,set,btn,option,unit,num,check,ticks,openDialog,warn,origin,calculate,notice});
 const first=FirstBoardUI({$,h,download,notice});
 const hints={start:2171,jumper:3296,collision:3194.6};
 let circuitMode=false;
 let source,b,c,r,point,side=1,zoom=false,caseId='',custom=pack.custom,showAll=false,undo=[],timer=0,ticket=0,dialogFn=null;
 $('version').textContent='SenseQ '+pack.version+'　/　单板低功耗排障';
 function notice(msg){
  $('toast').textContent=msg;$('toast').hidden=false;
  clearTimeout(timer);timer=setTimeout(()=>{$('toast').hidden=true},4000);
 }
 function warn(error,where='warning'){
  const el=$(where);el.hidden=!error;el.textContent=error?.message||error||'';
 }
 function openDialog(title,markup,fn,apply='应用'){
  $('dtitle').textContent=title;set('dcontent',markup);dialogFn=fn;warn('','derr');
  $('apply').textContent=apply;$('apply').parentElement.hidden=!fn;
  if(!$('dialog').open)$('dialog').showModal();
 }
 function download(file,body,type){
  const url=URL.createObjectURL(new Blob([body],{type:type+';charset=utf-8'})),a=document.createElement('a');
  a.href=url;a.download=file;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),15000);
 }
 function menu(){
  set('case',(custom?option('local','本机 · '+custom.name,caseId==='local'):'')+pack.cases.map(q=>
   option(q.id,pack.boards[q.board].id+'　'+q.label,caseId===q.id)).join(''));
 }
 function pointsAvailable(){
  return r.points.filter(p=>{
   const q=c.conditions[p.condition];
   return !q.skip?.includes(p.point)&&!q.readings?.some(t=>t.point===p.point);
  });
 }
 function selectedPoint(k){return pointsAvailable().find(t=>t.key===k)}
 function pick(k){
  point=selectedPoint(k)||null;
  zoom=false;
  const pair=ProbeMap.locate(b.map,point);
  side=pair?[pair.red,pair.black].find(t=>t.layer!==12)?.layer||1:1;
 }
 function calculate(next,remember=true){
  const computed=A.run(b,next);
  if(remember){undo.push(c);if(undo.length>24)undo.shift()}else undo=[];
  c=next;r=computed;showAll=false;
  pick(T.action(r).point?.key);
  render();
 }
 function select(id){
  const example=pack.cases.find(q=>q.id===id),next=example?pack.boards[example.board]:custom;
  if(!next)throw Error('没有可用的工程。');
  const board=A.board(next.raw,pack.refs,pack.store,next.pcb);
  const config=clone(example?.config||next.config||null);
  if(config)A.run(board,config);
  source=next;b=board;caseId=id;circuitMode=!b.map.ok;c=null;r=null;point=null;undo=[];side=1;zoom=false;
  menu();warn('');
  const ready=ColdCheck.plan(b.c);
  $('firstCheck').hidden=!ready.ok;
  if(config)calculate(config,false);
  else{
   render();
   if(next.first&&ready.ok)first.show(b,source);
   else if(next.first)warn(ready.reason);
   else if(b.ix.feeds.length&&b.recommended.ref)settings('plan');
  }
 }
 function render(){
  warn('');
  $('results').hidden=!r;$('blank').hidden=!!r;
  const sch=source.sch,signal=sch&&!sch.passed?'原理图检查未通过。'+sch.issues.map(t=>t.rule+' 涉及 '+t.count+' 项').join('，')+'。请核对器件与封装。':'';
  const warnings=[signal,source.pcb&&!b.map.ok?b.map.reason:''];
  if(r&&IsolationNetwork.boundaryNote(r.boundary))warnings.push(IsolationNetwork.boundaryNote(r.boundary));
  if(r?.comparisons.some(t=>t.capture?.otherChanges.length))warnings.push('有未核实的数字通道切换。若同时改变了其他负载，请暂停定位并指定应全程不变的引脚。');
  if(r?.devices.length&&c.passiveConfirmed!==true)warnings.push('中间节点连接 '+r.devices.join('、')+'。仅推演其高阻稳态。输出在驱动或信号在变化时，请用波形排查。');
  if(r?.supply.length)warnings.push('电源还接有 '+r.supply.join('、')+'。其他负载总量未知时可用往返对照，须能限制它的变化。');
  warn(warnings.filter(Boolean).join(' '));
  set('boundary','<b>'+h(source.name)+'</b><small>'+(r?h(c.from)+' → '+h(c.ref)+'　'+c.sourceV+' V　·　'+c.meterMOhm+' MΩ　·　± '+c.meterErrorMV+' mV':'请确认电源网络与仪表条件')+'</small>');
  $('originNote').hidden=!source.note;$('originNote').textContent=source.note||'';
  $('series').hidden=!r?.boundary.series;
  if(r?.boundary.series){
   const {series:q,chosen,from,ref}=r.boundary;
   set('series','<div><small>按图固定电阻支路 · 仅在稳态高阻假设下</small><b>'+h([from,...chosen.map(t=>t.id),ref].join(' → '))+'</b></div><div><small>总阻值</small><b>'+h(T.ohm(q.ohm))+'</b></div><div><small>标称电流</small><b>'+T.fmt(q.ua)+' µA</b></div><div><small>恒压 30 天</small><b>'+T.fmt(q.mah30,2)+' mAh</b></div>');
  }
  if(!r){
   set('blank','<section class="card"><h1>设置测量边界</h1><p>'+h(b.ix.feeds.length?'请明确供电网络、参考端、电压及跳帽状态。选择已核实的稳态，已知输入后再开始记录。':'未找到可复算的正阻值路径。检查原工程中的阻值、脚号和装配状态。')+'</p>'+btn('configure','设置测量条件')+'</section>');
   return;
  }
  const shown=T.pool(r),main=shown[0],a=T.action(r);
  const history=r.history.length?'相容解释　'+r.pool.length+' 种':r.count+' 种装配假设';
  const more=r.inverse.estimates.length?'含 '+r.inverse.estimates.length+' 个反推阻值区间':r.compatible?'按图装配仍相容':'按图装配已排除';
  set('summary','<div><span class="tag '+c.origin+'">'+origin[c.origin]+'</span><h1 id="verdict">'+h(T.verdict(r))+'</h1><p>'+
    (r.status==='suspect'&&!T.unchecked(r).length?h(T.change(main))+'　·　仅为优先复核对象':r.history.length?h(r.history.map(t=>(t.key.startsWith('delta/')?'Δ ':'')+T.fmt(t.value,6)+' '+T.unitFor(t)).join('　·　')):'尚未录入读数，所有范围均为计算值')+
    '</p></div><div class="score"><b>'+history+'</b><small>'+more+'</small></div>');
  delta.summary(r,c);
  const wanted=T.restoreList(r);
  set('wanted',wanted.length?'<strong>按图应装</strong>'+wanted.map(t=>'<span title="'+h(t.mpn||t.pack)+'">'+h(t.label)+'</span>').join('')+'<small>以实物核对为准</small>':'');
  $('wanted').hidden=!wanted.length;
  renderMap();renderAction(a);renderHistory();renderPool();renderEvidence();
 }
 function renderMap(){
  const map=b.map,pair=ProbeMap.locate(map,point);
  set('maphead','<div><h2>表笔定位</h2><small>'+(circuitMode?'按网表定位':map.matched+' 个引脚与 PCB 对齐')+'</small></div>'+
   (map.ok?'<div class="actions mini">'+btn('circuit','电路','',circuitMode?'on':'')+btn('front','顶面','',!circuitMode&&side===1?'on':'')+btn('back','底面','',!circuitMode&&side===2?'on':'')+(pair&&!circuitMode?btn('zoom',zoom?'全图':'聚焦'):'')+'</div>':''));
  const focus=T.unchecked(r).length?[]:r.choice.delta?.device&&!point?[r.choice.delta.device]:r.sameParts;
  set('map',circuitMode?AssemblyMap.circuit(b,r,point):AssemblyMap.draw(map,point,side,zoom,focus));
  let tip=map.ok?(side===1?'顶面视角':'底面视角 · 左右镜像')+' · 点焊盘查脚号 · 仅为位置示意':'未载入实际 PCB 坐标';
  if(pair&&[pair.red,pair.black].some(t=>t.layer!==12&&t.layer!==side))tip='有焊盘在另一面，请切换视角核对';
  if(circuitMode)tip=map.ok?'电气连接示意 · 选择顶面或底面查实际焊盘':'网表连接示意 · 未载入 PCB 坐标';
  $('pinread').textContent=tip;
  const probe=(x,name,net,title,cls)=>'<div class="probe '+cls+'"><i>'+(cls==='red'?'+':'−')+'</i><div><small>'+title+' · '+h(x?.net||net)+'</small><b>'+h(name)+'</b>'+
   (x?'<span> X '+x.x+'　Y '+x.y+' mil</span>':'')+'</div></div>';
  set('probes',point?probe(pair?.red,point.red,point.from,'红笔','red')+probe(pair?.black,point.black,point.to,'黑笔','black'):
   r.choice.delta?'<p><b>'+h(T.deltaTitle(r.choice.delta))+'</b>　仅标出待核实的状态。三次电流均在同一供电边界测量，不要跨接电流档。</p>':
   '<p>选择可测点后显示红黑表笔脚号。电气连接示意不包含走线与外形。</p>');
 }
 function plot(p){
  const rows=T.pool(r),groups=new Map(),idx=p.index;
  function add(t,base=false){
   const box=t.display[idx];if(!box)return;
   const label=T.range(box,'mV',1),g=groups.get(label)||{box,label,rows:[],nominal:false};
   if(!base)g.rows.push(t);
   if(t.kind==='normal')g.nominal=true;
   groups.set(label,g);
  }
  add(r.normal,true);for(const row of rows)add(row);
  const bands=[...groups.values()].sort((a,b)=>Number(b.nominal)-Number(a.nominal)||b.rows.length-a.rows.length||a.box.lo-b.box.lo);
  if(!bands.length)return '';
  const values=bands.flatMap(g=>[g.box.lo,g.box.hi]),lo=Math.min(0,...values),hi=Math.max(c.sourceV*1000,...values);
  const x=v=>Math.max(0,Math.min(100,100*(v-lo)/(hi-lo)));
  return '<div class="plot"><div class="row"><h3>预计表显</h3><small>含表内阻与误差</small></div>'+
   bands.slice(0,4).map(g=>{
    const name=g.nominal?'按图装配'+(g.rows.length>1?' 等 '+g.rows.length+' 项':!r.compatible?' · 对照':''):
     T.short(g.rows[0])+(g.rows.length>1?' 等 '+g.rows.length+' 项':'');
    const width=Math.max(.8,x(g.box.hi)-x(g.box.lo));
    return '<div class="band '+(g.nominal?'normal':'')+'"><div class="row"><span>'+h(name)+'</span><b>'+g.label+'</b></div><div class="track"><i style="left:'+Math.min(x(g.box.lo),100-width)+'%;width:'+width+'%"></i></div></div>';
   }).join('')+(bands.length>4?'<small>另有 '+(bands.length-4)+' 组，见下方候选清单。</small>':'')+
   (r.floating.includes(p.key)?'<p>开路可能使此点悬空，无法用它排除相关候选。</p>':'')+'</div>';
 }

 function renderAction(a=T.action(r)){
  const manual=point&&point.key!==a.point?.key;
  const ps=pointsAvailable(),k=point?.key;
  const other=manual?point.conditionLabel+'。请按图示红黑方向读取有符号电压。':a.text;
  const chooser=ps.length?'<label class="field choose"><span>测量工况与测点</span><select id="point">'+option('','选择其他测点',!k)+
    ps.map(p=>option(p.key,p.conditionLabel+'　/　'+p.label+'　'+p.red+' − '+p.black,p.key===k)).join('')+'</select></label>':'';
  const value=point&&c.origin!=='plan'?'<form id="reading" class="reading">'+unit('mv','电压表读数','','mV')+'<button class="primary" id="add" type="submit">记录并复算</button></form>':'';
  const example=c.origin==='scenario'&&caseId in hints&&!manual&&((caseId==='start'&&point?.point==='node:TAP_A')||
   (caseId==='jumper'&&point?.point==='node:RET_A')||(caseId==='collision'&&point?.condition===1&&point?.point==='node:TAP_A'))?'<div class="try">演练可试 '+btn('fill',hints[caseId]+' mV',hints[caseId],'link')+
    (caseId==='start'?' 或 '+btn('fill','1129 mV',1129,'link'):caseId==='collision'?' 或 '+btn('fill','3297.5 mV',3297.5,'link'):' 或 '+btn('fill','0 mV',0,'link'))+'，也能自行输入。</div>':'';
  const disabled=c.origin==='plan';
  const alt=r.choice.change;
  const forecast=alt&&alt.bands.length<=5?'<div class="plot"><h3>新工况下的预计'+(alt.kind==='voltage'?'表显':'电阻电流')+'</h3>'+
   alt.bands.map(t=>'<div class="row band"><span>'+h(t.label)+'</span><b>'+T.range(t.range,alt.kind==='voltage'?'mV':'µA')+'</b></div>').join('')+'</div>':'';
  const extra=!point&&a.kind==='change'?forecast+btn('change','追加工况并保留已有读数','','primary'):
   !point&&a.kind==='current'&&!disabled?btn('current','补录总电流',a.condition,'primary'):'';
  const heading=manual?'手动选择的测点':a.title;
  set('action','<div class="row"><h2>'+h(heading)+'</h2>'+(manual&&a.point?btn('recommended','返回推荐测点','','link'):'')+'</div>'+
   '<p class="lead">'+h(other)+'</p>'+delta.action(r,c,a,manual)+extra+chooser+
   (point?plot(point):'')+value+example+
   (disabled?'<p>推演不接收读数。可在测量条件里切到演练，或开始手录。</p>':'')+
   '<div class="actions secondary">'+(point?btn('skip','这个点测不到',point.key):'')+
   (!disabled&&a.kind!=='current'&&(a.kind!=='delta'||manual||!r.choice.current)?btn('current','录入总电流',point?.condition??0):'')+
   (!disabled&&r.comparisonOptions.length&&(a.kind!=='delta'||manual)?btn('compare','往返电流对照'):'')+
   (undo.length?btn('undo','撤销上一步'):'')+'</div><div id="error" role="alert" hidden></div>');
 }
 function renderHistory(){
  const groups=r.conditions.map((m,i)=>{
   const t=c.conditions[i];
   const rows=r.history.filter(x=>x.key.startsWith(i+'/')).map(x=>{
    const key=x.key.slice(x.key.indexOf('/')+1),isA=key==='total',p=r.points.find(p=>p.condition===i&&p.point===key);
    return '<div class="obs row"><div><b>'+h(isA?'总电流':p.red+' − '+p.black)+'</b><span>'+x.value+(isA?' µA':' mV')+'</span>'+
     (isA?'<small>± '+t.currentErrorUA+' µA，其他 '+T.range(t.otherUA,'µA',4)+'</small>':'')+
     '<div class="expected '+(x.consistent?'ok':'mismatch')+'">按图表显 '+T.range(x.predicted,x.unit)+'　'+(x.consistent?'在范围内':'超出范围')+'</div></div><div class="actions"><span class="step">'+x.before+' → '+x.after+'</span>'+
      btn('remove','移除',x.key,'link')+'</div></div>';
   }).join('');
   const skipped=(t.skip||[]).map(k=>btn('unskip','恢复 '+k,i+'/'+k,'link')).join('');
   return '<div class="group"><div class="row"><b>'+h(m.label)+'</b><small>按图电阻电流 '+T.range(r.normal.loads[i],'µA')+'</small></div>'+
    (rows||'<small>暂无读数</small>')+(skipped?'<div class="actions">'+skipped+'</div>':'')+'</div>';
  }).join('');
  const conflict=r.catalogConflict.length&&!r.pool.length?'<p class="error">以下读数已经足以排除离散清单内的全部假设　'+h(r.catalogConflict.map(x=>x.caption+' '+T.fmt(x.value,6)+' '+T.unitFor(x)).join('，'))+'</p>':'';
  set('history','<div class="row"><div><h2>读数与筛查经过</h2><small>按工况依次复算离散候选，箭头显示筛查前后的数量</small></div><div class="actions">'+
   btn('export','保存记录')+btn('report','导出报告')+btn('reset','重新开始')+'</div></div>'+groups+delta.history(r)+conflict);
 }
 function renderPool(){
  const rows=T.pool(r),some=showAll?rows:rows.slice(0,6),n=r.inverse.estimates.length;
  const index=point?.condition??0;
  const table='<div class="scroll"><table><thead><tr><th>相容解释</th><th>复核位置与变化</th><th>电阻电流</th><th>'+
   h(point?point.label+' 表显':'当前工况')+'</th></tr></thead><tbody>'+some.map(t=>'<tr><td><b>'+h(t.label)+'</b></td><td>'+h(T.change(t))+'</td><td>'+
   h(T.range(t.loads[index],'µA'))+'</td><td>'+h(point?T.range(t.display[point.index]):r.conditions[index].label)+'</td></tr>').join('')+'</tbody></table></div>';
  const which=n?'同一位号的单只错料合并到反推区间。范围是外边界，区间内未必每个值都可行。':'保留全部相容解释，不按概率排序。';
  const discrete=n&&r.remaining.length?'<details><summary>查看离散清单里相容的 '+r.remaining.length+' 项</summary><p>'+h(r.remaining.map(x=>x.label).join('、'))+'</p></details>':'';
  set('pool','<div class="row"><h2>候选清单 · '+rows.length+'</h2>'+(rows.length>6?btn('all',showAll?'收起':'展开全部 '+rows.length+' 项'):'')+'</div><p>'+which+'</p>'+
    (rows.length?table:'<p>没有相容解释。请先核对工况及读数。</p>')+discrete);
 }
 function renderEvidence(){
  const sch=source.sch;
  const info=sch?'嘉立创 EDA '+sch.version+' · 原理图'+(sch.passed?'检查通过':'检查未通过')+' · '+sch.pages+' 页'+(sch.issues.length?' · '+sch.issues.map(t=>t.rule+' × '+t.count).join('，'):''):'网表或文件夹直读，未运行原生检查';
  set('evidence','<div class="row"><h2>工程与计算边界</h2>'+btn('configure','修改工况')+'</div>'+
   '<p>'+h(info)+'<br>'+h(b.map.ok?b.map.name+' · PCB 检查通过 · 飞线 0 · '+b.map.matched+' 个连接引脚与 PCB 一致':b.map.reason)+'</p>'+
   (r.boundary.chosen?'<p>固定电阻回路之一　'+h(T.route(r.boundary))+'</p>':'')+
   '<p>'+h(c.from+' → '+c.ref)+'　'+c.sourceV+' V ± '+c.sourceErrorMV+' mV　·　电阻公差下限 '+c.resTolerancePct+'%　·　电压表 '+c.meterMOhm+' MΩ ± '+c.meterTolerancePct+'%　·　总误差 ± '+c.meterErrorMV+' mV</p>'+
   '<details><summary>已纳入 '+r.scope.length+' 只电阻 · 检查范围与限制</summary><p>'+h(r.resistors.filter(t=>r.scope.includes(t.id)).map(t=>t.id+' '+T.ohm(t.ohm)+' '+(t.pack||'无封装名')).join('，'))+'</p>'+
   '<p>'+h(r.tests.map(k=>A.modes[k]).join('、'))+' · 清单外阻值反推'+(c.infer===false?'已关':'已开')+'</p><ul>'+r.notes.map(t=>'<li>'+h(t)+'</li>').join('')+'</ul><small>本轮求解 '+r.stats.solves+' 个公差角点　·　工况标识 '+h(r.binding)+'</small></details>');
 }

 function settings(mode){
  const ix=b.ix,prev=c||{},names=list=>list.flatMap(k=>ix.names.get(k)||[]);
  const from=prev.from||b.recommended.from||names(ix.feeds)[0],ref=prev.ref||b.recommended.ref||ix.ref||names(ix.g)[0];
  const input=(id,label,items,x)=>'<label class="field"><span>'+label+'</span><select id="'+id+'">'+items.map(v=>option(v,v,v===x)).join('')+'</select></label>';
  const all=[...new Set([...names(ix.g),...names(ix.nodes),...ix.names.values()].flat())];
  const body='<p>修改测量边界后清空旧读数。单独测量一次总电流，测电压时每次只接一只电压表。</p>'+
   '<label class="field"><span>读数来源</span><select id="origin">'+Object.entries(origin).map(([k,v])=>option(k,v,k===(mode||prev.origin||'plan'))).join('')+'</select></label>'+
   '<div class="grid">'+input('from','正端网络',names(ix.feeds.concat(ix.g)),from)+input('ref','参考端网络',all,ref)+
    unit('sourceV','端间电压',prev.sourceV??'','V')+unit('sourceErrorMV','端间电压绝对误差',prev.sourceErrorMV??5,'mV')+
    unit('meterMOhm','电压表输入阻抗',prev.meterMOhm??10,'MΩ')+unit('meterTolerancePct','输入阻抗公差',prev.meterTolerancePct??1,'%')+
    unit('meterErrorMV','电压表总误差上限',prev.meterErrorMV??2,'mV')+unit('resTolerancePct','电阻公差下限',prev.resTolerancePct??1,'%')+'</div>'+
   '<div id="pathNote"></div><h3>工况</h3><p>仅选已确认接到参考端的网络，其余中间节点视为高阻。跳帽或开关由两脚连接推断，须核实用途。请勿据此短接未知引脚。</p>'+
   '<div id="states"></div>'+btn('more','＋ 添加工况')+
   '<details><summary>位号、故障类型与额外阻值</summary><div id="scope" class="checks"></div><hr><div class="checks">'+
    Object.entries(A.modes).map(([k,name])=>check('tests',k,name,!prev.tests||prev.tests.includes(k))).join('')+
    check('infer','yes','按图不符时反推清单外阻值',prev.infer!==false)+'</div>'+
   '<label class="field"><span>备选阻值，按 Ω 输入，用逗号隔开</span><input type="text" id="extra" placeholder="例如 4700, 6800" value="'+h((prev.extraOhm||[]).join(', '))+'"></label></details>'+
   '<div id="active"></div><div id="confirmed">'+check('confirm','yes','已核实工程版本、接表位置、工况和误差范围，将重新填写当前板的读数。')+'</div>';
  function kind(){
   const entered=$('origin').value==='entered';
   $('confirmed').hidden=!entered;
   if($('passive'))$('passive').hidden=!entered;
  }
  function add(m,low=[]){
   const i=$('states').children.length;
   if(i>=6)throw Error('最多 6 种工况。');
   const html=m.g.taps.map(t=>{
    const q=m.returns.find(v=>v.net===t.net);
    return check('low'+i,t.net,(q?q.id+' · ':'')+t.net,t.aliases.some(n=>low.includes(n)));
   }).join('')||'<small>无中间节点，只核对同边界电流。</small>';
   $('states').insertAdjacentHTML('beforeend','<div class="state"><div class="row"><b>工况 '+(i+1)+' · 已知低态</b>'+btn('less','移除末组','','link')+'</div><div class="checks">'+html+'</div></div>');
  }
  function scope(reuse){
   set('states','');set('scope','');set('active','');set('pathNote','');warn('','derr');
   try{
    const m=A.path(b,$('from').value,$('ref').value);
    const route=T.route(m.boundary),note=IsolationNetwork.boundaryNote(m.boundary);
    set('pathNote',(route?'<p>固定电阻回路之一　'+h(route)+'</p>':'')+(note?'<p class="caution">'+h(note)+'</p>':''));
    for(const q of reuse&&prev.conditions||[{low:[]}])add(m,q.low);
    set('scope',m.resistors.map(z=>check('scope',z.id,z.id+' · '+T.ohm(z.ohm),!reuse||!prev.scope||prev.scope.includes(z.id))).join(''));
    if(m.devices.length)set('active','<p class="caution">中间节点接有 '+h(m.devices.join('、'))+'。不能用于动态或被驱动的网络。</p><div id="passive">'+check('passive','yes','已确认所有工况下这些器件均不驱动相关节点，稳态泄漏可忽略。')+'</div>');
   }catch(e){warn(e,'derr')}
   kind();
  }
  openDialog('测量条件',body,()=>{
   const next={origin:$('origin').value,from:$('from').value,ref:$('ref').value,tests:ticks('tests'),scope:ticks('scope'),infer:!!ticks('infer').length,
    conditions:Array.from($('states').children,(_,i)=>({low:ticks('low'+i)}))};
   for(const key of ['sourceV','sourceErrorMV','meterMOhm','meterTolerancePct','meterErrorMV','resTolerancePct'])next[key]=num(key);
   const more=$('extra').value.trim();
   if(more){
    const raw=more.split(/[,，\s]+/);
    if(!raw.every(x=>/^(\d+(\.\d*)?|\.\d+)$/.test(x)))throw Error('额外阻值只支持 Ω 数值，多个阻值用逗号分隔。');
    next.extraOhm=raw.map(Number);
   }
   if(next.origin==='entered'){
    if(!ticks('confirm').length)throw Error('手录前须确认当前条件。');
    next.binding=A.run(b,{...next,origin:'plan'}).binding;next.confirmed=true;
    if(ticks('passive').length)next.passiveConfirmed=true;
   }
   calculate(next,false);notice('已按新条件计算，未沿用旧读数。');
  },'清空旧读数并应用');
  scope(true);
  $('from').onchange=()=>{
   const suggested=IsolationNetwork.boundary(ix,$('from').value,$('ref').value).suggested;
   if(suggested)$('ref').value=suggested;
   scope(false);
  };
  $('ref').onchange=()=>scope(false);
  $('origin').onchange=kind;
  $('states').parentElement.querySelector('[data-act="more"]').onclick=()=>{
   try{add(A.path(b,$('from').value,$('ref').value));warn('','derr')}catch(e){warn(e,'derr')}
  };
 }
 function addCurrent(index){
  const html='<p>移开电压表，填写同一边界的独立总电流。其余电流包括芯片、夹具和未纳入的支路，范围未知时应取消。只有已核实没有其他电流时才填两个 0。</p>'+
   '<label class="field"><span>工况</span><select id="currentState">'+r.conditions.map(q=>option(q.index,q.label,q.index===Number(index))).join('')+'</select></label><div id="currentFields" class="grid"></div>';
  function show(){
   const t=c.conditions[Number($('currentState').value)];
   set('currentFields',unit('ua','总电流',t.totalUA,'µA')+unit('ae','电流绝对误差',t.currentErrorUA,'µA')+
    unit('lo','其余电流下限',t.otherUA?.lo,'µA')+unit('hi','其余电流上限',t.otherUA?.hi,'µA'));
  }
  openDialog('记录总电流 · '+origin[c.origin],html,()=>{
   const x=clone(c),t=x.conditions[Number($('currentState').value)];
   Object.assign(t,{totalUA:num('ua'),currentErrorUA:num('ae'),otherUA:{lo:num('lo'),hi:num('hi')}});
   calculate(x);
  },'记录并复算');
  show();$('currentState').onchange=show;
 }
 function edit(act,key){
  const x=clone(c),i=key.indexOf('/'),k=key.slice(i+1),t=x.conditions[Number(key.slice(0,i))];
  if(key.startsWith('delta/')){x.comparisons.splice(Number(k),1);if(!x.comparisons.length)delete x.comparisons}
  else if(act==='skip')(t.skip??=[]).push(k);
  else if(act==='unskip')t.skip=t.skip.filter(n=>n!==k);
  else if(k==='total'){delete t.totalUA;delete t.currentErrorUA;delete t.otherUA}
  else t.readings=t.readings.filter(q=>q.point!==k);
  calculate(x);
 }
 function help(){
  openDialog('如何复核一块已装配的板',
   '<h3>先用 SQ01 试一笔</h3><p>选择第一组演练，检查 JP1 对应的 RET_A 已拉低，其余两路为高阻。工具按网表试算同封装对调、单只错值、开路和低态未接通。试填 2171 mV，再撤销改为 1129 mV，比较下一步建议。</p>'+
   '<h3>用自己的工程</h3><p>可导入嘉立创 JLCEDA 网表 .enet，或选包含 .eprj3 和 sch 子目录的工程文件夹。浏览器直读不运行原生检查和 PCB 定位。要取得新工程的真实焊盘，请在源码目录运行</p><code>node senseq.cjs --assembly 工程.eprj3 反查.html</code>'+
   '<h3>手录与复测</h3><p>核对电压、误差、表内阻、位号和所有计划工况，选择开始手录。手录会清空演练数据。只选已知接参考端的节点。不可把电流档跨接在两个电压测点上，也不要把工具列出的中间节点直接短路。</p>'+
   '<p>阻值反推只覆盖一只电阻发生变化的情况。电压和电流须分别测量。开路时悬空节点不会作为可靠证据。区间重叠、双重故障、主动驱动或瞬态可能导致无法定位。</p>'+
   '<h3>其他负载电流未知时</h3><p>选择 SQ02 总线演练，点“录入往返电流或 CSV”。依次核实 A、B、恢复到 A 三个状态。可填三次读数，或导入带 D0 至 D7 同步标记的 CSV。测试时只改一项，确认其他负载最大变化有独立依据。两次 A 接近不代表中间没有唤醒。没把握时请留空，保留多种解释。</p>'+
   '<h3>记录与隐私</h3><p>记录 JSON 保存测量条件、来源与读数，恢复时要求同一工程并重新求解。报告是可读的文本。项目和数据都留在本机，分享前请自行检查文件内容。</p>',null);
 }

 async function files(el){
  const inputs=[...el.files],task=++ticket;el.value='';
  if(!inputs.length)return;
  const current=()=>ticket===task;
  async function commit(customData){
   if(!current())return;
   A.board(customData.raw,pack.refs,pack.store);
   custom=customData;select('local');
  }
  if(el.id==='folder'){
   const f=await ProjectFiles.folder(inputs);
   if(!current())return;
   const use=async i=>{
    const data=await f.read(f.list[i]);
    if(current())await commit({name:f.name,raw:data.raw});
   };
   if(f.list.length===1)return use(0);
   openDialog('选择原理图','<label class="field">原理图<select id="sheet">'+f.list.map((x,i)=>option(i,x.name,i===0)).join('')+'</select></label>',()=>use(Number($('sheet').value)));
   return;
  }
  const f=inputs[0];if(!f.size||f.size>16*1024*1024)throw Error('仅接收 16 MiB 以内的非空网表或记录。');
  const text=await f.text();if(!current())return;
  let obj;try{obj=JSON.parse(text.replace(/^\uFEFF/,''))}catch{throw Error('未读到有效 JSON，请选嘉立创原理图网表 .enet 或本页保存的记录。')}
  if(el.id==='restore'){
   const q=T.restore(b,obj);
   calculate(q.config,false);
   notice('记录已用本机工程重新计算。');
  }else await commit({name:f.name,raw:obj});
 }
 function leave(fn){
  if(c?.origin==='entered'&&r?.history.length){
   openDialog('切换工程或清空手录读数','<p>当前手录读数会被替换。可先取消并保存记录。</p>',fn,'继续');
  }else fn();
 }
 $('form').onsubmit=async e=>{
  e.preventDefault();if(!dialogFn)return;
  const fn=dialogFn;$('apply').disabled=true;
  try{
   dialogFn=null;$('dialog').close();
   const q=fn();
   if(q&&q.then)await q;
  }catch(error){
   if(!dialogFn){dialogFn=fn;$('dialog').showModal();warn(error,'derr')}else warn(error,'derr');
  }finally{$('apply').disabled=false}
 };
 $('case').onchange=()=>{
  const id=$('case').value;$('case').value=caseId;
  leave(()=>{ticket++;select(id)});
 };
 for(const id of ['open','folder','restore'])$(id).onchange=()=>files($(id)).catch(e=>warn('没有切换，仍为上一份工程。'+e.message));
 $('action').onchange=e=>{
  if(e.target.id==='point'){
   pick(e.target.value);renderMap();renderAction();renderPool();
  }
 };
 $('action').onsubmit=e=>{
  e.preventDefault();
  if(!point||c.origin==='plan')return;
  try{
   const x=clone(c),s=x.conditions[point.condition];
   (s.readings??=[]).push({point:point.point,mv:num('mv')});
   calculate(x);notice('已按新的电压读数复算。');
  }catch(err){warn(err,'error')}
 };
 document.addEventListener('click',e=>{
  if(e.target.closest('#firstBoard'))return;
  const hit=e.target.closest('[data-pick]');
  if(hit){
   const candidate=r.points[Number(hit.dataset.pick)];
   if(!selectedPoint(candidate.key))return notice('该点已有读数或被跳过。可在读数记录中移除或恢复。');
   pick(candidate.key);renderMap();renderAction();renderPool();return;
  }
  const pad=e.target.closest('[data-pad]');
  if(pad){
   const t=b.map.pads[Number(pad.dataset.pad)];
   $('pinread').textContent=t.key+'　'+(t.net||'未连线')+'　X '+t.x+'  Y '+t.y+' mil　'+(t.layer===12?'多层':t.layer===1?'顶面':'底面');return;
  }
  const button=e.target.closest('[data-act]');if(!button)return;
  const {act,key}=button.dataset;
  try{
   if(act==='close'){$('dialog').close();return}
   if(act==='help')return help();
   if(act==='first')return first.show(b,source);
   if(['open','folder','restore'].includes(act))return leave(()=>$(act).click());
   if(act==='configure'||act==='entered')return settings(act==='entered'?'entered':undefined);
   if(act==='less'){$('states').lastElementChild?.remove();return}
   if(act==='more'||!r)return;
   if(act==='fill'){$('mv').value=key;$('mv').focus();return}
   if(act==='recommended'){pick(T.action(r).point?.key);renderMap();renderAction();renderPool();return}
   if(act==='all'){showAll=!showAll;renderPool();return}
   if(act==='circuit'){circuitMode=true;return renderMap()}
   if(act==='front'||act==='back'||act==='zoom'){
    circuitMode=false;
    if(act==='zoom')zoom=!zoom;else side=act==='back'?2:1;
    return renderMap();
   }
   if(act==='vary')return delta.vary(b,c,r);
   if(act==='compare')return delta.dialog(b,c,r,caseId==='twin'&&c.origin==='scenario'&&r.comparisonOptions.some(t=>t.site==='RET_SCL'&&t.a===1&&t.b===0)?pack.traceDemo:null);
   if(act==='current')return addCurrent(key);
   if(act==='change'){
    const append=ok=>{
     const next=A.appendCondition(b,c,ok);
     calculate(next);notice('已保留原工况，追加第 '+next.conditions.length+' 组。请在新工况下读数。');
    };
    if(c.origin==='entered')return openDialog('确认追加工况','<p>前面各组的读数将保留。请核实实际跳帽功能。新工况为'+h(r.choice.change.label)+'。不得将未知节点直接短接。</p>'+
     check('same','y','我已确认同一块板、供电和仪表，新工况已稳定，之前的测量条件没有改变。'),()=>{
      if(!ticks('same').length)throw Error('需确认新工况后才能追加。');append(true);
     },'确认并追加');
    return append(false);
   }
   if(act==='undo'&&undo.length){
    const next=undo.pop(),kept=undo.slice();
    calculate(next,false);undo=kept;renderAction();return;
   }
   if(['skip','remove','unskip'].includes(act))return edit(act,key);
   if(act==='reset')return leave(()=>{
    if(caseId!=='local'&&c.origin==='scenario')return select(caseId);
    const x=clone(c);delete x.comparisons;x.conditions=x.conditions.map(v=>({low:v.low}));calculate(x,false);
   });
   if(act==='export')return download('SenseQ-'+c.origin+'-'+r.binding+'.json',JSON.stringify(T.record(b,c,r),null,2),'application/json');
   if(act==='report')return download('SenseQ-'+c.origin+'-装配反查.txt','\uFEFF'+T.text(b,c,r,source.name,source.sch),'text/plain');
  }catch(error){warn(error,$('dialog').open?'derr':'warning')}
 });
 const transferred=JSON.parse($('transfer').textContent);
 if(transferred)custom=transferred;
 try{select(custom?'local':pack.cases[0]?.id)}
 catch(e){
  if(custom&&pack.cases.length){
   custom=null;
   try{select(pack.cases[0].id)}catch(_){warn('未能打开内置示例。'+e.message);return}
   warn('未载入指定工程。当前显示内置示例。'+e.message);
  }else warn('没有可用的起始工况。请核对工程和条件。'+e.message);
 }
})();
