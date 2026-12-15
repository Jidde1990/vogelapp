// Regel I24 (Jidde 15 dec): elk zoekveld krijgt een klein kruisje rechts zodra er iets in staat; tik = leeg.
const BASE = (process.env.BASE || 'http://localhost:8766').replace(/\/$/, '');
const CHROME = process.env.CHROME || '/usr/bin/google-chrome';
const UIT = (naam, fouten) => console.log('RESULT ' + JSON.stringify({ naam, fouten }));
const { chromium } = require('playwright-core');
(async () => {
  const b = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox'] });
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
  const p = await ctx.newPage(); const f = [];
  await p.goto(BASE + '/index.html#/daglijst'); await p.waitForTimeout(800);
  await p.evaluate(() => localStorage.setItem('vogelapp.daglijsten', JSON.stringify({ '2026-01-02': { Merel: { eerste: 1, tikken: [{ t: 1, n: 1 }] } } })));
  for (const [adres, sel] of [['/index.html#/daglijst', '#dagzoek'], ['/index.html#/jij', '#pfzoek']]) {
    await p.goto(BASE + adres); await p.reload(); await p.waitForTimeout(2500);
    const inp = await p.$(sel); if (!inp) { f.push(`${adres}: zoekveld ${sel} niet gevonden`); continue; }
    await inp.scrollIntoViewIfNeeded(); await inp.fill('me'); await p.waitForTimeout(300);
    const r = await p.evaluate(s => { const i = document.querySelector(s), x = i && i.parentElement.querySelector('.zk-x');
      if (!x || x.hidden) return 'geen kruisje';
      const a = i.getBoundingClientRect(), c = x.getBoundingClientRect();
      return c.left > a.left + a.width / 2 && c.right <= a.right + 1 && c.top >= a.top - 1 && c.bottom <= a.bottom + 1 ? 'ok' : 'kruisje staat niet rechts in het veld'; }, sel);
    if (r !== 'ok') { f.push(`${adres}: ${r}`); continue; }
    await p.click(sel + ' + .zk-x'); await p.waitForTimeout(300);
    if (await p.inputValue(sel)) f.push(`${adres}: kruisje maakt het veld niet leeg`);
    if (await p.evaluate(s => !document.querySelector(s).parentElement.querySelector('.zk-x').hidden, sel)) f.push(`${adres}: kruisje blijft staan bij leeg veld`);
    await p.focus(sel); await p.keyboard.press('Enter'); await p.waitForTimeout(150);
    if (await p.evaluate(s => document.activeElement === document.querySelector(s), sel)) f.push(`${adres}: Enter sluit het toetsenbord niet`);
  }
  UIT('Elk zoekveld heeft een wis-kruisje, Enter sluit toetsenbord (I24)', f);
  await b.close();
})();
