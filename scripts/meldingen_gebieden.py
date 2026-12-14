"""Bijzondere vogels per vogelgebied, met waar en wanneer (elke nacht, GitHub Actions; daar is GBIF bereikbaar).

Wens Jidde (11 dec 2026): bij bijzondere vogels staat overal een linkje naar de echte waarnemingen.
Per gebied: meldingen van Observation.org (via GBIF, CC BY-NC 4.0) van de laatste 30 dagen, binnen het gebied
plus een randje (GBIF-coördinaten van Waarneming zijn maar op ~5 km nauwkeurig).
Bijzonder hier = minstens 2 meldingen, kans hier (of in NL) onder 5% en in minder dan de helft van de gebieden gemeld.
Nooit gevoelige soorten of ontsnapte exoten. Plekken alleen als hokjes van ~5 km.
Uitvoer: data/gebied-meldingen.json
Gebruik: python scripts/meldingen_gebieden.py
"""
import json, datetime, sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
from ververs_data import haal, alle_records, lees, schrijf, DATA, OBS_ORG, VOGELS
from nu_bijzonder import cel, EXOOT

DAGEN = 30
PER_GEBIED = 6
RAND_LA, RAND_LO = 0.02, 0.03


def ontcijfer(s, prec=4):
    pts, i, la, lo, f = [], 0, 0, 0, 10 ** prec
    while i < len(s):
        vals = []
        for _ in range(2):
            r = sh = 0
            while True:
                b = ord(s[i]) - 63; i += 1
                r |= (b & 31) << sh; sh += 5
                if b < 32:
                    break
            vals.append(~(r >> 1) if r & 1 else r >> 1)
        la += vals[0]; lo += vals[1]
        pts.append((lo / f, la / f))
    return pts


def doos(g):
    ringen = g.get('ringen') or []
    if isinstance(ringen, str):
        ringen = [ringen]
    pts = [p for r in ringen for p in ontcijfer(r)] or [tuple(g['punt'])]
    los, las = [p[0] for p in pts], [p[1] for p in pts]
    return min(los) - RAND_LO, min(las) - RAND_LA, max(los) + RAND_LO, max(las) + RAND_LA


def vormen(g):
    """Ringen van het gebied als lijsten (lo, la); leeg bij een puntgebied."""
    ringen = g.get('ringen') or []
    if isinstance(ringen, str):
        ringen = [ringen] if ringen != 'None' else []
    return [ontcijfer(r) for r in ringen if r]


def binnen(lo, la, g, rs):
    """Ligt de melding echt in dit gebied? (Jidde 14 dec: rosse franjepoot van de Zuidpier stond bij Zuid-Kennemerland.)
    In de vorm (even-oneven over alle ringen) of binnen ~400 m van de rand; een puntgebied: binnen 2,5 km van het punt."""
    if not rs:
        plo, pla = g['punt']
        return ((lo - plo) * 68) ** 2 + ((la - pla) * 111) ** 2 <= 2.5 ** 2
    tel = False
    for r in rs:
        for (x1, y1), (x2, y2) in zip(r, r[1:] + r[:1]):
            if (y1 > la) != (y2 > la) and lo < (x2 - x1) * (la - y1) / ((y2 - y1) or 1e-12) + x1:
                tel = not tel
    if tel:
        return True
    return any(((lo - x) * 68) ** 2 + ((la - y) * 111) ** 2 <= 0.4 ** 2 for r in rs for x, y in r)


