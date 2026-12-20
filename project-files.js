'use strict';
// Read a bounded subset of the Pro directory format. Only electrical data and
// coordinates leave this module. Do not evaluate formulas or load external assets.
const ProjectFiles=(()=>{
 const MiB=1048576,limits={index:2*MiB,page:24*MiB,total:64*MiB,files:50000,records:420000,pins:60000,lines:100000};
 const plain=x=>!!x&&typeof x==='object'&&!Array.isArray(x);
 function check(ok,msg){if(!ok)throw Error(msg+'。请保留完整工程，或在嘉立创 EDA 专业版导出 JLCEDA 原理图网表 .enet。')}
 function clean(x,name,max=255){
  check((typeof x==='string'||typeof x==='number')&&String(x).trim()&&String(x).length<=max&&!/[\0-\x1f\x7f\u202a-\u202e\u2066-\u2069]/.test(x),name+'缺失或格式异常');
  return String(x).trim();
 }
 function segment(x){
  const n=clean(x,'文件名',180);
  check(n===x&&!/[\\/:*?"<>|]/.test(n)&&!/[. ]$/.test(n)&&!/^(?:con|prn|aux|nul|com\d|lpt\d)(?:\.|$)/i.test(n),'工程索引含非常规文件名');
  return n;
 }
 function decode(buffer){try{return new TextDecoder('utf-8',{fatal:true}).decode(buffer)}catch{check(false,'需要 UTF-8 文本工程')}}
 function parse(t,hint){try{return JSON.parse(t)}catch{check(false,hint+' 的 JSON 不完整或版本不受支持')}}
 function manifest(content){
  const p=parse(content.replace(/^\uFEFF/,''),'工程索引')?.profile;
  check(plain(p?.schematics)&&plain(p.sheets),'请选择包含 .eprj3 和 sch 的工程根目录');
  const groups=new Map(),used=new Set();
  for(const [id,s] of Object.entries(p.schematics)){
   check(id&&id===s?.uuid,'原理图标识不一致');
   const name=segment(s.name);
   check(!used.has(name.toLowerCase()),'多个原理图使用了同名目录');used.add(name.toLowerCase());
   groups.set(id,{id,name,pages:[]});
  }
  check(groups.size&&groups.size<=128,'工程中需要有 1 至 128 个常规原理图');
  for(const [id,s] of Object.entries(p.sheets)){
   const g=groups.get(s?.schematic_uuid);
   check(id&&id===s?.uuid&&g,'图页归属或标识不一致');
   const name=segment(s.title),file='sch/'+g.name+'/'+name+'.esch2';
   check(!used.has(file.toLowerCase()),'图页名称冲突');used.add(file.toLowerCase());
   g.pages.push({name,id,file,index:Number(s.zIndex)||0});
  }
  for(const g of groups.values()){
   check(g.pages.length<=128,'单份原理图超过 128 页');
   g.pages.sort((a,b)=>a.index-b.index||a.name.localeCompare(b.name));
  }
  const list=[...groups.values()].filter(g=>g.pages.length);
  check(list.length,'原理图没有可读图页');return list;
 }
 function select(list,page){
  if(page!=null){
   const g=list.find(g=>g.pages.some(p=>p.id===page));
   check(g,'--page 指定的图页不存在');return g;
  }
  if(list.length!==1)throw Error('工程含多份原理图，请用 --page 选择其中一页，将合并该原理图内所有图页。可选 '+list.map(g=>g.name+' ('+g.pages[0].id+')').join('、'));
  return list[0];
 }
 function attributes(doc,id){return doc.attrs.get(id)||Object.create(null)}
 function records(body,page,state){
  const docs=new Map();let doc;
  for(const row of body.split(/\r?\n/)){
   const line=row.trim();if(!line)continue;
   check(++state.records<=limits.records&&line.length<=8*MiB,'记录数量或长度超限');
   const at=line.indexOf('||');check(at>0,page.name+' 缺少记录分隔符');
   const head=parse(line.slice(0,at),page.name),data=line.slice(at+2).replace(/\|$/,'');
   const type=head?.type,id=head?.id;
   check(type,'图页有无类型记录');
   if(type==='DOCHEAD'){
    const m=parse(data,page.name);
    check(m?.uuid&&!docs.has(m.uuid)&&['SYMBOL','DEVICE','FOOTPRINT','SCH_PAGE'].includes(m.docType),'图页含不支持或重复的文档');
    doc={type:m.docType,attrs:new Map(),ids:new Set(),pins:[],parts:[],wires:[],lines:[],units:0};
    docs.set(m.uuid,doc);continue;
   }
   check(doc,'图页缺少文档头');
   if(doc.type==='FOOTPRINT'||(doc.type==='DEVICE'&&type!=='META'))continue;
   const k=type+'\0'+id;
   check(!doc.ids.has(k),'图页含重复记录，需通过客户端整理');doc.ids.add(k);
   if(!data||data==='null')continue; // tombstones in saved Pro files
   if(doc.type==='SYMBOL'&&!['META','ATTR','PIN','PART'].includes(type))continue;
   const b=parse(data,page.name);
   check(plain(b),'图页记录格式异常');
   if(type==='META'){check(!doc.meta,'图页文档存在多份属性');doc.meta=b;continue}
   const rid=clean(id,'图元 ID');
   if(type==='ATTR'){
    if(!b.parentId)continue;
    const a=attributes(doc,b.parentId),key=clean(b.key,'属性名');
    check(!Object.hasOwn(a,key)||a[key]===b.value,'同一对象含冲突属性 '+key);
    a[key]=b.value;doc.attrs.set(b.parentId,a);
   }else if(type==='PIN'&&doc.type==='SYMBOL')doc.pins.push({id:rid,b});
   else if(type==='PART'&&doc.type==='SYMBOL')doc.units++;
   else if(type==='COMPONENT')doc.parts.push({id:rid,b});
   else if(type==='WIRE')doc.wires.push({id:rid,b});
   else if(type==='LINE')doc.lines.push({id:rid,b});
   else check(['CANVAS','RECT','TEXT','CIRCLE','ARC','POLYGON','POLYLINE','ELLIPSE','IMAGE','BEZIER'].includes(type),'暂不支持图元 '+String(type).slice(0,40));
  }
  const sheet=docs.get(page.id);
  check(sheet?.type==='SCH_PAGE'&&[...docs.values()].filter(d=>d.type==='SCH_PAGE').length===1&&sheet.meta?.title===page.name&&sheet.meta.schematic===state.group.id,'图页身份与工程索引不符 '+page.name);
  return {sheet,docs};
 }
 const keys=new Set(('Designator|位号|Value|Resistance|Capacitance|阻值|容值|值|Name|Manufacturer Part|Manufacturer Part Number|MPN|制造商编号|制造商料号|厂家型号|制造商型号|Supplier Part|Supplier ID|LCSC Part #|LCSC Part|立创编号|供应商编号|立创商城编号|LCSC|DNP|Assembly|Populate|Mount|贴装|Supplier Footprint|封装|Tolerance|精度|容差|Power(Watts)|Rated Power|额定功率|Voltage Rated|Rated Voltage|额定电压|DC Resistance|Supply Voltage（Single）|Supply Voltage(Single)|Contact Current|触点电流|接点电流|Description|LCSC Part Name|Manufacturer|Type|Voltage-Supply(Max)|Add into BOM|Convert to PCB').split('|'));
 function libraryName(v){
  if(typeof v==='string'&&v.startsWith('{'))return parse(v,'器件属性')?.name;
  if(plain(v))return v.name;
  return v;
 }
 function properties(a,b,device){
  const p={};
  for(const obj of [device?.meta?.attributes,a]){
   for(const [key,value] of Object.entries(obj||{})){
    if(value==null||!keys.has(key))continue;
    check(['string','number','boolean'].includes(typeof value)&&String(value).length<=8192,'器件属性异常');p[key]=value;
   }
  }
  p.Designator=clean(a.Designator||a['位号'],'位号',100);
  check(!p.Designator.includes('?')&&!a['Reuse Block'],'请先分配位号并展开复用模块');
  const pkg=libraryName(b.attrs?.FootprintName)||libraryName(device?.meta?.attributes?.FootprintName);
  if(pkg)p.FootprintName=clean(pkg,'封装名');
  const name=libraryName(b.attrs?.DeviceName)||device?.meta?.title;
  if(name)p.DeviceName=clean(name,'器件名称');
  return p;
 }

 // Integer coordinates prevent adjacent points from being merged by rounding.
 const scale=10000;
 function unit(x){
  const t=x*scale;
  check(typeof x==='number'&&Number.isFinite(x)&&Math.abs(x)<=1e7&&Math.abs(t-Math.round(t))<0.00002,'图元坐标超出支持精度');
  return Math.round(t);
 }
 function Y(o,y){check([undefined,'up','down'].includes(o.yAxisDirection),'未知坐标方向');return o.yAxisDirection==='up'?unit(y):-unit(y)}
 function position(o,p){
  let x=unit(p.x),y=Y(p,p.y);
  const r=o.rotation??0;
  check(Number.isInteger(r)&&r%90===0&&(o.isMirror==null||typeof o.isMirror==='boolean'),'只支持直角旋转与普通镜像');
  switch((r%360+360)%360){
   case 90:[x,y]=[-y,x];break;
   case 180:[x,y]=[-x,-y];break;
   case 270:[x,y]=[y,-x];break;
  }
  if(o.isMirror)x=-x;
  return [x+unit(o.x),y+Y(o,o.y)];
 }
 function netName(v){
  const s=clean(v,'网络名');
  check(s===v&&!/^(?:=\{|[\s])/.test(s),'网络名需要在客户端求值');
  return s;
 }
 function scalarPin(d,key){return d[key]==null?'':String(d[key]).trim()}
 function loadPage(body,page,state){
  const {docs,sheet}=records(body,page,state);
  const parts=[],segments=[],symbols=[],groups=new Map(),points=new Map();
  function at(x,y){
   const key=x+','+y;
   if(!points.has(key))points.set(key,{x,y,pins:[],links:new Set(),names:new Set()});
   return points.get(key);
  }
  for(const {id,b} of sheet.parts){
   const a=attributes(sheet,id),device=docs.get(a.Device),symbol=docs.get(a.Symbol||device?.meta?.attributes?.Symbol);
   check(symbol?.type==='SYMBOL'&&symbol.meta,'缺少内置符号 '+(a.Designator||''));
   const type=symbol.meta.docType;
   if(type===20){check(!symbol.pins.length&&!a.Designator,'图框包含电气内容');continue}
   if(type===18||type===19){
    check(symbol.pins.length===1&&!a.Designator,'不支持多引脚或有位号的网络标识');
    const [x,y]=position(b,symbol.pins[0].b),name=netName(a['Global Net Name']||a.Name);
    at(x,y).names.add(name);symbols.push({name,x:x/scale,y:y/scale});continue;
   }
   check(type===2&&symbol.units<=1&&symbol.pins.length,'暂不支持多单元、层次模块或无引脚器件 '+(a.Designator||''));
   check(device?.type==='DEVICE'&&device.meta,'缺少内置器件 '+(a.Designator||''));
   const props=properties(a,b,device),ref=props.Designator;
   check(!state.refs.has(ref)&&state.refs.size<10000,'重复位号或器件过多 '+ref);
   state.refs.add(ref);
   const pinInfoMap=Object.create(null),part={ref,x:unit(b.x)/scale,y:Y(b,b.y)/scale,pins:[]};
   for(const {id:pid,b:pin} of symbol.pins){
    const attrs=attributes(symbol,pid);
    check(pin.display!==false&&!attrs['Global Net Name']&&!attrs.NET,'存在隐藏引脚或隐式电源 '+ref);
    const no=clean(scalarPin(attrs,'Pin Number'),'引脚编号',100),name=scalarPin(attrs,'Pin Name');
    check(name.length<=255&&!Object.hasOwn(pinInfoMap,no)&&++state.pinCount<=limits.pins,'器件脚号重复、脚名过长或引脚过多 '+ref);
    const [x,y]=position(b,pin);
    const terminal=pinInfoMap[no]={number:no,name,net:''};
    at(x,y).pins.push(terminal);
    part.pins.push({no,x:x/scale,y:y/scale});
   }
   parts.push(part);state.raw.components['sq'+state.refs.size]={props,pinInfoMap};
  }
  for(const {id} of sheet.wires){
   const a=attributes(sheet,id);
   const key=a.NET?netName(a.NET):'';
   groups.set(id,{key,labels:new Set(key?[key]:[]),points:new Set(),lines:[],name:''});
  }
  const byX=new Map(),byY=new Map();
  for(const pt of points.values()){
   if(!byX.has(pt.x))byX.set(pt.x,[]);byX.get(pt.x).push(pt);
   if(!byY.has(pt.y))byY.set(pt.y,[]);byY.get(pt.y).push(pt);
  }
  for(const {b} of sheet.lines){
   if(!b.lineGroup)continue; // drawing primitive
   const w=groups.get(b.lineGroup);check(w,'导线没有可识别的网络分组');
   const x1=unit(b.startX),x2=unit(b.endX),y1=Y(b,b.startY),y2=Y(b,b.endY);
   check((x1!==x2||y1!==y2)&&++state.lineCount<=limits.lines,'存在零长度线段或导线数超限');
   const line={x1:x1/scale,y1:y1/scale,x2:x2/scale,y2:y2/scale,net:''};
   segments.push(line);w.lines.push(line);
   // WIRE identity, not a crossing on screen, defines a saved wire. A pin
   // or power symbol may also touch the interior of one of its segments.
   const candidates=x1===x2?byX.get(x1)||[]:y1===y2?byY.get(y1)||[]:points.values();
   for(const pt of candidates){
    check(++state.operations<18000000,'引脚和线段重叠过于密集');
    if(pt.x<Math.min(x1,x2)||pt.x>Math.max(x1,x2)||pt.y<Math.min(y1,y2)||pt.y>Math.max(y1,y2))continue;
    if(x1!==x2&&y1!==y2&&BigInt(pt.x-x1)*BigInt(y2-y1)!==BigInt(pt.y-y1)*BigInt(x2-x1))continue;
    w.points.add(pt);pt.links.add(w);
    for(const label of pt.names)w.labels.add(label);
   }
  }

  for(const w of groups.values()){
   check(w.lines.length,'存在没有线段的导线记录');
   check(w.labels.size<=1,'同一条线上出现不同网络名 '+[...w.labels].slice(0,3).join(' / '));
   const label=[...w.labels][0];
   if(label){
    check(!/^SQ_AUTO_\d+$/.test(label),'网络名与本地临时网络冲突');
    w.name=label;
   }else w.name='SQ_AUTO_'+(++state.project.generated);
   for(const l of w.lines)l.net=w.name;
  }
  for(const pt of points.values()){
   const names=new Set([...pt.links].map(g=>g.name));
   check(names.size<2&&pt.names.size<2,'有引脚或标识同时落在不同网络上');
   if(!pt.pins.length)continue;
   if(!names.size){
    state.project.open+=pt.pins.length;
    if(pt.pins.length>1||pt.names.size)state.project.contacts++;
   }
   for(const p of pt.pins)p.net=[...names][0]||'';
  }
  state.project.pages.push({name:page.name,parts,segments,symbols});
 }
 function notes(p){
  return ['工程文件夹直读 · '+p.name+' 共 '+p.pages.length+' 页，仅分析基础原理图，未运行原生 DRC。'+(p.variant?'检测到装配变体文件，未应用变体。':''),
   ...(p.generated?[p.generated+' 个无名线组使用 SQ_AUTO_ 临时网名，改版对比请先在 EDA 统一命名。']:[]),
   ...(p.open?[p.open+' 个引脚没有读到导线，请回原图核对。']:[]),
   ...(p.contacts?[p.contacts+' 处引脚与引脚或标识重合但没有导线，按未连接处理。']:[])];
 }
 function reader(group,variant=false){
  const project={schema:1,name:group.name,pages:[],generated:0,open:0,contacts:0,variant};
  const state={group,project,refs:new Set(),pinCount:0,lineCount:0,operations:0,records:0,raw:{components:{}}};
  let size=0;
  function append(buffer){
   check(buffer.byteLength<=limits.page&&(size+=buffer.byteLength)<=limits.total,'图页限每页 24 MiB、共 64 MiB');
   loadPage(decode(buffer),group.pages[project.pages.length],state);
  }
  function finish(){
   check(project.pages.length===group.pages.length&&state.refs.size,'图页不完整或没有常规器件');
   check(new TextEncoder().encode(JSON.stringify([state.raw,project])).length<=16*MiB,'解析后的网表和坐标超过 16 MiB');
   return {raw:state.raw,project,drc:null,notes:notes(project)};
  }
  return {append,finish};
 }
 async function folder(files){
  check(files.length&&files.length<=limits.files,'请选择一个完整工程根目录，文件数上限 50000');
  const map=new Map();let root='',name='';
  for(const f of files){
   const path=f.webkitRelativePath;
   check(typeof path==='string'&&path.includes('/')&&!path.includes('\\'),'浏览器未提供目录路径');
   const start=path.indexOf('/'),sub=path.slice(start+1);
   if(!root)root=path.slice(0,start);
   check(root&&root===path.slice(0,start),'请选择单个工程目录');
   if(!/^[^/]+\.eprj3$/i.test(sub)&&!/^sch\/[^/]+\/[^/]+\.(?:esch2|evar)$/i.test(sub))continue;
   check(!map.has(sub),'目录中有重复文件');map.set(sub,f);
   if(!sub.includes('/')){check(!name,'目录含多份 .eprj3 入口');name=sub}
  }
  const file=map.get(name);check(file&&file.size<=limits.index,'请选择直接包含一份 .eprj3 的工程根目录，索引限 2 MiB');
  const list=manifest(decode(await file.arrayBuffer()));
  async function read(g){
   const base='sch/'+g.name+'/';
   const r=reader(g,[...map].some(([key,f])=>key.startsWith(base)&&/\.evar$/i.test(key)&&f.size>0));
   let total=0;
   for(const p of g.pages){
    const f=map.get(p.file);check(f,'缺少索引列出的图页 '+p.name+'.esch2');
    check(f.size<=limits.page&&(total+=f.size)<=limits.total,'图页限每页 24 MiB、共 64 MiB');
    r.append(await f.arrayBuffer());
   }
   return r.finish();
  }
  return {name,list,read};
 }
 // Never accept arbitrary SVG, URLs or markup in restored geometry. Rebuild
 // from bounded numbers and require a one-to-one match with netlist pins.
 function validated(t,raw){
  check(t?.schema===1&&Array.isArray(t.pages)&&t.pages.length&&t.pages.length<=128,'工程记录版本或页数异常');
  const refs=new Map(Object.values(raw.components).map(v=>[v.props.Designator,new Map(Object.entries(v.pinInfoMap).map(([k,p])=>[String(p.number||k),p.net||'']))]));
  let np=0,nl=0,ns=0,open=0;
  const lines=new Set(),nets=new Set(),seen=new Set();
  const xy=(x,y)=>{check([x,y].every(v=>Number.isFinite(v)&&Math.abs(v)<=2e7),'工程记录坐标异常');return {x,y}};
  const pages=t.pages.map(p=>{
   check(Array.isArray(p?.parts)&&Array.isArray(p.segments)&&Array.isArray(p.symbols)&&!seen.has(p.name),'页面记录不完整');seen.add(p.name);
   const parts=p.parts.map(c=>{
    const set=refs.get(c.ref);
    check(set&&Array.isArray(c.pins)&&c.pins.length===set.size,'图页与网表不一致');refs.delete(c.ref);
    const pins=c.pins.map(q=>{
     check(set.has(q.no)&&++np<=limits.pins,'图页引脚与网表不一致');
     const name=set.get(q.no);
     if(name)nets.add(name);else open++;
     set.delete(q.no);
     return {no:q.no,...xy(q.x,q.y)};
    });
    return {ref:c.ref,...xy(c.x,c.y),pins};
   });
   const segments=p.segments.map(l=>{
    check(++nl<=limits.lines,'导线过多');xy(l.x1,l.y1);xy(l.x2,l.y2);
    const net=netName(l.net);lines.add(net);
    return {net,x1:l.x1,y1:l.y1,x2:l.x2,y2:l.y2};
   });
   const symbols=p.symbols.map(q=>{check(++ns<=limits.records,'标识过多');return {name:netName(q.name),...xy(q.x,q.y)}});
   return {name:segment(p.name),parts,segments,symbols};
  });
  const generated=[...lines].filter(n=>/^SQ_AUTO_\d+$/.test(n)).length;
  check(!refs.size&&[...nets].every(n=>lines.has(n))&&open===t.open&&generated===t.generated&&Number.isInteger(t.contacts)&&t.contacts>=0&&t.contacts<=open,'工程记录与网表不符');
  return {schema:1,name:segment(t.name),pages,generated,open,contacts:t.contacts,variant:t.variant===true};
 }
 return {limits,manifest,select,reader,folder,notes,decode,validated};
})();
if(typeof module!=='undefined')module.exports=ProjectFiles;
