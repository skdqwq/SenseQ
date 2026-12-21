'use strict';
// Local browser regression. The test records are constructed fixtures.
const {chromium}=require('playwright'),fs=require('node:fs'),path=require('node:path');
const assert=require('node:assert/strict'),{pathToFileURL}=require('node:url'),N=require('./condition-notes.js');
const sample='【BenchA】\n整板休眠目标 20000 nA\n整板休眠实测 0.30 mA';
const second='【BenchB <em id=xunsafe>原文</em>】\n整板休眠目标 20 μA\n整板休眠实测 8000 nA';
const combined=sample+'\n\n'+second;
(async()=>{
 const browser=await chromium.launch({headless:true,...(process.env.PWBIN?{executablePath:process.env.PWBIN}:{})});
 const errors=[],requests=[];
 fs.mkdirSync('build',{recursive:true});
 const folder=fs.mkdtempSync(path.resolve('build/notes-ui-'));
 try{
  const page=await browser.newPage({viewport:{width:1280,height:890},acceptDownloads:true});
  page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>{if(/^https?:/i.test(r.url()))requests.push(r.url())});
  page.setDefaultTimeout(5000);
  const id=k=>page.locator('#'+k),act=a=>page.locator('[data-act="'+a+'"]:visible').first().click();
  const open=async()=>{await act('plMeter');await page.locator('#dbody summary').filter({hasText:'测试记录'}).click()};
  const loaded=async(name,s)=>id('plEvidence').setInputFiles({name,mimeType:name.endsWith('.json')?'application/json':'text/plain',buffer:Buffer.from(s)});
  const checkEmpty=async()=>{for(const k of ['plBudget','plMeasured'])assert.equal(await id(k).inputValue(),'')};
  const checkNoCandidate=async()=>{assert.equal(await id('plReviewed').count(),0);await checkEmpty()};
  const parse=async(s)=>{await id('plText').fill(s);await act('plParseNotes')};
  await page.goto(pathToFileURL(path.resolve(process.argv[2]||'offline/SenseQ.html')).href);
  await id('load').setInputFiles('examples/standby.cir');
  await page.waitForFunction(()=>document.getElementById('picker').value==='input');
  await open();await checkEmpty();
  for(const [width,height] of [[320,720],[390,840],[680,840],[1280,890]]){
   await page.setViewportSize({width,height});await parse(combined);
   const options=page.locator('[data-act=plChooseNote]');
   assert.equal(await options.count(),2);
   assert.equal(await id('xunsafe').count(),0);await checkNoCandidate();
   await options.first().click();assert.match(await id('plCitations').innerText(),/\+280 µA/);
   await id('plReviewed').check();await options.last().click();
   assert.match(await id('plCitations').innerText(),/-12 µA/);
   assert.equal(await id('xunsafe').count(),0);assert.equal(await id('plReviewed').isChecked(),false);
   await id('plCitations').scrollIntoViewIfNeeded();
   const oversize=await page.evaluate(()=>['panel','dbody','plCitations','plAlternatives'].filter(k=>{
    const e=document.getElementById(k);return e.scrollWidth>e.clientWidth+2
   }));
   assert.deepEqual(oversize,[],width+' wide has overflow '+oversize.join(','));
   await page.screenshot({path:path.join(folder,'select-'+width+'.png')});
  }
  await act('plUseEvidence');assert(await id('derror').isVisible());await checkEmpty();
  await id('plReviewed').check();await id('plText').fill('无实测');await checkNoCandidate();
  for(const text of [sample.replace('实测','未实测'),sample+'\n整板休眠实测 400 uA',
   sample.replace('休眠实测','待机实测'),sample.replace('实测','实测上限'),'# SenseQ: synthetic\n'+sample]){
   await parse(text);await checkNoCandidate();assert.match(await id('plAlternatives').innerText(),/缺少完整证据/);
  }
  await parse('x'.repeat(2401));await checkNoCandidate();assert.match(await id('derror').innerText(),/2400/);
  await loaded('test.txt','\uFEFF'+sample.replaceAll('\n','\r\n'));await id('plReviewed').waitFor();
  await id('plReviewed').check();
  if(await id('plSupply').locator('option').count()>1){
   await id('plSupply').selectOption({index:1});await checkNoCandidate();
   await id('plSupply').selectOption({index:0});
  }
  await loaded('fake.json',JSON.stringify({type:'senseq-evidence',version:N.version,note:combined,
   response:'{"budget":2,"measured":7}',result:{ready:true,budgetUA:999,measuredUA:1}}));
  await id('derror').waitFor();assert.match(await id('derror').innerText(),/不同工况/);await checkNoCandidate();
  await loaded('proof.json',JSON.stringify({type:'senseq-evidence',version:N.version,note:sample,
   response:'{"budget":2,"measured":3}',result:{ready:true,budgetUA:999,measuredUA:1}}));
  await id('plReviewed').waitFor();assert.match(await id('plCitations').innerText(),/\+280 µA/);
  await id('plReviewed').check();await loaded('bad.txt','a'.repeat(65537));await id('derror').waitFor();
  await checkNoCandidate();
  // Finish a pending file read only after a different note has been pasted.
  await page.evaluate(()=>{
   const original=File.prototype.text;
   File.prototype.text=function(){
    if(this.name!=='delayed.txt')return original.call(this);
    File.prototype.text=original;
    return new Promise(resolve=>{window.releaseNote=resolve});
   };
  });
  await loaded('delayed.txt',sample);await page.waitForFunction(()=>!!window.releaseNote);
  await parse(second);await page.evaluate(v=>window.releaseNote(v),sample);
  assert.equal(await id('plText').inputValue(),second);assert.match(await id('plCitations').innerText(),/-12 µA/);
  await id('plReviewed').check();await page.keyboard.press('Escape');await id('panel').waitFor({state:'hidden'});
  await open();await checkNoCandidate();assert.equal(await id('plText').inputValue(),'');
  await loaded('batch.txt',combined);await page.locator('[data-act=plChooseNote]').first().click();
  await id('plReviewed').check();await act('plUseEvidence');
  assert.equal(await id('plBudget').inputValue(),'20');assert.equal(await id('plMeasured').inputValue(),'300');
  assert.equal(await id('plText').inputValue(),'');await act('plSaveMeter');
  for(const a of ['export','plMarkdown']){
   const wait=page.waitForEvent('download');await act(a);
   const artifact=await wait,body=fs.readFileSync(await artifact.path(),'utf8');
   assert.doesNotMatch(body,/BenchA|BenchB|原文<|xunsafe|整板休眠实测 0\.30 mA|batch\.txt/);
   if(a==='export')assert.equal(JSON.parse(body).triage.gap,280);
  }
  assert.deepEqual(errors,[]);assert.deepEqual(requests,[]);
  console.log('PASS · note choices at 4 widths, paste, TXT/JSON, stale reads, state/scope, rejected approvals, and private exports. '+path.basename(folder));
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
