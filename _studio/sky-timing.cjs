// Deterministic free-duet timing checks. No audio device or model download.
'use strict';
const assert = require('node:assert/strict');
const {listen, forecast} = require('../sky/timing.js');
const music = require('../sky/music.js');
const scale = music.tuning(0, [0,2,4,5,7,9,11]);

function note(start, key, duration = 120) {
  return {start, line:{tones:[{key,t:0}], duration}};
}
const tap = [note(0,60)];
const pickup = [note(0,60),note(500,62)];
const open = [...pickup, note(1000,64), note(1500,67)];
const landing = [...open.slice(0,3), note(1500,60,810)];
const staccato = listen(open,1620,scale);
const held = listen(landing,2310,scale);
assert.equal(staccato.grid.beat,500);
assert.equal(staccato.at%500,0);
assert.equal(held.at%500,0);
assert(staccato.at-staccato.release > 1500);
assert(held.at-held.release >= 500 && held.at-held.release < 1050);
assert.equal(staccato.arrival(500),staccato.at);
assert(staccato.arrival(2500)>staccato.at);
assert(held.arrival(2500) >= 1500+2500 && held.arrival(2500)<2310+2500);
assert.equal(listen(open,1620,scale,0,'patient').at,staccato.at+1000);
assert.equal(listen(open,1620,scale,0,'cue').arrival(500),Infinity);
assert(listen(open,1620,scale,2800).at >= 1620+2800);

const chord = [...tap,note(15,64),note(30,67)];
assert.equal(listen(chord,150,scale).grid,null);
assert.equal(listen(chord,150,scale).at-150,listen(tap,120,scale).at-120);
assert(listen(pickup,620,scale).at-620 > 1500);
const rests = [...pickup,note(1000,64),note(3000,60),note(3500,62),note(4000,64)];
assert(listen(rests,4120,scale).at-4120 > 1880);
const slide = [note(0,60,1500)];
slide[0].line.tones.push({key:62,t:1300});
assert(listen(slide,1500,scale).arrival(2800)>4100);
const irregular = [0,352,1284,1644,2069].map(t=>note(t,62));
assert.equal(listen(irregular,2189,scale).grid,null);
for (let beat=360; beat<=800; beat+=20) {
  const motif = [0,1,1.5,2,3,4,5,5.5].map((v,i)=>note(2000+v*beat+[0,6,-8,12,-8,6,-10,4][i],65));
  const turn = listen(motif,motif.at(-1).start+120,scale);
  assert(Math.abs(turn.grid.beat-beat) < 6);
  const multiple = Math.round((turn.at-2000)/beat);
  assert(Math.abs(turn.at-2000-multiple*beat) < 25);
}
// Ignore zero-time chord mass, even when it dominates the distribution.
const logits = new Float32Array(512).fill(-Infinity);
logits[0] = 45;
logits[25] = Math.log(.78);
logits[110] = Math.log(.22);
assert.equal(forecast(logits),2200);
assert.equal(forecast(new Float32Array(512).fill(-Infinity)),0);
console.log('Sky timing | rests, chords, slides, held endings, uneven timing, 23 pulses, model forecast and overrides passed.');
console.log('120 BPM • short phrase',staccato.at-1620,'ms • held tonic',held.at-2310,'ms • longer forecast',staccato.arrival(2500)-1620,'ms');
