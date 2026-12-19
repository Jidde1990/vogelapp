// H5 (Jidde 18 dec): bezig met je daglijst, app een tijd niet gebruikt en opnieuw geopend vanaf het beginscherm:
// dan kom je terug waar je was (binnen 3 uur), niet op de startpagina. Ga je in de app zelf naar Ontdek, dan blijf je daar.
const BASE = (process.env.BASE || 'http://localhost:8766').replace(/\/$/, '');
const CHROME = process.env.CHROME || '/usr/bin/google-chrome';
const NAAM = 'Heropenen: terug waar je was (H5)';
const UIT = f => console.log('RESULT ' + JSON.stringify({ naam: NAAM, fouten: f }));
const { chromium } = require('playwright-core');
(async () => {
  const f = [];
  const b = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox'] });
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 } });
  // zoals de app op het beginscherm van een iPhone
  await ctx.addInitScript(() => { try { Object.defineProperty(navigator, 'standalone', { get: () => true }); } catch (_) {} });
  const p = await ctx.newPage(); p.setDefaultTimeout(15000);
  try {
    await p.goto(BASE + '/#/daglijst'); await p.waitForTimeout(1500);
    // app dicht en weer open: nieuwe pagina, start_url ontdek/
    const p2 = await ctx.newPage(); await p2.goto(BASE + '/ontdek/'); await p2.waitForTimeout(2000);
    if (!/#\/daglijst/.test(p2.url())) f.push('heropenen na daglijst opent ' + p2.url().replace(BASE, '') + ' in plaats van de daglijst');
    // in de app naar Ontdek tikken: daar blijven, en bij heropenen ook daar starten
    await p2.click('.tabs a[data-tab="ontdek"]').catch(() => f.push('tab Ontdek niet gevonden')); await p2.waitForTimeout(2000);
    if (!/\/ontdek\/?$/.test(p2.url().split('#')[0]) || /#\/daglijst/.test(p2.url())) f.push('tik op Ontdek stuurt terug naar ' + p2.url().replace(BASE, ''));
    const p3 = await ctx.newPage(); await p3.goto(BASE + '/ontdek/'); await p3.waitForTimeout(2000);
    if (/#\//.test(p3.url())) f.push('na Ontdek opent heropenen toch ' + p3.url().replace(BASE, ''));
    // te lang geleden: gewoon de startpagina
    await p3.evaluate(() => localStorage.setItem('vogelapp.waarwas', JSON.stringify({ h: '#/daglijst', t: Date.now() - 4 * 3600e3 })));
    const p4 = await ctx.newPage(); await p4.goto(BASE + '/ontdek/'); await p4.waitForTimeout(2000);
    if (/#\//.test(p4.url())) f.push('na 4 uur opent heropenen nog ' + p4.url().replace(BASE, ''));
  } catch (e) { f.push('test liep vast: ' + e.message.split('\n')[0]); }
  await b.close(); UIT(f);
})().catch(e => { UIT(['test liep vast: ' + e.message]); process.exit(0); });
