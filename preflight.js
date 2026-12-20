'use strict';
// Topology-only tests. No pin is shorted by an alias of its name. Never infer cell voltage.
const Preflight=(()=>{
 const node=typeof require==='function',N=node?require('./network.js'):Network,R=node?require('./engine.js'):Review;
 const f=x=>String(x??'').trim(),pin=(u,p)=>u.id+'.'+p.no;
 const gnd=/^(?:[A-Z]*GND[0-9]*|VSS[0-9]*|0V|0|BAT[-_]?N|B-|BAT-|VBAT-|BATT-)$/i;
 const pos=/^(?:VBAT(?:TERY)?[0-9]*|VBATT|BATT?(?:ERY)?(?:[+_]?P|\+)?|BVCC|B\+|BAT_VCC|V_BAT|V_BATT|VBAT\+)$/i;
 const contact=/^(SW|S|K)\d/i,capUnit=/^(\d+(?:\.\d+)?)\s*([pnuµμm])F$/i;
 const edge=(map,a,b,o)=>{if(!map.has(a))map.set(a,[]);map.get(a).push({to:b,e:o})};
 function capacityMismatch(u){
   const p=u.properties||{},val=f(u.original),rated=R.capUF(val);
   if(!(rated>0)||!capUnit.test(val))return;
   const srcs=[['Description',f(p.Description).match(/(?:^|[;；,\n])\s*(?:容值|标称电容|电容量|电容值|标称容量|capacitance)\s*[:：=]\s*(\d+(?:\.\d+)?\s*[pnuµμm]F)(?=$|[\s;；,，±])/i)],
    ['LCSC Part Name',f(p['LCSC Part Name']).match(/^\s*(\d+(?:\.\d+)?\s*[pnuµμm]F)(?=$|[\s,±])/i)]];
   for(const [key,m] of srcs)if(m){
    const other=R.capUF(m[1]);if(!(other>0)||Math.abs(other-rated)<Math.max(other,rated)*1e-8)continue;
    return {kind:'cap',id:u.id,field:key,declaredUF:rated,listedUF:other,text:u.id+' 的设计值为 '+val+'，'+key+' 标注 '+m[1]+(u.part?'（'+u.part+'）':'')+'。按电路要求统一容值、料号和封装。'};
   }
 }
 function port(u){
   if(u.pins.length!==2||!u.pins.every(t=>t.net))return;
   const names=u.pins.map(t=>[f(t.net),f(t.name)]);
   const negative=names.map(a=>a.some(v=>gnd.test(v)||v==='-'||v==='−'));
   const positive=names.map(a=>a.some(v=>pos.test(v)||v==='+'));
   const named=/^(?:BT|BAT|BATT|BATTERY|CELL|GB)[_-]?\d/i.test(u.id);
   const strong=names.map(a=>a.some(v=>pos.test(v)));
   if(!named&&(!/^(?:J|P|CN|CON|X|H)\d/i.test(u.id)||!(strong[0]&&negative[1]||strong[1]&&negative[0])))return;
   const direction=negative[0]&&!negative[1]&&!positive[0]?1:negative[1]&&!negative[0]&&!positive[1]?0:positive[0]&&!positive[1]&&!negative[0]?0:positive[1]&&!positive[0]&&!negative[1]?1:null;
   const a=u.pins[direction??0],b=u.pins[1-(direction??0)];
   return {id:u.id,a:a.net,b:b.net,pa:pin(u,a),pb:pin(u,b),inferred:direction!==null,basis:named?'电池位号':'双针接口与电池网名'};
 }
 function solvePort(src,adj,at,dividers){
   const {a,b}=src;
   // Reconstruct an actual series path for navigation. Compute total input current
   // with the *entire* connected resistor graph including parallel and bridge edges.
   const q=[a],prev=new Map([[a,null]]),edges=new Map(),short=[a],zeros=new Set(short);
   if(a===b)return {...src,short:true,via:[],path:[a]};
   for(let i=0;i<q.length;i++){
     for(const l of adj.get(q[i])||[]){
       edges.set(l.e.id,l.e);
       if(prev.has(l.to))continue;
       prev.set(l.to,{from:q[i],id:l.e.id});q.push(l.to);
     }
   }
   if(!prev.has(b))return null;
   for(let i=0;i<short.length;i++)for(const l of adj.get(short[i])||[])if(l.e.value===0&&!zeros.has(l.to)){zeros.add(l.to);short.push(l.to)}
   if(zeros.has(b)){
     const steps=new Map([[a,null]]),list=[a];
     for(let i=0;i<list.length;i++)for(const l of adj.get(list[i])||[])if(l.e.value===0&&!steps.has(l.to)){list.push(l.to);steps.set(l.to,{from:list[i],id:l.e.id})}
     for(const [k,v] of steps)prev.set(k,v);
   }
   const path=[b],via=[];
   for(let t=b;t!==a;){const v=prev.get(t);path.push(v.id,v.from);via.push(v.id);t=v.from}
   path.reverse();via.reverse();
   if(zeros.has(b))return {...src,short:true,path,via};
   if(edges.size>2500||q.length>1500)return {...src,uncertain:true,path,via};
   const z=N.solve({nodes:q,ground:b,rails:{[a]:1},elements:[...edges.values()]});
   const g=z.railCurrent[a],back=z.railCurrent[b];
   if(z.errors.length||!Number.isFinite(g)||!(g>0)||!Number.isFinite(back)||!Number.isFinite(1/g)||!Number.isFinite(g*1e6)||Math.abs(g+back)>Math.max(g*1e-6,1e-14))return {...src,uncertain:true,path,via};
   const taps=[],switches=[],active=[];
   for(const n of q){
    const volts=z.volts[n];
    if(!Number.isFinite(volts)||volts < -1e-6||volts>1+1e-6)return {...src,uncertain:true,path,via};
    const links=[];
    for(const {u,p} of at.get(n)||[]){
     if(u.kind==='R'||u.kind==='C'||u.id===src.id)continue;
     if(contact.test(u.id)&&!switches.some(x=>x.id===u.id)){
       const {contactMA}=R.contactRating(u.properties);
       switches.push({id:u.id,at:pin(u,p),net:n,rating:contactMA?contactMA+'mA':''});
     }
     if(links.length<15)links.push(pin(u,p));
    }
    if(n!==a&&n!==b&&links.length)taps.push({net:n,pins:links,fraction:volts});
   }
   for(const e of edges.values()){
    const du=z.volts[e.a]-z.volts[e.b],ua=e.value>0?Math.abs(du)/e.value*1e6:0;
    if(e.value>0&&ua>g*1e-3)active.push({id:e.id,value:e.value,from:du>=0?e.a:e.b,to:du>=0?e.b:e.a,drop:Math.abs(du),uaPerV:ua});
   }
   active.sort((x,y)=>Number(zeros.has(y.from))-Number(zeros.has(x.from))||y.uaPerV-x.uaPerV||x.id.localeCompare(y.id,'en'));
   const lead=active[0],terms=(at.get(lead?.from)||[]).filter(t=>t.u.id===lead?.id);
   const red=terms[0]?.p,black=terms[0]?.u.pins.find(t=>t.net===lead.to);
   const probe=lead&&red&&black?{...lead,red:lead.id+'.'+red.no,black:lead.id+'.'+black.no}:null;
   const battery={...src,path,via,ohm:1/g,uaPerV:g*1e6,taps,switches,probe,active,parallel:active.some(e=>!via.includes(e.id)),kcl:z.maxKCL};
   dividers.push(...Tap.inspect(battery,[...edges.values()],at));
   return battery;
 }
 const PowerPath=node?require('./supply.js'):Supply,Tap=node?require('./divider.js'):Divider,
   Off=node?require('./power-off.js'):PowerOff;
 function scan(c,raw,env={}){
   const data=raw?.netlist||raw?.sch||raw;
   const attrs=new Map(Object.values(data?.components||{}).map(v=>[f(v.props?.Designator||v.props?.['位号']),v.props]));
   const result={batteries:[],checks:[],notes:[],dividers:[]},ports=[],at=new Map(),adj=new Map(),parts=new Map();
   for(const part of c.parts){
    if(part.dnp||c.format!=='JLCEDA')continue;
    const properties=attrs.get(part.id)||{};
    const u={...part,properties,original:properties.Value||properties.Capacitance||properties['容值']||properties['值'],part:properties['Manufacturer Part']};
    parts.set(u.id,u);
    const src=port(u);if(src)ports.push(src);
    if(u.kind==='C'){const conflict=capacityMismatch(u);if(conflict)result.checks.push(conflict)}
    const groundOpen=u.pins.filter(p=>!p.net&&/^(?:[ADP]?GND|VSS)\d*$/i.test(p.name));
    if(/^(U|IC)\d/i.test(u.id)&&groundOpen.length&&u.pins.some(p=>p.net&&/^(?:[ADP]?GND|VSS)\d*$/i.test(p.name))){
      result.checks.push({kind:'return',id:u.id,text:groundOpen.slice(0,5).map(p=>pin(u,p)+' '+p.name).join('、')+' 在网表中无网络，另有地脚已接。核对当前版本的手册、回流要求和符号引脚，不能直接认定漏连。'});
    }
    for(const p of u.pins)if(p.net){if(!at.has(p.net))at.set(p.net,[]);at.get(p.net).push({u,p})}
   }
   for(const e of c.elements)if(e.type==='R'&&parts.get(e.id)?.kind==='R'&&Number.isFinite(e.value)&&e.value>=0&&e.a!==e.b){
    edge(adj,e.a,e.b,e);edge(adj,e.b,e.a,e);
   }
   if(ports.length>24)result.notes.push('电池候选超过 24 个，只对前 24 个进行独立回路检查。');
   for(const src of ports.slice(0,24)){
    const p=solvePort(src,adj,at,result.dividers);if(p)result.batteries.push(p);
   }
   result.dividerTrials=Tap.scan(env.dividerTrials,result.dividers);
   const supply=PowerPath.scan(parts,ports,c,env,result.notes,result.batteries);
   result.supplyPaths=supply.paths;
   const zero=N.union();
   for(const e of c.elements)if(e.type==='R'&&e.value===0&&parts.get(e.id)?.kind==='R')zero.link(e.a,e.b);
   const lamps=node?require('./indicators.js'):Indicators;
   result.indicators=lamps.scan(parts,at,adj,zero,env);
   const labels=node?require('./rail-names.js'):RailNames;
   result.railNames=labels.scan(parts,at,c,zero,result.indicators,result.notes);
   for(const g of result.indicators.groups)if(g.mode==='rail')for(const u of g.branches){
    result.checks.push({kind:'led',id:u.led,net:g.from,resistor:u.resistor,text:lamps.path(u)+'。核对供电状态和正向压降，详见指示灯分组。'});
   }
   result.powerOffPaths=Off.paths(result.dividers,parts,supply.paths,at,zero);
   result.powerOffChecks=Off.scan(env.powerOffChecks,result.powerOffPaths);
   if(result.powerOffChecks.some(t=>t.origin==='entered')&&Object.keys(env.overrides||{}).length)
    throw Error('手录关机读数只按原始阻值分析，请先撤销临时改值或清除关机读数。');
   const plan=node?require('./standby.js'):Standby;
   result.standbyPlans=plan.scan(env.standbyPlans,result,env.dividerTrials);
   if(env.isolation!==undefined)result.isolation=(node?require('./isolation.js'):Isolation).run(c,env.isolation,env);
   result.checks.unshift(...supply.checks);
   if(result.checks.length>60){result.notes.push('装配与引脚提示仅显示前 60 项。');result.checks.length=60}
   return result;
 }
 const fmt=(n,d=4)=>String(+n.toFixed(d));
 function describe(b){
   const title=b.pa+' '+b.a+' ↔ '+b.pb+' '+b.b;
   if(b.short)return title+' 存在同网或零欧直通，先断电核对。';
   if(b.uncertain)return title+' 存在电阻通路，规模或数值一致性检查未通过，未给出电流。';
   const sw=b.switches.map(t=>t.id+(t.rating?'（标注 '+t.rating+'）':'')).join('、');
   return title+' 的纯电阻网络等效 '+R.ohms(b.ohm)+'，每伏约 '+fmt(b.uaPerV)+' µA。'+(sw?'这条路径不经过 '+sw+'的触点。':'')+(b.parallel?'总电流已包含并联路径，单条路径仅用于定位。':'');
 }
 function atVoltage(b,v){
   if(!Number.isFinite(v)||v<=0||v>100||!(b.uaPerV>0))throw Error('请填写大于 0 且不超过 100 的端间电压用于数学试算。');
   const ua=v*b.uaPerV,mah=ua*24*30/1000;
   if(!Number.isFinite(mah))throw Error('试算超出范围');
   return {ua,mah,taps:b.taps.map(t=>({...t,volts:v*t.fraction})),probe:b.probe?{...b.probe,volts:b.probe.drop*v,ua:b.probe.uaPerV*v}:null};
 }
 return {scan,describe,atVoltage};
})();
if(typeof module!=='undefined'&&module.exports)module.exports=Preflight;
