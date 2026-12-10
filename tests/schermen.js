// Screenshots van vaste schermen, vergeleken met de laatste goedgekeurde set in controle/basis/.
const BASE = (process.env.BASE || 'http://localhost:8766').replace(/\/$/, '');
const ROOT = process.env.ROOT || require('path').resolve(__dirname, '..');
const CHROME = process.env.CHROME || '/usr/bin/google-chrome';
const UIT = (naam, fouten) => console.log('RESULT ' + JSON.stringify({ naam, fouten }));
const fs = require('fs'), path = require('path');
const { chromium } = require('playwright-core');
const SCHERMEN = [['start', '/ontdek/'], ['gebied-n88', '/ontdek/#g=n88'], ['gebied-x2', '/ontdek/#g=x2'], ['daglijst', '/#/daglijst'],
  ['soort-brilduiker', '/#/soort/brilduiker'], ['soort-meerkoet', '/#/soort/meerkoet'], ['soort-velduil', '/#/soort/velduil'], ['soort-krombekstrandloper', '/#/soort/krombekstrandloper']];
(async () => {
  const uit = path.join(ROOT, 'controle', 'nu'), basis = path.join(ROOT, 'controle', 'basis');
  fs.mkdirSync(uit, { recursive: true });
  const b = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
  const f = [];
  let PNG, pixelmatch; try { PNG = require('pngjs').PNG; pixelmatch = require('pixelmatch'); pixelmatch = pixelmatch.default || pixelmatch; } catch (e) {}
  for (const [naam, pad] of SCHERMEN) {
    const p = await ctx.newPage(); await p.goto(BASE + pad); await p.waitForTimeout(4000);
    const bestand = path.join(uit, naam + '.png'); await p.screenshot({ path: bestand }); await p.close();
    const ref = path.join(basis, naam + '.png');
    if (!PNG || !fs.existsSync(ref)) continue;
    const a = PNG.sync.read(fs.readFileSync(ref)), c = PNG.sync.read(fs.readFileSync(bestand));
    if (a.width !== c.width || a.height !== c.height) { f.push(naam + ': ander formaat'); continue; }
    const diff = new PNG({ width: a.width, height: a.height });
    const n = pixelmatch(a.data, c.data, diff.data, a.width, a.height, { threshold: 0.15 });
    const pct = 100 * n / (a.width * a.height);
    if (pct > 8) { f.push(`${naam}: ${pct.toFixed(1)}% anders dan goedgekeurd`); fs.writeFileSync(path.join(uit, naam + '-verschil.png'), PNG.sync.write(diff)); }
  }
  UIT('Schermen vergeleken met goedgekeurde versie', f); await b.close();
})();
