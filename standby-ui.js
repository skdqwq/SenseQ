'use strict';
function StandbyUI(api){
 const {$,h,short,num,V,UA,ohm,cl,tag,btn,text,card,actions,rows,more,field,fields,showDialog,number,read,change,compareDraft}=api;
 const B=Standby;
 const pf=()=>read().result.preflight;
 const sources=()=>pf().batteries.filter(b=>!b.short&&!b.uncertain&&b.uaPerV>0);
 const known=b=>pf().standbyPlans.find(t=>t.source===b.id);
 const mah=x=>num(x,3)+' mAh';
 const signed=x=>x===0?'无余量':(x<0?'超出 ':'余下 ')+UA(Math.abs(x));
 const stress=t=>V(t.highV)+(t.tolerancePct==null?' · 标称阻值':' · 阻值下偏 '+num(t.tolerancePct,4)+'%');
 function init(b){
  const {env}=read(),saved=env.standbyPlans?.find(x=>x.source===b.id);
  if(saved)return cl(saved);
  const q=pf().dividers.find(d=>d.id===b.id&&d.index!=null),d=q&&env.dividerTrials[q.index];
  const checks=pf().checks.filter(t=>t.kind==='supply'&&t.points[0]===b.pa&&t.points[1]===b.pb);
  const unique=key=>{const a=[...new Set(checks.map(key).filter(Number.isFinite))];return a.length===1?a[0]:null};
  const input=d?.sourceV??unique(t=>t.sourceV);
  return {source:b.id,sourceV:input,highV:d?.highV??unique(t=>t.comparison?.sourceV),
   tolerancePct:d?.tolerancePct,capacityMAh:unique(t=>t.capacityMAh),events:[]};
 }
 function chart(t){
  const total=Math.max(t.stressTotalUA,t.budgetUA);
  const share=x=>Math.min(100,100*x/total);
  const label=t.stressMarginUA<0?'已列负载超出预算':t.stressMarginUA===0?'预算用尽':'已列负载尚有余量';
  const chunks=[['res','常接电阻',t.stressUA],['quiet','其余常态',t.otherUA],['pulse','周期活动',t.activityUA]];
  const bar=chunks.filter(c=>c[2]>0).map(([cls,k,v])=>'<span class="sb-'+cls+'" style="width:'+share(v)+'%"></span>').join('');
  return '<section class="sb-chart"><div class="between"><div><small>已列负载　'+h(stress(t))+'　·　'+t.days+' 天</small><h3>'+h(signed(t.stressMarginUA))+'</h3></div>'+
    '<div class="sb-amount"><b>平均上限 '+UA(t.budgetUA)+'</b><small>已列 '+UA(t.stressTotalUA)+'</small></div></div>'+
    '<div class="sb-bar" aria-hidden="true">'+bar+'<i style="left:calc('+share(t.budgetUA)+'% - 1px)"></i></div>'+
    '<div class="sb-legend">'+chunks.map(([cls,k,v])=>'<span><i class="sb-'+cls+'"></i>'+k+' <b>'+(v==null?'未知':UA(v))+'</b></span>').join('')+'</div>'+
    text(h(label)+'。黑线表示预算上限。'+(t.otherUA==null?'没填其余常态电流，需另留余量。':''))+'</section>';
 }
 function scale(a){
  const lo=a.minOhm,hi=a.maxOhm;
  if(lo==null||hi===0)return '';
  const conflict=lo>hi;
  const ticks=[...a.points,a.nearest.below,a.nearest.above].filter(Number.isFinite);
  const left=Math.min(lo,hi,...ticks),right=Math.max(lo,hi,...ticks);
  if(left<=0||right-left<right*1e-10)return '';
  const pos=x=>4+92*Math.log(x/left)/Math.log(right/left);
  const x=pos(lo),y=pos(hi);
  return '<div class="sb-scale" role="img" aria-label="'+h('整串等比标称电阻，按比例对数刻度。下限 '+ohm(lo)+'，上限 '+ohm(hi)+'，区间中有 '+a.count+' 组。')+'">'+
   '<div class="sb-ends"><span>'+h(conflict?'允许上限':'所需下限')+' <b>'+ohm(Math.min(lo,hi))+'</b></span><span>'+h(conflict?'所需下限':'允许上限')+' <b>'+ohm(Math.max(lo,hi))+'</b></span></div>'+
   '<div class="sb-track" aria-hidden="true"><span style="left:'+Math.min(x,y)+'%;width:'+Math.abs(x-y)+'%"></span>'+
   ticks.map(t=>'<i class="'+(a.points.includes(t)?'inside':'outside')+'" title="'+ohm(t)+'" style="left:'+pos(t)+'%"></i>').join('')+'</div>'+
   '<small>'+(conflict?'两项限制没有交集':(a.state==='grid'?'灰点为相邻 E24 组合，均在区间外':'绿色区间为允许范围，实心点为入选 E24 组合'))+' · 整串阻值，对数刻度</small></div>';
 }
 function reserve(j){
  const a=j.reserve;
  if(!a)return '';
  const lines=Reserve.lines(a),first=lines.shift(),range=lines.shift(),caution=lines.pop(),inverse=lines.pop();
  const fixed=a.schedule.length?rows(['周期 · 14 MHz','计漏电后','其余常态上限'],a.schedule.map(c=>[
    num(c.cycles,1)+(c.cycles===j.cycles?' · 当前':''),c.count?c.count+' 组':c.state==='grid'?'无 E24 落点':'约束冲突',
    c.otherLimitUA==null?'—':c.otherLimitUA<0?'差 '+UA(-c.otherLimitUA):UA(c.otherLimitUA)])):'';
  const near=a.nearest;
  const steps=[near.below!=null?'低一档的整串标称值 '+ohm(near.below):'',near.above!=null?'高一档 '+ohm(near.above):''].filter(Boolean).join('，');
  const limits=rows(['限制','整串标称值上限'],a.bounds.map(c=>[h(Reserve.name(c.kind)),c.maxOhm==null?'不限制':c.maxOhm===0?'无正值':ohm(c.maxOhm)]));
  return '<section class="sb-reserve" data-case="'+a.state+'"><small>再核对一次 · 抽头持续吸取 '+UA(a.leakUA)+'</small>'+
    '<h3>'+h(first)+'</h3>'+scale(a)+text(h(range))+(a.state==='grid'&&steps?text(h(steps)+'。'):'')+lines.map(t=>text(h(t))).join('')+
    text(h(caution))+more('反推漏电上限与各项约束',text(h(inverse))+limits+fixed)+'</section>';
 }
 function opportunity(t,editable){
  const j=t.joint;
  if(!j.pin)return '';
  const ohms=vs=>vs.every(x=>x===vs[0])?vs.length+' × '+ohm(vs[0]):vs.map(ohm).join(' / ');
  const options=editable&&j.choices?.length?
   text('下表按纯电阻电流从低到高显示至多 3 组，同时核对抽头吸取电流后的余量。静态误差限为 '+num(j.maxErrorMV,4)+' mV，允许源阻抗 '+ohm(j.sourceLimit)+'。未分配给其他负载的电流仍须核实。')+
   rows(['等比候选','纯电阻电流','纯电阻余量','计漏电后余量','误差余量<br>额外串阻上限','操作'],j.choices.map((q,i)=>[h(ohms(q.values)),UA(q.stressUA),UA(q.stressMarginUA),
    j.reserve?.candidates[i]?'<span class="'+(j.reserve.candidates[i].powerFits?'':'sb-negative')+'">'+h(signed(j.reserve.candidates[i].marginUA))+'</span>':'—',
    '<span class="'+(q.errorMarginMV<.1*j.maxErrorMV?'sb-negative':'')+'">'+num(q.errorMarginMV,4)+' mV</span>'+(q.extension?.maxOhm!=null?'<br><small>'+ohm(q.extension.maxOhm)+'</small>':''),
    q.unchanged?'同原值':btn('plSbTry','对比第 '+(i+1)+' 组',i===0?'primary':'',i)]))+
   text('余量较小的组合对额外漏电和误差敏感。对比会保存所填假设，只在内存副本替换阻值。'):'';
  const sampling=editable&&j.sampling?.length?
   '<div class="sb-cycles">'+j.sampling.map(c=>btn('plSbCycle',c.cycles+' 周期 · '+c.count+' 组',j.cycles===c.cycles?'primary':'',c.cycles)).join('')+'</div>'+
   text('点击可切换 14 MHz ADC 时钟下的采样假设，按钮组数按纯电阻预算和采样限制统计。保存或对比时会写入分压试算条件。'+api.ext(Divider.ref.url,Divider.ref.label)):'';
  return '<div class="sb-joint"><b>采样点 '+h(j.pin)+' · 联合筛选（纯电阻电流）</b>'+text(h(B.proposal(j)))+
   (j.values?text('在已填条件内有 '+j.count+' 组候选。此组的最大源阻抗为 '+ohm(j.sourceOhm)+'，按 '+V(t.sourceV)+' 在目标期内'+
     (j.savedMAh<0?'多用 ':'少用 ')+mah(Math.abs(j.savedMAh))+'。请核对器件、采样配置与高阻假设。'):'')+
   sampling+reserve(j)+options+(j.caution?.length?more('采样与适用条件',j.caution.map(x=>text(h(x))).join('')):'')+'</div>';
 }
 function reminder(a){
  if(!a)return '';
  const c=a.candidates[0];
  if(c?.fits===false)return text('<b class="sb-negative">'+(c.powerFits?'第一组候选未通过持续漏电下的电压复核。':'第一组候选计入抽头漏电后超出 '+UA(-c.marginUA)+'。')+'</b>');
  if(a.count&&a.best.otherLimitUA>=0)return text('计入抽头漏电，最低支路电流候选留给其余常态电路合计约 <b>'+UA(a.best.otherLimitUA)+'</b>。'+(a.otherUA==null?'仍需测量。':''));
  return text(h(Reserve.lines(a)[0]));
 }
 function conditions(t){
  const f=pf().lossFloor;
  if(!f?.horizon||!Number.isFinite(f.baseUA)||f.port.pa!==t.positive||f.port.pb!==t.negative||f.sourceV!==t.sourceV)return '';
  const row=(name,condition,value)=>'<div><span>'+name+'</span><span>'+h(condition)+'</span><b>'+h(value)+'</b></div>';
  const base=row('接线下限',V(f.sourceV)+' ±'+f.sourceErrorMV+' mV · 含阻值公差',LossFloor.down(f.baseUA,4)+' µA');
  const nominal=row('标称估算',V(t.sourceV)+' · 标称阻值',UA(t.branchUA));
  const changed=t.sourceV!==t.highV||t.tolerancePct>0;
  return '<div class="sb-conditions"><b>同一组常接电阻</b><small>仅原电路，未加入测点或试改值</small>'+
   base+nominal+(changed?row('预算核算',stress(t),UA(t.stressUA)):'')+'</div>';
 }
 function panel(){
  const all=sources();if(!all.length||read().result.mux)return '';
  const labels=all.map((b,i)=>{
   const t=known(b);
   return '<div class="sb-main"><div><b>'+short(b.id,30)+' · '+ohm(b.ohm)+'</b>'+
    (t?text(t.days+' 天分配 '+mah(t.allocatedMAh)+'，按 '+V(t.sourceV)+' 仅常接电阻就占 '+num(t.sharePct,2)+'%。'):
     text('按容量和目标天数，算出可留给其他负载的平均电流。'))+
    '</div>'+btn('plSbOpen',t?'调整待机预算':'计算待机预算',t?'':'primary',i)+'</div>'+
    (t?conditions(t)+chart(t)+reminder(t.joint.reserve)+more('参考电压与采样条件',text(h(B.summary(t)))+opportunity(t,false)+text('仅为已列负载的设计估算，未读取整板实测值。')):'');
  });
  return card('待机预算',labels.slice(0,2).join('')+(labels.length>2?more('其余电池端口',labels.slice(2).join('')):''));
 }
 function eventRow(e={}){
  const input=(k,name,type,ph)=>'<label>'+name+'<input data-sb="'+k+'" type="'+type+'" '+(type==='text'?'maxlength="80"':'step="any"')+' value="'+h(e[k])+'" placeholder="'+ph+'"></label>';
  return '<div class="sb-event">'+input('name','活动','text','如定时上报')+input('deltaMA','增量 (mA)','number','相对常态')+
   input('durationMS','单次 (ms)','number','持续时间')+input('periodS','周期 (s)','number','两次起点间隔')+
   '<button data-act="plSbRemove" class="linkbtn">移除</button></div>';
 }
 function form(b){
  const d={source:b.id,sourceV:number('sbV'),highV:number('sbPeak'),tolerancePct:number('sbTol'),capacityMAh:number('sbCapacity'),
   usablePct:number('sbUsable'),days:number('sbDays'),otherUA:number('sbLoad'),events:[]};
  for(const el of $('sbEvents').children){
   const obj={};
   for(const input of el.querySelectorAll('[data-sb]')){
    if(input.validity.badInput)throw Error('请检查活动的数值');
    obj[input.dataset.sb]=input.type==='text'?input.value.trim():input.value.trim()?Number(input.value):null;
   }
   d.events.push(obj);
  }
  for(const k of Object.keys(d))if(d[k]==null)delete d[k];
  return d;
 }
 function detail(t){
  const days=B.daysLabel,m=v=>'<b class="'+(v<0?'sb-negative':'')+'">'+h(signed(v))+'</b>';
  const a=h(V(t.sourceV))+' · 标称阻值',b=h(stress(t));
  return chart(t)+
    rows(['恒压工况','电阻电流','已列总电量','平均余量','已列负载可覆盖'],[
     [a,UA(t.branchUA),mah(t.nominalMAh),m(t.marginUA),days(t.daysCovered)],
     [b,UA(t.stressUA),mah(t.stressMAh),m(t.stressMarginUA),days(t.stressDaysCovered)]
    ])+
    text('标称 '+mah(t.capacityMAh)+' × '+num(t.usablePct,3)+'% = '+mah(t.allocatedMAh)+'。按 '+V(t.sourceV)+'，常接电阻消耗 '+mah(t.branchMAh)+'，占已分配电量的 '+num(t.sharePct,2)+'%。')+
    text(t.minOhm==null?'其余已列负载已耗尽预算，单独增加电阻不够。':'扣除已列其他负载，最多可分给常接电阻 '+UA(t.roomUA)+'。按第二种工况反推，电池两端的等效标称电阻至少约 '+ohm(t.minOhm)+'，当前为 '+ohm(t.ohm)+'。这是整体网络要求。')+
    (t.events.length?'<h3>只调整一项活动</h3>'+rows(['活动','周期平均','目标期内用量','至少间隔'],t.events.map(e=>
     [h(e.name),UA(e.steadyUA),mah(e.minMAh)+' 至 '+mah(e.maxMAh),e.minPeriodS==null?'仅拉长周期仍不够':e.minPeriodS+' s']))+
     text('固定其余输入，按第二种工况和各活动最不利起始时刻计算最短周期。单次电量超过剩余预算时，即使延长周期也无法保证达标。'):'')+
    opportunity(t,true)+
    more('换一个目标天数',rows(['目标','可用平均电流','参考工况','第二种工况'],t.curve.map(x=>[x.days+' 天',UA(x.budgetUA),m(x.marginUA),m(x.stressMarginUA)])))+
    t.notes.map(n=>text(h(n))).join('');
 }

 function config(b){
  const list=cl(read().env.dividerTrials||[]);
  const cycles=Number($('sbBox')?.dataset.cycles);
  if(cycles){
   const d=list.find(t=>t.source===b.id&&t.stmCycles!=null);
   if(!d)throw Error('没有可切换的 ADC 采样条件。');
   d.stmCycles=cycles;
  }
  return list;
 }
 function test(b,d){return B.compute(b,d,pf(),config(b))}
 function preview(b){
  const area=$('sbPreview');$('derror').hidden=true;
  for(const [i,el] of [...$('sbEvents').children].entries())el.querySelector('button').dataset.key=String(i);
  try{
   const t=test(b,form(b)),changed=Number($('sbBox').dataset.cycles);
   area.innerHTML=(changed?text('本次将同步保存采样假设 '+changed+' 周期。不会修改固件。'):'')+detail(t);
   $('sbSave').textContent=changed?'保存预算与采样假设':'保存预算';
   $('sbSave').disabled=false;
  }catch(e){
   $('sbSave').disabled=true;
   area.innerHTML=text(h(e.message));
  }
 }
 function open(b,i){
  const d=init(b);
  showDialog('待机预算 · '+b.id,'<div id="sbBox" data-which="'+i+'">'+text('电池端 '+h(b.pa)+' ↔ '+h(b.pb)+'，常接电阻 '+ohm(b.ohm)+'。填入用电目标，查看剩余平均电流。这里只做设计估算。')+
   fields(field('sbCapacity','标称容量 (mAh)',d.capacityMAh,'按电池标注'),field('sbUsable','分配比例 (%)',d.usablePct,'留出余量后填写'),field('sbDays','目标天数',d.days,'整天'))+
   fields(field('sbV','参考电压 (V)',d.sourceV,'电池两端'),field('sbPeak','较高电压 (V)',d.highV,'空白同参考值'),field('sbTol','电阻公差 (±%)',d.tolerancePct,'空白按标称值'))+
   (d.sourceV&&!known(b)?text('已带入同一电池端口的已知试算条件，请核对。'):'')+
   fields(field('sbLoad','其余常态电流 (µA，可选)',d.otherUA,'不含分压支路、抽头负载和活动增量'))+
   '<div class="between"><h3>周期活动</h3>'+btn('plSbAdd','＋ 添加活动')+'</div>'+
   text('填电池端相对常态的增量，矩形脉冲按固定周期重复。整板平均电流、其他电压轨的电流不能直接相加。')+
   '<div id="sbEvents">'+(d.events||[]).map(eventRow).join('')+'</div>'+
   '<div class="actions"><button id="sbSave" class="primary" data-act="plSbSave">保存预算</button>'+(known(b)?btn('plSbClear','清除此预算','linkbtn'):'')+'</div>'+
   '<div id="sbPreview" aria-live="polite"></div></div>');
  $('sbBox').addEventListener('input',()=>preview(b));
  preview(b);
 }
 function act(a,k){
  const i=a==='plSbSource'?sources().findIndex(b=>b.id===k):a==='plSbOpen'?+k:Number($('sbBox')?.dataset.which),b=sources()[i];
  if(!b)throw Error('未找到常接电阻网络');
  if(a==='plSbOpen'||a==='plSbSource')return open(b,i);
  if(a==='plSbCycle'){
   $('sbBox').dataset.cycles=k;
   preview(b);
   $('sbPreview').querySelector('.sb-joint')?.scrollIntoView({block:'nearest'});return;
  }
  if(a==='plSbAdd'){
   if($('sbEvents').children.length>=8)throw Error('最多添加 8 项活动');
   $('sbEvents').insertAdjacentHTML('beforeend',eventRow());
   $('sbEvents').lastElementChild.querySelector('input').focus();preview(b);return;
  }
  if(a==='plSbRemove'){$('sbEvents').children[+k]?.remove();preview(b);return}
  const {env,item}=read(),next=cl(env);
  const others=(next.standbyPlans||[]).filter(t=>t.source!==b.id);
  if(a==='plSbClear'){
   if(others.length)next.standbyPlans=others;else delete next.standbyPlans;
   return change(next);
  }
  const v=form(b),t=test(b,v);next.standbyPlans=[...others,v];
  if($('sbBox').dataset.cycles)next.dividerTrials=config(b);
  if(a==='plSbTry'){
   if(Object.keys(env.overrides||{}).length)throw Error('请先清除临时改值，再进行双版对比。');
   const q=pf().dividers.find(d=>d.id===b.id&&d.pin===t.joint.pin);
   const choice=t.joint.choices?.[Number(k)];
   if(!choice||choice.unchanged)throw Error('请重新选择一个不同于原值的候选。');
   const raw=Divider.draft(item.raw,q,choice);
   return compareDraft(next,raw,'待机预算试算 · '+t.days+' 天 · '+q.pin+' · 第 '+(Number(k)+1)+' 组',pf().batteries.length===1?t.sourceV:null);
  }
  change(next);
 }
 return {act,panel};
}
