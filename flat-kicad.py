"""Offline evaluation adapter for flat KiCad XML-free S expressions, common symbols only.
Projects with sheets, busses, alternate units or unrecognized pin transforms must be
exported with a native EDA tool. This is a research aid, not a validated importer.
"""
import math, re, json, sys, hashlib
from pathlib import Path
def parse(s):
    stack=[[]]
    for token in re.findall(r'\(|\)|"(?:[^"\\]|\\.)*"|[^\s()"]+',s):
        if token=='(':
            stack.append([])
            if len(stack)>180: raise ValueError('nesting')
        elif token==')':
            z=stack.pop()
            stack[-1].append(z)
        else:
            stack[-1].append(token[1:-1].replace(r'\"','"') if token.startswith('"') else token)
    assert len(stack)==1 and len(stack[0])==1
    return stack[0][0]
def many(n,k):
    return [q for q in n if isinstance(q,list) and q and q[0]==k]
def first(n,k,default=None):
    v=many(n,k)
    return v[0] if v else default
def val(n,k,default=None):
    item=first(n,k)
    return item[1] if item is not None else default
def xy(n):
    x,y=n[1:3]
    return round(float(x)*10000),round(float(y)*10000)
def at(n):return xy(first(n,'at'))
def on(p,a,b):
    return (min(a[0],b[0])<=p[0]<=max(a[0],b[0]) and min(a[1],b[1])<=p[1]<=max(a[1],b[1]) and
            (b[0]-a[0])*(p[1]-a[1])==(b[1]-a[1])*(p[0]-a[0]))
def pins(sym,definition):
    x,y=at(sym)
    t=first(sym,'at')
    deg=int(t[3]) if len(t)>3 else 0
    if deg%90:raise ValueError("non-orthogonal symbol")
    si,co=round(math.sin(math.radians(deg))),round(math.cos(math.radians(deg)))
    flip=val(sym,'mirror')
    count=0
    for item in many(definition,'symbol'):
        _,unit,style=item[1].rsplit('_',2)
        if int(unit) not in [0,int(val(sym,'unit','1'))] or int(style) not in [0,int(val(sym,'body_style','1'))]:continue
        for pin in many(item,'pin'):
            a,b=at(pin)
            xx,yy=co*a-si*b,-si*a-co*b
            if flip=='x':yy=-yy
            if flip=='y':xx=-xx
            count+=1
            yield val(pin,'number'),val(pin,'name'),(x+xx,y+yy)
    if not count:raise ValueError("missing symbol pin definitions: "+definition[1])
def read(file):
    raw=Path(file).read_bytes()
    if len(raw)>8*1024*1024:raise ValueError("too large")
    tree=parse(raw.decode('utf8'))
    if tree[0]!='kicad_sch' or any(many(tree,k) for k in ('sheet','bus','bus_entry','hierarchical_label')):
        raise ValueError("expected single sheet without buses")
    lib={q[1]:q for q in many(first(tree,'lib_symbols'),'symbol')}
    parent={}
    def root(a):
        parent.setdefault(a,a)
        while parent[a]!=a:
            parent[a]=parent[parent[a]]
            a=parent[a]
        return a
    def union(a,b):
        a,b=root(a),root(b)
        if a!=b:parent[a]=b
    netnames={}
    def name(p,v):
        root(p)
        if v in netnames:union(p,netnames[v])
        netnames[v]=p
    for q in many(tree,'junction'):root(at(q))
    for q in many(tree,'label')+many(tree,'global_label'):name(at(q),q[1])
    parts={}
    for q in many(tree,'symbol'):
        attr={v[1]:v[2] for v in many(q,'property')}
        ref=attr['Reference'];defi=lib[val(q,'lib_id')];ps=list(pins(q,defi))
        if ref.startswith('#') and attr['Value']=='PWR_FLAG': continue
        if ref.startswith('#PWR'):
            if len(ps)!=1:raise ValueError("ambiguous power port")
            name(ps[0][2],attr['Value']);continue
        if ref.startswith('#'):continue
        for _,_,point in ps:root(point)
        if ref in parts:
            if parts[ref]['props']['Value']!=attr['Value'] or set(p[0] for p in parts[ref]['pins']).intersection(p[0] for p in ps):
                raise ValueError('duplicate reference or pin numbers')
            parts[ref]['pins'].extend(ps)
            continue
        parts[ref]={'props':{'Designator':ref,'Value':attr['Value'],'DNP':val(q,'dnp','no'),'FootprintName':attr.get('Footprint','')},'pins':ps}
    wires=[]
    for q in many(tree,'wire'):
        pts=[xy(v) for v in many(first(q,'pts'),'xy')]
        for a,b in zip(pts,pts[1:]):
            wires.append((a,b));union(a,b)
    if len(parent)*len(wires)>15000000:raise ValueError("large netlist")
    for p in list(parent):
        for a,b in wires:
            if on(p,a,b):union(p,a)
    labels={};alias=[]
    for label,p in netnames.items():
        r=root(p)
        if r in labels and label!=labels[r]:alias.append([labels[r],label])
        else:labels[r]=label
    nc=set(at(n) for n in many(tree,'no_connect'))
    terms={};members={}
    for q in parts.values():
        pinsHere={}
        for no,label,point in q.pop('pins'):
            p=root(point)
            if p not in labels: labels[p]='N_'+str(len(labels)+1)
            net='' if point in nc else labels[p]
            if no in pinsHere and pinsHere[no]['net']!=net:raise ValueError("multiple nets on one pin")
            pinsHere[no]={'number':no,'name':label,'net':net}
            if net:members[net]=members.get(net,0)+1
        q['pinInfoMap']=pinsHere
    alone=[n for n,v in members.items() if v==1 and n.startswith('N_')]
    return {'version':'2.0.0','format':'KiCad-logical-experiment','sourceSHA256':hashlib.sha256(raw).hexdigest(),
            'note':'Experimental flat geometric import, verify against native netlist before diagnosing.','aliases':alias,'singleAnonymousNets':alone,'components':parts}
if __name__=='__main__':
    if len(sys.argv)!=3:raise SystemExit("python flat-kicad.py input.kicad_sch new.enet")
    z=read(sys.argv[1])
    with open(sys.argv[2],'x',encoding='utf-8',newline='\n') as f:json.dump(z,f,ensure_ascii=False,indent=2)
    print(len(z['components']),len(z['singleAnonymousNets']),len(z['aliases']))
