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
    count:bouts.length,highFraction:high/duration,regular,period:regular?period:null,kind,warnings,bouts:bouts.slice(0,60),bucket};
 }
 function sample(){
   const rows=['time_ms,current_uA'];
   for(let i=0;i<=2000;i++)rows.push(i*10+','+(i%500>=100&&i%500<110?14510:10));
   return rows.join('\n')+'\n';
 }
 return {parse,analyze,sample};
})();
if(typeof module!=='undefined'&&module.exports)module.exports=CurrentLog;
