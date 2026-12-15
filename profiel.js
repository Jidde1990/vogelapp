// Tab "Jij": je eigen vogelleven in de app (Jidde 14 dec). Alles uit de telefoon zelf:
// daglijsten (vogelapp.daglijsten: per dag per soort tikken met tijd, aantal en plek) en je Waarneming-export
// (vogelapp.levenslijst: soort + eerste datum). Later komt dit ook uit je account (account.js).
const Profiel = (() => {
  const NAAM = 'vogelapp.naam';
  const st = { open: null, naamBewerk: false, alleGroepen: false, alleDagen: false, dagOpen: null, q: '' };
  let GRP = null, GRP_BEZIG = false, GEB_KLAAR = false;
  const leesNaam = () => { try { return (localStorage.getItem(NAAM) || '').trim(); } catch (e) { return ''; } };
  const aantalVan = t => t.n || 1;
  const MND = ['jan', 'feb', 'mrt', 'apr', 'mei', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dec'];
  const fmt = n => n.toLocaleString('nl-NL');

  function laadExtra() {
    if (!GRP && !GRP_BEZIG) {
      GRP_BEZIG = true;
      fetch('data/groepen.json').then(r => r.json()).then(j => { GRP = j; herteken(); }).catch(() => { GRP = { volgorde: [], groep: {}, icoon: {} }; });
    }
    if (!GEB_KLAAR) laadGebieden().then(() => { GEB_KLAAR = true; herteken(); });
  }
  function herteken() { if (location.hash.startsWith('#/jij')) { const y = scrollY; teken(false); scrollTo(0, y); } }

  // ---------- alles op een rij ----------
  function gegevens() {
    const dl = lijsten(), ll = levenslijst().soorten || {};
    const eerst = {};   // soort -> { dag, plek? }
    for (const [n, dag] of Object.entries(ll)) if (dag) eerst[n] = { dag: dag.slice(0, 10), bron: 'waarneming' };
    const dagen = [];   // { dag, soorten, vogels, gebied }
    for (const dag of Object.keys(dl).sort()) {
      const lijst = dl[dag]; const namen = Object.keys(lijst).filter(n => (lijst[n].tikken || []).length);
      if (!namen.length) continue;
      let vogels = 0; const plekken = [];
      for (const n of namen) {
        const tk = lijst[n].tikken;
        tk.forEach(t => { vogels += aantalVan(t); if (t.lat != null) plekken.push(t); });
        const p = tk.find(t => t.lat != null);
        if (!eerst[n] || dag < eerst[n].dag) eerst[n] = { dag, bron: 'daglijst', plek: p ? { lat: p.lat, lon: p.lon } : null };
      }
      const g = plekken.length && GEB_KLAAR ? meestGebied(plekken) : null;
      dagen.push({ dag, soorten: namen.length, namen, vogels, gebied: g });
    }
    return { eerst, dagen };
  }
  function meestGebied(plekken) {
    const tel = {};
    plekken.forEach(p => { const g = gebiedBijPlek(p); if (g) tel[g.id] = (tel[g.id] || 0) + 1; });
    const id = Object.keys(tel).sort((a, b) => tel[b] - tel[a])[0];
    return id ? GEB.find(g => g.id === id) : null;
  }

  // ---------- onderdelen ----------
  const slugVan = n => D.soortenlijst?.soorten?.[n]?.pagina || null;
  const pagina = n => { const s = slugVan(n); return s && D.soorten[s] ? D.soorten[s] : null; };
  const fotoVan = n => { const v = D.soortenlijst?.soorten?.[n] || {}; return v.foto ? { src: v.foto, pos: v.pos || '50% 50%' } : null; };
  const img = (n, cls = '') => { const f = fotoVan(n); return f ? `<img class="${cls}" src="${esc(f.src)}" style="object-position:${esc(f.pos)}" alt="" loading="lazy">` : `<span class="pf-letter ${cls}">${esc(n[0])}</span>`; };
  const link = n => slugVan(n) ? `#/soort/${slugVan(n)}` : null;

  function groei(eerst) {
    const data = Object.values(eerst).map(e => e.dag).sort();
    if (data.length < 2) return '';
    // per maand, de laatste 12 maanden (of sinds je eerste soort)
    const nu = new Date(); const eind = nu.getFullYear() * 12 + nu.getMonth();
    const start = Math.max(eind - 11, (() => { const d = new Date(data[0] + 'T12:00'); return d.getFullYear() * 12 + d.getMonth(); })());
    const punten = [];
    for (let m = start; m <= eind; m++) {
      const grens = `${Math.floor(m / 12)}-${String(m % 12 + 1).padStart(2, '0')}-31`;
      punten.push({ m: m % 12, n: data.filter(d => d <= grens).length });
    }
    if (punten.length < 2) return '';
    const labels = punten.map((p, i) => (punten.length <= 6 || i % 2 === 0 || i === punten.length - 1) ? MND[p.m] : '');
    return `<svg class="pf-groei" data-punten="${punten.map(p => p.n).join(',')}" role="img" aria-label="Zo groeide je lijst per maand"></svg>
      <div class="pf-mnd">${labels.map(l => `<span>${l}</span>`).join('')}</div>`;
  }
  function tekenGroei() {
    const s = document.querySelector('.pf-groei'); if (!s) return;
    const v = s.dataset.punten.split(',').map(Number), w = s.clientWidth || 320, h = 104, max = Math.max(...v, 1), min = Math.min(...v);
    const y = n => h - 8 - (n - min) / Math.max(max - min, 1) * (h - 20);
    const pt = v.map((n, i) => [6 + i / (v.length - 1) * (w - 12), y(n)]);
    const d = pt.map((q, i) => (i ? 'L' : 'M') + q[0].toFixed(1) + ' ' + q[1].toFixed(1)).join(' ');
    const [lx, ly] = pt[pt.length - 1];
    s.setAttribute('viewBox', `0 0 ${w} ${h}`);
    s.innerHTML = `<path d="${d} L${w - 6} ${h} L6 ${h}Z" class="pf-vlak"/><path d="${d}" class="pf-lijn"/><circle cx="${lx}" cy="${ly}" r="5" class="pf-stip"/>`;
  }

  function nogTeOntdekken(gezien, dagen) {
    // Je vaakst bezochte gebied, anders heel Nederland. Alleen soorten met minstens 'goede kans' deze maand.
    const tel = {}; dagen.forEach(d => { if (d.gebied) tel[d.gebied.id] = (tel[d.gebied.id] || 0) + 1; });
    const gid = Object.keys(tel).sort((a, b) => tel[b] - tel[a])[0];
    const g = gid && GEB ? GEB.find(x => x.id === gid) : null;
    const gev = new Set(D.gevoelig?.soorten || []);
    let lijst = [];
    if (g && g.kans) lijst = Object.entries(g.kans).map(([n, k]) => ({ n, k, waar: g.naam }));
    else lijst = Object.values(D.alle).filter(s => s.kans != null).map(s => ({ n: s.naam, k: s.kans, waar: 'In heel Nederland' }));
    return lijst.filter(x => x.k >= 20 && !gezien.has(x.n) && !gev.has(x.n) && D.alle[x.n]).sort((a, b) => b.k - a.k).slice(0, 4);
  }

  function perGroep(gezien) {
    if (!GRP || !GRP.volgorde.length) return [];
    const rij = {};
    for (const [n, v] of Object.entries(D.soortenlijst?.soorten || {})) {
      if (!v.status || v.status === 'Zeldzame gast' || !GRP.groep[n] || !D.alle[n]) continue;
      const g = GRP.groep[n]; (rij[g] ||= { n: g, alle: [], gezien: 0 }).alle.push(n);
      if (gezien.has(n)) rij[g].gezien++;
    }
    return GRP.volgorde.map(g => rij[g]).filter(r => r && r.alle.length >= 3 && r.gezien > 0)
      .sort((a, b) => b.gezien / b.alle.length - a.gezien / a.alle.length || b.gezien - a.gezien);
  }

  // grootte "Ongeveer 9 cm." / "115 tot 127 cm, spanwijdte ..." -> [min, max] in cm
  function cm(n) {
    const t = (pagina(n)?.grootte || '').split(/[,:]/)[0].replace(/(\d),(\d)/g, '$1.$2');
    if (!/cm/.test(t)) return null;
    const getal = t.match(/\d+(\.\d+)?/g); if (!getal) return null;
    const g = getal.map(Number); return [g[0], g[g.length - 1]];
  }
  function weetjes(gezien, dagen) {
    const uit = [];
    const namen = [...gezien];
    // Verre reiziger: soort op je lijst die van de toendra of uit Siberië komt (tekst van de soortpagina, Zo reist hij)
    const ver = ['Siberië', 'toendra', 'Groenland', 'Afrika', 'Rusland', 'Scandinavië'];
    let reiziger = null;
    for (const w of ver) { reiziger = namen.find(n => (pagina(n)?.zo_reist?.tekst || '').includes(w)); if (reiziger) break; }
    if (reiziger) {
      const zin = pagina(reiziger).zo_reist.tekst.split(/(?<=\.)\s/)[0];
      uit.push(`<a class="pf-wk" href="${link(reiziger)}">${img(reiziger, 'pf-wfoto')}<p>Een verre reiziger op jouw lijst: de <b>${esc(reiziger.toLowerCase())}</b>. ${esc(zin)}</p></a>`);
    }
    const maat = namen.map(n => ({ n, c: cm(n) })).filter(x => x.c);
    if (maat.length >= 2) {
      const klein = maat.reduce((a, b) => b.c[0] < a.c[0] ? b : a), groot = maat.reduce((a, b) => b.c[1] > a.c[1] ? b : a);
      if (klein.n !== groot.n) uit.push(`<div class="pf-wk"><span class="pf-duo">${img(klein.n)}${img(groot.n)}</span><p>Je kleinste vogel is de <b>${esc(klein.n.toLowerCase())}</b> (${fmt(klein.c[0])} cm), je grootste de <b>${esc(groot.n.toLowerCase())}</b> (${klein.c[0] === groot.c[1] ? '' : 'tot '}${fmt(groot.c[1])} cm).</p></div>`);
    }
    if (dagen.length >= 2) {
      const top = dagen.reduce((a, b) => b.soorten > a.soorten ? b : a);
      uit.push(`<div class="pf-wk"><p><b>Je mooiste dag:</b> ${esc(datumLang(top.dag))}${top.gebied ? ` in ${esc(top.gebied.naam)}` : ''}, met ${top.soorten} vogelsoorten.</p></div>`);
    }
    let eerste = 0; try { eerste = (JSON.parse(localStorage.getItem('vogelapp.eerste') || '[]')).length; } catch (e) {}
    if (eerste) uit.push(`<div class="pf-wk"><p><b>${eerste === 1 ? 'Eén keer' : eerste + ' keer'} was jij de eerste</b> die een bijzondere vogel die dag in dat gebied zag.</p></div>`);
    return uit;
  }
  const datumLang = iso => new Date(iso + 'T12:00').toLocaleDateString('nl-NL', { day: 'numeric', month: 'long' });

  function plekken(dagen) {
    const per = {};
    dagen.forEach(d => { if (!d.gebied) return; const p = per[d.gebied.id] ||= { naam: d.gebied.naam, id: d.gebied.id, dagen: 0, soorten: new Set() }; p.dagen++; d.namen.forEach(n => p.soorten.add(n)); });
    return Object.values(per).sort((a, b) => b.dagen - a.dagen || b.soorten.size - a.soorten.size);
  }


  // Soorten dit jaar: alles wat je dit jaar op een daglijst telde, plus Waarneming-soorten met eerste datum dit jaar
  function soortenDitJaar(jaar) {
    const set = new Set();
    for (const [dag, l] of Object.entries(lijsten())) if (dag.startsWith(jaar)) Object.keys(l).forEach(n => { if ((l[n].tikken || []).length) set.add(n); });
    for (const [n, d] of Object.entries(levenslijst().soorten || {})) if ((d || '').startsWith(jaar)) set.add(n);
    return set.size;
  }
  const dagNaam = iso => new Date(iso + 'T12:00').toLocaleDateString('nl-NL', { weekday: 'short', day: 'numeric', month: 'short', year: iso.slice(0, 4) === vandaagStr().slice(0, 4) ? undefined : 'numeric' }).replace(/\./g, '');

  // Afgeronde daglijsten (vandaag loopt nog): datum, plek, aantallen. Tik = welke soorten.
  function daglijstenBlok(dagen, pl, vogels) {
    const af = dagen.filter(d => d.dag !== vandaagStr()).reverse();
    if (!af.length) return `<section><h2 class="pf-h">Jouw daglijsten</h2><div class="pf-kaart pf-leegdag">
      <p>${dagen.length ? 'Je daglijst van vandaag komt hier te staan zodra de dag voorbij is.' : 'Je hebt nog geen daglijst opgeslagen. Tel je vogels op een daglijst, dan zie je hier per dag waar je was en wat je zag.'}</p>
      ${dagen.length ? '' : '<a class="knop-donker" href="#/daglijst">Begin een daglijst</a>'}</div></section>`;
    const dl = lijsten(); const toon = st.alleDagen ? af : af.slice(0, 5);
    return `<section><h2 class="pf-h">Jouw daglijsten</h2>
      <p class="pf-sub">${fmt(dagen.length)} dag${dagen.length === 1 ? '' : 'en'} op pad · ${fmt(vogels)} vogels geteld${pl.length ? ` · ${pl.length} vogelgebied${pl.length === 1 ? '' : 'en'}` : ''}</p>
      <div class="pf-kaart pf-rijen">${toon.map(d => {
        const open = st.dagOpen === d.dag;
        const soorten = open ? Object.entries(dl[d.dag]).filter(([, r]) => (r.tikken || []).length)
          .sort((a, b) => a[1].eerste - b[1].eerste).map(([n, r]) => [n, r.tikken.reduce((x, t) => x + aantalVan(t), 0)]) : [];
        return `<button class="pf-gr pf-dag" data-pfdag="${d.dag}" aria-expanded="${open}"><span class="pf-rij"><span class="pf-t"><b>${esc(dagNaam(d.dag))}</b><span>${d.gebied ? esc(d.gebied.naam) : 'Buiten een vogelgebied'}</span></span><span class="pf-tel">${d.soorten} <small>soorten</small><br><small>${fmt(d.vogels)} vogels</small></span></span></button>
          ${open ? `<div class="pf-daglijst">${soorten.map(([n, a]) => `<span><a ${link(n) ? `href="${link(n)}"` : ''}>${esc(n)}</a><i>${a} gezien</i></span>`).join('')}</div>` : ''}`;
      }).join('')}${af.length > 5 ? `<button class="pf-link pf-meer" data-actie="pf-dagen">${st.alleDagen ? 'Minder daglijsten' : `Alle ${af.length} daglijsten`}</button>` : ''}</div></section>`;
  }

  // "Waar zag ik hem ook alweer?" Zoeken in je eigen soorten, kaartje met je eigen waarnemingen.
  function zoekBlok(gezien) {
    if (!gezien.size) return '';
    return `<section><h2 class="pf-h">Waar zag ik hem?</h2>
      <label class="veld pf-zoek">Zoek in jouw vogelsoorten<input id="pfzoek" type="search" placeholder="Typ een naam, bijv. “ijsvogel”" autocomplete="off" value="${esc(st.q)}"></label>
      <div class="pf-kaart pf-rijen pf-zoekuit" id="pfzoekuit"${st.q ? '' : ' hidden'}>${st.q ? zoekRijen(st.q) : ''}</div></section>`;
  }
  function waarnemingen(n) {
    const uit = [];
    for (const [dag, l] of Object.entries(lijsten())) (l[n]?.tikken || []).forEach(t => uit.push({ dag, t: t.t, n: aantalVan(t), lat: t.lat, lon: t.lon }));
    return uit.sort((a, b) => b.t - a.t);
  }
  function zoekRijen(q) {
    q = q.trim().toLowerCase(); if (!q) return '';
    const { eerst } = gegevens();
    const namen = Object.keys(eerst).filter(n => n.toLowerCase().includes(q)).sort((a, b) => (a.toLowerCase().startsWith(q) ? 0 : 1) - (b.toLowerCase().startsWith(q) ? 0 : 1) || a.localeCompare(b, 'nl')).slice(0, 8);
    if (!namen.length) return `<p class="pf-geen">Geen soort in jouw lijst gevonden met “${esc(q)}”.</p>`;
    return namen.map(n => {
      const w = waarnemingen(n), met = w.filter(x => x.lat != null).length;
      const regel = w.length ? `${w.length}× geteld · laatst ${esc(datumKort(w[0].dag))}` : `Uit je Waarneming-lijst · eerst ${esc(datumKort(eerst[n].dag))}`;
      return `<button class="pf-gr" data-pfkaart="${esc(n)}"><span class="pf-rij">${img(n, 'pf-d')}<span class="pf-t"><b>${esc(n)}</b><span>${regel}</span></span><span class="pf-kaartknop">${met ? 'Kaart' : 'Bekijk'}</span></span></button>`;
    }).join('');
  }

  // ---------- kaartje met je eigen waarnemingen (zelfde stijl als de soortkaart) ----------
  let ml = null, basis = null, laag = null, kaart = null;
  const laadMapLibre = () => ml || (ml = new Promise((ok, nee) => {
    if (window.maplibregl) return ok();
    const css = document.createElement('link'); css.rel = 'stylesheet'; css.href = 'lib/maplibre/maplibre-gl.css'; document.head.appendChild(css);
    const sc = document.createElement('script'); sc.src = 'lib/maplibre/maplibre-gl.js'; sc.onload = ok; sc.onerror = () => { ml = null; nee(); }; document.head.appendChild(sc);
  }));
  const laadBasis = () => basis ? Promise.resolve(basis) : fetch('soortkaart-basis.json').then(r => r.json()).then(b => (basis = b));
  const KRUIS = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';
  async function openKaart(n) {
    const w = waarnemingen(n), punten = w.filter(x => x.lat != null);
    if (!laag) {
      laag = document.createElement('div'); laag.className = 'sk-groot pf-groot'; laag.hidden = true;
      laag.innerHTML = `<div class="sk-gkaart"></div><button class="sk-dicht" aria-label="Sluit de kaart">${KRUIS}</button><div class="sk-gkop"></div><div class="sk-gkaartje" hidden></div>`;
      document.body.appendChild(laag);
      laag.querySelector('.sk-dicht').onclick = () => history.back();
      addEventListener('popstate', () => { if (!laag.hidden) sluitKaart(); });
    }
    laag.querySelector('.sk-gkop').innerHTML = `<b>${esc(n)}</b><span>${punten.length ? `${punten.length === 1 ? 'Jouw waarneming' : `Jouw ${punten.length} waarnemingen`}` : 'Nog geen plek bekend'}</span>`;
    const kj = laag.querySelector('.sk-gkaartje'); kj.hidden = true;
    laag.hidden = false; requestAnimationFrame(() => laag.classList.add('open'));
    document.documentElement.classList.add('sk-vast'); history.pushState({ pfKaart: 1 }, '', location.href);
    const doel = laag.querySelector('.sk-gkaart');
    if (!punten.length) {
      if (kaart) { kaart.remove(); kaart = null; }
      const e = gegevens().eerst[n];
      doel.innerHTML = `<p class="sk-fout">${w.length ? 'Bij deze waarnemingen is geen plek bewaard.' : `Volgens je Waarneming-lijst zag je hem voor het eerst op ${esc(datumLang(e.dag))} ${esc(e.dag.slice(0, 4))}. Die lijst bewaart geen plek. Tel je hem op een daglijst, dan zie je hem hier op de kaart.`}</p>`;
      return;
    }
    try { await Promise.all([laadMapLibre(), laadBasis()]); } catch (e) { doel.innerHTML = '<p class="sk-fout">De kaart kon niet laden. Controleer je internet.</p>'; return; }
    if (laag.hidden) return;
    if (kaart) { kaart.remove(); kaart = null; } doel.innerHTML = '';
    const xs = punten.map(p => p.lon), ys = punten.map(p => p.lat);
    kaart = new maplibregl.Map({ container: doel,
      style: { version: 8, glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf', sources: { omt: { type: 'vector', url: 'https://tiles.openfreemap.org/planet' } }, layers: basis },
      attributionControl: { compact: true }, bounds: [[Math.min(...xs) - 0.01, Math.min(...ys) - 0.01], [Math.max(...xs) + 0.01, Math.max(...ys) + 0.01]],
      fitBoundsOptions: { padding: { top: 90, bottom: 140, left: 40, right: 40 }, maxZoom: 13 }, dragRotate: false, pitchWithRotate: false, touchPitch: false });
    kaart.touchZoomRotate.disableRotation();
    typeof herstelTegels === 'function' && herstelTegels(kaart);
    kaart.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'bottom-right');
    kaart.on('load', () => {
      // Waarnemingen dicht bij elkaar samen in één bolletje met het aantal; tik = inzoomen
      kaart.addSource('mijn', { type: 'geojson', cluster: true, clusterRadius: 28, clusterMaxZoom: 15, data: { type: 'FeatureCollection', features: punten.map((p, i) => ({ type: 'Feature', properties: { i }, geometry: { type: 'Point', coordinates: [p.lon, p.lat] } })) } });
      kaart.addLayer({ id: 'groep', type: 'circle', source: 'mijn', filter: ['has', 'point_count'], paint: { 'circle-radius': ['step', ['get', 'point_count'], 13, 5, 16, 20, 20], 'circle-color': '#5466E8', 'circle-stroke-color': '#fff', 'circle-stroke-width': 2.5 } });
      kaart.addLayer({ id: 'groep-n', type: 'symbol', source: 'mijn', filter: ['has', 'point_count'], layout: { 'text-field': ['get', 'point_count'], 'text-font': ['Noto Sans Bold'], 'text-size': 12, 'text-allow-overlap': true }, paint: { 'text-color': '#fff' } });
      kaart.addLayer({ id: 'mijn', type: 'circle', source: 'mijn', filter: ['!', ['has', 'point_count']], paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 6, 6, 12, 8], 'circle-color': '#5466E8', 'circle-stroke-color': '#fff', 'circle-stroke-width': 2 } });
      kaart.on('click', 'groep', async e => {
        const f = e.features[0]; const z = await kaart.getSource('mijn').getClusterExpansionZoom(f.properties.cluster_id);
        kaart.easeTo({ center: f.geometry.coordinates, zoom: z + 0.3 });
      });
      ['mijn', 'groep'].forEach(l => { kaart.on('mouseenter', l, () => { kaart.getCanvas().style.cursor = 'pointer'; }); kaart.on('mouseleave', l, () => { kaart.getCanvas().style.cursor = ''; }); });
      kaart.on('click', e => {
        if (kaart.queryRenderedFeatures(e.point, { layers: ['groep'] }).length) { kj.hidden = true; return; }
        const f = kaart.queryRenderedFeatures(e.point, { layers: ['mijn'] })[0];
        if (!f) { kj.hidden = true; return; }
        const p = punten[f.properties.i], g = GEB_KLAAR ? gebiedBijPlek(p) : null;
        const tijd = new Date(p.t).toLocaleTimeString('nl-NL', { hour: '2-digit', minute: '2-digit' });
        kj.innerHTML = `<div class="sk-gk-tekst"><span class="sk-gk-datum">${esc(datumLang(p.dag))} ${esc(p.dag.slice(0, 4))} · ${esc(tijd)}</span><b>${g ? esc(g.naam) : 'Buiten een vogelgebied'}</b><span>${p.n} gezien</span></div>`;
        kj.hidden = false;
      });
      if (punten.length === 1) kaart.once('idle', () => kaart.fire('click', { point: kaart.project([punten[0].lon, punten[0].lat]) }));
    });
  }
  function sluitKaart() {
    laag.classList.remove('open'); document.documentElement.classList.remove('sk-vast');
    setTimeout(() => { if (!laag.classList.contains('open')) laag.hidden = true; }, 250);
  }

  // ---------- scherm ----------
  function scherm() {
    if (!D.alle || !D.soortenlijst) return '<section class="pf-kop"><div class="streep"></div><h1>Jij</h1></section>'; // data nog niet binnen
    laadExtra();
    const naam = leesNaam();
    const { eerst, dagen } = gegevens();
    const gezien = new Set(Object.keys(eerst).filter(n => D.alle[n] || D.soortenlijst?.soorten?.[n]));
    const totaal = Object.keys(eerst).length;
    const kop = `<section class="pf-kop"><div class="streep"></div><h1>${naam ? `Hoi ${esc(naam)}` : 'Jij'}</h1>
      ${dagen.length ? `<p class="sub">Vogelt met de app sinds ${esc(datumLang(dagen[0].dag))}${dagen[0].dag.slice(0, 4) !== vandaagStr().slice(0, 4) ? ' ' + dagen[0].dag.slice(0, 4) : ''}</p>` : ''}</section>`;
    const account = typeof Account !== 'undefined' ? Account.blok() : '';
    if (!totaal) return kop + account + `<section class="pf-leeg">
        <p>Hier zie je straks alles over jouw vogels: hoeveel soorten je zag, wat nieuw was en wat je nog kunt ontdekken.</p>
        <a class="knop-donker breed" href="#/daglijst">Begin een daglijst</a>
        <label class="knop-wit-rand pf-breed">Laad je Waarneming-lijst in<input id="export" type="file" accept=".csv,text/csv" hidden></label>
        ${UI.importMelding ? `<span class="import-melding">${esc(UI.importMelding)}</span>` : ''}
      </section>` + instellingen(naam);

    // "+N nieuw": de laatste 30 dagen, of anders dit jaar; niet tonen als het gelijk is aan je hele lijst
    const grens = new Date(Date.now() - 30 * 864e5).toLocaleDateString('sv-SE'), jaar = vandaagStr().slice(0, 4);
    const recent = Object.values(eerst).filter(e => e.dag >= grens).length;
    const plus = recent && recent < totaal ? `<b>+${recent} nieuw</b> in de laatste 30 dagen` : '';
    const ditJaar = soortenDitJaar(jaar);
    const vogels = dagen.reduce((s, d) => s + d.vogels, 0);
    const pl = plekken(dagen);
    const nieuw = Object.entries(eerst).filter(([n]) => D.alle[n]).sort((a, b) => b[1].dag.localeCompare(a[1].dag)).slice(0, 8);
    const te = nogTeOntdekken(gezien, dagen);
    const grp = perGroep(gezien);
    const wk = weetjes(gezien, dagen);

    return kop + account + `
    <section class="pf-kaart pf-lijst">
      <div class="pf-getallen">
        <div class="pf-getal"><b>${fmt(totaal)}</b><span>vogelsoort${totaal === 1 ? '' : 'en'} ooit gezien</span></div>
        <div class="pf-getal pf-jaar"><b>${fmt(ditJaar)}</b><span>in ${jaar}</span></div>
      </div>
      ${plus ? `<p class="pf-plus">${plus}</p>` : ''}
      ${groei(eerst)}
    </section>
    ${daglijstenBlok(dagen, pl, vogels)}
    ${zoekBlok(gezien)}
    ${nieuw.length ? `<section><h2 class="pf-h">Laatst nieuw voor jou</h2><div class="pf-strip">${nieuw.map(([n, e]) => {
      const g = e.plek && GEB_KLAAR ? gebiedBijPlek(e.plek) : null; const l = link(n);
      return `<a class="pf-vk" ${l ? `href="${l}"` : ''}><span class="pf-f">${img(n)}</span><b>${esc(n)}</b><span>${esc(datumKort(e.dag))}${g ? ' · ' + esc(g.naam) : e.bron === 'waarneming' ? ' · Waarneming' : ''}</span></a>`;
    }).join('')}</div></section>` : ''}
    ${te.length ? `<section><h2 class="pf-h">Nog te ontdekken deze maand</h2><div class="pf-kaart pf-rijen">${te.map(x => `<a class="pf-rij" ${link(x.n) ? `href="${link(x.n)}"` : ''}>${img(x.n, 'pf-d')}<span class="pf-t"><b>${esc(x.n)}</b><span>${esc(x.waar)}</span></span><span class="pf-kans">${woord(x.k)}</span></a>`).join('')}</div></section>` : ''}
    ${grp.length ? `<section><h2 class="pf-h">Jouw lijst per groep</h2><div class="pf-kaart pf-rijen">${(st.alleGroepen ? grp : grp.slice(0, 6)).map(r => {
      const open = st.open === r.n; const mist = r.alle.filter(n => !gezien.has(n)).sort((a, b) => (D.alle[b]?.kans ?? 0) - (D.alle[a]?.kans ?? 0));
      return `<button class="pf-gr" data-pfgroep="${esc(r.n)}" aria-expanded="${open}"><span class="pf-rij">${GRP.icoon[r.n] ? `<img class="pf-ico" src="${GRP.icoon[r.n]}" alt="">` : ''}<span class="pf-t"><b>${esc(r.n)}</b><span class="pf-balk"><i style="width:${Math.round(r.gezien / r.alle.length * 100)}%"></i></span></span><span class="pf-tel">${r.gezien} <small>van ${r.alle.length}</small></span></span></button>
        ${open ? `<div class="pf-mist">${mist.length ? `Nog niet gezien: ${mist.slice(0, 8).map(n => link(n) ? `<a href="${link(n)}">${esc(n)}</a>` : esc(n)).join(', ')}${mist.length > 8 ? ` en nog ${mist.length - 8}` : ''}` : 'Je hebt ze allemaal gezien!'}</div>` : ''}`;
    }).join('')}${grp.length > 6 ? `<button class="pf-link pf-meer" data-actie="pf-groepen">${st.alleGroepen ? 'Minder groepen' : `Alle ${grp.length} groepen`}</button>` : ''}</div><p class="bron">Telt de vogels die je in Nederland ieder jaar kunt zien. Tik op een groep om te zien welke je nog mist.</p></section>` : ''}
    ${wk.length ? `<section><h2 class="pf-h">Leuk om te weten</h2><div class="pf-weet">${wk.join('')}</div></section>` : ''}
    ${pl.length ? `<section><h2 class="pf-h">Jouw plekken</h2><div class="pf-kaart pf-rijen">${pl.slice(0, 5).map(p => `<a class="pf-plek" href="ontdek/?g=${esc(p.id)}"><b>${esc(p.naam)}</b><span>${p.dagen} dag${p.dagen === 1 ? '' : 'en'} · ${p.soorten.size} soorten</span></a>`).join('')}</div></section>` : ''}
    ${instellingen(naam)}`;
  }

  function instellingen(naam) {
    const ll = levenslijst(); const n = Object.keys(ll.soorten || {}).length;
    return `<section><h2 class="pf-h">Instellingen</h2><div class="pf-kaart pf-rijen">
      <div class="pf-inst"><b>Je naam</b>${st.naamBewerk
        ? `<form class="pf-naamform" data-pfnaam><input id="pfnaam" value="${esc(naam)}" maxlength="30" autocomplete="given-name" aria-label="Je naam"><button class="knop-donker">Bewaar</button></form>`
        : `<button class="pf-link" data-actie="pf-naam">${naam ? esc(naam) : 'Vul in'}</button>`}</div>
      <div class="pf-inst"><b>Waarneming-lijst</b><label class="pf-link">${n ? `${n} soorten · ${esc(datumKort(ll.ingeladen))}` : 'Inladen'}<input id="export" type="file" accept=".csv,text/csv" hidden></label></div>
      ${UI.importMelding ? `<span class="import-melding">${esc(UI.importMelding)}</span>` : ''}
      ${typeof Account !== 'undefined' ? Account.instellingen() : ''}
    </div><p class="bron">${typeof Account !== 'undefined' && Account.ingelogd() ? 'Je lijst staat veilig in je account en op deze telefoon.' : 'Alles blijft op deze telefoon.'} Je naam staat ook op de afbeelding als je een daglijst deelt.</p></section>`;
  }

  function na() { tekenGroei(); }
  addEventListener('resize', () => { if (location.hash.startsWith('#/jij')) tekenGroei(); });
  document.addEventListener('click', e => {
    const g = e.target.closest('[data-pfgroep]');
    if (g) { st.open = st.open === g.dataset.pfgroep ? null : g.dataset.pfgroep; herteken(); return; }
    const dg = e.target.closest('[data-pfdag]');
    if (dg) { st.dagOpen = st.dagOpen === dg.dataset.pfdag ? null : dg.dataset.pfdag; herteken(); return; }
    if (e.target.closest('[data-actie="pf-dagen"]')) { st.alleDagen = !st.alleDagen; herteken(); return; }
    const kb = e.target.closest('[data-pfkaart]');
    if (kb) { openKaart(kb.dataset.pfkaart); return; }
    if (e.target.closest('[data-actie="pf-groepen"]')) { st.alleGroepen = !st.alleGroepen; herteken(); return; }
    if (e.target.closest('[data-actie="pf-naam"]')) { st.naamBewerk = true; herteken(); const i = $('#pfnaam'); if (i) { i.focus(); i.select(); } }
  });
  document.addEventListener('input', e => {
    if (e.target.id !== 'pfzoek') return;
    st.q = e.target.value; const uit = $('#pfzoekuit'); if (!uit) return;
    uit.innerHTML = zoekRijen(st.q); uit.hidden = !st.q.trim();
  });
  document.addEventListener('submit', e => {
    if (!e.target.matches('[data-pfnaam]')) return;
    e.preventDefault();
    const v = ($('#pfnaam')?.value || '').trim().slice(0, 30);
    try { v ? localStorage.setItem(NAAM, v) : localStorage.removeItem(NAAM); } catch (x) {}
    st.naamBewerk = false; herteken();
    if (typeof Account !== 'undefined') Account.bewaarNaam(v);
  });
  return { scherm, na };
})();
