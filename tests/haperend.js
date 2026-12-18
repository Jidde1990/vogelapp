// I23 (Jidde 15 dec): bij zwak bereik nooit een half geladen foto of een lege kaart. Fouten voelen als een slechte app.
// Eigen testserver die elke afbeelding de EERSTE keer halverwege afbreekt (zoals bij wegvallend bereik),
// en kaarttegels/kaartbeschrijving van OpenFreeMap die de eerste keren mislukken. Daarna moet alles toch heel op het scherm staan.
const http = require('http'), fs = require('fs'), path = require('path');
const CHROME = process.env.CHROME || '/usr/bin/google-chrome';
const UIT = (naam, fouten) => console.log('RESULT ' + JSON.stringify({ naam, fouten }));
const ROOT = path.resolve(__dirname, '..'), POORT = +(process.env.HAPER_POORT || 8767);
const TYPE = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml' };
const BEELD = /\.(jpe?g|png|webp)$/i;
let haperen = false; const keer = {}, afgebroken = new Set(), heelGestuurd = new Set();
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (p.endsWith('/')) p += 'index.html';
  const f = path.join(ROOT, p);
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end(); }
  const body = fs.readFileSync(f), ext = path.extname(f).toLowerCase();
  const n = keer[p] = (keer[p] || 0) + 1;
  if (haperen && BEELD.test(p) && !afgebroken.has(p)) { // eerste keer na het aanzetten: halverwege afbreken
    afgebroken.add(p);
    res.writeHead(200, { 'Content-Type': TYPE[ext], 'Content-Length': body.length, 'Cache-Control': 'no-store' });
    res.write(body.subarray(0, Math.floor(body.length * 0.4)));
    return setTimeout(() => res.destroy(), 30);
  }
  if (haperen && BEELD.test(p)) heelGestuurd.add(p);
  res.writeHead(200, { 'Content-Type': TYPE[ext] || 'application/octet-stream', 'Content-Length': body.length, 'Cache-Control': 'no-store' });
  res.end(body);
});
(async () => {
  await new Promise(ok => server.listen(POORT, ok));
  const BASE = `http://localhost:${POORT}`;
  const { chromium } = require('playwright-core');
  const b = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 } });
  const p = await ctx.newPage();
  await p.route(/nominatim|gbif\.org/, r => r.abort());
  const f = [];
  // 1. App één keer gewoon openen, zodat de app op de telefoon staat (zoals bij iedereen die hem eerder opende)
  await p.goto(BASE + '/ontdek/'); await p.waitForTimeout(1500);
  await p.evaluate(() => navigator.serviceWorker.ready);
  for (let i = 0; i < 20 && !(await p.evaluate(() => !!navigator.serviceWorker.controller)); i++) await p.waitForTimeout(500);
  if (!(await p.evaluate(() => !!navigator.serviceWorker.controller))) { await p.reload(); await p.waitForTimeout(1500); }
  // 2. Bewaarde foto's en browsergeheugen leeg, dan zwak bereik aanzetten
  await p.evaluate(() => caches.delete('vogelapp-fotos'));
  const cdp = await ctx.newCDPSession(p); await cdp.send('Network.clearBrowserCache');
  haperen = true;
  let tegelsFout = 0, beschrijvingFout = 0;
  await ctx.route(/tiles\.openfreemap\.org\/planet/, r => { if (beschrijvingFout++ < 1) return r.abort('connectionreset'); return r.continue(); });
  await ctx.route(/tiles\.openfreemap\.org\/planet\/.+\.pbf/, r => { if (tegelsFout++ < 12) return r.abort('connectionreset'); return r.continue(); });
  await p.reload(); await p.waitForTimeout(6000);
  // 3. Startscherm: elke foto en de startkaart die halverwege afbrak, is daarna heel opgehaald
  const kapot = [...afgebroken].filter(x => !heelGestuurd.has(x));
  if (!afgebroken.size) f.push('test haperde niet: geen enkele afbeelding afgebroken (test kapot?)');
  if (!afgebroken.has('/ontdek/kaart/start-basis.png')) f.push('startkaart werd niet getest');
  kapot.forEach(x => f.push(`half geladen gebleven: ${x}`));
  const imgs = await p.evaluate(() => [...document.images].filter(i => i.getBoundingClientRect().height > 0 && i.src.startsWith(location.origin)).filter(i => !i.complete || !i.naturalWidth).map(i => i.src));
  imgs.forEach(x => f.push(`foto niet geladen: ${x}`));
  // 4. Grote kaart openen: ondergrond moet er staan, ook als kaartbeschrijving en tegels eerst mislukten
  await p.evaluate(() => { const k = document.querySelector('.hkaart'); if (k) k.click(); });
  let ok = false;
  for (let i = 0; i < 40 && !ok; i++) {
    await p.waitForTimeout(500);
    ok = await p.evaluate(() => { const k = window.__kaart; if (!k || !k.isStyleLoaded()) return false; return k.areTilesLoaded() && k.queryRenderedFeatures({ layers: ['water'] }).length > 0; }).catch(() => false);
  }
  if (!beschrijvingFout) f.push('test haperde niet: kaartbeschrijving niet afgebroken (test kapot?)');
  if (!ok) f.push(`grote kaart: ondergrond niet geladen na mislukte tegels (${Math.min(tegelsFout, 12)} tegels afgebroken)`);
  await b.close(); server.close();
  console.log(`haperend: ${afgebroken.size} afbeeldingen afgebroken, ${heelGestuurd.size} daarna heel; kaart ${ok ? 'goed' : 'leeg'}`);
  UIT('Zwak bereik: geen halve foto\'s, geen lege kaart (I23)', f);
})().catch(e => { UIT('Zwak bereik: geen halve foto\'s, geen lege kaart (I23)', ['test liep vast: ' + e.message]); server.close(); process.exit(0); });
