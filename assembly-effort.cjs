'use strict';
// A reproducible probe-count exercise. All strategies see only readings,
// not the installation that produced them. No human timings or real meters.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const A=require('./assembly.js'),T=require('./assembly-report.js'),{solve}=require('./assembly-bench.cjs');
const {boards:[sample],cases:[start]}=require('./assembly-check.cjs').samples();
function run(seed=0){
 let state=seed;
 const error=()=>{if(!seed)return 0;state=(Math.imul(1664525,state)+1013904223)>>>0;return 2*state/2**32-1};
 const b=A.board(sample.raw,require('./facts.json'),require('./catalog.json'),sample.pcb);
 const base={...start.config,conditions:[{low:['RET_A','RET_B','RET_C']}]};
 const g=A.path(b,base.from,base.ref).g,design=A.run(b,base),states=design.remaining;
 const tp=g.points.filter(p=>/^TP/.test(p.red)),jp=g.points.filter(p=>/^JP/.test(p.red));
 const drops=g.points.filter(p=>p.kind==='drop');
 const permutations=a=>a.length===1?[a]:a.flatMap(v=>permutations(a.filter(t=>t!==v)).map(x=>[v,...x]));
 const orders=permutations(tp).map(a=>[...a,...jp,...drops]);
 assert.equal(orders.length,6);assert.equal(orders[0].length,g.points.length);
 const total={adaptive:0},solved={adaptive:0},byOrder=orders.map(a=>a.slice(0,3).map(p=>p.red.split('.')[0]).join('→'));
 for(const k of byOrder){total[k]=0;solved[k]=0}
 const steps=[];
 for(const hidden of states){
  const scales=new Map(g.edges.map(e=>[e.id,1+error()*.01])),meter=base.meterMOhm*1e6*(1+error()*.01);
  function model(low){
  const tied=new Set(low.filter(n=>n!==hidden.contact));
  const normalize=n=>n===g.pos?'VCC':n===g.neg||tied.has(n)?'GND':n;
  const actual=g.edges.flatMap(e=>{
   const edit=hidden.edits.find(x=>x.id===e.id);
   return edit?.ohm===null?[]:[{id:e.id,a:normalize(e.a),b:normalize(e.b),r:(edit?.ohm??e.ohm)*scales.get(e.id)}];
  });
  // Generate a deterministic reading per placement. Every strategy sees
  // the very same values, even when it reaches a point in another order.
  const totalUA=+(solve(actual,base.sourceV+error()*.005)+error()*.99).toFixed(2);
  const samples=g.points.map(p=>({v:base.sourceV+error()*.005,err:error()*1.94}));
  function display(p){
   const q=samples[g.points.findIndex(x=>x.key===(p.point||p.key))];
   return +(solve(actual,q.v,{a:normalize(p.a),b:normalize(p.b),r:meter})+q.err).toFixed(1);
  }
  return {totalUA,display};
  }
  const {totalUA,display}=model(base.conditions[0].low),cache=new Map();
  const withReadings=measured=>({...base,conditions:[{...base.conditions[0],totalUA,currentErrorUA:1,otherUA:{lo:0,hi:0},readings:measured}]});
  function trial(measured){
   const key=measured.map(t=>t.point).sort().join(',');
   if(cache.has(key))return cache.get(key);
   const result=A.run(b,withReadings(measured));
   assert(result.remaining.some(s=>s.id===hidden.id),'lost hidden assembly '+hidden.label);
   const done=result.pool.length===1||result.sameParts.length>0;
   if(done){
    const labels=T.pool(result);
    if(hidden.kind==='normal'||hidden.kind==='contact')assert(labels.some(s=>s.id===hidden.id));
    else assert.deepEqual(result.sameParts,hidden.edits.map(t=>t.id).sort());
   }
   const t={done,next:result.choice.next};cache.set(key,t);return t;
  }
  function play(key,order){
   const measured=[];
   let count=0;
   while(true){
    const {done,next}=trial(measured);
    if(done||!next){
     total[key]+=count;solved[key]+=Number(done);return {count,done,points:measured.map(t=>t.point)};
    }
    const pick=order?order[count]:next;
    assert(pick&&count<g.points.length);
    const point=pick.point||pick.key;
    assert(!measured.some(t=>t.point===point));
    measured.push({point,mv:display(pick)});count++;
   }
  }
  const adaptive=play('adaptive');
  const fixed=orders.map((a,i)=>play(byOrder[i],a));
  let extra=null;
  if(!adaptive.done){
   const measured=adaptive.points.map(key=>({point:key,mv:display(g.points.find(p=>p.key===key))})),config=withReadings(measured);
   const a=A.run(b,config),change=a.choice.change;
   if(change){
    const v=A.appendCondition(b,config),options=A.run(b,v).choice,point=options.next,fresh=model(change.low);
    if(point&&point.condition===1){
     const mv=fresh.display(point);
     v.conditions[1].readings=[{point:point.point,mv}];
     const r=A.run(b,v);
     assert(r.remaining.some(s=>s.id===hidden.id));
     const done=r.pool.length===1||r.sameParts.length>0;
     if(done)assert.deepEqual(r.sameParts,hidden.edits.map(t=>t.id).sort());
     extra={change:change.id,kind:'voltage',point:point.point,mv,done};
    }else if(options.current?.condition===1&&!options.current.needsTighter){
     Object.assign(v.conditions[1],{totalUA:fresh.totalUA,currentErrorUA:1,otherUA:{lo:0,hi:0}});
     const r=A.run(b,v);
     assert(r.remaining.some(s=>s.id===hidden.id));
     const done=r.pool.length===1||r.sameParts.length>0;
     if(done)assert.deepEqual(r.sameParts,hidden.edits.map(t=>t.id).sort());
     extra={change:change.id,kind:'current',ua:fresh.totalUA,done};
    }
   }
  }
  steps.push({hidden:hidden.label,totalUA,adaptive,extra,fixedCounts:fixed.map(s=>s.count),fixedResolved:fixed.map(s=>s.done)});
 }
 const best=byOrder.slice().sort((a,b)=>solved[b]-solved[a]||total[a]-total[b])[0];
 const cmp=byOrder.indexOf(best),paired=steps.filter(s=>s.adaptive.done&&s.fixedResolved[cmp]);
 const sum=f=>paired.reduce((a,t)=>a+f(t),0);
 return {seed,description:'SQ01 · synthetic, 3 returns requested low, '+(seed?'perturbed components, voltage and meter':'nominal parts and meter')+', one common current reading excluded from probe counts. Stop when the inspection site is unique or no further voltage guarantees any separation.',
  trials:states.length,byOrder,total,solved,retest:{proposed:steps.filter(q=>q.extra).length,current:steps.filter(q=>q.extra?.kind==='current').length,additionalSites:steps.filter(q=>q.extra?.done).length,
   oneJumperOnly:steps.filter(q=>q.extra&&!q.extra.change.includes('、')).length},bestFixed:best,paired:{cases:paired.length,adaptive:sum(v=>v.adaptive.count),fixed:sum(v=>v.fixedCounts[cmp]),
   faster:sum(v=>Number(v.adaptive.count<v.fixedCounts[cmp])),same:sum(v=>Number(v.adaptive.count===v.fixedCounts[cmp])),slower:sum(v=>Number(v.adaptive.count>v.fixedCounts[cmp]))},steps};
}
if(require.main===module){
 const r=run(),{steps,...stats}=r;
 if(process.argv[2]){
  if(!/\.json$/i.test(process.argv[2]))throw Error('请提供新文件 .json 的路径。');
  fs.writeFileSync(path.resolve(process.argv[2]),JSON.stringify(r,null,1)+'\n',{flag:'wx'});
 }
 console.log(JSON.stringify(stats,null,2));
}
module.exports={run};
