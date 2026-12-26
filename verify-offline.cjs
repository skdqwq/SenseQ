'use strict';
// Check exactly what a user gets from GitHub's source ZIP, without installing
// web tooling and without writing a single file into the checkout.
const path=require('node:path'),fs=require('node:fs'),hash=require('node:crypto'),assert=require('node:assert/strict');
for(const [key,builder]of [['SenseQ','senseq.cjs'],['Intake','intake.cjs'],['Assembly','assembly-check.cjs'],['FirstBoard','assembly-check.cjs']]){
  const dest=path.join(__dirname,'offline',key+'.html');
  const original=fs.readFileSync(dest),fresh=Buffer.from(require('./'+builder)[key==='FirstBoard'?'firstPage':'render']());
  const digest=hash.createHash('sha256').update(original).digest('hex');
  assert(original.equals(fresh),key+' 与本次源代码生成的内容不匹配。请核对源码、样例和页面。');
  if(key==='SenseQ')assert(original.includes('SenseQ '+require('./package.json').version+' ·'),'页面版本与 package.json 不一致');
  assert(original.includes("connect-src 'none'"));assert(original.includes('SenseQ contributors'));
  console.log('PASS',key+'.html',original.length,digest);
}
