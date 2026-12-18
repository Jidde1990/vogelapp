// Vogelapp: gewone JavaScript, geen bouwstap.
// Schermen: #/vandaag, #/soort/<slug>, #/daglijst, #/doorsturen, #/herken, #/jij
'use strict';

const MAANDEN = ['januari', 'februari', 'maart', 'april', 'mei', 'juni', 'juli', 'augustus', 'september', 'oktober', 'november', 'december'];
let GEBIED = '';   // naam van het gekozen gebied
const D = {};            // data uit /data
const UI = { importMelding: '', q: '', sort: localStorage.getItem('vogelapp.sort') || 'groep', sortOpen: false, info: false, dq: '' };

// ---------- hulpjes ----------
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const vandaagStr = () => new Date().toLocaleDateString('sv-SE'); // JJJJ-MM-DD in lokale tijd
const dagNummer = () => Math.floor(Date.now() / 864e5);
const tijd = ms => new Date(ms).toLocaleTimeString('nl-NL', { hour: '2-digit', minute: '2-digit' });
const datumKort = iso => iso ? new Date(iso + 'T12:00').toLocaleDateString('nl-NL', { day: 'numeric', month: 'short' }).replace('.', '') : '';
const woord = p => p >= 50 ? 'grote kans' : p >= 20 ? 'goede kans' : p >= 5 ? 'met wat geluk' : 'bijzonder';
// "Blauwe kiekendief: Naam (CC BY); Zilvermeeuw: Naam ()" -> { 'Blauwe kiekendief': 'Naam · CC BY', ... } (fotobron achter ©, Jidde 16 dec)
function fotoBronnen(t) {
  const uit = {}; String(t || '').split(/;\s*/).forEach(d => { const i = d.indexOf(':'); if (i < 1) return;
    const m = d.slice(i + 1).trim().match(/^(.*?)\s*(?:\(([^)]*)\))?$/); uit[d.slice(0, i).trim()] = m[2] ? `${m[1]} · ${m[2]}` : m[1]; });
  return uit;
}
const ICON = {
  plek: '<svg class="plek-ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/></svg>',
  pijl: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg>',
  terug: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>',
  zoek: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>',
  sort: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4v16M3 16l4 4 4-4M17 20V4M13 8l4-4 4 4"/></svg>',
  vink: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12l5 5 9-10"/></svg>',
  plus: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>',
};

// ---------- data ----------
async function laad() {
  D.gebieden = await fetch('data/gebieden.json').then(r => r.json());
  const gid = D.gebieden.gebieden[localStorage.getItem('vogelapp.gebied')] ? localStorage.getItem('vogelapp.gebied') : D.gebieden.standaard;
  GEBIED = D.gebieden.gebieden[gid].naam;
  const bestanden = { wetenschappelijk: 'wetenschappelijk', vasteNamen: 'nederlandse_namen', gevoelig: 'gevoelig', landelijk: 'landelijk', kansNL: 'kans-landelijk', soortenlijst: 'soortenlijst', exoten: 'exoten', soorten: 'soorten', namen: 'namen', kansen: `${gid}/kansen`, meldingen: `${gid}/meldingen` };
  const res = await Promise.all(Object.values(bestanden).map(b => fetch(`data/${b}.json`).then(r => r.json())));
  Object.keys(bestanden).forEach((b, i) => D[b] = res[i]);
  // Maanddata (Jidde 11 dec): landelijke kans en aandeel gebieden van deze maand; anders blijft december staan.
  const md = await Maand.laad('');
  if (md) { if (md.kansNL) D.kansNL = md.kansNL; if (md.aandeel) D.landelijk = { ...D.landelijk, aandeel: md.aandeel }; }
  // 'Nu bijzonder in Nederland' (elke nacht vers); mag ontbreken
  D.nuBijz = await fetch('data/nu-bijzonder.json').then(r => r.ok ? r.json() : null).catch(() => null);
  bouwSoorten();
}

// Eén lijst met alles per soort: vaste info + kans deze maand + meldingen 30 dagen.
function bouwSoorten() {
  const maand = Maand.nr;
  D.maand = D.kansen.maanden[String(maand)] ? maand : 12;
  const km = D.kansen.maanden[String(D.maand)] || { kans: {} };
  const vast = D.soortenlijst.soorten;
  const alle = {};
  const zorg = naam => alle[naam] ||= { naam, ...(vast[naam] || { groep: 'Overige vogels', status: '' }), kans: null, gezien: 0, laatst: '', plek: null };
  for (const [key, p] of Object.entries(km.kans)) { const n = D.namen[key]; if (n) zorg(n).kans = p; }
  const gevoelig = new Set(D.gevoelig.soorten || []);
  // Plek alleen grof: het deel na het laatste streepje, en nooit bij gevoelige soorten.
  const grof = p => p ? p.split(' - ').pop().replace(/,? e\.o\.$/, '') : null;
  for (const m of Object.values(D.meldingen.soorten)) {
    if (!m.naam) continue; const s = zorg(m.naam);
    s.gezien = m.gezien; s.laatst = m.laatst; s.gevoelig = gevoelig.has(m.naam); s.plek = s.gevoelig ? null : grof(m.plek);
  }
  for (const n of Object.keys(vast)) zorg(n);
  // Ontsnapte exoten (CSNA categorie E) nooit tonen; wilde soorten altijd, ook zonder soortpagina (Jidde 11 dec).
  (D.exoten.soorten || []).forEach(n => { delete alle[n]; });
  D.alle = alle;
}

// Jidde 14 dec: feitjes op de soortpagina wisselen elke 2 maanden als er meer dan 3 (leuke) zijn.
// feitjes_pool = alle gecontroleerde leuke feitjes; anders de vaste 3 (leuk vóór info).
function feitjesNu(p) {
  const pool = p.feitjes_pool || [];
  if (pool.length <= 3) return (p.feitjes || []).slice(0, 3);
  const d = new Date(), periode = Math.floor((d.getFullYear() * 12 + d.getMonth()) / 2);
  const start = (periode * 3) % pool.length;
  return [0, 1, 2].map(i => pool[(start + i) % pool.length]);
}

function feitjeVanDeDag(s) {
  const f = s.feitjes || [];
  return f.length ? f[(dagNummer() + s.naam.length) % f.length] : '';
}

// Bijzonder hier: wel gezien in de afgelopen 30 dagen, maar kans in eBird onder 5%.
// Bijzonder hier: hier zelden op lijsten (kans < 5%), wel recent gezien, en in Nederland niet overal te vinden.
function bijzonder() {
  const A = (D.landelijk && D.landelijk.aandeel) || {}, aandeel = s => A[s.naam] ?? 0;
  return Object.values(D.alle).filter(s => s.gezien > 0 && !s.gevoelig && (s.kans ?? 0) < 5 && s.naam in A && aandeel(s) < 0.5 && s.foto)
    .sort((a, b) => aandeel(a) - aandeel(b) || b.gezien - a.gezien)[0];
}

