'use strict';
// Shortcuts for a design trial without a handwritten JSON config.
const single=['--target-ua','--measured-ua','--source-v','--power-port','--r-tol-pct','--source-error-mv','--pin-error-mv','--current-error-ua'];
function consume(rest,i,opt){
 const q=rest[i],n=q==='--whole-input'?0:q==='--port-nets'||q==='--pin-v'?2:single.includes(q)?1:null;
 if(n===null)return null;
 const fields=opt.floor??={},values=rest.slice(i+1,i+1+n);
 if(values.length!==n||values.some(v=>!v.trim()||v.startsWith('--')))throw Error(q+' 需要 '+n+' 项条件');
 if(q==='--pin-v')(fields[q]??=[]).push(values);
 else if(Object.hasOwn(fields,q))throw Error('请勿重复指定 '+q);
 else fields[q]=n===0?true:n===1?values[0]:values;
 return i+n;
}
function number(s){
 if(!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(s)||!Number.isFinite(+s))throw Error('功耗条件需填写有限十进制数');
 return +s;
}
function apply(conf,flags,intake){
 if(!flags)return;
 if(intake)throw Error('交样包已包含测量条件，不能加入额外的功耗条件');
 const t={};
 for(const [q,v] of Object.entries(flags)){
  const dest={'--target-ua':'budgetUA','--measured-ua':'measuredUA','--current-error-ua':'errorUA'}[q];
  if(dest){
   if(Object.hasOwn(conf,dest))throw Error('工况已设置 '+dest+'，不能再传 '+q);
   conf[dest]=number(v);
  }else if(q==='--power-port')t.source=v;
  else if(q==='--port-nets')[t.from,t.ref]=v;
  else if(q==='--whole-input')t.wholeInput=true;
  else if(q==='--pin-v')t.pins=v.map(([pin,x])=>({pin,v:number(x)}));
  else t[{'--source-v':'sourceV','--r-tol-pct':'tolerancePct','--source-error-mv':'sourceErrorMV','--pin-error-mv':'pinErrorMV'}[q]]=number(v);
 }
 if(Object.keys(t).length){
  if(Object.hasOwn(conf,'lossFloor'))throw Error('请勿同时用命令行和 lossFloor 工况设置电阻损耗核对。');
  conf.lossFloor=t;
 }
}
const help='node senseq.cjs 输入.enet 输出.html --target-ua 20 [--measured-ua 300] [--source-v 3.7] [--power-port BAT1 | --port-nets 正端 参考端] [--pin-v 位号.脚号 电位V] [--markdown]\n--pin-v 可重复，电位相对同一参考端。--source-error-mv 5、--pin-error-mv 2、--r-tol-pct 1、--current-error-ua 2 是默认试算值。\n--whole-input 仅用于已核实的唯一恒压输入、无储能净释放且读数覆盖所有负载的同一稳态。须明示端口和电压，才能对照整板读数。';
module.exports={consume,apply,help};
