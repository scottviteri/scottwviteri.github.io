// Geometry, two-way playback and music. No browser or audio hardware needed.
'use strict';
const assert = require('node:assert/strict');
const rain = require('../sky/rain.js');
const {question, timeline} = require('../sky/duet.js');
const {pitch, name} = require('../sky/music.js');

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

for (let d=-7; d<=7; d++) {
  assert.ok(pitch(d)>pitch(d-1));
  assert.ok(Math.abs(pitch(d)*pitch(-d)/pitch(0)**2-1)<1e-10);
  assert.equal(rain.degree(-d*40,600),d);
  assert.equal(rain.degree(-d*80,1200),d);
  assert.match(name(d),/^[DEGAC][2345]$/);
}
assert.equal(name(0),'D4');
assert.equal(rain.degree(-23,600,0),0); // ignore boundary jitter
assert.equal(rain.degree(-25,600,0),1);
const line = rain.begin({x:220,y:-156},2,.4);
for (let i=1; i<=40; i++) {
  assert.equal(rain.add(line,{x:220-10*i,y:-156},2,10*i),false);
}
assert.equal(line.tones.length,1);
assert.equal(rain.add(line,{x:-128,y:96},-1,780),true);
rain.finish(line,810);
assert.deepEqual(line.tones,[{pitch:2,t:0},{pitch:-1,t:780}]);
assert.equal(line.beads.at(-1),line.path.at(-1));
const reply = rain.mirror(line);
assert.deepEqual(reply.tones,[{pitch:-2,t:0},{pitch:1,t:780}]);
assert.equal(rain.flower(reply.path[0],1),rain.flower(line.path[0],-1));
assert.deepEqual(rain.mirror(reply),line);

const noop = () => {};
const empty = timeline(8,96);
assert.equal(empty.period,5000);
empty.due(25000,25090,assert.fail,assert.fail);
assert.equal(empty.origin,null);
empty.start(0,4);
const ticks = [];
for (let t=0; t<2400; t+=17) empty.due(t,t+90,b=>ticks.push(b),assert.fail);
assert.deepEqual(ticks,[-4,-3,-2,-1]);
assert.equal(empty.position(2500).beat,0);
assert.equal(empty.record(line,2000,false),undefined);
assert.equal(empty.entries.length,0);

// Exercise irregular frames and fractional beats over many passes. Every
// scheduled note must be the original offset plus whole periods, exactly once.
for (const [n,bpm] of [[4,144],[6,96],[8,90],[12,108],[16,60]]) {
  const loop=timeline(n,bpm), times=[];
  loop.record(line,392,false);
  loop.record(reply,759,false);
  assert.equal(loop.origin,392);
  assert.equal(loop.record(reply,470+loop.period,false),undefined);
  assert.equal(loop.entries.length,2);
  const end=loop.origin+loop.period*40+410;
  for(let t=392; t<end; t+=17+t%37) {
    loop.due(t,t+90,noop,(entry,at)=>times.push(at));
  }
  assert.equal(times.length,80);
  for (let i=0;i<40;i++) {
    assert.equal(times[i*2],392+(i+1)*loop.period);
    assert.equal(times[i*2+1],759+(i+1)*loop.period);
  }
  const layer=loop.record(line,loop.origin+loop.period*41+100,true);
  assert.equal(layer.next,42);
  assert.ok(Math.abs(layer.offset-100)<.00001);
  const room=loop.period*.45;
  for (const seed of [0,.3,.6,.999]) {
    const q=question(loop.entries,room,loop.beat,()=>seed);
    assert.ok(q.length>=3 && q.every(p=>Math.abs(p.pitch)<=5));
    for(const note of q) {
      const tick=4*note.offset/loop.beat;
      assert.ok(Math.abs(tick-Math.round(tick))<1e-8);
    }
    assert.ok(q.at(-1).offset+q.at(-1).duration<=room+1e-6);
    assert.notEqual(q[0].pitch,q[1].pitch);
  }
}
assert.notDeepEqual(question([],2100,null,()=>0),question([],2100,null,()=>.99));
console.log('Sky | Geometry, pitch, slides, inversion, improvised questions, count-in, 40-pass timing and layering passed.');