// ---------- daglijst-opslag (op de telefoon) ----------
const OPSLAG = 'vogelapp.daglijsten';
const lijsten = () => JSON.parse(localStorage.getItem(OPSLAG) || '{}');
const bewaar = l => localStorage.setItem(OPSLAG, JSON.stringify(l));
const vandaagLijst = () => lijsten()[vandaagStr()] || {};
// Levenslijst: soorten uit je eigen Waarneming-export. Blijft alleen op deze telefoon.
const levenslijst = () => JSON.parse(localStorage.getItem('vogelapp.levenslijst') || '{}');
function ooitGezien(naam) { // in je Waarneming-export, of op een eerdere dag geteld
  if (levenslijst().soorten?.[naam]) return true;
  const v = vandaagStr();
  return Object.entries(lijsten()).some(([dag, lijst]) => dag !== v && lijst[naam]);
}
const NIEUW = '<span class="nwster groot" role="img" aria-label="Nieuw voor jou" title="Nieuw voor jou"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9.5"/></svg></span>'; // in de hoek van de grote foto
// Label Nieuw alleen als je kijklijst al vogels bevat (Jidde 11 dec 14:14), anders is elke vogel 'nieuw'.
// Nieuw-sterretje alleen na een Waarneming-import (Jidde 13 dec 20:46); opgeslagen daglijsten tellen later mee als er accounts zijn
const heeftKijklijst = () => Object.keys(levenslijst().soorten || {}).length > 0;
const NWTEKST = '<span class="nwtekst"><i aria-hidden="true"></i>Nieuwe vogelsoort voor jouw lijst</span>'; // soortpagina: tekst onder de naam (Jidde 13 dec)
const nieuwTag = naam => !heeftKijklijst() || ooitGezien(naam) ? '' : NIEUW;
// Op een foto in een lijst: klein label, altijd linksonder op de foto.
const nieuwFoto = naam => !heeftKijklijst() || ooitGezien(naam) ? '' : '<span class="nwster" role="img" aria-label="Nieuw voor jou" title="Nieuw voor jou"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9.5"/></svg></span>';
const duim = (s, cls = '') => `<span class="duim ${cls}">${s.foto ? `<img src="${s.foto}" alt="" loading="lazy" style="object-position:${s.pos || '50% 50%'}">` : `<span class="letter">${esc(s.naam[0])}</span>`}${nieuwFoto(s.naam)}</span>`;
function aantal(naam) { const r = vandaagLijst()[naam]; return r ? r.tikken.reduce((a, t) => a + (t.n || 1), 0) : 0; } // t.n = aantal vogels (daglijst-menu), anders 1

// Elke tik bewaart tijd en plek. De plek komt iets later binnen en wordt dan aangevuld.
function tik(naam) {
  const l = lijsten();
  const dag = l[vandaagStr()] ||= {};
  const rij = dag[naam] ||= { eerste: Date.now(), tikken: [] };
  const t = { t: Date.now(), lat: null, lon: null, nauwkeurig: null };
  rij.tikken.push(t);
  bewaar(l);
  plek(t.t, naam);
  return rij.tikken.length;
}
function min(naam) {
  const l = lijsten(); const dag = l[vandaagStr()]; if (!dag || !dag[naam]) return;
  dag[naam].tikken.pop();
  if (!dag[naam].tikken.length) delete dag[naam];
  bewaar(l);
}
function plek(stempel, naam) {
  if (!('geolocation' in navigator)) return;
  navigator.geolocation.getCurrentPosition(pos => {
    const l = lijsten(); const rij = l[vandaagStr()]?.[naam]; if (!rij) return;
    const t = rij.tikken.find(x => x.t === stempel); if (!t) return;
    t.lat = +pos.coords.latitude.toFixed(5); t.lon = +pos.coords.longitude.toFixed(5); t.nauwkeurig = Math.round(pos.coords.accuracy);
    bewaar(l);
    localStorage.removeItem('vogelapp.geenplek');
  }, () => { localStorage.setItem('vogelapp.geenplek', '1'); }, { enableHighAccuracy: true, maximumAge: 30000, timeout: 15000 });
}

// ---------- plek van de daglijst ----------
// Knop "Plek opnieuw bepalen": nauwkeurige plek, vult tikken van vandaag zonder plek aan,
// en zoekt het vogelgebied (Ontdek) waar je nu bent.
const PLEK = 'vogelapp.plek';
function huidigePlek() { try { const p = JSON.parse(localStorage.getItem(PLEK) || 'null'); return p && p.dag === vandaagStr() ? p : null; } catch (e) { return null; } }
function bepaalPlek() {
  if (!('geolocation' in navigator)) { UI.plekMelding = 'Deze telefoon kan geen plek bepalen.'; teken(false); return; }
  UI.plekBezig = true; UI.plekMelding = ''; teken(false);
  navigator.geolocation.getCurrentPosition(pos => {
    const p = { dag: vandaagStr(), t: Date.now(), lat: +pos.coords.latitude.toFixed(5), lon: +pos.coords.longitude.toFixed(5), nauwkeurig: Math.round(pos.coords.accuracy) };
    localStorage.setItem(PLEK, JSON.stringify(p)); localStorage.removeItem('vogelapp.geenplek');
    const l = lijsten(); const dag = l[vandaagStr()] || {};
    Object.values(dag).forEach(r => r.tikken.forEach(t => { if (t.lat == null) { t.lat = p.lat; t.lon = p.lon; t.nauwkeurig = p.nauwkeurig; } }));
    bewaar(l);
    UI.plekBezig = false; laadGebieden().then(() => teken(false));
  }, () => { UI.plekBezig = false; UI.plekMelding = 'Plek bepalen lukte niet. Sta locatie toe voor deze site en probeer het opnieuw.'; localStorage.setItem('vogelapp.geenplek', '1'); teken(false); },
  { enableHighAccuracy: true, maximumAge: 0, timeout: 20000 });
}
// Vogelgebieden uit Ontdek, met hun soorten deze maand
let GEB = null;
function laadGebieden() {
  if (GEB) return Promise.resolve(GEB);
  return Promise.all([fetch('ontdek/data.json').then(r => r.json()), Maand.laad('')]).then(([d]) => {
    Maand.zet(d.gebieden);
    const ontcijfer = s => { const pts = []; let i = 0, la = 0, lo = 0; while (i < s.length) { for (let w = 0; w < 2; w++) { let r = 0, sh = 0, b; do { b = s.charCodeAt(i++) - 63; r |= (b & 31) << sh; sh += 5; } while (b >= 32); const dd = (r & 1) ? ~(r >> 1) : (r >> 1); if (w === 0) la += dd; else lo += dd; } pts.push([lo / 1e4, la / 1e4]); } return pts; };
    GEB = d.gebieden.map(g => ({ id: g.id, naam: g.naam, punt: g.punt, soorten: g.soorten || [], kans: g.kans || null, lijsten: g.lijsten || 0, vorm: (g.ringen || []).map(ontcijfer) }));
    return GEB;
  }).catch(() => (GEB = []));
}
function binnenRing(x, y, ring) { let ins = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const [x1, y1] = ring[i], [x2, y2] = ring[j]; if ((y1 > y) !== (y2 > y) && x < (x2 - x1) * (y - y1) / (y2 - y1) + x1) ins = !ins; } return ins; }
function gebiedBijPlek(p) {
  if (!p || !GEB) return null;
  const binnen = GEB.filter(g => g.soorten.length && g.vorm.some(r => binnenRing(p.lon, p.lat, r)));
  if (binnen.length) return binnen.sort((a, b) => b.soorten.length - a.soorten.length)[0];
  const km = g => Math.hypot((g.punt[0] - p.lon) * 68, (g.punt[1] - p.lat) * 111);
  const dichtst = GEB.filter(g => g.soorten.length).sort((a, b) => km(a) - km(b))[0];
  return dichtst && !dichtst.vorm.length && km(dichtst) < 2 ? dichtst : null; // puntgebieden: binnen 2 km
}

