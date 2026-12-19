'use strict';
const fs=require('node:fs'),path=require('node:path');
const pathOf=p=>path.join(__dirname,p);
const read=p=>fs.readFileSync(pathOf(p),'utf8');
const data=p=>JSON.parse(read(p));
const base=p=>fs.readFileSync(pathOf(p)).toString('base64');
function render({imported=null,catalog=data('catalog.json'),facts=data('facts.json')}={}){
 const samples={};
 for(const name of ['risk','nominal'])samples[name]={raw:data('examples/'+name+'/SenseQ.enet'),drc:data('examples/'+name+'/check.json'),picture:base('examples/'+name+'/page.png')};
 const blob={samples,cfg:data('examples/conditions.json'),bias:data('examples/bias.enet'),boards:data('external.json'),catalog,facts,imported,
  pdf:[base('vendor/pdf.min.mjs.gz'),base('vendor/pdf.worker.min.mjs.gz')],license:read('licenses/pdfjs-dist.txt')};
 const vars={CSS:read('review.css'),BOOKS:read('handbooks.js'),ENGINE:read('engine.js'),UI:read('ui.js'),DATA:JSON.stringify(blob).replace(/</g,'\\u003c').replace(/\u2028/g,'\\u2028').replace(/\u2029/g,'\\u2029')};
 return read('review.html').replace(/\/\*__(\w+)__\*\/|__DATA__/g,(_,n)=>vars[n||'DATA']);
}
if(require.main===module){
 const dest=path.resolve(process.argv[2]||'build/SenseQ.html');fs.mkdirSync(path.dirname(dest),{recursive:true});fs.writeFileSync(dest,render());console.log(dest);
}
module.exports={render};
