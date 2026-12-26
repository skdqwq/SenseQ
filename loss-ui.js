'use strict';
function LossUI(api){
 const {$,h,cl,btn,field,fields,more,rows,actions,number,read,change,redirect,showDialog}=api,F=LossFloor,quick=QuickUI(api),trial=ResistorUI(api);
 const ua=x=>Number.isFinite(x)?F.down(x,4)+' µA':'—';
 const mv=x=>F.fmt(x,6)+' V';
 const partText=z=>(z.proof||z.unitProof).map(t=>t.id).sort((a,b)=>a.localeCompare(b,'en',{numeric:true})).join('、');
 function rail(z){
  const b=z.port;
  return h(b.pa+' '+b.a)+' <span>对</span> '+h(b.pb+' '+b.b);
 }
 function chart(z){
  const {baseUA:base,floorUA:floor,targetUA:goal}=z;
  if(floor==null)return '';
  const full=Math.max(floor,goal||0,0.0001)*1.12,p=x=>(x*100/full).toFixed(4)+'%';
  const over=z.state==='over';
  const tip=goal==null?'未设目标':over?'超出至少 '+ua(floor-goal):'尚不能判断整机达标';
  return '<div class="lf-chart" role="group" aria-label="电阻损耗所需的最低输入电流">'+
    '<div class="lf-line"><div><small>输入电流至少</small><strong>'+ua(floor)+'</strong></div>'+
     '<div><small>'+h(z.targetFrom||'整板目标')+'</small><strong>'+(goal!=null?F.fmt(goal,4)+' µA':'待填写')+'</strong></div></div>'+
     '<div class="lf-track" aria-hidden="true"><b style="width:'+p(base)+'"></b><i style="width:'+p(Math.max(0,floor-base))+'"></i>'+
     (goal==null?'':'<em style="left:'+p(goal)+'"></em>')+'</div>'+
     '<div class="lf-line lf-caption"><span>仅接线 '+ua(base)+(z.pins.length?'　加上电位约束 '+ua(floor):'')+'</span><b>'+tip+'</b></div></div>';
 }
 function evidence(z){
  const r=z.proof||z.unitProof;
  const other=z.probes?.length?'<p><b>备选测点</b>　各点相对 '+h(z.port.pb)+'。同网可换脚，不必重复量。仅列功耗必要条件，不能代替元器件电压限制。</p>'+
   rows(['网络与测点','同网备选脚','电位必要条件'],z.probes.slice(0,8).map(p=>[h(p.net)+' · '+h(p.pin),h(p.peers.join('、')||'—'),h(F.restriction(z,p))])):'';
  const excluded=z.edits?.excluded||[];
  const skipped=excluded.length?'<p><b>哪些单独调整无法达标</b>　依次不计一只电阻的发热，重新求解剩余网络。假设供电、所填电位和其他器件保持原条件。表外的改动仍需验证。</p>'+
   rows(['暂不计损耗','剩余输入下限','仍需核对'],excluded.map(e=>[h(e.id),ua(e.ua),h(e.remaining.join('、'))])):'';
  const ps=z.pins.length?'<p><b>同一稳态下的电位条件</b>　相对 '+h(z.port.pb)+'</p>'+
   rows(['引脚','网络','电位','误差'],z.pins.map(p=>[h(p.pin),h(p.net),mv(p.v),'±'+h(p.errorMV)+' mV'])):'';
  const review=r.length?rows(['位号','端点','标称值','器件公差','核算上限'],r.slice(0,60).map(t=>[h(t.id),h(t.from)+' / '+h(t.to),h(t.ohms)+' Ω',t.bomPct==null?'未识别':'±'+h(t.bomPct)+'%',h(t.maxOhms)+' Ω'])):'<p>尚无强制产生压降的电阻路径。可补充与本次工况对应的引脚电位。</p>';
  return more(z.probes?.length?'备选测点、电阻和假设':'核对电阻、误差与适用条件',other+ps+skipped+review+
   '<p>'+h(z.port.basis)+'。'+(r.length>60?'仅列前 60 只。':'')+'每只电阻只计一次。电阻公差至少按 ±'+h(z.tolerancePct)+'%，较大的已知公差优先。'+
   (z.links?'另有 '+z.links+' 只零欧器件，未当作理想导线。':'')+(z.omitted?'另有 '+z.omitted+' 只电阻未参与。':'')+'</p>'+
   '<p>'+h(F.note)+' 先用各只电阻允许的最大阻值，求满足所填电位条件时整组电阻发热的下限。电池还可能供应芯片及其他负载。</p>'+
   (z.loose?'<p>此网络只得到较松的下限。不能把下限当作可达到的值。</p>':'')+
   (z.sourceV!=null&&z.limitV!=null?'<p>只看固定电阻接线，端间电压超过 '+F.up(z.limitV,6)+' V 就与目标矛盾。这个数值用于核对设计条件，不能作为调整电源的建议。</p>':''));
 }
 function partsWithLinks(z,parts){
  const all=z.proof||z.unitProof;
  if(!all.length||all.length>8||parts.length>90)return h(parts.length>95?parts.slice(0,92)+'…':parts);
  const ids=new Set(all.map(t=>t.id)),found=new Map();
  for(const u of read().result.analysis.circuit.parts)if(ids.has(u.id)&&u.pins?.[0]?.no)found.set(u.id,u.id+'.'+u.pins[0].no);
  return [...ids].sort((a,b)=>a.localeCompare(b,'en',{numeric:true})).map(t=>found.has(t)?btn('pfLocate',t,'q-link',found.get(t)):h(t)).join('、');
 }
 function result(z,check,dialog=false){
  const warning=check?.state==='conflict',over=z.state==='over';
  const name=warning?'先核对电流表有没有覆盖整个输入':F.headline(z);
  const source=z.sourceV==null?'未填电压':(z.voltageFrom==='待机试算'?'待机试算　':'')+mv(z.sourceV)+' ±'+z.sourceErrorMV+' mV';
  const parts=partText(z);
  const ps=z.pins.slice(0,3).map(t=>t.pin+' '+mv(t.v)+' ±'+t.errorMV+' mV').join('、')+(z.pins.length>3?' 等 '+z.pins.length+' 处':'');
  const explain=z.floorUA==null?'每伏至少需要 '+ua(z.perV)+'。'+(z.targetUA!=null?'核对实际电压即可，无需先填芯片状态。':'填写待机目标，可以反推端间电压限制。'):
   warning?check.detail:over&&z.toleranceReview?.over===false?'放宽未知电阻的公差后，无法再仅凭下限排除目标。请核对装配清单和实际阻值。':
   over&&z.bareBlocked?'就算所有未知引脚都处在使电阻发热最少的电位，仍会超出预算。先核对这些电阻是否始终接在输入两端。':
   over?'单看接线时还不能否定目标。加入 '+h(z.activeNets.join('、'))+' 的电位条件后，所需输入已超过目标。':
   z.floorUA===0?'只看这些连接还无法给出非零下限。可加入同一稳态下的电位。':'下限以外还要留出芯片工作、唤醒和转换损耗。';
  const c=z.probes[0],next=c&&!warning&&!dialog?quick.next():c&&dialog&&!warning?'<div class="lf-next"><div><b>优先核对 '+h(c.pin)+' · '+h(c.net)+'</b><p>若要达到目标，按主结果公差，相对 '+h(z.port.pb)+' 的实际电位须<strong>'+F.restriction(z,c)+'</strong>。'+h(F.probeTolerance(z))+'计入误差后若不相容，即可排除。功耗条件不能代替引脚额定值。</p></div>'+
   btn(dialog?'plLossAdd':'plLossNext','补充电位','',c.pin)+'</div>':'';
  return '<div class="lf-result'+(warning||over?' lf-over':'')+'"><div class="lf-main"><div>'+
   '<div class="lf-eyeline">'+rail(z)+'　·　'+h(source)+'</div><h3>'+h(name)+'</h3><p>'+explain+'</p>'+
   (ps?'<p class="lf-parts"><b>相对 '+h(z.port.pb)+'</b>　'+h(ps)+'</p>':'')+
   (parts?'<p class="lf-parts">涉及 '+(dialog?h(parts.length>95?parts.slice(0,92)+'…':parts):partsWithLinks(z,parts))+'</p>':'')+'</div>'+chart(z)+'</div>'+
   (!dialog&&!warning?quick.horizon(z):'')+
   (F.groups(z)||F.need(z)?'<p class="lf-check">'+h([F.need(z),F.groups(z)].filter(Boolean).join(' '))+'</p>':'')+
   (!warning&&F.editAdvice(z)?'<p class="lf-check"><b>改值前先核对</b>　'+h(F.editAdvice(z))+'</p>':'')+
   (z.toleranceReview?'<p class="lf-check lf-tol"><b>公差依据</b>　'+h(F.toleranceText(z))+'</p>':'')+
   (!warning&&check?'<p class="lf-check">'+h(check.detail)+'</p>':'')+(dialog?next:'')+'</div>'+(dialog?'':next);
 }
 function supported(){
  const {result:r}=read();return !r.mux&&r.analysis.circuit.format==='JLCEDA'&&r.analysis.circuit.elements.some(t=>t.type==='R'&&t.value>0&&!t.externalLoad);
 }
 function panel(plan){
  if(!supported())return '';
  const {item,env,result:r}=read(),z=quick.begin(plan);
  if(!z||!z.explicit&&z.state==='missing'&&z.targetUA==null&&item.id!=='input'){
   if(item.id==='twin')return '<section class="lf-invite"><div><b>只知道电位，能排除待机目标吗？</b><small>用本板的上拉网络试算，无需先估计芯片静态电流。</small></div>'+btn('plLossDemo','试算 150 µA 目标')+'</section>';
   if(item.id==='input')return '<section class="lf-invite"><div><b>只计已装电阻，能达到待机目标吗？</b><small>选择输入端点，其他引脚可保持未知。</small></div>'+btn('plLossOpen','核对功耗下限')+'</section>';
   return '';
  }
  const first=plan.queue[0],start=z.state==='missing'&&!z.explicit&&z.targetUA==null;
  const trace=first?.kind==='floor'?btn('plPins','相关引脚','',first.key):'';
  const meter=item.id==='input'&&!read().log&&plan.measured==null&&!plan.lab&&!plan.latest&&!['pad','quality'].includes(first?.kind)?btn('plMeter','填写读数'):'';
  const follow=!start&&!z.wholeInput&&!z.pins.length&&(z.state==='missing'||z.targetUA==null)&&item.id==='input';
  const title=(first?.kind==='floor'?'第一步 · ':'')+'电阻损耗下限';
  return '<section id="lfReport" class="lf-card" tabindex="-1" aria-label="'+title+'"><header><b>'+title+'</b>'+
    actions(quick.reversible(),trace,meter,btn('plLossOpen',start?'端口与误差':'调整条件'))+'</header>'+
    (start?'':result(z,plan.lossCheck))+(start||follow?quick.setup():'')+trial.panel(z,plan.lossCheck)+
    '<p class="lf-note">'+h(F.premise)+'</p>'+evidence(z)+'</section>';
 }
 let ctx=null;
 function tableHTML(ps){
  return ps.map((t,i)=>'<div class="lf-pin" data-row="'+i+'"><label>位号.脚号<input id="lfPin'+i+'" list="lfPads" autocomplete="off" spellcheck="false" value="'+h(t.pin)+'" placeholder="例如 TP3.1"></label>'+
   field('lfValue'+i,'相对参考端 (V)',t.v,'填电位')+
   field('lfErr'+i,'误差 (±mV)',t.errorMV??'','随通用误差')+btn('plLossRemove','移除','',i)+'</div>').join('');
 }
 function currentPins(){
  return Array.from($('lfRows').children,(_,i)=>({pin:$('lfPin'+i).value.trim(),v:$('lfValue'+i).value,errorMV:$('lfErr'+i).value}));
 }
 function editRows(ps){
  if(ps.length>12)throw Error('最多输入 12 个引脚。');
  $('lfRows').innerHTML=tableHTML(ps);
  $('lfFrom').readOnly=$('lfRef').readOnly=!!ps.length;
  $('lfLocked').hidden=!ps.length;
 }
 function pinOptions(){
  const {byNet}=ctx.ports;
  const from=$('lfFrom').value,ref=$('lfRef').value,available=[];
  for(const [n,pads] of byNet)if(ctx.at.has(n)&&n!==from&&n!==ref)for(const p of pads)available.push(p);
  available.sort((a,b)=>a.rank-b.rank||a.name.localeCompare(b.name,'en',{numeric:true}));
  $('lfPads').innerHTML=available.slice(0,3000).map(t=>'<option value="'+h(t.name)+'">'+h(t.net)+'</option>').join('');
 }
 function open(plan,mode='',initial=''){
  const state=read(),{result:r,env}=state,c=r.analysis.circuit,z=r.preflight.lossFloor;
  const ports=F.contacts(c),conf=env.lossFloor||{},ps=cl(conf.pins||[]),demo=mode==='demo';
  const nets=[...ports.byNet.keys()].sort((a,b)=>a.localeCompare(b,'en',{numeric:true}));
  const known=z?.port||F.choose(c,{},ports,r.preflight);
  const from=demo?env.isolation?.from:known?.a??'',ref=demo?env.isolation?.ref:known?.b??'';
  const locked=!!(state.sim||plan.lab||env.intakePractice||state.log&&plan.source==='wave');
  const at=new Set(c.elements.filter(e=>e.type==='R'&&e.value>0&&!e.externalLoad).flatMap(e=>[e.a,e.b]));
  ctx={ports,at,c,r,plan,locked};
  const pending=(id,old)=>$(id)?.value.trim()||old;
  const v=demo?env.isolation?.sourceV:pending('lfFastV',conf.sourceV??z?.sourceV);
  const goal=demo?150:pending('lfFastGoal',env.budgetUA);
  const named=(key,title,value)=>'<label>'+title+'<input id="'+key+'" list="lfNets" value="'+h(value)+'" autocomplete="off" spellcheck="false" placeholder="输入或选网名"></label>';
  const list='<datalist id="lfNets">'+nets.slice(0,5000).map(n=>'<option value="'+h(n)+'"></option>').join('')+'</datalist><datalist id="lfPads"></datalist>';
  const choices=ports.batteries.filter(t=>t.inferred&&t.a!==t.b);
  const choose=choices.length>1||!known&&choices.length?actions(...choices.slice(0,24).map(b=>btn('plLossPort',b.id+' · '+b.a+' / '+b.b,'',b.id))):'';
  const outline=demo?'<p class="lf-demo">SQ02 演练 · 150 µA 是假设目标。先看 TP3.1，再输入 0.642 V，观察电阻损耗的变化。此处不使用测点筛选里的模拟整板读数。</p>':'';
  const whole=locked?'<p>当前为演练或使用波形均值，此处只作设计试算。整板记录保持原样。</p>':
   '<label class="tick"><input id="lfWhole" type="checkbox" '+(conf.wholeInput?'checked':'')+'>把整板读数与下限对照。我已核实该端为唯一恒压输入、没有储能净释放，全部电位和整板读数同一稳态，电流表覆盖全部负载。</label>';
  const heading=fields(field('lfGoal','整板目标 (µA)',goal,env.budgetUA==null&&z?.targetFrom?.includes('天')?'沿用待机预算':'留空只算损耗'),
   field('lfV','端间电压 (V)',v,'可先留空'),field('lfI','整板基准 (µA)',locked?'':pending('lfFastI',env.measuredUA),'未测可留空'));
  const ends='<div class="lf-ends">'+named('lfFrom','输入正端',from)+named('lfRef','参考端',ref)+'</div>';
  const params=more('调整误差与电阻公差',fields(field('lfVE','端间电压 (±mV)',conf.sourceErrorMV??5),field('lfPE','引脚电位 (±mV)',conf.pinErrorMV??2),
   field('lfTol','电阻公差下限 (%)',conf.tolerancePct??z?.tolerancePct??1),field('lfIE','单次电流 (±µA)',env.errorUA??2))+'<p>默认 ±5 mV、±2 mV、1% 和 ±2 µA 是试算值。误差需覆盖仪表分辨率及工况波动。阻值取通用、待机预算和已识别器件公差中的较大值。</p>');
  showDialog('电阻损耗下限','<div id="lfEditor">'+list+outline+heading+ends+choose+
   '<p id="lfLocked" hidden>电位共用同一参考端。清除电位后可更换端口。</p>'+params+
   '<div id="lfRows"></div><div class="lf-tools">'+btn('plLossAdd','＋ 添加同工况电位')+'<small>请填写同一稳态下相对参考端的电位，其他脚可保持未知。</small></div>'+
   '<label id="lfRecheck" class="tick" hidden><input type="checkbox" id="lfRetain">端间电压已更改。我已核实保留的电位仍符合这次供电与工况。</label>'+whole+'<div id="lfPreview" aria-live="polite"></div>'+
   '<p class="lf-note">'+h(F.premise)+' 不会写入 EDA 工程。</p>'+
   '<div class="lf-actions">'+btn('plLossSave','应用到排查清单','primary')+(env.lossFloor?btn('plLossClear','清除本项条件'):'')+'</div></div>');
  $('lfI').disabled=locked;$('lfIE').disabled=locked;
  if(initial)ps.push({pin:initial,v:pending('lfProbe','')});
  editRows(ps);pinOptions();preview();
  $('lfEditor').addEventListener('input',e=>{
   if(e.target.id!=='lfWhole'&&$('lfWhole'))$('lfWhole').checked=false;
   if(!['lfRetain','lfWhole'].includes(e.target.id))$('lfRetain').checked=false;
   if(['lfFrom','lfRef'].includes(e.target.id))pinOptions();
   preview();
  });
  if(initial)$('lfValue'+(ps.length-1)).focus();
 }
 function port(t,from,ref,ports){
  const candidates=ports.batteries.filter(b=>b.inferred&&b.a===from&&b.b===ref);
  if(candidates.length===1)t.source=candidates[0].id;
  else {t.from=from;t.ref=ref}
 }
 function optional(t,key,id){
  const value=number(id);
  if(value===null)delete t[key];else t[key]=value;
 }
 function input(){
  const next=cl(read().env),t=next.lossFloor={};
  const from=$('lfFrom').value.trim(),ref=$('lfRef').value.trim();
  if(!from||!ref)throw Error('请选择输入正端和参考端。');
  port(t,from,ref,ctx.ports);
  optional(next,'budgetUA','lfGoal');optional(t,'sourceV','lfV');
  for(const [key,id] of [['sourceErrorMV','lfVE'],['pinErrorMV','lfPE'],['tolerancePct','lfTol']]){
   const v=number(id);if(v===null)throw Error('请填完整的误差与电阻公差。');t[key]=v;
  }
  if(!ctx.locked){
   optional(next,'measuredUA','lfI');optional(next,'errorUA','lfIE');
   if(next.measuredUA<0||next.errorUA<0||next.errorUA==null)throw Error('请核对整板电流和绝对误差。');
   if($('lfWhole').checked){
    if(next.measuredUA==null)throw Error('请先填写整板基准电流。');
    t.wholeInput=true;
   }
   if(next.measuredUA!==read().env.measuredUA){delete next.repeatUA;delete next.branchTest}
  }
  const ps=currentPins().map((e,i)=>{
   const v=number('lfValue'+i);
   if(!e.pin||v===null)throw Error('请填入第 '+(i+1)+' 处的脚号和电位，或移除这一行。');
   const row={pin:e.pin,v};optional(row,'errorMV','lfErr'+i);return row;
  });
  if(ps.length)t.pins=ps;
  const old=read().env.lossFloor;
  const stale=old?.pins?.length&&old.sourceV!==t.sourceV&&ps.some(p=>old.pins.some(q=>p.pin===q.pin&&p.v===q.v));
  $('lfRecheck').hidden=!stale;
  if(stale&&!$('lfRetain').checked)throw Error('供电变了，请复核电位，确认同工况后勾选上方选项，或移除旧测点。');
  return next;
 }
 function preview(){
  const panel=$('lfPreview');
  try{
   const next=input(),z=F.inspect(ctx.c,next,ctx.r.preflight);
   if(!z)throw Error('本次输入无法检查，请核对端口。');
   const check=F.assess(z,next.measuredUA,next.errorUA??2,ctx.locked);
   panel.innerHTML=result(z,check,true)+evidence(z);
   panel.classList.remove('lf-invalid');$('lfEditor').querySelector('[data-act="plLossSave"]').disabled=false;
  }catch(e){
   panel.textContent=e.message;panel.classList.add('lf-invalid');$('lfEditor').querySelector('[data-act="plLossSave"]').disabled=true;
  }
 }
 function act(a,k,plan,book){
  if(a==='plLossOpen'||a==='plLossDemo'||a==='plLossNext'){
   const entered=$('lfProbe')?.value.trim()&&($('qPad')?.value||read().result.preflight.lossFloor?.probes[0]?.pin);
   return open(plan,a==='plLossDemo'?'demo':'',a==='plLossNext'?k:a==='plLossOpen'&&entered||'');
  }
  if(quick.act(a,k)||trial.act(a))return;
  if(a==='plLossClear'){
   const next=cl(read().env);delete next.lossFloor;
   change(next);return redirect('plan');
  }
  if(a==='plLossSave'){
   const next=input();
   if(!ctx.locked&&next.measuredUA!==read().env.measuredUA)book.waveBound=false;
   change(next);return redirect('plan');
  }
  if(a==='plLossAdd'||a==='plLossRemove'||a==='plLossPort'){
   const ps=currentPins();
   if(a==='plLossPort'){
    if(ps.length)throw Error('先清除本次电位后再改端口。');
    const b=ctx.ports.batteries.find(t=>t.id===k);
    $('lfFrom').value=b.a;$('lfRef').value=b.b;
    $('lfV').value='';pinOptions();
   }
   if(a==='plLossAdd')ps.push({pin:k||'',v:''});
   if(a==='plLossRemove')ps.splice(Number(k),1);
   if($('lfWhole'))$('lfWhole').checked=false;
   $('lfRetain').checked=false;
   $('derror').hidden=true;editRows(ps);preview();
   if(a==='plLossAdd')$((k?'lfValue':'lfPin')+(ps.length-1)).focus();
  }
 }
 function commit(){
  if(quick.pending()&&trial.pending())throw Error('电位和阻值均有未保存的条件。请先核对电位，再确认阻值。');
  return trial.pending()?trial.commit():quick.commit();
 }
 return {act,panel,supported,pending:()=>quick.pending()||trial.pending(),commit};
}
