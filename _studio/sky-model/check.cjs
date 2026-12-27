// Compare the browser's LSTM against the quantized PyTorch model on 64
// consecutive steps. This also catches gate-order or state-carry bugs.
const fs = require('node:fs'),
  assert = require('node:assert/strict');
const Q = require('../../sky/quartet.js');
const net = Q.load(JSON.parse(fs.readFileSync(process.argv[2])));
const {input, logits} = JSON.parse(fs.readFileSync(process.argv[3]));
let max = 0,
  worst = 0,
  agrees = 0;
const m = net.blank();
for (let i = 0; i < input.length; i++) {
  const actual = net.step(m, ...input[i]),
    target = logits[i];
  if (actual.indexOf(Math.max(...actual)) === target.indexOf(Math.max(...target))) agrees++;
  for (let j = 0; j < actual.length; j++) {
    const e = Math.abs(actual[j] - target[j]);
    if (e > max) {
      max = e;
      worst = i;
    }
  }
}
console.log({maxLogitError: max, step: worst, argmaxMatches: agrees, steps: input.length});
assert(max < 1e-4 && agrees === input.length);
