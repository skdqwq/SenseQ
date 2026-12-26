'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),{pathToFileURL}=require('node:url');
const {chromium}=require('playwright');
const file=n=>path.resolve(__dirname,n),x=n=>file('examples/'+n),offline=n=>file('offline/'+n+'.html');
const widths=[320,360,390,430,660,800,820,920,1040,1280,1440];
async function main(){
 const browser=await chromium.launch({headless:true,...(process.env.PWBIN?{executablePath:process.env.PWBIN}:{})});
 try{
  const p=await browser.newPage({offline:true,acceptDownloads:true,viewport:{width:1370,height:910}});
  const errors=[],network=[];
  const watch=page=>{page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url())})};
  watch(p);p.setDefaultTimeout(5500);
  const go=n=>p.goto(pathToFileURL(offline(n)).href),sel=s=>p.locator(s),by=a=>sel('[data-act="'+a+'"]:visible').first(),click=id=>by(id).click();
  const cold=(key,id)=>sel('[data-cold="'+key+'"]'+(id?'[data-id="'+id+'"]':'')).first().click();
  const fill=(id,v)=>p.fill('#'+id,String(v)),text=id=>sel('#'+id).innerText(),has=(id,v)=>sel('#'+id).filter({hasText:v}).waitFor();
  const upload=f=>sel('#load').setInputFiles(f),json=v=>({name:'test.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(v))});
  const download=async fn=>{
    const [dl]=await Promise.all([p.waitForEvent('download'),fn()]);
    return fs.readFileSync(await dl.path(),'utf8').replace(/^\uFEFF/,'');
  };
  const restore=async obj=>upload(json(obj));
  async function fits(stage){
    for(const width of widths){
      await p.setViewportSize({width,height:880});
      const errors=await p.evaluate(()=>{
        const out=[];
        for(const e of document.querySelectorAll('html,.sq-lead,.sq-contacts,.sq-wave,.sq-entry,#panel[open],#fcHistory,.fc-pair,#fcForm,#firstBoard nav,.fc-table button,.sq-port')){
          if(e.clientWidth&&e.scrollWidth>e.clientWidth+2)out.push([e.tagName,e.id,e.className,e.scrollWidth,e.clientWidth]);
        }return out;
      });
      assert.deepEqual(errors,[],stage+' @'+width+': '+JSON.stringify(errors));
    }
  }
  await go('SenseQ');await upload(x('sync/SQ03.enet'));await has('main','J2 下游');
  assert.match(await text('main'),/U1\.8/);await fits('meter');
  await click('plMeter');assert.equal(await p.inputValue('#plSupply'),'');
  await p.selectOption('#plSupply','DUT');
  assert.match(await text('plPortHelp'),/TP1.1 对 TP2.1/);
  await fill('plMeasured','320.79uA');await fill('plBudget','20');await click('plSaveMeter');
  assert(await sel('#panel').isVisible());assert.equal(await p.inputValue('#plMeasured'),'320.79uA');
  await fill('plPortV','3300mV');await click('plSaveMeter');await has('main','对照 GATE');
  assert.match(await text('main'),/JP1\.2/);
  await click('plPath');await sel('#plScopeFile').setInputFiles({name:'no-units.csv',mimeType:'text/csv',buffer:Buffer.from('Time,CH1,CH2\n0,3,0\n1,0,3\n2,0,3')});
  await has('plScopeResult','单位');await click('plPathSave');assert(await sel('#panel').isVisible());
  await sel('#plScopeFile').setInputFiles(x('sync/dual-synthetic.csv'));await has('plScopeResult','318 µA');
  assert(await p.isDisabled('#plPathDemo'));assert(await p.isChecked('#plPathDemo'));
  await p.check('#plPathRep');await p.selectOption('#plScopeChannel','CH2');assert(!await p.isChecked('#plPathRep'));
  assert.match(await text('plScopeWires'),/CH2 接 JP1.2/);assert(!/318 µA/.test(await text('plScopeResult')));
  await p.selectOption('#plScopeChannel','CH1');await p.selectOption('#plGatePoint','R5.2');
  await has('plScopeWires','CH1 接 R5.2');await fits('scope preview');
  await click('plPathSave');await has('main','318 µA');assert.match(await text('main'),/演练读数/);
  const saved=JSON.parse(await download(()=>click('export')));
  assert(saved.triage.simulation);assert.equal(saved.triage.measured,null);assert.equal(saved.session.book.records[0].origin,'simulation');
  assert(!JSON.stringify(saved).includes('dual-synthetic.csv'));
  assert.match(await download(()=>click('plMarkdown')),/CH1 控制端 R5\.2/);
  await go('SenseQ');await restore(saved);await has('main','318 µA');await sel('.sq-lead .sq-wave').waitFor();assert.match(await sel('.sq-wave').first().innerText(),/R5\.2/);await fits('readback');
  await click('plLive');await has('main','320.79');assert.equal(await sel('.sq-lead .sq-wave').count(),0);
  await click('plMeter');await p.selectOption('#plInstrument','dmm');await click('plSaveMeter');
  await click('plPath');assert.equal(await p.inputValue('#plPathType'),'dmm');
  await fill('plPathV','310 mV');await fill('plPathErr','2 mV');await p.check('#plPathRep');await click('plPathSave');await has('main','310 µA');
  const logged=JSON.parse(await download(()=>click('export')));
  assert(!logged.triage.simulation);assert.equal(logged.triage.history.filter(t=>t.active).length,1);
  assert.equal(logged.triage.latest,null);assert.equal(logged.session.book.records.at(-1).u0,.31);
  await click('plMeter');await p.selectOption('#plSupply','VIN');await click('plSaveMeter');
  assert(await sel('#panel').isVisible());assert(!await sel('#plPortGuard').isHidden());
  await fill('plMeasured','');await fill('plPortV','3.3 V');await click('plSaveMeter');
  const other=JSON.parse(await download(()=>click('export')));
  assert.equal(other.settings.meterNet,'VIN');assert(!other.triage.history.some(t=>t.active));
  console.log('PASS 共享时基、调换通道、错误提示、演练隔离、导出恢复和更换接表处');
  await go('SenseQ');await sel('#scenes [data-key="sync"]').click();
  const syncTrial=JSON.parse(await download(()=>click('export')));
  const standalone={...saved};standalone.session.benchMap=require('./validation/assembly-pads.json').boards[2].pcb;
  await restore(standalone);await click('plLayout');await p.click('#plPads [data-show="2"]');
  await has('plPadText','R5.2 GATE');
  assert.equal(await sel('#plPadCanvas .pad').count(),42);
  await p.click('#plFlipPad');await has('plPadText','左右镜像');
  // Three of 42 pads belong to the top-side SOT-23 and are hidden on the back.
  assert.equal(await sel('#plPadCanvas .pad').count(),39);
  assert.equal(await sel('#plPadCanvas .mark').count(),2);await fits('pads');await p.keyboard.press('Escape');
  assert(syncTrial.session);
  await go('SenseQ');await upload(x('assembly/SQ01.enet'));await has('main','断电查装配');await click('firstCheck');
  const [opened]=await Promise.all([p.waitForEvent('popup'),p.click('#benchOpen')]);watch(opened);
  await opened.waitForSelector('#fcForm',{timeout:6000});assert.match(await opened.locator('#firstBoard').innerText(),/SQ01\.enet/);
  assert.equal(await opened.locator('#fcMap').count(),0);await opened.close();
  await go('FirstBoard');await sel('#fcForm').waitFor();await fits('first');
  assert.equal(await sel('#fcMap .pad').count(),29);
  await fill('fcValue','100k');await p.click('#fcSubmit');await has('fcAnswer','R6、R7');
  assert.deepEqual(await sel('.fc-table [aria-pressed=true] b').allTextContents(),['R6','R7']);
  assert.equal(await sel('#fcMap .body.suspect').count(),2);assert.match(await text('fcHistory'),/0 笔/);
  await cold('mode','ohm');await cold('select','R2');await fill('fcValue','3k9');await p.click('#fcSubmit');
  assert.match(await text('fcError'),/断电/);assert.equal(await p.inputValue('#fcValue'),'3k9');
  await p.check('#fcVerified');await p.click('#fcSubmit');assert.match(await text('fcAnswer'),/R3/);
  await cold('next');assert.match(await text('fcForm'),/R3/);await fill('fcValue','7.5 kΩ');await p.click('#fcSubmit');
  await has('fcAnswer','互相匹配');await cold('mode','voltage');assert(!await p.isChecked('#fcVerified'));
  await fill('fcSource','3300mV');await fill('fcValue','2.171V');await p.check('#fcVerified');await p.click('#fcSubmit');
  await has('fcAnswer','3 种 → 1 种');await fits('voltage');
  const coldRecord=JSON.parse(await download(()=>cold('save')));assert.equal(coldRecord.rows.length,3);assert(!coldRecord.raw);
  await cold('exit');await click('first');await has('fcHistory','3 种 → 1 种');
  await go('FirstBoard');await sel('#fcRestore').setInputFiles(json({...coldRecord,board:'different'}));await has('fcError','不匹配');
  assert.match(await text('fcHistory'),/0 笔/);
  await sel('#fcRestore').setInputFiles(json(coldRecord));await has('fcHistory','3 种 → 1 种');
  await cold('remove','0');await cold('remove','0');assert(!/种 →/.test(await text('fcHistory')));
  await cold('flip');assert.match(await text('fcPad'),/镜像/);
  await go('Assembly');await p.selectOption('#case','twin');assert(await sel('#firstCheck').isHidden());
  assert.deepEqual({errors,network},{errors:[],network:[]});
  console.log('PASS 原始网表转入、焊盘定位、散件分料、断电保护、分压交叉复核、记录恢复与隔离');
  console.log('PASS 6 个页面状态，各验 '+widths.length+' 个宽度。未发现脚本错误和外网请求。');
 }finally{await browser.close()}
}
main().catch(e=>{console.error(e);process.exitCode=1});
