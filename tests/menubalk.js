// I25 (Jidde 15 dec): de menubalk staat op elke pagina op exact dezelfde plek en maat (verspringt niet bij wisselen van tab).
const BASE = (process.env.BASE || 'http://localhost:8766').replace(/\/$/, '');
const CHROME = process.env.CHROME || '/usr/bin/google-chrome';
const UIT = (naam, fouten) => console.log('RESULT ' + JSON.stringify({ naam, fouten }));
const NAAM = 'Menubalk overal op dezelfde plek en maat (I25)';
const { chromium } = require('playwright-core');
(async () => {
  const b = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
  const p = await ctx.newPage();
  await p.route(/nominatim|gbif\.org/, r => r.abort());
  const f = [], maten = [];
  for (const [naam, url] of [['Ontdek', '/ontdek/'], ['Herken', '/#/herken'], ['Daglijst', '/#/daglijst'], ['Jij', '/#/jij']]) {
    await p.goto(BASE + url); await p.waitForTimeout(1800);
    const r = await p.evaluate(() => { const el = document.querySelector('#appnav') || document.querySelector('.tabs'); if (!el) return null; const b = el.getBoundingClientRect(); const s = getComputedStyle(el); return { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height), schaduw: s.boxShadow !== 'none' }; });
    if (!r) { f.push(`${naam}: geen menubalk gevonden`); continue; }
    maten.push([naam, r]);
  }
  const [eerste, ref] = maten[0] || [];
  for (const [naam, r] of maten.slice(1)) {
    for (const k of ['x', 'y', 'w', 'h']) if (Math.abs(r[k] - ref[k]) > 1) f.push(`${naam}: menubalk ${k}=${r[k]}, op ${eerste} ${ref[k]}`);
    if (r.schaduw !== ref.schaduw) f.push(`${naam}: schaduw anders dan op ${eerste}`);
  }
  await b.close();
  UIT(NAAM, f);
})().catch(e => { UIT(NAAM, ['test liep vast: ' + e.message]); process.exit(0); });
