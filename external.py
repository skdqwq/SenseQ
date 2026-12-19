"""Recompute pull-up facts from three public EAGLE source files. Python 3.10+."""
from pathlib import Path
import xml.etree.ElementTree as ET
from urllib.parse import quote
import hashlib,json,sys,subprocess,re
sources=[
 ('ENS160 + BME280','SparkFun_Environmental_Combo_Breakout_ENS160_BME280_QWIIC','f268b703dbc4f751e621dbbfca2c8875c3241058','Hardware/SparkFun_ENS160_BME280_Breakout.sch','external'),
 ('BMI270','SparkFun_Qwiic_6DoF_BMI270','c8bb01b27e91e4985eb9d526cc59eb7421a08bbb','Hardware/Qwiic 1x1/SparkFun_Qwiic_6DoF_BMI270.sch','SparkFun_Qwiic_6DoF_BMI270'),
 ('VL53L1X','Qwiic_Distance_VL53L1X','543b1e2d80325a39c2585882808757361f86cc66','Hardware/Qwiic Distance Sensor - VL53L1X.sch','Qwiic_Distance_VL53L1X')]
def read(name,repo,commit,file,key):
 folder=Path('refs');folder.mkdir(exist_ok=True)
 fp=folder/(key+'.sch');src=f'sparkfun/{repo}/{commit}/{quote(file)}'
 url=f'https://raw.githubusercontent.com/{src}'
 if not fp.exists():
    subprocess.run(['curl','--proto','=https','-fsSL','--max-time','55','--retry','1','-o',str(fp),url],check=True)
 blob=fp.read_bytes()
 root=ET.fromstring(blob)
 parts={v.get('name'):v.attrib for v in root.findall('.//parts/part')}
 nodes={}
 for n in root.findall('.//nets/net'):
    for pin in n.findall('.//pinref'):
        nodes.setdefault(pin.get('part'),{})[pin.get('pin')]=n.get('name')
 # Qwiic: connector contacts 1 ground, 2 VDD, 3 data, 4 clock. Verify names and all matched connectors.
 un=[]
 for k,dev in parts.items():
    if 'QWIIC' in (dev['device']+' '+dev['deviceset']).upper() and set(nodes.get(k,{}))==set('1234'):
        ports=[nodes[k][s] for s in '1234']
        if ports[0]=='GND' and ports[2].startswith('SDA') and ports[3].startswith('SCL'):un.append((k,ports))
 assert len(un)>0 and len(set(tuple(u[1]) for u in un))==1,un
 g,rail,sda,scl=un[0][1]
 # Only the specific double normally-closed solder jumper is traversed. Do not merge other links.
 bridges={}
 for k,dev in parts.items():
    if dev['deviceset']=='JUMPER-SMT_3_2-NC_TRACE' and nodes[k]['2']==rail:
        for p in ('1','3'):bridges[nodes[k][p]]=[k,p,dev['deviceset']]
 found=[]
 for r,d in parts.items():
    if not re.fullmatch(r'R\d+',r) or len(nodes.get(r,{}))!=2:continue
    for i,j in [('1','2'),('2','1')]:
        sig,v=nodes[r][i],nodes[r][j]
        if sig not in (sda,scl) or v not in bridges:continue
        jp,p,device=bridges[v]
        found.append(dict(line='SDA' if sig==sda else 'SCL',ref=r,value=d['value'],net=sig,rail=rail,jumper=jp,device=device,path=[sig,r+'.'+i,r+'.'+j,v,jp+'.'+p,jp+'.2',rail]))
 assert sorted(t['line'] for t in found)==['SCL','SDA'],found
 return dict(name=name,source='https://github.com/sparkfun/'+repo+'/blob/'+commit+'/'+quote(file),sha256=hashlib.sha256(blob).hexdigest(),connector=un[0][0],pulls=found)
if __name__=='__main__':
 results=[read(*a) for a in sources]
 for a in results:print(a['name'],[(p['ref'],p['value'],p['line']) for p in a['pulls']])
 Path(sys.argv[1] if len(sys.argv)>1 else 'external.json').write_text(json.dumps(results,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
