'use strict';
// Digital markers and current must be sampled together. A marker describes
// an observed interval, not the cause of the current in that interval.
const SyncTrace=(()=>{
 const W=typeof require==='function'?require('./current.js'):CurrentLog;
 const finite=Number.isFinite,maxRows=50000;
 const channelNo=k=>/^D[0-7]$/.test(k)?Number(k[1]):-1;
 const state=(word,d)=>word>>(2*d)&3;
 const activeWord=(rule)=>rule.active==='high'?2:1;
 const key=(u,p)=>u.id+'.'+p.no;
 const available=mask=>Array.from({length:8},(_,i)=>i).filter(i=>mask>>i&1).map(i=>'D'+i);
 function validate(rules,mask){
  if(!Number.isInteger(mask)||mask<1||mask>255)throw Error('需要同一 CSV 中的 D0～D7 数字通道。');
  if(!Array.isArray(rules)||!rules.length||rules.length>8)throw Error('请选择 1～8 个同步通道。');
  const seen=new Set();
  for(const r of rules){
   const d=r&&typeof r.channel==='string'?channelNo(r.channel):-1;
   if(d<0||!(mask>>d&1))throw Error('指定的数字通道不存在。');
   if(seen.has(d))throw Error('同一数字通道不能重复使用。');
   if(!['high','low'].includes(r.active))throw Error('请明确数字通道的有效电平 high 或 low。');
   seen.add(d);
  }
 }
 function endpoints(c){
  const pins=new Map(),nets=new Map();
  for(const u of c.parts){
   if(u.dnp)continue;
   for(const p of u.pins){
    if(!p.net)continue;
    const k=key(u,p);
    pins.set(k,pins.has(k)?null:p.net);
    if(!nets.has(p.net))nets.set(p.net,[]);
    nets.get(p.net).push({u,p,k});
   }
  }
  return {pins,nets};
 }
 // Exact net membership only. Gate, source and drain are taken from the
 // pin names in the actual netlist, not guessed from an SOT-23 pin number.
 function bind(c,rules,mask){
  validate(rules,mask);
  const {pins,nets}=endpoints(c),used=new Set();
  return rules.map(({channel,pin,active})=>{
   const net=pins.get(pin);
   if(!net||typeof pin!=='string')throw Error(channel+' 必须对应本板已装配且唯一的位号.引脚号。');
   if(used.has(net))throw Error('多个通道对应同一电气网络，不能分开统计。请只保留一个。');
   used.add(net);
   const peers=nets.get(net),linked=[];
   for(const {u,p} of peers){
    if(!/^Q/i.test(u.id)||u.pins.length!==3||!['G','D'].includes(p.name))continue;
    const by=n=>u.pins.find(q=>q.name===n);
    const g=by('G'),d=by('D'),s=by('S');
    if(!g||!d||!s||!g.net||!d.net||!s.net||new Set([g.net,d.net,s.net]).size!==3)continue;
    const other=p.name==='G'?d:g;
    const taps=(nets.get(other.net)||[]).filter(x=>x.u.id!==u.id).map(x=>x.k).sort();
    linked.push({part:u.id,gate:key(u,g),drain:key(u,d),source:key(u,s),other:key(u,other),net:other.net,tap:taps[0]||null});
   }
   return {channel,pin,active,net,peers:peers.map(x=>x.k).sort().slice(0,12),linked:linked.sort((a,b)=>a.other.localeCompare(b.other)).slice(0,4)};
  });
 }
 function slice(log){
  if(!log?.series?.bits)throw Error('请先导入含数字通道的原始 CSV。');
  return W.windowed(log.series,log.window?.from??0,log.window?.to);
 }
 // Inclusive statistics for each channel separately. Never sum them
 // across channels, since individual gates may overlap for arbitrary times.
 function gates(data,rule,emit){
  const d=channelNo(rule.channel),on=activeWord(rule),off=3-on;
  const {bits,t,u}=data,n=data.length-1;
  const band=new Uint8Array(Math.min(n,600)),step=(t[n]-t[0])/band.length;
  let count=0,partial=0,seconds=0,signed=0,unknown=0,idle=0;
  for(let i=0;i<n;){
   const level=state(bits[i],d);
   let j=i+1;
   while(j<n&&state(bits[j],d)===level)j++;
   const begin=Math.max(0,Math.floor((t[i]-t[0])/step)),end=Math.min(band.length,Math.ceil((t[j]-t[0])/step));
   for(let k=begin;k<end;k++)band[k]|=level===on?2:level===off?1:4;
   if(level===on){
    let q=0,err=0;
    for(let k=i;k<j;k++){
     const step=u[k]*(t[k+1]-t[k])-err,next=q+step;
     err=next-q-step;q=next;
    }
    const edge=i===0||state(bits[i-1],d)!==off||state(bits[j],d)!==off;
    count++;if(edge)partial++;
    const dt=t[j]-t[i];seconds+=dt;signed+=q;
    if(emit)emit({channel:rule.channel,active:rule.active,index:count,start:i,end:j,from:t[i]-t[0],to:t[j]-t[0],seconds:dt,signed:q,mean:q/dt,edge});
   }else if(level===off)idle+=t[j]-t[i];else unknown+=t[j]-t[i];
   i=j;
  }
  return {channel:rule.channel,count,partial,seconds,signed,unknown,idle,
    band:Array.from(band,b=>b&4?'?':b===1?'0':b===2?'1':'~').join('')};
 }
 function blank(){return {seconds:0,signed:0,q:0}}
 function append(row,dt,u,extra){row.seconds+=dt;row.signed+=dt*u;row.q+=dt*extra}
 function combine(rows){
  const result=blank();
  for(const q of rows){result.seconds+=q.seconds;result.signed+=q.signed;result.q+=q.q}
  return result;
 }
 function classOf(mask){return !mask?'outside':mask&(mask-1)?'shared':'alone'}
 function totals(s){
  return {outside:combine(s.states.filter(q=>!q.mask)),alone:combine(s.states.filter(q=>classOf(q.mask)==='alone')),
   shared:combine(s.states.filter(q=>classOf(q.mask)==='shared')),edge:s.edge,unknown:s.unknown,gap:s.gap};
 }
 function compute(data,r,rules,edgeUS,emit){
  validate(rules,data.digitalMask);
  if(data.length!==r.points||!data.bits||data.bits.length!==data.length||!data.dense)throw Error('电流与同步通道的时间基准不一致。');
  const guard=edgeUS===undefined?r.typical:edgeUS/1e6;
  if(edgeUS!==undefined&&(!finite(edgeUS)||edgeUS<0||edgeUS>60000000))throw Error('边沿保护时间须为 0 到 60000000 µs。');
  const {t,u,bits}=data,n=data.length-1,start=t[0],span=t[n]-start;
  if(!same(span,r.duration))throw Error('同步窗口与电流记录不一致。');
  const mask=rules.reduce((m,a)=>m|(3<<(2*channelNo(a.channel))),0);
  const states=new Map(),edge=blank(),unknown=blank(),gap=blank();
  const channelStats=rules.map(rule=>gates(data,rule,emit));
  const extraKnown=finite(r.base),gapMax=5*r.typical+1e-12;
  let best=null,current=null,withoutGuard=0,doubleGuard=0;
  function finish(){
    if(current&&(!best||current.q>best.q+1e-10*Math.max(1,best.q)))best=current;
    current=null;
  }
  for(let i=0;i<n;){
    // Locate a joint state once, then clip each held current interval
    // against its interior. Overlapping guards are counted only once.
    const word=bits[i]&mask;
    let j=i+1;
    while(j<n&&(bits[j]&mask)===word)j++;
    let code=0,missing=false;
    for(const rule of rules){
      const d=channelNo(rule.channel),q=state(word,d);
      if(q===0||q===3)missing=true;
      if(q===activeWord(rule))code|=1<<d;
    }
    const a=t[i]+guard,b=t[j]-guard;
    let row=states.get(code);
    const a2=t[i]+2*guard,b2=t[j]-2*guard;
    for(let k=i;k<j;k++){
      const dt=t[k+1]-t[k],amp=u[k],extra=extraKnown&&amp>r.threshold?amp-r.base:0;
      if(dt>gapMax||missing){append(dt>gapMax?gap:unknown,dt,amp,extra);finish();continue}
      if(!code&&extra>0){
        withoutGuard+=extra*dt;
        doubleGuard+=extra*Math.max(0,Math.min(t[k+1],b2)-Math.max(t[k],a2));
      }
      const left=Math.max(t[k],a),right=Math.min(t[k+1],b),stable=Math.max(0,right-left);
      if(stable<dt)append(edge,dt-stable,amp,extra);
      if(stable>0){
        if(!row){row={mask:code,...blank()};states.set(code,row)}
        append(row,stable,amp,extra);
      }
      if(!code&&stable>0&&extra>0){
        if(current&&left!==current.last)finish();
        if(!current)current={from:left-start,to:right-start,last:right,q:0};
        current.to=right-start;current.last=right;current.q+=extra*stable;
      }else finish();
    }
    i=j;
  }
  finish();
  const outside=best?{from:best.from,to:best.to,q:best.q}:null;
  const stats={edgeUS:guard*1e6,auto:edgeUS===undefined,states:[...states.values()].sort((x,y)=>x.mask-y.mask),
    edge,unknown,gap,outside,withoutGuard,doubleGuard,channels:channelStats,extraKnown};
  validStats(stats,r,rules);
  return stats;
 }
 function same(x,y){return finite(x)&&finite(y)&&Math.abs(x-y)<=1e-7*Math.max(1,Math.abs(x),Math.abs(y))}
 function validStats(s,r,rules){
  const pos=x=>finite(x)&&x>=0;
  const fail=()=>{throw Error('同步引脚记录不完整或电量不守恒，请重新导入原始 CSV。')};
  if(!s||!pos(s.edgeUS)||typeof s.auto!=='boolean'||s.extraKnown!==finite(r.base)||!Array.isArray(s.states)||
   s.states.length>256||!Array.isArray(s.channels)||s.channels.length!==rules.length)fail();
  if(s.auto?!same(s.edgeUS,r.typical*1e6):s.edgeUS>60000000)fail();
  let mask=0;
  for(const [i,rule] of rules.entries()){
   mask|=1<<channelNo(rule.channel);
   const q=s.channels[i];
   if(!q||q.channel!==rule.channel||typeof q.band!=='string'||q.band.length!==Math.min(600,r.points-1)||
     !/^[01~?]+$/.test(q.band)||![q.count,q.partial].every(k=>Number.isInteger(k)&&k>=0&&k<=r.points)||
     q.partial>q.count||!finite(q.signed)||![q.seconds,q.unknown,q.idle].every(pos)||!same(q.seconds+q.unknown+q.idle,r.duration))fail();
  }
  let prior=-1;
  for(const row of s.states){
   if(!row||!Number.isInteger(row.mask)||row.mask<=prior||row.mask>255||(mask&row.mask)!==row.mask)fail();
   prior=row.mask;
  }
  const all=[s.edge,s.unknown,s.gap,...s.states];
  if(!all.every(v=>v&&pos(v.seconds)&&pos(v.q)&&finite(v.signed)))fail();
  const v=combine(all);
  if(!same(v.seconds,r.duration)||!same(v.signed,r.mean*r.duration)||!same(v.q,s.extraKnown?r.excess*r.duration:0))fail();
  const outside=totals(s).outside;
  if(!pos(s.withoutGuard)||!pos(s.doubleGuard)||s.withoutGuard>outside.q+s.edge.q+1e-6*Math.max(1,v.q)||
    s.withoutGuard<outside.q-1e-6*Math.max(1,v.q)||s.doubleGuard>outside.q+1e-6*Math.max(1,v.q))fail();
  const f=s.outside;
  if(f!==null&&(!f||!pos(f.from)||!finite(f.to)||f.to<=f.from||f.to>r.duration+1e-8||!pos(f.q)||f.q>totals(s).outside.q+1e-7))fail();
  if((totals(s).outside.q>0)!==!!f)fail();
 }
 function attach(log,c,rules,edgeUS){
  const data=slice(log),mapping=bind(c,rules,data.digitalMask);
  const stats=compute(data,log.report,mapping,edgeUS);
  log.sync={mapping,stats,ground:c.ground};
  return log.sync;
 }
 function check(log,c){
  const x=log?.sync;
  if(!x)return null;
  const mapping=bind(c,x.mapping,log.info?.digitalMask);
  if(JSON.stringify(mapping)!==JSON.stringify(x.mapping)||x.ground!==c.ground)throw Error('同步通道与当前原理图不一致，请重新指定测点。');
  validStats(x.stats,log.report,mapping);
  return x;
 }
 function rows(log,rules){
  const series=slice(log),out=[],start=log.window?.from||0;
  validate(rules,series.digitalMask);
  for(const m of rules)gates(series,m,q=>{
   if(out.length>=maxRows)throw Error('超过 50000 个有效电平窗口，请先缩短记录。');
   out.push([log.synthetic?'synthetic':'input',q.channel,q.active,q.index,q.start,q.end,start+q.from,start+q.to,q.seconds,q.signed,q.mean,q.edge?1:0].join(','));
  });
  const head='source,channel,active,window,start_index,end_exclusive,start_s,end_s,duration_s,signed_uC,mean_uA,boundary_or_unknown';
  return [head,...out].join('\r\n')+'\r\n';
 }
 const fixed=(v,d=3)=>Number(v.toFixed(d));
 function describe(log){
  const s=log.sync.stats,w=log.report,b=totals(s),off=s.outside,offset=log.window?.from||0;
  const t=b.outside.q/w.duration,points=[],nets=[];
  const cues=[];
  for(const m of log.sync.mapping){
    points.push(m.pin);nets.push(m.net);
    for(const x of m.linked){
      if(!points.includes(x.gate))points.push(x.gate);
      if(!points.includes(x.drain))points.push(x.drain);
      if(x.tap)points.push(x.tap);nets.push(x.net);
      const hint=x.gate+' 与 '+x.drain;
      if(!cues.includes(hint))cues.push(hint);
    }
  }
  const pins=log.sync.mapping.map(m=>m.channel+' 对应 '+m.pin+'（'+m.net+'，'+(m.active==='high'?'高':'低')+'有效）');
  const guard=(b.gap.seconds+b.unknown.seconds+b.edge.seconds)/w.duration;
  const fixedState=s.channels.some(x=>!(x.seconds&&x.idle));
  const reason=!s.extraKnown?'没有可用的低电流基线。':fixedState?'存在未观察到两个已知电平的通道。':
   !b.outside.seconds?'没有所有通道同时无效的稳定区间。':guard>.5?'超过一半时间受边沿、未知电平或采样空缺影响。':'';
  const sensitive=s.edgeUS>0&&s.withoutGuard>1e-9&&s.doubleGuard<s.withoutGuard*.8;
  const title=reason?'复核同步通道和信号极性':sensitive?'窗口外电量受边沿延迟影响，先核对时序':t>1e-8?'追查控制窗口外的 '+fixed(t,4)+' µA':'核对控制信号与负载响应';
  const time=off?fixed(offset+off.from,7)+' ～ '+fixed(offset+off.to,7)+' s':null;
  const why=pins.join('，')+'。'+reason+(s.extraKnown?'按整段折算，全部无效时的额外电流为 '+fixed(t,5)+' µA，多路同时有效为 '+fixed(b.shared.q/w.duration,5)+' µA。':'')+
   (time?'可回看原文件 '+time+'。':'');
  const test=(cues.length?'分开核对 '+cues.slice(0,2).join('、')+' 的实测时序。':'先核对同步线接点、有效电平、供电和参考端。')+
   (reason?'重新记录有完整开关过程的窗口。':off?'优先核对窗口外的其他操作和供电支路，保持同一测量边界复测。':'只改变一个工作条件，再核对控制窗口和电流是否一起变化。');
  const expected='同步只能确认时间关系。复核边沿延迟和未知状态，重叠电量不归给任一单独通道。';
  const sweep='全部无效时的额外贡献在不留边沿、当前保护、双倍保护下分别为 '+
    [s.withoutGuard,b.outside.q,s.doubleGuard].map(q=>fixed(q/w.duration,5)).join(' / ')+' µA。';
  return {title,why,test,expected,time,reason,sensitive,sweep,points:[...new Set(points)],nets:[...new Set(nets)],pins,t};
 }
 function lines(log){
  const w=log.report,s=log.sync.stats,x=describe(log),v=totals(s);
  const out=[x.title,x.why,x.test,x.expected,...(s.extraKnown?[x.sweep]:[]),'边沿保护 ±'+fixed(s.edgeUS,5)+' µs。相对低段均值计算越阈增量，各类互斥。'];
  for(const [k,n] of [['alone','仅一路有效'],['shared','多路同时有效'],['outside','全部无效'],['edge','边沿附近'],['unknown','未知电平'],['gap','采样空缺']]){
    out.push(n+'　'+fixed(v[k].seconds,7)+' s，带符号积分 '+fixed(v[k].signed,6)+' µC'+(s.extraKnown?'，额外贡献 '+fixed(v[k].q/w.duration,6)+' µA':'')+'。');
  }
  for(const q of s.channels)out.push(q.channel+' 独立观察到 '+q.count+' 个有效窗口，其中 '+q.partial+' 个触及边界或未知电平。整窗积分 '+fixed(q.signed,6)+' µC，不与其他通道相加。');
  return out;
 }
 return {available,bind,endpoints,compute,check,attach,totals,rows,maxRows,describe,lines};
})();
if(typeof module!=='undefined')module.exports=SyncTrace;
