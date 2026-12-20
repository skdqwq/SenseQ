'use strict';
const assert=require('node:assert/strict'),S=require('./analysis.js'),P=require('./supply.js'),D=require('./senseq.cjs').data();
const T=require('./triage.js'),B=require('./labbook.js'),fs=require('node:fs'),path=require('node:path');
const file=k=>JSON.parse(fs.readFileSync(path.join(__dirname,'examples/supply.'+k),'utf8'));
const fixture=file('enet'),config=file('json'),request=config.powerChains[0];
const run=(raw=fixture,env={})=>S.run(raw,env,D),check=(opts={},raw=fixture)=>run(raw,{powerChains:[{...request,...opts}]}).preflight.checks[0];
const modify=f=>{const raw=structuredClone(fixture);f(raw.components);return raw};
const paths=f=>run(modify(f)).preflight.supplyPaths;
const equal=(a,b)=>assert(Math.abs(a-b)<Math.max(1,Math.abs(b))*1e-8,a+' != '+b);
const pin=(number,name,net)=>({number:String(number),name,net});
const first=run(),q=first.preflight.supplyPaths[0];
assert.equal(first.preflight.supplyPaths.length,1);assert.equal(first.preflight.checks.length,0);
assert.equal(q.index,undefined);assert.equal(q.railV,null);assert.equal(q.contactMA,300);
assert.equal(P.path(q),'BT8 → S12 → U4 → R15 → U27');assert.equal(q.profile.id,'esp32c3');
assert.deepEqual(q.converter,['U4.1','U4.2','U4.3','U4.2']);assert.equal(q.load[0],'U27.1');
assert.equal(first.power.passive.measured,null);
const plain=B.checklist('trial',first,T.run(first,{}),{});assert(plain.includes('供电候选'));assert(!plain.includes('323.53'));
const out=run(fixture,config),test=out.preflight.checks[0],plan=T.run(out,config);
assert(plan.restricted);assert.equal(plan.measured,null);assert.equal(test.status,'insufficient');
assert.deepEqual(plan.queue[0].path,['BT8','S12','U4','R15','U27']);
assert.equal(out.preflight.supplyPaths[0].index,0);assert.equal(test.comparison.status,'insufficient');
equal(test.needMA,275);equal(test.estimatedMA,275/.85);equal(test.comparison.needMA,1650/4.5);
equal(test.availableMA,300*6/3.3);equal(test.comparison.estimatedAvailableMA,300*4.5*.85/3.3);
equal(test.batteryTrial[0].ua,100);equal(test.batteryTrial[1].ua,75);
equal(check({capacityMAh:1000}).batteryTrial[0].percent,7.2);
assert.equal(check({compareV:null}).status,'conditional');
assert.equal(check({compareV:null,efficiencyPct:100}).status,'review');
assert.equal(check({compareV:6,efficiencyPct:100}).comparison,undefined);
assert.equal(check({profile:null,outputV:3,minSupplyMA:600,efficiencyPct:100,compareV:null}).status,'review');
assert.equal(check({profile:null,outputV:3,minSupplyMA:601,efficiencyPct:100,compareV:null}).status,'insufficient');
const md=B.checklist('trial',out,plan,config);for(const word of ['366.67','323.53','常接电阻','R15','触点','espressif'])assert(md.includes(word),word);
for(const opts of [{sourceV:0},{sourceV:Infinity},{efficiencyPct:101},{efficiencyPct:0},{capacityMAh:-10},{compareV:'5'},{profile:'imaginary'},{contactMA:1000},{outputV:5},{minSupplyMA:200},{profile:null},{load:'U53'},{contact:['S12.1','S12.2']}]){
 assert.throws(()=>check(opts),/powerChains/);
}
assert.throws(()=>run(fixture,{...config,ground:'COM',rails:{PACK:5}}),/冲突/);
assert.throws(()=>run(fixture,{powerChains:[request,request]}),/同一供电通路/);
const asPins=P.terminals(q),wired={...asPins,sourceV:6,outputV:3.3,minSupplyMA:500};
assert.deepEqual(check(asPins),test);
const labelGone=modify(a=>a.U27.props['Manufacturer Part']='unknown');
assert.throws(()=>check({},labelGone),/参考资料/);
assert.equal(check({profile:null,outputV:3.3,minSupplyMA:500},labelGone).status,'insufficient');
assert.equal(paths(a=>a.U27.props['Manufacturer Part']='ESP32-C6')[0].profile,null);
assert.equal(paths(a=>a.U27.pinInfoMap[1].name='5V')[0].profile,null);
assert.equal(paths(a=>a.U27.props['Manufacturer Part']='ESP32-S3-WROOM-1')[0].profile.id,'esp32s3');
assert.equal(paths(a=>a.U27.props['Manufacturer Part']='ESP32-WROOM-32')[0].profile.id,'esp32');
assert.equal(paths(a=>{a.U27.pinInfoMap[1].name='VCC';a.U27.props['Manufacturer Part']='SU-03T'})[0].profile.id,'su03t-16');
assert.equal(paths(a=>{a.U27.pinInfoMap[1].name='VCC';a.U27.props['Manufacturer Part']='SU-03TX'})[0].profile,null);
const noRating=modify(a=>delete a.S12.props['Contact Current']);assert.throws(()=>check({},noRating),/contactMA/);
assert.equal(check({contactMA:400},noRating).fromProperties,false);
assert.throws(()=>check({},modify(a=>a.S12.props.Description='触点电流：100mA')),/冲突/);
assert.throws(()=>check({},modify(a=>a.S12.props['Contact Current']='300mA - 1A')),/contactMA/);
assert.equal(paths(a=>{delete a.R21;delete a.R22}).length,1);
const shared=modify(a=>{
 a.U28=structuredClone(a.U27);a.U28.props.Designator='U28';a.U28.props['Manufacturer Part']='other';
 a.U28.pinInfoMap[1].net='OUTPUT';
});
assert.deepEqual(check({},shared).otherLoads,['U28']);
equal(check({},shared).needMA,275);
const both=check({extraMA:100},shared);
equal(both.needMA,330);equal(both.minSupplyMA,500);equal(both.totalMA,600);
assert.throws(()=>check({extraMA:-1},shared),/非负数/);
shared.components.U28.props.DNP='yes';assert.deepEqual(check({},shared).otherLoads,[]);
for(const m of [
 a=>a.R15.props.Value='10R',a=>a.R15.props.DNP='yes',a=>delete a.R15,
 a=>a.U4.pinInfoMap[2].net='OTHER',a=>a.U27.pinInfoMap[1].net='OTHER',
 a=>a.U4.pinInfoMap[3].net='SWITCHED',a=>a.U4.pinInfoMap[3].net='PACK',
 a=>a.U4.pinInfoMap[3].net='COM',a=>a.S12.pinInfoMap[2].net='PACK',
 a=>{a.R21.props.Value='0R';a.R21.pinInfoMap[2].net='SWITCHED'},
 a=>{a.R21.props.Value='0R';a.R21.pinInfoMap[2].net='COM'},
 a=>{a.U27.pinInfoMap[9].net='OTHER';a.U27.pinInfoMap[19].net='OTHER'}
]){
 const d=modify(m);assert.equal(run(d).preflight.supplyPaths.length,0);
 const fail=run(d,{powerChains:[wired]}).preflight.checks[0];assert.equal(fail.status,'unknown');assert(!('needMA'in fail));assert(!('batteryTrial'in fail));
 assert.throws(()=>check({},d),/没有唯一/);
}
for(const m of [
 a=>a.BT8.props.DNP='yes',a=>a.S12.props.DNP='yes',a=>a.U4.props.DNP='yes',a=>a.U27.props.DNP='yes',
 a=>{a.BT8.pinInfoMap[1].name='1';a.BT8.pinInfoMap[2].name='2'},
 a=>a.U27.pinInfoMap[1].name='GPIO5',a=>a.U4.pinInfoMap[2].name='J',
 a=>a.U4.pinInfoMap[3].name='EN',a=>a.U4.pinInfoMap[4]=pin(4,'IN-',''),
 a=>a.U27.pinInfoMap[9].net='OTHER',a=>a.S12.pinInfoMap[1].net=''
])assert.equal(paths(m).length,0,String(m));
assert.throws(()=>run(modify(a=>a.U4.pinInfoMap[2].name='IO'),{powerChains:[wired]}),/共地/);
const amb=modify(a=>a.S12.pinInfoMap[3]=pin(3,'SPARE','SWITCHED'));
assert.equal(run(amb).preflight.supplyPaths.length,2);
assert.throws(()=>check({},amb),/没有唯一/);
assert.equal(check(asPins,amb).status,'insufficient');
const many=modify(a=>{for(let i=3;i<=53;i++)a.S12.pinInfoMap[i]=pin(i,'ALT','SWITCHED')});
assert(run(many).preflight.notes.some(s=>s.includes('扫描上限')));assert.throws(()=>check({},many),/完整指定/);
// Split input/output returns, changing pin order and reference designators. No resistor divider required.
for(let i=0;i<64;i++){
 const a=modify(z=>{
  const u=z.U4.pinInfoMap;
  u[1].name=i%2?'B+':'IN+';u[2].name=i%2?'B-':'IN-';u[3].name=i%2?'+':'OUT+';
  u[4]=pin(4,i%2?'-':'OUT-','RETURN_'+i);
  for(const j of [9,19])z.U27.pinInfoMap[j].net='RETURN_'+i;
  if(i%4===0){delete z.R21;delete z.R22}
  z.R15.props.Designator='L'+(400+i);z.R15.props.Value='10uH';
  z.S12.props.Designator='SW'+(100+i);z.BT8.props.Designator='BAT'+(30+i);z.U4.props.Designator='U'+(700+i);
  const t=z.S12.pinInfoMap;if(i%3===0)[t[1].net,t[2].net]=[t[2].net,t[1].net];
  t[3]=pin(3,'SHIELD','RETURN_'+i);
  for(const c of Object.values(z))for(const p of Object.values(c.pinInfoMap))p.net='node_'+i+'_'+p.net;
 });
 if(i%2)a.components=Object.fromEntries(Object.entries(a.components).reverse());
 const v=4+i/10,r=check({sourceV:v},a);equal(r.needMA,1650/v);assert.deepEqual(r.routes[3],['L'+(400+i)]);
 assert.deepEqual(r.parts,['BAT'+(30+i),'SW'+(100+i),'U'+(700+i),'U27']);
 a.components.U4.pinInfoMap[4].net='BROKEN';assert(!run(a).preflight.supplyPaths.length);
}
console.log('PASS · supply discovery, conditional limits, reversible checks, duplicate and missing pins, bypasses, incomplete scans and 64 rewired cases.');
