// I26 (Jidde 15 dec): het kleine en het grote soortkaartje tonen dezelfde gebieden.
// Klein: groene stippen = rijen in de Top 5, nooit meer dan 5. Groot (elke 12e soort): evenveel gebieden als het kleine kaartje.
const fs = require('fs'), path = require('path');
const BASE = (process.env.BASE || 'http://localhost:8766').replace(/\/$/, '');
const CHROME = process.env.CHROME || '/usr/bin/google-chrome';
const UIT = (naam, fouten) => console.log('RESULT ' + JSON.stringify({ naam, fouten }));
const NAAM = 'Klein en groot soortkaartje: dezelfde top 5 (I26)';
const { chromium } = require('playwright-core');
(async () => {
  const d = JSON.parse(fs.readFileSync(path.resolve(__dirname, '..', 'data/soorten.json'), 'utf8'));
  const slugs = Object.keys(d.soorten || d);
  const b = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
  const p = await ctx.newPage();
  await p.route(/nominatim|gbif\.org/, r => r.abort());
  const f = []; let metKaart = 0, groot = 0;
  for (const [i, s] of slugs.entries()) {
    await p.goto(BASE + '/#/soort/' + s);
    await p.waitForSelector('.sk-tekst', { timeout: 10000 }).catch(() => {});
    await p.waitForFunction(() => { const t = document.querySelector('.sk-tekst'), sk = document.querySelector('.sk'); return !t || (sk && sk.hidden) || t.textContent !== 'Even laden…'; }, null, { timeout: 8000 }).catch(() => {});
    const r = await p.evaluate(() => { const k = document.querySelector('.sk-kaart'); if (!k || k.hidden) return null; return { groen: k.querySelectorAll('g[filter] circle').length, rijen: document.querySelectorAll('.sk-rij').length }; });
    if (!r) continue;
    metKaart++;
    if (r.groen > 5 || r.groen !== r.rijen) f.push(`${s}: klein kaartje ${r.groen} stippen, top-lijst ${r.rijen} rijen`);
    if (i % 12 === 0) {
      groot++;
      await p.evaluate(() => { window.__skStippen = undefined; });
      await p.click('.sk-kaart');
      let n;
      for (let t = 0; t < 20 && n === undefined; t++) { await p.waitForTimeout(300); n = await p.evaluate(() => window.__skStippen); }
      if (n === undefined) f.push(`${s}: grote kaart niet geopend`);
      else if (n !== r.rijen) f.push(`${s}: grote kaart ${n} gebieden, klein kaartje ${r.rijen}`);
      await p.goBack(); await p.waitForTimeout(300);
    }
  }
  if (!metKaart) f.push('geen enkel soortkaartje gevonden (test kapot?)');
  console.log(`soortkaart: ${slugs.length} soorten, ${metKaart} met kaartje, ${groot} grote kaarten bekeken`);
  await b.close();
  UIT(NAAM, f);
})().catch(e => { UIT(NAAM, ['test liep vast: ' + e.message]); process.exit(0); });
