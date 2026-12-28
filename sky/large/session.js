// Incremental decoder. Only confirmed notes are committed to history.
// Drafts use extra cache slots, so cancelling at any point is reversible.
const SkySession = (() => {
  'use strict';
  const network = typeof require === 'function' ? require('./network.js') : SkyNetwork;
  const music = typeof require === 'function' ? require('./line.js') : SkyLine;
  const continuation = typeof require === 'function' ? require('./continuation.js') : SkyContinuation;
  const timing = typeof require === 'function' ? require('../timing.js') : SkyTiming;
  // The published listening examples used separate piano and celesta parts.
  // A live hand-off is one continuous piano part, with density left open.
  function session(net, {singleTrack = false} = {}) {
    if (singleTrack) net.condition([0], 0);
    let start, score, base, through, hidden, draft, high;
    function reset() {
      net.clear();
      start = null;
      base = through = high = 0;
      score = [];
      hidden = draft = null;
    }
    reset();
    function sync({from, notes}) {
      if (start === null) start = base = through = from;
      if (from < base || from > base + score.length) throw Error('Non-contiguous score');
      score.length = from - base;
      for (const note of notes) score.push(singleTrack && note[4] !== 0 ? [...note.slice(0, 4), 0] : note);
      if (score.length > network.windowSize) {
        base += score.length - network.windowSize;
        score = score.slice(-network.windowSize);
      }
      // A late chord release may revise already processed notes. Rewind
      // only the edited suffix unless doing so would touch an evicted key.
      through = Math.min(through, from);
      if (through < base || high - through > network.margin) {
        start = through = high = base;
        hidden = null;
      }
      if (draft) plan(draft.id, draft.input);
    }
    function plan(id, input) {
      const follow = singleTrack && input.response !== 'free' && score.length;
      const line = follow ? continuation.line(input) : music.line(input, singleTrack ? 0 : 8);
      draft = {id, input, line, count: 0};
    }
    function cancel() {
      draft = null;
    }
    function status() {
      return {
        context: Math.min(network.windowSize, through - (start ?? 0)),
        pending: base + score.length - through,
      };
    }
    function more() {
      return start !== null && (!hidden || through < base + score.length || !!draft);
    }
    function advance() {
      if (start === null) return;
      if (!hidden) {
        hidden = net.push([128, 0, 0, 0, 0], 0);
        return;
      }
      if (through < base + score.length) {
        hidden = net.push(score[through - base], through - start + 1);
        high = Math.max(high, ++through);
        return;
      }
      if (!draft) return;
      let h = hidden;
      if (draft.count) {
        h = net.push(draft.token, through - start + draft.count);
        high = Math.max(high, through + draft.count);
      }
      const {id} = draft;
      // Read the same first-gap logits used by this draft, before either
      // sampler chooses a token. No extra model pass or changes to sampling.
      let forecast;
      const first = !draft.count && draft.input.listen;
      const sampler = first ? {
        sample(hidden, choose) {
          return net.sample(hidden, (field, logits, partial) => {
            if (field === 'delta_time') forecast = timing.forecast(logits);
            return choose(field, logits, partial);
          });
        }
      } : net;
      const {notes, token, done} = draft.line.next(sampler, h);
      draft.count++;
      draft.token = token;
      if (done) draft = null;
      return {id, notes, done, forecast};
    }
    return {reset, sync, plan, cancel, advance, more, status};
  }
  return {session};
})();
if (typeof module !== 'undefined') module.exports = SkySession;
