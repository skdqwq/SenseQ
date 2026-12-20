'use strict';
// Teaching circuit only. U60 models external terminals, not a specific IC.
const fs=require('node:fs'),assert=require('node:assert/strict');
const d={name:'SenseQ',sheet:'Schematic1',pcb:false,skipPcb:true,indicators:true,board:{width:2500,height:1500,layers:2},
 parts:[],blocks:[],powers:{VCC:'up',GND:'down'},sch:{place:{},wires:[],flags:[],frames:{1:[50,140,1100,776]}}};
const input={name:'SQ_OUTPUTS',designator:'U',raw:true,pins:[[1,'VCC',80,170],[2,'A',80,10],[3,'B',80,-210],[4,'GND',-80,10]].map(([num,name,x,y])=>({num:String(num),name,x,y,rotation:x<0?0:180,length:15})),
 graphics:[{type:'RECT',body:{x:-65,x2:65,y:-236,y2:236,strokeWidth:1.3}}]};
const part=(id,symbol,value,pins,place,other={})=>{
 d.parts.push({id,name:value,value,symbol,pins,footprint:symbol==='CAP'?'C0603':symbol==='RES'?'R0603':symbol==='LED'?'LED0603':{
   name:'SQ_HDR_4',designator:'J',pads:[1,2,3,4].map(n=>[n,0,(2.5-n)*100,80,80,44]),outline:[-50,-200,50,200]},...other});
 d.sch.place[id]=place;
};
const P='VCC',G='GND',A='STATUS_A',B='FAULT_N';
const wire=(net,...points)=>d.sch.wires.push({net,points,label:net===A||net===B});
const power=(n,x,y)=>{const end=[x,y+(n===P?30:-30)];wire(n,[x,y],end);d.sch.flags.push({net:n,at:end,kind:n===P?'up':'down'})};
part('U60',input,'DRIVER',{1:P,2:A,3:B,4:G},[180,480,0],{pinoutSource:'Defined teaching port. Logical I/O and supply terminals only.'});
wire(G,[100,490],[80,490]);power(G,80,490);
const lamp=(i,y,r,from,to,first,reverse=false)=>{
 const id='LED'+i,mid='LIM'+i;
 const rx=first!==reverse?520:750,lx=first!==reverse?750:520,deg=reverse?180:0;
 part('R'+i,'RES',r,{1:first?from:mid,2:first?mid:to},[rx,y,deg]);
 part(id,'LED','LED',{1:first?mid:from,2:first?to:mid},[lx,y,deg],{polarity:{1:'+',2:'-'}});
 wire(mid,[540,y],[730,y]);
};
lamp(61,650,'3.3K',P,G,true);
wire(P,[260,650],[300,650],[350,650],[500,650]);power(P,350,650);
part('C60','CAP','100nF',{1:P,2:G},[300,600,270]);
wire(P,[300,620],[300,650]);power(G,300,580);
lamp(62,540,'1.8K',A,G,true);
lamp(63,420,'2.7K',A,G,false);
wire(A,[260,490],[350,490],[350,540],[500,540]);
wire(A,[350,490],[350,420],[500,420]);
for(const y of [650,540,420]){wire(G,[770,y],[910,y]);power(G,910,y)}
lamp(64,270,'4.7K',P,B,true,true);
wire(B,[260,270],[500,270]);wire(P,[770,270],[910,270]);power(P,910,270);
d.blocks.push({title:'01   LED CURRENT     /     SUPPLY, SHARED DRIVE AND ACTIVE-LOW CONTROL',parts:d.parts.map(t=>t.id)});
assert.equal(d.parts.length,10);
if(require.main===module)fs.writeFileSync(process.argv[2],JSON.stringify(d,null,2)+'\n',{flag:'wx'});
module.exports=d;
