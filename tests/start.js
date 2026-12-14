// N4/N5/I4: start op 'Waar kan je vogelen?', oude links ook, menu Ontdek + Herken + Daglijst + Jij, lijst max 15 + Laad meer.
const BASE = (process.env.BASE || 'http://localhost:8766').replace(/\/$/, '');
const CHROME = process.env.CHROME || '/usr/bin/google-chrome';
const UIT = (naam, fouten) => console.log('RESULT ' + JSON.stringify({ naam, fouten }));
const { chromium } = require('playwright-core');
(async () => {
  const b = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
  const f = [];
  for (const pad of ['/', '/#/vandaag', '/#/', '/ontdek/']) {
    const p = await ctx.newPage(); await p.goto(BASE + pad); await p.waitForTimeout(3500);
    const ok = await p.evaluate(() => { const h = document.getElementById('home'); return !!h && !h.classList.contains('weg') && /Waar (ga|kan) je/.test(h.textContent) && !document.getElementById('pag')?.classList.contains('open'); });
    if (!ok) f.push('opent niet op de startpagina: ' + pad);
    const menu = await p.evaluate(() => [...document.querySelectorAll('#appnav a')].map(a => a.textContent.trim()));
    if (menu.join('|') !== 'Ontdek|Herken|Daglijst|Jij') f.push('menu op ' + pad + ' is ' + menu.join(', '));
    await p.close();
  }
  const p = await ctx.newPage(); await p.goto(BASE + '/#/daglijst'); await p.waitForTimeout(1500);
  const menu = await p.evaluate(() => [...document.querySelectorAll('.tabs a')].map(a => a.textContent.trim()));
  if (menu.join('|') !== 'Ontdek|Herken|Daglijst|Jij') f.push('menu daglijst is ' + menu.join(', '));
  await p.goto(BASE + '/ontdek/#g=n88'); await p.waitForTimeout(4000);
  const n = await p.evaluate(() => ({ rijen: document.querySelectorAll('.krij').length, meer: !!document.getElementById('kmeer'), titel: [...document.querySelectorAll('#blad h3')].map(h => h.textContent) }));
  if (n.rijen > 15) f.push('soortenlijst gebied toont ' + n.rijen + ' (max 15)');
  if (!n.meer) f.push('geen knop Laad meer');
  if (!n.titel.some(t => /Wat kan je hier zien|Alle vogels in dit gebied/.test(t))) f.push('titel Alle vogels in dit gebied ontbreekt');
  if (n.titel.some(t => /vaakst gezien|Nieuw voor jou hier/i.test(t))) f.push('dubbele slider staat er weer (I3)');
  UIT('Start, menu en gebiedslijst (N4, N5, I3, I4)', f); await b.close();
})();
