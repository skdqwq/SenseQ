'use strict';
const {chromium}=require('playwright'),fs=require('node:fs'),assert=require('node:assert/strict'),path=require('node:path'),{pathToFileURL}=require('node:url');
(async()=>{
 const b=await chromium.launch({headless:true,...(process.env.PWBIN?{executablePath:process.env.PWBIN}:{})});
 try{
  const pg=await b.newPage({viewport:{width:1376,height:930},acceptDownloads:true});
  const errors=[],external=[];
  pg.setDefaultTimeout(4600);
  pg.on('pageerror',e=>{errors.push(e.message);console.error('ERROR',e.message)});
  pg.on('console',m=>{if(m.type()==='error')console.error(m.text().slice(0,120))});
  pg.on('request',req=>{if(req.url().startsWith('http'))external.push(req.url())});
  const out='build/';fs.mkdirSync(out,{recursive:true});
  const open=async file=>{await pg.goto(pathToFileURL(path.resolve(file)).href);await pg.waitForSelector('nav button.active')};
  const click=a=>pg.locator('[data-act="'+a+'"]:visible').first().click();
  const key=k=>pg.locator('[data-key="'+k+'"]');
  const text=()=>pg.locator('#result').innerText();
  const screen=async file=>pg.screenshot({path:out+file+'.png'});
  const fits=async()=>assert(await pg.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'页面出现横向溢出');
  await open(process.argv[2]||'build/SenseQ.html');await fits();
  await screen('home');assert((await text()).includes('4.389 V'));assert((await text()).includes('0.139 V'));
  await click('loc-path');await pg.locator('.sheet img').evaluate(img=>img.decode());await screen('sheet');await pg.locator('#close').click();
  await click('try');assert((await text()).includes('2 项需复核'));assert((await text()).includes('3.2945 V'));
  await click('nominal');assert((await text()).includes('6 项符合'));
  await key('vin').fill('');assert((await text()).includes('暂不能判断'));await click('reset');
  await click('compare');assert((await pg.locator('dialog').innerText()).includes('0.877 mA'));await pg.keyboard.press('Escape');
  await click('risk');await key('R:R1').fill('bad');assert((await text()).includes('供电条件不完整'));await click('reset');
  await click('modules');assert((await text()).includes('733.33 Ω'));await screen('boards');
  await click('one');assert((await text()).includes('1.32 mA'));await click('one-off');assert((await text()).includes('2.64 mA'));
  await key('enabled:2').check();assert((await text()).includes('3.95 mA'));await key('sink').fill('5');assert((await text()).includes('符合当前'));
  await click('bias');assert((await text()).includes('2.5 V'));await screen('bias');await click('at-nine');assert((await text()).includes('4.5 V'));await click('at-unknown');assert((await text()).includes('至少需 8 V'));await click('reset');
  await click('own');await pg.locator('#pick').setInputFiles('examples/risk/SenseQ.enet');await pg.waitForFunction(()=>document.getElementById('result')?.innerText.includes('电压未知'));
  await key('vin').fill('5');assert((await text()).includes('超过绝对上限'));
  for(const [k,v] of Object.entries({target:'3.3',tol:'5',cap:'100',vol:'0.4',sink:'3'}))await key(k).fill(v);await key('khz').selectOption('400');
  assert((await text()).includes('4 项需复核'));await screen('own');
  await key('rail2').selectOption('VIN5');await key('vin2').fill('1');assert(await pg.locator('#notice').isVisible());await key('rail2').selectOption('');
  const [dl]=await Promise.all([pg.waitForEvent('download'),click('export')]);await dl.saveAs(out+'check-report.json');
  const report=JSON.parse(fs.readFileSync(out+'check-report.json','utf8'));assert.equal(report.counts.danger,1);assert.equal(report.counts.risk,3);
  await pg.locator('#pick').setInputFiles({name:'broken.enet',mimeType:'application/json',buffer:Buffer.from('{')});await pg.waitForFunction(()=>document.getElementById('notice').innerText.includes('导入未完成'));
  await pg.locator('#pick').setInputFiles('examples/linked-nominal/SenseQ.enet');await pg.waitForFunction(()=>document.getElementById('result')?.innerText.includes('电压未知'));
  await click('sample');await click('manuals');
  const files=['tlv758p','bme280','tl072','slva689'].map(n=>'refs/'+n+'.pdf');
  if(files.every(f=>fs.existsSync(f))){
   await pg.locator('#pdfpick').setInputFiles(files);
   await pg.waitForFunction(()=>document.querySelector('#pdfstatus')?.textContent.includes('slva689.pdf')&&!document.querySelector('dialog [data-act=pdf]').disabled,null,{timeout:35000});
   console.log('PDF',await pg.locator('#pdfstatus').innerText());assert.equal(await pg.locator('.manual .ok').count(),4);
  }
  await pg.locator('#pdfpick').setInputFiles({name:'other.pdf',mimeType:'application/pdf',buffer:Buffer.from('xx')});await pg.waitForFunction(()=>document.querySelector('#pdfstatus')?.textContent.includes('未通过'));
  await pg.keyboard.press('Escape');
  await pg.pdf({path:out+'print.pdf',format:'A4',printBackground:true,margin:{top:'12mm',bottom:'14mm',left:'12mm',right:'12mm'}});
  for(const width of [390,320,750,850,1024]){
   await pg.setViewportSize({width,height:844});
   for(const t of ['sample','modules','bias','own']){await click(t);await fits();if(width===390)await screen(t+'-mobile')}
  }
  assert.deepEqual(errors,[]);assert.deepEqual(external,[]);console.log('PASS browser, local, interaction, export, print, phone / tablet / desktop');
 }finally{await b.close()}
})().catch(e=>{console.error(e.message,e.stack.slice(0,500));process.exitCode=1});
