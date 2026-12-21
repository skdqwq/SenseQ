'use strict';
// Measured current alone cannot identify a wake interrupt. Keep the original
// integration, annotate runs of similar intervals and expose every leftover.
function createBurstCharge(){
 const limit=50000,defaultMS=2;
 function gap(value=defaultMS){
  if(!Number.isFinite(value)||value<0||value>60000)throw Error('合并间隔须为 0～60000 ms 的数字。');
  return value;
 }
 function collector(ms=defaultMS){
  const joinMS=gap(ms),raw=[];
  function add(b,area){
   if(raw.length<limit)raw.push({from:b.at,to:b.at+b.duration,high:b.duration,peak:b.max,samples:b.samples,edge:b.boundary,area});
  }
  function finish(r,onGroups){
   if(r.count>limit)return {joinMS,state:'dense',limit};
   if(!raw.length||r.base===null)return {joinMS,state:'empty'};
   const eps=32*Number.EPSILON*Math.max(1,r.duration,Math.abs(r.duration+r.maxGap));
   for(const a of raw)a.q=Math.max(0,a.area-a.high*r.base);
   const group=(p,b,ms)=>ms>0&&b.from-p.to<=ms/1000+eps;
   // The time below threshold in a joined gap carries no *additional*
   // high-segment charge. It remains in the signed full-record integral.
   const values=[...new Set([0,joinMS/2,joinMS,Math.min(60000,joinMS*2)])];
   const variations=values.map(ms=>{
    let count=1;
    for(let j=1;j<raw.length;j++)if(!group(raw[j-1],raw[j],ms))count++;
    return {ms,count};
   });
   const all=[];
   for(const b of raw){
    const p=all.at(-1);
    if(!p||!group(p,b,joinMS)){
     all.push({from:b.from,to:b.to,high:b.high,peak:b.peak,samples:b.samples,edge:b.edge,parts:1,q:b.q,run:0,rank:0});
    }else{
     p.to=b.to;p.high+=b.high;p.peak=Math.max(p.peak,b.peak);p.samples+=b.samples;
     p.edge||=b.edge;p.parts++;p.q+=b.q;
    }
   }
   const q=all.reduce((s,b)=>s+b.q,0);
   const blocked=r.maxGap>r.typical*5+1e-12;
   const trend=blocked?null:drift(all);
   const families=blocked?[]:trains(all,r.typical,r.duration,trend);
   const candidateRuns=all.reduce((m,b)=>Math.max(m,b.run),0);
   const kept=families.slice(0,3);
   const count=all.length,ranked=all.slice().sort((a,b)=>b.q-a.q||a.from-b.from);
   const top=ranked.slice(0,5),peak=top[0];
   const rest={count:count-kept.reduce((s,k)=>s+k.count,0),q:Math.max(0,q-kept.reduce((s,k)=>s+k.q,0))};
   const stable=joinMS===0?null:variations.filter(x=>x.ms>0).every(x=>x.count===count);
   const size=96,bins=new Array(size).fill(0);
   for(const b of all)bins[Math.min(size-1,Math.floor(b.from*size/r.duration))]+=b.q;
   if(onGroups)onGroups(all);
   return {state:'ok',joinMS,count,q,per:q/count,hz:count/r.duration,short:all.filter(b=>b.samples<3).length,
    variations,stable,blocked,candidateRuns,trend,top,bins,periods:kept,rest,families:families.length,largestShare:q>0?100*peak.q/q:0};
  }
  return {add,finish};
 }
 // A slow sweep also contains local runs. Screen for a strong global
 // linear trend in the inter-group intervals before promoting a cadence.
 function drift(all){
  const n=all.length-1;
  if(n<7)return null;
  const mean=(all[n].from-all[0].from)/n;
  let cross=0,ss=0;
  for(let j=0;j<n;j++){
    const d=all[j+1].from-all[j].from-mean;
    cross+=(j-(n-1)/2)*d;ss+=d*d;
  }
  if(!(mean>0&&ss>0))return null;
  const xx=(n*n-1)*n/12;
  const r=Math.min(1,Math.max(-1,cross/Math.sqrt(ss*xx)));
  const delta=(n-1)*cross/xx;
  return Math.abs(r)>=.95&&Math.abs(delta)>.10*mean?{mean,delta,r}:null;
 }
 // At least four adjacent complete groups. Freeze the median of three gaps
 // while extending a run. A joined group can participate in at most one run.
 function trains(all,step,duration,trend){
  const series=[],valid=b=>!b.edge&&b.samples>=3;
  const span=j=>all[j].from-all[j-1].from;
  for(let i=0;i+3<all.length;){
   const four=all.slice(i,i+4);
   if(!four.every(valid)){i++;continue}
   const d=[span(i+1),span(i+2),span(i+3)].sort((a,b)=>a-b);
   const center=d[1],tol=.05*center+32*Number.EPSILON*Math.max(1,duration);
   if(center<8*step||d[2]-center>tol||center-d[0]>tol){i++;continue}
   let j=i+4;
   while(j<all.length&&valid(all[j])&&Math.abs(span(j)-center)<=tol)j++;
   let q=0,min=d[0],max=d[2];
   for(let k=i;k<j;k++){
    all[k].run=series.length+1;q+=all[k].q;
    if(k>i){const a=span(k);min=Math.min(min,a);max=Math.max(max,a)}
   }
   series.push({i,j,q,center,min,max});i=j;
  }
  // Similar spacings share a row even when separated by a long idle period.
  series.sort((a,b)=>a.center-b.center||a.i-b.i);
  const buckets=[];
  for(const s of series){
   let x=buckets.at(-1);
   if(!x||s.center>1.05*x.anchor){
    x={anchor:s.center,parts:[],q:0};
    buckets.push(x);
   }
   x.parts.push(s);x.q+=s.q;
  }
  // A local sequence of four is easy to find by chance in a long log.
  // Keep short runs in the CSV but require more support before ranking.
  const strong=trend?[]:buckets.filter(family=>{
   const count=family.parts.reduce((s,x)=>s+x.j-x.i,0);
   return count===all.length||family.parts.some(x=>x.j-x.i>=8)||count>=Math.max(12,.1*all.length);
  });
  strong.sort((a,b)=>b.q-a.q||a.anchor-b.anchor);
  return strong.map((family,index)=>{
   let count=0,seconds=0,min=Infinity,max=0,shortest=Infinity,longest=0,example=null;
   for(const s of family.parts){
    const n=s.j-s.i;
    count+=n;seconds+=all[s.j-1].from-all[s.i].from;
    min=Math.min(min,s.min);max=Math.max(max,s.max);
    shortest=Math.min(shortest,n);longest=Math.max(longest,n);
    for(let k=s.i;k<s.j;k++)all[k].rank=index+1;
    if(!example||s.q>example.q)example={from:all[s.i].from,to:all[s.j-1].to,count:n,q:s.q};
   }
   const runs=family.parts.length;
   return {count,runs,period:seconds/(count-runs),min,max,q:family.q,ua:family.q/duration,shortest,longest,example};
  });
 }
 function compare(a,b){
  const x=a?.bursts,y=b?.bursts;
  if(x?.state!=='ok'||y?.state!=='ok'||x.joinMS!==y.joinMS||a.threshold!==b.threshold)return null;
  // Symmetric product decomposition of A1-A2. Splits the interaction
  // term equally. This is an accounting identity, never causal attribution.
  const frequency=(x.hz-y.hz)*(x.per+y.per)/2,charge=(x.per-y.per)*(x.hz+y.hz)/2;
  return {frequency,charge,baseline:a.base-b.base,net:a.mean-b.mean,
   sensitive:x.stable!==true||y.stable!==true,
   review:[a,b].some(r=>r.kind==='review'||r.edge||r.points<10||!r.regular)};
 }
 function csv(all,offset,synthetic){
  const header='source,group,start_s,end_s,above_threshold_s,segments,intervals,peak_uA,extra_uC,boundary,train,cadence_rank';
  const lines=all.map((b,i)=>[synthetic?'synthetic':'input',i+1,b.from+offset,b.to+offset,b.high,b.parts,b.samples,b.peak,b.q,b.edge?1:0,b.run,b.rank].join(','));
  return [header,...lines].join('\r\n')+'\r\n';
 }
 // Restored summaries do not contain the sample stream. Check their
 // internal identities and bounds, without treating them as new readings.
 function valid(r){
  const z=r.bursts;
  if(z===undefined)return true;
  const finite=Number.isFinite,pos=x=>finite(x)&&x>=0;
  const num=(x,n=limit)=>Number.isInteger(x)&&x>=0&&x<=n;
  const near=(x,y)=>finite(x)&&finite(y)&&Math.abs(x-y)<=1e-7*Math.max(1,Math.abs(x),Math.abs(y));
  const inside=x=>x&&pos(x.from)&&finite(x.to)&&x.to>x.from&&x.to<=r.duration+1e-7*Math.max(1,r.duration);
  if(!z||!pos(z.joinMS)||z.joinMS>60000)return false;
  if(z.state==='dense')return z.limit===limit&&r.count>limit;
  if(z.state==='empty')return r.count===0||r.base===null;
  if(z.state!=='ok'||!num(z.count,r.count)||z.count===0||r.count>limit||!pos(z.q)||!finite(r.base)||
   !near(z.q,(r.mean-r.base)*r.duration)||!near(z.per,z.q/z.count)||!near(z.hz,z.count/r.duration)||
   !num(z.short,z.count)||z.blocked!==(r.maxGap>r.typical*5+1e-12))return false;
  const list=(x,n)=>Array.isArray(x)&&x.length===n;
  if(!list(z.bins,96)||!z.bins.every(pos)||!near(z.bins.reduce((s,v)=>s+v,0),z.q))return false;
  const ms=[...new Set([0,z.joinMS/2,z.joinMS,Math.min(60000,z.joinMS*2)])];
  if(!list(z.variations,ms.length)||!z.variations.every((x,i)=>x&&x.ms===ms[i]&&num(x.count,i?z.variations[i-1].count:r.count)&&x.count>0&&
    (x.ms!==z.joinMS||x.count===z.count))||z.variations[0].count!==r.count||
    z.stable!==(z.joinMS===0?null:z.variations.slice(1).every(x=>x.count===z.count)))return false;
  if(!list(z.top,Math.min(5,z.count))||!z.top.every((x,i)=>inside(x)&&pos(x.q)&&x.q<=(i?z.top[i-1].q:z.q)+1e-6*Math.max(1,z.q)&&
    num(x.parts,r.count)&&x.parts>0&&num(x.samples,r.points)&&x.samples>=x.parts&&pos(x.high)&&x.high<=x.to-x.from+1e-6*Math.max(1,r.duration)&&
    typeof x.edge==='boolean'&&finite(x.peak)&&num(x.run)&&num(x.rank,z.families))||!near(z.largestShare,z.q?100*z.top[0].q/z.q:0))return false;
  if(z.trend!==null){
    const t=z.trend;
    if(z.blocked||z.families||z.count<8||!t||!pos(t.mean)||!finite(t.delta)||!finite(t.r)||Math.abs(t.r)<.95||
       Math.abs(t.r)>1||t.r*t.delta<=0||Math.abs(t.delta)<=.1*t.mean)return false;
  }
  if(!num(z.candidateRuns,z.blocked?0:z.count/4)||!num(z.families,z.candidateRuns)||!list(z.periods,Math.min(z.families,3))||
    !z.rest||!pos(z.rest.q)||!num(z.rest.count,z.count))return false;
  let count=z.rest.count,q=z.rest.q;
  for(const p of z.periods){
   if(!p||!num(p.runs)||!p.runs||!num(p.count,z.count)||!num(p.shortest,p.longest)||p.shortest<4||!num(p.longest,p.count)||
    p.runs*p.shortest>p.count||p.runs*p.longest<p.count||!pos(p.q)||!near(p.ua,p.q/r.duration)||
    !pos(p.period)||!pos(p.min)||!pos(p.max)||p.min>p.period+1e-9||p.max<p.period-1e-9||p.max>r.duration||
    !inside(p.example)||!num(p.example.count,p.longest)||p.example.count<p.shortest||!pos(p.example.q)||p.example.q>p.q+1e-7)return false;
   count+=p.count;q+=p.q;
  }
  return count===z.count&&near(q,z.q);
 }
 function lead(g){
  if(g?.state!=='ok')return null;
  const p=g.periods[0],solo=g.top[0];
  // Do not hide a dominant isolated transient behind the neatest pattern.
  return !p||solo.q>p.q?{kind:'single',from:solo.from,to:solo.to,q:solo.q,count:1}:
    {kind:'train',...p.example};
 }
 return {limit,defaultMS,gap,collector,compare,csv,valid,lead};
}
const BurstCharge=createBurstCharge();
if(typeof module!=='undefined')module.exports=BurstCharge;
