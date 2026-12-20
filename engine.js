'use strict';
// A constrained static circuit reviewer. Assumptions are independent of the net labels.
const Review=(()=>{
 const cstr=x=>x==null?'':String(x).trim(),upper=x=>cstr(x).toUpperCase(),plain=x=>x&&typeof x==='object'&&!Array.isArray(x);
 const fmt=(n,k=3)=>Number.isFinite(n)?String(+n.toFixed(k)):'未知';
 const ohms=r=>Number.isFinite(r)?(r>=1000?fmt(r/1000,4)+' kΩ':fmt(r,2)+' Ω'):'未知';
 const num=x=>/^(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(cstr(x))&&Number.isFinite(Number(x))&&Number(x)<=1e12?Number(x):null;
 const bounded=x=>Number.isFinite(x)&&x>=0&&x<=1e12?x:null;
 const first=(p,keys)=>keys.map(k=>cstr(p?.[k])).find(v=>v&&!v.startsWith('={'))||'';
 const code=p=>upper(first(p,['Supplier Part','Supplier ID','LCSC Part #','LCSC Part','立创编号','供应商编号','立创商城编号','LCSC']));
 const mpn=p=>upper(first(p,['Manufacturer Part','Manufacturer Part Number','MPN','制造商编号','制造商料号','厂家型号','制造商型号']));
 function resistance(s){
  const t=cstr(s).replace(/(Ω|Ω|ohms?)/ig,'').replace(/\s/g,'');
  let m=t.match(/^(\d+)([rRkKMm])(\d*)$/);
  if(m)return bounded(Number(m[1]+'.'+m[3])*({R:1,r:1,k:1e3,K:1e3,M:1e6,m:1e-3}[m[2]]));
  m=t.match(/^(\d+(?:\.\d+)?|\.\d+)([rRkKMm]?)$/);
  if(!m)return null;
  return bounded(Number(m[1])*({R:1,r:1,k:1e3,K:1e3,M:1e6,m:.001,'':1}[m[2]]));
 }
 function capUF(s){
  const t=cstr(s).replace(/\s/g,'').replace(/[μµ]/g,'u').replace(/F$/i,'');
  const m=t.match(/^(\d+(?:\.\d+)?|\.\d+)([mMuUnNpP])$/);
  return m?bounded(Number(m[1])*({m:1e3,u:1,n:1e-3,p:1e-6}[m[2].toLowerCase()])):null;
 }
 function contactRating(props={}){
  const f=x=>String(x??"").trim();
  const arr=[],key=/^(?:触点电流|接点电流|Contact Current)$/i;
  for(const [k,v] of Object.entries(props))if(key.test(k.trim()))arr.push(f(v));
  for(const v of f(props.Description).split(/[;；,\n，]/)){
    const m=v.match(/^\s*(触点电流|接点电流|Contact Current)\s*[:：=]\s*(.*)$/i);
    if(m)arr.push(m[2].trim());
  }
  const values=new Set();
  for(const v of arr){
    const m=v.match(/^((?:\d+(?:\.\d+)?|\.\d+))\s*(m?A)$/i);
    if(m&&+m[1]>0&&+m[1]<=1e8)values.add(+m[1]*(m[2].toLowerCase()==='a'?1000:1));
  }
  return {contactMA:values.size===1?[...values][0]:null,conflict:values.size>1};
 }
 function itemList(obj,catalog=[],overrides={}){
  const src=obj?.netlist||obj?.sch||obj;
  if(!plain(src?.components))throw Error('没有找到嘉立创专业版原理图网表。请导入 .enet 或由客户端导出的同格式 JSON。');
  const docs=Object.values(src.components);
  if(!docs.length||docs.length>10000)throw Error('支持 1 至 10000 个网表器件。');
  const index=new Map(catalog.filter(q=>q.state==='exact').map(q=>[q.code,q]));
  const refs=new Set();
  return docs.map(o=>{
   if(!plain(o?.props)||!plain(o.pinInfoMap))throw Error('器件缺少 props 或 pinInfoMap，请检查导出格式。');
   const p=o.props,id=first(p,['Designator','位号']);
   if(!id||refs.has(id)||id.length>100)throw Error('缺失或重复位号，不能无歧义审查。请核对 '+id.slice(0,40));
   refs.add(id);
   if(!Object.values(o.pinInfoMap).every(plain))throw Error(id+' 引脚信息不完整。');
   const terminal=Object.entries(o.pinInfoMap).map(([k,v])=>({no:cstr(v.number||k),name:cstr(v.name),net:cstr(v.net)}));
   const keys=terminal.map(t=>t.no);
   if(new Set(keys).size!==keys.length)throw Error(id+' 的脚号重复，需核对封装或多单元器件。');
   const val=first(p,['Value','Resistance','Capacitance','阻值','容值','值','Name','DeviceName']);
   const dnp=[val,p['DNP'],p['Assembly'],p['Populate'],p['Mount'],p['贴装']].some(t=>/^(DNP|DNI|NP|NC|不装|不贴|NO MOUNT|NOT FITTED)$/i.test(cstr(t)))||/^(Y|1|TRUE|YES)$/i.test(cstr(p.DNP))||/^(0|false|no)$/i.test(cstr(p.Populate));
   const part=mpn(p),sku=code(p),rec=index.get(sku);
   const fallback=upper(first(p,['Name','Value','DeviceName','SymbolName']));
   const identity=part||upper(rec?.mpn)||fallback;
   const collision=!!(part&&rec&&part!==upper(rec.mpn));
   const name=upper(id),connector=/^(?:CONN(?:ECTOR)?|HDR|HEADER|TERMINAL|SOCKET|JST)(?:\b|[_-])/i.test(cstr(p.FootprintName));
   const ic=/^(?:U|IC)\d/.test(name)&&!connector;
   let profile=/^TLV75801PDBV[RT]?$/.test(identity)?'tlv758p':identity==='BME280'?'bme280':identity==='TL072CP'?'tl072':'';
   const pack=first(p,['Supplier Footprint','FootprintName','封装']);
   const boardPack=cstr(p.FootprintName);
   const packageFamily=x=>/^(?:P?DIP)[-_ ]?8(?:\D|$)/i.test(x)?'DIP-8':/^SOIC[-_ ]?8(?:\D|$)/i.test(x)?'SOIC-8':'';
   const plannedPack=packageFamily(rec?.pkg)||packageFamily(p['Supplier Footprint']);
   const conflictPackage=!!plannedPack&&!!packageFamily(boardPack)&&plannedPack!==packageFamily(boardPack);
   const supportedPins=profile==='tlv758p'?['IN','GND','EN','FB','OUT']:profile==='bme280'?['GND','CSB','SDI','SCK','SDO','VDDIO','GND','VDD']:profile==='tl072'?['OUT1','IN1-','IN1+','VCC-','IN2+','IN2-','OUT2','VCC+']:[];
   const mismatch=conflictPackage||profile&&(terminal.length!==supportedPins.length||supportedPins.some((n,i)=>{
     const a=terminal.find(q=>q.no===String(i+1));if(!a)return true;
     const pin=upper(a.name).replace(/[!#~\\]/g,'').replace(/−/g,'-').replace(/^([12])(IN|OUT)/,'$2$1').split('/');
     const aliases={IN:['IN','VIN'],OUT:['OUT','VOUT'],CSB:['CSB','CS'],SDI:['SDI','SDA'],SCK:['SCK','SCL'],SDO:['SDO','ADR']};
     return !pin.some(s=>(aliases[n]||[n]).includes(s));
   })||profile==='tlv758p'&&/WSON|DFN|SON-?6|QFN|SOT-?23-?6/.test(upper(pack+' '+boardPack))||profile==='bme280'&&/QFN|SOT|SOIC|LGA-?(10|12|14)/.test(upper(pack+' '+boardPack))||profile==='tl072'&&/SOIC|TSSOP|VSSOP|SOP-?8|QFN/.test(upper(pack+' '+boardPack)));
   if(collision||mismatch||dnp)profile='';
   const v=Object.prototype.hasOwnProperty.call(overrides,id)?String(overrides[id]):val;
   const kind=/^R\d/.test(name)&&terminal.length===2?'R':/^C\d/.test(name)&&terminal.length===2?'C':profile||ic||collision||mismatch?'IC':'other';
   return {id,kind,pins:terminal,mpn:identity,part,sku,rec,collision,mismatch:!!mismatch,conflictPackage,boardPack,plannedPack,profile,dnp,value:v,original:val,pack,source:part?'制造商型号':rec?'立创编号':'器件名称',ohm:kind==='R'?resistance(v):null,uf:kind==='C'?capUF(v):null};
  });
 }
 function network(items){
  const parent=new Map(),find=x=>{
   if(!x)return '';
   if(!parent.has(x))parent.set(x,x);
   let k=x;while(k!==parent.get(k))k=parent.get(k);
   while(parent.get(x)!==x){const y=parent.get(x);parent.set(x,k);x=y;}return k;
  };
  for(const c of items)for(const p of c.pins)find(p.net);
  function join(a,b){a=find(a);b=find(b);if(!a||!b||a===b)return;parent.set(b,a);}
  for(const x of items)if(x.kind==='R'&&!x.dnp&&x.ohm===0)join(x.pins[0].net,x.pins[1].net);
  const node=(c,n)=>find(c.pins.find(v=>v.no===String(n))?.net);
  const at=new Map(),seen=new Map();
  for(const item of items.filter(d=>!d.dnp))for(const p of item.pins){
    const k=find(p.net);if(!k)continue;
    if(!at.has(k)){at.set(k,[]);seen.set(k,new Set());}
    if(!seen.get(k).has(item.id)){at.get(k).push(item);seen.get(k).add(item.id);}
  }
  const on=n=>at.get(find(n))||[];
  const across=(c,n)=>find(c.pins.find(p=>find(p.net)!==find(n))?.net);
  return {find,node,on,across,nets:[...parent.keys()]};
 }
 const positive=v=>num(v)!==null&&num(v)>0;
 function evaluateLine({line,branches,voltage,params,handbook,extra='',conflict=false}){
  const [ct]=handbook.rows.rc.nums,[std,fast]=handbook.rows.rise.nums;
  const tMax=Number(params.khz)===100?std:Number(params.khz)===400?fast:null;
  const cp=positive(params.cap)?num(params.cap):null;
  const sink=positive(params.sink)?num(params.sink):null,vol=num(params.vol);
  const defined=branches.length&&branches.every(b=>Number.isFinite(b.ohm)&&b.ohm>0);
  const eq=defined?1/branches.reduce((v,b)=>v+1/b.ohm,0):null;
  const rt=eq&&cp?ct*eq*cp/1000:null;
  const limit=positive(voltage)&&vol!==null&&vol>=0&&vol<voltage&&sink?(voltage-vol)*1000/sink:null;
  const max=cp&&tMax?tMax*1000/(ct*cp):null;
  const ma=limit&&eq?(voltage-vol)*1000/eq:null;
  const weak=!!(max&&eq&&eq>max+1e-6),strong=!!(limit&&eq&&eq<limit-1e-6);
  const status=conflict?'ask':!eq?'ask':weak||strong?'risk':!limit||!max?'ask':'ok';
  const reason=conflict?'拓扑需确认':!branches.length?'未找到上拉':!eq?'阻值不明':weak&&strong?'时序与下拉均越界':strong?'等效上拉过强':weak?'上升过慢':status==='ask'?'条件不全':'符合给定预算';
  let explanation=!branches.length?'检查外部、片内上拉及另一页的连接。':!eq?'阻值无法解析，暂缓判断。':
   '等效 '+ohms(eq)+'。'+(ma!==null?'在 '+fmt(voltage)+' V 和 VOL '+fmt(vol)+' V 下约需 '+fmt(ma,2)+' mA，预算 '+fmt(sink,2)+' mA。':'未确定电压或灌电流预算。')+
   (rt!==null&&tMax?'估算上升时间 '+fmt(rt,1)+' ns，限值 '+tMax+' ns。':'请补充模式及每条线的总电容。');
  const action=conflict?'检查跨电压上拉、隔离器或额外支路，暂不建议直接换值。':limit&&max&&limit>max?'没有同时满足条件的阻值。请降低总线电容、降低速率或复核电流能力。':weak?'复核总线电容和速率，再评估减小上拉阻值。':strong?'考虑减少重复上拉或增大上拉阻值，复核时序。':status!=='ok'?'需要完整的上拉路径和约束才能作出判断。':'仅对给定条件下的被动上拉网络成立。';
  return {line,branches,voltage,eq,rt,tMax,ma,min:limit,max,status,reason,extra,action,explanation,conflict};
 }
 function audit(raw,env,refs,store=[]){
  const items=itemList(raw,store,env.overrides||{}),net=network(items),{find,node,on,across}=net;
  const reports=[],rails=new Map(),tainted=new Set(),lanes=[],busMap=new Map(),outputs=[],biases=[];
  const add=(id,status,title,body,trace,fix,sources)=>reports.push({id,status,title,body,trace,fix,sources});
  const ics=items.filter(x=>x.kind==='IC'&&!x.dnp);
  const grounds=new Set(net.nets.filter(n=>/^(GND|0V|GND0|0)$/i.test(n)).map(find));
  const regs=ics.filter(c=>c.profile==='tlv758p'),sensors=ics.filter(c=>c.profile==='bme280'),amps=ics.filter(c=>c.profile==='tl072');
  for(const c of ics){
   if(c.collision)add('identity-'+c.id,'ask',c.id+' 的型号与商城编号不一致',c.sku+' 对应 '+c.rec.mpn+'，图中填写 '+c.mpn+'。',[c.id,c.sku],'请核对实采购料号，已停用该器件的专用规则。',[]);
   else if(c.conflictPackage)add('mapping-'+c.id,'ask',c.id+' 的封装信息有冲突','供应商或系统器件库标为 '+c.plannedPack+'，图中封装名称为 '+c.boardPack+'。',[c.id,c.mpn,c.sku],'请核对贴片与直插版本、实采型号及焊盘。这只是名称对照。',[]);
   else if(c.mismatch)add('mapping-'+c.id,'ask',c.id+' 的引脚或封装与规则不一致','同系列、同名符号也可能有不同封装。',[c.id,c.mpn,c.pack],'先核对每一脚的编号、名称和封装，已停用该器件的规则。',[]);
  }
  const valueAt=n=>rails.get(find(n))?.v;
  const put=(n,v,origin)=>{
   n=find(n);if(!n||!positive(v))return;
   if(grounds.has(n)||rails.has(n)&&Math.abs(rails.get(n).v-v)>1e-6){
     tainted.add(n);rails.delete(n);
     add('collision-'+n,'ask',n+' 存在冲突的电源条件','接地、供电声明或多个电源输出存在冲突，停止传播该电压。',[origin,n],'复核短接、并联电源和工作状态。',[]);return;
   }
   if(!tainted.has(n))rails.set(n,{v,origin});
  };
  for(const [n,v] of Object.entries(env.rails||{}))if(net.nets.includes(n)&&positive(v))put(n,Number(v),'外部输入');
  const shared=new Set(regs.map(c=>node(c,5)).filter((v,i,a)=>v&&a.indexOf(v)!==i));
  for(const n of shared){
   tainted.add(n);rails.delete(n);
   add('multi-'+n,'ask',n+' 接了多个稳压输出','独立分压公式不能确定哪一路在驱动。',[...regs.filter(c=>node(c,5)===n).map(c=>c.id),n],'核对使能时序和并联条件，暂不将估值传给下游。',['tlv758p.mapping']);
  }
  for(const c of regs){
   const f=refs.tlv758p.rows,vin=node(c,1),g=node(c,2),en=node(c,3),fb=node(c,4),out=node(c,5);
   const msg=(title,why,keys)=>add(c.id+'-unknown','ask',c.id+' · '+title,why,[vin,c.id,fb,out],'请核对接法，未将设定值当作实际供电。',keys||['tlv758p.mapping']);
   if(![vin,g,en,fb,out].every(Boolean)||new Set([vin,g,fb,out]).size!==4||!grounds.has(g)||[out,vin,fb].some(x=>grounds.has(x))){msg('供电或反馈网络不明确','请核对电源、地及反馈引脚，特别是 0 Ω 连接。');continue;}
   const all=on(fb).filter(t=>t.id!==c.id&&!(t.kind==='R'&&t.ohm===0));
   const hi=all.filter(t=>t.kind==='R'&&across(t,fb)===out),lo=all.filter(t=>t.kind==='R'&&across(t,fb)===g);
   if(hi.length!==1||lo.length!==1||!hi[0].ohm||!lo[0].ohm||all.some(t=>t.kind!=='C'&&t!==hi[0]&&t!==lo[0])){
    msg('反馈分支超出模型','只接受上、下臂各一颗可解析电阻的无源分压器。额外负载、跳线状态或未知阻值需复核。',['tlv758p.adjust']);continue;
   }
   const top=hi[0],bottom=lo[0],reference=f.adjust.nums[0];
   const v=reference*(1+top.ohm/bottom.ohm),target=env.targetNet&&find(env.targetNet)===out&&positive(env.target)?num(env.target):null;
   const targetTol=positive(env.tol)&&num(env.tol)<100?num(env.tol)/100:null;
   const trace=[c.id+'.5 '+out,top.id+' '+ohms(top.ohm),c.id+'.4 '+fb,bottom.id+' '+ohms(bottom.ohm),g];
   const tooLarge=v/(top.ohm+bottom.ohm)<100*f.bias.nums[0]*1e-6;
   const [vmin,vmax,omin,omax]=f.limits.nums;
   const supply=valueAt(vin),inRange=Number.isFinite(supply)&&supply>=vmin&&supply<=vmax;
   const impossible=v<omin||v>omax||Number.isFinite(supply)&&supply<=v;
   const valid=en===vin&&inRange&&!impossible&&!tooLarge&&!tainted.has(out);
   const misses=target&&targetTol&&Math.abs(v-target)>targetTol*target+1e-7;
   const result=impossible||misses||Number.isFinite(supply)&&!inRange?'risk':!valid||!target||!targetTol?'ask':'ok';
   const assumption=(tooLarge?'分压电流相对 FB 偏置太小。':'')+(en!==vin?'使能状态待确认。':'')+(!inRange?'输入电压未确认或超范围。':'')+(impossible?'输入或可调范围无法支持此设定。':'')+(tainted.has(out)?'电源输出有冲突。':'');
   const suggestion=target&&target>reference?ohms((target/reference-1)*bottom.ohm):null;
   const action=result==='risk'&&misses&&suggestion?'保留 '+bottom.id+' 时，'+top.id+' 的理论目标约 '+suggestion+'。先复核输入余量和精度，再改原图。':result==='ok'?'计算只覆盖标称值，仍需校核精度、压差、热耗散和负载。':'确认输入、使能、设定值及负载条件，再核对反馈回路。';
   add(c.id+'-set',result,c.id+' 设定 '+fmt(v,4)+' V'+(misses?'，偏离目标':''),
    fmt(reference)+' × (1 + '+fmt(top.ohm)+' / '+fmt(bottom.ohm)+') = '+fmt(v,4)+' V。'+(target&&targetTol?'目标 '+target+' V ±'+fmt(targetTol*100)+'%。':'未指定目标容差。')+assumption,
    trace,action,['tlv758p.adjust','tlv758p.limits','tlv758p.bias']);
   outputs.push({id:c.id,out,v,valid,top:top.id,bottom:bottom.id,trace});
   if(valid)put(out,v,c.id+'.5');
   for(const [n,side,minimum,maximum] of [[vin,'输入',f.caps.nums[0],Infinity],[out,'输出',f.caps.nums[1],f.caps.nums[2]]]){
    const caps=on(n).filter(t=>t.kind==='C'&&across(t,n)===g);
    const total=caps.reduce((s,t)=>s+(t.uf||0),0),known=caps.length&&caps.every(t=>t.uf>0);
    const mode=!known?'ask':total<minimum||total>maximum?'risk':'ok';
    add(c.id+'-cap-'+side,mode,c.id+' '+side+'端标称电容'+(known?' '+fmt(total)+' µF':'待确认'),known?'已识别的并联标称值合计 '+fmt(total)+' µF，手册建议'+(Number.isFinite(maximum)?'范围 '+minimum+' 至 '+maximum:'下限 '+minimum)+' µF。':'没有可完整求和的直连对地电容，需确认板外电容或单位。',[c.id,n,...caps.map(t=>t.id),g],side==='输出'?'输出电容降额后仍需至少 '+f.effective.nums[0]+' µF。网表不能单独验证直流偏压损失。':'检查供电源阻抗和电容靠近程度。',['tlv758p.caps','tlv758p.effective']);
   }
  }

  for(const c of amps){
   const pos=node(c,8),neg=node(c,4),p=valueAt(pos);
   const [lo,hi,inLow,inHigh]=refs.tl072.rows.oprange.nums;
   const keys=['tl072.oprange','tl072.pair','tl072.grade'];
   if(!pos||!neg||!grounds.has(neg)||grounds.has(pos)||pos===neg||tainted.has(pos)){
    add(c.id+'-op-gnd','ask',c.id+' 供电接法需确认','目前仅支持负电源接已知参考地的 TL072CP。',[c.id+'.4',neg,c.id+'.8',pos],'确认是否为双电源或虚拟地电路。',keys);continue;
   }
   const supplyOK=Number.isFinite(p)&&p>=lo&&p<=hi;
   const desc=Number.isFinite(p)?'已知 '+pos+' 为 '+fmt(p)+' V。':'未给出 '+pos+' 的电压。';
   add(c.id+'-op-rail',!Number.isFinite(p)?'ask':supplyOK?'ok':'risk',c.id+' 推荐供电范围 '+lo+'–'+hi+' V',desc+' 仅针对 P 封装、负电源接地的单电源设计。',[pos,c.id+'.8',c.id+'.4',neg],'对照实际器件批次和工作温度。电源合规不代表输入电压合规。',keys);
   for(const pin of [3,5]){
    const n=node(c,pin),label=c.id+' 第 '+pin+' 脚',id=c.id+'-bias-'+pin;
    if(!n){add(id,'ask',label+' 未接入可识别的网络','未判断该运放通道的用途。',[c.id+'.'+pin],'复核未使用通道的处理方式。',keys);continue}
    const adjacent=on(n).filter(t=>t.id!==c.id&&!(t.kind==='R'&&t.ohm===0));
    const pair=adjacent.filter(t=>t.kind==='R'&&t.ohm>0),a=pair.find(t=>across(t,n)===pos),b=pair.find(t=>across(t,n)===neg);
    const only=c.pins.filter(x=>find(x.net)===n).length===1;
    if(!only||!a||!b||a===b||pair.length!==2||adjacent.some(t=>!['C','R'].includes(t.kind)||t.kind==='R'&&!t.ohm)||rails.has(n)||grounds.has(n)||tainted.has(n)){
     add(id,'ask',label+' 不属于简单的直流分压','该输入可能还有信号源、反馈或其他偏置支路。',[c.id+'.'+pin,n],'需结合直流工作点和输入波形复核。',keys);continue;
    }
    const ratio=b.ohm/(a.ohm+b.ohm),required=Math.max(lo,inLow/ratio),bias=Number.isFinite(p)?p*ratio:null;
    const path=[pos,a.id+' '+ohms(a.ohm),c.id+'.'+pin,b.id+' '+ohms(b.ohm),neg];
    biases.push({id:c.id,pin,ratio,required,bias,inLow,inHigh,voltage:p,rail:pos,top:a.id,bottom:b.id});
    const present=bias!==null,bad=present&&(bias<inLow-1e-8||bias>p+inHigh+1e-8);
    const st=required>hi?'risk':!present||!supplyOK?'ask':bad?'risk':'ok';
    const why='输入偏置为 '+fmt(ratio,5)+' × '+pos+(present?' ≈ '+fmt(bias,4)+' V':'')+'。按手册第 5.3 节，负电源接地时输入推荐下限为 '+inLow+' V。'+(required>hi?'没有满足两项要求的标称供电。':'按此分压比例，'+pos+' 至少需 '+fmt(required,4)+' V 才满足这两项标称下限。');
    add(id,st,label+(st==='risk'?' 输入偏置不满足推荐条件':st==='ok'?' 标称偏置在范围内':' 输入偏置需核对供电'),why,path,'地参考按运放负电源计算。仅复核静态分压，不含输入波形、偏置电流和误差。先核对实际电源、器件版本及信号余量，不宜据此直接调高整板供电。',keys);
   }
  }
  const addresses=new Map();
  for(const c of sensors){
   const f=refs.bme280.rows,[vmin,vmax,iomin,iomax]=f.range.nums,[abs,padExtra]=f.abs.nums;
   const vdd=node(c,8),io=node(c,6),di=node(c,3),ck=node(c,4),cs=node(c,2),sdo=node(c,5);
   if(!grounds.has(node(c,1))||node(c,1)!==node(c,7)){
    add(c.id+'-gnd','ask',c.id+' 地线未确认','GND 引脚与已知参考地未能对应。',[c.id+'.1',c.id+'.7'],'复核参考地后再判断对地电压。',['bme280.pinout']);continue;
   }
   const groups=vdd&&vdd===io?[[vdd,'VDD、VDDIO','8 / 6',Math.max(vmin,iomin),Math.min(vmax,iomax)]]:[[vdd,'VDD','8',vmin,vmax],[io,'VDDIO','6',iomin,iomax]];
   for(const [rail,label,pins,min,max] of groups){
    const voltage=valueAt(rail),known=Number.isFinite(voltage),above=voltage>abs,bad=voltage>max||voltage<min;
    const source=outputs.find(v=>v.out===rail&&v.valid);
    const route=source?[source.id+' ('+source.top+'、'+source.bottom+')',rail]:[rail||'未知电源'];
    const title=c.id+' '+label+(!known?' 电压未知':above?' 超过绝对上限':bad?' 超出工作范围':' 工作电压在范围内');
    const body=(known?'按上游标称值 '+fmt(voltage,4)+' V 估算。':'无法从已知输入推出该脚的供电。')+'正常范围 '+min+'–'+max+' V，绝对上限 '+abs+' V。'+(above?'高出绝对上限 '+fmt(voltage-abs,4)+' V。':'');
    add(c.id+'-supply-'+pins,!known?'ask':above?'danger':bad?'risk':'ok',title,body,[...route,c.id+' 脚 '+pins],
     !known?'提供该电源电压或复核供电路径，不能按网络名猜测。':above||bad?'先勿上电。复核上游电阻、压差、器件具体型号和电源容差。':'标称供电符合工作范围，未计入瞬态与公差。',['bme280.range','bme280.abs','bme280.pinout',...(source?['tlv758p.adjust']:[])]);
   }
   if(!io||cs!==io||!di||!ck||di===ck){
    add(c.id+'-i2c','ask',c.id+' 未确认 I²C 模式','CSB 未直接接 VDDIO，或时钟与数据网络不完整。可能采用 SPI 或受控片选。',[cs||'CSB?',io||'VDDIO?'],'请核对设计意图，暂不套用该器件的 I²C 地址规则。',['bme280.mode']);continue;
   }
   const strap=grounds.has(sdo)?'0x76':io===sdo?'0x77':null;
   const key=JSON.stringify([di,ck]);
   if(strap){
    const ac=key+strap,prior=addresses.get(ac);
    if(prior)add(c.id+'-addr','risk',prior+' 与 '+c.id+' 同址 '+strap,'两颗 BME280 同时连接相同 SDA、SCL，并配置了相同七位地址。',[prior,di,ck,c.id],'检查是否同时供电、是否存在隔离开关，再考虑更改 SDO 地址配置。',['bme280.address','bme280.mode']);
    addresses.set(ac,c.id);
   }else add(c.id+'-strap','ask',c.id+' 地址脚未确认','SDO 未直接接到已识别的地或 VDDIO。',[c.id+'.5',sdo||'未连接'],'检查绑带、电阻和外部控制，SDO 不应悬空。',['bme280.address','bme280.mode']);
   for(const [l,n] of [['SDA',di],['SCL',ck]]){
    if(!busMap.has(n))busMap.set(n,{line:l,net:n,list:[]});
    const bus=busMap.get(n);bus.list.push({id:c.id,io,ioV:valueAt(io),padExtra});
    if(bus.line!==l)bus.conflict=true;
   }
  }
  // Extra buses may be supplied explicitly for devices whose datasheets are not supported.
  for(const b of env.buses||[]){
   const n=find(b.net);
   if(net.nets.includes(b.net)&&!busMap.has(n))busMap.set(n,{line:b.line||n,net:n,list:[]});
  }
  for(const b of busMap.values()){
   const pairs=on(b.net).filter(c=>c.kind==='R'&&c.ohm!==0).map(c=>({c,rail:across(c,b.net)}));
   const branches=[],unclear=[];
   for(const {c,rail} of pairs){
    if(!rail||!rails.has(rail)&&!b.list.some(x=>x.io===rail)){unclear.push(c.id);continue;}
    branches.push({ref:c.id,ohm:c.ohm,rail});
   }
   const ends=new Set(branches.map(e=>e.rail)),voltage=ends.size===1?valueAt([...ends][0]):null;
   const conflict=!!b.conflict||ends.size>1||unclear.length>0||grounds.has(b.net)||rails.has(b.net)||tainted.has(b.net)||[...ends].some(n=>tainted.has(n));
   const lane=evaluateLine({line:b.line,branches,voltage,params:env,handbook:refs.slva689,conflict,extra:b.net});
   lanes.push(lane);
   const trace=[b.net,...branches.map(t=>t.ref+' '+ohms(t.ohm)+' → '+t.rail),...unclear.map(q=>q+' 未归类')];
   add('line-'+b.net,lane.status,b.line+' · '+lane.reason,conflict?'检测到多个可能电压或未归类电阻。不能直接把支路并联。':lane.explanation,trace,lane.action,['slva689.rc','slva689.rise','slva689.sink']);
   if(!conflict&&Number.isFinite(voltage))for(const d of b.list)if(Number.isFinite(d.ioV)&&voltage>d.ioV+d.padExtra+1e-8){
    add(d.id+'-logic-'+b.net,'danger',d.id+' '+b.line+' 上拉电压过高','上拉接 '+fmt(voltage)+' V，接口上限为 VDDIO + '+d.padExtra+' V，即 '+fmt(d.ioV+d.padExtra)+' V。',[...trace,d.id],'不要直接上电。检查上拉电源和电平转换。',['bme280.abs','bme280.mode']);
   }
  }
  const unsupported=ics.filter(c=>!c.profile&&!c.collision&&!c.mismatch);
  if(unsupported.length)add('uncovered','ask',unsupported.length+' 颗芯片没有专用检查','已读出器件信息，未验证这些芯片的电气条件。',unsupported.slice(0,10).map(c=>c.id+' '+c.mpn),'单独核对这些芯片的供电、接口和配置要求。',[]);
  if(!regs.length&&!sensors.length&&!amps.length&&!lanes.length)add('no-model','ask','本工程没有可运行的专用规则','未匹配经过核验的器件与引脚组合，不能给整板下结论。',[],'可手动指定总线与电源参数。需要新器件的规则时先核对原厂资料。',[]);
  const order={danger:0,risk:1,ask:2,ok:3};
  reports.sort((a,b)=>order[a.status]-order[b.status]);
  return {items,ics,covered:ics.filter(c=>c.profile).length,lanes,outputs,biases,reports,nets:net.nets,
   counts:Object.fromEntries(Object.keys(order).map(q=>[q,reports.filter(r=>r.status===q).length]))};
 }
 function modules(list,env,refs){
  return ['SDA','SCL'].map(line=>{
   const branches=list.flatMap((d,i)=>env.installed[i]&&env.enabled[i]?d.pulls.filter(p=>p.line===line).map(p=>({ref:d.name+' · '+p.ref,ohm:resistance(p.value),path:p.path})):[]);
   return evaluateLine({line,branches,voltage:num(env.vbus),params:env,handbook:refs.slva689});
  });
 }
 return {audit,modules,contactRating,ohms,resistance,capUF,itemList,network,fmt,evaluateLine,code};
})();
if(typeof module!=='undefined'&&module.exports)module.exports=Review;
