'use strict';
// Synthetic order, fabricated catalogue, no access to a real account.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),cp=require('node:child_process'),assert=require('node:assert/strict');
const A=require('./procurement.cjs'),M=require('./procurement-mcp.cjs'),S=require('./analysis.js');
const c=n=>'C'+(99000000+n);
const wants=Array.from({length:22},(_,n)=>[c(n),String(n===2?11:1),'TEST-'+n,'DEMO','P'+n]);
const sheet=[['商品编号','数量','型号','品牌','商品封装'],...wants];
const needs=[...A.listed(sheet).values()];
const ch=(n,min=1,pack='')=>({provider:'TEST',productCodeManufacturer:'TEST-'+n,productGradePlateName:'DEMO',encapsulationModel:pack,
 stockStatus:'有货',minBuyNumber:min,minOrderQuantity:min,deliveryTimeWayDays:'3-5 个工作日',link:'REMOVE_ME'});
const detail=n=>({stockStatus:n===1?'无货':'充足',productRecord:{productCode:c(n),productModel:'TEST-'+n,productGradePlateName:'DEMO',
 encapsulationModel:'P'+n,minOrderQuantity:n===0?1000:n<3?50:1,minBuyNumber:1,productMinEncapsulationNumber:4000,extra:'REMOVE_ME'},
 coupon:'REMOVE_ME',productUrl:'REMOVE_ME'});
const header=['原始编号','购物车编号','购买数量','小计','供货方式','型号','品牌','商品封装'];
const placed=wants.map(([key,,model,brand,pack],n)=>[key,n===0?'P111111':n===1?'Z222222':key,n===1?'100':n===2?'50':'1',
 n===0?'6.20':n===1?'4.35':'0.10',n<2?'订货':'现货',model,brand,n<=1?'':pack]);
