'use strict';
// Tests use files already distributed with SenseQ. No editor or network required.
const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process'),assert=require('node:assert/strict');
const P=require('./project-files.js'),{readProject}=require('./project-reader.cjs'),Review=require('./engine.js');
const base=path.join(__dirname,'examples'),stem=name=>name==='twin'?'SQ02':name==='sync'?'SQ03':'SenseQ',indexFor=name=>path.join(base,name,stem(name),stem(name)+'.eprj3');
const fields=raw=>Review.itemList(raw).map(t=>({...t,pins:t.pins.sort((a,b)=>a.no.localeCompare(b.no))})).sort((a,b)=>a.id.localeCompare(b.id));
const points=(raw,ref)=>Object.values(raw.components).find(t=>t.props.Designator===ref).pinInfoMap;
const index=fs.readFileSync(indexFor('power-off'),'utf8'),pageFile=path.join(path.dirname(indexFor('power-off')),'sch/Schematic1/P1.esch2');
const group=P.select(P.manifest(index)),sheet=fs.readFileSync(pageFile,'utf8');
function records(){
 return sheet.trim().split(/\r?\n/).map(line=>{
  const j=line.indexOf('||');
  return {h:JSON.parse(line.slice(0,j)),b:JSON.parse(line.slice(j+2).replace(/\|$/,'')||'null')};
 });
}
function modified(change){
 const data=records(),page=data.slice(data.findLastIndex(v=>v.h.type==='DOCHEAD')+1);
 const select=(type,key,val)=>page.find(v=>v.h.type===type&&v.b&&v.b[key]===val);
 const comp=id=>page.find(t=>t.h.id===select('ATTR','value',id).b.parentId).b;
 const net=id=>page.find(t=>t.b?.key==='NET'&&t.b.value===id).b;
 const line=id=>page.filter(t=>t.h.type==='LINE'&&t.b.lineGroup===net(id).parentId);
 const rm=x=>data.splice(data.indexOf(x),1);
 change({data,page,comp,net,line,rm});
 return data.map(r=>JSON.stringify(r.h)+'||'+(r.b?JSON.stringify(r.b):'')+'|').join('\n');
}
function decode(text,g=group){
 const r=P.reader(g);
 r.append(Buffer.from(text));
 return r.finish();
}
function synthetic(){
 const changed=f=>decode(modified(f));
 let v=changed(({comp})=>{comp('BT22').isMirror=true;comp('U55').isMirror=true;comp('U55').rotation=90;comp('R31').isMirror=true});
 assert.equal(v.project.open,7);
 const g=v.project.pages[0].parts;
 const xy=(id,no)=>g.find(q=>q.ref===id).pins.find(p=>p.no===no);
 assert.deepEqual(xy('U55','8'),{no:'8',x:690,y:390});
 assert.deepEqual(xy('U55','11'),{no:'11',x:720,y:190});
 assert.deepEqual(xy('R31','1'),{no:'1',x:290,y:360});
 assert.deepEqual(xy('BT22','1'),{no:'1',x:90,y:660});
 v=changed(({line,rm})=>{
  const [l,r,v,w]=line('MONITOR');
  l.b.endX=r.b.endX;rm(r);v.b.endY=w.b.endY;rm(w);v.b.lineGroup=line('SWITCHED')[0].b.lineGroup;
 });
 assert.equal(points(v.raw,'R31')['2'].net,'SWITCHED');
 assert.equal(points(v.raw,'R32')['1'].net,'SWITCHED');
 assert.equal(points(v.raw,'J28')['1'].net,'MONITOR');
 v=changed(({line,comp,rm})=>{
  const [l,r,v,w]=line('MONITOR');l.b.endX=r.b.endX;rm(r);rm(v);rm(w);comp('R31').y=310;
 });
 assert.equal(v.project.open,2);
 assert.equal(points(v.raw,'R31')['2'].net,'MONITOR');
 assert.equal(points(v.raw,'R31')['1'].net,'');
 v=changed(({net})=>{net('SWITCHED').value='';net('MONITOR').value=''});
 assert.equal(v.project.generated,2);
 const n=points(v.raw,'U55')['11'].net;
 assert.match(n,/^SQ_AUTO_/);assert.equal(n,points(v.raw,'J28')['1'].net);
 assert.notEqual(n,points(v.raw,'S30')['2'].net);
 const renamed=structuredClone(v.raw),check=require('./project-check.cjs').compare;
 for(const c of Object.values(renamed.components))for(const q of Object.values(c.pinInfoMap))q.net=q.net.replace(/^SQ_AUTO_/,'$$1N');
 assert.equal(check(v,renamed).autoEndpoints,6);
 assert.equal(check(v,renamed).match,true);
 points(renamed,'S30')['2'].net=points(renamed,'U55')['11'].net;
 assert.equal(check(v,renamed).match,false);
 assert.throws(()=>changed(({net})=>{net('GND').value='GND2'}),/不同网络名/);
 assert.throws(()=>changed(({comp})=>{comp('U55').rotation=45}),/直角旋转/);
 assert.throws(()=>changed(({data})=>{data.find(t=>t.h.type==='PIN'&&t.b).b.display=false}),/隐藏引脚/);
 assert.throws(()=>changed(({page})=>{page.find(t=>t.h.type==='LINE').h.type='BUS'}),/BUS/);
 assert.throws(()=>changed(({page})=>{page.find(t=>t.b?.key==='Designator'&&t.b.value==='U55').b.value='R31'}),/重复位号/);
 assert.throws(()=>changed(({data,page})=>{data.push(page.find(r=>r.h.type==='WIRE'))}),/重复记录/);
 assert.throws(()=>decode(sheet.split('\n').slice(0,30).join('\n')),/图页/);
 assert.throws(()=>P.decode(new Uint8Array([255,251,254])),/UTF-8/);
 let invalid=JSON.parse(index);Object.values(invalid.profile.schematics)[0].name='..';
 assert.throws(()=>P.manifest(JSON.stringify(invalid)),/文件名/);
 invalid=JSON.parse(index);Object.values(invalid.profile.sheets)[0].title='a/escape';
 assert.throws(()=>P.manifest(JSON.stringify(invalid)),/文件名/);
 assert.throws(()=>P.select([group,group]),/--page/);
 assert.throws(()=>P.select([group],'does-not-exist'),/不存在/);
 assert.equal(P.select([group],group.pages[0].id),group);
 const u=decode(sheet),fix=f=>{const v=structuredClone(u.project);f(v.pages[0]);return ()=>P.validated(v,u.raw)};
 assert.throws(fix(p=>{p.parts[0].pins[0].x='0" onload="x'}),/坐标/);
 assert.throws(fix(p=>{p.parts[0].pins[0].no='X'}),/引脚/);
 assert.throws(fix(p=>{p.parts.pop()}),/记录与网表/);
 assert.throws(fix(p=>{p.segments=[]}),/记录与网表/);
}

