"""Maakt het datapakket voor de Vogelapp (draait op GitHub Actions; daar is GBIF bereikbaar).

Gebruik:
  python scripts/ververs_data.py meldingen   # elke nacht: Waarneming-kopie via GBIF, laatste 30 dagen
  python scripts/ververs_data.py kansen      # 1x per jaar: kans per maand uit eBird-lijsten via GBIF

Alleen standaard-Python, geen extra pakketten.
"""
import json, sys, time, datetime, urllib.request, urllib.parse
from collections import defaultdict
from pathlib import Path

API = "https://api.gbif.org/v1"
DATA = Path(__file__).resolve().parent.parent / "data"
VOGELS = 212  # taxonKey Aves
OBS_ORG = "8a863029-f435-446a-821e-275f4f641165"  # Observation.org (Waarneming.nl), CC BY-NC 4.0
EBIRD = "4fa7b334-ce0d-4e88-aaae-2e0c138d049e"    # EOD eBird Observation Dataset, CC BY 4.0

# Gebieden staan in data/gebieden.json (Kennemerduinen zoals in de proef van 9 dec 2026)
JAREN_KANSEN = "2016,2025"
MIN_SOORTEN_PER_LIJST = 10


def haal(pad, **params):
    url = f"{API}/{pad}?" + urllib.parse.urlencode(params, safe=",")
    for poging in range(5):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "vogelapp-data/1.0"})
            with urllib.request.urlopen(req, timeout=60) as r:
                return json.load(r)
        except Exception as fout:  # netwerkhik: even wachten en opnieuw
            print(f"  opnieuw ({fout})", file=sys.stderr)
            time.sleep(3 * (poging + 1))
    raise RuntimeError(f"GBIF gaf geen antwoord: {url}")


def alle_records(**filters):
    offset = 0
    while True:
        blad = haal("occurrence/search", limit=300, offset=offset, **filters)
        yield from blad["results"]
        offset += 300
        if blad.get("endOfRecords") or offset >= 100000:
            break


NAMEN_BESTAND = DATA / "namen.json"


VASTE_NAMEN = json.loads((DATA / "nederlandse_namen.json").read_text("utf-8"))["namen"] if (DATA / "nederlandse_namen.json").exists() else {}


WETENSCHAPPELIJK = {}


def nederlandse_naam(key, namen, wetenschappelijk=None):
    k = str(key)
    if wetenschappelijk in VASTE_NAMEN:
        namen[k] = VASTE_NAMEN[wetenschappelijk]
    if k not in namen:
        res = haal(f"species/{key}/vernacularNames", limit=200).get("results", [])
        nl = [v["vernacularName"] for v in res if v.get("language") in ("nld", "dut", "nl")]
        namen[k] = nl[0].capitalize() if nl else None
        if namen[k] and namen[k].startswith("Ij"):
            namen[k] = "IJ" + namen[k][2:]
    if wetenschappelijk:
        WETENSCHAPPELIJK[k] = wetenschappelijk
    return namen[k]


def lees(bestand, standaard):
    return json.loads(bestand.read_text("utf-8")) if bestand.exists() else standaard


def schrijf(bestand, inhoud):
    bestand.write_text(json.dumps(inhoud, ensure_ascii=False, indent=1, sort_keys=True) + "\n", "utf-8")


def gebieden():
    return json.loads((DATA / "gebieden.json").read_text("utf-8"))["gebieden"]


