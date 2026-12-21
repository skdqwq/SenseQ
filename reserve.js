'use strict';
// Invert the standby budget for one proportional divider string. These bounds
// are conditional on a DC current sink at its one tap. No ADC mode is inferred.
const Reserve=(()=>{
 const D=typeof require==='function'?require('./divider.js'):Divider;
 const finite=Number.isFinite;
 const le=(a,b)=>a<=b+Math.abs(b)*1e-12;
 const labels={adc:'源阻抗',error:'静态误差',low:'输入下限',high:'输入上限',branch:'纯电阻预算',cell:'电池电流预算'};
 const show=(x,n=3)=>x===0?'0':Math.abs(x)<10**(-n)||Math.abs(x)>1e7?x.toExponential(3):String(+x.toFixed(n));
 // Use a value no higher than the exact ceiling for a trial typed back
 // into the editor. Ordinary round-to-nearest can land just above the limit.
 function trialLeak(x){
  if(x==null||x<1e-12)return 0;
  const k=10**(4-Math.floor(Math.log10(x)));
  return Math.min(x,Math.floor(x*k)/k,1e6);
 }
 const ohms=v=>v.every(x=>x===v[0])?v.length+' × '+show(v[0])+' Ω':v.map(x=>show(x)).join(' / ')+' Ω';
 function evaluate(q,trial,d,r){
  if(!trial.eligible||!q.series||q.capacitors.length||!trial.reference||!finite(r.roomUA))return null;
  const v=trial.limits,L=v.leakUA;
  if(!finite(L)||!finite(v.maxErrorMV)||!finite(v.tolerancePct)||!finite(v.maxSourceOhm))return null;
  const tol=v.tolerancePct/100,x=trial.original,S=q.top+q.bottom;
  const series=v.seriesOhm,rRate=x.dividerMax/S,ratio=x.maxRatio;
  const floorMV=1000*v.highV*Math.max(ratio-q.ratio,q.ratio-x.minRatio,0);
  // For nominal total resistance s, actual arms are a*s and b*s.
  // Icell = (1e6*V/s + L*b)/(a+b). Both partial derivatives have fixed
  // sign along each edge, so four corners suffice even for large L.
  const corners=[];
  for(const f of [1-tol,1+tol])for(const g of [1-tol,1+tol]){
   const a=q.top/S*f,b=q.bottom/S*g;
   corners.push({k:1e6*v.highV/(a+b),share:b/(a+b)});
  }
  const cellUA=(s,l=L)=>Math.max(...corners.map(c=>c.k/s+l*c.share));
  const pureK=1e6*v.highV/(1-tol);
  const marginAt=(s,l=L)=>r.budgetUA-r.activityUA-cellUA(s,l);
  // Keep the same conservative error model as divider.js. A contradiction
  // here applies to those envelopes, not to every physical component.
  // A sustained sink is not credible if the conservative lower bound
  // crosses the return, even when the user has not entered an upper limit.
  const caps=[{kind:'error',roomMV:v.maxErrorMV-floorMV},{kind:'low',roomMV:1000*v.sourceV*x.minRatio}];
  if(v.maxInputV!=null)caps.push({kind:'high',roomMV:1000*(v.maxInputV-v.highV*ratio)});
  const ceilings=caps.map(c=>({kind:c.kind,maxOhm:c.roomMV<0?0:L===0?null:Math.max(0,(1000*c.roomMV/L-series)/rRate)}));
  const branchMin=d.budgetUA==null?0:pureK/d.budgetUA;
  const saturated=corners.some(c=>r.roomUA<=L*c.share);
  const cellMin=saturated?null:Math.max(...corners.map(c=>c.k/(r.roomUA-L*c.share)));
  const minOhm=cellMin==null?null:Math.max(cellMin,branchMin);
  const minBy=cellMin!=null&&branchMin>cellMin?'branch':'cell';
  const grid=Array.from(D.scaled(q),factor=>{
   const s=factor*S;
   const values=q.resistors.map(e=>+(factor*e.value).toPrecision(9));
   const bound=[...caps.map(c=>({kind:c.kind,ua:c.roomMV*1000/(s*rRate+series)})),
    ...corners.map(c=>({kind:'cell',ua:(r.roomUA-c.k/s)/c.share}))].sort((a,b)=>a.ua-b.ua)[0];
   const pureUA=pureK/s,loadedUA=Math.max(pureUA,cellUA(s));
   const otherLimitUA=r.budgetUA-r.activityUA-loadedUA;
   return {values,ohm:s,sourceOhm:s*rRate+series,pureUA,loadedUA,additionalUA:loadedUA-pureUA,
    otherLimitUA,marginUA:otherLimitUA-(r.otherUA??0),maxLeakUA:bound.ua>=0?bound.ua:null,leakBy:bound.kind};
  });
  function solve(limit){
   const bounds=[{kind:'adc',maxOhm:Math.max(0,(limit-series)/rRate)},...ceilings];
   const max=bounds.filter(c=>c.maxOhm!=null).sort((a,b)=>a.maxOhm-b.maxOhm)[0];
   const possible=minOhm!==null&&le(minOhm,max.maxOhm)&&max.maxOhm>0;
   const available=grid.filter(t=>le(branchMin,t.ohm)&&le(t.ohm,max.maxOhm));
   const allowed=available.filter(t=>le(t.loadedUA,r.roomUA));
   const best=available.at(-1)??null;
   // Invert all constraints again with leakage free to vary. A smaller
   // resistor can have a higher leakage ceiling, at the expense of current.
   const pick=grid.filter(t=>le(t.sourceOhm,limit)&&le(branchMin,t.ohm)&&t.maxLeakUA!=null)
    .sort((a,b)=>b.maxLeakUA-a.maxLeakUA||b.ohm-a.ohm)[0]??null;
   const inverse=pick&&{values:pick.values,ohm:pick.ohm,maxLeakUA:pick.maxLeakUA,leakBy:pick.leakBy,
    checkLeakUA:trialLeak(pick.maxLeakUA),checkLoadedUA:cellUA(pick.ohm,trialLeak(pick.maxLeakUA))};
   const count=allowed.length;
   const state=count?'fit':!possible?'conflict':'grid';
   const tighter=possible?[]:bounds.filter(c=>c.maxOhm!==null&&(minOhm==null||!le(minOhm,c.maxOhm))).map(c=>c.kind);
   const nearest={below:null,above:null};
   if(possible){
    nearest.below=grid.filter(t=>t.ohm<minOhm).at(-1)?.ohm??null;
    nearest.above=grid.find(t=>t.ohm>max.maxOhm)?.ohm??null;
   }
   return {state,count,points:allowed.map(t=>t.ohm),maxOhm:max.maxOhm,maxBy:max.kind,tighter,bounds,nearest,best,inverse};
  }
  const current=solve(v.maxSourceOhm);
  const candidates=trial.trials.map(t=>{
   const u=grid.find(m=>m.values.length===t.values.length&&m.values.every((x,i)=>x===t.values[i]));
   return u?{loadedUA:u.loadedUA,marginUA:u.marginUA,maxLeakUA:u.maxLeakUA,checkLeakUA:u.maxLeakUA==null?null:trialLeak(u.maxLeakUA),powerFits:le(u.loadedUA,r.roomUA),fits:le(u.loadedUA,r.roomUA)&&le(u.ohm,current.maxOhm)}:null;
  });
  const schedule=v.stmCycles==null?[]:D.ref.samples.map(([cycles,limit])=>{
   const {state,count,best}=solve(limit);
   return {cycles,limit,state,count,values:best?.values??null,otherLimitUA:best?.otherLimitUA??null};
  });
  const next=!current.count?schedule.find(m=>m.cycles>v.stmCycles&&m.count):null;
  const out={candidates,seriesOhm:series,assumption:'continuousTapSink',leakUA:L,otherUA:r.otherUA,highV:v.highV,roomUA:r.roomUA,
   upperChecked:v.maxInputV!=null,minOhm,minBy,cellMinOhm:cellMin,branchMinOhm:d.budgetUA==null?null:branchMin,
   floorMV,originalLoadedUA:cellUA(S),originalOtherLimitUA:marginAt(S),schedule,
   nextCycles:next?.cycles??null,assumedReference:q.reference!=='common',...current};
  return out;
 }
 const name=k=>labels[k]||'未列明';
 function lines(a){
  if(!a)return [];
  const r=a.best,limit=a.otherUA==null?'未填其余常态电流，仍需测量。':'已列其余常态电流 '+show(a.otherUA)+' µA。';
  const span=a.minOhm==null?'仅增大电阻无法解决。':
   name(a.minBy)+'要求整串标称值至少约 '+show(a.minOhm)+' Ω，'+name(a.maxBy)+(a.maxOhm===0?'未留出可用范围。':'允许至约 '+show(a.maxOhm)+' Ω。');
  const headline=a.state==='fit'?'计入持续漏电后有 '+a.count+' 组 E24 等比候选。':a.state==='grid'?'有可用阻值区间，但 E24 中没有合适的等比组合。':
   a.minOhm==null?'持续漏电已用尽电池电流预算。':'当前的上下限冲突，单改等比阻值无法通过这组检查。';
  const note=a.nextCycles?'只换采样假设时，14 MHz 表内首个可行档位为 '+a.nextCycles+' 周期。':
    a.state==='grid'?'可核对其他系列，再用实际阻值重算。':
    a.state==='conflict'&&a.schedule.length?'只切换表内采样周期仍无合适组合。':'';
  const extra=r?(r.otherLimitUA<0?'即使没有其余常态电流，仍超出 '+show(-r.otherLimitUA)+' µA。':
    '留给其余常态电路合计至多约 '+show(r.otherLimitUA)+' µA。')+limit+
    (a.otherUA!=null?(r.marginUA<0?'还需减少约 ':'尚余约 ')+show(Math.abs(r.marginUA))+' µA。':''):'';
  const top=r?'按满足采样与纯电阻限制的最低电流组合 '+ohms(r.values)+'，电池端该支路上界 '+show(r.loadedUA)+' µA，比纯电阻多 '+show(r.additionalUA)+' µA。'+extra:'';
  const inv=a.inverse?'保持其他条件，至少有一组 E24 可用的总漏电上限约 '+show(a.inverse.maxLeakUA,7)+' µA，对应 '+ohms(a.inverse.values)+'，受'+name(a.inverse.leakBy)+'限制。'+
    (!a.count?'如有依据，可按 '+a.inverse.checkLeakUA+' µA 重新试算。不能据此认定漏电已达标。':''):'仅降低漏电上界至零仍没有合适的 E24 等比组合。';
  const base=a.candidates[0];
  const flip=base?.fits===false&&base.powerFits?'纯电阻第一组未通过持续漏电下的电压复核。':
    base?.powerFits===false?'仅算电阻时的第一组，计入漏电后超出 '+show(-base.marginUA)+' µA。'+
    (base.checkLeakUA==null?'':'若维持这组阻值，抽头总漏电需控制在 '+base.checkLeakUA+' µA 以内。'):'';
  return [headline+note,span,flip,top,inv,'按 '+show(a.highV)+' V、抽头持续吸取 '+show(a.leakUA)+' µA 复核。'+(a.seriesOhm?'另计抽头至输入串阻上界 '+show(a.seriesOhm)+' Ω。':'')+'其余常态电流须排除该支路与已列活动，避免重复相加。'+(a.assumedReference?'假设采样参考与返回端等电位，尚待确认。':'')+(a.upperChecked?'':'未设置输入电压上限。')+'静态误差按保守上界筛选，未计动态采样和断电钳位。'].filter(Boolean);
 }
 return {evaluate,lines,name,text:a=>lines(a).join('')};
})();
if(typeof module!=='undefined')module.exports=Reserve;
