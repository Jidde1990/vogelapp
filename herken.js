// Herken: een vogel herkennen op kenmerken (ontwerp akkoord Jidde 14 dec 2026).
// Vragen: hier en vandaag?, plek, grootte, kleuren, gedrag (of vlucht als hij in de lucht zat), daarna tot 2 slimme vragen.
// Rekent verdraagzaam: een fout antwoord maakt een soort minder waarschijnlijk, maar gooit hem er niet uit.
// Kenmerken per soort: data/herken.json (bron: claude/herken/kenmerken/kenmerken-alle.txt).
'use strict';

const Herken = (() => {
  const st = { fase: 'start', A: {}, stap: 0, volg: [], keuze: null, data: null, sil: null, laden: null };
  const SIL = [{ n: 'mus', cm: 14, g: 'Kleine zangvogels' }, { n: 'merel', cm: 25, g: 'Merels en lijsters' }, { n: 'duif', cm: 33, g: 'Duiven' }, { n: 'kraai', cm: 47, g: 'Kraaien' }, { n: 'gans', cm: 80, g: 'Ganzen en zwanen' }];
  // eBird-tellers noteren stadsduiven weinig; zonder correctie komt hij te laag uit (test 14 dec)
  const KANS_MIN = { Stadsduif: 40 };
  const MND = () => D.maand || (new Date().getMonth() + 1);
  const MK = ['jan', 'feb', 'mrt', 'apr', 'mei', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dec'];
  const VERS = 30 * 60000; // plek telt alleen als hij minder dan 30 minuten oud is (Jidde 17 dec: stond nog op Lisse)
  const SD = 0.65; // verdraagzaamheid grootte (log-schaal), afgesteld met de simulatie van 14 dec

  const IC = {
    W: '<path d="M3 15c2-1.5 3.5-1.5 5 0s3.5 1.5 5 0 3.5-1.5 5 0 2 1 3 .5M3 19c2-1.5 3.5-1.5 5 0s3.5 1.5 5 0 3.5-1.5 5 0 2 1 3 .5M12 4v7M9 8l3 3 3-3"/>',
    O: '<path d="M3 20c2-1 4-1 6 0s4 1 6 0 4-1 6 0M7 18V7M7 7c0-2 1-3 1-3M11 18V9M15 18V5M15 5c0 0 1 1 1 3M19 18v-7"/>',
    T: '<path d="M3 20h18M5 20v-8l5-4 5 4v8M9 20v-4h2v4M18 20v-5M18 15a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z"/>',
    B: '<path d="M7 21v-4M17 21v-6M7 17c-2.8 0-4-2-4-4 0-2.5 2-3.5 2-3.5S5 4 9 4c3 0 3.5 3 3.5 3S14 8 14 11s-3 6-7 6zM17 15c-2 0-3-1.5-3-3s1-2.5 1-2.5S15 6 18 6s3.5 3 3 6-2 3-4 3z"/>',
    V: '<path d="M3 19h18M5 19l1-4M8 19l.5-5M11 19l1-6M14 19l.5-4M17 19l1-5M20 19l.3-3M3 10c4-3 8-3 12-1"/>',
    L: '<path d="M3 9c1.5-1.5 3-1.5 4 0 1-1.5 2.5-1.5 4 0M13 5c1.2-1.2 2.4-1.2 3.2 0 .8-1.2 2-1.2 3.2 0M6 20h10.5a3.5 3.5 0 0 0 0-7 4.5 4.5 0 0 0-8.6 1.6A2.7 2.7 0 0 0 6 20z"/>',
  };
  const BEK = { D: '<circle cx="14" cy="16" r="9"/><path d="M22 12l9 4-9 4z"/>', N: '<circle cx="14" cy="16" r="9"/><path d="M22 14.5l7 1.5-7 1.5z"/>', P: '<circle cx="14" cy="16" r="9"/><path d="M22 14c6-1 12 0 12 2.5S28 19 22 18.5z"/>', L: '<circle cx="11" cy="16" r="8"/><path d="M18 15l20 1.2-20 1.8z"/>', H: '<circle cx="14" cy="16" r="9"/><path d="M22 12c5 0 9 2 8 7-1-2-4-2-8-1z"/>' };
  const VR = {
    hn: { t: 'Zag je hem hier en vandaag?', o: [['j', 'Ja, hier en vandaag'], ['n', 'Nee, ergens anders of eerder', 'bijvoorbeeld op vakantie of vorig jaar']] },
    pl: { t: 'Waar zag je hem?', u: 'Kies de plek die het best past.', o: [['W', 'Op het water'], ['O', 'Aan de waterkant of op het strand'], ['T', 'In de tuin, het park of de stad'], ['B', 'In het bos of in bomen'], ['V', 'Op gras, akker of heide']] }, // 'Hoog in de lucht' geschrapt (Jidde 18 dec: te onzeker)
    cm: { t: 'Hoe groot was hij?', u: 'Schuif naar de vogel die er het meest op lijkt. Precies hoeft niet.' },
    kh: { t: 'Welke kleur had hij vooral?', u: 'De kleur van het grootste deel van de vogel. Kies er één of twee.', o: [['zwart', 'Zwart', '#1E1F24'], ['wit', 'Wit', '#FFFFFF'], ['grijs', 'Grijs', '#9AA0AE'], ['bruin', 'Bruin', '#8A5A36'], ['geel', 'Geel', '#F2CB2E'], ['oranje', 'Rood of oranje', 'linear-gradient(135deg,#D23A32 50%,#EC7A2C 50%)'], ['blauw', 'Blauw', '#3C79D2'], ['groen', 'Groen', '#3F9A55']] },
    ka: { t: 'Viel er nog een andere kleur op?', u: 'Bijvoorbeeld van de snavel, de poten of een vlek. Kies er hooguit twee, of tik op Volgende.', o: [['zwart', 'Zwart', '#1E1F24'], ['wit', 'Wit', '#FFFFFF'], ['grijs', 'Grijs', '#9AA0AE'], ['bruin', 'Bruin', '#8A5A36'], ['geel', 'Geel', '#F2CB2E'], ['oranje', 'Rood of oranje', 'linear-gradient(135deg,#D23A32 50%,#EC7A2C 50%)'], ['blauw', 'Blauw', '#3C79D2'], ['groen', 'Groen', '#3F9A55']] },
    dt: { t: 'Wat deed hij?', u: 'Kies wat je hem het langst zag doen.', o: [['z', 'Zwom', 'zoals een eend'], ['d', 'Dook onder water', 'en kwam verderop boven'], ['l', 'Liep of scharrelde op de grond', ''], ['h', 'Hipte door struiken of bomen', ''], ['k', 'Klom tegen een boomstam', 'omhoog of rondom'], ['s', 'Stond stil in of bij het water', 'vaak lang en geduldig']] },
    vl: { t: 'Hoe vloog hij?', u: 'Kies wat het meest op zijn vlucht lijkt.', o: [['c', 'Zweefde in rondjes', 'bijna zonder vleugelslag, zoals een buizerd'], ['b', 'Hing stil op één plek', 'met snel trillende vleugels'], ['g', 'In een groep of V-formatie', 'zoals ganzen of spreeuwen'], ['r', 'Gewoon rechtuit', 'met vleugelslagen, zoals een eend, duif of kraai']] },
    sn: { t: 'Hoe zag de snavel eruit?', u: '', o: [['D', 'Kort en dik', 'zoals een vink'], ['N', 'Spits', 'zoals een mees of kraai'], ['P', 'Plat en breed', 'zoals een eend'], ['L', 'Lang', 'zoals een reiger of specht'], ['H', 'Met een haak', 'zoals een roofvogel']] },
    ft: { t: 'Lijkt hij op een van deze?', u: 'Tik op de vogel die het meest lijkt. Staat hij er niet tussen, tik dan op Geen van deze.' },
    op: { t: 'Viel je iets anders op?', u: '', o: [['K', 'Een kuif', 'veren die omhoog staan'], ['T', 'Een lange staart', 'langer dan het lijf'], ['P', 'Lange poten', ''], ['V', 'Witte vlek of streep op de vleugel', 'vooral als hij vliegt'], ['S', 'Stippen op de borst', ''], ['X', 'Niets bijzonders', '']] },
  };
  const DTPL = { W: 'zds', O: 'zdlhs', T: 'lhk', B: 'hkl', V: 'ls' }; // geen 'vloog' meer (Jidde 18 dec)
  const PW = { W: 'op het water', O: 'aan de waterkant', T: 'in tuin of park', B: 'in bos of bomen', V: 'op gras of akker', L: 'in de lucht' };
  const WD = { z: 'zwemt', d: 'duikt', l: 'loopt op de grond', h: 'hipt in struiken', k: 'klimt tegen stammen', v: 'vliegt', s: 'staat in het water', D: 'korte dikke snavel', N: 'spitse snavel', P: 'platte snavel', L: 'lange snavel', H: 'haaksnavel' };
  const OPW = { K: 'kuif', T: 'lange staart', P: 'lange poten', V: 'witte vlek op vleugel', S: 'stippen op de borst' };

  // ---------- data ----------
  function laad() {
    if (st.data || st.laden) return st.laden;
    st.laden = Promise.all([fetch('data/herken.json').then(r => r.json()), fetch('data/groepen.json').then(r => r.json()), laadGebieden(), fetch('data/maand-gezien.json').then(r => r.json()).catch(() => ({})), fetch('ontdek/plaatsen.json').then(r => r.json()).catch(() => [])]).then(([h, g, , mg, pl]) => {
      const cnt = mg.soorten || {}; st.plaatsen = pl;
      const slugVan = {}; for (const [slug, p] of Object.entries(D.soorten)) slugVan[p.naam] = slug;
      const kans = (D.kansNL && D.kansNL.kans) || {};
      st.data = Object.entries(h.soorten).filter(([n]) => slugVan[n]).map(([n, [cm, kl, pl, dt, sn, op, vl, hd]]) => { const alle = [...new Set(kl.split(',').map(k => k === 'rood' ? 'oranje' : k))], kh = (hd || '').split(',').filter(Boolean); return {
        n, slug: slugVan[n], cm,
        kl: alle, kh: kh.length ? kh : alle.slice(0, 2), ka: alle.filter(k => !(kh.length ? kh : alle.slice(0, 2)).includes(k)),
        pl: [...new Set(pl.split('').map(p => p === 'S' ? 'O' : p))],
        dt: dt.split('').filter(d => d !== 'g'), sn: sn === 'S' ? 'N' : sn, op: op.split(''), vl: vl.split(''),
        c: cnt[n] || null,
        p: Math.max(kans[n] != null ? kans[n] : cnt[n] ? cnt[n][MND() - 1] / 150 : 0, KANS_MIN[n] || 0),
      }; });
      st.sil = SIL.map(s => g.icoon[s.g]); st.groep = g.groep || {}; st.gvolg = g.volgorde || []; st.gicoon = g.icoon || {};
      st.laden = null;
      if (location.hash.startsWith('#/herken')) teken(false);
    });
    return st.laden;
  }

  // ---------- rekenen ----------
  function match(s, a = st.A) {
    let m = 1;
    // In de lucht (Jidde 15 dec): elke vogel kan vliegen, dus mild; 'gewoon rechtuit' past bij iedere vogel.
    if (a.pl) m *= a.pl !== 'L' ? (s.pl.includes(a.pl) ? 1 : .25) : s.pl.includes('L') || s.vl.some(v => 'cb'.includes(v)) ? 1 : s.vl.includes('g') ? .6 : .5;
    if (a.vl) m *= a.vl === 'r' || s.vl.includes(a.vl) ? 1 : .3;
    if (a.cm) { const g = Math.log(s.cm / a.cm); m *= Math.max(.04, Math.exp(-((g / SD) ** 2))); }
    // Kleuren (Jidde 18 dec): hoofdkleur en opvallende kleur apart; een kleur op de verkeerde plek telt half.
    for (const k of a.kh || []) m *= s.kh.includes(k) ? 1 : s.kl.includes(k) ? .4 : .15;
    for (const k of a.ka || []) m *= s.ka.includes(k) ? 1 : s.kh.includes(k) ? .7 : .25;
    if (a.dt) m *= s.dt.includes(a.dt) ? 1 : a.dt === 'v' ? .6 : .3;
    if (a.sn) m *= s.sn === a.sn ? 1 : .3;
    if (a.op) m *= a.op === 'X' ? (s.op.length ? .7 : 1) : (s.op.includes(a.op) ? 1 : .3);
    if (a.fx && a.fx.includes(s.n)) m *= .15; // 'Geen van deze' bij de foto-stap
    return m;
  }
  // Waar je bent (Jidde 14 dec): zag je hem hier en vandaag, dan telt de kans op deze plek;
  // ergens anders of eerder, dan wegen gewone vogels maar licht mee.
  function hier() {
    const p = huidigePlek(); if (!p || Date.now() - p.t > VERS) return null;
    const g = gebiedBijPlek(p);
    if (g) { const k = g.kans && Object.keys(g.kans).length ? g.kans : null; return { naam: g.naam, in: true, kans: k, lijst: k ? null : g.soorten }; }
    const o = omgeving(p); return o ? { naam: o.naam || 'je plek', in: false, kans: null, lijst: o.soorten } : null;
  }
  const kansHier = (s, h) => h && h.kans ? Math.max(h.kans[s.n] || 0, KANS_MIN[s.n] || 0) : null;
  // Kans weegt mee als wortel (Jidde 17 dec: dwerggans kwam te makkelijk bovenaan); gewone vogels eerst, zeldzame niet uitgesloten.
  const basis = k => Math.pow(Math.max(.03, Math.min(1, k / 25)), .6);
  const kansMaand = (s, m) => m === MND() || !s.c ? s.p : Math.max(s.c[m - 1] / 150, KANS_MIN[s.n] ? KANS_MIN[s.n] * s.c[m - 1] / Math.max(1, s.c[MND() - 1]) : 0);
  function elders() { // gekozen plek bij "ergens anders of eerder": het vogelgebied daar of dichtbij (15 km)
    const e = st.el; if (!e || !e.plek || !GEB) return null;
    if (e.plek.g) return GEB.find(g => g.id === e.plek.g) || null;
    const km = g => Math.hypot((g.punt[0] - e.plek.lon) * 68, (g.punt[1] - e.plek.lat) * 111);
    const g = GEB.filter(g => g.soorten.length).sort((a, b) => km(a) - km(b))[0];
    return g && km(g) < 15 ? g : null;
  }
  function prior(s, h) { // h = hier() of elders(), één keer per berekening (anders hapert de grootte-schuif)
    if (st.A.hn === 'n') { const k = basis(kansMaand(s, (st.el && st.el.maand) || MND())); return h && h.soorten.length ? k * (h.soorten.includes(s.n) ? 1 : .5) : k; }
    const nl = basis(s.p);
    if (st.A.hn !== 'j' || !h) return nl;
    if (h.kans) { const k = kansHier(s, h); return k ? basis(k) : .1; }
    return h.lijst && h.lijst.includes(s.n) ? nl : nl * .4;
  }
  const rang = () => { const h = st.A.hn === 'j' ? hier() : st.A.hn === 'n' ? elders() : null; return st.data.map(s => { const m = match(s); return { s, m, f: m * prior(s, h) }; }).sort((a, b) => b.f - a.f); };
  const mogelijk = r => r.filter(x => x.m >= .3);
  const heeft = (q, s, o) => q === 'sn' ? s.sn === o : o === 'X' ? !s.op.length : s.op.includes(o);
  function entropie(q, lijst) {
    let H = 0;
    for (const [o] of VR[q].o) { const p = lijst.filter(x => heeft(q, x.s, o)).length / lijst.length; if (p > 0 && p < 1) H -= p * Math.log2(p) + (1 - p) * Math.log2(1 - p); }
    return H;
  }
  function slimmeVraag() {
    const m = mogelijk(rang()); if (m.length <= 3) return null;
    const ok = (st.A.pl === 'L' ? ['op'] : ['sn', 'op']).filter(q => !st.volg.includes(q) && entropie(q, m) > .15);
    return ok.sort((a, b) => entropie(b, m) - entropie(a, m))[0] || null;
  }
  const cmUit = v => Math.round(9 * Math.pow(160 / 9, v / 100));
  const vUit = c => Math.log(c / 9) / Math.log(160 / 9) * 100;

  // ---------- tekenen ----------
  const silRij = (h, id = '') => `<div class="hk-sil"${id ? ` id="${id}"` : ''}>${SIL.map((s, i) => `<i style="--m:url(${st.sil[i]});width:${h[i] * (i === 4 ? 1.05 : 1.2)}px;height:${h[i]}px"></i>`).join('')}</div>`;

  function start() {
    return `<div class="hk">
      <h1 class="hk-titel">Welke vogel zie of <b>hoor je?</b></h1>
      <p class="hk-sub">Kies hoe je hem wilt herkennen.</p>
      <button class="hk-geluid" data-hk="geluid">
        <span class="hk-proef">Proefversie</span>
        <h2>Luister mee</h2>
        <p>Zie live welke vogels er zingen.</p>
        <span class="hk-sono" aria-hidden="true"></span>
        <span class="hk-knop blauw"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21"/></svg>Start met luisteren</span>
      </button>
      <div class="hk-duo">
        <button class="hk-tegel2 hk-beschrijf" data-hk="begin">${silRij([11, 16, 20, 25, 33])}<h3>Beschrijf wat je zag</h3><p>Grootte, kleur en plek</p></button>
        <label class="hk-tegel2 hk-fototegel"><input type="file" accept="image/*" data-ft="kies" hidden>${(() => { const h = (Object.values(D.soorten).find(x => x.naam === 'IJsvogel') || {}).hero; return h ? `<img src="${h.foto}" alt="" style="object-position:${h.pos}">` : ''; })()}<span class="hk-label">Proefversie</span><h3>Op foto</h3><p>Maak of kies een foto</p></label>
      </div>
      <button class="hk-blader" data-hk="alle"><span class="hk-bfotos">${['Roodborst', 'IJsvogel', 'Grutto'].map(n => { const h = (Object.values(D.soorten).find(x => x.naam === n) || {}).hero; return h ? `<img src="${h.foto}" alt="" style="object-position:${h.pos}">` : ''; }).join('')}</span><span><b>Blader door alle vogels</b><small>${st.data ? st.data.length : ''} vogelsoorten, per groep of op kans</small></span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg></button>
      </div></div>`;
  }

  function balk() {
    const r = rang(), m = mogelijk(r);
    return `<button class="hk-balk" data-hk="bekijk"><span class="hk-tel"><b>${m.length} ${m.length === 1 ? 'vogel past' : 'vogels passen'}</b>${m.length ? '' : 'pas een antwoord aan'}</span>
      <span class="hk-duimen">${(m.length ? m : r).slice(0, 4).map(x => { const p = D.soorten[x.s.slug]; return `<img src="${p.hero.foto}" alt="" style="object-position:${p.hero.pos}">`; }).join('')}</span><span class="hk-bekijk">Bekijk</span></button>`;
  }

  function vraag() {
    const vi = st.volg.indexOf('dt'), vj = st.volg.indexOf('vl');
    if (st.A.pl === 'L' && vi > -1) { st.volg[vi] = 'vl'; delete st.A.dt; } else if (st.A.pl !== 'L' && vj > -1) { st.volg[vj] = 'dt'; delete st.A.vl; }
    const q = st.volg[st.stap], V = VR[q], tot = Math.max(st.volg.length, 7), slim = st.stap >= 6;
    const mg = mogelijk(rang()).map(x => x.s);
    const komt = o => o === 'X' || mg.some(s => heeft(q, s, o));
    if (q === 'ft') { // foto-stap (Jidde 18 dec): zes vogels die het best passen, plus 'Geen van deze'
      const zes = rang().slice(0, 6); if (mg.length <= 1) return null;
      return `<div class="hk hk-vragen">
      <div class="hk-kop"><button class="hk-rond" data-hk="terug" aria-label="Terug">${ICON.terug}</button><div class="hk-voort">${Array.from({ length: tot }, (_, i) => `<span class="${i <= st.stap ? 'af' : ''}"></span>`).join('')}</div></div>
      ${balk()}
      <div class="hk-vraag"><div class="hk-nr">Vraag ${st.stap + 1}</div><h2>${V.t}</h2><p class="hk-uitleg">${V.u}</p>
      <div class="hk-fotos">${zes.map(x => { const q2 = D.soorten[x.s.slug]; return `<button class="hk-ft" data-hk="kies" data-k="${x.s.slug}"><img src="${q2.hero.foto}" alt="" style="object-position:${q2.hero.pos}"><b>${esc(q2.naam)}</b></button>`; }).join('')}</div>
      <button class="hk-tegel hk-geen" data-hk="kies" data-k="nee"><b>Geen van deze</b></button>
      <button class="hk-weetniet" data-hk="skip">Weet ik niet</button></div></div>`;
    }
    let opts = V.o || [];
    if (q === 'dt' && st.A.pl && DTPL[st.A.pl]) opts = opts.filter(o => DTPL[st.A.pl].includes(o[0]));
    if (q === 'sn' || q === 'op') opts = opts.filter(o => komt(o[0]) && !(st.A.pl === 'L' && o[0] === 'K'));
    let h = `<div class="hk hk-vragen">
      <div class="hk-kop"><button class="hk-rond" data-hk="terug" aria-label="Terug">${ICON.terug}</button><div class="hk-voort">${Array.from({ length: tot }, (_, i) => `<span class="${i <= st.stap ? 'af' : ''}"></span>`).join('')}</div></div>
      ${balk()}
      <div class="hk-vraag">${slim ? '<span class="hk-slim">Slimme vraag</span>' : ''}<div class="hk-nr">Vraag ${st.stap + 1}</div><h2>${V.t}</h2>
      <p class="hk-uitleg">${slim ? `Hierin verschillen de ${mg.length} vogels die nog over zijn het meest.` : q === 'hn' ? hnUitleg() : V.u}</p>`;
    if (q === 'pl') h += `<div class="hk-tegels">${opts.map(([k, t]) => `<button class="hk-tegel${st.A.pl === k ? ' kies' : ''}" data-hk="kies" data-k="${k}"><svg viewBox="0 0 24 24" aria-hidden="true">${IC[k]}</svg><b>${t}</b></button>`).join('')}</div>`;
    if (q === 'cm') h += `<div class="hk-grootte"><div class="hk-maat" id="hk-maat"></div>${silRij([28, 40, 50, 62, 84], 'hk-gsil')}<input type="range" id="hk-schuif" min="0" max="100" step="0.5" value="${vUit(st.A.cm || 25).toFixed(1)}" aria-label="Grootte"></div><button class="hk-knop oranje" data-hk="volgende">Volgende</button>`;
    if (q === 'kh' || q === 'ka') h += `<div class="hk-kleuren">${opts.map(([k, t, c]) => `<button class="hk-kleur${(st.A[q] || []).includes(k) ? ' kies' : ''}" data-hk="kleur" data-k="${k}" aria-pressed="${(st.A[q] || []).includes(k)}"><i style="background:${c}"><svg viewBox="0 0 24 24" aria-hidden="true" stroke="${k === 'wit' || k === 'geel' ? '#161A3A' : '#fff'}"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></i>${t}</button>`).join('')}</div><button class="hk-knop oranje" data-hk="volgende">Volgende</button>`;
    if (q === 'hn') opts = opts.map(o => o[0] === 'j' ? [o[0], o[1], hnPlek()] : o);
    if (q === 'hn' || q === 'dt' || q === 'op' || q === 'vl') h += `<div class="hk-tegels lijst">${opts.map(([k, t, u]) => `<button class="hk-tegel${st.A[q] === k ? ' kies' : ''}" data-hk="kies" data-k="${k}"><span><b>${t}</b>${u ? `<small>${u}</small>` : ''}</span></button>`).join('')}</div>`;
    if (q === 'sn') h += `<div class="hk-tegels">${opts.map(([k, t, u]) => `<button class="hk-tegel${st.A.sn === k ? ' kies' : ''}" data-hk="kies" data-k="${k}"><svg class="hk-bek" viewBox="0 0 40 32" aria-hidden="true">${BEK[k]}</svg><b>${t}</b><small>${u}</small></button>`).join('')}</div>`;
    if (q === 'hn' && st.A.hn === 'n') h += eldersBlok();
    h += `<button class="hk-weetniet" data-hk="skip">Weet ik niet</button></div></div>`;
    if (slim && opts.length < 2) return null;
    return h;
  }

  function eldersBlok() {
    const e = st.el || (st.el = { plek: null, maand: MND() }), g = elders();
    return `<div class="hk-elders">
      <h3>Waar was het?</h3>
      ${e.plek ? `<div class="hk-gekozen"><span>${esc(e.plek.naam)}${g && !e.plek.g ? `<small>vogelgebied dichtbij: ${esc(g.naam)}</small>` : ''}</span><button data-hk="waarweg" aria-label="Andere plek kiezen">${'×'}</button></div>`
        : `<input id="hk-waar" type="search" placeholder="Plaats of vogelgebied" autocomplete="off" aria-label="Plaats of vogelgebied"><div class="hk-sugg" id="hk-sugg"></div><small class="hk-klein">Weet je het niet meer, sla dit dan over.</small>`}
      <h3>Wanneer was het?</h3>
      <div class="hk-maanden">${MK.map((m, i) => `<button class="hk-mnd${e.maand === i + 1 ? ' kies' : ''}" data-hk="maand" data-m="${i + 1}">${m}</button>`).join('')}</div>
      <button class="hk-knop oranje" data-hk="volgende">Volgende</button>
    </div>`;
  }
  function suggesties(t) {
    t = t.trim().toLowerCase(); if (t.length < 2) return [];
    const geb = (GEB || []).filter(g => g.naam.toLowerCase().includes(t)).sort((a, b) => b.naam.toLowerCase().startsWith(t) - a.naam.toLowerCase().startsWith(t)).slice(0, 4).map(g => ({ naam: g.naam, g: g.id, lat: g.punt[1], lon: g.punt[0] }));
    const pl = (st.plaatsen || []).filter(x => x[0].toLowerCase().startsWith(t)).slice(0, 5 - Math.min(geb.length, 3)).map(x => ({ naam: x[0], lat: x[2], lon: x[1] }));
    return [...geb.slice(0, 3), ...pl].slice(0, 5);
  }
  function hnPlek() { const h = hier(); return h ? `${h.in ? 'in' : 'bij'} ${h.naam}` : st.geenPlek ? 'je plek is niet bekend' : 'je plek zoeken…'; }
  function hnUitleg() {
    const h = hier();
    return h ? `Je bent nu ${h.in ? 'in' : 'bij'} <b>${esc(h.naam)}</b>. Klopt dat, dan rekenen we met de vogels die hier deze maand zitten.`
      : st.geenPlek ? 'Je telefoon geeft je plek niet door. Dan rekenen we met de vogels die deze maand in Nederland zitten.' : 'We zoeken je plek. Dan rekenen we met de vogels die daar deze maand zitten.';
  }
  function zoekPlek() {
    if (!('geolocation' in navigator)) return;
    navigator.geolocation.getCurrentPosition(pos => {
      localStorage.setItem(PLEK, JSON.stringify({ dag: vandaagStr(), t: Date.now(), lat: +pos.coords.latitude.toFixed(5), lon: +pos.coords.longitude.toFixed(5), nauwkeurig: Math.round(pos.coords.accuracy) }));
      localStorage.removeItem('vogelapp.geenplek');
      if (!location.hash.startsWith('#/herken')) return;
      if (st.fase === 'vraag' && st.volg[st.stap] === 'hn' && !document.getElementById('hk-waar')) herteken(); else { const bk = document.querySelector('.hk-balk'); if (bk) bk.outerHTML = balk(); }
    }, () => { localStorage.setItem('vogelapp.geenplek', '1'); st.geenPlek = true; if (location.hash.startsWith('#/herken') && st.fase === 'vraag' && st.volg[st.stap] === 'hn' && !document.getElementById('hk-waar')) herteken(); }, { enableHighAccuracy: false, maximumAge: 120000, timeout: 15000 });
  }

  function redenen(s) {
    const r = [], A = st.A;
    if (A.pl) r.push([s.pl.includes(A.pl) || (A.pl === 'L' && s.vl.some(v => 'cbg'.includes(v))), PW[A.pl]]);
    if (A.cm) { const g = s.cm / A.cm; r.push([g < 1.6 && g > .62, g >= 1.6 ? `groter: ± ${s.cm} cm` : g <= .62 ? `kleiner: ± ${s.cm} cm` : `± ${s.cm} cm`]); }
    for (const k of A.kh || []) r.push([s.kh.includes(k), (k === 'oranje' ? 'rood of oranje' : k) + (s.kh.includes(k) ? '' : ' als hoofdkleur')]);
    for (const k of A.ka || []) r.push([s.kl.includes(k), k === 'oranje' ? 'rood of oranje' : k]);
    if (A.dt) r.push([s.dt.includes(A.dt) || A.dt === 'v', WD[A.dt]]);
    if (A.vl) r.push([A.vl === 'r' || s.vl.includes(A.vl), VR.vl.o.find(o => o[0] === A.vl)[1].toLowerCase()]);
    if (A.sn) r.push([s.sn === A.sn, WD[A.sn]]);
    if (A.op && A.op !== 'X') r.push([s.op.includes(A.op), OPW[A.op]]);
    return r;
  }
  const label = (x, top, eerste) => eerste ? ['', 'Past het best'] : x.f / top > .6 && x.m >= .3 ? ['', 'Past goed'] : x.m >= .3 ? ['mid', 'Kan ook'] : ['laag', 'Past minder'];

  // Andere mogelijkheden (Jidde 14 dec): de best passende vogels plus de lijkt-op-soorten van de gekozen vogel,
  // allemaal met dezelfde berekening en op volgorde van hoe goed ze passen.
  // Kans in woorden, voor de gekozen plek en maand (zelfde tekst bij de uitslag en bij Andere mogelijkheden).
  function kansTekst(s, kh, pct) {
    const m = st.A.hn === 'n' && st.el ? st.el.maand : MND(), k = kh != null ? kh : kansMaand(s, m);
    return `${kh != null ? 'hier ' : ''}in ${MAANDEN[m - 1]} ${k >= 1 ? `${pct ? Math.round(k) + '%, ' : ''}${woord(k)}` : 'zelden gezien'}`;
  }
  function anderen(r, x, p) {
    const lo = new Set(p.lijkt_op.map(o => o.naam));
    const rest = r.filter(y => y !== x);
    // Volgorde (Jidde 18 dec): eerst hoe goed hij past (label), daarbinnen de kans die eronder staat.
    const top = r[0].f, rij = y => ['Past het best', 'Past goed', 'Kan ook', 'Past minder'].indexOf(label(y, top, y === r[0])[1]);
    const h = st.A.hn === 'j' ? hier() : null, k = y => { const kh = h ? kansHier(y.s, h) : null; return kh != null ? kh : kansMaand(y.s, st.A.hn === 'n' && st.el ? st.el.maand : MND()); };
    return [...rest.slice(0, 6), ...rest.slice(6).filter(y => lo.has(y.s.n))].sort((a, b) => rij(a) - rij(b) || k(b) - k(a));
  }

  function uitslag() {
    const r = rang(), top = r[0].f, x = (st.keuze && r.find(y => y.s.slug === st.keuze)) || r[0], s = x.s, p = D.soorten[s.slug], k = p.kenmerken;
    const lb = label(x, top, x === r[0]), kh = st.A.hn === 'j' ? kansHier(s, hier()) : null;
    return `<div class="hk hk-uit">
      <div class="hk-kop"><button class="hk-rond" data-hk="naarvragen" aria-label="Terug naar de vragen">${ICON.terug}</button><h2 class="hk-koptitel">Dit past het best</h2></div>
      <div class="hk-top">
        <div class="kenmerk${k.stijl === 'd' ? ' kenmerk-d' : ''}" style="aspect-ratio:${k.ratio}">
          <img src="${k.foto}" alt="${esc(k.alt)}">${k.svg}
          ${k.labels.map(l => `<span class="kenmerk-label" style="left:${l.x}%;top:${l.y}%">${(l.regels || [l.tekst]).map(esc).join('<br>')}</span>`).join('')}
          <span class="credit hoek" tabindex="0">©<span>Foto: ${esc(k.credit)}</span></span>
        </div>
        <div class="hk-in">
          <span class="hk-past ${lb[0]}">${lb[1]}</span>
          <h2><a href="#/soort/${s.slug}?van=herken">${esc(p.naam)}</a></h2>
          <div class="hk-meta">${esc(p.status)} · ${kansTekst(s, kh, true)}</div>
          <div class="hk-redenen">${redenen(s).map(([ok, t]) => `<span class="${ok ? '' : 'nee'}">${ok ? '' : 'niet: '}${esc(t)}</span>`).join('')}</div>
          <div class="hk-knoppen"><button class="hk-knop oranje" data-hk="ishem" data-naam="${esc(p.naam)}">Dit is hem, op mijn daglijst</button><a class="hk-knop rand" href="#/soort/${s.slug}?van=herken">Bekijk soortpagina</a></div>
        </div>
      </div>
      <h3 class="hk-sec">Andere mogelijkheden</h3>
      <div class="hk-rijen">${anderen(r, x, p).map(y => { const q = D.soorten[y.s.slug], l = label(y, top, y === r[0]), kh2 = st.A.hn === 'j' ? kansHier(y.s, hier()) : null; return `<button class="hk-rij" data-hk="kiesoort" data-s="${y.s.slug}"><img src="${q.hero.foto}" alt="" loading="lazy" style="object-position:${q.hero.pos}"><span><b>${esc(q.naam)}</b><small>${esc(q.status)} · ${kansTekst(y.s, kh2)}</small></span><span class="hk-past ${l[0]}">${l[1]}</span></button>`; }).join('')}</div>
      <button class="hk-knop rand" data-hk="opnieuw">Opnieuw beginnen</button>
    </div>`;
  }

  // Blader door alle vogels (wens Jidde 17 dec): zoeken, groep kiezen, sorteren op kans of A tot Z.
  function alleLijst() {
    const b = st.bl, t = (b.q || '').trim().toLowerCase();
    let l = st.data.filter(s => (!b.g || st.groep[s.n] === b.g) && (!t || s.n.toLowerCase().includes(t)));
    l.sort(b.sort === 'az' ? (a, c) => a.n.localeCompare(c.n, 'nl') : (a, c) => c.p - a.p || a.n.localeCompare(c.n, 'nl'));
    return l;
  }
  function alleKaarten() {
    const l = alleLijst(), b = st.bl;
    return (l.length ? '' : '<p class="hk-sub">Geen vogel gevonden.</p>') + `<div class="hk-raster">${l.slice(0, b.n).map(s => { const q = D.soorten[s.slug]; return `<a class="hk-kaart" href="#/soort/${s.slug}?van=herken"><img src="${q.hero.foto}" alt="" loading="lazy" style="object-position:${q.hero.pos}"><b>${esc(q.naam)}</b><small>${esc(q.status)} · ${s.p >= 1 ? woord(s.p) : 'zelden gezien'}</small></a>`; }).join('')}</div>${l.length > b.n ? `<button class="hk-knop rand" data-hk="meer">Laad meer (${l.length - b.n})</button>` : ''}`;
  }
  function alle() {
    const b = st.bl || (st.bl = { q: '', g: '', sort: 'kans', n: 40 });
    return `<div class="hk hk-alle">
      <div class="hk-kop"><button class="hk-rond" data-hk="naarstart" aria-label="Terug">${ICON.terug}</button><h2 class="hk-koptitel">Alle vogels</h2></div>
      <input id="hk-zoek" type="search" placeholder="Zoek een vogel" autocomplete="off" value="${esc(b.q)}" aria-label="Zoek een vogel">
      <div class="hk-groepen">${['', ...st.gvolg].map(g => `<button class="hk-gr${b.g === g ? ' kies' : ''}" data-hk="groep" data-g="${esc(g)}">${g ? `<i style="--m:url(${st.gicoon[g]})"></i>` : '<i class="alle">Alle</i>'}<span>${g ? esc(g) : 'Alle groepen'}</span></button>`).join('')}</div>
      <div class="hk-sort"><button class="${b.sort === 'kans' ? 'kies' : ''}" data-hk="sort" data-s="kans">Meeste kans nu</button><button class="${b.sort === 'az' ? 'kies' : ''}" data-hk="sort" data-s="az">A tot Z</button></div>
      <div id="hk-alle">${alleKaarten()}</div>
    </div>`;
  }
  function scherm() {
    document.body.classList.toggle('hk-bezig', st.fase !== 'start' && st.fase !== 'alle');
    if (!st.data) { laad(); return '<div class="hk"><p class="hk-sub">Even laden…</p></div>'; }
    if (st.fase === 'geluid') return Geluid.scherm();
    if (st.fase === 'foto') return Foto.scherm();
    if (st.fase === 'uitslag') return uitslag();
    if (st.fase === 'alle') return alle();
    if (st.fase === 'vraag') { const h = vraag(); if (h) return h; volgende(true); return scherm(); }
    return start();
  }
  function na() { // na het tekenen: de grootte-schuif koppelen
    if (st.fase === 'geluid') { Geluid.na(); return; }
    if (st.fase === 'foto') { Foto.na(); return; }
    const r = document.getElementById('hk-schuif'); if (!r) return;
    const els = [...document.querySelectorAll('#hk-gsil i')];
    const upd = () => {
      const c = cmUit(+r.value); st.A.cm = c; r.style.setProperty('--v', r.value + '%');
      const L = Math.log(c); let k = 0; while (k < SIL.length - 2 && L > Math.log(SIL[k + 1].cm)) k++;
      const a = Math.log(SIL[k].cm), b = Math.log(SIL[k + 1].cm), t = (L - a) / (b - a);
      els.forEach((e, i) => { let w = 0; if (t < 0 && i === 0) w = Math.max(0, 1 + t * 1.5); else if (t > 1 && i === SIL.length - 1) w = Math.max(0, 1 - (t - 1) * 1.5); else if (i === k) w = 1 - Math.min(1, Math.max(0, t)); else if (i === k + 1) w = Math.min(1, Math.max(0, t)); e.style.opacity = (.22 + .78 * w).toFixed(2); e.style.transform = `scale(${(1 + .06 * w).toFixed(3)})`; });
      const tekst = t < -.25 ? 'kleiner dan een ' + SIL[0].n : t > 1.25 ? 'groter dan een ' + SIL[4].n : t < .25 ? 'zo groot als een ' + SIL[k].n : t > .75 ? 'zo groot als een ' + SIL[k + 1].n : `tussen een ${SIL[k].n} en een ${SIL[k + 1].n}`;
      document.getElementById('hk-maat').innerHTML = `± ${c} cm<span>${tekst}</span>`;
      const bk = document.querySelector('.hk-balk'); if (bk) bk.outerHTML = balk();
    };
    r.addEventListener('input', upd); upd();
  }

  function herteken() { teken(false); na(); scrollTo(0, 0); }
  function volgende(stil) {
    if (st.stap < st.volg.length - 1) { st.stap++; if (!stil) herteken(); return; }
    const n = slimmeVraag();
    if (n) { st.volg.push(n); st.stap++; if (!stil) herteken(); return; }
    st.fase = 'uitslag'; st.keuze = null; if (!stil) herteken();
  }

  document.addEventListener('input', e => {
    if (e.target.id === 'hk-zoek') { st.bl.q = e.target.value; st.bl.n = 40; document.getElementById('hk-alle').innerHTML = alleKaarten(); return; }
    if (e.target.id !== 'hk-waar') return;
    st.sugg = suggesties(e.target.value);
    document.getElementById('hk-sugg').innerHTML = st.sugg.map((x, i) => `<button data-hk="waar" data-i="${i}">${esc(x.naam)}${x.g ? '<small>vogelgebied</small>' : ''}</button>`).join('');
  });
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-hk]'); if (!b || !location.hash.startsWith('#/herken')) return;
    const a = b.dataset.hk, q = st.volg[st.stap];
    if (a === 'geluid') { st.fase = 'geluid'; herteken(); Geluid.luister(); } // meteen luisteren (Jidde 17 dec)
    else if (a === 'begin' || a === 'opnieuw') { st.A = {}; st.stap = 0; st.volg = ['hn', 'pl', 'cm', 'kh', 'ka', 'dt']; /* foto-stap 'ft' weer uit (Jidde 18 dec: lastig) */ st.el = null; st.geenPlek = false; st.fase = 'vraag'; herteken(); zoekPlek(); }
    else if (a === 'kies' && q === 'ft') { if (b.dataset.k === 'nee') { st.A.fx = rang().slice(0, 6).map(x => x.s.n); volgende(); } else { st.fase = 'uitslag'; st.keuze = b.dataset.k; herteken(); } }
    else if (a === 'kies' && q === 'hn' && b.dataset.k === 'n') { st.A.hn = 'n'; herteken(); const w = document.getElementById('hk-waar'); if (w) w.scrollIntoView({ block: 'center' }); }
    else if (a === 'kies') { st.A[q] = b.dataset.k; if (q === 'hn') st.el = null; b.parentNode.querySelectorAll('.hk-tegel').forEach(x => x.classList.toggle('kies', x === b)); setTimeout(() => volgende(), 220); }
    else if (a === 'kleur') { let k = st.A[q] || []; const c = b.dataset.k; k = k.includes(c) ? k.filter(x => x !== c) : k.length < 2 ? [...k, c] : k; st.A[q] = k; document.querySelectorAll('.hk-kleur').forEach(x => { const on = k.includes(x.dataset.k); x.classList.toggle('kies', on); x.setAttribute('aria-pressed', on); }); const bk = document.querySelector('.hk-balk'); if (bk) bk.outerHTML = balk(); }
    else if (a === 'volgende') volgende();
    else if (a === 'alle') { st.fase = 'alle'; herteken(); }
    else if (a === 'naarstart') { st.fase = 'start'; herteken(); }
    else if (a === 'groep') { st.bl.g = b.dataset.g; st.bl.n = 40; document.querySelectorAll('.hk-gr').forEach(x => x.classList.toggle('kies', x === b)); document.getElementById('hk-alle').innerHTML = alleKaarten(); }
    else if (a === 'sort') { st.bl.sort = b.dataset.s; st.bl.n = 40; document.querySelectorAll('.hk-sort button').forEach(x => x.classList.toggle('kies', x === b)); document.getElementById('hk-alle').innerHTML = alleKaarten(); }
    else if (a === 'meer') { st.bl.n += 40; document.getElementById('hk-alle').innerHTML = alleKaarten(); }
    else if (a === 'maand') { st.el.maand = +b.dataset.m; document.querySelectorAll('.hk-mnd').forEach(x => x.classList.toggle('kies', x === b)); const bk = document.querySelector('.hk-balk'); if (bk) bk.outerHTML = balk(); }
    else if (a === 'waar') { st.el.plek = st.sugg[+b.dataset.i]; herteken(); }
    else if (a === 'waarweg') { st.el.plek = null; herteken(); const w = document.getElementById('hk-waar'); if (w) w.focus(); }
    else if (a === 'skip') { if (q === 'kh' || q === 'ka') st.A[q] = []; else delete st.A[q]; volgende(); }
    else if (a === 'terug') { if (st.stap > 0) { st.stap--; if (st.volg[st.stap] === 'ft') delete st.A.fx; } else st.fase = 'start'; herteken(); }
    else if (a === 'bekijk') { st.fase = 'uitslag'; st.keuze = null; herteken(); }
    else if (a === 'naarvragen') { st.fase = 'vraag'; herteken(); }
    else if (a === 'kiesoort') { st.keuze = b.dataset.s; herteken(); }
    else if (a === 'ishem') { tik(b.dataset.naam); b.textContent = 'Staat op je daglijst'; b.disabled = true; }
  });

  // Alleen voor de controle (tests/herken.js): rangorde van soorten bij een set antwoorden.
  const proef = A => { const oud = [st.A, st.el]; st.A = A; st.el = A.maand ? { plek: null, maand: A.maand } : null; const r = rang().map(x => ({ n: x.s.n, p: x.s.p })); [st.A, st.el] = oud; return r; };
  const naarStart = () => { st.fase = 'start'; if (location.hash.startsWith('#/herken')) herteken(); };
  const naarFoto = () => { st.fase = 'foto'; if (location.hash.startsWith('#/herken')) herteken(); };
  return { scherm, na, laad, proef, naarStart, naarFoto };
})();
