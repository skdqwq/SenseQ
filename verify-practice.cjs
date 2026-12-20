'use strict';
// Reproduce the exact teaching example shown in the 2.1 film. The time in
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
assert.equal(H.checkSeal(input,seal),true);
assert.deepEqual(seal.frozen.top[0].points,['U2.3','U2.4','U2.6','R3.1','R4.1']);
console.log('PASS · PRACTICE.zip → 300 µA → U2.3 / U2.4 / U2.6 / R3.1 / R4.1');
console.log('首轮摘要',seal.sha256,'· 仅演练，不计入实板统计');
