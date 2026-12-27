// Run with Node. Tests the in-tab score and the small model, with no
// browser, model download, network access or saved recordings.
'use strict';
const assert = require('node:assert/strict');
const history = require('../sky/history.js');
const {name, midi} = require('../sky/music.js');
const {context, plan} = require('../sky/phrasing.js');
const net = require('../sky/quartet.js').load(require('../sky/weights.json'));
const events = (list, start = 0) => list.map((pitch, i) => ({pitch, t: start + 310 * i, duration: 180}));
const updates = [];
const h = history.session(d => updates.push(d));
assert.deepEqual(h.delta(), {from: 0, notes: []});
const a = h.add(events([-2, -1, 1], 100), true, 0.95);
h.add(events([0], 250));
assert.equal(h.size, 4);
assert.deepEqual(updates.at(-1), {
  from: 1,
  notes: [
    [62, 18, 9, 8, 0],
    [60, 17, 9, 8, 8],
    [64, 17, 9, 16, 8],
  ],
});
h.cut(a[2], 793);
assert.deepEqual(updates.at(-1), {from: 3, notes: [[64, 17, 4, 16, 8]]});
h.add([{t: 33000, duration: 16000, pitch: -7}]);
assert.deepEqual(h.delta().notes.at(-1), [45, 18, 511, 511, 0]);
h.clear();
assert.equal(h.size, 0);
assert.equal(h.lastTime, undefined);
assert.equal(h.recall(1000, []), null);
assert.equal(name(-2), 'A3');
assert.equal(midi(7), 79);
h.add(events(Array.from({length: 2112}, (_, i) => (i % 15) - 7)));
assert.equal(h.delta().from, 64);
assert.equal(h.size, 2048);
assert.equal(h.delta().notes[0][3], 16);
assert.equal(h.delta().notes[0][0], midi(-3));
h.clear();

const sample = {history: events([0, 1, 2, 1]), backing: [], room: 2100};
const pasts = [
  [-5, -4, -3, -1],
  [5, 4, 3, 1],
].map(phrase => {
  const memory = history.session();
  memory.add(events(phrase));
  memory.add(events([0, 1, -2, 0], 1650), true);
  memory.add(events([0, 1, 2, 1], 3500));
  const past = memory.recall(3500, sample.history);
  assert.equal(past.theme.length, 4);
  assert.equal(past.recent.length, 8);
  assert(past.recent.at(-1).flower);
  return past;
});
for (const intent of ['lead', 'answer', 'loop']) {
  const request = {...sample, intent};
  if (intent === 'loop')
    Object.assign(request, {backing: events([0, 2, -1]), beat: 625, beats: 8, room: 2250});
  const differences = [];
  for (let seed = 0; seed < 12; seed++) {
    const predictions = pasts.map(past => {
      const input = {...request, seed, past};
      const c = context(input);
      assert(c.earlier.length && c.earlier.length + c.to - c.from <= 64);
      return plan(net, input).map(n => n.pitch);
    });
    if (predictions[0].join() !== predictions[1].join()) differences.push(seed);
  }
  assert(differences.length >= 2);
  console.log('Quartet', intent, 'changing only earlier notes changed', differences.length, 'of 12 replies');
}
// A motif can return after more than the last 13 notes.
h.add(events([-6, -5, -4, -1]));
for (let i = 1; i <= 5; i++) h.add(events([1, 0, -1, -3], 2000 * i), i % 2 === 1);
const retrieved = h.recall(12000, sample.history);
assert(retrieved.older);
assert.deepEqual(
  retrieved.theme.map(n => n.pitch),
  [-6, -5, -4, -1]
);
const full = context({...sample, history: events(Array(60).fill(1)), past: retrieved});
assert.equal(full.earlier.length + full.to - full.from, 64);
console.log(
  'Sky memory | History limits, chronological repair, interruption, motif recall and reset passed.'
);
