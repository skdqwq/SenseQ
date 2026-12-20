'use strict';
const path=require('node:path'),fs=require('node:fs'),assert=require('node:assert/strict'),{pathToFileURL}=require('node:url'),{chromium}=require('playwright');
const dir=fs.mkdtempSync(path.join((fs.mkdirSync('build',{recursive:true}),path.resolve('build')),'led-ui-'));
(async()=>{
 const browser=await chromium.launch({headless:true,...(process.env.PWBIN?{executablePath:process.env.PWBIN}:{})});
 try{
  const p=await browser.newPage({viewport:{width:1320,height:970},acceptDownloads:true,locale:'zh-CN',reducedMotion:'reduce'});
  const errors=[],remote=[];
  p.on('pageerror',e=>errors.push(e.message));
  p.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
  p.on('request',r=>{if(/^https?:/i.test(r.url()))remote.push(r.url())});
  p.setDefaultTimeout(4400);
  const loc=t=>p.locator(t),id=t=>loc('#'+t),act=(a,k)=>loc('[data-act="'+a+'"]'+(k===undefined?'':'[data-key="'+k+'"]')).first().click();
  const fill=(k,v)=>id(k).fill(String(v)),seen=(q,v)=>loc(q).filter({hasText:v}).first().waitFor();
  const capture=async(name)=>{
   await p.evaluate(async()=>{await document.fonts.ready;await new Promise(ok=>requestAnimationFrame(()=>requestAnimationFrame(ok)))});
   await p.screenshot({path:path.join(dir,name+'.png'),animations:'disabled',caret:'hide',style:'#toast{visibility:hidden!important}'});
  };
  const save=async(name)=>{
   const [d]=await Promise.all([p.waitForEvent('download'),act('export')]);const f=path.join(dir,name+'.json');
   await d.saveAs(f);return JSON.parse(fs.readFileSync(f,'utf8'));
  };
  const fits=async w=>{
   await p.setViewportSize({width:w,height:920});
   const bad=await p.evaluate(()=>[document.documentElement,...document.querySelectorAll('dialog[open],.il-row,#ilBox,#ilPreview,.il-res,.il-edges')].filter(e=>e.clientWidth&&e.scrollWidth>e.clientWidth+1).map(e=>[e.tagName,e.className,e.scrollWidth,e.clientWidth]));
   assert.deepEqual(bad,[],'overflow at '+w+' '+JSON.stringify(bad));
  };
  const url=pathToFileURL(path.resolve(process.argv[2]||'offline/SenseQ.html')).href;
  await p.goto(url);await act('go','rails');await seen('.il-names','3.3 V 标注');
  await seen('.il-common','R70');assert.equal(await loc('.il-net').count(),2);
  for(const w of [320,360,740,1280]){
   await fits(w);if(w===1280){await loc('.il-names').first().scrollIntoViewIfNeeded();await capture('rail-pair')}
   await act('plLedRailOpen','0');assert.equal(await loc('#ilMap [data-pin]').count(),3);
   assert.equal(await loc('#ilMap [data-pin="U72.3"]').count(),1);
   await act('plLedRailTab','0/1');assert.equal(await loc('#ilMap [data-pin="U71.3"]').count(),1);
   assert.equal(await loc('#ilMap [data-pin="U72.3"]').count(),0);await fits(w);
   await act('plLedRailTab','0/2');assert.equal(await loc('#ilMap [data-pin]').count(),4);
   assert.equal(await loc('#ilMap [data-pin="R70.1"]').count(),1);await fits(w);
   if(w===1280||w===360)await capture('rail-input-'+w);
   await act('close');
  }
  await act('pfLocate','U71.3');await seen('.pf-head','U71.3');
  await p.reload();await act('go','indicators');await seen('#main','4 条支路 / 3 组');
  assert.equal(await loc('.il-row').count(),3);
  assert.match(await loc('.il-list').innerText(),/100\.843 至 149\.645/);
  await act('plLedOpen','1');await seen('#ilPreview','8.019%');
  await id('ilMap').locator('..').locator('summary').click();assert.equal(await loc('#ilMap [data-pin]').count(),8);
  await act('plLedZoom','R63.2');assert.equal(await loc('#ilMap [data-pin]').count(),1);
  await act('plLedZoom','');assert.equal(await loc('#ilMap [data-pin]').count(),8);
  await capture('native');
  await id('ilMap').locator('..').locator('summary').click();
  for(const w of [320,360,412,520,620,740,920,1080,1280]){
   await fits(w);if(w===360||w===1280){await id('ilPreview').scrollIntoViewIfNeeded();await capture('limit-'+w)}
  }
  await fill('ilDuty',8);await seen('#ilPreview','不超过所填上限');
  await fill('ilTolerance',0);assert(await id('ilSave').isDisabled());await seen('#ilPreview','标注公差');
  await fill('ilTolerance',1);await fill('driveMaxV',2);assert(await id('ilSave').isDisabled());
  await fill('driveMaxV',3.3);await fill('ilDuty',12);await seen('#ilPreview','超出本组上限');await act('plLedSave');
  const a=await save('forward');assert.equal(a.triage.measured,null);
  assert.equal(a.preflight.indicators.groups[1].result.dutyPct,12);
  await act('plLedOpen','1');await id('ilMode').selectOption('drop');assert(await id('ilSave').isDisabled());
  for(const [k,n]of Object.entries({ilMV0:900,ilMV1:1350,ilError:3}))await fill(k,n);
  await seen('#ilPreview','电阻压降试算');
  await id('ilMode').selectOption('entered');
  assert.equal(await id('ilMV0').inputValue(),'');assert.equal(await id('ilMV1').inputValue(),'');
  for(const [k,n]of Object.entries({ilMV0:900,ilMV1:1350,ilError:3}))await fill(k,n);
  assert(await id('ilSave').isDisabled());await id('ilSync').check();assert(await id('ilSave').isEnabled());
  await fill('ilError',2);assert(!await id('ilSync').isChecked());assert(await id('ilSave').isDisabled());
  await id('ilSync').check();await seen('#ilPreview','手录电阻压降折算');
  await fits(360);await fits(1320);await act('plLedSave');const b=await save('measured');
  assert.equal(b.preflight.indicators.groups[1].result.origin,'entered');assert.equal(b.triage.measured,null);
  b.preflight.indicators.groups[1].result.average.hi=99999;
  const restore=async x=>id('load').setInputFiles({name:'lamps.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(x))});
  await p.reload();await restore(b);await seen('.il-list','手录电阻压降折算');
  assert.doesNotMatch(await loc('.il-list').innerText(),/99999/);
  const bad=structuredClone(b);bad.settings.indicatorPlans.find(q=>q.method==='drop'&&q.from==='STATUS_A').readings[0].ohm=600;
  await restore(bad);await seen('#error','不匹配');await seen('.il-list','手录电阻压降折算');
  await act('plLedOpen','1');await act('plLedClear');const z=await save('cleared');
  assert.equal(z.settings.indicatorPlans.length,1);assert(!z.preflight.indicators.groups[1].result);
  await id('load').setInputFiles(path.resolve('examples/indicators/SenseQ.enet'));
  await seen('#title','SenseQ.enet');await loc('.il-list .tag').filter({hasText:'未填状态'}).nth(2).waitFor();
  assert.equal(await loc('.il-list .tag').filter({hasText:'未填状态'}).count(),3);
  await act('plLedOpen','0');assert.equal(await id('ilDuty').inputValue(),'');assert(await id('ilSave').isDisabled());
  assert.equal(await id('ilMap').count(),0);
  for(const [k,n]of Object.entries({ilDuty:100,driveMinV:3.3,driveMaxV:3.3,vfMinV:1.8,vfMaxV:2.2}))await fill(k,n);
  await seen('#ilPreview','正向压降试算');await act('plLedSave');
  await loc('.il-list [data-act="pfLocate"][data-key="R61.1"]').click();await seen('.pf-head','R61.1');
  const raw=JSON.parse(fs.readFileSync(path.resolve('examples/indicators/SenseQ.enet'),'utf8'));
  for(const part of Object.values(raw.components))for(const pin of Object.values(part.pinInfoMap))if(pin.net==='STATUS_A')pin.net='<img src=x onerror=alert(1)>';
  await id('load').setInputFiles({name:'escaped.enet',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(raw))});
  await seen('.il-list','<img src=x');await act('plLedOpen','1');assert.equal(await loc('img[src=x]').count(),0);
  await fits(320);assert.deepEqual(errors,[]);assert.deepEqual(remote,[]);
  console.log('PASS · 9 widths, group limits, original page markers, evidence changes, restore, invalid readings and offline pin lookup.',dir);
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
