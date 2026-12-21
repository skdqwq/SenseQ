'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),{pathToFileURL}=require('node:url');
const {chromium}=require('playwright');
async function main(file){
 const browser=await chromium.launch({headless:true,...(process.env.PWBIN?{executablePath:process.env.PWBIN}:{})});
 const ctx=await browser.newContext({viewport:{width:1420,height:940},offline:true,acceptDownloads:true});
 const errors=[],network=[];
 ctx.on('page',p=>p.on('pageerror',e=>errors.push(e.message)));
 ctx.on('request',q=>{if(/^https?:/i.test(q.url()))network.push(q.url())});
 try{
  const page=await ctx.newPage(),by=s=>page.locator(s);
  page.setDefaultTimeout(5000);
  const act=key=>by('[data-act="'+key+'"]').first().click();
  const put=(k,v)=>page.fill('#'+k,String(v));
  const text=s=>by(s).textContent(),choose=id=>page.selectOption('#case',id);
  const submit=async mv=>{await put('mv',mv);await page.click('#add')};
  const capture=async key=>{
   const [download]=await Promise.all([page.waitForEvent('download'),act(key)]);
   return fs.readFileSync(await download.path(),'utf8').replace(/^\uFEFF/,'');
  };
  const restore=v=>page.setInputFiles('#restore',{name:'saved.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(v))});
  const width=async w=>{
   await page.setViewportSize({width:w,height:820});
   assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'overflow '+w);
  };
  await page.goto(pathToFileURL(path.resolve(file)).href);
  assert.equal(await by('#case').inputValue(),'start');assert.match(await text('#verdict'),/总电流在按图范围/);
  assert.equal(await by('#map .pad').count(),29);
  assert.equal(await by('#point').inputValue(),'0/node:TAP_A');
  assert.match(await text('#probes'),/TP3\.1.*TP2\.1/);
  const x=()=>by('.mark.red').evaluate(el=>el.transform.baseVal.getItem(0).matrix.e);
  const red=await x();await act('back');assert(Math.abs(await x()+red-620)<.01);
  await act('front');await act('zoom');assert.match(await text('#maphead'),/全图/);
  await act('circuit');assert.equal(await by('.branch').count(),7);
  await act('front');
  await act('skip');assert.notEqual(await by('#point').inputValue(),'0/node:TAP_A');
  await act('unskip');assert.equal(await by('#point').inputValue(),'0/node:TAP_A');
  await act('fill');assert.equal(await by('#mv').inputValue(),'2171');await page.click('#add');
  assert.match(await text('#verdict'),/R2 ↔ R3/);assert.equal(await by('#point').inputValue(),'0/drop:R2');
  assert.equal(await by('#map .suspect').count(),2);assert.match(await text('#history'),/超出范围/);
  const rec=JSON.parse(await capture('export')),report=await capture('report');
  assert.equal(rec.origin,'scenario');assert(!rec.raw&&!rec.result);assert.match(report,/R2 ↔ R3/);assert.match(report,/假设读数演练/);
  await act('undo');await submit(1129);assert.match(await text('#action'),/JP2/);
  await act('change');assert.equal(await by('#point').inputValue(),'1/node:TAP_B');
  await act('undo');assert.equal(await by('#history .group').count(),1);
  await choose('unknown');assert.match(await text('#verdict'),/R3.*6\.69/);
  await choose('jumper');assert.equal(await by('#point').inputValue(),'0/node:RET_A');
  await submit(0);assert.match(await text('#verdict'),/R3.*2 种/);assert.match(await text('#action'),/相同位号/);
  await act('undo');await submit(3296);assert.match(await text('#verdict'),/JP1.*未拉低/);
  await choose('collision');assert.match(await text('#action'),/改变 JP1/);await act('change');
  assert.equal(await by('#point').inputValue(),'1/node:TAP_A');await submit(3194.6);
  assert.match(await text('#verdict'),/R1 ↔ R2/);
  await choose('twin');assert.equal(await by('#map .pad').count(),32);assert.match(await text('#warning'),/U1/);
  assert.match(await text('#action'),/补一笔同边界电流/);
  await act('current');
  for(const [key,value] of Object.entries({ua:303,ae:1,lo:4,hi:0}))await put(key,value);
  await page.click('#apply');assert(await by('#derr').isVisible());
  await put('lo',0);await put('hi',4);await page.click('#apply');
  assert.match(await text('#verdict'),/R2 ↔ R3/);
  await restore(rec);await by('#warning').filter({hasText:'仍为上一份工程'}).waitFor();
  assert.match(await text('#warning'),/不符/);assert.equal(await by('#map .pad').count(),32);
  await choose('dynamic');assert.match(await text('#warning'),/DISCH/);
  assert.equal(await by('#map .pad').count(),42);assert.equal(await by('#mv').count(),0);
  await act('entered');await page.check('[name=confirm]');await page.click('#apply');
  assert.match(await text('#derr'),/不驱动/);await act('close');
  await choose('start');await restore({...rec,result:{status:'nominal'}});
  await by('#verdict').filter({hasText:'R2 ↔ R3'}).waitFor();assert.match(await text('#summary'),/假设/);
  await act('entered');await page.click('#apply');assert.match(await text('#derr'),/确认/);
  await page.check('[name=confirm]');await page.click('#apply');
  assert.equal(await by('#history .obs').count(),0);assert.match(await text('#summary'),/手录/);
  await submit(2171);assert.match(await text('#verdict'),/3 种/);
  await act('current');for(const [key,value] of Object.entries({ua:299.47,ae:1,lo:0,hi:0}))await put(key,value);
  await page.click('#apply');assert.match(await text('#verdict'),/R2 ↔ R3/);
  const typed=JSON.parse(await capture('export'));assert(typed.config.confirmed&&typed.origin==='entered');
  await choose('unknown');assert(await by('#dialog').isVisible());await page.click('#apply');
  assert.match(await text('#verdict'),/R3.*6\.69/);
  await restore({...typed,config:{...typed.config,meterMOhm:1}});
  await by('#warning').filter({hasText:'必须绑定'}).waitFor();assert.match(await text('#summary'),/假设/);
  await restore(typed);await by('#summary').filter({hasText:'手录'}).waitFor();
  await act('remove');await act('undo');assert.match(await text('#verdict'),/R2 ↔ R3/);
  await page.reload();

  for(const w of [360,390,768,1296]){
   await width(w);await choose('start');await submit(2171);assert.match(await text('#verdict'),/R2 ↔ R3/);
   await width(w);await choose('unknown');await width(w);
   await choose('collision');await act('change');await submit(3297.5);assert.match(await text('#verdict'),/R3/);
   await width(w);await choose('twin');await width(w);
  }
  await page.setInputFiles('#folder',path.join(__dirname,'examples/assembly/SQ01'));
  await by('#from').waitFor();assert.equal(await by('#from').inputValue(),'DUT');
  await put('sourceV',3.3);await page.check('[name=low0][value=RET_A]');
  await page.selectOption('#origin','scenario');await page.click('#apply');
  assert.equal(await by('#map .pad').count(),0);assert.match(await text('#pinread'),/未载入 PCB/);
  assert.equal(await by('.branch').count(),7);await submit(2171);
  assert.match(await text('#verdict'),/3 种/);
  const res=(id,x,y,val)=>({props:{Designator:id,Value:val},pinInfoMap:{1:{number:'1',net:x},2:{number:'2',net:y}}});
  const raw={components:{BT5:res('BT5','VBAT','PGND','Cell'),R12:res('R12','VBAT','A','12k'),
   R13:res('R13','A','PGND','3k'),R14:res('R14','VCC','GND','1k')}};
  const send=()=>page.setInputFiles('#open',{name:'input.enet',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(raw))});
  await send();await by('#from').waitFor();assert.equal(await by('#from').inputValue(),'VBAT');assert.equal(await by('#ref').inputValue(),'PGND');
  await put('sourceV',3);await page.selectOption('#ref','GND');await page.click('#apply');assert.match(await text('#derr'),/没有固定电阻回路/);
  await page.selectOption('#ref','PGND');await page.click('#apply');
  assert.match(await text('#series'),/200 µA/);assert.equal(await by('.chain').count(),1);
  await by('.chain .node[data-pick]').first().click();assert.equal(await by('#point').inputValue(),'0/node:A');
  const main=path.join(path.dirname(path.resolve(file)),'SenseQ.html');
  if(fs.existsSync(main)){
   await page.goto(pathToFileURL(main).href);await by('#scenes button').filter({hasText:'同一电流'}).first().click();
   await act('assembly');
   const [tab]=await Promise.all([page.waitForEvent('popup'),page.click('#benchOpen')]);await tab.waitForLoadState('domcontentloaded');
   assert.match(await tab.locator('#boundary').innerText(),/同一电流/);assert(await tab.locator('#dialog').isVisible());
   assert(await tab.locator('#results').isHidden());await tab.close();
  }
  assert.deepEqual(errors,[]);assert.deepEqual(network,[]);
  console.log('PASS offline assembly UI · 8 cases, probe overlay, multiple conditions, local restore, source import, record isolation, folder/ground guard, 360–1420 px, zero HTTP requests');
 }finally{await browser.close()}
}
main(process.argv[2]||'offline/Assembly.html').catch(e=>{console.error(e);process.exitCode=1});
