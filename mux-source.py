"""Re-extract only resistor / pin facts, using an independently pinned open schematic.
No automatic download. Python 3.10+. Run python mux-source.py path/to/QwiicMux.sch
"""
import hashlib
import json
import sys
import xml.etree.ElementTree as ET
from pathlib import Path

rev = "5f1e44bd72012911e0cdbca28fbb848afd1cbaaf"
digest = "fb55d1f66d7bce9b5c111786a819d48e8e02ce68c1bfc1bb00a2af437a010566"
src = f"https://raw.githubusercontent.com/sparkfun/Qwiic_Mux_TCA9548A/{rev}/Hardware/Qwiic%20Mux.sch"
scale_rev = "ab136d756a781f9ff104c225318d1604af385aac"
scale_src = f"https://raw.githubusercontent.com/sparkfun/Qwiic_Scale/{scale_rev}/Hardware/Qwiic_Scale.sch"
scale_digest = "cf0af9cd355648e56298580aaa822646dfd0b38716a44f55ebf5ee45292bf7a4"
if len(sys.argv) != 3:
    raise SystemExit("python mux-source.py <Mux .sch> <Scale .sch>\n" + src + "\n" + scale_src)
xml = Path(sys.argv[1]).read_bytes()
if hashlib.sha256(xml).hexdigest() != digest:
    raise SystemExit("The source has changed. Review a new edition before updating the pins.")
root = ET.fromstring(xml)
parts = {p.get("name"): p.attrib for p in root.findall(".//parts/part")}
pin = {}
for net in root.findall(".//nets/net"):
    for ref in net.iter("pinref"):
        key = (ref.get("part"), ref.get("pin"))
        assert pin.get(key, net.get("name")) == net.get("name")
        pin[key] = net.get("name")
def pu(n, upper):
    ids = [r for r in parts if r.startswith("R") and pin.get((r, "2")) == n and pin.get((r, "1")) == upper]
    assert len(ids) == 1
    part = ids[0]
    assert parts[part]["value"] == "4.7k"
    return {"id": part, "ohms": 4700, "net": n, "to": upper}
jump = parts["JP4"]["deviceset"]
assert jump == "JUMPER-SMT_3_2-NC_TRACE" and pin["JP4", "2"] == "3.3V"
base = {}
channels = [{} for i in range(8)]
for signal, leg in (("SDA", "3"), ("SCL", "1")):
    via = pin["JP4", leg]
    n = pin["J3", signal]
    assert n == pin["J2", signal] == pin["U2", signal] == "MAIN_" + signal
    base[signal] = {**pu(n, via), "bridgePin": leg}
    for ch in range(8):
        node = pin["U2", signal[0:2] + str(ch)]
        assert node == signal + str(ch)
        channels[ch][signal] = pu(node, "3.3V")
result = {
    "attribution": "SparkFun Electronics • Qwiic Mux TCA9548A + Qwiic Scale NAU7802. Adaptation limited to pull-up topology and pin facts. CC BY-SA 4.0.",
    "license": "https://creativecommons.org/licenses/by-sa/4.0/",
    "source": src,
    "sha256": digest,
    "symbol": parts["U2"]["deviceset"],
    "guide": "https://learn.sparkfun.com/tutorials/qwiic-mux-hookup-guide/all",
    "field": "https://community.sparkfun.com/t/42694",
    "jump": jump,
    "bridge": "JP4",
    "rail": pin["JP4", "2"],
    "base": base,
    "channels": channels,
}
scale = Path(sys.argv[2]).read_bytes()
if hashlib.sha256(scale).hexdigest() != scale_digest:
    raise SystemExit("Qwiic Scale edition changed. Please verify before replacing.")
board = ET.fromstring(scale)
parts = {p.get("name"): p.attrib for p in board.findall(".//parts/part")}
pin = {(r.get("part"), r.get("pin")): n.get("name")
       for n in board.findall(".//nets/net") for r in n.iter("pinref")}
assert parts["JP3"]["deviceset"] == jump and pin["JP3", "2"] == "3.3V"
extra = {"source": scale_src, "sha256": scale_digest, "bridge": "JP3",
         "guide": "https://learn.sparkfun.com/tutorials/qwiic-scale-hookup-guide/all"}
for line, leg, pid, name in (("SDA", "1", "R3", "SDIO"), ("SCL", "3", "R2", "SCLK")):
    assert pin[pid, "1"] == line == pin["U1", name]
    assert parts[pid]["value"] == "2.2k" and pin[pid, "2"] == pin["JP3", leg]
    extra[line] = {"id": pid, "ohms": 2200, "net": line, "bridgePin": leg}
result["scale"] = extra
print(json.dumps(result, ensure_ascii=True, indent=2))
