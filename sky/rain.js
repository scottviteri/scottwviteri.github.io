// Coordinates are in pixels of the original painting, relative to the drop.
// A recorded gesture keeps screen coordinates when the paper turns. Its
// reflection exchanges the flowers, both in the score and in the painting.
const SkyRain = (() => {
  const flowers = [{x: -310, y: 140}, {x: 206, y: -174}];
  const responseDelay = 760;
  const maxDuration = 8000;
  const clamp = u => Math.max(0, Math.min(1, u));
  const smooth = u => { u = clamp(u); return u * u * (3 - 2 * u); };

  // The portrait sheet is turned ninety degrees counterclockwise so the
  // complete painting fits. Store paths on the paper, pitch them on screen.
  function toPaper(x, y, portrait) {
    return portrait ? {x: -y, y: x} : {x, y};
  }
  function toScreen(p, portrait) {
    return portrait ? {x: p.y, y: -p.x} : p;
  }

  function begin(x, y) {
    const seed = {x, y, t: 0};
    return {path: [seed], notes: [seed], beads: [seed], duration: 0, distance: 0};
  }

  // Interpolate long gaps between touch events. Beads have spatial spacing,
  // notes have temporal spacing, and the reply reads exactly the same clock.
  function add(line, x, y, time, final = false) {
    const a = line.path[line.path.length - 1];
    const distance = Math.hypot(a.x - x, a.y - y);
    if (distance < 1 || (!final && distance < 18 && time - a.t < 14)) return;
    const steps = Math.min(48, Math.ceil(distance / 19));
    const t = Math.max(a.t, time);
    for (let i = 1; i <= steps; i++) {
      const u = i / steps;
      const p = {x: a.x + u * (x - a.x), y: a.y + u * (y - a.y), t: a.t + u * (t - a.t)};
      line.path.push(p);
      line.distance += distance / steps;
      if (line.distance >= 32) {
        line.beads.push(p);
        line.distance %= 32;
      }
    }
    line.duration = t;
    const last = line.notes[line.notes.length - 1];
    const dt = t - last.t;
    if (dt >= 92 && (dt >= 205 || Math.hypot(x - last.x, y - last.y) > 41)) {
      line.notes.push(line.path[line.path.length - 1]);
    }
  }

  function finish(line, t) {
    const end = line.path[line.path.length - 1];
    if (line.beads[line.beads.length - 1] !== end) line.beads.push(end);
    line.duration = Math.max(280, Math.min(t, end.t + 220));
  }

  function performanceOf(line, start, direction, live = false) {
    const first = line.path[0];
    // The separating line goes through the pivot, so the same first touch
    // on opposite turns always selects opposite voices.
    const lead = (first.x - first.y * .61 < 0) === (direction > 0) ? 0 : 1;
    return {line, start, direction, lead, live, next: [0, 0]};
  }

  function phase(duet, now) {
    const elapsed = now - duet.start;
    const {duration} = duet.line;
    const reply = elapsed - duration - responseDelay;
    return {elapsed, reply, total: duration * 2 + responseDelay + 1910};
  }

  function sample() {
    const line = begin(-310, 140);
    for (let i = 1; i <= 125; i++) {
      const u = i / 125;
      const x = -310 - 244 * Math.sin(2 * Math.PI * u) - 91 * Math.sin(4 * Math.PI * u) + 277 * u;
      const y = 140 - 295 * Math.sin(Math.PI * u) + 124 * Math.sin(4 * Math.PI * u) - 134 * u;
      add(line, x, y, i * 16);
    }
    finish(line, 2000);
    return line;
  }

  // Keep the pivot fixed and every corner in view throughout a half turn.
  // Once the far corner crosses an axis, hold its maximum extent.
  function framing(w, h, angle) {
    if (h > w) [w, h] = [h, w];
    const dx = 769, dy = 559, r = Math.hypot(dx, dy);
    const a = Math.abs(Math.sin(angle)), b = Math.abs(Math.cos(angle));
    const x = a * dx >= b * dy ? r : dx * b + dy * a;
    const y = a * dy >= b * dx ? r : dy * b + dx * a;
    return Math.min(w * .49 / x, h * .493 / y);
  }

  return {flowers, clamp, smooth, toPaper, toScreen, begin, add, finish, performanceOf, phase, sample,
    framing, responseDelay, maxDuration};
})();

if (typeof module !== "undefined") module.exports = SkyRain;
