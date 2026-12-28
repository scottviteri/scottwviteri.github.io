// Painting coordinates are in pixels relative to the central drop. Sound
// uses scale degrees instead, so replay survives resizing and rotation.
const SkyRain = (() => {
  const flowers = [{x: -310, y: 140}, {x: 206, y: -174}];
  const clamp = u => Math.max(0, Math.min(1, u));
  const smooth = u => { u = clamp(u); return u * u * (3 - 2 * u); };

  // The portrait sheet is turned ninety degrees counterclockwise.
  function toPaper(x, y, portrait) {
    return portrait ? {x: -y, y: x} : {x, y};
  }
  function toScreen(p, portrait) {
    return portrait ? {x: p.y, y: -p.x} : p;
  }

  function flower(point, direction) {
    return (point.x - point.y * .61 < 0) === (direction > 0) ? 0 : 1;
  }

  // Fifteen equal-height keys. A little hysteresis prevents vibrato from
  // an unsteady finger resting on the boundary between two keys.
  function degree(y, height, last) {
    const d = -15 * y / height;
    if (Math.abs(d - last) < .61) return last;
    return Math.max(-7, Math.min(7, Math.round(d))) || 0;
  }

  function begin(point, pitch, pan) {
    const seed = {...point, t: 0};
    return {path: [seed], tones: [{t: 0, pitch}], beads: [seed], pan, duration: 0, distance: 0};
  }

  // The drawing is sampled spatially. Pitch changes bend the existing
  // sound. Only starting a new line can articulate a new note.
  function add(line, point, pitch, time, final = false) {
    const a = line.path[line.path.length - 1];
    const t = Math.max(a.t, time);
    const changed = line.tones[line.tones.length - 1].pitch !== pitch;
    if (changed) line.tones.push({pitch, t});
    const distance = Math.hypot(a.x - point.x, a.y - point.y);
    if (distance < 1 || (!changed && !final && distance < 18 && t - a.t < 14)) return changed;
    const steps = Math.min(48, Math.ceil(distance / 19));
    for (let i = 1; i <= steps; i++) {
      const u = i / steps;
      const p = {x: a.x + u * (point.x - a.x), y: a.y + u * (point.y - a.y), t: a.t + u * (t - a.t)};
      line.path.push(p);
      line.distance += distance / steps;
      if (line.distance >= 32) {
        line.beads.push(p);
        line.distance %= 32;
      }
    }
    line.duration = t;
    return changed;
  }

  function finish(line, duration) {
    const end = line.path[line.path.length - 1];
    if (line.beads[line.beads.length - 1] !== end) line.beads.push(end);
    line.duration = Math.max(65, duration, end.t, line.tones[line.tones.length - 1].t);
  }

  function mirror(line, reflect) {
    const flip = p => ({x: -p.x, y: -p.y, t: p.t});
    const tones = line.tones.map(({t,pitch,key}) =>
      key === undefined ? {t, pitch: -pitch} : {t, ...reflect(key)});
    return {...line, path: line.path.map(flip), beads: line.beads.map(flip), tones, pan: -line.pan};
  }

  // Keep the pivot fixed and every corner in view throughout a half turn.
  function framing(w, h, angle) {
    if (h > w) [w, h] = [h, w];
    const dx = 769, dy = 559, r = Math.hypot(dx, dy);
    const a = Math.abs(Math.sin(angle)), b = Math.abs(Math.cos(angle));
    const x = a * dx >= b * dy ? r : dx * b + dy * a;
    const y = a * dy >= b * dx ? r : dy * b + dx * a;
    return Math.min(w * .49 / x, h * .493 / y);
  }

  return {flowers, clamp, smooth, toPaper, toScreen, flower, degree, begin, add, finish, mirror, framing};
})();

if (typeof module !== "undefined") module.exports = SkyRain;
