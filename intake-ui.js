'use strict';
(()=>{
 const el=k=>document.getElementById(k);
 const make=(tag,text)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n};
 const num=v=>String(+v.toPrecision(9));
 const unit=u=>u==='uA'?'µA':u;
 const items=[['budget','休眠目标'],['measured','修复前均值'],['error','单次绝对误差']];
 let board=null,practice=false,ticket=0,snapshot=null,active=false;
 function msg(key,s){el(key).hidden=!s;el(key).textContent=s||''}
 function buildReadings(){
   for(const [key,title]of items){
     const label=make('label'),row=make('div'),x=make('input'),u=make('select');
     row.className='measure';x.id=key;x.autocomplete='off';x.inputMode='decimal';x.placeholder='待填';x.setAttribute('aria-label',title);
     u.id=key+'Unit';u.setAttribute('aria-label',title+'单位');
     for(const a of ['uA','mA','nA','A'])u.add(new Option(unit(a),a));
     label.htmlFor=key;label.append(make('span',title));row.append(x,u);
     const wrap=make('div');wrap.append(label,row);el('readings').append(wrap);
   }
 }
 function chooseNet(id,title,selected=''){
   const s=make('select');s.id=id;s.setAttribute('aria-label',title);
   s.add(new Option('请选择',''));s.disabled=!board;
   if(board){
     const power=title!=='参考地',lead=power?board.likely:board.grounds,first=new Set(lead);
     const group=make('optgroup');group.label=power?'可能的电源，请核对':'常见地标识';
     for(const v of lead)group.append(new Option(v,v));
     if(lead.length)s.append(group);
     const all=make('optgroup');all.label='其他网络';
     const remaining=board.nets.filter(v=>!first.has(v));
     for(const v of remaining)all.append(new Option(v,v));if(remaining.length)s.append(all);
   }
   s.value=selected;return s;
 }
 function addPower(data={}){
   const first=!el('powerRows').childElementCount;
   const row=make('div'),label=(title,c)=>{const a=make('label');a.append(make('span',title),c);row.append(a)};
   row.className='powers';
   const s=chooseNet(first?'meter':'',first?'测量电源':'其他电源',data.net||'');s.className='net';label(first?'测量电源':'其他电源',s);
   for(const k of ['normal','sleep']){
     const x=make('input');x.className=k;x.autocomplete='off';x.disabled=!board;
     x.value=data[k]??'';x.placeholder=k==='sleep'?'电压或 Z':'可留空';
     label(k==='sleep'?'休眠 / V':'工作 / V',x);
   }
   if(first){const m=make('span','表位');m.className='meter';row.append(m)}
   else {
     const m=make('button','×');m.className='alt remove';m.setAttribute('aria-label','移除本行');
     m.onclick=()=>{row.remove();changed()};row.append(m);
   }
   el('powerRows').append(row);
 }
 function form(){
   const data={id:el('caseId').value.trim(),ground:el('ground').value,meter:el('meter').value};
   for(const [key]of items){data[key]=el(key).value;data[key+'Unit']=el(key+'Unit').value}
   data.rows=Array.from(document.querySelectorAll('.powers')).map(row=>Object.fromEntries(['net','normal','sleep'].map(k=>[k,row.querySelector('.'+k).value])));
   return data;
 }
 function summary(){
   const fields=form();
   try{
    const {budgetUA:b,measuredUA:m,errorUA:e}=Intake.readings(fields);
    const diff=m-b,state=ReadingBounds.budget(m,b,e);
    el('delta').textContent=(diff>0?'+':'')+num(diff)+' µA';
    el('summary').textContent='基准 '+num(m)+' ± '+num(e)+' µA，目标 '+num(b)+' µA。'+
      (state==='over'?'按填写的误差范围，读数超出目标。':state==='within'?'读数在目标内，无法作为超标案例。':'误差范围与目标重叠，需复核后再盲测。');
   }catch{
    el('delta').textContent='— µA';el('summary').textContent='三项读数填齐后显示误差范围。';
   }
 }
 function changed(){
   snapshot=null;el('preview').hidden=true;el('confirm').checked=false;el('export').disabled=true;
   el('netText').textContent='';el('envText').textContent='';el('netPreview').open=false;
   msg('alert','');msg('result','');summary();
 }
 function show(b=null,test=false){
   board=b;practice=test;active=false;el('file').value='';
   el('boardTitle').textContent=b?(test?'自建传感器板 · 演练':'已读取网表'):'拖入 .enet 文件';
   el('boardInfo').textContent=b?b.parts+' 个器件 · '+b.pins+' 个引脚 · '+b.nets.length+' 个接入网络':'保留原文件，另生成精简副本。';
   el('choose').textContent=b?'更换网表':'选择网表';el('mode').textContent=!b?'未加载':test?'合成演练':'自选网表';
   el('mode').className=test?'mock':'';
   el('caseId').value=test?'PRACTICE':'';el('caseId').readOnly=test;
   const initial={budget:'20',measured:'0.30',error:'2'};
   for(const [key]of items){el(key).value=test?initial[key]:'';el(key+'Unit').value=test&&key==='measured'?'mA':'uA'}
   el('ground').replaceWith(chooseNet('ground','参考地',b&&b.grounds.length===1?b.grounds[0]:''));
   el('powerRows').replaceChildren();addPower(test?{net:'VHOST',normal:3.3,sleep:3.3}:{});
   if(test)addPower({net:'VSENS',normal:3.3,sleep:0});
   el('add').disabled=!b;el('review').disabled=!b;
   el('facts').hidden=!b;el('facts').replaceChildren();
   if(b)for(const t of [b.parts+' 个器件',b.pins+' 个引脚',b.nets.length+' 个网络'])el('facts').append(make('span',t));
   msg('flags',test?'本例使用构造的 20 µA、0.30 mA 与 ±2 µA，只用于练习。':b?.issues.length?'以下字段可能含链接、联系方式或故障线索，请重点核对。'+b.issues.join('，'):'');
   msg('fileError','');changed();
 }
 async function load(files){
   const f=files[0],n=++ticket;
   if(!f)return;
   const many=files.length!==1;show();active=true;el('boardTitle').textContent='正在本机读取…';
   try{
    if(many)throw Error('请一次只选择一份 .enet 网表');
    if(!/\.(?:enet|json)$/i.test(f.name)||!f.size||f.size>Intake.maxSize)throw Error('请选择 16 MiB 以内的 .enet 或同格式 JSON 文件');
    const buf=await f.arrayBuffer();if(n!==ticket)return;
    let obj;
    try{obj=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(buf))}catch{throw Error('读取失败，请核对 UTF-8 格式及网表 JSON 内容')}
    const prepared=Intake.prepare(obj);if(n===ticket)show(prepared);
   }catch(e){if(n===ticket){show();msg('fileError',e.message)}}
 }
 function review(){
   changed();
   try{
     if(active||!board)throw Error('请先完成网表读取');
     const data=form(),env=Intake.config(board,data);
     if(ReadingBounds.budget(env.measuredUA,env.budgetUA,env.errorUA)!=='over')throw Error('计入仪表误差后还不能确认超标，先复核测量记录。');
     snapshot=JSON.stringify(data);
     el('fileList').textContent=data.id+'.enet　＋　'+data.id+'.json';
     el('envText').textContent=Intake.packText(env);
     el('netText').textContent=Intake.packText(board.clean);
     el('export').textContent='下载 '+data.id+'.zip';el('preview').hidden=false;
     el('preview').scrollIntoView({block:'nearest'});
   }catch(e){msg('alert',e.message)}
 }
 function download(){
   const data=form();
   if(!snapshot||snapshot!==JSON.stringify(data)||!el('confirm').checked){
     changed();msg('alert','内容已变动，请重新预览并确认。');return;
   }
   try{
    const bytes=Intake.zip(board,data);
    const url=URL.createObjectURL(new Blob([bytes],{type:'application/zip'}));
    const a=make('a');a.href=url;a.download=data.id+'.zip';document.body.append(a);a.click();a.remove();
    setTimeout(()=>URL.revokeObjectURL(url),30000);
    msg('result','已生成 '+data.id+'.zip。'+(practice?'仅供演练。':'请保留答案和复测资料。')+'没有自动发送任何文件。');
   }catch(e){msg('alert',e.message)}
 }
 buildReadings();show();
 el('review').onclick=review;
 el('confirm').onchange=()=>{el('export').disabled=!el('confirm').checked||!snapshot};
 el('export').onclick=download;
 el('sample').onclick=()=>{ticket++;show(Intake.prepare(EXAMPLE),true)};
 el('reset').onclick=()=>{ticket++;show();el('choose').focus()};
 el('choose').onclick=()=>el('file').click();el('file').onchange=()=>load(el('file').files);
 el('add').onclick=()=>{if(!board||active)return;
   if(el('powerRows').childElementCount>=board.nets.length-1){msg('alert','没有其他电源可添加，请核对已选项');return}
   addPower();changed();el('powerRows').lastElementChild.querySelector('select').focus()};
 for(const name of ['input','change'])document.querySelector('.flow').addEventListener(name,e=>{if(e.target!==el('file'))changed()});
 for(const name of ['dragover','drop'])document.addEventListener(name,e=>e.preventDefault());
 for(const name of ['dragover','dragleave','drop'])el('drop').addEventListener(name,e=>{
    el('drop').classList.toggle('active',name==='dragover');
    if(name==='drop')load(e.dataTransfer.files);
 });
 // Restore no prior private data on a back-forward navigation.
 window.addEventListener('pagehide',()=>{ticket++;show()});
})();
