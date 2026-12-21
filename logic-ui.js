'use strict';
function LogicUI({$,h,u,num,UA,text,card,box,btn,pick,rows,more,field,actions,number,download,showDialog}){
 const seconds=v=>u(v,'s',7);
 const labels=[['alone','仅一路有效','#2775a6'],['shared','多路同时有效','#127664'],['outside','全部无效','#b55a16'],
   ['edge','边沿附近','#9271ab'],['unknown','未知电平','#718486'],['gap','采样空缺','#a5403d']];
 function draw(w,s,offset){
   const height=156+30*s.channels.length,start=76,end=690,wd=end-start;
   const max=Math.max(1,w.peak),min=Math.min(0,w.floor),scale=(max-min)||1;
   const x=v=>start+wd*v/w.duration,y=v=>22+76*(max-v)/scale;
   const tick=(a,b,name,align='end',color='#3c5e61')=>'<text x="'+a+'" y="'+b+'" text-anchor="'+align+'" font-size="12" fill="'+color+'">'+h(name)+'</text>';
   const out=['<svg class="sq-timing" viewBox="0 0 735 '+height+'" role="img" aria-label="同一时间轴上的电流包络与各引脚有效区间">'];
   if(s.outside){
     const x0=x(s.outside.from),width=Math.max(4,x(s.outside.to)-x0);
     out.push('<rect x="'+x0+'" y="10" width="'+width+'" height="'+(height-48)+'" fill="#fbe1bd"/>');
   }
   for(let j=0;j<=4;j++){
     const dx=start+wd*j/4;
     out.push('<path d="M'+dx+' 12V'+(height-33)+'" stroke="#dde8e5"/>',tick(dx,height-12,num(offset+w.duration*j/4,6),'middle'));
   }
   out.push(tick(65,27,num(max,1)),tick(65,67,'µA'),tick(65,101,num(min,1)));
   const pitch=wd/w.bucket.length;
   let path='';
   for(const [j,p] of w.bucket.entries()){
    const top=y(p.max),bottom=y(p.min);
    path+='M'+(start+(j+.5)*pitch).toFixed(2)+' '+top.toFixed(2)+'v'+Math.max(1.7,bottom-top).toFixed(2);
   }
   out.push('<path stroke="#11675b" stroke-width="'+Math.max(1.2,pitch+.12)+'" d="'+path+'"/>');
   for(const [j,c] of s.channels.entries()){
     const ty=117+j*30;
     out.push(tick(65,ty+13,c.channel),'<rect x="'+start+'" y="'+ty+'" width="'+wd+'" height="17" rx="3" fill="#dee9e5" opacity=".65"/>');
     const step=wd/c.band.length;
     for(let p=0;p<c.band.length;){
       const state=c.band[p];let k=p+1;
       while(k<c.band.length&&c.band[k]===state)k++;
       if(state!=='0')out.push('<rect x="'+(start+p*step)+'" y="'+ty+'" width="'+Math.max(1,(k-p)*step)+'" height="17" rx="1" fill="'+(state==='1'?'#18775e':state==='~'?'#6fb29e':'#8a7b98')+'"/>');
       p=k;
     }
   }
   return out.join('')+'</svg>';
 }
 function form(log,c){
   const ep=SyncTrace.endpoints(c),s=log.sync;
   const keys=[...ep.pins].filter(([,net])=>!!net);
   const list=keys.sort(([a],[b])=>Number(/^(?:TP|JP|J)\d+/i.test(b))-Number(/^(?:TP|JP|J)\d+/i.test(a))||a.localeCompare(b)).slice(0,900);
   const selectors=SyncTrace.available(log.info.digitalMask).map(d=>{
    const m=s?.mapping.find(t=>t.channel===d);
    return '<div class="sq-wire"><b>'+d+'</b><label>测点<input id="sqPin'+d+'" list="sqPinList" placeholder="留空跳过" value="'+h(m?.pin||'')+'"></label>'+
      pick('sqPol'+d,'有效电平',[['','请选择'],['low','低有效'],['high','高有效']],m?.active||'')+'</div>';
   });
   return more('指定数字通道与测点',
     text('按实际接线输入位号.引脚号，例如 JP1.2。未用通道留空。仅分析前段 CSV。'+(keys.length>900?'下拉只列部分测点，可手录其余编号。':''))+
     '<datalist id="sqPinList">'+list.map(([pin,net])=>'<option value="'+h(pin)+'" label="'+h(net)+'"></option>').join('')+'</datalist>'+
     '<div class="sq-wires">'+selectors.join('')+'</div>'+
     '<div class="sq-guard">'+field('sqGuardUS','边沿两侧各留 (µs)',s&&!s.stats.auto?s.stats.edgeUS:'','自动 · 一个采样间隔')+'</div>'+
     (log.synthetic?text('合成演练，只用于比较假设。'):'<label class="tick"><input type="checkbox" id="sqWiring"> 已核对本板测点、有效电平、参考端和同步时钟</label>')+
     actions(btn('waveWire','按接线重算','primary')),!s);
 }
 function view(log,c){
  if(!log?.info?.digitalMask)return '';
  const s=SyncTrace.check(log,c),w=log.report;
  const title='控制信号与额外耗电';
  if(!s)return card(title,log.series?form(log,c):text('原始记录包含数字通道。请重新导入原始 CSV，指定本板接线。'));
  const a=SyncTrace.describe(log),z=s.stats,b=SyncTrace.totals(z);
  const key=z.extraKnown?'q':'seconds',total=Object.values(b).reduce((x,row)=>x+row[key],0);
  const parts=labels.filter(([k])=>b[k].seconds>0);
  const summary=parts.map(([k,name,color])=>'<div><span><i style="background:'+color+'"></i>'+name+'</span><strong>'+
    (z.extraKnown?UA(b[k].q/w.duration):seconds(b[k].seconds))+'</strong></div>').join('');
  const band=total>0?'<div class="sq-stack">'+parts.map(([k,n,color])=>'<div title="'+n+'" style="width:'+100*b[k][key]/total+'%;background:'+color+'"></div>').join('')+'</div>':'';
  const logic=rows(['通道','实接点 / 网络','有效电平','整窗数','独立积分'],s.mapping.map((m,i)=>{
    const ch=z.channels[i];
    return [m.channel,h(m.pin)+' / '+h(m.net),m.active==='low'?'低':'高',ch.count+(ch.partial?'（含 '+ch.partial+' 个边界）':''),u(ch.signed,'µC',4)];
  }));
  const details=rows(['互斥区间','时长','带符号积分','额外电量'],labels.map(([k,label])=>[label,seconds(b[k].seconds),u(b[k].signed,'µC',5),z.extraKnown?u(b[k].q,'µC',5):'—']));
  const states=rows(['同时有效的通道','时长','折合额外电流'],z.states.map(q=>[SyncTrace.available(q.mask).join(' + ')||'无',seconds(q.seconds),z.extraKnown?UA(q.q/w.duration):'—']));
  const controls=actions(btn('wavePins','回到原理图','primary'),...(log.series?[btn('waveGates','导出整窗 CSV')]:[]),
    ...(log.series&&z.outside?[btn('waveOutside','放大窗口外片段')]:[]),btn('waveUnwire','移除接线','linkbtn'));
  return card(title,'<div id="sqSync">'+text('<b>'+h(a.title)+'</b>　'+(a.reason?h(a.reason):a.time?'先看 '+h(a.time)+'。':'')+
    (log.synthetic?'合成演练。':'')+'各类按整段时长折算，同一段电量只算一次。')+
    draw(w,z,log.window?.from||0)+text('横轴为原文件秒数。深绿为信号有效，浅绿为栏内切换，紫灰为未知。'+(z.outside?'橙色标出所有信号无效时额外电量最大的一段。':''))+
    band+'<div class="sq-key">'+summary+'</div>'+logic+controls+
    (z.extraKnown?text(h(a.sweep)):'')+text(h(a.test)+' 两路重叠时不分摊给单路。每个通道的整窗积分包含基线与边沿，不能相加。')+
    (w.kind==='review'||w.edge?box('采样存在质量告警，先复核仪表与窗口条件。','ask'):'')+
    more('分区明细与计量边界',details+states+
      text('每个信号变化处和首尾各留 ±'+u(z.edgeUS,'µs',5)+'。采样空缺、未知电平和边沿优先单列。其余时段按同时有效的通道统计。')+
      text(h(a.expected)+' 数字通道以记录的实际电平为准，不从器件名称推定开关状态。'))+
    (log.series?form(log,c):text('仅保存时序摘要。要改变接线或边沿保护时间，请重新导入原始 CSV。'))+'</div>');
 }
 function act(id,log,c,item){
  if(!log)throw Error('请先导入同步记录。');
  if(id==='wavePins'){
   const a=SyncTrace.describe(log);
   const tags=log.sync.mapping.map(m=>text('<b>'+m.channel+'　'+h(m.pin)+' / '+h(m.net)+'</b>　'+h(m.peers.join(' · ')))).join('');
   const figure=item.map?PinMap.display(item.map,a.points,h,null,true):'';
   showDialog('同步引脚与同网端点','<div id="sqLogicPins">'+tags+(figure||box('当前输入没有可用的原生图页，按位号、脚号和网名核对。','ask'))+text(h(a.test))+'</div>');return true;
  }
  if(id==='waveGates'){download('SenseQ-gates.csv',SyncTrace.rows(log,log.sync.mapping),'text/csv');return true}
  if(id==='waveUnwire'){delete log.sync;return false}
  if(id==='waveWire'){
   if(!log.synthetic&&!$('sqWiring')?.checked)throw Error('请先确认接线与同步条件。');
   const rules=SyncTrace.available(log.info.digitalMask).map(channel=>({
     channel,pin:$('sqPin'+channel).value.trim(),active:$('sqPol'+channel).value
   })).filter(x=>x.pin);
   const edgeUS=number('sqGuardUS');
   SyncTrace.attach(log,c,rules,edgeUS===null?undefined:edgeUS);return false;
  }
  throw Error('未知的同步分析操作。');
 }
 return {view,act};
}
