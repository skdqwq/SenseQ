'use strict';
// Match physical positions before summing order quantities. A transposition
// may preserve both the shopping list and the series current.
const path=require('node:path');
const {table,fileBytes}=require('./bom-table.cjs');
const {readProject}=require('./project-reader.cjs'),R=require('./engine.js');
const text=v=>v==null?'':String(v).trim();
const upper=v=>text(v).toUpperCase();
const same=(a,b)=>Math.abs(a-b)<=1e-10*Math.max(1e-10,Math.abs(a),Math.abs(b));
const aliases={
 ref:['Designator','位号','元件位号'],qty:['Quantity','Qty','数量','装配用量','总用量','用量'],
 sku:['Supplier Part','Supplier ID','LCSC Part #','LCSC Part','立创编号','商品编号','供应商编号','立创商城编号'],
 part:['Manufacturer Part','Manufacturer Part Number','MPN','订货型号','厂家型号','制造商编号','制造商型号','型号'],
 maker:['Manufacturer','品牌','制造商'],value:['Value','值','规格或阻值'],comment:['Comment','标称值'],
 footprint:['Footprint','封装','板上封装']
};
function source(file,page){
 if(/\.eprj3$/i.test(file))return readProject(file,page).raw;
 if(!/\.(enet|json)$/i.test(file)||page)throw Error('工程入口支持 .eprj3 或 .enet，--page 只用于 .eprj3。');
 return json(file);
}
function json(file){return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(fileBytes(file,32*1024*1024)))}
function number(s,max=100000000){
 if(!/^[1-9]\d*$/.test(s)||+s>max)throw Error('数量应为 1 至 '+max+' 的整数，收到 '+text(s).slice(0,30));
 return Number(s);
}
function columns(rows,order){
 const [names,...data]=rows,positions={},headers=names.map(upper);
 for(const [field,keys] of Object.entries(aliases)){
  const cols=headers.flatMap((s,i)=>keys.map(upper).includes(s)?[i]:[]);
  if(cols.length>1)throw Error(keys[0]+' 有多列，无法确定应读取哪一列。');
  if(cols.length)positions[field]=cols[0];
 }
 for(const k of order?['sku','qty']:['ref','qty','sku']){
  if(positions[k]==null)throw Error('缺少 '+aliases[k][0]+' 列。'+(order?'请用含商品编号及数量的合购表。':'单板请用带位号的原生 BOM。'));
 }
 const read=data.map((row,i)=>{
  const o={line:i+2};
  for(const [field,at] of Object.entries(positions))o[field]=text(row[at]);
  o.sku=upper(o.sku);o.qty=number(o.qty);
  return o;
 });
 return read;
}
const skuOK=sku=>/^C[1-9]\d{0,13}$/.test(sku);
const compare=(a,b)=>String(a).localeCompare(String(b),'en',{numeric:true});
function splitRefs(s){
 const ids=s.split(/[,，、;；\s]+/u).filter(Boolean);
 if(!ids.length||ids.some(k=>k.length>100||/[~:]/.test(k)||/\d[-–—](?:[A-Za-z]+\d|\d)/.test(k)))throw Error('位号为空或使用范围缩写，请逐项导出。');
 return ids;
}
function projectImpact(raw,config,changed,block){
 if(!changed.size||!config)return null;
 if(block)return {unavailable:'存在位号、数量或数值歧义，暂不推算。'};
 if(config.overrides&&Object.keys(config.overrides).length)return {unavailable:'条件内已有改值，需先明确电阻基准。'};
 if(!config.meterNet||!config.sleep)return {unavailable:'请在配置中确认 meterNet 与 sleep 工况。'};
 if([...changed.values()].some(x=>x.before<=0||x.after<=0))return {unavailable:'涉及短接或拓扑变化，请先核对连接。'};
 const power=require('./power.js'),refs=require('./facts.json'),catalog=require('./catalog.json');
 const solve=overrides=>power.inspect(raw,{...config,overrides},refs,catalog).power.passive;
 const a=solve({}),b=solve(Object.fromEntries([...changed].map(([id,v])=>[id,v.label])));
 if(!Number.isFinite(a.ua)||!Number.isFinite(b.ua)||!a.meter||a.meter!==b.meter)return {unavailable:'当前配置未提供可比较的供电和接表边界。'};
 function active(p){
  const map=new Map();
  for(const branch of p.branches)if(branch.rail===p.meter)for(const flow of branch.flows||[]){
   if(!flow.added&&changed.has(flow.id))map.set(flow.id,flow);
  }
  return map;
 }
 const old=active(a),next=active(b),drops=[],outside=[];
 for(const [ref,c] of changed){
  const u=old.get(ref),v=next.get(ref);
  if(!u||!v||![u.drop,v.drop,u.ohms,v.ohms].every(Number.isFinite)||!same(u.ohms,c.before)||!same(v.ohms,c.after)){
   outside.push(ref);continue;
  }
  drops.push({ref,from:u.from,to:u.to,beforeV:u.drop,afterV:u.from===v.from&&u.to===v.to?v.drop:-v.drop});
 }
 if(!drops.length)return {unavailable:'改动电阻未落在本工况接表网络的已求解支路中。',outside};
 return {meter:a.meter,model:'只将 BOM 阻值代入原接线与工况，计算接表网络的已建模支路。未包含整板实测。',beforeUA:a.ua,afterUA:b.ua,deltaUA:b.ua-a.ua,drops,outside,
  unresolved:[...new Set([...a.unknownNodes,...b.unknownNodes,...a.ignored,...b.ignored])]};
}
function checkBoard(raw,rows,config){
 const src=raw?.netlist||raw?.sch||raw,items=R.itemList(src),props=new Map(Object.values(src.components).map(t=>[text(t.props.Designator||t.props['位号']),t.props]));
 const parts=new Map(items.map(t=>[t.id,t])),positions=new Map(),changed=new Map(),issues=[],needs=new Map();
 let excluded=0,expected=0,structural=false;
 const note=(kind,ref,expected,found)=>issues.push({kind,ref,expected:expected??'',found:found??''});
 for(const line of columns(rows,false)){
  const ids=splitRefs(line.ref);
  if(ids.length!==line.qty){note('行数量',line.ref,ids.length,line.qty);structural=true}
  for(const id of ids){
   if(positions.size>=10000&&!positions.has(id))throw Error('BOM 中超过 10000 个位号。');
   if(positions.has(id)){note('重复位号',id,positions.get(id).line,line.line);structural=true}
   else positions.set(id,line);
   if(!parts.has(id)){note('多余位号',id,'不在工程中',line.sku);structural=true}
  }
 }
 for(const item of items){
  const id=item.id,p=props.get(id),row=positions.get(id);
  const omit=item.dnp||/^(no|false|0|否)$/i.test(text(p['Add into BOM']));
  if(omit){
   excluded++;
   if(row){note('不装或不入表',id,'不应计入',row.sku);structural=true}
   continue;
  }
  expected++;
  if(!skuOK(item.sku))note('工程料号待核',id,'立创 C 编号',item.sku);
  else {
   const need=needs.get(item.sku)||{qty:0,makers:new Set(),parts:new Set(),ratings:new Set(),refs:[]};
   if(item.kind==='R'&&item.ohm!=null)need.ratings.add(item.ohm.toPrecision(12)+' Ω');
   if(item.kind==='C'&&item.uf!=null)need.ratings.add(item.uf.toPrecision(12)+' µF');
   need.qty++;need.refs.push(id);
   if(item.part)need.parts.add(item.part);
   if(p.Manufacturer)need.makers.add(upper(p.Manufacturer));
   needs.set(item.sku,need);
  }
  if(!row){note('漏位号',id,item.sku,'BOM 中缺少');structural=true;continue}
  if(!skuOK(row.sku)||row.sku!==item.sku)note('立创编号',id,item.sku||'待指定',row.sku);
  for(const [field,design,actual]of [['订货型号',item.part,row.part],['板上封装',item.boardPack,row.footprint],['品牌',p.Manufacturer,row.maker]]){
   if(!text(design)||!text(actual))note(field+'待核',id,design,actual);
   else if(upper(design)!==upper(actual))note(field,id,design,actual);
  }
  if(item.kind!=='R'&&item.kind!=='C')continue;
  const res=item.kind==='R',read=res?R.resistance:R.capUF,label=res?'阻值':'容值';
  const before=res?item.ohm:item.uf,token=text(row.value)||text(row.comment);
  const after=read(token),comment=read(row.comment);
  if(!Number.isFinite(before)||!Number.isFinite(after)||(row.value&&Number.isFinite(comment)&&!same(comment,after))){
   note(label+'待核',id,item.original,[row.value,row.comment].filter(Boolean).join(' / '));if(res)structural=true;continue;
  }
  if(!same(before,after)){
   note(label,id,item.original,token);
   if(res)changed.set(id,{before,after,label:token});
  }
 }
 for(const [code,need] of needs){
  if(need.parts.size>1||need.makers.size>1)note('同一编号对应多个型号或品牌',need.refs.join(','),code,[...need.parts,...need.makers].join(' / '));
 }
 return {expected,excluded,seen:positions.size,issues,impact:projectImpact(src,config,changed,structural),needs};
}
function consolidate(boards,extras,cart){
 const need=new Map(),ordered=new Map(),identity=new Map(),issues=[];
 const add=(k,n)=>need.set(k,(need.get(k)||0)+n);
 for(const {needs,copies} of boards)for(const [sku,q]of needs){
  add(sku,q.qty*copies);
  const s=identity.get(sku)||{makers:new Set(),parts:new Set(),ratings:new Set()};
  for(const k of ['makers','parts','ratings'])for(const v of q[k])s[k].add(v);
  identity.set(sku,s);
 }
 for(const [sku,id]of identity){
  if(boards.length>1&&(id.parts.size>1||id.makers.size>1))issues.push({kind:'型号或品牌冲突',sku,found:[...id.parts,...id.makers].join(' / ')});
  if(id.ratings.size>1)issues.push({kind:'同一料号的电气值冲突',sku,found:[...id.ratings].map(s=>s.replace(/^([\d.e+-]+) /,(_,n)=>Number(n)+' ')).join(' / ')});
 }
 for(const [sku,qty]of extras){
  if(!skuOK(sku))throw Error('散件请提供立创 C 编号。');
  add(sku,number(qty));
 }
 if(cart){
  for(const r of columns(cart,true)){
   if(!skuOK(r.sku))throw Error('合购表第 '+r.line+' 行的立创编号不完整。');
   if(ordered.has(r.sku))issues.push({kind:'合购表重复料号',sku:r.sku,found:r.line});
   ordered.set(r.sku,(ordered.get(r.sku)||0)+r.qty);
   const id=identity.get(r.sku);
   for(const [field,k,label]of [['part','parts','合购型号'],['maker','makers','合购品牌']]){
    if(id?.[k].size&&r[field]&&!id[k].has(upper(r[field])))issues.push({kind:label,sku:r.sku,expected:[...id[k]].join(' / '),found:r[field]});
   }
  }
 }
 const lines=[...new Set([...need.keys(),...ordered.keys()])].sort(compare).map(sku=>{
  const expected=need.get(sku)||0,found=ordered.get(sku)||0;
  if(cart&&expected!==found)issues.push({kind:found<expected?'少配':'多配',sku,expected,found});
  return {sku,expected,...(cart?{found}:{})};
 });
 return {checked:!!cart,lines,issues,units:[...need.values()].reduce((a,b)=>a+b,0)};
}
const usage=`node bom-check.cjs 工程.eprj3 单板BOM.xlsx [--config 条件.json] [--copies 块数]
  [--board 另一工程.enet 另一单板BOM.csv --copies 块数] [--extra C编号 数量] [--order 合购表.xlsx] [--json]
按位号复核，每块板可指定 --page 图页UUID。默认每种装 1 块，--extra 为本单散件总数。
离线读取 .eprj3 或 .enet，支持嘉立创原生单页 XLSX、UTF-16 或 UTF-8 CSV。不会下单。`;
function parse(args){
 const boards=[],extras=[];let cur,order;
 let index=0;
 function take(){
  const v=args[index++];if(!v||v.startsWith('--'))throw Error('缺少参数。'+usage);return v;
 }
 function board(){
  cur={design:take(),bom:take()};boards.push(cur);
  if(boards.length>64)throw Error('请分批核对，每批可含 64 个工程。');
 }
 board();
 while(index<args.length){
  const flag=args[index++];
  if(flag==='--board')board();
  else if(flag==='--extra')extras.push([upper(take()),number(take())]);
  else if(flag==='--json')continue;
  else if(flag==='--order'&&!order)order=take();
  else if(['--copies','--page','--config'].includes(flag)&&!Object.hasOwn(cur,flag.slice(2))){
   cur[flag.slice(2)]=flag==='--copies'?number(take(),9999):take();
  }else throw Error('未知或重复参数 '+flag);
 }
 return {boards,extras,order};
}
function inspect(args){
 const opts=parse(args);
 const boards=opts.boards.map((b,i)=>{
  const data=checkBoard(source(b.design,b.page),table(b.bom),b.config?json(b.config):undefined);
  return {index:i+1,design:path.basename(b.design),bom:path.basename(b.bom),copies:b.copies||1,...data};
 });
 const order=opts.order?table(opts.order):null;
 const cart=consolidate(boards,opts.extras,order);
 const match=!boards.some(t=>t.issues.length)&&!cart.issues.length;
 return {match,boards,cart,order,extras:opts.extras};
}
function audit(args){
 const {match,boards,cart,extras}=inspect(args);
 return {match,boards:boards.map(({needs,...o})=>o),cart,extras};
}
function human(r){
 const lines=[],fmt=x=>String(Number(x.toFixed(4))),show=v=>v==null||v===''?'未填':String(v);
 function report(issues){
  for(const t of issues.slice(0,40)){
   const detail=t.kind==='重复位号'?'第 '+t.expected+' 和 '+t.found+' 行':t.expected==null?show(t.found):'应为 '+show(t.expected)+'，表内 '+show(t.found);
   lines.push('  '+t.kind+'  '+(t.ref||t.sku)+'  '+detail);
  }
  if(issues.length>40)lines.push('  另有 '+(issues.length-40)+' 项，使用 --json 查看全部。');
 }
 for(const o of r.boards){
  lines.push('['+o.index+'] '+o.design+' × '+o.copies+'  '+o.bom+'  应装 '+o.expected+' 个，表内 '+o.seen+' 个，排除 '+o.excluded+' 个，待核 '+o.issues.length+' 项');
  report(o.issues);
  const h=o.impact;
  if(h?.unavailable)lines.push('  '+h.unavailable);
  else if(h){
   lines.push('  '+h.model,'  '+h.meter+'  '+fmt(h.beforeUA)+' → '+fmt(h.afterUA)+' µA，变化 '+fmt(h.deltaUA)+' µA');
   for(const v of h.drops)lines.push('  '+v.ref+'（'+v.from+' → '+v.to+'）压降 '+fmt(v.beforeV)+' → '+fmt(v.afterV)+' V');
   if(h.outside.length||h.unresolved.length)lines.push('  未纳入或未求解 '+[...h.outside,...h.unresolved].join('、'));
  }
 }
 const c=r.cart;
 lines.push((c.checked?'已核对合购表':'未提供合购表')+'，按已知编号和散件合计 '+c.lines.filter(t=>t.expected).length+' 种、'+c.units+' 件。');
 report(c.issues);
 lines.push((r.match?'已检查字段一致。':'存在差异或资料不足。')+'未检查库存、替代料等效性、封装尺寸和实物。');
 return lines.join('\n').replace(/[\x00-\x09\x0b-\x1f\x7f]/g,' ');
}
if(require.main===module){
 const args=process.argv.slice(2);
 if(!args.length||args.includes('--help'))console.log(usage);
 else try{
  const r=audit(args);console.log(args.includes('--json')?JSON.stringify(r,null,2):human(r));
  if(!r.match)process.exitCode=2;
 }catch(e){console.error(String(e.message).replace(/[\x00-\x1f\x7f]/g,' '));process.exitCode=1}
}
module.exports={audit,checkBoard,consolidate,human,inspect,columns,skuOK};
