'use strict';
// DC-only, non-invasive model of a battery tap at a receiver with a separate rail.
// Reference offset is V(battery return) minus V(local reference). All currents
// below are signed; positive residual means the rest of the node draws current.
const PowerOff=(()=>{
 const finite=Number.isFinite,fmt=(n,d=4)=>finite(n)?String(+n.toFixed(d)):'—';
 const ref={label:'ST DS5319 Rev 20，第 37 页表 7 与第 60 页 5.3.12 节',
  url:'https://www.st.com/resource/en/datasheet/stm32f103c8.pdf#page=37'};
 const gnd=/^(?:GND|VSS|VSSA|AGND|DGND)\d*$/;
 const rail=/^(?:VDDIO|IOVDD|VDD[A-D]?|AVDD|DVDD|VCCIO|VCC|VCC3V3|3V3|3\.3V)\d*$/;
 const norm=p=>String(p.name||'').toUpperCase().replace(/[\s_]/g,'');
 const term=(u,p)=>({pin:u.id+'.'+p.no,name:p.name,net:p.net});
 function paths(dividers,parts,supply,at,zero){
  const rows=[];
  for(const [tapIndex,q] of dividers.entries()){
   if(!q.series||!(q.top>0&&q.bottom>0))continue;
   const list=at.get(q.net)||[],owner=list.find(({u,p})=>term(u,p).pin===q.pin)?.u;
   if(!owner||(!q.adc&&!/^(?:IC|U|MCU)\d/i.test(owner.id)))continue;
   const selected=q.pins[0],unique=p=>owner.pins.filter(t=>t.no===p.no).length===1;
   const pins=owner.pins.filter(p=>p.net&&p.no&&unique(p)&&zero.find(p.net)!==zero.find(q.net));
   const select=r=>pins.filter(p=>r.test(norm(p))).map(p=>term(owner,p));
   const grounds=select(gnd),rails=select(rail);
   if(!rails.length||!grounds.length)continue;
   const common=grounds.filter(p=>zero.find(p.net)===zero.find(q.returnNet)).map(p=>p.pin);
   const conflicts=rails.filter(p=>grounds.some(g=>zero.find(g.net)===zero.find(p.net))).map(p=>p.pin);
   const switched=supply.filter(s=>s.source[0]===q.positive&&s.source[1]===q.negative&&s.parts[3]===owner.id);
   const targets=switched.slice(0,6).map(s=>({parts:s.parts,contact:s.contact,load:s.load,points:s.points}));
   const source=parts.get(q.id);
   if(!source)continue;
   const via=q.resistors.map(d=>d.id);
   const groundHints=grounds.map(g=>({...g,common:common.includes(g.pin)}));
   const other=q.pins.filter(p=>p.pin!==q.pin).map(p=>p.pin);
   rows.push({source:q.id,positive:q.positive,negative:q.negative,returnNet:q.returnNet,member:owner.id,
    pin:q.pin,name:selected.name,net:q.net,stm:q.stm,adc:q.adc,other,grounds:groundHints,rails,conflicts,targets,
    tapIndex,top:q.top,bottom:q.bottom,rth:q.rth,ratio:q.ratio,via,capacitors:q.capacitors,model:selected.model});
  }
  return rows;
 }
 const scalar=(v,k,lo,hi,mandatory=false)=>{
   if(v==null&&!mandatory)return null;
   if(!finite(v)||v<lo||v>hi)throw Error(k+'需为 '+lo+' 至 '+hi+' 的有限数值。');
   return v;
 };
 const bound=x=>({lo:x,hi:x,nom:x});
 function envelope(fn,params){
  const z=bound(fn(...params.map(v=>v[0]))),row=[];
  function walk(i){
   if(i===params.length){
    const n=fn(...row);
    if(!finite(n))throw Error('估算超出范围，检查电压与电阻');
    z.lo=Math.min(z.lo,n);z.hi=Math.max(z.hi,n);return;
   }
   const [v,d]=params[i];row[i]=v-d;walk(i+1);
   if(d){row[i]=v+d;walk(i+1)}
  }
  walk(0);return z;
 }
 const zone=(r,epsilon=1e-9)=>r==null?'missing':r.lo>epsilon?'positive':r.hi< -epsilon?'negative':'overlap';
 function range(r,unit,places=4){
   if(!r)return '未计算';
   if(r.lo===r.hi)return fmt(r.lo,places)+' '+unit;
   const factor=10**places;
   const a=Math.floor(r.lo*factor)/factor,b=Math.ceil(r.hi*factor)/factor;
   return fmt(a,places)+' 至 '+fmt(b,places)+' '+unit;
 }
 function describe(q){
  const targets=q.targets.map(x=>x.parts.slice(0,3).join(' → ')+' → '+x.load[0]+'（'+x.contact.join(' / ')+'）');
  return (targets.length?'候选供电通路 '+targets.join('、')+'。':'未确认可切断的供电通路。')+
    '电池端 '+q.positive+' 经 '+q.via.join('、')+' 分压，抽头接 '+q.pin+' '+q.name+
    (q.other.length?'，还接 '+q.other.join('、'):'')+'。'+(targets.length?'分压电阻仍直接接在电池两端，核对关机状态。':'');
 }
 function points(q,ground,railPin){
  return [
   {key:'sourceV',label:'电池两端',red:q.positive,black:q.negative},
   {key:'returnV',label:'返回端相对本地地',red:q.negative,black:ground.pin,common:ground.common},
   {key:'railV',label:'接收端电源',red:railPin.pin,black:ground.pin},
   {key:'tapV',label:'采样节点',red:q.pin,black:ground.pin}
  ];
 }
 function select(q,v){
   const g=q.grounds.find(t=>t.pin===v.groundPin),r=q.rails.find(t=>t.pin===v.railPin);
   if(!g||!r)throw Error('请从同一器件选择接收端电源和本地参考引脚');
   if(q.conflicts.includes(r.pin))throw Error('电源与地有同网或零欧连接，请先核查');
   return {g,r};
 }
 // Resistance and instrument parameters are common to both readings only
 // when the operator confirms the same board, tap and meter range.
 function compute(q,v){
  if(!v||typeof v!=='object'||Array.isArray(v))throw Error('关机复核需要一组条件');
  const {g,r}=select(q,v),mode=v.origin??'scenario';
  if(!['scenario','entered'].includes(mode))throw Error('请选择条件试算或手录读数');
  const tol=scalar(v.tolerancePct,'电阻公差 (%)',0,50),err=scalar(v.errorMV,'单次电压误差上界 (mV)',0,1000);
  const meter=scalar(v.meterMOhm,'电压表输入阻抗 (MΩ)',.000001,1e6);
  const meterTol=scalar(v.meterTolerancePct,'表内阻公差 (%)',0,50);
  const allowance=scalar(v.limitUA,'节点外部电流允许值 (µA)',0,1e9);
  if(!meter&&meterTol!==null)throw Error('填写表内阻公差时请同时指定输入阻抗');
  const data={origin:mode,source:q.source,pin:q.pin,groundPin:g.pin,railPin:r.pin,tolerancePct:tol,errorMV:err,meterMOhm:meter,meterTolerancePct:meterTol,limitUA:allowance};
  const errV=(err??0)*.001;
  const dv=(value,k=1)=>[value,errV*k],res=(x,d)=>[x,x*(d??0)/100];
  // Work in V, ohm and µA. The KCL residual excludes the voltmeter branch.
  const rs=[res(q.top,tol),res(q.bottom,tol)];
  if(meter)rs.push(res(meter*1e6,meterTol));
  const kcl=(s,d,x,a,b,m)=>((s+d-x)/a+(d-x)/b)*1e6-(m?x/m*1e6:0);
  const oc=(s,d,a,b)=>d+s*b/(a+b);
  const notes=[],full=tol!=null&&err!=null,measured=mode==='entered';
  const ready=full&&meter!=null&&meterTol!=null;
  function phase(z){
   if(!z||typeof z!=='object'||Array.isArray(z))throw Error('工况格式无效');
   const s=scalar(z.sourceV,'电池电压 (V)',.000001,100,true);
   if(s<=errV)throw Error('电池电压需大于给定的误差上界');
   const tap=scalar(z.tapV,'采样点电位 (V)',-100,100,measured);
   if(g.common&&z.returnV!=null&&z.returnV!==0)throw Error('已按同一返回端计算，请先核对参考脚和电压差');
   const d=g.common?0:scalar(z.returnV,'返回端电位差 (V)',-100,100,measured);
   const supply=scalar(z.railV,'接收端供电 (V)',0,100,measured);
   const deltaOff=g.common?0:1;
   const inRef=envelope(oc,[dv(s),[0,0],...rs.slice(0,2)]);
   const open=d==null?null:envelope(oc,[dv(s),dv(d,deltaOff),...rs.slice(0,2)]);
   const gap=open&&supply!=null?{lo:open.lo-supply-errV,hi:open.hi-supply+errV,nom:open.nom-supply}:null;
   const threshold=supply==null?null:{lo:supply-errV-inRef.hi,hi:supply+errV-inRef.lo,nom:supply-inRef.nom};
   // The open-circuit value refers to the receiver side without any loads.
   // An isolated return can move under probe load, so never invent an offset.
   const predicted=meter&&open?envelope((u,w,a,b,m)=>oc(u,w,a,b)*m/(m+a*b/(a+b)),[dv(s),dv(d,deltaOff),...rs]):null;
   const can=tap!=null&&d!=null;
   const feed=can?envelope((u,w,x,a)=>(u+w-x)*1e6/a,[dv(s),dv(d,deltaOff),dv(tap),rs[0]]):null;
   const back=can?envelope((w,x,b)=>(x-w)*1e6/b,[dv(d,deltaOff),dv(tap),rs[1]]):null;
   const burden=meter&&tap!=null?envelope((t,m)=>t*1e6/m,[dv(tap),rs[2]]):null;
   const external=can&&meter?envelope(kcl,[dv(s),dv(d,deltaOff),dv(tap),...rs]):null;
   const diff=tap!=null&&supply!=null?{nom:tap-supply,lo:tap-supply-2*errV,hi:tap-supply+2*errV}:null;
   const status=ready?zone(external):external?'nominal':'missing';
   const wider=external&&ready&&allowance!=null;
   const limit=wider?external.lo>allowance+1e-9||external.hi< -allowance-1e-9?'over':
    external.lo>=-allowance-1e-9&&external.hi<=allowance+1e-9?'within':'boundary':'missing';
   return {sourceV:s,tapV:tap,railV:supply,returnV:d,relativeToBattery:inRef,open,gap,threshold,predicted,feed,back,burden,external,diff,
    gapState:full?zone(gap):gap?'nominal':'missing',diffState:err!=null?zone(diff):diff?'nominal':'missing',status,limit};
  }
  const first=phase(v);
  let after=null,deltaUA=null,change=null;
  if(v.after!=null){
   if(v.sameSetup!==true||!ready||first.external==null||first.railV==null)throw Error('对照需两组完整输入、公差、误差及相同测量设置');
   if(typeof v.change!=='string'||!v.change.trim()||v.change.length>160)throw Error('请用 1 至 160 个字符说明唯一变动');
   change=v.change.trim();
   after=phase(v.after);
   if(!after.external||after.railV==null)throw Error('请补齐第二组电压及参考');
   const diff=(k,scale=2)=>dv(first[k]-after[k],scale);
   deltaUA=envelope(kcl,[diff('sourceV'),diff('returnV',g.common?0:2),diff('tapV'),...rs]);
  }
  const pairState=zone(deltaUA);
  if(!full)notes.push('未填齐电压误差和电阻公差，分压估算只计已填因素。');
  if(!g.common)notes.push(first.returnV==null?'参考地电位差未知，暂停本地电位和外部电流估算。':'参考网不同。电位差为本工况输入，不能据此将两地相连。');
  if(first.tapV!=null&&!meter)notes.push('未填电压表输入阻抗，不能扣除测量负载。');
  if(first.external&&!ready)notes.push('未填齐电阻、表内阻公差和读数误差，只列估计值，不判断方向。');
  if(q.other.length)notes.push('同网还有 '+q.other.join('、')+'。剩余电流包含该节点全部外接负载。');
  if(q.capacitors.length)notes.push('中间节点有电容，需等待电位稳定，动态过程不适用。');
  if(q.stm)notes.push('仅按芯片线索提示。模块内部电源、实际引脚模式及关断耐受条件需要另核。');
  if(!q.targets.length)notes.push('没有确认主电源开关，先核对实际供电方式。');
  if(!measured)notes.push('所有输入按情景处理，不计入实板测量。');
  else notes.push('手录读数未独立核实。测点需在相同稳定工况，电表或共地方式可能影响结果。');
  if(after)notes.push('对照以同一电阻与表内阻计算。电流变化只能提供相关线索，无法单独归因。');
  return {...data,ready,full,points:points(q,g,r),first,after,change,deltaUA,pairState,notes};
 }
 function summary(t){
  const x=t.first,parts=[t.origin==='entered'?'手录读数':'条件试算',t.pin+' 相对 '+t.groundPin];
  if(x.open)parts.push('空载 '+range(x.open,'V'));
  else parts.push('仅知相对电池返回 '+range(x.relativeToBattery,'V'));
  if(x.gap)parts.push('空载减 '+t.railPin+' 电位为 '+range(x.gap,'V'));
  if(x.external)parts.push('扣除表负载后，节点外部净电流 '+range(x.external,'µA',3));
  if(t.after)parts.push('第二组 '+range(t.after.external,'µA',3)+'，前减后 '+range(t.deltaUA,'µA',3));
  return parts.join('，')+'。';
 }
 function next(q,t){
  const x=t.first;
  if(!x.open)return '先确认 '+q.negative+' 相对 '+t.groundPin+' 的电位，不能把不同返回端视作零电位差。'+
    (x.threshold?'按标称值，若此电位差高于 '+fmt(x.threshold.nom,5)+' V，空载采样点会高于所选电源。':'');
  if(x.railV==null)return '先核对 '+t.railPin+' 相对 '+t.groundPin+' 的电位，排除其他供电来源。';
  if(x.tapV==null)return (x.gapState==='positive'||x.gap?.nom>0?'高阻试算下，节点可能高于所选电源。':'')+
    '核对 '+q.pin+'、'+t.railPin+' 与参考地的关机状态，确认允许输入条件后再考虑实测。';
  if(!t.ready)return '补齐电表输入阻抗、两种公差和电压误差后，再判断节点电流方向。';
  if(t.deltaUA)return (t.pairState==='positive'?'第二组节点吸收的净电流减小。':t.pairState==='negative'?'第二组节点吸收的净电流增大。':'误差范围内无法分辨这次变化。')+
    '同时复查电源是否变化。对照无法确认电流流入哪一颗器件。';
  return (x.status==='positive'?'存在从分压点流向外部的净电流。':x.status==='negative'?'外部在向分压点提供净电流。':'误差允许净电流为零。')+
   (q.other.length?'核对 '+q.other.join('、')+' 的外接设备和状态。':'核对引脚模式、焊接与电源残压。')+'不能据此断定芯片反灌。';
 }
 function scan(cfg,list){
  if(cfg==null)return [];
  if(!Array.isArray(cfg)||cfg.length>16)throw Error('powerOffChecks 需要数组，最多 16 组');
  return cfg.map((v,i)=>{
   const matched=list.filter(q=>q.source===v?.source&&q.pin===v?.pin);
   if(matched.length!==1||matched[0].index!=null)throw Error('请唯一指定关机复核的电池和引脚，不能重复使用');
   const q=matched[0],t=compute(q,v);q.index=i;return t;
  });
 }
 return {paths,compute,points,describe,summary,next,scan,range,ref};
})();
if(typeof module!=='undefined'&&module.exports)module.exports=PowerOff;
