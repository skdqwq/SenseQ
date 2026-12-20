'use strict';
const fs=require('node:fs'),assert=require('node:assert/strict'),path=require('node:path');
const L=require('./rail-names.js'),S=require('./analysis.js'),D=require('./senseq.cjs').data();
const T=require('./triage.js'),B=require('./labbook.js');
const src=JSON.parse(fs.readFileSync(path.join(__dirname,'examples/rails/SenseQ.enet'),'utf8'));
const analyze=(data,v={})=>S.run(data,v,D),group=(data,v={})=>analyze(data,v).preflight.railNames;
const part=(id,pins,props={})=>({props:{Designator:id,...props},pinInfoMap:Object.fromEntries(pins.map(([n,name,net])=>[n,{number:String(n),name,net}]))});
const make=xs=>({components:Object.fromEntries(xs.map((x,i)=>['i'+i,x]))});
const bridge=(id,a,b,value,props)=>part(id,[[1,'1',a],[2,'2',b]],{Value:value,...props});
const get=(data,id)=>Object.values(data.components).find(x=>x.props.Designator===id);
const replace=(d,name,next)=>{for(const u of Object.values(d.components))for(const p of Object.values(u.pinInfoMap))if(p.net===name)p.net=next;return d};
for(const s of ['3V3','+3.3V','3.30V','03v300','3V3_VOICE','+3V3_MCU','VCC_3V3','AVDD_3.3V','3V3_AUX'])assert.equal(L.mV(s),3300,s);
for(const s of ['+5.000V','5V0','5V','VDD_5V'])assert.equal(L.mV(s),5000,s);
for(const s of ['GND','-3V3','−3.3V','VBAT','2.4','0V','PB3','3V3_EN','V3.3','USB_V1.0','+3V3_SDA','JS3V3','1V8003','1.8033V','3V3/5V','3V3+','U2.3','R3V3','3V3_NC','5V\t'])assert.equal(L.mV(s),null,s);
assert.equal(L.mV('0V95'),950);assert.equal(L.mV('1V8'),1800);
const before=JSON.stringify(src),z=analyze(src);assert.equal(JSON.stringify(src),before);
const [g]=z.preflight.railNames;
assert.equal(g.mv,3300);assert.equal(g.groups,2);assert.deepEqual(g.links,[]);assert.deepEqual(g.bridges,[]);
assert.deepEqual(g.common.map(x=>x.via),[['R70']]);
assert.deepEqual(g.members.map(t=>[t.name,t.count,t.pins[0].pin,t.branches[0]]),
 [['3.3V',3,'U72.3','3.3V → R72 → LED72 → GND'],['3V3',3,'U71.3','3V3 → R71 → LED71 → GND']]);
assert.equal(z.preflight.indicators.groups.length,2);
assert(z.preflight.indicators.groups.every(t=>!t.result));assert.equal(T.run(z,{}).measured,null);
const md=B.checklist('fixture',z,T.run(z,{}),{});
for(const s of ['同电压标注','U71.1','U72.1','R70','LED71','LED72','确认并联条件'])assert(md.includes(s));
const read=extras=>group({components:{...src.components,...make(extras).components}})[0];
const r0=bridge('R80','3.3V','3V3','0R');
const link=read([r0]);assert.equal(link.groups,1);
assert.deepEqual(link.links,[{from:'3.3V',to:'3V3',via:['R80'],extra:0,kind:'zero'}]);
assert.match(L.describe(link).join(' '),/存在零欧通路/);
for(const props of [{DNP:'true'},{Populate:'0'},{Value:'10K'},{Value:'?'}]){
 const r=structuredClone(r0);Object.assign(r.props,props);
 const result=read([r]);assert.equal(result.groups,2);assert(!result.links.length);
 if(props.Value==='10K')assert.equal(result.bridges[0].ohm,1e4);else assert(!result.bridges.length);
}
const extra=[bridge('R79','3.3V','STAGE','0R'),bridge('L91','3V3','STAGE','10uH')],l=read(extra);
assert.equal(l.links[0].kind,'dc');assert.deepEqual(l.links[0].via,['R79','L91']);
const opened=structuredClone(src);get(opened,'R70').props.DNP='1';
assert(!group(opened)[0].common.length);
const renamed=replace(replace(structuredClone(src),'3V3','3V3_VOICE'),'3.3V','3V3_MCU');
assert.equal(group(renamed)[0].groups,2);
assert.deepEqual(group(replace(structuredClone(src),'3V3','3.3V')),[]);
assert.deepEqual(group(replace(structuredClone(src),'3V3','1V8')),[]);
const levels=analyze(src,{rails:{'3V3':3.15,'3.3V':3.45}});
assert.equal(levels.analysis.nominal.volts['3V3'],3.15);assert.equal(levels.analysis.nominal.volts['3.3V'],3.45);
const mod=part('U90',Array.from({length:18},(_,i)=>[i+1,['VCC','GND','3V3'][i]||'IO',['5V','GND','3V3'][i]||'']),{DeviceName:'SU-03T V1.6'});
const other=part('U91',[[1,'VIN','5V'],[2,'AUX','3.3V']]);
const checkHint=q=>group(make([q,other]))[0].members.flatMap(t=>t.hints);
assert.match(checkHint(mod)[0].url,/#page=7$/);assert.match(checkHint(mod)[0].text,/若实物为 V1.6/);
for(const change of [u=>u.props['Manufacturer Part']='OTHER',u=>u.props.DeviceName='SU-03T-X',u=>u.pinInfoMap[3].name='CLK',
 u=>u.pinInfoMap[2].name='NC',u=>u.pinInfoMap[1].name='ADDR',u=>delete u.pinInfoMap[17]]){
 const y=structuredClone(mod);change(y);assert.deepEqual(checkHint(y),[]);
}
const many=make(Array.from({length:14},(_,i)=>part('J'+i,[[1,'A',i+1+'V'],[2,'B',i+1+'.0V']])));
assert.equal(group(many).length,12);assert(analyze(many).preflight.notes.some(s=>s.includes('前 12 组')));
console.log('PASS · original names and independent voltages, shared input, DNP, R/L links, aliases, pin checks, hint bounds.');
