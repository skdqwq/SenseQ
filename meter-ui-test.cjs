'use strict';
// Pass a folder of original exports as second argument to exercise large files.
const {chromium}=require('playwright'),{pathToFileURL}=require('node:url'),path=require('node:path'),fs=require('node:fs'),assert=require('node:assert/strict');
const inputs=require('./validation/meter-inputs.json').sources,traces=require('./validation/meter-results.json').traces;
const dir=fs.mkdtempSync(path.join((fs.mkdirSync('build',{recursive:true}),path.resolve('build')),'meter-ui-'));
const round=x=>String(+x.toFixed(2));
(async()=>{
 const b=await chromium.launch({headless:true,executablePath:process.env.PWBIN});
 try{
 const p=await b.newPage({viewport:{width:1440,height:972},locale:'zh-CN'});
 const issues=[];p.setDefaultTimeout(16000);
 p.on('pageerror',e=>issues.push(e.message));p.on('request',r=>{if(/^https?:/.test(r.url()))issues.push('network')});
 const el=k=>p.locator('#'+k),act=x=>p.locator('[data-act="'+x+'"]:visible').first().click();
 const main=()=>el('main').innerText();
 const check=async()=>{assert.deepEqual(issues,[]);for(const k of ['error','derror'])assert(!await el(k).isVisible(),await el(k).innerText())};
 await p.goto(pathToFileURL(path.resolve(process.argv[2])).href);
 await act('captures');await check();
 await p.screenshot({path:path.join(dir,'public-meters.png')});
 for(const [i,t] of traces.entries()){
   await el('meterChoice').selectOption(String(i));await check();
   assert((await el('meterGallery').innerText()).includes(round(t.mean)+' µA'));
 }
 await p.setViewportSize({width:360,height:812});
 assert(await p.evaluate(()=>document.getElementById('panel').scrollWidth<=document.getElementById('panel').clientWidth+1));
 await act('close');assert.match(await main(),/第 4 行/);
 await p.setViewportSize({width:1382,height:905});
 await p.locator('#tabs [data-key=wave]').click();
 await act('plPeak');await check();assert.match(await main(),/已截取原始记录/);
 await act('plRangeAll');await check();assert.match(await main(),/300 µA/);
 // Re-saved traces must be isolated from the teaching firmware.
 const content='Timestamp(ms),Current(uA)\n'+Array.from({length:100001},(_,i)=>(i/10)+','+(i%20000>=10000&&i%20000<10400?'16000.000':'18.000')).join('\n');
 assert(Buffer.byteLength(content)>1048576);
 await el('logFile').setInputFiles({name:'lab.csv',mimeType:'text/csv',buffer:Buffer.from('# SenseQ: synthetic\n'+content)});
 await p.waitForFunction(()=>document.getElementById('main').innerText.includes('lab.csv'));
 await p.getByText(/合成演练 · 不代表任何实物读数/).first().waitFor();await check();
 assert.equal(await p.locator('[data-act="plSamplePair"]:visible').count(),0);
 assert.match(await main(),/lab\.csv/);
 await el('logFile').setInputFiles({name:'local.csv',mimeType:'text/csv',buffer:Buffer.from(content)});
 await p.getByText(/本地 CSV · local.csv/).waitFor();await check();assert(!(await main()).includes('timer-simulated.cpp'));
 const anonymous={name:'unknown.csv',mimeType:'text/csv',buffer:Buffer.from('14585A Exported Waveform\nSampling Period:0.1\nDate:example\nTime,File1 Instrument A Channel 2 Current Avg\n0,0\n0.1,0\n')};
 const cancel=p.waitForEvent('dialog').then(d=>d.dismiss());
 await el('logFile').setInputFiles(anonymous);await cancel;await check();assert((await main()).includes('local.csv'));
 if(process.argv[3]){
  for(const [i,t] of traces.entries()){
    const f=path.join(process.argv[3],path.basename(inputs[i].path));
    if(inputs[i].format==='14585A')p.once('dialog',d=>d.accept());
    await el('logFile').setInputFiles(f);
    await p.waitForFunction(s=>document.getElementById('main').innerText.includes(s)||!document.getElementById('error').hidden,path.basename(f));
    await check();assert((await main()).includes(round(t.mean)+' µA'));
    assert((await main()).includes(t.points+' 个采样点'));
    if(i===5){
      await p.screenshot({path:path.join(dir,'raw.png')});await act('plPeak');await check();
      assert((await main()).includes(round(t.windows.top[0].mean)+' µA'));await act('plRangeAll');await check();
      assert((await main()).includes(round(t.mean)+' µA'));
    }
    console.log('PASS',inputs[i].format,t.points);
  }
  const f=path.join(process.argv[3],path.basename(inputs[4].path));
  await el('logFile').setInputFiles(f);await el('csvCancel').waitFor();await el('csvCancel').click();await el('csvStatus').waitFor({state:'hidden'});
  assert((await main()).includes(path.basename(inputs[6].path)));
 }
 console.log('PASS · read-only gallery, worker, window zoom, user confirmation, no HTTP requests.',dir);
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
