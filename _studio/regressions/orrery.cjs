// A Single Sun: choosing suns, the chart, the room, the painted sky and the sound of a flash.
'use strict';
const assert = require('node:assert/strict');
const {run, engine, PHONE} = require('./lib.cjs');
const small = {...PHONE, viewport: {width: 360, height: 640}};
const silent = engine === 'firefox'; // Its test build has no audio device.

// Open the page and keep what it last projected, so that the checks can aim at a sun.
async function start(open, options) {
  const page = await open('orrery/', options);
  await page.waitForSelector('body.ready', {timeout: 60000, state: 'attached'});
  await page.evaluate(() => {
    const {project} = Fold, {almanac} = SolarChart;
    window.seen = {};
    Fold.project = (frame, paths) => { project(frame, paths); Object.assign(seen, {frame, paths}); };
    SolarChart.almanac = (...a) => seen.plot = almanac(...a);
    dispatchEvent(new Event('resize'));
  });
  await page.waitForFunction(() => seen.paths);
  return page;
}
const wait = (page, ms) => page.waitForTimeout(ms);
const clue = page => page.textContent('#clue');
// Uncovered suns well away from the center and the controls.
const suns = page => page.evaluate(() => {
  const {w, h, cx, cy} = seen.frame, on = seen.paths.filter(p => p.on);
  return on.filter(a => a.x > 60 && a.x < w - 60 && a.y > h * .17 && a.y < h * .75 && Math.hypot(a.x - cx, a.y - cy) > 120
    && !on.some(b => b.d < a.d && Math.hypot(a.x - b.x, a.y - b.y) < b.r + 4)).map(({i, x, y, delay}) => ({i, x, y, delay}));
});
// Does this sun come to rest in the middle of the view, with its time in the caption?
const settles = (page, test, arg) => page.waitForFunction(test, arg, {timeout: 3000}).then(() => true, () => false);
const chosen = (page, {i, delay}) => settles(page, ([i, time]) =>
  Math.hypot(seen.paths[i].x - seen.frame.cx, seen.paths[i].y - seen.frame.cy) < 2 && clue.textContent.startsWith(time), [i, delay.toFixed(2) + ' s this way']);
const painted = () => {
  const get = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (type, ...a) { return /webgl/.test(type) ? null : get.call(this, type, ...a); };
};
// Note where each pulse starts, how loud its first arrival is on both sides, and every change of volume.
// `slow` holds up the rendering of a pulse by that many milliseconds.
const tape = slow => {
  const audio = (window.AudioContext || window.webkitAudioContext).prototype.__proto__, {createBuffer, createBufferSource} = audio;
  Object.assign(window, {starts: [], volume: []});
  audio.createBuffer = function (...a) { const end = performance.now() + slow; while (performance.now() < end); return createBuffer.apply(this, a); };
  audio.createBufferSource = function () {
    const source = createBufferSource.call(this), begin = source.start, end = source.stop;
    window.context = this;
    source.start = (when, offset) => {
      const [left, right] = [0, 1].map(c => source.buffer.getChannelData(c).slice(7200, 21600).reduce((sum, x) => sum + x * x, 0));
      starts.push({now: performance.now(), offset, left, right});
      begin.call(source, when, offset);
    };
    source.stop = when => { window.stopped = when; end.call(source, when); };
    return source;
  };
  for (const name of ['setValueAtTime', 'linearRampToValueAtTime', 'setTargetAtTime']) {
    const set = AudioParam.prototype[name];
    AudioParam.prototype[name] = function (...a) { volume.push({name, a, now: window.context?.currentTime}); return set.apply(this, a); };
  }
};
async function listen(open, slow) {
  const page = await start(open, {init: tape, arg: slow});
  await page.click('#sound'); await page.waitForSelector('#sound[aria-pressed=true]');
  return page;
}

