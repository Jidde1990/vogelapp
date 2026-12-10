"""Maakt de data voor de gebiedenkaart (Ontdek). Draait elke nacht op GitHub Actions.

Gebruik:  python scripts/maak_kaartdata.py

Maakt in data/kaart/:
  gebieden.geojson   vogelgebieden: Natura 2000-gebieden voor vogels (PDOK) met hun grens, plus
                     nationale parken (OpenStreetMap). Grenzen vereenvoudigd tot ongeveer 60 m.
  gebieden-nu.json   per gebied: soorten deze week, soorten normaal in deze tijd van het jaar,
                     en soorten die nu bijzonder zijn (GBIF: Waarneming via Observation.org + eBird).
  kijkhutten.geojson vogelkijkhutten uit OpenStreetMap (ODbL), voor het detailniveau.

Alleen standaard-Python. Bronnen: PDOK Natura 2000 (open overheidsdata), OpenStreetMap (ODbL),
GBIF (Observation.org CC BY-NC 4.0, eBird CC BY 4.0).
"""
import json, sys, time, math, datetime, urllib.request, urllib.parse
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
from ververs_data import haal, nederlandse_naam, lees, schrijf, NAMEN_BESTAND, VOGELS  # noqa: E402

UIT = Path(__file__).resolve().parent.parent / "data" / "kaart"
PDOK = "https://api.pdok.nl/rvo/natura2000/ogc/v1/collections/natura2000/items"
OVERPASS = "https://overpass-api.de/api/interpreter"
GEVOELIG = Path(__file__).resolve().parent.parent / "data" / "gevoelig.json"
OP_ZEE = ("doggersbank", "klaverbank", "friese front", "bruine bank", "centrale oestergronden", "noordzeekustzone")


def web(url, data=None):
    for poging in range(5):
        try:
            req = urllib.request.Request(url, data=data, headers={"User-Agent": "vogelapp-data/1.0"})
            with urllib.request.urlopen(req, timeout=180) as r:
                return json.load(r)
        except Exception as fout:
            print(f"  opnieuw ({fout})", file=sys.stderr)
            time.sleep(5 * (poging + 1))
    raise RuntimeError(f"geen antwoord: {url}")


# ---------- geometrie (zonder extra pakketten) ----------
def dp(punten, tol):
    """Douglas-Peucker: vereenvoudigt een lijn van (lon, lat)-punten."""
    if len(punten) < 4:
        return punten
    (x1, y1), (x2, y2) = punten[0], punten[-1]
    dx, dy = x2 - x1, y2 - y1
    lengte = math.hypot(dx, dy) or 1e-12
    verst, idx = 0, 0
    for i in range(1, len(punten) - 1):
        x, y = punten[i]
        d = abs(dy * x - dx * y + x2 * y1 - y2 * x1) / lengte
        if d > verst:
            verst, idx = d, i
    if verst <= tol:
        return [punten[0], punten[-1]]
    return dp(punten[:idx + 1], tol)[:-1] + dp(punten[idx:], tol)


def dp_ring(ring, tol):
    """Vereenvoudigt een gesloten ring (eerste punt = laatste punt) in twee helften."""
    h = len(ring) // 2
    return dp(ring[:h + 1], tol)[:-1] + dp(ring[h:], tol)


def oppervlak(ring):
    return sum(x1 * y2 - x2 * y1 for (x1, y1), (x2, y2) in zip(ring, ring[1:])) / 2


def polygonen(geom):
    if geom["type"] == "Polygon":
        return [geom["coordinates"]]
    if geom["type"] == "MultiPolygon":
        return geom["coordinates"]
    return []


def vereenvoudig(geom, tol, min_opp=0.00002):
    uit = []
    for poly in polygonen(geom):
        ring = [tuple(p[:2]) for p in poly[0]]
        if abs(oppervlak(ring)) < min_opp:
            continue
        kort = dp_ring(ring, tol)
        if len(kort) >= 4:
            uit.append([[[round(x, 5), round(y, 5)] for x, y in kort]])
    return uit


