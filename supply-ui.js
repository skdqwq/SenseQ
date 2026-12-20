'use strict';
function SupplyUI(api){
 const {$,h,short,num,V,tag,btn,text,card,actions,rows,more,ext,field,fields,number,showDialog,read,change,cl}=api;
 const all=()=>read().result.preflight.supplyPaths||[];
 const status=q=>q.status==='insufficient'?'无损也超额定':q.scenarioOver||q.comparison?.scenarioOver?'所填效率下超额定':'仍需复核';
 const ma=x=>num(x,2)+' mA';
 function summary(q){
  const estimates=[q,...(q.comparison?[q.comparison]:[])];
  return '<div class="sq-forecast"><div class="between">'+tag(q.status==='insufficient'?'danger':'risk',status(q))+
    '<b>'+h(q.id)+' 触点 '+ma(q.contactMA)+'</b></div>'+
    rows(['电池电压','输入至少需'+(q.efficiencyPct<100?'（无损）':''),...(q.efficiencyPct<100?['输入估算（'+num(q.efficiencyPct)+'%）']:[]),'无损输出上限'],
      estimates.map(t=>[h(V(t.sourceV)),'<b class="'+(t.needMA>q.contactMA?'sq-over':'')+'">'+ma(t.needMA)+'</b>',...(q.efficiencyPct<100?[ma(t.estimatedMA)]:[]),ma(t.availableMA)]))+
    text('按 '+h(V(q.outputV))+' / '+ma(q.totalMA)+' 的供电能力折算。'+(q.extraMA?'其中另计同路负载 '+ma(q.extraMA)+'。':'仅计所选负载。')+'未计浪涌。')+
    (q.batteryTrial?text(h(Supply.resistorText(q))):'')+'</div>';
 }
 function panel(){
  const list=all();
  if(!list.length)return '';
  const row=(q,i)=>{
   const applied=q.index!=null,rec=applied?read().result.preflight.checks.filter(t=>t.kind==='supply')[q.index]:null;
   const lead=q.conflict?'触点电流标注冲突':q.contactMA?ma(q.contactMA)+' 触点':'待填触点额定值';
   return '<div class="sq-link"><div><div class="sq-line">'+h(Supply.path(q))+'</div><small>'+
     [q.model,lead,applied?'已按假设复核':q.profile?'有手册可选':'待填供电要求'].filter(Boolean).map(x=>short(x,38)).join('　·　')+'</small></div>'+
     '<div class="actions">'+(rec?tag(rec.status==='insufficient'?'danger':'risk',status(rec)):'')+btn('plSupply',applied?'查看试算':'核对供电',i===0?'primary':'',i)+'</div></div>';
  };
  return card('供电通路 · '+list.length+' 条',list.slice(0,2).map(row).join('')+
    (list.length>2?more('查看其余 '+(list.length-2)+' 条通路',list.slice(2).map((q,i)=>row(q,i+2)).join('')):'')+
    text('由网表引脚推断。开关挡位、实际供电方向和器件版本待核实。各负载独立试算。'));
 }
 function inputs(q){
  const spec=$('sqSpec')?.checked?q.profile:null;
  const settings={...Supply.terminals(q),sourceV:number('sqSourceV'),outputV:number('sqOutV'),minSupplyMA:number('sqLoadMA'),
   contactMA:number('sqContactMA'),efficiencyPct:number('sqEff')??100,compareV:number('sqCompareV'),capacityMAh:number('sqCapacity'),
   extraMA:number('sqExtra'),basis:$('sqBasis').value.trim()};
  if(spec)settings.profile=spec.id;
  for(const k of Object.keys(settings))if(settings[k]==null||settings[k]==='')delete settings[k];
  return settings;
 }
 function preview(q){
  const out=$('sqPreview'),apply=$('sqApply').querySelector('button');
  apply.disabled=true;
  try{
   if(q.conflict)throw Error('器件额定值标注冲突，请核对原图的触点电流属性。');
   if(!['sqContactMA','sqSourceV','sqOutV','sqLoadMA'].every(id=>$(id).value.trim())){
    out.innerHTML=text('填好电池电压、触点额定值及输出要求后，将显示供电余量。');return;
   }
   const test=Supply.evaluate(q,inputs(q));
   out.innerHTML=summary(test);
   apply.disabled=false;
  }catch(e){out.innerHTML='<p class="sq-over">'+h(e.message)+'</p>'}
 }
 function open(q,k){
  const {env}=read(),prev=env.powerChains?.[q.index]||{},spec=q.profile,use=!!spec&&prev.profile===spec.id;
  const t=(i)=>h(q.points[i])+' '+h(q.labels[i])+' · '+h(q.nets[i]);
  const links=[[0,2],[3,4],[1,5],[6,8],[7,9]];
  const expanded=rows(['线路','起点','经过','终点'],['电池正端','转换输入','输入回流','负载供电','输出回流'].map((label,i)=>
    [label,t(links[i][0]),h(q.routes[i].join(' → ')||'同网'),t(links[i][1])]));
  const note='假设 '+q.contact.join(' 与 ')+' 导通，'+q.parts[0]+' 单独经 '+q.parts[2]+' 向 '+q.parts[3]+' 供电。先核对开关挡位、引脚方向和模块版本。';
  showDialog('核对供电 · '+q.parts[3],'<div id="sqCheck"><div class="sq-line">'+h(Supply.path(q))+'</div>'+text(h(note))+
    more('查看 5 段连线及回流引脚',expanded+text('仅跨同名网络、已装的零欧电阻和电感。开关与转换器内部连接为待核实的假设。'))+
    '<div class="sq-spec"><b>'+h(q.model||q.parts[3])+'</b>'+
    (spec?text(ext(spec.url,spec.label))+'<label class="tick"><input type="checkbox" id="sqSpec" '+(use?'checked':'')+'>按此资料试算 '+V(spec.outputV)+' / '+ma(spec.minSupplyMA)+'</label>':
      text('请从对应版本的手册填写供电电压和所需供电能力。'))+'</div>'+
    fields(field('sqSourceV','电池电压 (V)',q.railV??prev.sourceV??'','输入端间电压'),field('sqCompareV','对照电压 (V，可选)',prev.compareV??'','例如满电电压'))+
    fields(field('sqOutV','负载供电电压 (V)',prev.outputV??'','查对应版本手册'),field('sqLoadMA','所需供电能力 (mA)',prev.minSupplyMA??'','不等于实际电流'))+
    fields(field('sqContactMA','触点额定值 (mA)'+(q.contactMA!=null?' · 网表':''),q.contactMA??prev.contactMA??'','查触点规格'),field('sqEff','转换效率 (%，可选)',prev.efficiencyPct??'','留空仅算无损下限'))+
    (q.otherLoads.length?text('<b>'+h(q.otherLoads.join('、'))+'</b> 也可能由同一输出供电。仅在确认同时工作后，填入额外需求。'):'')+
    fields(...(q.uaPerV?[field('sqCapacity','电池标称容量 (mAh，可选)',prev.capacityMAh??'','估算常接电阻的占比')]:[]),
       field('sqExtra','同路其他负载 (mA，可选)',prev.extraMA??'','留空仅计所选负载'))+
    more('条件备注'+(prev.basis?' · 已填写':''),fields(field('sqBasis','备注（可选）',prev.basis||'','如手册版本、适用条件','text'))) +
    '<div id="sqPreview" role="status" aria-live="polite"></div>'+
    '<div id="sqApply">'+actions(btn('plApplySupply','按这些假设复核','primary',k),...(q.index!=null?[btn('plClearSupply','移除试算','',k)]:[]))+'</div>'+
    text('保存到当前排查清单。只做电源能力估算，不改原图、电源网络或测量读数。')+'</div>');
  $('sqSourceV').readOnly=q.railV!=null;
  $('sqContactMA').readOnly=q.contactMA!=null;
  $('sqBasis').maxLength=360;
  if(q.railV!=null)$('sqSourceV').parentElement.append(' · 来自工况');
  if(spec){
   const set=on=>{
    for(const [id,key] of [['sqOutV','outputV'],['sqLoadMA','minSupplyMA']]){
     const el=$(id);el.readOnly=on;if(on)el.value=spec[key];
    }
   };
   let manual=use?['','']:[$('sqOutV').value,$('sqLoadMA').value];
   set(use);
   $('sqSpec').oninput=()=>{
    const on=$('sqSpec').checked;
    if(on)manual=[$('sqOutV').value,$('sqLoadMA').value];
    set(on);
    if(!on)[$('sqOutV').value,$('sqLoadMA').value]=manual;
   };
  }
  $('sqCheck').oninput=()=>preview(q);
  preview(q);
 }
 function act(a,k){
  const q=all()[Number(k)];
  if(!q)throw Error('通路已改变，请重新选择');
  if(a==='plSupply')return open(q,k);
  const next=cl(read().env),list=next.powerChains||[];
  if(a==='plClearSupply'&&q.index!=null)list.splice(q.index,1);
  else if(a==='plApplySupply'){
   const v=inputs(q);Supply.evaluate(q,v);
   list[q.index??list.length]=v;
  }else throw Error('请重新选择供电条件');
  if(list.length)next.powerChains=list;else delete next.powerChains;
  change(next);
 }
 return {panel,act};
}
