#!/usr/bin/env python3
"""Zeldzaamheid door het jaar heen (Jidde 15 dec, groepslijsten op de Jij-pagina):
gemiddelde landelijke kans (% eBird-lijsten) over de 12 maanden uit data/maand/<m>.json.
Lager = zeldzamer. Schrijft data/zeldzaamheid.json {soort: kans}. Opnieuw draaien als de maanddata verandert."""
import json, os
R = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
som = {}
for m in range(1, 13):
    k = json.load(open(f'{R}/data/maand/{m}.json')).get('kansNL', {})
    k = k.get('kans', k) if isinstance(k, dict) else {}
    for s, v in k.items():
        if isinstance(v, (int, float)): som[s] = som.get(s, 0) + v
uit = {s: round(v / 12, 2) for s, v in sorted(som.items())}
json.dump(uit, open(f'{R}/data/zeldzaamheid.json', 'w'), ensure_ascii=False, separators=(',', ':'))
print(len(uit), 'soorten')
