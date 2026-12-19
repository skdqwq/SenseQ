'use strict';
const {pathToFileURL}=require('node:url'),fs=require('node:fs'),path=require('node:path');
const extract=async src=>{
 const {getDocument}=await import(pathToFileURL(require.resolve('pdfjs-dist/legacy/build/pdf.mjs')).href);
 const pdf=await getDocument({data:new Uint8Array(fs.readFileSync(src)),isEvalSupported:false,useSystemFonts:true,verbosity:0}).promise;
 const pages=[];
 for(let i=1;i<=pdf.numPages;i++){
   const p=await pdf.getPage(i),t=await p.getTextContent();
   pages.push(t.items.map(e=>e.str+(e.hasEOL?'\n':' ')).join('').replace(/[^\S\n]+/g,' ').replace(/\n +/g,'\n'));
 }
 await pdf.destroy();return pages;
};
if(require.main===module)(async()=>{
 for(const n of Object.keys(require('./handbooks').Manuals)){
  const pages=await extract('refs/'+n+'.pdf');
  fs.writeFileSync('refs/'+n+'-pages.json',JSON.stringify(pages,null,2));console.log(n,pages.length);
 }
})().catch(e=>{console.error(e.message);process.exitCode=1;});
module.exports={extract};
