'use strict';
// Invert a single unknown passive return without guessing a list of values.
// For a fixed component corner, all readings have the form
// f(R) = far + (near - far) * Z / (R + Z), 0 <= R <= infinity.
// near and far are response per supply volt at a tied and open port.
const IsolationLoad=(()=>{
 const server=typeof require==='function',N=server?require('./isolation-network.js'):IsolationNetwork;
 const P=server?require('./isolation-policy.js'):IsolationPolicy;
 const Pair=server?require('./isolation-pair.js'):IsolationPair;
 const empty=()=>({lo:Infinity,hi:-Infinity});
 const add=(q,x)=>{q.lo=Math.min(q.lo,x);q.hi=Math.max(q.hi,x)};
 const all=()=>[{lo:0,hi:Infinity}];
 const eps=1e-7;
 const series=()=>({curves:[],lo:0,hi:0});
 function push(s,near,far,z){
  if(!(z>0&&Number.isFinite(z)&&Number.isFinite(near)&&Number.isFinite(far)))throw Error('等效电阻或端电压不适合反推。');
  s.curves.push({near,far,z});
 }
 const val=(c,r)=>r===0?c.near:r===Infinity?c.far:c.far+(c.near-c.far)*(c.z/(c.z+r));
 function range(s,r){
  const box=empty();
  for(const c of s.curves){
   add(box,val(c,r.lo));add(box,val(c,r.hi));
  }
  return {lo:box.lo+s.lo,hi:box.hi+s.hi};
 }
 function voltage(q,v){
  return {lo:q.lo*(q.lo<0?v.hi:v.lo),hi:q.hi*(q.hi<0?v.lo:v.hi)};
 }
 function intersect(a,b){
  const ranges=[];
  for(const x of a)for(const y of b){
   const lo=Math.max(x.lo,y.lo),hi=Math.min(x.hi,y.hi);
   if(lo<=hi)ranges.push({lo,hi});
  }
  return ranges;
 }
 // A union of half-lines is either empty, full, or has at most two parts.
 // Select the source endpoint by the sign of the observation bound. This
 // also handles negative readings on a differential voltage measurement.
 function half(s,limit,source,less){
  const k=less?1:-1,edge=limit+k*eps;
  const scale=less?(edge<0?source.hi:source.lo):(edge<0?source.lo:source.hi);
  const target=edge/scale-(less?s.lo:s.hi);
  let left=-1,right=Infinity;
  for(const c of s.curves){
   const a=k*(c.near-target),b=k*(c.far-target);
   if(a<=0&&b<=0)return all();
   if(a>0&&b>0)continue;
   if(b===0)continue; // Only the exactly open case, evaluated separately.
   const cut=-c.z*a/b;
   if(!(cut>=0)||!Number.isFinite(cut))throw Error('反推边界数值异常，请核对量程。');
   const pad=(cut+1)*1e-10;
   if(a<=0)left=Math.max(left,cut+pad);else right=Math.min(right,Math.max(cut-pad,0));
   if(left>=right)return all();
  }
  return [...(left>=0?[{lo:0,hi:left}]:[]),...(Number.isFinite(right)?[{lo:right,hi:Infinity}]:[])];
 }
 const allowed=(s,q,v)=>intersect(half(s,q.hi,v,true),half(s,q.lo,v,false));
 function profiles(g,sites,limits,full,coefficients){
  const meters=[...new Set([-1,1].map(sign=>limits.meterMOhm*1e6*(1+sign*limits.meterTolerancePct/100)))];
  const groups=new Map(g.groups.map(x=>[x,empty()]));
  const items=sites.map((t,i)=>({id:'L'+(i+1),site:t.net,key:t.id,load:series(),at:series(),h:empty(),z:empty(),mv:g.points.map(series),openMV:g.points.map(series)}));
  let work=0;
  const calculation=N.run(g,{...limits,sites:[]},(group,nodes,points,result)=>{
   const {v,z,probes}=result,n=nodes.length;
   add(groups.get(group),result.g);
   for(const t of items){
    const i=nodes.indexOf(t.key);if(i<0)continue;
    t.group=group;
    work+=1+points.length*(1+meters.length);
    if(work>300000)throw Error('单负载反推的公差分支过多。请缩小电阻网络，本次未使用采样近似。');
    const h=v[i],r=z[i*n+i];
    if(!(r>0))throw Error('候选端与参考端相同或无有限等效阻抗。');
    const x=k=>k<0?0:z[i*n+k];
    add(t.h,h);add(t.z,r);
    push(t.load,(result.g+h*h/r)*1e6,result.g*1e6,r);
    push(t.at,h/r*1e6,0,r);
    for(const [j,p] of points.entries()){
     const a=probes[j],coupling=x(p.a)-x(p.b),transfer=h*coupling/r;
     const tied=a.v-transfer,remaining=a.r-coupling*coupling/r;
     if(remaining< -1e-6||Math.abs(tied)>1.00000001)throw Error('负载反推的端口等效参数异常。');
     const rp=Math.max(0,remaining);
     push(t.openMV[p.index],tied*1000,a.v*1000,r);
     for(const meter of meters){
      // With the meter already across the probe, the resistance seen
      // from the unknown load terminal changes as well.
      const zWithMeter=r*(meter+rp)/(meter+a.r);
      push(t.mv[p.index],tied*1000*meter/(meter+rp),a.v*1000*meter/(meter+a.r),zWithMeter);
     }
    }
   }
  });
  const base=calculation.states[0];
  for(const t of items){
   if(!t.group)throw Error('缺少候选节点的端口参数。');
   for(const [group,q] of groups)if(group!==t.group){t.load.lo+=q.lo*1e6;t.load.hi+=q.hi*1e6}
   for(const k of ['openMV','mv'])for(const [i,s] of t[k].entries())if(!s.curves.length){
    const q=coefficients(base[k][i],full);
    push(s,q.lo,q.lo,1);if(q.lo!==q.hi)push(s,q.hi,q.hi,1);
   }
  }
  return {base,items,calculation};
 }
 const responses=(t,rule)=>rule.key==='total'?t.load:t.mv[rule.index];
 const hull=ranges=>({lo:ranges[0].lo,hi:ranges.at(-1).hi});
 // Initial projected sets are exact for one reading in this passive model.
 // Repeated constraints use conservative outer ranges. A shared supply is
 // enforced and the unobserved resistor tolerances remain nuisance terms.
 function fit(t,rules,full,restrict,base,pair){
  if(t===base){
   const source=restrict(pair?.open||base,rules,full);
   return source&&{source};
  }
  let source=full,ranges=all();
  for(let i=0;i<4;i++){
   for(const q of rules){
    ranges=intersect(ranges,allowed(responses(t,q),q,source));
    const measured=pair?.lookup(t,q);
    if(measured&&ranges.length)ranges=intersect(ranges,allowed(measured,q,source));
    if(!ranges.length)return null;
   }
   const span=hull(ranges),s={mv:[]};
   for(const q of rules){
    const y=voltage(range(responses(t,q),span),full);
    const measured=pair?.lookup(t,q);
    if(measured){
     const b=voltage(range(measured,span),full);
     y.lo=Math.max(y.lo,b.lo);y.hi=Math.min(y.hi,b.hi);
     if(y.lo>y.hi+eps)return null;
    }
    if(q.key==='total')s.load=y;else s.mv[q.index]=y;
   }
   const v=restrict(s,rules,full);
   if(!v)return null;
   const next={lo:Math.max(source.lo,v.lo),hi:Math.min(source.hi,v.hi)};
   if(next.lo>next.hi)return null;
   if(next.lo===source.lo&&next.hi===source.hi)break;
   source=next;
  }
  return {ranges,source};
 }
 function ohms(x,up=false){
  if(!x)return '0 Ω';
  const div=x<1000?1:x<1e6?1000:1e6,m=10**(4-Math.floor(Math.log10(x)));
  const bound=(up?Math.ceil(x*m):Math.floor(x*m))/m/div;
  return String(+bound.toPrecision(6))+(div===1?' Ω':div===1000?' kΩ':' MΩ');
 }
 function describe(box){
  if(box.hi===null)return box.lo===0?'阻值未收窄':'至少约 '+ohms(box.lo);
  return ohms(box.lo)+' ～ '+ohms(box.hi,true);
 }
 function threshold(t,p,base,limits,full){
  const open=base.mv[p.index];
  const intervals=allowed(t.mv[p.index],{lo:open.lo-2*limits.meterErrorMV,hi:open.hi+2*limits.meterErrorMV},full);
  return intervals[0]?.lo||0;
 }
 function detect(t,g,base,limits,full,skip){
  let best=null;
  for(const p of g.points){
   if(skip.includes(p.key))continue;
   const open=base.mv[p.index];
   const below=threshold(t,p,base,limits,full);
   if(!best||below>best.below)best={site:t.site,key:p.key,red:p.red,black:p.black,below,
    reference:{lo:open.lo-limits.meterErrorMV,hi:open.hi+limits.meterErrorMV}};
  }
  return best&&{...best,sourceOhm:{...t.z}};
 }
 function analyze(g,sites,limits,full,rules,skip,helpers){
  const {restrict,coefficients}=helpers,{base,items,calculation}=profiles(g,sites,limits,full,coefficients);
  base.id='open';
  const pair=Pair.prepare(items,base,rules,full,limits,coefficients);
  const states=[base,...items],valid=(q,rs)=>fit(q,rs,full,restrict,base,pair);
  const {keep,history,conflict}=P.filter(states,rules,valid);
  let calibrated;
  if(pair){
   const previous=states.filter(t=>fit(t,rules,full,restrict,base));
   calibrated={points:pair.points,without:previous.length,with:keep.length,unpairedOpen:previous.includes(base),pairedOpen:keep.includes(base)};
  }
  function project(t,obs){
   const fit=valid(t,obs);if(!fit)return null;
   const {source,ranges}=fit;
   if(t===base){
    const at=x=>voltage(coefficients(x,full),source);
    return {id:t.id,source,site:null,label:'无额外负载',load:at(t.load),openMV:t.openMV.map(at),mv:(pair?.open||t).mv.map(at)};
   }
   const span=hull(ranges),at=s=>voltage(range(s,span),source);
   const resistance=ranges.map(b=>({lo:b.lo,hi:Number.isFinite(b.hi)?b.hi:null}));
   // Incremental source current differs from current into the shunt. For a
   // reciprocal network it is the shunt current times the open transfer H.
   const tapUA=at(t.at);
   const sourceExtraUA={lo:tapUA.lo*t.h.lo,hi:tapUA.hi*t.h.hi};
   return {id:t.id,source,site:t.site,resistance,sourceExtraUA,tapUA,
    label:t.site+' 到 '+g.ref+' · '+resistance.map(describe).join(' 或 '),
    load:at(t.load),openMV:t.openMV.map(at),mv:t.mv.map(at)};
  }
  const remaining=keep.map(t=>project(t,rules));
  const split=!keep.length?(server?require('./isolation-split.js'):IsolationSplit).analyze(g,items,base,limits,rules,skip,project):null;
  const detection=items.map(t=>detect(t,g,base,limits,full,skip)).filter(Boolean);
  const pairPlan=items.map(t=>Pair.plan(t,g,base,limits,full,skip,threshold)).filter(Boolean);
  let verify=null;
  if(remaining.length===1&&remaining[0].site){
   const selected=items.find(t=>t.id===remaining[0].id),used=skip.concat(rules.map(t=>t.key));
   const untouched=items.filter(t=>t.group!==selected.group&&!rules.some(q=>t.group.points.some(p=>p.key===q.key)));
   const check=untouched.map(t=>detect(t,g,base,limits,full,used)).filter(q=>q?.below>0).sort((a,b)=>b.below-a.below)[0];
   if(check){
    const p=g.points.find(t=>t.key===check.key),band=remaining[0].mv[p.index];
    verify={...check,expected:{lo:band.lo-limits.meterErrorMV-eps,hi:band.hi+limits.meterErrorMV+eps}};
   }
  }
  const baseline={load:base.load,openMV:base.openMV,mv:base.mv};
  return {remaining,history,conflict,detection,pairPlan,...(calibrated?{calibrated}:{}),verify,split,baseline,count:states.length,solves:calculation.solves,maxResidual:calculation.maxResidual};
 }
 return {analyze,describe,allowed,ohms};
})();
if(typeof module!=='undefined'&&module.exports)module.exports=IsolationLoad;
