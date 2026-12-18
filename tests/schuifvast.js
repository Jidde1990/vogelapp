// N8 (Jidde 18 dec): sleep je over een kaartje of venster dat over de app ligt, dan schuift de pagina erachter niet mee.
// Chrome bootst het doorschuiven van de iPhone niet na, dus we controleren de twee dingen die het voorkomen:
// de pagina zit vast (overflow hidden) zolang er een venster open is, en het venster geeft schuiven niet door.
const BASE = (process.env.BASE || 'http://localhost:8766').replace(/\/$/, '');
const CHROME = process.env.CHROME || '/usr/bin/google-chrome';
const NAAM = 'Pagina achter een venster schuift niet mee (N8)';
const UIT = f => console.log('RESULT ' + JSON.stringify({ naam: NAAM, fouten: f }));
const { chromium } = require('playwright-core');
(async () => {
  const b = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox'] });
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true });
  await ctx.route(/tiles\.openfreemap|nominatim/, r => r.abort());
  const p = await ctx.newPage(); p.setDefaultTimeout(10000);
  const f = [];
  const vast = sel => p.evaluate(s => ({ html: getComputedStyle(document.documentElement).overflowY, body: getComputedStyle(document.body).overflowY, venster: (el => el ? getComputedStyle(el).overscrollBehaviorY : 'geen')(document.querySelector(s)) }), sel);
  const check = async (waar, sel) => { const v = await vast(sel); if (v.html !== 'hidden' || v.body !== 'hidden') f.push(`${waar}: pagina erachter zit niet vast`); if (v.venster !== 'contain') f.push(`${waar}: venster geeft schuiven door aan de pagina`); };
  const los = async waar => { const v = await vast('body'); if (v.html === 'hidden' || v.body === 'hidden') f.push(`${waar}: pagina blijft vastzitten na sluiten`); };
  try {
    await p.goto(BASE + '/#/daglijst'); await p.waitForTimeout(1500);
    await los('daglijst zonder venster');
    await p.fill('#dagzoek', 'koolmees'); await p.waitForTimeout(600);
    await p.locator('[data-dl=plus]').first().click(); await p.waitForTimeout(1000);
    await check('daglijst telvenster', '.dl-blad');
    await p.locator('.dl-aanpas').first().click({ force: true }).catch(() => {}); await p.waitForTimeout(800);
    if (await p.locator('.dl-groot:not([hidden])').count()) await check('daglijst grote kaart', '.dl-groot');
    await p.goto(BASE + '/#/soort/krooneend'); await p.waitForTimeout(2500);
    await los('soortpagina');
    await p.locator('.sk-rij').first().click(); await p.waitForTimeout(1200);
    await check('soortpagina grote kaart', '.sk-groot');
    await p.locator('.sk-dicht').click(); await p.waitForTimeout(800);
    await los('soortpagina na sluiten kaart');
    await p.goto(BASE + '/ontdek/'); await p.waitForTimeout(1500);
    await p.goto(BASE + '/#/soort/koolmees'); await p.waitForTimeout(2000);
    const foto = p.locator('[data-kleed]').first();
    if (await foto.count()) { await foto.click(); await p.waitForTimeout(800); if (await p.locator('.kijker:not([hidden])').count()) await check('foto groot', '.kijker'); }
  } catch (e) { f.push('test liep vast: ' + e.message.split('\n')[0]); }
  await b.close(); UIT(f);
})().catch(e => { UIT(['test liep vast: ' + e.message]); process.exit(0); });
