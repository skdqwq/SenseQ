'use strict';
function PlannerUI(api){
 const {$,h,short,num,V,UA,ohm,isnum,cl,tag,btn,text,box,card,actions,metrics,rows,more,ext,field,fields,pick,number,showDialog,toast,download,read,setLog,setFW,redirect,refresh,config,jump,change}=api;
 const loss=LossUI(api),supply=SupplyUI(api),divider=DividerUI(api),standby=StandbyUI(api),lights=IndicatorUI(api),isolate=IsolationUI(api);
 const books=new Map(),book=()=>books.get(read().item.id);
 function enter(reset=false){
  const {item}=read();
  if(reset||!books.has(item.id))books.set(item.id,Labbook.read(item.book));
 }
 const snapshot=()=>Labbook.read(book());
 const restore=(id,data)=>books.set(id,Labbook.read(data));
 function plan(){
   const {env,result,sim,log,fw}=read();
   return Triage.run(result,env,{...book(),log,fw,sim});
 }
 function beforeUpdate(r,e){
   const state=read(),b=book();
   if(Triage.scope(state.result,state.env)!==Triage.scope(r,e)){
    b.waveBound=b.sameBoundary=b.oneChange=false;
   }
   Triage.run(r,e,{...b,log:state.log,fw:state.fw});
 }
 const flag=(id,name,t)=>'<label class="tick"><input type="checkbox" id="'+id+'"'+(t?' checked':'')+'>'+h(name)+'</label>';
 const hint=(t,css='')=>'<div class="pl-hint '+css+'">'+t+'</div>';
 const status=t=>tag(t.state==='support'?'ok':['warning','opposite'].includes(t.state)?'risk':'ask',t.status||t.label);
 const openKey=t=>t.key;
 const ports=(t,n=5)=>'<div class="pl-ports">'+t.points.slice(0,n).map(p=>'<span class="mono">'+short(p,32)+'</span>').join('')+(t.points.length>n?'<small>+'+(t.points.length-n)+'</small>':'')+'</div>';
 const check=(str)=>String(str||'').trim();
 function strip(p){
   const {env,log}=read();
   const a=p.latest,b=p.comparison?.used?p.comparison:null,seen=a||b;
   const row=(name,v,tip,css='')=>'<div><small>'+h(name)+'</small><strong class="'+css+'">'+h(v)+'</strong><small>'+h(tip)+'</small></div>';
   const base=p.source==='wave'?log?.synthetic?'合成波形均值':'已关联波形均值':p.measured==null?'未录入':'工况输入';
   const conflict=p.lossCheck?.state==='conflict';
   const under=seen?.budgetState==='within'&&!conflict;
   const near=seen?.budgetState==='boundary',initialNear=Triage.budgetCheck(p.measured,p.budget,p.errorUA)==='boundary';
   const t=p.queue[0];
   if(!isnum(p.measured)&&!isnum(p.budget)&&!seen&&!log){
     const f=read().result.preflight.lossFloor;
     const context=t?.kind==='floor'&&f?.targetUA!=null?[[f.targetFrom,UA(f.targetUA),'待机工况推算'],['功耗核对端',f.port.id||f.port.a,f.port.pa+' 对 '+f.port.pb],['基准电流','未录入','仅作设计试算']]:
      t?.action==='pad'?[['上拉来源',t.path[0],t.channels.length+' 个接口'],['供电脚',t.channels[0].io,t.nets.at(-1)],['首路开路估算',V(t.channels[0].open),'未计钳位电流']]:
      t?.action==='trace'?[['待测引脚',t.target,t.rail],['发送端',t.sourcePin,'核实休眠输出'],['使能或接收端',t.path.at(-1),'仅追踪控制关系']]:
      [['当前首项',t?.label||'待复核','从本板网表提取'],['建议关注',t?.points[0]||'电源端','先确认测量条件'],['测量电源',env.meterNet||'待指定','尚未录入基准']];
     return '<div class="pl-strip pl-summary">'+context.map(v=>row(...v)).join('')+row('待排查',p.remaining+' 项','已处理 '+p.done.length+' 项')+'<div class="pl-edit">'+btn('plMeter','填写读数')+'</div></div>';
   }
   return '<div class="pl-strip">'+row('目标电流',UA(p.budget),p.lossCheck&&p.lossCheck.state!=='unbound'?p.meter:env.meterNet||'测量电源待确认')+
    row('基准电流',UA(p.measured),base)+(conflict?row('整板读数','待核对','低于损耗下限','pl-amber'):row('初始超额',UA(p.gap),p.gap==null?'补齐目标与基准':initialNear?'误差覆盖目标':'基准减目标',p.gap>0||initialNear?'pl-amber':''))+
    (seen?row('对照后',UA(seen.after),under?'计入误差后仍在目标内':near?'误差覆盖目标':seen.residual==null?'尚无目标':'仍超 '+UA(seen.residual),under?'pl-green':'pl-amber'):log?row('活动额外贡献',UA(log.report.excess),log.synthetic?'演练时段':'波形分段估算'):row('本次排查',p.remaining+' 项','已处理 '+p.done.length+' 项'))+
    '<div class="pl-edit">'+btn('plMeter','填写读数')+'</div></div>';
 }
 function waveGraph(a,b=null,compact=false){
   const w=compact?424:874,top=compact?33:43,left=compact?24:68,right=w-21,bottom=compact?139:202,height=bottom-top;
   const color=compact?'#86f0cf':'#08725d',second=compact?'#ffc37b':'#bf5a12',ink=compact?'#bbd7d5':'#587573';
   const low=Math.min(0,a.floor,b?.floor??0),hi=Math.max(1,a.peak,b?.peak??0);
   const y=v=>bottom-(v-low)/(hi-low)*height,x=(i,r)=>left+(right-left)*i/r.bucket.length;
   const draw=(r,c,offset=0)=>{
    // The envelope keeps short peaks visible. No fabricated sample times.
    const path=r.bucket.map((j,i)=>(i?'V'+num(y(j.min)+offset):'M'+left+' '+num(y(j.min)+offset))+' V'+num(y(j.max)+offset)+' H'+num(x(i+1,r))).join(' ');
    return '<path d="'+path+'" fill="none" stroke="'+c+'" stroke-width="'+(compact?2.5:2)+'" stroke-linejoin="round"/>';
   };
   let s='<svg viewBox="0 0 '+w+' '+(bottom+35)+'" role="img" aria-label="电流包络图，纵轴为微安，横轴为秒" class="pl-svg">';
   for(let k=0;k<=4;k++){
     const at=left+(right-left)*k/4,pos=bottom-height*k/4;
     s+='<path d="M'+left+' '+pos+'H'+right+' M'+at+' '+top+'V'+bottom+'" stroke="'+ink+'" opacity=".19"/>'+
     '<text x="'+at+'" y="'+(bottom+20)+'" text-anchor="middle" fill="'+ink+'">'+num(k*a.duration/4,3)+'</text>';
     if(!compact)s+='<text x="'+(left-9)+'" y="'+(pos+4)+'" text-anchor="end" fill="'+ink+'">'+num(low+(hi-low)*k/4,2)+'</text>';
   }
   s+='<text x="'+left+'" y="19" fill="'+ink+'">'+(compact?'峰值 '+UA(hi):'电流 / µA')+'</text><text x="'+(right-3)+'" y="19" text-anchor="end" fill="'+ink+'">时间 / s</text>'+draw(a,color);
   if(b&&Math.abs(b.duration-a.duration)<a.duration*1e-6)s+=draw(b,second);
   if(compact&&a.regular&&a.bouts.length>=2){
     const from=left+(right-left)*a.bouts[0].at/a.duration,to=left+(right-left)*a.bouts[1].at/a.duration;
     if(to-from>44)s+='<path d="M'+from+' 61 H'+to+'" stroke="#ffd9a2" stroke-width="1.2" stroke-dasharray="3 2"/><text x="'+((from+to)/2)+'" y="54" fill="#ffdcad" text-anchor="middle">'+num(a.period,2)+' s</text>';
   }
   return s+'</svg>';
 }
 function schematic(t){
   const {log,result}=read(),b=book();
   if(['verify','quality','wave'].includes(t.kind)&&log){
     const r=log.report;
     return '<div class="pl-visual">'+waveGraph(r,b.after?.report,true)+'<div class="pl-cap"><b>●</b> 原始记录'+(b.after?'　<em>●</em> 对照记录':'')+'　·　'+r.count+' 个高电流段</div></div>';
   }
   const refs=t.action==='pad'?t.channels.map(s=>s.key):t.points;
   const v=(x,y,str,color='#e5fffa',size=15,align='middle')=>'<text x="'+x+'" y="'+y+'" text-anchor="'+align+'" fill="'+color+'" style="font-size:'+size+'px">'+short(str,21)+'</text>';
   const line=(d,color='#87d9c3',width=2)=>'<path d="'+d+'" fill="none" stroke="'+color+'" stroke-linecap="round" stroke-linejoin="round" stroke-width="'+width+'"/>';
   const dot=(x,y,color='#8ce7c9')=>'<circle cx="'+x+'" cy="'+y+'" r="4.1" fill="'+color+'"/>';
   const block=(x,y,w,h)=>'<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" rx="7" stroke="#5d8e87" fill="#214f4b"/>';
   let d='',legend='按网表整理的连接线索';
   if(t.supply){
     const q=t.supply,[src,sw,mod,load]=q.parts;
     const caption=q.routes[3].join(' · '),worst=q.comparison?.needMA>q.needMA?q.comparison:q;
     d=line('M96 84H116M202 84H222M308 84H328')+
       [src,sw,mod,load].map((k,i)=>block(10+i*106,58,86,52)+v(53+i*106,90,k,i===1?'#ffdaab':'#fff',16)).join('')+
       v(53,42,V(worst.sourceV),'#cef5ec',14)+v(159,42,num(q.contactMA,2)+' mA','#ffcf8e',14)+
       v(265,42,V(q.outputV),'#cef5ec',14)+v(371,42,num(q.minSupplyMA,2)+' mA','#cef5ec',14)+
       v(212,142,q.status==='conditional'?num(q.efficiencyPct,2)+'% 效率需 '+num(worst.estimatedMA,2)+' mA':'无损至少需 '+num(worst.needMA,2)+' mA','#ffdaab',16);
     legend='条件供电方向　'+src+' → '+sw+' → '+mod+' → '+(caption?caption+' → ':'')+load+(q.extraMA?'，另计 '+num(q.extraMA,2)+' mA':'');
   }else if(t.action==='battery'){
     const z=result.preflight.batteries.find(x=>x.id===t.battery);
     const chain=z.via.length<=5?z.via:[z.via[0],'…',z.via.at(-1)],dx=340/chain.length;
     d=line('M40 85H380')+dot(40,85)+dot(380,85)+v(39,57,z.pa,'#fddbae',14,'start')+v(382,57,z.pb,'#fddbae',14,'end')+
       chain.map((k,i)=>block(40+dx*i+6,68,dx-12,34)+v(40+dx*(i+.5),90,k,'#fff',13)).join('')+
       v(210,32,ohm(z.ohm)+'  ·  '+num(z.uaPerV,4)+' µA/V','#fff',19)+v(210,139,(z.taps[0]?.net||z.a)+'   /   '+z.b,'#bceadf',15);
     legend=z.parallel?'路径示例 · 总电流包含并联电阻':'两端口电阻通路 · 非电阻负载按高阻处理';
   }else if(t.action==='branch'){
     const k=t.probe;
     d=line('M58 114H155L163 102 177 126 191 102 205 126 219 102 233 126 247 102 261 126 269 114H366')+
     line('M97 114V44H177M247 44H327V114','#fbcc8c')+dot(97,114,'#ffd198')+dot(327,114,'#ffd198')+
     '<circle cx="212" cy="44" r="33" fill="#284f48" stroke="#fbcc8c" stroke-width="2"/>'+v(212,51,'V','#ffdfb2',21)+
     v(162,35,'+','#ffdcac',18)+v(261,35,'−','#ffdcac',18)+v(95,97,k.red)+v(327,97,k.black)+v(212,152,k.id+' · '+ohm(k.value),'#b9e2d9',13)+
     v(97,140,k.from,'#ffdaab',13)+v(327,140,k.to,'#ffdaab',13);
     legend=k.model?'按 '+num(k.inputMOhm)+' MΩ 电表估算　'+V(k.model.expectedV):'分支网络，按实物核对表笔位置';
   }else if(t.action==='pad'&&t.channels.length<=2&&t.channels.every(s=>s.via.length===1)){
     const a=t.channels;
     d=line('M56 32H248')+v(148,20,t.path[0],'#b9e7dc',14)+block(278,44,133,114)+v(344,68,a[0].io+' · '+t.nets.at(-1),'#ffd29a',13);
     for(const [i,q] of a.entries()){
      const x=82+(a.length-1-i)*108,y=98+i*37;
      d+=line('M'+x+' 32V44l-7 5 14 7 -14 7 14 7 -7 5V'+y+' H278')+dot(x,32)+dot(278,y,'#ffcc81')+
       v(x+17,62,q.via[0],'#dbfff6',14,'start')+v(294,y+5,q.key+' '+q.net,'#fff',14,'start');
     }
     legend='上拉接点与接收端　·　内部通路未建模';
   }else if(t.kind==='trace'){
     const q=result.trace.candidates.find(k=>k.key===t.signal);
     d=block(12,52,115,77)+block(292,52,119,77)+v(69,82,q.tx.id,'#fff',20)+v(352,82,q.rx.id,'#fff',20)+
     v(69,110,t.points[1],'#c0e6de',14)+v(352,110,t.points[2],'#c0e6de',14)+
     line('M127 91 H292 M279 84 L292 91 279 98')+v(210,74,q.path.map(k=>k.id).join(' · ')||'直连','#aff0de',15)+
     line('M352 52 V26 H225','#ffcd89')+dot(225,26,'#ffcd89')+v(212,31,q.rail,'#ffdaab',15,'end')+
     v(68,151,q.tx.net,'#c1e9e3',13)+v(350,151,q.rx.net,'#c1e9e3',13);
     legend='先测 '+t.points[0]+'，核实 '+t.rail+' 是否有残压';
   }else{
     const a=t.path.length?t.path.slice(0,4):[...refs,'供电','负载'].slice(0,3);
     d=a.map((k,i)=>block(11+(i%2)*207,13+Math.floor(i/2)*78,193,63)+v(107+(i%2)*207,51+Math.floor(i/2)*78,k,'#e5fffa',14)).join('');
     legend='参考位置　·　按引脚和网络名查找';
   }
   return '<div class="pl-visual"><svg class="pl-svg" viewBox="0 0 424 174" role="img" aria-label="网表测量示意，非实体布局">'+d+'</svg><div class="pl-cap">'+h(legend)+'</div></div>';
 }

 function entry(t,alt=false){
   const {item,log}=read(),b=book(),k=openKey(t),css=alt?'alt':'primary';
   if(t.kind==='floor')return btn('plLossOpen','核对损耗条件',css);
   if(t.action==='battery')return btn('plBattery','试算电池电压',css,t.battery);
   if(t.action==='design')return btn('plDesign','查看核对依据',css);
   if(t.action==='review')return btn('tab','核对供电限制',css,'review');
   if(t.action==='config')return btn('config','补充工况',css);
   if(t.kind==='wave'&&item.id==='timed'&&log?.synthetic&&!log.info?.declaredSynthetic&&b.lab&&!b.after)return btn('plSamplePair','演示一次复测',css);
   if(t.action==='wave')return btn('tab',t.kind==='sync'?'对照控制窗口':'对照两次波形',css,'wave');
   if(t.action==='verify')return btn('plMarkdown','导出排查单',css);
   return btn('plEntry','记录测量',css,k);
 }
 function head(t,p){
   const {item}=read();
   const n=t.action==='verify'?'复测结果':p.restricted?'优先复核':'第一步';
   const inspect=t.action==='verify'&&!read().log?btn('plMeter','复核读数','alt'):t.action==='wave'||t.action==='verify'?btn('tab','查看波形','alt','wave'):btn('plPins','定位引脚','alt',openKey(t));
   return '<section class="pl-main"><div class="pl-copy"><div class="pl-label">'+n+'　/　'+h(t.label)+'</div><h2>'+h(t.title)+'</h2><p>'+h(t.why)+'</p>'+
    actions(entry(t),inspect,...(item.id==='host'||item.id==='local'?[btn('go','对照另一版','alt',item.id==='host'?'local':'host')]:[]))+
    '</div>'+schematic(t)+'</section>';
 }
 function actionsList(p){
    const first=p.queue[0],state=read();
    if(!first)return card('本轮候选已处理',text('保留本轮已复核的假设。再次确认目标和电流稳定性，并排查未建模的工作模式。')+actions(btn('tab','检查覆盖范围','','coverage'),btn('plMarkdown','导出排查单','primary')));
    let s='<div class="pl-instructions">'+
       '<div><h3>怎样测</h3><p>'+h(first.test)+'</p></div><div><h3>如何判断</h3><p>'+h(first.expected)+'</p></div></div>';
    if(first.probe?.model){
      const a=first.probe.model;
      s+=more('压降计算与测量误差',metrics([['未接表',V(first.probe.unloadedV)],['接表时',V(a.expectedV)],['接表引起的电流变化',UA(a.changeUA)],['电阻公差范围',V(a.minV)+' 至 '+V(a.maxV)]])+text(h(a.assumptions.join('。'))+'。')+
         (first.qualified&&isnum(first.explainableUA)?text('在上述假设下，估算可覆盖初始超额中的 '+UA(first.explainableUA)+'，约 '+num(first.sharePct,1)+'%。没有从读数中扣除。'):'')+actions(btn('plMeter','更改表计输入阻抗')));
    }
    if(first.channels){
       s+=rows(['引脚','网络','供电脚','开路估算','上限'],first.channels.slice(0,12).map(q=>[h(q.key),h(q.net),h(q.io),V(q.open),isnum(q.limit)?V(q.limit):'待核实']));
    }
    if(first.assessment)s+=box(status(first)+' '+h(first.assessment.message),first.state==='warning'?'risk':'ask');
    if(first.kind==='wave'&&first.matches?.length)s+=hint('固件线索　'+h(state.fw?.name)+'　'+first.matches.map(t=>'第 '+t.line+' 行，'+num(t.seconds,5)+' s').join(' · ')+'。仅匹配时间，不证明调用已生效。');
    if(first.kind==='setup'&&state.item.id==='local')s+=hint('本版 R3.1、R4.1 随 VSENS 关断。当前设定下未发现前一版的跨域上拉，仍需核实主控输出和外部负载。','green');
    if(first.kind==='trace')s+=hint('需要核对的连接　'+first.path.map(q=>'<b>'+h(q)+'</b>').join('　→　')+'。控制关联不代表内部的电流通路。');
    if(first.points.length&&first.action!=='wave'&&first.action!=='verify')s+=ports(first,7);
    if(!['quality','wave','setup','verify','floor'].includes(first.kind)&&!p.restricted)s+=actions(btn('tab','展开电路依据','linkbtn','diagnose'),...(state.item.id==='input'?[]:[btn('plExample',p.lab?'演练读数':'试填演练读数','linkbtn',first.key)]));
    const next=p.queue.slice(1).map((t,i)=>'<div class="pl-next"><span class="pl-count">'+(i+2)+'</span><div><h3>'+h(t.title)+'</h3><small>'+h(t.label)+'　·　'+h(t.points.slice(0,3).join('  '))+'</small></div>'+btn('plDetail','查看步骤','',openKey(t))+'</div>').join('');
    const extra=p.items.filter(t=>!p.queue.includes(t)&&!p.done.includes(t));
    const others=!p.restricted&&extra.length?more('其余候选　'+extra.length+' 项',extra.slice(0,100).map(t=>'<div class="pl-next"><div><h3>'+h(t.title)+'</h3><small>'+h(t.label)+'</small></div>'+btn('plDetail','查看','',''+t.key)+'</div>').join('')):'';
    return card('测量方法',s+(next?'<div class="pl-order">后续测点</div>'+next:'')+others);
 }
 function journal(p){
   const list=p.history.slice().reverse();
   let content='';
   const c=p.comparison;
   if(c)content+=hint('<b>'+(c.synthetic?'演练':'波形')+'对照　'+UA(c.before)+' → '+UA(c.after)+'</b><br>'+h(c.used?c.note:c.problems[0]||'尚未确认对应的测量工况。')+' '+btn('tab','查看变化','linkbtn','wave'),c.used&&c.verdict==='lower'?'green':'');
   if(!list.length&&!c)content+=text('录入复测数据后，在这里查看结论。每次只改变一个条件，独立试验的节省量不相加。');
   for(const t of list.slice(0,5)){
    const r=t.record,a=t.assessment;
    const css=t.active&&a?.state==='support'?'green':t.active&&a?.state==='warning'?'amber':'';
    const readings=[isnum(r.u0)?V(r.u0)+(isnum(r.u1)?' → '+V(r.u1):''):'',isnum(r.i0)?UA(r.i0)+(isnum(r.i1)?' → '+UA(r.i1):''):'',...Object.entries(r.readings).map(([n,q])=>n+' '+V(q))].filter(Boolean);
    content+=hint('<div class="between"><b>'+h(t.title)+'</b>'+(t.active?status(a):tag('',!t.current?'工况已变':'已存档'))+'</div>'+
      '<p>'+h(r.origin==='simulation'?'演练':'录入')+'　'+h(readings.join(' · '))+'</p>'+
      (a?'<p>'+h(a.message)+'</p>':'')+(r.note?text(h(r.note)):'')+(a?.pins?text(h(a.pins.map(v=>v.pin+' 差值 '+V(v.diff)).join(' · '))):'')+
      (t.i===p.history.length-1?btn('plUndo','撤销最近一条','linkbtn'):'') ,css);
   }
   if(list.length>5)content+=text('页面展示最近 5 条。导出排查单包含全部 '+list.length+' 条记录。');
   if(p.latest)content+=text('最近可比操作后'+(p.latest.budgetState==='boundary'?'的误差范围覆盖目标，需复测':isnum(p.latest.residual)?p.latest.residual>0?'仍超目标 '+UA(p.latest.residual):'读数在目标内':'还需要目标电流')+'。各组操作独立，不累加差值。');
   return card('复测记录',content,btn('plMarkdown','导出排查单','linkbtn'));
 }
 function beforePanel(full=false){
   const {result,env}=read(),data=result.preflight;
   if(!data||!data.batteries.length&&!data.checks.length&&!data.notes.length)return '';
   const rows=[];
   for(const b of data.batteries){
     const safe=!b.short&&!b.uncertain,taps=safe?b.taps.flatMap(t=>t.pins).join('、'):'';
     const v=explicitVoltage(b),q=safe&&isnum(v)?Preflight.atVoltage(b,v):null;
     rows.push('<div class="sq-note">'+tag(b.short?'danger':'risk','电池端')+' <b>'+h(b.id)+'</b>'+text(h(Preflight.describe(b)))+
       '<div class="sq-route">'+h([b.a,...b.via,b.b].join(' → '))+'</div>'+
       (taps?text('需核对掉电状态的引脚　'+h(taps)):'')+
       (q?text('按 '+h(V(v))+'、其余引脚高阻试算　<b>'+h(UA(q.ua))+'</b>，恒压 30 天约 '+h(num(q.mah,2))+' mAh。'):'')+
       (safe?actions(btn('plBattery','计算电池端电流','linkbtn',b.id),...data.dividers.flatMap((d,i)=>d.id===b.id?[btn('plDivide','分压与采样 · '+d.pin,'linkbtn',i)]:[]),
         ...data.powerOffPaths.flatMap((q,i)=>q.source===b.id?[btn('plOff','关机复核 · '+q.pin,'linkbtn',i)]:[])):'')+'</div>');
   }
   const names={return:'地脚',cap:'容值',led:'指示灯',supply:'供电'};
   for(const t of data.checks){
     const route=t.kind==='supply'?text('条件输入　'+h(t.source||'按所填端口角色和负载要求核算。')+(t.fromProperties?' 触点额定值取自器件描述。':''))+
       (t.batteryTrial?text(h(Supply.resistorText(t))):'')+(full?text('端点　'+h(t.points.join(' · ')))+text('中间元件　'+h(t.routes.flat().filter(Boolean).join('、')||'无')):''):'';
     rows.push('<div class="sq-note">'+tag(t.status==='insufficient'?'danger':'risk',names[t.kind])+' <b>'+h(t.id)+'</b>'+text(h(t.text))+route+'</div>');
   }
   return card('投板前复核 · '+rows.length+' 项',text('仅列出网表、器件属性和已填条件支持的线索。电池试算独立于整板读数，表中未合并不同地网。')+
     '<div class="sq-notes">'+rows.join('')+'</div>'+data.notes.map(z=>text(h(z))).join(''));
 }
 function explicitVoltage(b){
   const {env,result}=read();
   if(result.analysis.circuit.ground!==b.b)return null;
   const v=Object.hasOwn(env.sleep||{},b.a)?env.sleep[b.a]:env.rails?.[b.a];
   return isnum(v)&&v>0&&v<=100?v:null;
 }
 function batteryDialog(b){
   if(!b||b.short||b.uncertain)throw Error('此电池端口无法试算');
   const reference='以下假定 '+b.pa+' 相对 '+b.pb+' 为正，仅作数学试算。请核实极性、器件实装和其他引脚状态。';
   showDialog('电池两端的电阻通路',text(h(reference))+box('<b>'+h(Preflight.describe(b))+'</b>'+text(h(b.path.join(' → '))))+
     fields(field('sqBatV','端间电压 (V)',explicitVoltage(b)??'','请填电池电压'),field('sqBatMAh','标称容量 (mAh，可选)','','只用于比例试算'))+
     actions(btn('plBatCalc','更新试算','primary',b.id))+'<div id="sqBatOut" role="status"></div>'+
     text('本窗口不会写入测量记录。仅用电阻网络，在独立的两个端点之间求解。内部钳位、指示灯、外接设备和电池自放电均未建模。'));
   if(isnum(explicitVoltage(b)))batteryCalc(b);
 }
 function batteryCalc(b){
   const root=$('sqBatOut');root.replaceChildren();
   const v=number('sqBatV'),capacity=number('sqBatMAh');
   if(capacity!==null&&(!(capacity>0)||capacity>1e9))throw Error('请提供有效的电池容量或留空');
   const q=Preflight.atVoltage(b,v);
   root.innerHTML=metrics([['纯电阻电流',UA(q.ua),'恒压 '+V(v)],['30 天电量',num(q.mah,3)+' mAh',capacity?'占标称容量 '+num(100*q.mah/capacity,2)+'%':'按 720 小时计算'],['等效电阻',ohm(b.ohm),'不含外部负载']])+
    (q.taps.length?rows(['中间网络','对应引脚','相对 '+h(b.b)],q.taps.map(t=>[h(t.net),h(t.pins.join('、')),h(V(t.volts))])):'')+
    (q.probe?text('入口电阻 '+h(q.probe.red)+' 至 '+h(q.probe.black)+' 的理想压降为 '+h(V(q.probe.volts))+'。该电阻电流 '+h(UA(q.probe.ua))+'。'):'');
 }
 function draw(){
   const p=plan(),{log,fw,item}=read();
   const quick=card('补充证据','<div class="pl-files">'+
    '<div><b>电流 CSV</b><small>'+h(log?(log.synthetic?'合成演练':'已读入')+' · '+log.title:'比较前后波形')+'</small>'+btn(log?'tab':'waveLoad',log?'检查波形':'导入波形','linkbtn','wave')+'</div>'+
    '<div><b>固件片段</b><small>'+h(fw?(fw.synthetic?'演练 · ':'')+fw.name+' · '+fw.hits.length+' 条线索':'C、C++、Arduino')+'</small>'+btn('fwLoad',fw?'更换源码':'选择源码','linkbtn')+'</div></div>'+
    more('排序依据与适用范围',p.notes.map(v=>text(h(v))).join('')+actions(btn('tab','查看未建模器件','linkbtn','coverage'),btn('plPins','查找网表引脚','linkbtn'))));
   const label=read().env.intakePractice===true?'<div class="pl-mode"><span>'+tag('risk','交样演练')+' 本包基准电流为构造值，不计入实板统计</span></div>':p.lab?'<div class="pl-mode"><span>'+tag('risk','演练中')+' 演练读数与本地记录分开保存</span>'+btn('plLive','返回本地记录','linkbtn')+'</div>':'';
   const latest=p.history.at(-1),msg=latest?.active?hint('<b>'+h(latest.assessment.label)+'</b>　'+h(latest.assessment.message)+' '+btn('plUndo','撤销','linkbtn'),latest.assessment.state==='support'?'green':''):'';
   const selecting=!!read().result.preflight.isolation;
   const lossBlock=p.restricted?'':loss.panel(p);
   const front=selecting&&!read().env.lossFloor?isolate.panel()+'<div class="iq-separate"><b>整板排查</b>　以下单独使用整板工况和读数。</div>'+strip(p)+msg+lossBlock:strip(p)+msg+lossBlock+isolate.panel();
   return '<div class="pl-work">'+label+front+lights.railPanel()+supply.panel()+standby.panel()+divider.panel()+(p.queue.length&&p.queue[0].kind!=='floor'?head(p.queue[0],p):'')+
     lights.panel()+beforePanel()+'<div class="pl-columns"><div>'+actionsList(p)+'</div><div>'+journal(p)+quick+'</div></div>'+
    (item.id==='timed'?text('本例的电流、固件与对照数据均为合成输入。真实工程可通过上方“导入网表”载入。'):'')+'</div>';
 }

 let noteCandidate=null,noteGeneration=0;
 function resetNote(){
   ++noteGeneration;noteCandidate=null;
   for(const id of ['plAlternatives','plCitations']){
    const panel=$(id);if(panel)panel.textContent='';
   }
 }
 function showNote(r,source){
   noteCandidate=null;
   const f=r.fields.budget||r.fields.measured;
   const name=f?'第 '+f.group+' 组 · '+h(f.context||'无标题')+' · '+h(f.scope+f.state):'未选中原文';
   const quote=(e,label)=>e?'<div class="pl-quote"><b>'+h(label)+'　'+h(e.valueUA)+' µA</b><br>第 '+e.line+' 行　'+h(e.quote)+'</div>':'<div>'+label+'　缺少原文</div>';
   const delta=r.ready?+(r.measuredUA-r.budgetUA).toPrecision(12):null;
   const gap=r.ready?text('实测减目标　'+(delta>0?'+':'')+h(delta)+' µA。尚未计入仪表误差。'):'';
   $('plCitations').innerHTML=hint('<b>'+h(source)+'</b>　'+name+quote(r.fields.budget,'目标')+quote(r.fields.measured,'实测')+gap)+
    (r.ready?flag('plReviewed','我核对了原文、供电位置和休眠阶段，两项属于同一工况',false)+actions(btn('plUseEvidence','将两项填入上方表单')):
     text('缺少完整证据，未填入任何读数。请回到原始测试记录核实。'));
   if(r.ready)noteCandidate={source:$('plText').value,response:JSON.stringify(r.choice),meter:$('plSupply').value};
 }
 function chooseNote(index){
   const source=$('plText').value,pair=ConditionNotes.review(source).pairs[index];
   if(!pair)throw Error('测试记录已变化，请重新提取');
   showNote(ConditionNotes.inspect(source,JSON.stringify(pair.choice)),'本地逐行复核');
 }
 function parseNotes(){
   resetNote();
   const scan=ConditionNotes.review($('plText').value),count=scan.pairs.length;
   const rejected=scan.pending.map(p=>'第 '+p.lines.join('、')+' 行　'+p.reason)
    .concat(scan.ignored.map(e=>'第 '+e.line+' 行　'+e.reason));
   const title=count?(count===1?'找到 1 组，核对原文后方可填入。':'找到 '+count+' 组，先选择这次要排查的工况。'):'缺少完整证据，未填入任何读数。';
   const options=count<2?'':scan.pairs.map((p,i)=>
    '<div class="pl-note-option"><div><b>'+h(p.context||'第 '+p.group+' 组')+' · '+h(p.budget.scope+p.state)+'</b><br>目标 '+h(p.budget.valueUA)+' µA（第 '+p.budget.line+' 行） · 实测 '+h(p.measured.valueUA)+' µA（第 '+p.measured.line+' 行）</div>'+
    btn('plChooseNote','核对这组','',i)+'</div>').join('');
   $('plAlternatives').innerHTML=text(title)+options+
    (scan.synthetic?text('原文标明是合成数据，不能作为实测。'):'')+
    (rejected.length?more('未采用的记录与原因（'+rejected.length+'）',rejected.map(s=>text(h(s))).join(''),!count):'');
   if(count===1)chooseNote(0);
 }
 async function loadNote(file,input){
   resetNote();
   if(!file)return;
   const mine=noteGeneration,editor=$('plText');
   editor.value='';
   if(file.size>65536)throw Error('工况候选文件不能超过 64 KiB');
   const current=()=>mine===noteGeneration&&input===$('plEvidence')&&editor===$('plText')&&$('panel').open;
   let source;
   try{source=await file.text()}catch{if(!current())return;throw Error('无法读取文件，请选择本地 UTF-8 文本')}
   if(!current())return;
   source=source.replace(/^\uFEFF/,'');
   if(/[\u0000\uFFFD]/.test(source))throw Error('文本存在无法解码的字符，请检查 UTF-8 编码');
   if(/\.txt$/i.test(file.name)){
    ConditionNotes.lines(source);editor.value=source;return parseNotes();
   }
   let record;try{record=JSON.parse(source)}catch{throw Error('请选择 UTF-8 测试笔记 TXT 或 note-model.cjs --extract 生成的 JSON 文件')}
   if(record?.type!=='senseq-evidence'||record.version!==ConditionNotes.version)throw Error('请选择同版本的工况候选文件');
   ConditionNotes.lines(record.note);editor.value=record.note;
   // Ignore saved scores, derived values and labels, including any claimed approval.
   showNote(ConditionNotes.inspect(editor.value,record.response),'按模型行号复核');
 }
 function applyNote(){
   const c=noteCandidate;
   if(!c||!$('plReviewed')?.checked||c.source!==$('plText').value||c.meter!==$('plSupply').value)
    throw Error('请先核对两条原文及测量条件');
   const checked=ConditionNotes.inspect(c.source,c.response);
   if(!checked.ready)throw Error('缺少完整证据，未填入任何读数。');
   $('plBudget').value=String(checked.budgetUA);
   $('plMeasured').value=String(checked.measuredUA);
   resetNote();$('plText').value='';
   $('plEvidence').closest('details').open=false;
   $('plMeasured').focus();toast('已填入候选。保存前请再次确认数字和误差。');
 }
 function meterDialog(){
   resetNote();
   const {env,log,result}=read(),p=plan();
   const nets=Object.keys(result.power.rails).filter(k=>k!==result.analysis.circuit.ground);
   const choices=[['','仅记录整板读数'],...nets.map(v=>[v,v])];
   if(env.meterNet&&!nets.includes(env.meterNet))choices.push([env.meterNet,env.meterNet]);
   showDialog('电流与表计',text('请使用同一供电位置、同一休眠阶段的读数。只知道整板电流时，可暂不选电源网络。')+
    fields(pick('plSupply','电流测量电源',choices,env.meterNet||''),field('plBudget','目标电流 (µA)',env.budgetUA),field('plMeasured','基准电流 (µA)',read().sim?'':env.measuredUA))+
    fields(field('plDi','单次电流误差 ±µA',p.errorUA),field('plDv','单次电压误差 ±V',p.errorV),field('plMeterR','电压表输入阻抗 (MΩ)',env.meterMOhm??10))+
    text('默认 10 MΩ、±2 µA 与 ±0.02 V 只是演示设置。请按实际量程、仪表规格和重复性调整。')+
    (log?hint('当前有一段'+(log.synthetic?'合成':'本地')+'波形。保存手填值后暂停使用波形均值。'):'')+
    more('从测试记录提取目标与实测',text('粘贴原文或选择本地文件。每行写清整板或整机、休眠状态、目标或实测、一项数值和单位。空行或【工况名称】分组。')+
     '<div class="pl-notes"><label>测试记录原文（最多 40 行、2400 字）<textarea rows="5" id="plText" spellcheck="false" autocomplete="off" placeholder="请粘贴有明确电流单位的记录"></textarea></label>'+
     actions(btn('plParseNotes','从原文提取'))+
     '<label>或导入 UTF-8 笔记 TXT、模型候选 JSON<input type="file" id="plEvidence" accept=".txt,.json"></label>'+
     text('在本机逐行核对。模型只提供行号。保存和导出仅使用两项数值，不附原文。')+
     '<div aria-live="polite"><div id="plAlternatives"></div><div id="plCitations"></div></div></div>')+
    actions(btn('plSaveMeter','保存读数','primary'),btn('config','设置各路供电')));
   const editor=$('plText');
   editor.addEventListener('input',resetNote);
   $('plSupply').addEventListener('change',resetNote);
   $('panel').addEventListener('close',()=>{
    editor.value='';
    if(editor===$('plText'))resetNote();
   },{once:true});
 }
 function saveMeter(){
   const {env}=read(),next=cl(env);
   const meter=$('plSupply').value;
   for(const [k,id] of [['budgetUA','plBudget'],['measuredUA','plMeasured'],['errorUA','plDi'],['errorV','plDv'],['meterMOhm','plMeterR']]){
    const v=number(id);if(v==null)delete next[k];else if(v<0||k==='meterMOhm'&&(v<=0||v>1e8))throw Error('请核对误差、读数和电压表输入阻抗');else next[k]=v;
   }
   if(meter)next.meterNet=meter;else delete next.meterNet;
   delete next.repeatUA;
   if(next.lossFloor)delete next.lossFloor.wholeInput;
   if(meter!==(env.meterNet||'')){delete next.experiments;delete next.branchTest}
   book().waveBound=false;book().lab=false;
   change(next,false,read().sim);redirect('plan');
 }
 function testDialog(t,p,demo=false){
    if(!t||p.restricted)throw Error('请先核实供电与安全条件');
    const prev=p.history.find(v=>v.active&&v.record.key===t.key)?.record||{};
    const teach=demo||p.lab,state=read();
    const rec=demo?{}:prev;
    const a=t.action,before=demo?320:rec.i0??p.measured;
    const suggested=t.kind==='branch'&&t.probe?.id!=='R4'&&t.qualified?Math.max(0,320-t.estimateUA):319;
    let body=(teach?box('演练模式　以下记录仅供演示，切换到本地记录后不参与判断。','risk'):'')+text(h(t.test))+ports(t,7);
    if(a==='pad'){
     body+=fields(field('plU0',t.channels[0].io+' 供电脚 (V)',demo?.04:rec.u0),...t.channels.map((q,i)=>field('plPin'+i,q.key+' '+q.net+' (V)',demo?(i?.1:.51):rec.readings?.[q.key])))+
       text('记录同一时刻对地电压。不要把悬空的供电脚直接填成 0 V。');
    }
    if(a==='trace')body+=fields(field('plU0',t.rail+' 操作前 (V)',demo?2.1:rec.u0),field('plU1',t.rail+' 操作后 (V)',demo?.04:rec.u1));
    if(a==='branch'){
       body+=fields(field('plU0','接表压降 (V)',rec.u0,t.probe.red+' 减 '+t.probe.black),field('plMOhm','输入阻抗 (MΩ)',rec.meterMOhm??t.probe.inputMOhm))+
        text(h(t.expected));
    }
    if(a!=='pad'){
      body+=fields(field('plI0','操作前整板电流 (µA)',before),field('plI1','操作后整板电流 (µA)',demo?(a==='branch'?num(suggested,2):42):rec.i1));
    }
    body+=fields(...(a==='pad'?[]:[field('plErrI','单次电流误差 ±µA',rec.di??p.errorUA)]),...(a==='mode'?[]:[field('plErrV','单次电压误差 ±V',rec.dv??p.errorV)]),
     field('plNote','备注',demo?'演练读数':rec.note,'改动、量程、负载或唤醒条件','text'));
    if(a!=='pad')body+=flag('plBoundary','前后测量位置、供电、负载和工作阶段一致',demo||rec.sameBoundary)+flag('plSingle','确认只改变了这一项条件',demo||rec.oneChange);
    body+=actions(btn(teach?'plSaveLab':'plSave','记录并更新排查顺序','primary',t.key),
     ...(!demo&&state.item.id!=='input'?[btn('plExample','试填演练','',t.key)]:[]));
    showDialog((teach?'演练 · ':'')+t.title,body);
 }
 function submit(t,p,lab){
    const readings=Object.fromEntries((t.channels||[]).map((q,i)=>[q.key,number('plPin'+i)]).filter(([,v])=>v!=null));
    const data={u0:number('plU0'),u1:number('plU1'),i0:number('plI0'),i1:number('plI1'),di:number('plErrI'),dv:number('plErrV'),readings,
     meterMOhm:number('plMOhm'),sameBoundary:$('plBoundary')?.checked,oneChange:$('plSingle')?.checked,
     origin:lab?'simulation':'entered',note:$('plNote').value,at:new Date().toISOString()};
    const r=Triage.makeRecord(p,t,data),b=book();
    if(b.records.length>=500)throw Error('已达到 500 条，请先导出保存');
    b.records.push(r);b.lab=lab;redirect('plan');toast('已记录。下次打开前请导出本地记录。');
 }
 let showing=[];
 function pins(t,query=''){
   const c=read().result.analysis.circuit,all=[],target=new Set(t?.points||[]),nets=new Set(t?.nets||[]);
   const q=query.trim().toLowerCase();
   for(const u of c.parts)for(const x of u.pins){
     if(!x.net&&!q&&!target.has(u.id+'.'+x.no))continue;
     const at=u.id+'.'+x.no,exact=target.has(at),linked=nets.has(x.net),match=[at,x.name,x.net,u.value,u.mpn].join(' ').toLowerCase().includes(q);
     if(q?!match:t&&!linked&&!exact)continue;
     all.push({rank:exact?0:linked?1:2,at,x,u});
   }
   all.sort((a,b)=>a.rank-b.rank||a.x.net.localeCompare(b.x.net)||a.at.localeCompare(b.at));
   const canTrace=c.format==='JLCEDA'&&!read().result.mux;
   const out=rows(['位号.脚号','引脚名','网络','型号或参数','来源'],all.slice(0,180).map(({rank,at,x,u})=>[canTrace?btn('pfLocate',at,'mono',at):'<b class="mono">'+h(at)+'</b>',h(x.name||'—'),h(x.net||'无网络'),h(u.mpn||u.value||'—'),u.dnp?tag('','未装'):rank===0?tag('ok','测点'):rank===1?tag('ask','同网'):'网表']));
   const map=read().item.map;
   showing=q?all.slice(0,16).map(k=>k.at):t?.points||[];
   const figure=map?PinMap.display(map,showing,h,''):'';
   showDialog('在网表中定位','<div id="plFigure">'+figure+'</div>'+text('按位号、引脚号、网络名或器件型号搜索。'+(canTrace?'点表中脚号可查看所有同网端点。':'')+'位置来自逻辑连接，请与板上的封装编号核对。')+
    '<div class="pl-find">'+field('plSearch','查找',query,'例如 U2.6、USB_5V 或 R3','search')+btn('plSearchGo','查找','primary',t?.key||'')+btn('plPins',t?'回到测点':'全部','',''+(t?.key||''))+'</div>'+
    (all.length?text('找到 '+all.length+' 个端点'+(all.length>180?'，仅列前 180 个，请进一步筛选。':'。'))+out:text('未匹配到引脚，请简化关键词。')));
   $('plSearch').onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();pins(t,$('plSearch').value)}};
 }
 function details(t,p){
   showDialog(t.title,text(h(t.why))+ports(t)+box('<b>怎样测</b><p>'+h(t.test)+'</p>')+text(h(t.expected))+(t.assessment?hint(h(t.assessment.message)):'')+
    actions(entry(t),btn('plPins','定位引脚','',t.key),btn('plFocus','查看电路分析','',t.key)));
 }
 function replaceLog(log){
   const b=book();
   b.waveBound=b.sameBoundary=b.oneChange=false;b.after=null;
   b.lab=!!log?.synthetic;
   if(log&&!log.synthetic&&read().fw?.synthetic)setFW(null);
   setLog(log);
 }
 function recalculate(threshold,ms){
   const {log}=read(),b=book();
   if(!log?.series)throw Error('请重新导入原始采样');
   const a=log.series,second=b.after,joinMS=ms??log.report?.bursts?.joinMS;
   if(second&&!second.series)throw Error('请重新导入复测 CSV 或移除复测记录。');
   if(second?.series){
     const {first,second:next}=CurrentLog.pair(a,second.series,{threshold,joinMS,from:log.window?.from,to:log.window?.to,afterFrom:second.window?.from,afterTo:second.window?.to});
     log.report=first;second.report=next;
   }else{
     log.report=CurrentLog.analyze(CurrentLog.windowed(a,log.window?.from,log.window?.to),threshold,joinMS);
   }
   if(log.sync)SyncTrace.attach(log,read().result.analysis.circuit,log.sync.mapping,log.sync.stats.auto?undefined:log.sync.stats.edgeUS);
   b.waveBound=b.sameBoundary=b.oneChange=false;
 }
 async function importAfter(f){
   if(!f)return;
   const {log,item}=read();if(!log)throw Error('请先导入第一段电流 CSV');
   const next=await LogFile.read(f,log.report.threshold,log.report.bursts?.joinMS);
   if(!next||item!==read().item||log!==read().log)return;
   const b=book();b.after=next;b.oneChange=b.sameBoundary=false;
   if(log.series)recalculate(log.report.automated?null:log.report.threshold);
   redirect('wave');toast('请确认前后采样和单变量条件');
 }

 function wave(){
    const p=plan(),b=book(),{log,fw,item}=read(),w=log?.report,m=fw?.synthetic&&!log?.synthetic?[]:Timing.match(w,fw),second=b.after?.report,c=p.comparison;
    let result='';
    if(w){
     const finish=c?(c.verdict==='review'?tag('ask','仅展示差值'):c.verdict==='lower'?tag('ok','电流下降'):c.verdict==='higher'?tag('risk','电流增加'):tag('','未见显著变化')):'';
     const paired=second?metrics([['前段均值',UA(w.mean)],['后段均值',UA(second.mean)],['均值下降量',UA(c.delta)],['两次误差之和',UA(c.bound)]])+
       '<div class="pl-plot">'+waveGraph(w,second)+'</div>'+text('<span class="pl-green">● 前段</span>　<span class="pl-amber">● 后段</span>　'+(Math.abs(second.duration-w.duration)>w.duration*1e-6?'窗口时长不同，图中仅展示前段。':'两条包络按各自起点对齐。'))+
       '<div class="sq-cost-table">'+rows(['分段指标','操作前','操作后','前减后'],[['低电流段均值',UA(w.base),UA(second.base),UA(c.baseline)],['活动额外贡献',UA(w.excess),UA(second.excess),UA(c.activity)],['高电流段数',w.count,second.count,w.count-second.count],['记录时长',num(w.duration,5)+' s',num(second.duration,5)+' s','—']])+'</div>'+
       api.burstUI.difference(w,second,c)+box(h(c.note)+(c.problems.length?'<br>'+h(c.problems.join('。'))+'。':'')+(c.used&&isnum(c.residual)?'<br>复测后超出目标 '+UA(c.residual)+'。':''),c.problems.length?'ask':c.verdict==='lower'?'ok':'risk'):'';
     const edit=log.series?more('去掉启动时段或截取指定窗口',text('按每份文件的起点填写相对秒数。结束留空表示取到末尾。请让首尾落在平稳时段。')+
        fields(field('plFrom','开始 (s)',log.window?.from??0),field('plTo','结束 (s)',log.window?.to,'到末尾'))+
        actions(btn('plRange','重算窗口'),btn('plRangeAll','恢复全段'))):'';
     const positive=w.kind!=='review'&&!w.edge&&w.points>=10;
     result+=card('前后波形对照',text('前段　'+h(log.title)+(second?'<br>后段　'+h(b.after.title):'。导入相同时间跨度的复测文件，比较持续耗电和短时活动。'))+
       (b.after?.info?.assumption?hint('后段　'+h(b.after.info.assumption),'amber'):'')+(c?.synthetic?hint('演练对照，不计为设备实测。','amber'):'')+paired+
       actions(btn('plLoadAfter',second?'更换后段 CSV':'导入复测 CSV','primary'),...(second?[btn('plClearAfter','移除后段')]:[]),
         ...(second?.bursts?.state==='ok'&&b.after?.series?[btn('plAfterGroups','导出复测逐组 CSV')]:[]),
         ...(log.synthetic&&!log.info?.declaredSynthetic&&!second?[btn('plSamplePair','演示一次复测')]:[]),btn('waveLoad','更换前段 CSV'))+
       edit+(positive?flag('plWaveBound',log.synthetic?'将均值用于演练排查':'确认前段与本板目标处于同一测量边界与工况，用均值作为基准',b.waveBound):text('波形质量或窗口边界需复核，暂不将均值用于排查。'))+
       (second?flag('plWaveSame','两次的供电、测量边界和工作阶段一致',b.sameBoundary)+flag('plWaveSingle','仅改变了一项待验证条件',b.oneChange):'')+
       actions(btn('plBind','应用到排查清单','primary'),btn('plMeter','设置目标与误差','linkbtn')),finish);
    }
    const table=fw?.timers?.length?rows(['源码行','配置函数','设定时间','与波形对照'],fw.timers.slice(0,20).map(q=>[h(q.line),h(q.api),num(q.seconds,6)+' s',m.some(t=>t.line===q.line&&t.seconds===q.seconds)?tag('ok','周期接近'):tag('','未匹配')])):'';
    result+=card('对照唤醒定时器',text(fw?h(fw.name)+'　'+fw.hits.length+' 条文本线索。'+(fw.synthetic?'这是合成固件片段。':''): '将 C/C++ 中的定时设置与波形周期对照，仅保留线索和行号。')+
      table+(m.length?hint('第 '+m[0].line+' 行配置 '+num(m[0].seconds,5)+' s，观测间隔 '+num(w.period,5)+' s。需要改变单个条件复核，时间接近不能证明中断源。','green'):fw?text('未找到与周期匹配的已支持常量表达式。'): '')+
      actions(btn('fwLoad','选择固件片段'),...(fw?[btn('fwClear','移除线索')]:[]),...(item.id!=='input'?[btn('plCode','下载演练片段')]:[]))+
      more('识别范围',text('仅提取单行 '+ext(Timing.source,'ESP-IDF 定时唤醒')+' 的微秒参数，支持部分整数常量、简单对象宏、加法、乘法与括号。周期容许差取 10% 和两个典型采样间隔中的较大值。未模拟预处理、整数溢出、运行时分支或外设状态。')));
    return result;
 }
 function tryPair(){
   const {log}=read();
   if(!log?.synthetic||log.info?.declaredSynthetic)throw Error('仅内置示例可自动生成对照数据');
   const b=book();
   const first=CurrentLog.fromText('pulse-simulated.csv',CurrentLog.sample()),last=CurrentLog.fromText('post-simulated.csv',CurrentLog.sample(true));
   const paired=CurrentLog.pair(first.series,last.series);first.report=paired.first;last.report=paired.second;
   setLog(first);b.after=last;b.waveBound=b.sameBoundary=b.oneChange=b.lab=true;
   redirect('plan');toast('演练复测完成，已更新排查顺序');
 }
 async function act(a,k){
  const p=plan(),t=p.items.find(q=>q.key===k),b=book(),{log,item,result,env}=read();
   if(['plSupply','plApplySupply','plClearSupply'].includes(a))return supply.act(a,k);
   if(a.startsWith('plLoss'))return loss.act(a,k,p,b);
   if(a.startsWith('plIso'))return isolate.act(a,k);
   if(a.startsWith('plSb'))return standby.act(a,k);
   if(a.startsWith('plLed'))return lights.act(a,k);
   if(a.startsWith('plDiv'))return divider.act(a,k);
   if(a.startsWith('plOff'))return divider.off.act(a,k);
   if(a==='plDesign')return showDialog('投板前复核',beforePanel(true));
   if(a==='plBattery')return batteryDialog(result.preflight.batteries.find(q=>q.id===k));
   if(a==='plBatCalc')return batteryCalc(result.preflight.batteries.find(q=>q.id===k));
  if(a==='plMeter')return meterDialog();
  if(a==='plParseNotes')return parseNotes();
  if(a==='plChooseNote')return chooseNote(Number(k));
  if(a==='plUseEvidence')return applyNote();
  if(a==='plSaveMeter')return saveMeter();
  if(a==='plAfterGroups')return download('SenseQ-after-bursts.csv',CurrentLog.groupCSV(b.after),'text/csv');
  if(a==='plCostPair'){
    if(item.id!=='timed'||!log?.synthetic||log.info?.declaredSynthetic)throw Error('仅可从内置演练开始。');
    const x=CurrentLog.fromText('frequency-synthetic.csv',CurrentLog.equalMean());
    const y=CurrentLog.fromText('charge-synthetic.csv',CurrentLog.equalMean(true));
    const pair=CurrentLog.pair(x.series,y.series);
    x.report=pair.first;y.report=pair.second;replaceLog(x);b.after=y;
    b.lab=b.waveBound=b.sameBoundary=b.oneChange=true;
    if(read().fw?.synthetic)setFW(null);
    redirect('wave');document.querySelector('.sq-offset')?.scrollIntoView({block:'center'});return;
  }
  if(a==='plSamplePair')return tryPair();
  if(a==='plLoadAfter')return $('afterFile').click();
  if(a==='plClearAfter'){b.after=null;b.oneChange=b.sameBoundary=false;refresh();return}
  if(a==='plCode')return download('timer-simulated.cpp',Timing.sample(),'text/plain');
  if(a==='plBind'){
    b.waveBound=!!$('plWaveBound')?.checked;
    b.oneChange=!!$('plWaveSingle')?.checked;
    b.sameBoundary=!!$('plWaveSame')?.checked;
    b.lab=!!log?.synthetic&&b.waveBound;
    redirect('plan');return;
  }
  if(['plRange','plRangeAll','plPeak'].includes(a)){
    let range=a==='plRange'?{from:number('plFrom')??0,to:number('plTo')}:undefined;
    if(a==='plPeak'){
      const win=log?.report?.windows?.top[Number(k)],offset=log?.window?.from||0;
      if(!win||b.after)throw Error('请先移除对照或手工选择两条波形共同的时段');
      range={from:offset+win.from,to:offset+win.to};
    }
    if(!log?.series)throw Error('请重新导入原始 CSV');
    if(b.after&&!b.after.series)throw Error('请重新导入后段原始 CSV 或移除后段');
    for(const file of [log,b.after].filter(Boolean))CurrentLog.windowed(file.series,range?.from,range?.to);
    log.window=range;if(b.after)b.after.window=range;
    recalculate(null);refresh();toast('已按新窗口复算，请重新确认比较条件');
    if(a==='plPeak'||a==='plRangeAll')document.querySelector('#main .graph')?.scrollIntoView({block:'center'});
    return;
  }
  if(a==='plLive'){
    b.lab=b.waveBound=false;
    if(log?.synthetic){b.after=null;setLog(null)}
    if(read().fw?.synthetic)setFW(null);
    redirect('plan');return;
  }
  if(a==='plEntry'||a==='plExample')return testDialog(t,p,a==='plExample');
  if(a==='plSave'||a==='plSaveLab')return submit(t,p,a==='plSaveLab');
  if(a==='plPins')return pins(t);
  if(a==='plSpot'){$('plFigure').innerHTML=PinMap.display(item.map,showing,h,k);return}
  if(a==='plSearchGo')return pins(t,$('plSearch').value);
  if(a==='plDetail')return details(t,p);
  if(a==='plFocus')return redirect('diagnose');
  if(a==='plUndo'){b.records.pop();redirect('plan');toast('最近一条读数已撤销，重新计算了排查顺序');return}
  if(a==='plMarkdown')return download('SenseQ-'+item.id+'-checklist.md',Labbook.checklist(item.name,result,p,env,{log,drc:item.drc,project:item.project}),'text/markdown');
 }
 return {enter,plan,restore,snapshot,beforeUpdate,draw,act,wave,replaceLog,recalculate,importAfter,loadNote,paired:()=>!!book()?.after};
}
