// H1 (Jidde 15 dec): de herkenquiz geeft bij echte waarnemingen de juiste vogel. De waarnemingen in
// herken-waarnemingen.json zijn los van de kenmerkendata opgesteld; elke fout die Jidde vindt komt erbij.
// Eis: minstens 80% in de top 3, 90% in wat het scherm toont (beste + 6 andere = top 7) en zeldzame soorten
// (<2% kans) hooguit in 10% van de gevallen onterecht in de top 3 (Jidde 17 dec, dwerggans).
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
  const uit = await p.evaluate(async W => { await Herken.laad(); return W.map(w => { const r = Herken.proef(w.antwoorden), n = r.map(x => x.n); return { soort: w.soort, rang: n.indexOf(w.soort) + 1, top: n.slice(0, 3), zeldzaam: r.slice(0, 3).filter(x => x.p < 2 && x.n !== w.soort).map(x => x.n) }; }); }, W);
  const t3 = uit.filter(x => x.rang >= 1 && x.rang <= 3).length, t7 = uit.filter(x => x.rang >= 1 && x.rang <= 7).length;
  for (const x of uit) if (!x.rang) f.push(`${x.soort} doet niet mee in de quiz`);
  if (t3 < .8 * uit.length) f.push(`maar ${t3} van ${uit.length} waarnemingen goed in de top 3 (min. 80%)`);
  const zz = uit.flatMap(x => x.zeldzaam.map(z => `${z} bij ${x.soort}`));
  if (zz.length > .1 * uit.length) f.push(`${zz.length} keer een zeldzame soort onterecht in de top 3 (max 10%): ${zz.slice(0, 6).join(', ')}`);
  if (t7 < .9 * uit.length) f.push(`maar ${t7} van ${uit.length} op het scherm (top 7, min. 90%)`);
  const mis = uit.filter(x => x.rang > 3).map(x => `${x.soort}: plek ${x.rang} (boven: ${x.top.join(', ')})`);
  console.log(`top 3: ${t3}/${uit.length}, top 7: ${t7}/${uit.length}, zeldzaam onterecht: ${zz.length}\n` + mis.join('\n'));
  if (f.length) f.push(...mis.slice(0, 10));
  // H2 (Jidde 18 dec): nergens een keuze voor 'in de lucht' of 'vliegend'
  await p.click('[data-hk=begin]'); await p.waitForTimeout(300);
  for (let i = 0; i < 8 && await p.$('.hk-vragen'); i++) {
    const t = (await p.$$eval('.hk-vraag [data-hk=kies]', e => e.map(x => x.innerText))).join(' | ');
    if (/lucht|vlieg|vloog|zweef/i.test(t.replace(/Kuifeend|Zwaluw/gi, ''))) f.push('keuze over vliegen of de lucht: ' + t.slice(0, 120));
    const k = await p.$('.hk-vraag [data-hk=kies]'); if (k) { await k.click(); await p.waitForTimeout(350); } else await p.click('[data-hk=volgende]');
    if (await p.$('.hk-elders')) await p.click('.hk-elders [data-hk=volgende]');
  }
  UIT('Herkenquiz vindt echte waarnemingen (H1)', f); await b.close();
})();
