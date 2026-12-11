"""Proefadres kleiner maken: foto's die precies gelijk zijn aan die van de live versie worden niet nog eens meegestuurd.
De verwijzingen in de proefkopie gaan dan naar /vogelapp/fotos/ (de live map). Zo blijft de site onder de 1 GB van GitHub Pages.
Gebruik (in pages.yml): python scripts/proef_fotos.py <proefmap>
"""
import filecmp, os, re, sys
from pathlib import Path

proef = Path(sys.argv[1]); live = Path('fotos')
weg = set()
for f in (proef / 'fotos').glob('*'):
    if f.is_file() and (live / f.name).is_file() and filecmp.cmp(f, live / f.name, shallow=False):
        weg.add(f.name); f.unlink()
if weg:
    patroon = re.compile(r'(?<![\w./])fotos/([\w.-]+)')
    for f in proef.rglob('*'):
        if f.suffix in ('.json', '.js', '.html') and f.is_file() and 'fotos' not in f.parts:
            t = f.read_text('utf-8')
            n = patroon.sub(lambda m: '/vogelapp/fotos/' + m[1] if m[1] in weg else m[0], t)
            if n != t:
                f.write_text(n, 'utf-8')
print(f'{proef}: {len(weg)} foto\'s gedeeld met live')
