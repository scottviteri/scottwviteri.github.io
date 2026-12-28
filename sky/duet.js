// The partner listens for both the shape and the spacing of a phrase.
// A question borrows the opening intervals, then finds its own ending.
// The caller supplies the available time, so a question always leaves room.
const SkyDuet = (() => {
  const bound = (n, lo, hi) => Math.max(lo, Math.min(n, hi));
  function question(phrase, room, beat, random = Math.random) {
    const pick = values => values[Math.floor(random() * values.length)];
    const motif = [];
    for (const {line, offset} of phrase) {
      for (const tone of line.tones) motif.push({pitch: tone.pitch, t: offset + tone.t});
    }
    motif.sort((a,b) => a.t - b.t);
    const notes = [];
    for (const p of motif) {
      if (!notes.length || p.t - notes[notes.length-1].t >= 115) notes.push(p);
    }
    const source = notes.slice(-5);
    const pulse = beat || (source.length > 1 ?
      bound(2 * (source[source.length-1].t - source[0].t) / (source.length - 1), 370, 740) : 560);
    // A short pickup, a breath, and an unresolved last note. In a loop
    // the grid stays fixed even as the shape of the melody changes.
    const rhythms = [[0, .5, 1.5, 2], [0, .75, 1, 2], [0, .5, 1, 1.5, 2.5],
      [0, 1, 1.5, 2.25], [0, .5, 1.5], [0, .25, 1], [0, .5, 1], [0, .75, 1]];
    // Shorten the motif by choosing fewer beats, keeping every attack
    // on a sixteenth-note subdivision of the player's actual tempo.
    const fitting = rhythms.filter(r => (r[r.length-1] + .63) * pulse <= room);
    const rhythm = pick(fitting.slice(0, 4));
    let pitch = source.length ? bound(-source[0].pitch, -4, 4) : pick([-2, 0, 1, 3]);
    const side = pick([-1, 1]);
    return rhythm.map((at,i) => {
      const last = i === rhythm.length - 1;
      if (i) {
        const delta = source[i] && source[i-1].pitch - source[i].pitch;
        let step = last ? pick([1, 2, -2]) : delta ? bound(delta, -3, 3) : pick([1, 2, -1, -2]);
        if (Math.abs(pitch + step) > 5) step = -step;
        pitch += step;
      }
      return {pitch, offset: at * pulse, duration: (last ? .63 : (rhythm[i+1] - at) * .68) * pulse,
        bend: side * (i % 2 ? -1 : 1)};
    });
  }

  // Timeline in milliseconds. Never use the end of a voice, an animation
  // frame or the previous wrap as the origin of a new pass.
  function timeline(beats, bpm) {
    const beat = 60000 / bpm, period = beats * beat;
    let origin = null, nextBeat = 0, counted = false;
    const entries = [];
    function start(now, count = 0) {
      if (origin !== null) return;
      origin = now + count * beat;
      nextBeat = -count;
      counted = count > 0;
    }
    function position(now) {
      if (origin === null) return {pass: -1, elapsed: 0, left: period, beat: 0};
      const t = now - origin;
      const pass = Math.floor(t / period);
      const elapsed = t - pass * period;
      return {pass, elapsed, left: t < 0 ? -t : period - elapsed, beat: Math.floor((t < 0 ? t : elapsed) / beat)};
    }
    function record(line, now, layer) {
      if (origin === null) start(now);
      // Hands land a little ahead of the beat they were counted into.
      if (now >= origin - 100) now = Math.max(now, origin);
      const {pass, elapsed} = position(now);
      if (pass < 0 || (pass > 0 && !layer)) return;
      const entry = {line, offset: elapsed, next: pass + 1};
      entries.push(entry);
      return entry;
    }
    function due(now, horizon, onBeat, onNote) {
      if (origin === null) return;
      // Skip stale notes after a long frame instead of bursting on wake.
      nextBeat = Math.max(nextBeat, Math.ceil((now - origin - 100) / beat));
      while (origin + nextBeat * beat <= horizon) {
        onBeat(nextBeat, origin + nextBeat * beat);
        nextBeat++;
      }
      for (const entry of entries) {
        const base = origin + entry.offset;
        entry.next = Math.max(entry.next, Math.ceil((now - base - 100) / period));
        const at = base + entry.next * period;
        if (at <= horizon) {
          onNote(entry, at);
          entry.next++;
        }
      }
    }
    return {beats, bpm, beat, period, entries, start, position, record, due,
      get origin() {return origin;}, get counted() {return counted;}};
  }

  function opening(choice, random = Math.random) {
    if (choice === 'either') return random() < .5 ? 'flower' : 'me';
    return choice;
  }

  return {question, timeline, opening};
})();

if (typeof module !== "undefined") module.exports = SkyDuet;
