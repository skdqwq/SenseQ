"""Independent dense, double precision cross-check of the JS resistor solver."""
from pathlib import Path
import subprocess, json
import numpy as np
rng=np.random.default_rng(271828)
examples=[]
expected=[]
for size in (3,6,12,24,48,96,144):
    for _ in range(8):
        links=[(i,i+1) for i in range(size+1)]
        links+= [tuple(rng.choice(size+2,size=2,replace=False)) for _ in range(3*size)]
        g=np.zeros((size+2,size+2)); parts=[]
        for k,(a,b) in enumerate(links):
            ohms=float(10**rng.uniform(0,5))
            g[a,a]+=1/ohms;g[b,b]+=1/ohms
            g[a,b]-=1/ohms;g[b,a]-=1/ohms
            parts.append(dict(id='R'+str(k+1),type='R',a=str(a),b=str(b),value=ohms))
        volt=float(rng.uniform(.6,12))
        expected.append(np.linalg.solve(g[1:-1,1:-1],-volt*g[1:-1,-1]))
        examples.append(dict(ground='0',rails={str(size+1):volt},elements=parts))
script="""const a=JSON.parse(require('fs').readFileSync(0,'utf-8')),net=require('./network.js');
console.log(JSON.stringify(a.map(c=>{const s=net.solve(c);if(s.errors.length)throw Error(s.errors[0].reason);return [s.volts,s.maxKCL]})))"""
out=json.loads(subprocess.check_output(['node','-e',script],input=json.dumps(examples).encode(),cwd=Path(__file__).resolve().parent))
diff=max(abs(float(v)-got[str(i+1)]) for target,(got,resid) in zip(expected,out) for i,v in enumerate(target))
assert diff<1e-8
print(json.dumps(dict(method="seeded resistor graphs vs numpy.linalg.solve",seed=271828,circuits=len(examples),nodes=sum(map(len,expected)),maxAbsDifferenceVolts=diff,maxKclResidualAmps=max(q[1] for q in out),numpy=np.__version__),indent=2))