// ---------- omgeving (buiten een vogelgebied, Jidde 10 dec) ----------
// Naam van je plek (OpenStreetMap Nominatim, plek afgerond op ~100 m) en de vogels die rond je plek
// in deze maand het vaakst op eBird-lijsten staan (GBIF, 2016-2025, ~10 bij 16 km). Bewaard op de telefoon.
const OMG = 'vogelapp.omgeving';
function omgevingSleutel(p) { return `${p.lat.toFixed(2)},${p.lon.toFixed(2)},${Maand.nr}`; }
function omgeving(p) {
  if (!p) return null;
  let o = null; try { o = JSON.parse(localStorage.getItem(OMG) || 'null'); } catch (e) {}
  if (o && o.sleutel === omgevingSleutel(p)) return o;
  laadOmgeving(p); return null;
}
let OMG_BEZIG = '';
function laadOmgeving(p) {
  const sleutel = omgevingSleutel(p); if (OMG_BEZIG === sleutel) return; OMG_BEZIG = sleutel;
  const la = +p.lat.toFixed(3), lo = +p.lon.toFixed(3), m = Maand.nr;
  const naam = fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=14&accept-language=nl&lat=${la}&lon=${lo}`).then(r => r.json())
    .then(j => { const a = j.address || {}; return [a.suburb || a.village || a.town || a.city_district || a.hamlet, a.city || a.town || a.municipality].filter((x, i, l) => x && l.indexOf(x) === i).slice(0, 2).join(', ') || null; }).catch(() => null);
  const gbif = ds => fetch(`https://api.gbif.org/v1/occurrence/search?datasetKey=${ds}&decimalLatitude=${(la - 0.045).toFixed(3)},${(la + 0.045).toFixed(3)}&decimalLongitude=${(lo - 0.073).toFixed(3)},${(lo + 0.073).toFixed(3)}&month=${m}&year=2016,2025&occurrenceStatus=PRESENT&limit=0&facet=speciesKey&facetLimit=80`)
    .then(r => r.json()).then(j => ((j.facets || [])[0] || {}).counts || []).catch(() => []);
  const namen = D.soortnamen ? Promise.resolve(D.soortnamen) : fetch('data/soortnamen.json').then(r => r.json()).then(j => (D.soortnamen = j.namen || {})).catch(() => ({}));
  Promise.all([naam, gbif('4fa7b334-ce0d-4e88-aaae-2e0c138d049e'), gbif('8a863029-f435-446a-821e-275f4f641165'), namen]).then(([plaats, eb, obs, nm]) => {
    // eBird (volledige lijsten) eerst; is dat hier dun, dan aanvullen met Waarneming-meldingen.
    const tel = {}; const som = eb.reduce((t, c) => t + c.count, 0);
    (som >= 100 ? eb : [...eb, ...obs]).forEach(c => { const n = nm[c.name]; if (n) tel[n] = (tel[n] || 0) + c.count; });
    const gev = new Set((D.gevoelig && D.gevoelig.soorten) || []);
    const soorten = Object.entries(tel).filter(([n]) => !gev.has(n)).sort((a, b) => b[1] - a[1]).map(([n]) => n);
    localStorage.setItem(OMG, JSON.stringify({ sleutel, naam: plaats, soorten }));
    OMG_BEZIG = ''; if (location.hash.startsWith('#/daglijst')) teken(false);
  });
}
// Naam van de plek waar je nu bent: het vogelgebied, anders je wijk of plaats.
function plekNaam() {
  const p = huidigePlek(); if (!p) return '';
  const g = gebiedBijPlek(p); if (g) return g.naam;
  const o = omgeving(p); return o && o.naam ? o.naam : '';
}
function plekBlok() {
  const p = huidigePlek();
  const g = gebiedBijPlek(p);
  let tekst;
  if (UI.plekBezig) tekst = 'Plek bepalen…';
  else if (!p) tekst = 'Bepaal je plek, dan zie je wat hier deze maand vliegt.';
  else if (!GEB) { laadGebieden().then(() => teken(false)); tekst = 'Gebied zoeken…'; }
  else if (g) tekst = `Je bent in <b>${esc(g.naam)}</b>`;
  else { const o = omgeving(p); tekst = o ? `Je bent bij <b>${esc(o.naam || 'je plek')}</b>` : 'Vogels rond je plek zoeken…'; }
  const om = !g && p && GEB ? omgeving(p) : null;
  const lijstHier = g ? g.soorten : om ? om.soorten : null;
  const nieuw = lijstHier ? lijstHier.filter(n => !ooitGezien(n)).length : 0;
  return `<div class="plekblok">
    <div class="plekrij"><span class="plektekst">${ICON.plek || ''}<span>${tekst}${p && !UI.plekBezig ? ` <span class="plekacc">± ${p.nauwkeurig} m</span>` : ''}</span></span>
      <button class="knop-wit-rand klein" data-actie="plek">${p ? 'Opnieuw bepalen' : 'Bepaal plek'}</button></div>
    ${lijstHier && lijstHier.length ? `<div class="duo plekduo"><div class="tegel licht"><div class="tegel-getal">${lijstHier.length}</div><div class="tegel-klein">soorten ${g ? 'hier' : 'in de buurt'} in ${MAANDEN[Maand.index]}</div></div>
      <div class="tegel oranjelicht"><div class="tegel-getal">${nieuw}</div><div class="tegel-klein"><span class="nieuw-stip"></span> nieuw voor jou</div></div></div>` : ''}
    ${UI.plekMelding ? `<span class="import-melding">${esc(UI.plekMelding)}</span>` : ''}
  </div>`;
}

// ---------- schermen ----------
function schermVandaag() {
  const q = UI.q.trim().toLowerCase();
  const rijen = Object.values(D.alle).filter(s => s.kans != null || s.gezien > 0)
    .filter(s => !q || s.naam.toLowerCase().includes(q));
  const k = s => s.kans ?? 0;
  let groepen;
  if (UI.sort === 'groep') {
    const namen = [...new Set(rijen.map(s => s.groep))];
    groepen = namen.map(g => ({ naam: g, soorten: rijen.filter(s => s.groep === g).sort((a, b) => k(b) - k(a)) }))
      .sort((a, b) => k(b.soorten[0]) - k(a.soorten[0]));
  } else if (UI.sort === 'kans') groepen = [{ naam: '', soorten: rijen.sort((a, b) => k(b) - k(a)) }];
  else groepen = [{ naam: '', soorten: rijen.sort((a, b) => a.naam.localeCompare(b.naam, 'nl')) }];

  const labels = { groep: 'Per groep, grootste kans eerst', kans: 'Grootste kans eerst', az: 'A tot Z' };
  const bz = !q && bijzonder();
  const voorbeeld = D.kansen.voorbeeld || D.meldingen.voorbeeld;
  return `
  <div class="kop">
    <div class="streep"></div>
    <h1>Vandaag<br><span class="accent">te zien.</span></h1>
    <div class="sub"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/></svg><span>${GEBIED} · ${MAANDEN[D.maand - 1]}</span><a class="ander" href="ontdek/">Ander gebied</a></div>
    ${voorbeeld ? '<div class="melding">Voorbeelddata uit de proef van 9 december. Zodra de nachtelijke update draait, staan hier de echte cijfers.</div>' : ''}
  </div>
  ${bz ? heldBijzonder(bz) : ''}
  <div class="zoekrij">
    <label class="zoek">${ICON.zoek}<input id="zoek" type="search" placeholder="Zoek een vogel" value="${esc(UI.q)}" autocomplete="off"></label>
    <button class="knop-donker" data-actie="sort">${ICON.sort}Sorteren</button>
  </div>
  <div class="sortregel"><span>${labels[UI.sort]}</span><button class="info-knop" data-actie="info" aria-label="Hoe berekenen we de kans?">i</button></div>
  ${UI.info ? `<div class="infokaart">Kans: op zoveel procent van de wandellijsten van vogelaars hier in ${MAANDEN[D.maand - 1]} stond deze soort (eBird, ${D.kansen.jaren.replace(',', '–')}). 50% of meer: grote kans. 20 tot 50%: goede kans. 5 tot 20%: met wat geluk. Minder dan 5%: bijzonder. Gezien: zo vaak meldden vogelaars de soort hier in de afgelopen 30 dagen (Waarneming.nl, bijgewerkt ${datumKort(D.meldingen.bijgewerkt)}). Plekken tonen we alleen grof, en gevoelige soorten nooit precies.</div>` : ''}
  <div class="lijst">
    ${groepen.map(g => `${g.naam ? `<h2>${esc(g.naam)}</h2>` : ''}${g.soorten.map(rijVogel).join('')}`).join('')}
    ${rijen.length ? '' : '<div class="infokaart">Geen vogel gevonden met die naam.</div>'}
  </div>
  <p class="bron">Kans: eBird (CC BY 4.0). Gezien: Waarneming.nl via GBIF (CC BY-NC 4.0). Foto's: iNaturalist, makers per foto.</p>
  ${UI.sortOpen ? `<div class="sheet-achter" data-actie="sort"></div>
  <div class="sheet" role="dialog" aria-label="Sorteren">
    <div class="sheet-kop"><strong>Sorteren</strong><button class="knop-wit" data-actie="sort">Klaar</button></div>
    <div class="sheet-lijst">${Object.entries(labels).map(([k2, l]) => `<button data-sort="${k2}">${l}${k2 === UI.sort ? ICON.vink : ''}</button>`).join('')}</div>
  </div>` : ''}`;
}

