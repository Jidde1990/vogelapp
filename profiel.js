// Tab "Jij": je eigen vogelleven in de app (Jidde 14 dec). Alles uit de telefoon zelf:
// daglijsten (vogelapp.daglijsten: per dag per soort tikken met tijd, aantal en plek) en je Waarneming-export
// (vogelapp.levenslijst: soort + eerste datum). Later komt dit ook uit je account (account.js).
const Profiel = (() => {
  const NAAM = 'vogelapp.naam';
  const st = { open: null, naamBewerk: false, alleGroepen: false, alleDagen: false, dagOpen: null, maandOpen: new Set(), q: '', exact: false, balkGetoond: false };
  // Snelheid (Jidde 15 dec, een jaar aan daglijsten): opgeslagen lijsten één keer inlezen en per soort indexeren,
  // pas opnieuw als er echt iets veranderd is. Voorheen las elke soort de hele opslag opnieuw (1,1 s bij 160 dagen).
  const C = { ruw: null, dl: {}, idx: null, eruw: null, ep: null, gsleutel: null, g: null };
  // Voorbeeld (Jidde 19 dec 17:15): zonder account en zonder daglijst staat onder het blauwe blok een wazige pagina met verzonnen vogels
  let VB = false;
  function voorbeeldDL() {
    const dl = {}, nu = new Date();
    const dagen = [[3, 52.405, 4.585, ['Koolmees', 'Pimpelmees', 'Merel', 'Roodborst', 'Vink', 'Kuifmees', 'Goudhaan', 'Boomkruiper', 'Grote bonte specht', 'Buizerd']],
      [10, 52.43, 5.32, ['Grauwe gans', 'Brandgans', 'Wilde eend', 'Smient', 'Wintertaling', 'Grote zilverreiger', 'Blauwe reiger', 'Aalscholver', 'Kievit', 'Zeearend', 'Bruine kiekendief']],
      [17, 52.40, 4.59, ['Ekster', 'Gaai', 'Houtduif', 'Winterkoning', 'Boomklever', 'Staartmees', 'IJsvogel', 'Sperwer']]];
    for (const [terug, lat, lon, namen] of dagen) {
      const d = new Date(nu); d.setDate(d.getDate() - terug); const dag = d.toISOString().slice(0, 10), t0 = d.setHours(9, 0, 0, 0);
      dl[dag] = {}; namen.forEach((n, i) => { dl[dag][n] = { tikken: [{ t: t0 + i * 240000, n: 1 + (i % 3), lat: lat + i * 0.0012, lon: lon + i * 0.0009 }] }; });
    }
    return dl;
  }
  function leesDL() { const ruw = VB ? '#voorbeeld' : localStorage.getItem('vogelapp.daglijsten') || ''; if (ruw !== C.ruw) { C.ruw = ruw; C.dl = VB ? voorbeeldDL() : lijsten(); C.idx = null; C.g = null; AW = null; } return C.dl; }
  let GRP = null, GRP_BEZIG = false, ZZ = null, ZZ_BEZIG = false, GEB_KLAAR = false, PL = null, PL_BEZIG = false;
  // Buiten een vogelgebied: de dichtstbijzijnde plaats (ontdek/plaatsen.json: [naam, lon, lat, inwoners]); verder dan 3 km = "bij <plaats>" (Jidde 15 dec)
  function plaatsBij(p) {
    if (!PL || !p || p.lat == null) return null;
    const c = Math.cos(p.lat * Math.PI / 180); let best = null, bd = Infinity;
    for (const [naam, lon, lat] of PL) { const dx = (lon - p.lon) * c, dy = lat - p.lat, d = dx * dx + dy * dy; if (d < bd) { bd = d; best = naam; } }
    return best ? (Math.sqrt(bd) * 111 > 3 ? 'bij ' + best : best) : null;
  }
  const leesNaam = () => { try { return (localStorage.getItem(NAAM) || '').trim(); } catch (e) { return ''; } };
  const aantalVan = t => t.n || 1;
  const fmt = n => n.toLocaleString('nl-NL');

  function laadExtra() {
    if (!GRP && !GRP_BEZIG) {
      GRP_BEZIG = true;
      fetch('data/groepen.json').then(r => r.json()).then(j => { GRP = j; herteken(); }).catch(() => { GRP = { volgorde: [], groep: {}, icoon: {} }; });
    }
    if (!GEB_KLAAR) laadGebieden().then(() => { GEB_KLAAR = true; herteken(); });
    if (!ZZ && !ZZ_BEZIG) { ZZ_BEZIG = true; fetch('data/zeldzaamheid.json').then(r => r.json()).then(j => { ZZ = j; herteken(); }).catch(() => { ZZ_BEZIG = false; }); }
    if (!PL && !PL_BEZIG) { PL_BEZIG = true; fetch('ontdek/plaatsen.json').then(r => r.json()).then(j => { PL = j; herteken(); }).catch(() => { PL_BEZIG = false; }); }
  }
  function herteken() { if (location.hash.startsWith('#/jij')) { const y = scrollY; teken(false); scrollTo(0, y); } }

  // ---------- alles op een rij ----------
  function gegevens() {
    const sleutel = (localStorage.getItem('vogelapp.levenslijst') || '').length + '|' + GEB_KLAAR + '|' + !!PL;
    leesDL(); if (C.g && C.gsleutel === sleutel) return C.g;
    C.gsleutel = sleutel; return (C.g = gegevensNieuw());
  }
  function gegevensNieuw() {
    const dl = leesDL(), ll = levenslijst().soorten || {};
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
      const mid = plekken.length ? plekken[Math.floor(plekken.length / 2)] : null;
      dagen.push({ dag, soorten: namen.length, namen, vogels, gebied: g, plaats: g ? null : plaatsBij(mid) });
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

  // Eén groep: balk + uitklapbare lijst met alle soorten, gezien (met datum) of nog niet (Jidde 15 dec).
  // Openen en sluiten gebeurt ter plekke, zonder de pagina opnieuw op te bouwen.
  function groepRij(r, i, gezien, eerst) {
    const open = st.open === r.n;
    // Zeldzaamste bovenaan: meldingen per jaar in heel Nederland (data/zeldzaamheid.json, niet je eigen plek); gezien en nog niet door elkaar (Jidde 15/16 dec)
    const zz = n => ZZ?.[n] ?? 0;
    const lijst = [...r.alle].sort((a, b) => zz(a) - zz(b) || a.localeCompare(b, 'nl'));
    const soort = (n, ja) => { const l = link(n); return `<${l ? `a href="${l}"` : 'span'} class="pf-gs${ja ? ' ja' : ''}"><b>${esc(n)}</b><span>${ja ? `<i class="pf-vink" aria-hidden="true"></i>${(k => k ? `${k}× gezien` : 'gezien')(waarnemingen(n).length)}` : 'nog niet'}</span></${l ? 'a' : 'span'}>`; };
    return `<div class="pf-groep${i >= 6 ? ' pf-extra' : ''}"><button class="pf-gr" data-pfgroep="${esc(r.n)}" aria-expanded="${open}"><span class="pf-rij">${GRP.icoon[r.n] ? `<img class="pf-ico" src="${GRP.icoon[r.n]}" alt="">` : ''}<span class="pf-t"><b>${esc(r.n)}</b><span class="pf-balk"><i style="width:${Math.round(r.gezien / r.alle.length * 100)}%"></i></span></span><span class="pf-tel">${r.gezien} <small>van ${r.alle.length}</small></span></span></button>
      <div class="pf-glijst${open ? ' open' : ''}"><div><div class="pf-gin"><p class="pf-gkop">Zeldzaamste bovenaan</p>${lijst.map(n => soort(n, gezien.has(n))).join('')}</div></div></div></div>`;
  }

  const datumLang = iso => new Date(iso + 'T12:00').toLocaleDateString('nl-NL', { day: 'numeric', month: 'long' });

  function plekken(dagen) {
    const per = {};
    dagen.forEach(d => { if (!d.gebied) return; const p = per[d.gebied.id] ||= { naam: d.gebied.naam, id: d.gebied.id, dagen: 0, soorten: new Set() }; p.dagen++; d.namen.forEach(n => p.soorten.add(n)); });
    return Object.values(per).sort((a, b) => b.dagen - a.dagen || b.soorten.size - a.soorten.size);
  }


  // Soorten dit jaar: alles wat je dit jaar op een daglijst telde, plus alles uit je Waarneming-export met een datum in dit jaar
  function soortenDitJaar(jaar) {
    const set = new Set();
    for (const [dag, l] of Object.entries(leesDL())) if (dag.startsWith(jaar)) Object.keys(l).forEach(n => { if ((l[n].tikken || []).length) set.add(n); });
    for (const [n, d] of Object.entries(levenslijst().soorten || {})) if ((d || '').startsWith(jaar)) set.add(n);
    // ook Waarneming-soorten die je eerder al zag maar dit jaar opnieuw (alle datums uit de export)
    for (const [n, rij] of Object.entries(exportPlekken()?.soorten || {})) if (rij.some(w => w[0].startsWith(jaar))) set.add(n);
    return set.size;
  }
  const dagNaam = iso => new Date(iso + 'T12:00').toLocaleDateString('nl-NL', { weekday: 'short', day: 'numeric', month: 'short', year: iso.slice(0, 4) === vandaagStr().slice(0, 4) ? undefined : 'numeric' }).replace(/\./g, '');

  // Afgerond = dag voorbij, of met de knop "Daglijst afronden" en daarna geen nieuwe tik (regel uit daglijst.js, 15 dec)
  function afgerondDag(dag) {
    if (dag < vandaagStr()) return true;
    if (window.Daglijst?.afgerondOp) return !!Daglijst.afgerondOp(dag);
    let af = {}; try { af = JSON.parse(localStorage.getItem('vogelapp.afgerond') || '{}'); } catch (e) {}
    const op = af[dag]; if (!op) return false;
    return !Object.values(leesDL()[dag] || {}).some(r => (r.tikken || []).some(t => t.t > op));
  }
  // Afgeronde daglijsten (vandaag loopt nog): datum, plek, aantallen. Tik = welke soorten.
  function daglijstenBlok(dagen, pl, vogels) {
    const af = dagen.filter(d => afgerondDag(d.dag)).reverse();
    if (!af.length) return `<section><h2 class="pf-h">Jouw daglijsten</h2><div class="pf-kaart pf-leegdag">
      <p>${dagen.length ? 'Je daglijst van vandaag komt hier te staan zodra je hem afrondt of de dag voorbij is.' : 'Je hebt nog geen daglijst opgeslagen. Tel je vogels op een daglijst, dan zie je hier per dag waar je was en wat je zag.'}</p>
      ${dagen.length ? '' : '<a class="knop-donker" href="#/daglijst">Begin een daglijst</a>'}</div></section>`;
    // Een jaar vogelen (Jidde 15 dec): bovenaan de 5 nieuwste; "Alle daglijsten" toont ze per maand, elke maand tik je open.
    // Alles gaat ter plekke open en dicht, zonder de pagina opnieuw op te bouwen; de soorten van een dag pas bij openen.
    const perMaand = [];
    af.forEach(d => { const m = d.dag.slice(0, 7); let r = perMaand.at(-1); if (!r || r.m !== m) perMaand.push(r = { m, dagen: [] }); r.dagen.push(d); });
    const maandNaam = m => { const t = new Date(m + '-15T12:00').toLocaleDateString('nl-NL', { month: 'long', year: 'numeric' }); return t.charAt(0).toUpperCase() + t.slice(1); };
    return `<section><h2 class="pf-h">Jouw daglijsten</h2>
      <p class="pf-sub">${fmt(dagen.length)} dag${dagen.length === 1 ? '' : 'en'} op pad · ${fmt(vogels)} vogels geteld${pl.length ? ` · ${pl.length} vogelgebied${pl.length === 1 ? '' : 'en'}` : ''}</p>
      <div class="pf-kaart pf-rijen">${af.slice(0, 5).map(d => dagRij(d, 'n')).join('')}
      ${af.length > 5 ? `<button class="pf-link pf-meer" data-actie="pf-dagen" data-n="${af.length}">${st.alleDagen ? 'Minder daglijsten' : `Alle ${af.length} daglijsten`}</button>
      <div class="pf-glijst pf-alledagen${st.alleDagen ? ' open' : ''}"><div><div class="pf-maanden">${perMaand.map(r => {
        const soorten = new Set(r.dagen.flatMap(d => d.namen)).size, open = st.maandOpen.has(r.m);
        return `<div class="pf-maand"><button class="pf-gr" data-pfmaand="${r.m}" aria-expanded="${open}"><span class="pf-rij"><span class="pf-t"><b>${esc(maandNaam(r.m))}</b><span>${r.dagen.length} dag${r.dagen.length === 1 ? '' : 'en'} · ${soorten} soort${soorten === 1 ? '' : 'en'}</span></span><svg class="pf-pijl" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg></span></button>
          <div class="pf-glijst${open ? ' open' : ''}"><div><div class="pf-maanddagen">${open ? r.dagen.map(d => dagRij(d, 'm')).join('') : ''}</div></div></div></div>`;
      }).join('')}</div></div></div>` : ''}</div></section>`;
  }
  // Eén daglijst: regel + (bij openen) de soorten op volgorde van zien met aantal
  function dagRij(d, waar) {
    const open = st.dagOpen === d.dag + waar;
    return `<div class="pf-dagblok"><button class="pf-gr pf-dag" data-pfdag="${d.dag}" data-pfin="${waar}" aria-expanded="${open}"><span class="pf-rij"><span class="pf-t"><b>${esc(dagNaam(d.dag))}</b><span>${d.gebied ? esc(d.gebied.naam) : d.plaats ? esc(d.plaats.charAt(0).toUpperCase() + d.plaats.slice(1)) : 'Geen plek bewaard'}</span></span><span class="pf-tel">${d.soorten} <small>soort${d.soorten === 1 ? '' : 'en'}</small><br><small>${fmt(d.vogels)} vogels</small></span></span></button>
      <div class="pf-glijst${open ? ' open' : ''}"><div>${open ? dagSoorten(d.dag) : ''}</div></div></div>`;
  }
  // Elke opgeslagen daglijst later nog delen (Instagram, WhatsApp): zelfde keuzescherm en afbeelding als in de daglijst
  function deelDag(d) {
    if (window.DaglijstDelen) return DaglijstDelen.open(d);
    const sc = document.createElement('script'); sc.src = 'daglijst-delen.js'; sc.onload = () => window.DaglijstDelen && DaglijstDelen.open(d); document.head.appendChild(sc);
  }
  function dagSoorten(dag) {
    const l = leesDL()[dag] || {};
    const soorten = Object.entries(l).filter(([, r]) => (r.tikken || []).length).sort((a, b) => a[1].eerste - b[1].eerste).map(([n, r]) => [n, r.tikken.reduce((x, t) => x + aantalVan(t), 0)]);
    // Opengeklapt: rustig paneel met deelknop bovenin en soorten in twee kolommen (Jidde 16 dec: minder tekst, duidelijke scheiding, later nog delen)
    return `<div class="pf-daglijst"><button class="pf-deel" data-pfdeel="${dag}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12M7 8l5-5 5 5M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6"/></svg>Deel deze daglijst</button>
      <div class="pf-dsoorten">${soorten.map(([n, a]) => `<a ${link(n) ? `href="${link(n)}"` : ''}><span>${esc(n)}</span><i>${a}</i></a>`).join('')}</div></div>`;
  }

  // "Waar zag ik hem ook alweer?" Zoeken in je eigen soorten, kaartje met je eigen waarnemingen.
  const exportPlekken = () => { const ruw = localStorage.getItem('vogelapp.exportplekken') || ''; if (ruw !== C.eruw) { C.eruw = ruw; try { C.ep = JSON.parse(ruw || 'null'); } catch (e) { C.ep = null; } C.idx = null; AW = null; } return C.ep; };
  function waarnemingen(n) {
    const d = leesDL(); if (!C.idx) { C.idx = {}; for (const [dag, l] of Object.entries(d)) for (const [sn, rr] of Object.entries(l)) (rr.tikken || []).forEach(t => (C.idx[sn] ||= []).push({ dag, t: t.t, n: aantalVan(t), lat: t.lat, lon: t.lon })); }
    const uit = (C.idx[n] || []).map(x => ({ ...x }));
    // Plekken uit je Waarneming-export erbij; een waarneming die je ook op een daglijst telde (zelfde dag, binnen ~300 m) niet dubbel
    const ep = exportPlekken();
    for (const [dag, tijd, lat, lon, pi, aantal] of ep?.soorten?.[n] || []) {
      if (uit.some(x => x.dag === dag && x.lat != null && Math.abs(x.lat - lat) < 0.003 && Math.abs(x.lon - lon) < 0.005)) continue;
      uit.push({ dag, t: new Date(`${dag}T${tijd || '12:00'}`).getTime(), tijd, n: aantal, lat, lon, plek: ep.plekken[pi] || '', wn: true });
    }
    return uit.sort((a, b) => b.t - a.t);
  }
  let AW = null; // tussengeheugen per keer opbouwen (zoeken typt snel)
  function alleWaarnemingen() {
    if (AW) return AW;
    const namen = new Set(Object.keys(exportPlekken()?.soorten || {}));
    for (const l of Object.values(leesDL())) Object.keys(l).forEach(n => namen.add(n));
    const uit = []; namen.forEach(n => waarnemingen(n).forEach(w => { w.soort = n; uit.push(w); }));
    return (AW = uit.sort((a, b) => b.t - a.t));
  }
  // Kaartje met al je waarnemingen (Jidde 15 dec): zelfde ondergrond als de soortkaart, één blauwe stip per plek; tik = grote kaart
  const HB = [3.36, 50.917706, 7.2, 53.580433], KW = 714, KH = 809;
  const my = la => Math.log(Math.tan(Math.PI / 4 + la * Math.PI / 360));
  const KX = lo => (lo - HB[0]) / (HB[2] - HB[0]) * KW, KY = la => (my(HB[3]) - my(la)) / (my(HB[3]) - my(HB[1])) * KH;
  // "Al je waarnemingen" (Jidde 15 dec): zoekveld "Zoek naar een vogel" bovenaan, het kaartje gaat direct mee met de zoekopdracht
  const binnenNL = x => x.lat != null && x.lon >= HB[0] && x.lon <= HB[2] && x.lat >= HB[1] && x.lat <= HB[3];
  function passend(w) {
    const q = st.q.trim().toLowerCase(); if (!q) return w;
    return w.filter(x => st.exact ? x.soort.toLowerCase() === q : x.soort.toLowerCase().includes(q));
  }
  function miniKaart() {
    const w = passend(alleWaarnemingen().filter(binnenNL));
    const plekken = new Map(); w.forEach(x => { const k = `${(x.lon * 50 | 0)},${(x.lat * 50 | 0)}`; if (!plekken.has(k)) plekken.set(k, x); });
    const soorten = new Set(w.map(x => x.soort)).size;
    const sub = w.length ? `${fmt(w.length)} waarneming${w.length === 1 ? '' : 'en'}${soorten > 1 || !st.q.trim() ? ` van ${fmt(soorten)} soort${soorten === 1 ? '' : 'en'}` : ''} op ${fmt(plekken.size)} plek${plekken.size === 1 ? '' : 'ken'}`
      : st.q.trim() ? 'Van deze zoekopdracht is geen plek bewaard.' : '';
    const pl = [...plekken.values()];
    return { sub, pl, stippen: pl.map(x => `<circle cx="${KX(x.lon).toFixed(1)}" cy="${KY(x.lat).toFixed(1)}" r="6"/>`).join('') };
  }
  function alleKaartBlok(gezien) {
    if (!gezien.size) return '';
    const heeftKaart = alleWaarnemingen().some(binnenNL), m = miniKaart();
    return `<section><h2 class="pf-h">Al je waarnemingen op de kaart</h2>
      <div class="pf-zoekwrap"><label class="veld pf-zoek">Zoek naar een vogel<input id="pfzoek" type="search" placeholder="Typ een naam, bijv. “ijsvogel”" autocomplete="off" value="${esc(st.q)}"></label>
      <div class="pf-kaart pf-rijen pf-zoekuit" id="pfzoekuit"${st.q.trim() && !st.exact ? '' : ' hidden'}>${st.q.trim() && !st.exact ? zoekRijen(st.q) : ''}</div></div>
      ${heeftKaart ? `<button class="sk-kaart pf-allekaart" data-pfkaart="" aria-label="Open de grote kaart"><svg class="sk-dots" viewBox="0 0 ${KW} ${KH}" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><g id="pfstippen" fill="#5466E8" stroke="#fff" stroke-width="2">${m.stippen}</g></svg>
      <span class="sk-groter"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 4h6v6M10 20H4v-6M20 4l-6.5 6.5M4 20l6.5-6.5"/></svg>Inzoomen</span></button>` : ''}</section>`;
  }
  function werkMiniBij(anim = false) {
    const g = $('#pfstippen'); if (!g) return;
    const m = miniKaart();
    if (!anim || matchMedia('(prefers-reduced-motion: reduce)').matches) { g.innerHTML = m.stippen; return; }
        // Eén voor één, oudste waarneming eerst; alles samen hooguit 1,5 seconde (Jidde 15 dec): laatste start uiterlijk na 1000 ms, plop + ring 500 ms
    const pl = [...m.pl].sort((a, b) => a.t - b.t), stap = pl.length > 1 ? Math.min(250, 1000 / (pl.length - 1)) : 0, d = i => Math.round(i * stap);
    g.innerHTML = pl.map((x, i) => { const cx = KX(x.lon).toFixed(1), cy = KY(x.lat).toFixed(1);
      return `<circle class="pf-ring" cx="${cx}" cy="${cy}" r="6" style="animation-delay:${d(i)}ms"/><circle class="pf-pop" cx="${cx}" cy="${cy}" r="6" style="animation-delay:${d(i)}ms"/>`; }).join('');
  }
  function zoekRijen(q) {
    q = q.trim().toLowerCase(); if (!q) return '';
    const { eerst } = gegevens();
    const namen = Object.keys(eerst).filter(n => n.toLowerCase().includes(q)).sort((a, b) => (a.toLowerCase().startsWith(q) ? 0 : 1) - (b.toLowerCase().startsWith(q) ? 0 : 1) || a.localeCompare(b, 'nl')).slice(0, 5);
    if (!namen.length) return `<p class="pf-geen">Geen soort in jouw lijst gevonden met “${esc(q)}”.</p>`;
    return namen.map(n => {
      const w = waarnemingen(n), met = w.filter(x => x.lat != null).length;
      const regel = w.length ? `${w.length}× gezien · laatst ${esc(datumKort(w[0].dag))}` : `Uit je Waarneming-lijst · eerst ${esc(datumKort(eerst[n].dag))}`;
      return `<button class="pf-gr" data-pfkies="${esc(n)}" data-met="${met}"><span class="pf-rij">${img(n, 'pf-d')}<span class="pf-t"><b>${esc(n)}</b><span>${regel}</span></span></span></button>`;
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
  // Bij een gezochte soort blijft de kaart ver uitgezoomd, zodat je ziet waar in Nederland je bent (Jidde 17 dec)
  const ZOOM_ZOEK = 7.3;
  async function openKaart(n, filter = null) {
    const alle = !n, w = alle ? alleWaarnemingen() : waarnemingen(n), punten = w.filter(x => x.lat != null);
    if (!laag) {
      laag = document.createElement('div'); laag.className = 'sk-groot pf-groot'; laag.hidden = true;
      laag.innerHTML = `<div class="sk-gkaart"></div><button class="sk-dicht" aria-label="Sluit de kaart">${KRUIS}</button><div class="sk-gkop"></div>
        <div class="pf-kzoek" hidden><input type="search" placeholder="Zoek een soort op de kaart" autocomplete="off" aria-label="Zoek een soort op de kaart"><div class="pf-ksug"></div></div>
        <div class="pf-kleg" hidden><span><i></i>Waarneming</span><span><i class="oranje"></i>Nieuw dit jaar</span></div>
        <div class="sk-gkaartje" hidden></div>`;
      document.body.appendChild(laag);
      laag.querySelector('.sk-dicht').onclick = () => history.back();
      addEventListener('popstate', () => { if (!laag.hidden) sluitKaart(); });
    }
    laag.querySelector('.sk-gkop').innerHTML = `<b>${alle ? 'Al je waarnemingen' : esc(n)}</b><span>${punten.length ? `${punten.length === 1 ? 'Jouw waarneming' : `Jouw ${punten.length} waarnemingen`}` : 'Nog geen plek bekend'}</span>`;
    const kj = laag.querySelector('.sk-gkaartje'); kj.hidden = true;
    laag.hidden = false; requestAnimationFrame(() => laag.classList.add('open'));
    document.documentElement.classList.add('sk-vast'); history.pushState({ pfKaart: 1 }, '', location.href);
    const doel = laag.querySelector('.sk-gkaart');
    if (!punten.length) {
      if (kaart) { kaart.remove(); kaart = null; }
      const e = gegevens().eerst[n];
      doel.innerHTML = `<p class="sk-fout">${w.length ? 'Bij deze waarnemingen is geen plek bewaard.' : `Volgens je Waarneming-lijst zag je hem voor het eerst op ${esc(datumLang(e.dag))} ${esc(e.dag.slice(0, 4))}. Laad je Waarneming-lijst opnieuw in (via het tandwiel rechtsboven), dan komen ook de plekken op de kaart.`}</p>`;
      return;
    }
    // Nieuw dit jaar (Jidde 15 dec): de stip waar je een soort dit jaar voor het eerst ooit zag, in oranje
    const E = gegevens().eerst, vroegst = {}, JAAR = vandaagStr().slice(0, 4);
    punten.forEach((p, i) => { const sn = p.soort || n; if (vroegst[sn] === undefined || p.t < punten[vroegst[sn]].t) vroegst[sn] = i; });
    Object.entries(vroegst).forEach(([sn, i]) => { if (E[sn] && punten[i].dag === E[sn].dag && E[sn].dag.startsWith(JAAR)) punten[i].eerste = true; });
    const zoek = laag.querySelector('.pf-kzoek'); zoek.hidden = !alle; zoek.querySelector('input').value = ''; zoek.querySelector('.pf-ksug').innerHTML = '';
    laag.querySelector('.pf-kleg').hidden = !punten.some(p => p.eerste);
    try { await Promise.all([laadMapLibre(), laadBasis()]); } catch (e) { doel.innerHTML = '<p class="sk-fout">De kaart kon niet laden. Controleer je internet.</p>'; return; }
    if (laag.hidden) return;
    if (kaart) { kaart.remove(); kaart = null; } doel.innerHTML = '';
    const xs = punten.map(p => p.lon), ys = punten.map(p => p.lat);
    kaart = new maplibregl.Map({ container: doel,
      style: { version: 8, glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf', sources: { omt: { type: 'vector', url: 'https://tiles.openfreemap.org/planet' } }, layers: basis },
      attributionControl: { compact: true }, bounds: [[Math.min(...xs) - 0.01, Math.min(...ys) - 0.01], [Math.max(...xs) + 0.01, Math.max(...ys) + 0.01]],
      fitBoundsOptions: { padding: { top: alle ? 150 : 90, bottom: 140, left: 40, right: 40 }, maxZoom: alle && !filter ? 13 : ZOOM_ZOEK }, dragRotate: false, pitchWithRotate: false, touchPitch: false });
    kaart.touchZoomRotate.disableRotation();
    typeof herstelTegels === 'function' && herstelTegels(kaart);
    kaart.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'bottom-right');
    kaart.on('load', () => {
      // Waarnemingen dicht bij elkaar samen in één bolletje met het aantal; tik = inzoomen
      function verzameling(idx) { return { type: 'FeatureCollection', features: idx.map(i => ({ type: 'Feature', properties: { i, e: punten[i].eerste ? 1 : 0 }, geometry: { type: 'Point', coordinates: [punten[i].lon, punten[i].lat] } })) }; }
      kaart.addSource('mijn', { type: 'geojson', cluster: false, // PROEF Jidde 15 dec: alle puntjes los, niet samengevoegd
         data: verzameling(punten.map((p, i) => i)) });
      kaart.addLayer({ id: 'groep', type: 'circle', source: 'mijn', filter: ['has', 'point_count'], paint: { 'circle-radius': ['step', ['get', 'point_count'], 13, 5, 16, 20, 20], 'circle-color': '#5466E8', 'circle-stroke-color': '#fff', 'circle-stroke-width': 2.5 } });
      kaart.addLayer({ id: 'groep-n', type: 'symbol', source: 'mijn', filter: ['has', 'point_count'], layout: { 'text-field': ['get', 'point_count'], 'text-font': ['Noto Sans Bold'], 'text-size': 12, 'text-allow-overlap': true }, paint: { 'text-color': '#fff' } });
      kaart.addLayer({ id: 'mijn', type: 'circle', source: 'mijn', filter: ['!', ['has', 'point_count']], layout: { 'circle-sort-key': ['get', 'e'] }, paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 6, ['+', 3, ['get', 'e']], 10, ['+', 4, ['get', 'e']], 14, ['+', 5.5, ['get', 'e']]], 'circle-color': ['case', ['==', ['get', 'e'], 1], '#F28C47', '#5466E8'], 'circle-stroke-color': '#fff', 'circle-stroke-width': 1 } });
      kaart.on('click', 'groep', async e => {
        const f = e.features[0]; const z = await kaart.getSource('mijn').getClusterExpansionZoom(f.properties.cluster_id);
        kaart.easeTo({ center: f.geometry.coordinates, zoom: z + 0.3 });
      });
      ['mijn', 'groep'].forEach(l => { kaart.on('mouseenter', l, () => { kaart.getCanvas().style.cursor = 'pointer'; }); kaart.on('mouseleave', l, () => { kaart.getCanvas().style.cursor = ''; }); });
      kaart.on('click', e => {
        if (kaart.queryRenderedFeatures(e.point, { layers: ['groep'] }).length) { kj.hidden = true; return; }
        const f = kaart.queryRenderedFeatures([[e.point.x - 10, e.point.y - 10], [e.point.x + 10, e.point.y + 10]], { layers: ['mijn'] })[0]; // ruim tikvak: stipjes zijn klein
        if (!f) { kj.hidden = true; return; }
        const p = punten[f.properties.i], g = GEB_KLAAR ? gebiedBijPlek(p) : null;
        const tijd = p.wn ? p.tijd : new Date(p.t).toLocaleTimeString('nl-NL', { hour: '2-digit', minute: '2-digit' });
        const pb = plaatsBij(p), plek = g ? g.naam : p.wn && p.plek ? p.plek : pb ? pb.charAt(0).toUpperCase() + pb.slice(1) : 'Buiten een vogelgebied';
        kj.innerHTML = `<div class="sk-gk-tekst">${alle ? `<b class="pf-gk-soort">${esc(p.soort)}</b>` : ''}<span class="sk-gk-datum">${esc(datumLang(p.dag))} ${esc(p.dag.slice(0, 4))}${tijd ? ' · ' + esc(tijd) : ''}</span><b>${esc(plek)}</b><span>${p.n} gezien${p.wn ? ' · uit je Waarneming-lijst' : ''}</span>${p.eerste ? `<span class="pf-keerste">Nieuwe vogelsoort in ${p.dag.slice(0, 4)}</span>` : ''}</div>`;
        kj.hidden = false;
      });
      // Zoeken op de kaart (Jidde 15 dec): alleen de stipjes van de gekozen soort
      if (alle) {
        const inp = zoek.querySelector('input'), sug = zoek.querySelector('.pf-ksug'), kop = laag.querySelector('.sk-gkop span');
        const soorten = [...new Set(punten.map(p => p.soort))].sort((a, b) => a.localeCompare(b, 'nl'));
        let tm = null;
        const toon = (q, exact) => {
          q = q.trim().toLowerCase(); kj.hidden = true;
          const idx = punten.map((p, i) => i).filter(i => !q || (exact ? punten[i].soort.toLowerCase() === q : punten[i].soort.toLowerCase().includes(q)));
          kaart.getSource('mijn').setData(verzameling(idx));
          const ns = new Set(idx.map(i => punten[i].soort)).size;
          kop.textContent = !q ? `Jouw ${punten.length} waarnemingen` : idx.length ? `${idx.length} waarneming${idx.length === 1 ? '' : 'en'}${ns > 1 ? ` van ${ns} soorten` : ''}` : 'Geen waarnemingen gevonden';
          const pp = (q ? idx : []).map(i => punten[i]);
          if (pp.length) { const xs = pp.map(p => p.lon), ys = pp.map(p => p.lat);
            kaart.fitBounds([[Math.min(...xs) - 0.01, Math.min(...ys) - 0.01], [Math.max(...xs) + 0.01, Math.max(...ys) + 0.01]], { padding: { top: 150, bottom: 140, left: 40, right: 40 }, maxZoom: ZOOM_ZOEK, duration: 600 }); }
        };
        inp.oninput = () => {
          const q = inp.value.trim().toLowerCase();
          const m = q ? soorten.filter(x => x.toLowerCase().includes(q)).sort((a, b) => (a.toLowerCase().startsWith(q) ? 0 : 1) - (b.toLowerCase().startsWith(q) ? 0 : 1)).slice(0, 5) : [];
          sug.innerHTML = m.length === 1 && m[0].toLowerCase() === q ? '' : m.map(x => `<button type="button" data-ks="${esc(x)}">${img(x, 'pf-ksf')}${esc(x)}</button>`).join('');
          clearTimeout(tm); tm = setTimeout(() => toon(inp.value), 250);
        };
        sug.onclick = e => { const b = e.target.closest('[data-ks]'); if (!b) return; inp.value = b.dataset.ks; sug.innerHTML = ''; inp.blur(); clearTimeout(tm); toon(b.dataset.ks, true); };
        if (filter) { inp.value = filter.q; toon(filter.q, filter.exact); }
        inp.onkeydown = e => { if (e.key === 'Enter') { sug.innerHTML = ''; inp.blur(); } };
      }
      if (punten.length === 1) kaart.once('idle', () => kaart.fire('click', { point: kaart.project([punten[0].lon, punten[0].lat]) }));
    });
  }
  function sluitKaart() {
    laag.classList.remove('open'); document.documentElement.classList.remove('sk-vast');
    setTimeout(() => { if (!laag.classList.contains('open')) laag.hidden = true; }, 250);
  }

  // ---------- scherm ----------
const TANDWIEL = '<a class="pf-tandwiel" href="#/jij/instellingen" aria-label="Instellingen"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3.2"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg></a>';
  function scherm() {
    if (!D.alle || !D.soortenlijst) return `<section class="pf-kop">${TANDWIEL}<div class="streep"></div><h1>Jij</h1></section>`; // data nog niet binnen
    laadExtra();
    const opSlot = !persoonlijk(); // zonder account: dezelfde pagina, maar wazig onder een accountknop (Jidde 19 dec 10:56)
    const naam = leesNaam();
    const { eerst, dagen } = gegevens();
    const gezien = new Set(Object.keys(eerst).filter(n => D.alle[n] || D.soortenlijst?.soorten?.[n]));
    const totaal = Object.keys(eerst).length;
    const kop = `<section class="pf-kop">${TANDWIEL}<div class="streep"></div><h1>${naam ? `Hoi ${esc(naam)}` : 'Jij'}</h1>
      ${dagen.length ? `<p class="sub">Vogelt met de app sinds ${esc(datumLang(dagen[0].dag))}${dagen[0].dag.slice(0, 4) !== vandaagStr().slice(0, 4) ? ' ' + dagen[0].dag.slice(0, 4) : ''}</p>` : ''}</section>`;
    const account = '';
    if (opSlot && !totaal) { VB = true; try { return kop + scherm(); } finally { VB = false; leesDL(); } }
    if (!totaal) return kop + account + `<section class="pf-leeg">
        <p>Hier zie je straks alles over jouw vogels: hoeveel soorten je zag, wat nieuw was en wat je nog kunt ontdekken.</p>
        <a class="knop-donker breed" href="#/daglijst">Begin een daglijst</a>
        <label class="knop-wit-rand pf-breed">Laad je Waarneming-lijst in<input id="export" type="file" accept=".csv,text/csv" hidden></label>
        ${UI.importMelding ? `<span class="import-melding">${esc(UI.importMelding)}</span>` : ''}
      </section>`;

    // Kopblok (Jidde 15 dec 12:50): totaal in Nederland, daarvan dit jaar, en hoeveel dit jaar nieuw op je lijst kwamen
    const jaar = vandaagStr().slice(0, 4);
    const nieuwJaar = Object.values(eerst).filter(e => (e.dag || '').startsWith(jaar)).length;
    const recentNieuw = Object.entries(eerst).filter(([n]) => fotoVan(n)).sort((x, y) => y[1].dag.localeCompare(x[1].dag)).slice(0, 4);
    const ditJaar = soortenDitJaar(jaar);
    const vogels = dagen.reduce((s, d) => s + d.vogels, 0);
    const pl = plekken(dagen);
    const nieuw = Object.entries(eerst).filter(([n]) => D.alle[n]).sort((a, b) => b[1].dag.localeCompare(a[1].dag)).slice(0, 8);
    const grp = perGroep(gezien);

    return (VB ? '' : kop) + (opSlot ? accountKaart() + '<div class="pf-opslot" role="link" tabindex="0" aria-label="Maak een gratis account om je pagina te zien"><h2 class="pf-h">Jouw cijfers</h2>' : '') + `
    <section class="pf-held${heldIn ? ' pf-held-in' : ''}">
      <div class="pf-held-getal"><b data-tel="${totaal}">${fmt(telNu(totaal))}</b><span>verschillende vogelsoort${totaal === 1 ? '' : 'en'} gezien in Nederland</span></div>
      ${recentNieuw.length ? `<div class="pf-held-fotos"><span class="pf-held-stapel">${recentNieuw.map(([n]) => img(n)).join('')}</span><span>Laatst nieuw: <b>${esc(recentNieuw[0][0])}</b></span></div>` : ''}
      <div class="pf-held-tegels">
        <div><b data-tel="${ditJaar}">${fmt(telNu(ditJaar))}</b><span>daarvan dit jaar gezien</span></div>
        <div><b data-tel="${nieuwJaar}">${fmt(telNu(nieuwJaar))}</b><span>nieuw op je lijst in ${jaar}</span></div>
      </div>
    </section>
    ${daglijstenBlok(dagen, pl, vogels)}
    ${alleKaartBlok(gezien)}
    ${nieuw.length ? `<section><h2 class="pf-h">Jouw recente nieuwe vogelsoorten</h2><div class="pf-strip">${nieuw.map(([n, e]) => {
      const g = e.plek && GEB_KLAAR ? gebiedBijPlek(e.plek) : null; const l = link(n);
      return `<a class="pf-vk" ${l ? `href="${l}"` : ''}><span class="pf-f">${img(n)}</span><b>${esc(n)}</b><span>${esc(datumKort(e.dag))}${g ? ' · ' + esc(g.naam) : e.bron === 'waarneming' ? ' · Waarneming' : ''}</span></a>`;
    }).join('')}</div></section>` : ''}
    ${grp.length ? `<section><h2 class="pf-h">Jouw lijst vs. vogels per groep</h2><div class="pf-kaart pf-rijen pf-groepen${st.alleGroepen ? ' alle' : ''}${st.balkGetoond ? '' : ' pf-balk-in'}">${grp.map((r, i) => groepRij(r, i, gezien, eerst)).join('')}${grp.length > 6 ? `<button class="pf-link pf-meer" data-actie="pf-groepen" data-n="${grp.length}">${st.alleGroepen ? 'Minder groepen' : `Alle ${grp.length} groepen`}</button>` : ''}</div><p class="bron">Telt de vogels die je in Nederland ieder jaar kunt zien. Tik op een groep om de hele lijst te zien.</p></section>` : ''}
    ${pl.length ? `<section><h2 class="pf-h">Jouw plekken</h2><div class="pf-kaart pf-rijen">${pl.slice(0, 5).map(p => `<a class="pf-plek" href="ontdek/?g=${esc(p.id)}"><b>${esc(p.naam)}</b><span>${p.dagen} dag${p.dagen === 1 ? '' : 'en'} · ${p.soorten.size} soorten</span></a>`).join('')}</div></section>` : ''}` + (opSlot ? '</div>' : '');
  }

  // ---------- Jij zonder account, versie B: welkom met voorbeelden ----------
  function welkom() {
    const ooit = localStorage.getItem('vogelapp.ooitAccount');
    const af = gegevens().dagen.filter(d => afgerondDag(d.dag));
    const dagLang = iso => new Date(iso + 'T12:00').toLocaleDateString('nl-NL', { weekday: 'long', day: 'numeric', month: 'long' });
    // Kop altijd 'Maak Roekoe van jou' (Jidde 19 dec 14:04); de klaarstaande daglijst staat in de regel eronder
    const kop = 'Maak Roekoe van jou';
    // Teksten akkoord Jidde 19 dec 16:57 (tekstthread, panel: eerst nieuw voor jou, dan nooit kwijt)
    const nooit = af.length === 1 ? `Je daglijst van ${dagLang(af[0].dag)} raak je dan nooit meer kwijt, ook niet met een nieuwe telefoon.` : af.length ? `Je ${af.length} daglijsten raak je dan nooit meer kwijt, ook niet met een nieuwe telefoon.` : 'Wat je opslaat, raak je nooit meer kwijt, ook niet met een nieuwe telefoon.';
    const sub = `Zie overal welke vogels nieuw voor je zijn. ${nooit}`;
    const knop = (extra = '') => `<a class="pf-held-knop${extra}" href="#/jij/instellingen"${ooit ? ' data-acc="inlog"' : ''}>${ooit ? 'Inloggen' : 'Account maken'}</a>`;
    const f = n => img(n);
    const vb = '<span class="wk-vb">Voorbeeld</span>';
    const kaarten = [
      ['Al je daglijsten', 'Elke dag terugzien: waar je was, wat je zag en hoeveel.',
        `<div class="wk-mock">${vb}${[['za 12 dec', 'Kennemerduinen', 31, 'Kuifmees'], ['zo 6 dec', 'Lauwersmeer', 44, 'Zeearend'], ['za 28 nov', 'Oostvaardersplassen', 38, 'Grote zilverreiger']].map(([d, g, n, v]) => `<div class="wk-rij"><span class="wk-dum">${f(v)}</span><span class="wk-tx"><b>${d}</b><small>${g}</small></span><em>${n} soorten</em></div>`).join('')}</div>`],
      ['Je eigen cijfers', 'Hoeveel vogelsoorten je zag, en hoeveel daarvan dit jaar nieuw waren.',
        `<div class="wk-mock wk-blauw">${vb}<b class="wk-groot">86</b><span>vogelsoorten gezien in Nederland</span><div class="wk-laatst"><span class="pf-held-stapel">${['Kluut', 'Putter', 'Goudhaan'].map(f).join('')}</span>Laatst nieuw: <b>Kluut</b></div><div class="wk-tg"><i><b>54</b>dit jaar</i><i><b>9</b>nieuw in 2026</i></div></div>`],
      ['Nieuw voor jou', 'Een oranje bolletje bij elke vogel die je nog nooit zag. Zo weet je waar je op moet letten.',
        `<div class="wk-mock">${vb}<div class="wk-vogels">${['Baardman', 'Blauwborst', 'Lepelaar'].map((n, i) => `<span class="wk-v"><span class="wk-f">${f(n)}${i < 2 ? '<i class="wk-nw"></i>' : ''}</span><small>${n}</small></span>`).join('')}</div></div>`],
      ['Gebieden die bij jou passen', 'Zie waar je de meeste vogels kunt zien die nog niet op je lijst staan.',
        `<div class="wk-mock">${vb}${[['Lauwersmeer', 14, 'Kluut'], ['Biesbosch', 9, 'IJsvogel'], ['Kennemerduinen', 6, 'Kuifmees']].map(([g, n, v]) => `<div class="wk-rij"><span class="wk-dum">${f(v)}</span><span class="wk-tx"><b>${g}</b></span><em class="wk-or"><i class="wk-nw"></i>${n} nieuw</em></div>`).join('')}</div>`],
      ['Waar zag ik hem?', 'Al je waarnemingen op een kaart, en zoek terug waar je een vogel zag.',
        `<div class="wk-mock wk-map">${vb}<img src="ontdek/kaart/start-basis.png" alt="">${[[38, 30], [52, 44], [46, 58], [61, 36], [30, 62]].map(([x, y]) => `<i style="left:${x}%;top:${y}%"></i>`).join('')}</div>`]
    ];
    const vragen = [
      ['Kost het geld?', 'Nee. Een account is gratis, en alle functies in de app zijn gratis.'],
      ['Hoe lang duurt het?', 'Ongeveer een halve minuut. Je vult je e-mailadres in, kiest een wachtwoord en bevestigt met een code uit je mail.'],
      ['Wat doen jullie met mijn e-mailadres?', 'We gebruiken het alleen om je te laten inloggen. Je krijgt geen nieuwsbrief en geen reclame.'],
      ['Wie ziet mijn waarnemingen?', 'Alleen jij. Andere gebruikers zien je daglijsten en plekken niet, tenzij je zelf een daglijst deelt.'],
      ['Raak ik mijn daglijst kwijt?', 'Nee. Alles wat je al telde, staat op je telefoon en gaat mee naar je account.'],
      ['Kan ik weer stoppen?', 'Ja. Bij Instellingen verwijder je je account en alles wat erin staat.']
    ];
    return `<section class="pf-kop">${TANDWIEL}<div class="streep"></div><h1>Jij</h1></section>
    ${blauwBlok()}
    <section><h2 class="pf-h">Dit krijg je met een account</h2>
      <div class="wk-slider" id="wkslider">${kaarten.map(([t, u, m]) => `<div class="wk-kaart">${m}<b>${t}</b><p>${u}</p></div>`).join('')}</div>
      <div class="wk-stip" id="wkstip">${kaarten.map((_, i) => `<i${i ? '' : ' class="aan"'}></i>`).join('')}</div>
    </section>
    <section><h2 class="pf-h">Goed om te weten</h2>
      <div class="pf-kaart pf-rijen wk-vragen">${vragen.map(([v, a]) => `<div><b>${v}</b><p>${a}</p></div>`).join('')}</div>
    </section>
    <section class="wk-slot">
      <div class="wk-strook">${['Grutto', 'Blauwborst', 'Kievit', 'Kerkuil'].filter(fotoVan).map(f).join('')}</div>
      <h2>Klaar in een halve minuut</h2>
      <ol><li><b>1</b>Je e-mailadres</li><li><b>2</b>Een wachtwoord</li><li><b>3</b>De code uit je mail</li></ol>
      ${knop(' donker')}
    </section>`;
  }
  // Tik op een wazig blok (versie A) = naar Account maken (Jidde 19 dec)
  document.addEventListener('click', e => { if (e.target.closest('.pf-opslot')) { e.preventDefault(); e.stopPropagation(); location.hash = '#/jij/instellingen'; } }, true);
  document.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches?.('.pf-opslot')) { e.preventDefault(); location.hash = '#/jij/instellingen'; } });
  // stipjes onder de slider volgen het schuiven
  document.addEventListener('scroll', e => {
    if (e.target.id !== 'wkslider') return;
    const sl = e.target, w = sl.firstElementChild?.offsetWidth || 1, i = Math.round(sl.scrollLeft / (w + 12));
    document.querySelectorAll('#wkstip i').forEach((x, j) => x.classList.toggle('aan', j === i));
  }, true);

  // Accountknop boven de wazige Jij-pagina. Meestal heeft een nieuwe gebruiker hooguit één daglijst (Jidde 19 dec).
  function accountKaart() { return blauwBlok(); }
  // Het blauwe blok bovenaan Jij zonder account, gelijk in versie A en B (Jidde 19 dec)
  function blauwBlok() {
    const ooit = localStorage.getItem('vogelapp.ooitAccount');
    const af = gegevens().dagen.filter(d => afgerondDag(d.dag));
    const dagLang = iso => new Date(iso + 'T12:00').toLocaleDateString('nl-NL', { weekday: 'long', day: 'numeric', month: 'long' });
    // Opsomming van de voordelen (Jidde 19 dec 17:02), volgorde uit het panel: nieuw voor jou, nooit kwijt, eigen overzicht
    // Kort en scanbaar (Jidde 19 dec 17:03): geen lange zinnen, geen 'nieuwe telefoon'
    const punten = ['Ontdek welke vogels nieuw voor je zijn', 'Zie waar je elke vogel zag', 'Bewaar al je daglijsten', 'Bekijk je persoonlijke statistieken'];
    const vink = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
    const sub = `<ul class="pf-held-lijst">${punten.map(t => `<li>${vink}<span>${t}</span></li>`).join('')}</ul>`;
    return `<section class="pf-held pf-held-acc">
      <span class="pf-held-stapel groot">${['IJsvogel', 'Roodborst', 'Grote bonte specht', 'Pimpelmees'].filter(fotoVan).map(n => img(n)).join('')}</span>
      <h2>Maak Roekoe persoonlijk</h2>${sub}
      <a class="pf-held-knop" href="#/jij/instellingen"${ooit ? ' data-acc="inlog"' : ''}>${ooit ? 'Inloggen' : 'Gratis account maken'}</a>
      ${ooit ? '' : '<a class="pf-held-link" href="#/jij/instellingen" data-acc="inlog">Ik heb al een account</a>'}
    </section>`;
  }

  // Jij zonder account (Jidde 19 dec): alleen laten zien wat je met een account krijgt
  function zonderAccount() {
    const ooit = localStorage.getItem('vogelapp.ooitAccount');
    // Opgeslagen daglijsten wel zichtbaar, maar lichtgrijs en zonder aantallen: openen kan pas met een account (Jidde 19 dec 00:05)
    const af = gegevens().dagen.filter(d => afgerondDag(d.dag)).reverse();
    const slot = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>';
    const lijst = af.length ? `<section><h2 class="pf-h">Jouw daglijsten</h2>
      <div class="pf-kaart pf-rijen pf-grijs">${af.slice(0, 5).map(d => `<a class="pf-rij pf-dicht" href="#/jij/instellingen" aria-label="${esc(dagNaam(d.dag))}: maak een account om deze daglijst te openen"><span class="pf-t"><b>${esc(dagNaam(d.dag))}</b><span>${d.gebied ? esc(d.gebied.naam) : 'Daglijst'}</span></span><span class="pf-slot">${slot}</span></a>`).join('')}
      ${af.length > 5 ? `<p class="pf-nog">en nog ${af.length - 5} daglijst${af.length - 5 === 1 ? '' : 'en'}</p>` : ''}</div>
      <p class="bron">Maak een account om je daglijsten te openen.</p></section>` : '';
    const fotos = ['IJsvogel', 'Roodborst', 'Grote bonte specht', 'Koolmees'].filter(fotoVan);
    const ic = d => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
    // Overtuigen (Jidde 19 dec): antwoord op "heb ik het nodig", "vertrouw ik dit" en "is het veel gedoe"
    // Meestal heeft een nieuwe gebruiker hooguit één daglijst (Jidde 19 dec): die staat klaar en geeft met een account meer vrij
    const dagLang = iso => new Date(iso + 'T12:00').toLocaleDateString('nl-NL', { weekday: 'long', day: 'numeric', month: 'long' });
    const kop = af.length === 1 ? `Je daglijst van ${dagLang(af[0].dag)} staat klaar` : af.length ? `Je ${af.length} daglijsten staan klaar` : 'Bewaar elke vogel die je ziet';
    const sub = af.length ? `Met een account open je ${af.length === 1 ? 'hem' : 'ze'} weer en zie je meteen welke vogels nieuw voor je zijn en welke gebieden bij jou passen.` : 'Met een account bewaar je je daglijsten en zie je welke vogels nieuw voor je zijn.';
    const voordelen = [
      [ic('<rect x="5" y="4" width="14" height="17" rx="3"/><path d="M9 9h6M9 13h6M9 17h3"/>'), 'Daglijsten terugzien'],
      ['<i class="pf-nwbol"></i>', 'Nieuwe vogels voor jou'],
      [ic('<path d="M12 21s-6-5.3-6-10a6 6 0 0 1 12 0c0 4.7-6 10-6 10z"/><circle cx="12" cy="11" r="2.2"/>'), 'Gebieden die bij jou passen'],
      [ic('<path d="M5 19V11M12 19V5M19 19v-6"/>'), 'Je eigen cijfers']
    ];
    return `<section class="pf-kop">${TANDWIEL}<div class="streep"></div><h1>Jij</h1></section>
    ${blauwBlok()}
    ${lijst}`;
  }

  // ---------- pagina Instellingen (achter het tandwiel rechtsboven, Jidde 18 dec) ----------
  function instellingenScherm() {
    const naam = leesNaam(), ll = levenslijst(); const n = Object.keys(ll.soorten || {}).length;
    const A = typeof Account !== 'undefined' && Account.aan ? Account : null;
    return `<section class="pf-instkop"><a href="#/jij" class="terug-tekst">${ICON.terug}Jij</a><div class="streep"></div><h1>Instellingen</h1></section>
    ${A ? A.instellingen() : ''}
    <section><h2 class="pf-h">Over jou</h2><div class="pf-kaart pf-rijen">
      <div class="pf-inst"><b>Je naam</b>${st.naamBewerk
        ? `<form class="pf-naamform" data-pfnaam><input id="pfnaam" value="${esc(naam)}" maxlength="30" autocomplete="given-name" aria-label="Je naam"><button class="knop-donker">Bewaar</button></form>`
        : `<button class="pf-link" data-actie="pf-naam">${naam ? esc(naam) : 'Vul in'}</button>`}</div>
      ${persoonlijk() ? `<div class="pf-inst"><b>Waarneming-lijst</b><label class="pf-link">${n ? `${n} soorten · ${esc(datumKort(ll.ingeladen))}` : 'Inladen'}<input id="export" type="file" accept=".csv,text/csv" hidden></label></div>` : ''}
      ${UI.importMelding ? `<span class="import-melding">${esc(UI.importMelding)}</span>` : ''}
    </div><p class="bron">Je naam staat op de afbeelding als je een daglijst deelt. ${persoonlijk() ? 'Met je Waarneming-lijst weet de app welke vogels je al eerder zag.' : ''}</p></section>
    ${A ? A.beheer() : `<p class="bron">Alles wat je in de app doet, blijft op deze telefoon.</p>`}
    <section><h2 class="pf-h">Over Roekoe</h2><div class="pf-kaart pf-rijen">
      <div class="pf-rijknop"><b>Privacy</b><span>Je account staat bij een dienst in Europa (Frankfurt). Je e-mailadres gebruiken we alleen om je te laten inloggen.</span></div>
      <div class="pf-rijknop"><b>Privacyverklaring en gebruiksvoorwaarden</b><span>Komen hier te staan vóór de lancering.</span></div>
    </div></section>`;
  }

  // Getallen bovenaan tellen één keer per bezoek rustig op (Jidde 15 dec: soepel, 1,4 s). Het scherm kan tijdens het
  // tellen opnieuw getekend worden (groepen, gebieden, plaatsen komen binnen): daarom rekent scherm() de tussenstand zelf uit.
  const TEL_DUUR = 1400;
  let telStart = null, heldIn = true;
  const telNu = x => { if (telStart == null) return x; const t = Math.min(1, (performance.now() - telStart) / TEL_DUUR); return Math.round(x * (1 - Math.pow(1 - t, 4))); };
  function na() {
    if (document.querySelector('.pf-groepen')) setTimeout(() => { st.balkGetoond = true; }, 700);
    if (telStart != null || sessionStorage.getItem('vogelapp.pfTel') || matchMedia('(prefers-reduced-motion: reduce)').matches) { heldIn = false; return; }
    if (!document.querySelector('.pf-held [data-tel]')) return;
    sessionStorage.setItem('vogelapp.pfTel', '1');
    telStart = performance.now();
    const stap = () => {
      document.querySelectorAll('.pf-held [data-tel]').forEach(el => { const v = fmt(telNu(+el.dataset.tel)); if (el.textContent !== v) el.textContent = v; });
      if (performance.now() - telStart < TEL_DUUR) requestAnimationFrame(stap);
      else { telStart = null; document.querySelectorAll('.pf-held [data-tel]').forEach(el => { el.textContent = fmt(+el.dataset.tel); }); }
    };
    stap(); requestAnimationFrame(() => { heldIn = false; });
  }
  document.addEventListener('click', e => {
    const g = e.target.closest('[data-pfgroep]');
    if (g) {
      const naar = st.open === g.dataset.pfgroep ? null : g.dataset.pfgroep; st.open = naar;
      document.querySelectorAll('[data-pfgroep]').forEach(k => { const ja = k.dataset.pfgroep === naar; k.setAttribute('aria-expanded', ja); k.nextElementSibling.classList.toggle('open', ja); });
      return;
    }
    const dg = e.target.closest('[data-pfdag]');
    if (dg) {
      const sleutel = dg.dataset.pfdag + dg.dataset.pfin, naar = st.dagOpen === sleutel ? null : sleutel; st.dagOpen = naar;
      document.querySelectorAll('[data-pfdag]').forEach(k => { const ja = k.dataset.pfdag + k.dataset.pfin === naar, w = k.nextElementSibling;
        if (ja && !w.firstElementChild.innerHTML) w.firstElementChild.innerHTML = dagSoorten(k.dataset.pfdag);
        k.setAttribute('aria-expanded', ja); w.classList.toggle('open', ja); });
      return;
    }
    const mk = e.target.closest('[data-pfmaand]');
    if (mk) {
      const m = mk.dataset.pfmaand, ja = !st.maandOpen.has(m); ja ? st.maandOpen.add(m) : st.maandOpen.delete(m);
      const w = mk.nextElementSibling, binnen = w.querySelector('.pf-maanddagen');
      if (ja && !binnen.innerHTML) { const { dagen } = gegevens(); binnen.innerHTML = dagen.filter(d => d.dag.startsWith(m) && afgerondDag(d.dag)).reverse().map(d => dagRij(d, 'm')).join(''); }
      mk.setAttribute('aria-expanded', ja); w.classList.toggle('open', ja); return;
    }
    const deel = e.target.closest('[data-pfdeel]');
    if (deel) { deelDag(deel.dataset.pfdeel); return; }
    const dk = e.target.closest('[data-actie="pf-dagen"]');
    if (dk) { st.alleDagen = !st.alleDagen; dk.nextElementSibling.classList.toggle('open', st.alleDagen); dk.textContent = st.alleDagen ? 'Minder daglijsten' : `Alle ${dk.dataset.n} daglijsten`; return; }
    // zoekresultaten liggen over het kaartje heen; tik ernaast = dicht
    if (!e.target.closest('.pf-zoekwrap')) { const u = $('#pfzoekuit'); if (u && !u.hidden) u.hidden = true; }
    const kies = e.target.closest('[data-pfkies]');
    if (kies) {
      if (!$('#pfstippen') || kies.dataset.met === '0') { openKaart(kies.dataset.pfkies); return; } // geen kaartje of geen plek: uitleg op de grote kaart
      st.q = kies.dataset.pfkies; st.exact = true; const i = $('#pfzoek'); if (i) { i.value = st.q; i.blur(); }
      const uit = $('#pfzoekuit'); uit.innerHTML = ''; uit.hidden = true; werkMiniBij(true); return;
    }
    const kb = e.target.closest('[data-pfkaart]');
    if (kb) { openKaart(kb.dataset.pfkaart || null, st.q.trim() ? { q: st.q, exact: st.exact } : null); return; }
    const gk = e.target.closest('[data-actie="pf-groepen"]');
    if (gk) { st.alleGroepen = !st.alleGroepen; gk.parentElement.classList.toggle('alle', st.alleGroepen); gk.textContent = st.alleGroepen ? 'Minder groepen' : `Alle ${gk.dataset.n} groepen`; return; }
    if (e.target.closest('[data-actie="pf-naam"]')) { st.naamBewerk = true; herteken(); const i = $('#pfnaam'); if (i) { i.focus(); i.select(); } }
  });
  // Toetsenbord dicht zodra je gaat scrollen of ergens anders tikt (Jidde 15 dec); Enter sluit het ook
  document.addEventListener('touchstart', e => {
    const a = document.activeElement; if (!a || !a.matches('#pfzoek, .pf-kzoek input')) return;
    if (!e.target.closest('.pf-zoekwrap, .pf-kzoek')) a.blur();
  }, { passive: true });
  document.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.id === 'pfzoek') e.target.blur(); });
  document.addEventListener('input', e => {
    if (e.target.id !== 'pfzoek') return;
    st.q = e.target.value; st.exact = false; const uit = $('#pfzoekuit'); if (!uit) return;
    uit.innerHTML = zoekRijen(st.q); uit.hidden = !st.q.trim(); werkMiniBij();
  });
  document.addEventListener('submit', e => {
    if (!e.target.matches('[data-pfnaam]')) return;
    e.preventDefault();
    const v = ($('#pfnaam')?.value || '').trim().slice(0, 30);
    try { v ? localStorage.setItem(NAAM, v) : localStorage.removeItem(NAAM); } catch (x) {}
    st.naamBewerk = false; herteken();
    if (typeof Account !== 'undefined') Account.bewaarNaam(v);
  });
  return { scherm, instellingenScherm, na };
})();
