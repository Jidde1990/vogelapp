// P1 (poort 1, roadmap): de app werkt zonder internet nadat je hem één keer online hebt geopend.
// Echte service worker; eerst online rondklikken, dan netwerk uit en opnieuw openen.
const BASE = (process.env.BASE || 'http://localhost:8766').replace(/\/$/, '');
const CHROME = process.env.CHROME || '/usr/bin/google-chrome';
const UIT = (naam, fouten) => console.log('RESULT ' + JSON.stringify({ naam, fouten }));
const NAAM = 'App werkt offline na één keer openen (P1)';
const { chromium } = require('playwright-core');
(async () => {
  const b = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox'] });
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.route(/nominatim|gbif\.org|tiles\.openfreemap|huggingface|jsdelivr/, r => r.abort());
  const p = await ctx.newPage();
  p.setDefaultTimeout(10000);
  const f = [], js = [];
  p.on('pageerror', e => js.push(e.message));
  // online: openen en de service worker laten installeren
  await p.goto(BASE + '/ontdek/'); await p.waitForTimeout(2500);
  await p.evaluate(() => Promise.race([navigator.serviceWorker && navigator.serviceWorker.ready, new Promise(r => setTimeout(r, 8000))]));
  await p.goto(BASE + '/#/soort/koolmees'); await p.waitForTimeout(1500);
  await p.goto(BASE + '/ontdek/'); await p.waitForTimeout(1500);
  const actief = await p.evaluate(() => !!(navigator.serviceWorker && navigator.serviceWorker.controller));
  if (!actief) f.push('service worker neemt de pagina niet over');
  await ctx.setOffline(true);
  js.length = 0;
  const stappen = [
    ['startpagina', '/ontdek/', async () => (await p.locator('#home').count()) > 0 && (await p.locator('body').innerText()).length > 200],
    ['daglijst', '/#/daglijst', async () => (await p.locator('input').count()) > 0],
    ['herken', '/#/herken', async () => (await p.locator('body').innerText()).includes('Beschrijf')],
    ['jij', '/#/jij', async () => (await p.locator('body').innerText()).length > 100],
    ['soortpagina koolmees (al bezocht)', '/#/soort/koolmees', async () => (await p.locator('h1, .naam').first().innerText().catch(() => '')).length > 0]
  ];
  for (const [naam, url, ok] of stappen) {
    try {
      await p.goto(BASE + url, { timeout: 10000 }); await p.waitForTimeout(1800);
      if (!(await ok())) f.push(`offline: ${naam} toont niets bruikbaars`);
    } catch (e) { f.push(`offline: ${naam} opent niet (${e.message.split('\n')[0]})`); }
  }
  // daglijst: offline een vogel tellen moet werken en bewaard blijven
  try {
    await p.goto(BASE + '/#/daglijst'); await p.waitForTimeout(1500);
    const z = p.locator('input[placeholder*="kool"]').first();
    if (!(await z.count())) f.push('offline: zoekveld daglijst niet gevonden');
    else {
      await z.fill('koolmees'); await p.waitForTimeout(800);
      const plus = p.locator('[data-dl=plus][data-naam=Koolmees], [data-dl=plus]').first();
      if (await plus.count()) {
        await plus.click(); await p.waitForTimeout(800);
        const ok = p.locator('.dl-opslaan').first();
        if (await ok.count()) { await ok.click(); await p.waitForTimeout(800); } else f.push('offline: geen Opslaan-knop in het telvenster');
        const bewaard = await p.evaluate(() => (localStorage.getItem('vogelapp.daglijsten') || '').includes('oolmees'));
        if (!bewaard) f.push('offline: geteld vogeltje niet bewaard in de daglijst');
      } else f.push('offline: geen +-knop gevonden in de daglijst');
    }
  } catch (e) { f.push('offline tellen liep vast: ' + e.message.split('\n')[0]); }
  if (js.length) f.push('offline JS-fouten: ' + [...new Set(js)].slice(0, 3).join(' | '));
  await b.close();
  UIT(NAAM, f);
})().catch(e => { UIT(NAAM, ['test liep vast: ' + e.message]); process.exit(0); });
