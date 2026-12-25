/* Live input, heard slice by slice on the audio thread with the same listener a file gets (core/dsp.js). */
import { makeListener } from './dsp.js';

class Listen extends AudioWorkletProcessor {
  constructor() {
    super();
    this.L = makeListener(sampleRate, (l, r) => this.port.postMessage({ l: Array.from(l), r: Array.from(r) }));
    this.mono = new Float32Array(128);
  }
  process(inputs) {
    const inp = inputs[0];
    if (inp && inp.length) {
      const n = inp[0].length;
      if (this.mono.length !== n) this.mono = new Float32Array(n);
      for (let i = 0; i < n; i++) { let v = 0; for (let c = 0; c < inp.length; c++) v += inp[c][i]; this.mono[i] = v / inp.length; }
      this.L.push(this.mono);
    }
    return true;
  }
}
registerProcessor('studio-listen', Listen);
