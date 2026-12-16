// G1: Herken > Op geluid opent het geluidsscherm (zonder model: downloadkaart), terug gaat naar de Herken-start.
// Het model zelf (71 MB) wordt hier niet gedownload; de herkenning is lokaal getest met een nagebootste microfoon.
const BASE = (process.env.BASE || 'http://localhost:8766').replace(/\/$/, '');
const CHROME = process.env.CHROME || '/usr/bin/google-chrome';
const UIT = (naam, fouten) => console.log('RESULT ' + JSON.stringify({ naam, fouten }));
const { chromium } = require('playwright-core');
(async () => {
  const f = [];
  const b = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox'] });
  try {
    const p = await (await b.newContext({ viewport: { width: 390, height: 844 } })).newPage();
    p.on('pageerror', e => f.push('JS-fout: ' + e.message));
    await p.goto(BASE + '/#/herken'); await p.waitForSelector('[data-hk="geluid"]', { timeout: 20000 });
    await p.click('[data-hk="geluid"]');
    await p.waitForSelector('#gl-cv', { timeout: 10000 });
    await p.waitForSelector('[data-gl="download"], [data-gl="luister"]', { timeout: 15000 }).catch(() => f.push('geen download- of luisterknop op het geluidsscherm'));
    if (!(await p.$('.gl-bron'))) f.push('bronvermelding Perch ontbreekt');
    await p.click('[data-gl="terug"]'); await p.waitForTimeout(500);
    if (!(await p.$('[data-hk="geluid"]'))) f.push('terug vanaf geluid komt niet op de Herken-start');
  } catch (e) { f.push('test liep vast: ' + e.message); }
  await b.close(); UIT('Herken op geluid opent en terug werkt (G1)', f);
})();
