'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {run:bridge}=require('./assembly-bench.cjs'),{run:effort}=require('./assembly-effort.cjs');
const args=process.argv.slice(2);
if(args.length&&(args.length!==2||args[0]!=='--capture'||!args[1].endsWith('.json')))throw Error('node verify-assembly.cjs [--capture 新记录.json]');
if(args[1]&&fs.existsSync(args[1]))throw Error('不会覆盖已有记录。');
const independent=bridge(1000),nominal=effort(),varied=[];
assert.equal(independent.discreteRetained+independent.continuousEnclosures+independent.wrongWithNominalStillPossible,1000);
assert.equal(nominal.trials,78);assert.equal(nominal.solved.adaptive+nominal.retest.additionalSites,78);
assert(nominal.total.adaptive<nominal.total[nominal.bestFixed]);
for(let seed=1;seed<=16;seed++){
 const {steps,description,byOrder,...entry}=effort(seed);
 varied.push(entry);
}
const sum=f=>varied.reduce((n,x)=>n+f(x),0);
const totals={trials:sum(x=>x.trials),adaptive:sum(x=>x.total.adaptive),bestFixedPerSeed:sum(x=>x.total[x.bestFixed]),
 adaptiveSites:sum(x=>x.solved.adaptive),bestFixedSites:sum(x=>x.solved[x.bestFixed]),extra:sum(x=>x.retest.proposed),
 extraCurrent:sum(x=>x.retest.current),extraSites:sum(x=>x.retest.additionalSites),singleChange:sum(x=>x.retest.oneJumperOnly)};
const obj={method:'Synthetic SQ01 and random resistor bridges. No physical readings. See ASSEMBLY.md for stop rules, bounds and limitations.',
 independent,nominal,varied,totals};
if(args[1])fs.writeFileSync(args[1],JSON.stringify(obj,null,1)+'\n',{flag:'wx'});
else assert.deepEqual(obj,JSON.parse(fs.readFileSync(path.join(__dirname,'validation/assembly-benchmark.json'),'utf8')));
console.log('PASS independent oracle',independent);
console.log('SQ01 nominal',nominal.total,nominal.solved,nominal.retest);
console.log('SQ01 perturbed',totals);
