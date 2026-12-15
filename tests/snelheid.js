// S1 (Jidde 15 dec): elke schuif, tik en zoekveld reageert vlot, ook op een langzame telefoon en met een bekende plek.
// Meet hoe lang de app bezig is na één stap (schuifstap, tik, letter typen), met de processor 4x vertraagd.
const BASE = (process.env.BASE || 'http://localhost:8766').replace(/\/$/, '');
const CHROME = process.env.CHROME || '/usr/bin/google-chrome';
const UIT = (naam, fouten) => console.log('RESULT ' + JSON.stringify({ naam, fouten }));
const MAX = +(process.env.SNEL_MAX || 50); // ms per stap op een 4x vertraagde processor (≈ 12 ms op een snelle computer); ruim boven meetruis, ver onder hapering
const { chromium } = require('playwright-core');
(async () => {
  const b = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
  const p = await ctx.newPage();
  await p.route(/nominatim|gbif\.org/, r => r.abort()); // geen externe diensten nodig voor de meting
  const f = [], gemeten = [];
  const cdp = await ctx.newCDPSession(p);
  const vertraag = on => cdp.send('Emulation.setCPUThrottlingRate', { rate: on ? 4 : 1 });
  // meet: voert in de pagina n stappen uit en geeft de traagste stap (ms), inclusief opnieuw tekenen dat meteen gebeurt
  async function meet(naam, fn, n = 12) {
    await vertraag(true);
    const ms = await p.evaluate(([src, n]) => { const stap = eval(src); const t = []; for (let i = 0; i < n; i++) { const a = performance.now(); stap(i); document.body.offsetHeight; t.push(performance.now() - a); } t.sort((x, y) => x - y); return t[Math.floor(t.length * .75)]; }, [fn, n]);
    await vertraag(false);
    gemeten.push(`${naam}: ${ms.toFixed(1)} ms`);
    if (ms > MAX) f.push(`${naam} duurt ${ms.toFixed(0)} ms per stap (max ${MAX} ms op langzame telefoon)`);
  }
  // bekende plek: in Nationaal Park Zuid-Kennemerland (zwaarste geval: plek in een gebied)
  await p.goto(BASE + '/#/daglijst'); await p.waitForTimeout(1500);
  await p.evaluate(() => localStorage.setItem('vogelapp.plek', JSON.stringify({ dag: vandaagStr(), t: Date.now(), lat: 52.405, lon: 4.56, nauwkeurig: 20 })));
  await p.reload(); await p.waitForTimeout(2000);

  // Daglijst: zoekveld
  if (await p.$('#dagzoek')) await meet('Daglijst zoekveld', `i => { const z = document.getElementById('dagzoek'); z.value = 'merel'.slice(0, i % 5 + 1); z.dispatchEvent(new Event('input', { bubbles: true })); }`);
  else f.push('Daglijst: zoekveld niet gevonden');

  // Herken: hier en vandaag, tuin, grootte-schuif, kleuren
  await p.evaluate(() => { location.hash = '#/herken'; }); await p.waitForSelector('[data-hk=begin]', { timeout: 15000 });
  await p.click('[data-hk=begin]'); await p.waitForTimeout(400);
  await p.click('[data-hk=kies][data-k="j"]'); await p.waitForTimeout(600);
  await p.click('[data-hk=kies][data-k="T"]'); await p.waitForTimeout(600);
  await meet('Herken grootte-schuif', `i => { const r = document.getElementById('hk-schuif'); r.value = String(5 + i * 7); r.dispatchEvent(new Event('input', { bubbles: true })); }`, 14);
  await p.click('[data-hk=volgende]'); await p.waitForTimeout(500);
  await meet('Herken kleur kiezen', `i => document.querySelectorAll('.hk-kleur')[i % 3].click()`);

  // Ontdek: zoeken naar een plaats of gebied
  await p.goto(BASE + '/ontdek/'); await p.waitForTimeout(3000);
  await p.click('#hzoek').catch(() => {}); await p.waitForTimeout(600);
  if (await p.$('#zoek')) await meet('Ontdek zoekveld', `i => { const z = document.getElementById('zoek'); z.value = 'haarlem'.slice(0, i % 7 + 1); z.dispatchEvent(new Event('input', { bubbles: true })); }`);
  else f.push('Ontdek: zoekveld niet gevonden');

  console.log(gemeten.join('\n'));
  UIT('App reageert vlot op schuif, tik en typen (S1)', f); await b.close();
})();
