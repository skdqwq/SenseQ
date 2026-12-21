'use strict';
// Read from the actual placement audit, then keep on-board, shopping and
// channel quantities separate. Never modify a checkout or infer equivalence.
const fs=require('node:fs'),B=require('./bom-check.cjs'),{table,fileBytes}=require('./bom-table.cjs');
const clean=v=>typeof v==='string'?v.trim().replace(/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/g,' '):'';
const norm=v=>clean(v).toUpperCase();
const match=(a,b)=>!!norm(a)&&norm(a)===norm(b);
const int=n=>Number.isSafeInteger(n)&&n>0&&n<=1000000000;
const total=(rows,key)=>rows.reduce((n,r)=>n+r[key],0);
function confirm(ok,msg){if(!ok)throw Error(msg)}
function lookup(rows,k){
 const positions=rows[0].flatMap((h,i)=>h.trim()===k?[i]:[]);
 confirm(positions.length<=1,'列名重复 '+k);return positions[0]??-1;
}
function listed(rows){
 const pack=lookup(rows,'商品封装'),byCode=new Map();
 for(const line of B.columns(rows,true)){
  confirm(B.skuOK(line.sku)&&!byCode.has(line.sku),'合购表编号无效或重复，第 '+line.line+' 行。');
  byCode.set(line.sku,{sku:line.sku,need:line.qty,model:line.part||'',brand:line.maker||'',pack:clean(rows[line.line-1][pack]),placements:[]});
 }
 return byCode;
}
function requirements(args){
 const data=B.inspect(args);
 confirm(data.match,'单板 BOM 或合购净用量存在差异，请先运行 node bom-check.cjs 复核。未查询商城。');
 const order=data.order?listed(data.order):new Map();
 return data.cart.lines.map(({sku,expected})=>{
  const row=order.get(sku)||{sku,need:expected,placements:[],model:'',brand:'',pack:''};
  confirm(row.need===expected,'合购用量冲突。');
  for(const b of data.boards){
   const spec=b.needs.get(sku);if(!spec)continue;
   row.model||=[...spec.parts][0]||'';row.brand||=[...spec.makers][0]||'';
   row.placements.push({index:b.index,copies:b.copies,refs:spec.refs});
  }
  return row;
 });
}
function readCart(rows){
 const cols=['原始编号','购物车编号','购买数量','小计','供货方式','型号','品牌','商品封装'].map(h=>lookup(rows,h));
 confirm(cols.slice(0,4).every(i=>i>=0),'购物车表需含原始编号、购物车编号、购买数量、小计。');
 const products=new Set(),seen=new Set();
 return rows.slice(1).map((r,i)=>{
  let [sku,id,raw,subtotal,mode,model,brand,pack]=cols.map(c=>clean(r[c]));
  sku=norm(sku);id=norm(id);
  confirm(B.skuOK(sku)&&/^[CPZ][1-9]\d{0,13}$/.test(id),'购物车编号无效，第 '+(i+2)+' 行。');
  confirm(!products.has(sku)&&!seen.has(id),'重复的购物车或原始编号，请先核对或合并 '+sku+' / '+id);
  products.add(sku);seen.add(id);
  confirm(/^[1-9]\d*$/.test(raw)&&int(+raw),'购买数量无效 '+sku);
  confirm(/^(0|[1-9]\d{0,7})(?:\.\d{1,2})?$/.test(subtotal),'小计应为非负元金额，最多两位小数 '+sku);
  const [yuan,fen='']=subtotal.split('.');
  return {sku,id,buy:Number(raw),cents:Number(yuan)*100+Number(fen.padEnd(2,'0')),mode,model,brand,pack};
 });
}
function projectDetail(v){
 const p=v?.productRecord;
 confirm(p&&B.skuOK(p.productCode)&&typeof p.productCode==='string','商品详情缺少有效 C 编号。');
 const minimum=[p.minOrderQuantity,p.minBuyNumber].filter(int);
 return {sku:p.productCode,model:clean(p.productModel),brand:clean(p.productGradePlateName),pack:clean(p.encapsulationModel),
  state:clean(v.stockStatus),minimum:minimum.length?Math.max(...minimum):null};
}
function projectChannel(v){
 // A reference match is a lead only. No selection, price claim or substitution.
 return {model:clean(v.productCodeManufacturer),brand:clean(v.productGradePlateName),pack:clean(v.encapsulationModel),
  state:clean(v.stockStatus),provider:clean(v.provider),time:clean(v.deliveryTimeWayDays),
  minimum:Math.max(0,...[v.minOrderQuantity,v.minBuyNumber].filter(int))||null};
}
const ready=s=>['有货','充足'].includes(s);
async function obtain(needs,request){
 const products=[],absent=[],failed=[],seen=new Set();
 for(let i=0;i<needs.length;i+=10){
  const batch=needs.slice(i,i+10).map(x=>x.sku);
  const reply=await request('get_component_details_list',{product_codes:batch});
  const take=sku=>{
   confirm(batch.includes(sku)&&!seen.has(sku),'商城响应含未请求或重复的料号。');seen.add(sku);
  };
  confirm(Array.isArray(reply?.items),'商城批量详情字段不完整。');
  for(const v of reply.items){const p=projectDetail(v);take(p.sku);products.push(p)}
  for(const sku of reply.missingProductCodes??[]){take(sku);absent.push(sku)}
  for(const sku of reply.failedProductCodes??[]){take(sku);failed.push(sku)}
  for(const sku of batch)if(!seen.has(sku)){take(sku);failed.push(sku)}
 }
 const expected=new Map(needs.map(x=>[x.sku,x.need]));
 let consecutiveFailures=0;
 for(const p of products){
  if(ready(p.state)&&p.minimum&&p.minimum<=expected.get(p.sku))continue;
  if(consecutiveFailures>=2){p.channelsFailed=true;continue}
  let other;
  try{other=await request('get_more_channels',{product_code:p.sku,limit:30});consecutiveFailures=0}
  catch{consecutiveFailures++;p.channelsFailed=true;continue}
  confirm(other?.productCode===p.sku&&Array.isArray(other.channels)&&other.channels.length<=30,'渠道响应与请求不符 '+p.sku);
  p.channels=other.channels.map(projectChannel);
 }
 return {format:'senseq-supply-1',created:new Date().toISOString(),products,absent,failed};
}
function indexSnapshot(s){
 confirm(s?.format==='senseq-supply-1'&&typeof s.created==='string'&&Number.isFinite(Date.parse(s.created))&&
  [s.products,s.absent,s.failed].every(a=>Array.isArray(a)&&a.length<=10000),'快照格式或时间无效。');
 const by=new Map();
 function add(code,item){
  confirm(typeof code==='string'&&B.skuOK(code)&&!by.has(code),'快照中编号无效或重复。');by.set(code,item);
 }
 function checked(t){
  confirm(t&&(t.minimum===null||int(t.minimum))&&['model','brand','pack','state'].every(k=>typeof t[k]==='string'&&t[k].length<=1024),'快照中缺少字段或起购量无效。');
  return {model:clean(t.model),brand:clean(t.brand),pack:clean(t.pack),state:clean(t.state),minimum:t.minimum};
 }
 for(const p of s.products){
  const product=checked(p);
  if(p.channels!==undefined){
   confirm(Array.isArray(p.channels)&&p.channels.length<=30,'渠道记录过多或无效。');
   product.channels=p.channels.map(c=>({...checked(c),time:clean(c.time),provider:clean(c.provider)}));
  }
  if(p.channelsFailed)product.channelsFailed=true;
  add(p.sku,product);
 }
 for(const code of s.absent)add(code,{error:'商城未收录'});
 for(const code of s.failed)add(code,{error:'查询失败'});
 return by;
}
function audit(needs,snapshot,cart=null){
 const parts=indexSnapshot(snapshot),codes=new Set(needs.map(n=>n.sku));
 const inCart=new Map((cart??[]).map(c=>[c.sku,c]));
 const extras=(cart??[]).filter(c=>!codes.has(c.sku));
 const lines=needs.map(n=>{
  const d=parts.get(n.sku),c=inCart.get(n.sku),issues=[],notes=[];
  const line={...n,issues,notes};let identity=true;
  const bad=t=>{issues.push(t);identity=false};
  if(!d||d.error)bad(d?.error||'快照中无此料号');
  else{
   const {model,brand,pack,state,minimum}=d;
   line.detail={model,brand,pack,state,minimum};
   for(const [field,label] of [['model','型号'],['brand','品牌'],['pack','商品封装']]){
    if(!d[field])bad('商城未列'+label);
    else if(n[field]&&!match(n[field],d[field]))bad(label+'与商城不符');
    else if(!n[field])notes.push('未提供'+label+'对照');
   }
   if(!minimum)issues.push('默认起购量待查');
   else if(minimum>n.need)notes.push('默认起购量多出 '+(minimum-n.need)+' 件');
   if(!ready(state))notes.push('商城主条目'+(state||'库存状态未知'));
   if(d.channelsFailed)issues.push('渠道查询失败或中断');
   else if(!d.channels&&(!ready(state)||!minimum||minimum>n.need))notes.push('此快照没有适用于当前用量的渠道查询记录');
   if(d.channels&&identity){
    const chosen=d.channels.filter(v=>match(v.model,model)&&v.minimum&&ready(v.state)&&
      (!minimum||!ready(state)||v.minimum<minimum)&&(!v.pack||match(v.pack,pack)))
     .sort((a,b)=>a.minimum-b.minimum||Number(match(b.brand,brand))-Number(match(a.brand,brand)));
    if(chosen.length){
     const ch=chosen[0];line.alternative={...ch,verify:!match(ch.brand,brand)||!match(ch.pack,pack)};
     notes.push('另有同型号 '+ch.minimum+' 件起渠道，需核对品牌、封装与渠道总价');
    }
   }
  }
  if(cart){
   if(!c){issues.push('购物车未找到');line.short=n.need}
   else{
    line.cart=c;
    const channel=c.id!==n.sku;
    if(channel){
     if(!/^[PZ]/.test(c.id))bad('购物车换成了另一 C 编号');
     else{
      notes.push('商城渠道号 '+c.id+'，需按包装核验');
      if(!c.model||!c.brand)bad('渠道号必须同时提供原始型号和品牌');
     }
    }
    if(d&&!d.error)for(const [field,label] of [['model','型号'],['brand','品牌'],['pack','商品封装']]){
     if(c[field]&&!match(c[field],d[field]))bad('购物车'+label+'不一致');
    }
    if(identity){
     line.short=Math.max(0,n.need-c.buy);line.surplus=Math.max(0,c.buy-n.need);
     if(line.short)issues.push('少 '+line.short+' 件');
     if(d.minimum){
      const base=Math.max(n.need,d.minimum);
      if(c.buy>base)notes.push('比默认最低参考量多 '+(c.buy-base)+' 件，请核对渠道起购量或包装倍数');
      if(c.buy<base&&!line.short)(channel?notes:issues).push('低于默认起购量，核实拆零渠道');
     }
     if(!ready(d.state))notes.push('订货能否履约须另行确认');
    }else notes.push('身份未确认，暂不抵扣净用量');
   }
  }
  line.identity=identity;
  return line;
 });
 const summary={parts:needs.length,units:total(needs,'need'),matched:lines.filter(l=>l.identity).length,
  aboveNeed:lines.filter(x=>x.detail?.minimum>x.need).length,
  noSpot:lines.filter(x=>x.detail&&!ready(x.detail.state)).length,
  smaller:lines.filter(l=>l.alternative&&l.detail?.minimum>l.alternative.minimum).length};
 if(cart)Object.assign(summary,{inCart:cart.length,cartUnits:total(cart,'buy'),cents:total(cart,'cents'),
  covered:lines.filter(l=>l.identity&&l.cart&&l.short===0).length,knownSurplus:lines.reduce((n,r)=>n+(r.surplus||0),0)});
 const ok=!extras.length&&lines.every(l=>!l.issues.length);
 return {scope:'quantity-identity-only',created:snapshot.created,summary,lines,extras,ok};
}
const usage=`node senseq.cjs --procurement --list 合购表.csv --replay 快照.json [--cart 购物车核对.csv] [--json]
node senseq.cjs --procurement 工程.eprj3 单板BOM.xlsx [--board 工程.enet 单板BOM.csv] [--extra C编号 数量] [--order 合购表.xlsx] --mcp [--save 新快照.json]
--replay 仅读本地快照。--mcp 明确启用已配置的立创商城 lcsc-agent 查询，只将立创 C 编号作为工具参数传出。不会加购或下单。
--cart 需要带原始编号、购物车编号、购买数量、小计的表格。渠道号还需型号和品牌。详见 PROCUREMENT.md。`;
function parse(args){
 const flags={},board=[];
 for(let i=0;i<args.length;i++){
  const k=args[i];
  if(!['--list','--cart','--mcp','--replay','--save','--json'].includes(k)){board.push(k);continue}
  if(Object.hasOwn(flags,k))throw Error('重复参数 '+k);
  if(k==='--json'||k==='--mcp')flags[k]=true;
  else {const v=args[++i];confirm(v&&!v.startsWith('--'),'缺少参数 '+k);flags[k]=v}
 }
 const online=!!flags['--mcp'],replay=flags['--replay'],save=flags['--save'];
 confirm(online!==!!replay,'请明确选择 --replay 本地快照或 --mcp 只读查询。');
 confirm(Boolean(flags['--list'])!==!!board.length,'请提供工程与原生 BOM，或单独用 --list 指定合购表。');
 if(save){
  confirm(online&&/\.json$/i.test(save),'--save 仅用于 --mcp 并需指定新的 JSON 路径。');
  confirm(!fs.existsSync(save),'不会覆盖已有文件。');
  confirm(fs.statSync(require('node:path').dirname(save)).isDirectory(),'请先创建快照目录。');
 }
 const needs=board.length?requirements(board):Array.from(listed(table(flags['--list'])).values());
 confirm(needs.length&&(!online||needs.length<=200),'物料为空或超过单次在线查询的 200 个编号上限。');
 const cart=flags['--cart']?readCart(table(flags['--cart'])):null;
 return {online,replay,save,needs,cart,json:!!flags['--json']};
}
function human(r){
 const s=r.summary;
 const out=['采购核对 · '+r.created,r.input==='consolidated'?'输入为合购表，未核对工程位号。':'已先核对工程和单板 BOM。','装配净用 '+s.parts+' 种 '+s.units+' 件。默认起购量超过净用量 '+s.aboveNeed+' 种，主条目无货或库存未明 '+s.noSpot+' 种。'];
 if(s.inCart!==undefined)out.push('购物车表内 '+s.inCart+' 行 '+s.cartUnits+' 件，商品小计 ¥'+(s.cents/100).toFixed(2)+'。按已核字段数量覆盖 '+s.covered+' / '+s.parts+' 种，已识别余量 '+s.knownSurplus+' 件。');
 for(const v of r.lines){
  const line=[v.sku,v.detail?.model||v.model,'需 '+v.need,'默认起购 '+(v.detail?.minimum||'待查')];
  if(v.cart)line.push('车内 '+v.cart.buy+' 件 ¥'+(v.cart.cents/100).toFixed(2)+' '+v.cart.mode);
  if(v.placements.length)line.push(v.placements.map(p=>'板'+p.index+' ×'+p.copies+' '+p.refs.join('、')).join(' / '));
  out.push(line.filter(Boolean).join('  '));
  if(v.issues.length)out.push('  待查  '+v.issues.join('。'));
  if(v.notes.length)out.push('  提示  '+v.notes.join('。'));
  if(v.alternative)out.push('  渠道线索  '+[v.alternative.provider,v.alternative.brand,v.alternative.time,v.alternative.pack||'渠道封装未注明'].filter(Boolean).join('  '));
 }
 for(const v of r.extras)out.push('非本单物料  '+v.sku+'  '+v.buy+' 件');
 out.push('核对范围限已提供字段。最低参考量不含包装倍数，渠道价、交期、实际库存和机械适配需另核。未加购、未下单。');
 return out.join('\n').replace(/[\x00-\x09\x0b-\x1f\x7f\u202a-\u202e\u2066-\u2069]/g,' ');
}
async function main(args){
 if(!args.length||args.includes('--help')){console.log(usage);return}
 const {online,replay,save,needs,cart,json}=parse(args);
 let data;
 if(online){
  console.error('已启用立创商城 MCP，只读查询 '+needs.length+' 个 C 编号。');
  data=await require('./procurement-mcp.cjs').withClient(request=>obtain(needs,request));
 }else data=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(fileBytes(replay,12*1024*1024)));
 const result=audit(needs,data,cart);
 result.input=args.includes('--list')?'consolidated':'placement-audit';
 if(save)fs.writeFileSync(save,JSON.stringify(data,null,1)+'\n',{flag:'wx'});
 console.log(json?JSON.stringify(result,null,2):human(result));
 if(!result.ok)process.exitCode=2;
}
module.exports={requirements,listed,readCart,projectDetail,obtain,indexSnapshot,audit,human,parse,main};
if(require.main===module)main(process.argv.slice(2)).catch(e=>{console.error(e.message);process.exitCode=1});
