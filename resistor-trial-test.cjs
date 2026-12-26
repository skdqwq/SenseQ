'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {spawnSync}=require('node:child_process');
const {createHash}=require('node:crypto');
const A=require('./analysis.js'),RT=require('./resistor-trial.js'),P=require('./project-files.js'),U=require('./desk-units.js');
const Triage=require('./triage.js'),Revision=require('./revision.js'),app=require('./senseq.cjs');
const pack=app.data(),read=f=>JSON.parse(fs.readFileSync(path.resolve(__dirname,f),'utf8').replace(/^\uFEFF/,''));
const digest=b=>createHash('sha256').update(b).digest('hex');
const condition={budgetUA:150,lossFloor:{from:'DUT',ref:'GND',sourceV:3.3,pins:[{pin:'TP3.1',v:.642}]}};
const run=(raw,env)=>A.run(raw,env,pack);
const spec={ids:['R2'],ohms:22000,samePins:true};
const check=(t,v)=>assert(Math.abs(t-v)<1e-7,t+' vs '+v);
function inputs(){
 for(const [n,v] of [['22Ｋ',22000],['2M2',2200000],['10 mΩ',.01],['1K5',1500],['0R1',.1],['4.7 kΩ',4700],['3.3千欧',3300],['1e4',10000],['12Ω',12]])assert.equal(U.parse(n,'ohm'),v);
 for(const n of ['3.3V','-2k-3','10uF','1m','2K2k','0x7B','3k ±1%'])assert.throws(()=>U.parse(n,'ohm'));
}
async function sourceTrial(){
 const hashes={},device='08efb4730c46f56c';
 const sheets=pack.tutorial.map(f=>{
  const source=fs.readFileSync(path.join(__dirname,'examples','twin',f.path));
  assert.equal(digest(source),digest(f.text));
  hashes[f.path]=digest(source);return f;
 });
 assert.equal(Object.keys(hashes).length,2);
 async function project(copy){
  const files=sheets.map(f=>{
   let s=f.text;
   if(copy&&f.path.endsWith('.esch2')){
    const lines=s.split('\n');
    const idx=lines.findIndex(l=>l.includes('"docType":"DEVICE"')&&l.includes('"uuid":"'+device+'"'));
    assert(idx>=0&&lines[idx+1].includes('"Value":"9.1k"'));
    lines[idx+1]=lines[idx+1].replaceAll('9.1k','22k');
    s=lines.join('\n');
   }
   const bytes=new TextEncoder().encode(s);
   return {webkitRelativePath:f.path,size:bytes.length,arrayBuffer:async()=>bytes.buffer};
  });
  const folder=await P.folder(files);
  return (await folder.read(folder.list[0])).raw;
 }
 const raw=await project(false),altered=await project(true);
 const props=raw=>new Map(Object.values(raw.components).map(t=>[t.props.Designator,t.props.Value]));
 const a=props(raw),b=props(altered);
 assert.deepEqual([...a.keys()].filter(k=>a.get(k)!==b.get(k)),['R2']);
 const snapshot=JSON.stringify(raw);
 const first=run(raw,condition),after=run(altered,condition),base=first.preflight.lossFloor,changed=after.preflight.lossFloor;
 const predicted=run(raw,{...condition,resistorTrial:spec});
 const q=predicted.preflight.resistorTrial;
 assert.equal(base.state,'over');assert.equal(changed.state,'open');
 assert.deepEqual(predicted.preflight.lossFloor,base);
 assert.equal(q.afterUA,changed.floorUA);assert.equal(q.beforeUA,base.floorUA);
 assert.equal(q.state,changed.state);
 assert.equal(Triage.scope(predicted,{...condition,resistorTrial:spec}),Triage.scope(first,condition));
 assert.deepEqual(Triage.summary(Triage.run(first,condition,{})),Triage.summary(Triage.run(predicted,{...condition,resistorTrial:spec},{})));
 const separate=run(raw,{...condition,resistorTrial:{...spec,samePins:false}}).preflight.resistorTrial;
 assert(separate.pinsOmitted);assert.deepEqual(separate.held,[]);assert.equal(separate.beforeUA,base.baseUA);assert.equal(separate.afterUA,changed.baseUA);
 assert.deepEqual(JSON.stringify(raw),snapshot);
 const invalid=[{ids:['R1','R2']},{ids:[]},{ids:['U1']},{ids:['R2','R2']},{ids:['R3']},{ohms:0},{ohms:Infinity},{ohms:-1},{ohms:9100},{samePins:2},{signal:1}];
 for(const bad of invalid)assert.throws(()=>run(raw,{...condition,resistorTrial:{...spec,...bad}}));
 const unpinned={...condition,lossFloor:{...condition.lossFloor,pins:[]}};
 assert.throws(()=>run(raw,{...unpinned,resistorTrial:spec}),/电位/);
 const rev=Revision.compare(raw,altered,{...condition,resistorTrial:spec},pack,{});
 assert(!JSON.stringify(rev).includes('"resistorTrial"'));
 return {hashes,component:'R2',originalOhms:q.beforeOhms,copyOhms:q.ohms,originalUA:base.floorUA,modifiedFileUA:changed.floorUA,
  predictedUA:q.afterUA,assumeSamePins:q.held,freePinsUA:separate.afterUA};
}
function divider(){
 const raw=read('examples/power-off/SenseQ.enet');
 const env={standbyPlans:[{source:'BT22',capacityMAh:600,usablePct:80,days:180,sourceV:4,tolerancePct:1}],lossFloor:{source:'BT22'}};
 const base=run(raw,env).preflight,inputs=RT.options(base.lossFloor),both=inputs[0].ids;
 assert.deepEqual(both,['R31','R32']);
 let count=0;
 for(const ids of [both,['R31'],['R32']])for(const ohms of [4700,6800,12000,18000,22000,27000,33000,39000,47000,75000,100000]){
  const trial={ids,ohms},r=run(raw,{...env,resistorTrial:trial}),q=r.preflight.resistorTrial,d=q.dividers[0];
  assert.deepEqual(r.preflight.lossFloor,base.lossFloor);
  assert.deepEqual(r.preflight.standbyPlans,base.standbyPlans);
  const top=ids.includes('R31')?ohms:15000,bottom=ids.includes('R32')?ohms:15000;
  check(d.oldV,2);check(d.newV,4*bottom/(top+bottom));check(d.newOhms,top*bottom/(top+bottom));
  assert.equal(d.ratioChanged,ids.length===1);assert.equal(d.ref,'BT22.2');
  const revised=structuredClone(raw);
  for(const u of Object.values(revised.components))if(ids.includes(u.props.Designator))u.props.Value=String(ohms);
  const fresh=run(revised,env).preflight;
  assert.equal(fresh.lossFloor.floorUA,q.afterUA);assert.deepEqual(fresh.lossFloor.horizon,q.horizon);
  check(fresh.dividers[0].rth,d.newOhms);check(fresh.dividers[0].ratio*4,d.newV);
  count++;
 }
 assert(RT.changed({...env,resistorTrial:spec},{...env,budgetUA:20,resistorTrial:spec}));
 assert(!RT.changed({...env,resistorTrial:spec},{...env,measuredUA:30,resistorTrial:spec}));
 return count;
}
function cli(){
 const base=path.join(__dirname,'build');fs.mkdirSync(base,{recursive:true});
 const work=fs.mkdtempSync(path.join(base,'trial-'));
 const input='examples/twin/SQ02/SQ02.eprj3',sq=['--project-files','--source-v','3300mV','--target-ua','0.15mA','--port-nets','DUT','GND','--pin-v','TP3.1','642mV'];
 function go(n,args,ok){
  const stem=path.join(work,n),sub=spawnSync(process.execPath,['senseq.cjs',input,stem+'.html',...sq,...args,'--markdown'],{cwd:__dirname,windowsHide:true,encoding:'utf8'});
  assert.equal(sub.status===0,ok,sub.stderr);
  for(const ext of ['.html','.json','.md'])assert.equal(fs.existsSync(stem+ext),ok);
  if(!ok)return;
  const payload=read(stem+'.json'),md=fs.readFileSync(stem+'.md','utf8');
  assert.match(md,/阻值对照试算/);assert.equal(payload.preflight.lossFloor.floorUA,241.946513599);
  assert.deepEqual(payload.preflight.resistorTrial,run(payload.session.raw,payload.settings).preflight.resistorTrial);
  return payload.preflight.resistorTrial;
 }
 const plain=go('free',['--try-r','R2','22k'],true);
 assert.equal(plain.beforeUA,plain.afterUA);
 const same=go('hold',['--try-r','R2','22kΩ','--assume-same-pins'],true);
 assert.equal(same.afterUA,105.874660303);
 go('duplicate',['--try-r','R2','22k','--try-r','R1','33k'],false);
 go('absent',['--assume-same-pins'],false);
 go('wrong-unit',['--try-r','R2','100uA'],false);
 go('wrong-id',['--try-r','R61','22k'],false);
}
(async()=>{
 inputs();
 const mutation=await sourceTrial(),dividerCases=divider();cli();
 console.log('TRIAL '+JSON.stringify({mutation,dividerCases,cli:6}));
 console.log('PASS real document change, trial vs fresh analysis, original isolation, divider checks and CLI');
})().catch(e=>{console.error(e);process.exitCode=1});
