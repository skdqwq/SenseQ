'use strict';
(()=>{
 const $=s=>document.querySelector(s), all=s=>[...document.querySelectorAll(s)];
 const db=JSON.parse($('#dataset').textContent);$('#dataset').remove();
 const esc=v=>String(v??'').replace(/[&<>"']/g,s=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[s]));
 const copy=o=>structuredClone(o);
 const link=(u,t)=>'<a href="'+esc(u)+'" rel="noreferrer noopener" target="_blank">'+esc(t)+' ↗</a>';
 const btn=(a,t,c='',disabled=false)=>'<button data-act="'+esc(a)+'" class="'+c+'" '+(disabled?'disabled':'')+'>'+esc(t)+'</button>';
 const {fmt,ohms}=Review;
 const names={danger:'绝对超限',risk:'有风险',ask:'待确认',ok:'符合条件'};
 const tag=(s,t)=>'<span class="badge '+s+'">'+esc(t||names[s])+'</span>';
 const page=(id,k)=>db.facts[id].rows[k].page;
 const jump=(id,k,label)=>link(Manuals[id].url+'#page='+page(id,k),(label||Manuals[id].title)+' · 第 '+page(id,k)+' 页');
 const sources=keys=>{const seen=new Set();return '<div class="sources">'+keys.map(k=>{const [id,dim]=k.split('.');if(!db.facts[id]?.rows[dim])return '';
 const s=id+'.'+page(id,dim);if(seen.has(s))return '';seen.add(s);return jump(id,dim)}).join('')+'</div>'};
 const flow=(s,rows)=>'<div class="flow '+s+'">'+rows.map(r=>'<div><small>'+esc(r[0])+'</small><b>'+esc(r[1])+'</b><span>'+esc(r[2])+'</span></div>').join('<span class="arr" aria-hidden="true">→</span>')+'</div>';
 const panel=(heading,inside,ctrl='')=>'<section class="panel pad"><div class="sectionHead"><h2>'+esc(heading)+'</h2>'+ctrl+'</div>'+inside+'</section>';
 const trace=a=>'<div class="trace">'+a.filter(Boolean).map(s=>'<code>'+esc(s)+'</code>').join(' → ')+'</div>';
 const field=(label,key,value,ph='',type='number',wide=false)=>'<label class="field '+(wide?'wide':'')+'"><span>'+esc(label)+'</span><input type="'+type+'" data-key="'+esc(key)+'" '+(type==='number'?'step="any" min="0"':'maxlength="26"')+' value="'+esc(value)+'" placeholder="'+esc(ph)+'" autocomplete="off"></label>';
 const select=(label,key,options,active,ph='请选择',wide=false)=>'<label class="field '+(wide?'wide':'')+'"><span>'+esc(label)+'</span><select data-key="'+esc(key)+'">'+[['',ph],...options.map(x=>Array.isArray(x)?x:[x,x])].map(([v,t])=>'<option value="'+esc(v)+'" '+(String(v)===String(active)?'selected':'')+'>'+esc(t)+'</option>').join('')+'</select></label>';
 const check=(key,v,t)=>'<label class="switch"><input type="checkbox" data-key="'+key+'" '+(v?'checked':'')+'>'+esc(t)+'</label>';
 let own=db.imported, mode=own?'own':'sample',variant='risk',sampleCfg={...copy(db.cfg),overrides:{}},ownCfg={},mods={},last=null,proofs={};
 function resetMods(){mods={cap:100,khz:400,sink:3,vol:.4,vbus:3.3,installed:db.boards.map(()=>true),enabled:db.boards.map(()=>true)}}
 function resetOwn(){
   const c=copy(own?.conditions||{}),rails=Object.entries(c.rails||{}),info=own?Review.itemList(own.raw,db.catalog):[],reg=info.filter(c=>c.profile==='tlv758p');
   const pin=n=>reg.length===1?reg[0].pins.find(p=>p.no===String(n))?.net:'';
   ownCfg={...c,rail:rails[0]?.[0]||pin(1)||'',vin:rails[0]?.[1]??'',rail2:rails[1]?.[0]||'',vin2:rails[1]?.[1]??'',extra:rails.slice(2),targetNet:c.targetNet||pin(5)||'',sda:c.buses?.find(b=>b.line==='SDA')?.net||'',scl:c.buses?.find(b=>b.line==='SCL')?.net||'',overrides:{...(c.overrides||{})}};
 }
 resetMods();resetOwn();
 function ownEnv(){
  const c=ownCfg,rails=[...c.extra,[c.rail,c.vin],[c.rail2,c.vin2]].filter(x=>x[0]&&x[1]!==''&&x[1]!=null);
  const buses=[{line:'SDA',net:c.sda},{line:'SCL',net:c.scl}].filter(b=>b.net);
  return {rails:Object.fromEntries(rails),targetNet:c.targetNet,target:c.target,tol:c.tol,khz:c.khz,cap:c.cap,sink:c.sink,vol:c.vol,buses,overrides:c.overrides};
 }
 let biasCfg={rails:{VCC:5},overrides:{}};
 const model=()=>mode==='sample'?sampleCfg:mode==='own'?ownCfg:mode==='bias'?biasCfg:mods;
 function notice(t=''){$('#notice').hidden=!t;$('#notice').textContent=t}
 function modal(title,content,big=false){
  const d=$('#dialog');$('#dialogTitle').textContent=title;$('#dialogBody').innerHTML=content;d.className=big?'sheetDialog':'';
  if(!d.open)d.showModal();d.scrollTop=0;
 }
 function record(r,open=false){
  return '<details class="record '+r.status+'" data-detail="'+esc(r.id)+'" '+(open?'open':'')+'><summary>'+tag(r.status)+'<span>'+esc(r.title)+'</span></summary><div class="inner">'+
  '<p>'+esc(r.body)+'</p>'+trace(r.trace)+'<p class="tip">'+esc(r.fix)+'</p>'+sources(r.sources)+
  (mode==='sample'?btn('loc-'+(r.id.startsWith('line-')?'bus':r.id.includes('cap')?'cap':'path'),'在原图上定位','link'):'')+'</div></details>';
 }
 function list(r){
  const count=r.counts;
  const msg=(count.danger+count.risk)+' 项需复核　'+count.ask+' 项待确认　'+count.ok+' 项符合';
  return '<section class="panel list"><div class="sectionHead"><h2>逐项核对</h2><em>'+esc(msg)+'</em></div>'+r.reports.map((b,i)=>record(b,i===0&&b.status!=='ok')).join('')+'</section>';
 }
 function parts(r){
  return '<details class="panel fold" data-detail="ics"><summary>器件识别与检查范围　'+r.covered+' / '+r.ics.length+' 颗芯片</summary><div class="inner"><div class="tableWrap"><table><thead><tr><th>位号</th><th>识别依据</th><th>料号</th><th>专用规则</th></tr></thead><tbody>'+
   r.ics.map(i=>'<tr><td>'+esc(i.id)+'</td><td>'+esc(i.source)+(i.sku?'<br>'+esc(i.sku):'')+'</td><td>'+esc(i.mpn||'缺失')+'<br><span class="minor">'+esc(i.pack)+'</span></td><td>'+(i.profile?link(Manuals[i.profile].url,Manuals[i.profile].title):esc(i.collision?'身份冲突':i.mismatch?'引脚或封装不符':'未覆盖'))+'</td></tr>').join('')+'</tbody></table></div><p class="note">按型号、脚号和脚名共同匹配。芯片计数基于 U、IC 位号和已知型号，特殊命名可能漏计。'+esc(r.items.filter(q=>q.dnp).length)+' 件标为不装。已识别型号不等于完成电气复核。</p></div></details>';
 }
 function knobs(c,showV=false){
  return '<div class="fields">'+(showV?field('上拉电压 / V','vbus',c.vbus,'必填','number',true):'')+
   select('总线速率 / kHz','khz',[100,400],c.khz,'未给定')+field('单线总电容 / pF','cap',c.cap,'含线缆')+field('灌电流预算 / mA','sink',c.sink,'最弱器件')+field('低电平上限 / V','vol',c.vol,'对应预算')+'</div>'+
   '<p class="note">总电容含芯片、走线和线缆。低电平由总线上驱动能力最弱的器件决定。数值由设计者确认。</p>';
 }
 function sampleSide(r){
  const part=id=>r.items.find(c=>c.id===id);
  return panel('对照原理图','<div class="seg">'+btn('risk','A　待审版',variant==='risk'?'active':'')+btn('nominal','B　修正版',variant==='nominal'?'active':'')+'</div>'+
   '<p class="minor">同一接线，只有 R1、R3、R4 的阻值不同。两版均已用嘉立创 EDA 客户端检查。</p>'+
   '<div class="sub"><h3>试改阻值</h3><div class="fields">'+['反馈上臂','反馈下臂','数据线上拉','时钟线上拉'].map((t,i)=>field('R'+(i+1)+' · '+t,'R:R'+(i+1),part('R'+(i+1)).value,'如 4.7k','text')).join('')+'</div>'+
   '<p class="note">k 表示千欧，R 表示欧姆。只在本页试算，原图保持不变。</p></div>',btn('reset','恢复当前版','link'))+
   panel('设计条件','<div class="fields">'+field('输入 / V','vin',sampleCfg.rails.VIN5)+field('目标输出 / V','target',sampleCfg.target)+field('允许偏差 / ±%','tol',sampleCfg.tol,'请输入','number',true)+'</div><div class="sub"><h3>I²C 总线</h3>'+knobs(sampleCfg)+'</div>');
 }
 function sampleHero(r){
   const v=r.outputs[0],b=r.reports.find(t=>t.id.startsWith('U2-supply')),u=r.reports.find(t=>t.id==='U1-set');
   const s=b?.status||'ask',abs=db.facts.bme280.rows.abs.nums[0],limit=db.facts.bme280.rows.range.nums[1];
   const now=JSON.stringify(sampleCfg)!==JSON.stringify({...db.cfg,overrides:{}});
   const mains=r.lanes.filter(l=>l.status==='risk'),q=s==='ok'?(mains.length||u?.status==='risk'?'risk':r.counts.ask?'ask':'ok'):s;
   const vout=v?fmt(v.v,4)+' V':'待确认';
   let title=s==='danger'?'先别上电，传感器 U2 可能过压':s==='risk'?'U2 的供电超出正常工作范围':s==='ask'?'供电条件不完整，暂不能判断 U2':u?.status==='risk'?'传感器供电在范围内，输出仍偏离目标':mains.length?'供电已在范围内，通信仍有风险':r.counts.ask?'供电在范围内，还有条件待确认':'供电和总线符合本次设定';
   let description=s==='danger'?'这条电源标着 3V3，按反馈电阻算出的设定值却是 '+vout+'。它直连 BME280 的第 6、8 脚，比供电绝对上限高 '+fmt(v.v-abs,4)+' V。':s==='ask'?'请核对输入电压、反馈电阻及使能条件。仅凭网络名无法判断电压。':s==='risk'?b.body:mains.length?'U2 的标称电压回到工作范围。继续检查 '+mains.map(t=>t.line+' '+t.reason).join('、')+'。':u?.status==='risk'?u.body:'按当前输入和元件值复算，U2 供电为 '+vout+'。请结合下方检查项核对适用条件。';
   const val=id=>ohms(r.items.find(c=>c.id===id).ohm);
   const data=flow(s,[
    ['R1、R2 · 反馈分压',val('R1'),'下臂 R2　'+val('R2')],
    ['U1 · 稳压器设定',vout,'TLV75801PDBVR'],
    ['U2 · 传感器 6、8 脚',s==='ask'?'待确认':s==='danger'?'上限 '+abs+' V':'1.71 – '+limit+' V',s==='danger'?'BME280 绝对最大值':'BME280 工作范围']
   ]);
   const stat=db.samples[variant].drc;
   return '<section class="panel hero"><div class="meta"><strong>'+ (variant==='risk'?'A　待审版':'B　修正版')+(now?' · 临时试算':'')+'</strong><span>'+stat.nodes+' 个器件 / '+stat.pins+' 个引脚</span><span>原图 DRC 提示 '+stat.issues.length+' 项</span>'+btn('loc-path','查看原理图 ↗','link')+'</div><div class="headline">'+tag(q,q==='danger'?'优先处理':null)+'<h2>'+esc(title)+'</h2></div><p class="desc">'+esc(description)+'</p>'+data+
   '<div class="actions">'+(variant==='risk'?(val('R1')!=='49.9 kΩ'?btn('try','只把 R1 改成 49.9 kΩ','primary'):'')+btn('nominal','查看修正版 B',val('R1')==='49.9 kΩ'?'primary':''):btn('risk','返回待审版 A','primary'))+btn('compare','对比三个阻值')+'<span class="minor">'+(now?'已按临时参数重算':'按标称值估算，未经实测')+'</span></div></section>';
 }
 function ownSide(r){
  const c=ownCfg,nets=r.nets.filter(Boolean).sort((a,b)=>a.localeCompare(b));
  const out=panel('补充外部供电','<div class="fields">'+select('输入网络','rail',nets,c.rail)+field('电压 / V','vin',c.vin,'如 5')+select('另一外部电源','rail2',nets,c.rail2,'可选')+field('电压 / V','vin2',c.vin2,'可选')+'</div>'+
  '<p class="note">仅填写外部已知电压。请勿把稳压器期望输出填写为实测电源。留空时停止相应推断。</p>'+
  '<div class="sub"><h3>目标电源</h3><div class="fields">'+select('受检网络','targetNet',nets,c.targetNet,'可选',true)+field('目标 / V','target',c.target,'如 3.3')+field('偏差 / ±%','tol',c.tol,'如 5')+'</div></div>',btn('reset','恢复导入值','link'));
  return out+panel('I²C 条件',knobs(c)+'<div class="sub"><h3>手动指认总线</h3><div class="fields">'+select('数据线','sda',nets,c.sda,'自动识别')+select('时钟线','scl',nets,c.scl,'自动识别')+'</div><p class="note">支持的 BME280 在 I²C 模式下会自动识别。指定其他芯片时，仅检查到已知电压的无源上拉。</p></div>');
 }
 function ownHero(r){
  const first=r.reports[0],d=own.drc,skipped=r.ics.length-r.covered;
  const notes=own.notes?.map(esc).join('　')||'';
  return '<section class="panel hero"><div class="meta"><strong>'+esc(own.name)+'</strong><span>'+r.items.length+' 个器件</span><span>'+r.nets.length+' 个网络</span><span>'+(d?'原生检查 '+(d.passed?'通过':'未通过')+'，'+d.issues.length+' 条记录':'未导入原生检查结果')+'</span></div>'+
   '<div class="headline">'+tag(first?.status||'ask')+'<h2>'+esc(first?.status==='ok'?'已覆盖项目符合给定条件':first?.title||'没有已启用的专项规则')+'</h2></div>'+
   '<p class="desc">'+esc(first?.body)+'</p>'+trace(first?.trace||[])+
   (d?.issues?.length?'<p class="prompt warn">原生提示　'+d.issues.map(f=>esc(f.rule||f.type)).join('、')+'。请回到客户端核对。</p>':'')+
   (notes?'<p class="note">'+notes+'</p>':'')+
   '<div class="prompt">本次匹配 '+r.covered+' / '+r.ics.length+' 颗芯片。'+(skipped?'另有 '+skipped+' 颗未覆盖。':'')+'缺少供电或通信条件时，请在设计条件区补充。'+(r.covered===0?'未给出整板通过结论。':'')+'</div><div class="actions">'+btn('load','换一份网表')+btn('clear','清空本页数据','link')+'</div></section>';
 }
 function landing(){
  return '<section class="panel landing"><h2>用自己的原理图试一次</h2><p>导入嘉立创 EDA 专业版的原理图网表。文件只在这个浏览器页面内解析，不会上传。无需提供正确版本。</p>'+
    '<div class="actions">'+btn('load','选择 .enet 网表','primary')+btn('download','下载示例网表')+'</div><div class="instruction"><div><strong>1　导出网表</strong><p>在原理图中依次选择「文件」「导出」「导出网表」，格式选嘉立创 EDA 专业版，保留器件属性。</p></div>'+
    '<div><strong>2　确认设计条件</strong><p>输入已知电源、总线速率和电容等条件。网络名不会被直接当作电压值。</p></div>'+
    '<div><strong>3　查看受影响的引脚</strong><p>展开每一项，核对位号、计算结果、原厂手册依据及未覆盖的器件。</p></div></div><p class="note">支持 JLCEDA 格式的 .enet 或同结构 JSON。工程目录请使用源码包内的本机命令。<br>'+link('https://prodocs.lceda.cn/cn/schematic/export-netlist/index.html','查看网表导出说明')+'</p></section>';
 }
 function modulesMain(){
  const lanes=Review.modules(db.boards,mods,db.facts);last={lanes};
  const l=lanes[0],n=l.branches.length,live=mods.installed.filter(Boolean).length,s=l.status;
  const title=s==='risk'?l.min>l.eq?'多组上拉并联，器件可能拉不低总线':'总线上升时间超出预算':s==='ask'?'需要确认上拉路径和总线参数':'两条线均符合当前上拉预算';
  const txt=live===3&&n===3?'三块板各带一组 2.2 kΩ 上拉。接在同一条总线上，每条线的三颗电阻并联，拉低所需电流随之增加。':live+' 块板接入，'+n+' 组上拉生效。关闭某组上拉时仍保留该模块及其余连接。';
  const split=l.ma!==null?fmt(l.ma,2)+' mA':'待确认';
  const hero='<section class="panel hero"><div class="meta"><strong>三块 SparkFun 开源模块</strong><span>从原理图提取上拉</span><span>假设共用一条 Qwiic 总线</span></div><div class="headline">'+tag(s)+'<h2>'+esc(title)+'</h2></div><p class="desc">'+esc(txt)+'</p>'+
   flow(s,[['每条线 · 有效上拉',n+' 组',live+' 块模块已接入'],['并联等效阻值',ohms(l.eq),'SDA、SCL 分别计算'],['拉低所需电流',split,l.min?'给定预算 '+fmt(Number(mods.sink))+' mA':'需给出电压及预算']])+
   '<div class="actions">'+btn('all-on','三块全接')+btn('one','只接一块')+btn('one-off','保留三块，关掉一组上拉','primary')+'</div>'+
   '<p class="note">这是组合使用的假设场景。默认主控没有额外上拉，三块板共地同电压。3 mA 是演示预算，未验证每颗芯片的最弱下拉能力。结果不表示原板有缺陷。</p></section>';
  const rows=lanes.map(t=>record({id:'line-'+t.line,status:t.status,title:t.line+' · '+t.reason,body:t.explanation,fix:t.action+(t.min&&t.max?'　按这些条件，等效阻值需在 '+ohms(t.min)+' 和 '+ohms(t.max)+' 之间。':''),trace:t.branches.map(k=>k.ref+' '+ohms(k.ohm)),sources:['slva689.rc','slva689.rise','slva689.sink']},t.line==='SDA')).join('');
  return hero+'<section class="panel list"><div class="sectionHead"><h2>逐条总线复算</h2><em>R 等效 = 1 ÷ Σ(1 / R)</em></div>'+rows+'</section>'+
  '<details class="panel fold" data-detail="boards"><summary>查看三份原始连线和来源</summary><div class="inner">'+db.boards.map(b=>'<div class="tile"><h3>'+link(b.source,'SparkFun · '+b.name)+'</h3><p class="minor">接口 '+esc(b.connector)+'　仅按原理图中默认闭合的焊桥计算</p>'+b.pulls.map(t=>'<p class="minor">'+esc(t.line+' · '+t.ref+'　'+t.value+'Ω')+'</p>'+trace(t.path)).join('')+'</div>').join('')+'<p class="note">提取、简化自 SparkFun 的三份 EAGLE 原理图。'+link('https://creativecommons.org/licenses/by-sa/4.0/','CC BY-SA 4.0')+'　原板未改动。条件变化会改变结果。</p></div></details>';
 }
 function moduleSide(){return panel('连接与上拉',db.boards.map((b,i)=>'<div class="tile"><b>'+esc(b.name)+'</b><div class="minor">'+esc(b.pulls.map(t=>t.ref+' · '+t.value+'Ω').join('　'))+'</div><div class="group">'+check('installed:'+i,mods.installed[i],'接入模块')+check('enabled:'+i,mods.enabled[i],'启用上拉')+'</div></div>').join(''),btn('reset','重置','link'))+panel('总线条件',knobs(mods,true)+'<p class="note">此处改变接入数量时总电容保持不变，便于单独观察上拉影响。实际增减模块后请重新估计总电容。</p>')}
 function biasHero(r){
  const x=r.biases[0],rep=r.reports.find(q=>q.id==='U3-bias-3'),status=rep?.status||'ask',known=x?.bias!=null;
  const v=known?fmt(x.voltage)+' V':'未给出',lower=db.facts.tl072.rows.oprange.nums[2];
  const title=status==='risk'?'供电在范围内，输入偏置却不足':status==='ok'?'输入偏置满足标称下限':'输入偏置需要补充条件';
  const summary=status==='risk'?'TL072CP 的供电满足推荐范围。R4、R6 将电压分给第 3 脚，得到 '+fmt(x.bias)+' V，低于 '+lower+' V 的推荐下限。':rep?.body;
  const top='<section class="panel hero"><div class="meta"><strong>嘉立创示例 · 波形变换电路</strong><span>直流偏置支路等效模型</span></div><div class="headline">'+tag(status)+'<h2>'+esc(title)+'</h2></div><p class="desc">'+esc(summary)+'</p>';
  return top+flow(status,[['U3 · 内部 VCC',v,'负电源脚接地'],['R4、R6 · 分压比例',x?fmt(x.ratio*100,2)+' %':'待确认','R6 ÷ (R4 + R6)'],['U3 · 第 3 脚',known?fmt(x.bias,4)+' V':'待确认','推荐下限 '+lower+' V']])+
   '<div class="actions">'+btn('at-five','试算 5 V')+btn('at-nine','试算 9 V','primary')+btn('at-unknown','移除电压条件')+'</div><p class="note">根据原图 U3、R4、R6 的接法独立重建。此处的 VCC 指二极管之后的芯片电源，不能用外部接口电压直接代替。5 V 和 9 V 是演示假设，不代表原板设定。第二通道及信号摆幅仍要单独确认。</p></section>';
 }
 function biasSide(r){
  return panel('偏置条件','<div class="fields">'+field('芯片端 VCC / V','biasV',biasCfg.rails.VCC,'未知时留空','number',true)+['R4','R6'].map((v,i)=>field(v+(i?' · 下臂':' · 上臂'),'R:'+v,r.items.find(c=>c.id===v).value,'如 47k','text')).join('')+'</div><div class="prompt">试试移除电压条件。只要电阻接法明确，工具就能倒推出这一路输入对电源的最低要求。</div>',btn('reset','恢复示例','link'))+
   panel('原厂依据','<p>只套用 TL072CP 的 P 封装条件。手册按型号和封装分别给出推荐输入电压。</p>'+sources(['tl072.oprange','tl072.pair','tl072.grade'])+'<p class="note">静态估算未覆盖信号摆幅、供电纹波、器件批次差异和输入偏置电流。请勿据此直接调高整板电压。</p>');
 }
 function render(side=true){
   const previous=side?null:new Set(all('#result details[open]').map(i=>i.dataset.detail));
   all('nav button').forEach(b=>{b.classList.toggle('active',b.dataset.act===mode);b.setAttribute('aria-pressed',b.dataset.act===mode)});
   const ready=mode!=='own'||!!own;
   all('[data-act="export"],[data-act="print"]').forEach(b=>b.disabled=!ready);
   if(!ready){$('#main').innerHTML=landing();last=null;return}
   let left,right;
   if(mode==='modules'){left=modulesMain();if(side)right=moduleSide()}
   else if(mode==='bias'){
    last=Review.audit(db.bias,biasCfg,db.facts,db.catalog);left=biasHero(last)+list(last)+parts(last);if(side)right=biasSide(last);
   }
   else{
     last=Review.audit(mode==='sample'?db.samples[variant].raw:own.raw,mode==='sample'?sampleCfg:ownEnv(),db.facts,db.catalog);
     left=(mode==='sample'?sampleHero(last):ownHero(last))+list(last)+parts(last);
     if(side)right=mode==='sample'?sampleSide(last):ownSide(last);
   }
   if(side||!$('#result'))$('#main').innerHTML='<div class="layout"><div class="stack" id="result" aria-live="polite">'+left+'</div><aside class="stack aside">'+right+'</aside></div>';
   else{$('#result').innerHTML=left;all('#result details').forEach(el=>el.open=previous.has(el.dataset.detail))}
 }
 function compare(){
  const rows=[['R1','反馈上臂','U1 输出'],['R3','数据线上拉','SDA 上升时间'],['R4','时钟线上拉','SCL 灌电流']];
  const calc=['risk','nominal'].map(k=>Review.audit(db.samples[k].raw,db.cfg,db.facts,db.catalog));
  const result=(r,i)=>[fmt(r.outputs[0].v,4)+' V',fmt(r.lanes[0].rt,1)+' ns',fmt(r.lanes[1].ma,3)+' mA'][i];
  modal('A / B 两份原图的差异','<p>两份客户端导出网表的 34 个引脚逐一对应。供电目标为 3.3 V ±5%，总线为 400 kHz、100 pF，按 0.4 V 时 3 mA 估计。</p><div class="tableWrap"><table><thead><tr><th>位号</th><th>作用</th><th>A　待审版</th><th>B　修正版</th><th>观察量</th></tr></thead><tbody>'+
    rows.map(([id,t,name],i)=>'<tr><td>'+id+'</td><td>'+t+'</td>'+calc.map(r=>'<td>'+ohms(r.items.find(c=>c.id===id).ohm)+'<br>'+result(r,i)+'</td>').join('')+'<td>'+name+'</td></tr>').join('')+'</tbody></table></div>'+
   '<p class="note">SCL 电流也受 R1 决定的电源电压影响。表格展示两版的整体结果。只改 R1 时，SDA 和 SCL 仍然有风险。</p><p class="note">比较的是两份原始设计，忽略本页临时试算。嘉立创 EDA 专业版 '+esc(db.samples.risk.drc.cli.version)+' 的原理图检查在这两份样例上均为 0 项。另附 C 编号绑定样例有器件属性警告。</p><div class="actions">'+btn('risk','载入 A')+btn('nominal','载入 B','primary')+'</div>');
 }
 function schematic(key){
  const group={path:[[48.5,18,9,19.5],[29,12,14,20.6],[53.5,52,14,25]],cap:[[14.8,18,7,13],[64,18,8,13],[75.5,55,13,12]],bus:[[23,47,22,10],[53.5,52,14,25],[7,53,8,15]]};
  const spots=group[key]||group.path,desc={path:'追踪 R1、R2 的反馈分压，沿 VDD_3V3 找到 U2 的 VDD、VDDIO。',bus:'R3、R4 分别上拉数据与时钟。下方的 J2 是主控接口。',cap:'输入和输出的标称电容分布在两处，实际有效值需要查询偏压曲线。'};
  modal((variant==='risk'?'A　待审版':'B　修正版')+' · EDA 导出原图','<p>'+esc(desc[key])+'</p><p class="minor">橙框标出示例位置。原图不随临时试算变化。此图只用于原理图复核，未设计 PCB。</p><div class="sheet"><img alt="SenseQ 传感器原理图" src="data:image/png;base64,'+db.samples[variant].picture+'">'+spots.map(([x,y,w,h])=>'<div class="hl" style="left:'+x+'%;top:'+y+'%;width:'+w+'%;height:'+h+'%"></div>').join('')+'</div>',true)
 }
 const basis={pair:'双运放引脚顺序',oprange:'推荐供电和输入电压',grade:'不同晶圆批次的适用条件',adjust:'稳压设定值与反馈基准',mapping:'DBV 脚号',limits:'输入与可设输出范围',caps:'标称电容范围',effective:'降额电容下限',bias:'反馈电流',range:'VDD 与 VDDIO 的工作范围',abs:'电源和接口绝对最大额定值',pinout:'引脚顺序',mode:'I²C 选择条件',address:'地址绑带',rc:'上升时间系数',rise:'上升时间限值',sink:'低电平与灌电流参考条件'};
 function manuals(){
  modal('检查依据与原厂手册','<p>本页使用从四份指定版本 PDF 提取并核对的参数。点击页码可访问原厂；选择本机的同版本原文件，可在浏览器里重新提取并比对，没有文件上传。</p><div class="actions">'+btn('pdf','选择原厂 PDF 复核','primary')+'</div><div id="pdfstatus" aria-live="polite" class="note"></div>'+
   Object.entries(db.facts).map(([k,t])=>'<div class="manual"><div class="spread"><h3>'+link(Manuals[k].url,Manuals[k].title)+'</h3>'+tag(proofs[k]?'ok':'ask',proofs[k]?'本次已核对':'已核对的内置参数')+'</div><p>'+esc(t.rev)+' · '+t.pages+' 页</p><ul>'+Object.entries(t.rows).map(([dim,v])=>'<li>'+jump(k,dim,basis[dim])+((v.nums.length&&dim!=='mode')?'　'+v.nums.map(esc).join(' / '):'')+'</li>').join('')+'</ul><div class="minor">SHA-256　'+esc(t.sha256)+'</div></div>').join('')+
   '<p class="note">只识别这四份已核验文件的文字层。新版本、缺失页面和扫描件不会自动覆盖已有依据。原厂链接的内容可能更新。各数值的单位和适用条件请以对应表格为准。</p>');
 }
 let pdfjs;
 async function importLocal(z){
  const binary=Uint8Array.from(atob(z),v=>v.charCodeAt(0));
  const stream=new Blob([binary]).stream().pipeThrough(new DecompressionStream('gzip'));
  const url=URL.createObjectURL(new Blob([await new Response(stream).arrayBuffer()],{type:'text/javascript'}));
  try{return await import(url)}finally{URL.revokeObjectURL(url)}
 }
 async function readpdf(file){
  if(file.size>12000000)throw Error('超出文件大小限制');
  if(!window.crypto?.subtle||!globalThis.DecompressionStream)throw Error('请用新版 Chrome 或 Edge 在本地运行');
  const data=new Uint8Array(await file.arrayBuffer());
  const sha=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',data)),v=>v.toString(16).padStart(2,'0')).join('');
  const doc=Object.values(db.facts).find(d=>d.sha256===sha);
  if(!doc)throw Error('摘要不匹配，未采用陌生版本。');
  if(!pdfjs){
    globalThis.pdfjsWorker=await importLocal(db.pdf[1]);pdfjs=await importLocal(db.pdf[0]);
  }
  const work=pdfjs.getDocument({data,isEvalSupported:false,useSystemFonts:true,verbosity:0});
  try{
   const pdf=await work.promise,txt=[];
   if(doc.pages!==pdf.numPages)throw Error('页数不匹配');
   for(let i=1;i<=pdf.numPages;i++){
    const p=await pdf.getPage(i),t=await p.getTextContent();
    txt.push(t.items.map(e=>e.str+(e.hasEOL?'\n':' ')).join('').replace(/[^\S\n]+/g,' ').replace(/\n +/g,'\n'));
   }
   const got=readHandbook(txt,sha);
   if(JSON.stringify(got)!==JSON.stringify(doc))throw Error('手册参数或页码不一致，保留原依据。');
   proofs[doc.id]=true;
   return doc.rev+'，'+got.pages+' 页，'+Object.keys(got.rows).length+' 组依据一致。';
  }finally{await work.destroy()}
 }
 function licenses(){
  modal('数据与许可','<p>样例工程为专门设计的原理图对照试验。原理图模板使用 '+link('https://github.com/easyeda/easyeda-eprj3-skill','easyeda-eprj3-skill')+'，MIT 许可证见源码包。原生检查仅代表样例保存时的客户端结果。</p><h3>模块连线的来源</h3><p>摘取和整理自 SparkFun 原理图，采用 '+link('https://creativecommons.org/licenses/by-sa/4.0/','CC BY-SA 4.0')+'。组合计算与分析由本工具完成。</p>'+db.boards.map(d=>'<p>'+link(d.source,d.name)+'</p>').join('')+
   '<h3>器件和手册</h3><p>部分型号由 '+link('https://prodocs.lceda.cn/cn/api/reference/pro-api.lib_device.getbylcscids.html','嘉立创 EDA 系统器件库')+' 按立创编号核对。网页只用本地快照。原厂手册版权归各厂商。本页未包含手册原文。</p><h3>PDF.js 5.6.205</h3><p>Copyright Mozilla Foundation and contributors. Apache License 2.0. The two browser modules are distributed unmodified in gzip form.</p><pre>'+esc(db.license)+'</pre>');
 }
 function save(name,data,type='application/json'){
   const u=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)+'\n'],{type})),a=document.createElement('a');
   a.href=u;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),5000);
 }
 function exportResult(){
   if(!last)return;
   const record={scope:'原理图静态复核；标称条件，仅覆盖启用的规则。样例及组合场景均非实测。',view:mode,file:mode==='own'?own.name:mode==='sample'?variant:mode==='bias'?'运放偏置等效模型':'共用总线假设',conditions:mode==='own'?ownEnv():model(),drc:mode==='own'?own.drc:mode==='sample'?db.samples[variant].drc:undefined,manuals:db.facts,links:Manuals,pdfRechecked:Object.keys(proofs)};
   if(mode==='modules'){record.sources=db.boards;record.lanes=last.lanes}
   else Object.assign(record,{counts:last.counts,coverage:{total:last.ics.length,matched:last.covered,devices:last.ics.map(c=>({id:c.id,sku:c.sku,mpn:c.mpn,profile:c.profile}))},reports:last.reports,lanes:last.lanes,outputs:last.outputs,biases:last.biases});
   save('SenseQ-'+mode+'-review.json',record)
 }
 document.addEventListener('click',e=>{
   const b=e.target.closest('button[data-act]');if(!b)return;
   const a=b.dataset.act;
   if(a==='load')return $('#pick').click();
   if(a==='download')return save('SenseQ.enet',db.samples.risk.raw);
   if(a==='manuals')return manuals();
   if(a==='pdf')return $('#pdfpick').click();
   if(a==='export')return exportResult();
   if(a==='print')return window.print();
   if(a==='compare')return compare();
   if(a==='license')return licenses();
   if(a.startsWith('loc-'))return schematic(a.slice(4));
   if($('#dialog').open)$('#dialog').close();
   notice();
   if(['sample','modules','own','bias'].includes(a))mode=a;
   if(['at-five','at-nine','at-unknown'].includes(a))biasCfg.rails.VCC=a==='at-five'?5:a==='at-nine'?9:'';
   if(a==='clear'){own=null;db.imported=null;resetOwn()}
   if(a==='risk'||a==='nominal'){mode='sample';variant=a;sampleCfg={...copy(db.cfg),overrides:{}}}
   if(a==='try')sampleCfg.overrides.R1='49.9k';
   if(a==='reset'){
    if(mode==='own')resetOwn();
    if(mode==='sample')sampleCfg={...copy(db.cfg),overrides:{}};
    if(mode==='modules')resetMods();
    if(mode==='bias')biasCfg={rails:{VCC:5},overrides:{}};
   }
   if(['one','all-on','one-off'].includes(a)){mods.installed=[true,a!=='one',a!=='one'];mods.enabled=[true,true,a!=='one-off']}
   render();
 });
 function onEdit(e){
   const el=e.target,k=el.dataset.key;if(!k)return;
   if(el.tagName==='SELECT'||el.type==='checkbox'){if(e.type!=='change')return}else if(e.type!=='input')return;
   const c=model(),v=el.type==='checkbox'?el.checked:el.value;
   if(k.includes(':')){const [key,id]=k.split(':');if(key==='R')c.overrides[id]=v;else c[key][id]=v}
   else if(k==='vin'&&mode==='sample')c.rails.VIN5=v;
   else if(k==='biasV'&&mode==='bias')c.rails.VCC=v;
   else c[k]=v;
   if(mode==='own'&&((c.rail&&c.rail===c.rail2&&c.vin!==''&&c.vin2!=='')||(c.sda&&c.sda===c.scl))){
     notice('两组电源或数据、时钟网络重复。请重新选择，已暂停本次复核。');
     $('#result').innerHTML='<div class="panel pad">待确认输入。请为不同信号选择不同网络。</div>';last=null;all('[data-act="export"],[data-act="print"]').forEach(x=>x.disabled=true);return;
   }
   notice();render(false);
 }
 $('#main').addEventListener('input',onEdit);$('#main').addEventListener('change',onEdit);
 $('#pick').onchange=async e=>{
   const f=e.target.files[0];e.target.value='';if(!f)return;
   try{
    if(f.size>16*1024*1024)throw Error('只支持 16 MiB 以内的原理图网表。');
    let raw;try{raw=JSON.parse((await f.text()).replace(/^\uFEFF/,''))}catch{throw Error('这不是可解析的 JSON 网表。请从原理图编辑器导出 .enet。')}
    Review.audit(raw,{},db.facts,db.catalog);own={raw,name:f.name};mode='own';resetOwn();notice();render();
   }catch(err){notice('导入未完成，保留上一次显示。'+err.message)}
 };
 $('#pdfpick').onchange=async e=>{
   const files=[...e.target.files].slice(0,4);e.target.value='';if(!files.length)return;
   const status=$('#pdfstatus');if(!status)return;
   const out=[];$('#dialog [data-act="pdf"]').disabled=true;
   for(const f of files){
     status.textContent='正在读取 '+f.name;
     try{out.push(f.name+'　'+await readpdf(f))}catch(err){out.push(f.name+'　未通过。'+err.message)}
   }
   if(status.isConnected){manuals();$('#pdfstatus').textContent=out.join('　')}
 };
 $('#close').onclick=()=>$('#dialog').close();
 let opened;
 window.addEventListener('beforeprint',()=>{opened=all('main details:not([open])');opened.forEach(d=>d.open=true)});
 window.addEventListener('afterprint',()=>{opened?.forEach(d=>d.open=false)});
 render();
})();
