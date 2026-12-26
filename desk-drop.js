'use strict';
// Drag-and-drop must preserve the same directory boundary and validation
// as an explicit folder selection. Never open unrelated PCB, source or media.
const DeskDrop=(()=>{
 const childList=async(entry,budget,live)=>{
  const reader=entry.createReader(),out=[];
  while(live()){
   const batch=await new Promise((ok,fail)=>reader.readEntries(ok,fail));
   if(!batch.length)break;
   if((budget.left-=batch.length)<0)throw Error('目录过大，请选择直接包含 .eprj3 的工程根目录。');
   out.push(...batch);
  }
  return out;
 };
 function segment(s){
  if(!s||s==='.'||s==='..'||/[\/\\\x00-\x1f]/.test(s))throw Error('工程目录名无效，请改用「打开工程文件夹」。');
  return s;
 }
 async function directory(root,live=()=>true,max=50000){
  if(!root?.isDirectory)throw Error('拖入完整工程文件夹，或使用「打开工程文件夹」。');
  const top=segment(root.name),pack=[],budget={left:max};
  async function visit(dir,base,depth){
   const entries=await childList(dir,budget,live);
   for(const e of entries){
    if(!live())return;
    const name=segment(e.name);
    if(e.isDirectory){
     if(depth===0&&name==='sch'||depth===1)await visit(e,base+'/'+name,depth+1);
    }else if(e.isFile&&(depth===0&&/\.eprj3$/i.test(name)||depth===2&&/\.(esch2|evar)$/i.test(name))){
     const file=await new Promise((ok,fail)=>e.file(ok,fail));
     if(file.name!==name)throw Error('目录读取期间文件发生变化，请重新选择。');
     pack.push({webkitRelativePath:base+'/'+name,size:file.size,arrayBuffer:()=>file.arrayBuffer()});
    }
   }
  }
  await visit(root,top,0);
  if(live()&&!pack.length)throw Error('这个目录中没有找到工程。请选择直接包含 .eprj3 和 sch 的文件夹，或导入 .enet。');
  return pack;
 }
 // Entries and file handles must be obtained synchronously inside "drop".
 function pick(t){
  const files=[...t.files||[]],items=[...t.items||[]].filter(t=>t.kind==='file');
  if(files.length>1||items.length>1)throw Error('一次只能分析一份工程。请拖入一个完整文件夹，或只选一份网表、记录或波形。');
  const first=items[0],root=first?.webkitGetAsEntry?.();
  if(root?.isDirectory)return {root};
  const file=files[0]||first?.getAsFile?.();
  if(!file)throw Error('未取得本地文件。请用「打开工程文件夹」或「导入网表」。');
  return {file};
 }
 return {directory,pick};
})();
if(typeof module!=='undefined'&&module.exports)module.exports=DeskDrop;
