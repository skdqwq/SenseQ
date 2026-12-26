'use strict';
// Resistance mode is deliberately narrow. Disconnected headers are open,
// and removing the resistor under test must disconnect its two terminals.
// No inference from an in-circuit reading across a second conducting path.
const ColdCheck=(()=>{
 const node=typeof require==='function';
 const bench=node?require('./bench'):Bench;
 const ok=Number.isFinite;
 const field=(v,lo,hi,label)=>{
   if(!ok(v)||v<lo||v>hi)throw Error('请核实'+label+'（'+lo+' ～ '+hi+'）。');
   return v;
 };
 function plan(c){
   const off=reason=>({ok:false,reason,probes:[],blocked:[],volts:[]});
   if(!c||c.format!=='JLCEDA')return off('需完整嘉立创原理图网表。');
   const any=c.parts.filter(q=>!q.dnp);
   if(any.some(q=>q.kind!=='R'&&!(q.port&&/^(?:TP|J|JP|P|CN)\d/i.test(q.id)&&q.pins.length<=2&&
     !/BAT(?:TERY)?\b|电池|VOLTAGE SOURCE/i.test(q.value))))return off('有芯片、储能器件或无法确认为开路的器件，仅纯电阻与可断开接口适用。');
   if(c.elements.some(t=>t.type!=='R'||t.externalLoad||!ok(t.value)||t.value<=0))return off('不能包含零欧、外接负载或非电阻元件。');
   const net=bench.netlist(c),list=[...net.res.values()];
   if(list.length!==any.filter(t=>t.kind==='R').length||!list.length||list.length>48||[...net.terminals.values()].some(t=>!t))return off('需 1 至 48 只可识别的正阻值电阻，各焊盘脚号必须唯一。');
   const adj=new Map();
   for(const e of list)for(const key of [e.a,e.b]){
     if(!adj.has(key))adj.set(key,[]);
     adj.get(key).push(e);
   }
   const across=(e,n)=>n===e.a?e.b:e.a;
   const tap=(n,e)=>net.at(n).find(t=>t.point||t.q.port)?.pin||net.at(n).find(t=>t.q.id===e.id)?.pin;
   const probes=[],blocked=[];
   for(const e of list){
     const reached=new Set([e.a]),walk=[e.a];
     while(walk.length) {
       const n=walk.pop();
       for(const t of adj.get(n)||[])if(t!==e){
         const k=across(t,n);
         if(!reached.has(k)){walk.push(k);reached.add(k)}
       }
     }
     if(reached.has(e.b)){blocked.push(e.id);continue}
     const r={id:e.id,ohms:e.value,tol:e.tol??null,a:e.a,b:e.b,red:tap(e.a,e),black:tap(e.b,e)};
     probes.push(r);
   }
   probes.sort((a,b)=>a.id.localeCompare(b.id,'en',{numeric:true}));
   const ports=bench.links(c,net),port=ports.length===1&&ports[0].feeds.length===1&&!ports[0].parallel.length?ports[0]:null;
   const volts=[];
   if(port&&!blocked.length)for(const q of any){
     if(!q.port||!/^JP\d/i.test(q.id)||q.pins.length!==2||!q.pins.some(t=>t.net===c.ground)||
        !/^(?:SHUNT|JUMPER|跳线|跳帽)$/i.test(q.value))continue;
     const low=q.pins.find(t=>t.net!==c.ground)?.net;
     const ends=adj.get(low);if(!low||!ends||ends.length!==1)continue;
     const bottom=ends[0],n=across(bottom,low),at=adj.get(n);
     if(!n||n===port.to||n===c.ground||at.length!==2)continue;
     const top=at.find(e=>e!==bottom);
     if(!top||across(top,n)!==port.to)continue;
     volts.push({id:q.id,low,top:top.id,bottom:bottom.id,node:n,point:'node:'+n,red:tap(n,top),black:port.ref});
   }
   volts.sort((a,b)=>a.id.localeCompare(b.id,'en',{numeric:true}));
   return {ok:!!probes.length,reason:probes.length?'':'所有待测电阻均有并联通路，不能把表显值当单只阻值。',port,probes,blocked,volts};
 }
 const range=(r,pct,absolute=0)=>({lo:Math.max(0,r*(1-pct/100)-absolute),hi:r*(1+pct/100)+absolute});
 const overlap=(a,b)=>a.hi>=b.lo-1e-8&&b.hi>=a.lo-1e-8;
 const spec=(p,tol)=>range(p.ohms,Math.max(p.tol??0,tol));
 function match(model,ohms,errPct,errOhm,tol){
   field(errPct,0,50,'电阻档误差 %');field(errOhm,0,1e7,'附加误差 Ω');field(tol,0,50,'元件公差 %');
   if(ohms==='OL')return {actual:null,values:[]};
   const actual=range(field(ohms,0,1e10,'阻值 Ω'),errPct,errOhm);
   return {actual,values:model.probes.filter(t=>overlap(actual,spec(t,tol))).map(x=>x.id)};
 }
 function resistance(model,row){
   const p=model.probes.find(t=>t.id===row.id);
   if(!p||row.isolated!==true)throw Error('请先确认已断电并移除全部外接线、仪器和跳帽，且电路无残余电压。');
   const {actual,values}=match(model,row.ohms,row.errPct,row.errOhm,row.tol);
   const expected=spec(p,row.tol);
   const state=!actual?'range':!values.includes(p.id)?'different':actual.lo>=expected.lo-1e-8&&actual.hi<=expected.hi+1e-8?'inside':'border';
   return {kind:'ohm',p,actual,expected,state,values};
 }
 function voltage(board,model,row){
   const a=node?require('./assembly'):Assembly,report=node?require('./assembly-report'):AssemblyReport;
   const q=model.volts.find(t=>t.id===row.id),port=model.port;
   if(!q||row.confirmed!==true)throw Error('请核对被测端、供电和跳帽状态。');
   const config={origin:'plan',from:port.to,ref:port.ground,
     sourceV:field(row.sourceV,.001,100,'测得的端间电压 V'),sourceErrorMV:field(row.sourceErrorMV,0,100000,'端间电压误差 mV'),
     meterMOhm:field(row.meterMOhm,.001,100000,'电压档输入阻抗 MΩ'),meterTolerancePct:field(row.meterTolerancePct,0,50,'输入阻抗误差 %'),
     resTolerancePct:field(row.tol,0,50,'电阻公差 %'),meterErrorMV:field(row.meterErrorMV,0,100000,'电压示值误差 mV'),
     conditions:[{low:[q.low]}]};
   const initial=a.run(board,config);
   const point=initial.points.find(t=>t.point===q.point);
   if(!point||point.red!==q.red||point.black!==q.black)throw Error('测点对应关系已改变，请复核原始网表。');
   config.binding=initial.binding;config.confirmed=true;config.origin='entered';
   config.conditions[0].readings=[{point:q.point,mv:field(row.mv,-1e5,1e5,'分压读数 mV')}];
   const res=a.run(board,config),check=res.history[0];
   const pool=report.pool(res);
   return {kind:'voltage',p:q,expected:check.predicted,state:check.consistent?'compatible':'different',
     verdict:report.verdict(res),candidates:pool.map(t=>({id:t.id,ref:t.ref,label:t.label,kind:t.kind,edits:t.edits,ohm:t.ohm})),
     next:res.choice.next?.red||null};
 }
 function summarize(board,rows){
   const planForBoard=plan(board.c);
   if(!planForBoard.ok)throw Error(planForBoard.reason);
   const m=planForBoard;
   if(!Array.isArray(rows)||rows.length>100)throw Error('单份首测记录最多保存 100 笔。');
   const last=new Map(),live=new Map(),all=[];
   for(const row of rows){
     if(!row||typeof row!=='object'||typeof row.id!=='string'||!['ohm','voltage'].includes(row.kind))throw Error('记录格式无效。');
     const ohm=row.kind==='ohm',result=ohm?resistance(m,row):voltage(board,m,row);
     (ohm?last:live).set(row.id,result);all.push(result);
   }
   const swaps=[],diff=[...last.values()].filter(t=>t.state==='different');
   for(let i=0;i<diff.length;i++)for(const b of diff.slice(i+1)){
     const a=diff[i];
     if(a.values.includes(b.p.id)&&b.values.includes(a.p.id))swaps.push([a.p.id,b.p.id]);
   }
   // Match the latest resistance intervals against both discrete and
   // off-list voltage hypotheses. No unmeasured value counts as agreement.
   const compare=[];
   for(const q of live.values()){
     const ids=[q.p.top,q.p.bottom],seen=ids.filter(id=>last.get(id)?.actual);
     if(!seen.length||q.state==='compatible')continue;
     const fits=q.candidates.filter(t=>seen.every(id=>{
       const cold=last.get(id);
       if(t.kind==='unknown'&&t.ref===id)return overlap(cold.actual,t.ohm);
       const edit=t.edits?.find(e=>e.id===id);
       if(!edit)return overlap(cold.actual,cold.expected);
       if(edit.ohm==null)return false;
       const row=rows.findLast(r=>r.kind==='ohm'&&r.id===id),v=rows.findLast(r=>r.kind==='voltage'&&r.id===q.p.id);
       return overlap(cold.actual,range(edit.ohm,Math.max(edit.tol||0,row.tol,v.tol)));
     }));
     compare.push({id:q.p.id,tested:seen,labels:fits.map(t=>t.label),before:q.candidates.length});
   }
   return {model:m,all,last,live,swaps,compare};
 }
 function record(b,rows){
   summarize(b,rows);
   const clean=rows.map(r=>{
     const keys=r.kind==='ohm'?['kind','id','ohms','errPct','errOhm','tol','isolated']:['kind','id','sourceV','mv','meterMOhm','meterTolerancePct','sourceErrorMV','meterErrorMV','tol','confirmed'];
     return Object.fromEntries(keys.map(k=>[k,r[k]]));
   });
   return {format:'senseq-first-v1',board:b.id,origin:'entered-unverified',rows:clean};
 }
 function restore(b,v){
   if(!v||v.format!=='senseq-first-v1'||v.board!==b.id||v.origin!=='entered-unverified')throw Error('记录与此网表、元件属性或焊盘版本不匹配。请在导出时使用的首测页恢复。');
   return record(b,v.rows).rows;
 }
 return {plan,match,resistance,voltage,summarize,record,restore};
})();
if(typeof module!=='undefined'&&module.exports)module.exports=ColdCheck;
