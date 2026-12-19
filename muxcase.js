'use strict';
// Project two open SparkFun schematics onto the enabled I2C paths.
// Board instances keep the original reference as the first part of their ID.
const MuxCase=(()=>{
 const M=typeof require==='function'?require('./margin.js'):Margin;
 const defaults={count:4,mainOn:4,active:1,channel:0,scale:true,host:0,v:3.3,vol:0.4,sink:3,khz:400,cap:100,capTol:0,tol:1,railTol:0};
 function settings(input={}){
  const p={...defaults,...input},range=(key,min,max,integer=false)=>{
    const x=p[key];if(typeof x!=='number'||!Number.isFinite(x)||x<min||x>max||integer&&!Number.isInteger(x))throw Error('请核对 '+key+'，范围 '+min+' – '+max);
  };
  if(input.mainOn==null)p.mainOn=p.count;
  range('count',1,8,true);range('mainOn',0,p.count,true);
  range('active',1,p.count,true);range('channel',0,7,true);range('host',0,1e7);
  range('v',.1,10);range('vol',0,p.v-.000001);range('sink',.001,100);
  range('cap',.1,5000);range('capTol',0,500);range('tol',0,50);range('railTol',0,50);
  if(![100,400].includes(p.khz)||typeof p.scale!=='boolean')throw Error('请明确速率和称重板跳线状态');
  return p;
 }
 function make(data,input={},idle=false){
   const p=settings(input),components={},openJumpers=[],rail=data.rail;
   const part=(id,value,ns,extra={})=>{
    components[id]={props:{Designator:id,Value:String(value),...extra},pinInfoMap:Object.fromEntries(ns.map((net,k)=>[String(k+1),{net,name:String(k+1)}]))};
   };
   part('J1_HOST','I2C',['GND',rail,'MAIN_SDA','MAIN_SCL']);
   for(let i=1;i<=p.count;i++){
     const end='_M'+i,muxBridge=data.bridge+end,scaleBridge=data.scale.bridge+'_W'+i;
     const plugs={2:rail},scales={2:rail};
     if(i>p.mainOn)openJumpers.push(muxBridge);
     const on=!idle&&i<=p.active;
     for(const [idx,key] of ['SDA','SCL'].entries()){
       const b=data.base[key],q=data.channels[p.channel][key],t=data.scale[key];
       const via=b.to+end;plugs[b.bridgePin]=via;
       part(b.id+end,b.ohms,[b.net,via]);
       if(i===1&&p.host>0)part('R'+(100+idx)+'_HOST',p.host,[b.net,rail]);
       if(on){
        const link=q.net+end,channelPin='R'+(900+idx)+end+'_SW';
        part(channelPin,'0',[b.net,link],{Assumption:'Selected channel, ideal zero-ohm switch'});
        part(q.id+end,q.ohms,[link,rail]);
        const upper='W'+i+'_'+key+'_JP';
        part(t.id+'_W'+i,t.ohms,[link,upper]);scales[t.bridgePin]=upper;
       }
     }
     part(muxBridge,'Closed',[plugs[1],rail,plugs[3]],{DeviceSet:data.jump});
     if(on){
       part(scaleBridge,'Closed',[scales[1],rail,scales[3]],{DeviceSet:data.jump});
       if(!p.scale)openJumpers.push(scaleBridge);
     }
   }
   const raw={title:'SparkFun Qwiic • '+p.count+' MUX • '+(idle?'全部通道断开':'选通 '+p.active+' 个通道'),version:'2.0.0',components};
   const env={rails:{[rail]:p.v},supplyTol:p.railTol,resTol:p.tol,cap:p.cap,capTol:p.capTol,khz:p.khz,vol:p.vol,sink:p.sink,
    openJumpers,detectBus:false,buses:['SDA','SCL'].map(line=>({net:data.base[line].net,line})),maxScenarios:16};
   return {raw,env,p};
 }
 // Analytic reduction is independent of the graph reduction in Margin. The
 // assumption is that all parallel groups are on the same ideal supply.
 function quick(data,p,refs,idle=false,key='SDA'){
   const g=p.mainOn/data.base[key].ohms+(p.host?1/p.host:0)+(idle?0:p.active*(1/data.channels[p.channel][key].ohms+(p.scale?1/data.scale[key].ohms:0)));
   const r=g?1/g:null;
   return M.resistorWindow({...p,r,rlo:r?r*(1-p.tol/100):null,rhi:r?r*(1+p.tol/100):null,vmax:p.v*(1+p.railTol/100)},refs);
 }
 function options(data,input,refs){
   const p=settings(input),candidates=[];
   for(const scale of [p.scale,!p.scale])for(let n=0;n<=p.count;n++){
     const q={...p,mainOn:n,scale},idle=quick(data,q,refs,true),on=quick(data,q,refs,false);
     const all=[idle,on,quick(data,q,refs,true,'SCL'),quick(data,q,refs,false,'SCL')];
     const pass=all.every(t=>t.status==='ok');
     const cost=Math.abs(n-p.mainOn)+(p.scale!==scale?p.active:0);
     candidates.push({pass,mainOn:n,scale,cost,idle,on});
   }
   candidates.sort((a,b)=>Number(b.pass)-Number(a.pass)||a.cost-b.cost||Number(b.scale===p.scale)-Number(a.scale===p.scale)||b.mainOn-a.mainOn);
   const before=p.count>1?{...p,count:p.count-1,mainOn:Math.min(p.mainOn,p.count-1),active:Math.min(p.active,p.count-1)}:null;
   const firstUnsafe=Array.from({length:p.count},(_,i)=>i+1).find(count=>quick(data,{...p,count,mainOn:count,active:Math.min(count,p.active)},refs).strong)||null;
   return {p,candidates,best:candidates.find(t=>t.pass)||null,before:before?quick(data,before,refs):null,firstUnsafe};
 }
 function analyze(data,input,refs,store=[]){
   const {raw,env,p}=make(data,input),idle=make(data,p,true),report=M.estimate(raw,env,refs,store),off=M.estimate(idle.raw,idle.env,refs,store);
   const plan=options(data,p,refs);
   for(const [state,offState] of [[report,false],[off,true]])for(const line of state.lines){
     const alt=quick(data,p,refs,offState,line.line);
     if(line.status!==alt.status||['r','rlo','rhi','maWorst','nsWorst'].some(k=>line[k]!==alt[k]&&(line[k]==null||alt[k]==null||Math.abs(line[k]-alt[k])>1e-7*Math.max(1,alt[k]))))throw Error('图计算与独立并联支路复算不一致 '+line.line);
   }
   return {raw,env,report,idle:off.lines,...plan};
 }
 return {defaults,make,analyze,quick,options,settings};
})();
if(typeof module!=='undefined'&&module.exports)module.exports=MuxCase;
