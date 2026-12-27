// Map the next-note distributions to a playable, interruptible gesture.
// The instrument supplies the entrance and the duration of the turn.
// In Loop the model chooses among sixteenth-note subdivisions.
const SkyLine = (() => {
  'use strict';
  const music = typeof require === 'function' ? require('../music.js') : SkyMusic;
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const range = (a, b) => Array.from({length: 1 + b - a}, (_, i) => a + i);

  function line(input) {
    // The worker has its own realm. Use the exact keys from this turn,
    // including custom scales, for both pitch logits and token feedback.
    const keys = input.keys || music.scale.keys;
    let {seed, room, beat, backing, previous, history, entry} = input;
    const dice = () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    const side = dice() < 0.5 ? -1 : 1;
    const grid = beat ? beat / 4 : 20;
    const notes = [];
    const question = input.intent !== 'answer';
    const end = room * (0.77 + 0.17 * dice());
    const parts = input.past?.theme || [];
    const center = history.length ? history[history.length - 1].pitch : 0;
    const gaps = [];
    for (let i = 1; i < history.length; i++) {
      const gap = history[i].t - history[i - 1].t;
      if (gap >= 110 && gap <= 840) gaps.push(gap);
    }
    const pulse = beat ? beat / 2 : gaps.length ? gaps.sort((a, b) => a - b)[gaps.length >> 1] : 300;
    function choose(options, score) {
      const logP = options.map(score);
      const high = Math.max(...logP);
      if (!Number.isFinite(high)) throw Error('No playable choices');
      const p = logP.map(x => Math.exp(x - high));
      let total = dice() * p.reduce((x, y) => x + y, 0);
      for (let i = 0; i < p.length; i++) if ((total -= p[i]) < 0) return options[i];
      return options[options.length - 1];
    }
    function next(net, hidden) {
      const i = notes.length;
      const last = notes[i - 1];
      let offset = 0;
      const token = net.sample(hidden, (name, logits, partial) => {
        if (name === 'program') return 8;
        if (name === 'delta_time') {
          // The first attack belongs to the live clock. Later attacks
          // follow the network. Coalesce nearby 20 ms bins on a loop.
          if (!i) return clamp(Math.round(entry / 20), 0, 511);
          const minTicks = beat ? 1 : 6;
          const maxTicks = Math.floor(
            Math.min(beat ? beat * 1.5 : 760, room - last.offset - 81) / grid + 1e-8
          );
          const ticks = choose(range(minTicks, maxTicks), k => {
            const time = k * grid,
              dt = Math.round(time / 20);
            const radius = beat ? Math.max(1, Math.floor(grid / 40)) : 0;
            let quality = logits[dt];
            for (let d = 1; d <= radius; d++) {
              quality = Math.max(quality, Math.max(logits[dt - d], logits[dt + d]) - 0.28 * d);
            }
            const ratio = time / pulse;
            const regular = Math.min(Math.abs(1 - ratio), Math.abs(2 - ratio), Math.abs(0.5 - ratio));
            return quality / 1.03 - 0.9 * regular - (time < 155 ? 0.6 : 0) + (beat && k % 2 === 0 ? 0.16 : 0);
          });
          offset = (Math.round(last.offset / grid) + ticks) * grid;
          return Math.round((ticks * grid) / 20);
        }
        if (name === 'pitch') {
          // Keep a shared key and the flower's own register, softening
          // the likelihood of exact copies, collisions and awkward leaps.
          const other = backing.filter(n => Math.abs(n.t - offset) < 85);
          return choose(keys, key => {
            const d = keys.indexOf(key) - 7;
            const leap = last ? Math.abs(d - last.pitch) : Math.abs(d - center);
            const same = d === last?.pitch;
            let bonus = -0.47 * Math.max(0, leap - (last ? 3 : 5)) - 0.42 * Math.max(0, Math.abs(d) - 5);
            if (same) bonus -= notes[i - 2]?.pitch === d ? 6 : 1.8;
            if (previous[i] === d) bonus -= 0.48;
            if (other.some(n => n.pitch === d)) bonus -= 1.65;
            if (last && parts[i] && d - last.pitch === parts[i].pitch - parts[i - 1].pitch)
              bonus += question ? 0.58 : 0.22;
            if (!question && i && history[i] && d - last.pitch === history[i].pitch - history[i - 1].pitch)
              bonus += 0.42;
            if (!i && d === center && history.length) bonus -= 0.69;
            const temp = question ? 1.13 : 1.02;
            return logits[key] / temp + bonus;
          });
        }
        if (name === 'duration') {
          const max = Math.min(42, Math.floor((room - offset) / 20));
          return choose(range(4, max), k => logits[k] - 0.35 * Math.max(0, (k * 20) / pulse - 1.6));
        }
        return choose(range(6, 28), k => logits[k] - 0.08 * Math.abs(k - 18));
      });
      const [key, velocity, ticks] = token;
      if (last) last.duration = Math.min(last.duration, offset - last.offset + 80);
      notes.push({
        pitch: keys.indexOf(key) - 7,
        offset,
        duration: ticks * 20,
        strength: clamp(0.51 + velocity * 0.023, 0.68, 1.1),
        bend: side * (i % 2 ? -1 : 1),
      });
      const stop =
        notes.length >= 8 ||
        room - offset < 81 + (beat ? grid : 120) ||
        (i >= 2 && offset + ticks * 13 >= end);
      return {notes, token, done: stop};
    }
    return {next};
  }
  return {line};
})();
if (typeof module !== 'undefined') module.exports = SkyLine;
