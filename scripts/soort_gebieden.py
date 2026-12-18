"""Per vogelsoort: waar hij de laatste 30 dagen is gezien (elke nacht, GitHub Actions).

Wens Jidde (13 dec 2026): op elke soortpagina een kaart met de gebieden waar de soort recent het vaakst is gezien.
Wens Jidde (13/14 dec): ook de meldingen zelf zien, overal in Nederland (ook buiten de gebieden).
Bron: Observation.org (Waarneming.nl) via GBIF, CC BY-NC 4.0. Nooit gevoelige soorten of ontsnapte exoten.

Werkwijze (16 dec, sneller en eerlijker dan tellen per gebiedsvorm bij GBIF):
- per soort ALLE meldingen van de laatste 30 dagen in Nederland ophalen (per dag als het er veel zijn: diep bladeren is traag);
- zelf tellen per vogelgebied: punt binnen de vorm (even-oneven-regel), of binnen STRAAL_KM van het punt bij gebieden zonder vorm;
- meldingen buiten alle gebieden groeperen in hokken van ~2 km: drukke plekken buiten de gebieden (veld 'buiten'),
  met de dichtstbijzijnde plaatsnaam, zodat de top 5 kan laten zien dat een soort vooral bij bijv. Zeewolde zit (Jidde 16 dec);
- punten (afgerond op 3 decimalen, ~100 m) met datum naar data/soort-punten/<soortpagina>.json, max PUNTEN_MAX nieuwste.
Uitvoer: data/soort-gebieden.json en data/soort-punten/
Gebruik: python scripts/soort_gebieden.py
"""
import re
import json, sys, math, datetime
from collections import Counter
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
from ververs_data import haal, lees, schrijf, alle_records, DATA, OBS_ORG
from meldingen_gebieden import ontcijfer
from nu_bijzonder import EXOOT

DAGEN = 30
PER_SOORT = 20
PUNTEN_MAX = 3000     # per soort in het puntenbestand; daarboven alleen de nieuwste (tellen gebeurt over alle meldingen)
PER_DAG_VANAF = 2500  # meer meldingen dan dit in 30 dagen: per dag ophalen
STRAAL_KM = 1.5       # gebieden zonder vorm (alleen een punt): meldingen binnen deze afstand tellen mee
HOK = (0.03, 0.018)   # hokken voor plekken buiten de gebieden, ~2 x 2 km
BUITEN_MAX = 5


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


def km(x1, y1, x2, y2):
    return math.hypot((x1 - x2) * 111.32 * math.cos(math.radians(52.2)), (y1 - y2) * 110.57)


def punt(rec):
    # vierde veld: plaats volgens Waarneming ('Zeewolde - Eemmeerdijk' -> 'Zeewolde'), alleen om plekken te benoemen
    plaats = (rec.get('locality') or '').split(' - ')[0].strip()
    return [round(rec['decimalLongitude'], 3), round(rec['decimalLatitude'], 3), (rec.get('eventDate') or '')[5:10], plaats]


def meldingen(sleutel, van, tot):
    """Alle meldingen van één soort in Nederland in de periode, nieuwste dagen eerst als we per dag gaan."""
    basis = dict(datasetKey=OBS_ORG, taxonKey=sleutel, occurrenceStatus='PRESENT', country='NL', hasCoordinate='true')
    totaal = haal('occurrence/search', limit=0, eventDate=f'{van},{tot}', **basis).get('count', 0)
    goed = lambda r: r.get('decimalLongitude') is not None and r.get('decimalLatitude') is not None
    if not totaal:
        return [], 0
    if totaal <= PER_DAG_VANAF:
        return [punt(r) for r in alle_records(eventDate=f'{van},{tot}', **basis) if goed(r)], totaal
    uit, dag = [], tot
    while dag >= van:
        uit += [punt(r) for r in alle_records(eventDate=dag.isoformat(), **basis) if goed(r)]
        dag -= datetime.timedelta(days=1)
    return uit, totaal


def gebieden_klaar(od):
    """Vormen (met kader) of punt per gebied; open water telt niet mee (geen echte plek om heen te gaan)."""
    uit = []
    for g in od.get('gebieden', []):
        if g.get('openwater'):
            continue
        ringen = g.get('ringen') or []
        ringen = [ringen] if isinstance(ringen, str) else ringen
        ringen = [ontcijfer(r) for r in ringen if r]
        if ringen:
            pts = [p for r in ringen for p in r]
            kader = (min(p[0] for p in pts), min(p[1] for p in pts), max(p[0] for p in pts), max(p[1] for p in pts))
            uit.append({'id': g['id'], 'ringen': ringen, 'kader': kader})
        elif g.get('punt'):
            x, y = g['punt']
            d = STRAAL_KM / 111.32 / math.cos(math.radians(52.2)) * 1.01
            uit.append({'id': g['id'], 'punt': (x, y), 'kader': (x - d, y - d / 1.6, x + d, y + d / 1.6)})
    return uit


def in_gebied(x, y, g):
    a, b, c, d = g['kader']
    if not (a <= x <= c and b <= y <= d):
        return False
    return binnen(x, y, g['ringen']) if 'ringen' in g else km(x, y, *g['punt']) <= STRAAL_KM


def dichtste_plaats(x, y, plaatsen):
    # terugval als Waarneming geen plaats geeft; grotere plaatsen iets voortrekken
    beste = min(plaatsen, key=lambda p: km(x, y, p[1], p[2]) - (2 if p[3] >= 10000 else 0))
    return beste[0]


