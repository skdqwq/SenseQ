'use strict';
// Directed reachability of control signals. No transistor current is inferred.
// All search keys describe terminal *roles*. Board names, net names, reference
// designators and a specific IC's pin numbers are deliberately absent here.
const Pathfinder=(()=>{
 const bounds=typeof require==='function'?require('./reading-bounds.js'):ReadingBounds;
 const words=p=>String(p.name||'').toUpperCase().split(/[\/|,:; ()]+/).map(s=>s.replace(/[_\-!#~\\]/g,'')).filter(Boolean);
 const match=(p,rx)=>words(p).some(k=>rx.test(k));
 const pwr=/^(?:VCC[A-Z]?|VDD[A-Z]?|VDDA?3P3(?:RTC|CPU)?|VCC3V3|VDD33|VCC33|3\.?3V|3V3|VIO|VDDIO|VCCIO|IOVDD|IOVCC|VREGIN|REGIN|VIN|IN|AVDD|DVDD|VBUS|VBAT)$/;
 const external=/^(?:VBUS|VREGIN|REGIN|VIN|VBAT)$/;
 const io=/^(?:VIO|IOVCC|IOVDD|VDDIO|VCCIO)$/;
 const control=/^(?:ENA?|ENABLE|SHDN|SHUTDOWN|PWRON|PWREN|ONOFF|CE|STBY|SLEEP|OE)$/;
 const out=/^(?:(?:U(?:ART)?[0-9]*)?TXD?\d*|DOUT\d*|SDO\d*)$/;
 const into=/^(?:(?:U(?:ART)?[0-9]*)?RXD?\d*|DIN\d*|SDI\d*)$/;
 const uniq=xs=>[...new Set(xs)];
 function discover(c,env={}){
   const passive=new Map(),forward=new Map(),active=new Map(),controllers=new Map(),devices=[],feedback=new Map();
   const targets=new Map(),drive=[],notes=[],roles=env.roles||{},gnd=c.ground;
   const norm=(q,p)=>{const name=roles[q.id]?.[p.no];return name?{...p,name:String(name)}:p};
   const add=(map,x,value)=>{if(!x)return;if(!map.has(x))map.set(x,[]);map.get(x).push(value)};
   const hop=(map,a,b,id,kind,detail='')=>{if(!a||!b||a===b||a===gnd||b===gnd)return;add(map,a,{from:a,to:b,id,kind,detail})};
   const barriers=new Set([gnd,...Object.keys(c.rails)]);
   for(const e of c.elements)if(e.type==='R'||e.type==='L'){
     const ohms=e.type==='R'?e.value:e.dcr||0;
     hop(passive,e.a,e.b,e.id,'R',ohms);hop(passive,e.b,e.a,e.id,'R',ohms);
   }
   for(const u of c.parts){
    if(u.dnp)continue;
    const pins=u.pins.filter(t=>t.net).map(p=>norm(u,p));
    const terminal=rx=>pins.find(t=>match(t,rx))?.net;
    const anode=terminal(/^(?:A|ANODE)$/),cathode=terminal(/^(?:K|C|CATHODE)$/);
    if(pins.length===2&&anode&&cathode){
      hop(forward,anode,cathode,u.id,'D','A → K，方向由引脚名识别');continue;
    }
    const gate=terminal(/^(?:G|GATE)$/),drain=terminal(/^(?:D|DRAIN)$/),source=terminal(/^(?:S|SOURCE)$/);
    if(gate&&drain&&source){
      if(source!==gnd)barriers.add(source);
      hop(active,gate,drain,u.id,'FET','G → D 控制关系，需核对极性与门限');
      continue;
    }
    if(pins.length<2||u.port||['R','C','L'].includes(u.kind))continue;
    const by=re=>uniq(pins.filter(t=>match(t,re)).map(t=>t.net).filter(n=>n!==gnd));
    const all=by(pwr),externalRails=by(external),vio=by(io),power=vio.length?vio:all;
    if(!all.length)continue;
    for(const n of all)barriers.add(n);
    const entry=externalRails.length?externalRails:power;
    const device={id:u.id,name:u.mpn||u.value||'',power,all,entry};
    devices.push(device);
    for(const p of pins){
     const term={id:u.id,no:p.no,net:p.net,name:p.name};
     if(match(p,control))add(controllers,p.net,term);
     if(match(p,out))drive.push({...term,device});
     if(match(p,into))add(targets,p.net,{...term,device});
    }
    const en=by(control),outputs=by(/^(?:VOUT|OUT|SW|SWOUT|LX)$/);
    for(const o of outputs){
     for(const a of en)hop(feedback,a,o,u.id,'EN','使能 → 输出，需核对器件功能');
     for(const a of entry)hop(feedback,a,o,u.id,'SUP','输入 → 输出，仅追踪供电关系');
    }
   }
   const cached=new Map();
   function search(start,kind,limit=12){
    const cacheKey=kind+'\u0000'+start;
    if(cached.has(cacheKey))return cached.get(cacheKey);
    const q=[{n:start,path:[]}],seen=new Set([start]),hits=[];
    let truncated=false;
    for(let i=0;i<q.length;i++){
      if(i>=360){truncated=true;break}
      const {n,path}=q[i];
      if(kind==='signal'&&targets.has(n))for(const t of targets.get(n))hits.push({t,path});
      if(kind==='drive'&&controllers.has(n))for(const t of controllers.get(n))hits.push({t,path});
      if(kind==='feedback'&&path.length)hits.push({t:{net:n},path});
      if(path.length>=limit){truncated=true;continue}
      if(n!==start&&barriers.has(n)&&kind!=='feedback')continue;
      const next=[...(passive.get(n)||[])];
      if(kind==='drive')next.push(...forward.get(n)||[],...active.get(n)||[]);
      if(kind==='feedback')next.push(...feedback.get(n)||[]);
      for(const e of next){
        if(kind==='feedback'&&e.kind==='R'&&e.detail>1)continue;
        if(seen.has(e.to))continue;
        seen.add(e.to);q.push({n:e.to,path:[...path,e]});
      }
    }
    if(truncated&&!notes.length)notes.push('部分网络超出搜索深度或节点预算，不排除更远的控制路径。');
    cached.set(cacheKey,hits);return hits;
   }
   const found=[],seenPairs=new Set();
   const linked=(a,b)=>a===b||((env.tracking||[]).some(k=>k.includes(a)&&k.includes(b)));
   const electricallyCommon=(a,b)=>{
     if(linked(a,b))return true;
     const todo=[a],seen=new Set(todo);
     for(let i=0;i<todo.length;i++)for(const e of passive.get(todo[i])||[]){
      if(e.detail!==0||seen.has(e.to))continue;
      if(linked(e.to,b))return true;
      seen.add(e.to);todo.push(e.to);
     }
     return false;
   };
   for(const d of drive){
    for(const {t,path} of search(d.net,'signal',7)){
     if(t.id===d.id||!t.device.power.length||!d.device.power.length)continue;
     if(t.device.power.some(a=>d.device.power.some(b=>electricallyCommon(a,b))))continue;
     const pair=JSON.stringify([d.id,d.no,t.id,t.no]);
     if(seenPairs.has(pair))continue;
     seenPairs.add(pair);
     const routes=[];
     for(const rail of t.device.entry){
       for(const x of search(rail,'drive')){
         if(x.t.id===t.id||!x.path.length)continue;
         const chain=search(x.t.net,'feedback').find(y=>d.device.power.includes(y.t.net));
         routes.push({rail,enable:x.t,path:x.path,feedback:chain?.path||[]});
       }
     }
     routes.sort((a,b)=>Number(!!b.feedback.length)-Number(!!a.feedback.length)||a.path.length-b.path.length);
     const best=routes[0],rail=best?.rail||t.device.entry[0];
     const sameDrive=!!env.inactiveOutputs?.includes(d.id+'.'+d.no);
     const state=sameDrive?'inactive':best?.feedback.length?'loop':best?'control':'bridge';
     const source=d.device.power[0],sink=t.device.power[0];
     const hint=state==='loop'?'跨域信号与本机供电使能形成候选回路':state==='control'?'对端供电可能影响另一颗芯片的使能':state==='inactive'?'指定工况中发送端不输出高电平':'跨电源域收发连接';
     found.push({key:d.id+'.'+d.no+' → '+t.id+'.'+t.no,tx:d,rx:t,path,source,sink,rail,state,hint,best:best||null,alternatives:routes.length,
       ambiguous:d.device.power.length>1||t.device.power.length>1||t.device.entry.length>1,
       assumption:'需要确认发送端是否仍为高电平、接收端是否允许断电输入以及芯片内部是否存在回流通道。控制关系不代表有直流通路。'});
    }
   }
   const ranks={loop:0,control:1,bridge:2,inactive:3};
   found.sort((a,b)=>ranks[a.state]-ranks[b.state]||a.key.localeCompare(b.key));
   return {candidates:found,notes,devices:devices.length,senders:drive.length,identifiedPower:[...barriers].filter(n=>n!==gnd)};
 }
 function assess(item,values={}){
   const read=(k,d=null)=>{let x=values[k];if(x==null||x==='')return d;if(typeof x!=='number'||!Number.isFinite(x)||x<0)throw Error(k+' 需要非负数');return x};
   const u0=read('u0'),u1=read('u1'),i0=read('i0'),i1=read('i1'),dv=read('dv',.1),di=read('di',2);
   const du=u0==null||u1==null?null:u0-u1,delta=i0==null||i1==null?null:i0-i1;
   if(!item)return {state:'none',delta,du,text:'没有已辨识的发送和接收路径。'};
   const pin=item.tx.id+'.'+item.tx.no;
   const next=item.best?.enable?.net;
   const result=(state,text)=>({state,delta,du,text});
   if(item.state==='inactive')return result('excluded','发送端已确认不驱动高电平，优先排查其他持续供电路径。');
   if(u0==null)return result('measure','在外部供电断开的目标工况下，记录 '+item.rail+' 对地电压与同一测量边界的整板电流。');
   if(u0<=dv)return result('low','当前 '+item.rail+' 没有明显残压，不支持该电源维持在高位的猜测。复核其他供电路径和休眠状态。');
   if(u1==null)return result('release','存在可分辨的残压。确认设备允许后，仅改变 '+pin+' 的输出使能，复测 '+item.rail+' 和整板电流。');
   if(bounds.sign(u0,-u1,-dv)<=0)return result('unchanged','残压没有明显降低。暂不支持该发送端是维持 '+item.rail+' 的主因，核对其他输入及外接设备。');
   if(delta==null)return result('partial','残压下降。还需同一供电、同一休眠阶段的前后电流，才能判断对整板的影响。');
   if(bounds.sign(i0,-i1,-di)<=0)return result('unexplained','残压下降，整板电流没有明显降低。这条路径未解释主要耗电。'+(next?'下一步核实 '+next+' 及其他使能源。':'核对外围器件工作模式。'));
   if(values.oneChange!==true)return result('combined','电压、电流均降低，但未确认只改变一个条件。只能说明这组操作有效，无法归因到单个引脚。');
   return result('supports','两项变化均超过给定分辨阈值，支持该输出参与耗电。恢复原状态复测以确认可重复性。芯片内部路径仍需手册或实物证据。');
 }
 return {discover,assess};
})();
if(typeof module!=='undefined'&&module.exports)module.exports=Pathfinder;
