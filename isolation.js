'use strict';
// Independent passive hypotheses. No observations enter the board-wide
// current budget, normal design checks, or a different revision.
const Isolation=(()=>{
 const node=typeof require==='function';
 const N=node?require('./isolation-network.js'):IsolationNetwork,P=node?require('./isolation-policy.js'):IsolationPolicy;
 const origins={plan:'投板前推演',scenario:'假设读数演练',entered:'手录读数 · 待独立核对'};
 const fmt=(n,d=4)=>String(+n.toFixed(d));
 const ordered=(a,b)=>a===b?0:a<b?-1:1;
 const fields=(obj,keys,label)=>{
  if(!obj||typeof obj!=='object'||Array.isArray(obj))throw Error(label+' 需要一个对象。');
  for(const k of Object.keys(obj))if(!keys.includes(k))throw Error(label+' 包含未知字段 '+k.slice(0,50));
 };
 function number(n,min,max,label){
  if(!Number.isFinite(n)||n<min||n>max)throw Error(label+' 应为 '+min+' 至 '+max+' 之间的数。');
  return n;
 }
 const list=(v,limit,caption)=>{
  if(!Array.isArray(v)||v.length>limit)throw Error(caption+' 需是数组，最多 '+limit+' 项。');
  return v;
 };
 function prepare(g,v){
  const picked=v.sites===undefined?g.taps.filter(t=>t.possible).map(t=>({net:t.net})):v.sites;
  const unique=new Set();let count=1;
  const sites=list(picked,v.model==='single'?32:8,'待查网络').map(x=>{
   fields(x,['net','loads'],'待查网络');
   const t=g.taps.find(t=>t.aliases.includes(x.net));
   if(!t||unique.has(t.id))throw Error('待查网络不在这条电阻路径上或有重复（含零欧别名）。');
   unique.add(t.id);
   if(v.model==='single'){
    if(x.loads!==undefined)throw Error('单一未知负载按连续阻值反推，请移除预设 loads。');
    return {id:t.id,net:t.net,point:t.point};
   }
   const used=new Set();
   const loads=list(x.loads===undefined?[{ohm:0}]:x.loads,4,'负载').map(y=>{
    fields(y,['ohm','tol'],'负载');
    const ohm=number(y.ohm,0,1e8,'负载 Ω'),tol=number(y.tol===undefined&&ohm===0?0:y.tol,0,50,'负载公差 %');
    if(ohm===0&&tol!==0||ohm>0&&ohm<.1||used.has(ohm))throw Error('每个负载须唯一，0 表示理想低态且公差为 0，非零值须至少 0.1 Ω。');
    used.add(ohm);return {ohm,tol};
   });
   if(!loads.length)throw Error('请给待查网络设置至少一种可能负载。');
   count*=loads.length+1;
   return {id:t.id,net:t.net,point:t.point,loads};
  });
  if(!sites.length)throw Error('未选到待查网络，请选择供电与参考之间的中间网络。');
  if(count>256)throw Error('可能组合超过 256 种，请缩小待查范围，本次未筛选。');
  return sites;
 }
 const sourceRange=v=>({lo:v.sourceV-v.sourceErrorMV/1000,hi:v.sourceV+v.sourceErrorMV/1000});
 // Every linear passive response is proportional to the same positive source
 // voltage. Intersect its possible values after each independent observation.
 function coefficients(box,full){
  return {lo:box.lo/(box.lo<0?full.hi:full.lo),hi:box.hi/(box.hi<0?full.lo:full.hi)};
 }
 function restrict(s,rules,full){
  const v={...full};
  function le(k,b){
   if(k===0)return b>=0;
   if(k>0)v.hi=Math.min(v.hi,b/k);
   else v.lo=Math.max(v.lo,b/k);
   return v.lo<=v.hi;
  }
  for(const q of rules){
   const y=coefficients(q.key==='total'?s.load:s.mv[q.index],full);
   if(!le(y.lo,q.hi+1e-7)||!le(-y.hi,-q.lo+1e-7))return null;
  }
  return v;
 }
 function refine(box,full,v){
  const q=coefficients(box,full);
  return {lo:q.lo*(q.lo<0?v.hi:v.lo),hi:q.hi*(q.hi<0?v.lo:v.hi)};
 }
 function constraints(v,g){
  const rules=[],seen=new Set(),point=key=>g.points.find(p=>p.key===key);
  if(v.totalUA!==undefined){
   number(v.totalUA,0,1e8,'同边界总电流 µA');number(v.currentErrorUA,0,1e8,'电流绝对误差 µA');
   fields(v.otherUA,['lo','hi'],'同边界中其余电流 otherUA');
   const {lo,hi}=v.otherUA;
   number(lo,0,1e8,'其余电流下限 µA');number(hi,lo,1e8,'其余电流上限 µA');
   rules.push({key:'total',caption:'总电流（未接电压表）',value:v.totalUA,lo:v.totalUA-v.currentErrorUA-hi,hi:v.totalUA+v.currentErrorUA-lo});
  }else if(v.currentErrorUA!==undefined||v.otherUA!==undefined)throw Error('未给总电流，请一并移除电流误差及其他电流区间。');
  for(const r of list(v.readings===undefined?[]:v.readings,80,'电压读数')){
   fields(r,['point','mv','normalMV','normalConfirmed'],'电压读数');
   const p=point(r.point),x=number(r.mv,-1e6,1e6,'电压读数 mV');
   if(!p||seen.has(p.key))throw Error('读数对应的测点未知或重复，请核对测点编号。');
   seen.add(p.key);
   const rule={key:p.key,index:p.index,value:x,caption:p.red+' − '+p.black,lo:x-v.meterErrorMV,hi:x+v.meterErrorMV};
   if(r.normalMV!==undefined){
    if(v.model!=='single'||p.kind!=='node')throw Error('同板高阻基准仅支持未知阻值反推中的节点对参考端电压。');
    rule.normalMV=number(r.normalMV,-1e6,1e6,'高阻基准 mV');
    if(v.origin==='entered'&&r.normalConfirmed!==true)throw Error('请先确认基准时为高阻，且为同一块板、同一只表及量程。');
   }
   if(r.normalConfirmed!==undefined&&(r.normalMV===undefined||v.origin!=='entered'))throw Error('仅手录高阻基准时可确认同板条件。');
   rules.push(rule);
  }
  for(const k of list(v.skip===undefined?[]:v.skip,80,'跳过的测点')){
   if(!point(k)||seen.has(k))throw Error('跳过的测点未知、重复或有读数，请先撤销该读数。');
   seen.add(k);
  }
  if(v.origin==='plan'&&rules.length)throw Error('投板前推演不接受读数，假设值请选择 scenario 演练。');
  return {rules,seen};
 }
 function stamp(c,g,limits,sites){
  // Drift guard, not an attestation of authorship or measurement.
  const triage=node?require('./triage.js'):Triage;
  const parts=c.parts.map(t=>[t.id,t.kind,t.value,t.mpn,!!t.dnp,t.pins.map(p=>[p.no,p.name,p.net]).sort((a,b)=>ordered(a[0],b[0]))]).sort((a,b)=>ordered(a[0],b[0]));
  return 'iso1-'+triage.fingerprint([parts,g.from,g.ref,g.edges,g.points,limits,sites]);
 }
 const loadName=x=>!x?'高阻':!x.ohm?'理想低态':fmt(x.ohm)+' Ω';
 function describeState(sites,code){
  const xs=sites.flatMap((t,i)=>code[i]?[t.net+' '+loadName(t.loads[code[i]-1])]:[]);
  return xs.length?xs.join('、')+(xs.length<sites.length?'，其余高阻':''):'所选网络全部高阻';
 }
 function discrete(graph,sites,limits,full,rules){
  const {states,solves,maxResidual}=N.run(graph,{...limits,sites});
  const {keep,history,conflict}=P.filter(states,rules,(s,a)=>!!restrict(s,a,full));
  const remaining=keep.map(s=>{
   const source=restrict(s,rules,full),narrow=box=>refine(box,full,source);
   const mv=s.mv.map(narrow),openMV=s.openMV.map(narrow);
   return {...s,source,load:narrow(s.load),mv,openMV,label:describeState(sites,s.code)};
  });
  return {count:states.length,solves,maxResidual,remaining,history,conflict};
 }
 function instruments(v){
  const limits={
   sourceV:number(v.sourceV,.001,100,'端间电压 V'),sourceErrorMV:number(v.sourceErrorMV,0,100000,'端间误差 mV'),
   resTolerancePct:number(v.resTolerancePct,0,50,'电阻公差下限 %'),meterMOhm:number(v.meterMOhm,.001,100000,'电压表输入阻抗 MΩ'),
   meterTolerancePct:number(v.meterTolerancePct,0,50,'输入阻抗公差 %'),meterErrorMV:number(v.meterErrorMV,0,100000,'电压表总误差 mV')
  };
  const full=sourceRange(limits);if(full.lo<.000001)throw Error('电压扣除误差后必须大于零。');
  return {limits,full};
 }
 function run(c,v,env={}){
  fields(v,['origin','model','from','ref','sourceV','sourceErrorMV','resTolerancePct','meterMOhm','meterTolerancePct','meterErrorMV','sites','totalUA','currentErrorUA','otherUA','readings','skip','confirmed','binding'],'测点条件 isolation');
  if(v.model!==undefined&&!['states','single'].includes(v.model))throw Error('model 应选择 states 或 single。');
  if(!Object.hasOwn(origins,v.origin))throw Error('测点条件 origin 请选择 plan、scenario 或 entered。');
  const {limits,full}=instruments(v);
  const ix=N.index(c),graph=N.build(ix,v.from,v.ref),sites=prepare(graph,v);
  const {rules,seen}=constraints(v,graph),binding=stamp(c,graph,limits,sites);
  const changed=Object.keys(env.overrides||{}).length>0;
  if(v.origin==='entered'){
   if(changed)throw Error('手录读数不能用于临时改值，请恢复原网表。');
   if(v.confirmed!==true||v.binding!==binding)throw Error('手录读数需要对应当前工程、仪表和边界的 binding。请先推演并重新确认这组工况。');
  }else if(v.binding!==undefined||v.confirmed!==undefined)throw Error('仅手录模式可设置确认与 binding，请移除旧确认。');
  const extra=graph.taps.filter(t=>t.aliases.some(n=>Object.hasOwn(c.rails||{},n)));
  if(extra.length)throw Error('中间网络另有供电条件 '+extra.map(t=>t.net).join('、')+'，双端无源模型不适用。');
  const single=v.model==='single';
  const result=single?(node?require('./isolation-load.js'):IsolationLoad).analyze(graph,sites,limits,full,rules,v.skip||[],{coefficients,restrict}):
   discrete(graph,sites,limits,full,rules);
  const {remaining}=result;
  for(const s of remaining)s.display=s.mv.map(x=>({lo:x.lo-limits.meterErrorMV-1e-7,hi:x.hi+limits.meterErrorMV+1e-7}));
  const choice=P.inspect(remaining,graph.points,seen,single&&!!rules.length),status=!remaining.length?'conflict':remaining.length===1?'compatible':choice.next?'probe':'ambiguous';
  const notes=[
   '仅推演所选端间的已装电阻与列出的静态负载。其余中间节点按高阻，未计芯片、漏电、外部驱动、瞬态或电源变化。高阻指无额外负载。',
   '理想低态是接近参考电位的假设，不要求短接。请只在确认安全且可接触的测点核对同一稳定工况。每次只接一只电压表，测总电流时撤去电压表。',
   '匹配按区间保守筛选，共用端电压。其他公差的相关性未完全约束，保留项仍需核对。手录和演练均不计入整板实测。'
  ];
  const returnPath=N.boundary(ix,v.from,v.ref);
  if(!returnPath.chosen&&returnPath.alternatives.length)notes.unshift(N.boundaryNote(returnPath));
  if(graph.taps.some(t=>t.aliases.some(n=>Object.hasOwn(env.sleep||{},n))))notes.push('整板模型中的休眠电位没有带入本组假设。请核对该状态能否视作未知。');
  if(changed)notes.push('含临时改值，结果仅作设计试算。');
  if(c.ground&&c.ground!=='__NO_REFERENCE__'&&ix.net(c.ground)!==graph.neg)notes.push('参考端 '+v.ref+' 与 '+c.ground+' 在网表中不同网。不可据此认定器件低态回到 '+v.ref+'。');
  if(graph.otherCount)notes.push('需人工核对的非电阻端点包括 '+graph.other.join('、')+(graph.otherCount>graph.other.length?' 等 '+graph.otherCount+' 个':'')+'。');
  if(graph.aliases.length)notes.push('按已装零欧连接合并 '+graph.aliases.join('、')+'。');
  if(single)notes.unshift('每次只假设某一个中间网络多出一条到参考端的静态电阻通路。反推值是等效阻值，多处负载、外部驱动和非线性器件都可能造成误判。');
  if(result.calibrated)notes.unshift((node?require('./isolation-pair.js'):IsolationPair).guidance());
  const {groups,...network}=graph;
  return {schema:1,origin:v.origin,caption:origins[v.origin],binding,limits,network,sites,...(single?{model:v.model}:{}),...result,
   status,skip:v.skip||[],choice,notes};
 }
 const interval=(x,unit='mV')=>fmt(Math.floor(x.lo*1e5)/1e5,5)+' ～ '+fmt(Math.ceil(x.hi*1e5)/1e5,5)+' '+unit;
 function describe(t){
  const g=t.network,c=t.choice,p=c.next;
  const head=t.caption+' · '+g.from+' 对 '+g.ref+' · '+t.count+' 种组合，余 '+t.remaining.length+' 种。';
  if(!t.remaining.length)return head+(t.model==='single'?'单一额外负载假设下':'')+'读数冲突，请核对 '+t.conflict.map(q=>q.caption).join('、')+' 及模型条件。';
  if(t.remaining.length===1)return head+'在当前假设下仅相容于 '+t.remaining[0].label+'，仍需独立验证。';
  if(!p&&t.model==='single'&&t.remaining.some(s=>!s.site))return head+'当前不能排除无额外负载。按检测范围选择复核点，或补充同边界电流。';
  if(!p)return head+'现有测点无法继续区分，请检查可达性、误差和模型。';
  return head+'建议先看 '+p.label+'，红 '+p.red+'，黑 '+p.black+'。读数落在模型范围内时最多余 '+p.worst+' 种。'+
   (c.depth!=null?'当前区间下最坏需 '+c.depth+' 次电压测量。':'');
 }
 function precision(t){
  const a=t.choice.accuracy;
  if(!a)return '';
  const which=a.pair.join(' 与 ');
  if(a.belowMV<=1e-7)return '组合 '+which+' 在可用测点的电压范围均重叠。仅提高电压表精度不保证区分。';
  const safe=Math.floor((a.belowMV-1e-7)*1e6)/1e6;
  return '最难分的一对为 '+which+'。其最佳测点 '+a.point+' 的两段净间隔约 '+fmt(a.belowMV*2,6)+' mV。'+
    (safe>0?'对于这对状态，该测点的单次绝对误差需小于 '+safe+' mV。':'可用间隔极小，请另选方法。');
 }
 function detection(q){
  const f=node?require('./isolation-load.js'):IsolationLoad;
  return q.site+'　'+(q.below>0?'低于 '+f.ohms(q.below)+' 时可区分，红 '+q.red+'，黑 '+q.black+'，无额外负载的表显 '+interval(q.reference):'可用测点无法保证检出。');
 }
 function verify(q){
  return '另查尚未测过的独立支路 '+q.site+'，红 '+q.red+'，黑 '+q.black+'。单一额外负载假设预计 '+interval(q.expected)+'。超出时请复核工况、其他驱动和多处额外负载。';
 }
 function optional(p){
  return '可选补测 '+p.label+'，红 '+p.red+'，黑 '+p.black+'。各候选在 '+interval(p.common)+' 内都可能出现。读数落在公共区间外才能直接排除部分候选，不能保证分开。';
 }
 function comparison(q){
  const f=node?require('./isolation-load.js'):IsolationLoad;
  const limit=v=>v>0?'低于 '+f.ohms(v):'无保证';
  return q.site+'　红 '+q.red+'，黑 '+q.black+'。同一测点的保守检出条件，单独读数 '+limit(q.unpaired)+'，有同板高阻基准 '+limit(q.below)+'。';
 }
 return {run,prepare,input:{fields,number,list,instruments,constraints},describe,describeState,precision,interval,loadName,origins,detection,verify,optional,comparison};
})();
if(typeof module!=='undefined'&&module.exports)module.exports=Isolation;
