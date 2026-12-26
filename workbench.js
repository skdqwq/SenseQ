'use strict';
// Page-level navigation and board history. No project data in web storage.
function Workbench(api){
 const {$,h,short,btn,pack,read,showDialog,go,openFile,openProject,revision,loadWave,showError,swap,ticket}=api;
 const paths={
  folder:'M3 6a2 2 0 0 1 2-2h4l3 3h7a2 2 0 0 1 2 2v1M3 6v12a2 2 0 0 0 2 2h14l3-10H6L3 19',
  upload:'M12 16V3m-5 5 5-5 5 5M4 14v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4',
  save:'M12 3v12m-5-5 5 5 5-5M4 15v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3',
  help:'M12 21a9 9 0 1 0 0-18 9 9 0 1 0 0 18ZM9.6 9a2.5 2.5 0 1 1 4 2L12 12v1m0 3v.2',
  chip:'M5 5h14v14H5zM9 9h6v6H9zM9 2v3m6-3v3M9 19v3m6-3v3M2 9h3m-3 6h3M19 9h3m-3 6h3',
  print:'M6 8V3h12v5m-12 9H3V8h18v9h-3M6 14h12v7H6zM17 11h1',
  menu:'M5 12h.1m6.8 0h.1m6.9 0h.1',
  search:'M10 17a7 7 0 1 0 0-14 7 7 0 1 0 0 14Zm5-2 6 6',
  shield:'M12 2 4 5v6c0 5 4 9 8 11 4-2 8-6 8-11V5L12 2ZM8.5 12l2 2 5-5',
  back:'M9 5 4 10l5 5M4 10h10a6 6 0 0 1 6 6v2',
  file:'M6 3h8l5 5v13H5V3h1Zm7 0v6h6M8 13h8m-8 4h5',
  settings:'M3 7h5m4 0h9M3 17h9m4 0h5M10 5a2 2 0 1 1 0 4 2 2 0 1 1 0-4Zm4 10a2 2 0 1 1 0 4 2 2 0 1 1 0-4Z',
  undo:'M4 4v6h6M4 10a8.3 8.3 0 1 1 .9 7',
  check:'M4 12l5 5 11-11',
  chart:'M3 12h5l2-7 5 14 2-7h4',
  energy:'M14 2 4 14h7l-1 8 10-12h-7z',
  branch:'M6 3v13m0 0a2.5 2.5 0 1 0 0 5 2.5 2.5 0 1 0 0-5ZM18 3a2.5 2.5 0 1 0 0 5 2.5 2.5 0 1 0 0-5ZM6 15c0-5 12 0 12-7',
  layers:'M12 3 2 8l10 5 10-5L12 3ZM2 12l10 5 10-5M2 16l10 5 10-5',
  close:'M6 6l12 12M6 18 18 6'
 };
 const icon=(name,sz=16)=>'<svg class="wb-icon" width="'+sz+'" height="'+sz+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="'+(name==='menu'?3.7:1.8)+'" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+paths[name]+'"/></svg>';
 const search=$('wbQuery');
 for(const el of document.querySelectorAll('#wbActions [data-symbol]')){
  const name=el.textContent;
  el.title=el.title||name;el.setAttribute('aria-label',name);
  el.innerHTML=icon(el.dataset.symbol,18)+'<span>'+h(name)+'</span>';
 }
 search.insertAdjacentHTML('beforebegin',icon('search',16));
 const groups=[
  ['波形与故障定位','chart','timed sync twin keys paired'],
  ['休眠与掉电','energy','core okapi host local standby'],
  ['电池与供电','branch','feather supply divider poweroff rails indicators'],
  ['设计复核','layers','risk nominal bias mux filter']
 ];
 const words={timed:'睡眠 休眠 定时器 唤醒 CSV 峰值 脉冲 固件 timer',sync:'SQ03 GPIO 逻辑 门控 同步 波形',twin:'SQ02 同流异因 漏电 SCL SDA 上拉 总线 万用表 电阻 下限 测点',keys:'按键 分压 ADC 共用',paired:'高阻 输入阻抗 万用表',core:'M5Stack CoreInk 关断 串口 反灌',okapi:'Okapi 固件 默认开启',host:'I2C 跨域 反灌 HDC1080 SDA SCL 上拉 断电',local:'I2C SDA SCL 下拉总线 截止',standby:'待机 漏电 分流 测电流',feather:'HUZZAH32 分压 待机 天数 续航',supply:'过流 开关 电源链路',divider:'源阻抗 电池 分压 续航 预算 采样时间',poweroff:'掉电 反向供电 漏电 关机',rails:'3V3 3.3V 不同网名',indicators:'LED 灯 限流',risk:'LDO 稳压器 电压 TLV758P',nominal:'LDO 改版',bias:'运算放大器 电阻',mux:'I2C 多路 总线 上拉',filter:'RLC AC 带宽 频响'};
 const key=s=>String(s).normalize('NFKC').toLowerCase().replace(/\s+/g,'');
 const examples=pack.examples.map((t,i)=>({...t,index:i+1,keywords:key([t.id,t.name,t.caption,words[t.id]].join(' '))}));
 function picker(item,imported,option){
  const format=t=>option(t.id,t.name,item.id);
  const group=(label,rows)=>rows.length?'<optgroup label="'+h(label)+'">'+rows.map(format).join('')+'</optgroup>':'';
  const used=new Set(groups.flatMap(t=>t[2].split(' ')));
  return (imported?group(imported.teaching?'工程演练':'我的工程',[imported]):'')+
   groups.map(([label,,ids])=>group(label,examples.filter(t=>ids.split(' ').includes(t.id)))).join('')+
   group('其他案例',examples.filter(t=>!used.has(t.id)));
 }
 const entry=(act,title,symbol,extra='')=>'<button data-act="'+act+'" '+extra+'>'+icon(symbol)+'<span>'+h(title)+'</span></button>';
 function list(){
  const {item}=read(),q=key(search.value),a=examples.filter(t=>!q||t.keywords.includes(q));
  $('wbCount').textContent=q?a.length+' / '+examples.length:String(examples.length);
  const groupNames=new Set(groups.flatMap(t=>t[2].split(' ')));
  const nav=groups.concat([['其他案例','layers',examples.filter(t=>!groupNames.has(t.id)).map(t=>t.id).join(' ')]]);
  $('scenes').innerHTML=a.length?nav.map(([name,symbol,ids])=>{
   const matches=a.filter(t=>ids.split(' ').includes(t.id));if(!matches.length)return '';
   return '<div class="wb-group">'+icon(symbol,15)+h(name)+'</div>'+matches.map(t=>
    '<button data-act="go" data-key="'+h(t.id)+'" class="'+(t.id===item.id?'chosen':'')+'" aria-pressed="'+(t.id===item.id)+'">'+
     '<span>'+String(t.index).padStart(2,'0')+'</span>'+h(t.name)+'</button>').join('');
  }).join(''):'<div class="wb-none">没有匹配案例。<br>试试「上拉」或「关机」。'+btn('wbClear','清空搜索','linkbtn')+'</div>';
 }
 search.addEventListener('input',()=>{list();$('scenes').scrollTop=0});
 search.addEventListener('keydown',e=>{
  if(e.isComposing)return;
  if(e.key==='Escape'){search.value='';list();e.preventDefault()}
  if(e.key==='Enter'||e.key==='ArrowDown'){
   e.preventDefault();const el=$('scenes').querySelector('[data-act="go"]');
   if(e.key==='Enter')el?.click();else el?.focus();
  }
 });
 document.addEventListener('keydown',e=>{
  if(e.key==='/'&&!e.isComposing&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&!$('panel').open&&!e.target.closest('input,select,textarea,[contenteditable]')&&search.offsetWidth){
   e.preventDefault();search.focus();search.select();
  }
 });
 let welcome=!pack.imported;
 function welcomeCard(){
  return '<section class="wb-start" aria-label="导入工程">'+
   '<button class="wb-choose" data-act="open" title="选择本地文件" aria-label="选择本地文件">'+icon('upload',18)+'<span>选择本地文件</span></button>'+
   '<span class="wb-hint">或拖入 .enet 网表、.eprj3 工程目录和排查记录</span>'+
   '<div class="wb-start-links">'+btn('wbTry','用 SQ02 工程试一次','linkbtn')+btn('guide','导入说明','linkbtn')+'</div>'+
   '<button data-act="wbHide" aria-label="收起导入提示" title="收起导入提示">'+icon('close')+'</button></section>';
 }
 function menu(){
  const {item,imported,prior,mode}=read(),mine=item===imported;
  document.body.classList.toggle('wb-input',mine);
  document.body.dataset.view=mode;
  if(mine)welcome=false;
  $('wbWelcome').hidden=!(welcome&&!imported&&item.id==='timed'&&mode==='plan');
  if(!$('wbWelcome').hidden&&!$('wbWelcome').firstChild)$('wbWelcome').innerHTML=welcomeCard();
  const curr=imported?entry('go',imported.name,'file','data-key="input" title="'+h(imported.name)+'" class="'+(mine?'active':'')+'"'):
   entry('resume','恢复排查记录','back','title="选择之前从 SenseQ 导出的 JSON 记录"');
  const recent=prior?entry('wbBack',prior.reset?'撤销重置':prior.item.name,'back','class="wb-back" title="恢复上一份 · '+h(prior.item.name)+'"'):'';
  $('wbLocal').innerHTML='<div class="sidecap">'+(imported?.teaching?'演练工程':'我的工程')+'</div>'+curr+recent;
  const pos=$('scenes').scrollTop;list();$('scenes').scrollTop=pos;
  const active=$('scenes').querySelector('.chosen'),host=$('scenes');
  if(active&&host.offsetHeight){
   const outer=host.getBoundingClientRect(),inner=active.getBoundingClientRect();
   if(inner.top<outer.top||inner.bottom>outer.bottom)host.scrollTop+=inner.top-outer.top-outer.height*.38;
  }
  $('picker').parentElement.firstElementChild.textContent=mine?'当前工程':'切换案例';
 }
 // Build the index from sections actually rendered on this board. The
 // order and presence of panels depend on the engineering checks.
 let sections=[],returnTo=null,queued=false;
 function index(mine,mode){
  const outline=$('wbOutline');
  sections=[];
  if(mine&&mode==='plan'){
   const root=$('main').querySelector('.pl-work');
   const add=(el,title)=>{if(el&&title&&!sections.some(s=>s.title===title))sections.push({el,title})};
   const name=el=>el.querySelector(':scope > .between h2')?.textContent.split(' · ')[0]?.trim();
   for(const el of root?.children||[]){
    if(el.id==='lfReport')add(el,'损耗下限');
    if(el.matches('.iq-start,.iq-panel'))add(el,'测点筛选');
    if(el.matches('.pl-main,.sq-lead'))add(el,'优先排查');
    if(el.matches('.card')){
     const label=name(el);
     add(el,label==='同电压标注'?'同压异网':label);
    }
    if(el.matches('.pl-columns'))for(const card of el.querySelectorAll(':scope > div > .card'))add(card,name(card));
   }
  }
  outline.hidden=sections.length<3;
  outline.innerHTML=outline.hidden?'':indexHtml();
  mark();
 }
 function indexHtml(){
  return '<nav class="wb-index" aria-label="本板排查目录"><div class="sidecap">本板排查<span>'+sections.length+' 项</span></div><div>'+
   sections.map(({title},i)=>'<button data-act="wbJump" data-key="'+i+'" title="'+h(title)+'">'+short(title,7)+'</button>').join('')+'</div></nav>';
 }
 function mark(){
  queued=false;
  if(!sections.length||$('wbOutline').hidden)return;
  const visible=sections.filter(s=>s.el.getBoundingClientRect().top<=125).at(-1)||sections[0];
  const i=sections.indexOf(visible);
  $('wbOutline').querySelectorAll('button').forEach((b,j)=>{
   if(j===i){if(!b.hasAttribute('aria-current'))b.setAttribute('aria-current','location')}
   else if(b.hasAttribute('aria-current'))b.removeAttribute('aria-current');
  });
 }
 window.addEventListener('scroll',()=>{
  if(!queued&&sections.length){queued=true;requestAnimationFrame(mark)}
 },{passive:true});
 function jump(i){
  const s=sections[i];
  if(!s||!s.el.isConnected)return;
  if($('panel').open)$('panel').close();
  s.el.tabIndex=-1;s.el.focus({preventScroll:true});s.el.scrollIntoView({block:'start'});
  for(const t of sections)t.el.classList.remove('wb-jump');
  s.el.classList.add('wb-jump');setTimeout(()=>s.el.classList.remove('wb-jump'),1600);
 }
 function pinFrom(){
  const {mode,item}=read(),root=$('lfReport');
  returnTo=mode==='plan'&&root?{item,y:scrollY,target:$('lfProbe')?'lfProbe':$('lfFastV')?'lfFastV':'lfReport'}:null;
 }
 function pinBack(original,next){
  const saved=returnTo;returnTo=null;
  if(original!=='connections'||next!=='plan'||read().item!==saved?.item||!$('lfReport'))return false;
  window.scrollTo(0,saved.y);
  const el=$(saved.target)||$('lfReport');
  if(el.getBoundingClientRect().top<62||el.getBoundingClientRect().bottom>innerHeight-10)el.scrollIntoView({block:'center'});
  if(matchMedia('(pointer:fine)').matches)el.focus({preventScroll:true});
  return true;
 }
 // Keep the active view in sight after resize. On narrow screens a native
 // picker also lists every tab, including those beyond the right edge.
 function fitViews(){
  const box=$('wbViewMore'),host=$('tabs'),tab=host.querySelector('.chosen');
  if(!tab)return;
  const width=host.parentElement.clientWidth,small=matchMedia('(max-width:650px)').matches;
  if(small){
   // Keep complete Chinese labels visible, even when a separate chooser is needed.
   const n=host.children.length,min=74;
   box.hidden=width>=n*min;
   const slots=Math.max(1,Math.min(n,Math.floor(host.clientWidth/min)));
   host.style.setProperty('--slots',slots);
   const i=[...host.children].indexOf(tab),first=Math.max(0,Math.min(i-Math.floor((slots-1)/2),n-slots));
   host.scrollLeft=Math.round(first*host.clientWidth/slots);
  }else{
   box.hidden=true;box.hidden=host.scrollWidth<=host.clientWidth+1;
   const r=tab.getBoundingClientRect(),outer=host.getBoundingClientRect();
   if(tab.dataset.key==='plan')host.scrollLeft=0;
   else if(r.left<outer.left||r.right>outer.right)host.scrollLeft+=r.left-outer.left-(outer.width-r.width)/2;
  }
 }
 const views=$('wbViewPicker');
 views.addEventListener('change',()=>{
  const tab=[...$('tabs').children].find(b=>b.dataset.key===views.value);
  if(tab)tab.click();
 });
 window.addEventListener('resize',fitViews);
 function finish(){
  const {item,imported,mode}=read(),mine=item===imported;
  index(mine,mode);
  const title=$('title'),cap=title.querySelector('.wb-name');
  if(cap)cap.insertAdjacentHTML('beforeend','<span class="wb-badge '+(mine&&!item.teaching?'mine':'')+'">'+(mine?item.teaching?'工程演练':'我的工程':'示例 '+String(examples.find(t=>t.id===item.id)?.index??'').padStart(2,'0'))+'</span>');
  const head=title.querySelector('h1');if(head)head.title=item.name;
  const actions=title.querySelector('.actions');
  for(const [name,symbol] of [['config','settings'],['reset','undo']]){
   const el=actions?.querySelector('[data-act="'+name+'"]');
   if(el){el.setAttribute('aria-label',el.textContent);el.title=el.textContent;el.innerHTML=icon(symbol,15)+'<span>'+h(el.textContent)+'</span>'}
  }
  const tab=$('tabs').querySelector('.chosen');
  if(tab){
   tab.setAttribute('aria-current','page');
   title.dataset.view=tab.textContent;
   views.replaceChildren(...[...$('tabs').children].map(b=>new Option(b.textContent,b.dataset.key,false,b===tab)));
   fitViews();
  }
  document.title='SenseQ · '+(mine?'单板低功耗排障':item.name+' · 案例');
 }
 function act(name,key){
  if(name==='wbTry'){
   if($('panel').open)$('panel').close();
   const enc=new TextEncoder(),files=pack.tutorial.map(f=>{
    const data=enc.encode(f.text);
    return {webkitRelativePath:f.path,size:data.byteLength,arrayBuffer:async()=>data.buffer};
   });
   return openProject(files,false,true);
  }
  if(name==='wbJump')return jump(Number(key));
  if(name==='wbClear'){search.value='';list();search.focus()}
  if(name==='wbHide')hide();
  if(name==='wbBack')swap();
  if(name==='wbMenu'){
   const {prior}=read();
   showDialog('工具与记录',(sections.length>=3?indexHtml():'')+'<div class="wb-tools">'+entry('folder','打开工程文件夹','folder')+entry('open','导入网表','upload')+entry('resume','恢复排查记录','back')+
    (prior?entry('wbBack',prior.reset?'撤销重置':'切回 '+prior.item.name,'back'):'')+
    entry('export','导出当前记录','save')+entry('assembly','装配反查','chip')+entry('captures','公开实测波形','chart')+
    entry('print','打印排查报告','print')+entry('guide','使用说明','help')+'</div>');
  }
 }
 function hide(){welcome=false;$('wbWelcome').hidden=true}
 function leaving(){
  returnTo=null;hide();if(search.value){search.value='';list()}
 }
 const overlay=$('wbDrop'),busy=$('wbBusy');
 let dragCount=0,job=0;
 function dismiss(){dragCount=0;overlay.hidden=true}
 const files=e=>[...(e.dataTransfer?.types||[])].includes('Files');
 document.addEventListener('dragenter',e=>{
  if(!files(e))return;
  e.preventDefault();if($('panel').open)return;dragCount++;overlay.hidden=false;
 });
 document.addEventListener('dragover',e=>{
  if(!files(e))return;
  e.preventDefault();e.dataTransfer.dropEffect='copy';
  const other=!!e.target.closest?.('#rvDrop');overlay.querySelector('strong').textContent=other?'放下以读取新版工程':'放下以读取本地文件';
 });
 document.addEventListener('dragleave',e=>{if(files(e)&&--dragCount<=0)dismiss()});
 window.addEventListener('blur',dismiss);
 document.addEventListener('dragend',dismiss);
 function invalidate(){job++;busy.hidden=true;dismiss()}
 async function dropped(e){
  if($('panel').open)throw Error('请先应用或关闭当前窗口，再拖入文件。');
  const {item,result,mode}=read(),data=DeskDrop.pick(e.dataTransfer);
  const second=mode==='revision'&&e.target.closest?.('#rvDrop')&&!result.mux&&result.analysis.circuit.format==='JLCEDA'&&!item.intakeId;
  if(data.root){
   const tag=ticket(),current=++job;
   busy.textContent='正在读取工程目录…';busy.hidden=false;
   const live=()=>tag.current()&&job===current;
   try{
    const list=await DeskDrop.directory(data.root,live,ProjectFiles.limits.files);
    if(live())await openProject(list,!!second);
   }catch(err){if(job===current)throw err}
   finally{if(job===current)busy.hidden=true}
  }else if(second){ticket();await revision(data.file)}
  else await openFile(data.file);
 }
 document.addEventListener('input',e=>{if(e.target.closest('#main'))$('toast').hidden=true});
 document.addEventListener('drop',e=>{
  dismiss();if(!files(e)&&!e.dataTransfer?.files?.length)return;
  e.preventDefault();dropped(e).catch(showError);
 });
 return {menu,finish,act,leaving,invalidate,hide,icon,pinFrom,pinBack,picker};
}
