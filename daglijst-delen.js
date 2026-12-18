// Deel je daglijst (ontwerp B3, akkoord Jidde 14 dec 07:27): één afbeelding (1080x1920, story-formaat) met
// kaart van je ronde, je profiel, de cijfers van vandaag, 1 tot 3 hoogtepunten met foto en de hele lijst.
// - Alles wat belangrijk is staat tussen y 250 en 1670 (Instagram legt boven en onder knoppen over een story).
// - Kaart als achtergrond: rustig buiten het routevenster, volle kleur in het routevenster.
// - Route en km uit de plekken waar je telde (keuze Jidde 14 dec), geen GPS-spoor.
// - Gevoelige soorten: wel een fotokaartje, nooit een stip of precieze plek.
// - Oranje = alleen nieuwe soorten; nummers en stippen van hoogtepunten donker.
// Gebruikt hulpjes uit app.js: D, lijsten, vandaagLijst, vandaagStr, levenslijst, heeftKijklijst, ooitGezien, gebiedBijPlek, laadGebieden, omgeving, esc.
'use strict';
window.DaglijstDelen = (() => {
  const W = 1080, H = 1920, INKT = '#161A3A', BLAUW = '#5466E8', ORANJE = '#F28C47', GRIJS = '#565B7A', ACHTER = '#F3F4F8';
  const FONT = "'Plus Jakarta Sans', system-ui, sans-serif";
  const NAAM = 'vogelapp.naam';
  const S = { gekozen: [], beelden: [], huidig: 0, bezig: false };
  const STIJL = 'https://tiles.openfreemap.org/styles/liberty';

  // ---------- gegevens van vandaag ----------
  function gegevens() {
    const dag = lijsten()[S.datum || vandaagStr()] || {}; // ook een eerdere daglijst delen (Jidde 16 dec)
    const tikken = [];
    for (const [naam, r] of Object.entries(dag)) for (const t of r.tikken) tikken.push({ naam, ...t });
    tikken.sort((a, b) => a.t - b.t);
    const zien = Object.keys(dag).sort((a, b) => Math.min(...dag[a].tikken.map(t => t.t)) - Math.min(...dag[b].tikken.map(t => t.t)));
    const aantal = n => dag[n].tikken.reduce((s, t) => s + (t.n || 1), 0);
    const vogels = zien.reduce((s, n) => s + aantal(n), 0);
    const punten = [];
    for (const t of tikken) if (t.lat != null) { const l = punten[punten.length - 1]; if (!l || Math.abs(l.lat - t.lat) > 2e-5 || Math.abs(l.lon - t.lon) > 2e-5) punten.push({ lat: t.lat, lon: t.lon, t: t.t }); }
    // Een dag met meerdere gebieden (bijv. Texel, met de auto ertussen; Jidde 15 dec): de route valt uiteen in stukken.
    // Nieuw stuk bij een sprong van meer dan 2 km of meer dan 45 minuten tussen twee telplekken. Km = alleen binnen de stukken.
    const stukken = [];
    punten.forEach((p, i) => { const v = punten[i - 1]; if (!v || afstand(v, p) > 2 || p.t - v.t > 45 * 60000) stukken.push([p]); else stukken[stukken.length - 1].push(p); });
    let km = 0; for (const st of stukken) for (let i = 1; i < st.length; i++) km += afstand(st[i - 1], st[i]);
    const start = tikken.length ? tikken[0].t : Date.now(), eind = tikken.length ? tikken[tikken.length - 1].t : Date.now();
    const kijk = heeftKijklijst();
    const nieuw = new Set(kijk && vandaagDag() ? zien.filter(n => !ooitGezien(n)) : []); // 'nieuw' alleen voor vandaag te bepalen
    const ooit = new Set(Object.keys(levenslijst().soorten || {}));
    for (const l of Object.values(lijsten())) for (const n of Object.keys(l)) ooit.add(n);
    const eerstePlek = tikken.find(t => t.lat != null);
    const gebied = eerstePlek ? gebiedBijPlek({ lat: eerstePlek.lat, lon: eerstePlek.lon }) : null;
    const omg = !gebied && eerstePlek ? omgeving({ lat: eerstePlek.lat, lon: eerstePlek.lon }) : null;
    const plekNaam = gebied ? gebied.naam : omg && omg.naam ? omg.naam.split(',')[0] : null;
    const gev = new Set((D.gevoelig && D.gevoelig.soorten) || []);
    const eersteTik = n => dag[n].tikken.slice().sort((a, b) => a.t - b.t)[0];
    // gebieden van de dag, in volgorde van bezoek (één per stuk)
    const gebieden = []; for (const st of stukken) { const gb = gebiedBijPlek(st[0]); if (gb && !gebieden.some(x => x.id === gb.id)) gebieden.push(gb); }
    return { dag, zien, aantal, vogels, punten, stukken, gebieden, km, start, eind, nieuw, ooit: ooit.size, kijk, plekNaam, gebied, gev, eersteTik };
  }
  function afstand(a, b) {
    const r = Math.PI / 180, dla = (b.lat - a.lat) * r, dlo = (b.lon - a.lon) * r;
    const h = Math.sin(dla / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dlo / 2) ** 2;
    return 12742 * Math.asin(Math.sqrt(h));
  }
  const uur = t => new Date(t).toLocaleTimeString('nl-NL', { hour: '2-digit', minute: '2-digit' });
  function dagdeel(start, eind) {
    const a = new Date(start).getHours(), b = new Date(eind).getHours();
    if (eind - start > 5 * 3600000) return 'dag';
    if (a < 12 && b < 13) return 'ochtend';
    if (a >= 18) return 'avond';
    if (a >= 12) return 'middag';
    return 'dag';
  }
  // "in de Sliedrechtse Biesbosch", "in de Ankeveense Plassen"; namen met eigen lidwoord of zonder blijven zo
  const metLidwoord = n => /^(De|Het|'t) /.test(n) || / (en|&) /.test(n) ? n : /(Biesbosch|[Pp]lassen|[Dd]uinen|Peel|Poort|Wal|Aa|Broek|Bos|Heide|Vennen|Wielen|Laagten|Wold|Uiterwaarden|Waarden)$/.test(n) ? `de ${n}` : n;
  function duur(ms) { const m = Math.round(ms / 60000); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} u ${String(m % 60).padStart(2, '0')}`; }

  // ---------- scherm: hoogtepunten kiezen ----------
  function els() {
    let b = document.getElementById('dl-deel');
    if (!b) {
      document.body.insertAdjacentHTML('beforeend', '<div id="dl-deelachter" class="dl-achter" hidden></div><div id="dl-deel" class="dl-blad dl-deel" role="dialog" aria-label="Deel je daglijst" hidden></div>');
      b = document.getElementById('dl-deel');
      document.getElementById('dl-deelachter').addEventListener('click', sluit);
      b.addEventListener('click', klik);
    }
    return { blad: b, achter: document.getElementById('dl-deelachter') };
  }
  // open(datum): zonder datum de daglijst van vandaag; met 'JJJJ-MM-DD' een eerdere daglijst (bijv. vanuit Jij)
  const vandaagDag = () => !S.datum || S.datum === vandaagStr();
  function open(datum) {
    S.datum = typeof datum === 'string' ? datum : null;
    const g = gegevens();
    S.gekozen = S.gekozen.filter(n => g.dag[n]).slice(0, 3); // alleen wat je zelf aantikte
    const e = els(); e.achter.hidden = false; e.blad.hidden = false; zetVast(true);
    if (typeof laadGebieden === 'function') laadGebieden();
    kies();
  }
  // Keuze = wat je zelf aantikte, aangevuld tot 3 met de zeldzaamste (voorstel, grijs). Tik je iets aan, dan wordt
  // dat de volgende eigen keuze en schuift het voorstel op (Jidde 14 dec 18:27).
  function keuze(zien) {
    const eigen = S.gekozen.filter(n => zien.includes(n));
    const voorstel = opZeldzaamheid(zien).filter(n => !eigen.includes(n)).slice(0, Math.max(0, 3 - eigen.length));
    return { eigen, voorstel, alle: [...eigen, ...voorstel] };
  }
  // zeldzaamste eerst: laagste landelijke kans deze maand (% eBird-lijsten in NL); onbekend = zeldzaam (Jidde 14 dec)
  const zeldzaam = n => { const k = D.kansNL && D.kansNL.kans && D.kansNL.kans[n]; return k != null ? k : 0; };
  const opZeldzaamheid = l => l.slice().sort((a, b) => zeldzaam(a) - zeldzaam(b) || a.localeCompare(b, 'nl'));
  // pagina erachter vastzetten zolang het deelscherm open is (ook op iPhone, Jidde 14 dec 19:54)
  let scrollY = 0;
  function zetVast(aan) {
    const b = document.body;
    if (aan) { scrollY = window.scrollY; Object.assign(b.style, { position: 'fixed', top: `-${scrollY}px`, left: '0', right: '0', width: '100%' }); }
    else if (b.style.position === 'fixed') { Object.assign(b.style, { position: '', top: '', left: '', right: '', width: '' }); window.scrollTo(0, scrollY); }
  }
  window.addEventListener('hashchange', () => { const b = document.getElementById('dl-deel'); if (b && !b.hidden) sluit(); });
  function sluit() { zetVast(false); const e = els(); e.achter.hidden = true; e.blad.hidden = true; S.beelden.forEach(b => b.url && URL.revokeObjectURL(b.url)); S.beelden = []; const o = document.getElementById('dl-dgroot'); if (o) o.hidden = true; }
  function kies() {
    const g = gegevens(); const e = els();
    e.blad.classList.remove('dl-dvoorbeeld');
    e.blad.innerHTML = `<div class="dl-bladkop"><div><b>Deel je daglijst</b><small>Maak een afbeelding voor Instagram, TikTok of Facebook.</small></div><button class="dl-sluit" data-dd="sluit" aria-label="Sluiten">×</button></div>
      <div class="dl-dkop">Wat waren je meest bijzondere waarnemingen? <small>Kies er maximaal 3</small></div>
      <div class="dl-dkeuze">${(() => { const kz = keuze(g.zien); return opZeldzaamheid(g.zien).map(n => { const s = D.alle[n] || {}; const i = kz.alle.indexOf(n), eigen = kz.eigen.includes(n);
        return `<button class="dl-dsoort ${eigen ? 'aan' : i >= 0 ? 'voor' : ''}" data-dd="kies" data-naam="${esc(n)}" aria-pressed="${eigen}">${s.foto ? `<img src="${s.foto}" alt="" style="object-position:${s.pos || '50% 50%'}">` : `<span class="dl-letter">${esc(n[0])}</span>`}<span>${esc(n)}</span>${i >= 0 ? `<b>${i + 1}</b>` : ''}</button>`; }).join(''); })()}</div>
      <button class="dl-opslaan" data-dd="maak">Maak afbeelding</button>`;
  }
  // Drie lay-outs om tussen te swipen (Jidde 18 dec): route op de kaart, rustige lijst (zonder kaart of plek) en
  // vogel van de dag (fotokaart met feitje en de hele daglijst). Weinig afstand afgelegd (bijv. in de tuin) = eerst zonder kaart.
  const SOORTEN = { route: 'Route op de kaart', lijst: 'Soortenlijst', vogel: 'Vogel van de dag' };
  function volgorde(g) {
    const weinig = g.punten.length < 2 || g.km < 0.5;
    const route = g.punten.length || g.gebied ? ['route'] : []; // zonder enige plek geen kaart
    return weinig ? ['lijst', 'vogel', ...route] : [...route, 'lijst', 'vogel'];
  }
  function voorbeeld() {
    const e = els();
    const kanDelen = !!(navigator.canShare && navigator.canShare({ files: [new File([new Blob(['x'], { type: 'image/png' })], 'daglijst.png', { type: 'image/png' })] }));
    e.blad.innerHTML = `<div class="dl-bladkop"><div><b>Je afbeelding</b><small>Swipe om een ontwerp te kiezen. Tik om hem groot te zien.</small></div><button class="dl-sluit" data-dd="sluit" aria-label="Sluiten">×</button></div>
      <div class="dl-dswipe" id="dl-dswipe">${S.beelden.map((b, i) => `<figure data-i="${i}"><button class="dl-dbeeldknop" data-dd="groot" data-i="${i}" aria-label="${SOORTEN[b.soort]} groot bekijken">${inhoud(b)}</button><figcaption>${SOORTEN[b.soort]}</figcaption></figure>`).join('')}</div>
      <div class="dl-dpunten">${S.beelden.map((b, i) => `<span class="${i === S.huidig ? 'aan' : ''}"></span>`).join('')}</div>
      ${kanDelen ? '<button class="dl-opslaan" data-dd="deel">Delen</button>' : ''}
      <a class="dl-dbewaar ${kanDelen ? '' : 'hoofd'}" id="dl-dbewaar" download="daglijst-${S.datum || vandaagStr()}.png">Afbeelding bewaren</a>
      <button class="dl-dterug" data-dd="terug">Andere hoogtepunten kiezen</button>`;
    const sw = document.getElementById('dl-dswipe');
    sw.addEventListener('scroll', () => { const i = Math.round(sw.scrollLeft / sw.clientWidth); if (i !== S.huidig) { S.huidig = i; zetHuidig(); } }, { passive: true });
    // tijdens het swipen niet ook omhoog en omlaag schuiven (Jidde 18 dec)
    sw.addEventListener('touchstart', e => { sw._x = e.touches[0].clientX; sw._y = e.touches[0].clientY; }, { passive: true });
    sw.addEventListener('touchmove', e => { if (Math.abs(e.touches[0].clientY - sw._y) > Math.abs(e.touches[0].clientX - sw._x)) e.preventDefault(); }, { passive: false });
    e.blad.classList.add('dl-dvoorbeeld');
    zetHuidig();
  }
  function zetHuidig() {
    const b = S.beelden[S.huidig] || {}; const a = document.getElementById('dl-dbewaar');
    if (a) { if (b.url) a.href = b.url; else a.removeAttribute('href'); }
    document.querySelectorAll('.dl-dpunten span').forEach((x, i) => x.classList.toggle('aan', i === S.huidig));
  }
  // inhoud van één ontwerp: afbeelding, nog bezig, of mislukt (zelfde in het swipe-scherm en in groot)
  const inhoud = b => b.url ? `<img class="dl-dbeeld" src="${b.url}" alt="${SOORTEN[b.soort]}">` : `<span class="dl-dbezig">${b.mislukt ? 'Dit ontwerp lukte niet' : 'Afbeelding maken…'}</span>`;
  function vulBeeld(i) {
    const b = S.beelden[i];
    const k = document.querySelector(`.dl-dswipe [data-dd="groot"][data-i="${i}"]`); if (k) k.innerHTML = inhoud(b);
    const f = document.querySelectorAll('#dl-dgroot .dl-dgrootrij figure')[i]; if (f) f.innerHTML = inhoud(b);
    if (i === S.huidig) zetHuidig();
  }
  // groot bekijken: schermvullend, ook hier swipen tussen de ontwerpen; tik of × sluit (Jidde 18 dec)
  function groot(i) {
    if (!S.beelden[i]) return;
    let o = document.getElementById('dl-dgroot');
    if (!o) {
      document.body.insertAdjacentHTML('beforeend', '<div id="dl-dgroot" class="dl-dgroot" role="dialog" aria-label="Afbeelding groot" hidden><div class="dl-dgrootrij"></div><div class="dl-dpunten"></div><button class="dl-sluit" aria-label="Sluiten">×</button></div>');
      o = document.getElementById('dl-dgroot');
      const rij = o.querySelector('.dl-dgrootrij');
      o.addEventListener('click', () => { o.hidden = true; const sw = document.getElementById('dl-dswipe'); if (sw) sw.scrollTo({ left: S.huidig * sw.clientWidth }); });
      rij.addEventListener('scroll', () => { const k = Math.round(rij.scrollLeft / rij.clientWidth); if (k !== S.huidig) { S.huidig = k; zetHuidig(); } o.querySelectorAll('.dl-dpunten span').forEach((x, j) => x.classList.toggle('aan', j === k)); }, { passive: true });
      o.addEventListener('touchmove', e => { if (Math.abs(e.touches[0].clientY - (o._y || 0)) > Math.abs(e.touches[0].clientX - (o._x || 0))) e.preventDefault(); }, { passive: false });
      o.addEventListener('touchstart', e => { o._x = e.touches[0].clientX; o._y = e.touches[0].clientY; }, { passive: true });
    }
    const rij = o.querySelector('.dl-dgrootrij');
    rij.innerHTML = S.beelden.map(b => `<figure>${inhoud(b)}</figure>`).join('');
    o.querySelector('.dl-dpunten').innerHTML = S.beelden.map((b, j) => `<span class="${j === i ? 'aan' : ''}"></span>`).join('');
    // eerst op de juiste plek zetten, dan pas tonen: geen schok opzij (Jidde 18 dec)
    o.style.visibility = 'hidden'; o.hidden = false; rij.style.scrollSnapType = 'none'; rij.scrollLeft = i * rij.clientWidth;
    requestAnimationFrame(() => { rij.scrollLeft = i * rij.clientWidth; rij.style.scrollSnapType = ''; o.style.visibility = ''; o.classList.remove('dl-dop'); void o.offsetWidth; o.classList.add('dl-dop'); });
  }
  async function maakAlles() {
    const g = gegevens();
    S.beelden.forEach(b => b.url && URL.revokeObjectURL(b.url));
    S.beelden = volgorde(g).map(soort => ({ soort, url: null, blob: null })); S.huidig = 0;
    for (let i = 0; i < S.beelden.length; i++) {
      const b = S.beelden[i];
      try { b.blob = await MAAK[b.soort](); b.url = URL.createObjectURL(b.blob); } catch (e) { b.mislukt = true; }
      if (i === 0) { if (!b.url) throw new Error('mislukt'); voorbeeld(); } else vulBeeld(i);
    }
  }
  function klik(ev) {
    const k = ev.target.closest('[data-dd]'); if (!k) return;
    const a = k.dataset.dd;
    if (a === 'sluit') sluit();
    else if (a === 'kies') {
      const n = k.dataset.naam, i = S.gekozen.indexOf(n);
      if (i >= 0) S.gekozen.splice(i, 1); else { S.gekozen.push(n); if (S.gekozen.length > 3) S.gekozen.shift(); }
      kies();
    }
    else if (a === 'terug') kies();
    else if (a === 'maak' && !S.bezig) {
      S.bezig = true; k.textContent = 'Afbeelding maken…'; k.disabled = true;
      maakAlles().catch(() => { k.textContent = 'Dat lukte niet. Probeer opnieuw'; k.disabled = false; })
        .finally(() => { S.bezig = false; });
    }
    else if (a === 'groot') groot(+k.dataset.i);
    else if (a === 'deel' && S.beelden[S.huidig] && S.beelden[S.huidig].blob) {
      const f = new File([S.beelden[S.huidig].blob], `daglijst-${S.datum || vandaagStr()}.png`, { type: 'image/png' });
      navigator.share({ files: [f] }).catch(() => {});
    }
  }

  // ---------- tekenen ----------
  const laadBeeld = src => new Promise(ok => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ok(null); i.src = src; });
  function kaartBeeld(g, venster, extra = 0) {
    return new Promise(ok => {
      if (!g.punten.length && !g.gebied) return ok(null);
      const klaar = (m, c) => { try { const d = document.createElement('canvas'); d.width = W; d.height = H; d.getContext('2d').drawImage(m.getCanvas(), 0, 0, W, H); ok({ beeld: d, project: ll => m.project(ll) }); } catch (e) { ok(null); } finally { setTimeout(() => { m.remove(); c.remove(); }, 0); } };
      const start = () => {
        const c = document.createElement('div');
        c.style.cssText = `position:fixed;left:-${W * 3}px;top:0;width:${W}px;height:${H}px;pointer-events:none`;
        document.body.appendChild(c);
        const p = g.punten.length ? g.punten : [{ lat: g.gebied.punt[1], lon: g.gebied.punt[0] }];
        const m = new maplibregl.Map({ container: c, style: STIJL, pixelRatio: 1, preserveDrawingBuffer: true, interactive: false, attributionControl: false, fadeDuration: 0, center: [p[0].lon, p[0].lat], zoom: 14 });
        typeof herstelTegels === 'function' && herstelTegels(m, typeof STIJL === 'string' ? STIJL : null);
        const mid = (venster.top + venster.onder) / 2;
        const pad = venster.liggend ? { top: mid - 40, bottom: H - mid - 40, left: 90 + extra, right: 90 + extra } : { top: venster.top + 50 + extra, bottom: H - venster.onder + 50 + extra, left: 360, right: 360 };
        m.once('load', () => {
          if (p.length > 1) { const lo = p.map(q => q.lon), la = p.map(q => q.lat); m.fitBounds([[Math.min(...lo), Math.min(...la)], [Math.max(...lo), Math.max(...la)]], { padding: pad, maxZoom: 16, duration: 0 }); }
          else { m.jumpTo({ zoom: 15 }); const xy = m.project([p[0].lon, p[0].lat]); const doel = { x: (pad.left + W - pad.right) / 2, y: (venster.top + venster.onder) / 2 }; m.panBy([xy.x - doel.x, xy.y - doel.y], { duration: 0 }); }
          m.once('idle', () => klaar(m, c));
        });
        setTimeout(() => { if (c.isConnected) klaar(m, c); }, 12000);
      };
      if (window.maplibregl) return start();
      const css = document.createElement('link'); css.rel = 'stylesheet'; css.href = 'lib/maplibre/maplibre-gl.css'; document.head.appendChild(css);
      const s = document.createElement('script'); s.src = 'lib/maplibre/maplibre-gl.js'; s.onload = start; s.onerror = () => ok(null); document.head.appendChild(s);
    });
  }
  function rond(c, x, y, w, h, r) { c.beginPath(); c.roundRect(x, y, w, h, r); }
  function tekst(c, t, x, y, font, kleur, opt = {}) { c.font = font; c.fillStyle = kleur; c.textAlign = opt.align || 'left'; if ('letterSpacing' in c) c.letterSpacing = opt.ls || '0px'; c.fillText(t, x, y); if ('letterSpacing' in c) c.letterSpacing = '0px'; return c.measureText(t).width; }
  function regels(c, t, font, max) { c.font = font; const w = t.split(' '); const r = []; let l = ''; for (const x of w) { const p = l ? l + ' ' + x : x; if (c.measureText(p).width > max && l) { r.push(l); l = x; } else l = p; } if (l) r.push(l); return r; }
  function past(c, t, font, max) { c.font = font; if (c.measureText(t).width <= max) return t; while (t.length > 1 && c.measureText(t + '…').width > max) t = t.slice(0, -1); return t + '…'; }
  function fotoIn(c, img, x, y, w, h, r, pos) {
    c.save(); rond(c, x, y, w, h, r); c.clip();
    if (img) {
      const [px, py] = (pos || '50% 50%').split(' ').map(v => parseFloat(v) / 100);
      const s = Math.max(w / img.width, h / img.height), sw = w / s, sh = h / s;
      c.drawImage(img, (img.width - sw) * (isNaN(px) ? .5 : px), (img.height - sh) * (isNaN(py) ? .5 : py), sw, sh, x, y, w, h);
    } else { c.fillStyle = '#E4E7FB'; c.fill(); }
    c.restore();
  }
  function schaduw(c, blur, y, a) { c.shadowColor = `rgba(22,26,58,${a})`; c.shadowBlur = blur; c.shadowOffsetY = y; }
  function geenSchaduw(c) { c.shadowColor = 'transparent'; c.shadowBlur = 0; c.shadowOffsetY = 0; }
  function bol(c, x, y, r, kleur) { c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fillStyle = kleur; c.fill(); }

  async function maakRoute() {
    const g = gegevens();
    if (typeof laadGebieden === 'function') await laadGebieden();
    const g2 = gegevens(); Object.assign(g, { gebied: g2.gebied, plekNaam: g2.plekNaam, gebieden: g2.gebieden });
    const veel = g.gebieden.length > 1; // meerdere gebieden: titel en plek per kaartje anders
    const naam = (localStorage.getItem(NAAM) || '').trim();
    await Promise.all(['800 62px', '700 30px', '600 22px', '500 19px', '400 19px'].map(f => document.fonts.load(`${f} 'Plus Jakarta Sans'`).catch(() => {})));
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const c = cv.getContext('2d');

    // indeling bovenpaneel (hoogte hangt af van de titel)
    const titel = veel ? `Een ${dagdeel(g.start, g.eind)} langs ${g.gebieden.length} vogelgebieden` : `Een ${dagdeel(g.start, g.eind)} ${g.plekNaam ? `in ${metLidwoord(g.plekNaam)}` : 'buiten'}`;
    const TF = `800 62px ${FONT}`, TB = W - 24 * 2 - 64;
    let tr = regels(c, titel, TF, TB).slice(0, 3);
    if (!veel && g.plekNaam && tr.length > 1) { const plek = metLidwoord(g.plekNaam).replace(/^de /, ''), voor = titel.slice(0, titel.length - plek.length).trim(); c.font = TF; if (c.measureText(voor).width <= TB && c.measureText(plek).width <= TB) tr = [voor, plek]; }
    const PT = 250, binnen = 30;
    const tY = PT + binnen + 22 + 18;
    const rijY = tY + tr.length * 66 + 6;
    const PB = rijY + 196 + 22;
    // onderpaneel past zich aan het aantal soorten aan; het kaartvenster vult de ruimte ertussen
    const LB = 1545, n = g.zien.length, kol = n > 48 ? 5 : 4, rij = Math.max(1, Math.ceil(n / kol));
    const lh = Math.min(28.5, (325 - 44) / rij), fs = Math.max(11, Math.min(19, lh * .68));
    const LT = Math.round(LB - rij * lh - 44);
    const venster = { top: PB + 20, onder: LT - 10 };
    // liggende route (veel breder dan hoog): route in een middenband, kaartjes erboven en eronder (Jidde 14 dec 19:21)
    if (g.punten.length > 1) { const la = g.punten.map(p => p.lat), lo = g.punten.map(p => p.lon);
      const bx = (Math.max(...lo) - Math.min(...lo)) * Math.cos(la[0] * Math.PI / 180), by = Math.max(...la) - Math.min(...la);
      venster.liggend = bx > by * 1.3; }

    // achtergrond: kaart
    c.fillStyle = ACHTER; c.fillRect(0, 0, W, H);
    const kaartjes = keuze(g.zien).alle;
    // Kaart + indeling; lukt de indeling niet netjes, dan zoomt de kaart verder uit en probeert het opnieuw (max 3 keer)
    let kaart = null, ind = null;
    for (let poging = 0; poging < 3; poging++) {
      const k = await kaartBeeld(g, venster, poging * 90);
      const i = indeling(k);
      if (!ind || i.problemen.length < ind.problemen.length) { kaart = k; ind = i; }
      if (!i.problemen.length || !k || g.punten.length < 2) break;
    }
    window.__dlControle = ind.problemen; // voor de tests
    const { slots, SC, KW, KH, anker } = ind;
    if (kaart) {
      c.save(); if ('filter' in c) c.filter = 'blur(7px) saturate(25%)'; c.drawImage(kaart.beeld, 0, 0); c.restore();
      c.fillStyle = `rgba(243,244,248,${'filter' in c ? .72 : .86})`; c.fillRect(0, 0, W, H);
      c.save(); c.beginPath(); c.rect(0, venster.top - 10, W, venster.onder - venster.top + 20); c.clip(); c.drawImage(kaart.beeld, 0, 0); c.restore();
    }

    // logo bovenin (valt in de story onder Instagram-knoppen; mag)
    schaduw(c, 14, 4, .15); rond(c, 40, 150, 186, 56, 28); c.fillStyle = '#fff'; c.fill(); geenSchaduw(c);
    const lw = tekst(c, 'roekoe', 58, 188, `800 30px ${FONT}`, INKT, { ls: '-0.6px' }); tekst(c, '.', 58 + lw, 188, `800 30px ${FONT}`, ORANJE);

    // route en hoogtepunten op de kaart
    // Indeling van de kaartjes bij een bepaalde kaart; geeft ook een lijst met problemen terug (controle, Jidde 14 dec 19:30).
    function indeling(kaart) {
      // REGEL kaartjes (Jidde 14 dec 18:43): elk kaartje staat zo dicht mogelijk bij zijn eigen plek, links of rechts van de
      // route (die blijft in de middenstrook). Daarbij: kaartjes overlappen niet, een lijntje loopt nooit door een kaartje,
      // lijntjes kruisen niet, zijn niet (bijna) horizontaal en liggen niet in elkaars verlengde. Zelfde plek: 1 boven 2 boven 3.
      const VH = venster.onder - venster.top, GAT = 14;
      const SC = Math.max(0.55, Math.min(1, venster.liggend ? ((VH - 110) / 2 - 16) / 242 : (VH - 28 - GAT) / (2 * 242) * 0.88)); // krap venster: kleinere kaartjes
      const KW = 250 * SC, KH = 242 * SC;
      const plekVan = n => { const t = g.eersteTik(n); return kaart && !g.gev.has(n) && t && t.lat != null ? kaart.project([t.lon, t.lat]) : null; };
      const stipXY = kaartjes.map(plekVan);
      // lijntje vertrekt schuin uit de hoek van het kaartje die het dichtst bij de stip ligt
      const hoek = l => Math.atan2(l[1].y - l[0].y, l[1].x - l[0].x);
      const kruist = (a, b, c2, d) => { const o = (p, q, r) => Math.sign((q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x)); return o(a, b, c2) !== o(a, b, d) && o(c2, d, a) !== o(c2, d, b); };
      const door = (a, b, [x, y], m) => { for (let t = 0.04; t < 0.97; t += 0.04) { const px = a.x + (b.x - a.x) * t, py = a.y + (b.y - a.y) * t; if (px > x + m && px < x + KW - m && py > y + m && py < y + KH - m) return true; } return false; };
      const yMin = venster.top + 10, yMax = Math.max(yMin, venster.onder - KH - 10);
      const opties = [];
      const xs = []; for (let x = 40; x <= W - 40 - KW; x += 30) xs.push(x); xs.push(W - 40 - KW);
      for (const x of xs) { for (let y = yMin; y <= yMax; y += 16) opties.push([x, y]); opties.push([x, yMax]); }
      // kaartjes staan naast, boven of onder de route, nooit eroverheen
      const routeXY = kaart && g.punten.length > 1 && g.stukken.length === 1 ? g.punten.map(p => kaart.project([p.lon, p.lat])) : [];
      // alleen stukjes binnen één stuk route; de autorit tussen twee gebieden is geen route
      const zelfdeStuk = []; { let i = 0; g.stukken.forEach(st => st.forEach((_, j) => { zelfdeStuk[i++] = j > 0; })); }
      const routePunten = []; for (let i = 1; i < routeXY.length; i++) { if (!zelfdeStuk[i]) { routePunten.push(routeXY[i]); continue; } const a = routeXY[i - 1], b = routeXY[i], st = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 12)); for (let k = 0; k <= st; k++) routePunten.push({ x: a.x + (b.x - a.x) * k / st, y: a.y + (b.y - a.y) * k / st }); }
      if (routeXY.length === 1) routePunten.push(routeXY[0]);
      // kruist het lijntje van stip p naar a de route? (stukjes route vlak bij de eigen stip tellen niet)
      const overRoute = (p, a) => { for (let i = 1; i < routeXY.length; i++) { if (!zelfdeStuk[i]) continue; const r1 = routeXY[i - 1], r2 = routeXY[i];
        if (Math.hypot(r1.x - p.x, r1.y - p.y) < 22 || Math.hypot(r2.x - p.x, r2.y - p.y) < 22) continue;
        if (kruist(p, a, r1, r2)) return true; } return false; };
      // lijntje zit vast aan een hoek of het midden van een rand van het kaartje: het punt dat de route niet kruist
      // en het dichtst bij de stip ligt (Jidde 14 dec 19:42: zwarte lijnen nooit over de route)
      const anker = ([x, y], p) => { const i = 16 * SC;
        return [[x + i, y + i], [x + KW - i, y + i], [x + i, y + KH - i], [x + KW - i, y + KH - i], [x + KW / 2, y + i], [x + KW / 2, y + KH - i], [x + i, y + KH / 2], [x + KW - i, y + KH / 2]]
          .map(([ax, ay]) => { const a = { x: ax, y: ay }; return { x: ax, y: ay, d: Math.hypot(ax - p.x, ay - p.y) + (overRoute(p, a) ? 1e4 : 0) + (Math.abs(ay - p.y) < Math.abs(ax - p.x) * 0.3 ? 400 : 0) }; })
          .sort((a, b) => a.d - b.d)[0]; };
      const opRoute = ([x, y], m = 50) => routePunten.some(p => p.x > x - m && p.x < x + KW + m && p.y > y - m && p.y < y + KH + m);
      // alle waarnemingen (fotorondjes, straal ~29 px) blijven vrij: geen kaartje erover, liefst geen lijntje erdoor (Jidde 16 dec)
      const vogelXY = []; if (kaart) for (const [n, r] of Object.entries(g.dag)) { if (g.gev.has(n)) continue; for (const t of r.tikken) if (t.lat != null) vogelXY.push(kaart.project([t.lon, t.lat])); }
      const opVogel = ([x, y], m = 40) => vogelXY.some(p => p.x > x - m && p.x < x + KW + m && p.y > y - m && p.y < y + KH + m);
      const doorVogel = (p, a) => vogelXY.some(v => { if (Math.hypot(v.x - p.x, v.y - p.y) < 40) return false; const dx = a.x - p.x, dy = a.y - p.y, l2 = dx * dx + dy * dy || 1;
        const t = Math.max(0, Math.min(1, ((v.x - p.x) * dx + (v.y - p.y) * dy) / l2)); return Math.hypot(p.x + dx * t - v.x, p.y + dy * t - v.y) < 27; });
      const zijkant = ([x]) => Math.min(x - 40, W - 40 - KW - x); // 0 = tegen de zijkant van het beeld
      const losScore = (h, i) => { // score van één kaartje op zichzelf
        const p = stipXY[i]; if (!p) return (h[1] - yMin) * 0.05 + zijkant(h) * 0.6 + (opRoute(h) ? 2e5 : 0) + (opVogel(h) ? 2e5 : 0);
        const a = anker(h, p), len = Math.hypot(a.x - p.x, a.y - p.y);
        let sc = Math.abs(len - 170) + (len < 80 ? 3000 : 0) + (len > 400 ? (len - 400) * 20 : 0); // lijntje liefst ~170 px: duidelijk, niet te lang
        sc += zijkant(h) * 0.6; // kaartjes liefst richting de zijkanten, zodat route en vogels vrij blijven (Jidde 16 dec)
        if (opVogel(h)) sc += 2e5;
        if (doorVogel(p, a)) sc += 6e4;
        if (Math.abs(a.y - p.y) < Math.abs(a.x - p.x) * 0.3) sc += 3e4;
        if (overRoute(p, a)) sc += 5e4;
        if (door(p, a, h, 20)) sc += 1e5;
        if (opRoute(h)) sc += 2e5;
        return sc;
      };
      const alleOpt = kaartjes.map((_, i) => opties.map(h => ({ h, s: losScore(h, i) })).sort((a, b) => a.s - b.s));
      const kand = alleOpt.map(l => l.slice(0, 180));
      let slots = kaartjes.map((_, i) => kand[i][0].h), beste = Infinity;
      const overlap = (a, b) => a[0] < b[0] + KW + GAT && b[0] < a[0] + KW + GAT && a[1] < b[1] + KH + GAT && b[1] < a[1] + KH + GAT;
      const zoek = (i, gekozen, som) => {
        if (som >= beste) return;
        if (i === kaartjes.length) {
          let sc = som;
          const lijnen = gekozen.map((h, k) => stipXY[k] ? [stipXY[k], anker(h, stipXY[k])] : null);
          lijnen.forEach((l, k) => { if (!l) return;
            gekozen.forEach((h, j) => { if (j !== k && door(l[0], l[1], h, -4)) sc += 1e5; });
            lijnen.forEach((m, j) => { if (j <= k || !m) return;
              if (Math.hypot(l[0].x - m[0].x, l[0].y - m[0].y) > 24 && kruist(l[0], l[1], m[0], m[1])) sc += 1e6;
              const v = Math.abs(((hoek(l) - hoek(m)) % (2 * Math.PI) + 3 * Math.PI) % (2 * Math.PI) - Math.PI);
              if (v < 0.3 || v > Math.PI - 0.3) sc += 3e4;
              if (gekozen[k][0] === gekozen[j][0] && gekozen[k][1] > gekozen[j][1] && Math.hypot(l[0].x - m[0].x, l[0].y - m[0].y) < 40) sc += 50; // zelfde plek: laagste nummer boven
            }); });
          stipXY.forEach(p => { if (p && gekozen.some(h => p.x > h[0] - 14 && p.x < h[0] + KW + 14 && p.y > h[1] - 14 && p.y < h[1] + KH + 14)) sc += 1e5; });
          if (sc < beste) { beste = sc; slots = gekozen.slice(); }
          return;
        }
        for (const { h, s: ls } of kand[i]) if (!gekozen.some(o => overlap(o, h))) zoek(i + 1, [...gekozen, h], som + ls);
      };
      zoek(0, [], 0);
      if (beste === Infinity) { slots = []; kaartjes.forEach((_, i) => { const v = alleOpt[i].find(({ h }) => !slots.some(o => overlap(o, h))) || alleOpt[i][0]; slots.push(v.h); }); }
      // CONTROLE: meet de gekozen indeling na. Lege lijst = netjes.
      const problemen = [];
      const lijnen = slots.map((h, k) => stipXY[k] ? [stipXY[k], anker(h, stipXY[k])] : null);
      slots.forEach((h, k) => slots.forEach((o, j) => { if (j > k && overlap(h, o)) problemen.push(`kaartjes ${k + 1} en ${j + 1} overlappen`); }));
      slots.forEach((h, k) => { if (opRoute(h, 30)) problemen.push(`kaartje ${k + 1} ligt te dicht op de route`); if (opVogel(h, 30)) problemen.push(`kaartje ${k + 1} ligt over een waarneming`); });
      lijnen.forEach((l, k) => { if (l && doorVogel(l[0], l[1])) problemen.push(`lijntje ${k + 1} loopt over een waarneming`); });
      lijnen.forEach((l, k) => { if (!l) return;
        const len = Math.hypot(l[0].x - l[1].x, l[0].y - l[1].y);
        if (len < 70) problemen.push(`lijntje ${k + 1} is te kort`);
        if (len > 420) problemen.push(`lijntje ${k + 1} is te lang`);
        if (Math.abs(l[1].y - l[0].y) < Math.abs(l[1].x - l[0].x) * 0.3) problemen.push(`lijntje ${k + 1} is bijna horizontaal`);
        if (overRoute(l[0], l[1])) problemen.push(`lijntje ${k + 1} loopt over de route`);
        slots.forEach((h, j) => { if (j !== k && door(l[0], l[1], h, -4)) problemen.push(`lijntje ${k + 1} loopt door kaartje ${j + 1}`); });
        lijnen.forEach((m, j) => { if (j > k && m && Math.hypot(l[0].x - m[0].x, l[0].y - m[0].y) > 24 && kruist(l[0], l[1], m[0], m[1])) problemen.push(`lijntjes ${k + 1} en ${j + 1} kruisen`); }); });
      stipXY.forEach((p, k) => { if (p && slots.some(h => p.x > h[0] - 14 && p.x < h[0] + KW + 14 && p.y > h[1] - 14 && p.y < h[1] + KH + 14)) problemen.push(`stip ${k + 1} ligt onder een kaartje`); });
      return { slots, SC, KW, KH, anker, problemen };
    }
    if (kaart && g.punten.length > 1) {
      // meerdere wandelingen ver uit elkaar (bijv. Texel met de auto ertussen): geen route, alleen de hoogtepunten (Jidde 15 dec)
      for (const st of g.stukken.length === 1 ? g.stukken : []) {
        const xy = st.map(p => kaart.project([p.lon, p.lat]));
        if (xy.length > 1) { c.save(); c.strokeStyle = BLAUW; c.lineWidth = 7; c.lineCap = 'round'; c.setLineDash([2, 15]);
          c.beginPath(); xy.forEach((p, i) => i ? c.lineTo(p.x, p.y) : c.moveTo(p.x, p.y)); c.stroke(); c.restore(); }
        const a = xy[0], b = xy[xy.length - 1];
        c.beginPath(); c.arc(a.x, a.y, 14, 0, Math.PI * 2); c.fillStyle = '#fff'; c.fill(); c.lineWidth = 6; c.strokeStyle = BLAUW; c.stroke();
        if (xy.length > 1) { c.beginPath(); c.arc(b.x, b.y, 14, 0, Math.PI * 2); c.fillStyle = BLAUW; c.fill(); c.lineWidth = 5; c.strokeStyle = '#fff'; c.stroke(); }
      }
    }
    // alle waarnemingen op de kaart als rondje met een fotootje van de soort, op de plek van de tik (Jidde 16 dec, naar idee uit
    // een andere app): mogen elkaar overlappen, zo zie je waar je welke soort zag. Geen foto: lichtblauw stipje. Gevoelige soorten nooit.
    if (kaart) {
      const lijst = [];
      for (const [n, r] of Object.entries(g.dag)) { if (g.gev.has(n)) continue;
        for (const t of r.tikken) { if (t.lat == null) continue; const p = kaart.project([t.lon, t.lat]);
          if (p.x < -30 || p.x > W + 30 || p.y < venster.top - 30 || p.y > venster.onder + 30) continue;
          lijst.push({ n, t: t.t, p }); } }
      lijst.sort((a, b) => a.t - b.t); // later gezien ligt bovenop
      const namen = [...new Set(lijst.map(x => x.n))];
      const beeld = Object.fromEntries(await Promise.all(namen.map(async n => [n, D.alle[n] && D.alle[n].foto ? await laadBeeld(D.alle[n].foto) : null])));
      const R = 25;
      for (const { n, p } of lijst) {
        schaduw(c, 6, 2, .22); bol(c, p.x, p.y, R + 4, '#fff'); geenSchaduw(c);
        if (beeld[n]) fotoIn(c, beeld[n], p.x - R, p.y - R, 2 * R, 2 * R, R, (D.alle[n] || {}).pos); else bol(c, p.x, p.y, R, '#8C9BF2');
      }
    }
    const stippen = [];
    kaartjes.forEach((n, i) => {
      const t = g.eersteTik(n);
      if (!kaart || g.gev.has(n) || !t || t.lat == null) return; // gevoelige soort: nooit een plek
      const p = kaart.project([t.lon, t.lat]); const a = anker(slots[i], p);
      c.beginPath(); c.moveTo(p.x, p.y); c.lineTo(a.x, a.y); c.lineWidth = 4; c.strokeStyle = INKT; c.stroke();
      stippen.push(p);
    });
    for (const p of stippen) { schaduw(c, 8, 2, .3); bol(c, p.x, p.y, 15, '#fff'); geenSchaduw(c); bol(c, p.x, p.y, 10, INKT); }
    const fotos = await Promise.all(kaartjes.map(n => D.alle[n] && D.alle[n].foto ? laadBeeld(D.alle[n].foto) : null));
    kaartjes.forEach((n, i) => {
      const t = g.eersteTik(n); const s = D.alle[n] || {};
      c.save(); c.translate(slots[i][0], slots[i][1]); c.scale(SC, SC); const x = 0, y = 0;
      schaduw(c, 30, 12, .28); rond(c, x, y, 250, 242, 26); c.fillStyle = '#fff'; c.fill(); geenSchaduw(c);
      fotoIn(c, fotos[i], x + 10, y + 10, 230, 150, 18, s.pos);
      bol(c, x + 42, y + 42, 22, '#fff'); bol(c, x + 42, y + 42, 18, INKT); tekst(c, String(i + 1), x + 42, y + 50, `800 22px ${FONT}`, '#fff', { align: 'center' });
      const nm = past(c, n, `700 26px ${FONT}`, g.nieuw.has(n) ? 200 : 222);
      const nw = tekst(c, nm, x + 14, y + 194, `700 26px ${FONT}`, INKT);
      if (g.nieuw.has(n)) bol(c, x + 14 + nw + 12, y + 185, 6, ORANJE);
      const eigen = veel && t && t.lat != null ? gebiedBijPlek({ lat: t.lat, lon: t.lon }) : null; // meerdere gebieden: gebied van deze waarneming
      const plek = eigen ? eigen.naam : g.gev.has(n) ? (g.gebied ? g.gebied.naam : '') : (g.plekNaam || '');
      tekst(c, past(c, `${t ? uur(t.t) : ''}${plek ? ' · ' + plek : ''}`, `500 18px ${FONT}`, 222), x + 14, y + 222, `500 18px ${FONT}`, GRIJS);
      c.restore();
    });

    // bovenpaneel
    schaduw(c, 30, 10, .15); rond(c, 24, PT, W - 48, PB - PT, 32); c.fillStyle = 'rgba(243,244,248,.97)'; c.fill(); geenSchaduw(c);
    const datum = new Date(g.start).toLocaleDateString('nl-NL', { weekday: 'long', day: 'numeric', month: 'long' }).toUpperCase();
    tekst(c, datum, 56, PT + binnen + 22, `700 22px ${FONT}`, GRIJS, { ls: '2px' });
    tr.forEach((r, i) => tekst(c, r, 56, tY + 52 + i * 66, `800 62px ${FONT}`, INKT, { ls: '-1.8px' }));
    // profiel
    rond(c, 44, rijY, 390, 196, 26); c.fillStyle = '#fff'; c.fill();
    bol(c, 100, rijY + 98, 36, '#E4E7FB'); tekst(c, (naam[0] || '?').toUpperCase(), 100, rijY + 110, `700 34px ${FONT}`, BLAUW, { align: 'center' });
    let py = rijY + 62;
    tekst(c, past(c, naam || 'Vogelaar', `700 30px ${FONT}`, 270), 156, py, `700 30px ${FONT}`, INKT); py += 34;
    const ooitR = regels(c, `${g.ooit} vogelsoorten ooit gezien`, `500 20px ${FONT}`, 262);
    ooitR.forEach((r, i) => { if (i === 0) { const nb = tekst(c, String(g.ooit), 156, py, `700 20px ${FONT}`, INKT); tekst(c, r.slice(String(g.ooit).length), 156 + nb, py, `500 20px ${FONT}`, GRIJS); } else tekst(c, r, 156, py, `500 20px ${FONT}`, GRIJS); py += 26; });
    if (g.kijk && g.nieuw.size) { bol(c, 162, py - 7, 6, ORANJE); tekst(c, `+${g.nieuw.size} nieuw vandaag`, 176, py, `600 20px ${FONT}`, '#B4561F'); }
    // tegels
    // Geen km en geen tijd op pad: die kloppen niet als je pas halverwege begint met invoeren (Jidde 18 dec)
    const tegels = [[String(g.zien.length), vandaagDag() ? 'vogelsoorten vandaag gezien' : 'vogelsoorten gezien', true], [String(g.vogels), 'vogels geteld']];
    tegels.forEach(([w, l, hl], i) => {
      const x = 448 + i * 299, y = rijY, tw = 289, th = 196;
      rond(c, x, y, tw, th, 22); c.fillStyle = hl ? BLAUW : '#fff'; c.fill();
      tekst(c, w, x + 24, y + 104, `800 ${hl ? 64 : 56}px ${FONT}`, hl ? '#fff' : INKT, { ls: '-1px' });
      regels(c, l, `${hl ? 600 : 500} 20px ${FONT}`, tw - 44).slice(0, 2).forEach((r, k) => tekst(c, r, x + 24, y + 146 + k * 25, `${hl ? 600 : 500} 20px ${FONT}`, hl ? '#fff' : GRIJS));
    });

    // onderpaneel: de hele lijst, genummerd, met "2×"
    schaduw(c, 30, 10, .15); rond(c, 24, LT, W - 48, LB - LT, 32); c.fillStyle = 'rgba(243,244,248,.97)'; c.fill(); geenSchaduw(c);
    const kw = (W - 48 - 60 - (kol - 1) * 22) / kol;
    g.zien.forEach((s, i) => {
      const k = Math.floor(i / rij), r = i % rij, x = 54 + k * (kw + 22), y = LT + 22 + r * lh + lh * .72;
      tekst(c, `${i + 1}.`, x + 30, y, `400 ${fs}px ${FONT}`, '#9EA3BD', { align: 'right' });
      const tel = `${g.aantal(s)}×`; c.font = `600 ${fs}px ${FONT}`; const tb = c.measureText(tel).width;
      const ruimte = kw - 40 - tb - 8 - (g.nieuw.has(s) ? fs * .7 : 0);
      const nm = past(c, s, `500 ${fs}px ${FONT}`, ruimte);
      const nw = tekst(c, nm, x + 38, y, `500 ${fs}px ${FONT}`, INKT);
      if (g.nieuw.has(s)) bol(c, x + 38 + nw + fs * .45, y - fs * .33, fs * .22, ORANJE);
      tekst(c, tel, x + kw, y, `600 ${fs}px ${FONT}`, BLAUW, { align: 'right' });
      c.fillStyle = '#E1E3EC'; c.fillRect(x, y + lh * .28, kw, 1);
    });

    // voetbalk
    rond(c, 24, 1560, W - 48, 110, 28); c.fillStyle = INKT; c.fill();
    const vw = tekst(c, 'roekoe', 58, 1628, `800 42px ${FONT}`, '#fff', { ls: '-0.8px' }); tekst(c, '.', 58 + vw, 1628, `800 42px ${FONT}`, ORANJE);
    tekst(c, 'Wat zie jij vandaag? Ontdek welke vogels er nu om je heen vliegen.', 290, 1606, `500 21px ${FONT}`, '#D5D8E6');
    tekst(c, (location.host + location.pathname).replace(/\/(test[^/]*\/)?(index\.html)?$/, ''), 290, 1638, `700 21px ${FONT}`, '#fff');

    if (kaart && kaart.beeld) kaart.beeld.width = kaart.beeld.height = 0;
    return naarBlob(cv);
  }

  // ---------- gedeelde stukken voor de lay-outs zonder kaart ----------
  async function canvasMet() {
    await Promise.all(['800 62px', '700 30px', '600 22px', '500 19px', '400 19px'].map(f => document.fonts.load(`${f} 'Plus Jakarta Sans'`).catch(() => {})));
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const c = cv.getContext('2d');
    c.fillStyle = ACHTER; c.fillRect(0, 0, W, H);
    schaduw(c, 14, 4, .15); rond(c, 40, 150, 186, 56, 28); c.fillStyle = '#fff'; c.fill(); geenSchaduw(c);
    const lw = tekst(c, 'roekoe', 58, 188, `800 30px ${FONT}`, INKT, { ls: '-0.6px' }); tekst(c, '.', 58 + lw, 188, `800 30px ${FONT}`, ORANJE);
    return { cv, c };
  }
  function voetbalk(c) {
    rond(c, 24, 1560, W - 48, 110, 28); c.fillStyle = INKT; c.fill();
    const vw = tekst(c, 'roekoe', 58, 1628, `800 42px ${FONT}`, '#fff', { ls: '-0.8px' }); tekst(c, '.', 58 + vw, 1628, `800 42px ${FONT}`, ORANJE);
    tekst(c, 'Wat zie jij vandaag? Ontdek welke vogels er nu om je heen vliegen.', 290, 1606, `500 21px ${FONT}`, '#D5D8E6');
    tekst(c, (location.host + location.pathname).replace(/\/(test[^/]*\/)?(index\.html)?$/, ''), 290, 1638, `700 21px ${FONT}`, '#fff');
  }
  const naarBlob = cv => new Promise((ok, fout) => cv.toBlob(b => { cv.width = cv.height = 0; b ? ok(b) : fout(new Error('leeg')); }, 'image/png'));
  const datumTekst = g => new Date(g.start).toLocaleDateString('nl-NL', { weekday: 'long', day: 'numeric', month: 'long' });
  // De hele lijst, genummerd met "2×", in een vak (x, y, b) van hooguit maxH hoog. Kolommen en letter passen zich aan.
  function lijstIn(c, g, x, y, b, maxH, opt = {}) {
    const n = g.zien.length, kol = n <= 16 ? 2 : n <= 33 ? 3 : n <= 56 ? 4 : 5, rij = Math.max(1, Math.ceil(n / kol));
    const lh = Math.min(opt.lh || 48, maxH / rij), fs = Math.max(11, Math.min(opt.fs || 27, lh * .62)), gat = kol > 2 ? 22 : 36;
    const kw = (b - (kol - 1) * gat) / kol;
    g.zien.forEach((s, i) => {
      const k = Math.floor(i / rij), r = i % rij, xx = x + k * (kw + gat), yy = y + r * lh + lh * .68;
      tekst(c, `${i + 1}.`, xx + fs * 1.1, yy, `400 ${fs * .75}px ${FONT}`, '#9EA3BD', { align: 'right' });
      const tel = `${g.aantal(s)}×`; c.font = `600 ${fs * .88}px ${FONT}`; const tb = c.measureText(tel).width;
      const vet = opt.vet === s, f = `${vet ? 800 : 500} ${fs}px ${FONT}`;
      const nm = past(c, s, f, kw - fs * 1.5 - tb - 10 - (g.nieuw.has(s) ? fs * .7 : 0));
      const nw = tekst(c, nm, xx + fs * 1.45, yy, f, INKT);
      if (g.nieuw.has(s)) bol(c, xx + fs * 1.45 + nw + fs * .45, yy - fs * .33, fs * .22, ORANJE);
      tekst(c, tel, xx + kw, yy, `600 ${fs * .88}px ${FONT}`, BLAUW, { align: 'right' });
      c.fillStyle = '#E8EAF1'; c.fillRect(xx, yy + lh * .3, kw, 1);
    });
    return rij * lh;
  }
  // tegels naast elkaar: [waarde, uitleg, blauw?, breedte-gewicht?]; de uitleg mag over twee regels
  function tegelRij(c, x, y, b, h, tegels) {
    const gat = 14, som = tegels.reduce((t, x) => t + (x[3] || 1), 0), vrij = b - gat * (tegels.length - 1);
    let xx = x;
    tegels.forEach(([w, l, hl, gew = 1]) => {
      const tw = vrij * gew / som;
      rond(c, xx, y, tw, h, 20); c.fillStyle = hl ? BLAUW : ACHTER; c.fill();
      const r = regels(c, l, `500 19px ${FONT}`, tw - 36).slice(0, 2), wy = y + h / 2 + 14 - r.length * 12;
      tekst(c, past(c, w, `800 38px ${FONT}`, tw - 36), xx + 20, wy, `800 ${w.length > 6 ? 32 : 38}px ${FONT}`, hl ? '#fff' : INKT, { ls: '-0.6px' });
      r.forEach((t, i) => tekst(c, i === 1 && regels(c, l, `500 19px ${FONT}`, tw - 36).length > 2 ? past(c, t + ' …', `500 19px ${FONT}`, tw - 36) : t, xx + 20, wy + 30 + i * 24, `500 19px ${FONT}`, hl ? '#E4E7FB' : GRIJS));
      xx += tw + gat;
    });
  }
  const fotoVan = n => D.alle[n] && D.alle[n].foto ? laadBeeld(D.alle[n].foto) : Promise.resolve(null);

  // ---------- lay-out 2: soortenlijst (ontwerp "Rustige lijst", Jidde 18 dec): geen kaart en geen plek ----------
  async function maakLijst() {
    const g = gegevens(); const naam = (localStorage.getItem(NAAM) || '').trim() || 'Vogelaar';
    const { cv, c } = await canvasMet();
    // kop
    schaduw(c, 24, 6, .08); rond(c, 24, 250, W - 48, 330, 28); c.fillStyle = '#fff'; c.fill(); geenSchaduw(c);
    tekst(c, datumTekst(g).toUpperCase(), 58, 300, `700 22px ${FONT}`, GRIJS, { ls: '1.5px' });
    tekst(c, past(c, `Een ${dagdeel(g.start, g.eind)} vogels tellen`, `800 62px ${FONT}`, W - 116), 56, 380, `800 62px ${FONT}`, INKT, { ls: '-1.5px' });
    tegelRij(c, 58, 418, W - 116, 128, [[naam, `${g.ooit} vogelsoorten ooit gezien`, false, 1.5], [String(g.zien.length), 'vogelsoorten', true], [String(g.vogels), 'vogels geteld']]);
    // drie hoogtepunten
    const hoog = keuze(g.zien).alle; const fotos = await Promise.all(hoog.map(fotoVan));
    const kb = (W - 48 - 32) / 3;
    hoog.forEach((n, i) => {
      const x = 24 + i * (kb + 16), y = 640;
      schaduw(c, 20, 6, .1); rond(c, x, y, kb, 320, 24); c.fillStyle = '#fff'; c.fill(); geenSchaduw(c);
      c.save(); rond(c, x, y, kb, 320, 24); c.clip(); fotoIn(c, fotos[i], x, y, kb, 250, 0, (D.alle[n] || {}).pos); c.restore();
      bol(c, x + 36, y + 36, 24, '#fff'); bol(c, x + 36, y + 36, 20, INKT); tekst(c, String(i + 1), x + 36, y + 44, `800 22px ${FONT}`, '#fff', { align: 'center' });
      const nm = past(c, n, `700 26px ${FONT}`, kb - 40 - (g.nieuw.has(n) ? 20 : 0)); const nw = tekst(c, nm, x + 18, y + 296, `700 26px ${FONT}`, INKT);
      if (g.nieuw.has(n)) bol(c, x + 18 + nw + 12, y + 287, 7, ORANJE);
    });
    // de hele lijst
    const top = hoog.length ? 990 : 640, maxH = 1530 - top - 44;
    const n = g.zien.length, kol = n <= 16 ? 2 : n <= 33 ? 3 : n <= 56 ? 4 : 5, h = Math.min(maxH, Math.ceil(n / kol) * 54);
    schaduw(c, 24, 6, .08); rond(c, 24, top, W - 48, h + 44, 28); c.fillStyle = '#fff'; c.fill(); geenSchaduw(c);
    lijstIn(c, g, 58, top + 22, W - 116, h, { lh: 54, fs: 29 });
    voetbalk(c);
    return naarBlob(cv);
  }

  // ---------- lay-out 3: vogel van de dag (ontwerp "Fotokaart", Jidde 18 dec): één vogel, een nagezocht feitje, de hele daglijst ----------
  // Welke vogel: je eigen keuze nr. 1; anders een nieuwe soort voor je; anders de zeldzaamste.
  function vogelVanDeDag(g) {
    const kz = keuze(g.zien);
    if (kz.eigen.length) return kz.eigen[0];
    const nw = opZeldzaamheid(g.zien).find(n => g.nieuw.has(n));
    return nw || kz.alle[0];
  }
  function feitjeVan(n) {
    const p = D.soorten && Object.values(D.soorten).find(x => x.naam === n);
    const f = p && typeof feitjesNu === 'function' ? feitjesNu(p)[0] : p && (p.feitjes || [])[0];
    return f && f.tekst ? f : null;
  }
  async function maakVogel() {
    const g = gegevens(); const naam = (localStorage.getItem(NAAM) || '').trim() || 'Vogelaar';
    const n = vogelVanDeDag(g); const s = D.alle[n] || {}; const ft = feitjeVan(n);
    const { cv, c } = await canvasMet();
    tekst(c, `${naam} · ${datumTekst(g)}`.toUpperCase(), 60, 266, `700 22px ${FONT}`, GRIJS, { ls: '1.5px' });
    tekst(c, vandaagDag() ? 'Mijn daglijst van vandaag' : `Mijn daglijst van ${new Date(g.start).toLocaleDateString('nl-NL', { day: 'numeric', month: 'long' })}`, 58, 332, `800 50px ${FONT}`, INKT, { ls: '-1.2px' });
    // fotokaart, iets scheef; zonder feitje schuift hij naar het midden
    const kx = ft ? 90 : 210, kb = 660, foto = await fotoVan(n);
    c.save(); c.translate(kx + kb / 2, 380 + 290); c.rotate(-2 * Math.PI / 180); c.translate(-(kx + kb / 2), -(380 + 290));
    schaduw(c, 40, 14, .16); rond(c, kx, 380, kb, 580, 26); c.fillStyle = '#fff'; c.fill(); geenSchaduw(c);
    fotoIn(c, foto, kx + 16, 396, kb - 32, 420, 16, s.pos);
    tekst(c, 'Mijn vogel van vandaag', kx + 22, 860, `700 19px ${FONT}`, BLAUW);
    const nm = past(c, n, `800 40px ${FONT}`, kb - 60 - (g.nieuw.has(n) ? 24 : 0)); const nw = tekst(c, nm, kx + 22, 910, `800 40px ${FONT}`, INKT, { ls: '-1px' });
    if (g.nieuw.has(n)) bol(c, kx + 22 + nw + 16, 898, 8, ORANJE);
    c.restore();
    // tekstballon met het feitje
    if (ft) {
      const bx = 640, bw = W - 50 - bx; let fs = 22, r = regels(c, ft.tekst, `500 ${fs}px ${FONT}`, bw - 48);
      while (r.length > 11 && fs > 16) { fs -= 1; r = regels(c, ft.tekst, `500 ${fs}px ${FONT}`, bw - 48); }
      const lh = fs * 1.45, bh = 24 + 30 + r.length * lh + 18;
      rond(c, bx, 430, bw, bh, 24); c.fillStyle = '#E4E7FB'; c.fill();
      c.beginPath(); c.moveTo(bx, 480); c.lineTo(bx - 16, 496); c.lineTo(bx, 512); c.fill();
      tekst(c, 'Wist je dat?', bx + 24, 470, `700 22px ${FONT}`, BLAUW);
      r.forEach((x, i) => tekst(c, x, bx + 24, 470 + 34 + i * lh, `500 ${fs}px ${FONT}`, INKT));
    }
    // de hele daglijst
    const top = 1020, maxH = 1530 - top - 26 - 80 - 18 - 22;
    const k = g.zien.length <= 16 ? 2 : g.zien.length <= 33 ? 3 : g.zien.length <= 56 ? 4 : 5, h = Math.min(maxH, Math.ceil(g.zien.length / k) * 44);
    schaduw(c, 24, 6, .08); rond(c, 24, top, W - 48, 26 + 80 + 18 + h + 22, 28); c.fillStyle = '#fff'; c.fill(); geenSchaduw(c);
    tegelRij(c, 56, top + 26, W - 112, 80, [[String(g.zien.length), 'vogelsoorten', true], [String(g.vogels), 'vogels geteld']]);
    lijstIn(c, g, 56, top + 26 + 80 + 18, W - 112, h, { lh: 44, fs: 25, vet: n });
    voetbalk(c);
    return naarBlob(cv);
  }

  const MAAK = { route: maakRoute, lijst: maakLijst, vogel: maakVogel };
  window.__dlDeel = { maak: maakRoute, maakLijst, maakVogel, gegevens, volgorde };
  return { open };
})();
