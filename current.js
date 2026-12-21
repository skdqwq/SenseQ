'use strict';
// Two-column meter logs. Right-continuous sample-and-hold convention:
// the measurement at t[i] represents [t[i],t[i+1]). Never assume the last interval.
function createCurrentLog(meter,bounds,bursts){
 const finite=Number.isFinite;
 const parse=(text,options)=>meter.parse(text,options).series;
 // Equal-length intervals aligned to the selected origin. The trailing
 // partial interval is included in integration and excluded from ranking.
 function energyWindows(duration,typical,tAt,uAt,n,start,charge){
   const scale=10**Math.floor(Math.log10(typical*5)),count=typical*5/scale;
   const width=Math.max(10**Math.floor(Math.log10(duration/100)),scale*(count<=1?1:count<=2?2:count<=5?5:10));
   const full=Math.floor(duration/width+1e-10);
   if(!(full>=3&&full<=1001))return null;
   const amounts=new Float64Array(full);
   let index=0,next=width;
   for(let i=0;i<n&&index<full;i++){
     let left=tAt(i)-start;
     const right=tAt(i+1)-start,u=uAt(i);
     while(right>=next&&index<full){
       amounts[index]+=Math.max(0,next-left)*u;
       left=next;index++;next=width*(index+1);
     }
     if(index<full&&right>left)amounts[index]+=(right-left)*u;
   }
   const windows=Array.from(amounts,(x,i)=>({from:i*width,to:(i+1)*width,mean:x/width,chargeUAh:x/3600,
    share:charge>0?100*x/charge:null}));
   windows.sort((a,b)=>Number(b.mean.toPrecision(11))-Number(a.mean.toPrecision(11))||a.from-b.from);
   return {width,full,tail:Math.max(0,duration-width*full),top:windows.slice(0,3)};
 }
 function analyze(data,threshold=null,joinMS=bursts.defaultMS,onGroups){
   const collect=bursts.collector(joinMS);
   if((!Array.isArray(data)&&!data?.dense)||data.length<2)throw Error('采样不足');
   const n=data.length-1,tAt=data.dense?i=>data.t[i]:i=>data[i].t,uAt=data.dense?i=>data.u[i]:i=>data[i].u;
   const start=tAt(0),duration=tAt(n)-start;
   if(!finite(duration)||duration<=0)throw Error('时间范围无效');
   const bins=Math.min(n,600),bucket=Array.from({length:bins},()=>({min:Infinity,max:-Infinity}));
   const dt=new Float64Array(n),values=new Float64Array(n);
   let area=0,areaError=0,peak=-Infinity,floor=Infinity,maxGap=0;
   for(let i=0;i<n;i++){
    const t=tAt(i),u=uAt(i),end=tAt(i+1),secs=end-t;
    if(!(secs>0)||!finite(secs)||!finite(u))throw Error('采样值异常');
    const step=u*secs-areaError,sum=area+step;
    areaError=(sum-area)-step;area=sum;
    maxGap=Math.max(maxGap,secs);peak=Math.max(peak,u);floor=Math.min(floor,u);
    values[i]=u;dt[i]=secs;
    const from=Math.max(0,Math.min(bins-1,Math.floor((t-start)*bins/duration)));
    const to=Math.min(bins-1,Math.max(from,Math.ceil((end-start)*bins/duration)-1));
    for(let k=from;k<=to;k++){bucket[k].min=Math.min(bucket[k].min,u);bucket[k].max=Math.max(bucket[k].max,u)}
   }
   const {typical,median,p10,p90}=meter.quantiles(values,dt,duration);
   const cutoff=threshold??(median+Math.max(1,4*(median-p10),.1*(peak-median)));
   if(!finite(cutoff))throw Error('无效的电流阈值');
   let high=0,previous=null,bouts=[],count=0,complete=0,edge=false,shortCount=0,shortCharge=0,burstCharge=0;
   let last=null,firstAt=null,minInterval=Infinity,maxInterval=0,low=0,lowArea=0,lowError=0;
   function finish(){
     if(!previous)return;
     collect.add(previous,burstCharge);
     if(previous.samples<3){shortCount++;shortCharge+=burstCharge}
     if(previous.boundary)edge=true;
     else{
       if(last!=null){
         const gap=previous.at-last;minInterval=Math.min(minInterval,gap);maxInterval=Math.max(maxInterval,gap);
       }
       firstAt??=previous.at;last=previous.at;complete++;
     }
     if(bouts.length<60)bouts.push(previous);
     count++;previous=null;burstCharge=0;
   }
   for(let i=0;i<n;i++){
    const t=tAt(i),u=uAt(i),secs=tAt(i+1)-t;
    if(u>cutoff){
      high+=secs;burstCharge+=secs*u;
      if(!previous)previous={at:t-start,duration:0,max:u,samples:0,boundary:i===0};
      previous.duration+=secs;previous.max=Math.max(previous.max,u);previous.samples++;
      if(i===n-1)previous.boundary=true;
    }else{
      finish();
      const step=u*secs-lowError,sum=lowArea+step;
      lowError=(sum-lowArea)-step;lowArea=sum;low+=secs;
    }
   }
   finish();
   const period=complete>1?(last-firstAt)/(complete-1):null;
   const sparse=maxGap>typical*5+1e-12,undersampled=shortCount>0;
   const regular=!!(period&&complete>=4&&!sparse&&!undersampled&&minInterval>=.9*period&&maxInterval<=1.1*period);
   const mean=area/duration,base=low>duration*1e-10?lowArea/low:null;
   const excess=base==null?null:mean-base;
   const share=excess!=null&&base>=0&&mean>0?100*Math.max(excess,0)/mean:null;
   const warnings=[];
   if(sparse)warnings.push('存在长采样间隙，按前值保持的积分可能偏离实际。');
   if(undersampled)warnings.push(shortCount+' 个高电流段少于 3 个采样间隔，峰值和宽度可信度有限。原始样本均参与积分。');
   if(floor<0)warnings.push('含负电流。均值采用带符号积分，请核对量程和电流方向。');
   if(base===null)warnings.push('全部高于阈值，无法分离基线。');
   if(high>duration*.5)warnings.push('高电流段超过总时长的一半，需复核阈值和采样窗口。');
   const kind=sparse||undersampled||floor<0||base===null||high>duration*.5?'review':regular&&share>=.5*100?'periodic':share>=50?'pulse':'steady';
   const windows=energyWindows(duration,typical,tAt,uAt,n,start,floor<0?null:area);
   const r={duration,points:n+1,typical,maxGap,mean,median,peak,floor,p10,p90,chargeUAh:area/3600,base,excess,share,threshold:cutoff,automated:threshold==null,
    windows,shortCount,shortChargeUAh:shortCharge/3600,shortShare:area>0&&floor>=0?100*shortCharge/area:null,
    complete,edge,count,highFraction:Math.min(1,high/duration),regular,period:regular?period:null,kind,warnings,bouts,bucket};
   r.bursts=collect.finish(r,onGroups);
   return r;
 }
 function sample(after=false){
   const rows=['time_ms,current_uA'];
   for(let i=0;i<=2000;i++)rows.push(i*10+','+(!after&&i%500>=100&&i%500<110?14510:10));
   return rows.join('\n')+'\n';
 }
 function windowed(data,from=0,to=null){
   const at=data.dense?i=>data.t[i]:i=>data[i].t,last=data.length-1;
   const initial=at(0),span=at(last)-initial;
   to??=span;
   if(!finite(from)||!finite(to)||from<0||from>=to||to>span+1e-10*span)throw Error('取样区间须落在记录内，按起点后的秒数填写');
   if(!from&&to===span)return data;
   const lower=x=>{
     let lo=0,hi=data.length;
     while(lo<hi){const mid=(lo+hi)>>1;if(at(mid)<x)lo=mid+1;else hi=mid}
     return lo;
   };
   const snap=x=>{
     const lo=lower(x);
     const candidates=[lo,lo-1].filter(i=>i>=0&&i<=last).map(at).sort((a,b)=>Math.abs(a-x)-Math.abs(b-x));
     return Math.abs(candidates[0]-x)<=2*Number.EPSILON*Math.max(Math.abs(x),Math.abs(initial))?candidates[0]:x;
   };
   const a=snap(initial+from),b=snap(Math.min(initial+to,at(last)));
   if(b<=a)throw Error('取样区间太短');
   let i=lower(a);if(i>last||at(i)>a)i--;
   const j=lower(b);
   if(data.dense){
    const t=data.t.slice(i,j+1),u=data.u.slice(i,j+1);
    t[0]=a;t[j-i]=b;if(at(j)!==b)u[j-i]=data.u[j-1];
    const view={dense:true,t,u,length:t.length};
    if(data.bits){
      view.bits=data.bits.slice(i,j+1);view.digitalMask=data.digitalMask;
      if(at(j)!==b)view.bits[j-i]=data.bits[j-1];
    }
    return view;
   }
   const sliced=[{t:a,u:data[i].u},...data.slice(i+1,j)];
   sliced.push({t:b,u:at(j)===b?data[j].u:data[j-1].u});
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
   const change=bounds.direction(a.mean,b.mean,error);
   const verdict=problems.length?'review':change>0?'lower':change<0?'higher':'same';
   const parts=bursts.compare(a,b);
   const offset=parts&&!parts.sensitive&&!parts.review&&!problems.length&&parts.frequency*parts.charge<0&&
      Math.min(Math.abs(parts.frequency),Math.abs(parts.charge))>Math.max(bound,1e-8);
   return {delta,baseline,activity,bound,split,problems,verdict,bursts:parts,offset:!!offset,threshold:sameCutoff?a.threshold:null,
    note:offset?'组频率和单组电量的变化方向相反，需同时复核间隔、宽度和峰值。':!split?'分段阈值不同或波形不适合拆分，只显示均值差。':Math.abs(activity)>Math.abs(baseline)+bound?'均值变化主要来自高电流段。':Math.abs(baseline)>Math.abs(activity)+bound?'均值变化主要来自低电流段。':'两部分的变化接近，不能单独归因。'};
 }
 function pair(before,after,opt={}){
   const a=windowed(before,opt.from??0,opt.to),b=windowed(after,opt.afterFrom??opt.from??0,opt.afterTo??opt.to);
   const cutoff=opt.threshold??Math.max(analyze(a).threshold,analyze(b).threshold);
   const first=analyze(a,cutoff,opt.joinMS),second=analyze(b,cutoff,opt.joinMS);
   return {first,second,comparison:compare(first,second,opt)};
 }
 function build(title,{series,info},threshold,joinMS){
   // Re-exported teaching traces remain exercises even after a unit conversion.
   const synthetic=info.declaredSynthetic===true||series.length===2001&&[false,true].some(flat=>{
     const start=series.dense?series.t[0]:series[0].t;
     for(let i=0;i<series.length;i++){
       const t=series.dense?series.t[i]:series[i].t,u=series.dense?series.u[i]:series[i].u;
       if(Math.abs(t-start-i/100)>=1e-7||Math.abs(u-(!flat&&i%500>=100&&i%500<110?14510:10))>=1e-7)return false;
     }
     return true;
   });
   return {title,synthetic,info,report:analyze(series,threshold,joinMS),series};
 }
 function fromText(title,raw,threshold=null,options={}){
   return build(title,meter.parse(raw,options),threshold,options.joinMS);
 }
 async function fromStream(title,input,threshold=null,options={}){
   return build(title,await meter.stream(input,options),threshold,options.joinMS);
 }
 function portable(log){
   if(!log)return;
   const m=log.info,info=m?{format:String(m.format??'CSV').slice(0,60),assumption:m.assumption?String(m.assumption).slice(0,100):null,
      ...(Number.isInteger(m.digitalMask)&&m.digitalMask>0&&m.digitalMask<=255?{digitalMask:m.digitalMask}:{}),
      ...(m.declaredSynthetic===true?{declaredSynthetic:true}:{}),
      ...(finite(m.stepSeconds)?{stepSeconds:m.stepSeconds}:{})}:undefined;
   return {title:log.title,synthetic:log.synthetic===true||info?.declaredSynthetic===true,info,report:log.report,window:log.window,...(log.sync?{sync:log.sync}:{})};
 }
 function groupCSV(log){
   const z=log?.report?.bursts;
   if(!log?.series||z?.state!=='ok')throw Error('需要原始 CSV 和可分组的高电流段。');
   const start=log.window?.from??0,series=windowed(log.series,start,log.window?.to);
   let rows;
   const r=analyze(series,log.report.threshold,z.joinMS,a=>{rows=bursts.csv(a,start,log.synthetic)});
   if(!rows||JSON.stringify(r.bursts)!==JSON.stringify(z))throw Error('分组与当前记录不一致，请重新分析。');
   return rows;
 }
 function equalMean(after=false){
   const lines=['# SenseQ: synthetic','time_ms,current_uA'];
   const every=after?4000:2000,width=after?40:20;
   for(let t=0;t<=20000;t+=5)lines.push(t+','+(t%every>=1000&&t%every<1000+width?10010:10));
   return lines.join('\n')+'\n';
 }
 return {parse,analyze,sample,windowed,compare,pair,fromText,fromStream,portable,groupCSV,equalMean,maxBytes:meter.maxBytes};
}
const CurrentLog=createCurrentLog(typeof require==='function'?require('./meter.js'):MeterCSV,
 typeof require==='function'?require('./reading-bounds.js'):ReadingBounds,typeof require==='function'?require('./bursts.js'):BurstCharge);
if(typeof module!=='undefined')module.exports=CurrentLog;
