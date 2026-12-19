// G2 (Jidde 17 dec): vogelgroepen overal in dezelfde volgorde; watervogels bij elkaar en roofvogels achteraan:
// ... eenden en rallen, ganzen en zwanen, reigers en ooievaars, meeuwen en sterns, roofvogels, overige vogels.
const BASE = (process.env.BASE || 'http://localhost:8766').replace(/\/$/, '');
const CHROME = process.env.CHROME || '/usr/bin/google-chrome';
const NAAM = 'Volgorde vogelgroepen (G2)';
const UIT = f => console.log('RESULT ' + JSON.stringify({ naam: NAAM, fouten: f }));
const STAART = ['Eenden en rallen', 'Ganzen en zwanen', 'Reigers en ooievaars', 'Meeuwen en sterns', 'Roofvogels', 'Overige vogels'];
const { chromium } = require('playwright-core');
const klopt = (lijst, waar, f) => {
  const st = STAART.filter(g => lijst.includes(g)), i = st.map(g => lijst.indexOf(g));
  if (i.some((x, k) => k && x <= i[k - 1])) f.push(`${waar}: volgorde ${st.join(' > ')} klopt niet (${lijst.join(', ')})`);
  if (st.length && lijst.slice(lijst.indexOf(st[0])).some(g => !STAART.includes(g))) f.push(`${waar}: andere groep tussen de watervogels en roofvogels (${lijst.join(', ')})`);
};
(async () => {
  const f = [];
  const b = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await (await b.newContext({ viewport: { width: 390, height: 844 } })).newPage(); p.setDefaultTimeout(15000);
  try {
    const j = await (await p.request.get(BASE + '/data/groepen.json')).json();
    klopt(j.volgorde, 'data/groepen.json', f);
    await p.goto(BASE + '/ontdek/?g=n88'); await p.waitForTimeout(4000);
    await p.click('[data-ksort=groep]'); await p.waitForTimeout(800);
    const balk = await p.evaluate(() => [...document.querySelectorAll('.gbalk .gchip')].map(e => e.textContent.trim()).filter(t => t && t !== 'Alle'));
    if (balk.length < 4) f.push('gebiedspagina: groepenbalk niet gevonden'); else klopt(balk, 'gebiedspagina groepenbalk', f);
  } catch (e) { f.push('test liep vast: ' + e.message.split('\n')[0]); }
  await b.close(); UIT(f);
})().catch(e => { UIT(['test liep vast: ' + e.message]); process.exit(0); });
