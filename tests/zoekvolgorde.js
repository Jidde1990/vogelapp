// Z1 (Jidde 18 dec): zoek je in de daglijst, dan staan de soorten die het vaakst voorkomen bovenaan.
const BASE = (process.env.BASE || 'http://localhost:8766').replace(/\/$/, '');
const CHROME = process.env.CHROME || '/usr/bin/google-chrome';
const NAAM = 'Zoeken in de daglijst: vaakst voorkomend eerst (Z1)';
const UIT = f => console.log('RESULT ' + JSON.stringify({ naam: NAAM, fouten: f }));
const { chromium } = require('playwright-core');
(async () => {
  const b = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox'] });
  const p = await (await b.newContext({ viewport: { width: 390, height: 844 } })).newPage(); p.setDefaultTimeout(10000);
  const f = [];
  try {
    await p.goto(BASE + '/#/daglijst'); await p.waitForTimeout(1500);
    for (const q of ['duif', 'mees', 'gans', 'eend', 'meeuw']) {
      await p.fill('#dagzoek', q); await p.waitForTimeout(500);
      const r = await p.evaluate(() => { const DD = typeof D !== 'undefined' ? D : {}; const K = (DD.kansNL && DD.kansNL.kans) || {}; return [...document.querySelectorAll('[data-dl=plus][data-naam]')].map(e => e.dataset.naam).map(n => [n, Math.max(K[n] || 0, n === 'Stadsduif' ? 40 : 0)]); });
      if (r.length < 2) { f.push(`"${q}": te weinig zoekresultaten`); continue; }
      for (let i = 1; i < r.length; i++) if (r[i][1] > r[i - 1][1]) { f.push(`"${q}": ${r[i][0]} (${r[i][1]}%) staat onder ${r[i - 1][0]} (${r[i - 1][1]}%)`); break; }
      if (q === 'duif' && !['Houtduif', 'Stadsduif'].includes(r[0][0])) f.push(`"duif": bovenaan staat ${r[0][0]}`);
    }
  } catch (e) { f.push('test liep vast: ' + e.message.split('\n')[0]); }
  await b.close(); UIT(f);
})().catch(e => { UIT(['test liep vast: ' + e.message]); process.exit(0); });
