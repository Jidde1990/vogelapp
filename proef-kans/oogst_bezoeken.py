"""Proef kansberekening: Waarneming-bezoeken (waarnemer + dag) per gebied per maand via GBIF.
python proef-kans/oogst_bezoeken.py <maand> <id,id,...>  -> proef-kans/bezoeken-<maand>.json
"""
import json, sys, time, urllib.request, urllib.parse, concurrent.futures as cf
from pathlib import Path
OBS = "8a863029-f435-446a-821e-275f4f641165"
HIER = Path(__file__).parent
m = int(sys.argv[1]); ids = sys.argv[2].split(",")
GEO = {g["id"]: g["w"] for g in json.load(open(HIER / "geo.json"))}

def haal(params):
    url = "https://api.gbif.org/v1/occurrence/search?" + urllib.parse.urlencode(params)
    for p in range(8):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "vogelapp-data/1.0"}), timeout=90) as r:
                return json.load(r)
        except Exception as f:
            print("opnieuw", f, file=sys.stderr); time.sleep(5 * (p + 1))
    return None

def jaar(gid, y):
    vis, sp, off = set(), {}, 0
    while True:
        j = haal(dict(limit=300, offset=off, taxonKey=212, datasetKey=OBS, month=m, year=y, geometry=GEO[gid]))
        if j is None: return gid, y, None, None
        for r in j["results"]:
            v = (r.get("recordedBy") or "?") + "|" + r.get("eventDate", "")[:10]
            vis.add(v)
            if r.get("speciesKey"): sp.setdefault(r["speciesKey"], set()).add(v)
        if j.get("endOfRecords") or len(j["results"]) < 300 or off > 99000: break
        off += 300
    return gid, y, vis, sp

uit_pad = HIER / f"bezoeken-{m}.json"
uit = json.load(open(uit_pad)) if uit_pad.exists() else {}
taken = [(g, y) for g in ids if g not in uit for y in range(2016, 2026)]
acc = {}
fout = set()
with cf.ThreadPoolExecutor(5) as ex:
    for gid, y, vis, sp in ex.map(lambda t: jaar(*t), taken):
        if vis is None: fout.add(gid); continue
        a = acc.setdefault(gid, [set(), {}])
        a[0] |= vis
        for k, s in sp.items(): a[1].setdefault(k, set()).update(s)
        print(gid, y, len(vis), flush=True)
for gid, (vis, sp) in acc.items():
    if gid in fout: continue
    uit[gid] = dict(V=len(vis), sp={str(k): len(s) for k, s in sp.items()})
json.dump(uit, open(uit_pad, "w"), separators=(",", ":"))
print('mislukt:', sorted(fout))
