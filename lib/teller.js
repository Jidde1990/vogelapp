// Teller actieve gebruikers zonder cookies en zonder persoonsgegevens (meetplan roadmap, regel M1).
// Hooguit één melding per dag per telefoon. De melding bevat geen id, geen plek en geen tijd: alleen
//   nieuw          - eerste bezoek ooit op deze telefoon
//   eerste_maand   - eerste bezoek deze kalendermaand (zo tellen we actieve gebruikers per maand)
//   cohort         - de maand van het eerste bezoek (jjjj-mm), voor terugkeer: komen nieuwe gebruikers de maand erna terug?
//   omgeving       - live of test
// Op de telefoon blijft alleen { begin: 'jjjj-mm', laatst: 'jjjj-mm-dd' } in localStorage (roekoe.teller).
(() => {
  const C = window.ROEKOE_TELLER || {};
  if (!C.url || !C.sleutel) return;
  if (!C.test && navigator.webdriver) return; // automatische tests tellen niet mee (behalve tests/teller.js)
  if (!C.test && /^(localhost|127\.|\[::1\])/.test(location.hostname)) return;
  const nu = new Date(), p2 = (n) => String(n).padStart(2, '0');
  const dag = `${nu.getFullYear()}-${p2(nu.getMonth() + 1)}-${p2(nu.getDate())}`, maand = dag.slice(0, 7);
  let t = {}; try { t = JSON.parse(localStorage.getItem('roekoe.teller') || '{}'); } catch (e) {}
  if (t.laatst === dag) return;
  const melding = {
    nieuw: !t.begin,
    eerste_maand: !t.laatst || t.laatst.slice(0, 7) !== maand,
    cohort: t.begin || maand,
    omgeving: /\/test[^/]*\//.test(location.pathname) ? 'test' : 'live'
  };
  const verstuur = () => fetch(C.url.replace(/\/$/, '') + '/rest/v1/rpc/tel', {
    method: 'POST', keepalive: true, credentials: 'omit', referrerPolicy: 'no-referrer',
    headers: { 'Content-Type': 'application/json', apikey: C.sleutel },
    body: JSON.stringify({ p_nieuw: melding.nieuw, p_eerste_maand: melding.eerste_maand, p_cohort: melding.cohort, p_omgeving: melding.omgeving })
  }).then(r => { if (r.ok) localStorage.setItem('roekoe.teller', JSON.stringify({ begin: melding.cohort, laatst: dag })); }).catch(() => {});
  // pas tellen als de app rustig staat, zodat het nooit het openen vertraagt
  (window.requestIdleCallback || ((f) => setTimeout(f, 3000)))(verstuur, { timeout: 8000 });
})();
