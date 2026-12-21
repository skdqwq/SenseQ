'use strict';
function DividerUI(api){
 const {$,h,short,num,V,UA,ohm,isnum,cl,tag,btn,text,box,card,actions,rows,more,ext,field,fields,pick,number,showDialog,read,change,compareDraft}=api;
 const off=PowerOffUI(api);
 const pf=()=>read().result.preflight,all=()=>pf().dividers||[];
 const mv=v=>isnum(v)?num(v,3)+' mV':'未计算';
 const chain=(q,values=q.resistors.map(r=>r.value))=>values.length?values.every(r=>r===values[0])?
   values.length+' × '+ohm(values[0]):values.map(ohm).join(' / '):'电阻网络';
 const label=q=>q.pin+' '+(q.pins[0].name||'');
 const status=(t,q)=>!t?.reference&&q.reference!=='common'?tag('ask','参考地待确认'):
   t?.original.misses.length?tag('risk','原值超出条件'):tag('ask',t?'条件估算':'待填条件');
 function panel(){
  const list=all();
  if(!list.length||read().result.mux)return '';
  const row=(q,i)=>{
   const t=pf().dividerTrials[q.index],x=t?.trials[0];
   const change=x&&Math.abs(t.savedUA)>.001?'，'+(t.savedUA>0?'少 ':'多 ')+UA(Math.abs(t.savedUA)):'';
   return '<div class="sq-link"><div><div class="sq-line">'+short(q.id,36)+' → '+short(label(q),65)+'　·　'+num(q.ratio*100,3)+'%</div>'+
    '<small>'+h(chain(q))+'　·　源阻抗 '+ohm(q.rth)+(t?'　·　'+V(t.limits.sourceV)+' 下 '+UA(t.original.nominalUA):'')+'</small>'+
    (x?text('候选 '+h(chain(q,x.values))+' 约 <b>'+UA(x.nominalUA)+'</b>'+change+margin(x,t.limits)):t?.eligible?text('当前限制下未筛出等比候选。'):'')+
    (q.reference!=='common'?text('分压返回 '+short(q.returnNet,35)+'，采样参考 '+short(q.grounds.join('、')||'未知',42)+(t?.reference?'。此处假设采样时等电位。':'。需核对电位差。')):'')+
    '</div><div class="actions">'+status(t,q)+btn('plDivide','分压与采样',i===0?'primary':'',i)+'</div></div>'+off.line(i);
  };
  return card('电池分压 · '+list.length+' 个节点',list.slice(0,2).map(row).join('')+
    (list.length>2?more('其余 '+(list.length-2)+' 个节点',list.slice(2).map((q,i)=>row(q,i+2)).join('')):'')+
    text('电流只计常接电阻。输入按高阻估算，固件采样配置与外接设备需核实。'));
 }
 function margin(x,v){
  if(v.maxErrorMV==null||x.errorMV==null)return '';
  const d=v.maxErrorMV-x.errorMV;
  return '，<span class="'+(d<v.maxErrorMV*.1?'sq-over':'')+'">静态误差余量 '+mv(d)+'</span>';
 }
 function init(q){
  if(q.index!=null)return read().env.dividerTrials[q.index];
  const paths=pf().checks.filter(t=>t.kind==='supply'&&t.points[0]===q.positive&&t.points[1]===q.negative);
  const voltages=Array.from(new Set(paths.map(t=>t.sourceV)));
  const sourceV=voltages.length===1?voltages[0]:null;
  const highV=sourceV?Math.max(...paths.map(t=>t.comparison?.sourceV||sourceV),sourceV):null;
  const tol=q.resistors.length&&q.resistors.every(e=>isnum(e.tol))?Math.max(...q.resistors.map(e=>e.tol)):null;
  return {sourceV,highV,tolerancePct:tol};
 }
 function form(q){
  const stm=$('dvMode')?.value;
  const d={source:q.id,pin:q.pin,sourceV:number('dvSource'),highV:number('dvPeak'),
   seriesOhm:number('dvSeries'),tolerancePct:number('dvTol'),leakUA:number('dvLeak'),maxErrorMV:number('dvError'),budgetUA:number('dvBudget'),
   maxInputV:number('dvRange'),maxSourceOhm:stm?null:number('dvLimit'),stmCycles:stm?Number(stm):null};
  if($('dvSame')?.checked)d.sameReference=true;
  for(const k of Object.keys(d))if(d[k]==null)delete d[k];
  return d;
 }
 function valuesRow(q,t){
  return '<b>'+h(chain(q,t.values))+'</b>'+text('标称 '+UA(t.nominalUA)+'，恒压 30 天 '+num(t.mah30,2)+' mAh');
 }
 function details(q,t){
  const v=t.limits,x=t.original;
  const rowsA=[x,...t.trials];
  const conditions=rowsA.map((a,i)=>[
    (i?'候选 '+i:'原值')+'<br>'+valuesRow(q,a),
    UA(a.highUA)+'<br><small>'+ohm(a.rthMax??a.sourceOhm)+'</small>',
    mv(a.errorMV)+(a.maxV!=null?'<br><small>'+V(a.maxV)+'</small>':''),
    i?btn('plDivTrial','对比方案','',i-1):a.misses.length?'<span class="sq-over">'+h(a.misses.join('、'))+'</span>':'原支路'
  ]);
  const best=t.trials[0],d=t.savedUA;
  return '<div class="dv-result"><div class="between"><h3>电阻支路试算</h3>'+status(t,q)+'</div>'+
   text('空载采样点相对 '+h(q.returnNet)+' 为 '+V(t.sourceTapV)+'，按 '+V(v.highV)+' 计算为 '+V(t.peakTapV)+'。'+
     (v.maxSourceOhm!=null?'源阻抗限值 '+ohm(v.maxSourceOhm)+'。':'')+(x.errorMV!=null?'原值漏电项上界 '+mv(x.leakMV)+'。':''))+
   (best?'<div class="sq-spec"><b>满足所填限制的 E24 等比组合有 '+t.count+' 组</b>'+
     text('其中电流最低的一组为 '+h(chain(q,best.values))+'。'+(Math.abs(d)>.001?'按 '+V(v.sourceV)+' 比原值'+(d>0?'少 ':'多 ')+UA(Math.abs(d)):'与原值相同')+margin(best,v)+'。')+text(h(Divider.extensionNote(best)))+'</div>':'')+
   t.caution.map(a=>text(h(a))).join('')+
   rows(['取值与常态电流','高压电流<br>源阻抗','静态误差<br>最高电位','复核'],conditions)+
   text('高压电流按电阻下偏，源阻抗按上偏。未填公差时仅列标称值。漏电和 ADC 自身耗电未叠加到分压电流。')+
   (best?text('显示电流最低的三组或全部可用候选。对比时保存本次条件，临时副本只改阻值，采购料号与封装仍要单独核对。'):'')+
   '</div>';
 }
 function sampling(q,d){
  if(d.stmCycles==null)return '';
  const list=Divider.sweep(q,d);
  const items=list.map(z=>[btn('plDivCycle',z.cycles+' 周期',z.cycles===d.stmCycles?'primary':'',z.cycles),ohm(z.limit),
    z.originalAbove?'<span class="sq-over">超出</span>':'未超出',
    z.values?h(chain(q,z.values))+'<br>'+UA(z.current):z.eligible?'无满足项':'待补条件']);
  return '<div class="dv-result"><h3>改变采样时间会怎样</h3>'+
    text('按 14 MHz 比较原值的源阻抗。其余限制不变，点击周期可切换试算。')+
    rows(['采样时间','阻抗限值','原值阻抗','最低电流候选'],items)+
    text('表 48 为器件特性评估值。未给出数值的档位不外推。仍需核对时钟、引脚模式与实际建立误差。')+'</div>';
 }
 function preview(q){
  const selected=!!$('dvMode')?.value;
  $('dvLimit').disabled=selected;
  $('dvLimit').closest('label').hidden=selected;
  const body=$('dvPreview'),apply=$('dvApply').querySelector('button');
  apply.disabled=true;body.replaceChildren();
  try{
   const d=form(q),t=Divider.compute(q,d);
   const content=details(q,t)+sampling(q,d);
   body.innerHTML=content;apply.disabled=false;
  }catch(e){body.innerHTML=box(h(e.message),'ask')}
 }
 function open(q,k){
  const d=init(q);
  const pinlist=q.pins.map(t=>short(t.pin+' '+(t.name||'')+' '+(t.model||''),72)).join('、');
  const top=q.resistors.map((r,i)=>(i===q.split?'<span class="dv-node">'+h(q.net)+'</span> → ':'')+h(r.id)+' '+ohm(r.value)).join(' → ');
  const reference=q.reference==='common'?'':'<label class="tick"><input type="checkbox" id="dvSame" '+(d.sameReference===true?'checked':'')+'>仅在本次试算假设采样时两端参考地等电位</label>';
  const choices=[['','自定义上限或只算电流'],...Divider.ref.samples.map(([z,l])=>[z,z+' 周期 · '+ohm(l)])];
  const first=top?h(q.positive)+' → '+top+' → '+h(q.negative):h(q.net);
  showDialog('分压与采样 · '+label(q),'<div id="dvBox" data-which="'+h(k)+'">'+
   '<div class="sq-line">'+first+'</div>'+text(h(Divider.describe(q)))+text('同网引脚　'+pinlist)+
   (reference?'<div class="sq-spec">'+reference+'</div>':'')+
   fields(field('dvSource','计算电压 (V)',d.sourceV,'必填'),field('dvPeak','最高电压 (V)',d.highV,'默认同计算电压'),
     field('dvTol','电阻公差 (%)',d.tolerancePct,'改值时必填'),field('dvLeak','总漏电上界 (µA)',d.leakUA,'含外接负载'))+
   (q.index==null&&d.sourceV?text('电压取自同一端口的供电试算，可修改。'):'')+
   (q.stm?text(ext(Divider.ref.url,Divider.ref.label)+'　选择周期即假设以 14 MHz ADC 时钟采样。'):'')+
   fields(q.stm?pick('dvMode','采样条件',choices,d.stmCycles??''):'',field('dvLimit','允许源阻抗 (Ω)',d.maxSourceOhm,'按器件手册'),
     field('dvSeries','抽头至 ADC 额外串阻上界 (Ω)',d.seriesOhm,'含公差，未填暂按 0'),
     field('dvBudget','高压时支路上限 (µA)',d.budgetUA,'可选'),
     ...(q.series?[field('dvError','分压误差限 (mV)',d.maxErrorMV,'采样点，可选'),field('dvRange','采样输入上限 (V)',d.maxInputV,'可选')]:[]))+
   '<div class="actions"><span id="dvApply">'+btn('plDivApply','保存试算','primary',k)+'</span>'+(q.index!=null?btn('plDivClear','清除此条件','linkbtn',k):'')+'</div>'+
   '<div id="dvPreview" aria-live="polite"></div>'+
   more('计算依据与边界',text('输入电压、最高电压和公差为本次假设。静态误差取最高电压下分压比的最坏偏差，再加总漏电上界乘以最大等效源阻抗。电压范围按计算电压至最高电压核对。')+
    text('等效源阻抗以电池两端交流接地、从采样节点注入测试信号求得。仅检索 1 Ω 至 10 MΩ 的 E24 标称等比例改值。可以留下空白项，空白不代表已验收。')+
    text('额外串阻只填网表未包含的抽头到采样输入间的串联电阻总上界。电阻公差和温度偏差应包含在输入值中。按总漏电全部流经这段电阻计算上界。不要把分压上下臂或芯片内部采样开关重复计入。')+
    text('未核实芯片实际运行模式、输入钳位、ADC 参考、增益、量化和板上动态效应。器件掉电时请单独核对引脚允许范围。'))+'</div>');
  const run=()=>preview(q);
  $('dvBox').addEventListener('input',run);
  $('dvMode')?.addEventListener('change',run);
  run();
 }
 function act(a,k){
  const n=a==='plDivide'?Number(k):Number($('dvBox')?.dataset.which);
  const q=all()[n];
  if(!q)throw Error('找不到对应的分压节点');
  if(a==='plDivide')return open(q,n);
  if(a==='plDivCycle'){$('dvMode').value=k;preview(q);return}
  const {env,item}=read(),next=cl(env),list=next.dividerTrials||[];
  if(a==='plDivClear'){
   if(q.index==null)return;
   list.splice(q.index,1);
   if(!list.length)delete next.dividerTrials;
   return change(next);
  }
  const d=form(q),t=Divider.compute(q,d);
  list[q.index??list.length]=d;next.dividerTrials=list;
  if(a==='plDivTrial'){
   if(Object.keys(env.overrides||{}).length)throw Error('请先撤销临时改值，确保两份网表按原值对比。');
   const trial=t.trials[Number(k)],raw=Divider.draft(item.raw,q,trial);
   compareDraft(next,raw,'试算副本 · '+chain(q,trial.values),pf().batteries.length===1?d.sourceV:null);
  }else change(next);
 }
 return {panel,act,off};
}