function heldBijzonder(s) {
  const f = feitjeVanDeDag(s);
  const tag = 'a';
  return `<${tag} href="#/soort/${s.pagina || soortSlug(s.naam)}" class="held">
    ${s.foto ? `<img src="${s.foto}" alt="${esc(s.naam)}" style="object-position:${s.pos || '50% 50%'}">` : ''}
    <div class="held-verloop"></div>
    <span class="label-oranje">BIJZONDER HIER</span>
    ${s.door ? `<span class="credit" tabindex="0">©<span>Foto: ${esc(s.door)}${s.lic ? ' · ' + esc(s.lic) : ''}</span></span>` : ''}
    <div class="held-tekst">
      <div class="held-naam">${esc(s.naam)}</div>${nieuwTag(s.naam)}
      <div class="blokjes"><span>${s.gezien}× gezien in 30 dagen</span><span>laatst ${datumKort(s.laatst)}${s.plek ? ', ' + esc(s.plek) : ''}</span></div>
      ${f ? `<div class="held-feit">${esc(f)}</div>` : ''}
    </div>
  </${tag}>`;
}

function rijVogel(s) {
  const p = s.kans ?? 0;
  const f = feitjeVanDeDag(s);
  const binnen = `
    ${duim(s)}
    <div class="rij-tekst">
      <div class="rij-boven"><span class="naam">${esc(s.naam)}</span><span class="kans">${p}% · ${woord(p)}</span></div>
      <span class="status">${esc(s.status)}${s.status_extra ? ', ' + esc(s.status_extra) : ''}${s.gezien ? ` · <span class="gezien">${s.gezien}× gezien</span>` : ''}</span>
      ${f ? `<span class="feit">${esc(f)}</span>` : ''}
    </div>`;
  return `<a class="rij" href="#/soort/${s.pagina || soortSlug(s.naam)}">${binnen}<span class="pijl">${ICON.pijl}</span></a>`;
}

// Adres voor een soort zonder (of met) pagina: kleine letters, streepjes (zoals seed.py).
function maakSlug(naam) { return String(naam).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''); }
// Regel Jidde (14 dec): nooit een soort weglaten omdat er geen pagina is. Zonder pagina linkt hij naar een tijdelijke pagina.
function soortSlug(naam) { return slugVan(naam) || maakSlug(naam); }
// Slug van de soortpagina bij een vogelnaam (of null als die pagina er nog niet is).
function slugVan(naam) {
  if (!D.slugs) { D.slugs = {}; Object.values(D.soorten).forEach(p => { D.slugs[p.naam.toLowerCase()] = p.slug; }); }
  return D.slugs[String(naam).toLowerCase()] || null;
}

// Alleen de lengte voor de grootte-tegel, bijv. "38 tot 43 cm".
function korteGrootte(t) {
  const m = String(t).match(/(?:tot |ongeveer |circa )?\d+(?:[,.]\d+)?(?:\s*(?:tot|-|–)\s*\d+(?:[,.]\d+)?)?\s*cm/i);
  if (!m) return String(t).split(/[.:]/)[0];
  return m[0].replace(/^(ongeveer|circa) /i, '').replace(/^Tot/, 'tot').replace(/\s*[-–]\s*/, ' tot ');
}

// Kans-tegel op de soortpagina (regel Jidde 10 dec): nooit '0%'.
// 1) geopend vanuit een gebied met kansen: kans hier; 2) nu bijzonder: waar hij zit en hoe vaak gezien;
// 3) anders: kans om hem in Nederland te zien (eBird-lijsten van deze maand). Onder 1% heet het 'bijzonder'.
function kansTegel(p, vanGebied) {
  const tegel = (kop, groot, klein, getal = true) => `<div class="tegel groen"${kop.startsWith('KANS') ? ' data-kanstegel' : ''}><div class="tegel-kop">${kop}</div><div class="${getal ? 'tegel-getal' : 'tegel-groot'}">${groot}</div><div class="tegel-klein">${klein}</div></div>`;
  if (vanGebied) {
    const g = GEB && GEB.find(x => x.id === vanGebied);
    if (!g) { laadGebieden().then(() => { if (location.hash.includes('?g=')) teken(false); }); }
    else if (g.kans && Object.keys(g.kans).length) {
      const k = g.kans[p.naam];
      if (k >= 1) return tegel('KANS HIER', k + '%', `${woord(k)} in ${esc(g.naam)}`);
      if (g.soorten.includes(p.naam)) return tegel('KANS HIER', 'Bijzonder', `zelden op lijsten in ${esc(g.naam)}`, false);
    }
  }
  const nb = ((D.nuBijz && D.nuBijz.soorten) || []).find(x => x.naam === p.naam);
  if (nb) {
    const [, m, d] = (nb.laatst || '').split('-').map(Number);
    // hele tegel tikbaar met een icoontje (Jidde 16 dec), plek op een eigen regel onder de datum
    const ikoon = '<span class="tegel-tik" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M8 7h11M8 12h11M8 17h11"/><circle cx="4" cy="7" r="1.1"/><circle cx="4" cy="12" r="1.1"/><circle cx="4" cy="17" r="1.1"/></svg></span>';
    return `<div class="tegel groen tegel-wn" data-waar="${esc(p.naam)}" role="button" tabindex="0" aria-label="Bekijk de ${nb.n} waarnemingen">${ikoon}<div class="tegel-kop">NU GEZIEN</div><div class="tegel-getal">${nb.n}×</div><div class="tegel-klein">${d ? `laatst ${d} ${MAANDEN[m - 1].slice(0, 3)}<br>` : ''}rond ${esc(nb.plek.replace(/ \(.*\)$/, ''))}</div></div>`;
  }
  // % van alle volledige eBird-lijsten in Nederland in deze maand (2016-2025; zonder maanddata: december)
  const knl = (D.kansNL && D.kansNL.kans || {})[p.naam];
  if (knl >= 1) return tegel('KANS OM HEM TE ZIEN', Math.round(knl) + '%', `${woord(knl)}, in heel Nederland`);
  if (knl != null || p.status !== 'Zomergast') return tegel('KANS OM HEM TE ZIEN', 'Bijzonder', 'zelden gezien in Nederland in deze tijd', false);
  return tegel('KANS OM HEM TE ZIEN', 'Nu niet', 'hij is nu niet in Nederland', false);
}

