// Kaart nooit leeg laten staan (Jidde 15 dec, regel I23): mislukt bij zwak bereik de kaartstijl, de kaartbeschrijving
// of een tegel, dan rustig opnieuw proberen in plaats van een lege of half getekende kaart te laten staan.
// Gebruik: na elke new maplibregl.Map(...) aanroepen: herstelTegels(kaart) (of herstelTegels(kaart, stijlUrl) bij een stijl-adres).
function herstelTegels(m, stijlUrl) {
  let wacht = null, n = 0;
  const later = fn => { if (wacht || n >= 8) return; wacht = setTimeout(() => { wacht = null; n++; try { fn(); } catch (x) {} }, 600 * 2 ** Math.min(n, 4)); };
  m.on('error', e => {
    const id = e && e.sourceId, src = id && m.getSource(id);
    if (src) return later(() => { if (src.url && !src.tiles) src.setUrl(src.url); else m.refreshTiles(id); });
    if (stijlUrl && !m.isStyleLoaded()) later(() => m.setStyle(stijlUrl));
  });
  m.on('idle', () => { if (m.areTilesLoaded()) n = 0; });
  return m;
}
