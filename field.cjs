'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),{isDeepStrictEqual:equal}=require('node:util');
const F=require('./field.js'),D=require('./senseq.cjs'),S=require('./analysis.js'),B=require('./labbook.js'),T=require('./triage.js');
const hash=x=>crypto.createHash('sha256').update(x).digest('hex');
const json=x=>JSON.stringify(x,null,2)+'\n';
const canonical=x=>JSON.stringify(x,(k,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.keys(v).sort().map(key=>[key,v[key]])):v);
const idOK=t=>typeof t==='string'&&/^[a-zA-Z][a-zA-Z0-9_-]{1,23}$/.test(t);
const local=name=>fs.readFileSync(path.join(__dirname,name),'utf8');
const read=(f,limit=32)=>{if(!fs.statSync(f).isFile()||fs.statSync(f).size>limit*1048576)throw Error('文件应小于 '+limit+' MiB');return fs.readFileSync(f)};
const parse=buf=>JSON.parse(buf.toString('utf8').replace(/^\uFEFF/,''));
const newFile=(name,body)=>fs.writeFileSync(name,body,{flag:'wx'});
function topology(r){
 return hash(canonical(r.analysis.circuit.parts.map(t=>[t.id,t.kind,t.pins.map(p=>[String(p.no),p.net]).sort()]).sort()));
}
function planFrom(input,id,stamp){
 if(!idOK(id))throw Error('匿名编号请用字母开头的 2 至 24 位字母、数字、横线或下划线');
 const d=parse(input),s=d.session||{},e=d.settings,pack=D.data();
 if(d.intakeId!=null&&d.intakeId!==id)throw Error('匿名编号与原交样包不符');
 if(!['SenseQ 2.1','SenseQ 2.2','SenseQ 2.3','SenseQ 2.4','SenseQ 2.5','SenseQ 2.6','SenseQ 2.7','SenseQ 2.8','SenseQ 2.9','SenseQ 2.10','SenseQ 2.11','SenseQ 2.12','SenseQ 2.13','SenseQ 2.14','SenseQ 2.15'].includes(d.version)||s.schema!==2||!s.raw||s.id!=='input'||!e||e.mux||!d.triage)throw Error('请提供用 CLI 读取网表后生成的 SenseQ 2.1 至 2.15 首轮 JSON');
 if(e.isolation?.readings?.length||e.isolation?.totalUA!=null)throw Error('首轮不能包含已筛选的测点记录');
 if(d.records&&Object.keys(d.records).length||s.book?.records?.length||s.book?.after||e.experiments?.length||e.repeatUA!=null||d.triage?.history?.length||d.triage?.comparison)throw Error('首轮不能包含干预、复测或之前的试验，请使用揭晓前的原始输入');
 const book=B.read(s.book||{}),log=B.log(s.log),fw=B.firmware(d.firmware);
 const r=S.run(s.raw,e,pack),q=T.run(r,e,{...book,sim:s.sim===true,log,fw});
 if(!equal(q.queue.map(t=>t.key),d.triage.queue)||q.scope!==d.triage.scope||q.measured!==d.triage.measured||q.budget!==d.triage.budget)throw Error('首轮记录与当前规则复算不符，需核实原始版次和文件');
 if(!Number.isFinite(q.measured)||!Number.isFinite(q.budget)||!Number.isFinite(e.errorUA))throw Error('请明确目标、基准读数和单次电流误差。使用 CSV 均值需先确认同工况');
 if(!q.queue.length||q.settled||q.budgetState!=='over')throw Error('当前数据无法确认超标，请先核实误差和完整的测量窗口');
 const board=topology(r);
 const bundled=pack.examples.filter(t=>!!t.raw).some(t=>topology(S.run(t.raw,t.env,pack))===board);
 const practice=!!(id.toUpperCase()==='PRACTICE'||bundled||q.simulation||log?.synthetic||fw?.synthetic||d.publicSource||d.recordType==='simulation');
 const meter=e.meterNet||'整板，位置须另记';
 const top=q.queue.map((t,i)=>({rank:i+1,title:t.title,kind:t.kind,points:t.points,why:t.why,test:t.test,expected:t.expected,
   actionable:['branch','pad','trace','mode','control','limit','battery'].includes(t.kind)||t.kind==='wave'&&!!t.matches?.length}));
 const build=hash(['analysis.js','project-files.js','project-reader.cjs','supply.js','divider.js','reserve.js','standby.js','rail-names.js','indicators.js','power-off.js','isolation-network.js','isolation-policy.js','isolation-split.js','isolation-pair.js','isolation-load.js','isolation.js','preflight.js','engine.js','reading-bounds.js','bursts.js','current.js','logic.js','meter.js','probe.js','pathfinder.js','power.js','power-modes.js','timing.js','triage.js','field.cjs','field.js'].map(f=>local(f).replace(/\r\n/g,'\n')).join('\n'));
 const frozen={format:F.format,version:d.version,id,at:stamp,build,board,practice,
  inputSHA256:hash(input),inputKey:hash(canonical([board,q.scope,meter,q.measured,q.budget])),scope:q.scope,meter,
  beforeUA:q.measured,targetUA:q.budget,errorUA:e.errorUA,top};
 return {frozen,sha256:hash(canonical(frozen))};
}
function checkSeal(input,seal){
 const old=seal?.frozen;
 if(!old||!Number.isFinite(Date.parse(old.at))||hash(input)!==old.inputSHA256||hash(canonical(old))!==seal.sha256)throw Error('首轮摘要或原始文件已改变');
 const again=planFrom(input,old.id,old.at);
 if(!equal(again,seal))throw Error('当前程序无法复现已封存的首轮结果，请用原版本检查');
 return true;
}
function html(seal){
 const safe=JSON.stringify(seal).replace(/[<>&\u2028\u2029]/g,ch=>'\\u'+ch.charCodeAt(0).toString(16).padStart(4,'0'));
 return local('field.html').replace('/* FROZEN */',()=>safe).replace('/* LOGIC */',()=>local('reading-bounds.js')+'\n;\n'+local('field.js'));
}
function writeKit(input,id,dest){
 if(!dest||fs.existsSync(dest))throw Error('请使用全新的存档目录，已有内容不会覆盖');
 const seal=planFrom(input,id,new Date().toISOString());
 const page=html(seal);
 fs.mkdirSync(path.dirname(path.resolve(dest)),{recursive:true});fs.mkdirSync(dest);
 for(const [n,data] of [['input.json',input],['first.json',json(seal)],['index.html',page]])newFile(path.join(dest,n),data);
 console.log(id,seal.frozen.practice?'仅演练，不计入实板':'待提供方独立确认',seal.frozen.top.length+' 项');
 console.log('请在揭晓前将 first.json 交给提供方独立保管。摘要',seal.sha256);
 console.log('双击',path.join(dest,'index.html'),'填写测量和揭晓结果。整个目录仅供本地使用。');
}
function loadKit(dir,verdict){
 const seal=parse(read(path.join(dir,'first.json'),1));
 checkSeal(read(path.join(dir,'input.json')),seal);
 const entry=parse(read(verdict,1));
 if(!entry?.draft&&(!Number.isFinite(Date.parse(entry?.reviewedAt))||Date.parse(entry.reviewedAt)<Date.parse(seal.frozen.at)))throw Error('需要在冻结之后导出的揭晓记录，请核对本地时间');
 return {seal,entry};
}
async function main(args){
 const [action,a,b,c]=args;
 if(action==='--freeze'&&args.length===4)return writeKit(read(a),b,c);
 if(action==='--score'&&a&&b&&args.length%2===1){
  const all=[];
  for(let j=1;j<args.length;j+=2)all.push(loadKit(args[j],args[j+1]));
  const report=F.summarize(all);
  console.log(json(report));console.log(report.eligible?'提供方确认的前三项命中 '+report.hits+' / '+report.eligible:'没有合格的实板样本，不计算命中率。');
  return;
 }
 if(action==='--practice'&&a&&args.length===2){
   const env={...require('./examples/standby.json'),measuredUA:320};
   const pack=D.data(),e=pack.examples.find(t=>t.id==='standby'),r=S.run(e.raw,env,pack),book=B.read();
   const triage=T.summary(T.run(r,env,book));
   const s={version:r.version,settings:env,triage,session:{schema:2,id:'input',raw:e.raw,book}};
   return writeKit(Buffer.from(json(s)),'PRACTICE',a);
 }
 if(action&&action!=='--help')throw Error('参数不完整。请执行 node field.cjs --help');
 console.log('node field.cjs --practice out/practice\nnode field.cjs --freeze 首轮.json B01 out/B01\nnode field.cjs --score out/B01 B01-result.json [out/B02 B02-result.json ...]');
}
if(require.main===module)main(process.argv.slice(2)).catch(e=>{console.error(e.message);process.exitCode=1});
module.exports={planFrom,checkSeal,loadKit,writeKit,main};
