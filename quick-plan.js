'use strict';
// All suggestions start with the actual schematic and use the full
// loss-floor solver. A suggestion is never saved as a measurement.
const QuickPlan=(()=>{
 const node=typeof module!=='undefined'&&module.exports;
 const F=node?require('./loss-floor.js'):LossFloor;
 const B=node?require('./standby.js'):Standby;
 const port=b=>b.id?{source:b.id}:{from:b.a,ref:b.b};
 function detect(c,env,pf){
  if(pf.lossFloor)return pf.lossFloor;
  if(c.format!=='JLCEDA'||env.lossFloor||env.mux)return null;
  const b=F.choose(c,{},F.contacts(c),pf);
  if(!b||b.a===b.b)return null;
  // Ordinary reports skip zero-loss or unpowered candidates. We can
  // offer an unsaved *port* here, never a voltage or polarity guess.
  try{
   const z=F.inspect(c,{...env,lossFloor:port(b)},pf);
   return z?.listed?{...z,port:b,explicit:false}:null;
  }catch(_){return null}
 }
 function battery(z,pf,env){
  if(!z?.port.id||z.explicit&&Object.keys(env.lossFloor||{}).some(k=>k!=='source')||env.budgetUA!=null||env.standbyPlans?.length>=8)return null;
  if(pf.standbyPlans?.some(t=>t.source===z.port.id))return null;
  return pf.batteries.find(b=>b.id===z.port.id&&!b.short&&!b.uncertain&&Number.isFinite(b.uaPerV)&&b.uaPerV>0)||null;
 }
 function preview(c,env,pf,z,data){
  if(!z)throw Error('请先指定端间条件。');
  const t={...(env.lossFloor||port(z.port))},next={...env,lossFloor:t};
  let basis=pf;
  if(data.probe){
   const p=z.probes[0];
   if(!p||![p.pin,...p.peers].includes(data.pin))throw Error('测点已变化，请重新核对。');
   t.sourceV=z.sourceV;
   t.pins=[...(t.pins||[]),{pin:data.pin,v:data.v}];
   delete t.wholeInput;
  }else if(data.life){
   const b=battery(z,pf,env);
   if(!b)throw Error('请在待机预算中核对电池端口与已有预算。');
   const trial={source:b.id,sourceV:data.sourceV,capacityMAh:data.capacityMAh,days:data.days,usablePct:data.usablePct,tolerancePct:z.tolerancePct};
   next.standbyPlans=[...(env.standbyPlans||[]),trial];
   // Keep one source of truth. Reuse the standby plan's voltage and
   // current so that later edits to the plan also update the floor.
   basis={...pf,standbyPlans:B.scan(next.standbyPlans,pf,next.dividerTrials)};
  }else{
   if(data.goal==null&&data.sourceV==null)throw Error('请填写目标电流或端间电压，至少一项。');
   if(data.goal!=null)next.budgetUA=data.goal;else delete next.budgetUA;
   if(data.sourceV!=null)t.sourceV=data.sourceV;else delete t.sourceV;
   if(data.measured!=null){
    if(!Number.isFinite(data.measured)||data.measured<0||env.measuredUA!=null)throw Error('请在读数面板核对整板电流。');
    next.measuredUA=data.measured;
    delete next.repeatUA;delete next.branchTest;
    delete t.wholeInput;
   }
  }
  const result=F.inspect(c,next,basis);
  if(!result)throw Error('当前条件不足，请核对输入端与参考端。');
  return {next,result};
 }
 function decision(z){
  if(z.state==='missing')return z.limitV==null?'还需端间电压才能计算下限。':F.headline(z);
  if(z.targetUA==null)return '未设目标，仅计算输入下限。';
  if(z.state==='over'){
   const review=z.toleranceReview;
   if(review?.over===false)return '当前公差下超标。未知公差按 ±'+review.trialPct+'% 复算时结论会变，先查实装规格。';
   if(review?.over===true)return '超过目标。未知公差按 ±'+review.trialPct+'% 复算仍超标。';
   return '在所填条件下已超过目标。';
  }
  return z.probes.length?'下限未超标，还需核对 '+z.probes[0].pin+' 的电位。':'下限未超标，整板仍需验证。';
 }
 return {detect,battery,preview,decision};
})();
if(typeof module!=='undefined'&&module.exports)module.exports=QuickPlan;
