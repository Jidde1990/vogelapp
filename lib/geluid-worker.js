// Rekent de geluidsherkenning uit buiten de hoofdpagina, zodat het geluidsdiagram soepel blijft lopen.
// Model: Perch 2.0 (Google, Apache 2.0), uitsnede centraal Europa. Krijgt 5 seconden geluid (32 kHz) en geeft per klasse een kans terug.
import * as ort from './ort/ort.wasm.bundle.min.mjs';
let sessie = null;
self.onmessage = async e => {
  const m = e.data;
  try {
    if (m.type === 'start') {
      ort.env.wasm.numThreads = 1;
      ort.env.wasm.wasmBinary = m.wasm;
      sessie = await ort.InferenceSession.create(m.model, { executionProviders: ['wasm'], graphOptimizationLevel: 'all' });
      self.postMessage({ type: 'klaar' });
    } else if (m.type === 'reken' && sessie) {
      const t = performance.now();
      const uit = await sessie.run({ inputs: new ort.Tensor('float32', m.geluid, [1, 160000]) }, ['label']);
      const lg = uit.label.data; let mx = -Infinity; for (const v of lg) if (v > mx) mx = v;
      const p = new Float32Array(lg.length); let som = 0;
      for (let i = 0; i < lg.length; i++) { p[i] = Math.exp(lg[i] - mx); som += p[i]; }
      for (let i = 0; i < p.length; i++) p[i] /= som;
      self.postMessage({ type: 'uitslag', p, eind: m.eind, ms: performance.now() - t }, [p.buffer]);
    }
  } catch (err) { self.postMessage({ type: 'fout', tekst: String(err && err.message || err) }); }
};