// Lange namen (Drieteenstrandloper) nooit midden in het woord afbreken: dan de letter kleiner maken.
function naamMaat(naam) {
  const lang = Math.max(...naam.split(/\s+/).map(w => w.length));
  return lang > 13 ? ` class="lang" style="font-size:${Math.min(40, Math.floor(560 / lang))}px"` : '';
}

// "Zwarte specht" -> "zwarte specht" in een zin
const kleineLetter = n => n.charAt(0).toLowerCase() + n.slice(1);

// Tijdelijke soortpagina (regel Jidde 14 dec): de soort blijft zichtbaar, de echte pagina wordt zo snel mogelijk gemaakt.
function naamBijSlug(slug) {
  const kand = [...Object.keys(D.alle || {}), ...((D.nuBijz && D.nuBijz.soorten) || []).map(x => x.naam), ...Object.values(D.namen || {}), ...Object.values((D.vasteNamen && D.vasteNamen.namen) || {})];
  return kand.find(n => n && maakSlug(n) === slug) || (s => s.charAt(0).toUpperCase() + s.slice(1))(decodeURIComponent(slug).replace(/-/g, ' '));
}
function schermTijdelijk(slug, naamHint) {
  const naam = (naamHint && maakSlug(naamHint) === slug) ? naamHint : naamBijSlug(slug), s = (D.alle || {})[naam] || {};
  const nb = ((D.nuBijz && D.nuBijz.soorten) || []).find(x => x.naam === naam) || {};
  const foto = s.foto || nb.foto, pos = s.pos || nb.pos || '50% 50%', door = s.door || nb.door;
  return `
  <div class="soort soort-tijdelijk">
    <div class="soort-held${foto ? '' : ' leeg'}">
      ${foto ? `<img src="${esc(foto)}" alt="${esc(naam)}" style="object-position:${esc(pos)}">` : ''}
      <div class="held-verloop hoog"></div>
      <a href="ontdek/" class="terug" data-actie="terug" aria-label="Terug">${ICON.terug}</a>
      ${foto && door ? `<span class="credit onder" tabindex="0">©<span>Foto: ${esc(door)}${(s.lic || nb.lic) ? ' · ' + esc(s.lic || nb.lic) : ''}</span></span>` : ''}
      <div class="soort-naam"><h1${naamMaat(naam)}>${esc(naam)}</h1></div>
    </div>
    <div class="soort-body">
      <section class="tijdelijk-kaart"><h3>Deze pagina komt er snel aan</h3>
        <p>We zoeken alles over deze vogel nu goed na: hoe je hem herkent, waar je kans hebt en leuke feitjes. Kijk binnenkort nog eens.</p>
        ${s.status ? `<p class="tijdelijk-status">${esc(s.status)}${s.status_extra ? ', ' + esc(s.status_extra) : ''}</p>` : ''}
      </section>
    </div>
  </div>`;
}

function schermSoort(slug, vanGebied, naamHint, kleedQ) {
  const p0 = D.soorten[slug];
  if (!p0) return schermTijdelijk(slug, naamHint);
  // Proef (Jidde 18 dec): knop Mannetje/Vrouwtje; hoofdfoto, kenmerkfoto en Lijkt op wisselen mee
  const pk = p0.per_kleed, kz = pk ? (pk[kleedQ] ? kleedQ : Object.keys(pk)[0]) : null; // standaard altijd het eerste kleed (mannetje)
  const p = kz ? { ...p0, ...pk[kz], hero: p0.hero } : p0;
  const s = D.alle[p.naam] || {};
  const kans = s.kans ?? (D.kansen.voorbeeld ? null : 0); // voorbeelddata heeft alleen de top 40
  const n = aantal(p.naam);
  const k = p.kenmerken;
  return `
  <div class="soort">
    <div class="soort-held">
      <img src="${p.hero.foto}" alt="${esc(p.naam)}" style="object-position:${p.hero.pos}">
      <div class="held-verloop hoog"></div>
      <a href="ontdek/" class="terug" data-actie="terug" aria-label="Terug">${ICON.terug}</a>
      <span class="credit onder" tabindex="0">©<span>Foto: ${esc(p.hero.door)}${p.hero.lic ? ' · ' + esc(p.hero.lic) : ''}</span></span>
      <div class="soort-naam"><h1${naamMaat(p.naam)}>${esc(p.naam)}</h1>${!heeftKijklijst() || ooitGezien(p.naam) ? '' : NWTEKST}</div>
    </div>
    <div class="soort-body">
      <div class="duo">
        ${(binnen => p.zo_reist ? `<button class="tegel donker tegel-naar" data-naar="s-reis" aria-label="Status ${esc(p.status)}: bekijk hoe hij reist">${binnen}<span class="tegel-pijl" aria-hidden="true">${ICON.pijl}</span></button>` : `<div class="tegel donker">${binnen}</div>`)(`<div class="tegel-kop">STATUS</div><div class="tegel-groot">${esc(p.status)}</div>${p.status_extra ? `<div class="tegel-klein">${esc(p.status_extra)}</div>` : ''}`)}
        ${kansTegel(p, vanGebied)}
      </div>
      <section><h3 class="h3-rij">Zo herken je hem${kz ? `<span class="mv-knop" role="tablist" aria-label="Mannetje of vrouwtje">${Object.keys(pk).map(x => `<button role="tab" class="${x === kz ? 'aan' : ''}" aria-selected="${x === kz}" aria-label="${esc(x)}" data-mv="${esc(x)}">${x === 'Mannetje' ? '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="10" cy="14" r="5.5"/><path d="M14 10l6-6M15 4h5v5"/></svg>' : x === 'Vrouwtje' ? '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="9" r="5.5"/><path d="M12 14.5V22M8.5 18.5h7"/></svg>' : esc(x)}</button>`).join('')}</span>` : ''}</h3>
        <div class="kenmerk${k.stijl === 'd' ? ' kenmerk-d' : ''}" style="aspect-ratio:${k.ratio}">
          <img src="${k.foto}" alt="${esc(k.alt)}">
          ${k.svg}
          ${k.labels.map(l => `<span class="kenmerk-label" style="left:${l.x}%;top:${l.y}%">${(l.regels || [l.tekst]).map(esc).join('<br>')}</span>`).join('')}
          <span class="credit hoek" tabindex="0">©<span>Foto: ${esc(k.credit)}</span></span>
        </div>
        <div class="strip">${p.kleden.map((g, i) => `
          <div class="strip-kaart">
            <button class="strip-foto" data-kleed="${i}" aria-label="Bekijk foto's ${esc(g.label)}"><img src="${g.img}" alt="${esc(g.label)}" loading="lazy" style="object-position:${g.pos}"><span>${g.shots.length} ${g.shots.length === 1 ? 'foto' : "foto's"}</span></button>
            <div class="strip-tekst"><strong>${esc(g.label)}</strong><span class="blauw">${esc(g.season)}</span><span>${esc(g.tip)}</span></div>
          </div>`).join('')}</div>
      </section>
      ${p.lijkt_op.length ? `<section><h3>Lijkt op</h3>
        <div class="strip">${p.lijkt_op.map(l => `
          <a href="#/soort/${soortSlug(l.naam)}${(o => kz && kz !== Object.keys(pk)[0] && o && o.per_kleed && o.per_kleed[kz] ? '?k=' + encodeURIComponent(kz) : '')(D.soorten[soortSlug(l.naam)])}" class="strip-kaart breed"><img src="${l.foto}" alt="${esc(l.naam)}" loading="lazy" style="object-position:${l.pos}">${nieuwFoto(l.naam)}${(c => c ? `<span class="credit" tabindex="0" role="button" aria-label="Fotobron">©<span>Foto: ${esc(c)}</span></span>` : '')(fotoBronnen(p.lijkt_op_credits)[l.naam])}
            <div class="strip-tekst"><strong>${esc(l.naam)} <span class="pijl-klein">${ICON.pijl}</span></strong><span>${esc(l.tekst)}</span></div></a>`).join('')}</div>
      </section>` : ''}
      ${(p.feitjes || []).length ? `<div>
        <div class="streep"></div>
        <div class="kop-rij"><h2>Leuke <span class="accent">vogelfeitjes.</span></h2><button class="info-knop" data-actie="info" aria-label="Bronnen">i</button></div>
      </div>
      ${UI.info ? `<div class="infokaart">${esc(p.bronnen)}</div>` : ''}
      <div class="feitjes">${feitjesNu(p).map(f => `<div class="feitje"><span class="stip"></span><div><strong>${esc(f.titel)}</strong><span>${esc(f.tekst)}</span></div></div>`).join('')}</div>` : ''}
      <section class="sk" data-soortkaart="${esc(p.naam)}" data-slug="${esc(slug)}"><h3>Waar is de ${esc(kleineLetter(p.naam))} veel gezien?</h3><p class="sk-tekst">Even laden…</p><div class="sk-kaart" hidden></div><div class="sk-lijst"></div><p class="sk-bron"></p></section>
      <section class="mg" data-maandgrafiek="${esc(p.naam)}" hidden><h3>Wanneer zie je de ${esc(kleineLetter(p.naam))}?</h3><p class="mg-tekst">Zo vaak is hij per maand gezien in Nederland. Tik op een maand voor het aantal.</p><div class="mg-kaart"></div><p class="mg-bron"></p></section>
      ${p.zo_reist ? `<section id="s-reis"><strong class="klein-kop">Zo reist hij</strong>
        <div class="reis"><img src="${p.zo_reist.foto}" alt="${esc(p.zo_reist.alt)}" loading="lazy">
          <div class="legenda">${p.zo_reist.legenda.map(l => `<span><span style="${esc(l.stijl)}"></span>${esc(l.tekst)}</span>`).join('')}</div>
          <p>${esc(p.zo_reist.tekst)}</p></div></section>` : ''}
      <div class="kaartje"><strong>Leefgebied</strong><span>${esc(p.zo_vind_je)}</span></div>
    </div>
    <div class="actiebalk">
      <div class="actie-rij">
        <button class="dag-knop ${n ? 'aan' : ''}" data-tik="${esc(p.naam)}">${n
          ? `<svg class="vinkje" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg><span>Op je daglijst</span><span class="teller">${n}×</span>`
          : `${ICON.plus}Gezien, op mijn daglijst`}</button>
        ${n ? '<a href="#/daglijst" class="bekijk">Bekijk</a>' : ''}
      </div>
      ${n ? `<div class="actie-uitleg">Tijd en plek opgeslagen · tik nog eens voor +1</div>` : ''}
    </div>
  </div>`;
}

