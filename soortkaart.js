// Soortpagina: "Waar is de <soort> veel gezien?" (wens Jidde 13 dec 2026)
// Kaartje in dezelfde stijl als het startkaartje op de beginpagina (Jidde 13 dec): vaste ondergrond
// (ontdek/kaart/start-basis.png) met een stip per vogelgebied; hoe vaker gezien, hoe groter en donkerder.
// Tik op het kaartje = grote kaart waarin je kunt inzoomen (MapLibre, tegels OpenFreeMap), met de gebieden en,
// voor de top 5, de losse meldingen (afgerond op ~100 m). Tik op "N× gezien" = grote kaart ingezoomd op dat gebied.
// Data: data/soort-gebieden.json en data/soort-punten/<slug>.json (elke nacht, scripts/soort_gebieden.py).
// Gevoelige soorten krijgen geen kaart. Gebiedsnamen, punten en vormen uit ontdek/data.json (laadGebieden in app.js).
const Soortkaart = (() => {
  const KLEUREN = ['#D4E9BE', '#A9D08A', '#7DB262', '#548F49', '#2E6A38']; // zelfde groen als de stippen op de beginpagina
  const HB = [3.36, 50.917706, 7.2, 53.580433], W = 714, H = 809; // grenzen en maat van start-basis.png
  const my = la => Math.log(Math.tan(Math.PI / 4 + la * Math.PI / 360));
  const X = lo => (lo - HB[0]) / (HB[2] - HB[0]) * W, Y = la => (my(HB[3]) - my(la)) / (my(HB[3]) - my(HB[1])) * H;
  let data = null;
  const punten = {};
  const esc = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
  const MND = ['jan', 'feb', 'mrt', 'apr', 'mei', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dec'];
  const dag = s => { const [m, d] = String(s).split('-'); return m && d ? (+d) + ' ' + MND[+m - 1] : ''; };
  const laadData = () => data ? Promise.resolve(data) : fetch('data/soort-gebieden.json').then(r => r.ok ? r.json() : null).catch(() => null).then(j => (data = j));
  const laadPunten = slug => punten[slug] !== undefined ? Promise.resolve(punten[slug]) :
    fetch('data/soort-punten/' + encodeURIComponent(slug) + '.json').then(r => r.ok ? r.json() : null).catch(() => null).then(j => (punten[slug] = j));
  const pijl = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg>';
  const speld = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s-6.5-6.2-6.5-11a6.5 6.5 0 0 1 13 0c0 4.8-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.3"/></svg>';
  const vergroot = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 4h6v6M10 20H4v-6M20 4l-6.5 6.5M4 20l6.5-6.5"/></svg>';
  const kruis = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';
  const meldPunten = p => p ? (p.punten || Object.values(p.gebieden || {}).flat()) : [];
  const href = id => 'ontdek/?g=' + encodeURIComponent(id) + '&terug=1';
  const kleur = f => KLEUREN[Math.min(4, Math.floor(f * 5))];
  const straal = f => 4 + 13 * Math.pow(f, 0.75);
  let huidig = null; // { naam, slug, lijst, max }

  // Kans-tegel bovenaan verwijst naar dit kaartje (wens Jidde 13 dec), alleen als het kaartje er echt staat.
  function naarKaart(sec) {
    const t = document.querySelector('[data-kanstegel]'); if (!t || t.classList.contains('sk-naar')) return;
    t.classList.add('sk-naar'); t.setAttribute('role', 'button'); t.tabIndex = 0;
    t.setAttribute('aria-label', t.textContent.trim() + '. Bekijk waar hij veel gezien is');
    t.insertAdjacentHTML('beforeend', `<span class="sk-naarknop">${speld}Waar te zien<svg class="sk-omlaag" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg></span>`);
    const ga = () => sec.scrollIntoView({ behavior: 'smooth', block: 'start' });
    t.addEventListener('click', ga);
    t.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); ga(); } });
  }

  async function vul() {
    const sec = document.querySelector('[data-soortkaart]'); if (!sec) return;
    const naam = sec.dataset.soortkaart, slug = sec.dataset.slug, tekst = sec.querySelector('.sk-tekst');
    if (((D.gevoelig || {}).soorten || []).includes(naam)) { tekst.textContent = 'Deze soort is gevoelig voor verstoring. Daarom laten we niet zien waar hij nu zit.'; return; }
    const [d, geb, pt] = await Promise.all([laadData(), laadGebieden(), slug ? laadPunten(slug) : null]);
    if (!sec.isConnected) return;
    if (!d) { sec.hidden = true; return; }
    const perId = Object.fromEntries(geb.map(g => [g.id, g]));
    // gebieden én drukke plekken buiten de gebieden samen in één top (Jidde 16 dec: steppekiekendief zat vooral bij Zeewolde)
    // bij elke plek buiten de gebieden het dichtstbijzijnde vogelgebied (max 15 km), zodat je er vanaf de kaart heen kunt (Jidde 18 dec)
    const km = (a, b) => { const r = Math.PI / 180, dx = (a[0] - b[0]) * Math.cos((a[1] + b[1]) / 2 * r) * 111.32, dy = (a[1] - b[1]) * 110.57; return Math.hypot(dx, dy); };
    const dichtbij = pt => { let best = null; for (const g of geb) if (g.punt) { const k = km(pt, g.punt); if (!best || k < best.k) best = { g, k }; } return best && best.k <= 15 ? best : null; };
    const plekken = ((d.buiten || {})[naam] || []).map(([x, y, n, pl], i) => ({ g: { id: 'b' + i, naam: pl ? 'Bij ' + pl : 'Buiten de vogelgebieden', punt: [x, y], vorm: [] }, n, buiten: true, buur: dichtbij([x, y]) }));
    const lijst = (d.soorten[naam] || []).filter(([id]) => perId[id] && perId[id].punt).map(([id, n]) => ({ g: perId[id], n }))
      .concat(plekken).sort((a, b) => b.n - a.n);
    if (!lijst.length) { tekst.textContent = 'De laatste 30 dagen is hij niet gezien in Nederland.'; return; }
    const metPlek = lijst.slice(0, 5).some(x => x.buiten), wat = metPlek ? 'plekken' : 'gebieden';
    tekst.textContent = metPlek ? 'De plekken waar hij de laatste 30 dagen het vaakst is gezien.' : 'De vogelgebieden waar hij de laatste 30 dagen het vaakst is gezien.';
    const max = lijst[0].n, fr = n => n / max; // vanaf nul, zodat een gebied met de helft ook half zo groot oogt
    huidig = { naam, slug, lijst, max, wat };
    const stip = x => { const f = fr(x.n);
      return `<circle cx="${X(x.g.punt[0]).toFixed(1)}" cy="${Y(x.g.punt[1]).toFixed(1)}" r="${straal(f).toFixed(1)}" fill="${kleur(f)}" stroke="#fff" stroke-width="2.5"/>`; };
    const vak = sec.querySelector('.sk-kaart');
    vak.innerHTML = `<svg class="sk-dots" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><defs><filter id="sksch" x="-50%" y="-50%" width="200%" height="200%"><feDropShadow dx="0" dy="2" stdDeviation="2.2" flood-color="#1F4A30" flood-opacity=".28"/></filter></defs><g class="sk-oranje">${meldPunten(pt).map(([x, y]) => `<circle cx="${X(x).toFixed(1)}" cy="${Y(y).toFixed(1)}" r="5"/>`).join('')}</g><g filter="url(#sksch)">${lijst.slice(0, 5).reverse().map(stip).join('')}</g></svg>
      <span class="sk-groter">${vergroot}Inzoomen</span>
      <span class="sk-leg">${meldPunten(pt).length ? '<span class="sk-legmeld"><i></i>Waarnemingen, laatste 30 dagen</span>' : ''}<span class="sk-legmeld sk-leggroen"><i></i>Top 5 ${wat}, meest gezien</span></span>`;
    vak.hidden = false;
    vak.setAttribute('role', 'button'); vak.tabIndex = 0; vak.setAttribute('aria-label', 'Open de kaart om in te zoomen');
    vak.onclick = () => open();
    vak.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } };
    const lijstEl = sec.querySelector('.sk-lijst');
    lijstEl.innerHTML = `<p class="sk-top">Top 5 ${wat}</p>` + lijst.slice(0, 5).map((x, i) =>
      `<button class="sk-rij" data-gid="${esc(x.g.id)}" aria-label="${esc(x.g.naam)}: ${x.n}× gezien, bekijk op de kaart"><span class="sk-nr">${i + 1}</span><span class="sk-naam">${esc(x.g.naam)}${x.buiten ? '<small>buiten de vogelgebieden</small>' : ''}</span><span class="sk-n">${speld}${x.n}× gezien</span></button>`).join('');
    lijstEl.onclick = e => { const b = e.target.closest('.sk-rij'); if (b) open(b.dataset.gid); }; // hele regel klikbaar, overal hetzelfde: kaart met het gebied (Jidde 18 dec)
    naarKaart(sec);
    sec.querySelector('.sk-bron').textContent = 'Meldingen op Waarneming.nl (via GBIF). Tik op de kaart om in te zoomen en alle meldingen in Nederland te zien, op een gebied voor de gebiedspagina of op het aantal voor de meldingen in dat gebied.';
  }

  // ---------- Grote kaart ----------
  let ml = null, kaart = null, laag = null;
  const laadMapLibre = () => ml || (ml = new Promise((ok, nee) => {
    if (window.maplibregl) return ok();
    const css = document.createElement('link'); css.rel = 'stylesheet'; css.href = 'lib/maplibre/maplibre-gl.css'; document.head.appendChild(css);
    const s = document.createElement('script'); s.src = 'lib/maplibre/maplibre-gl.js'; s.onload = ok; s.onerror = () => { ml = null; nee(); }; document.head.appendChild(s);
  }));

  // Zelfde ondergrond en plaatsnamen als de kaart op de beginpagina (Jidde 14 dec): soortkaart-basis.json = BASISLAGEN uit ontdek/index.html
  let basis = null, plaatsen = null;
  const laadBasis = () => basis && plaatsen ? Promise.resolve() : Promise.all([
    fetch('soortkaart-basis.json').then(r => r.json()), fetch('ontdek/plaatsen.json').then(r => r.json()).catch(() => [])
  ]).then(([b, pl]) => { basis = b; plaatsen = pl; });

  function bboxVan(g) {
    const pts = (g.vorm && g.vorm.length ? g.vorm.flat() : [g.punt]);
    const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
    return [[Math.min(...xs), Math.min(...ys)], [Math.max(...xs), Math.max(...ys)]];
  }

  async function open(gid) {
    if (!huidig) return;
    const h = huidig;
    if (!laag) {
      laag = document.createElement('div'); laag.className = 'sk-groot'; laag.hidden = true;
      laag.innerHTML = `<div class="sk-gkaart"></div><button class="sk-dicht" aria-label="Sluit de kaart">${kruis}</button><div class="sk-gkop"></div><div class="sk-gleg"></div><div class="sk-gkaartje" hidden></div>`;
      document.body.appendChild(laag);
      // Sluiten: alleen een stap terug als de kaart zelf een stap in de geschiedenis heeft; anders gewoon dicht (regel N7, Jidde 18 dec: terug sprong eindeloos heen en weer)
      laag.querySelector('.sk-dicht').onclick = () => (history.state && history.state.skKaart) ? history.back() : sluit();
      window.addEventListener('popstate', () => { if (!laag.hidden) sluit(); });
    }
    laag.querySelector('.sk-gkop').innerHTML = `<b>${esc(h.naam)}</b><span>laatste 30 dagen</span>`;
    laag.querySelector('.sk-gkaartje').hidden = true; laag.querySelector('.sk-gleg').hidden = false;
    laag.hidden = false; requestAnimationFrame(() => laag.classList.add('open'));
    document.documentElement.classList.add('sk-vast');
    history.pushState({ skKaart: 1 }, '', location.href);
    try { await laadMapLibre(); } catch (e) { laag.querySelector('.sk-gkaart').innerHTML = '<p class="sk-fout">De kaart kon niet laden. Controleer je internet.</p>'; return; }
    const [p] = await Promise.all([h.slug ? laadPunten(h.slug) : null, laadBasis()]);
    if (laag.hidden) return;
    teken(h, p, gid);
  }

  function sluitMeteen() { if (!laag) return; laag.classList.remove('open'); document.documentElement.classList.remove('sk-vast'); laag.hidden = true; }
  // iPhone bewaart de pagina zoals je hem verliet: kom je terug zonder kaart-stap, dan is de kaart dicht
  window.addEventListener('pageshow', e => { if (e.persisted && laag && !laag.hidden && !(history.state && history.state.skKaart)) sluitMeteen(); });

  function sluit() {
    laag.classList.remove('open'); document.documentElement.classList.remove('sk-vast');
    setTimeout(() => { if (!laag.classList.contains('open')) laag.hidden = true; }, 250);
  }


  function teken(h, p, gid) {
    const doel = laag.querySelector('.sk-gkaart');
    if (kaart) { kaart.remove(); kaart = null; }
    doel.innerHTML = '';
    const g0 = gid && h.lijst.find(x => x.g.id === gid);
    kaart = new maplibregl.Map({
      container: doel, style: { version: 8, glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf', sources: { omt: { type: 'vector', url: 'https://tiles.openfreemap.org/planet' } }, layers: basis },
      attributionControl: { compact: true },
      bounds: g0 ? bboxVan(g0.g) : [[3.35, 50.75], [7.22, 53.55]], fitBoundsOptions: { padding: g0 ? { top: 80, bottom: 130, left: 30, right: 30 } : { top: 80, bottom: 90, left: 30, right: 30 }, maxZoom: 11 },
      dragRotate: false, pitchWithRotate: false, touchPitch: false
    });
    kaart.touchZoomRotate.disableRotation();
    typeof herstelTegels === 'function' && herstelTegels(kaart);
    kaart.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'bottom-right');
    const gebieden = { type: 'FeatureCollection', features: [] }, stippen = { type: 'FeatureCollection', features: [] }, meld = { type: 'FeatureCollection', features: [] };
    h.lijst.slice(0, 5).forEach(x => { // alleen de top 5, net als het kleine kaartje (Jidde 15 dec)
      const f = x.n / h.max, nr = h.lijst.indexOf(x) + 1;
      const eig = { id: x.g.id, naam: x.g.naam, label: nr <= 5 ? nr + '. ' + x.g.naam : x.g.naam, top: nr <= 5 ? 1 : 0, n: x.n, r: straal(f), k: kleur(f) };
      stippen.features.push({ type: 'Feature', properties: eig, geometry: { type: 'Point', coordinates: x.g.punt } });
      if (x.g.vorm && x.g.vorm.length) gebieden.features.push({ type: 'Feature', properties: eig, geometry: { type: 'Polygon', coordinates: x.g.vorm.map(r => r[0][0] === r[r.length - 1][0] && r[0][1] === r[r.length - 1][1] ? r : [...r, r[0]]) } });
    });
    const alle = p && p.punten ? p.punten : Object.values((p && p.gebieden) || {}).flat(); // oud formaat: alleen top 5 gebieden
    alle.forEach(([x, y, d]) => meld.features.push({ type: 'Feature', properties: { d }, geometry: { type: 'Point', coordinates: [x, y] } }));
    window.__skStippen = stippen.features.length; // voor de controle: grote kaart toont evenveel gebieden als het kleine kaartje
    const metMeld = meld.features.length > 0;
    laag.querySelector('.sk-gleg').innerHTML = `<span><i class="sk-lgeb"></i>Top 5 ${h.wat}, meest gezien</span>${metMeld ? `<span><i class="sk-lmeld"></i>${p && p.vanaf ? `Waarnemingen sinds ${esc(dag(p.vanaf.slice(5)))} (de nieuwste)` : 'Waarnemingen in de laatste 30 dagen'}</span>` : ''}`;
    kaart.on('load', () => {
      kaart.addSource('plaatsen', { type: 'geojson', data: { type: 'FeatureCollection', features: plaatsen.map(q => ({ type: 'Feature', properties: { n: q[0], i: q[3] }, geometry: { type: 'Point', coordinates: [q[1], q[2]] } })) } });
      // plaatsnamen klein en grijs, ónder de stippen en gebiedsnamen; steden eerst, dorpen pas verder ingezoomd (zoals op de beginpagina)
      kaart.addLayer({ id: 'plaats', type: 'symbol', source: 'plaatsen', filter: ['>=', ['get', 'i'], ['step', ['zoom'], 100000, 8, 40000, 9, 15000, 10, 5000, 11, 1500, 12, 0]], layout: {
        'text-field': ['get', 'n'], 'text-font': ['Noto Sans Regular'], 'text-size': ['case', ['>=', ['get', 'i'], 50000], 11.5, 10.5], 'text-letter-spacing': 0.02,
        'text-padding': 3, 'symbol-sort-key': ['-', 0, ['get', 'i']] },
        paint: { 'text-color': ['case', ['>=', ['get', 'i'], 50000], '#767A8C', '#8A8E9E'], 'text-halo-color': 'rgba(255,255,255,.9)', 'text-halo-width': 1.2 } });
      kaart.addSource('geb', { type: 'geojson', data: gebieden });
      kaart.addSource('stip', { type: 'geojson', data: stippen });
      kaart.addSource('meld', { type: 'geojson', data: meld });
      kaart.addLayer({ id: 'geb-vlak', type: 'fill', source: 'geb', minzoom: 8, paint: { 'fill-color': ['get', 'k'], 'fill-opacity': ['interpolate', ['linear'], ['zoom'], 8, 0, 9, 0.22] } });
      kaart.addLayer({ id: 'geb-rand', type: 'line', source: 'geb', minzoom: 8, paint: { 'line-color': '#2E6A38', 'line-width': 1.5, 'line-opacity': ['interpolate', ['linear'], ['zoom'], 8, 0, 9, 0.7] } });
      kaart.addLayer({ id: 'meld', type: 'circle', source: 'meld', paint: {
        'circle-radius': ['interpolate', ['linear'], ['zoom'], 6, 3.2, 9, 5, 14, 8], 'circle-color': '#F08A3C', 'circle-stroke-color': '#fff', 'circle-stroke-width': ['interpolate', ['linear'], ['zoom'], 6, 1, 9, 1.5],
        'circle-opacity': 0.9 } });
      kaart.addLayer({ id: 'stip', type: 'circle', source: 'stip', maxzoom: 10.5, paint: {
        'circle-radius': ['interpolate', ['linear'], ['zoom'], 6, ['*', ['get', 'r'], 0.75], 9, ['*', ['get', 'r'], 1.1]], 'circle-color': ['get', 'k'],
        'circle-stroke-color': '#fff', 'circle-stroke-width': 2, 'circle-opacity': ['interpolate', ['linear'], ['zoom'], 9.5, 1, 10.5, 0], 'circle-stroke-opacity': ['interpolate', ['linear'], ['zoom'], 9.5, 1, 10.5, 0] } });
      // gebiedsnamen zoals op de beginpagina: rechts naast de stip, donkerblauw vet, vanaf zoom 8,2; top 5 met nummer
      kaart.addLayer({ id: 'naam', type: 'symbol', source: 'stip', minzoom: 8.2, layout: {
        'text-field': ['get', 'label'], 'text-font': ['Noto Sans Bold'], 'text-size': ['interpolate', ['linear'], ['zoom'], 8.2, 11, 12, 12.5],
        'text-anchor': 'left', 'text-justify': 'left', 'text-radial-offset': ['+', 0.3, ['/', ['get', 'r'], 11]], 'text-max-width': 11, 'text-line-height': 1.1,
        'text-padding': 3, 'symbol-sort-key': ['-', 0, ['get', 'n']] },
        paint: { 'text-color': '#2E3252', 'text-halo-color': 'rgba(255,255,255,.95)', 'text-halo-width': 1.5, 'text-halo-blur': 0.4,
          'text-opacity': ['interpolate', ['linear'], ['zoom'], 8.2, 0, 8.45, 1] } });
      ['stip', 'geb-vlak', 'meld'].forEach(l => {
        kaart.on('mouseenter', l, () => { kaart.getCanvas().style.cursor = 'pointer'; });
        kaart.on('mouseleave', l, () => { kaart.getCanvas().style.cursor = ''; });
      });
      kaart.on('click', e => {
        const m = kaart.queryRenderedFeatures(e.point, { layers: ['meld'] })[0];
        if (m) { toonMelding(h, m.properties.d, m.geometry.coordinates); return; }
        const s = kaart.queryRenderedFeatures(e.point, { layers: ['stip', 'geb-vlak'] })[0];
        if (s) toonKaartje(h, s.properties.id); else { laag.querySelector('.sk-gkaartje').hidden = true; laag.querySelector('.sk-gleg').hidden = false; }
      });
      if (g0) toonKaartje(h, g0.g.id);
    });
  }

  // Tik op een oranje stip: datum, en het gebied als de melding in een gebied van de app ligt
  function toonMelding(h, datum, [x, y]) {
    const inGeb = h.lijst.slice(0, 5).find(z => !z.buiten && (z.g.vorm || []).some(r => binnenRing(x, y, r)));
    if (inGeb) return toonKaartje(h, inGeb.g.id, datum);
    const el = laag.querySelector('.sk-gkaartje');
    el.innerHTML = `<div class="sk-gk-tekst"><span class="sk-gk-datum">Melding van ${esc(dag(datum))}</span><b>Buiten de vogelgebieden van de app</b><span>Meldingen zijn afgerond op ongeveer 100 meter.</span></div>`;
    el.hidden = false; laag.querySelector('.sk-gleg').hidden = true;
  }

  function toonKaartje(h, id, datum) {
    const x = h.lijst.find(y => y.g.id === id); if (!x) return;
    const el = laag.querySelector('.sk-gkaartje');
    el.innerHTML = `<div class="sk-gk-tekst">${datum ? `<span class="sk-gk-datum">Melding van ${esc(dag(datum))}</span>` : ''}<b>${esc(x.g.naam)}</b><span>${h.lijst.indexOf(x) < 5 ? `Nummer ${h.lijst.indexOf(x) + 1} · ` : ''}${x.n}× gezien de laatste 30 dagen${x.buiten ? ', buiten de vogelgebieden van de app' : ''}</span></div>
      ${x.buiten ? (x.buur ? `<a class="sk-gk-knop sk-buur" href="${href(x.buur.g.id)}">Naar ${esc(x.buur.g.naam)} <small>${x.buur.k < 1 ? 'vlakbij' : Math.round(x.buur.k) + ' km'}</small>${pijl}</a>` : '') : `<a class="sk-gk-knop" href="${href(x.g.id)}">Bekijk gebied${pijl}</a>`}`;
    el.hidden = false; laag.querySelector('.sk-gleg').hidden = true;
    // vervang de kaart-stap in de geschiedenis, dan brengt 'terug' op de gebiedspagina je naar de soortpagina
    const knop = el.querySelector('.sk-gk-knop'); if (knop) knop.onclick = e => { e.preventDefault(); const h = e.currentTarget.href; sluitMeteen(); location.replace(h); };
  }

  return { vul, open };
})();
