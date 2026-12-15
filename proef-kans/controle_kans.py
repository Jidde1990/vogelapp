"""Inhoudscontrole nieuwe kansen (15 dec 2026).
python3 controle_kans.py <bezoeken-map> <repo-nieuw> <repo-oud>
1-4: vorm (elk gebied met soorten heeft kans, 1-99, alleen soorten uit de lijst, geen 'regio' behalve oude restgebieden)
5: toets per maand: gebieden met >=50 eBird-lijsten, geschat ZONDER eigen lijsten en zonder dat gebied in de ijking,
   afwijking t.o.v. eigen lijsten, vergeleken met de oude buren-aanvulling.
6: seizoenscheck: zomergasten in jan/dec en wintergasten in jun/jul niet boven 20%.
"""
import json, sys, math, collections, statistics as st
sys.path.insert(0, '/mnt/project-files/claude/kansen-weinig-lijsten/scripts')
import namen, os
LS = os.environ.get('LS', '1') == '1'
GLAD = os.environ.get('GLAD', '1') == '1'
BEZ, NIEUW, OUD = sys.argv[1:4]
X = json.load(open('/mnt/project-files/claude/maanddata/oogst-gbif-2016-2025.json')); KK = X['K']
dec = lambda a: {KK[a[i]]: a[i+1] for i in range(0, len(a), 2)} if a else {}
GG = {g['id']: g for g in json.load(open(OUD + '/ontdek/data.json'))['gebieden']}
km = lambda a, b: math.hypot((a[0]-b[0])*68, (a[1]-b[1])*111)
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
ZOMER = {'Gierzwaluw', 'Boerenzwaluw', 'Huiszwaluw', 'Tjiftjaf', 'Fitis', 'Zwartkop', 'Grasmus', 'Kleine karekiet', 'Rietzanger', 'Koekoek', 'Visdief', 'Grauwe vliegenvanger', 'Gele kwikstaart', 'Tuinfluiter'}
WINTER = {'Kolgans', 'Smient', 'Kramsvogel', 'Koperwiek', 'Brilduiker', 'Grote zaagbek', 'Toendrarietgans', 'Kleine zwaan', 'Pijlstaart', 'Keep'}
fout = collections.Counter(); voorbeelden = collections.defaultdict(list); toets = {}
for m in range(1, 13):
    N = json.load(open(f'{NIEUW}/data/maand/{m}.json'))['gebieden']; O = json.load(open(f'{OUD}/data/maand/{m}.json'))['gebieden']
    W = json.load(open(f'{BEZ}/bezoeken-{m}.json'))
    for g, o in N.items():
        if not o['soorten']: continue
        k = o.get('kans') or {}
        if not k: fout['1 geen kans'] += 1; voorbeelden['1'].append((m, g))
        if any(not (1 <= v <= 99) or int(v) != v for v in k.values()): fout['2 buiten 1-99'] += 1
        if set(k) - set(o['soorten']): fout['3 soort niet in lijst'] += 1
        if o.get('kansbron') == 'regio': fout['4 nog oude buren-aanvulling (restgebied)'] += 1; voorbeelden['4'].append((m, g))
        if m in (1, 12):
            for s in ZOMER & set(k):
                if k[s] > 20: fout['6 zomergast hoog in winter'] += 1; voorbeelden['6'].append((m, g, s, k[s]))
        if m in (6, 7):
            for s in WINTER & set(k):
                if k[s] > 20: fout['6 wintergast hoog in zomer'] += 1; voorbeelden['6'].append((m, g, s, k[s]))
    # 5: toets zonder eigen lijsten
    R = {g: (r[3], dec(r[4])) for g, r in X['m'][str(m)]['g'].items()}
    e = lambda g: ({k: v/R[g][0] for k, v in R[g][1].items()}, R[g][0]) if g in R and R[g][0] else ({}, 0)
    w = lambda g: ({k: v/W[g]['V'] for k, v in W[g]['sp'].items()}, W[g]['V']) if g in W and W[g]['V'] else ({}, 0)
    def nk(p, g):
        out = {}; ss = set(N[g]['soorten'])
        for k, v in p.items():
            n = namen.naam(k)
            if n and n in ss: out[n] = max(out.get(n, 0), v)
        return out
    CAL = [g for g in N if g in W and e(g)[1] >= 20 and N[g]['soorten']]
    TR = [g for g in CAL if e(g)[1] >= 50]
    def buren(g):
        h0 = GG[g]; tot = 0; tel = collections.Counter()
        def add(h, wt):
            nonlocal tot
            if h['id'] in R: tot += wt*R[h['id']][0]; [tel.update({k: wt*v}) for k, v in R[h['id']][1].items()]
        for h in GG.values():
            if h['id'] != g and h.get('habitat') == h0.get('habitat') and km(h0['punt'], h['punt']) <= 25: add(h, .5)
        if tot < 30:
            for h in GG.values():
                if h['id'] != g and h.get('habitat') == h0.get('habitat') and 25 < km(h0['punt'], h['punt']) <= 50: add(h, .25)
        if tot < 30:
            for h in GG.values():
                if h['id'] != g and h.get('habitat') != h0.get('habitat') and km(h0['punt'], h['punt']) <= 25: add(h, .25)
        return {k: v/tot for k, v in tel.items()} if tot else {}
    a_n, a_o = [], []
    for g in TR:
        cal = [b for b in CAL if b != g]
        num = collections.Counter(); den = collections.Counter(); HITS = collections.Counter()
        for b in cal:
            eb, nb = e(b); wb, _ = w(b)
            for k in set(eb) | set(wb): num[k] += nb*eb.get(k, 0)*(wb.get(k, 0) if LS else 1); den[k] += nb*wb.get(k, 0)*(wb.get(k, 0) if LS else 1); HITS[k] += nb*eb.get(k, 0)
        f = {k: num[k]/den[k] for k in num if den[k] > 0 and HITS[k] >= 3}; fmed = st.median(f.values())
        raw = lambda b: {k: f.get(k, fmed)*v for k, v in w(b)[0].items()}
        pts = []
        for b in cal:
            xx = nk(raw(b), b); t = nk(e(b)[0], b); pts += [(xx.get(s, 0), t.get(s, 0)) for s in N[b]['soorten']]
        C = fit_curve(pts) if GLAD else pav(pts)
        p = {s: toep(C, v) for s, v in nk(raw(g), g).items()}; t = nk(e(g)[0], g); bo = nk(buren(g), g)
        a_n.append(st.mean(abs(p.get(s, 0)-t.get(s, 0)) for s in N[g]['soorten'])*100)
        a_o.append(st.mean(abs(bo.get(s, 0)-t.get(s, 0)) for s in N[g]['soorten'])*100)
    toets[m] = (len(TR), round(st.mean(a_n), 1) if a_n else None, round(st.mean(a_o), 1) if a_o else None)
print('Vormfouten:', dict(fout))
for k, v in voorbeelden.items(): print(' ', k, v[:12])
print('Toets zonder eigen lijsten (maand: gebieden, afwijking nieuw, afwijking oud) in procentpunt:')
for m, v in toets.items(): print(' ', m, v)
