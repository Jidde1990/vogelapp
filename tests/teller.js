// M1 (meetplan roadmap, 17 dec): de teller meldt hooguit één keer per dag, zonder id, cookies of plek,
// telt een nieuwe maand opnieuw als actief, en vertraagt of breekt de app nooit (ook niet als de teller-server plat ligt).
const BASE = (process.env.BASE || 'http://localhost:8766').replace(/\/$/, '');
const CHROME = process.env.CHROME || '/usr/bin/google-chrome';
const UIT = (naam, fouten) => console.log('RESULT ' + JSON.stringify({ naam, fouten }));
const NAAM = 'Teller actieve gebruikers: 1x per dag, zonder id of cookies (M1)';
const { chromium } = require('playwright-core');
(async () => {
  const b = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox'] });
  const f = [];
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
  const meldingen = []; let plat = false;
  await ctx.route(/nominatim|gbif\.org|tiles\.openfreemap/, r => r.abort());
  await ctx.route(/lib\/teller-config\.js/, r => r.fulfill({ contentType: 'application/javascript', body: "window.ROEKOE_TELLER={url:'https://teller.voorbeeld',sleutel:'sb_publishable_test',test:true};" }));
  await ctx.route(/teller\.voorbeeld/, r => { const q = r.request(); meldingen.push({ url: q.url(), body: q.postData(), headers: q.headers() }); return plat ? r.abort() : r.fulfill({ status: 204, body: '' }); });
  const p = await ctx.newPage();
  const fouten = []; p.on('pageerror', e => fouten.push(e.message));
  const wacht = () => p.waitForTimeout(4500);
  // 1. eerste bezoek: één melding, nieuw = true
  await p.goto(BASE + '/ontdek/'); await wacht();
  if (meldingen.length !== 1) f.push(`eerste bezoek: ${meldingen.length} meldingen in plaats van 1`);
  const m = meldingen[0] && JSON.parse(meldingen[0].body || '{}');
  if (m && !(m.p_nieuw === true && m.p_eerste_maand === true && /^\d{4}-\d{2}$/.test(m.p_cohort))) f.push('eerste melding klopt niet: ' + JSON.stringify(m));
  if (m && Object.keys(m).sort().join() !== 'p_cohort,p_eerste_maand,p_nieuw,p_omgeving') f.push('melding bevat meer dan nodig: ' + Object.keys(m).join());
  if (meldingen[0] && meldingen[0].headers.cookie) f.push('melding stuurt cookies mee');
  // 2. dezelfde dag nog eens, en via een andere pagina: geen nieuwe melding
  await p.goto(BASE + '/#/daglijst'); await wacht(); await p.goto(BASE + '/ontdek/'); await wacht();
  if (meldingen.length !== 1) f.push(`zelfde dag: ${meldingen.length} meldingen in plaats van 1`);
  // 3. volgende maand: weer een melding, nu eerste_maand = true en nieuw = false
  await p.evaluate(() => { const t = JSON.parse(localStorage.getItem('roekoe.teller')); t.laatst = '2000-01-15'; localStorage.setItem('roekoe.teller', JSON.stringify(t)); });
  await p.goto(BASE + '/ontdek/'); await wacht();
  const m2 = meldingen[1] && JSON.parse(meldingen[1].body || '{}');
  if (!m2 || m2.p_nieuw !== false || m2.p_eerste_maand !== true) f.push('nieuwe maand niet goed geteld: ' + JSON.stringify(m2));
  // 4. teller-server plat: app werkt gewoon, en de volgende keer wordt opnieuw geprobeerd
  plat = true; await p.evaluate(() => { const t = JSON.parse(localStorage.getItem('roekoe.teller')); t.laatst = '2000-01-16'; localStorage.setItem('roekoe.teller', JSON.stringify(t)); });
  await p.goto(BASE + '/ontdek/'); await wacht();
  const t = await p.evaluate(() => localStorage.getItem('roekoe.teller'));
  if (t.includes(new Date().toISOString().slice(0, 7)) && !t.includes('2000-01-16')) f.push('mislukte melding werd toch als verstuurd opgeslagen');
  const zichtbaar = await p.locator('#appnav, .tabs').first().isVisible().catch(() => false);
  if (!zichtbaar) f.push('app niet bruikbaar toen de teller-server plat lag');
  // 5. opslag op de telefoon: alleen begin + laatst, geen cookies
  const opslag = JSON.parse(t); if (Object.keys(opslag).sort().join() !== 'begin,laatst') f.push('teller bewaart meer dan begin en laatst: ' + t);
  if ((await ctx.cookies()).length) f.push('er zijn cookies gezet');
  if (fouten.length) f.push('JS-fouten: ' + fouten.slice(0, 3).join(' | '));
  await b.close();
  UIT(NAAM, f);
})().catch(e => { UIT(NAAM, ['test liep vast: ' + e.message]); process.exit(0); });
