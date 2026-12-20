'use strict';
function PowerOffUI(api){
 const {$,h,short,num,tag,btn,text,box,actions,rows,more,ext,field,fields,pick,number,showDialog,read,change,cl}=api;
 const pf=()=>read().result.preflight,paths=()=>pf().powerOffPaths;
 const term=(a,b)=>h(a)+' − '+h(b);
 const choice=p=>[p.pin,p.pin+' · '+p.name+' / '+p.net];
 const format=PowerOff.range,local=v=>format(v,'V'),amps=v=>format(v,'µA',3);
 const status=t=>t.origin==='entered'?tag('ask','手录 · 未核实'):tag('risk','条件试算');
 function checks(t,q){
  const x=t.first,pair=!!t.after;
  const top=pair?'两次外部净电流之差':x.external?'扣除表负载后的外部净电流':x.open?'空载电位，相对 '+t.groundPin:'空载电位，相对 '+q.negative;
  const value=pair?amps(t.deltaUA):x.external?amps(x.external):local(x.open||x.relativeToBattery);
  return '<div class="of-reading">'+status(t)+'<small>'+h(top)+'</small><b>'+h(value)+'</b></div>'+text(h(PowerOff.next(q,t)));
 }
 function line(i){
  const index=paths().findIndex(t=>t.tapIndex===i);
  if(index<0)return '';
  const q=paths()[index],t=pf().powerOffChecks[q.index],target=q.targets[0];
  const info=target?target.parts[1]+' 控制的候选供电通路与分压支路分开。':'核对接收端掉电时采样点的电位。';
  return '<div class="of-rail"><div class="between"><b>'+h(q.pin)+'　关机后还带电吗</b>'+btn('plOff','关机复核','',index)+'</div>'+
    (t?checks(t,q):text(h(info)))+'</div>';
 }
 function recommendation(q,t){
  const x=t.first;
  const rowsA=[
   ['相对电池负端的空载电位',x=>local(x.relativeToBattery)],
   ['相对本地地的空载电位',x=>local(x.open)],
   ['空载电位减电源电位',x=>local(x.gap)],
   ['只接电压表的预期读数',x=>local(x.predicted)],
   ['输入的采样电位减电源电位',x=>local(x.diff)],
   ['上臂流入',x=>amps(x.feed)],['下臂流出',x=>amps(x.back)],['电表负载',x=>amps(x.burden)],
   ['外部净电流',x=>'<b>'+amps(x.external)+'</b>'],
   ['净电流绝对值与限额',x=>({over:'超出所填限额',within:'在所填范围内',boundary:'误差跨过限额',missing:'未判断'})[x.limit]]
  ];
  const second=t.after,columns=second?['核对量','第一组','第二组']:['核对量','结果'];
  const show=rowsA.filter((a,i)=>i<=2||i===3&&t.meterMOhm!=null||(i>=4&&x.tapV!=null&&(i!==9||t.limitUA!=null)));
  const warning=x.diffState==='positive'?'输入的采样电位高于所选电源。':x.gapState==='positive'?'即使没有其他负载，分压也可能把采样点抬到所选电源以上。':'';
  return '<div class="dv-result"><div class="between"><h3>下一步怎么判断</h3>'+status(t)+'</div>'+
   (warning?text('<b class="sq-over">'+warning+'</b> 核对掉电输入条件，不能将压差换算为实际芯片注入电流。'):'')+
   box(h(PowerOff.next(q,t)),warning?'ask':'')+
   (t.deltaUA?'<div class="sq-spec">外部净电流前减后　<b>'+amps(t.deltaUA)+'</b>'+text(h(t.change))+'</div>':'')+
   rows(columns,show.map(([title,fn])=>[title,fn(x),...(second?[fn(second)]:[])]))+
   text('净电流为正表示流向外部，为负表示从外部流入。只计算本节点，不代表电池总电流。')+
   t.notes.map(v=>text(h(v))).join('')+'</div>';
 }
 function samples(q,z,suffix){
  const no=suffix?'2':'1',id=s=>'of'+s+suffix;
  return '<div id="ofRead'+no+'">'+fields(
    field(id('Source'),'电池两端 (V)',z.sourceV,'必填'),
    field(id('Return'),'负端相对本地地 (V)',z.returnV,'未知留空，可为负'),
    field(id('Rail'),'接收端电源 (V)',z.railV,'未知留空'),
    field(id('Tap'),'采样节点 (V)',z.tapV,'可选，同一参考'))+'</div>';
 }
 function init(q){
  if(q.index!=null)return read().env.powerOffChecks[q.index];
  const d=pf().dividerTrials.find(t=>t.pin===q.pin&&t.id===q.source);
  const checks=pf().checks.filter(t=>t.kind==='supply'&&t.points[0]===q.positive&&t.points[1]===q.negative);
  const volts=[...new Set(checks.map(t=>t.sourceV))];
  const choose=(list,pattern)=>{const best=list.filter(p=>pattern.test(p.name));return (best.length?best:list)[0].pin};
  const tol=pf().dividers[q.tapIndex].resistors.map(d=>d.tol);
  return {sourceV:d?.limits.sourceV??(volts.length===1?volts[0]:null),
   tolerancePct:d?.limits.tolerancePct??(tol.every(Number.isFinite)?Math.max(...tol):null),
   railPin:choose(q.rails,/^(?:VDD|VCC|VDDIO|IOVDD)(?:_?\d+)?$/i),groundPin:choose(q.grounds,/^(?:VSS|GND)(?:_?\d+)?$/i)};
 }
 function selected(q){
  return {g:q.grounds.find(t=>t.pin===$('ofGround').value),r:q.rails.find(t=>t.pin===$('ofRailPin').value)};
 }
 function form(q){
  const {g,r}=selected(q);
  const phase=suffix=>({sourceV:number('ofSource'+suffix),returnV:g.common?0:number('ofReturn'+suffix),
    tapV:number('ofTap'+suffix),railV:number('ofRail'+suffix)});
  const v={origin:$('ofOrigin').value,source:q.source,pin:q.pin,railPin:r.pin,groundPin:g.pin,...phase(''),
   tolerancePct:number('ofTol'),errorMV:number('ofError'),meterMOhm:number('ofMeter'),meterTolerancePct:number('ofMeterTol'),limitUA:number('ofLimit')};
  if($('ofCompare').checked){
   v.after=phase('B');v.change=$('ofChange').value.trim();v.sameSetup=$('ofSame').checked;
  }
  return v;
 }
 function preview(q){
  const {g,r}=selected(q),saveButton=$('ofSave').querySelector('button'),target=$('ofPreview');
  const inputs=PowerOff.points(q,g,r);
  const quick=$('ofOrigin').value==='scenario'&&!$('ofTap').value&&!$('ofCompare').checked;
  $('ofShortcuts').innerHTML=quick?actions(btn('plOffZero','假设接收端已降到 0 V','linkbtn'),...(g.common?[]:[btn('plOffRef','假设两地等电位','linkbtn')])):'';
  $('ofProbes').innerHTML=rows(['核对电位','正端减参考端'],inputs.map(x=>[h(x.label),term(x.red,x.black)+(x.common?'　·　同网或零欧':'')]));
  for(const id of ['ofReturn','ofReturnB']){$(id).closest('label').hidden=g.common;$(id).disabled=g.common}
  $('ofSecond').hidden=!$('ofCompare').checked;
  target.replaceChildren();saveButton.disabled=true;
  if(!$('ofSource').value&&!$('ofSource').validity.badInput){
   target.innerHTML=text('先填写电池两端的电压。还没打板时可以只看空载电位，未知的电位差请留空。');
   return;
  }
  try{
   const t=PowerOff.compute(q,form(q));
   target.innerHTML=recommendation(q,t);saveButton.disabled=false;
  }catch(e){target.innerHTML=box(h(e.message),'ask')}
 }
 function open(q,k){
  const z=init(q),map=read().item.map;
  const pins=map?marked(q,map):[];
  const image=pins.length?PinMap.display(map,pins,h,'',true):'';
  const figure=image?more('原生图页上的核对点','<div id="ofMap">'+image+'</div><div id="ofZoom">'+actions(btn('plOffZoom','全部','primary',''),...pins.map(p=>btn('plOffZoom',p,'',p)))+'</div>'):'';
  const caution='所有测点表示电位差。禁止用探头地线短接不同地网。先核对测量方式、输入额定值和供电安全，未知值请留空。';
  const evidence=q.stm?text(ext(PowerOff.ref.url,PowerOff.ref.label)+'　芯片型号由网表匹配。标准 I/O 超过供电电位时须复核注入条件。'):'';
  const v=!z.after?{}:z.after;
  showDialog('关机复核 · '+q.pin+' '+q.name,'<div id="ofBox" data-which="'+k+'">'+
   '<div class="sq-line">'+short(q.positive,40)+' → '+short(q.via.join(' → '),80)+' → '+short(q.negative,40)+'</div>'+
   text(h(PowerOff.describe(q)))+figure+
   fields(pick('ofRailPin','接收端电源候选',q.rails.map(choice),z.railPin),pick('ofGround','本地参考候选',q.grounds.map(choice),z.groundPin))+
   '<div id="ofProbes"></div>'+text(h(caution))+
   fields(pick('ofOrigin','读数来源',[['scenario','条件试算'],['entered','同一稳定工况的手录读数']],z.origin??'scenario'))+
   (q.index==null&&z.sourceV!=null?text('电压取自本端口已有试算，未带入参考地和关机电位假设。'):'')+
   samples(q,z,'')+'<div id="ofShortcuts"></div>'+
   fields(field('ofTol','电阻公差 (%)',z.tolerancePct,'全串统一上界'),field('ofError','单次电压误差 (mV)',z.errorMV,'绝对值上界'))+
   '<details id="ofAdvanced"'+(z.meterMOhm!=null||z.tapV!=null||z.origin==='entered'?' open':'')+'><summary>电压表参数与两组读数对照</summary>'+
   fields(
    field('ofMeter','表输入阻抗 (MΩ)',z.meterMOhm,'按电压量程'),field('ofMeterTol','表内阻公差 (%)',z.meterTolerancePct,'不清楚可留空'),
    field('ofLimit','外部净电流限额 (µA)',z.limitUA,'绝对值，可选'))+
   '<label class="tick"><input id="ofCompare" type="checkbox" '+(z.after?'checked':'')+'>对比第二组，检查单项变化能否分辨</label>'+
   '<div id="ofSecond" class="sq-spec"><h3>第二组</h3>'+samples(q,v,'B')+
    field('ofChange','唯一改动',z.change,'例如更改一个外设的关断设置','text')+
    '<label class="tick"><input id="ofSame" type="checkbox" '+(z.sameSetup?'checked':'')+'>两组使用同一电阻网络、测点、仪表与量程，且仅改变上述一项</label></div></details>'+
   '<div class="actions"><span id="ofSave">'+btn('plOffApply','保存复核条件','primary',k)+'</span>'+(q.index!=null?btn('plOffClear','清除此条件','linkbtn',k):'')+'</div>'+
   '<div id="ofPreview" aria-live="polite"></div>'+evidence+
   more('计算方法和边界',text('上臂流入电流减去下臂流出电流，再减电压表消耗，得到采样节点上其他负载合计的净电流。输入误差须覆盖所有读数，表阻抗按当前量程填写。空白不按零误差判定。')+
    text('只适用于已稳定、返回端电位可确定的电阻分压器。输入电容、漏电、采样脉冲、保护电路与切换瞬态需另外分析。对照时两组共用电阻与电表参数。')+
    text(ext('https://www.tek.com/en/datasheet/floating-measurements-selection-guide','浮地测量注意事项')) )+'</div>');
  const update=()=>preview(q);
  $('ofBox').addEventListener('input',e=>{
   if(['ofOrigin','ofGround','ofRailPin'].includes(e.target.id)){
    const both=e.target.id==='ofOrigin',rail=e.target.id==='ofRailPin';
    for(const suffix of ['','B'])for(const name of (both?['Source','Return','Rail','Tap']:rail?['Rail']:['Return','Rail','Tap']))$('of'+name+suffix).value='';
    $('ofSame').checked=false;
    if(both){
     $('ofCompare').checked=false;$('ofChange').value='';
     for(const name of ['Error','Meter','MeterTol','Limit'])$('of'+name).value='';
    }
   }
   if(e.target.id==='ofTap'&&e.target.value||e.target.id==='ofOrigin'&&e.target.value==='entered')$('ofAdvanced').open=true;
   update();
  });
  update();
 }
 function marked(q,map){
  const available=new Set(map.pins.map(p=>p.id+'.'+p.no));
  return [...new Set([q.pin,...q.other,q.positive,q.negative,...q.rails.map(t=>t.pin),...q.grounds.map(t=>t.pin),...q.targets.flatMap(t=>t.contact)])]
    .filter(n=>available.has(n)).slice(0,24);
 }
 function act(a,k){
  const q=paths()[a==='plOff'?Number(k):Number($('ofBox')?.dataset.which)];
  if(!q)throw Error('未匹配到关机复核节点');
  if(a==='plOff')return open(q,Number(k));
  if(a==='plOffZoom'){
   const map=read().item.map;
   $('ofMap').innerHTML=PinMap.display(map,marked(q,map),h,k,true);
   for(const b of $('ofZoom').querySelectorAll('button'))b.classList.toggle('primary',b.dataset.key===k);
   return;
  }
  if(a==='plOffZero'||a==='plOffRef'){
   if($('ofOrigin').value!=='scenario'||$('ofTap').value||$('ofCompare').checked)return;
   $(a==='plOffZero'?'ofRail':'ofReturn').value='0';preview(q);return;
  }
  const next=cl(read().env),list=next.powerOffChecks||[];
  if(a==='plOffClear'){
   if(q.index==null)return;
   list.splice(q.index,1);if(!list.length)delete next.powerOffChecks;
  }else if(a==='plOffApply'){
   const v=form(q);PowerOff.compute(q,v);
   list[q.index??list.length]=v;next.powerOffChecks=list;
  }else return;
  change(next);
 }
 return {line,act};
}
