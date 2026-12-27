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
          if (e.data.notes) replies.push(e.data.notes);
        });
      }
      postMessage(data, ...args) {
        if (data.input) requests.push(data.input);
        return super.postMessage(data, ...args);
      }
    };
  });
  await p.goto(new URL('sky/', base).href);
  await p.waitForSelector('body.ready #engine[data-state=ready]');
  const k = p.keyboard;
  const chord = '#chords button:first-child';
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
  assert.equal(await p.locator('#keyboard [data-key]').count(), 16);
  await k.press('b');
  await p.waitForSelector('#keyboard', {state: 'hidden'});
  await p.click('#keys-toggle');
  await k.press('c');
  await p.selectOption('#root', '0');
  await p.selectOption('#pattern', 'major');
  await k.press('1');
  await p.click('#apply-scale');
  await k.press('Control+a');
  assert.deepEqual(await midi(), []);
  assert.equal(await p.textContent(chord + ' span'), 'C E G');
  await k.down('1');
  await k.down('1'); // OS repeat
  await k.down('f');
  await p.waitForTimeout(240);
  // Some keyboards omit the repeat bit or send adjacent up/down pairs.
  // Neither may release a held voice, start another, or enter history.
  await p.evaluate(() => {
    for (const [key, code] of [['1', 'Digit1'], ['f', 'KeyF']]) {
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
  await k.down('h');
  await k.down('k');
  assert.equal(await held(), 4);
  assert.deepEqual(await midi(), [48, 52, 55, 60, 64, 67]);
  await k.up('k');
  await k.up('h');
  await k.up('f');
  await p.waitForTimeout(1200);
  assert.equal(await p.evaluate(() => requests.length), 0);
  await k.up('1');
  await p.waitForFunction(() => replies.length);
  const {request, reply} = await p.evaluate(() => ({request: requests.at(-1), reply: replies.at(-1)}));
  assert.equal(request.harmony, 'auto');
  assert.equal(request.history.length, 6);
  assert(request.history.slice(0, 3).every(n => n.t === 0 && n.duration >= 1150));
  const start = reply.filter(n => n.offset === reply[0].offset);
  assert.equal(new Set(start.map(n => n.pitch)).size, 3);
  await p.waitForFunction(() => attacks.length >= 27);
  const played = (await tones()).slice(6, 9);
  assert.deepEqual(
    played.map(n => n.key),
    start.map(n => request.keys[n.pitch + 7])
  );
  assert(played.every(n => Math.abs(n.at - played[0].at) < 0.01));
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
  await k.down('Shift');
  await k.press('1');
  await k.press('a');
  assert.equal(await held(), 2);
  await p.waitForTimeout(1200);
  assert.equal(await p.evaluate(() => requests.length), 1);
  await k.up('Shift');
  assert.equal(await held(), 0);
  await p.waitForFunction(() => replies.length >= 2);
  const single = await p.evaluate(() => replies.at(-1));
  assert.equal(new Set(single.map(n => n.offset)).size, single.length);
  await k.press('Escape');
  await p.click('#duet');
  await p.selectOption('#harmony', 'chords');
  await p.click('#start-duet');
  await k.press('a');
  await p.waitForFunction(() => replies.length >= 3);
  assert.equal(await p.evaluate(() => replies[2].filter(n => n.offset === replies[2][0].offset).length), 3);
  await k.press('Escape');

  await p.click('#duet');
  await p.click('#solo');
  await clear();
  await p.focus(chord);
  for (const key of ['Enter', 'Space']) {
    for (let j = 0; j < 4; j++) await k.down(key);
    assert.equal(await held(), 1);
    await k.up(key);
    await p.waitForSelector('#keyboard .held', {state: 'hidden'});
  }
  assert.deepEqual(await midi(), [48, 52, 55, 48, 52, 55]);
  await clear();
  await k.down('Shift');
  await k.press('1');
  await k.press('1');
  await k.up('Shift');
  assert.deepEqual(await midi(), [48, 52, 55, 48, 52, 55]);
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
  await k.press('ArrowLeft');
  await k.down('a');
  await k.press('ArrowRight');
  await k.press('ArrowRight');
  await k.up('a');
  await k.press('k');
  assert.deepEqual(await midi(), [48, 72]);
  assert.equal(await held(), 0);
  await p.click('#pedal');
  await p.click(chord);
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
    'melody and chord modes, shift sustain, mouse pedal, range change and focus loss passed'
  );

  await clear();
  await k.press('l');
  await p.selectOption('#beats', '4');
  await p.selectOption('#tempo', '120');
  await p.click('#record');
  await p.waitForSelector('#record[aria-pressed=true]');
  const before = await count();
  assert.deepEqual(await midi(), []);
  await k.down('1');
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
  await k.press('r');
  await p.waitForFunction(() => attacks.length >= 9);
  assert.deepEqual(await midi(), [48, 52, 55]);
  await k.press('Escape');
  await clear();
  await k.press('l');
  await wait('First note');
  await k.down('1');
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
          args: ['--disable-audio-output', '--disable-background-networking'],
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
