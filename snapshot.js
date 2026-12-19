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
if(__CLI__.args.fixture){
 if(pages.length!==1)throw Error('样例应只有一页');
 out.pdf=await encode(await eda.sch_ManufactureData.getExportDocumentFile('SenseQ','PDF',undefined,'Current Schematic Page'));
 out.project=await encode(await eda.sys_FileManager.getProjectFile('SenseQ',undefined,'epro2'));
}
return out;
