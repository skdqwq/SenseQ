'use strict';
// Two logical modules with a shared feed but separately named output terminals.
// This fixture specifies connectivity only. No module behaviour is simulated.
const fs=require('node:fs');
const d={name:'SenseQ',sheet:'Schematic1',pcb:false,skipPcb:true,railLabels:true,board:{width:2500,height:1500,layers:2},
 parts:[],blocks:[],powers:{VBUS:'up','3V3':'up','3.3V':'up',GND:'down'},sch:{place:{},wires:[],flags:[],frames:{1:[50,140,1100,776]}}};
const symbol={name:'SQ_PORT_3',designator:'U',raw:true,pins:[[1,'VIN',-80,30],[2,'GND',-80,-30],[3,'VOUT',80,30]]
 .map(([num,name,x,y])=>({num:String(num),name,x,y,rotation:x<0?0:180,length:15})),
 graphics:[{type:'RECT',body:{x:-65,x2:65,y:-54,y2:54,strokeWidth:1.3}}]};
const footprint={name:'SQ_HDR_3',designator:'J',pads:[1,2,3].map(n=>[n,0,(2-n)*100,80,80,44]),outline:[-50,-150,50,150]};
const part=(id,sym,value,pins,x,y,other={})=>{
 d.parts.push({id,name:value,value,symbol:sym,pins,footprint:sym==='CAP'?'C0603':sym==='RES'?'R0603':sym==='LED'?'LED0603':footprint,...other});
 d.sch.place[id]=[x,y,0];
};
const wire=(net,...points)=>d.sch.wires.push({net,points,label:points[0][1]===points[1][1]&&['3V3','3.3V','VFILTER'].includes(net)});
const flag=(n,x,y)=>{const end=[x,y+(n==='GND'?-30:30)];wire(n,[x,y],end);d.sch.flags.push({net:n,at:end,kind:n==='GND'?'down':'up'})};
const bypass=(i,net,x,y)=>{
 part('C'+i,'CAP','100nF',{1:net,2:'GND'},x,y-50);d.sch.place['C'+i][2]=270;
 wire(net,[x,y-30],[x,y]);flag('GND',x,y-70);
};
for(const [i,y,vin,vout,r] of [[71,620,'VBUS','3V3','2.2K'],[72,350,'VFILTER','3.3V','3.9K']]){
 const mid='LIMIT'+i;
 part('U'+i,symbol,'PORT '+(i===71?'A':'B'),{1:vin,2:'GND',3:vout},400,y-30,{pinoutSource:'Teaching port. Assumed supply and output labels only.'});
 wire('GND',[320,y-60],[280,y-60]);flag('GND',280,y-60);
 part('R'+i,'RES',r,{1:vout,2:mid},660,y);
 part('LED'+i,'LED','LED',{1:mid,2:'GND'},880,y,{polarity:{1:'+',2:'-'}});
 wire(vout,[480,y],[550,y],[640,y]);bypass(i,vout,550,y);flag(vout,550,y);wire(mid,[680,y],[860,y]);wire('GND',[900,y],[960,y]);flag('GND',960,y);
}
part('R70','RES','0R',{1:'VBUS',2:'VFILTER'},200,350);
bypass(70,'VBUS',190,620);
wire('VBUS',[320,620],[190,620],[120,620],[120,350],[180,350]);flag('VBUS',120,620);
wire('VFILTER',[220,350],[320,350]);
d.blocks.push({title:'01   TWO OUTPUT NETS     /     ONE INPUT PATH',parts:d.parts.map(t=>t.id)});
if(require.main===module)fs.writeFileSync(process.argv[2],JSON.stringify(d,null,2)+'\n',{flag:'wx'});
module.exports=d;
