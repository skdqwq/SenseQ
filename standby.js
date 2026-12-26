'use strict';
// Battery-terminal, charge-based planning. Keep unknown loads, conditional
// estimates and actual meter readings separate. No battery chemistry model.
const Standby=(()=>{
 const D=typeof require==='function'?require('./divider.js'):Divider;
 const R=typeof require==='function'?require('./reserve.js'):Reserve;
 const finite=Number.isFinite,plain=o=>o&&typeof o==='object'&&!Array.isArray(o);
 const fmt=(v,k=3)=>finite(v)?String(+v.toFixed(k)):'—';
 const oneDay=86400e6;
 function n(v,title,min,max){
  if(!finite(v)||v<min||v>max)throw Error(title+' 应在 '+min+' 到 '+max+' 之间。');
  return v;
 }
 function micros(value,factor,label){
  const us=Math.round(value*factor);
  if(us<1||!Number.isSafeInteger(us)||Math.abs(us-value*factor)>1e-4)throw Error(label+' 请使用整微秒。');
  return us;
 }
 function allowed(obj,names,title){
  if(!plain(obj)||Object.keys(obj).some(k=>!names.includes(k)))throw Error(title+' 格式不正确或包含未知字段。');
 }
 function pulse(v,i){
  const label='第 '+(i+1)+' 项活动';
  allowed(v,['name','deltaMA','durationMS','periodS'],label);
  if(typeof v.name!=='string'||!v.name.trim()||v.name.length>80||/[\0-\x1f\x7f]/.test(v.name))throw Error(label+' 请填写简短名称。');
  const deltaMA=n(v.deltaMA,label+' 电池端增量 (mA)',1e-9,1e6);
  const on=micros(n(v.durationMS,label+' 单次时长 (ms)',.001,86400000),1000,label);
  const period=micros(n(v.periodS,label+' 周期 (s)',1e-6,3153600000),1e6,label);
  if(period<on)throw Error(label+' 的持续时间不能超过周期。');
  return {name:v.name.trim(),deltaMA,on,period};
 }
 // For unknown starting phase, each complete period contains exactly on
 // microseconds of activity. The tail can touch either end of a pulse.
 function activity(span,on,period){
  const remainder=span%period,full=(span-remainder)/period,base=full*on;
  return {min:base+Math.max(0,remainder-(period-on)),max:base+Math.min(on,remainder)};
 }
 function bounds(p,span){
  const {min,max}=activity(span,p.on,p.period),toUA=us=>p.deltaMA*1000*(us/span);
  return {name:p.name,deltaMA:p.deltaMA,durationMS:p.on/1000,periodS:p.period/1e6,
   steadyUA:p.deltaMA*1000*(p.on/p.period),minUA:toUA(min),maxUA:toUA(max),
   minMAh:p.deltaMA*(min/3.6e9),maxMAh:p.deltaMA*(max/3.6e9)};
 }
 // The maximum active duration of a fixed-length rectangular pulse over a
 // finite window never grows as the period grows. Solve to 1 µs. A pulse
 // whose charge alone exceeds the remaining budget has no finite solution.
 function spacing(p,span,roomUA){
  const ok=period=>p.deltaMA*1000*(activity(span,p.on,period).max/span)<=roomUA;
  let lo=p.on,hi=Math.max(span,p.on);
  if(!ok(hi))return null;
  while(lo<hi){
   const mid=lo+Math.floor((hi-lo)/2);
   if(ok(mid))hi=mid;else lo=mid+1;
  }
  return lo/1e6;
 }
 function inputs(v){
  allowed(v,['source','sourceV','highV','tolerancePct','capacityMAh','usablePct','days','otherUA','events'],'待机预算');
  if(typeof v.source!=='string'||!v.source.trim())throw Error('待机预算需指定电池位号 source。');
  const sourceV=n(v.sourceV,'参考电压 (V)',1e-6,100);
  const highV=v.highV==null?sourceV:n(v.highV,'较高电压 (V)',sourceV,100);
  const tolerancePct=v.tolerancePct==null?null:n(v.tolerancePct,'电阻公差 (%)',0,50);
  const days=n(v.days,'目标天数',1,36500);
  if(!Number.isInteger(days))throw Error('目标天数请填整数。');
  const capacityMAh=n(v.capacityMAh,'标称容量 (mAh)',1e-6,1e9),usablePct=n(v.usablePct,'分配给用电的比例 (%)',.001,100);
  const otherUA=v.otherUA==null?null:n(v.otherUA,'其余常态电流 (µA)',0,1e9);
  const events=v.events??[];
  if(!Array.isArray(events)||events.length>8)throw Error('待机预算最多支持 8 项周期活动。');
  const pulses=events.map(pulse);
  if(new Set(pulses.map(p=>p.name)).size!==pulses.length)throw Error('周期活动名称重复，请核对是否重复计算。');
  return {source:v.source,sourceV,highV,tolerancePct,days,capacityMAh,usablePct,otherUA,pulses};
 }
 function allowance(capacityMAh,usablePct,days){
  const allocatedMAh=capacityMAh*usablePct/100;
  return {allocatedMAh,budgetUA:allocatedMAh*1000/(days*24)};
 }
 function row(b,v,days){
  const span=days*oneDay,hours=days*24,{allocatedMAh,budgetUA}=allowance(v.capacityMAh,v.usablePct,days);
  const events=v.pulses.map(p=>bounds(p,span));
  const activityUA=events.reduce((s,e)=>s+e.maxUA,0),steadyUA=events.reduce((s,e)=>s+e.steadyUA,0),quiet=v.otherUA??0;
  const branchUA=v.sourceV*b.uaPerV,stressUA=v.highV*b.uaPerV/(1-(v.tolerancePct??0)/100);
  const crowd=quiet+activityUA,roomUA=budgetUA-crowd;
  const totalUA=branchUA+crowd,stressTotalUA=stressUA+crowd;
  const nominalMAh=totalUA*hours/1000,stressMAh=stressTotalUA*hours/1000;
  const marginUA=budgetUA-totalUA,stressMarginUA=budgetUA-stressTotalUA;
  const minOhm=roomUA>0?1e6*v.highV/roomUA/(1-(v.tolerancePct??0)/100):null;
  for(const [i,p] of v.pulses.entries()){
   const remaining=budgetUA-stressUA-quiet-events.reduce((s,e,j)=>s+(i===j?0:e.maxUA),0);
   events[i].remainingUA=remaining;events[i].minPeriodS=spacing(p,span,remaining);
  }
  const state=marginUA<0?'over':stressMarginUA<0?'stress':'room';
  const data={days,allocatedMAh,budgetUA,branchUA,branchMAh:branchUA*hours/1000,stressUA,activityUA,steadyUA,roomUA,otherUA:v.otherUA,totalUA,stressTotalUA,
    nominalMAh,stressMAh,marginUA,stressMarginUA,minOhm,sharePct:branchUA*100/budgetUA,events,state};
  if(Object.values(data).some(q=>typeof q==='number'&&!finite(q)))throw Error('待机预算数值超限，请核对输入。');
  return data;
 }
 function joint(b,v,r,pf,config){
  const taps=(pf?.dividers||[]).filter(t=>t.id===b.id);
  if(taps.length!==1||!taps[0].series||b.parallel)return {reason:'没有唯一可等比例试算的分压支路。'};
  const q=taps[0],pin=q.pin;
  if(r.roomUA<=0)return {pin,reason:'其余已列负载已用尽预算。只调整分压无法满足目标。'};
  const d=config?.find(t=>t.source===b.id&&t.pin===pin);
  if(!d)return {pin,reason:'需先在“分压与采样”保存采样限制，才能联合筛选。'};
  if(d.sourceV!==v.sourceV||(d.highV??d.sourceV)!==v.highV||v.tolerancePct==null||d.tolerancePct!==v.tolerancePct)
    return {pin,reason:'分压与预算的电压或公差不一致，请核对两处输入。'};
  if(d.leakUA==null||d.maxErrorMV==null)return {pin,reason:'请先填写采样点的总漏电和分压误差上限。'};
  const limit=Math.min(r.roomUA,d.budgetUA??Infinity,1e8);
  const trial=D.compute(q,{...d,budgetUA:limit});
  if(!trial.eligible)return {pin,reason:'参考电位、源阻抗或动态条件未满足筛选要求。请核对分压面板。'};
  const choices=trial.trials.map(t=>({
   values:t.values,ids:trial.order,extension:t.extension,nominalUA:t.nominalUA,stressUA:t.highUA,
   nominalMarginUA:r.roomUA-t.nominalUA,stressMarginUA:r.roomUA-t.highUA,
   sourceOhm:t.rthMax,sourceMarginOhm:trial.limits.maxSourceOhm-t.rthMax,
   errorMV:t.errorMV,errorMarginMV:d.maxErrorMV-t.errorMV,
   savedMAh:(r.branchUA-t.nominalUA)*v.days*24/1000,unchanged:t.factor===1,
   daysCovered:wholeDays(v,t.nominalUA),stressDaysCovered:wholeDays(v,t.highUA)
  }));
  const sampling=d.stmCycles==null?[]:D.sweep(q,{...d,budgetUA:limit}).map(s=>({cycles:s.cycles,limit:s.limit,count:s.count}));
  const reserve=R.evaluate(q,trial,d,r);
  const result={pin,reserve,limitUA:limit,count:trial.count,caution:trial.caution,choices,sampling,
    cycles:d.stmCycles??null,maxErrorMV:d.maxErrorMV,sourceLimit:trial.limits.maxSourceOhm};
  if(!choices.length)return {...result,reason:'当前电量、采样与误差限制下没有等比例 E24 候选。'};
  return {...result,...choices[0]};
 }
 function wholeDays(v,branch){
  const available=v.capacityMAh*v.usablePct/100;
  const fits=days=>{
   const base=(branch+(v.otherUA??0))*days*24/1000;
   const active=v.pulses.reduce((s,p)=>s+bounds(p,days*oneDay).maxMAh,0);
   return base+active<=available;
  };
  let lo=0,hi=36500;
  while(lo<hi){
   const mid=Math.floor((lo+hi+1)/2);
   if(fits(mid))lo=mid;else hi=mid-1;
  }
  return lo;
 }
 function compute(b,raw,pf,config){
  const v=inputs(raw);
  if(!b||b.id!==v.source||b.short||b.uncertain||!finite(b.uaPerV)||b.uaPerV<=0)
    throw Error('待机预算需要唯一且可求解的常接电阻网络。');
  const r=row(b,v,v.days);
  const targets=[...new Set([30,90,180,365,v.days])].sort((a,b)=>a-b);
  const curve=targets.map(days=>{
   const t=days===v.days?r:row(b,v,days);
   return {days,budgetUA:t.budgetUA,marginUA:t.marginUA,stressMarginUA:t.stressMarginUA,state:t.state};
  });
  const notes=[];
  if(v.otherUA==null)notes.push('其余常态电流未知，仅报告已列负载后的余量。');
  if(v.tolerancePct==null)notes.push('未填公差，电阻按标称值。');
  if(v.pulses.length)notes.push('活动取任意起始相位下的最大电量。仅填写电池端互不重复的增量，未模拟负载相互影响。');
  notes.push('电阻一直接通，其他引脚按高阻。额外负载按所填电池端电流估计，未自动加上整板读数、掉电钳位、自放电或其他漏电。');
  notes.push('两种电压均按恒压工况。分配比例由使用者指定，不能据此保证实际可用容量或整板续航。');
  return {source:b.id,positive:b.pa,negative:b.pb,ohm:b.ohm,active:b.active?.map(t=>t.id)||[],sourceV:v.sourceV,highV:v.highV,tolerancePct:v.tolerancePct,
   capacityMAh:v.capacityMAh,usablePct:v.usablePct,...r,daysCovered:wholeDays(v,r.branchUA),stressDaysCovered:wholeDays(v,r.stressUA),curve,notes,joint:joint(b,v,r,pf,config)};
 }

 function scan(list,pf,config){
  if(list==null)return [];
  if(!Array.isArray(list)||list.length>8)throw Error('standbyPlans 需要数组，最多 8 个电池端口。');
  const seen=new Set();
  return list.map(v=>{
   const matches=pf.batteries.filter(b=>b.id===v?.source);
   if(matches.length!==1||seen.has(v.source))throw Error('待机预算端口缺失、重复或没有可复核的电阻通路。');
   seen.add(v.source);
   return compute(matches[0],v,pf,config);
  });
 }
 const verdict=(t,x=t.stressMarginUA)=>x<0?'超出 '+fmt(-x)+' µA':x===0?'没有余量':'余下 '+fmt(x)+' µA';
 const daysLabel=n=>!n?'不足 1 天':n===36500?'至少 36500 天':n+' 天';
 function summary(t){
  return t.source+' 目标 '+t.days+' 天，分配 '+fmt(t.allocatedMAh)+' mAh，平均上限 '+fmt(t.budgetUA)+' µA。'+
   '按 '+fmt(t.sourceV)+' V 常接电阻 '+fmt(t.branchUA)+' µA，已列负载'+verdict(t,t.marginUA)+'。'+
   '按 '+fmt(t.highV)+' V 与'+(t.tolerancePct==null?'标称电阻':'电阻下偏 '+fmt(t.tolerancePct)+'%')+'，已列负载'+verdict(t)+'。'+
   (t.otherUA==null?'未计其余待机电流。':'');
 }
 function proposal(j){
  if(!j?.values)return j?.reason||'';
  return (j.unchanged?'原值相同':'试算')+'　'+j.ids.map((id,i)=>id+' '+fmt(j.values[i])+' Ω').join('、')+
   '。纯电阻支路高压电流 '+fmt(j.stressUA)+' µA，已列负载余量 '+fmt(j.stressMarginUA)+' µA，静态误差上界 '+fmt(j.errorMV)+' mV，静态误差余量 '+fmt(j.errorMarginMV)+' mV。'+D.extensionNote(j);
 }
 return {scan,compute,allowance,activity,spacing,bounds,summary,proposal,verdict,daysLabel,reserveText:R.text};
})();
if(typeof module!=='undefined')module.exports=Standby;
