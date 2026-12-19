'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{pathToFileURL}=require('node:url'),{chromium}=require('playwright');
const H=require('./field.cjs'),F=require('./field.js'),{init,testEntry}=require('./field-test.cjs');
(async()=>{
 const base=init(),dir=path.join(base,'exercise');
 await H.main(['--practice',dir]);
 const file=path.join(dir,'index.html'),seal=JSON.parse(fs.readFileSync(path.join(dir,'first.json'),'utf8'));
 const browser=await chromium.launch({headless:true,executablePath:process.env.PWBIN});
 try{
  const p=await browser.newPage({viewport:{width:1390,height:900},locale:'zh-CN'});p.setDefaultTimeout(3000);
  const issues=[];
  p.on('pageerror',e=>issues.push(e.message));p.on('request',r=>{if(/^https?:/.test(r.url()))issues.push('network')});
  const get=id=>p.locator('#'+id),act=id=>get(id).click();
  const download=async id=>{const ready=p.waitForEvent('download');await act(id);const d=await ready;const f=path.join(base,d.suggestedFilename());await d.saveAs(f);return f};
  await p.goto(pathToFileURL(file).href);
  assert.equal(await get('digest').innerText(),seal.sha256);
  await p.screenshot({path:path.join(base,'start.png')});
  await act('grade');assert.match(await get('result').innerText(),/请填写/);
  assert(await get('physical').isDisabled());const x=testEntry(seal);
  for(const id of [...Object.keys(F.labels),'minutes','afterUA','afterErrorUA'])await get(id).fill(String(x[id]));
  await act('more');
  for(const [i,row] of x.steps.entries()){
   await get('action'+i).fill(row.action);await get('reading'+i).fill(row.reading);if(row.single)await get('single'+i).check();
  }
  const draft=await download('draft');
  await p.reload();await get('upload').setInputFiles(draft);await get('action1').waitFor();
  assert.equal(await get('reading1').inputValue(),'0.6 V');assert(await get('single0').isChecked());
  for(const [i,j] of x.decisions.entries()){
   await get('rating'+i).selectOption(j.rating);await get('reason'+i).fill(j.reason);
  }
  await get('functional').selectOption('pass');
  for(const k of Object.keys(F.assertions))if(k!=='physical')await get(k).check();
  const verdict=await download('save');
  assert.match(await get('result').innerText(),/演练专用/);
  const result=F.summarize([H.loadKit(dir,verdict)]);
  assert(!result.eligible&&result.top3Rate===null&&result.rows[0].rank===2&&result.rows[0].measurements===2);
  for(const width of [320,390,768,1366]){
    await p.setViewportSize({width,height:830});
    assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'overflow '+width);
    if(width===390)await p.screenshot({path:path.join(base,'mobile.png')});
  }
  assert.deepEqual(issues,[]);
  console.log('PASS · offline form, restore, judgment export, four viewports and CLI recheck.',base);
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
