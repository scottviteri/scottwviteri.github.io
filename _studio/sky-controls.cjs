// Exercise the controls through touch and keyboard. Read actual scheduled
// oscillator frequencies to check retuning, including live loop layers.
'use strict';
const pw = require('playwright');
const assert = require('node:assert/strict');
const base = process.env.ELSEWHERE_BASE || 'http://127.0.0.1:8779/';
const engine = process.env.SKY_ENGINE || 'chromium';
async function verify(browser) {
  const p = await browser.newPage({
    isMobile: true,
    hasTouch: true,
    viewport: {width: 390, height: 844},
    reducedMotion: 'reduce',
  });
  const errors = [];
  p.on('pageerror', e => errors.push(e.message));
  p.setDefaultTimeout(7000);
  await p.addInitScript(() => {
    window.tones = [];
    const ramp = AudioParam.prototype.exponentialRampToValueAtTime;
    AudioParam.prototype.exponentialRampToValueAtTime = function (hz, at) {
      if (hz > 1) window.tones.push({key: Math.round(69 + 12 * Math.log2(hz / 440)), at});
      return ramp.call(this, hz, at);
    };
    window.coin = 0.8;
    Math.random = () => window.coin;
  });
  const tap = selector => p.tap(selector);
  const ready = () => p.waitForSelector('body.ready #engine[data-state=ready]');
  const hint = text => p.waitForFunction(t => document.querySelector('#hint').textContent.includes(t), text);
  const tones = () => p.evaluate(() => window.tones.filter((_, i) => i % 3 === 0));
  const reset = () =>
    p.evaluate(() => {
      window.tones = [];
    });
  const memory = () => p.textContent('#memory-count');
  const labels = () => p.locator('#pitch span').allTextContents();
  const fits = () =>
    p.evaluate(() => {
      const dialog = document.querySelector('dialog[open]');
      return dialog.clientWidth >= dialog.scrollWidth && dialog.clientHeight >= dialog.scrollHeight;
    });
  await p.goto(new URL('sky/', base).href);
  await ready();
  const garden = await labels();
  assert.equal(garden[7], 'D4');
  await p.keyboard.press('c');
  await p.waitForSelector('#tuning[open]');
  assert.equal(await p.locator('#pattern option').count(), 16);
  assert.equal(await p.locator('#root option').count(), 12);
  await p.evaluate(() => document.fonts.ready);
  for (const [width, height] of [
    [320, 460],
    [568, 280],
    [844, 390],
    [820, 1180],
    [1180, 820],
    [390, 844],
  ]) {
    await p.setViewportSize({width, height});
    assert.ok(await fits(), 'Scale controls overflow ' + width + '×' + height);
  }
  await p.selectOption('#root', '9');
  await p.selectOption('#pattern', 'minor');
  await tap('#listen-scale');
  await p.waitForSelector('#notes .hearing');
  assert.deepEqual(
    (await tones()).map(t => t.key),
    [69, 71, 72, 74, 76, 77, 79, 81]
  );
  await p.keyboard.press('Escape');
  await p.waitForSelector('#tuning', {state: 'hidden'});
  assert.deepEqual(await labels(), garden);
  assert.equal(await memory(), '0 notes in memory');
  await tap('#scale');
  await p.selectOption('#root', '0');
  for (const i of [2, 5, 7]) await tap('#notes button:nth-child(' + (i + 1) + ')');
  assert.match(await p.textContent('#note-help'), /at least three/);
  assert.equal(await p.locator('#notes [aria-pressed=true]').count(), 3);
  await tap('#notes button:nth-child(4)');
  assert.equal(await p.inputValue('#pattern'), 'custom');
  await tap('#apply-scale');
  assert.equal((await labels())[7], 'C4');
  assert.equal((await labels())[6], 'E♭4');
  await p.reload();
  await ready();
  assert.equal(await p.textContent('#tonic'), 'C');
  await tap('#scale');
  assert.equal(await p.inputValue('#pattern'), 'custom');
  await tap('#cancel-scale');
  await p.setViewportSize({width: 844, height: 390});
  await p.waitForSelector('#thumbs button:visible');
  assert.equal(await p.textContent('#high .root'), 'C4');
  assert.equal(await p.textContent('#high button:nth-child(2)'), 'E♭4');
  await p.keyboard.press('v');
  await p.waitForSelector('#partners[open]');
  assert.ok(await fits());
  assert.equal(await p.inputValue('#partners input:checked'), 'either');
  assert.equal(await p.isVisible('#invite'), false);
  await tap('#start-duet');
  await hint('Your turn');
  assert.deepEqual(await tones(), []);
  await tap('#high button:nth-child(2)');
  await hint('answers');
  await hint('Your turn');
  const played = await tones();
  assert.equal(played[0].key, 63);
  assert(played.length > 2 && played.every(t => [0, 3, 7, 10].includes(t.key % 12)));
  await p.evaluate(() => {
    window.coin = 0.15;
  });
  await tap('#duet');
  await tap('#start-duet');
  await hint('leads');
  await hint('Your turn');
  await tap('#duet');
  await tap('#solo');
  await tap('#duet');
  await tap('#invite');
  await hint('leads');
  await hint('Your turn');
  assert.equal(await p.getAttribute('#duet', 'data-mode'), 'solo');
  await reset();
  await p.keyboard.press('f');
  await p.waitForTimeout(1450);
  assert.deepEqual(
    (await tones()).map(t => t.key),
    [60]
  );
  console.log(
    'Sky',
    engine,
    'preview, custom scale, restore, labels, both coin outcomes, Solo and Invite passed'
  );

  await tap('#loop');
  await p.selectOption('#tempo', '120');
  await p.selectOption('#beats', '4');
  await reset();
  await tap('#duet');
  assert.equal(await p.isVisible('#free-opening'), false);
  assert.equal(await p.isDisabled('#invite'), true);
  await tap('#start-duet');
  await p.keyboard.press('i');
  await hint('First note starts the loop');
  await tap('#duet');
  await tap('#solo');
  assert.deepEqual(await tones(), []);
  await tap('#low .root');
  await p.waitForSelector('#layer:enabled');
  await tap('#layer');
  await p.waitForTimeout(280);
  await tap('#high button:nth-child(2)');
  await tap('#layer');
  const before = await memory();
  await tap('#scale');
  await tap('#reset-scale');
  await tap('#apply-scale');
  assert.deepEqual(await labels(), garden);
  assert.equal(await p.textContent('#period'), '2.00 s loop');
  assert.equal(await p.isDisabled('#tempo'), true);
  await p.waitForFunction(() => window.tones.length >= 15);
  const loop = await tones();
  assert.deepEqual(
    loop.map(t => t.key),
    [60, 60, 63, 62, 64]
  );
  for (const i of [1, 2]) assert.ok(Math.abs(loop[i + 2].at - loop[i].at - 2) < 0.15, 'Loop moved');
  assert.equal(await memory(), before);
  await tap('#play');
  await p.reload();
  await ready();
  assert.deepEqual(await labels(), garden);
  assert.deepEqual(errors, []);
  console.log('Sky', engine, 'silent loop entry, layer timing, retune, unchanged history and reset passed');
}
(async () => {
  const browser = await pw[engine].launch(
    engine === 'chromium'
      ? {
          executablePath: process.env.CHROMIUM_PATH,
          args: ['--disable-audio-output', '--disable-background-networking'],
        }
      : {}
  );
  try {
    await verify(browser);
  } finally {
    await browser.close();
  }
})().catch(e => {
  console.error(e);
  process.exitCode = 1;
});
