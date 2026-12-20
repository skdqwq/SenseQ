'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const P=require('./power'),N=require('./network'),X=require('./muxcase'),I=require('./circuit-io'),M=require('./margin'),F=require('./pathfinder'),S=require('./analysis'),D=require('./senseq.cjs').data();
const {facts,examples,catalog,mux}=D,se=n=>examples.find(t=>t.id===n);
const close=(actual,x,tol=1e-8)=>assert(Number.isFinite(actual)&&Math.abs(actual-x)<=tol*Math.max(1,Math.abs(x)),[actual,x].join(' != '));
let ok=0;
const run=(name,test)=>{try{test();ok++;console.log('ok',ok,name)}catch(e){console.error(name);throw e}};
const testCase=(name,conf)=>{const e=se(name);return S.run(e.raw,conf??e.env,D)};
const document=(data)=>({components:Object.fromEntries(data.map(([id,v,nets,props={}])=>[id,{props:{Designator:id,Value:v,...props},pinInfoMap:Object.fromEntries(nets.map(([name,net],i)=>[i+1,{name,net}]))}]))});
const R=(id,t,a,b)=>[id,t,[['+',a],['-',b]]];
const sim=(s,opt)=>N.solve(I.compile(I.readSpice(s),{},facts),opt);
const mutate=(raw,f)=>{const c=structuredClone(raw);f(c.components);return c};
const trace=x=>F.discover(I.compile(x,{},facts));
const loops=x=>trace(x).candidates.filter(q=>q.state==='loop');
const core=se('core').raw;
run('全部内置案例可以独立计算',()=>{
 for(const e of examples){const a=testCase(e.id);assert(a.analysis.circuit.parts.length);assert.doesNotThrow(()=>JSON.stringify(S.summary(a)))}
});
run('公开图中的串口与电源控制链由搜索得到',()=>{
 const paths=loops(core);assert.equal(paths.length,1);const z=paths[0];
 assert.equal(z.key,'U1.41 → U2.20');assert.equal(z.rail,'USB_5V');assert.deepEqual(z.path.map(e=>e.id),['R22']);
 assert.deepEqual(z.best.path.map(e=>e.id),['D19','R51','Q5','R36','Q4','R50']);assert.deepEqual(z.best.feedback.map(e=>e.id),['U5','U3','L3']);
 const re=require('./core-facts.cjs');assert.deepEqual(re,core)
});
run('改名、调换记录顺序和去除型号后方向不变',()=>{
 const n=structuredClone(core),map=new Map([['GND','GND']]);let i=0;
 n.components=Object.fromEntries(Object.entries(n.components).reverse().map(([,q])=>{
  q.props.Designator=q.props.Designator[0]+(++i+200);delete q.props['Manufacturer Part'];if(/^[UQD]/.test(q.props.Designator))q.props.Value='?';
  for(const pin of Object.values(q.pinInfoMap)){if(!map.has(pin.net))map.set(pin.net,'t'+map.size);pin.net=map.get(pin.net)}
  return [String(i),q];
 }));
 const t=loops(n);assert.equal(t.length,1);assert.equal(t[0].rail,map.get('USB_5V'));assert.equal(t[0].tx.no,'41')
});
run('断路、反接、同域、跳线和已确认低电平反例',()=>{
 for(const f of [q=>{delete q.R22},q=>{delete q.Q5},q=>{const p=q.D19.pinInfoMap;[p.A.net,p.K.net]=[p.K.net,p.A.net]},q=>{q.U2.pinInfoMap[5].net='MCU_VDD'},q=>{q.R22.props.DNP='YES'}])assert.equal(loops(mutate(core,f)).length,0);
 const c=I.compile(core,{},facts);assert.equal(F.discover(c,{inactiveOutputs:['U1.41']}).candidates.find(q=>q.tx.no==='41').state,'inactive');
});
run('串口复测能驳回假设，多项改动不单独归因',()=>{
 const q=loops(core)[0],d={i0:1160,i1:1,u0:2.3};
 for(const [s,input] of [['measure',{}],['low',{u0:.04}],['release',d],['unchanged',{...d,u1:2.29}],['partial',{u0:2,u1:.1}],['unexplained',{...d,i1:1159,u1:.05}],['combined',{...d,u1:.1}],['supports',{...d,u1:.1,oneChange:true}]])assert.equal(F.assess(q,input).state,s);
 assert.throws(()=>F.assess(q,{u0:-1}));
});
run('嘉立创双电源对照只差两处网络',()=>{
 const a=se('host'),b=se('local');
 for(const s of [a,b]){assert(s.drc.passed&&!s.drc.issues.length);assert.equal(s.drc.pins,27);assert(!s.drc.diff.length)}
 const flat=s=>Object.fromEntries(Object.values(s.raw.components).flatMap(q=>Object.entries(q.pinInfoMap).map(([n,t])=>[q.props.Designator+'.'+n,t.net])));
 const one=flat(a),two=flat(b);assert.deepEqual(Object.keys(one).filter(n=>one[n]!==two[n]).sort(),['R3.1','R4.1']);
 const v=testCase('host').power.pads;assert.deepEqual(v.map(t=>t.no),['3','4']);
 for(const x of v){assert.equal(x.status,'risk');close(x.open,3.3);close(x.ceiling,.3);close(x.boundaryUA,3/3300*1e6)}
 assert.equal(testCase('local').power.pads.length,0)
});
run('休眠电压未知、零电位、两域同步的区别',()=>{
 for(const [status,sleep] of [['ask',{}],['ask',{VHOST:3.3,VSENS:null}],['ok',{VSENS:3.3,VHOST:3.3}],['risk',{VSENS:0,VHOST:3.3}]]){
  const x=testCase('host',{sleep}).power.pads;assert.equal(x.length,2);assert(x.every(t=>t.status===status))
 }
 const z=testCase('host',{tracking:[['VSENS','VHOST']]});assert(z.power.pads.every(t=>t.status==='ok'))
});
run('无芯片资料时只报告线索，不擅自假定 +0.3 V',()=>{
 const x=document([R('R7','3.9k','H','INT'),['U1','UNKNOWN',[['INT','INT'],['VDDIO','IO'],['GND','GND']]]]);
 const env={sleep:{H:3.3,IO:0}};
 assert.equal(P.inspect(x,env,facts).power.pads[0].status,'ask');
 const b=P.inspect(x,{...env,pads:[{id:'U1',pin:1,ioPin:2,extra:.5}]},facts).power.pads[0];assert.equal(b.status,'risk');close(b.excess,2.8)
});
run('Adafruit 示范电池采样电流，未知参数不直接放行',()=>{
 const z=testCase('feather');close(z.power.passive.ua,21);assert.equal(z.power.passive.branches[0].affected[0],'X2');close(z.power.passive.branches[0].taps[0].voltage,2.1);
 assert.equal(testCase('feather',{}).power.passive.ua,null)
});
run('只按同一个测量电源合计，分路径复测后更新顺序',()=>{
 const cfg=se('standby').env,s=t=>testCase('standby',{...cfg,...t}).power.passive;const z=s({});
 close(z.ua,304.28979591836736);assert.equal(z.branches.length,4);assert.deepEqual(z.branches[0].via,['R4','GPIO_EN']);
 const a=s({measuredUA:320,repeatUA:319});assert.equal(a.decision,'unchanged');assert.equal(a.next,z.branches[1].key);
 assert.equal(s({measuredUA:320,repeatUA:95.5}).decision,'consistent');
 assert.equal(s({measuredUA:320,repeatUA:160}).decision,'different');
 assert.equal(s({measuredUA:320,repeatUA:319,errorUA:250}).decision,'uncertain');
 assert.equal(s({measuredUA:320,repeatUA:316,errorUA:2}).decision,'unchanged');
 assert.equal(s({measuredUA:320,repeatUA:315.99,errorUA:2}).decision,'different');
 assert.equal(s({measuredUA:.4,repeatUA:.1,errorUA:.15}).decision,'unchanged');
 assert.equal(s({experiments:[{branch:z.branches[0].key,before:320,after:317,error:2}]}).history[0].decision,'different');
 assert.equal(s({experiments:[{branch:z.branches[0].key,before:320,after:317}]}).history[0].decision,'unchanged');
 assert.equal(s({experiments:[{branch:z.branches[0].key,before:320,after:319}]}).next,z.branches[1].key);
 assert.throws(()=>s({measuredUA:-1}));assert.throws(()=>s({bias:[{net:'no',ohms:10}]}));
});
run('多电源分开、断电假设和选定测量边界',()=>{
 const g=document([R('R1','100k','A','GND'),R('R2','10k','B','GND'),R('R3','3k','B','A')]);
 const q=env=>P.inspect(g,{rails:{A:3.3,B:5},...env},facts).power.passive;
 close(q({meterNet:'B'}).ua,500+1.7e6/3000);close(q({meterNet:'A'}).ua,33);
 assert.equal(q({meterNet:'B',sleep:{B:null}}).ua,null)
});
run('额定值、三支路非对称负载反馈与原理图改值',()=>{
 const r=testCase('risk');close(r.analysis.nominal.volts.VDD_3V3,4.389);assert.equal(r.totals.danger,1);
 const a=testCase('risk',{...se('risk').env,overrides:{R1:'49.9k'}});assert.equal(a.totals.danger,0);assert.equal(a.analysis.lines.filter(q=>q.status==='risk').length,2);
 const b=testCase('nominal');assert.equal(b.totals.risk,0);
 const c=testCase('nominal',{...se('nominal').env,loads:[{net:'FB',ohms:100e3}]});close(c.analysis.nominal.volts.VDD_3V3,.55*(1+49.9e3*(1/1e4+1/1e5)));
 const d=testCase('nominal',{...se('nominal').env,loads:[{net:'VDD_3V3',ma:600}]});assert(d.analysis.invalidReg.U1);assert.equal(d.analysis.gates.find(q=>q.id.includes('6、8')).status,'ask');
});
run('8 V 标称擦边，公差后 3.96 V，反推电源下限',()=>{
 const c=testCase('bias'),d=c.analysis.gates.find(q=>q.id.includes('3 脚偏置'));assert(d.cornerOnly);close(d.nominal,4);close(d.range.min,3.96);close(c.analysis.boundary.min,8/.99);
 close(testCase('bias',{sweepRail:'VCC',resTol:1}).analysis.boundary.min,8/.99);
 const isolated=mutate(se('bias').raw,objs=>{objs.D1={props:{Designator:'D1',Value:'unknown'},pinInfoMap:{1:{name:'A',net:'V_IN'},2:{name:'K',net:'VCC'}}}});
 const local=M.estimate(isolated,{sweepRail:'VCC',resTol:1},facts);
 close(local.boundary.min,8/.99);
 assert.equal(local.gates.find(t=>t.id.includes('3 脚偏置')).nominal,null);
 close(testCase('bias',{rails:{VCC:8},sweepRail:'VCC',resTol:1,supplyTol:5}).analysis.boundary.min,8/.99/.95);
});

