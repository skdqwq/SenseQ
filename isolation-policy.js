'use strict';
// Finite design decisions over inclusive voltage intervals. Repeated reads
// of one point do not buy independence. Never require a prior distribution.
const IsolationPolicy=(()=>{
 const overlaps=(x,y)=>x.lo<=y.hi&&y.lo<=x.hi;
 // For intervals the largest compatible sets are cliques at left endpoints.
 // Keep closed boundaries: touching intervals do not prove separation.
 function children(ids,ranges){
  const starts=[...new Set(ids.map(i=>ranges[i].lo))].sort((a,b)=>a-b);
  const all=[],present=new Set();
  for(const x of starts){
   const a=ids.filter(i=>ranges[i].lo<=x&&ranges[i].hi>=x);
   if(a.length===ids.length)return [a];
   const k=a.join(',');if(!present.has(k)){present.add(k);all.push(a)}
  }
  return all.sort((a,b)=>b.length-a.length);
 }
 function inspect(states,points,skip,allowOptional=false){
  if(states.length<2)return {next:null,blockedPairs:0,blockedExample:null,method:'done',depth:states.length?0:null,ranked:[]};
  const ids=states.map((_,i)=>i),m=states.length,blocked=new Uint8Array(m*m);
  let pairs=m*(m-1)/2;
  const errors=new Float64Array(m*m),bestPoint=new Map();
  const tests=[];
  for(const point of points){
   if(skip.has(point.key))continue;
   const ranges=states.map(s=>s.display[point.index]),groups=children(ids,ranges),worst=groups[0].length;
   let separates=0,margin=Infinity;
   for(let i=0;i<m;i++)for(let j=0;j<i;j++){
    const a=states[i].mv[point.index],b=states[j].mv[point.index];
    const gap=Math.max(a.lo-b.hi,b.lo-a.hi,0);
    if(gap>errors[i*m+j]){errors[i*m+j]=gap;bestPoint.set(i*m+j,point.key)}
    if(overlaps(ranges[i],ranges[j]))continue;
    separates++;margin=Math.min(margin,Math.max(ranges[i].lo-ranges[j].hi,ranges[j].lo-ranges[i].hi));
    if(!blocked[i*m+j]){blocked[i*m+j]=1;pairs--}
   }
   const loading=Math.max(...states.map(s=>{
    const p=s.mv[point.index],q=s.openMV[point.index];return Math.max(Math.abs(q.lo-p.lo),Math.abs(q.hi-p.hi));
   }));
   const access=[point.red,point.black].reduce((s,k)=>s+(/^TP\d/i.test(k)?0:/^(?:J|P|H|CN|SW)\w*\d/i.test(k)?1:/^R\d/i.test(k)?2:3),0);
   tests.push({point,ranges,groups,worst,separates,margin:Number.isFinite(margin)?margin:0,loading,access,depth:null});
  }
  let example=null,accuracy=null;
  for(let i=0;i<m;i++)for(let j=0;j<i;j++){
   const k=i*m+j,pair=[states[j].id,states[i].id],limit=errors[k]/2;
   if(!blocked[k]&&!example)example=pair;
   if(!accuracy||limit<accuracy.belowMV)accuracy={belowMV:limit,point:bestPoint.get(k)||null,pair};
  }
  const order=(a,b)=>(a.depth??Infinity)-(b.depth??Infinity)||a.worst-b.worst||b.separates-a.separates||
   a.access-b.access||b.margin-a.margin||a.loading-b.loading||a.point.index-b.point.index;
  tests.sort(order);
  let method='step',depth=null;
  if(pairs)method='overlap';
  else if(tests[0]?.worst===1){
   method='exact';depth=1;for(const t of tests)if(t.worst===1)t.depth=1;
  }else if(m<=16){
   // A test with an unchanged possible child cannot improve a worst case.
   // Intersect the original interval cliques with each smaller candidate set.
   const memo=new Map();
   const size=x=>{let k=0;while(x){x&=x-1;k++}return k};
   let work=0;const limit={};
   const candidates=tests.filter(t=>t.separates).map(t=>({t,masks:t.groups.map(g=>g.reduce((a,i)=>a|(1<<i),0))}));
   function test(mask,q,cut){
    const kids=new Set();let lower=0;
    for(const z of q.masks){
     if(++work>1600000)throw limit;
     const next=mask&z;
     if(next===mask)return Infinity;
     if(next&&(next&(next-1)))kids.add(next);
    }
    for(const k of [...kids].sort((a,b)=>size(b)-size(a))){
     lower=Math.max(lower,best(k));
     if(1+lower>=cut)return Infinity;
    }
    return lower+1;
   }
   function best(mask){
    if(!(mask&(mask-1)))return 0;
    if(memo.has(mask))return memo.get(mask);
    let k=Infinity;
    for(const q of candidates){k=Math.min(k,test(mask,q,k));if(k===1)break}
    memo.set(mask,k);return k;
   }
   try{
    for(const q of candidates){
     const d=test((1<<m)-1,q,Infinity);if(Number.isFinite(d))q.t.depth=d;
    }
    tests.sort(order);depth=tests[0]?.depth??null;if(depth!=null)method='exact';
   }catch(e){if(e!==limit)throw e;for(const t of tests)t.depth=null;tests.sort(order)}
  }
  const ranked=tests.filter(t=>t.separates).map(t=>({key:t.point.key,worst:t.worst,separates:t.separates,depth:t.depth,margin:t.margin,access:t.access}));
  const chosen=tests[0];
  let next=null;
  if(chosen?.separates){
   const buckets=new Map();
   for(const [i,r] of chosen.ranges.entries()){
    const key=r.lo+','+r.hi;
    if(!buckets.has(key))buckets.set(key,{...r,states:[]});
    buckets.get(key).states.push(states[i].id);
   }
   next={...chosen.point,worst:chosen.worst,guaranteed:m-chosen.worst,
    pairs:chosen.separates,margin:chosen.margin,bands:[...buckets.values()].sort((a,b)=>a.lo-b.lo||a.hi-b.hi)};
  }
  const result={next,blockedPairs:pairs,blockedExample:example,method,depth,ranked,accuracy};
  if(!next&&allowOptional){
   // Every pair overlaps. A reading outside the common interval can still
   // remove candidates. Normalize the difference between interval shapes;
   // no probability distribution over unknown R or sensor errors is used.
   let best=1e-7,access=Infinity;
   for(const t of tests){
    let score=0;
    for(const [i,x] of t.ranges.entries())for(let j=0;j<i;j++){
     const y=t.ranges[j],span=Math.max(x.hi,y.hi)-Math.min(x.lo,y.lo);
     if(span>1e-7)score+=(Math.abs(x.lo-y.lo)+Math.abs(x.hi-y.hi))/span;
    }
    score/=m*(m-1)/2;
    if(score<best||score===best&&t.access>=access)continue;
    best=score;access=t.access;
    const common={lo:Math.max(...t.ranges.map(q=>q.lo)),hi:Math.min(...t.ranges.map(q=>q.hi))};
    result.optional={...t.point,common,score};
   }
  }
  return result;
 }
 function filter(states,rules,compatible=(s,rs)=>rs.every(t=>t.test(s))){
  let keep=states;const history=[];
  for(const [i,{key,value,caption}] of rules.entries()){
   const before=keep.length,active=rules.slice(0,i+1);keep=keep.filter(s=>compatible(s,active));
   history.push({key,value,caption,before,after:keep.length});
  }
  let conflict=[];
  if(!keep.length){
   // One irreducible conflict. Another independent conflict may coexist.
   let minimal=rules.slice();
   for(const q of rules){
    const trial=minimal.filter(x=>x!==q);
    if(!states.some(s=>compatible(s,trial)))minimal=trial;
   }
   conflict=minimal.map(({key,caption,value})=>({key,caption,value}));
  }
  return {keep,history,conflict};
 }
 return {inspect,filter,children,overlaps};
})();
if(typeof module!=='undefined'&&module.exports)module.exports=IsolationPolicy;
