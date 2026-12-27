// Exercise the real rolling attention buffer through its first wrap.
const path = require('node:path');
const assert = require('node:assert/strict');
const dir = path.resolve(process.argv[2]);
const net = require('./local.cjs')(dir);
const s = require(path.join(dir, 'session.js')).session(net);
const api = require(path.join(dir, 'network.js'));
const input = {seed: 42, room: 2100, entry: 1200, intent: 'lead', backing: [], history: [], previous: []};
const percentile = (arr, f) => arr.slice().sort((a, b) => a - b)[Math.floor(arr.length * f)];
function play(input) {
  s.plan(1, input);
  let reply;
  while (s.more()) reply = s.advance();
  assert(reply?.done && reply.notes.length >= 2);
  return reply.notes.map(x => [x.pitch, x.offset, x.duration]);
}
function fill(from, n) {
  const times = [];
  for (let i = 0; i < n; i++) {
    const j = i + from;
    s.sync({
      from: j,
      notes: [
        [
          [62, 64, 67, 69, 72, 64, 62, 57, 60][j % 9],
          15 + (j % 5),
          9 + (j % 4),
          j % 6 ? 14 : 52,
          j % 9 < 4 ? 0 : 8,
        ],
      ],
    });
    const t = performance.now();
    while (s.more()) s.advance();
    times.push(performance.now() - t);
  }
  const t = performance.now();
  const notes = play(input);
  const elapsed = Math.round(performance.now() - t);
  s.plan(2, {...input, seed: 41236});
  s.advance();
  s.advance();
  s.advance();
  s.cancel();
  assert.deepEqual(play(input), notes, 'a cancelled draft changed the committed score');
  const {context, pending} = s.status();
  assert.equal(context, Math.min(from+n, 2048));
  assert.equal(pending, 0);
  console.log(
    JSON.stringify({
      events: from + n,
      context,
      notes,
      medianMs: +percentile(times, 0.5).toFixed(2),
      p95Ms: +percentile(times, 0.95).toFixed(2),
      replyMs: elapsed,
    })
  );
}
s.sync({from: 0, notes: []});
while (s.more()) s.advance();
const cold = play(input);
let from = 0;
for (const n of [32, 224, 256, 512, 512, 512, 80]) {
  fill(from, n);
  from += n;
}
s.reset();
s.sync({from: 0, notes: []});
while (s.more()) s.advance();
assert.deepEqual(play(input), cold);
console.log(
  JSON.stringify({arenaBytes: api.pages * 65536, reset: 'matches cold', cancelled: 'matches original'})
);
