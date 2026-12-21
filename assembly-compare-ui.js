'use strict';
// Current always uses the same already verified supply boundary. No probe
// overlay is offered for the ammeter. The marker identifies timing only.
function createAssemblyComparisonUI(kit){
 const {h,$,set,btn,option,unit,num,check,ticks,openDialog,warn,origin,calculate,notice}=kit;
 const A=Assembly,T=AssemblyReport;
 const match=(x,y)=>x&&y&&x.site===y.site&&x.a===y.a&&x.b===y.b;
 const cap=t=>T.deltaTitle(t)+'　'+t.labelA+' → '+t.labelB;
 const lines=xs=>xs.map(t=>'<p>'+h(t)+'</p>').join('');
 function forecast(demo){
  const bands=demo.bands.slice().sort((a,b)=>a.range.lo-b.range.lo);
  const visible=bands.slice(0,4);
  return '<div class="delta-forecast"><h3>预计电阻电流变化</h3><small>B 减 A · 含供电和阻值误差</small>'+
   visible.map(s=>'<div class="row"><span>'+h(s.label)+'</span><b>'+h(T.range(s.range,'µA',2))+'</b></div>').join('')+
   (visible.length<bands.length?'<small>还有 '+(bands.length-visible.length)+' 种，详见报告。</small>':'')+'</div>';
 }
 function action(r,c,pref,manual){
  if(c.origin==='plan')return '';
  const d=r.choice.delta;
  if(!manual&&pref.kind==='delta')return forecast(d)+'<div class="actions">'+btn('compare','录入往返电流或 CSV','','primary')+
   (r.choice.current?btn('current','补一笔同边界电流',r.choice.current.condition):'')+'</div>';
  return '';
 }
 function summary(r,c){
  const t=r.comparisons.at(-1);
  $('deltaSummary').hidden=!t;
  if(!t){set('deltaSummary','');return}
  const a=t.audit;
  const count=a&&!a.skipped?a.before+' → '+a.after:'已复算';
  const n=(label,value,unit='')=>'<div><small>'+h(label)+'</small><b>'+h(value)+(unit?'<em> '+unit+'</em>':'')+'</b></div>';
  const entries=a?.entries||[];
  const other=entries.filter(s=>!s.retained&&s.driftFloorUA>0).sort((x,y)=>x.driftFloorUA-y.driftFloorUA)[0];
  const reason=other?'若要用“'+other.label+'”解释，其他负载至少要变化 '+other.driftFloorUA+' µA。本次按最多 '+t.driftUA+' µA 计算。':
   '本次按其他负载最多变化 '+t.driftUA+' µA 计算。恢复到 A 只能检查部分漂移。';
  set('deltaSummary','<div class="delta-row">'+n('往返对照 · '+t.site,count)+n('B 相对两次 A 的均值',T.fmt(t.value,4),'µA')+
    n('两次 A 相差',T.fmt(t.restoreUA,4),'µA')+
    '<div><small>'+h(t.capture?(t.capture.synthetic?'合成 CSV':'导入 CSV')+' · '+t.capture.options.channel:'三次独立电流')+'</small><p>'+h(reason)+'</p></div></div>'+
    (c.origin==='scenario'?'<div class="actions driftTrial">'+btn('vary','改动背景变化上限','','link')+'</div>':'')+'<details><summary>查看三段电流和排除依据</summary><b>'+h(T.deltaLine(t))+'</b>'+lines(T.deltaDetails(t))+'</details>');
 }
 function history(r){
  return r.comparisons.map(t=>{
   const x=r.history.find(s=>s.key===t.key);
   return '<div class="group delta-log"><div class="row"><b>'+h(t.caption)+'</b><small>'+(t.capture?(t.capture.synthetic?'合成 CSV':'导入 CSV'):'三次独立电流')+'</small></div>'+
   '<div class="obs row"><div><b>'+h(T.deltaLine(t))+'</b><br><small>单次 ± '+t.errorUA+' µA · 其他负载最多变化 '+t.driftUA+' µA</small>'+
   '<div class="expected '+(x.consistent?'ok':'mismatch')+'">按图变化 '+h(T.range(x.predicted,'µA'))+'　'+(x.consistent?'三笔相容':'三笔不相容')+'</div></div>'+
   '<div class="actions"><span class="step">'+x.before+' → '+x.after+'</span>'+btn('remove','移除',t.key,'link')+'</div></div>'+
   '<details><summary>逐项复核</summary>'+lines(T.deltaDetails(t))+'</details></div>';
  }).join('');
 }
 // Display bins retain the shortest visible peak. The calculation has
 // already used the original sample intervals. Never integrate this sketch.
 function plot(s,t,bad){
  const w=600,left=76,right=582,span=right-left,ms=i=>(s.t[i]-s.t[0])*1000;
  const x=v=>left+span*Math.max(0,Math.min(1,v/t.durationMS));
  const digit=t.guardPins.find(g=>g.channel===bad?.channel)||t.guardPins[0];
  const lanes=[t.options.channel,...(digit?[digit.channel]:[])],height=192+lanes.length*34;
  const axes=[],path=[],shade=[],tags=[];
  const fx=n=>String(+n.toFixed(2));
  const label=(a,b,text,anchor='start',color='#c9e1df',size=14)=>'<text x="'+fx(a)+'" y="'+b+'" text-anchor="'+anchor+'" fill="'+color+'" font-size="'+size+'">'+h(text)+'</text>';
  let low=Infinity,high=-Infinity;
  for(let i=0;i<s.length-1;i++){low=Math.min(low,s.u[i]);high=Math.max(high,s.u[i])}
  const spread=Math.max(.5,high-low),mid=(high+low)/2;
  const y=v=>90-(v-mid)*86/spread;
  for(const [i,z] of t.windows.entries()){
   const X=x(z.fromMS),Y=x(z.toMS);
   shade.push('<rect x="'+fx(X)+'" y="30" width="'+fx(Y-X)+'" height="'+(height-65)+'" fill="'+(i===1?'#275957':'#1f4148')+'"/>');
   tags.push(label((X+Y)/2,20,['A₁','B','A₂'][i],'middle','#b8f4d8',16));
  }
  for(const [k,v] of [[48,mid+spread/2],[134,mid-spread/2]]){
   axes.push('<path d="M'+left+' '+k+'H'+right+'" stroke="#537679" stroke-dasharray="3 5"/>');
   tags.push(label(left-8,k+4,Number(v.toPrecision(4)),'end'));
  }
  tags.push(label(left-8,20,'µA','end'));
  function draw(read,sy,color){
   let data='',prev=null,moves=0;
   const stroke=(a,b)=>{data+=(moves++?'L':'M')+fx(a)+' '+fx(sy(b))};
   const flush=()=>{
    if(!prev)return;
    const {start,end,first,min,max,last}=prev;
    stroke(start,first);
    if(min<max){stroke(start,min);stroke(start,max);stroke(start,last)}
    stroke(end,last);
   };
   for(let i=0;i<s.length-1;i++){
    const start=x(ms(i)),end=x(ms(i+1)),v=read(i);
    if(!prev||Math.floor(start)!==Math.floor(prev.start)){
     flush();prev={start,end,first:v,last:v,min:v,max:v};
    }else{prev.end=end;prev.last=v;prev.min=Math.min(prev.min,v);prev.max=Math.max(prev.max,v)}
   }
   flush();
   path.push('<path d="'+data+'" fill="none" stroke="'+color+'" stroke-width="2" stroke-linejoin="round"/>');
  }
  draw(i=>s.u[i],y,'#81ebc9');
  for(const [j,k] of lanes.entries()){
   const base=170+34*j,bit=2*Number(k[1]);
   tags.push(label(left-8,base-3,k,'end'));
   draw(i=>[.5,0,1,.5][s.bits[i]>>bit&3],v=>base-v*17,j?'#ffca7a':'#abd5ff');
  }
  if(bad){
   const X=x(bad.ms);
   tags.push('<path d="M'+fx(X)+' 28V'+(height-31)+'" stroke="#ff8075" stroke-width="2" stroke-dasharray="5 4"/>');
   tags.push(label(X+(X>400?-6:6),44,T.fmt(bad.ms,5)+' ms',X>400?'end':'start','#ffb8af',15));
  }
  tags.push(label(left,height-10,'0 ms'),label(right,height-10,Number(t.durationMS.toPrecision(6))+' ms','end'));
  set('abaChart','<svg role="img" aria-label="电流和同步标记，阴影为三处用于计算的窗口" viewBox="0 0 '+w+' '+height+'">'+
   shade.join('')+axes.join('')+path.join('')+tags.join('')+'</svg><small>浅色区计入均值，深色区跳过。'+
   (bad?'红线标出 '+h(bad.channel)+' 首次不符。':'所有已指定的静默通道均检查全程。')+'</small>');
  $('abaChart').hidden=false;
 }
 function dialog(b,c,r,demo){
  const pairs=r.comparisonOptions.slice().sort((a,b)=>Number(match(b,r.choice.delta))-Number(match(a,r.choice.delta)));
  if(!pairs.length)throw Error('请先在测量条件里设置两组只改变一个低态的工况。');
  const manual=c.origin==='entered';
  const body='<div class="aba-form"><p>在同一供电边界独立测三次总电流，移开电压表。只改变已核实的一个状态。不要把电流档跨接到电压测点。</p>'+
   '<label class="field"><span>只改变一项条件</span><select id="abaPair">'+pairs.map((t,i)=>option(i,cap(t),i===0)).join('')+'</select></label>'+
   '<div id="abaSequence"></div>'+check('reverse','y','交换 A 和 B 的顺序')+
   '<label class="field"><span>录入方式</span><select id="abaMode">'+option('manual','填写三笔读数',true)+option('csv','导入带同步标记的 CSV',false)+'</select></label>'+
   '<div id="abaManual" class="aba-values">'+unit('abaBefore','A₁ · 切换前','','µA')+unit('abaDuring','B · 切换后','','µA')+unit('abaAfter','A₂ · 恢复后','','µA')+'</div>'+
   '<div id="abaCsv" hidden><p>CSV 只在本机读取。用单独的同步标记表示 B 的时间范围，电平值不代表引脚是否高阻。整份记录须只包含一次往返。</p>'+
   '<input type="file" id="abaFile" accept=".csv,.txt" aria-label="选择本机 CSV"><div class="grid">'+
   '<label class="field"><span>同步标记</span><select id="abaChannel">'+Array.from({length:8},(_,i)=>option('D'+i,'D'+i,i===0)).join('')+'</select></label>'+
   '<label class="field"><span>B 对应电平</span><select id="abaLevel">'+option(1,'1',true)+option(0,'0',false)+'</select></label>'+
   unit('abaTrim','每段首尾各避开','','ms')+unit('abaGap','最大采样间隔','','ms')+unit('abaSpan','允许段内峰峰值','','µA')+
   '</div><div class="guard-area"><div class="row"><h3>核对其他引脚</h3>'+btn('add-guard','＋ 静默通道','','link')+'</div>'+
   '<p>可选。指定在整个记录中都应保持同一电平的引脚。连避开的切换时段也会检查。不要选会随 A、B 正常变化的信号。</p>'+
   '<div id="abaGuardList"></div><datalist id="abaPinList"></datalist></div>'+
   '<div class="actions">'+btn('preview-aba','提取并检查三段')+'<small id="abaFileInfo">单份文件不超过 16 MiB</small></div><div id="abaChart" hidden></div><div id="abaPreview" hidden></div></div>'+
   '<div class="grid">'+unit('abaError','单次表误差上限','','µA')+unit('abaDrift','其他负载最大变化','','µA')+'</div>'+
   '<p>其他负载的总量可以未知，但须有独立依据限制任意两次之间的最大变化。仅凭两次 A 接近，无法排除 B 期间其他器件唤醒。</p>'+
   (manual?check('abaConfirmed','y','已核实同一块板、端电压、接表位置、量程、高阻状态、稳定时间、标记对应关系和其他负载变化上限。'):'')+
   (demo?'<div class="try-aba">SQ02 演练　'+btn('demo-aba','试填三次电流','','link')+btn('demo-trace','试用合成 CSV','','link')+
    '<div>相同电流　'+btn('demo-guard','第二路稳定','','link')+btn('demo-busy','第二路也切换','','link')+'</div></div>':'')+'</div>';
  let pending=0,csv='',extracted=null,signature='',source='';
  const choose=()=>pairs[Number($('abaPair').value)];
  const direction=()=>ticks('reverse').length>0;
  const csvMode=()=>$('abaMode').value==='csv';
  const guardData=()=>Array.from($('abaGuardList').children,t=>({
   channel:t.querySelector('.guard-channel').value,pin:t.querySelector('.guard-pin').value.trim(),
   level:Number(t.querySelector('.guard-level').value)
  }));
  const candidates=[];
  for(const pins of b.ix.pins.values())for(const p of pins)if(!b.ix.dups.has(p.pin))candidates.push(p);
  function names(filter){
   const query=filter.trim().toUpperCase();
   set('abaPinList',candidates.filter(p=>!query||p.pin.toUpperCase().startsWith(query)||p.net.toUpperCase().includes(query))
    .slice(0,75).map(p=>'<option value="'+h(p.pin)+'">'+h(p.net)+'</option>').join(''));
  }
  function addGuard(g){
   const used=[...guardData().map(t=>t.channel),$('abaChannel').value];
   const keys=Array.from({length:8},(_,i)=>'D'+i);
   const channel=g?.channel||keys.find(x=>!used.includes(x));
   if(!channel||used.length>7)throw Error('最多 7 路静默通道。');
   const row=document.createElement('div');row.className='one-guard';
   row.innerHTML='<label class="field"><span>通道</span><select class="guard-channel">'+keys.map(t=>option(t,t,t===channel)).join('')+'</select></label>'+
    '<label class="field"><span>应保持不变的脚</span><input class="guard-pin" type="text" list="abaPinList" placeholder="U1.5" value="'+h(g?.pin||'')+'" required autocomplete="off"></label>'+
    '<label class="field"><span>电平</span><select class="guard-level">'+option(1,'1',g?.level!==0)+option(0,'0',g?.level===0)+'</select></label>'+
    btn('drop-guard','移除','','link');
   row.querySelector('button').onclick=()=>{row.remove();reset()};
   row.oninput=reset;
   const pin=row.querySelector('.guard-pin');pin.oninput=pin.onfocus=()=>names(pin.value);
   $('abaGuardList').append(row);
   reset();
  }
  const cfg=()=>({channel:$('abaChannel').value,bLevel:Number($('abaLevel').value),
   trimMS:num('abaTrim'),maxGapMS:num('abaGap'),maxSpanUA:num('abaSpan'),guards:guardData()});
  const fingerprint=()=>JSON.stringify([cfg(),direction(),$('abaPair').value]);
  const reset=()=>{extracted=null;signature='';$('abaPreview').hidden=true;$('abaChart').hidden=true;set('abaChart','');set('abaPreview','');warn('','derr')};
  function layout(){
   for(const [id,hidden] of [['abaManual',csvMode()],['abaCsv',!csvMode()]]){
    $(id).hidden=hidden;
    for(const input of $(id).querySelectorAll('input,select'))input.disabled=hidden;
   }
   const q=choose(),a=direction()?q.labelB:q.labelA,b=direction()?q.labelA:q.labelB;
   set('abaSequence','<div><b>A₁</b>'+h(a)+'</div><div><b>B</b>'+h(b)+'</div><div><b>A₂</b>'+h(a)+'</div>');
   reset();
  }
  function preview(){
   reset();
   if(!csv)throw Error('请先选择带同步标记的 CSV。');
   extracted=AssemblyTrace.extract(csv,cfg(),c.origin,choose().site,{board:b,from:c.from,ref:c.ref},plot);
   signature=fingerprint();
   const t=extracted.capture;
   set('abaPreview','<b>'+h(source)+'</b>'+lines(T.traceLines(t)));
   $('abaPreview').hidden=false;
   $('abaChart').scrollIntoView({block:'center'});
  }
  openDialog('往返电流对照 · '+origin[c.origin],body,()=>{
   const item=choose(),pair=direction()?{...item,a:item.b,b:item.a}:item;
   if(csvMode()&&(!extracted||signature!==fingerprint()))throw Error('请先按当前参数提取三段电流，核对窗口后再记录。');
   const values=csvMode()?extracted:{beforeUA:num('abaBefore'),duringUA:num('abaDuring'),afterUA:num('abaAfter')};
   const input={...values,errorUA:num('abaError'),driftUA:num('abaDrift')};
   if(manual){
    if(!ticks('abaConfirmed').length)throw Error('手录前请核实往返工况与其他负载变化上限。');
    input.confirmed=true;
   }
   calculate(A.addComparison(b,c,pair,input));notice('三笔电流已共同复算，旧记录保留。');
  },'记录并复算');
  const btnEl=act=>$('form').querySelector('[data-act="'+act+'"]');
  const wrap=fn=>()=>{try{fn()}catch(e){
   warn(e,'derr');
   if(!$('abaChart').hidden)$('abaChart').scrollIntoView({block:'center'});
  }};
  $('abaMode').onchange=layout;
  const resetSetup=()=>{
   for(const key of ['abaBefore','abaDuring','abaAfter'])$(key).value='';
   const check=$('form').querySelector('[name=abaConfirmed]');if(check)check.checked=false;
   layout();
  };
  $('abaPair').onchange=resetSetup;
  $('form').querySelector('[name=reverse]').onchange=resetSetup;
  for(const key of ['abaChannel','abaLevel','abaTrim','abaGap','abaSpan'])$(key).oninput=reset;
  btnEl('preview-aba').onclick=wrap(preview);
  btnEl('add-guard').onclick=wrap(()=>addGuard(null));
  $('abaFile').onchange=async e=>{
   const el=e.target,f=el.files[0],id=++pending;reset();csv='';source='';
   const active=()=>el.isConnected&&pending===id&&$('dialog').open;
   $('abaFileInfo').textContent=f?'正在读取…':'未选文件';
   try{
    if(!f)return;
    if(!f.size||f.size>AssemblyTrace.maxBytes)throw Error('请选择 16 MiB 以内的非空 CSV。');
    const text=new TextDecoder('utf-8',{fatal:true}).decode(await f.arrayBuffer());
    if(!active())return;
    csv=text;source='本机文件 · '+f.name;
    $('abaFileInfo').textContent='已读取，核对参数后提取三段。';
   }catch(e){if(active()){$('abaFileInfo').textContent='读取失败';warn(e,'derr')}}
  };
  if(demo){
   function sample(trace,guard=''){
    const spec=guard?demo.guard:demo.options,ix=pairs.findIndex(t=>match(t,spec));
    if(ix<0)throw Error('当前工况与样例不一致，请重新选择总线演练。');
    $('abaPair').value=String(ix);$('form').querySelector('[name=reverse]').checked=false;
    $('abaMode').value=trace?'csv':'manual';layout();
    $('abaError').value=spec.errorUA;$('abaDrift').value=spec.driftUA;
    if(!trace){
     $('abaBefore').value=demo.manual.beforeUA;$('abaDuring').value=demo.manual.duringUA;$('abaAfter').value=demo.manual.afterUA;
     return;
    }
    pending++;$('abaFile').value='';csv=guard?demo[guard]:demo.text;source='内置演练 · 合成 CSV'+(guard==='changed'?' · 第二路切换':guard?' · 第二路稳定':'');
    $('abaFileInfo').textContent=source;
    const s=spec.trace;set('abaGuardList','');
    $('abaChannel').value=s.channel;$('abaLevel').value=String(s.bLevel);$('abaTrim').value=s.trimMS;
    $('abaGap').value=s.maxGapMS;$('abaSpan').value=s.maxSpanUA;
    for(const g of s.guards||[])addGuard(g);
    preview();
   }
   btnEl('demo-guard').onclick=wrap(()=>sample(true,'quiet'));btnEl('demo-busy').onclick=wrap(()=>sample(true,'changed'));
   btnEl('demo-aba').onclick=wrap(()=>sample(false));btnEl('demo-trace').onclick=wrap(()=>sample(true));
  }
  layout();
 }
 function vary(b,c,r){
  const t=r.comparisons.at(-1);
  if(!t||c.origin!=='scenario')throw Error('仅演练允许更改本项假设。');
  const lower=t.audit?.entries?.filter(x=>!x.retained&&x.driftFloorUA>0).sort((x,y)=>x.driftFloorUA-y.driftFloorUA)[0];
  const proposal=lower?Math.min(1e8,Math.ceil(lower.driftFloorUA)+1):null;
  const tip=lower?'<p>'+h(lower.label)+' 若要成立，其他负载至少要变化 '+lower.driftFloorUA+' µA。可试 '+btn('try-bound',proposal+' µA',proposal,'link')+'。达到下限仍需复算。</p>':'';
  openDialog('改变一项假设 · 演练','<p>'+h(T.deltaLine(t))+'</p><p>保持三次电流、端电压、仪表和电阻条件不变，只改变末组对照允许的背景变化。</p>'+
    unit('driftTrial','其他负载最大变化',t.driftUA,'µA')+tip,()=>{
     const next=structuredClone(c);next.comparisons.at(-1).driftUA=num('driftTrial');
     calculate(next);notice('已保留三次电流，用新的变化上限复算。');
    },'按新上限复算');
  if(lower)$('form').querySelector('[data-act=try-bound]').onclick=()=>{$('driftTrial').value=proposal};
 }
 return {dialog,action,history,summary,vary};
}
