"""Independent numerical check for the published instrument exports. Python 3 and NumPy only."""
import argparse
import hashlib
import json
from pathlib import Path
import numpy as np

here = Path(__file__).resolve().parent
spec = json.loads((here / "validation/meter-inputs.json").read_text(encoding="utf-8"))
parser = argparse.ArgumentParser()
parser.add_argument('folder', type=Path, help='directory with the seven original CSV files, using original basenames')
parser.add_argument('out', type=Path, help='new JSON file for independent measurements')
args = parser.parse_args()
results = []
for info in spec["sources"]:
    path = args.folder / Path(info["path"]).name
    assert path.stat().st_size == info["bytes"]
    assert hashlib.sha256(path.read_bytes()).hexdigest() == info["sha256"]
    nordic = info["format"] == "PPK2"
    raw = np.loadtxt(path, delimiter=",", skiprows=1 if nordic else 4)
    assert len(raw) == info["points"] and np.isfinite(raw).all()
    t = raw[:, 0] * (1e-3 if nordic else 1.0)
    ua = raw[:, 1] * (1.0 if nordic else 1e6)
    # For the unlabeled 14585A pair of columns we explicitly choose s and A.
    dt = np.diff(t)
    assert np.all(dt > 0)
    duration = float(t[-1]-t[0])
    intervals = ua[:-1]*dt
    charge = float(np.sum(intervals))
    # Independently split the integral at window boundaries using cumulative
    # charge and linear interpolation of charge, not interpolation of current.
    width = 0.1
    edges = t[0] + np.arange(int(np.floor(duration/width+1e-10))+1)*width
    totals = np.r_[0, np.cumsum(intervals, dtype=np.float64)]
    windows = np.diff(np.interp(edges,t,totals))
    high = int(np.argmax(windows))
    record = dict(sha256=info["sha256"], points=len(t), duration=duration,
                  mean=charge/duration, chargeUAh=charge/3600, peak=float(ua[:-1].max()),
                  floor=float(ua[:-1].min()), maxWindowIndex=high,
                  maxWindowMean=float(windows[high]/width))
    print(path.name, len(t), round(record["mean"], 6), high)
    results.append(record)
    del raw,t,ua,dt,intervals,totals
args.out.parent.mkdir(exist_ok=True,parents=True)
with args.out.open('x',encoding='utf-8',newline='\n') as f:
    json.dump(dict(numpy=np.__version__, source=spec['revision'], width=0.1, results=results), f, indent=2)
    f.write('\n')