async function run(){
 let total=0;
 for(const name of ['power-off','domain-host','domain-local','risk','nominal','indicators','rails','keys','twin','sync']){
  const entry=indexFor(name),v=readProject(entry),expected=JSON.parse(fs.readFileSync(path.join(base,name,stem(name)+'.enet'),'utf8'));
  assert.equal(v.drc,null);assert.equal(v.project.pages.length,1);
  assert.deepEqual(fields(v.raw),fields(expected));
  const map=JSON.parse(fs.readFileSync(path.join(base,name,'pin-map.json'),'utf8'));
  const coords=Object.fromEntries(v.project.pages[0].parts.flatMap(t=>t.pins.map(p=>[t.ref+'.'+p.no,[p.x,p.y]])));
  assert.deepEqual(coords,Object.fromEntries(map.pins.map(p=>[p.id+'.'+p.no,[p.x,p.y]])));
  total+=map.pins.length;
  assert.deepEqual(P.validated(v.project,v.raw),v.project);
 }
 assert.equal(total,277);
 synthetic();
 let reads=[];
 function file(sub,content){
  return {webkitRelativePath:'native/'+sub,size:Buffer.byteLength(content),arrayBuffer:()=>{reads.push(sub);return Buffer.from(content)}};
 }
 const a=file('x.eprj3',index),b=file('sch/Schematic1/P1.esch2',sheet);
 const r=await P.folder([a,b,file('pcb/secret.epcb','x'),file('sch/Schematic1/Schematic1.evar','x'),file('lib/x.js','x'),file('sch/other/P1.esch2','x')]);
 const v=await r.read(r.list[0]);assert.equal(v.project.variant,true);
 assert.deepEqual(reads,['x.eprj3','sch/Schematic1/P1.esch2']);
 const missing=await P.folder([a]);await assert.rejects(()=>missing.read(missing.list[0]),/缺少/);
 await assert.rejects(()=>P.folder([b]),/根目录/);await assert.rejects(()=>P.folder([a,b,b]),/重复文件/);
 await assert.rejects(()=>P.folder([a,b,file('other.eprj3',index)]),/多份/);
 await assert.rejects(()=>P.folder([{...a,size:3*1048576}]),/索引/);
 const oversized=await P.folder([a,{...b,size:25*1048576}]);await assert.rejects(()=>oversized.read(oversized.list[0]),/24 MiB/);
 const out=fs.mkdtempSync(path.join((fs.mkdirSync('build',{recursive:true}),path.resolve('build')),'direct-'));
 const cli=(name,opts=[],ok=true)=>{
  const dest=path.join(out,name+'.html');
  const t=cp.spawnSync(process.execPath,[path.join(__dirname,'senseq.cjs'),indexFor('domain-host'),dest,'--config',path.join(base,'domain.json'),'--project-files','--markdown',...opts],{encoding:'utf8',env:{...process.env,JLCEDA_BIN:'no-editor'},windowsHide:true});
  if(!ok){assert.equal(t.status,1);assert(!fs.existsSync(dest));return t.stderr}
  assert.equal(t.status,0,t.stderr);
  const d=JSON.parse(fs.readFileSync(path.join(out,name+'.json'),'utf8'));
  assert.equal(d.drc,null);assert.equal(d.session.project.pages.length,1);
  assert.match(fs.readFileSync(path.join(out,name+'.md'),'utf8'),/未运行原生 DRC/);
  return d;
 };
 assert.match(cli('disallow',['--locate'],false),/--locate/);
 assert.match(cli('no-page',['--page','not-a-page'],false),/图页不存在/);
 const pair=cli('pair',['--compare-design',indexFor('domain-local')]);
 assert.equal(pair.revision.counts.reduced,2);assert.equal(pair.revision.totals.wires,2);
 assert.equal(pair.session.revision.project.pages.length,1);
 assert.equal(pair.triage.measured,null);
 const chk=name=>cp.spawnSync(process.execPath,['project-check.cjs',indexFor('domain-host'),'--netlist',path.join(base,name,stem(name)+'.enet'),'--details'],{encoding:'utf8',cwd:__dirname,windowsHide:true});
 assert.equal(chk('domain-host').status,0);
 const wrong=chk('domain-local');
 assert.equal(wrong.status,2);
 assert.deepEqual(JSON.parse(wrong.stdout).notes.map(q=>q.at.join('.')).sort(),['R3.1','R4.1']);
 console.log('PASS · 10 projects, '+total+' pins, electrical profiles & coordinates, rotations, mirror, crossings, unnamed nets, malformed files, folder read scope and CLI.');
}
run().catch(e=>{console.error(e);process.exitCode=1});