function kijker(slug, kleed, i) {
  const g = D.soorten[slug].kleden[kleed]; const n = g.shots.length; i = (i + n) % n; const s = g.shots[i];
  const el = $('#kijker');
  el.innerHTML = `
    <div class="kijker-kop"><div><strong>${esc(g.label)}</strong><span>${i + 1} van ${n}</span></div><button data-kijker="dicht" aria-label="Sluiten">×</button></div>
    <div class="kijker-foto"><img src="${s.img}" alt="${esc(s.cap)}">
      <button class="vorige" data-kijker="${i - 1}" aria-label="Vorige foto">‹</button><button class="volgende" data-kijker="${i + 1}" aria-label="Volgende foto">›</button>
      <span class="credit hoek" tabindex="0">©<span>Foto: ${esc(s.by)}${s.lic ? ' · ' + esc(s.lic) : ''}</span></span></div>
    <p class="kijker-tekst">${esc(s.cap)}</p>
    <div class="kijker-duimen">${g.shots.map((x, k) => `<button data-kijker="${k}" class="${k === i ? 'actief' : ''}" aria-label="Foto ${k + 1}"><img src="${x.img}" alt=""></button>`).join('')}</div>`;
  el.dataset.slug = slug; el.dataset.kleed = kleed;
  el.hidden = false;
}

// De daglijst zelf staat in daglijst.js (ontwerp Jidde 12 dec).
function schermDaglijst() { return Daglijst.scherm(); }

// Nagebootst doorsturen: laat zien wat er naar Waarneming zou gaan, en kan het als bestand opslaan.
function schermDoorsturen() {
  const dag = vandaagLijst();
  const regels = Object.entries(dag).flatMap(([naam, r]) => r.tikken.map(t => ({ naam, ...t })));
  regels.sort((a, b) => a.t - b.t);
  const zonderPlek = regels.filter(r => r.lat == null).length;
  return `
  <div class="kop">
    <a href="#/daglijst" class="terug-tekst">${ICON.terug}Daglijst</a>
    <div class="streep"></div>
    <h1>Doorsturen naar<br><span class="accent">Waarneming.nl.</span></h1>
    <p class="sub">Zo gaat je daglijst straks naar Waarneming.nl: elke vogel met tijd en plek.</p>
  </div>
  <div class="infokaart">Dit is nog een voorbeeld. Echt doorsturen kan pas als Waarneming.nl ons toestemming geeft. Tot die tijd kun je je lijst als bestand bewaren.</div>
  <div class="tabel">
    <div class="tabel-kop"><span>Soort</span><span>Tijd</span><span>Plek</span></div>
    ${regels.map(r => `<div class="tabel-rij"><span>${esc(r.naam)}${(r.n || 1) > 1 ? ` (${r.n})` : ''}</span><span>${tijd(r.t)}</span><span>${r.lat != null ? `${r.lat.toFixed(4)}, ${r.lon.toFixed(4)}` : 'onbekend'}</span></div>`).join('')}
  </div>
  ${zonderPlek ? `<p class="sub">${zonderPlek} ${zonderPlek === 1 ? 'tik heeft' : 'tikken hebben'} nog geen plek.</p>` : ''}
  <button class="knop-oranje" data-actie="bestand">Bewaar als bestand</button>
  <button class="knop-stippel" disabled>Versturen (kan pas met toestemming van Waarneming.nl)</button>`;
}

