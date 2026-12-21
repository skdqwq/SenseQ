'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const A=require('./analysis.js'),T=require('./triage.js'),F=require('./loss-floor.js'),S=require('./loss-solver.js');
const data={facts:require('./facts.json'),catalog:require('./catalog.json')};
const fixture=(id,nets,value='',rest={},labels=[])=>({props:{Designator:id,Value:value,...rest},pinInfoMap:
 Object.fromEntries(nets.map((net,i)=>[i+1,{number:String(i+1),net,name:labels[i]||String(i+1)}]))});
const raw=(...parts)=>({components:Object.fromEntries(parts.map((t,i)=>['e'+i,t]))});
const r=(n,x,y,v,extra)=>fixture('R'+n,[x,y],''+v,extra);
const b=fixture('BT7',['RETURN','LINE'],'',{},['-','+']);
const chain=raw(b,r(3,'SENSE','RETURN','10k'),r(15,'LINE','SENSE','10k'),fixture('U2',['SENSE','GND'],'',{},['PA0','GND']),fixture('TP18',['SENSE']),fixture('C5',['LINE','GND'],'10uF'));
const from=(t,cfg={},env={})=>A.run(t,{...env,lossFloor:cfg},data).preflight.lossFloor;
const read=n=>JSON.parse(fs.readFileSync(path.join(__dirname,n),'utf8').replace(/^\uFEFF/,''));
const close=(x,y,abs=1e-6)=>assert(Math.abs(x-y)<abs,String(x)+' vs '+y);
const sq=read('examples/twin/SQ02.enet');
const trial={sourceV:3.3,from:'DUT',ref:'GND'},a={pin:'TP3.1',v:.642},h={pin:'U1.6',v:.642},j={pin:'JP1.1',v:0},d={pin:'TP4.1',v:.642};
const sqAt=(pins=[],budgetUA=150)=>from(sq,{...trial,pins},{budgetUA});
function main(){
 const basic=from(chain,{}, {budgetUA:60});
 assert.equal(basic.port.b,'RETURN');assert.equal(basic.port.pb,'BT7.1');assert.equal(basic.floorUA,null);assert.equal(basic.state,'missing');
 close(basic.limitV,1.212,2e-8);assert.match(F.summary(basic),/高于/);
 const exact={sourceV:4,sourceErrorMV:0,tolerancePct:0},z=from(chain,exact,{budgetUA:200});
 close(z.floorUA,200);assert.equal(z.state,'open');assert.equal(z.probes[0].pin,'TP18.1');
 close(z.probes[0].lo,2,.00001);close(z.probes[0].hi,2,.00001);
 assert.equal(from(chain,exact,{budgetUA:199.999999}).state,'over');
 assert.equal(from(chain,exact,{budgetUA:201}).state,'open');
 const x=from(chain,{sourceV:4},{budgetUA:210});close(x.baseUA,3.995e6/20200);
 assert.deepEqual(x.proof.map(t=>t.id),['R15','R3']);
 const known=from(chain,{...exact,pins:[{pin:'U2.1',v:1,errorMV:0}]},{budgetUA:210});
 close(known.floorUA,250);assert.equal(known.sufficient.nets[0],'SENSE');
 assert.equal(known.paths.count,1);assert(!known.bareBlocked);
 const controlled=from(chain,{...exact,pins:[{pin:'TP18.1',v:1.25,errorMV:250}]});
 close(controlled.floorUA,(2.5**2+1.5**2)/4*100);
 // Two source-ground networks and two ground names. An added load on
 // another reference cannot be charged against the battery automatically.
 const cross=raw(b,r(1,'LINE','RETURN','10k'),r(2,'LINE','SENSE','20k'),r(3,'SENSE','RETURN','20k'),
  r(4,'LINE','GND','1k'),r(5,'LINE','RETURN','0.01',{DNP:'TRUE'}),r(6,'LINE','GND','NC'),r(7,'LINE','OTHER','wrong'));
 const both=from(cross,exact,{budgetUA:90});
 close(both.floorUA,500);assert.equal(both.paths.minimum,2);assert.equal(both.paths.count,2);
 assert.equal(both.paths.groups.filter(t=>t.alone).length,2);
 assert.equal(both.omitted,1);assert(!both.proof.some(t=>['R4','R5','R6','R7'].includes(t.id)));
 assert.equal(both.edits.checked,3);assert.equal(both.edits.excluded.length,3);
 assert.equal(both.edits.twiceUA,250);assert(both.edits.twiceOver);assert.match(F.editAdvice(both),/两倍/);
 const cap=from(cross,exact,{budgetUA:450});
 assert.equal(cap.paths.minimum,1);assert(!cap.paths.groups.some(t=>t.alone));
 assert.match(F.groups(cap),/至少.*1 组/);
 assert.equal(cap.edits.excluded.length,0);
 const blockedSingles=from(cross,exact,{budgetUA:200});
 assert.deepEqual(blockedSingles.edits.excluded.map(e=>e.id),['R2','R3']);assert(!blockedSingles.edits.conditioned);
 close(sqAt([a,j]).edits.excluded.find(t=>t.id==='R3').ua,sqAt([a]).floorUA);
 assert(sqAt([a,j]).edits.conditioned);assert.match(F.editAdvice(sqAt([a,j])),/所填电位/);
 const zeroBudget=from(chain,exact,{budgetUA:0});
 assert.equal(zeroBudget.edits.minFactor,null);assert(zeroBudget.edits.twiceOver);
 const future=from(cross,{...exact,pins:[{pin:'R4.2',v:2,errorMV:0}]},{budgetUA:450});
 close(future.floorUA,1500);
 const duplicate=raw(b,fixture('BAT9',['A','GND'],'',{},['+','-']),r(2,'LINE','RETURN','22k'));
 assert.equal(A.run(duplicate,{},data).preflight.lossFloor,null);
 assert.throws(()=>from(duplicate,exact),/唯一输入/);
 close(from(duplicate,{...exact,source:'BT7'}).floorUA,4e6/22000);
 const reverse=raw(fixture('BT1',['A','B']),r(9,'A','B','10k'));
 assert.throws(()=>from(reverse,{source:'BT1'}),/极性/);
 close(from(reverse,{...exact,from:'B',ref:'A'}).floorUA,400);
 assert.throws(()=>from(raw(b,r(1,'RETURN','LINE',0)),exact),/零欧直通/);
 const zeros=from(raw(b,r(1,'RETURN','V',0),r(2,'V','LINE','100')),exact);
 assert.equal(zeros.links,1);assert.equal(zeros.floorUA,0);
 const a5=raw(b,r(1,'LINE','RETURN','10k',{Tolerance:'±5%'}));
 close(from(a5,exact).floorUA,4e6/10500);
 close(from(a5,exact,{useBOM:false,tolerances:{R1:1}}).floorUA,4e6/10500);
 close(from(a5,exact,{tolerances:{R1:10}}).floorUA,4e6/11000);
 close(from(a5,exact,{resTol:15}).floorUA,4e6/11500);
 const virtual=from(chain,exact,{bias:[{net:'SENSE',ref:'RETURN',ohms:5}],loads:[{net:'LINE',ref:'RETURN',ohms:5}]});
 close(virtual.floorUA,200);
 const series=sqAt(),one=sqAt([a]),end=sqAt([j]),joint=sqAt([a,j]),dual=sqAt([a,d]);
 assert.equal(series.probes[0].pin,'TP3.1');assert(series.probes[0].refined);
 close(series.probes[0].lo,1.2350822685);assert.match(F.question(series),/至少 1.23508 V/);
 close(one.floorUA,241.946513599);close(end.floorUA,298.241479176);
 close(end.floorUA,joint.floorUA);
 assert.equal(joint.proof.length,3);assert.deepEqual(joint.sufficient.nets,['SCL']);
 assert.deepEqual(sqAt([j,a]).sufficient,joint.sufficient);assert.match(F.need(joint),/TP3.1/);
 assert.equal(dual.paths.minimum,2);assert.equal(dual.paths.count,3);
 assert.equal(sqAt([a,d],400).sufficient.nets.length,2);
 assert.equal(sqAt([a,h]).independent,1);close(sqAt([h,a]).floorUA,one.floorUA);
 assert.throws(()=>sqAt([a,{...h,v:1.4}]),/同网引脚/);
 assert.throws(()=>sqAt([a,a]),/重复/);
 assert.throws(()=>sqAt([{pin:'TP1.1',v:3.3}]),/电源或参考/);
 assert.throws(()=>sqAt([{pin:'U9.4',v:1.8}]),/缺失/);
 assert.throws(()=>sqAt([{...a,v:NaN}]),/引脚相对/);
 assert.throws(()=>from(sq,{...trial,wholeInput:true}),/基准电流/);
 assert.throws(()=>from(sq,{sourceV:3.3,wholeInput:true},{measuredUA:100}),/明确指定/);
 assert.throws(()=>from(sq,{...trial,wholeInput:true},{measuredUA:80,meterNet:'VIN',sleep:{VIN:3.3}}),/电流表/);
 assert.throws(()=>from(chain,{...exact,source:'BT7',wholeInput:true},{measuredUA:50,overrides:{R3:'20k'}}),/临时改值/);
 assert.throws(()=>from(sq,{...trial,pins:[a],sourceV:0.001}),/正/);
 for(const o of [{sourceV:0},{sourceV:'3.3'},{sourceV:NaN},{pins:[a]},{pins:{}},{pins:Array(14).fill(a)},{extra:true},{wholeInput:'yes'},
  {source:'R3'},{source:'BT7',from:'LINE',ref:'RETURN'},{from:'LINE',ref:'LINE'},{tolerancePct:100},{pinErrorMV:-1},{sourceErrorMV:NaN}]){
  assert.throws(()=>from(chain,o));
 }
 // Even an accidentally reused ref and identical endpoints cannot
 // turn a configured load into physical heat on the board.
 const unresolved=structuredClone(chain);
 unresolved.components.e1.props.Value='TBD';
 const reuse=from(unresolved,exact,{loads:[{id:'R3',net:'SENSE',ref:'RETURN',ohms:5}]});
 close(reuse.floorUA,0);assert.equal(reuse.proof.length,0);
 const bridge=raw(b,r(1,'LINE','A','10k'),r(2,'A','M','10k'),r(3,'A','RETURN','10k'),fixture('TP8',['M']));
 const equilibrium=from(bridge,{...exact,sourceV:1,pins:[{pin:'TP8.1',v:2,errorMV:0}]},{budgetUA:150});
 close(equilibrium.floorUA,200);assert.deepEqual(equilibrium.paths.groups[0].ids,['R2','R3']);
 assert.equal(equilibrium.paths.minimum,1);
 const floating=F.assess(basic,100,2);
 assert.equal(floating.state,'unbound');assert.match(floating.detail,/高于 2\.0604\d* V/);
 assert.doesNotMatch(F.assess(basic,100,2,true).detail,/接表位置/);
 const V=require('./revision.js'),edited=structuredClone(chain);
 edited.components.e1.props.Value='33k';
 const cfg={budgetUA:120,measuredUA:300,lossFloor:{source:'BT7',sourceV:4,wholeInput:true,pins:[{pin:'U2.1',v:3}]}};
 const compare=(to,setting=cfg)=>V.compare(chain,to,setting,data).findings.find(t=>t.kind==='lossFloor');
 const standby=F.revision(null,null,{standbyPlans:[{}],lossFloor:{source:'BT7'}},{},{});
 assert.match(standby.why,/待机计划/);assert.equal(standby.state,'unverified');
 const approved=compare(edited);
 assert.equal(approved.state,'reduced');close(approved.loss.beforeUA,3.995e6/20200);close(approved.loss.afterUA,3.995e6/43430);
 assert(!JSON.stringify(approved.loss).includes('U2.1'));assert.match(approved.why,/不用于对比/);
 edited.components.e1.props.Value='12k';assert.equal(compare(edited).state,'remains');
 edited.components.e1.props.Value='DNP';assert.equal(compare(edited).state,'unverified');
 edited.components.e1.props.Value='10k';edited.components.e1.props.Tolerance='10%';
 assert.equal(compare(edited).state,'unverified');
 edited.components.e0.pinInfoMap[1].net='GND';assert.equal(compare(edited).state,'unverified');
 const tagged={budgetUA:500,measuredUA:100,errorUA:2,lossFloor:{...trial,wholeInput:true,pins:[a]}};
 const solve=(conf=tagged,opt={})=>T.run(A.run(sq,conf,data),conf,opt);
 const p=solve();
 assert.equal(p.queue[0].kind,'floor');assert.equal(p.lossCheck.state,'conflict');
 assert(!p.settled&&p.within);assert.equal(p.meter,'DUT');
 for(const v of [{sim:true},{lab:true},{waveBound:true}])assert.equal(solve(tagged,v).lossCheck.state,'unbound');
 assert.equal(solve({...tagged,lossFloor:{...trial,pins:[a]}}).lossCheck.state,'unbound');
 assert.equal(solve({...tagged,measuredUA:240}).lossCheck.state,'open');
 assert.equal(solve({...tagged,measuredUA:239}).lossCheck.state,'conflict');
 const config=read('examples/divider.json'),result=A.run(read('examples/divider.enet'),config,data);
 const original=result.preflight.standbyPlans[0],auto=result.preflight.lossFloor;
 assert.equal(auto.port.id,original.source);assert.equal(auto.targetUA,original.budgetUA);assert.equal(auto.sourceV,original.sourceV);
 const step=S.edge({id:'R',a:'P',b:'A',ohms:1000,pct:0});
 const other=S.edge({id:'R2',a:'A',b:'N',ohms:3000,pct:0});
 const mid=S.solve([step,other],[{net:'P',...S.limits(2.1,600)},{net:'A',...S.limits(1.8,0)},{net:'N',...S.limits(0,0)}]);
 const v=1.8*Math.sqrt(4/3);
 close(mid.ua,((v-1.8)**2*1000+1.8**2*1000/3)/v);
 // A small link nearly equates two observed voltages. The active set
 // must move the pair jointly rather than accept a loose coordinate fit.
 const test=[['A','P',64340,5],['A','B',184,1],['C','B',470500,.1],['D','C',454000,5],['N','D',7923,1]];
 const tiny=S.solve(test.map(([a,b,ohms,pct],i)=>S.edge({id:'R'+i,a,b,ohms,pct})),
  [['P',6.075,19],['A',6.0703387538174765,21],['B',6.09020859093919,15],['C',5.98008992163667,11],['N',0,0]].map(([net,v,e])=>({net,...S.limits(v,e)})));
 close(tiny.ua,12.067292876932546);
 console.log('PASS topology, multi-port ambiguity, split returns, DNP, tolerance, source & meter guards, exact and joint bounds, probe windows, alternative power and ranking.');
}
if(require.main===module)main();
module.exports={main,fixture,raw,r};
