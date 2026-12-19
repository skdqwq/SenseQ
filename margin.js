'use strict';
const Margin=(()=>{
 const N=typeof require==='function'?require('./network.js'):Network;
 const IO=typeof require==='function'?require('./circuit-io.js'):CircuitIO;
 const finite=Number.isFinite,clip=(x,a,b)=>Math.max(a,Math.min(x,b));
 const value=(v,def=null)=>v==null||typeof v==='boolean'||String(v).trim()===''||!finite(Number(v))?def:Number(v);
 const get=(o,k,d)=>o&&Object.hasOwn(o,k)?o[k]:d;
 const txt=(v,m=4)=>finite(v)?String(Number(v.toFixed(m))):'未知';
 const rank={danger:0,risk:1,ask:2,ok:3};
 const flag=(x,low,high,abs)=>!finite(x)?'ask':finite(abs)&&x>abs+1e-9?'danger':(finite(low)&&x<low-1e-9)||(finite(high)&&x>high+1e-9)?'risk':'ok';
 function resistorWindow(p,refs){
  const a=refs.slva689.rows,[coef]=a.rc.nums,[std,fast]=a.rise.nums;
  const speed=value(p.khz),tmax=speed===400?fast:speed===100?std:null,vol=value(p.vol),sink=value(p.sink);
  const v=value(p.v),cap=value(p.cap),capTol=value(p.capTol,0),vmax=value(p.vmax,v),r=value(p.r),rlo=value(p.rlo,r),rhi=value(p.rhi,r);
  const knownU=v>0&&vmax>=v&&vol!=null&&vol>=0&&vol<v&&sink>0;
  const knownT=tmax&&cap>0&&capTol>=0&&capTol<=1000;
  const goodR=r>0&&rlo>0&&rhi>0&&rlo<=r&&rhi>=r;
  const capHi=cap>0&&capTol>=0?cap*(1+capTol/100):null;
  const ma=knownU&&goodR?(v-vol)*1000/r:null,maWorst=knownU&&goodR?(vmax-vol)*1000/rlo:null;
  const ns=cap>0&&goodR?coef*r*cap/1000:null,nsWorst=capHi&&goodR?coef*rhi*capHi/1000:null;
  const minR=knownU?(vmax-vol)*1000/sink:null,maxR=knownT?tmax*1000/(coef*capHi):null;
  const capMax=tmax&&goodR?tmax*1000/(coef*rhi):null;
  const strong=!!(minR&&goodR&&rlo<minR-1e-8),weak=!!(maxR&&goodR&&rhi>maxR+1e-8),nominalBad=!!(ma&&ma>sink+1e-8||ns&&tmax&&ns>tmax+1e-8);
  const status=p.ambiguous?'ask':!goodR?'ask':strong||weak?'risk':!minR||!maxR?'ask':'ok';
  const title=p.ambiguous?'存在混合电压或未建模支路':!goodR?'没有可确认的无源上拉':strong&&weak?'时序和灌电流都超限':strong?'拉低所需电流超预算':weak?'上升时间超限':status==='ok'?'给定上拉预算内':'待补充总线条件';
  const continuous=!!(minR&&maxR&&minR>maxR),e24=[];
  const tol=value(p.partTol,1)/100;
  if(!p.ambiguous&&minR&&maxR&&tol>=0&&tol<1){
   for(let k=0;k<8;k++)for(const base of [10,11,12,13,15,16,18,20,22,24,27,30,33,36,39,43,47,51,56,62,68,75,82,91]){
    const x=base*10**(k-1);
    if(x*(1-tol)>=minR-1e-8&&x*(1+tol)<=maxR+1e-8)e24.push(x);
   }
  }
  e24.sort((x,y)=>Math.abs(Math.log(x/Math.sqrt(minR*maxR)))-Math.abs(Math.log(y/Math.sqrt(minR*maxR))));
  return {status,title,v,vmax,r,rlo,rhi,speed,vol,sink,cap,capHi,ma,maWorst,ns,nsWorst,tmax,minR,maxR,capMax,continuous,nominalBad,weak,strong,
    remainingPF:capMax&&capHi?capMax-capHi:null,spareMA:maWorst==null?null:sink-maWorst,replacements:e24.slice(0,3),partTolerancePct:tol*100};
 }
 function solveLine(c,bus,env,report,refs){
  const branches=[],vias=[],tapIssues=new Set(),roots=new Map(),adj=new Map(),links=N.union(),pmap=new Map();
  for(const e of c.elements)if(e.type==='R'&&e.value===0||e.type==='L'&&!e.dcr)links.link(e.a,e.b);
  const root=links.find;
  const powers=new Set([...Object.keys(c.rails),c.ground,...c.conditions.map(t=>t.net)].map(root));
  for(const e of c.elements)if(e.type==='V'){
    if(root(e.b)===root(c.ground))powers.add(root(e.a));
    if(root(e.a)===root(c.ground))powers.add(root(e.b));
  }
  const rr=new Map(c.params.filter(p=>p.kind==='element').map(p=>[p.id,p.tol]));
  for(const e of c.elements){
    if(e.type==='R'&&e.value>0)for(const [a,z] of [[e.a,e.b],[e.b,e.a]]){
      const n=root(a);if(!adj.has(n))adj.set(n,[]);adj.get(n).push({e,to:root(z),raw:z})
    }
    if(['V','I','E','G','A','D','REG'].includes(e.type))for(const t of [e.a,e.b]){if(!pmap.has(root(t)))pmap.set(root(t),[]);pmap.get(root(t)).push(e.id)}
  }
  const seed=root(bus.net),todo=[seed],seen=new Set(),used=new Set();
  while(todo.length){
   const n=todo.pop();if(seen.has(n))continue;seen.add(n);
   if(powers.has(n)){tapIssues.add('总线与电源或地短接');continue}
   if(pmap.has(n))tapIssues.add('有源支路 '+pmap.get(n).slice(0,4).join('、'));
   for(const {e,to,raw} of adj.get(n)||[]){
     if(used.has(e.id))continue;used.add(e.id);
     const q={id:e.id,r:e.value,tol:rr.get(e.id)||0,a:root(e.a),b:root(e.b)};
     if(powers.has(to)){roots.set(to,raw);branches.push({...q,rail:raw})}
     else{vias.push(q);todo.push(to)}
   }
  }
  for(const u of c.unknown)if(u.nets.some(q=>seen.has(root(q))))tapIssues.add('未知支路 '+u.id);
  if(roots.size>1||roots.has(root(c.ground)))tapIssues.add('多个参考电位或下拉');
  for(const cond of c.conditions)if(roots.has(root(cond.net))&&report.invalidReg.has(cond.id))tapIssues.add('稳压条件不成立');
  const rail=roots.size===1?[...roots.values()][0]:'',vr=report.voltageRanges[rail],v=report.nominal.volts[rail];
  function eq(k){
   const series=[...branches,...vias];
   if(!branches.length||tapIssues.size)return null;
   if(!vias.length)return 1/branches.reduce((s,b)=>s+1/(b.r*(1+k*b.tol/100)),0);
   const rails=Object.fromEntries([...roots.keys()].map(n=>[n,1]));rails[seed]=0;
   const h=N.solve({ground:seed,rails,elements:series.map(t=>({type:'R',id:t.id,a:t.a,b:t.b,value:t.r*(1+k*t.tol/100)}))});
   if(h.errors.length||!(h.railCurrent[seed]<0))return null;
   return -1/h.railCurrent[seed];
  }
  const r=eq(0),rlo=eq(-1),rhi=eq(1),localCap=c.elements.filter(x=>x.type==='C'&&[x.a,x.b].some(n=>seen.has(root(n)))&&[x.a,x.b].some(n=>root(n)===root(c.ground))).reduce((s,e)=>s+e.value*1e12,0);
  if(localCap&&value(env.cap)!==null&&localCap>Number(env.cap)+1e-7)tapIssues.add('总电容小于已识别的并联标称电容');
  const m=resistorWindow({r,rlo,rhi,v,vmax:vr?.max,khz:env.khz,vol:env.vol,sink:env.sink,cap:env.cap,capTol:env.capTol,ambiguous:tapIssues.size>0},refs);
  if(bus.candidate){m.assumed=m.status;m.status='ask';m.title='按网名推测为总线，需确认 · '+m.title}
  return {...bus,...m,localCap,branches,vias,issues:[...tapIssues],rail};
 }
 // Endpoints are exhaustive only when the configured independent parameter count fits the budget.
 function cases(params,cost,requested){
   const m=params.length;
   if(!m)return {mode:'nominal',masks:[],total:1};
   const budget=clip(Math.trunc(value(requested,2048)),2,4096);
   const cap=Math.max(2,Math.min(budget,Math.floor(360000/Math.max(1,cost))));
   if(m<=12&&2**m<=cap){
    return {mode:'corners',total:2**m,masks:Array.from({length:2**m},(_,k)=>Array.from({length:m},(_,i)=>k&(1<<i)?1:-1))};
   }
   const count=Math.min(cap,Math.max(32,Math.min(256,4*m+12))),masks=[];let seed=19112026;
   const next=()=>{seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;return (seed>>>0)/4294967296};
   for(let i=0;i<count;i++)masks.push(Array.from({length:m},(_,j)=>i===0?-1:i===1?1:i===2?j%2?1:-1:i===3?j%2?-1:1:i%4===0?2*next()-1:next()<.5?-1:1));
   return {mode:'sample',total:count,masks};
 }
 function scenario(params,m){
   const rails=Object.create(null),values=Object.create(null);
   if(m)for(let j=0;j<params.length;j++){const q=params[j];(q.kind==='rail'?rails:values)[q.id]=q.base*(1+q.tol*m[j]/100)}
   return {rails,values}
 }
 function range(){return {min:null,max:null,minAt:0,maxAt:0,count:0}}
 function extend(r,x,k){
  if(!finite(x))return;
  if(!r.count||r.min>x){r.min=x;r.minAt=k}if(!r.count||r.max<x){r.max=x;r.maxAt=k}r.count++;
 }
 function difference(s,q){const a=s.volts[q.net],b=s.volts[q.ref];return finite(a)&&finite(b)?a-b:null}
 function conditionStatus(c,s){
  const invalid=new Map();
  for(const q of c.conditions){
   if(q.invalid){invalid.set(q.id,q.why);continue}
   const i=s.volts[q.vin],o=s.volts[q.net],load=-s.currents[q.id]?.i;
   let why='';
   if(!finite(i)||!finite(o)||!finite(load))why='供电或反馈工作点未确定';
   else if(finite(q.min)&&i<q.min-1e-9||finite(q.max)&&i>q.max+1e-9)why='输入不在适用范围';
   else if(finite(q.vmin)&&o<q.vmin-1e-9||finite(q.vmax)&&o>q.vmax+1e-9)why='设定输出超出可调范围';
   else if(i-o<=0||i-o+1e-9<q.minDrop)why='稳压输入余量不足';
   else if(load< -1e-8||finite(q.maxA)&&load>q.maxA+1e-8)why='出现反向供电或负载电流超过模型范围';
   if(why)invalid.set(q.id,why);
  }
  for(const q of c.conditions)if(invalid.has(q.id)){
   const g=s.groups.find(x=>x.elements.includes(q.id));
   for(const t of c.conditions)if(g?.elements.includes(t.id)&&!invalid.has(t.id))invalid.set(t.id,'同一分区的驱动条件不成立');
  }
  return invalid;
 }
 function deriveLimit(o,l,y,m,k){
  if(!finite(y)||!finite(m)){o.omitted++;return}
  o.count++;if(Math.abs(m)<1e-12){if(flag(y,l.min,l.max,l.abs)!=='ok')o.impossible=true;return}
  const hi=[l.max,l.abs].filter(finite);
  for(const [v,lower] of [[l.min,true],[hi.length?Math.min(...hi):null,false]]){
    if(!finite(v))continue;const b=(v-y)/m;
    if(lower===(m>0)){if(o.min==null||b>o.min){o.min=b;o.minAt=k}}
    else if(o.max==null||b<o.max){o.max=b;o.maxAt=k}
  }
 }
 function estimate(raw,env={},refs,store=[]){
   const c=IO.compile(raw,env,refs,store);
   const linear=!c.elements.some(e=>e.type==='D');
   const groups=N.setup(c).parts,maxBlock=groups.reduce((w,q)=>Math.max(w,q.names.length),0);
   const plan=cases(c.params,(c.nodes.length+c.elements.length)*(linear?1:15)*Math.max(1,maxBlock/650),env.maxScenarios);
   const samples=[null,...plan.masks],nominal=N.solve(c),V=Object.fromEntries(c.nodes.map(n=>[n,range()])),P=Object.fromEntries(c.elements.map(e=>[e.id,{amp:range(),p:range(),u:range()}]));
   const rail=env.sweepRail&&c.nodes.includes(env.sweepRail)?env.sweepRail:'';
   const byRail=c.params.findIndex(t=>t.kind==='rail'&&t.id===rail),limits=c.limits.map(q=>({...q}));
   for(const q of c.conditions)if(!q.invalid){
    for(const [id,net,ref,min,max] of [['稳压输入',q.vin,q.g,q.min,q.max],['设定输出',q.net,q.g,q.vmin,q.vmax],['输入余量',q.vin,q.net,q.minDrop,null]])if(min!=null||max!=null)limits.push({id:q.id+' '+id,net,ref,min:min??null,max:max??null,abs:null,basis:q.source,precondition:true});
   }
   const related=new Map();
   for(const x of nominal.groups){
    const found=c.conditions.filter(y=>x.elements.includes(y.id));if(found.length)for(const n of x.nodes)related.set(n,found.map(y=>y.id));
   }
   for(const v of c.conditions)if(v.invalid)related.set(v.net,[v.id]);
   const unpowered=new Set(),devices=new Map(c.elements.map(e=>[e.id,e]));
   const links=N.union();
   for(const e of c.elements)if(e.type==='R'&&e.value===0||e.type==='L'&&!e.dcr)links.link(e.a,e.b);
   for(const g of nominal.groups)if(g.solved&&g.anchors.every(n=>links.find(n)===links.find(c.ground))&&g.elements.every(id=>['R','L','C'].includes(devices.get(id)?.type)))for(const n of g.nodes)unpowered.add(n);
   const unknownByNet=new Map();
   for(const item of c.unknown)for(const n of item.nets){if(!unknownByNet.has(n))unknownByNet.set(n,new Set());unknownByNet.get(n).add(item.id)}
   // When the independent supply is unspecified, a reverse calculation clamps that
   // rail to a trial value. An unknown device on the upstream side cannot then load
   // a downstream divider via the clamped node. Retain uncertainty for nominal DC.
   const isolatedUnknown=new Map(),isolatedPaths=new Map();
   const reverseOnly=rail&&linear&&!Object.hasOwn(c.rails,rail);
   if(reverseOnly){
     const anchored=N.solve(c,{rails:{[rail]:0}});
     for(const g of anchored.groups){
       const unknownPins=new Set(g.nodes.flatMap(n=>[...(unknownByNet.get(n)||[])]));
       for(const n of g.nodes){isolatedUnknown.set(n,unknownPins);isolatedPaths.set(n,g.elements)}
     }
   }
   const localModels=new Map();
   for(const g of nominal.groups){
    const affected=new Set(g.nodes.flatMap(n=>[...(unknownByNet.get(n)||[])]));
    for(const n of g.nodes){if(affected.size)unknownByNet.set(n,affected);localModels.set(n,g.elements)}
   }
   const gates=limits.map(l=>{
    const incomplete=[...new Set([...(unknownByNet.get(l.net)||[]),...(unknownByNet.get(l.ref)||[])])];
    const conditional=incomplete.filter(id=>!Object.hasOwn(c.rails,l.net)&&l.net!==c.ground&&unknownByNet.get(l.net)?.has(id)||!Object.hasOwn(c.rails,l.ref)&&l.ref!==c.ground&&unknownByNet.get(l.ref)?.has(id));
    const influence=reverseOnly?isolatedPaths:localModels;
    const path=[...new Set([...(influence.get(l.net)||[]),...(influence.get(l.ref)||[])])];
    const boundUnknown=reverseOnly?[...new Set([...(isolatedUnknown.get(l.net)||[]),...(isolatedUnknown.get(l.ref)||[])])]:conditional;
    return {...l,range:range(),nominal:unpowered.has(l.net)||unpowered.has(l.ref)?null:difference(nominal,l),invalid:0,affects:conditional,boundUnknown,path:path.slice(0,64),pathSize:path.length,depends:[...new Set([...(related.get(l.net)||[]),...(related.get(l.ref)||[])])],
     allowance:{min:null,max:null,impossible:false,count:0,omitted:0}};
   });
   let failed=0;const invalidReg=new Map(),allErrors=new Map(),validNominal=conditionStatus(c,nominal);
   const vVars=Object.entries(V),pVars=Object.entries(P);
   const records=samples.map((signs,k)=>{
     const sc=scenario(c.params,signs),s=k?N.solve(c,sc):nominal;
     const invalid=k?conditionStatus(c,s):validNominal;
     for(const [id,reason] of invalid)if(!invalidReg.has(id))invalidReg.set(id,reason);
     if(s.errors.length)failed++;
     for(const err of s.errors)if(!allErrors.has(err.code+'-'+err.id+'-'+err.reason))allErrors.set(err.code+'-'+err.id+'-'+err.reason,err);
     for(const [n,r] of vVars)extend(r,s.volts[n],k);
     for(const [id,r] of pVars){
      const x=s.currents[id];if(!x)continue;extend(r.p,x.power,k);extend(r.amp,Math.abs(x.i),k);extend(r.u,Math.abs(x.vr),k)
     }
     let a,b,factor=1;
     if(rail&&linear&&gates.length){
       if(byRail>=0&&signs)factor=1+c.params[byRail].tol*signs[byRail]/100;
       const x=get(sc.rails,rail,get(c.rails,rail,null));
       if(finite(x)){
         a=s;
         b=N.solve(c,{values:sc.values,rails:{...sc.rails,[rail]:x+factor}});
       }else{
         a=N.solve(c,{values:sc.values,rails:{...sc.rails,[rail]:0}});
         b=N.solve(c,{values:sc.values,rails:{...sc.rails,[rail]:factor}});
       }
     }
     for(const test of gates){
      const t=difference(s,test),bad=!test.precondition&&test.depends.some(v=>invalid.has(v));
      if(!bad&&finite(t)&&!unpowered.has(test.net)&&!unpowered.has(test.ref))extend(test.range,t,k);else test.invalid++;
      if(a&&b){
       const t0=difference(a,test),t1=difference(b,test),dx=get(c.rails,rail,0);
       if(finite(t0)&&finite(t1))deriveLimit(test.allowance,test,t0-(t1-t0)*dx,t1-t0,k);
       else test.allowance.omitted++;
      }
     }
     return {k};
   });
   function witness(k){
     if(k===0||!samples[k])return [];
     return c.params.map((t,i)=>({id:t.id,type:t.kind,value:t.base*(1+t.tol*samples[k][i]/100),pct:t.tol*samples[k][i]}))
   }
   const edge={min:null,max:null,loBy:'',hiBy:'',infeasible:false,active:0,partial:0};
   for(const t of gates){
    const r=t.range,baseBad=!t.precondition&&t.depends.some(v=>validNominal.has(v));
    const op=baseBad||unpowered.has(t.net)||unpowered.has(t.ref)?'ask':flag(t.nominal,t.min,t.max,t.abs);
    const low=flag(r.min,t.min,t.max,t.abs),hi=flag(r.max,t.min,t.max,t.abs);
    let mode=rank[low]<rank[hi]?low:hi;
    if(rank[op]<rank[mode])mode=op;
    if((t.invalid||t.affects.length)&&mode==='ok')mode='ask';
    const loMargin=finite(t.min)&&finite(r.min)?r.min-t.min:Infinity;
    const hiMargin=finite(r.max)?Math.min(...[t.max,t.abs].filter(finite))-r.max:Infinity;
    t.status=mode;t.at=loMargin<hiMargin?r.minAt:r.maxAt;t.nominalStatus=op;
    t.cornerOnly=op==='ok'&&rank[mode]<2;
    t.margin=finite(r.min)?Math.min(...[finite(t.min)?r.min-t.min:null,finite(t.max)?t.max-r.max:null,finite(t.abs)?t.abs-r.max:null].filter(finite)):null;
    if(!finite(t.margin))t.margin=null;
    const bound=t.allowance;
    if(bound.omitted||t.boundUnknown.length)edge.partial++;
    if(bound.count&&!bound.omitted&&!t.boundUnknown.length){
      edge.active++;
      if(bound.impossible)edge.infeasible=true;
      if(finite(bound.min)&&(!finite(edge.min)||bound.min>edge.min)){edge.min=bound.min;edge.loBy=t.id;edge.minAt=bound.minAt}
      if(finite(bound.max)&&(!finite(edge.max)||bound.max<edge.max)){edge.max=bound.max;edge.hiBy=t.id;edge.maxAt=bound.maxAt}
    }
   }
   if(finite(edge.min)&&finite(edge.max)&&edge.min>edge.max+1e-8)edge.infeasible=true;
   const issues=c.warnings.map(w=>({...w,status:w.level}));
   for(const [id,reason] of invalidReg)issues.push({id,status:'ask',why:reason+'，不依据该工况为下游器件放行。'});
   for(const e of allErrors.values())issues.push({id:e.code==='SHORT'?'电源短接':'未求解分区 '+(e.id+1),status:e.code==='SHORT'?'danger':'ask',why:e.reason,net:e.members,links:e.links});
   for(const t of c.elements){
    const r=P[t.id];
    if(t.power>0&&r.p.max>t.power)issues.push({id:t.id,status:'risk',why:'已建模耗散 '+txt(r.p.max*1e3,3)+' mW 超过标称 '+txt(t.power*1e3,3)+' mW',net:[t.a,t.b],at:r.p.maxAt});
    if(t.rated>0&&r.u.max>t.rated)issues.push({id:t.id,status:'risk',why:'端电压绝对值 '+txt(r.u.max)+' V 超过标称 '+t.rated+' V',net:[t.a,t.b],at:r.u.maxAt});
   }
   const report={circuit:c,nominal,voltageRanges:V,componentRanges:P,invalidReg};
   const lines=c.buses.map(b=>solveLine(c,b,env,report,refs));
   const statuses=[...gates,...issues,...lines].map(t=>t.status);
   if(c.unknown.length)statuses.push('ask');
   const counts=Object.fromEntries(Object.keys(rank).map(k=>[k,statuses.filter(q=>q===k).length]));
   const examples=[...new Set([...gates.map(q=>q.at),...issues.map(q=>q.at),edge.maxAt,edge.minAt].filter(k=>k>0))];
   const witnesses=Object.fromEntries(examples.map(k=>[k,witness(k)]));
   gates.sort((a,b)=>rank[a.status]-rank[b.status]||Number(b.cornerOnly)-Number(a.cornerOnly));
   issues.sort((a,b)=>rank[a.status]-rank[b.status]);
   return {...report,invalidReg:Object.fromEntries(invalidReg),gates,issues,lines,counts,witnesses,
     boundary:rail&&linear?{...edge,rail}:null,plan:{mode:plan.mode,scenarios:records.length,variables:c.params.length,linear,partialScenarios:failed,voltageScope:linear&&plan.mode==='corners'?'independent-endpoints':'evaluated-only'}};
 }
 return {estimate,resistorWindow,scenario,cases,txt};
})();
if(typeof module!=='undefined'&&module.exports)module.exports=Margin;
