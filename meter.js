'use strict';
// Read meter exports line-by-line. The first sample covers [t0,t1) and the
// final timestamp is the right endpoint. Never decimate before integration.
function createMeterCSV(){
 const maxBytes=256*1024*1024,maxPoints=8000001;
 const norm=q=>q.trim().toLowerCase().replace(/[\ufeff\s"'\(\)\[\]_-]/g,'').replace(/[µμ]/g,'u');
 const times={times:1,timems:1e-3,timeus:1e-6,ts:1,tms:1e-3,tus:1e-6,'时间s':1,'时间ms':1e-3,'时间us':1e-6,timestamps:1,timestampms:1e-3,timestampus:1e-6};
 const amps={currenta:1e6,currentma:1e3,currentua:1,currentna:1e-3,ia:1e6,ima:1e3,iua:1,ina:1e-3,'电流a':1e6,'电流ma':1e3,'电流ua':1,'电流na':1e-3};
 const number=/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[-+]?\d+)?$/i;
 const unquote=x=>x.trim().replace(/^"([^"]*)"$/,'$1');
 function reader(options={}){
  let ts=new Float64Array(4096),ua=new Float64Array(4096),bits=null,length=0,line=0,header=null,phase=0,step=null,tail='',chars=0;
  const info={format:'CSV',assumption:null};
  // Nordic CSV D0-D7 is ordered from D0 on the left. The packed
  // representation below is internal, not the Nordic session file format.
  function digital(fields){
    const slots=new Array(8).fill(-1);
    let packed=-1,mask=0;
    for(const [i,s] of fields.entries()){
      const k=unquote(s).trim().toUpperCase();
      if(k==='D0-D7'){
        if(packed>=0)throw Error('数字通道 D0-D7 重复。');
        packed=i;
      }else if(/^D[0-7]$/.test(k)){
        const d=Number(k[1]);
        if(slots[d]>=0)throw Error('数字通道 '+k+' 重复。');
        slots[d]=i;mask|=1<<d;
      }
    }
    if(packed<0&&!mask)return null;
    bits=new Uint16Array(ts.length);
    info.digitalMask=packed>=0?255:mask;
    return {slots,packed};
  }
  function readBits(fields,logic){
    const s=logic.packed>=0?unquote(fields[logic.packed]).toUpperCase():null;
    if(s!==null&&!/^[01X-]{8}$/.test(s))throw Error('第 '+line+' 行 D0-D7 应为 8 位 0、1、X 或 -，请检查前导零。');
    let word=0;
    for(let d=0;d<8;d++){
      const col=logic.slots[d];
      const v=col<0?(s===null?'-':s[d]):unquote(fields[col]).toUpperCase();
      if(v.length!==1||!'-01X'.includes(v))throw Error('第 '+line+' 行 D'+d+' 值无效。仅接受 0、1、X 或 -。');
      if(col>=0&&s!==null&&v!==s[d])throw Error('第 '+line+' 行合并字段与 D'+d+' 不一致。');
      word|='-01X'.indexOf(v)<<(2*d);
    }
    return word;
  }
  function setup(raw){
    if(phase===0&&raw==='14585A Exported Waveform'){
      if(options.keysightSA!==true)throw Error('14585A 表头缺少单位。请先核实时间为秒、电流为安，再明确选择 --keysight-s-a。');
      phase=1;return;
    }
    if(phase===1){
      const v=raw.match(/^Sampling Period:\s*(\S+)$/);
      if(!v||!number.test(v[1])||!Number.isFinite(+v[1])||!(+v[1]>0))throw Error('14585A 采样周期缺失或无效');
      step=+v[1];phase=2;return;
    }
    if(phase===2){if(!/^Date:.+/.test(raw))throw Error('14585A 的日期头不完整');phase=3;return}
    if(phase===3){
      if(!/^Time,File\d+ Instrument [A-Z] Channel \d+ Current Avg$/.test(raw))throw Error('14585A 只支持单通道 Time 与 Current Avg，请确认通道后重新导出');
      info.format='Keysight 14585A';info.assumption='按用户指定解释为秒与安培，原始表头未标单位';info.stepSeconds=step;
      header={sep:',',cols:2,ti:0,ai:1,st:1,su:1e6};return;
    }
    const sep=[',','\t',';'].find(x=>raw.includes(x));if(!sep)throw Error('首行示例为 time_ms,current_uA');
    const fields=raw.split(sep),head=fields.map(norm);
    const find=map=>{const indexes=head.map((q,i)=>Object.hasOwn(map,q)?i:-1).filter(i=>i>=0);return indexes.length===1?indexes[0]:-1};
    const ti=find(times),ai=find(amps);
    if(ti<0||ai<0)throw Error('表头需有一列时间和一列电流，单位不可省略。例如 time_ms,current_uA 或 Time (s),Current (mA)。');
    if(/MA\s*[)"'\]\s]*$/.test(fields[ai]))throw Error('MA 和 mA 不同，请明确电流单位');
    if(head[ti]==='timestampms'&&head[ai]==='currentua')info.format='Timestamp(ms) / Current(uA)';
    header={sep,cols:head.length,ti,ai,st:times[head[ti]],su:amps[head[ai]],logic:digital(fields)};
  }
  function row(raw){
   line++;
   if(raw.length>65536)throw Error('第 '+line+' 行超过 65536 字符');
   const s=raw.trim();
   if(!s)return;
   if(s.startsWith('#')){
     // This opt-in flag is sticky. A later comment cannot undo it.
     if(/^#\s*senseq\s*:\s*synthetic$/i.test(s))info.declaredSynthetic=true;
     return;
   }
   if(!header)return setup(s);
   const {ti,ai,sep,cols,st,su}=header;
   let a,b,word;
   if(cols===2&&ti===0&&ai===1&&!s.includes('"')){
     const mid=s.indexOf(sep);
     if(mid>0){a=s.slice(0,mid).trim();b=s.slice(mid+1).trim()}
   }else{
     const fields=s.split(sep);if(fields.length===cols){a=unquote(fields[ti]);b=unquote(fields[ai]);if(header.logic)word=readBits(fields,header.logic)}
   }
   if(!a||!b||!number.test(a)||!number.test(b))throw Error('数据第 '+line+' 行格式不符，需使用小数点且不含千分位');
   const t=+a*st,u=+b*su;
   if(!Number.isFinite(t)||!Number.isFinite(u)||Math.abs(u)>1e12||Math.abs(t)>1e13)throw Error('第 '+line+' 行数据超出范围');
   if(length&&t<=ts[length-1])throw Error('时间列必须严格递增，请检查时间戳回绕或重复采样。第 '+line+' 行');
   if(length&&step&&Math.abs(t-ts[length-1]-step)>Math.max(1e-12,step*.001))throw Error('第 '+line+' 行的时间间隔与 14585A 标注的采样周期不符');
   if(length>=maxPoints)throw Error('记录超过 8000001 个采样点。请截取包含完整活动周期的时段');
   if(length===ts.length){
     const cap=Math.min(maxPoints,2*length);
     const nextT=new Float64Array(cap),nextU=new Float64Array(cap);
     nextT.set(ts);nextU.set(ua);ts=nextT;ua=nextU;
     if(bits){const tmp=new Uint16Array(cap);tmp.set(bits);bits=tmp}
   }
   if(bits)bits[length]=word;
   ts[length]=t;ua[length++]=u;
  }
  function push(chunk){
   if(typeof chunk!=='string'||(chars+=chunk.length)>maxBytes)throw Error('电流记录限 256 MiB 的 CSV 文本');
   const data=tail+chunk;
   let i=0,j;while((j=data.indexOf('\n',i))!==-1){row(data.slice(i,j));i=j+1}
   tail=data.slice(i);if(tail.length>65536)throw Error('CSV 行过长或换行无效');
  }
  function finish(){
   if(tail)row(tail);
   if(!header||length<2)throw Error('需要表头及至少两个电流采样点');
   const series=length<=65536&&!bits?Array.from({length},(_,i)=>({t:ts[i],u:ua[i]})):{dense:true,length,t:ts.subarray(0,length),u:ua.subarray(0,length)};
   if(bits){series.bits=bits.subarray(0,length);series.digitalMask=info.digitalMask}
   return {series,info};
  }
  return {push,finish};
 }
 function parse(text,options){const r=reader(options);r.push(text);return r.finish()}
 async function stream(input,options={}){
   const out=reader(options),decoder=new TextDecoder('utf-8',{fatal:true});
   let count=0,step=0;
   for await(const part of input){
     count+=part.byteLength;
     if(count>maxBytes)throw Error('电流记录限 256 MiB');
     out.push(decoder.decode(part,{stream:true}));
     if(options.progress&&count>=step){options.progress(count);step=count+1048576}
   }
   out.push(decoder.decode());return out.finish();
 }
 // Weighted order statistic. Keep durations paired with their original
 // current as values are partitioned in place. No per-sample object sorting.
 function quantiles(amplitude,seconds,duration){
   const swap=(i,j)=>{
     const a=amplitude[i],d=seconds[i];amplitude[i]=amplitude[j];seconds[i]=seconds[j];amplitude[j]=a;seconds[j]=d;
   };
   const pick=q=>{
     let lo=0,hi=amplitude.length-1,goal=q*duration;
     let seed=124987;
     while(lo<hi){
       seed=(Math.imul(1664525,seed)+1013904223)>>>0;
       const pivot=amplitude[lo+Math.floor(seed/4294967296*(hi-lo+1))];
       let a=lo,b=hi,i=lo,left=0,mid=0;
       while(i<=b){
        const value=amplitude[i];
        if(value<pivot){left+=seconds[i];swap(a++,i++)}
        else if(value>pivot)swap(i,b--);
        else{mid+=seconds[i];i++}
       }
       if(a>lo&&goal<=left+1e-12*duration)hi=a-1;
       else if(b<hi&&goal>left+mid+1e-12*duration){goal-=left+mid;lo=b+1}
       else return pivot;
     }
     return amplitude[lo];
   };
   const p10=pick(.1),median=pick(.5),p90=pick(.9);
   seconds.sort();
   return {p10,median,p90,typical:seconds[Math.floor(seconds.length/2)]};
 }
 return {maxBytes,maxPoints,reader,parse,stream,quantiles};
}
const MeterCSV=createMeterCSV();
if(typeof module!=='undefined')module.exports=MeterCSV;
