// Shared by the real-time audio thread and the older-browser fallback.
// One packet is ~85 ms at 48 kHz. Transfer ownership instead of copying it.
class SkyPCM {
  constructor(deliver) {
    this.deliver = deliver;
    this.samples = new Int16Array(8192);
    this.used = 0;
  }

  write(left, right = left) {
    if (!left) return;
    for (let i = 0; i < left.length; i++) {
      this.samples[this.used++] = Math.round(Math.max(-1, Math.min(1, left[i])) * 32767);
      this.samples[this.used++] = Math.round(Math.max(-1, Math.min(1, right[i])) * 32767);
      if (this.used === this.samples.length) this.flush();
    }
  }

  flush() {
    if (!this.used) return;
    const packet = this.used === this.samples.length ? this.samples : this.samples.slice(0, this.used);
    this.deliver(packet.buffer);
    this.samples = new Int16Array(8192);
    this.used = 0;
  }
}

if (typeof registerProcessor === 'function') {
  registerProcessor(
    'sky-wave',
    class extends AudioWorkletProcessor {
      constructor() {
        super();
        this.collect = new SkyPCM(packet => this.port.postMessage(packet, [packet]));
        this.port.onmessage = () => {
          this.collect.flush();
          this.collect = null;
          this.port.postMessage('done');
        };
      }

      process(inputs, outputs) {
        if (!this.collect) return false;
        this.collect.write(inputs[0][0] || outputs[0][0], inputs[0][1]);
        // Outputs are left silent. The original monitor path plays the sound.
        return true;
      }
    }
  );
}
