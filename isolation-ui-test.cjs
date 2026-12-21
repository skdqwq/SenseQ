'use strict';
const path=require('node:path'),fs=require('node:fs'),assert=require('node:assert/strict'),{pathToFileURL}=require('node:url'),{chromium}=require('playwright');
const dir=fs.mkdtempSync(path.join((fs.mkdirSync('build',{recursive:true}),path.resolve('build')),'isolation-ui-'));
(async()=>{
 const browser=await chromium.launch({headless:true,...(process.env.PWBIN?{executablePath:process.env.PWBIN}:{})});
 const p=await browser.newPage({viewport:{width:1310,height:960},acceptDownloads:true,locale:'zh-CN',reducedMotion:'reduce'});
 const errors=[],remote=[];
 try{
  console.log('Screens',dir);
  p.on('pageerror',e=>errors.push(e.message));
  p.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
  p.on('request',r=>{if(/^https?:/i.test(r.url()))remote.push(r.url())});
  p.setDefaultTimeout(6000);
  const loc=t=>p.locator(t),id=t=>loc('#'+t),act=(a,k)=>loc('[data-act="'+a+'"]'+(k===undefined?'':'[data-key="'+k+'"]')).first().click();
  const go=k=>id('picker').isVisible().then(s=>s?id('picker').selectOption(k):act('go',k));
  const iq=(a,k)=>act('plIso'+a,k),fill=(k,v)=>id(k).fill(String(v)),seen=(q,v)=>loc(q).filter({hasText:v}).first().waitFor();
  const capture=async name=>p.screenshot({path:path.join(dir,name+'.png'),animations:'disabled',caret:'hide',style:'#toast{visibility:hidden!important}'});
  const save=async name=>{
   const promise=p.waitForEvent('download');await act('export');const download=await promise;
   const f=path.join(dir,name+'.json');await download.saveAs(f);return JSON.parse(fs.readFileSync(f,'utf8'));
  };
  const load=x=>id('load').setInputFiles({name:'result.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(x))});
  const fits=async width=>{
   await p.setViewportSize({width,height:925});
   const bad=await p.evaluate(()=>[document.documentElement,...document.querySelectorAll('#iqPanel,.iq-hero,.iq-ends,dialog[open],#iqSetup,.iq-opt,.iq-load')].filter(e=>e.clientWidth&&e.scrollWidth>e.clientWidth+1).map(e=>[e.tagName,e.className,e.scrollWidth,e.clientWidth]));
   assert.deepEqual(bad,[],'overflow at '+width);
  };
  await p.goto(pathToFileURL(path.resolve(process.argv[2]||'offline/SenseQ.html')).href);
  await go('paired');await seen('.iq-pair-summary','只用待查值余 2 种');await seen('.iq-match','464.74 kΩ');
  for(const width of [320,390,768,1300]){
   await fits(width);await loc('.iq-pair-summary').evaluate(x=>x.scrollIntoView({block:'center'}));
   if(width===390||width===1300)await capture('pair-'+width);
  }
  await iq('Unpair','node:MONITOR');await seen('#iqPanel','无额外负载仍与当前条件相容');
  await iq('Pair');assert.equal(await id('iqTestMV').inputValue(),'1828.46');
  assert.equal(await id('iqNormalMV').inputValue(),'');
  await fill('iqNormalMV',1848.61);
  for(const w of [320,390,1300])await fits(w);
  await capture('pair-input');await iq('PairApply');await seen('.iq-pair-summary','加入同板基准后可以排除');
  const paired=await save('paired');assert.equal(paired.triage.measured,null);
  paired.preflight.isolation.calibrated.with=21;
  await p.reload();await load(paired);await seen('.iq-pair-summary','加入基准余 1 种');
  await iq('Pair');await fill('iqNormalMV',1832);await iq('PairApply');await seen('.iq-pair-summary','仍与高阻相容');
  await iq('Undo','node:MONITOR');assert.equal(await loc('.iq-pair-summary').count(),0);
  await id('load').setInputFiles(path.resolve('examples/power-off/SenseQ.enet'));await seen('#title','SenseQ.enet');
  await iq('Boundary');await id('iqFrom').selectOption('CELL_IN');await id('iqRef').selectOption('GND');await iq('Scan');
  await id('iqModel').selectOption('single');await id('iqOrigin').selectOption('entered');await fill('iq_sourceV',3.7);
  await id('iqOK').check();await iq('Begin');await iq('Pair');await fill('iqNormalMV',1848.61);await fill('iqTestMV',1828.46);
  await iq('PairApply');await seen('#derror','同一块板');
  await id('iqConfirmedNormal').check();await iq('PairApply');await seen('.iq-pair-summary','加入基准余 1 种');
  const inputPair=await save('pair-manual-software-test');assert.equal(inputPair.settings.isolation.readings[0].normalConfirmed,true);
  assert.equal(inputPair.triage.measured,null);assert.equal(inputPair.settings.isolation.origin,'entered');
  await go('twin');await seen('#iqPanel','16 种组合，余 2 种');await seen('#iqPanel','TP3.1');
  assert.equal(await loc('#iqMap [data-pin]').count(),2);
  for(const width of [320,360,600,920,1260]){
   await fits(width);await id('iqPanel').scrollIntoViewIfNeeded();
   if(width===1260||width===360)await capture('twin-'+width);
  }
  await loc('#iqMap').locator('..').locator('summary').click();await id('iqMap').scrollIntoViewIfNeeded();await capture('twin-map');
  await iq('Skip');await seen('.iq-ends','TP4.1');await iq('Undo','node:SCL');await seen('.iq-ends','TP3.1');
  await iq('Read');await seen('#error','电压读数');await fill('iqMV',642);await iq('Read');await seen('.iq-match','RET_SCL');
  await iq('Other');await id('iqPoint').selectOption('node:SDA');await fill('iqOtherMV',642);await iq('Add');
  await seen('#iqPanel','没有相容组合');const conflict=await save('conflict');
  assert.equal(conflict.preflight.isolation.conflict.length,3);assert.equal(conflict.triage.measured,null);
  await capture('conflict');await iq('Undo','node:SDA');await seen('.iq-match','RET_SCL');
  await iq('Undo','node:SCL');await fill('iqMV',3297);await iq('Read');await seen('.iq-match','RET_SDA');
  const alternate=async()=>{await iq('Alternate');await iq('Exercise')};
  await alternate();await seen('#iqPanel','5 种组合，余 4 种');await seen('#iqPanel','JP1.1');
  await id('iqPanel').scrollIntoViewIfNeeded();await capture('unknown');
  await fill('iqMV',2559.3);await iq('Read');await seen('.iq-match','38.407 kΩ');await seen('.iq-inverse','R4.1');
  await iq('Undo','node:RET_SCL');await iq('Total');await fill('iqI',91.61);await iq('Filter');
  await fill('iqMV',2559.34);await iq('Read');await seen('.iq-match','单点推测');
  await iq('Other','drop:R4');await fill('iqOtherMV',129.72);await iq('Add');await seen('.iq-split','4 种组合，余 2 种');
  await seen('.iq-split','JP2.1');await loc('.iq-split').scrollIntoViewIfNeeded();
  for(const w of [320,360,768,1260]){await fits(w);if(w===360||w===1260)await capture('split-'+w)}
  await fill('iqMV',3135.41);await iq('Read');await seen('.iq-split','213.93 kΩ');await seen('.iq-split','38.41 kΩ');
  const split=await save('two-independent');assert.equal(split.preflight.isolation.split.remaining.length,1);
  assert.equal(split.triage.measured,null);assert.equal(split.settings.isolation.origin,'scenario');
  split.preflight.isolation.split.remaining=[];await p.reload();await load(split);await seen('.iq-split','226.26 kΩ');await capture('split-end');
  await alternate();await seen('#iqPanel','16 种组合，余 2 种');
  await iq('Boundary');await iq('Scan');await id('iqModel').selectOption('single');
  await id('iqOrigin').selectOption('plan');await id('iqReplace').check();await iq('Begin');
  await seen('.iq-inverse','可检出阻值');await iq('Sim');
  await iq('Total');await fill('iqI',10);await fill('iqE',1);await fill('iqMin',0);await fill('iqMax',2);await iq('Filter');
  await seen('#iqPanel','可选补测');await iq('Skip', (await loc('[data-act="plIsoSkip"]').first().getAttribute('data-key')));
  await go('keys');await seen('#iqPanel','8 种组合，余 8 种');await seen('.iq-hero','KEY_ADC');
  assert.equal(await loc('.iq-band').count(),8);await id('iqPanel').scrollIntoViewIfNeeded();await capture('keys');
  await iq('Sim');await fill('iqMV',1200);await iq('Read');await seen('.iq-match','K_C 理想低态');
  await iq('Boundary');await iq('Scan');await iq('Begin');await seen('#derror','清空本轮');await act('close');
  await iq('Clear');await iq('Reset');await seen('#iqPanel','选择测点');
  await id('load').setInputFiles(path.resolve('examples/twin/SQ02.enet'));await seen('#title','SQ02.enet');
  await iq('Boundary');await id('iqFrom').selectOption('DUT');await id('iqRef').selectOption('GND');
  await iq('Scan');await id('iqOrigin').selectOption('entered');await fill('iq_sourceV',3.3);
  for(const w of [320,390,768,1320])await fits(w);
  await capture('setup');await iq('Begin');await seen('#derror','手录需要确认');
  await id('iqOK').check();await iq('Begin');await seen('#iqPanel','手录读数');
  await iq('Total');await fill('iqI',302);await fill('iqE',2);await iq('Filter');await seen('#derror','其余电流');
  await fill('iqMin',0);await fill('iqMax',4);await iq('Filter');await seen('#iqPanel','余 2 种');
  await fill('iqMV',642);await iq('Read');await seen('.iq-match','RET_SCL');
  const v=await save('manual-ui-test');
  assert.equal(v.settings.isolation.origin,'entered');assert.equal(v.triage.measured,null);
  v.preflight.isolation.remaining[0].label='precomputed-invalid';await p.reload();await load(v);await seen('.iq-match','RET_SCL');
  assert.doesNotMatch(await loc('#iqPanel').innerText(),/precomputed-invalid/);
  const stale=structuredClone(v);stale.settings.isolation.meterMOhm=1;await load(stale);await seen('#error','binding');await seen('.iq-match','RET_SCL');
  await iq('Undo','node:SCL');await loc('.iq-ends [data-act="pfLocate"]').first().click();await seen('.pf-head','TP3.1');
  await act('tab','plan');await iq('Boundary');await iq('Scan');await id('iqOrigin').selectOption('plan');
  await fill('iqR0_0',40000);await id('iqReplace').check();await iq('Begin');await seen('#iqPanel','24 种组合');
  const verify=await save('rewritten');assert.equal(verify.preflight.isolation.history.length,0);assert.equal(verify.settings.isolation.binding,undefined);
  const raw=JSON.parse(fs.readFileSync('examples/keys/SenseQ.enet'));
  for(const part of Object.values(raw.components))for(const pin of Object.values(part.pinInfoMap))if(pin.net==='KEY_ADC')pin.net='<img src=x onerror=alert(1)>';
  await id('load').setInputFiles({name:'escaped.enet',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(raw))});
  await seen('#title','escaped.enet');await iq('Boundary');await id('iqFrom').selectOption('VS');await iq('Scan');
  await fill('iq_sourceV',3.3);await iq('Begin');await seen('#iqPanel','<img src=x');
  assert.equal(await loc('img[src=x]').count(),0);await fits(320);assert.deepEqual(errors,[]);assert.deepEqual(remote,[]);
  console.log('PASS · planning, probe markers, inverse and double-load challenge, optional probes, conflict, restore, manual-mode software test, reference lookup, state reset, escaping, 8 viewports and offline operation.');
 }catch(e){
  await p.screenshot({path:path.join(dir,'failure.png')});console.error('UI',errors,await p.locator('#error,#derror').allTextContents());throw e;
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
