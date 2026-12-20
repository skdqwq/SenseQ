'use strict';
// Shared between the offline worksheet and the CLI. Case providers decide
// whether an action and its causal explanation match the physical fault.
const Field=(()=>{
 const bounds=typeof require==='function'?require('./reading-bounds.js'):ReadingBounds;
 const format='senseq-field/1';
 const categories={
  hit:'同一测点或支路，致因也一致',
  related:'位置有关，致因不一致',
  other:'无关或过于笼统',
  falseAlarm:'由证据否定的异常提示',
  unresolved:'证据不足，尚不能定性'
 };
 const assertions={
  physical:'有真实样机和原始仪表记录',
  withheld:'提供方事先知道根因，分析者在冻结前没有获得答案',
  receipt:'提供方已在揭晓前另存首轮摘要，核对过文件与顺序',
  comparable:'修复前后供电、测量位置、工作阶段和观察边界可比',
  reviewed:'根因持有人已逐项核对测点和致因，并确认结果'
 };
 const labels={
  boundary:'供电、量程、测量位置与休眠阶段',equipment:'仪表、采样率、时长与误差依据',context:'固件版本、温度、负载与外接设备',
  target:'根因涉及的器件、支路或定时设置',cause:'真实根因及确认依据',fix:'实际改动与复测条件',
  evidence:'原始记录的本地存档编号',functionCheck:'必要功能与重复性检查结果'
 };
 const num=(v,what,zero=true)=>{
  if(!Number.isFinite(v)||v<0||v>1e12||!zero&&v===0)throw Error('请核对'+what);
  return v;
 };
 const str=(v,what)=>{
  if(typeof v!=='string'||!v.trim()||v.length>1200)throw Error('请填写'+what+'，每项最多 1200 字');
  return v.trim();
 };
 function evaluate(seal,entry){
  const x=seal?.frozen;
  if(!x||x.format!==format||entry?.format!==format||!seal.sha256||entry.sha256!==seal.sha256||x.id!==entry.id)throw Error('记录与首轮摘要不匹配');
  if(entry.draft)throw Error('草稿不能计分，请在记录页完成复核并导出揭晓结果');
  if(!Array.isArray(x.top)||!x.top.length||x.top.length>3)throw Error('初始候选数量不符');
  const values={};
  for(const [k,v] of Object.entries(labels))values[k]=str(entry[k],v);
  if(!Array.isArray(entry.decisions)||entry.decisions.length!==x.top.length)throw Error('请核对每一项判定');
  const judgments=entry.decisions.map((d,i)=>{
    if(d?.rank!==i+1||typeof d.rating!=='string'||!Object.hasOwn(categories,d.rating))throw Error('第 '+(i+1)+' 项尚未判定');
    const tip=x.top[i];
    if(d.rating==='hit'&&(!tip.actionable||!tip.points?.length))throw Error('仅补充工况、质量检查或无具体测点的提示不能判为命中');
    return {rank:i+1,rating:d.rating,reason:str(d.reason,'第 '+(i+1)+' 项判定理由')};
  });
  const minutes=num(entry.minutes,'用时',false),after=num(entry.afterUA,'修复后整板电流');
  const afterError=num(entry.afterErrorUA,'复测误差');
  if(!['pass','fail','pending'].includes(entry.functional))throw Error('请选择功能复核结论');
  if(!Array.isArray(entry.steps)||!entry.steps.length||entry.steps.length>100)throw Error('需填写 1 至 100 次实际测量记录');
  const checks=entry.steps.map((v,i)=>({
    action:str(v?.action,'第 '+(i+1)+' 次测量位置与操作'),
    reading:str(v.reading,'第 '+(i+1)+' 次读数和单位'),
    single:v.single===true
  }));
  const missing=Object.keys(assertions).filter(k=>entry[k]!==true);
  if(x.practice)missing.unshift('practice');
  if(judgments.some(v=>v.rating==='unresolved'))missing.push('unresolved');
  if(entry.functional==='pending')missing.push('pending');
  const hit=judgments.find(v=>v.rating==='hit');
  const delta=x.beforeUA-after,uncertainty=x.errorUA+afterError;
  const change=bounds.direction(x.beforeUA,after,x.errorUA,afterError);
  const conclusion=entry.comparable!==true?'边界不同，不比较':change>0?'下降超过两次误差之和':change<0?'升高超过两次误差之和':'变化未超过两次误差之和';
  const eligible=missing.length===0;
  return {id:x.id,practice:x.practice,eligible,missing,rank:hit?.rank??null,
    measurements:checks.length,multiChange:checks.filter(x=>!x.single).length,minutes,falseAlarms:judgments.filter(x=>x.rating==='falseAlarm').length,
    beforeUA:x.beforeUA,afterUA:after,afterErrorUA:afterError,deltaUA:delta,uncertaintyUA:uncertainty,
    conclusion,belowBudget:entry.comparable===true&&bounds.budget(after,x.targetUA,afterError)==='within',functional:entry.functional,
    judgments,checks,values};
 }
 function summarize(records){
  const ids=new Set(),inputs=new Set(),rows=[];
  for(const {seal,entry} of records){
    const r=evaluate(seal,entry),key=seal.frozen.inputKey;
   if(ids.has(r.id.toUpperCase())||inputs.has(key))throw Error('重复的样本编号或相同的原始输入。请先合并复测记录');
   ids.add(r.id.toUpperCase());inputs.add(key);
   const {judgments,checks,values,...report}=r;rows.push(report);
  }
  const accepted=rows.filter(r=>r.eligible),hits=accepted.filter(r=>r.rank!==null).length;
  return {rows,supplied:rows.length,practice:rows.filter(q=>q.practice).length,eligible:accepted.length,hits,first:accepted.filter(q=>q.rank===1).length,
   falseAlarms:accepted.reduce((t,r)=>t+r.falseAlarms,0),top3Rate:accepted.length?hits/accepted.length:null};
 }
 return {format,categories,assertions,labels,evaluate,summarize};
})();
if(typeof module!=='undefined')module.exports=Field;
