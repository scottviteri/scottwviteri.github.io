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

const model = require('../sky/quartet.js').load(require('../sky/weights.json'));
const {plan,context} = require('../sky/phrasing.js');
const notes = (keys, step = 312.5) => keys.map((pitch,i) => ({pitch,t:i*step,duration:155}));
const sample = {beat:625,beats:8,room:2250,intent:'loop',seed:17,
  history:notes([0,2,3,1]),backing:notes([-5,-3,-2,-4],625)};
const baseline = plan(model,sample);
assert.deepEqual(plan(model,sample),baseline);
assert.notDeepEqual(plan(model,{...sample,history:notes([0,-1,-3,-2])}),baseline);
assert.notDeepEqual(plan(model,{...sample,backing:notes([1,3,2,0],625)}),baseline);
const chord = notes([0,2,-3],0);
const poly = context({...sample,history:chord,backing:chord});
assert.equal(poly.fixed[0],5); // bottom repeating note
assert.equal(poly.human[0],10); // top live note
assert.equal(context({...sample,history:[{t:4999,pitch:5,duration:65}]}).human.at(-1),13);
let tested=0;
function validate(request) {
  const {step} = context(request);
  const answer = plan(model,request);
  assert.ok(answer.length>=2);
  let end=0;
  for(const {offset,duration,pitch,strength} of answer) {
    assert.ok(Number.isInteger(pitch) && Math.abs(pitch)<=7);
    assert.ok(Math.abs(offset/step - Math.round(offset/step))<1e-7);
    assert.ok(offset>=end && duration>=65 && strength>0 && strength<=1.05);
    end=offset+duration;
  }
  assert.ok(end<=request.room+1e-6);
  tested++;
}
for(const beats of [4,6,8,12,16]) {
  for(const bpm of [60,72,80,90,96,100,108,120,132,144]) {
    const beat=60000/bpm;
    validate({...sample,beats,beat,room:Math.min(2600,beat*beats*.45),seed:beats*bpm});
  }
}
for(const intent of ['lead','answer','invite']) {
  for(const history of [[],chord,notes([0,2,3,1]),notes([-7,7,-7,7],350),notes([3,3,3,3],750)]) {
    validate({intent,history,room:2100,seed:1977});
  }
}
console.log('Sky | Learned partner passed paired input, polyphony, timing and pitch checks for',tested,'settings.');
