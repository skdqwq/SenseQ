'use strict';
// Browser-only loader. Large logs are parsed and integrated off the UI thread.
// The worker has the same offline CSP. File contents never go to a network API.
const LogFile=(()=>{
 let running=null;
 function stop(){running?.abort()}
 function script(){
  return "'use strict';\n"+createReadingBounds.toString()+'\n'+createMeterCSV.toString()+'\n'+createBurstCharge.toString()+'\n'+createCurrentLog.toString()+'\n'+
   '('+(function(){
    const C=createCurrentLog(createMeterCSV(),createReadingBounds(),createBurstCharge());
    self.onmessage=async event=>{
     const {file,threshold,keysightSA,joinMS}=event.data;
     try{
      const log=await C.fromStream(file.name,file.stream(),threshold,{keysightSA,joinMS,progress:n=>self.postMessage({count:n})});
      const s=log.series;
      self.postMessage({log},s.dense?[s.t.buffer,s.u.buffer,...(s.bits?[s.bits.buffer]:[])]:[]);
     }catch(e){self.postMessage({error:e.message})}
    };
   }).toString()+')();';
 }
 async function read(file,threshold=null,joinMS){
   if(!file)return null;
   stop();
   if(file.size>CurrentLog.maxBytes)throw Error('电流记录不能超过 256 MiB');
   const abort=new AbortController();running=abort;
   const pane=document.getElementById('csvStatus'),progress=document.getElementById('csvProgress'),label=document.getElementById('csvNotice');
   let worker,url;
   try{
    const header=await file.slice(0,512).text();
    if(abort.signal.aborted)return null;
    const keysightSA=/^\s*14585A Exported Waveform\s*$/m.test(header);
    if(keysightSA&&!confirm('14585A 单通道导出文件没有在表头写单位。请确认 Time 为秒、Current Avg 为安培，确认后才能换算为微安。取消将保留原记录。'))return null;
    if(file.size<1024*1024){
      const body=await file.text();
      return abort.signal.aborted?null:CurrentLog.fromText(file.name,body,threshold,{keysightSA,joinMS});
    }
    pane.hidden=false;progress.value=0;
    label.textContent='本地读取 '+file.name;
    url=URL.createObjectURL(new Blob([script()],{type:'text/javascript'}));
    worker=new Worker(url);
    document.getElementById('csvCancel').onclick=stop;
    return await new Promise((resolve,reject)=>{
     abort.signal.addEventListener('abort',()=>resolve(null),{once:true});
     worker.onerror=()=>reject(Error('当前浏览器未能启用本地计算线程，请用新版浏览器或 CLI 读取 CSV'));
     worker.onmessage=e=>{
       const {log,error,count}=e.data;
       if(log)return resolve(log);
       if(error)return reject(Error(error));
       const n=Math.min(100,Math.round(100*count/file.size));progress.value=n;
       label.textContent=n>=99?'正在计算时间加权均值和波形分段':'本地读取电流记录　'+n+'%';
     };
     worker.postMessage({file,threshold,keysightSA,joinMS});
    });
   }finally{
     worker?.terminate();if(url)URL.revokeObjectURL(url);
     if(running===abort){running=null;pane.hidden=true}
   }
 }
 return {read,stop};
})();
