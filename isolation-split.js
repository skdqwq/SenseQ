'use strict';
// A one-site model can fit the wrong net when two paths draw current.
// Try a separate, explicitly conditional explanation only after voltage
// readings independently refute the unloaded state on disjoint components.
const IsolationSplit=(()=>{
 const P=typeof require==='function'?require('./isolation-policy.js'):IsolationPolicy;
 const sum=boxes=>boxes.reduce((q,x)=>({lo:q.lo+x.lo,hi:q.hi+x.hi}),{lo:0,hi:0});
 const intersect=(a,b)=>({lo:Math.max(a.lo,b.lo),hi:Math.min(a.hi,b.hi)});
 const contains=(q,x)=>q.points.some(p=>p.key===x.key);
 function analyze(g,items,base,limits,rules,skip,project){
  const current=rules.find(q=>q.key==='total'),visits=[],rest=[];
  for(const group of g.groups){
   const obs=rules.filter(t=>contains(group,t));
   if(!obs.length)continue;
   if(project(base,obs)){rest.push(...obs);continue}
   const sites=items.filter(t=>t.group===group),alternatives=[];
   for(const item of sites){
    const local=project(item,obs);
    if(local)alternatives.push({item,local,obs});
   }
   visits.push({group,obs,sites,alternatives});
  }
  if(visits.length<2)return null;
  const groups=visits.map(t=>({points:t.obs.map(x=>x.caption),readings:t.obs.map(x=>x.key),sites:t.sites.map(x=>x.site),fits:t.alternatives.length}));
  const count=visits.reduce((n,v)=>n*v.alternatives.length,1);
  const note='只对电压已偏离无额外负载范围的独立电阻支路分别反推。每条假设一处额外电阻，其余支路无额外负载。总电流只计一次。未测支路和有源行为仍需排查。';
  function stop(reason){return {status:'unresolved',groups,count,note,reason,remaining:[],choice:null}}
  if(!count)return stop('至少一处偏离无法用已选的单个无源负载解释。');
  if(count>256)return stop('候选乘积超过 256 种，未输出截断后的结果。请补测或缩小范围。');
  const inactive=project(base,rest);
  if(!inactive)return stop('未纳入的读数已无法共用同一供电电压。');
  const remaining=[];
  // Limit exact re-projection work, independently from the ordinary solver.
  // A larger case can still be bounded by sums of incremental currents.
  const cost=visits.reduce((s,t)=>s+t.alternatives.reduce((z,q)=>z+q.item.load.curves.length*(q.obs.length+q.item.group.points.length+1),0),0);
  const tighten=!!current&&count*cost<=120000;
  function evaluate(selection){
   const original=selection.map(q=>q.local);
   const fitted=[];
   for(const [i,q] of selection.entries()){
    if(!tighten){fitted.push(q.local);continue}
    const bg=sum(original.filter((_,j)=>j!==i).map(t=>t.sourceExtraUA));
    // A one-load response already contains the entire no-load current.
    // Subtract only the other branches' additional draw.
    const local=project(q.item,[...q.obs,{...current,lo:current.lo-bg.hi-1e-7,hi:current.hi-bg.lo+1e-7}]);
    if(!local)return;
    fitted.push(local);
   }
   const source=fitted.reduce((s,q)=>intersect(s,q.source),inactive.source);
   if(source.lo>source.hi)return;
   const load=sum([inactive.load,...fitted.map(t=>t.sourceExtraUA)]);
   if(current&&(load.lo>current.hi+1e-7||load.hi<current.lo-1e-7))return;
   const mv=inactive.mv.slice(),openMV=inactive.openMV.slice();
   for(const [i,v] of visits.entries())for(const p of v.group.points){
    mv[p.index]=fitted[i].mv[p.index];openMV[p.index]=fitted[i].openMV[p.index];
   }
   const display=mv.map(q=>({lo:q.lo-limits.meterErrorMV-1e-7,hi:q.hi+limits.meterErrorMV+1e-7}));
   const loads=fitted.map(({id,site,resistance,sourceExtraUA,tapUA,label})=>({id,site,resistance,sourceExtraUA,tapUA,label}));
   remaining.push({id:loads.map(t=>t.id).join('+'),source,loads,label:loads.map(t=>t.label).join('，'),load,mv,openMV,display});
  }
  function enumerate(chosen){
   if(chosen.length===visits.length){evaluate(chosen);return}
   for(const option of visits[chosen.length].alternatives)enumerate([...chosen,option]);
  }
  enumerate([]);
  if(!remaining.length)return stop('各支路的条件无法同时满足总电流或供电区间。');
  const used=new Set([...skip,...rules.map(q=>q.key)]);
  const points=visits.flatMap(t=>t.group.points);
  const choice=P.inspect(remaining,points,used,true);
  return {status:remaining.length===1?'compatible':choice.next?'probe':'ambiguous',groups,count,note,tighten,remaining,choice};
 }
 function describe(z){
  const p=z.choice?.next;
  return z.groups.length+' 条独立电阻支路的读数分别偏离初始范围。'+(z.reason||
   ('分支假设下 '+z.count+' 种组合，余 '+z.remaining.length+' 种。'+(p?'再看 '+p.label+'，红 '+p.red+'，黑 '+p.black+'。':
    z.remaining.length===1?'仅相容于 '+z.remaining[0].label+'。':'剩余组合仍有重叠。')));
 }
 return {analyze,describe};
})();
if(typeof module!=='undefined'&&module.exports)module.exports=IsolationSplit;
