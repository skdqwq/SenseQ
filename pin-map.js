'use strict';
// JLCEDA renderRegion uses native 10 mil coordinates with increasing Y up.
// Only PNG images are accepted. Pin IDs come from the netlist, never OCR.
const PinMap=(()=>{
 function validated(map){
   if(!map)return null;
   const r=map.region;
   if(!r||![r.minX,r.maxX,r.minY,r.maxY].every(v=>Number.isFinite(v)&&Math.abs(v)<1e9)||r.maxX<=r.minX||r.maxY<=r.minY||
      !Array.isArray(map.pins)||map.pins.length>20000||typeof map.png!=='string'||map.png.length>6100000||!map.png.startsWith('iVBORw0KGgo')||!/^[a-zA-Z0-9+/]+=*$/.test(map.png)||
      map.pins.some(t=>!t||typeof t.id!=='string'||typeof t.no!=='string'||![t.x,t.y].every(Number.isFinite)||t.x<r.minX||t.x>r.maxX||t.y<r.minY||t.y>r.maxY)){
         throw Error('原理图预览或引脚坐标无效，请核对导出记录');
   }
   const head=atob(map.png.slice(0,32)),bytes=Uint8Array.from(head,q=>q.charCodeAt(0)),d=new DataView(bytes.buffer);
   const w=d.getUint32(16),h=d.getUint32(20);
   if(!w||!h||w>4096||h>4096||Math.abs(w*(r.maxY-r.minY)/(r.maxX-r.minX)-h)>2)throw Error('原图尺寸与坐标范围不匹配');
   return map;
 }
 function project(map){
   const {minX,maxX,minY,maxY}=map.region;
   const width=maxX-minX,height=maxY-minY;
   const pins=map.pins.map(t=>({name:t.id+'.'+t.no,x:t.x-minX,y:maxY-t.y}));
   return {width,height,pins};
 }
 function display(map,selected,escape,focus=null,compact=false){
   if(!map||!selected?.length)return '';
   const {width,height,pins}=project(map);
   const wanted=[...new Set(selected)],found=wanted.flatMap(k=>pins.filter(v=>v.name===k)).slice(0,24);
   if(!found.length)return '';
   const marked=typeof focus==='string'?found.filter(t=>t.name===focus):found;
   const active=marked.length?marked:found;
   const lo=axis=>Math.min(...active.map(v=>v[axis])),hi=axis=>Math.max(...active.map(v=>v[axis]));
   const full=focus==='*',padX=full?width:active.length===1?130:95,padY=full?height:active.length===1?92:86;
   const left=Math.max(0,lo('x')-padX),right=Math.min(width,hi('x')+padX),
         top=Math.max(0,lo('y')-padY),bottom=Math.min(height,hi('y')+padY);
   const labels=active.map((v,i)=>{
     const scale=Math.max((right-left)/700,(bottom-top)/380),size=scale*9;
     return '<g data-pin="'+escape(v.name)+'" transform="translate('+v.x+' '+v.y+')">'+
      '<circle r="'+size+'" fill="#ffb23b" fill-opacity=".19" stroke="#ed6c22" stroke-width="'+2.4*scale+'"/>'+
      '<circle r="'+2.7*scale+'" fill="#9d3002"/><title>'+escape(v.name)+'</title></g>';
   }).join('');
   const keys=found.map(t=>t.name);
   if(compact)return '<svg class="rv-native" viewBox="'+[left,top,right-left,bottom-top].join(' ')+'" role="img" aria-label="嘉立创原理图局部，橙圈为所选连接点">'+
    '<image width="'+width+'" height="'+height+'" href="data:image/png;base64,'+map.png+'" preserveAspectRatio="none"/>'+labels+'</svg>';
   const show=(v,label)=>'<button data-act="plSpot" data-key="'+escape(v)+'" class="'+(focus===v?'primary':'')+'">'+escape(label)+'</button>';
   return '<div class="pl-location"><div class="between"><b>原理图位置</b><small>'+escape(map.schematicName)+' / '+escape(map.pageName)+'　·　当前图页</small></div>'+
    '<svg id="plNative" viewBox="'+[left,top,right-left,bottom-top].join(' ')+'" role="img" aria-label="嘉立创工程渲染的原理图，橙圈为所选引脚">'+
    '<image width="'+width+'" height="'+height+'" href="data:image/png;base64,'+map.png+'" preserveAspectRatio="none"/>'+labels+'</svg>'+
    '<div class="actions">'+show('','全部测点')+[...new Set(keys)].map(n=>show(n,n)).join('')+show('*','全图')+'</div>'+
    '<small>橙圈标记引脚连接点。'+(wanted.length>keys.length?'部分端点在本图页未匹配。':'')+'原图来自工程副本，不能代替 PCB 实物位置。</small></div>';
 }
 return {validated,project,display};
})();
if(typeof module!=='undefined'&&module.exports)module.exports=PinMap;
