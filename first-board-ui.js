'use strict';
// Uses the same raw netlist, board identity and checked coordinates as Assembly.
function FirstBoardUI({$,h,download,notice}){
 const A=AssemblyReport,K=ColdCheck,home=$('firstBoard');
 const settings={tol:1,errPct:.5,errOhm:2,sourceErrorMV:5,meterMOhm:10,meterTolerancePct:1,meterErrorMV:2};
 const states={inside:'在范围内',border:'误差重叠',range:'复核量程',different:'需复核',compatible:'与按图相容'};
 const steps={sort:'焊前分料',ohm:'断电查阻值',voltage:'分压复核'};
 let b,source,z,mode,focus,rows,side=1,flags,loose=[],stage='',token=0,touch=false;
 const memo=new Map();
 const btn=(a,label,k='',cls='')=>'<button type="button" class="'+cls+'" data-cold="'+h(a)+'" data-id="'+h(k)+'">'+h(label)+'</button>';
 const box=(id,label,v='',holder='')=>'<label><span>'+h(label)+'</span><input type="text" id="fc'+h(id)+'" autocomplete="off" spellcheck="false" value="'+h(v)+'" placeholder="'+h(holder)+'"></label>';
 const val=id=>$('fc'+id).value.trim();
 const number=(id,unit)=>DeskUnits.parse(val(id),unit,$('fc'+id).labels[0].firstChild.textContent);
 const readOhm=()=>/^OL$/i.test(val('Value'))?'OL':number('Value','ohm');
 const error=txt=>{const el=$('fcError');el.textContent=txt||'';el.hidden=!txt};
 const current=()=>mode==='voltage'?z.model.volts:z.model.probes;
 const format=n=>n==='OL'?'OL':A.ohm(n);
 const band=(x,v=false)=>x?A.range(x,v?'mV':'Ω',2):'未判定';
 const getPoint=()=>current().find(t=>t.id===focus)||current()[0];
 function active(){
   if(!b||!source)return;
   memo.set(b.id,{rows,mode,focus,flags,touch});
 }
 function show(board,project){
   const model=K.plan(board.c);if(!model.ok)throw Error(model.reason);
   token++;b=board;source=project;side=1;loose=[];stage='';
   const saved=memo.get(b.id);
   rows=saved?.rows||[];mode=saved?.mode||'sort';focus=saved?.focus||model.probes[0].id;touch=saved?.touch||false;
   flags=saved?.flags||{...settings};z=K.summarize(b,rows);
   document.body.classList.add('first-only');
   home.hidden=false;window.scrollTo(0,0);render();
 }
 function close(){
   active();token++;home.hidden=true;home.innerHTML='';document.body.classList.remove('first-only');window.scrollTo(0,0);
 }
 function settingsHtml(){
   const cfg=(id,label)=>box(id,label,flags[id]);
   return '<details class="fc-set"><summary>仪表与公差　<span>按实际量程核对</span></summary><p>下面是可修改的假设值。每笔记录会保留当时的设置。元件公差取网表与输入中的较大值。</p>'+
     '<div>'+cfg('tol','电阻公差下限 (%)')+(mode==='voltage'?
       cfg('sourceErrorMV','供电误差与漂移 ±mV')+cfg('meterErrorMV','分压读数误差 ±mV')+cfg('meterMOhm','电压档内阻 (MΩ)')+cfg('meterTolerancePct','内阻公差 (%)'):
       cfg('errPct','读数比例误差 ±%')+cfg('errOhm','附加误差与表线 ±Ω'))+'</div></details>';
 }
 function readFlags(){
   const out={...flags};
   for(const k of Object.keys(flags))if($('fc'+k)){
     const s=val(k);if(!s||!Number.isFinite(+s)||+s<0)throw Error('请展开仪表与公差，核对误差和量程。');out[k]=+s;
   }
   return out;
 }
 function form(){
   const voltage=mode==='voltage',sort=mode==='sort',m=z.model,p=getPoint(),v=m.port;
   const top=sort?'量一只散件，找对应位号':voltage?'核对 '+p.top+' 与 '+p.bottom+' 的分压':'测 '+p.id+'　'+A.ohm(p.ohms);
   const jp=m.volts.map(t=>t.id).filter(t=>t!==p.id);
   const detail=sort?'用万用表电阻档测未装板的电阻。相同阻值会列出所有位置，分料结果不会写入板上记录。':
     voltage?'只录入已按图安全取得的稳态电压。'+v.feeds[0]+' 为输入端，禁止用跳帽短接电源。断电换线，'+v.id+' 接通，'+p.id+' 接通'+(jp.length?'，'+jp.join('、')+' 断开':'')+'。黑表笔留在 '+p.black+'。':
     '取下全部跳帽'+(v?'（包括 '+v.id+'）':'')+'，断开供电、外接线及其他仪器。确认无残余电压后再用电阻档。';
   const guards=sort?'':('<label class="fc-check"><input id="fcVerified" type="checkbox"'+(stage==='ohm'&&!voltage?' checked':'')+'><span>'+
      (voltage?'确认原图电压、接表位置和本次跳帽状态，读数来自同一工况':'确认已断电、无残压，全部跳帽和外接线已取下')+'</span></label>');
   const ask=sort?'散件阻值 (Ω)':voltage?p.red+' 分压 (mV)':p.id+' 表显阻值 (Ω)';
   const inputs=(voltage?box('Source',v.point+' 供电 (V)','','实测值，留意漂移'):'')+box('Value',ask,'',voltage?'mV 或带单位的 V':'可输入 7.5k、7500 或 OL');
   const badges=sort?'':'<div class="fc-probes"><span>红表笔 <b>'+h(p.red)+'</b></span><span>黑表笔 <b>'+h(p.black)+'</b></span></div>';
   return '<form id="fcForm"><h2>'+h(top)+'</h2>'+badges+'<p>'+h(detail)+'</p>'+guards+
     '<div class="fc-values">'+inputs+'</div>'+settingsHtml()+'<div id="fcError" role="alert" hidden></div>'+
     '<div class="actions"><button class="primary" id="fcSubmit" type="submit">'+(sort?'匹配位号':'保存并复算')+'</button>'+
     (sort?btn('mode','开始查整板','ohm'):btn('next','下一个未测点'))+'</div><div aria-live="polite" id="fcAnswer"></div></form>';
 }
 function layout(){
   const sort=mode==='sort',v=mode==='voltage',q=getPoint(),ids=sort&&loose.length?loose:v?[q.top,q.bottom,q.id]:[q.id];
   const probe=sort?null:q;
   const target=$('fcLayout');
   const summary=sort?'按位号核对安装位置':q.red+'　→　'+q.black;
   target.innerHTML='<div class="row"><h2>'+h(summary)+'</h2><div class="actions">'+(b.map.ok?
     btn('flip',side===1?'顶面 · 切到底面':'底面 · 切回顶面'):'')+'</div></div>'+
     (b.map.ok?'<div id="fcMap">'+AssemblyMap.draw(b.map,probe,side,false,ids,true,'fcDots')+'</div><p id="fcPad">'+b.map.matched+' 个焊盘与网表一致。'+(side===1?'顶面视角。':'底面视角，已水平镜像。')+'选焊盘查看脚号和网络。</p>':
     '<div class="fc-nomap"><b>按网表定位</b><p>没有与该工程核对过的 PCB 坐标。请按位号和脚号找点。</p>'+
       (v?h(q.top+' → '+q.node+' → '+q.bottom):h(q.a+' → '+q.id+' → '+q.b))+'</div>');
 }
 function table(){
   const v=mode==='voltage',m=z.model;
   const head=v?['工况','分压对','红笔 / 黑笔','最近分压','与按图比较']:['位号','按图阻值','红笔 / 黑笔','最近阻值','与按图比较'];
   return '<div class="row"><h2>'+(v?'分压检查':'逐位号核对')+'</h2><small>'+(v?z.live.size:z.last.size)+' / '+current().length+' 已记录</small></div>'+
     '<div class="fc-table"><div class="fc-tablehead">'+head.map(t=>'<span>'+t+'</span>').join('')+'</div>'+current().map(q=>{
       const a=(v?z.live:z.last).get(q.id),r=rows.findLast(t=>t.id===q.id&&t.kind===(v?'voltage':'ohm'));
       return '<button type="button" data-cold="select" data-id="'+h(q.id)+'" aria-pressed="'+(mode==='sort'&&loose.length?loose.includes(q.id):q.id===focus)+'"><b>'+h(q.id)+'</b><span>'+
          h(v?q.top+' / '+q.bottom:A.ohm(q.ohms))+'</span><small>'+h(q.red+' / '+q.black)+'</small><span>'+
          (r?v?h(r.mv)+' mV':h(format(r.ohms)):'—')+'</span><span class="'+(a?.state==='different'?'fc-bad':'')+'">'+(a?states[a.state]:'未测')+'</span></button>';
     }).join('')+'</div>'+(m.blocked.length?'<p>以下电阻还有并联通路，未据表显值判断单只阻值。'+h(m.blocked.join('、'))+'</p>':'');
 }
 function cross(){
   const swaps=z.swaps.map(ids=>'<p><b>'+h(ids.join(' 与 '))+' 的实测区间互相匹配</b>　先核对这两个位置是否拿反。换料后请另建记录。</p>');
   const rows=z.compare.map(q=>'<p><b>'+h(q.id)+'　'+q.before+' 种 → '+q.labels.length+' 种</b>　再按 '+h(q.tested.join('、'))+' 的断电阻值筛选。'+
     (q.labels.length?h(q.labels.slice(0,5).join('、'))+(q.labels.length>5?' 等':'')+'。':'条件有冲突，复查外接线、跳帽、量程和多处错装。')+'</p>');
   return [...swaps,...rows].join('');
 }

 function describe(a){
   if(a.kind==='voltage'){
     const follow=a.candidates.filter(t=>t.kind==='unknown').map(t=>A.short(t));
     return (a.expected?'按图应在 '+band(a.expected,true)+'。':'')+a.verdict+'。'+
       (a.state==='compatible'?'当前点相容，其余位置仍需核对。':
       (follow.length?'另有 '+follow.join('、')+'。':'')+(z.last.has(a.p.top)&&z.last.has(a.p.bottom)?'结合下方断电结果复核。':'先断电查 '+a.p.top+' 和 '+a.p.bottom+'。'));
   }
   if(!a.actual)return '表显 OL。核实量程、接触和焊点，不能单凭 OL 判定开路。';
   return '按图 '+band(a.expected)+'，读数含误差 '+band(a.actual)+'。'+
     (a.state==='border'?'误差带相交，复核量程和表线补偿。':a.state==='different'?a.values.length?'读数也可能属于 '+a.values.join('、')+'。':'未找到相符位号，复核阻值、焊接和读数单位。':'已测区间在所设公差范围内。');
 }
 function history(){
   const s=cross();
   return '<div class="row"><h2>首测记录</h2><small>'+rows.length+' 笔手录 · 未独立核验</small></div>'+
     (s?'<div class="fc-report">'+s+'<p>同一块板、未返工才可交叉比较。结果只在列出的单处装配偏差范围内有效。</p></div>':'')+
     (rows.length?z.all.map((a,i)=>'<div class="fc-log"><b>'+h(a.p.id)+'　'+(a.kind==='voltage'?h(rows[i].mv)+' mV':h(format(rows[i].ohms)))+'</b><p>'+h(describe(a))+'</p>'+
       btn('remove','移除第 '+(i+1)+' 笔',String(i),'link')+'</div>').reverse().join(''):'<p>尚无读数。记录只保留在当前页面，关闭前请导出 JSON。</p>');
 }
 function render(){
   const p=z.model,v=mode==='voltage',n=source.firstLabel||source.name;
   home.innerHTML='<div class="fc-bar"><div class="wrap row"><div class="logo">SenseQ <span>单板首测</span></div><div class="actions">'+
     btn('restore','恢复记录')+btn('save','导出 JSON')+btn('print','打印记录单')+btn('exit','装配反查')+'</div></div></div>'+
     '<div class="wrap"><div class="fc-header"><h1>'+h(n)+'</h1><p>'+p.probes.length+' 只电阻可以断电单测'+(p.volts.length?'　·　'+p.volts.length+' 组分压可复核':'')+
       '　·　仅在本机处理</p></div>'+
     '<nav aria-label="首测步骤">'+Object.entries(steps).filter(([k])=>k!=='voltage'||p.volts.length).map(([k,v],i)=>
       '<button type="button" data-cold="mode" data-id="'+k+'" aria-pressed="'+(mode===k)+'">'+(i+1)+'　'+v+'</button>').join('')+'</nav>'+
     '<div class="fc-pair"><section id="fcLayout"></section>'+form()+'</div>'+
     '<section id="fcTable">'+table()+'</section>'+
     '<section id="fcHistory">'+history()+'</section>'+
     '<details class="fc-limits"><summary>为什么这些位置可以测</summary><p>只接收正阻值电阻和可完全断开的接口。假设外接线和跳帽全部移除，逐个移去被测电阻。如果两端仍通过其他电阻相连，就不将该位号列为可直测对象。工具不能验证实物是否带电，也不能排除焊桥和表笔接触问题。</p>'+
     '<p>分压复核独立使用各次录入的供电和表计条件。每个位号以最近一笔为准。交叉筛选只检查对应两只电阻的区间，不把电压换算成整板电流。返工前先导出，再重新打开空白页。</p></details>'+
     '<footer>SenseQ　'+h(b.id)+'　·　请核对引脚、量程和仪表误差</footer></div>'+
     '<input type="file" id="fcRestore" hidden accept=".json"><div id="fcPaper"></div>';
   layout();$('fcForm').onsubmit=submit;
   $('fcRestore').onchange=restore;
   $('fcValue').oninput=()=>{error('');if(mode==='sort'){$('fcAnswer').textContent='';loose=[];layout();$('fcTable').innerHTML=table()}};
   $('fcPaper').innerHTML=paper();
   home.classList.toggle('fc-no-rows',!rows.length);
   active();
   if(v&&[...z.last.values()].some(x=>x.state==='different'||x.state==='range'))error('断电检查尚有异常，先核对并排除问题。此处仅可复核已有电压记录。');
 }
 function paper(){
   const m=z.model,p=m.port;
   const line=(a,b,c,d='')=>'<tr>'+[a,b,c,d].map(x=>'<td>'+h(x)+'</td>').join('')+'</tr>';
   return '<h1>SenseQ　'+h(source.name)+'　首测单</h1><p>板号 __________　日期 __________　万用表型号 / 量程 ____________________</p>'+
    '<h2>断电查阻值</h2><p>断开电源、其他仪器及所有外接线，取下全部跳帽，确认无残压。使用电阻档。</p>'+
    '<table>'+line('位号','红表笔 / 黑表笔','标称值','读数 / 误差')+m.probes.map(t=>line(t.id,t.red+' / '+t.black,A.ohm(t.ohms))).join('')+'</table>'+
    (m.volts.length?'<h2>分压核对</h2><p>断电换线。'+h(p.feeds[0])+' 是电源输入，不可短接。'+h(p.id)+' 接通，每次只接通下表指定的工况跳帽。电压档，黑笔 '+h(p.ref)+'。</p>'+
    '<table>'+line('工况','供电 '+p.point+' (V)','红表笔','分压 (mV)')+m.volts.map(t=>line(t.id,'',t.red)).join('')+'</table>':'')+
    (b.map.ok?'<div id="fcPrintMap">'+AssemblyMap.draw(b.map,null,1,false,[],true,'paperDots')+'</div>':'')+
    '<p>同一块板返工后重新记录。空白处待填，不作为测量证据。</p>';
 }
 function setMode(next,id){
   const was=mode;
   mode=next;focus=id||current()[0].id;loose=[];if(was!==mode)stage='';
   render();home.querySelector('nav').scrollIntoView({block:'start'});
   if(id)$('fcValue').focus({preventScroll:true});
 }
 function submit(e){
   e.preventDefault();
   try{
     error('');const id=getPoint().id,f=readFlags();
     if(mode==='sort'){
       const x=readOhm(),q=K.match(z.model,x,f.errPct,f.errOhm,f.tol);
       flags=f;loose=q.values;layout();$('fcTable').innerHTML=table();active();
       $('fcAnswer').innerHTML='<strong>'+h(format(x))+'　'+h(loose.length?'可核对 '+loose.join('、'):x==='OL'?'请核对量程与接触':'没有相符位号')+'</strong>'+
         (loose.length?'<p>'+h(loose.map(k=>k+'　'+A.ohm(z.model.probes.find(t=>t.id===k).ohms)).join('　·　'))+'</p>':'');
       $('fcValue').select();$('fcAnswer').scrollIntoView({block:'nearest'});return;
     }
     const yes=$('fcVerified').checked;
     if(!yes)throw Error(mode==='ohm'?'请先确认断电、无残压，已移除所有跳帽和外接线。':'请确认电压测量条件和开关位置。');
     const row=mode==='ohm'?{kind:'ohm',id,ohms:readOhm(),isolated:true,...f}:
       {kind:'voltage',id,mv:number('Value','mV'),sourceV:number('Source','V'),confirmed:true,...f};
     const next=rows.concat(row);
     const result=K.summarize(b,next),a=result.all.at(-1);
     rows=next;z=result;flags=f;stage=mode==='ohm'?'ohm':'';touch=true;render();
     $('fcAnswer').innerHTML='<strong>'+h(id+'　'+states[a.state])+'</strong><p>'+h(describe(a))+'</p>'+cross()+
       (mode==='voltage'&&a.state==='different'?btn('check','断电复核 '+a.p.top,a.p.top,'link'):'');
     $('fcAnswer').scrollIntoView({block:'nearest'});
   }catch(e){error(e.message);$('fcError').scrollIntoView({block:'nearest'})}
 }
 async function restore(e){
   const v=e.target.files[0];if(!v)return;
   const index=++token,stamp=rows;
   try{
     if(v.size>512*1024)throw Error('记录不可大于 512 KiB。');
     const obj=JSON.parse((await v.text()).replace(/^\uFEFF/,''));
     if(index!==token||stamp!==rows||!e.target.isConnected)return;
     const ready=K.restore(b,obj),result=K.summarize(b,ready);
     if(rows.length&&!window.confirm('恢复文件将替换当前首测记录，继续吗？'))return;
     rows=ready;z=result;touch=false;stage='';mode=rows.at(-1)?.kind||'ohm';focus=rows.at(-1)?.id||current()[0].id;render();
     notice('已重新计算 '+rows.length+' 笔记录。');$('fcHistory').scrollIntoView({block:'center'});
   }catch(err){if(index===token)error('保留原记录。'+err.message)}finally{e.target.value=''}
 }
 home.addEventListener('click',e=>{
   const pad=e.target.closest('[data-pad]');
   if(pad){const t=b.map.pads[+pad.dataset.pad];if(t)$('fcPad').textContent=t.key+'　'+t.net+'　X '+t.x+'　Y '+t.y+' mil';return}
   const el=e.target.closest('[data-cold]');if(!el)return;
   const a=el.dataset.cold,id=el.dataset.id;
   try{
     if(a==='mode')setMode(id);
     if(a==='select')setMode(mode,id);
     if(a==='check')setMode('ohm',id);
     if(a==='flip'){side=side===1?2:1;layout()}
     if(a==='exit')close();
     if(a==='print')window.print();
     if(a==='next'){
       const done=mode==='voltage'?z.live:z.last,items=current();
       const i=items.findIndex(t=>t.id===focus),next=[...items.slice(i+1),...items.slice(0,i+1)].find(t=>!done.has(t.id));
       if(next)setMode(mode,next.id);else $('fcHistory').scrollIntoView({block:'start'});
     }
     if(a==='remove'){
       const next=rows.filter((_,i)=>i!==+id);z=K.summarize(b,next);rows=next;touch=true;render();
     }
     if(a==='save'){
       download('SenseQ-首测-'+b.id+'.json',JSON.stringify(K.record(b,rows),null,2),'application/json');touch=false;active();
     }
     if(a==='restore')$('fcRestore').click();
   }catch(err){error(err.message)}
 });
 return {show,close};
}
