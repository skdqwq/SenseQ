"""Reproduce the divider and the alternative pin-planning experiment against one
published board. Only summary and a 3-part excerpt are distributed.
Run with python feather-proof.py local.sch local.brd new-output-directory
"""
from pathlib import Path
import hashlib, json, sys
from eagle import read
import xml.etree.ElementTree as T, math, itertools as it
root = "https://raw.githubusercontent.com/adafruit/Adafruit-HUZZAH32-ESP32-Feather-PCB/e23514c6f9e124a60f9d1de6567c791561b43e73/"
links=[root+"Adafruit%20HUZZAH32%20ESP32%20Feather."+s for s in ("sch","brd")]
digests=["c94cbaf666b6cde286453c09c5263a185b167b1a747a9e404b9103fc0cacc414","992bffd6f20cd5fb8087a5008e6154a038db17f7a3e3fe9dad4bcff48adc0200"]
if len(sys.argv)!=4: raise SystemExit(__doc__ + "\n".join(links))
for src, sig in zip(sys.argv[1:3],digests):
    if hashlib.sha256(Path(src).read_bytes()).hexdigest()!=sig: raise ValueError("Board revision mismatch")
sch=read(sys.argv[1])
part=sch["components"]
excerpt={"version":"2.0.0","title":"Adafruit HUZZAH32 • 电池电压采样支路","format":"EAGLE-projection",
         "attribution":"Adafruit Industries • Adafruit HUZZAH32 ESP32 Feather. Logical connectivity excerpt only. CC BY-SA 3.0.",
         "license":"https://creativecommons.org/licenses/by-sa/3.0/","source":links[0],"sourceSHA256":digests[0],
         "components":{n:part[n] for n in ("R1","R3","X2")}}
excerpt["components"]["X2"]["pinInfoMap"]={k:q for k,q in part["X2"]["pinInfoMap"].items() if q["net"]=="A13_I35"}
b=T.parse(sys.argv[2])
def xy(ref):
    k=ref.get('element')
    e=b.find('.//elements/element[@name="'+k+'"]')
    t=b.find('.//library[@name="'+e.get('library')+'"]/packages/package[@name="'+e.get('package')+'"]')
    s=next(z for z in list(t) if z.tag in ['smd','pad'] and z.get('name')==ref.get('pad'))
    h=math.radians(int(e.get('rot','R0')[1:]))
    x,y=float(s.get('x')),float(s.get('y'))
    return (round(float(e.get('x'))+x*math.cos(h)-y*math.sin(h),5),round(float(e.get('y'))+x*math.sin(h)+y*math.cos(h),5))
lanes={}
for s in b.findall('.//signals/signal'):
    p=sorted(s.findall('contactref'),key=lambda z:z.get('element'),reverse=True)
    if len(p)==2 and p[0].get('element')=='X2' and p[1].get('element') in ['JP1','JP3']:
        lanes[s.get('name')]=(xy(p[0]),xy(p[1]))
def orient(a,b,c):
    return (b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0])
def cross(X,Y):
    a,b=X;c,d=Y
    return orient(a,b,c)*orient(a,b,d)<-1e-8 and orient(c,d,a)*orient(c,d,b)<-1e-8
def metrics(pair):
    return sum(cross(x,y) for x,y in it.combinations(pair,2)),round(sum(math.dist(x,y) for x,y in pair),3)
def test(keys):
    fixed=[v for k,v in lanes.items() if k not in keys]
    old=metrics(list(lanes.values()))
    best=(*old,0,tuple(keys))
    for order in it.permutations(keys):
        l=fixed+[(lanes[j][0],lanes[k][1]) for k,j in zip(keys,order)]
        val=(*metrics(l),sum(k!=j for k,j in zip(keys,order)),order)
        best=min(best,val)
    return dict(keys=keys, permutations=math.factorial(len(keys)), crossing=best[0], direct_mm=best[1], changes=best[2], order=best[3])

report=dict(source=links[1],sourceSHA256=digests[1],total=len(lanes),metric="intersection count of ideal point-to-point segments, then straight-line mm; not PCB track length or routing feasibility",
            original=metrics(list(lanes.values())),three=test(['IO16','IO17','IO21']),
            seven=test(['IO16','IO17','IO21','IO33_A9','IO32_A7','IO27_A10','IO14_A6']))
out=Path(sys.argv[3])
out.mkdir(exist_ok=False,parents=True)
for file,data in [('feather.enet',excerpt),('pin-planning.json',report)]:
    (out/file).write_text(json.dumps(data,indent=2,ensure_ascii=False)+'\n',encoding='utf-8',newline='\n')
print('Direct segments, baseline and both what-ifs:',report['original'],report['three']['crossing'],report['seven']['crossing'])
