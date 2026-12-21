'use strict';
// One installation fault, shared by every measured switch condition. This
// only screens hypotheses. It never treats a compatible interval as proof.
const Assembly=(()=>{
 const node=typeof require==='function';
 const N=node?require('./isolation-network.js'):IsolationNetwork,P=node?require('./isolation-policy.js'):IsolationPolicy;
 const I=node?require('./isolation.js'):Isolation,IO=node?require('./circuit-io.js'):CircuitIO;
 const E=node?require('./engine.js'):Review,M=node?require('./probe-map.js'):ProbeMap;
 const Trace=node?require('./assembly-trace.js'):AssemblyTrace;
 const D=node?require('./assembly-delta.js'):AssemblyDelta;
 const {fingerprint}=node?require('./network.js'):Network;
 const {fields,number,list,instruments,constraints}=I.input;
 const modes={swap:'两只对调',stock:'同封装错拿',decade:'十倍错值',open:'漏装或开路',contact:'低态未接通'};
 const order=(a,b)=>a===b?0:a<b?-1:1;
 const unique=(xs,label)=>{if(new Set(xs).size!==xs.length)throw Error(label+' 有重复项。');return xs};
 const fail=msg=>{throw Error(msg)};
 const modeKeys=Object.keys(modes);
 function board(raw,refs,store,pcb=null){
  const c=IO.compile(raw,{},refs,store),ix=N.index(c),map=M.compare(c,pcb);
  const pack=new Map(E.itemList(raw,store).map(t=>[t.id,t.boardPack.trim()]));
  const parts=c.parts.map(t=>[t.id,t.kind,t.value,t.sku,t.mpn,!!t.dnp,pack.get(t.id),
   t.pins.map(p=>[p.no,p.name,p.net]).sort((a,b)=>order(a[0],b[0]))]).sort((a,b)=>order(a[0],b[0]));
  // A local change detector for notes. Not a credential or a meter signature.
  const id='board1-'+fingerprint([parts,c.elements.map(t=>[t.id,t.value,t.tol]).sort((a,b)=>order(a[0],b[0])),map.ok?[map.pads,map.parts]:null]);
  return {c,ix,map,pack,id,recommended:N.preferred(ix)};
 }
 function path(b,from,ref){
  const {ix,pack}=b,g=N.build(ix,from,ref);
  const resistors=g.edges.map(e=>{
   const {mpn,sku}=ix.parts.get(e.id);
   return {...e,pack:pack.get(e.id)||'',mpn:mpn||'',sku:sku||''};
  });
  if(resistors.some(e=>ix.parts.get(e.id).pins.some(p=>!p.no||ix.dups.has(e.id+'.'+p.no))))throw Error('电阻脚号不唯一，无法可靠定位。');
  const extra=g.taps.filter(t=>t.aliases.some(n=>Object.hasOwn(b.c.rails||{},n)));
  if(extra.length)throw Error('中间节点另有电源 '+extra.map(x=>x.net).join('、')+'，无法建立两端无源模型。');
  const returns=[],devices=[],supply=[];
  for(const k of [g.pos,...g.taps.map(t=>t.id)])for(const p of ix.pins.get(k)){
   if(['R','C'].includes(p.kind)||/^TP\d/i.test(p.id))continue;
   if(k!==g.pos&&/^(?:JP|SW|S)\d/i.test(p.id)){
    const pins=ix.parts.get(p.id).pins;
    const mate=pins.length===2&&pins.find(n=>n.net&&ix.net(n.net)===g.neg);
    if(mate)returns.push({net:g.taps.find(t=>t.id===k).net,pin:p.pin,ref:p.id+'.'+mate.no,id:p.id});
   }
   if(!/^(?:JP|SW|J|P|S|H|CN|X)\d/i.test(p.id)&&!ix.batteries.some(z=>z.id===p.id))(k===g.pos?supply:devices).push(p.pin+(p.name?' '+p.name:''));
  }
  const boundary=N.boundary(ix,from,ref);
  return {g,resistors,devices,supply,returns,boundary};
 }
 function candidates(v,path,states){
  const all=path.resistors,byId=new Map(all.map(x=>[x.id,x]));
  const use=unique(list(v.tests===undefined?modeKeys:v.tests,modeKeys.length,'排查类型'),'排查类型');
  for(const t of use)if(typeof t!=='string'||!Object.hasOwn(modes,t))throw Error('未知排查类型。');
  const extra=unique(list(v.extraOhm===undefined?[]:v.extraOhm,12,'备选阻值').map(x=>number(x,.1,1e8,'备选阻值 Ω')),'备选阻值').sort((a,b)=>a-b);
  const selected=unique(list(v.scope===undefined?all.map(t=>t.id):v.scope,48,'位号范围'),'位号范围')
   .map(id=>byId.get(id)||fail('位号不属于所选的正阻值电阻路径 '+String(id))).sort((a,b)=>order(a.id,b.id));
  if(!selected.length||(!use.length&&!extra.length))throw Error('至少选择一个电阻位号和一种排查类型或备选阻值。');
  const rows=[],same=(a,b)=>!!a.pack&&a.pack===b.pack;
  function push(kind,label,edits=[],contact=null){
   if(rows.length>=256)throw Error('候选超过 256 项，请收窄位号或排查类型。本轮未使用截断结果。');
   const id=kind==='normal'?'normal':kind+':'+JSON.stringify(contact??edits.map(t=>[t.id,t.ohm]));
   rows.push({id,kind,label,edits,contact});
  }
  const edit=(a,ohm,tol=a.tol)=>({id:a.id,before:a.ohm,ohm,tol});
  push('normal','按图装配');
  for(const [i,a] of selected.entries()){
   if(use.includes('swap'))for(const b of selected.slice(i+1)){
    if(same(a,b)&&a.ohm!==b.ohm)push('swap',a.id+' ↔ '+b.id+' 对调',[edit(a,b.ohm,b.tol),edit(b,a.ohm,a.tol)]);
   }
   if(use.includes('open'))push('open',a.id+' 开路',[edit(a,null)]);
   const alternatives=new Map();
   function add(kind,value,tol){
    if(value===a.ohm||value<.1||value>1e8)return;
    const old=alternatives.get(value);
    alternatives.set(value,{kind:old?.kind||kind,tol:Math.max(old?.tol||0,a.tol,tol)});
   }
   if(use.includes('stock'))for(const b of all)if(same(a,b))add('stock',b.ohm,b.tol);
   if(use.includes('decade'))for(const k of [.1,10])add('decade',+(a.ohm*k).toPrecision(14),a.tol);
   for(const n of extra)add('extra',n,a.tol);
   for(const [ohm,{kind,tol}] of alternatives)
    push(kind,a.id+' 装成 '+E.ohms(ohm),[edit(a,ohm,tol)]);
  }
  if(use.includes('contact'))for(const site of new Set(states.flatMap(s=>s.low))){
   const target=path.returns.find(t=>t.net===site);
   push('contact',(target?target.id+' · ':'')+site+' 未拉低',[],site);
  }
  const missingPack=selected.filter(x=>!x.pack&&(use.includes('stock')||use.includes('swap'))).map(x=>x.id);
  if(rows.length===1)throw Error('所选范围没有可比较的故障候选。检查阻值、同封装字段和已选低态。');
  return {rows,tests:use.slice().sort(),scope:selected.map(x=>x.id),extra,missingPack};
 }

 // Keep the physical topology of every unaffected group. After an open,
 // voltages touching an unanchored island are unknown. They cannot eliminate
 // that hypothesis or be recommended as the next probe.
 function solver(g,limits){
  const stats={solves:0,profiles:0,hits:0,work:0,maxResidual:0};
  const groups=g.groups.map(group=>{
   const cache=new Map();
   function evaluate(row,low){
    const tied=group.nodes.filter(k=>low.has(k));
    const changes=row.edits.filter(z=>group.edges.some(e=>e.id===z.id));
    const key=JSON.stringify([tied,changes]);
    if(cache.has(key)){stats.hits++;return cache.get(key)}
    const pin=n=>tied.includes(n)?g.neg:n;
    const link=t=>({...t,a:pin(t.a),b:pin(t.b)});
    const edges=group.edges.flatMap(e=>{
     const z=changes.find(z=>z.id===e.id);
     if(z?.ohm===null)return [];
     const q=link(z?{...e,ohm:z.ohm,tol:z.tol,fixedActual:z.actual===true}:e);
     return q.a===q.b?[]:[q];
    });
    const known=new Set([g.pos,g.neg]);
    for(let n=-1;n!==known.size;){
     n=known.size;
     for(const e of edges){
      if(known.has(e.a))known.add(e.b);
      if(known.has(e.b))known.add(e.a);
     }
    }
    const anchored=p=>known.has(p.a)&&known.has(p.b);
    const sub={nodes:group.nodes.filter(n=>!tied.includes(n)&&known.has(n)),
     edges:edges.filter(anchored),points:group.points.map(link).filter(anchored)};
    const r=N.run({pos:g.pos,neg:g.neg,groups:[sub]},{...limits,sites:[]});
    stats.solves+=r.solves;stats.work+=r.work;stats.profiles++;
    stats.maxResidual=Math.max(stats.maxResidual,r.maxResidual);
    if(stats.work>42000000||stats.solves>160000)throw Error('全部候选的公差组合超出计算上限。请缩小位号或工况范围，未以抽样代替。');
    const value=r.states[0];cache.set(key,value);return value;
   }
   return {group,evaluate};
  });
  function predict(row,condition){
   const low=new Set(condition.sites.filter(t=>t.net!==row.contact).map(t=>t.id));
   const load={lo:0,hi:0},mv=[],openMV=[],blocks=[];
   for(const {group,evaluate} of groups){
    const q=evaluate(row,low);blocks.push(q.load);
    load.lo+=q.load.lo;load.hi+=q.load.hi;
    for(const p of group.points){
     mv[p.index]=q.mv[p.index]??null;
     openMV[p.index]=q.openMV[p.index]??null;
    }
   }
   return {load,mv,openMV,blocks};
  }
  return {predict,stats};
 }

 // Fix all other component tolerances at a vertex. With one positive
 // resistance varied, each reading is linear-fractional (even with a meter
 // spanning two nodes). Its extrema on a closed interval occur at either
 // end. Taking the outer hull across all vertices is conservative. Test
 // both halves when needed: different observations may have opposite slopes.
 function inferValues(scope,model,conditions,predict,rules,limits){
  const estimates=[];
  const box=(a,b)=>({lo:Math.min(a.lo,b.lo),hi:Math.max(a.hi,b.hi)});
  const hull=(x,y)=>x.map((a,j)=>box(a,y[j]));
  let tests=0;
  for(const id of scope){
   const design=model.resistors.find(e=>e.id===id),memo=new Map();
   function sample(ohm){
    if(memo.has(ohm))return memo.get(ohm);
    if(++tests>5200)throw Error('连续阻值反查超过计算上限，请缩小位号范围。');
    const x={mv:[],openMV:[],loads:[],blocks:[]};
    for(const c of conditions){
     const q=predict({edits:[{id,ohm,actual:true}]},c);
     x.mv.push(...q.mv);x.openMV.push(...q.openMV);x.loads.push(q.load);x.blocks.push(q.blocks);
    }
    memo.set(ohm,x);return x;
   }
   const read=(a,q)=>q.kind==='current'?a.loads[q.condition]:a.mv[q.index];
   function edge(lo,hi,left){
    const x=sample(lo),y=sample(hi);
    for(const q of rules){
     // A difference of two linear-fractional readings need not be
     // monotone. Enclose each block first, then intersect all A/B/A data.
     if(q.kind==='delta'){if(!D.fit(q,x,limits,y).ok)return null;continue}
     const a=read(x,q),b=read(y,q);
     if(Math.max(a.hi,b.hi)<q.lo-1e-7||Math.min(a.lo,b.lo)>q.hi+1e-7)return null;
    }
    if(hi/lo<=1.001)return left?lo:hi;
    const mid=Math.sqrt(lo*hi);
    return left?(edge(lo,mid,true)??edge(mid,hi,true)):(edge(mid,hi,false)??edge(lo,mid,false));
   }
   const lo=edge(.1,1e8,true);
   if(lo===null)continue;
   const hi=edge(.1,1e8,false),x=sample(lo),y=sample(hi);
   const mv=hull(x.mv,y.mv),openMV=hull(x.openMV,y.openMV),loads=hull(x.loads,y.loads);
   const display=mv.map(p=>({lo:p.lo-limits.meterErrorMV-1e-7,hi:p.hi+limits.meterErrorMV+1e-7}));
   estimates.push({id:'unknown:'+id,kind:'unknown',ref:id,before:design.ohm,ohm:{lo,hi},
    label:id+' 实际阻值存疑',lowLimit:lo===.1,highLimit:hi===1e8,loads,mv,openMV,display,blocks:x.blocks.map((q,i)=>D.groupHull(q,y.blocks[i]))});
  }
  return {estimates,tests};
 }
 function merge(keep,estimates){
  const bounded=new Set(estimates.map(t=>t.ref));
  return keep.filter(s=>!(['stock','decade','extra'].includes(s.kind)&&bounded.has(s.edits[0].id))).concat(estimates);
 }
 // Recompute the missing comparison independently. A discrete count alone
 // can hide the disappearance of two off-list resistance intervals.
 function compareLast(q,expanded,rules,pool,context){
  const {scope,model,conditions,limits,infer}=context;
  const prior=rules.filter(rule=>rule!==q),previous=expanded.filter(s=>prior.every(rule=>rule.test(s)));
  let estimates=[];
  if(infer&&!previous.includes(expanded[0])){
   const isolated=solver(model.g,limits);
   try{estimates=inferValues(scope,model,conditions,isolated.predict,prior,limits).estimates}
   catch(error){
    if(!/计算上限/.test(error.message))throw error;
    return {skipped:true,reason:'去掉末组对照后的独立复算超出预算，未报告变化门槛。'};
   }
  }
  const before=merge(previous,estimates);
  const entries=before.map(s=>{
   const {physical}=D.bounds(q,s,limits);
   // When the nominal case first becomes infeasible, the inverse pass
   // starts and may subsume a discrete value. Never call that an exclusion.
   const same=pool.some(t=>t.id===s.id);
   const merged=!same&&['stock','decade','extra'].includes(s.kind)&&pool.some(t=>t.kind==='unknown'&&t.ref===s.edits[0]?.id&&q.test(s));
   return {id:s.id,label:s.label,physical,retained:same||merged,driftFloorUA:D.threshold(q,s,limits)};
  });
  const added=pool.filter(s=>!entries.some(t=>s.id===t.id)).map(s=>s.label);
  return {before:entries.length,after:pool.length,entries,added};
 }
 function guide(rows,normal,points,seen,conditions,g){
  const floats=points.filter(p=>rows.some(s=>!s.mv[p.index]));
  const excluded=new Set([...seen,...floats.map(p=>p.key)]);
  const choice=P.inspect(rows,points,excluded);
  const status=!rows.length?'conflict':rows.length>1?'ambiguous':rows[0].kind==='normal'?'nominal':'suspect';
  if(status==='suspect'){
   const unique=rows[0];
   // A voltage complement or a second pair of pads can catch transcription
   // and contact errors. It is not a statistically independent observation.
   const pair=p=>{
    const low=conditions[p.condition].sites.filter(t=>t.net!==unique.contact);
    const wire=n=>low.some(t=>t.id===n)?g.neg:n;
    return JSON.stringify([p.condition,...[wire(p.a),wire(p.b)].sort()]);
   };
   const used=new Set(points.filter(p=>seen.has(p.key)).map(pair));
   const probes=points.filter(p=>!excluded.has(p.key)&&!used.has(pair(p))).map(p=>{
    const x=normal.display[p.index],y=unique.display[p.index];
    return {...p,expected:y,nominal:x,gap:Math.max(x.lo-y.hi,y.lo-x.hi)};
   }).filter(p=>p.gap>0).sort((a,b)=>Number(/^TP\d/i.test(b.red))-Number(/^TP\d/i.test(a.red))||b.gap-a.gap);
   if(probes.length)choice.verify=probes[0];
  }
  return {status,choice,floating:floats.map(p=>p.key)};
 }

 // When all currently reachable voltages overlap, report either the
 // precision a *separate* current reading would require, or a different
 // documented jumper condition. Never instruct a short on an arbitrary pin.

 function currentTest(bands,width=0){
  const expanded=bands.map(t=>({lo:t.lo-width/2-1e-7,hi:t.hi+width/2+1e-7}));
  const worst=P.children(bands.map((_,i)=>i),expanded)[0].length;
  if(worst===bands.length){
   const finer=width>0&&currentTest(bands);
   return finer?{...finer,needsTighter:true}:null;
  }
  let gap=Infinity;
  for(const [i,x] of bands.entries())for(let j=0;j<i;j++){
   const y=bands[j],d=Math.max(x.lo-y.hi,y.lo-x.hi);
   if(d>width+2e-7)gap=Math.min(gap,d);
  }
  return gap>1e-5&&Number.isFinite(gap)?{worst,gapUA:gap}:null;
 }
 function alternatives(rows,model,conditions,rules,choice,predict,limits,tests,reported){
  if(rows.length<2||choice.next)return;
  const {returns,devices,supply,g}=model;
  // Rank possible follow-ups against the previously declared worst current
  // resolution. A future reading still requires a fresh background bound.
  const width=Math.max(0,...reported.filter(q=>q.totalUA!==undefined).map(q=>2*q.currentErrorUA+q.otherUA.hi-q.otherUA.lo));
  for(const c of conditions){
   if(rules.some(q=>q.condition===c.index&&q.kind==='current'))continue;
   const test=currentTest(rows.map(s=>s.loads[c.index]),width);
   const better=(test?.needsTighter?1:0)-(choice.current?.needsTighter?1:0);
   if(test&&(!choice.current||better<0||!better&&test.worst<choice.current.worst))choice.current={condition:c.index,label:c.label,...test};
  }
  if(choice.current&&!choice.current.needsTighter||devices.length||supply.length||conditions.length>=6||!returns.length||returns.length>6)return;
  const anchors=returns.map(t=>t.net);
  if(new Set(anchors).size!==anchors.length||conditions.some(c=>c.low.some(x=>!anchors.includes(x))))return;
  if(g.points.length*rows.length**2*returns.length>3000000)return;
  const previous=conditions.at(-1),seen=new Set(conditions.map(c=>JSON.stringify(c.low)));
  const candidates=[],names=low=>low.length?low.map(n=>returns.find(q=>q.net===n).id).join('、')+' 对应网络为低态，其他为高阻':'所有已识别返回端均为高阻';
  const append=low=>{
   low.sort(order);const k=JSON.stringify(low);if(seen.has(k))return;seen.add(k);
   const edits=returns.filter(t=>previous.low.includes(t.net)!==low.includes(t.net));
   const sites=low.map(n=>g.taps.find(t=>t.net===n));
   const possible=rows.slice();
   // A contact that has never been closed may itself be faulty.
   if(tests.includes('contact')&&rows.some(s=>s.kind==='normal'))for(const n of low){
    if(!conditions.some(c=>c.low.includes(n)))possible.push({id:'new:'+n,contact:n,edits:[],label:n+' 未拉低'});
   }
   if(possible.length>256)return;
   const union=(x,y)=>({lo:Math.min(x.lo,y.lo),hi:Math.max(x.hi,y.hi)});
   const wide=(u,v)=>u.map((x,i)=>union(x,v[i]));
   const potential=possible.map(s=>{
    let v;
    if(s.kind==='unknown'){
     const read=ohm=>predict({edits:[{id:s.ref,ohm,actual:true}]},{sites});
     const a=read(s.ohm.lo),b=read(s.ohm.hi);
     v={load:union(a.load,b.load),mv:wide(a.mv,b.mv),openMV:wide(a.openMV,b.openMV)};
    }else v=predict(s,{sites});
    const display=v.mv.map(x=>x&&({lo:x.lo-limits.meterErrorMV-1e-7,hi:x.hi+limits.meterErrorMV+1e-7}));
    return {...v,id:s.id,label:s.label,display};
   });
   const usable=g.points.filter(p=>potential.every(s=>s.mv[p.index]));
   const probe=P.inspect(potential,usable,new Set()).next;
   const current=currentTest(potential.map(v=>v.load),width);
   if(!probe&&!current)return;
   const info={low,label:names(low),changes:edits.map(t=>t.id),id:edits.map(t=>t.id).join('、'),cost:edits.length};
   if(probe)candidates.push({...info,kind:'voltage',red:probe.red,black:probe.black,point:probe.key,worst:probe.worst,
    bands:potential.map(t=>({label:t.label,range:t.display[probe.index]}))});
   if(current)candidates.push({...info,kind:'current',...current,bands:potential.map(t=>({label:t.label,range:t.load}))});
  };
  for(const n of anchors)append(previous.low.includes(n)?previous.low.filter(k=>k!==n):[...previous.low,n]);
  for(const n of anchors)append([n]);
  append([]);
  // Prefer voltage checks while they can split hypotheses, without requiring
  // a new background-current bound. Then minimize remaining cases and changes.
  candidates.sort((a,b)=>Number(!!a.needsTighter)-Number(!!b.needsTighter)||Number(a.kind==='current')-Number(b.kind==='current')||a.worst-b.worst||a.cost-b.cost||(b.gapUA||0)-(a.gapUA||0));
  if(candidates.length&&!(choice.current&&candidates[0].needsTighter))choice.change=candidates[0];
 }
 function run(b,v){
  fields(v,['origin','from','ref','sourceV','sourceErrorMV','resTolerancePct','meterMOhm','meterTolerancePct','meterErrorMV',
   'conditions','comparisons','infer','scope','tests','extraOhm','confirmed','binding','passiveConfirmed'],'装配反查条件');
  if(typeof v.origin!=='string'||!Object.hasOwn(I.origins,v.origin))throw Error('请选择 plan、scenario 或 entered。');
  if(v.infer!==undefined&&typeof v.infer!=='boolean')throw Error('infer 应为布尔值。');
  const {limits}=instruments(v),model=path(b,v.from,v.ref),{g,returns,resistors,devices,supply}=model;
  const points=[],rules=[],seen=new Set(),sets=new Set();
  const conditions=list(v.conditions,6,'工况').map((c,i)=>{
   fields(c,['low','totalUA','currentErrorUA','otherUA','readings','skip'],'工况 '+(i+1));
   const sites=list(c.low,32,'已知低态').map(n=>g.taps.find(t=>t.aliases.includes(n))||fail('已知低态不在当前中间网络 '+String(n)))
    .sort((a,b)=>order(a.net,b.net));
   const low=unique(sites.map(t=>t.net),'已知低态（含零欧别名）');
   const k=JSON.stringify(low);if(sets.has(k))throw Error('有重复工况。请把同一工况的读数填在一起。');sets.add(k);
   const label=low.length?low.map(t=>{const r=returns.find(q=>q.net===t);return r?r.id+' · '+t:t}).join(' + ')+' 低态':'全部高阻';
   const offset=points.length,key=p=>i+'/'+p;
   for(const p of g.points)points.push({...p,index:p.index+offset,condition:i,point:p.key,key:key(p.key),conditionLabel:label});
   for(const r of list(c.readings??[],80,'电压读数'))fields(r,['point','mv'],'电压读数');
   const q=constraints({...c,origin:v.origin,meterErrorMV:limits.meterErrorMV},g);
   for(const r of q.rules){
    const isTotal=r.key==='total';
    rules.push({...r,condition:i,kind:isTotal?'current':'voltage',index:isTotal?null:r.index+offset,
     key:key(r.key),caption:label+' · '+r.caption});
   }
   for(const id of q.seen)seen.add(key(id));
   return {index:i,low,sites,label};
  });
  if(!conditions.length)throw Error('请至少指定一种工况。');
  const boundary=model.boundary,advice=N.boundaryNote(boundary);
  if(!boundary.chosen&&boundary.alternatives.length&&conditions.some(t=>!t.low.length))throw Error(advice);
  if(boundary.chosen?.length===g.edges.length&&conditions.every(t=>!t.low.length)){
   const ohm=boundary.chosen.reduce((a,t)=>a+t.ohm,0),ua=limits.sourceV/ohm*1e6;
   boundary.series={ohm,ua,mah30:ua*720/1000};
  }
  const comparisons=D.read(v,conditions,g,limits,b);
  rules.push(...comparisons);
  if(rules.length+2*comparisons.length>80)throw Error('单次排查最多接受 80 项读数。');
  const {rows,tests,scope,extra,missingPack}=candidates(v,model,conditions);
  if(points.length*rows.length>50000||points.length*rows.length**2>7500000)throw Error('工况与候选组合过多，请缩小位号、工况或排查范围。');
  const binding='assembly1-'+fingerprint([b.id,g.from,g.ref,g.edges,g.points,conditions.map(s=>s.low),limits,scope,tests,extra,v.infer!==false]);
  if(v.origin==='entered'){
   if(v.passiveConfirmed!==undefined&&v.passiveConfirmed!==true)throw Error('被动工况确认必须为 true。');
   if(v.binding!==binding||v.confirmed!==true)throw Error('手录读数必须绑定当前工程、测量条件和逐项确认。条件变化后请清空读数并重新确认。');
   if(devices.length&&v.passiveConfirmed!==true)throw Error('中间节点有 '+devices.slice(0,6).join('、')+'。请确认它们在全部工况下均不驱动，且泄漏可忽略。');
  }else if(v.confirmed!==undefined||v.binding!==undefined||v.passiveConfirmed!==undefined)throw Error('仅手录模式可提供确认和 binding。');
  const {predict,stats}=solver(g,limits);
  const expanded=rows.map(row=>{
   const mv=[],openMV=[],loads=[],blocks=[];
   for(const condition of conditions){
    const q=predict(row,condition);
    loads.push(q.load);blocks.push(q.blocks);mv.push(...q.mv);openMV.push(...q.openMV);
   }
   const display=mv.map(x=>x&&({lo:x.lo-limits.meterErrorMV-1e-7,hi:x.hi+limits.meterErrorMV+1e-7}));
   return {...row,loads,mv,openMV,display,blocks};
  });
  // Independent outer bounds for separate readings, including possible
  // source drift. Matching several windows is necessary, never sufficient.
  for(const q of rules)q.test=s=>{
   if(q.kind==='delta')return D.fit(q,s,limits).ok;
   const r=q.kind==='current'?s.loads[q.condition]:s.mv[q.index];
   return !r||r.hi>=q.lo-1e-7&&r.lo<=q.hi+1e-7;
  };
  const {keep,history,conflict}=P.filter(expanded,rules);
  const normal=expanded[0],compatible=keep.includes(normal);
  // For each reading show exactly what the meter would display on the
  // as-designed board. The current interval includes the separately bounded
  // background. A floating open is never reported as a measured zero.
  for(const [i,q] of rules.entries()){
   if(q.kind==='delta'){
    const {ok:consistent,predicted}=D.fit(q,normal,limits);
    Object.assign(history[i],{predicted,consistent,unit:'µA'});continue;
   }
   const k=v.conditions[q.condition],s=normal.loads[q.condition];
   const predicted=q.kind==='current'?{lo:s.lo+k.otherUA.lo-k.currentErrorUA,hi:s.hi+k.otherUA.hi+k.currentErrorUA}:normal.display[q.index];
   Object.assign(history[i],{predicted,consistent:q.test(normal),unit:q.kind==='current'?'µA':'mV'});
  }
  const inverse=v.infer!==false&&!compatible?inferValues(scope,model,conditions,predict,rules,limits):{estimates:[],tests:0};
  // Merge discrete substitutions at an already bounded reference, keeping the
  // explicit matches in "remaining" for inspection. Opens stay separate.
  const pool=merge(keep,inverse.estimates);
  const {choice,status,floating}=guide(pool,normal,points,seen,conditions,g);
  const targets=pool.map(s=>s.ref?[s.ref]:s.edits?.map(e=>e.id).sort()||[]);
  const sameParts=targets.length&&targets[0].length&&targets.every(x=>JSON.stringify(x)===JSON.stringify(targets[0]))?targets[0]:[];
  alternatives(pool,model,conditions,rules,choice,predict,limits,tests,v.conditions);
  const offers=D.options(conditions,g,returns,comparisons);
  if(pool.length>1&&!choice.next&&!choice.change){
   const best=D.suggest(offers,pool,model,limits,predict);
   if(best)choice.delta=best;
  }
  const evidence=comparisons.map(q=>{
   const {test,...data}=q;
   return {...data,normal:D.fit(q,normal,limits),matches:pool.map(s=>({id:s.id,label:s.label,...D.fit(q,s,limits)}))};
  });
  if(evidence.length)evidence.at(-1).audit=compareLast(comparisons.at(-1),expanded,rules,pool,
   {scope,model,conditions,limits,infer:v.infer!==false});
  // Internal group envelopes are cheap to reproduce, not part of records.
  for(const s of [...expanded,...inverse.estimates])delete s.blocks;
  const notes=['仅比较按图装配和一次装配偏差。吻合只表示读数相容，不证明故障或合格。',
   '仅算所选电阻路径的稳态直流。电流读数须移开电压表。每次电压读数只接一只表，其余未选节点按高阻处理。'];
  if(advice)notes.unshift(advice);
  if(comparisons.length)notes.push('往返对照的 A、B、A 三笔电流共用同一装配假设。其余负载为非负，任意两次变化须在独立给定的范围内。回到 A 能检查部分漂移，不能证明 B 期间的其他负载没变。');
  if(comparisons.some(t=>t.capture?.otherChanges.length))notes.unshift('另有未核实的数字通道发生变化。若涉及其他负载或唤醒，请暂停定位，核对波形并指定应保持不变的静默引脚。');
  if(devices.length)notes.push('中间节点连接 '+devices.join('、')+'。有输出驱动、钳位、漏电或未稳定时不适用。');
  if(supply.length)notes.push('供电还连接 '+supply.join('、')+'。单笔电流需已知其余电流范围。往返对照只需已知其他负载最大变化。');
  if(g.aliases.length)notes.push('零欧按已接通处理，未筛查其开路 '+g.aliases.join('、')+'。');
  if(missingPack.length)notes.push('封装名缺失，未做同封装互换或错拿筛查 '+missingPack.join('、')+'。');
  if(inverse.tests)notes.push('按图不符，另逐个反推单一实际阻值。仅给 0.1 Ω 至 100 MΩ 内的保守外界，区间内可能有空隙。');
  if(floating.length)notes.push('部分开路会使节点悬空，涉及这些节点的读数不排除此类候选，也不作为下一测点。');
  if(!b.map.ok)notes.push(b.map.reason);
  if(choice.blockedPairs)notes.push('现有工况、误差及可用测点下有 '+choice.blockedPairs+' 对候选不能保证分开。');
  const states=conditions.map(({index,low,label})=>({index,low,label}));
  return {schema:1,origin:v.origin,caption:I.origins[v.origin],binding,boardId:b.id,from:g.from,ref:g.ref,
   limits,resistors,scope,tests,extraOhm:extra,returns,devices,supply,boundary,conditions:states,points,
   count:rows.length,history,catalogConflict:conflict,status,normal,compatible,remaining:keep,choice,inverse,
   comparisons:evidence,comparisonOptions:offers,
   pool:pool.map(s=>s.id),sameParts,
   floating,notes,stats};
 }
 // Permit an explicitly confirmed append only. The board, instruments,
 // earlier conditions and observations must all remain unchanged.
 function appendCondition(b,c,confirm=false){
  const current=run(b,c),change=current.choice.change;
  if(!change)throw Error('当前没有可追加的跳帽工况。');
  const next=structuredClone(c);next.conditions.push({low:change.low.slice()});
  if(c.origin==='entered'){
   if(confirm!==true)throw Error('追加前请确认同一块板、仪表和稳态。');
   const {binding,confirmed,passiveConfirmed,comparisons,...plain}=next;
   const plan={...plain,origin:'plan',conditions:next.conditions.map(t=>({low:t.low}))};
   next.binding=run(b,plan).binding;
  }
  run(b,next);return next;
 }
 function addComparison(b,c,pair,readings){
  const current=run(b,c);
  const offer=current.comparisonOptions.find(t=>t.site===pair.site&&(t.a===pair.a&&t.b===pair.b||t.a===pair.b&&t.b===pair.a));
  if(!offer)throw Error('请重新选择此工程中只改变一个低态的两组工况。');
  const next=structuredClone(c);
  if(offer.addLow){
   next.conditions.push({low:offer.addLow.slice()});
   if(c.origin==='entered'){
    const {binding,confirmed,passiveConfirmed,comparisons,...plain}=next;
    next.binding=run(b,{...plain,origin:'plan',conditions:next.conditions.map(t=>({low:t.low}))}).binding;
   }
  }
  (next.comparisons??=[]).push({...readings,a:pair.a,b:pair.b});
  run(b,next);return next;
 }
 function addTrace(b,c,text,options){
  fields(options,['a','b','site','errorUA','driftUA','confirmed','trace'],'采样映射');
  const {site,errorUA,driftUA,confirmed,trace}=options;
  const values=Trace.extract(text,trace,c.origin,site,{board:b,from:c.from,ref:c.ref});
  return addComparison(b,c,options,{...values,errorUA,driftUA,...(confirmed===undefined?{}:{confirmed})});
 }
 return {board,path,run,modes,appendCondition,addComparison,addTrace};
})();
if(typeof module!=='undefined'&&module.exports)module.exports=Assembly;
