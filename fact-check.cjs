'use strict';
const {Manuals,readHandbook}=require('./handbooks.js'),fs=require('node:fs'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const out={};
for(const id of Object.keys(Manuals)){
 const p=JSON.parse(fs.readFileSync('refs/'+id+'-pages.json','utf8'));
 const digest=crypto.createHash('sha256').update(fs.readFileSync('refs/'+id+'.pdf')).digest('hex');
 try{
 const r=readHandbook(p,digest);assert.equal(r.id,id);out[id]=r;console.log(id,r.rows);
 assert.throws(()=>readHandbook(p.map(v=>v.replaceAll(r.rev,'obsolete')),digest));
 }catch(e){console.log(e.message);process.exitCode=1}
}
if(Object.keys(out).length===Object.keys(Manuals).length)fs.writeFileSync('facts.json',JSON.stringify(out,null,2)+'\n');
