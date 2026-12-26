'use strict';
// A bare number uses the unit printed next to its field. Attach a power
// of ten to the decimal literal before parsing to avoid a second rounding.
const DeskUnits=(()=>{
 const units={
  ohm:[['Ω',0],['R',0],['r',0],['欧',0],['欧姆',0],['ohm',0],['Ohm',0],['mΩ',-3],['毫欧',-3],['k',3],['K',3],['kΩ',3],['KΩ',3],['kohm',3],['kOhm',3],['千欧',3],['M',6],['MΩ',6],['MOhm',6],['兆欧',6],['GΩ',9],['TΩ',12]],
  uA:[['A',6],['a',6],['安',6],['安培',6],['mA',3],['ma',3],['毫安',3],['uA',0],['ua',0],['微安',0],['nA',-3],['na',-3],['纳安',-3]],
  V:[['V',0],['v',0],['伏',0],['伏特',0],['mV',-3],['mv',-3],['毫伏',-3],['uV',-6],['uv',-6],['微伏',-6]],
  mAh:[['mAh',0],['mah',0],['mAH',0],['毫安时',0],['Ah',3],['ah',3],['AH',3],['安时',3]],
  days:[['天',0],['日',0],['d',0],['D',0],['days',0],['day',0]],
  pct:[['%',0]]
 };
 units.mV=units.V.map(([s,p])=>[s,p+3]);
 const names={ohm:'Ω、kΩ 或 MΩ',uA:'µA、mA、nA 或 A',mV:'mV、V 或 µV',V:'V、mV 或 µV',mAh:'mAh 或 Ah',pct:'%',days:'天'};
 const rules=Object.fromEntries(Object.entries(units).map(([id,values])=>[id,new Map([['',0],...values])]));
 const ids={plPortV:'V',plPathV:'V',plPathErr:'V',rtOhms:'ohm',lfFastV:'V',lfFastGoal:'uA',lfFastI:'uA',lfCap:'mAh',lfDays:'days',lfRatio:'pct',lfProbe:'V',
  lfGoal:'uA',lfV:'V',lfI:'uA',lfVE:'mV',lfPE:'mV',lfTol:'pct',lfIE:'uA',
  plBudget:'uA',plMeasured:'uA',plDi:'uA',plDv:'V',plU0:'V',plU1:'V',plI0:'uA',plI1:'uA',
  sqBatV:'V',sqBatMAh:'mAh',sbCapacity:'mAh',sbUsable:'pct',sbDays:'days',sbV:'V',sbPeak:'V',sbTol:'pct',sbLoad:'uA'};
 function kind(id){
  if(Object.hasOwn(ids,id))return ids[id];
  if(/^(lfValue|plPin)\d+$/.test(id))return 'V';
  if(/^lfErr\d+$/.test(id))return 'mV';
  return '';
 }
 function parse(text,unit,label='数值'){
  if(!Object.hasOwn(rules,unit))throw Error('未指定可识别的单位。');
  const raw=String(text).trim();
  if(raw.length>80)throw Error(label+'过长，请只填一个读数。');
  let s=raw.replace(/[０-９Ａ-Ｚａ-ｚ．＋－％]/g,c=>String.fromCharCode(c.charCodeAt(0)-65248)).replace(/[μµ]/g,'u').replace(/−/g,'-').replace(/Ω/g,'Ω');
  if(unit==='ohm')s=s.replace(/^(\d+)([RrKkM])(\d+)Ω?$/,'$1.$3$2');
  const m=/^([+\-]?(?:\d+(?:\.\d*)?|\.\d+))(?:[eE]([+\-]?\d{1,4}))?[ \t\u00a0\u3000]*([a-zA-ZΩ%\u4e00-\u9fff]*)$/.exec(s);
  if(!m)throw Error(label+'需填写一个有限十进制数，可带单位 '+names[unit]+'。');
  const scale=rules[unit].get(m[3]);
  if(scale===undefined)throw Error(label+'的单位不符。请填 '+names[unit]+'，或只填数字。');
  const n=Number(m[1]+'e'+(Number(m[2]||0)+scale));
  if(!Number.isFinite(n)||n===0&&/[1-9]/.test(m[1]))throw Error(label+'超出数值范围。');
  return n;
 }
 return {kind,parse};
})();
if(typeof module!=='undefined'&&module.exports)module.exports=DeskUnits;
