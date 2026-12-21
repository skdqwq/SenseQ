'use strict';
// Constructed inputs only. This test never contributes a case to the hardware results.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process'),z=require('node:zlib');
const I=require('./intake.js'),D=require('./senseq.cjs'),S=require('./analysis.js'),T=require('./triage.js');
const root=__dirname;
function unpack(buf){
 const b=Buffer.from(buf),files={};
 const u16=i=>b.readUInt16LE(i),u32=i=>b.readUInt32LE(i),str=(i,n)=>b.subarray(i,i+n).toString('utf8');
 const end=b.length-22;
 assert.equal(u32(end),0x06054b50);assert.equal(u16(end+8),2);assert.equal(u16(end+10),2);
 assert.equal(u32(end+12)+u32(end+16),end);assert.equal(u16(end+20),0);
 let p=u32(end+16),offset=0;
 for(let i=0;i<2;i++){
   assert.equal(u32(p),0x02014b50);assert.equal(u16(p+10),0);assert.equal(u32(p+42),offset);
   const n=u16(p+28),name=str(p+46,n);
   assert(/^[a-zA-Z][a-zA-Z0-9_-]{1,23}\.(?:enet|json)$/.test(name));
   assert(!Object.hasOwn(files,name));assert.equal(u32(offset),0x04034b50);assert.equal(u16(offset+8),0);
   assert.equal(u16(offset+26),n);assert.equal(str(offset+30,n),name);
   const size=u32(p+24);assert.equal(u32(p+20),size);assert.equal(u32(offset+22),size);assert.equal(u32(offset+18),size);
   const data=b.subarray(offset+30+n,offset+30+n+size);
   assert.equal(z.crc32(data),u32(p+16));assert.equal(z.crc32(data),u32(offset+14));
   files[name]=JSON.parse(data);offset+=30+n+size;p+=46+n;
 }
 assert.equal(p,end);assert.equal(offset,u32(end+16));return files;
}
function test(){
 const pack=D.data();let cases=0;
 for(const {raw,env}of pack.examples.filter(q=>q.raw&&q.raw.format!=='SPICE')){
   const f=I.prepare(raw),a=S.run(raw,env,pack),b=S.run(f.clean,env,pack);
   assert.deepEqual(S.summary(a),S.summary(b));
   assert.deepEqual(T.run(a,env).queue,T.run(b,env).queue);cases++;
 }
 assert.equal(cases,17);
 assert.deepEqual(pack.examples.find(q=>q.id==='paired').raw,pack.examples.find(q=>q.id==='poweroff').raw);
 assert(pack.examples.some(q=>q.id==='rails'&&q.raw?.components));
 assert(pack.examples.some(q=>q.id==='indicators'&&q.raw?.components));
 const demo=structuredClone(pack.examples.find(e=>e.id==='supply').raw),sw=demo.components.S12.props;
 sw.Description='触点电流:300mA;内部备注:SECRET-SWITCH';delete sw['Contact Current'];
 const clean=I.prepare(demo);assert(!clean.compact.includes('SECRET-SWITCH'));assert(clean.compact.includes('300mA'));
 sw['Contact Current']='60mA';const conflict=I.prepare(demo);assert(!conflict.compact.includes('Current'));assert(conflict.issues.some(i=>i.includes('冲突')));
 const original=structuredClone(pack.examples.find(q=>q.id==='host').raw);
 const marker='PRIVATE-METADATA-FOR-TEST';original.projectId=marker;
 const [owner]=Object.values(original.components);
 owner.props.Description=owner.props.Author=owner.props['Unique ID']=marker;
 owner.pinInfoMap['1'].props={private:marker};owner.pinInfoMap['1'].comment=marker;
 const board=I.prepare({netlist:original,notes:marker});
 assert(!board.compact.includes(marker));assert.equal(board.parts,10);assert.equal(board.pins,27);
 assert(!board.compact.includes('projectId'));assert.deepEqual(board.likely,['VHOST','VSENS']);
 const mock=structuredClone(original);Object.values(mock.components)[0].props.Name='故障答案';
 assert(I.prepare(mock).issues.length);
 const input={id:'B01',meter:'VHOST',ground:'GND',rows:[{net:'VHOST',normal:3.3,sleep:'3.3'},{net:'VSENS',normal:'3.3',sleep:'0'}],
    budget:'20000',budgetUnit:'nA',measured:'0.30',measuredUnit:'mA',error:'2e-6',errorUnit:'A',fix:marker};
 const zip=I.zip(board,input),files=unpack(zip);
 assert(!Buffer.from(zip).includes(marker));assert.deepEqual(zip,I.zip(board,input));
 assert.deepEqual(files['B01.enet'],board.clean);
 assert.deepEqual(files['B01.json'],{ground:'GND',rails:{VHOST:3.3,VSENS:3.3},sleep:{VHOST:3.3,VSENS:0},meterNet:'VHOST',budgetUA:20,measuredUA:300,errorUA:2});
 const other=(key,v)=>({...input,[key]:v});
 const two=sleep=>other('rows',[input.rows[0],{net:'VSENS',normal:'',sleep}]);
 assert.equal(I.config(board,two('z')).sleep.VSENS,null);assert(!Object.hasOwn(I.config(board,two('Z')).rails,'VSENS'));
 for(const id of ['x','../B01','Lpt1','cOn','B01.js','B/02','C:','ABC '])assert.throws(()=>I.zip(board,other('id',id)));
 for(const bad of [{rows:[]},{meter:'INACTIVE'},{ground:'VHOST'},{ground:'NONE'},{measured:'1,200'},{measured:'0x44'},{measured:'-0.2'},{budget:''},{errorUnit:'MA'},{error:-2},{error:'Infinity'},{measured:'1e-9999'},
  {rows:[input.rows[0],input.rows[0]]},{rows:[{...input.rows[0],sleep:'Z'}]},{rows:[{...input.rows[0],sleep:0}]}])assert.throws(()=>I.config(board,{...input,...bad}));
 for(const x of [' ','z0',null,'0x123','?'])assert.throws(()=>I.config(board,two(x)));
 const bridge=structuredClone(original);bridge.components.link={props:{Designator:'R100',Value:'0'},pinInfoMap:{'1':{net:'VHOST'},'2':{net:'VSENS'}}};
 assert.throws(()=>I.config(I.prepare(bridge),input),/零欧/);
 const changed=Buffer.from(zip);changed[73]^=1;assert.throws(()=>unpack(changed));
 const received=I.open(zip);
 assert.equal(received.id,'B01');assert.equal(received.practice,false);
 assert.deepEqual(JSON.parse(JSON.stringify(received.env)),files['B01.json']);assert.deepEqual(received.raw,files['B01.enet']);
 for(const bad of [changed,zip.slice(0,-1),zip.slice(0,30),Buffer.concat([zip,zip]),Buffer.alloc(0)])assert.throws(()=>I.open(bad),/ZIP/);
 const count=Buffer.from(zip);count[count.length-12]=3;assert.throws(()=>I.open(count),/ZIP/);
 const trial=I.zip(board,{...input,id:'PRACTICE'});
 assert.equal(I.open(trial).env.intakePractice,true);
 const dir=fs.mkdtempSync(path.join((fs.mkdirSync(path.join(root,'build'),{recursive:true}),path.join(root,'build')),'intake-'));
 for(const [k,v]of Object.entries(files))fs.writeFileSync(path.join(dir,k),JSON.stringify(v));
 const call=(args,fail=false)=>{
   const r=cp.spawnSync(process.execPath,args,{cwd:root,encoding:'utf8',timeout:40000,windowsHide:true});
   if(fail)assert.notEqual(r.status,0);else assert.equal(r.status,0,r.stderr);return r;
 };
 const f=name=>path.join(dir,name);
 call(['intake.cjs',f('intake.html')]);call(['intake.cjs',f('intake.html')],true);
 assert.equal(fs.readFileSync(f('intake.html'),'utf8'),require('./intake.cjs').render());
 call(['senseq.cjs',f('B01.enet'),f('initial.html'),'--config',f('B01.json'),'--markdown']);
 call(['field.cjs','--freeze',f('initial.json'),'B01',f('B01')]);
 const first=JSON.parse(fs.readFileSync(f('B01/first.json'))).frozen;
 assert(first.practice);assert.equal(first.top[0].kind,'pad');assert.equal(first.beforeUA,300);
 assert(first.top[0].points.includes('U2.3'));assert(first.top[0].points.includes('U2.6'));
 fs.writeFileSync(f('renamed.zip'),trial);
 call(['senseq.cjs',f('renamed.zip'),f('trial.html'),'--config',f('B01.json')],true);
 call(['senseq.cjs',f('renamed.zip'),f('trial.html'),'--markdown']);
 const report=JSON.parse(fs.readFileSync(f('trial.json')));
 assert.equal(report.intakeId,'PRACTICE');assert.equal(report.file,'PRACTICE.zip');
 assert.equal(report.triage.measured,300);assert.equal(report.triage.gap,280);assert(report.triage.simulation);
 assert.match(fs.readFileSync(f('trial.md'),'utf8'),/合成演练/);
 call(['field.cjs','--freeze',f('trial.json'),'B02',f('wrong')],true);
 call(['field.cjs','--freeze',f('trial.json'),'PRACTICE',f('trial')]);
 const review=JSON.parse(fs.readFileSync(f('trial/first.json'))).frozen;
 assert.equal(review.practice,true);assert.deepEqual(review.top,first.top);
 call(['senseq.cjs',f('renamed.zip'),f('once.html'),'--freeze','--markdown']);
 assert.deepEqual(fs.readFileSync(f('once.json')),fs.readFileSync(f('once-first/input.json')));
 const receipt=JSON.parse(fs.readFileSync(f('once-first/first.json'))).frozen;
 assert.equal(receipt.practice,true);assert.equal(receipt.id,'PRACTICE');assert.deepEqual(receipt.top,first.top);
 fs.mkdirSync(f('conflict-first'));
 call(['senseq.cjs',f('renamed.zip'),f('conflict.html'),'--freeze'],true);
 assert(!fs.existsSync(f('conflict.html'))&&!fs.existsSync(f('conflict.json')));
 call(['senseq.cjs',f('B01.enet'),f('bad.html'),'--freeze'],true);
 call(['senseq.cjs',f('renamed.zip'),f('bad.html'),'--freeze','--observations',f('trial.json')],true);
 assert(!fs.existsSync(f('bad.html'))&&!fs.existsSync(f('bad-first')));
 console.log('PASS · '+cases+' netlist scenarios preserve electrical results and queue, ZIP integrity, field filtering, SI units, CLI freeze and practice exclusion.');
}
if(require.main===module)test();
module.exports={unpack};
