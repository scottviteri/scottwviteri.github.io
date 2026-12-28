// Inference with the shipped weights. Compare the actual decoder choices
// with the unmodified conditional logits, then score an unfinished phrase.
'use strict';
const assert = require('node:assert/strict');
const path = require('node:path');
const dir = path.resolve(__dirname, '../../../sky/large');
const net = require('./local.cjs')(dir);
const music = require(path.join(dir, '../music.js'));
const history = require(path.join(dir, '../history.js'));
const {session} = require(path.join(dir, 'session.js'));
const {margin} = require(path.join(dir, 'network.js'));
const keys = music.scale.keys;
const out = process.argv[2];
let example;
let verify = false, checked = 0;
const model = session({
  ...net,
  push(note, at) {
    assert.equal(note[4], 0, 'both players must stay on one track');
    return net.push(note, at);
  },
  sample(hidden, choose) {
    return net.sample(hidden, (field, logits, partial) => {
      const chosen = choose(field, logits, partial);
      if (verify && field !== 'program') {
        const possible = field === 'pitch' ? keys : Array.from(logits.keys()).slice(field === 'velocity' ? 0 : 1);
        assert.equal(logits[chosen], Math.max(...possible.map(i => logits[i])), field);
        checked++;
      }
      return chosen;
    });
  }
}, {singleTrack:true});
const motif = [0,3,2,0,1,4,3,1,-1,2,1,-1,0,3,1,0];
const phrase = (gaps, length) => {
  let t = 0;
  return Array.from({length}, (_, i) => {
    const gap = gaps[i % gaps.length];
    const n = {pitch:motif[i%motif.length], t, duration:Math.round(gap * (i%4===2 ? 0.42 : 0.72))};
    t += gap;
    return n;
  });
};
function play(input) {
  verify = input.response === 'continue' && input.harmony === 'melody' && !input.beat;
  model.plan(1,input);
  let result;
  let forecast;
  while(model.more()) {
    result = model.advance();
    if (result?.forecast !== undefined) forecast = result.forecast;
  }
  if (input.listen) assert(forecast > 0 && forecast <= 10220 && forecast % 20 === 0);
  assert(result.done);
  assert(result.notes.length > 0 && result.notes.length <= margin);
  const stacks = new Map();
  for (const note of result.notes) {
    assert(keys[7+note.pitch] && note.offset + note.duration <= input.room + 1e-5);
    if(input.beat) assert(Math.abs(note.offset * 4 / input.beat - Math.round(note.offset * 4 / input.beat)) < 1e-6);
    if(!stacks.has(note.offset)) stacks.set(note.offset, new Set());
    const stack = stacks.get(note.offset);
    assert(!stack.has(note.pitch));
    stack.add(note.pitch);
    assert(stack.size <= (input.harmony === 'melody' ? 1 : 3));
  }
  if(input.harmony === 'chords') assert.equal(stacks.get(0).size,3);
  return result.notes;
}

for (const gaps of [[180,410,170,570],[440,150,330,250]]) {
  const call = phrase(gaps,38);
  const h = history.session();
  h.add(call);
  model.reset();
  model.sync(h.delta());
  const input = {keys, room:8000, history:call, previous:[], backing:[], entry:1350, response:'continue', intent:'lead', harmony:'melody', seed:113};
  const reply = play(input);
  if (!example) example = {call, reply};
  assert.equal(model.status().context,call.length);
  // Hold out the end of the current repetition. No target is passed to
  // the decoder, only the actual performance up to the hand-off.
  const expected = phrase(gaps,54).slice(call.length);
  assert.deepEqual(reply.map(n=>n.pitch), expected.map(n=>n.pitch));
  const shifts = reply.map((n,i)=>i ? n.offset-reply[i-1].offset : n.entrance*20);
  assert.deepEqual(shifts,expected.map((n,i)=>Math.round(gaps[(i+call.length-1)%gaps.length]/20)*20));
  assert.deepEqual(play({...input,intent:'answer',seed:99812,entry:2900,listen:true}),reply);
  console.log('38-note prompt, first four gaps',shifts.slice(0,4),'ms, all 16 following pitches and gaps matched.');
  for(const harmony of ['auto','chords','melody']){
    play({...input, harmony, response:'vary', beat:60000/144, room:750});
    play({...input, harmony, response:'free', room:2100});
  }
  // Only an audible attack enters history. The turn-taking pause stays out of its model time.
  const onset = call.at(-1).t + 1420;
  h.add([{...reply[0],t:onset}],true);
  assert.equal(h.lastTime,onset);
  assert.equal(h.delta().notes.at(-1)[3],reply[0].entrance);
  model.sync(h.delta(call.length));
  model.plan(2,input);
  model.advance();
  model.advance();
  model.cancel();
  assert.equal(model.status().context,call.length + 1);
}
console.log(checked,'conditional maxima verified against raw logits. Seed, interruption, loop, harmony and timing checks passed.');

// Optional reproducible listening comparison, using the old hand-off,
// two-part conditioning and sampler for A and the tested continuation for B.
if(out) {
  const {call, reply} = example;
  net.condition([0,8],6);
  const original = session(net);
  const score = history.session();
  score.add(call);
  original.sync(score.delta());
  const entry = 1100 + call.at(-1).duration;
  original.plan(1,{history:call,keys,previous:[],backing:[],room:2100,entry,harmony:'melody',intent:'lead',seed:20261227});
  let old;
  while(original.more()) old = original.advance();
  const prompt = call.map(n=>[n.t,n.pitch,n.duration,0,1]);
  const start = call.at(-1).t + entry;
  const data = [old.notes,reply].map(notes=>notes.map(n=>[start+n.offset,n.pitch,n.duration,1,+n.strength.toFixed(5)]));
  const code = '// Generated by _studio/sky-model/large/continuation.cjs\n' +
    'const SkyPrompt = '+JSON.stringify(prompt)+';\n'+
    'const SkyExamples = '+JSON.stringify(data)+'.map(notes => SkyPrompt.concat(notes));\n';
  require('node:fs').writeFileSync(out,code);
}
