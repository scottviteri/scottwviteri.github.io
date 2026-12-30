// One input at a time. Every (channel, note) gets a distinct piano voice,
// even if a computer key or another channel is playing the same pitch.
const SkyMidi = (() => {
  'use strict';
  const $ = id => document.getElementById(id);
  function attach(play, release, available, wake, moveWheels, onInput) {
    const button = $('midi'), dialog = $('midi-settings'), inputs = $('midi-input');
    const status = $('midi-status'), retry = $('midi-retry'), disconnect = $('midi-disconnect');
    const voices = new Map(), pedals = new Set();
    const range = $('bend-range'), wheels = new Map();
    let access = null, port = null, pending = false;
    let lastChannel = 0, displayFrame;
    // Values are snapshots, not references to a channel's future state.
    function expression(channel) {
      const {bend = 0, mod = 0} = wheels.get(channel) || {};
      return {cents: bend * Number(range.value) * 100, mod};
    }
    function display() {
      displayFrame = null;
      const {cents, mod} = expression(lastChannel);
      const amount = Math.round(cents) / 100;
      $('bend-value').textContent = (amount > 0 ? '+' : '') + amount.toFixed(2) + ' st';
      $('mod-value').textContent = Math.round(mod * 100 / 127) + '%';
      for (const el of [button, dialog]) {
        el.style.setProperty('--bend', (wheels.get(lastChannel)?.bend || 0) * 50 + '%');
        el.style.setProperty('--mod', mod * 100 / 127 + '%');
      }
    }
    function apply(channel) {
      const values = expression(channel), now = performance.now();
      for (const voice of voices.values()) {
        if (voice.channel === channel) moveWheels(voice.token, values, now);
      }
      // The sound follows every event. Refresh meters at most once per frame.
      displayFrame ??= requestAnimationFrame(display);
    }
    range.onchange = () => {
      for (const channel of wheels.keys()) apply(channel);
    };
    function showNotes() {
      if (dialog.open) $('midi-notes').textContent =
        [...voices.values()].map(v => SkyPiano.name(v.key)).join('  ') || '–';
    }
    // Losing the keyboard or the page ends the notes. They stay in the phrase.
    function clear() {
      for (const id of voices.keys()) finish(id);
      pedals.clear();
      showNotes();
    }
    function finish(id) {
      const voice = voices.get(id);
      if (!voice) return;
      voices.delete(id);
      release(voice.token);
    }
    function message(event) {
      const [status, key, value] = event.data;
      const channel = status & 0x0f, action = status & 0xf0, id = channel * 128 + key;
      if (event.target !== port || value === undefined) return;
      if (action === 0xe0 || (action === 0xb0 && key === 1)) {
        const state = wheels.get(channel) || {bend:0, mod:0};
        if (action === 0xe0) {
          // MIDI sends the least significant seven bits first, center 8192.
          const raw = (value << 7 | key) - 8192;
          state.bend = raw / (raw < 0 ? 8192 : 8191);
        } else state.mod = value;
        wheels.set(channel, state);
        lastChannel = channel;
        apply(channel);
        return;
      }
      if (action === 0x90 && value > 0) {
        if (document.hidden || !document.hasFocus() || document.querySelector('dialog[open]:not(#midi-settings)')) return;
        finish(id);
        // Under pedal, free a released note before dropping a new attack.
        for (const [other, voice] of voices) {
          if (available()) break;
          if (!voice.down) finish(other);
        }
        if (!available()) return;
        // Match a QWERTY attack. Enter should pass this phrase instead of
        // reopening the last control clicked before sitting at the piano.
        if (!dialog.open && document.activeElement?.matches('button')) document.activeElement.blur();
        const token = Symbol();
        voices.set(id, {token, key, channel, down:true});
        const initial = expression(channel);
        play(token, key, -1, performance.now(), .15 + 1.05 * value / 127,
          null, initial.cents || initial.mod ? initial : null);
      } else if (action === 0x80 || action === 0x90) {
        const voice = voices.get(id);
        if (!voice) return;
        if (pedals.has(channel)) voice.down = false;
        else finish(id);
      } else if (action === 0xb0 && [64,120,121,123].includes(key)) {
        // Sustain (64), All Sound Off (120), Reset Controllers (121)
        // and All Notes Off (123) apply to this channel only.
        if (key === 64 && value >= 64) {
          pedals.add(channel);
          return;
        }
        // Some keyboards send All Notes Off whenever the last key comes up.
        // It lifts the keys but not the pedal.
        if (key !== 123) pedals.delete(channel);
        if (key === 121) {
          wheels.delete(channel);
          apply(channel);
        }
        for (const [other, voice] of voices) {
          if (voice.channel !== channel) continue;
          if (key === 120 || key === 123) voice.down = false;
          if (!voice.down && !pedals.has(channel)) finish(other);
        }
      } else return;
      showNotes();
    }
    function report(state, message) {
      button.dataset.state = state;
      button.title = message;
      button.setAttribute('aria-label', 'MIDI · ' + message);
      status.textContent = message;
      retry.hidden = state !== 'error';
      disconnect.hidden = !access;
      $('midi-devices').hidden = !inputs.options.length;
      $('midi-monitor').hidden = state !== 'connected';
      showNotes();
      // Keep the current layout while switching between two live inputs.
      if (state !== 'opening') onInput(state === 'connected');
    }
    function detach() {
      if (!port) return;
      port.onmidimessage = null;
      clear();
      wheels.clear();
      display();
      const old = port;
      port = null;
      old.close().catch(() => {});
    }
    async function select(input) {
      if (port === input) return;
      detach();
      if (!input) {
        report('waiting', 'Waiting for a keyboard. Connect it by USB and leave MIDI enabled.');
        return;
      }
      port = input;
      report('opening', 'Connecting to ' + input.name + '…');
      try {
        await input.open();
        if (port !== input) return;
        input.onmidimessage = message;
        report('connected', 'Connected to ' + input.name);
      } catch {
        if (port !== input) return;
        port = null;
        report('error', 'Couldn’t open this input. Reconnect the keyboard or choose another one.');
      }
    }
    function refresh() {
      const devices = [...access.inputs.values()].filter(input =>
        input.state === 'connected' && !/^midi through\b/i.test(input.name));
      const selected = devices.find(input => input === port) ||
        devices.find(input => /akm.?320|midiplus/i.test(input.name)) || devices[0];
      inputs.replaceChildren(...devices.map(input => new Option(input.name || 'MIDI keyboard', input.id)));
      if (selected) inputs.value = selected.id;
      $('midi-devices').hidden = !devices.length;
      select(selected);
    }
    async function connect() {
      if (pending) return;
      wake();
      if (access) return refresh();
      if (!navigator.requestMIDIAccess) {
        report('unsupported', 'Web MIDI is unavailable here. Try opening this page in desktop Chrome or Edge.');
        return;
      }
      pending = true;
      report('opening', 'Allow MIDI access in your browser to connect a keyboard.');
      try {
        access = await navigator.requestMIDIAccess({sysex:false, software:false});
        access.onstatechange = e => {
          if (e.port.type === 'input') refresh();
        };
        refresh();
      } catch {
        report('error', 'MIDI access unavailable. Allow MIDI in your browser’s site settings, then try again.');
      } finally {
        pending = false;
      }
    }
    inputs.onchange = () => select(access.inputs.get(inputs.value));
    button.hidden = !navigator.requestMIDIAccess;
    button.onclick = $('midi-guide').onclick = () => {
      $('guide').close();
      dialog.showModal();
      showNotes();
      connect();
    };
    retry.onclick = connect;
    disconnect.onclick = () => {
      access.onstatechange = null;
      access = null;
      detach();
      inputs.replaceChildren();
      report('idle', 'Connect a MIDI keyboard');
      dialog.close();
    };
    $('midi-done').onclick = () => dialog.close();
    return {clear};
  }
  return {attach};
})();
