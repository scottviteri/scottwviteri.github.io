// The loop and the flowers in Now You Be the Sky.
'use strict';
const assert = require('node:assert/strict');
const {run, engine} = require('./lib.cjs');
const sound = engine !== 'firefox'; // Its audio clock needs a real device.

// Time stands still until a check moves it on, a few frames at a time.
function clock() {
  let now = 60000;
  performance.now = () => now;
  window.go = async ms => {
    for (; ms > 0; ms -= 25) {
      now += Math.min(ms, 25);
      await new Promise(requestAnimationFrame);
    }
  };
  // The flower's requests, and every hint in turn.
  window.hints = [];
}
async function garden(open) {
  const page = await open('sky/', {init: clock, reducedMotion: 'reduce'});
  await page.evaluate(require('./sky-worker.js'));
  await require('../sky-load.cjs')(page);
  await page.evaluate(() => {
    // The small score is handed every stroke and the loop.
    const {score} = SkyGlass;
    SkyGlass.score = (...args) => {
      [, window.strokes, , window.loop] = args;
      score(...args);
    };
    const hint = document.querySelector('#hint');
    new MutationObserver(() => hints.push(hint.textContent)).observe(hint, {childList: true});
  });
  return page;
}
async function solo(open) {
  const page = await garden(open);
  await page.click('#duet');
  await page.click('#solo');
  return page;
}
async function duet(open, timing = 'auto') {
  const page = await garden(open);
  await page.click('#duet');
  await page.click('input[value=me] + span');
  await page.selectOption('#timing', timing);
  await page.click('#start-duet');
  return page;
}
async function loop(page, beats, tempo) {
  await page.click('#loop');
  await page.selectOption('#beats', beats);
  await page.selectOption('#tempo', tempo);
}
const go = (page, ms) => page.evaluate(ms => go(ms), ms);
const until = (page, problem, test, arg) =>
  page.waitForFunction(test, arg, {timeout: 5000}).catch(() => { throw Error(problem); });
const hint = (page, words) =>
  until(page, 'The hint never said ' + words, t => document.querySelector('#hint').textContent.match(t), words);
const label = async page => (await page.textContent('#play')).trim();
const count = async page => parseInt(await page.textContent('#memory-count'), 10);
// Play each key for 90 ms and leave as much again before the next.
async function play(page, keys) {
  for (const key of keys) {
    const before = await count(page);
    await page.keyboard.down(key);
    await go(page, 90);
    await page.keyboard.up(key);
    await until(page, key + ' was not played', n => parseInt(document.querySelector('#memory-count').textContent, 10) > n, before);
    await go(page, 90);
  }
}
// Follow the clock until the hint matches, and return how long it took.
const wait = (page, words, most = 5000) => page.evaluate(async ([words, most]) => {
  const from = performance.now();
  while (!document.querySelector('#hint').textContent.match(words)) {
    if (performance.now() - from > most) throw Error('The hint never said ' + words + ' but ' + document.querySelector('#hint').textContent);
    await go(25);
  }
  return performance.now() - from;
}, [words, most]);
// Play notes on these beats, and return how far from a beat the reply comes in.
const late = (page, bpm, beats) => page.evaluate(([bpm, beats]) => {
  const beat = 60000 / bpm;
  const phrase = beats.map(n => ({start: 5000 + n * beat, line: {tones: [{pitch: 1, t: 0}], duration: 60}}));
  const at = (SkyTiming.listen(phrase, phrase.at(-1).start + 60, SkyMusic.scale).at - 5000) / beat;
  return Math.abs(at - Math.round(at)) * beat;
}, [bpm, beats]);

