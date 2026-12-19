// Zorgt dat de app ook zonder bereik opent. Bij elke nieuwe versie het nummer ophogen.
const VERSIE = 'vogelapp-v29';
const BESTANDEN = ['./', 'index.html', 'style.css', 'app.js', 'soortkaart.js', 'soortkaart.css', 'soortkaart-basis.json', 'lib/soortregel.css', 'lib/ibron.css', 'lib/chevron.css', 'lib/soortregel.js', 'lib/fotofocus.js', 'lib/teller.js', 'lib/teller-config.js', 'data/fotofocus.json', 'daglijst.js', 'daglijst.css', 'daglijst-delen.js', 'maandgrafiek.js', 'maandgrafiek.css', 'herken.js', 'foto.js', 'foto.css', 'lib/foto-worker.js', 'data/foto.json', 'data/foto-kleden.json', 'herken.css', 'geluid.js', 'geluid.css', 'data/geluid.json', 'lib/geluid-worker.js', 'lib/geluid-opname.js', 'lib/ort/ort.wasm.bundle.min.mjs', 'profiel.js', 'profiel.css', 'account.js', 'lib/account-config.js', 'data/herken.json', 'data/maand-gezien.json', 'data/groepen.json', 'lib/maand.js', 'lib/waarnemingen.js', 'lib/kaartherstel.js', 'lib/zoekkruis.js', 'data/zeldzaamheid.json', 'lib/waarnemingen.css', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/duifje.svg', 'ontdek/kaart/start-basis.png',
  'data/gebieden.json', 'data/soortenlijst.json', 'data/soorten.json', 'data/namen.json', 'data/landelijk.json', 'data/kans-landelijk.json', 'data/nu-bijzonder.json', 'data/exoten.json',
  'data/kennemerduinen/kansen.json', 'data/kennemerduinen/meldingen.json',
  'ontdek/', 'ontdek/index.html', 'ontdek/data.json', 'ontdek/soorten.json', 'ontdek/gebied-info.json', 'ontdek/plaatsen.json', 'lib/maplibre/maplibre-gl.js', 'lib/maplibre/maplibre-gl.css'];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSIE).then(c => c.addAll(BESTANDEN)));
  self.skipWaiting();
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== VERSIE && k !== FOTOS).map(k => caches.delete(k)))));
  self.clients.claim();
});
// Foto's hebben een vaste naam (inhoud verandert nooit): eerst uit de eigen fotobewaarplek, anders ophalen en bewaren.
const FOTOS = 'vogelapp-fotos';
const haal = (url, opties) => fetch(url, opties).then(r => { if (!r.ok && r.status >= 500) throw new Error(r.status); return r; })
  .catch(() => new Promise(ok => setTimeout(ok, 700)).then(() => fetch(url, opties)));
// Afbeeldingen (foto's, startkaart) komen alleen HEEL bij de app: eerst helemaal binnenhalen en controleren dat het einde
// van het bestand er is. Half binnen (zwak bereik) = rustig opnieuw proberen, nooit een half getekende foto (Jidde 15 dec, regel I23).
const heel = b => {
  const u = new Uint8Array(b), n = u.length; if (n < 16) return false;
  if (u[0] === 0xFF && u[1] === 0xD8) { for (let i = n - 2; i >= Math.max(2, n - 64); i--) if (u[i] === 0xFF && u[i + 1] === 0xD9) return true; return false; }
  if (u[0] === 0x89 && u[1] === 0x50) return u[n - 8] === 0x49 && u[n - 7] === 0x45 && u[n - 6] === 0x4E && u[n - 5] === 0x44;
  if (u[0] === 0x52 && u[1] === 0x49) return (u[4] | u[5] << 8 | u[6] << 16 | u[7] << 24) + 8 === n;
  return true;
};
async function haalBeeld(url, opties) {
  let fout = null;
  for (let poging = 0; poging < 5; poging++) {
    if (poging) await new Promise(ok => setTimeout(ok, 350 * 2 ** poging));
    try {
      const r = await fetch(url, poging ? { cache: 'reload' } : opties);
      if (!r.ok) { if (r.status < 500) return r; throw new Error(r.status); }
      const b = await r.arrayBuffer();
      if (!heel(b)) throw new Error('half binnen');
      return new Response(b, { status: 200, headers: { 'Content-Type': r.headers.get('Content-Type') || 'image/jpeg' } });
    } catch (e) { fout = e; }
  }
  throw fout;
}
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  if (url.origin !== self.location.origin) return; // kaarttegels en lettertypes: gewoon de browser (de kaart probeert zelf opnieuw)
  if (/\/fotos\/[^/]+\.(jpe?g|png|webp)$/i.test(url.pathname)) {
    e.respondWith(caches.open(FOTOS).then(c => c.match(url.pathname).then(hit => hit || haalBeeld(url.href).then(r => {
      if (r.ok) c.put(url.pathname, r.clone()); return r; }))));
    return;
  }
  if (/\.(jpe?g|png|webp)$/i.test(url.pathname)) { // overige afbeeldingen (startkaart, pictogram): vers en heel, anders de bewaarde
    e.respondWith(haalBeeld(url.href, { cache: 'no-cache' }).then(r => {
      if (r.ok) { const kopie = r.clone(); caches.open(VERSIE).then(c => c.put(e.request, kopie)); }
      return r;
    }).catch(() => caches.match(e.request, { ignoreSearch: true }).then(hit => hit || fetch(e.request))));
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
