'use strict';
const Sense=(()=>{
 const node=typeof require==='function',N=node?require('./network.js'):Network,P=node?require('./power.js'):PowerScope,F=node?require('./pathfinder.js'):Pathfinder,X=node?require('./muxcase.js'):MuxCase;
 const finite=Number.isFinite;
 const buildVersion=node?require('./package.json').version:'__SENSEQ_BUNDLE_VERSION__';
 const [major,minor]=buildVersion.split('.').map(Number),version='SenseQ '+major+'.'+minor;
 function supports(value,minMinor=0){
   if(typeof value!=='string')return false;
   const match=/^SenseQ (\d+)\.(0|[1-9]\d*)$/.exec(value);
   return !!match&&match[1]===String(major)&&+match[2]>=minMinor&&+match[2]<=minor;
 }
 function sweep(c,o){
   if(!o)return null;
   if(!c.nodes.includes(o.output)||!c.nodes.includes(o.input)||o.input===o.output)throw Error('交流分析需要不同的输入、输出网络');
   const {from=10,to=100000,points=81}=o;
   if(!finite(from)||!finite(to)||from<=0||to<=from||to>1e10||!Number.isInteger(points)||points<2||points>301)throw Error('请检查扫频范围与点数 2–301');
   if(c.elements.length*points>220000)throw Error('扫频工作量太大，请减少频点或精简输入');
   const data=[],errors=new Set();
   const excit=Object.hasOwn(c.rails,o.input)?{[o.input]:1}:{};
   for(let i=0;i<points;i++){
     const hz=from*(to/from)**(i/(points-1)),z=N.solve(c,{hz,acRails:excit});
     for(const e of z.errors)errors.add(e.reason);
     const a=z.ac[o.input],b=z.ac[o.output];
     if(!a?.mag||!b){errors.add('未获得交流解，检查 AC 激励和输出网络');continue}
     data.push({hz,mag:b.mag/a.mag,db:b.mag>0?20*Math.log10(b.mag/a.mag):null,phase:((b.phase-a.phase+540)%360)-180});
   }
   return {from,to,points,output:o.output,input:o.input,data,errors:[...errors]};
 }
 const Modes=node?require('./power-modes.js'):PowerModes;
 const Before=node?require('./preflight.js'):Preflight;
 function run(original,config,data){
    let raw=original,env=config,pre,mux=null;
    if(env.mux){
      const r=X.analyze(data.mux,env.mux,data.facts,data.catalog);
      raw=r.raw;env=r.env;pre=r.report;
      mux={p:r.p,before:r.before,best:r.best,candidates:r.candidates,idle:r.idle,firstUnsafe:r.firstUnsafe};
    }
    const {analysis,power}=P.inspect(raw,env,data.facts,data.catalog,pre),c=analysis.circuit;
    const trace=F.discover(c,env);
    const preflight=Before.scan(c,raw,env);
    trace.modes=Modes.scan(c);
    const ac=sweep(c,env.ac);
    const totals={danger:0,risk:0,ask:0,ok:0};
    const small=[...power.pads,...power.specialized,...(mux?.idle||[])];
    for(const k in totals)totals[k]=analysis.counts[k]+small.filter(q=>q.status===k).length;
    totals.ask+=trace.modes.pins.length+trace.modes.controls.length;
    totals.ask+=trace.candidates.filter(q=>q.state!=='inactive').length;
    if(!Object.values(totals).some(Boolean)&&!power.passive.branches.length)totals.ask++;
    return {version,buildVersion,analysis,power,trace,preflight,ac,mux,totals};
 }
 function summary(r){
   const a=r.analysis;
   return {version:r.version,buildVersion:r.buildVersion,coverage:a.circuit.totals,counts:r.totals,plan:a.plan,gates:a.gates,lines:a.lines,issues:a.issues,unknown:a.circuit.unknown,models:a.circuit.models,notes:a.circuit.notes,
     witnesses:a.witnesses,boundary:a.boundary,volts:a.nominal.volts,voltageRanges:a.voltageRanges,components:a.componentRanges,
     errors:a.nominal.errors,residualA:a.nominal.maxKCL,unresolved:a.nominal.unknown,omitted:a.invalidReg,
     power:r.power,trace:r.trace,preflight:r.preflight,ac:r.ac,mux:r.mux};
 }
 return {run,summary,sweep,version,buildVersion,supports};
})();
if(typeof module!=='undefined'&&module.exports)module.exports=Sense;
