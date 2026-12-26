'use strict';
// Compare two netlists under a shared set of electrical assumptions. Never transfer measured data.
const Revision=(()=>{
 const node=typeof require==='function',R=node?require('./engine.js'):Review,S=node?require('./analysis.js'):Sense,
    P=node?require('./supply.js'):Supply,D=node?require('./divider.js'):Divider;
 const finite=Number.isFinite,fmt=(v,d=3)=>finite(v)?String(+v.toFixed(d)):'—',cmp=(a,b)=>a<b?-1:a>b?1:0;
 const groups=(list,k)=>new Map(list.map(t=>[k(t),t])),union=(a,b)=>[...new Set([...a.keys(),...b.keys()])].sort(cmp);
 const text=x=>String(x??'').trim(),tkey=(u,p)=>u.id+'.'+p.no;
 function index(raw,pack){
  if(!(raw?.netlist||raw?.sch||raw)?.components||raw?.format==='SPICE')throw Error('改版对比需要嘉立创原理图 .enet 或等效的网表 JSON');
  const info=Object.values((raw.netlist||raw.sch||raw).components);
  const parts=R.itemList(raw,pack.catalog),pins=new Map(),nets=new Map();
  for(const [i,q] of parts.entries()){
   const props=info[i].props;q.evidence=props;
   const {contactMA,conflict}=R.contactRating(props);
   const attr=q.attr={值:q.value,型号:q.part||q.mpn,料号:q.sku,封装:q.boardPack||q.plannedPack,装配:q.dnp?'不装':'已装',
      公差:text(props.Tolerance||props['精度']||props['容差']),触点:conflict?'标注冲突':contactMA==null?'':fmt(contactMA,5)+' mA'};
   if(attr.型号===attr.值||!q.part&&!q.sku&&['C','R'].includes(q.kind))attr.型号='';
   if(q.value===q.part)attr.值='';
   for(const p of q.pins){
    const key=tkey(q,p);
    if(!p.no||pins.has(key))throw Error('引脚定位不唯一，核对 '+key);
    pins.set(key,p);
    if(!p.net)continue;
    if(!nets.has(p.net))nets.set(p.net,[]);
    nets.get(p.net).push(key);
   }
  }
  return {raw,parts:groups(parts,u=>u.id),pins,nets};
 }
 function wiring(a,b){
  const changes=[],renames=[],same=new Map();
  const signatures=new Map([...b.nets].map(([net,t])=>[JSON.stringify(t.sort(cmp)),net]));
  for(const [net,ps] of a.nets){
   const next=signatures.get(JSON.stringify(ps.sort(cmp)));
   if(next&&next!==net&&ps.length>1&&!b.nets.has(net)&&!a.nets.has(next)){
    renames.push({before:net,after:next,pins:ps});same.set(net,next);
   }
  }
  const totals={added:0,removed:0,fields:0,wires:0,names:0,renamed:renames.length,shared:0};
  const row=(part,field,before,after)=>changes.push({part,field,before:before||'—',after:after||'—'});
  for(const id of union(a.parts,b.parts)){
   const x=a.parts.get(id),y=b.parts.get(id);
   if(!x||!y){
    totals[x?'removed':'added']++;
    const describe=t=>t?[t.attr.型号||t.value,t.attr.装配,t.pins.length+' 脚'].filter(Boolean).join(' · '):'';
    row(id,x?'移除':'新增',describe(x),describe(y));continue;
   }
   totals.shared++;
   for(const k in x.attr)if(x.attr[k]!==y.attr[k]){totals.fields++;row(id,k,x.attr[k],y.attr[k])}
   const pins=new Set([...x.pins,...y.pins].map(p=>tkey(x,p)));
   for(const k of [...pins].sort(cmp)){
    const p=a.pins.get(k),q=b.pins.get(k);
    if(!p||!q||p.net!==q.net&&same.get(p.net)!==q.net){
     totals.wires++;row(k,'接线',p?p.net||'未连接':'无此脚',q?q.net||'未连接':'无此脚');
    }
    if(p&&q&&p.name!==q.name){totals.names++;row(k,'脚名',p.name,q.name)}
   }
  }
  if(!totals.shared)throw Error('两份网表没有相同位号，不能对齐。请比较同一块板的两个版本。');
  return {changes,renames,totals,same};
 }
 function conditions(config){
  const remove=new Set(['measuredUA','errorUA','repeatUA','observations','experiments','branchTest','powerChains','dividerTrials','powerOffChecks','standbyPlans','indicatorPlans','isolation','lossFloor','resistorTrial','meterMOhm','overrides','ac','mux','intakePractice','thresholdUA','errorV']);
  return Object.fromEntries(Object.entries(config).filter(([k])=>!remove.has(k)));
 }
 const active=u=>!!u&&!u.dnp;
 const fault=s=>s==='risk'||s==='danger';
 function classify(x,y){
  if(!x||!y||x.status==='ask'||y.status==='ask')return 'unverified';
  if(fault(x.status)&&y.status==='ok')return 'reduced';
  if(fault(y.status)&&x.status==='ok'||x.status==='risk'&&y.status==='danger')return 'raised';
  return 'remains';
 }
 function probeSensitivity(a,b,left,right,config,notes){
  const v=config.isolation,iso=node?require('./isolation.js'):Isolation,units=node?require('./isolation-load.js'):IsolationLoad;
  // Only boundary and instrument assumptions may cross the revision. A
  // measurement, skipped point or inferred load must never set the other side.
  const common={origin:'plan',model:'single',from:v.from,ref:v.ref,sourceV:v.sourceV,sourceErrorMV:v.sourceErrorMV,
   resTolerancePct:v.resTolerancePct,meterMOhm:v.meterMOhm,meterTolerancePct:v.meterTolerancePct,meterErrorMV:v.meterErrorMV};
  const identical=k=>a.nets.has(k)&&b.nets.has(k)&&JSON.stringify([...a.nets.get(k)].sort(cmp))===JSON.stringify([...b.nets.get(k)].sort(cmp));
  if(!identical(v.from)||!identical(v.ref)){notes.push('测量边界的网名或端点发生变化，未比较负载检测范围。');return null}
  if(v.sites)common.sites=v.sites.map(t=>({net:t.net}));
  try{
   const old=iso.run(left.analysis.circuit,common),now=iso.run(right.analysis.circuit,common);
   const summary=q=>({site:q.site,probe:q.red+' − '+q.black,belowOhm:q.below,threshold:q.below?units.ohms(q.below):'无法保证',
    sourceOhm:q.sourceOhm,impedance:iso.interval(q.sourceOhm,'Ω'),reference:q.reference});
   const entries=[];
   for(const x of old.detection){
    const y=now.detection.find(t=>t.site===x.site);
    if(!y||!identical(x.site)){notes.push(x.site+' 端点无法对齐，已跳过该网络的负载检测范围。');continue}
    entries.push({site:x.site,before:summary(x),after:summary(y)});
   }
   if(!entries.length)return null;
   const note=common.from+' 对 '+common.ref+' 为 '+common.sourceV+' V ±'+common.sourceErrorMV+' mV。仅比较两版的设计条件，未复用实物读数。可检出的阻值上限越高，越弱的负载也可能影响读数。请同时核对源阻抗、漏电和采样时间。';
   return {settings:common,entries,note,beforeUA:old.baseline.load,afterUA:now.baseline.load};
  }catch(e){notes.push('负载检测范围无法共同复算。'+text(e.message).slice(0,160));return null}
 }
 function compare(before,after,config,pack,opts={}){
  const a=index(before,pack),b=index(after,pack),{changes,renames,totals,same}=wiring(a,b);
  const notes=[],findings=[];
  const add=(kind,ref,state,old,now,why,details={})=>findings.push({kind,ref,state,before:old,after:now,why,...details});
  const sameNet=(x,y)=>!!x&&!!y&&(x===y||same.get(x)===y);
  const partSame=id=>{
   const u=a.parts.get(id),v=b.parts.get(id);
   return active(u)&&active(v)&&u.mpn===v.mpn&&u.sku===v.sku&&u.profile===v.profile&&u.attr.封装===v.attr.封装;
  };
  const weak=totals.shared*2<Math.max(a.parts.size,b.parts.size);
  if(opts.simulated===true)notes.push('新版为内存中的电阻试算副本。只改变阻值，未更新采购料号、封装或原工程。');
  if(config.powerOffChecks?.length)notes.push('关机电位与表计读数仅属于原版。改值后应重新核对，即使分压比没有变化。');
  if(weak)notes.push('共同位号不足较大版本的一半。可能重编号或换板，所有改善结论暂停。');
  if(renames.length)notes.push('只有端点集合完全一致且不与已有名称冲突时才合并网名变更。电源工况不随改名迁移。');
  if(Object.keys(config.overrides||{}).length)notes.push('对比使用两份网表原值，未套用页面的临时改值。');
  const env=conditions(config);
  let left,right,scoped=true;
  try{
   left=S.run(before,env,pack);right=S.run(after,env,pack);
  }catch(e){
   scoped=false;
   notes.push('工况无法在两版共同重现。'+text(e.message).slice(0,180)+'。以下仅比较原始接线和独立端口。');
   left=S.run(before,{},pack);right=S.run(after,{},pack);
  }
  if(left.analysis.circuit.ground!==right.analysis.circuit.ground){
   scoped=false;notes.push('参考地发生改变，不比较依赖参考地的数值。');
  }
  const unknown=r=>r.analysis.circuit.unknown.map(q=>q.id).sort(cmp);
  const coverage={before:unknown(left),after:unknown(right)};
  const known=new Set(coverage.before);coverage.added=coverage.after.filter(t=>!known.has(t));
  if(coverage.added.length)notes.push('新版新增未建模器件 '+coverage.added.slice(0,10).join('、')+'。未建模负载可能改变结果。');
  function each(xs,ys,key,visit){
   const old=groups(xs,key),now=groups(ys,key);
   for(const k of union(old,now))visit(k,old.get(k),now.get(k));
  }
  const validV=x=>finite(x)&&x>0&&x<=100;
  const av=opts.batteryV;
  if(av!=null&&!validV(av))throw Error('对比电压需大于 0 且不超过 100 V');
  if(config.lossFloor){
   const floor=node?require('./loss-floor.js'):LossFloor;
   try{
    const f=floor.revision(left.analysis.circuit,right.analysis.circuit,config,env,{comparable:scoped&&!weak,samePart:partSame,batteryV:av});
    if(f)findings.push({kind:'lossFloor',...f});
   }catch(e){
    add('lossFloor','电阻损耗下限','unverified','原版条件','需复核','未迁移电位或电流。'+text(e.message).slice(0,160));
   }
  }
  const batteryIDs=new Set([...left.preflight.batteries,...right.preflight.batteries].map(x=>x.id));
  if(av!=null&&batteryIDs.size!==1)throw Error('仅有一个可定位的电池端口时才可指定对比电压');
  function batteryVoltage(x){
    if(!x)return null;
    if(validV(av))return av;
    if(scoped&&env.ground===x.b&&validV(env.rails?.[x.a]))return env.rails[x.a];
    const volts=new Set((config.powerChains||[]).filter(c=>Array.isArray(c.source)?c.source[0]===x.pa&&c.source[1]===x.pb:
      left.preflight.supplyPaths.some(q=>q.parts[3]===c.load&&q.source[0]===x.pa&&q.source[1]===x.pb)).map(c=>c.sourceV).filter(validV));
    for(const d of [...(config.dividerTrials||[]),...(config.standbyPlans||[])])if(d.source===x.id&&validV(d.sourceV))volts.add(d.sourceV);
    return volts.size===1?[...volts][0]:null;
  }
  each(left.preflight.batteries,right.preflight.batteries,x=>x.id,(id,x,y)=>{
   const v=batteryVoltage(x);
   const valid=x&&y&&x.pa===y.pa&&x.pb===y.pb&&x.inferred&&y.inferred&&sameNet(x.a,y.a)&&sameNet(x.b,y.b);
   const curr=q=>q?.uaPerV*(v??1),unit=v?' µA':' µA/V';
   const display=q=>!q?'未检出通路':q.short?'端间直通':q.uncertain?'无法求解':fmt(curr(q))+unit+' · '+R.ohms(q.ohm);
   const from=display(x),to=display(y);
   if(!valid||!finite(curr(x))||!finite(curr(y))){
    const danger=y?.short&&!x?.short||!x&&finite(curr(y));
    add('battery',id,danger?'raised':'unverified',from,to,y?.short?'端间可能直通，先断电核对。':!x?'新版新增电池端电阻通路。':'端点、极性或回路改变，不能把未检出当作零电流。');return;
   }
   const delta=curr(y)-curr(x),change=Math.abs(delta)>1e-8*Math.max(1,curr(y),curr(x));
   const label=(v?'按 '+fmt(v)+' V 恒压，':'按每伏，')+'其余引脚按高阻。';
   const shift=change?(delta<0?'减少 ':'增加 ')+fmt(Math.abs(delta))+unit+(v?'，30 天约 '+fmt(Math.abs(delta)*.72)+' mAh':'')+'。':'等效电流未变。';
   const taps=t=>new Map(t.taps.flatMap(z=>z.pins.map(p=>[p,z.fraction])));
   const a1=taps(x),b1=taps(y),moved=[];
   for(const k of union(a1,b1))if(!a1.has(k)||!b1.has(k)||Math.abs(a1.get(k)-b1.get(k))>1e-7)moved.push(k);
   let standby,detail='';
   const spec=config.standbyPlans?.find(t=>t.source===id);
   if(spec){
    const plan=node?require('./standby.js'):Standby;
    const network=x.active.length===y.active.length&&x.active.every(r=>y.active.some(e=>e.id===r.id&&sameNet(r.from,e.from)&&sameNet(r.to,e.to)));
    if(!scoped||weak||!partSame(id)||moved.length||!network){
     detail='待机预算未迁移。先核对电池、分压端点、支路和工作条件。';
    }else{
     const r=plan.compute(x,spec),s=plan.compute(y,spec);
     standby={days:r.days,highV:r.highV,budgetUA:r.budgetUA,beforeMarginUA:r.stressMarginUA,afterMarginUA:s.stressMarginUA,
       beforeDays:r.stressDaysCovered,afterDays:s.stressDaysCovered,otherKnown:r.otherUA!=null};
     detail='按 '+r.days+' 天、'+fmt(r.highV)+' V 的预算工况，已列负载从'+plan.verdict(r)+'变为'+plan.verdict(s)+'。'+
      (r.otherUA==null?'其余常态电流未知。':'按两版其余负载不变估算。');
    }
   }
   add('battery',id,change?delta>0?'raised':moved.length?'unverified':'reduced':'remains',from,to,label+shift+detail+(moved.length?'采样节点或比例变动，核对 '+moved.slice(0,6).join('、')+'。':''),
    {sourceV:v,deltaPerV:y.uaPerV-x.uaPerV,deltaUA:v?delta:null,deltaMAh30:v?delta*.72:null,changedTaps:moved,...(standby?{standby}:{})});
  });

  // Equal ratios do not imply equal settling or sensitivity to input leakage.
  // Rebind the source, sense pin, other loads and references before transferring limits.
  const divKey=z=>JSON.stringify([z.id,z.pin]);
  each(left.preflight.dividers,right.preflight.dividers,divKey,(key,x,y)=>{
   const t=x||y,ref=t.id+' → '+t.pin;
   const cfg=(config.dividerTrials||[]).find(c=>c.source===t.id&&c.pin===t.pin);
   const label=(q,z)=>!q?'未检出对应节点':fmt(q.ratio*100,4)+'% · '+R.ohms(q.rth)+
    (finite(z?.errorMV)?' · '+fmt(z.errorMV)+' mV':'')+(z?.misses.length?' · 超出'+z.misses.join('、'):'');
   const data={rthBefore:x?.rth??null,rthAfter:y?.rth??null};
   const stable=x&&y&&x.positive===y.positive&&x.negative===y.negative&&
    sameNet(x.net,y.net)&&sameNet(x.returnNet,y.returnNet)&&x.reference===y.reference&&x.grounds.length===y.grounds.length&&
    x.grounds.every(n=>y.grounds.some(m=>sameNet(n,m)))&&x.pins.length===y.pins.length&&x.pins.length<24&&
    x.pins.every(p=>partSame(p.pin.split('.')[0])&&y.pins.some(z=>p.pin===z.pin&&p.name===z.name&&p.model===z.model));
   const raw=(why,state='unverified')=>add('divider',ref,state,label(x),label(y),why,data);
   if(!stable)return raw('分压端点、采样器件、并接引脚或参考发生变化。原条件不能直接沿用。');
   if(Math.abs(x.ratio-y.ratio)>1e-8)return raw('分压比改变。先重核采样量程与固件换算系数。');
   if(x.unknownR.length||y.unknownR.length||!x.series||!y.series||x.capacitors.length||y.capacitors.length)
     return raw('含分支、未识别阻值或外接电容，直流等效阻抗不能证明动态采样满足要求。');
   const changed=Math.abs(x.rth-y.rth)>x.rth*1e-8;
   const extra=y.stm?'按 14 MHz 查表，标称源阻抗对应的最短有数据档位为 '+(D.cycles(y.rth)?D.cycles(y.rth)+' 周期。':'未知。'):'';
   if(!cfg)return raw((changed?'源阻抗变化，采样时间和漏电误差需复核。':'标称比例和源阻抗未变。')+extra+'尚未设置采样条件。',changed?'unverified':'remains');
   let prev,next;
   try{prev=D.compute(x,cfg);next=D.compute(y,cfg)}catch{return raw('分压条件无法在两版共同复现。')}
   if(!prev.reference||!next.reference)return raw('尚未核对采样参考和分压返回端的电位差，不能沿用输入范围。');
   if(!prev.eligible||!next.eligible)return raw('缺少源阻抗上限或公差，暂不判定采样余量。'+extra);
   const c=next.limits;
   const lessStrict=[x,y].some(s=>s.resistors.some(r=>finite(r.tol)&&r.tol>c.tolerancePct));
   if(lessStrict)return raw('网表标注公差比试算条件宽，先核对两版阻值精度。');
   let loaded='';
   const spec=config.standbyPlans?.find(t=>t.source===x.id);
   const port=findings.find(f=>f.kind==='battery'&&f.ref===x.id&&f.standby);
   if(spec&&port&&partSame(x.id)){
    const plan=node?require('./standby.js'):Standby;
    const check=p=>plan.compute(p.batteries.find(b=>b.id===x.id),spec,p,[cfg]).joint.reserve;
    const u=check(left.preflight),v=check(right.preflight);
    if(u&&v){
     const margin=a=>a.originalOtherLimitUA-(spec.otherUA??0);
     data.loaded={leakUA:u.leakUA,otherKnown:spec.otherUA!=null,beforeMarginUA:margin(u),afterMarginUA:margin(v)};
     loaded='抽头持续吸取 '+fmt(u.leakUA)+' µA 时，按 '+spec.days+' 天目标，'+(spec.otherUA==null?'可留给其余常态电路的电流':'扣除已列负载后的余量')+
       '从 '+fmt(margin(u))+' µA 变为 '+fmt(margin(v))+' µA。'+(margin(v)<0?'计入漏电后超出预算。':'')+
       '此项假设其他负载不含抽头电流。';
    }
   }
   const old=prev.original,now=next.original;
   const added=now.misses.filter(name=>!old.misses.includes(name));
   const removed=old.misses.filter(name=>!now.misses.includes(name));
   const unpaid=data.loaded?.afterMarginUA<0;
   const state=added.length||(unpaid&&data.loaded.beforeMarginUA>=0)?'raised':
    !unpaid&&!now.misses.length&&(removed.length||data.loaded?.beforeMarginUA<0)?'reduced':'remains';
   const note=(c.stmCycles!=null?'按 14 MHz、'+c.stmCycles+' 周期，':'')+
    '源阻抗上界 '+R.ohms(old.rthMax)+' → '+R.ohms(now.rthMax)+'，限值 '+R.ohms(c.maxSourceOhm)+'。'+
    (added.length?'新增超限项为'+added.join('、')+'。':'')+(removed.length?'已消除的超限项为'+removed.join('、')+'。':'')+
    (finite(c.maxErrorMV)?'新版静态误差余量 '+fmt(c.maxErrorMV-now.errorMV)+' mV。':'')+
    loaded+D.constraints(next)+(x.reference==='common'?'':'按所选假设，采样时参考地等电位。')+'仍需核对实际负载、采样方式与动态误差。';
   add('divider',ref,state,label(x,old),label(y,now),note,
      {...data,limits:c,missesBefore:old.misses,missesAfter:now.misses,errorBeforeMV:old.errorMV,errorAfterMV:now.errorMV});
  });

  // A vanished pad warning is not positive evidence. Require a new resistor path
  // from the same signal pin to its own I/O rail, independent of any firmware pull.
  const localA=groups(left.power.localPulls,p=>p.key),localB=groups(right.power.localPulls,p=>p.key);
  each(left.power.pads,right.power.pads,z=>z.key,(key,x,y)=>{
    const old=x||localA.get(key),now=y||localB.get(key),u=x||y;
    const stable=old&&now&&partSame(u.id)&&sameNet(old.net,now.net)&&sameNet(old.io,now.io)&&old.ioPin===now.ioPin;
    const show=z=>!z?'未找到对应上拉':z.via?z.via.join(' → ')+' → '+z.io+'（随接口供电）':
      z.src.join('、')+' · '+(finite(z.open)?fmt(z.open)+' V':'电位待核实')+(finite(z.ceiling)?' / 上限 '+fmt(z.ceiling)+' V':'');
    const local=stable&&x&&!y&&now.via&&now.via.every(id=>x.parts.includes(id)&&active(b.parts.get(id)));
    const verdict=!scoped?'unverified':!x&&fault(y.status)?'raised':!stable?'unverified':local&&fault(x.status)?'reduced':classify(x,y);
    add('pad',key+' '+u.name,verdict,show(old),show(now),
      verdict==='unverified'?'接口、模型、上拉路径或电源条件不再可比，检查是否断线。':
      local?'已复核原上拉改接本接口电源。仍需检查主控输出、内部上拉及实际断电状态。':y?.reason||'复核供电与接口状态。');
  });
  const id=x=>x.id;
  if(scoped){
   const tags={ok:'已知条件内',risk:'有风险',danger:'越限',ask:'待补条件'};
   const display=(v,unit=' V')=>!v?'未覆盖':(tags[v.status]||'待核实')+(finite(v.nominal)?' · '+fmt(v.nominal,4)+unit:'');
   each(left.analysis.gates,right.analysis.gates,id,(ref,x,y)=>{
    if(!fault(x?.status)&&!fault(y?.status))return;
    const part=ref.split(/\s/)[0];
    const ok=x&&y&&x.net===y.net&&x.ref===y.ref&&x.basis===y.basis&&(!a.parts.has(part)||partSame(part))&&
      ['min','max','abs'].every(k=>x[k]===y[k])&&!x.invalid&&!y.invalid;
    const state=ok?classify(x,y):fault(y?.status)&&!x?'raised':'unverified';
    add('voltage',ref,state,display(x),display(y),
      ok?'同一约束下复算。'+(finite(y.margin)?'新版'+(y.range?.count>1?'在已扫工况的最小':'标称')+'余量 '+fmt(y.margin,4)+' V。':''):'约束、器件或求解范围改变，请重核。');
   });
   const showLine=q=>q?(q.title||tags[q.status]||'待核实')+(finite(q.nsWorst)?' · '+fmt(q.nsWorst,2)+' ns':''):'未覆盖';
   each(left.analysis.lines,right.analysis.lines,q=>JSON.stringify([q.net,q.line]),(k,x,y)=>{
    if(!fault(x?.status)&&!fault(y?.status))return;
    const sameModel=x&&y&&JSON.stringify([...x.devices||[]].sort())===JSON.stringify([...y.devices||[]].sort())&&
      (x.devices||[]).every(partSame)&&x.speed===y.speed&&x.tmax===y.tmax&&x.sink===y.sink;
    add('bus',(x||y).net+' 总线',sameModel?classify(x,y):!x&&fault(y.status)?'raised':'unverified',showLine(x),showLine(y),
      sameModel?'相同总线约束，核对上升时间、总电容和低电平电流。':'总线或模型变化，不能确认改善。');
   });
  }
  const other=s=>s.preflight.checks.filter(t=>t.kind!=='supply');
  each(other(left),other(right),q=>JSON.stringify([q.id,q.kind,q.resistor||'']),(k,x,y)=>{
   const t=x||y,u=b.parts.get(t.id),v=a.parts.get(t.id);
   const detail=q=>!q?'未检出':q.kind==='cap'?fmt(q.declaredUF)+' µF / 标注 '+fmt(q.listedUF)+' µF':
      q.kind==='led'?q.net+' → '+q.resistor+' → '+q.id:'地脚未分配';
   if(x&&!y){
    const value=R.capUF(u?.value);
    const sameSpec=x.kind==='cap'&&active(u)&&v.part===u.part&&v.sku===u.sku&&v.evidence[x.field]===u.evidence[x.field]&&
      value>0&&Math.abs(value-x.listedUF)<1e-8*x.listedUF;
    const open=p=>/^(?:[ADP]?GND|VSS)\d*$/i.test(p.name)&&!p.net;
    const oldPins=v.pins.filter(open);
    const connected=x.kind==='return'&&partSame(t.id)&&oldPins.length>0&&oldPins.every(p=>{
     const s=b.pins.get(tkey(v,p));
     return s&&s.name===p.name&&s.net&&s.net===right.analysis.circuit.ground;
    });
    const confirmed=sameSpec||connected;
    add(t.kind,t.id,confirmed?'reduced':'unverified',detail(x),sameSpec?fmt(value)+' µF，标注一致':connected?'已接参考地':'提示消失',
       sameSpec?'相同料号和属性下，设计容值已与标注相符。':connected?'原未连接脚已分配参考地，请再核对手册要求。':'提示所需的器件、引脚或属性可能已缺失，需人工核实。');
   }else add(t.kind,t.id,x?'remains':'raised',detail(x),detail(y),t.text);
  });
  // Reuse the original endpoint binding. Keep new contact metadata separate from old settings.
  const sig=d=>JSON.stringify(d.points),possible=groups(right.preflight.supplyPaths,sig);
  const seen=new Set();
  for(const [i,v] of (config.powerChains||[]).entries()){
   const old=left.preflight.supplyPaths.find(q=>typeof v.load==='string'?q.parts[3]===v.load:
     sig(q)===JSON.stringify([v.source,v.contact,v.converter,v.load].flat()));
   const ref=old?old.parts[1]+' → '+old.parts[3]:'通路 '+(i+1);
   if(!old||typeof v.load==='string'&&left.preflight.supplyPaths.filter(q=>q.parts[3]===v.load).length!==1){
     add('supply',ref,'unverified','端点待核实','未折算','原版通路不唯一或需要人工指定引脚。');continue;
   }
   const next=possible.get(sig(old));seen.add(sig(old));
   let x,y,why;
   try{
    x=P.evaluate(old,v);
    if(!next)throw Error('原端点不再构成可核实的输入、输出及回流通路。');
    if(![0,2,3].every(i=>partSame(old.parts[i]))||old.model!==next.model||old.labels.some((s,i)=>s!==next.labels[i]&&i!==2&&i!==3))throw Error('电源、转换器、负载型号或引脚定义改变。');
    if(!scoped)throw Error('两版工况无法对齐。');
    const copy={...v};
    if(next.contactMA!=null)delete copy.contactMA;
    else if(!partSame(old.parts[1])||old.contactMA!=null)throw Error('新版开关缺少可核实的触点额定值，未沿用原值。');
    y=P.evaluate(next,copy);
    why='两版均按原触点位置导通、相同负载与电压试算。更换开关后需复核挡位、封装和浪涌。';
    if(JSON.stringify(old.otherLoads)!==JSON.stringify(next.otherLoads))why+='同路负载发生变化，未自动叠加。';
   }catch(e){why=text(e.message).slice(0,200)}
   const score=t=>t.status==='insufficient'?2:t.status==='conditional'?1:0;
   const state=!x||!y?'unverified':score(y)>score(x)?'raised':score(y)<score(x)?'reduced':'remains';
   const desc=t=>t?'触点 '+fmt(t.contactMA)+' mA · '+(['待复核','按效率超额定','无损也超额定'][score(t)]):'未折算';
   add('supply',ref,state,desc(x),desc(y),why,{sourceV:x?.sourceV,needMA:x?.needMA});
  }
  each(left.preflight.supplyPaths,right.preflight.supplyPaths,sig,(k,x,y)=>{
   if(seen.has(k))return;
   if(x&&y&&x.contactMA===y.contactMA&&x.model===y.model&&x.conflict===y.conflict)return;
   const desc=q=>q?P.path(q)+' · '+(q.contactMA?fmt(q.contactMA)+' mA':'触点待查'):'未检出';
   add('supply',(x||y).parts[3],'unverified',desc(x),desc(y),'候选供电通路或额定值变化，核对实际供电条件。');
  });
  if(weak)for(const t of findings)if(t.state==='reduced'){t.state='unverified';t.why='共同位号过少，不能断言改善。'}
  const labels={raised:'新增或升高',unverified:'无法确认',reduced:'风险或损耗降低',remains:'仍需关注'};
  const counts=Object.fromEntries(Object.keys(labels).map(k=>[k,findings.filter(t=>t.state===k).length]));
  const priority=Object.keys(labels);
  findings.sort((x,y)=>priority.indexOf(x.state)-priority.indexOf(y.state)||cmp(x.ref,y.ref));
  if(findings.length>180)notes.push('核对项仅列出优先级靠前的 180 项。');
  if(changes.length>1000)notes.push('端点或属性变化仅展示前 1000 项。');
  if(!findings.length)notes.push('这两版没有可比较的已覆盖风险。仍需核对改动、时序和实际电流。');
  const probes=scoped&&!weak&&config.isolation?.model==='single'?probeSensitivity(a,b,left,right,config,notes):null;
  return {format:'senseq-revision-1',...(probes?{probes}:{}),scoped,totals,counts,changes:changes.slice(0,1000),renames,coverage,
    findings:findings.slice(0,180),notes,batteryCount:batteryIDs.size,settings:env};
 }

 const labels={raised:'新增或升高',unverified:'无法确认',reduced:'风险或损耗降低',remains:'仍需关注'};
 function summary(r){
   if(!r.scoped)return '工况未能对齐，仅核对原始接线和独立端口。';
   const list=o=>Object.entries(o||{}).slice(0,12).map(([key,v])=>key+' '+(v==null?'未知':v+' V')).join('，');
   const e=r.settings,scope=[e.ground?'参考地 '+e.ground:'',Object.keys(e.rails||{}).length?'常态 '+list(e.rails):'',
    Object.keys(e.sleep||{}).length?'休眠 '+list(e.sleep):'',finite(e.resTol)?'默认电阻公差 '+e.resTol+'%':''].filter(Boolean);
   return scope.join('　·　')||'未指定公共电源电位，请核对独立端口及局部假设。';
 }
 function markdown(a,b,r){
   const clean=t=>String(t??'').replace(/[\r\n\t]/g,' ').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/[\\`*_#|[\]!~]/g,'\\$&');
   const t=r.totals;
   const lines=['## 改版对比','',clean(a)+' → '+clean(b),'',
    '对齐 '+t.shared+' 个位号，新增 '+t.added+' 个，移除 '+t.removed+' 个。接线变化 '+t.wires+' 处，属性或脚名变化 '+(t.fields+t.names)+' 处，纯网名变化 '+t.renamed+' 处。','',
    Object.entries(r.counts).map(([k,n])=>labels[k]+' '+n+' 项').join('，')+'。','','两份原理图网表独立复算。实测记录不跨版本转用。未检出不能证明实际板卡合格。','',
    clean(summary(r)),'',...r.notes.map(t=>'- '+clean(t)),''];
   if(r.probes){
    const q=r.probes;
    lines.push('### 负载检测范围','',clean(q.note),'','| 待查端 | 版本 | 端口源阻抗 | 测点 | 可检出阻值低于 |','|---|---|---:|---|---:|');
    for(const e of q.entries)for(const [name,t] of [['A',e.before],['B',e.after]])lines.push('| '+[e.site,name,t.impedance,t.probe,t.threshold].map(clean).join(' | ')+' |');
    lines.push('');
   }
   for(const x of r.findings)lines.push('### '+labels[x.state]+' · '+clean(x.ref),'',clean(x.before)+' → '+clean(x.after),'',clean(x.why),'');
   if(r.changes.length||r.renames.length)lines.push('### 原始改动','','| 位置 | 属性 | 原版 | 新版 |','|---|---|---|---|',
    ...r.changes.map(z=>'| '+[z.part,z.field,z.before,z.after].map(clean).join(' | ')+' |'),
    ...r.renames.map(z=>'| '+z.pins.length+' 个端点 | 网名 | '+clean(z.before)+' | '+clean(z.after)+' |'),'');
   return lines.join('\n');
 }
 return {compare,markdown,labels,summary};
})();
if(typeof module!=='undefined'&&module.exports)module.exports=Revision;
