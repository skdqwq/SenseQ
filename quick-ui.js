'use strict';
function QuickUI(api){
 const {$,h,cl,btn,field,read,number,change,refresh}=api,F=LossFloor,Q=QuickPlan;
 // Only retain the in-progress fields and the last reversible action for
 // this actual input, never key them by a non-unique filename or net.
 const drafts=new WeakMap(),undo=new WeakMap(),detected=new WeakMap();
 let current,timer;
 const ua=x=>F.down(x,4)+' µA',v=x=>F.fmt(x,6)+' V';
 function begin(plan){
  clearTimeout(timer);
  const {item,env,result:r,sim,log}=read(),pf=r.preflight,c=r.analysis.circuit;
  let z=pf.lossFloor;
  if(!z&&item.id==='input'&&!env.lossFloor){
   if(!detected.has(r))detected.set(r,Q.detect(c,env,pf));
   z=detected.get(r);
  }
  const signature=JSON.stringify(env),record=undo.get(item);
  if(record&&(record.after!==signature||record.log!==log||record.sim!==sim))undo.delete(item);
  let draft=drafts.get(item);
  if(!draft||draft.signature!==signature){
   draft={signature,values:{},life:false};drafts.set(item,draft);
  }
  current={item,env,r,pf,c,z,plan,draft};
  return z;
 }
 function reversible(){
  const t=undo.get(current.item);
  return t?btn('plLossUndo','撤销'+t.label,'q-undo'):'';
 }
 const link=(key,name=key)=>btn('pfLocate',name,'q-link',key);
 function control(id,title,suggest,example){
  const {draft}=current;
  (draft.defaults??={})[id]=String(suggest??'');
  return field(id,title,draft.values[id]??suggest??'',example);
 }
 function autoPreview(){
  const ref=current;
  queueMicrotask(()=>{
   if(ref!==current||!$('qLive'))return;
   const filled=[...$('qEntry').querySelectorAll('input')].some(el=>el.id!=='lfRatio'&&el.value.trim());
   if(filled)check(false);
  });
 }
 function setup(){
  const {z,env,pf,plan,draft}=current,{port:b}=z;
  const canTime=Q.battery(z,pf,env),life=canTime&&draft.life;
  const intro=b.id?'电池端口':'候选端口，请核对';
  const option=(key,name,on)=>'<button data-act="plLossMode" data-key="'+key+'" aria-pressed="'+on+'">'+name+'</button>';
  const modes=canTime?'<div class="q-modes" role="group" aria-label="选择目标类型">'+option('current','按电流',!life)+option('life','按待机天数',life)+'</div>':'';
  const {sim,log}=read();
  const allowReading=!sim&&!log&&!plan.lab&&!env.intakePractice&&plan.measured==null&&!env.lossFloor;
  const amount=life?control('lfCap','电池容量 (mAh)','','如 1.2 Ah')+
   control('lfDays','目标天数 (天)','','如 180')+control('lfRatio','可用比例 (%)','80','按实际情况填'):
   control('lfFastGoal','目标电流 (µA)',z.targetUA,'如 150 或 0.15 mA');
  const volts=control('lfFastV','端间电压 (V)',z.sourceV,'如 3.3 或 3300 mV');
  const actual=!life&&allowReading?control('lfFastI','整板电流 (µA，选填)','','未测请留空'):'';
  const baseline=z.perV>0?'仅电阻每伏至少消耗 '+ua(z.perV)+'。':'单看接线无法确定最低耗电。';
  autoPreview();
  return '<div class="q-start" id="qEntry"><div class="q-intro"><div><h3>待机目标试算</h3><p>'+intro+'　'+
   link(b.pa,b.pa+' · '+b.a)+' <span>对</span> '+link(b.pb,b.pb+' · '+b.b)+'</p></div>'+modes+'</div>'+
   '<div class="q-fields'+(life?' q-life':'')+'">'+amount+volts+actual+btn('plLossFast',life?'计算待机预算':'核对目标','primary')+'</div>'+
   '<div id="qLive" role="status" aria-live="polite" aria-atomic="true"></div>'+
   '<p class="q-assist">'+(life?'可用比例默认 80%，仅为示例。按恒压试算，不代表实际续航。':
    baseline+' 目标和电压可先填一项，支持带单位的读数。')+'</p></div>';
 }
 function horizon(z){
  const d=z.horizon;
  if(!d)return '';
  const hint=d.over&&d.daysMax!=null&&d.daysMax<=36500?'<strong>最多 '+F.fmt(d.daysMax,2)+' 天</strong>':'';
  const gap=d.shortMAh>0?'，至少缺 '+F.fmt(d.shortMAh,3)+' mAh':'';
  return '<div class="q-horizon"><div><b>如果一直保持这个电压</b>'+hint+
   '<p>'+d.days+' 天内仅固定接线就需至少 '+F.fmt(d.minMAh,3)+' mAh。按 '+h(d.capacityMAh)+' mAh × '+h(d.usablePct)+
   '%，可用至多 '+F.fmt(d.allocatedMAh,3)+' mAh'+gap+'。</p>'+
   '<small>只算持续接通的电阻，不把单次引脚读数外推到每天。实际续航须实测。</small></div>'+
   btn('plSbSource','调整天数与容量','',z.port.id)+'</div>';
 }
 function band(z,p){
  const percent=x=>Math.max(0,Math.min(100,x/z.sourceV*100));
  const a=percent(p.lo),b=percent(p.hi);
  if(!Number.isFinite(a+b)||b-a<.05)return '';
  return '<div class="q-axis" aria-hidden="true"><small>0 V</small><div><span style="left:'+a+'%;width:'+(b-a)+'%"></span><i id="qMarker" hidden></i></div><small>'+v(z.sourceV)+'</small></div>';
 }
 function next(){
  const {z,draft}=current,{port:b}=z,p=z.probes[0];
  const all=[p.pin,...p.peers],chosen=all.includes(draft.pin)?draft.pin:p.pin;
  const demo=current.item.teaching&&p.net==='SCL'&&z.port.a==='DUT'&&z.port.b==='GND'?
   '<div class="q-demo">试填假设电位 '+btn('plLossExample','642 mV','','642 mV')+btn('plLossExample','1.21 V','','1.21 V')+'<span>比较两组电位下的公差影响</span></div>':'';
  const pick=all.length>1?'<label>同网测点<select id="qPad">'+all.map(t=>'<option value="'+h(t)+'"'+(t===chosen?' selected':'')+'>'+h(t)+'</option>').join('')+'</select></label>':'';
  autoPreview();
  return '<section class="q-probe" id="qEntry"><div class="q-instrument"><div class="q-point"><b>测点与参考端</b>'+
   '<div class="q-leads"><span class="q-positive">红表笔</span>'+link(chosen,chosen+' · '+p.net)+'<span class="q-negative">黑表笔</span>'+link(b.pb,b.pb+' · '+b.b)+'</div></div>'+
   '<div class="q-window"><b>'+h(p.net)+' 的实际电位须'+h(F.restriction(z,p))+'</b>'+band(z,p)+'</div></div>'+
   '<div class="q-fields q-input">'+pick+control('lfProbe','相对 '+b.pb+' 的电位 (V)','','可填 mV 或 V')+btn('plLossKeep','加入本次试算','primary')+
    btn('plLossNext','更多测点','q-more',chosen)+'</div>'+demo+
   '<div id="qLive" role="status" aria-live="polite" aria-atomic="true"></div>'+
   '<p class="q-assist">请用同一稳态的读数，误差暂按 ±'+h(z.pinErrorMV)+' mV。上述区间只表示功耗必要条件，不能代替引脚额定值。'+h(F.probeTolerance(z))+'</p>'+
   (z.wholeInput?'<p class="q-alert">加入新电位后，需重新确认整板读数与电位处在同一稳态。</p>':'')+'</section>';
 }
 function readFields(strict){
  const {z}=current;
  let missing;
  function take(id,required=false,lo=-Infinity,hi=Infinity,integer=false){
   const el=$(id);if(!el)return null;
   const label=el.labels[0].firstChild.textContent;
   try{
    const n=number(id);
    if(n==null){
     if(required)missing??={id,message:'请填写'+label+'。'};
     return null;
    }
    if(n<lo||n>hi||integer&&!Number.isInteger(n)){
     const range=lo===0&&hi===Infinity?'非负数':lo+' 至 '+hi+(integer?' 的整数':' 之间的数值');
     throw Error(label+'请填'+range+'。'+(id==='lfProbe'||id==='lfFastV'?'毫伏读数请带 mV。':''));
    }
    return n;
   }catch(e){e.field=id;throw e}
  }
  let data,tip;
  if($('lfProbe')){
   const volts=take('lfProbe',true,-100,100);
   if(volts!=null){
    const pin=$('qPad')?.value||z.probes[0].pin;
    data={probe:true,v:volts,pin};
    tip=pin+' '+v(volts)+' · 输入下限 '+ua(z.floorUA)+' → ';
   }
  }else if($('lfCap')){
   const capacityMAh=take('lfCap',true,.000001,1e9),days=take('lfDays',true,1,36500,true);
   const usablePct=take('lfRatio',true,.001,100),sourceV=take('lfFastV',true,.000001,100);
   if(capacityMAh&&days&&usablePct){
    const t=Standby.allowance(capacityMAh,usablePct,days);
    tip=F.fmt(t.allocatedMAh,4)+' mAh ÷ '+days+' 天 · 平均预算 '+F.fmt(t.budgetUA,4)+' µA';
    if(sourceV!=null)data={life:true,capacityMAh,days,usablePct,sourceV};
    else tip+='，再填端间电压核对下限。';
   }
  }else{
   const goal=take('lfFastGoal',false,0,1e12),sourceV=take('lfFastV',false,.000001,100);
   const measured=take('lfFastI',false,0);
   if(goal==null&&sourceV==null)missing={id:'lfFastGoal',message:'请先填目标电流或端间电压。'};
   if(!missing){
    data={goal,sourceV,measured};
    tip=[goal==null?'':'目标 '+F.fmt(goal,6)+' µA',sourceV==null?'':v(sourceV),measured==null?'':'整板 '+F.fmt(measured,6)+' µA（未绑定）'].filter(Boolean).join(' · ');
   }
  }
  if(missing){
   if(strict)throw Object.assign(Error(missing.message),{field:missing.id});
   return {tip:tip||missing.message};
  }
  if(data.sourceV!=null&&data.sourceV<=z.sourceErrorMV/1000)
   throw Object.assign(Error('端间电压需大于 ±'+z.sourceErrorMV+' mV 的误差。可在端口与误差里调整。'),{field:'lfFastV'});
  return {data,tip};
 }
 function check(apply){
  const live=$('qLive'),root=$('qEntry');
  if(!root||!live)return;
  clearTimeout(timer);
  const marker=$('qMarker');
  if(marker)marker.hidden=true;
  for(const n of root.querySelectorAll('[aria-invalid]')){n.removeAttribute('aria-invalid');n.removeAttribute('aria-describedby')}
  const {r,item,c,env,pf,z}=current;
  if(read().result!==r||read().item!==item)return;
  try{
   const {data,tip}=readFields(apply);
   if(!data){live.className='q-hint';live.textContent=tip;return}
   const {result:t,next}=Q.preview(c,env,pf,z,data);
   if(apply){
    save(next,data.probe?'电位':data.life?'预算':'输入');
    return true;
   }
   if(data.probe&&marker&&data.v>=0&&data.v<=z.sourceV){
    marker.style.left=data.v/z.sourceV*100+'%';marker.hidden=false;
   }
   const text=tip+(t.floorUA==null?'':(data.probe?'':' · 下限 ')+ua(t.floorUA));
   live.className=t.state==='over'?'q-attention':'q-preview';
   const limit=t.horizon?.over&&t.horizon.daysMax!=null?'恒压下最多 '+F.fmt(t.horizon.daysMax,2)+' 天。':'';
   live.innerHTML='<b>试算 · 未应用</b><strong>'+h(text)+'</strong><span>'+h(limit+Q.decision(t))+'</span>';
  }catch(e){
   live.className='q-error';live.textContent=e.message;
   if(e.field&&$(e.field)){
    const n=$(e.field);n.setAttribute('aria-invalid','true');n.setAttribute('aria-describedby','qLive');
    if(apply)n.focus();
   }
   if(apply)live.scrollIntoView({block:'nearest'});
  }
 }
 function position(){
  const el=$('lfReport');if(!el)return;
  const top=el.getBoundingClientRect().top;
  const target=$('lfProbe');
  if(top<75||top>Math.min(innerHeight*.34,275)||innerWidth<700)el.scrollIntoView({block:'start'});
  if(target&&target.getBoundingClientRect().bottom>innerHeight-56){
   const area=$('qEntry'),box=area.getBoundingClientRect();
   if(box.height+100<innerHeight)window.scrollBy(0,Math.max(0,box.bottom-innerHeight+38));
  }
  el.focus({preventScroll:true});
 }
 function save(next,label){
  const {item,env,sim,log}=read(),old=undo.get(item);
  undo.set(item,{before:cl(env),after:JSON.stringify(next),label,sim,log});
  try{change(next)}catch(e){if(old)undo.set(item,old);else undo.delete(item);throw e}
  position();
 }
 function act(a,k){
  if(a==='plLossFast'||a==='plLossKeep'){check(true);return true}
  if(a==='plLossExample'){
   const el=$('lfProbe');if(!el||!current.item.teaching)return false;
   el.value=k;el.dispatchEvent(new Event('input',{bubbles:true}));check(false);
   $('qLive').scrollIntoView({block:'nearest'});
   return true;
  }
  if(a==='plLossMode'){
   current.draft.life=k==='life';refresh();
   $('qEntry').querySelector('[aria-pressed="true"]')?.focus({preventScroll:true});
   return true;
  }
  if(a==='plLossUndo'){
   const {item,env}=read(),t=undo.get(item);
   if(!t||t.after!==JSON.stringify(env))throw Error('工况已改变，请在端口与误差中调整。');
   undo.delete(item);change(cl(t.before));position();
   return true;
  }
  return false;
 }
 document.addEventListener('input',e=>{
  const el=e.target;
  if(!el.matches('#qEntry input'))return;
  const ref=current;ref.draft.values[el.id]=el.value;
  clearTimeout(timer);$('qLive').textContent='';
  if($('qMarker'))$('qMarker').hidden=true;
  timer=setTimeout(()=>{if(ref===current)check(false)},120);
 });
 document.addEventListener('change',e=>{
  if(e.target.id!=='qPad')return;
  const {draft,z}=current,pads=draft.pads??=new Map();
  pads.set(draft.pin||z.probes[0].pin,$('lfProbe').value);
  draft.pin=e.target.value;draft.values.lfProbe=pads.get(draft.pin)||'';
  refresh();$('qPad')?.focus({preventScroll:true});
 });
 document.addEventListener('keydown',e=>{
  if(e.key!=='Enter'||e.isComposing||e.repeat||!e.target.matches('#qEntry input'))return;
  e.preventDefault();check(true);
 });
 function pending(){
  const root=$('qEntry');
  return !!(root&&current?.r===read().result&&[...root.querySelectorAll('input')].some(n=>n.value.trim()!==current.draft.defaults?.[n.id]));
 }
 return {begin,setup,next,act,reversible,horizon,pending,commit:()=>check(true)};
}