def middelpunt(polys):
    grootste = max(polys, key=lambda p: abs(oppervlak([tuple(c) for c in p[0]])))
    ring = grootste[0]
    a = oppervlak([tuple(c) for c in ring]) or 1e-12
    cx = sum((x1 + x2) * (x1 * y2 - x2 * y1) for (x1, y1), (x2, y2) in zip(ring, ring[1:])) / (6 * a)
    cy = sum((y1 + y2) * (x1 * y2 - x2 * y1) for (x1, y1), (x2, y2) in zip(ring, ring[1:])) / (6 * a)
    return [round(cx, 5), round(cy, 5)]


def binnen(punt, polys):
    x, y = punt
    for poly in polys or []:
        ring, in_ = poly[0], False
        for (x1, y1), (x2, y2) in zip(ring, ring[1:]):
            if (y1 > y) != (y2 > y) and x < (x2 - x1) * (y - y1) / (y2 - y1) + x1:
                in_ = not in_
        if in_:
            return True
    return False


def wkt(polys, max_punten=150):
    """WKT voor GBIF: tegen de klok in, niet te veel punten (anders wordt de URL te lang)."""
    tol = 0.003
    while True:
        delen = []
        for poly in polys:
            ring = dp_ring([tuple(c) for c in poly[0]], tol)
            if len(ring) < 4 or abs(oppervlak(ring)) < 0.00005:
                continue
            if oppervlak(ring) < 0:
                ring = ring[::-1]
            delen.append(ring)
        if not delen:
            delen = [[tuple(c) for c in max(polys, key=lambda p: len(p[0]))[0]]]
        if sum(len(r) for r in delen) <= max_punten:
            break
        tol *= 1.6
    tekst = ",".join("((" + ",".join(f"{x:.4f} {y:.4f}" for x, y in r) + "))" for r in delen)
    return f"MULTIPOLYGON({tekst})"


# ---------- bronnen ----------
def natura2000():
    url, gebieden = PDOK + "?f=json&limit=100", []
    while url:
        blad = web(url)
        for f in blad["features"]:
            p = f["properties"]
            naam = next((str(v) for k, v in p.items() if "naam" in k.lower() and v), None)
            tekst = " ".join(str(v) for v in p.values()).lower()
            vogels = "vogelrichtlijn" in tekst or any(str(v).upper().replace(" ", "") in ("VR", "VR+HR", "HR+VR", "VR/HR")
                                                      for v in p.values())
            if not naam or not vogels or any(z in naam.lower() for z in OP_ZEE):
                continue
            polys = vereenvoudig(f["geometry"], 0.0008)
            if polys:
                nummer = next((v for k, v in p.items() if k.lower() in ("nummer", "nr", "id", "sitecode")), naam)
                gebieden.append({"id": f"n2k-{nummer}", "naam": naam, "polys": polys})
        url = next((l["href"] for l in blad.get("links", []) if l.get("rel") == "next"), None)
    print(f"Natura 2000 voor vogels: {len(gebieden)} gebieden")
    return gebieden


def osm():
    q = ('[out:json][timeout:180];area["ISO3166-1"="NL"][admin_level=2]->.nl;'
         '(nwr["leisure"="bird_hide"](area.nl);nwr["boundary"="national_park"](area.nl););out center tags;')
    res = web(OVERPASS, urllib.parse.urlencode({"data": q}).encode())
    hutten, parken = [], []
    for e in res["elements"]:
        punt = [e["lon"], e["lat"]] if "lon" in e else [e["center"]["lon"], e["center"]["lat"]]
        tags = e.get("tags", {})
        if tags.get("leisure") == "bird_hide":
            hutten.append({"type": "Feature", "geometry": {"type": "Point", "coordinates": [round(punt[0], 5), round(punt[1], 5)]},
                           "properties": {"naam": tags.get("name", "Vogelkijkhut")}})
        elif tags.get("name"):
            parken.append({"naam": tags["name"], "punt": punt})
    print(f"OpenStreetMap: {len(hutten)} vogelkijkhutten, {len(parken)} nationale parken")
    return hutten, parken


# ---------- wat is er nu ----------
def soorten(geometrie, van, tot):
    res = haal("occurrence/search", taxonKey=VOGELS, geometry=geometrie, eventDate=f"{van},{tot}",
               occurrenceStatus="PRESENT", facet="speciesKey", facetLimit=2000, limit=0)
    tel = res.get("facets", [{}])[0].get("counts", []) if res.get("facets") else []
    return {int(c["name"]): c["count"] for c in tel}


