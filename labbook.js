'use strict';
const Labbook=(()=>{
 const node=typeof require==='function',T=node?require('./triage.js'):Triage,W=node?require('./current.js'):CurrentLog;
 const finite=Number.isFinite;
 const validReading=x=>x==null||finite(x);
 function log(value){
   if(value==null)return null;
   const r=value.report;
   if(!(r&&typeof value.title==='string'&&typeof value.synthetic==='boolean'&&Array.isArray(r.bucket)&&r.bucket.length>0&&r.bucket.length<=600&&
      r.bucket.every(x=>x&&finite(x.min)&&finite(x.max)&&x.min<=x.max)&&Array.isArray(r.warnings)&&r.warnings.length<=40&&r.warnings.every(t=>typeof t==='string')&&Array.isArray(r.bouts)&&r.bouts.length<=60&&
      r.bouts.every(b=>b&&[b.at,b.max,b.duration,b.samples].every(finite))&&[r.peak,r.floor,r.duration,r.points,r.threshold,r.count,r.mean,r.highFraction,r.typical,r.chargeUAh].every(finite)&&
      [r.period,r.share,r.base,r.excess].every(validReading)&&Number.isInteger(r.points)&&r.points>=2&&r.duration>0&&r.typical>0&&r.highFraction>=0&&r.highFraction<=1+1e-9&&
      ['periodic','steady','pulse','review'].includes(r.kind)))throw Error('电流汇总记录格式不完整，请重新导入原始 CSV');
   if(r.windows!=null){
     const z=r.windows;
     if(!finite(z.width)||z.width<=0||!Number.isInteger(z.full)||z.full<3||z.full>1001||!finite(z.tail)||z.tail<0||
        !Array.isArray(z.top)||z.top.length!==3||z.top.some(b=>!b||![b.from,b.to,b.mean,b.chargeUAh].every(finite)||
        b.from<0||b.to>b.from+z.width+1e-8||b.to<=b.from||b.to>r.duration+1e-8||!validReading(b.share)))
         throw Error('电量分段记录不完整，请重新导入原始 CSV');
   }
   if(!(node?require('./bursts.js'):BurstCharge).valid(r))throw Error('越阈分组与波形摘要不一致，请重新导入原始 CSV。');
   if(value.window&&(!finite(value.window.from)||value.window.from<0||value.window.to!=null&&
    (!finite(value.window.to)||value.window.to<=value.window.from)))throw Error('波形截取范围无效。');
   return W.portable(value);
 }
 function firmware(value){
   if(!value)return null;
   const hits=value.hits,dates=value.timers??[];
   if(!Array.isArray(hits)||hits.length>400||hits.some(q=>!Number.isInteger(q.line)||typeof q.label!=='string')||
      !Array.isArray(dates)||dates.length>200||dates.some(q=>!Number.isInteger(q.line)||!finite(q.seconds)))throw Error('固件线索记录无效');
   return {name:String(value.name||'本地源码'),hits:hits.map(q=>({tag:String(q.tag),label:q.label,line:q.line})),
    timers:dates.map(v=>({line:v.line,api:String(v.api),seconds:v.seconds})),paired:value.paired===true,limit:String(value.limit||''),synthetic:value.synthetic===true};
 }
 function read(v={}){
   const records=v.records||[];
   if(!Array.isArray(records)||records.length>500)throw Error('最多可恢复 500 条排查记录');
   return {records:records.map(T.validRecord),lab:v.lab===true,waveBound:v.waveBound===true,
      oneChange:v.oneChange===true,sameBoundary:v.sameBoundary===true,after:log(v.after)};
 }
 function checklist(name,r,plan,env,details={}){
   // Markdown is intended for human review, includes no raw schematic or C code.
   const esc=v=>String(v??'').replace(/[\r\n\t]/g,' ').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replace(/([\\\x60*_[\]#|!~])/g,'\\$1');
   const val=(v,s='µA')=>finite(v)?(+v.toFixed(5))+' '+s:'未填写';
   const designOnly=!finite(plan.measured)&&!details.log&&!plan.history.length;
   const lines=['# SenseQ 单板低功耗排查单','',esc(name)+'　·　'+(plan.simulation?'合成演练，不能计作样机数据':designOnly?(r.preflight?.isolation?'测点筛选与整板读数分开记录':'设计复核，尚无实测读数'):'本地记录，读数来源未独立核验'),''];
   if(details.project){
     const project=typeof require==='function'?require('./project-files.js'):ProjectFiles;
     lines.push(...project.notes(details.project).map(esc),'');
     if(details.revision?.project)lines.push(...project.notes(details.revision.project).map(t=>'新版 B · '+esc(t)),'');
   }
   if(details.drc)lines.push('原生原理图检查共 '+details.drc.issues.length+' 条，结论为'+(details.drc.passed?'通过':'待核实')+'。','');
   const pf=r.preflight;
   if(pf?.lossFloor){
    const f=node?require('./loss-floor.js'):LossFloor;
    lines.push('## 电阻损耗下限','',...f.lines(pf.lossFloor,plan.lossCheck).map(s=>'- '+esc(s)),'');
    if(pf.resistorTrial&&!plan.restricted&&plan.lossCheck?.state!=='conflict'){
     const trial=node?require('./resistor-trial.js'):ResistorTrial;
     lines.push('### 阻值对照试算','',...trial.lines(pf.resistorTrial).map(s=>'- '+esc(s)),'');
    }
   }
   if(pf?.isolation){
    const iso=node?require('./isolation.js'):Isolation,t=pf.isolation,p=t.choice.next,m=t.limits;
    lines.push('## 下一处测哪里','',esc(iso.describe(t)),'',
     '- 工况　'+m.sourceV+' V ±'+m.sourceErrorMV+' mV，电阻公差至少 ±'+m.resTolerancePct+'%，电压表 '+m.meterMOhm+' MΩ ±'+m.meterTolerancePct+'%，总误差 ±'+m.meterErrorMV+' mV。',
     '- 待查端　'+t.sites.map(s=>esc(s.net+(s.loads?'（高阻 / '+s.loads.map(x=>iso.loadName(x)+(x.ohm?' ±'+x.tol+'%':'')).join(' / ')+'）':'（未知阻值）'))).join('、'),
     '- 工况编号　'+t.binding+'。无源网络求解 '+t.solves+' 次。');
    const cfg=env.isolation;
    if(cfg?.totalUA!=null)lines.push('- 端口总电流　'+cfg.totalUA+' ±'+cfg.currentErrorUA+' µA，其余电流 '+esc(iso.interval(cfg.otherUA,'µA')));
    for(const q of t.history)lines.push('- '+esc(q.caption)+'　'+q.value+(q.key==='total'?' µA':' mV')+'，组合数 '+q.before+' → '+q.after);
    if(t.skip.length)lines.push('- 已跳过　'+esc(t.skip.join('、')));
    if(t.conflict.length)lines.push('- 互相矛盾的一组条件　'+esc(t.conflict.map(q=>q.caption).join('、'))+'，先检查测量边界、参考端、量程和遗漏的负载。');
    if(p){
      lines.push('','| 组合 | 符合的假设 | 电阻网络输入电流（移开电压表） | 表显范围（含误差） |','|---|---|---:|---:|');
      for(const q of [...t.remaining].sort((a,b)=>a.display[p.index].lo-b.display[p.index].lo))
       lines.push('| '+q.id+' | '+esc(q.label)+' | '+iso.interval(q.load,'µA')+' | '+iso.interval(q.display[p.index])+' |');
    }
    if(t.model==='single'){
     lines.push('','### 单一额外负载的反推','','无额外负载的电阻网络输入电流为 '+iso.interval(t.baseline.load,'µA')+'。供电增量与局部负载电流分开计算。');
     for(const s of t.remaining)if(s.site)lines.push('- '+esc(s.label)+'。负载支路 '+iso.interval(s.tapUA,'µA')+'，供电端增加 '+iso.interval(s.sourceExtraUA,'µA')+'。');
     if(t.calibrated){
      const pair=node?require('./isolation-pair.js'):IsolationPair;
      lines.push('','### 同板高阻对照','','只用待查值时相容 '+t.calibrated.without+' 种，加入高阻基准后余 '+t.calibrated.with+' 种。');
      for(const r of t.calibrated.points)lines.push('- '+esc(pair.describe(r,iso.interval)));
     }
     if(t.verify)lines.push('',esc(iso.verify(t.verify)));
     const optional=t.choice.optional||t.split?.choice?.optional;
     if(optional)lines.push('',esc(iso.optional(optional)));
     if(t.split){
      const z=t.split,engine=node?require('./isolation-split.js'):IsolationSplit,p=z.choice?.next;
      lines.push('','### 独立支路分别复核','',esc(engine.describe(z)),'',esc(z.note),'');
      for(const [i,g] of z.groups.entries())lines.push('- 支路 '+(i+1)+'　'+esc(g.points.join('、'))+'，局部相容 '+g.fits+' 种。');
      for(const s of z.remaining)lines.push('- '+esc(s.id+'　'+s.label)+'。输入 '+iso.interval(s.load,'µA')+(p?'，下一点表显 '+iso.interval(s.display[p.index]):''));
     }
     lines.push('','以下按初始工况与无额外负载对照，仅表示可检出该变化。');
     for(const q of t.detection)lines.push('- '+esc(iso.detection(q)));
     const useful=t.pairPlan.filter(q=>q.below>q.unpaired);
     if(useful.length){
      lines.push('',esc((node?require('./isolation-pair.js'):IsolationPair).guidance()));
      for(const q of useful)lines.push('- '+esc(iso.comparison(q)));
     }
    }else if(t.choice.blockedPairs)lines.push('',esc(iso.precision(t)));
    lines.push('',...t.notes.map(s=>'- '+esc(s)),'');
   }
   const goal=plan.budget==null&&pf?.lossFloor?.targetUA!=null?val(pf.lossFloor.targetUA)+'（'+esc(pf.lossFloor.targetFrom)+'）':val(plan.budget);
   lines.push(pf?.isolation?'## 独立的整板工况':'## 当前工况','','| 测量电源 | 设计目标 | 记录均值 | 超出目标 | 单次电流误差 |','|---|---:|---:|---:|---:|',
     '| '+esc(plan.lossCheck&&plan.lossCheck.state!=='unbound'?plan.meter:env.meterNet||'待确认')+' | '+goal+' | '+val(plan.measured)+' | '+val(plan.gap)+' | '+(designOnly&&env.errorUA==null?'未填写':'±'+val(plan.errorUA))+' |','');
   if(Object.keys(env.sleep||{}).length)lines.push('休眠电位　'+Object.entries(env.sleep).map(([n,x])=>esc(n)+' '+(x==null?'高阻或未知':val(x,'V'))).join('，'),'');
   const compareTarget=q=>q.budgetState==='within'?'计入误差后仍在目标内':q.budgetState==='boundary'?'误差范围覆盖目标，需复测':finite(q.residual)?'仍超目标 '+val(q.residual):'目标未填写';
   if(plan.latest)lines.push('最近可比试验　'+esc(plan.latest.label)+'，'+val(plan.latest.before)+' → '+val(plan.latest.after)+'，本次操作后'+compareTarget(plan.latest)+'。','');
   const log=details.log;
   if(log){
     const w=log.report;
     if(log.info?.assumption)lines.push('单位说明　'+esc(log.info.assumption)+'。','');
     lines.push('## 波形复核','',(log.synthetic?'合成演练　':'本地记录　')+esc(log.title)+'，窗口 '+val(w.duration,'s')+'，均值 '+val(w.mean)+'，低电流段 '+val(w.base)+'，活动额外贡献 '+val(w.excess)+'。','');
     const g=w.bursts;
     if(g?.state==='dense')lines.push('越阈片段超过 '+g.limit+'，仅保留全段积分与原始统计，请缩短窗口。','');
     if(g?.state==='ok'){
       lines.push('### 哪些活动占了电量','',w.count+' 个越阈片段，按不超过 '+val(g.joinMS,'ms')+' 的间隔合为 '+g.count+' 组。每组平均额外电量 '+val(g.per,'µC')+'，合计 '+val(g.q,'µC')+'。仅计算越阈期间相对低电流段均值的增量，组数不能直接当作唤醒次数。','');
       lines.push('改变合并间隔　'+g.variations.map(v=>val(v.ms,'ms')+' 有 '+v.count+' 组').join('，')+'。'+(g.stable===false?'分组对间隔敏感，请对照同步信号。':''),'');
       if(g.trend)lines.push('组间隔逐渐'+(g.trend.delta>0?'增加':'缩短')+'，拟合首尾相差 '+val(Math.abs(g.trend.delta)*1000,'ms')+'。分阶段查看，不推荐固定间隔。','');
       for(const t of g.periods)lines.push('- 连续组间隔约 '+val(t.period*1000,'ms')+'，'+t.runs+' 串共 '+t.count+' 组。折合 '+val(t.ua)+'。回看原始记录 '+val((log.window?.from||0)+t.example.from,'s')+' 至 '+val((log.window?.from||0)+t.example.to,'s')+'。');
       lines.push('- 其余 '+g.rest.count+' 组折合 '+val(g.rest.q/w.duration)+'。分组不改变采样质量判断。','');
     }
     if(w.period)lines.push('平均间隔 '+val(w.period,'s')+'。','');
     if(w.windows?.top?.length){
       const x=w.windows.top[0],offset=log.window?.from??0;
       lines.push('等长完整时窗中，电量最多的一段在原记录起点后 '+val(offset+x.from,'s')+' 至 '+val(offset+x.to,'s')+'，段内均值 '+val(x.mean)+'，电量 '+val(x.chargeUAh,'µAh')+'。末尾不足一窗的部分只参与总积分。','');
     }
     if(log.sync){
       const logic=node?require('./logic.js'):SyncTrace;
       logic.check(log,r.analysis.circuit);
       lines.push('### 同步引脚与电量','',...logic.lines(log).map(t=>'- '+esc(t)),'');
     }
     if(w.warnings.length)lines.push(...w.warnings.map(t=>'- '+esc(t)),'');
     if(plan.comparison){
       const a=plan.comparison;
       lines.push((a.synthetic?'演练对照　':'采样对照　')+val(a.before)+' → '+val(a.after)+'，前减后为 '+val(a.delta)+'，两次误差之和 '+val(a.bound)+'。',a.split?'低电流段贡献变化 '+val(a.baseline)+'，高电流段贡献变化 '+val(a.activity)+'。':'未拆分贡献。',esc(a.note),'');
       if(a.bursts){
         const g=a.bursts;
         lines.push('按相同阈值作算术分解，正值表示减少。低段均值变化 '+val(g.baseline)+'，组频率变化 '+val(g.frequency)+'，单组电量变化 '+val(g.charge)+'，合计 '+val(g.net)+'。不能据此单独确认因果。'+(g.sensitive?'分组间隔需要复核。':''),'');
       }
       if(a.problems.length)lines.push(...a.problems.map(t=>'- '+esc(t)),'');
       if(a.used)lines.push('对照后'+compareTarget(a)+'。','');
     }
   }
   if(plan.station?.links.length||plan.items.some(t=>t.kind==='path')){
     lines.push('## 测量位置与仪器','',esc(plan.station.label)+'　·　'+esc(plan.station.pending?'待确认测流端':env.meterNet||'电源待核对'),'');
     for(const q of plan.station.links)lines.push('- '+esc(q.input+' '+q.from+' → '+q.output+' '+q.to+'，电压核对点 '+q.point+' 对 '+q.ref+(q.upstream.length?'，上游供电脚 '+q.upstream.join('、'):'')+(q.parallel.length?'，另有跨接 '+q.parallel.join('、'):'')));
     lines.push('','换线前先断电。先确认测量参考地和仪表输入范围。电流档不可并在电源两端。','');
   }
   lines.push('## 优先排查','');
   if(!plan.queue.length)lines.push('本轮已处理所列候选，仍需验证功能、重复性及未覆盖项。','');
   for(const [i,t] of plan.queue.entries()){
    lines.push('### '+(i+1)+'. '+esc(t.title),'',esc(t.why),'');
    if(t.points.length)lines.push('- 位置　'+esc(t.points.join(' · ')));
    if(t.kind==='floor')lines.push('- 正端与参考端　'+esc(t.path.join(' 对 ')));
    else if(t.path.length)lines.push('- 线索　'+esc(t.path.join(' → ')));
    lines.push('- 操作　'+esc(t.test),'- 判断　'+esc(t.expected));
    if(t.probe?.model)lines.push('- 条件　'+esc(t.probe.model.assumptions.join('。')));
    if(t.qualified&&finite(t.explainableUA))lines.push('- 估算最多覆盖 '+val(t.explainableUA)+'，未从整板读数扣除');
    if(t.assessment)lines.push('- 最新结论　'+esc(t.assessment.message));
    lines.push('');
   }
   if(plan.history.length)lines.push('## 复测记录','');
   for(const t of plan.history){
    const v=t.record;
    const path=plan.items.find(u=>u.key===v.key);
    const source=[v.origin==='simulation'?'演练':'录入',!t.current?'工况不同':t.active?'本轮有效':'仅存档',t.assessment?.label].filter(Boolean).join(' · ');
    lines.push('### '+(t.i+1)+'. '+esc(t.title),'',source+'　'+esc(v.at),'');
    if(v.pathSample){
      const a=v.pathSample.capture,m=path?.model;
      lines.push('- '+(a?'示波器双通道':'万用表电压档')+'　'+(m?esc(m.red+' 对 '+m.black):'原工况')+'，'+(v.pathSample.representative?'已声明稳态或整周期':'未确认稳态或整周期'));
      if(a)lines.push('- '+esc(a.gate+' 控制端 '+(v.pathSample.gatePoint||m?.gate||'待核对')+'，'+(a.gate==='CH1'?'CH2':'CH1')+' 负载端 '+(m?.red||'待核对'))+'。仅保存摘要，复算请保留 CSV。');
    }
    if(finite(v.u0)||finite(v.u1))lines.push('- 电压读数　'+val(v.u0,'V')+(finite(v.u1)?' → '+val(v.u1,'V'):'')+'，单次误差 ±'+val(v.dv,'V'));
    if(v.pathSample&&finite(v.i0))lines.push('- 端口基准　'+val(v.i0)+'，单次误差 ±'+val(v.di));
    else if(finite(v.i0)||finite(v.i1))lines.push('- 全板电流　'+val(v.i0)+' → '+val(v.i1)+'，单次误差 ±'+val(v.di));
    for(const [k,x] of Object.entries(v.readings))lines.push('- '+esc(k)+'　'+val(x,'V'));
    if(path&&v.meterMOhm)lines.push('- 表计输入　'+val(v.meterMOhm,'MΩ'));
    if(t.assessment)lines.push('- 结果　'+esc(t.assessment.message));
    if(v.note)lines.push('- 备注　'+esc(v.note));
    lines.push('');
   }
   if(pf&&(pf.batteries.length||pf.checks.length||pf.notes.length||pf.supplyPaths?.length||pf.indicators?.seen||pf.railNames?.length)){
    const pre=node?require('./preflight.js'):Preflight;
    const supply=node?require('./supply.js'):Supply;
    lines.push('## 投板前复核','','以下为设计推算与核对提示。端间试算中，非电阻负载视作高阻，不计入整机实测。','');
    for(const b of pf.batteries){
     lines.push('- '+esc(pre.describe(b)),'  - '+esc(b.path.join(' → ')));
     const voltage=Object.hasOwn(env.sleep||{},b.a)?env.sleep[b.a]:env.rails?.[b.a];
     if(r.analysis.circuit.ground===b.b&&finite(voltage)&&voltage>0&&voltage<=100&&b.uaPerV>0){
      const q=pre.atVoltage(b,voltage);
      lines.push('  - '+val(voltage,'V')+' 下为 '+val(q.ua)+'，按恒压 30 天折合 '+val(q.mah,'mAh')+'。');
      for(const t of q.taps)lines.push('  - '+esc(t.net+'（'+t.pins.join('、')+'）相对 '+b.b)+' 为 '+val(t.volts,'V')+'。');
     }
    }
    const divider=node?require('./divider.js'):Divider;
    for(const q of pf.dividers||[]){
     lines.push('- 分压节点　'+esc(divider.describe(q)),'  - 同网　'+esc(q.pins.map(p=>p.pin+' '+p.name).join('、')));
     const t=pf.dividerTrials[q.index];if(!t)continue;
     lines.push('  - '+esc(divider.constraints(t)),'  - '+esc(divider.summary(t)),...t.caution.map(v=>'  - '+esc(v)));
     if(t.sampling){
      lines.push('  - ['+esc(divider.ref.label)+']('+divider.ref.url+')，下列档位只用于 14 MHz。');
      for(const a of t.sampling)lines.push('  - '+a.cycles+' 周期，源阻抗上限 '+a.limit+' Ω，'+
       (a.values?'候选 '+a.values.join(' / ')+' Ω，约 '+val(a.current)+(a.errorMV==null?'':'，分压误差上界 '+val(a.errorMV,'mV')):a.eligible?'无满足项':'需补条件')+'。');
     }
    }
    if(pf.dividers?.length)lines.push('  - 仅考虑电阻及所填静态漏电误差。采样配置、实际参考地、器件输入限制和动态影响需另行核对。');
    if(pf.railNames?.length){
     const labels=node?require('./rail-names.js'):RailNames;
     for(const g of pf.railNames){
      lines.push('- 同电压标注　'+esc(labels.title(g)),...labels.describe(g).slice(1).map(v=>'  - '+esc(v)));
      for(const m of g.members)for(const t of m.hints)lines.push('  - ['+esc(t.label)+']('+t.url+')');
     }
    }
    if(pf.indicators?.seen){
     const led=node?require('./indicators.js'):Indicators;
     lines.push('- 指示灯分组　仅列正向起止网络。同组按共同导通状态计算，未合入电池端或整板电流。');
     for(const g of pf.indicators.groups){
      lines.push('  - '+esc(led.describe(g)));
      for(const [i,e] of g.branches.entries()){
       const x=g.result?.branches[i];
       lines.push('    - '+esc(led.path(e)+'，'+e.ohm+' Ω，电阻测点 '+e.plus+' − '+e.minus+
         (x?.dropMV!=null?' 填入 '+x.dropMV+' mV':'')+(x?'，导通 '+led.range(x.on)+'，折算平均 '+led.range(x.average):'')));
      }
     }
     for(const q of pf.indicators.rejected)lines.push('  - 未计入　'+esc(q.id+' · '+q.reason));
     if(pf.indicators.omitted)lines.push('  - 另有 '+pf.indicators.omitted+' 只未列出。');
     lines.push('  - 仅指限流电阻电流，关断电流假定为零。表内阻会分流。实际驱动能力、温度、漏电和转换损耗需核实。');
    }
    const planBattery=node?require('./standby.js'):Standby;
    for(const t of pf.standbyPlans||[]){
     lines.push('- 待机预算　'+esc(planBattery.summary(t)),
      '  - 标称 '+val(t.capacityMAh,'mAh')+' × '+val(t.usablePct,'%')+'，截至目标日，参考电压下电阻消耗 '+val(t.branchMAh,'mAh')+'。其余常态电流 '+val(t.otherUA)+'。',
      '  - 周期活动按各自最大电量合计 '+val(t.activityUA)+'，其余已列负载扣除后可分给电阻 '+val(t.roomUA)+'。'+(t.minOhm==null?'只改电阻无法达标。':'高压工况所需电池端等效标称电阻至少 '+val(t.minOhm,'Ω')+'。'),
      '  - 仅已列负载在参考和高压工况可覆盖的完整天数分别为 '+planBattery.daysLabel(t.daysCovered)+' 和 '+planBattery.daysLabel(t.stressDaysCovered)+'。');
     for(const e of t.events)lines.push('  - '+esc(e.name)+'　增量 '+val(e.deltaMA,'mA')+' × '+val(e.durationMS,'ms')+'，每 '+val(e.periodS,'s')+' 一次。目标期最大 '+val(e.maxMAh,'mAh')+'。'+
      (e.minPeriodS==null?'在高压工况下单独延长该周期无法达标。':'在高压工况下仅调此项所需周期至少 '+e.minPeriodS+' s。'));
     if(t.joint.pin){
      const j=t.joint;
      if(j.sampling?.length)lines.push('  - 14 MHz 下的周期假设与满足限制的组数　'+j.sampling.map(x=>x.cycles+' 周期 '+x.count+' 组').join('，')+'。当前取 '+j.cycles+' 周期。');
      if(j.choices?.length)lines.push(...j.choices.map((choice,i)=>'  - 纯电阻预算联合筛选第 '+(i+1)+' 组　'+esc(planBattery.proposal(choice))));
      else lines.push('  - 联合筛选　'+esc(planBattery.proposal(j)));
      if(j.reserve)lines.push('  - '+esc(planBattery.reserveText(j.reserve)));
     }
     lines.push(...t.notes.map(n=>'  - '+esc(n)));
    }
    const off=node?require('./power-off.js'):PowerOff;
    for(const q of pf.powerOffPaths||[]){
     lines.push('- 关机复核　'+esc(off.describe(q)));
     const t=pf.powerOffChecks[q.index];
     if(!t){
      lines.push('  - 接收端电源候选　'+esc(q.rails.map(n=>n.pin+' '+n.name).join('、'))+'。本地参考候选　'+esc(q.grounds.map(n=>n.pin+' '+n.name).join('、'))+'。');
      continue;
     }
     const unit=(v,u)=>finite(v)?v+' '+u:'未填';
     lines.push('  - '+esc(off.summary(t)),'  - '+esc(off.next(q,t)));
     const phases=[t.first,...(t.after?[t.after]:[])];
     for(const a of t.points)lines.push('  - '+esc(a.label+'（'+a.red+' − '+a.black+'）　'+phases.map(z=>unit(z[a.key],'V')).join(' → ')));
     lines.push('  - '+esc('电阻公差 '+unit(t.tolerancePct,'%')+'，电压误差 '+unit(t.errorMV,'mV')+'，表输入 '+unit(t.meterMOhm,'MΩ')+
      '，表内阻公差 '+unit(t.meterTolerancePct,'%')+'，外部净电流限额 '+unit(t.limitUA,'µA')+'。'));
     if(t.after)lines.push('  - 同一设置下的单项变化　'+esc(t.change));
     const verdict={over:'超出所填限额',within:'在所填限额内',boundary:'跨过限额',missing:'未判断'};
     for(const [i,z] of phases.entries())if(z.external){
      const v=x=>off.range(x,'µA',3);
      lines.push('  - 第 '+(i+1)+' 组　上臂流入 '+v(z.feed)+'，下臂流出 '+v(z.back)+'，表负载 '+v(z.burden)+'，外部净电流 '+v(z.external)+'。'+verdict[z.limit]+'。');
     }
     lines.push(...t.notes.map(n=>'  - '+esc(n)),'  - 以上表示电位差，请勿通过仪器短接不同参考地。外部净电流仅代表节点合计。');
     if(q.stm)lines.push('  - ['+esc(off.ref.label)+']('+off.ref.url+')');
    }
    for(const t of pf.supplyPaths||[])if(t.index==null){
     lines.push('- 供电候选（未代入条件）　'+esc(supply.describe(t)),'  - 端点　'+esc(t.points.join(' · ')));
    }
    for(const t of pf.checks){
     lines.push('- '+esc(t.text));
     if(t.source)lines.push('  - 条件依据　'+esc(t.source));
     if(t.points)lines.push('  - 端点　'+esc(t.points.join(' · ')));
     if(t.kind==='supply'&&t.status!=='unknown'){
      lines.push('  - 条件通路　'+esc(supply.path(t)),'  - 仅按触点额定值推算，恒压无损时输出最多 '+val(t.availableMA,'mA')+'。');
      if(t.batteryTrial)lines.push('  - '+esc(supply.resistorText(t)));
     }
    }
    lines.push(...pf.notes.map(t=>'- '+esc(t)),'');
   }
   lines.push('## 适用范围','',...plan.notes.map(t=>'- '+esc(t)),'- '+r.analysis.circuit.unknown.length+' 个器件缺少工作点模型。未命中不能证明整板合格。','');
   return lines.join('\n');
 }
 return {read,log,firmware,checklist};
})();
if(typeof module!=='undefined'&&module.exports)module.exports=Labbook;
