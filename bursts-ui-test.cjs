'use strict';
const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{pathToFileURL}=require('node:url');
const W=require('./current.js');
(async()=>{
 const browser=await chromium.launch({headless:true,...(process.env.PWBIN?{executablePath:process.env.PWBIN}:{})});
 const dir=fs.mkdtempSync(path.join((fs.mkdirSync('build',{recursive:true}),path.resolve('build')),'burst-ui-'));
 try{
  console.log(path.basename(dir));
  const p=await browser.newPage({viewport:{width:1360,height:920},acceptDownloads:true});
  const issues=[];p.setDefaultTimeout(7000);
  p.on('pageerror',err=>issues.push(err.message));p.on('request',r=>{if(/^https?:/i.test(r.url()))issues.push('network')});
  const get=k=>p.locator('#'+k),act=k=>p.locator('[data-act="'+k+'"]:visible').first().click();
  const check=async()=>{assert.deepEqual(issues,[]);for(const k of ['error','derror'])assert(!await get(k).isVisible(),await get(k).innerText())};
  const main=()=>get('main').innerText();
  const save=async (id,name)=>{
   const waiting=p.waitForEvent('download');await act(id);
   const f=await waiting,where=path.join(dir,name);await f.saveAs(where);return fs.readFileSync(where,'utf8');
  };
  const shot=async (s,name)=>{
   await p.locator(s).first().evaluate(e=>e.scrollIntoView({block:'center',behavior:'instant'}));
   await p.screenshot({path:path.join(dir,name+'.png')});
  };
  const width=async w=>{
   await p.setViewportSize({width:w,height:906});
   assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),String(w));
   await check();
  };
  await p.goto(pathToFileURL(path.resolve(process.argv[2]||'offline/SenseQ.html')).href);
  await p.locator('#tabs [data-key=wave]').click();await act('plCostPair');await check();
  assert.match(await main(),/75 µA/);assert.match(await main(),/相互抵消/);
  const x=await save('waveGroupCSV','front.csv'),y=await save('plAfterGroups','after.csv');
  assert.equal(x,W.groupCSV(W.fromText('f',W.equalMean())));assert.equal(y,W.groupCSV(W.fromText('a',W.equalMean(true))));
  for(const w of [1360,854,360]){await width(w);
   assert(await p.locator('.sq-cost-table .table').evaluate(e=>e.scrollWidth<=e.clientWidth+1));await shot('.sq-offset','cost'+w)}
  await width(1290);
  const saved=JSON.parse(await save('export','record.json'));
  assert(saved.triage.comparison.offset&&!saved.session.log.series);
  await get('sqJoinMS').fill('0');await act('waveGroup');await check();
  assert.match(await main(),/未合并/);assert.match(await main(),/未确认/);
  await p.reload();await get('load').setInputFiles(path.join(dir,'record.json'));
  await p.locator('.sq-offset').waitFor();await check();assert.match(await main(),/相互抵消/);
  assert.equal(await get('sqJoinMS').count(),0);
  const bad=structuredClone(saved);bad.session.log.report.bursts.bins[0]=1e6;
  await get('load').setInputFiles({name:'bad.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(bad))});
  await get('error').waitFor();assert.match(await get('error').innerText(),/分组/);
  await p.reload();await act('captures');
  for(const [i,t] of require('./validation/bursts-2.12.0.json').traces.entries()){
   await get('meterChoice').selectOption(String(i));
   assert((await get('meterGallery').innerText()).includes('→ '+t.bursts.count+' 组'));
  }
  await get('meterChoice').selectOption('5');await shot('#meterGallery .sq-bursts','nrf');
  await width(360);assert(await get('panel').evaluate(e=>e.scrollWidth<=e.clientWidth+1));
  await act('close');await width(1240);await p.locator('#tabs [data-key=wave]').click();
  const arr=['time_ms,current_uA'];
  for(let i=0;i<=950;i++)arr.push(i+','+(i%100>=30&&i%100<35&&i%100!==33?1000:10));
  await get('logFile').setInputFiles({name:'input.csv',mimeType:'text/csv',buffer:Buffer.from(arr.join('\n'))});
  await p.getByText(/本地 CSV · input.csv/).waitFor();await check();
  assert.match(await main(),/20 个越阈片段 → 10 组/);
  await get('sqJoinMS').fill('0.5');await act('waveGroup');await check();assert.match(await main(),/20 个越阈片段 → 20 组/);
  await get('sqJoinMS').fill('2');await act('waveGroup');await check();
  await get('plFrom').evaluate(e=>e.closest('details').open=true);
  await get('plFrom').fill('0.2');await get('plTo').fill('0.8');await act('plRange');await check();
  const group=await save('waveGroupCSV','clip.csv');
  assert.equal(group.trim().split('\n').length,7);
  assert(Math.abs(Number(group.split('\n')[1].split(',')[2])-.23)<1e-12);
  assert.match(await main(),/12 个越阈片段 → 6 组/);
  await act('waveFocus');await get('burstZoom').waitFor();
  assert.match(await get('burstZoom').innerText(),/0.23 s/);await act('close');assert.match(await main(),/12 个越阈片段/);
  await shot('.sq-bursts','input');await check();
  console.log('PASS · same mean, two CSVs, restored and invalid records, 7 logs, 3 widths, new capture, gap changes and clipped offsets.');
 }finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
