// K1 (Jidde 18 dec): de legenda van de gebiedenkaart toont alleen wat op dat zoomniveau echt op de kaart staat; landschap staat er nooit in.
const BASE = (process.env.BASE || 'http://localhost:8766').replace(/\/$/, '');
const CHROME = process.env.CHROME || '/usr/bin/google-chrome';
const NAAM = 'Legenda past bij wat op de kaart staat (K1)';
const UIT = f => console.log('RESULT ' + JSON.stringify({ naam: NAAM, fouten: f }));
const { chromium } = require('playwright-core');
(async () => {
  const b = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await (await b.newContext({ viewport: { width: 390, height: 844 } })).newPage(); p.setDefaultTimeout(15000);
  const f = [];
  try {
    await p.goto(BASE + '/ontdek/'); await p.waitForFunction(() => window.__kaart && window.__kaart.loaded(), null, { timeout: 20000 }); await p.waitForTimeout(800);
    for (const z of [6.5, 8.5, 9.2, 10, 11, 12, 13.5]) {
      await p.evaluate(z => { window.__kaart.jumpTo({ center: [4.62, 52.39], zoom: z }); }, z); await p.waitForTimeout(500);
      const r = await p.evaluate(() => {
        const k = window.__kaart, z = k.getZoom(), leg = document.getElementById('uitleg').textContent;
        const zichtbaar = id => { const l = k.getLayer(id); return !!l && z >= (l.minzoom || 0) && z < (l.maxzoom || 99); };
        const hutOp = zichtbaar('hut') && z >= 9 + 0.4 - 1e-6; // hutten zijn pas na het invagen echt te zien
        return { z, leg, hut: hutOp, park: zichtbaar('parkeer') };
      });
      const heeft = w => r.leg.includes(w);
      if (heeft('Kijkhut') !== r.hut) f.push(`zoom ${z}: legenda ${heeft('Kijkhut') ? 'toont' : 'mist'} kijkhut terwijl die ${r.hut ? 'wel' : 'niet'} op de kaart staat`);
      if (heeft('Parkeren') !== r.park) f.push(`zoom ${z}: legenda ${heeft('Parkeren') ? 'toont' : 'mist'} parkeren terwijl dat ${r.park ? 'wel' : 'niet'} op de kaart staat`);
      if (heeft('Landschap')) f.push(`zoom ${z}: landschap staat in de legenda`);
    }
  } catch (e) { f.push('test liep vast: ' + e.message.split('\n')[0]); }
  await b.close(); UIT(f);
})().catch(e => { UIT(['test liep vast: ' + e.message]); process.exit(0); });
