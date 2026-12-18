// Account: inloggen met een code per e-mail en je daglijsten, Waarneming-lijst en naam bewaren in Supabase (EU).
// Staat UIT zolang lib/account-config.js leeg is: dan doet dit bestand niets en werkt de app alleen op de telefoon.
// De telefoon blijft leidend (localStorage). Na elke wijziging gaat die dag naar je account; bij openen komt nieuwer werk terug.
// Database: profielen (naam, levenslijst) en daglijsten (één rij per dag). Opzet: claude/accounts/schema.sql in de projectbestanden.
const Account = (() => {
  const C = window.VOGELAPP_ACCOUNT || {};
  const AAN = !!(C.url && C.sleutel);
  const META = 'vogelapp.sync', AF = 'vogelapp.afgerond', DL = 'vogelapp.daglijsten', LL = 'vogelapp.levenslijst', NM = 'vogelapp.naam';
  const S = { sb: null, gebruiker: null, stap: 'nieuw', waarom: '', vraag: false, mail: '', melding: '', fout: false, bezig: false, laden: null, verwijder: false, wacht: null, nogEens: false };
  const leeg = () => ({ blok: () => '', instellingen: () => '', beheer: () => '', vraagBijOpslaan: () => '', naOpslaan: () => {}, ingelogd: () => false, bewaarNaam: () => {}, aan: false });
  if (!AAN) return leeg();

  // ---------- opslag op de telefoon ----------
  const zet = Storage.prototype.setItem, weg = Storage.prototype.removeItem;
  const lees = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch (e) { return d; } };
  const schrijf = (k, v) => { try { v == null ? weg.call(localStorage, k) : zet.call(localStorage, k, typeof v === 'string' ? v : JSON.stringify(v)); } catch (e) {} };
  const meta = () => lees(META, null) || { dag: {}, profiel: '', pull: null, uid: null };
  const bewaarMeta = m => schrijf(META, m);
  // Vaste sleutelvolgorde: de database (jsonb) kan sleutels anders ordenen, dat mag geen 'verschil' geven
  const vast = v => Array.isArray(v) ? v.map(vast) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map(k => [k, vast(v[k])])) : v;
  function hash(v) { const s = JSON.stringify(vast(v ?? null)); let h = 5381; for (let i = 0; i < s.length; i++) h = (h * 33 + s.charCodeAt(i)) | 0; return String(h >>> 0); }
  const profielNu = () => ({ naam: (localStorage.getItem(NM) || '').trim(), levenslijst: lees(LL, null) });

  // Elke wijziging aan daglijsten, Waarneming-lijst of naam: even wachten en dan bijwerken (ook als je offline was).
  const WATCH = new Set([DL, LL, NM, AF]);
  Storage.prototype.setItem = function (k, v) { zet.call(this, k, v); if (this === localStorage && WATCH.has(k)) straks(); };
  Storage.prototype.removeItem = function (k) { weg.call(this, k); if (this === localStorage && WATCH.has(k)) straks(); };
  function straks() { clearTimeout(S.wacht); S.wacht = setTimeout(sync, 1500); }
  addEventListener('online', () => sync());
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') sync(); });

  // ---------- Supabase laden (alleen als account aan staat) ----------
  function laad() {
    return S.laden ||= new Promise((ok, fout) => {
      const s = document.createElement('script'); s.src = 'lib/supabase/supabase.js';
      s.onload = () => { S.sb = supabase.createClient(C.url, C.sleutel, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, storageKey: 'vogelapp.auth' } }); ok(S.sb); };
      s.onerror = () => { S.laden = null; fout(new Error('laden')); };
      document.head.appendChild(s);
    }).then(async sb => {
      const { data } = await sb.auth.getSession();
      S.gebruiker = data.session?.user || null;
      sb.auth.onAuthStateChange((_e, sessie) => { S.gebruiker = sessie?.user || null; });
      if (S.gebruiker) sync();
      return sb;
    });
  }
  laad().catch(() => {});

  // ---------- bijwerken ----------
  // Twee lijsten van dezelfde dag samenvoegen: alle tikken van beide, dubbele (zelfde tijd) één keer.
  function unie(a = {}, b = {}) {
    const uit = JSON.parse(JSON.stringify(a || {}));
    for (const [n, r] of Object.entries(b || {})) {
      const doel = uit[n] ||= { eerste: r.eerste, tikken: [] };
      const tijden = new Set(doel.tikken.map(t => t.t));
      (r.tikken || []).forEach(t => { if (!tijden.has(t.t)) doel.tikken.push(t); });
      doel.tikken.sort((x, y) => x.t - y.t); if (doel.tikken.length) doel.eerste = doel.tikken[0].t;
    }
    return uit;
  }
  function unieLijst(a, b) {
    if (!a) return b; if (!b) return a;
    const soorten = { ...(b.soorten || {}) };
    for (const [n, d] of Object.entries(a.soorten || {})) if (!soorten[n] || (d && d < soorten[n])) soorten[n] = d;
    return { ingeladen: [a.ingeladen, b.ingeladen].filter(Boolean).sort().pop(), soorten };
  }

  // Handmatig afgeronde dag (daglijst-thread 15 dec): gaat als _afgerond mee in het dagobject, hier weer apart in vogelapp.afgerond
  const metAf = (data, af, dag) => af[dag] ? { ...data, _afgerond: af[dag] } : data;
  const zonderAf = data => { if (!data || !('_afgerond' in data)) return [data, null]; const { _afgerond, ...rest } = data; return [rest, _afgerond]; };

  async function sync() {
    if (!S.sb || !S.gebruiker) return;
    if (S.bezig) { S.nogEens = true; return; }
    S.bezig = true; S.nogEens = false;
    const uid = S.gebruiker.id, sb = S.sb;
    try {
      const m = meta(); const eerste = m.uid !== uid;
      if (eerste) { m.dag = {}; m.profiel = ''; m.pull = null; }
      let veranderd = false;
      const dl = lees(DL, {}), af = lees(AF, {});

      // 1. ophalen wat nieuwer is dan de vorige keer
      let q = sb.from('daglijsten').select('dag,data,bijgewerkt').eq('gebruiker', uid).order('bijgewerkt');
      if (m.pull) q = q.gt('bijgewerkt', m.pull);
      const { data: rijen, error: f1 } = await q; if (f1) throw f1;
      for (const r of rijen || []) {
        const hier = dl[r.dag], hierOngewijzigd = hier !== undefined && hash(metAf(hier, af, r.dag)) === m.dag[r.dag];
        const leegOpServer = !r.data || !Object.keys(r.data).length;
        const [serverDag, serverAf] = zonderAf(r.data);
        if (hier === undefined || hierOngewijzigd) { if (leegOpServer) { delete dl[r.dag]; delete af[r.dag]; } else { dl[r.dag] = serverDag; if (serverAf) af[r.dag] = serverAf; else delete af[r.dag]; } }
        else { dl[r.dag] = unie(hier, serverDag); if (serverAf && !(af[r.dag] >= serverAf)) af[r.dag] = serverAf; } // op allebei gewijzigd: niets kwijtraken
        m.dag[r.dag] = hash(leegOpServer ? undefined : r.data);
        if (leegOpServer && dl[r.dag] === undefined) delete m.dag[r.dag];
        m.pull = r.bijgewerkt; veranderd = true;
      }
      if (veranderd) { schrijf(DL, dl); schrijf(AF, Object.keys(af).length ? af : null); }

      const { data: prof, error: f2 } = await sb.from('profielen').select('naam,levenslijst,bijgewerkt').eq('id', uid).maybeSingle(); if (f2) throw f2;
      let p = profielNu();
      if (prof) {
        const serverHash = hash({ naam: prof.naam || '', levenslijst: prof.levenslijst || null });
        if (serverHash !== m.profiel) {
          const hierOngewijzigd = hash(p) === m.profiel;
          const naam = eerste ? (p.naam || prof.naam || '') : hierOngewijzigd ? (prof.naam || '') : p.naam;
          const ll = eerste || !hierOngewijzigd ? unieLijst(p.levenslijst, prof.levenslijst) : prof.levenslijst;
          schrijf(NM, naam || null); schrijf(LL, ll); veranderd = true;
          m.profiel = serverHash; p = profielNu();
        }
      }

      // 2. versturen wat hier anders is
      const nu = lees(DL, {}), afNu = lees(AF, {}); const op = [];
      for (const [dag, d] of Object.entries(nu)) { const data = metAf(d, afNu, dag); if (hash(data) !== m.dag[dag]) op.push({ gebruiker: uid, dag, data }); }
      if (op.length) { const { error } = await sb.from('daglijsten').upsert(op, { onConflict: 'gebruiker,dag' }); if (error) throw error; op.forEach(r => m.dag[r.dag] = hash(r.data)); }
      // Dag leeggemaakt op de telefoon: lege rij versturen, zodat je andere telefoons hem ook weghalen.
      const verdwenen = Object.keys(m.dag).filter(d => !(d in nu));
      if (verdwenen.length) { const { error } = await sb.from('daglijsten').upsert(verdwenen.map(dag => ({ gebruiker: uid, dag, data: {} })), { onConflict: 'gebruiker,dag' }); if (error) throw error; verdwenen.forEach(d => delete m.dag[d]); }
      if (hash(p) !== m.profiel) {
        const { error } = await sb.from('profielen').upsert({ id: uid, naam: p.naam || null, levenslijst: p.levenslijst });
        if (error) throw error; m.profiel = hash(p);
      }
      m.uid = uid; bewaarMeta(m);
      if (veranderd) herteken();
    } catch (e) { /* geen verbinding of tijdelijke fout: alles blijft op de telefoon, volgende keer opnieuw */ }
    S.bezig = false;
    if (S.nogEens) sync();
  }

  // ---------- inloggen ----------
  // Account maken met e-mail + zelfgekozen wachtwoord (Jidde 18 dec): Safari bewaart het in de sleutelhanger, daarna Face ID.
  // Bevestigen van je adres en 'wachtwoord vergeten' gaan met een 6-cijferige code uit de mail.
  // Stappen: nieuw (account maken) | inlog (wachtwoord) | code (code uit de mail invullen) | ww (nieuw wachtwoord kiezen, ingelogd)
  const geldigeMail = m => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(m);
  const MIN_WW = 8;
  S.stap = localStorage.getItem('vogelapp.ooitAccount') ? 'inlog' : 'nieuw';
  const netjes = e => e?.status === 429 ? 'Er zijn net te veel pogingen gedaan. Probeer het over een paar minuten opnieuw.' : 'Dat lukte niet. Heb je internet?';
  async function maak(mail, ww) {
    if (!geldigeMail(mail)) return melden('Dit e-mailadres klopt niet helemaal.', true);
    if (ww.length < MIN_WW) return melden(`Kies een wachtwoord van minstens ${MIN_WW} tekens.`, true);
    S.mail = mail; melden('Even geduld…');
    try {
      const sb = await laad(); const { data, error } = await sb.auth.signUp({ email: mail, password: ww }); if (error) throw error;
      if (data.user && Array.isArray(data.user.identities) && !data.user.identities.length) { S.stap = 'inlog'; return melden('Er is al een account met dit e-mailadres. Log in met je wachtwoord.', true); }
      if (data.session) return gelukt(data.user);
      S.stap = 'code'; S.waarom = 'bevestig'; melden('');
    } catch (e) { melden(/already|registered/i.test(e?.message || '') ? 'Er is al een account met dit e-mailadres. Log in met je wachtwoord.' : netjes(e), true); if (/already|registered/i.test(e?.message || '')) { S.stap = 'inlog'; herteken(); } }
  }
  async function inlog(mail, ww) {
    if (!geldigeMail(mail)) return melden('Dit e-mailadres klopt niet helemaal.', true);
    S.mail = mail; melden('Even geduld…');
    try { const sb = await laad(); const { data, error } = await sb.auth.signInWithPassword({ email: mail, password: ww }); if (error) throw error; gelukt(data.user); }
    catch (e) {
      if (/not confirmed/i.test(e?.message || '')) return stuurCode(mail, 'bevestig');
      melden(e?.status === 400 || /invalid/i.test(e?.message || '') ? 'Dit e-mailadres of wachtwoord klopt niet.' : netjes(e), true);
    }
  }
  async function stuurCode(mail, waarom = 'vergeten') {
    if (!geldigeMail(mail)) return melden('Vul eerst je e-mailadres in.', true);
    S.mail = mail; melden('Even geduld…');
    try { const sb = await laad(); const { error } = await sb.auth.signInWithOtp({ email: mail, options: { shouldCreateUser: false } }); if (error) throw error; S.stap = 'code'; S.waarom = waarom; melden(''); }
    catch (e) { melden(/signups not allowed|not found/i.test(e?.message || '') ? 'Er is nog geen account met dit e-mailadres.' : netjes(e), true); }
  }
  async function controleerCode(code) {
    code = code.replace(/\D/g, '');
    if (code.length < 6) return melden('De code heeft 6 cijfers.', true);
    melden('Even geduld…');
    try {
      const sb = await laad();
      let r = await sb.auth.verifyOtp({ email: S.mail, token: code, type: 'email' });
      if (r.error && S.waarom === 'bevestig') r = await sb.auth.verifyOtp({ email: S.mail, token: code, type: 'signup' });
      if (r.error) throw r.error;
      // Wachtwoord vergeten: na de code meteen een nieuw wachtwoord laten kiezen
      gelukt(r.data.user, S.waarom === 'vergeten' ? 'ww' : null);
    } catch (e) { melden('Deze code klopt niet of is verlopen. Vraag een nieuwe aan.', true); }
  }
  async function nieuwWw(ww) {
    if (ww.length < MIN_WW) return melden(`Kies een wachtwoord van minstens ${MIN_WW} tekens.`, true);
    melden('Even geduld…');
    try { const { error } = await S.sb.auth.updateUser({ password: ww }); if (error) throw error; S.stap = 'nieuw'; melden('Je nieuwe wachtwoord is bewaard.'); }
    catch (e) { melden(/different|same/i.test(e?.message || '') ? 'Dit is je huidige wachtwoord. Kies een ander.' : netjes(e), true); }
  }
  async function gelukt(gebruiker, volgende = null) {
    const daarna = S.vraag ? S.daarna : null;
    S.gebruiker = gebruiker; S.stap = volgende || 'nieuw'; S.vraag = false; S.daarna = null; schrijf('vogelapp.ooitAccount', '1');
    melden(volgende === 'ww' ? 'Je bent ingelogd. Kies nu een nieuw wachtwoord.' : 'Gelukt! Je lijst wordt nu bewaard in je account.');
    if (daarna) { S.melding = ''; daarna(); } // Opslaan van de daglijst afmaken waarvoor je inlogde
    await sync(); herteken();
  }
  async function uitloggen() {
    try { await S.sb?.auth.signOut(); } catch (e) {}
    S.gebruiker = null; S.stap = 'inlog'; const m = meta(); m.uid = null; m.pull = null; m.dag = {}; m.profiel = ''; bewaarMeta(m);
    melden('Je bent uitgelogd. Je lijst staat nog op deze telefoon.');
  }
  async function verwijder() {
    melden('Even geduld…');
    try {
      const { error } = await S.sb.rpc('verwijder_mijn_account'); if (error) throw error;
      await uitloggen(); S.verwijder = false; S.stap = 'nieuw'; melden('Je account en alles wat erin stond, is verwijderd. Op deze telefoon staat je lijst nog.');
    } catch (e) { melden('Verwijderen lukte niet. Probeer het later opnieuw.', true); }
  }
  function download() {
    const blob = new Blob([JSON.stringify({ naam: localStorage.getItem(NM) || '', daglijsten: lees(DL, {}), levenslijst: lees(LL, null), afgerond: lees(AF, null), waarnemingPlekken: lees('vogelapp.exportplekken', null) }, null, 2)], { type: 'application/json' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `roekoe-gegevens-${vandaagStr()}.json`;
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }
  function melden(t, fout = false) { S.melding = t; S.fout = fout; herteken(); }
  function herteken() {
    if (!D.alle || !/^#\/(jij|daglijst)/.test(location.hash)) return;
    const y = scrollY; teken(false); scrollTo(0, y);
  }

  // ---------- formulieren ----------
  const regel = () => S.melding ? `<p class="acc-melding${S.fout ? ' fout' : ''}" role="status">${esc(S.melding)}</p>` : '';
  const mailVeld = (auto = 'username') => `<input id="accmail" name="email" type="email" autocomplete="${auto}" inputmode="email" placeholder="E-mailadres" value="${esc(S.mail)}" aria-label="Je e-mailadres" required>`;
  const wwVeld = (nieuw) => `<input id="accww" name="password" type="password" autocomplete="${nieuw ? 'new-password' : 'current-password'}" placeholder="${nieuw ? `Kies een wachtwoord (min. ${MIN_WW} tekens)` : 'Wachtwoord'}" aria-label="Wachtwoord"${nieuw ? ` minlength="${MIN_WW}"` : ''} required>`;
  // Het formulier om in te loggen of een account te maken. Staat op de pagina Instellingen en onder de daglijst bij Opslaan.
  function formulier(kop = true) {
    if (S.stap === 'code') return `${kop ? '<h2 class="pf-h">Vul je code in</h2>' : ''}
      <p>We stuurden een code van 6 cijfers naar <b>${esc(S.mail)}</b>. Zie je niets? Kijk ook bij je spam.</p>
      <form class="acc-form" data-accform="code"><input id="acccode" inputmode="numeric" autocomplete="one-time-code" maxlength="6" placeholder="123456" aria-label="Code uit je mail"><button class="knop-donker">${S.waarom === 'bevestig' ? 'Bevestig' : 'Inloggen'}</button></form>
      ${regel()}<button class="pf-link" data-acc="terug">Terug</button>`;
    if (S.stap === 'inlog') return `${kop ? '<h2 class="pf-h">Inloggen</h2>' : ''}
      <form class="acc-form stapel" data-accform="inlog">${mailVeld()}${wwVeld(false)}<button class="knop-donker">Inloggen</button></form>
      ${regel()}<div class="acc-links"><button class="pf-link" data-acc="vergeten">Wachtwoord vergeten? Log in met een code</button><button class="pf-link" data-acc="nieuw">Nog geen account? Maak er een</button></div>`;
    return `${kop ? '<h2 class="pf-h">Maak een account</h2>' : ''}
      <p>Dan staat je lijst veilig in je account en raak je niets kwijt als je een nieuwe telefoon krijgt.</p>
      <form class="acc-form stapel" data-accform="nieuw">${mailVeld()}${wwVeld(true)}<button class="knop-donker">Account maken</button></form>
      ${regel()}<div class="acc-links"><button class="pf-link" data-acc="inlog">Heb je al een account? Log in</button></div>`;
  }
  // Losse melding bovenaan de Jij-pagina (bijv. net ingelogd of uitgelogd): de rest staat achter het tandwiel
  function blok() { return ''; }

  // ---------- pagina Instellingen: het deel over je account ----------
  function instellingen() {
    if (!S.gebruiker) return `<section class="pf-kaart acc">${formulier()}</section>`;
    const ww = S.stap === 'ww';
    return `<section><h2 class="pf-h">Account</h2><div class="pf-kaart pf-rijen acc">
      <div class="pf-inst"><b>E-mailadres</b><span class="acc-mail">${esc(S.gebruiker.email || '')}</span></div>
      <div class="pf-inst${ww ? ' acc-open' : ''}"><b>Wachtwoord</b>${ww ? '' : '<button class="pf-link" data-acc="ww">Wijzigen</button>'}
        ${ww ? `<form class="acc-form" data-accform="ww"><input type="email" name="email" autocomplete="username" value="${esc(S.gebruiker.email || '')}" hidden><input id="accww" name="password" type="password" autocomplete="new-password" placeholder="Nieuw wachtwoord" aria-label="Nieuw wachtwoord" minlength="${MIN_WW}" required><button class="knop-donker">Bewaar</button></form>` : ''}</div>
      ${S.melding && !S.verwijder ? `<div class="acc-meld">${regel()}</div>` : ''}
    </div><p class="bron">Je lijst staat op deze telefoon én veilig in je account. Op een nieuwe telefoon log je in en staat alles er weer op.</p></section>`;
  }
  // Onderaan de pagina Instellingen: uitloggen en je gegevens
  function beheer() {
    if (!S.gebruiker) return '';
    return `<section><h2 class="pf-h">Je gegevens</h2><div class="pf-kaart pf-rijen">
      <button class="pf-rijknop" data-acc="download"><b>Download je gegevens</b><span>Al je daglijsten en je naam in één bestand</span></button>
      <button class="pf-rijknop" data-acc="uit"><b>Uitloggen</b><span>Je lijst blijft op deze telefoon staan</span></button>
      ${S.verwijder ? `<div class="acc-zeker"><p>Weet je het zeker? Je account en alle daglijsten in je account worden voorgoed verwijderd. Op deze telefoon blijft je lijst staan.</p>
        <div class="acc-knoppen"><button class="knop-wit-rand klein" data-acc="nee">Annuleer</button><button class="acc-rood" data-acc="ja">Verwijder alles</button></div>${regel()}</div>`
        : `<button class="pf-rijknop rood" data-acc="verwijder"><b>Account verwijderen</b><span>Alles in je account wordt voorgoed gewist</span></button>`}
    </div></section>`;
  }
  // Daglijst opslaan kan alleen met een account (Jidde 18 dec 23:59). Tellen kan altijd; Opslaan zonder account opent dit blok.
  // Na inloggen of account maken wordt de daglijst meteen opgeslagen.
  function vraagBijOpslaan() {
    if (S.gebruiker || !S.vraag) return '';
    return `<section class="acc acc-vraag" id="accvraag">
      <h2 class="pf-h">Maak een account om je daglijst op te slaan</h2>
      ${formulier(false)}
      <p class="acc-klein">Je tellingen blijven intussen gewoon op deze telefoon staan.</p>
      <button class="pf-link grijs" data-acc="later">Annuleer</button></section>`;
  }

  document.addEventListener('submit', e => {
    const f = e.target.closest('[data-accform]'); if (!f) return; e.preventDefault();
    const mail = ($('#accmail')?.value || '').trim().toLowerCase(), ww = $('#accww')?.value || '';
    const soort = f.dataset.accform;
    if (soort === 'nieuw') maak(mail, ww);
    else if (soort === 'inlog') inlog(mail, ww);
    else if (soort === 'ww') nieuwWw(ww);
    else controleerCode($('#acccode')?.value || '');
  });
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-acc]'); if (!b) return;
    const a = b.dataset.acc, mail = ($('#accmail')?.value || S.mail || '').trim().toLowerCase();
    if (a === 'nieuw' || a === 'inlog') { S.mail = mail; S.stap = a; melden(''); }
    else if (a === 'vergeten') stuurCode(mail, 'vergeten');
    else if (a === 'terug') { S.stap = S.waarom === 'bevestig' ? 'nieuw' : 'inlog'; melden(''); }
    else if (a === 'ww') { S.stap = 'ww'; melden(''); const i = $('#accww'); if (i) i.focus(); }
    else if (a === 'later') { S.vraag = false; S.daarna = null; melden(''); }
    else if (a === 'uit') uitloggen();
    else if (a === 'download') download();
    else if (a === 'verwijder') { S.verwijder = true; melden(''); }
    else if (a === 'nee') { S.verwijder = false; melden(''); }
    else if (a === 'ja') verwijder();
  });

  // Daglijst opgeslagen zonder account: vraag erom (één keer per keer opslaan)
  function naOpslaan(daarna) { if (S.gebruiker) return; S.vraag = true; S.daarna = daarna || null; S.stap = S.stap === 'code' ? 'code' : (localStorage.getItem('vogelapp.ooitAccount') ? 'inlog' : 'nieuw'); S.melding = ''; herteken(); setTimeout(() => $('#accvraag')?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 50); }

  return { blok, instellingen, beheer, vraagBijOpslaan, naOpslaan, ingelogd: () => !!S.gebruiker || !!localStorage.getItem('vogelapp.auth'), bewaarNaam: () => {}, aan: true, sync };
})();
