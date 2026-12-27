// Shared by the two workers and the keyboard. Pitches in the score are
// degrees from -7 to 7. Judge intervals in semitones in the actual tuning.
const SkyHarmony = (() => {
  'use strict';
  const intervals = [-2, -5, -1.35, 1.8, 1.9, 1.3, -1.2, 2, 1.4, 1.5, 0.1, -3];
  function blend(a, b) {
    const d = Math.abs(a - b);
    return intervals[d % 12] - Math.max(0, d - 12) * 0.25 - (d < 3 ? 1.6 : 0);
  }

  // Diatonic keyboards stack alternate scale steps, including diminished
  // triads. For sparse or chromatic scales find a compact in-scale voicing.
  function chord(scale, index) {
    const root = index - Math.min(7, scale.size);
    if (scale.size === 7) return [root, root + 2, root + 4];
    let best,
      high = -Infinity;
    const bass = scale.midi(root);
    for (let i = root + 1; i < 7; i++) {
      const mid = scale.midi(i);
      for (let j = i + 1; j <= 7; j++) {
        const top = scale.midi(j);
        const third = [3, 4].includes(mid - bass);
        const fifth = top - bass === 7;
        const score =
          blend(bass, mid) +
          blend(bass, top) +
          blend(mid, top) +
          (third ? 1.2 : 0) +
          (fifth ? 1.6 : 0) -
          0.13 * Math.abs(top - bass - 7);
        if (score > high) {
          high = score;
          best = [root, i, j];
        }
      }
    }
    return best;
  }

  // A simultaneous attack or a held harmony counts. A brief overlap
  // between consecutive melody notes shouldn't turn every reply into chords.
  function voicing(input) {
    const keys = input.keys;
    const midi = d => keys[7 + d];
    function heard(events) {
      if (!events) return [];
      for (let i = events.length - 1; i > 0; i--) {
        const n = events[i];
        const group = new Set([n.pitch]);
        for (let j = i - 1; j >= 0; j--) {
          const p = events[j],
            gap = n.t - p.t;
          if (gap <= 85 || (n.duration >= 125 && p.duration - gap >= 125)) group.add(p.pitch);
          if (group.size === 3) break;
        }
        if (group.size > 1) return [...group].map(midi);
      }
      return [];
    }
    const call = heard(input.history);
    const shape = call.length ? call : heard(input.backing);
    const rich = input.harmony === 'chords' || shape.length > 0;
    const first = (input.seed >>> 12) % 2;
    const second = 2 + ((input.seed >>> 15) % 2);
    const widths = rich ? [3, 1, 1, 1] : [1, 1, 1, 1];
    if (rich) widths[second] = input.harmony === 'chords' || shape.length === 3 ? 3 : 2;
    else widths[first] = (input.seed >>> 18) % 4 === 0 ? 3 : 2;
    const echoes = new Set();
    for (const a of shape) for (const b of shape) if (a < b) echoes.add((b - a) % 12);
    const degrees = keys.map((_, i) => i - 7);
    function choose(stack, offset, previous, logits, random) {
      const occupied = stack.map(midi);
      const backing = (input.backing || []).filter(n => n.t <= offset + 50 && n.t + n.duration > offset);
      const candidates = degrees.filter(d => !stack.includes(d));
      // Preserve the model's ordering without letting one very confident
      // prediction collapse a chord to a doubled note or a semitone.
      const strongest = Math.max(...candidates.map(logits));
      const scores = candidates.map(d => {
        const key = midi(d);
        let score = Math.max(-5, logits(d) - strongest) * 0.78;
        for (const p of occupied) {
          score += blend(p, key);
          if (echoes.has(Math.abs(p - key) % 12)) score += 0.8;
        }
        for (const n of backing) score += n.pitch === d ? -3 : 0.36 * blend(midi(n.pitch), key);
        if (previous !== undefined) score -= Math.min(1.8, 0.14 * Math.abs(key - midi(previous)));
        return score - 0.12 * Math.abs(d);
      });
      const peak = Math.max(...scores);
      const weights = scores.map(x => Math.exp((x - peak) / 0.85));
      let roll = random() * weights.reduce((a, b) => a + b, 0);
      for (let i = 0; i < weights.length; i++) if ((roll -= weights[i]) <= 0) return candidates[i];
      return candidates.at(-1);
    }
    return {size: index => widths[index] || 1, choose};
  }

  // The original listening examples predate the harmony control.
  const active = input => input.keys && ['auto', 'chords'].includes(input.harmony);
  return {chord, active, voicing};
})();
if (typeof module !== 'undefined') module.exports = SkyHarmony;
