// Each physical press owns its original voices through octave, chord and
// pedal changes. The piano and its lights both use absolute MIDI pitches.
const SkyKeys = (() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const {rows, code, fit, name} = SkyPiano;
  function attach(play, release, available) {
    const board = $('keyboard'), toggle = $('keys-toggle'), pedal = $('pedal'), layer = $('chord-layer');
    const visible = matchMedia('(min-width: 760px) and (min-height: 521px)');
    const groups = new Map(), pressed = new Map(), shifts = new Set();
    const pads = new Map(), byPitch = new Map();
    const centers = new Map();
    let latch = false, space = false, locked = false, open = null, dynamics = '', octave = 0;
    let lastLights = '';
    function show() {
      centers.clear();
      const fits = visible.matches && !document.body.classList.contains('side-play');
      toggle.hidden = !fits;
      board.hidden = !fits || !(open ?? matchMedia('(any-pointer: fine)').matches);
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
      if (![...groups.values()].some(g => g.item === group.item)) {
        group.item.pad.classList.remove('held', 'sustained');
        if (group.item.chord) chordLayer();
      }
    }
    function lift(id, cancelled = false, at) {
      const group = groups.get(id);
      if (!group) return;
      if (!cancelled && latch) {
        group.lifted = true;
        group.item.pad.classList.add('sustained');
      } else finish(id, cancelled, at);
    }
    pedal.onclick = () => {
      latch = !latch;
      pedal.setAttribute('aria-pressed', String(latch));
      if (!latch) for (const [id, g] of groups) if (g.lifted) finish(id);
    };

    // A fresh attack takes precedence over the oldest pedal-held key.
    function room(voices) {
      for (const [key, g] of groups) {
        if (available() >= voices) break;
        if (g.lifted) finish(key);
      }
    }
    function strike(id, position) {
      const item = pads.get(position);
      const chord = (space || locked) && item.chord;
      if (!chord && item.midi === null) return;
      const pitches = chord ? chord.notes : [item.midi];
      if (groups.has(id) && !groups.get(id).lifted) return;
      // A new press can rearticulate a pedal-held note.
      for (const [key, g] of groups) if (g.lifted && g.item === item) finish(key);
      room(pitches.length);
      if (available() < pitches.length) return;
      const voices = pitches.map(() => Symbol());
      const now = performance.now();
      groups.set(id, {voices, item, chord});
      item.pad.classList.add('held');
      const gain = dynamics === 'ArrowUp' ? 1.35 : dynamics === 'ArrowDown' ? 0.46 : 1;
      pitches.forEach((midi, i) => play(voices[i], midi + octave, -1, now,
        gain * (chord ? 0.72 : 1), chord ? null : position));
    }
    function make(key, midi, row, x) {
      const position = code(key), pad = document.createElement('button');
      const cap = document.createElement('kbd'), note = document.createElement('span');
      cap.textContent = key;
      pad.append(cap, note);
      pad.dataset.code = position;
      pad.dataset.key = key;
      pad.style.gridColumn = x + ' / span 4';
      pad.className = midi === null ? 'gap' : row % 2 ? 'white' : 'black';
      const item = {pad, midi, note};
      pads.set(position, item);
      if (midi === null) {
        pad.disabled = true;
        pad.setAttribute('aria-hidden','true');
      } else {
        pad.setAttribute('aria-keyshortcuts', key);
        if (!byPitch.has(midi)) byPitch.set(midi, pad);
      }
      if (/^[1-8]$/.test(key)) {
        item.badge = document.createElement('b');
        pad.append(item.badge);
      }
      const pointer = e => position + ':' + e.pointerId;
      pad.onpointerdown = e => {
        if (e.button !== 0) return;
        pad.setPointerCapture(e.pointerId);
        strike(pointer(e), position);
      };
      pad.onpointerup = e => lift(pointer(e));
      pad.onpointercancel = e => lift(pointer(e), true);
      pad.onlostpointercapture = e => {
        if (!groups.get(pointer(e))?.lifted) lift(pointer(e), true);
      };
      pad.oncontextmenu = e => e.preventDefault();
      pad.onclick = e => {
        if (e.detail !== 0) return;
        const id = 'activate:' + position;
        strike(id, position);
        lift(id);
      };
      $('piano').appendChild(pad);
    }
    rows.forEach(([labels, pitches], row) =>
      pitches.forEach((midi, i) => make(labels[i], midi, row, [1,3,4,6][row] + 4*i)));

    function chordLayer() {
      const on = space || locked;
      layer.setAttribute('aria-pressed', String(on));
      for (const item of pads.values()) {
        const {pad, midi, chord} = item;
        if (!chord) continue;
        const held = [...groups.values()].some(g => g.item === item && g.chord);
        pad.classList.toggle('chord', on || held);
        // Keep pointer capture on a pressed gap until the digit is lifted.
        pad.disabled = midi === null && !on && !held;
        if (pad.disabled) pad.setAttribute('aria-hidden','true');
        else pad.removeAttribute('aria-hidden');
        pad.setAttribute('aria-label', on ? pad.dataset.key + ' · ' + item.description : pad.title);
      }
    }
    layer.onclick = () => {
      locked = !locked;
      chordLayer();
    };
    function label() {
      const scale = SkyMusic.scale;
      const chords = SkyPiano.chords(scale);
      octave = 12 * (Number(shifts.has('ShiftRight')) - Number(shifts.has('ShiftLeft')));
      for (const item of pads.values()) {
        const {pad, midi, note, badge} = item;
        const key = pad.dataset.key;
        if (midi !== null) {
          const step = (midi - scale.root) % 12;
          note.textContent = name(midi + octave);
          pad.classList.toggle('root', step === 0);
          pad.classList.toggle('in-scale', scale.steps.includes(step));
          pad.title = key + ' · ' + note.textContent;
          pad.setAttribute('aria-label', pad.title);
        }
        if (badge) {
          const chord = item.chord = chords[Number(key)-1];
          badge.textContent = chord.name;
          item.description = chord.name + ' · ' + chord.notes.map(n => name(n + octave)).join(' + ');
          pad.title = (midi === null ? '' : pad.title + '    ') + 'Space + ' + key + ' · ' + item.description;
        }
      }
      chordLayer();
      lastLights = null;
      $('range').textContent = name(SkyPiano.low + octave) + '–' + name(SkyPiano.high + octave);
    }
    // A shifted or unusually wide scale can sound past an end of the
    // board. Mark the matching pitch class and print its actual octave.
    function highlight(lit) {
      if (board.hidden) { lastLights = null; return; }
      const signature = [...lit].join('|');
      if (signature === lastLights) return;
      lastLights = signature;
      const lights = new Map();
      const pitches = [...lit.keys()].sort((a,b) => a-b);
      for (const key of pitches) {
        const slot = fit(key - octave);
        const entry = lights.get(slot) || {mask:0, extra:[]};
        entry.mask |= lit.get(key);
        if (slot + octave !== key) entry.extra.push(name(key));
        lights.set(slot, entry);
      }
      for (const {pad,midi} of pads.values()) {
        if (midi === null) continue;
        const entry = lights.get(midi);
        pad.classList.toggle('you', !!(entry?.mask & 1));
        pad.classList.toggle('flower', !!(entry?.mask & 2));
        if (entry?.extra.length) pad.dataset.extra = entry.extra.join(' ');
        else delete pad.dataset.extra;
      }
      for (const [id, mask] of [['you-notes',1],['flower-notes',2]]) {
        $(id).textContent = pitches.filter(k => lit.get(k) & mask).map(name).join('  ') || '–';
      }
    }
    function anchor(key, source) {
      const midi = fit(key - octave);
      const item = pads.get(source);
      const pad = item?.midi === midi ? item.pad : byPitch.get(midi);
      if (!centers.has(pad)) {
        const rect = pad.getBoundingClientRect();
        centers.set(pad, {x: rect.left + rect.width/2, y: rect.top});
      }
      return centers.get(pad);
    }
    function codeFor(e) {
      if (e.code && e.code !== 'Unidentified') return e.code;
      if (e.key === ' ') return 'Space';
      return e.key.length === 1 ? code(e.key) : e.key;
    }
    // Keep physical presses separate from the sounding voices. A browser
    // can omit the repeat flag, and the pedal can outlast the physical key.
    function releasePress(id, key) {
      clearTimeout(key.timer);
      pressed.delete(id);
      lift(key.voice, false, key.at);
    }
    function letUp() {
      for (const [id, key] of pressed) releasePress(id, key);
      shifts.clear();
      space = false;
      dynamics = '';
      label();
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
      // Enter can play one focused pad after another.
      const voice = id + ':' + note;
      pressed.set(id, {since: e.timeStamp, voice});
      strike(voice, note);
    }
    function down(e) {
      const position = codeFor(e);
      if (position === 'Space') {
        // A control reached with Tab still answers to Space. A digit pressed
        // meanwhile takes the focus away and plays its chord instead.
        if (!e.target.closest('button') || e.target.closest('#garden, #piano')) e.preventDefault();
        if (!e.repeat) { space = true; chordLayer(); }
        return true;
      }
      const focused = e.key === 'Enter' && e.target.closest('#piano [data-code]');
      if (pads.has(position) || focused) {
        // After playing on the computer keyboard, Enter passes the call
        // instead of reactivating a previously clicked control.
        if (!focused && e.target.closest('button')) e.target.blur();
        press(e, position, focused ? focused.dataset.code : position);
        return true;
      }
      if (position === 'ShiftLeft' || position === 'ShiftRight') {
        if (!e.repeat) { shifts.add(position); label(); }
        return true;
      }
      if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
        e.preventDefault();
        dynamics = e.key;
        return true;
      }
      return false;
    }
    function up(e) {
      const code = codeFor(e);
      if (code === 'Space' && space) { space = false; chordLayer(); }
      if (shifts.delete(code)) label();
      if (e.key === dynamics) dynamics = '';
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
      for (const group of groups.values()) group.item.pad.classList.remove('held', 'sustained');
      groups.clear();
      shifts.clear();
      latch = space = false;
      dynamics = '';
      pedal.setAttribute('aria-pressed', 'false');
      label();
      highlight(new Map());
    }
    return {label, show, highlight, anchor, down, up, clear, room, letUp};
  }
  return {attach};
})();
