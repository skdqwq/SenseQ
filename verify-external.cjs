'use strict';
// Process cached, hash-pinned EAGLE files. No automatic downloads.
const fs=require('node:fs'),path=require('node:path'),p=require('node:child_process'),sha=require('node:crypto');
const elements=require('./validation/public-inputs.json'),S=require('./analysis.js'),D=require('./senseq.cjs').data();
const folder=path.resolve(process.argv[2]||'refs'),tmp=path.join(__dirname,'build');
fs.mkdirSync(tmp,{recursive:true});const datadir=fs.mkdtempSync(path.join(tmp,'xml-'));
const results=elements.map(t=>{
 const file=path.join(folder,t.file);
 if(sha.createHash('sha256').update(fs.readFileSync(file)).digest('hex')!==t.sha256)throw Error('下载版本不匹配 '+t.file);
 const dest=path.join(datadir,t.file+'.enet');
 p.execFileSync(process.env.PYTHON||'python',[path.join(__dirname,'eagle.py'),file,dest]);
 const raw=JSON.parse(fs.readFileSync(dest,'utf8')),s=S.run(raw,{rails:{[t.rail]:4.2},meterNet:t.rail},D);
 const a=s.power.passive,branches=a.branches.filter(x=>x.rail===t.rail).map(t=>({via:t.via,ua:t.ua,taps:t.taps.map(q=>[q.net,q.voltage])}));
 return {file:t.file,sha256:t.sha256,rail:t.rail,assumedV:4.2,components:s.analysis.circuit.totals.components,nets:s.analysis.circuit.totals.nets,
  matched:branches.length,conditionalUA:branches.length?a.ua:null,branches,unmodeled:s.analysis.circuit.totals.unknown};
});
console.log(JSON.stringify({note:'Projection of flat EAGLE nets. Modeled resistive paths from one assumed battery rail to ground only. Null is no detected path, never a zero-current measurement.',results},null,2));
