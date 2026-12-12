"""'Nu bijzonder in Nederland', elke nacht (GitHub Actions; daar is GBIF bereikbaar).

Regel van Jidde (10 dec 2026), naar model van Waarneming:
- ZELDZAAM (rood): staat er altijd in, zodra hij de afgelopen 14 dagen gemeld is.
- SCHAARS (geel): alleen als hij op één plek vaker (>= 3 meldingen) en door meerdere mensen (>= 2) gemeld is,
  en de laatste melding hooguit 3 dagen oud is (hij zit er nog). Eenmalig of overvliegend telt niet.
- Nooit gevoelige soorten, exoten of ontsnapte kooivogels.
- Volgorde: eerst zeldzaam, daarna schaars; binnen elke groep de soort die door de meeste mensen gezien is eerst.

Zeldzaamheid = kans om hem in deze maand in Nederland te zien (data/maand/<m>.json, anders data/kans-landelijk.json; eBird-lijsten 2016-2025)
en het aandeel vogelgebieden waar hij in deze maand gemeld wordt (data/maand/<m>.json, anders data/landelijk.json).
Gebruik: python scripts/nu_bijzonder.py
"""
import json, datetime, sys
from collections import defaultdict
sys.path.insert(0, str(__import__('pathlib').Path(__file__).resolve().parent))
from ververs_data import haal, alle_records, nederlandse_naam, lees, schrijf, DATA, NAMEN_BESTAND, OBS_ORG, VOGELS

DAGEN = 14
MAX = 8
EXOOT = {'Stadsduif', 'Mandarijneend', 'Nijlgans', 'Halsbandparkiet', 'Grote Canadese gans', 'Muskuseend', 'Soepgans',
         'Boerengans', 'Casarca', 'Indische gans', 'Zwarte zwaan', 'Fazant', 'Grasparkiet', 'Roze pelikaan', 'Kaapse casarca',
         'Chileense flamingo', 'Witwangeend', 'Bahamapijlstaart', 'Carolinaeend', 'Brilcasarca', 'Valkparkiet', 'Rosé flamingo',
         'Nandoe', 'Rotsduif', 'Heilige ibis', 'Zwartkopibis', 'Monniksparkiet', 'Alexanderparkiet', 'Kaneelcasarca', 'Manengans'}


def foto_van(naam, wet):
    """Foto voor een soort zonder eigen foto: de standaardfoto van iNaturalist (door hen gekozen), alleen CC BY of CC0."""
    import urllib.request, urllib.parse, re
    slug = re.sub(r'[^a-z0-9]+', '-', naam.lower()).strip('-')
    pad = DATA.parent / 'fotos' / f'nb-{slug}.jpg'
    info = DATA.parent / 'fotos' / f'nb-{slug}.json'
    if pad.exists() and info.exists():
        return json.loads(info.read_text('utf-8'))
    try:
        url = 'https://api.inaturalist.org/v1/taxa?' + urllib.parse.urlencode({'q': wet, 'rank': 'species', 'per_page': 1})
        with urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'vogelapp-data/1.0'}), timeout=30) as r:
            t = json.load(r)['results'][0]
        f = t.get('default_photo') or {}
        if t.get('name') != wet:
            return None
        if f.get('license_code') not in ('cc-by', 'cc0'):
            # anders: de eerstvolgende door iNaturalist uitgekozen soortfoto (taxon_photos) met CC BY
            with urllib.request.urlopen(urllib.request.Request(f"https://api.inaturalist.org/v1/taxa/{t['id']}", headers={'User-Agent': 'vogelapp-data/1.0'}), timeout=30) as r:
                tp = json.load(r)['results'][0].get('taxon_photos', [])
            fotos = [x['photo'] for x in tp if (x.get('photo') or {}).get('license_code') == 'cc-by']
            if not fotos:
                return None
            f = {'medium_url': fotos[0]['url'].replace('square', 'medium'), 'license_code': 'cc-by', 'attribution': fotos[0].get('attribution', '')}
        with urllib.request.urlopen(f['medium_url'].replace('medium', 'large'), timeout=60) as r:
            pad.write_bytes(r.read())
        meta = {'foto': f'fotos/nb-{slug}.jpg', 'door': re.sub(r'^\(c\)\s*', '', f.get('attribution', '')).split(',')[0] + (' (CC BY)' if f['license_code'] == 'cc-by' else ' (CC0)')}
        info.write_text(json.dumps(meta, ensure_ascii=False), 'utf-8')
        return meta
    except Exception as fout:
        print(f'  geen foto voor {naam}: {fout}', file=sys.stderr)
        return None


def cel(r):
    """Hokje van ongeveer 5 km (GBIF-kopie van Waarneming is niet preciezer). Nooit een exact punt."""
    la, lo = r.get('decimalLatitude'), r.get('decimalLongitude')
    if la is None or lo is None:
        return None
    return (round(round(la / 0.045) * 0.045, 3), round(round(lo / 0.073) * 0.073, 3))


def soort_van(kans, aandeel, naam):
    k, a = kans.get(naam), aandeel.get(naam)
    if (k is None or k <= 0.2) and (a is None or a <= 0.02):
        return 'ZELDZAAM'
    if (k is None or k < 1.5) and (a is None or a < 0.2):
        return 'SCHAARS'
    return None


