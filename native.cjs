'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),{call,isolated,posix}=require('./cli.cjs');
const dir=path.resolve(process.argv[2]),source=path.join(dir,'SenseQ'),spec=JSON.parse(fs.readFileSync(process.argv[3]||'fixture.json','utf8'));
const f=call('format','validate','--file',posix(path.join(source,'sch/Schematic1/P1.esch2')));
assert(f.ok&&!f.summary.error);
const copy=path.join(dir,'test','SenseQ');
fs.cpSync(source,copy,{recursive:true,force:false,errorOnExist:true});
const {cli,check}=isolated(path.join(copy,'SenseQ.eprj3'),(run,cli)=>({cli,check:run('snapshot.js',{fixture:true})}));
const {pdf,project,netlist,issues,passed,overlaps,pages,name}=check;
const save=(file,x)=>fs.writeFileSync(path.join(dir,file),JSON.stringify(x,null,2)+'\n');
fs.writeFileSync(path.join(dir,'SenseQ.pdf'),Buffer.from(pdf,'base64'));
fs.writeFileSync(path.join(dir,'SenseQ.epro2'),Buffer.from(project,'base64'));
save('netlist.json',netlist);
const nodes=Object.values(netlist.components);
const pins=nodes.flatMap(c=>Object.entries(c.pinInfoMap).map(([n,y])=>[c.props.Designator+'.'+(y.number||n),y.net]));
const byPin=Object.fromEntries(pins),expected=Object.fromEntries(spec.parts.flatMap(p=>Object.entries(p.pins).map(([i,net])=>[p.id+'.'+i,net])));
const diff=Object.keys({...byPin,...expected}).filter(id=>byPin[id]!==expected[id]).map(k=>[k,expected[k],byPin[k]]);
const valDiff=spec.parts.filter(p=>!nodes.some(n=>n.props.Designator===p.id&&n.props.Value===p.value)).map(p=>p.id);
const summary={cli,format:f.summary,pages,name,passed,issues,valid:overlaps.checkedCount,overlaps:overlaps.overlaps,unchecked:overlaps.uncheckedComponents,nodes:nodes.length,pins:pins.length,nets:new Set(pins.map(p=>p[1])).size,diff,valDiff};
save('check.json',summary);console.log(JSON.stringify(summary).slice(0,690));
console.log(nodes.filter(c=>c.props.Designator.startsWith('U')).map(c=>[c.props.Designator,c.props.Name,c.props['Manufacturer Part'],c.props['Supplier Part']]));
assert(!overlaps.overlaps.length&&!diff.length&&!valDiff.length);
if(!passed||issues.length) {
 console.warn('保留客户端警告，原生检查未通过，详见 check.json。');
 process.exitCode=2;
}
