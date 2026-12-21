'use strict';
// Three steady current observations, A -> B -> A. The other current is an
// unknown nonnegative nuisance term, never a default zero or a fitted cause.
const AssemblyDelta=(()=>{
 const I=typeof require==='function'?require('./isolation.js'):Isolation;
 const Trace=typeof require==='function'?require('./assembly-trace.js'):AssemblyTrace;
 const {fields,number,list}=I.input;
 const eps=1e-7;
 const hull=(a,b)=>b?{lo:Math.min(a.lo,b.lo),hi:Math.max(a.hi,b.hi)}:a;
 const groupHull=(a,b)=>a.map((s,i)=>hull(s,b[i]));
 const relative=v=>v.sourceErrorMV/(v.sourceV*1000);
 function relation(a,b,g){
  const change=[...a.sites.filter(t=>!b.sites.includes(t)),...b.sites.filter(t=>!a.sites.includes(t))];
  if(change.length!==1)return null;
  const site=change[0],group=g.groups.findIndex(q=>q.nodes.includes(site.id));
  if(group<0)return null;
  return {a:a.index,b:b.index,site:site.net,group,increase:b.sites.includes(site)};
 }
 function read(v,conditions,g,limits,board){
  const used=new Set(),k=relative(limits);
  return list(v.comparisons===undefined?[]:v.comparisons,12,'往返对照').map((item,index)=>{
   if(v.origin==='plan')throw Error('推演模式不接收往返读数。');
   fields(item,['a','b','beforeUA','duringUA','afterUA','errorUA','driftUA','confirmed','capture'],'往返对照');
   const {a,b,beforeUA,duringUA,afterUA,errorUA,driftUA,confirmed}=item;
   if(![a,b].every(i=>Number.isInteger(i)&&i>=0&&i<conditions.length)||a===b)
    throw Error('往返对照需要两个不同的有效工况编号，从 0 开始。');
   const pair=relation(conditions[a],conditions[b],g);
   if(!pair)throw Error('A 和 B 只能相差一个已核实的低态网络。');
   const capture=item.capture===undefined?null:Trace.validate(item,v.origin,pair.site,{board,from:g.from,ref:g.ref});
   const key=[a,b].sort().join('/');
   if(used.has(key))throw Error('同一对工况只保留一组往返读数。请先移除旧记录。');
   used.add(key);
   for(const n of [beforeUA,duringUA,afterUA])number(n,0,1e8,'三次独立电流 µA');
   number(errorUA,0,1e8,'每次电流绝对误差 µA');number(driftUA,0,1e8,'其他负载最大变化 µA');
   if(v.origin==='entered'?confirmed!==true:confirmed!==undefined)
    throw Error('仅手录时须确认同一块板、相同量程、端电压和其他负载的变化上限。');
   // Even if the entire lower A reading were a passive current, the
   // allowed source span could not move it further than this.
   const restoreUA=Math.abs(afterUA-beforeUA),radius=2*errorUA+driftUA;
   const maxRestoreUA=radius+2*k*(Math.min(beforeUA,afterUA)+errorUA)/(1-k);
   if(restoreUA>maxRestoreUA+eps)throw Error('恢复 A 后相差 '+Istr(restoreUA)+' µA，超过误差、背景变化及端电压可解释的上限 '+Istr(maxRestoreUA)+' µA。未采用这组读数，请先检查供电、量程、稳态和恢复条件。');
   return {...pair,beforeUA,duringUA,afterUA,errorUA,driftUA,restoreUA,maxRestoreUA,radius,index,capture,
    value:duringUA-(beforeUA+afterUA)/2,key:'delta/'+index,kind:'delta',caption:'往返对照 '+(a+1)+' → '+(b+1)+' → '+(a+1)+' · '+pair.site};
  });
 }
 const Istr=n=>String(+n.toPrecision(7));
 // Each block is disconnected from other blocks once the two terminals
 // are held fixed. Only one block was switched. Its nominal current cannot
 // decrease on adding an ideal connection to the return. Unchanged parts
 // in all other blocks cancel at the same voltage, even with tolerance.
 function bounds(q,s,limits,other){
  const k=relative(limits),lo=1-k,hi=1+k;
  const load=i=>hull(s.loads[i],other?.loads[i]);
  const block=i=>hull(s.blocks[i][q.group],other?.blocks[i][q.group]);
  const scale=r=>({lo:r.lo/lo,hi:r.hi/hi});
  const x=scale(load(q.a)),y=scale(load(q.b)),a=scale(block(q.a)),b=scale(block(q.b));
  const d=s.contact===q.site?{lo:0,hi:0}:{
   lo:Math.max(b.lo-a.hi,y.lo-x.hi,q.increase?0:-Infinity),
   hi:Math.min(b.hi-a.lo,y.hi-x.lo,q.increase?Infinity:0)};
  // Unknown terminal voltage on every visit, including both A readings.
  const spread=k*(x.hi+y.hi);
  return {x,y,d,physical:{lo:Math.max(d.lo-spread,y.lo*lo-x.hi*hi),hi:Math.min(d.hi+spread,y.hi*hi-x.lo*lo)}};
 }
 // There must be ONE t >= 0 such that all background currents are in
 // [t,t+h]. Conditional on t, the admissible nominal passive currents X,Y
 // have affine lower and upper bounds. Intersect these and Y-X in d by
 // projecting their linear inequalities onto t. No prior on t is needed.
 function fit(q,s,limits,other){
  const {x,y,d,physical}=bounds(q,s,limits,other),k=relative(limits);
  const {errorUA:e,driftUA:h,beforeUA:m,duringUA:n,afterUA:p}=q;
  const lines=(box,min,max)=>({
   low:[[box.lo,0],[(max-e-h)/(1+k),-1/(1+k)]],
   high:[[box.hi,0],[(min+e)/(1-k),-1/(1-k)]]});
  const A=lines(x,Math.min(m,p),Math.max(m,p)),B=lines(y,n,n);
  let lo=0,hi=Math.min(m,n,p)+e;
  const slack=eps+Number.EPSILON*40*Math.max(1,m,n,p,x.hi,y.hi);
  function le(L,H,offset){
   for(const [u,a] of L)for(const [v,b] of H){
    const slope=a-b,rhs=v+offset-u+slack;
    if(slope===0){if(rhs<0)return false}
    else if(slope>0)hi=Math.min(hi,rhs/slope);
    else lo=Math.max(lo,rhs/slope);
    if(lo>hi)return false;
   }
   return true;
  }
  const ok=le(A.low,A.high,0)&&le(B.low,B.high,0)&&le(B.low,A.high,d.hi)&&le(A.low,B.high,-d.lo);
  const predicted={lo:physical.lo-q.radius,hi:physical.hi+q.radius};
  return {ok,physical,nominal:d,predicted,background:ok?{lo,hi:Math.min(hi+h,Math.max(m,n,p)+e)}:null};
 }
 // A new comparison may release an already asserted return with a known
 // two-pin switch. Never invent a newly asserted low or a supply connection.
 function options(conditions,g,returns,recorded){
  const pairs=[],existing=new Set(conditions.map(t=>JSON.stringify(t.low)));
  const used=(a,b)=>recorded.some(q=>(a===q.a&&b===q.b)||(b===q.a&&a===q.b));
  const add=(a,b,append=false)=>{
   const match=relation(a,b,g);if(!match||used(a.index,b.index))return;
   const sw=returns.filter(t=>t.net===match.site);
   if(append&&sw.length!==1)return;
   const device=sw.length===1?sw[0].id:'';
   const name=t=>t.low.length?t.low.join(' + ')+' 低态':'全部高阻';
   pairs.push({...match,device,labelA:name(a),labelB:name(b),addLow:append?a.low:null});
  };
  for(const [i,a] of conditions.entries())for(const b of conditions.slice(i+1))
   a.low.length<=b.low.length?add(a,b):add(b,a);
  if(conditions.length<6)for(const b of conditions){
   for(const site of b.sites){
    const sites=b.sites.filter(t=>t!==site),low=sites.map(t=>t.net);
    if(!existing.has(JSON.stringify(low)))add({low,sites,index:conditions.length},b,true);
   }
  }
  return pairs;
 }
 function suggest(pairs,rows,model,limits,predict){
  if(!pairs.length||rows.length<2||pairs.length*rows.length**2>450000)return null;
  const results=[];
  for(const q of pairs){
   const sites=q.addLow?.map(net=>model.g.taps.find(t=>t.net===net));
   const bands=rows.map(s=>{
    let candidate=s;
    if(sites){
     let r;
     if(s.kind==='unknown'){
      const evalAt=ohm=>predict({edits:[{id:s.ref,ohm,actual:true}]},{sites});
      const lo=evalAt(s.ohm.lo),hi=evalAt(s.ohm.hi);
      r={load:hull(lo.load,hi.load),blocks:groupHull(lo.blocks,hi.blocks)};
     }else r=predict(s,{sites});
     candidate={contact:s.contact,loads:[...s.loads,r.load],blocks:[...s.blocks,r.blocks]};
    }
    const {physical:range}=bounds(q,candidate,limits);
    return {id:s.id,label:s.label,range};
   });
   let gap=Infinity,separates=0,worst=0;
   for(const [i,{range:x}] of bands.entries()){
    let n=0;
    for(const [j,{range:y}] of bands.entries()){
     if(x.lo>=y.lo-eps&&x.lo<=y.hi+eps)n++;
     const margin=Math.max(x.lo-y.hi,y.lo-x.hi);
     if(i>j&&margin>2*eps){gap=Math.min(gap,margin);separates++}
    }
    worst=Math.max(worst,n);
   }
   if(separates&&worst<rows.length&&gap>1e-4)
    results.push({...q,worst,separates,radiusBelowUA:(gap-2*eps)/2,bands});
  }
  results.sort((a,b)=>a.worst-b.worst||b.separates-a.separates||Number(!!a.addLow)-Number(!!b.addLow)||b.radiusBelowUA-a.radiusBelowUA);
  return results[0]||null;
 }
 // A lower bound for the drift required to explain a previous candidate.
 // The shared-resistor envelope may be wider than the real feasible set.
 function threshold(q,s,limits){
  const accepts=driftUA=>fit({...q,driftUA},s,limits).ok;
  if(accepts(0))return 0;
  let lo=0,hi=1e8;
  if(!accepts(hi))return null;
  for(let i=0;i<48;i++){
   const mid=(lo+hi)/2;
   if(accepts(mid))hi=mid;else lo=mid;
  }
  return Math.floor(lo*1000)/1000;
 }
 return {read,bounds,fit,groupHull,options,suggest,threshold};
})();
if(typeof module!=='undefined'&&module.exports)module.exports=AssemblyDelta;
