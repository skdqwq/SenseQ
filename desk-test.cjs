'use strict';
const {chromium}=require('playwright'),fs=require('fs'),path=require('path'),assert=require('node:assert/strict'),{pathToFileURL}=require('url');
(async()=>{
 const browser=await chromium.launch({headless:true,...(process.env.PWBIN?{executablePath:process.env.PWBIN}:{})});
 const artifacts=fs.mkdtempSync(path.join((fs.mkdirSync('build',{recursive:true}),path.resolve('build')),'ui-run-'));
 try{
  const page=await browser.newPage({viewport:{width:1376,height:920},acceptDownloads:true});
  let errors=[],external=[];
  page.on('pageerror',e=>errors.push(e.message));page.on('request',q=>{if(/^https?:/i.test(q.url()))external.push(q.url())});
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,150))});
  page.setDefaultTimeout(3600);
  const at=x=>page.locator('#'+x),s=async()=>at('main').innerText();
  const act=async x=>page.locator('[data-act="'+x+'"]').first().click(),caseId=async id=>await at('picker').isVisible()?page.selectOption('#picker',id):page.locator('#scenes [data-key="'+id+'"]').click(),tab=k=>page.locator('#tabs [data-key="'+k+'"]').click();
  const download=async name=>{const p=page.waitForEvent('download');await act('export');const f=await p;const dest=path.join(artifacts,name+'.json');await f.saveAs(dest);assert.equal(JSON.parse(fs.readFileSync(dest,'utf8')).buildVersion,require('./package.json').version);return dest};
  const load=async file=>{await at('load').setInputFiles(file);await page.waitForTimeout(80)};
  const shot=name=>page.screenshot({path:path.join(artifacts,name+'.png')});
  const check=async()=>{assert(!await at('error').isVisible(),await at('error').innerText());assert.deepEqual(errors,[])};
  const file=pathToFileURL(path.resolve(process.argv[2]||'build/new.html')).href;
  await page.goto(file);await check();assert.match(await s(),/300 µA/);await caseId('core');await tab('diagnose');assert.match(await s(),/USB_5V/);await shot('home');await act('evidence');assert.match(await s(),/Q5/);
  await act('field');assert.equal(await at('i0').inputValue(),'1160');assert.equal(await at('u1').inputValue(),'');await act('assess');assert.match(await at('measureResult').innerText(),/不能单独归因/);
  let a=await download('incident');assert.equal(JSON.parse(fs.readFileSync(a,'utf8')).records['U1.41 → U2.20'].origin,'reported');
  await at('u1').fill('0.02');await act('assess');assert.match(await at('measureResult').innerText(),/修改情景/);
  await act('clearfield');for(const [k,v] of Object.entries({u0:2.1,u1:2.08,i0:70,i1:68}))await at(k).fill(String(v));await act('assess');
  assert.match(await at('measureResult').innerText(),/暂不支持/);await at('u1').fill('.05');await at('i1').fill('3');await at('one').check();await act('assess');
  assert.match(await at('measureResult').innerText(),/支持该输出/);
  await page.reload();await load(a);await check();assert.equal(await at('i0').inputValue(),'1160');assert.equal(await at('u1').inputValue(),'');
  await tab('wave');await act('waveExample');assert.match(await s(),/300 µA/);assert.match(await s(),/先查周期活动/);await shot('current');
  const waveRecord=await download('wave');await page.reload();await load(waveRecord);await check();assert.match(await s(),/300 µA/);
  // Larger than the normal input limit. Only supported schema-2 sessions
  // may use the larger bound, including previous releases after 2.10.
  for(const variant of ['2.15',require('./package.json').version.split('.').slice(0,2).join('.')]){
   const previous=JSON.parse(fs.readFileSync(a,'utf8'));
   previous.version='SenseQ '+variant;previous.buildVersion=variant+'.0';
   const large=path.join(artifacts,'roundtrip-'+variant+'.json');
   fs.writeFileSync(large,JSON.stringify(previous)+' '.repeat(16*1024*1024),{flag:'wx'});
   try{
    await page.reload();await at('load').setInputFiles(large);
    await at('i0').waitFor({state:'visible',timeout:7000});
    await check();assert.equal(await at('i0').inputValue(),'1160');
   }finally{fs.unlinkSync(large)}
  }
  await page.reload();await load(waveRecord);await check();assert.match(await s(),/300 µA/);
  await at('logFile').setInputFiles({name:'trace.csv',mimeType:'text/csv',buffer:Buffer.from(require('./current.js').sample())});await page.waitForTimeout(100);
  assert.match(await s(),/合成演练/);await at('waveCut').fill('15000');await act('waveThreshold');assert.match(await s(),/先查持续负载/);
  await act('waveAuto');assert.match(await s(),/先查周期活动/);
  await caseId('okapi');await tab('diagnose');assert.match(await s(),/先核对 U32/);
  await at('fwFile').setInputFiles({name:'sample.cpp',mimeType:'text/plain',buffer:Buffer.from('pacWrite(dev, PAC_CTRL, PAC_CTRL_SING);\npacWrite(dev, PAC_REFRESH_V);\n// Serial.end();')});
  await page.waitForTimeout(150);await check();assert.match(await s(),/相邻写入/);
  await at('title').scrollIntoViewIfNeeded();await shot('okapi');
  await caseId('host');await tab('diagnose');assert.match(await s(),/发现 2 个接口/);await at('powerMode').selectOption('float');assert.match(await s(),/两路电源会/);
  await at('powerMode').selectOption('track');assert.match(await s(),/未超过接口上限/);await at('powerMode').selectOption('sleep');await shot('domain');
  await caseId('local');await tab('diagnose');assert.match(await s(),/上拉与接口电源同步/);
  await caseId('standby');await tab('diagnose');assert.match(await s(),/304\.29/);await act('simulate');assert.match(await s(),/未见预期下降/);
  await act('appendUA');assert.match(await at('branchKey').inputValue(),/GPIO_IRQ/);let record=await download('repeat');
  await page.reload();await load(record);await check();assert.match(await at('branchKey').inputValue(),/GPIO_IRQ/);
  await at('afterUA').fill('260');await act('checkUA');assert.match(await s(),/变化与假设相符/);
  await caseId('feather');await tab('diagnose');assert.match(await s(),/21 µA/);
  await caseId('risk');assert.match(await s(),/4\.389/);await act('rfix');assert.match(await s(),/3\.2945/);await act('rall');await check();assert.match(await s(),/给定上拉预算内/);await shot('reg');
  await caseId('bias');assert.match(await s(),/3\.96/);await act('vnom');assert.match(await s(),/仅标称/);await act('vnone');assert.match(await s(),/8\.0808/);
  await caseId('mux');assert.match(await s(),/4\.403/);await act('muxOne');assert.match(await s(),/上升时间超限/);await act('muxBest');await check();
  await caseId('filter');assert.equal(await page.locator('svg.bode').count(),1);await shot('filter');
  await tab('models');await at('code').fill('{}');await act('score');assert.match(await s(),/未通过/);
  await at('code').fill(JSON.stringify(require('./model-eval.js').expected));await act('score');assert.match(await s(),/题目通过/);
  await load('examples/domain-host/SenseQ.enet');await tab('diagnose');await check();assert.match(await s(),/两路电源/);await act('config');await act('advanced');await at('dconfig').fill(JSON.stringify(require('./examples/domain.json')));await act('applyJson');assert.match(await s(),/发现 2 个接口/);
  const personal=await download('input');await page.reload();await load(personal);await check();assert.match(await s(),/发现 2 个接口/);
  await load({name:'bad.enet',mimeType:'application/json',buffer:Buffer.from('{"raw":false}')});assert(await at('error').isVisible());await caseId('core');await check();
  await load('examples/filter.cir');await tab('review');await check();
  await load({name:'x.enet',mimeType:'application/json',buffer:Buffer.from(JSON.stringify({components:{x:{props:{Designator:'R1',Value:'1k'},pinInfoMap:{1:{net:'GND'},2:{net:'</td><svg onload="throw 1"></svg>'}}}}}))});
  await tab('review');await check();assert.equal(await page.locator('svg[onload]').count(),0);
  await caseId('supply');await check();assert.match(await s(),/366\.67/);
  await act('plSupply');assert.match(await at('sqPreview').innerText(),/323\.53/);
  await act('plClearSupply');assert.doesNotMatch(await s(),/366\.67/);
  await act('plSupply');assert(!await at('sqSpec').isChecked());assert.equal(await at('sqSourceV').inputValue(),'');
  await at('sqSpec').check();await at('sqSourceV').fill('6');await at('sqCompareV').fill('4.5');
  await at('sqEff').fill('120');assert(await at('sqApply').locator('button').isDisabled());
  assert.doesNotMatch(await at('sqPreview').innerText(),/366\.67/);
  await at('sqEff').fill('85');await at('sqCapacity').fill('1000');assert.match(await at('sqPreview').innerText(),/7.2%/);
  await act('plApplySupply');await check();assert.match(await s(),/366\.67/);
  const trial=await download('supply');
  const data=JSON.parse(fs.readFileSync(trial));assert.equal(data.triage.measured,null);assert.deepEqual(data.settings.powerChains[0].contact,['S12.1','S12.2']);
  await page.reload();await load(trial);await check();assert.match(await s(),/323\.53/);
  await caseId('divider');await check();assert.match(await s(),/0.85 mV/);
  await act('plDivide');assert.match(await at('dvPreview').innerText(),/39.15 mV/);
  assert.match(await at('dvPreview').innerText(),/串阻总上界/);
  await at('dvSeries').fill('851');assert.equal(await page.locator('[data-act="plDivTrial"]').count(),1);
  await at('dvSeries').fill('850');assert.equal(await page.locator('[data-act="plDivTrial"]').count(),2);
  await at('dvSeries').fill('-1');assert(!await page.locator('[data-act="plDivTrial"]').count());
  await at('dvSeries').fill('');
  await at('dvPeak').fill('3');assert(!await page.locator('[data-act="plDivTrial"]').count());
  assert(await at('dvApply').locator('button').isDisabled());
  await at('dvPeak').fill('4.8');await at('dvMode').selectOption('7.5');assert.match(await at('dvPreview').innerText(),/没有同时满足/);
  assert(!await page.locator('[data-act="plDivTrial"]').count());
  await page.locator('[data-act="plDivCycle"][data-key="28.5"]').click();
  assert.equal(await page.locator('[data-act="plDivTrial"]').count(),2);
  await at('dvBox').evaluate(el=>el.scrollIntoView({block:'start'}));await shot('divider');
  await act('plDivTrial');await check();assert.match(await s(),/试算副本/);assert.match(await s(),/源阻抗上界/);
  const divSaved=await download('divider'),divRecord=JSON.parse(fs.readFileSync(divSaved));
  assert.equal(divRecord.session.revision.simulated,true);assert.equal(divRecord.session.revision.raw.components.R31.props.Value,'30000');
  assert.equal(divRecord.revision.counts.reduced,2);assert.equal(divRecord.triage.measured,null);
  await page.reload();await load(divSaved);await check();assert.match(await s(),/采购料号/);
  await tab('plan');await act('plDivide');await act('plDivClear');await check();
  assert.doesNotMatch(await s(),/0\.85 mV/);
  await act('plDivide');assert.equal(await at('dvSource').inputValue(),'');await act('close');
  await caseId('poweroff');await check();assert.match(await s(),/45\.248 至 47\.781/);
  await act('plOff');await page.locator('#ofBox summary').first().click();
  assert.equal(await page.locator('#ofMap [data-pin]').count(),10);
  await page.locator('[data-act="plOffZoom"][data-key="U55.11"]').click();
  assert.equal(await page.locator('#ofMap [data-pin]').count(),1);
  assert.equal(await page.locator('#ofMap [data-pin="U55.11"]').count(),1);
  await shot('power-off-spot');
  await page.locator('[data-act="plOffZoom"][data-key=""]').click();
  await page.locator('#ofBox summary').first().click();
  assert.match(await at('ofPreview').innerText(),/45\.248 至 47\.781/);
  await at('ofSame').uncheck();
  assert(await at('ofSave').locator('button').isDisabled());
  assert.doesNotMatch(await at('ofPreview').innerText(),/45\.248/);
  await at('ofSame').check();await at('ofTapB').fill('1.65');assert.match(await at('ofPreview').innerText(),/无法分辨/);
  await at('ofTapB').fill('1.9985');await act('plOffApply');await check();
  const bound=await download('poweroff'),dataOff=JSON.parse(fs.readFileSync(bound));
  assert.equal(dataOff.triage.measured,null);assert.equal(dataOff.preflight.powerOffChecks[0].origin,'scenario');
  dataOff.preflight.powerOffChecks[0].deltaUA.lo=12345;
  await page.reload();await load({name:'recheck.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(dataOff))});
  await check();assert.match(await s(),/45\.248 至 47\.781/);
  await act('plOff');await at('ofOrigin').selectOption('entered');
  for(const id of ['ofSource','ofReturn','ofRail','ofTap','ofSourceB','ofTapB','ofMeter','ofError','ofLimit'])assert.equal(await at(id).inputValue(),'');
  assert(!await at('ofCompare').isChecked());assert.equal(await page.locator('[data-act=plOffZero]').count(),0);
  assert(await at('ofSave').locator('button').isDisabled());
  await act('plOffClear');await check();await act('plOff');await at('ofSource').fill('4');await act('plOffZero');
  assert.match(await at('ofPreview').innerText(),/高于所选电源/);
  await act('close');
  await page.reload();
  await caseId('timed');await tab('revision');await act('rvExample');
  await check();assert.match(await s(),/2 项风险或损耗降低/);
  await act('rvSpot');assert.equal(await page.locator('.rv-native [data-pin="R3.1"]').count(),2);
  await page.locator('#rvLocate [data-key="1"]').click();assert.equal(await page.locator('.rv-native [data-pin="R4.1"]').count(),2);
  await shot('revisions');await act('close');
  const both=await download('revisions'),saved=JSON.parse(fs.readFileSync(both,'utf8'));
  assert.equal(saved.revision.counts.reduced,2);
  saved.revision.counts.reduced=65;
  await page.reload();await load({name:'edited.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(saved))});
  await check();assert.match(await s(),/2 项风险或损耗降低/);
  await act('rvClear');await at('revFile').setInputFiles('examples/domain-local/SenseQ.enet');
  await page.locator('#rvRows').waitFor();assert.match(await s(),/2 处接线/);
  await at('revFile').setInputFiles({name:'wrong.enet',mimeType:'application/json',buffer:Buffer.from('{}')});
  await at('error').waitFor();assert.match(await s(),/2 处接线/);
  await act('rvClear');await check();assert.doesNotMatch(await s(),/2 处接线/);
  await caseId('core');await page.pdf({path:path.join(artifacts,'review.pdf'),format:'A4'});
  for(const width of [390,320,768,1280]){
    await page.setViewportSize({width,height:825});
    for(const id of ['timed','sync','twin','keys','paired','core','okapi','host','local','feather','standby','supply','divider','poweroff','rails','indicators','risk','nominal','bias','mux','filter']){
     await caseId(id);await check();
     if(id==='divider'){
      await act('plDivide');assert(await at('panel').evaluate(n=>n.scrollWidth<=n.clientWidth+1));await act('close');
     }
     if(id==='poweroff'){
      await act('plOff');await page.locator('#ofBox summary').first().click();
      assert(await at('panel').evaluate(n=>n.scrollWidth<=n.clientWidth+1));await act('close');
     }
     assert(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1),'overflow '+id+' '+width);
     if(width===390&&['core','risk','standby'].includes(id))await shot('narrow-'+id);
    }
    for(const k of ['coverage','review','models','wave']){await tab(k);await check();assert(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1))}
    await tab('revision');await act('rvExample');await check();
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1));
    await act('rvSpot');assert(await at('panel').evaluate(n=>n.scrollWidth<=n.clientWidth+1));await act('close');
  }
  assert.deepEqual(external,[]);assert.deepEqual(errors,[]);
  console.log('PASS. Offline UI, 21 demos, four viewport sizes, CSV and code hints, JSON round trips, reload, bad input, no remote requests.',artifacts);
 }finally{await browser.close()}
})().catch(e=>{console.error(e.stack);process.exitCode=1});
