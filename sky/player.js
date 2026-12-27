// Both learned partners run outside the drawing and audio threads. One
// future line can be current. A touch, a tempo change, or Stop invalidates it.
const SkyPlayer = (() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const {flatten} = SkyHistory;
  const labels = {original: 'Original', quartet: 'Quartet AI', musicar: 'MusicAr-L'};

  function player(select) {
    let worker,
      sequence = 0,
      waiting = null,
      last = [],
      source = null;
    const enabled = () => select.value !== 'original';
    const history = SkyHistory.session(sync => {
      choice.send({sync});
      describeMemory();
    });
    const choice = SkyChoice.attach(
      select,
      history,
      result => {
        if (!waiting?.large || result.id !== waiting.id) return;
        waiting.proposal = result.notes;
        if (result.done) finish();
      },
      () => {
        if (waiting) waiting.large = false;
        if (waiting?.small || !worker) finish();
      }
    );
    function describeMemory() {
      const count = history.size;
      $('memory-count').textContent =
        count.toLocaleString('en-US') + (count === 1 ? ' note' : ' notes') + ' in memory';
      $('forget').disabled = !count;
      $('last-partner').textContent = source ? 'Last reply · ' + labels[source] : '';
    }
    function cancel() {
      if (waiting) {
        clearTimeout(waiting.timer);
        clearTimeout(waiting.launch);
        if (waiting.large) choice.send({cancel: true});
      }
      waiting = null;
    }
    function finish() {
      if (waiting?.callback) {
        const {label, callback} = waiting;
        callback(take(label));
      }
    }
    function fail() {
      worker?.terminate();
      worker = null;
      choice.small('fallback');
      if (!waiting?.large) finish();
    }
    try {
      worker = new Worker('partner.js?v=8');
      worker.onerror = fail;
      worker.onmessage = ({data}) => {
        if (data.error) return fail();
        if (data.ready) return choice.small('ready');
        if (!waiting || data.id !== waiting.id) return;
        waiting.small = data.notes;
        if (!waiting.large) finish();
      };
    } catch {
      fail();
    }

    // Mark attacks as they happen. A proposed line or scheduled future
    // note must never become part of a conversation the player cut short.
    function sounded(stroke, now, cut = false) {
      if (!stroke.answer || !stroke.scheduled || stroke.missed || stroke.start > now) return;
      const events = (stroke.events ||= flatten([{line: stroke.line, offset: stroke.start}]));
      while (events.length && events[0].t <= now) {
        const e = events.shift();
        [stroke.latest] = history.add([e], true, stroke.strength);
        last.push(e.pitch);
        if (last.length > 16) last.shift();
      }
      if (cut && stroke.latest) history.cut(stroke.latest, now);
    }
    function prepare(label, phrase, loop, callback) {
      cancel();
      if (!enabled()) {
        callback?.(null);
        return;
      }
      let current = flatten(phrase);
      let since = phrase[0]?.start ?? Infinity;
      // A fresh invitation after a reply should hear the exchange in
      // chronological order, including the other flower's last attack.
      if (label === 'invite' && !loop && history.lastWasFlower) {
        current = [];
        since = Infinity;
      }
      const entrance =
        loop && label === 'loop' ? loop.position(performance.now()).left : label === 'invite' ? 200 : 1100;
      const input = {
        intent: label,
        harmony: $('harmony').value,
        keys: SkyMusic.scale.keys,
        scaleSize: SkyMusic.scale.size,
        history: current,
        past: history.recall(since, current),
        backing: loop ? flatten(loop.entries) : [],
        beat: loop?.beat,
        beats: loop?.beats,
        room: loop ? Math.min(2600, loop.period * 0.45) : 2100,
        entry: history.size ? performance.now() + entrance - history.lastTime : 0,
        previous: last,
        seed: Math.floor(Math.random() * 4294967296),
      };
      const id = ++sequence;
      waiting = {id, label, callback, large: choice.isReady()};
      if (callback) waiting.timer = setTimeout(finish, waiting.large ? 1100 : 400);
      if (worker) worker.postMessage({input, id});
      if (waiting.large) {
        // Feed the history immediately but avoid drafting an entire reply
        // between every two fast taps. Never hold up the next downbeat.
        const delay = label === 'invite' || label === 'loop' ? 0 : 145;
        waiting.launch = setTimeout(() => {
          if (waiting?.id === id) choice.send({input, id});
        }, delay);
      } else if (!worker) finish();
    }
    function take(label) {
      const plan = enabled() && waiting?.label === label ? waiting : null;
      const notes = plan?.proposal || plan?.small || null;
      source = plan?.proposal ? 'musicar' : plan?.small ? 'quartet' : 'original';
      cancel();
      describeMemory();
      return notes;
    }
    describeMemory();
    return {
      enabled,
      prepare,
      take,
      cancel,
      sounded,
      announce(learned) {
        last = [];
        if (!learned) source = 'original';
        select.dataset.last = source;
        describeMemory();
      },
      selected: choice.selected,
      heard(line, start) {
        history.add(flatten([{line, offset: start}]), false, line.strength);
      },
      choose() {
        cancel();
        choice.choose();
      },
      reset() {
        cancel();
        last = [];
      },
      forget() {
        cancel();
        last = [];
        source = null;
        history.clear();
        choice.send({reset: true, sync: history.delta()});
        delete select.dataset.last;
        describeMemory();
      },
      describe() {
        describeMemory();
        choice.checkCache();
      },
      pending(label) {
        return waiting?.label === label;
      },
    };
  }
  return {player};
})();
