// Keep inference off the drawing and audio threads. Only one future line
// can be current. A touch, a tempo change, or Stop invalidates its id.
const SkyPlayer = (() => {
  function flatten(phrase) {
    const events = [];
    for (const {offset, line} of phrase) {
      for (let i = 0; i < line.tones.length; i++) {
        const tone = line.tones[i],
          duration = (line.tones[i + 1]?.t ?? line.duration) - tone.t;
        if (duration >= 30 || line.tones.length === 1)
          events.push({t: offset + tone.t, pitch: tone.pitch, duration});
      }
    }
    events.sort((a, b) => a.t - b.t);
    return events;
  }

  function player(select) {
    let worker,
      sequence = 0,
      waiting = null,
      last = [];
    const enabled = () => select.value === 'quartet';
    function cancel() {
      if (waiting) clearTimeout(waiting.timer);
      waiting = null;
    }
    function fail() {
      if (select.dataset.state === 'fallback') return;
      const cb = waiting?.callback;
      cancel();
      worker?.terminate();
      select.value = 'original';
      select.dataset.state = 'fallback';
      select.disabled = true;
      select.title = 'Quartet unavailable. The original partner is active.';
      cb?.(null);
    }
    try {
      worker = new Worker('partner.js?v=3');
      worker.onerror = fail;
      worker.onmessage = ({data}) => {
        if (data.error) {
          fail();
          return;
        }
        if (data.ready) {
          select.dataset.state = 'ready';
          return;
        }
        if (!waiting || data.id !== waiting.id) return;
        waiting.notes = data.notes;
        if (waiting.callback) {
          const cb = waiting.callback;
          cb(take(waiting.label));
        }
      };
    } catch {
      fail();
    }

    function prepare(label, history, loop, callback) {
      cancel();
      if (!enabled()) {
        callback?.(null);
        return;
      }
      const input = {
        intent: label,
        history: flatten(history),
        backing: loop ? flatten(loop.entries) : [],
        beat: loop?.beat,
        beats: loop?.beats,
        room: loop ? Math.min(2600, loop.period * 0.45) : 2100,
        previous: last,
        seed: Math.floor(Math.random() * 4294967296),
      };
      waiting = {id: ++sequence, label, callback};
      if (callback)
        waiting.timer = setTimeout(() => {
          cancel();
          callback(null);
        }, 400);
      worker.postMessage({input, id: waiting.id});
    }
    function take(label) {
      const notes = enabled() && waiting?.label === label ? waiting.notes : null;
      cancel();
      if (notes) last = notes.map(n => n.pitch);
      return notes;
    }
    return {
      enabled,
      prepare,
      take,
      cancel,
      reset() {
        cancel();
        last = [];
      },
      pending(label) {
        return waiting?.label === label;
      },
    };
  }
  return {player};
})();
