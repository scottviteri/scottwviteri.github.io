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
      pressed = new Map(),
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

    function finish(id, cancelled = false, at) {
      const group = groups.get(id);
      if (!group) return;
      groups.delete(id);
      for (const voice of group.voices) release(voice, cancelled, at);
      group.pad?.classList.remove('held', 'sustained');
    }
    function lift(id, cancelled = false, at) {
      const group = groups.get(id);
      if (!group) return;
      if (!cancelled && sustaining()) {
        group.lifted = true;
        group.pad?.classList.add('sustained');
      } else finish(id, cancelled, at);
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
      if (groups.has(id)) {
        if (!groups.get(id).lifted) return;
        finish(id); // A new press can rearticulate a pedal-held note.
      }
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
      const side = chord || !item ? -1 : 1;
      pitches.forEach((pitch, i) => play(voices[i], pitch, side, now, gain * (chord ? 0.72 : 1)));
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
      pad.dataset.code = code;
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
        const id = 'activate:' + code;
        strike(id, code);
        lift(id);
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
      if (e.code && e.code !== 'Unidentified') return e.code;
      const key = e.key.toUpperCase();
      return /^[1-8]$/.test(key) ? 'Digit' + key : 'Key' + key;
    }
    // Keep physical presses separate from the sounding voices. A browser
    // can omit the repeat flag, and the pedal can outlast the physical key.
    function releasePress(id, key) {
      clearTimeout(key.timer);
      pressed.delete(id);
      lift(id, false, key.at);
    }
    function press(e, id, note) {
      e.preventDefault();
      const key = pressed.get(id);
      if (key) {
        if (key.timer === undefined) return;
        if (e.repeat || Math.abs(e.timeStamp - key.up) <= 4) {
          clearTimeout(key.timer);
          key.timer = undefined;
          return;
        }
        releasePress(id, key);
      }
      if (e.repeat) return;
      pressed.set(id, {since: e.timeStamp});
      strike(id, note);
    }
    function down(e) {
      const code = codeFor(e);
      const activate = e.key === 'Enter' || e.key === ' ';
      const pad = activate && e.target.closest('#keyboard [data-code]');
      if (pads.has(code) || pad || (activate && (e.target === $('garden') || !e.target.closest('button,a')))) {
        press(e, code, pad ? pad.dataset.code : code);
        return true;
      }
      if (e.repeat) return false;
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
      return false;
    }
    function up(e) {
      const code = codeFor(e);
      if (shifts.delete(code)) sustain();
      if (e.key === dynamics) {
        dynamics = '';
        describeRange();
      }
      const key = pressed.get(code);
      if (!key || key.timer !== undefined) return;
      key.at = performance.now();
      key.up = e.timeStamp;
      // Some input systems send an up/down pair with the same timestamp
      // on auto-repeat. Only defer the end of an established hold. Keep
      // the original release time in the score and start new notes at once.
      if (key.up - key.since >= 150) key.timer = setTimeout(() => releasePress(code, key), 6);
      else releasePress(code, key);
    }
    function clear(keepHeld = false) {
      // Stop silences the instrument even if a key keeps auto-repeating.
      // On blur there may be no matching keyup, so forget all presses.
      for (const [code, key] of pressed) {
        if (keepHeld && key.timer === undefined) continue;
        clearTimeout(key.timer);
        pressed.delete(code);
      }
      for (const group of groups.values()) group.pad?.classList.remove('held', 'sustained');
      groups.clear();
      shifts.clear();
      latch = false;
      dynamics = '';
      describeRange();
      sustain();
    }
    return {label, show, highlight, down, up, clear};
  }
  return {attach};
})();