def meldingen(gid, g):
    vandaag = datetime.date.today()
    van = vandaag - datetime.timedelta(days=30)
    namen = lees(NAMEN_BESTAND, {})
    soorten = defaultdict(lambda: {"gezien": 0, "laatst": "", "plek": None, "wetenschappelijk": None, "cellen": {}})
    for r in alle_records(datasetKey=OBS_ORG, taxonKey=VOGELS, geometry=g["gebied_meldingen"],
                          eventDate=f"{van},{vandaag}", occurrenceStatus="PRESENT"):
        key = r.get("speciesKey")
        if not key:
            continue
        s = soorten[key]
        s["gezien"] += 1
        s["wetenschappelijk"] = r.get("species")
        datum = (r.get("eventDate") or "")[:10]
        if datum >= s["laatst"]:
            s["laatst"] = datum
            s["plek"] = r.get("locality") or s["plek"]  # al grof: GBIF-kopie toont NL-meldingen per 5 km-hok
        # waar en wanneer, per hokje van ~5 km (nooit een exact punt); gevoelige soorten worden hieronder leeggemaakt
        la, lo = r.get("decimalLatitude"), r.get("decimalLongitude")
        if la is not None and lo is not None:
            c = (round(round(la / 0.045) * 0.045, 3), round(round(lo / 0.073) * 0.073, 3))
            x = s["cellen"].setdefault(c, {"la": c[0], "lo": c[1], "n": 0, "eerste": datum, "laatst": datum,
                                           "plek": (r.get("locality") or "").split(" - ")[-1]})
            x["n"] += 1; x["eerste"] = min(x["eerste"], datum); x["laatst"] = max(x["laatst"], datum)
    uit = {}
    gevoelig = set(lees(DATA / "gevoelig.json", {}).get("soorten", []))
    for key, s in soorten.items():
        s["naam"] = nederlandse_naam(key, namen, s["wetenschappelijk"])
        s["cellen"] = [] if s["naam"] in gevoelig else sorted(s["cellen"].values(), key=lambda x: x["laatst"], reverse=True)[:40]
        uit[str(key)] = s
    schrijf(NAMEN_BESTAND, namen)
    schrijf(DATA / "wetenschappelijk.json", {**lees(DATA / "wetenschappelijk.json", {}), **WETENSCHAPPELIJK})
    schrijf(DATA / gid / "meldingen.json", {"bijgewerkt": vandaag.isoformat(), "van": van.isoformat(),
                                       "bron": "Observation.org via GBIF, CC BY-NC 4.0", "soorten": uit})
    print(f"{gid} meldingen: {len(uit)} soorten, {sum(s['gezien'] for s in uit.values())} meldingen")


def kansen(gid, g):
    namen = lees(NAMEN_BESTAND, {})
    per_maand = {}
    wet = {}
    for maand in range(1, 13):
        lijsten = defaultdict(set)  # lijst-id -> soorten
        for r in alle_records(datasetKey=EBIRD, taxonKey=VOGELS, geometry=g["gebied_kansen"],
                              year=JAREN_KANSEN, month=maand):
            key = r.get("speciesKey")
            if not key:
                continue
            lijst = r.get("eventID") or "|".join(str(r.get(v)) for v in
                                                 ("recordedBy", "eventDate", "decimalLatitude", "decimalLongitude"))
            lijsten[lijst].add(key)
            wet[key] = r.get("species")
        lang = [s for s in lijsten.values() if len(s) >= MIN_SOORTEN_PER_LIJST]
        telling = defaultdict(int)
        for soorten in lang:
            for key in soorten:
                telling[key] += 1
        per_maand[str(maand)] = {"lijsten": len(lang),
                                 "kans": {str(k): round(100 * n / len(lang)) for k, n in telling.items()} if lang else {}}
        for k in telling:
            nederlandse_naam(k, namen, wet.get(k))
        print(f"{gid} maand {maand}: {len(lang)} lijsten, {len(telling)} soorten")
    schrijf(NAMEN_BESTAND, namen)
    schrijf(DATA / "wetenschappelijk.json", {**lees(DATA / "wetenschappelijk.json", {}), **WETENSCHAPPELIJK})
    schrijf(DATA / gid / "kansen.json", {"bijgewerkt": datetime.date.today().isoformat(), "jaren": JAREN_KANSEN,
                                   "min_soorten_per_lijst": MIN_SOORTEN_PER_LIJST,
                                   "bron": "eBird (EOD) via GBIF, CC BY 4.0", "maanden": per_maand})


if __name__ == "__main__":
    taak = {"meldingen": meldingen, "kansen": kansen}[sys.argv[1]]
    for gid, g in gebieden().items():
        (DATA / gid).mkdir(parents=True, exist_ok=True)
        taak(gid, g)
