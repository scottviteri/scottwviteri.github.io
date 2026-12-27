'use strict';
const net = require('./local.cjs')(require('node:path').resolve(process.argv[2]));
const notes = JSON.parse(require('node:fs').readFileSync(0, 'utf8'));
const heads = {pitch: 0, velocity: 1, duration: 2, delta_time: 3, program: 4};
const result = [];
for (let i = 0; i < notes.length - 1; i++) {
  const hidden = net.push(notes[i], i);
  const out = {};
  net.sample(hidden, (key, values) => {
    out[key] = Array.from(values);
    return notes[i + 1][heads[key]];
  });
  result.push(out);
}
console.log(JSON.stringify(result));
