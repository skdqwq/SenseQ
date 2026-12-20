'use strict';
// A voltmeter placed ACROSS one physical resistor is in parallel with it.
// Bounds below apply only to a series path with fixed end voltages. Other
// inputs are open, and modelled GPIO resistances are stated assumptions.
const Probe=(()=>{
 const bounds=typeof require==='function'?require('./reading-bounds.js'):ReadingBounds;
 const positive=x=>Number.isFinite(x)&&x>0;
 const par=(a,b)=>a/(1+a/b);
 const cache=new WeakMap();
 function choose(circuit,branch,inputMOhm=10){
   if(!positive(inputMOhm)||inputMOhm>1e8)throw Error('电压表输入阻抗应为正数，单位 MΩ');
   if(!cache.has(circuit))cache.set(circuit,{
     map:new Map(circuit.parts.filter(t=>!t.dnp&&t.kind==='R'&&t.pins.length===2).map(t=>[t.id,t])),
     tol:new Map(circuit.params.filter(t=>t.kind==='element').map(t=>[t.id,t.tol/100]))
   });
   const {map,tol}=cache.get(circuit);
   const usable=branch.flows.filter(t=>!t.added&&map.has(t.id)).sort((a,b)=>b.drop-a.drop);
   if(!usable.length)return null;
   const f=usable[0],p=map.get(f.id);
   const [plus,minus]=f.forward?p.pins:[p.pins[1],p.pins[0]];
   const point={id:f.id,red:p.id+'.'+plus.no,black:p.id+'.'+minus.no,from:plus.net,to:minus.net,
     value:f.ohms,inputMOhm,unloadedV:f.drop,direction:'测正端相对负端的电压',flowUA:f.ua};
   if(!branch.series||branch.hidden||!branch.exclusive||branch.sinks.length!==1||!branch.flows.every(e=>Math.abs(e.ua-branch.ua)<1e-6*Math.max(1,branch.ua)))
    return {...point,model:null,reason:'多支路或有未计入的元件，不能从单只电阻直接推断电源总电流。'};
   const totalV=branch.flows.reduce((s,x)=>s+x.drop,0);
   const input=inputMOhm*1e6,driving=par(f.ohms,input);
   const rest=branch.flows.filter(x=>x.id!==f.id);
   const other=direction=>rest.reduce((s,x)=>s+x.ohms*(1+direction*(tol.get(x.id)||0)),0);
   const each=direction=>f.ohms*(1+direction*(tol.get(f.id)||0));
   const loaded=dir=>{
    const sense=par(each(dir),input);
    return totalV*sense/(sense+other(-dir));
   };
   const v=loaded(0),loadedUA=1e6*totalV/(driving+other(0));
   const model={totalV,expectedV:v,minV:loaded(-1),maxV:loaded(1),supplyUA:loadedUA,
     changeUA:loadedUA-branch.ua,deflectionPct:100*(1-v/f.drop),meterUA:1e6*v/input,
     minUA:1e6*totalV/(each(1)+other(1)),maxUA:1e6*totalV/(each(-1)+other(-1)),
     assumptions:['端点电压固定，只计已填写的电阻公差','未建模输入按高阻处理，测总电流前撤去压降表笔']};
   if(branch.bias.length)model.assumptions.push('GPIO 偏置阻值是输入假设，需核实休眠配置');
   if(!branch.allDeclared)model.assumptions.push('有未确认的休眠电源，沿用常态电压试算');
   if(!Object.values(model).every(t=>Array.isArray(t)||Number.isFinite(t)))throw Error('输入超出压降计算范围');
   return {...point,model};
 }
 function check(probe,dropV,errorV){
   if(!Number.isFinite(dropV)||!Number.isFinite(errorV)||errorV<0)throw Error('请核对压降和每次电压误差');
   const ua=1e6*dropV/probe.value;
   const limit=probe.model;
   if(!limit)return {outcome:'unknown',ua};
   const outcome=bounds.sign(dropV,errorV,-limit.minV)<0?'low':bounds.sign(dropV,-errorV,-limit.maxV)>0?'high':
    limit.minV<=2*errorV?'insensitive':'match';
   return {outcome,ua};
 }
 return {choose,check};
})();
if(typeof module!=='undefined'&&module.exports)module.exports=Probe;
