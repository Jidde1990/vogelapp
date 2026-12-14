// Vaste weergavecontrole van alle soortpagina's in de app (Jidde 10 dec): foto's geladen, Zo herken je hem zichtbaar,
// sliders met marge, Lijkt op klikbaar, niets breder dan het scherm.
const BASE = (process.env.BASE || 'http://localhost:8766').replace(/\/$/, '');
const ROOT = process.env.ROOT || require('path').resolve(__dirname, '..');
const CHROME = process.env.CHROME || '/usr/bin/google-chrome';
const UIT = (naam, fouten) => console.log('RESULT ' + JSON.stringify({ naam, fouten }));
const { chromium } = require('playwright-core');
const fs = require('fs');
(async () => {
  const S = JSON.parse(fs.readFileSync(ROOT + '/data/soorten.json'));
  const b = await chromium.launch({ executablePath: CHROME, args:['--no-sandbox'] });
  const p = await (await b.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' })).newPage();
  const fouten = {}; const errs = []; p.on('pageerror', e => errs.push(e.message));
  for (const slug of (process.argv[2] ? process.argv[2].split(',') : Object.keys(S))) {
    await p.goto(BASE + '/#/soort/' + slug);
    await p.waitForSelector('.soort-body', { timeout: 5000 }).catch(() => {});
    await p.evaluate(async () => { for (let y = 0; y < document.body.scrollHeight; y += 600) { window.scrollTo(0, y); await new Promise(r => setTimeout(r, 60)); } window.scrollTo(0, 0); });
    await p.waitForTimeout(400);
    const f = await p.evaluate(() => {
      const f = [];
      if (!document.querySelector('.soort-body')) return ['pagina opent niet'];
      document.querySelectorAll('img').forEach(i => { if (i.complete && i.naturalWidth === 0) f.push('foto laadt niet: ' + i.getAttribute('src')); });
      const k = document.querySelector('.kenmerk'); if (!k) f.push('Zo herken je hem ontbreekt'); else { const r = k.getBoundingClientRect(), img = k.querySelector('img'); if (r.height < 100) f.push('Zo herken je hem te laag: ' + Math.round(r.height)); if (!img || !img.naturalWidth) f.push('Zo herken je hem zonder foto'); }
      document.querySelectorAll('.strip').forEach(s => { s.scrollLeft = 0; const c = s.firstElementChild; if (c) { const x = c.getBoundingClientRect().left; if (Math.abs(x - 18) > 2) f.push('slider begint op x=' + Math.round(x) + ' i.p.v. 18'); } });
      [...document.querySelectorAll('section')].filter(s => /Lijkt op/.test(s.querySelector('h3')?.textContent || '')).forEach(s => s.querySelectorAll('.strip-kaart').forEach(c => { if (c.tagName !== 'A') f.push('Lijkt op niet klikbaar: ' + c.querySelector('strong')?.textContent); }));
      window.scrollTo(0, document.body.scrollHeight); const tb = document.querySelector('.terug')?.getBoundingClientRect(); if (!tb || tb.top < 0 || tb.bottom > innerHeight || tb.width < 30) f.push('terugknop niet zichtbaar na scrollen'); window.scrollTo(0, 0);
      const w = document.documentElement.scrollWidth; if (w > innerWidth + 1) f.push('pagina breder dan scherm: ' + w);
      if (/(^|[^0-9,.])0 ?%/.test(document.body.innerText)) f.push('toont 0% (regel I10)');
      { const h = document.querySelector('.soort-naam h1'); if (h) { const cs = getComputedStyle(h), cx = document.createElement('canvas').getContext('2d'); cx.font = cs.fontWeight + ' ' + cs.fontSize + ' ' + cs.fontFamily; const ls = parseFloat(cs.letterSpacing) || 0; h.textContent.split(/\s+/).forEach(w => { if (cx.measureText(w).width + ls * w.length > h.clientWidth + 1) f.push('naam breekt midden in een woord: ' + w); }); } }
      document.querySelectorAll('.kenmerk-label').forEach(l => { const r = l.getBoundingClientRect(), k = l.parentElement.getBoundingClientRect(); if (r.left < k.left - 1 || r.right > k.right + 1) f.push('label buiten foto: ' + l.textContent); });
      { const L = [...document.querySelectorAll('.kenmerk-label')].map(l => [l.textContent, l.getBoundingClientRect()]); for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) { const a = L[i][1], c = L[j][1]; if (a.left < c.right - 1 && c.left < a.right - 1 && a.top < c.bottom - 1 && c.top < a.bottom - 1) f.push('labels overlappen: ' + L[i][0] + ' / ' + L[j][0]); } }
      return f;
    });
    if (f.length) fouten[slug] = [...new Set(f)];
  }
  console.log('soortpagina\'s:', Object.keys(S).length, 'met fouten:', Object.keys(fouten).length);
  console.log(JSON.stringify(fouten, null, 1).slice(0, 4000));
  UIT('Soortpagina\'s: foto\'s, herkenfoto, marges, breedte, terugknop (O1-O5, N3)', [...Object.entries(fouten).map(([k, v]) => k + ': ' + v.join(', ')), ...errs.slice(0, 5).map(e => 'js-fout: ' + e)]);
  await b.close();
})();
