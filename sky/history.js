// A bounded, in-memory score of the actual duet. Keep live notes and
// sounding replies. Replaying a loop never pushes a real exchange out.
const SkyHistory = (() => {
  'use strict';
  const music = typeof require === 'function' ? require('./music.js') : SkyMusic;
  const limit = 2048;
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

  // The timestamp is the onset, even for a chord released out of order.
  function flatten(phrase) {
    const events = [];
    for (const {offset, line} of phrase) {
      for (let i = 0; i < line.tones.length; i++) {
        const tone = line.tones[i],
          duration = (line.tones[i + 1]?.t ?? line.duration) - tone.t;
        if (duration >= 30 || line.tones.length === 1)
          events.push({...tone, t: offset + tone.t, duration});
      }
    }
    events.sort((a, b) => a.t - b.t);
    return events;
  }

  function session(changed) {
    let events = [],
      total = 0,
      serial = 0,
      lastTime = null;
    function delta(from = total - events.length) {
      const start = total - events.length;
      const at = clamp(from - start, 0, events.length);
      const notes = [];
      for (let i = at; i < events.length; i++) {
        const e = events[i];
        const dt = e.t - (events[i - 1]?.t ?? lastTime ?? e.t);
        notes.push([
          e.key,
          e.velocity,
          clamp(Math.round(e.duration / 20), 1, 511),
          e.entrance ?? clamp(Math.round(dt / 20), 0, 511),
          e.flower ? 8 : 0,
        ]);
      }
      return {from: start + at, notes};
    }
    function add(list, flower = false, strength = 1) {
      if (!list.length) return;
      const ids = [];
      let at = events.length;
      const velocity = clamp(Math.round(18 * strength), 4, 28);
      for (const {pitch, key, t, duration, entrance} of list) {
        const id = ++serial;
        ids.push(id);
        let i = events.length;
        while (i && events[i - 1].t > t) i--;
        // Keep the contour in scale degrees for motif recall, and the
        // pitch actually heard for later syncs to the transformer.
        // A generated first gap belongs to the model's musical time.
        // Keep the actual time for playback, interruptions and recall.
        events.splice(i, 0, {pitch, key: key ?? music.midi(pitch), t, duration, flower, velocity, id, entrance});
        at = Math.min(at, i);
        total++;
      }
      const from = total - events.length + at;
      if (events.length > limit) {
        lastTime = events[events.length - limit - 1].t;
        events = events.slice(-limit);
      }
      changed?.(delta(from));
      return ids;
    }
    function cut(id, time) {
      const at = events.findIndex(e => e.id === id);
      if (at < 0) return;
      const e = events[at];
      const duration = Math.max(20, time - e.t);
      if (duration >= e.duration) return;
      e.duration = duration;
      changed?.(delta(total - events.length + at));
    }
    // Retrieve a human motif from an earlier exchange. Compare contours
    // independent of key. Favour a matching opening and a different ending.
    // Include recent music from both sides in a second, chronological lane.
    function recall(since, current) {
      const earlier = events.filter(e => e.t < since);
      if (!earlier.length) return null;
      const recent = earlier.slice(-13);
      const phrases = [];
      let run = [];
      for (const e of earlier) {
        if (e.flower || (run.length && e.t - run[run.length - 1].t > 1500)) {
          if (run.length >= 2) phrases.push(run);
          run = [];
        }
        if (!e.flower) run.push(e);
      }
      if (run.length >= 2) phrases.push(run);
      let best = -Infinity,
        theme = [];
      const now = current.slice(-6);
      for (let i = 0; i < phrases.length; i++) {
        const line = phrases[i];
        const n = Math.min(6, line.length);
        for (let j = 0; j <= line.length - n; j++) {
          const candidate = line.slice(j, j + n);
          let score = Math.min(n, 4) * 0.18 + (0.18 * (i + 1)) / phrases.length;
          let same = n === now.length;
          for (let k = 1; k < Math.min(now.length, n); k++) {
            const a = candidate[k].pitch - candidate[k - 1].pitch;
            const b = now[k].pitch - now[k - 1].pitch;
            score += a === b ? 1.4 : Math.sign(a) === Math.sign(b) ? 0.48 : -0.16;
            same = same && a === b;
          }
          if (same) score -= 0.7;
          if (candidate[0].t < recent[0].t) score += 0.55;
          if (score > best) {
            best = score;
            theme = candidate;
          }
        }
      }
      function compact(line) {
        return line.map(({pitch, duration, t, flower}) => ({pitch, duration, t: t - line[0].t, flower}));
      }
      return {
        recent: compact(recent),
        theme: compact(theme),
        older: theme.length > 0 && theme[theme.length - 1].t < recent[0].t,
      };
    }
    return {
      add,
      cut,
      delta,
      recall,
      get size() {
        return events.length;
      },
      get lastTime() {
        return events[events.length - 1]?.t;
      },
      get lastWasFlower() {
        return !!events[events.length - 1]?.flower;
      },
      clear() {
        events = [];
        total = 0;
        lastTime = null;
      },
    };
  }
  return {limit, session, flatten};
})();
if (typeof module !== 'undefined') module.exports = SkyHistory;
