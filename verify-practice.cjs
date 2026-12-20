'use strict';
// Compare the current teaching run with the preserved 2.1 film. The time in
// first.json is from the recorded run. A new run has a different timestamp.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const intake=require('./intake.js'),H=require('./field.cjs');
const source=name=>fs.readFileSync(path.join(__dirname,'validation','intake-practice',name));
const input=source('input.json'),report=JSON.parse(input),seal=JSON.parse(source('first.json'));
const bundle=intake.open(source('PRACTICE.zip'));
assert.equal(bundle.id,'PRACTICE');assert(bundle.practice&&seal.frozen.practice);
assert.equal(report.intakeId,bundle.id);
assert.deepEqual(report.session.raw,bundle.raw);
assert.deepEqual(report.settings,JSON.parse(JSON.stringify(bundle.env)));
assert.deepEqual(bundle.raw,intake.prepare(JSON.parse(fs.readFileSync(path.join(__dirname,'examples/domain-host/SenseQ.enet')))).clean);
assert.equal(report.triage.measured,300);assert.equal(report.triage.budget,20);assert.equal(report.triage.gap,280);
assert.equal(report.triage.simulation,true);
// The archived seal belongs to the recorded build only. Verify its exact
// contents, check that a newer engine rejects it, then compare all diagnostic
// fields with a newly verified run. Never replace the archived recording.
const sha=x=>require('node:crypto').createHash('sha256').update(x).digest('hex');
const canonical=x=>JSON.stringify(x,(k,a)=>a&&typeof a==='object'&&!Array.isArray(a)?Object.fromEntries(Object.keys(a).sort().map(n=>[n,a[n]])):a);
assert.equal(seal.sha256,'e0014098505abc9ff2d0fc467cc69a99be1d8d3bbfa1880efd539265361a47fd');
assert.equal(sha(canonical(seal.frozen)),seal.sha256);assert.equal(sha(input),seal.frozen.inputSHA256);
const latest=H.planFrom(input,'PRACTICE',new Date().toISOString());
assert.equal(H.checkSeal(input,latest),true);
if(seal.frozen.build!==latest.frozen.build)assert.throws(()=>H.checkSeal(input,seal),/原版本/);
const result=({build,at,...fields})=>fields;
assert.deepEqual(result(latest.frozen),result(seal.frozen));
assert.deepEqual(seal.frozen.top[0].points,['U2.3','U2.4','U2.6','R3.1','R4.1']);
console.log('PASS · PRACTICE.zip → 300 µA → U2.3 / U2.4 / U2.6 / R3.1 / R4.1');
console.log('视频原版首轮摘要',seal.sha256,'· 仅演练，不计入实板统计');
