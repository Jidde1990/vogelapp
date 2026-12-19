// Daglijst (ontwerp Jidde 12 dec, preview v1-31): snel en gemakkelijk soorten vinden en toevoegen.
// - Dichtgeklapte regel "Je daglijst N vogelsoorten · M vogels"; opengeklapt soort + aantal, op volgorde van zien; leegmaken.
// - Verwacht hier: top 20 op kans of per groep (groepenbalk met iconen); getelde soorten blijven op hun plek.
// - Tik op + opent een klein menu: aantal, tijd (vanzelf, aanpasbaar) en plek (kaartje, vast; Aanpassen opent grote kaart).
// Gebruikt de hulpjes uit app.js (D, UI, lijsten, bewaar, vandaagStr, huidigePlek, gebiedBijPlek, omgeving, SoortRegel ...).
'use strict';
const Daglijst = (() => {
  const S = { open: false, wis: false, weergave: localStorage.getItem('vogelapp.dlweergave') || 'kans', gekozen: null, alles: false, blad: null };
  const TOP = 20;
  let GRP = null, grpBezig = false;
  const groepen = () => {
    if (GRP || grpBezig) return GRP;
    grpBezig = true;
    fetch('data/groepen.json').then(r => r.json()).then(j => { GRP = j; if (location.hash.startsWith('#/daglijst')) teken(false); }).catch(() => { GRP = { volgorde: [], groep: {}, icoon: {}, makers: [] }; });
    return null;
  };
  const groepVan = n => (GRP && GRP.groep[n]) || 'Overige vogels';
  const aantalVan = t => t.n || 1;
  const uur = t => new Date(t).toLocaleTimeString('nl-NL', { hour: '2-digit', minute: '2-digit' });
  const tijdNaarT = hhmm => { const [h, m] = hhmm.split(':').map(Number); const d = new Date(); d.setHours(h, m, 0, 0); return d.getTime(); };

  // ---------- lijst ----------
  function telling(dag) { const m = {}; for (const [n, r] of Object.entries(dag)) m[n] = r.tikken.reduce((s, t) => s + aantalVan(t), 0); return m; }
  function volgordeVanZien(dag) { return Object.keys(dag).sort((a, b) => Math.min(...dag[a].tikken.map(t => t.t)) - Math.min(...dag[b].tikken.map(t => t.t))); }

  function verwachtHier() {
    const pg = gebiedBijPlek(huidigePlek()); const plek = huidigePlek();
    const gk = pg && pg.kans && Object.keys(pg.kans).length ? pg.kans : null;
    const om = !pg && plek && GEB ? omgeving(plek) : null;
    const namen = pg ? (gk ? Object.keys(gk).filter(n => gk[n] >= 1).sort((a, b) => gk[b] - gk[a]) : pg.soorten) : om ? om.soorten : [];
    const exo = new Set(D.exoten.soorten || []);
    return { namen: namen.filter(n => !exo.has(n)), plek };
  }

  function rij(naam, m) {
    const s = D.alle[naam] || { naam };
    const slug = s.pagina || soortSlug(naam); // ook zonder pagina: tijdelijke pagina (Jidde 14 dec)
    const regel = SoortRegel.binnen({ naam, foto: s.foto, pos: s.pos, nieuw: heeftKijklijst() && !ooitGezien(naam) });
    const n = m[naam] || 0;
    return `<div class="dlrij krij ${n ? 'geteld' : ''}" data-naam="${esc(naam)}">
      ${slug ? `<a class="krij-link dl-hoofd" href="#/soort/${slug}">${regel}</a>` : `<span class="krij-link dl-hoofd">${regel}</span>`}
      ${n ? `<span class="dl-n">${n} gezien</span>` : ''}
      <button class="dl-plus" data-dl="plus" data-naam="${esc(naam)}" aria-label="Waarneming ${esc(naam)} invoeren">+</button></div>`;
  }

  const ALLE_IC = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="4" width="6.5" height="6.5" rx="2"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="2"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="2"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="2"/></svg>';
  const PIJL = '<svg class="dl-pijl" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>';

  function lijstDeel(m) {
    const q = UI.dq.trim().toLowerCase();
    if (q) {
      // meest voorkomende soorten eerst: kans in heel NL deze maand (Jidde 18 dec: bij "duif" eerst houtduif); Stadsduif wordt weinig gemeld, net als in Herken
      const KANS = (D.kansNL && D.kansNL.kans) || {}, vaak = n => Math.max(KANS[n] || 0, n === 'Stadsduif' ? 40 : 0);
      const hits = Object.values(D.alle).filter(s => s.naam.toLowerCase().includes(q)).sort((a, b) => vaak(b.naam) - vaak(a.naam) || a.naam.localeCompare(b.naam, 'nl'));
      // zachte animatie: alleen soorten die er bij deze letter nieuw bijkomen schuiven in, de rest blijft rustig staan (Jidde 16 dec)
      const vorig = S.zoekVorig || new Set(); let k = 0;
      const html = hits.map(s => { const r = rij(s.naam, m); return vorig.has(s.naam) ? r : r.replace('class="dlrij krij', `style="--i:${Math.min(k++, 8)}" class="dl-zin dlrij krij`); }).join('');
      S.zoekVorig = new Set(hits.map(s => s.naam));
      return `<div class="lijstkop">ZOEKRESULTATEN</div>${html || '<div class="infokaart">Geen vogelsoort gevonden met die naam.</div>'}`;
    }
    S.zoekVorig = null;
    const { namen, plek } = verwachtHier();
    if (!namen.length) return `<div class="lijstkop">VERWACHT HIER</div><div class="infokaart">${plek ? 'Vogels rond je plek zoeken…' : 'Gebruik je locatie, dan zie je hier welke vogels je kunt verwachten.'}</div>`;
    const wissel = `<div class="dl-wissel" role="group" aria-label="Weergave"><button data-dl="weergave" data-w="kans" class="${S.weergave === 'kans' ? 'aan' : ''}">Grootste kans</button><button data-dl="weergave" data-w="groep" class="${S.weergave === 'groep' ? 'aan' : ''}">Per groep</button></div>`;
    if (S.weergave === 'kans') {
      return `<div class="lijstkop dl-kop"><span>VERWACHT HIER <span class="lijstkop-klein">top ${Math.min(TOP, namen.length)}</span></span>${wissel}</div>`
        + namen.slice(0, S.alles ? 9999 : TOP).map(n => rij(n, m)).join('')
        + (namen.length > TOP ? `<button class="meer-knop" data-dl="alles">${S.alles ? `Alleen de top ${TOP}` : `Toon alle ${namen.length} verwachte vogelsoorten`}</button>` : '');
    }
    if (!groepen()) return `<div class="lijstkop dl-kop"><span>VERWACHT HIER</span>${wissel}</div><div class="infokaart">Groepen laden…</div>`;
    const aanwezig = GRP.volgorde.filter(g => namen.some(n => groepVan(n) === g));
    if (S.gekozen && !aanwezig.includes(S.gekozen)) S.gekozen = null;
    const chips = `<div class="dl-groepbalk"><button class="dl-gchip ${!S.gekozen ? 'aan' : ''}" data-dl="groep" data-g=""><span class="dl-grond dl-alle">${ALLE_IC}</span><span>Alle</span></button>`
      + aanwezig.map(g => `<button class="dl-gchip ${S.gekozen === g ? 'aan' : ''}" data-dl="groep" data-g="${esc(g)}"><span class="dl-grond"><span class="dl-gico" style="--m:url(${GRP.icoon[g]})"></span></span><span>${esc(g)}</span></button>`).join('') + '</div>';
    const blok = g => { const l = namen.filter(n => groepVan(n) === g); return `<div class="dl-groepkop">${esc(g)} <small>${l.length}</small></div>${l.map(n => rij(n, m)).join('')}`; };
    return `<div class="lijstkop dl-kop"><span>VERWACHT HIER</span>${wissel}</div>${chips}${S.gekozen ? blok(S.gekozen) : aanwezig.map(blok).join('')}`;
  }

  function plekRij() {
    const p = huidigePlek(); const g = gebiedBijPlek(p);
    let tekst;
    if (UI.plekBezig) tekst = 'Plek bepalen…';
    else if (!p) tekst = 'Met je locatie zie je wat hier deze maand vliegt.';
    else if (!GEB) { laadGebieden().then(() => teken(false)); tekst = 'Gebied zoeken…'; }
    else if (g) tekst = `Je bent in ${esc(g.naam)}`;
    else { const o = omgeving(p); tekst = o ? `Je bent bij ${esc(o.naam || 'je plek')}` : 'Vogels rond je plek zoeken…'; }
    return `<div class="dl-plekrij"><span>${tekst}</span>${p || UI.plekBezig ? '' /* knop Opnieuw bepalen weg: de plek werkt zichzelf bij (Jidde 16 dec) */ : '<button class="dl-locknop" data-actie="plek">Gebruik je locatie</button>' /* opvallend als de plek niet vanzelf lukt (Jidde 14 dec) */}</div>
      ${UI.plekMelding ? `<span class="import-melding">${esc(UI.plekMelding)}</span>` : ''}`;
  }

  // Plek vanzelf bepalen zodra de daglijst opent (Jidde 14 dec), ook als je terugkomt in de app.
  // Stil: lukt het niet, dan blijft de knop "Bepaal plek" staan, zonder foutmelding.
  function autoPlek() {
    if (!('geolocation' in navigator) || UI.plekBezig || !location.hash.startsWith('#/daglijst')) return;
    const p = huidigePlek(); if (p && Date.now() - p.t < 60000) return;
    UI.plekBezig = true; teken(false);
    navigator.geolocation.getCurrentPosition(pos => {
      const n = { dag: vandaagStr(), t: Date.now(), lat: +pos.coords.latitude.toFixed(5), lon: +pos.coords.longitude.toFixed(5), nauwkeurig: Math.round(pos.coords.accuracy) };
      localStorage.setItem(PLEK, JSON.stringify(n)); localStorage.removeItem('vogelapp.geenplek'); UI.plekMelding = '';
      UI.plekBezig = false; laadGebieden().then(() => { if (location.hash.startsWith('#/daglijst') && !S.blad) teken(false); });
    }, () => { UI.plekBezig = false; if (location.hash.startsWith('#/daglijst') && !S.blad) teken(false); },
    { enableHighAccuracy: true, maximumAge: 30000, timeout: 20000 });
  }
  // Onderweg (bijv. Texel, met de auto naar het volgende gebied): zolang de daglijst open is volgt de app je plek;
  // ben je meer dan 1 km verder, dan werkt "Je bent in …" en "Verwacht hier" zich vanzelf bij (Jidde 16 dec).
  let volg = null;
  function startVolgen() {
    if (volg != null || !('geolocation' in navigator)) return;
    volg = navigator.geolocation.watchPosition(pos => {
      if (!location.hash.startsWith('#/daglijst')) return stopVolgen();
      const n = { dag: vandaagStr(), t: Date.now(), lat: +pos.coords.latitude.toFixed(5), lon: +pos.coords.longitude.toFixed(5), nauwkeurig: Math.round(pos.coords.accuracy) };
      const p = huidigePlek(), km = p ? Math.hypot((n.lat - p.lat) * 111, (n.lon - p.lon) * 68) : Infinity;
      if (km < 1) { if (p) { p.t = n.t; localStorage.setItem(PLEK, JSON.stringify(p)); } return; }
      localStorage.setItem(PLEK, JSON.stringify(n)); localStorage.removeItem('vogelapp.geenplek');
      if (!S.blad && document.activeElement?.id !== 'dagzoek') laadGebieden().then(() => { if (location.hash.startsWith('#/daglijst') && !S.blad) teken(false); });
    }, () => {}, { enableHighAccuracy: false, maximumAge: 60000, timeout: 30000 });
  }
  function stopVolgen() { if (volg != null) { navigator.geolocation.clearWatch(volg); volg = null; } }
  let binnen = false;
  window.addEventListener('hashchange', () => { if (!location.hash.startsWith('#/daglijst')) { binnen = false; stopVolgen(); } });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') autoPlek(); });

  // Daglijst afronden (Jidde 15 dec): één lijst per dag. Afronden bewaart het tijdstip in vogelapp.afgerond {datum: ms}.
  // Een lijst is afgerond als de dag voorbij is (middernacht = vanzelf afgerond), of als er na het afronden niets meer is geteld.
  // Tel je na het afronden nog iets, dan is de lijst van vandaag vanzelf weer open.
  const AF_KEY = 'vogelapp.afgerond';
  const afgerondLijst = () => { try { return JSON.parse(localStorage.getItem(AF_KEY) || '{}'); } catch (e) { return {}; } };
  function afgerondOp(datum) {
    const ts = afgerondLijst()[datum]; if (!ts) return null;
    const dag = lijsten()[datum] || {};
    const laatste = Math.max(0, ...Object.values(dag).flatMap(r => (r.tikken || []).map(t => t.t)));
    return laatste > ts ? null : ts;
  }
  function rondAf() { const a = afgerondLijst(); a[vandaagStr()] = Date.now(); localStorage.setItem(AF_KEY, JSON.stringify(a)); S.open = true; S.wis = false; teken(false); }

  function scherm() {
    if (!binnen) { binnen = true; setTimeout(() => { autoPlek(); startVolgen(); }, 0); }
    groepen();
    const dag = vandaagLijst(); const m = telling(dag);
    const zien = volgordeVanZien(dag);
    const totaal = Object.values(m).reduce((a, b) => a + b, 0);
    const af = zien.length ? afgerondOp(vandaagStr()) : null;
    const dagregel = !zien.length
      ? `<div class="dl-dagregel dl-leeg"><span class="dl-drt"><b>Je daglijst</b><small>Nog niets ingevoerd. Tik op + bij een vogel.</small></span></div>`
      : `<div class="dl-dagblok ${S.open ? 'open' : ''}">
        <button class="dl-dagregel" data-dl="open" aria-expanded="${S.open}"><span class="dl-drt"><small>${af ? `Je daglijst · opgeslagen om ${uur(af)}` : 'Je daglijst'}</small><b><span class="dl-drn">${zien.length}</span> ${zien.length === 1 ? 'vogelsoort' : 'vogelsoorten'} · ${totaal} ${totaal === 1 ? 'vogel' : 'vogels'}</b></span><span class="dl-pijlrond">${PIJL}</span></button>
        ${S.open ? `<div class="dl-paneel">${af ? `<p class="dl-afgerond">Je daglijst is opgeslagen. Tel je vandaag nog een vogel, dan gaat hij vanzelf weer open.</p>` : ''}<div class="dl-paneelknoppen">${af ? '<button class="dl-deelknop" data-dl="deel">Deel je daglijst</button>' : '<button class="dl-deelknop" data-dl="opslaandeel">Opslaan en delen</button><button class="dl-afrondknop" data-dl="afronden">Opslaan</button>'}</div>${zien.map(n => `<button class="dl-kort" data-dl="bekijk" data-naam="${esc(n)}"><span>${esc(n)}</span><b>${m[n]} gezien</b></button>`).join('')}
          ${S.wis ? `<div class="dl-wisvraag"><span>Hele daglijst leegmaken? Dit kan je niet ongedaan maken.</span><div><button class="dl-wis-nee" data-dl="wisnee">Annuleer</button><button class="dl-wis-ja" data-dl="wisja">Leegmaken</button></div></div>`
            : `<div class="dl-dagknoppen"><button class="dl-dicht dl-wis" data-dl="wis">Daglijst leegmaken</button><button class="dl-dicht" data-dl="open">Dichtklappen</button></div>`}</div>` : ''}
      </div>`;
    return `
    <div class="kop dl-titel">
      <div class="streep"></div>
      <h1>Mijn daglijst <span class="accent">vandaag</span></h1>
      ${plekRij()}
      ${localStorage.getItem('vogelapp.geenplek') ? '<div class="melding">Je telefoon geeft je plek nog niet door. Sta locatie toe voor deze site, dan bewaren we bij elke waarneming ook waar je was.</div>' : ''}
    </div>
    ${dagregel}
    <label class="veld dl-zoekveld">Vogelsoort zoeken<input id="dagzoek" type="search" value="${esc(UI.dq)}" placeholder="${SP.status === 'luistert' ? 'Zeg het nu, bijv. “2 kokmeeuwen”' : SP.status === 'start' ? 'Even wachten…' : 'Typ een naam, bijv. “kool”'}" autocomplete="off">${SR ? `<button type="button" class="dl-mic ${SP.status === 'luistert' ? 'aan' : SP.status === 'start' ? 'start' : ''}" data-dl="spraak" aria-label="${SP.status ? 'Stop met luisteren' : 'Vogel inspreken'}">${MIC}</button>` : ''}</label>
    ${spraakMelding()}
    <div class="dl-lijst">${lijstDeel(m)}</div>
    ${zien.length ? `<div class="dl-paneelknoppen dl-eind">${af ? '<button class="dl-deelknop" data-dl="deel">Deel je daglijst</button>' : '<button class="dl-deelknop" data-dl="opslaandeel">Opslaan en delen</button><button class="dl-afrondknop" data-dl="afronden">Opslaan</button>'}</div>` : ''}
    <div class="kaartje levens">
      <strong>Jouw soortenlijst</strong>
      <span>${(() => { const l = levenslijst(); const n = Object.keys(l.soorten || {}).length;
        return n ? `${n} vogelsoorten uit je Waarneming-export (ingeladen ${datumKort(l.ingeladen)}). Daarmee weet de app wat nieuw voor jou is.`
          : 'Laad je export van Waarneming.nl in, dan weet de app welke soorten nieuw voor jou zijn. Het bestand blijft alleen op deze telefoon.'; })()}</span>
      <label class="knop-wit-rand">${Object.keys(levenslijst().soorten || {}).length ? 'Nieuwe export inladen' : 'Export inladen'}<input id="export" type="file" accept=".csv,text/csv" hidden></label>
      ${UI.importMelding ? `<span class="import-melding">${esc(UI.importMelding)}</span>` : ''}
    </div>
    ${GRP && GRP.makers.length && S.weergave === 'groep' ? `<p class="bron">Vogelsilhouetten: PhyloPic. ${esc(GRP.makers.join(' · '))}.</p>` : ''}`;
  }

  // ---------- invoermenu ----------
  // blad = { naam, n, tijd, tijdAuto, lat, lon, gps:{lat,lon,nauwkeurig}|null, handmatig, edit: index tik | null }
  function els() {
    let a = document.getElementById('dl-achter');
    if (!a) {
      document.body.insertAdjacentHTML('beforeend', `<div id="dl-achter" class="dl-achter" hidden></div>
        <div id="dl-blad" class="dl-blad" role="dialog" aria-label="Waarneming invoeren" hidden>
          <div id="dl-boven"></div>
          <div class="dl-plek"><div class="dl-veldkop" id="dl-plekkop"></div>
            <div class="dl-minikaart" id="dl-mini"><div class="dl-kaartvlak" id="dl-minivlak"></div><span class="dl-speld" aria-hidden="true"></span><span class="dl-geenplek" id="dl-geenplek" hidden>Plek nog onbekend</span><button class="dl-hierknop" id="dl-hierknop" data-dl="hiernu" hidden>Huidige locatie toevoegen</button><button class="dl-aanpas" data-dl="groot" tabindex="-1">Aanpassen</button></div></div>
          <div id="dl-onder"></div>
        </div>
        <div id="dl-groot" class="dl-groot" role="dialog" aria-label="Plek op de kaart" hidden></div>`);
      a = document.getElementById('dl-achter');
    }
    return { achter: a, blad: document.getElementById('dl-blad'), boven: document.getElementById('dl-boven'), onder: document.getElementById('dl-onder'), plekkop: document.getElementById('dl-plekkop'), groot: document.getElementById('dl-groot') };
  }
  const tikkenVan = naam => (vandaagLijst()[naam] || { tikken: [] }).tikken;

  function openBlad(naam) {
    const p = huidigePlek();
    const gps = p && Date.now() - p.t < 5 * 60000 ? { lat: p.lat, lon: p.lon, nauwkeurig: p.nauwkeurig } : null;
    // tijd en plek horen bij het moment van de tik op +, niet bij Opslaan (Jidde 16 dec)
    S.blad = { naam, n: 1, tPlus: Date.now(), tijd: uur(Date.now()), tijdAuto: true, gps, lat: gps ? gps.lat : null, lon: gps ? gps.lon : null, handmatig: false, edit: null };
    const e = els(); e.achter.hidden = false; e.blad.hidden = false;
    tekenBlad(); maakMini();
    vraagGps();
  }
  function vraagGps() {
    if (!('geolocation' in navigator)) return;
    navigator.geolocation.getCurrentPosition(pos => {
      if (!S.blad) return;
      const g = { lat: +pos.coords.latitude.toFixed(5), lon: +pos.coords.longitude.toFixed(5), nauwkeurig: Math.round(pos.coords.accuracy) };
      localStorage.setItem(PLEK, JSON.stringify({ dag: vandaagStr(), t: Date.now(), ...g })); localStorage.removeItem('vogelapp.geenplek');
      S.blad.gps = g;
      if (!S.blad.handmatig && S.blad.edit == null) { S.blad.lat = g.lat; S.blad.lon = g.lon; zetMini(); }
      tekenBlad();
    }, () => { localStorage.setItem('vogelapp.geenplek', '1'); if (S.blad) { S.blad.gpsMislukt = true; tekenBlad(); } }, { enableHighAccuracy: true, maximumAge: 30000, timeout: 15000 });
  }
  function hierNu() { // knop "Huidige locatie toevoegen": één keer de plek ophalen (vraagt zo nodig toestemming)
    const b = S.blad; if (!b || !('geolocation' in navigator)) return;
    b.hierBezig = true; b.hierMelding = ''; tekenBlad();
    navigator.geolocation.getCurrentPosition(pos => {
      if (S.blad !== b) return;
      const g = { lat: +pos.coords.latitude.toFixed(5), lon: +pos.coords.longitude.toFixed(5), nauwkeurig: Math.round(pos.coords.accuracy) };
      Object.assign(b, { gps: g, lat: g.lat, lon: g.lon, handmatig: false, hierBezig: false, gpsMislukt: false });
      tekenBlad(); if (MINI) MINI.jumpTo({ center: [g.lon, g.lat], zoom: 15.5 }); else maakMini();
    }, () => { if (S.blad !== b) return; b.hierBezig = false; b.hierMelding = 'Locatie staat uit. Zet hem aan bij de instellingen van je telefoon, of wijs de plek aan via Aanpassen.'; tekenBlad(); },
    { enableHighAccuracy: true, maximumAge: 0, timeout: 20000 });
  }
  function sluitBlad() {
    S.blad = null; const e = els(); e.achter.hidden = true; e.blad.hidden = true; sluitGroot(); if (MINI) { MINI.remove(); MINI = null; }
  }
  const zelfdePlek = (a, b) => a && b && Math.abs(a.lat - b.lat) < 2e-5 && Math.abs(a.lon - b.lon) < 2e-5;

  function tekenBlad() {
    const b = S.blad; if (!b) return; const e = els();
    const s = D.alle[b.naam] || { naam: b.naam };
    const eerder = tikkenVan(b.naam).map((t, i) => ({ t, i })).sort((x, y) => x.t.t - y.t.t);
    const al = eerder.reduce((a, x) => a + aantalVan(x.t), 0);
    const auto = b.tijdAuto && b.edit == null;
    e.boven.innerHTML = `<div class="dl-bladkop">${s.foto ? `<img src="${s.foto}" alt="" style="object-position:${s.pos || '50% 50%'}">` : `<span class="dl-letter">${esc(b.naam[0])}</span>`}<div><b>${esc(b.naam)}</b><small>${eerder.length ? `Vandaag al ${al} gezien` : 'Nieuwe waarneming'}</small></div>
        <button class="dl-sluit" data-dl="sluit" aria-label="Sluiten">×</button></div>
      ${eerder.length ? `<div class="dl-eerder">${eerder.map(({ t, i }) => { const k = b.edit === i; return `<div class="${k ? 'kies' : ''}"><span>${uur(t.t)}</span><span>${aantalVan(t)} gezien</span><button data-dl="pas" data-i="${i}" aria-label="Waarneming van ${uur(t.t)} ${k ? 'niet aanpassen' : 'aanpassen'}">${k ? 'Annuleer' : 'Aanpassen'}</button></div>`; }).join('')}</div>` : ''}
      <div class="dl-aantal"><span>${b.edit != null ? `Aantal om ${uur(tikkenVan(b.naam)[b.edit].t)}` : 'Aantal'}</span>
        <button class="dl-stap" data-dl="stap" data-s="-1" aria-label="Eén minder" ${b.n <= 1 ? 'disabled' : ''}>−</button><output>${b.n}</output><button class="dl-stap" data-dl="stap" data-s="1" aria-label="Eén meer">+</button></div>
      <div class="dl-tijdrij ${auto ? 'stil' : ''}"><div class="dl-veldkop"><label for="dl-tijd">Tijd</label>${auto || b.edit != null ? '' : '<button class="dl-terug" data-dl="nu">Terug naar nu</button>'}</div><input id="dl-tijd" type="time" value="${auto ? uur(b.tPlus) : b.tijd}"></div>`;
    const plekAnders = b.edit == null && b.gps && b.lat != null && !zelfdePlek(b, b.gps);
    e.plekkop.innerHTML = `<span class="dl-plekkop">Locatie</span>${plekAnders ? '<button class="dl-terug" data-dl="hier">Terug naar huidige locatie</button>' : ''}`;
    document.getElementById('dl-geenplek').hidden = b.lat != null;
    // Geen automatische locatie (staat uit of lukte niet): blauwe knop om één keer je plek op te halen (Jidde 16 dec)
    const hk = document.getElementById('dl-hierknop');
    hk.hidden = !(b.lat == null && b.edit == null && (b.gpsMislukt || localStorage.getItem('vogelapp.geenplek')));
    hk.disabled = !!b.hierBezig; hk.textContent = b.hierBezig ? 'Locatie ophalen…' : 'Huidige locatie toevoegen';
    if (b.hierMelding) document.getElementById('dl-geenplek').textContent = b.hierMelding;
    e.onder.innerHTML = `<button class="dl-opslaan" data-dl="opslaan">${b.edit != null ? 'Aanpassing opslaan' : 'Opslaan'}</button>
      ${b.edit != null ? `<button class="dl-verwijder" data-dl="weg">Deze waarneming verwijderen</button>` : ''}`;
  }

  function opslaan() {
    const b = S.blad; const tv = (document.getElementById('dl-tijd') || {}).value || b.tijd;
    const oud = b.edit != null ? (vandaagLijst()[b.naam] || { tikken: [] }).tikken[b.edit] : null;
    const t = b.tijdAuto && b.edit == null ? b.tPlus : oud && tv === uur(oud.t) ? oud.t : tijdNaarT(tv); // tijd niet veranderd: precieze tijd houden
    const l = lijsten(); const dag = l[vandaagStr()] ||= {};
    const r = dag[b.naam] ||= { eerste: t, tikken: [] };
    const zelfde = oud && oud.lat === b.lat && oud.lon === b.lon;
    const pos = b.lat != null ? { lat: b.lat, lon: b.lon, nauwkeurig: zelfde ? oud.nauwkeurig : b.handmatig ? null : (b.gps ? b.gps.nauwkeurig : null) } : { lat: null, lon: null, nauwkeurig: null };
    const w = { t, n: b.n, ...pos, ...(b.handmatig ? { handmatig: true } : {}) };
    let nieuw = false;
    if (b.edit != null) Object.assign(r.tikken[b.edit], w); else { nieuw = !r.tikken.length; r.tikken.push(w); }
    r.tikken.sort((x, y) => x.t - y.t); r.eerste = r.tikken[0].t;
    bewaar(l);
    if (w.lat == null) plek(t, b.naam);
    const naam = b.naam; sluitBlad(); UI.dq = ''; teken(false); puls();
    if (nieuw && b.edit == null) eersteMelder(naam);
  }
  function verwijder() {
    const b = S.blad; const l = lijsten(); const r = l[vandaagStr()]?.[b.naam]; if (!r) return;
    r.tikken.splice(b.edit, 1);
    if (!r.tikken.length) delete l[vandaagStr()][b.naam]; else r.eerste = r.tikken[0].t;
    bewaar(l);
    if (!r.tikken.length) { sluitBlad(); teken(false); return; }
    Object.assign(b, { edit: null, n: 1, tijd: uur(Date.now()), tijdAuto: true, handmatig: false, lat: b.gps ? b.gps.lat : null, lon: b.gps ? b.gps.lon : null });
    tekenBlad(); zetMini(); teken(false);
  }
  function puls() {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const r = document.querySelector('.dl-dagblok, .dl-dagregel');
    if (r) r.animate([{ boxShadow: '0 0 0 3px #5466E8' }, { boxShadow: '0 0 0 0 rgba(84,102,232,0)' }], { duration: 700, easing: 'ease-out' });
  }

  // ---------- kaartjes (MapLibre, OpenFreeMap) ----------
  const STIJL = 'https://tiles.openfreemap.org/styles/liberty';
  let LIB = null, MINI = null, GROOT = null;
  function laadLib() {
    if (window.maplibregl) return Promise.resolve();
    if (LIB) return LIB;
    const css = document.createElement('link'); css.rel = 'stylesheet'; css.href = 'lib/maplibre/maplibre-gl.css'; document.head.appendChild(css);
    LIB = new Promise((ok, fout) => { const s = document.createElement('script'); s.src = 'lib/maplibre/maplibre-gl.js'; s.onload = ok; s.onerror = fout; document.head.appendChild(s); });
    return LIB;
  }
  const midden = b => b.lat != null ? [b.lon, b.lat] : (() => { const g = gebiedBijPlek(huidigePlek()); return g ? g.punt : [5.3, 52.1]; })();
  function maakMini() {
    laadLib().then(() => {
      if (!S.blad || MINI) return;
      MINI = new maplibregl.Map({ container: 'dl-minivlak', style: STIJL, center: midden(S.blad), zoom: S.blad.lat != null ? 15.5 : 7, interactive: false, attributionControl: false, fadeDuration: 0 });
      typeof herstelTegels === 'function' && herstelTegels(MINI, typeof STIJL === 'string' ? STIJL : null);
    }).catch(() => {});
  }
  function zetMini() { if (MINI && S.blad) MINI.jumpTo({ center: midden(S.blad), zoom: S.blad.lat != null ? Math.max(MINI.getZoom(), 15) : 7 }); }

  function openGroot() {
    const b = S.blad; if (!b) return; const e = els();
    b.start = { lat: b.lat, lon: b.lon };
    e.groot.innerHTML = `<div class="dl-grootkop"><div><b>Plek van de waarneming</b><small>Schuif de kaart tot de stip op de goede plek staat.</small></div><button class="dl-annuleer" data-dl="annuleer">Annuleer</button></div>
      <div class="dl-grootkaart"><div class="dl-kaartvlak" id="dl-grootvlak"></div><span class="dl-speld" aria-hidden="true"></span>
        <span class="dl-zoom"><button class="dl-kaartknop" data-dl="zoom" data-z="1" aria-label="Inzoomen">+</button><button class="dl-kaartknop" data-dl="zoom" data-z="-1" aria-label="Uitzoomen">−</button></span>
        <button class="dl-kies" data-dl="kies" hidden>Kies deze plek</button>
        <button class="dl-hiergroot" data-dl="hiergroot" hidden>Terug naar huidige locatie</button></div>`;
    e.groot.hidden = false;
    laadLib().then(() => {
      GROOT = new maplibregl.Map({ container: 'dl-grootvlak', style: STIJL, center: midden(b), zoom: b.lat != null ? (MINI ? MINI.getZoom() : 15.5) : 7, attributionControl: { compact: true }, dragRotate: false, pitchWithRotate: false });
      GROOT.touchZoomRotate.disableRotation();
      typeof herstelTegels === 'function' && herstelTegels(GROOT, typeof STIJL === 'string' ? STIJL : null);
      const kies = e.groot.querySelector('.dl-kies'), hier = e.groot.querySelector('.dl-hiergroot');
      const werkBij = () => {
        const c = GROOT.getCenter(); const pos = { lat: c.lat, lon: c.lng };
        kies.hidden = b.start.lat != null && zelfdePlek(pos, b.start);
        hier.hidden = !b.gps || zelfdePlek(pos, b.gps);
      };
      GROOT.on('movestart', () => { kies.classList.add('weg'); });
      GROOT.on('moveend', () => { kies.classList.remove('weg'); werkBij(); });
      werkBij();
    }).catch(() => { e.groot.querySelector('.dl-grootkaart').insertAdjacentHTML('beforeend', '<div class="infokaart">De kaart kon niet laden.</div>'); });
  }
  function sluitGroot() { const e = els(); if (GROOT) { GROOT.remove(); GROOT = null; } e.groot.hidden = true; e.groot.innerHTML = ''; }

  // ---------- delen (daglijst-delen.js, pas laden als je erom vraagt) ----------
  let DEEL = null;
  function laadDelen() {
    if (window.DaglijstDelen) return Promise.resolve();
    return DEEL ||= new Promise((ok, fout) => { const s = document.createElement('script'); s.src = 'daglijst-delen.js'; s.onload = ok; s.onerror = () => { DEEL = null; fout(); }; document.head.appendChild(s); });
  }


  // ---------- inspreken (Jidde 18 dec): "2 kokmeeuwen" zeggen en de waarneming staat erin, zonder zoeken of tikken ----------
  // Klein microfoontje in het zoekveld. Meteen opslaan (tijd en plek zoals bij + en Opslaan) met "Ongedaan maken".
  // Niet verstaan: geen keuzelijst, gewoon opnieuw luisteren (Jidde 18 dec 18:34).
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  const MIC = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg>';
  const SP = { status: '', melding: null, rec: null, pogingen: 0 };
  const GETAL = { een: 1, 'één': 1, 'eén': 1, twee: 2, drie: 3, vier: 4, vijf: 5, zes: 6, zeven: 7, acht: 8, negen: 9, tien: 10, elf: 11, twaalf: 12, dertien: 13, veertien: 14, vijftien: 15, zestien: 16, zeventien: 17, achttien: 18, negentien: 19, twintig: 20, dertig: 30, veertig: 40, vijftig: 50, zestig: 60, zeventig: 70, tachtig: 80, negentig: 90, honderd: 100 };
  const VUL = new Set(['keer', 'stuks', 'stuk', 'x', 'maal', 'de', 'het', 'een paar', 'nog', 'en', 'ik', 'zie', 'zag', 'hoor', 'hoorde', 'gezien', 'gehoord']);
  const kaal = t => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
  function getal(w) {
    if (/^\d+$/.test(w)) return +w;
    const g = GETAL[w] ?? GETAL[kaal(w)]; if (g) return g;
    const m = kaal(w).match(/^(een|twee|drie|vier|vijf|zes|zeven|acht|negen)en(twintig|dertig|veertig|vijftig|zestig|zeventig|tachtig|negentig)$/);
    return m ? GETAL[m[1]] + GETAL[m[2]] : null;
  }
  // meervoud naar enkelvoud, alleen het laatste woord: kokmeeuwen, koolmezen, ganzen, duiven, zwanen, reigers
  function enkelvouden(t) {
    const w = t.split(' '), l = w.pop(), voor = w.length ? w.join(' ') + ' ' : '';
    const v = new Set([l]);
    if (/mezen$/.test(l)) v.add(l.replace(/mezen$/, 'mees'));
    if (/zen$/.test(l)) v.add(l.replace(/zen$/, 's'));
    if (/ven$/.test(l)) v.add(l.replace(/ven$/, 'f'));
    if (/s$/.test(l)) v.add(l.replace(/s$/, ''));
    if (/t?jes?$/.test(l)) v.add(l.replace(/t?jes?$/, ''));
    if (/en$/.test(l)) { const k = l.replace(/en$/, ''); v.add(k); const m = k.match(/^(.*[^aeiou])([aeiou])([^aeiou])$/); if (m) v.add(m[1] + m[2] + m[2] + m[3]); if (/(.)\1$/.test(k)) v.add(k.slice(0, -1)); }
    return [...v].map(x => voor + x);
  }
  function afstand(a, b) {
    const d = Array.from({ length: b.length + 1 }, (_, j) => j);
    for (let i = 1; i <= a.length; i++) { let p = d[0]; d[0] = i; for (let j = 1; j <= b.length; j++) { const t = d[j]; d[j] = Math.min(d[j] + 1, d[j - 1] + 1, p + (a[i - 1] === b[j - 1] ? 0 : 1)); p = t; } }
    return d[b.length];
  }
  // "2 kokmeeuwen", "twee kokmeeuwen", "kokmeeuw 3", "drie keer staartmees" -> { naam, n } of null
  function begrijp(zin) {
    const w = kaal(zin).split(' ').filter(Boolean); let n = null; const rest = [];
    for (const x of w) { const g = getal(x); if (g != null && n == null && !(g === 1 && x === 'een' && rest.length)) n = g; else if (!VUL.has(x)) rest.push(x); }
    if (!rest.length) return null;
    const namen = Object.keys(D.alle), tekst = rest.join(' ');
    const vormen = enkelvouden(tekst).flatMap(v => [v, v.replace(/ /g, '')]);
    const sleutel = x => kaal(x).replace(/ /g, '');
    for (const v of vormen) { const h = namen.find(nm => sleutel(nm) === v.replace(/ /g, '')); if (h) return { naam: h, n: n || 1 }; }
    let best = null, bd = 99;
    for (const nm of namen) { const k = sleutel(nm); for (const v of vormen) { const d = afstand(k, v.replace(/ /g, '')); if (d < bd) { bd = d; best = nm; } } }
    return best && bd <= Math.max(1, Math.floor(sleutel(best).length * 0.15)) ? { naam: best, n: n || 1 } : null;
  }
  function spraakMelding() {
    const m = SP.melding; if (!m) return '';
    if (m.soort === 'ok') return `<div class="dl-spraakmelding" role="status"><span><b>${esc(m.naam)}</b>, ${m.n} gezien. Opgeslagen.<small>Gehoord: “${esc(m.gehoord)}”</small></span><button data-dl="spraakterug">Ongedaan maken</button></div>`;
    return `<div class="dl-spraakmelding zacht" role="status"><span>${esc(m.tekst)}${m.gehoord ? `<small>Gehoord: “${esc(m.gehoord)}”</small>` : ''}</span></div>`;
  }
  function zetMelding(m, ms) { SP.melding = m; clearTimeout(SP.mt); if (ms) SP.mt = setTimeout(() => { SP.melding = null; if (location.hash.startsWith('#/daglijst')) teken(false); }, ms); }
  function luister(opnieuw) {
    if (!SR) return;
    if (!opnieuw) SP.pogingen = 0;
    try { SP.rec && SP.rec.abort(); } catch (e) {}
    const r = new SR(); SP.rec = r; r.lang = 'nl-NL'; r.interimResults = false; r.continuous = false; r.maxAlternatives = 5;
    let klaar = false;
    r.onresult = e => {
      klaar = true; const alts = [...e.results[0]].map(a => a.transcript);
      for (const a of alts) { const b = begrijp(a); if (b) { SP.status = ''; spraakOpslaan(b.naam, b.n, a); return; } }
      // niet verstaan: niet vanzelf opnieuw starten (elke start geeft op de iPhone een piepje, Jidde 19 dec)
      zetMelding({ soort: 'niet', tekst: 'Dat verstond ik niet. Tik op de microfoon en zeg het nog een keer.', gehoord: alts[0] || '' }, 0);
      SP.status = ''; teken(false);
    };
    r.onerror = e => {
      klaar = true; SP.status = '';
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed') zetMelding({ soort: 'niet', tekst: 'De microfoon staat uit voor deze app. Zet hem aan bij de instellingen van je telefoon.' }, 9000);
      else if (e.error === 'no-speech') zetMelding(null);
      else if (e.error !== 'aborted') zetMelding({ soort: 'niet', tekst: 'Inspreken lukte nu niet. Tik op de microfoon en probeer het nog een keer.' }, 7000);
      teken(false);
    };
    // pas rood als de microfoon echt opneemt (op de iPhone duurt het opstarten even)
    const nuAan = () => { if (SP.rec === r && SP.status === 'start') { SP.status = 'luistert'; teken(false); } };
    r.onaudiostart = nuAan; r.onsoundstart = nuAan; r.onspeechstart = nuAan;
    r.onend = () => { if (!klaar && SP.rec === r && SP.status) { SP.status = ''; teken(false); } };
    r.start(); SP.status = 'start'; zetMelding(null); teken(false);
  }
  function spraakOpslaan(naam, n, gehoord) {
    const t = Date.now(), p = huidigePlek(), vers = p && Date.now() - p.t < 120000 && p.lat != null;
    const l = lijsten(); const dag = l[vandaagStr()] ||= {};
    const r = dag[naam] ||= { eerste: t, tikken: [] }; const nieuw = !r.tikken.length;
    r.tikken.push({ t, n, lat: vers ? p.lat : null, lon: vers ? p.lon : null, nauwkeurig: vers ? p.nauwkeurig : null });
    r.tikken.sort((x, y) => x.t - y.t); r.eerste = r.tikken[0].t;
    bewaar(l);
    if (!vers) plek(t, naam);
    zetMelding({ soort: 'ok', naam, n, t, gehoord }, 9000);
    UI.dq = ''; teken(false); puls();
    if (nieuw) eersteMelder(naam);
  }
  function spraakTerug() {
    const m = SP.melding; if (!m || m.soort !== 'ok') return;
    const l = lijsten(); const r = l[vandaagStr()]?.[m.naam];
    if (r) { r.tikken = r.tikken.filter(x => x.t !== m.t); if (!r.tikken.length) delete l[vandaagStr()][m.naam]; else r.eerste = r.tikken[0].t; bewaar(l); }
    zetMelding(null); teken(false);
  }
  window.__dlSpraak = { begrijp };

  // ---------- tikken ----------
  // Knop Aanpassen op het kleine kaartje: verschijnt bij tikken én meteen zodra je over het kaartje schuift (Jidde 15 dec).
  function toonAanpas(mini) { mini.classList.add('toon'); clearTimeout(mini._t); mini._t = setTimeout(() => mini.classList.remove('toon'), 4000); mini.querySelector('.dl-aanpas').tabIndex = 0; }
  document.addEventListener('pointerdown', e => { const mini = e.target.closest && e.target.closest('#dl-mini'); if (mini && !e.target.closest('[data-dl]')) toonAanpas(mini); }, { passive: true });
  document.addEventListener('click', e => {
    const k = e.target.closest('[data-dl]');
    if (!k) {
      if (e.target.id === 'dl-achter' && S.blad) sluitBlad();
      const mini = e.target.closest('#dl-mini');
      if (mini) toonAanpas(mini);
      return;
    }
    e.preventDefault();
    const d = k.dataset, a = d.dl, b = S.blad;
    if (a === 'plus' || a === 'bekijk') openBlad(d.naam);
    else if (a === 'open') { S.open = !S.open; S.wis = false; teken(false); }
    else if (a === 'wis') { S.wis = true; teken(false); }
    else if (a === 'wisnee') { S.wis = false; teken(false); }
    else if (a === 'wisja') { const l = lijsten(); delete l[vandaagStr()]; bewaar(l); S.wis = false; S.open = false; teken(false); }
    else if (a === 'afronden') rondAf();
    else if (a === 'opslaandeel') { rondAf(); laadDelen().then(() => DaglijstDelen.open()).catch(() => {}); } // Opslaan en delen (Jidde 15 dec)
    else if (a === 'deel') laadDelen().then(() => DaglijstDelen.open()).catch(() => {});
    else if (a === 'alles') { S.alles = !S.alles; teken(false); }
    else if (a === 'weergave') { S.weergave = d.w; S.gekozen = null; localStorage.setItem('vogelapp.dlweergave', d.w); teken(false); }
    else if (a === 'groep') {
      S.gekozen = d.g || null; teken(false);
      const balk = document.querySelector('.dl-groepbalk'); if (balk && window.scrollY > balk.offsetTop) window.scrollTo(0, balk.offsetTop - 4);
      const aan = document.querySelector('.dl-gchip.aan'); if (aan) aan.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' });
    }
    else if (a === 'spraak') { if (SP.status) { try { SP.rec && SP.rec.stop(); } catch (e) {} SP.status = ''; teken(false); } else luister(false); }
    else if (a === 'spraakterug') spraakTerug();
    else if (!b) return;
    else if (a === 'sluit') sluitBlad();
    else if (a === 'stap') { b.n = Math.max(1, b.n + +d.s); tekenBlad(); }
    else if (a === 'nu') { b.tPlus = Date.now(); b.tijd = uur(b.tPlus); b.tijdAuto = true; tekenBlad(); }
    else if (a === 'hier') { if (b.gps) { b.lat = b.gps.lat; b.lon = b.gps.lon; b.handmatig = false; } tekenBlad(); zetMini(); }
    else if (a === 'pas') {
      const i = +d.i;
      if (b.edit === i) Object.assign(b, { edit: null, n: 1, tijd: uur(Date.now()), tijdAuto: true, handmatig: false, lat: b.gps ? b.gps.lat : null, lon: b.gps ? b.gps.lon : null });
      else { const t = tikkenVan(b.naam)[i]; Object.assign(b, { edit: i, n: aantalVan(t), tijd: uur(t.t), tijdAuto: false, lat: t.lat, lon: t.lon, handmatig: !!t.handmatig }); }
      tekenBlad(); zetMini();
    }
    else if (a === 'weg') verwijder();
    else if (a === 'opslaan') opslaan();
    else if (a === 'groot') openGroot();
    else if (a === 'hiernu') hierNu();
    else if (a === 'zoom' && GROOT) { +d.z > 0 ? GROOT.zoomIn() : GROOT.zoomOut(); }
    else if (a === 'annuleer') sluitGroot();
    else if (a === 'hiergroot' && GROOT && b.gps) GROOT.easeTo({ center: [b.gps.lon, b.gps.lat], duration: 400 });
    else if (a === 'kies' && GROOT) {
      const c = GROOT.getCenter(), z = GROOT.getZoom();
      b.lat = +c.lat.toFixed(5); b.lon = +c.lng.toFixed(5); b.handmatig = !(b.gps && zelfdePlek(b, b.gps));
      sluitGroot(); tekenBlad(); if (MINI) MINI.jumpTo({ center: [b.lon, b.lat], zoom: z }); else maakMini();
    }
  });
  document.addEventListener('change', e => { if (e.target.id === 'dl-tijd' && S.blad) { S.blad.tijd = e.target.value; S.blad.tijdAuto = false; tekenBlad(); } });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && S.blad) { if (GROOT) sluitGroot(); else sluitBlad(); } });
  window.addEventListener('hashchange', () => { if (S.blad) sluitBlad(); });

  window.__dlKaart = () => ({ mini: MINI, groot: GROOT });
  return { scherm, afgerondOp };
})();
