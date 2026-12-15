"""Nieuwe kans per gebied per maand (Jidde akkoord 14 dec 2026, Zuidpier-proef).
kans = (eigen eBird-treffers + K x Waarneming-schatting) / (eigen eBird-lijsten + K)
Waarneming-schatting = isotone kalibratie( factor_soort x aandeel bezoeken met melding ).
Factor per soort uit gebieden met >= MINCAL eBird-lijsten in die maand.
Gebruik: python3 kans_nieuw.py <map-met-bezoeken-<m>.json> <repo> [maanden]
Schrijft kans/kansbron in <repo>/data/maand/<m>.json; rapport naar stdout.
"""
import json, sys, math, collections, statistics as st
sys.path.insert(0, '/mnt/project-files/claude/kansen-weinig-lijsten/scripts')
import namen, os
LS = os.environ.get('LS', '1') == '1'
GLAD = os.environ.get('GLAD', '1') == '1'
BEZ, REPO = sys.argv[1], sys.argv[2]
MAANDEN = [int(x) for x in sys.argv[3].split(',')] if len(sys.argv) > 3 else range(1, 13)
K, MINCAL, MINV = 10, 20, 25
X = json.load(open('/mnt/project-files/claude/maanddata/oogst-gbif-2016-2025.json')); KK = X['K']
def dec(a): return {KK[a[i]]: a[i+1] for i in range(0, len(a), 2)} if a else {}

def pav(pts):
    blocks = []
    for x, y in sorted(pts):
        blocks.append([x, x, y, 1])
        while len(blocks) > 1 and blocks[-2][2]/blocks[-2][3] >= blocks[-1][2]/blocks[-1][3]:
            b = blocks.pop(); a = blocks[-1]; a[1] = b[1]; a[2] += b[2]; a[3] += b[3]
    return [((a[0]+a[1])/2, a[2]/a[3]) for a in blocks]

def fit_curve(pts):
    # gladde stijgende curve y = c*(1-exp(-(a*x)**b)), kleinste kwadraten via rooster
    import math as _m
    best = None
    for c in [0.6, 0.7, 0.8, 0.85, 0.9, 0.95]:
        for a in [0.4, 0.6, 0.8, 1.0, 1.2, 1.5, 2.0, 2.5, 3.0]:
            for b in [0.6, 0.8, 1.0, 1.2, 1.5]:
                err = sum((c*(1-_m.exp(-(a*x)**b))-y)**2 for x, y in pts)
                if best is None or err < best[0]: best = (err, c, a, b)
    _, c, a, b = best
    return ('glad', c, a, b)
def toep(c, x):
    if c[0] == 'glad':
        import math as _m; return c[1]*(1-_m.exp(-(c[2]*x)**c[3]))
    if x <= c[0][0]: return c[0][1]*(x/c[0][0] if c[0][0] > 0 else 1)
    for (x0, y0), (x1, y1) in zip(c, c[1:]):
        if x <= x1: return y0+(y1-y0)*(x-x0)/(x1-x0) if x1 > x0 else y1
    return c[-1][1]

OUD = []
for m in MAANDEN:
    W = json.load(open(f'{BEZ}/bezoeken-{m}.json'))
    MD = json.load(open(f'{REPO}/data/maand/{m}.json')); GB = MD['gebieden']
    R = {gid: dict(n=r[3], sp={k: v for k, v in dec(r[4]).items()}) for gid, r in X['m'][str(m)]['g'].items()}
    def e(g): r = R.get(g); return ({k: v/r['n'] for k, v in r['sp'].items()}, r['n']) if r and r['n'] else ({}, 0)
    def w(g): x = W.get(g); return ({k: v/x['V'] for k, v in x['sp'].items()}, x['V']) if x and x['V'] else ({}, 0)
    def nk(p, g):
        out = {}; ss = set(GB[g]['soorten'])
        for k, v in p.items():
            n = namen.naam(k)
            if n and n in ss: out[n] = max(out.get(n, 0), v)
        return out
    CAL = [g for g in GB if g in W and e(g)[1] >= MINCAL and GB[g]['soorten']]
    num = collections.Counter(); den = collections.Counter(); HITS = collections.Counter()
    for b in CAL:
        eb, nb = e(b); wb, _ = w(b)
        for k in set(eb) | set(wb): num[k] += nb*eb.get(k, 0)*(wb.get(k, 0) if LS else 1); den[k] += nb*wb.get(k, 0)*(wb.get(k, 0) if LS else 1); HITS[k] += nb*eb.get(k, 0)
    f = {k: num[k]/den[k] for k in num if den[k] > 0 and HITS[k] >= 3}; fmed = st.median(f.values())
    raw = lambda g: {k: f.get(k, fmed)*v for k, v in w(g)[0].items()}
    pts = []
    for b in CAL:
        x = nk(raw(b), b); t = nk(e(b)[0], b)
        pts += [(x.get(s, 0), t.get(s, 0)) for s in GB[b]['soorten']]
    C = fit_curve(pts) if GLAD else pav(pts)
    tel = collections.Counter()
    for g, o in GB.items():
        if not o['soorten']: continue
        own, n = e(g); own = nk(own, g); wv = w(g)[1]
        if wv < 5 and n < MINCAL: tel['oud (te weinig data)'] += 1; OUD.append((m, g, wv, n)); continue
        est = {s: toep(C, v) for s, v in nk(raw(g), g).items()} if wv >= 5 else {}
        kk = K*min(1, wv/MINV) if est else 0
        p = {s: (own.get(s, 0)*n + est.get(s, 0)*kk)/(n+kk) for s in o['soorten']}
        p = {s: min(99, round(100*v)) for s, v in p.items() if round(100*v) >= 1}
        if not p: tel['geen'] += 1; continue
        o['kans'] = dict(sorted(p.items(), key=lambda x: -x[1]))
        o['kansbron'] = 'eigen+waarneming' if est and n else ('waarneming' if est else 'eigen')
        tel[o['kansbron']] += 1
    MD['let_op'] = MD['let_op'].split(' kans = ')[0] + (' kans = geschatte kans per bezoek: eigen eBird-lijsten (>=10 soorten) samen met Waarneming-bezoeken'
        ' (waarnemer + dag), per soort omgerekend naar eBird-kans met gebieden die veel lijsten hebben (14 dec 2026).'
        ' kansNL = % van alle eBird-lijsten in Nederland; aandeel = deel van de vogelgebieden waar de soort geregeld gemeld wordt.')
    json.dump(MD, open(f'{REPO}/data/maand/{m}.json', 'w'), ensure_ascii=False, separators=(',', ':'))
    print(m, 'kalibratiegebieden', len(CAL), dict(tel))
print('oud:', OUD)