def plekken_buiten(los, plaatsen):
    """Drukke plekken buiten alle gebieden: hokken van ~2 x 2 km; steeds het drukste hok plus de 8 hokken eromheen
    (blok van ~6 x 6 km) vormen één plek. De stip staat midden in het drukste hok. Zo is een plek nooit groter dan
    het blok, en kan de controle (I27) precies nagaan welke waarnemingen erbij horen."""
    hokken = {}
    for p in los:
        hokken.setdefault((int(p[0] // HOK[0]), int(p[1] // HOK[1])), []).append(p)
    uit = []
    while hokken and len(uit) < BUITEN_MAX:
        (i, j), _ = max(hokken.items(), key=lambda kv: len(kv[1]))
        ps = [q for di in (-1, 0, 1) for dj in (-1, 0, 1) for q in hokken.pop((i + di, j + dj), [])]
        if len(ps) < 2:
            break
        # alleen echte plaatsnamen van de melder; namen met cijfers (wegen als 'A2', genummerde plassen als
        # 'Kraaijenbergse Plassen 8') vallen af, dan de dichtstbijzijnde woonplaats (Jidde 18 dec)
        namen = Counter(q[3] for q in ps if len(q) > 3 and q[3] and not re.search(r'\d', q[3]))
        cx, cy = (i + 0.5) * HOK[0], (j + 0.5) * HOK[1]
        naam = namen.most_common(1)[0][0] if namen else (dichtste_plaats(cx, cy, plaatsen) if plaatsen else '')
        uit.append([round(cx, 4), round(cy, 4), len(ps), naam])
    return uit


def main():
    tot = datetime.date.today()
    van = tot - datetime.timedelta(days=DAGEN)
    od = lees(DATA.parent / 'ontdek' / 'data.json', {})
    namen = lees(DATA / 'soortnamen.json', {}).get('namen', {})
    gevoelig = set(lees(DATA / 'gevoelig.json', {}).get('soorten', []))
    exoot = EXOOT | set(lees(DATA / 'exoten.json', {}).get('soorten', []))
    pagina = {n: v.get('pagina') for n, v in lees(DATA / 'soortenlijst.json', {}).get('soorten', {}).items()}
    plaatsen = [p for p in lees(DATA.parent / 'ontdek' / 'plaatsen.json', []) if p[3] >= 1000]
    sleutel_van = {}
    for k, n in namen.items():
        sleutel_van.setdefault(n, k)
    gebieden = gebieden_klaar(od)

    soorten, buiten_alles, mislukt = {}, {}, []
    map_ = DATA / 'soort-punten'
    map_.mkdir(exist_ok=True)
    gemaakt = set()
    for naam, slug in sorted(pagina.items()):
        if not slug or naam in gevoelig or naam in exoot or naam not in sleutel_van:
            continue
        try:
            pts, totaal = meldingen(sleutel_van[naam], van, tot)
        except RuntimeError as fout:
            print(f'{naam}: {fout}', file=sys.stderr)
            mislukt.append(naam)
            if (map_ / f'{slug}.json').exists():
                gemaakt.add(f'{slug}.json')  # oude bestand laten staan
            continue
        if not pts:
            continue
        telling, los = {}, []
        for q in pts:
            raak = [g['id'] for g in gebieden if in_gebied(q[0], q[1], g)]
            for gid in raak:
                telling[gid] = telling.get(gid, 0) + 1
            if not raak:
                los.append(q)
        if telling:
            soorten[naam] = sorted(([gid, n] for gid, n in telling.items()), key=lambda t: -t[1])[:PER_SOORT]
        buiten = plekken_buiten(los, plaatsen)
        if buiten:
            buiten_alles[naam] = buiten
        uniek = sorted({tuple(p[:3]) for p in pts}, key=lambda p: p[2], reverse=True)  # zelfde plek en dag maar één keer
        vanaf = None
        if len(uniek) > PUNTEN_MAX:
            vanaf_md = uniek[PUNTEN_MAX - 1][2]
            uniek = uniek[:PUNTEN_MAX]
            vanaf = f'{tot.year if vanaf_md <= tot.strftime("%m-%d") else tot.year - 1}-{vanaf_md}'
        (map_ / f'{slug}.json').write_text(json.dumps({'van': van.isoformat(), 'tot': tot.isoformat(), 'totaal': totaal,
            'vanaf': vanaf, 'punten': [list(p) for p in uniek]}, separators=(',', ':')), 'utf-8')
        gemaakt.add(f'{slug}.json')
    if len(mislukt) > 40:
        sys.exit(f'Te veel soorten mislukt ({len(mislukt)}): oude bestanden blijven staan')
    for oud in map_.glob('*.json'):  # soorten die niet meer gezien zijn
        if oud.name not in gemaakt:
            oud.unlink()
    schrijf(DATA / 'soort-gebieden.json', {
        'bijgewerkt': tot.isoformat(), 'van': van.isoformat(), 'tot': tot.isoformat(), 'dagen': DAGEN,
        'bron': 'Observation.org via GBIF, CC BY-NC 4.0',
        'uitleg': ('soorten: per soort de vogelgebieden (id uit ontdek/data.json) met het aantal meldingen binnen het gebied '
                   f'(gebied zonder vorm: binnen {STRAAL_KM} km), meeste eerst. buiten: drukste plekken buiten alle gebieden '
                   '[lengte, breedte, aantal, dichtstbijzijnde plaats].'),
        'mislukt': mislukt, 'soorten': dict(sorted(soorten.items())), 'buiten': dict(sorted(buiten_alles.items()))})
    print(f'{len(soorten)} soorten met gebieden, {len(buiten_alles)} met plekken buiten gebieden, '
          f'{len(gemaakt)} puntenbestanden, {len(mislukt)} mislukt')


if __name__ == '__main__':
    main()
