'use strict';
const AssemblyReport=(()=>{
 const A=typeof require==='function'?require('./assembly.js'):Assembly;
 const fmt=(n,k=3)=>String(+n.toFixed(k));
 const range=(x,unit='mV',k=2)=>{
  if(!x)return '悬空 · 不作判断';
  const scale=10**k;
  return fmt(Math.floor(x.lo*scale)/scale,k)+' – '+fmt(Math.ceil(x.hi*scale)/scale,k)+' '+unit;
 };
 const ohm=n=>n===null?'开路':n>=1e6?fmt(n/1e6,7)+' MΩ':n>=1000?fmt(n/1e3,6)+' kΩ':fmt(n,5)+' Ω';
 function band(t){
  const {lo,hi}=t.ohm;
  const k=lo>=1e6?1e6:lo>=1e3?1e3:1;
  return range({lo:lo/k,hi:hi/k},k>1e3?'MΩ':k>1?'kΩ':'Ω',3)+(t.highLimit||t.lowLimit?'（触及搜索边界）':'');
 }
 const all=r=>r.remaining.concat(r.inverse.estimates);
 const pool=r=>{const m=new Map(all(r).map(t=>[t.id,t]));return r.pool.map(k=>m.get(k))};
 const change=t=>t.kind==='unknown'?ohm(t.before)+' → '+band(t):t.edits?.length?
  t.edits.map(x=>x.id+' '+ohm(x.before)+' → '+ohm(x.ohm)).join('，'):t.contact?'该网络在全部相关工况下均未拉低':'按网表标称值与公差计算';
 const short=t=>t.kind==='unknown'?t.ref+' 约 '+band(t):t.label;
 function restoreList(r){
  if(unchecked(r).length)return [];
  const targets=r.sameParts;
  return r.resistors.filter(z=>targets.includes(z.id)).map(z=>({
   id:z.id,ohm:z.ohm,sku:z.sku,mpn:z.mpn,pack:z.pack,label:[z.id,ohm(z.ohm),z.sku||z.pack].filter(Boolean).join('　')
  }));
 }
 function route(q){
  if(!q?.chosen)return '';
  const part=q.battery?q.battery.pa+' → '+q.battery.pb+'　':'';
  const series=q.series?'　合计 '+ohm(q.series.ohm)+'，标称 '+fmt(q.series.ua)+' µA，恒压 30 天约 '+fmt(q.series.mah30,2)+' mAh。':'';
  return part+q.from+' → '+q.chosen.map(x=>x.id).join(' → ')+' → '+q.ref+'。'+series;
 }
 const unchecked=r=>[...new Set(r.comparisons.flatMap(t=>t.capture?.otherChanges||[]))];
 function verdict(r){
  if(unchecked(r).length)return '先核对 '+unchecked(r).join('、')+' 的额外变化';
  if(r.status==='conflict')return '这组读数无法同时解释';
  if(r.status==='nominal')return '已检查的假设里，只有按图装配相容';
  if(r.status==='suspect')return '优先核对 '+short(pool(r)[0]);
  if(r.sameParts.length)return '先核对 '+r.sameParts.join('、')+'，仍有 '+r.pool.length+' 种解释';
  if(!r.history.length)return r.devices.length?'先确认这些节点能否视为稳态高阻':r.choice.next?'先选一个能缩小范围的测点':'先核对可用的测量条件';
  if(r.compatible&&!r.comparisons.length&&r.history.every(t=>t.unit==='µA')&&r.choice.next)
   return '总电流在按图范围内，继续测 '+r.choice.next.label;
  return '仍有 '+r.pool.length+' 种解释'+(r.compatible?'，包括按图装配':'，按图装配已排除');
 }
 const pin=p=>'红笔 '+p.red+'（'+p.from+'） · 黑笔 '+p.black+'（'+p.to+'）';
 const unitFor=x=>x.key.endsWith('/total')||x.key.startsWith('delta/')?'µA':'mV';
 const deltaLine=t=>'A₁ '+fmt(t.beforeUA,6)+' → B '+fmt(t.duringUA,6)+' → A₂ '+fmt(t.afterUA,6)+' µA　·　变化 '+fmt(t.value,6)+' µA';
 const deltaTitle=t=>[t.device,t.site].filter(Boolean).join(' · ');
 function deltaAdvice(t){
  const limit=Math.floor(t.radiusBelowUA*1e4)/1e4;
  return '只改变 '+deltaTitle(t)+'。A 为'+t.labelA+'，B 为'+t.labelB+'，随后恢复 A。若两倍单次电流误差加其余负载最大变化小于 '+fmt(limit,4)+' µA，当前 '+t.bands.length+' 种解释按变化量最多剩 '+t.worst+' 种。';
 }
 function traceLines(t){
  const v=t.options;
  return [(t.synthetic?'合成波形':'用户导入的波形')+' · '+v.channel+' = '+v.bLevel+' 对应 B · '+t.points+' 点 · '+fmt(t.durationMS,6)+' ms · 最大间隔 '+fmt(t.maxGapMS,6)+' ms',
   ...t.guardPins.map(g=>'静默通道 '+g.channel+' → '+g.pin+'（'+g.net+'） · 全记录采样均为 '+g.level+(g.pad?' · 焊盘 X '+g.pad.x+'、Y '+g.pad.y+' mil':' · 仅按网表核对')),
   ...(t.otherChanges.length?['还有 '+t.otherChanges.join('、')+' 发生变化，未作为静默条件核对。请先确认与其他负载的关系。']:[]),
   '三段首尾各避开 '+v.trimMS+' ms · 间隔限制 '+v.maxGapMS+' ms · 段内峰峰值限制 '+v.maxSpanUA+' µA',
   ...t.windows.map((w,i)=>['A₁','B','A₂'][i]+'　'+fmt(w.fromMS,6)+' 至 '+fmt(w.toMS,6)+' ms　·　'+(w.last-w.first+1)+' 个采样间隔　·　均值 '+fmt(w.meanUA,6)+' µA　·　峰峰值 '+fmt(w.maxUA-w.minUA,6)+' µA'),
   '本记录可按采样摘要复算，未保存原始 CSV。确认原始数据时请重新导入。'];
 }
 function auditIntro(a){
  if(!a)return '';
  if(a.skipped)return a.reason;
  return '末组对照前后，含清单外阻值的解释数 '+a.before+' → '+a.after+(a.added.length?'，新增反推 '+a.added.join('、'):'')+'。';
 }
 function auditReason(s){
  if(s.retained)return '保留';
  if(s.driftFloorUA===null)return '电流或其他约束不符，仅放宽背景变化仍无法解释';
  if(!s.driftFloorUA)return '联合复算不符，未得到有效变化下限';
  return '其他负载至少变化 '+s.driftFloorUA+' µA 才可能解释';
 }
 function auditLines(a){
  if(!a)return [];
  if(a.skipped)return [a.reason];
  return [auditIntro(a),...a.entries.map(s=>s.label+'　'+range(s.physical,'µA',3)+'　'+auditReason(s)),
   '下限按保守区间估算。达到下限仍须重新计算。其他负载在 B 期间的变化要独立核实。'];
 }
 function deltaDetails(t){
  const lines=['单次表误差 ± '+t.errorUA+' µA · 其余负载最大变化 '+t.driftUA+' µA · 两次 A 相差 '+fmt(t.restoreUA,5)+' µA',
   '变化取 B 减两次 A 的均值。筛查使用三个原读数。按图变化范围 '+range(t.normal.predicted,'µA',3)+'，三笔联合'+(t.normal.ok?'相容':'不相容')+'。'];
  if(t.matches.length===1){
   const q=t.matches[0];
   lines.push(q.label+' · 电阻电流变化 '+range(q.physical,'µA',3)+' · 其余负载可能在 '+range(q.background,'µA',3)+' 内。');
  }
  if(t.audit)lines.push(...auditLines(t.audit));
  if(t.capture)lines.push(...traceLines(t.capture));
  return lines;
 }
 function action(r){
  if(unchecked(r).length)return {kind:'unverified',title:'先确认只有一个变量改变',
   text:'未指定为静默通道的 '+unchecked(r).join('、')+' 也有变化。请核对是否影响其他负载。下方仅列出假设成立时的解释，请勿据此直接返修。'};
  const {next,verify,current,change}=r.choice;
  if(next)return {kind:'probe',title:'测 '+next.red+' 对 '+next.black+' 的电压',point:next,
   text:next.conditionLabel+'。在给定误差内，下一笔最多剩 '+next.worst+' 种解释。'};
  if(verify)return {kind:'verify',title:'换一对焊盘复核',point:verify,
   text:verify.conditionLabel+'。预计表显 '+range(verify.expected)+'，按图为 '+range(verify.nominal)+'。这次复核与已有读数可能相关。'};
  if(change)return {kind:'change',title:'当前工况已难以区分',
   text:'可推演改变 '+change.id+' 的状态。新工况为'+change.label+'。'+
    (change.kind==='voltage'?'再比较 '+change.red+' 与 '+change.black+'。':(change.needsTighter?'现有电流误差过大。':'')+'重新核对背景电流。若两倍表误差与背景宽度之和小于 '+fmt(Math.floor(change.gapUA*1e5)/1e5,5)+' µA，单独测电流最多剩 '+change.worst+' 种。')+'请先核实跳帽用途。'};
  if(r.choice.delta)return {kind:'delta',title:'背景未知时，比较两种工况',text:deltaAdvice(r.choice.delta)};
  if(current)return {kind:'current',title:'补一笔同边界电流',condition:current.condition,
   text:current.label+'。'+(current.needsTighter?'按之前的误差无法保证分开。':'')+'若两倍电流表绝对误差加其余电流区间宽度小于 '+fmt(Math.floor(current.gapUA*1e5)/1e5,5)+' µA，一笔最多剩 '+current.worst+' 种。须已知其他电流范围，移开电压表后单独测量。'};
  if(r.status==='conflict')return {kind:'conflict',title:'先回查读数与条件',text:'核对 mV 和 µA、表笔方向、开关状态及其他负载。多处错料和主动驱动也可能使全部单故障候选失配。'};
  if(r.sameParts.length&&r.pool.length>1)return {kind:'site',title:'已缩小到相同位号',text:'剩余解释均指向 '+r.sameParts.join('、')+'，现有精度无法确认具体原因。请独立复核实物标识、焊点和阻值。'};
  if(r.status==='suspect')return {kind:'check',title:'核对器件与焊点',text:'没有另一对能可靠区分按图装配的测点。先核对实物位号、标识和焊点，再用独立方法确认。'};
  if(r.status==='nominal')return {kind:'done',title:'这次复核到此为止',text:'这只说明本次工况和筛查范围未见矛盾。高阻、并联路径或未列入的偏差仍可能不可见。'};
  return {kind:'blocked',title:'现有测点不能保证分开',text:'保留候选。请确认是否有其他稳定工况，或独立复核实物标识和焊点。'};
 }
 function record(b,c,r){
  return {type:'senseq-assembly-1',boardId:b.id,binding:r.binding,origin:c.origin,config:structuredClone(c)};
 }
 function restore(b,f){
  if(!f||f.type!=='senseq-assembly-1'||f.boardId!==b.id||!f.config||f.config.origin!==f.origin)
   throw Error('这份记录与当前工程、焊盘版本或读数来源不符。请先打开同一份工程。');
  const r=A.run(b,f.config);
  if(r.binding!==f.binding)throw Error('记录中的工况、仪表或筛查范围已经变化。');
  return {config:structuredClone(f.config),result:r};
 }
 function text(b,c,r,name,sch){
  const a=action(r),q=r.limits,headline=verdict(r);
  const out=['SenseQ · 装配反查','工程　'+name,'来源　'+r.caption,'工况标识　'+r.binding,
   '原理图　'+(sch?'嘉立创 EDA '+sch.version+' · '+(sch.passed?'检查通过':'检查未通过')+' · 重叠 '+(sch.overlaps??'未知')+' · '+(sch.issues.map(x=>x.rule+' × '+x.count).join('，')||'无规则记录'):'未运行原生检查'),
   'PCB　'+(b.map.ok?b.map.name+' · '+b.map.matched+' 个引脚对齐 · PCB DRC 通过 · 飞线 0':b.map.reason),
   '',headline,a.title,a.text];
  if(a.point)out.push(pin(a.point));
  if(r.choice.change){const q=r.choice.change;out.push('切换后的预计范围',...q.bands.map(t=>t.label+'　'+range(t.range,q.kind==='voltage'?'mV':'µA')))}
  if(r.comparisons.some(t=>t.capture?.otherChanges.length))out.push('注意另有数字通道切换。先确认是否影响其他负载，再使用定位结果。');
  if(r.choice.delta)out.push('预计电阻电流变化，不含表误差和其余负载变化',...r.choice.delta.bands.map(t=>t.label+'　'+range(t.range,'µA',3)));
  if(r.boundary.chosen)out.push('固定电阻回路之一　'+route(r.boundary));
  const wanted=restoreList(r);
  if(wanted.length)out.push('','原工程用料 · 需与实物核对',...wanted.map(z=>[z.label,z.mpn,z.pack!==z.sku&&z.sku?z.pack:''].filter(Boolean).join('　')));
  out.push('','测量边界',r.from+' → '+r.ref+' · '+q.sourceV+' V ± '+q.sourceErrorMV+' mV · 电阻公差下限 '+q.resTolerancePct+'%',
   '电压表 '+q.meterMOhm+' MΩ ± '+q.meterTolerancePct+'% · 总误差 ± '+q.meterErrorMV+' mV',
   '排查位号 '+r.scope.join('、')+' · '+r.tests.map(k=>A.modes[k]).join('、')+' · 连续反推'+(c.infer===false?'关闭':'开启'),
   '附加阻值 '+(r.extraOhm.map(ohm).join('、')||'无'));
  for(const [i,k] of c.conditions.entries()){
   out.push('','工况 '+(i+1)+'　'+r.conditions[i].label,'按图电阻电流 '+range(r.normal.loads[i],'µA'));
   if(k.totalUA!==undefined)out.push('总电流 '+k.totalUA+' ± '+k.currentErrorUA+' µA · 其余 '+range(k.otherUA,'µA',5));
   for(const v of k.readings||[]){
    const p=r.points.find(t=>t.condition===i&&t.point===v.point);
    out.push(pin(p)+'　'+v.mv+' mV · 按图 '+range(r.normal.display[p.index]));
   }
   if(k.skip?.length)out.push('不可测 '+k.skip.join('、'));
  }
  for(const t of r.comparisons)out.push('',t.caption,deltaLine(t),...deltaDetails(t));
  out.push('','离散筛选经过 · 初始 '+r.count);
  for(const t of r.history)out.push(t.caption+'　'+fmt(t.value,6)+' '+t.unit+'　按图 '+range(t.predicted,t.unit)+'　'+(t.consistent?'相容':'不相容')+'　'+t.before+' → '+t.after);
  if(r.catalogConflict.length)out.push('与全部离散候选冲突的一组读数　'+r.catalogConflict.map(t=>t.caption+' '+fmt(t.value,6)+' '+unitFor(t)).join('，'));
  out.push('','当前解释 · 同一位号的单只错值合并为反推区间');
  for(const t of pool(r))out.push(t.label+'　'+change(t)+(a.point?'　预计表显 '+range(t.display[a.point.index]):''));
  if(!r.pool.length)out.push('无相容解释。');
  out.push('','边界与局限',...r.notes,'','仅在本机复算。手录或演练数据不代表独立实物验证。');
  return out.join('\n')+'\n';
 }
 return {unchecked,auditIntro,auditReason,unitFor,deltaLine,deltaTitle,deltaAdvice,deltaDetails,traceLines,fmt,range,ohm,band,all,pool,change,short,restoreList,route,verdict,pin,action,record,restore,text};
})();
if(typeof module!=='undefined'&&module.exports)module.exports=AssemblyReport;
