'use strict';
// Two analog voltages share one time base. No current channel, no claim
// about the current upstream of a resistor or the polarity of the switch.
const ScopeVoltage=(()=>{
 const maxBytes=32*1024*1024,maxPoints=1000000,f=Number.isFinite;
 const fail=why=>{throw Error('示波器 CSV · '+why)};
 const fields=(s,sep)=>s.split(sep).map(x=>x.trim().replace(/^"([^"]*)"$/,'$1').trim());
 const units={s:1,second:1,seconds:1,ms:1e-3,us:1e-6,ns:1e-9,v:1,volt:1,volts:1,mv:.001,uv:1e-6};
 const clean=s=>s.toLowerCase().replace(/[μµ]/g,'u').replace(/[\s()\[\]_/]/g,'');
 const meta=s=>/^(?:time|t|x)(?:s|ms|us|ns|seconds?)?$/.test(s);
 function headers(a,b){
   if(a.length!==3)return;
   const desc=a.map(clean),time=desc.findIndex(meta);
   const x=desc.findIndex(s=>/^(?:ch|chan|channel)1(?:[mu]?v|volts?)?$/.test(s));
   const y=desc.findIndex(s=>/^(?:ch|chan|channel)2(?:[mu]?v|volts?)?$/.test(s));
   if(Math.min(time,x,y)<0)return;
   const idx=[time,x,y];
   const names=idx.map((v,i)=>desc[v].replace(i?/^(?:channel|chan|ch)[12]/:/^(?:time|t|x)/,''));
   const separate=names.every(t=>!t);
   if(separate&&b.length===3)idx.forEach((v,i)=>names[i]=clean(b[v]));
   if(!/^(s|ms|us|ns|seconds?)$/.test(names[0])||names.slice(1).some(x=>!/^([mu]?v|volts?)$/.test(x)))
     fail('缺少明确的时间或电压单位。请用 Time(s),CH1(V),CH2(V)，也可将三列单位单列在下一行。');
   return {idx,scales:names.map(k=>units[k]),separate};
 }
 function parse(text,gate='CH1',name=''){
   if(typeof text!=='string'||!text.trim()||text.length>maxBytes)fail('文件为空或超过 32 MiB。');
   if(!['CH1','CH2'].includes(gate))fail('控制通道只能为 CH1 或 CH2。');
   const lines=text.replace(/^\uFEFF/,'').split(/\r\n?|\n/);
   let i=0,head,sep,sim=/(?:synthetic|simulated|合成|演练)/i.test(name);
   for(;i<Math.min(50,lines.length);i++){
     const line=lines[i].trim();
     if(/(?:synthetic|simulat(?:ed|ion)|合成|演练)/i.test(line))sim=true;
     if(!line||line.startsWith('#'))continue;
     sep=line.includes('\t')?'\t':line.includes(';')?';':',';
     head=headers(fields(line,sep),fields(lines[i+1]||'',sep));
     if(head){i+=1+Number(head.separate);break}
     if(/^[+\-.\d]/.test(line))break;
   }
   if(!head)fail('请保留三列时基和两路电压。示例表头为 Time(s),CH1(V),CH2(V)。不读取无单位或仅含点号的记录。');
   const count=Math.min(maxPoints,lines.length-i),t=new Float64Array(count),x=new Float64Array(count),y=new Float64Array(count);
   const value=(m,j)=>{
     const s=m[head.idx[j]];
     if(!/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(s))fail('第 '+(i+1)+' 行有缺值、溢出或无效数。');
     const v=Number(s)*head.scales[j];
     if(!f(v)||Math.abs(v)>(j?1e6:1e12))fail('第 '+(i+1)+' 行超出可解析范围。');
     return v;
   };
   let n=0;
   for(;i<lines.length;i++){
     if(!lines[i].trim())continue;
     if(n>=maxPoints)fail('最多 100 万点，请在示波器上截取连续的完整区间。');
     const m=fields(lines[i],sep);
     if(m.length!==3)fail('第 '+(i+1)+' 行列数变化。只接收同一时基的连续记录。');
     t[n]=value(m,0);x[n]=value(m,gate==='CH1'?1:2);y[n]=value(m,gate==='CH1'?2:1);
     if(n&&!(t[n]>t[n-1]))fail('第 '+(i+1)+' 行时间未严格递增。不要合并不同触发的文件。');
     n++;
   }
   if(n<3)fail('至少需要 3 点。');
   // The integral uses every timestamp. The envelope is for display only.
   let minX=x[0],maxX=x[0],minY=y[0],maxY=y[0],area=0,step=0;
   const duration=t[n-1]-t[0],width=Math.min(n,360),bins=new Array(width);
   if(!f(duration)||duration<1e-12)fail('采集时长无效。');
   for(let j=0;j<n;j++){
     minX=Math.min(minX,x[j]);maxX=Math.max(maxX,x[j]);
     minY=Math.min(minY,y[j]);maxY=Math.max(maxY,y[j]);
     const bin=Math.min(width-1,Math.floor((t[j]-t[0])/duration*width));
     const v=bins[bin]??=[bin,x[j],x[j],y[j],y[j]];
     v[1]=Math.min(v[1],x[j]);v[2]=Math.max(v[2],x[j]);v[3]=Math.min(v[3],y[j]);v[4]=Math.max(v[4],y[j]);
     if(!j)continue;
     const dt=t[j]-t[j-1];
     area+=dt*(y[j]+y[j-1])*.5;step=Math.max(step,dt);
   }
   // Use the outer quarters of the observed gate range, not MOS thresholds.
   // Intervals touching transitions are excluded from the two plateaus only.
   let state=0,from=0,edges=0,shortest=Infinity,anchor=null,cycles=0,seconds=0,integral=0,cycleArea=0;
   const span=maxX-minX,level=v=>span<=0?0:v<=minX+.25*span?-1:v>=minX+.75*span?1:0;
   const groups=[{s:0,v:0},{s:0,v:0}];
   for(let j=0;j<n;j++){
     if(j)integral+=(t[j]-t[j-1])*(y[j-1]+y[j])*.5;
     const k=level(x[j]);
     if(!k)continue;
     if(state!==k){
       if(state){
         if(edges)shortest=Math.min(shortest,t[j]-from);
         if(!edges)anchor={state:k,time:t[j],area:integral};
         else if(k===anchor.state){cycles++;seconds=t[j]-anchor.time;cycleArea=integral-anchor.area}
         edges++;
       }
       from=t[j];state=k;
     }
     if(j&&k===level(x[j-1])){
       const g=groups[+(k>0)],dt=t[j]-t[j-1];g.s+=dt;g.v+=dt*(y[j]+y[j-1])*.5;
     }
   }
   const cyclicV=cycles?cycleArea/seconds:null;
   // Identify the bundled training vector even after removing the comment,
   // renaming the file, changing units, shifting t=0 or swapping channels.
   if(n===1001&&Math.abs(duration-2)<1e-8){
     const fits=(a,b)=>a.every((w,j)=>{
       const pulse=j%200>=32&&j%200<52;
       return Math.abs(t[j]-t[0]-j*.002)<1e-8&&Math.abs(w-(pulse?.03:3.26))<1e-7&&Math.abs(b[j]-(pulse?3.18:0))<1e-7;
     });
     if(fits(x,y)||fits(y,x))sim=true;
   }
   return check({schema:1,gate,synthetic:sim,n,duration,minX,maxX,minY,maxY,meanV:area/duration,step,edges,cycles,seconds,cyclicV,
     shortest:f(shortest)?shortest:null,levels:groups.map(v=>({seconds:v.s,meanV:v.s?v.v/v.s:null})),preview:bins.filter(Boolean)});
 }
 function check(a){
   const okV=v=>f(v)&&Math.abs(v)<=1000000.01;
   const good=a&&a.schema===1&&['CH1','CH2'].includes(a.gate)&&typeof a.synthetic==='boolean'&&Number.isInteger(a.n)&&a.n>=3&&a.n<=maxPoints&&
     f(a.duration)&&a.duration>=1e-12&&a.duration<=2e12&&f(a.step)&&a.step>0&&a.step<=a.duration&&
     a.step*(a.n-1)>=a.duration*(1-1e-8)&&Number.isInteger(a.edges)&&a.edges>=0&&a.edges<a.n&&
     (a.edges<2?a.shortest===null:f(a.shortest)&&a.shortest>0&&a.shortest<=a.duration)&&
     [a.minX,a.maxX,a.minY,a.maxY,a.meanV].every(okV)&&a.minX<=a.maxX&&a.minY<=a.maxY&&a.meanV>=a.minY-1e-7&&a.meanV<=a.maxY+1e-7;
   if(!good||a.cycles!==Math.max(0,Math.floor((a.edges-1)/2))||
     (a.cycles?(!f(a.seconds)||a.seconds<=0||a.seconds>a.duration||!okV(a.cyclicV)||a.cyclicV<a.minY-1e-7||a.cyclicV>a.maxY+1e-7):a.seconds!==0||a.cyclicV!==null)||
     !Array.isArray(a.levels)||a.levels.length!==2||!Array.isArray(a.preview)||!a.preview.length||a.preview.length>Math.min(360,a.n))
     fail('采集摘要无效，请重新读取原文件。');
   const levels=a.levels.map(l=>{
     if(!l||!f(l.seconds)||l.seconds<0||(l.seconds===0?l.meanV!==null:!okV(l.meanV)||l.meanV<a.minY-1e-7||l.meanV>a.maxY+1e-7))fail('平台读数无效。');
     return {seconds:l.seconds,meanV:l.meanV};
   });
   if(levels[0].seconds+levels[1].seconds>a.duration*(1+1e-8))fail('平台时长无效。');
   const preview=a.preview.map((v,j)=>{
     if(!Array.isArray(v)||v.length!==5||!Number.isInteger(v[0])||v[0]<0||v[0]>=Math.min(360,a.n)||j&&v[0]<=a.preview[j-1][0]||
       !v.slice(1).every(okV)||v[1]<a.minX||v[1]>v[2]||v[2]>a.maxX||v[3]<a.minY||v[3]>v[4]||v[4]>a.maxY)fail('缩略图数据无效。');
     return v.slice();
   });
   const {schema,gate,synthetic,n,duration,minX,maxX,minY,maxY,meanV,step,edges,shortest}=a;
   return {schema,gate,synthetic,n,duration,minX,maxX,minY,maxY,meanV,step,edges,shortest,levels,preview,cycles:a.cycles,seconds:a.seconds,cyclicV:a.cyclicV};
 }
 function describe(a,error,model){
   const fmt=v=>String(+v.toFixed(5)),alerts=[];
   if(a.n<32)alerts.push('采样点不足');
   if(a.step>5*a.duration/(a.n-1))alerts.push('采样间隔不均，检查断点');
   if(a.cycles&&Math.abs(a.cyclicV-a.meanV)>2*error+1e-10)alerts.push('同向边沿间均值与整窗有偏差，复核截取区间');
   if(a.maxX-a.minX<=4*error||a.cycles<2)alerts.push('未分辨出重复的控制高低段');
   if(a.shortest!=null&&a.shortest<5*a.step)alerts.push('短平台不足五个最大采样间隔');
   if(a.levels.some(t=>!t.seconds)||a.levels.reduce((s,t)=>s+t.seconds,0)<a.duration*.6)alerts.push('稳定平台覆盖不足');
   if(a.meanV<-error||a.meanV>model.voltage+error||a.maxY>model.voltage+error||a.minY<-error)
     alerts.push('负载通道超出所填电源范围，查地线、衰减和过冲');
   const low=a.levels[0].meanV,high=a.levels[1].meanV;
   const phase=alerts.length?'':'同向边沿间有 '+a.cycles+' 个完整间隔，平均 '+fmt(a.seconds*1e3/a.cycles)+' ms。控制低段时负载均值 '+fmt(low)+' V，高段时 '+fmt(high)+' V。'+
     (Math.abs(low-high)<=2*error?'两段差异未超过读数误差。':'负载电压在控制'+(low>high?'低':'高')+'段较高。');
   return {alerts,phase,summary:a.n+' 点 / '+fmt(a.duration*1e3)+' ms。'+(alerts.length?alerts.join('，')+'。只保留窗口估算。':phase+'按观测幅度分段，不判开关极性或因果。')};
 }
 return {maxBytes,maxPoints,parse,check,describe};
})();
if(typeof module!=='undefined'&&module.exports)module.exports=ScopeVoltage;