function bewaarBestand() {
  const dag = vandaagLijst();
  const rijen = [['soort', 'aantal', 'datum', 'tijd', 'breedtegraad', 'lengtegraad', 'nauwkeurigheid_m']];
  for (const [naam, r] of Object.entries(dag)) for (const t of r.tikken)
    rijen.push([naam, t.n || 1, vandaagStr(), tijd(t.t), t.lat ?? '', t.lon ?? '', t.nauwkeurig ?? '']);
  const csv = rijen.map(r => r.map(v => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
  a.download = `daglijst-${vandaagStr()}.csv`;
  a.click();
}

// ---------- Waarneming-export inlezen (blijft op de telefoon) ----------
function leesCsv(tekst) {
  const rijen = []; let rij = [], veld = '', q = false;
  for (let i = 0; i < tekst.length; i++) {
    const c = tekst[i];
    if (q) { if (c === '"') { if (tekst[i + 1] === '"') { veld += '"'; i++; } else q = false; } else veld += c; }
    else if (c === '"') q = true;
    else if (c === ',') { rij.push(veld); veld = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && tekst[i + 1] === '\n') i++; rij.push(veld); rijen.push(rij); rij = []; veld = ''; }
    else veld += c;
  }
  if (veld || rij.length) { rij.push(veld); rijen.push(rij); }
  return rijen.filter(r => r.length > 1);
}
function importeerExport(tekst) {
  const [kop, ...rijen] = leesCsv(tekst.replace(/^\uFEFF/, ''));
  const k = n => kop.indexOf(n);
  const iNaam = k('species name'), iWet = k('scientific name'), iGroep = k('species group'), iDatum = k('date');
  const iTijd = k('time'), iAantal = k('number'), iPlek = k('location'), iLat = k('lat'), iLng = k('lng'), iLand = k('country');
  if (iNaam < 0 || iWet < 0) throw new Error('Dit lijkt geen export van Waarneming.nl.');
  // Onze namen opzoeken: via wetenschappelijke naam, anders via de naam zonder hoofdletters.
  const opWet = {};
  for (const [key, wet] of Object.entries(D.wetenschappelijk || {})) if (D.namen[key]) opWet[wet] = D.namen[key];
  Object.assign(opWet, D.vasteNamen?.namen || {});
  const opNaam = {}; for (const n of Object.keys(D.alle)) opNaam[n.toLowerCase()] = n;
  const soorten = {};
  // Plekken uit de export (Jidde 15 dec): per soort [datum, tijd, lat, lon, plek-nummer, aantal]; blijven op de telefoon
  const plekken = {}, plekNamen = [], plekNr = {};
  for (const r of rijen) {
    if (iGroep >= 0 && r[iGroep] !== 'Vogels') continue;
    if (iLand >= 0 && r[iLand] && !/^(nederland|netherlands|nl)$/i.test(r[iLand].trim())) continue; // alleen Nederland
    const wet = (r[iWet] || '').split(' ').slice(0, 2).join(' ');
    const ruw = (r[iNaam] || '').replace(/ ssp .*$/, '');
    const naam = opWet[wet] || opNaam[ruw.toLowerCase()] || ruw.charAt(0) + ruw.slice(1).toLowerCase();
    const datum = r[iDatum] || '';
    if (!soorten[naam] || datum < soorten[naam]) soorten[naam] = datum;
    const lat = parseFloat(r[iLat]), lon = parseFloat(r[iLng]);
    if (iLat >= 0 && iLng >= 0 && isFinite(lat) && isFinite(lon) && /^\d{4}-\d\d-\d\d$/.test(datum)) {
      const pn = (r[iPlek] || '').trim(); if (!(pn in plekNr)) { plekNr[pn] = plekNamen.length; plekNamen.push(pn); }
      (plekken[naam] = plekken[naam] || []).push([datum, (r[iTijd] || '').slice(0, 5), +lat.toFixed(5), +lon.toFixed(5), plekNr[pn], Math.max(1, parseInt(r[iAantal], 10) || 1)]);
    }
  }
  localStorage.setItem('vogelapp.levenslijst', JSON.stringify({ ingeladen: vandaagStr(), soorten }));
  try { localStorage.setItem('vogelapp.exportplekken', JSON.stringify({ plekken: plekNamen, soorten: plekken })); }
  catch (e) { localStorage.removeItem('vogelapp.exportplekken'); } // te groot voor de telefoon: lijst werkt dan zonder plekken
  return Object.keys(soorten).length;
}

// "Jij bent de eerste": nagebootst met de GBIF-kopie. Bijzondere soort, vandaag nog niet gemeld.
function eersteMelder(naam) {
  const s = D.alle[naam];
  if (!s || (s.kans ?? 0) >= 5 || s.laatst === vandaagStr()) return;
  try { const l = JSON.parse(localStorage.getItem('vogelapp.eerste') || '[]'); l.push({ dag: vandaagStr(), naam }); localStorage.setItem('vogelapp.eerste', JSON.stringify(l)); } catch (e) {} // telt mee op Jij
  const el = $('#beloning');
  el.innerHTML = `<div class="beloning-kaart">
    <div class="beloning-foto">${s.foto ? `<img src="${s.foto}" alt="${esc(naam)}" style="object-position:${s.pos || '50% 50%'}">` : ''}<span class="label-oranje">JIJ BENT DE EERSTE</span></div>
    <div class="beloning-tekst"><h2>${esc(naam)}, als eerste <span class="accent">vandaag hier.</span></h2>
    <p>Niemand meldde vandaag eerder een ${esc(naam.toLowerCase())} in dit gebied. Andere vogelaars zien straks dat jij hem vond.</p>
    <button class="knop-donker breed" data-actie="beloning-dicht">Top, verder kijken</button></div></div>`;
  el.hidden = false;
}

// ---------- waar en wanneer gezien ----------
// Tik op '× gezien': kaartje met hokjes van ~5 km en datums (lib/waarnemingen.js). Gevoelige soorten nooit.
function waarVan(naam) {
  const gev = new Set((D.gevoelig && D.gevoelig.soorten) || []);
  const b = ((D.nuBijz && D.nuBijz.soorten) || []).find(x => x.naam === naam);
  if (b && (b.cellen || []).length) return { naam, totaal: b.n, cellen: b.cellen, dagen: 14, gevoelig: gev.has(naam) };
  const m = Object.values((D.meldingen && D.meldingen.soorten) || {}).find(x => x.naam === naam);
  return { naam, totaal: m ? m.gezien : null, cellen: m ? m.cellen || [] : [], dagen: 30, gevoelig: gev.has(naam) };
}
document.addEventListener('click', e => {
  const cr = e.target.closest('a .credit'); if (cr) { e.preventDefault(); e.stopPropagation(); cr.focus(); return; }
  const nr = e.target.closest('[data-naar]'); if (nr) { const doel = document.getElementById(nr.dataset.naar); if (doel) { const y = doel.getBoundingClientRect().top + scrollY - 80; scrollTo({ top: y, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); } return; }

  const w = e.target.closest && e.target.closest('[data-waar]'); if (!w) return;
  e.preventDefault(); e.stopPropagation(); Waarnemingen.toon(waarVan(w.dataset.waar));
}, true);
document.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches && e.target.matches('[data-waar]')) { e.preventDefault(); e.target.click(); } }, true);

