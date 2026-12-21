'use strict';
const path=require('node:path'),fs=require('node:fs'),assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url'),{chromium}=require('playwright');
async function main(file){
 const browser=await chromium.launch({headless:true,...(process.env.PWBIN?{executablePath:process.env.PWBIN}:{})});
 try{
  const ctx=await browser.newContext({offline:true,acceptDownloads:true,viewport:{width:1390,height:910}});
  const net=[],errors=[];
  ctx.on('page',p=>p.on('pageerror',e=>errors.push(e.message)));
  ctx.on('request',q=>{if(/^https?:/i.test(q.url()))net.push(q.url())});
  const p=await ctx.newPage(),el=k=>p.locator(k),txt=k=>el(k).innerText(),click=k=>el('[data-act="'+k+'"]').first().click();
  const put=(k,x)=>p.fill('#'+k,String(x)),apply=()=>p.click('#apply');
  const choose=id=>p.selectOption('#case',id);
  const download=async key=>{
   const [f]=await Promise.all([p.waitForEvent('download'),click(key)]);
   return fs.readFileSync(await f.path(),'utf8').replace(/^\uFEFF/,'');
  };
  const restore=o=>p.setInputFiles('#restore',{name:'rec.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(o))});
  const fill=async o=>{for(const [k,v] of Object.entries(o))await put(k,v)};
  const sample={abaBefore:650,abaDuring:942.4,abaAfter:650.6,abaError:1,abaDrift:2};
  const fileOpts={abaTrim:2,abaGap:1.2,abaSpan:.8,abaError:1,abaDrift:2};
  const csv=fs.readFileSync(path.join(__dirname,'examples/assembly/background.csv'),'utf8');
  const importCSV=async text=>{
   await p.setInputFiles('#abaFile',{name:'meter.csv',mimeType:'text/csv',buffer:Buffer.from(text)});
   await el('#abaFileInfo').filter({hasText:'已读取'}).waitFor();
  };
  p.setDefaultTimeout(6500);
  await p.goto(pathToFileURL(path.resolve(file)).href);
  await choose('twin');
  assert.match(await txt('#summary'),/相容解释\s+3 种/);assert.match(await txt('#action'),/JP1/);
  assert.equal(await el('#map .switchFocus').count(),1);assert.equal(await el('#map .mark').count(),0);
  await click('compare');await click('demo-busy');assert.match(await txt('#derr'),/D1.*U1\.5.*SDA.*12 ms/);
  assert(await el('#abaPreview').isHidden());assert.match(await txt('#abaChart'),/12 ms/);
  assert(await el('#derr').evaluate(x=>x.getBoundingClientRect().bottom<=innerHeight));
  await apply();assert.match(await txt('#derr'),/提取/);
  await click('demo-guard');assert.match(await txt('#abaPreview'),/U1\.5.*630/);
  assert.equal(await el('#abaChart svg').count(),1);assert.match(await txt('#abaChart'),/D1/);
  await el('.guard-pin').fill('JP1.1');await click('preview-aba');assert.match(await txt('#derr'),/独立/);
  await el('.guard-pin').fill('U1.5');await click('preview-aba');await apply();
  assert.match(await txt('#verdict'),/R2 ↔ R3/);
  const safe=JSON.parse(await download('export'));assert.equal(safe.config.comparisons[0].capture.guardPins[0].net,'SDA');
  await click('undo');
  await click('compare');await click('demo-busy');await click('drop-guard');await click('preview-aba');await apply();
  assert.match(await txt('#verdict'),/先核对 D1/);assert(await el('#wanted').isHidden());
  await click('undo');
  await click('compare');await click('demo-aba');await put('abaAfter',664);await apply();
  assert.match(await txt('#derr'),/恢复 A/);assert.match(await txt('#verdict'),/3 种/);
  await put('abaAfter',650.6);await apply();assert.match(await txt('#verdict'),/R2 ↔ R3/);
  assert.match(await txt('#deltaSummary'),/292\.1 µA/);assert.match(await txt('#deltaSummary'),/218\.418/);
  await click('vary');await click('try-bound');assert.equal(await el('#driftTrial').inputValue(),'220');await apply();
  assert.match(await txt('#verdict'),/2 种/);assert.match(await txt('#deltaSummary'),/3 → 2/);
  await click('undo');assert.match(await txt('#deltaSummary'),/3 → 1/);
  await click('undo');assert.match(await txt('#verdict'),/3 种/);assert(await el('#deltaSummary').isHidden());
  await click('compare');await click('demo-aba');await put('abaDuring',721);await apply();
  assert.match(await txt('#verdict'),/R3.*kΩ/);
  await el('.delta-log [data-act=remove]').click();assert(await el('#deltaSummary').isHidden());
  await choose('start');await choose('twin');await click('compare');await click('demo-trace');
  assert.match(await txt('#abaPreview'),/合成波形/);
  await put('abaGap',.5);await apply();assert.match(await txt('#derr'),/提取/);
  await click('preview-aba');assert.match(await txt('#derr'),/间隔超限/);
  await put('abaGap',1.2);await click('preview-aba');await apply();assert.match(await txt('#verdict'),/R2 ↔ R3/);
  const rec=JSON.parse(await download('export')),report=await download('report');
  assert(rec.config.comparisons[0].capture.synthetic);
  assert(!JSON.stringify(rec).includes('time_ms,current_uA'));assert.match(report,/合成波形/);
  await click('undo');await restore(rec);await el('#deltaSummary').filter({hasText:'292.1'}).waitFor();
  assert.match(await txt('#verdict'),/R2 ↔ R3/);
  const bad=structuredClone(rec);bad.config.comparisons[0].capture.synthetic=false;
  await restore(bad);await el('#warning').filter({hasText:'采样摘要已变化'}).waitFor();
  await click('reset');
  await choose('start');await choose('twin');
  await click('compare');await p.selectOption('#abaMode','csv');await importCSV(csv);
  await fill(fileOpts);await click('preview-aba');
  await el('[name=reverse]').check();assert(await el('#abaPreview').isHidden());
  await el('[name=reverse]').uncheck();await click('preview-aba');await apply();
  assert.match(await txt('#deltaSummary'),/合成 CSV/);
  await click('undo');await click('entered');await el('[name=confirm]').check();await el('[name=passive]').check();await apply();
  assert.match(await txt('#summary'),/手录/);
  await click('compare');assert.equal(await el('[data-act=demo-trace]').count(),0);
  await p.selectOption('#abaMode','csv');await fill(fileOpts);await importCSV(csv);await click('preview-aba');
  assert.match(await txt('#derr'),/合成/);
  await p.selectOption('#abaMode','manual');await fill(sample);await apply();assert.match(await txt('#derr'),/手录/);
  await el('[name=abaConfirmed]').check();await apply();assert(await el('#deltaSummary').isVisible());
  assert.equal(await el('[data-act=vary]').count(),0);
  const hand=JSON.parse(await download('export'));assert(hand.config.comparisons[0].confirmed);assert(!hand.config.comparisons[0].capture);
  await click('reset');await apply();assert(await el('#deltaSummary').isHidden());
  await restore(hand);await el('#deltaSummary').filter({hasText:'292.1'}).waitFor();
  await p.reload();
  for(const w of [320,360,390,520,768,820,900,1200,1420]){
   const size=async phase=>{
    const m=await p.evaluate(()=>{
     const d=document.getElementById('dialog');return [document.documentElement.scrollWidth-innerWidth,d.open?d.scrollWidth-d.clientWidth:0];
    });
    assert(m[0]<=1&&m[1]<=1,'horizontal overflow '+w+' '+phase+' '+m);
   };
   await p.setViewportSize({width:w,height:790});
   await choose('twin');await size('before');await click('compare');await click('demo-aba');await size('manual');
   await click('demo-busy');await size('guard failure');await click('demo-guard');await size('guard');
   await click('demo-trace');await size('csv');await apply();await size('result');
   await el('#deltaSummary summary').click();await size('details');
   await choose('background');await size('example');
  }
  assert.deepEqual(net,[]);assert.deepEqual(errors,[]);
  console.log('PASS A/B/A · D0 file, synthetic interlock, hand confirmation, drift trial, summary tampering, removal, undo, restore, offline, 9 viewports');
 }finally{await browser.close()}
}
main(process.argv[2]||'offline/Assembly.html').catch(e=>{console.error(e);process.exitCode=1});
