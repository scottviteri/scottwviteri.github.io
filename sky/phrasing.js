// The model predicts silence, hold, or one of the garden's 15 notes on
// each sixteenth. Phrase lengths, interruption and the audio clock belong
// to the instrument. No audio or touch events ever go to a server.
const SkyPhrasing = (() => {
  'use strict';
  const Q = typeof require === 'function' ? require('./quartet.js') : Quartet;
  const harmony = typeof require === 'function' ? require('./harmony.js') : SkyHarmony;
  const {clamp, stateOf, degree} = Q;
  function dice(seed) {
    return () => {
      seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
      return seed / 4294967296;
    };
  }
  function pulse(events) {
    const gaps = [];
    for (let i = 1; i < events.length; i++) {
      let d = events[i].t - events[i - 1].t;
      if (d < 95 || d > 1450) continue;
      while (d < 370) d *= 2;
      while (d > 790) d /= 2;
      gaps.push(d);
    }
    gaps.sort((a, b) => a - b);
    return gaps.length ? gaps[gaps.length >> 1] : 560;
  }
  // One stream per part in the score. Give simultaneous notes to the bass
  // in the repeating part and the top line in the human's live reply.
  function grid(events, step, size, bass = false) {
    const slots = new Uint8Array(size);
    const ordered = events.slice().sort((a, b) => a.t - b.t);
    for (const e of ordered) {
      if (e.t < 0 || e.t >= size * step) continue;
      const at = Math.min(size - 1, Math.round(e.t / step));
      const key = clamp(e.pitch + 8, 1, 15);
      if (slots[at] > 0 && slots[at] < 16 && (bass ? slots[at] < key : slots[at] > key)) continue;
      slots[at] = key;
      const end = Math.min(size, Math.max(at + 1, Math.round((e.t + e.duration) / step)));
      for (let i = at + 1; i < end; i++) slots[i] = key + 15;
    }
    // Do not resurrect a note buried under a newer one.
    for (let i = 0; i < size; i++) {
      if (slots[i] > 15 && (!i || !slots[i - 1] || degree(slots[i]) !== degree(slots[i - 1]))) slots[i] = 0;
    }
    return slots;
  }

  // Fit earlier music into the same 64-step input budget as training.
  // Leave the current turn intact. Collapse the long rests between turns,
  // preserving attack spacing within each. Keep the flower in its own part.
  function prelude(past, step, room) {
    const result = [];
    if (!past || room <= 0) return result;
    function append(notes, limit) {
      if (!notes.length || limit < 1) return;
      let t = 0;
      const compact = notes.map((note, i) => {
        if (i) t += Math.min(step * 4, note.t - notes[i - 1].t);
        return {...note, t};
      });
      const length = Math.ceil(t / step) + 2;
      const human = grid(
        compact.filter(n => !n.flower),
        step,
        length
      );
      const flower = grid(
        compact.filter(n => n.flower),
        step,
        length
      );
      for (let j = Math.max(0, length - limit); j < length; j++) result.push([human[j], flower[j]]);
    }
    if (past.older) append(past.theme, Math.min(16, Math.floor(room / 2)));
    append(past.recent, Math.min(32, room - result.length));
    return result;
  }

  function context(request) {
    const history = request.history || [],
      backing = request.backing || [];
    const inLoop = Boolean(request.beats);
    const step = (request.beat || request.pulse || pulse(history)) / 4;
    const length = inLoop
      ? request.beats * 4
      : Math.max(1, Math.ceil(Math.max(0, ...history.map(e => e.t + e.duration)) / step));
    const fixed = inLoop ? grid(backing, step, length, true) : null;
    const human = grid(history, step, length);
    let from = 0,
      to = length;
    if (!history.length) from = inLoop ? Math.max(0, length - 8) : length;
    else {
      // Keep an answer audible in the hidden state even if it came early
      // in the last pass. Skip long silences before the next downbeat.
      while (to > 2 && !human[to - 1] && !human[to - 2] && !human[to - 3]) to--;
      while (from < to && !human[from]) from++;
      from = Math.max(from, to - 64);
    }
    const motif = (history.length ? history : backing).map(e => e.pitch).slice(-12);
    const center = motif.length ? motif.reduce((a, b) => a + b, 0) / motif.length : 0;
    const count = Math.max(3, Math.floor(request.room / step));
    const source = center < 0 ? 3 : 1;
    const answering = request.intent === 'answer' && !inLoop;
    // On an answering turn the call can serve as an unplayed second
    // voice. Line up its last phrase with the start of the reply.
    const call = new Uint8Array(count);
    if (answering) call.set(human.slice(Math.max(from, to - count), to));
    return {
      step,
      scaleSize: request.scaleSize || 5,
      length,
      fixed,
      human,
      from,
      to,
      center,
      motif,
      count,
      source,
      answering,
      call,
      phase: inLoop ? 0 : history.length ? to % 16 : 0,
      previous: request.previous || [],
      earlier: prelude(request.past, step, 64 - (to - from)),
      theme: request.past?.theme.map(e => e.pitch) || [],
    };
  }

  function prime(net, c, role) {
    let prev = 31;
    const m = net.blank();
    for (let i = 0; i < c.earlier.length; i++) {
      const [human, flower] = c.earlier[i];
      net.step(m, prev, flower, (c.from + i - c.earlier.length + 64) % 16, role);
      prev = human;
    }
    for (let t = c.from; t < c.to; t++) {
      net.step(m, prev, c.fixed ? c.fixed[t] : 31, t % 16, role);
      prev = c.human[t];
    }
    return {m, prev, role};
  }

  // Sample one note stream from the recurrent model. Prevent illegal
  // holds, gently limit very wide leaps, and leave room for a player.
  function sample(net, c, start, random, temp) {
    const m = net.clone(start.m);
    let prev = start.prev,
      last = null,
      repeated = 0;
    const notes = [];
    const mass = new Float64Array(17);
    for (let t = 0; t < c.count; t++) {
      const other = c.fixed ? c.fixed[t % c.length] : 31;
      const z = net.step(m, prev, other, (t + c.phase) % 16, start.role);
      let sum = 0;
      const attack =
        (!notes.length && t >= Math.min(2, Math.floor(c.count / 5))) ||
        (notes.length === 1 && t === c.count - 3);
      for (let a = 0; a < 17; a++) {
        if ((a === 1 && (!notes.length || !prev)) || (a < 2 && attack)) {
          mass[a] = 0;
          continue;
        }
        let bonus = 0;
        if (a >= 2) {
          const pitch = a - 9;
          if (last !== null) {
            bonus -= Math.max(0, Math.abs(pitch - last) - 4) * 0.8;
            if (pitch === last) bonus -= 0.46 + 0.85 * repeated;
          }
          if (other > 0 && other < 31 && pitch === degree(other)) bonus -= 1.4;
          if (Math.abs(pitch) > 5) bonus -= 0.65;
        } else if (a === 1 && notes.length && notes[notes.length - 1].ticks > 4) bonus -= 0.9;
        else if (a === 0 && !notes.length) bonus -= 0.95;
        const v = Math.exp(clamp(z[a] / temp + bonus, -50, 50));
        mass[a] = v;
        sum += v;
      }
      let roll = random() * sum,
        action = 0;
      while (action < 16 && (roll -= mass[action]) >= 0) action++;
      prev = stateOf(action, prev);
      if (action === 1) notes[notes.length - 1].ticks++;
      if (action < 2) continue;
      const pitch = action - 9;
      repeated = pitch === last ? repeated + 1 : 0;
      last = pitch;
      notes.push({t, ticks: 1, pitch});
    }
    return notes;
  }

  // Rank a few different continuations. Neural probabilities create the
  // notes and rhythm. The ranking favours a recognizable interval, space,
  // independent attacks, and a different ending from the previous turn.
  function quality(notes, c) {
    const n = notes.length;
    if (n < 2) return -100;
    const unique = new Set(notes.map(p => p.pitch)).size;
    const end = notes[n - 1];
    let score = -0.57 * Math.abs(n - clamp(c.count * 0.34, 3, 7)) - 0.5 * notes[0].t;
    if (unique < 2) score -= 7;
    if (unique === 2 && n >= 5) score -= 1;
    if (end.t < c.count * 0.48) score -= 1.8;
    if (end.ticks > 1) score += 0.27;
    const motif = new Set();
    for (let i = 1; i < c.motif.length; i++) motif.add(c.motif[i] - c.motif[i - 1]);
    const remembered = new Set();
    for (let i = 1; i < c.theme.length; i++) remembered.add(c.theme[i] - c.theme[i - 1]);
    let borrowed = 0,
      familiar = 0,
      collisions = 0;
    for (let i = 0; i < n; i++) {
      const p = notes[i],
        x = c.fixed ? c.fixed[p.t % c.length] : 0;
      if (x && x <= 15) collisions++;
      if (x && p.pitch === degree(x)) score -= 0.9;
      if (c.answering && c.call[p.t] > 0 && c.call[p.t] <= 15) score += 0.72;
      if (c.previous[i] === p.pitch) score -= 0.34;
      if (i) {
        const delta = p.pitch - notes[i - 1].pitch;
        if (delta && motif.has(delta)) borrowed++;
        if (delta && remembered.has(delta)) familiar++;
        if (!delta) score -= 0.42;
        score -= 0.35 * Math.max(0, Math.abs(delta) - 3);
      }
    }
    if (c.previous.length === n && notes.every((p, i) => p.pitch === c.previous[i])) score -= 6;
    // A lead leaves a question open. An answer has a stronger preference
    // for the rhythm and intervals the player just used.
    if (!c.answering && end.pitch % c.scaleSize !== 0) score += 0.32;
    return (
      score +
      (c.answering ? 0.89 : 0.47) * Math.min(2, borrowed) +
      (c.answering ? 0.39 : 0.73) * Math.min(2, familiar) -
      0.46 * collisions
    );
  }

  // Quartet learned ordered pairs of instruments. Let another part
  // listen to the chosen line tick by tick, including its rests and ties.
  // Each accompanying player keeps a separate recurrent state.
  function accompany(net, request, c, best, melody, random) {
    const voices = harmony.voicing(request);
    const result = melody.slice();
    const other = new Uint8Array(c.count);
    for (const {pitch, t, ticks} of best) {
      other[t] = pitch + 8;
      other.fill(pitch + 23, t + 1, t + ticks);
    }
    // A low melody is paired with upper strings, a high one with lower.
    const low = best[0].pitch < 0;
    const parts = (low ? [3, 8] : [15, 10]).map(role => prime(net, c, role));
    let i = 0;
    for (let t = 0; t < c.count && i < best.length; t++) {
      const hit = best[i].t === t;
      const width = hit ? voices.size(i) : 1;
      const stack = [best[i].pitch];
      for (const [j, part] of parts.entries()) {
        const z = net.step(part.m, part.prev, other[t], (c.phase + t) % 16, part.role);
        if (j + 1 >= width) {
          part.prev = t < part.until ? part.pitch + 23 : 0;
          continue;
        }
        const n = melody[i];
        const pitch = voices.choose(stack, n.offset, part.pitch, d => z[d + 9], random);
        stack.push(pitch);
        part.pitch = pitch;
        part.prev = pitch + 8;
        part.until = t + best[i].ticks;
        result.push({...n, pitch, bend: j ? n.bend : -n.bend, strength: n.strength * (j ? 0.58 : 0.68)});
      }
      if (hit) i++;
    }
    return result.sort((a, b) => a.offset - b.offset);
  }

  function plan(net, request) {
    const c = context(request),
      random = dice(request.seed);
    const paired = c.source === 3 ? [3, 8] : [11, 1];
    const starts = [];
    function voices(context, roles) {
      for (const role of roles) starts.push({context, start: prime(net, context, role)});
    }
    voices(c, c.fixed ? paired : [4, 9]);
    if (c.answering) voices({...c, fixed: c.call, from: 0, to: 0, phase: 0, length: c.count}, paired);
    let best = null,
      top = -Infinity;
    for (let i = 0; i < 12; i++) {
      const {context, start} = starts[i % starts.length];
      const line = sample(net, context, start, random, 0.94 + 0.2 * random());
      const rank = quality(line, c) + random() * 0.95;
      if (rank > top) {
        best = line;
        top = rank;
      }
    }
    const side = random() < 0.5 ? -1 : 1;
    const melody = best.map(({pitch, t, ticks}, i) => ({
      pitch,
      offset: c.step * t,
      duration: Math.min(request.room - c.step * t, c.step * ticks * (i === best.length - 1 ? 0.96 : 0.84)),
      bend: side * (i % 2 ? -1 : 1),
      strength: (t % 4 === 0 ? 0.94 : 0.79) + random() * 0.09,
    }));
    return harmony.active(request) ? accompany(net, request, c, best, melody, random) : melody;
  }
  return {plan, context, dice};
})();
if (typeof module !== 'undefined') module.exports = SkyPhrasing;
