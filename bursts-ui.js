'use strict';
function BurstsUI({num,u,UA,h,card,text,box,more,rows,btn,fields,field,actions}){
 const seconds=v=>u(v,'s',6),ms=v=>u(1000*v,'ms',4),charge=v=>u(v,'µC',4);
 function timeline(g,duration,offset){
  const ymax=Math.max(...g.bins,1e-9);
  const largest=g.bins.indexOf(ymax);
  const bars=g.bins.map((v,i)=>{
   const height=v/ymax*74,from=i*duration/g.bins.length+offset;
   return '<rect x="'+(i*7+1)+'" y="'+(77-height)+'" width="5.6" height="'+height+'" rx="1.4" fill="'+(largest===i?'#b45a1e':'#107965')+'"><title>'+seconds(from)+' ～ '+seconds(from+duration/g.bins.length)+'　'+charge(v)+'</title></rect>';
  });
  return '<div class="sq-bins"><div><b>额外电量随时间分布</b><span>最高一栏 '+charge(ymax)+'</span></div>'+
    '<svg viewBox="0 0 672 81" role="img" aria-label="分组起始时间与各栏额外电量"><path d="M0 40H672" stroke="#d6e7e2" stroke-dasharray="4 5"/><path d="M0 78H672" stroke="#96bcb0"/>'+bars.join('')+'</svg>'+
    '<div><span>'+seconds(offset)+'</span><span>按每组起点归栏</span><span>'+seconds(offset+duration)+'</span></div></div>';
 }
 function view(w,offset=0,editable=false,compact=false){
  const g=w.bursts;
  if(!g||g.state==='empty')return '';
  if(g.state==='dense')return box('超过 '+g.limit+' 个越阈片段，保留完整积分。请截取较短的时间段后再分组。','ask');
  const focus=BurstCharge.lead(g);
  const title=g.periods.length?'哪些重复活动占了电量':'哪些片段占了电量',top=g.periods[0];
  let body='<div class="sq-bursts">'+text('<b>'+w.count+' 个越阈片段 → '+g.count+' 组</b>　合并上限 '+u(g.joinMS,'ms',5)+'，每组平均多用 '+charge(g.per)+'。组数不能直接当作唤醒次数。');
  body+=timeline(g,w.duration,offset);
  if(top){
   body+=rows(['连续组间隔','重复情况','占活动电量','折合平均电流'],g.periods.map(p=>[ms(p.period),p.runs+' 串 / '+p.count+' 组',u(g.q?100*p.q/g.q:0,'%',1),UA(p.ua)])
    .concat([['其他',g.rest.count+' 组',u(g.q?100*g.rest.q/g.q:0,'%',1),UA(g.rest.q/w.duration)]]));

  }else body+=text(g.blocked?'有采样空缺，跳过重复间隔识别。':g.trend?'组间隔随时间明显'+(g.trend.delta>0?'变长':'缩短')+'，拟合首尾相差约 '+ms(Math.abs(g.trend.delta))+'。建议分阶段查看。':g.candidateRuns?'有局部短串，但证据不足以列为重复活动。先看单组电量。':'没有找到连续 4 组满足间隔条件的活动。可从额外电量最大的一组查起。');
  body+=text('<b>优先回看 '+seconds(focus.from+offset)+' 至 '+seconds(focus.to+offset)+'</b>　'+
   (focus.kind==='single'?'单组占活动电量的 '+u(g.largestShare,'%',1)+'。请确认是否混入了其他工作阶段。':'这串有 '+focus.count+' 组。请对照同一时段的固件日志或同步引脚。'));
  if(editable)body+=actions(btn('waveFocus','放大原始波形'));
  const sensitivity=g.variations.map(v=>u(v.ms,'ms',5)+' 有 '+v.count+' 组').join('，')+'。';
  body+=text((g.stable===false?'<strong class="sq-caution">组数随间隔改变。</strong>　':g.stable===null?'未合并。':'当前测试的非零间隔得到相同组数。')+sensitivity);
  if(editable){
   body+='<div class="sq-control">'+fields(field('sqJoinMS','短间隔合并上限 (ms)',g.joinMS))+actions(btn('waveGroup','重新分组','primary'),btn('waveGroupCSV','导出逐组 CSV'))+'</div>';
  }
  body+=more('回看电量最大的 '+g.top.length+' 组与计算方法',
   rows(['原始起点','结束','越阈时间','片段','额外电量'],g.top.map(t=>[seconds(t.from+offset)+(t.edge?' *':''),seconds(t.to+offset),ms(t.high),t.parts,charge(t.q)]))+
   text('相邻越阈片段的间隔不超过设定值时合看，0 表示不合并。仅积分越阈期间相对低电流段均值的增量，共 '+charge(g.q)+'。间隙仍计入原始均值。星号标明窗口边界。')+
   text('连续 4 组起步，间隔容差为最初 3 个间隔中位数的 ±5%。整段都符合、单串至少 8 组，或同类累计至少 12 组且占全部组数 10% 以上，才列为线索。仅列出总电量靠前的 3 类，其余单列。每组只参与一次。重复间隔不能证明是哪颗器件在工作。'));
  if(w.kind==='review'||w.edge)body+=box('采样质量或窗口边界需复核，以上只用于选择回看时段。','ask');
  body+='</div>';
  return compact?'<h3>'+title+'</h3>'+body:card(title,body);
 }
 function difference(first,last,c){
  const b=c?.bursts;
  if(!b)return '';
  const x=first.bursts,y=last.bursts,vals=[['低段均值',b.baseline],['组频率',b.frequency],['每组电量',b.charge],['合计',b.net]];
  const scale=Math.max(1e-6,...vals.map(v=>Math.abs(v[1])));
  const hint=c.offset?'频率和单组电量的变化相互抵消。请对齐相同任务的起点，看每次活动的时长和峰值。':
   b.sensitive?'分组间隔尚未验证或会改变组数，先核对合并上限。':
   b.review||c.problems.length?'仅作算术分解。请先核对采样质量、同一工况和工作量。':
   '正值表示减少，负值表示增加。请结合任务完成情况和复测误差判断。';
  const bars=vals.map(([name,v])=>{
   const w=Math.min(50,Math.abs(v)/scale*50);
   return '<div><span>'+name+'</span><div><i style="left:'+(v<0?50-w:50)+'%;width:'+w+'%;background:'+(v<0?'#bd631f':'#087b60')+'"></i></div><b>'+(v>.005?'+':'')+UA(v)+'</b></div>';
  }).join('');
  return '<div class="sq-offset"><h3>为什么均值会这样变</h3>'+
   text('每秒 '+num(x.hz,5)+' → '+num(y.hz,5)+' 组。每组额外电量 '+charge(x.per)+' → '+charge(y.per)+'。')+
   '<div class="sq-balance">'+bars+'</div>'+text('<b>前减后</b>　'+h(hint))+
   more('如何分开两项变化',text('额外电流等于每秒组数乘以单组平均额外电量。用前后频率差乘平均单组电量，再用单组电量差乘平均频率。两项加上低段均值差，正好等于全段电流差。仅作分解，不能独立证明节电原因。'))+'</div>';
 }
 return {view,difference};
}
