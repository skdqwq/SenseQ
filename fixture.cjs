'use strict';
// A schematic-only design-review fixture. No PCB, no production data.
const fs=require('node:fs'),path=require('node:path');
const filename=process.argv[2]||'fixture.json';
const fixed=process.argv.includes('--nominal');
const d={name:'SenseQ',sheet:'Schematic1',pcb:false,skipPcb:true,board:{width:2500,height:1500,layers:2},
 parts:[],blocks:[],powers:{GND:'down',VDD_3V3:'up'},sch:{place:{},wires:[],flags:[],frames:{1:[52,485,1100,784],2:[52,130,1100,469]}}};
function sym(name,des,rawPins){
 const pins=rawPins.map(s=>{
   const [num,n,x,y,rotation]=s.split(':');
   return {num,name:n,x:+x,y:+y,rotation:+rotation,length:15};
 });
 const max=Math.max(...pins.map(p=>Math.abs(p.y)))+15;
 const h=Math.abs(pins[0].x)-15;
 return {name:'SQ_'+name,designator:des,raw:true,pins,
  graphics:[{type:'RECT',body:{x:-h,x2:h,y:-max,y2:max,strokeWidth:1.3}}]};
}
const add=(id,symbol,val,pins,pos)=>{
 d.parts.push({id,name:val,symbol,value:val,pins:Object.fromEntries(pins.map((v,i)=>[String(i+1),v]))});d.sch.place[id]=pos;
};
const net=(net,points,label=false)=>d.sch.wires.push({net,points,label});
const gnd=(x,y,l=30)=>{net('GND',[[x,y],[x,y-l]]);d.sch.flags.push({net:'GND',kind:'down',at:[x,y-l]})};
const vcc=(x,y,l=20)=>{net('VDD_3V3',[[x,y],[x,y+l]]);d.sch.flags.push({net:'VDD_3V3',kind:'up',at:[x,y+l]})};
const G='GND',V='VDD_3V3',F='FB',P='VIN5',A='SDA',K='SCL';
add('J1',sym('PWR','J',['1:5V:30:30:180','2:0V:30:-30:180']),'DC IN',[P,G],[100,670,0]);
add('U1',sym('PDBV','U',['1:IN:-60:40:0','2:GND:-60:-40:0','3:EN:-60:0:0','4:FB:60:-40:180','5:OUT:60:40:180']),'TLV75801PDBVR',[P,G,P,F,V],[410,660,0]);
add('R1','RES',fixed?'49.9k':'69.8k',[V,F],[600,660,270]);
add('R2','RES','10k',[F,G],[600,560,270]);
add('C1','CAP','2.2uF',[P,G],[200,620,270]);
add('C2','CAP','2.2uF',[V,G],[780,620,270]);
net(P,[[130,700],[200,700],[300,700],[350,700]],true);net(P,[[200,700],[200,640]]);net(P,[[300,700],[300,660],[350,660]]);
gnd(130,640);gnd(200,600);gnd(350,620);
net(V,[[470,700],[600,700],[780,700]]);vcc(780,700,30);net(V,[[600,700],[600,680]]);net(V,[[780,700],[780,640]]);
net(F,[[470,620],[600,620]],true);net(F,[[600,640],[600,620],[600,580]]);gnd(600,540);gnd(780,600);
d.blocks.push({title:'01    ADJUSTABLE SUPPLY',parts:d.parts.map(p=>p.id)});
add('J2',sym('HOST','J',['1:SDA:40:60:180','2:SCL:40:20:180','3:GND:40:-60:180']),'HOST',[A,K,G],[120,300,0]);
add('R3','RES',fixed?'3.3k':'10k',[V,A],[300,400,270]);
add('R4','RES',fixed?'3.3k':'680R',[V,K],[460,400,270]);
add('U2',sym('BME280','U',['1:GND:-70:-60:0','2:CSB:70:-20:180','3:SDI:-70:60:0','4:SCK:-70:20:0','5:SDO:-70:-20:0','6:VDDIO:70:20:180','7:GND:70:-60:180','8:VDD:70:60:180']),'BME280',[G,V,A,K,G,V,G,V],[700,300,0]);
add('C3','CAP','100nF',[V,G],[910,300,270]);
add('C4','CAP','100nF',[V,G],[1010,300,270]);
net(A,[[160,360],[300,360],[630,360]],true);net(A,[[300,380],[300,360]]);
net(K,[[160,320],[460,320],[630,320]],true);net(K,[[460,380],[460,320]]);
vcc(300,420);vcc(460,420);gnd(160,240);
net(G,[[630,280],[560,280],[560,240],[630,240]]);gnd(560,240);
net(V,[[770,360],[830,360],[910,360],[1010,360]]);net(V,[[770,320],[830,320]]);net(V,[[770,280],[830,280],[830,320],[830,360]]);vcc(830,360,50);
net(V,[[910,360],[910,320]]);net(V,[[1010,360],[1010,320]]);gnd(910,280);gnd(1010,280);gnd(770,240);
d.blocks.push({title:'02    I2C  /  SENSOR',parts:d.parts.slice(6).map(p=>p.id)});
const mil=n=>+(n/.0254).toFixed(5);
const packageSMD=(name,coords,dx,dy,r)=>({name,designator:'U',pads:coords.map(([x,y],i)=>[i+1,mil(x),mil(y),mil(dx),mil(dy)]),outline:r.map(mil)});
const dbv=packageSMD('SOT-23-5',[[-1.3,.95],[-1.3,0],[-1.3,-.95],[1.3,-.95],[1.3,.95]],1.1,.6,[-.8,-1.5,.8,1.5]);
const lga=packageSMD('LGA-8_2.5x2.5',Array.from({length:8},(_,i)=>[i<4?1.025:-1.025,(i<4?1.5-i:i-5.5)*.65]),.50,.35,[-1.25,-1.25,1.25,1.25]);
const header=count=>({name:'HDR_'+count,designator:'J',pads:Array.from({length:count},(_,i)=>[i+1,0,((count-1)/2-i)*100,80,80,44]),outline:[-50,-count*50,50,count*50]});
for(const q of d.parts)q.footprint=q.id==='U1'?dbv:q.id==='U2'?lga:q.id[0]==='J'?header(q.id==='J1'?2:3):q.id[0]+'0603';
if(process.argv.includes('--domains')){
 const HOST='VHOST',SENS='VSENS';
 const b=process.argv.includes('--local')?SENS:HOST;
 d.powers={GND:'down',VHOST:'up',VSENS:'up'};
 const split=d.sch.wires.findIndex(w=>w.net===A);
 d.sch.wires=d.sch.wires.slice(split);
 d.sch.flags=d.sch.flags.filter(f=>f.at[1]<480);
 for(const e of d.sch.wires)if(e.net===V)e.net=[300,460].includes(e.points[0][0])?b:SENS;
 for(const f of d.sch.flags)if(f.net===V)f.net=[300,460].includes(f.at[0])?b:SENS;
 d.parts=d.parts.slice(6);d.blocks=d.blocks.slice(1);
 d.sch.place=Object.fromEntries(d.parts.map(t=>[t.id,d.sch.place[t.id]]));
 for(const q of d.parts){
   for(const [k,n] of Object.entries(q.pins))if(n===V)q.pins[k]=q.id.startsWith('R')?b:SENS;
   if(q.id.startsWith('R'))q.name=q.value='3.3k';
 }
 const up=(x,y,name)=>{net(name,[[x,y],[x,y+30]]);d.sch.flags.push({net:name,kind:'up',at:[x,y+30]})};
 for(const [j,c,x,name,cc] of [['J1','C1',120,HOST,'HOST DC'],['J3','C2',480,SENS,'SWITCHED DC']]){
   add(j,sym('PWR','J',['1:3V3:30:30:180','2:0V:30:-30:180']),cc,[name,G],[x,630,0]);d.parts.at(-1).footprint=header(2);
   add(c,'CAP','2.2uF',[name,G],[x+160,600,270]);d.parts.at(-1).footprint='C0603';
   net(name,[[x+30,660],[x+160,660],[x+160,620]]);up(x+160,660,name);
   gnd(x+30,600);gnd(x+160,580);
 }
 d.blocks.unshift({title:'01    INDEPENDENT POWER DOMAINS',parts:['J1','J3','C1','C2']});
 d.domains=true;
}
fs.writeFileSync(filename,JSON.stringify(d,null,2)+'\n');