def nu(gebied, namen, gevoelig):
    vandaag = datetime.date.today()
    week = soorten(gebied["wkt"], vandaag - datetime.timedelta(days=7), vandaag)
    basis = {}
    for jaren_terug in range(1, 6):  # dezelfde 6 weken in de vijf jaren ervoor
        midden = vandaag.replace(year=vandaag.year - jaren_terug)
        for k, n in soorten(gebied["wkt"], midden - datetime.timedelta(days=21), midden + datetime.timedelta(days=21)).items():
            basis[k] = basis.get(k, 0) + n
    totaal = sum(basis.values()) or 1
    bijzonder = []
    for k, n in week.items():
        if basis.get(k, 0) / totaal < 0.002:  # minder dan 0,2% van alle meldingen hier in deze tijd van het jaar
            naam = nederlandse_naam(k, namen)
            if naam and naam.lower() not in gevoelig:
                bijzonder.append({"key": k, "naam": naam, "deze_week": n})
    bijzonder.sort(key=lambda s: -s["deze_week"])
    deze_week = sorted(n for n in (nederlandse_naam(k, namen) for k in week) if n)  # voor "nieuw voor jou" in de app
    return {"soorten_week": len(week), "soorten_seizoen": len(basis), "soorten": deze_week,
            "bijzonder": bijzonder[:8]}


def main():
    UIT.mkdir(parents=True, exist_ok=True)
    gebieden = natura2000()
    hutten, parken = osm()
    for park in parken:  # nationaal park binnen een Natura 2000-gebied: label erbij; anders als los punt
        thuis = next((g for g in gebieden if binnen(park["punt"], g["polys"])), None)
        if thuis:
            thuis.setdefault("parken", []).append(park["naam"])
        else:
            gebieden.append({"id": "np-" + park["naam"].lower().replace(" ", "-"), "naam": park["naam"], "polys": None,
                             "punt": [round(park["punt"][0], 5), round(park["punt"][1], 5)], "parken": [park["naam"]]})
    namen = lees(NAMEN_BESTAND, {})
    gevoelig = {n.lower() for n in lees(GEVOELIG, {"soorten": []})["soorten"]}
    features, status = [], {}
    for g in gebieden:
        punt = g.get("punt") or middelpunt(g["polys"])
        g["wkt"] = wkt(g["polys"]) if g["polys"] else (
            f"POLYGON(({punt[0]-.03} {punt[1]-.02},{punt[0]+.03} {punt[1]-.02},{punt[0]+.03} {punt[1]+.02},"
            f"{punt[0]-.03} {punt[1]+.02},{punt[0]-.03} {punt[1]-.02}))")
        try:
            status[g["id"]] = nu(g, namen, gevoelig)
        except Exception as fout:
            print(f"{g['naam']}: overgeslagen ({fout})", file=sys.stderr)
            continue
        geom = {"type": "MultiPolygon", "coordinates": g["polys"]} if g["polys"] else {"type": "Point", "coordinates": punt}
        features.append({"type": "Feature", "id": g["id"], "geometry": geom,
                         "properties": {"id": g["id"], "naam": g["naam"], "punt": punt,
                                        "nationaal_park": ", ".join(g.get("parken", [])) or None}})
        print(f"{g['naam']}: {status[g['id']]['soorten_week']} soorten deze week, {len(status[g['id']]['bijzonder'])} bijzonder")
    schrijf(NAMEN_BESTAND, namen)
    schrijf(UIT / "gebieden.geojson", {"type": "FeatureCollection", "features": features,
                                       "bron": "Natura 2000: PDOK (RVO). Nationale parken: OpenStreetMap (ODbL)."})
    schrijf(UIT / "kijkhutten.geojson", {"type": "FeatureCollection", "features": hutten, "bron": "OpenStreetMap (ODbL)"})
    schrijf(UIT / "gebieden-nu.json", {"bijgewerkt": datetime.date.today().isoformat(),
                                       "bron": "GBIF: Observation.org (CC BY-NC 4.0) en eBird (CC BY 4.0)", "gebieden": status})


if __name__ == "__main__":
    main()
