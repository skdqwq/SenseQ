'use strict';
// Lower bound on DC input needed just to heat the listed resistors.
// The continuous solve proposes flows. Only a separately balanced integer
// witness is allowed to rule out a budget or a reading. See LOSS_FLOOR.md.
const LossSolver=(()=>{
 const N=typeof require==='function'?require('./network.js'):Network;
 const VS=1000000000000n,RS=1000000n,QS=1000000000n,AS=1000000000n,MEG=1000000n;
 const FACTOR=QS*RS*MEG,DEN=QS*FACTOR*VS;
 const finite=Number.isFinite;
 const ceil=(a,b)=>a<=0n?a/b:(a+b-1n)/b,floor=(a,b)=>-ceil(-a,b);
 // Treat a finite input as its decimal JSON value, with directed rounding.
 function ratio(x){
  if(!finite(x))throw Error('电阻或测量条件不是有限数值');
  const [text,exponent='0']=String(x).split('e'),[head,tail='']=text.split('.');
  const shift=+exponent-tail.length,digits=BigInt(head+tail);
  return shift<0?[digits,10n**BigInt(-shift)]:[digits*10n**BigInt(shift),1n];
 }
 function scaled(x,unit,up){
  const [a,b]=ratio(x);return (up?ceil:floor)(a*unit,b);
 }
 function limits(v,errMV){
  const lo=scaled(v,VS,false)-scaled(errMV,VS/1000n,true);
  const hi=scaled(v,VS,true)+scaled(errMV,VS/1000n,true);
  return {lo,hi};
 }
 function resistance(ohms,pct){
  const [a,b]=ratio(ohms),[t,u]=ratio(pct);
  if(a<=0n||t<0n||t>=100n*u)throw Error('电阻必须大于零，公差应小于 100%');
  return ceil(a*RS*(100n*u+t),100n*b*u);
 }
 function edge(t){
  const r=resistance(t.ohms,t.pct);
  const ohms=Number(r)/Number(RS),k=1e6/ohms;
  if(!(finite(k)&&k>0))throw Error('电阻超出可用范围');
  return {...t,r,upper:ohms,k};
 }
 const V=v=>Number(v)/Number(VS),A=n=>Number(n)/Number(AS);
 function adjacency(edges){
  const adj=new Map();
  const E=(a,o)=>{if(!adj.has(a))adj.set(a,[]);adj.get(a).push(o)};
  edges.forEach((e,i)=>{E(e.a,{to:e.b,i,sign:1});E(e.b,{to:e.a,i,sign:-1})});
  return adj;
 }
 // The forest also fixes all residual divergences after flow quantization.
 function system(edges,anchors){
  const adj=adjacency(edges),order=anchors.map(x=>x.net),base=order.length;
  const reached=new Set(order),tree=new Map();
  for(let i=0;i<order.length;i++)for(const step of adj.get(order[i])||[]){
   if(reached.has(step.to))continue;
   reached.add(step.to);order.push(step.to);
   tree.set(step.to,{i:step.i,parent:order[i],sign:step.sign});
  }
  const list=edges.filter(t=>reached.has(t.a));
  if(order.length>1500||list.length>2500)throw Error('接入观测点的电阻网络超过 1500 节点或 2500 只电阻，未判断达标性。');
  const at=new Map(order.map((n,i)=>[n,i-base])),n=order.length-base;
  const rows=Array.from({length:n},()=>new Map());
  const rhs=Array.from({length:base-1},()=>new Float64Array(n));
  function stamp(a,b,g){
   if(a<0)return;
   const row=rows[a];
   row.set(a,(row.get(a)||0)+g);
   if(b>=0)row.set(b,(row.get(b)||0)-g);
   else if(b!==-1)rhs[b+base][a]+=g;
  }
  for(const e of list){
   const a=at.get(e.a),b=at.get(e.b);
   stamp(a,b,e.k);stamp(b,a,e.k);
  }
  // Reduce the free nodes to the small set of observed terminals. Source
  // first, the reference last. The reference always has zero potential.
  const basis=rhs.map(r=>N.solveSparse(rows,r)),m=base-1;
  const val=(i,j)=>i>=0?basis[j][i]:+(i+base===j);
  const K=Array.from({length:m},()=>new Float64Array(m)),vectors=new Map();
  for(const e of list){
   const a=at.get(e.a),b=at.get(e.b),w=Float64Array.from(basis,(_,j)=>val(a,j)-val(b,j));
   vectors.set(e,w);
   for(let i=0;i<m;i++)for(let j=0;j<m;j++)K[i][j]+=e.k*w[i]*w[j];
  }
  return {edges,order,tree,anchors,base,K,vectors,adj};
 }
 const dot=(a,b)=>a.reduce((s,t,i)=>s+t*b[i],0);

 // Free terminals linked by a very small resistance can move almost in
 // lockstep. Eliminate them together on the current face of the box.
 // Their unconstrained positions are affine in U. Stop at the first new
 // bound; subsequent coordinate updates can still release an old bound.
 function faceStep(K,vectors,x,lo,hi){
  const free=[];
  for(let i=1;i<x.length;i++)if(x[i]>lo[i]&&x[i]<hi[i]&&K[i][i]>0)free.push(i);
  if(!free.length)return 0;
  const u=x.map((_,i)=>+(i===0)),v=x.map((y,i)=>i&&!free.includes(i)?y:0);
  const mat=free.map(i=>new Map(free.map((j,k)=>[k,K[i][j]])));
  let slope,intercept;
  try{
   slope=N.solveSparse(mat,free.map(i=>-K[i][0]));
   intercept=N.solveSparse(mat,free.map(i=>-dot(K[i],v)));
  }catch(_){return 0}
  free.forEach((i,j)=>{u[i]=slope[j];v[i]=intercept[j]});
  let a=0,b=0;
  for(const [e,d] of vectors){a+=e.k*dot(d,u)**2;b+=e.k*dot(d,v)**2}
  const src=a>0?Math.min(hi[0],Math.max(lo[0],Math.sqrt(b/a))):hi[0];
  const y=u.map((c,i)=>c*src+v[i]);
  if(y.some(n=>!finite(n)))return 0;
  let step=1,change=0;
  for(const i of free){
   if(y[i]<lo[i])step=Math.min(step,(lo[i]-x[i])/(y[i]-x[i]));
   if(y[i]>hi[i])step=Math.min(step,(hi[i]-x[i])/(y[i]-x[i]));
  }
  for(const i of [0,...free]){
   const z=Math.max(lo[i],Math.min(hi[i],x[i]+step*(y[i]-x[i])));
   change=Math.max(change,Math.abs(z-x[i]));x[i]=z;
  }
  return change;
 }
 // Minimise sum(k_e * drop_e^2) / inputV over voltage intervals. Exact
 // coordinate minima are clipped to the box. A loose optimum is safe since
 // only the dual value below is used to decide. Disconnected islands with
 // a single observation dissipate zero at the free minimum.
 function propose({anchors,K,vectors}){
  const m=K.length,lo=anchors.map(t=>V(t.lo)),hi=anchors.map(t=>V(t.hi));
  const clamp=(x,i)=>Math.min(hi[i],Math.max(lo[i],x));
  const x=lo.slice(0,m).map((v,i)=>(v+hi[i])/2);
  let iterations=0;
  for(;iterations<256;iterations++){
   let change=0;
   for(let i=1;i<m;i++){
    if(lo[i]===hi[i]||K[i][i]<=0)continue;
    let b=0;for(let j=0;j<m;j++)if(j!==i)b+=K[i][j]*x[j];
    const y=clamp(-b/K[i][i],i);
    change=Math.max(change,Math.abs(x[i]-y));x[i]=y;
   }
   if(hi[0]>lo[0]){
    let c=0;
    for(const [e,d] of vectors){
     let h=0;for(let j=1;j<m;j++)h+=d[j]*x[j];
     c+=e.k*h*h;
    }
    const u=K[0][0]>0?clamp(Math.sqrt(c/K[0][0]),0):hi[0];
    change=Math.max(change,Math.abs(u-x[0]));x[0]=u;
   }
   if(m>1&&(iterations<3||iterations%8===7))change=Math.max(change,faceStep(K,vectors,x,lo,hi));
   if(change<=1e-12)break;
  }
  if(x.some(y=>!finite(y))||!(x[0]>0))throw Error('无法求得正的供电电压条件');
  let upper=0;
  const q=new Map();
  for(const [e,d] of vectors){
   const drop=dot(d,x),guess=e.k*drop/x[0];
   if(!finite(guess)||!finite(drop))throw Error('电阻网络的电位解超出范围');
   upper+=e.k*drop*drop/x[0];
   q.set(e,BigInt(Math.round(guess*Number(QS))));
  }
  if(!finite(upper))throw Error('电阻网络损耗超出范围');
  return {q,upper,iterations:Math.min(256,iterations+1)};
 }
 function certify(sys,q,focus=-1){
  const {edges,order,base,tree,anchors}=sys;
  const net=new Map(order.map(n=>[n,0n]));
  const add=(n,v)=>net.set(n,net.get(n)+v);
  for(const [e,v] of q){add(e.a,v);add(e.b,-v)}
  for(let i=order.length-1;i>=base;i--){
   const n=order[i],{i:k,parent,sign}=tree.get(n),diff=net.get(n),e=edges[k];
   // A partition can omit a tree edge carrying zero flow. Never add
   // an omitted edge to an otherwise balanced group.
   if(diff===0n)continue;
   if(!q.has(e))throw Error('分组后内部节点流量未闭合');
   q.set(e,q.get(e)+BigInt(sign)*diff);add(parent,diff);add(n,-diff);
  }
  // Recompute rather than trusting the tree or the numerical solver.
  const check=new Map(),plus=(n,v)=>check.set(n,(check.get(n)||0n)+v);
  let cost=0n;
  for(const [e,v] of q){plus(e.a,v);plus(e.b,-v);cost+=v*v*e.r}
  for(const [n,v] of check)if(v!==net.get(n)||tree.has(n)&&v!==0n)throw Error('电阻网络校验未闭合');
  let value=0n,slope=0n;
  const active=[];
  for(const [i,t] of anchors.entries()){
   const d=net.get(t.net),weight=2n*d*FACTOR-(i===0?cost:0n);
   if(i===focus)slope=weight;
   value+=weight*(weight>0n?t.lo:t.hi);
   if(i&&i<base-1&&d!==0n)active.push(t.net);
  }
  const lower=value>0n?value*AS/DEN:0n;
  return {lower,active,value,slope};
 }
 function solve(edges,anchors){
  if(anchors.length<2||anchors.length>14||anchors[0].lo<=0n||new Set(anchors.map(t=>t.net)).size!==anchors.length||
    anchors.some(t=>!t.net||t.hi<t.lo)||anchors.at(-1).lo!==0n||anchors.at(-1).hi!==0n)throw Error('请核对电源、参考与测点区间');
  const sys=system(edges,anchors),{q,upper,iterations}=propose(sys),{lower,active}=certify(sys,q);
  const ua=A(lower),gap=upper-ua;
  if(gap< -Math.max(1e-7,Math.abs(upper)*1e-7))throw Error('电阻网络功耗复核未通过');
  return {lower,ua,upper,iterations,gap:Math.max(0,gap),active,q,sys};
 }

 function sqrtUp(a){
  if(a<2n)return a;
  let x=1n<<BigInt(Math.ceil(a.toString(2).length/2));
  for(;;){const y=(x+a/x)/2n;if(y>=x)return x*x===a?x:x+1n;x=y}
 }
 function push(queue,row){
  let i=queue.length;queue.push(row);
  while(i){const j=(i-1)>>1;if(queue[j].d<=row.d)break;queue[i]=queue[j];i=j}
  queue[i]=row;
 }
 function pop(queue){
  const first=queue[0],last=queue.pop();
  if(queue.length){
   let i=0;
   while(2*i+1<queue.length){
    let j=2*i+1;if(j+1<queue.length&&queue[j+1].d<queue[j].d)j++;
    if(last.d<=queue[j].d)break;
    queue[i]=queue[j];i=j;
   }
   queue[i]=last;
  }
  return first;
 }
 // The residual of the square-completion bound is nonnegative. Cauchy
 // on any path from a known terminal bounds an unknown node's voltage.
 // Intersect those necessary windows. Never treat a point inside as a pass.
 function windows({sys,q,lower},target){
  const slack=scaled(target,AS,true)-lower,out=new Map();
  if(slack<0n)return out;
  const {edges,adj,anchors}=sys,src=anchors[0],known=new Set(anchors.map(t=>t.net));
  for(const t of anchors){
   const dist=new Map([[t.net,0n]]),queue=[{net:t.net,d:0n,k:t===src?FACTOR:0n}];
   while(queue.length){
    const {net,d,k}=pop(queue);
    if(dist.get(net)!==d)continue;
    if(!known.has(net)){
     const rad=sqrtUp(ceil(src.hi*slack*d*VS,AS*RS*MEG));
     const lo=(t===src?0n:t.lo)+floor(k*(k<0n?src.hi:src.lo),FACTOR)-rad;
     const hi=(t===src?0n:t.hi)+ceil(k*(k<0n?src.lo:src.hi),FACTOR)+rad;
     const now=out.get(net);
     if(!now)out.set(net,{lo,hi});
     else {if(lo>now.lo)now.lo=lo;if(hi<now.hi)now.hi=hi}
    }
    for(const {to,i,sign} of adj.get(net)||[]){
     const e=edges[i],length=d+e.r;
     if(dist.has(to)&&dist.get(to)<=length)continue;
     dist.set(to,length);
     push(queue,{net:to,d:length,k:k-BigInt(sign)*q.get(e)*e.r});
    }
   }
  }
  return new Map([...out].map(([n,t])=>[n,{lo:V(t.lo),hi:V(t.hi)}]));
 }

 // An extra terminal creates a supporting half-space in its voltage.
 // Reuse the same elimination for all trial voltages. Every cut is itself
 // feasible irrespective of the quality of the continuous minimizer.
 function refine(z,target,net,prior){
  const {anchors,edges}=z.sys;
  if(anchors.some(t=>t.net===net)||!z.sys.tree.has(net))return prior;
  const x={net,lo:0n,hi:0n},index=anchors.length-1;
  const sys=system(edges,[...anchors.slice(0,-1),x,anchors.at(-1)]);
  let lo=scaled(prior.lo,VS,false)-1n,hi=scaled(prior.hi,VS,true)+1n;
  const rhs=scaled(target,AS,true)*DEN;
  function cut(v){
   x.lo=x.hi=v;
   const {q}=propose(sys),{value,slope}=certify(sys,q,index);
   if(slope===0n||value*AS<=rhs)return false;
   const residual=rhs-(value-slope*v)*AS;
   if(slope>0n){
    const u=ceil(residual,slope*AS);
    if(u>=hi)return false;hi=u;
   }else{
    const l=floor(-residual,-slope*AS);
    if(l<=lo)return false;lo=l;
   }
   return true;
  }
  for(let step=0;step<15&&lo<hi;step++){
   const a=cut(lo),b=lo<hi&&cut(hi);
   if(!a&&!b)break;
  }
  if(lo>hi)return prior;
  return {lo:V(lo),hi:V(hi),refined:true};
 }

 // Separate networks that share only supply and return. Never split at a
 // common resistor or internal tap. Each group has its own feasible dual
 // flow, so its bound remains valid even after relaxing the other groups.
 function partition(z,target){
  const {sys,q}=z,{anchors}=sys,ds=N.union(),groups=new Map();
  const ends=new Set([anchors[0].net,anchors.at(-1).net]);
  for(const [e] of q)if(!ends.has(e.a)&&!ends.has(e.b))ds.link(e.a,e.b);
  for(const [e,v] of q){
   if(!v)continue;
   const id=!ends.has(e.a)?ds.find(e.a):!ends.has(e.b)?ds.find(e.b):e;
   if(!groups.has(id))groups.set(id,new Map());
   groups.get(id).set(e,v);
  }
  const list=[];
  for(const flows of groups.values()){
   const nodes=new Set(anchors.map(t=>t.net));
   for(const [e] of flows){nodes.add(e.a);nodes.add(e.b)}
   const {lower}=certify({...sys,order:[...nodes]},flows);
   if(lower>0n)list.push({ids:[...flows.keys()].map(e=>e.id).sort(),lower});
  }
  list.sort((a,b)=>b.lower>a.lower?1:b.lower<a.lower?-1:0);
  const total=list.reduce((s,a)=>s+a.lower,0n);
  let minGroups=0,left=total;
  const limit=finite(target)?scaled(target,AS,true):null;
  while(limit!==null&&left>limit)left-=list[minGroups++].lower;
  return {count:list.length,minimum:minGroups,separateUA:A(total),
   groups:list.map(t=>({ids:t.ids,ua:A(t.lower),alone:limit!=null&&t.lower>limit}))};
 }
 // If all participating Rmax grow by at most k, the scaled witness
 // q/k still certifies at least the previous lower bound divided by k.
 function scaleBound(z,target){
  const budget=scaled(target,AS,true),twice=z.lower/2n;
  return {minFactor:budget>0n?Number(z.lower*1000000n/budget)/1e6:null,
   twiceUA:A(twice),twiceOver:twice>budget};
 }
 // Charge spent over a whole interval, based only on a fixed-terminal
 // certificate. Use the original capacity and percentage, never the
 // rounded current budget or a single instantaneous pin observation.
 function horizon(z,spec){
  if(z.lower<=0n||!spec||!(spec.capacityMAh>0&&spec.usablePct>0)||!Number.isInteger(spec.days)||spec.days<=0)return null;
  const [a,b]=ratio(spec.capacityMAh),[p,q]=ratio(spec.usablePct);
  const hours=24n*BigInt(spec.days),alloc=a*p,den=b*q*100n;
  const need=z.lower*hours,scale=AS*1000n;
  // Round outward at 0.01 day, 0.001 mAh. Omit extreme numbers that
  // would not round-trip as ordinary JSON numeric fields.
  const show=(n,m)=>n<=9007199254740991n?Number(n)/m:null;
  const daysMax=show(ceil(alloc*scale*100n,den*24n*z.lower),100);
  const minMAh=show(need*1000n/scale,1000);
  const allocatedMAh=show(ceil(alloc*1000n,den),1000);
  if(minMAh==null||minMAh===0||allocatedMAh==null)return null;
  const gap=need*den-alloc*scale;
  return {days:spec.days,capacityMAh:spec.capacityMAh,usablePct:spec.usablePct,allocatedMAh,
   minMAh,daysMax,over:gap>0n,shortMAh:gap>0n?show(gap*1000n/(scale*den),1000):0};
 }
 const single=(a,b,u=1,err=0)=>[{net:a,...limits(u,err)},{net:b,lo:0n,hi:0n}];
 const upperV=(unit,target)=>unit.lower>0n?V(ceil(scaled(target,AS,true)*VS,unit.lower)):null;
 const exceeds=(sol,cap,error=0)=>sol.lower>scaled(cap,AS,true)+scaled(error,AS,true);
 return {solve,windows,refine,partition,scaleBound,edge,limits,single,upperV,exceeds,horizon,V};
})();
if(typeof module!=='undefined'&&module.exports)module.exports=LossSolver;
