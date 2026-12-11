// Elke tegel/knop op een gebiedspagina die klikbaar oogt, moet iets doen (Jidde 10 dec).
const BASE = (process.env.BASE || 'http://localhost:8766').replace(/\/$/, '');
const ROOT = process.env.ROOT || require('path').resolve(__dirname, '..');
const CHROME = process.env.CHROME || '/usr/bin/google-chrome';
const UIT = (naam, fouten) => console.log('RESULT ' + JSON.stringify({ naam, fouten }));
const { chromium } = require('playwright-core');
const fs = require('fs');
(async () => {
  let ids = JSON.parse(fs.readFileSync(ROOT + '/ontdek/data.json')).gebieden.filter(g => !g.openwater).map(g => g.id);
  // DEEL=2/4 test alleen het tweede kwart (zo past elke ronde binnen 10 minuten)
  if (process.env.DEEL) { const [i, n] = process.env.DEEL.split('/').map(Number); const st = Math.ceil(ids.length / n); ids = ids.slice((i - 1) * st, i * st); }
  const b = await chromium.launch({ executablePath: CHROME, args:['--no-sandbox','--use-gl=swiftshader','--enable-unsafe-swiftshader'] });
  const p = await (await b.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers:'block' })).newPage();
  const errs=[]; p.on('pageerror', e => errs.push(e.message));
  await p.goto(BASE + '/ontdek/'); await p.waitForTimeout(3000);
  await p.waitForFunction(() => window.__pagina);
  const fout = [];
  for (const id of ids) {
    await p.evaluate(() => document.getElementById('pag').classList.remove('open'));
    await p.evaluate(i => window.__pagina(i), id); await p.waitForTimeout(250);
    // gebieden die niet in de app staan (bijv. groot open water zonder soortenlijst) overslaan
    const open = await p.evaluate(i => document.getElementById('pag').classList.contains('open') && (window.__D ? true : true), id);
    if (!open) continue;
    const n = await p.evaluate(() => document.querySelectorAll('#blad .blok, #blad .tip.klik, #blad button:not(.blok):not(.tip)').length);
    for (let k = 0; k < n; k++) {
      await p.evaluate(i => window.__pagina(i), id); await p.waitForTimeout(60);
      const r = await p.evaluate(async k => {
        const el = document.querySelectorAll('#blad .blok, #blad .tip.klik, #blad button:not(.blok):not(.tip)')[k]; if (!el) return null;
        const blad = document.getElementById('blad'); const voor = { s: blad.scrollTop, open: document.getElementById('pag').classList.contains('open'), html: blad.innerHTML.length, hash: location.href };
        el.scrollIntoView({ block: 'center' }); const s0 = blad.scrollTop; el.click(); await new Promise(r => setTimeout(r, 450));
        const na = { s: blad.scrollTop, open: document.getElementById('pag').classList.contains('open'), html: blad.innerHTML.length, hash: location.href };
        const iets = na.s !== s0 || na.open !== voor.open || na.html !== voor.html || na.hash !== voor.hash || el.getAttribute('aria-pressed') !== null;
        return { iets, t: (el.textContent || el.getAttribute('aria-label') || '').trim().replace(/\s+/g, ' ').slice(0, 30), naar: el.dataset.naar };
      }, k);
      if (r && !r.iets && !/Start je daglijst/.test(r.t)) fout.push(id + ': ' + r.t + (r.naar ? ' (naar ' + r.naar + ')' : ''));
      if (p.url().includes('#/')) { await p.goto(BASE + '/ontdek/'); await p.waitForFunction(() => window.__pagina); }
    }
  }
  UIT('Elke klikbare tegel doet iets (N2)', [...fout, ...errs.slice(0, 3).map(e => 'js-fout: ' + e)]); console.log(errs.slice(0,3)); await b.close();
})();
