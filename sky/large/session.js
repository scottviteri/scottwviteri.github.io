// Incremental decoder. Only confirmed notes are committed to history.
// Drafts use extra cache slots, so cancelling at any point is reversible.
const SkySession = (() => {
  'use strict';
  const network = typeof require === 'function' ? require('./network.js') : SkyNetwork;
  const music = typeof require === 'function' ? require('./line.js') : SkyLine;
  function session(net) {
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
      for (const note of notes) score.push(note);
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
      draft = {id, input, line: music.line(input), count: 0};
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
      const {notes, token, done} = draft.line.next(net, h);
      draft.count++;
      draft.token = token;
      if (done) draft = null;
      return {id, notes, done};
    }
    return {reset, sync, plan, cancel, advance, more, status};
  }
  return {session};
})();
if (typeof module !== 'undefined') module.exports = SkySession;
