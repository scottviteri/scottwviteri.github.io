// Identical seeds, latest calls, last replies, retrieval hints and rules.
// Only the first 16 notes in the transformer's real score change.
'use strict';
const path = require('node:path');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const dir = path.resolve(process.argv[2]);
const net = require('./local.cjs')(dir);
const H = require(path.resolve(dir, '../history.js'));
const S = require(path.resolve(dir, 'session.js'));
const melody = [
  [
    [-6, -5, -4, -2],
    [-4, -3, -2, 0],
    [-5, -4, -3, -1],
    [-3, -2, -1, 1],
  ],
  [
    [6, 5, 4, 2],
    [4, 3, 2, 0],
    [5, 4, 3, 1],
    [3, 2, 1, -1],
  ],
];
const call = [0, 1, 3, 2];
const bridge = [
  [1, 2, 4, 3],
  [2, 0, -2, -1],
  [0, 1, -1, 0],
  [-2, 0, 1, 0],
  [1, 2, 4, 3],
  [0, -2, -1, 0],
];
function past(variant, shared) {
  const memory = H.session();
  let now = 0;
  function add(phrase, flower) {
    const notes = phrase.map((pitch, i) => ({pitch, t: now + i * 300, duration: 200, flower}));
    memory.add(notes, flower);
    now += 2200;
    return notes;
  }
  const opening = melody[variant].flatMap((line, i) => add(line, i % 2 === 1));
  const middle = Array.from({length: shared / 4 - 1}, (_, i) => bridge[i % bridge.length]).flatMap(
    (line, i) => add(line, i % 2 === 1)
  );
  const at = now;
  const ending = add(call, false);
  const history = ending.map(({t, pitch, duration}) => ({t: t - at, pitch, duration}));
  const input = {
    intent: 'answer',
    entry: 1300,
    room: 2100,
    history,
    backing: [],
    previous: middle.slice(-4).map(n => n.pitch),
    past: memory.recall(at, history),
    seed: 20261227,
  };
  return {opening, middle, ending, input, score: memory.delta()};
}
function run(data) {
  let last;
  const facade = {clear: () => net.clear(), sample: net.sample, push: (n, t) => (last = net.push(n, t))};
  const s = S.session(facade);
  s.sync(data.score);
  while (s.more()) s.advance();
  let dist;
  net.sample(last, (name, logits) => {
    if (name === 'pitch') {
      const p = Array.from(logits, x => Math.exp(x));
      const sum = p.reduce((a, b) => a + b, 0);
      dist = p.map(a => a / sum);
    }
    return {delta_time: 65, program: 8, pitch: 62, duration: 10, velocity: 18}[name];
  });
  s.plan(25, data.input);
  let r;
  while (s.more()) r = s.advance();
  assert(r.done);
  return {dist, reply: r.notes, context: r.context};
}
for (const shared of process.env.SKY_FULL ? [24, 128, 512, 2032] : [24, 128, 512]) {
  const a = past(0, shared),
    b = past(1, shared);
  assert.deepEqual(a.input, b.input);
  assert.deepEqual(a.score.notes.slice(16), b.score.notes.slice(16));
  const first = run(a),
    second = run(b);
  const distance = first.dist.reduce((x, p, i) => x + Math.abs(p - second.dist[i]), 0) / 2;
  const pitch = r => r.reply.map(n => n.pitch);
  console.log(
    JSON.stringify({
      shared,
      notes: first.context,
      seed: a.input.seed,
      pitchTV: +distance.toFixed(6),
      A: pitch(first),
      B: pitch(second),
    })
  );
  assert(distance > 1e-5);
  if (shared === 24) {
    assert.notDeepEqual(first.reply, second.reply);
    if (process.argv[3])
      fs.writeFileSync(
        process.argv[3],
        JSON.stringify(
          {
            A: {...a, output: first},
            B: {...b, output: second},
          },
          null,
          2
        ) + '\n'
      );
  }
}
