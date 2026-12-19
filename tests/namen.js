// Z2 (Jidde 18 dec): geen verouderde of verkeerd gespelde vogelnamen uit GBIF in de app (zoeken, geluid, kansen).
// Bekende fouten staan hieronder; vind je er een nieuwe, zet hem in data/nederlandse_namen.json (wetenschappelijke naam -> juiste naam) en hier.
const BASE = (process.env.BASE || 'http://localhost:8766').replace(/\/$/, '');
const CHROME = process.env.CHROME || '/usr/bin/google-chrome';
const NAAM = 'Juiste Nederlandse vogelnamen (Z2)';
const UIT = f => console.log('RESULT ' + JSON.stringify({ naam: NAAM, fouten: f }));
const FOUT = { Holeduif: 'Holenduif', Tortelduif: 'Zomertortel', Visdiefje: 'Visdief', Paap: 'Paapje', Witgatje: 'Witgat', Huifduiker: 'Kuifduiker', Slangearend: 'Slangenarend',
  Baardmannetje: 'Baardman', 'Rose spreeuw': 'Roze spreeuw', 'Humes bladkoning': 'Humes boszanger', 'IJslandse strandloper': 'Kanoet', 'Bonte klaauwier': 'Roodkopklauwier',
  Rietreiger: 'Roerdomp', Rotsduif: 'Stadsduif', Kuifzaagbek: 'Kokardezaagbek' };
const { chromium } = require('playwright-core');
(async () => {
  const f = [];
  const b = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox'] });
  const p = await (await b.newContext({ viewport: { width: 390, height: 844 } })).newPage(); p.setDefaultTimeout(15000);
  try {
    for (const bestand of ['namen', 'geluid', 'kans-landelijk', 'nu-bijzonder', 'gebied-meldingen', 'kennemerduinen/meldingen']) {
      const r = await p.request.get(BASE + '/data/' + bestand + '.json'); if (!r.ok()) continue;
      const t = await r.text();
      for (const [fout, goed] of Object.entries(FOUT)) if (t.includes('"' + fout + '"')) f.push(`data/${bestand}.json bevat "${fout}" (moet "${goed}" zijn)`);
    }
    await p.goto(BASE + '/#/daglijst'); await p.waitForTimeout(2500);
    for (const q of ['duif', 'mees', 'klauwier', 'baard']) {
      await p.fill('#dagzoek', q); await p.waitForTimeout(500);
      const namen = await p.evaluate(() => [...document.querySelectorAll('.krij .kr1 b')].map(b => b.textContent));
      namen.filter(n => FOUT[n]).forEach(n => f.push(`daglijst zoeken "${q}": verkeerde naam "${n}"`));
      const dubbel = namen.filter((n, i) => namen.indexOf(n) !== i); if (dubbel.length) f.push(`daglijst zoeken "${q}": dubbel ${dubbel.join(', ')}`);
    }
  } catch (e) { f.push('test liep vast: ' + e.message.split('\n')[0]); }
  await b.close(); UIT(f);
})().catch(e => { UIT(['test liep vast: ' + e.message]); process.exit(0); });
