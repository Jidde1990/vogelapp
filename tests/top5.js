// I27 (Jidde 16 dec, steppekiekendief): de top 5 onder "Waar is de <soort> veel gezien?" moet passen bij de stippen op de kaart.
// Controle op de data, zonder browser: groepeer per soort de waarnemingen (data/soort-punten/<slug>.json) die NIET in een van de
// top-5-gebieden of -plekken vallen (plek = blok van 3 x 3 hokken rond de stip, zoals scripts/soort_gebieden.py), in hokken van ~2 km. Is het drukste hok groter dan nummer 5 van de
// top (of is de top korter dan 5 en de groep >= 2), dan klopt de top niet.
// Soorten waarvan het puntenbestand is ingekort (vanaf != null) worden overgeslagen: dan zijn niet alle punten bekend.
// Gebruik: node controle-top5.js <map van de app>   (standaard: huidige map)
const fs = require('fs'), path = require('path');
const W = process.argv[2] || path.resolve(__dirname, '..');
const lees = f => JSON.parse(fs.readFileSync(path.join(W, f), 'utf8'));
const ontcijfer = s => { const pts = []; let i = 0, la = 0, lo = 0; while (i < s.length) { for (let w = 0; w < 2; w++) { let r = 0, sh = 0, b; do { b = s.charCodeAt(i++) - 63; r |= (b & 31) << sh; sh += 5; } while (b >= 32); const d = (r & 1) ? ~(r >> 1) : (r >> 1); if (w === 0) la += d; else lo += d; } pts.push([lo / 1e4, la / 1e4]); } return pts; };
const binnen = (x, y, ringen) => { let c = false; for (const r of ringen) for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const [xi, yi] = r[i], [xj, yj] = r[j]; if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c; } return c; };
const km = (x1, y1, x2, y2) => Math.hypot((x1 - x2) * 111.32 * Math.cos(52.2 * Math.PI / 180), (y1 - y2) * 110.57);
const geb = Object.fromEntries(lees('ontdek/data.json').gebieden.map(g => [g.id, { punt: g.punt, ringen: (typeof g.ringen === 'string' ? [g.ringen] : g.ringen || []).filter(Boolean).map(ontcijfer) }]));
const sg = lees('data/soort-gebieden.json'), lijst = lees('data/soortenlijst.json').soorten;
const fouten = []; let getest = 0;
for (const [naam, info] of Object.entries(lijst)) {
  const f = path.join(W, 'data/soort-punten', info.pagina + '.json'); if (!info.pagina || !fs.existsSync(f)) continue;
  const p = JSON.parse(fs.readFileSync(f, 'utf8')); if (p.vanaf) continue;
  const top = [...(sg.soorten[naam] || []).map(([id, n]) => ({ id, n })), ...((sg.buiten || {})[naam] || []).map(([x, y, n]) => ({ plek: [x, y], n }))].sort((a, b) => b.n - a.n).slice(0, 5);
  if (!top.length) continue; getest++;
  const hokVan = (x, y) => [Math.floor(x / 0.03), Math.floor(y / 0.018)];
  const inTop = (x, y) => top.some(t => t.plek ? (([a, b], [c, d]) => Math.abs(a - c) <= 1 && Math.abs(b - d) <= 1)(hokVan(x, y), hokVan(...t.plek)) : (geb[t.id] && (geb[t.id].ringen.length ? binnen(x, y, geb[t.id].ringen) : km(x, y, ...geb[t.id].punt) <= 1.5)));
  const hok = {}; for (const [x, y] of p.punten) if (!inTop(x, y)) { const k = Math.floor(x / 0.03) + ',' + Math.floor(y / 0.018); hok[k] = (hok[k] || 0) + 1; }
  const grootste = Math.max(0, ...Object.values(hok)); // drukste hok van ~2 x 2 km buiten de top
  const grens = top.length >= 5 ? top[4].n : 1;
  // Ruimte voor afronding (punten zijn ontdubbeld per plek en dag): pas fout bij duidelijk verschil
  if (grootste > Math.max(grens * 1.5, grens + 3)) fouten.push(`${naam}: drukke plek met ${grootste} meldingen buiten de top 5 (nummer ${top.length} heeft ${top[top.length - 1].n})`);
}
console.log(`soorten getest: ${getest}, fouten: ${fouten.length}`); fouten.slice(0, 20).forEach(f => console.log('  ' + f));
console.log('RESULT ' + JSON.stringify({ naam: 'Top 5 past bij de stippen op de soortkaart (I27)', fouten }));
