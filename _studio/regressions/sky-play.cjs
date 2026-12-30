// Playing Now You Be the Sky with a mouse, a computer keyboard and a touch screen.
'use strict';
const assert = require('node:assert/strict');
const {run, engine} = require('./lib.cjs');
const TABLET = {viewport: {width: 1180, height: 820}, hasTouch: true, ...(engine === 'firefox' ? {} : {isMobile: true})};

// Let a check move the clock and count the oscillators that haven't ended.
function probe() {
  const now = performance.now.bind(performance), {start} = OscillatorNode.prototype;
  let ahead = 0;
  performance.now = () => now() + ahead;
  window.skip = ms => { ahead += ms; };
  window.live = new Set();
  OscillatorNode.prototype.start = function (at) {
    window.audio = this.context;
    live.add(this);
    this.addEventListener('ended', () => live.delete(this));
    return start.call(this, at);
  };
}
async function garden(open, options = {}) {
  const page = await open('sky/', {init: probe, reducedMotion: 'reduce', ...options});
  await page.evaluate(require('./sky-worker.js'));
  await require('../sky-load.cjs')(page);
  return page;
}
async function solo(open, options) {
  const page = await garden(open, options);
  await page.click('#duet');
  await page.click('#solo');
  return page;
}
// The flower waits until it is passed the turn.
async function onCue(open, options) {
  const page = await garden(open, options);
  await page.click('#duet');
  await page.click('input[value=me] + span');
  await page.selectOption('#timing', 'cue');
  await page.click('#start-duet');
  return page;
}
const until = (page, problem, test, arg) =>
  page.waitForFunction(test, arg, {timeout: 5000}).catch(() => { throw Error(problem); });
const hint = (page, words) =>
  until(page, 'The hint never said ' + words, t => document.querySelector('#hint').textContent.match(t), words);
const you = (page, notes) =>
  until(page, 'Expected ' + notes, t => document.querySelector('#you-notes').textContent.split(/\s+/).join(' ') === t, notes);
const held = (page, count) =>
  until(page, 'Expected ' + count + ' held pads', n => document.querySelectorAll('#piano .held').length === n, count);
// Perform an action that should add this many notes to the memory.
async function adds(page, count, action) {
  const before = parseInt(await page.textContent('#memory-count'), 10);
  await action();
  await until(page, 'Expected ' + count + ' more notes',
    n => parseInt(document.querySelector('#memory-count').textContent, 10) === n, before + count);
}
const pad = key => '[data-code=Key' + key + ']';
// A MIDI keyboard that plays the messages passed to send().
function midiKeyboard() {
  const port = {id: 'keyboard', name: 'Keyboard', type: 'input', state: 'connected', async open() {}, async close() {}};
  const access = {inputs: new Map([[port.id, port]])};
  Object.defineProperty(navigator, 'requestMIDIAccess', {configurable: true, value: async () => access});
  window.send = (...messages) => messages.forEach(data => port.onmidimessage?.({target: port, data: Uint8Array.from(data)}));
  window.unplug = () => { access.inputs.clear(); access.onstatechange({port}); };
}

