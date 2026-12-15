// H1 (Jidde 15 dec): de herkenquiz geeft bij echte waarnemingen de juiste vogel. De waarnemingen in
// herken-waarnemingen.json zijn los van de kenmerkendata opgesteld; elke fout die Jidde vindt komt erbij.
// Eis: minstens 80% in de top 3 en 90% in wat het scherm toont (beste + 6 andere = top 7).
const BASE = (process.env.BASE || 'http://localhost:8766').replace(/\/$/, '');
const CHROME = process.env.CHROME || '/usr/bin/google-chrome';
const UIT = (naam, fouten) => console.log('RESULT ' + JSON.stringify({ naam, fouten }));
const W = require('./herken-waarnemingen.json').waarnemingen;
const { chromium } = require('playwright-core');
(async () => {
  const b = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox'] });
  const p = await (await b.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' })).newPage();
  const f = [];
  await p.goto(BASE + '/#/herken'); await p.waitForSelector('[data-hk=begin]', { timeout: 20000 });
  const uit = await p.evaluate(async W => { await Herken.laad(); return W.map(w => { const r = Herken.proef(w.antwoorden); return { soort: w.soort, rang: r.indexOf(w.soort) + 1, top: r.slice(0, 3) }; }); }, W);
  const t3 = uit.filter(x => x.rang >= 1 && x.rang <= 3).length, t7 = uit.filter(x => x.rang >= 1 && x.rang <= 7).length;
  for (const x of uit) if (!x.rang) f.push(`${x.soort} doet niet mee in de quiz`);
  if (t3 < .8 * uit.length) f.push(`maar ${t3} van ${uit.length} waarnemingen goed in de top 3 (min. 80%)`);
  if (t7 < .9 * uit.length) f.push(`maar ${t7} van ${uit.length} op het scherm (top 7, min. 90%)`);
  const mis = uit.filter(x => x.rang > 3).map(x => `${x.soort}: plek ${x.rang} (boven: ${x.top.join(', ')})`);
  console.log(`top 3: ${t3}/${uit.length}, top 7: ${t7}/${uit.length}\n` + mis.join('\n'));
  if (f.length) f.push(...mis.slice(0, 10));
  UIT('Herkenquiz vindt echte waarnemingen (H1)', f); await b.close();
})();
