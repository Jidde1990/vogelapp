// L1 (Jidde 18 dec): het logo is "roekoe" + oranje houtduifje (geen oranje punt meer), overal hetzelfde; app-icoon = houtduif op blauw.
const BASE = (process.env.BASE || 'http://localhost:8766').replace(/\/$/, '');
const CHROME = process.env.CHROME || '/usr/bin/google-chrome';
const NAAM = 'Logo met houtduifje overal (L1)';
const UIT = f => console.log('RESULT ' + JSON.stringify({ naam: NAAM, fouten: f }));
const { chromium } = require('playwright-core');
(async () => {
  const f = [];
  const b = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox'] });
  const p = await (await b.newContext({ viewport: { width: 390, height: 844 } })).newPage(); p.setDefaultTimeout(15000);
  try {
    for (const [url, naam] of [['/ontdek/', 'startpagina'], ['/#/daglijst', 'daglijst'], ['/#/herken', 'herken'], ['/#/jij', 'jij']]) {
      await p.goto(BASE + url); await p.waitForTimeout(2000);
      const r = await p.evaluate(() => [...document.querySelectorAll('.logo')].filter(l => l.getBoundingClientRect().width).map(l => {
        const img = l.querySelector('img.logo-duif'); return { punt: /roekoe\./.test(l.textContent), duif: !!img && img.complete && img.naturalWidth > 0 };
      }));
      if (!r.length) continue;
      r.forEach(x => { if (x.punt) f.push(`${naam}: logo heeft nog de oranje punt`); if (!x.duif) f.push(`${naam}: houtduifje in het logo ontbreekt of laadt niet`); });
    }
    for (const ic of ['icon-180.png', 'icon-192.png', 'icon-512.png', 'icon-512-maskable.png', 'duifje.svg']) {
      const r = await p.request.get(BASE + '/icons/' + ic); if (!r.ok()) f.push('icoon ontbreekt: ' + ic);
      else if (ic.endsWith('.png') && (await r.body()).length < 8000) f.push('icoon lijkt nog het oude (te klein bestand): ' + ic);
    }
  } catch (e) { f.push('test liep vast: ' + e.message.split('\n')[0]); }
  await b.close(); UIT(f);
})().catch(e => { UIT(['test liep vast: ' + e.message]); process.exit(0); });
