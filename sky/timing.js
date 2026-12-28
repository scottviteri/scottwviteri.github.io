// A turn is measured from human attacks and releases, in milliseconds.
// A model predicts the next *note*. The person may still want to play it.
const SkyTiming = (() => {
  'use strict';
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  function median(values) {
    const a = [...values].sort((x,y) => x-y);
    const i = a.length >> 1;
    return (a[i] + a[a.length - 1 - i]) / 2;
  }

  // The 90th percentile of MusicAr-L's next onset, conditional on moving
  // forward in time. Bin zero means another pitch in the same chord.
  function forecast(logits) {
    let peak = -Infinity;
    for (let i=1; i<logits.length; i++) peak = Math.max(peak, logits[i]);
    if (!Number.isFinite(peak)) return 0;
    let sum = 0;
    for (let i=1; i<logits.length; i++) sum += Math.exp(logits[i] - peak);
    let left = .9 * sum;
    for (let i=1; i<logits.length; i++) {
      left -= Math.exp(logits[i] - peak);
      if (left <= 0) return 20*i;
    }
    return 0;
  }

  // Group the fingers of a chord. A slide is one gesture, even if it
  // crosses several pitches. A ringing bass note can cover several taps.
  function attacks(phrase, scale) {
    const groups = [];
    for (const {line, start} of phrase) {
      let last = groups.at(-1);
      if (!last || start - last.at > 65) {
        last = {at: start, end: start, root: false};
        groups.push(last);
      }
      const tone = line.tones.at(-1);
      const key = tone.key ?? scale.midi(tone.pitch);
      last.root ||= key % 12 === scale.root;
      last.end = Math.max(last.end, start + line.duration);
    }
    return groups;
  }

  // Measure a gap in half beats. A quarter beat only counts beside another.
  // A lone short gap is more likely to be loose timing than a sixteenth.
  function halves(gaps, i, beat) {
    const short = d => Math.abs(2*d/beat - .5) < .14;
    return short(gaps[i]) && (short(gaps[i-1]) || short(gaps[i+1])) ? .5 : Math.round(2*gaps[i]/beat);
  }

  // Fit a beat to the most recent intervals, accepting subdivisions and
  // skipped beats. Unmetered phrases keep their own time.
  function pulse(groups) {
    const recent = groups.slice(-10);
    const gaps = recent.slice(1).map((n,i) => n.at - recent[i].at);
    let best = 0, score = 0;
    for (let candidate of gaps) {
      if (candidate < 105 || candidate > 1750) continue;
      while (candidate < 355) candidate *= 2;
      while (candidate > 820) candidate /= 2;
      let fit = 0;
      for (const [i,d] of gaps.entries()) {
        const units = halves(gaps,i,candidate);
        if (!units || units > 10) continue;
        const error = Math.abs(d - units*candidate/2);
        const weight = units === 2 ? 1 : units === 1 ? .9 : .7;
        fit += weight * Math.max(0, 1 - (error / (.14*candidate)) ** 2);
      }
      if (fit > score) {score = fit; best = candidate;}
    }
    if (!best || gaps.length < 2) return null;
    let units = 0, matched = 0;
    for (let i=gaps.length-1; i>=0; i--) {
      const n = halves(gaps,i,best);
      if (!n || n > 10 || Math.abs(gaps[i] - n*best/2) > best*.13) break;
      units += n;
      matched++;
    }
    if (matched < 2) return null;
    const first = recent[recent.length - 1 - matched].at;
    const beat = 2*(recent.at(-1).at - first)/units;
    // A pickup comes before the first beat. Count from wherever most of
    // these attacks fall.
    const falls = [1,0,0,0];
    let at = 0;
    for (let i=gaps.length-matched; i<gaps.length; i++) {
      at = (at + 2*halves(gaps,i,best)) % 4;
      falls[at]++;
    }
    return {beat, origin: first + falls.indexOf(Math.max(...falls))*beat/4};
  }

  function listen(phrase, release, scale, caution = 0, timing = 'auto') {
    const groups = attacks(phrase, scale);
    const grid = pulse(groups);
    const beat = grid?.beat ?? 540;
    const last = groups.at(-1);
    const onset = Math.max(...phrase.map(({start,line}) => start + line.tones.at(-1).t));
    const earlier = groups.slice(-9,-1);
    let end = groups[0].end, rest = 0;
    for (const g of groups.slice(1)) {
      rest = Math.max(rest, g.at - end);
      end = Math.max(end, g.end);
    }
    const held = last.end - last.at;
    const long = earlier.length >= 2 && held >= Math.max(.9*beat, 360,
      1.65*median(earlier.map(g => g.end-g.at)));
    const resolves = last.root && earlier.length >= 2 && !earlier.at(-1).root;
    // A held landing is a stronger invitation than a passing tonic.
    // With only a pickup or two, err on the side of another human note.
    let space = long ? (resolves ? .62 : .95)*beat + 270 :
      resolves ? Math.max(1420, 2.3*beat) : Math.max(1720, 2.8*beat);
    if (groups.length < 3) space = 1950;
    const priorRest = rest > beat ? Math.min(3650, rest + .6*beat) : 0;
    const room = Math.max(space, priorRest, caution);
    const extra = timing === 'patient' ? 2*beat : 0;
    const manual = timing === 'cue';
    function arrival(prediction = 0) {
      if (manual) return Infinity;
      // The model's delta is onset-to-onset. Never add the duration of
      // the held note to it. Leave time to resume at a predicted pickup.
      const predicted = onset + Math.min(3800, prediction) + .35*beat;
      const earliest = Math.max(release + room, predicted) + extra;
      if (!grid) return earliest;
      return grid.origin + Math.ceil((earliest-grid.origin)/beat - 1e-6)*beat;
    }
    return {release, grid, manual, arrival, at: arrival()};
  }

  return {listen, forecast};
})();
if (typeof module !== 'undefined') module.exports = SkyTiming;
