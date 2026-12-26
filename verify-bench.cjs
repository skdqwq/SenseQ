'use strict';
// Deterministic, forward-generated controls. The expected voltage and load
// current below use scalar equations independent of the network solver.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),{createHash}=require('node:crypto');
const V=require('./scope-voltage'),C=require('./cold-check'),A=require('./assembly'),P=require('./triage'),S=require('./analysis');
const d=require('./senseq.cjs').data(),boards=require('./assembly-check.cjs').samples().boards;
const r=n=>+n.toFixed(8),sha=f=>createHash('sha256').update(fs.readFileSync(path.join(__dirname,f))).digest('hex');
const id='bench-2.20.0',target=path.join(__dirname,'validation',id+'.json');
function cold(){
 const b=A.board(boards[0].raw,d.facts,d.catalog,boards[0].pcb);
 const cases=[],summary={trials:0,distinguishable:0,voltageUnique:0,combinedUnique:0,incorrectUnique:0,compatibleControls:0};
 let seed=21217;
 function jitter(){seed=(Math.imul(1664525,seed)+1013904223)>>>0;return seed/2147483648-1}
 const ohm=(id,n)=>({kind:'ohm',id,ohms:+(n*(1+jitter()*.003)+jitter()).toFixed(1),errPct:.5,errOhm:2,tol:1,isolated:true});
 for(const [jp,top,bot,upper,lower] of [['JP1','R2','R3',7500,3900],['JP2','R4','R5',33000,22000],['JP3','R6','R7',100000,100000]]){
   for(const [mode,a,x] of [['normal',upper,lower],['swap',lower,upper],['upper',upper*.77,lower],['lower',upper,lower*1.8]]){
     for(let trial=0;trial<4;trial++){
       const supply=3.3+.003*jitter(),u=a*(1+.008*jitter()),l=x*(1+.008*jitter()),meter=1e7*(1+.008*jitter());
       const parallel=l*meter/(l+meter),mv=Math.round(1000*supply*parallel/(u+parallel)+jitter());
       const rows=[{kind:'voltage',id:jp,mv,sourceV:3.3,sourceErrorMV:5,meterMOhm:10,meterTolerancePct:1,meterErrorMV:2,tol:1,confirmed:true},ohm(top,u),ohm(bot,l)];
       const z=C.summarize(b,rows),t=z.all[0],check=z.compare[0];
       const expected=mode==='normal'||mode==='swap'&&upper===lower?null:mode==='swap'?top+' ↔ '+bot+' 对调':(mode==='upper'?top:bot)+' 实际阻值存疑';
       const after=check?.labels;
       if(expected){
         summary.distinguishable++;
         assert(t.candidates.some(q=>q.label===expected),'电压误排注入条件 '+jp+' '+mode);
         assert(after?.includes(expected),'结合断电阻值时误排 '+jp+' '+mode);
         if(t.candidates.length===1)summary.voltageUnique++;
         if(after?.length===1){
           if(after[0]===expected)summary.combinedUnique++;else summary.incorrectUnique++;
         }
       }else{
         assert(t.state==='compatible'&&!check&&!z.swaps.length,'等效装配不得强行归因');
         summary.compatibleControls++;
       }
       summary.trials++;
       cases.push({jp,mode,trial,expected,voltageMV:mv,ohms:rows.slice(1).map(t=>t.ohms),voltageCandidates:t.candidates.length,combined:after||null});
     }
   }
 }
 return {method:'单一装配偏差，三组分压，每组四种装法各四次。控制组含两只等值互换。电压单读与另加两笔断电阻值的区分能力。未测耗时。',seed:21217,summary,cases};
}
function scope(){
 const tests=[];
 for(const R of [680,1000,2200,10000])for(const period of [.002,.01,.1,.8])for(const high of [9,30,70]){
   const amplitude=3.12,gw=3.25,truth=amplitude*high/100*1e6/R;
   const samples=['Time(ms),CH1(V),CH2(V)'];
   for(let j=0;j<=800;j++){
     const on=j%100>=13&&j%100<13+high;
     samples.push([r(-10+j*period*10),on?.05:gw,on?amplitude:0].join(','));
   }
   const a=V.parse(samples.join('\n')),desc=V.describe(a,.01,{voltage:3.3});
   assert.equal(desc.alerts.length,0);
   assert(Math.abs(a.seconds/a.cycles-period)<1e-9);
   assert(Math.abs(a.meanV*1e6/R-truth)<1e-6);
   tests.push({ohms:R,periodMS:period*1e3,dutyPct:high,analyticUA:r(truth),estimatedUA:r(a.meanV*1e6/R)});
 }
 return {method:'无噪声矩形脉冲，每周期 100 个等间隔，八周期，时基从负值开始。用于核算积分，不评估真实仪表精度。',cases:tests};
}
function plans(){
 return boards.map(x=>{
   const params={sleep:{DUT:3.3},meterNet:'DUT',budgetUA:20,measuredUA:320.79077429983556};
   const r=S.run(x.raw,params,d),p=P.run(r,params),blank=P.run(S.run(x.raw,{},d),{});
   return {id:x.id,nodes:r.analysis.circuit.nodes.length,links:blank.station.links,unbound:blank.queue[0].kind,
     first:p.queue[0].title,paths:p.items.filter(t=>t.kind==='path').map(t=>({label:t.label,path:t.path,points:t.points,fullUA:rnum(t.model.fullUA),neededV:rnum(t.model.neededV)}))};
 });
}
function rnum(v){return v===null?null:r(v)}
const out={id,origin:'constructed',physicalMeasurements:0,independentBlindBoards:0,
 notes:'开发夹具。未焊实板、未比较人工找点时间。供电选择及演练数值不是仪器记录。',plans:plans(),cold:cold(),scope:scope(),
 files:Object.fromEntries(['offline/SenseQ.html','offline/FirstBoard.html','examples/sync/dual-synthetic.csv',
 'examples/assembly/SQ01.enet','examples/twin/SQ02.enet','examples/sync/SQ03.enet'].map(f=>[f,sha(f)]))};
console.log(JSON.stringify(out.cold.summary),'trace cases',out.scope.cases.length);
if(process.argv.includes('--record')){
 fs.writeFileSync(target,JSON.stringify(out,null,2)+'\n',{flag:'wx'});console.log('已记录',id);
}else{
 const saved=JSON.parse(fs.readFileSync(target,'utf8'));
 // Historical page hashes refer to the original published build. Later
 // releases replay the numerical cases without rewriting the old record.
 if(require('./package.json').version!=='2.20.0')for(const q of [saved,out])for(const k of Object.keys(q.files))if(k.startsWith('offline/'))delete q.files[k];
 assert.deepEqual(out,saved);console.log('PASS',id);
}
