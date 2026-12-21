'use strict';
// Translate JLCEDA netlists and a deliberately small text SPICE subset to a shared SI model.
const CircuitIO=(()=>{
 const Legacy=typeof require==='function'?require('./engine.js'):Review;
 const Net=typeof require==='function'?require('./network.js'):Network;
 const clean=v=>String(v??'').trim(),finite=Number.isFinite,obj=v=>v&&typeof v==='object'&&!Array.isArray(v);
 const pick=(o,k,f)=>o&&Object.hasOwn(o,k)?o[k]:f;
 function pct(v){const m=clean(v).match(/^(?:±|\+\/-)?\s*((?:\d+(?:\.\d+)?)|(?:\.\d+))\s*%?$/);return m&&+m[1]<100?+m[1]:null}
 const number=(v,id)=>{if((typeof v!=='number'&&typeof v!=='string')||!clean(v)||!finite(Number(v)))throw Error('缺少明确的数字 '+id);return Number(v)};
 const asSI=(t,unit='')=>{
  const s=clean(t).replace(/\s/g,'').replace(/[µμ]/g,'u').replace(/Ω/g,'ohm');
   const m=s.match(/^([+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?)(meg|[fpnumkgtr]?)(ohms?|[FHVWA])?$/i);
   if(!m||unit&&m[3]&&m[3].toLowerCase()!==unit.toLowerCase())return null;
   const n=+m[1]*({'':1,t:1e12,g:1e9,meg:1e6,k:1e3,r:1,m:1e-3,u:1e-6,n:1e-9,p:1e-12,f:1e-15}[m[2].toLowerCase()]);
   return finite(n)?n:null;
 };
 function readSpice(s){
  if(typeof s!=='string'||s.length>8000000)throw Error('SPICE 文本为空或超过 8 MB');
  let raw=s.replace(/^\uFEFF/,'').replace(/\r/g,'').replace(/\n\s*\+/g,' ').split('\n');
  const models=new Map(),issues=[],elements=[],nodes=new Set(),ids=new Set(),title=clean(raw[0]).replace(/^\*/,'').trim().slice(0,120);
  const canon=name=>clean(name).toUpperCase(),num=(x,n)=>{const y=asSI(x);if(y===null)throw Error('第 '+n+' 行数值无法解析 '+String(x).slice(0,38));return y};
  function tidy(x){return x.split(';')[0].replace(/\s+\$.*/,'').trim()}
  for(const [k,line] of raw.entries()){
   const x=tidy(line),m=x.match(/^\.model\s+(\S+)\s+D\s*\(([^)]*)\)\s*$/i);if(!m)continue;
   const attrs={};for(const pair of m[2].trim().replace(/\s*=\s*/g,'=').split(/[\s,]+/)){if(!pair)continue;const [name,v]=pair.split('=');
    if(!['IS','N'].includes(canon(name)))throw Error('第 '+(k+1)+' 行的二极管模型含未实现的参数 '+name);
    attrs[canon(name)]=num(v,k+1)}
   if(!(attrs.IS>0)||attrs.N!=null&&!(attrs.N>0))throw Error('二极管需指定正值 IS、N');
   models.set(canon(m[1]),{is:attrs.IS,n:attrs.N||1});
  }
  for(const [k,line] of raw.entries()){
   const n=k+1,x=tidy(line);if(!x||x.startsWith('*'))continue;
   if(/^\.end(\s|$)/i.test(x))break;
   if(/^\.model\b/i.test(x)){if(!models.has(canon(x.split(/\s+/)[1])))throw Error('仅支持明确给出 IS、N 的 D 模型');continue}
   if(/^\.title\b|^\.op\b/i.test(x))continue;
   if(/^\.(?:ac|dc|tran|options?|save|print|plot|temp|probe)\b/i.test(x)){issues.push('第 '+n+' 行仿真指令未执行，按本工具设置复核');continue}
   if(x[0]==='.')throw Error('第 '+n+' 行指令不属于可计算子集。不会读取 include、执行脚本或展开子电路。');
   const words=x.split(/\s+/),id=canon(words.shift()),typ=id[0];
   if(!/^[RCLVIEGD]/.test(typ)||words.length<3){
    if(k===0&&raw.slice(1).some(z=>/^[RLCVIEGD]\S*\s+\S+\s+\S+\s+\S+/i.test(z))&&/^[*>]|^\w+\s*$/i.test(x)){issues.push('首行按标题处理');continue}
    throw Error('第 '+n+' 行为未知元件或缺少参数。请用 * 起始的标题，支持 R C L V I E G D。');
   }
   if(ids.has(id))throw Error('重复位号 '+id);ids.add(id);
   const node=()=>{const v=canon(words.shift());if(!v)throw Error('第 '+n+' 行缺少节点');nodes.add(v);return v};
   const e={id,type:typ,a:node(),b:node()};
   if(typ==='E'||typ==='G'){e.p=node();e.q=node()}
   if(typ==='V'||typ==='I'){
    e.value=0;if(canon(words[0])==='DC')words.shift();
    if(canon(words[0])!=='AC')e.value=num(words.shift(),n);
    if(canon(words[0])==='AC'){words.shift();e.ac=num(words.shift(),n);if(words[0]&&!words[0].includes('='))e.phase=num(words.shift(),n)}
   }else if(typ==='D'){
    const m=models.get(canon(words.shift()));if(!m)throw Error('第 '+n+' 行的二极管缺少已支持的 .model');
    Object.assign(e,m);
   }else e.value=num(words.shift(),n);
   for(const v of words){
    const m=v.match(/^(tol|power|dcr|rated)=(.+)$/i);if(!m)throw Error('第 '+n+' 行有不支持的参数 '+v);
    const prop=m[1].toLowerCase();e[prop]=prop==='tol'?pct(m[2]):num(m[2],n);if(e[prop]===null)throw Error('无效容差 '+v);
   }
   elements.push(e);
  }
  if(!elements.length||elements.length>12000)throw Error('需要 1 到 12000 条受支持的元件记录');
  return {format:'SPICE',title,nodes:[...nodes],ground:'0',elements,notes:issues};
 }
 function parse(text,name=''){
   const s=String(text).trim().replace(/^\uFEFF/,'');
   if(!s||s.length>16777216)throw Error('需要 16 MiB 以内的文件');
   if(/^\{/.test(s)){try{return JSON.parse(s)}catch{throw Error('网表 JSON 无法解析')}}
   if(/\.(cir|sp|spice|ckt|net)$/i.test(name)||/^[*RCLVIEG.]/i.test(s))return readSpice(s);
   throw Error('请选择专业版原理图 JLCEDA .enet 或 SPICE 文本网表');
 }
 function compile(raw,env={},refs,store=[]){
   if(!obj(raw)||!obj(env))throw Error('网表和条件均应为对象');
   for(const name of ['rails','overrides','models','diodes','railTol','tolerances'])if(env[name]!=null&&!obj(env[name]))throw Error(name+' 需要键值对象');
   for(const name of ['buses','loads','limits','openJumpers'])if(env[name]!=null&&!Array.isArray(env[name]))throw Error(name+' 需要数组');
   const source=raw?.netlist||raw?.sch||raw,sp=source.format==='SPICE',info=[],unknown=[],warnings=[],conditions=[],limits=[],buses=new Map(),candidates=new Map(),models=[];
   let elements=[],tokens=[],parts=[],aliases=Net.union(),rawNets=[],ground;
   const issue=(id,why,net=[],level='ask')=>warnings.push({id,why,net:net.filter(Boolean),level});
   const add=(e,extra={})=>{if(!e.a||!e.b)throw Error(e.id+' 没有有效的两个端点');elements.push({...e,...extra})};
   const pin=(u,n)=>u.pins.find(p=>String(n)===p.no)?.net||'';
   const fit=n=>!n?'':aliases.find(n);
   const same=(a,b)=>!!a&&!!b&&fit(a)===fit(b);
   const bus=(n,t,id)=>{if(!n)return;if(!buses.has(fit(n)))buses.set(fit(n),{net:n,line:t,devices:[]});const b=buses.get(fit(n));if(id&&!b.devices.includes(id))b.devices.push(id);if(!b.line)b.line=t};
   if(sp){
    if(!Array.isArray(source.elements)||source.elements.length>12000||!Array.isArray(source.nodes))throw Error('SPICE 结构不完整');
    if(!source.elements.length||source.nodes.some(n=>!n||typeof n!=='string'))throw Error('SPICE 节点或元件记录缺失');
    rawNets=[...source.nodes];
    elements=source.elements.map(e=>{
     if(!obj(e)||typeof e.id!=='string'||!['R','C','L','V','I','E','G','D'].includes(e.type)||e.skip)throw Error('SPICE 中有未知元件');
     if(!Object.hasOwn(env.overrides||{},e.id))return {...e};
     const val=asSI(env.overrides[e.id]);
     if(val===null||e.type==='D')throw Error('改值需要有效的 SPICE 数字 '+e.id);
     return {...e,value:val};
    });info.push(...(source.notes||[]).map(String));
    parts=elements.map(e=>({id:e.id,kind:e.type,value:e.value,profile:'',pins:Net.nodes(e).map((net,i)=>({net,no:String(i+1)}))}));
   }else{
    parts=Legacy.itemList(raw,store,env.overrides||{});
    const bodies=Object.values(source.components);
    let index=0;
    for(const u of parts){
     const p=bodies[index++].props;u.properties=p;
     if(u.dnp)continue;
     u.pins.forEach(p=>{if(p.net)rawNets.push(p.net)});
     const [a,b]=u.pins.map(t=>t.net),val=clean(u.value).replace(/\s*(?:±|\+\/-)\s*\d+(?:\.\d+)?\s*%\s*$/,'');
     const tolerance=pct(p.Tolerance??p['精度']??p['容差']??clean(u.value).match(/(?:±|\+\/-)\s*[\d.]+\s*%/)?.[0]);
     const power=asSI(p['Power(Watts)']||p['Rated Power']||p['额定功率'],'W'),rated=asSI(p['Voltage Rated']||p['Rated Voltage']||p['额定电压'],'V');
     const id=u.id,ident=clean(p['DeviceSet']||p['DeviceName']||p['Name']);
     if(ident==='JUMPER-SMT_3_2-NC_TRACE'&&u.pins.length===3){
       if((env.openJumpers||[]).includes(id)){info.push(id+' 按断开处理');continue}
       for(const num of [1,3])if(pin(u,num)&&pin(u,2))add({id:id+'.'+num,type:'R',a:pin(u,num),b:pin(u,2),value:0,collapsed:true});
       info.push(id+' 按原图常闭焊桥处理');continue;
     }
     if(u.pins.length===2&&['R','C','L'].includes(u.kind==='other'&&/^L\d/i.test(id)?'L':u.kind)){
      const type=/^L\d/i.test(id)?'L':u.kind;
      const value=type==='R'?Legacy.resistance(val):type==='C'?(Legacy.capUF(val)===null?null:Legacy.capUF(val)*1e-6):asSI(val,'H');
      if(value===null||!a||!b||type!=='R'&&value<=0){
       issue(id,'未解析的无源件或引脚未接，相关数值只表示已建模部分',[a,b]);unknown.push({id,type,nets:[a,b].filter(Boolean),why:'参数或端点未知'});continue
      }
      if(type==='L'&&asSI(p['DC Resistance'],'ohm')===null)info.push(id+' 电感按直流零电阻近似');
      add({id,type,a,b,value,tol:tolerance,power,rated,dcr:type==='L'?asSI(p['DC Resistance'],'ohm')||0:undefined});
      continue;
     }
     if(u.pins.length===2&&/^D\d/i.test(id)&&pick(env.diodes,id,null)){
      const q=env.diodes[id];
      if(!(Number(q.is)>0&&Number(q.n)>0&&[1,2].includes(Number(q.anode))))throw Error(id+' 需指定 is、n、anode 1 或 2');
      add({id,type:'D',a:pin(u,q.anode),b:pin(u,3-q.anode),is:+q.is,n:+q.n,temp:q.temp??25});continue;
     }
     if(u.collision||u.mismatch)issue(id,u.collision?'型号与立创编号冲突，未套用器件模型':u.conflictPackage?'器件库封装与图中封装名称冲突':'引脚或封装不符合已知型号',u.pins.map(t=>t.net));
     const port=/^(?:P|J|JP|CON|CN|TP|USB|DC)\d/i.test(id)||/^(CONN|HDR)/i.test(p.FootprintName||'');
     u.port=port;
     if(!u.profile&&!port&&!pick(env.models,id,null))unknown.push({id,type:u.kind,name:u.mpn||val,nets:[...new Set(u.pins.map(t=>t.net).filter(Boolean))],why:'无工作点模型，作为开路处理'});
     for(const t of u.pins){
      const name=String(t.name||'').toUpperCase().replace(/[\s~\-_]/g,'');
      if(t.net&&/^(?:VDD|VDDIO|VCC|VCCA|VCCB|VCC\+|AVDD|DVDD|VIN|VBAT|VPP|VBUS|3V3|5V|VREF|VOUT|OUT)$/.test(name)){
       const c=candidates.get(t.net)||[];c.push(id+'.'+t.no+' '+t.name);candidates.set(t.net,c);
      }
     }
    }
   }
   rawNets=[...new Set(rawNets.filter(Boolean))];
   if(!rawNets.length)throw Error('网表没有可识别的网络');
   function ensure(n){if(!rawSet.has(n)&&n!==ground)throw Error('找不到网络 '+String(n).slice(0,86));return n}
   const rawSet=new Set(rawNets);
   const grounds=rawNets.filter(n=>/^(?:GND|0|0V|GND0)$/i.test(n));
   if(rawSet.has('__NO_REFERENCE__'))throw Error('冲突的保留网络名 __NO_REFERENCE__');
   ground=clean(env.ground)||(sp?'0':grounds.includes('GND')?'GND':grounds[0])||'__NO_REFERENCE__';
   if(ground!=='__NO_REFERENCE__'&&!(sp&&ground==='0')&&!rawSet.has(ground))throw Error('参考地不在网表中');
   if(ground==='__NO_REFERENCE__')issue('GND','未确认参考地，显式选择后再计算相对电压');
   if(grounds.length>1)info.push('存在不同参考地标识。只使用 '+ground+'，其余需由实际网络连接。');
   const rails=Object.create(null);
   for(const [n,v] of Object.entries(env.rails||{})){
    if(v===''||v==null)continue;ensure(n);rails[n]=number(v,n);
    if(n===ground&&rails[n]!==0)throw Error('参考地不能设置为非零电压');
   }
   for(const e of elements)if((e.type==='R'&&e.value===0)||(e.type==='L'&&!e.dcr))aliases.link(e.a,e.b);
   const isGround=n=>same(n,ground);
   function limit(id,n,g,min,max,absmax,basis,extra={}){
    if(!n||!g){issue(id,'约束缺少有效的正负端点',[n,g]);return}
    if(min==null&&max==null&&absmax==null)throw Error('至少需要一项上下限 '+id);
    const lo=min==null?null:number(min,id),hi=max==null?null:number(max,id);
    if(lo!=null&&hi!=null&&lo>hi)throw Error('上下限矛盾 '+id);
    limits.push({id,net:n,ref:g,min:lo,max:hi,abs:absmax==null?null:number(absmax,id),basis,...extra});
   }
   const railsDriven=new Set(Object.keys(rails).map(fit));
   const rGraph=new Map();
   for(const e of elements.filter(t=>t.type==='R'&&t.value>0)){
     for(const [a,b] of [[e.a,e.b],[e.b,e.a]]){const from=fit(a);if(!rGraph.has(from))rGraph.set(from,[]);rGraph.get(from).push([fit(b),e])}
   }
   function connectedR(start,dest,stops=[]){
    start=fit(start);dest=fit(dest);const seen=new Set(),next=[start];
    while(next.length){const v=next.pop();if(v===dest)return true;if(seen.has(v)||stops.includes(v))continue;seen.add(v);for(const [other] of rGraph.get(v)||[])next.push(other)}
    return false
   }
   function declareReg(u,model){
    const id=u.id,vin=pin(u,model.input),out=pin(u,model.output),g=pin(u,model.ground),fb=model.feedback?pin(u,model.feedback):out,enable=model.enable?pin(u,model.enable):vin;
    const val=number(model.v,id);
    model={...model};
    for(const prop of ['inMin','inMax','outMin','outMax','maxA','minDrop'])if(model[prop]!=null)model[prop]=number(model[prop],id+' '+prop);
    if(val<=0||model.inMin>model.inMax||model.outMin>model.outMax||model.minDrop<0||model.maxA!=null&&model.maxA<=0)throw Error(id+' 的稳压参数无效');
    if(![vin,out,g,fb].every(Boolean)||!same(enable,vin)||[vin,out,fb].some(n=>same(n,g))||same(vin,out)||same(vin,fb)||!isGround(g)){
     issue(id,'输入、使能、参考地或反馈连接待核对，未建立稳压模型',[vin,out,fb,g]);return
    }
    if(model.feedback&&(!connectedR(fb,out,[fit(g),fit(vin)])||!connectedR(fb,g,[fit(out),fit(vin)]))){
     issue(id,'未形成可辨识的输出反馈与对地通路',[out,fb,g]);return;
    }
    if(railsDriven.has(fit(out))){issue(id,'同一网络被多个理想电源驱动，不能确定供电分担',[out]);conditions.push({id,invalid:true,net:out,why:'存在冲突的理想输出'});return}
    railsDriven.add(fit(out));
    add({id,type:'REG',a:out,b:vin,p:fb,q:g,value:val,tol:model.tol??0});
    conditions.push({id,net:out,vin,g,fb,v:val,min:model.inMin,max:model.inMax,vmin:model.outMin,vmax:model.outMax,maxA:model.maxA,minDrop:model.minDrop??0,source:model.source||'自定义线性稳压器'});
    models.push({id,type:'线性稳压器',summary:'理想闭环，忽略静态耗流、负载调整率与动态行为',nets:[vin,fb,out]});
   }
   if(!sp)for(const u of parts.filter(q=>!q.dnp)){
    const id=u.id,extra=pick(env.models,id,null);
    if(extra&&!u.collision&&!u.mismatch){
     if(extra.type==='regulator')declareReg(u,extra);
     else if(extra.type==='supply'){
      const v=pin(u,extra.input),g=pin(u,extra.ground);
      limit(id+' 供电',v,g,extra.min,extra.max,extra.abs,'用户引脚规则');
      if(extra.loadMA!=null&&v&&g)add({id:id+'@load',type:'I',a:v,b:g,value:number(extra.loadMA,id)/1000});
      models.push({id,type:'用户电源约束',summary:'仅验证指定电压范围和固定负载',nets:[v,g]});
     }else if(extra.type==='opamp'){
      const v={id,type:'A',a:pin(u,extra.out),b:pin(u,extra.ground),p:pin(u,extra.plus),q:pin(u,extra.minus)};
      if(!Net.nodes(v).every(Boolean)||!connectedR(v.a,v.q,[fit(v.b)])||same(v.a,v.p)){issue(id,'未确认负反馈，未套用理想运放模型',[v.a,v.q]);continue}
      add(v);models.push({id,type:'理想线性运放',summary:'忽略输入电流，需另行核对输出摆幅与电源限制',nets:[v.a,v.p,v.q]});
      if(extra.upper)limit(id+' 正电源余量',pin(u,extra.upper),v.a,extra.headroom??0,null,null,'用户线性区约束');
      limit(id+' 负电源余量',v.a,v.b,extra.headroom??0,null,null,'用户线性区约束');
     }else throw Error(id+' 的自定义模型类型未知');
     continue;
    }
    if(u.profile==='tlv758p'){
     const f=refs.tlv758p.rows,[inMin,inMax,outMin,outMax]=f.limits.nums;
     declareReg(u,{input:1,output:5,ground:2,enable:3,feedback:4,v:f.adjust.nums[0],inMin,inMax,outMin,outMax,maxA:.5,source:'tlv758p.limits'});
    }
    if(u.profile==='bme280'){
     const rows=refs.bme280.rows,[lo,hi,ilo,ihi]=rows.range.nums,g=pin(u,1),v=pin(u,8),io=pin(u,6);
     if(!same(g,pin(u,7))||!isGround(g)){issue(id,'传感器参考地未确认',[g,pin(u,7)]);continue}
     if(same(v,io))limit(id+' 6、8 脚',v,g,Math.max(lo,ilo),Math.min(hi,ihi),rows.abs.nums[0],'bme280.abs');
     else{limit(id+' VDD',v,g,lo,hi,rows.abs.nums[0],'bme280.abs');limit(id+' VDDIO',io,g,ilo,ihi,rows.abs.nums[0],'bme280.abs')}
     if(same(pin(u,2),io)){
      bus(pin(u,3),'SDA',id);bus(pin(u,4),'SCL',id);
      for(const [k,name] of [[3,'SDA'],[4,'SCL']])limit(id+' '+name+' 上拉对 VDDIO',pin(u,k),io,null,rows.abs.nums[1],rows.abs.nums[1],'bme280.abs');
     }
     models.push({id,type:'BME280',summary:'芯片仅作电压约束，不含负载与协议动态',nets:[v,io]});
    }
    if(u.profile==='tl072'){
     const g=pin(u,4),v=pin(u,8),[lo,hi,d,plus]=refs.tl072.rows.oprange.nums;
     if(!isGround(g)){issue(id,'仅建立了负电源接参考地的输入条件',[g]);continue}
     limit(id+' 供电',v,g,lo,hi,null,'tl072.oprange');
     const attr=clean(u.properties['Supply Voltage（Single）']||u.properties['Supply Voltage(Single)']);
     const m=attr.match(/^([\d.]+)\s*V?\s*[~～-]\s*([\d.]+)\s*V/i);
     if(m&&(Number(m[1])!==lo||Number(m[2])!==hi))issue(id+' 资料差异','库中供电属性 '+attr+'，TI SLOS080W P 封装为 '+lo+'–'+hi+' V。按指定手册试算，实物批次需复核。',[v]);
     for(const k of [3,5]){
      const n=pin(u,k);if(!n){issue(id+'.'+k,'同相输入未接入已知网络，需确认是否为未用通道');continue}
      limit(id+' 第 '+k+' 脚偏置',n,g,d,null,null,'tl072.oprange');
      limit(id+' 第 '+k+' 脚相对正电源',n,v,null,plus,null,'tl072.oprange');
     }
     models.push({id,type:'TL072CP',summary:'仅验证输入偏置和供电。输出开路，未模拟放大行为',nets:[v,pin(u,3),pin(u,5)]});
    }
   }
   for(const q of env.buses||[])bus(ensure(q.net),q.line||q.net);
   if(env.detectBus!==false)for(const n of rawNets){
     const k=n.match(/(?:^|[_./-])(SDA|SCL)(?:\d+|[_./-].*)?$/i);
     if(k&&!buses.has(fit(n))){bus(n,k[1].toUpperCase());buses.get(fit(n)).candidate=true}
   }
   for(const [i,r] of (env.limits||[]).entries())limit(clean(r.id)||'目标 '+(i+1),ensure(r.net),ensure(r.ref||ground),r.min,r.max,r.abs,'用户设计条件');
   if(env.targetNet&&env.target!==''&&env.target!=null&&env.tol!=null&&env.tol!==''){
    const t=number(env.target,'目标'),delta=Math.abs(t*number(env.tol,'容差')/100);
    limit('输出目标',ensure(env.targetNet),ground,t-delta,t+delta,null,'用户设计条件');
   }
   for(const [i,l] of (env.loads||[]).entries()){
    const a=ensure(l.net),b=ensure(l.ref||ground),id=l.id||'Load'+(i+1);
    if(l.ma!=null)add({id,type:'I',a,b,value:number(l.ma,id)/1000,tol:l.tol??0});
    else if(l.ohms!=null&&+l.ohms>0)add({id,type:'R',a,b,value:number(l.ohms,id),tol:l.tol??0,externalLoad:true});
    else throw Error(id+' 需提供 ma 或正的 ohms');
   }
   const params=[],tolerances=env.tolerances||{};
   for(const [n,v] of Object.entries(rails)){
    let tol=pct(pick(env.railTol,n,env.supplyTol??0));if(tol===null)throw Error('电源容差无效 '+n);
    if(tol&&v)params.push({id:n,kind:'rail',base:v,tol,source:'输入条件'});
   }
   for(const e of elements){
    if(!['R','V','I','REG','E','G'].includes(e.type)||!e.value)continue;
    const t=pick(tolerances,e.id,env.useBOM!==false&&e.tol!=null?e.tol:e.type==='R'?env.resTol??0:0);
    const tol=pct(t);if(tol===null)throw Error('公差无效 '+e.id);
    if(tol)params.push({id:e.id,kind:'element',base:e.value,tol,source:Object.hasOwn(tolerances,e.id)?'指定公差':e.tol!=null&&env.useBOM!==false?'元件属性':'缺省公差'});
   }
   const modelActive=new Set(elements.map(e=>e.id));
   for(const id of Object.keys(tolerances))if(!modelActive.has(id))throw Error('公差对应位号未参与计算 '+id);
   for(const id of Object.keys(env.overrides||{}))if(!modelActive.has(id)||(!sp&&!elements.some(e=>e.id===id&&['R','L','C'].includes(e.type))))throw Error('改值未参与计算，请检查位号和单位 '+id);
   for(const name of Object.keys(env.railTol||{}))if(!Object.hasOwn(rails,name))throw Error('电源公差对应的电源未指定 '+name);
   for(const id of Object.keys(env.models||{}))if(!parts.some(q=>q.id===id&&!q.dnp))throw Error('模型对应的器件缺失或未装 '+id);
   if(env.sweepRail)ensure(env.sweepRail);
   if(env.sweepRail===ground)throw Error('不能从参考地反推电源');
   const nodeCount=rawNets.length;
   return {format:sp?'SPICE':'JLCEDA',title:source.title||'',nodes:rawNets,ground,rails,elements,params,limits,conditions,unknown,models,
    buses:[...buses.values()],candidates:[...candidates].map(([net,pins])=>({net,pins})),warnings,notes:info,parts:parts.map(({id,kind,value,mpn,profile,dnp,port,pins,sku})=>({id,kind,value,mpn,profile,dnp,port,sku,pins})),
    totals:{components:parts.length,nets:nodeCount,models:models.length,unknown:unknown.length}};
 }
 return {parse,compile,readSpice,asSI,pct};
})();
if(typeof module!=='undefined'&&module.exports)module.exports=CircuitIO;
