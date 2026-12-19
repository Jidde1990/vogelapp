// N9 (Jidde 18 dec): geen knop die niets doet. De knop "Bewaar" op de gebiedspagina kleurde alleen en bewaarde niets; hij is weg.
// Komt bewaren ooit terug, dan moet het gebied na herladen nog bewaard zijn (pas deze test dan aan).
const BASE = (process.env.BASE || 'http://localhost:8766').replace(/\/$/, '');
const CHROME = process.env.CHROME || '/usr/bin/google-chrome';
const NAAM = 'Geen knop die niets doet (N9)';
const UIT = f => console.log('RESULT ' + JSON.stringify({ naam: NAAM, fouten: f }));
const { chromium } = require('playwright-core');
(async () => {
  const b = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await (await b.newContext({ viewport: { width: 390, height: 844 } })).newPage(); p.setDefaultTimeout(15000);
  const f = [];
  try {
    for (const g of ['n88', 'x2']) {
      await p.goto(BASE + '/ontdek/?g=' + g); await p.waitForTimeout(4000);
      const n = await p.evaluate(() => [...document.querySelectorAll('button, [role=button]')].filter(e => /^\s*Bewaar(d)?\s*$/.test(e.textContent) && e.getBoundingClientRect().width).length);
      if (n) f.push(`gebiedspagina ${g}: knop Bewaar staat er nog, maar bewaart niets`);
    }
  } catch (e) { f.push('test liep vast: ' + e.message.split('\n')[0]); }
  await b.close(); UIT(f);
})().catch(e => { UIT(['test liep vast: ' + e.message]); process.exit(0); });