// ---------- tekenen en schakelen ----------
const ONTDEKID = { kennemerduinen: 'n88' };
function teken(animatie = true) {
  if (!location.hash || location.hash === '#' || location.hash === '#/') { location.replace('ontdek/'); return; }
  // 'Vandaag te zien' zit nu op de gebiedspagina (besluit Jidde 10 dec)
  if (location.hash.startsWith('#/vandaag')) { location.replace('ontdek/'); return; }
  const [, naam = 'vandaag', argQ = ''] = location.hash.split('/');
  // #/soort/<slug>?g=<gebied>: geopend vanuit een gebiedspagina
  const [arg, qs = ''] = argQ.split('?'); const vanGebied = new URLSearchParams(qs).get('g'), naamHint = new URLSearchParams(qs).get('n');
  const pn = plekNaam(); $('#gebied-pill').textContent = pn; $('#gebied-pill').hidden = !pn;
  const main = $('#scherm');
  main.innerHTML = naam === 'soort' ? schermSoort(arg, vanGebied, naamHint, new URLSearchParams(qs).get('k')) : naam === 'daglijst' ? schermDaglijst() : naam === 'doorsturen' ? schermDoorsturen() : naam === 'herken' ? Herken.scherm() : naam === 'jij' ? Profiel.scherm() : schermVandaag();
  if (naam !== 'herken') document.body.classList.remove('hk-bezig'); else Herken.na();
  if (naam === 'jij') Profiel.na();
  document.body.classList.toggle('op-soort', naam === 'soort');
  if (naam === 'soort' && typeof Soortkaart !== 'undefined') Soortkaart.vul();
  if (naam === 'soort' && typeof Maandgrafiek !== 'undefined') Maandgrafiek.vul();
  if (animatie) { main.classList.remove('in'); void main.offsetWidth; main.classList.add('in'); }
  const tab = naam === 'soort' ? 'ontdek' : naam === 'doorsturen' ? 'daglijst' : naam;
  zetTab(tab);
}

// Menubalk: de open tab schuift breed. Kom je van de Ontdek-pagina (aparte pagina), dan start de balk
// op de vorige tab en schuift hij daarna door, zodat de animatie ook dan loopt (Jidde 15 dec).
function zetTab(tab) {
  const zet = t => document.querySelectorAll('.tabs a').forEach(a => a.classList.toggle('actief', a.dataset.tab === t));
  let vorige = null;
  try { vorige = sessionStorage.getItem('vogelapp.vorigetab'); sessionStorage.removeItem('vogelapp.vorigetab'); } catch (_) {}
  if (!vorige || vorige === tab || !document.querySelector(`.tabs a[data-tab="${vorige}"]`)) return zet(tab);
  document.querySelectorAll('.tabs a, .tabs a span').forEach(el => el.style.transition = 'none');
  zet(vorige); void document.querySelector('.tabs').offsetWidth;
  document.querySelectorAll('.tabs a, .tabs a span').forEach(el => el.style.transition = '');
  requestAnimationFrame(() => requestAnimationFrame(() => zet(tab)));
}
document.addEventListener('click', e => {
  const a = e.target.closest('.tabs a[data-tab="ontdek"]'); if (!a) return;
  const nu = document.querySelector('.tabs a.actief');
  try { if (nu) sessionStorage.setItem('vogelapp.vorigetab', nu.dataset.tab); } catch (_) {}
});

// Daglijst opnieuw tekenen met een zachte schuif-animatie: rijen glijden naar hun nieuwe plek.
function tekenMetSchuif() {
  const oud = {};
  document.querySelectorAll('.telrij').forEach(r => oud[r.dataset.naam] = r.getBoundingClientRect().top);
  teken(false);
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  document.querySelectorAll('.telrij').forEach(r => {
    const was = oud[r.dataset.naam]; if (was == null) return;
    const d = was - r.getBoundingClientRect().top; if (!d) return;
    r.animate([{ transform: `translateY(${d}px)` }, { transform: 'none' }], { duration: 500, easing: 'cubic-bezier(0.22, 0.8, 0.3, 1)' });
  });
}

function zoekBehouden(id, waarde) {
  const el = document.getElementById(id); if (!el) return;
  el.focus(); el.setSelectionRange(waarde.length, waarde.length);
}

document.addEventListener('input', e => {
  if (e.target.id === 'zoek') { UI.q = e.target.value; teken(false); zoekBehouden('zoek', UI.q); }
  if (e.target.id === 'dagzoek') { UI.dq = e.target.value; teken(false); zoekBehouden('dagzoek', UI.dq); }
});

document.addEventListener('change', async e => {
  if (e.target.id !== 'export' || !e.target.files[0]) return;
  try { const n = importeerExport(await e.target.files[0].text()); UI.importMelding = `Gelukt: ${n} vogelsoorten ingeladen.`; }
  catch (fout) { UI.importMelding = fout.message || 'Dit bestand kon niet worden gelezen.'; }
  teken(false);
});

document.addEventListener('click', e => {
  const el = e.target.closest('button, [data-actie]'); if (!el) return;
  const d = el.dataset;
  if (d.actie === 'terug' && history.length > 1) { e.preventDefault(); history.back(); return; }
  if (d.actie === 'plek') { bepaalPlek(); return; }
  if (d.actie === 'alleverwacht') { UI.alleVerwacht = !UI.alleVerwacht; teken(false); return; }
  if (d.actie === 'sort') { UI.sortOpen = !UI.sortOpen; teken(false); }
  else if (d.sort) { UI.sort = d.sort; UI.sortOpen = false; localStorage.setItem('vogelapp.sort', d.sort); teken(false); }
  else if (d.actie === 'info') { UI.info = !UI.info; teken(false); }
  else if (d.actie === 'bestand') bewaarBestand();
  else if (d.actie === 'beloning-dicht') $('#beloning').hidden = true;
  else if (d.tik) {
    const n = tik(d.tik);
    if (location.hash.startsWith('#/daglijst')) { UI.dq = ''; tekenMetSchuif(); }
    else { teken(false); const t = $('.teller'); if (t && n > 1) t.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.18)' }, { transform: 'scale(1)' }], { duration: 300, easing: 'ease-out' }); }
    if (n === 1) eersteMelder(d.tik);
  }
  else if (d.min) { min(d.min); tekenMetSchuif(); }
  else if (d.mv) { const [h, q = ''] = location.hash.split('?'); const u = new URLSearchParams(q); u.set('k', d.mv); history.replaceState(null, '', h + '?' + u); teken(false); }
  else if (d.kleed) kijker(location.hash.split('/')[2].split('?')[0], +d.kleed, 0);
  else if (d.kijker) {
    const k = $('#kijker');
    if (d.kijker === 'dicht') k.hidden = true; else kijker(k.dataset.slug, +k.dataset.kleed, +d.kijker);
  }
});

document.addEventListener('keydown', e => { if (e.key === 'Escape') { $('#kijker').hidden = true; $('#beloning').hidden = true; } });

window.addEventListener('hashchange', () => { UI.info = false; UI.sortOpen = false; $('#kijker').hidden = true; teken(); window.scrollTo(0, 0); });

laad().then(() => teken()).catch(err => {
  $('#scherm').innerHTML = '<div class="infokaart">De gegevens konden niet worden geladen. Probeer het later opnieuw.</div>';
  console.error(err);
});

const SWPAD = 'sw.js';
if ('serviceWorker' in navigator) {
  // Nieuwe versie? Dan laadt de app die vanzelf, zonder afsluiten.
  let herladen = false;
  // Alleen herladen bij een echte update (niet bij de allereerste keer), en liefst onzichtbaar: als de app op de achtergrond staat.
  const hadVersie = !!navigator.serviceWorker.controller;
  let updateKlaar = false;
  const herlaad = () => { if (!herladen) { herladen = true; location.reload(); } };
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (!hadVersie) return; if (document.visibilityState === 'hidden') herlaad(); else updateKlaar = true; });
  document.addEventListener('visibilitychange', () => { if (updateKlaar && document.visibilityState === 'hidden') herlaad(); });
  window.addEventListener('load', () => navigator.serviceWorker.register(SWPAD, { updateViaCache: 'none' }).then(reg => {
    if (!reg) return; reg.update();
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') reg.update(); });
  }));
}