run('组合上拉与全关状态分别求解',()=>{
 const base=X.analyze(mux,{},facts);close(base.before.ma,3.7862669245647966);close(base.report.lines[0].ma,4.40328820116054);assert.deepEqual([base.best.mainOn,base.best.scale],[3,false]);
 const fixed=X.analyze(mux,{mainOn:3,scale:false},facts);close(fixed.report.lines[0].r,1175);assert.equal(fixed.best.cost,0);
 const marginal=X.analyze(mux,{mainOn:1},facts);assert.equal(marginal.report.lines[0].status,'ok');assert.equal(marginal.idle[0].status,'risk');
 for(const mainOn of [0,1,3,4])for(const active of [1,2])for(const scale of [true,false])for(const host of [1800,0])X.analyze(mux,{mainOn,active,scale,host},facts);
 assert.throws(()=>X.make(mux,{active:5,count:2}));
});
run('SPICE 单位、受控源、非零地和独立源方向',()=>{
 close(I.asSI('3M'),.003);close(I.asSI('3MEG'),3e6);close(I.asSI('4.7uF'),.0000047);
 let s=sim('V1 IN 0 DC 2\nR1 IN N 1k\nI1 N 0 0.5m\nE1 OUT 0 N 0 2\nG1 0 A OUT 0 1m\nR2 A 0 1000');
 close(s.volts.N,1.5);close(s.volts.OUT,3);close(s.volts.A,3);
 const t=sim('V1 N 0 2\nV2 K N 3\nR1 K 0 10');close(t.volts.K,5);close(t.currents.V2.i,-.5);
});
run('未知元件和文件指令不冒充可计算的 SPICE',()=>{
 for(const x of ['.include A\nR1 A B 100','M1 A B C D N','R1 A B xyz','R1 A B 1\nR1 A B 2','D1 A B model','.model D1 D(IS=1p RS=10)\nD2 A B D1'])assert.throws(()=>I.readSpice(x));
 assert.throws(()=>M.estimate({components:{}},{},facts));assert.throws(()=>testCase('nominal',{overrides:{U1:'other'}}));assert.throws(()=>testCase('nominal',{overrides:{R1:'not-a-value'}}));
 assert.throws(()=>testCase('nominal',{rails:{Bad:3}}));assert.throws(()=>testCase('nominal',{resTol:100}));
});
run('RLC 扫频与解析传递函数在关键频点相符',()=>{
 const s=sim('V1 A 0 1 AC 1\nR1 A B 1k\nC1 B 0 1u',{hz:1/(2*Math.PI*.001)});
 close(s.ac.B.mag,Math.SQRT1_2);close(s.ac.B.phase,-45);
 const t=sim('V1 A 0 1 AC 1\nL1 A B 1m\nR1 B 0 1',{hz:1/(2*Math.PI*.001)});close(t.ac.B.mag,Math.SQRT1_2);close(t.ac.B.phase,-45);
 let r=testCase('filter');assert.equal(r.ac.data.length,81);assert.equal(r.ac.errors.length,0);assert(r.ac.data.at(-1).db< -80)
});
run('二极管非线性迭代、反偏与交流不支持提示',()=>{
 const src=p=>'* Junction\nV1 A 0 '+p+' AC 1\nR1 A B 1k\nD1 B 0 N\n.model N D(IS=1e-12 N=1)';
 const s=sim(src(3.3)),v=s.volts.B;
 assert(v>.5&&v<.65);close((3.3-v)/1000,1e-12*(Math.exp(v/(8.617333262e-5*298.15))-1),1e-11);
 close(sim(src(-2)).volts.B,-2,1e-8);assert(sim(src(3),{hz:10}).errors[0].reason.includes('二极管'));
});
run('电源短接与局部浮空不影响无关分区',()=>{
 let c=I.readSpice('R1 A X 0\nR2 B 0 10\nR3 C D 100\nR4 D C 10');c.rails={A:5,B:4,X:2};
 const v=N.solve(c);assert(v.errors.some(q=>q.code==='SHORT'));assert(v.errors.some(q=>q.code==='BLOCK'));close(v.volts.B,4);close(v.currents.R2.i,.4);assert.equal(v.volts.A,null);assert.equal(v.volts.C,null);
});
run('超额耗散、耐压、未注明总线与主动确认',()=>{
 const r=I.readSpice('V1 A 0 5\nR1 A 0 100 power=100m\nC1 A 0 100n rated=3\nR2 A SDA 2k');
 const env={khz:100,vol:.4,sink:3,cap:100};
 const f=M.estimate(r,env,facts);assert.equal(f.issues.filter(t=>t.status==='risk').length,2);assert.equal(f.lines[0].status,'ask');
 const g=M.estimate(r,{...env,buses:[{net:'SDA',line:'SDA'}]},facts);assert.equal(g.lines[0].status,'ok');close(g.lines[0].r,2000)
});
run('任意桥式负载，断开元件，别名网络，未知器件传递',()=>{
 const a=I.readSpice('R1 A B 10\nR2 B 0 10\nR3 A C 20\nR4 C 0 20\nR5 B C 5\nR6 C D 0');
 const v=N.solve(a,{rails:{A:5}});close(v.volts.B,2.5);close(v.volts.D,2.5);close(v.currents.R5.i,0);
 const s=N.solve(a,{rails:{A:5},disable:{R4:true}});assert(s.volts.B>2.5);
 const g=document([R('R5','1k','A','B'),R('R6','1k','B','GND'),R('R7','1k','B','C'),['U1','UNKNOWN',[['IN','C'],['GND','GND']]]]);
 const z=M.estimate(g,{rails:{A:5},limits:[{net:'B',min:2,max:3}]},facts);assert.equal(z.gates[0].status,'ask');assert.deepEqual(z.gates[0].affects,['U1']);
});
run('自定义稳压级联、运放与负载的工作点',()=>{
 const g=document([['U1','a',[['IN','VIN'],['OUT','V1'],['GND','GND']]],['U2','b',[['IN','V1'],['OUT','V2'],['GND','GND']]],
 ['U3','c',[['plus','TMP'],['minus','FB'],['OUT','AMP'],['GND','GND'],['VCC','V1']]],R('R1','10k','V2','TMP'),R('R2','10k','TMP','GND'),R('R3','10k','AMP','FB'),R('R4','10k','FB','GND')]);
 const reg=v=>({type:'regulator',input:1,output:2,ground:3,v,maxA:.3,minDrop:.3});
 const cfg={rails:{VIN:7},models:{U1:reg(5),U2:reg(3.3),U3:{type:'opamp',out:3,plus:1,minus:2,ground:4,upper:5,headroom:.5}},loads:[{net:'V2',ma:30}]};
 const z=M.estimate(g,cfg,facts);close(z.nominal.volts.AMP,3.3);close(z.nominal.volts.TMP,1.65);assert(!Object.keys(z.invalidReg).length);
});
run('多参数降级为确定性抽样',()=>{
 const e=Array.from({length:16},(_,k)=>'R'+k+' N'+k+' N'+(k+1)+' 1k tol=1%').join('\n')+'\nR16 N16 0 1k tol=1%';
 const t=()=>M.estimate(I.readSpice(e),{rails:{N0:5},maxScenarios:32},facts);
 const r=t();assert.equal(r.plan.mode,'sample');assert.equal(r.plan.scenarios,33);assert.deepEqual(r.voltageRanges,t().voltageRanges)
});
run('1500 段串联稀疏网络、并行小分区',()=>{
 const chain=Array.from({length:1500},(_,i)=>({id:'R'+i,type:'R',a:'N'+i,b:'N'+(i+1),value:1000}));
 const v=N.solve({rails:{N0:10,N1500:0},elements:chain});close(v.volts.N750,5);assert(!v.errors.length);
 const p=N.solve({rails:{H:1},elements:chain.map((q,i)=>({...q,a:'H',b:'X'+i}))});assert.equal(p.groups.length,1500);close(p.volts.X987,1);
});
run('导出网页数据安全转义',()=>{
 const attack='</script><script>document.body.textContent=1</script>';const r=require('./senseq.cjs').render({...D,extra:attack});
 assert(!r.includes(attack));assert(r.includes('\\u003c/script\\u003e'));
});
const W=require('./current.js');
run('电流记录积分，带单位 CSV 与周期活动',()=>{
 const r=W.analyze(W.parse(W.sample()));
 assert.equal(r.kind,'periodic');assert.equal(r.count,4);close(r.mean,300);close(r.base,10);close(r.chargeUAh,300*20/3600);close(r.period,5);close(r.highFraction,.02);
 let b=W.analyze(W.parse('Time (ms),Current (mA)\n0,0.1\n200,0.3\n300,0'));
 close(b.mean,500/3);close(b.duration,.3);close(b.peak,300);
 const k=W.analyze(W.parse('时间 [us];电流 [nA]\n0;13000\n100;13000\n200;13000'));
 close(k.mean,13);assert.equal(k.kind,'steady');assert.equal(k.regular,false)
});
run('电流记录缺单位、重复时刻、异常间隔不能直接下结论',()=>{
 for(const q of ['time,current\n1,1\n2,2','t_s,i_A\n0,1\n0,2','time_ms,current_uA\n0,10\n1,abc','time_s,current_mA\n1,2\n2,3,4'])assert.throws(()=>W.parse(q));
 const r=W.analyze(W.parse('time_s,current_uA\n0,5\n1,5\n2,15\n20,5'));
 assert(r.warnings.length>0);assert.equal(r.kind,'review');
 close(W.analyze(W.parse(W.sample()),15000).mean,300);
 assert.equal(W.analyze(W.parse(W.sample()),15000).count,0)
});
run('Okapi 248 元件回归，关断与控制路径的条件线索',()=>{
 const a=testCase('okapi'),m=a.trace.modes;assert.equal(a.analysis.circuit.parts.length,248);
 const q=m.pins.find(t=>t.profile==='PAC1934');assert.equal(q.id,'U32');assert.equal(q.modeNet,'CSA_!ALERT');
 assert.deepEqual(q.neighbors,['U41.GPB4']);assert.equal(q.slowLevel,'unknown');assert.deepEqual(m.controls.filter(t=>t.output==='POWER_EN').map(t=>t.net).sort(),['C0','C1']);
 const b=mutate(se('okapi').raw,v=>{v.U32.pinInfoMap['!PWRDN'].net='PDN';});
 assert(!S.run(b,{},D).trace.modes.pins.some(t=>t.id==='U32'));
 const k=mutate(se('okapi').raw,v=>{v.U32.props.Value='PAC9999'});
 assert(!S.run(k,{},D).trace.modes.pins.some(t=>t.profile==='PAC1934'));
});
run('固件是文本线索，排除注释、字符串与缺刷新命令',()=>{
 const m=require('./power-modes');
 const src='// esp_deep_sleep_start();\n/* digitalWrite(1, LOW); */\nchar* t="Serial.end()";\nSerial.end();\npacWrite(dev,PAC_CTRL,PAC_CTRL_SING);';
 const b=m.firmware(src);assert.equal(b.paired,false);assert.deepEqual(b.hits.map(x=>x.line),[4,5]);
 const p=m.firmware(src+'\npacWrite(dev,PAC_REFRESH_V);');assert(p.paired);assert(!JSON.stringify(p).includes('pacWrite'))
});
console.log('PASS '+ok+' 组，未调用外部接口。');
