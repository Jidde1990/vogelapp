"""Per vogelsoort: in welke vogelgebieden hij de laatste 30 dagen het vaakst is gezien (elke nacht, GitHub Actions).

Wens Jidde (13 dec 2026): op elke soortpagina een kaart met de gebieden waar de soort recent het vaakst is gezien.
Bron: Observation.org (Waarneming.nl) via GBIF, CC BY-NC 4.0. Per gebied één telling per soort binnen de echte
gebiedsvorm (GBIF-parameter geometry). Weigert GBIF de vorm (bijv. een ring die zichzelf raakt door een 'snede' voor een gat), dan halen we de
meldingen in het omringende kader op en tellen we zelf alleen de punten binnen de vorm (even-oneven-regel).
Nooit gevoelige soorten of ontsnapte exoten.
Wens Jidde (13/14 dec): ook de meldingen zelf zien, overal in Nederland (ook buiten de gebieden). Daarom per soort alle
meldingen van de laatste 30 dagen als punt (afgerond op 3 decimalen, ~100 m) met datum: data/soort-punten/<soortpagina>.json.
Bij heel algemene soorten alleen de nieuwste PUNTEN_MAX meldingen (dag voor dag terug vanaf vandaag).
Uitvoer: data/soort-gebieden.json en data/soort-punten/
Gebruik: python scripts/soort_gebieden.py
"""
import json, sys, time, datetime, urllib.request, urllib.parse, urllib.error
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
from ververs_data import API, haal, lees, schrijf, alle_records, DATA, OBS_ORG, VOGELS
from meldingen_gebieden import ontcijfer
from nu_bijzonder import EXOOT

DAGEN = 30
PER_SOORT = 20
PUNTEN_MAX = 3000     # per soort; daarboven alleen de nieuwste meldingen (merel, wilde eend: tienduizenden per maand)
PAUZE = 1.5  # GBIF rekent vormen zwaar: rustig aan, anders 429


def oppervlak(r):
    return sum(r[i - 1][0] * r[i][1] - r[i][0] * r[i - 1][1] for i in range(len(r))) / 2


def dp(pts, tol):
    """Douglas-Peucker: minder punten, zelfde vorm (anders wordt het adres voor GBIF te lang)."""
    if len(pts) < 4:
        return pts
    houd = [False] * len(pts); houd[0] = houd[-1] = True
    stapel = [(0, len(pts) - 1)]
    while stapel:
        a, b = stapel.pop(); (ax, ay), (bx, by) = pts[a], pts[b]
        lengte = ((bx - ax) ** 2 + (by - ay) ** 2) ** .5 or 1e-12
        md, mi = 0, -1
        for i in range(a + 1, b):
            d = abs((bx - ax) * (ay - pts[i][1]) - (ax - pts[i][0]) * (by - ay)) / lengte
            if d > md:
                md, mi = d, i
        if md > tol:
            houd[mi] = True; stapel += [(a, mi), (mi, b)]
    return [p for p, h in zip(pts, houd) if h]


def dp_ring(r, tol):
    """Gesloten ring: splitsen bij het punt het verst van het begin, anders valt alles weg."""
    q = r[:-1] if len(r) > 1 and r[0] == r[-1] else list(r)
    if len(q) < 4:
        return q
    m = max(range(len(q)), key=lambda i: (q[i][0] - q[0][0]) ** 2 + (q[i][1] - q[0][1]) ** 2)
    return dp(q[:m + 1], tol) + dp(q[m:] + [q[0]], tol)[1:-1]


def vereenvoudig(ringen, maxpunten=220):
    tol, uit = 0, ringen
    while sum(len(r) for r in uit) > maxpunten:
        tol = tol * 1.5 if tol else 0.0005
        uit = [q for q in (dp_ring(r, tol) for r in ringen) if len(q) >= 3]
    return uit


def wkt(ringen):
    delen = []
    for r in ringen:
        q = list(r)
        if len(q) > 1 and q[0] == q[-1]:
            q.pop()
        if len(q) < 3:
            continue
        if oppervlak(q) < 0:  # GBIF wil tegen de klok in
            q.reverse()
        q.append(q[0])
        delen.append('((' + ','.join(f'{x} {y}' for x, y in q) + '))')
    return 'MULTIPOLYGON(' + ','.join(delen) + ')'


