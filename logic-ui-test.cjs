'use strict';
const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{pathToFileURL}=require('node:url');
(async()=>{
 const browser=await chromium.launch({headless:true,...(process.env.PWBIN?{executablePath:process.env.PWBIN}:{})});
 const dest=fs.mkdtempSync(path.join((fs.mkdirSync('build',{recursive:true}),path.resolve('build')),'sync-ui-'));
 try{
  console.log(path.basename(dest));
  const w=await browser.newPage({viewport:{width:1430,height:1000},acceptDownloads:true});
  w.setDefaultTimeout(6200);const issues=[];
  w.on('pageerror',e=>issues.push(e.message));w.on('request',r=>{if(/^https?:/i.test(r.url()))issues.push('http')});
  const el=k=>w.locator('#'+k),act=x=>w.locator('[data-act="'+x+'"]:visible').first().click(),wave=()=>w.locator('#tabs [data-key=wave]').click();
  const main=()=>el('main').innerText();
  const check=async()=>{
   for(const k of ['error','derror'])assert(!await el(k).isVisible(),await el(k).innerText());
   assert(await w.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
   assert.deepEqual(issues,[]);
  };
  async function save(action,name){
   const wait=w.waitForEvent('download');await act(action);const f=await wait,file=path.join(dest,name);
   await f.saveAs(file);return fs.readFileSync(file,'utf8');
  }
  const shot=async (k,name)=>{
   await el(k).evaluate(x=>x.scrollIntoView({block:'center',behavior:'instant'}));
   await w.screenshot({path:path.join(dest,name+'.png')});
  };
  await w.goto(pathToFileURL(path.resolve(process.argv[2]||'offline/SenseQ.html')).href);
  await w.locator('#scenes [data-key="sync"]').click();await check();
  assert.match(await main(),/追查控制窗口外的 19.9341/);
  await w.screenshot({path:path.join(dest,'first.png')});
  await wave();await check();
  for(const wide of [1430,812,360]){
   await w.setViewportSize({width:wide,height:944});await check();
   assert.match(await el('sqSync').innerText(),/285.42 µA/);
   assert.match(await el('sqSync').innerText(),/0.634095/);
   await shot('sqSync','sync'+wide);
  }
  await w.setViewportSize({width:1380,height:953});await act('wavePins');await el('sqLogicPins').waitFor();await check();
  const names=await w.locator('#sqLogicPins [data-pin]').evaluateAll(ns=>ns.map(t=>t.dataset.pin));
  for(const name of ['Q1.1','Q1.3','R6.1','JP1.2'])assert(names.includes(name));
  await shot('sqLogicPins','pins');await act('close');
  await act('waveOutside');await check();assert.match(await el('burstZoom').innerText(),/0.634095/);await act('close');
  const gates=await save('waveGates','gates.csv');assert.equal(gates.trim().split('\n').length,13);
  assert(gates.includes('synthetic,D0,low,1,550,657'));
  const rec=JSON.parse(await save('export','sync.json'));
  assert(rec.session.log.sync&&!rec.session.log.series&&rec.triage.simulation);
  const open=async()=>el('sqPinD0').evaluate(e=>e.closest('details').open=true);
  await open();await el('sqPinD1').fill('Q1.1');await act('waveWire');
  assert.match(await el('error').innerText(),/同一电气网络/);await el('sqPinD1').fill('');await el('sqGuardUS').fill('0');await act('waveWire');
  await check();assert.match(await el('sqSync').innerText(),/290.86 µA/);
  await open();await el('sqGuardUS').fill('5000000');await act('waveWire');await check();
  assert.match(await el('sqSync').innerText(),/复核同步通道/);
  await act('waveUnwire');await check();assert(!await el('sqSync').count());
  await el('load').setInputFiles(path.join(dest,'sync.json'));await el('sqSync').waitFor();
  await check();assert.match(await el('sqSync').innerText(),/19.9341/);assert(!await el('sqPinD0').count());
  // Exercise real file admission without pretending the uploaded signal
  // belongs to a physical SQ03. All generated rows below are test inputs.
  const whole=['time_us,current_uA,D0,D1'];
  for(let i=0;i<=112000;i++){
   const on=i%10000>=3000&&i%10000<3250;
   whole.push([i*10,on?7010:i%10000>=4800&&i%10000<4850?2210:10,on?0:1,on?1:0].join(','));
  }
  const content=Buffer.from(whole.join('\n'));assert(content.length>1048576);
  await el('logFile').setInputFiles({name:'scope.csv',mimeType:'text/csv',buffer:content});
  await el('sqWiring').waitFor();await el('sqPinD0').fill('JP1.2');await el('sqPolD0').selectOption('low');
  await act('waveWire');assert.match(await el('error').innerText(),/确认/);
  await el('sqWiring').check();await act('waveWire');await el('sqSync').waitFor();await check();
  assert.match(await el('sqSync').innerText(),/10.8036/);
  await el('plFrom').evaluate(e=>e.closest('details').open=true);
  await el('plFrom').fill('0.21');await el('plTo').fill('0.61');await act('plRange');await check();
  assert.match(await el('sqSync').innerText(),/11 µA/);
  const restored=JSON.parse(await save('export','clipped.json'));assert.equal(restored.session.log.sync.stats.channels[0].count,4);
  assert(!restored.session.log.series&&restored.session.log.window.from===.21);
  const clipped=await save('waveGates','clipped.csv');assert.equal(clipped.trim().split('\n').length,5);
  assert(Math.abs(Number(clipped.split('\n')[1].split(',')[6])-.23)<1e-9);
  restored.session.log.sync.mapping[0].net='DUT';
  await el('load').setInputFiles({name:'bad.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(restored))});
  await el('error').waitFor();assert.match(await el('error').innerText(),/不一致/);
  assert.deepEqual(issues,[]);
  console.log('PASS · digital log worker, original pin map, guards, zoom, clipping, saved mapping validation, 3 widths and offline.');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
