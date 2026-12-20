'use strict';
const assert=require('node:assert/strict'),S=require('./analysis'),d=require('./senseq.cjs').data(),P=require('./triage'),W=require('./current'),F=require('./power-modes'),T=require('./timing'),B=require('./probe');
const examples=new Map(d.examples.map(t=>[t.id,t])),near=(a,b,t=1e-8)=>assert(Math.abs(a-b)<=t,[a,b].join(' != '));
const build=(id,m={},opt={})=>{const e=examples.get(id),env={...e.env,...m};return P.run(S.run(e.raw,env,d),env,opt)};
const independent={oneChange:true,sameBoundary:true};
const rec=(p,values={},n=0)=>P.makeRecord(p,p.queue[n],values);
let count=0;
function check(title,work){work();console.log('ok',++count,title)}
check('十进制读数碰到误差边缘时按原始值判定，电流与电压使用相同比较方法',()=>{
 const x=require('./reading-bounds.js');
 assert.equal(P.budgetCheck(.4,.3,.1),'boundary');
 assert.equal(P.budgetCheck(.1,.3,.2),'within');
 assert.equal(P.budgetCheck(.40000001,.3,.1),'over');
 assert.equal(x.budget(3.6,.3,0,3.3),'within');
 assert.equal(x.budget(3.7,.3,.1,3.3),'boundary');
 assert.equal(x.direction(.4,.1,.2,.1),0);
 assert.equal(x.direction(.1,.4,.1,.2),0);
 assert.equal(x.direction(.4000001,.1,.2,.1),1);
 assert.equal(x.direction(1e-7,7e-8,1e-8,2e-8),0);
 for(const base of [1,10,100,1000,1e6]){
   for(let target=0;target<=60;target++)for(let error=0;error<=12;error++)for(const diff of [-1,0,1]){
    const observed=target+error+diff;if(observed<0)continue;
    const expected=observed+error<=target?'within':observed-error>target?'over':'boundary';
    assert.equal(P.budgetCheck(observed/base,target/base,error/base),expected);
    assert.equal(x.direction(observed/base,target/base,0,error/base),Math.sign(observed-target)*Number(Math.abs(observed-target)>error)||0);
   }
 }
 const a=W.analyze(W.parse(W.sample(true))),q={...a,kind:'steady',count:0,floor:0,regular:false,edge:false};
 assert.equal(W.compare({...q,mean:.4},{...q,mean:.1},{...independent,errorUA:.15}).verdict,'same');
});
check('所有案例均有 1–3 项建议，序列化不依赖 DOM 或输入顺序',()=>{
 for(const e of d.examples){
  const p=build(e.id);assert(p.queue.length<=3&&p.queue.length);
  assert.doesNotThrow(()=>JSON.stringify(P.summary(p)));
  assert.equal(build(e.id,Object.fromEntries(Object.entries(e.env).reverse())).scope,p.scope);
 }
});
check('原生对照项目 A 同组两测点，B 无该提示',()=>{
 const a=build('host'),b=build('local');
 assert.deepEqual(a.queue[0].points,['U2.3','U2.4','U2.6','R3.1','R4.1']);
 assert.equal(a.queue.length,1);assert.equal(a.queue[0].kind,'pad');assert.equal(b.queue[0].kind,'setup');
 assert(!build('host',{sleep:{VSENS:3.3,VHOST:3.3}}).items.some(q=>q.kind==='pad'));
 assert.equal(build('host',{sleep:{VHOST:3.3,VSENS:null}}).queue[0].qualified,false);
});
check('电位差阈值含两次误差，每个接口独立核实，高阻留空',()=>{
 const p=build('host');
 const a=values=>build('host',{}, {records:[rec(p,values)]}).history[0].assessment;
 const readings={'U2.3':.08,'U2.4':.15};
 assert.equal(a({readings}).state,'uncertain');
 assert.equal(a({readings:{'U2.3':.1},u0:.03}).state,'uncertain');
 assert.equal(a({readings,u0:.1}).state,'lower');
 assert.equal(a({readings:{...readings,'U2.4':.42},u0:.1,dv:.02}).state,'uncertain');
 assert.equal(a({readings:{...readings,'U2.4':.49},u0:.1,dv:.02}).state,'warning');
});
check('未知器件可按唯一候选供电识别，保留规格空缺，多电源不代猜',()=>{
 function raw(pins){return {components:{U7:{props:{Designator:'U7',Value:'UNKNOWN'},pinInfoMap:{1:{name:'IO2/SDA',net:'IOA'},2:{name:'VDD',net:'IOV'},3:{name:'GND',net:'GND'},...pins}},
 R9:{props:{Designator:'R9',Value:'22k'},pinInfoMap:{1:{name:'1',net:'MAIN'},2:{name:'2',net:'IOA'}}}}}}
 const env={sleep:{MAIN:3,IOV:0}},analyze=pins=>S.run(raw(pins),env,d);
 const x=analyze({}),p=x.power.pads[0];assert.equal(p.status,'ask');assert.equal(p.extra,null);near(p.open,3);
 assert.equal(analyze({4:{name:'AVDD',net:'VA'}}).power.pads.length,0);
 const plan=P.run(x,env),r=rec(plan,{u0:0,readings:{'U7.1':2.9}});
 assert.equal(P.run(x,env,{records:[r]}).history[0].assessment.state,'uncertain');
});
check('公开串口连接、单变量复测、误差保护和跨工况失效',()=>{
 const p=build('core');assert.equal(p.queue[0].kind,'trace');
 assert.deepEqual(p.queue[0].points.slice(0,3),['U2.7','U1.41','U2.20']);
 const v={u0:2.1,u1:.01,i0:300,i1:20,di:2,dv:.04,...independent};
 for(const [input,state] of [[{oneChange:false},'mixed'],[{sameBoundary:false},'mixed'],[{i1:296},'lower'],[{i1:305},'opposite'],[{u1:2.05},'lower'],[{},'support']]){
  const q=build('core',{}, {records:[rec(p,{...v,...input})]});
  assert.equal(q.history[0].assessment.state,state);
  assert.equal(q.queue[0].key===p.queue[0].key,!['support','lower'].includes(state));
 }
 const old=rec(p,v);
 assert(!build('core',{sleep:{USB_5V:5}},{records:[old]}).history[0].current);
 assert(!build('core',{sleep:{USB_5V:5}}).items.some(t=>t.rail==='USB_5V'));
 assert.equal(build('core',{budgetUA:15},{records:[old]}).latest.residual,5);
});
check('测表加载方向与等效阻值，改变表阻后旧读数沿用原表阻',()=>{
 const a=build('feather'),first=a.queue[0],p=first.probe;
 assert.deepEqual([p.red,p.black],['R1.2','R1.1']);near(p.model.expectedV,4.2*1e7/(2e7+1e5));
 const t=build('feather',{meterMOhm:.1}).queue[0].probe;
 near(t.model.expectedV,1.4);near(t.model.supplyUA,28);
 assert.equal(B.check(t,1.4,.01).outcome,'match');
 const data=rec(a,{u0:1.4,meterMOhm:.1});
 assert.equal(build('feather',{meterMOhm:8},{records:[data]}).queue[0].state,'voltage');
 assert.throws(()=>build('feather',{meterMOhm:-3}));
});
check('独立试验不累加，保留已降级任务，撤销后可恢复',()=>{
 const all={measuredUA:320},a=build('standby',all),seq=[];
 near(a.gap,290);near(a.queue[0].estimateUA,224.48979591836735);
 seq.push(rec(a,{...independent,i0:320,i1:319}));
 const b=build('standby',all,{records:seq});
 assert.equal(b.queue[0].probe.id,'R3');assert.equal(b.done[0].state,'lower');
 seq.push(rec(b,{...independent,i0:320,i1:260}));
 const z=build('standby',all,{records:seq});
 near(z.latest.residual,230);assert.equal(z.done.length,2);
 assert.equal(z.queue[0].probe.id,'R1');assert.equal(z.done[1].state,'support');
 seq.push(rec(a,{...independent,i0:320,i1:170}));const f=build('standby',all,{records:seq});
 assert.equal(f.history[0].active,false);assert.equal(f.queue[0].state,'warning');
 assert.equal(build('standby',all,{records:seq.slice(0,-1)}).done.length,2);
});
check('测量边界不同与多项操作限制作结论',()=>{
 const config={meterNet:null},p=build('standby',config),s=rec(p,{i0:320,i1:100,...independent});
 assert.equal(p.queue[0].qualified,false);
 assert.equal(build('standby',config,{records:[s]}).history[0].assessment.state,'mixed');
 for(const values of [{i0:-1},{i0:NaN},{i0:2,di:-1},{}])assert.throws(()=>rec(p,values));
 assert.throws(()=>P.validRecord({}));
});
check('演练和输入隔离，工况变化仅存档，不静默带入',()=>{
 const a=build('standby'),v=rec(a,{i0:320,i1:319,...independent,origin:'simulation'});
 assert(!build('standby',{}, {records:[v]}).history[0].active);
 assert.equal(build('standby',{}, {records:[v],lab:true}).done.length,1);
 assert.equal(build('standby',{sleep:{BAT:3.0}}, {records:[v],lab:true}).done.length,0);
});
check('时间序列与静态线索在同一队列，需显式绑定才计算超额',()=>{
 const log=W.portable(W.fromText('sleep.csv',W.sample())),fw=F.firmware(T.sample());
 const config={budgetUA:20},one=build('core',config,{log,fw,lab:true});
 assert.equal(one.measured,null);assert.equal(one.queue[0].matches[0].line,4);
 const two=build('core',config,{log,fw,lab:true,waveBound:true});near(two.gap,280);
 assert.equal(build('core',config,{log,fw,waveBound:true}).measured,null);
 assert.equal(build('core',config,{log,fw,waveBound:true}).queue[0].kind,'trace');
 assert.equal(build('okapi').queue[0].profile,'PAC1934');
});
check('演示波形改名、换单位、平移时间轴后仍标为演练',()=>{
 for(const flat of [false,true]){
   const rows=W.parse(W.sample(flat)),s='\uFEFF# test\ntime_s;current_mA\n'+rows.map(({t,u})=>[t+9,u/1000].join(';')).join('\n');
   assert(W.fromText('re-export.csv',s).synthetic);
   assert(!W.fromText('retake.csv',s.replace('9;0.01\n','9;0.02\n')).synthetic);
 }
});
check('目标边界包含误差，低于目标也保留未核实的接口',()=>{
 for(const [read,state] of [[18,'within'],[19,'boundary'],[20,'boundary'],[22,'boundary'],[22.1,'over'],[null,'missing']]){
  const p=build('standby',{budgetUA:20,measuredUA:read,errorUA:2});
  assert.equal(p.budgetState,state);assert.equal(p.settled,state==='within');
 }
 const q=build('host',{sleep:{VHOST:3.3,VSENS:null},budgetUA:20,measuredUA:7});
 assert(q.within&&!q.settled);assert.equal(q.queue[0].kind,'pad');
 const cfg={budgetUA:20,measuredUA:90,errorUA:2},s=build('standby',cfg);
 const r=rec(s,{i0:90,i1:19,di:2,...independent},1);
 const next=build('standby',cfg,{records:[r]});
 assert.equal(next.latest.budgetState,'boundary');assert(!next.settled);
});
check('电源约束冲突与已知绝对上限优先，禁止排入带电对照',()=>{
 const p=build('risk');assert.equal(p.restricted,true);assert.deepEqual(p.queue.map(t=>t.kind),['limit']);
 assert.equal(build('nominal').restricted,false);
});
console.log('PASS',count,'组。均为离线或构造输入，不计作实板验证。');
