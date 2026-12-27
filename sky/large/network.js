// MusicAr-L, inference only. The sole model-sized allocation contains the
// quantized projections, work vectors and a rolling 2,048-note attention cache.
const SkyNetwork = (() => {
  'use strict';
  const width = 1152,
    layers = 28,
    windowSize = 2048,
    margin = 16;
  const attrs = ['pitch', 'velocity', 'duration', 'delta_time'];
  const order = ['delta_time', 'program', 'pitch', 'duration', 'velocity'];
  const origin = 131072,
    params = 464237120,
    bytes = 268754840;
  const pages = Math.ceil((origin + bytes + 262144 + layers * 18 * (windowSize + margin) * 136) / 65536);
  const manifestSHA = '7a864a793d29f39719f4cc1d699d09cc92c0d73cb2250bf51ae44a5c9a8e0e8c';

  function arena(manifest, module) {
    if (manifest.format !== 'sky-musicar-q4-1' || manifest.parameters !== params || manifest.bytes !== bytes)
      throw Error('Unexpected model version');
    const memory = new WebAssembly.Memory({initial: pages, maximum: pages});
    const wasm = new WebAssembly.Instance(module, {env: {memory}}).exports;
    const weights = new Uint8Array(memory.buffer, origin, bytes);
    function network() {
      const arrays = Object.create(null);
      for (const [name, {shape, offset, format}] of Object.entries(manifest.tensors)) {
        const n = shape.reduce((x, y) => x * y);
        if (format === 'q4') {
          const [rows, columns] = shape;
          if (columns % 64 || columns > 4096 || rows > 3456 || offset + (36 * n) / 64 > bytes)
            throw Error('Bad projection');
          arrays[name] = (out, x) => wasm.mat(out.byteOffset, origin + offset, x.byteOffset, rows, columns);
        } else arrays[name] = new Float32Array(memory.buffer, origin + offset, n);
      }
      let next = origin + bytes;
      function scratch(n = width) {
        const view = new Float32Array(memory.buffer, next, n);
        next += 4 * n;
        return view;
      }
      const x = scratch(),
        z = scratch(),
        a = scratch(),
        b = scratch(),
        c = scratch();
      const qkv = scratch(3 * width),
        gate = scratch(3072),
        up = scratch(3072);
      const logits = scratch(512),
        angles = scratch(64),
        cond = new Float32Array(width);
      const cache = Math.ceil(next / 64) * 64,
        stride = wasm.stride();
      if (cache + stride * layers > memory.buffer.byteLength) throw Error('Insufficient memory');
      let occupied = 0;
      const blocks = Array.from({length: layers}, (_, i) => {
        const get = key => arrays['transformer.h.' + i + '.' + key];
        return {
          first: get('ln_1'),
          second: get('ln_2'),
          q: get('attn.q_norm'),
          k: get('attn.k_norm'),
          qkv: get('attn.c_attn'),
          out: get('attn.c_proj'),
          gate: get('mlp.c_gate'),
          up: get('mlp.c_fc'),
          down: get('mlp.c_proj'),
        };
      });
      function row(table, index, size = width) {
        return table.subarray(index * size, (index + 1) * size);
      }
      function add(target, delta) {
        for (let i = 0; i < width; i++) target[i] += delta[i];
      }
      // These GM ids distinguish the two players to the network. The
      // garden always renders them with its own glass and wood voices.
      function condition(instruments = [0, 8], density = 6) {
        cond.set(row(arrays['transformer.cond_density'], density));
        for (const id of instruments)
          for (let i = 0; i < width; i++) cond[i] += arrays['transformer.cond_inst'][i * 129 + id];
      }
      condition();
      function norm(out, input, factors, center = false) {
        let mean = 0,
          power = 0;
        if (center) {
          for (let i = 0; i < width; i++) mean += input[i];
          mean /= width;
        }
        for (let i = 0; i < width; i++) power += (input[i] - mean) ** 2;
        const gain = 1 / Math.sqrt(power / width + 1e-6);
        for (let i = 0; i < width; i++) out[i] = (input[i] - mean) * factors[i] * gain;
      }
      // Sequence positions increase through a session. Speculative notes
      // write after the prefix, never in it. Callers can safely roll back.
      function push(note, position) {
        if (!Number.isSafeInteger(position) || position < 0 || position >= 0x7fffffff)
          throw Error('Invalid note position');
        for (let j = 0; j < 4; j++) {
          const embedding = arrays['transformer.music_embeddings.' + attrs[j]];
          const vec = row(embedding, note[j], 288);
          if (vec.length !== 288) throw Error('Invalid note value');
          a.set(vec, j * 288);
        }
        arrays['transformer.music_embeddings.proj'](x, a);
        add(x, arrays['transformer.music_embeddings.proj.bias']);
        add(x, row(arrays['transformer.program'], note[4]));
        add(x, cond);
        for (let i = 0; i < 32; i++) {
          const angle = position * 10000 ** (-i / 32);
          angles[i] = Math.cos(angle);
          angles[i + 32] = Math.sin(angle);
        }
        occupied = Math.max(occupied, Math.min(position + 1, windowSize + margin));
        for (let i = 0; i < layers; i++) {
          const p = blocks[i];
          norm(a, x, p.first);
          p.qkv(qkv, a);
          wasm.attend(
            a.byteOffset,
            qkv.byteOffset,
            p.q.byteOffset,
            p.k.byteOffset,
            angles.byteOffset,
            cache + i * stride,
            position,
            Math.min(position + 1, windowSize)
          );
          p.out(b, a);
          add(x, b);
          norm(a, x, p.second);
          p.gate(gate, a);
          p.up(up, a);
          for (let j = 0; j < 3072; j++) up[j] *= gate[j] / (1 + Math.exp(-gate[j]));
          p.down(b, up);
          add(x, b);
        }
        norm(z, x, arrays['transformer.ln_f']);
        return z.slice();
      }
      // Five conditional distributions for a single note. Reuse the
      // trunk's result for the next turn if no new notes have sounded.
      function sample(hidden, choose) {
        x.set(hidden);
        const result = {};
        for (const name of order) {
          const prefix = 'cascade.heads.' + name + '.';
          norm(a, x, arrays[prefix + 'ln'], true);
          arrays[prefix + 'c_fc'](b, a);
          for (let j = 0; j < width; j++) {
            const v = b[j];
            b[j] = 0.5 * v * (1 + Math.tanh(0.7978845608 * (v + 0.044715 * v * v * v)));
          }
          arrays[prefix + 'c_proj'](c, b);
          add(c, x);
          norm(a, c, arrays[prefix + 'ln_out'], true);
          arrays[prefix + 'out'](logits, a);
          const n = manifest.tensors[prefix + 'out'].shape[0];
          const value = choose(name, logits.subarray(0, n), result);
          if (!Number.isInteger(value) || value < 0 || value >= n) throw Error('Invalid sample');
          result[name] = value;
          if (name !== 'velocity') add(x, row(arrays['cascade.cond_emb.' + name], value));
        }
        return [result.pitch, result.velocity, result.duration, result.delta_time, result.program];
      }
      function clear() {
        wasm.clear(cache, occupied);
        new Uint8Array(memory.buffer, origin + bytes, cache - origin - bytes).fill(0);
        occupied = 0;
      }
      return {push, sample, condition, clear};
    }
    return {weights, network};
  }
  return {arena, bytes, params, manifestSHA, windowSize, margin, pages};
})();
if (typeof module !== 'undefined') module.exports = SkyNetwork;