def main():
    vandaag = datetime.date.today()
    van = vandaag - datetime.timedelta(days=DAGEN)
    kans = lees(DATA / 'kans-landelijk.json', {}).get('kans', {})
    aandeel = lees(DATA / 'landelijk.json', {}).get('aandeel', {})
    # maanddata (data/maand/<m>.json) gaat voor de oude decemberbestanden
    md = lees(DATA / 'maand' / f'{vandaag.month}.json', {})
    if md:
        kans = (md.get('kansNL') or {}).get('kans') or kans
        aandeel = md.get('aandeel') or aandeel
    gevoelig = set(lees(DATA / 'gevoelig.json', {}).get('soorten', []))
    filters = dict(datasetKey=OBS_ORG, taxonKey=VOGELS, country='NL', eventDate=f'{van},{vandaag}', occurrenceStatus='PRESENT')
    facet = haal('occurrence/search', limit=0, facet='speciesKey', facetLimit=2000, **filters)
    tellingen = {f['name']: f['count'] for fc in facet.get('facets', []) for f in fc['counts']}
    kandidaten = []
    # GBIF-sleutel naar onze vaste Nederlandse naam (GBIF zegt bijv. 'Holeduif' of 'Bergvink'); exoten staan er niet in.
    soortnamen = lees(DATA / 'soortnamen.json', {}).get('namen', {})
    for key, n in tellingen.items():
        naam = soortnamen.get(str(key))
        if not naam or naam in EXOOT or naam in gevoelig:
            continue
        label = soort_van(kans, aandeel, naam)
        if label:
            kandidaten.append((key, naam, label, n))
    uit = []
    for key, naam, label, n in kandidaten:
        plekken = defaultdict(lambda: {'n': 0, 'mensen': set(), 'laatst': '', 'plek': '', 'prov': ''})
        mensen, laatst, wet = set(), '', None
        cellen = {}
        for i, r in enumerate(alle_records(speciesKey=key, **filters)):
            if i >= 900:
                break
            datum = (r.get('eventDate') or '')[:10]
            wet = wet or r.get('species')
            wie = r.get('recordedBy') or f"{datum}|{r.get('locality')}"
            plaats = (r.get('locality') or '').split(' - ')[0].strip() or 'onbekend'
            p = plekken[plaats]
            p['n'] += 1; p['mensen'].add(wie); p['plek'] = plaats; p['prov'] = r.get('stateProvince') or p['prov']
            p['laatst'] = max(p['laatst'], datum)
            mensen.add(wie); laatst = max(laatst, datum)
            c = cel(r)
            if c:
                x = cellen.setdefault(c, {'la': c[0], 'lo': c[1], 'n': 0, 'eerste': datum, 'laatst': datum, 'plek': plaats})
                x['n'] += 1; x['eerste'] = min(x['eerste'], datum); x['laatst'] = max(x['laatst'], datum)
        if not plekken:
            continue
        beste = max(plekken.values(), key=lambda p: (len(p['mensen']), p['n'], p['laatst']))
        if label == 'SCHAARS':
            vers = beste['laatst'] and (vandaag - datetime.date.fromisoformat(beste['laatst'])).days <= 3
            if not (beste['n'] >= 3 and len(beste['mensen']) >= 2 and vers):
                continue
        uit.append({'wet': wet, 'naam': naam, 'label': label, 'n': n, 'mensen': len(mensen), 'laatst': laatst,
                    'plek': beste['plek'] + (f" ({beste['prov']})" if beste['prov'] else ''), 'plekken': len(plekken),
                    'cellen': sorted(cellen.values(), key=lambda x: x['laatst'], reverse=True)[:60]})
    uit.sort(key=lambda s: (s['label'] != 'ZELDZAAM', -s['mensen'], -s['n']))
    vast = lees(DATA / 'soortenlijst.json', {}).get('soorten', {})
    # Regel Jidde (11 dec): een vogel altijd tonen, ook zonder soortpagina; die pagina wordt dan zo snel mogelijk gemaakt.
    # Getoonde soorten zonder pagina komen op de wachtlijst voor de soortpagina-makers (voorrang).
    wacht = [{'naam': x['naam'], 'label': x['label'], 'mensen': x['mensen'], 'n': x['n']} for x in uit[:MAX] if not (vast.get(x['naam']) or {}).get('pagina')]
    for x in uit[:MAX]:
        if not (vast.get(x['naam']) or {}).get('foto') and x['wet']:
            x.update(foto_van(x['naam'], x['wet']) or {})
    schrijf(DATA / 'nu-bijzonder.json', {'bijgewerkt': vandaag.isoformat(), 'van': van.isoformat(),
                                        'bron': 'Observation.org via GBIF, CC BY-NC 4.0', 'regel': __doc__.split('\n\n')[1],
                                        'soorten': uit[:MAX], 'wacht_op_pagina': wacht})
    print(f"wacht op soortpagina: {', '.join(w['naam'] for w in wacht) or 'geen'}")
    print(f"nu bijzonder: {len(uit)} soorten, getoond {min(len(uit), MAX)}: " + ', '.join(s['naam'] for s in uit[:MAX]))


if __name__ == '__main__':
    main()
