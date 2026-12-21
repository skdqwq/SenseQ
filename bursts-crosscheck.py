"""Numerical oracle for all 7 instrument logs, using NumPy and the saved cutoffs."""
import argparse
import hashlib
import json
from pathlib import Path
import numpy as np

parser = argparse.ArgumentParser()
parser.add_argument('folder', type=Path)
parser.add_argument('output', type=Path)
args = parser.parse_args()
root = Path(__file__).resolve().parent / 'validation'
spec = json.loads((root / 'meter-inputs.json').read_text(encoding='utf-8'))
prior = json.loads((root / 'meter-results.json').read_text(encoding='utf-8'))
assert spec['revision'] == prior['revision']


def measure(info, original):
    path = args.folder / Path(info['path']).name
    assert hashlib.sha256(path.read_bytes()).hexdigest() == info['sha256'] == original['sha256']
    ppk = info['format'] == 'PPK2'
    x, u = np.loadtxt(path, delimiter=',', skiprows=1 if ppk else 4, unpack=True)
    if ppk:
        x *= 1e-3
    else:
        u *= 1e6  # explicit s,A convention for 14585A
    dt = np.diff(x)
    assert len(x) == info['points'] and np.all(dt > 0)
    high = np.flatnonzero(u[:-1] > original['threshold'])
    # Mask independently of JS's contiguous-bout scan. Use individual
    # sample intervals, so no below-cutoff gap is attributed to a burst.
    low = np.ones(len(dt), dtype=bool)
    low[high] = False
    baseline = float(np.average(u[:-1][low], weights=dt[low]))
    costs = (u[high] - baseline) * dt[high]
    delays = x[high[1:]] - x[high[:-1]+1]
    counts = {}
    for ms in (0, 1, 2, 4):
        counts[str(ms)] = int((delays > ms/1000 + 1e-12).sum()) + 1
    splits = np.r_[0, np.flatnonzero(delays > .002 + 1e-12)+1]
    charges = np.add.reduceat(costs, splits)
    start = x[high[splits]] - x[0]
    i = int(charges.argmax())
    print(path.name, counts, float(charges.sum()))
    return dict(sha256=info['sha256'], baseline=baseline, total=float(charges.sum()),
                counts=counts, largest=float(charges[i]), at=float(start[i]),
                firstMoment=float(np.dot(start, charges)),
                squared=float(np.dot(charges, charges)))


rows = [measure(s, p) for s, p in zip(spec['sources'], prior['traces'], strict=True)]
args.output.parent.mkdir(parents=True, exist_ok=True)
with args.output.open('x', encoding='utf-8', newline='\n') as f:
    json.dump(dict(numpy=np.__version__, source=spec['revision'], joinMS=2, results=rows), f, indent=2)
    f.write('\n')
