'use strict';
// Shortcuts for a design trial without a handwritten JSON config.
const single=['--target-ua','--measured-ua','--source-v','--power-port','--r-tol-pct','--source-error-mv','--pin-error-mv','--current-error-ua'];
function consume(rest,i,opt){
 const q=rest[i];
 if(q==='--try-r'){
  const [names,amount]=rest.slice(i+1,i+3);
  if(opt.resistorTrial||!names||!amount||names.startsWith('--')||amount.startsWith('--'))throw Error('--try-r 需要一组位号和一个阻值，只能指定一次');
  opt.resistorTrial={ids:names.split(',').map(s=>s.trim()),ohms:units.parse(amount,'ohm','试改阻值')};
  return i+2;
 }
 if(q==='--assume-same-pins'){
  if(opt.samePins)throw Error('请勿重复指定 --assume-same-pins');
  opt.samePins=true;return i;
 }
 const n=q==='--whole-input'?0:q==='--port-nets'||q==='--pin-v'?2:single.includes(q)?1:null;
 if(n===null)return null;
 const fields=opt.floor??={},values=rest.slice(i+1,i+1+n);
 if(values.length!==n||values.some(v=>!v.trim()||v.startsWith('--')))throw Error(q+' 需要 '+n+' 项条件');
 if(q==='--pin-v')(fields[q]??=[]).push(values);
 else if(Object.hasOwn(fields,q))throw Error('请勿重复指定 '+q);
 else fields[q]=n===0?true:n===1?values[0]:values;
 return i+n;
}
const units=require('./desk-units.js');
function number(s,unit){return units.parse(s,unit,'功耗条件')}
function apply(conf,flags,intake){
 if(!flags)return;
 if(intake)throw Error('交样包已包含测量条件，不能加入额外的功耗条件');
 const t={};
 for(const [q,v] of Object.entries(flags)){
  const dest={'--target-ua':'budgetUA','--measured-ua':'measuredUA','--current-error-ua':'errorUA'}[q];
  if(dest){
   if(Object.hasOwn(conf,dest))throw Error('工况已设置 '+dest+'，不能再传 '+q);
   conf[dest]=number(v,'uA');
  }else if(q==='--power-port')t.source=v;
  else if(q==='--port-nets')[t.from,t.ref]=v;
  else if(q==='--whole-input')t.wholeInput=true;
  else if(q==='--pin-v')t.pins=v.map(([pin,x])=>({pin,v:number(x,'V')}));
  else t[{'--source-v':'sourceV','--r-tol-pct':'tolerancePct','--source-error-mv':'sourceErrorMV','--pin-error-mv':'pinErrorMV'}[q]]=number(v,q==='--source-v'?'V':q==='--r-tol-pct'?'pct':'mV');
 }
 if(Object.keys(t).length){
  if(Object.hasOwn(conf,'lossFloor'))throw Error('请勿同时用命令行和 lossFloor 工况设置电阻损耗核对。');
  conf.lossFloor=t;
 }
}
function trial(conf,opt,intake){
 if(opt.samePins&&!opt.resistorTrial)throw Error('--assume-same-pins 需配合 --try-r');
 if(!opt.resistorTrial)return;
 if(intake||opt.freeze||opt['compare-design']||opt['try-budget']||opt['try-divider'])throw Error('--try-r 单独用于试改阻值，不与交样或其他改版对比合用');
 if(conf.resistorTrial!==undefined)throw Error('试改阻值已在工况中指定');
 conf.resistorTrial={...opt.resistorTrial,samePins:!!opt.samePins};
}
const help='node senseq.cjs 输入.enet 输出.html --target-ua 20 [--measured-ua 300] [--source-v 3.7] [--power-port BAT1 | --port-nets 正端 参考端] [--pin-v 位号.脚号 电位V] [--markdown]\n数值可附单位，如 --target-ua 0.15mA --source-v 3300mV --pin-v TP3.1 642mV。--pin-v 可重复，电位相对同一参考端。--source-error-mv 5、--pin-error-mv 2、--r-tol-pct 1、--current-error-ua 2 是默认试算值。\n--try-r R2 22k 或 --try-r R1,R2 4.7k 仅试改同值电阻。默认不迁移测点电位。--assume-same-pins 另作电位不变假设。\n--whole-input 仅用于已核实的唯一恒压输入、无储能净释放且读数覆盖所有负载的同一稳态。须明示端口和电压，才能对照整板读数。';
module.exports={consume,apply,trial,help};
