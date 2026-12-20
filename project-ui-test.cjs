'use strict';
const {chromium}=require('playwright'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),{pathToFileURL}=require('node:url');
function fixture(root){
 const lib=path.resolve('examples/power-off/SenseQ');
 const index=JSON.parse(fs.readFileSync(path.join(lib,'SenseQ.eprj3'),'utf8'));
 const page=fs.readFileSync(path.join(lib,'sch/Schematic1/P1.esch2'),'utf8');
 const p=index.profile,sch=Object.values(p.schematics)[0],sheet=Object.values(p.sheets)[0];
 const missing=path.join(root,'missing'),dir=path.join(root,'multiple');
 fs.mkdirSync(missing);fs.writeFileSync(path.join(missing,'Missing.eprj3'),JSON.stringify(index));
 const write=(name,file,data)=>{
  const d=path.join(dir,'sch',name);fs.mkdirSync(d,{recursive:true});
  fs.writeFileSync(path.join(d,file),data);
 };
 const twin=page.replaceAll(sch.uuid,'sch-second').replaceAll(sheet.uuid,'sheet-second');
 p.schematics['sch-second']={...sch,uuid:'sch-second',name:'Test2'};
 p.sheets['sheet-second']={...sheet,uuid:'sheet-second',schematic_uuid:'sch-second'};
 p.sheets['sheet-third']={...sheet,uuid:'sheet-third',schematic_uuid:'sch-second',title:'P2',zIndex:2};
 write('Schematic1','P1.esch2',page);
 write('Test2','P1.esch2',twin);
 write('Test2','Test2.evar','variant');
 write('Test2','P2.esch2',twin.replaceAll('sheet-second','sheet-third').replaceAll('"title":"P1"','"title":"P2"').replace(/("value":")([A-Z]+\d+)"(?=[^\n]*"key":"Designator")/g,'$1$2B"'));
 fs.writeFileSync(path.join(dir,'Test.eprj3'),JSON.stringify(index));
 return {missing,dir};
}
(async()=>{
 const folder=fs.mkdtempSync(path.join((fs.mkdirSync('build',{recursive:true}),path.resolve('build')),'project-ui-'));
 const {dir,missing}=fixture(folder);
 const browser=await chromium.launch({headless:true,...(process.env.PWBIN?{executablePath:process.env.PWBIN}:{})});
 try{
  const p=await browser.newPage({viewport:{width:1340,height:950},acceptDownloads:true});
  p.setDefaultTimeout(4500);
  const errors=[],remote=[];
  p.on('pageerror',e=>errors.push(e.message));p.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
  p.on('request',r=>{if(/^https?:/i.test(r.url()))remote.push(r.url())});
  const loc=q=>p.locator(q),click=q=>loc(q).first().click();
  const tab=k=>click('#tabs [data-key="'+k+'"]');
  const act=a=>click('[data-act="'+a+'"]');
  const text=s=>loc(s).innerText();
  const load=async(d,second=false)=>{
    const [picker]=await Promise.all([p.waitForEvent('filechooser'),click(second?'#main [data-act="folder"][data-key="second"]':'header [data-act="folder"]')]);
    await picker.setFiles(d);
  };
  const save=async(name)=>{
    const [d]=await Promise.all([p.waitForEvent('download'),act('export')]);
    const file=path.join(folder,name+'.json');await d.saveAs(file);return file;
  };
  const example=k=>path.resolve('examples',k,'SenseQ');
  const url=pathToFileURL(path.resolve(process.argv[2]||'offline/SenseQ.html')).href;
  await p.goto(url);
  await load(example('power-off'));
  await loc('#title .pf-note').waitFor();
  assert.match(await text('#title'),/未运行原生 DRC/);
  await act('plPins');
  await click('#dbody [data-act="pfLocate"][data-key="U55.11"]');
  await loc('#pfDetail svg').waitFor();
  assert.match(await text('#pfDetail'),/U55\.11/);
  assert.equal(await loc('#pfDetail .pf-dot').count(),4);
  await loc('#pfQuery').fill('MONITOR');
  assert.equal(await loc('.pf-results button').count(),4);
  await loc('#pfQuery').fill('R31.2');
  assert.match(await text('.pf-head'),/R31\.2/);
  await act('pfZoom');
  await act('pfRef');
  assert.equal(await loc('.pf-results button').count(),2);
  await act('pfNet');
  assert.equal(await loc('.pf-results button').count(),4);
  await loc('#pfFilter').selectOption('all');
  await loc('#pfQuery').fill('PA1');
  assert.match(await text('.pf-head'),/U55\.11/);
  for(const width of [320,390,520,740,760,940,1040,1350]){
   await p.setViewportSize({width,height:930});
   const issue=await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1||Array.from(document.querySelectorAll('#tabs button')).some(t=>t.scrollWidth>t.clientWidth+1));
   assert(!issue,'viewport '+width);
  }
  const record=await save('recover');
  await load(missing);await loc('#error').filter({hasText:'缺少'}).waitFor();
  assert.match(await text('.pf-head'),/U55\.11/);
  await load(dir);
  await loc('#pfSelect').selectOption('1');await act('chooseProject');
  await loc('#title').filter({hasText:'未应用装配变体'}).waitFor();
  await tab('connections');await loc('#pfQuery').fill('MONITOR');
  assert.equal(await loc('#pfDetail [data-act="pfPage"]').count(),2);
  await loc('[data-act="pfPage"]').nth(1).click();
  assert.match(await text('#pfDetail'),/图页 P2/);
  assert.equal(await loc('.pf-dot').count(),4);
  await loc('#load').setInputFiles(record);
  await loc('#title').filter({hasText:'从本地记录恢复'}).waitFor();
  await loc('#pfDetail svg').waitFor();
  const bad=JSON.parse(fs.readFileSync(record,'utf8'));
  assert.equal(bad.drc,null);assert.equal(bad.session.project.pages.length,1);
  bad.session.project.pages[0].parts[0].ref='invalid';
  await loc('#load').setInputFiles({name:'bad.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(bad))});
  await loc('#error').filter({hasText:'图页与网表不一致'}).waitFor();
  await load(example('domain-host'));
  await loc('#title').filter({hasText:'10 个元件'}).waitFor();
  await tab('revision');await load(example('domain-local'),true);
  await loc('#rvRows').waitFor();
  const pair=await save('pair');
  assert.equal(JSON.parse(fs.readFileSync(pair,'utf8')).revision.totals.wires,2);
  await p.goto(url);await loc('#load').setInputFiles(pair);await loc('#rvRows').waitFor();
  assert.match(await text('#main'),/2 处接线/);
  await loc('#load').setInputFiles(example('power-off')+'.enet');
  await loc('#title').filter({hasText:'8 个元件'}).waitFor();
  await tab('connections');await loc('#pfQuery').fill('U55.11');
  assert.match(await text('#pfDetail'),/J28\.1/);
  assert.equal(await loc('.pf-map').count(),0);assert.deepEqual(errors,[]);assert.deepEqual(remote,[]);
  console.log('PASS · folder picker, 2 schematics, 2-page selection, switch sheet, pin search, 8 widths, failure isolation, restore, compare, .enet and zero HTTP(S).');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