run({
  async 'back to room'(open) {
    const page = await start(open);
    await page.click('#room'); await page.click('#chart');
    await page.waitForFunction(() => seen.plot);
    const spot = await page.evaluate(() => {
      for (let y = 200; y < 500; y += 9) for (let x = 60; x < innerWidth - 60; x += 9)
        if (seen.plot.every(p => Math.hypot(p.x - x, p.y - y) > 30)) return [x, y];
    });
    await page.mouse.click(...spot); await page.click('#chart'); await wait(page, 300);
    assert.ok(await settles(page, () => glass.getContext('2d').getImageData(0, 0, glass.width, glass.height).data.some(Boolean)), 'the room is empty');
    await page.click('#flash');
    assert.ok(await settles(page, () => parseFloat(measure.textContent) > .3), 'the flash stands still');
  },
  async 'choice with an unsteady hand'(open) {
    const page = await start(open);
    for (let k = 0; k < 8; k++) {
      await page.keyboard.press('Home'); await page.mouse.move(670, 60); await wait(page, 150);
      const list = await suns(page), sun = list[(k * 5 + 1) % list.length], x = sun.x + 2;
      await page.mouse.click(sun.x, sun.y); await wait(page, 60 + 25 * k); await page.mouse.move(x, sun.y); await wait(page, 1100);
      if (await chosen(page, sun)) continue;
      const text = await clue(page), under = await page.evaluate(([x, y]) =>
        seen.paths.filter(p => Math.hypot(p.x - x, p.y - y) < p.r + 4).map(p => p.delay.toFixed(2)), [x, sun.y]);
      assert.ok(under.some(s => text.startsWith(s)), `chose ${sun.delay.toFixed(2)} s but the caption reads ${text}`);
    }
    await page.keyboard.press('Home'); await wait(page, 200);
    const edge = (await suns(page)).sort((a, b) => b.x - a.x)[0];
    await page.mouse.move(edge.x, edge.y); await wait(page, 100);
    for (let k = 0; k < 4; k++) await page.mouse.wheel(0, 200);
    assert.ok(await settles(page, () => clue.textContent.startsWith('Drag the sky')), 'the caption stays on a sun that slid away');
  },
  async 'double-click'(open) {
    const page = await start(open, {init: painted});
    for (const chart of [false, true]) for (const k of [0, 2, 4]) {
      await page.keyboard.press('Home'); await page.mouse.move(670, 60); await wait(page, 150);
      const list = await suns(page), sun = list[k % list.length];
      if (chart) { await page.click('#chart'); await wait(page, 200); }
      const {x, y} = chart ? await page.evaluate(i => seen.plot[i], sun.i) : sun;
      await page.mouse.dblclick(x, y, {delay: 75}); await wait(page, 900);
      assert.ok(await chosen(page, sun), `${chart ? 'chart' : 'sky'}: chose ${sun.delay.toFixed(2)} s but the caption reads ${await clue(page)}`);
    }
  },
  async 'a fresh orbit position hides the opposite light time until asked'(open) {
    const page=await start(open,small);
    await page.tap('#read');
    const first=await page.textContent('#shortTime');
    await page.press('#trialOrbit','Home');
    for(let i=0;i<4;i++)await page.press('#trialOrbit','PageUp');
    assert.notEqual(await page.textContent('#shortTime'),first);
    assert.equal(await page.textContent('#longTime'),'? s');
    assert.equal(await page.textContent('#circuit'),'');
    await page.tap('#revealTime');
    const time=async id=>Math.round(100*parseFloat(await page.textContent(id)));
    assert.equal(await time('#shortTime')+await time('#longTime'),600);
    await page.press('#trialOrbit','ArrowRight');
    assert.equal(await page.textContent('#longTime'),'? s');
    await page.tap('#close');
    assert.equal(await page.inputValue('#position'),'0');
  },
  async 'field notes during a turn'(open) {
    const page = await start(open);
    await page.click('#opposite'); await wait(page, 200); await page.keyboard.press('?'); await page.click('#close');
    const sun = await page.evaluate(() => seen.paths.reduce((a, b) => a.view[2] > b.view[2] ? a : b));
    assert.ok(await chosen(page, sun), 'the chosen sun is not in view');
  },
  async 'turn around from the chart'(open) {
    const page = await start(open, small), ahead = () => page.evaluate(() => Fold.rot(seen.frame.look, [0, 0, 1]));
    const before = await ahead();
    await page.click('#chart'); await wait(page, 200); await page.click('#opposite'); await wait(page, 1200);
    const turned = Math.acos((await ahead()).reduce((sum, x, i) => sum + x * before[i], 0)) * 180 / Math.PI;
    assert.ok(turned > 150, `turned by ${turned.toFixed()} degrees`);
    // Two keys in one frame. The first moves along the orbit, so nothing is projected yet when the second arrives.
    await page.keyboard.press('Home'); await page.keyboard.press('c');
    await page.evaluate(() => { for (const key of ['w', 'r']) document.body.dispatchEvent(new KeyboardEvent('keydown', {key, bubbles: true})); });
  },
  async 'drawings when the caption wraps'(open) {
    const page = await start(open, small);
    await page.click('#room'); await wait(page, 300);
    // Look at both canvases as each frame is shown.
    const frames = page.evaluate(() => new Promise(done => {
      const ink = c => c.getContext('2d').getImageData(0, 0, c.width, c.height).data.some(Boolean), list = [], shown = new MessageChannel();
      const next = () => requestAnimationFrame(() => shown.port2.postMessage(0));
      shown.port1.onmessage = () => { list.push(ink(glass) && ink(ticks)); list.length < 40 ? next() : done(list); };
      next();
    }));
    await page.click('#flash');
    assert.ok((await frames).every(Boolean), 'a frame is empty');
    await page.setViewportSize({width: 700, height: 600}); await page.keyboard.press('Home'); await wait(page, 300);
    await page.click('#flash');
    assert.ok(await settles(page, () => ticks.width === Math.round(ticks.clientWidth * Math.min(devicePixelRatio, 2.5))), 'the ruler is stretched');
  },
  async 'buttons after a tap'(open) {
    if (engine === 'firefox') return; // It has no touch layout in tests.
    const page = await start(open, PHONE), color = id => page.$eval(id, e => getComputedStyle(e).color);
    for (const id of ['#room', '#chart']) {
      const off = await color(id);
      await page.tap(id); await wait(page, 300); assert.notEqual(await color(id), off);
      await page.tap(id); await wait(page, 300); assert.ok(await color(id) === off, id + ' still looks switched on');
    }
  },
  async 'painted sky'(open) {
    const page = await start(open, {viewport: {width: 900, height: 600}, init: painted});
    await page.evaluate(() => {
      const g = document.createElement('canvas').getContext('2d', {willReadFrequently: true});
      window.light = [];
      (function look() {
        g.drawImage(world, 0, 0, 90, 60);
        light.push(g.getImageData(0, 0, 90, 60).data.reduce((sum, x, i) => i % 4 === 3 ? sum : sum + x, 0) / 16200);
        requestAnimationFrame(look);
      })();
    });
    for (let k = 0; k < 9; k++) {
      await page.evaluate(() => { light.length = 0; }); await page.keyboard.press(k % 3 === 2 ? 'r' : ']'); await wait(page, 1300);
      const light = await page.evaluate(() => window.light), rest = Math.max(light[0], light.at(-1)), peak = Math.max(...light);
      assert.ok(peak < rest * 1.5 + 12, `brightness jumps from ${rest.toFixed()} to ${peak.toFixed()}`);
    }
  },
  async 'sides of the arrivals'(open) {
    if (silent) return;
    const page = await listen(open, 0);
    // Drag until the nearest sun, the first to arrive, is well over to one side.
    const drag = async way => {
      for (let k = 0; k < 20 && way * await page.evaluate(() => seen.paths.reduce((a, b) => a.d < b.d ? a : b).view[0]) < .7; k++) {
        await page.mouse.move(670, 300); await page.mouse.down(); await page.mouse.move(670 + way * 300, 300, {steps: 3}); await page.mouse.up(); await wait(page, 100);
      }
    };
    await drag(-1); await page.keyboard.press(' '); await page.keyboard.press('p');
    await drag(1); await page.keyboard.press('p');
    const [first, second] = await page.evaluate(() => starts);
    assert.ok(first.left > first.right && second.right > second.left, 'an arrival is heard on the wrong side');
  },
  async 'fade on pause'(open) {
    if (silent) return;
    const page = await listen(open, 0);
    await page.click('#chart'); await page.evaluate(() => { volume.length = 0; });
    await page.click('#flash'); await wait(page, 500); await page.keyboard.press('p');
    // Play the page's own changes of volume again and look just before the last one, just after it and at the end.
    const levels = await page.evaluate(async () => {
      const play = async (list, stop = 1e4) => {
        const c = new OfflineAudioContext(1, 88200, 44100), g = c.createGain(), s = c.createConstantSource(), from = list[0].now - .1;
        g.gain.value = 0; s.connect(g); g.connect(c.destination); s.start(); s.stop(stop - from);
        for (const {name, a: [value, time, ...rest]} of list) g.gain[name](value, time - from, ...rest);
        return (await c.startRendering()).getChannelData(0);
      };
      const calls = volume.slice(), pause = calls.at(-1).now - calls[0].now + .1, at = t => Math.round(t * 44100);
      const before = await play(calls.slice(0, -1)), after = await play(calls);
      // Now start and pause at once, as a quick double press does, and look for the largest jump.
      volume.length = 0;
      for (let k = 0; k < 2; k++) document.body.dispatchEvent(new KeyboardEvent('keydown', {key: 'p', bubbles: true}));
      const quick = await play(volume.slice(), stopped);
      return [before[at(pause)], after[at(pause + .002)], after[at(pause + .05)], quick.reduce((most, x, i) => Math.max(most, Math.abs(x - (quick[i - 1] || 0))), 0)];
    });
    assert.ok(levels[1] > levels[0] * .6 && levels[2] < .01, 'the volume goes ' + levels.slice(0, 3).map(v => v.toFixed(3)).join(', '));
    assert.ok(levels[3] < .02, `a quick pause jumps by ${levels[3].toFixed(2)}`);
  },
  async 'sound switched on during a flash'(open) {
    if (silent) return;
    const page = await start(open, {init: tape, arg: 300});
    await page.click('#chart'); await page.click('#flash'); await wait(page, 900);
    await page.click('#sound'); await page.waitForFunction(() => starts.length); await wait(page, 300);
    const late = await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(() =>
      done(parseFloat(measure.textContent) - (performance.now() - starts[0].now) / 1000 - starts[0].offset)))));
    assert.ok(Math.abs(late) < .15, `the sound is ${late.toFixed(2)} s behind the picture`);
  },
});
