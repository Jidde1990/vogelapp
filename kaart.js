// Proefkaart "Ontdek": inzoomen van heel Nederland naar een gebied en verder naar paden en kijkhutten.
// Ondergrond: OpenFreeMap (gratis, geen sleutel). Eigen lagen: data/kaart/ (elke nacht ververst).
const NIVEAU_GEBIED = 9, NIVEAU_DETAIL = 11;
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function ooitGezien() { // alle soorten uit jouw daglijsten (zelfde opslag als de app)
  const lijsten = JSON.parse(localStorage.getItem('vogelapp.daglijsten') || '{}');
  const gezien = new Set();
  Object.values(lijsten).forEach(l => Object.keys(l).forEach(n => { if ((l[n].tikken || []).length) gezien.add(n); }));
  return gezien;
}

async function start() {
  const [gebieden, nu, hutten] = await Promise.all(['gebieden.geojson', 'gebieden-nu.json', 'kijkhutten.geojson']
    .map(b => fetch('data/kaart/' + b).then(r => r.json())));
  if (gebieden.voorbeeld || nu.voorbeeld) document.getElementById('voorbeeld').hidden = false;
  const gezien = ooitGezien();
  const punten = { type: 'FeatureCollection', features: [] };
  gebieden.features.forEach(f => {
    const s = nu.gebieden[f.properties.id] || { soorten_week: 0, bijzonder: [], soorten: [] };
    f.properties.soorten_week = s.soorten_week;
    f.properties.bijzonder = s.bijzonder.length;
    f.properties.nieuw = (s.soorten || []).filter(n => !gezien.has(n)).length;
    punten.features.push({ type: 'Feature', geometry: { type: 'Point', coordinates: f.properties.punt }, properties: { ...f.properties } });
  });
  document.getElementById('gebiedsnamen').innerHTML = gebieden.features.map(f => `<option value="${esc(f.properties.naam)}">`).join('');

  const kaart = new maplibregl.Map({
    container: 'kaart', style: 'https://tiles.openfreemap.org/styles/positron',
    bounds: [[3.2, 50.7], [7.3, 53.6]], fitBoundsOptions: { padding: { top: 80, bottom: 40, left: 20, right: 20 } },
    minZoom: 6, maxZoom: 16, maxBounds: [[1.5, 50.0], [9.0, 54.3]], attributionControl: { compact: true }
  });
  kaart.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'bottom-right');
  kaart.addControl(new maplibregl.GeolocateControl({ positionOptions: { enableHighAccuracy: true } }), 'bottom-right');

  kaart.on('load', () => {
    kaart.addSource('gebieden', { type: 'geojson', data: gebieden, promoteId: 'id' });
    kaart.addSource('punten', { type: 'geojson', data: punten });
    kaart.addSource('hutten', { type: 'geojson', data: hutten });
    // Niveau 2: de echte grens van het gebied
    kaart.addLayer({ id: 'vlak', type: 'fill', source: 'gebieden', minzoom: NIVEAU_GEBIED - 1,
      paint: { 'fill-color': '#5466E8', 'fill-opacity': ['interpolate', ['linear'], ['zoom'], NIVEAU_GEBIED - 1, 0, NIVEAU_GEBIED, 0.14, 14, 0.06] } });
    kaart.addLayer({ id: 'rand', type: 'line', source: 'gebieden', minzoom: NIVEAU_GEBIED - 1,
      paint: { 'line-color': '#5466E8', 'line-width': 1.6, 'line-opacity': ['interpolate', ['linear'], ['zoom'], NIVEAU_GEBIED - 1, 0, NIVEAU_GEBIED, 0.9] } });
    // Niveau 1: een stip per gebied, groter = meer soorten deze week, oranje ring = nu iets bijzonders
    kaart.addLayer({ id: 'stip', type: 'circle', source: 'punten', maxzoom: NIVEAU_GEBIED + 0.5,
      paint: {
        'circle-color': '#5466E8',
        'circle-radius': ['interpolate', ['linear'], ['get', 'soorten_week'], 20, 6, 90, 14],
        'circle-stroke-color': ['case', ['>', ['get', 'bijzonder'], 0], '#F28C47', '#FFFFFF'],
        'circle-stroke-width': ['case', ['>', ['get', 'bijzonder'], 0], 3.5, 2],
        'circle-opacity': ['interpolate', ['linear'], ['zoom'], NIVEAU_GEBIED - 0.5, 1, NIVEAU_GEBIED + 0.5, 0],
        'circle-stroke-opacity': ['interpolate', ['linear'], ['zoom'], NIVEAU_GEBIED - 0.5, 1, NIVEAU_GEBIED + 0.5, 0]
      } });
    kaart.addLayer({ id: 'naam', type: 'symbol', source: 'punten', minzoom: 7,
      layout: { 'text-field': ['get', 'naam'], 'text-font': ['Noto Sans Bold'], 'text-size': 12, 'text-offset': [0, 1.5], 'text-anchor': 'top' },
      paint: { 'text-color': '#161A3A', 'text-halo-color': '#FFFFFF', 'text-halo-width': 1.6 } });
    // Niveau 3: vogelkijkhutten (OpenStreetMap); paden en water zitten in de ondergrond
    kaart.addLayer({ id: 'hut', type: 'circle', source: 'hutten', minzoom: NIVEAU_DETAIL,
      paint: { 'circle-color': '#161A3A', 'circle-radius': 6, 'circle-stroke-color': '#FFFFFF', 'circle-stroke-width': 2 } });
    kaart.addLayer({ id: 'hutnaam', type: 'symbol', source: 'hutten', minzoom: NIVEAU_DETAIL + 0.5,
      layout: { 'text-field': ['get', 'naam'], 'text-font': ['Noto Sans Regular'], 'text-size': 11, 'text-offset': [0, 1.2], 'text-anchor': 'top' },
      paint: { 'text-color': '#161A3A', 'text-halo-color': '#FFFFFF', 'text-halo-width': 1.4 } });

    ['stip', 'vlak'].forEach(laag => {
      kaart.on('click', laag, e => toon(e.features[0].properties, kaart, nu, gezien));
      kaart.on('mouseenter', laag, () => { kaart.getCanvas().style.cursor = 'pointer'; });
      kaart.on('mouseleave', laag, () => { kaart.getCanvas().style.cursor = ''; });
    });
    kaart.on('zoomend', () => {
      const z = kaart.getZoom();
      document.getElementById('niveau').textContent = z < NIVEAU_GEBIED ? 'Heel Nederland' : z < NIVEAU_DETAIL ? 'Gebied' : 'Paden en kijkhutten';
    });
    document.getElementById('zoek').addEventListener('change', e => {
      const f = gebieden.features.find(x => x.properties.naam.toLowerCase() === e.target.value.toLowerCase());
      if (f) { kaart.flyTo({ center: f.properties.punt, zoom: NIVEAU_GEBIED + 1, duration: 1200 }); toon(f.properties, kaart, nu, gezien); }
    });
  });
}