run({
  async 'turn and replay switch flowers at the same pitch'(open) {
    const page=await solo(open);
    await page.mouse.move(440,375);await page.mouse.down();
    await hint(page,'Violet daisy|Gold lantana');
    const lit=()=>page.locator('#pitch :is(.purple, .amber)').first().textContent();
    const pitch=await lit();
    const voice=(await page.textContent('#hint')).split(' · ')[0];
    await page.waitForTimeout(400);
    await page.mouse.up();
    await hint(page,'Turn, then Replay');
    await page.waitForSelector('#play:not(.playing)');
    await page.click('#turn');
    await page.click('#play');
    await hint(page,'Replay · '+(voice==='Violet daisy'?'Gold lantana':'Violet daisy'));
    assert.equal(await lit(),pitch);
  },
  async 'slide over selected text'(open) {
    const page = await solo(open);
    const lit = () => page.locator('#pitch :is(.purple, .amber)').allTextContents();
    await page.keyboard.press('Control+a');
    await page.mouse.move(670, 330);
    await page.mouse.down();
    await page.waitForSelector('#pitch .purple, #pitch .amber');
    const [first] = await lit();
    await page.mouse.move(670, 200, {steps: 16});
    await until(page, 'The note did not follow the slide', first => {
      const now = document.querySelector('#pitch :is(.purple, .amber)');
      return now && now.textContent !== first;
    }, first);
    await page.mouse.up();
    await until(page, 'The note is stuck', () => !document.querySelector('#pitch :is(.purple, .amber)'));
    if (engine !== 'firefox') await until(page, 'The sound is stuck', () => !live.size);
  },
  async 'playing keys after a menu'(open) {
    const page = await solo(open);
    await page.click('#loop');
    const tempo = await page.inputValue('#tempo');
    for (const key of ['Escape', 'Enter']) {
      await page.click('#tempo');
      await page.waitForTimeout(300); // The native menu needs a moment to open.
      await page.keyboard.press(key);
      await adds(page, 1, () => page.keyboard.press('o'));
      assert.equal(await page.inputValue('#tempo'), tempo);
      await page.click('#clear');
    }
    await page.click('#tempo');
    await page.waitForTimeout(300);
    await page.keyboard.press('Escape');
    for (const key of ['ShiftLeft', 'q']) await page.keyboard.down(key);
    await you(page, 'C3');
    for (const key of ['q', 'ShiftLeft']) await page.keyboard.up(key);
    await page.click('#clear');
    await page.waitForSelector('#tempo:enabled');
    await page.focus('#tempo');
    await page.keyboard.press('8');
    assert.equal(await page.inputValue('#tempo'), '80');
  },
  async 'Forget under a sustained note'(open) {
    const page = await solo(open);
    await page.click('#pedal');
    await page.keyboard.press('e');
    await held(page, 1);
    // A sustained note joins the memory when it ends, so play another first.
    await adds(page, 1, () => page.mouse.click(670, 330));
    for (const id of ['#help', '#forget', '#dismiss']) await page.click(id);
    await page.evaluate(() => skip(17000));
    await page.keyboard.press('t');
    await you(page, 'E4 G4');
  },
  async 'hint for a painted note'(open) {
    const page = await solo(open);
    await page.mouse.move(670, 330);
    await page.mouse.down();
    await hint(page, 'Slide to bend');
    await page.mouse.up();
    await page.keyboard.down('q');
    await hint(page, 'Left Shift');
  },
  async 'sound check after a held note'(open) {
    const page = await solo(open);
    await page.keyboard.down('q');
    await page.click('#help');
    assert(await page.isDisabled('#test-sound'));
    await page.keyboard.up('q');
    await page.waitForSelector('#test-sound:enabled', {timeout: 3000});
  },
  async 'restoring sound under a sustained note'(open) {
    if (engine === 'firefox') return; // Its audio clock needs a real device.
    const page = await solo(open, {init: () => {
      const {get} = Object.getOwnPropertyDescriptor(BaseAudioContext.prototype, 'state');
      window.stuck = true;
      Object.defineProperty(AudioContext.prototype, 'state', {get() { return stuck ? 'suspended' : get.call(this); }});
    }});
    await page.click('#pedal');
    await page.keyboard.press('q');
    await page.waitForSelector('#retry-sound:visible');
    await page.evaluate(() => { stuck = false; });
    await page.click('#retry-sound');
    await page.waitForSelector('#retry-sound', {state: 'hidden', timeout: 3000});
  },
  async 'muting a sustained note'(open) {
    if (engine === 'firefox') return;
    const page = await solo(open);
    await page.click('#pedal');
    await page.keyboard.press('q');
    await until(page, 'The note never started', () => live.size === 3 && audio.currentTime > .3);
    await page.click('#sound');
    await page.click('#sound');
    const now = await page.evaluate(() => audio.currentTime);
    await until(page, 'The audio clock stopped', now => audio.currentTime > now + .3, now);
    assert.equal(await page.evaluate(() => live.size), 3);
  },
  async 'a full sustain pedal'(open) {
    const page = await solo(open);
    await page.click('#pedal');
    await page.keyboard.down('Space');
    for (const key of '1234') await page.keyboard.press(key);
    await page.keyboard.up('Space');
    await held(page, 4);
    // One painted note and the three voices of the chord that makes room.
    await adds(page, 4, () => page.mouse.click(670, 330));
    await held(page, 3);
  },
  async 'Turn and Dive under a held note'(open) {
    const page = await solo(open);
    await page.click('#pedal');
    await page.keyboard.press('q');
    for (const id of ['#turn', '#dive']) await page.waitForSelector(id + ':disabled', {timeout: 3000});
    await page.click('#pedal');
    await page.click('#turn');
    assert.equal(await page.locator('#garden.reverse').count(), 1);
  },
  async 'dragging out of a dialog'(open) {
    const page = await solo(open), {mouse} = page;
    for (const [opener, dialog, words] of [
      ['#help', '#guide', '#guide > p'], ['#scale', '#tuning', '.scale-info'], ['#duet', '#partners', '#opener-help'],
    ]) {
      await page.click(opener);
      const box = await page.locator(dialog).boundingBox(), text = await page.locator(words).first().boundingBox();
      await mouse.move(text.x + 120, text.y + 10);
      await mouse.down();
      await mouse.move(box.x - 60, text.y + 10, {steps: 6});
      await mouse.up();
      assert(await page.isVisible(dialog), dialog);
      await mouse.click(box.x - 60, text.y + 10);
      assert(await page.isHidden(dialog), dialog);
    }
  },
  async 'one printed page'(open) {
    if (engine !== 'chromium') return; // Only Chromium can make a PDF here.
    const page = await solo(open, {viewport: {width: 844, height: 390}, hasTouch: true, isMobile: true});
    const pdf = await page.pdf({preferCSSPageSize: true, printBackground: true});
    assert.equal(pdf.toString('latin1').match(/\/Type\s*\/Page\b/g).length, 1);
  },
  async 'Enter after playing with the mouse'(open) {
    const page = await onCue(open);
    for (const play of [
      () => page.mouse.click(670, 330),
      () => page.click(pad('C')),
      async () => {
        await page.click('#pedal');
        await page.keyboard.press('q');
        await page.click('#pedal');
      },
    ]) {
      await play();
      await page.waitForSelector('#pass:visible');
      await page.keyboard.press('Enter');
      await hint(page, 'answers|leads');
      assert.equal(await page.getAttribute('#pedal', 'aria-pressed'), 'false');
      await page.keyboard.press('Escape');
    }
  },
  async 'keys released under an open menu'(open) {
    const page = await solo(open);
    await page.click('#loop');
    for (const key of ['ShiftLeft', 'Space']) await page.keyboard.down(key);
    await page.click('#tempo');
    await page.waitForTimeout(300);
    // A native menu may swallow both keyup events. Check before sending them.
    await page.keyboard.press('Escape');
    assert.equal(await page.textContent('#range'), 'A2–G5');
    assert.equal(await page.getAttribute('#chord-layer', 'aria-pressed'), 'false');
    for (const key of ['ShiftLeft', 'Space']) await page.keyboard.up(key);
    await page.keyboard.down('q');
    await held(page, 1);
    await page.click('#help');
    await page.keyboard.up('q');
    await page.click('#dismiss');
    await held(page, 0);
    assert.equal(await page.textContent('#range'), 'A2–G5');
    assert.equal(await page.getAttribute('#chord-layer', 'aria-pressed'), 'false');
  },
  async 'tapping one pad over a sustained chord'(open) {
    const page = await solo(open, TABLET);
    await page.tap('#keys-toggle');
    await page.tap('#pedal');
    for (const key of 'ZCB') await page.tap(pad(key));
    for (let i = 0; i < 12; i++) await page.tap(pad('O'));
    await you(page, 'A2 C3 E3 D5');
  },
  async 'hints without a computer keyboard'(open) {
    const page = await solo(open, TABLET);
    await page.tap('#keys-toggle');
    await hint(page, 'Tap Chords');
    await page.mouse.move(590, 330);
    await page.mouse.down();
    await hint(page, 'Slide to bend');
  },
  async 'score in a short window'(open) {
    const page = await onCue(open, {viewport: {width: 1280, height: 480}});
    await page.mouse.click(640, 200);
    await page.waitForSelector('#pass:visible');
    const {y, height} = await page.locator('#score').boundingBox();
    assert(height > 0 && y + height <= 480, 'The score ends at ' + (y + height));
  },
  async 'Enter on one pad after another'(open) {
    const page = await solo(open);
    await page.click('#pedal');
    for (const key of 'CBM') {
      await page.focus(pad(key));
      await page.keyboard.press('Enter');
    }
    await held(page, 3);
    await you(page, 'C3 E3 G3');
  },
  async 'leaving Dive during a drag'(open) {
    const page = await solo(open);
    const view = () => page.screenshot({clip: {x: 420, y: 110, width: 80, height: 80}});
    const before = await view();
    await page.click('#dive');
    await page.waitForSelector('#garden.looking');
    await page.mouse.move(670, 330);
    await page.mouse.down();
    await page.mouse.move(670, 270, {steps: 5});
    assert(!before.equals(await view()));
    await page.keyboard.press('Space');
    await page.mouse.move(670, 210, {steps: 5});
    await page.mouse.up();
    let same = false;
    for (let i = 0; i < 10 && !same; i++) same = before.equals(await view());
    assert(same, 'The picture is still enlarged');
  },
  async 'a dialog opened with Space held'(open) {
    const page = await solo(open);
    await page.keyboard.down('Space');
    await page.click('#duet');
    for (let i = 0; i < 2; i++) await page.keyboard.down('Space'); // Repeats.
    await page.keyboard.up('Space');
    assert(await page.isVisible('#partners'));
    assert.equal(await page.getAttribute('#duet', 'data-mode'), 'solo');
    // In the guide's text the repeats still scroll to the end.
    await page.click('#cancel-duet');
    await page.click('#help');
    await page.click('#guide-title');
    for (let i = 0; i < 6; i++) await page.keyboard.down('Space');
    await page.keyboard.up('Space');
    await until(page, 'The guide stopped scrolling', () => {
      const {scrollTop, clientHeight, scrollHeight} = document.querySelector('#guide');
      return scrollTop + clientHeight > scrollHeight - 2;
    });
  },
  async 'notes under a MIDI pedal'(open) {
    const phrase = [[0xb0, 64, 127], [0x90, 60, 90], [0x80, 60, 0], [0x90, 64, 90], [0x80, 64, 0]];
    const memory = page => page.evaluate(() => parseInt(document.querySelector('#memory-count').textContent, 10));
    for (const [name, end] of Object.entries({
      'another window': () => dispatchEvent(new Event('blur')),
      'All Sound Off': () => send([0xb0, 120, 0]),
      'an unplugged keyboard': () => unplug(),
    })) {
      for (const loop of [false, true]) {
        const page = await open('sky/', {init: midiKeyboard, reducedMotion: 'reduce'});
        await page.waitForSelector('body.ready');
        await page.click('#midi');
        await page.waitForSelector('#midi[data-state=connected]');
        await page.click('#midi-done');
        if (loop) await page.click('#loop');
        await page.evaluate(phrase => send(...phrase), phrase);
        await you(page, 'C4 E4');
        await page.evaluate(end);
        await you(page, '–');
        assert.equal(await memory(page), 2, name);
        if (loop) {
          assert(await page.isHidden('#count'), name + ' emptied the loop');
          await page.click('#play');
        }
        assert(await page.isEnabled('#play'), name + ' erased the phrase');
      }
    }
    // Some keyboards send All Notes Off whenever the last key comes up.
    const page = await open('sky/', {init: midiKeyboard, reducedMotion: 'reduce'});
    await page.waitForSelector('body.ready');
    await page.click('#midi');
    await page.waitForSelector('#midi[data-state=connected]');
    await page.click('#midi-done');
    await page.evaluate(phrase => send(...phrase, [0xb0, 123, 0]), phrase);
    await page.waitForTimeout(200);
    await you(page, 'C4 E4');
    await page.evaluate(() => send([0xb0, 64, 0]));
    await you(page, '–');
    assert.equal(await memory(page), 2);
    await page.evaluate(() => send([0x90, 67, 90], [0xb0, 123, 0]));
    await you(page, '–');
    assert.equal(await memory(page), 3);
  },
});
