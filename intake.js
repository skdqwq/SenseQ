'use strict';
// The provider only prepares inputs. No diagnoses, post-intervention readings,
// private notes, original file names or project metadata enter this format.
const Intake=(()=>{
 const R=typeof require==='function'?require('./engine.js'):Review;
 const allowed=new Set([
  'Designator','位号','Value','Resistance','Capacitance','阻值','容值','值','Name','DeviceName','SymbolName',
  'Manufacturer Part','Manufacturer Part Number','MPN','制造商编号','制造商料号','厂家型号','制造商型号',
  'Supplier Part','Supplier ID','LCSC Part #','LCSC Part','立创编号','供应商编号','立创商城编号','LCSC',
  'DNP','Assembly','Populate','Mount','贴装','Supplier Footprint','FootprintName','封装','DeviceSet',
  'Tolerance','精度','容差','Power(Watts)','Rated Power','额定功率','Voltage Rated','Rated Voltage','额定电压',
  'DC Resistance','Supply Voltage（Single）','Supply Voltage(Single)'
 ]);
 const str=v=>String(v??'').trim();
 const packText=x=>JSON.stringify(x,null,2)+'\n';
 const bytes=s=>new TextEncoder().encode(s);
 const maxSize=16*1024*1024;
 const hints=/https?:\/\/|[a-z]:[\\/]|\\\\[^\\]+\\|[\w.+-]+@[\w.-]+\.[a-z]{2,}|(?:^|\D)1[3-9]\d{9}(?!\d)|(?:^|\W)(?:fault|fix(?:ed)?|root[-_ ]?cause|failed|problem)(?:$|\W)|根因|修[复好]|故障|排除|误焊|漏焊/i;
 const scalar=(v,label)=>{
  if(v!==null&&(!['string','number','boolean'].includes(typeof v)||typeof v==='number'&&!Number.isFinite(v)))throw Error(label+' 必须是单个数值或文字');
  if(typeof v==='string'&&(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/.test(v)||v.length>512))throw Error(label+' 含换行、控制符或过长内容，请先检查');
  return v;
 };
 function prepare(raw){
  const src=raw?.netlist||raw?.sch||raw;
  const original=R.itemList(raw),issues=[],nets=new Set(),touch=new Set(),components={};
  let pins=0;
  const check=(v,title)=>{
    const x=scalar(v,title);
    if(typeof x==='string'&&hints.test(x)&&issues.length<10)issues.push(title);
    return x;
  };
  for(const [i,part] of Object.values(src.components).entries()){
    const q=original[i],label='第 '+(i+1)+' 个器件';
    const props=Object.fromEntries(Object.entries(part.props).filter(([k])=>allowed.has(k)).map(([k,v])=>[k,check(v,label+' · '+k)]));
    // Keep only the normalized electrical value. Never copy Description or free-form notes.
    if(/^(?:SW|S|K)\d/i.test(q.id)){
     const {contactMA,conflict}=R.contactRating(part.props);
     if(contactMA&&!conflict&&contactMA<=1e8&&contactMA>=1e-6)props['Contact Current']=String(contactMA)+'mA';
     if(conflict)issues.push(label+' · 触点电流标注冲突，未保留');
    }
    const pinInfoMap={};
    for(const [j,[key,p]] of Object.entries(part.pinInfoMap).entries()){
      const tip=label+' / 引脚 '+(j+1);
      if(++pins>160000)throw Error('引脚超过 16 万个，请分板处理');
      const number=str(check(p.number||key,tip+' · 脚号')),name=str(check(p.name??'',tip+' · 脚名')),net=str(check(p.net??'',tip+' · 网络名'));
      if(!number)throw Error(tip+' 缺少脚号');
      pinInfoMap['p'+(j+1)]={name,number,net};
      if(net&&!q.dnp){
       nets.add(net);
       if(/^(?:VDD|AVDD|DVDD|VCC|VCC[A-B]|VBAT|VDDIO|VIN|VREF|VBUS|VOUT|VIO|3V3|5V)$/i.test(name))touch.add(net);
      }
    }
    components['c'+(i+1)]={props,pinInfoMap};
  }
  if(nets.size<2)throw Error('至少需要两个已接入网络，请核对导出的网表');
  const clean={components};
  // Re-read the portable representation through the same reader as the CLI.
  if(JSON.stringify(R.itemList(clean))!==JSON.stringify(original))throw Error('精简网表改变了器件或引脚解读，已停止。请用本机完整网表复核');
  const list=[...nets].sort((a,b)=>a.localeCompare(b,'zh-CN',{numeric:true}));
  const grounds=list.filter(n=>/^(?:GND|0|0V|GND0)$/i.test(n));
  const likely=list.filter(n=>!grounds.includes(n)&&(touch.has(n)||/^(?:\+?(?:\d+V\d*|\d+\.\d+V)|V[A-Z]{2,}|BAT(?:T|TERY)?|PWR|USB_5V|P[1-9]\d*V)(?:$|[_+.-])/i.test(n)));
  const compact=JSON.stringify(clean)+'\n';
  if(bytes(compact).length>maxSize)throw Error('精简网表大于 16 MiB，超出 CLI 读取范围');
  const joined=R.network(original);
  return {clean,parts:original.length,pins,nets:list,grounds,likely,issues,compact,root:n=>joined.find(n)};
 }
 function value(v,what){
   const s=str(v);
   if(!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(s)||!Number.isFinite(+s)||Math.abs(+s)>1e12||(+s===0&&/[1-9]/.test(s.split(/e/i)[0])))throw Error('请核对'+what+'，填写十进制数值');
   return Number(s);
 }
 function current(v,unit,what){
   const factor={nA:0.001,uA:1,mA:1000,A:1000000};
   if(!Object.hasOwn(factor,unit))throw Error('请确认'+what+'的单位');
   const n=value(v,what),y=n*factor[unit];
   if(y<0||y>1e12||n>0&&y===0)throw Error(what+'超出范围');
   return +y.toPrecision(15);
 }
 function readings(fields){
   const budgetUA=current(fields.budget,fields.budgetUnit,'整板休眠目标');
   const measuredUA=current(fields.measured,fields.measuredUnit,'整板基准读数');
   const errorUA=current(fields.error,fields.errorUnit,'单次绝对误差');
   return {budgetUA,measuredUA,errorUA};
 }
 function config(board,fields){
   if(!board)throw Error('请先选择 .enet 网表');
   if(typeof fields.id!=='string'||!/^[a-zA-Z][a-zA-Z0-9_-]{1,23}$/.test(fields.id)||/^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])$/i.test(fields.id)||hints.test(fields.id))throw Error('请用匿名编号，如 B01。支持字母开头的 2 至 24 位字母、数字、短横线或下划线');
   const nets=new Set(board.nets),seen=new Set(),keys=new Set();
   const ensure=(v,s)=>{if(!nets.has(v))throw Error('请选择网表中的'+s);return v};
   const ground=ensure(fields.ground,'参考地'),meterNet=ensure(fields.meter,'实测电流所在电源');
   const meters=readings(fields);
   const rails=Object.create(null),sleep=Object.create(null);
   if(!Array.isArray(fields.rows)||!fields.rows.length)throw Error('请填写主供电');
   for(const entry of fields.rows){
    const n=ensure(entry.net,'电源网络'),root=board.root(n);
    if(root===board.root(ground))throw Error('电源与参考地相同或被零欧电阻连通，请检查 '+n);
    if(keys.has(root))throw Error(n+' 与另一项是同一网络或通过零欧电阻导通，请合并');
    keys.add(root);seen.add(n);
    if(str(entry.normal))rails[n]=value(entry.normal,'工作电压');
    const v=str(entry.sleep);
    if(!v)throw Error('请填写 '+n+' 的休眠电位。不确定或高阻请输入 Z');
    sleep[n]=/^z$/i.test(v)?null:value(v,'休眠电压');
   }
   if(!seen.has(meterNet)||sleep[meterNet]==null||sleep[meterNet]===0)throw Error('实际测量的供电需要明确的非零休眠电压。若测点在已断开的电源下游，请先核对测量边界');
   const data={ground,rails,sleep,meterNet,...meters};
   if(fields.id.toUpperCase()==='PRACTICE')data.intakePractice=true;
   if(bytes(packText(data)).length>2*1024*1024)throw Error('配置超出 2 MiB');
   return data;
 }
 // Store only two standard files. The fixed ZIP date omits local timestamps.
 const table=Uint32Array.from({length:256},(_,i)=>{
   let n=i;for(let j=0;j<8;j++)n=n&1?(n>>>1)^0xedb88320:n>>>1;
   return n>>>0;
 });
 function crc32(data){let crc=0xffffffff;for(const b of data)crc=(crc>>>8)^table[(crc^b)&255];return (crc^0xffffffff)>>>0}
 function zip(board,fields){
   const env=config(board,fields);
   const files=[[fields.id+'.enet',board.compact],[fields.id+'.json',packText(env)]];
   const records=files.map(([n,v])=>({name:bytes(n),data:bytes(v)}));
   const total=records.reduce((n,r)=>n+76+2*r.name.length+r.data.length,22);
   const out=new Uint8Array(total),view=new DataView(out.buffer);let p=0;
   const add=b=>{out.set(b,p);p+=b.length},u16=n=>{view.setUint16(p,n,true);p+=2},u32=n=>{view.setUint32(p,n,true);p+=4};
   const fieldsOf=r=>{u16(20);u16(0x800);u16(0);u16(0);u16(33);u32(r.crc);u32(r.data.length);u32(r.data.length);u16(r.name.length);u16(0)};
   for(const r of records){
     r.offset=p;r.crc=crc32(r.data);u32(0x04034b50);fieldsOf(r);add(r.name);add(r.data);
   }
   const start=p;
   for(const r of records){
     u32(0x02014b50);u16(20);fieldsOf(r);u16(0);u16(0);u16(0);u32(0);u32(r.offset);add(r.name);
   }
   const len=p-start;u32(0x06054b50);u16(0);u16(0);u16(2);u16(2);u32(len);u32(start);u16(0);
   if(p!==total)throw Error('打包长度校验失败');
   return out;
 }
 // Accept exactly this form's two uncompressed records. No extraction,
 // entry paths, shell calls, compression codecs or third-party modules.
 const maxZip=19*1024*1024;
 function open(buf){
   const invalid=()=>{throw Error('需要交样页直接生成的完整 ZIP。文件损坏、内容变动或重新压缩时请从原始资料重新导出。')};
   if(!(buf instanceof Uint8Array)||buf.length>maxZip||buf.length<200)invalid();
   const v=new DataView(buf.buffer,buf.byteOffset,buf.byteLength),utf=new TextDecoder('utf-8',{fatal:true});
   const u16=i=>v.getUint16(i,true),u32=i=>v.getUint32(i,true);
   let p=0,id;
   const read=(type,limit)=>{
     if(p+30>buf.length||u32(p)!==0x04034b50||u16(p+8)!==0||u16(p+28)!==0)invalid();
     const n=u16(p+26),len=u32(p+18);
     if(n>32||len>limit||p+30+n+len>buf.length||len!==u32(p+22))invalid();
     const name=utf.decode(buf.subarray(p+30,p+30+n)),key=name.slice(0,-5);
     if(!/^[a-zA-Z][a-zA-Z0-9_-]{1,23}$/.test(key)||name!==key+'.'+type||id&&id!==key)invalid();
     id=key;
     const data=buf.subarray(p+30+n,p+30+n+len);
     if(crc32(data)!==u32(p+14))invalid();
     p+=30+n+len;
     return JSON.parse(utf.decode(data));
   };
   let raw,env;
   try{raw=read('enet',maxSize);env=read('json',2*1024*1024)}catch{invalid()}
   if(!env||!env.rails||!env.sleep)invalid();
   const board=prepare(raw);
   const fields={id,ground:env.ground,meter:env.meterNet,budget:env.budgetUA,measured:env.measuredUA,error:env.errorUA,
    budgetUnit:'uA',measuredUnit:'uA',errorUnit:'uA',
    rows:Object.entries(env.sleep).map(([net,x])=>({net,normal:Object.hasOwn(env.rails,net)?env.rails[net]:'',sleep:x===null?'Z':x}))};
   const check=zip(board,fields);
   if(check.length!==buf.length||check.some((a,i)=>a!==buf[i]))invalid();
   return {id,raw:board.clean,env:config(board,fields),flags:board.issues,practice:id.toUpperCase()==='PRACTICE'};
 }
 return {prepare,config,readings,zip,open,packText,maxSize,maxZip};
})();
if(typeof module!=='undefined')module.exports=Intake;
