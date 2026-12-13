// Soortpagina: "Waar is hij nu gezien?" (wens Jidde 13 dec 2026)
// Kaartje in dezelfde stijl als het startkaartje op de beginpagina (Jidde 13 dec): vaste ondergrond
// (ontdek/kaart/start-basis.png) met een stip per vogelgebied; hoe vaker gezien, hoe groter en donkerder.
// Data: data/soort-gebieden.json (elke nacht, scripts/soort_gebieden.py). Alleen per gebied, nooit plekken;
// gevoelige soorten krijgen geen kaart. Gebiedsnamen en punten uit ontdek/data.json (laadGebieden in app.js).
const Soortkaart = (() => {
  const KLEUREN = ['#D4E9BE', '#A9D08A', '#7DB262', '#548F49', '#2E6A38']; // zelfde groen als de stippen op de beginpagina
  const HB = [3.36, 50.917706, 7.2, 53.580433], W = 714, H = 809; // grenzen en maat van start-basis.png
  const my = la => Math.log(Math.tan(Math.PI / 4 + la * Math.PI / 360));
  const X = lo => (lo - HB[0]) / (HB[2] - HB[0]) * W, Y = la => (my(HB[3]) - my(la)) / (my(HB[3]) - my(HB[1])) * H;
  let data = null;
  const esc = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
  const MND = ['jan', 'feb', 'mrt', 'apr', 'mei', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dec'];
  const datum = s => { const [, m, d] = s.split('-'); return (+d) + ' ' + MND[+m - 1]; };
  const laadData = () => data ? Promise.resolve(data) : fetch('data/soort-gebieden.json').then(r => r.ok ? r.json() : null).catch(() => null).then(j => (data = j));
  const pijl = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg>';
  const href = id => 'ontdek/?g=' + encodeURIComponent(id);

  // Kans-tegel bovenaan verwijst naar dit kaartje (wens Jidde 13 dec), alleen als het kaartje er echt staat.
  function naarKaart(sec) {
    const t = document.querySelector('[data-kanstegel]'); if (!t || t.classList.contains('sk-naar')) return;
    t.classList.add('sk-naar'); t.setAttribute('role', 'button'); t.tabIndex = 0;
    t.setAttribute('aria-label', t.textContent.trim() + '. Bekijk waar hij nu gezien is');
    const ga = () => sec.scrollIntoView({ behavior: 'smooth', block: 'start' });
    t.addEventListener('click', ga);
    t.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); ga(); } });
  }

  async function vul() {
    const sec = document.querySelector('[data-soortkaart]'); if (!sec) return;
    const naam = sec.dataset.soortkaart, tekst = sec.querySelector('.sk-tekst');
    if (((D.gevoelig || {}).soorten || []).includes(naam)) { tekst.textContent = 'Deze soort is gevoelig voor verstoring. Daarom laten we niet zien waar hij nu zit.'; return; }
    const [d, geb] = await Promise.all([laadData(), laadGebieden()]);
    if (!sec.isConnected) return;
    if (!d) { sec.hidden = true; return; }
    const perId = Object.fromEntries(geb.map(g => [g.id, g]));
    const lijst = (d.soorten[naam] || []).filter(([id]) => perId[id] && perId[id].punt).map(([id, n]) => ({ g: perId[id], n }));
        if (!lijst.length) { tekst.textContent = 'De laatste 30 dagen is hij niet gezien in de vogelgebieden van de app.'; return; }
    tekst.textContent = 'De vogelgebieden waar hij de laatste 30 dagen het vaakst is gezien.';
    const max = lijst[0].n, fr = n => n / max; // vanaf nul, zodat een gebied met de helft ook half zo groot oogt
    const stip = x => { const f = fr(x.n), r = 4 + 13 * Math.pow(f, 0.75), k = KLEUREN[Math.min(4, Math.floor(f * 5))];
      return `<a href="${href(x.g.id)}" aria-label="${esc(x.g.naam)}: ${x.n} keer gezien"><title>${esc(x.g.naam)}: ${x.n}× gezien</title><circle cx="${X(x.g.punt[0]).toFixed(1)}" cy="${Y(x.g.punt[1]).toFixed(1)}" r="${r.toFixed(1)}" fill="${k}" stroke="#fff" stroke-width="2.5"/></a>`; };
    const vak = sec.querySelector('.sk-kaart');
    vak.innerHTML = `<svg class="sk-dots" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid slice"><defs><filter id="sksch" x="-50%" y="-50%" width="200%" height="200%"><feDropShadow dx="0" dy="2" stdDeviation="2.2" flood-color="#1F4A30" flood-opacity=".28"/></filter></defs><g filter="url(#sksch)">${lijst.slice().reverse().map(stip).join('')}</g></svg>
      <span class="sk-leg"><b>Hoe vaak hij gezien is, per gebied</b><span class="sk-legrij"><small>1×</small><span class="sk-maat">${[3, 5, 7.5].map((r, i) => `<i style="width:${r * 2}px;height:${r * 2}px;background:${KLEUREN[i * 2]}"></i>`).join('')}</span><small>${max}×</small></span></span>`;
    vak.hidden = false;
    sec.querySelector('.sk-lijst').innerHTML = lijst.slice(0, 5).map((x, i) =>
      `<a class="sk-rij" href="${href(x.g.id)}"><span class="sk-nr">${i + 1}</span><span class="sk-naam">${esc(x.g.naam)}</span><span class="sk-n">${x.n}× gezien</span>${pijl}</a>`).join('');
    naarKaart(sec);
    sec.querySelector('.sk-bron').textContent = 'Meldingen op Waarneming.nl (via GBIF), alleen per gebied. Tik op een stip of naam voor de gebiedspagina.';
  }
  return { vul };
})();
