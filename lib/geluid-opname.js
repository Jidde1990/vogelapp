// AudioWorklet: neemt het microfoongeluid op de audio-thread op en stuurt het in blokken van 4096 naar de pagina.
// Zo valt er geen geluid weg als de pagina even druk is met tekenen (dat gebeurde met ScriptProcessor, Jidde 17 dec).
class Opname extends AudioWorkletProcessor {
  constructor() { super(); this.b = new Float32Array(4096); this.n = 0; }
  process(inp) {
    const x = inp[0] && inp[0][0];
    if (x) for (let i = 0; i < x.length; i++) { this.b[this.n++] = x[i]; if (this.n === 4096) { this.port.postMessage(this.b, [this.b.buffer]); this.b = new Float32Array(4096); this.n = 0; } }
    return true;
  }
}
registerProcessor('opname', Opname);
