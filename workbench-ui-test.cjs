'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{pathToFileURL}=require('node:url');
const {createHash}=require('node:crypto'),{chromium}=require('playwright');
const source=n=>path.resolve(__dirname,'examples',n);
const digest=f=>createHash('sha256').update(fs.readFileSync(f)).digest('hex');
const widths=[320,360,390,428,650,660,768,820,845,900,1020,1024,1180,1366,1440];
async function main(page,previous){
 const browser=await chromium.launch({headless:true,...(process.env.PWBIN?{executablePath:process.env.PWBIN}:{})});
 try{
  const p=await browser.newPage({viewport:{width:1390,height:940},acceptDownloads:true,offline:true});
  p.setDefaultTimeout(6500);
  const errors=[],requests=[];
  p.on('pageerror',e=>errors.push(e.message));
  p.on('request',r=>{if(/^https?:/.test(r.url()))requests.push(r.url())});
  const el=s=>p.locator(s),by=a=>el('[data-act="'+a+'"]:visible').first(),click=a=>by(a).click();
  const go=f=>p.goto(pathToFileURL(path.resolve(f)).href),fill=(id,v)=>p.fill('#'+id,String(v));
  const txt=id=>el('#'+id).innerText(),val=id=>el('#'+id).inputValue(),has=(id,t)=>el('#'+id).filter({hasText:t}).waitFor();
  const tab=id=>el('#tabs [data-key="'+id+'"]').click(),folder=file=>el('#projectDirectory').setInputFiles(source(file));
  const upload=file=>el('#load').setInputFiles(typeof file==='string'?source(file):file);
  const restore=q=>upload({name:'resume.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(q))});
  const size=(width,height=840)=>p.setViewportSize({width,height});
  const download=async action=>{
   const [f]=await Promise.all([p.waitForEvent('download'),click(action)]);
   return fs.readFileSync(await f.path(),'utf8').replace(/^\uFEFF/,'');
  };
  const saved=async(a='export')=>JSON.parse(await download(a));
  const typeMode=key=>el('[data-act=plLossMode][data-key='+key+']').click();
  const drop=async names=>{
   const files=names.map(n=>({name:path.basename(n),data:fs.readFileSync(source(n),'utf8')}));
   await p.evaluate(list=>{
    const dt=new DataTransfer();
    for(const f of list)dt.items.add(new File([f.data],f.name,{type:'text/plain'}));
    for(const type of ['dragenter','dragover','drop'])document.querySelector('#main').dispatchEvent(new DragEvent(type,{dataTransfer:dt,bubbles:true,cancelable:true}));
   },files);
  };
  const checkWidth=async label=>{
   const faults=await p.evaluate(()=>{
    const e=[];
    for(const t of document.querySelectorAll('html,#panel[open],#wbHead,#qEntry,#lfReport,#rtPanel,#rtResult,#wbWelcome,.lf-chart,.q-fields,.q-leads,.osc')){
     if(t.clientWidth&&t.scrollWidth>t.clientWidth+2)e.push([t.id||t.className,t.scrollWidth,t.clientWidth]);
    }
    for(const b of document.querySelectorAll('#qEntry button,#wbActions button,#lfReport header button,#wbWelcome button,#tabs button')){
     if(b.clientWidth&&b.scrollWidth>b.clientWidth+2)e.push([b.innerText,b.scrollWidth,b.clientWidth]);
    }
    const outline=document.querySelector('#wbOutline');
    if(outline.clientHeight&&outline.scrollHeight>outline.clientHeight+2)e.push(['outline',outline.scrollHeight,outline.clientHeight]);
    return e;
   });
   assert.deepEqual(faults,[],label+' @'+p.viewportSize().width+' '+JSON.stringify(faults));
  };
  const layout=async label=>{for(const n of widths){await size(n,n===1366?768:844);await checkWidth(label)}};
  async function route(file,legacy){
   await go(file);await folder('twin/SQ02');await has('title','SQ02.eprj3');
   const start=await saved(),actions=[];
   assert.equal(start.session.project.pages.length,1);
   const press=async a=>{
    const title=await by(a).innerText();
    await click(a);
    actions.push({button:a,title,dialog:await el('#panel').evaluate(d=>d.open)});
   };
   const set=async (id,n)=>{await fill(id,n);actions.push({field:id,value:n})};
   if(legacy){
    await press('plLossOpen');await set('lfGoal',150);await set('lfV',3.3);
    await press('plLossSave');await has('lfReport','TP3.1');await press('plLossNext');
    await set('lfValue0',.642);await press('plLossSave');
   }else{
    await set('lfFastGoal',150);await set('lfFastV',3.3);
    await press('plLossFast');await has('lfReport','TP3.1');
    await set('lfProbe',.642);await press('plLossKeep');
   }
   await has('lfReport','241.9465');
   const end=await saved(),z=end.preflight.lossFloor;
   assert.equal(z.state,'over');assert.equal(z.pins[0].pin,'TP3.1');assert.equal(z.pins[0].v,.642);
   assert.equal(z.floorUA,241.946513599);assert.deepEqual(start.session.raw,end.session.raw);
   const record={version:end.buildVersion,viewerSHA256:digest(file),fields:actions.filter(t=>t.field).length,presses:actions.filter(t=>t.button).length,dialogs:actions.filter(t=>t.dialog).length,
    actions,baseUA:z.baseUA,floorUA:z.floorUA,targetUA:z.targetUA,state:z.state,singleChangeInsufficient:z.edits.excluded.map(t=>t.id)};
   return {record,raw:start.session.raw,proof:z.proof};
  }
  const before=previous?await route(previous,true):null,after=await route(page,false);
  assert.deepEqual([after.record.fields,after.record.presses,after.record.dialogs],[3,2,0]);
  if(before){
   assert.deepEqual(before.raw,after.raw);assert.deepEqual(before.proof,after.proof);
   assert.equal(before.record.version,'2.18.0');
   assert.deepEqual([before.record.fields,before.record.presses,before.record.dialogs],[3,4,2]);
   for(const key of ['baseUA','floorUA','targetUA','state','singleChangeInsufficient'])assert.deepEqual(before.record[key],after.record[key]);
  }
  console.log('REPLAY '+JSON.stringify([before?.record,after.record].filter(Boolean)));
  await click('plLossUndo');assert.equal(await val('lfProbe'),'');
  await go(page);await layout('welcome');await has('wbWelcome','选择本地文件');
  await size(360);await el('#wbViewPicker').waitFor();
  await el('#wbViewPicker').selectOption('coverage');
  assert.equal(await el('#tabs [aria-current=page]').getAttribute('data-key'),'coverage');
  await size(1440);await el('#wbViewPicker').waitFor({state:'hidden'});
  await click('guide');await layout('help');
  await el('#dbody [data-act=wbTry]').click();await has('title','工程演练');
  await go(page);
  const scope=el('.osc-chart');
  await scope.press('Home');assert.match(await scope.getAttribute('aria-valuetext'),/^0 .*10 µA/);
  await scope.press('ArrowUp');assert.match(await scope.getAttribute('aria-valuetext'),/^1 .*14510 µA/);
  await scope.press('ArrowRight');assert.equal(await scope.getAttribute('aria-valuenow'),'31');
  await scope.press('ArrowUp');assert.match(await scope.getAttribute('aria-valuetext'),/^6 .*14510 µA/);
  await scope.press('End');assert.match(await scope.getAttribute('aria-valuetext'),/20 s.*10 µA/);
  await scope.press('ArrowDown');assert.match(await scope.getAttribute('aria-valuetext'),/^16 .*14510 µA/);
  const loc=await scope.boundingBox();
  await p.mouse.move(loc.x+loc.width*.5,loc.y+loc.height*.5);
  assert.match(await scope.getAttribute('aria-valuetext'),/10 µA/);
  await scope.press('Escape');assert.equal(await el('.osc-cursor').getAttribute('visibility'),'hidden');
  // Every scope keeps its own axis, including the public gallery modal.
  await click('plSamplePair');await tab('wave');
  const cursor=async (query,key,expect)=>{
   const graph=el(query+' .osc-chart');
   await graph.press(key);assert.match(await graph.getAttribute('aria-valuetext'),expect);
   assert.equal(await graph.locator('.osc-cursor').getAttribute('visibility'),'visible');
   assert.doesNotMatch(await graph.innerHTML(),/Infinity|NaN/);
  };
  await cursor('[data-wave=pair]','ArrowUp',/^1 .*前段电流 14510 µA，后段电流 10 µA/);
  await cursor('[data-wave=detail]','End',/20 s，原始电流 10 µA/);
  await p.emulateMedia({media:'print'});
  assert.deepEqual(await el('.osc-compared').evaluate(t=>[
   getComputedStyle(t).backgroundColor,getComputedStyle(t.querySelector('.osc-signal')).stroke,
   getComputedStyle(t.querySelector('.osc-alt')).strokeDasharray!=='none'
  ]),['rgb(255, 255, 255)','rgb(18, 85, 125)',true]);
  await p.emulateMedia({media:'screen'});
  await click('captures');
  for(let i=0;i<7;i++){
   await el('#meterChoice').selectOption(String(i));
   await cursor('#meterGallery','Home',/^0 .*µA/);await cursor('#meterGallery','End',/µA/);
  }
  await click('close');await cursor('[data-wave=pair]','Home',/后段电流 10 µA/);
  const compare=(seconds)=>el('#afterFile').setInputFiles({name:'retake-'+seconds+'.csv',mimeType:'text/csv',
   buffer:Buffer.from('time_s,current_uA\n0,10\n1,520\n5,10\n10,10\n'+seconds+',10')});
  await compare(20);await has('main','retake-20.csv');
  await cursor('[data-wave=pair]','Home',/0 – 5 s 后段电流 10 – 520 µA/);
  assert.equal(await el('[data-wave=pair] .osc-band').count(),1);
  await compare(11);await el('.osc-split').waitFor();
  await cursor('[data-wave=before]','End',/20 s，前段电流 10 µA/);
  await cursor('[data-wave=after]','End',/11 s，后段电流 10 µA/);
  await layout('different time axes');await go(page);
  await click('wbTry');await has('title','工程演练');await has('lfReport','TP3.1');
  const built=await saved();assert.equal(built.session.teaching,true);assert.deepEqual(after.raw,built.session.raw);
  await el('.q-demo [data-key="1.21 V"]').click();await has('qLive','先查实装');
  await el('.q-demo [data-key="642 mV"]').click();await has('qLive','241.9465');await click('plLossKeep');
  await el('#rtPanel summary').click();await fill('rtOhms','22mA');await has('rtResult','单位');
  await fill('rtOhms','22k');await has('rtResult','9.8859 µA → 9.8859 µA');
  await el('#rtHold').check();await has('rtResult','105.8746');
  await layout('edit resistor');await click('plLossRTSave');await has('rtResult','已保留');
  const compared=await saved();assert.equal(compared.preflight.lossFloor.state,'over');assert.equal(compared.preflight.resistorTrial.afterUA,105.874660303);
  assert.equal(compared.preflight.resistorTrial.samePins,true);
  const md=await download('plMarkdown');assert.match(md,/附加假设/);assert.match(md,/105.8746/);
  await fill('rtOhms','33k');await has('rtResult','未保存');
  await p.emulateMedia({media:'print'});
  await el('#rtSavedPaper').waitFor();assert(await el('#rtPanel').isHidden());
  assert.match(await txt('rtSavedPaper'),/22 kΩ/);assert.doesNotMatch(await txt('rtSavedPaper'),/33 kΩ/);
  assert(await el('#lfReport .q-link').first().isVisible());
  await p.emulateMedia({media:'screen'});assert(await el('#rtSavedPaper').isHidden());
  await click('plLossRTClear');assert.equal((await saved()).settings.resistorTrial,undefined);
  await go(page);
  const [restoreChooser]=await Promise.all([p.waitForEvent('filechooser'),click('resume')]);
  assert.equal(await restoreChooser.element().getAttribute('accept'),'.json');
  await restoreChooser.setFiles({name:'record.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(compared))});
  await has('rtResult','105.8746');await has('title','工程演练');
  await click('plLossOpen');await fill('lfGoal','155');await click('plLossSave');
  assert.equal((await saved()).settings.resistorTrial,undefined);
  await go(page);
  await p.keyboard.press('/');assert.equal(await p.evaluate(()=>document.activeElement.id),'wbQuery');
  await fill('wbQuery','SQ02');assert.equal(await el('#scenes [data-act=go]').count(),1);
  await p.keyboard.press('Enter');await has('title','同一电流');assert.equal(await val('wbQuery'),'');
  await fill('wbQuery','zzzzzzzz');await has('scenes','没有匹配');await click('wbClear');
  assert.equal(await el('#scenes [data-act=go]').count(),21);
  await drop(['twin/SQ02.enet']);await el('#lfFastV').waitFor();await has('title','SQ02.enet');
  await layout('unconfigured');
  await upload('twin/SQ02/SQ02.eprj3');await has('dbody','工程文件夹');assert(await el('#dbody [data-act=folder]').isVisible());
  await size(320);await checkWidth('eprj3 guide');await click('close');
  await drop(['twin/SQ02.enet','power-off/SenseQ.enet']);await has('error','一次只能');
  await has('title','SQ02.enet');assert(await el('#wbDrop').isHidden());
  await size(1366,768);await fill('lfFastGoal','150 mV');await fill('lfFastV','3300 mV');await click('plLossFast');
  await has('qLive','单位不符');assert.equal(await el('#lfFastGoal').getAttribute('aria-invalid'),'true');
  assert.equal(await p.evaluate(()=>document.activeElement.id),'lfFastGoal');
  await fill('lfFastGoal','0.15 mA');await has('qLive','9.8859');await click('export');
  const uncommitted=await saved('wbSavedExport');
  assert.equal(uncommitted.settings.budgetUA,undefined);assert.equal(await val('lfFastV'),'3300 mV');
  await el('#lfFastV').press('Enter');await has('lfReport','TP3.1');await layout('next probe');
  await fill('lfProbe','1.21 V');await has('qLive','先查实装');await el('#qPad').selectOption('U1.6');
  assert.equal(await val('lfProbe'),'');await fill('lfProbe','2V');await el('#qPad').selectOption('TP3.1');assert.equal(await val('lfProbe'),'1.21 V');
  await fill('lfProbe','642');await has('qLive','mV');await click('plLossKeep');assert.equal(await val('lfProbe'),'642');
  await fill('lfProbe','642 mV');await has('qLive','241.9465');await layout('probe draft');
  await el('.q-leads [data-key="TP3.1"]').click();await has('pfDetail','TP3.1');
  await el('#main [data-act=tab][data-key=plan]').first().click();
  assert.equal(await val('lfProbe'),'642 mV');assert.equal(await p.evaluate(()=>document.activeElement.id),'lfProbe');
  await click('plLossNext');assert.equal(await val('lfValue0'),'642 mV');await click('close');
  await click('export');const confirmed=await saved('wbApplyExport');assert.equal(confirmed.preflight.lossFloor.floorUA,after.record.floorUA);
  assert.equal(confirmed.settings.measuredUA,undefined);assert.equal(confirmed.settings.lossFloor.wholeInput,undefined);
  await layout('over target');await click('plLossOpen');await fill('lfV','3.4 V');await has('lfPreview','供电变了');
  assert(await by('plLossSave').isDisabled());await el('#lfRetain').check();assert(await by('plLossSave').isEnabled());await click('close');
  await click('plLossUndo');assert.equal((await saved()).preflight.lossFloor.pins.length,0);
  await restore(confirmed);await has('lfReport','241.9465');
  await el('.lf-parts [data-key^="R2."]').first().click();await has('pfDetail','R2.');await tab('plan');

  await folder('power-off/SenseQ');await has('title','8 个元件');
  await typeMode('life');await fill('lfCap','.6 Ah');await fill('lfDays','180 天');
  await has('qLive','111.1111');await fill('lfFastV','4000 mV');await has('qLive','151.69');
  await layout('battery');await typeMode('current');await typeMode('life');assert.equal(await val('lfCap'),'.6 Ah');
  await click('plLossFast');await has('lfReport','151.69 天');
  const full=await saved();assert.equal(full.settings.standbyPlans[0].capacityMAh,600);assert.equal(full.settings.budgetUA,undefined);
  assert.equal(full.preflight.lossFloor.horizon.shortMAh,89.584);await layout('horizon');
  const basis=await el('.sb-conditions').innerText();
  assert.match(basis,/接线下限/);assert.match(basis,/标称估算/);
  assert(basis.includes(String(Math.floor(full.preflight.lossFloor.baseUA*1e4)/1e4)));
  assert.match(await download('plMarkdown'),/151.69 天/);
  await el('#rtPanel summary').click();await fill('rtOhms','30kΩ');await has('rtResult','分压比不变');
  await has('rtIds','R31、R32');await layout('two resistor edit');await el('#rtTarget').selectOption('1');
  await has('rtResult','分压比改变');assert(await el('#rtIds').isHidden());await click('plLossRTSave');
  const one=await saved();assert.equal(one.preflight.resistorTrial.dividers[0].ratioChanged,true);
  await click('plSbSource');await fill('sbDays','90天');await fill('sbV','3 V');await click('plSbSave');
  await has('lfReport','90 天');const ninety=await saved();assert.equal(ninety.preflight.lossFloor.sourceV,3);assert.equal(ninety.settings.resistorTrial,undefined);
  await size(820);await click('wbMenu');await click('wbBack');await has('lfReport','241.9465');
  await size(390);await click('wbMenu');await click('wbBack');await has('lfReport','90 天');
  await click('reset');await el('#lfFastGoal').waitFor();await click('wbMenu');await click('wbBack');await has('lfReport','90 天');
  await click('wbMenu');await checkWidth('menu');await el('#dbody [data-act=wbJump]').filter({hasText:'待机预算'}).click();
  assert(await el('#panel').evaluate(t=>!t.open));
  assert(await el('.wb-jump').last().evaluate(x=>x.getBoundingClientRect().top<innerHeight));
  await size(1366,768);
  await el('#wbOutline [data-act=wbJump]').first().click();
  await upload({name:'broken.enet',mimeType:'text/plain',buffer:Buffer.from('not a netlist')});
  await el('#error:visible').waitFor();await has('lfReport','90 天');
  // Create slow file reads, then open a different board. Neither a stale
  // success nor an old read error may change the newly selected board.
  for(const fail of [false,true]){
   await p.evaluate(({raw,fail})=>{
    const f=new File([raw],'slow.enet'),dt=new DataTransfer();
    Object.defineProperty(f,'text',{value:()=>new Promise((resolve,reject)=>{window.resumeFile=()=>fail?reject(Error('stale read')):resolve(raw)})});
    dt.items.add(f);
    const input=document.querySelector('#load');input.files=dt.files;input.dispatchEvent(new Event('change',{bubbles:true}));
   },{raw:fs.readFileSync(source('power-off/SenseQ.enet'),'utf8'),fail});
   await upload('twin/SQ02.enet');await el('#lfFastGoal').waitFor();await has('title','SQ02.enet');
   await p.evaluate(()=>window.resumeFile());await p.evaluate(()=>new Promise(ok=>requestAnimationFrame(()=>ok())));
   await has('title','SQ02.enet');assert(await el('#error').isHidden());
  }
  await fill('lfFastGoal','150 µA');await fill('lfFastV','3.3 V');await fill('lfFastI','.07 mA');await click('plLossFast');
  const trial=await saved();assert.equal(trial.settings.measuredUA,70);assert.equal(trial.triage.lossCheck.state,'unbound');
  // Traverse the entire example library. This checks the layout and navigation,
  // not the electrical validity of example assumptions.
  await go(page);await click('wbHide');
  const ids=await el('#scenes button').evaluateAll(nodes=>nodes.map(t=>t.dataset.key));
  const fire=s=>p.evaluate(selector=>document.querySelector(selector).click(),s);
  const pages={cases:ids.length,views:0,widths:[1370,360,768],screens:0};
  for(const id of ids){
   await fire('#scenes [data-key="'+id+'"]');
   const tabs=await el('#tabs button').evaluateAll(nodes=>nodes.map(t=>t.dataset.key));
   for(const key of tabs){
    await fire('#tabs [data-key="'+key+'"]');
    pages.views++;
    for(const w of pages.widths){
     await size(w);
     if(w<=650)await p.evaluate(()=>new Promise(ok=>requestAnimationFrame(()=>ok())));
     const info=await p.evaluate(()=>{
      const main=document.querySelector('#main');
      const ids=[...main.querySelectorAll('[id]')].map(t=>t.id);
      const host=document.querySelector('#tabs'),r=host.getBoundingClientRect();
      const clipped=innerWidth<=650&&[...host.children].some(b=>{
       const t=b.getBoundingClientRect(),part=Math.min(t.right,r.right)-Math.max(t.left,r.left);
       return (part>1||b.classList.contains('chosen'))&&part<t.width-1;
      });
      return {
       clipped,view:document.querySelector('#tabs [aria-current=page]')?.dataset.key,
       picker:document.querySelector('#wbViewPicker').value,
       wide:document.documentElement.scrollWidth>innerWidth+1,
       empty:main.innerText.trim().length<40,
       error:!document.querySelector('#error').hidden,
       duplicateIds:ids.length!==new Set(ids).size
      };
     });
     assert.deepEqual(info,{clipped:false,view:key,picker:key,wide:false,empty:false,error:false,duplicateIds:false},id+' '+key+' '+w);
     pages.screens++;
    }
   }
  }
  assert.equal(pages.cases,21);assert(pages.views>=164);
  assert.deepEqual([errors,requests],[[],[]]);
  console.log('PASS '+JSON.stringify({widths,pages,scope:{publicTraces:7,beforeSeconds:20,afterSeconds:[20,11],differentBucketWidths:true},http:requests.length,pageErrors:errors.length,checks:'print visibility, saved vs draft, load conditions, view menu, resume file, scope cursor, embedded project, drag, folder, retry, active board, search, pin, tolerance, energy, resistor trials, undo, restore, stale reads'}));
 }finally{await browser.close()}
}
main(process.argv[2]||path.resolve(__dirname,'offline/SenseQ.html'),process.argv[3]).catch(e=>{console.error(e);process.exitCode=1});
