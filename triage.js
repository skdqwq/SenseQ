'use strict';
// Shared by the CLI and offline page. Ranking is an explicit order of checks,
// never an estimated probability. Differential trials are independent.
const Triage=(()=>{
 const node=typeof require==='function',probe=node?require('./probe.js'):Probe,clock=node?require('./timing.js'):Timing,waves=node?require('./current.js'):CurrentLog;
 const finite=Number.isFinite,fmt=(v,d=3)=>finite(v)?String(+v.toFixed(d)):'—';
 const unit=(v,s,d=3)=>finite(v)?fmt(v,d)+' '+s:'待补充',V=v=>unit(v,'V',4),UA=v=>unit(v,'µA',2);
 const key=(...xs)=>JSON.stringify(xs),pin=t=>t.id+'.'+t.no,unique=a=>[...new Set(a.filter(Boolean))];
 const labels={ready:'待测',support:'变化支持',lower:'本轮暂缓',uncertain:'需要复核',mixed:'无法归因',voltage:'已测电压',warning:'优先复核',record:'仅记录',idle:'未纳入',changed:'条件已变',stale:'已被更新',simulated:'仅演练',opposite:'变化相反'};
 // Compact change detection only. Never treated as authentication of evidence.
 const {fingerprint}=node?require('./network.js'):Network;
 const bounds=node?require('./reading-bounds.js'):ReadingBounds;
 const pre=node?require('./preflight.js'):Preflight;
 const bench=node?require('./bench.js'):Bench;
 const budgetCheck=bounds.budget;
 function scope(result,env){
   const e={...env};
   for(const k of ['instrument','measuredUA','repeatUA','experiments','errorUA','errorV','budgetUA','branchTest','meterMOhm','thresholdUA','dividerTrials','powerOffChecks','standbyPlans','indicatorPlans','isolation','resistorTrial'])delete e[k];
   for(const k of Object.keys(e))if(e[k]&&typeof e[k]==='object'&&!Object.keys(e[k]).length)delete e[k];
   const {parts,elements,ground}=result.analysis.circuit;
   return fingerprint([parts,elements,ground,e]);
 }
 function make(r,env,options){
   const c=r.analysis.circuit,p=r.power.passive,plans=[],seen=new Set(),g=c.ground,addr=new Map();
   const sheet=(net)=>addr.get(net)||[];
   for(const u of c.parts.filter(q=>!q.dnp))for(const t of u.pins)if(t.net){
    if(!addr.has(t.net))addr.set(t.net,[]);
    addr.get(t.net).push({id:u.id,no:t.no,name:t.name,net:t.net,kind:u.kind,port:u.port});
   }
   const physical=n=>{const a=sheet(n);const s=a.find(t=>t.port)||a.find(t=>t.kind==='R'||t.kind==='C')||a[0];return s?pin(s):n};
   const add=(kind,id,priority,body)=>{
     const k=key(kind,id);if(seen.has(k))return;seen.add(k);
     plans.push({kind,key:k,priority,...body,points:unique(body.points||[]),nets:unique(body.nets||[]),path:body.path||[]});
   };
   const log=options.log,fw=options.fw,w=log?.report;
   const danger=r.analysis.gates.filter(t=>t.status==='danger');
   const problems=r.analysis.nominal.errors.filter(e=>e.code==='SHORT');
   for(const t of danger)add('limit',t.id,0,{
     title:'先复核 '+t.id+' 的工作电压',label:'绝对上限',points:[physical(t.net)],nets:[t.net,t.ref],path:t.path,
     why:t.net+' 标称值 '+V(t.nominal)+'，资料给出的上限为 '+V(t.abs)+'。请核实输入条件和器件型号。',
     test:'先在断电设计资料中核对 '+t.net+' 和参考端 '+t.ref+'，确认安全前暂停带电试验。',
     expected:'核对分压、供电和手册限制，修正网表或工况后重新计算。',action:'review'
   });
   for(const t of problems.slice(0,8))add('limit',t.members,0,{
    title:'先核对电源冲突',label:'电源约束',nets:t.members,points:t.members.slice(0,2).map(physical),why:t.reason,
    test:'先核实电压源、零欧电阻与地线的连接及输入条件，不进行通电对照。',expected:'消除冲突后重新计算。',action:'review'
   });
   if(w){
    if(log.sync){
      const sync=node?require('./logic.js'):SyncTrace;
      sync.check(log,c);
      const a=sync.describe(log);
      add('sync',fingerprint([log.sync,log.window,w.threshold]),3.5,{
       title:a.title,label:'同步引脚',points:a.points,nets:a.nets,why:a.why,test:a.test,expected:a.expected,action:'wave',simulation:!!log.synthetic
      });
    }
    const matched=fw?.synthetic&&!log.synthetic?[]:clock.match(w,fw),m=matched[0],simulation=!!log.synthetic;
    const focus=(node?require('./bursts.js'):BurstCharge).lead(w.bursts),start=log.window?.from||0;
    const right=focus?' 可先对照原文件 '+unit(start+focus.from,'s')+' 至 '+unit(start+focus.to,'s')+' 的同步记录。':'';
    const signal='平均 '+UA(w.mean)+'，低电流段 '+UA(w.base)+'，活动额外贡献 '+UA(w.excess)+'。';
    if(w.kind==='review'||w.points<10||w.edge)add('quality',fingerprint(w),2,{
      title:'先复核采样窗口',label:'采样质量',points:[log.title],why:signal+(w.warnings[0]||'样本不足或高电流段被截断。')+right,
      test:'检查采样频率、正负方向和窗口边界，让峰值完整落在记录内。',expected:'重新导入足够长的完整记录，再比较改善幅度。',action:'wave',simulation
    });
    else if(w.kind==='periodic'||w.kind==='pulse'||(w.regular&&finite(p.budget)&&w.excess>p.budget)){
     add('wave',fingerprint([w,matched]),4,{
      title:m?'对照源文件第 '+m.line+' 行的定时唤醒':w.period?'先查每 '+fmt(w.period,4)+' s 的活动':'先定位高电流段',
      label:'周期与活动',points:[log.title,m&&fw.name],path:[unit(w.period,'s'),m&&('L'+m.line)].filter(Boolean),
      why:signal+(m?'波形间隔 '+unit(w.period,'s')+'，源码定时 '+unit(m.seconds,'s')+'。时间接近只能作为线索。':'先把波峰时间与外设和唤醒日志对齐。')+right,
      test:'保持测量位置和窗口一致，只调整一个允许改变的唤醒条件，导入对照 CSV。',
      expected:'比较峰值间隔、低电流段和加权均值。确认系统仍完成规定的工作。',matches:matched,simulation,action:'wave',wave:w.kind
     });
    }
   }
   const groups=new Map();
   for(const t of r.power.pads){
     if(t.status==='ok')continue;
     const k=key(t.id,t.io,t.src.slice().sort());
     if(!groups.has(k))groups.set(k,[]);groups.get(k).push(t);
   }
   for(const [group,pads] of groups){
     const pins=pads.slice().sort((a,b)=>Number(b.status==='risk')-Number(a.status==='risk'));
     const t=pins[0],io=t.id+'.'+t.ioPin,identified=finite(t.extra),known=t.status==='risk';
     const live=finite(t.open)&&finite(t.ioV)&&t.open>t.ioV;
     const rail=t.src.join('、'),leads=unique(pins.flatMap(v=>v.parts)),signals=pins.map(v=>v.net).join('、');
     const points=[...pins.map(v=>v.key),io,...leads.map(id=>{
       const s=t.src.flatMap(sheet).find(q=>q.id===id);return s?pin(s):id;
     })];
     add('pad',group,known?1:identified?13:live?15:45,{
       title:'核对 '+signals+' 与 '+t.io+' 的电压差',label:known?'接口上限':identified?'跨域上拉':'待查接口规格',
       why:(leads.length?leads.join('、')+' 连接到 ':'信号连接到 ')+rail+'。'+(known?'开路估算 '+V(t.open)+'，当前工况接口上限 '+V(t.ceiling)+'。':t.reason+'。')+(t.inferred?'按单一供电脚推测，需先确认供电分组。':''),
       test:known?'先核对 '+io+' 与上拉电源。避免复现越限工况，优先使用已有记录或受保护的安全测量。':
        '核对休眠时 '+io+' 的实际电位，并记录 '+pins.map(q=>q.key).join('、')+' 同时对 '+g+' 的读数。',
       expected:identified?'逐脚比较信号电压减供电电压与 '+V(t.extra)+'。开路估算不能代替实际注入电流。':'查掉电容忍性、I/O 供电组和引脚允许范围。规格未知时只记录电位差。',
       points,nets:[...t.src,...pins.map(v=>v.net),t.io],path:[rail,leads.join(' / '),signals,io+' '+t.io].filter(Boolean),
       channels:pins.map(q=>({key:q.key,net:q.net,name:q.name,extra:q.extra,io:q.id+'.'+q.ioPin,via:q.parts,reason:q.reason,open:q.open,limit:q.ceiling})),
       qualified:known,action:'pad'
     });
   }
   for(const t of r.trace.candidates){
     if(t.state==='inactive')continue;
     const railState=r.power.rails[t.rail];
     if(railState?.declared&&finite(railState.sleep)&&railState.sleep>0)continue;
     const from=pin(t.tx),to=pin(t.rx),paths=t.path.map(a=>a.id),back=t.best?.enable;
     const point=sheet(t.rail).find(q=>q.id===t.rx.id);
     const via=point?pin(point):physical(t.rail);
     add('trace',t.key,t.state==='loop'?8:t.state==='control'?31:42,{
      label:t.state==='loop'?'供电使能回路':t.state==='control'?'使能关联':'收发跨域',title:'测 '+t.rail+' 是否还有残压',
      why:from+' 经 '+(paths.join('、')||'直接连线')+' 到 '+to+'。'+t.hint+'。'+(t.ambiguous?'有多个供电网络，先核实供电组。':''),
      test:'确认 '+t.rail+' 在目标模式下应断电，测 '+via+' 对 '+g+' 的电压。若有残压且器件允许，再只释放 '+from+'，复测残压与整板电流。',
      expected:'残压和电流同时下降才支持该发送端参与耗电。'+(back?'若仅残压下降，再核对 '+back.net+' 的其他使能源。':'内部通路仍需器件资料证实。'),
      points:[via,from,to,back&&pin(back)],nets:[t.rail,t.tx.net,t.rx.net,t.source,t.sink,back?.net],path:[from,...paths,to,t.rail,back?.net].filter(Boolean),
      rail:t.rail,signal:t.key,sourcePin:from,target:via,action:'trace'
     });
   }

   for(const q of r.trace.modes.pins){
     const prof=!!q.profile,a=q.id+'.'+q.pin,b=prof?q.id+'.'+q.modePin:null;
     const pair=prof&&fw?.paired;
     add('mode',a,prof?9:40,{
      title:'确认 '+q.id+' 是否真的进入低功耗模式',label:prof?'器件模式':'固定控制脚',points:[a,b,...(q.neighbors||[])],
      nets:[q.net,q.modeNet],path:[q.net,a,q.label,b].filter(Boolean),
      why:a+' 的 '+q.label+' 与 '+q.net+' 同网，不能独立拉低。'+(pair?'源码有单次转换和刷新写入线索，尚未证实执行。':''),
      test:(prof?'核对 '+b+'（'+q.modeNet+'）的电平，读取控制寄存器和实际采样模式。':'核对使能极性、供电电压及休眠前后的状态。')+'不要强拉已接电源的引脚。',
      expected:'只改变手册允许的一项模式设置，在同一工作阶段复测电流，并验证唤醒功能。',modeNet:q.modeNet,profile:q.profile,action:'mode'
     });
   }
   for(const q of r.trace.modes.controls){
     const at=q.id+'.'+q.pin;
     add('control',at,43,{
      title:'核对 '+at+' 的默认电平',label:'使能输入',points:[at,...q.from,...q.to],
      nets:[q.net,q.output],path:[q.net,at,q.output,...q.to],
      why:q.net+' 没有识别出确定的外部上下拉，输出关联使能脚。',
      test:'在复位和休眠两个阶段对照 '+q.net+' 与 '+q.output+' 的电平，核对上游内部偏置与逻辑极性。',
      expected:'确认控制条件后，只改变一个软件配置，再比较整板电流。',action:'mode'
     });
   }
   for(const b of p.branches){
      const same=b.rail===p.meter,explicit=same&&!!env.meterNet&&b.allDeclared;
      const pick=probe.choose(c,b,env.meterMOhm??10);
      if(!pick)continue;
      const net=pick.from+' → '+pick.to;
      const reg=c.conditions.some(t=>t.net===b.rail&&b.via.some(id=>t.top===id||t.bottom===id))||b.taps.some(t=>sheet(t.net).some(s=>/^FB\d*$/i.test(s.name)));
      const model=pick.model;
      const physical=same&&explicit&&b.exclusive&&!!model&&!reg;
      const weight=physical&&b.ua>2*p.error?12:same?23:36;
      add('branch',b.key,weight,{
       title:'测 '+pick.id+' 两端的压降',label:b.bias.length?'GPIO 偏置':reg?'反馈分压':'常供电支路',
       why:b.rail+' 侧估算 '+UA(b.ua)+'。'+(b.bias.length?'依赖 '+b.bias.join('、')+' 的等效偏置。':'')+
        (!b.allDeclared?'休眠电压未完整确认。':'')+(b.affected.length?'未建模负载按高阻处理。':'')+(!same?'该支路位于另一路电源，不能直接抵扣整板差额。':''),
       test:'用合适的浮地电压表，正端接 '+pick.red+'，负端接 '+pick.black+'（'+net+'）。'+(reg?'涉及反馈网络，不断开支路。':'先记录压降，复测总电流前撤去电压表。'),
       expected:model?'按 '+fmt(pick.inputMOhm)+' MΩ 输入，预计 '+V(model.expectedV)+'。'+(model.deflectionPct>1?'仪表使压降降低约 '+fmt(model.deflectionPct,2)+'%。':'')+'偏差大时先查阻值、供电和外部负载。':pick.reason,
       points:[pick.red,pick.black,...b.taps.flatMap(t=>t.pins)],nets:[b.rail,pick.from,pick.to,...b.sinks],path:[b.rail,...b.via,...b.sinks],
       estimateUA:b.ua,qualified:physical,rail:b.rail,probe:pick,feedback:reg,branch:b.key,action:'branch'
      });
   }
   for(const q of r.preflight?.checks||[])if(q.kind==='supply'&&['insufficient','conditional'].includes(q.status)){
     add('limit',['supply',q.points,q.sourceV,q.outputV,q.minSupplyMA,q.extraMA,q.efficiencyPct,q.comparison?.sourceV],0,{action:'design',label:q.status==='conditional'?'效率假设下超额定':'条件供电能力',title:'先复核 '+q.id+' 的触点额定电流',
       why:q.text,points:q.points,path:[q.parts[0],...q.routes[0],q.parts[1],...q.routes[1],q.parts[2],...q.routes[3],q.parts[3]],supply:q,test:'核对触点手册、实际电池范围和充放电两向峰值。调整设计前不要带载试验。',
       expected:'检查转换效率、瞬态、并联供电和其他负载。配置中的角色与供电条件需人工确认。'});
   }
   for(const b of r.preflight?.batteries||[]){
     if(!b.short&&p.branches.some(q=>q.allDeclared&&[b.a,b.b].includes(q.rail)&&q.via.includes(b.via[0])&&q.via.includes(b.via.at(-1))))continue;
     const loc=b.taps?.flatMap(t=>t.pins)||[],lead=b.probe;
     const unknown=b.uncertain||b.short;
     add(b.short?'limit':'battery',[b.id,b.a,b.b],b.short?0:env.meterNet?38:11,{
       title:b.short?'先排查 '+b.id+' 两端直通':'核对 '+b.id+' 两端的常接电阻通路',label:b.short?'断电检查':'电池端复核',
       points:[b.pa,b.pb,lead?.red,lead?.black,...loc],nets:b.path.filter((n,i)=>i%2===0),path:[b.a,...b.via,b.b],
       why:pre.describe(b),action:unknown?'design':'battery',battery:b.id,
       test:b.short?'断开电源，核对网表、实物装配和连接器方向，确认前禁止接电。':'在图上核对 '+b.via.join('、')+' 是否都装配。'+(loc.length?'查 '+loc.join('、')+' 在掉电时的输入状态。':''),
       expected:unknown?'确认网络与额定值后再计算。':'计算仅包含电阻，其他引脚按高阻。核实电池端极性与实际电压，不能直接当作整机电流。'
     });
   }
   if(!plans.length){
    const candidate=Object.keys(r.power.rails).find(n=>n!==g);
    const point=p.meter||candidate,entered=finite(p.measured)&&!options.sim&&!options.lab;
    add('setup','meter',90,{label:'补充条件',title:entered?env.meterNet?'核实 '+env.meterNet+' 的工作状态':'核对这笔电流的测量位置':point?'先确认 '+point+' 的实测电流':'先确定电流测量位置',
     why:'现有连接与条件下，未命中已支持的高优先级假设。仍可能有芯片内部耗电、固件活动或未识别的外接负载。',
     test:entered?'基准已有 '+UA(p.measured)+'。请核实供电端、参考端和该阶段电压。若电流不稳，先看活动周期。':'补充休眠电源状态、目标和实测电流，再导入覆盖多个工作周期的电流 CSV。',expected:'检查低电流段与活动额外贡献，决定先查持续负载还是周期活动。',
     points:point?[physical(point)]:[],nets:[point],action:'config'});
   }
   return plans.sort((a,b)=>a.priority-b.priority||(b.estimateUA||0)-(a.estimateUA||0)||a.key.localeCompare(b.key,'en'));
 }
 function validRecord(v){
    if(!v||typeof v!=='object'||typeof v.key!=='string'||typeof v.scope!=='string'||v.key.length>20000||v.scope.length>100)throw Error('复测记录缺少对应任务或工况');
    const out={scope:v.scope,key:v.key,origin:v.origin==='simulation'?'simulation':'entered',oneChange:v.oneChange===true,sameBoundary:v.sameBoundary===true,at:String(v.at||'').slice(0,40),note:String(v.note||'').slice(0,500)};
    for(const k of ['u0','u1','i0','i1','di','dv','meterMOhm']){
     const x=v[k];if(x==null||x==='')continue;
     if(!finite(x)||Math.abs(x)>1e12||k!=='u0'&&k!=='u1'&&x<0||k==='meterMOhm'&&(x<=0||x>1e8))throw Error('请核对读数、误差和输入阻抗');
     out[k]=x;
    }
    if(v.pathSample!==undefined)out.pathSample=bench.sample(v.pathSample,out);
    const raw=Object.entries(v.readings||{});
    if(raw.length>256||raw.some(([n,x])=>n.length>1000||!finite(x)||Math.abs(x)>1e6))throw Error('请核对各脚电压');
    out.readings=Object.fromEntries(raw);
    if(!raw.length&&![out.u0,out.u1,out.i0,out.i1].some(finite))throw Error('请先输入至少一项读数');
    return out;
 }
 function makeRecord(plan,item,values){
   if(!item||!['pad','branch','trace','mode','path'].includes(item.action))throw Error('请选择可录入的测量任务');
   const record=validRecord({...values,key:item.key,scope:plan.scope,di:values.di??plan.errorUA,dv:values.dv??plan.errorV,meterMOhm:values.meterMOhm??item.probe?.inputMOhm});
   if(item.action==='path'&&(!finite(record.u0)||!record.pathSample))throw Error('请先输入电阻压降与采集方式。');
    if(item.action==='pad'&&!item.channels.some(q=>finite(record.readings[q.key]))&&!finite(record.u0))throw Error('至少填写一个接口电压或供电脚电压');
   if((finite(record.u0)&&record.u0<0||finite(record.u1)&&record.u1<0)&&item.action==='trace')throw Error('残压应为非负读数，请核对参考地');
   return record;
 }
 function evaluate(t,rec,circuit,branch){
    const {u0,u1,i0,i1,readings,sameBoundary,oneChange}=rec;
    const de=rec.di??2,ve=rec.dv??.02;
    const delta=finite(i0)&&finite(i1)?i0-i1:null,du=finite(u0)&&finite(u1)?u0-u1:null,guard=de*2;
    const out=(state,message,extra={})=>({state,label:labels[state],message,delta,du,guard,...extra});
    if(t.action==='path')return bench.assess(t,rec);
    if(t.action==='pad'){
      if(!finite(u0))return out('uncertain','先量实际 I/O 供电脚，不能把关断或高阻直接按 0 V 处理。');
      const pins=t.channels.map(q=>{
        const value=readings[q.key],diff=finite(value)?value-u0:null,limit=q.extra;
        const state=!finite(diff)?'missing':!finite(limit)?'spec':bounds.budget(value,limit,2*ve,u0);
        return {pin:q.key,signal:q.net,diff,limit,state};
      });
      const urgent=pins.filter(q=>q.state==='over');
      const pending=pins.filter(q=>q.state==='missing').map(q=>q.pin);
      if(urgent.length)return out('warning',urgent.map(q=>q.pin+' 电位差 '+V(q.diff)).join('、')+'。计入读数误差后仍超过给定上限，先核查供电时序和上拉来源。不能据此推算注入电流。',{pins});
      if(pending.length)return out('uncertain','还需同一工况下的 '+pending.join('、')+' 读数。',{pins});
      if(pins.some(q=>q.state==='spec'))return out('uncertain','已记录电位差。未确认掉电容忍范围，不能判断接口是否越限。',{pins});
      if(pins.some(q=>q.state==='boundary'))return out('uncertain','误差区间跨过规格边界，换用分辨率更高的测量方式复核。',{pins});
      return out('lower','所测引脚在本次读数下未越过给定上限。仍需排除瞬态和钳位电流。',{pins});
    }
    let detail=null,prefix='';
    if(t.action==='branch'&&finite(u0)){
       const p=rec.meterMOhm&&t.probe.inputMOhm!==rec.meterMOhm?probe.choose(circuit,branch,rec.meterMOhm):t.probe;
       detail=probe.check(p,u0,ve);
       prefix='接表时电阻本体约 '+UA(detail.ua)+'。'+({match:'压降符合模型。',low:'压降低于预期。',high:'压降高于预期。',insensitive:'仪表误差较大。',unknown:'支路分流，无法单独判断。'}[detail.outcome]);
       if(!finite(delta)){
         const s=detail.outcome==='match'?'voltage':['low','high'].includes(detail.outcome)?'warning':'uncertain';
         return out(s,prefix+(s==='warning'?'优先核对板上阻值、睡眠状态与模型假设。':'撤去电压表后，再比较整板电流。'),{detail});
       }
    }
    if(t.action==='trace'){
      if(!finite(u0))return out('uncertain','缺少操作前的 '+t.rail+' 残压，不能确定该路径。');
      if(u0<=ve)return out('lower','该工况下未分辨出 '+t.rail+' 残压，先查其他持续供电来源。');
      if(!finite(u1))return out('voltage','已记录残压。确认允许后，只释放 '+t.sourcePin+' 并记录复测电压和电流。');
      if(!sameBoundary||!oneChange)return out('mixed','未确认同一测量条件且仅改变一个因素。保留读数，不调整顺序。');
      const trend=bounds.direction(u0,u1,ve);
      if(trend<0)return out('opposite','残压反而升高，先核实引脚状态和外部供电。');
      if(trend===0)return out('lower','残压变化未超过两次电压误差之和，暂不支持该发送端维持对端供电。');
    }
    if(!finite(delta))return out('uncertain',prefix+'还需操作前后两次整板电流读数。');
    if(!sameBoundary||!oneChange)return out('mixed',prefix+'未确认同一测量条件且仅改变一个因素。保留记录，不能单独归因。',{detail});
    const direction=bounds.direction(i0,i1,de);
    if(direction<0)return out('opposite',prefix+'整板电流增加 '+UA(-delta)+'，先复核操作是否激活了其他负载。',{detail});
    if(direction===0){
      if(t.action==='branch'&&(!t.qualified||t.estimateUA<=guard))return out('uncertain',prefix+'当前测量边界或精度不足以区分这一路的变化。',{detail});
      return out('lower',prefix+'电流差没有超过两次读数误差之和 '+UA(guard)+'，降低这条假设的优先级。',{detail});
    }
    if(t.action==='branch'){
      if(!t.qualified)return out('mixed',prefix+'实测下降 '+UA(delta)+'，尚未确认支路边界或独立性，不能与支路电流直接对比。',{detail});
      const m=t.probe.model;
      if(bounds.sign(i0,-i1,guard,-m.minUA)<0||bounds.sign(i0,-i1,-guard,-m.maxUA)>0||['low','high'].includes(detail?.outcome))
        return out('warning',prefix+'实测下降 '+UA(delta)+'，与电阻网络估算未完全吻合。请核对实际负载、仪表影响和偏置。',{detail});
    }
    return out('support',prefix+'实测下降 '+UA(delta)+'，本次对照支持该因素参与耗电。恢复原状态复测，确认结果能否重复。',{detail});
 }

 function run(r,env={},opt={}){
    const p=r.power.passive,records=opt.records||[],c=r.analysis.circuit,lab=opt.lab===true;
    if(!Array.isArray(records)||records.length>500)throw Error('复测记录应为不超过 500 条的数组');
    if(env.errorV!=null&&(!finite(env.errorV)||env.errorV<0))throw Error('电压读数误差应为非负数');
    const stamp=scope(r,env),items=make(r,env,opt);
    const floor=node?require('./loss-floor.js'):LossFloor,f=r.preflight?.lossFloor;
    const check=floor.assess(f,p.measured,p.error,lab||opt.sim||opt.waveBound||env.intakePractice);
    const task=floor.plan(f,check);
    if(task){
     task.key=key('floor',f.port.a,f.port.b);
     const i=items.findIndex(s=>s.kind==='battery'&&s.battery===f.port.id||s.kind==='setup');
     if(i>=0)items.splice(i,1);
     items.push(task);items.sort((a,b)=>a.priority-b.priority);
    }
    const wave=opt.log?.report;
    const bound=!!wave&&opt.waveBound===true&&(lab===!!opt.log.synthetic)&&wave.kind!=='review'&&wave.points>=10&&!wave.edge;
    const whole=check&&check.state!=='unbound'?f.port.a:'';
    const measured=bound?wave.mean:lab||opt.sim?null:p.measured;
    const {tasks,...station}=bench.inspect(r,env,{measured,whole});
    if(tasks.length){
      const i=items.findIndex(t=>t.kind==='setup');
      if(i>=0)items.splice(i,1);
      items.push(...tasks);
      items.sort((a,b)=>a.priority-b.priority);
    }
    const byKey=new Map(items.map(t=>[t.key,t]));
    const history=[],latest=new Map(),branchMap=new Map(p.branches.map(t=>[t.key,t]));
    const known=lab?'simulation':'entered';
    for(const [i,v] of records.entries()){
      const rec=validRecord(v),item=byKey.get(rec.key),current=!!item&&rec.scope===stamp;
      const assessment=current?evaluate(item,rec,c,branchMap.get(item.branch)):null;
      const entry={i,record:rec,title:item?.title||'其他工况的记录',assessment,current,active:false};
      history.push(entry);
      if(!current||rec.origin!==known)continue;
      if(latest.has(rec.key))latest.get(rec.key).active=false;
      latest.set(rec.key,entry);entry.active=true;
    }
    const done=[],pending=[],stats={};
    const simulation=lab||opt.sim===true||env.intakePractice===true;
    const meter=station.pending?'':whole||p.meter;
    const budget=p.budget;
    const gap=finite(measured)&&finite(budget)?Math.max(0,measured-budget):null;
    let comparison=null;
    if(wave&&opt.after?.report){
     comparison=waves.compare(wave,opt.after.report,{sameBoundary:opt.sameBoundary===true,oneChange:opt.oneChange===true,errorUA:p.error});
     comparison.synthetic=!!(opt.log.synthetic||opt.after.synthetic);
     if(!!opt.log.synthetic!==!!opt.after.synthetic){
       comparison.problems.push('演练与本地记录混用');comparison.verdict='review';
     }
     comparison.used=bound&&comparison.verdict!=='review'&&lab===comparison.synthetic;
     comparison.after=opt.after.report.mean;
     comparison.before=wave.mean;
     comparison.residual=finite(budget)&&comparison.used?Math.max(0,comparison.after-budget):null;
     comparison.budgetState=budgetCheck(comparison.used?comparison.after:null,budget,p.error);
    }
    for(const s of items){
      const latestEntry=latest.get(s.key);
      const ev=latestEntry?.assessment;
      s.state=ev?.state||'ready';
      s.status=labels[s.state];
      if(ev){s.assessment=ev;s.index=latestEntry.i}
      if(s.kind==='wave'&&comparison?.used&&(!s.simulation||lab)){
        const v=comparison.verdict,explains=comparison.split&&comparison.activity>comparison.bound;
        s.state=comparison.offset?'uncertain':v==='lower'&&explains?'support':v==='same'?'lower':v==='higher'?'opposite':'uncertain';
        if(comparison.offset){
          s.title='活动频率和单组电量相互抵消，继续核对';
          const g=comparison.bursts;
          s.why='按前减后计算，组频率变化折合 '+UA(g.frequency)+'，单组电量变化折合 '+UA(g.charge)+'。这是账面分解，只用于选择复测。';
          s.test='将两段记录对齐到相同任务的开始时刻，检查活动时长、峰值与完成的工作量。';
        }
        s.status=labels[s.state];s.assessment={state:s.state,label:s.status,delta:comparison.delta,
         message:comparison.note+'周期匹配不能证明具体唤醒源。'};
      }
      stats[s.state]=(stats[s.state]||0)+1;
      if(s.kind==='branch'&&s.qualified&&finite(gap)&&gap>0){
       s.explainableUA=Math.min(gap,s.estimateUA);
       s.sharePct=Math.min(100,100*s.estimateUA/gap);
      }
      if(s.kind==='wave'&&s.simulation&&!lab)s.priority=75;
      if(['sync','quality'].includes(s.kind)&&s.simulation&&!lab)s.priority=75;
      if(ev?.state==='warning'||ev?.state==='opposite')s.priority=s.kind==='pad'?0.5:3;
      if(ev?.state==='voltage'&&s.kind==='trace')s.priority=5;
      if(s.kind==='path'&&ev){
        if(ev.state==='voltage'&&ev.detail?.insufficient)s.priority=35;
        else if(ev.state!=='warning')s.priority=Math.min(8.5,s.priority);
      }
      if(['lower','support'].includes(s.state))done.push(s);
      else pending.push(s);
    }
    pending.sort((a,b)=>a.priority-b.priority);
    // Do not add reductions from independent A/B trials. State what one
    // specific observed post-intervention measurement still lacks.
    const last=history.filter(t=>t.active&&!t.record.pathSample&&finite(t.assessment?.delta)&&t.record.sameBoundary&&t.record.oneChange&&
        ['support','opposite','lower','warning'].includes(t.assessment.state)&&!t.assessment.pins).at(-1);
    const residual=last&&finite(budget)?Math.max(0,last.record.i1-budget):null;
    const notes=['按已知额定限制、采样质量、周期活动和可复核测点排序。顺序不代表概率。','各次对照独立记录，不累加节省量。支路估算不从实测中直接扣除。'];
    if(env.intakePractice===true)notes.unshift('这是交样演练。基准电流和工况只用于演示，不计入实板统计。');
    if(!env.meterNet&&(!check||check.state==='unbound'))notes.push('未明确测量电源。自动识别的供电端只能用于试算支路。');
    if(station.pending)notes.push('测量端未确认。目标内外只描述输入数字，不能确认所测电路已达标。');
    if(items.some(t=>t.kind==='path'))notes.push('可选回路按标称值和给定状态估量级。未推断跳线、驱动极性或导通比例。电阻压降只能换算这只电阻的电流。');
    if(wave&&!bound)notes.push('波形仅作为线索，均值未代入整板读数。');
    if(!finite(measured)||!finite(budget))notes.push('补齐目标与实测电流才能计算超标量。');
    if(r.trace.notes.length)notes.push(...r.trace.notes);
    const restricted=items.some(t=>t.kind==='limit');
    const observed=last?.record.i1??(comparison?.used?comparison.after:measured);
    const boundUA=last?.record.di??p.error;
    const budgetState=budgetCheck(observed,budget,boundUA),within=budgetState==='within';
    if(budgetState==='boundary')notes.push('当前读数的误差范围覆盖目标电流。单次读数不足以确认是否达标，请收窄误差后复测。');
    const risk=station.pending||pending.some(t=>t.kind==='floor'&&(t.over||t.conflict)||t.kind==='limit'||t.kind==='pad'||t.kind==='quality'&&(!t.simulation||lab));
    if(risk&&within)notes.push('当前读数虽在目标内，仍有未确认的接口、电源或采样条件，保留优先核实项。');
    const settled=within&&!risk;
    const queue=pending.filter(t=>!restricted||t.kind==='limit').slice(0,3);
    if(settled){
      const follow={key:key('repeat','verify'),kind:'verify',action:'verify',label:'目标内 · 仍需验证',
        title:'本次读数已在目标内，复核唤醒与重复性',points:meter?[meter]:[],nets:meter?[meter]:[],path:[],priority:0,status:'待复测',state:'ready',
        why:UA(observed)+' 加上单次误差 '+UA(boundUA)+' 仍未超过 '+UA(budget)+'。'+(lab?'本次为演练，未在实板验证。':''),
        test:'恢复原条件再复测，随后重复相同改动。覆盖完整工作周期，并检查必要的采样、通信和唤醒功能。',
        expected:'只有改善可重复且功能正常，才能记录本次修复。换电池电量或温度后还需确认适用范围。'};
      items.unshift(follow);queue.splice(0,queue.length,follow);
    }
    return {schema:2,scope:stamp,meter,budget,measured,lossCheck:check,station,source:bound?'wave':finite(measured)?'entered':'missing',gap,lab,simulation,comparison,
      errorUA:p.error,errorV:env.errorV??.02,items,stats,queue,done,history,notes,restricted,within,settled,observed,budgetState,
      remaining:pending.length,latest:last?{index:last.i,after:last.record.i1,before:last.record.i0,delta:last.assessment.delta,residual,budgetState,label:last.title,origin:last.record.origin}:null};
 }
 function summary(plan){
   const {items,queue,done,...other}=plan;
   return {...other,queue:queue.map(t=>t.key),done:done.map(t=>t.key),items};
 }
 return {makeRecord,run,labels,summary,validRecord,scope,budgetCheck,fingerprint};
})();
if(typeof module!=='undefined'&&module.exports)module.exports=Triage;
