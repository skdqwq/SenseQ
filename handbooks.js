'use strict';
// Text-layer rules pinned to manufacturer revisions. An unknown layout must not silently reuse a number.
const Manuals={
 tlv758p:{title:'TI · TLV758P',url:'https://www.ti.com/lit/ds/symlink/tlv758p.pdf',rev:'SBVS351D'},
 bme280:{title:'Bosch · BME280',url:'https://www.bosch-sensortec.com/media/boschsensortec/downloads/datasheets/bst-bme280-ds002.pdf',rev:'BST-BME280-DS001-23'},
 slva689:{title:'TI · I²C 上拉电阻计算',url:'https://www.ti.com/lit/an/slva689a/slva689a.pdf',rev:'SLVA689A'}
};
function readHandbook(pages,digest){
 if(!Array.isArray(pages)||!pages.length)throw Error('PDF 缺少文本页');
 const text=pages.map(p=>p.normalize('NFKC').replace(/\s+/g,' ').replace(/[−‐‑–]/g,'-').trim());
 const first=text.slice(0,3).join(' '),which=Object.keys(Manuals).filter(k=>first.includes(Manuals[k].rev));
 if(which.length!==1)throw Error('型号、手册版本或文字层不能确认。没有应用新规则。');
 const id=which[0],rev=Manuals[id].rev;
 function get(re,key,anchor){
  const found=[];
  text.forEach((line,i)=>{
   if(!line.includes(rev)||!anchor.test(line))return;
   const r=line.match(re);
   if(r)found.push({page:i+1,nums:r.slice(1).map(Number)});
  });
  if(found.length!==1||found[0].nums.some(v=>!Number.isFinite(v)))throw Error(rev+' 的「'+key+'」依据缺失或冲突，本文件未纳入计算。');
  return found[0];
 }
 const rows={};
 if(id==='tlv758p'){
  rows.adjust=get(/V OUT = V FB × \(1 \+ R 1 \/ R 2 \) \(2\) For this device, V FB = ([.\d]+) V/i,'反馈基准与分压公式',/TLV758P/);
  rows.mapping=get(/1 IN 2 GND 3 EN 4 FB 5 OUT /,'DBV 引脚',/DBV Package/);
  rows.limits=get(/Input voltage ([\d.]+) ([\d.]+) V V OUT Output voltage ([\d.]+) ([\d.]+) V/,'输入输出范围',/5\.3 Recommended Operating Conditions/);
  rows.caps=get(/Input capacitor ([\d.]+) μF C OUT Output capacitor \(1\) ([\d.]+) ([\d.]+) μF/,'标称电容',/Operating Conditions/);
  rows.effective=get(/Minimum derated capacitance of ([\d.]+) μF/,'降额电容',/Operating Conditions/);
  rows.bias=get(/I FB Feedback pin current [\d.]+ ([\d.]+) μA/,'反馈电流',/Electrical Characteristics/);
 }else if(id==='bme280'){
  rows.range=get(/main supply voltage range: ([.\d]+) V to ([.\d]+) V VDDIO interface voltage range: ([.\d]+) V to ([.\d]+) V/,'供电范围',/BME280/);
  rows.abs=get(/Voltage at any supply pin VDD and VDDIO pin -0\.3 ([\d.]+) V Voltage at any interface pin -0\.3 VDDIO \+ ([\d.]+) V/,'绝对最大额定值',/Absolute maximum ratings/);
  rows.pinout=get(/1 GND .*2 CSB .*3 SDI .*4 SCK .*5 SDO .*6 VDDIO .*7 GND .*8 VDD /,'传感器引脚',/Pin description/);
  rows.mode=get(/CSB must be connected to VDDIO to select I(2|²)C interface/,'接口选择',/BME280/);
  rows.address=get(/\(0x76\).*?\(0x77\)/,'七位地址',/I2C|I 2 C/i);
 }else{
  rows.rc=get(/t 2 - t 1 = ([\d.]+) × R p × C b \(5\)/,'上升时间公式',/Pullup Resistor Calculation/i);
  rows.rise=get(/Rise time of both SDA and SCL signals (\d+) (\d+) (\d+) ns/,'上升时间上限',/Standard Mode/);
  rows.sink=get(/Low-level output voltage \(at (\d+) mA current sink, V CC > ([\d.]+) V\) ([\d.]+) [\d.]+ [\d.]+ V/,'下拉电流参考',/Standard Mode/);
 }
 return {id,rev,pages:pages.length,sha256:digest,rows};
}
if(typeof module!=='undefined'&&module.exports)module.exports={Manuals,readHandbook};
