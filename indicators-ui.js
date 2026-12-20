'use strict';
function IndicatorUI(api){
 const {$,cl,h,short,ohm,tag,btn,text,box,card,rows,more,field,fields,pick,number,showDialog,read,change,ext}=api;
 const I=Indicators,scan=()=>read().result.preflight.indicators;
 const name=g=>g.from+' → '+g.to;
 const list=g=>g.branches.map(x=>x.led+' / '+x.resistor).join('、');
 const ref=e=>e.plus+' − '+e.minus;
 const input=g=>read().env.indicatorPlans?.find(t=>t.from===g.from&&t.to===g.to);
 const badge=t=>tag(t?.outcome==='over'||t?.outcome==='border'?'risk':'ask',!t?'未填状态':I.state[t.outcome]||I.label(t));
 function railPanel(){
  const {result}=read(),groups=result.preflight.railNames,L=RailNames;
  if(!groups?.length)return '';
  const member=m=>'<div class="il-net"><div class="between"><b>'+h(m.name)+'</b><small>'+m.count+' 个引脚</small></div>'+
   text(h(L.pins(m)))+m.branches.map(x=>'<div class="il-path">'+h(x)+'</div>').join('')+
   (m.extra?text('另有 '+m.extra+' 条灯支路。'):'')+
   m.hints.map(t=>text(h(t.text)+' '+ext(t.url,t.label))).join('')+
   (!result.mux&&m.pins.length?btn('pfLocate','查线 · '+m.pins[0].pin,'linkbtn',m.pins[0].pin):'')+'</div>';
  const group=g=>'<div class="il-names"><div class="between"><b>'+h(L.title(g))+'</b>'+
   (railViews(g).length?btn('plLedRailOpen','在原图上对照','linkbtn',groups.indexOf(g)):'')+'</div><div class="il-nets">'+
   g.members.map(member).join('')+'</div>'+g.links.map(x=>text(h(L.linkText(x)))).join('')+
   g.bridges.map(x=>text(h(L.bridgeText(x)))).join('')+
   (g.common.length?'<div class="il-common"><b>其他供电脚的共用路径</b>'+
    g.common.map(x=>text(h(L.commonText(x)))).join('')+text(h(L.commonNote))+'</div>':'')+
   text(h(L.summary(g)))+'</div>';
  return card('同电压标注 · 为什么分开看',group(groups[0])+
    (groups.length>1?more('另有 '+(groups.length-1)+' 组',groups.slice(1).map(group).join('')):'')+
    text(h(L.advice)));
 }
 function railViews(g){
  const map=read().item.map;if(!map)return [];
  const available=new Set(map.pins.map(t=>t.id+'.'+t.no));
  const rows=g.members.map(m=>({title:m.name,pins:m.pins.map(t=>t.pin),total:m.count}));
  for(const [i,t] of g.common.entries()){
   const pins=[t.left.pin,...map.pins.filter(p=>t.via.includes(p.id)).map(p=>p.id+'.'+p.no),t.right.pin];
   rows.push({title:'共用路径 '+(i+1),pins,total:2+2*(t.via.length+t.extra)});
  }
  return rows.map(t=>({...t,pins:t.pins.filter(p=>available.has(p)).slice(0,24)})).filter(t=>t.pins.length);
 }
 function railMap(i,which=0){
  const d=read(),g=d.result.preflight.railNames[i],views=railViews(g),t=views[which];
  if(!t)throw Error('当前图页未找到对应的连接点。');
  const body='<div class="actions il-tabs">'+views.map((r,j)=>btn('plLedRailTab',r.title,j===which?'primary':'',i+'/'+j)).join('')+
    '</div><div id="ilMap">'+PinMap.display(d.item.map,t.pins,h,'',true)+'</div><div class="il-names">'+
    text('<b>'+h(t.title)+'</b>　'+h(t.pins.join('、')))+text('当前页已标出 '+t.pins.length+' / '+t.total+' 个引脚。橙圈标记原理图连接点，最多显示 24 个。')+'</div>';
  const inner=$('ilRailFocus');
  if(inner&&inner.closest('dialog[open]'))inner.innerHTML=body;
  else showDialog('原图对照 · '+g.mv/1000+' V','<div id="ilRailFocus">'+body+'</div>');
 }
 function panel(){
  const d=scan();if(!d?.seen)return '';
  const items=d.groups.map((g,i)=>{
   const t=g.result;
   return '<div class="il-row"><div><b>'+short(name(g),65)+'</b>　'+badge(t)+
    text(short(list(g),104))+(t?text(h(I.label(t))+' · '+t.dutyPct+'% 导通，平均 <b>'+h(I.range(t.average))+'</b>'):text(h(g.truncated?'支路数超过限制，暂停整组试算':I.hints[g.mode])))+
    (read().result.mux?'':btn('pfLocate','查线 · '+g.branches[0].plus,'linkbtn',g.branches[0].plus))+
    '</div>'+(!g.truncated?btn('plLedOpen',t?'调整条件':'核对电流',t?'':'primary',i):'')+'</div>';
  });
  const bad=d.rejected.length?more('另有 '+(d.seen-d.accepted)+' 只未计入',d.rejected.map(q=>text(h(q.id+' · '+q.reason))).join('')+(d.omitted?text('还有 '+d.omitted+' 只未列出。'):'')):'';
  const note='按正向起止网络分组。各组可能工作在不同状态，未相加或折入电池端。';
  return card('指示灯 · '+d.accepted+' 条支路 / '+d.groups.length+' 组',text(note)+'<div class="il-list">'+items.join('')+'</div>'+bad);
 }
 function mark(g,map){
  const pts=new Set(map.pins.map(p=>p.id+'.'+p.no));
  return g.branches.flatMap(e=>[e.plus,e.minus,e.anode,e.cathode]).filter(p=>pts.has(p)).slice(0,24);
 }
 function details(g){
  const map=read().item.map,pins=map?mark(g,map):[];
  const figure=pins.length?more('原生图页测点 · '+pins.length+' 个连接点',
   '<div id="ilMap">'+PinMap.display(map,pins,h,'',true)+'</div><div class="actions" id="ilZoom">'+btn('plLedZoom','全部','primary')+
   pins.map(p=>btn('plLedZoom',p,'',p)).join('')+'</div>'+text('橙圈是当前原理图页的连接点，最多显示 24 个。请对照实物确认测点。')):'';

  const term=(k,label)=>{const a=g[k];return a.length?text(label+'同网　'+h(a.map(t=>t.pin+(t.name?' '+t.name:'')).join('、'))+'（最多列 10 个接口或芯片引脚）'):''};
  return '<div class="il-edges">'+g.branches.map(e=>'<div><span>'+h(I.path(e))+'</span><span>'+h(ohm(e.ohm))+' · '+h(ref(e))+'</span></div>').join('')+'</div>'+
   term('high','起端')+term('low','末端')+text('电阻压降按红表笔端减黑表笔端填写。同网不说明谁在驱动。')+figure;
 }
 function showMode(){
  const from=$('ilMode').value,drop=from!=='forward';
  $('ilVF').hidden=drop;$('ilDrops').hidden=!drop;
  $('ilConfirm').hidden=from!=='entered';
  $('ilSync').checked=from==='entered'&&$('ilSync').checked;
 }
 function form(g){
  const m=$('ilMode').value,drop=m!=='forward',entered=m==='entered';
  const d={from:g.from,to:g.to,method:drop?'drop':'forward',origin:entered?'entered':'scenario',
    dutyPct:number('ilDuty'),tolerancePct:number('ilTolerance')};
  const cap=number('ilLimit');if(cap!=null)d.allowUA=cap;
  if(drop){
   d.errorMV=number('ilError');
   d.readings=g.branches.map(({led,resistor,plus,minus,ohm},i)=>({led,resistor,plus,minus,ohm,dropMV:number('ilMV'+i)}));
   if(entered)d.steady=$('ilSync').checked;
  }else{
   for(const k of ['driveMinV','driveMaxV','vfMinV','vfMaxV'])d[k]=number(k);
  }
  return d;
 }
 function result(t){
  const limit=t.maxDutyPct==null?'':text('本组上限 '+t.allowUA+' µA，按导通电流上界计算，占空比最多 <b>'+I.fmt(t.maxDutyPct,false,4)+'%</b>。'+
    (t.maxDutyPct>0&&t.maxDutyPct<.0001?'所需占空比小于 0.0001%。':''));
  const bars=t.branches.map(e=>{
   const frac=t.on.hi>0?100*e.on.hi/t.on.hi:0;
   return '<div class="il-bar"><b>'+h(e.resistor)+'</b><div aria-hidden="true"><i style="width:'+frac+'%"></i></div><span>'+h(I.range(e.on))+'</span></div>';
  }).join('');
  return '<div class="il-res"><div class="between"><b>'+h(I.label(t))+' · '+t.branches.length+' 路</b>'+badge(t)+'</div>'+
   '<div class="il-sum"><div><small>导通时合计</small><b>'+h(I.range(t.on))+'</b></div><div><small>按 '+t.dutyPct+'% 占空比折算</small><b>'+h(I.range(t.average))+'</b></div></div>'+
   limit+bars+text('条长按每只电阻的导通电流上界占比分配。')+
   (t.threshold?box('驱动电压与正向压降区间接近，恒压降近似不能排除微小电流。','ask'):'')+
   (t.method==='drop'?text('上面是限流电阻的电流。表并接会分流并改变工作点。手录数据只反映测量时的状态。'):'')+'</div>';
 }
 function open(g,i){
  const saved=input(g),d=saved||{},mode=d.origin==='entered'?'entered':d.method||'forward';
  const tolerance=g.branches.every(e=>e.tol!=null)?Math.max(...g.branches.map(e=>e.tol)):'';
  const rowsMV=g.branches.map((e,j)=>field('ilMV'+j,ref(e)+' (mV)',d.readings?.find(v=>v.resistor===e.resistor)?.dropMV,'导通时实测或假设'));
  const body='<div id="ilBox" data-which="'+i+'">'+text(h(I.hints[g.mode])+'。同组 '+g.branches.length+' 路，以下均按相同导通时段计算。')+
   details(g)+pick('ilMode','输入方式',[['forward','端间电压与 LED 正向压降 · 试算'],['drop','限流电阻压降 · 试算'],['entered','限流电阻压降 · 手录']],mode)+
   fields(field('ilDuty','导通占空比 (%)',d.dutyPct,'持续导通填 100'),field('ilTolerance','电阻公差 (±%)',d.tolerancePct??tolerance,'仅标称填 0'),field('ilLimit','本组平均上限 (µA)',d.allowUA,'可留空'))+
   '<div id="ilVF">'+fields(field('driveMinV','起端减末端下界 (V)',d.driveMinV,'导通时'),field('driveMaxV','起端减末端上界 (V)',d.driveMaxV,'恒压可与下界相同'))+
   fields(field('vfMinV','LED 正向压降下界 (V)',d.vfMinV,'核对实际电流和温度'),field('vfMaxV','LED 正向压降上界 (V)',d.vfMaxV,'覆盖同组所有灯'))+
   text('只计限流支路，关断电流假定为零。正向压降与电流、温度有关，请按实际工作区间填写。网名不会自动换成电压。')+'</div>'+
   '<div id="ilDrops" hidden>'+fields(...rowsMV,field('ilError','每次压降误差 (±mV)',d.errorMV,'绝对误差上界'))+
   text('逐只填限流电阻两端的正向压降。负读数请先核对表笔方向和电位。PWM 波形应使用稳定导通段的读数，填平均压降会重复折算。')+
   '<div id="ilConfirm" hidden><label class="tick"><input type="checkbox" id="ilSync" '+(d.steady?'checked':'')+'>已核对同一工况下各路的稳定导通读数</label></div></div>'+
   '<div class="actions"><button id="ilSave" class="primary" data-act="plLedSave">保存本组</button>'+(saved?btn('plLedClear','清除此组','linkbtn'):'')+'</div>'+
   '<div id="ilPreview" role="status"></div>'+text('各组单独复核。未计算驱动器、待机漏电或转换损耗。此处不会改变整板读数、排查顺序或电池预算。')+'</div>';
  showDialog('指示灯 · '+name(g),body);
  const preview=()=>{
   $('derror').hidden=true;
   try{
    if($('ilMode').value==='entered'&&Object.keys(read().env.overrides||{}).length)throw Error('请先撤销临时改值，再记录压降。');
    const t=I.compute(g,form(g));$('ilPreview').innerHTML=result(t);$('ilSave').disabled=false;
   }catch(err){$('ilSave').disabled=true;$('ilPreview').innerHTML=box(h(err.message),'ask')}
  };
  $('ilMode').addEventListener('change',()=>{
   // Never silently relabel illustrative drops as observations (or vice versa).
   for(const e of $('ilDrops').querySelectorAll('input')){if(e.type==='checkbox')e.checked=false;else e.value=''}
   showMode();preview();
  });
  $('ilBox').addEventListener('input',e=>{
   if(e.target.id!=='ilSync')$('ilSync').checked=false;
   preview();
  });
  showMode();preview();
 }
 function act(a,k){
  if(a==='plLedRailOpen')return railMap(+k);
  if(a==='plLedRailTab')return railMap(...k.split('/').map(Number));
  if(a==='plLedOpen')return open(scan().groups[+k],+k);
  const g=scan().groups[+$('ilBox').dataset.which],next=cl(read().env);
  if(a==='plLedZoom'){
   const map=read().item.map;$('ilMap').innerHTML=PinMap.display(map,mark(g,map),h,k,true);
   for(const b of $('ilZoom').querySelectorAll('button'))b.classList.toggle('primary',b.dataset.key===k);
   return;
  }
  const list=(next.indicatorPlans||[]).filter(t=>t.from!==g.from||t.to!==g.to);
  if(a==='plLedSave'){const d=form(g);I.compute(g,d);list.push(d)}
  else if(a!=='plLedClear')throw Error('无法识别指示灯操作。');
  if(list.length)next.indicatorPlans=list;else delete next.indicatorPlans;
  change(next);
 }
 return {act,panel,railPanel};
}
