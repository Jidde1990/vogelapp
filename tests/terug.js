// Ontdek: ronde terugknop altijd zichtbaar (kaart, gebiedspagina na scrollen) en werkt.
const BASE = (process.env.BASE || 'http://localhost:8766').replace(/\/$/, '');
const ROOT = process.env.ROOT || require('path').resolve(__dirname, '..');
const CHROME = process.env.CHROME || '/usr/bin/google-chrome';
const UIT = (naam, fouten) => console.log('RESULT ' + JSON.stringify({ naam, fouten }));
const { chromium } = require('playwright-core');
(async () => {
  const b = await chromium.launch({ executablePath: CHROME, args:['--no-sandbox','--use-gl=swiftshader','--enable-unsafe-swiftshader'] });
  const p = await (await b.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers:'block' })).newPage();
  const f = []; const zicht = async sel => p.evaluate(s => { const e = document.querySelector(s); if (!e) return false; const r = e.getBoundingClientRect(); const top = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return r.top >= 0 && r.bottom <= innerHeight && r.width > 30 && (top === e || e.contains(top)); }, sel);
  await p.goto(BASE + '/ontdek/'); await p.waitForTimeout(3000);
  await p.click('#hkaart'); await p.waitForTimeout(800);
  if (!await zicht('#kaartterug')) f.push('kaart: terugknop niet zichtbaar');
  await p.click('#kaartterug'); await p.waitForTimeout(600);
  if (await p.evaluate(() => document.getElementById('home').classList.contains('weg'))) f.push('kaart: terug brengt je niet naar start');
  for (const id of ['n88', 'n87', 'x2']) {
    await p.evaluate(i => window.__pagina(i), id); await p.waitForTimeout(600);
    await p.evaluate(() => document.getElementById('blad').scrollTo(0, 99999)); await p.waitForTimeout(400);
    if (!await zicht('#terug')) f.push(id + ': terugknop weg na scrollen');
  }
  await p.screenshot({ path: require('path').resolve(__dirname, '../controle/nu/terug.png') });
  await p.click('[data-naar="kaart"]').catch(() => {}); await p.waitForTimeout(800);
  await p.click('#kaartterug'); await p.waitForTimeout(700);
  if (!await p.evaluate(() => document.getElementById('pag').classList.contains('open'))) f.push('kaart vanaf gebied: terug brengt je niet naar het gebied');
  UIT('Terugknop altijd zichtbaar en werkt (N3)', f); await b.close();
})();
