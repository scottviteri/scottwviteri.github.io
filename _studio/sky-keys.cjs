// Exercise the desktop instrument, checking the actual oscillator pitches,
// the worker's input and reply, and the attacks that reach the audio graph.
'use strict';
const assert = require('node:assert/strict');
const pw = require('playwright');
const engine = process.env.SKY_ENGINE || 'chromium';
const base = process.env.ELSEWHERE_BASE || 'http://127.0.0.1:8779/';

async function check(b) {
  const p = await b.newPage({viewport: {width: 1366, height: 768}, reducedMotion: 'reduce'});
  const errors = [];
  p.on('pageerror', e => errors.push(e.message));
  p.setDefaultTimeout(7500);
  await p.addInitScript(() => {
    window.attacks = [];
    window.gains = [];
    window.requests = [];
    window.replies = [];
    const ramp = AudioParam.prototype.exponentialRampToValueAtTime;
    const linear = AudioParam.prototype.linearRampToValueAtTime;
    AudioParam.prototype.linearRampToValueAtTime = function (gain, at) {
      gains.push(gain);
      return linear.call(this, gain, at);
    };
    AudioParam.prototype.exponentialRampToValueAtTime = function (hz, at) {
      if (hz > 1) attacks.push({key: Math.round(69 + 12 * Math.log2(hz / 440)), at});
      return ramp.call(this, hz, at);
    };
    const Worker = window.Worker;
    window.Worker = class extends Worker {
      constructor(...args) {
        super(...args);
        this.addEventListener('message', e => {
          if (e.data.notes && e.data.done) replies.push(e.data.notes);
        });
      }
      postMessage(data, ...args) {
        if (data.input) requests.push(data.input);
        return super.postMessage(data, ...args);
      }
    };
  });
  await p.goto(new URL('sky/', base).href);
  await require('./sky-load.cjs')(p);
  await p.selectOption('#harmony','chords',{force:true});
  const k = p.keyboard;
  const chord = '[data-code="Digit1"]';
  const holdChord = async () => {
    await k.down('Space');
    await k.down('1');
    await k.up('Space');
  };
  const tones = () => p.evaluate(() => attacks.filter((x, i) => i % 3 === 0));
  const midi = async () => (await tones()).map(n => n.key);
  const count = async () => parseInt(await p.textContent('#memory-count'), 10);
  const clear = () =>
    p.evaluate(() => {
      attacks.length = 0;
    });
  const held = () => p.locator('#keyboard .held').count();
  const wait = s => p.waitForFunction(t => document.querySelector('#hint').textContent.includes(t), s);
  assert(await p.isVisible('#keyboard'));
  assert.equal(await p.locator('#keyboard [data-key]').count(), 45);
  assert.equal(await p.locator('#keyboard .gap:disabled').count(), 9);
  const labels = () => p.locator('#piano span').allTextContents();
  const original = await labels();
  assert.equal(new Set(original.filter(Boolean)).size, 35);
  await p.click('#keys-toggle');
  await p.waitForSelector('#keyboard', {state: 'hidden'});
  await p.click('#keys-toggle');
  await p.click('#scale');
  await p.selectOption('#root', '0');
  await p.selectOption('#pattern', 'major');
  await k.press('1');
  await p.click('#apply-scale');
  await k.press('Control+a');
  assert.deepEqual(await midi(), []);
  assert.deepEqual(await labels(), original);
  await k.press('1');
  await k.down('Space');
  assert.deepEqual(await midi(), []);
  assert.deepEqual(await p.locator('#piano .chord b').allTextContents(), ['C','Dm','Em','F','G','Am','B°','C']);
  await k.down('1');
  await k.up('Space');
  await k.down('1'); // OS repeat
  await k.down('q');
  await p.waitForTimeout(240);
  // Some keyboards omit the repeat bit or send adjacent up/down pairs.
  // Neither may release a held voice, start another, or enter history.
  await p.evaluate(() => {
    for (const [key, code] of [['1', 'Digit1'], ['q', 'KeyQ']]) {
      const send = type =>
        document.body.dispatchEvent(new KeyboardEvent(type, {key, code, repeat: false, bubbles: true, cancelable: true}));
      for (let i = 0; i < 8; i++) {
        if (i % 2) send('keyup');
        send('keydown');
      }
    }
  });
  await p.waitForTimeout(80);
  assert.equal(await count(), 0);
  await k.down('e');
  await k.down('t');
  await p.waitForFunction(() => document.querySelectorAll('#piano .you').length === 7);
  assert.equal(await p.textContent('#you-notes'), 'C3  E3  G3  C4  E4  G4');
  assert.equal(await p.isVisible('#connection'), false, 'reduced motion');
  assert.equal(await held(), 4);
  assert.deepEqual(await midi(), [48, 52, 55, 60, 64, 67]);
  await k.up('t');
  await k.up('e');
  await k.up('q');
  await p.waitForTimeout(1200);
  assert.equal(await p.evaluate(() => requests.length), 0);
  await k.up('1');
  await p.waitForFunction(() => replies.length);
  const {request, reply} = await p.evaluate(() => ({request: requests.at(-1), reply: replies.at(-1)}));
  assert.equal(request.harmony, 'chords');
  assert.deepEqual(request.history.map(n => n.key), [48,52,55,60,64,67]);
  assert(request.history.slice(0, 3).every(n => n.t === 0 && n.duration >= 1150));
  const start = reply.filter(n => n.offset === reply[0].offset);
  assert.equal(new Set(start.map(n => n.key)).size, 3);
  await p.waitForFunction(() => attacks.length >= 27);
  await p.waitForSelector('#piano .flower');
  const played = (await tones()).slice(6, 9);
  assert.deepEqual(
    played.map(n => n.key),
    start.map(n => n.key)
  );
  assert(played.every(n => n.at === played[0].at), 'reply chord must use one audio timestamp');
  await wait('Your turn');
  assert.equal(await count(), 6 + reply.length);
  await k.press('Escape');
  console.log(
    engine,
    'six live voices, no repeats, chronological chord history and three simultaneous AI pitches passed'
  );

  await p.click('#duet');
  await p.selectOption('#harmony', 'melody');
  await p.click('input[value=me] + span');
  await p.click('#start-duet');
  await clear();
  await p.click('#pedal');
  await holdChord();
  await k.up('1');
  await k.press('q');
  assert.equal(await held(), 2);
  await p.waitForTimeout(1200);
  assert.equal(await p.evaluate(() => requests.length), 1);
  await p.click('#pedal');
  assert.equal(await held(), 0);
  await p.waitForFunction(() => replies.length >= 2);
  const single = await p.evaluate(() => replies.at(-1));
  assert.equal(new Set(single.map(n => n.offset)).size, single.length);
  await k.press('Escape');
  await p.click('#duet');
  await p.selectOption('#harmony', 'chords');
  await p.click('#start-duet');
  await k.press('q');
  await p.waitForFunction(() => replies.length >= 3);
  assert.equal(await p.evaluate(() => replies[2].filter(n => n.offset === replies[2][0].offset).length), 3);
  await k.press('Escape');

  await p.click('#duet');
  await p.click('#solo');
  await clear();
  await p.focus('[data-code="KeyC"]');
  for (let j = 0; j < 4; j++) await k.down('Enter');
  assert.equal(await held(), 1);
  await k.up('Enter');
  await k.press('Space');
  await p.waitForSelector('#keyboard .held', {state: 'hidden'});
  assert.deepEqual(await midi(), [48]);
  await clear();
  await p.click('#pedal');
  await k.press('Space+1');
  await k.press('Space+1');
  await p.click('#pedal');
  assert.deepEqual(await midi(), [48,52,55,48,52,55]);
  assert.equal(await held(), 0);
  console.log(engine, 'repeat flags, unmarked repeats, paired releases, focused buttons and deliberate reattacks passed');
  await p.evaluate(() => {
    gains.length = 0;
  });
  await k.press('ArrowDown+f');
  await k.press('f');
  await k.press('ArrowUp+f');
  const levels = await p.evaluate(() => gains.filter((_, i) => i % 3 === 0));
  assert(levels[0] < levels[1] && levels[1] < levels[2]);
  await clear();
  await k.down('q');
  await k.down('ShiftLeft');
  await k.press('w');
  await k.up('ShiftLeft');
  await k.down('ShiftRight');
  await k.down('BracketRight');
  await k.up('ShiftRight');
  await p.waitForSelector('[data-code=BracketRight][data-extra="G6"]');
  await k.up('BracketRight');
  await k.up('q');
  assert.deepEqual(await midi(), [60,50,91]);
  await p.waitForSelector('#keyboard .held', {state: 'hidden'});
  await p.click('#pedal');
  await p.click('#chord-layer');
  await p.click(chord);
  await p.click('#chord-layer');
  await p.click('[data-key="F"]');
  assert.equal(await held(), 2);
  await p.click('#pedal');
  assert.equal(await held(), 0);
  await k.down('2');
  await p.evaluate(() => window.dispatchEvent(new Event('blur')));
  assert.equal(await held(), 0);
  await k.up('2');
  await k.press('Escape');
  console.log(
    engine,
    'melody and chord replies, temporary octaves, mouse pedal, range change and focus loss passed'
  );

  await clear();
  await p.click('#scale');
  await p.selectOption('#pattern','chromatic');
  await p.click('#apply-scale');
  assert.deepEqual(await labels(), original);
  await k.down('Space');
  assert.deepEqual(await p.locator('#piano .chord b').allTextContents(), ['C','Dm','Em','F','G','Am','B°','C']);
  await k.up('Space');
  for (const row of ['1234567890-=', 'qwertyuiop[]', "asdfghjkl;'", 'zxcvbnm,./']) {
    for (const key of row) await k.press(key);
  }
  assert.deepEqual(await midi(), [
    61,63,66,68,70,73,75,78, 60,62,64,65,67,69,71,72,74,76,77,79,
    46,49,51,54,56,58, 45,47,48,50,52,53,55,57,59,60,
  ]);
  assert(await p.isVisible('#keyboard'));
  assert.equal(await p.locator('dialog[open]').count(), 0);
  await k.press('Escape');
  await p.emulateMedia({reducedMotion: 'no-preference'});
  await k.down('2');
  await p.waitForSelector('#connection:visible');
  await p.waitForFunction(() => {
    const ctx = document.querySelector('#connection').getContext('2d');
    const {width,height} = ctx.canvas;
    return ctx.getImageData(0,0,width,height).data.some(x => x);
  });
  await k.up('2');
  await k.press('Escape');
  await p.click('#scale');
  await p.selectOption('#pattern','major');
  await p.click('#apply-scale');
  await clear();
  await p.click('#play');
  await p.waitForFunction(() => attacks.length >= 3);
  assert.deepEqual(await midi(), [61], 'C sharp survives replay in major');
  await k.press('Escape');
  console.log(engine,'all 35 pitches, punctuation, gaps, unchanging labels, chromatic chords and key trails passed');

  await clear();
  await p.click('#loop');
  await p.selectOption('#beats', '4');
  await p.selectOption('#tempo', '120');
  await p.click('#record');
  await p.waitForSelector('#record[aria-pressed=true]');
  const before = await count();
  assert.deepEqual(await midi(), []);
  await k.down('Space');
  assert.deepEqual(await midi(), []);
  await k.down('1');
  await k.up('Space');
  await p.waitForTimeout(400);
  await k.up('1');
  await p.waitForFunction(() => attacks.length >= 18);
  const loop = await tones();
  assert.deepEqual(
    loop.map(n => n.key),
    [48, 52, 55, 48, 52, 55]
  );
  for (let i = 0; i < 3; i++) assert(Math.abs(loop[i + 3].at - loop[i].at - 2) < 0.1);
  assert.equal(await count(), before + 3);
  await p.waitForTimeout(330);
  await p.click('#record');
  await p.waitForSelector('#library[open] #save[href]');
  const [download] = await Promise.all([p.waitForEvent('download'), p.click('#save')]);
  const wav = await require('node:fs/promises').readFile(await download.path());
  assert.equal(wav.toString('ascii', 0, 4), 'RIFF');
  const rate = wav.readUInt32LE(24);
  for (const start of [0, 2]) {
    let peak = 0;
    for (let j = 44 + 4 * rate * start; j < Math.min(wav.length, 44 + 4 * rate * (start + 0.55)); j += 2)
      peak = Math.max(peak, Math.abs(wav.readInt16LE(j)));
    assert(peak > 500 && peak < 32767);
  }
  await p.click('#close-library');
  await k.press('Escape');
  await clear();
  await p.click('#scale');
  await p.selectOption('#root', '6');
  await p.click('#apply-scale');
  await p.click('#play');
  await p.waitForFunction(() => attacks.length >= 9);
  assert.deepEqual(await midi(), [48, 52, 55]);
  await k.press('Escape');
  await clear();
  await p.click('#scale');
  await p.selectOption('#root', '0');
  await p.click('#apply-scale');
  await p.click('#loop');
  await wait('First note');
  await holdChord();
  await p.waitForTimeout(2240);
  assert.equal(await held(), 1);
  assert.deepEqual(await midi(), [48, 52, 55]);
  await k.up('1');
  await p.waitForFunction(() => attacks.length >= 18);
  const through = await tones();
  assert.deepEqual(through.map(n => n.key), [48, 52, 55, 48, 52, 55]);
  assert(Math.abs(through[3].at - through[0].at - 4) < 0.1);
  await k.press('Escape');
  assert.deepEqual(errors, []);
  console.log(engine, 'silent loop entry, three-note repeat, recording and replay passed');
}
(async () => {
  const b = await pw[engine].launch(
    engine === 'chromium'
      ? {
          executablePath: process.env.CHROMIUM_PATH,
          args: ['--mute-audio', '--disable-audio-output', '--disable-background-networking'],
        }
      : {}
  );
  try {
    await check(b);
  } finally {
    await b.close();
  }
})().catch(e => {
  console.error(e);
  process.exitCode = 1;
});
