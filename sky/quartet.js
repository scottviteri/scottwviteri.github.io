// Small conditional LSTM trained on pairs of OpenScore string parts.
// No network libraries. All inference takes place in the browser.
// For training, compression and held-out tests see _studio/sky-model.
const Quartet = (() => {
  'use strict';
  const H = 96,
    D = 4 * H,
    K = 17;
  const F = Float32Array;
  const sigmoid = x => 1 / (1 + Math.exp(-x));
  const clamp = (x, lo, hi) => Math.max(lo, Math.min(x, hi));
  const stateOf = (action, prev) =>
    action === 0 ? 0 : action === 1 ? (prev > 0 && prev < 31 ? ((prev - 1) % 15) + 16 : 0) : action - 1;
  const degree = state => ((state - 1) % 15) - 7;

  // All matrices are stored as int8 rows with a single float scale per
  // row. Decode once and fold the input projection into the four lookups.
  function unpack({shape, data}) {
    const bytes = Uint8Array.from(atob(data), c => c.charCodeAt(0));
    const floats = new DataView(bytes.buffer);
    const [rows, cols] = shape;
    if (!cols) return F.from({length: rows}, (_, i) => floats.getFloat32(4 * i, true));
    const q = new Int8Array(bytes.buffer, rows * 4);
    if (q.length !== rows * cols) throw Error('Incomplete weight matrix');
    const a = new F(rows * cols);
    for (let i = 0; i < rows; i++) {
      const s = floats.getFloat32(4 * i, true);
      for (let j = 0; j < cols; j++) a[i * cols + j] = s * q[i * cols + j];
    }
    return a;
  }
  function load(packed) {
    const t = key => unpack(packed[key]);
    const wi = t('core.weight_ih_l0'),
      wh = t('core.weight_hh_l0');
    const b = t('core.bias_ih_l0'),
      bh = t('core.bias_hh_l0');
    const read = t('read.weight'),
      bias = t('read.bias');
    let start = 0;
    const tables = Array.from({length: 4}, (_, j) => {
      const key = 'embed.' + j + '.weight',
        e = t(key);
      const [size, n] = packed[key].shape;
      const table = Array.from({length: size}, (_, s) => {
        const row = new F(D);
        for (let i = 0; i < D; i++) {
          let v = j === 0 ? b[i] + bh[i] : 0;
          for (let d = 0; d < n; d++) v += e[s * n + d] * wi[i * 64 + start + d];
          row[i] = v;
        }
        return row;
      });
      start += n;
      return table;
    });
    const gates = new F(D),
      logits = new F(K);
    function blank() {
      return {h: new F(H), c: new F(H)};
    }
    function clone(m) {
      return {h: m.h.slice(), c: m.c.slice()};
    }
    // Inputs are previous output state, other voice state at this tick,
    // beat position and ordered role pair. Returns reused pre-softmax scores.
    function step(m, prev, other, phase, role) {
      const a = tables[0][prev],
        d = tables[1][other],
        f = tables[2][phase],
        g = tables[3][role];
      const {h, c} = m;
      for (let i = 0, k = 0; i < D; i++) {
        let s = a[i] + d[i] + f[i] + g[i];
        for (let j = 0; j < H; j += 4, k += 4) {
          s += wh[k] * h[j] + wh[k + 1] * h[j + 1] + wh[k + 2] * h[j + 2] + wh[k + 3] * h[j + 3];
        }
        gates[i] = s;
      }
      for (let i = 0; i < H; i++) {
        c[i] = sigmoid(gates[H + i]) * c[i] + sigmoid(gates[i]) * Math.tanh(gates[2 * H + i]);
        h[i] = sigmoid(gates[3 * H + i]) * Math.tanh(c[i]);
      }
      for (let i = 0, k = 0; i < K; i++) {
        let v = bias[i];
        for (let j = 0; j < H; j++) v += h[j] * read[k++];
        logits[i] = v;
      }
      return logits;
    }
    return {blank, clone, step};
  }
  return {load, stateOf, degree, clamp};
})();
if (typeof module !== 'undefined') module.exports = Quartet;
