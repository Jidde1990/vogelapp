// Herken op foto (opdracht Jidde 17 dec: alle drie de herkenningen klaar vóór de testgroep).
// - Kies of maak een foto via de tegel "Op foto"; de app toont de foto en daaronder de beste soorten.
// - Eerst zet je een kader om de vogel (verslepen, groter/kleiner via de hoeken); pas als je op "Herken deze vogel"
//   tikt, rekent de app (Jidde 18 dec). De uitsneden worden rond het kader gemaakt: bij een kleine vogel in een grote
//   foto ging de herkenning in de test van 18% naar ~70% goed (claude/foto/test/kader-test.md).
// - Model: WingCLIP-0.3 (John Lian, CC BY-NC 4.0, niet commercieel), ~40 MB, eenmalig downloaden en bewaren in IndexedDB
//   (zelfde opslag als geluid; de rekenmotor wordt gedeeld). Test 17 dec op 1.038 iNaturalist-foto's uit NL:
//   82% meteen goed, 92% in de top 3 (claude/foto/test/). Instellingen hieronder komen uit die test.
// - De foto blijft op de telefoon en wordt niet bewaard.
'use strict';

const Foto = (() => {
  const WASM = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.31.1/dist/ort-wasm-simd-threaded.wasm';
  const RUIMTE = [1.0, 1.3, 1.65]; // uitsneden rond het kader: precies, iets ruimer, nog ruimer (test 18 dec)
  const MIN = 44; // kleinste kader in schermpixels
  const MEAN = [0.48145466, 0.4578275, 0.40821073], STD = [0.26862954, 0.26130258, 0.27577711];
  const st = { knoop: null, info: null, klaar: false, bezig: null, voortgang: 0, fout: '', w: null, img: null, url: '', kader: null, veranderd: false, uitslag: null, rekent: false, geenModel: false };
  const esc2 = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

  // ---------- bewaren (zelfde IndexedDB als geluid, zodat de rekenmotor maar één keer binnenkomt) ----------
  const db = () => new Promise((ok, nee) => { const r = indexedDB.open('vogelapp-geluid', 1); r.onupgradeneeded = () => r.result.createObjectStore('bestanden'); r.onsuccess = () => ok(r.result); r.onerror = () => nee(r.error); r.onblocked = () => nee(new Error('db geblokkeerd')); });
  const lees = k => db().then(d => new Promise(ok => { const q = d.transaction('bestanden').objectStore('bestanden').get(k); q.onsuccess = () => ok(q.result ?? null); q.onerror = () => ok(null); })).catch(() => null);
  const zet = (k, v) => db().then(d => new Promise((ok, nee) => { const t = d.transaction('bestanden', 'readwrite'); t.objectStore('bestanden').put(v, k); t.oncomplete = ok; t.onerror = t.onabort = () => nee(t.error || new Error('afgebroken')); }));
  const log = t => { try { const l = JSON.parse(localStorage.getItem('vogelapp.fotolog') || '[]'); l.push(new Date().toISOString().slice(5, 19) + ' ' + t); localStorage.setItem('vogelapp.fotolog', JSON.stringify(l.slice(-20))); } catch (e) {} };
  const alsBuffer = async v => !v ? null : v instanceof Blob ? v.arrayBuffer() : v;
  async function bewaar(k, buf, url) {
    await zet(k, new Blob([buf])); await zet(k + 'url', url);
    const terug = await lees(k);
    if (!terug || (terug.size ?? terug.byteLength) !== buf.byteLength) throw new Error('bewaren ' + k + ' mislukt');
  }
  async function info() {
    if (!st.info) {
      const I = await fetch('data/foto.json').then(r => r.json());
      const q = Uint8Array.from(atob(I.vectoren), c => c.charCodeAt(0)), v = new Int8Array(q.buffer);
      I.M = new Float32Array(v.length); for (let i = 0; i < v.length; i++) I.M[i] = v[i] * I.schaal[(i / 768) | 0];
      st.info = I;
    }
    return st.info;
  }
  // Kleden (mannetje/vrouwtje) per soort: klein bestand, pas geladen bij de eerste uitslag (Jidde 18 dec).
  async function kleden() {
    if (!st.kleden) st.kleden = fetch('data/foto-kleden.json').then(r => r.json()).then(K => {
      const q = Uint8Array.from(atob(K.vectoren), c => c.charCodeAt(0)), v = new Int8Array(q.buffer);
      K.M = new Float32Array(v.length); for (let i = 0; i < v.length; i++) K.M[i] = v[i] * K.schaal[(i / 768) | 0];
      return K;
    }).catch(() => null);
    return st.kleden;
  }
  // Welk kleed past het best bij de foto? Alleen als het duidelijk is (verschil >= drempel), anders null.
  function kleed(naam) {
    const K = st.K, e = st.e; if (!K || !e) return null;
    const L = K.soorten[soortSlug(naam)]; if (!L || L.length < 2) return null;
    const sc = L.map(k => { let c = 0; for (let i = 0; i < 768; i++) c += K.M[k.r * 768 + i] * e[i]; return [c, k]; }).sort((a, b) => b[0] - a[0]);
    return sc[0][0] - sc[1][0] >= K.drempel ? sc[0][1] : null;
  }
  const wie = l => /^Mannetje/.test(l) ? 'het mannetje' : /^Vrouwtje/.test(l) ? 'het vrouwtje' : '';
  async function haal(url, deel, totaal) {
    const r = await fetch(url); if (!r.ok) throw new Error('download ' + r.status);
    const n = +r.headers.get('Content-Length') || 0, rd = r.body.getReader(), stukken = []; let k = 0;
    for (;;) { const { done, value } = await rd.read(); if (done) break; stukken.push(value); k += value.length; st.voortgang = deel + (n ? k / n : 0) * totaal; toonVoortgang(); }
    const b = new Uint8Array(k); let o = 0; for (const s of stukken) { b.set(s, o); o += s.length; }
    return b.buffer;
  }
  async function laad(download) {
    if (st.klaar) return true;
    if (st.bezig) return st.bezig;
    st.bezig = (async () => {
      const I = await info();
      let model = (await lees('fotomodelurl')) === I.model ? await alsBuffer(await lees('fotomodel')) : null;
      let data = (await lees('fotodataurl')) === I.data ? await alsBuffer(await lees('fotodata')) : null;
      let wasm = (await lees('wasmurl')) === WASM ? await alsBuffer(await lees('wasm')) : null;
      if (model && model.byteLength !== I.modelGrootte) model = null;
      if (data && data.byteLength !== I.dataGrootte) data = null;
      if (!model || !data || !wasm) {
        if (!download) return false;
        st.fout = ''; st.voortgang = 0; teken();
        try { if (navigator.storage && navigator.storage.persist) await navigator.storage.persist(); } catch (e) {}
        // verdeling van de voortgangsbalk naar grootte: rekenmotor ~12 MB, model 14 MB, gewichten 25 MB
        if (!wasm) { wasm = await haal(WASM, 0, 0.23); await bewaar('wasm', wasm, WASM).catch(e => { log(e.message); st.nietBewaard = true; }); }
        if (!model) { model = await haal(I.model, 0.23, 0.28); if (model.byteLength !== I.modelGrootte) throw new Error('model niet heel binnen'); await bewaar('fotomodel', model, I.model).catch(e => { log(e.message); st.nietBewaard = true; }); }
        if (!data) { data = await haal(I.data, 0.51, 0.49); if (data.byteLength !== I.dataGrootte) throw new Error('model niet heel binnen'); await bewaar('fotodata', data, I.data).catch(e => { log(e.message); st.nietBewaard = true; }); }
        log(st.nietBewaard ? 'niet bewaard' : 'bewaard');
      }
      st.w = new Worker('lib/foto-worker.js', { type: 'module' });
      st.w.onmessage = bericht;
      await new Promise((ok, nee) => { st.wacht = { ok, nee }; st.w.postMessage({ type: 'start', model, data, wasm, dataNaam: I.dataNaam }, [model, data, wasm]); });
      st.klaar = true; return true;
    })().catch(e => { log('fout ' + (e && e.message || e)); st.fout = /bewaren/.test(e && e.message) ? 'Het model kon niet op je telefoon bewaard worden. Er is misschien te weinig opslagruimte.' : 'Downloaden lukte niet. Controleer je internet en probeer het opnieuw.'; console.warn(e); return false; })
      .finally(() => { st.bezig = null; teken(); });
    return st.bezig;
  }

  // ---------- herkennen ----------
  // Drie vierkante uitsneden rond het kader (precies, ruimer, nog ruimer), elk naar 224x224, genormaliseerd zoals CLIP.
  function uitsneden() {
    const img = st.img, w = img.naturalWidth, h = img.naturalHeight, kort = Math.min(w, h), [kx, ky, kb, kh] = st.kader;
    const px = (kx + kb / 2) * w, py = (ky + kh / 2) * h, m = Math.max(kb * w, kh * h);
    const cv = document.createElement('canvas'); cv.width = cv.height = 224;
    const c = cv.getContext('2d', { willReadFrequently: true }); c.imageSmoothingEnabled = true; c.imageSmoothingQuality = 'high';
    const uit = new Float32Array(RUIMTE.length * 3 * 224 * 224), vlak = 224 * 224;
    RUIMTE.forEach((r, k) => {
      const s = Math.min(kort, m * r), x = Math.max(0, Math.min(w - s, px - s / 2)), y = Math.max(0, Math.min(h - s, py - s / 2));
      c.clearRect(0, 0, 224, 224); c.drawImage(img, x, y, s, s, 0, 0, 224, 224);
      const d = c.getImageData(0, 0, 224, 224).data, o = k * 3 * vlak;
      for (let i = 0; i < vlak; i++) for (let ch = 0; ch < 3; ch++) uit[o + ch * vlak + i] = (d[i * 4 + ch] / 255 - MEAN[ch]) / STD[ch];
    });
    return uit;
  }
  function herken() {
    if (!st.klaar || !st.img || st.rekent) return;
    st.rekent = true; st.uitslag = null; st.veranderd = false; teken();
    const b = uitsneden();
    st.w.postMessage({ type: 'reken', beeld: b, n: RUIMTE.length }, [b.buffer]);
  }
  function bericht(ev) {
    const m = ev.data;
    if (m.type === 'klaar') { st.wacht && st.wacht.ok(); return; }
    if (m.type === 'fout') { st.rekent = false; if (st.wacht && !st.klaar) st.wacht.nee(new Error(m.tekst)); st.fout = 'Herkennen lukte niet. Probeer een andere foto.'; log(m.tekst); teken(); return; }
    if (m.type !== 'uitslag') return;
    st.rekent = false; st.ms = m.ms;
    const I = st.info, v = m.v, e = new Float32Array(768);
    for (let k = 0; k < RUIMTE.length; k++) { let n = 0; for (let i = 0; i < 768; i++) n += v[k * 768 + i] ** 2; n = Math.sqrt(n); for (let i = 0; i < 768; i++) e[i] += v[k * 768 + i] / n; }
    let n = 0; for (let i = 0; i < 768; i++) n += e[i] ** 2; n = Math.sqrt(n); for (let i = 0; i < 768; i++) e[i] /= n;
    // vogel of geen vogel (lijn van WingCLIP zelf)
    let l = I.vogel.bias; for (let i = 0; i < 768; i++) l += I.vogel.coef[i] * e[i];
    const pv = 1 / (1 + Math.exp(-(I.vogel.a * l + I.vogel.b)));
    // score = gelijkenis x 100 + voorkeur voor soorten die deze maand vaker gezien worden (test: +3%)
    const kans = (D.kansNL && D.kansNL.kans) || {}, z = I.namen.map((naam, j) => {
      let c = 0; for (let i = 0; i < 768; i++) c += I.M[j * 768 + i] * e[i];
      return 100 * c + 2 * Math.log(Math.min(1, ((kans[naam] || 0) + 0.3) / 1.3));
    });
    const mx = Math.max(...z), ex = z.map(x => Math.exp(x - mx)), som = ex.reduce((a, b) => a + b, 0);
    st.e = e;
    st.uitslag = { vogel: pv >= I.vogel.drempel, lijst: I.namen.map((naam, j) => ({ naam, p: ex[j] / som })).sort((a, b) => b.p - a.p).slice(0, 3) };
    if (!st.K) kleden().then(K => { if (K) { st.K = K; if (st.uitslag) teken(); } });
    teken();
    const u = st.knoop && st.knoop.querySelector('#ft-midden'); if (u && u.scrollIntoView) u.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  // ---------- scherm ----------
  const WOORD = p => p >= 0.8 ? 'zeker' : p >= 0.5 ? 'waarschijnlijk' : 'misschien';
  // Korte herkentekst bij de uitslag (Jidde 18 dec): de kenmerken van de soortpagina ("Zo herken je hem"),
  // en bij "Lijkt ook op" het verschil met de beste soort, als de soortpagina dat geeft.
  const lijst = a => a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' en ' + a[a.length - 1];
  function herkenTekst(naam, beste, kl) {
    const p = (D.soorten || {})[soortSlug(naam)];
    const kt = kl && wie(kl.label) ? kl.tip.charAt(0).toLowerCase() + kl.tip.slice(1) : '';
    if (!beste) {
      const b = (D.soorten || {})[soortSlug(st.uitslag.lijst[0].naam)], l = b && (b.lijkt_op || []).find(x => x.naam === naam);
      if (l) return esc2(l.tekst);
      if (kt) return `Zo herken je ${wie(kl.label)}: ${esc2(kt)}`;
      const k = p && p.kenmerken && p.kenmerken.labels;
      return k && k.length ? 'Zo herken je hem: ' + esc2(lijst(k.map(x => x.tekst))) + '.' : '';
    }
    if (kt) return `<b>Zo herken je ${wie(kl.label)}:</b> ${esc2(kt)}`;
    const k = p && p.kenmerken && p.kenmerken.labels;
    return k && k.length ? `<b>Zo herken je hem:</b> ${esc2(lijst(k.map(x => x.tekst)))}.` : '';
  }
  function rij(r, eerste) {
    const naam = r.naam, slug = soortSlug(naam), g = aantal(naam), kl = kleed(naam), ht = herkenTekst(naam, eerste, kl);
    const a = (D.alle || {})[naam] || {}, h = (D.soorten || {})[slug]?.hero || {};
    const foto = kl ? kl.img : a.foto || h.foto, pos = kl ? kl.pos : a.foto ? a.pos : h.pos;
    const n = r.p >= 0.8 ? 3 : r.p >= 0.5 ? 2 : 1;
    return `<li class="gl-rij${eerste ? ' ft-eerste' : ''}" data-naam="${esc2(naam)}">
      <a class="gl-link" href="#/soort/${slug}?n=${encodeURIComponent(naam)}&van=herken">${duim({ naam, foto, pos }, 'gl-foto')}<span class="gl-nm"><b>${esc2(naam)}</b>${eerste ? `<small class="${n === 3 ? 'z' : ''}">${WOORD(r.p)}${g ? ` · <em>${g} gezien</em>` : ''}</small><span class="gl-zeker n${n}"><i style="width:${Math.round(Math.max(0.12, r.p) * 100)}%"></i></span>` : g ? `<small><em>${g} gezien</em></small>` : ''}${ht ? `<span class="ft-herkent">${ht}</span>` : ''}</span></a>
      <button class="gl-plus" data-dl="plus" data-naam="${esc2(naam)}" aria-label="${esc2(naam)} tellen in je daglijst">+</button></li>`;
  }
  function uitslag() {
    const u = st.uitslag; if (!u) return '';
    const [een, ...rest] = u.lijst, overig = rest.filter(r => r.p >= 0.05);
    const twijfel = een.p < 0.5;
    return (!u.vogel ? `<p class="ft-melding">Ik zie niet goed een vogel op deze foto. Zet het kader om de vogel of kies een andere foto.</p>` : twijfel ? `<p class="ft-melding">Ik weet het niet zeker. Zet het kader strak om de vogel, of probeer een scherpere foto.</p>` : '')
      + `<ul class="gl-lijst">${rij(een, true)}</ul>`
      + (overig.length ? `<h3 class="ft-sec">Lijkt ook op</h3><ul class="gl-lijst">${overig.map(r => rij(r, false)).join('')}</ul>` : '');
  }
  function toonVoortgang() { const b = document.getElementById('ft-vg'); if (b) b.style.width = Math.round(st.voortgang * 100) + '%'; const t = document.getElementById('ft-vgt'); if (t) t.textContent = Math.round(st.voortgang * 100) + '%'; }
  const kiesKnop = (tekst, cls) => `<label class="${cls}"><input type="file" accept="image/*" data-ft="kies" hidden>${tekst}</label>`;
  function teken() {
    const k = st.knoop; if (!k) return;
    const fb = k.querySelector('#ft-beeld');
    if (st.url && fb.dataset.url !== st.url) { fb.dataset.url = st.url; fb.innerHTML = `<div class="ft-vlak"><img src="${st.url}" alt="Jouw foto"><div class="ft-donker" hidden><span></span></div><div class="ft-kader" data-sleep="midden" hidden><i data-sleep="lb"></i><i data-sleep="rb"></i><i data-sleep="lo"></i><i data-sleep="ro"></i></div></div>`; }
    zetKader();
    k.querySelector('#ft-tip').hidden = !st.img;
    const hk = k.querySelector('#ft-herken'), magHerkennen = st.img && st.klaar && !st.rekent && (!st.uitslag || st.veranderd);
    hk.hidden = !magHerkennen; hk.textContent = st.uitslag ? 'Opnieuw herkennen' : 'Herken deze vogel';
    const m = k.querySelector('#ft-midden');
    m.innerHTML = st.bezig && !st.klaar && (st.voortgang > 0 || st.bezigDl)
      ? `<div class="gl-dl"><b>Fotoherkenning downloaden</b><div class="gl-balk"><i id="ft-vg" style="width:${Math.round(st.voortgang * 100)}%"></i></div><small id="ft-vgt">${Math.round(st.voortgang * 100)}%</small></div>`
      : !st.klaar && st.geenModel
        ? `<div class="gl-dl"><b>Eenmalig downloaden</b><p>Voor herkenning op foto heeft de app een herkenningsmodel nodig van ongeveer 40&nbsp;MB${'' /* rekenmotor gedeeld met geluid */}. Doe dit liefst via wifi. Daarna werkt het ook zonder internet.</p><button class="gl-knop" data-ft="download">Downloaden</button></div>`
        : st.rekent || (st.bezig && !st.uitslag) ? `<p class="gl-leeg">Even kijken…</p>` : uitslag();
    k.querySelector('#ft-onder').innerHTML = kiesKnop(st.img ? 'Andere foto' : 'Kies of maak een foto', 'gl-knop' + (st.img ? ' ft-licht' : ''));
    const f = st.fout || (st.nietBewaard ? 'Het model werkt nu, maar kon niet op je telefoon bewaard worden. Volgende keer moet je het opnieuw downloaden.' : '');
    k.querySelector('#ft-fout').textContent = f; k.querySelector('#ft-fout').hidden = !f;
  }
  // ---------- kader om de vogel ----------
  function zetKader() {
    const kd = st.knoop && st.knoop.querySelector('.ft-kader'); if (!kd) return;
    const dk = st.knoop.querySelector('.ft-donker');
    kd.hidden = dk.hidden = !st.img || !st.kader; if (kd.hidden) return;
    const [x, y, b, h] = st.kader;
    for (const el of [kd, dk.firstChild]) { el.style.left = x * 100 + '%'; el.style.top = y * 100 + '%'; el.style.width = b * 100 + '%'; el.style.height = h * 100 + '%'; }
  }
  let sleep = null;
  document.addEventListener('pointerdown', e => {
    const d = e.target.closest('.ft-kader [data-sleep], .ft-kader'); if (!d || !st.kader || st.rekent) return;
    const vlak = d.closest('.ft-vlak').getBoundingClientRect();
    sleep = { soort: d.dataset.sleep, x: e.clientX, y: e.clientY, start: st.kader.slice(), B: vlak.width, H: vlak.height, id: e.pointerId };
    try { d.setPointerCapture(e.pointerId); } catch (_) {}
    d.closest('.ft-vlak').classList.add('sleept'); e.preventDefault();
  });
  document.addEventListener('pointermove', e => {
    if (!sleep || e.pointerId !== sleep.id) return;
    const dx = (e.clientX - sleep.x) / sleep.B, dy = (e.clientY - sleep.y) / sleep.H, mb = MIN / sleep.B, mh = MIN / sleep.H;
    let [x, y, b, h] = sleep.start, r = x + b, o = y + h;
    if (sleep.soort === 'midden') { x = Math.max(0, Math.min(1 - b, x + dx)); y = Math.max(0, Math.min(1 - h, y + dy)); r = x + b; o = y + h; }
    else {
      if (sleep.soort[0] === 'l') x = Math.max(0, Math.min(r - mb, x + dx)); else r = Math.min(1, Math.max(x + mb, r + dx));
      if (sleep.soort[1] === 'b') y = Math.max(0, Math.min(o - mh, y + dy)); else o = Math.min(1, Math.max(y + mh, o + dy));
    }
    st.kader = [x, y, r - x, o - y]; zetKader(); e.preventDefault();
  });
  const los = e => {
    if (!sleep || e.pointerId !== sleep.id) return;
    sleep = null; const v = st.knoop && st.knoop.querySelector('.ft-vlak'); if (v) v.classList.remove('sleept');
    if (st.uitslag) { st.veranderd = true; teken(); }
  };
  document.addEventListener('pointerup', los); document.addEventListener('pointercancel', los);

  function maakKnoop() {
    const k = document.createElement('div'); k.className = 'gl ft';
    k.innerHTML = `<div class="gl-kop"><button class="hk-rond" data-ft="terug" aria-label="Terug">${ICON.terug}</button><h1>Op foto</h1><span class="gl-proef">Proefversie</span></div>
      <p class="ft-tip" id="ft-tip" hidden>Zet het kader om de vogel.</p>
      <div class="ft-beeld" id="ft-beeld"></div>
      <button class="gl-knop ft-herken" id="ft-herken" data-ft="herken" hidden>Herken deze vogel</button>
      <p class="gl-fout" id="ft-fout" hidden></p>
      <div id="ft-midden"></div>
      <div id="ft-onder"></div>
      <p class="gl-bron">Herkenning met WingCLIP van John Lian (CC BY-NC 4.0), getraind op foto's van iNaturalist. Je foto blijft op je telefoon en wordt niet bewaard.</p>`;
    return k;
  }
  function scherm() { return '<div id="ft-plek"></div>'; }
  function na() {
    if (!st.knoop) st.knoop = maakKnoop();
    const plek = document.getElementById('ft-plek'); if (plek) plek.replaceWith(st.knoop);
    teken();
  }
  // Nieuwe foto gekozen (vanaf de tegel in Herken of met "Andere foto").
  function open(bestand) {
    if (!bestand) return;
    if (st.url) URL.revokeObjectURL(st.url);
    st.url = URL.createObjectURL(bestand); st.uitslag = null; st.fout = ''; st.veranderd = false;
    const img = new Image();
    img.onload = () => {
      // beginkader: vierkant van 60% van de korte kant, in het midden
      const w = img.naturalWidth, h = img.naturalHeight, z = 0.6 * Math.min(w, h);
      st.kader = [(w - z) / 2 / w, (h - z) / 2 / h, z / w, z / h];
      st.img = img; teken(); if (!st.klaar) laad(false).then(ok => { st.geenModel = !ok; teken(); });
    };
    img.onerror = () => { st.img = null; st.fout = 'Deze foto kan de app niet openen. Kies een andere foto.'; teken(); };
    img.src = st.url; st.img = null; teken();
  }

  document.addEventListener('change', e => { const i = e.target.closest('[data-ft="kies"]'); if (!i || !i.files || !i.files[0]) return; const f = i.files[0]; i.value = ''; if (!document.getElementById('ft-beeld')) Herken.naarFoto(); open(f); });
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-ft]'); if (!b) return;
    const a = b.dataset.ft;
    if (a === 'download') { st.bezigDl = true; st.geenModel = false; laad(true).then(ok => { st.bezigDl = false; st.geenModel = !ok; teken(); }); }
    else if (a === 'herken') herken();
    else if (a === 'terug') Herken.naarStart();
  });

  return { scherm, na, open, stand: () => ({ klaar: st.klaar, uitslag: st.uitslag, ms: st.ms, kader: st.kader }) };
})();
