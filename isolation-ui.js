'use strict';
function IsolationUI(api){
 const {$,h,tag,btn,text,card,actions,rows,more,field,fields,pick,number,showDialog,read,change}=api;
 const iso=Isolation,N=IsolationNetwork;
 const get=()=>read().result.preflight.isolation;
 const click=(act,title,key='',style='')=>btn('plIso'+act,title,style,key);
 const input=(id,label,on)=>'<label class="iq-tick"><input type="checkbox" id="'+id+'"'+(on?' checked':'')+'>'+h(label)+'</label>';
 const short=(x,d=3)=>String(+x.toFixed(d));
 const range=(q,d=2)=>{const k=10**d;return short(Math.floor(q.lo*k)/k,d)+' 至 '+short(Math.ceil(q.hi*k)/k,d)};
 const note=s=>'<div class="iq-note">'+h(s)+'</div>';
 const choose=(v,key)=>pick('iqPoint','电压表红笔 − 黑笔',v.map(p=>[p.key,p.label+' · '+p.red+' − '+p.black]),key);
 function apply(v){
  const next={...read().env};if(v)next.isolation=v;else delete next.isolation;
  change(next);
  $('iqPanel')?.scrollIntoView({block:'nearest'});
 }
 function boundary(){
  const {result,env}=read(),v=env.isolation||{},c=result.analysis.circuit;
  const ix=N.index(c),b=result.preflight.batteries;
  const first=b.length===1?b[0]:null;
  const all=[...ix.names.values()].flat(),top=ix.feeds.map(n=>ix.names.get(n)[0]);
  const list=arr=>[...new Set(arr)].map(n=>[n,n+' · '+(ix.pins.get(ix.net(n))?.[0].pin||'')]);
  const refs=all.filter(n=>ix.g.includes(ix.net(n))||/^(?:[A-Z]*GND\d*|VSS|0V|0)$/i.test(n));
  showDialog('从网表选择测量边界',text('选一个稳定的直流供电端和它的参考端。工具沿已装电阻追踪连接，遇参考端停止。请按实际工况核对两端。')+
    fields(pick('iqFrom','供电网络',list([...top,...all.filter(n=>ix.adj.has(ix.net(n)))]),v.from||first?.a||top[0]),
     pick('iqRef','参考网络',list([...refs,...all]),v.ref||first?.b||ix.ref))+
    text('相同电压标注不会自动并网。若另一电源也在驱动中间节点，本方法不适用。')+
    actions(click('Scan','提取支路与引脚','','primary')));
 }
 function model(){
  const {result,env,item}=read(),from=$('iqFrom').value,ref=$('iqRef').value,ix=N.index(result.analysis.circuit),g=N.build(ix,from,ref);
  if(!g.taps.length)throw Error('所选边界没有可查的中间节点。请更换供电网络或参考端。');
  const old=env.isolation,prior=old?.from===from&&old?.ref===ref?old:null,v=prior||{};
  const params=[
   ['sourceV','端间电压 / V',ix.net(result.analysis.circuit.ground)===g.neg?env.rails?.[from]??'':''],['sourceErrorMV','电源误差 ±mV',5],
   ['resTolerancePct','电阻公差下限 ±%',1],['meterMOhm','电压表输入 / MΩ',10],
   ['meterTolerancePct','输入阻抗公差 ±%',1],['meterErrorMV','电压读数总误差 ±mV',2]
  ];
  const taps=g.taps.map((t,i)=>{
   const sel=v.sites?.find(s=>t.aliases.includes(s.net)),on=v.sites?!!sel:t.possible,r=sel?.loads;
   const finite=(r||[]).filter(x=>x.ohm>0);
   const pairs=finite.length?finite:[{}];
   return '<section class="iq-opt">'+input('iqUse'+i,t.net,on)+
    '<small>'+h(t.pins.join(' · ')+(t.count>t.pins.length?' 等 '+t.count+' 脚':''))+'</small>'+
    '<div class="iq-load">'+input('iqTie'+i,'理想低态',r?r.some(x=>x.ohm===0):true)+
    pairs.map((x,j)=>fields(field('iqR'+i+'_'+j,'可选负载 / Ω',x.ohm??'','不填则忽略'),field('iqT'+i+'_'+j,'负载公差 ±%',x.tol??1))).join('')+'</div></section>';
  }).join('');
  const manual=item.id==='input'&&!env.intakePractice&&!Object.keys(env.overrides||{}).length;
  const options=[['plan','投板前推演 · 无读数'],['scenario','假设读数演练']];
  if(manual)options.push(['entered','手录同一实物的读数']);
  const oldData=old?.readings?.length||old?.totalUA!=null;
  showDialog('待查支路与仪表条件','<div id="iqSetup"><div class="iq-path">'+h(from)+' → '+h(ref)+' · '+g.edges.length+' 只电阻</div>'+
   pick('iqModel','排查目标',[['states','多处触点或引脚状态未知'],['single','额外耗电，位置和阻值都未知']],v.model||(g.taps.filter(t=>t.possible).length>8?'single':'states'))+
   '<div id="iqModelHelp"></div>'+
   '<div class="iq-list">'+taps+'</div>'+fields(...params.map(([k,label,base])=>field('iq_'+k,label,v[k]??base)))+
   text('表计误差应含量程、读数百分比、字数与分辨率。电阻按元件、公差设置和此处下限三者的较大值计算。')+
   pick('iqOrigin','记录类型',options,options.some(q=>q[0]===v.origin)?v.origin:'plan')+
   (manual?'<div id="iqConfirm">'+input('iqOK','已核对工程、测量边界、负载模型和仪表条件，各次待查读数均为同一稳定状态。高阻基准另行确认。',false)+'</div>':'')+
   (oldData?note('重新建模将清空本轮测点读数及跳过记录。若需保留，请先导出记录。')+input('iqReplace','确认清空当前测点读数',false):'')+
   actions(click('Boundary','返回选边界'),click('Begin','计算测点','','primary'))+'</div>');
  const renderMode=()=>{
   const single=$('iqModel').value==='single';
   $('iqSetup').classList.toggle('iq-single',single);
   $('iqModelHelp').innerHTML=text(single?'勾选可能有额外耗电的节点。每次只假设一处到参考端多出一条无源通路，阻值由读数反推。无需填写阻值。':'每个勾选节点自动包含高阻，可再选理想低态或填到参考端的等效电阻。未选的中间节点按无额外负载处理。');
  };
  $('iqModel').addEventListener('change',renderMode);renderMode();
  if(manual){
   const sync=()=>{$('iqConfirm').hidden=$('iqOrigin').value!=='entered'};
   $('iqOrigin').addEventListener('change',sync);sync();
  }
  $('iqSetup')._model={from,ref,g,params};
 }
 function begin(){
  const {from,ref,g,params}=$('iqSetup')._model;
  const origin=$('iqOrigin').value;
  if($('iqReplace')&&!$('iqReplace').checked)throw Error('请先确认是否清空本轮测点读数。');
  const v={from,ref,origin,sites:[]};
  if($('iqModel').value==='single')v.model='single';
  for(const [k] of params)v[k]=number('iq_'+k);
  for(const [i,t] of g.taps.entries()){
   if(!$('iqUse'+i).checked)continue;
   if(v.model==='single'){v.sites.push({net:t.net});continue}
   const loads=$('iqTie'+i).checked?[{ohm:0}]:[];
   for(let j=0;$('iqR'+i+'_'+j);j++){
    const ohm=number('iqR'+i+'_'+j);
    if(ohm!==null){
     if(!(ohm>0))throw Error('等效负载须大于零，理想低态请用勾选。');
     loads.push({ohm,tol:number('iqT'+i+'_'+j)});
    }
   }
   v.sites.push({net:t.net,loads});
  }
  if(origin==='entered'){
   if(!$('iqOK')?.checked)throw Error('手录需要确认同一稳定工况。');
   const {result,env}=read();
   v.binding=iso.run(result.analysis.circuit,{...v,origin:'plan'},env).binding;v.confirmed=true;
  }
  apply(v);
 }
 function total(){
  const v=read().env.isolation;
  showDialog('用总电流缩小范围',tag('ask',get().caption)+text('只接电流表，保持与后续电压读数相同的稳定工况。请按电流表所覆盖的边界，估计电阻网络以外的电流上下限。不确定时可直接测电压。')+
   fields(field('iqI','总电流 / µA',v.totalUA),field('iqE','总误差 ±µA',v.currentErrorUA),field('iqMin','其余电流下限 / µA',v.otherUA?.lo),field('iqMax','其余电流上限 / µA',v.otherUA?.hi))+
   text('只有确认没有其他耗电时，才把其余电流上下限都填为 0。')+actions(click('Filter','按区间筛选','','primary')));
 }
 function location(p){
  const {item}=read(),m=PinMap.display(item.map,[p.red,p.black],h,null,true);
  return '<div class="iq-ends">'+[[p.red,p.from,'红'],[p.black,p.to,'黑']].map(([pin,net,color])=>'<div><span>'+color+'</span><b>'+h(pin)+'</b> '+btn('pfLocate',net,'linkbtn',pin)+'</div>').join('')+'</div>'+
   (m?more('在原理图上看两个引脚','<div id="iqMap">'+m+'</div>'+text('橙圈指示匹配到的原理图引脚，实际接触位置需要对照板图。')):'');
 }
 function display(t){
  const p=t.choice.next,sets=new Map(t.remaining.map(s=>[s.id,s]));
  const table=rows(['表显区间 / mV','本次可能的状态'],p.bands.map(b=>[
    '<b class="iq-band">'+range(b,3)+'</b>',b.states.length>3?h(b.states.length+' 种组合，见下方明细'):b.states.map(k=>h(sets.get(k).label)).join('<br>')]));
  const depth=t.choice.depth,method=depth?'当前区间下，最坏共需 '+depth+' 次电压测量。':'只按本次能排除的组合排序。';
  const detail=p.bands.length>9?more('查看 '+p.bands.length+' 段可能读数',table):table;
  return '<div class="iq-hero"><div><small>建议先看</small><strong>'+h(p.label)+'</strong></div><div><small>本次读数符合模型时</small><strong>最多余 '+p.worst+' 种</strong></div></div>'+
   location(p)+detail+text('已计入公差、表计负载和读数误差。显示区间向外取整，筛选按原精度计算。'+method);
 }
 function history(t){
  if(!t.history.length&&!t.skip.length)return '';
   const v=read().env.isolation;
   const list=t.history.map(q=>'<div><span>'+h(q.caption)+'　'+q.value+(q.key==='total'?' ±'+v.currentErrorUA+' µA，其他 '+v.otherUA.lo+'～'+v.otherUA.hi+' µA':' mV')+'　<strong>'+q.before+' → '+q.after+'</strong></span>'+click('Undo','撤销',q.key,'linkbtn')+'</div>').join('');
  return '<div class="iq-history">'+list+t.skip.map(k=>'<div><span>已跳过　'+h(t.network.points.find(p=>p.key===k).label)+'</span>'+click('Undo','恢复',k,'linkbtn')+'</div>').join('')+'</div>';
 }
 function inspect(t){
  const p=t.choice.next,m=t.limits,g=t.network;
  const by=k=>t.network.points.find(x=>x.key===k);
  const conditions=text(h(g.from+' 对 '+g.ref+'　'+m.sourceV+' V ±'+m.sourceErrorMV+' mV　电阻公差至少 ±'+m.resTolerancePct+'%　电压表 '+m.meterMOhm+' MΩ ±'+m.meterTolerancePct+'%　读数 ±'+m.meterErrorMV+' mV'))+
   text(h(t.sites.map(s=>s.net+(s.loads?'（高阻 / '+s.loads.map(x=>iso.loadName(x)+(x.ohm?' ±'+x.tol+'%':'')).join(' / ')+'）':'（阻值未知）')).join('、')))+
   rows(['元件','端点','阻值 / Ω','公差'],g.edges.map(e=>[h(e.id),h(e.a+' ↔ '+e.b),h(e.ohm),'±'+Math.max(e.tol,m.resTolerancePct)+'%']))+
   t.notes.map(s=>text(h(s))).join('')+text('工况编号 '+h(t.binding)+'　·　求解 '+t.solves+' 次');
  const states=t.remaining.length?rows(['组合','网络状态','输入 / µA',...(p?['未接表 / mV','接表后 / mV']:[])],
   t.remaining.map(s=>[s.id,h(s.label),range(s.load),...(p?[range(s.openMV[p.index]),range(s.mv[p.index])]:[])]))+
   text('输入指无电压表时的电阻网络电流。接表后的电压仅计输入阻抗，表显范围另计读数误差。'):'';
  const ranked=t.choice.ranked.length?rows(['候选','红 − 黑','测后最多余','可区分对数'],t.choice.ranked.map(q=>{
   const k=by(q.key);return [h(k.label),h(k.red+' − '+k.black),q.worst,q.separates];
  }))+text('同样能缩小范围时，优先可接触的测试点。区间相接也视为有重叠。'):'';
  return more('电阻、工况与计算边界',conditions)+(states?more('各组合电流与表计负载',states):'')+(ranked?more('比较其他测点',ranked):'');
 }
 function loadReport(t){
  if(t.model!=='single')return '';
  const isOpen=t.remaining.some(q=>!q.site),model=t.origin==='plan';
  const information=t.remaining.filter(s=>s.site).map(s=>[h(s.site),h(s.resistance.map(IsolationLoad.describe).join(' 或 ')),
    range(s.tapUA,3),range(s.sourceExtraUA,3)]);
  const got=t.history.length&&information.length?
   rows(['待查网络','到参考端的等效阻值','负载支路 / µA','供电增量 / µA'],information)+
    text('两列电流均已扣除表笔影响。分压网络可能把部分原有电流分给负载，供电端增量会更小。'):'';
  const limits=t.detection.length?rows(['假设位置','可检出阻值低于','红 − 黑','无额外负载 / mV'],
    t.detection.map(q=>[h(q.site),q.below?IsolationLoad.ohms(q.below):'无法保证',
     model||t.history.some(x=>x.key===q.key)?h(q.red+' − '+q.black):click('Other',q.red+' − '+q.black,q.key,'linkbtn'),range(q.reference,3)])):'';
  return '<div class="iq-inverse"><b>单一额外负载</b>　无额外负载时，网络输入电流为 '+range(t.baseline.load,3)+' µA。'+
   text('假设只有一个位置多出一条到参考端的静态电阻通路。多个负载或芯片主动驱动时，这个等效阻值可能不代表真实器件。')+
   got+(t.verify?text(h(iso.verify(t.verify)))+actions(click('Other','补录交叉复核读数',t.verify.key)):'')+
   (limits?more('投板前能查出多弱的负载',text('按初始工况估算。低于该阻值时，此处的表显与无额外负载的范围分开。多个位置仍可能互相混淆。')+limits,isOpen):'')+'</div>';
 }
 function pairing(t){
  if(t.model!=='single')return '';
  const a=t.calibrated,plan=t.origin==='plan',keys=t.network.points.filter(p=>p.kind==='node'&&!t.skip.includes(p.key));
  const useful=t.pairPlan.filter(s=>s.below>s.unpaired);
  if(!keys.length)return '';
  const form=!plan?actions(click('Pair',a?'补充或修改高阻基准':'同板高阻对照')):'';
  const result=a?'<div class="iq-pair-summary"><b>只用待查值余 '+a.without+' 种　→　加入基准余 '+a.with+' 种</b>'+
    a.points.map(s=>'<div>'+text(h(IsolationPair.describe(s,q=>range(q,3)+' mV')))+click('Unpair','只移除该基准',s.key,'linkbtn')+'</div>').join('')+'</div>':'';
  const table=useful.length?rows(['待查节点','红 − 黑','单次读数','同板对照'],
   useful.map(q=>[h(q.site),h(q.red+' − '+q.black),q.unpaired?IsolationLoad.ohms(q.unpaired):'无保证',IsolationLoad.ohms(q.below)])):'';
  return '<div class="iq-calibrate"><b>'+(a?'同板高阻对照':'电阻公差掩盖了微小变化？')+'</b>'+result+
    text('若已知该板的高阻读数，可缩小预计范围。'+IsolationPair.guidance())+
    (table?more('哪些节点值得保留基准',text('同一节点到参考端的对照。额外电阻低于表中阻值时，按初始误差可排除无额外负载。此处只比较同一测点。')+table,plan):'')+form+'</div>';
 }
 function pairForm(t,key){
  const v=read().env.isolation;
  if(t.model!=='single'||v.origin==='plan')throw Error('请先进入未知阻值的读数模式。');
  const points=t.network.points.filter(p=>p.kind==='node'&&!t.skip.includes(p.key));
  if(!points.length)throw Error('没有可用的节点对参考端测点。');
  const current=v.readings||[],existing=points.find(p=>current.some(x=>x.point===p.key&&x.normalMV==null));
  const first=key||existing?.key||points[0].key;
  showDialog('同板高阻对照',tag('ask',t.caption)+text(IsolationPair.guidance())+choose(points,first)+
    '<div id="iqReference"></div>'+fields(field('iqNormalMV','高阻时 / mV'),field('iqTestMV','待查时 / mV'))+
    text('分别填写同一红笔减黑笔的电压。基准时各待查端均无额外负载，待查值与本轮其他读数保持同一稳定工况。输入已有测点会更新这一笔。')+
    (v.origin==='entered'?input('iqConfirmedNormal','已核对基准为高阻，同板同表同量程，元件和接线未变，两次供电均在规定范围。',false):'')+
    actions(click('PairApply','对照两次读数','','primary')));
  const sync=()=>{
   const p=points.find(x=>x.key===$('iqPoint').value),prev=current.find(x=>x.point===p.key);
   $('iqNormalMV').value=prev?.normalMV??'';$('iqTestMV').value=prev?.mv??'';
   if($('iqConfirmedNormal'))$('iqConfirmedNormal').checked=false;
   const b=t.baseline.mv[p.index],e=t.limits.meterErrorMV;
   $('iqReference').textContent='高阻预计表显 '+range({lo:b.lo-e,hi:b.hi+e},3)+' mV';
  };
  $('iqPoint').addEventListener('change',sync);sync();
 }
 function splitReport(t){
  const z=t.split;
  if(!z)return '';
  const sets=z.remaining.map(s=>[h(s.id),s.loads.map(x=>h(x.label)).join('<br>'),range(s.load,3)]);
  const table=sets.length?rows(['组合','各支路反推','网络输入 / µA'],sets):'';
  return '<div class="iq-split"><b>改用独立支路分别复核</b>'+text(h(IsolationSplit.describe(z)))+
    text(h(z.note))+text(h(z.groups.map((g,i)=>'支路 '+(i+1)+'　'+g.points.join('、')).join('　/　')))+
    (z.choice?.next?display(z):'')+(sets.length>4||z.choice?.next?more('分支候选明细',table):table)+'</div>';
 }
 function panel(){
  const {result,env}=read(),c=result.analysis.circuit,t=get();
  if(!t){
   if(c.format!=='JLCEDA'||result.mux||!c.elements.some(e=>e.type==='R'&&e.value>0))return '';
   return '<div class="iq-start" id="iqPanel"><div><b>同一电流，可能是哪条支路？</b><small>从本板电阻连接选择下一处电压测点，投板前也能推演。</small></div>'+click('Boundary','选择测点')+'</div>';
  }
  const p=t.choice.next||t.split?.choice?.next,g=t.network,v=env.isolation,plan=t.origin==='plan',bad=t.status==='conflict';
  const optional=t.choice.optional||t.split?.choice?.optional;
  const follow=optional?note(iso.optional(optional))+actions(click('Other','补录 '+optional.label,optional.key),click('Skip','跳过此补测',optional.key)):'';
  const single=t.model==='single',open=single&&t.remaining.some(q=>!q.site);
  const body=t.choice.next?display(t):bad?note((single?'单一额外负载假设下，':'')+'没有相容组合。请复核这一组互相矛盾的读数和模型条件　'+t.conflict.map(q=>q.caption+' '+q.value+(q.key==='total'?' µA':' mV')).join('、')):open?
   text('无额外负载仍与当前条件相容。可查看下方各位置的检测范围，或补充电流与电压读数。'):t.remaining.length===1?
   '<div class="iq-match"><small>'+(t.verify?'单点推测，待交叉复核':'仅以下模型与读数相容')+'</small><strong>'+h(t.remaining[0].label)+'</strong><p>请再核对实际触点、器件状态和遗漏的负载。符合模型不能单独证明故障原因。</p></div>':
   note('可用测点已无法继续区分。请核对误差、未测端口和未纳入的负载。');
  const errors=t.choice.blockedPairs&&!open?note(t.choice.blockedPairs+' 对状态的读数可能重叠。'+(single?'当前阻值范围仍可能产生相同读数。':iso.precision(t))):'';
  const remaining=g.points.filter(k=>!t.skip.includes(k.key)&&!t.history.some(q=>q.key===k.key));
  const ops=plan?actions(click('Sim','用假设读数演练','','primary'),click('Boundary','修改工况')):actions(
     ...(p?[click('Skip','跳过这个测点',p.key)]:[]),
     ...(remaining.length?[click('Other','录入其他测点')]:[]),
     click('Total',v.totalUA==null?'补充总电流':'修改总电流'),click('Boundary','修改工况'));
  const form=p&&!plan?'<div class="iq-read">'+field('iqMV',t.origin==='scenario'?'假设读数 / mV':'同工况手录 / mV','','红笔减黑笔')+click('Read','筛选组合',p.key,'primary')+'</div>':'';
  const warn=t.notes.filter(s=>/^(?:参考端|整板模型|含临时)/.test(s)).join(' ');
  const alternate=read().item.id==='twin'&&read().item.unknown?actions(click('Alternate',single?'切换到触点状态演练':'试一试未知阻值反推','','linkbtn')):'';
  return '<section id="iqPanel" class="card iq-panel"><div class="between"><h2>'+(single?'反推额外耗电的位置和阻值':'下一处测哪里')+'</h2>'+tag(bad?'danger':'ask',t.caption)+'</div>'+
   '<div class="iq-path">'+h(g.from+' 对 '+g.ref)+'　·　'+(t.split?'单点假设已排除，分支假设余 '+t.split.remaining.length+' 种':t.count+' 种组合，余 '+t.remaining.length+' 种')+'</div>'+
   (warn?note(warn):'')+history(t)+(t.calibrated?pairing(t):'')+body+splitReport(t)+errors+form+follow+loadReport(t)+ops+(!t.calibrated?pairing(t):'')+alternate+
   text('只看选定电阻和假设负载，其他中间节点按高阻。理想低态只用于计算。请勿短接。')+
   inspect(t)+actions(click('Clear','退出本轮测点筛选','','linkbtn'))+'</section>';
 }
 function act(a,k){
  if(a==='plIsoBoundary')return boundary();
  if(a==='plIsoScan')return model();
  if(a==='plIsoBegin')return begin();
  const v={...read().env.isolation},t=get();
  if(!t)throw Error('请先选择测量边界。');
  switch(a){
   case 'plIsoTotal':return total();
   case 'plIsoFilter':return apply({...v,totalUA:number('iqI'),currentErrorUA:number('iqE'),otherUA:{lo:number('iqMin'),hi:number('iqMax')}});
   case 'plIsoSim':return apply({...v,origin:'scenario'});
   case 'plIsoAlternate':{
    const item=read().item;
    if(item.id!=='twin'||!item.unknown)throw Error('当前工程没有内置演练。');
    return showDialog('切换 SQ02 演练',text('替换本轮测点条件和读数，使用同一份原生网表。'+
      (v.model==='single'?'已知总电流 302 µA，未知多个节点是高阻还是理想低态。':'只给总电流 77.35 µA 与误差条件。不指定额外负载的位置和阻值。'))+actions(click('Exercise','载入假设工况','','primary')));
   }
   case 'plIsoExercise':{
    const item=read().item;
    if(item.id!=='twin'||!item.unknown)throw Error('当前工程没有内置演练。');
    return apply(v.model==='single'?item.env.isolation:item.unknown);
   }
   case 'plIsoSkip':return apply({...v,skip:[...(v.skip||[]),k]});
   case 'plIsoPair':return pairForm(t,k);
   case 'plIsoPairApply':{
    const point=$('iqPoint').value,q={point,normalMV:number('iqNormalMV'),mv:number('iqTestMV')};
    if(q.normalMV==null||q.mv==null)throw Error('高阻基准和待查电压都需要填写。');
    if(v.origin==='entered')q.normalConfirmed=$('iqConfirmedNormal').checked;
    const old=v.readings||[],next=old.some(r=>r.point===point)?old.map(r=>r.point===point?q:r):[...old,q];
    return apply({...v,readings:next});
   }
   case 'plIsoUnpair':return apply({...v,readings:v.readings.map(q=>q.point===k?{point:q.point,mv:q.mv}:q)});
   case 'plIsoUndo':
    if(k==='total'){delete v.totalUA;delete v.currentErrorUA;delete v.otherUA}
    else {v.readings=(v.readings||[]).filter(q=>q.point!==k);v.skip=(v.skip||[]).filter(x=>x!==k)}
    return apply(v);
   case 'plIsoRead':
   case 'plIsoAdd':
    return apply({...v,readings:[...(v.readings||[]),{point:k||$('iqPoint').value,mv:number(k?'iqMV':'iqOtherMV')}]});
   case 'plIsoOther':{
    const points=t.network.points.filter(p=>!t.skip.includes(p.key)&&!t.history.some(q=>q.key===p.key));
    if(k&&!points.some(q=>q.key===k))throw Error('这个测点已有读数或已跳过。请先撤销旧记录。');
    return showDialog('补录电压',tag('ask',t.caption)+text('同一稳定工况，每次只接一只电压表。')+choose(points,k||points[0].key)+
     field('iqOtherMV','红笔减黑笔 / mV')+actions(click('Add','筛选组合','','primary')));
   }
   case 'plIsoClear':return showDialog('退出本轮测点筛选',text('清空测点筛选条件与本轮读数。网表、整板测量和其他排查记录保留。')+actions(click('Reset','确认退出','','primary')));
   case 'plIsoReset':return apply(null);
  }
 }
 return {panel,act};
}
