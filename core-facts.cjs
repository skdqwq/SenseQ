'use strict';
// Original functional transcription of selected net relationships. No board layout,
// vendor symbols, drawing artwork, or firmware are distributed here.
const src={title:'M5Stack CoreInk · 电源控制与串口连接摘录',version:'2.0.0',source:'https://m5stack.oss-cn-shenzhen.aliyuncs.com/resource/docs/schematic/Core/coreink/coreink_sch.pdf',sourceSHA256:'182ea9c6e90bdc7696aacb26db054a1f4125f7640aa505e3d9a2301163e334b5',note:'由 2020 年公开图按连接事实手工重建，非完整原图，也不是原生导出。局部匿名网络由整理者命名，MOS 与二极管用功能端名。',components:{}};
const part=(ref,value,pins)=>{
 const pinInfoMap=Object.fromEntries(Object.entries(pins).map(([number,s])=>{
   const [name,net]=s.split(':');return [number,{number,name,net}];
 }));
 src.components[ref]={props:{Designator:ref,Value:value,...(ref[0]==='U'?{'Manufacturer Part':value}:{})},pinInfoMap};
};
const pair=(id,v,a,b)=>part(id,v,{1:'1:'+a,2:'2:'+b});
const diode=(id,v,a,b)=>part(id,v,{A:'A:'+a,K:'K:'+b});
const fet=(id,v,g,d,s)=>part(id,v,{G:'G:'+g,D:'D:'+d,S:'S:'+s});
part('U1','ESP32-PICO-D4',{0:'PAD:GND',1:'VDDA:MCU_VDD',3:'VDDA3P3:MCU_VDD',4:'VDDA3P3:MCU_VDD',9:'EN:MCU_RST',11:'IO35:GPIO35',18:'IO12:GPIO12',19:'VDD3P3_RTC:MCU_VDD',23:'IO0:GPIO0',37:'VDD3P3_CPU:MCU_VDD',38:'IO19:GPIO19',39:'IO22:GPIO22',40:'IO3/U0RXD:GPIO3',41:'IO1/U0TXD:GPIO1',42:'IO21:GPIO21',43:'VDDA:MCU_VDD',46:'VDDA:MCU_VDD'});
part('U2','CP2104-F03-GMR',{0:'PAD:GND',2:'GND:GND',3:'D+:SYS_DP',4:'D-:SYS_DM',5:'VIO:CP_3V',6:'VDD:CP_3V',7:'REGIN:USB_5V',8:'VBUS:USB_5V',9:'RST:CP_RST',19:'RTS:RTS',20:'RXD:CP_RX',21:'TXD:CP_TX',23:'DTR:DTR'});
pair('R21','47','CP_TX','GPIO3');pair('R22','47','CP_RX','GPIO1');
pair('R20','10k','CP_3V','CP_RST');pair('R29','10k','MCU_VDD','MCU_RST');
pair('C3','10uF','USB_5V','GND');pair('C5','100nF','CP_3V','GND');
pair('R26','2.2k','GPIO21','MCU_VDD');pair('R27','2.2k','GPIO22','MCU_VDD');
part('J2','TYPE-C',{A4:'VBUS:USB_5V',A6:'DP:SYS_DP',A7:'DM:SYS_DM',A1:'GND:GND'});
part('J4','BAT',{1:'BAT:SYS_BAT',2:'GND:GND'});
diode('D8','1N5819','USB_5V','EXT_5VI');diode('D9','1N5819','CHG','BST_IN');diode('D10','SS34','SYS_BAT','BST_IN');diode('D11','1N5819','SYS_P050','EXT_5VO');
diode('D14','4148','GPIO12','G_CTL');diode('D19','4148','USB_5V','AUX_CTL');pair('R51','5.1k','AUX_CTL','G_CTL');pair('R33','10k','G_CTL','GND');
fet('Q5','SI2302','G_CTL','PWR_TRIG','GND');
pair('R36','47','G_SW','PWR_TRIG');pair('R32','100k','SYS_BAT','G_SW');
fet('Q4','SI2301','G_SW','SW_OUT','SYS_BAT');
pair('R50','10k','SW_OUT','PS_EN');pair('R41','20k','SW_OUT','GPIO35');pair('R42','5.1k','GPIO35','GND');
pair('C30','1uF','GPIO35','GND');pair('R35','100k','PS_EN','GND');
part('U5','SY7088',{0:'PAD:GND',1:'LX:BOOST_SW',2:'LX:BOOST_SW',3:'EN:PS_EN',4:'SGND:GND',5:'FB:BST_FB',6:'IN:BST_IN',7:'OUT:SYS_P050',8:'OUT:SYS_P050'});
pair('L2','2.2uH','BST_IN','BOOST_SW');pair('R43','15k','SYS_P050','BST_FB');pair('R44','4.7k','BST_FB','GND');
part('U3','SY8089',{1:'EN:SYS_P050',2:'GND:GND',3:'SW:BUCK_SW',4:'IN:SYS_P050',5:'FB:BUCK_FB'});
pair('L3','2.2uH','BUCK_SW','MCU_VDD');pair('R39','22k','MCU_VDD','BUCK_FB');pair('R40','5.1k','BUCK_FB','GND');
part('U4','BM8563',{3:'INT:RTC_INT',4:'VSS:GND',5:'SDA:GPIO21',6:'SCL:GPIO22',7:'CLKOUT:RTC_CLK',8:'VDD:SYS_BAT'});
pair('R37','10k','MCU_VDD','GPIO19');pair('R38','10k','SYS_BAT','RTC_INT');
diode('D12','4148','GPIO19','RTC_INT');diode('D13','4148','PWR_TRIG','RTC_INT');
if(require.main===module)process.stdout.write(JSON.stringify(src,null,2)+'\n');
module.exports=src;
