#!/usr/bin/env python3
"""Zeldzaamheid in heel Nederland (groepslijsten op de Jij-pagina, Jidde 15/16 dec):
gemiddeld aantal meldingen per jaar in heel NL (Waarneming + eBird via GBIF, 2021-2025),
opgeteld over de 12 maanden uit data/maand-gezien.json. Lager = zeldzamer.
Niet de eBird-kans: daar ontbreken soorten die eBird verbergt (bv. Havik) en zeldzame soorten
staan er allemaal op ~0%. Schrijft data/zeldzaamheid.json {soort: meldingen per jaar}.
Draait in data.yml direct na maand_gezien.py."""
import json, os
R = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
mg = json.load(open(f'{R}/data/maand-gezien.json'))['soorten']
uit = {s: int(round(sum(v))) for s, v in sorted(mg.items()) if isinstance(v, list)}
json.dump(uit, open(f'{R}/data/zeldzaamheid.json', 'w'), ensure_ascii=False, separators=(',', ':'))
print(len(uit), 'soorten')
