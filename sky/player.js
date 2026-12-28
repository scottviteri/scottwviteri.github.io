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
      streaming = null,
      last = [],
      source = null;
    const enabled = () => select.value !== 'original';
    const history = SkyHistory.session(sync => {
      // Sending an edit while the decoder is still completing a reply
      // rewinds its draft. Commit the audible prefix together at the end.
      if (streaming) streaming.from = Math.min(streaming.from, sync.from);
      else choice.send({sync});
      describeMemory();
    });
    const choice = SkyChoice.attach(
      select,
      history,
      result => {
        if (result.forecast !== undefined && waiting?.id === result.id && waiting.turn) {
          const turn = waiting.turn;
          if (!turn.passed) turn.at = turn.arrival(result.forecast);
        }
        if (!result.notes) return;
        if (streaming?.id === result.id) {
          const extra = result.notes.slice(streaming.count);
          streaming.count = result.notes.length;
          if (extra.length && !streaming.extend(extra)) cancel();
          else if (result.done) finishStream();
          return;
        }
        if (!waiting?.large || result.id !== waiting.id) return;
        waiting.proposal = result.notes;
        waiting.done = result.done;
        if (result.done) finish();
      },
      () => {
        streaming = null;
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
    function finishStream() {
      const from = streaming.from;
      streaming = null;
      if (Number.isFinite(from)) choice.send({sync: history.delta(from)});
    }
    function cancel() {
      if (streaming) {
        choice.send({cancel: true});
        finishStream();
      }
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
      worker = new Worker('partner.js?v=12');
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
        if (stroke.entrance !== undefined) e.entrance = stroke.entrance;
        [stroke.latest] = history.add([e], true, stroke.strength);
        last.push(e.pitch);
        if (last.length > 16) last.shift();
      }
      if (cut && stroke.latest) history.cut(stroke.latest, now);
    }
    function prepare(label, phrase, {loop, callback, turn} = {}) {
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
      const now = performance.now();
      const entrance = turn && !turn.manual ? turn.at : now +
        (loop && label === 'loop' ? loop.position(now).left : 200);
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
        entry: history.size ? Math.max(0, entrance - history.lastTime) : 0,
        pulse: turn?.grid?.beat,
        listen: !!turn && !turn.manual,
        previous: last,
        seed: Math.floor(Math.random() * 4294967296),
      };
      const id = ++sequence;
      waiting = {id, label, callback, turn, large: choice.isReady()};
      if (callback) waiting.timer = setTimeout(finish, waiting.large ? 1100 : 400);
      if (worker) worker.postMessage({input, id});
      if (waiting.large) {
        // Feed the history immediately but avoid drafting an entire reply
        // between every two fast taps. Never hold up the next downbeat.
        const response = $('response').value;
        // The painting and Quartet still use fifteen positions. Let a
        // piano phrase continue on the full board, including accidentals.
        if (phrase.some(entry => entry.line.piano) || input.backing.some(n => n.key !== undefined)) {
          input.piano = SkyPiano.keys;
        }
        // A longer call can earn a longer turn. Leave the loop clock and
        // the concurrent Quartet fallback on their original budgets.
        const span = current.reduce((end, n) => Math.max(end, n.t + n.duration), 0);
        const room = loop || response === 'free' ? input.room : Math.min(8000, Math.max(2100, span));
        const delay = label === 'invite' || label === 'loop' ? 0 : 145;
        waiting.launch = setTimeout(() => {
          if (waiting?.id === id) choice.send({input: {...input, response, room}, id});
        }, delay);
      } else if (!worker) finish();
    }
    function take(label, extend) {
      const plan = enabled() && waiting?.label === label ? waiting : null;
      const notes = plan?.proposal || plan?.small || null;
      source = plan?.proposal ? 'musicar' : plan?.small ? 'quartet' : 'original';
      // Let a slow device finish the same phrase as it plays. Only notes
      // arriving ahead of their onsets may join it. A touch cancels both.
      if (plan?.proposal && !plan.done && extend) {
        streaming = {id: plan.id, count: notes.length, extend, from: Infinity};
        waiting = null;
      } else cancel();
      describeMemory();
      return notes;
    }
    describeMemory();
    return {
      enabled,
      ready() {
        return !waiting || (waiting.large ? !!waiting.proposal : !!waiting.small);
      },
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
