// A Grammar of Tides: touch, drawing, the magnifying glass, notes, sound and the saved plate.
'use strict';
const assert = require('node:assert/strict'), fs = require('node:fs');
const {run, engine, PHONE} = require('./lib.cjs');
require('../../estuary/tides.js');
const bolt = [[.86, 0], [0, .51], [.95, .51], [0, 1]];
const marks = {1: Tides.trace(bolt), [-1]: Tides.examples[1].points};
// The script also runs on the blank page that comes first, which has no storage.
const save = s => { if (location.host) localStorage.setItem('elsewhere.estuary.signs.1', JSON.stringify(s)); };
const sideways = {...PHONE, viewport: {width: 844, height: 390}};

// Open a saved game at one step and continue it.
async function at(open, step, options) {
  const arg = {step, marks, sent: marks[1], trial: 0, attempts: 0, achieved: step === 10 ? 10 : step - 1};
  const page = await open('estuary/', {init: save, arg, ...options});
  await page.click('#advance');
  return page;
}
const top = (page, selector) => page.$eval(selector, e => e.getBoundingClientRect().top);
const lens = page => page.$eval('#lens', e => e.hidden ? 'closed' : [e.style.left, e.style.top].map(v => Math.round(parseFloat(v))).join());
// The box around the ink on the drawing pad, in CSS pixels.
const ink = page => page.$eval('.ink canvas', c => {
  const {data} = c.getContext('2d').getImageData(0, 0, c.width, c.height), k = c.clientWidth / c.width;
  let l = 1e9, r = -1, t = 1e9, b = -1;
  for (let i = 3; i < data.length; i += 4) if (data[i] > 60) {
    const x = (i >> 2) % c.width, y = Math.floor((i >> 2) / c.width);
    l = Math.min(l, x); r = Math.max(r, x); t = Math.min(t, y); b = Math.max(b, y);
  }
  return r < 0 ? null : {x: (l + r) / 2 * k, y: (t + b) / 2 * k, height: (b - t) * k, w: c.clientWidth, h: c.clientHeight};
});
async function draw(page, points, down) {
  const b = await page.locator('.ink canvas').boundingBox(), s = b.height * .8;
  const [first, ...rest] = points.map(([x, y]) => [b.x + b.width / 2 + (x - .5) * s, b.y + b.height / 2 + (y - .5) * s]);
  await page.mouse.move(...first); await page.mouse.down();
  if (down) await down();
  for (const p of rest) await page.mouse.move(...p, {steps: 8});
  await page.mouse.up();
}

