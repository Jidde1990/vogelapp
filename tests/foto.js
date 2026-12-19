// F2: Herken > Op foto: een gekozen foto opent het fotoscherm met een kader om de vogel (zonder model: downloadkaart),
// er wordt pas herkend na de knop (Jidde 18 dec: eerst kader verslepen), en terug gaat naar de Herken-start.
// Het model zelf (~40 MB) wordt hier niet gedownload; de herkenning is lokaal getest (claude/foto/test/).
// Testfoto: de merelfoto die de app zelf al gebruikt (Alex Press, CC BY).
const BASE = (process.env.BASE || 'http://localhost:8766').replace(/\/$/, '');
const CHROME = process.env.CHROME || '/usr/bin/google-chrome';
const UIT = (naam, fouten) => console.log('RESULT ' + JSON.stringify({ naam, fouten }));
const { chromium } = require('playwright-core');
const path = require('path');
(async () => {
  const f = [];
  const b = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox'] });
  try {
    const p = await (await b.newContext({ viewport: { width: 390, height: 844 } })).newPage();
    p.on('pageerror', e => f.push('JS-fout: ' + e.message));
    await p.goto(BASE + '/#/herken'); await p.waitForSelector('.hk-fototegel input[type=file]', { state: 'attached', timeout: 20000 });
    await p.setInputFiles('.hk-fototegel input', path.join(__dirname, '..', 'fotos', '791e7c98aa894f9668e7e41df13727af.jpg'));
    await p.waitForSelector('#ft-beeld img', { timeout: 10000 }).catch(() => f.push('gekozen foto wordt niet getoond'));
    await p.waitForSelector('[data-ft="download"], .ft-eerste', { timeout: 15000 }).catch(() => f.push('geen downloadknop of uitslag op het fotoscherm'));
    if (!(await p.$('.ft-kader:not([hidden])'))) f.push('kader om de vogel ontbreekt op de foto');
    if (await p.$('.ft-eerste')) f.push('uitslag verschijnt al voordat het kader is geplaatst');
    const kd = await p.$eval('.ft-kader', x => x.getBoundingClientRect().width).catch(() => 0);
    if (kd < 44) f.push('kader te klein om te verslepen');
    if (!(await p.$('#ft-onder input[type=file]'))) f.push('knop voor een andere foto ontbreekt');
    if (!(await p.$('.gl-bron'))) f.push('bronvermelding WingCLIP ontbreekt');
    await p.click('[data-ft="terug"]'); await p.waitForTimeout(500);
    if (!(await p.$('.hk-fototegel'))) f.push('terug vanaf foto komt niet op de Herken-start');
  } catch (e) { f.push('test liep vast: ' + e.message); }
  await b.close(); UIT('Herken op foto opent en terug werkt (F2)', f);
})();