def facet(vorm, van, tot):
    params = dict(datasetKey=OBS_ORG, taxonKey=VOGELS, occurrenceStatus='PRESENT', eventDate=f'{van},{tot}',
                  limit=0, facet='speciesKey', facetLimit=1000, geometry=vorm)
    url = f'{API}/occurrence/search?' + urllib.parse.urlencode(params, safe=',')
    wacht = 5
    for _ in range(8):
        time.sleep(PAUZE)
        try:
            req = urllib.request.Request(url, headers={'User-Agent': 'vogelapp-data/1.0'})
            with urllib.request.urlopen(req, timeout=120) as r:
                j = json.load(r)
            return {c['name']: c['count'] for c in (j.get('facets') or [{}])[0].get('counts', [])}
        except urllib.error.HTTPError as fout:
            if fout.code == 400:
                return None  # vorm niet geldig
            print(f'  opnieuw ({fout.code})', file=sys.stderr)
        except Exception as fout:
            print(f'  opnieuw ({fout})', file=sys.stderr)
        time.sleep(wacht)
        wacht = min(wacht * 2, 120)
    raise RuntimeError('GBIF gaf geen antwoord')


def binnen(x, y, ringen):
    """Even-oneven over alle ringen: zo tellen gaten (ook via een snede) goed."""
    c = False
    for r in ringen:
        j = len(r) - 1
        for i in range(len(r)):
            (xi, yi), (xj, yj) = r[i], r[j]
            if (yi > y) != (yj > y) and x < (xj - xi) * (y - yi) / (yj - yi) + xi:
                c = not c
            j = i
    return c


def zelf_tellen(ringen, van, tot):
    """Meldingen in het kader ophalen, per dag (diep bladeren is bij GBIF erg traag), en zelf tellen binnen de vorm."""
    pts = [p for r in ringen for p in r]
    w, o = min(p[0] for p in pts), max(p[0] for p in pts)
    z, n = min(p[1] for p in pts), max(p[1] for p in pts)
    telling, dag = {}, van
    while dag <= tot:
        for rec in alle_records(datasetKey=OBS_ORG, taxonKey=VOGELS, occurrenceStatus='PRESENT', eventDate=dag.isoformat(),
                                decimalLatitude=f'{z:.4f},{n:.4f}', decimalLongitude=f'{w:.4f},{o:.4f}'):
            k, x, y = rec.get('speciesKey'), rec.get('decimalLongitude'), rec.get('decimalLatitude')
            if k is not None and x is not None and binnen(x, y, ringen):
                telling[str(k)] = telling.get(str(k), 0) + 1
        dag += datetime.timedelta(days=1)
    return telling


def punt(rec):
    return [round(rec['decimalLongitude'], 3), round(rec['decimalLatitude'], 3), (rec.get('eventDate') or '')[5:10]]


def punten_nl(sleutel, van, tot):
    """Alle meldingen van één soort in Nederland in de periode; bij heel veel alleen de nieuwste PUNTEN_MAX.
    Geeft (punten, totaal, vanaf): vanaf = eerste dag die meetelt als we moesten afkappen, anders None."""
    basis = dict(datasetKey=OBS_ORG, taxonKey=sleutel, occurrenceStatus='PRESENT', country='NL', hasCoordinate='true')
    totaal = haal('occurrence/search', limit=0, eventDate=f'{van},{tot}', **basis).get('count', 0)
    goed = lambda r: r.get('decimalLongitude') is not None and r.get('decimalLatitude') is not None
    if totaal <= PUNTEN_MAX:
        return [punt(r) for r in alle_records(eventDate=f'{van},{tot}', **basis) if goed(r)], totaal, None
    uit, dag = [], tot
    while dag >= van and len(uit) < PUNTEN_MAX:  # dag voor dag terug, nieuwste eerst
        uit += [punt(r) for r in alle_records(eventDate=dag.isoformat(), **basis) if goed(r)]
        dag -= datetime.timedelta(days=1)
    return uit, totaal, (dag + datetime.timedelta(days=1)).isoformat()


