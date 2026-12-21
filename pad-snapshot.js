/* Executed by JLCEDA Pro after snapshot.js in the same read-only copy.
   Take the pad coordinates from the actual placed footprint, never the symbol. */
const pcbs=(await eda.dmt_Pcb.getAllPcbsInfo()).filter(v=>v.itemType==='PCB');
const uuid=__CLI__.args.pcb||'';
const board=uuid?pcbs.find(b=>b.uuid===uuid):pcbs.length===1?pcbs[0]:null;
if(!board)throw Error(!pcbs.length?'工程没有 PCB 文档。':'请用 --pcb 指定一块板的 UUID。'+pcbs.map(p=>p.name+' '+p.uuid).join('，'));
const tab=await eda.dmt_EditorControl.openDocument(board.uuid);
if(!tab||!await eda.dmt_EditorControl.waitForDocumentReady(tab,45000))throw Error('PCB 未就绪。');
const current=await eda.dmt_Pcb.getCurrentPcbInfo();
if(!current||current.uuid!==board.uuid)throw Error('当前 PCB 文档与选择不一致。');
if(!await eda.pcb_Document.startCalculatingRatline())throw Error('无法启动飞线复算。');
const drc=await eda.pcb_Drc.checkDetailed();
const lines=await eda.pcb_Document.getRatlines({limit:1});
const items=await eda.pcb_PrimitiveComponent.getAll(),pads=[],parts=[];
if(!items.length||items.length>1200)throw Error('PCB 器件数应在 1 至 1200 之间。');
const end=Date.now()+52000;
for(const item of items){
 if(Date.now()>end)throw Error('PCB 焊盘读取超时。');
 const id=item.getState_Designator()||'',side=item.getState_Layer();
 const pins=await item.getAllPins();
 if(!id&&!pins.length)continue;
 parts.push({id,side,x:item.getState_X(),y:item.getState_Y()});
 for(const pin of pins){
  pads.push({id,no:String(pin.getState_PadNumber()??''),net:pin.getState_Net()||'',
   x:pin.getState_X(),y:pin.getState_Y(),layer:pin.getState_Layer()});
  if(pads.length>12000)throw Error('PCB 超过 12000 个焊盘，未使用不完整的坐标。');
 }
}
return {name:board.name,parts,pads,drc:{state:drc.state,total:drc.totalCount,failed:drc.failedItems},
 ratlines:lines.total??(lines.hasMore?null:lines.items.length)};
