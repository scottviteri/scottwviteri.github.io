// Geometry, two-way playback and music. No browser or audio hardware needed.
'use strict';
const assert = require('node:assert/strict');
const rain = require('../sky/rain.js');
const {pitch} = require('../sky/music.js');

for (const [w,h] of [[360,720],[740,275],[1050,735],[768,900],[1400,900],[320,330]]) {
  for (let i=0; i<=180; i++) {
    const turn = Math.PI*i/180;
    const s = rain.framing(w,h,turn);
    const a = turn - (h>w ? Math.PI/2 : 0);
    for (const x of [-767,769]) for (const y of [-465,559]) {
      assert.ok(s*Math.abs(x*Math.cos(a) - y*Math.sin(a)) < w/2);
      assert.ok(s*Math.abs(x*Math.sin(a) + y*Math.cos(a)) < h/2);
    }
  }
  for (const flower of rain.flowers) {
    const {x,y} = rain.toScreen(flower,h>w);
    assert.deepEqual(rain.toPaper(x,y,h>w),flower);
    assert.equal(y>0,flower===rain.flowers[0]);
  }
}

for (let y=-1300; y<=1300; y++) {
  assert.ok(pitch(y)>0 && pitch(y)<=pitch(y-1));
  assert.ok(Math.abs(pitch(y)*pitch(-y)/pitch(0)**2-1)<1e-10);
}

const gesture = rain.begin(220,-156);
rain.add(gesture,100,-80,100);
rain.add(gesture,-50,80,730);
rain.add(gesture,-128,96,780);
rain.finish(gesture,810);
assert.deepEqual(gesture.notes.map(p=>p.t),[0,100,730]);
assert.equal(gesture.beads.at(-1),gesture.path.at(-1));
const samples = [gesture, rain.sample(), rain.begin(0,0)];
for (const line of samples) {
  const a = rain.performanceOf(line,300,1);
  const b = rain.performanceOf(line,300,-1);
  assert.notEqual(a.lead,b.lead);
  const start = 300 + line.duration + rain.responseDelay;
  for (const note of line.notes) {
    const phase = rain.phase(a,300+note.t);
    assert.equal(phase.elapsed,note.t);
    assert.equal(rain.phase(b,start+note.t).reply,note.t);
  }
  assert.ok(rain.phase(b,300).total > line.duration*2 + rain.responseDelay);
}
assert.equal(rain.performanceOf(gesture,0,1).lead,1);
assert.equal(rain.performanceOf(rain.sample(),0,1).lead,0);
console.log('Sky | All four corners fit through every turn. The two voices invert pitch and preserve timing.')