function toon(p, kaart, nu, gezien) {
  const s = nu.gebieden[p.id] || { soorten_week: 0, bijzonder: [], soorten: [] };
  const nieuw = (s.soorten || []).filter(n => !gezien.has(n)).length;
  const punt = typeof p.punt === 'string' ? JSON.parse(p.punt) : p.punt;
  const vel = document.getElementById('vel');
  vel.innerHTML = `
    <button class="sluit" aria-label="Sluiten">×</button>
    <h2>${esc(p.naam)}</h2>
    <div class="sub">${p.nationaal_park && p.nationaal_park !== 'null' ? 'Nationaal park · ' : ''}Deze week gezien door vogelaars</div>
    <div class="blokjes">
      <div class="blok donker"><b>${s.soorten_week}</b><span>soorten deze week</span></div>
      <div class="blok licht"><b>${s.bijzonder.length}</b><span>bijzonder nu</span></div>
      <div class="blok"><b>${nieuw}</b><span><span class="stip"></span>nieuw voor jou</span></div>
    </div>
    ${s.bijzonder.length ? `<div class="bijz"><b>Bijzonder:</b> ${s.bijzonder.map(b => esc(b.naam)).join(', ')}</div>` : ''}
    <a class="knop" href="#" id="inzoomen">Zoom in op dit gebied</a>`;
  vel.classList.add('open');
  vel.querySelector('.sluit').onclick = () => vel.classList.remove('open');
  vel.querySelector('#inzoomen').onclick = e => { e.preventDefault(); kaart.flyTo({ center: punt, zoom: NIVEAU_DETAIL, duration: 1400 }); };
}

start();