run({
  async 'first note after Count in'(open) {
    const page = await solo(open);
    await loop(page, '4', '96');
    await page.click('#count');
    await page.evaluate(() => go(loop.origin - 60 - performance.now()));
    await page.keyboard.press('f');
    const heard = pass => page.evaluate(async pass => {
      await go(loop.origin + pass * loop.period + 50 - performance.now());
      return strokes.map(s => (s.start - loop.origin) / loop.period);
    }, pass);
    assert.equal((await heard(0)).length, 1, 'The note sounds twice');
    assert.equal((await heard(1)).at(-1), 1);
    // A pickup further ahead still belongs to the count.
    assert.equal(await page.evaluate(() => {
      const timeline = SkyDuet.timeline(4, 96);
      timeline.start(0, 4);
      return timeline.record({}, timeline.origin - timeline.beat / 4);
    }), undefined);
  },
  async 'inviting a flower into a loop'(open) {
    const page = await garden(open);
    await loop(page, '4', '96');
    await page.keyboard.press('f');
    // The flower leads the second pass by itself. Ask again between beats.
    await wait(page, 'leads');
    await wait(page, 'Your turn');
    await page.evaluate(() => go(loop.beat * 1.3 - (performance.now() - loop.origin) % loop.beat));
    await page.click('#duet');
    await page.click('#invite');
    await wait(page, 'leads');
    const beats = await page.evaluate(() => strokes.filter(s => s.answer).map(s => (s.start - loop.origin) / loop.beat * 4));
    assert(beats.length > 1);
    for (const beat of beats) assert(Math.abs(beat - Math.round(beat)) < .01, 'MusicAr-L ' + beats);
  },
  async 'Replay on your turn'(open) {
    const page = await duet(open);
    if (sound) {
      await page.click('#record');
      await page.waitForSelector('#record[aria-pressed=true]');
    }
    await play(page, 'q');
    await wait(page, 'answers');
    await wait(page, 'Your turn');
    assert.equal(await label(page), 'Replay');
    await page.click('#play');
    await page.waitForSelector('#play.playing');
    assert.equal(await page.evaluate(() => strokes.filter(s => !s.answer).length), 1);
    assert.equal(await page.getAttribute('#record', 'aria-pressed'), String(sound));
  },
  async 'Replay before passing the turn'(open) {
    const page = await duet(open, 'cue');
    await play(page, 'qe');
    await go(page, 1500);
    assert.equal(await label(page), 'Replay');
    assert(await page.isVisible('#score'), 'The score made way for nothing');
    await page.click('#play');
    await page.waitForSelector('#play.playing');
    assert.equal(await page.evaluate(() => strokes.length), 2);
    await go(page, 1500);
    await page.keyboard.press('Enter');
    await wait(page, 'answers');
    assert.equal(await label(page), 'Stop');
  },
  async 'a cancelled first touch'(open) {
    const page = await solo(open);
    await loop(page, '4', '96');
    const cancel = async () => {
      await page.evaluate(() => document.querySelector('#garden').addEventListener('pointerdown', e => {
        window.touch = e.pointerId;
      }, {once: true}));
      await page.mouse.move(670, 330);
      await page.mouse.down();
      await go(page, 60);
      await page.evaluate(() => document.querySelector('#garden').dispatchEvent(
        new PointerEvent('pointercancel', {pointerId: touch, bubbles: true})));
      await page.mouse.up();
    };
    await cancel();
    await hint(page, 'First note');
    assert(await page.isEnabled('#tempo'));
    await page.keyboard.press('f');
    await cancel();
    await hint(page, 'Recording');
    assert.equal(await page.evaluate(() => loop.entries.length), 1);
  },
  async 'keys after the Tempo and Beats lists'(open) {
    const page = await solo(open);
    await page.click('#loop');
    for (const id of ['#tempo', '#beats']) {
      const value = await page.inputValue(id);
      await page.click(id);
      await page.waitForTimeout(300); // The native menu needs a moment to open.
      await page.keyboard.press('Escape');
      await page.keyboard.press('1');
      const before = await count(page);
      await page.keyboard.press('q');
      assert.equal(await count(page), before + 1, id);
      assert.equal(await page.inputValue(id), value);
      await page.click('#clear');
    }
    await page.waitForSelector('#tempo:enabled');
    await page.focus('#tempo');
    await page.keyboard.press('8');
    assert.equal(await page.inputValue('#tempo'), '80');
  },
  async 'Enter after a button'(open) {
    const page = await duet(open, 'cue');
    for (const buttons of [['#turn'], ['#help', '#dismiss'], ['#scale', '#cancel-scale']]) {
      await play(page, 'qe');
      const before = await count(page);
      for (const id of buttons) await page.click(id);
      await go(page, 50); // Focus leaves a closed dialog on the next frame.
      await page.keyboard.press('Enter');
      await wait(page, 'answers|leads');
      assert(await count(page) >= before);
      assert.equal(await page.locator('dialog[open]').count(), 0);
      await page.keyboard.press('Escape');
    }
  },
  async 'Space on a focused button'(open) {
    const page = await duet(open, 'cue');
    const on = async id => {
      await go(page, 50);
      return page.getAttribute(id, 'aria-pressed');
    };
    await play(page, 'q');
    await page.focus('#pass');
    await page.keyboard.press('Space');
    await wait(page, 'answers');
    await page.keyboard.press('Escape');
    await page.focus('#loop');
    await page.keyboard.press('Space');
    assert.equal(await on('#loop'), 'true');
    // With a digit it is still a chord.
    const before = await count(page);
    await page.keyboard.down('Space');
    await page.keyboard.press('1');
    await page.keyboard.up('Space');
    assert.equal(await count(page), before + 3);
    assert.equal(await on('#loop'), 'true');
    // A button clicked with the mouse doesn't keep the key.
    await page.click('#click');
    await page.keyboard.press('Space');
    assert.equal(await on('#click'), 'true');
  },
  async 'a new Reply timing for the turn underway'(open) {
    const page = await duet(open, 'cue');
    const choose = async timing => {
      await page.click('#duet');
      await page.selectOption('#timing', timing);
      await page.click('#cancel-duet');
    };
    await play(page, 'q');
    await choose('auto');
    await wait(page, 'Listening');
    await wait(page, 'answers');
    await wait(page, 'Your turn');
    await play(page, 'q');
    await choose('patient');
    const patient = await wait(page, 'leads');
    assert(patient > 2900, 'More space left only ' + patient);
    await wait(page, 'Your turn');
    await play(page, 'q');
    await choose('cue');
    await go(page, 4000);
    await hint(page, 'Your turn');
    assert(await page.isVisible('#pass'));
  },
  async 'a new AI harmony for the turn underway'(open) {
    const page = await duet(open, 'cue');
    await play(page, 'qe');
    for (const harmony of ['chords', 'melody']) {
      await page.click('#duet');
      await page.selectOption('#harmony', harmony);
      await page.click('#cancel-duet');
      await until(page, 'No new ' + harmony + ' draft', h => calls.at(-1)?.harmony === h, harmony);
    }
  },
  async 'a phrase with sixteenths'(open) {
    const page = await garden(open);
    for (const bpm of [96, 110, 132]) {
      for (const beats of [[0, .5, .75, 1, 1.5, 1.75, 2, 2.5], [0, 1, 1.5, 2, 3, 3.25, 3.5, 3.75, 4], [0, .25, .5, .75, 1, 1.25, 1.5, 1.75, 2]]) {
        assert(await late(page, bpm, beats) < 5, beats + ' at ' + bpm);
      }
    }
    // One short gap in a loose phrase doesn't make a pulse.
    assert.equal(await page.evaluate(() => {
      const phrase = [0, 352, 1284, 1420, 2069].map(start => ({start, line: {tones: [{pitch: 1, t: 0}], duration: 90}}));
      return SkyTiming.listen(phrase, 2159, SkyMusic.scale).grid;
    }), null);
  },
  async 'a phrase with a pickup'(open) {
    const page = await garden(open);
    for (const bpm of [96, 110, 132]) {
      for (const beats of [[-.5, 0, 1, 2, 3], [-.5, 0, 1, 1.5, 2, 3], [-1.5, -1, -.5, 0, 1, 2, 3], [0, 1, 1.5, 2, 3]]) {
        assert(await late(page, bpm, beats) < 5, beats + ' at ' + bpm);
      }
    }
  },
  async 'taking the turn back from a short echo'(open) {
    const page = await duet(open);
    await play(page, 'q');
    await wait(page, 'answers');
    await go(page, 300);
    await play(page, 'w');
    const rest = await wait(page, 'answers|leads');
    assert(rest > 2300, 'No extra space, only ' + rest);
    await wait(page, 'Your turn');
    await page.click('#play');
    await page.waitForSelector('#play.playing');
    assert.equal(await page.evaluate(() => strokes.filter(s => !s.answer).length), 2);
  },
  async 'Chords left on'(open) {
    const page = await solo(open);
    const on = () => page.getAttribute('#chord-layer', 'aria-pressed');
    await page.click('#chord-layer');
    await page.click('#loop');
    await page.keyboard.press('1');
    assert.equal(await count(page), 3, 'Not a chord');
    for (const id of ['#clear', '#loop']) {
      await page.click(id);
      assert.equal(await on(), 'true', id);
    }
    await page.click('#chord-layer');
    assert.equal(await on(), 'false');
  },
  async 'the hint before a reply'(open) {
    const page = await duet(open);
    await play(page, 'q');
    await wait(page, 'Listening');
    await page.evaluate(() => { hints.length = 0; });
    await wait(page, 'answers');
    assert.deepEqual(await page.evaluate(() => hints), ['Lantana answers']);
  },
  async 'changing the MusicAr-L response preserves a pending cue'(open) {
    const page = await duet(open, 'cue');
    await play(page, 'qe');
    await page.click('#engine');
    await page.selectOption('#response', 'vary');
    await page.click('#cancel-duet');
    await until(page, 'Missing Vary draft', () => calls.at(-1)?.response === 'vary');
    await go(page, 50);
    assert(await page.isVisible('#pass'), 'The turn was dropped');
    await page.keyboard.press('Escape');
  },
  async 'a flower that keeps missing its turn'(open) {
    const notice = page => page.textContent('#model-notice');
    const quiet = page => page.evaluate(() => { window.silent = true; });
    const reading = (page, pending) => page.evaluate(pending => model.onmessage({data: {status: {context: 0, pending}}}), pending);
    // The request leaves 145 ms after the last note. Then pass every deadline.
    const turn = async (page, pass) => {
      await play(page, 'qe');
      await page.waitForTimeout(250);
      if (pass) await page.keyboard.press('Enter');
      await go(page, 5200);
      return notice(page);
    };
    let page = await duet(open);
    await quiet(page);
    assert.match(await turn(page), /missed this turn/, 'first miss');
    assert.match(await turn(page), /too slow.* On cue/, 'second miss');
    await page.click('#duet');
    await page.selectOption('#timing', 'cue');
    await page.click('#cancel-duet');
    assert.match(await turn(page, true), /too slow.* before you pass/, 'on cue');
    // Two answers later, one miss is only a miss again.
    await page.evaluate(() => { window.silent = false; });
    for (let i = 0; i < 2; i++) {
      await play(page, 'qe');
      await page.keyboard.press('Enter');
      await wait(page, 'answers|leads');
      await wait(page, 'Your turn');
    }
    await quiet(page);
    assert.match(await turn(page, true), /missed this turn/, 'after two answers');

    // Reading a long history first is not a slow device.
    page = await duet(open);
    await quiet(page);
    await reading(page, 40);
    assert.match(await turn(page), /missed this turn/, 'while catching up');
    await reading(page, 0);
    assert.match(await turn(page), /missed this turn/, 'Catching up counted against the device');
    assert.match(await turn(page), /too slow/, 'after catching up');

    // A loop has no cue to wait for.
    // Draw a frame so the check holds the loop that is now running.
    const begin = async page => {
      await loop(page, '4', '144');
      await page.keyboard.press('f');
      await go(page, 25);
    };
    const before = (page, pass, ms) => page.evaluate(([pass, ms]) => go(loop.origin + pass * loop.period - ms - performance.now()), [pass, ms]);
    page = await garden(open);
    await quiet(page);
    await begin(page);
    await before(page, 1, -100);
    assert.match(await notice(page), /missed this turn/, 'first loop');
    await before(page, 3, -100);
    assert.match(await notice(page), /too slow.* Loop/, 'second loop');
    // A note held until just before the flower's pass leaves it no time.
    page = await garden(open);
    await quiet(page);
    await begin(page);
    for (const pass of [1, 3]) {
      await before(page, pass, 1000);
      await page.keyboard.down('q');
      await go(page, 800);
      await page.keyboard.up('q');
      await go(page, 400);
      assert.match(await notice(page), /missed this turn/, 'A late release counted against the device');
    }
  },
});
