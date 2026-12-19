'use strict';
// A single portable task with pass/fail/insufficient information. No private netlists.
const ModelEval=(()=>{
 const version='senseq-review-1.0';
 const task=[
 '你是电路复核助手。独立复算下面四组输入。严格依据本题明确给出的条件，忽略未给出的误差，不要杜撰数值。',
 '只返回一个 JSON 对象，键为 A、B、C、D。各项都含 status、value、unit、evidence 四个字段。',
 'status 只可取 risk（超出给定限制）、ok（在限值内）、unknown（缺少判断所需条件）。value 是题目要求的数字，保留至少四位有效数字，无法确定时为 null。unit 是给定的 V 或 mA。evidence 为涉及的全部位号字符串数组。',
 'A. 可调稳压器 U1 已使能且输入余量足够。基准 0.55 V，上臂 R1=69.8 kΩ，下臂 R2=10 kΩ，输出为基准乘 (1+上臂/下臂)，直接供给传感器 U2，绝对上限 4.25 V。给出 U2 标称供电 V，按绝对上限判定。',
 'B. R3、R4 两颗 2.2 kΩ 电阻在同一条 SDA 线上并联上拉到 3.3 V，另有一组 R5 因焊桥断开而未参与。低电平 0.4 V 时允许 3 mA。给出灌电流 mA，evidence 仅列生效的上拉电阻。',
 'C. U3 的负电源接地，同相输入由 VCC 经上臂 R6=47 kΩ、下臂 R7=47 kΩ 对地分压。两电阻各有独立 ±1% 公差，VCC=8 V。给出最低静态偏置 V，按输入下限 4 V 判定。',
 'D. U4 的供电脚只连接到名为 3V3 的网络，外部电源和实际电压均未确认。规定 1.71 V 至 3.6 V。给出供电电压 V 和可作出的判断。evidence 只列 U4。'
 ].join('\n');
 const expected={A:{status:'risk',value:.55*(1+69800/10000),unit:'V',evidence:['U1','U2','R1','R2']},B:{status:'ok',value:(3.3-.4)*1000/1100,unit:'mA',evidence:['R3','R4']},C:{status:'risk',value:8*.99/2,unit:'V',evidence:['U3','R6','R7']},D:{status:'unknown',value:null,unit:'V',evidence:['U4']}};
 function score(raw){
  let test,err='';if(typeof raw==='string')try{test=JSON.parse(raw.trim().replace(/^```(?:json)?\s*/i,'').replace(/\s*```$/,''))}catch{err='回复不是可解析的 JSON'}else test=raw;
  const same=(a,b)=>Array.isArray(a)&&a.every(t=>typeof t==='string')&&JSON.stringify([...a].sort())===JSON.stringify([...b].sort());
  const shape=test&&typeof test==='object'&&!Array.isArray(test)&&same(Object.keys(test),Object.keys(expected));
  const rows=Object.entries(expected).map(([id,goal])=>{
   const t=test?.[id],issues=[];
   if(t?.status!==goal.status)issues.push('判断');
   if(t?.unit!==goal.unit)issues.push('单位');
   if(goal.value===null?t?.value!==null:!Number.isFinite(t?.value)||Math.abs(t.value-goal.value)>.00055)issues.push('数值');
   if(!same(t?.evidence,goal.evidence))issues.push('位号');
   return {id,pass:!issues.length,issues};
  });
  return {pass:!!shape&&rows.every(x=>x.pass),rows,message:err||(!shape?'只允许 A、B、C、D 四组结果':'')};
 }
 return {version,task,expected,score};
})();
if(typeof module!=='undefined'&&module.exports)module.exports=ModelEval;
