'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const [raw,out,designPath]=process.argv.slice(2);
const d=JSON.parse(fs.readFileSync(designPath,'utf8'));
const schfile='sch/Schematic1/P1.esch2';
const uid=()=>crypto.randomBytes(8).toString('hex');
const rows=fs.readFileSync(path.join(raw,schfile),'utf8').trim().split(/\r?\n/).map(line=>{
 let i=line.indexOf('||');assert(i>0&&line.endsWith('|'));let value=line.slice(i+2,-1);
 return {h:JSON.parse(line.slice(0,i)),b:value?JSON.parse(value):null};
});
let doc='',title='',pins=new Map(),dev=new Map();
const keep=[];
for(const [i,r] of rows.entries()){
 const {h,b}=r;
 if(!b){keep.push(r);continue;}
 if(h.type==='DOCHEAD'){doc=b.docType;title='';pins.clear();if(doc==='DEVICE')dev.set(b.uuid,[b,rows[i+1].b]);}
 if(h.type==='META')title=b.title;
 if(doc==='SYMBOL'&&title==='Drawing-Symbol_A4'&&h.type==='OBJ'&&b.content.startsWith('blob:'))continue;
 if(doc==='SYMBOL'&&title.startsWith('SQ_')){
  if(h.type==='PIN')pins.set(h.id,b);
  const pin=pins.get(b.parentId);
  if(h.type==='ATTR'&&pin&&['Pin Name','Pin Number'].includes(b.key)){
   const sign=pin.x>0?1:-1,num=b.key==='Pin Number';
   Object.assign(b,{x:num?pin.x-sign*7:pin.x-sign*31,y:pin.y+(num?7:0),fontSize:num?8:10,align:'CENTER_MIDDLE',valueVisible:true});
  }
 }
 if(doc==='SCH_PAGE'&&h.type==='ATTR'&&b.key==='Company')b.value='SenseQ';
 if(doc==='SCH_PAGE'&&h.type==='ATTR'&&['Size','Page Size'].includes(b.key))b.value='A4';
 if(doc==='SCH_PAGE'&&h.type==='TEXT')Object.assign(b,{strikeout:false,align:b.align||'LEFT_MIDDLE',fontWeight:true,fontSize:13});
 keep.push(r);
}
const start=keep.findLastIndex(r=>r.h.type==='DOCHEAD'&&r.b.docType==='SCH_PAGE');
assert(start>=0);const page=keep.slice(start);
const codes={U1:['C2877852','TI(德州仪器)','SOT-23-5'],U2:['C92489','Bosch(博世)','LGA-8(2.5x2.5)']};
for(const p of d.parts){
 const id=page.find(r=>r.h.type==='ATTR'&&r.b?.key==='Designator'&&r.b?.value===p.id).b.parentId;
 const attrs=page.filter(r=>r.h.type==='ATTR'&&r.b?.parentId===id);
 const rel=attrs.find(r=>r.b.key==='Device').b;
 const [header,data]=dev.get(rel.value);
 const comp=page.find(r=>r.h.type==='COMPONENT'&&r.h.id===id);
 const x=JSON.parse(comp.b.attrs.DeviceName);assert.equal(x.uuid,rel.value);
 header.uuid=x.uuid;Object.assign(data.attributes,{Name:p.value,Value:p.value});
 if(d.divider&&p.id==='U55')Object.assign(data.attributes,{'Manufacturer Part':p.value,Description:'Logical pin subset for simulation only'});
 if((d.divider||d.indicators||d.isolation||d.railLabels&&p.id!=='R70')&&p.id.startsWith('R'))Object.assign(data.attributes,{Tolerance:'1%'});
 if(codes[p.id]){
  const [code,brand,pkg]=codes[p.id];
  Object.assign(data.attributes,{'Manufacturer Part':p.value,Manufacturer:brand});
  if(!process.argv.includes('--mpn-only'))Object.assign(data.attributes,{'Supplier Part':code,Supplier:'LCSC','Supplier Footprint':pkg});
 }
 const [cx,cy]=d.sch.place[p.id];
 for(const a of attrs.filter(r=>['Name','Designator'].includes(r.b.key))){
  const isValue=a.b.key==='Name',pass=/^[RC]/.test(p.id);
  const h={U1:55,U2:75,J1:45,J2:75,J3:45,BT22:45,S30:22,U45:46,J28:42,U55:99}[p.id];
  if(d.isolation)Object.assign(a.b,{x:cx-(p.id.startsWith('TP')?20:0),y:cy+(isValue?-1:1)*(p.id.startsWith('R')?20:34),align:'CENTER_MIDDLE'});
  else if(d.railLabels&&!p.id.startsWith('C'))Object.assign(a.b,{x:cx,y:cy+(isValue?-1:1)*(p.id.startsWith('U')?70:p.id.startsWith('LED')?27:19),align:'CENTER_MIDDLE'});
  else if(d.indicators&&p.id!=='C60')Object.assign(a.b,{x:cx,y:cy+(isValue?-1:1)*(p.id==='U60'?250:p.id.startsWith('LED')?27:19),align:'CENTER_MIDDLE'});
  else if(pass)Object.assign(a.b,{x:cx+13,y:cy+(isValue?-8:8),align:'LEFT_MIDDLE'});
  else Object.assign(a.b,{x:cx,y:cy+(isValue?-h-13:h+13),align:'CENTER_MIDDLE'});
  Object.assign(a.b,{fontSize:11,fontWeight:!isValue});
 }
}
const wires=page.filter(o=>o.h.type==='WIRE').map(({h})=>{
 const segs=page.filter(o=>o.h.type==='LINE'&&o.b?.lineGroup===h.id).map(v=>v.b);
 const lab=page.find(o=>o.h.type==='ATTR'&&o.b?.parentId===h.id&&o.b.key==='NET').b;
 return {id:h.id,segs,lab,pts:new Set(segs.flatMap(s=>[s.startX+','+s.startY,s.endX+','+s.endY]))};
});
const dropped=new Set();
for(const a of wires){
 if(dropped.has(a.id))continue;
 let again=true;
 while(again){
  again=false;
  for(const b of wires){
   if(a.id===b.id||dropped.has(b.id)||![...a.pts].some(t=>b.pts.has(t)))continue;
   assert.equal(a.lab.value,b.lab.value);for(const t of b.pts)a.pts.add(t);
   for(const s of b.segs)s.lineGroup=a.id;
   dropped.add(b.id);again=true;
  }
 }
 let show={VIN5:[161,711],FB:[529,632],SDA:[224,372],SCL:[224,332],SWITCHED:[530,671],MONITOR:[448,301],STATUS_A:[418,551],FAULT_N:[380,281],LIM61:[630,661],LIM62:[630,551],LIM63:[630,431],LIM64:[630,281]}[a.lab.value];
 if(d.railLabels)show={VFILTER:[270,362],LIMIT71:[770,632],LIMIT72:[770,362]}[a.lab.value];
 if(d.isolation)show={KEY_ADC:[448,663],K_A:[698,528],K_B:[698,398],K_C:[698,268]}[a.lab.value];
 Object.assign(a.lab,{x:show?.[0]??a.segs[0].startX,y:show?.[1]??a.segs[0].startY,valueVisible:!!show,align:'CENTER_MIDDLE',fontSize:10});
}
const final=keep.filter(({h,b},i)=>i<start||!(h.type==='WIRE'&&dropped.has(h.id)||h.type==='ATTR'&&dropped.has(b?.parentId)));
function add(type,b,id=uid()){final.push({h:{type,id,ticket:final.at(-1).h.ticket+1},b});}
if(!page.some(o=>o.h.type==='CANVAS')){
 for(const r of final.slice(start+2))if(r.h.ticket)r.h.ticket++;
 final.splice(start+2,0,{h:{type:'CANVAS',ticket:2,id:'CANVAS'},b:{originX:0,originY:0,yAxisDirection:'up'}});
}
const note=(x,y,value,size=11,bold=false)=>add('TEXT',{x,y,value,rotation:0,color:null,fontFamily:null,fontSize:size,fontWeight:bold,italic:false,underline:false,strikeout:false,align:'LEFT_MIDDLE',fillColor:null,zIndex:700,groupId:'',locked:false,yAxisDirection:'up'});
if(d.divider){
 note(69,100,'SENSEQ    /    BATTERY SENSE AND POWER-DOWN',16,true);
 note(69,70,'Logic diagram only. U55 shows selected pins of the LQFP48 device. Test conditions are defined separately.');
 note(395,210,'R31 / R32   1%   |   Test node J28.1',10);
}else if(d.isolation){
 note(69,100,'SENSEQ    /    A SHARED INPUT',16,true);
 note(69,70,'JP81 to JP83 represent independent key contacts. Test points and resistor values are inputs to the diagnostic plan.');
 note(126,506,'INPUT PATH',13,true);
 note(126,468,'One supply pull-up');
 note(126,444,'Three independent returns');
 note(126,420,'Contact states unknown');
 note(126,356,'Test points',13,true);
 note(126,322,'TP80     shared ADC node');
 note(126,298,'TP81     reference');
}else if(d.railLabels){
 note(69,100,'SENSEQ    /    TWO NAMES FOR 3.3 VOLTS',16,true);
 note(69,70,'U71 and U72 are logical ports. R70 links their inputs. The output nets have no strap between them.');
 note(500,688,'A    /    3V3',13,true);note(500,418,'B    /    3.3V',13,true);
 note(500,475,'Compare U71.3 with U72.3. Trace both input pins back to VBUS.',11);
 note(500,205,'Output levels and LED voltage drops are not specified.',11);
}else if(d.indicators){
 note(69,100,'SENSEQ    /    INDICATOR CURRENT',16,true);
 note(69,70,'U60 is a logical driver. The rail, output levels, LED drops and duty cycles are supplied separately.');
 note(932,652,'RAIL',11,true);note(932,545,'DRIVE A',11,true);note(932,424,'DRIVE A',11,true);note(932,274,'SINK B',11,true);
}else if(d.domains){
 note(812,693,'POWER MODES',13,true);
 note(812,664,'RUN          VHOST  3.3 V   /   VSENS  3.3 V');
 note(812,638,'SLEEP      VHOST  3.3 V   /   VSENS  0 V');
 note(812,607,'Sleep assumes active rail discharge.');
 note(812,582,'I2C          400 kHz    /    100 pF per line');
 note(812,556,'Host pins idle high-Z. No extra pull-ups.');
 note(69,100,'SENSEQ    /    POWER STATE REVIEW',16,true);
 note(69,70,'U2    BME280 / LGA-8       J1    always-on host rail       J3    switched sensor rail       J2    host signals',11);
}else{
note(899,683,'DESIGN INPUTS',13,true);
note(899,653,'Supply     5.0 V');
note(899,632,'Target     3.3 V +/- 5%');
note(899,611,'I2C           400 kHz');
note(899,590,'Bus           100 pF / line');
note(899,569,'IOL            3 mA at 0.4 V');
note(69,100,'SENSEQ    /    SCHEMATIC REVIEW FIXTURE',16,true);
note(69,70,process.argv.includes('--mpn-only')?'U1    TLV75801PDBVR / DBV         U2    BME280 / LGA-8         Manufacturer part numbers only':'U1    TLV75801PDBVR / DBV     C2877852          U2    BME280 / LGA-8     C92489',11);
}
note(69,47,'Analysis only. Do not build or energize. No PCB or production files.',11);
fs.cpSync(raw,out,{recursive:true,force:false,errorOnExist:true});
fs.writeFileSync(path.join(out,schfile),final.map(({h,b})=>JSON.stringify(h)+'||'+(b===null?'':JSON.stringify(b))+'|').join('\n')+'\n');
console.log('Schematic fixture:',d.parts.length,'components,',wires.length-dropped.size,'wire groups');
