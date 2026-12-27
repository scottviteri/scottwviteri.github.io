// Validate real sampled continuations at all Loop settings. Exercise
// cancellation, chronological repair and rolling back a revised last note.
'use strict';
const path = require('node:path');
const assert = require('node:assert/strict');
const dir = path.resolve(process.argv[2]);
const net = require('./local.cjs')(dir);
const S = require(path.join(dir, 'session.js'));
const H = require(path.join(dir, '../history.js'));
const s = S.session(net);
const h = H.session(sync => s.sync(sync));
const events = (list, start, step = 310) =>
  list.map((pitch, i) => ({t: start + step * i, pitch, duration: 200}));
const prompt = events([0, 1, 3, 2], 0, 320);
const input = {
  intent: 'answer',
  seed: 1498,
  room: 2100,
  previous: [2, 4, 3],
  entry: 1300,
  history: prompt,
  backing: [],
};
s.sync(h.delta());
const drain = () => {
  let result;
  while (s.more()) result = s.advance();
  return result;
};
function play(request) {
  s.plan(1, request);
  const result = drain();
  assert(result.done && s.status().context === h.size);
  const notes = result.notes;
  assert(notes.length >= 2 && notes.length <= 8);
  let at = -1;
  for (const n of notes) {
    assert(Number.isInteger(n.pitch) && Math.abs(n.pitch) <= 7);
    assert(n.duration >= 65 && n.offset + n.duration <= request.room + 1e-5);
    assert(n.offset > at && n.strength >= 0.6 && n.strength <= 1.1);
    if (request.beat) {
      const tick = (n.offset * 4) / request.beat;
      assert(Math.abs(tick - Math.round(tick)) < 1e-6);
    } else if (at >= 0) assert(n.offset - at >= 120);
    at = n.offset;
  }
  return notes;
}
h.add(prompt);
drain();
s.plan(5, input);
s.advance();
s.advance();
s.advance();
s.cancel();
const ids = h.add(events([1, 3, 5, 6], 1700, 315), true);
drain();
h.add(events([4], 430));
drain();
h.cut(ids.at(-1), 2710);
const revised = play(input);
s.reset();
s.sync(h.delta());
assert.deepEqual(play(input), revised);
const counts = [],
  repeated = [],
  ends = [],
  gaps = [];
const began = performance.now();
function test(request) {
  const notes = play(request);
  counts.push(notes.length);
  if (new Set(notes.map(note => note.pitch)).size === 1) repeated.push([request.seed, notes.length]);
  ends.push((notes.at(-1).offset + notes.at(-1).duration) / request.room);
  for (let i = 1; i < notes.length; i++) gaps.push(notes[i].offset - notes[i - 1].offset);
}
for (const beats of [4, 6, 8, 12, 16])
  for (const bpm of [60, 72, 80, 90, 96, 100, 108, 120, 132, 144]) {
    const beat = 60000 / bpm;
    test({
      ...input,
      intent: 'loop',
      beat,
      beats,
      room: Math.min(2600, beat * beats * 0.45),
      seed: beats * 10 + bpm,
      backing: events([-1, -3, 1, 3], 0, beat),
    });
  }
for (let i = 0; i < 24; i++) test({...input, intent: ['invite', 'answer', 'lead'][i % 3], seed: 121 + i});
assert(repeated.length < 6);
console.log(
  JSON.stringify({
    settings: counts.length,
    elapsedMs: Math.round(performance.now() - began),
    minimumAttacks: Math.min(...counts),
    maximumAttacks: Math.max(...counts),
    averageAttacks: +(counts.reduce((a, b) => a + b, 0) / counts.length).toFixed(2),
    monotones: repeated,
    minGapMs: +Math.min(...gaps).toFixed(2),
    maxUse: +Math.max(...ends).toFixed(4),
  })
);
