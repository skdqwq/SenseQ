'use strict';
const fs=require('node:fs'),assert=require('node:assert/strict'),review=require('./engine'),facts=require('./facts.json'),cat=require('./catalog.json'),ext=require('./external.json'),cfg=require('./examples/conditions.json'),{readHandbook}=require('./handbooks');
const read=file=>JSON.parse(fs.readFileSync(file,'utf8'));
const source=k=>read('examples/'+k+'/SenseQ.enet');
const byId=(r,id)=>Object.values(r.components).find(c=>c.props.Designator===id);
const run=(file,env=cfg)=>review.audit(file,env,facts,cat);
const has=(record,id,status)=>record.reports.some(t=>t.id===id&&t.status===status);
const matched=(r,changes)=>{const d=structuredClone(r);changes(d,id=>byId(d,id));return run(d)};
const near=(a,b,eps=1e-6)=>assert(Math.abs(a-b)<eps,String(a)+' vs '+b);
const origin=source('risk'),fixed=source('nominal'),wrong=run(origin),good=run(fixed);
let i=0;
function test(name,fn){try{fn();console.log('ok '+ ++i+'  '+name)}catch(e){console.error(name);throw e;}}
test('四个原生记录均有 12 个器件、34 脚、6 网，核对无引脚或阻值差别',()=>{
 for(const k of ['risk','nominal','linked','linked-nominal']){
   const c=read('examples/'+k+'/check.json');
   assert.deepEqual([c.nodes,c.pins,c.nets],[12,34,6]);assert(!c.diff.length&&!c.valDiff.length&&!c.overlaps.length);
   assert.equal(c.passed,!k.startsWith('linked'));assert.deepEqual(c.issues.map(x=>x.rule),k.startsWith('linked')?['ATTRMATCHCODE']:[]);
 }
});
test('A/B 逐脚不变，只改变三个阻值',()=>{
 const sig=o=>Object.values(o.components).flatMap(t=>Object.values(t.pinInfoMap).map(p=>[t.props.Designator,p.number,p.name,p.net].join(','))).sort();
 assert.deepEqual(sig(origin),sig(fixed));assert.equal(sig(origin).length,34);
 const diff=Object.values(origin.components).filter(q=>byId(fixed,q.props.Designator).props.Value!==q.props.Value).map(t=>t.props.Designator);
 assert.deepEqual(diff,['R1','R3','R4']);
});
test('A 存在一项绝对上限风险、三项条件风险',()=>{
 assert.deepEqual(wrong.counts,{danger:1,risk:3,ask:0,ok:2});assert.equal(wrong.covered,2);near(wrong.outputs[0].v,4.389);
 assert(has(wrong,'U2-supply-8 / 6','danger'));near(wrong.lanes[0].rt,847.3);
 near(wrong.lanes[1].ma,(4.389-.4)*1000/680);
});
test('B 六项标称检查成立',()=>{assert.equal(good.counts.ok,6);near(good.outputs[0].v,3.2945);near(good.lanes[0].rt,279.609);near(good.lanes[1].ma,.877,0.001)});
test('只改反馈上臂后，两项总线问题仍在',()=>{const r=run(origin,{...cfg,overrides:{R1:'49.9k'}});assert.deepEqual(r.counts,{danger:0,risk:2,ask:0,ok:4})});
test('重命名网络和位号，调换被动器件脚序',()=>{
 const q=structuredClone(origin),names={VIN5:'EXT',VDD_3V3:'PLANE',FB:'SENSE',SDA:'DATA',SCL:'CLOCK'};
 for(const u of Object.values(q.components)){u.props.Designator+='17';for(const v of Object.values(u.pinInfoMap))v.net=names[v.net]||v.net;
  if(u.props.Designator.startsWith('R')){const [p,w]=Object.values(u.pinInfoMap);[p.net,w.net]=[w.net,p.net]}}
 const r=run(q,{...cfg,rails:{EXT:5},targetNet:'PLANE'});assert.deepEqual(r.counts,wrong.counts);assert.equal(r.outputs[0].top,'R117');
});
test('没有输入条件时，不能从 3V3 名字推断供电',()=>{const r=run(fixed,{});assert(!r.counts.danger&&!r.counts.risk);assert(has(r,'U2-supply-8 / 6','ask'));assert.equal(r.lanes[0].status,'ask')});
test('编号反查可以恢复缺失的型号',()=>{
 const q=source('linked');
 for(const id of ['U1','U2'])for(const k of ['Manufacturer Part','Value','Name','DeviceName'])delete byId(q,id).props[k];
 const r=run(q);assert.deepEqual(r.counts,wrong.counts);assert(r.ics.every(c=>c.source==='立创编号'));
});
test('型号与编号不符时禁止套用',()=>{const r=matched(source('linked'),(q,get)=>{get('U2').props['Manufacturer Part']='BMP280'});assert(has(r,'identity-U2','ask'));assert(!r.counts.danger)});
test('同名错脚、错误封装均停止供电判断',()=>{
 for(const f of [c=>c.pinInfoMap[1].name='OUT',c=>c.props.FootprintName='WSON-6']){
  const r=matched(origin,(q,get)=>f(get('U1')));assert(has(r,'mapping-U1','ask'));assert(!r.counts.danger)
 }
});
test('DNP、未知阻值和额外反馈负载均阻断传播',()=>{
 for(const f of [(q,g)=>g('R1').props.DNP='yes',(q,g)=>g('R1').props.Value='???',(q,g)=>g('R4').pinInfoMap[2].net='FB']){
  const r=matched(origin,f);assert(!r.outputs.length&&!r.counts.danger);assert(has(r,'U2-supply-8 / 6','ask'));
 }
});
test('EN 未确定、供电不够、分压电流太低，不认定过压',()=>{
 for(const e of [{...cfg,rails:{VIN5:4}},{...cfg,overrides:{R1:'6.98M',R2:'1M'}}])assert(!run(origin,e).counts.danger);
 const r=matched(origin,(q,g)=>g('U1').pinInfoMap[3].net='EN');assert(!r.counts.danger&&r.counts.ask>0)
});
test('跨 0 Ω 仍能追溯，DNP 则断开',()=>{
 const q=structuredClone(origin),j=q.components.jumper=structuredClone(byId(q,'R3'));j.props.Designator='R9';j.props.Value='0R';j.pinInfoMap[2].net='SENS';
 byId(q,'U2').pinInfoMap[8].net='SENS';assert(has(run(q),'U2-supply-8 / 6','danger'));
 j.props.DNP=1;assert(has(run(q),'U2-supply-8','ask'));
});
test('有明确冲突的供电不得给下游报通过',()=>{
 const a=run(fixed,{...cfg,rails:{VIN5:5,VDD_3V3:5}});assert(has(a,'U2-supply-8 / 6','ask'));
 const b=matched(fixed,(q,g)=>{q.components.reg2=structuredClone(g('U1'));q.components.reg2.props.Designator='U3';});
 assert(has(b,'multi-VDD_3V3','ask'));assert(has(b,'U2-supply-8 / 6','ask'));
});
test('区分器件工作范围与绝对上限',()=>{
 const a=run(origin,{...cfg,overrides:{R1:'60k'}});assert(has(a,'U2-supply-8 / 6','risk'));assert.equal(a.counts.danger,0)
});
test('同一对网络上同址才告警，切换 SDO 或 SPI 后撤回',()=>{
 const q=structuredClone(fixed),u=q.components.sensor=structuredClone(byId(q,'U2'));u.props.Designator='U3';assert(has(run(q),'U3-addr','risk'));
 u.pinInfoMap[5].net='VDD_3V3';assert(!run(q).counts.risk);
 u.pinInfoMap[5].net='GND';u.pinInfoMap[2].net='CS';assert(has(run(q),'U3-i2c','ask'));assert(!run(q).counts.risk);
});
test('跨电源上拉能识别，混合电压需复核',()=>{
 const q=structuredClone(fixed),x=byId(q,'R3');x.pinInfoMap[1].net='VIN5';assert(has(run(q),'U2-logic-SDA','danger'));
 const p=q.components.dup=structuredClone(x);p.props.Designator='R5';p.pinInfoMap[1].net='VDD_3V3';assert(has(run(q),'line-SDA','ask'));assert(!run(q).counts.danger)
});
test('缺少模式与电流预算时保留待确认',()=>{const r=run(fixed,{...cfg,khz:null,sink:null});assert(r.lanes.every(c=>c.status==='ask'))});
test('不支持的料号仍保留覆盖缺口',()=>{
 const n=matched(fixed,(q,get)=>{get('U1').props['Manufacturer Part']='UNKNOWN';get('U2').props['Manufacturer Part']='BME680'});
 assert(!n.covered&&has(n,'no-model','ask')&&!n.counts.ok)
});
test('阻值与电容单位、超大数和非法输入',()=>{
 for(const [v,x] of [['3k3',3300],['4R7',4.7],['0Ω',0],['100 mΩ',.1],['100M',1e8],['3.3 kΩ',3300],['3k ±5%',null],['9'.repeat(500),null]])assert.equal(review.resistance(v),x);
 near(review.capUF('100 nF'),.1);near(review.capUF('2.2 μF'),2.2);assert.equal(review.capUF('104'),null);
 assert.throws(()=>run({}));assert.throws(()=>matched(fixed,(q,g)=>{g('R4').props.Designator='R1'}));
});
test('三份模块原理图的两条线分别求并联，能关闭单组上拉',()=>{
 for(const [e,r,ma,status] of [[[1,0,0],2200,1.31818,'ok'],[[1,1,0],1100,2.63636,'ok'],[[1,1,1],2200/3,3.95455,'risk'],[[0,0,0],null,null,'ask']]){
  const ls=review.modules(ext,{...cfg,vbus:3.3,installed:[1,1,1],enabled:e},facts);
  assert.equal(ls.length,2);
  for(const lane of ls){assert.equal(lane.status,status);if(r){near(lane.eq,r);near(lane.ma,ma,.0001)}else assert.equal(lane.eq,null)}
 }
});
test('自动报告均能定位原厂依据，遇陌生 PDF 拒绝',()=>{
 for(const r of wrong.reports)for(const k of r.sources){const [id,slot]=k.split('.');assert(facts[id].rows[slot].page>0)}
 assert.throws(()=>readHandbook(['hello'],'x'));assert.throws(()=>readHandbook(['BME280 BST-BME280-DS001-23'],'x'));
});
test('U 位号配 CONN-TH 封装时不把接线端子算作芯片',()=>{
 const a=matched(fixed,(q,get)=>{const x=get('J1');x.props.FootprintName='CONN-TH_2P-P5.00';x.props.Designator='U9'});
 assert.equal(a.ics.length,2);assert.equal(a.covered,2)
});
test('运放供电正常但输入偏置越界，供电未知则反推静态下限',()=>{
 const q=read('examples/bias.enet'),r=v=>run(q,{rails:{VCC:v}});
 assert(has(r(5),'U3-op-rail','ok'));assert(has(r(5),'U3-bias-3','risk'));assert(has(r(9),'U3-bias-3','ok'));
 const m=r(null).reports.find(t=>t.id==='U3-bias-3');assert.equal(m.status,'ask');assert(m.body.includes('至少需 8 V'));
 const v=run(q,{rails:{VCC:6},overrides:{R4:'20k',R6:'50k'}});assert(has(v,'U3-bias-3','ok'));
 q.components.amp.props['Manufacturer Part']='TL072H';assert.equal(r(5).covered,0)
});
test('原理图封装标为直插，器件库标贴片，提示核对',()=>{
 const q=read('examples/bias.enet'),u=q.components.amp.props;u['Manufacturer Part']='NE555DR';u['Supplier Part']='C7593';
 const r=run(q,{});assert(has(r,'mapping-U3','ask'));assert(r.ics[0].conflictPackage);assert.equal(r.covered,0)
});
console.log('PASS '+i+' 组。');
