'use strict';
// Cut exactly A-B-A at a user-declared digital marker. Do not choose a
// "good looking" set of three windows from a longer recording.
const AssemblyTrace=(()=>{
 const node=typeof require==='function';
 const CSV=node?require('./meter.js'):MeterCSV;
 const {fingerprint}=node?require('./network.js'):Network;
 const {fields,number}= (node?require('./isolation.js'):Isolation).input;
 const maxBytes=16*1024*1024;
 function bind(guards,site,context){
  if(!guards?.length)return [];
  if(!context?.board)throw Error('核对静默通道需要打开相应的工程。');
  const {board:b,from,ref}=context,{ix}=b;
  const used=new Set([ix.net(site),ix.net(from),ix.net(ref)]);
  const names=new Map();
  for(const [id,pins] of ix.pins)for(const p of pins)names.set(p.pin,{...p,id});
  return guards.map(g=>{
   const target=names.get(g.pin);
   if(!target||ix.dups.has(g.pin))throw Error('找不到唯一的静默引脚 '+g.pin+'，请查看实际位号和脚号。');
   if(used.has(target.id))throw Error('静默引脚必须独立于变化网络、两端电源和其他静默网络，含零欧连接。');
   used.add(target.id);
   const pad=b.map.ok&&b.map.pads.find(x=>x.key===g.pin);
   return {...g,net:target.net,pad:pad?{x:pad.x,y:pad.y,layer:pad.layer}:null};
  });
 }
 function guardConfig(items,channel){
  if(items===undefined)return;
  if(!Array.isArray(items)||items.length>7)throw Error('静默通道须为最多 7 项的数组。');
  const used=new Set([channel]);
  for(const item of items){
   fields(item,['channel','pin','level'],'静默通道');
   if(typeof item.channel!=='string'||!/^D[0-7]$/.test(item.channel)||used.has(item.channel)||![0,1].includes(item.level))
    throw Error('静默通道须与同步标记不同，每路只能出现一次，并指定应保持的 0 或 1。');
   if(typeof item.pin!=='string'||!item.pin.trim()||item.pin.length>140)throw Error('静默通道需指定原理图脚号，例如 U1.5。');
   used.add(item.channel);
  }
 }
 function options(v){
  fields(v,['channel','bLevel','trimMS','maxGapMS','maxSpanUA','guards'],'往返采样条件');
  if(typeof v.channel!=='string'||!/^D[0-7]$/.test(v.channel)||![0,1].includes(v.bLevel))throw Error('指定一个同步通道 D0 至 D7 及工况 B 对应的 0 或 1。');
  number(v.trimMS,0,1e8,'每段两端避开时间 ms');
  number(v.maxGapMS,1e-7,1e8,'最大采样间隔 ms');
  number(v.maxSpanUA,0,1e8,'段内允许的峰峰值 µA');
  guardConfig(v.guards,v.channel);
  return v;
 }
 const fail=x=>{throw Error(x)};
 const key=['beforeUA','duringUA','afterUA'];
 const tag=['A1','B','A2'];
 const near=(x,y)=>Math.abs(x-y)<=1e-8+Math.max(Math.abs(x),Math.abs(y))*1e-10;
 // A record contains the derived statistics, not a copy of the source CSV.
 // Replaying the summary does not authenticate the original acquisition.
 function validate(item,origin,site,context){
  const t=item.capture;
  fields(t,['options','site','synthetic','points','maxGapMS','durationMS','windows','stamp','guardPins','otherChanges'],'采样摘要');
  const cfg=options(t.options),expected=bind(cfg.guards,site,context);
  if(fingerprint(expected)!==fingerprint(t.guardPins))throw Error('静默引脚与工程或焊盘快照不匹配。');
  if(!Array.isArray(t.otherChanges)||t.otherChanges.length>7||t.otherChanges.some(k=>typeof k!=='string'||!/^D[0-7]$/.test(k)))throw Error('额外通道记录不符。');
  if(!site||t.site!==site)throw Error('采样标记与所选变化网络不一致。');
  if(typeof t.synthetic!=='boolean'||t.synthetic&&origin!=='scenario')throw Error('标明合成的波形只能用于演练。');
  if(!Number.isInteger(t.points)||t.points<10||t.points>CSV.maxPoints)fail('采样点数不符。');
  number(t.maxGapMS,0,cfg.maxGapMS+1e-8,'采样间隔 ms');
  number(t.durationMS,1e-10,1e12,'记录时长 ms');
  if(!(t.maxGapMS>0)||!Array.isArray(t.windows)||t.windows.length!==3)fail('需要完整的三段采样记录。');
  let end=0,prev=-1;
  for(const [i,w] of t.windows.entries()){
   fields(w,['first','last','fromMS','toMS','meanUA','minUA','maxUA','chargeUAs'],'采样窗口');
   if(!Number.isInteger(w.first)||!Number.isInteger(w.last)||w.first<=prev||w.last>=t.points-1||w.last-w.first<2)
    fail(tag[i]+' 稳态段不足三个采样间隔，或采样编号有重叠。');
   for(const k of ['fromMS','toMS','meanUA','minUA','maxUA','chargeUAs'])number(w[k],0,1e20,'采样摘要');
   if(!near(w.fromMS,end+cfg.trimMS)||!(w.toMS>w.fromMS)||w.minUA>w.meanUA+1e-8||w.maxUA<w.meanUA-1e-8||
    !near(w.chargeUAs,w.meanUA*(w.toMS-w.fromMS)/1000)||item[key[i]]!==w.meanUA)fail('窗口与读数不符，请从原始 CSV 重新导入。');
   if(w.maxUA-w.minUA>cfg.maxSpanUA+1e-8)fail(tag[i]+' 稳态段峰峰值 '+Number((w.maxUA-w.minUA).toPrecision(6))+' µA 超出限制。请复核是否仍有脉冲、切换或噪声。');
   end=w.toMS+cfg.trimMS;prev=w.last;
  }
  const {stamp,...body}=t;
  if(!near(end,t.durationMS)||stamp!=='aba1-'+fingerprint(body))throw Error('采样摘要已变化，请从原始 CSV 重新提取。');
  return t;
 }
 function extract(text,opts,origin,site,context,preview=null){
  if(!['scenario','entered'].includes(origin))throw Error('请选择演练或手录来源，再导入采样。');
  const cfg=options(opts);
  if(typeof text!=='string'||text.length>maxBytes||new TextEncoder().encode(text).length>maxBytes)fail('单次往返 CSV 限 16 MiB。');
  const {series:s,info}=CSV.parse(text),bit=Number(cfg.channel[1]);
  if(info.declaredSynthetic&&origin!=='scenario')fail('标明合成的波形只能用于演练。');
  if(!s.bits||!(s.digitalMask&(1<<bit)))fail('CSV 缺少所选同步标记 '+cfg.channel+'。无同步标记时请使用手录对照。');
  const time=i=>(s.t[i]-s.t[0])*1000;
  const guardPins=bind(cfg.guards,site,context);
  for(const g of guardPins)if(!(s.digitalMask&(1<<Number(g.channel[1]))))fail('CSV 缺少静默通道 '+g.channel+'（'+g.pin+' · '+g.net+'）。');
  const idle=guardPins.map(g=>({...g,offset:2*Number(g.channel[1])}));
  const watched=new Set([cfg.channel,...guardPins.map(t=>t.channel)]);
  const extra=Array.from({length:8},(_,i)=>i).filter(i=>s.digitalMask&(1<<i)&&!watched.has('D'+i));
  const changed=new Set();
  const chunks=[0];let previous=false,maxGapMS=0,violation=null;
  for(let i=0;i<s.length;i++){
   // Check even the trimmed edges. A second simultaneous change can
   // look completely steady during B and recover perfectly during A2.
   for(const g of idle){
    const level=s.bits[i]>>g.offset&3;
    if(!violation&&level!==g.level+1){
     const value=[0,3].includes(level)?'未知':String(level-1);
     violation={channel:g.channel,ms:time(i),message:g.channel+' · '+g.pin+'（'+g.net+'）在 '+Number(time(i).toPrecision(7))+' ms 读到 '+value+'，应始终为 '+g.level+'。未采用这组电流，请核实是否有其他活动。'};
    }
   }
   for(const d of extra)if((s.bits[i]>>(2*d)&3)!==(s.bits[0]>>(2*d)&3))changed.add('D'+d);
   const word=(s.bits[i]>>(2*bit))&3;
   if(word!==1&&word!==2)fail(cfg.channel+' 在采样点 '+(i+1)+' 电平未知，无法核对往返顺序。');
   const isB=word-1===cfg.bLevel;
   if(!i&&isB)fail('首段应为 A，请核实 B 电平和采样范围。');
   if(isB!==previous){
    if(chunks.length>=3||i===s.length-1)fail('需要完整的一次 A → B → A，发现额外切换、毛刺或不完整的末段。');
    chunks.push(i);
   }
   previous=isB;
   if(!i)continue;
   const dt=time(i)-time(i-1);
   if(!(dt>0)||dt>cfg.maxGapMS+1e-8)fail('采样点 '+i+' 至 '+(i+1)+' 间隔超限，请检查丢点或时间精度。');
   maxGapMS=Math.max(maxGapMS,dt);
  }
  if(chunks.length!==3||previous)fail('缺少完整的 A → B → A 往返标记。');
  chunks.push(s.length-1);
  const windows=[];
  for(let j=0;j<3;j++){
   const start=chunks[j],end=chunks[j+1],fromMS=time(start)+cfg.trimMS,toMS=time(end)-cfg.trimMS;
   let first=-1,last=-1,minUA=Infinity,maxUA=-Infinity,sum=0,residual=0,span=0;
   if(!(toMS>fromMS))fail(tag[j]+' 扣除两端避开时间后没有可用采样。');
   for(let i=start;i<end;i++){
    const left=Math.max(time(i),fromMS),right=Math.min(time(i+1),toMS),dt=right-left;
    if(dt<=1e-12)continue;
    const ua=s.u[i];
    if(ua<0||ua>1e8)fail('稳态段含负电流或电流超出适用范围，请核对量程和测量方向。');
    if(first<0)first=i;last=i;
    const term=ua*dt-residual,step=sum+term;
    residual=(step-sum)-term;sum=step;span+=dt;
    minUA=Math.min(minUA,ua);maxUA=Math.max(maxUA,ua);
   }
   if(first<0||last-first<2||!near(span,toMS-fromMS))fail(tag[j]+' 稳态段不足三个采样间隔或存在采样缺口。');
   windows.push({first,last,fromMS,toMS,meanUA:sum/(toMS-fromMS),minUA,maxUA,chargeUAs:sum/1000});
  }
  const capture={options:structuredClone(cfg),site,guardPins,otherChanges:[...changed].sort(),synthetic:!!info.declaredSynthetic,points:s.length,durationMS:time(s.length-1),maxGapMS,windows};
  capture.stamp='aba1-'+fingerprint(capture);
  const result={capture};
  windows.forEach((w,i)=>result[key[i]]=w.meanUA);
  if(preview)preview(s,capture,violation);
  if(violation)fail(violation.message);
  validate(result,origin,site,context);
  return result;
 }
 return {maxBytes,extract,validate,options};
})();
if(typeof module!=='undefined'&&module.exports)module.exports=AssemblyTrace;