def main():
    tot = datetime.date.today()
    van = tot - datetime.timedelta(days=DAGEN)
    od = lees(DATA.parent / 'ontdek' / 'data.json', {})
    namen = lees(DATA / 'soortnamen.json', {}).get('namen', {})
    gevoelig = set(lees(DATA / 'gevoelig.json', {}).get('soorten', []))
    exoot = EXOOT | set(lees(DATA / 'exoten.json', {}).get('soorten', []))
    per_soort, mislukt, per_ring = {}, [], []
    sleutels = {}  # naam -> GBIF-soortsleutel; per_ring: gebieden die we zelf binnen de vorm geteld hebben
    for g in od.get('gebieden', []):
        ringen = g.get('ringen') or []
        if isinstance(ringen, str):
            ringen = [ringen]
        ringen = [ontcijfer(r) for r in ringen if r]
        if not ringen or g.get('openwater'):
            continue
        try:
            telling = facet(wkt(vereenvoudig(ringen)), van, tot)
            if telling is None:  # vorm geweigerd: zelf tellen binnen de echte vorm
                per_ring.append(g['id'])
                telling = zelf_tellen(ringen, van, tot)
        except RuntimeError as fout:
            print(f'{g["id"]}: {fout}', file=sys.stderr)
            mislukt.append(g['id'])
            continue
        for sleutel, n in (telling or {}).items():
            naam = namen.get(str(sleutel))
            if not naam or naam in gevoelig or naam in exoot:
                continue
            per_soort.setdefault(naam, []).append([g['id'], n])
            sleutels[naam] = str(sleutel)
    if len(mislukt) > len(od.get('gebieden', [])) // 4:
        sys.exit(f'Te veel gebieden mislukt ({len(mislukt)}): oude bestand blijft staan')
    uit = {naam: sorted(lijst, key=lambda x: -x[1])[:PER_SOORT] for naam, lijst in sorted(per_soort.items())}
    schrijf(DATA / 'soort-gebieden.json', {
        'bijgewerkt': tot.isoformat(), 'van': van.isoformat(), 'tot': tot.isoformat(), 'dagen': DAGEN,
        'bron': 'Observation.org via GBIF, CC BY-NC 4.0',
        'uitleg': 'Per soort de vogelgebieden (id uit ontdek/data.json) met het aantal meldingen binnen het gebied, meeste eerst.',
        'zelf_geteld': per_ring, 'mislukt': mislukt, 'soorten': uit})
    print(f'{len(uit)} soorten, {len(mislukt)} gebieden mislukt, {len(per_ring)} zelf geteld')

    # Losse meldingen in heel Nederland, één bestand per soortpagina
    pagina = {n: v.get('pagina') for n, v in lees(DATA / 'soortenlijst.json', {}).get('soorten', {}).items()}
    map_ = DATA / 'soort-punten'
    map_.mkdir(exist_ok=True)
    gemaakt = set()
    for naam in uit:
        slug = pagina.get(naam)
        if not slug:
            continue
        try:
            pts, totaal, vanaf = punten_nl(sleutels[naam], van, tot)
        except RuntimeError as fout:
            print(f'{naam}: {fout}', file=sys.stderr)
            if (map_ / f'{slug}.json').exists():
                gemaakt.add(f'{slug}.json')  # oude bestand laten staan
            continue
        uniek = sorted({tuple(p) for p in pts}, key=lambda p: p[2], reverse=True)  # zelfde plek en dag maar één keer
        if uniek:
            (map_ / f'{slug}.json').write_text(json.dumps({'van': van.isoformat(), 'tot': tot.isoformat(), 'totaal': totaal,
                'vanaf': vanaf, 'punten': [list(p) for p in uniek]}, separators=(',', ':')), 'utf-8')
            gemaakt.add(f'{slug}.json')
    for oud in map_.glob('*.json'):  # soorten die niet meer gezien zijn
        if oud.name not in gemaakt:
            oud.unlink()
    print(f'{len(gemaakt)} soorten met losse meldingen')


if __name__ == '__main__':
    main()
