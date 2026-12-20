'use strict';
// A passive key input with three independently unknown returns.
// The design contains no readings, switch positions or diagnostic answers.
const fs=require('node:fs');
const d={name:'SenseQ',sheet:'Schematic1',pcb:false,skipPcb:true,isolation:true,board:{width:2500,height:1500,layers:2},
 parts:[],blocks:[],powers:{VS:'up',GND:'down'},sch:{place:{},wires:[],flags:[],frames:{1:[50,140,1100,776]}}};
const port=(size)=>({name:'SQ_PORT_'+size,designator:size===1?'TP':'JP',raw:true,
 pins:Array.from({length:size},(_,i)=>({num:String(i+1),name:i?'REF':'IN',x:i?60:-60,y:0,rotation:i?180:0,length:15})),
 graphics:[{type:'RECT',body:{x:-45,x2:size===1?0:45,y:-19,y2:19,strokeWidth:1.2}}]});
const hdr=size=>({name:'SQ_PAD_'+size,designator:'J',pads:Array.from({length:size},(_,i)=>[i+1,i*100,0,75,75,38]),outline:[-50,-50,size*100-50,50]});
const part=(id,value,pins,x,y)=>{
 const n=Object.keys(pins).length,r=id.startsWith('R');
 d.parts.push({id,name:value,value,symbol:r?'RES':port(n),pins,footprint:r?'R0603':hdr(n),
  ...(!r?{pinoutSource:'Logical teaching contact. No position is specified.'}:{})});
 d.sch.place[id]=[x,y,0];
};
const wire=(net,...points)=>d.sch.wires.push({net,points,label:false});
const flag=(net,x,y)=>d.sch.flags.push({net,at:[x,y],kind:net==='GND'?'down':'up'});
part('TP82','SOURCE',{1:'VS'},210,570);
part('R80','10K',{1:'VS',2:'KEY_ADC'},250,650);
part('TP80','ADC',{1:'KEY_ADC'},610,650);
part('TP81','REF',{1:'GND'},930,650);
wire('VS',[230,650],[150,650],[150,690]);flag('VS',150,690);
wire('VS',[150,650],[130,650],[130,570],[150,570]);
wire('KEY_ADC',[270,650],[390,650],[550,650]);
wire('GND',[870,650],[810,650],[810,610]);flag('GND',810,610);
let top=650;
for(const [id,y,label,r] of [[81,520,'A','10K'],[82,390,'B','20K'],[83,260,'C','40.2K']]){
 const net='K_'+label;
 part('R'+id,r,{1:'KEY_ADC',2:net},570,y);
 part('JP'+id,'KEY '+label,{1:net,2:'GND'},860,y);
 wire('KEY_ADC',[390,top],[390,y]);wire('KEY_ADC',[390,y],[550,y]);
 wire(net,[590,y],[800,y]);
 wire('GND',[920,y],[1000,y],[1000,y-30]);flag('GND',1000,y-30);
 top=y;
}
d.blocks.push({title:'01    /    RESISTOR KEYPAD     +     THREE CONTACTS',parts:d.parts.map(t=>t.id)});
if(require.main===module)fs.writeFileSync(process.argv[2],JSON.stringify(d,null,2)+'\n',{flag:'wx'});
module.exports=d;
