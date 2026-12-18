// D2 (Jidde 18 dec): klap je de daglijst open, dan staat de nieuwste waarneming bovenaan.
const BASE = (process.env.BASE || 'http://localhost:8766').replace(/\/$/, '');
const CHROME = process.env.CHROME || '/usr/bin/google-chrome';
const NAAM = 'Daglijst: nieuwste waarneming bovenaan (D2)';
const UIT = f => console.log('RESULT ' + JSON.stringify({ naam: NAAM, fouten: f }));
const { chromium } = require('playwright-core');
(async () => {
  const b = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox'] });
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.route(/tiles\.openfreemap|nominatim/, r => r.abort());
  const p = await ctx.newPage(); p.setDefaultTimeout(10000);
  const f = [];
  const tel = async naam => { await p.fill('#dagzoek', naam.toLowerCase()); await p.waitForTimeout(500); await p.locator(`[data-dl=plus][data-naam="${naam}"]`).first().click(); await p.waitForTimeout(700); await p.locator('.dl-opslaan').click(); await p.waitForTimeout(900); };
  try {
    await p.goto(BASE + '/#/daglijst'); await p.waitForTimeout(1500);
    await tel('Koolmees'); await tel('Merel'); await tel('Ekster'); await tel('Koolmees');
    if (!(await p.locator('.dl-paneel').count())) { await p.locator('[data-dl=open]').first().click(); await p.waitForTimeout(600); }
    const volg = await p.$$eval('.dl-paneel .dl-kort', l => l.map(e => e.dataset.naam));
    const verwacht = ['Koolmees', 'Ekster', 'Merel'];
    if (JSON.stringify(volg) !== JSON.stringify(verwacht)) f.push(`volgorde uitgeklapte daglijst is ${volg.join(', ')}, verwacht ${verwacht.join(', ')}`);
  } catch (e) { f.push('test liep vast: ' + e.message.split('\n')[0]); }
  await b.close(); UIT(f);
})().catch(e => { UIT(['test liep vast: ' + e.message]); process.exit(0); });
