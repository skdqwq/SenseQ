'use strict';
// Original teaching schematic for easyeda-eprj3-skill. Logical symbols only.
// Schematic analysis only. Header blocks stand in for external devices.
const fs=require('node:fs'),assert=require('node:assert/strict');
const data={name:'SenseQ',sheet:'Schematic1',pcb:false,skipPcb:true,divider:true,board:{width:2500,height:1500,layers:2},
 parts:[],blocks:[],powers:{GND:'down',CELL_IN:'up',IO_RAIL:'up'},
 sch:{place:{},wires:[],flags:[],frames:{1:[52,490,1100,781],2:[52,132,1100,470]}}};
function sym(name,des,h,w,rawPins){
 return {name:'SQ_'+name,designator:des,raw:true,pins:rawPins.map(([num,name,x,y])=>({
  num:String(num),name,x,y,rotation:x<0?0:180,length:15
 })),graphics:[{type:'RECT',body:{x:-w,x2:w,y:-h,y2:h,strokeWidth:1.3}}]};
}
const add=(id,symbol,value,pins,pos,pinoutSource)=>{
 data.parts.push({id,name:value,value,symbol,pins,pinoutSource});data.sch.place[id]=pos;
};
const G='GND',B='CELL_IN',V='IO_RAIL',A='MONITOR',W='SWITCHED';
const wire=(net,points,label=false)=>data.sch.wires.push({net,points,label});
function power(n,x,y,len=25){
 const down=n===G,t=[x,y+(down?-len:len)];
 wire(n,[[x,y],t]);data.sch.flags.push({net:n,kind:down?'down':'up',at:t});
}
const teaching='SenseQ schematic-only functional block, explicitly defined pins. No production part.';
const source='ST DS5319 Rev 20 Table 5 pages 28–30, LQFP48. https://www.st.com/resource/en/datasheet/stm32f103c8.pdf . Selected pins only, VSS_1 and VDD_1 shortened to VSS and VDD.';
add('BT22',sym('CELL','BT',45,25,[[1,'+',40,30],[2,'-',40,-30]]),'CELL',{1:B,2:G},[130,630,0],teaching);
add('S30',sym('CONTACT','S',22,36,[[1,'A',-50,0],[2,'B',50,0]]),'POWER SW',{1:B,2:W},[390,660,0],teaching);
add('U45',sym('SUPPLY','U',46,53,[[1,'IN',-70,30],[2,'GND',-70,-30],[3,'OUT',70,30]]),'REGULATOR',{1:W,2:G,3:V},[690,630,0],teaching);
add('C71','CAP','100nF',{1:V,2:G},[960,620,270]);
wire(B,[[170,660],[250,660],[340,660]]);power(B,250,660,30);power(G,170,600,30);
wire(W,[[440,660],[620,660]],true);power(G,620,600,30);
wire(V,[[760,660],[960,660],[960,640]]);power(V,960,660,30);power(G,960,600,30);
data.blocks.push({title:'01    RECEIVER POWER     /     SWITCH AND REGULATOR',parts:data.parts.map(t=>t.id)});
add('R31','RES','15K',{1:B,2:A},[290,340,270]);add('R32','RES','15K',{1:A,2:G},[290,230,270]);
add('J28',sym('MONITOR','J',42,30,[[1,'TAP',50,30],[2,'REF',50,-30]]),'TEST',{1:A,2:G},[120,260,0],teaching);
add('U55',sym('ADC_EXCERPT','U',99,85,[[8,'VSSA',100,-30],[9,'VDDA',100,30],[11,'PA1',-100,0],[23,'VSS',100,-70],[24,'VDD',100,70]]),
 'STM32F103CBT6',{8:G,9:V,11:A,23:G,24:V},[720,290,0],source);
power(B,290,360,30);power(G,290,210,30);power(G,170,230,50);
wire(A,[[170,290],[290,290],[620,290]],true);wire(A,[[290,320],[290,290],[290,250]]);
wire(V,[[820,360],[960,360],[960,320],[820,320]]);power(V,960,360,30);
wire(G,[[820,260],[960,260],[960,220],[820,220]]);power(G,960,220,40);
data.blocks.push({title:'02    ALWAYS-ON DIVIDER     /     SELECTED MCU PINS ONLY',parts:data.parts.slice(4).map(t=>t.id)});
assert.equal(new Set(data.parts.map(t=>t.id)).size,8);
// DS5319 Rev 20, Figure 56. Top view, counterclockwise, pin 1 at the left, near the top.
const mil=n=>+(n/.0254).toFixed(6);
const lqfp={name:'LQFP48_7X7_P0.50',designator:'U',outline:[-3.5,-3.5,3.5,3.5].map(mil),
 pads:Array.from({length:48},(_,i)=>{
   const edge=Math.floor(i/12),u=2.75-.5*(i%12),r=4.25;
   const [x,y]=[[-r,u],[-u,-r],[r,-u],[u,r]][edge];
   return [i+1,...[x,y,edge%2?.30:1.20,edge%2?1.20:.30].map(mil)];
 })};
const header=n=>({name:'SQ_HDR_'+n,designator:'J',pads:Array.from({length:n},(_,i)=>[i+1,0,((n-1)/2-i)*100,80,80,44]),outline:[-50,-n*50,50,n*50]});
for(const p of data.parts)p.footprint=p.id==='U55'?lqfp:/^[RC]/.test(p.id)?p.id[0]+'0603':header(Object.keys(p.pins).length);
if(require.main===module){
 if(!process.argv[2])throw Error('请指定新文件路径');
 fs.writeFileSync(process.argv[2],JSON.stringify(data,null,2)+'\n',{flag:'wx'});
}
module.exports=data;
