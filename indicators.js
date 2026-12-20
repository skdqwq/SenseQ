'use strict';
// LED + ballast resistor. Match both orders by pin polarity and an exclusive
// midpoint. Never merge voltage rails or infer a GPIO state from its name.
const Indicators=(()=>{
 const review=typeof require==='function'?require('./engine.js'):Review;
 const key=(p,n)=>p.id+'.'+n.no;
 const isGround=n=>/^(?:0|0V|[A-Z]*GND\d*|VSS\d*|BAT-|B-)$/i.test(n);
 const labels=typeof require==='function'?require('./rail-names.js'):RailNames;
 const isRail=n=>labels.mV(n)!=null||/^(?:[+]?(?:\d+(?:\.\d+)?V|[0-9]+V\d+)|VCC|VBUS|VDD|VIN|VBAT|VDDIO|BVCC|B\+)$/i.test(n);
 const idOf=(a,b)=>JSON.stringify([a,b]);
 const finite=Number.isFinite;
 const obj=v=>v&&typeof v==='object'&&!Array.isArray(v);
 const isLed=u=>{
  if(/^LED[-_]?\d/i.test(u.id))return true;
  if(!/^D\d/i.test(u.id))return false;
  return ['DeviceName','SymbolName','Name','Value'].some(k=>/^LED(?:$|[\s_-]|\d{4})/i.test(String(u.properties?.[k]||'').trim()));
 };
 const checkedKeys=(o,names)=>{
  if(!obj(o)||Object.keys(o).some(k=>!names.includes(k)))throw Error('无法识别指示灯条件中的字段，请核对当前模式与输入格式。');
 };
 function numeric(x,label,min,max){
  if(!finite(x)||x<min||x>max)throw Error(label+'需填写 '+min+' 到 '+max+' 之间的数值。');
  return x;
 }
 function endpoints(pins){
  const drivers=pins.filter(x=>/^(?:U|IC|J|P|CN|H|TP|CON)\d/i.test(x.u.id));
  return drivers.slice(0,10).map(x=>({pin:key(x.u,x.p),name:x.p.name}));
 }
 function networks(parts,at,adj,zero){
  const candidates=[],groups=new Map(),rejected=[],counts=new Map(),cache=new Map();
  let omitted=0,seen=0,accepted=0;
  const reject=(id,reason)=>{if(rejected.length<30)rejected.push({id,reason});else omitted++};
  const peers=net=>{if(!cache.has(net))cache.set(net,endpoints(at.get(net)||[]));return cache.get(net)};
  for(const u of parts.values()){
   if(!isLed(u))continue;
   const id=u.id;seen++;
   if(u.pins.length!==2){reject(id,'只支持两脚指示灯');continue}
   const a=u.pins.find(p=>/^(?:A|ANODE|\+|正极)$/i.test(p.name));
   const k=u.pins.find(p=>/^(?:C|K|CATHODE|-|负极)$/i.test(p.name));
   if(!a?.net||!k?.net||!a.no||!k.no){reject(id,'引脚极性或网络不完整');continue}
   if(zero.find(a.net)===zero.find(k.net)){reject(id,'两端同网或零欧旁路');continue}
   const found=[];
   for(const [side,p] of [[true,a],[false,k]]){
    const links=adj.get(p.net)||[],pins=at.get(p.net)||[];
    if(pins.length!==2||links.length!==1||isGround(p.net)||isRail(p.net))continue;
    const {to,e}=links[0],r=parts.get(e.id);
    if(!r||r.pins.length!==2||r.kind!=='R'||!pins.some(t=>t.u===r))continue;
    const x=r.pins.find(t=>t.net===p.net),y=r.pins.find(t=>t.net===to);
    if(!x?.no||!y?.no)continue;
    const from=side?to:a.net,end=side?k.net:to;
    const plus=key(r,side?y:x),minus=key(r,side?x:y);
    found.push({led:id,resistor:r.id,anode:key(u,a),cathode:key(u,k),from,to:end,mid:p.net,plus,minus,
      first:side,ohm:e.value,tol:e.tol??null,declared:r.properties?.Resistance??r.properties?.['阻值']});
   }
   if(found.length!==1){reject(id,found.length?'两端各有串联电阻，请核对完整通路':'未找到独占中点的串联电阻，可能有分支或缺失参数');continue}
   const t=found[0];
   counts.set(t.resistor,(counts.get(t.resistor)||0)+1);candidates.push(t);
  }
  for(const e of candidates){
   const {led,from,to,declared}=e;delete e.declared;
   if(counts.get(e.resistor)!==1){reject(led,'多个指示灯共用电阻，无法确认各自电流');continue}
   if(zero.find(from)===zero.find(to)){reject(led,'支路起止同网或被零欧旁路');continue}
   if(!finite(e.ohm)||e.ohm<.001||e.ohm>1e12){reject(led,'电阻无效或超出计算范围');continue}
   if(declared!=null&&String(declared).trim()){
    const value=review.resistance(String(declared).replace(/\s*(?:±|\+\/-)\s*[\d.]+\s*%\s*$/,''));
    if(value!=null&&Math.abs(value-e.ohm)>Math.max(value,e.ohm)*1e-8){reject(led,'阻值属性与当前阻值冲突');continue}
   }
   if(isGround(from)){reject(led,'正向路径从地网出发，需核对极性和电位');continue}
   const id=idOf(from,to);
   let g=groups.get(id);
   if(!g){
    if(groups.size>=64){reject(led,'指示灯路径超过 64 组');continue}
    const mode=isRail(from)?isGround(to)?'rail':'sink':isGround(to)?'source':'pair';
    g={from,to,mode,high:peers(from),low:peers(to),branches:[]};groups.set(id,g);
   }
   if(g.branches.length>=32){g.truncated=true;reject(led,'同组超过 32 路，暂停整组试算');continue}
   g.branches.push(e);accepted++;
  }
  const list=[...groups.values()].sort((a,b)=>['rail','source','sink','pair'].indexOf(a.mode)-['rail','source','sink','pair'].indexOf(b.mode)||a.from.localeCompare(b.from,'en')||a.to.localeCompare(b.to,'en'));
  for(const g of list)g.branches.sort((a,b)=>a.led.localeCompare(b.led,'en',{numeric:true}));
  return {groups:list,seen,accepted,rejected,omitted};
 }
 const order=e=>[e.led,e.resistor,e.plus,e.minus,e.ohm];
 const hints={rail:'若该电源持续供电，检查是否常亮',source:'核对起端是否输出高电平或周期脉冲',sink:'核对末端是否拉低或周期吸收电流',pair:'核对两端的实际电位差与通断'};
 function compute(g,v){
  if(!obj(v)||!g||g.truncated||!g.branches?.length||g.from!==v.from||g.to!==v.to)throw Error('指示灯条件与当前网络不匹配。');
  const drop=v.method==='drop',entered=v.origin==='entered';
  if(!drop&&v.method!=='forward'||!['entered','scenario'].includes(v.origin)||entered&&!drop)throw Error('请区分正向压降试算、限流电阻压降试算和手录压降。');
  const allowed=['from','to','method','origin','dutyPct','tolerancePct','allowUA'];
  checkedKeys(v,allowed.concat(drop?['readings','errorMV',...(entered?['steady']:[])]:['driveMinV','driveMaxV','vfMinV','vfMaxV']));
  const duty=numeric(v.dutyPct,'导通占空比 (%)',0,100);
  const tol=numeric(v.tolerancePct,'电阻公差 (%)',0,50);
  const cap=v.allowUA===undefined?null:numeric(v.allowUA,'本组平均电流上限 (µA)',0,1e9);
  const t={from:v.from,to:v.to,method:v.method,origin:v.origin,dutyPct:duty,tolerancePct:tol,allowUA:cap,branches:[]};
  let lo,hi;
  if(drop){
   if(entered&&v.steady!==true)throw Error('请确认读数对应各电阻同一稳定导通状态。');
   if(!duty)throw Error('占空比为零时没有可核对的导通压降。');
   t.errorMV=numeric(v.errorMV,'压降绝对误差 (mV)',0,1e5);
   if(!Array.isArray(v.readings)||v.readings.length!==g.branches.length)throw Error('须为当前组的每条支路分别提供电阻压降。');
   for(const q of v.readings)checkedKeys(q,['led','resistor','plus','minus','ohm','dropMV']);
  }else{
   for(const k of ['driveMinV','driveMaxV','vfMinV','vfMaxV'])t[k]=numeric(v[k],k.startsWith('drive')?'导通时两端电位差 (V)':'LED 正向压降 (V)',0,100);
   if(t.driveMinV>t.driveMaxV||t.vfMinV>t.vfMaxV||t.vfMinV<=0)throw Error('请按从小到大填写端间电压和正向压降，正向压降须大于零。');
   lo=Math.max(0,t.driveMinV-t.vfMaxV)*1000;hi=Math.max(0,t.driveMaxV-t.vfMinV)*1000;
   t.threshold=t.driveMinV<=t.vfMaxV;
  }
  let sumLo=0,sumHi=0;
  for(const e of g.branches){
   if(e.tol!=null&&tol<e.tol)throw Error(e.resistor+' 的标注公差为 '+e.tol+'%，本组公差不能比标注更小。');
   const row={led:e.led,resistor:e.resistor,plus:e.plus,minus:e.minus,ohm:e.ohm};
   if(drop){
    const q=v.readings.find(d=>d.resistor===e.resistor);
    if(!q||JSON.stringify(order(q))!==JSON.stringify(order(e)))throw Error(e.resistor+' 的位号、阻值或测量端点与本次读数不匹配。');
    row.dropMV=numeric(q.dropMV,e.resistor+' 正向电阻压降 (mV)',0,1e5);
    lo=Math.max(0,row.dropMV-t.errorMV);hi=row.dropMV+t.errorMV;
   }
   row.on={lo:lo*1000/(e.ohm*(1+tol/100)),hi:hi*1000/(e.ohm*(1-tol/100))};
   row.average={lo:row.on.lo*duty/100,hi:row.on.hi*duty/100};
   sumLo+=row.on.lo;sumHi+=row.on.hi;t.branches.push(row);
  }
  t.on={lo:sumLo,hi:sumHi};t.average={lo:sumLo*duty/100,hi:sumHi*duty/100};
  if(cap!=null){
   t.outcome=t.average.lo>cap?'over':t.average.hi>cap?'border':'within';
   t.maxDutyPct=sumHi>0?Math.min(100,cap*100/sumHi):100;
  }
  return t;
 }
 function scan(parts,at,adj,zero,env){
  const data=networks(parts,at,adj,zero),plans=env.indicatorPlans;
  if(plans===undefined)return data;
  if(!Array.isArray(plans)||plans.length>64)throw Error('指示灯条件应为最多 64 组的数组。');
  for(const v of plans){
   const g=data.groups.find(g=>g.from===v?.from&&g.to===v?.to);
   if(!g||g.result)throw Error('指示灯起止网络未找到或重复，请按当前网表每组填写一次。');
   if(v.origin==='entered'&&Object.keys(env.overrides||{}).length)throw Error('手录电阻压降不能与临时改值同时使用。');
   g.result=compute(g,v);
  }
  return data;
 }
 const label=t=>t.method==='forward'?'正向压降试算':t.origin==='entered'?'手录电阻压降折算':'电阻压降试算';
 const state={over:'超出本组上限',border:'范围跨过本组上限',within:'不超过所填上限'};
 function fmt(x,upper,places=3){
  const scale=10**places;
  return String((upper?Math.ceil(x*scale):Math.floor(x*scale))/scale);
 }
 const range=z=>fmt(z.lo,false)===fmt(z.hi,true)?fmt(z.lo,false)+' µA':fmt(z.lo,false)+' 至 '+fmt(z.hi,true)+' µA';
 const path=e=>[e.from,...(e.first?[e.resistor,e.led]:[e.led,e.resistor]),e.to].join(' → ');
 function describe(g){
  const t=g.result,title=g.from+' → '+g.to+' · '+g.branches.length+' 路';
  if(g.truncated)return title+'以上，未计算整组电流。';
  if(!t)return title+'。'+hints[g.mode]+'。状态未知，未估算。';
  const condition=t.method==='forward'?'端间 '+t.driveMinV+' 至 '+t.driveMaxV+' V，正向压降 '+t.vfMinV+' 至 '+t.vfMaxV+' V':'每次压降误差 ±'+t.errorMV+' mV';
  return title+'。'+label(t)+'，'+condition+'，电阻 ±'+t.tolerancePct+'%。导通 '+range(t.on)+'，占空比 '+t.dutyPct+'% 时平均 '+range(t.average)+'。'+
   (t.allowUA==null?'':state[t.outcome]+' '+t.allowUA+' µA，按上界计算占空比最多 '+fmt(t.maxDutyPct,false,4)+'%。')+
   (t.threshold?'恒压降模型在临界区不能排除微小电流。':'');
 }
 return {scan,compute,describe,hints,state,label,path,range,fmt};
})();
if(typeof module!=='undefined'&&module.exports)module.exports=Indicators;
