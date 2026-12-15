// Zorgt dat de app ook zonder bereik opent. Bij elke nieuwe versie het nummer ophogen.
const VERSIE = 'vogelapp-v25';
const BESTANDEN = ['./', 'index.html', 'style.css', 'app.js', 'soortkaart.js', 'soortkaart.css', 'soortkaart-basis.json', 'lib/soortregel.css', 'lib/soortregel.js', 'daglijst.js', 'daglijst.css', 'daglijst-delen.js', 'maandgrafiek.js', 'maandgrafiek.css', 'herken.js', 'herken.css', 'data/herken.json', 'data/maand-gezien.json', 'data/groepen.json', 'lib/maand.js', 'lib/waarnemingen.js', 'lib/waarnemingen.css', 'manifest.webmanifest', 'icons/icon-192.png',
  'data/gebieden.json', 'data/soortenlijst.json', 'data/soorten.json', 'data/namen.json', 'data/landelijk.json', 'data/kans-landelijk.json', 'data/nu-bijzonder.json', 'data/exoten.json',
  'data/kennemerduinen/kansen.json', 'data/kennemerduinen/meldingen.json',
  'ontdek/', 'ontdek/index.html', 'ontdek/data.json', 'ontdek/soorten.json', 'ontdek/gebied-info.json', 'lib/maplibre/maplibre-gl.js', 'lib/maplibre/maplibre-gl.css'];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSIE).then(c => c.addAll(BESTANDEN)));
  self.skipWaiting();
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== VERSIE && k !== FOTOS).map(k => caches.delete(k)))));
  self.clients.claim();
});
// Foto's hebben een vaste naam (inhoud verandert nooit): eerst uit de eigen fotobewaarplek, anders ophalen en bewaren.
// Mislukt het ophalen even (zwak bereik, veel foto's tegelijk), dan nog één keer proberen in plaats van een lege foto te tonen (Jidde 14 dec).
const FOTOS = 'vogelapp-fotos';
const haal = (url, opties) => fetch(url, opties).then(r => { if (!r.ok && r.status >= 500) throw new Error(r.status); return r; })
  .catch(() => new Promise(ok => setTimeout(ok, 700)).then(() => fetch(url, opties)));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  if (url.origin !== self.location.origin) return; // kaarttegels en lettertypes: gewoon de browser
  if (/\/fotos\/[^/]+\.(jpe?g|png|webp)$/i.test(url.pathname)) {
    e.respondWith(caches.open(FOTOS).then(c => c.match(url.pathname).then(hit => hit || haal(url.href).then(r => {
      if (r.ok) c.put(url.pathname, r.clone()); return r; }))));
    return;
  }
  // Rest: eerst het netwerk (verse versie, ook langs de browsercache), anders de opgeslagen versie, anders nog één keer het netwerk.
  e.respondWith(
    haal(url.href, { cache: 'no-cache' }).then(r => {
      if (r.ok) { const kopie = r.clone(); caches.open(VERSIE).then(c => c.put(e.request, kopie)); }
      return r;
    }).catch(() => caches.match(e.request, { ignoreSearch: true }).then(hit => hit || fetch(e.request)))
  );
});
