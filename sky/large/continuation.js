// Continue one musical part across the hand-off between the two flowers.
// The decoder sees its own predicted first time shift. The garden schedules
// that attack after the listening pause and preserves the following shifts.
const SkyContinuation = (() => {
  'use strict';
  const music = typeof require === 'function' ? require('../music.js') : SkyMusic;
  const piano = typeof require === 'function' ? require('../piano.js') : SkyPiano;
  const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

  function line(input) {
    const {beat, room, harmony, response} = input;
    const keys = input.keys || music.scale.keys;
    const notes = [];
    const grid = beat ? beat / 4 : 20;
    const vary = response === 'vary';
    const chords = harmony === 'chords';
    // One tap needn't become a full bar of identical attacks. With a
    // longer prompt, leave room for an entire sixteen-note continuation.
    const maxAttacks = clamp(input.history.length + 1, 4, 16);
    let seed = input.seed, offset = 0, attacks = 0, stack = [];

    // A chain of conditional maxima. No pitch, time, or repetition bonuses.
    // Vary samples only plausible pitches and keeps the predicted rhythm.
    function best(logits, allowed, sample = false) {
      let winner = -1;
      for (const k of allowed) if (winner < 0 || logits[k] > logits[winner]) winner = k;
      if (winner < 0) throw Error('No playable continuation');
      if (!sample) return winner;
      const candidates = allowed.filter(k => logits[k] >= logits[winner] - 2);
      const weights = candidates.map(k => Math.exp((logits[k] - logits[winner]) / 0.7));
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      let roll = seed / 4294967296 * weights.reduce((a,b) => a+b, 0);
      for (let i=0; i<candidates.length; i++) if ((roll -= weights[i]) < 0) return candidates[i];
      return winner;
    }
    const range = (lo, hi) => Array.from({length: hi-lo+1}, (_,i) => lo+i);
    function next(net, hidden) {
      // In Chords, ask for a triad on the opening and every fourth attack.
      // In Auto the model can predict a zero time shift for a chord tone.
      const triad = chords && (attacks - 1) % 4 === 0;
      const adding = triad && stack.length < 3;
      const canStack = harmony === 'auto' && stack.length < 3;
      let gap, end = false;
      const token = net.sample(hidden, (name, logits) => {
        if (name === 'delta_time') {
          if (adding) return 0;
          const first = !notes.length;
          const allowZero = !first && canStack;
          const bins = range(allowZero ? 0 : 1, logits.length - 1);
          const shift = best(logits, bins);
          if (first) return shift;
          if (!shift) return 0;
          gap = Math.max(1, Math.round(shift * 20 / grid)) * grid;
          // End on a rest instead of squeezing an attack into leftover time.
          if (offset + gap + 65 > room) end = true;
          else offset += gap;
          return Math.min(logits.length - 1, Math.round(gap / 20));
        }
        if (name === 'program') return 0;
        if (name === 'pitch') {
          if (gap || !notes.length) {
            attacks++;
            stack = [];
          }
          return best(logits, (input.piano || keys).filter(k => !stack.includes(k)), vary);
        }
        return best(logits, range(name === 'duration' ? 1 : 0,logits.length-1));
      });
      if (end) return {notes, token, done:true};
      const [key, velocity, ticks, delta] = token;
      stack.push(key);
      const note = {
        pitch: piano.degree(key, {keys}),
        ...(input.piano ? {key} : {}),
        offset,
        duration: clamp(ticks * 20, 65, room - offset),
        strength: clamp(velocity / 18, 0.38, 1.1),
        bend: notes.length % 2 ? -1 : 1,
        // Keep the predicted first gap when a sounded note is committed.
        ...(notes.length ? {} : {entrance: delta}),
      };
      notes.push(note);
      // Keep speculative tokens inside the attention cache's rollback margin.
      const complete = !chords || (attacks - 1) % 4 !== 0 || stack.length === 3;
      return {notes, token, done: complete && (attacks >= maxAttacks || notes.length >= 16)};
    }
    return {next};
  }
  return {line};
})();
if (typeof module !== 'undefined') module.exports = SkyContinuation;
