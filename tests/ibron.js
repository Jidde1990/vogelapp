// B1 (Jidde 18 dec): bron- en uitlegteksten staan achter een klein i-icoon. Nergens een lange grijze bronalinea zichtbaar zonder tik;
// een tik op het icoon klapt de tekst open.
const BASE = (process.env.BASE || 'http://localhost:8766').replace(/\/$/, '');
const CHROME = process.env.CHROME || '/usr/bin/google-chrome';
const NAAM = 'Bronteksten achter i-icoon (B1)';
const UIT = f => console.log('RESULT ' + JSON.stringify({ naam: NAAM, fouten: f }));
const { chromium } = require('playwright-core');
// zichtbare tekstblokken die naar een bron verwijzen (en niet in een dichte .ibron zitten)
const ZOEK = () => {
  const woorden = /(Bron:|via GBIF|PhyloPic|Waarneming\.nl \(via|CC BY)/;
  return [...document.querySelectorAll('p, small, span, div')].filter(e => {
    if (e.closest('details:not([open])') || e.closest('[hidden]')) return false;
    const r = e.getBoundingClientRect(); if (!r.width || !r.height) return false;
    const eigen = [...e.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent).join('');
    return woorden.test(eigen) && eigen.length > 40;
  }).map(e => e.textContent.trim().slice(0, 60));
};
(async () => {
  const b = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 } });
  const p = await ctx.newPage(); p.setDefaultTimeout(15000);
  const f = [];
  const pagina = async (url, wacht, naam) => {
    await p.goto(BASE + url); await p.waitForTimeout(wacht);
    const zicht = await p.evaluate(ZOEK);
    zicht.forEach(t => f.push(`${naam}: bron zichtbaar zonder tik: "${t}"`));
    const n = await p.locator('details.ibron').count();
    return n;
  };
  try {
    for (const s of ['ijsvogel', 'meerkoet']) {
      const n = await pagina('/#/soort/' + s, 5000, 'soortpagina ' + s);
      if (n < 2) f.push(`soortpagina ${s}: ${n} i-iconen, verwacht 2 (kaart en maandgrafiek)`);
      const d = p.locator('section.sk details.ibron');
      await d.locator('summary').click(); await p.waitForTimeout(200);
      const open = await d.evaluate(e => e.open && e.querySelector('p').getBoundingClientRect().height > 10);
      if (!open) f.push(`soortpagina ${s}: tik op i opent de brontekst niet`);
    }
    await pagina('/ontdek/?g=n88', 6000, 'gebiedspagina');
    await p.evaluate(() => localStorage.setItem('vogelapp.dagweergave', 'groep'));
    await pagina('/#/daglijst', 4000, 'daglijst');
  } catch (e) { f.push('test liep vast: ' + e.message.split('\n')[0]); }
  await b.close(); UIT(f);
})().catch(e => { UIT(['test liep vast: ' + e.message]); process.exit(0); });
