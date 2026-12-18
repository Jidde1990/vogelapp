// F1 (Jidde 17 dec): bij elke bijgesneden vogelfoto staat de vogel in beeld, en zijn kop valt nooit buiten de uitsnede.
// Meet op de echte schermen wat er van elke foto zichtbaar is en vergelijkt dat met data/fotofocus.json (vogel en kop per foto).
const BASE = (process.env.BASE || 'http://localhost:8766').replace(/\/$/, '');
const CHROME = process.env.CHROME || '/usr/bin/google-chrome';
const UIT = (naam, fouten) => console.log('RESULT ' + JSON.stringify({ naam, fouten }));
const NAAM = 'Kop van de vogel altijd in beeld bij kleine foto\'s (F1)';
const { chromium } = require('playwright-core');
const fs = require('fs'), path = require('path'), ROOT = path.resolve(__dirname, '..');
(async () => {
  const D = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/fotofocus.json'), 'utf8'));
  const S = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/soorten.json'), 'utf8'));
  const slugs = Object.keys(S);
  const deel = process.env.ALLES ? slugs : slugs.filter((_, i) => i % 6 === 0);
  const paginas = [['start', '/ontdek/'], ['gebied n88', '/ontdek/#g=n88'], ['gebied x2', '/ontdek/#g=x2'], ['daglijst', '/#/daglijst'], ['herken', '/#/herken'],
    ...deel.map(s => ['soort ' + s, '/#/soort/' + s])];
  const b = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
  const p = await ctx.newPage();
  await p.route(/nominatim|gbif\.org|tiles\.openfreemap/, r => r.abort());
  const f = []; let gemeten = 0;
  for (const [naam, url] of paginas) {
    await p.goto(BASE + url); await p.waitForTimeout(url.includes('soort/') ? 900 : 2200);
    if (naam === 'daglijst') { const z = p.locator('input[type=search], input[placeholder*="kool"]').first(); if (await z.count()) { await z.fill('mees'); await p.waitForTimeout(700); } }
    const r = await p.evaluate(() => {
      const RE = /fotos\/([0-9a-f]{32})\.jpg/, uit = [];
      document.querySelectorAll('img[src*="fotos/"],[style*="fotos/"]').forEach(el => {
        if (el.closest('.kenmerk')) return;
        const img = el.tagName === 'IMG', cs = getComputedStyle(el);
        if (img ? cs.objectFit !== 'cover' : cs.backgroundSize !== 'cover') return;
        const m = RE.exec(img ? el.getAttribute('src') : el.style.backgroundImage); if (!m) return;
        const w = el.clientWidth, h = el.clientHeight; if (w < 20 || h < 20) return;
        const pos = (img ? cs.objectPosition : cs.backgroundPosition).split(' ').map(v => v.endsWith('%') ? parseFloat(v) / 100 : null);
        uit.push({ id: m[1], w, h, px: pos[0], py: pos[1] });
      });
      return uit;
    });
    for (const e of r) {
      const d = D[e.id]; if (!d) { f.push(`${naam}: foto ${e.id.slice(0, 8)} heeft nog geen focus-gegevens (data/fotofocus.json, zie werk/fotofocus.md)`); continue; }
      const [W, H, x0, y0, x1, y1, kx, ky] = d;
      if (e.px === null || e.py === null) { f.push(`${naam}: foto ${e.id.slice(0, 8)} heeft geen procentuele uitsnede`); continue; }
      const s = Math.max(e.w / W, e.h / H), iw = W * s, ih = H * s;
      const ox = (iw - e.w) * e.px, oy = (ih - e.h) * e.py;
      const zx0 = ox / iw, zx1 = (ox + e.w) / iw, zy0 = oy / ih, zy1 = (oy + e.h) / ih;
      gemeten++;
      if (kx >= 0) {
        const k = [kx / 1000, ky / 1000];
        if (k[0] < zx0 - 0.005 || k[0] > zx1 + 0.005 || k[1] < zy0 - 0.005 || k[1] > zy1 + 0.005) f.push(`${naam}: kop valt buiten de foto (${e.id.slice(0, 8)}, ${e.w}x${e.h})`);
      } else {
        const bx0 = x0 / 1000, bx1 = x1 / 1000, by0 = y0 / 1000, by1 = y1 / 1000;
        const zicht = Math.max(0, Math.min(bx1, zx1) - Math.max(bx0, zx0)) * Math.max(0, Math.min(by1, zy1) - Math.max(by0, zy0)) / ((bx1 - bx0) * (by1 - by0));
        const past = (bx1 - bx0) * iw <= e.w + 2 && (by1 - by0) * ih <= e.h + 2;
        if (past && zicht < 0.97) f.push(`${naam}: vogel maar ${Math.round(zicht * 100)}% in beeld (${e.id.slice(0, 8)}, ${e.w}x${e.h})`);
      }
    }
  }
  await b.close();
  console.log('foto\'s gemeten:', gemeten);
  if (gemeten < 50) f.push('te weinig foto\'s gemeten (' + gemeten + '): test vindt de foto\'s niet meer');
  UIT(NAAM, [...new Set(f)].slice(0, 40));
})().catch(e => { UIT(NAAM, ['test liep vast: ' + e.message]); process.exit(0); });
