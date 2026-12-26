'use strict';
const LossFloor=(()=>{
 const node=typeof require==='function',N=node?require('./network.js'):Network,S=node?require('./loss-solver.js'):LossSolver;
 const own=(x,k)=>Object.hasOwn(x,k),finite=Number.isFinite;
 const fmt=(n,places=4)=>finite(n)?String(+n.toFixed(places)):'—';
 const down=(x,d=3)=>fmt(Math.floor(x*10**d)/10**d,d);
 const up=(x,d=3)=>fmt(Math.ceil(x*10**d)/10**d,d);
 const cmp=(a,b)=>a===b?0:a<b?-1:1;
 const clean=v=>typeof v==='string'&&v.length<1024&&v.trim()===v&&v.length;
 const pin=(u,p)=>u.id+'.'+p.no;
 const seenAdd=(m,k,x)=>{if(!m.has(k))m.set(k,[]);m.get(k).push(x)};
 const active=u=>u&&!u.dnp;
 function number(x,key,a=0,b=100){
  if(!finite(x)||x<a||x>b)throw Error(key+' 需要 '+a+' 至 '+b+' 之间的数值');
  return x;
 }
 function fields(o,names,how){
  if(!o||typeof o!=='object'||Array.isArray(o)||Object.keys(o).some(k=>!names.includes(k)))throw Error('请检查'+how+'字段');
 }
 function contacts(c){
  const pads=new Map(),byNet=new Map(),batteries=[];
  for(const t of c.parts){
   if(!active(t))continue;
   const b=N.batteryPort(t);if(b)batteries.push(b);
   for(const p of t.pins)if(p.no&&p.net){
    const name=pin(t,p);
    const rank=/^TP\d/i.test(t.id)?0:t.port||/^(?:H|P|CN|J)\d/i.test(t.id)?1:t.kind==='IC'?2:t.kind==='R'?4:3;
    const row={name,net:p.net,rank};
    pads.set(name,pads.has(name)?null:row);seenAdd(byNet,p.net,row);
   }
  }
  for(const [net,ps] of byNet)byNet.set(net,ps.filter(t=>pads.get(t.name)).sort((a,b)=>a.rank-b.rank||cmp(a.name,b.name)));
  return {pads,byNet,batteries:batteries.filter(t=>pads.get(t.pa)&&pads.get(t.pb)).sort((a,b)=>cmp(a.id,b.id))};
 }
 function pair(byNet,a,b,id='',basis='指定端点'){
  const pa=byNet.get(a)?.[0]?.name,pb=byNet.get(b)?.[0]?.name;
  if(!pa||!pb||a===b||!clean(a)||!clean(b))throw Error('正端和参考端应为本板两个不同、有明确引脚的网络');
  return {id,a,b,pa,pb,inferred:true,basis};
 }
 // A named battery is preferred. Never infer numerical voltages or join
 // supplies with similar names. Multiple ports require an explicit choice.
 function choose(c,t,ports,pf){
  const {batteries,byNet}=ports;
  if(t.source!==undefined){
   const bs=batteries.filter(x=>x.id===t.source);
   if(!clean(t.source)||bs.length!==1||own(t,'from')||own(t,'ref'))throw Error('请只填一个明确的电池端口或一对网名');
   if(!bs[0].inferred)throw Error('电池极性不明确，请用正端和参考端网名指定');
   return bs[0];
  }
  if(own(t,'from')||own(t,'ref'))return pair(byNet,t.from,t.ref);
  const plans=pf?.standbyPlans||[];
  if(plans.length===1){
   const b=batteries.find(x=>x.id===plans[0].source&&x.inferred);
   if(b)return b;
  }
  if(batteries.length)return batteries.length===1&&batteries[0].inferred?batteries[0]:null;
  const sources=[...new Set(c.candidates.map(x=>x.net).filter(n=>n!==c.ground&&byNet.get(n)?.length))];
  if(sources.length===1&&byNet.get(c.ground)?.length)return pair(byNet,sources[0],c.ground,'','唯一候选供电脚与参考网，仅作假设');
  return null;
 }
 function settings(t){
  fields(t,['source','from','ref','sourceV','sourceErrorMV','pinErrorMV','tolerancePct','pins','wholeInput'],'最低损耗');
  if(own(t,'wholeInput')&&typeof t.wholeInput!=='boolean')throw Error('wholeInput 应为布尔值');
  if(own(t,'pins')&&(!Array.isArray(t.pins)||t.pins.length>12))throw Error('可填写至多 12 个同工况引脚电位');
  for(const p of t.pins||[]){
   fields(p,['pin','v','errorMV'],'引脚电位');
   if(!clean(p.pin))throw Error('需要明确的位号.脚号');
   number(p.v,'引脚相对参考端电位 (V)',-100,100);
   if(own(p,'errorMV'))number(p.errorMV,'单次引脚误差 (mV)',0,100000);
  }
  for(const key of ['sourceErrorMV','pinErrorMV','tolerancePct','sourceV'])if(own(t,key)){
   if(key==='sourceV')number(t[key],'供电端间电压 (V)',.000001,100);
   else if(key==='tolerancePct')number(t[key],'电阻公差 (%)',0,99.999);
   else number(t[key],'绝对误差 (mV)',0,100000);
  }
 }
 function graph(c,tolerance){
  const at=new Set(),used=new Set(),assembly=new Map(c.parts.filter(u=>active(u)&&u.kind==='R'&&u.pins.length===2).map(t=>[t.id,t]));
  const spec=new Map(c.params.filter(p=>p.kind==='element').map(p=>[p.id,p.tol])),edges=[];
  const zero=N.union();let links=0;
  for(const e of c.elements){
   const u=assembly.get(e.id);
   // Ignore synthetic loads, ideal jumpers and regulators. A zero-ohm
   // designation does not give a finite upper bound on the part's resistance.
   if(e.type!=='R'||e.externalLoad||!u||!u.pins[0].net||!u.pins[1].net||u.pins[0].net!==e.a||u.pins[1].net!==e.b||e.a===e.b)continue;
   if(e.value===0){links++;zero.link(e.a,e.b);used.add(e.id);continue}
   if(!(e.value>0&&finite(e.value)))continue;
   const pct=Math.max(tolerance,e.tol??0,spec.get(e.id)??0);
   edges.push(S.edge({id:e.id,a:e.a,b:e.b,ohms:e.value,pct,bomPct:e.tol??null}));
   at.add(e.a);at.add(e.b);used.add(e.id);
  }
  edges.sort((a,b)=>cmp(a.id,b.id));
  return {edges,at,zero,links,omitted:assembly.size-used.size};
 }
 function observations(t,b,ports,G,pinErrorMV){
  const rows=[],merged=new Map(),identities=new Set();
  for(const p of t.pins||[]){
   const n=ports.pads.get(p.pin)?.net;
   if(!n||!G.at.has(n)||identities.has(p.pin))throw Error(p.pin+' 缺失、重复、未接电阻或已标记不装');
   if(n===b.a||n===b.b)throw Error(p.pin+' 是电源或参考端，请直接填写端间电压');
   identities.add(p.pin);
   const errorMV=p.errorMV??pinErrorMV,range=S.limits(p.v,errorMV);
   const e=merged.get(n);
   if(e){
    if(range.lo>e.lo)e.lo=range.lo;if(range.hi<e.hi)e.hi=range.hi;
    if(e.lo>e.hi)throw Error(n+' 同网引脚的电位区间互相矛盾，请检查参考与测量时间');
   }else merged.set(n,{net:n,...range});
   rows.push({pin:p.pin,net:n,v:p.v,errorMV});
  }
  return {rows,merged:[...merged.values()].sort((x,y)=>cmp(x.net,y.net))};
 }
 function support(z){
  return [...z.q].filter(([,value])=>value!==0n).map(([e,flow])=>({
   id:e.id,from:e.a,to:e.b,ohms:e.ohms,tolerancePct:e.pct,maxOhms:e.upper,bomPct:e.bomPct??null,flow:String(flow)
  }));
 }
 function probes(windows,ports,lowerV,upperV,pinErrorMV){
  const candidates=[];
  for(const [net,{lo,hi,refined}] of windows){
   const pads=ports.byNet.get(net);if(!pads?.length)continue;
   const p=pads[0],w=Math.max(0,Math.min(hi,upperV)-Math.max(0,lo));
   const rejectLow=lo>pinErrorMV/1000,rejectHigh=hi<lowerV-pinErrorMV/1000;
   candidates.push({net,refined:!!refined,pin:p.name,peers:pads.slice(1,5).map(x=>x.name),access:p.rank,lo,hi,rejectLow,rejectHigh,w});
  }
  candidates.sort((a,b)=>a.w-b.w||a.access-b.access||cmp(a.pin,b.pin));
  return candidates;
 }
 const title=b=>b.id||b.pa+' / '+b.pb;
 const premise='只在该端是唯一恒压输入、稳态无储能净释放、器件按图装配且阻值在所列范围时成立。';
 const note='下限只计已识别电阻的发热，未知引脚允许任意电位。不能当作某个引脚的实际电流或整机续航。';
 function inspect(c,env={},pf={}){
  if(c.format!=='JLCEDA'||env.mux){
   if(env.lossFloor!==undefined)throw Error('电阻损耗下限只接受单板嘉立创原理图或网表');
   return null;
  }
  const explicit=env.lossFloor!==undefined,t=explicit?env.lossFloor:{};
  settings(t);
  const ports=contacts(c),port=choose(c,t,ports,pf);
  if(!port){
   if(explicit)throw Error('没有唯一输入。请用 --port-nets 正端 参考端 或配置中的 from、ref 明确指定。');
   return null;
  }
  const b=port,plan=pf.standbyPlans?.find(s=>s.source===b.id);
  if(b.a===b.b){if(explicit)throw Error('输入两端属于同一网络，无法核对');return null}
  const inherit=t.sourceV==null&&plan&&finite(plan.sourceV);
  const voltage=t.sourceV??(inherit?plan.sourceV:null);
  const target=env.budgetUA??plan?.budgetUA??null;
  if(target!==null)number(target,'目标电流 (µA)',0,1e12);
  if(!explicit&&!b.id&&!plan&&target===null)return null;
  if(t.pins?.length&&t.sourceV==null)throw Error('录入引脚时请同时填写同一状态下的端间电压');
  if(t.wholeInput&&(t.sourceV==null||!t.source&&!t.from))throw Error('整板对照须明确指定输入端口或网名，并给出同工况的端间电压');
  if(t.wholeInput&&!finite(env.measuredUA))throw Error('整板对照需要填写同一稳态下的基准电流。');
  if(t.wholeInput&&env.meterNet&&env.meterNet!==b.a)throw Error('电流表所在电源与核对端口不同，未进行整板对照');
  if(t.wholeInput&&(Object.keys(env.overrides||{}).length||env.intakePractice))throw Error('临时改值或交样演练不能确认本次整板对照');
  const R=node?require('./circuit-io.js'):CircuitIO;
  const tolerancePct=Math.max(t.tolerancePct??1,plan?.tolerancePct??0,R.pct(env.resTol)??0),sourceErrorMV=t.sourceErrorMV??5,pinErrorMV=t.pinErrorMV??2;
  const G=graph(c,tolerancePct);
  if(G.zero.find(b.a)===G.zero.find(b.b)){
   if(explicit)throw Error('两个输入端为同一网络或存在零欧直通，先断电复核；未生成损耗结论。');
   return null;
  }
  const {rows,merged}=observations(t,b,ports,G,pinErrorMV);
  const unit=S.solve(G.edges,S.single(b.a,b.b));
  if(unit.ua===0&&!explicit&&!plan)return null;
  const limit=finite(target)?S.upperV(unit,target):null;
  const info={port:b,sourceV:voltage,sourceErrorMV,pinErrorMV,tolerancePct,targetUA:target,
   targetFrom:env.budgetUA!=null?'整板电流目标':plan?plan.days+' 天待机预算':null,voltageFrom:inherit?'待机试算':voltage!=null?'端间条件':null,
   wholeInput:t.wholeInput===true,perV:unit.ua,limitV:limit,unitProof:support(unit),pins:rows,independent:merged.length,
   omitted:G.omitted,links:G.links,listed:G.edges.length,explicit,assumptions:[premise,note]};
  if(!voltage)return {...info,state:'missing',floorUA:null,probes:[]};
  const terminals=S.single(b.a,b.b,voltage,sourceErrorMV);
  if(terminals[0].lo<=0n)throw Error('供电端电压减去绝对误差后必须为正');
  const fixed=S.solve(G.edges,terminals);
  const all=merged.length?S.solve(G.edges,[terminals[0],...merged,terminals[1]]):fixed;
  const sourceLo=S.V(terminals[0].lo),sourceHi=S.V(terminals[0].hi);
  const blocked=finite(target)&&S.exceeds(all,target);
  const bareBlocked=finite(target)&&S.exceeds(fixed,target);
  let possible=[];
  if(finite(target)&&!blocked&&rows.length<12){
   const win=S.windows(all,target);
   possible=probes(win,ports,sourceLo,sourceHi,pinErrorMV);
   // Keep the first pass linear in the number of terminals. Use the full
   // network to tighten a few leading candidates on ordinary-sized boards.
   const effort=all.q.size*(merged.length+1);
   const count=effort>4000?0:effort>600?1:effort>120?3:8;
   for(const p of possible.slice(0,count)){
    try{win.set(p.net,S.refine(all,target,p.net,win.get(p.net)))}
    catch(_){/* A single path bound remains valid for an ill-conditioned network. */}
   }
   possible=probes(win,ports,sourceLo,sourceHi,pinErrorMV);
   possible=possible.filter(p=>p.rejectLow||p.rejectHigh);
  }
  const state=blocked?'over':finite(target)?'open':'estimate';
  const proof=support(all),paths=S.partition(all,target);
  const enough=blocked&&!bareBlocked?sufficient(G.edges,terminals,merged,ports,all,target):null;
  return {...info,state,sourceLo,sourceHi,baseUA:fixed.ua,floorUA:all.ua,powerUW:all.ua*sourceLo,proof,
   horizon:plan&&env.budgetUA==null&&plan.sourceV===voltage?S.horizon(fixed,plan):null,
   paths,toleranceReview:tolerances(all,target,possible[0]),edits:blocked?screen(all,target,merged.length>0):null,sufficient:enough,activeNets:all.active,marginUA:finite(target)?target-all.ua:null,
   bareBlocked,loose:all.gap>Math.max(.00001,all.ua*.0001),probeCount:possible.length,probes:possible.slice(0,16)};
 }


 // Remove observations in reverse access order. A retained subset is
 // sufficient in the resistor model, not a diagnosis of any named part.
 function sufficient(edges,terminals,observed,ports,all,threshold){
  const active=new Set(all.active);
  let group=observed.length*all.q.size<5000?[...observed]:observed.filter(t=>active.has(t.net));
  let witness=all;
  if(group.length>=2&&all.q.size*group.length<5000){
   const rank=t=>ports.byNet.get(t.net)?.[0]?.rank??10;
   for(const o of [...group].sort((a,b)=>rank(b)-rank(a)||cmp(b.net,a.net))){
    const rest=group.filter(t=>t!==o);
    if(!rest.length)continue;
    try{
     const reduced=S.solve(edges,[terminals[0],...rest,terminals[1]]);
     if(S.exceeds(reduced,threshold)){group=rest;witness=reduced}
    }catch(_){/* Keep the complete, previously certified set. */}
   }
  }
  return {nets:group.map(t=>t.net),ua:witness.ua,ids:support(witness).map(t=>t.id)};
 }
 // A generic precision setting does not establish the part's tolerance.
 // Repeat with a wider illustrative range on unmarked parts only. Keep the
 // user's inputs, primary decision and identified component specs intact.
 function tolerances(z,target,next){
  // A floating tap can carry zero flow in the first solution but set
  // the next measurement threshold. Include its network in this check.
  const unmarked=[...z.q].filter(([e,q])=>(q!==0n||next)&&e.bomPct==null).map(([e])=>e);
  if(!unmarked.length)return null;
  const trialPct=5;
  const info={ids:unmarked.map(e=>e.id),applied:[...new Set(unmarked.map(e=>e.pct))].sort((a,b)=>a-b)};
  if(info.applied[0]>=trialPct||z.q.size*z.sys.anchors.length>4000)return info;
  try{
   const trial=z.sys.edges.map(e=>e.bomPct==null&&e.pct<trialPct?S.edge({...e,pct:trialPct}):e);
   const q=S.solve(trial,z.sys.anchors);
   if(q.ua>z.ua+1e-8)return info;
   const claim=finite(target)?S.exceeds(q,target):null;
   let probe=null;
   if(next&&claim===false){
    const range=S.windows(q,target).get(next.net);
    if(range){
     let wide=range;
     try{wide=S.refine(q,target,next.net,range)}catch(_){/* keep the path bound */}
     // Retain the union with the primary interval if either solve is loose.
     const lo=Math.min(next.lo,wide.lo),hi=Math.max(next.hi,wide.hi);
     if(lo<next.lo-.0001||hi>next.hi+.0001)probe={pin:next.pin,net:next.net,lo,hi};
    }
   }
   return {...info,trialPct,trialUA:q.ua,over:claim,probe,
    twice:claim!=null?S.scaleBound(q,target):null};
  }catch(_){return info}
 }
 function toleranceText(f){
  const t=f?.toleranceReview;
  if(!t)return '';
  const ids=[...t.ids].sort((a,b)=>a.localeCompare(b,'en',{numeric:true}));
  const names=ids.length>5?ids.slice(0,3).join('、')+' 等 '+ids.length+' 只电阻':ids.join('、');
  const basis=t.applied.length===1?'±'+fmt(t.applied[0],6)+'%':'表内各阻值上限';
  const start=names+' 的器件公差未识别，本次按 '+basis+' 核算。';
  if(t.trialUA==null)return start+'请对照实装规格。';
  const trial='将未识别项的公差放宽至至少 ±'+t.trialPct+'% 后，输入下限为 '+down(t.trialUA,4)+' µA';
  const limit=t.over===null?'。':t.over?'，仍超标。':f.state==='over'?'，此时无法仅凭下限判定超标。':'。';
  const edit=f.edits?.twiceOver&&!t.twice?.twiceOver?
   '若再把阻值翻倍，下限为 '+down(t.twice.twiceUA,4)+' µA，无法仅凭此值判定超标。':'';
  return start+trial+limit+edit;
 }
 function probeTolerance(f){
  const t=f?.toleranceReview,p=t?.probe;
  if(!p)return '';
  return '未识别项若按至少 ±'+t.trialPct+'% 计算，'+p.pin+' 的功耗条件'+
   (p.lo<=0&&p.hi>=f.sourceHi?'不再排除两端电压之间的电位。':'放宽为'+restriction(f,p)+'。');
 }
 // Give a best-case test of a one-resistor edit. Drop only that
 // resistor's heat and relax all unobserved node voltages again. The
 // remaining certificate works for ANY new value of the dropped part.
 function screen(z,limit,conditioned){
  const used=[...z.q].filter(([,v])=>v!==0n).map(([e])=>e);
  const out={...S.scaleBound(z,limit),conditioned,ids:used.map(t=>t.id),checked:0,excluded:[]};
  if(used.length>18||used.length*z.q.size*z.sys.anchors.length>6000)return out;
  for(const e of used){
   try{
    const relaxed=S.solve(z.sys.edges.filter(t=>t!==e),z.sys.anchors);
    out.checked++;
    if(S.exceeds(relaxed,limit))out.excluded.push({id:e.id,ua:relaxed.ua,remaining:support(relaxed).map(q=>q.id)});
   }catch(_){/* Never use an unresolved relaxation to exclude a change. */}
  }
  return out;
 }
 function editAdvice(f){
  const s=f?.edits;
  if(!s)return '';
  const scope=s.conditioned?'保持端间电压和所填电位条件时，':'保持端间电压条件时，';
  const ratio=s.minFactor!=null&&s.minFactor>=1.0001?'若仅将所列电阻等比增大，至少需达到原阻值的 '+down(s.minFactor,5)+' 倍。':'';
  const twice=s.twiceOver?'即使全改为两倍，仍至少需要 '+down(s.twiceUA,4)+' µA。':'';
  const other=s.excluded.length;
  const skip=other&&f.paths.minimum<2?
   other===s.ids.length?'逐一忽略任意一只电阻的损耗，剩余下限仍超标。单改一只无法满足目标。':
    '单独调整 '+s.excluded.slice(0,4).map(t=>t.id).join(' 或 ')+(other>4?' 等':'')+' 无法达标。':'';
  if(!skip&&!ratio&&!twice)return '';
  return scope+skip+ratio+twice+'按原公差核对，改值前还需校验采样、时序及其他负载。';
 }
 function restriction(f,p){
  // A budget is not the electrical rating of a pin. For one-sided
  // restrictions show only the side with information inside the rails.
  if(p.lo>0&&p.hi>=f.sourceHi)return '至少 '+down(p.lo,5)+' V';
  if(p.hi<f.sourceLo&&p.lo<=0)return '至多 '+up(p.hi,5)+' V';
  return '在 '+down(p.lo,5)+' 至 '+up(p.hi,5)+' V 内';
 }
 function groups(f){
  const x=f?.paths;
  if(!x||x.count<2||!x.minimum)return '';
  const forced=x.groups.filter(t=>t.alone),detail=forced.length?'其中 '+forced.slice(0,4).map(g=>g.ids.join('、')+' 这一组单独就需要至少 '+down(g.ua,3)+' µA').join('。')+'。':'';
  if(x.minimum===1&&forced.length===1)return '保持上述条件，'+forced[0].ids.join('、')+' 单独就需要至少 '+down(forced[0].ua,3)+' µA。';
  const required=x.minimum===1?'至少需处理 1 组。':'至少需同时处理 '+x.minimum+' 组。';
  return '保持上述条件，'+x.count+' 组支路互不共用电阻。'+required+detail;
 }
 function need(f){
  const z=f?.sufficient;
  if(!z?.nets.length||z.nets.length===f.independent)return '';
  const ids=f.pins.filter(t=>z.nets.includes(t.net)).map(t=>t.pin);
  return '保留 '+ids.join('、')+' 的电位条件，其他中间点全部放开，下限仍有 '+down(z.ua,4)+' µA。';
 }
 function scan(c,env,pf){
  try{return inspect(c,env,pf)}
  catch(e){
   if(env.lossFloor!==undefined)throw e;
   pf.notes?.push('未完成最低损耗核对。'+e.message);return null;
  }
 }
 function assess(f,reading,error,hold=false){
  if(!f||!finite(reading))return null;
  const cap=reading+error;
  const limitV=f.perV>0?Math.ceil(cap/f.perV*1e6)/1e6:null;
  const engaged=f.wholeInput&&!hold&&finite(f.floorUA);
  const conflict=engaged&&f.floorUA>cap+Math.max(1e-9,Math.abs(cap)*1e-12);
  const state=!engaged?'unbound':conflict?'conflict':'open';
  const hint=!hold&&f.sourceV==null&&limitV!=null&&limitV>=0&&limitV<100?
   '若该读数覆盖唯一输入的全部负载，且实际端间电压高于 '+up(limitV,6)+' V，请优先核对接表位置、器件实装和其他供电。':'';
  const detail=state==='unbound'?'尚未将电流读数与该端口绑定，不能据此判断测量有误。'+hint:
   conflict?'整板读数的上端 '+up(cap,4)+' µA 低于电阻损耗所需的输入。先核对电流表是否在开关后、是否还有其他供电及电阻实装。':
   '没有发现读数低于下限。不能据此认定读数或装配正确。';
  return {state,readingUA:reading,errorUA:error,limitV,upperUA:cap,detail};
 }
 function headline(f){
  const b=title(f.port);
  if(f.state==='missing')return f.limitV!=null?b+' 端间电压高于 '+up(f.limitV,6)+' V 时，目标无法达到':b+' · 待填端间电压';
  if(f.state==='over'&&f.toleranceReview?.over===false)return '按当前公差超标，先核对实装规格';
  if(f.state==='over')return (f.bareBlocked?'单靠改变引脚状态，无法达到目标':'所填引脚电位与目标不相容');
  if(f.state==='open')return '电阻下限未超标，还需核对其他负载';
  return f.floorUA>0?'已列电阻对输入电流的最低要求':'已列电阻未给出正的下限';
 }
 function summary(f){
  const b=f.port,h=title(b)+'　'+b.pa+'（'+b.a+'）对 '+b.pb+'（'+b.b+'）';
  const per='仅端间条件每伏至少 '+down(f.perV,5)+' µA。';
  const cond=f.targetUA!=null?f.targetFrom+' '+fmt(f.targetUA,5)+' µA。':'';
  const v=f.sourceV!=null?'输入 '+fmt(f.sourceV,7)+' V ±'+fmt(f.sourceErrorMV)+' mV。折算输入至少 '+down(f.floorUA,5)+' µA。':'';
  return h+'。'+per+cond+v+headline(f)+'。';
 }
 function question(f){
  const p=f.probes?.[0];
  if(f.state==='missing')return '请先核对 '+f.port.pa+' 与 '+f.port.pb+' 的实际端间电压。';
  if(f.state==='over'&&f.toleranceReview?.over===false)return '请先查清未识别的电阻公差。按更宽的范围复算后，仅凭下限无法判定超标。';
  if(f.state==='over')return f.bareBlocked?'先核对电阻是否常接、阻值与装配是否一致，以及测量位置是否覆盖这条路径。':'优先复核 '+(f.sufficient?.nets||f.activeNets).join('、')+' 相对 '+f.port.pb+' 的电位是否处在同一稳态。';
  if(!p)return '未见足以否定目标的损耗，仍须核对芯片、周期活动及其他负载。';
  return '要满足目标，'+p.pin+'（'+p.net+'）相对 '+f.port.pb+' 的实际电位须'+restriction(f,p)+'。计入读数误差后若不相容，即可排除。功耗条件不能代替引脚额定值。';
 }
 function plan(f,check){
  if(!f)return null;
  const conflict=check?.state==='conflict',over=f.state==='over',next=f.probes?.[0];
  if(!conflict&&!over&&!(finite(f.targetUA)&&(f.explicit&&next||f.state==='missing'&&f.limitV!=null)))return null;
  const b=f.port;
  const first=conflict?'先核对整板电流的测量位置':over?headline(f):next?'核对 '+next.pin+' 相对 '+b.pb+' 的电位':'核对 '+b.pa+' 与 '+b.pb+' 的端间电压';
  return {title:first,label:conflict?'读数与条件矛盾':over?'最低损耗超标':'达标必要条件',priority:conflict?1.5:over?6:17,
   action:'design',kind:'floor',points:[...new Set([next?.pin,b.pa,b.pb,...f.pins.map(t=>t.pin)].filter(Boolean))],
   nets:[b.a,b.b,...(next?[next.net]:[]),...(f.activeNets||[])],path:[b.pa,b.pb],
   why:summary(f)+(conflict?check.detail:''),test:question(f),expected:premise+' '+note,conflict,over};
 }
 function horizonText(f){
  const d=f?.horizon;if(!d)return '';
  const days=d.daysMax!=null&&d.daysMax<=36500?'按此分配最多支撑 '+fmt(d.daysMax,2)+' 天。':'';
  const gap=d.shortMAh>0?'，至少还差 '+fmt(d.shortMAh,3)+' mAh':'';
  return '若该端间电压和接线持续不变，按 '+d.capacityMAh+' mAh 分配 '+d.usablePct+'%，可分配至多 '+fmt(d.allocatedMAh,3)+' mAh。'+
   d.days+' 天仅固定接线就需至少 '+fmt(d.minMAh,3)+' mAh'+gap+'。'+days+'不外推单次引脚读数，不含其他负载，实际续航须实测。';
 }
 function lines(f,check){
  if(!f)return [];
  const parts=f.proof||f.unitProof;
  const d=[summary(f),premise,note,'统一电阻公差下限 '+fmt(f.tolerancePct)+'%，有更大已识别公差时取大。'+(f.links?'不把 '+f.links+' 只零欧器件当成理想短路。':'')+(f.omitted?'另有 '+f.omitted+' 只未用电阻。':'')];
  if(parts.length)d.push('核算涉及 '+parts.map(q=>q.id).join('、')+'。每个实装电阻只计一次。');
  if(f.sourceV!=null&&f.limitV!=null)d.push('只看电阻接线，超过 '+up(f.limitV,6)+' V 即不可能达到该目标。仅适用于所列条件。');
  if(f.pins.length)d.push('相对 '+f.port.pb+' 的同一稳态条件　'+f.pins.map(t=>t.pin+'（'+t.net+'）'+fmt(t.v,6)+' V ±'+fmt(t.errorMV)+' mV').join('、')+'。未指定这些电位时下限为 '+down(f.baseUA,5)+' µA。');
  if(horizonText(f)&&check?.state!=='conflict')d.push(horizonText(f));
  if(groups(f))d.push(groups(f));
  if(editAdvice(f))d.push(editAdvice(f));
  if(toleranceText(f))d.push(toleranceText(f));
  for(const e of f.edits?.excluded||[])d.push('暂不计 '+e.id+' 的发热，剩余电阻仍需要至少 '+down(e.ua,4)+' µA。');
  if(need(f))d.push(need(f));
  if(check)d.push(check.detail);
  if(f.loose)d.push('数值计算只给出较松的可证下限，不能当作可达到的最低值。');
  d.push(question(f));if(probeTolerance(f))d.push(probeTolerance(f));return d;
 }

 // Only transfer a hypothetical source and numeric limits. Reconstruct the
 // proof on each board. Reusing a pin reading across an edit can wrongly
 // turn a newly open input into an apparent power saving.
 function revision(a,b,env,settings,opts){
  const model=env.lossFloor;
  if(!model)return null;
  const optsA={...model};delete optsA.pins;delete optsA.wholeInput;
  const trial={...settings,lossFloor:optsA};
  const diagnostic=reason=>({state:'unverified',ref:'电阻损耗下限',before:'原版条件',after:'需复核',why:reason});
  if(model.sourceV==null&&env.standbyPlans?.length)return diagnostic('待机计划的电压没有自动转用到改版，请在电阻损耗下限中明示共同电压。');
  if(!opts.comparable)return diagnostic('两版测量边界或公共工况未对齐。未迁移端间电压、引脚电位或整板电流。');
  const changed=Object.keys(env.overrides||{}).length;
  if(changed)return diagnostic('存在临时改值，无法将当前损耗下限直接作为原工程的基准。');
  const left=inspect(a,trial,{}),port=left?.port;
  if(!port)return diagnostic('原版没有唯一供电端口。');
  if(port.id&&opts.batteryV!=null&&left.sourceV!==opts.batteryV)return diagnostic('两处对比电压不一致。请给两版设置相同的端间电压。');
  const binding=port.id?{source:port.id}:{from:port.a,ref:port.b};
  const right=inspect(b,{...trial,lossFloor:{...optsA,...binding}},{});
  if(!right||['pa','pb','a','b'].some(k=>right.port[k]!==port[k])||port.id&&!opts.samePart(port.id))
   return diagnostic('输入端的网络、器件、极性或引脚已改变。不能沿用原版的测量边界。');
  const ids=new Map(right.unitProof.map(e=>[e.id,e]));
  const eq=left.unitProof.every(t=>{
   const x=ids.get(t.id);return x&&x.from===t.from&&x.to===t.to&&x.tolerancePct<=t.tolerancePct;
  });
  const describe=t=>!t.unitProof.length?'未找到可用电阻路径':t.floorUA!=null?'至少 '+down(t.floorUA,4)+' µA'+(t.state==='over'?'，超标':''):
    t.limitV!=null?'超过 '+up(t.limitV,6)+' V 即超标':'每伏至少 '+down(t.perV,5)+' µA';
  const label=left.sourceV!=null?fmt(left.sourceV,6)+' V ±'+fmt(left.sourceErrorMV)+' mV':'每伏条件';
  const why='在 '+label+' 下独立复算，两版均放开中间节点的电位。'+
    (model.pins?.length||model.wholeInput?'原版的电位条件与整板测量不用于对比。':'');
  const open=!eq||!right.unitProof.length||!left.unitProof.length;
  const before=left.perV,after=right.perV;
  const state=right.state==='over'&&left.state!=='over'?'raised':
   open?'unverified':after>before+1e-7?'raised':right.state==='over'?'remains':after+1e-7<before?'reduced':'remains';
  const explain=open?'原有电阻路径、端点或可用公差发生变化，不能从较低的下限推断省电。':
   right.state==='over'?'新版仅这部分损耗就超过目标。':left.state==='over'?'新版仅靠这些电阻不能再排除达标，仍需核对其他耗电。':'下限的变化不能代替实际功耗差。';
  return {state,ref:title(port)+' 输入下限',before:describe(left),after:describe(right),why:why+explain,
   loss:{sourceV:left.sourceV,sourceErrorMV:left.sourceErrorMV,targetUA:left.targetUA,
     beforeUA:left.floorUA,afterUA:right.floorUA,beforePerV:before,afterPerV:after,terminals:[port.pa,port.pb]}};
 }
 return {revision,contacts,choose,inspect,scan,assess,editAdvice,toleranceText,probeTolerance,restriction,groups,need,summary,headline,question,plan,lines,horizonText,down,up,fmt,premise,note};
})();
if(typeof module!=='undefined'&&module.exports)module.exports=LossFloor;
