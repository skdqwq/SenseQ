'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{chromium}=require('playwright'),{pathToFileURL}=require('node:url');
(async()=>{
 const browser=await chromium.launch({headless:true,...(process.env.PWBIN?{executablePath:process.env.PWBIN}:{})});
 const folder=fs.mkdtempSync(path.join((fs.mkdirSync('build',{recursive:true}),path.resolve('build')),'standby-ui-'));
 const page=await browser.newPage({viewport:{width:1400,height:1080},acceptDownloads:true});
 page.setDefaultTimeout(4500);
 const errors=[],remote=[];
 page.on('pageerror',e=>errors.push(e.message));page.on('console',e=>{if(e.type()==='error')errors.push(e.text())});
 page.on('request',r=>{if(/^https?:/i.test(r.url()))remote.push(r.url())});
 try{
  const url=pathToFileURL(path.resolve(process.argv[2]||'offline/SenseQ.html')).href;
  const loc=x=>page.locator(x),id=i=>loc('#'+i),txt=i=>id(i).innerText();
  const has=(i,s)=>id(i).filter({hasText:s}).waitFor();
  const act=i=>loc('[data-act="'+i+'"]').first().click();
  const edit=(k,v)=>id(k).fill(String(v));
  const save=async filename=>{
   const [d]=await Promise.all([page.waitForEvent('download'),act('export')]);
   const file=path.join(folder,filename+'.json');await d.saveAs(file);return file;
  };
  const check=async()=>{
   const d=await page.evaluate(()=>{
    const el=document.querySelector('#panel');
    return [document.documentElement.scrollWidth-innerWidth,el.open?el.scrollWidth-el.clientWidth:0];
   });
   assert(d.every(x=>x<=1),JSON.stringify(d));
  };
  await page.goto(url);
  await loc('#scenes [data-key="divider"]').click();
  await has('main','240 天分配');
  await act('plSbOpen');await has('sbPreview','77.73');
  assert.match(await txt('sbPreview'),/39\.15 mV/);
  assert.match(await txt('sbPreview'),/仅拉长周期仍不够/);
  const panel=loc('#sbPreview .sb-reserve');
  assert.match(await panel.innerText(),/27\.581 µA/);
  assert.equal(await panel.locator('.sb-track i.inside').count(),1);
  await edit('sbDays',245);
  assert.equal(await panel.locator('.sb-track i.outside').count(),2);
  assert.equal(await panel.locator('.sb-track i.inside').count(),0);
  assert.match(await panel.innerText(),/E24 中没有合适的等比组合/);
  assert.match(await panel.innerText(),/超出 0\.254 µA/);
  assert.match(await panel.innerText(),/0\.49268 µA/);
  await panel.locator('summary').click();assert.match(await panel.innerText(),/0\.96009 µA/);
  await panel.scrollIntoViewIfNeeded();
  await page.screenshot({path:path.join(folder,'grid.png')});
  await edit('sbDays',260);assert.match(await panel.innerText(),/上下限冲突/);
  await edit('sbDays',240);

  await loc('[data-act="plSbCycle"][data-key="7.5"]').click();
  assert.match(await txt('sbPreview'),/没有等比例 E24/);assert.equal(await loc('[data-act="plSbTry"]').count(),0);
  assert.match(await panel.innerText(),/首个可行档位为 28\.5 周期/);
  await loc('[data-act="plSbCycle"][data-key="41.5"]').click();
  assert.match(await txt('sbPreview'),/同步保存采样假设 41.5 周期/);
  for(const width of [320,375,520,730,1080,1380]){
   await page.setViewportSize({width,height:1000});await check();
   if([375,1380].includes(width))await page.screenshot({path:path.join(folder,'view-'+width+'.png')});
  }
  await edit('sbDays',0);assert(await id('sbSave').isDisabled());assert.equal(await loc('#sbPreview .sb-chart').count(),0);
  await edit('sbDays',120);await has('sbPreview','对比第 2 组');assert(await id('sbSave').isEnabled());
  await act('plSbAdd');assert(await id('sbSave').isDisabled());
  const event=loc('#sbEvents .sb-event').nth(1);
  for(const [k,v] of Object.entries({name:'<2> 定时采样',deltaMA:1,durationMS:20,periodS:5}))await event.locator('[data-sb="'+k+'"]').fill(String(v));
  assert.match(await txt('sbPreview'),/<2> 定时采样/);assert(await id('sbSave').isEnabled());
  await act('plSbSave');await has('main','120 天分配');
  const file=await save('activity'),d=JSON.parse(fs.readFileSync(file));
  assert.equal(d.preflight.standbyPlans[0].steadyUA,34);assert.equal(d.triage.measured,null);
  assert.equal(d.settings.dividerTrials[0].stmCycles,41.5);
  await page.reload();await id('load').setInputFiles(file);
  await has('main','120 天分配');await act('plSbOpen');
  assert.equal(await loc('#sbEvents .sb-event').count(),2);
  await loc('[data-act="plSbRemove"]').nth(1).click();
  await edit('sbDays',240);await edit('sbPeak',5);
  await has('sbPreview','不一致');assert.equal(await loc('#sbPreview [data-act="plSbTry"]').count(),0);
  await edit('sbPeak',4.8);await act('plSbTry');await has('main','余下 3.081');
  const record=await save('compare'),pair=JSON.parse(fs.readFileSync(record));
  assert(pair.session.revision.simulated);assert.equal(pair.revision.totals.wires,0);
  assert.equal(pair.revision.findings.find(t=>t.kind==='battery').standby.afterDays,245);
  assert.equal(pair.revision.findings.find(t=>t.kind==='divider').loaded.afterMarginUA.toFixed(3),'2.581');
  await loc('#tabs [data-key="plan"]').click();await act('plSbOpen');await act('plSbClear');
  assert(!await loc('#main .sb-chart').count());
  await id('load').setInputFiles(path.resolve('examples/power-off/SenseQ.enet'));
  await has('title','8 个元件');await act('plSbOpen');
  assert(await id('sbSave').isDisabled());
  for(const [k,v] of Object.entries({sbCapacity:500,sbUsable:75,sbDays:120,sbV:3.0}))await edit(k,v);
  await has('sbPreview','其余常态电流未知');await act('plSbSave');
  assert.match(await txt('main'),/120 天分配 375 mAh/);
  const own=JSON.parse(fs.readFileSync(await save('new')));
  assert.equal(own.preflight.standbyPlans[0].otherUA,null);
  assert.equal(own.preflight.standbyPlans[0].events.length,0);
  assert.deepEqual(errors,[]);assert.deepEqual(remote,[]);
  console.log('PASS · standby editor, dynamic event rows, invalidation, saved settings, A/B, unknowns, 6 widths, no HTTP(S).',folder);
 }catch(e){console.error(errors,(await page.locator('#error').innerText()).slice(0,120),(await page.locator('#derror').innerText()).slice(0,120));throw e}
 finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
