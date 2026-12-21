'use strict';
// Modified nodal analysis for independently testable circuit partitions.
// All internal quantities are SI. Terminal currents are positive from a to b.
// No electrical connection is inferred from the spelling of a voltage rail.
const Network=(()=>{
 const finite=Number.isFinite;
 const get=(o,k,d)=>o&&Object.hasOwn(o,k)?o[k]:d;
 const numeric=(a,label)=>{if(!finite(a))throw Error('需要有限数值，检查 '+label);return a};
 const union=()=>{
   const p=new Map();
   function find(x){
    if(!p.has(x))p.set(x,x);
    let r=x;while(p.get(r)!==r)r=p.get(r);
    while(x!==r){const next=p.get(x);p.set(x,r);x=next}return r;
   }
   function link(a,b){a=find(a);b=find(b);if(a!==b)p.set(b,a)}
   return {find,link};
 };
 // Row equilibration, sparsity-aware column order, partial pivoting and residual check.
 function solveSparse(rows,rhs){
  const n=rows.length;if(!n)return new Float64Array();
  if(n>30000)throw Error('单个分区的方程数超过 30000');
  const columns=Array.from({length:n},()=>new Set()),y=Float64Array.from(rhs);
  const a=rows.map((r,i)=>{
    let scale=0;for(const v of r.values())scale=Math.max(scale,Math.abs(v));
    if(!scale||!finite(scale))throw Error(Math.abs(y[i])>1e-15?'电压约束冲突或无直流回路':'网络悬浮或存在冗余理想约束');
    const m=new Map();for(const [j,v] of r)if(v!==0){m.set(j,v/scale);columns[j].add(i)}
    y[i]/=scale;return m;
  });
  const ord=Array.from({length:n},(_,i)=>i).sort((a,b)=>columns[a].size-columns[b].size);
  const pivots=new Int32Array(n);
  let cost=0;
  for(let k=0;k<n;k++){
   const j=ord[k],candidates=columns[j];let best=0,p=-1;
   for(const i of candidates){const m=Math.abs(a[i].get(j));if(m>best){p=i;best=m}}
   if(p===-1||best<2e-13)throw Error('方程奇异，可能缺少参考地、存在浮空网络或理想源冲突');
   pivots[k]=p;const pivot=a[p],diag=pivot.get(j);
   for(const index of pivot.keys())columns[index].delete(p);
   cost+=pivot.size*candidates.size;
   if(cost>4500000)throw Error('该密集分区超过本地单次计算预算');
   for(const i of candidates){
    const r=a[i],f=r.get(j)/diag;r.delete(j);y[i]-=f*y[p];
    for(const [col,v] of pivot){
     if(col===j)continue;
     const x=(r.get(col)||0)-f*v;
     if(x===0){r.delete(col);columns[col].delete(i)}
     else{if(!r.has(col))columns[col].add(i);r.set(col,x)}
    }
   }
   candidates.clear();
  }
  const x=new Float64Array(n);
  for(let k=n-1;k>=0;k--){
   const i=pivots[k],j=ord[k],r=a[i];let t=y[i];
   for(const [col,v] of r)if(col!==j)t-=v*x[col];
   x[j]=t/r.get(j);
   if(!finite(x[j]))throw Error('节点解溢出');
  }
  for(let i=0;i<n;i++){
   let error=-rhs[i],scale=Math.abs(rhs[i]);
   for(const [j,v] of rows[i]){error+=v*x[j];scale+=Math.abs(v*x[j])}
   if(!finite(error)||!finite(scale)||Math.abs(error)>1e-12+2e-8*scale)throw Error('回代误差过大，结果未采用');
  }
  return x;
 }
 function diode(e,v){
  const vt=(e.n||1)*8.617333262e-5*((e.temp??25)+273.15),is=e.is;
  if(!(finite(vt)&&finite(is)&&vt>0&&is>0))throw Error('二极管需要正的 Is、n 和有效温度');
  const z=v/vt,w=Math.exp(Math.min(z,42)),g=is*w/vt;
  return {g,i:is*(w-1)+(z>42?g*(v-42*vt):0),extended:z>42};
 }
 const hasControl=e=>['E','G','A','REG'].includes(e.type);
 const needsI=e=>['V','E','A','REG','L'].includes(e.type);
 const nodes=e=>hasControl(e)?[e.a,e.b,e.p,e.q]:[e.a,e.b];
 const phasor=e=>{
  const mag=e.ac||0,t=(e.phase||0)*Math.PI/180;
  return [mag*Math.cos(t),mag*Math.sin(t)];
 };
 function setup(c,s={}){
  if(s.hz!=null&&(!finite(s.hz)||s.hz<0))throw Error('频率必须是非负有限数值');
  const rails=new Map(Object.entries({...c.rails,...s.rails})),ground=c.ground||'0',alias=union();
  if(rails.has(ground)&&rails.get(ground)!==0)throw Error('参考地上指定了非零电压。');
  rails.set(ground,0);
  const ids=new Set(),all=new Set([...(c.nodes||[]), ...rails.keys()]),shorts=[],elements=[];
  for(const original of c.elements){
    if(ids.has(original.id)||!original.id)throw Error('重复或空元件位号 '+original.id);
    ids.add(original.id);
    if(original.skip||get(s.disable,original.id,false))continue;
    const e={...original,value:get(s.values,original.id,original.value)};
    if(!['R','C','L','I','V','G','E','A','REG','D'].includes(e.type))throw Error('不支持的元件类型 '+e.type);
    if(!['A','D'].includes(e.type))numeric(e.value,e.id);
    if(['C','R','L'].includes(e.type)&&e.value<0)throw Error('元件值不可为负 '+e.id);
    if(e.dcr!=null&&(!finite(e.dcr)||e.dcr<0||e.type!=='L'))throw Error('DCR 仅适用于电感且必须非负 '+e.id);
    for(const k of ['ac','phase','power','rated','is','n','temp'])if(e[k]!=null)numeric(e[k],e.id);
    for(const k of ['power','rated','is','n'])if(e[k]!=null&&e[k]<=0)throw Error(e.id+' 的 '+k+' 必须为正');
    for(const n of nodes(e)){if(typeof n!=='string'||!n.length)throw Error('缺少网络 '+e.id);all.add(n)}
    if((e.type==='R'&&e.value===0)||(e.type==='L'&&!(s.hz>0)&&!(e.dcr>0))){
     alias.link(e.a,e.b);shorts.push(e);
    }else elements.push(e);
  }
  const canonical=alias.find,fixed=new Map(),errors=[],invalid=new Set(),members=new Map();
  for(const name of all){
   const n=canonical(name);
   if(!members.has(n))members.set(n,[]);
   members.get(n).push(name)
  }
  for(const [name,v] of rails){
   const n=canonical(name),val=s.hz>0?get(s.acRails,name,0):v;numeric(val,name);
   if(fixed.has(n)&&Math.abs(fixed.get(n)-val)>1e-10){
    errors.push({code:'SHORT',members:members.get(n),reason:'零阻路径将两个不同指定电位短接',links:shorts.filter(e=>canonical(e.a)===n).map(e=>e.id)});invalid.add(n);
   }
   fixed.set(n,val);
  }
  const parts=new Map(),con=union(),free=new Set(),connected=new Set();
  for(const e of elements){
    for(const k of (hasControl(e)?['a','b','p','q']:['a','b']))e[k]=canonical(e[k]);
    if(e.type==='C'&&!(s.hz>0))continue;
    const floating=nodes(e).filter(n=>!fixed.has(n));
    for(const n of floating){free.add(n);connected.add(n);con.link(floating[0],n)}
  }
  for(const n of free){
    const key=con.find(n);
    if(!parts.has(key))parts.set(key,{names:[],items:[],anchors:new Set()});
    parts.get(key).names.push(n);
  }
  let serial=0;
  for(const e of elements){
    if(e.type==='C'&&!(s.hz>0))continue;
    const unknown=nodes(e).find(n=>!fixed.has(n)),key=unknown!==undefined?con.find(unknown):Symbol('fixed'+ ++serial);
    if(!parts.has(key))parts.set(key,{names:[],items:[],anchors:new Set()});
    const b=parts.get(key);b.items.push(e);for(const n of nodes(e))if(fixed.has(n))b.anchors.add(n);
  }
  return {elements,fixed,all,invalid,members,parts:[...parts.values()],canonical,errors,shorts,connected};
 }
 function block(part,info,s){
  const items=part.items,labels=part.names,pos=new Map(labels.map((n,i)=>[n,i])),aux=new Map();
  let count=labels.length;
  const ac=s.hz>0,w=ac?2*Math.PI*s.hz:0,refs=info.fixed;
  if([...part.anchors].some(n=>info.invalid.has(n)))throw Error('分区接到了冲突的电源');
  for(const e of items)if(needsI(e))aux.set(e.id,count++);
  const size=ac?count*2:count;
  if(size>30000)throw Error('方程过多');
  const diodes=items.filter(e=>e.type==='D');
  if(ac&&diodes.length)throw Error('交流求解不含非线性二极管小信号模型');
  const dV=new Map(diodes.map(e=>[e.id,0]));
  let solution=null,iterations=0,ready=false;
  function at(name,im=false){
    if(im&&!ac)return 0;
    return refs.has(name)?(im?0:refs.get(name)):solution[pos.get(name)+(im?count:0)];
  }
  function difference(e,im=false){return at(e.a,im)-at(e.b,im)}
  for(;iterations<(diodes.length?100:1);iterations++){
   const matrix=Array.from({length:size},()=>new Map()),rhs=new Float64Array(size);
   function put(i,j,m){
    if(m===0||i===undefined)return;
    if(!finite(m))throw Error('元件参数超出数值范围');
    const r=matrix[i],x=(r.get(j)||0)+m;
    if(x===0)r.delete(j);else r.set(j,x);
   }
   function term(i,node,real,imag=0){
    if(i===undefined)return;
    if(typeof node==='string'&&refs.has(node)){
      const u=refs.get(node);rhs[i]-=real*u;if(ac)rhs[i+count]-=imag*u;return;
    }
    const j=typeof node==='string'?pos.get(node):node;
    if(j===undefined)throw Error('内部节点不一致');
    put(i,j,real);
    if(ac){put(i+count,j+count,real);put(i,j+count,-imag);put(i+count,j,imag)}
   }
   function source(i,re,im=0){if(i!==undefined){rhs[i]+=re;if(ac)rhs[i+count]+=im}}
   function pair(i,e,k,b=0){term(i,e.a,k,b);term(i,e.b,-k,-b)}
   for(const e of items){
    const a=pos.get(e.a),b=pos.get(e.b),z=aux.get(e.id);
    if(e.type==='R'||e.type==='C'||e.type==='D'){
     let g=0,imag=0;
     if(e.type==='R')g=1/e.value;
     else if(e.type==='C')imag=w*e.value;
     else{const v=dV.get(e.id),l=diode(e,v);g=l.g;source(a,g*v-l.i);source(b,l.i-g*v)}
     pair(a,e,g,imag);pair(b,e,-g,-imag);
    }else if(e.type==='I'){
     const [re,im]=ac?phasor(e):[e.value,0];source(a,-re,-im);source(b,re,im);
    }else if(e.type==='G'){
     term(a,e.p,e.value);term(a,e.q,-e.value);term(b,e.p,-e.value);term(b,e.q,e.value);
    }else{
     term(a,z,1);term(b,z,-1);
     if(e.type==='V'){pair(z,e,1);source(z,...(ac?phasor(e):[e.value,0]))}
     else if(e.type==='L'){pair(z,e,1);term(z,z,-(e.dcr||0),-w*e.value)}
     else if(e.type==='E'){pair(z,e,1);term(z,e.p,-e.value);term(z,e.q,e.value)}
     else {term(z,e.p,1);term(z,e.q,-1);source(z,e.type==='REG'&&!ac?e.value:0)}
    }
   }
   solution=solveSparse(matrix,rhs);
   let maxStep=0;
   for(const e of diodes){
    const guess=dV.get(e.id),v=difference(e),step=v-guess;
    maxStep=Math.max(maxStep,Math.abs(step));
    const jump=step>0&&v>0?Math.min(v,Math.max(0,guess)+0.09):v;
    dV.set(e.id,jump);
   }
   if(maxStep<1e-9){ready=true;break}
  }
  if(!ready)throw Error('二极管迭代未收敛');
  const V=new Map(labels.map(n=>[n,[at(n),at(n,true)]])),currents=new Map(),balance=new Map(labels.map(n=>[n,[0,0,0]]));
  function inject(k,i,j){
   if(!balance.has(k))return;
   const b=balance.get(k);b[0]+=i;b[1]+=j;b[2]+=Math.hypot(i,j);
  }
  for(const e of items){
   const vr=difference(e),vi=difference(e,true);
   let i=0,j=0;
   if(e.type==='R'){i=vr/e.value;j=vi/e.value}
   else if(e.type==='C'){i=-vi*w*e.value;j=vr*w*e.value}
   else if(e.type==='I'){[i,j]=ac?phasor(e):[e.value,0]}
   else if(e.type==='G'){i=e.value*(at(e.p)-at(e.q));j=e.value*(at(e.p,true)-at(e.q,true))}
   else if(e.type==='D'){const d=diode(e,vr);if(d.extended)throw Error('超出二极管指数近似范围');i=d.i}
   else{i=solution[aux.get(e.id)];j=ac?solution[aux.get(e.id)+count]:0}
   if(!finite(i)||!finite(j)||!finite(i*vr+j*vi))throw Error('电流或功率溢出，分区未采用');
   inject(e.a,i,j);inject(e.b,-i,-j);
   currents.set(e.id,{i,j,vr,vi,power:i*vr+j*vi});
  }
  let residual=0;
  for(const [re,im,scale] of balance.values()){
    residual=Math.max(residual,Math.hypot(re,im));
    if(Math.hypot(re,im)>1e-11+scale*1e-7)throw Error('基尔霍夫电流守恒复核失败');
  }
  return {V,currents,residual,iterations:iterations+1};
 }
 function solve(c,s={}){
   const z=setup(c,s),volt=new Map(),I=new Map(),groups=[],railI=new Map();
   for(const [n,v] of z.fixed)if(!z.invalid.has(n))volt.set(n,[v,0]);
   let maxKCL=0;
   for(const [id,p] of z.parts.entries()){
    const record={id,nodes:p.names.flatMap(q=>z.members.get(q)),elements:p.items.map(t=>t.id),anchors:[...p.anchors].flatMap(q=>z.members.get(q))};
    try{
     const result=block(p,z,s);
     for(const [n,v] of result.V)volt.set(n,v);
     for(const [n,v] of result.currents)I.set(n,v);
     record.solved=true;record.iterations=result.iterations;maxKCL=Math.max(maxKCL,result.residual);
    }catch(e){record.solved=false;record.reason=e.message;z.errors.push({code:'BLOCK',id,reason:e.message,members:record.nodes,links:record.elements})}
    groups.push(record);
   }
   for(const e of z.elements){
    const va=volt.get(e.a),vb=volt.get(e.b);
    if(!va||!vb)continue;
    if(e.type==='C'&&!s.hz)I.set(e.id,{i:0,j:0,vr:va[0]-vb[0],vi:0,power:0});
    const d=I.get(e.id);if(!d)continue;
    for(const [n,sign] of [[e.a,1],[e.b,-1]])if(z.fixed.has(n)){
      const r=railI.get(n)||[0,0];r[0]+=sign*d.i;r[1]+=sign*d.j;railI.set(n,r);
    }
   }
   const volts=Object.create(null),acs=Object.create(null),curr=Object.create(null);
   for(const name of z.all){
     const n=z.canonical(name),v=volt.get(n);
     volts[name]=v?.[0]??null;
     if(s.hz)acs[name]=v?{re:v[0],im:v[1],mag:Math.hypot(...v),phase:Math.atan2(v[1],v[0])*180/Math.PI}:null;
     if(railI.has(n))curr[name]=railI.get(n)[0];
   }
   return {volts,ac:acs,currents:Object.fromEntries(I),railCurrent:curr,maxKCL,groups,errors:z.errors,unknown:[...z.all].filter(n=>volts[n]===null),shorts:z.shorts.map(v=>v.id)};
 }
 // Stable change detector for circuit records, not a signature.
 function fingerprint(data){
  function ordered(k,x){return x&&typeof x==='object'&&!Array.isArray(x)?Object.fromEntries(Object.keys(x).sort().map(t=>[t,x[t]])):x}
  const s=JSON.stringify(data,ordered);
  let a=2166136261,b=5381;
  for(let i=0;i<s.length;i++){const n=s.charCodeAt(i);a=Math.imul(a^n,16777619);b=Math.imul(b,33)^n}
  return (a>>>0).toString(36)+'-'+(b>>>0).toString(36)+'-'+s.length;
 }
 // Detect two-terminal battery candidates without joining named returns.
 function batteryPort(u){
   const f=x=>String(x??'').trim(),pin=(u,p)=>u.id+'.'+p.no;
   const gnd=/^(?:[A-Z]*GND[0-9]*|VSS[0-9]*|0V|0|BAT[-_]?N|B-|BAT-|VBAT-|BATT-)$/i;
   const pos=/^(?:VBAT(?:TERY)?[0-9]*|VBATT|BATT?(?:ERY)?(?:[+_]?P|\+)?|BVCC|B\+|BAT_VCC|V_BAT|V_BATT|VBAT\+)$/i;
   if(u.pins.length!==2||!u.pins.every(t=>t.net))return;
   const names=u.pins.map(t=>[f(t.net),f(t.name)]);
   const negative=names.map(a=>a.some(v=>gnd.test(v)||v==='-'||v==='−'));
   const positive=names.map(a=>a.some(v=>pos.test(v)||v==='+'));
   const named=/^(?:BT|BAT|BATT|BATTERY|CELL|GB)[_-]?\d/i.test(u.id);
   const strong=names.map(a=>a.some(v=>pos.test(v)));
   if(!named&&(!/^(?:J|P|CN|CON|X|H)\d/i.test(u.id)||!(strong[0]&&negative[1]||strong[1]&&negative[0])))return;
   const direction=negative[0]&&!negative[1]&&!positive[0]?1:negative[1]&&!negative[0]&&!positive[1]?0:positive[0]&&!positive[1]&&!negative[0]?0:positive[1]&&!positive[0]&&!negative[1]?1:null;
   const a=u.pins[direction??0],b=u.pins[1-(direction??0)];
   return {id:u.id,a:a.net,b:b.net,pa:pin(u,a),pb:pin(u,b),inferred:direction!==null,basis:named?'电池位号':'双针接口与电池网名'};
 }
 return {solve,solveSparse,setup,nodes,union,fingerprint,batteryPort};
})();
if(typeof module!=='undefined'&&module.exports)module.exports=Network;
