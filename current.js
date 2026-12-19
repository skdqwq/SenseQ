'use strict';
// Two-column meter logs. Right-continuous sample-and-hold convention:
// the measurement at t[i] represents [t[i],t[i+1]). Never assume the last interval.
const CurrentLog=(()=>{
 const finite=Number.isFinite;
 const key=t=>t.trim().toLowerCase().replace(/[\ufeff\s"'\(\)\[\]_-]/g,'').replace(/[µμ]/g,'u');
 function parse(text){
  if(typeof text!=='string'||text.length>16*1024*1024)throw Error('电流记录应为 16 MiB 以内的 CSV 文本');
  const rows=text.trim().split(/\r?\n/).filter(q=>q.trim()&&!/^\s*#/.test(q));
  if(rows.length<3||rows.length>250002)throw Error('需要表头及 2 至 250001 个采样点');
  const sep=[',','\t',';'].find(t=>rows[0].includes(t));if(!sep)throw Error('首行示例为 time_ms,current_uA');
  const head=rows[0].split(sep).map(key);
  const time={times:1,timems:1e-3,timeus:1e-6,ts:1,tms:1e-3,tus:1e-6,'时间s':1,'时间ms':1e-3,'时间us':1e-6};
  const amp={currenta:1e6,currentma:1e3,currentua:1,currentna:1e-3,ia:1e6,ima:1e3,iua:1,ina:1e-3,'电流a':1e6,'电流ma':1e3,'电流ua':1,'电流na':1e-3};
  const find=map=>{const indexes=head.map((q,i)=>Object.hasOwn(map,q)?i:-1).filter(i=>i>=0);return indexes.length===1?indexes[0]:-1};
  const ti=find(time),ai=find(amp);
  if(ti<0||ai<0)throw Error('表头需有一列时间和一列电流，单位不可省略。例如 time_ms,current_uA 或 Time (s),Current (mA)。');
  const series=[];
  for(let i=1;i<rows.length;i++){
    const a=rows[i].split(sep).map(x=>x.trim().replace(/^"([^"]*)"$/,'$1'));
    const ok=q=>/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[-+]?\d+)?$/i.test(q);
    if(a.length!==head.length||!ok(a[ti])||!ok(a[ai]))throw Error('数据第 '+i+' 行格式不符，需使用小数点且不含千分位');
    const t=+a[ti]*time[head[ti]],u=+a[ai]*amp[head[ai]];
    if(!finite(t)||!finite(u)||Math.abs(u)>1e12||Math.abs(t)>1e13)throw Error('数据超出范围');
    if(series.length&&series.at(-1).t>=t)throw Error('时间列必须严格递增，请检查时间戳回绕或重复采样');
    series.push({t,u});
  }
  return series;
 }
 function analyze(data,threshold=null){
   if(!Array.isArray(data)||data.length<2)throw Error('采样不足');
   const n=data.length-1,start=data[0].t,duration=data[n].t-start;
   if(!finite(duration)||duration<=0)throw Error('时间范围无效');
   const bins=Math.min(n,600),bucket=Array.from({length:bins},()=>({min:Infinity,max:-Infinity})),dt=[],sorted=[];
   let area=0,peak=-Infinity,floor=Infinity,maxGap=0;
   for(let i=0;i<n;i++){
    const {t,u}=data[i],secs=data[i+1].t-t;
    if(!(secs>0)||!finite(secs)||!finite(u))throw Error('采样值异常');
    area+=secs*u;maxGap=Math.max(maxGap,secs);peak=Math.max(peak,u);floor=Math.min(floor,u);
    sorted.push({u,secs});dt.push(secs);
    const from=Math.max(0,Math.min(bins-1,Math.floor((t-start)*bins/duration)));
    const to=Math.min(bins-1,Math.max(from,Math.ceil((data[i+1].t-start)*bins/duration)-1));
    for(let k=from;k<=to;k++){bucket[k].min=Math.min(bucket[k].min,u);bucket[k].max=Math.max(bucket[k].max,u)}
   }
   sorted.sort((a,b)=>a.u-b.u);dt.sort((a,b)=>a-b);
   const quantile=p=>{let total=0;for(const a of sorted){total+=a.secs;if(total+1e-12*duration>=duration*p)return a.u}return sorted.at(-1).u};
   const typical=dt[Math.floor(n/2)],median=quantile(.5),p10=quantile(.1),p90=quantile(.9);
   const cutoff=threshold??(median+Math.max(1,4*(median-p10),.1*(peak-median)));
   if(!finite(cutoff))throw Error('无效的电流阈值');
   let high=0,active=0,previous=null,bouts=[],ticks=0;
   for(let i=0;i<n;i++){
    const {u,t}=data[i],secs=data[i+1].t-t;
    if(u>cutoff){
      high+=secs;active+=u*secs;
      if(!previous){previous={at:t-start,duration:0,max:u,samples:0,boundary:i===0};bouts.push(previous)}
      previous.duration+=secs;previous.max=Math.max(previous.max,u);previous.samples++;ticks++;
      if(i===n-1)previous.boundary=true;
    }else previous=null;
   }
   const onsets=bouts.filter(b=>!b.boundary),gaps=onsets.slice(1).map((b,i)=>b.at-onsets[i].at);
   const period=gaps.length?gaps.reduce((a,b)=>a+b,0)/gaps.length:null;
   const sparse=maxGap>typical*5+1e-12,undersampled=bouts.some(t=>t.samples<3);
   const regular=!!(period&&gaps.length>=3&&!sparse&&!undersampled&&gaps.every(v=>Math.abs(v-period)<=.1*period));
   const mean=area/duration,base=duration-high>duration*1e-10?(area-active)/(duration-high):null;
   const excess=base==null?null:mean-base;
   const share=excess!=null&&base>=0&&mean>0?100*Math.max(excess,0)/mean:null;
   const warnings=[];
   if(sparse)warnings.push('存在长采样间隙，按前值保持的积分可能偏离实际。');
   if(undersampled)warnings.push('部分高电流段少于 3 个采样间隔，峰值和宽度可信度有限。');
   if(floor<0)warnings.push('含负电流。均值采用带符号积分，请核对量程和电流方向。');
   if(base===null)warnings.push('全部高于阈值，无法分离基线。');
   if(high>duration*.5)warnings.push('高电流段超过总时长的一半，需复核阈值和采样窗口。');
   const kind=sparse||undersampled||floor<0||base===null||high>duration*.5?'review':regular&&share>=.5*100?'periodic':share>=50?'pulse':'steady';
   return {duration,points:n+1,typical,maxGap,mean,median,peak,floor,p10,p90,chargeUAh:area/3600,base,excess,share,threshold:cutoff,automated:threshold==null,
    complete:onsets.length,edge:bouts.some(b=>b.boundary),
    count:bouts.length,highFraction:high/duration,regular,period:regular?period:null,kind,warnings,bouts:bouts.slice(0,60),bucket};
 }
 function sample(after=false){
   const rows=['time_ms,current_uA'];
   for(let i=0;i<=2000;i++)rows.push(i*10+','+(!after&&i%500>=100&&i%500<110?14510:10));
   return rows.join('\n')+'\n';
 }
 function windowed(data,from=0,to=null){
   const initial=data[0].t,span=data.at(-1).t-initial;
   to??=span;
   if(!finite(from)||!finite(to)||from<0||from>=to||to>span+1e-10*span)throw Error('取样区间须落在记录内，按起点后的秒数填写');
   const snap=x=>{
     let lo=0,hi=data.length;
     while(lo<hi){const mid=(lo+hi)>>1;if(data[mid].t<x)lo=mid+1;else hi=mid}
     const candidates=[data[lo]?.t,data[lo-1]?.t].filter(finite).sort((a,b)=>Math.abs(a-x)-Math.abs(b-x));
     return Math.abs(candidates[0]-x)<=2*Number.EPSILON*Math.max(Math.abs(x),Math.abs(initial))?candidates[0]:x;
   };
   const a=snap(initial+from),b=snap(Math.min(initial+to,data.at(-1).t));
   if(b<=a)throw Error('取样区间太短');
   let i=0;
   while(i<data.length-1&&data[i+1].t<=a)i++;
   const sliced=[{t:a,u:data[i].u}];
   while(i<data.length-1&&data[i+1].t<b)sliced.push(data[++i]);
   sliced.push({t:b,u:data[i+1]?.t===b?data[i+1].u:data[i].u});
   return sliced;
 }
 function compare(a,b,options={}){
   if(!a||!b||![a.mean,b.mean,a.duration,b.duration].every(finite))throw Error('需要前后两段有效的波形汇总');
   const error=options.errorUA??2;
   if(!finite(error)||error<0)throw Error('每次读数误差应为非负值');
   const delta=a.mean-b.mean,bound=2*error,problems=[];
   if([a,b].some(r=>r.kind==='review'||r.floor<0||r.points<10))problems.push('采样不足或存在波形质量告警');
   if([a,b].some(r=>r.edge))problems.push('窗口边界截断了高电流段');
   if([a,b].some(r=>r.count&&!r.regular))problems.push('有不规则或不足四次的活动，先延长记录');
   if(Math.abs(a.duration-b.duration)>Math.max(a.duration,b.duration)*.02+1e-9)problems.push('前后记录时长相差超过 2%');
   if(Math.max(a.typical,b.typical)>Math.min(a.typical,b.typical)*2.1)problems.push('两次采样间隔差异过大');
   if([a,b].some(r=>r.regular&&Math.abs(r.duration/r.period-Math.round(r.duration/r.period))>.1))problems.push('记录长度未覆盖近似整数个周期');
   if(options.sameBoundary!==true)problems.push('未确认同一测量边界、供电与工作阶段');
   if(options.oneChange!==true)problems.push('未确认只改变一个条件');
   const sameCutoff=Math.abs(a.threshold-b.threshold)<=1e-8*Math.max(1,Math.abs(a.threshold),Math.abs(b.threshold));
   const split=sameCutoff&&[a.base,b.base,a.excess,b.excess].every(finite)&&a.kind!=='review'&&b.kind!=='review';
   const baseline=split?a.base-b.base:null,activity=split?a.excess-b.excess:null;
   const verdict=problems.length?'review':delta>bound?'lower':delta< -bound?'higher':'same';
   return {delta,baseline,activity,bound,split,problems,verdict,threshold:sameCutoff?a.threshold:null,
    note:!split?'分段阈值不同或波形不适合拆分，只显示均值差。':Math.abs(activity)>Math.abs(baseline)+bound?'均值变化主要来自高电流段。':Math.abs(baseline)>Math.abs(activity)+bound?'均值变化主要来自低电流段。':'两部分的变化接近，不能单独归因。'};
 }
 function pair(before,after,opt={}){
   const a=windowed(before,opt.from??0,opt.to),b=windowed(after,opt.afterFrom??opt.from??0,opt.afterTo??opt.to);
   const cutoff=opt.threshold??Math.max(analyze(a).threshold,analyze(b).threshold);
   const first=analyze(a,cutoff),second=analyze(b,cutoff);
   return {first,second,comparison:compare(first,second,opt)};
 }
 function fromText(title,raw,threshold=null){
   const series=parse(raw);
   // Recognize the bundled teaching traces even after re-exporting in seconds,
   // changing current units, adding a BOM, renaming columns or shifting time.
   const synthetic=series.length===2001&&[false,true].some(flat=>series.every(({t,u},i)=>
    Math.abs(t-series[0].t-i/100)<1e-7&&Math.abs(u-(!flat&&i%500>=100&&i%500<110?14510:10))<1e-7));
   return {title,synthetic,report:analyze(series,threshold),series};
 }
 function portable(log){
   return log?{title:log.title,synthetic:log.synthetic===true,report:log.report,window:log.window}:undefined;
 }
 return {parse,analyze,sample,windowed,compare,pair,fromText,portable};
})();
if(typeof module!=='undefined'&&module.exports)module.exports=CurrentLog;
