// Polyphony checks using the shipped weights of both models.
'use strict';
const assert = require('node:assert/strict');
const path = require('node:path');
const music = require('../sky/music.js');
const {chord, voicing} = require('../sky/harmony.js');
const {patterns} = require('../sky/scale.js');
const {plan} = require('../sky/phrasing.js');
const quartet = require('../sky/quartet.js').load(require('../sky/weights.json'));
const dir = path.resolve(__dirname, '../sky/large');
const net = require('./sky-model/large/local.cjs')(dir);
const session = require('../sky/large/session.js').session(net);
const history = require('../sky/history.js').session(data => session.sync(data));
const scales = [...Object.values(patterns).map(([, steps]) => steps), [0, 1, 11], [0, 2, 7, 9]];
for (const steps of scales) {
  for (let root = 0; root < 12; root++) {
    const scale = music.tuning(root, steps);
    for (let i = 0; i < 8; i++) {
      const triad = chord(scale, i);
      assert.equal(new Set(triad).size, 3);
      assert(triad.every((p, j) => scale.keys.includes(scale.midi(p)) && (!j || p > triad[j - 1])));
    }
  }
}
const c = music.tuning(0, patterns.major[1]);
assert.deepEqual(chord(c, 0).map(c.midi), [48, 52, 55]);
assert.deepEqual(chord(c, 1).map(c.midi), [50, 53, 57]);
assert.deepEqual(chord(c, 6).map(c.midi), [59, 62, 65]);

const notes = (pitches, gap) => pitches.map((pitch, i) => ({t: i * gap, pitch, duration: 255}));
const block = notes([-5, -3, -1], 0);
const phrase = notes([1, 0, 3, 2], 240);
const base = {
  history: phrase,
  entry: 1250,
  previous: [],
  room: 2100,
  intent: 'answer',
  backing: [],
  seed: 72130430,
  keys: music.scale.keys,
  harmony: 'auto',
};
assert.equal(voicing({...base, history: block}).size(0), 3);
assert.equal(voicing({...base, backing: block}).size(0), 3);
assert.equal(voicing({...base, history: notes([-5, 2], 120)}).size(0), 3);
assert.equal(voicing({...base, history: notes([-5, 2], 210)}).size(0), 1);

function check(request, reply) {
  const groups = new Map();
  let last = -1;
  for (const n of reply) {
    assert(n.offset >= last && n.duration >= 65 && n.offset + n.duration <= request.room + 1e-6);
    assert(n.strength > 0 && n.strength <= 1.1 && request.keys[7 + n.pitch]);
    if (request.beat) {
      const tick = (n.offset * 4) / request.beat;
      assert(Math.abs(tick - Math.round(tick)) < 1e-6);
    }
    last = n.offset;
    if (!groups.has(last)) groups.set(last, new Set());
    const pitches = groups.get(last);
    assert(!pitches.has(n.pitch));
    pitches.add(n.pitch);
  }
  assert(groups.size >= 2);
  const widths = [...groups.values()].map(g => g.size);
  assert(widths.every(x => x <= 3));
  if (request.harmony === 'melody') assert(widths.every(x => x === 1));
  else if (request.harmony === 'chords' || request.history === block || request.backing === block)
    assert.equal(widths[0], 3);
  else assert(Math.max(...widths) >= 2);
}

function large(request) {
  session.plan(1, request);
  let result;
  while (session.more()) result = session.advance();
  assert(result.done);
  assert.equal(result.notes.length <= 12, true);
  return result.notes;
}
history.add(phrase);
let count = 0;
for (const steps of scales) {
  const scale = music.tuning(count % 12, steps);
  for (const harmony of ['chords', 'auto', 'melody']) {
    const filtering = count % 2 ? {beat: 60000 / 144, beats: 4, room: 750, intent: 'loop'} : {};
    const request = {
      ...base,
      ...filtering,
      harmony,
      keys: scale.keys,
      scaleSize: scale.size,
      seed: (198271261 * (count + 1)) >>> 0,
      backing: filtering.beat ? block : [],
      history: count % 4 === 0 ? block : phrase,
    };
    check(request, plan(quartet, request));
    if (count < 12 || steps.length === 3 || steps.length === 12) check(request, large(request));
    count++;
  }
}
check(base, large(base));
check({...base, history: block}, large({...base, history: block}));
console.log(
  'Sky | Chord keys across 12 roots and',
  scales.length,
  'scales, both neural partners, simultaneous pitches, melody mode, timing and turn limits passed.'
);
