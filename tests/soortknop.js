// D3 (Jidde 18 dec): de soortpagina past zich aan waar je vandaan komt.
// Vanuit de daglijst of Herken sta je in het veld: onderaan de knop "Gezien, op mijn daglijst".
// Vanuit kaart, gebied of Jij ben je aan het voorbereiden: onderaan gewoon het menu.
const BASE = (process.env.BASE || 'http://localhost:8766').replace(/\/$/, '');
const CHROME = process.env.CHROME || '/usr/bin/google-chrome';
const NAAM = 'Soortpagina: daglijstknop in het veld, anders menu (D3)';
const UIT = f => console.log('RESULT ' + JSON.stringify({ naam: NAAM, fouten: f }));
const { chromium } = require('playwright-core');
(async () => {
  const f = [];
  const b = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox'] });
  const p = await (await b.newContext({ viewport: { width: 390, height: 844 } })).newPage(); p.setDefaultTimeout(15000);
  const stand = () => p.evaluate(() => {
    const zicht = s => { const e = document.querySelector(s); if (!e) return false; const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).display !== 'none'; };
    return { knop: zicht('.dag-knop'), menu: zicht('.tabs') };
  });
  const verwacht = async (waar, veld) => {
    const s = await stand();
    if (veld && !s.knop) f.push(`${waar}: knop "Gezien, op mijn daglijst" ontbreekt`);
    if (veld && s.menu) f.push(`${waar}: menu staat er, verwacht alleen de daglijstknop`);
    if (!veld && s.knop) f.push(`${waar}: daglijstknop staat er, verwacht het menu`);
    if (!veld && !s.menu) f.push(`${waar}: menu ontbreekt`);
  };
  try {
    await p.goto(BASE + '/#/soort/ekster'); await p.waitForTimeout(2500); await verwacht('soortpagina zonder herkomst (kaart/gebied)', false);
    await p.goto(BASE + '/#/soort/ekster?g=n88'); await p.waitForTimeout(2500); await verwacht('soortpagina vanuit gebied', false);
    await p.goto(BASE + '/#/soort/ekster?van=jij'); await p.waitForTimeout(2500); await verwacht('soortpagina vanuit Jij', false);
    await p.goto(BASE + '/#/soort/ekster?van=herken'); await p.waitForTimeout(2500); await verwacht('soortpagina vanuit Herken', true);
    // echte route: in de daglijst zoeken en op de vogel tikken
    await p.goto(BASE + '/#/daglijst'); await p.waitForTimeout(2500);
    await p.fill('#dagzoek', 'koolmees'); await p.waitForTimeout(800);
    await p.click('.krij-link'); await p.waitForTimeout(2500);
    if (!/van=daglijst/.test(p.url())) f.push('tik op vogel in daglijst geeft geen herkomst mee: ' + p.url());
    await verwacht('soortpagina vanuit daglijst', true);
    // Lijkt op houdt de herkomst vast
    const lijkt = await p.$('.strip-kaart');
    if (lijkt) { await p.goto(BASE + '/#/soort/ekster?van=daglijst'); await p.waitForTimeout(2000); await p.click('.strip-kaart'); await p.waitForTimeout(2500); await verwacht('Lijkt op vanuit daglijst', true); }
  } catch (e) { f.push('test liep vast: ' + e.message.split('\n')[0]); }
  await b.close(); UIT(f);
})().catch(e => { UIT(['test liep vast: ' + e.message]); process.exit(0); });
