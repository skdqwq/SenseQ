'use strict';
// An isolated design hypothesis. Never write the proposed values into
// the active analysis or transfer a measured whole-board current.
const ResistorTrial=(()=>{
 const F=typeof require==='function'?require('./loss-floor.js'):LossFloor;
 const finite=Number.isFinite,sorted=a=>[...a].sort((a,b)=>a.localeCompare(b,'en',{numeric:true}));
 const unit=x=>x>=1e6?F.fmt(x/1e6,6)+' MΩ':x>=1e3?F.fmt(x/1e3,6)+' kΩ':F.fmt(x,6)+' Ω';
 const ua=x=>F.down(x,4)+' µA';
 function available(f,env){
  return !!(f?.proof?.length&&f.sourceV>0&&!env.intakePractice&&!Object.keys(env.overrides||{}).length);
 }
 function options(f){
  const items=new Map(f.proof.map(t=>[t.id,t.ohms])),excluded=new Set(f.edits?.excluded.map(t=>t.id));
  const ids=sorted(items.keys()),same=ids.length>1&&ids.length<=18&&new Set(items.values()).size===1;
  const list=ids.map(id=>({ids:[id],ohms:items.get(id),excluded:excluded.has(id)}));
  if(same)list.unshift({ids,ohms:items.get(ids[0]),excluded:false});
  return list;
 }
 function taps(pf,f,replace){
  const out=[];
  for(const d of pf.dividers||[]){
   if(!d.series||!d.split||d.id!==f.port.id||d.positive!==f.port.pa||d.negative!==f.port.pb)continue;
   if(!d.resistors.some(e=>replace.has(e.id)))continue;
   const sum=rows=>rows.reduce((a,e)=>a+(replace.get(e.id)??e.value),0);
   const top=sum(d.resistors.slice(0,d.split)),bottom=sum(d.resistors.slice(d.split));
   const ratio=bottom/(top+bottom),rth=top*ratio;
   if(!(top>0&&bottom>0&&finite(rth)&&finite(ratio)))continue;
   // Nominal, unloaded, relative to the physical battery return. This
   // does not assert that the ADC shares that reference.
   out.push({pin:d.pin,net:d.net,ref:f.port.pb,reference:d.reference,oldV:d.ratio*f.sourceV,newV:ratio*f.sourceV,
    oldOhms:d.rth,newOhms:rth,ratioChanged:Math.abs(ratio-d.ratio)>1e-9});
  }
  return out;
 }
 function compare(c,pf,env,request){
  const f=pf.lossFloor;
  if(!available(f,env))throw Error('试改阻值需要明确供电及参与损耗的实装电阻，请先核对工况，撤销临时改值。');
  if(!request||typeof request!=='object'||Array.isArray(request)||Object.keys(request).some(k=>!['ids','ohms','samePins'].includes(k)))throw Error('请核对试算位号与目标阻值。');
  const {ids,ohms,samePins=false}=request;
  if(!Array.isArray(ids)||!ids.length||ids.length>18||ids.some(x=>typeof x!=='string'||!x.trim())||new Set(ids).size!==ids.length)
   throw Error('每次试算 1 至 18 个不同的电阻位号。');
  if(typeof samePins!=='boolean'||samePins&&!f.pins.length)throw Error('只有已填电位时才能额外假设试改后电位保持不变。');
  if(!finite(ohms)||ohms<.001||ohms>1e12)throw Error('请填 0.001 Ω 至 1 TΩ 的新阻值。短接和移除不在此试算范围内。');
  const old=new Map(f.proof.map(t=>[t.id,t.ohms]));
  if(ids.some(id=>!old.has(id)))throw Error('试算位号须来自当前损耗凭据，不能包含未建模或未装配的电阻。');
  if(new Set(ids.map(id=>old.get(id))).size!==1)throw Error('多只同改时原阻值需相同，请分别核算。');
  const beforeOhms=old.get(ids[0]);
  if(beforeOhms===ohms)throw Error('新阻值与原阻值相同。');
  const replace=new Map(ids.map(id=>[id,ohms])),found=new Set();
  const elements=c.elements.map(e=>{
   if(!replace.has(e.id))return e;
   if(e.type!=='R'||e.externalLoad||found.has(e.id)||beforeOhms!==e.value)throw Error('试算目标不是唯一的实装电阻。');
   found.add(e.id);return {...e,value:ohms};
  });
  if(found.size!==ids.length)throw Error('试算位号与当前网表不一致。');
  const b=f.port,t={...(b.id?{source:b.id}:{from:b.a,ref:b.b}),sourceV:f.sourceV,sourceErrorMV:f.sourceErrorMV,
   tolerancePct:f.tolerancePct,pinErrorMV:f.pinErrorMV};
  if(samePins)t.pins=f.pins.map(({pin,v,errorMV})=>({pin,v,errorMV}));
  const after=F.inspect({...c,elements},{lossFloor:t,budgetUA:env.budgetUA},pf);
  if(!after||after.targetUA!==f.targetUA)throw Error('目标或供电边界已改变，无法对照。');
  return {ids:sorted(ids),beforeOhms,ohms,samePins,pinsOmitted:!!f.pins.length&&!samePins,baseUA:f.baseUA,
   beforeUA:samePins?f.floorUA:f.baseUA,afterUA:after.floorUA,targetUA:f.targetUA,state:after.state,sourceV:f.sourceV,
   horizon:after.horizon,review:after.toleranceReview,dividers:taps(pf,f,replace),
   held:samePins?t.pins:[],ref:f.port.pb,proof:after.proof.map(e=>e.id)};
 }
 function outcome(q){
  if(q.targetUA==null)return '未设目标，以下只比较下限。';
  if(q.state==='over')return q.review?.over===false?'按当前公差仍超标，放宽未知项公差后需重新判断。':'按当前公差，试改后仍超标。';
  if(q.pinsOmitted&&q.beforeUA===q.afterUA)return '放开测点后，前后下限相同。改值后请重新测量。';
  return '试改后下限未超标，仍需验证整板。';
 }
 const note='仅按原公差和同一供电范围比较电阻发热下限。差值不能当作实测节电量。原图未改动，需复核采样、漏电、时序和其他负载。';
 function conditions(q){
  if(q.samePins)return '附加假设　改后 '+q.held.map(p=>p.pin+' '+F.fmt(p.v,6)+' V ±'+p.errorMV+' mV').join('、')+'（相对 '+q.ref+'）仍成立。未使用整板读数。';
  return q.pinsOmitted?'两边均放开中间引脚电位，旧读数未带入试改。':'仅比较固定接线，未使用整板读数。';
 }
 function tapText(d){
  return d.pin+' · '+d.net+' 相对 '+d.ref+' 的标称空载分压 '+F.fmt(d.oldV,6)+' V → '+F.fmt(d.newV,6)+' V，等效源阻抗 '+unit(d.oldOhms)+' → '+unit(d.newOhms)+'。'+
   (d.ratioChanged?'分压比已改变，请核对测量量程和换算。':'标称分压比不变，仍需核对源阻抗。')+'请另核对采样参考地。';
 }
 function lines(q){
  return [q.ids.join('、')+'　'+unit(q.beforeOhms)+' → '+unit(q.ohms)+'。'+conditions(q),
   '输入电流下限 '+ua(q.beforeUA)+' → '+ua(q.afterUA)+'。'+outcome(q),
   ...q.dividers.map(tapText),note];
 }
 function changed(prev,next){
  if(!prev.resistorTrial||JSON.stringify(prev.resistorTrial)!==JSON.stringify(next.resistorTrial))return false;
  return ['lossFloor','budgetUA','standbyPlans','overrides','resTol','rails','ground','mux'].some(k=>JSON.stringify(prev[k])!==JSON.stringify(next[k]));
 }
 return {available,compare,options,unit,lines,conditions,outcome,tapText,note,changed};
})();
if(typeof module!=='undefined'&&module.exports)module.exports=ResistorTrial;