def main():
    vandaag = datetime.date.today()
    van = vandaag - datetime.timedelta(days=DAGEN)
    od = lees(DATA.parent / 'ontdek' / 'data.json', {})
    soortnamen = lees(DATA / 'soortnamen.json', {}).get('namen', {})
    aandeel = lees(DATA / 'landelijk.json', {}).get('aandeel', {})
    kans_nl = lees(DATA / 'kans-landelijk.json', {}).get('kans', {})
    # maanddata (data/maand/<m>.json) gaat voor de oude decemberbestanden
    md = lees(DATA / 'maand' / f'{vandaag.month}.json', {})
    if md:
        kans_nl = (md.get('kansNL') or {}).get('kans') or kans_nl
        aandeel = md.get('aandeel') or aandeel
        for g in od.get('gebieden', []):
            x = (md.get('gebieden') or {}).get(g['id'])
            if x:
                g['soorten'] = x.get('soorten') or []
    gevoelig = set(lees(DATA / 'gevoelig.json', {}).get('soorten', []))
    exoot = EXOOT | set(lees(DATA / 'exoten.json', {}).get('soorten', []))
    uit = {}
    for g in od.get('gebieden', []):
        if g.get('openwater') or len(g.get('soorten') or []) < 10:
            continue
        w, z, o, n = doos(g)
        filters = dict(datasetKey=OBS_ORG, taxonKey=VOGELS, country='NL', eventDate=f'{van},{vandaag}', occurrenceStatus='PRESENT',
                       decimalLatitude=f'{z:.4f},{n:.4f}', decimalLongitude=f'{w:.4f},{o:.4f}')
        try:
            facet = haal('occurrence/search', limit=0, facet='speciesKey', facetLimit=1000, **filters)
        except RuntimeError as fout:
            print(f'{g["id"]}: {fout}', file=sys.stderr)
            continue
        kans_hier = g.get('kans') or {}
        kand = []
        for f in (facet.get('facets') or [{}])[0].get('counts', []):
            naam = soortnamen.get(str(f['name']))
            if not naam or naam in gevoelig or naam in exoot or f['count'] < 2:
                continue
            k = kans_hier.get(naam, kans_nl.get(naam, 0)) if kans_hier else kans_nl.get(naam, 0)
            if k < 5 and aandeel.get(naam, 1) < 0.5:
                kand.append((aandeel.get(naam, 0), naam, f['name'], f['count']))
        kand.sort()
        lijst, rs = [], vormen(g)
        for _, naam, key, _bbox in kand[:PER_GEBIED * 3]:
            if len(lijst) >= PER_GEBIED:
                break
            cellen, mensen, laatst, aantal = {}, set(), '', 0
            for i, r in enumerate(alle_records(speciesKey=key, **filters)):
                if i >= 300:
                    break
                if r.get('decimalLongitude') is None or not binnen(r['decimalLongitude'], r['decimalLatitude'], g, rs):
                    continue  # alleen meldingen die echt in dit gebied liggen, niet in de rechthoek eromheen
                aantal += 1
                datum = (r.get('eventDate') or '')[:10]
                mensen.add(r.get('recordedBy') or f"{datum}|{r.get('locality')}")
                laatst = max(laatst, datum)
                c = cel(r)
                if c:
                    x = cellen.setdefault(c, {'la': c[0], 'lo': c[1], 'n': 0, 'eerste': datum, 'laatst': datum,
                                              'plek': (r.get('locality') or '').split(' - ')[0].strip()})
                    x['n'] += 1; x['eerste'] = min(x['eerste'], datum); x['laatst'] = max(x['laatst'], datum)
            if aantal < 2:
                continue
            lijst.append({'naam': naam, 'n': aantal, 'mensen': len(mensen), 'laatst': laatst,
                          'cellen': sorted(cellen.values(), key=lambda x: x['laatst'], reverse=True)[:40]})
        if lijst:
            uit[g['id']] = lijst
        print(f"{g['id']} {g['naam']}: " + ', '.join(f"{x['naam']} {x['n']}x" for x in lijst))
    schrijf(DATA / 'gebied-meldingen.json', {'bijgewerkt': vandaag.isoformat(), 'van': van.isoformat(), 'dagen': DAGEN,
                                             'bron': 'Observation.org via GBIF, CC BY-NC 4.0', 'gebieden': uit})
    print(f'{len(uit)} gebieden met bijzondere meldingen')


if __name__ == '__main__':
    main()
