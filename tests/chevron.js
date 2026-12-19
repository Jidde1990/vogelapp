// N10 (Jidde 18 dec): overal waar je op een vogel tikt om de soortpagina te openen, staat een klein grijs pijltje.
// Testers tikten niet op vogels omdat niet te zien was dat het kon. Uitzonderingen: vogelnamen in een lopende zin (onderstreept),
// de grote kopfoto en knoppen met tekst ("Bekijk soortpagina").
const BASE = (process.env.BASE || 'http://localhost:8766').replace(/\/$/, '');
const CHROME = process.env.CHROME || '/usr/bin/google-chrome';
const NAAM = 'Pijltje bij elke vogel die een soortpagina opent (N10)';
const UIT = f => console.log('RESULT ' + JSON.stringify({ naam: NAAM, fouten: f }));
const { chromium } = require('playwright-core');
const ZOEK = () => {
  const UIT = '.naamlink, .held, .hk-knop, .wnklik, .gk2-open, [data-artikel]';
  const els = [...document.querySelectorAll('a[href*="#/soort/"], [data-soort]')].filter(e => !e.matches(UIT) && !e.closest('[hidden]'));
  const zichtbaar = e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
  const heeftPijl = e => {
    if ([...e.querySelectorAll('svg path')].some(p => p.getAttribute('d') === 'M9 5l7 7-7 7' && zichtbaar(p.closest('svg')))) return true;
    return [e, ...e.querySelectorAll('*')].some(x => { const s = getComputedStyle(x, '::after'); return s.content !== 'none' && /mask|svg/.test((s.maskImage || '') + (s.webkitMaskImage || '')) && parseFloat(s.width) > 4; });
  };
  return els.filter(zichtbaar).filter(e => !heeftPijl(e)).map(e => (e.className || e.tagName) + ': ' + e.textContent.trim().slice(0, 30));
};
(async () => {
  const f = [];
  const b = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.addInitScript(() => { try { localStorage.setItem('vogelapp.ontdekplek', JSON.stringify({ lat: 52.39, lon: 4.62, naam: 'Haarlem' })); } catch (_) {} });
  const p = await ctx.newPage(); p.setDefaultTimeout(15000);
  const kijk = async (url, wacht, naam, klik, typ) => {
    await p.goto(BASE + url); await p.waitForTimeout(wacht);
    if (klik) { await p.click(klik).catch(() => {}); await p.waitForTimeout(800); }
    if (typ) { await p.fill(typ[0], typ[1]).catch(() => {}); await p.waitForTimeout(800); }
    const mis = await p.evaluate(ZOEK); const n = await p.evaluate(() => document.querySelectorAll('a[href*="#/soort/"], [data-soort]').length);
    if (!n) f.push(`${naam}: geen vogels gevonden om te controleren`);
    [...new Set(mis)].slice(0, 6).forEach(m => f.push(`${naam}: geen pijltje bij ${m}`));
  };
  try {
    await kijk('/ontdek/', 5000, 'startpagina');
    await kijk('/ontdek/?g=n88', 5000, 'gebiedspagina');
    await kijk('/ontdek/?g=n88', 5000, 'gebiedspagina per groep', '[data-ksort=groep]');
    await kijk('/#/soort/ekster', 4000, 'soortpagina (lijkt op)');
    await kijk('/#/daglijst', 4000, 'daglijst zoeken', null, ['#dagzoek', 'mees']);
  } catch (e) { f.push('test liep vast: ' + e.message.split('\n')[0]); }
  await b.close(); UIT(f);
})().catch(e => { UIT(['test liep vast: ' + e.message]); process.exit(0); });
