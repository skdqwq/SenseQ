'use strict';
// Conditional checks on the actual pins. A connector is never a short.
// A rail name, component value or pin number alone cannot establish a current path.
const Bench=(()=>{
 const scope=typeof require==='function'?require('./scope-voltage.js'):ScopeVoltage;
 const finite=Number.isFinite,nonempty=x=>[...new Set(x.filter(Boolean))];
 const labels={dmm:'万用表',scope:'万用表和示波器',logic:'万用表和逻辑分析仪',power:'万用表和功耗分析仪'};
 const code=v=>String(v||'').replace(/[\s_/-]/g,'').toUpperCase();
 const fmt=(v,n=3)=>String(+v.toFixed(n)),ua=v=>fmt(v,2)+' µA';
 const signal=/^(?:SCL|SDA|I2CSCL|I2CSDA|INT|INTN|RESET|RST|IRQ|CS|NCS|ALERT|GPIO\d*)$/;
 const rated=/^(VDD|VCC|VBAT|VDDIO|VIN|AVDD|DVDD|IOVDD)\d*$/;
 const addr=(q,p)=>q.id+'.'+p.no;
 function netlist(c){
   const parts=c.parts.filter(q=>!q.dnp),nets=new Map(),byId=new Map(),terminals=new Map(),res=new Map();
   const at=n=>nets.get(n)||[],pins=n=>at(n).map(t=>t.pin);
   for(const q of parts){
     byId.set(q.id,q);
     for(const p of q.pins)if(p.net){
       const point=q.port&&q.pins.length===1;
       const row={q,p,pin:addr(q,p),net:p.net,point,score:point?0:q.port?1:q.kind==='R'?2:q.kind==='C'?3:4};
       if(!nets.has(p.net))nets.set(p.net,[]);
       nets.get(p.net).push(row);
       terminals.set(row.pin,terminals.has(row.pin)?null:row);
     }
   }
   const rank=(a,b)=>a.score-b.score||a.pin.localeCompare(b.pin,'en',{numeric:true});
   for(const rows of nets.values())rows.sort(rank);
   const tol=new Map(c.params.filter(t=>t.kind==='element').map(t=>[t.id,t]));
   for(const e of c.elements){
     if(e.type!=='R'||!finite(e.value)||e.value<=0||e.externalLoad||e.a===e.b)continue;
     const q=byId.get(e.id);
     if(q?.kind!=='R'||q.pins.length!==2||![e.a,e.b].every(n=>q.pins.some(p=>p.net===n)))continue;
     res.set(q.id,{...e,spread:tol.get(e.id)?.tol??null});
   }
   const preferred=(n,fallback)=>at(n).find(t=>t.point)?.pin||fallback||at(n)[0]?.pin;
   return {parts,nets,at,pins,byId,terminals,res,preferred};
 }
 function links(c,net=netlist(c)){
   const out=[],g=c.ground;
   if(!g||c.format!=='JLCEDA')return out;
   const {parts,at,preferred}=net;
   const ds=(typeof require==='function'?require('./network.js'):Network).union();
   for(const e of c.elements)if((e.type==='R'&&e.value===0)||(e.type==='L'&&!e.dcr))ds.link(e.a,e.b);
   for(const u of parts){
     if(!u.port||u.pins.length!==2||![u.value,u.mpn].some(s=>/^(?:IMETER|AMMETER|CURRENTMETER|CURRENTTEST|电流表|测流|电流测试)$/.test(code(s))))continue;
     const a=u.pins.find(p=>/^(IN|VIN|INPUT)$/.test(code(p.name)));
     const b=u.pins.find(p=>/^(OUT|VOUT|OUTPUT)$/.test(code(p.name)));
     if(!a?.net||!b?.net||new Set([g,a.net,b.net].map(ds.find)).size!==3)continue;
     if([a,b].some(p=>!at(p.net).some(t=>t.q!==u&&!t.point)))continue;
     const feed=at(a.net).filter(({q,p})=>q!==u&&q.port&&q.pins.length===2&&/^(IN|VIN|INPUT|VCC|VDD|PLUS|\+)$/.test(code(p.name))&&q.pins.some(z=>z.net===g));
     const powerPins=n=>at(n).filter(({q,p})=>!q.port&&rated.test(code(p.name))).map(t=>t.pin);
     const parallel=at(a.net).filter(({q})=>q!==u&&q.pins.some(p=>p.net===b.net)&&q.kind!=='C').map(t=>t.q.id);
     out.push({id:u.id,from:a.net,to:b.net,input:addr(u,a),output:addr(u,b),feeds:feed.map(t=>t.pin),
       ground:g,ref:preferred(g),point:preferred(b.net,addr(u,b)),upstream:powerPins(a.net),downstream:powerPins(b.net),parallel:nonempty(parallel)});
   }
   return out.sort((a,b)=>a.id.localeCompare(b.id,'en',{numeric:true}));
 }
 function atMeter(c,env,pin,voltage){
   const m=links(c).find(t=>t.output===pin);
   if(!m||m.parallel.length)throw Error('需指定网表中独立串联测流口的输出脚，并排除旁路。');
   if(!finite(voltage)||voltage<=0||voltage>1e4)throw Error('请填写该测流口下游对参考端的正电压，不能沿用上游电压。');
   if(env.lossFloor?.wholeInput)throw Error('已有整板对照。请先取消整板绑定，再改测流位置。');
   return {...env,meterNet:m.to,sleep:{...env.sleep,[m.to]:voltage}};
 }
 function boundary(list,measured,needsV){
   const single=list.length===1,m=list[0];
   const source=single&&m.feeds.length===1?m.feeds[0]+'（'+m.from+'）':m.from;
   const q=single?(source+' 位于 '+m.id+' 上游，'+m.output+' 通往 '+m.to+'。'+
     (m.upstream.length?m.upstream.join('、')+' 从上游取电，这部分供电电流不经过 '+m.id+'。':'')+
     (m.parallel.length?'另有 '+m.parallel.join('、')+' 跨接两侧，先排除旁路。':'')):'网表中有 '+list.length+' 个测流口，无法靠读数选定位置。';
   return {kind:'boundary',action:'boundary',priority:5.5,label:'测量位置',key:JSON.stringify(['boundary',list.map(t=>t.output)]),
     title:needsV?'补充 '+m.to+' 的实际电压':single?'先区分 '+m.from+' 输入与 '+m.id+' 下游电流':'先确认电流表接在哪一路',
     why:(finite(measured)?'已有 '+ua(measured)+' 读数。':'')+q,
     points:nonempty(list.flatMap(t=>[...t.feeds,t.input,t.output,t.point,t.ref,...t.upstream])),nets:nonempty(list.flatMap(t=>[t.from,t.to,t.ground])),
     path:single?[m.from,m.id,m.to]:[],
     test:single?'核对电流表实际串接处。测下游电压用电压档，'+m.point+' 对 '+m.ref+'。换线先断电，电流档不可并在电源两端。':'按接线选择测流口和下游电压。换线先断电。',
     expected:'上游、下游和不同工作阶段的读数分开保存。只做推演时，不填基准电流。'};
 }
 function inspect(r,env,measure={}){
   const c=r.analysis.circuit,p=r.power.passive,g=c.ground,instrument=env.instrument??'scope';
   if(typeof instrument!=='string'||!Object.hasOwn(labels,instrument))throw Error('仪器可选 dmm、scope、logic 或 power');
   const bench={instrument,label:labels[instrument],links:[],tasks:[],pending:false};
   if(!g||c.format!=='JLCEDA')return bench;
   const net=netlist(c),{at,res,parts,preferred}=net;
   const meter=env.meterNet||measure.whole||'',measured=measure.measured,budget=p.budget;
   const v=meter&&r.power.rails[meter]?.declared?r.power.rails[meter].sleep:null;
   const ports=bench.links=links(c,net);
   const unbound=ports.filter(t=>!meter||meter===t.to&&!finite(v));
   if(unbound.length&&!measure.whole){
     bench.tasks.push(boundary(unbound,measured,!!meter));bench.pending=true;
     return bench;
   }
   if(!meter||!finite(v)||v<=0||meter===g)return bench;
   const gap=finite(measured)&&finite(budget)?Math.max(0,measured-budget):null;
   const clear=finite(gap)&&gap>p.error;
   const baseline=p.branches.filter(q=>q.rail===meter&&q.allDeclared&&q.exclusive).reduce((x,q)=>x+q.ua,0);
   const strong=clear&&baseline+p.error<gap;
   const seen=new Set(),ref=preferred(g);
   const resistorPin=(e,n)=>addr(net.byId.get(e.id),net.byId.get(e.id).pins.find(t=>t.net===n));
   const other=(e,n)=>e.a===n?e.b:e.a;
   const free=n=>n&&n!==g&&n!==meter&&!Object.hasOwn(c.rails,n)&&!Object.hasOwn(env.sleep||{},n);
   function add(type,rs,data){
     const e=rs[0],ids=rs.map(t=>t.id),R=rs.reduce((a,t)=>a+t.value,0);
     const {redNet,blackNet,gate,gateNet,node,device,control,pins=[],parallel=false}=data;
     const red=preferred(redNet,resistorPin(e,redNet)),black=preferred(blackNet,resistorPin(e,blackNet));
     const fullUA=v/R*1e6,neededV=clear?gap*e.value/1e6:null;
     if(!finite(fullUA)||fullUA<=0||neededV!=null&&!finite(neededV))return;
     const key=JSON.stringify(['path',type,meter,g,device,ids,redNet,blackNet,gateNet]);
     if(seen.has(key))return;seen.add(key);
     const sw=type==='high'||type==='low',grounded=type==='high',jumper=type==='return';
     const sense=jumper&&control?preferred(node,resistorPin(e,node)):null;
     const path=[meter,...(grounded?[device]:[]),...ids,...(grounded||!device?[]:[device]),g];
     const rTol=e.spread;
     const alternatives=gateNet?at(gateNet).filter(t=>t.pin!==gate&&(t.q.kind==='R'||t.q.port)).map(t=>t.pin):[];
     const model={type,id:e.id,rail:meter,voltage:v,ohms:e.value,tol:rTol,seriesOhms:R,baselineUA:measured??null,baselineError:p.error,redNet,blackNet,red,black,ref,gate,gateNet,device,control,
       sense,fullUA,gap,neededV,parallel,grounded,alternatives,points:nonempty([red,black,gate,sense,...pins,ref])};
     const label=sw?'开关负载':jumper?pins.length?'上拉与可选回路':'可选分压回路':'信号上拉';
     const why=sw?'若 '+device+' 导通且压降可忽略，'+e.id+' 约 '+ua(fullUA)+'。':
       jumper?'若 '+control+' 回到 '+g+'，中点无其他负载，串联支路约 '+ua(fullUA)+'。':'若信号被拉到 '+g+'，'+e.id+' 约 '+ua(fullUA)+'。';
     const ability=clear?'本次超出目标 '+ua(gap)+'。'+
       (fullUA<gap-p.error?'在上述条件下，这条支路单独不足以解释差额。':
       '若全由 '+e.id+' 中的电流解释，其平均压降需约 '+fmt(neededV*1000,2)+' mV。'):'';
     const guide='万用表用直流电压档，红表笔接 '+red+'，黑表笔接 '+black+'。';
     const dual='示波器 CH1 接 '+gate+'（'+gateNet+'），CH2 接 '+red+'（'+redNet+'）。仅在确认 '+g+' 可接保护地时，两路地夹都接 '+ref+'。'+(alternatives.length?'若 '+gate+' 被挡，可改用同网的 '+alternatives[0]+'。':'');
     const test=instrument==='scope'&&grounded?dual:guide+
       (instrument==='logic'&&sw?'逻辑通道可辅助标记 '+gate+' 的状态，不能代替压降。':
        instrument==='power'?'同步保留 '+meter+' 端的电流 CSV，核对是否有周期活动。':'')+
       (jumper?'查 '+control+' 的实际电位，勿短接未知节点。':'');
     const expected=sw?(grounded&&instrument==='scope'?'对照两路边沿并记录完整周期，按 CH2 的时间平均电压和阻值估算电阻电流。':'先区分稳态与脉冲。万用表显示值未必是整周期均值。')+
       '网表未给出实际开关状态。'+(parallel?'同网还有其他器件，不能据此认定开关电流。':''):
       (jumper?'对地测 '+sense+'，条件成立时分压点约 '+fmt(v*rs[1].value/R,4)+' V。':'核对信号电平与外部驱动。')+
       (pins.length?'另有 '+pins.join('、')+' 接入，偏离分压值时先查引脚状态。':'')+'不把假设值扣出总电流。';
     const covers=strong&&fullUA>=gap-p.error&&!parallel;
     const priority=covers?9.5:(strong||!finite(measured)||!finite(budget))&&fullUA>Math.max(baseline,2*p.error)?11.7:clear?18:13.5;
     bench.tasks.push({kind:'path',action:'path',label,key,priority,model,points:model.points,nets:nonempty([meter,gateNet,redNet,blackNet,control,g]),
       path,title:sw?'核对 '+device+' 控制的 '+e.id+' 负载':jumper?'核对 '+ids.join('、')+' 的回路状态':'测 '+e.id+' 的上拉压降',
       why:why+ability,test,expected});
   }
   // Require symbol pin names. Never guess S/D or polarity from a part number.
   for(const u of parts){
     if(u.port||u.pins.length!==3)continue;
     const role=re=>u.pins.find(t=>re.test(code(env.roles?.[u.id]?.[t.no]||t.name)));
     const s=role(/^(S|SOURCE)$/),d=role(/^(D|DRAIN)$/),a=role(/^(G|GATE)$/);
     if(!s||!d||!a||!free(d.net)||!a.net||new Set([s.net,d.net,a.net]).size!==3)continue;
     const hi=s.net===meter;
     if(!hi&&s.net!==g)continue;
     const end=hi?g:meter;
     for(const t of at(d.net)){
       const e=res.get(t.q.id);if(!e||other(e,d.net)!==end)continue;
       add(hi?'high':'low',[e],{device:u.id,redNet:hi?d.net:meter,blackNet:hi?g:d.net,gate:preferred(a.net,at(a.net).find(p=>p.q.port)?.pin||addr(u,a)),gateNet:a.net,
         parallel:at(d.net).some(p=>!p.point&&p.q!==u&&p.q!==t.q)});
     }
   }
   const used=new Set();
   for(const u of parts){
     if(!u.port||u.pins.length!==2||![u.value,u.mpn].some(s=>/^(SHUNT|JUMPER|SHORTINGLINK|跳帽|跳线)$/.test(code(s)))||!u.pins.some(p=>p.net===g))continue;
     const n=u.pins.find(t=>t.net!==g)?.net;
     if(!free(n))continue;
     const feed=at(n).filter(t=>!t.point&&t.q!==u);
     if(feed.length!==1)continue;
     const bottom=res.get(feed[0].q.id);if(!bottom)continue;
     const node=other(bottom,n);if(!free(node))continue;
     const legs=at(node).filter(t=>!t.point&&t.q.id!==bottom.id),top=legs.map(t=>res.get(t.q.id)).filter(e=>e&&other(e,node)===meter);
     if(top.length!==1)continue;
     const taps=legs.filter(t=>t.q.id!==top[0].id);
     if(taps.some(t=>t.q.kind!=='IC'||!signal.test(code(t.p.name))))continue;
     add('return',[top[0],bottom],{device:u.id,redNet:meter,blackNet:node,node,control:n,pins:taps.map(t=>t.pin)});
     used.add(top[0].id);
   }
   for(const t of at(meter)){
     const e=res.get(t.q.id);if(!e||used.has(e.id))continue;
     const n=other(e,meter);if(!free(n))continue;
     const pins=at(n).filter(q=>q.q.kind==='IC'&&signal.test(code(q.p.name))).map(t=>t.pin);
     if(!pins.length||at(n).some(q=>q.q.id!==e.id&&!q.point&&!pins.includes(q.pin)))continue;
     add('pullup',[e],{redNet:meter,blackNet:n,device:pins[0],control:n,pins});
   }
   bench.tasks.sort((a,b)=>a.priority-b.priority||b.model.fullUA-a.model.fullUA||a.key.localeCompare(b.key,'en'));
   return bench;
 }
 function sample(v,out){
   if(!v||!['dmm','scope'].includes(v.method)||!finite(out.u0)||finite(out.u1)||finite(out.i1))throw Error('复核支路采集方式和电压。');
   const capture=v.method==='scope'?scope.check(v.capture):null;
   if(capture&&(capture.synthetic&&out.origin!=='simulation'||capture.meanV!==out.u0))throw Error('波形与读数或演练状态不一致。');
   if(v.gatePoint!=null&&(typeof v.gatePoint!=='string'||v.gatePoint.length>1024||!v.gatePoint.trim()||/[\x00-\x1f]/.test(v.gatePoint)))throw Error('请复核示波器控制测点。');
   return {method:v.method,representative:v.representative===true,capture,...(capture&&v.gatePoint?{gatePoint:v.gatePoint}:{})};
 }
 function assess(t,rec){
   const m=t.model,s=rec.pathSample,V=rec.u0,de=rec.dv??.02;
   const warn=message=>({state:'uncertain',label:'待复核',message});
   if(s?.gatePoint&&![m.gate,...m.alternatives].includes(s.gatePoint))throw Error('波形测点不属于当前控制网络。');
   if(!s||!finite(V)||s.capture&&!m.grounded)return warn('采集方式和电阻位置不匹配，请重新核对。');
   const a=s.capture?scope.describe(s.capture,de,m):null;
   const i=V*1e6/m.ohms,spread=m.tol==null?null:m.tol/100;
   if(!finite(i))return warn('压降或阻值超出计算范围。');
   const low=spread!=null&&spread>=0&&spread<1?Math.max(0,V-de)*1e6/(m.ohms*(1+spread)):null;
   const high=low!=null?Math.max(0,V+de)*1e6/(m.ohms*(1-spread)):null;
   const matching=finite(m.baselineUA)&&rec.i0===m.baselineUA&&rec.di===m.baselineError&&rec.sameBoundary;
   const band=finite(high)&&finite(low)?'按 ±'+fmt(de,5)+' V 和电阻 ±'+fmt(m.tol)+'%，约 '+ua(low)+' 至 '+ua(high)+'。':'未声明可用的电阻公差，仅按标称值折算。';
   const detail={meanUA:i,lowUA:low,highUA:high,matching,insufficient:false,trace:a};
   const out=(state,label,message)=>({state,label,detail,message});
   if(V < -de||V>m.voltage+de)return out('warning','先核对接线','压降超出所填电压范围。先核对极性、电压参考端和供电条件。');
   const reading=(a?.summary||'')+(a?'本窗':'该读数')+'对应 '+m.id+' 约 '+ua(i)+'。'+band;
   if(!s.representative||a?.alerts.length)return out('uncertain','仅记录窗口',reading+'请核实量程、探头倍率及稳态或完整周期。');
   if(!matching||!(m.gap>m.baselineError)||!finite(high)||m.parallel)return out('voltage','支路读数',reading+
     (m.parallel?'同网另有负载，不能换算开关电流。':!matching?'未与当前基准确认同一工况，只记录支路。':'暂不按差额排序。'));
   if(low>m.baselineUA+m.baselineError)return out('warning','先核对工况',reading+'高于同一端口基准电流，先核对量程、其他电源、测量窗口与负载变化。');
   if(high<m.gap-m.baselineError){
     detail.insufficient=true;
     return out('voltage','继续查其他路径',reading+'在所填条件下单独不足以解释超额，继续查其他路径。');
   }
   return out('voltage','值得做对照',reading+'量级可能覆盖超额。仅改一项允许改变的条件后复测，再恢复原状态检查。未推算可节省量。');
 }
 return {labels,netlist,links,inspect,atMeter,sample,assess};
})();
if(typeof module!=='undefined'&&module.exports)module.exports=Bench;
