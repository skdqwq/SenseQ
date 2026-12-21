'use strict';
// PCB pad coordinates come from pcb_PrimitiveComponent.getAllPins on a
// placed board. Do not guess offsets from the symbol, value or package.
const ProbeMap=(()=>{
 const order=(x,y)=>x===y?0:x<y?-1:1;
 const xy=v=>[v?.x,v?.y].every(n=>Number.isFinite(n)&&Math.abs(n)<=1e8);
 const text=v=>typeof v==='string'&&!!v.trim()&&v.length<=512&&!/[\0-\x1f\x7f\u202a-\u202e\u2066-\u2069]/.test(v);
 function summary(drc){
  if(!drc)return null;
  return {version:drc.cli?.version||'',pages:drc.pages,passed:drc.passed===true,
   overlaps:Array.isArray(drc.overlaps)?drc.overlaps.length:null,issues:(drc.issues||[]).map(z=>({
    rule:String(z.rule||'未分类'),type:String(z.type||'未知'),count:z.primitives?.length||1
   }))};
 }
 function compare(c,s){
  if(!s)return {ok:false,reason:'未载入原生 PCB 焊盘，按网表显示脚号。'};
  const meta={name:s.name,drc:s.drc,ratlines:s.ratlines};
  try{
   if(s.drc?.state!=='passed'||s.drc.total!==0||s.drc.failed!==0||s.ratlines!==0)
    throw Error('PCB 检查未通过或飞线未确认为零。');
   if(!text(s.name)||!Array.isArray(s.parts)||!s.parts.length||s.parts.length>1200||
      !Array.isArray(s.pads)||!s.pads.length||s.pads.length>12000)throw Error('缺少 PCB 或焊盘数据。');
   const sch=new Map(),parts=new Map(),expected=new Map(),matched=new Set(),pads=[];
   for(const t of c.parts){
    if(!text(t.id)||sch.has(t.id))throw Error('原理图位号缺失或重复。');
    sch.set(t.id,t);
    for(const p of t.pins){
     if(!p.net)continue;
     const key=t.id+'.'+p.no;
     if(!text(p.no)||expected.has(key))throw Error('原理图脚号不唯一 '+key);
     expected.set(key,{id:t.id,no:p.no,net:p.net});
    }
   }
   for(const p of s.parts){
    if(!text(p.id)||parts.has(p.id)||!xy(p)||![1,2].includes(p.side))throw Error('PCB 位号、面别或坐标异常 '+String(p.id||''));
    parts.set(p.id,{id:p.id,x:p.x,y:p.y,side:p.side});
   }
   const used=new Set();
   for(const p of s.pads){
    const key=p.id+'.'+p.no,ref=expected.get(key);
    if(!parts.has(p.id)||!text(p.no)||used.has(key)||!xy(p)||![1,2,12].includes(p.layer))throw Error('焊盘重复、坐标或层异常 '+key);
    used.add(key);
    if(p.net||ref){
     if(!ref||p.id!==ref.id||p.no!==ref.no||ref.net!==p.net)throw Error('原理图与 PCB 网络不一致 '+key);
     matched.add(key);
    }
    pads.push({key,id:p.id,no:p.no,net:p.net||'',x:p.x,y:p.y,layer:p.layer});
   }
   if(!matched.size||matched.size!==expected.size)throw Error('PCB 缺少已连线的原理图引脚 '+[...expected.keys()].filter(x=>!matched.has(x)).slice(0,4).join('、'));
   return {...meta,ok:true,matched:matched.size,pads:pads.sort((a,b)=>order(a.key,b.key)),parts:[...parts.values()].sort((a,b)=>order(a.id,b.id))};
  }catch(e){
   return {...meta,ok:false,reason:e.message+' 已停用焊盘图。'};
  }
 }
 function locate(map,p){
  if(!map.ok||!p)return null;
  const get=k=>map.pads.find(x=>x.key===k);
  const red=get(p.red),black=get(p.black);
  if(!red||!black||red.key===black.key)return null;
  return {red,black};
 }
 return {compare,locate,summary};
})();
if(typeof module!=='undefined'&&module.exports)module.exports=ProbeMap;
