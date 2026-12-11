// Regels I8 en O8 (Jidde 10 dec): "Bijzondere vogels hier" is echt bijzonder, en de daglijst gebruikt
// precies dezelfde soortregel als de vogellijst op de gebiedspagina.
const BASE = (process.env.BASE || 'http://localhost:8766').replace(/\/$/, '');
const ROOT = process.env.ROOT || require('path').resolve(__dirname, '..');
const CHROME = process.env.CHROME || '/usr/bin/google-chrome';
const UIT = (naam, fouten) => console.log('RESULT ' + JSON.stringify({ naam, fouten }));
const { chromium } = require('playwright-core');
const fs = require('fs');
const lees = f => JSON.parse(fs.readFileSync(ROOT + '/' + f));
const EXOOT = ['Stadsduif', 'Mandarijneend', 'Nijlgans', 'Halsbandparkiet', 'Grote Canadese gans', 'Muskuseend', 'Soepgans', 'Boerengans', 'Casarca', 'Indische gans', 'Zwarte zwaan', 'Fazant'];
(async () => {
  const gebieden = lees('ontdek/data.json').gebieden.filter(g => !g.openwater).map(g => g.id);
  const A = lees('data/landelijk.json').aandeel, vast = lees('data/soortenlijst.json').soorten, gev = new Set(lees('data/gevoelig.json').soorten || []);
  const b = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block', geolocation: { latitude: 52.42, longitude: 4.57 }, permissions: ['geolocation'] }); // plek in Zuid-Kennemerland
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  const f1 = [], f2 = [];
  // I8: Bijzondere vogels hier, op elk gebied
  await p.goto(BASE + '/ontdek/'); await p.waitForFunction(() => window.__pagina); await p.waitForTimeout(1500);
  for (const id of gebieden) {
    await p.evaluate(i => window.__pagina(i), id); await p.waitForTimeout(350);
    const namen = await p.evaluate(() => [...document.querySelectorAll('#bijzhier .vogel')].map(e => e.dataset.soort));
    if (namen.length > 6) f1.push(`${id}: ${namen.length} soorten (max 6)`);
    for (const n of namen) {
      const st = (vast[n] || {}).status, a = A[n];
      if (EXOOT.includes(n)) f1.push(`${id}: ${n} is een exoot`);
      if (gev.has(n)) f1.push(`${id}: ${n} is gevoelig`);
      if (a != null && a >= 0.5) f1.push(`${id}: ${n} zit in ${Math.round(a * 100)}% van de gebieden`);
      if (st === 'Jaarvogel' && a != null && a >= 0.08 && id !== 'n88' && id !== 'x2') f1.push(`${id}: ${n} is een gewone jaarvogel`);
    }
  }
  // O8: dezelfde soortregel in daglijst en gebiedslijst
  const meet = sel => p.evaluate(sel => {
    const rij = document.querySelector(sel); if (!rij) return null;
    const cs = (q, k) => { const e = rij.querySelector(q); return e ? getComputedStyle(e)[k] : 'ontbreekt'; };
    return { foto: cs('.kft', 'width') + '/' + cs('.kft', 'height') + '/' + cs('.kft', 'borderRadius'), naam: cs('.kr1 b', 'fontSize') + '/' + cs('.kr1 b', 'color'),
      kans: cs('.kkans', 'fontSize') + '/' + cs('.kkans', 'backgroundColor'), sub: cs('.ksub', 'fontSize') + '/' + cs('.ksub', 'color'),
      feit: cs('.kfeit', 'fontSize') + '/' + cs('.kfeit', 'webkitLineClamp'), achter: getComputedStyle(rij).backgroundColor + '/' + getComputedStyle(rij).borderRadius };
  }, sel);
  await p.evaluate(() => window.__pagina('n88')); await p.waitForTimeout(1500);
  const geb = await meet('#kanslijst .krij');
  await p.goto(BASE + '/#/daglijst'); await p.waitForTimeout(1500);
  await p.locator('[data-actie=plek]').click(); await p.waitForTimeout(2500);
  const dag = await meet('.tellijst .telrij');
  if (!geb) f2.push('geen soortregel gevonden op de gebiedspagina');
  if (!dag) f2.push('geen soortregel gevonden in de daglijst');
  if (geb && dag) for (const k of Object.keys(geb)) if (geb[k] !== dag[k]) f2.push(`${k} verschilt: gebied ${geb[k]}, daglijst ${dag[k]}`);
  const knoppen = await p.evaluate(() => [...document.querySelectorAll('.tellijst .telrij')].every(r => r.querySelector('.tel-plus') && r.querySelector('.tel-min') && r.querySelector('.kft') && r.querySelector('.ktx')));
  if (!knoppen) f2.push('niet elke daglijstregel heeft foto, tekst, + en −');
  // tik werkt nog
  const voor = await p.evaluate(() => document.querySelector('.tellijst .tel-n').textContent);
  await p.locator('.tellijst .tel-plus').first().click(); await p.waitForTimeout(900);
  const geteld = await p.evaluate(() => document.querySelectorAll('.tellijst .telrij.geteld').length);
  if (!geteld) f2.push('tik op + telt niet (start ' + voor + ')');
  // I11: elke '× gezien' is klikbaar en opent het kaartje (startpagina, gebiedspagina n88, daglijst)
  const f3 = [];
  const nietKlik = () => p.evaluate(() => { const uit = []; const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (w.nextNode()) { const t = w.currentNode; if (/\d+× gezien/.test(t.textContent) && !t.parentElement.closest('[data-waar], .wnvel') && t.parentElement.offsetParent !== null) uit.push(t.textContent.trim().slice(0, 40)); } return uit; });
  await p.goto(BASE + '/ontdek/'); await p.waitForFunction(() => window.__pagina); await p.waitForTimeout(2000);
  (await nietKlik()).forEach(t => f3.push('start: ' + t));
  const eerste = p.locator('[data-waar]').first();
  if (await eerste.count()) { await eerste.click(); await p.waitForTimeout(800); if (!(await p.locator('.wnvel.open').count())) f3.push('start: tik op × gezien opent geen kaartje'); await p.evaluate(() => Waarnemingen.sluit()); await p.waitForTimeout(300); }
  await p.evaluate(() => window.__pagina('n88')); await p.waitForTimeout(1500);
  (await nietKlik()).forEach(t => f3.push('n88: ' + t));
  UIT('Elke × gezien is klikbaar (I11)', f3);
  // I12: geen vaste gebiedsnaam. Buiten een vogelgebied (Haarlem-centrum) noemt de daglijst je eigen plek.
  const f4 = [];
  const c2 = await b.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block', geolocation: { latitude: 52.381, longitude: 4.637 }, permissions: ['geolocation'] });
  await c2.route('https://nominatim.openstreetmap.org/**', r => r.fulfill({ json: { address: { suburb: 'Centrum', city: 'Haarlem' } } }));
  await c2.route('https://api.gbif.org/**', r => r.fulfill({ json: { facets: [{ counts: [{ name: '2490719', count: 50 }] }] } }));
  const p2 = await c2.newPage();
  await p2.goto(BASE + '/#/daglijst'); await p2.waitForTimeout(1500); await p2.locator('[data-actie=plek]').click(); await p2.waitForTimeout(3000);
  const tekst = await p2.evaluate(() => document.body.innerText);
  if (/Kennemer|Zuidpier/i.test(tekst)) f4.push('daglijst buiten een gebied noemt nog een vast gebied');
  if (!/Centrum, Haarlem/.test(tekst)) f4.push('daglijst noemt de eigen plek niet');
  await c2.close();
  // I12 ook op het beginscherm van Ontdek: plaats en Dichtstbij komen van jouw plek (hier Zwolle), zonder plek vragen we erom.
  for (const [geo, moet] of [[{ latitude: 52.512, longitude: 6.094 }, 'Zwolle'], [null, 'Bepaal je plek']]) {
    const c3 = await b.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block', ...(geo ? { geolocation: geo, permissions: ['geolocation'] } : {}) });
    const p3 = await c3.newPage(); await p3.goto(BASE + '/ontdek/'); await p3.waitForTimeout(3500);
    const r = await p3.evaluate(() => ({ pil: (document.querySelector('.hplek') || {}).textContent || '', km: [...document.querySelectorAll('#hgeb .gk .km')].map(x => parseInt(x.textContent) || 0), vraag: !!document.querySelector('#hgeb .hvraag') }));
    if (!r.pil.includes(moet)) f4.push(`beginscherm toont "${r.pil}" i.p.v. "${moet}"`);
    if (geo && (!r.km.length || Math.max(...r.km) > 30)) f4.push('Dichtstbij gaat niet uit van jouw plek: ' + r.km.join(','));
    if (!geo && !r.vraag) f4.push('zonder plek vraagt Dichtstbij niet om je locatie');
    await c3.close();
  }
  UIT('Geen vaste gebiedsnaam (I12)', f4);
  // I13: nooit een vogel zonder volledige soortpagina (Jidde 11 dec). Eerst de data, dan het scherm.
  const f5 = [], sl = lees('data/soortenlijst.json').soorten, sp = lees('data/soorten.json'), spg = sp.soorten || sp;
  const heeft = n => sl[n] && sl[n].pagina && spg[sl[n].pagina];
  const od = lees('ontdek/data.json'), nbz = lees('data/nu-bijzonder.json');
  const genoemd = new Set();
  od.gebieden.forEach(g => { (g.soorten || []).forEach(n => genoemd.add(n)); Object.keys(g.kans || {}).forEach(n => genoemd.add(n)); (g.bijzonder || []).forEach(x => genoemd.add(x.naam || x)); });
  ['bijzonder', 'soorten'].forEach(k => (od.start[k] || []).forEach(x => genoemd.add(x.naam)));
  (nbz.soorten || []).forEach(x => genoemd.add(x.naam));
  [...genoemd].filter(n => !heeft(n)).forEach(n => f5.push('zonder soortpagina in de data: ' + n));
  const c4 = await b.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block', geolocation: { latitude: 52.381, longitude: 4.637 }, permissions: ['geolocation'] });
  await c4.route('https://nominatim.openstreetmap.org/**', r => r.fulfill({ json: { address: { suburb: 'Centrum', city: 'Haarlem' } } }));
  await c4.route('https://api.gbif.org/**', r => r.fulfill({ json: { facets: [{ counts: [{ name: '5959231', count: 90 }, { name: '2493095', count: 80 }, { name: '2490719', count: 50 }] }] } }));
  const p4 = await c4.newPage();
  await p4.addInitScript(() => localStorage.removeItem('vogelapp.omgeving'));
  await p4.goto(BASE + '/#/daglijst'); await p4.waitForTimeout(1500); await p4.locator('[data-actie=plek]').click(); await p4.waitForTimeout(3000);
  const namen4 = await p4.evaluate(() => [...document.querySelectorAll('[data-soort], .telrij [data-naam], .krij')].map(e => e.dataset.soort || e.dataset.naam || '').filter(Boolean));
  const tekst4 = await p4.evaluate(() => document.body.innerText);
  ['Blauw-gele ara', 'Bladkoning'].forEach(n => { if (tekst4.includes(n)) f5.push('daglijst toont soort zonder pagina: ' + n); });
  if (!tekst4.includes('Merel')) f5.push('daglijst toont de gewone soort (Merel) niet meer');
  namen4.filter(n => !heeft(n)).forEach(n => f5.push('daglijst: zonder pagina ' + n));
  await p4.goto(BASE + '/ontdek/'); await p4.waitForTimeout(3500);
  (await p4.evaluate(() => [...document.querySelectorAll('[data-soort]')].map(e => e.dataset.soort))).filter(n => !heeft(n)).forEach(n => f5.push('Ontdek: zonder pagina ' + n));
  await c4.close();
  UIT('Nooit een vogel zonder soortpagina (I13)', [...new Set(f5)]);
  UIT('Bijzondere vogels hier is echt bijzonder (I8)', [...f1, ...errs.slice(0, 3).map(e => 'js-fout: ' + e)]);
  UIT('Daglijst en gebiedslijst: zelfde soortregel (O8)', f2);
  await b.close();
})();
