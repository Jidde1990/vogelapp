// Datacontrole zonder browser. Gebruik: node tests/data.js
// I21 (Jidde 14 dec): een bijzondere melding hoort alleen bij een gebied als hij echt in dat gebied ligt.
// Aanleiding: de rosse franjepoot van de Zuidpier IJmuiden stond bij Zuid-Kennemerland (rechthoek om het gebied).
// Controle: voor elke soort in data/gebied-meldingen.json kijken we in data/soort-punten/<soort>.json (precieze punten,
// laatste 30 dagen) of er minstens één punt in of vlak bij de vorm van dat gebied ligt.
const fs = require('fs'), path = require('path');
const ROOT = path.resolve(__dirname, '..');
const lees = f => { try { return JSON.parse(fs.readFileSync(path.join(ROOT, f), 'utf8')); } catch (e) { return null; } };
function ontcijfer(s, prec = 4) {
  const pts = []; let i = 0, la = 0, lo = 0; const f = 10 ** prec;
  while (i < s.length) {
    const v = [];
    for (let k = 0; k < 2; k++) { let r = 0, sh = 0, b; do { b = s.charCodeAt(i++) - 63; r |= (b & 31) << sh; sh += 5; } while (b >= 32); v.push(r & 1 ? ~(r >> 1) : r >> 1); }
    la += v[0]; lo += v[1]; pts.push([lo / f, la / f]);
  }
  return pts;
}
function vormen(g) { let r = g.ringen || []; if (typeof r === 'string') r = r === 'None' ? [] : [r]; return r.filter(Boolean).map(x => ontcijfer(x)); }
function binnen(lo, la, g, rs) {
  if (!rs.length) { const [plo, pla] = g.punt; return ((lo - plo) * 68) ** 2 + ((la - pla) * 111) ** 2 <= 2.5 ** 2; }
  let tel = false;
  for (const r of rs) for (let i = 0; i < r.length; i++) { const [x1, y1] = r[i], [x2, y2] = r[(i + 1) % r.length]; if ((y1 > la) !== (y2 > la) && lo < (x2 - x1) * (la - y1) / ((y2 - y1) || 1e-12) + x1) tel = !tel; }
  return tel || rs.some(r => r.some(([x, y]) => ((lo - x) * 68) ** 2 + ((la - y) * 111) ** 2 <= 0.6 ** 2)); // iets ruimer dan het script (0,4 km): soort-punten zijn afgerond
}
const fouten = [];
const gm = lees('data/gebied-meldingen.json'), od = lees('ontdek/data.json'), soorten = lees('data/soorten.json') || {};
const slug = {}; Object.entries(soorten).forEach(([s, p]) => { slug[p.naam] = s; });
const G = {}; ((od || {}).gebieden || []).forEach(g => { G[g.id] = g; });
if (!gm) fouten.push('data/gebied-meldingen.json ontbreekt');
let getoetst = 0;
for (const [gid, lijst] of Object.entries((gm || {}).gebieden || {})) {
  const g = G[gid]; if (!g) { fouten.push(gid + ': gebied bestaat niet meer'); continue; }
  const rs = vormen(g);
  for (const x of lijst) {
    const sp = slug[x.naam] && lees('data/soort-punten/' + slug[x.naam] + '.json'); if (!sp || !(sp.punten || []).length) continue;
    getoetst++;
    if (!sp.punten.some(([lo, la]) => binnen(lo, la, g, rs))) fouten.push(`${g.naam}: ${x.naam} (${x.n}×) heeft geen enkele melding binnen het gebied`);
  }
}
console.log('getoetst:', getoetst, 'fouten:', fouten.length);
console.log('RESULT ' + JSON.stringify({ naam: 'Bijzondere meldingen liggen echt in het gebied (I21)', fouten }));
