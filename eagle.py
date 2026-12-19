"""Convert EAGLE XML connectivity to a small .enet-compatible *logical* projection.
Not a physical pin mapper. Repeated pin names in multi-gate devices are qualified.
Python 3.10+  | python eagle.py open-board.sch new.enet
"""
from pathlib import Path
from xml.etree import ElementTree as ET
import json, hashlib, sys, re
def read(filename):
    f = Path(filename)
    if f.stat().st_size > 16777216:
        raise ValueError("Input too large")
    raw = f.read_bytes()
    if re.search(br'<!ENTITY\b|<!\s*DOCTYPE[^>]*\[', raw, re.I):
        raise ValueError("Custom DTDs and entity declarations are not supported")
    tree = ET.fromstring(raw)
    doc = tree.find("./drawing/schematic")
    if doc is None or doc.findall(".//moduleinst") or doc.findall(".//variantdef"):
        raise ValueError("Expected flat EAGLE XML with no assembly variants")
    parts = {a.get("name"): a for a in doc.findall("./parts/part")}
    connections = {}
    for net in doc.findall("./sheets/sheet/nets/net"):
        for ref in net.iter("pinref"):
            name,gate,pin = (ref.get(t) for t in ("part","gate","pin"))
            if name not in parts or not pin or not net.get("name"):
                raise ValueError("Unknown pin reference")
            pins = connections.setdefault(name,{})
            key=(gate,pin)
            if key in pins and pins[key]!=net.get("name"):
                raise ValueError("Conflicting net references for " + name)
            pins[key]=net.get("name")
    result = {}
    for name,pins in connections.items():
        part=parts[name]
        device=part.get("deviceset")
        if len(pins)==1 and (part.get('library','').lower().startswith('supply') or
                device==next(iter(pins.values())) and next(iter(pins))[1]==device):
            continue
        props={"Designator":name,"DeviceSet":device,"Value":part.get("value") or device}
        pm={}
        for (gate,label),net in pins.items():
            number=label if sum(k[1]==label for k in pins)==1 else (gate or '')+'.'+label
            if number in pm: raise ValueError("Conflicting logical pin names")
            pm[number]={"name":label,"number":number,"net":net}
        result[name]={"props":props,"pinInfoMap":pm}
    if not result: raise ValueError("No connected components")
    return {"version":"2.0.0","format":"EAGLE-projection","title":f.stem,
            "note":"Logical pin labels from EAGLE XML. No device package/pad assumptions; check DNP and assembly state.",
            "sourceSHA256":hashlib.sha256(raw).hexdigest(),"components":result}
if __name__=="__main__":
    if len(sys.argv)!=3: raise SystemExit(__doc__)
    x=read(sys.argv[1])
    with open(sys.argv[2],"x",encoding="utf-8",newline="\n") as f:
        json.dump(x,f,indent=2,ensure_ascii=False)
        f.write("\n")
    print(len(x["components"]), "logical elements written")
