'use strict';
function BenchUI(api,book){
 const {$,h,short,num,V,UA,ohm,isnum,btn,text,box,actions,field,fields,pick,number,showDialog,toast,read,redirect}=api;
 const tick=(id,s)=>'<label class="tick"><input type="checkbox" id="'+id+'">'+h(s)+'</label>';
 const ports=p=>p.station.links;
 const modes=()=>Object.entries(Bench.labels);
 const portFor=(p,key)=>ports(p).find(x=>x.to===key);
 function choices(p,nets){
   const list=[...new Set([...nets,...ports(p).filter(t=>!t.parallel.length).flatMap(t=>[t.to,t.from])])];
   return [['','尚未指定位置'],...list.map(k=>{
     const q=portFor(p,k);
     const inlet=ports(p).find(x=>x.from===k);
     return [k,q?q.id+' 下游 · '+k:inlet?'上游输入 · '+k:k];
   })];
 }
 function meter(p){
   if(!ports(p).length&&!p.items.some(t=>t.kind==='path'))return '';
   return '<div class="sq-port">'+fields(pick('plInstrument','可用仪器',modes(),p.station.instrument),
     field('plPortV','所选测量端对地电压 (V)','','请按实际工况填写'))+
     '<div id="plPortHelp" class="help" aria-live="polite"></div><div id="plPortGuard" hidden>'+
     tick('plPortAllow','确认基准电流和目标都对应新选的位置、工作阶段和供电条件')+'</div></div>';
 }
 function watch(p){
   if(!$('plPortV'))return;
   const {env,result}=read(),c=result.analysis.circuit;
   const field=$('plPortV'),s=$('plSupply');
   const update=()=>{
     const k=s.value,m=portFor(p,k),up=ports(p).filter(t=>t.from===k),g=c.ground;
     field.value=env.sleep?.[k]??'';
     field.parentElement.hidden=!k;
     const label=m?m.point+' 对 '+m.ref:k+' 对 '+g;
     field.parentElement.firstChild.textContent=label+' 电压 (V)';
     $('plPortGuard').hidden=!(k&&k!==env.meterNet&&isnum(env.measuredUA)&&!read().sim);
     $('plPortAllow').checked=false;
     $('plPortHelp').textContent=!k?'仅保存读数，不推断接表位置。选定位置后可填写该端电压。':
       m?'电流表串在 '+m.id+'，下游为 '+k+'。换线先断电。电压档测 '+label+'，不沿用上游电压。'+(m.upstream.length?'上游供电脚 '+m.upstream.join('、')+' 的电流不经过这里。':''):
       up.length?'选择的是上游输入。工具不会自动连通 '+up.map(x=>x.id).join('、')+' 两侧，也不会把下游电流算成上游实测。':'电压用于当前工况。测量参考端为 '+g+'。';
   };
   s.addEventListener('change',update);update();
 }
 function apply(p,next,k){
   if(!$('plPortV'))return;
   next.instrument=$('plInstrument').value;
   if(!k)return;
   const v=number('plPortV'),m=portFor(p,k);
   if(!$('plPortGuard').hidden&&isnum(next.measuredUA)&&!$('plPortAllow').checked)throw Error('已更换供电位置。请核对基准电流和目标，或留空基准电流。');
   if(m&&m.parallel.length)throw Error('测流座两端另有跨接，请先核对旁路。');
   if(m&&!isnum(v))throw Error('请填写 '+m.point+' 对 '+m.ref+' 的下游电压。');
   if(v!=null){
     if(!(v>0&&v<=1e4))throw Error('测量端电压应为合理的正值。');
     if(m)Object.assign(next,Bench.atMeter(read().result.analysis.circuit,next,m.output,v));
     else next.sleep={...next.sleep,[k]:v};
   }
 }
 function plot(a,m){
   const alt=a.gate==='CH1'?'CH2':'CH1';
   const max=Math.max(a.maxX,a.maxY,.05),min=Math.min(0,a.minX,a.minY);
   const scaleV=v=>num(82-70*(v-min)/(max-min),2);
   const width=Math.min(a.n,360),scaleT=v=>num(4+512*v/(width-1),2);
   const line=(k,color,off)=>{
     let d='',prev=-1;
     for(const v of a.preview){
       const x=scaleT(v[0]);
       d+=(prev>=0&&v[0]===prev+1?'L':'M')+x+' '+scaleV(v[k])+'V'+scaleV(v[k+1]);
       prev=v[0];
     }
     return '<g transform="translate(0 '+off+')"><path d="M4 12H516 M4 47H516 M4 82H516" stroke="#e3e8f0" fill="none"/>'+
       '<path d="'+d+'" stroke="'+color+'" vector-effect="non-scaling-stroke" fill="none" stroke-width="1.55"/></g>';
   };
   const row=(ch,pin,lo,hi)=>'<span>'+h(ch)+'　<b>'+short(pin,23)+'</b><small>'+V(lo)+' ～ '+V(hi)+'</small></span>';
   return '<figure class="sq-wave"><figcaption>'+row(a.gate,m.gate,a.minX,a.maxX)+row(alt,m.red,a.minY,a.maxY)+'</figcaption>'+
     '<svg viewBox="0 0 520 188" preserveAspectRatio="none" role="img" aria-label="共享时基的两路电压包络，上为控制端，下为负载端">'+
     line(1,'#2554bf',0)+line(3,'#a64f14',94)+'</svg><div><span>0 ms</span><span>'+num(a.duration*1e3,5)+' ms</span></div></figure>';
 }
 function lead(t,p){
   const m=t.model,q=ports(p)[0],boundary=t.kind==='boundary';
   const dual=m?.grounded&&p.station.instrument==='scope';
   const line=(tag,point,net)=>'<div><small>'+h(tag)+'</small><b>'+short(point,28)+'</b><span>'+short(net,35)+'</span></div>';
   const wires=boundary?(ports(p).length===1?line('上游',q.input,q.from)+line('下游',q.output,q.to)+line('电压档',q.point+' − '+q.ref,q.to+' 对 '+q.ground):ports(p).slice(0,4).map(v=>line('测流座',v.id,v.from+' → '+v.to)).join('')):
     dual?line('CH1',m.gate,m.gateNet)+line('CH2',m.red,m.redNet)+line('公共参考',m.ref,m.blackNet):
     line('红表笔',m.red,m.redNet)+line('黑表笔',m.black,m.blackNet)+
       (m.gate?line('控制端',m.gate,m.gateNet):m.sense?line('分压点',m.sense,m.blackNet):'');
   const rec=t.index!=null?p.history[t.index].record.pathSample:null,a=rec?.capture;
   const desc=a?'本窗 '+m.id+' 平均压降 '+V(a.meanV)+'，折合 '+UA(t.assessment?.detail?.meanUA)+'。仅计电阻本体。':t.why;
   const title=boundary?t.title:dual?'对照 '+m.gateNet+' 与 '+m.id+' 的电压':t.title;
   const top=boundary?'第一步　/　接表位置':p.station.label+'　/　'+t.label+'　·　'+m.id+' '+ohm(m.ohms);
   return '<section class="sq-lead" aria-label="接表指引"><div><small>'+h(top)+'</small><h2>'+h(title)+'</h2><p>'+h(desc)+'</p>'+
     actions(boundary?btn('plMeter','确认位置与读数','primary'):btn('plPath',dual?'导入波形或手录':'记录支路压降','primary',t.key),
       boundary?btn('plPins','定位引脚','',t.key):btn('plMeter','仪器与基准'),
       ...(read().item.benchMap?[btn('plLayout','看焊盘位置','',t.key)]:[]),
       ...(ColdCheck.plan(read().result.analysis.circuit).ok?[btn('firstCheck','断电查装配')]:[]))+
     '</div><div class="sq-contacts">'+(a?plot(a,{...m,gate:rec.gatePoint||m.gate}):wires+'<p>'+h(boundary?'换线先断电，电流档不可并接电源。':dual?'仅当参考端可接保护地时，两路地夹都接该端。':'用直流电压档。复测总电流前撤去电压表。')+'</p>')+'</div></section>';
 }

 let save=null;
 function dialog(t,p){
   if(!t?.model||p.restricted||p.lossCheck?.state==='conflict')throw Error('请先复核供电和测量位置。');
   const m=t.model,{env,sim,item}=read();
   const lab=p.lab||sim||env.intakePractice||Object.keys(env.overrides||{}).length>0;
   const modes=m.grounded?[['scope','示波器双通道 CSV'],['dmm','万用表直流电压档']]:[['dmm','万用表直流电压档']];
   const method=p.station.instrument==='scope'&&m.grounded?'scope':'dmm';
   const src=lab?box('当前处于演练或试算。记录不计入实板读数。','ask'):'';
   const refs='红表笔 '+m.red+'，黑表笔 '+m.black+'。电压档测 '+m.id+' 两端，换线前先断电。';
   const title=m.id+' 支路　·　'+ohm(m.ohms);
   const inputs=fields(pick('plPathType','采集方式',modes,method),field('plPathErr','压降误差 ±V',p.errorV));
   const file='<div id="plScopeFields"><div class="fields">'+pick('plScopeChannel','控制通道',[['CH1','CH1'],['CH2','CH2']],'CH1')+
     pick('plGatePoint','控制端实际接点',[m.gate,...m.alternatives].map(s=>[s,s+' · '+m.gateNet]),m.gate)+
     '</div><div class="fields">'+
     '<label>时间和两路电压<input type="file" id="plScopeFile" accept=".txt,.csv,text/csv"></label></div>'+
     '<p class="help" id="plScopeWires"></p>'+
     '<details><summary>CSV 表头与原始数据</summary>'+text('三列同一时基，例如 Time(s),CH1(V),CH2(V)。也可另起一行写单位，支持 ms、µs、ns、mV。使用直流耦合、已校正探头倍率的实际电压。最多 32 MiB、100 万点。保留原文件，排查记录只存摘要。')+'</details></div>';
   showDialog(title,'<div class="sq-entry">'+src+inputs+(m.grounded?file:'')+
     '<div id="plDmmFields">'+text(h(refs))+fields(field('plPathV',m.id+' 平均压降 (V)','','可输入 305 mV'))+'</div>'+
     '<div id="plScopeResult" aria-live="polite"></div>'+
     tick('plPathRep','已核实测点、误差与工作阶段，读数覆盖稳态或完整周期'+(isnum(p.measured)?'，与 '+UA(p.measured)+' 基准同工况':''))+
     (lab?'':tick('plPathDemo','这是练习数据，只在演练中使用'))+
     fields(field('plPathNote','备注','','量程、探头倍率、工作状态等','text'))+
     actions(btn('plPathSave','保存支路记录','primary',t.key),btn('plPathCancel','取消'))+'</div>');
   const root=$('plPathType'),node=$('plScopeResult');let current='',srcName='',cap=null,busy=false,job=0,failure='';
   const scopeMode=()=>root.value==='scope';
   const active=()=>root===$('plPathType')&&$('panel').open;
   function preview(){
     const csv=scopeMode();
     $('plDmmFields').hidden=csv;
     if(m.grounded){
       $('plScopeFields').hidden=!csv;
       const c=$('plScopeChannel').value;
       $('plScopeWires').textContent=c+' 接 '+$('plGatePoint').value+'，'+(c==='CH1'?'CH2':'CH1')+' 接 '+m.red+'。确认参考端可接保护地，两路地夹都接 '+m.ref+'。';
     }
     const user=csv&&cap?.synthetic;
     if($('plPathDemo')){$('plPathDemo').disabled=!!user;if(user)$('plPathDemo').checked=true}
     node.innerHTML='';
     if(csv&&(failure||busy||!cap)){
       node.innerHTML=failure?box(h(failure),'risk'):busy?text('正在读取本地文件…'):'';return;
     }
     try{
       const v=csv?cap.meanV:number('plPathV'),err=number('plPathErr');
       if(!isnum(v))return;
       if(!isnum(err)||err<0)throw Error('请按实际量程填写压降误差。');
       const a=csv?ScopeVoltage.describe(cap,err,m):null;
       node.innerHTML=(user?text('识别为演练数据，不会作为实测记录。'):'')+(a?plot(cap,{...m,gate:$('plGatePoint').value}):'')+
         '<p class="sq-sum">'+h(m.id)+'　'+V(v)+' ÷ '+ohm(m.ohms)+'　≈　<b>'+UA(v*1e6/m.ohms)+'</b></p>'+
         (a?text(h(a.summary)):'')+text('只换算电阻本体。请按实际仪表核对电压误差。'+(m.tol==null?'网表未提供可用的电阻公差。':'电阻公差按 ±'+num(m.tol)+'%。'));
     }catch(e){node.innerHTML=box(h(e.message),'risk')}
   }
   function parse(){
     cap=null;if(current)try{cap=ScopeVoltage.parse(current,$('plScopeChannel').value,srcName);failure=''}catch(e){failure=e.message}
     preview();
   }
   if(m.grounded){
     $('plScopeChannel').onchange=parse;
     $('plGatePoint').onchange=()=>{$('plPathRep').checked=false;preview()};
     $('plScopeFile').onchange=async e=>{
       const j=++job,f=e.target.files[0];
       cap=null;current='';busy=!!f;failure='';$('plPathRep').checked=false;
       preview();if(!f)return;
       try{
         if(f.size>ScopeVoltage.maxBytes)throw Error('文件超过 32 MiB，请截取连续的工作周期。');
         const raw=await f.text();if(j!==job||!active())return;
         current=raw;srcName=f.name;if(!raw)throw Error('文件为空。');
       }catch(err){if(j!==job||!active())return;failure=err.message}
       busy=false;parse();
     };
     $('plScopeChannel').addEventListener('change',()=>{$('plPathRep').checked=false});
   }
   root.onchange=()=>{$('plPathRep').checked=false;preview()};
   $('plPathV').oninput=$('plPathErr').oninput=preview;
   $('panel').addEventListener('close',()=>{current='';cap=null;if(!active())save=null},{once:true});
   preview();
   save=(q,plan)=>{
     if(!active()||q?.key!==t.key||read().item!==item||plan.scope!==p.scope||plan.measured!==p.measured)throw Error('当前工况已更换，请重新打开测点。');
     const csv=scopeMode();if(csv&&(busy||!cap))throw Error(failure||'请先导入含两路电压的示波器 CSV。');
     const simulated=!!(lab||csv&&cap.synthetic||$('plPathDemo')?.checked),dv=number('plPathErr');
     if(!isnum(dv)||dv<0)throw Error('请按实际量程填写压降误差。');
     const representative=$('plPathRep').checked;
     const rec=Triage.makeRecord(p,t,{origin:simulated?'simulation':'entered',at:new Date().toISOString(),
       u0:csv?cap.meanV:number('plPathV'),i0:simulated&&!p.lab?null:p.measured,dv,di:p.errorUA,sameBoundary:representative,
       pathSample:{method:root.value,representative,capture:csv?cap:null,gatePoint:csv?$('plGatePoint').value:undefined},note:$('plPathNote').value});
     const b=book();
     if(b.records.length>=500)throw Error('已达到 500 条，请先导出保存。');
     if(simulated&&!b.lab)b.waveBound=false;
     b.records.push(rec);b.lab=simulated;save=null;
     redirect('plan');toast('已记录支路压降。关闭前请导出记录。');
   };
 }

 function pads(t,p){
   const {item,result}=read(),c=result.analysis.circuit;
   const snapshot=ProbeMap.compare(c,item.benchMap);
   if(!snapshot.ok)throw Error(snapshot.reason);
   const m=t?.model,entries=[];
   const add=(name,red,black)=>{
     if(ProbeMap.locate(snapshot,{red,black}))entries.push({name,red,black});
   };
   if(m?.grounded&&p.station.instrument==='scope'){
     add('CH1 控制端',m.gate,m.ref);add('CH2 负载端',m.red,m.ref);
     for(const s of m.alternatives.slice(0,4))add('CH1 同网备选',s,m.ref);
   }else if(m){
     add('电阻压降',m.red,m.black);
     if(m.sense)add('分压点对地',m.sense,m.ref);
   }
   for(const k of p.station.links.slice(0,6)){
     add('下游电压',k.point,k.ref);
     add('测流座两脚',k.input,k.output);
   }
   if(!entries.length)throw Error('当前任务的脚号未能定位。');
   showDialog('PCB 测点位置','<div class="sq-pad"><div class="actions" id="plPads">'+entries.map((q,i)=>'<button data-show="'+i+'">'+h(q.name+' · '+q.red)+'</button>').join('')+
     '<button id="plFlipPad">切到底面</button></div><div id="plPadCanvas"></div><p id="plPadText" aria-live="polite"></p>'+
     text('位置来自已指定的 PCB 快照，'+snapshot.matched+' 个连接焊盘已按脚号和网络核对。请先确认实物版本、面别和方向。')+'</div>');
   let side=1,index=0;
   function draw(){
     const q=entries[index],pair=ProbeMap.locate(snapshot,q);
     const current=q.name==='测流座两脚',scope=q.name.startsWith('CH');
     const title=(side===1?'顶面':'底面已左右镜像')+'　'+q.red+' '+pair.red.net+'　/　'+q.black+' '+pair.black.net;
     const note=current?'仅标出两脚位置，换线先断电。电流表串入测流座取代跳帽，不可并接电源。':
       scope?'红圈为探头尖端，黑圈为参考端。两路共地，先确认该参考端可接保护地。':'使用电压档。红圈为红表笔，黑圈为黑表笔。';
     $('plPadCanvas').innerHTML=AssemblyMap.draw(snapshot,q,side,false,[],true);
     $('plPadText').innerHTML='<b>'+h(title)+'</b><br>'+h(note);
     $('plFlipPad').textContent=side===1?'切到底面':'切回顶面';
     $('plPads').querySelectorAll('[data-show]').forEach((el,i)=>el.setAttribute('aria-pressed',i===index));
   }
   $('plPads').onclick=e=>{
     const k=e.target.closest('[data-show]');
     if(k){index=Number(k.dataset.show);draw()}
   };
   $('plFlipPad').onclick=()=>{side=side===1?2:1;draw()};
   draw();
 }
 function act(a,t,p){
   if(a==='plLayout')return pads(t,p);
   if(a==='plPathSave'){if(!save)throw Error('请重新打开测量窗口。');return save(t,p)}
   if(a==='plPathCancel')return $('panel').close();
   if(a==='plPath')return dialog(t,p);
 }
 return {choices,meter,watch,apply,lead,act};
}
