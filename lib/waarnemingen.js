// Kaartje "waar en wanneer gezien" (Jidde 10 dec). Gedeeld door Ontdek en de app.
// Toont hokjes van ~5 km (de GBIF-kopie van Waarneming is niet preciezer), nooit exacte punten.
// Gevoelige soorten: geen kaart, alleen de uitleg dat de plek verborgen blijft.
// Gebruik: Waarnemingen.toon({ naam, totaal, cellen: [{la, lo, n, eerste, laatst, plek}], gevoelig })
(function () {
  const BASIS = (document.currentScript && document.currentScript.src || '').replace(/lib\/waarnemingen\.js.*$/, '');
  const MND = ['jan', 'feb', 'mrt', 'apr', 'mei', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dec'];
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const dag = d => { const [, m, x] = (d || '').split('-').map(Number); return x ? x + ' ' + MND[m - 1] : ''; };
  const KLEUR = ['#B23D0A', '#E2702C', '#F5A468', '#FBD3B2']; // vandaag/gisteren, deze week, 2 weken, ouder
  const ouderdom = d => { const t = (Date.now() - new Date(d + 'T12:00:00')) / 864e5; return t <= 2 ? 0 : t <= 7 ? 1 : t <= 14 ? 2 : 3; };
  let laden = null;
  function laadKaart() {
    if (window.maplibregl) return Promise.resolve();
    if (laden) return laden;
    laden = new Promise((ok, mis) => {
      const css = document.createElement('link'); css.rel = 'stylesheet'; css.href = BASIS + 'lib/maplibre/maplibre-gl.css'; document.head.appendChild(css);
      const js = document.createElement('script'); js.src = BASIS + 'lib/maplibre/maplibre-gl.js'; js.onload = ok; js.onerror = mis; document.head.appendChild(js);
    });
    return laden;
  }
  function sluit() { const v = document.getElementById('wnvel'); if (!v) return; v.classList.remove('open'); setTimeout(() => v.remove(), 250); }
  function toon(o) {
    sluit();
    const cellen = (o.cellen || []).filter(c => c && c.la != null);
    const v = document.createElement('div'); v.id = 'wnvel'; v.className = 'wnvel'; v.setAttribute('role', 'dialog'); v.setAttribute('aria-label', 'Waar ' + o.naam + ' gezien is');
    const lijst = cellen.slice().sort((a, b) => b.laatst.localeCompare(a.laatst)).slice(0, 12);
    v.innerHTML = `<div class="wnachter"></div><div class="wnblad">
      <div class="wnkop"><div><h3>${esc(o.naam)}</h3><p>${o.totaal ? esc(o.totaal) + '× gezien, ' : ''}afgelopen ${o.dagen || 14} dagen</p></div><button class="wnsluit" aria-label="Sluiten">✕</button></div>
      ${o.gevoelig ? '<p class="wnleeg">Dit is een gevoelige soort. Waar hij zit, laten we niet zien, om hem rust te geven.</p>'
        : !cellen.length ? '<p class="wnleeg">Van deze meldingen weten we nog niet waar ze waren. Na de volgende nachtelijke update staan ze hier.</p>'
        : `<div class="wnkaart" id="wnkaart"></div>
      <div class="wnleg"><span><i style="background:${KLEUR[0]}"></i>laatste 2 dagen</span><span><i style="background:${KLEUR[1]}"></i>deze week</span><span><i style="background:${KLEUR[2]}"></i>2 weken</span><span><i style="background:${KLEUR[3]}"></i>ouder</span></div>
      <p class="wnuitleg">Elk vakje is ongeveer 5 bij 5 km. Preciezer weten we het niet.</p>
      <ul class="wnlijst">${lijst.map(c => `<li><b>${dag(c.laatst)}</b><span>${esc(c.plek || 'onbekende plek')}</span><em>${c.n}×</em></li>`).join('')}</ul>`}
    </div>`;
    document.body.appendChild(v);
    requestAnimationFrame(() => v.classList.add('open'));
    v.querySelector('.wnachter').onclick = sluit; v.querySelector('.wnsluit').onclick = sluit;
    if (o.gevoelig || !cellen.length) return;
    laadKaart().then(() => {
      const fc = { type: 'FeatureCollection', features: cellen.map(c => ({ type: 'Feature', properties: { k: KLEUR[ouderdom(c.laatst)], n: String(c.n) },
        geometry: { type: 'Polygon', coordinates: [[[c.lo - 0.0365, c.la - 0.0225], [c.lo + 0.0365, c.la - 0.0225], [c.lo + 0.0365, c.la + 0.0225], [c.lo - 0.0365, c.la + 0.0225], [c.lo - 0.0365, c.la - 0.0225]]] } })) };
      const xs = cellen.map(c => c.lo), ys = cellen.map(c => c.la);
      const m = new maplibregl.Map({ container: 'wnkaart', style: 'https://tiles.openfreemap.org/styles/positron', attributionControl: { compact: true },
        bounds: [[Math.min(...xs) - 0.15, Math.min(...ys) - 0.1], [Math.max(...xs) + 0.15, Math.max(...ys) + 0.1]], maxZoom: 11, minZoom: 5, dragRotate: false, pitchWithRotate: false });
      typeof herstelTegels === 'function' && herstelTegels(m, 'https://tiles.openfreemap.org/styles/positron');
      m.on('load', () => {
        const at = m.getContainer().querySelector('.maplibregl-ctrl-attrib'); if (at) at.classList.remove('maplibregl-compact-show'); // bronvermelding ingeklapt (i)
        m.addSource('wn', { type: 'geojson', data: fc });
        m.addLayer({ id: 'wnvlak', type: 'fill', source: 'wn', paint: { 'fill-color': ['get', 'k'], 'fill-opacity': 0.75 } });
        m.addLayer({ id: 'wnrand', type: 'line', source: 'wn', paint: { 'line-color': '#7A3410', 'line-width': 1 } });
      });
    }).catch(() => { const k = document.getElementById('wnkaart'); if (k) k.remove(); });
  }
  document.addEventListener('keydown', e => { if (e.key === 'Escape') sluit(); });
  window.Waarnemingen = { toon, sluit };
})();
