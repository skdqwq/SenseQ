'use strict';
const {chromium}=require('playwright'),fs=require('fs'),path=require('path'),assert=require('node:assert/strict'),{pathToFileURL}=require('url');
const T=require('./timing'),W=require('./current');
(async()=>{
 const browser=await chromium.launch({headless:true,...(process.env.PWBIN?{executablePath:process.env.PWBIN}:{})});
 const artifacts=fs.mkdtempSync(path.join((fs.mkdirSync('build',{recursive:true}),path.resolve('build')),'planner-run-'));
 try{
  const page=await browser.newPage({viewport:{width:1440,height:980},acceptDownloads:true});
  const errors=[],external=[];
  page.on('pageerror',e=>errors.push(e.message));page.on('request',q=>{if(/^https?:/i.test(q.url()))external.push(q.url())});
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,120))});
  page.setDefaultTimeout(4200);
  const at=x=>page.locator('#'+x),text=()=>at('main').innerText();
  const act=async x=>page.locator('[data-act="'+x+'"]:visible').first().click();
  const select=async id=>await at('picker').isVisible()?page.selectOption('#picker',id):page.locator('#scenes [data-key="'+id+'"]').click();
  const tab=k=>page.locator('#tabs [data-key="'+k+'"]').click();
  const save=async (name,action='export')=>{const p=page.waitForEvent('download');await act(action);const f=await p;const dest=path.join(artifacts,name);await f.saveAs(dest);return dest};
  const load=async (f,id='load')=>{await at(id).setInputFiles(f);await page.waitForTimeout(120)};
  const obj=f=>JSON.parse(fs.readFileSync(f,'utf8'));
  const shot=name=>page.screenshot({path:path.join(artifacts,name+'.png')});
  const check=async()=>{for(const k of ['error','derror'])assert(!await at(k).isVisible(),k+' '+await at(k).innerText());assert.deepEqual(errors,[])};
  const set=async values=>{for(const [k,v] of Object.entries(values))await at(k).fill(String(v))};
  const file=pathToFileURL(path.resolve(process.argv[2])).href;
  await page.goto(file);await check();assert.match(await text(),/第 4 行/);assert.match(await text(),/280 µA/);await shot('timed');
  await act('plSamplePair');await check();assert.match(await text(),/本次读数已在目标内/);await shot('done');
  const exported=await save('timed.json'),data=obj(exported);
  assert(data.triage.settled&&data.triage.comparison.used&&data.triage.comparison.synthetic);
  assert(!data.session.book.after.series);
  const report=await save('demo.md','plMarkdown');assert.match(fs.readFileSync(report,'utf8'),/290 µA/);
  await page.reload();await load(exported);await check();assert.match(await text(),/读数已在目标内/);
  await tab('wave');assert.match(await text(),/两次误差之和/);await shot('wave-pair');
  await select('core');await check();assert.match(await text(),/USB_5V/);
  await act('plPins');await check();await set({plSearch:'R22'});await at('plSearch').press('Enter');assert.match(await at('dbody').innerText(),/CP_RX/);await act('close');
  await act('plMeter');await set({plBudget:20,plMeasured:300});await act('plSaveMeter');await check();assert.match(await text(),/280 µA/);
  await act('plEntry');await set({plU0:2.1,plU1:.04,plI1:10,plNote:'case <b>literal</b>'});
  await act('plSave');await check();assert.match(await text(),/无法归因/);assert.match(await text(),/case <b>literal/);
  await act('plEntry');await at('plBoundary').check();await at('plSingle').check();await act('plSave');await check();assert.match(await text(),/变化支持/);
  await act('plUndo');assert.match(await text(),/无法归因/);await check();
  const saved=await save('core.json');await page.reload();await load(saved);await check();assert.match(await text(),/无法归因/);
  await select('standby');await shot('standby');await act('plExample');await act('plSaveLab');await check();assert.match(await text(),/测 R3 两端的压降/);
  await act('plLive');assert.match(await page.locator('.pl-copy h2').innerText(),/R4/);
  await select('host');await check();await shot('host');
  await act('plPins');await at('plNative').waitFor({state:'visible'});await page.waitForTimeout(140);
  assert.deepEqual(await page.locator('#plNative [data-pin]').evaluateAll(a=>a.map(t=>t.getAttribute('data-pin'))),['U2.3','U2.4','U2.6','R3.1','R4.1']);
  await shot('pin-group');await page.locator('[data-act="plSpot"][data-key="U2.3"]').click();
  assert.equal(await page.locator('#plNative [data-pin]').count(),1);await shot('pin-focus');await act('close');
  await act('plEntry');await set({plU0:.05,plPin0:.49,plPin1:.1});await act('plSave');await check();assert.match(await text(),/仍超过给定上限/);
  await act('config');await at('s1').fill('3.3');await act('apply');await check();assert.match(await text(),/工况已变/);
  await select('local');await check();assert(!/核对 SDA/.test(await text()));
  await load('examples/standby.cir');await act('config');await act('advanced');await at('dconfig').fill(JSON.stringify(require('./examples/standby.json')));await act('applyJson');await check();
  await act('plEntry');await set({plI0:320,plI1:319});await at('plBoundary').check();await at('plSingle').check();await act('plSave');await check();
  assert.match(await page.locator('.pl-copy h2').innerText(),/R3/);
  const own=await save('own-record.json');await page.reload();await load(own);await check();assert.match(await page.locator('.pl-copy h2').innerText(),/R3/);
  await load({name:'first.csv',mimeType:'text/csv',buffer:Buffer.from(W.sample().replace('0,10\n','0,11\n'))},'logFile');await check();
  await load({name:'test.cpp',mimeType:'text/plain',buffer:Buffer.from('// user example\n'+T.sample())},'fwFile');await check();assert.match(await text(),/第 5 行/);
  await load({name:'second.csv',mimeType:'text/csv',buffer:Buffer.from(W.sample(true).replace('0,10\n','0,11\n'))},'afterFile');await check();assert.match(await text(),/未确认/);
  for(const k of ['plWaveSame','plWaveSingle','plWaveBound'])await at(k).check();
  await act('plBind');await check();assert.match(await text(),/均值变化主要来自高电流段/);
  await tab('wave');await page.locator('summary').filter({hasText:'截取指定窗口'}).click();await set({plFrom:.2,plTo:18});await act('plRange');await check();
  const compared=await save('compare.json');assert.equal(obj(compared).triage.comparison.used,false);
  await select('timed');await act('reset');await check();
  for(const width of [320,390,768,1080,1600]){
   await page.setViewportSize({width,height:835});
   for(const id of ['timed','core','host','local','okapi','standby','feather','risk','filter']){
    await select(id);await tab('plan');await check();
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'overflow '+width+' '+id);
    if(width===390&&['timed','host','core'].includes(id))await shot('mobile-'+id);
   }
  }
  assert.deepEqual(external,[]);assert.deepEqual(errors,[]);
  console.log('PASS. Plan, measurement, waveform comparison, timing hints, estimate, undo, recovery and five viewport widths.',artifacts);
 }finally{await browser.close()}
})().catch(e=>{console.error(e.stack);process.exitCode=1});
