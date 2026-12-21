'use strict';
const path=require('node:path'),fs=require('node:fs'),assert=require('node:assert/strict'),cp=require('node:child_process'),crypto=require('node:crypto');
const bench=require('./loss-bench.cjs');
const read=f=>JSON.parse(fs.readFileSync(f,'utf8').replace(/^\uFEFF/,''));
const file=f=>path.resolve(__dirname,f),sha=f=>crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
const base='examples/twin/SQ02',native=base+'/SQ02.eprj3',off='examples/power-off/SenseQ',local=off+'/SenseQ.eprj3';
const pub='examples/feather.enet';
const demo=['--target-ua','150','--source-v','3.3','--port-nets','DUT','GND'];
const p1=['--pin-v','TP3.1','.642'],p2=['--pin-v','JP1.1','0'];
const cases=[
 ['threshold',local,['--target-ua','100']],
 ['alone',local,['--target-ua','100','--source-v','4']],
 ['reserve',off+'.enet',['--target-ua','100','--source-v','4']],
 ['first',native,demo],
 ['pin',native,[...demo,...p1]],
 ['pinNetlist',base+'.enet',[...demo,...p1]],
 ['joint',native,[...demo,...p1,...p2]],
 ['two',native,[...demo,...p1,'--pin-v','TP4.1','.642']],
 ['mismatch',base+'.enet',[...demo,...p1,'--measured-ua','100','--whole-input']],
 ['conditional',base+'.enet',[...demo,...p1,'--measured-ua','100']],
 ['external',pub,['--target-ua','20','--source-v','4.2','--port-nets','VBAT','GND']]
];
function main(args){
 if(args.length&&!(args.length===2&&args[0]==='--write'))throw Error('Usage: node verify-loss.cjs [--write new.json]');
 const root=fs.mkdtempSync(path.join((fs.mkdirSync(file('build'),{recursive:true}),file('build')),'loss-'));
 const originals=[...new Set([...cases.map(t=>t[1]),'examples/twin/SQ02/sch/Schematic1/P1.esch2','examples/power-off/SenseQ/sch/Schematic1/P1.esch2'])];
 const hashes=()=>Object.fromEntries(originals.map(name=>[name,sha(file(name))]));
 const before=hashes(),records=[];
 function run(id,src,opts,fail){
  const dest=path.join(root,id+'.html'),flags=src.endsWith('.eprj3')?['--project-files']:[];
  const call=['senseq.cjs',src,dest,...flags,...opts,'--markdown'];
  const z=cp.spawnSync(process.execPath,call,{cwd:__dirname,windowsHide:true,encoding:'utf8',timeout:30000});
  if(fail){
   assert.equal(z.status,1);assert.match(z.stderr,fail);
   if(id!=='joint')for(const ext of ['.html','.json','.md'])assert(!fs.existsSync(path.join(root,id+ext)));
   return;
  }
  assert.equal(z.status,0,z.stderr);
  const row=read(path.join(root,id+'.json')),f=row.preflight.lossFloor;
  assert(f&&f.port);assert.equal(row.drc,null);
  assert.match(fs.readFileSync(path.join(root,id+'.md'),'utf8'),/电阻损耗下限/);
  assert(fs.readFileSync(dest,'utf8').includes('function LossUI('));
  records.push({id,input:src,options:[...flags,...opts],components:row.coverage.components,nets:row.coverage.nets,
   port:[f.port.pa,f.port.pb],status:f.state,perV:f.perV,limitV:f.limitV,baseUA:f.baseUA??null,floorUA:f.floorUA,
   pins:f.pins.map(t=>t.pin),proof:(f.proof||f.unitProof).map(q=>q.id),groups:f.paths?.count??null,
   necessaryGroups:f.paths?.minimum??null,sufficient:f.sufficient?.nets??null,next:f.probes?.[0]?.pin??null,
   toleranceReview:f.toleranceReview?{unmarked:f.toleranceReview.ids,widerUA:f.toleranceReview.trialUA??null,probe:f.toleranceReview.probe??null,over:f.toleranceReview.over??null}:null,
   editCheck:f.edits?{minFactor:f.edits.minFactor,doubledUA:f.edits.twiceUA,excluded:f.edits.excluded.map(t=>t.id)}:null,
   reading:row.triage.lossCheck?.state??null,settled:row.triage.settled});
  return row;
 }
 const items=Object.fromEntries(cases.map(t=>[t[0],run(...t)]));
 const study=id=>items[id].preflight.lossFloor;
 assert.equal(study('threshold').state,'missing');assert(Math.abs(study('threshold').limitV-3.03)<1e-6);
 assert.equal(study('alone').state,'over');assert.equal(study('alone').floorUA,study('reserve').floorUA);
 assert.deepEqual(study('alone').proof,study('reserve').proof);
 assert.deepEqual(study('pin').proof,study('pinNetlist').proof);
 assert.equal(study('alone').toleranceReview,null);
 assert.deepEqual(study('pin').toleranceReview.ids,['R1','R2']);
 assert(Math.abs(study('pin').toleranceReview.trialUA-232.729504)<.000001);
 assert.equal(study('first').state,'open');assert.equal(study('first').probes[0].pin,'TP3.1');
 assert(Math.abs(study('first').probes[0].lo-1.235082)<.000001);
 assert(Math.abs(study('pin').floorUA-241.946514)<.000001);
 assert.equal(study('joint').state,'over');assert.equal(study('joint').proof.length,3);
 assert.deepEqual(study('joint').sufficient.nets,['SCL']);
 assert.equal(study('two').paths.minimum,2);
 assert.deepEqual(study('pin').edits.excluded.map(t=>t.id),['R1']);
 assert.deepEqual(study('joint').edits.excluded.map(t=>t.id),['R1','R3']);
 assert(study('two').edits.twiceOver);
 assert.equal(items.mismatch.triage.lossCheck.state,'conflict');assert.equal(items.conditional.triage.lossCheck.state,'unbound');
 assert(!items.mismatch.triage.settled);assert.equal(items.mismatch.triage.items[0].conflict,true);
 assert.equal(study('external').state,'over');assert.deepEqual(study('external').proof.map(t=>t.id),['R1','R3']);
 const digest=sha(path.join(root,'joint.html'));
 run('joint',native,demo,/不会覆盖/);assert.equal(sha(path.join(root,'joint.html')),digest);
 run('feed',native,['--source-v','3.3','--port-nets','DUT','NotAGround'],/不同、有明确引脚/);
 run('mixed',native,[...demo,'--power-port','BT7'],/请只填/);
 run('negative',native,[...demo,'--measured-ua','-1'],/负值/);
 run('repeated',native,[...demo,'--source-v','4.4'],/重复/);
 run('wiring',native,[...demo,...p1,'--pin-v','U1.6','2.4'],/同网引脚/);
 run('duplicate',native,[...demo,...p1,...p1],/重复/);
 run('ack',native,['--source-v','3.3','--whole-input','--measured-ua','150'],/明确指定/);
 run('missing',native,['--source-v','3.3','--pin-v','TP3.1'],/2 项/);
 run('nonfinite',native,['--target-ua','Infinity'],/十进制数/);
 run('two-modes',native,[...demo,'--whole-input','--measured-ua','125','--use-current','--current','examples/pulse-simulated.csv'],/波形均值/);
 assert.deepEqual(before,hashes());
 const replay=bench.run();
 assert.equal(replay.held,replay.trials);assert.equal(replay.certified,replay.trials);assert.equal(replay.loose,0);
 const record={format:'senseq-loss-1',method:'Folder reader, exported JLCEDA netlist, public logical excerpt and constructed voltages. No measurements or native DRC. See LOSS_FLOOR.md.',
   files:before,unchanged:true,records,simulation:replay};
 if(args.length)fs.writeFileSync(args[1],JSON.stringify(record,null,1)+'\n',{flag:'wx'});
 else assert.deepEqual(record,read(file('validation/loss-2.18.0.json')));
 console.log('PASS',records.length,'replays with unmodified inputs, CLI refusals and independent optimization',replay);
}
if(require.main===module)main(process.argv.slice(2));
