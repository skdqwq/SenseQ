'use strict';
const assert=require('node:assert/strict'),S=require('./analysis.js'),P=require('./preflight.js'),D=require('./senseq.cjs').data(),T=require('./triage.js'),B=require('./labbook.js');
const part=(id,nets,value='',ex={},names=[])=>({props:{Designator:id,Value:value,...ex},pinInfoMap:Object.fromEntries(nets.map((net,i)=>[i+1,{net,name:names[i]||String(i+1),number:String(i+1)}]))});
const raw=(...a)=>({components:Object.fromEntries(a.map((t,i)=>['e'+i,t]))});
const r=(id,a,b,v,ex)=>part('R'+id,[a,b],String(v),ex);
const solve=(xs,env={})=>S.run(raw(...xs),env,D);
function run(){
 const equal=(n,x)=>assert(Math.abs(n-x)<Math.max(1,Math.abs(x))*1e-8,n+' != '+x);
 const src=part('BT8',['NEG','POS'],'battery',{},['-','+']),input=part('U35',['GND','F','OPEN',''],'IC',{},['GND','AIN','GPIO','AGND']);
 const xs=[src,input,r(72,'F','POS','24K'),r(9,'NEG','F','12k'),part('SW4',['POS','P_OTHER'])];
 const x=solve(xs),a=x.preflight.batteries[0];
 equal(a.ohm,36000);assert.equal(a.a,'POS');assert.equal(a.b,'NEG');assert.deepEqual(a.via,['R72','R9']);
 assert.deepEqual(a.switches.map(q=>q.id),['SW4']);assert.equal(a.probe.red,'R72.2');
 assert.equal(x.preflight.checks[0].kind,'return');assert.equal(x.analysis.circuit.ground,'GND');
 const trial=P.atVoltage(a,3.6);equal(trial.ua,100);equal(trial.mah,72);equal(trial.taps[0].volts,1.2);equal(trial.probe.volts,2.4);
 for(const v of [0,-5,Number.NaN,Infinity,'2'])assert.throws(()=>P.atVoltage(a,v));
 const empty=T.run(x,{});assert.equal(empty.queue[0].kind,'battery');assert.equal(empty.measured,null);
 assert(B.checklist('fixture',x,empty,{}).includes('常接')||B.checklist('fixture',x,empty,{}).includes('纯电阻'));
 assert(!solve(xs.filter(q=>q.props.Designator!=='R72')).preflight.batteries.length);
 assert(!solve([...xs.slice(0,2),r(60,'POS','NEG',1,{DNP:'yes'})]).preflight.batteries.length);
 assert(!solve([src,input,r(66,'POS','GND','1k')]).preflight.batteries.length);
 assert(!solve([part('J91',['A','B']),input,r(66,'A','B','1k')]).preflight.batteries.length);
 assert(!solve([part('H91',['VCC','GND']),input,r(66,'VCC','GND','1k')]).preflight.batteries.length);
 assert(!solve([src,input,r(66,'POS','L','1k'),part('SW13',['L','NEG'])]).preflight.batteries.length);
 assert(!solve([src,input,r(66,'POS','L','1k'),part('C52',['L','NEG'],'1uF')]).preflight.batteries.length);
 const parallel=solve([...xs,r(10,'POS','NEG','36k')]).preflight.batteries[0];equal(parallel.ohm,18000);assert(parallel.parallel);equal(P.atVoltage(parallel,3.6).ua,200);
 const short=solve([...xs,r(1,'POS','X',0),r(2,'X','NEG',0)]);assert(short.preflight.batteries[0].short);assert(T.run(short,{}).restricted);
 const bridge=solve([src,input,r(1,'POS','F',100),r(2,'F','NEG',100),r(3,'POS','Y',100),r(4,'Y','NEG',100),r(5,'Y','F',50)]).preflight.batteries[0];
 equal(bridge.ohm,100);equal(bridge.taps[0].fraction,.5);assert(!bridge.active.some(z=>z.id==='R5'));
 const capac=[part('C78',['A','GND'],'47nF',{Description:'容值:0.047uF;'}),part('C79',['A','GND'],'22nF',{'LCSC Part Name':'4.7nF 16V'}),part('C80',['A','GND'],'0.22uF',{Description:'额定电压 20V;其他 3nF;'}),part('C81',['A','GND'],'100nF',{DNP:'1',Description:'容值:1uF;'})];
 const mis=solve(capac).preflight.checks;assert.equal(mis.length,1);assert.equal(mis[0].id,'C79');
 assert.equal(solve(capac,{overrides:{C79:'4.7nF'}}).preflight.checks[0].id,'C79');
 const led=[part('LED20',['GND','LA'],'red',{},['K','A']),r(2,'VCC','LA',1000)];
 assert(solve(led).preflight.checks.some(w=>w.kind==='led'));
 assert(!solve([led[0],r(2,'GPIO','LA',1000)]).preflight.checks.length);
 const sets=[src,part('S5',['POS','feed'],'',{'Description':'触点电流:0.3A;'}),part('U2',['feed','NEG','O','GND']),part('L14',['O','O2'],'15uH'),part('U9',['O2','GND'])];
 const chain={source:['BT8.2','BT8.1'],contact:['S5.1','S5.2'],converter:['U2.1','U2.2','U2.3','U2.4'],load:['U9.1','U9.2'],sourceV:6,outputV:12,minSupplyMA:250};
 const check=(c,x=sets)=>solve(x,{powerChains:[c]}).preflight.checks[0];
 assert.equal(check(chain).status,'insufficient');equal(check(chain).needMA,500);equal(check(chain).availableMA,150);assert.deepEqual(check(chain).routes[3],['L14']);
 assert.equal(check({...chain,minSupplyMA:50}).status,'review');
 assert.throws(()=>check({...chain,contactMA:600}),/冲突/);
 assert.throws(()=>check({...chain,sourceV:-1}));
 assert.throws(()=>check({...chain,load:['U9.1','U9.3']}));
 assert.equal(check(chain,sets.filter((_,i)=>i!==3)).status,'unknown');
 assert.equal(check(chain,[...sets,r(50,'POS','feed','0R')]).status,'unknown');
 const fix=structuredClone(sets);fix[4].pinInfoMap[2].net='EXTRA';assert.equal(check(chain,fix).status,'unknown');
 // Different reference designators, arbitrary return-net names and resistor values.
 let seed=405711;const rand=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)>>>8)%85000+60;
 for(let i=0;i<96;i++){
  const u=rand(),v=rand(),w=rand(),z=rand(),m='wire_'+rand(),hi='SRC_'+i,lo='COM_'+i;
  const s=part('BAT'+(i+50),[hi,lo]),arm=[r(81,hi,m,u),r(42,m,lo,v),r(13,hi,lo,w),r(86,hi,lo,z)];
  const c=solve([input,...(i%2?arm.reverse():arm),s]).preflight.batteries[0];
  equal(c.uaPerV,1e6*(1/(u+v)+1/w+1/z));equal(P.atVoltage(c,2.8).ua,2.8*c.uaPerV);
 }
 console.log('PASS · two-terminal checks, open/parallel/bridge/DNP, 96 network variations, assembly metadata, supply capability and broken paths.');
}
if(require.main===module)run();
module.exports={run};
