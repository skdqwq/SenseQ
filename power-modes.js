'use strict';
const PowerModes=(()=>{
 const N=typeof require==='function'?require('./network.js'):Network;
 const T=typeof require==='function'?require('./timing.js'):Timing;
 const ref={url:'https://ww1.microchip.com/downloads/aemDocuments/documents/OTH/ProductDocuments/DataSheets/PAC1931-Family-Data-Sheet-DS20005850E.pdf',
  number:'DS20005850E',sha256:'7a4bb54c2f04b178fc42d2499f75314196eb377a3dcd6de335389bd77e20a3da',
  pages:[4,19,35,36],typicalUA:{active:585,slow:16,sleep:5,powerDown:.1}};
 function scan(c){
   const d=N.union(),r=d.find,parts=c.parts.filter(u=>!u.dnp),refs=new Map(),positive=new Set(),pins=[],controls=[];
   for(const e of c.elements)if(e.type==='R'&&e.value===0)d.link(e.a,e.b);
   const name=t=>t.name?.trim().toUpperCase().replace(/_/g,'')||'';
   const power=/^(?:VDD|VCC|VIN|VIO|VDDIO|VCCIO|VBAT|AVDD|VDDA|VDD3P3|3\.3V)(?:@\d+)?$/;
   for(const u of parts)for(const p of u.pins){
    if(!p.net)continue;
    const k=r(p.net);if(!refs.has(k))refs.set(k,[]);
    refs.get(k).push({pin:p,id:u.id,kind:u.kind});
    if(power.test(name(p))&&k!==r(c.ground))positive.add(k);
   }
   for(const k of Object.keys(c.rails))if(c.rails[k]>0)positive.add(r(k));
   function pulls(net){
    const t=r(net),found=[];
    for(const e of c.elements)if(e.type==='R'&&e.value>0&&(r(e.a)===t||r(e.b)===t)){
     const n=r(e.a)===t?r(e.b):r(e.a);
     if(positive.has(n)||n===r(c.ground))found.push({id:e.id,value:e.value,to:n===r(c.ground)?'low':'high'});
    }
    return found;
   }
   for(const u of parts){
    const chip=String(u.mpn||u.value).toUpperCase(),live=u.pins.filter(p=>p.net);
    const supplies=live.filter(p=>power.test(name(p))).map(q=>r(q.net));
    if(!supplies.length)continue;
    for(const p of live){
     const label=name(p),key=r(p.net);
     if(!supplies.includes(key)||key===r(c.ground))continue;
     const off=/^(?:[!#~\/](?:PWRDN|PDN|SHDN|SHUTDOWN|POWERDOWN|SLEEP)|(?:PWRDN|PDN|SHDN|POWERDOWN|SLEEP)(?:B|N|#))$/i.test(label);
     const high=/^(?:EN|ENA|ENABLE|PWREN)$/.test(label);
     if(!off&&!high)continue;
     const slow=live.find(t=>/^SLOW(?:\/|$)/.test(name(t)));
     const model=off&&/^(?:PAC1934)(?:[-/].*)?$/.test(chip)&&slow&&live.some(t=>name(t)==='VDD')&&live.some(t=>name(t)==='VDDIO')&&/^!PWRDN|^~PWRDN|^PWRDN[#N]$/.test(label);
     const entry={id:u.id,pin:p.no,label:p.name,net:p.net,chip,role:off?'shutdown':'enable',profile:model?'PAC1934':null,
      caution:'同一网络使该脚不能独立拉低。需核对器件极性、寄存器模式和实际供电状态。'};
     if(model){
       entry.modeNet=slow.net;entry.modePin=slow.no;entry.bias=pulls(slow.net);
       entry.neighbors=(refs.get(r(slow.net))||[]).filter(t=>t.id!==u.id).map(t=>t.id+'.'+t.pin.no);
       entry.slowLevel=positive.has(r(slow.net))?'high':r(slow.net)===r(c.ground)?'low':entry.bias.some(b=>b.to==='high')?'pull-up':'unknown';
       entry.spec=ref;
     }
     pins.push(entry);
    }
    // Identify a common reset hazard from topology. We do not infer GPIO
    // power-on state, input thresholds or an actual gate truth table.
    const outputs=live.filter(p=>/^Y[12]?$/.test(name(p)));
    const ins=live.filter(p=>/^[AB][12]?$/.test(name(p)));
    for(const y of outputs){
      const sinks=(refs.get(r(y.net))||[]).filter(t=>t.id!==u.id&&/^(?:EN|ENABLE|PWREN|SHDN|!SHDN)$/.test(name(t.pin)));
      if(!sinks.length)continue;
      for(const a of ins){
       if(name(y).slice(1)!==name(a).slice(1)||positive.has(r(a.net))||r(a.net)===r(c.ground)||pulls(a.net).length)continue;
       const others=(refs.get(r(a.net))||[]).filter(t=>t.id!==u.id);
       controls.push({id:u.id,pin:a.no,net:a.net,from:others.map(q=>q.id+'.'+q.pin.no),output:y.net,to:sinks.map(t=>t.id+'.'+t.pin.no)});
      }
    }
   }
   pins.sort((a,b)=>Number(!!b.profile)-Number(!!a.profile)||Number(a.role!=='shutdown')-Number(b.role!=='shutdown'));
   return {pins,controls};
 }
 // Produce evidence categories and source positions, never code or the result
 // of executing code. C-style comments and ordinary literals are excluded.
 function firmware(text){
   if(typeof text!=='string'||text.length>3*1024*1024)throw Error('源码文本限 3 MiB');
   const src=text.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'/g,t=>t.replace(/[^\n]/g,' '));
   const rules=[
    ['pacSingle','PAC 单次转换写入线索',/\b\w*write\w*\s*\([^;]*(?:pac_?ctrl|\bctrl\b)[^;]*(?:sing(?:le)?|0x10)/i],
    ['pacRefresh','PAC 刷新命令线索',/\b\w*write\w*\s*\([^;]*\bpac_?refresh(?:_?v)?\b/i],
    ['sleep','休眠调用',/\b(?:esp_(?:deep|light)_sleep_start|esp_deep_sleep|deepSleep|__WFI|LowPower\.powerDown)\s*\(/i],
    ['wake','定时唤醒设置',/\b(?:esp_sleep_enable_timer_wakeup|esp_deep_sleep_enable_timer_wakeup|setTimerWakeup)\s*\(/i],
    ['serial','串口释放',/\b(?:Serial\d*\.end|uart_driver_delete)\s*\(/],
    ['isolate','GPIO 隔离或保持',/\b(?:rtc_gpio_isolate|gpio_hold_en|gpio_deep_sleep_hold_en)\s*\(/],
    ['levels','引脚模式或输出设置',/\b(?:pinMode|digitalWrite|gpio_set_level|gpio_set_direction)\s*\(/]
   ];
   const hits=[];
   for(const [idx,line] of src.split(/\r?\n/).entries())for(const [tag,label,re] of rules){
      if(hits.length>=400)break;
      if(re.test(line))hits.push({tag,label,line:idx+1});
   }
   return {hits,timers:T.read(src),paired:hits.some(t=>t.tag==='pacSingle'&&hits.some(z=>z.tag==='pacRefresh'&&z.line>t.line&&z.line-t.line<=12)),
     limit:'仅识别单行文本线索。不能证明分支可达、地址正确、写入成功、配置已生效或固件实际进入休眠。'};
 }
 return {scan,firmware,ref};
})();
if(typeof module!=='undefined'&&module.exports)module.exports=PowerModes;
