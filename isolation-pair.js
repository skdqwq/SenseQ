'use strict';
// Same board and meter range. The two source voltages may differ, but
// both must lie in the stated interval. This only applies to node-to-return
// voltages of a passive network with an independently confirmed open state.
const IsolationPair=(()=>{
 const eps=1e-7;
 const clip=(a,lo,hi)=>Math.min(hi,Math.max(lo,a));
 function parameters(s){
  let zMin=Infinity,zMax=0,nearMin=Infinity,nearMax=-Infinity;
  for(const c of s.curves){
   zMin=Math.min(zMin,c.z);zMax=Math.max(zMax,c.z);
   nearMin=Math.min(nearMin,c.near);nearMax=Math.max(nearMax,c.near);
  }
  return {zMin,zMax,nearMin,nearMax};
 }
 // At the load's own node, V_loaded / V_open = R/(R+Zmeter).
 // The conditioned open band cannot get wider. The second bound
 // accounts for two errors on each reading and independent source drift.
 function plan(t,graph,base,limits,full,skip,threshold){
  const p=graph.points.find(x=>x.kind==='node'&&x.a===t.key&&!skip.includes(x.key));
  if(!p)return null;
  const series=t.mv[p.index],{zMin,nearMin,nearMax}=parameters(series);
  const band=base.mv[p.index],qMin=band.lo/full.lo;
  if(!(qMin>eps&&zMin>0)||Math.abs(nearMin)>eps||Math.abs(nearMax)>eps)return null;
  const e=limits.meterErrorMV+8*eps,ratio=full.lo/full.hi;
  const unpaired=threshold(t,p,base,limits,full);
  const paired=ratio*ratio-2*e*(1+ratio)/(qMin*full.hi);
  const ohms=f=>f<=0?0:zMin*f/(1-f);
  const below=Math.max(unpaired,ohms(paired));
  if(!Number.isFinite(below)||below<0)return null;
  return {site:t.site,key:p.key,red:p.red,black:p.black,unpaired,below,
   reference:{lo:band.lo-limits.meterErrorMV,hi:band.hi+limits.meterErrorMV}};
 }
 // Conditioning on the open reading bounds the common open transfer q.
 // Adding any shunt to return can only lower a node potential (passive
 // maximum principle). Near, far and Z are bounded separately. Z is the
 // resistance at the candidate with the voltmeter already connected. Its
 // extrema occur at resistance corners by Rayleigh monotonicity.
 function prepare(items,base,rules,full,limits,coefficients){
  const records=rules.filter(q=>q.normalMV!==undefined),points=[];
  if(!records.length)return null;
  const byPoint=new Map(),open={...base,mv:base.mv.slice()};
  const error=limits.meterErrorMV;
  for(const r of records){
   const {index,normalMV}=r,prior=base.mv[index],q=coefficients(prior,full);
   if(normalMV<prior.lo-error-eps||normalMV>prior.hi+error+eps)
    throw Error(r.caption+' 的高阻基准超出无额外负载的预计范围。请核对参考端、装配、量程和基准状态。');
   const far={lo:Math.max(0,q.lo,(normalMV-error-2*eps)/full.hi),
              hi:Math.max(0,Math.min(q.hi,(normalMV+error+2*eps)/full.lo))};
   if(far.lo>far.hi)throw Error('无法用该高阻基准约束同板测点。');
   const expected=open.mv[index]={lo:far.lo*full.lo,hi:far.hi*full.hi};
   const before={lo:prior.lo-error-eps,hi:prior.hi+error+eps},after={lo:expected.lo-error-eps,hi:expected.hi+error+eps};
   const within=a=>a.lo<=r.value&&a.hi>=r.value;
   points.push({key:r.key,caption:r.caption,normalMV,value:r.value,before,after,unpairedOpen:within(before),pairedOpen:within(after)});
   const one=new Map();byPoint.set(r,one);
   for(const t of items){
    // A different component only shares ideal supply and return with the
    // probe. Its extra resistor cannot influence this normalized response.
    const related=t.group.points.some(p=>p.index===index);
    const {zMin,zMax,nearMin,nearMax}=parameters(t.mv[index]);
    const lo=related?clip(nearMin-2*eps,0,far.lo):far.lo;
    const hi=related?clip(nearMax+2*eps,0,far.hi):far.hi;
    one.set(t,{lo:0,hi:0,curves:[{near:lo,far:far.lo,z:zMax},{near:hi,far:far.hi,z:zMin}]});
   }
  }
  return {points,open,lookup:(t,r)=>byPoint.get(r)?.get(t)};
 }
 function describe(r,unit){
  const state=r.pairedOpen?'仍与高阻相容。':r.unpairedOpen?'仅看待查值时不能排除高阻，加入同板基准后可以排除。':'待查电压已经在原高阻范围之外。';
  return r.caption+'　高阻基准 '+r.normalMV+' mV，待查 '+r.value+' mV。高阻预测从 '+unit(r.before)+' 收窄至 '+unit(r.after)+'。'+state;
 }
 function guidance(){
  return '仅当同板、同一测点、同一只表和量程，且确认基准时各待查端高阻时使用。两次电源都应在给定区间内，电阻、接线和仪表内阻须保持不变。';
 }
 return {plan,prepare,describe,guidance};
})();
if(typeof module!=='undefined'&&module.exports)module.exports=IsolationPair;
