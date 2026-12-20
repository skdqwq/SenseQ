'use strict';
// Passive current paths and unpowered IO checks. No numerical voltage is deduced from a label.
const PowerScope=(()=>{
 const bounds=typeof require==='function'?require('./reading-bounds.js'):ReadingBounds;
 const N=typeof require==='function'?require('./network.js'):Network;
 const M=typeof require==='function'?require('./margin.js'):Margin;
 const engine=typeof require==='function'?require('./engine.js'):Review;
 const finite=Number.isFinite;
 const own=(x,k)=>x!=null&&Object.hasOwn(x,k);
 const numeric=(x,k)=>{if(typeof x!=='number'||!finite(x))throw Error(k+' 需要有限数值');return x};
 const clean=x=>String(x||'').toUpperCase().replace(/[\s\-_.!#~\\]/g,'');
 function graph(c,env,refs){
  const ds=N.union(),r=ds.find;
  for(const e of c.elements)if(e.type==='R'&&e.value===0||e.type==='L'&&!e.dcr)ds.link(e.a,e.b);
  const pinsAt=new Map(),evidence=new Map(),unknown=new Map(),supply=new Map(),pad=[],paths=[],localPulls=[],nodes=new Set(c.nodes),gnd=r(c.ground);
  const note=(m,n,v)=>{if(!n)return;const k=r(n);if(!m.has(k))m.set(k,new Set());m.get(k).add(v)};
  const rail=(n,reason)=>{if(!n)return;if(!supply.has(r(n)))supply.set(r(n),n);note(evidence,n,reason)};
  const pin=(q,k)=>q.pins.find(p=>p.no===String(k))?.net;
  rail(c.ground,'参考地');
  for(const n of Object.keys(c.rails))rail(n,'指定电源');
  for(const q of c.conditions){rail(q.net,'稳压输出 '+q.id);rail(q.vin,'稳压输入 '+q.id)}
  for(const q of c.candidates)if(q.pins.some(k=>!/ (OUT|VOUT)$/i.test(k)))rail(q.net,q.pins.join(' / '));
  for(const n of Object.keys(env.sleep||{})){
    if(!nodes.has(n))throw Error('休眠条件指定了不存在的网络 '+n);
    rail(n,'指定工况');
  }
  for(const e of c.elements)if(e.type==='V'){
   if(r(e.b)===gnd)rail(e.a,'电压源 '+e.id);if(r(e.a)===gnd)rail(e.b,'电压源 '+e.id);
  }
  for(const u of c.unknown)for(const n of u.nets)note(unknown,n,u.id);
  const decoupled=new Set(c.elements.filter(e=>e.type==='C'&&(r(e.a)===gnd||r(e.b)===gnd)).map(e=>r(e.a)===gnd?r(e.b):r(e.a)));
  for(const u of c.parts)if(!u.dnp){
   for(const p of u.pins){
    if(!p.net)continue;
    note(pinsAt,p.net,u.id+'.'+p.no);
    if((u.port||decoupled.has(r(p.net)))&&/^(?:VBAT|VDD|VCC|VIN|VHOST|VSENS|VBUS|VIO|BAT|PWR|VOUT|[+]?\d+(?:[.]\d+)?V)/i.test(p.net))rail(p.net,'候选电源，接口或对地电容');
   }
   if(u.profile==='bme280'){
    const io=pin(u,6);if(!io)continue;
    rail(io,u.id+'.6 VDDIO');
    for(const [no,name] of [[2,'CSB'],[3,'SDI / SDA'],[4,'SCK / SCL'],[5,'SDO']]){
     const net=pin(u,no);if(net)pad.push({id:u.id,no:String(no),name,net,io,ioPin:'6',extra:refs.bme280.rows.abs.nums[1],basis:'bme280.abs'});
    }
   }else if(u.kind==='IC'&&!u.profile){
    const label=p=>env.roles?.[u.id]?.[p.no]||p.name;
    const terms=p=>String(label(p)||'').split(/[\/,():;|]/g).map(clean).map(n=>n.replace(/@\d+$/,'')).filter(Boolean);
    const powerPins=re=>u.pins.filter(p=>p.net&&r(p.net)!==gnd&&terms(p).some(w=>re.test(w)));
    const vio=powerPins(/^(?:VDDIO|VCCIO|IOVDD|IOVCC|VIO)\d*$/);
    const feeds=vio.length?vio:powerPins(/^(?:VDD|VCC|AVDD|DVDD|VDDA|VDDD|VCCA|VCCB|VCCQ|VDDQ|VBAT|VIN|VREGIN|VBUS|VDD3P3|3V3|33V)\d*$/);
    if(!vio.length&&!feeds.some(p=>terms(p).some(w=>/^(?:VDD|VCC|VDDA|VDD3P3|3V3|33V)\d*$/.test(w))))continue;
    if(new Set(feeds.map(p=>r(p.net))).size===1){
     const {net:io,no:ioPin}=feeds[0];rail(io,u.id+'.'+ioPin+(vio.length?' I/O':' 单一候选供电'));
     for(const p of u.pins)if(p.net&&terms(p).some(w=>/^(?:(?:I2C|SPI)\d*)?(?:SDA|SCL|SDI|SDO|SCLK?|SCK|RESETN?|RSTN?|INTN?|IRQ|ALERT|CSB?|NCS|MISO|MOSI|RXD?|TXD?|GPIO|DRDY|NRST)\d*$/.test(w))){
      pad.push({id:u.id,no:p.no,name:label(p),net:p.net,io,ioPin,extra:null,inferred:!vio.length,basis:(vio.length?'依据 I/O 供电脚名':'按唯一候选供电推测')+'，需核对所在电源域及断电容忍性'});
     }
    }
   }
  }
  for(const q of env.pads||[]){
   const u=c.parts.find(t=>t.id===q.id&&!t.dnp);
   const io=u&&pin(u,q.ioPin),net=u&&pin(u,q.pin);
   if(!io||!net)throw Error('请核对接口和电源引脚 '+q.id);
   if(u.profile==='bme280')throw Error('不能用自定义约束覆盖已核验的 BME280 上限');
   rail(io,'指定 I/O 电源');
   const idx=pad.findIndex(t=>t.id===q.id&&t.no===String(q.pin));
   if(idx>=0)pad.splice(idx,1);
   pad.push({id:q.id,no:String(q.pin),name:q.name||'I/O',net,io,ioPin:String(q.ioPin),extra:numeric(q.extra,q.id),basis:'手动约束，需核对手册'});
  }
  const resistors=[],adj=new Map();
  const edge=(edge)=>{
   const t={...edge,a:r(edge.a),b:r(edge.b)};if(t.a===t.b)return;
   resistors.push(t);
   for(const n of [t.a,t.b]){if(!adj.has(n))adj.set(n,[]);adj.get(n).push(t)}
  };
  for(const e of c.elements){
   if(e.type==='R'&&e.value>0)edge(e);
   if(e.type==='L'&&e.dcr>0)edge({...e,type:'R',value:e.dcr,dcr:undefined});
  }
  let index=0;
  for(const v of env.bias||[]){
    const n=v.net,ref=v.ref||c.ground;
    if(!nodes.has(n)||ref!==c.ground&&!nodes.has(ref)||!(numeric(v.ohms,'偏置阻值')>0))throw Error('请核对偏置支路网络及电阻值');
    const id=v.id||('bias'+ ++index);
    if(c.elements.some(z=>z.id===id)||resistors.some(q=>q.id===id))throw Error('重复偏置位号 '+id);
    edge({id,type:'R',a:n,b:ref,value:v.ohms,added:true});
  }
  function traverse(n){
    const seed=r(n),route=new Map([[seed,[]]]),queue=[seed],parts=new Map(),roots=new Map();
    for(let i=0;i<queue.length;i++){
     const here=queue[i];
     if(supply.has(here)){roots.set(here,route.get(here));continue}
     for(const e of adj.get(here)||[]){
       const t=e.a===here?e.b:e.a;
       parts.set(e.id,e);if(route.has(t))continue;
       route.set(t,route.get(here).length<64?[...route.get(here),e.id]:route.get(here));queue.push(t);
     }
    }
    return {seed,roots,parts:[...parts.values()],queue};
  }
  const cached=new Map();
  for(const p of pad){
   if(r(p.net)===r(p.io)||r(p.net)===gnd)continue;
   if(!cached.has(r(p.net)))cached.set(r(p.net),traverse(p.net));
   const t=cached.get(r(p.net));
   const ends=[...t.roots.keys()].filter(n=>n!==gnd&&n!==r(p.io));
   if(!ends.length){
    const via=t.roots.get(r(p.io));
    if(via?.length&&via.length<64&&!t.roots.has(gnd)&&t.parts.every(e=>!e.added)){
     localPulls.push({key:p.id+'.'+p.no,id:p.id,net:p.net,io:p.io,ioPin:p.ioPin,via,parts:t.parts.map(q=>q.id)});
    }
    continue;
   }
   const drivers=[...new Set(t.queue.filter(n=>!supply.has(n)).flatMap(n=>[...(unknown.get(n)||[])])).values()].filter(z=>z!==p.id);
   paths.push({p,t,ends,drivers});
  }
  return {paths,localPulls,adj,unknown,supply,evidence,pinsAt,resistors,r,gnd};
 }
 function inspect(raw,env={},refs,store=[],provided){
  if(env.sleep!=null&&(typeof env.sleep!=='object'||Array.isArray(env.sleep)))throw Error('sleep 需要以网络名为键');
  const analysis=provided||M.estimate(raw,env,refs,store),c=analysis.circuit;
  const z=graph(c,env,refs),{supply,evidence,pinsAt,resistors,r,gnd}=z;
  const run=new Map([[gnd,0]]),explicit=new Set(),sleep=new Map(),notes=[];
  for(const [a,n] of supply){
    const x=analysis.nominal.volts[n];
    const regulated=c.conditions.find(t=>r(t.net)===a);
    if(regulated&&own(analysis.invalidReg,regulated.id))continue;
    const groundedSource=c.elements.some(e=>e.type==='V'&&(r(e.a)===a&&r(e.b)===gnd||r(e.b)===a&&r(e.a)===gnd));
    if(finite(x)&&(Object.hasOwn(c.rails,n)||regulated||groundedSource||a===gnd))run.set(a,x);
  }
  for(const [n,v] of Object.entries(env.sleep||{})){
    const key=r(n);
    if(v!=null)numeric(v,'休眠电源 '+n);
    if(explicit.has(key)&&sleep.get(key)!==v||key===gnd&&v!==0)throw Error('同一导通网络的休眠条件冲突 '+n);
    if(analysis.nominal.errors.some(e=>e.code==='SHORT'&&e.members.some(m=>r(m)===key)))throw Error('存在电压短接，无法单独设定 '+n);
    explicit.add(key);sleep.set(key,v);
  }
  const tracks=env.tracking||[];
  if(!Array.isArray(tracks)||tracks.some(q=>!Array.isArray(q)||q.length<2||q.some(n=>!c.nodes.includes(n))))throw Error('tracking 应按组列出等电位的网络名');
  const rails=Object.fromEntries([...supply].map(([key,n])=>[n,{net:n,normal:run.get(key)??null,sleep:sleep.get(key)??null,declared:explicit.has(key),sources:[...evidence.get(key)||[]]}]));
  function testPin(path){
    const {p,t,ends,drivers}=path;
    const name=p.id+'.'+p.no,io=r(p.io),src=ends.map(q=>supply.get(q));
    const item={...p,key:name,src,drivers,parts:t.parts.map(q=>q.id),routes:ends.map(q=>({rail:supply.get(q),via:t.roots.get(q)})),status:'ask',reason:'确认休眠时各路电压',open:null,ceiling:null,excess:null,boundaryUA:null,ioV:null};
    item.ioV=finite(sleep.get(io))?sleep.get(io):null;
    const matching=ends.every(n=>tracks.some(a=>a.some(x=>r(x)===n)&&a.some(x=>r(x)===io)));
    if(matching&&[io,...ends].every(k=>!explicit.has(k)||sleep.get(k)===sleep.get(io))){
      item.status='ok';item.reason='按所给等电位约束排除这项工况';return item
    }
    if(!explicit.has(io)){item.reason='确认 '+p.io+' 下降时 '+src.join('、')+' 是否仍有电';return item}
    if(!finite(sleep.get(io))){item.reason='接口供电处于高阻或未知，不能用 0 V 代替';return item}
    if([...t.roots.keys()].some(n=>n!==gnd&&!finite(sleep.get(n)))){item.reason='仍需确认支路另一端的休眠电压';return item}
    const fixed=Object.fromEntries([...t.roots.keys()].map(n=>[n,n===gnd?0:sleep.get(n)]));
    const trial={ground:gnd,rails:fixed,elements:t.parts};
    const solved=N.solve(trial);
    if(solved.errors.length||!finite(solved.volts[t.seed])){item.reason='未确定接口的直流等效电压';return item}
    item.open=solved.volts[t.seed];
    if(!finite(p.extra)){item.reason='发现跨域支路，芯片掉电容忍规格未知';return item}
    item.ceiling=item.ioV+p.extra;item.excess=item.open-item.ceiling;
    if(!t.roots.has(t.seed)){
      const atLimit=N.solve(trial,{rails:{[t.seed]:item.ceiling}});
      if(!atLimit.errors.length&&finite(atLimit.railCurrent[t.seed]))item.boundaryUA=Math.max(0,-1e6*atLimit.railCurrent[t.seed]);
    }
    item.status=item.excess>1e-8?'risk':'ok';
    item.reason=item.status==='risk'?'开路电位高于接口上限，需复核掉电时的外部驱动':'给定工况下未见上拉超过上限';
    if(drivers.length){item.reason+='。存在未建模驱动，先核对模式';item.status='ask'}
    return item;
  }
  const pads=z.paths.map(testPin);
  const passive=pathsAndMeasurements(c,z,run,sleep,env,notes);
  const specialized=c.format==='JLCEDA'?engine.audit(raw,{rails:c.rails,overrides:env.overrides||{}},refs,store).reports.filter(v=>/(?:-cap-(?:输入|输出)|-addr|-i2c|-strap)$/.test(v.id)&&c.parts.some(t=>t.profile&&v.id.startsWith(t.id+'-'))):[];
  const matrix={rails,pads,localPulls:z.localPulls,passive,notes,specialized,activePins:pads.length,knownIC:c.parts.filter(q=>q.profile).length};
  return {analysis,power:matrix};
 }

 // Partition on fixed rails so two independent leakage paths sharing a battery
 // are never merged. A resistor ending at an unsolved port is not a load.
 function pathsAndMeasurements(c,z,run,sleep,env,notes){
   const {r,gnd,resistors,supply,pinsAt,unknown}=z,declared=new Set(sleep.keys()),fixed=new Map([[gnd,0]]);
   for(const key of supply.keys()){
    if(declared.has(key)){if(finite(sleep.get(key)))fixed.set(key,sleep.get(key))}
    else if(finite(run.get(key)))fixed.set(key,run.get(key));
   }
   if([...fixed.keys()].some(a=>a!==gnd&&!declared.has(a)))notes.push('未单列休眠值的电源仅按常态电压试算无源支路，不能据此断定掉电状态。');
   const edges=new Map(resistors.map(q=>[q.id,q]));
   const circuit={ground:gnd,rails:Object.fromEntries(fixed),elements:resistors};
   const result=N.solve(circuit),branches=[];
   const tips=new Set(),loads=new Map();
   for(const group of result.groups){
     if(!group.solved||group.anchors.length<2)continue;
     const sides=new Map(),flows=[],suspects=new Set(),tapNets=new Set();
     for(const id of group.elements){
       const e=edges.get(id),d=result.currents[id];
       if(!e||!d||Math.abs(d.i)<1e-14)continue;
       const u=d.i>0?e.a:e.b,v=d.i>0?e.b:e.a,ma=Math.abs(d.i)*1e6;
       flows.push({id,from:u,to:v,ohms:e.value,ua:ma,drop:Math.abs(d.vr),added:!!e.added,forward:d.i>0});
       for(const [n,sign] of [[u,1],[v,-1]]){
         if(fixed.has(n))sides.set(n,(sides.get(n)||0)+sign*ma);
         else{
          tapNets.add(n);
          for(const t of unknown.get(n)||[])suspects.add(t);
          for(const t of pinsAt.get(n)||[])if(!edges.has(t.split('.')[0]))tips.add(t);
         }
       }
     }
     for(const [n,ua] of sides){
       if(!(ua>1e-7))continue;
       const rail=supply.get(n)||n;
       const sinks=[...sides].filter(([,x])=>x< -1e-7).map(([k])=>supply.get(k)||k);
       const key=rail+' / '+flows.map(t=>t.id).sort().join(' + ');
       const taps=[...tapNets].map(m=>({net:m,voltage:result.volts[m],pins:[...(pinsAt.get(m)||[])].filter(k=>!edges.has(k.split('.')[0]))}));
       let flow=flows.find(v=>v.from===n),series=[],next=n;const seen=new Set();
       while(flow&&!seen.has(flow.id)){
        seen.add(flow.id);series.push(flow.id);next=flow.to;const options=flows.filter(v=>v.from===next);
        flow=options.length===1?options[0]:null;
       }
       const ordered=series.length===flows.length?series:flows.map(t=>t.id);
       const bias=flows.filter(v=>v.added).map(q=>q.id);
       const branch={key,rail,sinks,ua,flows,via:ordered,taps,bias,affected:[...suspects],estimate:true,exclusive:[...sides.values()].filter(t=>t>1e-7).length===1,series:series.length===flows.length};
       branch.allDeclared=group.anchors.every(a=>a===gnd||declared.has(a));
       branch.hidden=group.elements.length!==flows.length;
       branches.push(branch);
       if(!loads.has(rail))loads.set(rail,0);
       loads.set(rail,loads.get(rail)+ua);
     }
   }
   branches.sort((a,b)=>b.ua-a.ua);
   const meter=env.meterNet||[...loads.keys()].sort((a,b)=>loads.get(b)-loads.get(a))[0]||[...fixed.keys()].filter(n=>n!==gnd).map(n=>supply.get(n))[0]||'';
   if(meter&&!supply.has(r(meter)))throw Error('测量的电源未指定 '+meter);
   const selected=meter?supply.get(r(meter)):'';
   const sub=branches.filter(t=>t.rail===selected),canSelect=selected&&fixed.has(r(selected)),ua=canSelect?loads.get(selected)||0:null;
   const get=(key,def=null)=>{
    const x=env[key];if(x==null||x==='')return def;
    if(numeric(x,key)<0)throw Error(key+' 不能为负值');
    return x;
   };
   const measured=get('measuredUA'),budget=get('budgetUA'),test=get('repeatUA'),error=get('errorUA',2);
   const predictedFor=sub.find(t=>t.key===env.branchTest)||(!env.branchTest?sub[0]:null);
   const delta=measured!=null&&test!=null?measured-test:null;
   const expected=predictedFor?.exclusive?predictedFor.ua:null;
   const changeError=2*error;
   function verdict(a,b,expected,tol){
    if(!finite(expected)||expected<=tol)return 'uncertain';
    if(bounds.direction(a,b,tol,0)===0)return 'unchanged';
    return bounds.sign(a,-b,-expected,-tol)<=0&&bounds.sign(a,-b,-expected,tol)>=0?'consistent':'different';
   }
   const decision=!finite(delta)?'pending':verdict(measured,test,expected,changeError);
   if(env.branchTest&&!predictedFor)notes.push('此前选择的支路已改变，未将记录套到新的候选。');
   if(sub.some(t=>t.affected.length))notes.push('存在未建模的器件端口，按高阻近似的电流可能被外部负载改变。');
   if(ua!=null&&measured!=null&&bounds.sign(ua,-measured,-error)>0)notes.push('被动支路估算大于实测，应先检查测量边界、阻值、贴装和电源状态。');
   const memory=env.experiments??[];
   if(!Array.isArray(memory)||memory.length>500)throw Error('experiments 应为不超过 500 组的复测记录');
   const history=memory.map(t=>{
     const b=sub.find(q=>q.key===t.branch);
     // Legacy experiments stored an explicit tolerance for the whole change.
     const d=numeric(t.before,'复测前')-numeric(t.after,'复测后'),tol=t.error==null?changeError:numeric(t.error,'复测容差');
     if(t.before<0||t.after<0||tol<0)throw Error('测量值和容差不能为负');
     const decision=verdict(t.before,t.after,b?.exclusive?b.ua:null,tol);
     return {...t,delta:d,decision};
   });
   const done=new Set(history.filter(x=>['consistent','unchanged'].includes(x.decision)).map(x=>x.branch));
   if(predictedFor&&['consistent','unchanged'].includes(decision))done.add(predictedFor.key);
   const next=sub.find(t=>t.exclusive&&!done.has(t.key)&&t.ua>changeError);
   return {branches,byRail:Object.fromEntries(loads),meter:selected,mode:explicitMode(),ua,measured,budget,error,changeError,test,delta,expected,decision,history,
    predictedFor:predictedFor?.key??null,next:next?.key??null,
    balance:ua!=null&&measured!=null?measured-ua:null,overshoot:budget!=null&&measured!=null?measured-budget:null,
    unknownNodes:result.unknown.slice(0,80),ignored:c.unknown.map(t=>t.id),includedBias:(env.bias||[]).length};
   function explicitMode(){return canSelect?declared.has(r(selected))?'declared':'normal':'unknown'}
 }
 return {inspect,graph};
})();
if(typeof module!=='undefined'&&module.exports)module.exports=PowerScope;
