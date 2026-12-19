const stop=Date.now()+45000;
let ok=false;
while(Date.now()<stop&&!ok){
 const state=await eda.dmt_Project.getReadyState();
 if(state==='failed')throw Error('打开工程失败');
 if(state==='ready')ok=await eda.dmt_Project.waitForReady(undefined,10000);
 if(!ok)await new Promise(r=>setTimeout(r,180));
}
if(!ok)throw Error('等待工程就绪超时');
const pages=await eda.dmt_Schematic.getAllSchematicPagesInfo();
if(!Array.isArray(pages)||!pages.length)throw Error('无原理图');
const target=__CLI__.args.page||pages[0].uuid;
if(!pages.some(p=>p.uuid===target))throw Error('不存在这个页面');
const tab=await eda.dmt_EditorControl.openDocument(target);
if(!tab||!await eda.dmt_EditorControl.waitForDocumentReady(tab,45000))throw Error('打开图纸超时');
const ready=await eda.sch_Document.waitForAllDocsConsistent();
if(!ready.ok)throw Error('原理图未就绪，停止导出');
const issues=await eda.sch_Drc.check(true,false,true);
const passed=await eda.sch_Drc.check(true,false,false);
const overlaps=await eda.sch_Document.checkComponentOverlaps();
const f=await eda.sch_ManufactureData.getNetlistFile('SenseQ','JLCEDA');
if(!f)throw Error('网表导出失败');
const netlist=JSON.parse(await f.text());
const encode=async file=>new Promise((resolve,reject)=>{if(!file?.size)throw Error('空文件');const reader=new FileReader();reader.onerror=()=>reject(Error('文件编码失败'));reader.onload=()=>resolve(reader.result.split(',')[1]);reader.readAsDataURL(file);});
const out={issues,passed,overlaps,pages:pages.length,netlist,name:f.name};
if(__CLI__.args.locate){
 try{
   const projectId=(await eda.dmt_Project.getCurrentProjectInfo()).uuid;
   const docs=await eda.dmt_Schematic.getAllSchematicsInfo();
   const sch=docs.find(x=>x.page?.some(t=>t.uuid===target)),page=sch?.page.find(t=>t.uuid===target);
   if(!sch||!page)throw Error('未找到当前图页标识');
   const identity={projectId,schematicName:sch.name,pageName:page.name};
   const parts=await eda.sch_PrimitiveComponent.getAll('part',false),pins=[];
   let found=0;
   for(const u of parts){
     if(Date.now()>stop+18000||pins.length>10000)break;
     const id=u.getState_Designator();if(!id)continue;
     const locations=await eda.sch_SourcePin.getGeometry({...identity,primitiveId:u.getState_PrimitiveId()});
     if(!locations.ok||!locations.value?.length)continue;
     found++;
     for(const k of locations.value){
       if(k.pinNumber==null||![k.x,k.y].every(Number.isFinite))continue;
       pins.push({id,no:String(k.pinNumber),name:k.pinName,x:k.x,y:k.y});
     }
   }
   if(!pins.length)throw Error('当前图页没有可定位的引脚');
   const xs=pins.map(q=>q.x),ys=pins.map(q=>q.y);
   const region={minX:Math.min(...xs)-100,minY:Math.min(...ys)-85,maxX:Math.max(...xs)+100,maxY:Math.max(...ys)+85};
   const width=Math.min(2800,Math.round(2800*(region.maxX-region.minX)/(region.maxY-region.minY)));
   if(width<350)throw Error('图页比例过大，跳过预览');
   const image=await eda.sch_Document.renderRegion({...identity,region,width,format:'png'});
   if(!image.ok)throw Error('原图渲染不可用 '+String(image.error?.code||''));
   if(!(image.value?.size>0&&image.value.size<4500000))throw Error('图像大小超出离线预览限制');
   const png=await encode(image.value);
   if(!png.startsWith('iVBORw0KGgo'))throw Error('客户端未返回 PNG');
   out.map={schematicName:sch.name,pageName:page.name,region,pins,png,found,total:parts.length};
 }catch(error){out.mapNotice=String(error?.message||'未生成原图预览').slice(0,160)}
}
if(__CLI__.args.fixture){
 if(pages.length!==1)throw Error('样例应只有一页');
 out.pdf=await encode(await eda.sch_ManufactureData.getExportDocumentFile('SenseQ','PDF',undefined,'Current Schematic Page'));
 out.project=await encode(await eda.sys_FileManager.getProjectFile('SenseQ',undefined,'epro2'));
}
return out;
