// Regels I8 en O8 (Jidde 10 dec): "Bijzondere vogels hier" is echt bijzonder, en de daglijst gebruikt
// precies dezelfde soortregel als de vogellijst op de gebiedspagina.
const BASE = (process.env.BASE || 'http://localhost:8766').replace(/\/$/, '');
const ROOT = process.env.ROOT || require('path').resolve(__dirname, '..');
const CHROME = process.env.CHROME || '/usr/bin/google-chrome';
const UIT = (naam, fouten) => console.log('RESULT ' + JSON.stringify({ naam, fouten }));
process.env.PW_EXPERIMENTAL_SERVICE_WORKER_NETWORK_EVENTS = '1'; // zodat ook verzoeken van de service worker te sturen zijn (I18)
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
    const namen = await p.evaluate(() => [...document.querySelectorAll('#s-recent .kmk')].filter(e => e.querySelector('[data-waar]')).map(e => e.dataset.soort));
    if (namen.length > 4) f1.push(`${id}: ${namen.length} recente soorten (max 4)`);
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
  if (await p.locator('[data-actie=plek]').count()) await p.locator('[data-actie=plek]').click(); await p.waitForTimeout(2500);
  const dag = await meet('.dl-lijst .dlrij');
  if (!geb) f2.push('geen soortregel gevonden op de gebiedspagina');
  if (!dag) f2.push('geen soortregel gevonden in de daglijst');
  // Daglijst (Jidde 12 dec): zelfde soortregel, maar alleen foto (kleiner) en naam, plus aantal en +-knop.
  if (geb && dag) for (const k of ['naam', 'achter']) if (geb[k] !== dag[k]) f2.push(`${k} verschilt: gebied ${geb[k]}, daglijst ${dag[k]}`);
  if (geb && dag && geb.foto.split('/')[2] !== dag.foto.split('/')[2]) f2.push(`fotohoek verschilt: gebied ${geb.foto}, daglijst ${dag.foto}`);
  const knoppen = await p.evaluate(() => [...document.querySelectorAll('.dl-lijst .dlrij')].every(r => r.querySelector('.dl-plus') && r.querySelector('.kft') && r.querySelector('.ktx')));
  if (!knoppen) f2.push('niet elke daglijstregel heeft foto, naam en +');
  // + opent het invoermenu; opslaan zet de vogel op de daglijst (met tijd en plek)
  await p.locator('.dl-lijst .dl-plus').first().click(); await p.waitForTimeout(600);
  if (!(await p.locator('#dl-blad:not([hidden])').count())) f2.push('+ opent geen invoermenu');
  else { await p.locator('.dl-opslaan').click(); await p.waitForTimeout(900); }
  const geteld = await p.evaluate(() => document.querySelectorAll('.dl-lijst .dlrij.geteld').length);
  const opgeslagen = await p.evaluate(() => { const l = JSON.parse(localStorage.getItem('vogelapp.daglijsten') || '{}')[new Date().toLocaleDateString('sv-SE')] || {}; return Object.values(l).flatMap(r => r.tikken).every(t => t.t && t.n >= 1); });
  if (!geteld) f2.push('opslaan zet de vogel niet op de daglijst');
  if (!opgeslagen) f2.push('waarneming zonder tijd of aantal opgeslagen');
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
  await p2.goto(BASE + '/#/daglijst'); await p2.waitForTimeout(1500); if (await p2.locator('[data-actie=plek]').count()) await p2.locator('[data-actie=plek]').click(); await p2.waitForTimeout(3000);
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
  // I13 (Jidde 11 dec): een vogel wordt altijd getoond, ook zonder soortpagina; die pagina moet er zsm komen.
  // Fout = een vogel verdwijnt omdat hij geen pagina heeft, of tikken erop doet niets. Soorten zonder pagina gaan als werklijst in het rapport.
  const f5 = [], sl = lees('data/soortenlijst.json').soorten, sp = lees('data/soorten.json'), spg = sp.soorten || sp;
  const heeft = n => sl[n] && sl[n].pagina && spg[sl[n].pagina];
  const od = lees('ontdek/data.json'), nbz = lees('data/nu-bijzonder.json');
  const genoemd = new Set();
  od.gebieden.forEach(g => { (g.soorten || []).forEach(n => genoemd.add(n)); Object.keys(g.kans || {}).forEach(n => genoemd.add(n)); (g.bijzonder || []).forEach(x => genoemd.add(x.naam || x)); });
  ['bijzonder', 'soorten'].forEach(k => (od.start[k] || []).forEach(x => genoemd.add(x.naam)));
  (nbz.soorten || []).forEach(x => genoemd.add(x.naam));
  const zonder = [...genoemd].filter(n => !heeft(n));
  if (zonder.length) console.log('WERKLIJST soortpagina maken (getoond, nog zonder pagina): ' + zonder.join(', '));
  const c4 = await b.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block', geolocation: { latitude: 52.381, longitude: 4.637 }, permissions: ['geolocation'] });
  await c4.route('https://nominatim.openstreetmap.org/**', r => r.fulfill({ json: { address: { suburb: 'Centrum', city: 'Haarlem' } } }));
  await c4.route('https://api.gbif.org/**', r => r.fulfill({ json: { facets: [{ counts: [{ name: '2493095', count: 80 }, { name: '2490719', count: 50 }] }] } }));
  const p4 = await c4.newPage();
  await p4.addInitScript(() => localStorage.removeItem('vogelapp.omgeving'));
  await p4.goto(BASE + '/#/daglijst'); await p4.waitForTimeout(1500); if (await p4.locator('[data-actie=plek]').count()) await p4.locator('[data-actie=plek]').click(); await p4.waitForTimeout(3000);
  const tekst4 = await p4.evaluate(() => document.body.innerText);
  ['Bladkoning', 'Merel'].forEach(n => { if (!tekst4.includes(n)) f5.push('daglijst laat ' + n + ' weg'); });
  await c4.close();
  UIT('Elke vogel getoond, ook zonder soortpagina (I13)', f5);
  // I14: bijzondere vogels op een gebiedspagina met recente meldingen hebben de blauwe waarnemingslink (Jidde 11 dec).
  const f6 = [], gmd = lees('data/gebied-meldingen.json').gebieden || {};
  const p6 = await (await b.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' })).newPage();
  await p6.goto(BASE + '/ontdek/'); await p6.waitForFunction(() => window.__pagina); await p6.waitForTimeout(2500);
  const ids6 = Object.keys(gmd).filter(i => gmd[i].some(x => x.n >= 2)).slice(0, 12);
  if (!ids6.length) f6.push('geen gebieden met recente meldingen in data/gebied-meldingen.json');
  for (const i of ids6) {
    await p6.evaluate(x => window.__pagina(x), i); await p6.waitForTimeout(500);
    const r6 = await p6.evaluate(() => [...document.querySelectorAll('#s-recent [data-soort]')].filter(e => /gezien in 30 dagen/.test(e.textContent)).map(e => [e.dataset.soort, !!e.querySelector('[data-waar]')]));
    r6.filter(([n, link]) => !link && gmd[i].some(x => x.naam === n)).forEach(([n]) => f6.push(i + ': ' + n + ' heeft meldingen maar geen waarnemingslink'));
  }
  UIT('Bijzondere vogels hebben een waarnemingslink (I14)', f6);
  // I15: de app bouwt bij openen het beginscherm maar één keer op, ook als je locatie bekend is (Jidde 12 en 13 dec: "lijkt twee keer te laden").
  const f7 = [];
  const c7 = await b.newContext({ viewport: { width: 390, height: 844 }, geolocation: { latitude: 52.381, longitude: 4.641 }, permissions: ['geolocation'] });
  await c7.addInitScript(() => { localStorage.setItem('vogelapp.ontdekplek', JSON.stringify({ lon: 4.64, lat: 52.38, t: Date.now() })); window.__renders = 0;
    document.addEventListener('DOMContentLoaded', () => { const h = document.getElementById('home'); if (h) new MutationObserver(m => { if (m.some(x => x.type === 'childList' && x.target === h)) window.__renders++; }).observe(h, { childList: true }); }); });
  const p7 = await c7.newPage();
  for (const r of [0, 1]) { await p7.goto(BASE + '/'); await p7.waitForTimeout(5000); const n = await p7.evaluate(() => window.__renders); if (n !== 1) f7.push('opening ' + (r + 1) + ': beginscherm ' + n + '× opgebouwd'); }
  UIT('Beginscherm bij openen maar één keer opgebouwd (I15)', f7);
  // I16: geen enkele pagina schuift zijwaarts op 390px, alleen sliders binnen de pagina (Jidde 13 dec).
  const f8 = [];
  const p8 = await (await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' })).newPage();
  const breed = async label => { const r = await p8.evaluate(() => { const W = document.documentElement.clientWidth, uit = [];
    if (Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) > W + 1) uit.push('document breder dan scherm');
    document.querySelectorAll('*').forEach(e => { const st = getComputedStyle(e); if (/(auto|scroll)/.test(st.overflowY) && /(auto|scroll)/.test(st.overflowX) && (e.scrollHeight > e.clientHeight + 1 || e.matches('#home,.blad,.svin,.artblad,.dl-blad')) && e.scrollWidth > e.clientWidth + 1) uit.push((e.id || e.className) + ' schuift ' + (e.scrollWidth - e.clientWidth) + 'px zijwaarts'); });
    return uit; }); r.forEach(x => f8.push(label + ': ' + x)); };
  await p8.goto(BASE + '/ontdek/'); await p8.waitForFunction(() => window.__pagina); await p8.waitForTimeout(2500); await breed('start');
  for (const g of ['n88', 'x2', 'n1a', 'n57a']) { await p8.evaluate(x => window.__pagina(x), g); await p8.waitForTimeout(900); await breed('gebied ' + g); }
  await p8.evaluate(() => typeof soortVel === 'function' && soortVel('Brilduiker', false)); await p8.waitForTimeout(900); await breed('soortkaart');
  await p8.goto(BASE + '/ontdek/'); await p8.waitForTimeout(2500); const mk = await p8.$('.mk2'); if (mk) { await mk.click(); await p8.waitForTimeout(700); await breed('artikel'); }
  for (const h of ['#/soort/brilduiker', '#/soort/grote-zilverreiger', '#/daglijst']) { await p8.goto(BASE + '/' + h); await p8.waitForTimeout(1800); await breed(h); }
  UIT('Geen pagina schuift zijwaarts (I16)', f8);
  // N6: terug/sluiten brengt je precies terug naar het scherm ervoor; er blijft geen kaartje, menu of paneel van de vorige stap openstaan (Jidde 14 dec).
  const f9 = [];
  const p9 = await (await b.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' })).newPage();
  const openNu = () => p9.evaluate(() => { const o = []; const c = (sel, naam) => document.querySelectorAll(sel).forEach(e => o.push(naam)); c('#gebkaart.open', 'gebiedskaartje'); c('#pag.open', 'gebiedspagina'); c('#sv.open', 'soortkaart'); c('.artvel.open:not([hidden])', 'artikel'); c('#rondom.open', 'om je heen'); return o.sort().join(',') || 'niets'; });
  const verwacht = async (stap, w) => { const n = await openNu(); if (n !== w) f9.push(stap + ': open is ' + n + ', verwacht ' + w); };
  await p9.goto(BASE + '/ontdek/'); await p9.waitForFunction(() => window.__pagina); await p9.waitForTimeout(2500);
  await p9.click('#hkaart'); await p9.waitForTimeout(1200);
  if (await p9.evaluate(() => !!window.__gebiedKaart)) {
    await p9.evaluate(() => window.__gebiedKaart('n88')); await p9.waitForTimeout(900); await verwacht('kaart > gebiedskaartje', 'gebiedskaartje');
    await p9.click('#gebkaart .gk2-open'); await p9.waitForTimeout(900);
    await p9.click('#terug'); await p9.waitForTimeout(800); await verwacht('kaartje > gebiedspagina > terug', 'niets');
  } else f9.push('gebiedskaartje niet te openen (window.__gebiedKaart ontbreekt)');
  await p9.evaluate(() => window.__pagina('n88')); await p9.waitForTimeout(900);
  await p9.click('#terug'); await p9.waitForTimeout(700); await verwacht('gebiedspagina > terug', 'niets');
  await p9.goto(BASE + '/ontdek/'); await p9.waitForTimeout(2500);
  const mk9 = await p9.$('.mk2'); if (mk9) { await mk9.click(); await p9.waitForTimeout(700); await verwacht('start > artikel', 'artikel');
    await p9.click('.artvel.open .artdicht'); await p9.waitForTimeout(700); await verwacht('artikel > sluiten', 'niets'); }
  UIT('Terug laat niets van de vorige stap openstaan (N6)', f9);
  // I18: foto's laden ook als het netwerk even hapert; nooit een lege foto die pas na verversen verschijnt (Jidde 14 dec).
  const f10 = [];
  const c10 = await b.newContext({ viewport: { width: 390, height: 844 } }); const p10 = await c10.newPage();
  await p10.goto(BASE + '/ontdek/'); await p10.waitForTimeout(2500); await p10.reload(); await p10.waitForTimeout(2000);
  if (!(await p10.evaluate(() => !!navigator.serviceWorker.controller))) f10.push('service worker niet actief');
  const keer = new Map(); await c10.route('**/fotos/*.jpg', r => { const u = r.request().url(); keer.set(u, (keer.get(u) || 0) + 1); if (keer.get(u) === 1) return r.abort('failed'); return r.continue(); });
  await p10.evaluate(() => caches.keys().then(k => Promise.all(k.map(x => caches.delete(x)))));
  await p10.reload(); await p10.waitForTimeout(5000);
  const zonder10 = [...keer].filter(([u, n]) => n < 2).length;
  if (!keer.size) f10.push('geen foto\'s opgehaald op het beginscherm');
  if (zonder10) f10.push(zonder10 + ' van ' + keer.size + ' foto\'s bleven leeg na één mislukte poging (geen tweede poging)');
  UIT('Foto\'s laden ook als het netwerk even hapert (I18)', f10);
  // I19: nooit een soort weglaten omdat er geen soortpagina is; zonder pagina opent een tijdelijke pagina "komt er snel aan" (Jidde 14 dec).
  const f11 = [];
  const p11 = await (await b.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' })).newPage();
  await p11.goto(BASE + '/#/soort/testvogel-zonder-pagina'); await p11.waitForTimeout(1500);
  if (!/#\/soort\/testvogel-zonder-pagina/.test(p11.url())) f11.push('soort zonder pagina stuurt door naar ' + p11.url());
  const t11 = await p11.evaluate(() => (document.querySelector('.soort-tijdelijk') || {}).innerText || '');
  if (!/komt er snel aan/i.test(t11)) f11.push('geen tijdelijke pagina "komt er snel aan" voor een soort zonder pagina');
  if (!/Testvogel zonder pagina/.test(t11)) f11.push('tijdelijke pagina noemt de soortnaam niet');
  await p11.goto(BASE + '/ontdek/'); await p11.waitForFunction(() => window.__pagina); await p11.waitForTimeout(2500);
  // elke soort uit een gebiedslijst of maandlijst met een soortpagina heeft een foto, anders valt hij weg uit kaartjes en blokken
  const zf = await p11.evaluate(() => { const D = window.__D; const n = new Set(); D.gebieden.forEach(g => { (g.soorten || []).forEach(x => n.add(x)); Object.keys(g.kans || {}).forEach(x => n.add(x)); }); return [...n].filter(x => !D.fotos[x]); });
  if (zf.length) f11.push(zf.length + ' gebiedssoorten zonder foto (vallen weg uit kaartjes): ' + zf.slice(0, 5).join(', '));
  await p11.evaluate(() => window.__soortVel('Testvogel zonder pagina', false)); await p11.waitForTimeout(1800);
  if (!/#\/soort\/testvogel-zonder-pagina/.test(p11.url())) f11.push('tik op soort zonder pagina in Ontdek opent de tijdelijke pagina niet (' + p11.url() + ')');
  UIT('Soorten zonder pagina blijven zichtbaar met tijdelijke pagina (I19)', f11);
  // I20: geen teksten die twijfel over de data uitstralen, zoals "nog weinig vogellijsten" of "rekenen we nog uit" (Jidde 14 dec).
  const f12 = [], TWIJFEL = /weinig (vogel)?lijsten|weinig gemeld|weinig gegevens|weinig data|nog uit\b|erop lijken|geschat|schatting|ongeveer berekend|niet zeker of/i;
  const p12 = await (await b.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' })).newPage();
  await p12.goto(BASE + '/ontdek/'); await p12.waitForFunction(() => window.__pagina); await p12.waitForTimeout(2500);
  const kijk12 = async w => { const t = await p12.evaluate(() => document.body.innerText); const m = t.match(TWIJFEL); if (m) f12.push(w + ': "' + t.slice(Math.max(0, m.index - 40), m.index + 60).replace(/\s+/g, ' ') + '"'); };
  await kijk12('start');
  for (const g of ['n3', 'n6', 'n19', 'n1', 'n72', 'n88']) { await p12.evaluate(x => window.__pagina(x), g); await p12.waitForTimeout(900); await kijk12('gebied ' + g); await p12.evaluate(() => document.getElementById('terug').click()); await p12.waitForTimeout(400); }
  await p12.click('#hkaart'); await p12.waitForTimeout(1200);
  if (await p12.evaluate(() => !!window.__gebiedKaart)) for (const g of ['n1', 'n72', 'n3']) { await p12.evaluate(x => window.__gebiedKaart(x), g); await p12.waitForTimeout(700); await kijk12('kaartje ' + g); }
  for (const h of ['#/daglijst', '#/herken', '#/soort/brilduiker']) { await p12.goto(BASE + '/' + h); await p12.waitForTimeout(1500); await kijk12(h); }
  UIT('Geen teksten die twijfel over de data uitstralen (I20)', f12);
  // I22 (bijgewerkt 18 dec: alleen met account): zonder account of zonder kijklijst nergens "nieuw" of "nog niet in jouw kijklijst"; met kijklijst blijven bolletje en "N nieuw" bij elkaar (Jidde 15 dec).
  const f13 = [];
  const c13 = await b.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block', geolocation: { latitude: 52.381, longitude: 4.636 }, permissions: ['geolocation'] });
  const p13 = await c13.newPage();
  await p13.goto(BASE + '/ontdek/'); await p13.waitForTimeout(3500);
  const t13 = await p13.evaluate(() => document.getElementById('home').innerText);
  const m13 = t13.match(/\d+\s*nieuwe?\b|nog niet in jouw (kijk|waarnemingen)lijst/i); if (m13) f13.push('zonder kijklijst staat er toch: "' + m13[0] + '"');
  await p13.evaluate(() => localStorage.setItem('vogelapp.levenslijst', JSON.stringify({ soorten: { Merel: '2020-01-01', Koolmees: '2020-01-01' } })));
  // Sinds 18 dec (Jidde): Nieuw alleen MET account. Import zonder account = nog steeds nergens nieuw.
  await p13.reload(); await p13.waitForTimeout(3500);
  if (await p13.locator('.nwster, .gk .nwt').count()) f13.push('Nieuw te zien zonder account (alleen een ingeladen lijst)');
  await p13.evaluate(() => localStorage.setItem('vogelapp.auth', JSON.stringify({ access_token: 'x', expires_at: Math.floor(Date.now() / 1000) + 3600, user: { id: 'test' } })));
  await p13.reload(); await p13.waitForTimeout(3500);
  const nw13 = await p13.evaluate(() => [...document.querySelectorAll('.gk .nwt')].map(e => e.getClientRects().length));
  if (!nw13.length) f13.push('met kijklijst geen "N nieuw" bij de gebieden');
  if (nw13.some(n => n > 1)) f13.push('bolletje en "N nieuw" vallen uit elkaar over twee regels');
  UIT('Nieuw alleen met account en kijklijst, netjes op één regel (I22)', f13);
  UIT('Bijzondere vogels hier is echt bijzonder (I8)', [...f1, ...errs.slice(0, 3).map(e => 'js-fout: ' + e)]);
  UIT('Daglijst en gebiedslijst: zelfde soortregel (O8)', f2);
  await b.close();
})();
