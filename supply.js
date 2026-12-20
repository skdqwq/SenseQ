'use strict';
// Find possible wiring, never assume a switch state, battery voltage or load current.
// Only net identity and assembled 0-ohm links / inductors connect distinct symbols.
const Supply=(()=>{
 const f=x=>String(x??'').trim(),name=p=>f(p.name).toUpperCase().replace(/[\s_]/g,'').replace(/−/g,'-');
 const terminal=(u,p)=>u.id+'.'+p.no;
 const groups={source:2,contact:2,converter:4,load:2};
 const fmt=(n,d=4)=>String(+n.toFixed(d));
 const order=(a,b)=>a===b?0:a<b?-1:1;
 const positive=n=>Number.isFinite(n)&&n>0&&n<=1e8;
 const shared=/^(?:GND|VSS|PGND)\d*$/;
 const models=[
  {id:'su03t-16',match:/^SU[- ]?03T(?=$|[^\x00-\x7F]|\s|[-_](?:V?1\.6|MODULE)$)/i,pin:/^VCC(?:5V)?$/,label:'SU-03T V1.6 · 规格书 V1.7 第 7 页',outputV:5,minSupplyMA:550,
   url:'https://docs.aimachip.com/zh-cn/latest/_static/document/SU-03T/SU-03T-V1.6%E6%A8%A1%E7%BB%84%E8%A7%84%E6%A0%BC%E4%B9%A6V1.7.pdf'},
  ...[['esp32s3','ESP32-S3',/^ESP32-S3(?:$|[- ]|R\d)/i],['esp32c3','ESP32-C3',/^ESP32-C3(?:$|[- ]|F[HN])/i],
      ['esp32','ESP32',/^ESP32(?:$|-(?:WROOM|WROVER|D0WD|PICO|U4WDH))/i]].map(([id,title,match])=>({
     id,match,pin:/^(?:3V3|3\.3V|VDD3P3|VCC|VDD)$/,label:title+' · 乐鑫硬件设计指南，单电源建议',outputV:3.3,minSupplyMA:500,
     url:'https://docs.espressif.com/projects/esp-hardware-design-guidelines/en/latest/'+id+'/schematic-checklist.html'}))
 ];
 function profile(u,p){
  const id=f(u.part||u.mpn||u.properties?.DeviceName||u.value);
  const spec=models.find(x=>x.match.test(id)&&x.pin.test(name(p)));
  if(!spec)return null;
  const {match,pin,...out}=spec;
  return out;
 }
 const review=typeof require==='function'?require('./engine.js'):Review;
 const rating=u=>review.contactRating(u.properties);
 function add(map,k,x){if(!map.has(k))map.set(k,[]);map.get(k).push(x)}
 function graph(parts,c){
  const pins=new Map(),links=new Map(),sets=new Map();
  for(const u of parts.values())for(const p of u.pins)if(p.net&&f(p.no)){
   const k=terminal(u,p);pins.set(k,pins.has(k)?null:{u,p});
  }
  for(const e of c.elements){
   const u=parts.get(e.id);
   if(!u||u.pins.length!==2||!(e.type==='R'&&e.value===0&&u.kind==='R'||e.type==='L'&&/^L\d/i.test(e.id)))continue;
   if(!e.a||!e.b||e.a===e.b)continue;
   add(links,e.a,{to:e.b,id:e.id});add(links,e.b,{to:e.a,id:e.id});
  }
  for(const list of links.values())list.sort((a,b)=>order(a.id,b.id));
  function net(a){
   if(sets.has(a))return sets.get(a);
   if(!links.has(a))return a;
   const list=[a];sets.set(a,a);
   for(let i=0;i<list.length;i++)for(const {to} of links.get(list[i])||[])if(!sets.has(to)){sets.set(to,a);list.push(to)}
   return a;
  }
  function between(a,b){
   if(a===b)return [];
   if(net(a)!==net(b))return null;
   const list=[a],prev=new Map([[a,null]]);
   for(let i=0;i<list.length;i++)for(const {to,id} of links.get(list[i])||[]){
    if(prev.has(to))continue;
    prev.set(to,{from:list[i],id});list.push(to);
    if(to===b){const ids=[];for(let x=b;x!==a;){const y=prev.get(x);ids.push(y.id);x=y.from}return ids.reverse()}
   }
   return null;
  }
  function inspect(v,at=''){
   const refs=new Set(),points=[],nodes={},labels=[];
   for(const [k,len] of Object.entries(groups)){
    const a=v[k];
    if(!Array.isArray(a)||a.length!==len||a.some(t=>typeof t!=='string'||!pins.get(t)))throw Error(at+k+' 脚号缺失、重复、未接网或器件未装');
    const n=new Set(a).size;
    if(n!==len&&!(k==='converter'&&n===3&&a[1]===a[3]&&shared.test(name(pins.get(a[1]).p))))throw Error(at+k+' 脚号重复，只有共地转换器可复用同一地脚');
    const group=new Set(a.map(t=>pins.get(t).u.id)),id=[...group][0];
    if(group.size!==1||refs.has(id))throw Error(at+'请为各角色分别指定同一器件的引脚');
    refs.add(id);nodes[k]=a.map(t=>pins.get(t).p.net);points.push(...a);labels.push(...a.map(t=>pins.get(t).p.name));
   }
   const [pos,neg]=nodes.source,[from,to]=nodes.contact,[vin,ret,vout,ref]=nodes.converter,[pwr,g]=nodes.load;
   const partsList=[...refs],sw=parts.get(partsList[1]);
   const routes=[[pos,from],[to,vin],[neg,ret],[vout,pwr],[ref,g]].map(([a,b])=>between(a,b));
   const hot=[pos,vin,vout].map(net),returns=[neg,ret,ref,g].map(net);
   const invalid=routes.some(x=>!x)||new Set(hot).size!==3||hot.some(t=>returns.includes(t));
   const railV=c.ground===neg&&Object.hasOwn(c.rails,pos)?c.rails[pos]:null;
   const load=pins.get(v.load[0]);
   return {points,parts:partsList,routes,nets:Object.values(nodes).flat(),labels,invalid,railV,...rating(sw),
    model:f(load.u.part||load.u.properties?.DeviceName||load.u.mpn||load.u.value).slice(0,100),
    profile:profile(load.u,load.p)};
  }
  return {pins,net,between,inspect};
 }
 function key(v){return JSON.stringify(v.points||Object.keys(groups).flatMap(k=>v[k]))}
 const terminals=q=>Object.fromEntries(Object.keys(groups).map(k=>[k,[...q[k]]]));
 function path(q){const [a,b,c,d]=q.parts;return [a,...q.routes[0],b,...q.routes[1],c,...q.routes[3],d].join(' → ')}
 function describe(q){
  return path(q)+(q.model?'（'+q.model+'）':'')+'，'+(q.conflict?'触点属性冲突':q.contactMA?'触点标注 '+fmt(q.contactMA)+' mA':'触点额定值待填')+'。'+
   (q.profile?'可选参考 '+q.profile.label+'。':'')+'请核实开关通断、模块版本和供电方向。';
 }
 function discover(parts,ports,G,notes){
  const {net,pins}=G,contacts=new Map(),converters=new Map(),loads=new Map(),paths=[];
  const valid=(u,p)=>p.net&&pins.get(terminal(u,p))?.p===p;
  const sorted=[...parts.values()].sort((a,b)=>order(a.id,b.id));
  const unique=(ps)=>new Set(ps.map(p=>net(p.net))).size===1?ps[0]:null;
  for(const u of sorted){
   const ps=u.pins.filter(p=>valid(u,p)).sort((a,b)=>order(a.no,b.no));
   if(ps.length<2)continue;
   if(/^(?:SW|S|K)\d/i.test(u.id)){
    for(const p of ps)add(contacts,net(p.net),{u,p,ps});
    continue;
   }
   if(!/^(?:U|IC|MOD|VR|REG|DC|M)\d/i.test(u.id))continue;
   const all=r=>ps.filter(p=>r.test(name(p))),one=r=>unique(all(r)),gnd=one(shared);
   const vin=one(/^(?:VIN\+?|IN\+?|INPUT\+?|B\+|BAT\+|VBAT\+)$/);
   const out=one(/^(?:VOUT\+?|OUT\+?|OUTPUT\+?|\+)$/);
   const returns=r=>u.pins.some(p=>r.test(name(p)))?one(r):gnd;
   const ret=returns(/^(?:VIN-|IN-|INPUT-|B-|BAT-|VBAT-)$/),ref=returns(/^(?:VOUT-|OUT-|OUTPUT-|-)$/);
   if(vin&&out&&ret&&ref&&new Set([net(vin.net),net(out.net),net(ret.net)]).size===3){
    add(converters,net(vin.net),{u,ret,ref,out,converter:[vin,ret,out,ref].map(p=>terminal(u,p))});
   }
   if(!gnd)continue;
   const seen=new Set();
   for(const p of all(/^(?:VCC(?:5V|3V3)?|VDD(?:3P3)?|VIN|5V|3V3|3\.3V|\+5V|\+3V3|POWER)$/)){
    const k=net(p.net);
    if(seen.has(k)||k===net(gnd.net))continue;
    seen.add(k);add(loads,k,{u,gnd,load:[terminal(u,p),terminal(u,gnd)]});
   }
  }
  // Limit work separately from visible candidates. Never select from a truncated list by load alone.
  let cost=0,truncated=false;
  search:for(const b of ports.filter(q=>q.inferred).sort((a,b)=>order(a.id,b.id))){
   if(!pins.get(b.pa)||!pins.get(b.pb)||net(b.a)===net(b.b))continue;
   for(const sw of contacts.get(net(b.a))||[])for(const down of sw.ps){
    if(++cost>50000){truncated=true;break search}
    if(net(down.net)===net(b.a)||net(down.net)===net(b.b))continue;
    for(const x of converters.get(net(down.net))||[]){
     if(++cost>50000){truncated=true;break search}
     if(net(x.ret.net)!==net(b.b))continue;
     for(const y of loads.get(net(x.out.net))||[]){
      if(++cost>50000){truncated=true;break search}
      if(x.u===y.u||net(y.gnd.net)!==net(x.ref.net))continue;
      const v={source:[b.pa,b.pb],contact:[terminal(sw.u,sw.p),terminal(sw.u,down)],converter:x.converter,load:y.load};
      const d=G.inspect(v);
      if(d.invalid)continue;
      if(paths.length>=48){truncated=true;break search}
      paths.push({...v,...d});
     }
    }
   }
  }
  if(truncated)notes.push('供电候选达到扫描上限，结果不完整。请明确指定引脚。');
  paths.sort((a,b)=>Number(!!b.profile)-Number(!!a.profile)||order(key(a),key(b)));
  return {paths,truncated};
 }
 // All numerical conclusions remain conditional on the stated topology, load and switch position.
 function single(d,v,at=''){
  const {parts,points,routes,railV}=d;
  if(d.conflict)throw Error(at+'网表中的触点电流属性冲突，请核对后再试算');
  const limit=v.contactMA??d.contactMA;
  if(!positive(limit))throw Error(at+'没有有效的触点额定电流，请填写 contactMA');
  if(d.contactMA!==null&&Math.abs(limit-d.contactMA)>1e-8)throw Error(at+'触点电流与网表描述冲突，需先核实');
  if(railV!=null&&v.sourceV!=null&&railV!==v.sourceV)throw Error(at+'端间电压与常态工况冲突。请同步更新或省略 sourceV');
  const sourceV=v.sourceV??railV,spec=v.profile?d.profile:null;
  if(v.profile&&v.profile!==spec?.id)throw Error(at+'参考资料与当前器件或电源引脚不匹配');
  if(spec&&(v.outputV!=null&&v.outputV!==spec.outputV||v.minSupplyMA!=null&&v.minSupplyMA!==spec.minSupplyMA))throw Error(at+'填写条件与对应参考资料冲突。自定义条件请清除 profile');
  const outputV=v.outputV??spec?.outputV,minSupplyMA=v.minSupplyMA??spec?.minSupplyMA;
  if(![sourceV,outputV,minSupplyMA].every(positive))throw Error(at+'请填写正数 sourceV、outputV 和 minSupplyMA');
  const efficiency=v.efficiencyPct??100;
  if(!positive(efficiency)||efficiency>100)throw Error(at+'效率需大于 0 且不超过 100%');
  const extraMA=v.extraMA??0,totalMA=minSupplyMA+extraMA;
  if(extraMA!==0&&!positive(extraMA))throw Error(at+'同路其他负载需填写非负数 mA 或留空');
  const base={kind:'supply',id:parts[1],points,parts,routes,sourceV,outputV,minSupplyMA,extraMA,totalMA,otherLoads:d.otherLoads||[],contactMA:limit,fromProperties:d.contactMA!==null,
   source:[spec?.label,spec?.url,f(v.basis).slice(0,360)].filter(Boolean).join(' · '),efficiencyPct:efficiency};
  if(d.invalid)return {...base,status:'unknown',text:parts[1]+' 的串联关系、返回路径或选定引脚与配置不符。检查端点及旁路，未应用功率折算。'};
  const needMA=outputV*totalMA/sourceV,availableMA=sourceV*limit/outputV;
  const estimatedMA=needMA/(efficiency/100),estimatedAvailableMA=availableMA*(efficiency/100);
  if(![needMA,availableMA,estimatedMA,estimatedAvailableMA].every(positiveFinite))throw Error(at+'电流折算超出范围');
  const over=needMA>limit*(1+1e-12),scenarioOver=estimatedMA>limit*(1+1e-12);
  const extra=extraMA?'另计同路同时负载 '+fmt(extraMA)+' mA（合计 '+fmt(totalMA)+' mA），':'';
  return {...base,status:over?'insufficient':scenarioOver?'conditional':'review',needMA,availableMA,estimatedMA,estimatedAvailableMA,scenarioOver,
    text:parts[1]+' 触点 '+fmt(limit)+' mA，若由 '+parts[0]+' 单独经 '+parts[2]+' 为 '+parts[3]+' 提供 '+fmt(outputV)+' V / '+fmt(minSupplyMA)+' mA 的供电能力，'+extra+fmt(sourceV)+' V 输入即使无损也需 '+fmt(needMA,2)+' mA。'+(over?'按该条件触点能力不足。':'未计浪涌，仍需复核。')+(efficiency<100?'若效率为 '+fmt(efficiency)+'%，输入侧约需 '+fmt(estimatedMA,2)+' mA，'+(scenarioOver?'超过':'未超过')+'触点标注。':'')+'这是供电能力核算，不代表负载持续吸取该电流。'};
 }
 function positiveFinite(n){return Number.isFinite(n)&&n>0}
 function evaluate(d,v,at=''){
  const q=single(d,v,at);
  if(v.compareV!=null&&!positive(v.compareV))throw Error(at+'请填写正数对照电压或留空');
  if(v.capacityMAh!=null&&!positive(v.capacityMAh))throw Error(at+'请填写正数电池容量或留空');
  if(q.status==='unknown')return q;
  if(v.compareV!=null&&v.compareV!==q.sourceV){
   // Independent what-if; the second voltage never replaces or drives a net in the design.
   const alt=single({...d,railV:null},{...v,sourceV:v.compareV},at);
   const {sourceV,needMA,availableMA,estimatedMA,estimatedAvailableMA,scenarioOver,status}=alt;
   q.comparison={sourceV,needMA,availableMA,estimatedMA,estimatedAvailableMA,scenarioOver,status};
   if(status==='insufficient'||status==='conditional'&&q.status==='review')q.status=status;
   q.text+=' 独立对照 '+fmt(sourceV)+' V 时，无损输入至少 '+fmt(needMA,2)+' mA'+
    (q.efficiencyPct<100?'，所填效率下约需 '+fmt(estimatedMA,2)+' mA':'')+
    (status==='insufficient'?'，无损条件已超额定。':scenarioOver?'，所填效率下超额定。':'，仍需复核。');
  }
  if(positive(d.uaPerV)){
   q.batteryTrial=[q,...(q.comparison?[q.comparison]:[])].map(({sourceV})=>{
    const ua=sourceV*d.uaPerV,mah=ua*720/1000,percent=v.capacityMAh?mah*100/v.capacityMAh:null;
    if(![ua,mah,percent??1].every(positiveFinite))throw Error(at+'电阻试算超出范围');
    return {sourceV,ua,mah,percent};
   });
   q.capacityMAh=v.capacityMAh??null;
  }
  return q;
 }
 function resistorText(t){
  return t.batteryTrial?.length?'独立的常接电阻估算（恒压 30 天'+(t.capacityMAh?'，按 '+fmt(t.capacityMAh)+' mAh':'')+'）　'+
   t.batteryTrial.map(r=>fmt(r.sourceV)+' V 下 '+fmt(r.ua,3)+' µA，约 '+fmt(r.mah,3)+' mAh'+(r.percent!=null?'，占 '+fmt(r.percent,2)+'%':'')).join('。')+'。其余引脚按高阻处理，不预测整机续航。':'';
 }
 function scan(parts,ports,c,env,notes,batteries){
  const config=env.powerChains??[];
  if(!Array.isArray(config)||config.length>20)throw Error('powerChains 需要数组，最多 20 条');
  if(!ports.length&&!config.length)return {paths:[],checks:[]};
  const G=graph(parts,c),{paths,truncated}=discover(parts,ports,G,notes);
  function attach(d){
   // Flag possible siblings only for identical source, contact and converter pins.
   // Coexistence on a net does not prove simultaneous activity or current direction.
   d.otherLoads=[...new Set(paths.filter(x=>x.parts[3]!==d.parts[3]&&x.points.slice(0,8).every((pin,i)=>pin===d.points[i])).map(x=>x.parts[3]))].sort(order);
   const b=batteries.find(b=>b.pa===d.points[0]&&b.pb===d.points[1]);
   if(b?.uaPerV)d.uaPerV=b.uaPerV;
   return d;
  }
  paths.forEach(attach);
  const checks=config.map((v,i)=>{
   const at='powerChains['+i+'] ';
   if(!v||typeof v!=='object'||Array.isArray(v))throw Error(at+'需要指定供电关系');
   let d;
   if(typeof v.load==='string'){
    if(truncated||['source','contact','converter'].some(k=>v[k]!=null))throw Error(at+'请完整指定各角色的引脚');
    const found=paths.filter(q=>q.parts[3]===v.load);
    if(found.length!==1)throw Error(at+'没有唯一的供电通路，请检查接线并显式指定各角色引脚');
    d=found[0];
   }else d=G.inspect(v,at);
   const q=paths.find(x=>key(x)===key(d));
   if(q){
    if(q.index!=null)throw Error(at+'同一供电通路已指定条件，请分开试算');
    q.index=i;
   }
   return evaluate(attach(d),v,at);
  });
  return {paths,checks};
 }
 return {scan,describe,path,terminals,evaluate,rating,resistorText,graph,profile};
})();
if(typeof module!=='undefined'&&module.exports)module.exports=Supply;
