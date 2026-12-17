// Fotofocus (regel F1): houdt bij elke bijgesneden vogelfoto de vogel, en vooral zijn kop, in beeld.
// data/fotofocus.json: per foto [breedte, hoogte, vogel x0, y0, x1, y1, kop x, kop y] (duizendsten; kop -1 = niet bepaald).
// Werkt voor <img> met object-fit:cover en voor achtergrondfoto's met background-size:cover, overal in de app.
window.FotoFocus = (() => {
  const RE = /fotos\/([0-9a-f]{32})\.jpg/;
  let D = null;
  const klaar = new WeakMap();
  const pad = (location.pathname.includes('/ontdek/') ? '../' : '') + 'data/fotofocus.json';

  // Beste uitsnede langs één as: hele vogel als hij past, anders rond de kop (met marge) of het midden van de vogel.
  function as(lengte, venster, a, b, kop) {
    const vrij = lengte - venster;
    if (vrij < 1) return 50;
    let o;
    const v0 = a * lengte, v1 = b * lengte;
    if (v1 - v0 <= venster) o = (v0 + v1) / 2 - venster / 2;
    else if (kop >= 0) o = (kop * lengte + (v0 + v1) / 2) / 2 - venster / 2;
    else o = (v0 + v1) / 2 - venster / 2;
    if (kop >= 0) {
      const k = kop * lengte, m = venster * 0.14;
      if (k < o + m) o = k - m;
      if (k > o + venster - m) o = k - venster + m;
    }
    o = Math.min(Math.max(o, 0), vrij);
    return Math.round(o / vrij * 1000) / 10;
  }

  function positie(f, bw, bh) {
    const [W, H, x0, y0, x1, y1, kx, ky] = f;
    const s = Math.max(bw / W, bh / H), iw = W * s, ih = H * s;
    const k = (v) => v < 0 ? -1 : v / 1000;
    return `${as(iw, bw, x0 / 1000, x1 / 1000, k(kx))}% ${as(ih, bh, y0 / 1000, y1 / 1000, k(ky))}%`;
  }

  function bron(el) {
    if (el.tagName === 'IMG') return el.getAttribute('src') || '';
    return el.style.backgroundImage || '';
  }

  function zet(el) {
    if (!D || el.closest('.kenmerk')) return;
    const m = RE.exec(bron(el)); if (!m) return;
    const f = D[m[1]]; if (!f) return;
    const bw = el.clientWidth, bh = el.clientHeight; if (!bw || !bh) return;
    const cs = getComputedStyle(el);
    const img = el.tagName === 'IMG';
    if (img ? cs.objectFit !== 'cover' : cs.backgroundSize !== 'cover') return;
    const sleutel = m[1] + bw + 'x' + bh;
    if (klaar.get(el) === sleutel) return;
    klaar.set(el, sleutel);
    const p = positie(f, bw, bh);
    if (img) el.style.objectPosition = p; else el.style.backgroundPosition = p;
  }

  const ro = 'ResizeObserver' in window ? new ResizeObserver(es => es.forEach(e => zet(e.target))) : null;
  const gezien = new WeakSet();
  function zoek(wortel) {
    if (!D) return;
    const lijst = wortel.querySelectorAll ? wortel.querySelectorAll('img[src*="fotos/"],[style*="fotos/"]') : [];
    const alle = wortel.matches && wortel.matches('img[src*="fotos/"],[style*="fotos/"]') ? [wortel, ...lijst] : lijst;
    for (const el of alle) {
      if (!gezien.has(el)) { gezien.add(el); if (ro) ro.observe(el); }
      else zet(el);
    }
  }

  fetch(pad).then(r => r.json()).then(d => {
    D = d;
    zoek(document);
    new MutationObserver(ms => {
      for (const m of ms) {
        if (m.type === 'childList') m.addedNodes.forEach(n => n.nodeType === 1 && zoek(n));
        else if (m.target.nodeType === 1 && (m.attributeName === 'src' || m.attributeName === 'style')) {
          const el = m.target, s = klaar.get(el), mm = RE.exec(bron(el));
          if (mm && (!s || !s.startsWith(mm[1]))) { klaar.delete(el); zoek(el); }
        }
      }
    }).observe(document.documentElement, { subtree: true, childList: true, attributes: true, attributeFilter: ['src', 'style'] });
  }).catch(() => {});

  return { positie, data: () => D };
})();
