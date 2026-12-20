'use strict';
const assert=require('node:assert/strict'),D=require('./senseq.cjs').data(),V=require('./revision.js');
const demo=id=>D.examples.find(x=>x.id===id),host=demo('host'),local=demo('local'),bad=demo('risk'),nominal=demo('nominal'),s=demo('supply');
const part=(raw,id)=>Object.values(raw.components).find(x=>x.props.Designator===id);
const pin=(raw,id,k)=>Object.values(part(raw,id).pinInfoMap).find(p=>p.number==k);
const modify=(raw,fn)=>{const d=structuredClone(raw);fn(d);return d};
const diff=(a,b,env=a.env,options)=>V.compare(a.raw,b.raw||b,env,D,options);
const item=(r,k)=>r.findings.find(x=>x.kind===k);
const from=(raw,name,to)=>{for(const c of Object.values(raw.components))for(const p of Object.values(c.pinInfoMap))if(p.net===name)p.net=to};
const pair=diff(host,local);
assert.equal(pair.totals.wires,2);assert.deepEqual(pair.changes.map(v=>v.part),['R3.1','R4.1']);
assert.equal(pair.counts.reduced,2);assert.equal(pair.counts.raised,0);assert.equal(pair.counts.unverified,0);
assert.equal(diff(local,host).counts.raised,2);
assert.equal(diff(host,host).counts.reduced,0);
for(const change of [
 r=>{part(r,'R3').props.DNP='yes'},
 r=>{pin(r,'R3',1).net=''},
 r=>{pin(r,'U2',3).net=''},
 r=>{part(r,'U2').props.DNP='true'},
 r=>{part(r,'U2').props['Manufacturer Part']='OTHER'},
 r=>{pin(r,'R3',1).net='UNSUPPLIED'},
 r=>{const t=part(r,'R3');delete r.components[Object.keys(r.components).find(k=>r.components[k]===t)]}
]){
 const result=diff(host,modify(host.raw,change));
 assert(result.findings.some(t=>t.ref.startsWith('U2.3')&&t.state==='unverified'),JSON.stringify(result.findings).slice(0,380));
 assert.equal(result.counts.reduced,0);
}
const renamed=diff(host,modify(host.raw,r=>from(r,'VHOST','VHOST2')));
assert.equal(renamed.totals.wires,0);assert.equal(renamed.renames.length,1);assert.equal(renamed.scoped,false);assert.equal(renamed.counts.reduced,0);
const res=diff(bad,nominal);assert.equal(res.counts.reduced,4);assert.equal(res.totals.fields,3);assert.equal(res.totals.wires,0);
assert.equal(diff(nominal,bad,bad.env).counts.raised,4);
assert.equal(diff(bad,nominal,{...bad.env,overrides:{R1:'3k'}}).counts.reduced,4);
const change=fn=>modify(s.raw,fn);
const lower=change(r=>{r.components.R21.props.Value='360k';r.components.R22.props.Value='240k'});
const before=JSON.stringify(s.raw),after=JSON.stringify(lower);
const low=diff(s,lower),br=item(low,'battery');
assert.equal(br.state,'reduced');assert(Math.abs(br.deltaUA+90)<1e-8);assert(Math.abs(br.deltaMAh30+64.8)<1e-8);
assert.equal(item(low,'supply').state,'remains');assert.equal(item(diff(s,lower,{}),'battery').deltaUA,null);
assert(Math.abs(item(diff(s,lower,{measuredUA:500,budgetUA:5},{batteryV:3.3}),'battery').deltaUA+49.5)<1e-8);
assert.equal(low.settings.measuredUA,undefined);
assert.equal(JSON.stringify(s.raw),before);assert.equal(JSON.stringify(lower),after);
assert.throws(()=>diff(s,lower,{}, {batteryV:-1}),/对比电压/);
const removed=diff(s,change(r=>delete r.components.R21));assert.equal(item(removed,'battery').state,'unverified');
const badLink=diff(s,change(r=>delete r.components.R15));assert.equal(item(badLink,'supply').state,'unverified');
const newSwitch=diff(s,change(r=>r.components.S12.props['Contact Current']='1A'));assert.equal(item(newSwitch,'supply').state,'reduced');
const unknown=diff(s,change(r=>delete r.components.S12.props['Contact Current']));assert.equal(item(unknown,'supply').state,'unverified');
const noMatch=diff(s,change(r=>r.components.U27.props['Manufacturer Part']='DIFFERENT'));assert.equal(item(noMatch,'supply').state,'unverified');
const notes=V.markdown('old','<script>',pair);assert(!notes.includes('<script>'));assert(notes.includes('R3.1'));
const flip=diff(s,change(r=>{
 const u=r.components.R21;[u.pinInfoMap[1].net,u.pinInfoMap[2].net]=[u.pinInfoMap[2].net,u.pinInfoMap[1].net];
}));
assert.equal(flip.totals.wires,2);assert.equal(item(flip,'battery').state,'remains');
for(const key of [null,{},[],{components:{}},{format:'SPICE'}])assert.throws(()=>diff(host,key||{}));
for(let i=1;i<=42;i++){
 const raw=change(r=>{
  for(const [id,val] of [['R21',36000],['R22',24000]])r.components[id].props.Value=String(val*i);
  from(r,'SENSE','Alias'+i);r.components=Object.fromEntries(Object.entries(r.components).reverse());
 });
 const x=diff(s,raw),r=item(x,'battery');assert.equal(x.renames.length,1);assert.equal(x.totals.wires,0);
 assert(Math.abs(r.deltaUA-(100/i-100))<1e-7);
}
console.log('PASS · two EDA pairs, reversed changes, missing models, rewire vs rename, lost returns, fixed ratios, 42 value/label variants.');
