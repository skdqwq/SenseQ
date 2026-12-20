'use strict';
function ProjectUI(api){
 const {$,h,short,btn,card,tag,text,actions,rows,more,option,download,read}=api;
 const states=new WeakMap();
 function enabled(){const {result}=read();return result.analysis.circuit.format==='JLCEDA'&&!result.mux}
 function notice(){
  const {item,mode}=read(),p=item.project;
  return '<div class="pf-note">'+(mode==='connections'?'':btn('tab','查找引脚与网络','','connections'))+
   '<div><b>'+h(p.name)+' · '+p.pages.length+' 页 · 基础装配</b>　'+
   (p.variant?'未应用装配变体。':'')+h(ProjectFiles.notes(p).slice(1).join(' '))+'</div></div>';
 }
 const point=(ref,no)=>JSON.stringify([ref,String(no)]);
 function state(){
  const {item,result}=read();
  const prior=states.get(item);
  if(prior?.result===result)return prior;
  const circuit=result.analysis.circuit,all=[],byNet=new Map(),byPart=new Map(),where=new Map();
  for(const [i,page] of (item.project?.pages||[]).entries()){
   for(const part of page.parts)for(const pin of part.pins)where.set(point(part.ref,pin.no),{i,x:pin.x,y:pin.y,page:page.name});
  }
  for(const part of circuit.parts){
   const list=[];byPart.set(part.id,list);
   for(const t of part.pins){
    const key=part.id+'.'+t.no,net=t.net||'',loc=where.get(point(part.id,t.no));
    const pin={index:all.length,ref:part.id,key,no:t.no,name:t.name||'',net,part,loc};
    pin.search=[key,part.id,t.no,t.name,net,part.value,part.mpn,part.sku,loc?.page].join(' ').toUpperCase();
    all.push(pin);list.push(pin);
    if(!net)continue;
    if(!byNet.has(net))byNet.set(net,[]);byNet.get(net).push(pin);
   }
  }
  const pf=result.preflight;
  const first=prior?.pin?.key||pf?.powerOffPaths?.[0]?.pin||pf?.dividers?.[0]?.pin||result.power.pads[0]?.key;
  const pin=all.find(t=>t.key===first)||all.find(t=>t.net&&byNet.get(t.net).length>1)||all[0];
  const v={result,item,all,byNet,byPart,pin,page:pin?.loc?.i||0,zoom:false,query:'',filter:'all',offset:Math.floor((pin?.index||0)/8)*8,groupOffset:0};
  states.set(item,v);return v;
 }
 function results(s){
  const terms=s.query.trim().toUpperCase().split(/\s+/),n=8;
  const matches=s.all.filter(t=>{
   if(s.filter==='ref'||s.filter==='net')return (s.filter==='ref'?t.ref:t.net).toUpperCase()===s.query.trim().toUpperCase();
   return (s.filter==='all'||(s.filter==='empty'?!t.net:t.net&&s.byNet.get(t.net).length===1))&&terms.every(term=>t.search.includes(term));
  });
  if(s.offset>=matches.length)s.offset=0;
  const exact=terms.length===1&&terms[0]?matches.findIndex(t=>t.key.toUpperCase()===terms[0]||t.name.toUpperCase()===terms[0]||t.ref.toUpperCase()===terms[0]):0;
  if(exact>0)matches.unshift(...matches.splice(exact,1));
  s.first=matches[0]?.index;
  const list=matches.slice(s.offset,s.offset+n);
  return '<div class="pf-count"><span aria-live="polite">'+(list.length?(s.offset+1)+'–'+(s.offset+list.length)+' / ':'')+matches.length+' 个引脚</span>'+
    (s.offset?btn('pfStep','上一组','',-n):'')+(matches.length>s.offset+n?btn('pfStep','下一组','',n):'')+'</div>'+
    '<div class="pf-results">'+list.map(t=>'<button data-act="pfPoint" data-key="'+t.index+'" aria-pressed="'+(s.pin===t)+'"><b>'+h(t.key)+'</b><span>'+short(t.name||'—',30)+'</span><small>'+short(t.net||'无网名',44)+'</small></button>').join('')+'</div>'+
    (!matches.length?text('无匹配。可输入位号、脚号、脚名、网名或型号。'):'');
 }
 function vector(s,peers){
  const {item,pin,page}=s,p=item.project;
  if(!p){
   if(item.map){
    const png=PinMap.display(item.map,[pin.key,...peers.filter(t=>t!==pin).map(t=>t.key)].slice(0,24),h,s.zoom?pin.key:'*',true);
    if(png)return '<div class="pf-map">'+png+'</div>'+actions(btn('pfZoom',s.zoom?'全页':'放大引脚'))+
      text('嘉立创原生截图，仅标出当前图页能定位的前 24 个端点。');
   }
   return '';
  }
  const sheet=p.pages[page],targets=peers.filter(t=>t.loc.i===page),here=pin.loc.i===page;
  if(!targets.length)return '';
  const pages=new Map();
  for(const t of peers)pages.set(t.loc.i,1+(pages.get(t.loc.i)||0));
  const links=[...pages].sort((a,b)=>a[0]-b[0]).map(([k,n])=>btn('pfPage',p.pages[k].name+' · '+n,k===page?'primary':'',k));
  const title=actions(...links,btn('pfZoom',s.zoom?'全页':'放大到端点'));
  if(sheet.segments.length>15000||sheet.parts.length>2000||s.all.length>18000)return title+text('图页较大，为避免卡顿仅列出连接端点。');
  let x1=Infinity,y1=Infinity,x2=-Infinity,y2=-Infinity;
  function include(x,y){x1=Math.min(x,x1);x2=Math.max(x,x2);y1=Math.min(y,y1);y2=Math.max(y,y2)}
  if(s.zoom){
   if(here)include(pin.loc.x,pin.loc.y);
   else for(const t of targets)include(t.loc.x,t.loc.y);
  }else{
   for(const part of sheet.parts)for(const q of part.pins)include(q.x,q.y);
   for(const l of sheet.segments){include(l.x1,l.y1);include(l.x2,l.y2)}
  }
  const sx=Math.max(s.zoom?215:90,(x2-x1+70)),sy=Math.max(s.zoom?135:72,(y2-y1+70));
  const scale=Math.max(sx/760,sy/440),w=760*scale,height=440*scale,x0=(x1+x2-w)/2,y0=(y1+y2+height)/2;
  const view=[x0,-y0,w,height].join(' '),size=12*scale;
  const line=l=>'M'+l.x1+' '+(-l.y1)+'L'+l.x2+' '+(-l.y2);
  const idle=[],active=[];
  for(const l of sheet.segments)(pin.net&&l.net===pin.net?active:idle).push(line(l));
  const bodies=[],labels=[],pads=[];
  for(const c of sheet.parts){
   let left=Infinity,right=-Infinity,top=-Infinity,bottom=Infinity;
   for(const q of c.pins){
    left=Math.min(left,q.x);right=Math.max(right,q.x);top=Math.max(top,q.y);bottom=Math.min(bottom,q.y);
    pads.push('<circle cx="'+q.x+'" cy="'+(-q.y)+'" r="'+(2.1*scale)+'"/>');
   }
   const cx=(left+right)/2,cy=-(top+bottom)/2;
   if(cx<x0-30*scale||cx>x0+w+30*scale||cy< -y0-30*scale||cy> -y0+height+30*scale)continue;
   if(c.pins.length>1){
    const dx=Math.max(3.8*scale,(right-left)*.34),dy=Math.max(3.8*scale,(top-bottom)*.34);
    bodies.push('<rect x="'+(cx-dx)+'" y="'+(cy-dy)+'" width="'+(2*dx)+'" height="'+(2*dy)+'" rx="'+(2.2*scale)+'"/>');
   }
   const lx=left===right?cx+10*scale:cx,ly=left===right?cy+size*.36:cy-(top===bottom?size*.82:-size*.36);
   labels.push('<text x="'+lx+'" y="'+ly+'" text-anchor="'+(left===right?'start':'middle')+'">'+short(c.ref,14)+'</text>');
  }
  const highlight=[...targets].sort((a,b)=>Number(a===pin)-Number(b===pin)).map(t=>{
   const x=t.loc.x,y=-t.loc.y;
   return '<g class="pf-dot" data-index="'+t.index+'" transform="translate('+x+' '+y+')"><title>'+h(t.key+' '+t.name+' '+t.net)+'</title>'+
    (t===pin?'<circle r="'+(12*scale)+'" fill="#ffdaa8" fill-opacity=".78" stroke="#d55b0a" stroke-width="'+(1.5*scale)+'"/>':'')+
    '<circle r="'+(5*scale)+'" fill="'+(t===pin?'#9a330a':'#e3751e')+'" stroke="#fff" stroke-width="'+(1.5*scale)+'"/></g>';
  }).join('');
  return title+'<div class="pf-map"><svg viewBox="'+view+'" role="img" aria-label="按图页坐标绘制的引脚与网络示意">'+
   '<path fill="none" stroke="#91b6ae" stroke-width="'+(1.7*scale)+'" d="'+idle.join(' ')+'"/>'+
   '<g fill="#eff5f4" stroke="#90a59f" stroke-width="'+(1.2*scale)+'">'+bodies.join('')+'</g>'+
   '<g fill="#667e77">'+pads.join('')+'</g>'+
   '<path fill="none" stroke="#cb5c14" stroke-width="'+(3.2*scale)+'" d="'+active.join(' ')+'"/>'+
   '<g fill="#304e49" stroke="white" stroke-width="'+(3.6*scale)+'" paint-order="stroke" font-size="'+size+'" font-weight="600">'+labels.join('')+'</g>'+highlight+
   '</svg></div>'+text('图页 '+h(sheet.name)+' · 连接示意。橙线为所选网络，圆点为端点，圆环为当前引脚。器件外形已简化，线段交叉不代表导通。');
 }

 function detail(s){
  const t=s.pin;
  if(!t)return text('当前网表没有可定位的引脚。');
  if(s.first==null)return text('没有符合条件的引脚。请修改搜索词或筛选范围。');
  const peers=t.net?s.byNet.get(t.net):[t],page=t.loc?.page;
  const endpoints=peers.slice(s.groupOffset,s.groupOffset+24);
  const multi=new Set(peers.map(q=>q.loc?.i)).size;
  const partLabel=t=>[t.part.value,t.part.mpn,t.part.sku].filter((x,i,a)=>x&&a.findIndex(v=>String(v).toUpperCase()===String(x).toUpperCase())===i).join(' · ')||'—';
  return '<div class="pf-head"><small>'+h([page,t.key,t.name].filter(Boolean).join(' · '))+'</small>'+
    '<h3>'+h(t.net||'当前引脚没有网络')+'</h3><p>'+short(partLabel(t),120)+'</p></div>'+
    actions(btn('pfRef','查看 '+t.ref+' 的 '+s.byPart.get(t.ref).length+' 个引脚'),t.net?btn('pfNet','只看这个网络'):'')+
    vector(s,peers)+
    (t.net?'<h3>同网端点 · '+peers.length+(multi>1?' 个，跨 '+multi+' 页':' 个')+'</h3>'+
      (peers.length===1?text('这个网络只找到一个端点。请核对是否为预留信号、连接器或漏接。'):'')+
      rows(['位号.脚号','脚名','器件与标注',...(page?['图页']:[])],endpoints.map(q=>[
        btn('pfPeer',q.key,t===q?'primary':'',q.index),short(q.name||'—',42),short(partLabel(q),80)+(q.part.dnp?' '+tag('ask','未装'):''),
        ...(page?[short(q.loc.page,30)]:[])
      ]))+(peers.length>24?actions(s.groupOffset?btn('pfPageSet','上一组','',-24):'',s.groupOffset+24<peers.length?btn('pfPageSet','下一组','',24):''):''):
     text('引脚未分配网络。请确认这是有意悬空、无连接标注，还是尚未完成连线。没有网名的引脚不会合并成一条网络。'))+
    text('同网只表示逻辑连接，不确定实际电位、PCB 导通或器件内部状态。');
 }
 function draw(){
  const s=state(),count=s.all.filter(q=>!q.net).length,single=[...s.byNet.values()].filter(g=>g.length===1).length;
  const title=s.item.project?'按图页查线':s.item.map?'按原图查线':'按网表查线';
  return card(title,text(s.all.length+' 个引脚 · '+s.byNet.size+' 个网络 · '+count+' 个无网名引脚 · '+single+' 个单端网络')+
   '<div class="pf-grid"><div><label>定位引脚<input type="search" id="pfQuery" maxlength="160" autocomplete="off" placeholder="位号、脚名、网络或型号" value="'+h(s.query)+'"></label>'+
   '<label>筛选范围<select id="pfFilter">'+[['all','全部引脚'],['empty','没有网络的引脚'],['single','仅一个端点的网络'],['ref','精确位号'],['net','精确网名']].map(([k,name])=>option(k,name,s.filter)).join('')+'</select></label>'+
   '<div id="pfResults">'+results(s)+'</div></div><div id="pfDetail" tabindex="-1">'+detail(s)+'</div></div>',
   actions(btn('tab','返回排查清单','','plan')));
 }
 function focus(s,n,move=false){
  if(!s.all[n])return;
  s.pin=s.all[n];s.page=s.pin.loc?.i||0;s.groupOffset=0;
  $('pfResults').innerHTML=results(s);$('pfDetail').innerHTML=detail(s);
  if(move&&window.innerWidth<760)$('pfDetail').scrollIntoView({block:'start'});
 }
 function act(a,key){
  if(!enabled()||read().mode!=='connections')return;
  const s=state();
  if(a==='pfPoint'||a==='pfPeer')return focus(s,+key,true);
  if(a==='pfZoom')s.zoom=!s.zoom;
  if(a==='pfPage')s.page=+key;
  if(a==='pfPageSet')s.groupOffset=Math.max(0,s.groupOffset+Number(key));
  if(a==='pfStep'){s.offset=Math.max(0,s.offset+Number(key));$('pfResults').innerHTML=results(s);return}
  if(a==='pfRef'||a==='pfNet'){
   s.query=$('pfQuery').value=a==='pfNet'?s.pin.net:s.pin.ref;
   s.offset=0;
   s.filter=$('pfFilter').value=a==='pfNet'?'net':'ref';
   $('pfResults').innerHTML=results(s);
   $('pfQuery').focus();$('pfQuery').select();return;
  }
  $('pfDetail').innerHTML=detail(s);
 }
 function search(e){
  const s=state();s.query=$('pfQuery').value;s.offset=0;
  s.filter=$('pfFilter').value;
  $('pfResults').innerHTML=results(s);focus(s,s.first);
  if(s.first==null)$('pfDetail').innerHTML=text('没有符合条件的引脚。请修改搜索词或筛选范围。');
 }
 document.addEventListener('input',e=>{if(e.target.id==='pfQuery')search(e)});
 document.addEventListener('change',e=>{if(e.target.id==='pfFilter')search(e)});
 document.addEventListener('keydown',e=>{if(e.target.id==='pfQuery'&&e.key==='Enter'&&!e.isComposing){const s=state();focus(s,s.first,true)}});
 document.addEventListener('click',e=>{const el=e.target.closest('#pfDetail .pf-dot');if(el)focus(state(),+el.dataset.index)});
 function locate(key){
  if(!enabled())throw Error('该输入没有嘉立创引脚记录');
  const s=state(),matches=s.all.filter(t=>t.key===key);
  if(matches.length!==1)throw Error('没有唯一匹配的引脚 '+key);
  s.pin=matches[0];s.page=s.pin.loc?.i||0;s.zoom=false;
  s.query=key;s.offset=s.groupOffset=0;s.filter='all';
 }
 return {draw,notice,act,enabled,locate};
}