run({
  'the picture answers through the dome and arms before route planning': async open => {
    const p=await at(open,10,PHONE);
    const b=await p.locator('#water').boundingBox();
    await p.touchscreen.tap(b.x+b.width*.5,b.y+b.height*.36);
    assert.equal(await p.locator('#answers .shown .glyph').count(),1);
    await p.touchscreen.tap(b.x+b.width*.5,b.y+b.height*.72);
    assert.equal(await p.locator('#answers .shown .glyph').count(),3);
    assert.deepEqual(await p.locator('#answers .trajectory').evaluateAll(all=>all.map(n=>n.getAttribute('aria-label'))),
      ['Stop I to Stop III','Stop I to Stop II to Stop III']);
    assert.equal(await lens(p),'closed');
    await p.tap('#zoom');assert.equal(await lens(p),'50,35');
    await p.tap('#zoom');await p.tap('#swim');
    assert.equal(await p.locator('#askParts').count(),0);
    await p.tap('#return');await p.focus('[data-part="arms"]');await p.keyboard.press('Enter');
    assert.equal(await p.locator('#answers .shown .glyph').count(),2);
  },
  'two taps in one place add two marks after a miss': async open => {
    const page = await at(open, 10, {...PHONE, viewport: {width: 390, height: 664}});
    for (const id of ['#swim', '#right', '#advance', '#deeper', '#left', '#advance']) await page.tap(id);
    await page.waitForFunction(() => document.querySelector('#legend').textContent.startsWith('You arrived'));
    await page.locator('#left').scrollIntoViewIfNeeded();
    const b = await page.locator('#left').boundingBox(), spot = [b.x + b.width / 2, b.y + b.height / 2];
    await page.touchscreen.tap(...spot);
    await page.waitForFunction(() => document.querySelectorAll('#sentence .glyph').length === 1);
    assert.ok(Math.abs(await top(page, '#left') - b.y) < 3, 'The buttons moved');
    await page.touchscreen.tap(...spot);
    await page.waitForFunction(() => document.querySelectorAll('#sentence .glyph').length === 2);
    assert.equal(await page.getAttribute('body', 'data-scene'), 'echo');
    await page.tap('#advance'); await page.waitForSelector('#probe');
    assert.equal(await page.locator('.reflection').count(), 0);
    await page.tap('[data-guess="0"]'); await page.waitForSelector('.reflection');
    const end = await page.$eval('#advance', e => e.getBoundingClientRect().bottom + scrollY);
    assert.ok(end <= 664, 'The last button is below the screen: ' + end);
  },
  'the pad stays still when a stroke follows a warning': async open => {
    for (const options of [{}, PHONE]) {
      const page = await at(open, 5, options), pad = page.locator('.ink canvas');
      await pad.click(); assert.match(await page.textContent('#warning'), /longer line/);
      const y = await top(page, '.ink canvas');
      await draw(page, bolt, async () => assert.equal(await top(page, '.ink canvas'), y));
      assert.equal(await page.textContent('#warning'), '');
      assert.ok(await page.isEnabled('#advance'));
      await page.click('#clear'); await pad.click(); await page.click('#clear');
      assert.equal(await page.textContent('#warning'), '');
      assert.equal(await ink(page), null);
    }
  },
  'a refused mark survives a resize': async open => {
    const page = await at(open, 6);
    await draw(page, bolt); assert.match(await page.textContent('#warning'), /too alike/);
    await page.setViewportSize({width: 700, height: 900}); await page.waitForTimeout(400);
    const deep = await ink(page); assert.ok(deep, 'The pad is blank');
    assert.ok(Math.abs(deep.x - deep.w / 2) < 3 && Math.abs(deep.y - deep.h / 2) < 3, 'The mark is off center');
    assert.ok(await page.isDisabled('#advance'));
    await page.click('#light'); assert.deepEqual(await ink(page), deep);
    await page.click('#clear'); await page.setViewportSize({width: 1340, height: 820}); await page.waitForTimeout(400);
    assert.equal(await ink(page), null);
  },
  'a tap moves the magnifying glass': async open => {
    const page = await open('estuary/', PHONE), b = await page.locator('#water').boundingBox();
    const tap = (x, y) => page.touchscreen.tap(b.x + b.width * x, b.y + b.height * y);
    await page.tap('#zoom'); assert.equal(await lens(page), '50,35');
    await tap(.7, .75); assert.equal(await lens(page), '70,75');
    assert.equal(await page.getAttribute('#zoom', 'aria-pressed'), 'true');
    await tap(.7, .75); assert.equal(await lens(page), 'closed');
    await tap(.02, .02); assert.equal(await lens(page), '15,14');
    await tap(.02, .02); assert.equal(await lens(page), 'closed');
  },
  'a held arrow key keeps moving the glass': async open => {
    const page = await open('estuary/', {viewport: {width: 800, height: 600}});
    await page.focus('#zoom'); await page.keyboard.press('Enter');
    const y = await page.evaluate(() => scrollY);
    for (let i = 0; i < 10; i++) await page.keyboard.down('ArrowDown');
    await page.keyboard.up('ArrowDown');
    assert.equal(await lens(page), '50,86');
    assert.equal(await page.evaluate(() => scrollY), y);
    await page.keyboard.press('Escape'); assert.equal(await lens(page), 'closed');
  },
  'a hint is in view on a phone held sideways': async open => {
    for (const step of [3, 8, 9]) {
      const page = await at(open, step, sideways); await page.tap('#hint');
      const [hint, head, notes] = await page.evaluate(() => ['details[open] p', '.book-head', '#notes'].map(s => {
        const {top, bottom} = document.querySelector(s).getBoundingClientRect(); return {top, bottom};
      }));
      assert.ok(hint.top >= head.bottom && hint.bottom <= notes.bottom + 1, 'The hint is hidden at step ' + step);
    }
  },
  'the sound button answers when audio cannot start': async open => {
    const page = await open('estuary/', {init: () => { AudioContext.prototype.resume = () => new Promise(() => {}); }});
    await page.click('#sound');
    await page.waitForFunction(() => document.querySelector('#sound span').textContent === 'Sound unavailable', null, {timeout: 8000});
    assert.ok(await page.isDisabled('#sound'));
    assert.match(await page.textContent('#announce'), /unavailable/);
    if (engine === 'firefox') return; // No audio device in the usual test container.
    const other = await open('estuary/'); await other.click('#sound');
    await other.waitForFunction(() => document.querySelector('#sound span').textContent === 'Sound on');
    await other.waitForTimeout(4300); assert.equal(await other.textContent('#sound span'), 'Sound on');
  },
  'the sound button still works when audio is slow': async open => {
    const page = await open('estuary/', {init: () => {
      let first;
      AudioContext.prototype.resume = () => new Promise(done => setTimeout(done, 4500 + (first ??= performance.now()) - performance.now()));
      AudioContext.prototype.suspend = () => Promise.resolve();
    }});
    await page.click('#sound'); await page.waitForTimeout(1500); await page.click('#sound');
    for (const label of ['Sound unavailable', 'Sound on'])
      await page.waitForFunction(label => document.querySelector('#sound span').textContent === label, label);
    await page.click('#sound');
    await page.waitForFunction(() => document.querySelector('#sound span').textContent === 'Sound off');
  },
  'damaged saved marks start a fresh game': async open => {
    for (const damaged of [5, 'x', true, []]) {
      const arg = {step: 5, marks: damaged, sent: null, trial: 0, attempts: 0, achieved: 4};
      const page = await open('estuary/', {init: save, arg});
      assert.match(await page.textContent('#advance'), /Find the pearl/);
    }
  },
  'the saved plate prints the whole crown': async open => {
    const page = await at(open, 10);
    const [download] = await Promise.all([page.waitForEvent('download'), page.click('#advance')]);
    const png = fs.readFileSync(await download.path(), 'base64');
    const [r, g, b] = await page.evaluate(async png => {
      const image = new Image(); image.src = 'data:image/png;base64,' + png; await image.decode();
      // A point on the ball, beside the end of the stem.
      const c = document.createElement('canvas').getContext('2d'); c.drawImage(image, -983, -1903);
      return [...c.getImageData(0, 0, 1, 1).data];
    }, png);
    assert.ok(r < 60 && g < 100 && b < 100, `The ball of the crown is missing: ${[r, g, b]}`);
  }
});
