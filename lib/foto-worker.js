// Rekent de herkenning op foto uit buiten de hoofdpagina.
// Model: WingCLIP-0.3 (John Lian, CC BY-NC 4.0). Krijgt een paar uitsneden van 224x224 en geeft per uitsnede een vector van 768 getallen terug.
import * as ort from './ort/ort.wasm.bundle.min.mjs';
let sessie = null;
self.onmessage = async e => {
  const m = e.data;
  try {
    if (m.type === 'start') {
      ort.env.wasm.numThreads = 1;
      ort.env.wasm.wasmBinary = m.wasm;
      sessie = await ort.InferenceSession.create(new Uint8Array(m.model), { executionProviders: ['wasm'], graphOptimizationLevel: 'all', externalData: [{ path: m.dataNaam, data: new Uint8Array(m.data) }] });
      self.postMessage({ type: 'klaar' });
    } else if (m.type === 'reken' && sessie) {
      const t = performance.now();
      const uit = await sessie.run({ image: new ort.Tensor('float32', m.beeld, [m.n, 3, 224, 224]) });
      const v = new Float32Array(uit.embedding.data);
      self.postMessage({ type: 'uitslag', v, ms: performance.now() - t }, [v.buffer]);
    }
  } catch (err) { self.postMessage({ type: 'fout', tekst: String(err && err.message || err) }); }
};
