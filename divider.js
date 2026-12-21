'use strict';
// Divider-only DC analysis. ADC clock, leakage, reference and pin mode are not inferred.
const Divider=(()=>{
 const node=typeof require==='function',R=node?require('./engine.js'):Review,N=node?require('./network.js'):Network;
 const finite=Number.isFinite,pin=(u,p)=>u.id+'.'+p.no,fmt=(x,n=3)=>finite(x)?String(+x.toFixed(n)):'—';
 const ref={label:'STM32F103x8/xB · DS5319 Rev 20，第 75 页表 48',
  url:'https://www.st.com/resource/en/datasheet/stm32f103c8.pdf#page=75',
  clockMHz:14,samples:[[1.5,400],[7.5,5900],[13.5,11400],[28.5,25200],[41.5,37200],[55.5,50000]]};
 const cycles=r=>ref.samples.find(t=>t[1]>=r)?.[0]??null;
 const standard=[10,11,12,13,15,16,18,20,22,24,27,30,33,36,39,43,47,51,56,62,68,75,82,91];
 const values=Array.from({length:8},(_,i)=>standard.map(v=>+(v*Math.pow(10,i-1)).toPrecision(8))).flat().filter(v=>v<=1e7);
 const canonical=new Map(values.map(v=>[v.toPrecision(9),v]));
 function terminal(u,p,src,zero){
   const model=String(u.part||u.mpn||u.properties?.DeviceName||'').trim().slice(0,110);
   const signal=String(p.name||'').trim().toUpperCase().replace(/\s+/g,'');
   const pinAlias=signal.split(/[\/,;:|()]/g);
   const family=/^STM32F103C[8B](?:[A-Z]\d[A-Z0-9]*)?(?:$|[-_ ]|[^\x00-\x7f])/i.test(model);
   const stm=family&&pinAlias.some(z=>/^(?:PA[0-7]|PB[01]|ADC(?:1|2|12)_IN[0-9])$/.test(z));
   const adc=stm||pinAlias.some(v=>/^(?:AN|AIN|ADC)(?:[_\d]*IN)?_?\d*$/.test(v));
   const groundPins=u.pins.filter(v=>/^(?:[ADPV]?GND|VSSA?)(?:_?\d+)?$/i.test(v.name));
   const candidates=groundPins.filter(v=>/^(?:VSSA|AGND)\d*$/i.test(v.name));
   const selected=candidates.length?candidates:groundPins;
   const grounds=[...new Set(selected.map(v=>v.net).filter(Boolean))];
   const unknown=!grounds.length||selected.some(v=>!v.net);
   const linked=grounds.every(g=>zero.find(g)===zero.find(src.b));
   return {pin:pin(u,p),name:p.name,model,adc,stm,grounds,reference:unknown?'unknown':linked?'common':'separate'};
 }
 function inspect(b,edges,at){
   const list=[];
   if(!b.uaPerV||!b.taps.length||!b.inferred||b.a===b.b)return list;
   const byId=new Map(edges.map(e=>[e.id,e])),zero=N.union();
   for(const e of edges)if(e.value===0)zero.link(e.a,e.b);
   const nets=[...new Set(edges.flatMap(e=>[e.a,e.b]))];
   // Other rails often share the return. Ignore dead ends at a battery terminal
   // only if the full graph carries exactly the same current as the string.
   const internal=b.path.filter((n,i)=>i%2===0&&i>0&&i<b.path.length-1);
   const pathEdges=new Set(b.via),inSeries=new Set(internal);
   const chain=b.via.every(id=>byId.get(id)?.value>0)&&
    !edges.some(e=>!pathEdges.has(e.id)&&(inSeries.has(e.a)||inSeries.has(e.b)))&&
    Math.abs(b.via.reduce((s,id)=>s+byId.get(id).value,0)-b.ohm)<b.ohm*1e-8;
   for(const tap of b.taps){
    if(tap.fraction<=1e-10||tap.fraction>=1-1e-10||list.length>=10)continue;
    const conn=at.get(tap.net)||[];
    const ports=conn.filter(({u})=>u.kind!=='R'&&u.kind!=='C').map(({u,p})=>terminal(u,p,b,zero));
    if(!ports.length)continue;
    ports.sort((x,y)=>Number(y.stm)-Number(x.stm)||Number(y.adc)-Number(x.adc)||x.pin.localeCompare(y.pin,'en'));
    const pos=b.path.findIndex((n,i)=>i%2===0&&n===tap.net);
    const split=pos>0&&pos<b.path.length-1?pos/2:0;
    const resistors=chain&&split?b.via.map(id=>{
     const e=byId.get(id);
     return {id,value:e.value,tol:finite(e.tol)?e.tol:null};
    }):[];
    const top=resistors.slice(0,split).reduce((s,q)=>s+q.value,0);
    const bottom=resistors.slice(split).reduce((s,q)=>s+q.value,0);
    let rth=top>0&&bottom>0?top*bottom/(top+bottom):null;
    // Independent 1 V test at the tap with both supply terminals at zero.
    // Reconcile a simple string with the nodal solution; bridges use the latter exclusively.
    if(nets.length<=100&&edges.length<=180){
     const test=N.solve({nodes:nets,ground:b.b,rails:{[b.a]:0,[tap.net]:1},elements:edges});
     const ua=test.railCurrent[tap.net],total=ua+(test.railCurrent[b.a]||0)+(test.railCurrent[b.b]||0);
     if(test.errors.length||!(ua>0&&finite(ua)&&finite(1/ua))||Math.abs(total)>Math.max(ua*1e-7,1e-13))continue;
     if(rth&&Math.abs(rth-1/ua)>rth*1e-7)continue;
     rth??=1/ua;
    }
    if(!(rth>0&&finite(rth)))continue;
    const nodes=chain?internal:[tap.net];
    const capacitors=[...new Set(nodes.flatMap(n=>(at.get(n)||[]).filter(t=>t.u.kind==='C').map(t=>t.u.id)))];
    const unknownR=[...new Set(nodes.flatMap(n=>(at.get(n)||[]).filter(t=>t.u.kind==='R'&&!byId.has(t.u.id)).map(t=>t.u.id)))];
    const otherTaps=b.taps.filter(t=>t.net!==tap.net&&t.fraction>1e-10&&t.fraction<1-1e-10).map(t=>t.net);
    const port=ports[0];
    list.push({id:b.id,positive:b.pa,negative:b.pb,returnNet:b.b,net:tap.net,pins:ports.slice(0,24),pin:port.pin,reference:port.reference,grounds:port.grounds,
      stm:port.stm,adc:port.adc,capacitors,unknownR,otherTaps,series:resistors.length>=2&&resistors.length<=12&&!otherTaps.length&&!unknownR.length,
      ratio:tap.fraction,ohm:b.ohm,rth,uaPerV:b.uaPerV,top:top||null,bottom:bottom||null,split,resistors,
      exampleCycles:port.stm?cycles(rth):null});
   }
   return list;
 }
 function describe(q){
  const g=q.reference==='separate'?'采样侧候选参考 '+q.grounds.join('、')+' 与分压返回 '+q.returnNet+' 在网表中未证实等电位。':
    q.reference==='unknown'?'无法从引脚确认采样参考地。':'返回路径按同网或已装零欧连接。';
  return q.pin+'（'+q.net+'）相对 '+q.returnNet+' 的空载分压比 '+fmt(q.ratio*100,4)+'%，戴维南等效源阻抗 '+R.ohms(q.rth)+'。'+g+
   (q.capacitors.length?'中间节点含电容 '+q.capacitors.join('、')+'，需另算动态建立过程。':'')+
   (q.unknownR.length?'未纳入阻值的电阻 '+q.unknownR.join('、')+'，需补齐信息。':'')+
   (q.series?'':'该支路含分支、其他分压节点或超过 12 只电阻，不自动推荐改值。');
 }
 function number(value,label,min,max,zero=false){
   if(!finite(value)||(zero?value<min:value<=min)||value>max)throw Error(label+'需为'+(zero?'不小于 ':'大于 ')+min+' 且不超过 '+max+' 的数值。');
   if(value!==0&&value<1e-12)throw Error(label+'过小，请检查单位和指数');
   return value;
 }
 // E24 grid shared by both the unloaded and continuously loaded cases.
 // A rounded key is only an index. Confirm the ratio before accepting it.
 function* scaled(q){
  for(const first of values){
   const factor=first/q.resistors[0].value;
   if(q.resistors.every(e=>{
    const x=factor*e.value,member=canonical.get(x.toPrecision(9));
    return member!=null&&Math.abs(x-member)<=64*Number.EPSILON*member;
   }))yield factor;
  }
 }
 function compute(q,v){
   if(v.sameReference!=null&&typeof v.sameReference!=='boolean')throw Error('同参考假设只接受 true 或 false');
   const voltage=number(v.sourceV,'计算电压',0,100);
   const peak=v.highV==null?voltage:number(v.highV,'最高电压',0,100);
   if(peak<voltage)throw Error('最高电压不能低于计算电压');
   const series=v.seriesOhm==null?0:number(v.seriesOhm,'额外串联电阻上界 (Ω)',0,1e10,true);
   const maxLimit=v.maxSourceOhm==null?null:number(v.maxSourceOhm,'允许源阻抗 (Ω)',0,1e10);
   let limit=maxLimit;
   if(v.stmCycles!=null){
    if(!q.stm)throw Error('当前器件或引脚不符合所选 STM32F103 资料范围');
    const match=ref.samples.find(([c])=>c===v.stmCycles);
    if(!match||maxLimit!==null)throw Error('请选表内采样周期，或单独使用自定义阻抗上限');
    limit=match[1];
   }
   const tol=v.tolerancePct==null?null:number(v.tolerancePct,'电阻公差 (%)',0,50,true);
   const leakage=v.leakUA==null?null:number(v.leakUA,'总漏电上界 (µA)',0,1e6,true);
   const budget=v.budgetUA==null?null:number(v.budgetUA,'分压支路预算 (µA)',0,1e8);
   const maxError=v.maxErrorMV==null?null:number(v.maxErrorMV,'分压误差上限 (mV)',0,1e5);
   const range=v.maxInputV==null?null:number(v.maxInputV,'采样输入上限 (V)',0,100);
   if((maxError!==null||range!==null)&&(leakage===null||tol===null||!q.series))throw Error('核对输入范围和分压误差需要单一分压串、电阻公差及总漏电上界');
   const limits={seriesOhm:series,sourceV:voltage,highV:peak,maxSourceOhm:limit,stmCycles:v.stmCycles??null,tolerancePct:tol,leakUA:leakage,budgetUA:budget,maxErrorMV:maxError,maxInputV:range};
   const reference=q.reference==='common'||v.sameReference===true;
   const caution=[];
   if(q.stm&&/(?:board|module|[-_ ]card|核心板|模块|开发板)/i.test(q.pins[0]?.model||''))caution.push('器件标注疑似板卡。图中端点可能是排针，需确认板内走线、串阻、并联器件和实际芯片。'+(v.seriesOhm==null?'暂未计板内串阻。':''));
   if(series>0)caution.push('按抽头至 ADC 输入另有串阻上界 '+R.ohms(series)+' 试算。保守假设全部漏电流过它，未把此电阻串入分压上下臂。');
   if(q.reference!=='common')caution.push(reference?'按所选工况假设采样参考与分压返回等电位，仍需实物确认。':'参考地未确认。保留相对分压返回端的估算，不筛选 ADC 改值。');
   if(q.capacitors.length)caution.push('中间节点含电容，未模拟采样间隔与动态恢复，暂停改值。');
   if(q.pins.length>1)caution.push('该点还接有 '+q.pins.slice(1).map(t=>t.pin).join('、')+'。核对外接负载、漏电及钳位状态。');
   if(q.unknownR.length)caution.push('存在未计入的电阻。以下只反映已知网络。');
   if(q.resistors.some(e=>e.tol!=null&&tol!=null&&e.tol>tol))caution.push('输入公差比网表标注更严，须核对原件与拟用料的实际等级。');
   if(tol===null)caution.push('没有填写公差，仅计算标称值。');
   if(leakage===null)caution.push('没有输入总漏电上界，未计算引脚及外接设备的静态误差。');
   if(range==null&&tol!=null&&q.series&&leakage!=null)caution.push('已按单电源采样检查 0 V 下限。未提供输入电压上限。');
   if(limit===null)caution.push('未提供允许源阻抗，不筛选阻值。');
   if(q.stm&&v.stmCycles!=null)caution.push('仅按 14 MHz ADC 时钟和所选采样时间比较表 48。引脚复用、板上串联阻抗及固件设置需确认。');
   if(!q.series)caution.push('仅单一电阻串可等比例改值。');
   const order=q.resistors.map(t=>t.id);
   const attempt=factor=>{
    const ohm=q.ohm*factor,rth=q.rth*factor,nominalUA=voltage*1e6/ohm;
    const sourceOhm=rth+series,dividerMax=tol==null?null:rth*(1+tol/100);
    const rthMax=tol==null?null:dividerMax+series;
    const highUA=peak*1e6/ohm/(1-(tol||0)/100);
    const leakMV=leakage==null?null:leakage*(rthMax??sourceOhm)/1000;
    let minRatio=null,maxRatio=null,errorMV=null,maxV=null,minV=null;
    if(q.series&&tol!=null){
     const t=tol/100,a=q.top,b=q.bottom;
     minRatio=b*(1-t)/(a*(1+t)+b*(1-t));
     maxRatio=b*(1+t)/(a*(1-t)+b*(1+t));
     if(leakMV!=null){
      errorMV=1000*peak*Math.max(maxRatio-q.ratio,q.ratio-minRatio,0)+leakMV;
      minV=voltage*minRatio-leakMV/1000;maxV=peak*maxRatio+leakMV/1000;
     }
    }
    const misses=[];
    if(limit!=null&&(rthMax??sourceOhm)>limit*(1+1e-10))misses.push('源阻抗');
    if(budget!=null&&highUA>budget*(1+1e-10))misses.push('支路电流');
    if(maxError!=null&&errorMV>maxError*(1+1e-10))misses.push('静态误差');
    if(reference&&minV!=null&&(minV< -voltage*minRatio*1e-10||range!=null&&maxV>range*(1+1e-10)))misses.push('输入范围');
    for(const n of [ohm,rth,nominalUA,rthMax,highUA,leakMV,minRatio,maxRatio,errorMV,maxV,minV,nominalUA*.72])if(n!=null&&!finite(n))throw Error('分压计算超出范围，请核对输入');
    // Series impedance is an upper bound outside the divider. Its DC drop
    // can consume error allowance before the sample-time limit is reached.
    let extension=null;
    if(dividerMax!=null&&limit!=null&&q.series&&reference&&leakage!=null){
     const caps=[['源阻抗',limit-dividerMax]];
     const cap=(name,mv)=>{
      if(leakage>0)caps.push([name,1000*mv/leakage-dividerMax]);
      else if(mv<0)caps.push([name,-1]);
     };
     if(maxError!=null)cap('静态误差',maxError-1000*peak*Math.max(maxRatio-q.ratio,q.ratio-minRatio,0));
     cap('输入下限',voltage*minRatio*1000);
     if(range!=null)cap('输入上限',(range-peak*maxRatio)*1000);
     const [kind,ohms]=caps.sort((a,b)=>a[1]-b[1])[0];
     extension={kind,maxOhm:ohms>=0?ohms:null,roomOhm:ohms>=0?ohms-series:null};
    }
    return {factor,ohm,rth,sourceOhm,dividerMax,extension,nominalUA,highUA,mah30:nominalUA*.72,rthMax,leakMV,minRatio,maxRatio,errorMV,maxV,minV,misses,
      values:q.resistors.map(e=>factor===1?e.value:canonical.get((factor*e.value).toPrecision(9)))};
   };
   const original=attempt(1),options=[];
   const eligible=q.series&&reference&&!q.capacitors.length&&limit!=null&&tol!=null;
   if(eligible){
    for(const factor of scaled(q)){
     const trial=attempt(factor);
     if(!trial.misses.length)options.push(trial);
    }
   }
   const pick=options.at(-1)||null;
   if(eligible&&!pick)caution.push('在 1 Ω 至 10 MΩ 的 E24 等比例候选中没有同时满足这些约束的组合。');
   const trials=options.slice(-3).reverse();
   if(pick&&pick.factor<=1)caution.push(pick.factor===1?'最低电流候选与原值相同。':'在所填限制内需更小阻值，支路电流会上升。');
   return {pin:q.pin,net:q.net,id:q.id,order,limits,original,reference,eligible,caution,count:options.length,trials,
    savedUA:pick?original.nominalUA-pick.nominalUA:null,sourceTapV:voltage*q.ratio,peakTapV:peak*q.ratio,
    exampleCycles:q.stm?cycles(original.rthMax??original.sourceOhm):null};
 }

 // Present the equivalent of changing only the firmware's sample time. Never
 // invent missing rows or extrapolate a limit to another ADC clock.
 function sweep(q,v){
  if(!q.stm)return [];
  return ref.samples.map(([cycles,limit])=>{
   const r=compute(q,{...v,maxSourceOhm:null,stmCycles:cycles});
   const t=r.trials[0];
   return {cycles,limit,originalAbove:r.original.misses.includes('源阻抗'),eligible:r.eligible,count:r.count,
     current:t?.nominalUA??null,errorMV:t?.errorMV??null,values:t?.values??null};
  });
 }

 function constraints(t){
   const v=t.limits;
   const items=[fmt(v.sourceV)+' 至 '+fmt(v.highV)+' V',v.tolerancePct==null?'未填公差':'公差 ±'+fmt(v.tolerancePct)+'%',
     v.seriesOhm?'另计串阻上界 '+fmt(v.seriesOhm)+' Ω':'',v.leakUA==null?'未填漏电':'总漏电 ≤ '+fmt(v.leakUA)+' µA',v.budgetUA!=null?'最高电压下支路 ≤ '+fmt(v.budgetUA)+' µA':'',
     v.maxErrorMV!=null?'分压误差 ≤ '+fmt(v.maxErrorMV)+' mV':'',v.maxInputV!=null?'输入 0 至 '+fmt(v.maxInputV)+' V':''];
   return items.filter(Boolean).join('，')+'。';
 }

 function extensionNote(p){
   const e=p?.extension;
   if(!e)return '';
   if(e.maxOhm==null)return '即使没有额外串阻，也需复核'+e.kind+'。';
   const k=10**(4-Math.floor(Math.log10(e.maxOhm||1)));
   const conservative=Math.floor((1+1e-12)*e.maxOhm*k)/k;
   return '按'+e.kind+'约束，抽头至 ADC 可另有的串阻总上界约 '+conservative+' Ω（含公差）。';
 }
 function summary(t){
  const x=t.original,p=t.trials[0],v=t.limits;
  const cond=(v.stmCycles!=null?'按 STM32F103 的 14 MHz / '+v.stmCycles+' 周期条件，':'')+
    (v.maxSourceOhm!=null?'允许源阻抗 '+R.ohms(v.maxSourceOhm)+'，':'');
  const state=x.misses.length?'超出已填限制（'+x.misses.join('、')+'）。':'仍需核对其他限制。';
  return cond+'原支路按 '+fmt(v.sourceV)+' V 约 '+fmt(x.nominalUA)+' µA，'+(x.rthMax!=null?'含公差的源阻抗上界 '+R.ohms(x.rthMax)+'，':'')+state+
    (p?'按所填条件筛选出的低电流候选　'+t.order.map((id,i)=>id+' '+R.ohms(p.values[i])).join('，')+'。约 '+fmt(p.nominalUA)+' µA，'+
      '源阻抗上界 '+R.ohms(p.rthMax)+'。'+extensionNote(p)+(p.errorMV!=null?'静态分压误差上界 '+fmt(p.errorMV)+' mV。':''):'');
 }
 function scan(config,taps){
  if(config==null)return [];
  if(!Array.isArray(config)||config.length>16)throw Error('dividerTrials 需要数组，最多 16 组');
  const checks=[];
  for(const [index,v] of config.entries()){
   if(!v||typeof v!=='object'||Array.isArray(v)||typeof v.pin!=='string'||typeof v.source!=='string')throw Error('dividerTrials 需要明确 source 位号与 pin 引脚');
   const match=taps.filter(q=>q.pin===v.pin&&q.id===v.source);
   if(match.length!==1||match[0].index!=null)throw Error('所选分压节点无法唯一匹配或已试算，请核对电池与引脚');
   const q=match[0],result=compute(q,v);
   if(v.stmCycles!=null)result.sampling=sweep(q,v);
   q.index=index;checks.push(result);
  }
  return checks;
 }
 function draft(raw,q,t){
  if(!q.series||!t?.values||t.values.length!==q.resistors.length)throw Error('没有可试算的等比例候选');
  const out=JSON.parse(JSON.stringify(raw)),items=Object.values((out.netlist||out.sch||out).components);
  for(const [i,r] of q.resistors.entries()){
   const u=items.find(e=>String(e.props.Designator||e.props['位号']).trim()===r.id);
   if(!u||!finite(t.values[i])||t.values[i]<=0)throw Error('候选电阻缺失');
   const orig=R.resistance(u.props.Value||u.props.Resistance||u.props['阻值']||u.props['值']);
   if(orig!==r.value)throw Error('当前网表有试改值或阻值来自特殊属性，请用原始设计复算。');
   u.props.Value=String(t.values[i]);
  }
  return out;
 }
 return {inspect,compute,scan,describe,summary,draft,ref,cycles,sweep,constraints,scaled,extensionNote};
})();
if(typeof module!=='undefined'&&module.exports)module.exports=Divider;
