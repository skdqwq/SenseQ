'use strict';
const fs=require('node:fs'),path=require('node:path'),{pathToFileURL}=require('node:url'),assert=require('node:assert/strict');
const {chromium}=require('playwright');
const source=(...a)=>path.resolve(__dirname,'examples',...a);
async function main(page,previous){
 const browser=await chromium.launch({headless:true,...(process.env.PWBIN?{executablePath:process.env.PWBIN}:{})});
 try{
  const p=await browser.newPage({viewport:{width:1380,height:970},acceptDownloads:true,offline:true});p.setDefaultTimeout(5200);
  const errors=[],web=[];
  p.on('pageerror',e=>errors.push(e.message));p.on('request',r=>{if(/^https?:/.test(r.url()))web.push(r.url())});
  const el=s=>p.locator(s),go=file=>p.goto(pathToFileURL(path.resolve(file)).href);
  const by=s=>el('[data-act="'+s+'"]:visible').first(),click=act=>by(act).click(),fill=(id,n)=>p.fill('#'+id,String(n));
  const txt=id=>el('#'+id).innerText(),has=(id,text)=>el('#'+id).filter({hasText:text}).waitFor();
  const size=width=>p.setViewportSize({width,height:912});
  const upload=f=>el('#load').setInputFiles(f);
  const restore=json=>upload({name:'saved.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(json))});
  const exportText=async key=>{
   const [f]=await Promise.all([p.waitForEvent('download'),click(key)]);
   return fs.readFileSync(await f.path(),'utf8').replace(/^\uFEFF/,'');
  };
  const saved=async()=>JSON.parse(await exportText('export'));
  const layout=async()=>{
   const d=await p.evaluate(()=>{const panel=document.querySelector('#panel');return [document.documentElement.scrollWidth-innerWidth,panel.open?panel.scrollWidth-panel.clientWidth:0]});
   assert(d.every(n=>n<=1),JSON.stringify(d));
  };
  async function route(file,old=false){
   await go(file);
   await el('#projectDirectory').setInputFiles(source('power-off','SenseQ'));
   await has('title','8 个元件');
   const input=await saved();
   const actions=[];
   const press=async a=>{actions.push({button:a,text:await by(a).innerText()});await click(a)};
   const set=async (id,v)=>{actions.push({field:id,value:v});await fill(id,v)};
   if(old){
    await press('plMeter');await set('plBudget',100);await press('plSaveMeter');
    await press('plBattery');await set('sqBatV',4);await press('plBatCalc');
    assert.match(await txt('sqBatOut'),/133\.33 µA/);
   }else{
    await set('lfFastGoal',100);await set('lfFastV',4);await press('plLossFast');
    await has('lfReport','131.8481 µA');assert.match(await txt('lfReport'),/无法达到目标/);
   }
   return {raw:input.session.raw,version:input.buildVersion,fields:actions.filter(t=>t.field).length,presses:actions.filter(t=>t.button).length,actions};
  }
  const prior=previous?await route(previous,true):null,now=await route(page);
  if(prior){
   assert.deepEqual(prior.raw,now.raw);delete prior.raw;
   assert.equal(prior.version,'2.17.0');assert.equal(prior.presses,4);assert.equal(prior.fields,2);
  }
  delete now.raw;assert.equal(now.presses,1);assert.equal(now.fields,2);
  console.log('PASS replay on the same .eprj3',JSON.stringify([prior,now].filter(Boolean)));
  const first=await saved();assert.equal(first.preflight.lossFloor.state,'over');
  assert.equal(first.settings.lossFloor.source,'BT22');assert.equal(first.settings.budgetUA,100);
  const md=await exportText('plMarkdown');assert.match(md,/电阻损耗下限/);assert.match(md,/131\.8481/);
  await click('plLossOpen');await fill('lfI',70);await fill('lfGoal',140);
  assert.match(await txt('lfPreview'),/尚未将/);
  await el('#lfWhole').check();assert.match(await txt('lfPreview'),/先核对电流表/);
  await fill('lfI',75);assert.equal(await el('#lfWhole').isChecked(),false);
  await el('#lfWhole').check();await click('plLossSave');
  assert.match(await txt('main'),/低于损耗下限/);assert.doesNotMatch(await txt('main'),/本次读数已在目标内/);
  const conflict=await saved();assert(!conflict.triage.settled);assert.equal(conflict.triage.lossCheck.state,'conflict');
  await click('plMeter');await fill('plMeasured',180);await click('plSaveMeter');
  assert.equal((await saved()).triage.lossCheck.state,'unbound');
  // Check that numbers from an untrusted derived report cannot replace recomputation.
  conflict.preflight.lossFloor.floorUA=0;conflict.triage.lossCheck.state='open';
  await p.reload();await restore(conflict);await has('lfReport','先核对电流表');
  const again=await saved();assert(again.preflight.lossFloor.floorUA>131);assert.equal(again.triage.lossCheck.state,'conflict');
  await click('plLossOpen');await click('plLossClear');assert.equal((await saved()).settings.lossFloor,undefined);
  await upload(source('twin','SQ02.enet'));await has('title','SQ02.enet');
  await click('plLossOpen');assert.equal(await el('#lfFrom').inputValue(),'DUT');assert.equal(await el('#lfRef').inputValue(),'GND');
  await fill('lfGoal',150);await fill('lfV',3.3);await click('plLossSave');await has('lfReport','TP3.1');
  assert.match(await txt('lfReport'),/至少 1\.23508 V/);
  assert.match(await txt('lfReport'),/放宽为至少 1\.19186 V/);
  await click('plLossNext');assert.equal(await el('#lfPin0').inputValue(),'TP3.1');
  assert(await el('#lfFrom').getAttribute('readonly')!==null);
  await fill('lfValue0',.642);assert.match(await txt('lfPreview'),/241\.9465/);
  assert.match(await txt('lfPreview'),/R1、R2 的器件公差未识别/);
  assert.match(await txt('lfPreview'),/232\.7295 µA，仍超标/);
  await click('plLossAdd');await fill('lfPin1','U1.6');await fill('lfValue1',1);
  assert.match(await txt('lfPreview'),/同网引脚/);assert(await by('plLossSave').isDisabled());
  await fill('lfValue1',.642);assert.match(await txt('lfPreview'),/241\.9465/);
  await fill('lfPin1','JP1.1');await fill('lfValue1',0);
  assert.match(await txt('lfPreview'),/298\.2414/);assert.match(await txt('lfPreview'),/保留 TP3\.1/);
  assert.match(await txt('lfPreview'),/单独调整 R1 或 R3 无法达标/);
  assert.match(await txt('lfPreview'),/TP3\.1 0\.642 V ±2 mV/);
  await click('plLossSave');const q=await saved();
  assert.deepEqual(q.preflight.lossFloor.edits.excluded.map(t=>t.id),['R1','R3']);
  const note=await exportText('plMarkdown');
  assert.match(note,/暂不计 R3 的发热/);assert.match(note,/单独调整 R1 或 R3/);
  assert.equal(q.preflight.lossFloor.proof.length,3);assert.equal(q.preflight.lossFloor.paths.count,2);
  await click('plLossOpen');await by('plLossRemove').click();assert.match(await txt('lfPreview'),/298\.2414/);
  await fill('lfPin0','TP4.1');await fill('lfValue0',.642);await click('plLossAdd');await fill('lfPin1','TP3.1');await fill('lfValue1',.642);
  assert.match(await txt('lfPreview'),/至少需同时处理 2 组/);
  assert.match(await txt('lfPreview'),/即使全改为两倍/);
  for(const width of [320,375,650,710,920,1380]){await size(width);await layout()}
  await click('plLossSave');for(const width of [1380,820,375,320]){await size(width);await layout()}
  await size(1380);await el('#scenes [data-key="twin"]').click();await click('plLossDemo');
  assert.match(await txt('lfPreview'),/TP3\.1/);await click('plLossSave');
  assert.equal((await saved()).triage.measured,null);
  await upload(source('power-off','SenseQ.enet'));await has('title','SenseQ.enet');
  await fill('lfFastGoal',20);await click('plLossFast');assert.match(await txt('lfReport'),/高于 .* V/);
  const threshold=(await saved()).preflight.lossFloor;assert.equal(threshold.sourceV,null);assert(threshold.limitV<=.606001);
  await click('plLossOpen');await fill('lfV',.001);assert.match(await txt('lfPreview'),/正/);assert(await by('plLossSave').isDisabled());
  await fill('lfV',4);await fill('lfRef','UNKNOWN');assert(await by('plLossSave').isDisabled());
  await fill('lfRef','GND');await click('plLossSave');
  assert.deepEqual([errors,web],[[],[]]);
  console.log('PASS offline import, clicks, live recalculation, voltages, same-net deduplication, multi-path evidence, limits, editor, exports, restore and layout');
 }finally{await browser.close()}
}
main(process.argv[2]||'offline/SenseQ.html',process.argv[3]).catch(e=>{console.error(e);process.exitCode=1});
