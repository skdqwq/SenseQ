'use strict';
function ResistorUI(api){
 const {$,h,btn,field,number,read,change}=api,R=ResistorTrial,F=LossFloor;
 const drafts=new WeakMap();
 let ctx,timer;
 function output(q,saved=false){
  const value=x=>F.down(x,4)+' µA';
  const taps=q.dividers.map(d=>'<div class="rt-tap"><b>'+h(d.pin+' · '+d.net)+'　'+(d.ratioChanged?'分压比改变':'分压比不变')+'</b>'+
   '<span>空载电压　'+F.fmt(d.oldV,5)+' → '+F.fmt(d.newV,5)+' V</span>'+
   '<span>等效源阻抗　'+R.unit(d.oldOhms)+' → '+R.unit(d.newOhms)+'</span>'+
   '<small>标称值相对 '+h(d.ref)+'。请核对采样参考地、量程和建立时间。</small></div>').join('');
  return '<div class="rt-summary"><span>'+(saved?'已保留':'未保存')+' · 输入下限</span><strong>'+value(q.beforeUA)+' → '+value(q.afterUA)+'</strong>'+
   '<b class="'+(q.state==='over'?'rt-over':'')+'">'+h(R.outcome(q))+'</b></div>'+
   '<p>'+h(R.conditions(q))+'</p>'+taps;
 }
 function panel(z,check){
  clearTimeout(timer);ctx=null;
  const {item,result:r,env}=read(),pf=r.preflight,q=pf.resistorTrial;
  if(check?.state==='conflict'||!R.available(z,env)||z.state!=='over'&&!q)return '';
  const opts=R.options(z),signature=JSON.stringify(env);
  const same=ids=>t=>t.ids.length===ids.length&&t.ids.every(id=>ids.includes(id));
  let index=q?opts.findIndex(same(q.ids)):opts.findIndex(t=>!t.excluded);
  if(q&&index<0)index=opts.push({ids:q.ids,ohms:q.beforeOhms})-1;
  let draft=drafts.get(item);
  if(!draft||draft.signature!==signature){
   draft={signature,index:Math.max(0,index),samePins:!!q?.samePins,value:q?(DeskUnits.parse(R.unit(q.ohms),'ohm')===q.ohms?R.unit(q.ohms):String(q.ohms)):'',open:!!q};
   drafts.set(item,draft);
  }
  const init=opts[draft.index];
  const pick=opts.map((t,i)=>'<option value="'+i+'"'+(i===draft.index?' selected':'')+'>'+
   h((t.ids.length>1?t.ids.join('、')+' 一起':t.ids[0])+' · '+R.unit(t.ohms)+(t.excluded?'（单改仍超标）':''))+'</option>').join('');
  const hold=z.pins.length?'<label class="rt-hold"><input id="rtHold" type="checkbox" '+(draft.samePins?'checked':'')+'>额外假设改后 '+h(z.pins.map(t=>t.pin).join('、'))+' 的电位仍相同。默认不沿用。</label>':'';
  const title=q?'已保留阻值对照 · '+h(q.ids.join('、'))+'　'+R.unit(q.beforeOhms)+' → '+R.unit(q.ohms):'试改阻值，比较电流下限'+(pf.dividers?.some(d=>d.id===z.port.id&&d.series)?'和采样分压':'');
  const ref=ctx={r,draft,q,opts};
  queueMicrotask(()=>{
   if(ref!==ctx||!$('rtPanel'))return;
   $('rtPanel').addEventListener('toggle',()=>{draft.open=$('rtPanel')?.open??false});
   if(draft.value)calculate();
  });
  return '<details id="rtPanel"'+(draft.open?' open':'')+'><summary>'+title+'</summary>'+
   '<div class="q-fields rt-controls"><label>试算对象<select id="rtTarget">'+pick+'</select></label>'+
   field('rtOhms','新阻值 (Ω)',draft.value,'如 4.7 kΩ 或 4K7')+btn('plLossRTDouble','试 2 倍','',init.ids[0])+
   btn('plLossRTSave','保留对照','primary')+(q?btn('plLossRTClear','移除对照'):'')+'</div>'+hold+
   '<p id="rtIds"'+(init.ids.length>1?'':' hidden')+'>试改位号　'+h(init.ids.join('、'))+'</p><div id="rtResult" role="status" aria-live="polite"></div><p class="lf-note">'+h(R.note)+'</p></details>'+
   (q?'<section id="rtSavedPaper"><strong>'+title+'</strong>'+output(q,true)+'<p>'+h(R.note)+'</p></section>':'');
 }
 function pending(){
  if(!ctx||!$('rtPanel')||read().result!==ctx.r)return false;
  const {q,draft,opts}=ctx;
  if(!draft.value.trim())return !!q;
  try{
   const t=opts[draft.index];
   return !q||q.ohms!==number('rtOhms')||q.samePins!==draft.samePins||t.ids.length!==q.ids.length||t.ids.some(id=>!q.ids.includes(id));
  }catch(_){return true}
 }
 function calculate(save=false){
  if(!ctx||!$('rtPanel')||read().result!==ctx.r)return false;
  clearTimeout(timer);
  const {opts,draft,r}=ctx,{env}=read(),out=$('rtResult');
  try{
   $('rtOhms').removeAttribute('aria-invalid');
   if(!save&&!draft.value.trim()){out.textContent='';return false}
   const spec={ids:opts[draft.index].ids,ohms:number('rtOhms'),samePins:draft.samePins};
   const q=R.compare(r.analysis.circuit,r.preflight,env,spec);
   if(save){
    change({...env,resistorTrial:spec});
    $('rtResult')?.scrollIntoView({block:'nearest'});return true;
   }
   out.innerHTML=output(q,!pending());
  }catch(e){
   $('rtOhms').setAttribute('aria-invalid','true');
   out.innerHTML='<p class="rt-over">'+h(e.message)+'</p>';
   if(save){$('rtPanel').open=true;$('rtOhms').focus()}
  }
  return false;
 }
 function act(a){
  if(!ctx||!$('rtPanel'))return false;
  if(a==='plLossRTSave'){calculate(true);return true}
  if(a==='plLossRTDouble'){
   $('rtOhms').value=String(Number((ctx.opts[ctx.draft.index].ohms*2).toPrecision(14)));
   edit();calculate();return true;
  }
  if(a==='plLossRTClear'){
   const next={...read().env};delete next.resistorTrial;change(next);return true;
  }
  return false;
 }
 function edit(){
  if(!ctx||!$('rtPanel'))return;
  const {draft}=ctx,ref=ctx;
  draft.index=Number($('rtTarget').value);draft.value=$('rtOhms').value;draft.samePins=!!$('rtHold')?.checked;
  const ids=ctx.opts[draft.index].ids;
  $('rtIds').hidden=ids.length<2;$('rtIds').textContent='试改位号　'+ids.join('、');
  clearTimeout(timer);$('rtResult').textContent='';
  timer=setTimeout(()=>{if(ctx===ref)calculate()},120);
 }
 document.addEventListener('input',e=>{if(e.target.matches('#rtPanel input,#rtPanel select'))edit()});
 document.addEventListener('keydown',e=>{
  if(e.target.id!=='rtOhms'||e.isComposing||e.repeat||e.key!=='Enter')return;
  e.preventDefault();calculate(true);
 });
 return {act,panel,pending,commit:()=>calculate(true)};
}
