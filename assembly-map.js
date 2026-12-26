'use strict';
// Coordinate-only overlay, in the editor's XY frame. Package names and silk
// outlines never determine which pad receives the red or black marker.
const AssemblyMap=(()=>{
 const h=s=>String(s??'').replace(/[<>&"']/g,c=>({'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;',"'":'&#39;'}[c]));
 const num=v=>+v.toFixed(3);
 function draw(map,p,side=1,zoom=false,focus=[],numbers=false,pattern='dots'){
  if(!map.ok)return '<div class="noMap"><b>按引脚定位</b><p>'+h(map.reason)+'</p><p>如需焊盘图，请用本机 CLI 打开含 PCB 的 .eprj3 工程。</p></div>';
  const pair=ProbeMap.locate(map,p),front=side===1,items=new Map(map.parts.map(t=>[t.id,[]]));
  const visible=t=>t.layer===side||t.layer===12;
  const group=pair&&zoom?[pair.red,pair.black]:map.pads;
  const xs=group.map(t=>t.x),ys=group.map(t=>t.y);
  const left=Math.min(...xs),right=Math.max(...xs),top=Math.max(...ys),bottom=Math.min(...ys);
  const w=620,yh=398,scale=Math.min(508/Math.max(1,right-left),301/Math.max(1,top-bottom),zoom?2:1);
  const X=x=>num(w/2+(front?1:-1)*(x-(left+right)/2)*scale),Y=y=>num(yh/2-(y-(top+bottom)/2)*scale);
  const size=Math.max(2.5,Math.min(9,scale*31)),tiny=map.pads.length>190||scale<.095;
  const selected=new Set(pair?[pair.red.key,pair.black.key]:[]);
  const labels=[],back=[],pads=[],markers=[],known=new Set(focus);
  const full=pair?[pair.red,pair.black]:[];
  const bounds=(x,y)=>x>=-12&&x<=w+12&&y>=-12&&y<=yh+12;
  const drawLine=(a,b,cls)=>'<path d="M'+X(a.x)+' '+Y(a.y)+'L'+X(b.x)+' '+Y(b.y)+'" class="'+cls+'"/>';
  for(const pad of map.pads)items.get(pad.id).push(pad);
  for(const t of map.parts){
   const at=items.get(t.id),x=X(t.x),y=Y(t.y),isR=/^R\d/i.test(t.id);
   if(!bounds(x,y)||!at.some(visible))continue;
   const active=at.some(q=>selected.has(q.key)),suspect=known.has(t.id);
   if((!tiny||active||suspect)&&at.length===2&&at.every(visible)&&(!zoom||at.every(q=>bounds(X(q.x),Y(q.y))))){
    if(isR){
     back.push(drawLine(at[0],at[1],'lead'));
     const dx=at[0].x-at[1].x,dy=at[0].y-at[1].y;
     const len=Math.min(Math.hypot(dx,dy)*scale*.58,84);
     if(len>22)back.push('<rect x="'+num(x-len/2)+'" y="'+num(y-8.5)+'" rx="3" width="'+num(len)+'" height="17" transform="rotate('+num((front?-1:1)*Math.atan2(dy,dx)*180/Math.PI)+' '+x+' '+y+')" class="body '+(suspect?'suspect':'')+'"/>');
    }else{
     if(suspect)back.push(drawLine(at[0],at[1],'switchFocus'));
     back.push(drawLine(at[0],at[1],'pairLead'));
    }
   }
   if(tiny&&!active&&!suspect)continue;
   const inBody=isR&&at.length===2&&Math.abs(at[0].x-at[1].x)*scale>58;
   const yy=Math.min(yh-10,Math.max(14,y+(inBody?4:active?31:22)));
   if(!inBody&&at.some(v=>Math.abs(X(v.x)-x)<16&&Math.abs(Y(v.y)-yy)<11))continue;
   labels.push('<text x="'+x+'" y="'+num(yy)+'" class="ref '+(inBody?'inBody ':'')+(suspect?'attention':'')+'">'+h(t.id)+'</text>');
  }
  for(const [i,t] of map.pads.entries()){
   if(!visible(t))continue;
   const x=X(t.x),y=Y(t.y);if(!bounds(x,y))continue;
   const hole=t.layer===12;
   if(numbers&&!tiny&&/^J(?:P)?\d/i.test(t.id)&&[2,3].includes(items.get(t.id)?.length)&&y>=30)labels.push('<text x="'+x+'" y="'+(y-15)+'" class="ref pinNo">'+h(t.no)+'</text>');
   pads.push('<g class="pad" data-pad="'+i+'" transform="translate('+x+' '+y+')"><title>'+h(t.key+'  '+t.net+'  ('+t.x+', '+t.y+')')+'</title>'+
    '<circle r="'+num(size+1.8)+'" class="rim"/><circle r="'+num(size)+'" class="copper"/>'+
    (hole?'<circle r="'+num(size*.49)+'" class="hole"/>':'')+
    (t.no==='1'&&!tiny&&!selected.has(t.key)?'<path d="M-4 -12h8l-4 4Z" fill="#e1f8e8"/>':'')+'</g>');
  }
  full.forEach((t,i)=>{
   const x=X(t.x),y=Y(t.y);
   if(!visible(t))return;
   const d=x>w-85?-1:1,s=y<82?1:-1;
   const r=i?'black':'red';
   const dx=30*d,dy=35*s;
   markers.push('<g class="mark '+r+'" transform="translate('+x+' '+y+')">'+
    '<circle class="outer" r="15"/><circle class="inner" r="13"/><path d="M'+(d*9)+' '+(s*11)+'L'+dx+' '+dy+'"/>'+
    '<g transform="translate('+dx+' '+dy+')"><circle r="12"/><text y="5">'+(i?'−':'+')+'</text></g></g>');
  });
  return '<svg viewBox="0 0 620 398" role="img" aria-label="'+h((front?'顶面视角':'底面视角，已左右镜像')+(pair?'，红笔 '+pair.red.key+'，黑笔 '+pair.black.key:'')+(known.size?'，重点 '+[...known].join('、'):''))+'">'+
   '<defs><pattern id="'+h(pattern)+'" width="19" height="19" patternUnits="userSpaceOnUse"><circle cx="1" cy="1" r=".9" fill="#345458"/></pattern></defs><rect width="620" height="398" fill="url(#'+h(pattern)+')"/>'+
   '<path class="bracket" d="M14 30V14H30M590 14H606V30M606 368V384H590M30 384H14V368"/>'+
   back.join('')+pads.join('')+labels.join('')+markers.join('')+'</svg>';
 }

 // This view comes only from the netlist. No XY value is interpreted as
 // a physical pad, even when a pad map exists for the same board.
 function circuit(b,r,p){
  const T=AssemblyReport,ix=b.ix,cond=p?.condition??0;
  const node=n=>ix.net(n),high=node(r.from),low=node(r.ref);
  const available=r.points.filter(t=>t.condition===cond);
  const points=new Map(available.filter(t=>t.kind==='node').map(t=>[t.a,t]));
  const read=k=>k===p?.a?'hot':k===p?.b?'cold':!p&&r.choice.delta&&k===node(r.choice.delta.site)?'switched':'';
  const mark=k=>k===p?.a?'＋ '+p.red:k===p?.b?'− '+p.black:'';
  const name=k=>k===high?r.from:k===low?r.ref:points.get(k)?.from||ix.names.get(k)?.[0]||k;
  const cut=(s,n=16)=>String(s).length>n?String(s).slice(0,n-1)+'…':s;
  if(r.boundary.series&&r.boundary.chosen.length<=6){
   const chain=r.boundary.chosen,dy=Math.min(96,376/chain.length),x=158;
   const height=dy*chain.length+85;
   let k=high;
   const nodes=[],wires=[],items=[];
   for(let j=0;j<=chain.length;j++){
    const t=points.get(k),y=50+j*dy,voltage=t?T.range(r.normal.display[t.index],'mV',1):k===high?r.limits.sourceV+' V':'0 V';
    const key=mark(k),accent=read(k);
    const click=t?' data-pick="'+t.index+'"':'';
    nodes.push('<g class="node '+accent+'"'+click+'><title>'+h(name(k)+(t?'　'+t.red+' 对 '+t.black:''))+'</title>'+
      '<rect x="8" y="'+(y-15)+'" width="604" height="30" class="hit"/><circle cx="'+x+'" cy="'+y+'" r="'+(key?10:6)+'"/><text x="'+(x+24)+'" y="'+(y+6)+'">'+h(cut(name(k)))+'</text>'+
      '<text x="600" y="'+(y+6)+'" text-anchor="end" class="v">'+h(voltage)+'</text>'+
      (key?'<text x="'+(x-21)+'" y="'+(y+6)+'" text-anchor="end">'+h(cut(key,11))+'</text>':'')+'</g>');
    if(j===chain.length)break;
    const z=chain[j],edge=r.resistors.find(e=>e.id===z.id),targ=available.find(t=>t.key===cond+'/drop:'+z.id);
    const ymid=y+dy/2;
    wires.push('<path class="wire" d="M'+x+' '+y+'v'+dy+'"/>');
    items.push('<g class="res'+(r.sameParts.includes(z.id)?' focus':'')+'"'+(targ?' data-pick="'+targ.index+'"':'')+'>'+
     '<rect x="'+(x-13)+'" y="'+(ymid-16)+'" width="264" height="32" class="hit"/><rect x="'+(x-10)+'" y="'+(ymid-17)+'" width="20" height="34" rx="2"/><text x="'+(x+25)+'" y="'+(ymid+5)+'">'+h(z.id+'　'+T.ohm(z.ohm))+'</text></g>');
    k=edge.a===k?edge.b:edge.a;
   }
   return '<svg viewBox="0 0 620 '+height+'" class="chain" role="img" aria-label="网表固定电阻路径与预计表显"><text x="20" y="20" class="sub">按图连接</text><text x="600" y="20" text-anchor="end" class="sub">各节点对 '+h(cut(r.ref,12))+' 的预计表显</text>'+wires.join('')+items.join('')+nodes.join('')+'</svg>';
  }
  const pin=(e,num)=>{
   const t=ix.parts.get(e.id).pins[num],k=node(t.net);
   return '<div class="'+read(k)+'"><b>'+h(t.net)+'</b><small>'+h(e.id+'.'+t.no)+(mark(k)?' · '+h(mark(k)):'')+'</small></div>';
  };
  const rank=e=>Number(!read(e.a)&&!read(e.b));
  return '<div class="links"><div class="row"><small>网表端点</small><small>实线仅表示器件两端</small></div>'+
   r.resistors.slice().sort((a,b)=>rank(a)-rank(b)).map(e=>{
    const t=available.find(z=>z.point==='drop:'+e.id);
    return '<div class="branch">'+pin(e,0)+'<div class="branchR '+(r.sameParts.includes(e.id)?'focus':'')+'"'+(t?' data-pick="'+t.index+'"':'')+'><b>'+h(e.id)+'</b><small>'+h(T.ohm(e.ohm))+'</small></div>'+pin(e,1)+'</div>';
   }).join('')+'</div>';
 }
 return {draw,circuit};
})();
