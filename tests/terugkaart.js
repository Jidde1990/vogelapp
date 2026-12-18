// N7 (Jidde 18 dec): terug mag nooit heen en weer springen tussen een kaart en een gebiedspagina.
// Oorzaak toen: de grote soortkaart stond nog open als je naar een gebied ging; de iPhone bewaart de pagina zo,
// en 'sluiten' deed dan een stap terug in de geschiedenis in plaats van alleen de kaart dicht.
const BASE = (process.env.BASE || 'http://localhost:8766').replace(/\/$/, '');
const CHROME = process.env.CHROME || '/usr/bin/google-chrome';
const NAAM = 'Terug springt nooit heen en weer (N7)';
const UIT = f => console.log('RESULT ' + JSON.stringify({ naam: NAAM, fouten: f }));
const { chromium } = require('playwright-core');
(async () => {
  const b = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox'] });
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true });
  await ctx.addInitScript(() => addEventListener('pagehide', () => {
    const open = [...document.querySelectorAll('.sk-groot')].some(l => !l.hidden);
    if (open) sessionStorage.setItem('n7-open-bij-weggaan', location.href);
  }));
  const p = await ctx.newPage(); p.setDefaultTimeout(10000);
  const f = [];
  const kaartOpen = () => p.evaluate(() => [...document.querySelectorAll('.sk-groot')].some(l => !l.hidden));
  try {
    await p.goto(BASE + '/#/soort/krooneend'); await p.waitForTimeout(2500);
    // 1. van grote kaart naar een gebied: de kaart moet dicht zijn als je weggaat
    await p.locator('.sk-n').first().click(); await p.waitForTimeout(2500);
    if (!(await kaartOpen())) f.push('grote soortkaart opent niet');
    await p.locator('.sk-gk-knop').first().click();
    // tot de gebiedspagina staat mag de grote ontdek-kaart niet in beeld komen (Jidde 18 dec: kaart flitste eerst)
    let flits = false;
    for (let i = 0; i < 25; i++) { await p.waitForTimeout(100); const s = await p.evaluate(() => location.pathname.includes('/ontdek/') ? { pag: !!document.querySelector('.pag.open'), afgedekt: document.documentElement.classList.contains('diep') } : null).catch(() => null); if (s && !s.pag && !s.afgedekt) flits = true; }
    if (flits) f.push('bij openen van een gebied vanaf de soortkaart was eerst de grote kaart te zien');
    await p.waitForTimeout(500);
    if (!(await p.evaluate(() => location.pathname.includes('/ontdek/')))) f.push('Bekijk gebied opent geen gebiedspagina');
    const bijWeggaan = await p.evaluate(() => sessionStorage.getItem('n7-open-bij-weggaan'));
    if (bijWeggaan) f.push('grote kaart stond nog open toen je naar het gebied ging (iPhone toont hem dan weer bij terug)');
    // 2. terug brengt je naar de soortpagina, zonder open kaart
    await p.locator('#terug').click(); await p.waitForTimeout(2500);
    if (!(await p.evaluate(() => location.hash.startsWith('#/soort/krooneend')))) f.push('terug vanaf gebied komt niet op de soortpagina');
    if (await kaartOpen()) f.push('na terug staat de grote kaart weer open');
    // 3. kaart open zonder eigen stap in de geschiedenis (zo komt de iPhone terug): sluiten = alleen dicht, niet verder terug
    await p.locator('.sk-n').first().click(); await p.waitForTimeout(1500);
    await p.evaluate(() => history.replaceState(null, '', location.href));
    const voor = await p.evaluate(() => location.href);
    await p.locator('.sk-dicht').click(); await p.waitForTimeout(1500);
    if ((await p.evaluate(() => location.href)) !== voor) f.push('sluiten van de kaart ging een pagina terug in plaats van alleen de kaart dicht');
    if (await kaartOpen()) f.push('kaart ging niet dicht met het kruisje');
  } catch (e) { f.push('test liep vast: ' + e.message.split('\n')[0]); }
  await b.close(); UIT(f);
})().catch(e => { UIT(['test liep vast: ' + e.message]); process.exit(0); });