const work=fs.mkdtempSync(path.join(os.tmpdir(),'sq-proc-'));
const temp=(filename,content)=>{
 const file=path.join(work,filename);fs.writeFileSync(file,content,{flag:'wx'});return file;
};
const csv=rows=>rows.map(line=>line.join(',')).join('\r\n');
(async()=>{
 assert(S.supports('SenseQ 2.15'));assert(S.supports(S.version));assert(!S.supports('SenseQ 2.0',1));
 for(const v of ['SenseQ 2.099','SenseQ 2.999',null,'SenseQ 3.0','SenseQ 2.15.0'])assert(!S.supports(v));
 const calls=[];
 const reply=async(tool,args)=>{
  const p=M.query(tool,{...args,netlist:'REMOVE_ME',cart:'REMOVE_ME'});
  assert(!JSON.stringify(p).includes('REMOVE_ME'));calls.push(p);
  if(tool==='get_component_details_list'){
   assert.deepEqual(Object.keys(p.arguments),['product_codes']);
   return {items:args.product_codes.map(s=>detail(Number(s.slice(1))-99000000)).reverse()};
  }
  assert.deepEqual(Object.keys(p.arguments),['product_code','limit']);
  return {productCode:args.product_code,channels:args.product_code===c(0)?[ch(0,1000),ch(3,1),ch(0,1,'wrong'),ch(0,1)]:[]};
 };
 for(const tool of ['create_bom','get_spot_pre_order_url','anything'])assert.throws(()=>M.query(tool,{product_code:c(0)}));
 assert.throws(()=>M.query('get_more_channels',{product_code:'C123/abc'}));
 assert.throws(()=>M.query('get_component_details_list',{product_codes:wants.map(t=>t[0])}));
 assert.throws(()=>M.query('get_component_details_list',{product_codes:[c(0),c(0)]}));
 assert.throws(()=>M.unpack({isError:true,content:[]}));assert.throws(()=>M.unpack({content:[{type:'text',text:'error'}]}));
 const ok={ok:true,code:200,result:{items:[]}};assert.deepEqual(M.unpack({content:[{type:'text',text:JSON.stringify(ok)}]}),ok.result);
 assert.deepEqual(M.unpack({structuredContent:ok}),ok.result);
 const snap=await A.obtain(needs,reply);
 assert.deepEqual(calls.filter(t=>t.tool==='get_component_details_list').map(t=>t.arguments.product_codes.length),[10,10,2]);
 assert.equal(calls.length,6);assert(!JSON.stringify(snap).includes('REMOVE_ME'));
 const run=(order=placed,source=snap)=>A.audit(needs,source,A.readCart([header,...order]));
 const r=run();assert(r.ok);assert.equal(r.summary.units,32);assert.equal(r.summary.covered,22);
 assert.equal(r.summary.cartUnits,170);assert.equal(r.summary.knownSurplus,138);assert.equal(r.summary.cents,1255);
 assert.equal(r.summary.noSpot,1);assert.equal(r.summary.smaller,1);
 assert.equal(r.lines[0].alternative.minimum,1);assert(r.lines[0].alternative.verify);
 assert.equal(r.lines[1].cart.id,'Z222222');assert.equal(r.lines[1].surplus,99);assert.equal(r.lines[1].detail.minimum,50);
 assert.equal(r.lines[2].detail.minimum,50);assert.equal(r.lines[2].surplus,39);
 assert.match(A.human(r),/多出 999 件/);assert.match(A.human(r),/¥12\.55/);
 const change=(row,col,value)=>{const copy=structuredClone(placed);copy[row][col]=value;return run(copy)};
 for(const [n,j,val] of [[0,5,''],[0,6,'OTHER'],[0,7,'P1'],[0,5,'TEST-1'],[2,1,c(66)]]){
  const diff=change(n,j,val);assert(!diff.ok);assert.equal(diff.summary.covered,21);assert.equal(diff.lines[n].surplus,undefined);
 }
 assert(!change(0,1,c(0)).ok);
 assert.equal(change(2,2,'10').lines[2].short,1);
 assert.equal(run(placed.slice(1)).summary.covered,21);assert(!run([...placed,[c(50),c(50),'1','0','','','','']]).ok);
 assert.throws(()=>run([...placed,placed[0]]));assert.throws(()=>run([[c(0),'P1','0','6.00','','','','']]));
 for(const value of ['-1','0.001','4e3','NaN','1.2.3',''])assert.throws(()=>change(3,3,value));
 assert.throws(()=>A.listed([...sheet,wants[0]]));assert.throws(()=>A.listed([sheet[0],['P888','1','','','']]));
 const repeated=structuredClone(snap);repeated.products.push(snap.products[0]);assert.throws(()=>run(placed,repeated));
 const conflict=structuredClone(snap);conflict.products.find(x=>x.sku===c(2)).pack='0402';assert(!run(placed,conflict).ok);
 const partial=await A.obtain(needs.slice(0,3),async()=>({items:[],missingProductCodes:[c(0)],failedProductCodes:[c(1)]}));
 assert.deepEqual(partial.absent,[c(0)]);assert.deepEqual(partial.failed,[c(1),c(2)]);
 const missing=run(placed,partial);assert(!missing.ok);assert.equal(missing.summary.covered,0);
 await assert.rejects(A.obtain(needs.slice(0,1),async()=>({items:[detail(1)]})),/未请求/);
 await assert.rejects(A.obtain(needs.slice(0,1),async()=>({items:[detail(0),detail(0)]})),/重复/);
 let failed=0;
 const interrupted=await A.obtain(needs.slice(0,3),async t=>{
  if(t==='get_component_details_list')return {items:[detail(0),detail(1),detail(2)]};
  failed++;throw Error('no channel service');
 });
 assert.equal(failed,2);assert(interrupted.products.every(v=>v.channelsFailed));

 const list=temp('list.csv',csv(sheet)),cart=temp('cart.csv',csv([header,...placed])),stored=temp('cache.json',JSON.stringify(snap));
 const args=['--list',list,'--cart',cart,'--replay',stored];
 for(const invalid of [['--list',list],[...args,'--mcp'],[...args,'--save',stored],['--list',list,'--mcp','--save',stored]])assert.throws(()=>A.parse(invalid));
 const raw={components:{p:{props:{Designator:'R1',Value:'10k',Manufacturer:'DEMO','Manufacturer Part':'TEST-3','Supplier Part':c(3),FootprintName:'LOCAL_R'},
  pinInfoMap:{1:{number:'1',net:'VCC'},2:{number:'2',net:'GND'}}}}};
 const net=temp('board.enet',JSON.stringify(raw));
 const single=temp('board.csv','位号,数量,商品编号,订货型号,品牌,值,板上封装\nR1,1,'+c(3)+',TEST-3,DEMO,10k,LOCAL_R\n');
 const parts=A.requirements([net,single,'--copies','3','--board',net,single,'--copies','2','--extra',c(2),'4']);
 const fixed=parts.find(v=>v.sku===c(3));assert.equal(fixed.need,5);assert.equal(fixed.placements.length,2);assert.equal(fixed.pack,'');
 assert.equal(parts.find(v=>v.sku===c(2)).need,4);
 assert.throws(()=>A.parse([net,single,'--order',list,'--mcp']),/未查询/);
 const guard=temp('offline.cjs',`const unexpected=()=>{throw Error('offline replay tried external I/O')};
  globalThis.fetch=unexpected;for(const p of ['node:child_process','node:net','node:http','node:https']){
   const m=require(p);for(const f of ['exec','execSync','spawn','spawnSync','execFile','execFileSync','fork','connect','createConnection','get','request'])if(m[f])m[f]=unexpected;
  }`);
 const call=(a,expected=0)=>{
  const p=cp.spawnSync(process.execPath,['-r',guard,'senseq.cjs','--procurement',...a],{cwd:__dirname,encoding:'utf8',windowsHide:true,timeout:10000});
  assert.equal(p.status,expected,p.stderr||p.stdout);return p.stdout;
 };
 const readback=JSON.parse(call([...args,'--json']));
 assert.deepEqual(readback.summary,r.summary);assert.equal(readback.input,'consolidated');
 assert.match(call([net,single,'--replay',stored]),/板1 ×1 R1/);
 const fewer=temp('short.csv',csv([header,...placed.slice(1)]));
 assert.match(call(['--list',list,'--cart',fewer,'--replay',stored],2),/购物车未找到/);
 assert(!call(['--list',list],1));
 if(process.argv.includes('--show')){
  console.log('模拟练习，以下编号和价格均为虚构，不可用于采购。');
  console.log(A.human({...readback,lines:readback.lines.slice(0,3)}));
 }
 console.log('PASS procurement · offline replay, 22 synthetic items in batches of 10+10+2, channel codes, quantities, subtotal, identity, stock, private fields and failure handling');
})().finally(()=>{for(const f of fs.readdirSync(work))fs.unlinkSync(path.join(work,f));fs.rmdirSync(work)}).catch(e=>{console.error(e.stack);process.exitCode=1});
