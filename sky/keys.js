// A physical key owns its voices until release, even if the range moves
// underneath it. Each voice uses the same path as a finger on the painting.
const SkyKeys = (() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const letters = 'ASDFGHJK';
  function attach(play, release, available) {
    const board = $('keyboard'),
      toggle = $('keys-toggle'),
      pedal = $('pedal');
    const visible = matchMedia('(min-width: 760px) and (min-height: 521px) and (any-pointer: fine)');
    const groups = new Map(),
      shifts = new Set(),
      pads = new Map();
    let range = 1,
      latch = false,
      open = null,
      dynamics = '';
    const sustaining = () => latch || shifts.size > 0;

    function show() {
      const fits = visible.matches && !document.body.classList.contains('side-play');
      toggle.hidden = !fits;
      board.hidden = !fits || !(open ?? innerHeight >= 580);
      toggle.setAttribute('aria-expanded', String(!board.hidden));
    }
    visible.addEventListener('change', show);
    toggle.onclick = () => {
      open = board.hidden;
      show();
    };

    function finish(id, cancelled = false) {
      const group = groups.get(id);
      if (!group) return;
      groups.delete(id);
      for (const voice of group.voices) release(voice, cancelled);
      group.pad?.classList.remove('held', 'sustained');
    }
    function lift(id, cancelled = false) {
      const group = groups.get(id);
      if (!group) return;
      if (!cancelled && sustaining()) {
        group.lifted = true;
        group.pad?.classList.add('sustained');
      } else finish(id, cancelled);
    }
    function sustain() {
      pedal.setAttribute('aria-pressed', String(sustaining()));
      if (!sustaining()) for (const [id, g] of groups) if (g.lifted) finish(id);
    }
    pedal.onclick = () => {
      latch = !latch;
      sustain();
    };

    function strike(id, code) {
      const item = pads.get(code);
      const pitches = item?.pitches || [0];
      if (groups.has(id)) finish(id);
      // A fresh attack takes precedence over the oldest pedal-held key.
      for (const [key, g] of groups) {
        if (available() >= pitches.length) break;
        if (g.lifted) finish(key);
      }
      if (available() < pitches.length) return;
      const voices = pitches.map(() => Symbol());
      const now = performance.now();
      groups.set(id, {voices, pad: item?.pad});
      item?.pad.classList.add('held');
      const chord = pitches.length > 1;
      const gain = dynamics === 'ArrowUp' ? 1.35 : dynamics === 'ArrowDown' ? 0.46 : 1;
      pitches.forEach((pitch, i) => play(voices[i], pitch, chord ? -1 : 1, now, gain * (chord ? 0.72 : 1)));
    }
    function make(code, label, bank) {
      const pad = document.createElement('button');
      const pointer = e => code + ':' + e.pointerId;
      const cap = document.createElement('kbd'),
        names = document.createElement('span');
      cap.textContent = label;
      pad.append(cap, names);
      pad.setAttribute('aria-keyshortcuts', label);
      pad.dataset.key = label;
      pads.set(code, {pad, names});
      pad.onpointerdown = e => {
        if (e.button !== 0) return;
        pad.setPointerCapture(e.pointerId);
        strike(pointer(e), code);
      };
      pad.onpointerup = e => lift(pointer(e));
      pad.onpointercancel = e => lift(pointer(e), true);
      pad.onlostpointercapture = e => {
        if (!groups.get(pointer(e))?.lifted) lift(pointer(e), true);
      };
      pad.onclick = e => {
        if (e.detail !== 0) return;
        strike(code, code);
        lift(code);
      };
      $(bank).appendChild(pad);
    }
    for (let i = 0; i < 8; i++) {
      make('Digit' + (i + 1), String(i + 1), 'chords');
      make('Key' + letters[i], letters[i], 'singles');
    }
    function label() {
      const scale = SkyMusic.scale;
      for (const [code, item] of pads) {
        const chord = code.startsWith('Digit');
        const pitches = chord
          ? SkyHarmony.chord(scale, +code.at(-1) - 1)
          : [letters.indexOf(code.at(-1)) + [-7, -3, 0][range]];
        item.pitches = pitches;
        const notes = pitches.map(scale.name);
        item.names.textContent = chord ? notes.map(n => n.slice(0, -1)).join(' ') : notes[0];
        item.pad.classList.toggle('root', pitches[0] % scale.size === 0);
        item.pad.title = code.at(-1) + ' · ' + notes.join(' + ');
        item.pad.setAttribute('aria-label', item.pad.title);
      }
      describeRange();
      $('lower').disabled = range === 0;
      $('higher').disabled = range === 2;
    }
    function describeRange() {
      $('range').textContent =
        dynamics === 'ArrowUp' ? 'Loud' : dynamics === 'ArrowDown' ? 'Soft' : ['Low', 'Mid', 'High'][range];
    }
    function change(delta) {
      range = Math.max(0, Math.min(2, range + delta));
      label();
    }
    $('lower').onclick = () => change(-1);
    $('higher').onclick = () => change(1);
    function highlight(lit) {
      if (board.hidden) return;
      for (const [code, {pad, pitches}] of pads) {
        if (code.startsWith('Key')) pad.classList.toggle('lit', !!lit[7 - pitches[0]]);
      }
    }

    function codeFor(e) {
      if (e.code) return e.code;
      const key = e.key.toUpperCase();
      return /^[1-8]$/.test(key) ? 'Digit' + key : 'Key' + key;
    }
    function down(e) {
      const code = codeFor(e);
      if (e.key === 'Shift') {
        shifts.add(code);
        sustain();
        return true;
      }
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        e.preventDefault();
        change(e.key === 'ArrowLeft' ? -1 : 1);
        return true;
      }
      if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
        e.preventDefault();
        dynamics = e.key;
        describeRange();
        return true;
      }
      if (pads.has(code)) {
        e.preventDefault();
        strike(code, code);
        return true;
      }
      return false;
    }
    function up(e) {
      const code = codeFor(e);
      if (shifts.delete(code)) sustain();
      if (e.key === dynamics) {
        dynamics = '';
        describeRange();
      }
      lift(code);
    }
    function expire(voice) {
      for (const [id, g] of groups) if (g.voices.includes(voice)) finish(id);
    }
    function clear() {
      for (const group of groups.values()) group.pad?.classList.remove('held', 'sustained');
      groups.clear();
      shifts.clear();
      latch = false;
      dynamics = '';
      describeRange();
      sustain();
    }
    return {label, show, highlight, down, up, expire, clear};
  }
  return {attach};
})();
