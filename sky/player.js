// Only one MusicAr-L draft can be current. Playing a note, changing
// tempo or pressing Stop invalidates that draft.
const SkyPlayer = (() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const {flatten} = SkyHistory;
  function player(button, changed) {
    let sequence = 0, waiting = null, streaming = null, last = [];
    // Whether each of the last three turns went unanswered.
    let late = [], offered = false;
    const history = SkyHistory.session(sync => {
      // Sending an edit while the decoder is still completing a reply
      // rewinds its draft. Commit the audible prefix together at the end.
      if (streaming) streaming.from = Math.min(streaming.from, sync.from);
      else choice.send({sync});
      describeMemory();
    });
    const choice = SkyChoice.attach(
      button,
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
        if (result.id !== waiting?.id) return;
        waiting.proposal = result.notes;
        waiting.done = result.done;
        if (result.done) finish();
      },
      ready => {
        if (!ready) cancel();
        changed(ready);
      }
    );
    const enabled = choice.isReady;
    function describeMemory() {
      const count = history.size;
      $('memory-count').textContent =
        count.toLocaleString('en-US') + (count === 1 ? ' note' : ' notes') + ' in memory';
      $('forget').disabled = !count;
      $('last-partner').textContent = button.dataset.last ? 'Last reply · MusicAr-L' : '';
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
        choice.send({cancel: true});
      }
      waiting = null;
    }
    function finish() {
      if (waiting?.callback) {
        const {label, callback} = waiting;
        callback(take(label));
      }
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
        if (!button.dataset.last) {
          button.dataset.last = 'musicar';
          describeMemory();
        }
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
      waiting = {id, label, callback, turn, loop: !!loop};
      if (callback) waiting.timer = setTimeout(finish, 4000);
      // Feed the history immediately but avoid drafting between fast taps.
      input.response = $('response').value;
      if (phrase.some(entry => entry.line.piano) || input.backing.some(n => n.key !== undefined)) {
        input.piano = SkyPiano.keys;
      }
      if (!loop && input.response !== 'free') {
        const span = current.reduce((end, n) => Math.max(end, n.t + n.duration), 0);
        input.room = Math.min(8000, Math.max(input.room, span));
      }
      const delay = label === 'invite' || label === 'loop' ? 0 : 145;
      waiting.launch = setTimeout(() => {
        if (waiting?.id !== id) return;
        waiting.asked = performance.now();
        choice.send({input, id});
      }, delay);
    }
    // A missed turn counts against the device when the decoder had time
    // for it and no backlog of earlier notes to read first. One miss can
    // be a hasty pass. Two of the last three turns is a pattern.
    function missed(plan) {
      const fair = performance.now() - plan.asked >= 600 && !(Number(button.dataset.pending) > 12);
      if (fair) late = [...late.slice(-2), true];
      choice.say(!fair || late.filter(Boolean).length < 2 ? 'MusicAr-L missed this turn. Keep playing.' :
        plan.loop ? 'This device is too slow for replies in Loop. Try a duet without Loop.' :
        plan.label !== 'invite' && $('timing').value === 'cue' ?
          'This device is too slow for live replies. Wait a few seconds before you pass.' :
        'This device is too slow for live replies. In Duet, set Reply timing to On cue.');
    }
    function take(label, extend) {
      const plan = enabled() && waiting?.label === label ? waiting : null;
      if (!plan?.proposal?.length) {
        cancel();
        if (plan) missed(plan);
        return null;
      }
      late = [...late.slice(-2), false];
      const notes = plan.proposal;
      last = [];
      // Let a slow device finish the same phrase as it plays. Only notes
      // arriving ahead of their onsets may join it. A touch cancels both.
      if (!plan.done && extend) {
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
        return !!waiting?.proposal?.length || waiting?.done;
      },
      prepare,
      take,
      cancel,
      sounded,
      heard(line, start) {
        history.add(flatten([{line, offset: start}]), false, line.strength);
      },
      choose() {
        cancel();
        offered = true;
        choice.choose();
      },
      // Nothing answers until the model is loaded. Say so once.
      offer() {
        if (offered || button.dataset.state !== 'idle') return;
        offered = true;
        choice.say('The other flower can answer. Choose Duet to load it.');
      },
      reset() {
        cancel();
        last = [];
        late = [];
      },
      forget() {
        cancel();
        last = [];
        late = [];
        history.clear();
        choice.send({reset: true, sync: history.delta()});
        delete button.dataset.last;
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
