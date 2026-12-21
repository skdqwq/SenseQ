'use strict';
// Two fixed DC boundaries. Split independent ladders at those boundaries, not
// at device names. Nothing outside the selected resistor subnetwork is driven.
const IsolationNetwork=(()=>{
 const N=typeof require==='function'?require('./network.js'):Network;
 const order=(x,y)=>x===y?0:x<y?-1:1;
 const ground=/^(?:0|0V|[A-Z]*GND\d*|VSS\d*|B-|BAT-)$/i;
 const header=/^(?:JP|J|TP|H|CN|P|X|S|SW)\d/i;
 const rank=id=>/^TP\d/i.test(id)?0:header.test(id)?1:/^R\d/i.test(id)?2:3;
 const add=(map,k,item)=>{if(!map.has(k))map.set(k,[]);map.get(k).push(item)};
 function index(c){
  if(c.format!=='JLCEDA')throw Error('测点筛选需要嘉立创原理图或 .enet 网表。');
  const u=N.union(),pins=new Map(),refs=new Set(),dups=new Set(),aliases=new Map(),adj=new Map(),bad=new Map();
  const assembled=c.parts.filter(t=>!t.dnp),parts=new Map(assembled.map(t=>[t.id,t]));
  if(parts.size!==assembled.length)throw Error('有重复位号，不能唯一定位测点。');
  const tol=new Map((c.params||[]).filter(q=>q.kind==='element').map(q=>[q.id,q.tol]));
  const resistors=new Map(c.elements.filter(e=>e.type==='R'&&parts.get(e.id)?.kind==='R').map(e=>[e.id,e]));
  for(const e of resistors.values())if(e.value===0)u.link(e.a,e.b);
  const net=u.find;
  for(const t of parts.values()){
   for(const p of t.pins){
    if(!p.net)continue;
    const q=net(p.net),pin=t.id+'.'+p.no;
    if(!aliases.has(q))aliases.set(q,new Set());aliases.get(q).add(p.net);
    if(!p.no||refs.has(pin))dups.add(pin);
    refs.add(pin);add(pins,q,{id:t.id,pin,name:p.name||'',kind:t.kind,net:p.net});
   }
   if(t.kind==='R'&&!resistors.has(t.id))for(const p of t.pins)if(p.net)add(bad,net(p.net),t.id);
  }
  for(const list of pins.values())list.sort((a,b)=>rank(a.id)-rank(b.id)||order(a.pin,b.pin));
  for(const e of resistors.values()){
   const a=net(e.a),b=net(e.b);
   if(a===b)continue;
   for(const n of [a,b])add(adj,n,{id:e.id,a,b,ohm:e.value,tol:Math.max(e.tol??0,tol.get(e.id)??0)});
  }
  const names=new Map([...aliases].map(([k,s])=>[k,[...s].sort(order)]));
  const nodes=[...adj.keys()].sort((a,b)=>order(names.get(a)[0],names.get(b)[0]));
  const g=nodes.filter(n=>names.get(n).some(x=>ground.test(x)));
  const isRail=n=>!!names.get(n)?.some(x=>Object.hasOwn(c.rails||{},x)||c.candidates?.some(q=>q.net===x)||/^(?:B\+|BVCC|VBAT|VBUS|VCC|VDD|VS|DUT|VIN|VIO|VHOST|[+]?\d+([.]\d+)?V|[+]?\d+V\d+)$/i.test(x));
  const feeds=nodes.filter(n=>!g.includes(n)).sort((a,b)=>Number(isRail(b))-Number(isRail(a))||adj.get(b).length-adj.get(a).length);
  const batteries=[...parts.values()].map(N.batteryPort).filter(v=>v?.inferred&&net(v.a)!==net(v.b));
  return {parts,net,pins,dups,adj,bad,names,nodes,feeds,g,resistors,batteries,ref:names.get(net(c.ground))?.find(x=>x===c.ground)||names.get(g[0])?.[0]||''};
 }

 // A name can suggest a return. Only an assembled resistor path (including
 // the explicit zero-ohm union above) establishes DC reachability here.
 function boundary(ix,from,ref){
  const {net,adj,names}=ix;
  const pos=net(from),neg=net(ref),parent=new Map([[pos,null]]),queue=[pos];
  for(let i=0;i<queue.length;i++){
   const q=queue[i];
   for(const edge of adj.get(q)||[]){
    const next=edge.a===q?edge.b:edge.a;
    if(parent.has(next))continue;
    parent.set(next,{prev:q,edge});queue.push(next);
   }
  }
  function trace(k){
   if(!parent.has(k)||k===pos)return null;
   const path=[];
   while(k!==pos){const q=parent.get(k);path.unshift({id:q.edge.id,ohm:q.edge.ohm});k=q.prev}
   return path;
  }
  const ports=ix.batteries.filter(v=>net(v.a)===pos);
  const battery=ports.find(v=>net(v.b)===neg)||null;
  const candidates=new Map();
  for(const v of ports)if(net(v.b)!==pos&&parent.has(net(v.b)))candidates.set(net(v.b),v.b);
  for(const k of ix.g)if(k!==pos&&parent.has(k)&&!candidates.has(k))candidates.set(k,names.get(k).find(x=>ground.test(x)));
  const alternatives=[...candidates].filter(([k])=>k!==neg).map(([id,name])=>({net:name,path:trace(id)}));
  const chosen=trace(neg);
  const batteryReturns=[...new Set(ports.filter(v=>parent.has(net(v.b))).map(v=>net(v.b)))];
  const suggested=batteryReturns.length===1?candidates.get(batteryReturns[0]):candidates.size===1?[...candidates.values()][0]:null;
  const other=ix.ref&&names.has(net(ix.ref))&&net(ix.ref)!==neg?ix.ref:null;
  return {from,ref,battery,chosen,alternatives,suggested,other};
 }
 function preferred(ix){
  const eligible=ix.batteries.filter(v=>ix.adj.has(ix.net(v.a))&&ix.adj.has(ix.net(v.b)));
  if(eligible.length<=24){
   const pairs=eligible.filter(v=>boundary(ix,v.a,v.b).chosen);
   if(pairs.length===1)return {from:pairs[0].a,ref:pairs[0].b};
  }
  const n=ix.feeds[0],from=ix.names.get(n)?.[0];
  if(!from)return {from:'',ref:ix.ref};
  const q=boundary(ix,from,ix.ref);
  return {from,ref:q.suggested||ix.ref};
 }
 function boundaryNote(q){
  if(!q.chosen&&q.alternatives.length){
   const alt=q.alternatives[0];
   return q.from+' 到 '+q.ref+' 没有固定电阻回路，但 '+alt.path.map(z=>z.id).join(' → ')+' 通向 '+alt.net+'。请核对参考端，不能把这条支路记作零电流。';
  }
  if(q.other)return q.ref+' 与 '+q.other+' 在网表中没有通过已装零欧或同名网络相连，未假设它们等电位。';
  return '';
 }
 function build(ix,from,ref){
  const {net,pins,dups,adj,bad,names}=ix;
  const pos=net(from),neg=net(ref);
  if(!from||!ref||!names.get(pos)?.includes(from)||!names.get(neg)?.includes(ref)||!adj.has(pos))throw Error('供电和参考端必须是网表中的网络，供电端应接到电阻。');
  if(pos===neg)throw Error('供电与参考端同网或经过零欧电阻相连，停止试算。');
  const q=[pos],seen=new Set([pos,neg]),edges=new Map();
  for(let i=0;i<q.length;i++){
   const key=q[i];
   if(bad.has(key))throw Error('所选路径上有阻值或端点未知的电阻 '+bad.get(key).slice(0,4).join('、')+'，请先核对网表。');
   for(const e of adj.get(key)||[]){
    if(!Number.isFinite(e.ohm)||e.ohm<.1||e.ohm>1e8)throw Error(e.id+' 阻值超出本次分析范围。');
    edges.set(e.id,e);
    const other=e.a===key?e.b:e.a;
    if(!seen.has(other)){seen.add(other);q.push(other)}
   }
   if(q.length>33||edges.size>48)throw Error('所选范围超过 32 个中间网络或 48 只电阻。请按实物测量边界拆分。');
  }
  const title=n=>n===pos?from:n===neg?ref:names.get(n)[0];
  const terminals=n=>pins.get(n).filter(p=>!dups.has(p.pin));
  const probe=n=>terminals(n)[0]?.pin;
  if(!probe(neg))throw Error('参考端没有可定位的引脚。');
  const taps=q.slice(1).sort((a,b)=>order(title(a),title(b))).map(k=>{
   const at=pins.get(k),other=at.filter(p=>p.kind!=='R'&&p.kind!=='C'&&!/^TP\d/i.test(p.id));
   const possible=adj.get(k).length===1||other.some(p=>header.test(p.id)||/^(?:U|IC)\d/i.test(p.id));
   return {id:k,net:title(k),aliases:names.get(k),point:probe(k),
    pins:at.slice(0,12).map(p=>p.pin),count:at.length,possible,
    devices:other.slice(0,6).map(p=>p.pin+(p.name?' '+p.name:''))};
  });
  const points=[],items=[...edges.values()].sort((a,b)=>order(a.id,b.id)),sets=N.union();
  const mid=n=>n!==pos&&n!==neg;
  for(const e of items)if(mid(e.a)&&mid(e.b))sets.link(e.a,e.b);
  const groups=new Map();
  for(const e of items){
   const n=mid(e.a)?e.a:mid(e.b)?e.b:null;
   const k=n===null?Symbol():sets.find(n);
   if(!groups.has(k))groups.set(k,{nodes:[],edges:[],points:[]});
   groups.get(k).edges.push(e);
  }
  const point=(p,group)=>{p.index=points.length;points.push(p);groups.get(group).points.push(p)};
  for(const t of taps){
   const k=sets.find(t.id);groups.get(k).nodes.push(t.id);
   if(t.point)point({key:'node:'+t.net,a:t.id,b:neg,red:t.point,black:probe(neg),from:t.net,to:ref,label:t.net,kind:'node'},k);
  }
  for(const e of items)if(mid(e.a)&&mid(e.b)||e.a===pos&&mid(e.b)||e.b===pos&&mid(e.a)){
   const part=ix.parts.get(e.id),[p,m]=part.pins;
   if(!p?.no||!m?.no||dups.has(part.id+'.'+p.no)||dups.has(part.id+'.'+m.no))continue;
   const z=net(m.net)===pos,[a,b]=z?[m,p]:[p,m];
   point({key:'drop:'+e.id,a:net(a.net),b:net(b.net),red:e.id+'.'+a.no,black:e.id+'.'+b.no,from:a.net,to:b.net,label:e.id+' 压降',kind:'drop'},sets.find(mid(e.a)?e.a:e.b));
  }
  const other=[...seen].filter(k=>k!==neg).flatMap(k=>pins.get(k).filter(p=>p.kind!=='R'&&p.kind!=='C'&&!/^TP\d/i.test(p.id)).map(p=>p.pin));
  const links=[...ix.resistors.values()].filter(e=>e.value===0&&seen.has(net(e.a))).map(e=>e.id).sort(order);
  return {from,ref,pos,neg,taps,edges:items,points,groups:[...groups.values()],aliases:links,other:other.slice(0,24),otherCount:other.length,
   refPin:probe(neg),fromPin:probe(pos)};
 }
 // Invert a small real, positive definite nodal conductance matrix. Reject
 // poorly conditioned partitions. There is no numerical leakage to ground.
 function inverse(y,n){
  const z=new Float64Array(n*n);
  let norm=0;
  for(let i=0;i<n;i++){z[i*n+i]=1;norm=Math.max(norm,y[i*n+i])}
  for(let i=0;i<n;i++){
   const d=y[i*n+i];if(!(d>norm*1e-10))throw Error('电阻网络条件不良，无法可靠区分，请缩小阻值跨度。');
   for(let j=0;j<n;j++){y[i*n+j]/=d;z[i*n+j]/=d}
   for(let k=0;k<n;k++)if(k!==i){
    const a=y[k*n+i];if(a===0)continue;
    for(let j=0;j<n;j++){y[k*n+j]-=a*y[i*n+j];z[k*n+j]-=a*z[i*n+j]}
   }
  }
  return z;
 }
 // Reuse the open-circuit solution for every meter placement. The meter is
 // across the selected terminals, not an assumed resistor to ground.
 function solve(n,edges,values,points,retain=false){
  const y=new Float64Array(n*n),rhs=new Float64Array(n);
  for(let i=0;i<edges.length;i++){
   const {a,b}=edges[i],g=1/values[i];
   if(a>=0)y[a*n+a]+=g;if(b>=0)y[b*n+b]+=g;
   if(a>=0&&b>=0){y[a*n+b]-=g;y[b*n+a]-=g}
   if(a===-1&&b>=0)rhs[b]+=g;if(b===-1&&a>=0)rhs[a]+=g;
  }
  const z=inverse(y,n),v=new Float64Array(n);
  for(let i=0;i<n;i++){
   for(let j=0;j<n;j++)v[i]+=z[i*n+j]*rhs[j];
   if(!(v[i]>=-1e-9&&v[i]<=1+1e-9))throw Error('节点电位超出无源范围，请检查阻值与连接。');
   v[i]=Math.min(1,Math.max(0,v[i]));
  }
  const value=k=>k===-1?1:k===-2?0:v[k],at=(i,j)=>i<0||j<0?0:z[i*n+j];
  const currents=new Float64Array(n);
  let high=0,low=0;
  for(let i=0;i<edges.length;i++){
   const {a,b}=edges[i],f=(value(a)-value(b))/values[i];
   if(a===-1)high+=f;if(b===-1)high-=f;
   if(a===-2)low-=f;if(b===-2)low+=f;
   if(a>=0)currents[a]+=f;if(b>=0)currents[b]-=f;
  }
  const err=Math.max(Math.abs(high-low),...currents.map(Math.abs));
  if(!Number.isFinite(err)||err>Math.max(1e-13,Math.abs(high)*1e-8))throw Error('电流守恒复算超出容许误差，停止筛选。');
  return {g:Math.max(0,low),residual:err,...(retain?{v,z}:{}),probes:points.map(({a,b})=>{
    const r=at(a,a)+at(b,b)-at(a,b)-at(b,a);
    if(!Number.isFinite(r)||r<-.000001)throw Error('测点等效电阻求解失败。');
    return {v:value(a)-value(b),r:Math.max(0,r)};
  })};
 }
 const empty=()=>({lo:Infinity,hi:-Infinity});
 function extend(box,lo,hi){
  box.lo=Math.min(box.lo,lo,hi);box.hi=Math.max(box.hi,lo,hi);
 }
 function run(graph,config,observe=null){
  const {sites,sourceV,sourceErrorMV,resTolerancePct,meterMOhm,meterTolerancePct}=config;
  const lowV=sourceV-sourceErrorMV/1000,highV=sourceV+sourceErrorMV/1000;
  const meterLo=meterMOhm*1e6*(1-meterTolerancePct/100),meterHi=meterMOhm*1e6*(1+meterTolerancePct/100);
  let maxResidual=0,solves=0,work=0;
  const profiles=graph.groups.map(group=>{
   const selected=sites.map((v,i)=>({...v,i})).filter(s=>group.nodes.includes(s.id)),cache=new Map();
   return function profile(code){
    const state=selected.map(q=>code[q.i]),key=state.join(',');
    if(cache.has(key))return cache.get(key);
    const open=[],tied=new Set(),loads=[];
    selected.forEach((q,i)=>{
     const k=state[i];if(!k)return;
     const v=q.loads[k-1];
     if(v.ohm===0)tied.add(q.id);
     else loads.push({a:q.id,b:graph.neg,ohm:v.ohm,tol:v.tol});
    });
    for(const id of group.nodes)if(!tied.has(id))open.push(id);
    const idx=k=>{
     if(k===graph.pos)return -1;
     if(k===graph.neg||tied.has(k))return -2;
     const i=open.indexOf(k);if(i<0)throw Error('存在超出计算范围的网络，停止筛选。');return i;
    };
    const edge=x=>({...x,a:idx(x.a),b:idx(x.b)});
    const edges=group.edges.concat(loads).map(edge).filter(e=>e.a!==e.b),pts=group.points.map(edge);
    const values=[],variable=[];
    for(const [i,e] of edges.entries()){
     // An inverse search evaluates an actual (already manufactured) resistance.
     const f=e.fixedActual?0:(e.id!=null?Math.max(e.tol??0,resTolerancePct):e.tol)/100;
     values.push(e.ohm);
     if(f>0)variable.push({i,min:e.ohm*(1-f),max:e.ohm*(1+f)});
    }
    // The matrix change from one conductance is rank one. Each voltage
    // difference (including a shunt meter) is linear-fractional in it with
    // denominator of constant sign. Extremes on the box occur at vertices.
    const corners=2**variable.length,n=open.length;
    work+=corners*(n**3+edges.length+pts.length+1);
    if(corners+solves>90000||work>32000000)throw Error('电阻公差组合超过计算上限。请按独立电源边界拆分。本次没有输出截断后的候选。');
    const g=empty(),windows=pts.map(t=>({i:t.index,mv:empty(),openMV:empty()}));
    for(let mask=0;mask<corners;mask++){
     for(let j=0;j<variable.length;j++){const a=variable[j];values[a.i]=mask&(1<<j)?a.max:a.min}
     const r=solve(n,edges,values,pts,!!observe);solves++;
     if(observe)observe(group,open,pts,r);
     maxResidual=Math.max(maxResidual,r.residual*highV);
     extend(g,r.g*lowV*1e6,r.g*highV*1e6);
     for(const [i,b] of r.probes.entries()){
      const w=windows[i];
      extend(w.openMV,b.v*lowV*1000,b.v*highV*1000);
      for(const meter of [meterLo,meterHi]){
       const k=b.v*1000/(1+b.r/meter);
       extend(w.mv,k*lowV,k*highV);
      }
     }
    }
    const r={g,windows};cache.set(key,r);return r;
   };
  });
  const states=[];
  function generate(code){
   const k=code.length;
   if(k<sites.length){for(let i=0;i<=sites[k].loads.length;i++)generate([...code,i]);return}
   const load={lo:0,hi:0},mv=[],openMV=[];
   for(const profile of profiles){
    const p=profile(code);
    load.lo+=p.g.lo;load.hi+=p.g.hi;
    for(const w of p.windows){mv[w.i]=w.mv;openMV[w.i]=w.openMV}
   }
   states.push({id:code.join('.'),code,load,mv,openMV});
  }
  generate([]);
  return {states,maxResidual,solves,work};
 }
 return {index,build,run,solve,boundary,boundaryNote,preferred};
})();
if(typeof module!=='undefined'&&module.exports)module.exports=IsolationNetwork;
