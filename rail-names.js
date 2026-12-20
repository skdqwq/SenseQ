'use strict';
// Human-readable voltage labels are hints. They are never solver constraints.
// Retain original names (including case) and reuse the power path graph for links.
const RailNames=(()=>{
 const supply=typeof require==='function'?require('./supply.js'):Supply;
 const word='(?:[AD]?V(?:CC|DD)|VDDIO|VIO|VREF|PWR|AUX|SYS|IO|MAIN|CORE|MCU|VOICE|ANALOG|DIGITAL|USB|EXT|AON|RTC|RF|SENS|SENSOR|LED|LCD|OUT|IN|LDO|SW|A|D)';
 const named=new RegExp('^\\+?(?:'+word+'_)?(\\d{1,3})(?:V(\\d{0,3})|\\.(\\d{1,3})V)(?:_'+word+')?$','i');
 function mV(name){
  if(typeof name!=='string'||name.length>45)return null;
  const m=named.exec(name);
  return m&&(+m[1]*1000+Number((m[2]??m[3]).padEnd(3,'0')))||null;
 }
 const key=(u,p)=>u.id+'.'+p.no;
 const byId=(a,b)=>a===b?0:a<b?-1:1;
 const rank=u=>/^(?:U|IC)\d/i.test(u.id)?0:/^(?:J|H|CN|P|TP|CON)\d/i.test(u.id)?1:2;
 function outputHint(u,p){
  if(p.no!=='3'||rank(u)!==0||u.collision||u.mismatch||u.pins.length!==18||
    !/^SU[- ]?03T(?:带排针|不带排针|[-_ ](?:V?1\.6|MODULE))?$/i.test(u.mpn)||!/^3(?:V3|\.3V)$/i.test(p.name))return;
  const pins=new Map(u.pins.map(q=>[q.no,q]));
  for(let i=1;i<=18;i++)if(!pins.has(String(i)))return;
  if(!/^D?GND$/i.test(pins.get('2').name))return;
  const spec=supply.profile(u,pins.get('1'));
  if(spec?.id!=='su03t-16')return;
  return {pin:key(u,p),label:spec.label,url:spec.url+'#page=7',
   text:key(u,p)+' 的型号与引脚符合 SU-03T 的标注。若实物为 V1.6，第 3 脚为 3.3 V 输出。请核对模块版本。'};
 }
 function member(name,at,lights){
  const pins=at.get(name),pick=[],hints=[];
  for(let i=0;i<3&&pick.length<12;i++)for(const {u,p} of pins)if(rank(u)===i){
   const hint=outputHint(u,p);if(hint)hints.push(hint);
   pick.push({pin:key(u,p),name:p.name||''});if(pick.length===12)break;
  }
  const branches=lights.get(name)||[];
  return {name,count:pins.length,pins:pick,hints,branches:branches.slice(0,8),extra:branches.length-Math.min(8,branches.length)};
 }
 // A common path on other supply-labelled pins is useful evidence, but cannot
 // establish how a module routes or regulates its pins internally.
 function otherPins(names,at,graph){
  const excluded=new Set(names.map(n=>graph.net(n))),seenParts=new Set(),seenPaths=new Set();
  const matched=new Map(),results=[];
  for(const name of names)for(const {u,p} of at.get(name)){
   if(rank(u)!==0||seenParts.has(u.id))continue;
   seenParts.add(u.id);
   for(const q of u.pins){
    if(!q.net||/^(?:0|0V|[A-Z]*GND\d*|VSS\d*|BAT-|B-)$/i.test(q.net))continue;
    if(!/^(?:VCC(?:5V)?|VIN|VDD|VBUS|PWR(?:IN)?|[+]?\d{1,3}(?:\.\d+)?V|\d{1,3}V\d{1,3})$/i.test(String(q.name||'').replace(/[\s_]/g,'')))continue;
    const net=graph.net(q.net);if(excluded.has(net))continue;
    const item={name,near:key(u,p),pin:key(u,q),label:q.name,net:q.net};
    const peer=matched.get(net);
    if(!peer){matched.set(net,item);continue}
    if(peer.name===name)continue;
    const pair=JSON.stringify([peer.name,name,net]);
    if(seenPaths.has(pair))continue;
    seenPaths.add(pair);
    const via=graph.between(peer.net,item.net);
    results.push({left:peer,right:item,via:via.slice(0,12),extra:Math.max(0,via.length-12)});
    if(results.length===6)return results;
   }
  }
  return results;
 }
 function scan(parts,at,c,zero,lamps,notes){
  const groups=new Map(),list=[],lights=new Map();
  for(const name of at.keys()){
   const mv=mV(name);if(!mv)continue;
   if(!groups.has(mv))groups.set(mv,[]);
   groups.get(mv).push(name);
  }
  const found=[...groups.entries()].filter(([,names])=>names.length>1).sort(([a],[b])=>a-b);
  if(!found.length)return list;
  const graph=supply.graph(parts,c),I=typeof require==='function'?require('./indicators.js'):Indicators;
  for(const g of lamps.groups){
   if(!lights.has(g.from))lights.set(g.from,[]);
   lights.get(g.from).push(...g.branches.map(I.path));
  }
  if(found.length>12)notes.push('同电压标注只展示前 12 组，更多网络请用查线功能核对。');
  for(const [mv,names] of found.slice(0,12)){
   const shown=names.sort(byId).slice(0,12);
   const members=shown.map(n=>member(n,at,lights)),links=[],byNet=new Map();
   for(const name of shown){
    const parent=graph.net(name),prev=byNet.get(parent);
    if(!prev){byNet.set(parent,name);continue}
    const ids=graph.between(prev,name);
    const kind=zero.find(prev)===zero.find(name)?'zero':'dc';
    links.push({from:prev,to:name,via:ids.slice(0,12),extra:Math.max(0,ids.length-12),kind});
   }
   const known=new Set(shown),bridges=[];
   for(const e of c.elements)if(e.a!==e.b&&known.has(e.a)&&known.has(e.b)&&e.type==='R'&&e.value>0&&parts.get(e.id)?.kind==='R'){
    bridges.push({id:e.id,a:e.a,b:e.b,ohm:e.value});
    if(bridges.length===8)break;
   }
   list.push({mv,members,links,extra:names.length-members.length,groups:byNet.size,bridges,common:otherPins(shown,at,graph)});
  }
  return list;
 }
 const title=g=>g.mv/1000+' V 标注 · '+g.members.length+' 个网名'+(g.extra?'（另有 '+g.extra+' 个未展开）':'');
 const pins=m=>m.pins.map(t=>t.pin+(t.name&&t.name!==t.pin.split('.').at(-1)?' '+t.name:'')).join('、')+(m.count>m.pins.length?' 等':'');
 const summary=g=>g.groups===1?'已找到连接这些网名的元件。核对装配情况与实际直流压降。':
  (g.links.length?'只有部分网络通过零欧电阻或电感相连。':'在上面列出的 '+g.mv/1000+' V 网络之间，没有识别到零欧电阻或电感通路。')+'模块内部、开关及其他元件的连接仍需核实。';
 const advice='网名只能提示标称值。若两边均为电源输出，确认并联条件前请勿直接相连。';
 const linkText=t=>[t.from,...t.via,...(t.extra?['另 '+t.extra+' 个元件']:[]),t.to].join(' → ')+(t.kind==='zero'?'（存在零欧通路）':'（含电感的直流通路）');
 const bridgeText=e=>[e.a,e.id+'（'+e.ohm+' Ω）',e.b].join(' — ')+'，需考虑压差。';
 const commonText=({left:a,right:b,via,extra})=>[a.pin+'（'+a.label+'）',a.net,...via,...(extra?['另 '+extra+' 个元件']:[]),
  ...(a.net===b.net?[]:[b.net]),b.pin+'（'+b.label+'）'].join(' — ');
 const commonNote='上述路径只连接所列引脚。即使共用上游电源，也不能据此合并两路同电压标注的网络。';
 function describe(g){
  return [title(g),...g.members.flatMap(m=>[m.name+' · '+m.count+' 脚　'+pins(m),...m.branches,
    ...(m.extra?['另有 '+m.extra+' 条灯支路']:[]),...m.hints.map(v=>v.text)]),...g.links.map(linkText),...g.bridges.map(bridgeText),
    ...g.common.map(commonText),...(g.common.length?[commonNote]:[]),summary(g),advice];
 }
 return {scan,mV,title,pins,summary,advice,linkText,bridgeText,commonText,commonNote,describe};
})();
if(typeof module!=='undefined'&&module.exports)module.exports=RailNames;
