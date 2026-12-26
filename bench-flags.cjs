'use strict';
const fs=require('node:fs'),path=require('node:path');
const B=require('./bench'),V=require('./scope-voltage'),T=require('./triage');
const help='--pad-snapshot 焊盘核验.json 板号 指定一份对应硬件版本的焊盘快照，逐脚核对后启用定位。\n--instrument scope|dmm|logic|power 选择万用表配示波器、仅万用表、配逻辑分析仪或配功耗分析仪。\n--bench-at 测流座输出脚 下游电压V 明确电流表位置，例如 --bench-at J2.2 3.3。\n--scope-csv 双通道.csv CH1位号.脚号 CH2位号.脚号 [--scope-representative] 用开关负载电阻的对地电压测量支路。两路必须有共同时间轴和明确单位。最后一个开关确认同工况且已覆盖完整周期。';
function consume(args,i,opt){
  const k=args[i],n=new Map([['--pad-snapshot',2],['--instrument',1],['--bench-at',2],['--scope-csv',3],['--scope-representative',0]]).get(k);
  if(n==null)return null;
  const key=k.slice(2),v=args.slice(i+1,i+n+1);
  if(Object.hasOwn(opt,key)||v.length!==n||v.some(t=>!t.trim()||t.startsWith('--')))throw Error(k+' 需要 '+n+' 个参数且只能使用一次。');
  opt[key]=n?v:true;return i+n;
}
function configure(o,conf,intake,raw,pack){
  const pin=o['bench-at'],csv=o['scope-csv'],confirm=o['scope-representative'];
  if(!pin&&!csv&&!o.instrument&&!confirm&&!o['pad-snapshot'])return;
  if(intake||o.freeze||conf.mux)throw Error('测流选项不用于交样包、首轮封存或多板组合。');
  if(confirm&&!csv)throw Error('--scope-representative 需配合 --scope-csv。');
  if(o.instrument){
    if(!Object.hasOwn(B.labels,o.instrument[0]))throw Error('--instrument 应为 scope、dmm、logic 或 power。');
    conf.instrument=o.instrument[0];
  }
  if(csv&&(conf.instrument&&conf.instrument!=='scope'||o.current||o.observations||Object.keys(conf.overrides||{}).length))throw Error('请单独导入示波器双通道记录，移除临时改值、电流波形及历史读数，选用 scope。');
  if(pin){
    const c=require('./analysis').run(raw,{...conf,meterNet:undefined},pack).analysis.circuit;
    const next=B.atMeter(c,conf,pin[0],Number(pin[1]));
    if(conf.meterNet&&conf.meterNet!==next.meterNet||Object.hasOwn(conf.sleep||{},next.meterNet)&&conf.sleep[next.meterNet]!==next.sleep[next.meterNet])
      throw Error('测流口或下游电压与给定工况冲突，请核对接表位置。');
    Object.assign(conf,next);
  }
}
function capture(opt,result,env,book){
  if(!opt['scope-csv'])return;
  const [file,ch1,ch2]=opt['scope-csv'],p=T.run(result,env);
  if(p.restricted||p.lossCheck?.state==='conflict')throw Error('请先复核供电限制和测量端。');
  const matches=p.items.filter(t=>t.kind==='path'&&t.model.grounded&&[ch1,ch2].includes(t.model.red)&&
    [t.model.gate,...t.model.alternatives].includes(t.model.red===ch1?ch2:ch1));
  if(matches.length!==1||ch1===ch2)throw Error('需要唯一对应的控制脚和对地负载测点，请先确认电源及下游电压并按排查单提供 CH1、CH2 位置。');
  const t=matches[0],m=t.model,gatePoint=m.red===ch1?ch2:ch1;
  if(fs.statSync(file).size>V.maxBytes)throw Error('示波器文件不可超过 32 MiB。');
  const a=V.parse(fs.readFileSync(file,'utf8'),ch1===gatePoint?'CH1':'CH2',path.basename(file));
  const representative=!!opt['scope-representative'];
  book.lab=a.synthetic;
  book.records.push(T.makeRecord(p,t,{origin:a.synthetic?'simulation':'entered',pathSample:{capture:a,representative,method:'scope',gatePoint},
    u0:a.meanV,i0:a.synthetic?null:p.measured,sameBoundary:representative&&!a.synthetic}));
}
function layout(option,c){
  const [file,id]=option;
  if(fs.statSync(file).size>8*1024*1024)throw Error('焊盘快照限 8 MiB。');
  const doc=JSON.parse(fs.readFileSync(file,'utf8').replace(/^\uFEFF/,''));
  const rows=Array.isArray(doc?.boards)?doc.boards.filter(t=>t&&t.id===id):[];
  if(rows.length!==1)throw Error('请在快照中指定唯一板号。');
  const valid=require('./probe-map').compare(c,rows[0].pcb);
  if(!valid.ok)throw Error(valid.reason);
  const {name,matched,parts,pads}=valid;
  return {name,matched,parts,pads,drc:{state:'passed',total:0,failed:0},ratlines:0};
}
module.exports={help,consume,configure,capture,layout};
