// Account: inloggen met een code per e-mail en je daglijsten, Waarneming-lijst en naam bewaren in Supabase (EU).
// Staat UIT zolang lib/account-config.js leeg is: dan doet dit bestand niets en werkt de app alleen op de telefoon.
// De telefoon blijft leidend (localStorage). Na elke wijziging gaat die dag naar je account; bij openen komt nieuwer werk terug.
// Database: profielen (naam, levenslijst) en daglijsten (één rij per dag). Opzet: claude/accounts/schema.sql in de projectbestanden.
const Account = (() => {
  const C = window.VOGELAPP_ACCOUNT || {};
  const AAN = !!(C.url && C.sleutel);
  const META = 'vogelapp.sync', AF = 'vogelapp.afgerond', DL = 'vogelapp.daglijsten', LL = 'vogelapp.levenslijst', NM = 'vogelapp.naam';
  const S = { sb: null, gebruiker: null, stap: 'mail', mail: '', melding: '', fout: false, bezig: false, laden: null, verwijder: false, wacht: null, nogEens: false };
  const leeg = () => ({ blok: () => '', instellingen: () => '', ingelogd: () => false, bewaarNaam: () => {}, aan: false });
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
  const geldigeMail = m => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(m);
  async function stuurCode(mail) {
    if (!geldigeMail(mail)) return melden('Dit e-mailadres klopt niet helemaal.', true);
    S.mail = mail; melden('Even geduld…');
    try { const sb = await laad(); const { error } = await sb.auth.signInWithOtp({ email: mail, options: { shouldCreateUser: true } }); if (error) throw error; S.stap = 'code'; melden(''); }
    catch (e) { melden(e?.status === 429 ? 'Er zijn net te veel codes verstuurd. Probeer het over een paar minuten opnieuw.' : 'Versturen lukte niet. Heb je internet?', true); }
  }
  async function controleerCode(code) {
    code = code.replace(/\D/g, '');
    if (code.length < 6) return melden('De code heeft minstens 6 cijfers.', true);
    melden('Even geduld…');
    try {
      const sb = await laad(); const { data, error } = await sb.auth.verifyOtp({ email: S.mail, token: code, type: 'email' }); if (error) throw error;
      S.gebruiker = data.user; S.stap = 'mail'; melden('Ingelogd. Je lijst wordt nu bewaard in je account.');
      await sync(); herteken();
    } catch (e) { melden('Deze code klopt niet of is verlopen. Vraag een nieuwe aan.', true); }
  }
  async function uitloggen() {
    try { await S.sb?.auth.signOut(); } catch (e) {}
    S.gebruiker = null; const m = meta(); m.uid = null; m.pull = null; m.dag = {}; m.profiel = ''; bewaarMeta(m);
    melden('Uitgelogd. Je lijst staat nog op deze telefoon.');
  }
  async function verwijder() {
    melden('Even geduld…');
    try {
      const { error } = await S.sb.rpc('verwijder_mijn_account'); if (error) throw error;
      await uitloggen(); S.verwijder = false; melden('Je account en alles wat erin stond, is verwijderd. Op deze telefoon staat je lijst nog.');
    } catch (e) { melden('Verwijderen lukte niet. Probeer het later opnieuw.', true); }
  }
  function download() {
    const blob = new Blob([JSON.stringify({ naam: localStorage.getItem(NM) || '', daglijsten: lees(DL, {}), levenslijst: lees(LL, null), afgerond: lees(AF, null), waarnemingPlekken: lees('vogelapp.exportplekken', null) }, null, 2)], { type: 'application/json' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `vogelapp-gegevens-${vandaagStr()}.json`;
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }
  function melden(t, fout = false) { S.melding = t; S.fout = fout; herteken(); }
  function herteken() { if (D.alle && location.hash.startsWith('#/jij')) { const y = scrollY; teken(false); scrollTo(0, y); } }

  // ---------- op de Jij-pagina ----------
  const regel = () => S.melding ? `<p class="acc-melding${S.fout ? ' fout' : ''}" role="status">${esc(S.melding)}</p>` : '';
  function blok() {
    if (S.gebruiker) return S.melding && !S.verwijder ? `<section class="pf-kaart acc">${regel()}</section>` : '';
    if (S.stap === 'code') return `<section class="pf-kaart acc">
      <h2 class="pf-h">Vul je code in</h2>
      <p>We stuurden een code naar <b>${esc(S.mail)}</b>. Zie je niets? Kijk ook bij je spam.</p>
      <form data-accform="code"><input id="acccode" inputmode="numeric" autocomplete="one-time-code" maxlength="10" placeholder="123456" aria-label="Code uit je mail"><button class="knop-donker">Inloggen</button></form>
      ${regel()}<button class="pf-link" data-acc="opnieuw">Ander e-mailadres of nieuwe code</button></section>`;
    return `<section class="pf-kaart acc">
      <h2 class="pf-h">Bewaar je lijst</h2>
      <p>Log in met je e-mailadres. Dan raak je niets kwijt als je een nieuwe telefoon krijgt. Je hebt geen wachtwoord nodig.</p>
      <form data-accform="mail"><input id="accmail" type="email" autocomplete="email" inputmode="email" placeholder="jij@voorbeeld.nl" value="${esc(S.mail)}" aria-label="Je e-mailadres"><button class="knop-donker">Stuur code</button></form>
      ${regel()}</section>`;
  }
  function instellingen() {
    if (!S.gebruiker) return '';
    return `<div class="pf-inst"><b>Account</b><span class="acc-mail">${esc(S.gebruiker.email || '')}</span></div>
      <div class="pf-inst acc-knoppen"><button class="pf-link" data-acc="download">Download je gegevens</button><button class="pf-link" data-acc="uit">Uitloggen</button></div>
      ${S.verwijder ? `<div class="acc-zeker"><p>Weet je het zeker? Je account en alle daglijsten in je account worden voorgoed verwijderd.</p>
        <div class="acc-knoppen"><button class="knop-wit-rand klein" data-acc="nee">Annuleer</button><button class="acc-rood" data-acc="ja">Verwijder alles</button></div>${regel()}</div>`
        : `<div class="pf-inst"><button class="pf-link rood" data-acc="verwijder">Account verwijderen</button></div>`}`;
  }

  document.addEventListener('submit', e => {
    const f = e.target.closest('[data-accform]'); if (!f) return; e.preventDefault();
    if (f.dataset.accform === 'mail') stuurCode(($('#accmail')?.value || '').trim().toLowerCase());
    else controleerCode($('#acccode')?.value || '');
  });
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-acc]'); if (!b) return;
    const a = b.dataset.acc;
    if (a === 'opnieuw') { S.stap = 'mail'; melden(''); }
    else if (a === 'uit') uitloggen();
    else if (a === 'download') download();
    else if (a === 'verwijder') { S.verwijder = true; melden(''); }
    else if (a === 'nee') { S.verwijder = false; melden(''); }
    else if (a === 'ja') verwijder();
  });

  return { blok, instellingen, ingelogd: () => !!S.gebruiker, bewaarNaam: () => {}, aan: true, sync };
})();
