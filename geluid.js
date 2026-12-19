// Herken op geluid (ontwerp akkoord Jidde 16 dec 2026, voorbeeld claude/geluid/preview/).
// - Doorlopend geluidsdiagram; herkende vogels verschijnen als balkje met naam op het moment dat ze te horen zijn.
// - Lijst groeit tijdens het luisteren: foto (oranje bolletje = nieuw voor jou), naam, zeker / waarschijnlijk / misschien.
//   Plus = tellen in de daglijst (zelfde menu als elders), tik op naam of foto = soortpagina. Opnames worden niet bewaard.
// - Herkenning: Perch 2.0 (Google, Apache 2.0) in lib/geluid-worker.js. Regels uit de test van 13 dec (claude/geluid/):
//   tonen vanaf kans 0,2; een soort die deze maand in minder dan 1% van de lijsten staat pas vanaf 0,6;
//   zeker = ooit 0,8 of minstens 2 keer duidelijk (0,5) gehoord met 4 s ertussen; waarschijnlijk = ooit 0,4; anders misschien.
// - Model en rekenmotor (~85 MB) eenmalig downloaden en bewaren in IndexedDB (de service worker ruimt die niet op).
'use strict';

const Geluid = (() => {
  const WASM = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.31.1/dist/ort-wasm-simd-threaded.wasm';
  const VENSTER = 160000, SR = 32000, ZICHT = 7; // 5 s per berekening, 32 kHz; diagram toont de laatste 7 s
  const st = { knoop: null, info: null, klaar: false, bezig: null, voortgang: 0, fout: '', aan: false, w: null, ctx: null, stroom: null,
    ring: new Float32Array(VENSTER), hist: [], schrijf: 0, gevuld: 0, t0: 0, rekent: false, laatsteRun: 0, soorten: new Map(), volgorde: [], slot: null, raf: 0 };
  const esc2 = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const nu = () => (performance.now() - st.t0) / 1000;

  // ---------- bewaren (IndexedDB) ----------
  // Bewaard als Blob (Safari bewaart grote Blobs als los bestand; een ArrayBuffer van 71 MB lukte daar niet betrouwbaar).
  const db = () => new Promise((ok, nee) => { const r = indexedDB.open('vogelapp-geluid', 1); r.onupgradeneeded = () => r.result.createObjectStore('bestanden'); r.onsuccess = () => ok(r.result); r.onerror = () => nee(r.error); r.onblocked = () => nee(new Error('db geblokkeerd')); });
  const lees = k => db().then(d => new Promise(ok => { const q = d.transaction('bestanden').objectStore('bestanden').get(k); q.onsuccess = () => ok(q.result ?? null); q.onerror = () => { log('lees ' + k + ': ' + q.error); ok(null); }; })).catch(e => { log('db ' + e); return null; });
  const zet = (k, v) => db().then(d => new Promise((ok, nee) => { const t = d.transaction('bestanden', 'readwrite'); t.objectStore('bestanden').put(v, k); t.oncomplete = ok; t.onerror = t.onabort = () => nee(t.error || new Error('afgebroken')); }));
  // Kort logboek in localStorage, zodat we bij een proef op de telefoon kunnen zien wat er misging (geen persoonsgegevens).
  const log = t => { try { const l = JSON.parse(localStorage.getItem('vogelapp.geluidlog') || '[]'); l.push(new Date().toISOString().slice(5, 19) + ' ' + t); localStorage.setItem('vogelapp.geluidlog', JSON.stringify(l.slice(-20))); } catch (e) {} };
  const alsBuffer = async v => !v ? null : v instanceof Blob ? v.arrayBuffer() : v;
  async function bewaar(k, buf, url) {
    await zet(k, new Blob([buf])); await zet(k + 'url', url);
    const terug = await lees(k); // controleren of het echt bewaard is
    if (!terug || (terug.size ?? terug.byteLength) !== buf.byteLength) throw new Error('bewaren ' + k + ' mislukt');
  }

  async function info() {
    if (!st.info) st.info = await fetch('data/geluid.json').then(r => r.json());
    return st.info;
  }
  async function haal(url, deel, totaal) {
    const r = await fetch(url); if (!r.ok) throw new Error('download ' + r.status);
    const n = +r.headers.get('Content-Length') || 0, rd = r.body.getReader(), stukken = []; let k = 0;
    for (;;) { const { done, value } = await rd.read(); if (done) break; stukken.push(value); k += value.length; st.voortgang = (deel + (n ? k / n : 0) * totaal); toonVoortgang(); }
    const b = new Uint8Array(k); let o = 0; for (const s of stukken) { b.set(s, o); o += s.length; }
    return b.buffer;
  }
  // Model + rekenmotor uit IndexedDB, of (na een tik op Downloaden) van internet.
  async function laad(download) {
    if (st.klaar) return true;
    if (st.bezig) return st.bezig;
    st.bezig = (async () => {
      const I = await info();
      let model = (await lees('modelurl')) === I.model ? await alsBuffer(await lees('model')) : null;
      let wasm = (await lees('wasmurl')) === WASM ? await alsBuffer(await lees('wasm')) : null;
      if (model && model.byteLength !== I.grootte) { log('model te klein ' + model.byteLength); model = null; }
      if (!download && (!model || !wasm)) { log('niet gevonden: ' + (model ? '' : 'model ') + (wasm ? '' : 'wasm')); localStorage.removeItem('vogelapp.geluidmodel'); }
      if (!model || !wasm) {
        if (!download) return false;
        st.fout = ''; st.voortgang = 0; teken();
        try { if (navigator.storage && navigator.storage.persist) log('persist ' + await navigator.storage.persist()); } catch (e) {}
        if (!wasm) { wasm = await haal(WASM, 0, 0.17); await bewaar('wasm', wasm, WASM).catch(e => { log(e.message); st.nietBewaard = true; }); }
        if (!model) { model = await haal(I.model, 0.17, 0.83); if (model.byteLength !== I.grootte) throw new Error('model niet heel binnen'); await bewaar('model', model, I.model).catch(e => { log(e.message); st.nietBewaard = true; }); }
        log(st.nietBewaard ? 'niet bewaard' : 'bewaard');
      }
      if (!st.nietBewaard) try { localStorage.setItem('vogelapp.geluidmodel', I.model + '|' + WASM); } catch (e) {}
      st.w = new Worker('lib/geluid-worker.js', { type: 'module' });
      st.w.onmessage = bericht;
      await new Promise((ok, nee) => { st.wacht = { ok, nee }; st.w.postMessage({ type: 'start', model, wasm }, [model, wasm]); });
      st.klaar = true; return true;
    })().catch(e => { log('fout ' + (e && e.message || e)); st.fout = /bewaren/.test(e && e.message) ? 'Het model kon niet op je telefoon bewaard worden. Er is misschien te weinig opslagruimte.' : 'Downloaden lukte niet. Controleer je internet en probeer het opnieuw.'; console.warn(e); return false; })
      .finally(() => { st.bezig = null; teken(); });
    return st.bezig;
  }

  // ---------- luisteren ----------
  async function start() {
    if (st.aan) return;
    // Meteen bij de tik aanmaken: iPhones staan geluid alleen toe direct na een tik.
    const ctx = st.ctx = st.ctxKlaar || new (window.AudioContext || window.webkitAudioContext)(); st.ctxKlaar = null; ctx.resume();
    // Alleen snel kijken OF het model er is; laden gebeurt tegelijk met luisteren, zodat het diagram meteen loopt (Jidde 17 dec: pas na 3 s signaal)
    if (!st.klaar) {
      const I = await info();
      const snel = localStorage.getItem('vogelapp.geluidmodel') === I.model + '|' + WASM; // zonder op IndexedDB te wachten
      if (!snel && ((await lees('modelurl')) !== I.model || (await lees('wasmurl')) !== WASM)) { ctx.close(); st.geenModel = true; log('niet gevonden bij start'); teken(); return; }
      laad(false).then(ok => { if (!ok && st.aan) { stop(); st.geenModel = true; teken(); } });
    }
    try {
      st.stroom = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
    } catch (e) { ctx.close(); st.fout = 'De app mag de microfoon niet gebruiken. Zet de microfoon aan voor deze website in de instellingen van je browser.'; teken(); return; }
    st.fout = '';
    await ctx.resume();
    const bron = ctx.createMediaStreamSource(st.stroom);
    const an = st.an = ctx.createAnalyser(); an.fftSize = 2048; an.smoothingTimeConstant = 0;
    const stap = ctx.sampleRate / SR; let fase = 0, vorig = 0;
    const voeg = x => { // naar 32 kHz (lineair) en in de ringbuffer; 'vorig' = laatste sample van het vorige blok
      for (; fase < x.length; fase += stap) { const i = Math.floor(fase), f = fase - i, a = i < 0 ? vorig : x[i], b = i + 1 < x.length ? x[i + 1] : x[i]; st.ring[st.schrijf] = a * (1 - f) + b * f; st.schrijf = (st.schrijf + 1) % VENSTER; st.gevuld++; }
      fase -= x.length; vorig = x[x.length - 1];
    };
    const stil = ctx.createGain(); stil.gain.value = 0; bron.connect(an);
    let proc = null;
    try { // AudioWorklet: geluid wordt op de audio-thread opgevangen en valt niet weg als de pagina druk is
      await ctx.audioWorklet.addModule('lib/geluid-opname.js');
      proc = new AudioWorkletNode(ctx, 'opname'); proc.port.onmessage = e => voeg(e.data);
    } catch (e) { // oudere browsers
      log('geen worklet: ' + (e && e.message || e));
      proc = ctx.createScriptProcessor(4096, 1, 1); proc.onaudioprocess = e => voeg(e.inputBuffer.getChannelData(0));
    }
    st.proc = proc; bron.connect(proc); proc.connect(stil); stil.connect(ctx.destination);
    st.soorten.clear(); st.volgorde = []; st.hist = []; st.gevuld = 0; st.schrijf = 0; st.ring.fill(0); st.t0 = performance.now(); st.laatsteRun = 0; st.aan = true;
    spec = null; st.vloer = null; st.top = null; st.indeling = null; // diagram opnieuw beginnen op de nieuwe klok (anders bleef het ~3 s leeg)
    teken(); lus();
    try { st.slot = await navigator.wakeLock?.request('screen'); } catch (e) { st.slot = null; }
  }
  function stop() {
    if (!st.aan) return;
    st.aan = false; cancelAnimationFrame(st.raf);
    try { if (st.proc.port) st.proc.port.onmessage = null; else st.proc.onaudioprocess = null; st.proc.disconnect(); st.stroom.getTracks().forEach(t => t.stop()); st.ctx.close(); } catch (e) {}
    try { st.slot && st.slot.release(); } catch (e) {}
    st.slot = null; teken();
  }
  function reken() {
    if (!st.klaar || st.rekent || !st.aan) return;
    const t = nu(); if (st.gevuld < SR * 2 || t - st.laatsteRun < 1) return;
    const g = new Float32Array(VENSTER); const n = Math.min(st.gevuld, VENSTER), b = (st.schrijf - n + VENSTER) % VENSTER;
    for (let i = 0; i < n; i++) g[VENSTER - n + i] = st.ring[(b + i) % VENSTER];
    st.rekent = true; st.laatsteRun = t;
    st.w.postMessage({ type: 'reken', geluid: g, eind: t }, [g.buffer]);
  }
  function bericht(e) {
    const m = e.data;
    if (m.type === 'klaar') { st.wacht && st.wacht.ok(); return; }
    if (m.type === 'fout') { st.rekent = false; if (st.wacht && !st.klaar) st.wacht.nee(new Error(m.tekst)); console.warn('geluid:', m.tekst); return; }
    if (m.type !== 'uitslag') return;
    st.rekent = false; st.ms = m.ms; if (!st.aan) return;
    const kans = (D.kansNL && D.kansNL.kans) || {}, namen = st.info.namen, te = m.eind;
    for (let j = 0; j < m.p.length; j++) {
      const p = m.p[j], naam = namen[j]; if (p < 0.2 || !naam) continue;
      if ((kans[naam] || 0) < 1 && p < 0.6) continue; // onwaarschijnlijk hier en nu: alleen bij grote zekerheid
      let s = st.soorten.get(naam);
      if (!s && p < 0.4) continue; // 'misschien' tonen we niet: een vogel komt pas in de lijst vanaf 'waarschijnlijk' (Jidde 17 dec)
      if (!s) { s = { naam, max: 0, hits: [], segs: [], laatst: -99, zien: te }; st.soorten.set(naam, s); st.volgorde.unshift(naam); }
      s.max = Math.max(s.max, p);
      if (p >= 0.5 && (!s.hits.length || te - s.hits[s.hits.length - 1] >= 4)) s.hits.push(te);
      if (p >= 0.25) { s.laatst = te; s.zien = te; const a = te - 3.5, z = te - 1.5, v = s.segs[s.segs.length - 1]; if (v && a <= v[1] + 0.6) v[1] = Math.max(v[1], z); else s.segs.push([a, z]); }
    }
    // Meest recent gehoorde vogel bovenaan (Jidde 17 dec); gelijk = volgorde blijft
    st.volgorde.sort((a, b) => st.soorten.get(b).zien - st.soorten.get(a).zien);
    lijst();
  }
  // Vier niveaus (Jidde 18 dec). Herhaling telt zwaar: in de test van 13 dec was 1x gehoord 14% de juiste soort, 2x 42%, 3x+ 75%.
  const niveau = s => { const m = s.max, h = s.hits.length; return m >= 0.9 || h >= 3 ? 4 : m >= 0.75 || h >= 2 ? 3 : m >= 0.55 ? 2 : 1; };
  const WOORD = ['', 'onzeker', 'waarschijnlijk', 'vrij zeker', 'zeker'];
  // Balkje onder de naam: groeit mee met hoe zeker de herkenning is (Jidde 17 dec). Zelfde grenzen als de vier woorden.
  const zeker = s => { const n = niveau(s), m = s.max, h = s.hits.length; // balkje: elk niveau een eigen stuk, binnen het niveau groeit het mee
    return n === 4 ? Math.min(1, 0.85 + 0.1 * Math.max(0, (m - 0.9) / 0.1) + 0.03 * h) : n === 3 ? 0.62 + 0.2 * Math.min(1, Math.max((m - 0.75) / 0.15, h >= 2 ? 0.5 : 0)) : n === 2 ? 0.4 + 0.2 * Math.min(1, (m - 0.55) / 0.2) : 0.15 + 0.22 * Math.min(1, (m - 0.4) / 0.15); };

  // ---------- tekenen ----------
  // Geluidsdiagram (sonogram) zo fijn als het scherm toelaat: elke beeldpixel-rij een eigen toonhoogte (300 Hz tot 11 kHz),
  // FFT van 2048 punten zonder uitsmeren, decibels als kommagetal. Schaal past zich aan het geluid aan (ruisvloer = mediaan).
  const FLO = 300, FHI = 11000, BANDEN = 48;
  let spec = null, laatsteT = 0, fbuf = null, rijBin = null;
  function lus() {
    if (!st.aan) return;
    diagram(); reken();
    const tijd = document.getElementById('gl-tijd'); if (tijd) { const s = Math.floor(nu()); tijd.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; }
    st.raf = requestAnimationFrame(lus);
  }
  function kolom(H) {
    const an = st.an, n = an.frequencyBinCount, hz = st.ctx.sampleRate / an.fftSize;
    if (!fbuf || fbuf.length !== n) fbuf = new Float32Array(n);
    an.getFloatFrequencyData(fbuf);
    if (!rijBin || rijBin.length !== H + 1) { rijBin = new Float32Array(H + 1); for (let y = 0; y <= H; y++) rijBin[y] = (FHI - (FHI - FLO) * y / H) / hz; }
    const col = new Float32Array(H);
    for (let y = 0; y < H; y++) { // rij beslaat de bins tussen rijBin[y+1] en rijBin[y]: maximum, of tussen twee bins in vloeiend
      const b0 = rijBin[y + 1], b1 = rijBin[y];
      let v;
      if (b1 - b0 >= 1) { v = -200; for (let i = Math.floor(b0); i <= Math.ceil(b1) && i < n; i++) if (fbuf[i] > v) v = fbuf[i]; }
      else { const m = (b0 + b1) / 2, i = Math.floor(m), f = m - i; v = fbuf[i] * (1 - f) + fbuf[Math.min(n - 1, i + 1)] * f; }
      col[y] = Number.isFinite(v) ? v : -200;
    }
    const srt = Float32Array.from(col).sort(), med = srt[H >> 1], top = srt[H - 1];
    st.vloer = st.vloer == null ? med : st.vloer * 0.97 + med * 0.03;
    st.top = Math.max(top, (st.top ?? top) - 0.08, st.vloer + 30);
    const lo = st.vloer + 4, br = st.top - lo, px = new Uint8ClampedArray(H * 4), band = new Float32Array(BANDEN);
    for (let y = 0; y < H; y++) {
      const w = Math.min(1, Math.max(0, (col[y] - lo) / br)) ** 1.15;
      px[y * 4] = 22 + w * 233; px[y * 4 + 1] = 26 + w * 229; px[y * 4 + 2] = 58 + w * 197; px[y * 4 + 3] = 255;
      band[(y * BANDEN / H) | 0] += w * BANDEN / H;
    }
    st.hist.push({ t: nu(), band }); while (st.hist.length && st.hist[0].t < nu() - ZICHT - 8) st.hist.shift();
    return px;
  }
  function hoogte(a, z, bezet = []) { // banden waar in [a, z] het meeste geluid zat (boven de 1,2 kHz-ruis als dat kan), buiten al bezette banden
    const fr = st.hist.filter(h => h.t >= a - 1 && h.t <= z + 1); if (fr.length < 3) return null; // iets ruimer zoeken; daarna strak bijsnijden
    // per band alleen wat er BOVEN het gewone achtergrondgeluid van die band uitkomt (Jidde 18 dec: kaders bleven onderin hangen,
    // omdat lage tonen van wind en verkeer altijd het meeste geluid geven)
    const B = st.basis || new Float32Array(BANDEN), gem = new Float32Array(BANDEN);
    for (const h of fr) for (let i = 0; i < BANDEN; i++) gem[i] += Math.max(0, h.band[i] - B[i]) * (B.S ? B.S[i] * 0.1 : 1) / fr.length;
    const laag = Math.floor(BANDEN * (FHI - 1200) / (FHI - FLO)); // onder ~1,2 kHz zit vooral wind en verkeer
    const vrij = i => !bezet.some(([o, u]) => i >= Math.floor(o) && i < Math.ceil(u));
    const hoogst = Math.max(...gem.slice(0, laag));
    let top = -1; for (let i = 0; i < laag; i++) if (vrij(i) && (top < 0 || gem[i] > gem[top])) top = i;
    if (top < 0 || gem[top] < 0.02 || (bezet.length && gem[top] < hoogst * 0.35)) return null; // geen tweede duidelijk geluid
    let o = top, u = top; while (o > 0 && vrij(o - 1) && gem[o - 1] >= gem[top] * 0.55) o--; while (u < BANDEN - 1 && vrij(u + 1) && gem[u + 1] >= gem[top] * 0.55) u++;
    // tijd strak maken: van het eerste tot het laatste moment dat er in die banden echt geluid was
    const e = fr.map(h => { let x = 0; for (let i = o; i <= u; i++) x += Math.max(0, h.band[i] - B[i]) * (B.S ? B.S[i] : 1); return x / (u - o + 1); }), em = Math.max(...e);
    let i0 = e.findIndex(x => x >= em * 0.4), i1 = e.length - 1 - [...e].reverse().findIndex(x => x >= em * 0.4);
    return [Math.max(0, o - 0.25), Math.min(BANDEN, u + 1.25), fr[i0].t - 0.05, fr[i1].t + 0.05];
  }
  // Twee vogels tegelijk: de tweede krijgt de volgende plek in de hoogte waar duidelijk geluid zat; anders een eigen kader, net verschoven.
  // achtergrondniveau per band: het 30e percentiel over de laatste ~15 s; S = hoe sterk die band normaal schommelt (onrustige banden tellen minder)
  function basis() {
    const B = new Float32Array(BANDEN), n = st.hist.length; if (n < 10) return B;
    const v = new Float32Array(n);
    const S = new Float32Array(BANDEN);
    for (let i = 0; i < BANDEN; i++) { for (let k = 0; k < n; k++) v[k] = st.hist[k].band[i]; v.sort(); B[i] = v[(n * 0.3) | 0]; S[i] = 1 / (v[(n * 0.9) | 0] - B[i] + 0.08); }
    B.S = S; return B;
  }
  function indeling(t0, rijen) {
    const dpr = devicePixelRatio || 1, kaders = []; st.basis = basis();
    for (const s of rijen) {
      if (s.nieuw == null) s.nieuw = !!nieuwFoto(s.naam);
      const kl = s.nieuw ? '#F28C47' : '#E02A2A'; // rood zoals het opname-icoon (Jidde 17 dec); oranje = nieuwe soort voor jou
      for (const [a, z] of s.segs) {
        if (z < t0 - 1) continue;
        const tegelijk = kaders.filter(k => k.a < z && k.z > a);
        let hb = hoogte(a, z, tegelijk.map(k => k.hb)), sch = 0;
        if (!hb && tegelijk.length) { hb = tegelijk[0].hb; sch = 4 * dpr * tegelijk.filter(k => k.hb === hb).length; }
        if (hb) kaders.push({ s, kl, a, z, hb, sch });
      }
    }
    return kaders;
  }
  function diagram() {
    const cv = document.getElementById('gl-cv'); if (!cv) return;
    const W = cv.clientWidth, H = cv.clientHeight, dpr = devicePixelRatio || 1;
    if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); spec = null; }
    const pps = cv.width / ZICHT, t = nu();
    if (!spec) { spec = document.createElement('canvas'); spec.width = cv.width; spec.height = cv.height; const g = spec.getContext('2d'); g.fillStyle = '#161A3A'; g.fillRect(0, 0, spec.width, spec.height); laatsteT = t; }
    const dx = Math.round((t - laatsteT) * pps);
    if (st.aan && st.an && dx > 0) {
      laatsteT += dx / pps;
      const g = spec.getContext('2d'), w = Math.min(dx, spec.width); g.drawImage(spec, -w, 0);
      const img = g.createImageData(w, spec.height), px = kolom(spec.height);
      for (let y = 0; y < spec.height; y++) for (let x = 0; x < w; x++) img.data.set(px.subarray(y * 4, y * 4 + 4), (y * w + x) * 4);
      g.putImageData(img, spec.width - w, 0);
    }
    const c = cv.getContext('2d'); c.drawImage(spec, 0, 0);
    c.fillStyle = 'rgba(255,255,255,.35)'; c.fillRect(cv.width - 2 * dpr, 0, 2 * dpr, cv.height);
    // toonhoogte-streepjes (kHz) rechts, klein
    c.font = `500 ${10 * dpr}px 'Plus Jakarta Sans', system-ui, sans-serif`; c.textBaseline = 'middle'; c.fillStyle = 'rgba(255,255,255,.45)'; c.textAlign = 'right';
    for (const k of [2, 4, 6, 8, 10]) { const y = (FHI - k * 1000) / (FHI - FLO) * cv.height; c.fillText(k + ' kHz', cv.width - 6 * dpr, y); }
    c.textAlign = 'left';
    // Herkende vogels: kader om het stukje waarin het model de vogel hoorde, in de hoogte waar toen het meeste geluid zat.
    // Het model weet alleen WANNEER (stukje van een paar seconden), niet welke streepjes; de hoogte is daarom een benadering.
    const t0 = t - ZICHT, rijen = [...st.soorten.values()].filter(s => s.segs.some(g => g[1] > t0)); // elke vogel in de lijst krijgt een kader (Jidde 17 dec)
    c.font = `700 ${11 * dpr}px 'Plus Jakarta Sans', system-ui, sans-serif`; c.textBaseline = 'alphabetic';
    // Twee vogels tegelijk: de tweede krijgt de volgende plek in de hoogte waar duidelijk geluid zat. Is er geen tweede
    // duidelijk geluid, dan delen ze het kader en staan de namen onder elkaar.
    // De indeling (welke banden, welke tijd) kost rekenwerk: maximaal 4x per seconde opnieuw, tekenen gebeurt uit de cache.
    if (!st.indeling || t - st.indelingT > 0.25) { st.indelingT = t; st.indeling = indeling(t0, rijen); }
    const r = v => Math.round(v) + 0.5, labels = [];
    for (const k of st.indeling) {
      const { s, kl, hb, sch } = k, kL = (hb[2] - t0) * pps + sch, kR = (hb[3] - t0) * pps + sch; if (kR <= 0) continue; // schuift mee en verdwijnt links
      const y1 = hb[0] / BANDEN * cv.height - sch, y2 = hb[1] / BANDEN * cv.height - sch;
      c.strokeStyle = kl; c.lineWidth = 1.5 * dpr; c.beginPath(); c.rect(r(kL), r(y1), Math.round(kR - kL), Math.round(y2 - y1)); c.stroke(); c.fillStyle = kl + '18'; c.fill(); // rechte hoeken (Jidde 17 dec)
      let ty = y1 > 18 * dpr ? y1 - 5 * dpr : y2 + 14 * dpr; // naam klein boven het kader, anders eronder
      const tw = c.measureText(s.naam).width, tx = Math.max(kL, Math.min(4 * dpr, kR - tw)); // naam reist met het kader mee
      while (labels.some(l => Math.abs(l.ty - ty) < 14 * dpr && l.tx < tx + tw && l.tx + l.tw > tx)) ty -= 15 * dpr; // namen niet over elkaar
      labels.push({ tx, ty, tw });
      c.fillStyle = 'rgba(22,26,58,.75)'; c.fillRect(tx - 2 * dpr, ty - 11 * dpr, tw + 4 * dpr, 14 * dpr);
      c.fillStyle = kl; c.fillText(s.naam, tx, ty);
    }
  }
  function rij(naam) {
    const s = st.soorten.get(naam), n = niveau(s), slug = soortSlug(naam), hoor = st.aan && nu() - s.laatst < 4, g = aantal(naam);
    const a = (D.alle || {})[naam] || {}, h = (D.soorten || {})[slug]?.hero || {}, foto = a.foto || h.foto, pos = a.foto ? a.pos : h.pos;
    return `<li class="gl-rij${hoor ? ' nu' : ''}" data-naam="${esc2(naam)}">
      <a class="gl-link" href="#/soort/${slug}?n=${encodeURIComponent(naam)}&van=herken">${duim({ naam, foto, pos }, 'gl-foto')}<span class="gl-nm"><b>${esc2(naam)}</b><small class="${n === 4 ? 'z' : ''}">${WOORD[n]}${g ? ` · <em>${g} gezien</em>` : ''}</small><span class="gl-zeker n${n}"><i style="width:${Math.round(zeker(s) * 100)}%"></i></span></span></a>
      <button class="gl-plus" data-dl="plus" data-naam="${esc2(naam)}" aria-label="${esc2(naam)} tellen in je daglijst">+</button></li>`;
  }
  function lijst() {
    const ul = document.getElementById('gl-lijst'); if (!ul) return;
    if (!st.volgorde.length) { ul.innerHTML = `<li class="gl-leeg">${st.aan ? (st.klaar ? 'Aan het luisteren…' : 'Herkenning wordt gestart…') : 'Nog geen vogels gehoord'}</li>`; return; }
    const html = st.volgorde.map(rij).join(''); if (ul.dataset.h === html) return; ul.dataset.h = html;
    const oud = [...ul.children].map(li => li.dataset.naam);
    if (oud.join('|') !== st.volgorde.join('|')) { // andere volgorde: rijen schuiven zacht naar hun nieuwe plek
      const voor = new Map([...ul.children].map(li => [li.dataset.naam, li.getBoundingClientRect().top]));
      ul.innerHTML = html;
      if (!matchMedia('(prefers-reduced-motion: reduce)').matches) [...ul.children].forEach(li => { const y = voor.get(li.dataset.naam); if (y == null) return;
        const d = y - li.getBoundingClientRect().top; if (!d) return;
        li.animate([{ transform: `translateY(${d}px)` }, { transform: 'none' }], { duration: 260, easing: 'ease-out' }); });
      return; }
    // zelfde vogels: alleen de rijen bijwerken, zodat het balkje vloeiend meegroeit
    const t = document.createElement('ul'); t.innerHTML = html;
    [...t.children].forEach((nieuw, i) => { const li = ul.children[i]; li.className = nieuw.className;
      li.querySelector('small').outerHTML = nieuw.querySelector('small').outerHTML;
      const a = li.querySelector('.gl-zeker'), b = nieuw.querySelector('.gl-zeker'); a.className = b.className; a.firstChild.style.width = b.firstChild.style.width; });
  }
  function toonVoortgang() { const b = document.getElementById('gl-vg'); if (b) b.style.width = Math.round(st.voortgang * 100) + '%'; const t = document.getElementById('gl-vgt'); if (t) t.textContent = Math.round(st.voortgang * 100) + '%'; }
  function teken() {
    const k = st.knoop; if (!k) return;
    const nodig = !st.klaar && !st.bezig;
    k.querySelector('#gl-midden').innerHTML = st.bezig && !st.klaar && st.voortgang < 1 && (st.voortgang > 0 || st.bezigDl)
      ? `<div class="gl-dl"><b>Geluidsherkenning downloaden</b><div class="gl-balk"><i id="gl-vg" style="width:${Math.round(st.voortgang * 100)}%"></i></div><small id="gl-vgt">${Math.round(st.voortgang * 100)}%</small></div>`
      : nodig && st.geenModel
        ? `<div class="gl-dl"><b>Eenmalig downloaden</b><p>Voor geluidsherkenning heeft de app een herkenningsmodel nodig van ongeveer 85&nbsp;MB. Doe dit liefst via wifi. Daarna werkt het ook zonder internet.</p><button class="gl-knop" data-gl="download">Downloaden</button>${(() => { const l = JSON.parse(localStorage.getItem('vogelapp.geluidlog') || '[]'); return l.length ? `<small class="gl-log">Proefversie, wat er eerder gebeurde: ${l.slice(-4).map(esc2).join(' · ')}</small>` : ''; })()}</div>`
        : `<button class="gl-knop${st.aan ? ' aan' : ''}" data-gl="${st.aan ? 'stop' : 'luister'}"${st.bezig && !st.aan ? ' disabled' : ''}><span class="gl-stip"></span>${st.aan ? 'Stop' : st.volgorde.length ? 'Opnieuw luisteren' : st.bezig ? 'Even laden…' : 'Luister'}</button>`;
    const f = st.fout || (st.nietBewaard ? 'Het model werkt nu, maar kon niet op je telefoon bewaard worden. Volgende keer moet je het opnieuw downloaden.' : '');
    k.querySelector('#gl-fout').textContent = f; k.querySelector('#gl-fout').hidden = !f;
    lijst(); diagram();
  }

  // ---------- scherm ----------
  function maakKnoop() {
    const k = document.createElement('div'); k.className = 'gl';
    k.innerHTML = `<div class="gl-kop"><button class="hk-rond" data-gl="terug" aria-label="Terug">${ICON.terug}</button><h1>Op geluid</h1><span class="gl-proef">Proefversie</span></div>
      <div class="gl-sono"><canvas id="gl-cv"></canvas><span class="gl-tijd" id="gl-tijd">0:00</span></div>
      <div id="gl-midden"></div>
      <p class="gl-fout" id="gl-fout" hidden></p>
      <ul class="gl-lijst" id="gl-lijst"></ul>
      <p class="gl-uitleg">Blijf zo stil mogelijk en richt je telefoon op het geluid. Vogels verschijnen in de lijst zodra ze te horen zijn. Laat het scherm aan.</p>
      <p class="gl-bron">Herkenning met Perch van Google (Apache 2.0). Het geluid blijft op je telefoon en wordt niet bewaard.</p>`;
    return k;
  }
  function scherm() { return '<div id="gl-plek"></div>'; }
  function na() {
    if (!st.knoop) st.knoop = maakKnoop();
    const plek = document.getElementById('gl-plek'); if (plek) plek.replaceWith(st.knoop);
    if (!st.klaar && !st.bezig) laad(false).then(ok => { st.geenModel = !ok; teken(); });
    teken();
  }

  document.addEventListener('click', e => {
    const b = e.target.closest('[data-gl]'); if (!b) return;
    const a = b.dataset.gl;
    if (a === 'luister') start();
    else if (a === 'stop') stop();
    else if (a === 'download') { // AudioContext nu al maken (tik), zodat hij na het downloaden meteen kan luisteren
      st.ctxKlaar = new (window.AudioContext || window.webkitAudioContext)(); st.ctxKlaar.resume();
      st.bezigDl = true; st.geenModel = false; laad(true).then(ok => { st.bezigDl = false; st.geenModel = !ok; teken(); if (ok) start(); else { st.ctxKlaar.close(); st.ctxKlaar = null; } }); }
    else if (a === 'terug') { stop(); Herken.naarStart(); }
  });
  // Op een soortpagina blijft hij luisteren (terug = verder); elders in de app stopt hij.
  window.addEventListener('hashchange', () => { if (!/^#\/(herken|soort)/.test(location.hash)) stop(); else if (location.hash.startsWith('#/herken')) setTimeout(lijst, 0); });
  document.addEventListener('visibilitychange', () => { if (document.hidden) stop(); });

  return { scherm, na, stop, luister: start, bezig: () => st.aan, rekentijd: () => st.ms, stand: () => ({ gevuld: st.gevuld, t: nu(), worklet: !!(st.proc && st.proc.port), kaders: (st.indeling || []).map(k => [k.s.naam, k.hb[0], k.hb[1]]) }) };
})();
