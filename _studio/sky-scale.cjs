// Scale degrees must agree between the instrument, labels and both partners.
'use strict';
const assert = require('node:assert/strict');
const music = require('../sky/music.js');
const piano = require('../sky/piano.js');
const {patterns, patternOf} = require('../sky/scale.js');
const {opening} = require('../sky/duet.js');
const {session} = require('../sky/history.js');
const {line} = require('../sky/large/line.js');

const original = music.tuning();
const fingerings = piano.rows.flatMap(([,row]) => row.filter(k => k !== null));
assert.deepEqual([...new Set(fingerings)].sort((a,b) => a-b), piano.keys);
assert.equal(fingerings.filter(k=>k===60).length,2);
assert.deepEqual(original.keys, [45, 48, 50, 52, 55, 57, 60, 62, 64, 67, 69, 72, 74, 76, 79]);
assert.equal(Object.keys(patterns).length, 15);
function writtenPitch(name) {
  const [, letter, alteration, octave] = /^([A-G])([♯♭]?)(\d)$/.exec(name);
  return (
    12 * (+octave + 1) +
    {C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11}[letter] +
    ({'♯': 1, '♭': -1}[alteration] || 0)
  );
}
for (let root = 0; root < 12; root++) {
  for (const [key, [, steps]] of Object.entries({...patterns, custom: ['Custom', [0, 1, 11]]})) {
    const scale = music.tuning(root, steps);
    const chords = piano.chords(scale);
    assert.equal(chords.length,8);
    if (key === 'chromatic') assert.deepEqual(chords, piano.chords(music.tuning(root, patterns.major[1])));
    const harmonicSteps = key === 'chromatic' ? patterns.major[1] : steps;
    for (const chord of chords) {
      assert(chord.name && !chord.name.includes('undefined'));
      assert.equal(new Set(chord.notes).size,3);
      assert(chord.notes.every(k=>piano.keys.includes(k) && harmonicSteps.includes((k-root)%12)));
    }
    assert.equal(patternOf(scale), key);
    assert.equal(scale.keys[7], 60 + root);
    assert.equal(new Set(scale.names).size, 12);
    for (let i = 0; i < 15; i++) {
      const d = i - 7,
        note = scale.keys[i];
      assert.equal(writtenPitch(scale.name(d)), note);
      assert.equal(scale.midi(d + scale.size), note + 12);
      assert.equal(scale.pitch(d), 440 * 2 ** ((note - 69) / 12));
      assert.ok(!i || note > scale.keys[i - 1]);
    }
    // Give an unavailable pitch the largest logit. The generated token
    // and the degree returned to the drawing must agree on the next choice.
    const excluded = Array.from({length: 128}, (_, i) => i).find(n => !scale.keys.includes(n));
    const net = {
      sample(_, choose) {
        const logits = Array(128).fill(-100);
        logits[excluded] = 100;
        logits[scale.keys[9]] = 0;
        return [choose('pitch', logits), 16, 9, 0, 8];
      },
    };
    const reply = line({keys: scale.keys, history: [], previous: [], backing: [], seed: 3, room: 2100}).next(
      net
    );
    assert.equal(reply.token[0], scale.keys[9]);
    assert.equal(reply.notes[0].pitch, 2);
  }
}
for (const bad of [
  [0, 1],
  [1, 2, 3],
  [0, 1, 1],
  [0, 2, 1],
  [0, 4, 12],
  [0, 4.5, 7],
]) {
  assert.throws(() => music.tuning(2, bad), RangeError);
}
assert.throws(() => music.tuning(12), RangeError);
const past = session();
past.add([{pitch: 0, t: 0, duration: 200}]);
music.use(music.tuning(0, patterns.major[1]));
past.add([{pitch: 0, t: 500, duration: 240}], true);
music.use(music.tuning(9, patterns.minor[1]));
assert.deepEqual(
  past.delta().notes.map(n => n[0]),
  [62, 60]
);
assert.equal(music.name(0), 'A4');
assert.equal(music.pitch(0), 440);
music.use(original);

for (const who of ['me', 'flower']) assert.equal(opening(who, assert.fail), who);
assert.equal(
  opening('either', () => 0.49999),
  'flower'
);
assert.equal(
  opening('either', () => 0.5),
  'me'
);
console.log(
  'Sky | 12 roots × 15 presets + custom, piano chords, written pitches, model mask, history and duet starts passed.'
);
