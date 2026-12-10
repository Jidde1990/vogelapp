const BASE = (process.env.BASE || 'http://localhost:8766').replace(/\/$/, '');
const ROOT = process.env.ROOT || require('path').resolve(__dirname, '..');
const CHROME = process.env.CHROME || '/usr/bin/google-chrome';
const UIT = (naam, fouten) => console.log('RESULT ' + JSON.stringify({ naam, fouten }));
const { chromium } = require('playwright-core');
const fs = require('fs');
const CHECK = (namen) => {
  const N = new Set(namen.map(n => n.toLowerCase()));
  const klik = el => el.closest('a[href],button,[data-soort],[role=button],[data-tik],label');
  const zicht = el => { const r = el.getBoundingClientRect(); const st = getComputedStyle(el); return r.width > 0 && r.height > 0 && st.visibility !== 'hidden'; };
  const fout = [];
  document.querySelectorAll('body *').forEach(el => {
    if (el.closest('#kaart,.maplibregl-map,script,style,option,input,.credits,details,.credit,.credits-regel,.infokaart')) return;
    if (el.closest('#home.weg,.pag:not(.open),.sv:not(.open)')) return;
    let tekst = '';
    if (el.tagName === 'IMG') tekst = el.alt; else if (el.children.length === 0 || [...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim())) tekst = [...el.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent).join('').trim();
    if (!tekst || !N.has(tekst.toLowerCase())) return;
    if (!zicht(el)) return;
    if (el.closest('h1') || el.closest('.soort-naam,.soort-held,.svheld,.held .onder')) return; // paginatitel zelf
    if (!klik(el)) fout.push(tekst + ' <' + el.tagName.toLowerCase() + '.' + el.className + '>');
  });
  return fout;
};
(async () => {
  const namen = [...new Set([...Object.keys(JSON.parse(fs.readFileSync(ROOT + '/ontdek/soorten.json'))), ...Object.values(JSON.parse(fs.readFileSync(ROOT + '/data/soorten.json'))).map(p => p.naam)])];
  const slugs = Object.keys(JSON.parse(fs.readFileSync(ROOT + '/data/soorten.json')));
  const b = await chromium.launch({ executablePath: CHROME, args:['--no-sandbox','--use-gl=swiftshader','--enable-unsafe-swiftshader'] });
  const p = await (await b.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  const res = {};
  const kijk = async (naam) => { const f = await p.evaluate(CHECK, namen); if (f.length) res[naam] = f; };
  await p.goto(BASE + '/#/vandaag'); await p.waitForTimeout(1500); await kijk('vandaag');
  await p.goto(BASE + '/#/daglijst'); await p.waitForTimeout(800); await kijk('daglijst');
  for (const s of slugs) { await p.goto(BASE + '/#/soort/' + s); await p.waitForTimeout(150); await kijk('soort/' + s); }
  await p.goto(BASE + '/ontdek/'); await p.waitForTimeout(3000); await kijk('ontdek-home');
  const ids = JSON.parse(fs.readFileSync(ROOT + '/ontdek/data.json')).gebieden.map(g => g.id);
  await p.evaluate(() => document.getElementById('home').classList.add('weg'));
  await p.waitForFunction(() => window.__pagina, null, { timeout: 20000 }).catch(() => console.log('geen __pagina'));
  for (const id of ids) { await p.evaluate(i => window.__pagina(i), id); await p.waitForTimeout(120); await kijk('gebied/' + id); }
  const totaal = Object.values(res).flat().length;
  console.log('paginas met niet-klikbare namen:', Object.keys(res).length, 'totaal', totaal);
  console.log(JSON.stringify(res, null, 0).slice(0, 3000));
  UIT('Elke vogelnaam en foto klikbaar (N1)', [...Object.entries(res).map(([k, v]) => k + ': ' + v.join(', ')), ...errs.slice(0, 5).map(e => 'js-fout: ' + e)]);
  await b.close();
})();
