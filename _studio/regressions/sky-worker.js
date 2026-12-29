// Deterministic MusicAr-L replies for interaction and timing checks.
// The separate sky-long.cjs suite exercises the actual decoder and cache.
module.exports = function standIn() {
  window.calls = [];
  window.Worker = class {
    postMessage({load, id, input}) {
      if (load) this.onmessage({data: {ready: true, saved: false}});
      if (!input) return;
      calls.push(input);
      const note = {pitch: 0, key: 62, offset: 0, duration: 180, bend: 0, strength: 1};
      const notes = [note];
      if (input.beat) notes.push({...note, pitch: 2, key: 65, offset: input.beat / 2});
      this.onmessage({data: {id, done: true, context: 0, pending: 0, notes}});
    }
    terminate() {}
  };
};
