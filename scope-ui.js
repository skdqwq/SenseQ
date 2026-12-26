'use strict';
// Each SVG owns its time axis. An open gallery, the main capture and a
// before/after comparison can be visible together. Do not retain old pages.
function ScopeUI(num){
 const plots=new WeakMap();
 let serial=0,queued=false;
 const fmt=(v,dec=4)=>Number.isFinite(v)?String(+v.toFixed(dec)):'—';
 const sig=(v,k=7)=>Number.isFinite(v)?String(+v.toPrecision(k)):'—';
 const aligned=(a,b)=>!!b&&Math.abs(b.duration-a.duration)<=a.duration*1e-9;
 function scale(a,b){
  const low=Math.min(0,a.floor,b?.floor??0),high=Math.max(0,a.peak,b?.peak??0);
  const delta=high-low,raw=delta>1e-24&&Number.isFinite(delta)?delta/4:.25;
  const m=10**Math.floor(Math.log10(raw));
  const step=([1,2,2.5,5,10].find(x=>m*x>=raw)||10)*m;
  const lo=Math.max(-8,Math.floor(low/step)),hi=Math.min(8,Math.ceil(high/step));
  const div=Math.max(Math.abs(low),Math.abs(high))>=10000?1000:1;
  return {lo,hi:Math.max(lo+1,hi),step,div};
 }
 function render(a,comparison,mode='plan'){
  const b=aligned(a,comparison)?comparison:null,ref=++serial;
  const {lo,hi,step,div}=scale(a,b),amps=div===1?'µA':'mA';
  const compact=mode==='plan',detail=mode==='detail';
  const lead=b||mode==='before'?'前段':mode==='after'?'后段':'原始';
  const peak=t=>num(t.peak/div,5)+' '+amps;
  const head='<div class="osc-head"><span>'+(compact||detail||b?'':lead+' · ')+'电流 / '+amps+'</span><span>'+
    (b?'前段峰值 <b>'+peak(a)+'</b>　后段 <b>'+peak(b)+'</b>':'峰值 <b>'+peak(a)+'</b>')+'</span></div>';
  const total=Number.isFinite(a.count)?'　·　'+a.count+' 个高电流段':'';
  const legend='<span><i></i>'+lead+'记录'+(b?'　<i class="osc-ref"></i>后段记录':total)+'</span>'+
   '<span class="osc-tip">'+(compact?'移动查看读数':'移动或轻触读数'+(a.bouts?.length?' · ↑ ↓ 跳到高电流段':''))+'</span>';
  const n=a.bucket.length;
  const chart={a,b,n,lead,compact,detail,legend,lo,hi,step,div};
  const shortcuts=a.bouts?.length?'，上下键切换前 '+a.bouts.length+' 个高电流段':'';
  const svg='<svg class="pl-svg osc-chart" data-scope="'+ref+'" tabindex="0" role="slider" aria-valuemin="0" aria-valuemax="'+(n-1)+'" aria-valuenow="0" aria-label="'+
    (b?'前后电流包络':lead+'电流包络')+'，左右键查看时段'+shortcuts+'"></svg>';
  queueMicrotask(()=>{
   const el=document.querySelector('.osc-chart[data-scope="'+ref+'"]');
   if(el){plots.set(el,chart);draw(el)}
  });
  return '<div class="pl-visual osc '+(compact?'osc-small':'osc-wide')+(b?' osc-compared':'')+'" data-wave="'+mode+'">'+head+svg+'<div class="pl-cap">'+legend+'</div></div>';
 }
 function pair(a,b){
  if(!aligned(a,b))return '<div class="osc-split">'+render(a,null,'before')+render(b,null,'after')+
   '</div><p class="osc-help">两段时长不同，各用自己的时间轴和电流刻度。只按各自窗口读数。</p>';
  return render(a,b,'pair')+'<p class="osc-help">按各自起点对齐。光标显示每个时段内的电流范围，不能证明两个事件同步。'+
   (a.bucket.length===b.bucket.length?'':'两段时间格宽度不同，分别标出读数区间。')+'</p>';
 }
 function draw(svg){
  const chart=plots.get(svg);if(!chart)return;
  const {a,b,lo,hi,step,div,n,detail,compact}=chart;
  const width=Math.max(355,Math.min(1300,Math.round(svg.getBoundingClientRect().width)));
  if(width===chart.width)return;
  const left=width<430?44:52,right=width-20,top=22,height=compact||width<500?191:242,bottom=height-32;
  const slot=(right-left)/n;
  const x=t=>left+t/a.duration*(right-left),y=u=>bottom-(u/step-lo)/(hi-lo)*(bottom-top);
  const wave=(r,color)=>{
   // A wide time bucket may straddle a transition. Show the range as
   // a band, never a plateau at its maximum for that entire interval.
   const pitch=(right-left)/r.bucket.length;
   let band='',line='';
   for(let i=0;i<r.bucket.length;i++){
    const v=r.bucket[i],x0=fmt(left+pitch*i,2),x1=fmt(left+pitch*(i+1),2);
    const bottom=fmt(y(v.min),2),top=fmt(y(v.max),2);
    if(pitch>=4&&v.max!==v.min){
     band+='M'+x0+' '+bottom+'V'+top+'H'+x1+'V'+bottom+'Z';
     line+='M'+x0+' '+top+'H'+x1+'M'+x0+' '+bottom+'H'+x1;
    }else{
     const prev=r.bucket[i-1];
     line+=(i&&(pitch<4||prev.max===prev.min)?'V':'M'+x0+' ')+bottom+'V'+top+'H'+x1;
    }
   }
   return (band?'<path class="osc-band" d="'+band+'" fill="'+color+'" opacity=".25"/>':'')+
    '<path class="osc-signal'+(r===b?' osc-alt':'')+'" d="'+line+'" stroke="'+color+'" stroke-width="1.75" fill="none" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>';
  };
  const [factor,unit]=a.duration>=1?[1,'s']:a.duration>=.001?[1e3,'ms']:a.duration>=.000001?[1e6,'µs']:[1e9,'ns'];
  let lines='',labels='';
  const marks=width<470?2:4;
  for(let j=0;j<=20;j++){
   const pos=left+(right-left)*j/20;
   lines+='<path d="M'+pos+' '+top+'V'+bottom+'" stroke="'+(j%5===0?'#40516a':'#28384e')+'"/>';
   if(j%(20/marks)===0)labels+='<text text-anchor="'+(j===20?'end':'middle')+'" x="'+pos+'" y="'+(bottom+20)+'">'+sig(j*a.duration/20*factor,5)+(j===20?' '+unit:'')+'</text>';
  }
  for(let k=lo;k<=hi;k++){
   const pos=y(k*step),label=sig(k*step/div,5);
   lines+='<path d="M'+left+' '+pos+'H'+right+'" stroke="#40516a"/>';
   labels+='<text x="'+(left-8)+'" y="'+(pos+4)+'" text-anchor="end"'+(label.length*7>left-12?' textLength="'+(left-12)+'" lengthAdjust="spacingAndGlyphs"':'')+'>'+label+'</text>';
  }
  let notes='',windowShade='';
  if(detail&&a.windows?.top?.length){
   const from=x(a.windows.top[0].from),to=Math.min(right,x(a.windows.top[0].from+a.windows.width));
   const mid=(from+to)/2;
   windowShade='<rect x="'+from+'" y="'+top+'" width="'+Math.max(1.5,to-from)+'" height="'+(bottom-top)+'" fill="#ffbe6b" opacity=".22"/>'+
    '<path d="M'+mid+' '+(top-3)+'l-5 -8h10Z" fill="#ffbe6b"/>';
  }
  if(detail&&Number.isFinite(a.threshold)&&a.threshold>=lo*step&&a.threshold<=hi*step){
   notes+='<path class="osc-threshold" d="M'+left+' '+y(a.threshold)+'H'+right+'" stroke="#ffc377" stroke-width="1.2" stroke-dasharray="6 5"/>';
  }
  if(compact&&a.regular&&a.bouts?.length>1){
   const from=x(a.bouts[0].at),to=x(a.bouts[1].at),label=sig(a.period*factor,5)+' '+unit;
   if(to-from>Math.max(48,label.length*7+15))notes+='<g class="osc-timing" fill="#ffd096"><path stroke="#f6c37a" d="M'+from+' 41H'+to+'" stroke-dasharray="3 3"/>'+
    '<path d="M'+from+' 41l7-3v6zM'+to+' 41l-7-3v6z"/><text x="'+((from+to)/2)+'" y="33" text-anchor="middle">'+label+'</text></g>';
  }
  Object.assign(chart,{left,slot,y,width,factor,unit});
  svg.setAttribute('viewBox','0 0 '+width+' '+height);
  svg.innerHTML='<g class="osc-grid" fill="#c2cedd">'+lines+labels+'</g>'+windowShade+wave(a,'#65e0d0')+
   (b?wave(b,'#ffc377'):'')+notes+
   '<g class="osc-cursor" visibility="hidden"><line y1="'+top+'" y2="'+bottom+'" stroke="#f9fafb" stroke-dasharray="3 2"/>'+
   '<circle r="4.5" fill="#e3ffff" stroke="#18314b" stroke-width="1.5"/>'+(b?'<circle r="3" fill="#ffb55c" stroke="#18314b"/>':'')+'</g>';
  if(chart.selected)show(svg,+svg.getAttribute('aria-valuenow'));
 }
 function show(svg,index){
  const chart=plots.get(svg);if(!chart)return;
  const toast=document.getElementById('toast');
  if(toast&&!toast.hidden)toast.hidden=true;
  const {a,b,lead,n,left,slot,y,unit,factor}=chart,i=Math.max(0,Math.min(n-1,index)),v=a.bucket[i];
  const when=(r,k)=>sig(k*r.duration*factor/r.bucket.length)+' – '+sig((k+1)*r.duration*factor/r.bucket.length)+' '+unit;
  const amps=t=>sig(t.min)+(t.min===t.max?'':' – '+sig(t.max))+' µA';
  const marker=svg.querySelector('.osc-cursor');
  marker.setAttribute('transform','translate('+(left+(i+.5)*slot)+' 0)');
  marker.querySelector('circle').setAttribute('cy',y(v.max));
  marker.setAttribute('visibility','visible');chart.selected=true;
  let html='<span>'+when(a,i)+'</span><b>'+lead+' '+amps(v)+'</b>';
  let label=when(a,i)+'，'+lead+'电流 '+amps(v);
  if(b){
   // Report the second bucket covering the first one's midpoint. If sample
   // counts differ, show both independent ranges, never a pointwise delta.
   const j=Math.min(b.bucket.length-1,Math.floor((i+.5)*b.bucket.length/n)),t=b.bucket[j];
   const time=b.bucket.length===n?'':when(b,j)+' ';
   marker.querySelector('circle:last-child').setAttribute('cy',y(t.max));
   html+=(time?'<span>'+time+'</span>':'')+'<b class="osc-second">后段 '+amps(t)+'</b>';
   label+='，'+time+'后段电流 '+amps(t);
  }
  svg.setAttribute('aria-valuenow',i);svg.setAttribute('aria-valuetext',label);
  svg.nextElementSibling.innerHTML=html;
 }
 function clear(svg){
  const chart=plots.get(svg);if(!chart)return;
  chart.selected=false;
  svg.querySelector('.osc-cursor').setAttribute('visibility','hidden');
  svg.nextElementSibling.innerHTML=chart.legend;
 }
 function point(e){
  const svg=e.target.closest?.('.osc-chart'),chart=plots.get(svg);
  if(!chart)return;
  const matrix=svg.getScreenCTM();if(!matrix||!matrix.a)return;
  const p=new DOMPoint(e.clientX,e.clientY).matrixTransform(matrix.inverse());
  show(svg,Math.floor((p.x-chart.left)/chart.slot));
 }
 window.addEventListener('resize',()=>{
  if(!queued){queued=true;requestAnimationFrame(()=>{queued=false;document.querySelectorAll('.osc-chart').forEach(draw)})}
 });
 document.addEventListener('pointermove',point,{passive:true});
 document.addEventListener('pointerdown',point,{passive:true});
 document.addEventListener('pointerout',e=>{
  const svg=e.target.closest?.('.osc-chart');
  if(svg&&e.pointerType!=='touch'&&!svg.contains(e.relatedTarget)&&document.activeElement!==svg)clear(svg);
 });
 document.addEventListener('focusout',e=>{if(e.target.matches?.('.osc-chart'))clear(e.target)});
 document.addEventListener('keydown',e=>{
  const svg=e.target,chart=plots.get(svg);if(!chart)return;
  const i=+svg.getAttribute('aria-valuenow'),{a,n}=chart;
  const steps={ArrowLeft:i-1,ArrowRight:i+1,Home:0,End:n-1,PageUp:i+10,PageDown:i-10};
  if(e.key==='Escape'){clear(svg);return}
  if(e.key==='ArrowUp'||e.key==='ArrowDown'){
   const ix=(a.bouts||[]).map(r=>Math.max(0,Math.min(n-1,Math.floor(r.at*n/a.duration))));
   const next=e.key==='ArrowUp'?ix.find(t=>t>i)??ix[0]:ix.filter(t=>t<i).at(-1)??ix.at(-1);
   e.preventDefault();if(next!=null)show(svg,next);return;
  }
  if(Object.hasOwn(steps,e.key)){e.preventDefault();show(svg,steps[e.key])}
 });
 return {render,pair};
}
