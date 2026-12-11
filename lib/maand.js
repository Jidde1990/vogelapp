// Kansen en soortenlijsten per maand (Jidde 11 dec): de app kiest de data van de huidige maand.
// Bestanden: data/maand/1.json .. 12.json (GBIF: eBird-lijsten >=10 soorten en Waarneming, 2016-2025).
// Testen met een andere maand: ?maand=3 in het adres (blijft bewaard tot je ?maand=nu gebruikt).
const Maand = (() => {
  const NAMEN = ['januari', 'februari', 'maart', 'april', 'mei', 'juni', 'juli', 'augustus', 'september', 'oktober', 'november', 'december'];
  function nu() {
    try {
      const q = new URLSearchParams(location.search).get('maand');
      if (q === 'nu') sessionStorage.removeItem('vogelapp.maand');
      else if (q && +q >= 1 && +q <= 12) sessionStorage.setItem('vogelapp.maand', String(+q));
      const s = +sessionStorage.getItem('vogelapp.maand');
      if (s >= 1 && s <= 12) return s;
    } catch (e) {}
    return new Date().getMonth() + 1;
  }
  const M = { nr: nu(), data: null };
  M.naam = NAMEN[M.nr - 1];
  M.index = M.nr - 1; // 0-11, zoals Date.getMonth()
  // Laadt data/maand/<nr>.json; pad = map waar data/ in staat ('' of '../'). Geeft null als het er niet is.
  // Ook data/maand/aantallen.json: aantal vogelsoorten per maand per gebied (12 getallen, jan..dec) voor de maandgrafiek.
  const json = u => fetch(u).then(r => r.ok ? r.json() : null).catch(() => null);
  M.laad = pad => M._p || (M._p = Promise.all([json(`${pad}data/maand/${M.nr}.json`), json(`${pad}data/maand/aantallen.json`)])
    .then(([d, a]) => { M.aantallen = (a && a.gebieden) || null; return (M.data = d); }));
  // Zet soorten, kans en aantallen van deze maand in de gebieden (zelfde velden als data.json).
  M.zet = gebieden => {
    if (M.aantallen && gebieden) gebieden.forEach(g => { if (M.aantallen[g.id]) g.ns_m = M.aantallen[g.id]; });
    const d = M.data; if (!d || !gebieden) return gebieden;
    gebieden.forEach(g => {
      const x = d.gebieden[g.id]; if (!x) return;
      g.soorten = x.soorten || [];
      g.ns = g.soorten.length;
      g.nw = g.soorten.length;
      if (x.kans) { g.kans = x.kans; g.lijsten = x.lijsten; g.kansbron = x.kansbron; }
      else { delete g.kans; delete g.kansbron; g.lijsten = x.lijsten || 0; }
    });
    return gebieden;
  };
  // Tekst voor 'deze maand': met maanddata altijd de echte maand, anders de oude decemberdata.
  M.actief = () => !!M.data;
  M.welke = () => (M.data ? M.naam : 'december');
  return M;
})();
